"""Phase 1 tests: dice, character building, derived numbers, checks, damage, death, rests, level-up, spells.

Run from _server/:  python3 -m unittest discover -s d20/tests -t .
"""
import collections
import copy
import unittest

from d20 import dice, engine as E, rules as R


def rng(seed=1):
    return dice.Rng(seed)


class Dice(unittest.TestCase):
    def test_valid(self):
        for ok in ("1d6", "2d8+3", "1d4+1d6+2", "4", "d20", "3d6-1"):
            self.assertTrue(dice.valid(ok), ok)
        for bad in ("", "1d7", "100d6", "1d6*2", "x", "1d6+", None, "41d4"):
            self.assertFalse(dice.valid(bad), bad)

    def test_ranges_and_average(self):
        r = rng(3)
        totals = [dice.roll("2d6+3", r)["total"] for _ in range(4000)]
        self.assertEqual(min(totals), 5)
        self.assertEqual(max(totals), 15)
        self.assertAlmostEqual(sum(totals) / len(totals), 10.0, delta=0.15)

    def test_crit_doubles_dice_not_mod(self):
        out = dice.roll("1d8+3", rng(), crit=True)
        self.assertEqual(len(out["dice"]), 2)
        self.assertEqual(out["mod"], 3)

    def test_gwf_and_twice(self):
        r = rng(5)
        for _ in range(300):
            out = dice.roll("2d6", r, gwf=True)
            self.assertGreaterEqual(out["total"], 6)
        avg1 = sum(dice.roll("1d12", r)["total"] for _ in range(3000)) / 3000
        avg2 = sum(dice.roll("1d12", r, twice=True)["total"] for _ in range(3000)) / 3000
        self.assertGreater(avg2, avg1 + 1.5)

    def test_advantage(self):
        r = rng(7)
        adv = sum(dice.d20(1, r)["v"] for _ in range(4000)) / 4000
        dis = sum(dice.d20(-1, r)["v"] for _ in range(4000)) / 4000
        self.assertAlmostEqual(adv, 13.82, delta=0.3)
        self.assertAlmostEqual(dis, 7.18, delta=0.3)

    def test_halfling_luck(self):
        r = rng(9)
        ones = sum(1 for _ in range(6000) if dice.d20(0, r, luck=True)["v"] == 1)
        self.assertLess(ones, 40)    # 1 in 400 instead of 1 in 20


class Building(unittest.TestCase):
    def test_premades_build(self):
        for i in range(len(R.PREMADE)):
            c = R.premade(i)
            d = R.derive(c)
            self.assertGreater(d["hp_max"], 5)
            self.assertGreaterEqual(d["ac"], 11)
            self.assertEqual(c["hp"], d["hp_max"])

    def test_known_numbers(self):
        fighter = R.premade(0)       # dwarf fighter, chain mail + Defense, Con 15
        d = R.derive(fighter)
        self.assertEqual(d["ac"], 17)
        self.assertEqual(d["hp_max"], 10 + 2 + 1)
        gs = next(a for a in d["attacks"] if a["id"] == "greatsword")
        self.assertEqual((gs["bonus"], gs["dmg"], gs["mastery"]), (5, "2d6+3", "graze"))
        rogue = R.premade(3)         # halfling rogue with Alert
        d = R.derive(rogue)
        self.assertEqual(d["init"], 3 + 2)
        self.assertEqual(d["skills"]["stealth"], 3 + 4)       # expertise
        barb = R.premade(4)
        self.assertEqual(R.derive(barb)["ac"], 10 + 1 + 2)  # Unarmored Defense

    def test_point_buy_rules(self):
        spec = copy.deepcopy(R.PREMADE[0]); spec.pop("tag")
        spec["abilities"] = {"method": "pointbuy", "scores": {"str": 15, "dex": 15, "con": 15, "int": 9, "wis": 8,
                                                              "cha": 8}}
        self.assertRaises(R.BuildError, R.build, spec)      # 28 points
        spec["abilities"]["scores"]["int"] = 8               # exactly 27
        R.build(spec)
        spec["abilities"]["scores"]["str"] = 16
        self.assertRaises(R.BuildError, R.build, spec)      # above 15 before bonuses

    def test_rejects_bad_choices(self):
        base = copy.deepcopy(R.PREMADE[1]); base.pop("tag")
        bad = copy.deepcopy(base); bad["cls_opt"]["prepared"] = ["fireball", "shield", "sleep", "mage-armor"]
        self.assertRaises(R.BuildError, R.build, bad)
        bad = copy.deepcopy(base); bad["bg_bonus"] = {"str": 2, "int": 1}
        self.assertRaises(R.BuildError, R.build, bad)
        bad = copy.deepcopy(base); bad["skills"] = ["arcana", "history"]
        self.assertRaises(R.BuildError, R.build, bad)
        bad = copy.deepcopy(base); bad["abilities"] = {"method": "rolled", "scores": base["abilities"]["scores"]}
        self.assertRaises(R.BuildError, R.build, bad, [18, 18, 18, 18, 18, 18])
        self.assertTrue(R.build(bad, [15, 14, 13, 12, 10, 8]))

    def test_everything_combination_builds(self):
        """Every species x class x background builds with sensible default choices."""
        n = 0
        for sp in R.SPECIES:
            for cl in R.CLASSES:
                for bg in R.BACKGROUNDS:
                    spec = default_spec(sp, cl, bg)
                    c = R.build(spec)
                    d = R.derive(c)
                    self.assertGreater(d["hp_max"], 0)
                    n += 1
        self.assertEqual(n, 9 * 6 * 4)


def default_spec(sp, cl, bg):
    """A valid choice set for any combination (used by tests and the 'random hero' button)."""
    CL, BG, SP = R.CLASSES[cl], R.BACKGROUNDS[bg], R.SPECIES[sp]
    so = {}
    for k, opts in SP.get("opts", {}).items():
        so[k] = opts[0]
    taken = set(BG["skills"])
    picks = [s for s in CL["skill_list"] if s not in taken][:CL["skill_n"]]
    taken |= set(picks)
    if sp == "elf":
        so["keen"] = next(k for k in SP["opts"]["keen"] if k not in taken); taken.add(so["keen"])
    if sp == "human":
        so["skill"] = next(k for k in R.SKILLS if k not in taken); taken.add(so["skill"])
        so["feat"] = "skilled" if BG["feat"] != "skilled" else "alert"
    spec = {"name": "Test", "species": sp, "cls": cl, "background": bg, "species_opt": so, "skills": picks,
            "bg_bonus": {BG["abil"][0]: 2, BG["abil"][1]: 1},
            "abilities": {"method": "array", "scores": dict(CL["array"])}, "cls_opt": {}, "bg_opt": {}}
    if sp == "human":
        spec["skilled"] = [k for k in R.SKILLS if k not in taken][:3]
    co = spec["cls_opt"]
    if cl == "fighter":
        co["style"] = "defense"
    if cl == "cleric":
        co["order"] = "protector"
    if CL["masteries"]:
        co["masteries"] = [w for w in ("longsword", "shortbow", "dagger", "handaxe", "greataxe", "shortsword")
                           if R.weapon_prof(cl, w)][:CL["masteries"]]
    if cl == "rogue":
        co["expertise"] = picks[:2]
    C = CL.get("caster")
    if C:
        co["cantrips"] = R.class_spells(C["list"], 0)[:C["cantrips"][1]]
        l1 = [s for s in R.class_spells(C["list"], 1) if s != "hunters-mark"]
        if cl == "wizard":
            co["spells"] = l1[:6]
            co["prepared"] = l1[:4]
        else:
            co["prepared"] = l1[:C["prepared"][1]]
    if BG["feat"] == "magic-initiate":
        lst = BG["feat_list"]
        spec["bg_opt"] = {"cantrips": [s for s in R.class_spells(lst, 0)
                                       if s not in (co.get("cantrips") or [])][:2],
                          "spell": R.class_spells(lst, 1)[0]}
    return spec


class Tests(unittest.TestCase):
    def test_skill_check_and_dc(self):
        c = R.premade(3)
        r = E.d20_test(c, "skill", "stealth", dc=15, rng=rng(2))
        self.assertEqual(r["mod"], 7)
        self.assertEqual(r["total"], r["d20"]["v"] + 7)
        self.assertEqual(r["success"], r["total"] >= 15)

    def test_poisoned_gives_disadvantage(self):
        c = R.premade(0)
        E.add_condition(c, "poisoned")
        net, why = E.test_adv(c, "skill", "athletics")
        self.assertEqual(net, -1)
        self.assertIn("poisoned", why)

    def test_gnome_cunning_and_dwarf_resilience(self):
        g = R.premade(5)
        self.assertEqual(E.test_adv(g, "save", "wis")[0], 1)
        dw = R.premade(0)
        self.assertEqual(E.test_adv(dw, "save", "con", vs="poisoned")[0], 1)

    def test_paralyzed_auto_fails_dex_save(self):
        c = R.premade(3)
        E.add_condition(c, "paralyzed")
        r = E.d20_test(c, "save", "dex", dc=1, rng=rng())
        self.assertFalse(r["success"])


class Hp(unittest.TestCase):
    def test_damage_temp_resist(self):
        c = R.premade(0)                    # dwarf: poison resistance
        E.temp_hp(c, 3)
        out = E.damage(c, 10, "poison")
        self.assertEqual(out["temp"], 3)
        self.assertEqual(out["taken"], 2)   # 10 halved to 5, minus 3 temp
        self.assertEqual(c["hp"], 11)

    def test_drop_and_death_saves(self):
        c = R.premade(1)
        E.damage(c, c["hp"], "slashing")
        self.assertEqual(c["hp"], 0)
        self.assertTrue(E.has_cond(c, "unconscious"))
        self.assertTrue(E.has_cond(c, "prone"))
        E.damage(c, 1, "slashing", crit=True)
        self.assertEqual(c["death"]["f"], 2)
        E.damage(c, 1, "slashing")
        self.assertTrue(c.get("dead"))

    def test_massive_damage(self):
        c = R.premade(1)
        E.damage(c, c["hp"] + R.derive(c)["hp_max"], "fire")
        self.assertTrue(c.get("dead"))

    def test_heal_wakes(self):
        c = R.premade(1)
        E.damage(c, 100 if False else c["hp"], "fire")
        E.heal(c, 3)
        self.assertEqual(c["hp"], 3)
        self.assertFalse(E.has_cond(c, "unconscious"))

    def test_relentless_endurance(self):
        spec = default_spec("orc", "fighter", "soldier")
        c = R.build(spec)
        E.damage(c, c["hp"] + 2, "slashing")
        self.assertEqual(c["hp"], 1)
        E.damage(c, 5, "slashing")
        self.assertEqual(c["hp"], 0)

    def test_death_save_odds(self):
        r = rng(11)
        res = collections.Counter()
        for _ in range(3000):
            c = R.premade(0)
            E.damage(c, c["hp"], "slashing")
            while not c.get("dead") and not c["death"].get("stable") and c["hp"] == 0:
                E.death_save(c, r)
            res["dead" if c.get("dead") else "up" if c["hp"] > 0 else "stable"] += 1
        self.assertAlmostEqual(res["dead"] / 3000, 0.40, delta=0.05)   # about 40% die without help

    def test_rage_resistance(self):
        c = R.premade(4)
        E.add_effect(c, {"id": "rage"})
        out = E.damage(c, 9, "slashing")
        self.assertEqual(out["taken"], 4)
        a = next(x for x in R.derive(c)["attacks"] if x["id"] == "greataxe")
        self.assertEqual(a["dmg"], "1d12+5")


class Rests(unittest.TestCase):
    def test_short_and_long(self):
        c = R.premade(0)
        c["uses"]["second-wind"] = 0
        E.damage(c, 8, "slashing")
        out = E.short_rest(c, spend=1, rng=rng(4))
        self.assertEqual(len(out["rolls"]), 1)
        self.assertEqual(c["uses"]["second-wind"], 1)
        E.damage(c, 3, "slashing")
        E.long_rest(c)
        self.assertEqual(c["hp"], R.derive(c)["hp_max"])
        self.assertEqual(c["uses"]["second-wind"], 2)
        self.assertEqual(c["hd_left"], 1)


class Levels(unittest.TestCase):
    def test_level_up_wizard(self):
        c = R.premade(1)
        self.assertIsNone(E.add_xp(c, 299))
        info = E.add_xp(c, 1)
        self.assertEqual(info["level"], 2)
        book = info["choose"]["book"]["from"][:2]
        R.apply_level_up(c, {"book": book, "prepare": [book[0]], "expertise": ["arcana"]}, None)
        self.assertEqual(c["level"], 2)
        self.assertEqual(R.spell_slots(c)[1], [3, 3])
        self.assertEqual(R.derive(c)["hp_max"], 8 + 4 + 2)
        self.assertEqual(c["skills"]["arcana"], 2)
        E.add_xp(c, 600)
        info = R.level_up_info(c)
        self.assertIn(2, info["slots"])
        lv2 = [s for s in info["choose"]["book"]["from"] if R.SPELLS[s]["level"] == 2][:2]
        R.apply_level_up(c, {"book": lv2, "prepare": [lv2[0]]}, 6)
        self.assertEqual(c["level"], 3)
        self.assertEqual(R.spell_slots(c), {1: [4, 4], 2: [2, 2]})

    def test_barbarian_rages_grow(self):
        c = R.premade(4)
        E.add_xp(c, 900)
        R.apply_level_up(c, {}, None)
        info = R.level_up_info(c)
        R.apply_level_up(c, {"skill": [info["choose"]["skill"]["from"][0]]}, None)
        self.assertEqual(R.resource_max(c, "rage"), 3)
        self.assertEqual(c["uses"]["rage"], 3)


class Spells(unittest.TestCase):
    def test_cure_wounds_and_slots(self):
        cleric = R.premade(2)
        ally = R.premade(0)
        E.damage(ally, 9, "slashing")
        out = E.cast_outside(cleric, "cure-wounds", targets=[ally], rng=rng(8))
        self.assertTrue(out["ok"])
        self.assertGreater(ally["hp"], 4)
        self.assertEqual(R.spell_slots(cleric)[1], [2, 1])
        E.cast_outside(cleric, "cure-wounds", targets=[ally], rng=rng(8))
        out = E.cast_outside(cleric, "cure-wounds", targets=[ally], rng=rng(8))
        self.assertFalse(out["ok"])

    def test_free_casts(self):
        ranger = R.premade(5)
        out = E.cast_outside(ranger, "hunters-mark")
        self.assertTrue(out["ok"])
        self.assertEqual(ranger["uses"]["favored-enemy"], 1)
        self.assertEqual(R.spell_slots(ranger)[1], [2, 2])
        wiz = R.premade(1)
        E.cast_outside(wiz, "thunderwave")       # Magic Initiate free cast
        self.assertEqual(wiz["uses"]["mi-spell"], 0)
        self.assertEqual(R.spell_slots(wiz)[1], [2, 2])

    def test_bless_conc_and_save_bonus(self):
        cleric, f = R.premade(2), R.premade(0)
        E.cast_outside(cleric, "bless", targets=[cleric, f])
        self.assertTrue(E.effect(f, "bless"))
        r = E.d20_test(f, "save", "con", dc=10, rng=rng(1))
        self.assertEqual(r["extra"][0]["name"], "Bless")
        E.end_conc_everywhere(cleric, [cleric, f])
        self.assertIsNone(E.effect(f, "bless"))

    def test_mage_armor_ac(self):
        wiz = R.premade(1)
        E.cast_outside(wiz, "mage-armor", targets=[wiz])
        self.assertEqual(R.derive(wiz)["ac"], 14)



class Breakdown(unittest.TestCase):
    def test_parts_add_up_to_the_real_modifier(self):
        for i in range(len(R.PREMADE)):
            for lvl in (1, 3):
                c = R.premade(i, "Tester")
                if lvl == 3:
                    c["xp"] = 900
                    while c["level"] < 3:
                        R.auto_level_up(c)
                    c["exhaustion"] = 1
                for kind, keys in (("skill", R.SKILLS), ("ability", R.ABIL), ("save", R.ABIL)):
                    for k in keys:
                        p = E.check_parts(c, kind, k)
                        self.assertEqual(p["mod"], E.d20_test(c, kind, k, dc=10)["mod"], (c["cls"], kind, k))
                        self.assertEqual(p["mod"], sum(x["v"] for x in p["parts"]))

    def test_expertise_and_advantage_are_named(self):
        rogue = next(R.premade(i, "Tester") for i in range(len(R.PREMADE)) if R.PREMADE[i]["cls"] == "rogue")
        k = rogue["expertise"][0]
        p = E.check_parts(rogue, "skill", k, adv=1)
        self.assertEqual(p["rank"], 2)
        self.assertIn("Expertise", [x["n"] for x in p["parts"]])
        self.assertEqual(p["adv"], 1)

    def test_choice_tags(self):
        from d20 import dmtools as T
        t = {"pending": {"rolls": [], "choices": None}}
        ev = []
        ok, _, _ = T.h_choices(t, {"choices": [{"text": "Sneak past", "skills": ["Stealth", "DEX", "nonsense"]},
                                               "Wave hello", {"text": "Pick the lock", "skills": ["sleight of hand"]}]},
                               {"ev": ev})
        self.assertTrue(ok)
        self.assertEqual(t["pending"]["choices"]["list"], ["Sneak past", "Wave hello", "Pick the lock"])
        self.assertEqual(t["pending"]["choices"]["skills"], [["stealth", "dex"], [], ["sleight-of-hand"]])


if __name__ == "__main__":
    unittest.main()
