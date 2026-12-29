"""Makes random logs in every format, then compares the app with the other programs here on them.

Usage: python3 check/fuzz.py [seed] [sessions]
"""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

from random_logs import write_all
from random_logs.shared import START, rng

HERE = Path(__file__).resolve().parent
NOW = str(START + 10**11)

# The bill has the last 365 days, so it needs a moment that is not long after the logs.
BILL_NOW = str(START + 2 * 10**10)

# In the middle of the logs, a streak is still going on.
MIDDLE = str(START + 10**9)


def main():
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    sessions = int(sys.argv[2]) if len(sys.argv) > 2 else 2000

    print("seed", seed)
    rng.seed(seed)

    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        write_all(root, sessions)

        environment = {**os.environ, **folders_of_agents(root)}

        answers = [
            ("recount.py", "dump.ts", NOW),
            ("recount.py", "dump.ts", MIDDLE),
            ("bill.py", "bill.ts", BILL_NOW),
        ]

        checks = [["year.py", "2026", NOW], ["year.py", "2025", NOW]]

        for number, (check, program, now) in enumerate(answers):
            file = root / f"{number}.json"
            file.write_bytes(what_the_app_says(program, now, root, environment))
            checks.append([check, now, str(file)])

        sys.exit(max(run_check(check, environment) for check in checks))


def folders_of_agents(root):
    """The variables that tell each agent, and the app, where the logs are."""
    return {
        "CLAUDE_CONFIG_DIR": str(root / "claude"),
        "CODEX_HOME": str(root / "codex"),
        "XDG_DATA_HOME": str(root),
        "GEMINI_CLI_HOME": str(root),
        "COPILOT_HOME": str(root / "copilot"),
        "GROK_HOME": str(root / "grok"),
    }


def what_the_app_says(name, now, root, environment):
    program = root / f"{name}.mjs"
    bundle = ["npx", "esbuild", f"check/{name}", "--bundle", "--platform=node", "--format=esm"]
    options = [f"--outfile={program}", "--log-level=error"]

    subprocess.run([*bundle, *options], cwd=HERE.parent, check=True)

    command = ["node", str(program), now]

    return subprocess.run(command, env=environment, check=True, capture_output=True).stdout


def run_check(check, environment):
    name, *arguments = check
    command = [sys.executable, str(HERE / name), *arguments]
    return subprocess.run(command, env=environment, cwd=HERE.parent).returncode


if __name__ == "__main__":
    main()
