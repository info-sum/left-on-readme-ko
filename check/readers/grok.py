"""Grok: one line for each update, and a second file that says why a turn ended."""

import json

from .shared import (
    COMPACTED,
    END,
    HUMAN,
    REFUSED,
    STOP,
    STOPPED,
    WAKE_UP,
    WORK,
    Row,
    Session,
    ms,
    records,
)

PERSON_STOPS = {"mid_turn_abort", "permission_rejected", "permission_cancelled"}


def read(path):
    about, events = path.parent / "summary.json", path.parent / "events.jsonl"
    events = [record for _, record in records(events)] if events.exists() else []
    if not is_with_person(about, events):
        return Session()

    reader = Reader(path, events)

    for line, record in records(path):
        reader.add(line, record["params"])

    return reader.session


def is_with_person(about, events):
    try:
        kind = json.loads(about.read_text()).get("session_kind")
    except (OSError, ValueError):
        return False

    starts = [event for event in events if event["type"] == "turn_started"]
    is_primary = all(s.get("session_relationship", "primary") == "primary" for s in starts)

    return kind in (None, "fork") and is_primary


class Reader:
    def __init__(self, path, events):
        self.session = Session()
        self.path = path

        # When a turn was cancelled, and why. This file has microseconds, and we need milliseconds.
        self.cancels = [
            (ms(event["ts"][:23] + "Z"), event.get("cancellation_category"))
            for event in events
            if event["type"] == "turn_ended" and event["outcome"] == "cancelled"
        ]

        self.tools = {}

        # What the agent said since its last tool.
        self.said = ""

        # The prompt that can get more parts.
        self.open_prompt = None

        # The turn belongs to a command that the person ran, so it is not a turn of the agent.
        self.is_terminal = False

    def add(self, line, params):
        update, meta = params["update"], params.get("_meta") or {}
        when, kind = meta.get("agentTimestampMs"), update["sessionUpdate"]
        if when is None:
            return

        content = update.get("content") or {}

        if kind == "user_message_chunk":
            self.is_terminal = "bash_command" in (content.get("_meta") or {})
            self.add_prompt(when, line, content.get("text") or "", update.get("_meta") or {})
            return

        if self.is_terminal:
            self.is_terminal = kind != "turn_completed"
            return

        self.open_prompt = None

        if kind == "agent_message_chunk":
            text = content.get("text") or ""
            self.said += text

            if text.strip():
                self.session.add(when, line, WORK)
        elif kind == "tool_call":
            self.add_tool(when, line, update, meta.get("streamStartMs"))
        elif kind == "tool_call_update":
            self.add_tool_result(when, line, update)
        elif kind == "turn_completed":
            self.add_end(when, line, update["stop_reason"])
        elif kind == "auto_compact_completed":
            self.session.add_moment(when, line, COMPACTED, False)

    def add_prompt(self, when, line, text, meta):
        self.said, index = "", meta.get("promptIndex")

        if meta.get("syntheticPrompt") or index is None:
            self.session.add(when, line, WAKE_UP)
        elif self.open_prompt == index:
            row = self.session.rows[-1]
            self.session.rows[-1] = Row(row.when, row.line, row.tag, row.text + text)
        else:
            self.session.add(when, line, HUMAN, text)
            self.open_prompt = index

    def add_tool(self, when, line, update, message):
        name = ((update.get("_meta") or {}).get("x.ai/tool") or {}).get("name")
        self.tools[update["toolCallId"]] = (name, (str(self.path), message))
        self.said = ""
        self.session.add(when, line, WORK)

    def add_tool_result(self, when, line, update):
        if (update.get("_meta") or {}).get("toolNotRun") == "rejected":
            tool = self.tools.get(update["toolCallId"], ("", f"{self.path}:{line}"))
            self.session.add_moment(when, line, REFUSED, tool)

    def add_end(self, when, line, reason):
        if reason == "end_turn":
            self.session.add(when, line, END, self.said)
            return

        self.session.add(when, line, STOP)

        reasons = [why for at, why in self.cancels if at <= when]

        if reason == "cancelled" and reasons and reasons[-1] in PERSON_STOPS:
            self.session.add_moment(when, line, STOPPED)
