"""cd _server && python3 -m unittest test_names   (rude samples are in ROT13, like names.py)"""
import codecs
import unittest

import names

rot = lambda s: codecs.encode(s, "rot13")
RUDE = [rot(x) for x in ("shpx", "Shpxre", "sHpX lbh", "s.h.p.x", "s h p x", "s_h_p_x", "shhhhpx", "sh*x", "s*px", "s**x", "fu*g", "FUVG", "fu1g", "o1gpu", "o!gpu", "phag", "p h a g", "p*ag",
        "OvtPbpx", "ovt_qvpx", "Ovt Qvpx", "gvgf", "ovtgvgf", "nff", "nffubyr", "n55ubyr", "nefrubyr", "jnaxre", "J4axre", "jnnnaxre", "cbea", "frkl", "encvfg", "avttre", "a1ttre", "avttn", "sntt0g",
        "cnxv", "anmv", "Uvgyre", "crqb", "Zvxr Uhag", "Ora Qbire", "Uhtu Wnahf", "xlf", "checyr qvpxurnq", "oryyraq", "Oryy Raq", "pbpx123", "99gvgf", "fu vg", "shpx1234", "xaboroq", "xabournq", "fyhg", "juberf", "gjng", "Gjng Snpr", "fuvggl", "cvff bss")]
RUDE = [r for r in RUDE if rot("xaboroq") != r]
FINE = ["Kev", "Zack", "Kate", "Kev the Shover", "Player 1", "Anonymous", "Bagshot Tennis Club", "Scunthorpe", "Essex Girl", "Sussex", "Middlesex", "Hancock", "Alcock", "Peacock", "Cockburn", "Cockerel", "Dickens",
        "Dickinson", "Dickie", "Tom Dyke", "Harshita", "Akshit", "Ishita", "Shital", "Rishit Patel", "Matt Watson", "Nigel", "Nigeria", "Hannigan", "Finnigan", "Flannigan", "Brannigan", "Snigger", "Arsenal", "Arsene",
        "Parsons", "Larsen", "Cassie", "Bass", "Grass Court", "Classy", "Assam", "Mishit", "Titus", "Titch", "Tito", "Title", "Petite", "Janus", "Uranus", "Canal", "Analise", "Annalise", "Cumbria", "Cummings", "Document",
        "Circumference", "Penistone", "Shiitake", "Swanky", "Saltwater", "Therapist", "Grape", "Drapes", "Pakistan", "Chinkara", "Spicy", "Raccoon", "Tycoon", "Whittler", "Pussycat", "Turner", "Turn", "Return", "Ass1st", "Nashaat", "Симба", "Wankhede",
        "Sam 4 Real", "Dave1969", "Ace 4 U", "A1", "B", "50p", "Gay", "Fagan", "Kaka", "Sharapova", "Bjorn", "José", "Zoë", "Иван", "李雷", "🎾🎾", "***", "* * *", "Hit it", "Is it in?", "Ms Hit", "Pat H", "As If", "Push it", "Finish Him"]


class Names(unittest.TestCase):
    def test_rude(self):
        self.assertEqual([codecs.encode(n, "rot13") for n in RUDE if names.ok(n)], [])

    def test_fine(self):
        self.assertEqual([n for n in FINE if not names.ok(n)], [])

    def test_tidy(self):
        bad = rot("shpx")
        self.assertEqual(names.tidy("Kev"), "Kev")
        self.assertTrue(names.ok(names.tidy(bad)) and names.tidy(bad) != bad and names.tidy(bad) == names.tidy(bad))
        for m in names.MOODS:
            for a in names.ANIMALS:
                self.assertTrue(names.ok(m + " " + a) and len(m + " " + a) <= 16, m + " " + a)
        msg = {"t": "h", "n": 4, "ps": [{"n": bad, "x": 1}, {"n": "Kev"}], "c": {"name": bad}, "grid": bad}
        out = names.tidy_deep(msg)
        self.assertEqual((out["n"], out["ps"][1]["n"], out["grid"]), (4, "Kev", bad))
        self.assertNotIn(bad, (out["ps"][0]["n"], out["c"]["name"]))


if __name__ == "__main__":
    unittest.main()
