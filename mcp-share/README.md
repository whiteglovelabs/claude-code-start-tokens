# Which MCP servers fill the context?

Your own runs, on your computer. It reads `~/.claude/projects` and sends nothing. Node 22 or later:

```
node mcp-share/count.mjs
```

```
568 runs called an MCP tool. In 21 of them the results reached 20% of the context.
```

Under that line stands a table by server (calls, tokens, largest result), then the five runs where MCP results took most. Another folder of transcripts: `node mcp-share/count.mjs <folder>`.

What to do with a server that stands out: [the page with the whole method](https://www.whiteglovelabs.ai/insights/mcp-responses-context-window?utm_source=github&utm_medium=repository&utm_campaign=marketing-225).

## Ours

All 568 runs of our own Claude Code agents that began December 11 to 28, 2026 and called an MCP tool, client work left out, by the server that returned most of the run's MCP tokens:

| | runs | 20% of the context or more | highest | tokens a call |
|---|---|---|---|---|
| browser | 67 | 14 | 41% | 705 |
| web search | 15 | 3 | 62% | 2,099 |
| session logs | 13 | 3 | 90% | 6,414 |
| notes, library docs, page publishing | 466 | 1 | 24% | 1,254 |
| other | 7 | 0 | 11% | 2,438 |

- **It is the pile, not one answer.** Of the 461 runs with fewer than 5 MCP calls, none reached 20%.
- **Four characters a token misses most of it.** On text alone that estimate finds 5 of the 21 runs. The text came to 2.4 characters a token, and a screenshot has no characters.
- Shell output reached 20% in 462 of the same runs.

[`runs.csv`](runs.csv) has one row a run. There the text is counted by Anthropic's free token counter for the model of the run, and a screenshot by its size, one token for each 28 by 28 pixels. `count.mjs` estimates with the averages, 2.4 characters a token and 800 tokens a screenshot: over the same runs it also gives 21, 18 of them the same.

A run is one transcript, a session or a subagent, up to its first compaction. The share is all its MCP results against its largest context, so a result dropped earlier still counts. A resumed or forked run counts once. The definitions of the tools are not counted.
