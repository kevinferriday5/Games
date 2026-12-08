"""Build shared/search-index.js from _server/search_aliases.json.

The homepage search can find a game by the classic it's based on without that name ever
appearing on the site: each alias (and each of its prefixes of 3+ letters, and each long word
in it) is normalised and turned into a short FNV-1a code. The page normalises what you type
the same way and looks the code up. _server/ is not served, so the plain names stay private.
Run from the repo root:  python3 _server/build_search.py
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {"the", "and", "game", "games", "manager", "of", "is", "you", "in", "two", "one", "kingdom"}

def norm(s):
    s = s.lower().replace("&", "and")
    return re.sub(r"[^a-z0-9]", "", s)

def code(s):  # 32-bit FNV-1a, base 36 (same as in index.html)
    h = 0x811C9DC5
    for ch in s.encode():
        h ^= ch
        h = (h * 0x01000193) & 0xFFFFFFFF
    return format_b36(h)

def format_b36(n):
    d = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        n, r = divmod(n, 36)
        out = d[r] + out
        if not n:
            return out

def keys(alias):
    out = set()
    full = norm(alias)
    if full:
        out.add(full)
        out.update(full[:i] for i in range(3, len(full)))
    for w in re.split(r"[^a-z0-9&]+", alias.lower()):
        w = norm(w)
        if len(w) >= 4 and w not in SKIP:
            out.add(w)
            out.update(w[:i] for i in range(3, len(w)))
    return out

data = json.load(open(os.path.join(ROOT, "_server", "search_aliases.json")))
index = {}
for gid, aliases in data.items():
    if gid.startswith("_"):
        continue
    ks = set()
    for a in aliases:
        ks |= keys(a)
    index[gid] = " ".join(sorted(code(k) for k in ks))

js = ("// Made by _server/build_search.py from _server/search_aliases.json. Don't edit by hand.\n"
      "// Scrambled codes for the classics each game is in the style of, so the homepage search can find them\n"
      "// without the names being on the site.\n"
      "window.KG_LIKE = " + json.dumps(index, indent=0, sort_keys=True) + ";\n")
open(os.path.join(ROOT, "shared", "search-index.js"), "w").write(js)
print("games:", len(index), "codes:", sum(len(v.split()) for v in index.values()))
