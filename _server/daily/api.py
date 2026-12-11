"""HTTP routes for the daily content: /api/daily/...  Called from scores_api.py's handler (same service, same Nginx route).

Public
  GET  /api/daily/<feature>?date=YYYY-MM-DD[&uid=]   the day's content for players (404 = none: use built-in text)
                                                     (default date: today, UK time; at most one day ahead)
  GET  /api/daily/roundup/archive?limit=30           past Morning Editions: [{date, headline}]
  GET  /api/daily/challenges?date=&uid=              today's and this week's challenges, ticks for that player, champs
  GET  /api/daily/optout?uid=                        {"out": bool}  is this player kept out of the Morning Edition?
  POST /api/daily/optout {"uid", "out": bool}        keep me out of the paper / let me back in
Admin (header X-Admin-Key, same key as /admin/)
  GET  /api/daily/admin/status                       settings, key present, spend, each feature's docs for today/tomorrow
  GET  /api/daily/admin/doc?feature=&date=           the whole saved doc (facts, content, status, source, note)
  GET  /api/daily/admin/usage?days=30                this app's calls from the storyteller's cost ledger, and the runs
  POST /api/daily/admin/regenerate {"feature", "date"}   make it again now (in the background; poll the doc)
  POST /api/daily/admin/save {"feature", "date", "content"}   save edited words (checked like Claude's)
  POST /api/daily/admin/status {"feature", "date", "status": "live"|"held"}
  POST /api/daily/admin/settings {"enabled", "daily_cap", "model", "hold"}   (the first three are the storyteller's
                                                     settings for app "daily"; the run time is its job's, 05:00 UK)
  POST /api/daily/admin/run {"date"}                 make everything that's missing for that date now
"""
import hmac
import json
import re
import threading
import time
import traceback
from urllib.parse import parse_qs, urlparse

from . import core, seeds

UID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
hits = {}
PUBLIC_PER_MIN = 240


def _reply(h, code, obj, cache=False):
    body = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
    h.send_response(code)
    h.send_header("Content-Type", "application/json; charset=utf-8")
    h.send_header("Cache-Control", "public, max-age=60" if cache else "no-store")
    h.send_header("Content-Length", str(len(body)))
    h.end_headers()
    try:
        h.wfile.write(body)
    except OSError:
        pass


def _limited(h, most=PUBLIC_PER_MIN):
    ip = h.headers.get("X-Real-IP") or h.client_address[0]
    now = time.time()
    rec = [t for t in hits.get(ip, []) if now - t < 60]
    rec.append(now)
    hits[ip] = rec
    if len(hits) > 5000:
        hits.clear()
    return len(rec) > most


def _admin(h):
    key = h.headers.get("X-Admin-Key", "")
    return bool(key) and bool(core.CFG["admin_key"]) and hmac.compare_digest(key, core.CFG["admin_key"])


def _body(h, limit=4096):
    n = int(h.headers.get("Content-Length", "0") or 0)
    if n <= 0 or n > limit:
        raise ValueError("size")
    d = json.loads(h.rfile.read(n))
    if not isinstance(d, dict):
        raise ValueError("body")
    return d


def _date(qs, default=None):
    d = (qs.get("date") or [""])[0] or default or core.today()
    if not core.valid_date(d):
        raise ValueError("date")
    return d


def obscure(name, pub):
    """Packs list the whole day's events; key them by a hash of the seed and event id (the game computes the same
    key when the event happens) so a peek at the download doesn't read like a list of tomorrow's price moves."""
    if not pub:
        return pub
    seed = {"dopewars": "daily-", "bullsbears": "bbbi-"}.get(name)
    if seed and isinstance(pub.get("events"), dict):
        pub = dict(pub)
        pub["events"] = {_b36(seeds.hash_str(seed + pub["date"] + "|" + k)): v for k, v in pub["events"].items()}
    return pub


def _b36(n):
    s = ""
    while True:
        n, r = divmod(n, 36)
        s = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + s
        if n == 0:
            return s


def public_doc(name, date, uid=None):
    f = core.FEATURES[name]
    kd = core.key_date(f, date)
    doc = core.load_doc(name, kd)
    if name in ("challenges", "weekly"):
        from .features import challenges
        return challenges.combined(date, uid)
    if not doc or doc.get("status") != "live":
        return None
    return obscure(name, f.public(doc, core.Ctx(kd), uid))


def handle(h):
    url = urlparse(h.path)
    p = url.path.strip("/").split("/")
    if p[:2] != ["api", "daily"]:
        return False
    qs = parse_qs(url.query)
    try:
        if len(p) >= 3 and p[2] == "admin":
            if not _admin(h):
                _reply(h, 403, {"error": "admin only"})
                return True
            return _admin_route(h, p[3:], qs)
        if _limited(h):
            _reply(h, 429, {"error": "slow down"})
            return True
        if h.command == "GET":
            if len(p) == 2:
                _reply(h, 200, {"features": [{"name": f.name, "title": f.title, "period": f.period}
                                             for f in sorted(core.FEATURES.values(), key=lambda f: f.order)]})
                return True
            if p[2:] == ["roundup", "archive"]:
                lim = max(1, min(120, int((qs.get("limit") or ["30"])[0])))
                out = []
                for d in core.doc_dates("roundup", 400):
                    doc = core.load_doc("roundup", d)
                    if doc and doc.get("status") == "live" and doc.get("content") and d <= core.today():
                        out.append({"date": d, "headline": doc["content"].get("headline", "")})
                    if len(out) >= lim:
                        break
                _reply(h, 200, {"rows": out}, cache=True)
                return True
            if p[2:] == ["optout"]:
                uid = (qs.get("uid") or [""])[0]
                if not UID.match(uid):
                    raise ValueError("uid")
                _reply(h, 200, {"out": bool(core.q("SELECT 1 FROM optout WHERE uid=?", (uid,)))})
                return True
            if len(p) == 3 and p[2] in core.FEATURES:
                date = _date(qs)
                if date > core.add_days(core.today(), 1):
                    _reply(h, 404, {"error": "not yet"})
                    return True
                uid = (qs.get("uid") or [""])[0]
                uid = uid if UID.match(uid) else None
                pub = public_doc(p[2], date, uid)
                if pub is None:
                    _reply(h, 404, {"error": "none for that day", "fallback": True})
                else:
                    _reply(h, 200, pub, cache=not uid)
                return True
        elif h.command == "POST" and p[2:] == ["optout"]:
            d = _body(h)
            uid = str(d.get("uid", ""))
            if not UID.match(uid):
                raise ValueError("uid")
            if d.get("out"):
                core.run_sql("INSERT OR REPLACE INTO optout VALUES (?,?)", (uid, int(time.time() * 1000)))
            else:
                core.run_sql("DELETE FROM optout WHERE uid=?", (uid,))
            _reply(h, 200, {"ok": True, "out": bool(d.get("out"))})
            return True
        _reply(h, 404, {"error": "not found"})
    except (ValueError, KeyError, json.JSONDecodeError):
        _reply(h, 400, {"error": "bad request"})
    except Exception:
        traceback.print_exc()
        _reply(h, 500, {"error": "daily content trouble"})
    return True


def _summary(name, date):
    doc = core.load_doc(name, date)
    if not doc:
        return {"date": date, "exists": False, "busy": (name, date) in core.busy}
    return {"date": date, "exists": True, "status": doc.get("status"), "source": doc.get("source"),
            "made": doc.get("made"), "note": doc.get("note", ""), "busy": (name, date) in core.busy,
            "empty": doc.get("content") is None}


def _admin_route(h, rest, qs):
    if h.command == "GET":
        if rest == ["status"]:
            t = core.today()
            feats = []
            for f in sorted(core.FEATURES.values(), key=lambda f: f.order):
                feats.append({"name": f.name, "title": f.title, "period": f.period, "ahead": f.ahead,
                              "today": _summary(f.name, core.key_date(f, t)),
                              "tomorrow": _summary(f.name, core.key_date(f, core.add_days(t, 1)))})
            sm = core.ledger.summary(30, core.APP)
            job = core.jobs.JOBS.get("daily-content", {})
            last = core.jobs.last("daily-content")
            _reply(h, 200, {"today": t, "settings": core.settings(), "model": core.model(), "key": core.has_key(),
                            "fake": core.fake_mode(), "spent_today": core.spent(t), "spent_site": core.ledger.spent(t),
                            "run_time": "%02d:00" % job.get("hour", 5), "last_run": last,
                            "days": [{"day": d["day"], "cost": d["cost"], "calls": d["calls"]} for d in sm["daily"]],
                            "features": feats,
                            "optouts": core.q("SELECT COUNT(*) FROM optout")[0][0]})
            return True
        if rest == ["doc"]:
            name = (qs.get("feature") or [""])[0]
            f = core.FEATURES[name]
            date = core.key_date(f, _date(qs))
            doc = core.load_doc(name, date)
            _reply(h, 200, {"doc": doc, "busy": (name, date) in core.busy, "schema": f.schema})
            return True
        if rest == ["usage"]:
            days = max(1, min(366, int((qs.get("days") or ["30"])[0])))
            recent = core.ledger.summary(days, core.APP)["recent"]
            rows = [{"ts": r["ts"], "feature": r["kind"], "date": r["ref"], "model": r["model"], "inp": r["inp"],
                     "out": r["out"], "cost": r["cost"], "ms": r["ms"], "ok": r["ok"], "note": r["note"]} for r in recent]
            runs = core.q("SELECT ts, date, feature, source, by, note FROM runs ORDER BY id DESC LIMIT 80")
            _reply(h, 200, {"rows": rows,
                            "runs": [dict(zip(("ts", "date", "feature", "source", "by", "note"), r)) for r in runs]})
            return True
    elif h.command == "POST":
        d = _body(h, 400000)
        if rest == ["settings"]:
            if "hold" in d:
                core.set_setting("hold", bool(d["hold"]))
            if "enabled" in d:
                core.ledger.set_setting(core.APP + ".enabled", bool(d["enabled"]))
            if "daily_cap" in d:
                core.ledger.set_setting(core.APP + ".daily_cap", max(0.0, min(20.0, float(d["daily_cap"]))))
            if "model" in d:
                m = str(d["model"]).strip()
                if m and not re.match(r"^[a-z0-9.-]{3,60}$", m):
                    raise ValueError("model")
                core.ledger.set_setting(core.APP + ".model", m or None)
            _reply(h, 200, {"ok": True, "settings": core.settings()})
            return True
        if rest == ["run"]:
            date = d.get("date") or core.today()
            if not core.valid_date(date):
                raise ValueError("date")
            threading.Thread(target=core.run_all, args=(date, "admin"), daemon=True).start()   # only what's missing
            _reply(h, 200, {"ok": True, "started": True})
            return True
        name = str(d.get("feature", ""))
        f = core.FEATURES[name]
        date = d.get("date") or core.today()
        if not core.valid_date(date):
            raise ValueError("date")
        date = core.key_date(f, date)
        if rest == ["regenerate"]:
            if (name, date) in core.busy:
                _reply(h, 409, {"error": "already being made"})
                return True
            threading.Thread(target=core.generate, args=(name, date, "admin"), daemon=True).start()
            _reply(h, 200, {"ok": True, "started": True})
            return True
        doc = core.load_doc(name, date)
        if not doc:
            _reply(h, 404, {"error": "nothing made for that day yet"})
            return True
        if rest == ["status"]:
            st = d.get("status")
            if st not in ("live", "held"):
                raise ValueError("status")
            doc["status"] = st
            core.save_doc(doc)
            _reply(h, 200, {"ok": True, "doc": doc})
            return True
        if rest == ["save"]:
            content = d.get("content")
            facts = doc.get("facts")
            errs = core.validate(content, f.schema) + (f.check(content, facts) if content is not None else [])
            if errs:
                _reply(h, 400, {"error": "check failed", "problems": errs[:30]})
                return True
            doc.update(content=content, source="edited", made=int(time.time() * 1000), by="admin")
            core.save_doc(doc)
            _reply(h, 200, {"ok": True, "doc": doc})
            return True
    _reply(h, 404, {"error": "not found"})
    return True
