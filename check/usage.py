"""What each saved chat of Claude Code and Codex used: answers, tool requests, and working time."""

import re
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field

from readers import claude, codex
from readers.shared import CLAUDE, CODEX, END, PERSON, STOP, ms, records

SERVER_IN_NAME = r"mcp__([\w.-]+?)__.+"
CLAUDE_TOOLS = {"tool_use", "server_tool_use", "mcp_tool_use"}


@dataclass
class Answer:
    key: object
    at: int
    model: str
    fresh: int
    read: int
    out: int
    five: int = 0
    hour: int = 0

    # Tokens that a price page has no price for.
    unpriced: int = 0
    speed: str = None
    is_us: bool = False

    @property
    def prompt(self):
        return self.fresh + self.read + self.five + self.hour + self.unpriced

    @property
    def tokens(self):
        return self.prompt + self.out


@dataclass
class Chat:
    agent: str
    key: str
    parent: str = None
    folder: str = None

    # "main" for a chat with a person, "subagent", "helper" for a program of Codex, or "script".
    kind: str = "main"
    answers: list = field(default_factory=list)

    # The MCP server, or None, for the id of each request.
    calls: dict = field(default_factory=dict)
    connected: set = field(default_factory=set)

    # (when, whether the agent is done) for everything that happened.
    steps: list = field(default_factory=list)

    # The same for every copy of a chat.
    origin: object = None


def all_chats():
    # A chat that continues another one has links to the subagents of the first one.
    paths = [path for path in CLAUDE.glob("projects/**/*.jsonl") if not path.is_symlink()]
    paths.sort(key=str)

    with ProcessPoolExecutor(3) as pool:
        chats = list(pool.map(claude_chat, paths, chunksize=8))
        for folder in ("sessions", "archived_sessions"):
            paths = sorted(CODEX.glob(f"{folder}/**/rollout-*.jsonl*"), key=str)
            chats += pool.map(codex_chat, paths, chunksize=8)

    return chats


def steps_of(session, answers):
    steps = [(row.when, row.tag in (END, STOP)) for row in session.rows]
    steps += [(moment.when, False) for moment in session.moments]
    return steps + [(answer.at, False) for answer in answers]


def first_message(session):
    return next(((row.when, row.text[:200]) for row in session.rows if row.tag in PERSON), None)


# Claude Code


def claude_chat(path):
    reader = claude.Reader(path)
    chat = Chat("claude", path.stem, kind="subagent" if reader.is_nested else "main")

    if "subagents" in path.parts:
        chat.parent = path.parts[path.parts.index("subagents") - 1]

    versions = defaultdict(list)

    for line, record in records(path):
        reader.add(line, record)
        chat.folder = chat.folder or record.get("cwd")

        if not reader.is_nested:
            chat.key = record.get("sessionId") or chat.key

        is_inside = record.get("isSidechain") or record.get("parent_tool_use_id")
        if not isinstance(record.get("timestamp"), str) or (is_inside and not reader.is_nested):
            continue

        attachment = record.get("attachment") or {}

        if attachment.get("type") == "deferred_tools_delta":
            chat.connected |= {server_in(name) for name in attachment.get("addedNames") or []} - {
                None
            }

        if record.get("type") == "assistant" and not record.get("isApiErrorMessage"):
            read_claude_answer(chat, versions, ms(record["timestamp"]), record["message"])

    if reader.is_script and chat.kind == "main":
        chat.kind = "script"

    # A log has one line for each part of an answer, and the last one has the final counts.
    for key, lines in versions.items():
        chat.answers += claude_answers(key, *lines[-1])

    chat.steps = steps_of(reader.session, chat.answers)
    chat.origin = (chat.kind == "main" and first_message(reader.session)) or chat.key

    return chat


def server_in(name):
    match = re.match(SERVER_IN_NAME, name)
    return match and match[1]


def read_claude_answer(chat, versions, at, message):
    for block in message.get("content") or []:
        if isinstance(block, dict) and block.get("type") in CLAUDE_TOOLS:
            chat.calls.setdefault(block["id"], server_in(block["name"]))

    usage = message.get("usage")

    if usage and message.get("stop_reason", "") is not None:
        if any(value for name, value in usage.items() if name.endswith("_tokens")):
            versions[message["id"]].append((at, message.get("model"), usage))


def claude_answers(key, at, model, usage):
    """A step of a second model, such as an advisor, is not in the total of the answer."""

    steps = usage.get("iterations") or []
    others = [step for step in steps if step.get("model") not in (None, model)]
    parts = [(model, usage), *((step["model"], step) for step in others)]

    return [
        claude_answer((key, number), at, part_model, part, usage)
        for number, (part_model, part) in enumerate(parts)
    ]


def claude_answer(key, at, model, part, whole):
    written = part.get("cache_creation_input_tokens") or 0
    five, hour = written_for(part)

    if five + hour < written:
        steps = [written_for(step) for step in part.get("iterations") or []]
        in_steps = [sum(times) for times in zip(*steps)] or [0, 0]

        if sum(in_steps) == written:
            five, hour = in_steps

    return Answer(
        key,
        at,
        model,
        fresh=part["input_tokens"],
        read=part.get("cache_read_input_tokens") or 0,
        out=part["output_tokens"],
        five=five,
        hour=hour,
        unpriced=max(0, written - five - hour),
        speed=whole.get("speed"),
        is_us=whole.get("inference_geo") == "us",
    )


def written_for(part):
    """Tokens that the cache keeps for five minutes, and for an hour."""
    made = part.get("cache_creation") or {}
    return made.get("ephemeral_5m_input_tokens", 0), made.get("ephemeral_1h_input_tokens", 0)


# Codex


def codex_chat(path):
    about, events = codex.own_events(path)
    chat = Chat("codex", about.get("id") or path.name.split(".")[0], folder=about.get("cwd"))
    source = about.get("source")

    if isinstance(source, dict):
        started = source.get("subagent")
        spawn = started.get("thread_spawn") if isinstance(started, dict) else None

        chat.kind = "subagent" if spawn or started == "review" else "helper"
        chat.parent = (spawn or {}).get("parent_thread_id")
    elif codex.is_automatic(about):
        chat.kind = "script"

    events = [event for event in events if event.stamp]
    reader = codex.Reader(codex.Session(), events)

    for event in events:
        reader.add(event)
        add_codex_call(chat, event)

    own_lines = {event.line for event in events}
    chat.answers = codex_answers(path, chat.key, own_lines)
    chat.steps = steps_of(reader.session, chat.answers)
    chat.origin = chat.key

    return chat


def add_codex_call(chat, event):
    """The answer has the request, and the result of an MCP request says which server it was."""
    payload, item = event.payload, event.payload.get("item") or {}

    if event.outer == "response_item" and event.kind in codex.CALLS:
        server = re.fullmatch(r"mcp__(.+?)(?:__)?", payload.get("namespace") or "")
        name = payload.get("call_id") or payload.get("id") or (chat.key, event.line)
        chat.calls.setdefault(name, (server and server[1]) or server_in(payload.get("name") or ""))
    elif event.kind == "item_completed" and item.get("type") == "McpToolCall":
        chat.calls[item["id"]] = item["server"]


def codex_answers(path, chat_id, own_lines):
    """New versions write what each answer used. In older logs, the total changes after an answer.

    A total from before the first turn belongs to the chat that started this one.
    """

    rows = [(line, record, record.get("payload") or {}) for line, record in records(path)]

    first_new = min(
        (line for line, *row in rows if line in own_lines and is_usage(*row)), default=None
    )

    answers, model, speed = [], None, None
    totals, thread, has_worked = {}, chat_id, False

    for line, record, payload in rows:
        kind, is_own = payload.get("type"), line in own_lines

        if kind == "token_count":
            total, used = counts_in(payload, totals.get(thread))
            is_answer = total != totals.get(thread) and is_own and has_worked

            totals[thread] = total or totals.get(thread)

            if is_answer and used and (first_new is None or line < first_new):
                key = (thread, str(total))
                answers.append(codex_answer(key, ms(record["timestamp"]), model, used, speed))
        elif not is_own:
            continue
        elif is_usage(record, payload):
            name = payload.get("model") or model
            key, at = payload["response_id"], ms(record["timestamp"])
            answers.append(codex_answer(key, at, name, payload["usage"], speed))
        elif record["type"] == "session_meta":
            if thread != payload.get("id", thread):
                thread, model, has_worked = payload["id"], None, False

            model = payload.get("model") or model
        elif record["type"] == "turn_context":
            model = payload.get("model") or model
        elif kind == "thread_settings_applied":
            speed = (payload.get("thread_settings") or {}).get("service_tier")
        else:
            has_worked |= record["type"] == "response_item" or kind in codex.WORK_EVENTS

    # A total that grows by more cached tokens than tokens is not possible.
    return [answer for answer in answers if answer.tokens and answer.fresh >= 0]


def is_usage(record, payload):
    return record.get("type") == "token_usage_record" and bool(payload.get("usage"))


def counts_in(payload, before):
    """The total of a thread, and what the last answer added to it."""

    if payload.get("info"):
        return payload["info"]["total_token_usage"], payload["info"]["last_token_usage"]

    # Some programs that export chats write only the total.
    total = {name: value for name, value in payload.items() if name.endswith("_tokens")}
    before = before or {}

    return total, {name: value - before.get(name, 0) for name, value in total.items()}


def codex_answer(key, at, model, used, speed):
    read, written = used.get("cached_input_tokens", 0), used.get("cache_write_input_tokens", 0)
    is_separate = used.get("total_tokens") == used["input_tokens"] + used["output_tokens"] + written
    fresh = used["input_tokens"] - read - (0 if is_separate else written)

    return Answer(key, at, model, fresh, read, used["output_tokens"], unpriced=written, speed=speed)
