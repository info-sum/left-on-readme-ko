"""Second calculation of the bill, written from docs/how-it-counts.md and not from src/.

Usage: python3 check/bill.py NOW_MS private/bill.json
The app follows every agent through time. This program asks for each moment how many had started.
"""

import json
import re
import sys
from bisect import bisect_right
from collections import Counter, defaultdict
from datetime import datetime, timezone

from prices import price_of, without_date
from usage import all_chats

YEAR = 365 * 86_400_000
LONGEST_STEP = 5 * 60_000
LONG_PROMPT = 200_000


def bill_of(chats, now):
    def is_recent(at):
        return now - YEAR < at <= now

    roots = Roots(chats)
    chats = [chat for chat in chats if any(is_recent(at) for at, _ in chat.steps)]
    costs = defaultdict(Counter)
    seen = set()

    for chat in chats:
        for answer in chat.answers:
            name = unique_name(chat, answer.key)
            if is_recent(answer.at) and name not in seen:
                seen.add(name)

                for group in groups_of(chat, answer, roots):
                    add_cost(costs[group], answer)

    calls = {}

    for chat in chats:
        for key, server in chat.calls.items():
            calls.setdefault(unique_name(chat, key), server)

    servers = Counter(server for server in calls.values() if server)
    idle = Counter(name for chat in chats if chat.kind == "main" for name in chat.connected)

    for name in servers:
        idle.pop(name, None)

    subagents = {}

    for chat in chats:
        if chat.kind == "subagent":
            subagents.setdefault((chat.agent, chat.key), chat)

    crews = Counter(roots.name_of(chat) for chat in subagents.values())

    return {
        **{name: rounded(cost) for name, cost in costs.items()},
        "tools": len(calls),
        "servers": dict(servers),
        "idle": dict(idle),
        "subagents": len(subagents),
        "chats with subagents": len(crews),
        "most in one chat": max(crews.values(), default=0),
        **together(chats, is_recent),
    }


def unique_name(chat, key):
    """A copied chat has the same ids. An id such as "call_0" can also be in another chat."""
    is_unique = re.search(r"[A-Za-z0-9]{12}", str(key))
    return chat.agent, key, None if is_unique else chat.key


class Roots:
    """Finds the chat that a subagent works for. A subagent can start another one."""

    def __init__(self, chats):
        self.chats = {(chat.agent, chat.key): chat for chat in chats}

    def name_of(self, chat):
        agent, key, parent = chat.agent, chat.key, chat.parent
        passed = {key}

        while parent and parent not in passed:
            passed.add(parent)

            key = parent
            above = self.chats.get((agent, parent))
            parent = above and above.parent

        return agent, key

    def folder_of(self, chat):
        root = self.chats.get(self.name_of(chat)) if chat.parent else chat
        path = (root and root.folder) or chat.folder or ""
        parts = [part for part in path.replace("\\", "/").split("/") if part]

        return parts[-1] if parts else "No folder recorded"


def groups_of(chat, answer, roots):
    """The parts of the bill that this answer belongs to."""

    month = datetime.fromtimestamp(answer.at / 1000, timezone.utc).strftime("%Y-%m")

    yield "total"
    yield "model", without_date(answer.model) or "Model not recorded"
    yield "project", roots.folder_of(chat)
    yield "month", month

    if chat.kind == "subagent":
        yield "spent by subagents"
    if answer.prompt > LONG_PROMPT:
        yield "long"


def add_cost(cost, answer):
    dollars = price_of(answer)

    cost["tokens"] += answer.tokens
    cost["cached"] += answer.read

    if dollars is not None:
        cost["priced"] += answer.tokens - answer.unpriced
        cost["usd"] += dollars


def rounded(cost):
    """Two programs add numbers in another order, so the last digits of a sum can differ."""
    names = ("tokens", "cached", "priced")
    return {**{name: cost[name] for name in names}, "usd": round(cost["usd"], 6)}


def together(chats, is_recent):
    """Agents that work at the same time, and how long they work."""

    spans = set()

    for chat in chats:
        if chat.kind == "helper":
            continue

        steps = sorted(set(chat.steps))

        for (start, is_done), (end, _) in zip(steps, steps[1:]):
            is_work = not is_done and 0 < end - start <= LONGEST_STEP

            if is_work and is_recent(start) and is_recent(end):
                spans.add((chat.agent, chat.origin, start, end))

    starts = sorted(start for *_, start, _ in spans)
    ends = sorted(end for *_, end in spans)

    def working(at):
        return bisect_right(starts, at) - bisect_right(ends, at)

    moments = sorted({*starts, *ends})

    return {
        "at the same time": max(map(working, starts), default=0),
        "work": sum(ends) - sum(starts),
        "clock": sum(b - a for a, b in zip(moments, moments[1:]) if working(a)),
    }


def from_app(bill):
    """The bill of the app, with the names that this program uses."""

    crew = bill["crew"]
    lists = {"model": bill["models"], "project": bill["projects"], "month": bill["months"]}
    costs = {(kind, cost["name"]): cost for kind, rows in lists.items() for cost in rows}

    costs |= {"total": bill["total"], "long": bill["long"], "spent by subagents": bill["subagents"]}

    return {
        **{name: rounded(cost) for name, cost in costs.items() if cost["tokens"]},
        "tools": bill["tools"],
        "servers": {row["name"]: row["count"] for row in bill["servers"]},
        "idle": {row["name"]: row["count"] for row in bill["idle"]},
        "subagents": crew["subagents"],
        "chats with subagents": crew["chats"],
        "most in one chat": crew["mostInChat"],
        "at the same time": crew["peak"],
        "work": crew["workMs"],
        "clock": crew["clockMs"],
    }


def compare(name, app, own):
    different = [key for key in {**app, **own} if app.get(key) != own.get(key)]
    total = own["total"]

    print(f"{name:7} {len(own)} values compared, {len(different)} different.", end=" ")
    print(f"{total['tokens']:,} tokens, ${total['usd']:,.2f}, {own['tools']:,} tool requests")

    for key in different[:8]:
        print("   ", key, "app", app.get(key), "check", own.get(key))

    return len(different)


def main():
    now = int(sys.argv[1])

    with open(sys.argv[2], encoding="utf-8") as file:
        bills = json.load(file)

    chats, bad = all_chats(), 0

    for agent in ("claude", "codex"):
        own_chats = [chat for chat in chats if chat.agent == agent]

        if agent in bills["agents"]:
            bill = from_app(bills["agents"][agent])
            bad += compare(agent, bill, bill_of(own_chats, now))
        elif any(chat.answers for chat in own_chats):
            sys.exit(f"The app has no bill for {agent}.")

    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
