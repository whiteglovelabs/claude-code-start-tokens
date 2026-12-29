import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { eraOf, HEAD, MODELS, rowOf, writerOf } from './count.mjs';

test('a line belongs to the newest model of its day', () => {
  assert.equal(eraOf('2025-11-23T23:59:59Z'), 'older');
  assert.equal(eraOf('2025-11-24T00:00:00Z'), '4.5');
  assert.equal(eraOf('2026-07-23T23:59:59Z'), '4.8');
  assert.equal(eraOf('2026-07-24T00:00:00Z'), '5');
});

test('only a Co-Authored-By line names the writer', () => {
  assert.equal(writerOf('Update CLAUDE.md for Claude Opus 5'), '');
  assert.equal(writerOf('x\n\nCo-Authored-By: Claude <noreply@anthropic.com>'), 'Claude');
  assert.equal(writerOf('x\n\nCo-authored-by: Claude <a@b>\nCo-authored-by: Claude Opus 4.6 (1M context) <a@b>'), 'Claude Opus 4.6');
});

test('blank lines do not count', () => {
  const row = rowOf({ repo: 'a/b', stars: 1, path: 'CLAUDE.md', text: 'one\n\n  \ntwo\n', ranges: [{ from: 1, to: 3, at: '2026-01-02T00:00:00Z', message: '' }, { from: 4, to: 4, at: '2026-12-22T00:00:00Z', message: 'Co-Authored-By: Claude <a@b>' }] });
  const o = Object.fromEntries(HEAD.map((h, i) => [h, row[i]]));
  assert.deepEqual([o.lines, o['opus_4.5'], o['opus_5.6'], o.claude_no_version, o.last_changed], [2, 1, 1, 1, '2026-12-22']);
});

test('the page says what files.csv counts', () => {
  const [head, ...rows] = readFileSync(new URL('files.csv', import.meta.url), 'utf8').trim().split('\n').map((l) => l.split(','));
  assert.deepEqual(head, HEAD);
  const page = readFileSync(new URL('README.md', import.meta.url), 'utf8'), at = (r, name) => Number(r[HEAD.indexOf(name)]);
  const columns = ['CLAUDE.md', 'AGENTS.md'].map((file) => {
    const long = rows.filter((r) => r[2] === file && at(r, 'lines') >= 10), sum = (names) => long.reduce((n, r) => n + names.reduce((m, k) => m + at(r, k), 0), 0), lines = sum(['lines']);
    const before = (n) => `${Math.round((100 * sum(HEAD.slice(4, 4 + n))) / lines)}%`;
    return [long.length.toLocaleString('en'), lines.toLocaleString('en'), before(5), before(2), String(long.filter((r) => r.at(-1) < MODELS[4][1]).length)];
  });
  const shown = page.split('\n').filter((l) => /^\| (files|lines|last)/.test(l)).map((l) => l.split('|').slice(2, 4).map((c) => c.trim()));
  assert.deepEqual(shown, columns[0].map((c, i) => [c, columns[1][i]]));
});
