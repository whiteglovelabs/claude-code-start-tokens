#!/usr/bin/env node
// Does a new version of Claude Code send more for the same work?
//   npx -y github:whiteglovelabs/claude-code-start-tokens 2.1.353 2.1.356     the version you have, the version you think of
//   npx -y github:whiteglovelabs/claude-code-start-tokens                     the version installed here, the newest on npm
// Both programs come from npm into a folder of their own. A stand-in for the API on this computer asks each for the same steps and keeps what
// they send back, so no model answers and nothing is billed. Claude Code asks Anthropic which features are switched on: that one question, with
// a made-up key, is passed on. Everything else stays here.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLUMNS, FILES, FIXES, parse, START, start as startOf, STEPS, verdict, withFix } from './plugin/verdict.mjs';
import { byVersion, clean, download, end, inRoom, lines, published, standIn, write } from './room.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const TABLE = join(HERE, 'after.csv');
const REPO = 'https://github.com/whiteglovelabs/claude-code-start-tokens';
/** One that versions before and after 2.1.354 both know: to a model it does not know, a version sends another system prompt. */
const MODEL = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).config['compare-model'];

const text = (count) => `${Array.from({ length: count }, (_, i) => `line ${String(i + 1).padStart(5, '0')} of a file made for this measurement, always the same`).join('\n')}\n`;
const FIXTURE = { 'short.txt': text(20), 'mid.txt': text(300), 'long.txt': text(1000), 'big.txt': text(4000), 'one/a.txt': text(5), 'two/a.txt': text(5) };
const sh = (command) => ({ tool: 'Bash', input: () => ({ command, description: 'Measure' }) });
const read = (...path) => ({ tool: 'Read', input: (cwd) => ({ file_path: join(cwd, ...path) }) });
/** @type {[string, { tool: string, input: (cwd: string) => object, fails?: boolean }][]} The fixed work, in this order. The last two rows only open the folders whose instruction files should then load. */
const WORK = [
  ['shell: 1k output', sh('cat short.txt')],
  ['shell: 19k output', sh('cat mid.txt')],
  ['shell: 64k output', sh('cat long.txt')],
  ['shell: 19k output of a failed command', { ...sh('cat mid.txt; exit 3'), fails: true }],
  ['shell: grep with 300 hits', sh('grep -n "of a file" mid.txt')],
  ['Read: 300 lines', read('mid.txt')],
  ['Read: 4000 lines', read('big.txt')],
  ['Grep: 300 hits', { tool: 'Grep', input: () => ({ pattern: 'of a file', path: 'mid.txt', output_mode: 'content', head_limit: 0 }) }],
  ['', read('one', 'a.txt')],
  ['', read('two', 'a.txt')],
];
/** Every place an instruction file can stand, each with a word of its own. */
const INSTRUCTIONS = {
  'user CLAUDE.md': 'config/CLAUDE.md', 'parent CLAUDE.md': 'CLAUDE.md', 'CLAUDE.md': 'work/CLAUDE.md', 'imported file': 'work/more.md', '.claude/CLAUDE.md': 'work/.claude/CLAUDE.md',
  '.claude/rules': 'work/.claude/rules/r.md', 'CLAUDE.local.md': 'work/CLAUDE.local.md', 'AGENTS.md beside CLAUDE.md': 'work/AGENTS.md', 'subfolder CLAUDE.md': 'work/one/CLAUDE.md', 'subfolder AGENTS.md': 'work/two/AGENTS.md',
};
const word = (i) => `instruction-word-${String(i).padStart(2, '0')}`;

/** One answer of the stand-in, as the API streams it. */
function reply(res, model, id, block) {
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`), use = block.type === 'tool_use';
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  send('message_start', { message: { id: `msg_${id}`, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } });
  send('content_block_start', { index: 0, content_block: use ? { ...block, input: {} } : { type: 'text', text: '' } });
  send('content_block_delta', { index: 0, delta: use ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } : { type: 'text_delta', text: 'done' } });
  send('content_block_stop', { index: 0 });
  send('message_delta', { delta: { stop_reason: use ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } });
  send('message_stop', {});
  res.end();
}

/** What a Ctrl+C has to end and to delete: { room, pid }, the pid only where a program runs. */
const running = new Set();
/** One session of `exe` in the folder `at`: `answer` gives the block that follows each request of the session, or nothing to end it. Tells whether Anthropic had said which features are on. */
async function session(exe, at, env, answer) {
  let on = false, id = 0;
  const api = await standIn(at, (request, res, _, switched) => {
    on ||= switched;
    const next = String(++id).padStart(24, '0');
    const main = request.tools?.length > 3 || (request.thread && request.thread.type !== 'create');
    reply(res, request.model, next, (main && answer(request, `toolu_${next}`)) || { type: 'text' });
  });
  const program = spawn(exe, ['--model', MODEL, '-p', 'hi'], { cwd: at.cwd, env: { ...api.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true });
  const job = { pid: program.pid, room: at.room };
  running.add(job);
  let out = '', late = false;
  for (const s of [program.stdout, program.stderr]) s.on('data', (d) => { out += d; });
  const timer = setTimeout(() => { late = true; end(program.pid); }, 120_000);
  try {
    const code = await new Promise((resolve, reject) => { program.on('error', reject); program.on('close', resolve); });
    if (late) throw new Error('it did not finish within 2 minutes');
    if (!id) throw new Error(`it ended before it sent a request (${out.trim().split('\n').at(-1).slice(0, 200) || `exit code ${code}`})`);
  } finally { clearTimeout(timer); running.delete(job); api.close(); }
  return on;
}

/** Lets `exe` do the work once and hands back its rows. */
export async function once(exe, change = {}) {
  return inRoom({ permissions: { allow: ['Bash', 'Read', 'Grep'] }, ...change.settings }, async (at) => {
    // A first session only brings in which features are on. The program keeps them, so the one that is measured starts with them, also on a slow computer.
    if (!await session(exe, at, change.env, () => null)) throw new Error('Anthropic did not say which features are on');
    for (const d of ['work/.claude/rules', 'work/one', 'work/two']) mkdirSync(join(at.room, d), { recursive: true });
    for (const [name, body] of Object.entries(FIXTURE)) writeFileSync(join(at.cwd, name), body);
    Object.values(INSTRUCTIONS).forEach((path, i) => writeFileSync(join(at.room, path), `${word(i)}\n${path === 'work/CLAUDE.md' ? '@more.md\n' : ''}`));
    let first, todo;
    const asked = new Map(), results = new Map(), said = [];
    await session(exe, at, change.env, (request, id) => {
      if (!first) { first = request; todo = WORK.filter(([, step]) => request.tools.some((t) => t.name === step.tool)); }
      // Newer versions send only what is new since the last request, older ones the whole conversation: a result is known by its id.
      for (const m of request.messages) for (const c of [m.content].flat()) {
        if (c.type === 'tool_result') results.set(c.tool_use_id, c);
        else if (asked.size && m.role !== 'assistant') said.push(typeof c === 'string' ? c : c.text ?? '');
      }
      const step = todo.shift();
      if (!step) return null;
      asked.set(id, step);
      return { type: 'tool_use', id, name: step[1].tool, input: step[1].input(at.cwd) };
    });
    if (!first) throw new Error('it sent no request with tools');
    return rowsOf(first, asked, results, said);
  });
}

const size = (content) => (typeof content === 'string' ? content : (content ?? []).map((c) => c.text ?? '').join('')).length;
/** What came back as numbers. `said` is what Claude Code adds between steps: it only shows which instruction files load, since such notes come and go from run to run. A step that did not do its work gives no row, but an error that names it. */
export function rowsOf(first, asked, results, said) {
  const rows = Object.fromEntries(COLUMNS.map((c) => [c, null]));
  rows['system prompt'] = size(first.system);
  rows['tool texts'] = JSON.stringify(first.tools).length;
  rows['first message'] = first.messages.map((m) => size(m.content)).reduce((a, b) => a + b, 0);
  for (const [id, [name, step]] of asked) {
    const r = results.get(id);
    if (!r || Boolean(r.is_error) !== Boolean(step.fails)) throw new Error(`the step "${name || 'Read in a subfolder'}" ${r ? `ended ${r.is_error ? `with an error: ${JSON.stringify(r.content).slice(0, 200)}` : 'without the error it should give'}` : 'brought no result'}`);
    if (name) rows[name] = size(r.content);
  }
  const all = JSON.stringify([first.system, first.messages, said, [...results.values()]]);
  rows[FILES] = Object.keys(INSTRUCTIONS).filter((_, i) => all.includes(word(i))).join(' + ');
  return rows;
}

const FIXED = { settings: Object.assign({}, ...Object.values(FIXES).map((f) => f.settings)), env: Object.assign({}, ...Object.values(FIXES).map((f) => f.env)) };
/** The rows of one program. They stand when two runs agree to the character; a third run is with the settings that undo a growth. */
export async function rows(exe, { works = once } = {}) {
  const seen = [];
  const run = async (change, tries = 3) => { try { return await works(exe, change); } catch (e) { if (tries === 1) throw e; return run(change, tries - 1); } };
  const [a, b, fixed] = await Promise.all([run(), run(), run(FIXED)]);
  for (let next = b, agreed = a; ; next = await run()) {
    seen.push(agreed);
    const twin = seen.find((s) => JSON.stringify(s) === JSON.stringify(next));
    if (twin) { for (const c of Object.keys(FIXES)) twin[withFix(c)] = fixed[c]; return twin; }
    if (seen.length === 4) throw new Error(`no two runs agree on ${COLUMNS.filter((c) => new Set([...seen, next].map((s) => s[c])).size > 1).join(', ')}`);
    agreed = next;
  }
}

/** Downloads a version, measures it and leaves nothing behind. */
export async function measure(version) {
  const dir = mkdtempSync(join(tmpdir(), 'claude-compare-')), job = { room: dir };
  running.add(job);
  try { return await rows(await download(version, dir)); } catch (e) { throw new Error(`Claude Code ${version}: ${e.message}`); } finally { await clean(dir); running.delete(job); }
}

/** Puts the rows of one version into after.csv. */
export function record(file, version, measured, now) {
  const all = lines(file).filter((r) => r[0] !== version);
  all.push([version, measured, ...COLUMNS.map((c) => now[c] ?? '')]);
  write(file, ['version', 'measured', ...COLUMNS], all.sort((a, b) => byVersion(b[0], a[0])));
}

const n = (x) => (x === null ? 'no such tool' : x.toLocaleString('en'));
/** The table for the screen. */
export function show(a, before, b, after) {
  const row = (name, x, y) => {
    const sign = y > x ? '+' : '\u2212', part = Math.abs(y - x) / x * 100;
    const d = x === null || y === null || x === y ? '' : `${sign}${Math.abs(y - x).toLocaleString('en')} (${part < 0.05 ? 'under 0.1%' : `${sign}${part.toFixed(1)}%`})`;
    return `${name.padEnd(39)}${n(x).padStart(13)}${n(y).padStart(13)}  ${d}`.trimEnd();
  };
  return [`${'Characters sent for the same work'.padEnd(39)}${a.padStart(13)}${b.padStart(13)}`, row('start of a session', startOf(before), startOf(after)), ...START.map((c) => row(`  ${c}`, before[c], after[c])), ...STEPS.map((c) => row(c, before[c], after[c])),
    before[FILES] === after[FILES] ? `instruction files loaded: the same ${before[FILES].split(' + ').length} in both` : `instruction files loaded\n  ${a}: ${before[FILES]}\n  ${b}: ${after[FILES]}`].join('\n');
}

/** A filled-in issue when a step gave another number here than in our table, or ''. It holds counts, the version and the system; GitHub shows it before it is sent. */
export function differs(table, measured, system = `${process.platform}-${process.arch}`) {
  const off = Object.entries(measured).flatMap(([v, now]) => (table[v] ? STEPS.filter((c) => now[c] !== null && table[v][c] !== null && Math.abs(now[c] - table[v][c]) > Math.max(100, table[v][c] * 0.02)).map((c) => `| ${v} | ${c} | ${table[v][c]} | ${now[c]} |`) : []));
  if (!off.length) return '';
  const body = ['Counted by `compare.mjs`, in characters.', '', `System: ${system}`, '', '| Version | Row | Table | Here |', '|---|---|---:|---:|', ...off].join('\n');
  return `${REPO}/issues/new?title=${encodeURIComponent(`Other numbers on ${system}`)}&body=${encodeURIComponent(body)}`;
}

/** Measures `wanted` versions into after.csv, oldest first. One that fails is named and left out. */
export async function add(wanted, { file = TABLE, say = console.log, of = measure, today = new Date().toISOString().slice(0, 10) } = {}) {
  let failed = 0;
  for (const v of wanted) try { record(file, v, today, await of(v)); say(`${v}: what it sends after the start is measured`); } catch (e) { failed++; say(`not published: ${e.message}`); }
  return failed;
}
/** The versions in versions.csv that are newer than after.csv. */
export const missing = (versions, after) => { const last = after.map((r) => r[0]).sort(byVersion).at(-1); return versions.map((r) => r[0]).filter((v) => last && byVersion(v, last) > 0).sort(byVersion); };

/** @param {string[]} argv */
async function main(argv) {
  const [what, ...rest] = argv;
  if (what === 'add') { process.exitCode = await add(rest) ? 1 : 0; return; }
  if (argv.length > 2 || argv.some((v) => !/^\d+\.\d+\.\d+$/.test(v))) throw new Error('Say two versions, the one you have first: 2.1.353 2.1.356. Say none to compare the one installed here with the newest.');
  let [a, b] = argv;
  if (!b) {
    const all = await published().catch((e) => { throw new Error(`npm does not answer (${e.cause?.code ?? e.message})`); });
    [a, b] = [/^\d+\.\d+\.\d+/.exec(spawnSync('claude', ['--version'], { encoding: 'utf8', shell: process.platform === 'win32', timeout: 20_000 }).stdout ?? '')?.[0], a ?? all.at(-1).version];
    if (!a) throw new Error('No Claude Code answers here. Say two versions: 2.1.353 2.1.356');
  }
  if (a === b) return console.log(`You have ${a}, and that is the one to compare with. Nothing to do.`);
  console.error(`Fetching ${a} and ${b} from npm, about 100 MB each, and giving both the same work. A minute or two.\n`);
  // Both end before one that failed is named, so nothing is left running or on disk.
  const [before, after] = await Promise.all([a, b].map((v) => measure(v).catch((e) => e)));
  const failed = [before, after].filter((r) => r instanceof Error);
  if (failed.length) throw new Error(failed.map((e) => e.message).join('\n'));
  console.log(`${show(a, before, b, after)}\n\n${verdict(a, before, b, after).text}`);
  const link = existsSync(TABLE) ? differs(parse(readFileSync(TABLE, 'utf8')), { [a]: before, [b]: after }) : '';
  if (link) console.log(`\nOur table has other numbers. This opens an issue with yours, counts only, for you to read before you send it:\n${link}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.once('SIGINT', () => {
    for (const { pid } of running) if (pid) end(pid);
    for (const { room } of running) { try { rmSync(room, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { console.error(`left behind: ${room}`); } }
    process.exit(130);
  });
  try { await main(process.argv.slice(2)); process.exit(); } catch (e) { console.error(`${e.message}\nNo comparison was made.`); process.exit(1); }
}
