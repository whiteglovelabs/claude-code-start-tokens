import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { addAll, CHANGES, HEAD, measure, moves, notes, odd, record, same } from './versions.mjs';

const names = Object.keys(CHANGES);
const now = (start, effects = {}) => ({ start, effects: { ...Object.fromEntries(names.map((n) => [n, -1000])), ...effects } });
const SKILLS = 'disableBundledSkills: true';
const release = (version, n, before) => ({ version, released: '2026-12-24', measured: '2026-12-24', now: n, before });
const folder = (t) => { const d = mkdtempSync(join(tmpdir(), 'versions-test-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const read = (d) => ['versions.csv', 'changes.csv'].map((f) => readFileSync(join(d, f), 'utf8'));

test('a release is added on top, and an effect that changed sides is written down', (t) => {
  const d = folder(t);
  record(d, release('2.1.9', now(30_000, { [SKILLS]: -2000 }), null));
  const moved = record(d, release('2.1.10', now(31_000, { [SKILLS]: 4000 }), { version: '2.1.9', now: now(30_000, { [SKILLS]: -2000 }) }));
  assert.deepEqual(moved, [{ change: SKILLS, before: -2000, after: 4000, turned: true }]);
  const [table, log] = read(d);
  assert.deepEqual(table.split('\n').slice(0, 3).map((l) => l.split(',').slice(0, 4).join()), ['version,released,measured,start', '2.1.10,2026-12-24,2026-12-24,31000', '2.1.9,2026-12-24,2026-12-24,30000']);
  assert.equal(log.trim().split('\n')[1], `2026-12-24,2.1.10,2.1.9,${SKILLS},-2000,4000,yes`);
  assert.match(notes(log, '2.1.10'), /changed sides/);
  assert.equal(notes(log, '2.1.9'), '');
});

test('a release in which nothing moved only makes the table longer', (t) => {
  const d = folder(t), a = now(30_000), b = now(30_400, { [SKILLS]: -1250 });
  record(d, release('2.1.9', a, null));
  assert.deepEqual(record(d, release('2.1.10', b, { version: '2.1.9', now: a })), []);
  const [table, log] = read(d);
  assert.equal(table.trim().split('\n').length, 3);
  assert.equal(log.trim().split('\n').length, 1);
});

test('a broken release publishes nothing', async (t) => {
  const d = folder(t), good = now(30_000);
  record(d, release('2.1.9', good, null));
  const were = read(d), ahead = { version: '2.1.9', now: good };
  for (const bad of [now(300), now(70_000), now(14_000), now(30_000, { [SKILLS]: undefined }), now(30_000, { [SKILLS]: NaN }), now(30_000, Object.fromEntries(names.map((n) => [n, 0])))]) {
    assert.throws(() => record(d, release('2.1.10', bad, ahead)), /a count is missing|too small|no setting|the start went/);
    assert.deepEqual(read(d), were);
  }
  await assert.rejects(measure('broken.exe', { opens: async () => { throw new Error('Claude Code ended before it sent a request'); } }), /ended before/);
  let n = 0;
  await assert.rejects(measure('x', { opens: async () => ({}), counts: async () => 30_000 + 100 * n++ }), /no two starts agree/);
});

test('one change is measured against the plain start, and noise is no effect', async () => {
  const r = await measure('x', { opens: async (_, change) => change, counts: async (c) => 30_000 + (c?.settings?.disableBundledSkills && !c.settings.disableWorkflows ? 4000 : c?.settings ? 3 : 0) });
  assert.equal(r.start, 30_000);
  assert.equal(r.effects[SKILLS], 4000);
  assert.equal(r.effects['enableArtifact: false'], 0);
  assert.equal(odd(null, r), '');
});

test('one start that is off does not make a count', async () => {
  const seen = new Set();
  const r = await measure('x', { opens: async (_, change) => change, counts: async (c) => (c === CHANGES['deny Glob'] && !seen.has(c) && seen.add(c) ? 36_600 : 30_000) });
  assert.equal(r.effects['deny Glob'], 0);
});

test('what differs between two computers is not counted', () => {
  const at = (room, os, day, id) => same({ system: [{ text: `cc_version=2.1.358.${id}; cch=${id}; ${room}\\work\nOS Version: ${os}\nToday's date is ${day}.` }] }, room);
  assert.deepEqual(at('C:\\claude-start-AbCdEf', 'Windows 11 Home 10.0.26300', '2026-12-24', '79a'), at('C:\\claude-start-x1y2z3', 'Windows Server 2025', '2027-01-02', 'c04'));
});

test('the published table has every column and only whole numbers', () => {
  const [head, ...rows] = readFileSync(new URL('versions.csv', import.meta.url), 'utf8').trim().split('\n').map((l) => l.split(','));
  assert.deepEqual(head, HEAD);
  assert.ok(rows.length >= 20);
  for (const r of rows) assert.ok(r.length === HEAD.length && r.slice(3).every((x) => /^-?\d+$/.test(x)), r[0]);
});

test('two equal measurements hold no move', () => assert.deepEqual(moves(now(1), now(1)), []));

test('a run passes over a broken release, says so, and measures the next one against the last whole one', async (t) => {
  const d = folder(t), said = [], good = now(30_000, { [SKILLS]: -2000 }), all = ['2.1.8', '2.1.9', '2.1.10', '2.1.11'].map((version) => ({ version, released: '2026-12-24' }));
  const run = async (v) => { if (v === '2.1.10') throw new Error('Claude Code ended before it sent a request'); return v === '2.1.11' ? now(30_500, { [SKILLS]: 4000 }) : good; };
  assert.deepEqual(await addAll(all.slice(1), all, { run, dir: d, say: (l) => said.push(l), today: '2026-12-24' }), { done: 2, failed: 1 });
  assert.match(said[1], /^2\.1\.10 is not published: Claude Code ended/);
  const [table, log] = read(d);
  assert.deepEqual(table.trim().split('\n').slice(1).map((l) => l.split(',')[0]), ['2.1.11', '2.1.9']);
  assert.match(log, /2\.1\.11,2\.1\.9,disableBundledSkills: true,-2000,4000,yes/);
});
