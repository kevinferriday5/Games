"""Tables: one game of a campaign, solo or a party of up to 4 players, with its log, pending rolls and battles.

Tables live in memory while in use and are saved to the d20 database after every change. Browsers long-poll
/api/d20/sync for new events (the same proven pattern as the arena rooms, so it works through Nginx untouched).
The DM runs in a background thread per turn; only one DM turn runs per table at a time.
"""
import contextlib
import threading
import time
import traceback

from . import campaign as CP, combat as K, dice, dm as DM, engine as E, quests as Q, rules as R, store

CFG = {}
LIVE = {}            # table id -> table dict
LOCKS = {}           # table id -> threading.Condition
_glock = threading.Lock()
AWAY_MS = 25000      # a player who hasn't synced for this long is "away"
AUTO_ROLL_MS = 20000
MAX_LOG = 600


def init(cfg):
    CFG.update(cfg)
    threading.Thread(target=ticker, daemon=True).start()


# ------------------------------------------------------------------------------------------------ loading & locking
def cond(tid):
    with _glock:
        if tid not in LOCKS:
            LOCKS[tid] = threading.Condition(threading.RLock())
        return LOCKS[tid]


@contextlib.contextmanager
def locked(t):
    c = cond(t["id"])
    with c:
        yield


def get(tid):
    with _glock:
        t = LIVE.get(tid)
    if t:
        return t
    t = store.get_table(tid)
    if not t:
        return None
    with _glock:
        LIVE.setdefault(tid, t)
        t = LIVE[tid]
    t["busy"] = False      # a DM turn can't survive a restart
    return t


def save(t):
    t["updated"] = store.now_ms()
    store.save_table({k: v for k, v in t.items() if not k.startswith("_")})
    for c in t["chars"].values():
        if c.get("_dirty"):
            c.pop("_dirty", None)
            store.save_char(c)


def push(t, events):
    """Add events to the log (with sequence numbers), bump the state version, wake long-polls, save."""
    for e in events:
        t["seq"] = t.get("seq", 0) + 1
        e["seq"] = t["seq"]
        e["ts"] = store.now_ms()
        t["log"].append(e)
    if len(t["log"]) > MAX_LOG:
        t["log"] = t["log"][-MAX_LOG:]
    t["ver"] = t.get("ver", 0) + 1
    for c in t["chars"].values():
        c["_dirty"] = True
    save(t)
    cond(t["id"]).notify_all()


def char_dirty(t, c):
    c["_dirty"] = True


def seat_of(t, uid):
    return next((s for s in t["seats"] if s["uid"] == uid), None)


def away(t, uid):
    s = seat_of(t, uid)
    return not s or store.now_ms() - s.get("seen", 0) > AWAY_MS


def owner_of(t, cid):
    return next((s["uid"] for s in t["seats"] if cid in s["chars"]), None)


def away_chars(t):
    if t["mode"] == "solo":
        return set()
    return {cid for s in t["seats"] for cid in s["chars"] if away(t, s["uid"])}


def payers(t):
    here = [s["uid"] for s in t["seats"] if not away(t, s["uid"])]
    return here or [t["owner"]]


def table_of_char(c):
    tid = c.get("table")
    if not tid:
        return None
    t = get(tid)
    if t and c["id"] in t["chars"] and t["status"] not in ("finished", "closed"):
        return t
    return None


def char_busy(c):
    t = table_of_char(c)
    return bool(t and t["status"] in ("lobby", "playing", "between"))


def char_changed(t, c, kind, data):
    with locked(t):
        t["chars"][c["id"]] = c
        push(t, [{"t": "sheet", "cid": c["id"], "who": c["name"], "kind": kind, **data}])


def dm_status(uid):
    import os
    cp = DM.caps()
    day = DM.today()
    return {"ready": bool(os.environ.get("ANTHROPIC_API_KEY")) or DM.fake(), "fake": DM.fake(),
            "enabled": cp["enabled"], "left_today": round(max(0, cp["player"] - store.spent(day, uid)), 2),
            "site_left": round(max(0, cp["daily"] - store.spent(day)), 2)}


# ------------------------------------------------------------------------------------------------ creating & joining
def new_table(uid, name, mode, campaign_id, char_ids, tone="family", hardcore=False):
    camp = CP.load(campaign_id)
    chars = []
    for cid in char_ids:
        c = store.get_char(cid)
        if not c or c["owner"] != uid or c.get("status") != "active":
            raise ValueError("That hero isn't available.")
        if char_busy(c):
            raise ValueError("%s is already at another table." % c["name"])
        if hardcore and not c.get("hardcore") and (c["xp"] > 0 or c.get("stats", {}).get("campaigns")):
            raise ValueError("Hardcore heroes must start fresh: %s has already adventured." % c["name"])
        chars.append(c)
    n = 4 if mode == "solo" else 1
    if not 1 <= len(chars) <= n:
        raise ValueError("Bring %s." % ("1 to 4 heroes" if mode == "solo" else "one hero"))
    lo, hi = camp["levels"]
    for c in chars:
        if c["level"] > hi:
            raise ValueError("%s is level %d; this campaign is for levels %d-%d." % (c["name"], c["level"], lo, hi))
    tid = store.new_id(9)
    t = {"id": tid, "code": store.new_code(), "owner": uid, "mode": mode, "campaign": campaign_id,
         "title": camp["title"], "status": "lobby", "tone": tone if tone in ("family", "dark") else "family",
         "hardcore": bool(hardcore), "seats": [{"uid": uid, "name": name, "chars": [c["id"] for c in chars],
                                                "seen": store.now_ms()}],
         "chars": {}, "party": [], "session": 1, "scene": camp["sessions"][0]["scenes"][0]["id"],
         "loc": CP.start_location(camp), "visited": [CP.start_location(camp)], "flags": {}, "npc": {}, "met": {},
         "memory": "", "recap": "", "log": [], "seq": 0, "ver": 0, "pending": {"rolls": [], "choices": None},
         "inbox": [], "spot": 0, "busy": False, "paused": None, "combat": None, "turns": 0, "fought": [],
         "art": dict(camp["locations"].get(CP.start_location(camp), {}).get("art") or {"scene": "village"}),
         "created": store.now_ms(), "loot_given": {}, "xp_dm": {}, "gold_scene": {}}
    for c in chars:
        seat_char(t, c)
    with _glock:
        LIVE[tid] = t
    with locked(t):
        push(t, [{"t": "system", "text": "%s opened the table for %s." % (name, camp["title"])}])
    return t


def seat_char(t, c):
    c["table"] = t["id"]
    if t["hardcore"]:
        c["hardcore"] = True
    t["chars"][c["id"]] = c
    if c["id"] not in t["party"]:
        t["party"].append(c["id"])
    store.save_char(c)


def join(uid, name, code, cid):
    t = store.table_by_code(str(code).upper().strip())
    if not t:
        raise ValueError("No open table with that code.")
    t = get(t["id"])
    if t["mode"] != "party":
        raise ValueError("That's a solo table.")
    with locked(t):
        s = seat_of(t, uid)
        if s:
            s["seen"] = store.now_ms()
            return t
        if len(t["seats"]) >= 4:
            raise ValueError("That table is full (4 players).")
        if t["status"] == "finished":
            raise ValueError("That adventure is over.")
        c = store.get_char(cid)
        if not c or c["owner"] != uid or c.get("status") != "active":
            raise ValueError("Pick one of your heroes.")
        if char_busy(c):
            raise ValueError("%s is already at another table." % c["name"])
        camp = CP.load(t["campaign"])
        if c["level"] > camp["levels"][1]:
            raise ValueError("%s is too high level for this campaign." % c["name"])
        if t["hardcore"] and not c.get("hardcore") and c["xp"] > 0:
            raise ValueError("This is a hardcore table: bring a fresh hero.")
        t["seats"].append({"uid": uid, "name": name, "chars": [c["id"]], "seen": store.now_ms()})
        seat_char(t, c)
        push(t, [{"t": "system", "text": "%s joins with %s the %s %s." % (
            name, c["name"], R.SPECIES[c["species"]]["name"], R.CLASSES[c["cls"]]["name"])}])
        if t["status"] in ("playing",) and not t.get("combat"):
            t["inbox"].append("%s (%s) joins the party. Welcome them into the story." % (c["name"], name))
    return t


def leave(t, uid):
    with locked(t):
        s = seat_of(t, uid)
        if not s:
            return
        for cid in s["chars"]:
            c = t["chars"].get(cid)
            if c:
                c["table"] = None
                store.save_char(c)
            if t.get("combat") and t["combat"]["phase"] != "over":
                continue          # stays in the fight on autopilot until it ends
            t["party"] = [x for x in t["party"] if x != cid]
            t["chars"].pop(cid, None)
        t["seats"] = [x for x in t["seats"] if x["uid"] != uid]
        if not t["seats"]:
            t["status"] = "closed" if t["status"] != "finished" else "finished"
        elif t["owner"] == uid:
            t["owner"] = t["seats"][0]["uid"]
        push(t, [{"t": "system", "text": "%s left the table." % s["name"]}])


# ------------------------------------------------------------------------------------------------ playing
def start_session(t, uid):
    with locked(t):
        if t["status"] not in ("lobby", "between"):
            raise ValueError("The session has already started.")
        if not seat_of(t, uid):
            raise ValueError("You're not at this table.")
        ev0 = []
        for k in t["party"]:
            c = t["chars"][k]
            owner = owner_of(t, k)
            while R.level_up_info(c) and (owner is None or (t["mode"] != "solo" and away(t, owner))):
                R.auto_level_up(c)
                c["_dirty"] = True
                ev0.append({"t": "sheet", "cid": k, "who": c["name"], "kind": "levelup", "level": c["level"],
                            "auto": True})
        if ev0:
            push(t, ev0)
        if any(R.level_up_info(t["chars"][k]) for k in t["party"]):
            names = [t["chars"][k]["name"] for k in t["party"] if R.level_up_info(t["chars"][k])]
            raise ValueError("Level up first: %s." % ", ".join(names))
        camp = CP.load(t["campaign"])
        s = CP.session(camp, t["session"])
        if t["status"] == "between":
            t["scene"] = s["scenes"][0]["id"]
            if s.get("start") and s["start"] != t["loc"]:
                t["loc"] = s["start"]
                if s["start"] not in t["visited"]:
                    t["visited"].append(s["start"])
            t["art"] = dict(camp["locations"].get(t["loc"], {}).get("art") or {"scene": "village"})
            t["xp_dm"] = {}
        t["status"] = "playing"
        t["started_at"] = store.now_ms()
        t["sess_xp0"] = {k: t["chars"][k].get("xp", 0) for k in t["party"] if k in t["chars"]}
        push(t, [{"t": "session", "n": t["session"], "title": s["title"], "goal": s["goal"]}])
        t["inbox"] = ["BEGIN SESSION %d: \"%s\". %s Open with a %sthen set the first scene (%s) and give the heroes "
                      "something to do." % (t["session"], s["title"],
                                            "Introduce the setting and each hero in a sentence." if t["session"] == 1
                                            else "", "short 'Previously on...' recap (narrate, style recap), "
                                            if t["session"] > 1 else "", t["scene"])]
    kick(t)


def spotlight_uid(t):
    if t["mode"] == "solo":
        return t["owner"]
    seats = [s for s in t["seats"] if not away(t, s["uid"]) and any(
        not t["chars"].get(c, {}).get("dead") for c in s["chars"])]
    if not seats:
        return None
    return seats[t.get("spot", 0) % len(seats)]["uid"]


def advance_spot(t):
    if t["mode"] != "solo":
        t["spot"] = t.get("spot", 0) + 1


# ---- party answers: in a party game everyone who's here answers before the DM moves on
GATHER_AUTO_MS = 120000    # go anyway this long after the first answer
GATHER_GO_MS = 20000       # anyone who has answered may press "Go now" after this


def present_seats(t):
    return [s for s in t["seats"] if not away(t, s["uid"]) and any(not t["chars"].get(c, {}).get("dead")
                                                                   for c in s["chars"])]


def gathering(t):
    return t["mode"] == "party" and len(present_seats(t)) >= 2


def _answer(t, uid, a):
    """Record one player's answer (a later answer replaces an earlier one); send them all once everyone's in."""
    g = t.setdefault("gather", {"answers": {}, "first": store.now_ms()})
    if not g["answers"]:
        g["first"] = store.now_ms()
    g["answers"][uid] = a
    waiting = [s for s in present_seats(t) if s["uid"] not in g["answers"]]
    return not waiting


def _send_gather(t, why=""):
    """Turn the collected answers into one message for the DM (call with the table locked)."""
    g = t.get("gather") or {}
    ans = g.get("answers") or {}
    if not ans:
        return False
    lines = []
    for s in t["seats"]:
        a = ans.get(s["uid"])
        if not a:
            continue
        who = t["chars"][a["cid"]]["name"]
        if a["kind"] == "agree":
            other = ans.get(a.get("with"), {})
            lines.append("- %s (player %s) goes along with %s." % (who, s["name"], t["chars"].get(other.get("cid"), {}).get("name", "the others")))
        elif a["kind"] == "pass":
            lines.append("- %s (player %s) does nothing special and follows the others." % (who, s["name"]))
        else:
            lines.append("- %s (player %s): \"%s\"%s" % (who, s["name"], a["text"], a.get("hint", "")))
    quiet = [s["name"] for s in present_seats(t) if s["uid"] not in ans]
    msg = "The party answers together:\n" + "\n".join(lines)
    if quiet:
        msg += "\n(%s didn't answer%s; their heroes go along with the group.)" % (", ".join(quiet), why)
    msg += "\nAnswer every hero's action in one turn; where they agree, treat it as one plan."
    t["inbox"].append(msg)
    t["gather"] = None
    t["pending"]["choices"] = None
    push(t, [{"t": "gathered", "n": len(ans), "quiet": quiet}])
    return True


def _gather_public(t, uid):
    g = t.get("gather") or {}
    ans = g.get("answers") or {}
    out = []
    for s_ in t["seats"]:
        a = ans.get(s_["uid"])
        if a:
            text = a["text"] if a["kind"] in ("say", "choice") else "goes along with " + (
                t["chars"].get((ans.get(a.get("with")) or {}).get("cid"), {}).get("name", "the others") if a["kind"] == "agree" else "the others")
            out.append({"uid": s_["uid"], "me": s_["uid"] == uid, "player": s_["name"], "who": t["chars"][a["cid"]]["name"],
                        "cid": a["cid"], "kind": a["kind"], "text": text})
    left = max(0, GATHER_GO_MS - (store.now_ms() - g["first"])) if ans else None
    return {"answers": out, "waiting": [x["name"] for x in present_seats(t) if x["uid"] not in ans],
            "go_in": left, "auto_in": max(0, GATHER_AUTO_MS - (store.now_ms() - g["first"])) if ans else None}


def agree(t, uid, with_uid, cid=None):
    with locked(t):
        s = _seat_ok(t, uid)
        g = t.get("gather") or {}
        if with_uid not in (g.get("answers") or {}) or with_uid == uid:
            raise ValueError("There's nothing to agree with yet.")
        cid = cid if cid in s["chars"] else s["chars"][0]
        done = _answer(t, uid, {"kind": "agree", "with": with_uid, "cid": cid, "text": ""})
        other = t["chars"][g["answers"][with_uid]["cid"]]["name"]
        push(t, [{"t": "answer", "uid": uid, "player": s["name"], "who": t["chars"][cid]["name"], "kind": "agree", "text": "goes along with " + other}])
        if done:
            _send_gather(t)
    if done:
        kick(t)


def go_now(t, uid):
    with locked(t):
        _seat_ok(t, uid)
        g = t.get("gather") or {}
        if not g.get("answers"):
            raise ValueError("Nobody has answered yet.")
        if store.now_ms() - g["first"] < GATHER_GO_MS and uid not in g["answers"]:
            raise ValueError("Give the others a moment to answer.")
        _send_gather(t, " before the party moved on")
    kick(t)


def _seat_ok(t, uid):
    s = seat_of(t, uid)
    if not s:
        raise ValueError("You're not at this table.")
    if t["status"] != "playing":
        raise ValueError("The session hasn't started.")
    if t.get("combat"):
        raise ValueError("You're in a battle: use the battle buttons (or Improvise).")
    if t.get("paused"):
        raise ValueError(t["paused"]["msg"])
    if t["pending"]["rolls"]:
        raise ValueError("Roll the dice first!")
    if t.get("busy"):
        raise ValueError("The DM is still speaking. Wait a moment.")
    return s


def act(t, uid, text, cid=None, choice=False, hint=""):
    """A player says what their hero does (free text or a tapped choice)."""
    text = DM.T.clean(text, 400)
    if not text:
        raise ValueError("Say what you do.")
    with locked(t):
        s = seat_of(t, uid)
        if not s:
            raise ValueError("You're not at this table.")
        if t["status"] != "playing":
            raise ValueError("The session hasn't started.")
        if t.get("combat"):
            raise ValueError("You're in a battle: use the battle buttons (or Improvise).")
        if t.get("paused"):
            raise ValueError(t["paused"]["msg"])
        cid = cid if cid in s["chars"] else s["chars"][0]
        c = t["chars"][cid]
        if gathering(t):
            if t["pending"]["rolls"]:
                raise ValueError("Roll the dice first!")
            if t.get("busy"):
                raise ValueError("The DM is still speaking. Wait a moment.")
            done = _answer(t, uid, {"kind": "choice" if choice else "say", "cid": cid, "text": text, "hint": hint})
            push(t, [{"t": "answer", "uid": uid, "player": s["name"], "who": c["name"], "cid": cid, "kind": "choice" if choice else "say", "text": text}])
            if done:
                _send_gather(t)
            go = done
        else:
            go = None
    if go is not None:
        if go:
            kick(t)
        return
    with locked(t):
        s = seat_of(t, uid)
        spot = spotlight_uid(t)
        main = t["mode"] == "solo" or spot in (None, uid)
        if t["pending"]["rolls"]:
            raise ValueError("Roll the dice first!")
        ev = {"t": "choice" if choice else "player", "uid": uid, "player": s["name"], "who": c["name"], "cid": cid,
              "text": text, "chip": not main}
        t["inbox"].append("%s (player %s)%s: \"%s\"%s" % (c["name"], s["name"], " also" if not main else "", text,
                                                          hint))
        if main:
            t["pending"]["choices"] = None
        push(t, [ev])
    if main:
        kick(t)


def pass_spot(t, uid):
    if gathering(t):    # in a party round, passing means "I'll go along with the others"
        with locked(t):
            s = _seat_ok(t, uid)
            done = _answer(t, uid, {"kind": "pass", "cid": s["chars"][0], "text": ""})
            push(t, [{"t": "answer", "uid": uid, "player": s["name"], "who": t["chars"][s["chars"][0]]["name"], "kind": "pass", "text": "goes along with the others"}])
            if done:
                _send_gather(t)
        if done:
            kick(t)
        return
    with locked(t):
        if spotlight_uid(t) != uid:
            raise ValueError("It isn't your turn in the spotlight.")
        advance_spot(t)
        push(t, [{"t": "spot", "uid": spotlight_uid(t)}])


def new_batch(t):
    t["batch"] = t.get("batch", 0) + 1
    return t["batch"]


def add_pending_roll(t, r, ev):
    r["id"] = store.new_id(5)
    r["ts"] = store.now_ms()
    t["pending"]["rolls"].append(r)
    c = t["chars"][r["cid"]]
    label = R.SKILL_NAME.get(r["key"]) if r["kind"] == "skill" else R.ABIL_NAME.get(r["key"], r["key"]) + \
        (" save" if r["kind"] == "save" else "")
    ev.append({"t": "roll_req", "id": r["id"], "cid": r["cid"], "who": c["name"], "label": label,
               "reason": r["reason"], "adv": r["adv"], "kind": r["kind"]})


def roll(t, uid, rid):
    """A player taps the dice for a pending check or save."""
    with locked(t):
        r = next((x for x in t["pending"]["rolls"] if x["id"] == rid), None)
        if not r:
            raise ValueError("That roll is done.")
        if owner_of(t, r["cid"]) != uid and not away(t, owner_of(t, r["cid"]) or ""):
            raise ValueError("That's someone else's roll.")
        do_roll(t, r)
    maybe_kick(t)


def do_roll(t, r, auto=False):
    c = t["chars"][r["cid"]]
    out = E.d20_test(c, r["kind"], r["key"], dc=r["dc"], adv=r["adv"],
                     vs=(r.get("on_fail") or {}).get("condition"))
    t["pending"]["rolls"].remove(r)
    ev = [{"t": "roll", "id": r["id"], "cid": c["id"], "who": c["name"], "label": out["label"], "d20": out["d20"],
           "mod": out["mod"], "extra": out["extra"], "total": out["total"], "dc": r["dc"], "success": out["success"],
           "why": out["why"], "auto": auto, "reason": r["reason"]}]
    st = c.setdefault("stats", {})
    st["rolls"] = st.get("rolls", 0) + 1
    if out["d20"]["v"] == 20:
        st["nat20"] = st.get("nat20", 0) + 1
    if out["d20"]["v"] == 1:
        st["nat1"] = st.get("nat1", 0) + 1
    fx = r.get("on_fail") or {}
    res = "%s rolled %s: %d vs DC %d, %s" % (c["name"], out["label"], out["total"], r["dc"],
                                            "SUCCESS" if out["success"] else "FAIL")
    if fx and (not out["success"] or fx.get("half")):
        part = dict(fx)
        if out["success"]:
            part.pop("condition", None)
            part["halve"] = True
        if part.get("damage") or part.get("condition"):
            res += " (" + apply_fx(t, c, part, r["reason"], ev, dice.RNG) + ")"
    t["inbox"].append("Roll result: " + res + ".")
    t["roll_done"] = r["batch"]
    push(t, ev)


def apply_fx(t, c, fx, reason, ev, rng):
    out = []
    if fx.get("damage"):
        r = dice.roll(fx["damage"], rng)
        amt = r["total"] // 2 if fx.get("halve") else r["total"]
        d = E.damage(c, amt, fx.get("type", ""), rng=rng)
        ev.append({"t": "dmg", "cid": c["id"], "who": c["name"], "roll": r, "amount": d.get("taken", 0),
                   "type": fx.get("type"), "hp": c["hp"], "max": R.derive(c)["hp_max"], "down": c["hp"] <= 0,
                   "reason": reason, "dead": bool(c.get("dead"))})
        out.append("%s takes %d %s damage, HP %d" % (c["name"], d.get("taken", 0), fx.get("type", ""), c["hp"]))
        if c["hp"] <= 0 and not c.get("dead"):
            E.stabilize(c)    # outside battle, friends patch you up: you're out but stable
            out.append("%s is knocked out (stable)" % c["name"])
        if c.get("dead"):
            fallen(t, c, ev)
    if fx.get("condition"):
        E.add_condition(c, fx["condition"], end="scene", src=reason)
        ev.append({"t": "cond", "cid": c["id"], "who": c["name"], "cond": fx["condition"], "on": True})
        out.append("%s is %s" % (c["name"], fx["condition"]))
    c["_dirty"] = True
    return "; ".join(out)


def maybe_kick(t):
    with locked(t):
        ready = not t["pending"]["rolls"] and t["inbox"] and not t.get("combat")
        if t.get("combat") and not t["pending"]["rolls"] and t["inbox"] and t.get("dm_kind") == "combat":
            ready = True
    if ready:
        kick(t, kind="combat" if t.get("combat") else "story")


def choose(t, uid, idx, cid=None):
    with locked(t):
        ch = t["pending"].get("choices")
        if not ch or not 0 <= int(idx) < len(ch["list"]):
            raise ValueError("Those choices have gone.")
        text = ch["list"][int(idx)]
        tags = (ch.get("skills") or [])[int(idx)] if int(idx) < len(ch.get("skills") or []) else []
    hint = ""
    if tags:
        hint = " [choice tagged: %s]" % ", ".join(R.SKILL_NAME.get(k) or R.ABIL_NAME.get(k, k) for k in tags)
    act(t, uid, text, cid=cid, choice=True, hint=hint)


def cast_outside(t, uid, cid, sid, target_ids, opt=None):
    with locked(t):
        s = seat_of(t, uid)
        if not s or cid not in s["chars"]:
            raise ValueError("Not your hero.")
        if t.get("combat"):
            raise ValueError("Use the battle buttons.")
        c = t["chars"][cid]
        targets = [t["chars"][x] for x in target_ids if x in t["chars"]] or [c]
        out = E.cast_outside(c, sid, None, targets, opt=opt)
        if not out["ok"]:
            raise ValueError(out["msg"])
        ev = {"t": "cast", "cid": cid, "who": c["name"], "spell": sid, "name": R.SPELLS[sid]["name"],
              "msg": out["msg"], "rolls": out["rolls"]}
        if out["narrate"]:
            t["inbox"].append("%s casts %s%s." % (c["name"], R.SPELLS[sid]["name"],
                                                   (" on " + ", ".join(x["name"] for x in targets if x is not c))
                                                   if any(x is not c for x in targets) else ""))
        push(t, [ev])


def use_item(t, uid, cid, iid, target):
    with locked(t):
        s = seat_of(t, uid)
        if not s or cid not in s["chars"]:
            raise ValueError("Not your hero.")
        if t.get("combat"):
            raise ValueError("Use the battle buttons.")
        c = t["chars"][cid]
        tc = t["chars"].get(target) or c
        out = E.use_potion(c, iid, tc)
        push(t, [{"t": "heal", "cid": tc["id"], "who": tc["name"], "amount": out["gain"], "roll": out["roll"],
                  "hp": tc["hp"], "max": R.derive(tc)["hp_max"], "reason": R.item_name(iid)}])


def do_rest(t, kind, ev, rng):
    out = []
    for k in t["party"]:
        c = t["chars"][k]
        if c.get("dead"):
            continue
        if kind == "short":
            d = R.derive(c)
            spend = 0
            while c["hp"] + spend * (d["hd"] // 2 + 1 + d["mod"]["con"]) < d["hp_max"] * 0.75 and spend < c["hd_left"]:
                spend += 1
            if c["hp"] <= 0:
                c["hp"] = 1
                E.remove_condition(c, "unconscious")
            r = E.short_rest(c, spend, rng)
            if c["cls"] == "wizard" and c["uses"].get("arcane-recovery") and R.spell_slots(c).get(1, [0, 0])[1] < \
                    R.spell_slots(c).get(1, [0, 0])[0]:
                E.arcane_recovery(c, [1] * ((c["level"] + 1) // 2))
            ev.append({"t": "rest", "kind": "short", "cid": c["id"], "who": c["name"], "rolls": r["rolls"],
                       "hp": c["hp"], "max": d["hp_max"]})
            out.append("%s HP %d/%d" % (c["name"], c["hp"], d["hp_max"]))
        else:
            E.long_rest(c)
            c["can_prepare"] = True
            ev.append({"t": "rest", "kind": "long", "cid": c["id"], "who": c["name"], "hp": c["hp"],
                       "max": R.derive(c)["hp_max"]})
            out.append("%s fully rested" % c["name"])
        c["_dirty"] = True
    return "Rested: " + ", ".join(out)


# ------------------------------------------------------------------------------------------------ battles
def begin_combat(t, foes, terrain, surprise, enc, reason, objective, surrender, ev):
    K.start(t, foes, terrain, dice.RNG, surprise=surprise, enc_id=enc, reason=reason, objective=objective, ev=ev,
            surrender=surrender)
    if enc and enc not in t["fought"]:
        t["fought"].append(enc)
    t["_auto_pc"] = auto_pc_fn(t)
    for u in list(t["combat"]["units"].values()):
        if u.get("pc") and t["_auto_pc"](u):
            K.roll_initiative(t, u["id"], dice.RNG, ev)


def auto_pc_fn(t):
    def f(u):
        cid = u.get("pc")
        return bool(cid) and t["mode"] != "solo" and away(t, owner_of(t, cid) or "")
    return f


def combat_act(t, uid, act, data):
    with locked(t):
        C = t.get("combat")
        if not C:
            raise ValueError("No battle.")
        if t.get("busy") and t.get("dm_kind") == "combat":
            raise ValueError("The DM is deciding what happens...")
        t["_auto_pc"] = auto_pc_fn(t)
        ev = []
        uid_chars = (seat_of(t, uid) or {}).get("chars", [])
        if act == "init":
            u = C["units"].get("p-" + str(data.get("cid")))
            if not u or u["pc"] not in uid_chars:
                raise ValueError("Not your hero.")
            K.roll_initiative(t, u["id"], dice.RNG, ev)
        elif act == "auto-resolve":
            if C["phase"] != "init" or not K.trivial(t):
                raise ValueError("Only easy fights can be auto-resolved, before they start.")
            K.auto_resolve(t, dice.RNG, ev)
        elif act == "roll":
            nd = C.get("need") or {}
            uid_ = nd.get("u") or next((x for x in nd.get("targets", []) if x[2:] in uid_chars), None)
            u = C["units"].get(uid_ or "")
            if not u or u.get("pc") not in uid_chars:
                raise ValueError("Nothing for you to roll.")
            ok, msg = K.player_roll(t, u, dice.RNG, ev)
            if not ok:
                raise ValueError(msg)
        else:
            u = K.current(t)
            if not u or u.get("pc") not in uid_chars:
                raise ValueError("It isn't your turn.")
            if C.get("need") or t["pending"]["rolls"]:
                raise ValueError("Roll the dice first!")
            if act == "improvise":
                if u.get("act"):
                    raise ValueError("You've used your Action this turn.")
                text = DM.T.clean(data.get("text"), 300)
                if not text:
                    raise ValueError("Say what you try.")
                u["act"] = True
                c = t["chars"][u["pc"]]
                ev.append({"t": "player", "uid": uid, "player": seat_of(t, uid)["name"], "who": c["name"],
                           "cid": c["id"], "text": text, "combat": True})
                t["inbox"].append("IN BATTLE, %s improvises: \"%s\". Rule on it: request_roll if it's uncertain, "
                                  "then apply_damage_or_condition or end_combat as fits." % (c["name"], text))
                push(t, ev)
                t["dm_kind"] = "combat"
                kick_later = True
            else:
                kick_later = False
                ok, msg = K.pc_action(t, u, act, data or {}, dice.RNG, ev)
                if not ok:
                    raise ValueError(msg)
            if kick_later:
                pass
        if C["phase"] == "over":
            wrap_combat(t, ev)
        else:
            push(t, ev) if ev else None
    if act == "improvise":
        kick(t, kind="combat")
    elif not t.get("combat"):
        kick(t)


def wrap_combat(t, ev):
    """The battle ended: tidy up, record graves, tell the DM how it went."""
    C = t["combat"]
    out = K.after_combat(t, t["hardcore"], dice.RNG, ev)
    for cid in out["fallen_ids"]:
        fallen(t, t["chars"][cid], ev)
    ev.append({"t": "combat_over", "result": out["result"], "xp": out["xp_each"], "rounds": out["rounds"],
               "fallen": out["fallen"], "level_ups": out["level_ups"]})
    foes = ", ".join("%s (%s)" % (f["name"], f["state"]) for f in out["foes"])
    heroes = ", ".join("%s %d/%d HP" % (p["name"], p["hp"], p["max"]) for p in out["party"])
    t["inbox"].append("The battle is over: %s after %d rounds. Foes: %s. Heroes: %s.%s%s Narrate the aftermath "
                      "(and hand out any loot that fits)." % (
                          {"won": "the heroes WON", "lost": "the heroes were DEFEATED (they wake up later; carry on "
                           "the story from there)", "peace": "it ended PEACEFULLY", "fled": "the heroes ESCAPED"}
                          [out["result"]], out["rounds"], foes, heroes,
                          (" Fallen for ever: " + ", ".join(out["fallen"]) + ".") if out["fallen"] else "",
                          (" Level up due: " + ", ".join(out["level_ups"]) + ".") if out["level_ups"] else ""))
    t["combat"] = None
    t.pop("_auto_pc", None)
    t["dm_kind"] = "story"
    push(t, ev)
    if not [k for k in t["party"] if not t["chars"][k].get("dead")]:
        lose_all(t)


def fallen(t, c, ev):
    """A hero died for good (hardcore only): to the Graveyard."""
    if c.get("status") == "dead":
        return
    if not t["hardcore"]:
        return
    c["status"] = "dead"
    c["table"] = None
    camp = CP.load(t["campaign"])
    store.save_char(c)
    store.bury(c, "", camp["title"])
    ev.append({"t": "grave", "cid": c["id"], "who": c["name"]})
    from . import hall
    hall.scores_for_char(c, CFG)
    threading.Thread(target=_epitaph, args=(t["id"], c["id"]), daemon=True).start()


def _epitaph(tid, cid):
    t = get(tid)
    if not t or cid not in t["chars"]:
        return
    camp = CP.load(t["campaign"])
    txt = DM.epitaph(t, camp, t["chars"][cid], payers(t))
    store.set_epitaph(cid, txt)
    with locked(t):
        push(t, [{"t": "epitaph", "cid": cid, "who": t["chars"][cid]["name"], "text": txt}])


def lose_all(t):
    with locked(t):
        t["status"] = "finished"
        t["ending"] = {"id": "fallen", "title": "The Last Stand", "text": "Every hero has fallen."}
        push(t, [{"t": "campaign_end", "ending": "fallen", "title": "The Last Stand",
                  "text": "No hero is left standing. Their names are carved in the Graveyard."}])


# ------------------------------------------------------------------------------------------------ sessions
def finish_session(t, cliff, summary, ev, recap=""):
    camp = CP.load(t["campaign"])
    ms = (camp.get("milestones") or {}).get(str(t["session"]))
    ups = []
    for k in t["party"]:
        c = t["chars"][k]
        if c.get("dead"):
            continue
        if ms and c["xp"] < ms:
            if E.add_xp(c, ms - c["xp"]):
                ups.append(c["name"])
        st = c.setdefault("stats", {})
        st["sessions"] = st.get("sessions", 0) + 1
        c["_dirty"] = True
    if summary:
        t["memory"] = DM.T.clean((t.get("memory", "") + " " + summary).strip(), 1500)
    run = Q.rundown(t, camp)
    if not recap:   # the DM didn't tell it: stitch one from what happened
        sc = [(CP.scene(camp, s) or {}).get("title", "") for s in (t.get("scenes_done") or [])
              if (CP.scene(camp, s) or {}).get("session") == t["session"]]
        recap = "The tale of %s: %s." % (run["title"], ", then ".join(x for x in sc if x) or "a quiet stretch of road")
        if run["foes"]:
            recap += " Foes beaten: %s." % ", ".join(run["foes"][:8])
    run["recap"] = recap
    run["cliffhanger"] = cliff
    if CP.is_open(camp):
        run["world"] = Q.world_turns(t, camp)
        if run["world"]:
            t["memory"] = DM.T.clean((t.get("memory", "") + " Meanwhile: " + " ".join(
                w["text"] for w in run["world"])).strip(), 1500)
    t["last_recap"] = run
    ev.append({"t": "session_end", "n": t["session"], "cliffhanger": cliff, "level_ups": ups,
               "next": t["session"] + 1, "recap": recap, "rundown": run})
    t["session"] += 1
    t["status"] = "between"
    t["pending"]["choices"] = None
    from . import hall
    for k in t["party"]:
        hall.scores_for_char(t["chars"][k], CFG)


def finish_campaign(t, ending, title, epilogue, ev):
    t["status"] = "finished"
    t["ending"] = {"id": ending, "title": title, "text": epilogue}
    for k in t["party"]:
        c = t["chars"][k]
        if c.get("dead"):
            continue
        st = c.setdefault("stats", {})
        done = st.setdefault("campaigns", [])
        done.append({"id": t["campaign"], "title": t["title"], "ending": title, "ts": store.now_ms(),
                     "hardcore": t["hardcore"]})
        c["table"] = None
        c["_dirty"] = True
    ev.append({"t": "campaign_end", "ending": ending, "title": title, "text": epilogue})
    from . import hall
    for k in t["party"]:
        hall.scores_for_char(t["chars"][k], CFG)
    for s in t["seats"]:
        hall.scores_for_player(s["uid"], s["name"], CFG)


# ------------------------------------------------------------------------------------------------ the DM thread
def kick(t, kind=None):
    """Start a DM turn if one isn't running and there's something for it to answer."""
    with locked(t):
        if t.get("busy") or not t["inbox"] or t.get("paused") or t["status"] != "playing":
            return
        if t["pending"]["rolls"]:
            return
        if t.get("combat") and t["combat"]["phase"] != "over" and kind != "combat":
            return
        kind = kind or ("combat" if t.get("combat") else "story")
        inputs = list(t["inbox"])
        t["inbox"] = []
        t["busy"] = True
        t["dm_kind"] = kind
        t["ver"] = t.get("ver", 0) + 1
        cond(t["id"]).notify_all()
    threading.Thread(target=_dm_thread, args=(t, inputs, kind), daemon=True).start()


def _dm_thread(t, inputs, kind):
    camp = CP.load(t["campaign"])

    def emit(events):
        if events:
            push(t, events)
    blocked = False
    try:
        blocked = DM.run(t, camp, inputs, kind, TB, payers(t), away_chars(t), dice.RNG, emit)
    except DM.Paused as p:
        with locked(t):
            t["paused"] = {"reason": p.reason, "msg": p.msg}
            t["inbox"] = inputs + t["inbox"]
            push(t, [{"t": "paused", "reason": p.reason, "text": p.msg}])
    except Exception:
        traceback.print_exc()
        with locked(t):
            t["paused"] = {"reason": "error", "msg": "Something went wrong with the DM. Your game is saved; press "
                                                     "Try again."}
            t["inbox"] = inputs + t["inbox"]
            push(t, [{"t": "paused", "reason": "error", "text": t["paused"]["msg"]}])
    finally:
        with locked(t):
            t["busy"] = False
            t["turns"] = t.get("turns", 0) + 1
            C = t.get("combat")
            if C and C["phase"] == "over":
                wrap_combat(t, [])
            elif kind == "story" and not t.get("combat"):
                advance_spot(t)
            t["ver"] += 1
            if kind == "combat":
                t["dm_kind"] = "story" if not t.get("combat") else (
                    "combat" if t["pending"]["rolls"] else "combat-done")
            save(t)
            cond(t["id"]).notify_all()
            again = bool(t["inbox"]) and not t["pending"]["rolls"] and not t.get("paused") and \
                (not t.get("combat") or kind == "combat" and t["inbox"])
    if again and not t.get("paused"):
        kick(t, kind="combat" if t.get("combat") else "story")


def resume(t, uid):
    with locked(t):
        if not seat_of(t, uid):
            raise ValueError("You're not at this table.")
        if not t.get("paused"):
            return
        t["paused"] = None
        push(t, [{"t": "system", "text": "Trying the DM again..."}])
    kick(t, kind="combat" if t.get("combat") else "story")


# ------------------------------------------------------------------------------------------------ sync
def here(t, camp, sc):
    """What is at the party's location, for walking about on the 3D stage: people, things to look at, ways out."""
    loc = camp["locations"].get(t["loc"], {})
    met = t.get("met", {})
    ids = [n for n in (sc.get("npcs") or []) if camp["npcs"].get(n, {}).get("where") in (t["loc"], None, "")]
    ids += [n for n in met if n in camp["npcs"] and camp["npcs"][n].get("where") == t["loc"] and n not in ids]
    if CP.is_open(camp):
        ids += [n for n, v in camp["npcs"].items() if v.get("where") == t["loc"] and n not in ids]
    npcs = []
    for n in ids[:5]:
        v = camp["npcs"].get(n)
        if not v:
            continue
        m = n in met
        npcs.append({"id": n, "name": v["name"] if m else "", "met": m, "portrait": v.get("portrait", {}),
                     "look": "" if m else (v.get("look", "").split(",")[0].split(".")[0])[:60]})
    exits = [{"id": x, "name": camp["locations"][x]["name"], "seen": x in t["visited"]}
             for x in sorted(camp["_adj"].get(t["loc"], ())) if x in camp["locations"]]
    return {"loc": t["loc"], "kind": loc.get("kind", ""), "sights": (loc.get("sights") or [])[:6], "npcs": npcs,
            "exits": exits}


def public_state(t, uid):
    camp = CP.load(t["campaign"])
    s = seat_of(t, uid)
    mine = s["chars"] if s else []
    spot = spotlight_uid(t)
    loc = camp["locations"].get(t["loc"], {})
    sc = CP.scene(camp, t["scene"]) or {}
    sess = CP.session(camp, t["session"]) or {}
    return {
        "ver": t.get("ver", 0), "id": t["id"], "code": t["code"], "mode": t["mode"], "title": t["title"],
        "campaign": t["campaign"], "status": t["status"], "session": t["session"], "sessions": camp["sessions_n"],
        "session_title": (Q.chapter(t) or sess).get("title", ""), "goal": (Q.chapter(t) or sess).get("goal", ""),
        "open": CP.is_open(camp), "tone": t["tone"],
        "hardcore": t["hardcore"], "owner": t["owner"] == uid,
        "seats": [{"name": x["name"], "me": x["uid"] == uid, "here": not away(t, x["uid"]), "chars": x["chars"],
                   "spot": x["uid"] == spot and t["mode"] != "solo"} for x in t["seats"]],
        "party": [E.sheet(t["chars"][k]) for k in t["party"] if k in t["chars"]], "mine": mine,
        "loc": {"id": t["loc"], "name": loc.get("name", ""), "kind": loc.get("kind", "")}, "art": t.get("art"),
        "scene": {"id": t["scene"], "title": t.get("scene_title") or sc.get("title", "")},
        "map": CP.public_map(camp, t["visited"], t["loc"]),
        "pending": {"rolls": [{"id": r["id"], "cid": r["cid"], "who": t["chars"][r["cid"]]["name"],
                               "label": R.SKILL_NAME.get(r["key"]) if r["kind"] == "skill" else
                               R.ABIL_NAME.get(r["key"], "") + (" save" if r["kind"] == "save" else ""),
                               "reason": r["reason"], "adv": r["adv"], "mine": r["cid"] in mine,
                               "pv": E.check_parts(t["chars"][r["cid"]], r["kind"], r["key"], r["adv"],
                                                   (r.get("on_fail") or {}).get("condition"))}
                              for r in t["pending"]["rolls"]],
                    "choices": t["pending"].get("choices")},
        "spot_me": t["mode"] == "solo" or spot in (None, uid) or gathering(t), "busy": bool(t.get("busy")),
        "gather": _gather_public(t, uid) if gathering(t) else None,
        "dm_kind": t.get("dm_kind"), "paused": t.get("paused"), "combat": K.public(t),
        "met": t.get("met", {}), "ending": t.get("ending"), "memory": t.get("memory", "") if t["status"] in
        ("between", "finished") else "", "recap": t.get("recap", ""),
        "here": here(t, camp, sc),
        "quests": Q.public(t, camp), "last_recap": t.get("last_recap") if t["status"] in ("between", "finished")
        else None,
    }


def sync(t, uid, since, ver, wait_ms):
    s = seat_of(t, uid)
    if not s:
        raise ValueError("You're not at this table.")
    deadline = time.time() + max(0, min(wait_ms, 20000)) / 1000
    c = cond(t["id"])
    with c:
        was_away = away(t, uid)
        s["seen"] = store.now_ms()
        if was_away and t["mode"] != "solo":
            t["ver"] = t.get("ver", 0) + 1     # the others should see we're back
            c.notify_all()
        if t["status"] == "playing" and t.get("memory") and store.now_ms() - t.get("updated", 0) > 2 * 3600 * 1000 \
                and not t.get("busy"):
            push(t, [{"t": "narrate", "style": "recap", "text": "Previously on %s... %s" % (t["title"], t["memory"])}])
        while t.get("seq", 0) <= since and t.get("ver", 0) <= ver and time.time() < deadline:
            c.wait(max(0.05, deadline - time.time()))
        s["seen"] = store.now_ms()
        evs = [e for e in t["log"] if e["seq"] > since]
        if since == 0:
            evs = evs[-150:]
        out = {"seq": t.get("seq", 0), "events": evs}
        if t.get("ver", 0) != ver or since == 0:
            out["state"] = public_state(t, uid)
        return out


# ------------------------------------------------------------------------------------------------ autopilot ticker
def ticker():
    """Every two seconds: roll for heroes whose players have gone quiet, and keep battles moving for them."""
    while True:
        time.sleep(2)
        try:
            with _glock:
                tabs = list(LIVE.values())
            now = store.now_ms()
            for t in tabs:
                if t["status"] != "playing" or t["mode"] == "solo":
                    continue
                with locked(t):
                    for r in list(t["pending"]["rolls"]):
                        owner = owner_of(t, r["cid"])
                        if (owner is None or away(t, owner)) and now - r["ts"] > 3000:
                            do_roll(t, r, auto=True)
                    C = t.get("combat")
                    if C and not t.get("busy"):
                        t["_auto_pc"] = auto_pc_fn(t)
                        ev = []
                        for u in C["units"].values():
                            if C["phase"] == "init" and u.get("pc") and u["init"] is None and t["_auto_pc"](u):
                                K.roll_initiative(t, u["id"], dice.RNG, ev)
                        nd = C.get("need")
                        if nd and C["phase"] == "fight":
                            ids = [nd["u"]] if nd.get("kind") == "death" else [x for x in nd.get("targets", [])
                                                                              if x not in nd.get("done", [])]
                            for x in ids:
                                u = C["units"].get(x)
                                if u and t["_auto_pc"](u):
                                    K.player_roll(t, u, dice.RNG, ev)
                                    break
                        cur = K.current(t)
                        if cur and cur.get("pc") and t["_auto_pc"](cur) and not C.get("need") and C["phase"] == "fight":
                            K.pc_ai_turn(t, cur, dice.RNG, ev)
                            if C["phase"] == "fight":
                                K.next_turn(t, dice.RNG, ev)
                        if C["phase"] == "over":
                            wrap_combat(t, ev)
                        elif ev:
                            push(t, ev)
                    g = t.get("gather")
                    if g and g.get("answers") and not t.get("busy") and (now - g["first"] > GATHER_AUTO_MS or not [
                            x for x in present_seats(t) if x["uid"] not in g["answers"]]):
                        if _send_gather(t, " in time"):
                            t["roll_done"] = True
                if t.get("inbox") and not t.get("busy") and not t["pending"]["rolls"] and not t.get("combat") \
                        and not t.get("paused") and t.get("roll_done"):
                    t["roll_done"] = None
                    kick(t)
            # forget tables nobody has looked at for an hour (they're saved)
            with _glock:
                for tid in [k for k, v in LIVE.items() if now - v.get("updated", now) > 3600000 and not v.get("busy")]:
                    LIVE.pop(tid, None)
        except Exception:
            traceback.print_exc()


class _TB:
    """What dmtools needs from this module (passed as ctx['tb'])."""
    locked = staticmethod(locked)
    new_batch = staticmethod(new_batch)
    add_pending_roll = staticmethod(add_pending_roll)
    char_dirty = staticmethod(char_dirty)
    apply_fx = staticmethod(apply_fx)
    do_rest = staticmethod(do_rest)
    begin_combat = staticmethod(begin_combat)
    finish_session = staticmethod(finish_session)
    finish_campaign = staticmethod(finish_campaign)


TB = _TB()
