"""Draws the font and the logo of Left on README. Every shape is our own, so they have the MIT license of this project.

uv run --with fonttools --with brotli fonts/build.py
"""

from math import atan, ceil, hypot
from pathlib import Path
from string import ascii_uppercase

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.TupleVariation import TupleVariation

HERE = Path(__file__).parent


# Readme Squish: heavy capitals. The width axis squeezes a letter and keeps its height.
R, r = 185, 55


def shapes(k):
    """Each letter: its width, and its outlines. A point is (x, y) or (x, y, corner radius). `k` is the width."""

    s = 62 + 108 * k
    W = lambda base: base * k

    o = lambda w: [
        [(0, 0, R), (0, 700, R), (w, 700, R), (w, 0, R)],
        [(s, 150, r), (s, 550, r), (w - s, 550, r), (w - s, 150, r)],
    ]

    six = lambda w: [
        [
            (0, 0, R),
            (0, 700, R),
            (w, 700, R),
            (w, 495),
            (w - s, 495),
            (w - s, 560, 40),
            (s, 560, 40),
            (s, 432),
            (w, 432, R),
            (w, 0, R),
        ],
        [(s, 140, r), (s, 295, r), (w - s, 295, r), (w - s, 140, r)],
    ]

    turn = lambda w, all: [[(w - p[0], 700 - p[1], *p[2:]) for p in c] for c in all]

    # The letters with diagonals need more room when they are narrow.
    room = 1 + 0.5 * max(0, 1 - k)
    w, n, m, wide = W(530), W(500), W(790) * room, W(900) * room
    thin = s if k >= 1 else s * (0.72 + 0.28 * k)
    dot = lambda x, y: [(x, y, 34), (x, y + 165, 34), (x + s, y + 165, 34), (x + s, y, 34)]
    tick = lambda x, y: [(x + s * 0.1, y), (x, y + 270), (x + s * 0.85, y + 270), (x + s * 0.75, y)]
    p = s * 1.6

    paren = [
        (p * 0.5, 790),
        (0, 560, 150),
        (0, 130, 150),
        (p * 0.5, -100),
        (p, -100),
        (s * 0.95, 160, 120),
        (s * 0.95, 530, 120),
        (p, 790),
    ]

    # fmt: off
    return {
        'A': (w, [[(0, 0), (0, 700, R), (w, 700, R), (w, 0), (w - s, 0), (w - s, 185), (s, 185), (s, 0)], [(s, 330), (s, 550, r), (w - s, 550, r), (w - s, 330)]]),
        'B': (w, [[(0, 0), (0, 700), (w - 20, 700, 160), (w - 20, 385, 100), (w - 65, 358), (w, 330, 100), (w, 0, 170)], [(s, 428), (s, 560), (w - 20 - s, 560, r), (w - 20 - s, 428, r)], [(s, 140), (s, 290), (w - s, 290, r), (w - s, 140, r)]]),
        'C': (w, [[(0, 0, R), (0, 700, R), (w, 700, R), (w, 440), (w - s, 440), (w - s, 550, r), (s, 550, r), (s, 150, r), (w - s, 150, r), (w - s, 260), (w, 260), (w, 0, R)]]),
        'D': (w, [[(0, 0), (0, 700), (w, 700, R), (w, 0, R)], [(s, 150), (s, 550), (w - s, 550, r), (w - s, 150, r)]]),
        'E': (n * .94, [[(0, 0), (0, 700), (n * .94, 700), (n * .94, 552), (s, 552), (s, 426), (n * .88, 426), (n * .88, 280), (s, 280), (s, 148), (n * .94, 148), (n * .94, 0)]]),
        'F': (n * .92, [[(0, 0), (0, 700), (n * .92, 700), (n * .92, 552), (s, 552), (s, 408), (n * .86, 408), (n * .86, 260), (s, 260), (s, 0)]]),
        'G': (w, [[(0, 0, R), (0, 700, R), (w, 700, R), (w, 475), (w - s, 475), (w - s, 550, r), (s, 550, r), (s, 150, r), (w - s, 150, r), (w - s, 262), (w * .52, 262), (w * .52, 395), (w, 395), (w, 0, R)]]),
        'H': (w, [[(0, 0), (0, 700), (s, 700), (s, 428), (w - s, 428), (w - s, 700), (w, 700), (w, 0), (w - s, 0), (w - s, 278), (s, 278), (s, 0)]]),
        'I': (s, [[(0, 0), (0, 700), (s, 700), (s, 0)]]),
        'J': (n, [[(0, 0, R), (0, 260), (s, 260), (s, 150, r), (n - s, 150, r), (n - s, 700), (n, 700), (n, 0, R)]]),
        'K': ((w * room), [[(0, 0), (0, 700), (thin, 700), (thin, 440), ((w * room) - thin * 1.15, 700), ((w * room) + 5, 700), ((w * room) * .5 + thin * .52, 368), ((w * room) + 18, 0), ((w * room) - thin * 1.1, 0), (thin, 285), (thin, 0)]]),
        'L': (n * .9, [[(0, 0), (0, 700), (s, 700), (s, 150), (n * .9, 150), (n * .9, 0)]]),
        'M': (m, [[(0, 0), (0, 700), (thin * 1.2, 700), (m / 2, 350), (m - thin * 1.2, 700), (m, 700), (m, 0), (m - thin, 0), (m - thin, 400), (m / 2 + thin * .36, 120), (m / 2 - thin * .36, 120), (thin, 400), (thin, 0)]]),
        'N': ((w * room) * 1.05, [[(0, 0), (0, 700), (thin * 1.1, 700), ((w * room) * 1.05 - thin, 300), ((w * room) * 1.05 - thin, 700), ((w * room) * 1.05, 700), ((w * room) * 1.05, 0), ((w * room) * 1.05 - thin * 1.1, 0), (thin, 400), (thin, 0)]]),
        'O': (w, o(w)),
        'P': (w, [[(0, 0), (0, 700), (w, 700, R), (w, 225, 170), (s, 225), (s, 0)], [(s, 370), (s, 555), (w - s, 555, r), (w - s, 370, r)]]),
        'Q': (w, o(w) + [[(w * .5, 215), (w * .5 + s, 215), (w + 40, -70), (w + 40 - s * 1.1, -70)]]),
        'R': (w, [[(0, 0), (0, 700), (w, 700, R), (w, 250, 160), (s, 250), (s, 0)], [(s, 388), (s, 555), (w - s, 555, r), (w - s, 388, r)], [(w * .4, 300), (w * .4 + s * 1.1, 300), (w + 14, 0), (w + 14 - s * 1.12, 0)]]),
        'S': (w, [[(0, 0, R), (0, 225), (s, 225), (s, 142, r), (w - s, 142, r), (w - s, 280, r), (0, 280, R), (0, 700, R), (w, 700, R), (w, 480), (w - s, 480), (w - s, 558, r), (s, 558, r), (s, 424, r), (w, 424, R), (w, 0, R)]]),
        'T': (n, [[(n / 2 - s / 2, 0), (n / 2 - s / 2, 550), (0, 550), (0, 700), (n, 700), (n, 550), (n / 2 + s / 2, 550), (n / 2 + s / 2, 0)]]),
        'U': (w, [[(0, 0, R), (0, 700), (s, 700), (s, 150, r), (w - s, 150, r), (w - s, 700), (w, 700), (w, 0, R)]]),
        'V': (w * 1.04, [[(w * .52 - s * .62, 0), (0, 700), (s * 1.08, 700), (w * .52, 235), (w * 1.04 - s * 1.08, 700), (w * 1.04, 700), (w * .52 + s * .62, 0)]]),
        'W': (wide, [[(wide * .16, 0), (0, 700), (thin, 700), (wide * .27, 270), (wide * .42, 640), (wide * .58, 640), (wide * .73, 270), (wide - thin, 700), (wide, 700), (wide * .84, 0), (wide * .62, 0), (wide * .5, 330), (wide * .38, 0)]]),
        'X': ((w * room) * 1.05, [[(0, 0), ((w * room) * .525 - thin * .62, 355), (8, 700), (thin * 1.18, 700), ((w * room) * .525, 490), ((w * room) * 1.05 - thin * 1.18, 700), ((w * room) * 1.05 - 8, 700), ((w * room) * .525 + thin * .62, 355), ((w * room) * 1.05, 0), ((w * room) * 1.05 - thin * 1.18, 0), ((w * room) * .525, 222), (thin * 1.18, 0)]]),
        'Y': (w * 1.04, [[(w * .52 - s / 2, 0), (w * .52 - s / 2, 255), (0, 700), (s * 1.12, 700), (w * .52, 420), (w * 1.04 - s * 1.12, 700), (w * 1.04, 700), (w * .52 + s / 2, 255), (w * .52 + s / 2, 0)]]),
        'Z': (n, [[(0, 0), (0, 145), (n - s * 1.3, 550), (0, 550), (0, 700), (n, 700), (n, 555), (s * 1.3, 150), (n, 150), (n, 0)]]),
        'zero': (w, o(w)),
        'one': (s * 1.75, [[(s * .75, 0), (s * .75, 505), (0, 445), (0, 605), (s * .75, 700), (s * 1.75, 700), (s * 1.75, 0)]]),
        'two': (n, [[(0, 0), (0, 150), (n - s, 395, 50), (n - s, 555, r), (s, 555, r), (s, 465), (0, 465), (0, 700, R), (n, 700, R), (n, 325, 130), (s * 1.6, 148), (n, 148), (n, 0)]]),
        'three': (n, [[(0, 0, R), (0, 220), (s, 220), (s, 142, r), (n - s, 142, r), (n - s, 285, r), (n * .33, 285), (n * .33, 422), (n - s, 422, r), (n - s, 558, r), (s, 558, r), (s, 480), (0, 480), (0, 700, R), (n, 700, R), (n, 388, 100), (n - 55, 354), (n, 320, 100), (n, 0, R)]]),
        'four': (w, [[(w - s - 45, 0), (w - s - 45, 130), (0, 130), (0, 285), (w - s * 1.75, 700), (w - 45, 700), (w - 45, 275), (w, 275), (w, 130), (w - 45, 130), (w - 45, 0)], [(s * .92, 275), (w - s - 45, 275), (w - s - 45, 540)]]),
        'five': (n, [[(0, 0, R), (0, 215), (s, 215), (s, 142, r), (n - s, 142, r), (n - s, 305, r), (0, 305), (0, 700), (n * .97, 700), (n * .97, 552), (s, 552), (s, 448), (n, 448, R), (n, 0, R)]]),
        'six': (w, six(w)),
        'seven': (n, [[(n * .16, 0), (n - s * 1.12, 550), (0, 550), (0, 700), (n, 700), (n, 560), (n * .16 + s * 1.12, 0)]]),
        'eight': (w, [[(0, 0, R), (0, 325, 90), (48, 356), (12, 388, 90), (12, 700, R), (w - 12, 700, R), (w - 12, 388, 90), (w - 48, 356), (w, 325, 90), (w, 0, R)], [(s, 138, r), (s, 288, r), (w - s, 288, r), (w - s, 138, r)], [(s + 8, 424, r), (s + 8, 562, r), (w - s - 8, 562, r), (w - s - 8, 424, r)]]),
        'nine': (w, turn(w, six(w))),
        'percent': (W(820), [*[[(x, y, 90), (x, y + 330, 90), (x + W(330), y + 330, 90), (x + W(330), y, 90)] for x, y in ((0, 370), (W(490), 0))],
                             *[[(x + s * .72, y + 95, 30), (x + s * .72, y + 235, 30), (x + W(330) - s * .72, y + 235, 30), (x + W(330) - s * .72, y + 95, 30)] for x, y in ((0, 370), (W(490), 0))],
                             [(W(190), 0), (W(630) - s * .72, 700), (W(630), 700), (W(190) + s * .72, 0)]]),
        'period': (s, [dot(0, 0)]),
        'comma': (s, [[(0, 0, 34), (0, 165, 34), (s, 165, 34), (s, 0, 60), (s * .55, -130), (s * .1, -130), (s * .35, 0)]]),
        'colon': (s, [dot(0, 0), dot(0, 330)]),
        'exclam': (s, [dot(0, 0), [(s * .1, 225), (0, 700), (s, 700), (s * .9, 225)]]),
        'question': (n, [[(n / 2 - s / 2, 215), (n / 2 - s / 2, 330, 40), (n - s, 420, 50), (n - s, 555, r), (s, 555, r), (s, 465), (0, 465), (0, 700, R), (n, 700, R), (n, 335, 130), (n / 2 + s / 2, 262), (n / 2 + s / 2, 215)], dot(n / 2 - s / 2, 0)]),
        'quotesingle': (s * .85, [tick(0, 430)]),
        'quotedbl': (s * 1.9, [tick(0, 430), tick(s * 1.05, 430)]),
        'hyphen': (W(330), [[(0, 275), (0, 425), (W(330), 425), (W(330), 275)]]),
        'plus': (n, [[(0, 275), (0, 425), (n / 2 - s / 2, 425), (n / 2 - s / 2, 600), (n / 2 + s / 2, 600), (n / 2 + s / 2, 425), (n, 425), (n, 275), (n / 2 + s / 2, 275), (n / 2 + s / 2, 100), (n / 2 - s / 2, 100), (n / 2 - s / 2, 275)]]),
        'slash': (n * .8, [[(0, -40), (n * .8 - s, 740), (n * .8, 740), (s, -40)]]),
        'parenleft': (p, [paren]),
        'parenright': (p, [[(p - q[0], *q[1:]) for q in paren]]),
        'ellipsis': (s * 3.5, [dot(0, 0), dot(s * 1.25, 0), dot(s * 2.5, 0)]),
        'dollar': (w, [[(0, 0, R), (0, 225), (s, 225), (s, 142, r), (w - s, 142, r), (w - s, 280, r), (0, 280, R), (0, 700, R), (w, 700, R), (w, 480), (w - s, 480), (w - s, 558, r), (s, 558, r), (s, 424, r), (w, 424, R), (w, 0, R)], *[[(w / 2 - s * .36, y), (w / 2 - s * .36, y + 90), (w / 2 + s * .36, y + 90), (w / 2 + s * .36, y)] for y in (-85, 695)]]),
        'space': (W(150), []),
    }
    # fmt: on


# The empty space at both sides of a letter.
SIDE = 30

# Which outlines of a letter are holes.
FIRST_IS_SOLID = {"A", "B", "D", "O", "P", "zero", "four", "six", "eight", "nine"}
HOLES = {"Q": {1}, "R": {1}, "percent": {2, 3}}


def is_hole(name, index):
    return index > 0 if name in FIRST_IS_SOLID else index in HOLES.get(name, ())


def outline(contour, hole):
    """The points of an outline, as (x, y, is on the line). A rounded corner becomes three points."""

    points = []
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(contour, contour[1:] + contour[:1]))

    if (area > 0) != hole:
        contour = contour[::-1]

    for i, point in enumerate(contour):
        x, y = point[:2]

        if len(point) == 2:
            points.append((x, y, 1))
            continue

        before, after = contour[i - 1], contour[(i + 1) % len(contour)]
        points += [toward(before, point), (x, y, 0), toward(after, point)]

    return points


def toward(neighbour, corner):
    """Where the curve of a corner starts: at most half the way to the next corner."""

    x, y, radius = corner
    dx, dy = neighbour[0] - x, neighbour[1] - y
    length = hypot(dx, dy)
    part = min(radius, length / 2) / length

    return x + dx * part, y + dy * part, 1


def from_line(contour):
    first = next(i for i, (_, _, on) in enumerate(contour) if on)
    return contour[first:] + contour[:first]


def draw_letters(k):
    letters = {".notdef": (300, [[(30, 0, 1), (30, 700, 1), (270, 700, 1), (270, 0, 1)]])}

    for name, (width, contours) in shapes(k).items():
        outlines = [outline(contour, is_hole(name, i)) for i, contour in enumerate(contours)]
        letters[name] = (
            round(width + 2 * SIDE),
            [from_line([(round(x + SIDE), round(y), on) for x, y, on in o]) for o in outlines],
        )

    return letters


# The letters of the font that are not A to Z, and the characters that they draw.
CHARACTERS = {
    "percent": "%",
    "dollar": "$",
    "period": ".",
    "comma": ",",
    "colon": ":",
    "exclam": "!",
    "question": "?",
    "quotesingle": "'’‘",
    "quotedbl": '"“”',
    "hyphen": "-–",
    "plus": "+",
    "slash": "/",
    "parenleft": "(",
    "parenright": ")",
    "ellipsis": "…",
    "space": " \u00a0",
}

DIGITS = "zero one two three four five six seven eight nine".split()


def character_map():
    names = {ord(char): name for name, chars in CHARACTERS.items() for char in chars}
    names |= {ord(str(digit)): name for digit, name in enumerate(DIGITS)}

    for letter in ascii_uppercase:
        names[ord(letter)] = names[ord(letter.lower())] = letter

    return names


def draw_glyph(contours):
    pen = TTGlyphPen(None)

    for contour in contours:
        start = contour[0][:2]
        pen.moveTo(start)

        corner = None

        for x, y, on in contour[1:]:
            if not on:
                corner = (x, y)
            elif corner:
                pen.qCurveTo(corner, (x, y))
                corner = None
            else:
                pen.lineTo((x, y))

        if corner:
            pen.qCurveTo(corner, start)

        pen.closePath()

    return pen.glyph(dropImpliedOnCurves=False)


def variation(base, other, peak):
    """How far each point of a letter moves between the normal width and another width."""

    base_points, other_points = (
        [point[:2] for contour in contours for point in contour] for _, contours in (base, other)
    )

    deltas = [(x - a, y - b) for (x, y), (a, b) in zip(other_points, base_points)]

    # The font format also has four points for the space around a letter. Only the right one moves.
    deltas += [(0, 0), (other[0] - base[0], 0), (0, 0), (0, 0)]

    return TupleVariation({"wdth": (min(peak, 0), peak, max(peak, 0))}, deltas)


def build_font():
    narrow, normal, wide = (draw_letters(k) for k in (0.45, 1, 1.6))
    glyphs = {name: draw_glyph(contours) for name, (_, contours) in normal.items()}
    fb = FontBuilder(1000, isTTF=True)

    fb.setupGlyphOrder(list(normal))
    fb.setupCharacterMap(character_map())

    # This also finds where each letter starts, and the metrics need it.
    fb.setupGlyf(glyphs)

    metrics = {
        name: (width, glyphs[name].xMin if contours else 0)
        for name, (width, contours) in normal.items()
    }

    fb.setupHorizontalMetrics(metrics)

    fb.setupNameTable(
        {
            "copyright": "Copyright (c) 2026 the Left on README authors",
            "familyName": "Readme Squish",
            "styleName": "Regular",
            "licenseDescription": "MIT License",
        }
    )

    fb.setupFvar([("wdth", 45, 100, 160, "Width")], [])

    # Without this table, Safari takes the font for an old Apple format.
    # It counts widths from 0 to 1 there, so every letter gets the smallest width.
    fb.setupStat(
        [{"tag": "wdth", "name": "Width", "values": [{"value": 100, "name": "Normal", "flags": 2}]}]
    )

    fb.setupGvar(
        {
            name: [
                variation(normal[name], narrow[name], -1),
                variation(normal[name], wide[name], 1),
            ]
            for name in normal
        }
    )

    fb.setupHorizontalHeader(ascent=860, descent=-200)

    fb.setupOS2(
        sTypoAscender=860,
        sTypoDescender=-200,
        usWinAscent=860,
        usWinDescent=200,
        sCapHeight=700,
        sxHeight=500,
    )

    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(HERE / "readme-squish.woff2")


LOGO = "LEFT ON READ(ME)"
LOGO_WIDTH = 4000


def build_logo():
    """The name through a fisheye lens: large in the middle, small and bent at the edges."""

    contours, width = set_logo()
    lines = [[through_lens(x, y, width / 2) for x, y in flatten(c)] for c in contours]
    left, right = (find(x for line in lines for x, _ in line) for find in (min, max))
    bottom, top = (find(y for line in lines for _, y in line) for find in (min, max))
    zoom = LOGO_WIDTH / (right - left)

    path = "".join(
        svg_path([(round((x - left) * zoom), round((top - y) * zoom)) for x, y in line])
        for line in lines
    )

    (HERE.parent / "web/drawing/logo-path.ts").write_text(
        "// Made by fonts/build.py.\n"
        f"export const WIDTH = {LOGO_WIDTH}\n"
        f"export const HEIGHT = {round((top - bottom) * zoom)}\n"
        f"export const PATH = '{path}'\n"
    )


def set_logo():
    letters, names = draw_letters(1), character_map()
    contours, left = [], 0

    for char in LOGO:
        width, outlines = letters[names[ord(char)]]

        # The lens straightens this one, so it starts with a deeper bend.
        bend = (lambda y: 150 * ((y - 345) / 445) ** 2) if char == "(" else lambda y: 0

        contours += [[(x + left + bend(y), y, on) for x, y, on in o] for o in outlines]
        left += {"D": width, "(": width + 60, " ": width - 70}.get(char, width - 22)

    return contours, left


def flatten(contour):
    """An outline as many short straight lines, because a lens bends straight lines too."""

    line, start = [], contour[0]
    points = iter(contour[1:] + contour[:1])

    for point in points:
        if point[2]:
            end = point
            steps = ceil(hypot(end[0] - start[0], end[1] - start[1]) / 40)

            line += [
                tuple(start[k] + (end[k] - start[k]) * step / steps for k in (0, 1))
                for step in range(steps)
            ]
        else:
            corner, end = point, next(points)
            line += [curve_point(start, corner, end, step / 8) for step in range(8)]

        start = end

    return line


def curve_point(start, corner, end, t):
    return tuple(
        (1 - t) ** 2 * start[k] + 2 * t * (1 - t) * corner[k] + t * t * end[k] for k in (0, 1)
    )


def through_lens(x, y, half):
    u, v = (x - half) / half, (y - 350) / half
    distance = hypot(u, v * 2.1) or 1e-9
    pull = atan(distance) / atan(1) / distance

    return u * pull, v * pull * (1.2 - 0.3 * u * u)


def svg_path(points):
    x, y = points[0]
    steps = [(b[0] - a[0], b[1] - a[1]) for a, b in zip(points, points[1:]) if a != b]
    lines = "".join(f"l{dx} {dy}" for dx, dy in steps).replace(" -", "-")

    return f"M{x} {y}{lines}z"


if __name__ == "__main__":
    build_font()
    build_logo()
