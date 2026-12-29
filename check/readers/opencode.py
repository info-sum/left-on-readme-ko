"""OpenCode: a database with one table for messages and one for their parts."""

import json
from collections import defaultdict, namedtuple

from . import opencode_2
from .shared import (
    COMPACTED,
    END,
    HUMAN,
    QUEUED,
    REFUSED,
    STOP,
    WAKE_UP,
    WORK,
    Session,
    has_table,
    open_database,
)

Message = namedtuple("Message", "line key data parts")

SHELL_NOTE = "The following tool was executed by the user"
REJECTED = "rejected permission to use this specific"
GOOD_FINISHES = {"stop", "tool-calls", "unknown", None}


def read(path):
    """`path` is the database, a # sign, and the id of the chat."""

    file, key = str(path).rsplit("#", 1)
    session, db = Session(), open_database(file)
    old = None

    if has_table(db, "session"):
        query = "select parent_id, permission from session where id = ?"
        old = db.execute(query, (key,)).fetchone()

    if not old:
        opencode_2.read_into(session, db, key)
    else:
        parent, rules = old
        messages = load_messages(db, key)

        session.skills |= loaded_skills(messages)

        is_talk = not parent and not denies_questions(json.loads(rules or "[]"))

        if is_talk:
            read_old(session, messages)

        if has_table(db, "session_v2"):
            copied = {message.key for message in messages}
            opencode_2.read_into(session, db, key, copied, last_moment(db, key), is_talk)

    # The order is the time, because a waiting message is saved early.
    session.rows.sort(key=lambda row: (row.when, row.line))

    return session


def denies_questions(rules):
    """Without a person, OpenCode denies all questions."""
    return any(r.get("permission") == "question" and r.get("action") == "deny" for r in rules)


def load_messages(db, session):
    parts = defaultdict(list)
    query = "select message_id, data from part where session_id = ? order by id"

    for message, data in db.execute(query, (session,)):
        parts[message].append(json.loads(data))

    query = "select rowid, id, data from message where session_id = ?"

    return [
        Message(line, key, json.loads(data), parts[key])
        for line, key, data in db.execute(query, (session,))
    ]


def last_moment(db, session):
    query = "select max(time_created) from message where session_id = ?"
    return db.execute(query, (session,)).fetchone()[0] or 0


def loaded_skills(messages):
    states = [part["state"] for m in messages for part in m.parts if part.get("tool") == "skill"]
    return {state["input"]["name"] for state in states if state.get("status") == "completed"}


def read_old(session, messages):
    shell_commands = {message.key for message in messages if is_shell_command(message)}
    messages = [m for m in messages if m.data.get("parentID") not in shell_commands]
    answers = [message.data for message in messages if message.data["role"] == "assistant"]

    for message in messages:
        if message.data["role"] == "user":
            add_user(session, message, answers)
        elif message.data.get("summary") is not True:
            add_answer(session, message)


def is_shell_command(message):
    return any(
        part.get("synthetic") and (part.get("text") or "").startswith(SHELL_NOTE)
        for part in message.parts
    )


def add_user(session, message, answers):
    at = (message.data["time"]["created"], message.line)
    compaction = next((part for part in message.parts if part["type"] == "compaction"), None)

    if compaction:
        if any(is_summary_of(message.key, answer) for answer in answers):
            session.add_moment(*at, COMPACTED, not compaction.get("auto"))
        return

    typed = [p for p in message.parts if p["type"] == "text" and not p.get("synthetic")]
    text = "\n".join(part.get("text") or "" for part in typed).strip()

    if not text:
        session.add(*at, WAKE_UP)
    elif any(was_busy(answer, at[0], message.key) for answer in answers):
        session.add(*at, QUEUED, text)
    else:
        session.add(*at, HUMAN, text)


def is_summary_of(key, answer):
    is_done = answer["time"].get("completed") and not answer.get("error")
    return answer.get("summary") is True and answer.get("parentID") == key and is_done


def was_busy(answer, when, key):
    """The agent worked on another message at this moment."""
    time = answer["time"]
    is_inside = time["created"] <= when < time.get("completed", 0)
    return is_inside and answer.get("parentID") != key


def add_answer(session, message):
    line, data, parts = message.line, message.data, message.parts
    created, completed = data["time"]["created"], data["time"].get("completed")
    first = next((part for part in parts if part["type"] == "tool" or has_text(part)), None)

    if first:
        session.add(start_of_work(first, created), line, WORK)

    for part in parts:
        state = part.get("state") or {}
        if part["type"] == "tool" and is_refused(state):
            when = (state.get("time") or {}).get("end")
            when = when if when is not None else completed or created
            session.add_moment(when, line, REFUSED, (part.get("tool"), message.key))

    error, finish = (data.get("error") or {}).get("name"), data.get("finish")
    closed = completed or max([created, *map(last_time, parts)])

    if error == "MessageAbortedError":
        session.add_stop(closed, line)
    elif error or not completed or finish not in GOOD_FINISHES:
        session.add(closed, line, STOP)
    elif finish == "stop":
        session.add(completed, line, END, "\n".join(p["text"] for p in parts if has_text(p)))


def has_text(part):
    return part["type"] == "text" and (part.get("text") or "").strip()


def start_of_work(part, created):
    """A tool counts from its start, and a text from its end, because then a person can read it."""
    if part["type"] == "tool":
        when = ((part.get("state") or {}).get("time") or {}).get("start")
    else:
        when = (part.get("time") or {}).get("end")

    return created if when is None else when


def is_refused(state):
    return state.get("status") == "error" and REJECTED in str(state.get("error"))


def last_time(part):
    time = part.get("time") or (part.get("state") or {}).get("time") or {}
    return time.get("end", time.get("start", 0))
