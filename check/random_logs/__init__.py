"""Random logs in the format of each agent. The same seed always gives the same logs."""

import json
import sqlite3

from . import claude, codex, copilot, gemini, grok, opencode, opencode_2
from .histories import write_histories
from .shared import START, new_id, rng, write_lines
from .usage import CodexMeter

HOUR = 3_600_000
LATER = 10**10


def write_all(root, total):
    """Writes `total` chats of Claude Code and Codex, and half as many of each other agent."""

    for number in range(total):
        write_chat = write_claude if number % 2 else write_codex
        write_chat(root, number, START + number * HOUR)

    for number in range(total // 2):
        start = START + number * HOUR
        gemini.write_chat(root / f".gemini/tmp/p{number}", number, start)
        copilot.write_chat(root / f"copilot/session-state/p{number}", number, start)
        grok.write_chat(root / f"grok/sessions/folder/k{number}", start)

    write_opencode(root / "opencode", total // 2)
    write_histories(root, total * 2)


def write_claude(root, number, start):
    folder = root / "claude/projects/p"
    rows = claude.chat(number, start)

    write_lines(folder / f"s{number:05}.jsonl", rows)

    # Claude Code writes a chat that continues into a new file, which starts with a copy.
    if number % 10 == 1:
        write_lines(folder / f"s{number:05}-copy.jsonl", rows + claude.chat(number, start + LATER))

    # A fork has a name of its own, which can sort before the first chat.
    if number % 10 == 3:
        name = rng.choice([f"a{number:05}", f"z{number:05}"])
        fork = rows + claude.chat(number, start + LATER)
        write_lines(folder / f"{name}.jsonl", [{**row, "sessionId": name} for row in fork])

    if number % 6 == 1:
        # The chat of some subagents is gone.
        parent = rng.choice([f"s{number:05}", f"s{number}", "deleted"])

        for _ in range(rng.randint(1, 4)):
            name, subagent = new_id("agent-"), claude.subagent(number, start)
            write_lines(folder / parent / f"subagents/{name}.jsonl", subagent)

            if number % 4 == 1:
                write_lines(folder / f"z{number}/subagents/{name}.jsonl", subagent)


def write_codex(root, number, start):
    folder = root / "codex/sessions"
    meter = CodexMeter()
    rows = codex.chat(number, start, meter)

    write_lines(folder / f"rollout-{number:05}.jsonl", rows)

    is_person = rows[0]["payload"]["source"] in ("cli", "vscode")

    if number % 10 == 2 and is_person:
        fork = codex.fork(rows, number, start + LATER, meter)
        write_lines(folder / f"rollout-{number:05}-fork.jsonl", fork)

    if number % 6 == 0:
        parent = rng.choice([f"c{number}", f"c{number}", "deleted"])
        for child in range(rng.randint(1, 4)):
            subagent = codex.subagent(f"{number}-{child}", parent, start, meter)
            write_lines(folder / f"rollout-{number:05}-{child}.jsonl", subagent)


def write_opencode(folder, total):
    """An upgrade to OpenCode 2 keeps the old tables, and a new install has only the new ones."""

    folder.mkdir()

    upgraded = sqlite3.connect(folder / "opencode.db")
    upgraded.executescript(opencode.TABLES)

    for number in range(total):
        opencode.Chat(upgraded, f"ses_{number:05}", START + number * HOUR).write()

    upgraded.executescript(opencode_2.TABLES)

    fresh = sqlite3.connect(folder / "opencode-new.db")
    fresh.executescript(opencode_2.TABLES)

    for number in range(total):
        session = f"ses_{number:05}"
        old = old_messages(upgraded, session)

        if number % 3:
            last = max((message["time"]["created"] for _, message in old), default=None)
            start = START if last is None else last + 10**7
            opencode_2.Chat(upgraded, session, start, old).write()

        opencode_2.Chat(fresh, f"ses_new{number:05}", START + number * HOUR + 7).write()

    for db in (upgraded, fresh):
        db.commit()
        db.close()


def old_messages(db, session):
    query = "select id, data from message where session_id = ? order by rowid"
    return [(key, json.loads(data)) for key, data in db.execute(query, (session,))]
