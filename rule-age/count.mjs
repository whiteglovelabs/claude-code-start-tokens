// node rule-age/count.mjs [raw.json]: how old is each line of the CLAUDE.md and AGENTS.md files of GitHub's most starred active repositories?
// Reads GitHub with GH_TOKEN (about 2,500 calls, 3 minutes) and writes files.csv: one row a file, its lines by the newest Claude Opus on the day each was last changed.
// With raw.json it keeps what it read there, and counts from it when it exists. It keeps no text of any file in files.csv.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Launch days: https://platform.claude.com/docs/en/release-notes/overview */
export const MODELS = [['4.5', '2025-11-24'], ['4.6', '2026-02-05'], ['4.7', '2026-04-16'], ['4.8', '2026-05-28'], ['5', '2026-07-24'], ['5.5', '2026-09-22'], ['5.6', '2026-12-21']];
const ERAS = ['older', ...MODELS.map(([m]) => m)];
export const eraOf = (at) => MODELS.findLast(([, day]) => at.slice(0, 10) >= day)?.[0] ?? 'older';

/** The model a commit says wrote it: the name in a Co-Authored-By line, "Claude" when that line names no version, '' without one. */
export function writerOf(message) {
  const names = [...message.matchAll(/^co-authored-by:\s*(claude\b[^<\n]*)/gim)].map((m) => m[1].trim());
  return names.find((n) => /\d/.test(n))?.replace(/\s*\(.*\)$/, '') ?? (names.length ? 'Claude' : '');
}

/** One file: its lines that are not blank, by era of their last change; and how many a named model, or Claude without a version, helped to write. */
export function rowOf({ repo, stars, path, text, ranges }) {
  const lines = text.split('\n'), by = Object.fromEntries(ERAS.map((e) => [e, 0]));
  let named = 0, claude = 0;
  for (const r of ranges) for (let i = r.from; i <= r.to; i++) {
    if (!lines[i - 1]?.trim()) continue;
    by[eraOf(r.at)]++;
    const w = writerOf(r.message);
    if (w === 'Claude') claude++; else if (w) named++;
  }
  return [repo, stars, path, ERAS.reduce((n, e) => n + by[e], 0), ...ERAS.map((e) => by[e]), named, claude, ranges.map((r) => r.at.slice(0, 10)).sort().at(-1)];
}
export const HEAD = ['repo', 'stars', 'file', 'lines', ...ERAS.map((e) => (e === 'older' ? 'before_opus_4.5' : `opus_${e}`)), 'model_named', 'claude_no_version', 'last_changed'];

async function ask(query, tries = 4) {
  for (let i = 1; ; i++) try {
    const r = await fetch('https://api.github.com/graphql', { method: 'POST', headers: { authorization: `bearer ${process.env.GH_TOKEN}`, 'user-agent': 'rule-age' }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(25_000) });
    const j = await r.json();
    if (j.data) return j.data;
    throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  } catch (e) {
    if (i === tries) { console.error(e.message); return null; }
    await new Promise((ok) => setTimeout(ok, 3000 * i));
  }
}
async function pool(list, n, work) { const it = list.values(); await Promise.all(Array.from({ length: n }, async () => { for (const x of it) await work(x); })); }

// GitHub's search shows 1,000 results at most, so the stars are cut into bands that each hold fewer.
const BANDS = ['>=60000', '40000..59999', '30000..39999', '25000..29999', '21000..24999', '18000..20999', '16000..17999', '14500..15999', '13000..14499', '12000..12999', '11000..11999', '10000..10999'];
const blob = (path) => `object(expression:"HEAD:${path}"){... on Blob{text}}`;
async function read(since) {
  const repos = new Map(), files = [];
  await pool(BANDS, 4, async (band) => {
    for (let after = null; ;) {
      const d = await ask(`{search(type:REPOSITORY,first:30,after:${JSON.stringify(after)},query:"stars:${band} fork:false archived:false pushed:>${since}"){pageInfo{hasNextPage endCursor} nodes{... on Repository{nameWithOwner stargazerCount claude:${blob('CLAUDE.md')} agents:${blob('AGENTS.md')}}}}}`);
      if (!d) return;
      for (const r of d.search.nodes) if (r) repos.set(r.nameWithOwner, r);
      if (!d.search.pageInfo.hasNextPage) return;
      after = d.search.pageInfo.endCursor;
    }
  });
  for (const r of repos.values()) for (const [key, path] of [['claude', 'CLAUDE.md'], ['agents', 'AGENTS.md']]) if (r[key]?.text) files.push({ repo: r.nameWithOwner, stars: r.stargazerCount, path, text: r[key].text });
  await pool(files, 10, async (f) => {
    const [owner, name] = f.repo.split('/');
    const d = await ask(`{repository(owner:"${owner}",name:"${name}"){object(expression:"HEAD"){... on Commit{blame(path:"${f.path}"){ranges{startingLine endingLine commit{committedDate message}}}}}}}`);
    f.ranges = d?.repository?.object?.blame?.ranges.map((r) => ({ from: r.startingLine, to: r.endingLine, at: r.commit.committedDate, message: r.commit.message }));
  });
  return { day: new Date().toISOString().slice(0, 10), repos: repos.size, files };
}

async function main([keep]) {
  const raw = keep && existsSync(keep) ? JSON.parse(readFileSync(keep, 'utf8')) : await read('2026-09-22');
  if (keep && !existsSync(keep)) writeFileSync(keep, JSON.stringify(raw));
  const rows = raw.files.filter((f) => f.ranges?.length).map(rowOf).sort((a, b) => b[1] - a[1] || (a[2] < b[2] ? -1 : 1));
  writeFileSync(new URL('files.csv', import.meta.url), `${[HEAD, ...rows].map((r) => r.join(',')).join('\n')}\n`);
  console.log(`${raw.day}: ${raw.repos} repositories, ${rows.length} files, ${raw.files.length - rows.length} unread`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
