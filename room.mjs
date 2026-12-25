// What versions.mjs and compare.mjs share: a program from npm, an empty folder to open it in, a stand-in for the API, and a table on disk.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { gunzipSync } from 'node:zlib';

const WIN = process.platform === 'win32';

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
  await new Promise((r) => { server.listen(0, '127.0.0.1', () => r(null)); });
  const proxy = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`, env = /** @type {Record<string, string>} */ ({});
  for (const k of ['PATH', 'SystemRoot', 'ComSpec', 'PATHEXT', 'WINDIR', 'PROCESSOR_ARCHITECTURE', 'ProgramFiles', 'ProgramData', 'LANG']) if (process.env[k]) env[k] = process.env[k];
  Object.assign(env, { HOME: home, USERPROFILE: home, APPDATA: join(home, 'a'), LOCALAPPDATA: join(home, 'l'), TEMP: room, TMP: room, TMPDIR: room, TERM: 'xterm-256color',
    CLAUDE_CONFIG_DIR: config, HTTPS_PROXY: proxy, HTTP_PROXY: proxy, NODE_EXTRA_CA_CERTS: join(room, 'ca.pem'), ANTHROPIC_API_KEY: KEY, DISABLE_AUTOUPDATER: '1' });
  return { env, close: () => { server.close(); server.closeAllConnections(); } };
}

/** Downloads the program of a version from npm into a folder that the caller deletes. */
export async function download(version, dir) {
  const musl = process.platform === 'linux' && !/** @type {any} */ (process.report.getReport()).header.glibcVersionRuntime;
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

/** The versions on npm with the day each came out, oldest first; previews left out. */
export async function published() {
  const { time } = await (await fetch('https://registry.npmjs.org/@anthropic-ai/claude-code')).json();
  return Object.entries(time).filter(([v]) => /^\d+\.\d+\.\d+$/.test(v)).map(([version, t]) => ({ version, released: t.slice(0, 10) })).sort((a, b) => byVersion(a.version, b.version));
}

export const lines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(',')) : []);
export const byVersion = (a, b) => a.split('.').reduce((d, n, i) => d || n - b.split('.')[i], 0);
/** Written beside the file and moved into place, so a run that stops leaves the old table whole. */
export const write = (file, head, rows) => { writeFileSync(`${file}.new`, `${[head, ...rows].map((r) => r.join(',')).join('\n')}\n`); renameSync(`${file}.new`, file); };
