"""The label of a person, with the limits from docs/how-it-counts.md as exact fractions."""

from fractions import Fraction


def label(facts):
    messages = facts["messages"]
    if messages < 20 or facts["replies"] < 5:
        return "Just met"

    typical = middle(facts["lengths"])
    late = sum(facts["hours"][:5])
    repeated = max(facts["short"].values(), default=0)
    repeated = repeated if repeated > 1 else 0

    habits = [
        ("Sweet talker", facts["nice"], Fraction(facts["nice"] * 100, messages * 6)),
        ("Hot-headed", facts["swear"], Fraction(facts["swear"] * 100, messages)),
        ("Mixed signals", facts["confused"], Fraction(facts["confused"] * 100, messages)),
        ("Night owl", late, Fraction(late * 100, messages * 15)),
        ("Broken record", repeated, Fraction(repeated * 100, messages * 6)),
        ("Ghost", facts["questions"], Fraction(facts["questions"] * 10, max(1, facts["finished"]))),
        ("Control freak", facts["fights"], Fraction(facts["fights"] * 2, facts["chats"] * 3)),
        ("Dry texter", 3, Fraction(8, typical) if typical else 0),
        ("Oversharer", 3, Fraction(typical, 20)),
    ]

    reached = [(name, times) for name, cases, times in habits if cases >= 3 and times >= 1]

    # Of two that are the same, `max` takes the first one.
    return max(reached, key=lambda habit: habit[1])[0] if reached else "Low drama"


def middle(values):
    return sorted(values)[len(values) // 2] if values else 0
