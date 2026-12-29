"""API prices, copied from the price pages of Anthropic and OpenAI on 29 December 2026."""

import re
from collections import namedtuple

Rate = namedtuple("Rate", "input read output long_from", defaults=[None])

# USD for a million tokens. From `long_from` tokens in the prompt, OpenAI asks more.
RATES = {
    "claude-fable-5-2": Rate(8, 0.20, 40),
    "claude-fable-5-1": Rate(10, 0.25, 50),
    "claude-fable-5": Rate(10, 1, 50),
    "claude-mythos-5-2": Rate(8, 0.20, 40),
    "claude-mythos-5-1": Rate(10, 0.25, 50),
    "claude-mythos-5": Rate(10, 1, 50),
    "claude-opus-5-6": Rate(4, 0.20, 20),
    "claude-opus-5-5": Rate(4, 0.20, 20),
    "claude-opus-5": Rate(5, 0.50, 25),
    "claude-opus-4-8": Rate(5, 0.50, 25),
    "claude-opus-4-7": Rate(5, 0.50, 25),
    "claude-opus-4-6": Rate(5, 0.50, 25),
    "claude-opus-4-5": Rate(5, 0.50, 25),
    "claude-sonnet-5-6": Rate(2, 0.10, 10),
    "claude-sonnet-5-5": Rate(2, 0.10, 10),
    "claude-sonnet-5": Rate(2, 0.20, 10),
    "claude-sonnet-4-6": Rate(3, 0.30, 15),
    "claude-sonnet-4-5": Rate(3, 0.30, 15),
    "claude-haiku-4-5": Rate(1, 0.10, 5),
    "gpt-6.3-astra": Rate(8, 0.40, 40, 272_000),
    "gpt-6.2-astra": Rate(8, 0.40, 40, 272_000),
    "gpt-6.2-sol": Rate(2, 0.10, 10, 272_000),
    "gpt-6.1-sol": Rate(2, 0.10, 10, 272_000),
    "gpt-6.1-terra": Rate(1, 0.05, 5, 272_000),
    "gpt-6-astra": Rate(10, 1, 50, 272_000),
    "gpt-6-sol": Rate(2, 0.20, 10, 272_000),
    "gpt-6-luna": Rate(0.10, 0.01, 0.50, 272_000),
    "gpt-5.6-sol": Rate(5, 0.50, 30, 272_000),
    "gpt-5.6-terra": Rate(2, 0.20, 12, 272_000),
    "gpt-5.6-luna": Rate(0.20, 0.02, 1.20, 272_000),
    "gpt-5.5": Rate(5, 0.50, 30, 272_000),
    "gpt-5.4": Rate(2.50, 0.25, 15, 272_000),
    "gpt-5.4-mini": Rate(0.75, 0.075, 4.50),
    "gpt-5.4-nano": Rate(0.20, 0.02, 1.25),
    "gpt-5.3-codex": Rate(1.75, 0.175, 14),
    "gpt-5.2-codex": Rate(1.75, 0.175, 14),
    "gpt-5.2": Rate(1.75, 0.175, 14),
    "gpt-5.1": Rate(1.25, 0.125, 10),
}

HAIKU = "claude-haiku-5-5"
HAIKU_SHORT = Rate(0.10, 0.01, 0.50)
HAIKU_LONG = Rate(0.50, 0.05, 2.50)

# Fast mode has a price for these models of Anthropic only.
NOT_FAST = {"gpt-5.4-nano", "gpt-5.3-codex", "gpt-5.2-codex"}
FAST_CLAUDE = {
    "claude-fable-5-2",
    "claude-mythos-5-2",
    "claude-opus-5-6",
    "claude-opus-5-5",
    "claude-opus-5",
}


def price_of(answer):
    """USD for one answer, or None when a price page does not have the model or the speed."""

    model = without_date(answer.model)
    prompt = answer.fresh + answer.five + answer.hour + answer.read + answer.unpriced
    rate = RATES.get(model)

    if model == HAIKU:
        rate = HAIKU_LONG if prompt > 100_000 else HAIKU_SHORT

    if rate is None:
        return None

    is_long = rate.long_from is not None and prompt > rate.long_from
    speed = speed_price(model, answer.speed, is_long)
    if speed is None:
        return None

    input_price = rate.input * (2 if is_long else 1)
    read_price = rate.read * (2 if is_long else 1)
    output_price = rate.output * (1.5 if is_long else 1)

    dollars = answer.fresh * input_price

    dollars += answer.five * input_price * 1.25
    dollars += answer.hour * input_price * 2
    dollars += answer.read * read_price
    dollars += answer.out * output_price

    return dollars * speed * (1.1 if answer.is_us else 1) / 1_000_000


def speed_price(model, speed, is_long):
    """How many times the standard price an answer costs. See openai.com/api-fast-mode."""

    if speed in (None, "standard", "default"):
        return 1
    if model.startswith("claude-"):
        return 2 if speed == "fast" and model in FAST_CLAUDE else None
    if speed == "flex":
        return 0.5
    if speed not in ("priority", "fast") or model in NOT_FAST:
        return None
    if model in ("gpt-5.4", "gpt-5.5") and is_long:
        return None

    return 2.5 if model == "gpt-5.5" else 2


def without_date(model):
    return re.sub(r"-\d{8}$", "", model or "")
