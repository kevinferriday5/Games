"""Quests for d20 Tales: the session's main quest (built from the campaign) and side quests the DM makes up.

Main quest: the session goal. Each scene of the session is a step (its `quest` text, or its title), and the flags
the scene can set are sub-steps (their descriptions from the campaign's `flags`). Steps tick when the DM ends the
scene; sub-steps tick when the DM sets the flag with `remember`. Scenes not reached yet stay hidden ("2 more to find").

Side quests: the DM adds them with the `quest` tool (title, a few steps), ticks steps, and marks them done or failed.
They are kept on the table in t["quests"] and carry over between sessions until done.

The session run-down (`rundown`) is worked out from the table log at the end of a session.
"""
from . import campaign as CP

MAX_SIDE = 8
MAX_STEPS = 6


def _clean(s, n):
    s = " ".join(str(s or "").split())
    return s[:n]


def main_quest(t, camp):
    s = CP.session(camp, t["session"]) or {}
    done = set(t.get("scenes_done") or [])
    flags = t.get("flags") or {}
    fdesc = camp.get("flags") or {}
    steps, hidden = [], 0
    over = t["status"] in ("between", "finished")
    for sc in s.get("scenes", []):
        sid = sc["id"]
        cur = sid == t.get("scene") and not over
        if sid not in done and not cur and not over:
            hidden += 1
            continue
        fl = [f for f in sc.get("flags", []) if f in fdesc]
        subs = [{"text": fdesc[f], "done": True} for f in fl if flags.get(f)]   # unfound ones stay secret
        steps.append({"id": sid, "text": sc.get("quest") or sc.get("title", ""), "done": sid in done or over,
                      "now": cur, "subs": subs, "left": 0 if over or sid in done else len(fl) - len(subs)})
    return {"id": "main", "kind": "main", "title": s.get("goal", ""), "name": s.get("title", ""),
            "status": "done" if over else "open", "steps": steps, "hidden": hidden}


def public(t, camp):
    side = [{"id": q["id"], "kind": "side", "title": q["title"], "status": q["status"], "giver": q.get("giver", ""),
             "steps": [{"text": x["text"], "done": x["done"]} for x in q["steps"]]}
            for q in t.get("quests") or []]
    side.sort(key=lambda q: q["status"] != "open")
    return [main_quest(t, camp)] + side


def scene_done(t, camp, sid, ev):
    """Called when the DM closes a scene: tick its step."""
    lst = t.setdefault("scenes_done", [])
    if sid in lst:
        return
    lst.append(sid)
    sc = CP.scene(camp, sid) or {}
    ev.append({"t": "quest", "kind": "step", "quest": "main", "text": sc.get("quest") or sc.get("title", "")})


def flag_set(t, camp, f, ev):
    d = (camp.get("flags") or {}).get(f)
    if d:
        ev.append({"t": "quest", "kind": "sub", "quest": "main", "text": d})


def _find(t, a):
    qs = t.get("quests") or []
    key = str(a.get("id") or a.get("title") or "").strip().lower()
    for q in qs:
        if q["id"] == key or q["title"].lower() == key:
            return q
    return None


def tool(t, a, ctx):
    """DM tool `quest`. action: add | step | done | fail."""
    act = a.get("action")
    ev = ctx["ev"]
    if act == "add":
        title = _clean(a.get("title"), 80)
        if not title:
            return False, "A new quest needs a title.", False
        qs = t.setdefault("quests", [])
        if len([q for q in qs if q["status"] == "open"]) >= MAX_SIDE:
            return False, "Too many open side quests: finish or fail one first.", False
        if _find(t, {"title": title}):
            return False, "There is already a quest called that.", False
        qid = "q%d" % (len(qs) + 1)
        steps = [{"text": _clean(x, 90), "done": False} for x in (a.get("steps") or [])[:MAX_STEPS] if _clean(x, 90)]
        qs.append({"id": qid, "title": title, "status": "open", "giver": _clean(a.get("giver"), 40), "steps": steps,
                   "session": t["session"]})
        ev.append({"t": "quest", "kind": "new", "quest": qid, "text": title, "giver": _clean(a.get("giver"), 40)})
        return True, "Side quest %s added: %s." % (qid, title), False
    q = _find(t, a)
    if not q:
        names = ", ".join("%s (%s)" % (x["id"], x["title"]) for x in t.get("quests") or []) or "none"
        return False, "No such quest. Side quests: %s." % names, False
    if q["status"] != "open":
        return False, "That quest is already %s." % q["status"], False
    if act == "step":
        txt = _clean(a.get("step"), 90)
        if not txt:
            return False, "Say which step (its text).", False
        hit = next((x for x in q["steps"] if not x["done"] and x["text"].lower() == txt.lower()), None) or \
            next((x for x in q["steps"] if not x["done"] and txt.lower() in x["text"].lower()), None)
        if not hit:
            if len(q["steps"]) >= MAX_STEPS + 2:
                return False, "That quest has enough steps.", False
            hit = {"text": txt, "done": False}
            q["steps"].append(hit)
        hit["done"] = True
        ev.append({"t": "quest", "kind": "sub", "quest": q["id"], "text": hit["text"], "title": q["title"]})
        return True, "Step ticked.", False
    if act in ("done", "fail"):
        q["status"] = "done" if act == "done" else "failed"
        if act == "done":
            for x in q["steps"]:
                x["done"] = True
        ev.append({"t": "quest", "kind": act, "quest": q["id"], "text": q["title"]})
        return True, "Quest %s." % q["status"], False
    return False, "action must be add, step, done or fail.", False


def dm_brief(t, camp):
    """One line for the DM prompt: the open side quests."""
    qs = [q for q in t.get("quests") or [] if q["status"] == "open"]
    if not qs:
        return ""
    return "Open side quests: " + "; ".join(
        "%s %s [%s]" % (q["id"], q["title"], ", ".join(("done: " if x["done"] else "") + x["text"] for x in q["steps"]))
        for q in qs) + "."


# ------------------------------------------------------------------------------------------------ the run-down
def rundown(t, camp):
    """What happened this session, from the log: per hero and for the party."""
    log = t.get("log") or []
    start = 0
    for i in range(len(log) - 1, -1, -1):
        if log[i].get("t") == "session" and log[i].get("n") == t["session"]:
            start = i
            break
    evs = log[start:]
    heroes = {k: {"cid": k, "name": t["chars"][k]["name"], "dmg": 0, "kills": 0, "hits": 0, "crits": 0, "nat20": 0,
                  "nat1": 0, "rolls": 0, "passed": 0, "gold": 0, "xp": 0, "items": [], "best": None, "worst": None}
              for k in t["party"] if k in t["chars"]}
    names = {h["name"]: k for k, h in heroes.items()}
    foes, places, npcs, quests, last_by = [], [], [], [], {}
    for e in evs:
        k = e.get("t")
        if k == "roll":
            h = heroes.get(e.get("cid"))
            if h:
                v = (e.get("d20") or {}).get("v")
                h["rolls"] += 1
                h["passed"] += 1 if e.get("success") else 0
                h["nat20"] += v == 20
                h["nat1"] += v == 1
                tot = e.get("total") or 0
                if h["best"] is None or tot > h["best"]["total"]:
                    h["best"] = {"total": tot, "label": e.get("label", ""), "d20": v}
                if h["worst"] is None or tot < h["worst"]["total"]:
                    h["worst"] = {"total": tot, "label": e.get("label", ""), "d20": v}
        elif k == "c_attack":
            u = str(e.get("u") or "")
            h = heroes.get(u[2:]) if u.startswith("p-") else None
            if h:
                v = (e.get("d20") or {}).get("v")
                h["hits"] += 1 if e.get("hit") else 0
                h["crits"] += 1 if e.get("crit") else 0
                h["nat20"] += v == 20
                h["nat1"] += v == 1
        elif k == "c_dmg":
            by, u = str(e.get("by") or ""), str(e.get("u") or "")
            if by.startswith("p-") and not u.startswith("p-") and by[2:] in heroes:
                heroes[by[2:]]["dmg"] += e.get("amount") or 0
                last_by[u] = by[2:]
        elif k == "c_down":
            u = str(e.get("u") or "")
            if not u.startswith("p-"):
                foes.append(e.get("name", ""))
                if last_by.get(u) in heroes:
                    heroes[last_by[u]]["kills"] += 1
        elif k == "gold":
            h = heroes.get(e.get("cid"))
            if h:
                h["gold"] += e.get("amount") or 0
        elif k == "item":
            h = heroes.get(e.get("cid"))
            if h:
                h["items"].append(e.get("name", ""))
        elif k == "travel":
            if e.get("name") and e["name"] not in places:
                places.append(e["name"])
        elif k == "npc":
            if e.get("name") and e["name"] not in npcs:
                npcs.append(e["name"])
        elif k == "quest" and e.get("kind") in ("step", "done", "new", "sub"):
            quests.append({"kind": e["kind"], "text": e.get("text", "")})
    x0 = t.get("sess_xp0") or {}
    for k, h in heroes.items():
        h["xp"] = max(0, t["chars"][k].get("xp", 0) - x0.get(k, t["chars"][k].get("xp", 0)))
        h["level"] = t["chars"][k].get("level", 1)
        h["dead"] = bool(t["chars"][k].get("dead"))
    hl = list(heroes.values())
    stars = []
    if hl:
        def top(key, label, fmt):
            h = max(hl, key=lambda x: x[key])
            if h[key] > 0:
                stars.append({"cid": h["cid"], "name": h["name"], "award": label, "why": fmt % h[key]})
        top("dmg", "Heavy hitter", "%d damage dealt")
        top("kills", "Monster bane", "%d foes beaten")
        top("nat20", "Lucky dice", "%d natural 20s")
        top("gold", "Coin magnet", "%d gold picked up")
        top("passed", "Steady hand", "%d checks passed")
        un = max(hl, key=lambda x: x["nat1"])
        if un["nat1"] > 0:
            stars.append({"cid": un["cid"], "name": un["name"], "award": "Cursed dice", "why": "%d natural 1s" % un["nat1"]})
    mins = 0
    if evs:
        mins = max(1, int(((evs[-1].get("ts") or 0) - (evs[0].get("ts") or 0)) / 60000))
    return {"heroes": hl, "foes": foes, "places": places, "npcs": npcs, "quests": quests, "stars": stars,
            "minutes": mins, "session": t["session"],
            "title": (CP.session(camp, t["session"]) or {}).get("title", "")}
