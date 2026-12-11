"""Exact Python copies of the trading games' seeded daily generators.

The games decide every number in Daily Challenge mode from a seed. The server runs the same generators here, only
to list the day's events (ids and what they are about), so Claude can write the words for them. Nothing here decides
anything the player sees: the game always runs its own copy, and if an id doesn't match (say a player's private pager
tip changed a market), the game uses its own built-in text.

Every function mirrors JavaScript bit for bit: FNV-1a string hashing (hashStr) and mulberry32 (mulb) on 32-bit
integers, then only comparisons and +, -, *, / on doubles, which IEEE 754 makes identical in both languages. No exp,
log or trig. tests/test_parity.py runs the games' own JavaScript in Node and checks the lists are identical.
"""
import json
import math
import os

M32 = 0xFFFFFFFF
DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
_data = {}


def data(game):
    if game not in _data:
        with open(os.path.join(DATA, game + ".json"), encoding="utf-8") as f:
            _data[game] = json.load(f)
    return _data[game]


def hash_str(s):
    """JavaScript: h = 2166136261; h ^= charCodeAt(i); h = Math.imul(h, 16777619); return h >>> 0."""
    h = 2166136261
    for ch in s:
        h ^= ord(ch)
        h = (h * 16777619) & M32
    return h


def _imul(a, b):
    return (a * b) & M32


def mulb(seed):
    """mulberry32, as `mulb` in the games. Returns a function giving floats in [0, 1)."""
    st = [seed & M32]

    def nxt():
        a = (st[0] + 0x6D2B79F5) & M32
        st[0] = a
        t = _imul(a ^ (a >> 15), 1 | a)
        t = ((t + _imul(t ^ (t >> 7), 61 | t)) & M32) ^ t
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return nxt


def floor_mul(r, n):
    return int(math.floor(r * n))


# ------------------------------------------------------------------------------------------------ Drug Wars
def dopewars_events(date):
    """Drug Wars' Daily Deal (seed 'daily-YYYY-MM-DD'): the price spike or crash for each day 2-30 and district, as
    `genPrices` makes it when no pager tip is due there. Returns [{id, day, loc, district, g, drug, up}]."""
    D = data("dopewars")
    goods, dist, hot = D["goods"], D["dist"], set(D["hot"])
    seed = "daily-" + date
    out = []
    for day in range(2, 31):
        for loc, d in enumerate(dist):
            pr = mulb(hash_str("%s:%d:%d" % (seed, day, loc)))
            present = [g for g in goods if pr() < 0.78]
            if len(present) < 6:
                continue                     # the game re-sorts with a random comparator here: can't be copied
            ids = {g["id"] for g in present}
            for g in goods:
                if g["id"] in ids:
                    pr()                     # its price
            if not pr() < 0.4:
                continue
            g = present[floor_mul(pr(), len(present))]
            up = pr() < (0.7 if g["id"] in hot else 0.3)
            out.append({"id": "%d-%d" % (day, loc), "day": day, "loc": loc, "district": d["name"],
                        "g": g["id"], "drug": g["name"], "up": up})
    return out


# ------------------------------------------------------------------------------------------------ Bulls, Bears
def bullsbears_era(date):
    D = data("bullsbears")
    return D["order"][hash_str("bbbi:" + date) % len(D["order"])]


def bullsbears_script(date):
    """The Daily Challenge news script (`dailyScript` in the game): which trading tick (day 0-59, tick 0-25) has a news
    item, of which kind, about which company. Directions that depend on the market mood are decided by the game at
    run time from the stored draws, so Claude writes both a good and a bad version of those."""
    D = data("bullsbears")
    era_id = bullsbears_era(date)
    E = D["eras"][era_id]
    seed = "bbbi-" + date
    n, ntip = len(E["companies"]), len(E["tipSources"])
    warn_left = E["nWarn"]
    out = []
    for d in range(D["days"]):
        for k in range(D["ticks"]):
            r = mulb(hash_str("%s:n:%d:%d" % (seed, d, k)))
            if r() > 0.21:
                continue
            w, x, a, b, u, v, m, z = (r() for _ in range(8))
            ev = {"id": "%d-%d" % (d, k), "d": d, "k": k, "s": floor_mul(a, n),
                  "u": u, "v": v, "m": m, "src": floor_mul(z, ntip)}
            ev["o"] = (ev["s"] + 1 + floor_mul(b, n - 1)) % n
            if E["warnDays"][0] <= d <= E["warnDays"][1] and warn_left > 0 and w < 0.14:
                ev["kind"] = "warn"
                ev["wi"] = E["nWarn"] - warn_left
                warn_left -= 1
            else:
                ev["kind"] = "co" if x < 0.36 else "rum" if x < 0.56 else "tip" if x < 0.71 else "mac" if x < 0.80 \
                    else "fluff"
            out.append(ev)
    return era_id, out


# ------------------------------------------------------------------------------------------------ Tat to Riches
def tattoriches_fads(date):
    """The Daily Challenge fad calendar (`addFad`/`schedNext` at the start and in each `morning()`, reseeded from
    'tat-YYYY-MM-DD:fads:<day>'). Returns [{id, day, cat, name, hot, kind: 'start'|'over', until}] for days 1-30.
    A celebrity or TV event in a player's own game can add an extra fad; after that their calendar may differ, and
    their game simply uses its built-in headlines."""
    D = data("tattoriches")
    cats = [c["id"] for c in D["cats"]]
    names = {c["id"]: c["name"] for c in D["cats"]}
    seed = "tat-" + date
    fads, nxt, out = [], None, []
    rf = [None]

    def R():
        return rf[0]()

    def rnd(a, b):
        return a + R() * (b - a)

    def ri(a, b):
        return int(math.floor(rnd(a, b + 1)))

    def pick(arr):
        return arr[floor_mul(R(), len(arr))]

    def add_fad(day, hot, cat=None, ln=None):
        used = [f["cat"] for f in fads]
        if cat is None:
            cat = pick([c for c in cats if c not in used])
        fads[:] = [f for f in fads if f["cat"] != cat]
        rnd(1.6, 2.3) if hot else rnd(.45, .7)                  # the price multiplier
        until = day + (ln if ln else ri(5, 8))
        fads.append({"cat": cat, "hot": hot, "until": until})
        out.append({"id": "f%d-%s-%s" % (day, cat, "hot" if hot else "cold"), "day": day, "cat": cat,
                    "name": names[cat], "hot": hot, "kind": "start", "until": until})
        return cat

    def sched_next(day):
        used = [f["cat"] for f in fads]
        cat = pick([c for c in cats if c not in used])
        hot = R() < .72
        return {"cat": cat, "hot": hot, "start": day + ri(3, 5)}

    rf[0] = mulb(hash_str(seed + ":fads:0"))
    add_fad(1, True, None, ri(5, 7))
    add_fad(1, False, None, ri(4, 6))
    nxt = sched_next(1)
    for day in range(1, D["days"] + 1):
        rf[0] = mulb(hash_str("%s:fads:%d" % (seed, day)))
        for f in [f for f in fads if f["until"] < day]:
            out.append({"id": "o%d-%s" % (day, f["cat"]), "day": day, "cat": f["cat"], "name": names[f["cat"]],
                        "hot": f["hot"], "kind": "over", "until": day})
        fads[:] = [f for f in fads if f["until"] >= day]
        if nxt and day >= nxt["start"]:
            add_fad(day, nxt["hot"], nxt["cat"])
            nxt = sched_next(day)
        if not any(f["hot"] for f in fads):
            add_fad(day, True)
    return out
