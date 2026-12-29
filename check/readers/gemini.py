"""Gemini CLI: the messages of a chat. A list beside it shows what a person typed."""

import json
from collections import defaultdict, namedtuple

from .shared import END, HUMAN, REFUSED, STOP, WAKE_UP, WORK, Session, ms, records

Message = namedtuple("Message", "line when kind text record")
Prompt = namedtuple("Prompt", "when text")

SHELL = "I ran the following shell command:"
CUT = "[The previous response was interrupted before it completed.]"
CANCELLED = "Request cancelled."

# A prompt from another process must be this close to its message.
CLOSE_MS = 5000


def read(path):
    about, messages = load(path)
    session = Session(skills=loaded_skills(messages))

    if about.get("kind") == "subagent":
        return session

    prompts = load_prompts(path.parent.parent / "logs.json")
    typed = match_prompts(messages, prompts, about.get("sessionId"))

    if typed:
        for place, message in enumerate(messages):
            after = messages[place + 1] if place + 1 < len(messages) else None
            add_message(session, message, after, typed)

    return session


def load(path):
    if path.suffix == ".json":
        about = json.loads(path.read_text())
        rows = list(enumerate(about["messages"], 1))
    else:
        about, rows = load_changes(path)

    return about, [to_message(line, record) for line, record in rows]


def load_changes(path):
    """One line for each change. A message keeps its first place, and its last content."""
    about, rows = {}, {}

    for line, record in records(path):
        if "type" in record and "id" in record:
            first_line, _ = rows.get(record["id"], (line, None))
            rows[record["id"]] = (first_line, record)
        elif "$set" in record:
            about.update(record["$set"])
        elif not any(key.startswith("$") for key in record):
            about.update(record)

    return about, list(rows.values())


def to_message(line, record):
    content = record.get("content") or ""

    if not isinstance(content, str):
        content = "".join(part.get("text") or "" for part in content)

    return Message(line, ms(record["timestamp"]), record["type"], content, record)


def loaded_skills(messages):
    calls = [call for message in messages for call in message.record.get("toolCalls") or []]
    loads = [call for call in calls if call["name"] == "activate_skill"]
    return {call["args"]["name"] for call in loads if call["status"] == "success"}


def load_prompts(file):
    """The typed prompts of each process, in the order of time."""
    prompts = defaultdict(list)

    for entry in json.loads(file.read_text()) if file.exists() else []:
        if entry["type"] == "user":
            prompt = Prompt(ms(entry["timestamp"]), entry["message"].strip())
            prompts[entry["sessionId"]].append(prompt)

    return {process: sorted(group, key=lambda p: p.when) for process, group in prompts.items()}


def input_of(message):
    """What a user message starts with. The result of a function is not an input."""

    content = message.record["content"]
    if message.kind != "user" or not content:
        return ""

    if not isinstance(content, str):
        if any("functionResponse" in part for part in content):
            return ""

        content = content[0].get("text") or ""

    text = content.strip()

    return "" if text.startswith("<session_context>") else text


def match_prompts(messages, prompts, chat):
    """The line of each message that a person typed, and what they typed.

    A prompt belongs to the first message after it, if no other prompt is between them.
    """

    inputs = [(message, input_of(message)) for message in messages if message.kind == "user"]
    inputs = [(message, text) for message, text in inputs if text]
    typed = {}

    for process in sorted(prompts, key=lambda key: key != chat):
        group = prompts[process]
        shell_commands = find_shell_commands(inputs, group)

        for place, prompt in enumerate(group):
            is_command = prompt.text.startswith(("/", "!")) or place in shell_commands
            if is_command:
                continue

            limit = group[place + 1].when if place + 1 < len(group) else float("inf")

            if process != chat:
                limit = min(limit, prompt.when + CLOSE_MS)

            line = find_message(inputs, prompt, limit, typed)

            if line:
                typed[line] = prompt.text

    return typed


def find_shell_commands(inputs, prompts):
    """Each command that the person ran belongs to the closest earlier prompt with the same text."""
    commands = set()

    for message, text in inputs:
        if text.startswith(SHELL):
            matches = [
                place
                for place, prompt in enumerate(prompts)
                if prompt.when <= message.when
                and place not in commands
                and f"\n{prompt.text}\n" in text
            ]

            commands.update(matches[-1:])

    return commands


def find_message(inputs, prompt, limit, taken):
    """A prompt with an @ gets the content of a file, so its text changes."""
    for message, text in inputs:
        is_free = prompt.when <= message.when < limit and message.line not in taken
        is_same = text == prompt.text or "@" in prompt.text
        if is_free and is_same and not text.startswith(SHELL):
            return message.line

    return None


def add_message(session, message, after, typed):
    line, when, kind, text, _ = message

    if input_of(message):
        if input_of(message).startswith(SHELL):
            session.add(when, line, WAKE_UP)
        elif line in typed:
            session.add(when, line, HUMAN, typed[line])
        else:
            session.add(when, line, STOP)
    elif kind == "gemini" and text != CUT:
        add_answer(session, message, after)
    elif kind == "error":
        session.add(when, line, STOP)
    elif is_cancel(message):
        session.add_stop(when, line)


def is_cancel(message):
    return message.kind == "info" and message.text == CANCELLED


def add_answer(session, message, after):
    line, when, _, text, record = message
    calls = record.get("toolCalls") or []

    if calls or text.strip():
        session.add(when, line, WORK)
    if text.strip() and not calls:
        session.add(when, line, END, text)

    cancelled = [call for call in calls if call["status"] == "cancelled"]
    denied = [call for call in cancelled if is_denied(call)]

    if denied:
        first = denied[0]
        tool = (first["name"], record["id"])
        session.add_moment(ms(first["timestamp"]), line, REFUSED, tool)
    elif cancelled and not (after and is_cancel(after)):
        session.add_stop(ms(cancelled[0]["timestamp"]), line)


def is_denied(call):
    return "Reason: User denied execution" in json.dumps(call.get("result"))
