"""OpenCode 2. This cuts the chat into turns at each idle mark, and looks at one turn at a time."""

import json
from collections import namedtuple

from .shared import (
    COMPACTED,
    END,
    HUMAN,
    QUEUED,
    REFUSED,
    STOP,
    STOPPED,
    WAKE_UP,
    WORK,
    has_table,
)

Message = namedtuple("Message", "line key kind data")

GOOD_FINISHES = {"stop", "tool-calls", "unknown", None}
SPEAKERS = {"assistant", "user"}
DECLINED = "The user declined this tool call"
REJECTED = "The user rejected permission to use this specific tool call"

# A rule said no, and not the person.
RULES = ("Permission ", "This non-interactive run ")


def read_into(session, db, key, copied=frozenset(), last=0, is_talk=True):
    """`copied` has the messages that are also in the old tables. The last one is from `last`.
    An automated chat is not a talk, but the skills in it were used."""

    reader = Reader(session, db)
    messages = [m for m in load_messages(db, key) if m.key not in copied]

    for message in messages:
        reader.add_skills(message)

    if not is_talk:
        return

    parents = db.execute("select parent_id from session_v2 where id = ?", (key,))
    if any(parent for (parent,) in parents):
        return

    notes = ("synthetic", "system")
    fresh = [m for m in messages if m.kind not in notes or m.data["time"]["created"] > last]

    for turn in cut_into_turns(fresh):
        reader.add_turn(turn)


def load_messages(db, session):
    """The lines go on after the lines of the old table."""

    above = 0

    if has_table(db, "message"):
        above = db.execute("select max(rowid) from message").fetchone()[0] or 0

    query = "select rowid, id, type, data from session_message where session_id = ? order by seq"

    return [
        Message(line + above, key, kind, json.loads(data))
        for line, key, kind, data in db.execute(query, (session,))
    ]


def cut_into_turns(messages):
    turns = [[]]

    for message in messages:
        turns[-1].append(message)

        if message.kind == "idle":
            turns.append([])

    return turns


class Reader:
    def __init__(self, session, db):
        self.session = session
        self.db = db
        self.has_parts = has_table(db, "session_part")

    def parts_of(self, message):
        """Pairs: a part, and when it changed for the last time. Some are inside the message."""

        stored = []

        if self.has_parts:
            query = (
                "select data, time_updated from session_part where message_id = ? order by ordinal"
            )

            stored = self.db.execute(query, (message.key,)).fetchall()

        parts = [(json.loads(data), updated) for data, updated in stored]

        return parts or [(part, None) for part in message.data["content"]]

    def add_skills(self, message):
        if message.kind == "skill":
            self.session.skills.add(message.data["name"])

        if message.kind != "assistant":
            return

        for part, _ in self.parts_of(message):
            is_skill = part["type"] == "tool" and part["name"] == "skill"

            if is_skill and part["state"]["status"] == "completed":
                self.session.skills.add(name_of_skill(part["state"]))

    def add_turn(self, turn):
        outcome = turn[-1].data["outcome"] if turn and turn[-1].kind == "idle" else None
        speakers = [message for message in turn if message.kind in SPEAKERS]
        before = None

        for message in turn:
            if message.kind == "assistant":
                is_last = message is speakers[-1]
                self.add_answer(message, outcome if is_last else None)
            else:
                self.add_other(message, before, outcome)

            if message.kind in SPEAKERS:
                before = message

    def add_other(self, message, before, outcome):
        """`before` is the last message before this one in the same turn."""
        kind, data = message.kind, message.data
        at = (data["time"]["created"], message.line)

        if kind == "synthetic":
            self.session.add(*at, WAKE_UP)
        elif kind == "compaction" and data["status"] == "completed":
            self.session.add_moment(*at, COMPACTED, data["reason"] == "manual")
        elif kind == "user":
            text = data["text"].strip()
            tag = QUEUED if has_waited(at[0], before) else HUMAN
            self.session.add(*at, tag if text else WAKE_UP, text)
        elif kind == "idle" and outcome == "interrupted" and before:
            if before.kind == "assistant" and not before.data.get("error"):
                self.session.add_stop(*at)

    def add_answer(self, message, outcome):
        """`outcome` is what the mark of the turn says, if this is the last message before it."""

        line, data = message.line, message.data
        parts = self.parts_of(message)
        completed = data["time"].get("completed")
        closed = completed or data["time"]["created"]
        visible = [pair for pair in parts if pair[0]["type"] == "tool" or has_text(pair[0])]

        if visible:
            part, updated = visible[0]
            is_tool = part["type"] == "tool"
            self.session.add(part["time"]["created"] if is_tool else updated or closed, line, WORK)

        for part, _ in parts:
            if part["type"] == "tool" and is_refused(part["state"]):
                when = part["time"].get("completed") or closed
                self.session.add_moment(when, line, REFUSED, (part["name"], message.key))

        error, finish = (data.get("error") or {}).get("type"), data.get("finish")

        if error == "aborted":
            self.session.add(closed, line, STOP)

            if is_stopped_by_person(data, outcome):
                self.session.add_moment(closed, line, STOPPED)
        elif error or not completed or finish not in GOOD_FINISHES:
            self.session.add(closed, line, STOP)
        elif finish == "stop":
            text = "\n".join(part["text"] for part, _ in parts if has_text(part))
            self.session.add(completed, line, END, text)


def name_of_skill(state):
    given = state.get("input") or {}
    return (state.get("metadata") or {}).get("name") or given.get("id") or given["name"]


def has_waited(when, before):
    """The person sent this while the agent worked, or in the first second after it."""

    if not before or before.kind != "assistant":
        return False

    time = before.data["time"]
    closed = time.get("completed", time["created"])

    return before.data.get("finish") == "tool-calls" or when < closed + 1000


def is_stopped_by_person(data, outcome):
    """A copy of an old chat has no marks, and no streaming time."""
    if outcome:
        return outcome == "interrupted"
    return "streamed" not in data["time"] and data.get("finish") != "error"


def has_text(part):
    return part["type"] == "text" and part["text"].strip()


def is_refused(state):
    error = state.get("error") or {}
    kind, message = error.get("type"), error.get("message", "")

    if state["status"] != "error":
        return False
    if kind == "aborted":
        return message == DECLINED
    if kind == "permission.rejected":
        return not message.startswith(RULES)

    return message.startswith(REJECTED)
