import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { add, differs, missing, once, record, rows, rowsOf, show } from './compare.mjs';
import { notice } from './plugin/notice.mjs';
import { COLUMNS, FILES, FIXES, news, parse, START, STEPS, verdict, withFix } from './plugin/verdict.mjs';

const LONG = 'Read: 4000 lines', SHELL = 'shell: 19k output';
const plain = (over = {}) => ({ ...Object.fromEntries([...START, ...STEPS, ...Object.keys(FIXES).map(withFix)].map((c) => [c, 20_000])), [FILES]: 'CLAUDE.md + .claude/rules', ...over });
const say = (before, after) => verdict('2.1.9', before, '2.1.10', after);
const folder = (t) => { const d = mkdtempSync(join(tmpdir(), 'compare-test-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test('the last line: update, set this, or wait', () => {
  assert.equal(say(plain(), plain()).say, 'update');
  assert.equal(say(plain(), plain({ [SHELL]: 21_000 })).say, 'update');
  assert.equal(say(plain(), plain({ [SHELL]: 5 })).say, 'update');
  assert.equal(say(plain({ 'shell: 1k output': 100 }), plain({ 'shell: 1k output': 900 })).say, 'update');
  const set = say(plain(), plain({ [LONG]: 40_000 }));
  assert.equal(set.say, 'set');
  assert.match(set.text, /CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS.*40,000 characters instead of 20,000, with it 20,000/);
  assert.equal(say(plain(), plain({ [LONG]: 40_000, [withFix(LONG)]: 40_000 })).say, 'wait');
  assert.equal(say(plain(), plain({ [LONG]: 40_000, [SHELL]: 40_000 })).say, 'wait');
  assert.match(say(plain(), plain({ 'tool texts': 40_000 })).text, /^Wait: with 2\.1\.10, the start of a session went from 60,000 to 80,000.*claude install 2\.1\.9/);
  assert.match(say(plain(), plain({ [FILES]: 'CLAUDE.md' })).text, /no longer loads \.claude\/rules/);
  assert.match(say(plain({ [FILES]: 'CLAUDE.md' }), plain()).text, /now also loads \.claude\/rules/);
  assert.equal(say(plain({ 'Grep: 300 hits': null }), plain()).say, 'update');
});

test('a program that sends twice the output gets "wait"', async () => {
  const works = (times) => async () => { const r = plain(); for (const c of STEPS) r[c] *= times; return r; };
  const [a, b] = [await rows('x', { works: works(1) }), await rows('x', { works: works(2) })];
  assert.equal(say(a, a).say, 'update');
  assert.match(say(a, b).text, /^Wait: .*shell: 19k output went from 20,000 to 40,000/);
});

test('rows stand when two runs agree, and nothing stands on a program that fails', async () => {
  let i = 0;
  const odd = await rows('x', { works: async (_, change) => plain(change ? {} : { [SHELL]: [1, 2, 2][i++] }) });
  assert.equal(odd[SHELL], 2);
  await assert.rejects(rows('x', { works: async () => plain({ [SHELL]: i++ }) }), /no two runs agree on shell: 19k output/);
  await assert.rejects(rows('x', { works: async () => { throw new Error('broken'); } }), /broken/);
  await assert.rejects(once(process.execPath), /ended before it sent a request/);
});

test('a step that failed gives an error and no number', () => {
  const first = { system: 'abc', tools: [], messages: [{ role: 'user', content: 'hi' }] };
  const asked = new Map([['1', [SHELL, {}]]]);
  assert.throws(() => rowsOf(first, asked, new Map(), []), /19k output" brought no result/);
  assert.throws(() => rowsOf(first, asked, new Map([['1', { content: 'no shell here', is_error: true }]]), []), /ended with an error: "no shell here"/);
  const r = rowsOf(first, asked, new Map([['1', { content: [{ type: 'text', text: 'four' }] }]]), ['instruction-word-02']);
  assert.deepEqual([r['system prompt'], r['first message'], r[SHELL], r[FILES], r[LONG]], [3, 2, 4, 'CLAUDE.md', null]);
});

test('a version that npm does not have is named, without a number', () => {
  const r = spawnSync(process.execPath, ['compare.mjs', '2.1.9999', '2.1.9998'], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /Claude Code 2\.1\.9999: npm has no .*\nClaude Code 2\.1\.9998: npm has no .*\nNo comparison was made/);
  const off = spawnSync(process.execPath, ['--import', 'data:text/javascript,globalThis.fetch=async()=>{throw new TypeError("fetch failed",{cause:{code:"ENOTFOUND"}})}', 'compare.mjs', '2.1.353', '2.1.356'], { encoding: 'utf8', timeout: 60_000 });
  assert.deepEqual([off.status, off.stdout], [1, '']);
  assert.match(off.stderr, /Claude Code 2\.1\.353: npm does not answer \(ENOTFOUND\)/);
  assert.equal(spawnSync(process.execPath, ['compare.mjs', 'latest'], { encoding: 'utf8', timeout: 60_000 }).status, 1);
});

test('the table is written, read back and extended by what versions.csv has more', async (t) => {
  const file = join(folder(t), 'after.csv'), said = [];
  record(file, '2.1.9', '2026-12-25', plain());
  const failed = await add(['2.1.10', '2.1.11'], { file, say: (l) => said.push(l), of: async (v) => { if (v === '2.1.11') throw new Error('2.1.11 broke'); return plain({ 'Grep: 300 hits': null }); } });
  assert.equal(failed, 1);
  assert.match(said[1], /not published: 2\.1\.11 broke/);
  const back = parse(readFileSync(file, 'utf8'));
  assert.deepEqual(Object.keys(back), ['2.1.10', '2.1.9']);
  assert.deepEqual(back['2.1.9'], plain());
  assert.equal(back['2.1.10']['Grep: 300 hits'], null);
  assert.deepEqual(missing([['2.1.12'], ['2.1.10'], ['2.1.11'], ['2.1.9']], [['2.1.10'], ['2.1.9']]), ['2.1.11', '2.1.12']);
});

test('a release speaks of a version that sends more than the one before it, and of no other', (t) => {
  const file = join(folder(t), 'after.csv');
  for (const [v, r] of [['2.1.9', plain()], ['2.1.10', plain({ [LONG]: 40_000 })], ['2.1.11', plain({ [LONG]: 40_000 })]]) record(file, v, '2026-12-25', r);
  const said = (v) => news(readFileSync(file, 'utf8'), v);
  assert.match(said('2.1.10'), /someone on 2\.1\.9.*Update, and set/);
  assert.deepEqual(['2.1.9', '2.1.11', '2.1.12'].map(said), ['', '', '']);
});

test('the published table has every column, and only whole numbers or nothing', () => {
  const [head, ...all] = readFileSync(new URL('after.csv', import.meta.url), 'utf8').trim().split('\n').map((l) => l.split(','));
  assert.deepEqual(head.slice(2), COLUMNS);
  for (const r of all) { assert.equal(r.length, head.length); assert.ok(r.slice(2, -1).every((x) => /^\d*$/.test(x)), r[0]); assert.match(r.at(-1), /CLAUDE\.md/); }
});

test('the screen shows both, and the issue holds counts only', () => {
  const screen = show('2.1.9', plain(), '2.1.10', plain({ [LONG]: 40_000, 'Grep: 300 hits': null }));
  assert.match(screen, /Read: 4000 lines +20,000 +40,000 {2}\+20,000 \(\+100\.0%\)/);
  assert.match(screen, /Grep: 300 hits +20,000 no such tool/);
  assert.match(show('2.1.9', plain(), '2.1.10', plain({ 'tool texts': 19_994 })), /tool texts +20,000 +19,994 {2}\u22126 \(under 0\.1%\)/);
  assert.equal(differs({ '2.1.9': plain() }, { '2.1.9': plain({ [START[0]]: 1 }) }), '');
  const body = new URL(differs({ '2.1.9': plain() }, { '2.1.9': plain({ [LONG]: 1 }) }, 'linux-x64')).searchParams.get('body');
  assert.match(body, /\| 2\.1\.9 \| Read: 4000 lines \| 20000 \| 1 \|/);
});

test('the notice speaks once, after an update to a version that sends more', async (t) => {
  const dir = folder(t), file = join(dir, 'after.csv'), HOUR = 3_600_000;
  record(file, '2.1.9', '2026-12-25', plain());
  record(file, '2.1.10', '2026-12-25', plain({ [LONG]: 40_000 }));
  record(file, '2.1.12', '2026-12-25', plain({ [LONG]: 40_000 }));
  let asked = 0;
  const at = (v, now, env = {}) => notice({ env: { AI_AGENT: `claude-code_${v.replaceAll('.', '-')}_agent`, ...env }, dir, now, table: async () => { asked++; return readFileSync(file, 'utf8'); } });
  assert.equal(await at('2.1.9', 0), '');
  assert.equal(await at('2.1.9', 0), '');
  assert.equal(asked, 0);
  assert.match(await at('2.1.10', HOUR), /^Claude Code went from 2\.1\.9 to 2\.1\.10\. .*CLAUDE_CODE_FILE_READ_MAX/);
  assert.equal(await at('2.1.10', 9 * HOUR), '');
  assert.equal(await at('2.1.11', 10 * HOUR), '', 'not in the table yet');
  assert.equal(await at('2.1.11', 10 * HOUR + 1), '');
  assert.equal(asked, 2, 'asks once an hour');
  assert.equal(await at('2.1.12', 12 * HOUR), '', 'no more than 2.1.10');
  assert.equal(await at('2.1.9', 13 * HOUR), '', 'back to an older one');
  assert.equal(await at('2.1.10', 14 * HOUR, { CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS: '25000' }), '', 'set already');
  assert.equal(await notice({ env: {}, dir }), '');
});
