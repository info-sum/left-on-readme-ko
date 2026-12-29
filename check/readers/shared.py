"""What all the readers use. A reader turns one saved chat into a `Session`."""

import datetime
import io
import json
import os
import re
import sqlite3
import subprocess
from collections import namedtuple
from dataclasses import dataclass, field
from pathlib import Path

HOME = Path.home()
CLAUDE = Path(os.environ.get("CLAUDE_CONFIG_DIR") or HOME / ".claude")
CODEX = Path(os.environ.get("CODEX_HOME") or HOME / ".codex")
OPENCODE = Path(os.environ.get("XDG_DATA_HOME") or HOME / ".local/share") / "opencode"
GEMINI = Path(os.environ.get("GEMINI_CLI_HOME") or HOME) / ".gemini"
COPILOT = Path(os.environ.get("COPILOT_HOME") or HOME / ".copilot")
GROK = Path(os.environ.get("GROK_HOME") or HOME / ".grok")

# The tags of a row: who did something.
HUMAN = "human"
QUEUED = "queued human"
WAKE_UP = "wake-up"
START = "start"
WORK = "work"
END = "end"
STOP = "stop"
PERSON = {HUMAN, QUEUED}

# The tags of a moment: what happened between the person and the agent.
REFUSED = "refused"
COMPACTED = "compacted"
STOPPED = "stopped by the person"

Row = namedtuple("Row", "when line tag text", defaults=[""])

# `info` is (tool, message, was running) for a refusal.
# For a summary, it is whether the person asked for it.
Moment = namedtuple("Moment", "when line tag info", defaults=[None])


@dataclass
class Session:
    rows: list = field(default_factory=list)
    moments: list = field(default_factory=list)
    skills: set = field(default_factory=set)
    commands: set = field(default_factory=set)

    # The id of the chat, and of the chat that it continues. Only Codex says both.
    chat: str = None
    origin: str = None

    def add(self, when, line, tag, text=""):
        self.rows.append(Row(when, line, tag, text))

    def add_moment(self, when, line, tag, info=None):
        self.moments.append(Moment(when, line, tag, info))

    def add_stop(self, when, line):
        self.add(when, line, STOP)
        self.add_moment(when, line, STOPPED)


def ms(stamp):
    """Milliseconds since 1970, without the rounding errors of a float."""
    time = datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    epoch = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc)
    return (time - epoch) // datetime.timedelta(milliseconds=1)


def records(path):
    """The JSON objects of a file and their line numbers. Broken lines are left out."""
    with open_text(path) as stream:
        for number, line in enumerate(stream, 1):
            try:
                value = json.loads(line)
            except ValueError:
                continue

            if isinstance(value, dict):
                yield number, value


def open_text(path):
    if path.suffix != ".zst":
        return open(path, encoding="utf-8", errors="replace", newline="\n")

    command = ["zstd", "-qdc", str(path)]
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)

    return io.TextIOWrapper(process.stdout, encoding="utf-8", errors="replace", newline="\n")


def open_database(path):
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def has_table(db, name):
    query = "select count(*) from sqlite_master where type = 'table' and name = ?"
    return db.execute(query, (name,)).fetchone()[0] > 0


def text_of(content):
    if isinstance(content, str):
        return content

    blocks = [block for block in content or [] if isinstance(block, dict)]

    return "\n".join(block.get("text") or "" for block in blocks if block.get("type") == "text")


def skills_in(value):
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return set(re.findall(r"skills/([\w.-]+)/SKILL\.md", text))
