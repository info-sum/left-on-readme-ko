# Contributing

Small pull requests are easiest to review. For anything big, open an issue first so you don't spend time on something that won't fit.

```bash
npm install
npm run check                          # types, lint, tests
npm run build:site && node dist/start.js
npm run site                           # website and demo on http://localhost:8000
```

You need Node.js 22.15 or newer, and Python 3 for `check/`. The demo uses sample data, so it's safe for screenshots.

## Ground rules

- **Numbers come from logs.** If a log can't show something, leave it out and say so.
- **Nothing leaves the computer.** No analytics, remote fonts or API calls.
- **Shared pictures, videos, links and codes contain no message text.** Only `CardFacts`, `YearFacts` and `BillFacts` from `src/reports/facts.ts` may reach them.
- **No runtime dependencies**, so `npx` stays fast.
- Pages have to work with a keyboard, a screen reader, reduced motion, and at 320 pixels wide.

## Changing a calculation

[docs/how-it-counts.md](docs/how-it-counts.md) defines every number. Change it there, in `src/`, and in `check/` (`recount.py`, `activity.py`, `year.py` or `bill.py`, `prices.py` for a price, or `readers/` and `usage.py` for a log format). Write the second version from the definition rather than from the first one, since its job is to catch mistakes. Then compare them on random logs:

```bash
python3 check/fuzz.py 7 1200
```

It should report no differences and exit with 0.

## Adding an agent

Add it to `src/shared/agents.ts`. TypeScript will then point at the two missing pieces: a reader in `src/logs` and a logo in `web/ui/logos.tsx`. Add the format to `check/readers` and `check/random_logs` too.

In the pull request, say how you know who typed each message. The best evidence is a test chat where you wrote down what you typed.

## Private data

Never put real logs in an issue, a test or a commit. Write a short made-up one with the same shape. `.gitignore` blocks `*.jsonl` for this reason.

## Style

Biome formats TypeScript and CSS (`npm run format`), and [Ruff](https://docs.astral.sh/ruff/) formats Python. Leave a blank line between the steps of a function, and keep a value next to the one line that checks it. Comment on why, not what.

Contributions are under the project's MIT license. Please also read the [code of conduct](CODE_OF_CONDUCT.md).
