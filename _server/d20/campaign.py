"""Campaign files: _server/d20/campaigns/*.json. Drop a new file in and it shows up (no restart needed).

Check a file before uploading it:   python3 -m d20.campaign _server/d20/campaigns/my-campaign.json
(run from the _server folder). The format is described in _server/d20/README.md.
"""
import json
import os
import sys

from . import rules as R

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "campaigns")
_cache = {}
KINDS = {"village", "ford", "forest", "hollow", "camp", "tower", "marsh", "chapel", "road", "cave", "ruin",
         "castle", "town", "tavern", "hills", "mountain", "coast", "dungeon", "farm", "bridge", "lake"}
SCENES = {"village", "ford", "forest", "hollow", "camp", "tower", "marsh", "chapel", "road", "cave", "ruin",
          "castle", "town", "tavern", "interior", "hills", "mountain", "coast", "dungeon", "farm", "bridge", "lake",
          "river"}


def files():
    try:
        return sorted(f for f in os.listdir(DIR) if f.endswith(".json"))
    except OSError:
        return []


def load(cid):
    """Load a campaign by id (cached until the file changes). Raises KeyError if missing or invalid."""
    path = os.path.join(DIR, cid + ".json")
    if not os.path.exists(path) or "/" in cid or "\\" in cid:
        raise KeyError(cid)
    mt = os.path.getmtime(path)
    hit = _cache.get(cid)
    if hit and hit[0] == mt:
        return hit[1]
    with open(path, encoding="utf-8") as f:
        c = json.load(f)
    open_sessions(c)
    probs = validate(c)
    if probs:
        raise KeyError("%s has problems: %s" % (cid, "; ".join(probs[:5])))
    index(c)
    _cache[cid] = (mt, c)
    return c


def listing():
    out = []
    for f in files():
        cid = f[:-5]
        try:
            c = load(cid)
        except (KeyError, ValueError, OSError):
            continue
        out.append({"id": c["id"], "title": c["title"], "blurb": c["blurb"], "levels": c["levels"],
                    "players": c.get("players", [1, 4]), "sessions": c["sessions_n"],
                    "minutes": c.get("minutes", ""), "tone": c.get("tone", "family"),
                    "open": is_open(c)})
    return out


def is_open(c):
    return c.get("style") == "open"


def open_sessions(c):
    """An open campaign has no fixed plot: give it plain chapters, each one a single open scene. The DM names each
    chapter (set_chapter) after what the party chases; the party starts each chapter wherever it ended the last."""
    if not is_open(c) or c.get("sessions"):
        return
    n = int(c.get("sessions_n") or 6)
    lv = c.get("levels") or [1, 3]
    start = next((l["id"] for l in c.get("map", {}).get("locations", []) if l.get("start")), None)
    c["sessions"] = [{"n": i + 1, "title": "Chapter %d" % (i + 1),
                      "level": min(lv[1], lv[0] + (i * (lv[1] - lv[0] + 1)) // n),
                      "start": start if i == 0 else None, "goal": "Follow whichever thread you choose.",
                      "summary": "Open play.",
                      "scenes": [{"id": "open-%d" % (i + 1), "title": "Where the road leads", "where": start,
                                  "setup": "Open play: the heroes choose what to chase. Use the threads.", "next": []}]}
                     for i in range(n)]
    c["sessions_n"] = n


def index(c):
    c["_scenes"] = {}
    for s in c["sessions"]:
        for sc in s["scenes"]:
            c["_scenes"][sc["id"]] = dict(sc, session=s["n"])
    c["_adj"] = {}
    for a, b in c["map"]["paths"]:
        c["_adj"].setdefault(a, set()).add(b)
        c["_adj"].setdefault(b, set()).add(a)


def validate(c):
    """A list of problems (empty if the file is good)."""
    p = []
    for k in ("id", "title", "blurb", "goal", "premise", "map", "locations", "npcs", "sessions", "endings"):
        if k not in c:
            p.append("missing '%s'" % k)
    if p:
        return p
    locs = {l["id"] for l in c["map"].get("locations", [])}
    for l in c["map"].get("locations", []):
        if l.get("kind") not in KINDS:
            p.append("map location %s: kind '%s' should be one of %s" % (l["id"], l.get("kind"), sorted(KINDS)))
        if not (0 <= l.get("x", -1) <= c["map"].get("w", 100) and 0 <= l.get("y", -1) <= c["map"].get("h", 70)):
            p.append("map location %s is off the map" % l["id"])
    if sum(1 for l in c["map"]["locations"] if l.get("start")) != 1:
        p.append("exactly one map location needs \"start\": true")
    for a, b in c["map"].get("paths", []):
        if a not in locs or b not in locs:
            p.append("path %s-%s names an unknown location" % (a, b))
    for lid, l in c["locations"].items():
        if lid not in locs:
            p.append("location %s isn't on the map" % lid)
        sc = (l.get("art") or {}).get("scene")
        if sc and sc not in SCENES:
            p.append("location %s: art scene '%s' should be one of %s" % (lid, sc, sorted(SCENES)))
    for nid, n in c["npcs"].items():
        for k in ("name", "motive", "secret", "attitude"):
            if k not in n:
                p.append("npc %s missing %s" % (nid, k))
        if n.get("attitude") not in ("friendly", "indifferent", "hostile"):
            p.append("npc %s attitude must be friendly, indifferent or hostile" % nid)
    for eid, e in c.get("encounters", {}).items():
        for m in e.get("monsters", []):
            if m["id"] not in R.MONSTERS:
                p.append("encounter %s: '%s' isn't an SRD monster id" % (eid, m["id"]))
            if "surrender" in m and not (isinstance(m["surrender"], (int, float)) and 0 < m["surrender"] < 1):
                p.append("encounter %s: surrender must be a fraction like 0.5" % eid)
            n = m.get("n")
            if not (isinstance(n, int) or (isinstance(n, list) and len(n) == 4 and all(isinstance(x, int) for x in n))):
                p.append("encounter %s: n must be a number or 4 numbers (for 1-4 heroes)" % eid)
    for lid, l in c.get("loot", {}).items():
        for it in l.get("items", []):
            if it[0] not in R.ITEMS:
                p.append("loot %s: '%s' isn't an item id" % (lid, it[0]))
    ids = set()
    for s in c["sessions"]:
        for sc in s.get("scenes", []):
            if sc["id"] in ids:
                p.append("scene id %s is used twice" % sc["id"])
            ids.add(sc["id"])
            if sc.get("where") not in locs:
                p.append("scene %s: where '%s' isn't on the map" % (sc["id"], sc.get("where")))
            for k in ("encounter", "optional_encounter"):
                if sc.get(k) and sc[k] not in c.get("encounters", {}):
                    p.append("scene %s: unknown encounter %s" % (sc["id"], sc[k]))
            for lt in sc.get("loot", []):
                if lt not in c.get("loot", {}):
                    p.append("scene %s: unknown loot %s" % (sc["id"], lt))
            for n in sc.get("npcs", []):
                if n not in c["npcs"]:
                    p.append("scene %s: unknown npc %s" % (sc["id"], n))
            for f in sc.get("flags", []):
                if f not in c.get("flags", {}):
                    p.append("scene %s: unknown flag %s" % (sc["id"], f))
    for s in c["sessions"]:
        for sc in s.get("scenes", []):
            for nx in sc.get("next", []):
                if nx not in ids:
                    p.append("scene %s: next '%s' isn't a scene" % (sc["id"], nx))
    for tid, th in c.get("threads", {}).items():
        for k in ("title", "hook", "truth", "clock"):
            if k not in th:
                p.append("thread %s missing %s" % (tid, k))
        for w in th.get("where", []):
            if w not in locs:
                p.append("thread %s: where '%s' isn't on the map" % (tid, w))
        for n in th.get("npcs", []):
            if n not in c["npcs"]:
                p.append("thread %s: unknown npc %s" % (tid, n))
        for e in th.get("encounters", []):
            if e not in c.get("encounters", {}):
                p.append("thread %s: unknown encounter %s" % (tid, e))
        for lt in th.get("loot", []):
            if lt not in c.get("loot", {}):
                p.append("thread %s: unknown loot %s" % (tid, lt))
    if is_open(c) and not c.get("threads"):
        p.append("an open campaign needs some threads")
    if len(c["sessions"]) != c.get("sessions_n", len(c["sessions"])):
        p.append("sessions_n doesn't match the number of sessions")
    if not c["endings"]:
        p.append("needs at least one ending")
    return p


# ------------------------------------------------------------------------------------------------ helpers
def start_location(c):
    return next(l["id"] for l in c["map"]["locations"] if l.get("start"))


def session(c, n):
    for s in c["sessions"]:
        if s["n"] == n:
            return s
    return None


def scene(c, sid):
    return c["_scenes"].get(sid)


def encounter_monsters(c, eid, party_size):
    """[(monster id, count)] for this party size (1-4)."""
    e = c["encounters"][eid]
    out = []
    i = max(1, min(4, party_size)) - 1
    for m in e["monsters"]:
        n = m["n"][i] if isinstance(m["n"], list) else m["n"]
        if n > 0:
            out.append((m["id"], n))
    return out


def encounter_surrender(c, eid):
    return {m["id"]: m["surrender"] for m in c["encounters"][eid]["monsters"] if m.get("surrender")}


def connected(c, a, b):
    return b in c["_adj"].get(a, set())


def public_map(c, visited, at):
    """The map as players see it: visited places and their neighbours; the rest is hidden."""
    seen = set(visited) | {at}
    near = set()
    for v in seen:
        near |= c["_adj"].get(v, set())
    show = seen | near
    m = c["map"]
    return {"title": m.get("title", ""), "w": m.get("w", 100), "h": m.get("h", 70), "features": m.get("features", []),
            "locations": [dict(l, seen=l["id"] in seen) for l in m["locations"] if l["id"] in show],
            "paths": [[a, b] for a, b in m["paths"] if a in show and b in show], "at": at}


def dm_text(c):
    """The campaign as the DM reads it (everything, including secrets), minus internal indexes."""
    d = {k: v for k, v in c.items() if not k.startswith("_")}
    return json.dumps(d, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    for path in sys.argv[1:]:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        open_sessions(data)
        probs = validate(data)
        print(path + ":", "OK" if not probs else "\n  " + "\n  ".join(probs))
