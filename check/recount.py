"""Second calculation of every number, written from the design and not from src/.

Usage: python3 check/recount.py NOW_MS private/dump.json
The app walks through events with a state machine. This program does the opposite:
it takes each human message and searches backwards and forwards in the log.
"""

import json
import re
import statistics
import sys
from collections import Counter

from activity import Activity, activity_from
from labels import label
from readers import READERS, all_sessions
from readers.shared import (
    COMPACTED,
    END,
    HUMAN,
    PERSON,
    QUEUED,
    REFUSED,
    START,
    STOP,
    STOPPED,
    WAKE_UP,
    WORK,
)
from typed_messages import chat_and_folder
from words import WORDS, asks, has, length, own_words, plain, spaced

DAY = 86_400_000
QUESTION_FORMS = {"AskUserQuestion", "ask_user", "ask_user_question"}
PLAN_FORMS = {"ExitPlanMode", "exit_plan_mode"}

# One line can hold more than one thing. This is their order.
ORDER = [REFUSED, STOPPED]
ORDER_OF_OPENCODE = [WORK, REFUSED, END, STOP, STOPPED]

# What the app and this program both measure. Each has values by "file:line".
MEASURES = [
    "yours",
    "agents",
    "runs",
    "leftOnRead",
    *WORDS,
    "stopped",
    "refused",
    "plan",
    "forgot",
    "walkedOut",
]


class AgentCount:
    def __init__(self):
        self.chats = set()
        self.finished = set()
        self.messages = 0
        self.hours = [0] * 24
        self.lengths = []
        self.short = Counter()


class Recount:
    def __init__(self, now):
        self.now = now
        self.measures = {name: {} for name in MEASURES}
        self.agents = {}
        self.skills = {agent: set() for agent in READERS}
        self.commands = {agent: set() for agent in READERS}
        self.owner = {}

        # A copy of a chat has the same moments and messages, and they count once.
        self.seen = set()

        # The last answers that ask something, and the answers that got a reply.
        self.questions = {}
        self.answered = set()
        self.stops = {}
        self.returned = set()
        self.chat_of_file = {}
        self.activity = Activity(now)
        self.forked = set()

    def run(self):
        for agent, path in all_sessions():
            session = READERS[agent](path)
            self.skills[agent] |= session.skills
            self.commands[agent] |= session.commands
            self.chat_of_file[str(path)] = session.chat

            if any(row.tag in PERSON for row in session.rows):
                self.add(agent, path, session)

        self.find_open_ends()

    def is_new(self, *key):
        is_new = key not in self.seen
        self.seen.add(key)
        return is_new

    def add(self, agent, path, session):
        self.owner[str(path)] = agent

        count = self.agents.setdefault(agent, AgentCount())
        first = next(row for row in session.rows if row.tag in PERSON)
        chat = session.origin or session.chat or (first.when, first.text[:200])

        count.chats.add(chat)

        folder = chat_and_folder(agent, path)[1]
        self.activity.add(agent, chat, folder, session)

        if session.origin:
            self.forked.add(session.origin)
        if any(row.tag == END for row in session.rows):
            count.finished.add(chat)

        self.add_fights(agent, path, session)

        for place, row in enumerate(session.rows):
            if row.tag in PERSON:
                ref, key = f"{path}:{row.line}", (agent, row.when, row.text[:200])
                self.add_reply(ref, key, row, session.rows[:place])

                if row.tag == HUMAN:
                    self.add_answer(path, key, row, session.rows[place + 1 :])
                if self.is_new("text", key):
                    self.add_text(count, ref, row)

        self.add_question(agent, path, session.rows)

    def add_fights(self, agent, path, session):
        story = story_of(agent, session)

        for place, (when, line, tag, info) in enumerate(story):
            ref = f"{path}:{line}"

            if tag == COMPACTED and self.is_new(COMPACTED, agent, when):
                self.measures["forgot"][ref] = int(info)
            elif tag == REFUSED and info[0] not in QUESTION_FORMS:
                # An agent can ask for many tools at once. One no to all of them counts once.
                is_new_message = self.is_new(REFUSED, info[1])

                if self.is_new(REFUSED, agent, when) and is_new_message:
                    was_running = len(info) > 2 and info[2]
                    kind = "stopped" if was_running else "refused"
                    kind = "plan" if info[0] in PLAN_FORMS else kind

                    self.measures[kind][ref] = 0

                    if kind == "stopped":
                        self.activity.add_stop(agent, when)
            elif tag == STOPPED:
                self.add_stop(agent, when, ref, story[:place], story[place + 1 :])

    def add_stop(self, agent, when, ref, before, after):
        """A stop directly after a refusal is the same fight."""

        tags = [event.tag for event in before if event.tag != COMPACTED]

        if self.is_new(STOPPED, agent, when) and tags[-1:] != [REFUSED]:
            self.measures["stopped"][ref] = 0
            self.activity.add_stop(agent, when)

        self.stops.setdefault((agent, when), ref)

        if any(event.tag != COMPACTED for event in after):
            self.returned.add((agent, when))

    def add_reply(self, ref, key, row, earlier):
        """How long the person let the agent wait.

        A turn that started after the end, and has no work yet, does not hide the end.
        """

        before = next((r for r in reversed(earlier) if r.tag not in (WAKE_UP, START)), None)
        if not before or before.tag != END:
            return

        agent = key[0]
        self.answered.add((agent, before.when, before.text[-200:]))

        waited = row.when - before.when

        if row.tag == HUMAN and waited >= 1000 and self.is_new("reply", key):
            self.measures["yours"][ref] = waited

    def add_answer(self, path, key, row, later):
        """How long the agent took to start, and to finish."""

        turn = turn_of(later)
        first = next((r for r in turn if r.tag == WORK), None)

        if first and first.when >= row.when and self.is_new("answer", key):
            self.measures["agents"][f"{path}:{first.line}"] = first.when - row.when

        last = next((r for r in reversed(turn) if r.tag in (END, WORK)), None)

        if last and last.tag == END and self.is_new("run", key):
            self.measures["runs"][f"{path}:{last.line}"] = last.when - row.when

    def add_text(self, count, ref, row):
        text, is_command = row.text, row.text.startswith("/")

        count.messages += 1
        count.hours[(row.when // 3_600_000) % 24] += 1

        # A longer message is probably pasted.
        if length(text) <= 2000:
            own = own_words(text)
            words = len(plain(spaced(own)).split())

            if words and not is_command:
                count.lengths.append(words)

            for name in WORDS:
                if has(name, own):
                    self.measures[name][ref] = 0

        if length(text) <= 40 and not is_command:
            short = plain(re.sub(r"\[Image #\d+\]", "", text))

            if short:
                count.short[short] += 1

    def add_question(self, agent, path, rows):
        last = [row for row in rows if row.tag != WAKE_UP][-1]
        if last.tag == END and asks(last.text):
            key = (agent, last.when, last.text[-200:])
            self.questions.setdefault(key, f"{path}:{last.line}")

    def find_open_ends(self):
        """Questions that got no answer, and stops after which nobody came back, for a whole day."""
        for name, ends, closed in (
            ("leftOnRead", self.questions, self.answered),
            ("walkedOut", self.stops, self.returned),
        ):
            for key, ref in ends.items():
                goes_on = self.chat_of_file[file_of(ref)] in self.forked

                if key not in closed and not goes_on and self.now - key[1] >= DAY:
                    self.measures[name][ref] = 0

    def totals(self):
        counts = self.agents.values()
        short = sum((count.short for count in counts), Counter())

        return {
            "messages": sum(count.messages for count in counts),
            "hours": [sum(count.hours[hour] for count in counts) for hour in range(24)],
            "lengths": sorted(words for count in counts for words in count.lengths),
            "skills": {agent: sorted(names) for agent, names in self.skills.items()},
            "repeated": {text: times for text, times in short.items() if times > 1},
        }

    def reviews(self):
        return {agent: self.review(agent, count) for agent, count in self.agents.items()}

    def review(self, agent, count):
        own = {
            name: {ref: value for ref, value in refs.items() if self.owner[file_of(ref)] == agent}
            for name, refs in self.measures.items()
        }

        size = {name: len(refs) for name, refs in own.items()}
        words = {name: size[name] for name in WORDS}
        worst = most_in_one_chat(own["stopped"], own["refused"])

        facts = {
            **words,
            "messages": count.messages,
            "replies": size["yours"],
            "chats": len(count.chats),
            "finished": len(count.finished),
            "hours": count.hours,
            "lengths": count.lengths,
            "short": count.short,
            "questions": size["leftOnRead"],
            "fights": size["stopped"] + size["refused"],
        }

        return {
            "conversations": len(count.chats),
            "messages": count.messages,
            "hours": count.hours,
            "counts": words,
            "repeated": [times for _, times in count.short.most_common(5) if times > 1],
            "you": typical(own["yours"]),
            "agent": typical(own["agents"]),
            "silence": max(own["yours"].values(), default=None),
            "stopped": size["stopped"],
            "refused": size["refused"],
            "plans": size["plan"],
            "worst": worst if worst >= 2 else None,
            "forgot": size["forgot"],
            "most": most_in_one_chat(own["forgot"]),
            "questions": size["leftOnRead"],
            "walked": size["walkedOut"],
            "label": label(facts),
        }


def file_of(ref):
    return ref.rsplit(":", 1)[0]


def story_of(agent, session):
    """What happened, in order. A stop by the person is also a row, and it counts once."""

    lines = {moment.line for moment in session.moments if moment.tag == STOPPED}
    rows = [row for row in session.rows if row.tag != WAKE_UP]
    rows = [row for row in rows if not (row.tag == STOP and row.line in lines)]
    is_by_time = agent == "opencode"
    order = ORDER_OF_OPENCODE if is_by_time else ORDER

    def place(event):
        rank = order.index(event.tag) if event.tag in order else -1
        return (event.when if is_by_time else 0, event.line, rank)

    return sorted(rows + session.moments, key=place)


def turn_of(later):
    """The turn lasts until the next typed message or a stop. After an end, anything new ends it."""
    turn, has_ended = [], False

    for row in later:
        is_new_turn = has_ended and row.tag in (WAKE_UP, QUEUED, START)
        if row.tag in (HUMAN, STOP) or is_new_turn:
            break

        has_ended = row.tag == END or (has_ended and row.tag != WORK)

        turn.append(row)

    return turn


def typical(times):
    return statistics.median(times.values()) if len(times) >= 5 else None


def most_in_one_chat(*groups):
    files = Counter(file_of(ref) for refs in groups for ref in refs)
    return max(files.values(), default=0)


def differences(mine, theirs):
    keys = mine.keys() | theirs.keys()
    return [(k, theirs.get(k), mine.get(k)) for k in keys if mine.get(k) != theirs.get(k)]


def compare(recount, app):
    bad = 0

    for name, mine in recount.measures.items():
        theirs = dict(app[name])
        differ = differences(mine, theirs)

        bad += len(differ)
        print(f"{name:11} app {len(theirs):6} check {len(mine):6} different {len(differ)}")

        for ref, app_value, own_value in differ[:4]:
            print("   ", ref.split("/")[-1], "app", app_value, "check", own_value)

    for name, mine in recount.totals().items():
        theirs = dict(app[name]) if name == "repeated" else app[name]
        bad += mine != theirs

        shown = mine if name == "messages" else ""
        print(f"{name:11} {'same' if mine == theirs else 'DIFFERENT'}", shown)

        if mine != theirs and isinstance(mine, dict):
            print("   ", differences(mine, theirs)[:5])

    mine, theirs = recount.reviews(), app["reviews"]

    for agent in sorted(mine.keys() | theirs.keys()):
        own = mine.get(agent, {})
        differ = differences(own, theirs.get(agent, {}))

        bad += len(differ)

        result = "review DIFFERENT" if differ else "review same"
        print(f"{agent:11} {result}, {own.get('label')}", differ)

    bad += compare_activity(recount, app)
    print("files", app["files"])

    return bad


def compare_activity(recount, app):
    bad = 0

    for name, mine in recount.activity.summaries().items():
        differ = differences(mine, activity_from(app["activity"], name))
        bad += len(differ)
        print(f"{name:11} activity {'DIFFERENT' if differ else 'same'}", differ[:3])

    for agent, theirs in app["setup"].items():
        if theirs:
            installed = recount.activity.installed[agent]
            unused = installed - recount.skills[agent] - recount.commands[agent]
            app_unused = len(theirs["notSeen"]) + theirs["recent"]
            is_same = (len(installed), len(unused)) == (theirs["installed"], app_unused)

            is_same &= set(theirs["notSeen"]) <= unused
            bad += not is_same
            print(f"{agent:11} {len(installed)} skills, {'same' if is_same else 'DIFFERENT'}")

    return bad


def main():
    now, dump = int(sys.argv[1]), sys.argv[2]
    recount = Recount(now)

    recount.run()

    with open(dump) as file:
        bad = compare(recount, json.load(file))
    if not recount.agents:
        sys.exit("No messages found, so nothing was compared.")

    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
