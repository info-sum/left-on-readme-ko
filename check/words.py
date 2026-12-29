"""How this program reads words. The rules are in docs/how-it-counts.md."""

import re

WORDS = {
    "nice": "please|pls|plz|thanks|thank you|thx|ty",
    "swear": (
        "wtf|ffs|(?:mother)?fuck(?:er|ing)|fuck(?:s|in|ed)?|(?:bull)?shit|shitty|crap|bastard"
        "|asshole|dumbass|(?:god)?damn|stupid|idiot(?:ic)?"
    ),
    "confused": (
        r"i (?:still |really )?don'?t understand|i do not understand|i don'?t really understand"
        r"|i didn'?t understand|i don'?t (?:get it|follow)|i'?m confused|what do you mean"
    ),
}

# A question at the start of a sentence in the last paragraph.
START_OF_SENTENCE = r"(?:^|\n|[.!?:;,\u2013\u2014-][\s*_]{1,5})[\s*_>\d.)-]{0,12}"

ASKING = (
    r"(?:do you want|want me|would you (?:like|prefer|rather)|should (?:i|we)\b|shall (?:i|we)\b"
    r"|can you|could you|which (?:one|option|approach|of)|how would you like|what would you like"
    r"|which [A-Za-z0-9_ ]{1,40} (?:would|do|should) (?:you|i|we)\b"
    r"|ready (?:to|for me))"
)

# The dot in "phase 6.5" or "a.ts" is not the end of the sentence.
REST_OF_SENTENCE = r"(?:[^.!?\n]|\.(?=[A-Za-z0-9_/]))*\?"
QUESTION = rf"{START_OF_SENTENCE}{ASKING}{REST_OF_SENTENCE}"
CHOICE = r"\s*(?:[-*\u2022]|\(?(?:[0-9]{1,2}|[a-z])[.)])\s+\S"
ADVICE = r"[\s*_]*(?:my recommendation|i(?:'d| would)? recommend|recommended|note)\b"

WORD = r"[^\W_]+"
CODE_BLOCK = r"```.*?(```|\Z)"


def has(name, text):
    """A word that is not a part of an address, a file, or a name in code."""
    for match in re.finditer(rf"(?<![^\W_])(?:{WORDS[name]})(?![^\W_])", text, re.I):
        before, after = text[: match.start()][-2:], text[match.end() :][:2]
        is_part = re.fullmatch(r"[^\W_][./@_-]", before) or re.fullmatch(r"[./@_-][^\W_]", after)
        if not is_part:
            return True

    return False


def asks(text):
    """The answer ends with a question mark or choices, or its last paragraph has a question."""

    if is_open(text):
        return True

    without_code = re.sub(CODE_BLOCK, " ", text, flags=re.S).strip()
    last_paragraph = re.split(r"\n\s*\n", without_code)[-1]

    return bool(re.search(QUESTION, last_paragraph, re.I)) or has_choices(without_code)


def is_open(text):
    return bool(re.search(r"[?？]$", re.sub(r"[\s*_`\"')\]]+$", "", text.strip())))


def has_choices(text):
    """The end is a question and two or more choices, and maybe one line of advice."""

    lines = [line for line in text.split("\n") if line.strip()]

    if lines and re.match(ADVICE, lines[-1], re.I):
        lines.pop()

    choices = 0

    while lines and re.match(CHOICE, lines[-1], re.I):
        lines.pop()
        choices += 1

    return choices > 1 and bool(lines) and is_open(lines[-1])


def own_words(text):
    """What the person wrote, without code and quotes from others."""
    text = re.sub(CODE_BLOCK, " ", text, flags=re.S)
    text = re.sub(r"^\s*>.*$", " ", text, flags=re.M)
    return text.replace("\u2019", "'").replace("\u2018", "'")


def plain(text):
    return " ".join(re.findall(WORD, text.lower()))


def spaced(text):
    """Chinese and Japanese: two characters are one word."""
    characters = r"[\u3005\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]+"
    return re.sub(characters, lambda match: " x" * -(-len(match[0]) // 2) + " ", text)


def length(text):
    """The length as JavaScript counts it."""
    return len(text.encode("utf-16-le")) // 2
