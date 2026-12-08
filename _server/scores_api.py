#!/usr/bin/env python3
"""High-score service for Kevin's Games. Python standard library only.

  GET  /api/scores/<game>/<board>?limit=15&uid=<uid>   top scores, best first
  POST /api/scores/<game>/<board>                      {"uid", "name", "score", "meta"}

Each player (uid) keeps one entry per board: their best score. Sending a lower
score only updates their name. Any game can use any board name, for example
"all" or "daily-2026-12-08".

The service restarts itself when this file changes, so updates pushed to
GitHub go live within about a minute (systemd starts it again).
"""
import json
import os
import re
import sqlite3
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

DB = os.environ.get("SCORES_DB", os.path.expanduser("~/game-data/scores.db"))
PORT = int(os.environ.get("SCORES_PORT", "8081"))
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
UID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
MAX_POSTS_PER_MIN = 30

os.makedirs(os.path.dirname(DB), exist_ok=True)
lock = threading.Lock()
con = sqlite3.connect(DB, check_same_thread=False)
con.execute("PRAGMA journal_mode=WAL")
con.execute(
    "CREATE TABLE IF NOT EXISTS scores(game TEXT, board TEXT, uid TEXT, name TEXT,"
    " score REAL, meta TEXT, ts INTEGER, PRIMARY KEY(game, board, uid))"
)
con.execute("CREATE INDEX IF NOT EXISTS top ON scores(game, board, score DESC)")
con.commit()

hits = {}


def too_many(ip):
    now = time.time()
    recent = [t for t in hits.get(ip, []) if now - t < 60]
    recent.append(now)
    hits[ip] = recent
    if len(hits) > 5000:
        hits.clear()
    return len(recent) > MAX_POSTS_PER_MIN


def clean_name(s):
    s = re.sub(r"[\x00-\x1f\x7f]", "", str(s)).strip()[:24]
    return s or "Anonymous"


class Handler(BaseHTTPRequestHandler):
    server_version = "scores/1"

    def log_message(self, *args):
        pass

    def reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def route(self):
        url = urlparse(self.path)
        parts = url.path.strip("/").split("/")
        if len(parts) != 4 or parts[:2] != ["api", "scores"]:
            return None
        if not ID.match(parts[2]) or not ID.match(parts[3]):
            return None
        return parts[2], parts[3], parse_qs(url.query)

    def do_GET(self):
        r = self.route()
        if not r:
            return self.reply(404, {"error": "not found"})
        game, board, q = r
        try:
            limit = max(1, min(50, int(q.get("limit", ["15"])[0])))
        except ValueError:
            limit = 15
        me = q.get("uid", [""])[0]
        with lock:
            rows = con.execute(
                "SELECT uid, name, score, meta, ts FROM scores WHERE game=? AND board=?"
                " ORDER BY score DESC, ts ASC LIMIT ?",
                (game, board, limit),
            ).fetchall()
        self.reply(200, {"rows": [
            {"name": n, "score": s, "meta": json.loads(m or "{}"), "ts": t, "me": bool(me) and u == me}
            for u, n, s, m, t in rows
        ]})

    def do_POST(self):
        r = self.route()
        if not r:
            return self.reply(404, {"error": "not found"})
        game, board, _ = r
        ip = self.headers.get("X-Real-IP") or self.client_address[0]
        if too_many(ip):
            return self.reply(429, {"error": "too many scores, slow down"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 4096:
                raise ValueError("size")
            data = json.loads(self.rfile.read(length))
            uid = str(data["uid"])
            score = float(data["score"])
            if not UID.match(uid) or score != score or abs(score) > 1e15:
                raise ValueError("fields")
            meta = data.get("meta") or {}
            if not isinstance(meta, dict):
                raise ValueError("meta")
            meta = json.dumps(meta)
            if len(meta) > 1000:
                raise ValueError("meta size")
            name = clean_name(data.get("name", ""))
        except Exception:
            return self.reply(400, {"error": "bad request"})
        now = int(time.time() * 1000)
        with lock:
            cur = con.execute(
                "SELECT score FROM scores WHERE game=? AND board=? AND uid=?", (game, board, uid)
            ).fetchone()
            best = cur is None or score > cur[0]
            if best:
                con.execute(
                    "INSERT OR REPLACE INTO scores VALUES (?,?,?,?,?,?,?)",
                    (game, board, uid, name, score, meta, now),
                )
            else:
                con.execute(
                    "UPDATE scores SET name=? WHERE game=? AND board=? AND uid=?", (name, game, board, uid)
                )
            con.commit()
        self.reply(200, {"ok": True, "best": best})


def restart_when_changed():
    path = os.path.abspath(__file__)
    start = os.path.getmtime(path)
    while True:
        time.sleep(20)
        try:
            if os.path.getmtime(path) != start:
                os._exit(0)
        except OSError:
            pass


if __name__ == "__main__":
    threading.Thread(target=restart_when_changed, daemon=True).start()
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
