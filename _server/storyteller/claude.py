"""Claude through the Anthropic Messages API, called only from this server.

The API key comes from the ANTHROPIC_API_KEY environment variable (set up by _server/d20_setup.sh into
/etc/kevarcade/d20.env); it is never sent to browsers or written to the repo.

Tests swap Claude for a stand-in with set_fake(fn): fn(body) returns a Messages API style reply dict.
"""
import json
import os
import time
import urllib.error
import urllib.request

API_URL = "https://api.anthropic.com/v1/messages"
SONNET = "claude-sonnet-5-5"
HAIKU = "claude-haiku-5-5"
# $ per million tokens: input, output, cache write (5 min), cache read. From platform.claude.com/docs pricing
# (Dec 2026); Haiku 5.5's prices are for prompts under 100k tokens (over that: 0.50 / 2.50 / 0.625 / 0.05).
PRICES = {"claude-sonnet-5-5": (2.0, 10.0, 2.5, 0.10), "claude-sonnet-5": (2.0, 10.0, 2.5, 0.20),
          "claude-haiku-5-5": (0.10, 0.50, 0.125, 0.01)}
FALLBACK_PRICE = (3.0, 15.0, 3.75, 0.30)

_fake = {}         # app (or None = every app) -> fn(body) -> reply


class Unavailable(Exception):
    """Claude can't be used right now. reason: 'nokey', 'api' (HTTP error, `code` set) or 'net'."""

    def __init__(self, reason, detail="", code=None):
        super().__init__("%s %s" % (reason, detail))
        self.reason, self.detail, self.code = reason, detail, code


def set_fake(fn, app=None):
    """Use fn(body) -> reply instead of the real API, for one app or (app None) all of them. fn None undoes it."""
    if fn is None:
        _fake.pop(app, None)
    else:
        _fake[app] = fn


def _fake_for(app):
    return _fake.get(app) or _fake.get(None)


def faked(app=None):
    return _fake_for(app) is not None


def has_key():
    return bool(os.environ.get("ANTHROPIC_API_KEY"))


def ready(app=None):
    return faked(app) or has_key()


def today():
    """The UK date, YYYY-MM-DD. Every daily cap, pack and board uses it."""
    try:
        from zoneinfo import ZoneInfo
        import datetime
        return datetime.datetime.now(ZoneInfo("Europe/London")).strftime("%Y-%m-%d")
    except Exception:
        return time.strftime("%Y-%m-%d")


def uk_now():
    try:
        from zoneinfo import ZoneInfo
        import datetime
        return datetime.datetime.now(ZoneInfo("Europe/London"))
    except Exception:
        import datetime
        return datetime.datetime.now()


def cost_of(mdl, u):
    p = PRICES.get(mdl, FALLBACK_PRICE)
    u = u or {}
    return (u.get("input_tokens", 0) * p[0] + u.get("output_tokens", 0) * p[1] +
            u.get("cache_creation_input_tokens", 0) * p[2] + u.get("cache_read_input_tokens", 0) * p[3]) / 1e6


def call(body, timeout=90, app=None):
    """POST to the Messages API. Retries once on overload, rate limits and network trouble. Returns (reply, ms).
    Raises Unavailable."""
    fn = _fake_for(app)
    if fn is not None:
        t0 = time.time()
        return fn(body), int((time.time() - t0) * 1000)
    key = os.environ.get("ANTHROPIC_API_KEY", "")
    if not key:
        raise Unavailable("nokey")
    data = json.dumps(body).encode()
    last = None
    for attempt in range(2):
        req = urllib.request.Request(API_URL, data=data, method="POST", headers={
            "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"})
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read()), int((time.time() - t0) * 1000)
        except urllib.error.HTTPError as e:
            txt = e.read().decode("utf-8", "replace")[:500]
            last = (e.code, txt)
            if e.code == 400 and "thinking" in txt and "thinking" in body:   # a model without that option
                body = dict(body)
                body.pop("thinking")
                data = json.dumps(body).encode()
                continue
            if e.code in (429, 500, 502, 503, 529) and attempt == 0:
                time.sleep(3)
                continue
            raise Unavailable("api", txt, e.code) from None
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            last = ("net", str(e))
            if attempt == 0:
                time.sleep(2)
                continue
            raise Unavailable("net", str(e)) from None
    raise Unavailable("net", str(last))


def tool_input(reply, name):
    """The input of the first tool_use block called `name`, or None."""
    for b in (reply or {}).get("content") or []:
        if b.get("type") == "tool_use" and b.get("name") == name:
            return b.get("input")
    return None


def forced_tool(model, system, user, tool_name, description, schema, max_tokens=1500, cache_system=True):
    """A request body that makes Claude reply only by calling one tool whose input follows `schema`."""
    sys_block = {"type": "text", "text": system}
    if cache_system:
        sys_block["cache_control"] = {"type": "ephemeral"}
    return {"model": model, "max_tokens": max_tokens, "system": [sys_block],
            "tools": [{"name": tool_name, "description": description, "input_schema": schema}],
            "tool_choice": {"type": "tool", "name": tool_name},
            "messages": [{"role": "user", "content": user}]}
