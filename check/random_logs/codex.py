"""Codex: one line for each event. Old and new versions write messages in different ways."""

from .shared import ENDS, PAUSES, TEXTS, happens, new_id, random_skill, rng, stamp, unstamp
from .usage import SERVERS, random_folder

SOURCES = ["cli", "vscode", "vscode", "exec", {"subagent": {}}]


def chat(number, now, meter, source=None):
    is_old = happens(0.3)
    about = {"id": f"c{number}", "source": source or rng.choice(SOURCES), "cwd": random_folder()}
    rows = [line(now, "session_meta", about)]

    rows += [line(now, *row) for row in meter.start()]

    for _ in range(rng.randint(1, 16)):
        now += rng.choice(PAUSES)

        write = rng.choice(EVENTS)
        text = rng.choice(TEXTS if write is human else ENDS)

        rows += [line(now, *row) for row in meter.measured(write(text, is_old))]

    return rows


def subagent(name, parent, now, meter):
    """A chat that another chat starts. It can begin with the total of that chat."""
    source = {"subagent": {"thread_spawn": {"parent_thread_id": parent}}}
    return chat(name, now, meter.fork(), source)


def line(now, kind, payload):
    return {"timestamp": stamp(now), "type": kind, "payload": payload}


def event(kind, **more):
    return "event_msg", {"type": kind, **more}


def person_input(text):
    content = [{"type": "input_text", "text": text}]
    return "response_item", {"type": "message", "role": "user", "content": content}


def message(text, old_name, new_name, is_old):
    if is_old:
        return event(old_name, message=text)

    item = {"type": new_name, "content": [{"type": "text", "text": text}]}

    return event("item_completed", item=item)


def human(text, is_old):
    return [message(text, "user_message", "UserMessage", is_old)]


def agent(text, is_old):
    return [message(text, "agent_message", "AgentMessage", is_old)]


def start(_text, _is_old):
    return [event("task_started")]


def work(_text, _is_old):
    command = f"cat skills/{random_skill('k')}/SKILL.md"
    call = {"type": "function_call", "call_id": new_id("call_"), "arguments": command}
    return [("response_item", call)]


def mcp(_text, _is_old):
    """The request does not always say which server it is for. The result does."""

    name, server = new_id("call_"), rng.choice(SERVERS)
    call = {"type": "function_call", "call_id": name, "name": "search", "arguments": "{}"}
    item = {"type": "McpToolCall", "id": name, "server": server, "tool": "search"}

    if happens(0.5):
        call["namespace"] = f"mcp__{server}"
        return [("response_item", call)]

    return [("response_item", call), event("item_completed", item=item)]


def end(text, _is_old):
    return [event("task_complete", last_agent_message=text)]


def error(text, _is_old):
    return [event("task_complete", last_agent_message=text, error="x")]


def interrupted(_text, _is_old):
    return [event("turn_aborted", reason="interrupted")]


def replaced(_text, _is_old):
    return [event("turn_aborted", reason="replaced")]


def compact(_text, _is_old):
    return [("compacted", {"message": ""}), event("context_compacted")]


def skill(_text, _is_old):
    name = random_skill("n")
    path = f"/x/{name}/SKILL.md"
    return [person_input(f"<skill>\n<name>{name}</name>\n<path>{path}</path>\nDo it")]


def shell_inside(_text, _is_old):
    """The person runs a command while the agent works."""
    return [person_input("<user_shell_command>\n<command>\nls")]


def shell(text, is_old):
    """Between turns, the command gets a turn of its own."""
    rows = [event("task_started"), *shell_inside(text, is_old)]

    if happens(0.9):
        done = event("task_complete", last_agent_message=None)
        rows.append(rng.choice([done, event("turn_aborted", reason="interrupted")]))

    return rows


EVENTS = [
    start,
    start,
    human,
    human,
    agent,
    work,
    mcp,
    end,
    end,
    interrupted,
    replaced,
    compact,
    error,
    shell,
    shell,
    shell_inside,
    skill,
]


def fork(rows, number, now, meter):
    """A chat that continues another one, with or without a copy of its history."""

    more = chat(number, now + 60_000, meter.fork())[1:]
    has_start_times = happens(0.7)

    copies = [
        {**row, "timestamp": stamp(now + place % 40), "payload": dict(row["payload"])}
        for place, row in enumerate(rows[1:])
    ]

    if has_start_times:
        add_start_times(copies, lambda row: now // 1000 - 5000)
        add_start_times(more, lambda row: unstamp(row["timestamp"]) // 1)

    about = {"id": f"f{number}", "source": "cli", "forked_from_id": f"c{number}"}

    return [line(now, "session_meta", about), *rng.choice([copies, []]), *more]


def add_start_times(rows, time_of):
    for row in rows:
        if row["payload"].get("type") == "task_started":
            row["payload"]["started_at"] = time_of(row)
