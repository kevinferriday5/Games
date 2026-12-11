"""Thingummy's database (~/game-data/thingummy.db): the day's object, packs, answers (also the answer cache),
players' daily progress and names."""
import json
import sqlite3
import threading
import time

lock = threading.Lock()
con = None


def open_db(path):
    global con
    con = sqlite3.connect(path, check_same_thread=False)
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript("""
CREATE TABLE IF NOT EXISTS days(day TEXT PRIMARY KEY, obj TEXT, how TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS swaps(day TEXT PRIMARY KEY, obj TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS packs(day TEXT PRIMARY KEY, ver INTEGER, obj TEXT, data TEXT, source TEXT, note TEXT,
  ts INTEGER);
CREATE TABLE IF NOT EXISTS answers(id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, ver INTEGER, qkey TEXT,
  question TEXT, kind TEXT, answer TEXT, line TEXT, facts TEXT, combine TEXT, backed INTEGER, model TEXT,
  hits INTEGER DEFAULT 1, flagged INTEGER DEFAULT 0, flag_note TEXT, ts INTEGER, note TEXT);
CREATE INDEX IF NOT EXISTS answers_key ON answers(day, ver, qkey);
CREATE TABLE IF NOT EXISTS plays(uid TEXT, day TEXT, data TEXT, status TEXT, score INTEGER, updated INTEGER,
  PRIMARY KEY(uid, day));
CREATE INDEX IF NOT EXISTS plays_day ON plays(day);
CREATE TABLE IF NOT EXISTS names(uid TEXT PRIMARY KEY, name TEXT, ts INTEGER);
""")
    con.commit()


def now_ms():
    return int(time.time() * 1000)


# ------------------------------------------------------------------ days and swaps
def day_obj(day):
    with lock:
        r = con.execute("SELECT obj, how FROM days WHERE day=?", (day,)).fetchone()
    return (r[0], r[1]) if r else (None, None)


def set_day(day, obj, how):
    with lock:
        con.execute("INSERT OR REPLACE INTO days VALUES (?,?,?,?)", (day, obj, how, now_ms()))
        con.commit()


def used_between(first, last):
    """Objects shown on days first..last (inclusive)."""
    with lock:
        return {r[0] for r in con.execute("SELECT obj FROM days WHERE day>=? AND day<=?", (first, last))}


def swap_for(day):
    with lock:
        r = con.execute("SELECT obj FROM swaps WHERE day=?", (day,)).fetchone()
    return r[0] if r else None


def set_swap(day, obj):
    with lock:
        if obj:
            con.execute("INSERT OR REPLACE INTO swaps VALUES (?,?,?)", (day, obj, now_ms()))
        else:
            con.execute("DELETE FROM swaps WHERE day=?", (day,))
        con.commit()


# ------------------------------------------------------------------ packs
def get_pack(day):
    with lock:
        r = con.execute("SELECT ver, obj, data, source, note, ts FROM packs WHERE day=?", (day,)).fetchone()
    if not r:
        return None
    d = json.loads(r[2])
    d.update(ver=r[0], obj=r[1], source=r[3], note=r[4], ts=r[5], day=day)
    return d


def save_pack(day, obj, data, source, note):
    with lock:
        r = con.execute("SELECT ver FROM packs WHERE day=?", (day,)).fetchone()
        ver = (r[0] + 1) if r else 1
        con.execute("INSERT OR REPLACE INTO packs VALUES (?,?,?,?,?,?,?)",
                    (day, ver, obj, json.dumps(data), source, note, now_ms()))
        con.commit()
    return ver


# ------------------------------------------------------------------ answers (the cache)
def cached(day, ver, qkey):
    with lock:
        r = con.execute("SELECT id, kind, answer, line, facts, combine FROM answers WHERE day=? AND ver=? AND qkey=? "
                        "AND flagged=0 ORDER BY id DESC LIMIT 1", (day, ver, qkey)).fetchone()
        if r:
            con.execute("UPDATE answers SET hits=hits+1 WHERE id=?", (r[0],))
            con.commit()
    if not r:
        return None
    return {"id": r[0], "kind": r[1], "answer": r[2], "line": r[3], "facts": json.loads(r[4] or "[]"),
            "combine": r[5]}


def save_answer(day, ver, qkey, question, kind, answer, line, facts, combine, backed, model, note=""):
    with lock:
        cur = con.execute("INSERT INTO answers(day, ver, qkey, question, kind, answer, line, facts, combine, backed, "
                          "model, ts, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                          (day, ver, qkey, question, kind, answer, line, json.dumps(facts), combine, int(bool(backed)),
                           model, now_ms(), note[:300]))
        con.commit()
        return cur.lastrowid


def answers_for(day, limit=400):
    with lock:
        rows = con.execute("SELECT id, ver, question, kind, answer, line, facts, combine, backed, model, hits, flagged, "
                           "flag_note, ts, note FROM answers WHERE day=? ORDER BY id DESC LIMIT ?", (day, limit)).fetchall()
    return [{"id": r[0], "ver": r[1], "question": r[2], "kind": r[3], "answer": r[4], "line": r[5],
             "facts": json.loads(r[6] or "[]"), "combine": r[7], "backed": bool(r[8]), "model": r[9], "hits": r[10],
             "flagged": bool(r[11]), "flag_note": r[12], "ts": r[13], "note": r[14]} for r in rows]


def flag(aid, note, on=True):
    with lock:
        n = con.execute("UPDATE answers SET flagged=?, flag_note=? WHERE id=?", (int(on), note[:300], aid)).rowcount
        con.commit()
    return n


# ------------------------------------------------------------------ players
def get_play(uid, day):
    with lock:
        r = con.execute("SELECT data FROM plays WHERE uid=? AND day=?", (uid, day)).fetchone()
    return json.loads(r[0]) if r else None


def save_play(uid, day, p):
    with lock:
        con.execute("INSERT OR REPLACE INTO plays VALUES (?,?,?,?,?,?)",
                    (uid, day, json.dumps(p), p["status"], p.get("score", 0), now_ms()))
        con.commit()


def plays_of(uid, first, last):
    with lock:
        rows = con.execute("SELECT day, data FROM plays WHERE uid=? AND day>=? AND day<=?", (uid, first, last)).fetchall()
    return {r[0]: json.loads(r[1]) for r in rows}


def won_days(uid, last, back=400):
    with lock:
        return {r[0] for r in con.execute("SELECT day FROM plays WHERE uid=? AND status='won' AND day<=? "
                                          "ORDER BY day DESC LIMIT ?", (uid, last, back))}


def day_plays(day):
    with lock:
        rows = con.execute("SELECT uid, data FROM plays WHERE day=?", (day,)).fetchall()
    return [(r[0], json.loads(r[1])) for r in rows]


def set_name(uid, name):
    with lock:
        con.execute("INSERT OR REPLACE INTO names VALUES (?,?,?)", (uid, name, now_ms()))
        con.commit()


def get_name(uid):
    with lock:
        r = con.execute("SELECT name FROM names WHERE uid=?", (uid,)).fetchone()
    return r[0] if r else ""
