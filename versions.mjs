#!/usr/bin/env node
// What a session of Claude Code starts with, and what each setting adds or takes off, version by version.
//   npm run versions 2.1.358             measure one version and print it
//   npm run versions add 2.1.358 ...     measure versions and write them into versions.csv and changes.csv
//   npm run versions new                 the same for every version on npm that is newer than the table
//   npm run versions notes 2.1.358       what moved in a version, as the text of its GitHub release
// Each start is the real program in a terminal, in an empty folder, with an empty home and a made-up key. Its first request is caught
// on this computer and never reaches a model; only the count goes to the API (POST /v1/messages/count_tokens, free, ANTHROPIC_API_KEY).
// Claude Code asks Anthropic which features are switched on: that one question is passed on, everything else is answered "not found".
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { dirname, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url)), WIN = process.platform === 'win32';
/** Part of the table, not a choice of the day: with another model every row would have to be counted again. */
export const MODEL = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).config.model;
const deny = (...tools) => ({ settings: { permissions: { deny: tools } } });
/** Several changes at once. It is in the table, but what moves in it is said by the change that moved. */
const SUM = 'settings.json of this repository';
/** The changes we measure, by the name of their column. The order is that of the table. */
export const CHANGES = {
  'enableArtifact: false': { settings: { enableArtifact: false } },
  'disableWorkflows: true': { settings: { disableWorkflows: true } },
  'disableBundledSkills: true': { settings: { disableBundledSkills: true } },
  'disableBundledSkills and disableWorkflows': { settings: { disableBundledSkills: true, disableWorkflows: true } },
  'includeGitInstructions: false': { settings: { includeGitInstructions: false } },
  'autoMemoryEnabled: false': { settings: { autoMemoryEnabled: false } },
  'disableAutoMode: disable': { settings: { disableAutoMode: 'disable' } },
  'disableAgentView: true': { settings: { disableAgentView: true } },
  'attribution empty': { settings: { attribution: { commit: '', pr: '' } } },
  'deny Agent': deny('Agent'),
  'deny AskUserQuestion': deny('AskUserQuestion'),
  'deny Glob': deny('Glob'),
  'deny Grep': deny('Grep'),
  'deny ListAgents': deny('ListAgents'),
  'deny NotebookEdit': deny('NotebookEdit'),
  'deny PowerShell': deny('PowerShell'),
  'deny ReportFindings': deny('ReportFindings'),
  'deny ScheduleWakeup': deny('ScheduleWakeup'),
  'deny Skill': deny('Skill'),
  'CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1': { env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' } },
  'CLAUDE_CODE_DISABLE_CRON=1': { env: { CLAUDE_CODE_DISABLE_CRON: '1' } },
  'CLAUDE_CODE_SIMPLE_SYSTEM_PROMPT=0': { env: { CLAUDE_CODE_SIMPLE_SYSTEM_PROMPT: '0' } },
  'ENABLE_TOOL_SEARCH=false': { env: { ENABLE_TOOL_SEARCH: 'false' } },
  [SUM]: { settings: JSON.parse(readFileSync(join(HERE, 'settings.json'), 'utf8')) },
};

// ---- One start

/** A key that no service knows: Claude Code only needs one to open. */
const KEY = `sk-ant-api03-${'x'.repeat(80)}AA`;
/** Folders that Windows still held when their start ended: a helper of some versions lives on for a few seconds. They go when the run ends. */
export const left = [];
export async function clean(...more) {
  left.push(...more);
  for (let i = 0; left.length && i < 60; i++) {
    if (i) await new Promise((r) => setTimeout(r, 500));
    for (const d of left.splice(0)) try { rmSync(d, { recursive: true, force: true }); } catch { left.push(d); }
  }
  for (const d of left.splice(0)) console.error(`left behind: ${d}`);
}
let certificate;
/** A certificate for this run alone, so the program can talk to us in place of the API. */
function cert() {
  if (certificate) return certificate;
  const dir = mkdtempSync(join(tmpdir(), 'claude-versions-ca-')), key = join(dir, 'k.pem'), pem = join(dir, 'c.pem');
  const own = 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe';
  try {
    execFileSync(WIN && existsSync(own) ? own : 'openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=claude-versions',
      '-addext', 'subjectAltName=DNS:*.anthropic.com,DNS:claude.ai,DNS:*.claude.ai,DNS:claude.com,DNS:*.claude.com,DNS:raw.githubusercontent.com', '-keyout', key, '-out', pem], { stdio: 'ignore', timeout: 30_000, env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
    return (certificate = { key: readFileSync(key), cert: readFileSync(pem) });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Hands the question about switched-on features to Anthropic; `came` is called once the whole answer is with the program. */
function passOn(req, body, res, came) {
  const headers = { ...req.headers, 'accept-encoding': 'identity', 'content-length': body.length };
  delete headers['content-encoding'];
  const out = https.request({ host: 'api.anthropic.com', path: req.url, method: req.method, headers }, (a) => {
    res.writeHead(a.statusCode, { 'content-type': a.headers['content-type'] ?? 'application/json' });
    a.pipe(res);
    if (a.statusCode === 200) res.on('finish', came);
  });
  out.on('error', () => { res.writeHead(502); res.end(); });
  out.end(body);
}

/** Ends the program and what it started: on Windows a child of it would hold the folder. */
export function end(pid) {
  if (WIN) spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 20_000 });
  else try { process.kill(-pid, 'SIGKILL'); } catch { /* it has ended */ }
}

/** An empty folder with an empty home, handed to `work`, and gone afterwards. Always of the same depth and length: its path stands in the request. At the root of the drive no CLAUDE.md of yours is above it. */
export async function inRoom(settings, work) {
  const room = realpathSync(mkdtempSync(join(WIN ? parse(process.cwd()).root : '/tmp', 'claude-start-')));
  try {
    const [home, config, cwd] = ['home', 'config', 'work'].map((name) => { const d = join(room, name); mkdirSync(d); return d; });
    writeFileSync(join(config, '.claude.json'), JSON.stringify({
      hasCompletedOnboarding: true, theme: 'dark', customApiKeyResponses: { approved: [KEY.slice(-20)], rejected: [] },
      projects: { [cwd.replace(/\\/g, '/')]: { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true } },
    }));
    writeFileSync(join(config, 'settings.json'), JSON.stringify(settings ?? {}));
    writeFileSync(join(room, 'ca.pem'), cert().cert);
    return await work({ room, home, config, cwd });
  } finally {
    await new Promise((r) => setTimeout(r, 500)); // Windows holds the folder until the program is gone
    try { rmSync(room, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { left.push(room); }
  }
}

/** Stands in for the API on this computer: `answer(request, res, req, switched)` gets each POST /v1/messages. `env` is all that the program may know of this computer. */
export async function standIn({ room, home, config }, answer) {
  let switched = false;
  const handler = (req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let body = Buffer.concat(chunks);
      if (req.headers['content-encoding'] === 'gzip') body = gunzipSync(body);
      if (req.method === 'POST' && /\/api\/eval\//.test(req.url)) return passOn(req, body, res, () => { switched = true; });
      if (req.method === 'POST' && /\/v1\/messages(\?|$)/.test(req.url)) return answer(JSON.parse(body), res, req, switched);
      res.writeHead(404); res.end('{}');
    });
  };
  const inner = https.createServer(cert(), handler), server = http.createServer(handler);
  server.on('connect', (_, socket) => { socket.on('error', () => {}); socket.write('HTTP/1.1 200 OK\r\n\r\n'); inner.emit('connection', socket); });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const proxy = `http://127.0.0.1:${server.address().port}`, env = {};
  for (const k of ['PATH', 'SystemRoot', 'ComSpec', 'PATHEXT', 'WINDIR', 'PROCESSOR_ARCHITECTURE', 'ProgramFiles', 'ProgramData', 'LANG']) if (process.env[k]) env[k] = process.env[k];
  Object.assign(env, { HOME: home, USERPROFILE: home, APPDATA: join(home, 'a'), LOCALAPPDATA: join(home, 'l'), TEMP: room, TMP: room, TMPDIR: room, TERM: 'xterm-256color',
    CLAUDE_CONFIG_DIR: config, HTTPS_PROXY: proxy, HTTP_PROXY: proxy, NODE_EXTRA_CA_CERTS: join(room, 'ca.pem'), ANTHROPIC_API_KEY: KEY, DISABLE_AUTOUPDATER: '1' });
  return { env, close: () => { server.close(); server.closeAllConnections(); } };
}

/** Opens `exe` once with one change and hands back its first request, unanswered. */
export async function start(exe, change = {}) {
  const pty = (await import('node-pty')).default;
  return inRoom(change.settings, async (at) => {
    let term, timer, caught, failed;
    const request = new Promise((resolve, reject) => { caught = resolve; failed = reject; });
    request.catch(() => {});
    const api = await standIn(at, (asked, res, req, switched) => {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end('{"type":"error","error":{"type":"invalid_request_error","message":"caught"}}');
      // The program may first try its key with a one-token request; the session itself always brings tools.
      // Without the answer about features it runs on its defaults, thousands of tokens away: that start does not count.
      if (asked.tools?.length && !switched) failed(new Error('the request came before the answer about features'));
      else if (asked.tools?.length) caught({ beta: req.headers['anthropic-beta'] ?? '', body: same(asked, at.room) });
    });
    try {
      term = pty.spawn(exe, ['--model', MODEL, 'hi'], { cols: 120, rows: 40, cwd: at.cwd, env: { ...api.env, ...change.env }, useConptyDll: true });
      term.onData(() => {});
      term.onExit(() => failed(new Error('Claude Code ended before it sent a request')));
      timer = setTimeout(() => failed(new Error('no request within 40 seconds')), 40_000);
      return await request;
    } finally {
      clearTimeout(timer);
      api.close();
      if (term) { end(term.pid); try { term.kill(); } catch { /* its terminal has closed */ } }
    }
  });
}

/** The request without what differs from run to run or computer to computer: the folder's random name, the build of the system, the day, the session's id, the checksums. */
export function same(request, room) {
  const name = room.split(/[\\/]/).pop();
  const text = JSON.stringify(request).replaceAll(name, 'claude-start-000000')
    .replace(/(OS Version: )[^\\"]*/g, '$1Windows 11').replace(/(Today's date is )[\d-]+/g, '$12026-01-01').replace(/(cch=)[0-9a-f]+/g, '$100000').replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '00000000-0000-4000-8000-000000000000').replace(/(cc_version=\d+\.\d+\.\d+\.)[0-9a-f]+/g, '$1000');
  return JSON.parse(text);
}

const COUNTED = ['model', 'messages', 'system', 'tools', 'tool_choice', 'thinking', 'output_config', 'context_management'];
/** What the API says the request holds. Nothing is answered and nothing is charged. */
export async function count({ beta, body }, key = process.env.ANTHROPIC_API_KEY) {
  if (!key) throw new Error('set ANTHROPIC_API_KEY: the count is free, but the API wants to know who asks');
  for (let i = 0; ; i++) {
    const r = await fetch('https://api.anthropic.com/v1/messages/count_tokens?beta=true', {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-beta': beta, 'content-type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(COUNTED.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]))),
    });
    const j = await r.json();
    if (r.ok && Number.isInteger(j.input_tokens)) return j.input_tokens;
    if (i === 3 || (r.status < 500 && r.status !== 429)) throw new Error(`the API did not count: HTTP ${r.status} ${j.error?.message ?? ''}`);
    await new Promise((d) => setTimeout(d, 2000 * 2 ** i));
  }
}

// ---- One version

/** Downloads the program of a version from npm into a folder that the caller deletes. */
export async function download(version, dir) {
  const musl = process.platform === 'linux' && !process.report.getReport().header.glibcVersionRuntime;
  const name = `claude-code-${process.platform}-${process.arch}${musl ? '-musl' : ''}`;
  const asked = await fetch(`https://registry.npmjs.org/@anthropic-ai/${name}/${version}`, { signal: AbortSignal.timeout(30_000) }).catch((e) => { throw new Error(`npm does not answer (${e.cause?.code ?? e.message})`); });
  const { dist } = asked.ok ? await asked.json() : {};
  if (asked.status !== 404 && !asked.ok) throw new Error(`npm: HTTP ${asked.status} for ${name} ${version}`);
  if (!dist?.tarball) throw new Error(`npm has no ${name} ${version}`);
  const r = await fetch(dist.tarball, { signal: AbortSignal.timeout(300_000) });
  if (!r.ok) throw new Error(`npm: HTTP ${r.status} for ${name} ${version}`);
  const packed = Buffer.from(await r.arrayBuffer());
  if (dist.integrity !== `sha512-${createHash('sha512').update(packed).digest('base64')}`) throw new Error(`${name} ${version} is not what npm says it is`);
  writeFileSync(join(dir, 'p.tgz'), packed);
  const tar = spawnSync('tar', ['xzf', 'p.tgz'], { cwd: dir, encoding: 'utf8', timeout: 120_000 });
  if (tar.status !== 0) throw new Error(`tar: ${tar.stderr}`);
  return join(dir, 'package', WIN ? 'claude.exe' : 'claude');
}

/** What two runs of the same thing may differ by, in tokens. */
export const NOISE = 5;
/** { start, effects } of one program: the plain start, then each change alone, four at a time. */
export async function measure(exe, { opens = start, counts = count } = {}) {
  // About one start in 400 goes out before the program has taken in which features are on, and is thousands of tokens off. So a count stands when two starts agree.
  const one = async (change) => {
    const seen = [];
    for (let failed = 0; seen.length < 5;) {
      let n;
      try { n = await counts(await opens(exe, change)); } catch (e) { if (++failed === 4) throw e; continue; }
      if (seen.some((m) => Math.abs(m - n) <= NOISE)) return n;
      seen.push(n);
    }
    throw new Error(`no two starts agree: ${seen.join(', ')}`);
  };
  const plain = await one();
  const names = Object.keys(CHANGES), effects = {};
  const worker = async () => { for (let n; (n = names.shift()); ) effects[n] = (await one(CHANGES[n])) - plain; };
  await Promise.all([1, 2, 3, 4].map(worker));
  for (const n in effects) if (Math.abs(effects[n]) <= NOISE) effects[n] = 0;
  return { start: plain, effects };
}

// ---- The table

/** From this many tokens on, an effect that differs from the version before has moved. */
export const MOVED = 500;
/** The effects that moved between two versions measured on the same day: { change, before, after, turned }. */
export const moves = (before, after) => Object.keys(CHANGES).filter((c) => c !== SUM).flatMap((change) => {
  const a = before.effects[change], b = after.effects[change];
  const turned = (a >= 50 && b <= -50) || (a <= -50 && b >= 50);
  return Math.abs(b - a) >= MOVED || turned ? [{ change, before: a, after: b, turned }] : [];
});

/** Why a measurement is not to be believed, or ''. */
export function odd(before, after) {
  const all = [after.start, ...Object.keys(CHANGES).map((c) => after.effects[c])];
  if (!all.every(Number.isInteger)) return 'a count is missing';
  if (after.start < 5_000) return `a start of ${after.start} tokens is too small to be a whole session`;
  if (after.start > 200_000) return `a start of ${after.start} tokens is more than a session can hold`;
  if (Object.values(after.effects).every((e) => e === 0)) return 'no setting had any effect';
  if (before && (after.start > 2 * before.start || 2 * after.start < before.start)) return `the start went from ${before.start} to ${after.start} tokens`;
  return '';
}

export const HEAD = ['version', 'released', 'measured', 'start', ...Object.keys(CHANGES)];
const HEAD_CHANGES = ['measured', 'version', 'before version', 'change', 'before', 'after', 'changed sides'];
export const lines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(',')) : []);
export const byVersion = (a, b) => a.split('.').reduce((d, n, i) => d || n - b.split('.')[i], 0);
/** Written beside the file and moved into place, so a run that stops leaves the old table whole. */
export const write = (file, head, rows) => { writeFileSync(`${file}.new`, `${[head, ...rows].map((r) => r.join(',')).join('\n')}\n`); renameSync(`${file}.new`, file); };

/** Puts one measured version into the two files of `dir`. `before` is the version ahead of it, measured on the same day. */
export function record(dir, { version, released, measured, now, before }) {
  const why = odd(before?.now, now);
  if (why) throw new Error(why);
  const table = join(dir, 'versions.csv'), log = join(dir, 'changes.csv');
  const moved = before ? moves(before.now, now) : [];
  const rows = lines(table).filter((r) => r[0] !== version);
  rows.push([version, released, measured, now.start, ...Object.keys(CHANGES).map((c) => now.effects[c])]);
  write(table, HEAD, rows.sort((a, b) => byVersion(b[0], a[0])));
  const logged = lines(log).filter((r) => r[1] !== version);
  logged.push(...moved.map((m) => [measured, version, before.version, m.change, m.before, m.after, m.turned ? 'yes' : 'no']));
  write(log, HEAD_CHANGES, logged.sort((a, b) => byVersion(b[1], a[1])));
  return moved;
}

const signed = (n) => `${n > 0 ? '+' : n < 0 ? '\u2212' : ''}${Math.abs(n).toLocaleString('en')}`;
/** The text of a GitHub release from changes.csv, or '' when nothing moved in that version. */
export function notes(log, version) {
  const rows = log.trim().split(/\r?\n/).slice(1).map((l) => l.split(',')).filter((r) => r[1] === version);
  if (!rows.length) return '';
  return [`These settings changed what they do to the tokens a Claude Code session starts with, from ${rows[0][2]} to ${version}.`, '',
    `| Setting | Tokens in ${rows[0][2]} | Tokens in ${version} | |`, '|---|---:|---:|---|',
    ...rows.map(([, , , change, a, b, turned]) => `| \`${change}\` | ${signed(+a)} | ${signed(+b)} | ${turned === 'yes' ? 'changed sides' : ''} |`), '',
    'Counted, not judged: more tokens at the start is not worse by itself. Both versions were measured on the same day, on Windows 11 with Claude Sonnet 5.6, in an empty folder.', '',
    'Every version: [`versions.csv`](https://github.com/whiteglovelabs/claude-code-start-tokens/blob/main/versions.csv) and [the page](https://www.whiteglovelabs.ai/insights/claude-code-settings-by-version?utm_source=github&utm_medium=release&utm_campaign=marketing-112).'].join('\n');
}

/** The versions on npm with the day each came out, oldest first; previews left out. */
export async function published() {
  const { time } = await (await fetch('https://registry.npmjs.org/@anthropic-ai/claude-code')).json();
  return Object.entries(time).filter(([v]) => /^\d+\.\d+\.\d+$/.test(v)).map(([version, t]) => ({ version, released: t.slice(0, 10) })).sort((a, b) => byVersion(a.version, b.version));
}

async function run(version) {
  const dir = mkdtempSync(join(tmpdir(), 'claude-version-'));
  try { return await measure(await download(version, dir)); } finally { await clean(dir); }
}

/** One version measured by `run`, or an error that says why it is not to be believed. */
async function whole(run, version) {
  const now = await run(version), why = odd(null, now);
  if (why) throw new Error(why);
  return { version, now };
}
/** The version to compare with, measured again on the same day: Anthropic can switch a feature without a release, and that is not this release's doing. One that does not measure is passed over for the one ahead of it. */
async function ahead(run, versions) {
  for (const { version } of versions.slice(-4).reverse()) try { return await whole(run, version); } catch { /* the one ahead of it, then */ }
  return null;
}
/** Measures the `wanted` of `all` versions, oldest first, and records each. One that fails is named and left out; the next ones still count. */
export async function addAll(wanted, all, { run, dir, say, today = new Date().toISOString().slice(0, 10) }) {
  let before = null, failed = 0;
  for (const v of wanted) {
    const at = all.indexOf(v);
    if (before?.version !== all[at - 1]?.version) before = await ahead(run, all.slice(0, at));
    try {
      const measured = await whole(run, v.version), moved = record(dir, { ...v, measured: today, now: measured.now, before });
      say(`${v.version}: starts with ${measured.now.start} tokens, ${moved.length} effects moved`);
      before = measured;
    } catch (e) { failed++; say(`${v.version} is not published: ${e.message}`); }
  }
  return { done: wanted.length - failed, failed };
}

async function main([what, ...rest]) {
  if (what === 'notes') {
    const { news } = await import('./plugin/verdict.mjs');
    const parts = [notes(readFileSync(join(HERE, 'changes.csv'), 'utf8'), rest[0]), news(readFileSync(join(HERE, 'after.csv'), 'utf8'), rest[0])];
    return process.stdout.write(parts.filter(Boolean).join('\n\n'));
  }
  if (/^\d/.test(what ?? '')) {
    const { start: n, effects } = await run(what);
    console.log(`Claude Code ${what} starts with ${n.toLocaleString('en')} tokens (${MODEL}).\n`);
    for (const [c, e] of Object.entries(effects)) console.log(`${(e > 0 ? `+${e}` : String(e)).padStart(8)}  ${c}`);
    return;
  }
  const all = await published(), have = new Set(lines(join(HERE, 'versions.csv')).map((r) => r[0]));
  const last = [...have].sort(byVersion).at(-1);
  const wanted = what === 'add' ? all.filter((v) => rest.includes(v.version)) : what === 'new' && last ? all.filter((v) => byVersion(v.version, last) > 0) : null;
  if (!wanted) throw new Error('say a version, `add <version> ...` or `new`');
  const { done, failed } = await addAll(wanted, all, { run, dir: HERE, say: console.log });
  // The same day and the same run also measure what these versions send after the start (compare.mjs, after.csv).
  const after = await import('./compare.mjs');
  const late = await after.add(what === 'new' ? after.missing(lines(join(HERE, 'versions.csv')), lines(after.TABLE)) : wanted.map((v) => v.version));
  console.log(`versions measured ${done}, refused ${failed + late}`);
  if (failed + late) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { await main(process.argv.slice(2)); process.exit(); } catch (e) { console.error(e.message); process.exit(1); }
}
