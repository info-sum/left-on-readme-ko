"""Downloads public sessions into the folders that each agent uses, so the app can read them.

Usage: uv run --with huggingface_hub --with pyarrow python check/public.py NEW_FOLDER [SESSIONS]
SESSIONS is the number for each agent.

The data are from SWE-chat (ODC-BY), a copy of SALT-NLP/SWE-chat:
https://huggingface.co/datasets/cfahlgren1/SWE-chat
The dataset does not have two files that the agents write. This script makes them:
- OpenCode's database, from the exported messages.
- Gemini CLI's logs.json, which shows what a person typed. We take every message that is not a
  tool result. So for Gemini CLI this checks the counting, but not how the app knows who typed.
"""

import datetime
import json
import sqlite3
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pyarrow.parquet as parquet
from huggingface_hub import hf_hub_download, list_repo_files
from random_logs.opencode import TABLES

DATASET = "cfahlgren1/SWE-chat"

AGENTS = {
    "Claude Code": "claude",
    "Codex": "codex",
    "OpenCode": "opencode",
    "Gemini CLI": "gemini",
    "Copilot CLI": "copilot",
}

NEXT_STEPS = """
Now run both programs on them:
export CLAUDE_CONFIG_DIR="{root}/claude" CODEX_HOME="{root}/codex" XDG_DATA_HOME="{root}"
export GEMINI_CLI_HOME="{root}" COPILOT_HOME="{root}/copilot" GROK_HOME="{root}/grok"
NOW=$(node -p 'Date.now()')
node check/dump.ts $NOW > "{root}/dump.json"
python3 check/recount.py $NOW "{root}/dump.json"
"""


def download(name):
    return Path(hf_hub_download(DATASET, name, repo_type="dataset"))


def newest_files(most):
    """The newest files of each agent. Older logs of Claude Code do not show who typed."""

    files = set(list_repo_files(DATASET, repo_type="dataset"))

    table = parquet.read_table(
        download("sessions.parquet"), columns=["agent", "session_id", "created_at"]
    )

    table = table.set_column(2, "created_at", table["created_at"].cast("int64"))
    rows = sorted(table.to_pylist(), key=lambda row: row["created_at"] or 0, reverse=True)
    chosen = defaultdict(list)

    for row in rows:
        agent, file = AGENTS.get(row["agent"]), f"transcripts/{row['session_id']}.jsonl"

        if agent and file in files and len(chosen[agent]) < most:
            chosen[agent].append(file)

    return chosen


class Writer:
    def __init__(self, root):
        self.root = root
        (root / "opencode").mkdir(parents=True)
        self.db = sqlite3.connect(root / "opencode/opencode.db")
        self.db.executescript(TABLES)

    def save(self, path, text):
        path = self.root / path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def claude(self, name, text):
        self.save(f"claude/projects/p/{name}.jsonl", text)

    def codex(self, name, text):
        self.save(f"codex/sessions/rollout-{name}.jsonl", text)

    def copilot(self, name, text):
        self.save(f"copilot/session-state/{name}/events.jsonl", text)

    def gemini(self, name, text):
        chat = json.loads(text)

        prompts = [
            {
                "sessionId": chat["sessionId"],
                "type": "user",
                "message": typed_text(message),
                "timestamp": moment_before(message["timestamp"]),
            }
            for message in chat["messages"]
            if typed_text(message)
        ]

        self.save(f".gemini/tmp/{name}/chats/session-{name}.json", text)
        self.save(f".gemini/tmp/{name}/logs.json", json.dumps(prompts))

    def opencode(self, _name, text):
        chat = json.loads(text)
        info = chat["info"]
        session, permission = info["id"], info.get("permission")

        self.insert(
            "session",
            session,
            info.get("parentID"),
            info.get("directory", ""),
            info.get("version", ""),
            json.dumps(permission) if permission else None,
        )

        # The dataset hides many ids behind one word, and forks repeat ids. So the place is the id.
        prompts = {}

        for number, message in enumerate(chat["messages"]):
            about = message["info"]
            key, created = f"{session}/{number:05}", about["time"]["created"]

            if about["role"] == "user":
                prompts[about["id"]] = key
            if about.get("parentID"):
                about["parentID"] = prompts.get(about["parentID"], about["parentID"])

            self.insert("message", key, session, created, without(about, "id", "sessionID"))

            for place, part in enumerate(message["parts"]):
                data = without(part, "id", "sessionID", "messageID")
                self.insert("part", f"{key}/{place:05}", key, session, data)

    def insert(self, table, *values):
        places = ", ".join("?" * len(values))
        self.db.execute(f"insert or ignore into {table} values ({places})", values)


def without(record, *keys):
    return json.dumps({key: value for key, value in record.items() if key not in keys})


def typed_text(message):
    content = message["content"] if message["type"] == "user" else ""

    if isinstance(content, list):
        is_result = any("functionResponse" in part for part in content)
        content = "" if is_result or not content else content[0].get("text") or ""

    return "" if content.startswith("<session_context>") else content.strip()


def moment_before(stamp):
    """Gemini CLI writes the list a moment before the message."""
    time = datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    time -= datetime.timedelta(milliseconds=25)
    return time.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def main():
    root = Path(sys.argv[1]).resolve()
    most = int(sys.argv[2]) if len(sys.argv) > 2 else 50

    root.mkdir(parents=True)

    writer, done = Writer(root), Counter()

    for agent, names in newest_files(most).items():
        with ThreadPoolExecutor(8) as pool:
            files = list(pool.map(download, names))

        write = getattr(writer, agent)

        for file in files:
            try:
                write(file.stem, file.read_text(errors="replace"))
                done[agent] += 1
            except (ValueError, KeyError) as error:
                done[f"{agent} skipped ({type(error).__name__})"] += 1

    writer.db.commit()
    print(dict(done))
    print(NEXT_STEPS.format(root=root))


if __name__ == "__main__":
    main()
