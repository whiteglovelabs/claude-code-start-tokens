// What a row means, and what to do about a difference. Used by the command (compare.mjs) and by the notice at the start of a session (notice.mjs).

/** The parts of the start, then the result of each fixed step, in characters. The names are the columns of after.csv. */
export const START = ['system prompt', 'tool texts', 'first message'];
export const STEPS = ['shell: 1k output', 'shell: 19k output', 'shell: 64k output', 'shell: 19k output of a failed command', 'shell: grep with 300 hits', 'Read: 300 lines', 'Read: 4000 lines', 'Grep: 300 hits', 'reminders between steps'];
/** A setting that may undo a growth. Each version is measured with it too, so it is only named where it works. */
export const FIXES = {
  'shell: 64k output': { settings: { bashOutputMaxChars: 30000 }, say: '"bashOutputMaxChars": 30000 in ~/.claude/settings.json', costs: 'Claude opens the saved file when it needs the rest' },
  'Read: 4000 lines': { env: { CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS: '25000' }, say: '"env": { "CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS": "25000" } in ~/.claude/settings.json', costs: 'Claude reads a long file in more pages' },
};
export const withFix = (row) => `${row} (with the setting)`;
export const FILES = 'instruction files loaded';
export const COLUMNS = [...START, ...STEPS, ...Object.keys(FIXES).map(withFix), FILES];

/** after.csv as { version: { column: number, or null where the version has no such tool } }. */
export function parse(csv) {
  const [head, ...rows] = csv.trim().split(/\r?\n/).map((l) => l.split(','));
  return Object.fromEntries(rows.map((r) => [r[0], Object.fromEntries(head.slice(2).map((h, i) => [h, h === FILES ? r[i + 2] : r[i + 2] === '' ? null : Number(r[i + 2])]))]));
}

/** More by a tenth and by 1,000 characters, about 250 tokens: less is no reason to do anything. */
const more = (a, b) => a !== null && b !== null && b > a * 1.1 && b - a >= 1000;
export const start = (rows) => START.reduce((n, c) => n + rows[c], 0);
const n = (x) => Math.round(x).toLocaleString('en');
const files = (rows) => rows[FILES].split(' + ').filter(Boolean);

/** { say: 'update' | 'set' | 'wait', text } for someone on version `a` (rows `before`) who thinks of `b` (rows `after`). */
export function verdict(a, before, b, after) {
  const grown = STEPS.filter((c) => more(before[c], after[c]));
  const fixed = grown.filter((c) => FIXES[c] && after[withFix(c)] !== null && !more(before[c], after[withFix(c)]));
  const why = grown.filter((c) => !fixed.includes(c)).map((c) => `${c} went from ${n(before[c])} to ${n(after[c])} characters`);
  if (more(start(before), start(after))) why.unshift(`the start of a session went from ${n(start(before))} to ${n(start(after))} characters`);
  const lost = files(before).filter((f) => !files(after).includes(f)), gained = files(after).filter((f) => !files(before).includes(f));
  if (lost.length) why.push(`it no longer loads ${lost.join(', ')}`);
  if (gained.length) why.push(`it now also loads ${gained.join(', ')}`);
  if (why.length) return { say: 'wait', text: `Wait: with ${b}, ${why.join('; ')}. To stay: claude install ${a}, and "env": { "DISABLE_AUTOUPDATER": "1" } in ~/.claude/settings.json.` };
  if (fixed.length) return { say: 'set', text: `Update, and set ${fixed.map((c) => `${FIXES[c].say}: without it ${c} sends ${n(after[c])} characters instead of ${n(before[c])}, with it ${n(after[withFix(c)])} (${FIXES[c].costs})`).join('; and ')}.` };
  return { say: 'update', text: `Update: for the same work, no part of what ${b} sends grew by a tenth over ${a}.` };
}

/** For the text of a GitHub release: what `version` sends more than the one ahead of it in after.csv, or ''. */
export function news(csv, version) {
  const table = parse(csv), all = Object.keys(table), before = all[all.indexOf(version) + 1];
  if (!table[version] || !before) return '';
  const { say, text } = verdict(before, table[before], version, table[version]);
  return say === 'update' ? '' : `**For someone on ${before}.** ${text}\n\nMeasured with the same commands and files in both versions, without a model. See for yourself: \`npx -y github:whiteglovelabs/claude-code-start-tokens ${before} ${version}\``;
}
