"""Gemini CLI: one line for each change, or one document as in older versions.

A list of all typed prompts is beside it.
"""

import json

from .shared import ENDS, PAUSES, TEXTS, happens, new_id, random_skill, rng, stamp, write_lines

TOOLS = ["run_shell_command", "exit_plan_mode", "ask_user", "activate_skill"]

REASONS = [
    "Reason: User denied execution.",
    "Reason: User cancelled operation",
    "Reason: User cancelled the operation.",
    "Reason: Operation cancelled",
]

CUT = "[The previous response was interrupted before it completed.]"


def write_chat(folder, number, now):
    chat = Chat(number, now)
    chat.fill()
    chat.save(folder)


class Chat:
    def __init__(self, number, now):
        self.number = number
        self.session = f"g{number}"

        # The program that runs. It has another id than the chat when the person opens an old chat.
        self.process = self.session
        self.now = now
        self.messages = []
        self.changes = []
        self.prompts = []

    def fill(self):
        events = [self.typed] * 3 + [self.typed_with_file, self.slash, self.shell, self.app]
        events += [self.answer] * 3 + [self.tool] * 2
        events += [self.cancelled, self.refuse, self.info, self.error, self.empty, self.cut]
        events += [self.reopen, self.function_result]

        for _ in range(rng.randint(1, 14)):
            self.now += rng.choice(PAUSES) + 1
            self.base = {"id": new_id("r"), "timestamp": stamp(self.now)}

            write = rng.choice(events)

            self.text = rng.choice(TEXTS)
            write()

    def save(self, folder):
        if happens(0.9):
            write_json(folder / "logs.json", self.prompts)

        about = {"sessionId": self.session, "startTime": stamp(self.now)}
        about.update(rng.choice([{"kind": "main"}, {"kind": "main"}, {}, {"kind": "subagent"}]))

        file = folder / f"chats/session-{self.number}.json"

        if happens(0.5):
            write_json(file, {**about, "messages": self.messages})
        else:
            rows = [about, *self.changes, {"$set": {"lastUpdated": "x"}}]
            write_lines(file.with_suffix(".jsonl"), rows)

    def add(self, kind, content):
        message = {**self.base, "type": kind, "content": content}
        self.messages.append(message)
        self.changes.append(message)

    def remember(self, text, before):
        """The program writes a typed prompt a moment before the message."""
        time = stamp(self.now - before)
        entry = {"sessionId": self.process, "type": "user", "message": text, "timestamp": time}
        self.prompts.append(entry)

    def typed(self):
        self.remember(self.text, rng.choice([0, 1, 25, 900]))
        self.add("user", [{"text": self.text}])

    def typed_with_file(self):
        text = f"look at @{self.number}.txt"
        self.remember(text, rng.choice([0, 1, 25, 900]))
        self.add("user", [{"text": f"{text} changed"}, {"text": "file"}])

    def slash(self):
        self.remember("/init", 1)
        self.add("user", "Analyze this folder")

    def shell(self):
        command = rng.choice(["ls", "ssh a@b"])
        self.remember(command, 1)

        text = f"I ran the following shell command:\n```sh\n{command}\n```"
        self.add("user", [{"text": text}])

    def app(self):
        """The program writes this one, and not the person."""
        self.add("user", [{"text": rng.choice(["System: Please continue.", self.text])}])

    def function_result(self):
        self.add("user", [{"functionResponse": {"name": "x"}}])

    def answer(self):
        self.add("gemini", rng.choice(ENDS))

    def empty(self):
        self.add("gemini", "")

    def cut(self):
        self.add("gemini", [{"text": CUT}])

    def info(self):
        self.add("info", "Update available")

    def error(self):
        self.add("error", "x")

    def cancelled(self):
        self.add("info", "Request cancelled.")

        if happens(0.3):
            self.changes.append({"$rewindTo": self.base["id"]})

    def reopen(self):
        self.process = rng.choice([self.session, f"{self.session}-again"])

    def tool(self, results=(None,)):
        """The first change has the text. The second one has the tools too."""

        message = {**self.base, "type": "gemini", "content": rng.choice(ENDS)}
        self.changes.append(message)
        self.now += rng.choice([1, 4000])

        chosen = rng.choices(results, k=rng.randint(1, 3))
        message = {**message, "toolCalls": [self.tool_call(reason) for reason in chosen]}

        self.messages.append(message)
        self.changes.append(message)

    def tool_call(self, reason):
        name = rng.choice(TOOLS)
        call = {"name": name, "args": {"name": random_skill("g")}, "timestamp": stamp(self.now)}

        if not reason:
            return {**call, "status": "success"}

        response = {"response": {"error": f"[Operation Cancelled] {reason}"}}

        return {**call, "status": "cancelled", "result": [{"functionResponse": response}]}

    def refuse(self):
        self.tool(REASONS)

        if happens(0.6):
            self.base = {"id": new_id("r"), "timestamp": stamp(self.now)}
            self.add("info", "Request cancelled.")


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value))
