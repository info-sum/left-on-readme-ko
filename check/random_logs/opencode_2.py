"""OpenCode 2: a database with new tables. The parts of a message are in a table or inside it."""

import itertools
import json

from .opencode import REJECTED
from .shared import ENDS, PAUSES, TEXTS, happens, ids, new_id, random_skill, rng

TABLES = """
create table session_v2 (
    id text primary key,
    parent_id text,
    fork_session_id text,
    directory text,
    version text
);
create table session_message (
    id text primary key,
    session_id text,
    type text,
    seq integer,
    time_created integer,
    data text
);
create table session_part (
    message_id text,
    session_id text,
    ordinal integer,
    type text,
    time_updated integer,
    data text,
    primary key (message_id, ordinal)
);
create index message_order on session_message (session_id, seq);
"""


def error(kind, message):
    return {"error": {"type": kind, "message": message}}


TOOL_STATES = [
    {"status": "completed"},
    {"status": "running"},
    {"status": "error", **error("aborted", "The user declined this tool call")},
    {"status": "error", **error("aborted", "Tool execution interrupted")},
    {"status": "error", **error("permission.rejected", "use pnpm")},
    {"status": "error", **error("permission.rejected", "Permission denied: shell")},
    {"status": "error", **error("tool.execution", REJECTED)},
    {"status": "error", **error("tool.execution", "failed")},
]

ENDINGS = [
    {"finish": "stop"},
    {"finish": "stop"},
    {"finish": "tool-calls"},
    {"finish": "length"},
    {},
    {"finish": "error", **error("aborted", "Step interrupted")},
    error("aborted", "Aborted"),
    {"finish": "error", **error("provider.error", "x")},
]


class Chat:
    """`old` has the messages of an upgraded chat. They get a copy in the new tables."""

    def __init__(self, db, session, now, old=()):
        self.db = db
        self.session = session
        self.now = now
        self.old = old
        self.order = itertools.count()

    def write(self):
        parent = "ses_x" if not self.old and happens(0.1) else None
        row = (self.session, parent)

        self.db.execute("insert into session_v2 values (?, ?, null, '/p', '2.6.7')", row)
        self.copy_old()

        events = [self.user] * 3 + [self.answer] * 4 + [self.idle] * 3
        events += [self.synthetic, self.compact, self.shell, self.skill]

        for _ in range(rng.randint(1, 14)):
            self.now += rng.choice(PAUSES)
            rng.choice(events)()

    def copy_old(self):
        for key, message in self.old:
            copy = {"text": "copy", "finish": "stop", "time": message["time"]}
            self.save(message["role"], copy, key=key)

            if happens(0.2):
                self.save("synthetic", {"text": "copy", "time": message["time"]})

    def save(self, kind, data, parts=(), key=None):
        """`parts` has pairs: a part, and when it changed for the last time."""

        key = key or f"msg_new{next(ids):07}"
        are_inside = happens(0.2)
        data = {"time": {"created": self.now}, **data}

        if kind == "assistant":
            data["content"] = [part for part, _ in parts] if are_inside else []

        created = data["time"]["created"]
        row = (key, self.session, kind, next(self.order), created, json.dumps(data))

        self.db.execute("insert into session_message values (?, ?, ?, ?, ?, ?)", row)

        for place, (part, updated) in enumerate([] if are_inside else parts):
            row = (key, self.session, place, part["type"], updated, json.dumps(part))
            self.db.execute("insert into session_part values (?, ?, ?, ?, ?, ?)", row)

    def user(self):
        self.save("user", {"text": rng.choice([*TEXTS, " "])})

    def idle(self):
        self.save("idle", {"outcome": rng.choice(["succeeded", "failed", "interrupted"])})

    def synthetic(self):
        self.save("synthetic", {"text": "note"})

    def compact(self):
        status = rng.choice(["running", "completed", "failed"])
        self.save("compaction", {"status": status, "reason": rng.choice(["auto", "manual"])})

    def shell(self):
        self.save("shell", {"command": "ls", "status": "exited"})

    def skill(self):
        self.save("skill", {"name": "review", "text": "x"})

    def answer(self):
        time = {"created": self.now}
        parts = [(self.part(), self.now) for _ in range(rng.randint(0, 3))]

        self.now += rng.choice([0, 2])

        ending = rng.choice(ENDINGS)

        if happens(0.8):
            time["streamed"] = self.now
        if happens(0.9):
            time["completed"] = self.now

        self.save("assistant", {"time": time, **ending}, parts)

    def part(self):
        start = self.now

        self.now += rng.choice([1, 40, 3000])

        if happens(0.5):
            return {"type": "text", "text": rng.choice(ENDS)}

        state = rng.choice(TOOL_STATES)
        call, name = new_id("call_"), rng.choice(["shell", "edit", "skill"])
        state = {**state, "input": {"id": random_skill("q")}}
        time = {"created": start}

        if state["status"] != "running":
            time["completed"] = self.now

        return {"type": "tool", "id": call, "name": name, "state": state, "time": time}
