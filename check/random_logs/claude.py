"""Claude Code: one line for each message."""

from .shared import ENDS, PAUSES, TEXTS, happens, new_id, random_skill, rng, stamp
from .usage import CLAUDE_MODELS, SERVER_TOOLS, SERVERS, claude_usage, random_folder, random_tool

REJECTED = "The user doesn't want to proceed with this tool use. The tool use was rejected"
NEEDS_APPROVAL = "This command requires approval"
HALFWAY = f"{REJECTED}. Correction: this call was stopped while running, not refused before it ran."
TOOLS = ["Bash", "Edit", "ExitPlanMode", "AskUserQuestion"]


def chat(number, now):
    rows, folder = [], random_folder()

    for _ in range(rng.randint(1, 14)):
        now += rng.choice(PAUSES)

        base = {
            "sessionId": f"s{number}",
            "cwd": folder,
            "timestamp": stamp(now),
            "entrypoint": rng.choice(["cli", "claude-desktop"]),
        }

        if rng.random() < 0.2:
            base["permissionMode"] = rng.choice(["default", "bypassPermissions"])

        write = rng.choice(EVENTS)
        rows += [{**base, **record} for record in write(now)]

    return rows


def subagent(number, now):
    """The log of a subagent: a task from the main agent, and then only work."""
    rows = [{"timestamp": stamp(now), "isSidechain": True, **user("Find the bug")}]

    for _ in range(rng.randint(1, 8)):
        now += rng.choice([400, 5000, 90_000, 400_000])

        write = rng.choice([work, work, end])

        rows += [
            {"timestamp": stamp(now), "sessionId": f"s{number}", "isSidechain": True, **record}
            for record in write(now)
        ]

    return rows


def by(kind):
    return {"origin": {"kind": kind}}


def user(content, **more):
    return {"type": "user", **more, "message": {"content": content}}


def assistant(message, stop_reason, *content):
    message = {
        "id": message,
        "model": rng.choice(CLAUDE_MODELS),
        "stop_reason": stop_reason,
        "content": list(content),
        "usage": claude_usage(),
    }

    return {"type": "assistant", "message": message}


def text_block(text):
    return {"type": "text", "text": text}


def typed(_now):
    return [user(rng.choice(TEXTS), **by("human"), promptSource="typed")]


def queued(_now):
    return [user(rng.choice(TEXTS), **by("human"), promptSource="queued")]


def attached(_now):
    origin = by(rng.choice(["human", "peer"]))
    command = {"type": "queued_command", **origin, "prompt": rng.choice(TEXTS)}
    return [{"type": "attachment", "attachment": command}]


def notification(_now):
    return [user("x", **by("task-notification"))]


def shell(_now):
    return [
        user("<bash-input>ls</bash-input>", **by("human")),
        user("<bash-stdout>x</bash-stdout>"),
    ]


def stop(_now):
    return [user([text_block("[Request interrupted by user]")])]


def unmarked(_now):
    return [user("do it")]


def summary(_now):
    return [user("This session is being continued from")]


def tool_result(_now):
    return [user([{"type": "tool_result", "content": "x"}])]


def compact(_now):
    trigger = rng.choice(["auto", "manual"])

    return [
        {
            "type": "system",
            "subtype": "compact_boundary",
            "compactMetadata": {"trigger": trigger},
        }
    ]


def work(_now):
    message = new_id("m")
    given = {"skill": random_skill("p:s")}
    skill = {"type": "tool_use", "id": new_id("t"), "name": "Skill", "input": given}
    tool = {"type": "tool_use", "id": new_id("t"), "name": random_tool(), "input": {}}

    # The first line of an answer does not have its final tokens yet.
    unfinished = [assistant(message, None, tool)] if happens(0.5) else []

    return [*unfinished, assistant(message, "tool_use", skill)]


def connect(_now):
    names = [f"mcp__{rng.choice(SERVERS)}__{rng.choice(SERVER_TOOLS)}", "WebSearch"]

    return [
        {
            "type": "attachment",
            "attachment": {"type": "deferred_tools_delta", "addedNames": names},
        }
    ]


def end(_now):
    message = new_id("m")
    return [assistant(message, "end_turn", text_block(rng.choice(ENDS)))]


def error(now):
    return [{**row, "isApiErrorMessage": True} for row in end(now)]


def side(now):
    return [{**row, "isSidechain": True} for row in end(now)]


def refuse(_now, says=REJECTED):
    """The agent asks for one to three tools in one message, and gets no for each of them."""

    message = new_id("m")
    names = rng.choices(TOOLS, k=rng.randint(1, 3))
    tools = [(new_id("t"), name) for name in names]

    asks = [
        assistant(message, "tool_use", {"type": "tool_use", "id": tool, "name": name, "input": {}})
        for tool, name in tools
    ]

    return asks + [refused(tool, rng.choice([says, [text_block(says)]])) for tool, _ in tools]


def refused(tool, content):
    result = {"type": "tool_result", "tool_use_id": tool, "is_error": True, "content": content}
    asked = {"toolDenialBeforeRun": True} if rng.random() < 0.3 else {}
    return user([result], toolDenialKind="user-rejected", **asked)


def refuse_and_stop(now, says=REJECTED):
    stopped = user([text_block("[Request interrupted by user for tool use]")])
    return [*refuse(now, says), {"timestamp": stamp(now + 2), **stopped}]


def stop_a_tool(now):
    return refuse_and_stop(now, HALFWAY)


def denied_by_rule(now):
    return refuse(now, NEEDS_APPROVAL)


EVENTS = [
    typed,
    typed,
    queued,
    attached,
    notification,
    work,
    work,
    connect,
    end,
    end,
    stop,
    error,
    tool_result,
    side,
    unmarked,
    summary,
    refuse,
    refuse,
    refuse_and_stop,
    stop_a_tool,
    compact,
    denied_by_rule,
    shell,
]
