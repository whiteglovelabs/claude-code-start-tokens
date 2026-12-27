// At the start of a session: did Claude Code change version since the last one, and does the new one send more? Only then does it say so.
// It asks GitHub for our public table, once per new version (once an hour while that version is not in it yet), and sends nothing.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIXES, parse, verdict, withFix } from './verdict.mjs';

const TABLE = 'https://raw.githubusercontent.com/whiteglovelabs/claude-code-start-tokens/main/after.csv';
const load = async () => {
  const r = await fetch(TABLE, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
};
const newer = (a, b) => a.split('.').reduce((d, n, i) => d || n - b.split('.')[i], 0) > 0;

/** The rows as they are for someone who has the setting that undoes a growth already. */
function set(rows, env) {
  const seen = { ...rows };
  for (const [c, fix] of Object.entries(FIXES)) if ('env' in fix && Object.keys(fix.env).every((k) => env[k])) seen[c] = rows[withFix(c)];
  return seen;
}
const read = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

/** The line to show, or ''. `dir` keeps the last version whose rows were read. */
export async function notice({ env, dir, table = load, now = Date.now() }) {
  const version = /claude-code[_/](\d+)[-.](\d+)[-.](\d+)/.exec(env.AI_AGENT ?? '')?.slice(1).join('.');
  if (!version || !dir) return '';
  const file = join(dir, 'last.json'), save = (state) => { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify(state)); };
  const last = read(file);
  if (!last || !newer(version, last.version)) { if (last?.version !== version) save({ version }); return ''; }
  if (now - (last.asked ?? 0) < 3_600_000) return '';
  save({ ...last, asked: now });
  const rows = await table().then(parse, () => ({}));
  const after = rows[version], before = rows[last.version];
  if (!after) return '';
  save({ version });
  if (!before) return '';
  const { say, text } = verdict(last.version, before, version, set(after, env));
  return say === 'update' ? '' : `Claude Code went from ${last.version} to ${version}. ${text}`;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const { AI_AGENT, CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS, CLAUDE_PLUGIN_DATA } = process.env; // all it reads of the environment
  try {
    const text = await notice({ env: { AI_AGENT, CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS }, dir: CLAUDE_PLUGIN_DATA });
    if (text) console.log(JSON.stringify({ systemMessage: text.replace('Update, and set', 'Set') }));
  } catch { /* a notice is never worth a failed start */ }
}
