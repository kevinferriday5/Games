"""/api/storyteller/admin/*  for the storyteller admin page (admin/storyteller/). Admin key only.

  GET  admin/summary?days=14     spend per game and day, caps, models, daily jobs, recent calls
  POST admin/settings            {"site_cap"} or {"app", "daily_cap", "player_cap", "enabled", "model",
                                 "pack_model", "player_calls"}
  POST admin/job                 {"name"}  run a daily job now
"""
import hmac
import json
import re
from urllib.parse import parse_qs, urlparse

from . import claude, jobs, ledger

CFG = {"admin_key": None}


class Bad(Exception):
    def __init__(self, msg="bad request", code=400):
        super().__init__(msg)
        self.msg, self.code = msg, code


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
    n = int(h.headers.get("Content-Length") or 0)
    if n > limit:
        raise Bad("too big", 413)
    d = json.loads(h.rfile.read(n) or b"{}") if n else {}
    if not isinstance(d, dict):
        raise Bad()
    return d


def is_admin(h):
    k = h.headers.get("X-Admin-Key") or ""
    return bool(CFG["admin_key"]) and hmac.compare_digest(k.encode(), CFG["admin_key"].encode())


def g_summary(h, q):
    day = claude.today()
    apps = []
    for a, info in ledger.APPS.items():
        apps.append({"app": a, "title": info["title"], "caps": ledger.caps(a), "model": ledger.model(a),
                     "pack_model": ledger.get_setting(a + ".pack_model"),
                     "player_calls": ledger.get_setting(a + ".player_calls"),
                     "spent_today": round(ledger.spent(day, a), 4), "calls_today": ledger.calls(day, a),
                     "admin": info.get("admin")})
    s = ledger.summary(int((q.get("days") or ["14"])[0]))
    s.update(apps=apps, today=day, site={"cap": ledger.caps("site")["site"], "spent": round(ledger.spent(day), 4)},
             key=claude.has_key(), fake=sorted(str(k) for k in claude._fake), jobs=jobs.status(), prices=claude.PRICES)
    return s


def p_settings(h, d):
    if "site_cap" in d:
        v = float(d["site_cap"])
        if not 0 <= v <= 500:
            raise Bad("site cap must be 0 to 500")
        ledger.set_setting("site.daily_cap", v)
    app = d.get("app")
    if app:
        if app not in ledger.APPS:
            raise Bad("no such game")
        for k, lo, hi in (("daily_cap", 0, 500), ("player_cap", 0, 100)):
            if k in d:
                v = float(d[k])
                if not lo <= v <= hi:
                    raise Bad("%s must be %s to %s" % (k, lo, hi))
                ledger.set_setting(app + "." + k, v)
        if "enabled" in d:
            ledger.set_setting(app + ".enabled", bool(d["enabled"]))
        for k in ("model", "pack_model"):
            if d.get(k):
                m = str(d[k])
                if not re.match(r"^claude-[a-z0-9.-]{3,40}$", m):
                    raise Bad(k)
                ledger.set_setting(app + "." + k, m)
        if "player_calls" in d:
            v = int(d["player_calls"])
            if not 0 <= v <= 1000:
                raise Bad("player_calls must be 0 to 1000")
            ledger.set_setting(app + ".player_calls", v)
    return g_summary(h, {})


def p_job(h, d):
    name = d.get("name")
    if name not in jobs.JOBS:
        raise Bad("no such job")
    ok, note = jobs.run(name)
    return {"ok": ok, "note": note, "jobs": jobs.status()}


GET = {"admin/summary": g_summary}
POST = {"admin/settings": p_settings, "admin/job": p_job}


def handle(h):
    """Called from scores_api.py for paths under /api/storyteller/. Returns True if it answered."""
    u = urlparse(h.path)
    parts = [p for p in u.path.split("/") if p]
    route = "/".join(parts[2:])
    try:
        if not is_admin(h):
            raise Bad("admin only", 403)
        if h.command == "GET" and route in GET:
            return reply(h, 200, GET[route](h, parse_qs(u.query))) or True
        if h.command == "POST" and route in POST:
            return reply(h, 200, POST[route](h, read_body(h))) or True
        raise Bad("not found", 404)
    except Bad as e:
        reply(h, e.code, {"error": e.msg})
    except (ValueError, TypeError, json.JSONDecodeError):
        reply(h, 400, {"error": "bad request"})
    return True
