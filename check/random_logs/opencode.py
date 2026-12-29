"""OpenCode: a database with one table for messages and one for their parts."""

import json

from .shared import ENDS, PAUSES, TEXTS, happens, ids, random_skill, rng

TABLES = """
create table session (
    id text primary key,
    parent_id text,
    directory text,
    version text,
    permission text
);
create table message (
    id text primary key,
    session_id text,
    time_created integer,
    data text
);
create table part (
    id text primary key,
    message_id text,
    session_id text,
    data text
);
create index message_session on message (session_id);
create index part_message on part (message_id);
create index part_session on part (session_id);
"""

REJECTED = "The user rejected permission to use this specific tool call."
SHELL_NOTE = "The following tool was executed by the user"

# Without a person, OpenCode denies all questions.
RULES = [
    None,
    None,
    None,
    [{"permission": "question", "pattern": "*", "action": "deny"}],
    [{"permission": "bash", "pattern": "*", "action": "deny"}],
]

TOOL_STATES = [
    {"status": "completed"},
    {"status": "error", "error": REJECTED},
    {"status": "error", "error": "Tool execution aborted"},
    {"status": "pending"},
]

ENDINGS = [
    {"finish": "stop"},
    {"finish": "stop"},
    {"finish": "tool-calls"},
    {"finish": "length"},
    {},
    {"error": {"name": "MessageAbortedError"}},
    {"error": {"name": "APIError"}, "finish": "stop"},
]


class Chat:
    def __init__(self, db, session, now):
        self.db = db
        self.session = session
        self.now = now

        # The message that the agent answers.
        self.asked = None

    def write(self):
        rules = rng.choice(RULES)
        parent = "ses_x" if happens(0.1) else None

        self.db.execute(
            "insert into session values (?, ?, '/p', '1.19.6', ?)",
            (self.session, parent, rules and json.dumps(rules)),
        )

        events = [self.human, self.human, self.command, self.shell, self.compact]
        events += [self.answer] * 4

        for _ in range(rng.randint(1, 12)):
            self.now += rng.choice(PAUSES)
            rng.choice(events)()

    def save(self, message, parts, created):
        key = f"msg_{next(ids):07}"
        row = (key, self.session, created, json.dumps(message))

        self.db.execute("insert into message values (?, ?, ?, ?)", row)

        for part in parts:
            row = (f"prt_{next(ids):07}", key, self.session, json.dumps(part))
            self.db.execute("insert into part values (?, ?, ?, ?)", row)

        return key

    def save_user(self, parts, created=None):
        created = created or self.now
        return self.save({"role": "user", "time": {"created": created}}, parts, created)

    def save_answer(self, asked, time, parts, **more):
        message = {"role": "assistant", "parentID": asked, "time": time, **more}
        self.save(message, parts, self.now)

    def human(self, **more):
        text = {"type": "text", "text": rng.choice(TEXTS), **more}
        extra = rng.choice([[], [{"type": "file"}], [{"type": "text", "text": "more"}]])
        self.asked = self.save_user([text, *extra])

    def command(self):
        self.human(synthetic=True)

    def shell(self):
        now = self.now
        asked = self.save_user([{"type": "text", "synthetic": True, "text": SHELL_NOTE}])
        time = {"start": now, "end": now + 40}
        tool = {"type": "tool", "tool": "bash", "state": {"status": "completed", "time": time}}
        finish = rng.choice([{}, {"finish": "stop"}])

        self.save_answer(asked, {"created": now, "completed": now + 50}, [tool], **finish)

    def compact(self):
        now = self.now
        asked = self.save_user([{"type": "compaction", "auto": happens(0.5)}])
        time = {"created": now + 1}

        if happens(0.8):
            time["completed"] = now + 9

        error = rng.choice([{}, {}, {"error": {"name": "APIError"}}])
        text = {"type": "text", "text": "x", "time": {"start": now + 2, "end": now + 3}}

        self.save_answer(asked, time, [text], summary=True, finish="stop", **error)

    def answer(self):
        created, parts = self.now, [{"type": "step-start"}]

        for _ in range(rng.randint(0, 3)):
            parts.append(self.part())

        # Some messages arrive while the agent works.
        waiting = rng.randint(created, self.now + 1) if happens(0.3) else None
        message = {"role": "assistant", "parentID": self.asked, "time": {"created": created}}

        message.update(rng.choice(ENDINGS))

        if happens(0.9):
            message["time"]["completed"] = self.now + rng.choice([0, 2])

        self.save(message, parts, created)

        if waiting:
            self.save_user([{"type": "text", "text": rng.choice(TEXTS)}], waiting)

    def part(self):
        start = self.now

        self.now += rng.choice([1, 40, 3000])

        time = {"time": {"start": start, "end": self.now}}

        if happens(0.5):
            text = {"type": "text", "text": rng.choice(ENDS)}
            return {**text, **time} if happens(0.9) else text

        state = rng.choice(TOOL_STATES)
        tool = rng.choice(["bash", "edit", "skill"])
        state = {**state, "input": {"name": random_skill("o")}}

        if state["status"] != "pending":
            state.update(time)

        return {"type": "tool", "tool": tool, "state": state}
