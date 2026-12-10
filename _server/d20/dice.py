"""Dice. The game's only source of randomness: the DM never rolls, and neither does the browser."""
import random
import re

_sys = random.SystemRandom()

DICE_RE = re.compile(r"^\s*(?:(\d*)d(\d+))?\s*([+-]\s*\d+)?\s*$")
TERM_RE = re.compile(r"([+-]?)\s*(\d*d\d+|\d+)")


class Rng:
    """A dice source. Seeded in tests so results are repeatable; the real game uses the system's secure random."""

    def __init__(self, seed=None):
        self.r = random.Random(seed) if seed is not None else _sys

    def die(self, sides):
        return self.r.randint(1, sides)

    def choice(self, seq):
        return self.r.choice(seq)

    def shuffle(self, seq):
        self.r.shuffle(seq)

    def random(self):
        return self.r.random()


RNG = Rng()


def valid(expr):
    """True if expr is a dice expression like '2d6+3', '1d8', '4', '1d4+1d6+2' (at most 40 dice, d100 max)."""
    if not isinstance(expr, str) or len(expr) > 40:
        return False
    s = expr.replace(" ", "")
    if not s or not re.fullmatch(r"[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*", s):
        return False
    n = 0
    for sign, t in TERM_RE.findall(s):
        if "d" in t:
            c, sides = t.split("d")
            c = int(c or 1)
            if int(sides) not in (2, 3, 4, 6, 8, 10, 12, 20, 100) or c > 40:
                return False
            n += c
    return n <= 40


def roll(expr, rng=None, crit=False, gwf=False, twice=False, bonus_dice=None):
    """Roll a dice expression. Returns {'total', 'dice': [{'d': sides, 'v': value}], 'mod', 'expr'}.

    crit: double the number of dice (not the modifier).   gwf: Great Weapon Fighting, 1s and 2s count as 3.
    twice: Savage Attacker, roll the weapon dice twice and keep the higher set.
    """
    rng = rng or RNG
    s = str(expr).replace(" ", "")
    if not valid(s):
        raise ValueError("bad dice: %r" % expr)

    def once():
        dice, mod = [], 0
        for sign, t in TERM_RE.findall(s):
            k = -1 if sign == "-" else 1
            if "d" in t:
                c, sides = t.split("d")
                c = int(c or 1) * (2 if crit else 1)
                for _ in range(c):
                    v = rng.die(int(sides))
                    shown = v
                    if gwf and v < 3:
                        v = 3
                    dice.append({"d": int(sides), "v": shown, "n": v * k})
            else:
                mod += k * int(t)
        return dice, mod

    dice, mod = once()
    if twice:
        d2, _ = once()
        if sum(x["n"] for x in d2) > sum(x["n"] for x in dice):
            dice = d2
    total = sum(x["n"] for x in dice) + mod
    for x in dice:
        x.pop("n")
    return {"total": max(0, total) if not s.startswith("-") else total, "dice": dice, "mod": mod, "expr": s}


def d20(adv=0, rng=None, luck=False):
    """Roll a d20 test die. adv > 0 advantage, < 0 disadvantage. luck: Halfling Luck rerolls natural 1s once.

    Returns {'v': kept value, 'rolls': [all d20s rolled], 'lucky': bool}.
    """
    rng = rng or RNG

    def one():
        v = rng.die(20)
        lucky = False
        if luck and v == 1:
            v = rng.die(20)
            lucky = True
        return v, lucky
    a, la = one()
    if adv == 0:
        return {"v": a, "rolls": [a], "lucky": la, "adv": 0}
    b, lb = one()
    kept = max(a, b) if adv > 0 else min(a, b)
    return {"v": kept, "rolls": [a, b], "lucky": la or lb, "adv": 1 if adv > 0 else -1}


def avg(expr):
    """Average of a dice expression, rounded down (used for fixed monster damage and auto-resolve estimates)."""
    s = str(expr).replace(" ", "")
    tot = 0.0
    for sign, t in TERM_RE.findall(s):
        k = -1 if sign == "-" else 1
        if "d" in t:
            c, sides = t.split("d")
            tot += k * int(c or 1) * (int(sides) + 1) / 2
        else:
            tot += k * int(t)
    return int(tot)


def add_mod(expr, mod):
    """'1d8' + 3 -> '1d8+3'."""
    if not mod:
        return expr
    return "%s%+d" % (expr, mod)
