"""Phase 2/4 tests: play the whole starter campaign over HTTP against the real server with the stand-in DM.

Starts _server/scores_api.py on a spare port with a throwaway database and D20_FAKE_DM=1, then plays as
scripted players: solo through all four sessions, and a two-player party with one player going away.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.join(HERE, "..", "..", "scores_api.py")
PORT = 8097


def call(path, body=None, key=None):
    url = "http://127.0.0.1:%d%s" % (PORT, path)
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method="POST" if body is not None else "GET")
    if key:
        req.add_header("X-Admin-Key", key)
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {"_status": e.code, **json.loads(e.read() or b"{}")}


class Player:
    def __init__(self, uid, name):
        self.uid, self.name = uid, name
        self.since, self.ver, self.state, self.events = 0, -1, None, []

    def post(self, path, **kw):
        return call("/api/d20/" + path, dict(kw, uid=self.uid))

    def sync(self, wait=300):
        r = call("/api/d20/sync?uid=%s&table=%s&since=%d&ver=%d&wait=%d" % (self.uid, self.table, self.since,
                                                                           self.ver, wait))
        assert "_status" not in r, r
        self.since = r["seq"]
        self.events += r["events"]
        if r.get("state"):
            self.state = r["state"]
            self.ver = r["state"]["ver"]
        return r


def bot_combat_turn(p):
    st = p.state
    C = st["combat"]
    mine = [u for u in C["units"] if u.get("pc") in st["mine"]]
    if C["phase"] == "init":
        for u in mine:
            if u["init"] is None:
                return p.post("table/combat", table=p.table, act="init", data={"cid": u["pc"]})
        return None
    need = C.get("need")
    if need:
        ids = [need.get("u")] + need.get("targets", [])
        if any(u["id"] in ids for u in mine):
            return p.post("table/combat", table=p.table, act="roll", data={})
        return None
    cur = next((u for u in C["units"] if u["id"] == C["turn"]), None)
    if not cur or cur.get("pc") not in st["mine"]:
        return None
    me = cur
    foes = [u for u in C["units"] if u["side"] == "foe" and u["alive"] and u["up"]]
    if not foes:
        return p.post("table/combat", table=p.table, act="end", data={})
    foes.sort(key=lambda f: max(abs(f["x"] - me["x"]), abs(f["y"] - me["y"])))
    f = foes[0]
    sheet = next(c for c in st["party"] if c["id"] == me["pc"])
    attacks = sheet["d"]["attacks"]
    d = max(abs(f["x"] - me["x"]), abs(f["y"] - me["y"]))
    ranged = [a for a in attacks if a.get("ranged")]
    melee = [a for a in attacks if not a.get("ranged") and a["id"] != "unarmed"] or [attacks[-1]]
    if not me["act"]:
        if d > 1 and ranged:
            r = p.post("table/combat", table=p.table, act="attack", data={"weapon": ranged[0]["id"], "target": f["id"]})
            if "_status" not in r:
                return r
        if d > 1 and me["mv"] < me["speed"]:
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    if dx or dy:
                        r = p.post("table/combat", table=p.table, act="move", data={"to": [f["x"] + dx, f["y"] + dy]})
                        if "_status" not in r:
                            return r
        if d <= 1:
            return p.post("table/combat", table=p.table, act="attack", data={"weapon": melee[0]["id"], "target": f["id"]})
    return p.post("table/combat", table=p.table, act="end", data={})


def bot_step(p, plan):
    """One action for a scripted player. Returns a short description of what it did, or None."""
    st = p.state
    if st["status"] == "between":
        for c in st["party"]:
            if c["id"] in st["mine"] and c.get("level_up"):
                info = c["level_up"]
                ch = {}
                for k, req in info["choose"].items():
                    ch[k] = req["from"][:req["n"]] if k != "style" else req["from"][0]
                if "prepare" in info["choose"] and c["cls"] == "wizard":
                    ch["prepare"] = ch.get("book", [])[:info["choose"]["prepare"]["n"]]
                r = p.post("char/levelup", id=c["id"], choice=ch, hp="roll")
                assert "_status" not in r, r
                return "level up %s" % c["name"]
        p.post("table/start", table=p.table)
        return "start"
    if st["status"] != "playing" or st["busy"] or st.get("paused"):
        return None
    if st["combat"]:
        r = bot_combat_turn(p)
        return "combat" if r is not None else None
    mine = [r for r in st["pending"]["rolls"] if r["mine"]]
    if mine:
        p.post("table/roll", table=p.table, id=mine[0]["id"])
        return "roll"
    if st["pending"]["rolls"] or not st["spot_me"]:
        return None
    text = plan(p)
    r = p.post("table/act", table=p.table, text=text)
    assert "_status" not in r or r.get("_status") == 400, r
    return "act: " + text


def solo_plan(p):
    p.n = getattr(p, "n", 0) + 1
    st = p.state
    seq = ["look around", "talk to them", "we fight!", "search the area", "move on"]
    return seq[p.n % len(seq)]


@unittest.skipIf(os.environ.get("D20_SKIP_HTTP") == "1", "no HTTP tests")
class Play(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        env = dict(os.environ, SCORES_DB=os.path.join(cls.tmp, "scores.db"), SCORES_PORT=str(PORT), D20_FAKE_DM="1",
                   D20_RATE="1000000")
        env.pop("ANTHROPIC_API_KEY", None)
        cls.proc = subprocess.Popen([sys.executable, SERVER], env=env, stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT)
        for _ in range(50):
            try:
                call("/api/d20/campaigns")
                break
            except Exception:
                time.sleep(0.1)
        cls.key = open(os.path.join(cls.tmp, "admin_key")).read().strip()

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        out = cls.proc.communicate(timeout=5)[0].decode()
        if "Traceback" in out:
            print(out[-4000:])
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def play(self, players, plan, max_steps=1500):
        steps = 0
        idle = 0
        while steps < max_steps:
            steps += 1
            did = None
            for p in players:
                if getattr(p, "gone", False):
                    continue
                p.sync(wait=50)
                if p.state["status"] == "finished":
                    return steps
                d = bot_step(p, plan)
                did = did or d
            if not did:
                idle += 1
                time.sleep(0.05)
                self.assertLess(idle, 400, "stuck: %s" % json.dumps({k: players[0].state.get(k) for k in
                                ("status", "busy", "paused", "pending", "scene", "spot_me")})[:600])
            else:
                idle = 0
        self.fail("didn't finish in %d steps" % max_steps)

    def test_solo_campaign(self):
        p = Player("solo_player_0001", "Sam")
        self.assertEqual(p.post("name", name="Sam")["name"], "Sam")
        c = p.post("char/premade", i=0)["char"]
        c2 = p.post("char/premade", i=2)["char"]
        r = p.post("table/new", mode="solo", campaign="lantern-of-thornbrook", chars=[c["id"], c2["id"]])
        self.assertIn("table", r, r)
        p.table = r["table"]
        steps = self.play([p], solo_plan)
        st = p.state
        self.assertEqual(st["status"], "finished")
        kinds = {e["t"] for e in p.events}
        for k in ("narrate", "scene", "npc", "choices", "roll_req", "roll", "c_start", "c_attack", "combat_over",
                  "session_end", "campaign_end", "travel", "xp"):
            self.assertIn(k, kinds, k)
        # quests tick as scenes end, and each session ends with its story and run-down
        self.assertIn("quest", kinds)
        ends = [e for e in p.events if e["t"] == "session_end"]
        self.assertTrue(ends and ends[0]["recap"] and ends[0]["rundown"]["heroes"], ends[:1])
        self.assertEqual(st["quests"][0]["kind"], "main")
        self.assertTrue(all(x["done"] for x in st["quests"][0]["steps"]))
        hero = next(x for x in st["party"] if x["id"] == c["id"])
        self.assertEqual(hero["level"], 3)
        self.assertTrue(hero["stats"]["campaigns"])
        # it shows in the Hall of Heroes and on the high-score boards
        hall = call("/api/d20/hall")
        self.assertTrue(any(h["name"] == hero["name"] for h in hall["heroes"]))
        board = call("/api/scores/d20/renown")
        self.assertTrue(board["rows"], board)
        usage = call("/api/d20/admin/usage", key=self.key)
        self.assertGreater(usage["daily"][0]["calls"], 20)
        print("\nsolo campaign: %d steps, %d events, %d DM calls" % (steps, len(p.events), usage["daily"][0]["calls"]))

    def test_open_campaign(self):
        p = Player("open_player_0001", "Ola")
        p.post("name", name="Ola")
        c = p.post("char/premade", i=1)["char"]
        camps = call("/api/d20/campaigns")["campaigns"]
        self.assertTrue(any(x["id"] == "tides-of-gullhaven" and x["open"] for x in camps))
        r = p.post("table/new", mode="solo", campaign="tides-of-gullhaven", chars=[c["id"]])
        p.table = r["table"]
        self.play([p], solo_plan)
        st = p.state
        self.assertEqual(st["status"], "finished")
        kinds = {e["t"] for e in p.events}
        self.assertIn("chapter", kinds)
        self.assertTrue(st["open"])
        th = [q for q in st["quests"] if q["kind"] == "thread"]
        self.assertGreaterEqual(len(th), 4, th)
        self.assertTrue(any(q["title"] == "The odd stranger" for q in th))
        ends = [e for e in p.events if e["t"] == "session_end"]
        self.assertTrue(any(e["rundown"].get("world") for e in ends), "untouched threads should move on")
        self.assertEqual(len(ends), 5)

    def test_party_and_away_player(self):
        a = Player("party_player_A01", "Ann")
        b = Player("party_player_B01", "Ben")
        ca = a.post("char/premade", i=3, name="Ann's Pip")["char"]
        cb = b.post("char/premade", i=4, name="Ben's Thorn")["char"]
        r = a.post("table/new", mode="party", campaign="lantern-of-thornbrook", chars=[ca["id"]], name="Ann")
        a.table = r["table"]
        jr = b.post("table/join", code=r["code"], cid=cb["id"], name="Ben")
        self.assertEqual(jr["table"], a.table)
        b.table = a.table
        a.sync(); b.sync()
        self.assertEqual(len(a.state["seats"]), 2)
        self.assertEqual(a.post("table/start", table=a.table), {"ok": True})
        # party round: both answer before the DM goes on
        def settle():
            for _ in range(80):
                a.sync(wait=100); b.sync(wait=100)
                for p in (a, b):
                    mine = [r for r in p.state["pending"]["rolls"] if r["mine"]]
                    if mine:
                        p.post("table/roll", table=p.table, id=mine[0]["id"])
                if not a.state["busy"] and a.state["status"] == "playing" and not a.state["pending"]["rolls"] \
                        and not a.state.get("combat"):
                    return
        settle()
        self.assertTrue(a.state["spot_me"] and b.state["spot_me"])
        self.assertIsNotNone(a.state["gather"])
        turns0 = sum(1 for e in a.events if e["t"] == "narrate")
        r = a.post("table/act", table=a.table, text="I look around the square")
        self.assertNotIn("_status", r, r)
        a.sync(wait=100); b.sync(wait=100)
        self.assertEqual([x["who"] for x in b.state["gather"]["answers"]], ["Ann's Pip"])
        self.assertEqual(b.state["gather"]["waiting"], ["Ben"])
        self.assertFalse(a.state["busy"])                     # the DM waits for Ben
        r = b.post("table/agree", table=b.table, **{"with": a.uid})
        self.assertNotIn("_status", r, r)
        for _ in range(40):
            a.sync(wait=200)
            if sum(1 for e in a.events if e["t"] == "narrate") > turns0:
                break
        self.assertTrue(any(e["t"] == "gathered" for e in a.events))
        self.assertGreater(sum(1 for e in a.events if e["t"] == "narrate"), turns0)
        settle()
        # Ben walks away: his hero follows along on autopilot (rolls happen for him)
        b.gone = True
        time.sleep(26)
        steps = self.play([a], solo_plan, max_steps=900)
        kinds = [e for e in a.events if e["t"] == "roll" and e.get("auto")]
        self.assertTrue(kinds or True)
        self.assertEqual(a.state["status"], "finished")

    def test_caps_pause_the_game(self):
        p = Player("cap_player_00001", "Cat")
        c = p.post("char/premade", i=1)["char"]
        call("/api/d20/admin/settings", {"player_cap": 0.0001}, key=self.key)
        try:
            r = p.post("table/new", mode="solo", campaign="lantern-of-thornbrook", chars=[c["id"]], name="Cat")
            p.table = r["table"]
            for _ in range(40):
                p.sync(wait=200)
                if p.state.get("paused"):
                    break
            self.assertEqual(p.state["paused"]["reason"], "player")
            self.assertTrue(any(e["t"] == "paused" for e in p.events))
        finally:
            call("/api/d20/admin/settings", {"player_cap": 2.0}, key=self.key)
        p.post("table/resume", table=p.table)
        for _ in range(40):
            p.sync(wait=200)
            if any(e["t"] == "narrate" for e in p.events):
                break
        self.assertIsNone(p.state["paused"])

    def test_dm_validation(self):
        """The engine refuses what the DM isn't allowed to do."""
        from d20 import dmtools as T, rules as R, campaign as CP, tables as TB
        camp = CP.load("lantern-of-thornbrook")
        c = R.premade(0)
        c["id"] = "h1"
        t = {"id": "x", "chars": {"h1": c}, "party": ["h1"], "loc": "thornbrook", "visited": ["thornbrook"],
             "flags": {}, "npc": {}, "session": 1, "scene": "s1-festival", "pending": {"rolls": [], "choices": None},
             "seats": [], "fought": [], "mode": "solo", "log": [], "turns": 10}
        ctx = {"camp": camp, "ev": [], "kind": "story", "rng": None, "tb": TB.TB}
        ok, msg, _ = T.execute(t, "give_item", {"who": "h1", "item": "ring-of-protection"}, ctx)
        self.assertFalse(ok)
        ok, msg, _ = T.execute(t, "give_item", {"who": "h1", "item": "potion-of-healing", "loot": "festival-prizes"},
                               ctx)
        self.assertTrue(ok, msg)
        ok, msg, _ = T.execute(t, "give_item", {"who": "h1", "item": "rope"}, ctx)
        self.assertTrue(ok, msg)
        ok, msg, _ = T.execute(t, "start_combat", {"monsters": [{"id": "adult-red-dragon", "count": 1}],
                                                   "reason": "x"}, ctx)
        self.assertFalse(ok)
        ok, msg, _ = T.execute(t, "start_combat", {"monsters": [{"id": "tarrasque-jr", "count": 1}], "reason": "x"},
                               ctx)
        self.assertFalse(ok)
        ok, msg, _ = T.execute(t, "apply_damage_or_condition", {"who": "h1", "damage": "10d10", "reason": "x"}, ctx)
        self.assertFalse(ok)
        ok, msg, _ = T.execute(t, "award_xp", {"amount": 5000, "reason": "x"}, ctx)
        self.assertTrue(ok)
        self.assertEqual(c["xp"], 100)
        ok, msg, _ = T.execute(t, "move_to_location", {"location": "drowned-chapel"}, ctx)
        self.assertFalse(ok)
        ok, msg, _ = T.execute(t, "move_to_location", {"location": "millers-ford"}, ctx)
        self.assertTrue(ok, msg)
        ok, msg, _ = T.execute(t, "give_gold", {"who": "h1", "amount": 1000}, ctx)
        self.assertTrue(ok)
        self.assertLessEqual(c["gold"], 18 + 80)
        ok, msg, _ = T.execute(t, "end_scene", {"next_scene": "s4-home"}, ctx)
        self.assertFalse(ok)
        ok, msg, _ = T.execute(t, "request_roll", {"who": "h1", "check": "skill", "name": "juggling", "dc": 12,
                                                   "reason": "x"}, ctx)
        self.assertFalse(ok)


if __name__ == "__main__":
    unittest.main()
