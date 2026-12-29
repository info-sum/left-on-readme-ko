"""Claude Code: one line for each message."""

import re
from collections import defaultdict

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
    ms,
    records,
    skills_in,
    text_of,
)

REJECTED = "The user doesn't want to proceed with this tool use"

# Esc in the middle of a command writes the sentence above too.
HALFWAY = "stopped while running"
COMMAND = r"<command-name>/?([\w:.-]+)</command-name>"

# Texts that the program writes in the name of the person.
NOT_TYPED = ("<", "This session is being continued", "Caveat:")


def read(path):
    reader = Reader(path)

    for line, record in records(path):
        reader.add(line, record)

    return reader.finish()


class Reader:
    def __init__(self, path):
        self.session = Session()
        self.path = path
        self.is_nested = path.name.startswith("agent-") or "/subagents/" in str(path)
        self.is_script = False

        # The last permission mode in the file. With "bypassPermissions" the program never asks.
        self.mode = None
        self.has_person = False

        # The text of each message, which can have more than one line in the file.
        self.texts = defaultdict(str)
        self.asked = {}

    def finish(self):
        if self.is_nested or self.is_script or not self.has_person:
            self.session.rows = []
        return self.session

    def add(self, line, record):
        self.is_script |= str(record.get("entrypoint") or "").startswith("sdk")
        self.mode = record.get("permissionMode") or self.mode

        content = (record.get("message") or {}).get("content")
        blocks = content if isinstance(content, list) else []
        blocks = [block for block in blocks if isinstance(block, dict)]
        tools = [block for block in blocks if block.get("type") == "tool_use"]
        kind = record.get("type")

        if kind == "assistant" and not record.get("isApiErrorMessage"):
            self.add_skills(tools)

        if not isinstance(record.get("timestamp"), str):
            return
        if record.get("isSidechain") and not self.is_nested:
            return

        at = (ms(record["timestamp"]), line)

        if kind == "user":
            self.add_refusals(at, blocks, record.get("toolDenialBeforeRun") is True)
            self.add_user(at, record, blocks)
        elif kind == "assistant":
            self.add_answer(at, record, blocks, tools)
        elif kind == "attachment":
            self.add_attachment(at, record.get("attachment") or {})
        elif kind == "system" and record.get("subtype") == "compact_boundary":
            trigger = (record.get("compactMetadata") or {}).get("trigger")
            self.session.add_moment(*at, COMPACTED, trigger == "manual")

    def add_skills(self, tools):
        for tool in tools:
            given = tool.get("input") or {}

            if tool.get("name") == "Skill" and given.get("skill"):
                self.session.skills.add(str(given["skill"]))

            self.session.skills |= skills_in(given)

    def add_refusals(self, at, blocks, was_asked):
        for block in blocks:
            is_error = block.get("type") == "tool_result" and block.get("is_error")
            says = text_of(block.get("content"))

            if is_error and says.startswith(REJECTED):
                unknown = ("", f"{self.path}:{at[1]}")
                tool, message = self.asked.get(block.get("tool_use_id"), unknown)
                never_asks = self.mode == "bypassPermissions" and not was_asked
                was_running = HALFWAY in says or never_asks

                self.session.add_moment(*at, REFUSED, (tool, message, was_running))

    def add_user(self, at, record, blocks):
        text = text_of((record.get("message") or {}).get("content"))
        origin = (record.get("origin") or {}).get("kind")
        is_meta = record.get("isMeta")

        self.session.commands.update(re.findall(rf"\A{COMMAND}", text))

        # A typed command can be built in. A skill that really loads says from which folder it came.
        if is_meta and text.startswith("Base directory for this skill: "):
            first_line = text.split("\n", 1)[0]
            self.session.skills.update(re.findall(r"/skills/([\w.-]+)\s*$", first_line))

        if text.startswith("[Request interrupted") or record.get("interruptedMessageId"):
            self.session.add_stop(*at)
        elif origin or text.startswith("<teammate-message"):
            self.add_message(at, text, origin, record.get("promptSource") == "queued")
        elif is_meta or record.get("isCompactSummary"):
            return
        elif not any(block.get("type") == "tool_result" for block in blocks):
            if text.strip() and not text.strip().startswith(NOT_TYPED):
                # A program gives this task, and the work starts. In an old log with a person,
                # nobody can say who typed it, so the count starts again.
                is_task = self.is_nested or self.is_script
                self.session.add(*at, WAKE_UP if is_task else STOP)

    def add_message(self, at, text, origin, is_queued):
        is_human = origin == "human"
        self.has_person |= is_human

        tag = WAKE_UP

        if is_human and not text.startswith("<bash-input>"):
            tag = QUEUED if is_queued else HUMAN

        self.session.add(*at, tag, clean(text))

    def add_attachment(self, at, attachment):
        if attachment.get("type") == "queued_command":
            origin = (attachment.get("origin") or {}).get("kind")
            self.has_person |= origin == "human"

            tag = QUEUED if origin == "human" else WAKE_UP
            self.session.add(*at, tag, clean(text_of(attachment.get("prompt"))))

    def add_answer(self, at, record, blocks, tools):
        message = record.get("message") or {}
        key = message.get("id")

        for tool in tools:
            self.asked[tool.get("id")] = (tool.get("name"), key)

        if not isinstance(message.get("content"), list):
            return

        if record.get("isApiErrorMessage"):
            self.session.add(*at, STOP)
            return

        self.texts[key] += text_of(blocks)

        if tools or any(has_text(block) for block in blocks):
            self.session.add(*at, WORK)
        if message.get("stop_reason") == "end_turn":
            self.session.add(*at, END, self.texts[key])


def has_text(block):
    return block.get("type") == "text" and (block.get("text") or "").strip()


def clean(text):
    command = re.search(COMMAND, text)
    if command:
        return "/" + command.group(1)

    added = r"<(pasted_content|system-reminder)\b.*?</\1[^>]*>"

    return re.sub(added, "", text, flags=re.S).strip()
