"""HTTP routes for the d20 section: /api/d20/...  Called from scores_api.py's handler.

Every request names the player by their Kevarcade browser ID (`uid`, the same secret the pass code moves between
devices). Replies are JSON. Nothing here trusts the browser with rules: it sends choices, the engine decides.
"""
import json
import os
import re
import threading
import time
import traceback
from urllib.parse import parse_qs, urlparse

from . import dice, engine as E, rules as R, spells as S, store

UID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
CID = re.compile(r"^[A-Za-z0-9_-]{6,40}$")
CFG = {"admin_key": None, "data_dir": None, "submit_score": None, "clean_name": None}
hits = {}
rolled_stats = {}          # uid -> (time, [six scores], dice detail)  (memory only: a fresh roll each visit)
MAX_CHARS = 12
_client_srd = None


class Bad(Exception):
    def __init__(self, msg="bad request", code=400):
        super().__init__(msg)
        self.msg, self.code = msg, code


def init(data_dir, admin_key, submit_score=None, clean_name=None):
    CFG.update(data_dir=data_dir, admin_key=admin_key, submit_score=submit_score, clean_name=clean_name)
    store.open_db(os.path.join(data_dir, "d20.db"))
    import storyteller
    from storyteller import ledger
    storyteller.init(data_dir)
    # The DM's cost log and caps moved into the shared storyteller (storyteller.db); copy the old ones over once.
    ledger.migrate("d20", store.con, store.lock, ("daily_cap", "player_cap", "enabled", "model"))
    from . import tables
    tables.init(CFG)


# ------------------------------------------------------------------------------------------------ helpers
RATE = int(os.environ.get("D20_RATE", "900"))     # requests a minute per address (a household shares one)


def too_many(ip, most=None):
    most = most or RATE
    now = time.time()
    rec = [t for t in hits.get(ip, []) if now - t < 60]
    rec.append(now)
    hits[ip] = rec
    if len(hits) > 5000:
        hits.clear()
    return len(rec) > most


def reply(h, code, obj):
    body = json.dumps(obj, separators=(",", ":")).encode()
    h.send_response(code)
    h.send_header("Content-Type", "application/json")
    h.send_header("Cache-Control", "no-store")
    h.send_header("Content-Length", str(len(body)))
    h.end_headers()
    try:
        h.wfile.write(body)
    except (BrokenPipeError, ConnectionResetError):
        pass


def read_body(h, limit=65536):
    n = int(h.headers.get("Content-Length", "0") or 0)
    if n <= 0 or n > limit:
        raise Bad("size")
    d = json.loads(h.rfile.read(n))
    if not isinstance(d, dict):
        raise Bad("body")
    return d


def uid_of(d):
    u = str(d.get("uid", ""))
    if not UID.match(u):
        raise Bad("uid")
    return u


def is_admin(h):
    import hmac
    k = h.headers.get("X-Admin-Key", "")
    return bool(k) and bool(CFG["admin_key"]) and hmac.compare_digest(k, CFG["admin_key"])


def clean_name(s):
    s = re.sub(r"[\x00-\x1f\x7f<>]", "", str(s)).strip()[:24]
    return s


def my_char(uid, cid):
    if not CID.match(str(cid)):
        raise Bad("character")
    c = store.get_char(cid)
    if not c or c.get("owner") != uid:
        raise Bad("That hero isn't yours.", 403)
    return c


# ------------------------------------------------------------------------------------------------ data for the page
def client_srd():
    """Everything the creation wizard and the sheet need, trimmed for the browser (cached)."""
    global _client_srd
    if _client_srd:
        return _client_srd
    lists = {}
    spells = {}
    for lst in ("cleric", "wizard", "ranger", "druid"):
        for lv in (0, 1, 2):
            for sid in R.class_spells(lst, lv):
                lists.setdefault(lst, {}).setdefault(str(lv), []).append(sid)
    want = set(x for l in lists.values() for v in l.values() for x in v)
    for L in (R.ELF_LINEAGE, R.TIEFLING_LEGACY):
        for v in L.values():
            want |= {v.get("cantrip"), v.get("l3")}
    want |= {"thaumaturgy", "minor-illusion", "mending", "prestidigitation", "speak-with-animals", "druidcraft",
             "dancing-lights", "hellish-rebuke"}
    for sid in want:
        if not sid or sid not in R.SPELLS:
            continue
        sp = R.SPELLS[sid]
        f = S.fx(sid) or {}
        spells[sid] = {"name": sp["name"], "lv": sp["level"], "school": sp["school"], "time": sp.get("time", ""),
                       "range": sp.get("range", ""), "dur": sp.get("dur", ""), "conc": sp["conc"],
                       "ritual": sp["ritual"], "text": sp["text"][:700], "higher": (sp.get("higher") or "")[:300],
                       "fx": f.get("kind") or "", "ftime": f.get("time") or ""}
    items = {}
    for k, v in R.ITEMS.items():
        items[k] = {"n": v["name"], "k": v["kind"], "c": v.get("cost", 0), "w": v.get("weight", 0),
                    "t": (v.get("text") or "")[:400]}
        for f in ("dmg", "dtype", "props", "mastery", "cat", "wkind", "range", "ac", "dex", "rarity", "attune",
                  "use", "magic", "versatile", "str_req", "stealth_dis"):
            if f in v:
                items[k][f] = v[f]
    classes = {}
    for k, v in R.CLASSES.items():
        classes[k] = {kk: v[kk] for kk in ("name", "hd", "saves", "primary", "skill_n", "skill_list", "weapons",
                                           "armor", "masteries", "array", "sub", "features", "blurb")}
        classes[k]["kits"] = {kk: {"label": kv.get("label", ""), "gold": kv["gold"],
                                   "items": [[i, n] for i, n in kv["items"]]} for kk, kv in v["kits"].items()}
        if v.get("caster"):
            C = v["caster"]
            classes[k]["caster"] = {"abil": C["abil"], "list": C["list"], "cantrips": C["cantrips"],
                                    "prepared": C["prepared"], "book": C.get("book"),
                                    "slots": {str(a): {str(b): c for b, c in s.items()} for a, s in C["slots"].items()}}
    _client_srd = {
        "attribution": R.SRD_ATTRIBUTION, "version": R.SRD["version"], "abil": R.ABIL, "abil_name": R.ABIL_NAME,
        "skills": R.SKILLS, "skill_name": R.SKILL_NAME, "species": R.SPECIES, "trait_text": R.TRAIT_TEXT,
        "dragons": R.DRAGONS, "elf": R.ELF_LINEAGE, "gnome": R.GNOME_LINEAGE, "tiefling": R.TIEFLING_LEGACY,
        "giant": R.GIANT_BOON, "backgrounds": R.BACKGROUNDS, "feats": R.FEATS, "classes": classes,
        "feature_text": R.FEATURE_TEXT, "lists": lists, "spells": spells, "items": items,
        "point_cost": R.POINT_COST, "array": R.STANDARD_ARRAY, "xp": R.XP_LEVELS, "max_level": R.MAX_LEVEL,
        "conditions": R.CONDITIONS, "premade": R.PREMADE, "resources": {k: v[0] for k, v in R.RESOURCES.items()},
    }
    return _client_srd


# ------------------------------------------------------------------------------------------------ routes
def handle(h):
    """Entry point from scores_api.py. Returns True when it handled the request."""
    url = urlparse(h.path)
    parts = url.path.strip("/").split("/")
    if parts[:2] != ["api", "d20"]:
        return False
    ip = h.headers.get("X-Real-IP") or h.client_address[0]
    route = "/".join(parts[2:])
    try:
        if too_many(ip):
            raise Bad("Slow down a little.", 429)
        if h.command == "GET":
            q = {k: v[0] for k, v in parse_qs(url.query).items()}
            fn = GET.get(route)
            if not fn:
                raise Bad("not found", 404)
            reply(h, 200, fn(h, q))
        elif h.command == "POST":
            fn = POST.get(route)
            if not fn:
                raise Bad("not found", 404)
            d = read_body(h)
            reply(h, 200, fn(h, d))
        else:
            raise Bad("not found", 404)
    except Bad as e:
        reply(h, e.code, {"error": e.msg})
    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as e:
        traceback.print_exc()
        reply(h, 400, {"error": "bad request"})
    except Exception:
        traceback.print_exc()
        reply(h, 500, {"error": "Something went wrong on the server. Try again."})
    return True


def g_srd(h, q):
    return client_srd()


def g_me(h, q):
    uid = str(q.get("uid", ""))
    if not UID.match(uid):
        raise Bad("uid")
    from . import tables
    return {"name": store.get_name(uid), "chars": [E.sheet(c) for c in store.chars_of(uid)],
            "tables": store.tables_of(uid), "dm": tables.dm_status(uid)}


def p_name(h, d):
    uid = uid_of(d)
    n = clean_name(d.get("name", ""))
    if len(n) < 2:
        raise Bad("Pick a name with at least 2 letters.")
    store.set_name(uid, n)
    return {"name": n}


def p_roll_stats(h, d):
    """Roll 4d6, drop the lowest, six times. The scores are kept on the server so creation must use them."""
    uid = uid_of(d)
    sets = []
    for _ in range(6):
        r = [dice.RNG.die(6) for _ in range(4)]
        keep = sorted(r, reverse=True)[:3]
        sets.append({"dice": r, "total": sum(keep)})
    rolled_stats[uid] = (time.time(), [s["total"] for s in sets])
    if len(rolled_stats) > 5000:
        for k in [k for k, v in rolled_stats.items() if time.time() - v[0] > 86400]:
            rolled_stats.pop(k, None)
    return {"sets": sets}


def _new_char(uid, c):
    if store.count_chars(uid) >= MAX_CHARS:
        raise Bad("You have %d heroes already. Retire one to make room." % MAX_CHARS)
    c["id"] = store.new_id(8)
    c["owner"] = uid
    c["status"] = "active"
    c["created"] = store.now_ms()
    c["hardcore"] = False
    store.save_char(c, uid)
    return {"char": E.sheet(c)}


def p_create(h, d):
    uid = uid_of(d)
    spec = d.get("spec")
    if not isinstance(spec, dict):
        raise Bad("spec")
    rolled = None
    if (spec.get("abilities") or {}).get("method") == "rolled":
        got = rolled_stats.get(uid)
        if not got:
            raise Bad("Roll your scores first.")
        rolled = got[1]
    try:
        c = R.build(spec, rolled)
    except R.BuildError as e:
        raise Bad(str(e))
    return _new_char(uid, c)


def p_preview(h, d):
    """Build a hero from the wizard's choices without saving it: the sheet, or the reason it isn't valid yet."""
    uid = uid_of(d)
    spec = d.get("spec")
    if not isinstance(spec, dict):
        raise Bad("spec")
    rolled = None
    if (spec.get("abilities") or {}).get("method") == "rolled":
        got = rolled_stats.get(uid)
        rolled = got[1] if got else None
    try:
        c = R.build(spec, rolled)
    except R.BuildError as e:
        return {"ok": False, "error": str(e)}
    c["id"], c["owner"] = "preview", uid
    return {"ok": True, "char": E.sheet(c)}


def p_premade(h, d):
    uid = uid_of(d)
    i = int(d.get("i", -1))
    if not 0 <= i < len(R.PREMADE):
        raise Bad("premade")
    name = clean_name(d.get("name", "")) or None
    return _new_char(uid, R.premade(i, name))


def p_retire(h, d):
    uid = uid_of(d)
    c = my_char(uid, d.get("id"))
    if c.get("table"):
        from . import tables
        if tables.char_busy(c):
            raise Bad("%s is in the middle of a game. Leave that table first." % c["name"])
    c["status"] = "retired"
    store.save_char(c)
    return {"ok": True}


def p_look(h, d):
    uid = uid_of(d)
    c = my_char(uid, d.get("id"))
    c["look"] = R.clean_look(d.get("look") or {}, c["species"])
    store.save_char(c)
    from . import tables
    t = tables.table_of_char(c)
    if t:   # the table keeps its own copy of the hero: show the new look and dice there too
        with tables.locked(t):
            t["chars"][c["id"]]["look"] = dict(c["look"])
            tables.push(t, [])     # saves the table's copy too
        return {"char": E.sheet(t["chars"][c["id"]])}
    return {"char": E.sheet(c)}


def p_practice(h, d):
    """A practice roll from the character sheet: no consequences, just for fun and testing the dice."""
    uid = uid_of(d)
    c = my_char(uid, d.get("id"))
    kind, key = d.get("kind"), d.get("key")
    if kind == "skill" and key in R.SKILLS or kind in ("ability", "save") and key in R.ABIL:
        r = E.d20_test(c, kind, key)
    elif kind == "attack":
        a = next((x for x in R.derive(c)["attacks"] if x["id"] == key), None)
        if not a:
            raise Bad("attack")
        roll = dice.d20(0, luck=c["species"] == "halfling")
        dmg = dice.roll(a["dmg"] if "d" in a["dmg"] else a["dmg"], crit=roll["v"] >= (19 if c["cls"] == "fighter"
                                                                                       and c["level"] >= 3 else 20))
        r = {"kind": "attack", "label": a["name"], "d20": roll, "mod": a["bonus"], "total": roll["v"] + a["bonus"],
             "dmg": dmg, "dtype": a["dtype"]}
    elif kind == "dice" and dice.valid(str(key)):
        r = {"kind": "dice", "label": key, "roll": dice.roll(key)}
    else:
        raise Bad("roll")
    st = c.setdefault("stats", {})
    if r.get("d20", {}).get("v") == 20:
        st["practice20"] = st.get("practice20", 0) + 1
        store.save_char(c)
    return {"roll": r}


def p_levelup(h, d):
    uid = uid_of(d)
    c = my_char(uid, d.get("id"))
    from . import tables
    t = tables.table_of_char(c)
    if t and t.get("combat"):
        raise Bad("Finish the fight first, then level up.")
    info = R.level_up_info(c)
    if not info:
        raise Bad("No level-up is due.")
    hp_roll = None
    roll = None
    if d.get("hp") == "roll":
        roll = dice.roll("1d%d" % info["hd"])
        hp_roll = roll["total"]
    try:
        R.apply_level_up(c, d.get("choice") or {}, hp_roll)
    except R.BuildError as e:
        raise Bad(str(e))
    if t:
        tables.char_changed(t, c, "levelup", {"level": c["level"]})
    else:
        store.save_char(c)
    return {"char": E.sheet(c), "roll": roll, "level": c["level"]}


def p_prepare(h, d):
    """Change prepared spells. Allowed when not in combat; the table only lets you after a Long Rest."""
    uid = uid_of(d)
    c = my_char(uid, d.get("id"))
    from . import tables
    t = tables.table_of_char(c)
    if t and not c.get("can_prepare", True):
        raise Bad("You can change prepared spells after a Long Rest.")
    if t and t.get("combat"):
        raise Bad("Not during a fight.")
    sp = c.get("spells")
    if not sp:
        raise Bad("No spells to prepare.")
    C = R.CLASSES[c["cls"]]["caster"]
    want = list(dict.fromkeys(d.get("prepared") or []))
    n = C["prepared"][min(c["level"], R.MAX_LEVEL)]
    maxl = max(C["slots"][min(c["level"], R.MAX_LEVEL)])
    pool = sp["book"] if c["cls"] == "wizard" else [s for l in range(1, maxl + 1) for s in R.class_spells(C["list"], l)]
    if len(want) != n or not all(w in pool and w not in sp.get("always", []) for w in want):
        raise Bad("Prepare exactly %d spells you have." % n)
    sp["prepared"] = want
    if t:
        tables.char_changed(t, c, "prepare", {})
    else:
        store.save_char(c)
    return {"char": E.sheet(c)}


def p_equip(h, d):
    uid = uid_of(d)
    c = my_char(uid, d.get("id"))
    from . import tables
    t = tables.table_of_char(c)
    if t and t.get("combat"):
        raise Bad("No time to change armour mid-fight!")
    what, iid = d.get("slot"), d.get("item")
    if what not in ("armor", "shield"):
        raise Bad("slot")
    if iid:
        it = R.ITEMS.get(iid, {})
        if E.item_count(c, iid) < 1 or it.get("kind") != "armor" or (it["cat"] == "shield") != (what == "shield"):
            raise Bad("You can't wear that.")
    c["equip"][what] = iid or None
    if t:
        tables.char_changed(t, c, "equip", {})
    else:
        store.save_char(c)
    return {"char": E.sheet(c)}


def g_hall(h, q):
    from . import hall
    return hall.hall()


def g_graveyard(h, q):
    from . import hall
    return hall.graveyard()


# ------------------------------------------------------------------------------------------------ tables
def _table(d, uid):
    from . import tables
    tid = str(d.get("table", ""))
    if not CID.match(tid):
        raise Bad("table")
    t = tables.get(tid)
    if not t:
        raise Bad("That table has gone.", 404)
    if not tables.seat_of(t, uid):
        raise Bad("You're not at this table.", 403)
    return t


def _player_name(uid, d):
    n = store.get_name(uid) or clean_name(d.get("name", ""))
    if not n:
        raise Bad("Pick a player name first.")
    if not store.get_name(uid):
        store.set_name(uid, n)
    return n


def _wrap(fn):
    try:
        return fn()
    except ValueError as e:
        raise Bad(str(e))


def g_campaigns(h, q):
    from . import campaign
    import os
    from . import dm
    return {"campaigns": campaign.listing(), "ready": bool(os.environ.get("ANTHROPIC_API_KEY")) or dm.fake()}


def p_table_new(h, d):
    from . import tables
    uid = uid_of(d)
    name = _player_name(uid, d)
    mode = d.get("mode") if d.get("mode") in ("solo", "party") else "solo"
    chars = [str(x) for x in (d.get("chars") or [])][:4]
    t = _wrap(lambda: tables.new_table(uid, name, mode, str(d.get("campaign", "")), chars,
                                       tone=d.get("tone", "family"), hardcore=bool(d.get("hardcore"))))
    if mode == "solo":
        _wrap(lambda: tables.start_session(t, uid))
    return {"table": t["id"], "code": t["code"]}


def p_table_join(h, d):
    from . import tables
    uid = uid_of(d)
    name = _player_name(uid, d)
    t = _wrap(lambda: tables.join(uid, name, d.get("code", ""), str(d.get("cid", ""))))
    return {"table": t["id"], "code": t["code"]}


def _tact(name):
    def fn(h, d):
        from . import tables
        uid = uid_of(d)
        t = _table(d, uid)
        if name == "start":
            _wrap(lambda: tables.start_session(t, uid))
        elif name == "act":
            _wrap(lambda: tables.act(t, uid, d.get("text", ""), d.get("cid")))
        elif name == "agree":
            _wrap(lambda: tables.agree(t, uid, str(d.get("with", "")), d.get("cid")))
        elif name == "go":
            _wrap(lambda: tables.go_now(t, uid))
        elif name == "choose":
            _wrap(lambda: tables.choose(t, uid, int(d.get("i", -1)), d.get("cid")))
        elif name == "roll":
            _wrap(lambda: tables.roll(t, uid, str(d.get("id", ""))))
        elif name == "pass":
            _wrap(lambda: tables.pass_spot(t, uid))
        elif name == "cast":
            _wrap(lambda: tables.cast_outside(t, uid, str(d.get("cid")), str(d.get("spell", "")),
                                              [str(x) for x in (d.get("targets") or [])][:5], d.get("opt")))
        elif name == "use":
            _wrap(lambda: tables.use_item(t, uid, str(d.get("cid")), str(d.get("item", "")), d.get("target")))
        elif name == "combat":
            data = d.get("data") if isinstance(d.get("data"), dict) else {}
            _wrap(lambda: tables.combat_act(t, uid, str(d.get("act", "")), data))
        elif name == "resume":
            _wrap(lambda: tables.resume(t, uid))
        elif name == "leave":
            _wrap(lambda: tables.leave(t, uid))
        elif name == "tone":
            with tables.locked(t):
                if t["owner"] != uid or t["status"] not in ("lobby", "between"):
                    raise Bad("Only the table's host can change the tone, between sessions.")
                t["tone"] = "dark" if d.get("tone") == "dark" else "family"
                tables.push(t, [{"t": "system", "text": "The tone is now %s." % (
                    "darker" if t["tone"] == "dark" else "family-friendly")}])
        return {"ok": True}
    return fn


def g_sync(h, q):
    from . import tables
    uid = str(q.get("uid", ""))
    if not UID.match(uid):
        raise Bad("uid")
    t = _table({"table": q.get("table")}, uid)
    try:
        since, ver, wait = int(q.get("since", 0)), int(q.get("ver", -1)), int(q.get("wait", 15000))
    except ValueError:
        raise Bad("numbers")
    return _wrap(lambda: tables.sync(t, uid, since, ver, wait))


def g_admin_usage(h, q):
    if not is_admin(h):
        raise Bad("admin only", 403)
    from . import dm, tables
    import os
    s = store.usage_summary(int(q.get("days", 14)))
    s["caps"] = dm.caps()
    s["model"] = dm.model()
    s["key"] = bool(os.environ.get("ANTHROPIC_API_KEY"))
    s["fake"] = dm.fake()
    s["today"] = dm.today()
    s["spent_today"] = round(store.spent(dm.today()), 4)
    s["prices"] = dm.PRICES.get(dm.model(), dm.FALLBACK_PRICE)
    with tables._glock:
        live = list(tables.LIVE.values())
    s["live"] = [{"title": t["title"], "code": t["code"], "mode": t["mode"], "status": t["status"],
                  "session": t["session"], "players": [x["name"] for x in t["seats"]], "busy": bool(t.get("busy")),
                  "paused": (t.get("paused") or {}).get("reason")} for t in live]
    return s


def p_admin_settings(h, d):
    if not is_admin(h):
        raise Bad("admin only", 403)
    from storyteller import ledger
    for k, lo, hi in (("daily_cap", 0, 500), ("player_cap", 0, 100)):
        if k in d:
            v = float(d[k])
            if not lo <= v <= hi:
                raise Bad("%s must be %s to %s" % (k, lo, hi))
            ledger.set_setting("d20." + k, v)
    if "enabled" in d:
        ledger.set_setting("d20.enabled", bool(d["enabled"]))
    if d.get("model"):
        m = str(d["model"])
        if not re.match(r"^claude-[a-z0-9.-]{3,40}$", m):
            raise Bad("model")
        ledger.set_setting("d20.model", m)
    from . import dm
    return {"caps": dm.caps(), "model": dm.model()}


GET = {"srd": g_srd, "me": g_me, "hall": g_hall, "graveyard": g_graveyard, "campaigns": g_campaigns,
       "sync": g_sync, "admin/usage": g_admin_usage}
POST = {"name": p_name, "roll-stats": p_roll_stats, "char/create": p_create, "char/premade": p_premade, "char/preview": p_preview,
        "char/retire": p_retire, "char/look": p_look, "char/practice": p_practice, "char/levelup": p_levelup,
        "char/prepare": p_prepare, "char/equip": p_equip, "table/new": p_table_new, "table/join": p_table_join,
        "admin/settings": p_admin_settings}
for _n in ("start", "act", "choose", "roll", "pass", "cast", "use", "combat", "resume", "leave", "tone", "agree", "go"):
    POST["table/" + _n] = _tact(_n)


def register(get=None, post=None):
    GET.update(get or {})
    POST.update(post or {})
