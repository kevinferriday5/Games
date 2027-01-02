"""python3 -m unittest test_players: joining the same name on different devices (join_players in scores_api.py)."""
import os, tempfile, unittest
os.environ.setdefault("SCORES_DATA", tempfile.mkdtemp())


def load():
    # only the function: importing the whole service would open its database
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "scores_api.py"), encoding="utf-8").read()
    a = src.index("def join_players(")
    ns = {}
    exec("import json\n" + src[a:src.index("\n\n\n", a)], ns)
    return ns["join_players"]


class Players(unittest.TestCase):
    def test_join(self):
        rows = [("g", "b", "u1", "kev", 10, "{}", 5), ("g", "b", "u2", "Kev ", 30, '{"level": 2}', 6), ("g", "b", "u3", "Tony", 20, None, 7),
                ("h", "b", "u1", "kev", 1, "{}", 9), ("g", "b", "u4", "Zack", 20, "oops", 8), ("g", "b", "u5", "", 99, "{}", 8)]
        out = {p["name"]: p for p in load()(rows)}
        self.assertEqual(sorted(out), ["Kev", "Tony", "Zack"])
        kev = out["Kev"]
        self.assertEqual(kev["devices"], 2)
        self.assertEqual(kev["bests"], [["h", "b", 1, 1, 1, 9, {}], ["g", "b", 30, 1, 3, 6, {"level": 2}]])
        self.assertEqual(out["Tony"]["bests"][0][3], 2)
        self.assertEqual(out["Zack"]["bests"][0][3], 2)          # level scores share a place


if __name__ == "__main__":
    unittest.main()
