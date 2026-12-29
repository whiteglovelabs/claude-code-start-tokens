#!/usr/bin/env node
// node mcp-share/count.mjs [folder]: how much of the context MCP results took in each of your Claude Code runs. Reads ~/.claude/projects, sends nothing.
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Averages of our 568 runs, counted by Anthropic's token counter: characters of MCP text to a token, tokens to a screenshot.
const CHARS = 2.4, IMAGE = 800, LINE = 0.2;
const partsOf = (content) => (Array.isArray(content) ? content : [{ text: content }]);
const tokensOf = (content) => partsOf(content).reduce((t, p) => t + (p.type === 'image' ? IMAGE : (p.text ?? '').length / CHARS), 0);
const contextOf = (u) => (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0);
// no-silent-fallback: a transcript still being written ends in half a line, which holds no result yet
const parsed = (line) => { try { return JSON.parse(line); } catch { return {}; } };
const blocksOf = (row, type) => (Array.isArray(row.message?.content) ? row.message.content.filter((b) => b.type === type) : []);

/** One transcript up to its first compaction, where old results leave the context: its largest context and its MCP results by call. */
export function runOf(text) {
  const all = text.split('\n').map(parsed), end = all.findIndex((r) => r.subtype === 'compact_boundary'), rows = end < 0 ? all : all.slice(0, end);
  const names = new Map(rows.flatMap((r) => blocksOf(r, 'tool_use')).map((b) => [b.id, b.name]));
  const results = new Map(rows.flatMap((r) => blocksOf(r, 'tool_result')).map((b) => [b.tool_use_id, b.content]).filter(([id]) => names.get(id)?.startsWith('mcp__'))
    .map(([id, content]) => [id, { server: names.get(id).split('__')[1], tokens: tokensOf(content) }]));
  const peak = rows.reduce((most, r) => Math.max(most, contextOf(r.message?.usage ?? {})), 0);
  return { peak, results, share: peak ? [...results.values()].reduce((t, r) => t + r.tokens, 0) / peak : 0 };
}

/** A resumed or forked session copies its history: of the runs that share a call, the longest stands. */
export function unique(runs) {
  const seen = new Set();
  return runs.filter((r) => r.peak && r.results.size).sort((a, b) => b.results.size - a.results.size).filter((r) => {
    const ids = [...r.results.keys()], copy = ids.some((id) => seen.has(id));
    if (!copy) ids.forEach((id) => seen.add(id));
    return !copy;
  });
}

/** Calls, tokens and largest result of each server. */
export function byServer(runs) {
  const out = {};
  for (const { server, tokens } of runs.flatMap((r) => [...r.results.values()])) {
    const s = (out[server] ??= { calls: 0, tokens: 0, largest: 0 });
    s.calls++; s.tokens += Math.round(tokens); s.largest = Math.max(s.largest, Math.round(tokens));
  }
  return Object.fromEntries(Object.entries(out).sort(([, a], [, b]) => b.tokens - a.tokens));
}

function main(root = join(homedir(), '.claude', 'projects')) {
  const files = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.jsonl'));
  const read = (file) => { const text = readFileSync(join(root, file), 'utf8'); return text.includes('"mcp__') ? [{ file, ...runOf(text) }] : []; };
  const runs = unique(files.flatMap(read)).sort((a, b) => b.share - a.share);
  console.log(`${runs.length} runs called an MCP tool. In ${runs.filter((r) => r.share >= LINE).length} of them the results reached ${LINE * 100}% of the context.`);
  console.table(byServer(runs));
  console.log('The runs where they took most:');
  for (const r of runs.slice(0, 5)) console.log(`${String(Math.round(r.share * 100)).padStart(3)}%  ${r.results.size} calls  ${r.file}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv[2]);
