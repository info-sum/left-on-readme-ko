"""Second calculation of the year, written from docs/how-it-counts.md and not from src/.

Usage: python3 check/year.py [YEAR] [NOW_MS]
It needs the same logs as the app, and it prints only numbers. The app goes through the messages
once and counts. This program makes one table of messages first, and then asks it one question at
a time.
"""

import datetime
import itertools
import json
import re
import statistics
import subprocess
import sys
import time
from collections import Counter, defaultdict

from typed_messages import all_messages, without_pasted
from words import WORD, has, length, own_words, plain, spaced

GO_AHEADS = (
    "yes|yep|yeah|ok|okay|sure|go|go ahead|do it|yes please|yes go ahead|continue|proceed|go on"
    "|keep going|sounds good|lgtm"
).split("|")

CORRECTIONS = (
    "no|nope|wait|stop|actually|instead|undo|revert|that s wrong|that is wrong|not what i"
    "|still not|still doesn t|it s still|wrong"
).split("|")

FRIENDLY_NO = r"no (problem|worries|rush|need|thanks)( |$)"
AGREES = r"\byou(['’]re| are) (absolutely |completely |totally |quite )?right\b"


def time_of(at):
    return datetime.datetime.fromtimestamp(at / 1000, datetime.timezone.utc)


class Year:
    def __init__(self, year, now):
        self.year = year
        self.now = now

        self.everything, self.ends = all_messages()

        self.messages = [
            message
            for message in self.everything
            if message.at <= now and time_of(message.at).year == year
        ]

        self.first_day = datetime.date(year, 1, 1)
        self.length = (datetime.date(year + 1, 1, 1) - self.first_day).days
        self.today = min(self.length - 1, (time_of(now).date() - self.first_day).days)
        self.per_day = Counter(map(self.day_of, self.messages))
        self.per_agent = Counter(message.agent for message in self.messages)
        self.ranking = [agent for agent, _ in self.per_agent.most_common()]
        self.checked = self.count_words()

    def day_of(self, message):
        return (time_of(message.at).date() - self.first_day).days

    def count_words(self):
        """The messages that a person probably typed in full, as (message, own text, words)."""
        checked = []

        for message in self.messages:
            text = own_words(without_pasted(message.text))
            if length(message.text) <= 2000 and re.search(WORD, text):
                words = re.findall(rf"{WORD}(?:'{WORD})*", spaced(text))
                checked.append((message, text, len(words)))

        return checked

    def numbers(self):
        first, last = self.messages[0].at, self.messages[-1].at
        months = [self.month(number) for number in range(1, 13)]

        return {
            "year": self.year,
            "length": self.length,
            "today": self.today,
            "since": first,
            "until": last,
            "first": first,
            "prompts": len(self.messages),
            "chats": len({(m.agent, m.chat) for m in self.messages if m.chat}),
            "words": sum(words for _, _, words in self.checked),
            "days": [self.per_day[day] for day in range(self.length)],
            "main": [self.main_agent(day) for day in range(self.length)],
            "active": len(self.per_day),
            "streak": self.streak(),
            "gap": self.gap(),
            "busiest": self.busiest(),
            "hours": self.count_by(lambda at: at.hour, 24),
            "weekdays": self.count_by(lambda at: at.weekday(), 7),
            "late": self.late(),
            "agents": [{"agent": a, "prompts": self.per_agent[a]} for a in self.ranking],
            "months": months,
            "eras": eras(months),
            "said": self.said(),
            "folders": self.folders(),
            "flattery": self.flattery(),
        }

    def main_agent(self, day):
        if not self.per_day[day]:
            return -1

        agents = Counter(m.agent for m in self.messages if self.day_of(m) == day)

        return min(map(self.ranking.index, agents), key=lambda i: (-agents[self.ranking[i]], i))

    def streak(self):
        return longest(runs(self.per_day))

    def gap(self):
        days = runs(self.per_day)
        return longest([(a[1] + 1, b[0] - 1) for a, b in zip(days, days[1:])])

    def busiest(self):
        most = max(self.per_day.values())
        return {"day": min(d for d in self.per_day if self.per_day[d] == most), "prompts": most}

    def count_by(self, part_of, size):
        parts = Counter(part_of(time_of(message.at)) for message in self.messages)
        return [parts[part] for part in range(size)]

    def late(self):
        """Messages before five in the morning, and the first one of the latest minute."""

        def clock(message):
            at = time_of(message.at)
            return at.hour, at.minute

        late = [message for message in self.messages if clock(message) < (5, 0)]
        latest = max(map(clock, late), default=None)
        moments = [message.at for message in late if clock(message) == latest]

        return {"prompts": len(late), "latest": min(moments, default=None)}

    def month(self, number):
        messages = [m for m in self.messages if time_of(m.at).month == number]
        checked = [(t, n) for m, t, n in self.checked if time_of(m.at).month == number]

        return {
            "prompts": len(messages),
            "agents": dict(Counter(message.agent for message in messages)),
            "median": statistics.median(words for _, words in checked) if checked else 0,
            "checked": len(checked),
            "nice": sum(has("nice", text) for text, _ in checked),
            "swear": sum(has("swear", text) for text, _ in checked),
        }

    def said(self):
        texts = [text for _, text, _ in self.checked]
        words = [plain(text) for text in texts]
        short = Counter(plain(text) for m, text, _ in self.checked if length(m.text) <= 40)

        return {
            "checked": len(texts),
            "nice": sum(has("nice", text) for text in texts),
            "swear": sum(has("swear", text) for text in texts),
            "questions": sum(bool(re.search(r"[?？]\s*$", text)) for text in texts),
            "goAheads": sum(text in GO_AHEADS for text in words),
            "corrections": sum(map(is_correction, words)),
            "repeated": [times for _, times in short.most_common(5) if times > 1],
        }

    def folders(self):
        days = defaultdict(list)

        for message in self.messages:
            if message.folder:
                days[project_of(message.folder)].append(self.day_of(message))

        largest = sorted(days.values(), key=lambda v: -len(v))

        used_later = {
            project_of(m.folder)
            for m in self.everything
            if m.folder and m.at <= self.now and time_of(m.at).year > self.year
        }

        left = [
            folder
            for folder, v in days.items()
            if folder not in used_later and len(v) >= 15 and self.today - max(v) >= 60
        ]

        top = [[len(v), len(set(v)), min(v), max(v)] for v in largest[:5]]

        return [len(days), sum(map(len, largest)), top, min(5, len(left))]

    def flattery(self):
        ends = {
            at: text
            for (agent, at), text in self.ends.items()
            if at <= self.now and time_of(at).year == self.year
        }

        count = sum(bool(re.search(AGREES, text, re.I)) for text in ends.values())

        return {"count": count, "since": min(ends)} if count else None


def runs(days):
    groups = itertools.groupby(enumerate(sorted(days)), lambda pair: pair[1] - pair[0])
    groups = [[day for _, day in group] for _, group in groups]
    return [(group[0], group[-1]) for group in groups]


def longest(stretches):
    """The first one, if two have the same length."""
    if not stretches:
        return None

    first, last = max(stretches, key=lambda days: (days[1] - days[0], -days[0]))

    return {"days": last - first + 1, "from": first, "to": last}


def eras(months):
    """The months in a row with the same main agent. A month needs ten messages."""

    leaders = [
        (number, *max(month["agents"].items(), key=lambda item: item[1]))
        for number, month in enumerate(months)
        if month["prompts"] >= 10
    ]

    result = []

    for agent, group in itertools.groupby(leaders, key=lambda leader: leader[1]):
        group = list(group)
        prompts = sum(count for _, _, count in group)
        era = {"agent": agent, "from": group[0][0], "to": group[-1][0], "prompts": prompts}

        result.append(era)

    return result


def is_correction(words):
    starts = any(words == start or words.startswith(start + " ") for start in CORRECTIONS)
    return starts and not re.match(FRIENDLY_NO, words)


def project_of(folder):
    return re.sub(r"/\.claude/worktrees/.*$", "", folder).rstrip("/")


def what_the_app_says(year, now):
    command = ["node", "check/dump-year.ts", str(now), str(year)]
    output = subprocess.run(command, check=True, capture_output=True, text=True).stdout
    app = json.loads(output)

    app["said"]["repeated"] = [value["count"] for value in app["said"]["repeated"]]

    return app


def main():
    year = int(sys.argv[1]) if len(sys.argv) > 1 else datetime.datetime.now().year
    now = int(sys.argv[2]) if len(sys.argv) > 2 else int(time.time() * 1000)
    check, app = Year(year, now), what_the_app_says(year, now)
    bad = 0

    for name, value in check.numbers().items():
        is_same = app.get(name) == value
        bad += not is_same

        details = "" if is_same else (app.get(name), value)
        print(f"{name:9} {'same' if is_same else 'DIFFERENT'}", details)

    print(len(check.messages), "messages")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
