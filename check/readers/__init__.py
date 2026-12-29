"""One reader for each agent, written from the description of its logs and not from src/."""

import re

from . import claude, codex, copilot, gemini, grok, opencode
from .shared import CLAUDE, CODEX, COPILOT, GEMINI, GROK, OPENCODE, has_table, open_database

READERS = {
    "claude": claude.read,
    "codex": codex.read,
    "opencode": opencode.read,
    "gemini": gemini.read,
    "copilot": copilot.read,
    "grok": grok.read,
}


def all_sessions():
    """Every saved chat, as (agent, path)."""

    codex_files = [
        path
        for folder in ("sessions", "archived_sessions")
        for path in sorted((CODEX / folder).rglob("rollout-*"))
        if re.search(r"\.jsonl(\.zst)?$", path.name)
    ]

    gemini_files = [
        path
        for path in sorted((GEMINI / "tmp").rglob("session-*"))
        if path.suffix in (".json", ".jsonl")
    ]

    files = {
        "claude": sorted((CLAUDE / "projects").rglob("*.jsonl")),
        "codex": codex_files,
        "opencode": opencode_sessions(),
        "gemini": gemini_files,
        "copilot": sorted((COPILOT / "session-state").rglob("events.jsonl")),
        "grok": sorted((GROK / "sessions").rglob("updates.jsonl")),
    }

    return [(agent, path) for agent, paths in files.items() for path in paths]


def opencode_sessions():
    """OpenCode has one database for all chats, so a chat is the database, a # sign, and its id."""
    sessions = []

    for file in sorted(OPENCODE.glob("opencode*.db")):
        with open_database(file) as db:
            tables = [table for table in ("session", "session_v2") if has_table(db, table)]
            ids = {key for table in tables for (key,) in db.execute(f"select id from {table}")}

        sessions += [f"{file}#{key}" for key in sorted(ids)]

    return sessions
