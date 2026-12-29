# Claude Code token usage by version: does an update send more?

```
npx -y github:whiteglovelabs/claude-code-start-tokens 2.1.346 2.1.347
```

The version you have, then the one you think of. Both get the same commands and the same files, and you see what each sends back to the model, with one line at the end: update, wait, or set this.

```
Characters sent for the same work            2.1.346      2.1.347
start of a session                            66,180       66,330  +150 (+0.2%)
  ...
shell: 19k output                             19,199       19,199
shell: 64k output                              2,228        2,228
Read: 300 lines                               20,296       20,296
Read: 4000 lines                              90,524      182,156  +91,632 (+101.2%)
  ...
instruction files loaded: the same 8 in both

Update, and set "env": { "CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS": "25000" } in ~/.claude/settings.json: without it Read: 4000 lines sends 182,156 characters instead of 90,524, with it 90,524 (Claude reads a long file in more pages).
```

Without versions it compares the one you have installed with the newest. No model answers and nothing is billed: a stand-in for the API on your computer asks for each step. It needs Node 22, git and `openssl` (Git for Windows brings one), fetches about 200 MB from npm and takes about half a minute after that. It runs in a folder and a home of its own, so your settings, login and sessions are not read or changed. One question leaves your computer: Claude Code asks Anthropic which features are switched on, here with a made-up key.

Most people need not run it: [`after.csv`](after.csv) has the same rows for every version since 2.1.280, and gets each new one usually within a day.

## An update ate my weekly limit. Was it the program?

People [report](https://github.com/anthropics/claude-code/issues/116934) shell results 3 to 7 times longer since 2.1.346. We gave 71 versions, 2.1.280 to 2.1.358, the same work (December 25, 2026):

- **The same shell command brings back the same output**, to the character, in every version. If your shell results grew, look at what Claude runs: longer commands, or more of them in one call. That is the model's choice. A version's instructions, a new model or your work can change it, and this test can't tell which, so we can't promise that going back helps.
- **Reading one long file whole doubled in 2.1.347**: up to 182,156 characters for our file of 4,000 lines, where 2.1.346 stopped at 90,524. The limit went from 25,000 tokens to 50,000. `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS=25000` puts the old limit back, tested in each version. It only matters if Claude reads long files whole: in 4,339 reads of our own sessions, one was above the old limit.
- **The start** (instructions and tool texts) grew by 19% over those 71 versions, never by more than 3% in one step.

Two things to try when Claude asks for more, neither measured here: a line in your CLAUDE.md to print the lines it needs and not whole files, and `"bashOutputMaxChars"` below its 30,000 (2.1.261 or later). Longer output then goes to a file with a short preview, which costs a second read when Claude needs the rest.

**How the last line is chosen.** A row counts as grown from 10% and 1,000 characters on. Nothing grew: update. A setting undoes it, tried in that same version: set this. Otherwise, or when other instruction files load: wait, with the way to stay on yours. The steps ran the same on Windows 11 and on GitHub's Windows, macOS and Linux machines. They cover the shell, Read and Grep with default settings, not MCP servers or subagents, and leave out the short notes that Claude Code adds between steps, which come and go from run to run.

## Be told after an update

```
/plugin install start-tokens-notice --marketplace whiteglovelabs/claude-code-start-tokens
```

A small plugin. In the first session after an update it reads our table, and speaks only when the new version sends more for the same work, with the setting or the pin that undoes it. It needs `node` and sends nothing. Before 2.1.275: `/plugin marketplace add whiteglovelabs/claude-code-start-tokens`, then `/plugin install start-tokens-notice@claude-code-start-tokens`.

## How old is your CLAUDE.md?

Of the lines in 289 public CLAUDE.md files, 64% were last changed before Claude Opus 5 came out. [`rule-age/`](rule-age/README.md) has the count, one git command that dates your own file, and a script that shows whether Claude still does better with it.

## Which MCP servers fill the context?

`node mcp-share/count.mjs` counts it over your own transcripts and sends nothing. In 568 of our runs, MCP results reached 20% of the context in 21, and 20 of those were a browser, a web search or session logs. [`mcp-share/`](mcp-share/README.md) has the table and a row for each run.

## What each setting costs, in every version

How many tokens Claude Code uses before your first word, and what each setting adds to that or takes off. Measured again for each release, usually within a day.

- **[The table by version](https://www.whiteglovelabs.ai/insights/claude-code-settings-by-version?utm_source=github&utm_medium=repository&utm_campaign=marketing-112)**: what each setting does now, and since when.
- [`versions.csv`](versions.csv): every version since 2.1.200 (July 2026), 24 changes each. [`changes.csv`](changes.csv): each time an effect moved by 500 tokens or changed sides.
- **Follow it**: Watch, Custom, Releases. A [release](https://github.com/whiteglovelabs/claude-code-start-tokens/releases) comes out only when an effect moved or a version sends more for the same work ([feed](https://github.com/whiteglovelabs/claude-code-start-tokens/releases.atom)).

Settings change sides. `"disableBundledSkills": true`, which guides recommend for saving context, took 1,992 tokens off in 2.1.247 and has added about 4,000 since 2.1.248 (August 27, 2026). The changelog says that the Workflow tool's manual moved into a bundled skill; it doesn't say what that does to this setting.

### Measure the settings yourself

```
git clone https://github.com/whiteglovelabs/claude-code-start-tokens
cd claude-code-start-tokens
npm ci
npm run versions 2.1.358
```

It downloads that version from npm, opens it in an empty folder with an empty home, and catches its first request on your computer, so no model answers and nothing is billed. Then it asks the API to count that request, which is free but needs a key in `ANTHROPIC_API_KEY`. Your own Claude Code, its settings and its login are not touched. It takes a minute or two, and needs Node 22 and `openssl` (Git for Windows brings one).

Our table is from Windows 11. On macOS or Linux the tools differ a little (no PowerShell), and so do the numbers.

**What the count is.** The plain start with Claude Sonnet 5.6 in the terminal, signed in with an API key, without the Chrome extension, CLAUDE.md files or MCP servers. Each number stands when two starts agree within 5 tokens. We let four starts be answered to check the free count: it was 122 to 124 tokens above the bill each time, so the differences between settings hold. Anthropic can switch features on without a release; every version in the table was therefore measured with the switches of the day in its `measured` column, and a new version is compared with the one before it on the same day.

**What it is not.** More tokens at the start is not worse by itself: they may be instructions that help. We count; we do not judge a release. For the text of the prompts and their totals, see [Piebald-AI/claude-code-system-prompts](https://github.com/Piebald-AI/claude-code-system-prompts) and [marckrenn/claude-code-changelog](https://github.com/marckrenn/claude-code-changelog).

## See your own

```
git clone https://github.com/whiteglovelabs/claude-code-start-tokens
cd claude-code-start-tokens
node start.mjs
```

It opens Claude Code as you use it. Type any word, wait for the answer and leave with `/exit`. You then see each part of that first request, its size, and what takes it off:

```
29,739 tokens stood in the first request, your own first message included (claude-sonnet-5-6).

   chars   share  part                                            what takes it off
    6734    7.8%  your CLAUDE.md files                            shorter files
    4874    5.7%  tool Agent                                      "permissions": { "deny": ["Agent"] }
    4092    4.8%  list of skills                                  "disableBundledSkills": true, together with "disableWorkflows": true
    ...
```

It needs Node 22 or later and no packages (no `npm ci`). Arguments go to `claude`: `node start.mjs --model opus`. The recording holds your conversation, so the script deletes it at the end and sends nothing anywhere.

## One version in depth: 2.1.358 on a claude.ai plan

The same question asked by hand on December 24, 2026, signed in to claude.ai and with the Chrome extension: **35,865 tokens**, and **13,562** with eight changes, 62% less. The sizes differ from `versions.csv`, because a plan brings other tools than an API key. Every setting in both tables points the same way, except a denied `NotebookEdit`, which hardly counts in either.

Claude Sonnet 5.6 in the terminal, in an empty folder, without CLAUDE.md files or MCP servers of our own. Three plain starts gave the same count to the token.

| Change | Tokens | What you lose |
|---|---|---|
| `"enableArtifact": false` | −6,252 | Pages published on claude.ai |
| deny `PowerShell` | −3,834 | The PowerShell tool, there on Windows beside Bash |
| deny `Agent` | −3,289 | Subagents |
| `--no-chrome` | −2,515 | The browser |
| `"disableWorkflows": true` | −2,148 | Scripts that run many agents |
| `CLAUDE_CODE_DISABLE_CFC_PROMPT=1` | −1,741 | Instructions for the browser; its tools stay |
| deny `ScheduleWakeup` | −1,603 | A `/loop` that sets its own pace |
| deny `AskUserQuestion` | −1,476 | Questions as a menu |
| deny `Grep` | −1,327 | The search tool |
| deny `ReportFindings` | −941 | Review findings as a list |
| `"autoMemoryEnabled": false` | −900 | Notes kept between sessions |
| `"includeGitInstructions": false` | −521 | Built-in commit instructions and the git status snapshot |
| `"disableRemoteControl": true` | −15 | Remote Control |
| deny `Skill` | **+2,631** | Skills |
| `"disableBundledSkills": true` | **+3,415** | Skills that come with Claude Code |
| the same with `"disableWorkflows": true` | −5,214 | Both |
| `CLAUDE_CODE_SIMPLE_SYSTEM_PROMPT=0` | **+12,085** | |
| `ENABLE_TOOL_SEARCH=false` | **+50,602** | |

All of them, and the eight added up one after another: [`measurements.csv`](measurements.csv). "Deny" is a bare tool name in `permissions.deny`.

**Why turning skills off adds tokens.** The Workflow tool keeps its manual in a bundled skill and tells Claude to load it first. Without that skill, Claude Code puts the whole manual in the tool's description, in every request: 24,141 characters where there were 5,894. Turn workflows off in the same edit.

[ishizakahiroshi/claude-code-context-diet](https://github.com/ishizakahiroshi/claude-code-context-diet) found this first, on version 2.1.278.

## The settings

[`settings.json`](settings.json) holds the eight. Don't paste it whole: take off what your team doesn't use, one switch at a time, and run `node start.mjs` after each.

## Limits

One computer (Windows 11) and, for the table above, one account. Your numbers will differ. Artifacts and the Chrome part depend on your plan and setup. We counted tokens; we did not test whether answers get better or worse. What the wording of a task changes, we measured apart: [315 runs of Claude Code on five hard tasks](https://www.whiteglovelabs.ai/insights/claude-code-prompt-wording?utm_source=github&utm_medium=repository&utm_campaign=marketing-103).

The money is small, about 31 cents for a Sonnet 5.6 session of 100 requests. What you gain is room, at the start and again after every compaction. [The whole story, with what we'd turn off first](https://www.whiteglovelabs.ai/insights/claude-code-start-tokens?utm_source=github&utm_medium=repository&utm_campaign=marketing-93).

MIT. By [WhiteGlove Labs](https://www.whiteglovelabs.ai), Ottawa. A wrong number? Please open an issue.
