"""Copilot CLI: one line for each event. Old versions do not say who sent a message."""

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
    Session,
    ms,
    records,
)

Event = namedtuple("Event", "line when kind data")

PERSON_STOPS = {"user initiated", "user_initiated"}
REJECTED = "The user rejected this tool call"


def read(path):
    events = [
        Event(line, ms(record["timestamp"]), record["type"], record.get("data") or {})
        for line, record in records(path)
        if "timestamp" in record and not is_nested(record)
    ]

    reader = Reader(path)

    for run in cut_into_runs(events):
        proven = proven_messages(run)

        for event in run:
            reader.add(event, proven)

    return reader.session


def is_nested(record):
    """An agent that another agent started."""
    return record.get("agentId") or (record.get("data") or {}).get("parentToolCallId")


def cut_into_runs(events):
    runs = [[]]

    for event in events:
        if event.kind in ("session.start", "session.resume"):
            runs.append([])

        runs[-1].append(event)

    return runs


def proven_messages(run):
    """The lines of the old messages that a person sent.

    A script sends one message and never stops the agent. So a message counts when a stop by the
    person follows, or when it is not alone.
    """
    proven, group = set(), []

    for event in run:
        if is_unclear(event):
            group.append(event.line)

        if event.kind == "abort" and event.data.get("reason") in PERSON_STOPS:
            proven.update(group)
            group = []

    return proven | set(group) if len(group) > 1 else proven


def is_unclear(event):
    data = event.data
    is_typed = event.kind == "user.message" and text_of(data) and not data.get("source")
    return is_typed and not data.get("delivery")


def text_of(data):
    return (data.get("content") or "").strip()


class Reader:
    def __init__(self, path):
        self.session = Session()
        self.path = path
        self.tools = {}

        # The tag of what happened last, because one stop can have two records.
        self.last = None

    def add(self, event, proven):
        line, when, kind, data = event

        if kind == "user.message":
            self.add_row(when, line, self.sender_of(line, data, proven), text_of(data))
        elif kind == "assistant.message":
            self.add_answer(when, line, data)
        elif kind == "system.notification":
            self.add_row(when, line, WAKE_UP)
        elif kind == "tool.execution_complete" and is_refused(data):
            tool = self.tools.get(data["toolCallId"], ("", f"{self.path}:{line}"))
            self.add_moment(when, line, REFUSED, tool)
        elif kind == "abort":
            self.add_abort(when, line, data.get("reason") in PERSON_STOPS)
        elif kind == "session.error":
            self.add_row(when, line, STOP)
        elif kind == "session.compaction_complete" and data.get("success"):
            self.add_moment(when, line, COMPACTED, data.get("trigger") == "manual")
        elif kind == "skill.invoked":
            self.session.skills.add(data["name"])

    def add_row(self, when, line, tag, text=""):
        self.session.add(when, line, tag, text)
        self.last = tag

    def add_moment(self, when, line, tag, info=None):
        self.session.add_moment(when, line, tag, info)
        self.last = tag

    def sender_of(self, line, data, proven):
        delivery = data.get("delivery")

        if not text_of(data) or data.get("source"):
            return WAKE_UP
        if not delivery:
            return HUMAN if line in proven else STOP
        if delivery == "queued":
            return QUEUED

        return HUMAN if data.get("clientTurnId") else WAKE_UP

    def add_answer(self, when, line, data):
        requests = data.get("toolRequests") or []

        for request in requests:
            self.tools[request["toolCallId"]] = (request["name"], data["messageId"])
        if requests or text_of(data):
            self.add_row(when, line, WORK)
        if text_of(data) and not requests:
            self.add_row(when, line, END, data["content"])

    def add_abort(self, when, line, is_person):
        if self.last == (STOPPED if is_person else STOP):
            return

        self.add_row(when, line, STOP)

        if is_person:
            self.add_moment(when, line, STOPPED)


def is_refused(data):
    message = (data.get("error") or {}).get("message", "")
    return not data.get("success") and message.startswith(REJECTED)
