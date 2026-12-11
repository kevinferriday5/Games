"""The server's Python copies of the games' seeded daily generators must match the games' own JavaScript exactly,
and the data tables in data/*.json must match the games' pages. Needs Node (skipped without it).

    cd _server && python3 -m unittest daily.tests.test_parity
"""
import datetime
import json
import os
import shutil
import subprocess
import unittest

from daily import api, seeds

HERE = os.path.dirname(os.path.abspath(__file__))
NODE = shutil.which("node")
DATES = [(datetime.date(2026, 12, 1) + datetime.timedelta(days=i * 37)).isoformat() for i in range(14)] + ["2026-12-11"]


def js(*args):
    out = subprocess.run([NODE, os.path.join(HERE, "parity.js")] + list(args), capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


@unittest.skipUnless(NODE, "needs node")
class Parity(unittest.TestCase):
    def test_data_files_match_the_games(self):
        tool = os.path.join(HERE, "..", "tools", "extract.js")
        code = "const t=require(%r);for(const [g,f] of Object.entries(t.ALL))console.log(g+'\\t'+JSON.stringify(f()));" % tool
        out = subprocess.run([NODE, "-e", code], capture_output=True, text=True, check=True).stdout
        for line in out.strip().splitlines():
            g, j = line.split("\t", 1)
            self.assertEqual(json.loads(j), seeds.data(g), "data/%s.json is out of date: run node _server/daily/tools/extract.js" % g)

    def test_dopewars(self):
        for d in DATES:
            want = js("dopewars", d)
            got = seeds.dopewars_events(d)
            # Python leaves out the rare slots where fewer than 6 drugs are on sale (the game re-sorts randomly there)
            gi = {e["id"]: e for e in got}
            for w in want:
                if w["id"] in gi:
                    self.assertEqual((gi[w["id"]]["g"], gi[w["id"]]["up"]), (w["g"], w["up"]), (d, w["id"]))
            self.assertTrue(set(gi) <= {w["id"] for w in want}, d)
            self.assertGreater(len(gi), 0.95 * len(want), d)
            keys = {w["id"]: w["key"] for w in want}
            for e in got:
                self.assertEqual(api._b36(seeds.hash_str("daily-" + d + "|" + e["id"])), keys[e["id"]])

    def test_bullsbears(self):
        for d in DATES:
            want = js("bullsbears", d)
            era, got = seeds.bullsbears_script(d)
            self.assertEqual(era, want["era"], d)
            self.assertEqual(len(got), len(want["events"]), d)
            for g, w in zip(got, want["events"]):
                key = w.pop("key")
                self.assertEqual(g, w, d)
                self.assertEqual(api._b36(seeds.hash_str("bbbi-" + d + "|" + g["id"])), key)

    def test_tattoriches(self):
        for d in DATES:
            want = js("tattoriches", d)
            got = [{"kind": e["kind"], "day": e["day"], "cat": e["cat"]} | ({"hot": e["hot"]} if e["kind"] == "start" else {})
                   for e in seeds.tattoriches_fads(d)]
            self.assertEqual(got, want, d)


if __name__ == "__main__":
    unittest.main()
