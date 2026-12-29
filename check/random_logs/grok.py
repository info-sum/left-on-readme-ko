"""Grok: one line for each update, and a second file that says why a turn ended."""

import json

from .shared import ENDS, PAUSES, TEXTS, happens, ids, new_id, rng, stamp, write_lines

TOOLS = ["run_terminal_command", "exit_plan_mode", "ask_user_question"]

CANCEL_REASONS = [
    "mid_turn_abort",
    "permission_rejected",
    "permission_cancelled",
    "max_turns",
    "hook_blocked",
]


def write_chat(folder, now):
    chat = Chat(now)
    chat.fill()
    write_lines(folder / "updates.jsonl", chat.updates)
    write_lines(folder / "events.jsonl", chat.events)

    kind = rng.choice([{}, {}, {}, {"session_kind": "headless"}, {"session_kind": "fork"}])
    (folder / "summary.json").write_text(json.dumps({"info": {"cwd": "/p"}, **kind}))


class Chat:
    def __init__(self, now):
        self.now = now
        self.prompt = 0
        self.updates = []

        relationship = "primary" if happens(0.9) else "child"
        start = {"ts": stamp(now), "type": "turn_started", "session_relationship": relationship}

        self.events = [start]

    def fill(self):
        events = [self.human] * 3 + [self.human_in_parts, self.automatic]
        events += [self.say] * 2 + [self.tools] + [self.refuse] * 2
        events += [self.end] * 3 + [self.cancel] * 2 + [self.error, self.compact, self.tasks]
        events += [self.shell] * 2

        for _ in range(rng.randint(1, 14)):
            self.now += rng.choice(PAUSES)
            rng.choice(events)()

    def add(self, kind, meta=None, start=None, **more):
        update = {"sessionUpdate": kind, **more}

        if meta:
            update["_meta"] = meta

        times = {"agentTimestampMs": self.now}

        if start:
            times["streamStartMs"] = start

        params = {"update": update, "_meta": times if happens(0.98) else {}}
        self.updates.append({"timestamp": self.now // 1000 + 9, "params": params})

    def human(self, parts=1, **more):
        for _ in range(parts):
            meta = {"promptIndex": self.prompt, **more}
            self.add("user_message_chunk", meta, content=random_text(TEXTS))

        self.prompt += 1

    def human_in_parts(self):
        self.human(parts=2)

    def automatic(self):
        self.human(syntheticPrompt=True)

    def say(self):
        for _ in range(rng.randint(1, 3)):
            self.add("agent_message_chunk", start=self.now, content=random_text(ENDS))

    def ask_for_tools(self):
        calls = [new_id("c") for _ in range(rng.randint(1, 3))]
        start = next(ids)

        for call in calls:
            tool = {"x.ai/tool": {"name": rng.choice(TOOLS)}}
            self.add("tool_call", tool, start, toolCallId=call, title="x")

        return calls, start

    def tools(self):
        calls, start = self.ask_for_tools()

        for call in calls:
            self.add("tool_call_update", None, start, toolCallId=call, status="failed")

    def refuse(self):
        calls, start = self.ask_for_tools()
        for call in calls:
            reason = {"toolNotRun": rng.choice(["rejected", "cancelled"])}
            self.add("tool_call_update", reason, start, toolCallId=call, status="failed")

    def shell(self):
        """The person runs a command. It gets a turn of its own."""

        content = {"type": "text", "text": "ls", "_meta": {"bash_command": "ls"}}
        self.add("user_message_chunk", content=content)

        tool = {"bash_mode": True, "x.ai/tool": {"name": "run_terminal_command"}}
        self.add("tool_call", tool, toolCallId=new_id("c"), title="x")

        if happens(0.9):
            self.end()

    def end(self):
        self.add("turn_completed", stop_reason="end_turn")

    def error(self):
        self.add("turn_completed", stop_reason="error")

    def cancel(self):
        event = {
            # This file has microseconds.
            "ts": stamp(self.now)[:-1] + "123Z",
            "type": "turn_ended",
            "outcome": "cancelled",
            "cancellation_category": rng.choice(CANCEL_REASONS),
        }

        self.events.append(event)
        self.now += rng.choice([0, 40])
        self.add("turn_completed", stop_reason="cancelled")

    def compact(self):
        self.add("auto_compact_completed", tokens_before=1)

    def tasks(self):
        self.add("background_tasks", tasks=[])


def random_text(options):
    return {"type": "text", "text": rng.choice(options)}
