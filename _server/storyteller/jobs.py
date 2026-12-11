"""Daily jobs: each runs once per UK day at or after its hour (e.g. 5am: make today's Thingummy pack).

register(name, hour, fn): fn(day) returns (ok, note). A job that fails (or raises) is tried again every
RETRY seconds, up to TRIES times that day. If the server was down at the hour, the job runs as soon as it is
back up. The last result per day is kept in storyteller.db (jobs table) for the admin page.
"""
import threading
import time
import traceback

from . import claude, ledger

JOBS = {}           # name -> {"hour", "fn", "title"}
RETRY = 15 * 60
TRIES = 4
_tries = {}         # (name, day) -> [count, last attempt time]
_run_lock = threading.Lock()


def register(name, hour, fn, title=""):
    JOBS[name] = {"hour": hour, "fn": fn, "title": title or name}


def last(name, day=None):
    with ledger.lock:
        if day:
            r = ledger.con.execute("SELECT day, ts, ok, note FROM jobs WHERE name=? AND day=?", (name, day)).fetchone()
        else:
            r = ledger.con.execute("SELECT day, ts, ok, note FROM jobs WHERE name=? ORDER BY day DESC LIMIT 1",
                                   (name,)).fetchone()
    return {"day": r[0], "ts": r[1], "ok": bool(r[2]), "note": r[3]} if r else None


def run(name, day=None):
    """Run a job now (the admin page's Run now, or the scheduler). Returns (ok, note)."""
    j = JOBS[name]
    day = day or claude.today()
    with _run_lock:
        try:
            ok, note = j["fn"](day)
        except Exception as e:
            traceback.print_exc()
            ok, note = False, "crashed: %s" % e
        with ledger.lock:
            ledger.con.execute("INSERT OR REPLACE INTO jobs VALUES (?,?,?,?,?)",
                               (name, day, ledger.now_ms(), int(bool(ok)), str(note)[:300]))
            ledger.con.commit()
    return ok, note


def due(name, now=None):
    j = JOBS[name]
    now = now or claude.uk_now()
    day = now.strftime("%Y-%m-%d")
    if now.hour < j["hour"]:
        return False
    done = last(name, day)
    if done and done["ok"]:
        return False
    n, at = _tries.get((name, day), (0, 0))
    return n < TRIES and time.time() - at >= RETRY


def tick(now=None):
    now = now or claude.uk_now()
    day = now.strftime("%Y-%m-%d")
    for name in list(JOBS):
        if due(name, now):
            n, _ = _tries.get((name, day), (0, 0))
            _tries[(name, day)] = (n + 1, time.time())
            run(name, day)


def status():
    now = claude.uk_now()
    return [{"name": n, "title": j["title"], "hour": j["hour"], "last": last(n),
             "today": last(n, now.strftime("%Y-%m-%d"))} for n, j in JOBS.items()]


def _loop():
    time.sleep(10)
    while True:
        try:
            tick()
        except Exception:
            traceback.print_exc()
        time.sleep(30)


def start():
    threading.Thread(target=_loop, daemon=True, name="storyteller-jobs").start()
