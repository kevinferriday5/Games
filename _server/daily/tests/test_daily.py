"""Daily content tests with a pretend Claude (no key, no network), through the storyteller's set_fake.

    cd _server && python3 -m unittest daily.tests.test_daily
"""
import datetime
import json
import os
import shutil
import sqlite3
import tempfile
import threading
import unittest

from daily import core, seeds
from daily.features import challenges as CH

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
TZ = core.tz()


def at(date, hh=12, mm=0):
    d = datetime.date.fromisoformat(date)
    return datetime.datetime(d.year, d.month, d.day, hh, mm, tzinfo=TZ)


def ms(date, hh=12, mm=0):
    return int(at(date, hh, mm).timestamp() * 1000)


class Base(unittest.TestCase):
    TODAY = "2026-12-10"

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.sc = sqlite3.connect(os.path.join(self.dir, "scores.db"), check_same_thread=False)
        self.sc.executescript("""
CREATE TABLE scores(game TEXT, board TEXT, uid TEXT, name TEXT, score REAL, meta TEXT, ts INTEGER, PRIMARY KEY(game, board, uid));
CREATE TABLE plays(sid TEXT PRIMARY KEY, uid TEXT, game TEXT, started INTEGER, last INTEGER, seconds INTEGER);""")
        self.lock = threading.Lock()
        os.environ.pop("STORY_FAKE", None)
        os.environ.pop("ANTHROPIC_API_KEY", None)
        core.CFG.update(fake=None, now=lambda: at(self.TODAY, 5, 1))
        core.init(self.dir, "adminkey", scores_con=self.sc, scores_lock=self.lock, site_root=ROOT, start=False)
        CH._cache.clear()
        self.calls = []

    def tearDown(self):
        core.claude.set_fake(None, app=core.APP)
        core.CFG.update(fake=None, now=None)
        os.environ.pop("ANTHROPIC_API_KEY", None)
        shutil.rmtree(self.dir, ignore_errors=True)

    def score(self, game, board, uid, name, score, when, log=True):
        """Post a score the way scores_api.post_score does (including the daily_score hook)."""
        cur = self.sc.execute("SELECT score FROM scores WHERE game=? AND board=? AND uid=?", (game, board, uid)).fetchone()
        top = self.sc.execute("SELECT uid, name, score FROM scores WHERE game=? AND board=? ORDER BY score DESC LIMIT 1",
                              (game, board)).fetchone()
        best = cur is None or score > cur[0]
        if best:
            self.sc.execute("INSERT OR REPLACE INTO scores VALUES (?,?,?,?,?,?,?)", (game, board, uid, name, score, "{}", when))
        self.sc.commit()
        mine = score if best else cur[0]
        rank = self.sc.execute("SELECT COUNT(*) FROM scores WHERE game=? AND board=? AND score>?", (game, board, mine)).fetchone()[0] + 1
        if log:
            core.run_sql("INSERT INTO scorelog(ts, game, board, uid, name, score, prev, best, rank, top_uid, top_name, top_score)"
                         " VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (when, game, board, uid, name, score, cur[0] if cur else None,
                                                               1 if best else 0, rank, top[0] if top else None,
                                                               top[1] if top else None, top[2] if top else None))
            CH.on_score(game, board, uid, name, score, best, rank, when)
        return best, rank

    def play(self, uid, game, when, secs=600):
        self.sc.execute("INSERT INTO plays VALUES (?,?,?,?,?,?)", ("s%d%s" % (when, uid), uid, game, when, when + secs * 1000, secs))
        self.sc.commit()

    def fake_api(self, replies):
        """Pretend Claude through the storyteller: each call returns the next reply (a dict = the tool input it
        sends, a str = plain text with no tool call)."""
        replies = list(replies)

        def fn(body):
            self.calls.append(body)
            r = replies.pop(0)
            block = {"type": "text", "text": r} if isinstance(r, str) else \
                {"type": "tool_use", "id": "t1", "name": body["tool_choice"]["name"], "input": r}
            return {"content": [block], "usage": {"input_tokens": 2000, "output_tokens": 1000},
                    "stop_reason": "tool_use" if block["type"] == "tool_use" else "end_turn"}
        core.claude.set_fake(fn, app=core.APP)


class Schema(Base):
    def test_validate(self):
        s = {"type": "object", "properties": {"a": {"type": "string", "maxLength": 5},
                                              "b": {"type": "array", "minItems": 1, "items": {"type": "integer"}}}}
        self.assertEqual(core.validate({"a": "hi", "b": [1]}, s), [])
        self.assertTrue(core.validate({"a": "toolong", "b": [1]}, s))
        self.assertTrue(core.validate({"a": "x", "b": []}, s))
        self.assertTrue(core.validate({"a": "x", "b": ["1"]}, s))
        self.assertTrue(core.validate({"a": "x", "b": [1], "c": 1}, s))
        self.assertTrue(core.validate({"b": [1]}, s))

    def test_api_schema_drops_local_limits(self):
        s = core.api_schema(core.FEATURES["roundup"].schema)
        txt = json.dumps(s)
        for k in core.LOCAL_ONLY:
            self.assertNotIn('"%s"' % k, txt)
        self.assertIs(s["additionalProperties"], False)
        self.assertIs(s["properties"]["stories"]["items"]["additionalProperties"], False)


class Generate(Base):
    def test_no_key_uses_fallback(self):
        doc = core.generate("dopewars", self.TODAY)
        self.assertEqual(doc["source"], "fallback")
        self.assertIsNone(doc["content"])          # no pack: the game keeps its own words
        self.assertIn("no API key", doc["note"])

    def test_claude_good_first_time(self):
        f = core.FEATURES["dopewars"]
        facts = f.facts(core.Ctx(self.TODAY))
        self.fake_api([f.fake(facts)])
        doc = core.generate("dopewars", self.TODAY)
        self.assertEqual(doc["source"], "claude")
        self.assertEqual(len(self.calls), 1)
        body = self.calls[0]
        self.assertEqual(body["model"], "claude-haiku-5-5")
        self.assertEqual(body["tool_choice"]["name"], "write_dopewars")
        self.assertNotIn("maxLength", json.dumps(body["tools"][0]["input_schema"]))
        cost = core.ledger.spent(core.claude.today(), "daily")     # the ledger dates calls by the real UK day
        self.assertAlmostEqual(cost, (2000 * 0.10 + 1000 * 0.50) / 1e6)

    def test_retry_then_ok(self):
        f = core.FEATURES["dopewars"]
        facts = f.facts(core.Ctx(self.TODAY))
        bad = f.fake(facts)
        bad["events"] = bad["events"][:-3]          # three events missing
        self.fake_api([bad, f.fake(facts)])
        doc = core.generate("dopewars", self.TODAY)
        self.assertEqual(doc["source"], "claude")
        self.assertEqual(len(self.calls), 2)
        self.assertIn("missing ids", self.calls[1]["messages"][0]["content"])
        self.assertIn("second go", doc["note"])

    def test_two_failures_fall_back(self):
        self.fake_api(["not json at all", {"wrong": True}])
        doc = core.generate("roundup", self.TODAY)
        self.assertEqual(doc["source"], "fallback")
        self.assertEqual(len(self.calls), 2)
        self.assertTrue(doc["content"]["stories"])    # the built-in edition
        rows = core.ledger.con.execute("SELECT ok FROM usage WHERE app='daily' ORDER BY id").fetchall()
        self.assertEqual([r[0] for r in rows], [0, 1])

    def test_cap(self):
        core.ledger.set_setting("daily.daily_cap", 0.0001)
        self.fake_api([{}])
        doc = core.generate("roundup", self.TODAY)
        self.assertEqual(doc["source"], "fallback")
        self.assertIn("cap", doc["note"])
        self.assertEqual(self.calls, [])

    def test_hold_and_public(self):
        core.set_setting("hold", True)
        os.environ["STORY_FAKE"] = "1"
        doc = core.generate("tattoriches", self.TODAY)
        self.assertEqual(doc["status"], "held")
        from daily import api
        self.assertIsNone(api.public_doc("tattoriches", self.TODAY))
        doc["status"] = "live"
        core.save_doc(doc)
        pub = api.public_doc("tattoriches", self.TODAY)
        self.assertEqual(set(pub["cast"]), {x["id"] for x in doc["facts"]["cast"]})
        self.assertTrue(os.listdir(os.path.join(self.dir, "daily", self.TODAY, ".old")))   # the old version is kept

    def test_chunks_merge(self):
        os.environ["STORY_FAKE"] = "1"
        doc = core.generate("bullsbears", self.TODAY)
        self.assertEqual(len(doc["content"]["events"]), len(doc["facts"]["events"]))


class Checks(Base):
    def test_packs_catch_mistakes(self):
        f = core.FEATURES["dopewars"]
        facts = f.facts(core.Ctx(self.TODAY))
        c = f.fake(facts)
        c["events"][0]["text"] = "Prices go mad in town for $500!"
        errs = f.check(c, facts)
        self.assertTrue(any("must name" in e for e in errs))
        self.assertTrue(any("no numbers" in e for e in errs))
        t = core.FEATURES["tattoriches"]
        tf = t.facts(core.Ctx(self.TODAY))
        tc = t.fake(tf)
        tc["cast"][0]["counter"][0] = "I'll take 20 quid"
        self.assertTrue(any("{p}" in e for e in t.check(tc, tf)))
        b = core.FEATURES["bullsbears"]
        bf = b.chunks(b.facts(core.Ctx(self.TODAY)))[0]
        bc = b.fake(bf)
        rum = next(i for i, e in enumerate(bf["events"]) if e["kind"] == "rum")
        bc["events"][rum]["down"] = "MAYBE: who knows"
        self.assertTrue(any("must start with" in e for e in b.check(bc, bf)))


class Roundup(Base):
    def setUp(self):
        super().setUp()
        y, d2 = "2026-12-09", "2026-12-08"
        # history: Alice held Gecko Gobble; yesterday Bob took it off her
        self.score("geckogobble", "score", "uidalice01", "Alice", 9000, ms(d2))
        self.score("geckogobble", "score", "uidbob0001", "Bob", 9500, ms(y, 10))
        # Carol's personal best, and a close race on Fruit Merge
        self.score("fruitmerge", "score", "uidcarol01", "Carol", 1000, ms(d2))
        self.score("fruitmerge", "score", "uidcarol01", "Carol", 2000, ms(y, 11))
        self.score("fruitmerge", "score", "uiddave001", "Dave", 2050, ms(y, 12))
        # Sneaky wants out of the paper
        self.score("glowstrike", "score", "uidsneaky1", "Sneaky Pete", 99999, ms(y, 9))
        core.run_sql("INSERT INTO optout VALUES (?,?)", ("uidsneaky1", 1))
        for i in range(4):   # Bob has played 4 days running
            self.play("uidbob0001", "geckogobble", ms(core.add_days(y, -i), 18))
        self.play("uidnewbie1", "fruitmerge", ms(y, 19), 1800)
        self.score("fruitmerge", "score", "uidnewbie1", "Newbie Nell", 300, ms(y, 20))
        self.play("uidcarol01", "fruitmerge", ms(d2 if False else "2026-11-20", 9))

    def test_facts(self):
        f = core.FEATURES["roundup"]
        facts = f.facts(core.Ctx(self.TODAY))
        kinds = {x["kind"]: x for x in facts["facts"]}
        champs = {x["game"]: x for x in facts["facts"] if x["kind"] == "new_champ"}
        self.assertEqual(champs["Gecko Gobble"]["player"], "Bob")
        self.assertEqual(champs["Gecko Gobble"]["knocked_off"], "Alice")
        self.assertEqual(champs["Gecko Gobble"]["score"], "9,500 pts")
        self.assertEqual(champs["Fruit Merge"]["player"], "Dave")
        self.assertEqual(champs["Fruit Merge"]["knocked_off"], "Carol")
        self.assertNotIn("close_race", kinds)                      # Fruit Merge's close race is part of Dave's story
        self.assertEqual(champs["Fruit Merge"]["chaser"], "Carol")
        self.assertEqual(champs["Fruit Merge"]["gap"], "2.4% behind")
        self.assertEqual(kinds["streak"]["days"], "4 days in a row")
        self.assertEqual(kinds["newcomer"]["player"], "Newbie Nell")
        blob = json.dumps(facts["facts"])
        self.assertNotIn("Sneaky", blob)
        self.assertEqual(facts["_avoid"], ["Sneaky Pete"])
        self.assertNotIn("_avoid", f.prompt(facts))

    def test_check(self):
        f = core.FEATURES["roundup"]
        facts = f.facts(core.Ctx(self.TODAY))
        good = f.fallback(facts)
        self.assertEqual(f.check(good, facts), [])
        bad = json.loads(json.dumps(good))
        bad["stories"][0]["text"] += " Sneaky Pete scored 123,456 too."
        errs = f.check(bad, facts)
        self.assertTrue(any("Sneaky" in e for e in errs))
        self.assertTrue(any("123,456" in e for e in errs))
        champ = next(x["id"] for x in facts["facts"] if x["kind"] == "new_champ")
        bad = json.loads(json.dumps(good))
        bad["stories"] = [s for s in bad["stories"] if s["fact"] != champ]
        self.assertTrue(any("needs a story" in e for e in f.check(bad, facts)))

    def test_public(self):
        os.environ["STORY_FAKE"] = "1"
        core.generate("roundup", self.TODAY)
        from daily import api
        p = api.public_doc("roundup", self.TODAY)
        self.assertEqual(p["covers"], "2026-12-09")
        self.assertIn("kevarcade.uk", p["chat"])
        self.assertTrue(any(s["game"] == "geckogobble" for s in p["stories"]))


class Challenges(Base):
    def setUp(self):
        super().setUp()
        for i, g in enumerate(["geckogobble", "fruitmerge", "glowstrike", "flickstar", "crunchkings", "snake", "dopewars"]):
            board = {"crunchkings": "round", "dopewars": "all"}.get(g, "score")
            for j in range(10):
                self.score(g, board, "u%02d%07d" % (i, j), "P%d" % j, 1000 * (j + 1), ms("2026-12-01"), log=False)

    def test_pick_and_complete(self):
        os.environ["STORY_FAKE"] = "1"
        core.generate("challenges", self.TODAY)
        core.generate("weekly", self.TODAY)
        doc = core.load_doc("challenges", self.TODAY)
        chs = doc["facts"]["challenges"]
        self.assertEqual(len(chs), 3)
        games = {c["game"] for c in chs}
        self.assertNotIn("dopewars", games)          # grown-ups' game left out
        self.assertNotIn("snake", games)             # no high-score table
        beat = next(c for c in chs if c["kind"] == "beat")
        # a score under the target doesn't count, one over it does (even if it's not a personal best)
        self.score(beat["game"], beat["board"], "uidtester1", "Tess", beat["target"] - 1, ms(self.TODAY, 13))
        self.assertEqual(core.q("SELECT COUNT(*) FROM done")[0][0], 0)
        self.score(beat["game"], beat["board"], "uidtester1", "Tess", beat["target"] + 5, ms(self.TODAY, 14))
        pb = next(c for c in chs if c["kind"] == "pb")
        self.score(pb["game"], pb["board"], "uidtester1", "Tess", 10, ms(self.TODAY, 15))  # first score = a personal best
        # yesterday's or tomorrow's scores don't count
        self.score(beat["game"], beat["board"], "uidother01", "Olly", beat["target"] * 2, ms("2026-12-11", 1))
        p = CH.combined(self.TODAY, "uidtester1")
        done = {c["cid"]: c["done"] for c in p["daily"]}
        self.assertTrue(done[beat["cid"]])
        self.assertTrue(done[pb["cid"]])
        self.assertEqual(p["champs"][0]["name"], "Tess")
        self.assertGreaterEqual(p["champs"][0]["n"], 2)   # (her 6,005 may also be a weekly top-5 place)
        self.assertEqual(len(p["weekly"]), 2)
        self.assertEqual(p["weekly"][0]["cid"][:13], "w:2026-12-07:")

    def test_targets_are_round_and_reachable(self):
        f = core.FEATURES["challenges"]
        for d in ("2026-12-10", "2026-12-11", "2026-12-12"):
            for c in f.facts(core.Ctx(d))["challenges"]:
                if c["kind"] == "beat":
                    self.assertLessEqual(c["target"], 10000)
                    self.assertEqual(c["target"] % 100, 0)

    def test_different_games_next_day(self):
        os.environ["STORY_FAKE"] = "1"
        a = {c["game"] for c in core.generate("challenges", "2026-12-10")["facts"]["challenges"]}
        b = {c["game"] for c in core.generate("challenges", "2026-12-11")["facts"]["challenges"]}
        self.assertFalse(a & b)


class Schedule(Base):
    def test_due_and_run(self):
        os.environ["STORY_FAKE"] = "1"
        self.assertEqual(core.jobs.JOBS["daily-content"]["hour"], 5)
        self.assertFalse(core.jobs.due("daily-content", at(self.TODAY, 4, 59)))
        self.assertTrue(core.jobs.due("daily-content", at(self.TODAY, 5, 0)))
        done = core.run_all(self.TODAY)
        names = {(n, d) for n, d in done}
        self.assertIn(("dopewars", "2026-12-11"), names)       # packs made a day ahead
        self.assertIn(("roundup", self.TODAY), names)
        self.assertNotIn(("roundup", "2026-12-11"), names)
        ok, note = core.morning_job(self.TODAY)
        self.assertTrue(ok)
        self.assertIn("made 0", note)                           # nothing missing: nothing remade

    def test_week_start(self):
        self.assertEqual(core.week_start("2026-12-10"), "2026-12-07")
        self.assertEqual(core.week_start("2026-12-07"), "2026-12-07")
        self.assertEqual(core.key_date(core.FEATURES["weekly"], "2026-12-13"), "2026-12-07")


if __name__ == "__main__":
    unittest.main()
