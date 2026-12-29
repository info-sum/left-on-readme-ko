"""The lists of typed messages that Claude Code and Codex keep.

Some messages are from a saved chat, some are from a chat that is gone, and some lines are broken.
"""

import datetime
import json

from .shared import TEXTS, happens, rng, unstamp

FOLDERS = ["/w/a", "/w/a/", "/w/a/.claude/worktrees/x", "/w/b", "/w/c", None]

MORE_TEXTS = [
    "go",
    "Go!",
    "do it",
    "no, stop",
    "Actually, undo that",
    "that's wrong",
    "yes go ahead",
    "!ls",
    "/w/a/file.png look",
    "[Pasted text #1 +20 lines] fix",
    "héllo wörld",
    "",
    "   ",
    "why does it don’t",
    "no problem, go",
    "no worries",
]

BROKEN = ["{", "", "null", "[]", '"x"', "{}", '{"timestamp": "2026", "display": 5, "ts": 5}']
FIRST_MOMENT, LAST_MOMENT = 1_735_600_000_000, 1_799_000_000_000


def write_histories(root, total):
    lines = {"claude": [], "codex": []}
    add_lost_chats(lines, total)

    claude = (root / "claude/projects/p").glob("s?????.jsonl")
    codex = (root / "codex/sessions").glob("rollout-?????.jsonl")

    add_saved_chats(lines["claude"], claude, claude_text, "s")
    add_saved_chats(lines["codex"], codex, codex_text, "c")
    write_history(root / "claude", lines["claude"], claude_line)
    write_history(root / "codex", lines["codex"], codex_line)


def add_lost_chats(lines, total):
    """Nobody works in the quiet months, so the year has long gaps too."""
    quiet = {rng.randint(1, 12) for _ in range(3)}

    for _ in range(total):
        at = rng.randint(FIRST_MOMENT, LAST_MOMENT)
        if datetime.datetime.fromtimestamp(at / 1000, datetime.timezone.utc).month in quiet:
            continue

        agent = rng.choice(["claude", "claude", "codex"])
        chat = rng.choice([f"old{rng.randint(1, 60)}", None])
        text = rng.choice(TEXTS + MORE_TEXTS)

        lines[agent].append((at, text, chat, rng.choice(FOLDERS)))


def add_saved_chats(lines, files, text_of, prefix):
    for file in sorted(files):
        chat = f"{prefix}{int(file.stem[-5:])}"

        for row in map(json.loads, file.read_text().splitlines()):
            text = text_of(row)
            if isinstance(text, str) and happens(0.6):
                at = int(unstamp(row["timestamp"]) * 1000) + rng.randint(-900, 900)
                lines.append((at, text, chat, rng.choice(FOLDERS)))


def claude_text(row):
    is_typed = row.get("origin") == {"kind": "human"}
    return row["message"]["content"] if is_typed else None


def codex_text(row):
    is_typed = row["payload"].get("type") == "user_message"
    return row["payload"]["message"] if is_typed else None


def claude_line(at, text, chat, folder):
    return {
        "timestamp": at,
        "display": text,
        "project": folder,
        "sessionId": chat,
        "pastedContents": {},
    }


def codex_line(at, text, chat, _folder):
    return {"ts": at // 1000, "text": text, "session_id": chat}


def write_history(folder, lines, make_line):
    rng.shuffle(lines)
    rows = [json.dumps(make_line(*line)) for line in lines] + BROKEN
    (folder / "history.jsonl").write_text("\n".join(rows) + "\n")
