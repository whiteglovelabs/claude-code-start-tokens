# Start Tokens Notice

Claude Code updates itself, and some versions send more to the model for the same work. In the first session after an update, this plugin tells you when yours does, and gives the setting or the version pin that undoes it. When nothing grew by a tenth, it says nothing.

The numbers come from [a public table](https://github.com/whiteglovelabs/claude-code-start-tokens/blob/main/after.csv): every version does the same commands and file reads, and what each sends is counted. New versions usually join it within a day.

## Install

```
/plugin install start-tokens-notice --marketplace whiteglovelabs/claude-code-start-tokens
```

It needs `node` on your path. Without it, nothing is shown.

## What you see

The line is for you: it is shown at the start of the session and is not sent to Claude.

1. **An update that a setting undoes**, 2.1.346 to 2.1.347:

   > Claude Code went from 2.1.346 to 2.1.347. Set "env": { "CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS": "25000" } in ~/.claude/settings.json: without it Read: 4000 lines sends 182,156 characters instead of 90,524, with it 90,524 (Claude reads a long file in more pages).

2. **A jump over many versions that no setting undoes**, 2.1.280 to 2.1.358:

   > Claude Code went from 2.1.280 to 2.1.358. Wait: with 2.1.358, the start of a session went from 56,215 to 66,897 characters. To stay: claude install 2.1.280, and "env": { "DISABLE_AUTOUPDATER": "1" } in ~/.claude/settings.json.

3. **An update that sends no more**, 2.1.353 to 2.1.358: no line at all.

It only suggests. It changes no setting and no version.

## What it reads, keeps and sends

- **Runs**: `notice.mjs`, once at the start of a new session.
- **Reads**: the Claude Code version, and whether you already set `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS`. Never your prompts, files or conversations.
- **Fetches**: that table, from `raw.githubusercontent.com`, only after an update, and at most once an hour until the new version is in it. GitHub sees the request as it sees any download; it carries nothing about you or your version.
- **Keeps**: the last version it saw and the time it last asked, in the plugin's own data folder on your computer. Uninstalling the plugin removes it.
- **Sends**: nothing to us or anyone else. We collect no data.

## Nothing shown, or a wrong number?

It is silent in the first session after you install it, which only notes your version, and when the new version is not in the table yet. To compare two versions yourself, without a model and without a bill:

```
npx -y github:whiteglovelabs/claude-code-start-tokens 2.1.346 2.1.347
```

For anything else, [open an issue](https://github.com/whiteglovelabs/claude-code-start-tokens/issues). MIT, by [WhiteGlove Labs](https://www.whiteglovelabs.ai), Ottawa.
