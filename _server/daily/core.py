"""Daily content: the Morning Edition, the challenges and the trading games' Daily packs, written by Claude once a day,
cached on the server and served to every player. Built on the storyteller (_server/storyteller/), Kevarcade's shared
Claude client, cost ledger, caps and daily-job runner: this is its app "daily".

How a day's content is made (generate):
  1. The feature's code works out the facts (scores, seeded game events...). Claude never sees anything else, and it
     never decides a number: it only writes words for facts the code gives it.
  2. Claude (the storyteller app "daily": claude-haiku-5-5 unless changed on the admin page) replies by calling one
     tool whose input follows the feature's schema. The reply is checked against the schema and the feature's own
     checks (every event id answered, no numbers made up, opted-out players not named...). If it fails, Claude gets one
     more go with the list of problems; if that fails too, or the API is down, the key is missing or a cap is reached,
     the feature's built-in fallback is used, so nothing ever breaks.
  3. The result is saved as JSON: ~/game-data/daily/<YYYY-MM-DD>/<feature>.json (older versions go in .old/).
     Status 'live' is served to players at /api/daily/<feature>?date=; 'held' waits for Kev on /admin/daily/.

The storyteller's job runner calls run_all() once a day at 05:00 UK (job "daily-content"; catches up after a
restart, retries if anything errored). Game packs that don't depend on yesterday (feature.ahead) are also made a day
early, so they're ready at midnight.

Spending: every call goes in the storyteller's cost ledger under app "daily", with the site-wide cap and this app's
daily cap (default $0.50) checked before each call against its worst case.
STORY_FAKE=1 swaps Claude for each feature's stand-in writer (tests, or trying it without a key).
"""
import datetime
import json
import os
import re
import sqlite3
import threading
import time
import traceback

APP = "daily"
DEFAULTS = {"hold": False}

CFG = {"data_dir": None, "admin_key": None, "scores_con": None, "scores_lock": None, "site_root": None,
       "fake": None, "now": None}
claude = ledger = jobs = None      # the storyteller's modules, set by init()
FEATURES = {}
lock = threading.RLock()
con = None
busy = set()                            # (feature, date) being made right now
_gen_lock = threading.Lock()


# ------------------------------------------------------------------------------------------------ features
class Feature:
    """One kind of daily content. Subclass it in features/<name>.py and call register(). See README.md."""
    name = ""
    title = ""
    period = "day"          # 'day', or 'week' (keyed by the Monday's date)
    order = 50              # run order at 5am (lower first)
    ahead = False           # also make tomorrow's (content that doesn't depend on yesterday)
    max_tokens = 4000
    system = ""             # what Claude is doing and the tone (the shared house rules are added)
    schema = {}             # JSON schema of Claude's reply (local checks may use maxLength etc.)

    def facts(self, ctx):
        """The facts Claude writes about, worked out by code. Return None to skip the day."""
        raise NotImplementedError

    def chunks(self, facts):
        """Split big jobs into several calls: [(facts_part), ...]. Default: one call."""
        return [facts]

    def merge(self, parts):
        return parts[0]

    def prompt(self, facts):
        return "Facts (JSON):\n" + json.dumps(facts, ensure_ascii=False, indent=1)

    def check(self, content, facts):
        """Extra checks beyond the schema. Return a list of problems (empty = fine)."""
        return []

    def fallback(self, facts):
        """Built-in content when Claude can't be used. None means 'no pack': the game uses its own text."""
        return None

    def fake(self, facts):
        """Stand-in writer for STORY_FAKE=1 and tests. Default: the fallback."""
        return self.fallback(facts)

    def public(self, doc, ctx, uid=None):
        """What players get from GET /api/daily/<name>. None = 404."""
        return doc.get("content")


def register(feature):
    FEATURES[feature.name] = feature
    return feature


HOUSE_RULES = """You write short, fun content for KevArcade (kevarcade.uk), Kev's family games website: home-made retro
games played by Kev, his family and friends, children included. Always family-friendly: cheeky and warm, teasing but
never mean, no swearing, nothing about anyone's looks, weight, intelligence, money or real-life troubles, no politics,
no real celebrities or brands. British English. Never invent facts, scores, numbers, names or events: use only what you
are given, and leave numbers out unless they are in the facts as text you can copy. Reply with JSON only, exactly in the
requested shape."""


# ------------------------------------------------------------------------------------------------ time
def tz():
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo("Europe/London")
    except Exception:
        return datetime.timezone.utc


def now():
    if CFG.get("now"):
        return CFG["now"]()
    return datetime.datetime.now(tz())


def today():
    return now().strftime("%Y-%m-%d")


def add_days(date, n):
    d = datetime.date.fromisoformat(date) + datetime.timedelta(days=n)
    return d.isoformat()


def week_start(date):
    d = datetime.date.fromisoformat(date)
    return (d - datetime.timedelta(days=d.weekday())).isoformat()


def key_date(feature, date):
    return week_start(date) if feature.period == "week" else date


def window(date, days=1):
    """[start, end) of a UK date (or `days` days from it) in milliseconds."""
    d = datetime.date.fromisoformat(date)
    a = datetime.datetime(d.year, d.month, d.day, tzinfo=tz())
    b = a + datetime.timedelta(days=days)
    return int(a.timestamp() * 1000), int(b.timestamp() * 1000)


def uk_date(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, tz()).strftime("%Y-%m-%d")


DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def valid_date(s):
    if not isinstance(s, str) or not DATE.match(s):
        return False
    try:
        datetime.date.fromisoformat(s)
        return True
    except ValueError:
        return False


# ------------------------------------------------------------------------------------------------ storage
def open_db(path):
    global con
    os.makedirs(os.path.dirname(path), exist_ok=True)
    con = sqlite3.connect(path, check_same_thread=False)
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript("""
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, date TEXT, feature TEXT,
  source TEXT, by TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS scorelog(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, game TEXT, board TEXT, uid TEXT,
  name TEXT, score REAL, prev REAL, best INTEGER, rank INTEGER, top_uid TEXT, top_name TEXT, top_score REAL);
CREATE INDEX IF NOT EXISTS scorelog_ts ON scorelog(ts);
CREATE TABLE IF NOT EXISTS optout(uid TEXT PRIMARY KEY, ts INTEGER);
CREATE TABLE IF NOT EXISTS done(cid TEXT, uid TEXT, name TEXT, score REAL, ts INTEGER, PRIMARY KEY(cid, uid));
CREATE INDEX IF NOT EXISTS done_ts ON done(ts);
""")
    con.commit()


def q(sql, args=()):
    with lock:
        return con.execute(sql, args).fetchall()


def run_sql(sql, args=()):
    with lock:
        con.execute(sql, args)
        con.commit()


def get_setting(k):
    rows = q("SELECT v FROM settings WHERE k=?", (k,))
    if rows:
        try:
            return json.loads(rows[0][0])
        except ValueError:
            pass
    return DEFAULTS.get(k)


def set_setting(k, v):
    run_sql("INSERT OR REPLACE INTO settings VALUES (?,?)", (k, json.dumps(v)))


def settings():
    """Hold is ours; on/off, the daily cap and the model are the storyteller's settings for app "daily"."""
    cp = ledger.caps(APP)
    return {"enabled": cp["enabled"], "daily_cap": cp["daily"], "site_cap": cp["site"], "hold": bool(get_setting("hold")),
            "model": ledger.get_setting(APP + ".model") or ""}


def scores(sql, args=()):
    """Read the high-score database (shared with scores_api.py, under its lock)."""
    lk, sc = CFG["scores_lock"], CFG["scores_con"]
    if sc is None:
        return []
    with lk:
        return sc.execute(sql, args).fetchall()


def daily_dir():
    return os.path.join(CFG["data_dir"], "daily")


def doc_path(name, date):
    return os.path.join(daily_dir(), date, name + ".json")


def load_doc(name, date):
    try:
        with open(doc_path(name, date), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def save_doc(doc):
    p = doc_path(doc["feature"], doc["date"])
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if os.path.exists(p):                                  # keep the old version
        old = os.path.join(os.path.dirname(p), ".old")
        os.makedirs(old, exist_ok=True)
        try:
            os.replace(p, os.path.join(old, "%s-%d.json" % (doc["feature"], int(time.time() * 1000))))
        except OSError:
            pass
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    os.replace(tmp, p)
    _changed(doc)


_listeners = []


def on_change(fn):
    _listeners.append(fn)


def _changed(doc):
    for fn in _listeners:
        try:
            fn(doc)
        except Exception:
            traceback.print_exc()


def doc_dates(name, limit=60):
    """Dates that have a doc for this feature, newest first."""
    try:
        ds = sorted((d for d in os.listdir(daily_dir()) if valid_date(d)), reverse=True)
    except OSError:
        return []
    return [d for d in ds if os.path.exists(doc_path(name, d))][:limit]


# ------------------------------------------------------------------------------------------------ JSON schema checks
LOCAL_ONLY = ("maxLength", "minLength", "maxItems", "minItems", "minimum", "maximum", "pattern")


def api_schema(s):
    """The schema as sent to the API: no length/size limits (structured outputs doesn't take them; we check them
    ourselves) and additionalProperties false on every object."""
    if isinstance(s, dict):
        out = {k: api_schema(v) for k, v in s.items() if k not in LOCAL_ONLY}
        if out.get("type") == "object":
            out["additionalProperties"] = False
            out.setdefault("required", list(out.get("properties", {}).keys()))
        return out
    if isinstance(s, list):
        return [api_schema(x) for x in s]
    return s


def validate(v, s, path="$"):
    """A small JSON-schema checker for the parts we use. Returns a list of problems."""
    errs = []
    t = s.get("type")
    if t == "object":
        if not isinstance(v, dict):
            return ["%s should be an object" % path]
        props = s.get("properties", {})
        for k in s.get("required", list(props.keys())):
            if k not in v:
                errs.append("%s.%s is missing" % (path, k))
        for k, x in v.items():
            if k in props:
                errs += validate(x, props[k], "%s.%s" % (path, k))
            elif s.get("additionalProperties", False) is False:
                errs.append("%s.%s is not allowed" % (path, k))
    elif t == "array":
        if not isinstance(v, list):
            return ["%s should be a list" % path]
        if "minItems" in s and len(v) < s["minItems"]:
            errs.append("%s needs at least %d items" % (path, s["minItems"]))
        if "maxItems" in s and len(v) > s["maxItems"]:
            errs.append("%s has more than %d items" % (path, s["maxItems"]))
        for i, x in enumerate(v):
            errs += validate(x, s.get("items", {}), "%s[%d]" % (path, i))
    elif t == "string":
        if not isinstance(v, str):
            return ["%s should be text" % path]
        if "maxLength" in s and len(v) > s["maxLength"]:
            errs.append("%s is too long (%d characters, at most %d)" % (path, len(v), s["maxLength"]))
        if "minLength" in s and len(v.strip()) < s["minLength"]:
            errs.append("%s is too short" % path)
    elif t == "integer":
        if not isinstance(v, int) or isinstance(v, bool):
            return ["%s should be a whole number" % path]
    elif t == "number":
        if not isinstance(v, (int, float)) or isinstance(v, bool):
            return ["%s should be a number" % path]
    elif t == "boolean":
        if not isinstance(v, bool):
            return ["%s should be true or false" % path]
    if "enum" in s and v not in s["enum"]:
        errs.append("%s should be one of %s" % (path, s["enum"]))
    return errs


# ------------------------------------------------------------------------------------------------ Claude
def model():
    return ledger.model(APP, os.environ.get("STORY_MODEL"))


def fake_mode():
    return bool(CFG.get("fake")) or os.environ.get("STORY_FAKE") == "1"


def has_key():
    return claude.ready(APP)


def spent(day=None):
    return ledger.spent(day or today(), APP)


def worst_case(f):
    return claude.cost_of(model(), {"input_tokens": 30000, "output_tokens": f.max_tokens})


def ask_claude(f, facts, date, problems=None):
    """One call through the storyteller: Claude must reply by calling one tool whose input follows the schema.
    Returns the content, or raises claude.Unavailable / ValueError."""
    mdl = model()
    user = f.prompt(facts)
    if problems:
        user += ("\n\nYour last answer had these problems. Fix every one and send the whole answer again:\n- " +
                 "\n- ".join(problems[:25]))
    tool = "write_" + f.name
    body = claude.forced_tool(mdl, HOUSE_RULES + "\n\n" + f.system, user, tool,
                              "Send today's %s, exactly in this shape." % f.title, api_schema(f.schema), f.max_tokens)
    try:
        reply, ms = claude.call(body, timeout=240, app=APP)
    except claude.Unavailable as e:
        ledger.log(APP, f.name, mdl, None, 0, ref=date, ok=False, note="%s %s" % (e.reason, e.code or ""))
        raise
    content = claude.tool_input(reply, tool)
    stop = (reply or {}).get("stop_reason") or ""
    ledger.log(APP, f.name, mdl, (reply or {}).get("usage"), ms, ref=date, ok=content is not None,
               note=stop if content is not None else "no reply in the right shape (%s)" % stop)
    if content is None:
        raise ValueError("no tool reply")
    return content


def make_part(f, facts, date):
    """Write one part: Claude (up to two goes) or the fallback. Returns (content, source, note)."""
    if not ledger.caps(APP)["enabled"]:
        return f.fallback(facts), "fallback", "switched off"
    if fake_mode():
        fk = CFG.get("fake")
        content = fk(f, facts) if callable(fk) else f.fake(facts)
        errs = validate(content, f.schema) + f.check(content, facts) if content is not None else ["no content"]
        if not errs:
            return content, "claude", "stand-in writer"
        return f.fallback(facts), "fallback", "stand-in failed: " + "; ".join(errs[:3])
    if not has_key():
        return f.fallback(facts), "fallback", "no API key"
    problems, note = None, ""
    for attempt in (1, 2):
        why = ledger.check(APP, est=worst_case(f))
        if why:
            return f.fallback(facts), "fallback", {"off": "switched off", "nokey": "no API key",
                                                    "site": "site-wide daily cap reached",
                                                    "daily": "daily cap reached"}.get(why, why)
        try:
            content = ask_claude(f, facts, date, problems)
        except claude.Unavailable as e:
            return f.fallback(facts), "fallback", "API: %s %s" % (e.reason, (e.detail or "")[:120])
        except ValueError:
            problems, note = ["The reply was not valid JSON."], "bad JSON"
            continue
        errs = validate(content, f.schema) + f.check(content, facts)
        if not errs:
            return content, "claude", ("fixed on the second go" if attempt == 2 else "")
        problems, note = errs, "; ".join(errs[:3])
    return f.fallback(facts), "fallback", "checks failed twice: " + note


def generate(name, date, by="schedule"):
    """Make (or remake) one feature's content for a date and save it. Returns the doc (or None if skipped)."""
    f = FEATURES[name]
    date = key_date(f, date)
    key = (name, date)
    with _gen_lock:
        if key in busy:
            return None
        busy.add(key)
    try:
        ctx = Ctx(date)
        facts = f.facts(ctx)
        if facts is None:
            run_sql("INSERT INTO runs(ts, date, feature, source, by, note) VALUES (?,?,?,?,?,?)",
                    (int(time.time() * 1000), date, name, "skipped", by, "nothing to write about"))
            return None
        parts, sources, notes = [], [], []
        for part in f.chunks(facts):
            c, src, note = make_part(f, part, date)
            parts.append(c)
            sources.append(src)
            if note:
                notes.append(note)
        if any(p is None for p in parts):
            content = None if all(p is None for p in parts) else f.merge([p for p in parts if p is not None])
        else:
            content = f.merge(parts)
        source = "claude" if all(s == "claude" for s in sources) else "fallback" if all(
            s == "fallback" for s in sources) else "mixed"
        old = load_doc(name, date)
        hold = bool(get_setting("hold"))
        status = "held" if hold else "live"
        if old and by == "admin" and old.get("status") == "held":
            status = "held"
        doc = {"feature": name, "date": date, "status": status, "source": source, "made": int(time.time() * 1000),
               "by": by, "model": model() if source != "fallback" else "", "note": "; ".join(dict.fromkeys(notes)),
               "facts": facts, "content": content}
        save_doc(doc)
        run_sql("INSERT INTO runs(ts, date, feature, source, by, note) VALUES (?,?,?,?,?,?)",
                (doc["made"], date, name, source, by, doc["note"][:300]))
        return doc
    finally:
        with _gen_lock:
            busy.discard(key)


def run_all(date, by="schedule", only_missing=True):
    """The morning run: every feature for today (and tomorrow for `ahead` ones)."""
    done = []
    for f in sorted(FEATURES.values(), key=lambda f: f.order):
        targets = [date] + ([add_days(date, 1)] if f.ahead else [])
        for d in targets:
            kd = key_date(f, d)
            if only_missing and load_doc(f.name, kd):
                continue
            try:
                if generate(f.name, kd, by):
                    done.append((f.name, kd))
            except Exception:
                traceback.print_exc()
                run_sql("INSERT INTO runs(ts, date, feature, source, by, note) VALUES (?,?,?,?,?,?)",
                        (int(time.time() * 1000), kd, f.name, "error", by, traceback.format_exc()[-300:]))
    return done


def morning_job(day):
    """The storyteller job "daily-content" (05:00 UK): everything missing for today, tomorrow's packs too."""
    before = q("SELECT COUNT(*) FROM runs WHERE source='error'")[0][0]
    made = run_all(day)
    errors = q("SELECT COUNT(*) FROM runs WHERE source='error'")[0][0] - before
    return errors == 0, "made %d: %s" % (len(made), ", ".join("%s %s" % x for x in made)[:250]) + (
        "; %d failed" % errors if errors else "")


# ------------------------------------------------------------------------------------------------ context for facts
class Ctx:
    """What a feature's facts() can see: the date it's writing for, the score database, the site's game list."""

    def __init__(self, date):
        self.date = date
        self.yesterday = add_days(date, -1)

    def scores(self, sql, args=()):
        return scores(sql, args)

    def games(self):
        from . import site
        return site.games()

    def optouts(self):
        return {r[0] for r in q("SELECT uid FROM optout")}

    def doc(self, name, date):
        return load_doc(name, date)


def init(data_dir, admin_key, scores_con=None, scores_lock=None, site_root=None, start=True):
    global claude, ledger, jobs
    import storyteller
    from storyteller import claude as _c, ledger as _l, jobs as _j
    claude, ledger, jobs = _c, _l, _j
    storyteller.init(data_dir, admin_key, start_jobs=start)
    ledger.register(APP, "Daily content: Morning Edition, challenges, Daily packs", daily=0.50, player=0.0,
                    model=claude.HAIKU, admin="/admin/daily/")
    CFG.update(data_dir=data_dir, admin_key=admin_key, scores_con=scores_con, scores_lock=scores_lock,
               site_root=site_root)
    open_db(os.path.join(data_dir, "daily.db"))
    from . import features  # noqa: F401  (registers them)
    jobs.register("daily-content", 5, morning_job, "Daily content: Morning Edition, challenges and Daily packs")
