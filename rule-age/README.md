# How old are the lines Claude reads before it starts?

Which lines to keep, cut or test after a model upgrade: [the table and the whole method](https://www.whiteglovelabs.ai/insights/how-old-is-your-claude-md?utm_source=github&utm_medium=repository&utm_campaign=marketing-165).

Date your own file. In the folder that holds it:

```
git blame --line-porcelain CLAUDE.md | awk '/^committer-time /{t=$2} /^\t/{if(/^\t[ \t\r]*$/)next; n++; if(t<1784851200)o++} END{printf "%d of %d lines (%d%%) are older than Claude Opus 5\n",o,n,100*o/n}'
```

`1784851200` is July 24, 2026, the day Claude Opus 5 came out. It needs git and nothing else, and sends nothing. In a shallow clone, run `git fetch --unshallow` first, or old lines look new. If `CLAUDE.md` is a link to another file, name that file instead. To see those lines:

```
git blame --line-porcelain CLAUDE.md | awk '/^committer-time /{t=$2} /^\t/&&!/^\t[ \t\r]*$/&&t<1784851200{sub(/^\t/,"");print}'
```

## In public

On December 27, 2026 we read the root `CLAUDE.md` and `AGENTS.md` of 4,022 repositories: what GitHub's search returned with 10,000 stars or more, not archived, not a fork, with a push after September 22. Files of 10 lines or more, blank lines left out:

| | CLAUDE.md | AGENTS.md |
|---|---|---|
| files | 289 | 1,299 |
| lines | 43,507 | 149,533 |
| last changed before Claude Opus 5 (July 24, 2026) | 64% | 42% |
| last changed before Claude Opus 4.6 (February 5, 2026) | 33% | 10% |
| files with no change since Claude Opus 5 | 69 | 105 |

[`files.csv`](files.csv) has one row a file, short ones too: its lines by the newest Claude Opus on the day each was last changed, and how many come from a commit that names the model that helped to write it.

- A line counts from its last change, so a line that was only moved or wrapped again looks new. The real ages are higher, never lower, except where a history was rewritten.
- Old is not wrong. A build command stays true under any model. Which lines still help is what the next command asks.
- Again, with your own token: `GH_TOKEN=$(gh auth token) node rule-age/count.mjs`

## Does your file still help?

```
bash rule-age/try.sh "<git folder>" CLAUDE.md claude-opus-5-6 "<a task>" "<command that passes when it is done>"
```

It gives Claude the task five times with your file and five times without it, on copies, and your own command decides each run. Tried on a small folder with one made-up rule, on Claude Opus 4.5 and on 5.6: 5 of 5 passed with it, 0 of 5 without.

- If the folder also has an `AGENTS.md`, Claude [reads that one](https://code.claude.com/docs/en/memory) in the runs without `CLAUDE.md`.
- **Keep the test out of the folder.** When ours lay in it, 4 of 5 runs without the rule passed as well: Claude could read there what was asked.
- To ask about one line, commit a copy of the folder without that line and compare the two.
- Five runs show a large effect only. 4 of 5 against 3 of 5 says nothing.
- Each run uses your plan or your API key like any other task.
- Take a task on which the rule once mattered. A task that never touches it passes both ways.

Claude Opus 4.5 [stops answering on the Claude API on January 22, 2027](https://platform.claude.com/docs/en/about-claude/model-deprecations). To see whether a newer model made a line needless, run the old one before that day.
