"""When a person writes to each agent, where, and with which skills.

The app goes through the messages once and counts. This program keeps all messages in a list, and
asks the list one question for each number.
"""

import datetime
import re
import statistics
from collections import Counter, namedtuple

from readers.shared import CLAUDE, CODEX, PERSON
from words import WORD, spaced

Message = namedtuple("Message", "agent time words folder chat")

NO_FOLDER = "No folder recorded"
EPOCH = datetime.datetime(1970, 1, 1)


class Activity:
    def __init__(self, now):
        self.now = now
        self.messages = {}
        self.chats = set()
        self.skills = set()
        self.stops = []
        self.installed = {agent: installed_skills(agent) for agent in ("claude", "codex")}

    def add(self, agent, chat, folder, session):
        self.chats.add((agent, chat, folder))

        # A typed command is a skill when the person has a skill with that name.
        typed = session.commands & self.installed.get(agent, set())
        self.skills |= {(agent, chat, skill) for skill in session.skills | typed}

        for row in session.rows:
            if row.tag in PERSON and 0 < row.when <= self.now:
                words = len(re.findall(rf"{WORD}(?:['’]{WORD})*", spaced(row.text)))
                message = Message(agent, time_of(row.when), words, folder, chat)

                # A copied chat has the same messages again.
                self.messages.setdefault((agent, row.when, row.text[:200]), message)

    def add_stop(self, agent, when):
        if 0 < when <= self.now:
            self.stops.append((agent, time_of(when).hour))

    def summaries(self):
        agents = sorted({agent for agent, *_ in self.chats})
        groups = {agent: {agent} for agent in agents}

        if len(agents) > 1:
            groups["all"] = set(agents)

        return {name: self.summary(group) for name, group in groups.items()}

    def summary(self, agents):
        messages = [message for message in self.messages.values() if message.agent in agents]
        chats = {chat for chat in self.chats if chat[0] in agents}
        by_hour = [[m for m in messages if m.time.hour == hour] for hour in range(24)]
        today = time_of(self.now).date()
        weeks = [[m for m in messages if (today - m.time.date()).days // 7 == n] for n in range(8)]
        stops = Counter(hour for agent, hour in self.stops if agent in agents)

        return {
            "count": len(messages),
            "chats": len({(agent, chat) for agent, chat, _ in chats}),
            "median": lengths(messages)[1],
            "hours": [lengths(hour) for hour in by_hour],
            "daytime": lengths([m for m in messages if 9 <= m.time.hour < 18]),
            "night": lengths([m for m in messages if m.time.hour < 5]),
            "weeks": [lengths(week) for week in reversed(weeks)],
            "stops": [stops[hour] for hour in range(24)],
            "projects": projects(messages, chats),
            "skills": Counter(skill for agent, _, skill in self.skills if agent in agents),
            **days({m.time.date() for m in messages}, today),
        }


def time_of(at):
    return EPOCH + datetime.timedelta(milliseconds=at)


def lengths(messages):
    """How many messages, and the typical number of words."""
    return [len(messages), statistics.median([m.words for m in messages] or [0])]


def projects(messages, chats):
    """The app gives a number to a second folder with the same name. The rows stay the same."""
    prompts = Counter(message.folder or None for message in messages)
    sessions = Counter(folder for _, _, folder in {(a, c, f or None) for a, c, f in chats})
    return sorted([name_of(folder), prompts[folder], sessions[folder]] for folder in sessions)


def name_of(folder):
    if not folder:
        return NO_FOLDER
    return re.split(r"[/\\]", folder.rstrip("/\\"))[-1] or "/"


def days(active, today):
    """Days with a message. Today is not over, so it cannot be a missed day yet."""

    first = min(active, default=today)
    calendar = [first + datetime.timedelta(n) for n in range((today - first).days + 1)]
    runs = "".join("x" if day in active else " " for day in calendar)
    longest = max(map(len, runs.split()), default=0)
    end = calendar[runs.rfind("x" * longest) + longest - 1] if longest else today

    # A streak goes on until a whole day has passed.
    latest = runs if runs.endswith("x") else runs[:-1]

    return {
        "active": len(active),
        "missed": runs[:-1].count(" "),
        "longest": longest,
        "end": day_number(end),
        "current": len(latest) - len(latest.rstrip("x")),
        "first": day_number(first),
        "recent": [0 if mark == " " else 1 for mark in runs[-84:]],
    }


def day_number(day):
    return (day - EPOCH.date()).days


def activity_from(app, name):
    """What the app says for one agent, or for all of them, in the shape of a summary."""

    agents = {summary["agent"]: summary for summary in app["agents"]}
    theirs = app.get("all") if name == "all" else agents.get(name)
    if theirs is None:
        return {}

    streak = theirs["streak"]

    return {
        **{key: theirs[key] for key in ("count", "chats", "median", "stops")},
        **{key: list(theirs[key].values()) for key in ("daytime", "night")},
        "hours": [list(hour.values()) for hour in theirs["hours"]],
        "weeks": [[week["count"], week["median"]] for week in theirs["weeks"]],
        "projects": sorted(
            [re.sub(r" \(\d+\)$", "", row["name"]), row["prompts"], row["sessions"]]
            for row in theirs["projects"]
        ),
        "skills": Counter({row["name"]: row["count"] for row in theirs["skills"]}),
        **{key: streak[key] for key in ("active", "missed", "longest", "end", "current", "first")},
        "recent": [min(1, prompts) for prompts in streak["recent"]],
    }


def installed_skills(agent):
    """The names of the skills that a person has."""
    folders = {
        "claude": [CLAUDE / "skills"],
        "codex": [CODEX / "skills", CODEX.parent / ".agents/skills"],
    }

    files = [file for folder in folders.get(agent, []) for file in folder.glob("*/SKILL.md")]

    return {file.parent.name for file in files if not file.parent.name.startswith(".")}
