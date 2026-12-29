# Left on README

How do you treat your coding agents?

Claude Code, Codex and four other coding agents save every chat to your disk. Left on README goes through those files and tells you who keeps who waiting, how often you cut your agent off, and which of its questions you never answered. It also adds up what it all cost.

```bash
npx left-on-readme
```

![The app: Claude Code calls the user a sweet talker, compares reply times, and shows a receipt for $303+ at API prices. All of it is sample data.](assets/gallery/loop.gif)

[Try the demo](https://rajsb.github.io/left-on-readme/demo.html) on sample data first, if you like.

It runs on your machine. There's no account and no tracking, and it doesn't upload anything.

You need Node.js 22.15 or newer (23.0 to 23.7 won't work) on macOS or Linux. Windows isn't supported yet.

## What you get

- **A label from each agent**, like "ghost" or "control freak", with the rule behind it. You can then ask it questions: who keeps who waiting, whether you fight a lot, whether you're polite. It looks like a chat, but every answer is a template filled in with your numbers.
- **The questions you left on read**, each with the command that reopens that chat.
- **The bill**: tokens and API prices by agent, project, model, month and chat, how many subagents ran, and which MCP servers you use or never touched. It ends with tips for spending less.
- **What you keep typing.** If you've said "use pnpm" thirty times, it probably belongs in your `CLAUDE.md`.
- **Your agents side by side**, and your year as 365 dots.
- **A picture or a short video to post.** They contain numbers, dates, a label and agent names. Messages, folder names and MCP server names stay out.

![The bill, with sample data](assets/screenshots/bill.png)

## Commands

| Command                            |                                                                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx left-on-readme`               | Opens the report                                                                                                                                                          |
| `npx left-on-readme bill`          | Goes straight to the bill                                                                                                                                                 |
| `npx left-on-readme --year 2025`   | Shows another year                                                                                                                                                        |
| `npx left-on-readme rules`         | Suggests lines for `CLAUDE.md` or `AGENTS.md` from what you repeat. It asks first, because your own Claude Code or Codex reads up to 400 of your recent messages to do it |
| `npx left-on-readme vs CODE`       | Compares you with a friend. The code holds their numbers, so nothing is uploaded                                                                                          |
| `npx left-on-readme spinner`       | Puts your numbers in Claude Code's loading line. `spinner off` undoes it                                                                                                  |
| `npx left-on-readme install-skill` | Adds a skill, so you can ask your agent "What are we?"                                                                                                                    |
| `npx left-on-readme mirror`        | An experiment about how you phrase prompts. It shows parts of your messages                                                                                               |
| `npx left-on-readme --json`        | Prints the numbers                                                                                                                                                        |

The report opens at `left-on-readme.localhost`, which is your own computer and works for nobody else. If your browser can't find it, use `localhost` with the same number and key.

## What it reads

| Agent       | Saved chats                                       | Everything you typed      |
| ----------- | ------------------------------------------------- | ------------------------- |
| Claude Code | `~/.claude/projects`                              | `~/.claude/history.jsonl` |
| Codex       | `~/.codex/sessions`, `~/.codex/archived_sessions` | `~/.codex/history.jsonl`  |
| OpenCode    | `~/.local/share/opencode/opencode.db`             |                           |
| Gemini CLI  | `~/.gemini/tmp`                                   |                           |
| Copilot CLI | `~/.copilot/session-state`                        |                           |
| Grok Build  | `~/.grok/sessions`                                |                           |

It follows `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `XDG_DATA_HOME`, `GEMINI_CLI_HOME`, `COPILOT_HOME` and `GROK_HOME`. It doesn't read the Claude or ChatGPT apps, cloud sessions, or Cursor.

Every agent goes back to a different day, so the app shows the dates for each one. The year can go back further than the chats, because Claude Code and Codex keep a separate list of what you typed.

### Keep your chats for longer

Claude Code and Gemini CLI delete chats that you haven't used for 30 days. You can change that, but it doesn't bring back old ones.

| Agent                                                                               | File                      | Setting for a year                                        |
| ----------------------------------------------------------------------------------- | ------------------------- | --------------------------------------------------------- |
| [Claude Code](https://code.claude.com/docs/en/settings-reference#cleanupperioddays) | `~/.claude/settings.json` | `"cleanupPeriodDays": 365`                                |
| [Gemini CLI](https://geminicli.com/docs/cli/session-management/#session-retention)  | `~/.gemini/settings.json` | `"general": { "sessionRetention": { "maxAge": "365d" } }` |

Codex, OpenCode and Copilot CLI don't document a limit. Grok Build only deletes chats if you set `cleanup_ttl_days`.

[SECURITY.md](SECURITY.md) lists every file it reads or writes.

## Accuracy

Every number is counted from the logs, except the price, which is an estimate at public API rates. If you're on a subscription, you paid something else.

A second program in `check/` recounts everything from scratch. On 1,095 public sessions from 87 datasets, the two agreed on every number. Real versions of Claude Code, Codex and OpenCode were also run against a stub model with every action written down, and the app returned the same list.

Known gaps:

- It misses about one real question in four, so your "left on read" count may be too low.
- The bill of Claude Code and Codex was recounted on 14.9 billion public tokens. The other four agents only have unit tests for theirs.
- Claude Code and older versions of Codex don't log what a summary of a long chat used, so the bill can be a little too low.
- Older Claude Code logs don't say who typed a message. Those chats are skipped, and the report says how many.
- Word counts, such as "please" and swearing, only know English.

The labels are jokes. The rules behind them are real, but they don't say whether you're good to work with.

[How it counts](docs/how-it-counts.md) has the definitions, the test data, and the commands to check your own logs.

## Development

```bash
npm install
npm run check
npm run build && node dist/start.js
```

See [CONTRIBUTING.md](CONTRIBUTING.md), including how to add another agent.

## License

MIT. `THIRD_PARTY.txt` lists the licenses of bundled code. The agent logos come from [Lobe Icons](https://github.com/lobehub/lobe-icons). Product names and logos belong to their owners, and this project isn't affiliated with any of them.
