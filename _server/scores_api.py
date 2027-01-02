#!/usr/bin/env python3
"""Score, review and request service for Kevin's Games. Python standard library only.

High scores
  GET  /api/scores/<game>/<board>?limit=15&uid=<uid>   top scores, best first
  POST /api/scores/<game>/<board>                      {"uid", "name", "score", "meta"}
  GET  /api/scores/latest?limit=20                     newest personal bests on any game, with rank
  GET  /api/scores/players?v=<v>                       every named player's bests, the same name on different devices joined
                                                       up (see get_players); {"v", "same": true} when nothing has changed
       Each player (uid) keeps one entry per board: their best score.

Reviews (one per player per game; posting again replaces it). A new or changed review WAITS for Kev (table
reviews_wait) and nobody else can see it, or its name or stars, until he approves it on /admin/. The table `reviews`
only ever holds approved ones. A review sent with the admin key goes straight up.
  GET    /api/reviews/<game>?limit=30&uid=<uid>        {"avg", "count", "rows": [...]}
  GET    /api/reviews                                  {"<game>": {"avg", "count"}, ...}
  POST   /api/reviews/<game>                           {"uid", "name", "stars": 1-5, "text"}
  DELETE /api/reviews/<game>/<id>                      admin only
  GET    /api/admin/reviews                            admin: {"waiting": [...], "live": [...], "requests": new ones to look at}
  POST   /api/admin/reviews/<id>                       admin: {"do": "approve", "ts"} (409 if it changed since) or "reject"
  POST   /api/admin/live/<id>                          admin: takes a live review down, back to waiting

Game requests (PRIVATE: only Kev, with the admin key, sees them all; a player only ever gets their own back)
  GET    /api/requests?uid=<uid>                       {"rows": [...]} admin: all, most votes first; anyone else: only their own
  POST   /api/requests                                 {"uid", "name", "text", "club"?: a CLUB_IDS id, shown to the admin}
  POST   /api/requests/<id>/vote                       {"uid"}  toggles your vote
  POST   /api/admin/requests/<id>                      admin: {"status": "new" | "yes"}  yes = on Kev's to-make list (still private)
  DELETE /api/requests/<id>                            admin only

Play time (anonymous; each browser has a random ID, no names or personal details)
  POST   /api/play                                     {"uid", "game", "sid", "add"}  active seconds since last report
  GET    /api/me?uid=<uid>[&plays=1]                   that player's time per game, best scores and favourites; plays=1 adds
                                                       every go [game, started, seconds] for their own My games page
  POST   /api/me                                       {"uid", "ops": [[game, 1 add | 0 take out], ...]} or {"uid", "favs": [the
                                                       whole list in order]} -> {"favs": {"list", "ts"}}
  POST   /api/here                                     {"uid"}  someone is on the homepage (memory only)
  GET    /api/online?uid=<uid>                         public: players online now (counts + chosen names only), recent activity
  GET    /api/stats?who=others|me|all                  admin only: per-game players, sessions, time, returning players,
                                                       playing now, players (names they typed), hours, devices, reviews
  POST   /api/admin/me                                 admin only {"uid"}: mark this browser as Kev's own

Kevarcade pass and cloud saves (the browser ID "uid" is the secret; a pass code moves it to another device)
  POST   /api/pass                                     {"uid"} -> {"code"}: this player's pass code (made on first ask)
  POST   /api/pass/claim                               {"uid", "code"} -> {"uid", "name", "code"}: use a pass code on
                                                       this device. This browser's own saves, scores, plays, reviews and
                                                       votes are merged into the pass owner's; the browser then uses that uid.
  GET    /api/saves?uid=                               {"games": [{"game", "keys", "ts", "size"}]}
  GET    /api/saves/<game>?uid=                        {"keys": [{"k", "enc", "data", "ts", "size"}]}
  POST   /api/saves/<game>                             {"uid", "k", "enc": "raw"|"gz64", "data", "ts"}  (body up to ~1 MB)
         Limits: 40 keys and 12 MB per game, 60 MB per player. The last 3 versions of each key are kept in save_hist.

Problem reports (players report bugs from a game's back tab or the homepage; Kev reads them on /admin/)
  POST   /api/issues                                   {"uid","name","game","text","device","info"} -> {"id"}
  POST   /api/issues/<id>/shot                         {"uid","data": base64 JPEG/PNG} up to 4 pictures, same player, within 2 h
  GET    /api/issues?status=open|all                   admin only: newest first
  GET    /api/issues/<id>/shot/<n>                     admin only: the picture
  POST   /api/issues/<id>/status                       admin only {"status": "open"|"fixed"|"closed"}
  DELETE /api/issues/<id>                              admin only (pictures too)
  Pictures are files in ~/game-data/issue-shots/.

Daily content (written by Claude once a day through the storyteller; package _server/daily, README there)
  GET  /api/daily/<feature>?date=YYYY-MM-DD           roundup, challenges, weekly, dopewars, bullsbears, tattoriches
  GET  /api/daily/roundup/archive, GET|POST /api/daily/optout, /api/daily/admin/... (admin)

Admin: send header "X-Admin-Key: <key>". The key is created on first run in
~/game-data/admin_key (read it on the server with: cat ~/game-data/admin_key).
  GET    /api/admin/check


Live matches (in memory only, nothing saved) for games with online play, under
/api/scores/live/<command> so the existing Nginx route reaches them:

  POST live/hello   {"uid","name","game","info"}   say you're in the lobby (every few seconds);
                                                    returns who else is there, invites, your room
  POST live/invite  {"uid","to"}                   invite a player
  POST live/accept  {"uid","from"}                 accept an invite: makes a room for the two of you
  POST live/decline {"uid","from"}
  POST live/quick   {"uid","on"}                   join / leave the quick-match queue
  POST live/send    {"uid","room","msgs":[...]}    send messages to the other player in your room
  GET  live/poll?uid=&room=&since=N                messages for you after N (waits up to 1.5 s for new ones)
  POST live/leave   {"uid","room"}

Arena rooms (in memory only) for games with up to 4 players in one room (8 for the games in ARENA_BIG), where one
player's browser runs the game (the host) and the others send it their moves:

  POST arena/join  {"uid","name","game","mode":"quick"|"create"|"code","code"}
                   quick: join the fullest open public room of that game, or make one;
                   create: make a private room with a 4-letter code; code: join by code.
                   Returns {room, code, host, members, seq}. The first member is host;
                   if the host goes quiet for 15 s (or leaves) the next member becomes host.
  POST arena/sync  {"uid","room","since","wait","msgs":[{"to":"host"|"all"|uid,"k":key,"d":data}]}
                   sends messages and returns everything for you after `since`, waiting up
                   to `wait` ms (max 1000) when there is nothing yet. A message with a key
                   replaces that sender's earlier message with the same key (latest state only).
                   With since=0 you get only the keyed (latest state) messages.
  POST arena/leave {"uid","room"}
  POST arena/info  {"uid","game"}                 how many rooms and players are on now

Also loaded here, each in its own package with its own docs: d20 Tales (/api/d20/..., _server/d20/), the
storyteller, the shared Claude client, caps, cost log and daily jobs (/api/storyteller/admin/..., _server/storyteller/),
and Thingummy, the daily reversed twenty questions (/api/thingummy/..., _server/thingummy/).

The service restarts itself when this file changes, so updates pushed to
GitHub go live within about a minute (systemd starts it again).
"""
import hmac
import zlib
import base64
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import names as name_filter   # names.py, next to this file

DB = os.environ.get("SCORES_DB", os.path.expanduser("~/game-data/scores.db"))
PORT = int(os.environ.get("SCORES_PORT", "8081"))
DATA_DIR = os.path.dirname(DB)
KEY_FILE = os.path.join(DATA_DIR, "admin_key")
SITE_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo: one folder per game
NOT_GAMES = {"admin", "shared", "brand", "thumbs", "_server"}
SID = re.compile(r"^[a-f0-9]{8,32}$")
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
UID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
NUM = re.compile(r"^[0-9]{1,12}$")
# Link-only copies for real clubs (shared/club.js): their games are '<club>-champion' and '<club>-club'. Their scores stay
# on the club's own pages, so the homepage lists, the activity line and the Morning Edition leave them out.
CLUB_IDS = ("bagshot",)
HIDDEN = ("dopewars",)           # games that only open from their own link: never in the latest scores, activity or who's playing
NOT_CLUB = "".join(" AND game NOT LIKE '%s-%%'" % c for c in CLUB_IDS) + "".join(" AND game<>'%s'" % g for g in HIDDEN)
is_club = lambda game: game.startswith(tuple(c + "-" for c in CLUB_IDS))
MAX_POSTS_PER_MIN = 30

os.makedirs(DATA_DIR, exist_ok=True)
if not os.path.exists(KEY_FILE):
    with open(os.open(KEY_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
        f.write(secrets.token_urlsafe(18))
with open(KEY_FILE) as f:
    ADMIN_KEY = f.read().strip()

lock = threading.Lock()
con = sqlite3.connect(DB, check_same_thread=False)
con.execute("PRAGMA journal_mode=WAL")
con.executescript("""
CREATE TABLE IF NOT EXISTS scores(game TEXT, board TEXT, uid TEXT, name TEXT,
  score REAL, meta TEXT, ts INTEGER, PRIMARY KEY(game, board, uid));
CREATE INDEX IF NOT EXISTS top ON scores(game, board, score DESC);
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, uid TEXT,
  name TEXT, stars INTEGER, text TEXT, ts INTEGER, UNIQUE(game, uid));
CREATE INDEX IF NOT EXISTS reviews_game ON reviews(game, ts DESC);
CREATE TABLE IF NOT EXISTS reviews_wait(id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, uid TEXT,
  name TEXT, stars INTEGER, text TEXT, ts INTEGER, UNIQUE(game, uid));
CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, name TEXT,
  text TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS votes(request INTEGER, uid TEXT, PRIMARY KEY(request, uid));
CREATE TABLE IF NOT EXISTS plays(sid TEXT PRIMARY KEY, uid TEXT, game TEXT, started INTEGER, last INTEGER, seconds INTEGER);
CREATE INDEX IF NOT EXISTS plays_uid ON plays(uid);
CREATE INDEX IF NOT EXISTS plays_game ON plays(game, started);
CREATE TABLE IF NOT EXISTS favs(uid TEXT PRIMARY KEY, list TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS admin_me(uid TEXT PRIMARY KEY, ts INTEGER);
CREATE TABLE IF NOT EXISTS issues(id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, uid TEXT, name TEXT, text TEXT,
  device TEXT, info TEXT, ts INTEGER, status TEXT DEFAULT 'open', shots INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS passes(code TEXT PRIMARY KEY, uid TEXT UNIQUE, created INTEGER);
CREATE TABLE IF NOT EXISTS saves(uid TEXT, game TEXT, k TEXT, enc TEXT, data TEXT, ts INTEGER, size INTEGER,
  PRIMARY KEY(uid, game, k));
CREATE TABLE IF NOT EXISTS save_hist(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, game TEXT, k TEXT, enc TEXT,
  data TEXT, ts INTEGER);
CREATE INDEX IF NOT EXISTS save_hist_key ON save_hist(uid, game, k, id);
""")
try:
    con.execute("ALTER TABLE plays ADD COLUMN dev TEXT")   # phone / tablet / desktop
except sqlite3.OperationalError:
    pass
try:
    con.execute("ALTER TABLE requests ADD COLUMN status TEXT DEFAULT 'new'")   # new = Kev hasn't looked yet, yes = to make
except sqlite3.OperationalError:
    pass
try:
    con.execute("ALTER TABLE requests ADD COLUMN club TEXT")   # which club's page it was sent from (CLUB_IDS), if any
except sqlite3.OperationalError:
    pass
# Kev asked for every request up to 31 Dec 2026 17:22 to be cleared. They are kept as status 'old', which nothing shows
# (not to him, not to the player). To bring them back: remove this line and set status 'old' back to 'new'.
con.execute("UPDATE requests SET status='old' WHERE ts<1798737779000 AND COALESCE(status,'new')<>'old'")
con.commit()


def tidy_old_names():
    """Rude names saved before the filter (or before a word was added to it) are swapped too; what they were is kept in names_was."""
    con.execute("CREATE TABLE IF NOT EXISTS names_was(tbl TEXT, uid TEXT, was TEXT, now TEXT, ts INTEGER)")
    now, n = int(time.time() * 1000), 0
    for tbl in ("scores", "reviews", "reviews_wait"):
        for (name,) in con.execute(f"SELECT DISTINCT name FROM {tbl}").fetchall():
            if name and not name_filter.ok(name):
                new = name_filter.nickname(name)
                con.execute(f"INSERT INTO names_was SELECT DISTINCT ?, uid, name, ?, ? FROM {tbl} WHERE name=?", (tbl, new, now, name))
                n += con.execute(f"UPDATE {tbl} SET name=? WHERE name=?", (new, name)).rowcount
    for rid, was in con.execute("SELECT rowid, meta FROM scores WHERE meta LIKE '%\"club\"%' OR meta LIKE '%name\"%'").fetchall():
        try:
            new = json.dumps(name_filter.tidy_deep(json.loads(was)))
        except ValueError:
            continue
        if new != was and json.loads(new) != json.loads(was):
            con.execute("INSERT INTO names_was SELECT 'meta', uid, ?, ?, ? FROM scores WHERE rowid=?", (was, new, now, rid))
            n += con.execute("UPDATE scores SET meta=? WHERE rowid=?", (new, rid)).rowcount
    con.commit()
    if n:
        print("name filter: %d old names tidied" % n, flush=True)


try:
    tidy_old_names()
except Exception:
    traceback.print_exc()

hits = {}


def too_many(ip):
    now = time.time()
    recent = [t for t in hits.get(ip, []) if now - t < 60]
    recent.append(now)
    hits[ip] = recent
    if len(hits) > 5000:
        hits.clear()
    return len(recent) > MAX_POSTS_PER_MIN


def join_players(rows, most=3000):
    """(game, board, uid, name, score, meta, ts) rows -> one entry per name; see get_players."""
    people, boards = {}, {}
    for game, board, uid, name, score, meta, ts in rows:
        name = " ".join(str(name or "").split())
        key = name.casefold()
        if not key:
            continue
        p = people.setdefault(key, {"names": {}, "uids": set()})
        p["names"][name] = p["names"].get(name, 0) + 1
        p["uids"].add(uid)
        b = boards.setdefault((game, board), {})
        if key not in b or score > b[key][0] or (score == b[key][0] and ts < b[key][2]):
            b[key] = (score, meta, ts)
    bests = []
    for (game, board), b in boards.items():
        order = sorted((x[0] for x in b.values()), reverse=True)
        place = {}
        for i, sc in enumerate(order):
            place.setdefault(sc, i + 1)
        for key, (score, meta, ts) in b.items():
            try:
                m = json.loads(meta or "{}")
            except ValueError:
                m = {}
            bests.append((key, [game, board, score, place[score], len(b), ts, m]))
    bests.sort(key=lambda x: -x[1][5])
    for key, x in bests[:most]:
        people[key].setdefault("bests", []).append(x)
    # the spelling shown: one with a capital if there is one, then the one used most
    shown = lambda names: max(names, key=lambda n: (n[:1] != n[:1].lower(), names[n], n))
    return [{"name": shown(p["names"]), "devices": len(p["uids"]), "bests": p["bests"]} for p in people.values() if "bests" in p]


play_hits = {}
here = {}          # homepage visitors: uid -> last seen (ms), memory only
online_cache = {"t": 0, "data": None}
people_cache = {"seen": None, "t": 0, "v": "", "data": []}
PLAY_MAX_PER_MIN = 240   # a household on one address, several players, a ping every 30 s each


def play_too_many(ip):
    now = time.time()
    recent = [t for t in play_hits.get(ip, []) if now - t < 60]
    recent.append(now)
    play_hits[ip] = recent
    if len(play_hits) > 5000:
        play_hits.clear()
    return len(recent) > PLAY_MAX_PER_MIN


SAVE_MAX_PER_MIN = 180      # uploads/downloads of saves per address
CLAIM_MAX_PER_10MIN = 12    # pass code tries per address (codes are 40 bits, so guessing is hopeless anyway)
PASS_ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"   # no 0/O, 1/I
SAVE_KEY_RE = re.compile(r"^[\x20-\x7e]{1,120}$")
save_hits, claim_hits = {}, {}
issue_hits, shot_hits = {}, {}
SHOT_MAX = 8_000_000          # bytes per picture, sent in pieces so Nginx's 1 MB request limit doesn't matter
SHOT_DIR = os.path.join(DATA_DIR, "issue-shots")
os.makedirs(SHOT_DIR, exist_ok=True)


def hit_limit(table, ip, window, most):
    now = time.time()
    recent = [t for t in table.get(ip, []) if now - t < window]
    recent.append(now)
    table[ip] = recent
    if len(table) > 5000:
        table.clear()
    return len(recent) > most


def norm_code(s):
    s = re.sub(r"[^A-Z0-9]", "", str(s).upper()).replace("O", "0").replace("I", "1")
    if s.startswith("KEV") and len(s) == 11:
        s = s[3:]
    return s if len(s) == 8 and all(c in PASS_ABC for c in s) else ""


def show_code(c):
    return "KEV-" + c[:4] + "-" + c[4:]


def clean_name(s):
    """Every name anyone else can see goes through here: tidied up, and swapped for a friendly one if it's rude (names.py)."""
    s = re.sub(r"[\x00-\x1f\x7f]", "", str(s)).strip()[:24]
    return name_filter.tidy(s) if s else "Anonymous"


def clean_text(s, limit):
    s = re.sub(r"[\x00-\x09\x0b-\x1f\x7f]", "", str(s))  # keep line breaks
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    return s[:limit]


live_hits = {}


# ---------------------------------------------------------------- live matches (memory only)
LIVE_MAX_PER_MIN = 6000          # a match is ~20 requests a second per player; a household may share one address
LOBBY_TTL = 12                   # seconds without a hello before you leave the lobby
ROOM_TTL = 45                    # seconds without any message or poll before a room closes
live_lock = threading.Condition()
lobby = {}                       # uid -> {name, game, info, ts, room}
invites = {}                     # to uid -> {from uid: ts}
queue = {}                       # game -> [uid] waiting for a quick match
rooms = {}                       # id -> {game, a, b, inbox: {uid: [(seq, msg)]}, seq, ts, seen: {uid: ts}, closed}


def live_too_many(ip):
    now = time.time()
    recent = [t for t in live_hits.get(ip, []) if now - t < 60]
    if len(live_hits) > 5000:
        live_hits.clear()
    if len(recent) >= LIVE_MAX_PER_MIN:
        live_hits[ip] = recent
        return True
    recent.append(now)
    live_hits[ip] = recent
    return False


def live_tidy(now):
    for u in [u for u, p in lobby.items() if now - p["ts"] > LOBBY_TTL]:
        del lobby[u]
    for rid in [r for r, room in rooms.items() if now - room["ts"] > ROOM_TTL]:
        del rooms[rid]
    for g in queue:
        queue[g] = [u for u in queue[g] if u in lobby and not lobby[u].get("room")]


def make_room(game, a, b, now):
    rid = os.urandom(6).hex()
    rooms[rid] = {"game": game, "a": a, "b": b, "inbox": {a: [], b: []}, "seq": 0, "ts": now,
                  "seen": {a: now, b: now}, "closed": False}
    for u, role, opp in ((a, "host", b), (b, "guest", a)):
        if u in lobby:
            lobby[u]["room"] = {"id": rid, "role": role, "opp": opp,
                                "oppName": lobby.get(opp, {}).get("name", "Player"),
                                "oppInfo": lobby.get(opp, {}).get("info", {})}
        invites.get(u, {}).clear()
    return rid


def live_post(cmd, data, now):
    uid = str(data.get("uid", ""))
    if not UID.match(uid):
        return 400, {"error": "bad uid"}
    if cmd == "hello":
        game = str(data.get("game", ""))
        if not ID.match(game):
            return 400, {"error": "bad game"}
        info = data.get("info") or {}
        if not isinstance(info, dict) or len(json.dumps(info)) > 600:
            info = {}
        me = lobby.get(uid, {})
        room = me.get("room")
        if room and room["id"] not in rooms:
            room = None
        info = name_filter.tidy_deep(info)
        lobby[uid] = {"name": clean_name(data.get("name", "")), "game": game, "info": info, "ts": now, "room": room}
        others = [{"uid": u, "name": p["name"], "info": p["info"], "busy": bool(p.get("room"))}
                  for u, p in lobby.items() if u != uid and p["game"] == game]
        inv = [{"uid": f, "name": lobby[f]["name"], "info": lobby[f]["info"]}
               for f in invites.get(uid, {}) if f in lobby and now - invites[uid][f] < 30]
        return 200, {"now": int(now * 1000), "lobby": others[:60], "invites": inv, "room": room,
                     "queued": uid in queue.get(game, [])}
    me = lobby.get(uid)
    if cmd in ("invite", "accept", "decline", "quick") and not me:
        return 409, {"error": "say hello first"}
    if cmd == "invite":
        to = str(data.get("to", ""))
        if to not in lobby or lobby[to]["game"] != me["game"]:
            return 404, {"error": "they've gone"}
        invites.setdefault(to, {})[uid] = now
        return 200, {"ok": True}
    if cmd == "decline":
        invites.get(uid, {}).pop(str(data.get("from", "")), None)
        return 200, {"ok": True}
    if cmd == "accept":
        frm = str(data.get("from", ""))
        if frm not in invites.get(uid, {}) or frm not in lobby or lobby[frm].get("room"):
            return 404, {"error": "that invite has gone"}
        rid = make_room(me["game"], frm, uid, now)
        live_lock.notify_all()
        return 200, {"room": lobby[uid]["room"], "id": rid}
    if cmd == "quick":
        q = queue.setdefault(me["game"], [])
        if uid in q:
            q.remove(uid)
        if data.get("on"):
            others = [u for u in q if u in lobby and not lobby[u].get("room")]
            if others:
                q.remove(others[0])
                make_room(me["game"], others[0], uid, now)
                live_lock.notify_all()
                return 200, {"room": lobby[uid]["room"]}
            q.append(uid)
        return 200, {"queued": bool(data.get("on"))}
    room = rooms.get(str(data.get("room", "")))
    if not room or uid not in room["inbox"]:
        return 404, {"error": "no such room"}
    if cmd == "send":
        msgs = data.get("msgs")
        if not isinstance(msgs, list) or len(msgs) > 40:
            return 400, {"error": "bad msgs"}
        other = room["b"] if uid == room["a"] else room["a"]
        for m in msgs:
            room["seq"] += 1
            room["inbox"][other].append((room["seq"], name_filter.tidy_deep(m)))
        room["inbox"][other] = room["inbox"][other][-300:]
        room["ts"] = now
        room["seen"][uid] = now
        live_lock.notify_all()
        return 200, {"ok": True, "now": int(now * 1000)}
    if cmd == "leave":
        room["closed"] = True
        for u in (room["a"], room["b"]):
            if u in lobby and lobby[u].get("room") and lobby[u]["room"]["id"] == data.get("room"):
                lobby[u]["room"] = None
        live_lock.notify_all()
        return 200, {"ok": True}
    return 404, {"error": "unknown command"}


def live_poll(q):
    uid = q.get("uid", [""])[0]
    rid = q.get("room", [""])[0]
    try:
        since = int(q.get("since", ["0"])[0])
    except ValueError:
        since = 0
    deadline = time.time() + 1.5
    with live_lock:
        while True:
            now = time.time()
            room = rooms.get(rid)
            if not room or uid not in room["inbox"]:
                return 404, {"error": "no such room", "now": int(now * 1000)}
            room["seen"][uid] = now
            room["ts"] = now
            msgs = [{"seq": s, "m": m} for s, m in room["inbox"][uid] if s > since]
            other = room["b"] if uid == room["a"] else room["a"]
            if msgs or room["closed"] or now >= deadline:
                return 200, {"now": int(now * 1000), "msgs": msgs, "closed": room["closed"],
                             "oppAlive": now - room["seen"].get(other, 0) < 6}
            live_lock.wait(deadline - now)


# ---------------------------------------------------------------- arena rooms (memory only)
ARENA_MAX_PER_MIN = 30000        # 4 players at up to ~75 requests a second each (polls + sends), possibly from one household
ARENA_MAX_MEMBERS = 4
ARENA_BIG = {"burstbuddies-8": 8, "firsttoseven": 2, "bagshot-seven": 2}  # games whose rooms hold more, or only two
ARENA_QUIET = 15                 # seconds without a sync before a member is dropped (closing the tab sends leave at once)
ARENA_LOG = 900                  # messages kept per room
ARENA_KEEP = 12                  # seconds an unkeyed message is kept
CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ"
arena_mutex = threading.RLock()
arena_lock = threading.Condition(arena_mutex)   # held for every arena change; each room also has its own Condition
arena_conds = {}                 # room id -> Condition on arena_mutex: a send wakes only that room's waiting polls
arena_tidied = [0.0]
arena_hits = {}
arenas = {}                      # id -> {game, code, public, host, order:[uid], members:{uid:{name,seen}}, seq, log:[...]}


def arena_too_many(ip):
    now = time.time()
    recent = [t for t in arena_hits.get(ip, []) if now - t < 60]
    if len(arena_hits) > 5000:
        arena_hits.clear()
    if len(recent) >= ARENA_MAX_PER_MIN:
        arena_hits[ip] = recent
        return True
    recent.append(now)
    arena_hits[ip] = recent
    return False


def arena_max(game):
    return ARENA_BIG.get(game, ARENA_MAX_MEMBERS)


def arena_cond(rid):
    cv = arena_conds.get(rid)
    if cv is None:
        cv = arena_conds[rid] = threading.Condition(arena_mutex)
    return cv


def arena_wake(rid):
    cv = arena_conds.get(rid)
    if cv is not None:
        cv.notify_all()


def arena_tidy(now, force=False):
    # every sync used to walk every room of every game; twice a second is plenty to drop quiet members
    if not force and now - arena_tidied[0] < 0.5:
        return
    arena_tidied[0] = now
    for rid in list(arena_conds):
        if rid not in arenas:
            arena_conds.pop(rid).notify_all()
    for rid in list(arenas):
        a = arenas[rid]
        for u in [u for u, m in a["members"].items() if now - m["seen"] > ARENA_QUIET]:
            del a["members"][u]
            a["order"].remove(u)
        if not a["members"]:
            del arenas[rid]
            arena_wake(rid)
            continue
        if a["host"] not in a["members"]:
            a["host"] = a["order"][0]
            a["hostGen"] += 1
            arena_wake(rid)


def arena_view(a, rid, uid):
    return {"room": rid, "code": a["code"], "host": a["host"], "hostGen": a["hostGen"], "you": uid,
            "members": [{"uid": u, "name": a["members"][u]["name"]} for u in a["order"]]}


def arena_post(cmd, data, now):
    uid = str(data.get("uid", ""))
    if not UID.match(uid):
        return 400, {"error": "bad uid"}
    if cmd == "info":
        game = str(data.get("game", ""))
        mine = [a for a in arenas.values() if a["game"] == game]
        return 200, {"rooms": len(mine), "players": sum(len(a["members"]) for a in mine),
                     "open": sum(1 for a in mine if a["public"] and len(a["members"]) < arena_max(game)),
                     "max": arena_max(game)}
    if cmd == "join":
        game = str(data.get("game", ""))
        if not ID.match(game):
            return 400, {"error": "bad game"}
        for rid, a in list(arenas.items()):       # leave any room you were already in
            if uid in a["members"]:
                del a["members"][uid]
                a["order"].remove(uid)
                arena_wake(rid)
        arena_tidy(now, True)
        mode = data.get("mode")
        rid = None
        if mode == "code":
            code = str(data.get("code", "")).upper().strip()
            rid = next((r for r, a in arenas.items() if a["code"] == code and a["game"] == game), None)
            if not rid:
                return 404, {"error": "No room with that code"}
            if len(arenas[rid]["members"]) >= arena_max(game):
                return 409, {"error": "That room is full"}
        elif mode == "quick":
            open_rooms = [(len(a["members"]), r) for r, a in arenas.items()
                          if a["game"] == game and a["public"] and len(a["members"]) < arena_max(game)]
            if open_rooms:
                rid = max(open_rooms)[1]
        if not rid:
            rid = os.urandom(6).hex()
            while True:
                code = "".join(secrets.choice(CODE_CHARS) for _ in range(4))
                if not any(a["code"] == code for a in arenas.values()):
                    break
            arenas[rid] = {"game": game, "code": code, "public": mode != "create", "host": uid, "hostGen": 1,
                           "order": [], "members": {}, "seq": 0, "log": []}
        a = arenas[rid]
        a["members"][uid] = {"name": clean_name(data.get("name", "")), "seen": now}
        a["order"].append(uid)
        arena_wake(rid)
        out = arena_view(a, rid, uid)
        out["seq"] = a["seq"]
        return 200, out
    a = arenas.get(str(data.get("room", "")))
    if not a or uid not in a["members"]:
        return 404, {"error": "no such room"}
    if cmd == "leave":
        del a["members"][uid]
        a["order"].remove(uid)
        arena_wake(str(data.get("room", "")))
        arena_tidy(now, True)
        return 200, {"ok": True}
    return 404, {"error": "unknown command"}


def arena_sync(data):
    uid = str(data.get("uid", ""))
    rid = str(data.get("room", ""))
    try:
        since = int(data.get("since", 0))
        wait = min(1000, max(0, int(data.get("wait", 0)))) / 1000
    except (TypeError, ValueError):
        return 400, {"error": "bad request"}
    msgs = data.get("msgs") or []
    if not isinstance(msgs, list) or len(msgs) > 60:
        return 400, {"error": "bad msgs"}
    deadline = time.time() + wait
    with arena_lock:
        now = time.time()
        arena_tidy(now)
        a = arenas.get(rid)
        if not a or uid not in a["members"]:
            return 404, {"error": "no such room"}
        a["members"][uid]["seen"] = now
        if msgs:
            log = a["log"]
            for m in msgs:
                if not isinstance(m, dict):
                    continue
                to = str(m.get("to", "all"))
                key = m.get("k")
                key = str(key)[:16] if key else None
                if key:
                    log[:] = [e for e in log if not (e[1] == uid and e[3] == key and e[2] == to)]
                a["seq"] += 1
                log.append((a["seq"], uid, to, key, name_filter.tidy_deep(m.get("d")), now))
            log[:] = [e for e in log[-ARENA_LOG:] if e[3] or now - e[5] < ARENA_KEEP]
            arena_wake(rid)
        while True:
            a = arenas.get(rid)
            if not a or uid not in a["members"]:
                return 404, {"error": "no such room"}
            host = a["host"]
            out = [{"s": e[0], "f": e[1], "d": e[4]} for e in a["log"]
                   if e[0] > since and e[1] != uid and (since > 0 or e[3])
                   and (e[2] == "all" or e[2] == uid or (e[2] == "host" and uid == host))]
            if out or now >= deadline:
                view = arena_view(a, rid, uid)
                view["msgs"] = out
                view["seq"] = a["seq"]
                view["now"] = int(now * 1000)
                return 200, view
            arena_cond(rid).wait(deadline - now)
            now = time.time()
            a = arenas.get(rid)
            if a and uid in a["members"]:
                a["members"][uid]["seen"] = now


# ---------------------------------------------------------------- d20 section (tabletop RPGs with a live DM)
# Its own package (_server/d20) and its own database (~/game-data/d20.db). If it can't load, everything else
# here carries on as before.
def server_submit_score(game, board, uid, name, score, meta=None):
    """Put a score on a board from the server side (the d20 section's achievements). Keeps each player's best."""
    if not ID.match(game) or not ID.match(board) or not UID.match(uid):
        return False
    meta = json.dumps(name_filter.tidy_deep(meta or {}))[:1000]
    name = clean_name(name)
    now = int(time.time() * 1000)
    with lock:
        cur = con.execute("SELECT score FROM scores WHERE game=? AND board=? AND uid=?", (game, board, uid)).fetchone()
        best = cur is None or score > cur[0]
        if best:
            con.execute("INSERT OR REPLACE INTO scores VALUES (?,?,?,?,?,?,?)", (game, board, uid, name, score, meta, now))
        else:
            con.execute("UPDATE scores SET name=? WHERE game=? AND board=? AND uid=?", (name, game, board, uid))
        con.commit()
    return best


# ---------------------------------------------------------------- the storyteller (shared Claude client, caps, cost
# log, schema checks and daily jobs: _server/storyteller/) and the games that use it. Each loads on its own; if one
# fails, everything else carries on.
import sys as _sys
_sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
storyapi = None
try:
    import storyteller
    storyteller.init(DATA_DIR, ADMIN_KEY)
    from storyteller import api as storyapi
except Exception:
    traceback.print_exc()
    print("storyteller failed to load; everything else is running", flush=True)
    storyapi = None

thingapi = None
try:
    from thingummy import api as thingapi
    thingapi.init(DATA_DIR, ADMIN_KEY, submit_score=server_submit_score, clean_name=clean_name)
except Exception:
    traceback.print_exc()
    print("thingummy failed to load; everything else is running", flush=True)
    thingapi = None

d20api = None
try:
    from d20 import api as d20api
    d20api.init(DATA_DIR, ADMIN_KEY, submit_score=server_submit_score, clean_name=clean_name)
except Exception:
    traceback.print_exc()
    print("d20 section failed to load; everything else is running", flush=True)
    d20api = None

# ---------------------------------------------------------------- daily content (Morning Edition, challenges, Daily packs)
# _server/daily/, written once a day by Claude through the storyteller (its own database ~/game-data/daily.db and
# JSON files in ~/game-data/daily/); /api/daily/*. If it can't load, everything else carries on.
daily_core = None
try:
    from daily import core as daily_core, api as daily_api
    from daily.features import challenges as daily_challenges
    daily_core.init(DATA_DIR, ADMIN_KEY, scores_con=con, scores_lock=lock, site_root=SITE_ROOT)
except Exception:
    traceback.print_exc()
    print("daily content failed to load; everything else is running", flush=True)
    daily_core = None


def daily_score(game, board, uid, name, score, prev, rank, top, now):
    """Tell the daily content about a posted score (for the Morning Edition and the challenges). Never fails a post."""
    if not daily_core or is_club(game):
        return
    try:
        best = prev is None or score > prev
        daily_core.run_sql("INSERT INTO scorelog(ts, game, board, uid, name, score, prev, best, rank, top_uid, top_name,"
                      " top_score) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                      (now, game, board, uid, name, score, prev, 1 if best else 0, rank,
                       top[0] if top else None, top[1] if top else None, top[2] if top else None))
        daily_challenges.on_score(game, board, uid, name, score, best, rank, now)
    except Exception:
        traceback.print_exc()


class Bad(Exception):
    pass


class Handler(BaseHTTPRequestHandler):
    server_version = "scores/2"

    def log_message(self, *args):
        pass

    # ------------------------------------------------------------ helpers
    def reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def parts(self):
        url = urlparse(self.path)
        return url.path.strip("/").split("/"), parse_qs(url.query)

    def body(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0 or length > 4096:
            raise Bad("size")
        data = json.loads(self.rfile.read(length))
        if not isinstance(data, dict):
            raise Bad("body")
        return data

    def big_body(self, limit=1100000):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0 or length > limit:
            raise Bad("size")
        data = json.loads(self.rfile.read(length))
        if not isinstance(data, dict):
            raise Bad("body")
        return data

    def uid_of(self, data):
        uid = str(data.get("uid", ""))
        if not UID.match(uid):
            raise Bad("uid")
        return uid

    def is_admin(self):
        key = self.headers.get("X-Admin-Key", "")
        return bool(key) and hmac.compare_digest(key, ADMIN_KEY)

    def limited(self):
        ip = self.headers.get("X-Real-IP") or self.client_address[0]
        if too_many(ip):
            self.reply(429, {"error": "too many posts, slow down"})
            return True
        return False

    def arena(self):
        """The arena-room commands: /api/scores/arena/<command>. Returns True if it was one."""
        parts = urlparse(self.path).path.strip("/").split("/")
        if len(parts) != 4 or parts[:3] != ["api", "scores", "arena"]:
            return False
        ip = self.headers.get("X-Real-IP") or self.client_address[0]
        if self.command != "POST":
            self.reply(404, {"error": "not found"})
            return True
        if arena_too_many(ip):
            self.reply(429, {"error": "slow down"})
            return True
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 32768:
                raise ValueError("size")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError("body")
        except Exception:
            self.reply(400, {"error": "bad request"})
            return True
        if parts[3] == "sync":
            code, obj = arena_sync(data)
        else:
            with arena_lock:
                code, obj = arena_post(parts[3], data, time.time())
        self.reply(code, obj)
        return True

    def live(self):
        """The live-match commands: /api/scores/live/<command>. Returns True if it was one."""
        if self.arena():
            return True
        url = urlparse(self.path)
        parts = url.path.strip("/").split("/")
        if len(parts) != 4 or parts[:3] != ["api", "scores", "live"]:
            return False
        ip = self.headers.get("X-Real-IP") or self.client_address[0]
        if live_too_many(ip):
            self.reply(429, {"error": "slow down"})
            return True
        cmd = parts[3]
        if self.command == "GET":
            if cmd != "poll":
                self.reply(404, {"error": "not found"})
                return True
            code, obj = live_poll(parse_qs(url.query))
            self.reply(code, obj)
            return True
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 16384:
                raise ValueError("size")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError("body")
        except Exception:
            self.reply(400, {"error": "bad request"})
            return True
        with live_lock:
            now = time.time()
            live_tidy(now)
            code, obj = live_post(cmd, data, now)
        self.reply(code, obj)
        return True

    # ------------------------------------------------------------ routes
    def do_GET(self):
        if d20api and self.path.startswith("/api/d20/") and d20api.handle(self):
            return
        if thingapi and self.path.startswith("/api/thingummy/") and thingapi.handle(self):
            return
        if storyapi and self.path.startswith("/api/storyteller/") and storyapi.handle(self):
            return
        if daily_core and self.path.startswith("/api/daily") and daily_api.handle(self):
            return
        if self.live():
            return
        p, q = self.parts()
        try:
            if len(p) == 4 and p[:2] == ["api", "scores"] and ID.match(p[2]) and ID.match(p[3]):
                return self.get_scores(p[2], p[3], q)
            if p == ["api", "scores", "latest"]:
                return self.get_latest(q)
            if p == ["api", "scores", "players"]:
                return self.get_players(q)
            if p == ["api", "reviews"]:
                return self.review_summary()
            if len(p) == 3 and p[:2] == ["api", "reviews"] and ID.match(p[2]):
                return self.get_reviews(p[2], q)
            if p == ["api", "requests"]:
                return self.get_requests(q)
            if p == ["api", "online"]:
                return self.get_online(q)
            if p == ["api", "me"]:
                return self.get_me(q)
            if p == ["api", "stats"]:
                return self.get_stats(q) if self.is_admin() else self.reply(403, {"error": "admin only"})
            if p == ["api", "admin", "check"]:
                return self.reply(200, {"admin": self.is_admin()})
            if p == ["api", "admin", "reviews"]:
                return self.admin_reviews() if self.is_admin() else self.reply(403, {"error": "admin only"})
            if p == ["api", "issues"]:
                return self.list_issues(q) if self.is_admin() else self.reply(403, {"error": "admin only"})
            if len(p) == 5 and p[:2] == ["api", "issues"] and NUM.match(p[2]) and p[3] == "shot" and NUM.match(p[4]):
                return self.get_shot(int(p[2]), int(p[4])) if self.is_admin() else self.reply(403, {"error": "admin only"})
            if p[:2] == ["api", "saves"] and len(p) in (2, 3):
                ip = self.headers.get("X-Real-IP") or self.client_address[0]
                if hit_limit(save_hits, ip, 60, SAVE_MAX_PER_MIN):
                    return self.reply(429, {"error": "slow down"})
                uid = (q.get("uid") or [""])[0]
                if not UID.match(uid):
                    raise Bad("uid")
                if len(p) == 2:
                    return self.list_saves(uid)
                if ID.match(p[2]):
                    return self.get_saves(uid, p[2])
        except Bad:
            return self.reply(400, {"error": "bad request"})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        if d20api and self.path.startswith("/api/d20/") and d20api.handle(self):
            return
        if thingapi and self.path.startswith("/api/thingummy/") and thingapi.handle(self):
            return
        if storyapi and self.path.startswith("/api/storyteller/") and storyapi.handle(self):
            return
        if daily_core and self.path.startswith("/api/daily") and daily_api.handle(self):
            return
        if self.live():
            return
        p, _ = self.parts()
        if p == ["api", "here"]:   # someone is on the homepage (for "online now"); memory only
            ip = self.headers.get("X-Real-IP") or self.client_address[0]
            if play_too_many(ip):
                return self.reply(429, {"error": "slow down"})
            try:
                uid = self.uid_of(self.body())
            except (Bad, ValueError, json.JSONDecodeError):
                return self.reply(400, {"error": "bad request"})
            now = int(time.time() * 1000)
            here[uid] = now
            if len(here) > 20000:
                for k in [k for k, t in here.items() if now - t > 90000]:
                    del here[k]
            return self.reply(200, {"ok": True})
        if p == ["api", "me"]:
            ip = self.headers.get("X-Real-IP") or self.client_address[0]
            if play_too_many(ip):
                return self.reply(429, {"error": "slow down"})
            try:
                return self.post_favs(self.body())
            except (Bad, ValueError, TypeError, json.JSONDecodeError):
                return self.reply(400, {"error": "bad request"})
        if p == ["api", "play"]:   # play-time pings have their own allowance, so they never block scores
            ip = self.headers.get("X-Real-IP") or self.client_address[0]
            if play_too_many(ip):
                return self.reply(429, {"error": "slow down"})
            try:
                return self.post_play()
            except (Bad, ValueError, KeyError, TypeError, json.JSONDecodeError):
                return self.reply(400, {"error": "bad request"})
        if p == ["api", "admin", "me"]:   # mark this browser as Kev's own, so his plays can be shown apart
            if not self.is_admin():
                return self.reply(403, {"error": "admin only"})
            try:
                uid = self.uid_of(self.body())
            except (Bad, ValueError, json.JSONDecodeError):
                return self.reply(400, {"error": "bad request"})
            with lock:
                con.execute("INSERT OR REPLACE INTO admin_me VALUES (?,?)", (uid, int(time.time() * 1000)))
                con.commit()
                n = con.execute("SELECT COUNT(*) FROM admin_me").fetchone()[0]
            return self.reply(200, {"ok": True, "browsers": n})
        if len(p) == 4 and p[:2] == ["api", "admin"] and p[2] in ("reviews", "live", "requests") and NUM.match(p[3]):
            if not self.is_admin():
                return self.reply(403, {"error": "admin only"})
            try:
                return self.moderate(p[2], int(p[3]), self.body())
            except (Bad, ValueError, KeyError, TypeError, json.JSONDecodeError):
                return self.reply(400, {"error": "bad request"})
        if p[:2] == ["api", "issues"]:
            ip = self.headers.get("X-Real-IP") or self.client_address[0]
            try:
                if p == ["api", "issues"]:
                    if hit_limit(issue_hits, ip, 600, 8):
                        return self.reply(429, {"error": "Lots of reports from here just now. Try again in a few minutes."})
                    return self.post_issue(self.big_body(30000))
                if len(p) == 4 and NUM.match(p[2]) and p[3] == "shot":
                    if hit_limit(shot_hits, ip, 600, 2000):
                        return self.reply(429, {"error": "slow down"})
                    return self.post_shot(int(p[2]), self.big_body())
                if len(p) == 4 and NUM.match(p[2]) and p[3] == "note":   # the page says why a picture didn't make it
                    if hit_limit(shot_hits, ip, 600, 2000):
                        return self.reply(429, {"error": "slow down"})
                    return self.post_note(int(p[2]), self.body())
                if len(p) == 4 and NUM.match(p[2]) and p[3] == "status":
                    if not self.is_admin():
                        return self.reply(403, {"error": "admin only"})
                    st = str(self.body().get("status", ""))
                    if st not in ("open", "fixed", "closed"):
                        raise Bad("status")
                    with lock:
                        con.execute("UPDATE issues SET status=? WHERE id=?", (st, int(p[2])))
                        con.commit()
                    return self.reply(200, {"ok": True})
            except Bad as e:
                return self.reply(400, {"error": "bad request: %s" % e})
            except (ValueError, KeyError, TypeError, json.JSONDecodeError) as e:
                return self.reply(400, {"error": "bad request: %s" % str(e)[:120]})
            except Exception as e:                       # shows in: journalctl -u games-scores
                traceback.print_exc()
                return self.reply(500, {"error": "server error: %s" % str(e)[:160]})
            return self.reply(404, {"error": "not found"})
        if p[:2] == ["api", "saves"] or p[:2] == ["api", "pass"]:
            ip = self.headers.get("X-Real-IP") or self.client_address[0]
            if hit_limit(save_hits, ip, 60, SAVE_MAX_PER_MIN):
                return self.reply(429, {"error": "slow down"})
            try:
                if p == ["api", "pass"]:
                    return self.get_pass(self.uid_of(self.body()))
                if p == ["api", "pass", "claim"]:
                    if hit_limit(claim_hits, ip, 600, CLAIM_MAX_PER_10MIN):
                        return self.reply(429, {"error": "too many tries, wait a few minutes"})
                    return self.claim_pass(self.body())
                if len(p) == 3 and ID.match(p[2]):
                    return self.put_save(p[2], self.big_body())
            except (Bad, ValueError, KeyError, TypeError, json.JSONDecodeError):
                return self.reply(400, {"error": "bad request"})
            return self.reply(404, {"error": "not found"})
        if self.limited():
            return
        try:
            if p == ["api", "scores", "name"]:     # is this name all right? asked when a player types one
                n = re.sub(r"[\x00-\x1f\x7f]", "", str(self.body().get("name", ""))).strip()[:24]
                return self.reply(200, {"ok": name_filter.ok(n), "name": clean_name(n)})
            if len(p) == 4 and p[:2] == ["api", "scores"] and ID.match(p[2]) and ID.match(p[3]):
                return self.post_score(p[2], p[3])
            if len(p) == 3 and p[:2] == ["api", "reviews"] and ID.match(p[2]):
                return self.post_review(p[2])
            if p == ["api", "requests"]:
                return self.post_request()
            if len(p) == 4 and p[:2] == ["api", "requests"] and NUM.match(p[2]) and p[3] == "vote":
                return self.vote(int(p[2]))
        except (Bad, ValueError, KeyError, TypeError, json.JSONDecodeError):
            return self.reply(400, {"error": "bad request"})
        self.reply(404, {"error": "not found"})

    def do_DELETE(self):
        p, _ = self.parts()
        if not self.is_admin():
            return self.reply(403, {"error": "admin only"})
        with lock:
            if len(p) == 4 and p[:2] == ["api", "reviews"] and ID.match(p[2]) and NUM.match(p[3]):
                con.execute("DELETE FROM reviews WHERE game=? AND id=?", (p[2], int(p[3])))
                online_cache["data"] = None
            elif len(p) == 3 and p[:2] == ["api", "issues"] and NUM.match(p[2]):
                iid = int(p[2])
                row = con.execute("SELECT shots FROM issues WHERE id=?", (iid,)).fetchone()
                con.execute("DELETE FROM issues WHERE id=?", (iid,))
                for n in range(1, (row[0] if row else 0) + 1):
                    try:
                        os.remove(os.path.join(SHOT_DIR, "%d-%d.img" % (iid, n)))
                    except OSError:
                        pass
            elif len(p) == 3 and p[:2] == ["api", "requests"] and NUM.match(p[2]):
                con.execute("DELETE FROM requests WHERE id=?", (int(p[2]),))
                con.execute("DELETE FROM votes WHERE request=?", (int(p[2]),))
            else:
                return self.reply(404, {"error": "not found"})
            con.commit()
        self.reply(200, {"ok": True})

    # ------------------------------------------------------------ scores
    def get_latest(self, q):
        """Newest personal bests across every game (daily boards left out), each with its place on its table."""
        try:
            limit = max(1, min(100, int(q.get("limit", ["20"])[0])))
        except ValueError:
            limit = 20
        with lock:
            rows = con.execute(
                "SELECT s.game, s.board, s.name, s.score, s.meta, s.ts,"
                " (SELECT COUNT(*) FROM scores t WHERE t.game=s.game AND t.board=s.board AND t.score>s.score) + 1"
                " FROM scores s WHERE s.board NOT LIKE 'daily-%'" + NOT_CLUB + " ORDER BY s.ts DESC LIMIT ?",
                (limit,),
            ).fetchall()
        self.reply(200, {"rows": [
            {"game": g, "board": b, "name": n, "score": sc, "meta": json.loads(m or "{}"), "ts": ts, "rank": r}
            for g, b, n, sc, m, ts, r in rows
        ]})

    def get_players(self, q):
        """Homepage high scores and player table. The same name (capitals and spaces ignored) on different devices counts as one
        player with their best score on each board, and places are worked out between players, not devices. Only names and
        scores, which are public anyway: never play time, which is counted without names. Daily boards, club copies and
        hidden games are left out. bests = [game, board, score, place, players on that board, ts, meta], newest first."""
        with lock:
            n, top = con.execute("SELECT COUNT(*), MAX(rowid) FROM scores").fetchone()
            v = "%s-%s-%s" % (n, top or 0, con.execute("SELECT MAX(ts) FROM scores").fetchone()[0] or 0)
            now = time.time()
            if people_cache["seen"] != v or now - people_cache["t"] > 60:      # changing a name alone doesn't change v
                rows = con.execute("SELECT game, board, uid, name, score, meta, ts FROM scores"
                                   " WHERE board NOT LIKE 'daily-%'" + NOT_CLUB).fetchall()
                data = join_players(rows)
                people_cache.update(seen=v, t=now, data=data, v="%08x" % zlib.crc32(json.dumps(data).encode()))
            data, v = people_cache["data"], people_cache["v"]
        if q.get("v", [""])[0] == v:
            return self.reply(200, {"v": v, "same": True})
        self.reply(200, {"v": v, "players": data})

    def get_scores(self, game, board, q):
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
            you = None                         # the player's own line, when they are further down than the rows sent
            if me and not any(r[0] == me for r in rows):
                you = con.execute("SELECT name, score, meta, ts, (SELECT COUNT(*) FROM scores t WHERE t.game=s.game AND t.board=s.board"
                                  " AND t.score>s.score) + 1 FROM scores s WHERE game=? AND board=? AND uid=?", (game, board, me)).fetchone()
        out = {"rows": [
            {"name": n, "score": s, "meta": json.loads(m or "{}"), "ts": t, "me": bool(me) and u == me}
            for u, n, s, m, t in rows
        ]}
        if you:
            out["you"] = {"name": you[0], "score": you[1], "meta": json.loads(you[2] or "{}"), "ts": you[3], "rank": you[4]}
        self.reply(200, out)

    def post_score(self, game, board):
        data = self.body()
        uid = self.uid_of(data)
        score = float(data["score"])
        if score != score or abs(score) > 1e15:
            raise Bad("score")
        meta = data.get("meta") or {}
        if not isinstance(meta, dict):
            raise Bad("meta")
        meta = json.dumps(name_filter.tidy_deep(meta))
        if len(meta) > 1000:
            raise Bad("meta size")
        name = clean_name(data.get("name", ""))
        now = int(time.time() * 1000)
        with lock:
            cur = con.execute(
                "SELECT score FROM scores WHERE game=? AND board=? AND uid=?", (game, board, uid)
            ).fetchone()
            top = con.execute("SELECT uid, name, score FROM scores WHERE game=? AND board=? ORDER BY score DESC, ts ASC"
                              " LIMIT 1", (game, board)).fetchone()
            best = cur is None or score > cur[0]
            if best:
                con.execute("INSERT OR REPLACE INTO scores VALUES (?,?,?,?,?,?,?)",
                            (game, board, uid, name, score, meta, now))
            else:
                con.execute("UPDATE scores SET name=? WHERE game=? AND board=? AND uid=?",
                            (name, game, board, uid))
            con.commit()
            mine = score if best else cur[0]
            rank = con.execute("SELECT COUNT(*) FROM scores WHERE game=? AND board=? AND score>?",
                               (game, board, mine)).fetchone()[0] + 1
        daily_score(game, board, uid, name, score, cur[0] if cur else None, rank, top, now)
        self.reply(200, {"ok": True, "best": best})

    # ------------------------------------------------------------ problem reports
    def post_issue(self, data):
        uid = self.uid_of(data)
        game = str(data.get("game", "")) or "site"
        if not ID.match(game):
            raise Bad("game")
        text = clean_text(data.get("text", ""), 2000)
        if len(text) < 3:
            return self.reply(400, {"error": "Tell us what happened first."})
        device = str(data.get("device", ""))[:20]
        info = data.get("info") or {}
        if not isinstance(info, dict):
            raise Bad("info")
        info = json.dumps(info)[:20000]
        name = clean_name(data.get("name", "")) if data.get("name") else ""
        with lock:
            cur = con.execute("INSERT INTO issues(game, uid, name, text, device, info, ts) VALUES (?,?,?,?,?,?,?)",
                              (game, uid, name, text, device, info, int(time.time() * 1000)))
            con.commit()
        self.reply(200, {"ok": True, "id": cur.lastrowid})

    def post_shot(self, iid, data):
        """A picture can come in pieces: {"slot": 1-4, "part": 0.., "final": true/false, "data": base64 piece}.
        Without "part" it is one whole picture (older pages)."""
        uid = self.uid_of(data)
        raw = base64.b64decode(str(data.get("data", "")).split(",")[-1], validate=False)
        part = int(data.get("part", 0) or 0)
        final = bool(data.get("final", True)) if "part" in data else True
        slot = int(data.get("slot", 0) or 0)
        if not 0 <= slot <= 4 or part < 0 or part > 400:
            raise Bad("slot")
        with lock:
            row = con.execute("SELECT uid, ts, shots FROM issues WHERE id=?", (iid,)).fetchone()
            if not row or row[0] != uid or time.time() * 1000 - row[1] > 2 * 3600 * 1000 or row[2] >= 4:
                return self.reply(403, {"error": "can't add a picture to that report"})
            tmp = os.path.join(SHOT_DIR, "%d-tmp-%d.part" % (iid, slot))
            have = os.path.getsize(tmp) if part > 0 and os.path.exists(tmp) else 0
            if part > 0 and not os.path.exists(tmp):
                raise Bad("missing first piece")
            if have + len(raw) > SHOT_MAX:
                try:
                    os.remove(tmp)
                except OSError:
                    pass
                return self.reply(413, {"error": "picture too big (8 MB max)"})
            with open(tmp, "ab" if part > 0 else "wb") as f:
                f.write(raw)
            if not final:
                return self.reply(200, {"ok": True, "part": part})
            with open(tmp, "rb") as f:
                head = f.read(8)
            if not (head[:3] == b"\xff\xd8\xff" or head[:8] == b"\x89PNG\r\n\x1a\n"):
                os.remove(tmp)
                raise Bad("image")
            n = row[2] + 1
            os.replace(tmp, os.path.join(SHOT_DIR, "%d-%d.img" % (iid, n)))
            con.execute("UPDATE issues SET shots=? WHERE id=?", (n, iid))
            con.commit()
        self.reply(200, {"ok": True, "n": n})

    def post_note(self, iid, data):
        uid = self.uid_of(data)
        note = clean_text(data.get("note", ""), 400)
        with lock:
            row = con.execute("SELECT uid, ts, info FROM issues WHERE id=?", (iid,)).fetchone()
            if not row or row[0] != uid or time.time() * 1000 - row[1] > 2 * 3600 * 1000:
                return self.reply(403, {"error": "can't add a note to that report"})
            try:
                info = json.loads(row[2] or "{}")
            except ValueError:
                info = {}
            info.setdefault("upload", []).append(note)
            info["upload"] = info["upload"][-8:]
            con.execute("UPDATE issues SET info=? WHERE id=?", (json.dumps(info)[:20000], iid))
            con.commit()
        self.reply(200, {"ok": True})

    def list_issues(self, q):
        st = (q.get("status") or ["all"])[0]
        sql = "SELECT id, game, uid, name, text, device, info, ts, status, shots FROM issues"
        args = ()
        if st in ("open", "fixed", "closed"):
            sql += " WHERE status=?"
            args = (st,)
        rows = con.execute(sql + " ORDER BY id DESC LIMIT 300", args).fetchall()
        counts = dict(con.execute("SELECT status, COUNT(*) FROM issues GROUP BY status").fetchall())
        out = []
        for i, g, u, n, t, d, info, ts, s, sh in rows:
            try:
                info = json.loads(info or "{}")
            except ValueError:
                info = {}
            out.append({"id": i, "game": g, "who": n or ("Anonymous · " + u[:4]), "text": t, "device": d, "info": info,
                        "ts": ts, "status": s, "shots": sh})
        self.reply(200, {"rows": out, "counts": counts})

    def get_shot(self, iid, n):
        path = os.path.join(SHOT_DIR, "%d-%d.img" % (iid, n))
        if not os.path.exists(path):
            return self.reply(404, {"error": "not found"})
        with open(path, "rb") as f:
            raw = f.read()
        self.send_response(200)
        self.send_header("Content-Type", "image/png" if raw[:4] == b"\x89PNG" else "image/jpeg")
        self.send_header("Cache-Control", "private, max-age=3600")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    # ------------------------------------------------------------ pass codes and cloud saves
    def get_pass(self, uid):
        with lock:
            row = con.execute("SELECT code FROM passes WHERE uid=?", (uid,)).fetchone()
            if not row:
                while True:
                    code = "".join(secrets.choice(PASS_ABC) for _ in range(8))
                    try:
                        con.execute("INSERT INTO passes VALUES (?,?,?)", (code, uid, int(time.time() * 1000)))
                        break
                    except sqlite3.IntegrityError:
                        continue
                con.commit()
                row = (code,)
        self.reply(200, {"code": show_code(row[0])})

    def latest_name(self, uid):
        rows = con.execute(
            "SELECT name, ts FROM scores WHERE uid=? UNION ALL SELECT name, ts FROM reviews WHERE uid=? "
            "UNION ALL SELECT name, ts FROM reviews_wait WHERE uid=? "
            "UNION ALL SELECT name, ts FROM requests WHERE uid=? ORDER BY ts DESC LIMIT 1", (uid, uid, uid, uid)).fetchone()
        return rows[0] if rows else ""

    def claim_pass(self, data):
        old = self.uid_of(data)
        code = norm_code(data.get("code", ""))
        if not code:
            return self.reply(404, {"error": "That doesn't look like a Kevarcade pass code."})
        with lock:
            row = con.execute("SELECT uid FROM passes WHERE code=?", (code,)).fetchone()
            if not row:
                return self.reply(404, {"error": "No pass with that code. Check it and try again."})
            new = row[0]
            if old != new:
                # this browser's own things join the pass owner's: saves the owner lacks, better scores, plays...
                con.execute("INSERT OR IGNORE INTO saves SELECT ?, game, k, enc, data, ts, size FROM saves WHERE uid=?", (new, old))
                for game, board, name, score, meta, ts in con.execute(
                        "SELECT game, board, name, score, meta, ts FROM scores WHERE uid=?", (old,)).fetchall():
                    cur = con.execute("SELECT score FROM scores WHERE game=? AND board=? AND uid=?", (game, board, new)).fetchone()
                    if cur is None or score > cur[0]:
                        con.execute("INSERT OR REPLACE INTO scores VALUES (?,?,?,?,?,?,?)", (game, board, new, name, score, meta, ts))
                con.execute("DELETE FROM scores WHERE uid=?", (old,))
                con.execute("UPDATE plays SET uid=? WHERE uid=?", (new, old))
                fv = {u: json.loads(l) for u, l in con.execute("SELECT uid, list FROM favs WHERE uid IN (?,?)", (new, old))}
                if old in fv:                     # the pass owner's favourites first, then this browser's
                    con.execute("INSERT OR REPLACE INTO favs VALUES (?,?,?)", (new, json.dumps(list(dict.fromkeys(fv.get(new, []) + fv[old]))[:200]), int(time.time() * 1000)))
                    con.execute("DELETE FROM favs WHERE uid=?", (old,))
                con.execute("UPDATE OR IGNORE reviews SET uid=? WHERE uid=?", (new, old))
                con.execute("UPDATE OR IGNORE reviews_wait SET uid=? WHERE uid=?", (new, old))
                con.execute("UPDATE OR IGNORE votes SET uid=? WHERE uid=?", (new, old))
                con.execute("UPDATE requests SET uid=? WHERE uid=?", (new, old))
                if con.execute("SELECT 1 FROM admin_me WHERE uid=?", (old,)).fetchone():
                    con.execute("INSERT OR REPLACE INTO admin_me VALUES (?,?)", (new, int(time.time() * 1000)))
                con.commit()
            name = self.latest_name(new)
        self.reply(200, {"uid": new, "name": name, "code": show_code(code)})

    def list_saves(self, uid):
        rows = con.execute("SELECT game, COUNT(*), MAX(ts), SUM(size) FROM saves WHERE uid=? GROUP BY game ORDER BY MAX(ts) DESC",
                           (uid,)).fetchall()
        self.reply(200, {"games": [{"game": g, "keys": n, "ts": t, "size": z} for g, n, t, z in rows]})

    def get_saves(self, uid, game):
        rows = con.execute("SELECT k, enc, data, ts, size FROM saves WHERE uid=? AND game=?", (uid, game)).fetchall()
        self.reply(200, {"keys": [{"k": k, "enc": e, "data": d, "ts": t, "size": z} for k, e, d, t, z in rows]})

    def put_save(self, game, data):
        uid = self.uid_of(data)
        k = str(data.get("k", ""))
        enc = str(data.get("enc", "raw"))
        val = data.get("data")
        if not SAVE_KEY_RE.match(k) or enc not in ("raw", "gz64") or not isinstance(val, str):
            raise Bad("save")
        size = int(data.get("size") or len(val))
        now = int(time.time() * 1000)
        ts = min(int(data.get("ts") or now), now)
        with lock:
            others = con.execute("SELECT COUNT(*), COALESCE(SUM(LENGTH(data)), 0) FROM saves WHERE uid=? AND game=? AND k<>?",
                                 (uid, game, k)).fetchone()
            total = con.execute("SELECT COALESCE(SUM(LENGTH(data)), 0) FROM saves WHERE uid=? AND NOT (game=? AND k=?)",
                                (uid, game, k)).fetchone()[0]
            if others[0] >= 40 or others[1] + len(val) > 12_000_000 or total + len(val) > 60_000_000:
                return self.reply(413, {"error": "cloud save space is full for this game"})
            old = con.execute("SELECT enc, data, ts FROM saves WHERE uid=? AND game=? AND k=?", (uid, game, k)).fetchone()
            if old and old[1] == val and old[0] == enc:
                return self.reply(200, {"ok": True, "ts": old[2], "same": True})
            if old:
                con.execute("INSERT INTO save_hist(uid, game, k, enc, data, ts) VALUES (?,?,?,?,?,?)", (uid, game, k) + tuple(old))
                con.execute("DELETE FROM save_hist WHERE uid=? AND game=? AND k=? AND id NOT IN "
                            "(SELECT id FROM save_hist WHERE uid=? AND game=? AND k=? ORDER BY id DESC LIMIT 3)",
                            (uid, game, k, uid, game, k))
            con.execute("INSERT OR REPLACE INTO saves VALUES (?,?,?,?,?,?,?)", (uid, game, k, enc, val, now, size))
            con.commit()
        self.reply(200, {"ok": True, "ts": now})

    # ------------------------------------------------------------ reviews
    def review_summary(self):
        with lock:
            rows = con.execute("SELECT game, AVG(stars), COUNT(*) FROM reviews GROUP BY game").fetchall()
        self.reply(200, {g: {"avg": round(a, 2), "count": c} for g, a, c in rows})

    def get_reviews(self, game, q):
        try:
            limit = max(1, min(100, int(q.get("limit", ["30"])[0])))
        except ValueError:
            limit = 30
        me = q.get("uid", [""])[0]
        with lock:
            avg, count = con.execute("SELECT AVG(stars), COUNT(*) FROM reviews WHERE game=?", (game,)).fetchone()
            rows = con.execute(
                "SELECT id, uid, name, stars, text, ts FROM reviews WHERE game=? ORDER BY ts DESC LIMIT ?",
                (game, limit),
            ).fetchall()
            wait = con.execute("SELECT stars, text FROM reviews_wait WHERE game=? AND uid=?", (game, me)).fetchone() if me else None
            mine = wait or (con.execute("SELECT stars, text FROM reviews WHERE game=? AND uid=?", (game, me)).fetchone() if me else None)
        self.reply(200, {
            "avg": round(avg, 2) if avg else 0, "count": count,
            "mine": {"stars": mine[0], "text": mine[1], "waiting": bool(wait)} if mine else None,
            "rows": [{"id": i, "name": n, "stars": s, "text": t, "ts": ts, "me": bool(me) and u == me}
                     for i, u, n, s, t, ts in rows],
        })

    def post_review(self, game):
        data = self.body()
        uid = self.uid_of(data)
        stars = int(data["stars"])
        if not 1 <= stars <= 5:
            raise Bad("stars")
        text = clean_text(data.get("text", ""), 600)
        name = clean_name(data.get("name", ""))
        now = int(time.time() * 1000)
        live = self.is_admin()   # Kev's own go straight up
        with lock:
            self.put_review("reviews" if live else "reviews_wait", game, uid, name, stars, text, now)
            if live:
                con.execute("DELETE FROM reviews_wait WHERE game=? AND uid=?", (game, uid))
            con.commit()
        self.reply(200, {"ok": True, "waiting": not live})

    @staticmethod
    def put_review(table, game, uid, name, stars, text, ts):
        con.execute(
            f"INSERT INTO {table}(game, uid, name, stars, text, ts) VALUES (?,?,?,?,?,?)"
            " ON CONFLICT(game, uid) DO UPDATE SET name=excluded.name, stars=excluded.stars,"
            " text=excluded.text, ts=excluded.ts", (game, uid, name, stars, text, ts))

    def admin_reviews(self):
        with lock:
            wait = con.execute(
                "SELECT w.id, w.game, w.name, w.stars, w.text, w.ts, r.stars, r.text FROM reviews_wait w"
                " LEFT JOIN reviews r ON r.game=w.game AND r.uid=w.uid ORDER BY w.ts LIMIT 300").fetchall()
            live = con.execute("SELECT id, game, name, stars, text, ts FROM reviews ORDER BY ts DESC LIMIT 300").fetchall()
            reqs = con.execute("SELECT COUNT(*) FROM requests WHERE COALESCE(status,'new')='new'").fetchone()[0]
        self.reply(200, {
            "waiting": [{"id": i, "game": g, "name": n, "stars": s, "text": t, "ts": ts,
                         "was": {"stars": ws, "text": wt} if ws else None} for i, g, n, s, t, ts, ws, wt in wait],
            "live": [{"id": i, "game": g, "name": n, "stars": s, "text": t, "ts": ts} for i, g, n, s, t, ts in live],
            "requests": reqs})

    def moderate(self, what, rid, data):
        """Kev's yes or no: a waiting review, a live review (take it down) or a game request."""
        with lock:
            if what == "requests":
                st = data.get("status")
                if st not in ("new", "yes"):
                    raise Bad("status")
                n = con.execute("UPDATE requests SET status=? WHERE id=?", (st, rid)).rowcount
                con.commit()
                return self.reply(200 if n else 404, {"ok": bool(n)})
            src, dst = ("reviews_wait", "reviews") if what == "reviews" else ("reviews", "reviews_wait")
            row = con.execute(f"SELECT game, uid, name, stars, text, ts FROM {src} WHERE id=?", (rid,)).fetchone()
            if not row:
                return self.reply(404, {"error": "not found"})
            do = data.get("do")
            if what == "reviews":
                if do not in ("approve", "reject"):
                    raise Bad("do")
                if do == "approve" and int(data["ts"]) != row[5]:
                    return self.reply(409, {"error": "They changed it since you looked. Read it again first."})
            if do == "approve":
                self.put_review(dst, *row)
            elif what == "live":        # a newer version already waiting stays as it is
                con.execute(f"INSERT OR IGNORE INTO {dst}(game, uid, name, stars, text, ts) VALUES (?,?,?,?,?,?)", row)
            con.execute(f"DELETE FROM {src} WHERE id=?", (rid,))
            con.commit()
            online_cache["data"] = None
        self.reply(200, {"ok": True})

    # ------------------------------------------------------------ requests
    def get_requests(self, q):
        """Requests are private: the admin key gets them all, everyone else only the ones sent from their own browser."""
        me = q.get("uid", [""])[0]
        admin = self.is_admin()
        if not admin and not UID.match(me):
            return self.reply(200, {"rows": []})
        with lock:
            rows = con.execute(
                "SELECT r.id, r.uid, r.name, r.text, r.ts, COUNT(v.uid),"
                " SUM(CASE WHEN v.uid=? THEN 1 ELSE 0 END), COALESCE(r.status,'new'), COALESCE(r.club,'')"
                " FROM requests r LEFT JOIN votes v ON v.request=r.id"
                + " WHERE COALESCE(r.status,'new')<>'old'" + ("" if admin else " AND r.uid=?") +
                " GROUP BY r.id ORDER BY COUNT(v.uid) DESC, r.ts DESC LIMIT 500",
                (me,) if admin else (me, me),
            ).fetchall()
        self.reply(200, {"admin": admin, "rows": [
            dict({"id": i, "name": n, "text": t, "ts": ts, "votes": v if admin else 1, "voted": bool(mv), "me": bool(me) and u == me},
                 **({"status": st, "club": cb} if admin else {}))
            for i, u, n, t, ts, v, mv, st, cb in rows
        ]})

    # ------------------------------------------------------------ play time (anonymous, per browser ID)
    def post_play(self):
        """A game page reports active play time: {"uid", "game", "sid", "add": seconds since its last report}."""
        data = self.body()
        uid = self.uid_of(data)
        game, sid = str(data.get("game", "")), str(data.get("sid", ""))
        if not ID.match(game) or game in NOT_GAMES or not SID.match(sid) or not os.path.isdir(os.path.join(SITE_ROOT, game)):
            raise Bad("game")
        add = max(0, min(60, int(float(data.get("add", 0)))))
        dev = str(data.get("dev", ""))
        dev = dev if dev in ("phone", "tablet", "desktop") else None
        now = int(time.time() * 1000)
        with lock:
            cur = con.execute("SELECT uid FROM plays WHERE sid=?", (sid,)).fetchone()
            if cur is None:
                con.execute("INSERT INTO plays(sid, uid, game, started, last, seconds, dev) VALUES (?,?,?,?,?,?,?)", (sid, uid, game, now, now, add, dev))
            elif cur[0] == uid:
                con.execute("UPDATE plays SET last=?, seconds=seconds+? WHERE sid=?", (now, add, sid))
            con.commit()
        self.reply(200, {"ok": True})

    def get_online(self, q):
        """Public: who is on Kevarcade right now, plus recent activity.
        Only names players chose themselves (for a score or review) are shown; everyone else is counted.
        Requests are private, so they never appear here."""
        now = int(time.time() * 1000)
        me = q.get("uid", [""])[0]
        if online_cache["data"] is None or now - online_cache["t"] > 5000:
            with lock:
                live = con.execute("SELECT uid, game, MAX(last) FROM plays WHERE last>=? GROUP BY uid ORDER BY MAX(last) DESC", (now - 90000,)).fetchall()
                names = {}
                for tbl in ("reviews", "scores"):
                    for u, n in con.execute(f"SELECT uid, name FROM {tbl} ORDER BY ts"):
                        names[u] = n
                sc = con.execute("SELECT game, board, name, score, ts FROM scores WHERE board NOT LIKE 'daily-%'" + NOT_CLUB + " ORDER BY ts DESC LIMIT 8").fetchall()
                rv = con.execute("SELECT game, name, stars, ts FROM reviews WHERE 1" + NOT_CLUB + " ORDER BY ts DESC LIMIT 4").fetchall()
                newp = con.execute("SELECT COUNT(*) FROM (SELECT uid FROM plays GROUP BY uid HAVING MIN(started)>=?)", (now - 86400000,)).fetchone()[0]
            playing = {u: g for u, g, _ in live}
            browsing = [u for u, t in here.items() if now - t <= 90000 and u not in playing]
            recent = ([{"kind": "score", "game": g, "board": b, "name": n, "score": v, "ts": t} for g, b, n, v, t in sc]
                      + [{"kind": "review", "game": g, "name": n, "stars": st, "ts": t} for g, n, st, t in rv])
            recent.sort(key=lambda x: -x["ts"])
            online_cache["t"], online_cache["data"] = now, (playing, browsing, names, recent[:10], newp)
        playing, browsing, names, recent, newp = online_cache["data"]
        games = {}
        for u, g in playing.items():
            if g in HIDDEN:
                continue
            o = games.setdefault(g, {"game": g, "players": 0, "names": [], "me": False})
            o["players"] += 1
            if u == me:
                o["me"] = True
            elif u in names and len(o["names"]) < 6:
                o["names"].append(names[u])
        self.reply(200, {
            "total": len(playing) + len(browsing),
            "playing": len(playing), "browsing": len(browsing),
            "games": sorted(games.values(), key=lambda x: -x["players"]),
            "people": [{"name": names[u], "game": g} for u, g in playing.items() if u != me and u in names and g not in HIDDEN][:12],
            "you": {"playing": playing.get(me), "named": me in names},
            "newToday": newp,
            "recent": recent,
        })

    def get_me(self, q):
        """One browser's own history: time per game and best scores. Used for 'Picked for you'."""
        uid = q.get("uid", [""])[0]
        if not UID.match(uid):
            raise Bad("uid")
        with lock:
            games = con.execute("SELECT game, COUNT(*), SUM(seconds), MAX(last) FROM plays WHERE uid=? GROUP BY game", (uid,)).fetchall()
            sc = con.execute("SELECT game, board, score, ts FROM scores WHERE uid=? AND board NOT LIKE 'daily-%'", (uid,)).fetchall()
            fv = con.execute("SELECT list, ts FROM favs WHERE uid=?", (uid,)).fetchone()
            plays = con.execute("SELECT game, started, seconds FROM plays WHERE uid=? AND seconds>0" + NOT_CLUB +
                                " ORDER BY started DESC LIMIT 5000", (uid,)).fetchall() if q.get("plays") else None
        out = {"plays": plays} if plays is not None else {}
        self.reply(200, {
            **out,
            "favs": {"list": json.loads(fv[0]), "ts": fv[1]} if fv else None,
            "games": {g: {"sessions": n, "seconds": s or 0, "last": l} for g, n, s, l in games},
            "scores": [{"game": g, "board": b, "score": v, "ts": t} for g, b, v, t in sc],
        })

    def post_favs(self, data):
        """A player's own favourites list, kept so it follows their Kevarcade pass. Nobody else is ever sent it."""
        uid, full, ops = self.uid_of(data), data.get("favs"), data.get("ops")
        ok = lambda g: isinstance(g, str) and bool(ID.match(g))
        if full is not None and not (isinstance(full, list) and len(full) <= 200 and all(map(ok, full))):
            raise Bad("favs")
        if full is None and not (isinstance(ops, list) and len(ops) <= 200 and all(isinstance(o, list) and len(o) == 2 and ok(o[0]) for o in ops)):
            raise Bad("ops")
        now = int(time.time() * 1000)
        with lock:
            cur = con.execute("SELECT list FROM favs WHERE uid=?", (uid,)).fetchone()
            l = full if full is not None else json.loads(cur[0]) if cur else []
            for g, on in ops or []:               # one change at a time, so a device with an old copy can't wipe the list
                l = [x for x in l if x != g] if not on else l if g in l else l + [g]
            l = list(dict.fromkeys(l))[:200]
            con.execute("INSERT OR REPLACE INTO favs VALUES (?,?,?)", (uid, json.dumps(l), now))
            con.commit()
        self.reply(200, {"favs": {"list": l, "ts": now}})

    def get_stats(self, q):
        """Admin only: how games are played, for deciding what to make next.
        ?who=others (default: everyone but Kev's marked browsers), me (just Kev) or all."""
        who = q.get("who", ["others"])[0]
        mine = "(SELECT uid FROM admin_me)"
        f = {"others": f" AND uid NOT IN {mine}", "me": f" AND uid IN {mine}"}.get(who, "")
        fp = {"others": f" AND p.uid NOT IN {mine}", "me": f" AND p.uid IN {mine}"}.get(who, "")
        now = int(time.time() * 1000)
        week, day = now - 7 * 86400000, 86400000
        with lock:
            per = con.execute(
                "SELECT game, COUNT(DISTINCT uid), COUNT(*), SUM(seconds), MAX(last),"
                " COUNT(DISTINCT CASE WHEN started>=? THEN uid END), SUM(CASE WHEN started>=? THEN 1 ELSE 0 END),"
                " SUM(CASE WHEN started>=? THEN seconds ELSE 0 END),"
                " SUM(CASE WHEN dev IN ('phone','tablet') THEN seconds ELSE 0 END)"
                " FROM plays WHERE seconds>=10" + f + " GROUP BY game", (week, week, week)).fetchall()
            back = dict(con.execute(
                "SELECT game, COUNT(*) FROM (SELECT game, uid FROM plays WHERE seconds>=10" + f + " GROUP BY game, uid"
                " HAVING COUNT(*)>=2 AND MAX(started)-MIN(started)>3600000) GROUP BY game").fetchall())
            scorers = dict(con.execute("SELECT game, COUNT(DISTINCT uid) FROM scores WHERE board NOT LIKE 'daily-%'" + f + " GROUP BY game").fetchall())
            revs = {g: (a, c) for g, a, c in con.execute("SELECT game, AVG(stars), COUNT(*) FROM reviews GROUP BY game").fetchall()}
            daily = con.execute(
                "SELECT (p.started/?)*?, COUNT(DISTINCT p.uid), COUNT(*), SUM(p.seconds),"
                " COUNT(DISTINCT CASE WHEN f.first/? = p.started/? THEN p.uid END)"
                " FROM plays p JOIN (SELECT uid, MIN(started) AS first FROM plays WHERE seconds>=10 GROUP BY uid) f ON f.uid = p.uid"
                " WHERE p.started>=? AND p.seconds>=10" + fp + " GROUP BY p.started/? ORDER BY 1",
                (day, day, day, day, now - 14 * day, day)).fetchall()
            tot = con.execute(
                "SELECT COUNT(DISTINCT uid), COUNT(*), SUM(seconds), COUNT(DISTINCT CASE WHEN started>=? THEN uid END)"
                " FROM plays WHERE seconds>=10" + f, (week,)).fetchone()
            hours = con.execute("SELECT (started/3600000)%24, COUNT(*), SUM(seconds) FROM plays WHERE seconds>=10" + f + " GROUP BY 1").fetchall()
            devs = con.execute("SELECT COALESCE(dev,'unknown'), COUNT(DISTINCT uid), COUNT(*), SUM(seconds) FROM plays WHERE seconds>=10" + f + " GROUP BY 1").fetchall()
            me_set = {r[0] for r in con.execute("SELECT uid FROM admin_me").fetchall()}
            # a player's name is whatever they typed for a high score, review or request (newest wins)
            names = {}
            for tbl, col in (("requests", "ts"), ("reviews_wait", "ts"), ("reviews", "ts"), ("scores", "ts")):
                for u, n in con.execute(f"SELECT uid, name FROM {tbl} ORDER BY {col}"):
                    names[u] = n
            nowp = con.execute("SELECT uid, game, seconds, started, dev FROM plays WHERE last>=? ORDER BY last DESC LIMIT 50", (now - 120000,)).fetchall()
            players = con.execute(
                "SELECT uid, COUNT(*), SUM(seconds), COUNT(DISTINCT game), MIN(started), MAX(last), GROUP_CONCAT(DISTINCT dev)"
                " FROM plays WHERE seconds>=10" + f + " GROUP BY uid ORDER BY MAX(last) DESC LIMIT 300").fetchall()
            tops = {}
            for u, g, sec in con.execute("SELECT uid, game, SUM(seconds) FROM plays WHERE seconds>=10" + f + " GROUP BY uid, game"):
                if sec > tops.get(u, ("", -1))[1]:
                    tops[u] = (g, sec)
            reviews = con.execute("SELECT game, name, stars, text, ts FROM reviews ORDER BY ts DESC LIMIT 10").fetchall()
            mine_n = len(me_set)

        def label(u):
            return names.get(u) or ("You" if u in me_set else "Anonymous · " + u[:4])
        games = []
        for g, players_n, sessions, secs, last, p7, s7, secs7, touch in per:
            r = revs.get(g)
            games.append({"game": g, "players": players_n, "sessions": sessions, "seconds": secs or 0, "last": last,
                          "players7": p7, "sessions7": s7 or 0, "seconds7": secs7 or 0, "returning": back.get(g, 0),
                          "touch": touch or 0, "scorers": scorers.get(g, 0),
                          "rating": round(r[0], 2) if r else None, "reviews": r[1] if r else 0})
        self.reply(200, {
            "who": who, "myBrowsers": mine_n,
            "totals": {"players": tot[0] or 0, "sessions": tot[1] or 0, "seconds": tot[2] or 0, "players7": tot[3] or 0},
            "games": sorted(games, key=lambda x: -x["seconds"]),
            "daily": [{"day": d, "players": p, "sessions": n, "seconds": sec or 0, "new": nw} for d, p, n, sec, nw in daily],
            "hours": [{"hour": h, "sessions": n, "seconds": sec or 0} for h, n, sec in hours],
            "devices": [{"dev": d, "players": p, "sessions": n, "seconds": sec or 0} for d, p, n, sec in devs],
            "now": [{"name": label(u), "me": u in me_set, "game": g, "seconds": sec, "started": st, "dev": dv} for u, g, sec, st, dv in nowp],
            "players": [{"name": label(u), "me": u in me_set, "named": u in names, "sessions": n, "seconds": sec or 0, "games": ng,
                         "first": fs, "last": ls, "devices": [d for d in (dv or "").split(",") if d], "top": tops.get(u, ("", 0))[0]}
                        for u, n, sec, ng, fs, ls, dv in players],
            "reviews": [{"game": g, "name": n, "stars": st, "text": t, "ts": ts} for g, n, st, t, ts in reviews],
        })

    def post_request(self):
        data = self.body()
        uid = self.uid_of(data)
        text = clean_text(data.get("text", ""), 300)
        if len(text) < 3:
            raise Bad("text")
        name = clean_name(data.get("name", ""))
        club = str(data.get("club", "") or "")
        club = club if club in CLUB_IDS else ""     # asked for on a club's own page (shared/club.js)
        now = int(time.time() * 1000)
        with lock:
            # players can't see each other's requests, so the same words sent again count as a vote for the first one
            same = con.execute("SELECT id FROM requests WHERE text=? COLLATE NOCASE AND COALESCE(status,'new')<>'old' ORDER BY id LIMIT 1", (text,)).fetchone()
            rid = same[0] if same else con.execute("INSERT INTO requests(uid, name, text, ts, club) VALUES (?,?,?,?,?)", (uid, name, text, now, club)).lastrowid
            if same and club:
                con.execute("UPDATE requests SET club=? WHERE id=?", (club, rid))
            con.execute("INSERT OR IGNORE INTO votes VALUES (?,?)", (rid, uid))
            con.commit()
        self.reply(200, {"ok": True})

    def vote(self, rid):
        data = self.body()
        uid = self.uid_of(data)
        with lock:
            if not con.execute("SELECT 1 FROM requests WHERE id=?", (rid,)).fetchone():
                return self.reply(404, {"error": "not found"})
            if con.execute("SELECT 1 FROM votes WHERE request=? AND uid=?", (rid, uid)).fetchone():
                con.execute("DELETE FROM votes WHERE request=? AND uid=?", (rid, uid))
                voted = False
            else:
                con.execute("INSERT INTO votes VALUES (?,?)", (rid, uid))
                voted = True
            con.commit()
        self.reply(200, {"ok": True, "voted": voted})


def watched_files():
    """This file plus the code of the packages it loads (d20, storyteller, thingummy, daily; not their tests or data)."""
    here = os.path.dirname(os.path.abspath(__file__))
    out = [os.path.abspath(__file__), os.path.join(here, "names.py")]
    for pkg in ("d20", "storyteller", "thingummy", "daily", os.path.join("daily", "features")):
        d = os.path.join(here, pkg)
        if os.path.isdir(d):
            for f in sorted(os.listdir(d)):
                if f.endswith(".py"):
                    out.append(os.path.join(d, f))
    return out


def code_stamp():
    stamp = []
    for f in watched_files():
        try:
            stamp.append((f, os.path.getmtime(f)))
        except OSError:
            pass
    return stamp


def restart_when_changed():
    # When a new version is pulled, exit so systemd starts it. Exit code 3 (not 0) so the service comes back
    # even if the unit only has Restart=on-failure. A new file that doesn't compile is skipped (the old code
    # keeps running) instead of taking the scores down. Watches this file and the packages it loads.
    import py_compile
    here = os.path.dirname(os.path.abspath(__file__))
    start = code_stamp()
    while True:
        time.sleep(20)
        try:
            now = code_stamp()
            if now == start:
                continue
            time.sleep(3)                     # let git finish writing the files
            if code_stamp() != now:
                continue
            try:
                for f, _ in now:
                    py_compile.compile(f, cfile=os.path.join(here, ".restart-check.pyc"), doraise=True)
            except Exception as e:
                print("new code doesn't compile, keeping the old one running:", e, flush=True)
                start = now
                continue
            print("code changed, restarting", flush=True)
            os._exit(3)
        except OSError:
            pass


class Server(ThreadingHTTPServer):
    # the standard queue of 5 waiting connections overflowed when a few online players were each making 40+ requests
    # a second through Nginx; a dropped connection is only retried after a second, which players felt as the game freezing
    request_queue_size = 512
    daemon_threads = True


if __name__ == "__main__":
    threading.Thread(target=restart_when_changed, daemon=True).start()
    Server(("127.0.0.1", PORT), Handler).serve_forever()
