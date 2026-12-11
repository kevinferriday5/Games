"""Daily and weekly challenges across the arcade.

Code picks the games (seeded by date, a spread of sections, not the same games as the last two days) and sets every
target from the real high-score tables: "beat" = score at least the target (daily: about the middle of the table,
weekly: near the top), "pb" = set a new personal best, "top" = get into the top 5 (weekly). Claude only writes a
title and a cheeky blurb for each. A challenge is ticked off on the server when a qualifying score arrives during
the day (or week): see on_score(), called by scores_api.py for every score posted. No game code is involved, so it
counts the scores each game sends (most send at the end of every game; some only send new personal bests).
"""
import json
import random
import re

from .. import core, seeds, site
from ..core import Feature, register

EXCLUDE = {"d20"}          # server-side boards


def S(n):
    return {"type": "string", "maxLength": n}


def nice(x):
    """Round to 2 significant figures (whole numbers under 100 stay as they are)."""
    if x < 100:
        return max(1, int(round(x)))
    p = 10 ** (len(str(int(x))) - 2)
    return int(round(x / p) * p)


def candidates(ctx, min_scores=3):
    games = ctx.games()
    adult = site.adult()
    out = []
    for g in games.values():
        if not g["board"] or g["id"] in adult or g["id"] in EXCLUDE:
            continue
        rows = [r[0] for r in ctx.scores("SELECT score FROM scores WHERE game=? AND board=? AND score>0 ORDER BY score",
                                         (g["id"], g["board"]))]
        if len(rows) >= min_scores:
            out.append((g, rows))
    return out


def pct(rows, p):
    return rows[min(len(rows) - 1, int(p * (len(rows) - 1) + 0.5))]


def recent_games(ctx, name, dates):
    used = set()
    for d in dates:
        doc = ctx.doc(name, d)
        if doc and doc.get("facts"):
            used.update(c["game"] for c in doc["facts"].get("challenges", []))
    return used


def spread(rng, pool, n):
    """Pick n games, different sections first."""
    rng.shuffle(pool)
    picked, secs = [], set()
    for g, rows in pool:
        if len(picked) < n and g["section"] not in secs:
            picked.append((g, rows))
            secs.add(g["section"])
    for item in pool:
        if len(picked) < n and item not in picked:
            picked.append(item)
    return picked


def item(prefix, i, kind, g, target=None, n=None):
    c = {"cid": "%s%d" % (prefix, i + 1), "id": "c%d" % (i + 1), "kind": kind, "game": g["id"], "gameTitle": g["title"],
         "emoji": g["emoji"], "section": g["section"], "board": g["board"]}
    if kind == "beat":
        c["target"] = target
        c["targetText"] = site.fmt_score(g["id"], target)
        c["goal"] = "Score %s or more" % c["targetText"]
    elif kind == "pb":
        c["targetText"] = ""
        c["goal"] = "Set a new personal best"
    elif kind == "top":
        c["target"] = n
        c["targetText"] = "top %d" % n
        c["goal"] = "Get into the top %d of the high-score table" % n
    return c


class Challenges(Feature):
    name = "challenges"
    title = "Daily challenges"
    order = 20
    max_tokens = 1200
    period = "day"
    system = """You write the blurbs for KevArcade's challenges: short, punchy, game-show-host style dares that make
people want to have a go. Each item gets a title (a few words) and a blurb (one or two sentences) for the challenge
with the same id. Mention the game by name. The only number you may use is the challenge's own targetText, copied
exactly; don't restate the rules or the deadline (the page shows them)."""
    schema = {"type": "object", "properties": {
        "intro": S(140),
        "items": {"type": "array", "minItems": 1, "maxItems": 5, "items": {"type": "object", "properties": {
            "id": S(6), "title": S(48), "blurb": S(170)}, "required": ["id", "title", "blurb"]}}},
        "required": ["intro", "items"]}

    def pick(self, ctx):
        pool = candidates(ctx)
        if not pool:
            return []
        used = recent_games(ctx, self.name, [core.add_days(ctx.date, -1), core.add_days(ctx.date, -2)])
        used |= recent_games(ctx, "weekly", [core.week_start(ctx.date)])          # not this week's weekly games
        fresh = [x for x in pool if x[0]["id"] not in used] or pool
        rng = random.Random(seeds.hash_str("ch:" + ctx.date))
        picked = spread(rng, fresh, 3)
        out, prefix = [], "d:%s:c" % ctx.date
        for i, (g, rows) in enumerate(picked):
            if i == 0:
                out.append(item(prefix, i, "pb", g))
            else:
                out.append(item(prefix, i, "beat", g, nice(pct(rows, 0.5))))
        return out

    def facts(self, ctx):
        ch = self.pick(ctx)
        if not ch:
            return None
        a, b = core.window(ctx.date, 7 if self.period == "week" else 1)
        return {"period": self.period, "date": ctx.date, "starts": a, "ends": b, "challenges": ch}

    def prompt(self, facts):
        when = "this week" if facts["period"] == "week" else "today"
        return ("Write the intro line and one item per challenge for %s's challenges.\n\n%s" % (
            when, json.dumps([{k: c[k] for k in ("id", "kind", "gameTitle", "section", "goal", "targetText")}
                              for c in facts["challenges"]], ensure_ascii=False, indent=1)))

    def check(self, c, facts):
        errs = []
        want = {x["id"]: x for x in facts["challenges"]}
        got = [i.get("id") for i in c.get("items", [])]
        if sorted(got) != sorted(want):
            errs.append("items must be exactly one for each id: %s" % ", ".join(sorted(want)))
        for i in c.get("items", []):
            ch = want.get(i.get("id"))
            if not ch:
                continue
            allowed = {x.replace(",", "") for x in re.findall(r"\d[\d,.]*", ch["targetText"])}
            for n in re.findall(r"\d[\d,.]*\d|\d", i.get("title", "") + " " + i.get("blurb", "")):
                if n.replace(",", "").rstrip(".") not in allowed and len(n) > 1:
                    errs.append("%s: the number %s isn't the target; leave it out" % (ch["id"], n))
        if re.search(r"\d{2,}", c.get("intro", "")):
            errs.append("intro: no numbers please")
        return errs

    def fallback(self, facts):
        lines = {"pb": ("Beat yourself", "Set a new personal best on %s. Your only rival is you."),
                 "beat": ("Hit the mark", "Can you reach %s on %s? Go on, have a go."),
                 "top": ("Crack the top table", "Muscle your way into the top of the %s table.")}
        items = []
        for ch in facts["challenges"]:
            t, b = lines[ch["kind"]]
            b = b % ((ch["targetText"], ch["gameTitle"]) if ch["kind"] == "beat" else (ch["gameTitle"],))
            items.append({"id": ch["id"], "title": t, "blurb": b})
        return {"intro": "This week's tougher tests. Glory awaits." if facts["period"] == "week" else
                "Three dares for today. Tick them all off!", "items": items}

    def public(self, doc, ctx, uid=None):
        return combined(ctx.date, uid)


class Weekly(Challenges):
    name = "weekly"
    title = "Weekly challenges"
    period = "week"
    order = 19              # before the daily ones, which avoid its games

    def pick(self, ctx):
        pool = candidates(ctx, 4)
        if not pool:
            return []
        used = recent_games(ctx, self.name, [core.add_days(ctx.date, -7)])
        fresh = [x for x in pool if x[0]["id"] not in used] or pool
        rng = random.Random(seeds.hash_str("wk:" + ctx.date))
        picked = spread(rng, fresh, 2)
        out, prefix = [], "w:%s:c" % ctx.date
        for i, (g, rows) in enumerate(picked):
            if i == 1 and len(rows) >= 8:
                out.append(item(prefix, i, "top", g, n=5))
            else:
                out.append(item(prefix, i, "beat", g, nice(pct(rows, 0.85))))
        return out


register(Challenges())
register(Weekly())


# ------------------------------------------------------------------------------------------------ live part
_cache = {}


def _docs(date):
    out = []
    for name, d in (("challenges", date), ("weekly", core.week_start(date))):
        k = (name, d)
        if k not in _cache:
            _cache[k] = core.load_doc(name, d)
        if _cache[k]:
            out.append(_cache[k])
    return out


core.on_change(lambda doc: _cache.pop((doc["feature"], doc["date"]), None))


def on_score(game, board, uid, name, score, best, rank, ts):
    """Called for every score posted. Ticks off any challenge it completes."""
    for doc in _docs(core.uk_date(ts)):
        f = doc.get("facts") or {}
        if not (f.get("starts", 0) <= ts < f.get("ends", 0)):
            continue
        for c in f.get("challenges", []):
            if c["game"] != game or c["board"] != board:
                continue
            ok = (c["kind"] == "beat" and score >= c["target"]) or (c["kind"] == "pb" and best) or \
                 (c["kind"] == "top" and best and rank is not None and rank <= c["target"])
            if ok:
                core.run_sql("INSERT OR IGNORE INTO done VALUES (?,?,?,?,?)", (c["cid"], uid, name, score, ts))


def combined(date, uid=None):
    daily = core.load_doc("challenges", date)
    weekly = core.load_doc("weekly", core.week_start(date))
    mine = set()
    if uid:
        mine = {r[0] for r in core.q("SELECT cid FROM done WHERE uid=? AND (cid LIKE ? OR cid LIKE ?)",
                                     (uid, "d:%s:%%" % date, "w:%s:%%" % core.week_start(date)))}

    def items(doc):
        if not doc or doc.get("status") != "live" or not doc.get("content"):
            return [], "", 0
        words = {i["id"]: i for i in doc["content"].get("items", [])}
        out = []
        for c in doc["facts"]["challenges"]:
            w = words.get(c["id"], {})
            n = core.q("SELECT COUNT(*) FROM done WHERE cid=?", (c["cid"],))[0][0]
            out.append({"cid": c["cid"], "kind": c["kind"], "game": c["game"], "gameTitle": c["gameTitle"],
                        "emoji": c["emoji"], "goal": c["goal"], "targetText": c["targetText"],
                        "title": w.get("title", c["goal"]), "blurb": w.get("blurb", ""), "count": n,
                        "done": c["cid"] in mine})
        return out, doc["content"].get("intro", ""), doc["facts"]["ends"]

    d_items, d_intro, d_end = items(daily)
    w_items, w_intro, w_end = items(weekly)
    ws = core.week_start(date)
    a, b = core.window(ws, 7)
    out = {r[0] for r in core.q("SELECT uid FROM optout")}
    champs = {}
    for u, n in core.q("SELECT uid, name FROM done WHERE ts>=? AND ts<? ORDER BY ts", (a, b)):
        if u not in out:
            c = champs.setdefault(u, [n, 0])
            c[0], c[1] = n, c[1] + 1
    top = sorted(champs.values(), key=lambda x: -x[1])[:8]
    if not d_items and not w_items:
        return None
    return {"date": date, "daily": d_items, "dailyIntro": d_intro, "dayEnds": d_end, "weekly": w_items,
            "weeklyIntro": w_intro, "weekEnds": w_end, "champs": [{"name": n, "n": k} for n, k in top]}
