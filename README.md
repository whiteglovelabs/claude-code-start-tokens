# What Claude Code sends before your first word

We opened Claude Code 2.1.358, typed "hi" and read what the API counted: **35,865 tokens**. Eight changes to the settings bring that to **13,562**, 62% less.

One setting that guides recommend for this, `disableBundledSkills`, adds 3,415 tokens when you use it alone.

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

It needs Node 22 or later and no packages. Arguments go to `claude`: `node start.mjs --model opus`. The recording holds your conversation, so the script deletes it at the end and sends nothing anywhere.

## Each change alone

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

One computer (Windows 11), one account, one version, on December 24, 2026. Claude Code changes every few days, so your numbers will differ. Artifacts and the Chrome part depend on your plan and setup. We counted tokens; we did not test whether answers get better or worse. What the wording of a task changes, we measured apart: [315 runs of Claude Code on five hard tasks](https://www.whiteglovelabs.ai/insights/claude-code-prompt-wording?utm_source=github&utm_medium=repository&utm_campaign=marketing-103).

The money is small, about 31 cents for a Sonnet 5.6 session of 100 requests. What you gain is room, at the start and again after every compaction. [The whole story, with what we'd turn off first](https://www.whiteglovelabs.ai/insights/claude-code-start-tokens?utm_source=github&utm_medium=repository&utm_campaign=marketing-93).

MIT. By [WhiteGlove Labs](https://www.whiteglovelabs.ai), Ottawa. A wrong number? Please open an issue.
