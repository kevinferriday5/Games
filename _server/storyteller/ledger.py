"""The cost log and the spending caps, in ~/game-data/storyteller.db.

Every Claude call any game makes is one row in `usage` (app, kind, model, tokens, $ cost, who it was for).
Caps are per UK day: a site-wide cap over every game, a cap per game, and a cap per player per game.
Settings are namespaced: 'site.daily_cap', '<app>.daily_cap', '<app>.player_cap', '<app>.enabled', '<app>.model'.
"""
import json
import sqlite3
import threading
import time

from . import claude

lock = threading.Lock()
con = None
path = None
APPS = {}       # app -> {"title", "daily", "player", "model", "admin", "names"}
SITE_DEFAULT = 8.0


def open_db(p):
    global con, path
    with lock:
        if con is not None and path == p:
            return
        con = sqlite3.connect(p, check_same_thread=False)
        path = p
        con.execute("PRAGMA journal_mode=WAL")
        con.executescript("""
CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, day TEXT, app TEXT, ref TEXT,
  uid TEXT, kind TEXT, model TEXT, inp INTEGER, out INTEGER, cw INTEGER, cr INTEGER, cost REAL, ms INTEGER,
  ok INTEGER, note TEXT);
CREATE INDEX IF NOT EXISTS usage_day ON usage(day, app, uid);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS jobs(name TEXT, day TEXT, ts INTEGER, ok INTEGER, note TEXT, PRIMARY KEY(name, day));
""")
        con.commit()


def now_ms():
    return int(time.time() * 1000)


def register(app, title, daily=1.0, player=0.25, model=None, admin=None, names=None):
    """A game that uses Claude. daily/player are the default caps in $ per UK day; names(uids) -> {uid: name}."""
    APPS[app] = {"title": title, "daily": daily, "player": player, "model": model or claude.SONNET, "admin": admin,
                 "names": names}


# ------------------------------------------------------------------ settings
def get_setting(k, default=None):
    with lock:
        r = con.execute("SELECT v FROM settings WHERE k=?", (k,)).fetchone()
    return json.loads(r[0]) if r else default


def set_setting(k, v):
    with lock:
        con.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (k, json.dumps(v)))
        con.commit()


def caps(app):
    a = APPS.get(app, {})
    return {"daily": float(get_setting(app + ".daily_cap", a.get("daily", 1.0))),
            "player": float(get_setting(app + ".player_cap", a.get("player", 0.25))),
            "enabled": bool(get_setting(app + ".enabled", True)),
            "site": float(get_setting("site.daily_cap", SITE_DEFAULT))}


def model(app, env_default=None):
    return get_setting(app + ".model") or env_default or APPS.get(app, {}).get("model") or claude.SONNET


# ------------------------------------------------------------------ the log
def log(app, kind, mdl, usage, ms, payers=None, ref=None, ok=True, note="", cost=None):
    """One call. Its cost is shared between the payers (players at a table), or charged to nobody."""
    day = claude.today()
    usage = usage or {}
    if cost is None:
        cost = claude.cost_of(mdl, usage) if usage and not str(mdl).startswith("fake") else 0.0
    payers = [p for p in (payers or []) if p] or [None]
    n = len(payers)
    with lock:
        for uid in payers:
            con.execute("INSERT INTO usage(ts, day, app, ref, uid, kind, model, inp, out, cw, cr, cost, ms, ok, note) "
                        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (now_ms(), day, app, ref, uid, kind, mdl, usage.get("input_tokens", 0) // n,
                         usage.get("output_tokens", 0) // n, usage.get("cache_creation_input_tokens", 0) // n,
                         usage.get("cache_read_input_tokens", 0) // n, cost / n, ms, int(bool(ok)), (note or "")[:200]))
        con.commit()
    return cost


def spent(day=None, app=None, uid=None):
    day = day or claude.today()
    q, args = "SELECT COALESCE(SUM(cost),0) FROM usage WHERE day=?", [day]
    if app:
        q += " AND app=?"
        args.append(app)
    if uid:
        q += " AND uid=?"
        args.append(uid)
    with lock:
        return float(con.execute(q, args).fetchone()[0])


def calls(day=None, app=None, uid=None, kind=None):
    day = day or claude.today()
    q, args = "SELECT COUNT(*) FROM usage WHERE day=?", [day]
    for col, v in (("app", app), ("uid", uid), ("kind", kind)):
        if v:
            q += " AND %s=?" % col
            args.append(v)
    with lock:
        return int(con.execute(q, args).fetchone()[0])


def check(app, payers=None, est=0.01, need_key=True):
    """None if a call of about `est` dollars may go ahead, else why not: 'off', 'nokey', 'site', 'daily', 'player'."""
    cp = caps(app)
    if not cp["enabled"] or cp["daily"] <= 0:
        return "off"
    if need_key and not claude.ready(app):
        return "nokey"
    day = claude.today()
    if spent(day) + est > cp["site"]:
        return "site"
    if spent(day, app) + est > cp["daily"]:
        return "daily"
    payers = [p for p in (payers or []) if p]
    share = est / max(1, len(payers))
    for uid in payers:
        if spent(day, app, uid) + share > cp["player"]:
            return "player"
    return None


# ------------------------------------------------------------------ reading it back
def summary(days=14, app=None):
    where, args = ("WHERE app=?", [app]) if app else ("", [])
    since = now_ms() - days * 86400000
    with lock:
        daily = con.execute("SELECT day, app, COUNT(*), SUM(inp), SUM(out), SUM(cw), SUM(cr), SUM(cost), SUM(1-ok) "
                            "FROM usage %s GROUP BY day, app ORDER BY day DESC LIMIT ?" % where,
                            args + [days * max(1, len(APPS) if not app else 1)]).fetchall()
        players = con.execute("SELECT uid, app, COUNT(*), SUM(cost), MAX(ts) FROM usage %s %s uid IS NOT NULL AND ts > ? "
                              "GROUP BY uid, app ORDER BY SUM(cost) DESC LIMIT 40"
                              % (where, "AND" if where else "WHERE"), args + [since]).fetchall()
        recent = con.execute("SELECT ts, app, ref, uid, kind, model, inp, out, cw, cr, cost, ms, ok, note "
                             "FROM usage %s ORDER BY id DESC LIMIT 60" % where, args).fetchall()
    out = {
        "daily": [{"day": r[0], "app": r[1], "calls": r[2], "inp": r[3] or 0, "out": r[4] or 0, "cw": r[5] or 0,
                   "cr": r[6] or 0, "cost": round(r[7] or 0, 4), "errors": r[8] or 0} for r in daily],
        "players": [{"uid": r[0], "app": r[1], "calls": r[2], "cost": round(r[3] or 0, 4), "last": r[4]}
                    for r in players],
        "recent": [{"ts": r[0], "app": r[1], "ref": r[2], "uid": r[3] or "", "kind": r[4], "model": r[5],
                    "inp": r[6], "out": r[7], "cw": r[8], "cr": r[9], "cost": round(r[10] or 0, 5), "ms": r[11],
                    "ok": r[12], "note": r[13]} for r in recent],
    }
    by_app = {}
    for p in out["players"]:
        by_app.setdefault(p["app"], set()).add(p["uid"])
    names = {}
    for a, uids in by_app.items():
        fn = APPS.get(a, {}).get("names")
        if fn:
            try:
                names.update(fn(list(uids)) or {})
            except Exception:
                pass
    for p in out["players"]:
        p["name"] = names.get(p["uid"], "")
        p["uid"] = p["uid"][:6]
    for r in out["recent"]:
        r["uid"] = r["uid"][:6]
    return out


# ------------------------------------------------------------------ moving an older per-game log in
def migrate(app, old_con, old_lock=None, settings_keys=()):
    """Copy a game's own older cost log (d20.db's usage table) and cap settings into the ledger, once."""
    if get_setting(app + ".migrated"):
        return 0
    import contextlib
    with (old_lock or contextlib.nullcontext()):
        try:
            rows = old_con.execute("SELECT ts, day, table_id, uid, kind, model, inp, out, cw, cr, cost, ms, ok, note "
                                   "FROM usage ORDER BY id").fetchall()
        except sqlite3.OperationalError:
            rows = []
        old = {}
        for k in settings_keys:
            try:
                r = old_con.execute("SELECT v FROM settings WHERE k=?", (k,)).fetchone()
            except sqlite3.OperationalError:
                r = None
            if r:
                old[k] = json.loads(r[0])
    with lock:
        con.executemany("INSERT INTO usage(ts, day, app, ref, uid, kind, model, inp, out, cw, cr, cost, ms, ok, note) "
                        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        [(r[0], r[1], app, r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12], r[13])
                         for r in rows])
        for k, v in old.items():
            if con.execute("SELECT 1 FROM settings WHERE k=?", (app + "." + k,)).fetchone() is None:
                con.execute("INSERT INTO settings VALUES (?,?)", (app + "." + k, json.dumps(v)))
        con.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (app + ".migrated", json.dumps(now_ms())))
        con.commit()
    return len(rows)
