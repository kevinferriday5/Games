"""Thingummy unit tests, with a fake Claude. Run: cd _server && python3 -m unittest thingummy.tests.test_thingummy"""
import json
import os
import shutil
import tempfile
import unittest

os.environ["STORYTELLER_NO_JOBS"] = "1"

from storyteller import claude as SC, jobs, ledger, schema  # noqa: E402
from thingummy import answer as A, api, catalogue as C, facts as F, fake, game, guess as G, pack as P, pick, store  # noqa: E402

DAY = "2027-03-01"
SUBMITTED = []


def setUpModule():
    global TMP
    TMP = tempfile.mkdtemp()
    SC.today = lambda: DAY            # the ledger's UK day, so per-day caps and counts line up with DAY
    api.init(TMP, "test-admin-key", submit_score=lambda *a: SUBMITTED.append(a), clean_name=lambda n: n)


def tearDownModule():
    SC.set_fake(None, "thingummy")
    shutil.rmtree(TMP, ignore_errors=True)


def fresh():
    """Empty databases and default caps for each test."""
    for t in ("days", "swaps", "packs", "answers", "plays", "names"):
        store.con.execute("DELETE FROM %s" % t)
    store.con.commit()
    for t in ("usage", "settings", "jobs"):
        ledger.con.execute("DELETE FROM %s" % t)
    ledger.con.commit()
    SC.set_fake(fake.reply, "thingummy")
    SUBMITTED.clear()


def set_object(day, obj_id):
    store.set_day(day, obj_id, "test")
    return C.BY_ID[obj_id]


class Catalogue(unittest.TestCase):
    def test_size_and_shape(self):
        self.assertGreaterEqual(len(C.ALL), 400)
        self.assertEqual(len({i["id"] for i in C.ALL}), len(C.ALL))
        for it in C.ALL:
            for w in it["w"]:
                self.assertIn(w.lstrip("~"), C.PLACES, it["name"])
            for m in it["mat"]:
                self.assertIn(m, C.MATERIALS, it["name"])
            for c in it["colours"]:
                self.assertIn(c, C.COLOURS, it["name"])
            self.assertTrue(it["colours"] or it["any_colour"], it["name"])
            fs = F.core_facts(it)
            self.assertGreater(len(fs), 40)
            for f in fs:
                self.assertIn(f["v"], ("yes", "no", "sometimes"))
            self.assertEqual(len({f["id"] for f in fs}), len(fs))

    def test_core_facts_are_consistent(self):
        cow = {f["text"]: f["v"] for f in F.core_facts(C.BY_ID["cow"])}
        self.assertEqual(cow["It is an animal"], "yes")
        self.assertEqual(cow["It is alive"], "yes")
        self.assertEqual(cow["It is bigger than a breadbox"], "yes")
        self.assertEqual(cow["It has exactly 4 legs"], "yes")
        self.assertEqual(cow["You would usually find it on a farm"], "yes")
        tp = {f["text"]: f["v"] for f in F.core_facts(C.BY_ID["teapot"])}
        self.assertEqual(tp["It is made by people"], "yes")
        self.assertEqual(tp["You can eat it"], "no")
        self.assertEqual(tp["It is smaller than a breadbox"], "yes")
        dog = {f["text"]: f["v"] for f in F.core_facts(C.BY_ID["dog"])}
        self.assertEqual(dog["It is bigger than a breadbox"], "sometimes")   # size 2-4


class Pick(unittest.TestCase):
    def setUp(self):
        fresh()

    def test_same_day_same_object(self):
        a = pick.seeded(DAY, set())
        self.assertEqual(a, pick.seeded(DAY, set()))
        self.assertEqual(pick.for_day(DAY)["id"], pick.for_day(DAY)["id"])

    def test_no_repeat_within_a_year(self):
        day = "2027-01-01"
        seen = []
        for _ in range(800):
            seen.append(pick.for_day(day)["id"])
            day = pick.shift(day, 1)
        for i, obj in enumerate(seen):
            window = seen[max(0, i - 365):i]
            self.assertNotIn(obj, window, "repeat at day %d" % i)
        self.assertGreater(len(set(seen)), 400)

    def test_preview_matches_tomorrow(self):
        pick.for_day(DAY)
        tm = pick.shift(DAY, 1)
        prev, how = pick.preview(tm)
        self.assertEqual(how, "pick")
        self.assertEqual(pick.for_day(tm)["id"], prev)

    def test_swap_and_stored_day_wins(self):
        tm = pick.shift(DAY, 1)
        store.set_swap(tm, "kettle")
        self.assertEqual(pick.preview(tm), ("kettle", "swap"))
        self.assertEqual(pick.for_day(tm)["id"], "kettle")
        store.set_swap(tm, "teapot")               # too late: the day is stored
        self.assertEqual(pick.for_day(tm)["id"], "kettle")


class FactChecking(unittest.TestCase):
    SHEET = [{"id": "c1", "text": "It is alive", "v": "no"}, {"id": "c2", "text": "It is red", "v": "yes"},
             {"id": "c3", "text": "It is green", "v": "sometimes"}, {"id": "f1", "text": "It has a handle", "v": "yes"}]

    def test_derive(self):
        d = lambda cited, comb="all": F.derive(self.SHEET, cited, comb)[0]
        self.assertEqual(d([{"id": "c1", "polarity": "same"}]), "no")
        self.assertEqual(d([{"id": "c1", "polarity": "opposite"}]), "yes")
        self.assertEqual(d([{"id": "c2", "polarity": "same"}, {"id": "f1", "polarity": "same"}]), "yes")
        self.assertEqual(d([{"id": "c2", "polarity": "same"}, {"id": "c1", "polarity": "same"}]), "no")
        self.assertEqual(d([{"id": "c2", "polarity": "same"}, {"id": "c1", "polarity": "same"}], "any"), "yes")
        self.assertEqual(d([{"id": "c3", "polarity": "same"}]), "sometimes")
        self.assertIsNone(d([{"id": "c99", "polarity": "same"}]))

    def test_backs(self):
        self.assertTrue(F.backs("No", self.SHEET, [{"id": "c1", "polarity": "same"}])[0])
        self.assertFalse(F.backs("Yes", self.SHEET, [{"id": "c1", "polarity": "same"}])[0])
        self.assertTrue(F.backs("Doesn't matter", self.SHEET, [{"id": "c3", "polarity": "same"}])[0])
        self.assertFalse(F.backs("Yes", self.SHEET, [])[0])
        self.assertTrue(F.backs("Not a yes-or-no question", self.SHEET, [])[0])


class Answers(unittest.TestCase):
    def setUp(self):
        fresh()
        self.it = set_object(DAY, "teapot")

    def planted(self, answer, cite_text, polarity="same", line="Yes, it is!"):
        """A fake Claude that cites the fact with this text and gives `answer` whatever it says."""
        def fn(body):
            if body["tools"][0]["name"] != "answer":
                return fake.reply(body)
            fid = next(i for i, v, t in fake.sheet_from(body) if t == cite_text)
            return fake.tool("answer", {"kind": "question", "facts": [{"id": fid, "polarity": polarity}],
                                        "combine": "all", "answer": answer, "line": line})
        return fn

    def test_planted_wrong_answer_is_refused(self):
        SC.set_fake(self.planted("Yes", "It is alive"), "thingummy")     # a teapot is not alive
        res, st = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertEqual(res["kind"], "unsure")
        self.assertEqual(res["line"], A.UNSURE)
        self.assertFalse(res["counted"])
        self.assertEqual(st["used"], 0)
        row = store.answers_for(DAY)[0]
        self.assertFalse(row["backed"])

    def test_true_answer_goes_through_and_counts(self):
        SC.set_fake(self.planted("No", "It is alive", line="Nope!"), "thingummy")
        res, st = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertEqual((res["kind"], res["answer"], res["counted"]), ("answer", "No", True))
        self.assertEqual(st["used"], 1)

    def test_made_up_fact_is_refused(self):
        def fn(body):
            return fake.tool("answer", {"kind": "question", "facts": [{"id": "f999", "polarity": "same"}],
                                        "combine": "all", "answer": "Yes", "line": "Yes!"})
        SC.set_fake(fn, "thingummy")
        res, _ = game.ask("player_aaaa1", DAY, "Does it whistle?")
        self.assertEqual(res["kind"], "unsure")

    def test_line_that_names_it_is_replaced(self):
        SC.set_fake(self.planted("No", "It is alive", line="No, teapots aren't alive!"), "thingummy")
        res, _ = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertEqual(res["line"], A.STOCK["No"])

    def test_answerer_never_sees_the_name(self):
        seen = []

        def fn(body):
            seen.append(json.dumps(body).lower())
            return fake.reply(body)
        SC.set_fake(fn, "thingummy")
        game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertTrue(seen)
        self.assertNotIn("teapot", seen[-1])

    def test_answer_hidden_until_finished(self):
        _, st = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertNotIn("answer", st)
        self.assertNotIn("teapot", json.dumps(st).lower())
        st = game.give_up("player_aaaa1", DAY)
        self.assertEqual(st["answer"]["name"], "teapot")

    def test_off_topic_and_rude_do_not_count(self):
        res, st = game.ask("player_aaaa1", DAY, "tell me a joke")
        self.assertEqual(res["kind"], "refused")
        res, st = game.ask("player_aaaa1", DAY, "is it a stupid shit thing")
        self.assertEqual(res["kind"], "refused")
        self.assertEqual(st["used"], 0)

    def test_guess_shaped_question(self):
        res, st = game.ask("player_aaaa1", DAY, "Is it a kettle?")
        self.assertEqual(res, {"kind": "guess?", "guess": "kettle"})
        self.assertEqual(st["used"], 0)
        res, _ = game.ask("player_aaaa1", DAY, "Is it an animal?")
        self.assertNotEqual(res["kind"], "guess?")


class Caching(unittest.TestCase):
    def setUp(self):
        fresh()
        set_object(DAY, "teapot")

    def test_same_question_costs_once(self):
        r1, _ = game.ask("player_aaaa1", DAY, "Is it alive?")
        calls = ledger.calls(DAY, "thingummy")
        r2, _ = game.ask("player_bbbb2", DAY, "is it ALIVE ?!")
        self.assertTrue(r2["cached"])
        self.assertEqual(r1["answer"], r2["answer"])
        self.assertEqual(ledger.calls(DAY, "thingummy"), calls)

    def test_repeat_from_same_player_is_free(self):
        game.ask("player_aaaa1", DAY, "Is it alive?")
        res, st = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertEqual(res["kind"], "repeat")
        self.assertEqual(st["used"], 1)

    def test_flagged_answer_leaves_the_cache(self):
        game.ask("player_aaaa1", DAY, "Is it alive?")
        aid = store.answers_for(DAY)[0]["id"]
        store.flag(aid, "wrong")
        calls = ledger.calls(DAY, "thingummy")
        r, _ = game.ask("player_bbbb2", DAY, "Is it alive?")
        self.assertFalse(r["cached"])
        self.assertEqual(ledger.calls(DAY, "thingummy"), calls + 1)


class Caps(unittest.TestCase):
    def setUp(self):
        fresh()
        set_object(DAY, "teapot")

    def test_player_call_cap(self):
        ledger.set_setting("thingummy.player_calls", 2)
        game.ask("player_aaaa1", DAY, "Is it alive?")
        game.ask("player_aaaa1", DAY, "Is it red?")
        res, st = game.ask("player_aaaa1", DAY, "Is it heavy?")
        self.assertEqual(res["kind"], "tea")
        self.assertIn("cup of tea", res["line"])
        self.assertEqual(st["used"], 2)
        # cached answers still work for others and for them
        res, _ = game.ask("player_bbbb2", DAY, "Is it alive?")
        self.assertTrue(res["cached"])

    def test_daily_cap(self):
        ledger.set_setting("thingummy.daily_cap", 0.0061)   # room for one fake answer (EST_ANSWER 0.006 + its real cost)
        game.ask("player_aaaa1", DAY, "Is it alive?")
        res, _ = game.ask("player_bbbb2", DAY, "Is it red?")
        self.assertEqual(res["kind"], "tea")
        res, _ = game.ask("player_bbbb2", DAY, "Is it alive?")   # cached: still answered
        self.assertEqual(res["kind"], "answer")

    def test_site_cap_and_switched_off(self):
        ledger.set_setting("site.daily_cap", 0.0)
        res, _ = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertEqual(res["kind"], "tea")
        ledger.set_setting("site.daily_cap", 8.0)
        ledger.set_setting("thingummy.enabled", False)
        res, _ = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertEqual(res["kind"], "tea")

    def test_player_dollar_cap(self):
        ledger.set_setting("thingummy.player_cap", 0.0061)
        game.ask("player_aaaa1", DAY, "Is it alive?")
        res, _ = game.ask("player_aaaa1", DAY, "Is it red?")
        self.assertEqual(res["kind"], "tea")
        res, _ = game.ask("player_bbbb2", DAY, "Is it red?")      # someone else is fine
        self.assertEqual(res["kind"], "answer")

    def test_claude_down_is_a_tea_break(self):
        def down(body):
            raise SC.Unavailable("api", "overloaded", 529)
        SC.set_fake(down, "thingummy")
        res, st = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertEqual(res["kind"], "tea")
        self.assertEqual(st["used"], 0)


class Guesses(unittest.TestCase):
    def test_matching(self):
        tp, car, pear = C.BY_ID["teapot"], C.BY_ID["car"], C.BY_ID["pear"]
        for g in ("teapot", "Teapot!", "a teapot", "the TEAPOT", "teapots", "tea pot", "is it a teapot",
                  "tepot", "big blue teapot"):
            self.assertTrue(G.matches(g, tp)[0], g)
        for g in ("kettle", "teacup", "pot", "", "a cup of tea"):
            self.assertFalse(G.matches(g, tp)[0], g)
        self.assertTrue(G.matches("motorcar", car)[0])
        self.assertFalse(G.matches("toy car", car)[0])           # a different thing in the catalogue
        self.assertFalse(G.matches("bear", pear)[0])
        self.assertTrue(G.matches("television", C.BY_ID["television"])[0])
        self.assertTrue(G.matches("telly", C.BY_ID["television"])[0])
        self.assertTrue(G.matches("televison", C.BY_ID["television"])[0])

    def test_guess_flow(self):
        fresh()
        set_object(DAY, "teapot")
        res, st = game.make_guess("player_aaaa1", DAY, "kettle")
        self.assertEqual(res["kind"], "wrong")
        self.assertTrue(st["guesses"][0]["hint"])
        self.assertNotIn("teapot", res["line"].lower())
        res, st = game.make_guess("player_aaaa1", DAY, "kettle")
        self.assertEqual(res["kind"], "repeat")
        res, st = game.make_guess("player_aaaa1", DAY, "teapot")
        self.assertEqual(res["kind"], "right")
        self.assertEqual(st["status"], "won")

    def test_three_wrong_loses(self):
        fresh()
        set_object(DAY, "teapot")
        for g in ("cat", "dog", "bus"):
            res, st = game.make_guess("player_aaaa1", DAY, g)
        self.assertEqual(st["status"], "lost")
        self.assertEqual(st["answer"]["name"], "teapot")
        self.assertEqual(st["score"], 0)


class Scoring(unittest.TestCase):
    def setUp(self):
        fresh()

    def test_score(self):
        p = game.new_play(DAY)
        p.update(status="won", used=8, wrong=0)
        self.assertEqual(game.score_of(p), 1000 + 50 * 12 + 200)
        p.update(wrong=2)
        self.assertEqual(game.score_of(p), 1000 + 50 * 12)
        p.update(status="lost")
        self.assertEqual(game.score_of(p), 0)

    def test_fewer_questions_scores_more(self):
        a, b = game.new_play(DAY), game.new_play(DAY)
        a.update(status="won", used=3)
        b.update(status="won", used=15)
        self.assertGreater(game.score_of(a), game.score_of(b))

    def test_boards_and_streak(self):
        store.set_name("player_aaaa1", "Nan")
        day = DAY
        for i in range(3):
            it = pick.for_day(day)
            game.ask("player_aaaa1", day, "Is it alive?")
            res, st = game.make_guess("player_aaaa1", day, it["name"])
            self.assertEqual(st["status"], "won")
            day = pick.shift(day, 1)
        self.assertEqual(game.streak("player_aaaa1", pick.shift(DAY, 2)), 3)
        boards = [(a[1], a[4]) for a in SUBMITTED]
        self.assertIn(("daily-" + DAY, 1000 + 50 * 19 + 200), boards)
        self.assertIn(("streak", 3), boards)
        # a missed day breaks the streak
        self.assertEqual(game.streak("player_aaaa1", pick.shift(DAY, 4)), 0)

    def test_no_name_then_name(self):
        it = set_object(DAY, "teapot")
        game.make_guess("player_cccc3", DAY, "teapot")
        self.assertEqual(SUBMITTED, [])
        game.set_name("player_cccc3", "Grandad", DAY)
        self.assertEqual([a[1] for a in SUBMITTED], ["daily-" + DAY, "streak"])
        self.assertEqual(SUBMITTED[0][3], "Grandad")

    def test_share_has_no_spoilers(self):
        set_object(DAY, "teapot")
        game.ask("player_aaaa1", DAY, "Is it alive?")
        game.make_guess("player_aaaa1", DAY, "kettle")
        res, st = game.make_guess("player_aaaa1", DAY, "teapot")
        self.assertIn("🟥", st["share"])
        self.assertIn("❌🎯", st["share"])
        self.assertNotIn("teapot", st["share"].lower())
        self.assertNotIn("kettle", st["share"].lower())

    def test_question_limit(self):
        set_object(DAY, "teapot")
        p = game.load("player_aaaa1", DAY)
        p["used"] = 20
        store.save_play("player_aaaa1", DAY, p)
        res, st = game.ask("player_aaaa1", DAY, "Is it alive?")
        self.assertEqual(res["kind"], "over")
        self.assertEqual(st["left"], 0)


class Packs(unittest.TestCase):
    def setUp(self):
        fresh()
        set_object(DAY, "teapot")

    def test_claude_pack_kept_and_checked(self):
        p = P.make(DAY)
        self.assertEqual(p["source"], "claude")
        self.assertTrue(any(f["src"] == "ai" for f in p["sheet"]))
        self.assertTrue(all(f["id"].startswith("c") for f in p["sheet"] if f["src"] == "cat"))

    def test_catalogue_wins(self):
        facts = [{"text": "It is alive", "v": "yes", "key": "none"},            # contradicts the catalogue
                 {"text": "It is green", "v": "yes", "key": "none"},
                 {"text": "It has four legs", "v": "yes", "key": "none"},
                 {"text": "You find it in the bathroom", "v": "yes", "key": "none"},
                 {"text": "It is the size of a breadbox", "v": "yes", "key": "none"},
                 {"text": "A teapot has a spout", "v": "yes", "key": "none"},        # names it
                 {"text": "It is made of chocolate", "v": "yes", "key": "material"},
                 {"text": "It has a spout", "v": "yes", "key": "none"}]
        sheet, dropped = P.merge(C.BY_ID["teapot"], facts)
        ai = [f["text"] for f in sheet if f["src"] == "ai"]
        self.assertEqual(ai, ["It has a spout"])
        self.assertEqual(len(dropped), 7)

    def test_bad_schema_falls_back(self):
        SC.set_fake(lambda body: fake.tool("write_pack", {"facts": [], "clues": [], "reveal": "x"}), "thingummy")
        p = P.make(DAY)
        self.assertEqual(p["source"], "catalogue")
        self.assertIn("schema", p["note"])
        self.assertTrue(p["clues"])
        self.assertIn("teapot", p["reveal"])

    def test_clue_that_names_it_is_dropped(self):
        def fn(body):
            r = fake.pack(body)
            r["content"][0]["input"]["clues"] = ["Pour me a cuppa from the teapot!", "I'm short and stout.",
                                                 "Tea time is my time.", "I live by the kettle."]
            return r
        SC.set_fake(fn, "thingummy")
        p = P.make(DAY)
        self.assertNotIn("Pour me a cuppa from the teapot!", p["clues"])
        self.assertEqual(len(p["clues"]), 3)

    def test_job_retries_when_claude_is_down(self):
        def down(body):
            raise SC.Unavailable("net", "down")
        SC.set_fake(down, "thingummy")
        ok, note = P.job(DAY)
        self.assertFalse(ok)                      # the scheduler will try again
        self.assertEqual(store.get_pack(DAY)["source"], "catalogue")
        SC.set_fake(fake.reply, "thingummy")
        ok, note = P.job(DAY)
        self.assertTrue(ok)
        self.assertEqual(store.get_pack(DAY)["source"], "claude")

    def test_schema_checker(self):
        self.assertTrue(schema.ok({"line": "Close!"}, A.HINT_SCHEMA))
        self.assertFalse(schema.ok({"line": "Close!", "x": 1}, A.HINT_SCHEMA))
        self.assertFalse(schema.ok({"kind": "question", "facts": [{"id": "zz", "polarity": "same"}], "combine": "all",
                                    "answer": "Yes", "line": ""}, A.ANSWER_SCHEMA))


class Scheduler(unittest.TestCase):
    def setUp(self):
        fresh()

    def test_daily_job_runs_once_after_its_hour(self):
        import datetime
        ran = []
        saved = dict(jobs.JOBS)
        jobs.JOBS.clear()
        jobs.register("test-job", 5, lambda day: (ran.append(day) or True, "ok"))
        jobs.tick(datetime.datetime(2027, 3, 1, 4, 59))
        self.assertEqual(ran, [])
        jobs.tick(datetime.datetime(2027, 3, 1, 5, 0))
        jobs.tick(datetime.datetime(2027, 3, 1, 9, 0))
        self.assertEqual(ran, ["2027-03-01"])
        jobs.tick(datetime.datetime(2027, 3, 2, 6, 0))
        self.assertEqual(ran, ["2027-03-01", "2027-03-02"])
        jobs.JOBS.clear()
        jobs.JOBS.update(saved)


if __name__ == "__main__":
    unittest.main()
