"""Copilot CLI: one line for each event. Old versions do not say who sent a message."""

from .shared import ENDS, PAUSES, TEXTS, happens, new_id, random_skill, rng, stamp, write_lines

TOOLS = ["bash", "edit", "exit_plan_mode", "ask_user"]
REJECTED = "The user rejected this tool call."


def write_chat(folder, number, now):
    chat = Chat(now)
    chat.fill(number)
    write_lines(folder / "events.jsonl", chat.rows)


class Chat:
    def __init__(self, now):
        self.is_old = happens(0.4)
        self.is_script = happens(0.2)
        self.now = now
        self.rows = []

    def fill(self, number):
        about = {"sessionId": f"p{number}", "copilotVersion": "1", "context": {"cwd": "/p"}}
        self.add("session.start", about)

        events = [self.human] * 3 + [self.queued, self.automatic, self.work]
        events += [self.end] * 3 + [self.refuse] * 2 + [self.denied]
        events += [self.abort] * 2 + [self.abort_twice, self.error, self.compact]
        events += [self.resume, self.nested, self.notice, self.skill]

        for _ in range(rng.randint(1, 14)):
            self.now += rng.choice(PAUSES)
            rng.choice(events)()

    def add(self, kind, data, **more):
        event = {"type": kind, "timestamp": stamp(self.now), "id": new_id("e"), "data": data}
        self.rows.append({**event, **more})

    def add_message(self, content, new_fields):
        data = {"content": content}

        if not self.is_old:
            data.update(new_fields)
        elif happens(0.1):
            data["source"] = "skill-x"

        self.add("user.message", data)

    def human(self):
        turn = {} if self.is_script else {"clientTurnId": "t"}
        self.add_message(rng.choice(TEXTS), {"delivery": "idle", **turn})

    def queued(self):
        self.add_message(rng.choice(TEXTS), {"delivery": "queued"})

    def automatic(self):
        self.add_message("", {"delivery": "idle"})

    def end(self, **more):
        message = new_id("m")
        content = rng.choice(ENDS)
        data = {"messageId": message, "content": content, "toolRequests": []}

        self.add("assistant.message", data, **more)

    def nested(self):
        self.end(agentId="a")

    def ask_for_tools(self):
        message = new_id("m")

        tools = [
            {"toolCallId": new_id("c"), "name": rng.choice(TOOLS)} for _ in range(rng.randint(1, 3))
        ]

        data = {"messageId": message, "content": rng.choice(ENDS), "toolRequests": tools}

        self.add("assistant.message", data)

        return [tool["toolCallId"] for tool in tools]

    def finish_tool(self, call, error=None):
        result = {"success": False, "error": {"message": error}} if error else {"success": True}
        self.add("tool.execution_complete", {"toolCallId": call, **result})

    def work(self):
        for call in self.ask_for_tools():
            self.finish_tool(call)

    def denied(self):
        for call in self.ask_for_tools():
            self.finish_tool(call, "Permission denied")

    def refuse(self):
        for call in self.ask_for_tools():
            self.finish_tool(call, REJECTED + rng.choice(["", " User feedback: no"]))
        if happens(0.6):
            self.add("abort", {"reason": "user_initiated"})

    def abort(self):
        reason = rng.choice(["user_initiated", "user initiated", "remote_command"])
        self.add("abort", {"reason": reason})

    def abort_twice(self):
        self.abort()
        self.rows.append(self.rows[-1])

    def error(self):
        self.add("session.error", {"errorType": "query"})

    def compact(self):
        is_success = happens(0.8)
        trigger = rng.choice([{}, {"trigger": "manual"}, {"trigger": "auto"}])
        self.add("session.compaction_complete", {"success": is_success, **trigger})

    def resume(self):
        self.add("session.resume", {"context": {"cwd": "/p"}})

    def notice(self):
        self.add("system.notification", {"content": "x"})

    def skill(self):
        self.add("skill.invoked", {"name": random_skill("i")})
