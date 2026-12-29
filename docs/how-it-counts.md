# How it counts

What each number means, where it comes from, and how it was tested. If this page and the code disagree, that's a bug: please open an issue.

## What counts as what

Every reader produces the same events: message from a person, automatic message, agent activity, turn start, turn end, turn stop, refusal, and summary.

- **Conversation:** a main session with at least one message that a person typed. Subagents, scripts, and scheduled runs do not count.
- **Message from a person:** only when the log proves it. If a log never shows who typed, the whole session is skipped and counted as skipped.
- **Copies:** resumed or forked sessions repeat old records. A record with the same agent, time, and text counts once. A chat and its fork are one conversation. Older versions of Codex write the time of the fork on every copied line, so for them the app skips the copied part. If a fork goes on without a copy, a question or a stop at the end of the first chat counts as answered.
- **Terminal commands after `!`:** not messages, because they go to the terminal.
- **Pasted blocks and app notes:** removed from the text.

## Every number

"Median" means: sort all values and take the middle one. With an even count, take the mean of the two middle values. It is not an average, so one very long night does not change it much. Rounding happens only when a number is shown (`src/shared/format.ts`).

### Times (`src/metrics/replies.ts`)

| Number | How |
|---|---|
| Your typical reply | From the end of an agent's turn to your next message in the same session. Median of all |
| Agent's typical reply | From your message to the first text or action of the agent. Median of all. It is not the time to finish |
| Longest silence | The longest of your replies |
| Left on read | The last finished agent message asks the person something, nothing came after it, and 24 hours have passed. It asks when it ends with `?` or `？`, or when its last paragraph has a question to the person, such as "Do you want me to" or "Should I", and then one more sentence. "Let me know if" is not a question here. If any copy of the session has an answer, it does not count |

Left out of your times: a message that you sent while the agent still worked, a gap of less than 1 second, and a turn that was stopped or failed. A time is measured across nights and weekends, because the log cannot show if you slept. With fewer than 5 values, no median is shown.

### Fights (`src/metrics/fights.ts`)

| Number | How |
|---|---|
| Stopped | You interrupted the agent |
| Refused | You refused an action. Several refusals of one agent message count once. A refusal and the stop it causes count once |
| Plans sent back | A refused plan. Shown apart, and not a fight |
| Fight | Stopped plus refused |
| Walked out | Your stop is the last thing in the conversation, and 24 hours have passed |
| Chats got too long | How often a summary replaced older messages |

A closed question form is not a refusal. An error or a closed app is not a stop.

### Style (`src/metrics/style.ts`)

- **Nice:** please, pls, plz, thanks, thank you, thx, ty.
- **Swear:** wtf, ffs, stupid, idiot, crap, damn, and the usual stronger words with their endings. The list is `WORDS` in the code, and "How is this counted?" below the answer shows it.
- **Confused:** "I don't understand" and its variants, "I don't get it", "I don't follow", "I'm confused", and "what do you mean", with or without the apostrophe.
- Whole words only, and once per message per list. A word inside an address, a file name, or a name in code does not count, such as `api.example.wtf` or `release-please`. Code blocks, quoted lines, and messages of more than 2,000 characters are left out. The lists are English only.
- **Hours:** by the time zone of the computer today.
- **Repeated:** messages of 40 characters or fewer that are not commands. Capitals, punctuation, and emoji are ignored. At least 2 times.
- **Length:** words in each message. Chinese and Japanese have no spaces, so two characters count as one word. For an even count this one uses the upper of the two middle values.

### The label (`src/shared/labels.ts`)

First rule: with fewer than 20 messages or fewer than 5 replies, the label is **Just met**.

Then each habit is divided by its limit. The highest result of 1 or more wins. If two are equal, the first in this table wins. Every habit needs at least 3 cases, except the last two.

| Label | Limit |
|---|---|
| Sweet talker | Nice words in at least 6% of messages |
| Hot-headed | Swear words in at least 1% of messages |
| Mixed signals | "I don't understand", or similar, in at least 1% of messages |
| Night owl | At least 15% of messages from 00:00 to 04:59 |
| Broken record | One short message is at least 6% of messages |
| Ghost | At least 10% of finished conversations left on read |
| Control freak | At least 3 fights for every 2 conversations |
| Dry texter | Median message of 8 words or fewer |
| Oversharer | Median message of 20 words or more |
| Low drama | No habit reached its limit |

Example: 100 messages, 9 nice (9 / 6 = 1.5) and 24 at night (24 / 15 = 1.6) give Night owl.

The limits come from the 93 pairs of a person and an agent in SWE-chat with enough messages. With them, 29 have no habit over its limit, and each other label goes to 0 to 12 of the 93. The first limits were guesses, and with them more than half of the people had enough fights for "Control freak". The limit for the night is our own choice, because those logs have no time zones.

The label is a joke about a count, and not a judgement. The researchers marked where a person pushes back against an agent. The rank correlation of that with our fights for each conversation is 0.10, so there is almost none.

### The year (`src/reports/year.ts`)

| Number | How |
|---|---|
| Messages | Every line of `history.jsonl` of Claude Code and Codex in that year, without commands such as `/clear`. For the other four agents, the messages in the sessions that are still there. A fork repeats messages, and those count once. If an agent has no list on this computer, the first scene says so |
| Active days, streak, gap | Calendar days on this computer's clock. A gap is between two active days, so the time before the first and after the last does not count |
| Main agent | The agent with the most messages in a month. A change is a month with another main agent than the month before |
| Folders you left | Folders with 15 messages or more and then none for 60 days. A folder with a message after that year does not count |
| Price | Tokens of that year in the saved sessions, at the public prices in `src/metrics/pricing.ts`. It is an estimate, and it covers only sessions that still exist. `check/year.py` does not check it, but unit tests do |
| Message on the screen | A repeated message is shown only when it is a common short word, such as "continue". Any other repeated message, and folder names, stay behind a button |

`check/year.py` calculates the year again, from the logs and not from the app's code.

### The bill (`src/metrics/bill.ts`)

It uses all sessions on the disk, also the automatic ones, because they cost money too. Cards, captions, and `--json` get only `billFacts`: counts, prices, and the names of the agents. The names of MCP servers, models, and projects stay in the page.

| Number | How |
|---|---|
| Dates | The first and the last saved chat of each agent, in the last 365 days. Every agent has its own, because they keep chats for different times |
| Tokens | What each answer reports, one time per answer, even if a log or a copied file has it more than once. A Codex thread that starts from another one begins with the total of its parent, which doesn't count again. New versions of Codex also save what a summary of a long chat used. Older versions and Claude Code don't, so those tokens are missing. Older versions of OpenCode save no total, so their reasoning tokens can be missing |
| Price | Those tokens at the public prices in `src/metrics/pricing.ts`, with the higher price for long prompts, fast mode, and Claude in the US only. A plus after the price means that some tokens have no known price and are left out. That includes tokens that OpenAI writes to its cache, because the log doesn't show which of two prices they had |
| Very long chats | Answers that first read more than 200,000 tokens |
| Subagents | Sessions that another session started. A copied log is still one subagent. Codex also starts its own helpers, such as the one that approves commands. Their tokens count, but they are not in the number of subagents |
| Agents at the same time | An agent is at work between two saved steps that are at most five minutes apart, and not after the end of a turn. A copied chat is one agent. An agent that waits for its subagents is at work too. This can miss long steps, so it is a lower limit |
| Servers that did nothing | MCP servers that a session of Claude Code listed, and that no session called |

## The friend comparison

Nothing is uploaded. The numbers are inside the code.

1. You copy your challenge: one sentence, your card link, and `npx left-on-readme vs CODE`.
2. Your friend runs the command. Their computer reads their own logs and unpacks your numbers from the code.
3. Their page shows both. You see nothing, unless they send you their code or picture.

A code looks like `codex-hot-headed-ifht2kp1o2c324`: agent, label, seven packed numbers, and one check character. Times are rounded to steps that are as fine as the text on the card. The check character finds typing mistakes. It does not prove honesty: anyone can make a false code. The website link has the code after `#`, and browsers do not send that part to the web server.

| Round | Who is worse |
|---|---|
| Typical reply | The longer one |
| Longest silence | The longer one |
| Fights in 10 conversations | The higher one. Only if both agents log refusals in the same way |
| Unanswered questions in 10 conversations | The higher one |

Equal text is a tie. More lost rounds means the worse partner. A missing value removes the round.

## What each log can and cannot show

| Agent | Folder (variable) | Limits |
|---|---|---|
| Claude Code | `~/.claude/projects` (`CLAUDE_CONFIG_DIR`) | Deletes sessions after 30 days by default. Logs from before about June 2026 do not show who typed, so we skip them |
| Codex | `~/.codex/sessions`, `archived_sessions` (`CODEX_HOME`) | No exact record of refusals |
| OpenCode | `~/.local/share/opencode/opencode.db` (`XDG_DATA_HOME`) | The text of a custom `/command` looks as if you typed it. Version 2 (checked with 2.6.7) uses new tables in the same file: `session_v2`, `session_message`, `session_part`. An upgrade copies old chats and keeps the old tables, so we read old messages from the old tables and add only what is new. Version 2 does not mark `opencode run` or scheduled prompts, so those count as typed |
| Gemini CLI | `~/.gemini/tmp` (`GEMINI_CLI_HOME`) | Deletes after 30 days by default. No record of summaries. Old versions save a refusal like a stop |
| Copilot CLI | `~/.copilot/session-state` (`COPILOT_HOME`) | Old versions do not always show who typed |
| Grok Build | `~/.grok/sessions` (`GROK_HOME`) | Tested with one version only |

Not read: normal Claude or ChatGPT chats, cloud sessions, other computers, and Cursor (we found no time for each message in its log).

## How it was tested

Two programs calculate everything: the app in `src/`, and a separate one in `check/`, written in Python from this page and not from the app's code. When they disagree, one of them is wrong.

| Data | Result |
|---|---|
| 1,061 sessions from [SWE-chat](https://huggingface.co/datasets/SALT-NLP/SWE-chat) (ODC-BY) and 448 files from 86 other public datasets, Claude Code 2.1.77 to 2.1.356 and Codex 0.95 to 0.177.4 | No difference in the 1,095 that show who typed. Both programs skip the same 414 that don't |
| Claude Code 2.1.358, Codex 0.179.0 and OpenCode 1.18.21 against a stub model, with every action written down | All 45 messages, 8 stops, 2 refusals and 4 unanswered questions found, and nothing else |
| Claude Code with three parallel subagents and an MCP server, against a stub model | Every token, both MCP calls, and four agents at once |
| 73 public Codex chats, raw records | 983 of 983 typed messages |
| OpenCode chats in SWE-chat, raw records | 584 of 584 typed messages |
| 118 endings that the app calls a question, read by hand | All 118 ask the person something |
| 47,000 deliberately damaged logs | No crash |
| Random logs in all six formats (`check/fuzz.py`) | No difference |
| The bill of 14.9 billion tokens in the public Claude Code and Codex chats, and of random logs (`check/bill.py`) | No difference in tokens, prices, models, projects, months, subagents, servers and hours of work |
| 258 Codex threads in which Codex also records the usage of each answer | The same total in every thread |
| 12 mistakes put into the app on purpose, such as a wrong price limit | The random logs find all 12 |

### What this doesn't prove

- Both programs were written for this project, so they could misread a log format in the same way. That happened once: pressing Esc during a command was counted as a refusal, and only the run with the real program showed it.
- The question rule misses about one real question in four, so "left on read" can be too low.
- `check/bill.py` covers Claude Code and Codex. The bills of the other four agents only have unit tests.
- The price is not an invoice. It uses today's public prices for the whole year, and a plan costs something else.
- Most Claude Code chats in SWE-chat are too old to show who typed. The evidence for Claude Code comes from the newer datasets and the runs against a stub model.
- There is less evidence for Gemini CLI, Copilot CLI and Grok Build. The public Gemini CLI sessions lack the file that shows who typed.
- Fights are a count and not a mood. Researchers marked where people push back in SWE-chat, and the rank correlation with the app's fights is 0.10.
- `check/` doesn't cover the rankings, the comparison with a friend, or rounding. Unit tests do.

## Check it yourself

Your own logs, counted by both programs. Each line should say "different 0", "0 different" or "same":

```bash
mkdir -p private
NOW=$(node -p 'Date.now()')
node check/dump.ts $NOW > private/dump.json
python3 check/recount.py $NOW private/dump.json
python3 check/year.py
```

The bill, without the last 15 minutes, because an open chat still changes. It exits with an error if any value differs:

```bash
NOW=$(node -p 'Date.now() - 900000')
node check/bill.ts $NOW > private/bill.json
python3 check/bill.py $NOW private/bill.json
```

Random logs, with any seed:

```bash
python3 check/fuzz.py 7 1200
```

Public logs. This downloads up to 60 sessions per agent and prints the commands that compare them:

```bash
uv run --with huggingface_hub --with pyarrow python check/public.py /tmp/swe-chat 60
```
