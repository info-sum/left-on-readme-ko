"""Random tokens, models, and MCP servers, in the way that Claude Code and Codex save them."""

from .shared import happens, new_id, rng

CLAUDE_MODELS = [
    "claude-opus-5-6",
    "claude-sonnet-5-6",
    "claude-haiku-5-5",
    "claude-haiku-4-5-20251001",
    "claude-fable-5-2",
    "claude-unknown-9",
]

CODEX_MODELS = [
    "gpt-6.3-astra",
    "gpt-6.1-sol",
    "gpt-6-luna",
    "gpt-5.5",
    "gpt-5.4-mini",
    "gpt-5.3-codex",
    "codex-auto-review",
]

SERVER_TOOLS = ["search", "get_page", "list-issues"]
SERVERS = ["docs", "claude_ai_Linear", "my-server", "db.main"]
FOLDERS = ["/work/shop", "/work/blog/", "/home/me/shop", "C:\\work\\game", None]


def random_folder():
    return rng.choice(FOLDERS)


def random_tool():
    """The name of an MCP tool, or of a tool that the agent has itself."""
    return f"mcp__{rng.choice(SERVERS)}__{rng.choice(SERVER_TOOLS)}" if happens(0.5) else "Bash"


def tokens(most):
    return rng.choice([0, 7, rng.randint(1, most)])


def claude_usage():
    five, hour = tokens(60_000), tokens(60_000)

    usage = {
        "input_tokens": tokens(90_000),
        "output_tokens": rng.randint(1, 9000),
        "cache_read_input_tokens": tokens(300_000),
        "cache_creation_input_tokens": five + hour,
        "speed": rng.choice(["standard", "standard", "fast", None]),
        "inference_geo": rng.choice(["global", "global", "us", None]),
    }

    if happens(0.8):
        usage["cache_creation"] = written(five, hour)
    elif happens(0.5):
        # The kind of a cache write is only in the steps of the answer.
        usage["iterations"] = [{"type": "message", "cache_creation": written(five, hour)}]

    return usage


def written(five, hour):
    return {"ephemeral_5m_input_tokens": five, "ephemeral_1h_input_tokens": hour}


class CodexMeter:
    """Counts the tokens of one thread, and writes them after each answer."""

    def __init__(self, total=None):
        self.total = total or {}
        self.writes_records = happens(0.5)

    def fork(self):
        """Another chat that continues the total of this one."""
        return CodexMeter(dict(self.total))

    def start(self):
        """Some threads begin with the total of the thread that started them."""
        return [self.count({})] if self.total and happens(0.7) else []

    def measured(self, rows):
        """The same rows, with the tokens of each answer after it."""
        result = self.settings()

        for kind, payload in rows:
            result.append((kind, payload))

            if payload.get("type") in ("function_call", "agent_message"):
                result += self.settings() if happens(0.2) else []
                result += self.answer()
            elif kind == "compacted" and self.writes_records:
                # The totals leave out the request that writes a summary.
                result.append(self.record(codex_usage()))

        return result

    def settings(self):
        tier = rng.choice(["default", "default", "priority", "flex", "ultrafast"])
        settings = {"type": "thread_settings_applied", "thread_settings": {"service_tier": tier}}
        return [("turn_context", {"model": rng.choice(CODEX_MODELS)}), ("event_msg", settings)]

    def answer(self):
        used = codex_usage()

        for name, value in used.items():
            self.total[name] = self.total.get(name, 0) + value

        records = [self.record(used)] if self.writes_records else []

        # Codex often writes the same total again.
        return records + [self.count(used)] * rng.randint(1, 2)

    def record(self, used):
        model = {"model": rng.choice(CODEX_MODELS)} if happens(0.3) else {}
        return "token_usage_record", {"response_id": new_id("resp_"), "usage": used, **model}

    def count(self, used):
        info = {"total_token_usage": dict(self.total), "last_token_usage": used}
        return "event_msg", {"type": "token_count", "info": info}


def codex_usage():
    read, fresh, written_tokens = tokens(300_000), tokens(90_000), rng.choice([0, 0, 0, 500])

    used = {
        "input_tokens": read + fresh + written_tokens,
        "cached_input_tokens": read,
        "output_tokens": rng.randint(1, 9000),
        "cache_write_input_tokens": written_tokens,
    }

    return {**used, "total_tokens": used["input_tokens"] + used["output_tokens"]}
