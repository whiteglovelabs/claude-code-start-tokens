import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { first, parts, table, tokens } from './start.mjs';

const request = {
  system: [{ text: 'You are a test.\n# Memory\nnotes go here' }],
  tools: [{ name: 'Workflow', description: 'x'.repeat(500) }, { name: 'Read', description: 'reads' }, { name: 'mcp__mail__send', description: 'sends' }],
  messages: [
    { role: 'user', content: [{ type: 'text', text: '<system-reminder>\nCodebase and user instructions are shown below.\n# My rule\n# My other rule' }, { type: 'text', text: 'hi' }] },
    { role: 'system', content: '# Environment\nhere\n\nThe following skills are available for use:\n- one' },
  ],
};
const usage = { input_tokens: 2, cache_creation_input_tokens: 30, cache_read_input_tokens: 400, output_tokens: 9 };

test('a request comes apart by name, largest first, each part with the switch that removes it', () => {
  const p = parts(request), of = (n) => p.find((x) => x.name === n);
  assert.equal(p[0].name, 'tool Workflow');
  assert.equal(p[0].off, '"disableWorkflows": true');
  assert.equal(of('tool Read').off, '');
  assert.match(of('tool mcp__mail__send').off, /alwaysLoad/);
  assert.match(of('list of skills').off, /disableBundledSkills.*disableWorkflows/);
  assert.equal(of('# Memory').off, '"autoMemoryEnabled": false');
  assert.ok(of('your CLAUDE.md files') && !of('# My rule'), 'the headings of your own files are not split');
});

test('input is counted whole: new, written to the cache and read from it, not the answer', () => assert.equal(tokens(usage), 432));

test('the first main call is read, a side call before it is not', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'start-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(first(dir), null);
  writeFileSync(join(dir, 'a.json'), JSON.stringify(request));
  writeFileSync(join(dir, 'b.json'), JSON.stringify({ usage }));
  const line = (query_source) => JSON.stringify({ query_source, model: 'm', request_file: 'a.json', response_file: 'b.json' });
  writeFileSync(join(dir, 'index.jsonl'), `${line('title')}\n`);
  assert.equal(first(dir), null);
  writeFileSync(join(dir, 'index.jsonl'), `${line('title')}\n${line('repl_main_thread')}\n`);
  assert.equal(first(dir).tokens, 432);
  assert.match(table(first(dir)), /^432 tokens/);
});

test('nothing of the conversation stays on disk, also when claude is not there', (t) => {
  const own = mkdtempSync(join(tmpdir(), 'start-test-'));
  t.after(() => rmSync(own, { recursive: true, force: true }));
  assert.throws(() => execFileSync(process.execPath, ['start.mjs'], { env: { ...process.env, PATH: '', Path: '', TMPDIR: own, TEMP: own, TMP: own }, stdio: 'pipe', timeout: 60_000 }), /did not start/);
  assert.deepEqual(readdirSync(own), []);
});

test('measurements.csv adds up: each row is its tokens less those of the plain start', () => {
  const rows = readFileSync('measurements.csv', 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
  const plain = Number(rows[0][2]);
  for (const r of rows) assert.equal(Number(r[3]), Number(r[2]) - plain, r[1]);
  assert.ok(rows.length > 30);
});
