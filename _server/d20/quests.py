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
    if camp.get("style") == "open":
        ch = chapter(t) or {}
        main = {"id": "main", "kind": "main", "title": ch.get("goal") or "Pick a thread and follow it.",
                "name": ch.get("title", ""), "status": "done" if t["status"] in ("between", "finished") else "open",
                "steps": [], "hidden": 0}
        side_ = [q for q in _side(t)]
        return [main] + threads_public(t, camp) + side_
    return [main_quest(t, camp)] + _side(t)


def _side(t):
    side = [{"id": q["id"], "kind": "side", "title": q["title"], "status": q["status"], "giver": q.get("giver", ""),
             "steps": [{"text": x["text"], "done": x["done"]} for x in q["steps"]]}
            for q in t.get("quests") or []]
    side.sort(key=lambda q: q["status"] != "open")
    return side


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


# ------------------------------------------------------------------------------------------------ open campaigns
# An open campaign has a setting and threads instead of a fixed plot. Each thread is a loose end the heroes can pick
# up (or ignore): the DM reveals it, the party pursues it, it develops and twists with their choices, and the DM can
# spin new threads from what the players chase. Threads nobody touched in a chapter move on by themselves between
# chapters (their `clock`), so the world doesn't wait for the heroes.
T_STATUS = ("hidden", "known", "active", "done", "failed")
MAX_NOTES = 8
MAX_NEW = 6


def threads(t, camp):
    th = t.get("threads")
    if th is None:
        th = t["threads"] = {}
    for k, v in (camp.get("threads") or {}).items():
        if k not in th:
            th[k] = {"status": "known" if v.get("known") else "hidden", "stage": 0, "notes": [], "touched": 0}
    return th


def _tinfo(t, camp, k):
    v = (camp.get("threads") or {}).get(k)
    s = t["threads"][k]
    if v:
        return v["title"], v.get("hook", "")
    return s.get("title", k), s.get("hook", "")


def thread_tool(t, a, ctx):
    """DM tool `thread`. action: reveal | pursue | develop | advance | resolve | fail | new."""
    camp, ev = ctx["camp"], ctx["ev"]
    th = threads(t, camp)
    act = a.get("action")
    if act == "new":
        title = _clean(a.get("title"), 70)
        hook = _clean(a.get("hook"), 200)
        if not title or not hook:
            return False, "A new thread needs a title and a hook (what the heroes have noticed or taken on).", False
        if len([k for k in th if k.startswith("x-")]) >= MAX_NEW:
            return False, "Enough new threads: tie some off first.", False
        k = "x-%d" % (len([k for k in th if k.startswith("x-")]) + 1)
        th[k] = {"status": "active", "stage": 0, "notes": [], "touched": t["session"], "title": title, "hook": hook,
                 "truth": _clean(a.get("truth"), 300), "clock": [_clean(x, 160) for x in (a.get("clock") or [])[:4]]}
        ev.append({"t": "quest", "kind": "new", "quest": k, "text": title})
        return True, "New thread %s: %s." % (k, title), False
    k = str(a.get("id") or "").strip()
    if k not in th:
        low = k.lower()
        k = next((x for x in th if _tinfo(t, camp, x)[0].lower() == low), None)
    if not k:
        return False, "No such thread. Threads: %s." % ", ".join(
            "%s (%s)" % (x, _tinfo(t, camp, x)[0]) for x in th), False
    s = th[k]
    title = _tinfo(t, camp, k)[0]
    s["touched"] = t["session"]
    note = _clean(a.get("note"), 160)
    if act in ("reveal", "pursue"):
        if s["status"] in ("done", "failed"):
            return False, "That thread is finished.", False
        was = s["status"]
        s["status"] = "active" if act == "pursue" else ("known" if was == "hidden" else was)
        if note:
            s["notes"] = (s["notes"] + [note])[-MAX_NOTES:]
        if was == "hidden":
            ev.append({"t": "quest", "kind": "new", "quest": k, "text": title})
        elif note:
            ev.append({"t": "quest", "kind": "sub", "quest": k, "text": note, "title": title})
        return True, "Thread %s is %s." % (k, s["status"]), False
    if act in ("develop", "advance"):
        if s["status"] in ("done", "failed"):
            return False, "That thread is finished.", False
        if not note:
            return False, "Say what changed (note), in a line the players can read.", False
        if s["status"] == "hidden":
            s["status"] = "known"
        if act == "advance":
            clock = ((camp.get("threads") or {}).get(k) or s).get("clock") or []
            s["stage"] = min(s["stage"] + 1, max(0, len(clock) - 1))
        s["notes"] = (s["notes"] + [note])[-MAX_NOTES:]
        ev.append({"t": "quest", "kind": "sub", "quest": k, "text": note, "title": title})
        return True, "Noted%s." % (" (clock stage %d)" % s["stage"] if act == "advance" else ""), False
    if act in ("resolve", "fail"):
        s["status"] = "done" if act == "resolve" else "failed"
        if note:
            s["notes"] = (s["notes"] + [note])[-MAX_NOTES:]
        ev.append({"t": "quest", "kind": "done" if act == "resolve" else "fail", "quest": k, "text": title})
        return True, "Thread %s %s." % (k, s["status"]), False
    return False, "action must be reveal, pursue, develop, advance, resolve, fail or new.", False


def chapter_tool(t, a, ctx):
    title = _clean(a.get("title"), 60)
    goal = _clean(a.get("goal"), 160)
    if not title or not goal:
        return False, "Give the chapter a title and a goal.", False
    t["chapter"] = {"title": title, "goal": goal, "n": t["session"]}
    ctx["ev"].append({"t": "chapter", "n": t["session"], "title": title, "goal": goal})
    return True, "Chapter set.", False


def chapter(t):
    ch = t.get("chapter") or {}
    return ch if ch.get("n") == t["session"] else None


def threads_public(t, camp):
    th = threads(t, camp)
    out = []
    order = {"active": 0, "known": 1, "done": 2, "failed": 3}
    for k, s in sorted(th.items(), key=lambda kv: order.get(kv[1]["status"], 9)):
        if s["status"] == "hidden":
            continue
        title, hook = _tinfo(t, camp, k)
        out.append({"id": k, "kind": "thread", "title": title, "hook": hook,
                    "status": {"active": "open", "known": "lead"}.get(s["status"], s["status"]),
                    "steps": [{"text": n, "done": True} for n in s["notes"]]})
    return out


def threads_brief(t, camp):
    th = threads(t, camp)
    lines = []
    for k, s in th.items():
        v = (camp.get("threads") or {}).get(k) or s
        clock = v.get("clock") or []
        now = clock[s["stage"]] if clock and s["stage"] < len(clock) else ""
        lines.append("%s \"%s\" [%s, clock %d/%d%s]%s" % (
            k, v.get("title", k), s["status"], s["stage"], max(0, len(clock) - 1),
            (": " + now) if now else "", (" notes: " + " | ".join(s["notes"][-4:])) if s["notes"] else ""))
        if k.startswith("x-") and s.get("truth"):
            lines[-1] += " truth: " + s["truth"]
    return "THREADS (status, how far each has gone if left alone): " + "; ".join(lines) + "."


def world_turns(t, camp):
    """Between chapters: threads the heroes knew about but left alone move on. Returns [{title, text}]."""
    out = []
    for k, s in threads(t, camp).items():
        if s["status"] not in ("known", "active") or s.get("touched", 0) >= t["session"]:
            continue
        v = (camp.get("threads") or {}).get(k) or s
        clock = v.get("clock") or []
        if s["stage"] + 1 < len(clock):
            s["stage"] += 1
            s["notes"] = (s["notes"] + ["⏳ " + clock[s["stage"]]])[-MAX_NOTES:]
            out.append({"id": k, "title": v.get("title", k), "text": clock[s["stage"]]})
    return out
