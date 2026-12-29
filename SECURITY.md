# Security

## Report a problem

Please do not open a public issue. Use **Security**, then **Report a vulnerability**, in this repository on GitHub. Only the maintainers can read it. Do not include real messages from your logs.

We fix problems in the newest version only. We try to answer within a week. This is a project for fun, so it can take longer.

## What the app reads

- `history.jsonl` of Claude Code and Codex: what you typed in the terminal.
- The saved sessions of the six agents. The README has a list of the folders.
  They also have the counts of tokens, the names of the models, and the names of the tools and MCP servers that your agents used.
- The names and dates of the skills in your agents' folders, to find the ones that you do not use.
- The `settings.json` of Claude Code and Gemini CLI, to see after how many days they delete old chats.

It does not read passwords, keys, or the login files of your agents. But your messages can contain a secret that you pasted, and then the page can show it to you.

## What the app writes

Nothing of its own, for the normal command. Your browser remembers which questions you opened, until you close the tab. The `mirror` page also remembers which suggestions you saved or dismissed.

- If you use OpenCode, SQLite can create or update two helper files next to its database, `opencode.db-shm` and `opencode.db-wal`. The app opens the database only for reading.
- `spinner` changes one setting, `spinnerVerbs`, in the `settings.json` of Claude Code. It saves the old value next to it.
- `install-skill` adds one file to the skills folder of each agent. It never replaces one.
- `rules` makes an empty temporary folder for your agent, and deletes it at the end.

## What the app sends

Nothing, for the normal command. The program opens no connection to another computer and asks no DNS server. The page has a content policy that blocks network requests, and the local server only answers your own computer, at an address with a new random key for each run.

- `rules` starts your own `claude` or `codex` command with up to 400 of your messages. It shows what it will send, and it asks first. Those messages go to the company behind that agent.
- `npx` downloads the app from npm, so npm sees your request.
- A link in the page opens another website only when you click it.

## What helps us most

- A way to make the page run code from a log. The text of a message is untrusted.
- A way for another website or another computer to read the review.
- Text from a message, or the name of a folder or an MCP server, in a card, a video, a link, or a code.
- A log file that makes the app write, delete, or start something.
