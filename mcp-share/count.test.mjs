import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byServer, runOf, unique } from './count.mjs';

const call = (id, name) => ({ message: { usage: { input_tokens: 100, cache_read_input_tokens: 900, output_tokens: 0 }, content: [{ type: 'tool_use', id, name }] } });
const result = (id, content) => ({ message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
const text = (...rows) => rows.map((r) => JSON.stringify(r)).join('\n');

test('counts MCP text and images against the largest context, and no other tool', () => {
  const r = runOf(text(call('a', 'mcp__web__search'), result('a', 'x'.repeat(240)), call('b', 'Bash'), result('b', 'y'.repeat(9000)), call('c', 'mcp__browser__shot'), result('c', [{ type: 'image' }])));
  assert.equal(r.peak, 1000);
  assert.equal(r.results.size, 2);
  assert.equal(r.share, 0.9);
});
test('stops at the first compaction', () => assert.equal(runOf(text(call('a', 'mcp__web__search'), { subtype: 'compact_boundary' }, result('a', 'x'.repeat(240)))).results.size, 0));
test('a forked run counts once, the longest copy', () => {
  const short = runOf(text(call('a', 'mcp__web__s'), result('a', 'x'))), long = runOf(text(call('a', 'mcp__web__s'), result('a', 'x'), call('b', 'mcp__web__s'), result('b', 'x')));
  assert.deepEqual(unique([short, long]), [long]);
  assert.equal(byServer([long]).web.calls, 2);
});
