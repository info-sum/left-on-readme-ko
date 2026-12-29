"""Codex: one line for each event. Old and new versions write messages in different ways."""

import json
import re
from collections import namedtuple

from .shared import (
    COMPACTED,
    END,
    HUMAN,
    PERSON,
    QUEUED,
    START,
    STOP,
    STOPPED,
    WORK,
    Session,
    ms,
    records,
    skills_in,
)

Event = namedtuple("Event", "line outer kind payload stamp")

CALLS = {
    "function_call",
    "custom_tool_call",
    "local_shell_call",
    "web_search_call",
    "tool_search_call",
    "mcp_call",
}

# In these events, somebody does something in this chat.
WORK_EVENTS = {"task_started", "user_message", "agent_message", "item_completed"}
TURN_EVENTS = {"task_started", "task_complete", "turn_aborted"}
EDGES = {START, END, STOP}

# Chats that a program starts.
AUTOMATIC = [
    "codex_exec",
    "subagent",
    "guardian_review",
    "memory_consolidation",
    "automation",
    "schedule",
]

LOADED_SKILL = r"\A<skill>\s*<name>([\w.-]+)</name>\s*<path>[^<]+/SKILL\.md</path>"
ANSWER = "send_user_message_question_reply"


def read(path):
    about, events = own_events(path)
    session = Session(chat=about.get("id"), origin=about.get("forked_from_id"))

    for event in events:
        session.skills |= skills_of(event.payload)

    if about and not is_automatic(about):
        reader = Reader(session, events)
        for event in events:
            if event.stamp:
                reader.add(event)

    return session


def own_events(path):
    """The first record, and all events that are not a copy from an earlier chat."""
    about, events, is_copy, forked_at = None, [], False, 0

    for line, record in records(path):
        payload = record.get("payload") or {}
        kind = payload.get("type")

        if about is None and record.get("type") == "session_meta":
            about = payload
            is_copy = bool(payload.get("forked_from_id"))
            forked_at = ms(record["timestamp"])

        if is_copy and kind == "task_started":
            is_copy = is_old_start(ms(record["timestamp"]), payload.get("started_at"), forked_at)

        if not is_copy:
            outer, stamp = record.get("type"), record.get("timestamp")
            events.append(Event(line, outer, kind, payload, stamp))

    return about or {}, events


def is_old_start(when, started_at, forked_at):
    """A copied turn started long before its record, or was written at the moment of the fork."""
    if started_at:
        return when - started_at * 1000 > 3000
    return when - forked_at < 1000


def is_automatic(about):
    source = about.get("source")
    thread = about.get("thread_source") or ""
    return isinstance(source, dict) or source == "exec" or any(name in thread for name in AUTOMATIC)


def skills_of(payload):
    skills = set()

    if payload.get("type") in CALLS:
        skills |= skills_in(str(payload.get("arguments") or payload.get("input") or ""))
    if is_input(payload):
        skills.update(re.findall(LOADED_SKILL, "\n".join(texts_of(payload))))

    item = payload.get("item") or {}

    if item.get("type") == "CommandExecution":
        skills |= skills_in(item.get("command"))

    return skills


def is_input(payload):
    return payload.get("type") == "message" and payload.get("role") == "user"


def texts_of(message):
    return [block.get("text") or "" for block in message.get("content") or []]


class Reader:
    def __init__(self, session, events):
        self.session = session
        self.rows = session.rows

        items = [event.payload.get("item") or {} for event in events]
        self.has_items = any(item.get("type") == "UserMessage" for item in items)

        # The turn belongs to a command that the person ran, so it is not a turn of the agent.
        self.is_terminal = False
        self.has_message = False

    def add(self, event):
        when, line = at = ms(event.stamp), event.line

        if event.outer == "response_item" and is_shell_command(event.payload):
            self.drop_empty_turn()

        if self.is_terminal and event.kind in TURN_EVENTS:
            self.is_terminal = False

            if event.kind != "task_started":
                return

        if event.outer == "compacted":
            self.session.add_moment(*at, COMPACTED, False)
        elif event.outer == "response_item" and event.kind in CALLS:
            self.session.add(*at, WORK)
        elif event.outer == "event_msg":
            self.add_event(when, line, event.kind, event.payload)

    def drop_empty_turn(self):
        edge = self.last_edge()
        is_empty = not self.has_message and not self.has_begun(edge)

        if edge is not None and self.rows[edge].tag == START and is_empty:
            del self.rows[edge]
            self.is_terminal = True

    def add_event(self, when, line, kind, payload):
        self.has_message = kind != "task_started" and (self.has_message or has_text(payload))

        speaker, text = self.message_of(kind, payload)

        if speaker == "person":
            self.add_person(when, line, clean(text))
        elif speaker == "agent":
            if text.strip():
                self.session.add(when, line, WORK)
        elif kind == "task_started":
            edge = self.last_edge()

            if edge is not None and self.rows[edge].tag == START:
                self.session.add(when, line, STOP)

            self.session.add(when, line, START)
        elif kind == "task_complete" and payload.get("error"):
            self.session.add(when, line, STOP)
        elif kind == "task_complete":
            self.session.add(when, line, END, payload.get("last_agent_message") or "")
        elif kind == "turn_aborted":
            self.session.add(when, line, STOP)

            if payload.get("reason") == "interrupted":
                self.session.add_moment(when, line, STOPPED)

    def message_of(self, kind, payload):
        """Who says something, and what. New logs have both kinds of records, so only one counts."""
        if self.has_items:
            item = payload.get("item") or {}
            speakers = {"UserMessage": "person", "AgentMessage": "agent"}
            return speakers.get(item.get("type")), "\n".join(texts_of(item))

        speakers = {"user_message": "person", "agent_message": "agent"}

        return speakers.get(kind), payload.get("message") or ""

    def add_person(self, when, line, text):
        """Inside an open turn, only the first record can be the message that started it."""
        tag, edge = HUMAN, self.last_edge()

        if edge is not None and self.rows[edge].tag == START:
            if self.has_begun(edge):
                tag = QUEUED
            else:
                when = self.rows[edge].when

        self.session.add(when, line, tag, text)

    def last_edge(self):
        """The place of the last start, end, or stop."""
        places = [place for place, row in enumerate(self.rows) if row.tag in EDGES]
        return places[-1] if places else None

    def has_begun(self, edge):
        return any(row.tag == WORK or row.tag in PERSON for row in self.rows[edge:])


def has_text(payload):
    """True for a message in the old or the new kind of record."""

    item = payload.get("item") or {}
    is_message = item.get("type") in ("UserMessage", "AgentMessage")
    text = "".join(texts_of(item)) if is_message else payload.get("message") or ""

    return bool(text.strip())


def is_shell_command(payload):
    return is_input(payload) and "".join(texts_of(payload)).startswith("<user_shell_command>")


def clean(text):
    text = re.split(r"^## My request(?: for Codex)?:[ \t]*$", text, flags=re.M)[-1]
    text = re.sub(r"<environment_context>.*?</environment_context>", "", text, flags=re.S)
    return re.sub(rf"<{ANSWER}>(.*?)</{ANSWER}>", answers_of_form, text, flags=re.S).strip()


def answers_of_form(match):
    return "\n".join(answer["answer"] for answer in json.loads(match[1]))
