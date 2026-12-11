"""/api/thingummy/...  Thingummy, the daily reversed twenty questions. Called from scores_api.py.

Players (uid = their kg-uid):
  GET  state?uid=                    today's game for this player (the answer only once they've finished)
  POST ask      {uid, q, name, as_question}   ask a yes/no question
  POST guess    {uid, g, name}       guess the thing (3 a day)
  POST giveup   {uid}
  POST name     {uid, name}          the name for the boards (re-sends today's score)
  GET  calendar?uid=                 the last 6 weeks: results, share text, past answers
Admin (X-Admin-Key):
  GET  admin/overview                today and tomorrow, pack status, players, the catalogue for swapping
  GET  admin/questions?day=          every question asked that day and how it was answered
  GET  admin/pack?day=               the whole fact sheet
  POST admin/swap   {day, id}        use another object on a future day (id "" undoes it)
  POST admin/repack {day}            ask Claude for the day's pack again now
  POST admin/flag   {id, note, on}   flag a bad answer: it leaves the cache, so the next asker gets a fresh one
"""
import os
import re
import time
from urllib.parse import parse_qs, urlparse

import storyteller
from storyteller import api as SA, claude as SC, jobs, ledger
from . import catalogue as C, game, pack as P, pick, store

APP = "thingummy"
UID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
hits = {}
last_ask = {}
ASK_GAP = float(os.environ.get("THINGUMMY_GAP", "1.2"))      # seconds between questions from one player
RATE_IP = int(os.environ.get("THINGUMMY_RATE", "90"))        # requests a minute from one address
ASK_IP_HOUR = int(os.environ.get("THINGUMMY_IP_HOUR", "300"))  # questions + guesses an hour from one address
ask_hits = {}


def init(data_dir, admin_key, submit_score=None, clean_name=None):
    storyteller.init(data_dir, admin_key)
    store.open_db(os.path.join(data_dir, "thingummy.db"))
    game.CFG["submit_score"] = submit_score
    game.CFG["clean_name"] = clean_name
    ledger.register(APP, "Thingummy", daily=1.5, player=0.10, model=SC.HAIKU, admin="/admin/storyteller/#thingummy",
                    names=lambda uids: {u: store.get_name(u) for u in uids})
    jobs.register("thingummy-pack", 5, P.job, "Thingummy: today's fact pack, clues and reveal (5am)")
    if os.environ.get("THINGUMMY_FAKE") == "1":
        from . import fake
        SC.set_fake(fake.reply, APP)


def today():
    return os.environ.get("THINGUMMY_DAY") or SC.today()


def limited(table, ip, window, most):
    now = time.time()
    rec = [t for t in table.get(ip, []) if now - t < window]
    rec.append(now)
    table[ip] = rec
    if len(table) > 5000:
        table.clear()
    return len(rec) > most


def uid_of(d):
    u = str(d.get("uid") or "")
    if not UID.match(u):
        raise SA.Bad("uid")
    return u


def clean_name(n):
    fn = game.CFG.get("clean_name")
    n = re.sub(r"[\x00-\x1f\x7f]", "", str(n or "")).strip()[:24]
    if not n:
        return ""
    return fn(n) if fn else n


def _named(d, uid):
    n = clean_name(d.get("name"))
    if n:
        game.set_name(uid, n, today())


# ------------------------------------------------------------------ player routes
def g_state(h, q):
    uid = uid_of({"uid": (q.get("uid") or [""])[0]})
    return {"state": game.public(uid, game.load(uid, today())), "today": today()}


def _ask_guard(h, uid):
    ip = h.headers.get("X-Real-IP") or h.client_address[0]
    if limited(ask_hits, ip, 3600, ASK_IP_HOUR):
        raise SA.Bad("slow down", 429)
    now = time.time()
    if now - last_ask.get(uid, 0) < ASK_GAP:
        raise SA.Bad("one at a time", 429)
    last_ask[uid] = now
    if len(last_ask) > 20000:
        last_ask.clear()


def p_ask(h, d):
    uid = uid_of(d)
    _ask_guard(h, uid)
    _named(d, uid)
    res, st = game.ask(uid, today(), d.get("q", ""), bool(d.get("as_question")))
    return {"result": res, "state": st}


def p_guess(h, d):
    uid = uid_of(d)
    _ask_guard(h, uid)
    _named(d, uid)
    res, st = game.make_guess(uid, today(), d.get("g", ""))
    return {"result": res, "state": st}


def p_giveup(h, d):
    return {"state": game.give_up(uid_of(d), today())}


def p_name(h, d):
    uid = uid_of(d)
    n = clean_name(d.get("name"))
    if not n:
        raise SA.Bad("name")
    game.set_name(uid, n, today())
    return {"ok": True, "name": n}


def g_calendar(h, q):
    uid = uid_of({"uid": (q.get("uid") or [""])[0]})
    return game.calendar(uid, today())


# ------------------------------------------------------------------ admin routes
def _day(v, default=None):
    v = (v or default or today())
    if not DAY.match(v):
        raise SA.Bad("day")
    return v


def _pack_info(p):
    if not p:
        return None
    return {"ver": p["ver"], "source": p["source"], "note": p["note"], "ts": p["ts"], "facts": len(p["sheet"]),
            "ai_facts": sum(1 for f in p["sheet"] if f["src"] == "ai"), "clues": p["clues"], "reveal": p["reveal"],
            "dropped": p.get("dropped", [])}


def g_overview(h, q):
    t = today()
    tm = pick.shift(t, 1)
    it = pick.for_day(t)
    nxt, how = pick.preview(tm)
    plays = store.day_plays(t)
    recent = store.used_between(pick.shift(tm, -pick.NO_REPEAT_DAYS), t)
    return {
        "today": {"day": t, "num": pick.number(t), "id": it["id"], "name": it["name"], "emoji": it["emoji"],
                  "kind": C.KINDS[it["kind"]]["label"], "pack": _pack_info(store.get_pack(t)),
                  "players": len(plays), "won": sum(1 for _, p in plays if p["status"] == "won"),
                  "lost": sum(1 for _, p in plays if p["status"] in ("lost", "gaveup")),
                  "questions": sum(p["used"] for _, p in plays)},
        "tomorrow": {"day": tm, "num": pick.number(tm), "id": nxt, "name": C.BY_ID[nxt]["name"],
                     "emoji": C.BY_ID[nxt]["emoji"], "how": how, "kind": C.KINDS[C.BY_ID[nxt]["kind"]]["label"]},
        "catalogue": [{"id": i["id"], "name": i["name"], "emoji": i["emoji"], "recent": i["id"] in recent}
                      for i in sorted(C.ALL, key=lambda x: x["name"])],
        "count": len(C.ALL), "caps": ledger.caps(APP), "player_calls": game.player_calls_cap(),
        "spent_today": round(ledger.spent(t, APP), 4), "calls_today": ledger.calls(t, APP),
        "job": jobs.last("thingummy-pack"),
    }


def g_questions(h, q):
    day = _day((q.get("day") or [None])[0])
    pk = store.get_pack(day)
    texts = {f["id"]: "%s (%s)" % (f["text"], f["v"]) for f in (pk["sheet"] if pk else [])}
    rows = store.answers_for(day)
    for r in rows:
        r["cited"] = ["%s %s%s" % (f.get("id", ""), "NOT " if f.get("polarity") == "opposite" else "",
                                   texts.get(f.get("id"), f.get("guess", "?"))) for f in r["facts"]]
    guesses = []
    for uid, p in store.day_plays(day):
        for g in p["guesses"]:
            guesses.append({"g": g["g"], "ok": g["ok"], "how": g.get("how"), "hint": g.get("hint", ""),
                            "who": store.get_name(uid) or uid[:6]})
    return {"day": day, "answers": rows, "guesses": guesses, "obj": pk["obj"] if pk else None}


def g_pack(h, q):
    day = _day((q.get("day") or [None])[0])
    pk = store.get_pack(day)
    return {"day": day, "pack": pk}


def p_swap(h, d):
    day = _day(d.get("day"))
    if day <= today():
        if day < today() or store.day_plays(day):
            raise SA.Bad("that day has already started: swap a future day")
    obj = str(d.get("id") or "")
    if obj and obj not in C.BY_ID:
        raise SA.Bad("no such thing")
    store.set_swap(day, obj or None)
    if day == today():
        store.set_day(day, obj or pick.seeded(day, pick.recent_used(day)), "swap" if obj else "pick")
        P.current(day)
    return {"ok": True, "preview": pick.preview(day)[0]}


def p_repack(h, d):
    day = _day(d.get("day"))
    if day != today():
        raise SA.Bad("packs are made for today only")
    p = P.make(day, force=True)
    return {"pack": _pack_info(p)}


def p_flag(h, d):
    aid = int(d.get("id") or 0)
    n = store.flag(aid, str(d.get("note") or "")[:300], d.get("on", True) is not False)
    if not n:
        raise SA.Bad("no such answer", 404)
    return {"ok": True}


GET = {"state": g_state, "calendar": g_calendar, "admin/overview": g_overview, "admin/questions": g_questions,
       "admin/pack": g_pack}
POST = {"ask": p_ask, "guess": p_guess, "giveup": p_giveup, "name": p_name, "admin/swap": p_swap,
        "admin/repack": p_repack, "admin/flag": p_flag}


def handle(h):
    u = urlparse(h.path)
    parts = [p for p in u.path.split("/") if p]
    route = "/".join(parts[2:])
    ip = h.headers.get("X-Real-IP") or h.client_address[0]
    try:
        if limited(hits, ip, 60, RATE_IP):
            raise SA.Bad("slow down", 429)
        if route.startswith("admin/") and not SA.is_admin(h):
            raise SA.Bad("admin only", 403)
        if h.command == "GET" and route in GET:
            SA.reply(h, 200, GET[route](h, parse_qs(u.query)))
            return True
        if h.command == "POST" and route in POST:
            SA.reply(h, 200, POST[route](h, SA.read_body(h, 8192)))
            return True
        raise SA.Bad("not found", 404)
    except SA.Bad as e:
        SA.reply(h, e.code, {"error": e.msg})
    except (ValueError, TypeError, KeyError):
        import traceback
        traceback.print_exc()
        SA.reply(h, 400, {"error": "bad request"})
    return True
