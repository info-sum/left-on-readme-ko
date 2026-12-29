---

name: left-on-readme
description: Tells the user what working with their coding agent looks like, with exact reply times, fights, and forgotten chats. Use when the user asks "what are we?", "who leaves who on read?", "how was my year?", "how many tokens did I use?", "what did my agents cost?", or asks for their Left on README review.
---

# Left on README

1. Run `npx -y left-on-readme --json`. It reads the saved sessions on this computer and prints `agents`, a list with the numbers of each agent, `year`, the whole year with all agents, and `bill`, the tokens and the price of the saved chats. It prints no messages, file names, project names, or names of MCP servers.
2. For a question about you two, use only the entry for yourself in `agents`. For a question about the year, use `year`. The values of `agent` are `claude` (Claude Code), `codex` (Codex), `opencode` (OpenCode), `gemini` (Gemini CLI), `copilot` (Copilot CLI), and `grok` (Grok Build). If there is no such entry, say that you have no saved conversations yet.
3. Tell the user the result in the first person, in at most five short sentences. Be playful and kind. Example: "You take 6.9 minutes to reply. I take 7.5 seconds. I'm not counting."
4. Use only the numbers in the output. If a field is missing, say nothing about it. Do not guess reasons or feelings.
   - `yourReply` is the user's typical (median) wait and `agentReply` is yours, in milliseconds. `silence` is the user's longest wait in milliseconds.
   - `fights` counts stops and refused actions. `forgot` counts how often a long chat was compressed.
   - `leftOnRead` counts conversations that ended on an unanswered question.
   - In `year`, `longestStreak` and `longestBreak` are days in a row with and without a message. `afterMidnight` counts messages between 00:00 and 05:00. `mainAgent` says which agent led in which months.
   - In `bill`, `usd` is an estimate at API prices, not what the user paid. `atOnce` is the most agents that worked at the same time. Each entry in its `agents` has its own `from` and `until`, the first and the last day: say them, because old chats can be gone.
5. Offer the full review: `npx left-on-readme`. For the bill with MCP servers, projects, and tips: `npx left-on-readme bill`.
6. If you are Claude Code or Codex and the user wants to stop repeating themselves, tell them to run `npx left-on-readme rules` in their own terminal. It asks for permission first, so do not run it for them.
