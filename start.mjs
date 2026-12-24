#!/usr/bin/env node
// Opens Claude Code as you use it, and after you leave it shows what stood in its first request.
//   node start.mjs [any claude arguments]
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What takes a part off the start, by the part's name. */
const SWITCHES = [
  [/^tool Workflow$/, '"disableWorkflows": true'],
  [/^tool mcp__claude-artifacts__|^server claude-artifacts$/, '"enableArtifact": false'],
  [/^tool mcp__/, '"alwaysLoad": false on that MCP server'],
  [/^tool (Bash|Read|Edit|Write|ToolSearch|Skill|DeferredToolPlaceholder|advisor)$/, ''],
  [/^tool (.+)$/, '"permissions": { "deny": ["$1"] }'],
  [/^list of skills$/, '"disableBundledSkills": true, together with "disableWorkflows": true'],
  [/^list of agents$/, '"permissions": { "deny": ["Agent(<name>)"] }'],
  [/^# Claude in Chrome/, 'claude --no-chrome, or CLAUDE_CODE_DISABLE_CFC_PROMPT=1'],
  [/^# Memory$/, '"autoMemoryEnabled": false'],
  [/^your CLAUDE.md files$/, 'shorter files'],
  [/^your memory index$/, 'a shorter MEMORY.md, or "autoMemoryEnabled": false'],
  [/^commit and pull request text$/, '"includeGitInstructions": false'],
];
const NAMED = [
  [/^The following skills are available/, 'list of skills'],
  [/^Available agent types/, 'list of agents'],
  [/^The following deferred tools/, 'names of tools loaded on demand'],
  [/Attribution for git commits/, 'commit and pull request text'],
];

/** Your own files come whole: their headings are not ours to split on. */
const WHOLE = [[/Codebase and user instructions are shown below/, 'your CLAUDE.md files'], [/^\W*(<system-reminder>)?\s*Auto-memory is shown below/, 'your memory index']];

/** The text of a request in named parts, largest first. */
export function parts(request) {
  const out = new Map(), add = (name, n) => n && out.set(name, (out.get(name) ?? 0) + n);
  for (const t of request.tools ?? []) add(`tool ${t.name}`, JSON.stringify(t).length);
  const texts = (c) => (typeof c === 'string' ? [c] : (c ?? []).map((x) => x.text ?? JSON.stringify(x)));
  for (const text of [...texts(request.system), ...(request.messages ?? []).flatMap((m) => texts(m.content))]) {
    const whole = WHOLE.find(([re]) => re.test(text.slice(0, 400)))?.[1];
    if (whole) { add(whole, text.length); continue; }
    for (const piece of text.split(/\n(?=# )|\n\n(?=## |The following skills are available|Available agent types|The following deferred tools)/)) {
      const line = piece.trim().split('\n')[0];
      const known = NAMED.find(([re]) => re.test(piece.trim()))?.[1];
      add(known ?? (line.startsWith('## ') ? `server ${line.slice(3)}` : line.startsWith('# ') ? line : 'other text'), piece.length);
    }
  }
  return [...out].map(([name, chars]) => ({ name, chars, off: off(name) })).sort((a, b) => b.chars - a.chars);
}
function off(name) {
  const hit = SWITCHES.find(([re]) => re.test(name));
  return hit ? name.match(hit[0])[1] ? hit[1].replace('$1', name.match(hit[0])[1]) : hit[1] : '';
}

/** Everything the API counted as input of one answer: new, written to the cache, read from it. */
export const tokens = (u) => (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);

/** The first main call in a folder that OTEL_LOG_RAW_API_BODIES filled, or null. */
export function first(dir) {
  const index = join(dir, 'index.jsonl');
  if (!existsSync(index)) return null;
  const calls = readFileSync(index, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const call = calls.find((c) => /^(repl_main|sdk)/.test(c.query_source) && c.response_file);
  if (!call) return null;
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  return { model: call.model, tokens: tokens(read(call.response_file).usage), parts: parts(read(call.request_file)) };
}

export function table({ model, tokens: n, parts: list }) {
  const all = list.reduce((s, p) => s + p.chars, 0);
  const rows = list.slice(0, 25).map((p) => `${String(p.chars).padStart(8)}  ${`${((100 * p.chars) / all).toFixed(1)}%`.padStart(6)}  ${p.name.slice(0, 46).padEnd(46)}  ${p.off}`);
  return [`${n.toLocaleString('en')} tokens stood in the first request, your own first message included (${model}).`, '', '   chars   share  part                                            what takes it off', ...rows].join('\n');
}

/** On Windows, npm installs `claude.cmd`, which only the command shell can start. */
function command(args) {
  if (process.platform !== 'win32') return ['claude', args];
  const found = spawnSync('where.exe', ['claude'], { encoding: 'utf8', timeout: 10_000 }).stdout?.split(/\r?\n/) ?? [];
  if (found.some((f) => /\.exe$/i.test(f)) || !found.some((f) => /\.cmd$/i.test(f))) return ['claude', args];
  return [process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'claude.cmd', ...args]];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = mkdtempSync(join(tmpdir(), 'claude-start-'));
  process.on('SIGINT', () => {}); // Ctrl+C belongs to Claude Code
  console.log('Type any word, wait for the answer, then leave with /exit.\n');
  const child = spawn(...command(process.argv.slice(2)), { stdio: 'inherit', env: { ...process.env, OTEL_LOG_RAW_API_BODIES: `file:${dir}` } });
  child.on('error', (e) => { rmSync(dir, { recursive: true, force: true }); console.error(`claude did not start: ${e.message}`); process.exitCode = 1; });
  child.on('close', () => {
    // The folder holds your whole conversation, so it goes whatever happens.
    try {
      const f = first(dir);
      if (f) console.log(`\n${table(f)}`);
      else { console.error('\nNo answered request was found. Send one message before you leave.'); process.exitCode = 1; }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}
