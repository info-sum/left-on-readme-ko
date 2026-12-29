"""Every message that a person typed, from the lists of two agents and from all saved chats."""

import json
import re
from collections import defaultdict, namedtuple

from readers import READERS, all_sessions
from readers.shared import CLAUDE, CODEX, END, PERSON, has_table, open_database, records

Message = namedtuple("Message", "at agent text chat folder")

# A list and a saved chat can give the same message a slightly different time.
CLOSE_MS = 5000


def all_messages():
    """The messages in the order of time, and the last text of each turn by (agent, time)."""

    listed = listed_messages()
    by_chat = defaultdict(list)

    for message in listed:
        by_chat[message.agent, message.chat].append(message)

    folders, ends, extra, seen = {}, {}, [], set()

    for agent, path in all_sessions():
        rows = READERS[agent](path).rows
        chat, folder = chat_and_folder(agent, path)

        # A chat that the readers leave out can still say where it was.
        folders[agent, chat] = folder or folders.get((agent, chat))

        said = [row for row in rows if row.tag in PERSON]

        if said:
            for row in rows:
                if row.tag == END:
                    ends.setdefault((agent, row.when), row.text)

        fresh = []

        for row in said:
            key = (agent, row.when, row.text[:200])
            if key not in seen:
                seen.add(key)
                fresh.append(Message(row.when, agent, row.text, chat, folder))

        extra += only_saved(fresh, by_chat[agent, chat], listed)

    listed = [m._replace(folder=m.folder or folders.get((m.agent, m.chat))) for m in listed]
    messages = [m for m in listed + extra if m.text.strip() and not is_command(m.text)]

    return sorted(messages, key=lambda m: m.at), ends


def listed_messages():
    messages = []

    for record in records_if_exists(CLAUDE / "history.jsonl"):
        chat, folder = record.get("sessionId"), record.get("project")
        message = (record.get("timestamp"), "claude", record.get("display"), chat, folder)
        messages.append(Message(*message))

    for record in records_if_exists(CODEX / "history.jsonl"):
        at = record["ts"] * 1000 if "ts" in record else None
        messages.append(Message(at, "codex", record.get("text"), record.get("session_id"), None))

    messages = [m for m in messages if m.at and isinstance(m.text, str)]

    return [m._replace(chat=m.chat or None, folder=m.folder or None) for m in messages]


def records_if_exists(file):
    return [record for _, record in records(file)] if file.exists() else []


def only_saved(messages, same_chat, listed):
    """The messages of a saved chat that are not in the list.

    A saved message is in the list when the same chat has the same beginning there, or something
    at the same moment. A fork has copies with another chat, so all chats count at the end.
    """
    free, rest = list(same_chat), []

    for message in messages:
        twins = [m for m in free if start(m) == start(message)]
        twins += [m for m in free if is_close(m, message)]

        if twins:
            free.remove(twins[0])
        elif not any(is_copy(m, message) for m in listed):
            rest.append(message)

    return rest


def start(message):
    return without_pasted(message.text)[:30]


def is_close(one, other):
    return abs(one.at - other.at) <= CLOSE_MS


def is_copy(one, other):
    return one.agent == other.agent and is_close(one, other) and start(one) == start(other)


def without_pasted(text):
    """The list has a note instead of a pasted text."""
    return re.sub(r"\[(Pasted text|Image|\.\.\.Truncated text) #\d+[^\]]*\]", " ", text).strip()


def is_command(text):
    return re.match(r"!|/[\w:.-]+(\s|$)", text, re.A)


def chat_and_folder(agent, path):
    if agent == "claude":
        rows = [record for _, record in records(path)]
        chats = [row["sessionId"] for row in rows if row.get("sessionId")]
        folders = [row["cwd"] for row in rows if row.get("cwd")]

        return chats[-1] if chats else path.stem, next(iter(folders), None)

    if agent == "codex":
        about = (r["payload"] for _, r in records(path) if r.get("type") == "session_meta")
        about = next(about, {})
        return about.get("id"), about.get("cwd")

    if agent == "opencode":
        return opencode_chat(path)

    if agent == "gemini":
        root = path.parent.parent / ".project_root"
        return str(path), root.read_text().strip() if root.exists() else None

    if agent == "grok":
        summary = path.parent / "summary.json"
        about = json.loads(summary.read_text()) if summary.exists() else {}
        return str(path), (about.get("info") or {}).get("cwd")

    contexts = ((record.get("data") or {}).get("context") or {} for _, record in records(path))

    return str(path), next((context["cwd"] for context in contexts if context.get("cwd")), None)


def opencode_chat(path):
    file, chat = str(path).rsplit("#", 1)

    with open_database(file) as db:
        for table in ("session", "session_v2"):
            if has_table(db, table):
                query = f"select directory from {table} where id = ?"
                row = db.execute(query, (chat,)).fetchone()
                if row:
                    return chat, row[0]

    return chat, None
