"""What all the writers of random logs use."""

import datetime
import itertools
import json
import random

rng = random.Random()
ids = itertools.count()

START = 1_796_000_000_000
PAUSES = [0, 1, 400, 999, 1000, 5000, 90_000, 330_000, 90_000_000]

TEXTS = [
    "continue",
    "Continue!",
    "yes",
    "wtf",
    "please fix it",
    "I don't understand",
    "/clear",
    "да",
    "👍",
    "x" * 2100,
    "```\nwtf\n```",
    "> thanks\nok",
    "why?",
    "[Image #1] continue",
    "deploy api.example.wtf",
    "for fucks sake",
    "I do not understand",
    "please-wait.css",
    "继续实作这个功能",
    "fix これは bug",
    "oh crap...what do you mean",
]

ENDS = [
    "Done.",
    "Merge it?",
    "**Should I?**",
    "Ok",
    "(really?)",
    "継続しますか？",
    "",
    "Want me to push? The branch is ready.",
    "Which one?\n\nI will wait.",
    "Done.\n\n1. Should we merge? I think so.\n```sh\ngit push\n```",
    "It checks `a?b`. Fine.",
    "**Shall I begin phase 6.5?** I will start with a.ts.",
    "Which name?\n1. `a`\n2. `b`\n\nMy recommendation: **1**.",
    "Is it a list?\n- one\n\nNo.",
]


def happens(probability):
    return rng.random() < probability


def new_id(prefix):
    """An id that no other chat has. Real ones are long too."""
    return f"{prefix}{next(ids):016}"


def random_skill(prefix):
    return f"{prefix}{rng.randint(1, 5)}"


def stamp(ms):
    """The time as agents write it, with milliseconds."""
    time = datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc)
    return time.strftime("%Y-%m-%dT%H:%M:%S.") + f"{ms % 1000:03d}Z"


def unstamp(text):
    return datetime.datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()


def write_lines(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(row) + "\n" for row in rows))
