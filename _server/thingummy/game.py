"""A player's day: 20 questions, 3 guesses, kept on the server under their kg-uid (reloading can't reset it).

Score for a win: 1000 + 50 per question left unused + 200 if no wrong guesses. Boards: daily-YYYY-MM-DD and
streak (most days solved in a row; each player keeps their best). Scores are sent by the server, never the page.
"""
import time

from storyteller import claude as SC, ledger
from . import answer as A, catalogue as C, facts as F, guess as G, pack as P, pick, store

APP = "thingummy"
QUESTIONS, GUESSES = 20, 3
CLUE_AT = (6, 11, 16)               # questions used before each clue unlocks
CFG = {"submit_score": None}
SITE = "kevarcade.uk/thingummy"
TEA = {
    "player": "Hoot needs a cup of tea ☕ You've kept him very busy today! Answers he has already worked out still "
              "work, and you can still make your guesses.",
    "daily": "The quizmaster needs a cup of tea ☕ He's answered loads of questions today. Answers he has already "
             "worked out still work, and you can still guess. Full speed again tomorrow!",
    "off": "The quizmaster is on a tea break ☕ Answers he has already worked out still work, and you can still guess.",
    "busy": "The quizmaster needs a cup of tea ☕ (his brain's gone fuzzy for a moment). Try again in a minute!",
}


def model():
    return ledger.model(APP)


def player_calls_cap():
    return int(ledger.get_setting(APP + ".player_calls", 40))


def new_play(day):
    return {"day": day, "num": pick.number(day), "status": "playing", "qs": [], "guesses": [], "used": 0,
            "wrong": 0, "score": 0, "started": int(time.time() * 1000)}


def load(uid, day):
    return store.get_play(uid, day) or new_play(day)


def score_of(p):
    if p["status"] != "won":
        return 0
    return 1000 + 50 * (QUESTIONS - p["used"]) + (200 if p["wrong"] == 0 else 0)


def streak(uid, day):
    """Days solved in a row, ending on `day` (or the day before, if today isn't solved yet)."""
    won = store.won_days(uid, day)
    d = day if day in won else pick.shift(day, -1)
    n = 0
    while d in won:
        n += 1
        d = pick.shift(d, -1)
    return n


def share(p):
    sq = "".join(F.square(q["a"]) for q in p["qs"] if q.get("counted"))
    gs = "".join("🎯" if g["ok"] else "❌" for g in p["guesses"])
    head = "Thingummy #%d 🦉 " % p["num"]
    if p["status"] == "won":
        head += "Got it with %d question%s!" % (p["used"], "" if p["used"] == 1 else "s")
    elif p["status"] in ("lost", "gaveup"):
        head += "Stumped me today! (%d questions)" % p["used"]
    else:
        head += "%d questions so far" % p["used"]
    rows = [sq[i:i + 10] for i in range(0, len(sq), 10)] or ["(no questions!)"]
    return "\n".join([head] + rows + ([gs] if gs else []) + [SITE])


def public(uid, p, pk=None):
    """What the page may see. The object only once this player has finished."""
    day = p["day"]
    pk = pk or P.current(day)
    shown = sum(1 for n in CLUE_AT if p["used"] >= n or p["status"] != "playing")
    out = {"day": day, "num": p["num"], "status": p["status"], "used": p["used"],
           "left": QUESTIONS - p["used"], "guesses_left": GUESSES - len(p["guesses"]), "wrong": p["wrong"],
           "questions": [{"q": q["q"], "a": q["a"], "line": q["line"], "kind": q["kind"],
                          "counted": q.get("counted", False)} for q in p["qs"]],
           "guesses": [{"g": g["g"], "ok": g["ok"], "hint": g.get("hint", "")} for g in p["guesses"]],
           "clues": pk["clues"][:min(shown, len(CLUE_AT))], "next_clue": next((n for n in CLUE_AT if p["used"] < n), None),
           "score": p.get("score", 0), "streak": streak(uid, day), "rich": pk["source"] == "claude",
           "share": share(p), "max_q": QUESTIONS, "max_g": GUESSES}
    if p["status"] != "playing":
        it = C.BY_ID[pk["obj"]]
        out["answer"] = {"name": it["name"], "emoji": it["emoji"], "reveal": pk["reveal"]}
    return out


def _finish(uid, p, status):
    p["status"] = status
    p["score"] = score_of(p)
    p["ended"] = int(time.time() * 1000)
    store.save_play(uid, p["day"], p)
    submit(uid, p)


def submit(uid, p):
    """Put a win on the daily and streak boards (needs a name; sent again when the player picks one)."""
    fn = CFG["submit_score"]
    name = store.get_name(uid)
    if not fn or not name or p["status"] != "won":
        return
    fn(APP, "daily-" + p["day"], uid, name, p["score"], {"q": p["used"], "wrong": p["wrong"], "num": p["num"]})
    s = streak(uid, p["day"])
    if s:
        fn(APP, "streak", uid, name, s, {"last": p["day"]})


def set_name(uid, name, day):
    if name and name != store.get_name(uid):
        store.set_name(uid, name)
        p = store.get_play(uid, day)
        if p:
            submit(uid, p)


# ------------------------------------------------------------------ asking
def ask(uid, day, q, as_question=False):
    """Returns (result, state). result['kind']: answer | notyn | unsure | refused | guess? | repeat | tea | over."""
    p = load(uid, day)
    pk = P.current(day)
    it = C.BY_ID[pk["obj"]]
    q = " ".join(str(q).split())[:140]
    if p["status"] != "playing":
        return {"kind": "over", "line": "Today's game is over: come back tomorrow!"}, public(uid, p, pk)
    if p["used"] >= QUESTIONS:
        return {"kind": "over", "line": "That's all 20 questions! Time to make your guesses."}, public(uid, p, pk)
    if len(q) < 3 or not any(ch.isalpha() for ch in q):
        return {"kind": "refused", "line": "Ask me a question about the mystery thing!"}, public(uid, p, pk)
    if A.is_rude(q):
        return {"kind": "refused", "line": A.RUDE}, public(uid, p, pk)
    key = A.qkey(q)
    for old in p["qs"]:
        if old.get("key") == key and old.get("counted"):
            return {"kind": "repeat", "answer": old["a"], "line": "You asked that already: %s" % old["a"]}, \
                public(uid, p, pk)
    if not as_question:
        g = A.guess_in(q)
        if g:
            return {"kind": "guess?", "guess": g}, public(uid, p, pk)
    res = store.cached(day, pk["ver"], key)
    if res:
        res = dict(res, cached=True)
        if res["kind"] == "guess?" and as_question:
            res = None
    if not res:
        why = ledger.check(APP, [uid], A.EST_ANSWER)
        if not why and ledger.calls(day, APP, uid) >= player_calls_cap():
            why = "player"
        if why:
            return {"kind": "tea", "line": TEA.get(why if why in TEA else ("daily" if why == "site" else "off"))}, \
                public(uid, p, pk)
        data, err = A.ask(pk["sheet"], q, model(), uid)
        if not data:
            if err == "unavailable":
                return {"kind": "tea", "line": TEA["busy"]}, public(uid, p, pk)
            res = dict(kind="unsure", answer="", line=A.UNSURE, facts=[], combine="all", backed=False, note=err)
        else:
            res = A.judge(data, pk["sheet"], it)
        if res["kind"] == "guess?" and as_question:
            res = dict(kind="unsure", answer="", line=A.UNSURE, facts=[], combine="all", backed=False,
                       note="asked as a question but read as a guess")
        res["id"] = store.save_answer(day, pk["ver"], key, q, res["kind"], res.get("answer", ""), res["line"],
                                      res.get("facts", []) if res["kind"] != "guess?" else [{"guess": res["guess"]}],
                                      res.get("combine", "all"), res.get("backed", True), model(), res.get("note", ""))
    if res["kind"] == "guess?":
        gname = res.get("guess") or (res.get("facts") or [{}])[0].get("guess", "")
        return {"kind": "guess?", "guess": gname}, public(uid, p, pk)
    counted = res["kind"] == "answer"
    entry = {"q": q, "key": key, "a": res.get("answer", ""), "line": res["line"], "kind": res["kind"],
             "counted": counted, "ts": int(time.time() * 1000), "aid": res.get("id")}
    if res["kind"] in ("answer", "notyn", "unsure"):
        p["qs"].append(entry)
        if counted:
            p["used"] += 1
        store.save_play(uid, day, p)
    return {"kind": res["kind"], "answer": entry["a"], "line": entry["line"], "counted": counted,
            "cached": bool(res.get("cached"))}, public(uid, p, pk)


def make_guess(uid, day, g):
    p = load(uid, day)
    pk = P.current(day)
    it = C.BY_ID[pk["obj"]]
    g = " ".join(str(g).split())[:60]
    if p["status"] != "playing":
        return {"kind": "over"}, public(uid, p, pk)
    if not G.clean(g):
        return {"kind": "refused", "line": "Type the thing you think it is!"}, public(uid, p, pk)
    if A.is_rude(g):
        return {"kind": "refused", "line": A.RUDE}, public(uid, p, pk)
    for old in p["guesses"]:
        if G.clean(old["g"]) == G.clean(g):
            return {"kind": "repeat", "line": "You've guessed that one already!"}, public(uid, p, pk)
    ok, how = G.matches(g, it)
    entry = {"g": g, "ok": ok, "how": how, "ts": int(time.time() * 1000)}
    if ok:
        p["guesses"].append(entry)
        _finish(uid, p, "won")
        return {"kind": "right", "line": "YES! You got it!"}, public(uid, p, pk)
    other = G.resolve(g)
    if other and A.is_near(it, other):
        entry["hint"], entry["hint_by"] = A.near_hint(it, other, g, model(), uid)
    else:
        entry["hint"] = "Not it! Keep going."
    p["guesses"].append(entry)
    p["wrong"] += 1
    if len(p["guesses"]) >= GUESSES:
        _finish(uid, p, "lost")
    else:
        store.save_play(uid, day, p)
    return {"kind": "wrong", "line": entry["hint"]}, public(uid, p, pk)


def give_up(uid, day):
    p = load(uid, day)
    if p["status"] == "playing":
        _finish(uid, p, "gaveup")
    return public(uid, p)


def calendar(uid, today, days=42):
    first = max(pick.LAUNCH, pick.shift(today, -(days - 1)))
    mine = store.plays_of(uid, first, today)
    out = []
    d = today
    while d >= first:
        p = mine.get(d)
        row = {"day": d, "num": pick.number(d), "status": p["status"] if p else "none",
               "score": p.get("score", 0) if p else 0, "used": p["used"] if p else 0}
        if p and p["qs"]:
            row["squares"] = "".join(F.square(q["a"]) for q in p["qs"] if q.get("counted"))
        if p and p["status"] != "playing":
            row["share"] = share(p)
        obj, _ = store.day_obj(d)
        if obj and obj in C.BY_ID and (d < today or (p and p["status"] != "playing")):
            row["name"], row["emoji"] = C.BY_ID[obj]["name"], C.BY_ID[obj]["emoji"]
        out.append(row)
        d = pick.shift(d, -1)
    return {"days": out, "streak": streak(uid, today), "today": today}
