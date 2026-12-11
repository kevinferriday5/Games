"""d20 storage: its own SQLite file (~/game-data/d20.db), so it can never disturb the high scores."""
import json
import os
import secrets
import sqlite3
import threading
import time

lock = threading.RLock()
con = None


def open_db(path):
    global con
    os.makedirs(os.path.dirname(path), exist_ok=True)
    con = sqlite3.connect(path, check_same_thread=False)
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript("""
CREATE TABLE IF NOT EXISTS chars(id TEXT PRIMARY KEY, uid TEXT, name TEXT, data TEXT, status TEXT DEFAULT 'active',
  hardcore INTEGER DEFAULT 0, table_id TEXT, created INTEGER, updated INTEGER);
CREATE INDEX IF NOT EXISTS chars_uid ON chars(uid);
CREATE TABLE IF NOT EXISTS tables(id TEXT PRIMARY KEY, code TEXT, owner TEXT, campaign TEXT, mode TEXT,
  status TEXT DEFAULT 'open', data TEXT, created INTEGER, updated INTEGER);
CREATE INDEX IF NOT EXISTS tables_code ON tables(code);
CREATE TABLE IF NOT EXISTS seats(table_id TEXT, uid TEXT, PRIMARY KEY(table_id, uid));
CREATE INDEX IF NOT EXISTS seats_uid ON seats(uid);
CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, day TEXT, table_id TEXT,
  uid TEXT, kind TEXT, model TEXT, inp INTEGER, out INTEGER, cw INTEGER, cr INTEGER, cost REAL, ms INTEGER,
  ok INTEGER DEFAULT 1, note TEXT);
CREATE INDEX IF NOT EXISTS usage_day ON usage(day);
CREATE TABLE IF NOT EXISTS graves(char_id TEXT PRIMARY KEY, uid TEXT, name TEXT, data TEXT, epitaph TEXT,
  campaign TEXT, died INTEGER, hardcore INTEGER);
CREATE TABLE IF NOT EXISTS players(uid TEXT PRIMARY KEY, name TEXT, updated INTEGER);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
""")
    con.commit()


def now_ms():
    return int(time.time() * 1000)


def new_id(n=10):
    return secrets.token_urlsafe(n).replace("-", "a").replace("_", "b")


# ------------------------------------------------------------------ players
def set_name(uid, name):
    with lock:
        con.execute("INSERT OR REPLACE INTO players VALUES (?,?,?)", (uid, name, now_ms()))
        con.commit()


def get_name(uid):
    with lock:
        r = con.execute("SELECT name FROM players WHERE uid=?", (uid,)).fetchone()
    return r[0] if r else ""


# ------------------------------------------------------------------ characters
def save_char(c, uid=None):
    with lock:
        cur = con.execute("SELECT uid FROM chars WHERE id=?", (c["id"],)).fetchone()
        if cur:
            con.execute("UPDATE chars SET name=?, data=?, status=?, hardcore=?, table_id=?, updated=? WHERE id=?",
                        (c["name"], json.dumps(c), c.get("status", "active"), int(bool(c.get("hardcore"))),
                         c.get("table"), now_ms(), c["id"]))
        else:
            con.execute("INSERT INTO chars VALUES (?,?,?,?,?,?,?,?,?)",
                        (c["id"], uid or c["owner"], c["name"], json.dumps(c), c.get("status", "active"),
                         int(bool(c.get("hardcore"))), c.get("table"), now_ms(), now_ms()))
        con.commit()


def get_char(cid):
    with lock:
        r = con.execute("SELECT data FROM chars WHERE id=?", (cid,)).fetchone()
    return json.loads(r[0]) if r else None


def chars_of(uid, status=("active",)):
    q = "SELECT data FROM chars WHERE uid=? AND status IN (%s) ORDER BY updated DESC" % ",".join("?" * len(status))
    with lock:
        rows = con.execute(q, (uid, *status)).fetchall()
    return [json.loads(r[0]) for r in rows]


def count_chars(uid):
    with lock:
        return con.execute("SELECT COUNT(*) FROM chars WHERE uid=? AND status='active'", (uid,)).fetchone()[0]


def all_heroes(limit=200):
    with lock:
        rows = con.execute("SELECT c.data, p.name FROM chars c LEFT JOIN players p ON p.uid=c.uid "
                           "WHERE c.status IN ('active','retired') ORDER BY c.updated DESC LIMIT ?",
                           (limit,)).fetchall()
    return [(json.loads(r[0]), r[1] or "") for r in rows]


# ------------------------------------------------------------------ tables
CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ"


def new_code():
    with lock:
        for _ in range(200):
            code = "".join(secrets.choice(CODE_ABC) for _ in range(4))
            if not con.execute("SELECT 1 FROM tables WHERE code=? AND status!='closed'", (code,)).fetchone():
                return code
    return new_id(4).upper()


def save_table(t):
    with lock:
        data = json.dumps(t)
        cur = con.execute("SELECT 1 FROM tables WHERE id=?", (t["id"],)).fetchone()
        if cur:
            con.execute("UPDATE tables SET data=?, status=?, updated=? WHERE id=?",
                        (data, t.get("status", "open"), now_ms(), t["id"]))
        else:
            con.execute("INSERT INTO tables VALUES (?,?,?,?,?,?,?,?,?)",
                        (t["id"], t["code"], t["owner"], t["campaign"], t["mode"], t.get("status", "open"), data,
                         now_ms(), now_ms()))
        con.execute("DELETE FROM seats WHERE table_id=?", (t["id"],))
        for s in t.get("seats", []):
            con.execute("INSERT OR IGNORE INTO seats VALUES (?,?)", (t["id"], s["uid"]))
        con.commit()


def get_table(tid):
    with lock:
        r = con.execute("SELECT data FROM tables WHERE id=?", (tid,)).fetchone()
    return json.loads(r[0]) if r else None


def table_by_code(code):
    with lock:
        r = con.execute("SELECT data FROM tables WHERE code=? AND status IN ('lobby','playing','between') "
                        "ORDER BY updated DESC", (code,)).fetchone()
    return json.loads(r[0]) if r else None


def tables_of(uid):
    with lock:
        rows = con.execute("SELECT t.id, t.code, t.campaign, t.mode, t.status, t.updated, t.data FROM tables t "
                           "JOIN seats s ON s.table_id=t.id WHERE s.uid=? AND t.status!='closed' "
                           "ORDER BY t.updated DESC LIMIT 20", (uid,)).fetchall()
    out = []
    for r in rows:
        d = json.loads(r[6])
        out.append({"id": r[0], "code": r[1], "campaign": r[2], "mode": r[3], "status": r[4], "updated": r[5],
                    "title": d.get("title", ""), "session": d.get("session", 1),
                    "party": [d["chars"][k]["name"] for k in d.get("party", []) if k in d.get("chars", {})],
                    "players": [s["name"] for s in d.get("seats", [])]})
    return out


# ------------------------------------------------------------------ usage and caps
def log_usage(row):
    """Kept for older callers: the cost log now lives in the shared storyteller ledger (app 'd20')."""
    from storyteller import ledger
    ledger.log("d20", row.get("kind"), row.get("model"), {}, row.get("ms", 0), payers=[row.get("uid")],
               ref=row.get("table_id"), ok=row.get("ok", True), note=row.get("note", ""), cost=row.get("cost", 0.0))


def spent(day, uid=None):
    from storyteller import ledger
    return ledger.spent(day, "d20", uid)


def usage_summary(days=14):
    from storyteller import ledger
    s = ledger.summary(days, "d20")
    with lock:
        tables = con.execute("SELECT COUNT(*), SUM(status='playing'), SUM(status='finished') FROM tables").fetchone()
    for r in s["recent"]:
        r["table"] = r.pop("ref", None)
    return {"daily": s["daily"], "players": s["players"], "recent": s["recent"],
            "tables": {"all": tables[0] or 0, "playing": tables[1] or 0, "finished": tables[2] or 0}}


def get_setting(k, default=None):
    with lock:
        r = con.execute("SELECT v FROM settings WHERE k=?", (k,)).fetchone()
    return json.loads(r[0]) if r else default


def set_setting(k, v):
    with lock:
        con.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (k, json.dumps(v)))
        con.commit()


# ------------------------------------------------------------------ graveyard
def bury(c, epitaph, campaign):
    with lock:
        con.execute("INSERT OR REPLACE INTO graves VALUES (?,?,?,?,?,?,?,?)",
                    (c["id"], c["owner"], c["name"], json.dumps(c), epitaph, campaign, now_ms(),
                     int(bool(c.get("hardcore")))))
        con.commit()


def set_epitaph(cid, text):
    with lock:
        con.execute("UPDATE graves SET epitaph=? WHERE char_id=?", (text, cid))
        con.commit()


def graves(limit=100):
    with lock:
        rows = con.execute("SELECT g.data, g.epitaph, g.campaign, g.died, g.hardcore, COALESCE(p.name,'') "
                           "FROM graves g LEFT JOIN players p ON p.uid=g.uid ORDER BY g.died DESC LIMIT ?",
                           (limit,)).fetchall()
    return [(json.loads(r[0]), r[1], r[2], r[3], r[4], r[5]) for r in rows]
