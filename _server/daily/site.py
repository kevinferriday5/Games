"""What the daily content knows about the site: the games on the homepage (from SECTIONS in index.html), their main
high-score boards and how their scores are written (from each game's fmt), which games are grown-ups only (ADULT).
Read from the live index.html, so a new game shows up by itself."""
import os
import re

from . import core

_cache = {"mtime": None, "games": {}, "adult": set()}

GAME = re.compile(r"\{\s*id:\s*'([a-z0-9]+)',[^\n]*?title:\s*(?:'((?:[^'\\]|\\.)*)'|\"((?:[^\"\\]|\\.)*)\"),\s*emoji:\s*'([^']*)'")
SECTION = re.compile(r"\{\s*name:\s*'((?:[^'\\]|\\.)*)'")
BOARD = re.compile(r"scores:\s*\{\s*board:\s*'([^']+)'")
ALSO = re.compile(r"also:\s*\[([^\]]*)\]")
FMT = re.compile(r"fmt:\s*(?:\(\s*s\s*(?:,\s*b(?:oard)?\s*)?\)|s)\s*=>\s*(.*?)\s*\}\s*\}?\s*,?\s*$", re.M)
ADDED = re.compile(r"added:\s*'([0-9: -]+)'")


def _unescape(s):
    if "\\" not in s:
        return s
    s = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), s)
    return re.sub(r"\\(.)", r"\1", s)


def _fmt_parts(expr):
    """Turn a simple fmt like  '$' + Math.round(s).toLocaleString('en-GB')  or  s + ' VP'  into (prefix, suffix,
    commas). Anything cleverer gives plain numbers with commas."""
    pre = re.match(r"^'([^']*)'\s*\+\s*", expr)
    suf = re.search(r"\+\s*'([^']*)'\s*$", expr)
    core_expr = expr[pre.end() if pre else 0: suf.start() if suf else len(expr)].strip()
    simple = re.fullmatch(r"(?:s|Number\(s\)\.toLocaleString\('en-GB'\)|Math\.round\(s\)\.toLocaleString\('en-GB'\)|"
                          r"Math\.round\(s\)|Number\(s\)\.toLocaleString\(\))", core_expr)
    if not simple:
        return ("", "", True)
    return (pre.group(1) if pre else "", suf.group(1) if suf else "", "toLocaleString" in core_expr)


def games():
    """{id: {id, title, emoji, section, board, also, fmt: (prefix, suffix, commas), added}} for games in SECTIONS."""
    path = os.path.join(core.CFG["site_root"] or "", "index.html")
    try:
        mt = os.path.getmtime(path)
    except OSError:
        return {}
    if _cache["mtime"] == mt:
        return _cache["games"]
    with open(path, encoding="utf-8") as f:
        src = f.read()
    start = src.find("const SECTIONS")
    end = src.find("\n];", start)
    block = src[start:end]
    out = {}
    sec_marks = [(m.start(), _unescape(m.group(1))) for m in SECTION.finditer(block)]
    ms = list(GAME.finditer(block))
    for i, m in enumerate(ms):
        body = block[m.start(): ms[i + 1].start() if i + 1 < len(ms) else len(block)]
        section = ""
        for pos, nm in sec_marks:
            if pos < m.start():
                section = nm
        bm, am, fm, ad = BOARD.search(body), ALSO.search(body), FMT.search(body), ADDED.search(body)
        out[m.group(1)] = {
            "id": m.group(1), "title": _unescape(m.group(2) if m.group(2) is not None else m.group(3)), "emoji": _unescape(m.group(4)), "section": section,
            "board": bm.group(1) if bm else None,
            "also": re.findall(r"'([^']+)'", am.group(1)) if am else [],
            "fmt": _fmt_parts(fm.group(1).strip()) if fm else ("", "", True),
            "added": ad.group(1) if ad else "",
        }
    adult = set()
    am = re.search(r"const ADULT\s*=\s*\{([^}]*)\}", src)
    if am:
        adult = set(re.findall(r"([a-z0-9]+)\s*:", am.group(1)))
    _cache.update(mtime=mt, games=out, adult=adult)
    return out


def adult():
    games()
    return _cache["adult"]


def fmt_score(game, score):
    """A score as the homepage shows it (good enough for simple formats)."""
    g = games().get(game) or {}
    pre, suf, commas = g.get("fmt", ("", "", True))
    n = round(score) if abs(score - round(score)) < 1e-9 or abs(score) >= 100 else round(score, 1)
    txt = "{:,}".format(n) if commas else str(n)
    return "%s%s%s" % (pre, txt, suf)


def title(game):
    g = games().get(game)
    return g["title"] if g else game
