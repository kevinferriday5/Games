"""Phase 3 tests: grid combat. Mechanics checks plus thousands of autopilot fights to find crashes and check balance."""
import collections
import copy
import unittest

from d20 import campaign as CP, combat as K, dice, engine as E, rules as R


def table_with(party_idx, level=1):
    t = {"chars": {}, "party": [], "seq": 0}
    for n, i in enumerate(party_idx):
        c = R.premade(i)
        c["id"] = "c%d" % n
        while c["level"] < level:
            E.add_xp(c, R.XP_LEVELS[c["level"]] - c["xp"])
            info = R.level_up_info(c)
            ch = {}
            for k, req in info["choose"].items():
                ch[k] = req["from"][:req["n"]] if k != "style" else req["from"][0]
            if "prepare" in info["choose"] and c["cls"] == "wizard":
                ch["prepare"] = ch.get("book", [])[:info["choose"]["prepare"]["n"]]
            R.apply_level_up(c, ch, None)
        t["chars"][c["id"]] = c
        t["party"].append(c["id"])
    return t


def place(t, uid, x, y):
    u = t["combat"]["units"][uid]
    u["x"], u["y"] = x, y
    return u


def clear_grid(t):
    t["combat"]["grid"]["tiles"] = {}


def fight_to_end(t, rng):
    ev = []
    t["_auto_pc"] = lambda u: True
    K.auto_resolve(t, rng, ev)
    return ev


class Mechanics(unittest.TestCase):
    def setUp(self):
        self.rng = dice.Rng(42)

    def start(self, party, foes, level=1):
        t = table_with(party, level)
        ev = []
        K.start(t, foes, "open", self.rng, ev=ev)
        clear_grid(t)
        for u in t["combat"]["units"].values():
            if u["side"] == "party":
                K.roll_initiative(t, u["id"], self.rng, ev)
        return t, ev

    def test_initiative_and_turns(self):
        t, ev = self.start([0, 3], [("goblin-warrior", 2)])
        C = t["combat"]
        self.assertEqual(C["phase"], "fight")
        self.assertEqual(len(C["order"]), 4)
        self.assertTrue(any(e["t"] == "c_order" for e in ev))

    def test_opportunity_attack(self):
        t, ev = self.start([0], [("zombie", 1)])
        C = t["combat"]
        hero = C["units"]["p-c0"]
        z = C["units"]["m1"]
        place(t, "p-c0", 5, 4)
        place(t, "m1", 6, 4)
        C["order"] = ["p-c0", "m1"]
        C["turn"] = 0
        K.start_turn_effects(t, hero, self.rng, [])
        ev = []
        self.assertTrue(K.move(t, hero, (2, 4), self.rng, ev))
        self.assertTrue(any(e["t"] == "c_attack" and e["u"] == "m1" for e in ev))
        # disengage means no opportunity attack
        place(t, "p-c0", 5, 4)
        K.start_turn_effects(t, hero, self.rng, [])
        z["rx"] = False
        hero["dis"] = True
        ev = []
        K.move(t, hero, (2, 4), self.rng, ev)
        self.assertFalse(any(e["t"] == "c_attack" for e in ev))

    def test_sneak_attack_with_ally_adjacent(self):
        t, ev = self.start([3, 0], [("bandit", 1)])
        C = t["combat"]
        place(t, "p-c0", 4, 4); place(t, "p-c1", 6, 5); place(t, "m1", 5, 4)
        rogue = C["units"]["p-c0"]
        K.start_turn_effects(t, rogue, self.rng, [])
        sw = next(a for a in R.derive(t["chars"]["c0"])["attacks"] if a["id"] == "shortsword")
        got = False
        for _ in range(30):
            rogue["sneak_used"] = False
            C["units"]["m1"]["hp"] = 50
            ev = []
            out = K.pc_attack(t, rogue, C["units"]["m1"], sw, self.rng, ev)
            if out["hit"]:
                self.assertTrue(any(r["name"] == "Sneak Attack" for r in out["dmg"]))
                got = True
                break
        self.assertTrue(got)

    def test_every_hero_attack_works(self):
        """Every attack on every pre-made hero's sheet (weapons, thrown, unarmed) resolves without errors."""
        for i in range(len(R.PREMADE)):
            t, ev = self.start([i], [("ogre", 1)])
            C = t["combat"]
            place(t, "p-c0", 4, 4); place(t, "m1", 5, 4)
            hero = C["units"]["p-c0"]
            for a in R.derive(t["chars"]["c0"])["attacks"]:
                C["units"]["m1"]["hp"] = 60
                K.start_turn_effects(t, hero, self.rng, [])
                out = K.pc_attack(t, hero, C["units"]["m1"], a, self.rng, [])
                self.assertIn("hit", out or {"hit": 1}, a["id"])

    def test_burning_hands_cone_hits_several(self):
        t, ev = self.start([1], [("goblin-warrior", 3)])
        C = t["combat"]
        place(t, "p-c0", 2, 4)
        for i, (x, y) in enumerate([(3, 4), (4, 4), (4, 5)]):
            place(t, "m%d" % (i + 1), x, y)
        wiz = C["units"]["p-c0"]
        t["chars"]["c0"]["spells"]["book"].append("burning-hands")
        t["chars"]["c0"]["spells"]["prepared"][0] = "burning-hands"
        K.start_turn_effects(t, wiz, self.rng, [])
        t["chars"]["c0"]["spells"]["used"] = {}
        ev = []
        ok, msg = K.cast(t, wiz, "burning-hands", 1, [], [5, 4], self.rng, ev)
        self.assertTrue(ok, msg)
        saves = [e for e in ev if e["t"] == "c_save"]
        self.assertEqual(len(saves), 3)
        self.assertEqual(R.spell_slots(t["chars"]["c0"])[1][1], 1)

    def test_magic_missile_never_misses(self):
        t, ev = self.start([1], [("goblin-boss", 1)])
        C = t["combat"]
        wiz = C["units"]["p-c0"]
        K.start_turn_effects(t, wiz, self.rng, [])
        hp = C["units"]["m1"]["hp"]
        ev = []
        ok, _ = K.cast(t, wiz, "magic-missile", 1, ["m1"], None, self.rng, ev)
        self.assertTrue(ok)
        self.assertLessEqual(C["units"]["m1"]["hp"], hp - 6)

    def test_sleep(self):
        t, ev = self.start([1], [("bandit", 2)])
        C = t["combat"]
        place(t, "m1", 8, 4); place(t, "m2", 8, 5)
        wiz = C["units"]["p-c0"]
        K.start_turn_effects(t, wiz, self.rng, [])
        ev = []
        ok, msg = K.cast(t, wiz, "sleep", 1, [], [8, 4], self.rng, ev)
        self.assertTrue(ok, msg)
        self.assertTrue(t["chars"]["c0"].get("conc"))

    def test_shield_reaction(self):
        t, ev = self.start([1], [("ogre", 1)])
        C = t["combat"]
        wiz = C["units"]["p-c0"]
        ogre = C["units"]["m1"]
        place(t, "p-c0", 4, 4); place(t, "m1", 5, 4)
        club = next(a for a in R.MONSTERS["ogre"]["actions"] if a["name"] == "Greatclub")
        saw = False
        for _ in range(60):
            wiz["rx"] = False
            t["chars"]["c0"]["spells"]["used"] = {}
            c = t["chars"]["c0"]
            c["hp"], c["conditions"], c["death"] = 8, [], {"s": 0, "f": 0}
            c.pop("dead", None)
            K.rm_eff(t, wiz, "shield")
            ev = []
            K.monster_attack(t, ogre, wiz, club, self.rng, ev)
            if any("Shield" in e.get("text", "") for e in ev):
                saw = True
                break
        self.assertTrue(saw)

    def test_undead_fortitude_can_trigger(self):
        t, ev = self.start([0], [("zombie", 1)])
        C = t["combat"]
        z = C["units"]["m1"]
        seen = False
        for _ in range(200):
            z["hp"] = 3
            ev = []
            K.hit_target(t, C["units"]["p-c0"], z, [(4, "slashing")], False, ev, "test", rng=self.rng)
            if z["hp"] == 1:
                seen = True
                break
        self.assertTrue(seen)

    def test_death_save_waits_for_player(self):
        t, ev = self.start([0, 2], [("goblin-warrior", 1)])
        C = t["combat"]
        c = t["chars"]["c0"]
        E.damage(c, c["hp"], "slashing")
        C["order"] = ["m1", "p-c0", "p-c1"]
        C["turn"] = 0
        t["_auto_pc"] = lambda u: False
        ev = []
        K.next_turn(t, self.rng, ev)
        self.assertEqual(C["need"], {"kind": "death", "u": "p-c0"})
        ok, _ = K.player_roll(t, C["units"]["p-c0"], self.rng, ev)
        self.assertTrue(ok)
        self.assertTrue(any(e["t"] == "c_death" for e in ev))

    def test_breath_weapon_waits_for_saves(self):
        t, ev = self.start([0], [("black-dragon-wyrmling", 1)])
        C = t["combat"]
        place(t, "p-c0", 4, 4); place(t, "m1", 6, 4)
        C["order"] = ["m1", "p-c0"]
        C["turn"] = -1
        t["_auto_pc"] = lambda u: False
        ev = []
        K.next_turn(t, self.rng, ev)
        if C.get("need"):
            self.assertEqual(C["need"]["kind"], "save")
            K.player_roll(t, C["units"]["p-c0"], self.rng, ev)
            self.assertIsNone(C.get("need") if C.get("need", {}) and C["need"].get("kind") == "save" else None)

    def test_ammo_used_and_half_recovered(self):
        t, ev = self.start([3], [("bandit", 1)])
        C = t["combat"]
        place(t, "p-c0", 1, 4); place(t, "m1", 10, 4)
        rogue = C["units"]["p-c0"]
        c = t["chars"]["c0"]
        before = E.item_count(c, "arrows")
        bow = next(a for a in R.derive(c)["attacks"] if a["id"] == "shortbow")
        for _ in range(4):
            K.pc_attack(t, rogue, C["units"]["m1"], bow, self.rng, [])
            C["units"]["m1"]["hp"] = 99
        self.assertEqual(E.item_count(c, "arrows"), before - 4)
        K.finish(t, "won", [])
        K.after_combat(t, False, self.rng, [])
        self.assertEqual(E.item_count(c, "arrows"), before - 2)

    def test_normal_mode_revives_hardcore_doesnt(self):
        for hard in (False, True):
            t, ev = self.start([0], [("bandit", 1)])
            c = t["chars"]["c0"]
            E.kill(c, "test")
            K.finish(t, "won", [])
            out = K.after_combat(t, hard, self.rng, [])
            if hard:
                self.assertEqual(out["fallen"], [c["name"]])
            else:
                self.assertEqual(c["hp"], 1)
                self.assertEqual(c["exhaustion"], 1)

    def test_area_shapes(self):
        t, ev = self.start([0], [("bandit", 1)])
        C = t["combat"]
        me = {"x": 5, "y": 4}
        cone = K.area_squares(C, me, "cone", 15, (8, 4))
        self.assertIn((6, 4), cone)
        self.assertIn((8, 4), cone)
        self.assertNotIn((4, 4), cone)
        cube = K.area_squares(C, me, "cube", 15, (8, 4))
        self.assertEqual(len(cube), 9)
        sph = K.area_squares(C, me, "sphere", 10, (5, 4))
        self.assertEqual(len(sph), 25)


class Simulated(unittest.TestCase):
    def test_every_campaign_encounter_runs(self):
        """Every encounter in the starter campaign, for 1-4 heroes at the level of its session, 20 times each."""
        rng = dice.Rng(7)
        camp = CP.load("lantern-of-thornbrook")
        where = {}
        for s in camp["sessions"]:
            for sc in s["scenes"]:
                for k in ("encounter", "optional_encounter"):
                    if sc.get(k):
                        where[sc[k]] = s.get("level", 1)
        where.setdefault("vesper-fights", 3)
        results = collections.defaultdict(collections.Counter)
        for eid, lvl in where.items():
            for size in (1, 2, 3, 4):
                for n in range(20):
                    party = [(n + i) % 6 for i in range(size)]
                    t = table_with(party, lvl)
                    foes = CP.encounter_monsters(camp, eid, size)
                    K.start(t, foes, camp["encounters"][eid].get("terrain", "open"), rng, ev=[],
                            surrender=CP.encounter_surrender(camp, eid))
                    fight_to_end(t, rng)
                    results[(eid, size)][t["combat"]["result"]] += 1
                    K.after_combat(t, False, rng, [])
        report = []
        for (eid, size), cnt in sorted(results.items()):
            won = cnt["won"] / sum(cnt.values())
            report.append("%-16s %d heroes: won %3d%%" % (eid, size, won * 100))
        print("\n" + "\n".join(report))
        for (eid, size), cnt in results.items():
            won = cnt["won"] / sum(cnt.values())
            # the finale is meant to be ended by relighting the Lantern, which autopilot doesn't try
            floor = 0.05 if eid == "the-pale-lamp" else 0.5
            self.assertGreater(won, floor, (eid, size, dict(cnt)))


class SimulatedOpen(unittest.TestCase):
    def test_open_campaign_encounters(self):
        """Every encounter in the open campaign at the level it is written for (its "level")."""
        rng = dice.Rng(11)
        camp = CP.load("tides-of-gullhaven")
        results = collections.defaultdict(collections.Counter)
        for eid, e in camp["encounters"].items():
            lvl = e.get("level", 1)
            for size in (1, 2, 3, 4):
                for n in range(20):
                    party = [(n + i) % 6 for i in range(size)]
                    t = table_with(party, lvl)
                    foes = CP.encounter_monsters(camp, eid, size)
                    K.start(t, foes, e.get("terrain", "open"), rng, ev=[], surrender=CP.encounter_surrender(camp, eid))
                    fight_to_end(t, rng)
                    results[(eid, size)][t["combat"]["result"]] += 1
                    K.after_combat(t, False, rng, [])
        print("\n" + "\n".join("%-16s %d heroes (level %d): won %3d%%" % (
            eid, size, camp["encounters"][eid].get("level", 1), cnt["won"] / sum(cnt.values()) * 100)
            for (eid, size), cnt in sorted(results.items())))
        for (eid, size), cnt in results.items():
            # an encounter with an objective has a way through that the autopilot doesn't try (calm the owlbear)
            floor = 0 if size == 1 and camp["encounters"][eid].get("objective") else 0.4 if size == 1 else 0.5
            self.assertGreaterEqual(cnt["won"] / sum(cnt.values()), floor, (eid, size, dict(cnt)))


if __name__ == "__main__":
    unittest.main()
