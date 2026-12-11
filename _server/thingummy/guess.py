"""Guess matching, all in code: exact and loose matching against the object's name and its other accepted names."""
from . import catalogue as C

LEAD = ("is it ", "it is ", "its ", "it s ", "i think it is ", "i think its ", "i guess ", "my guess is ",
        "could it be ", "maybe ", "is this ")


def clean(g):
    g = C.norm(g)
    changed = True
    while changed:
        changed = False
        for lead in LEAD:
            if g.startswith(lead):
                g = C.norm(g[len(lead):])
                changed = True
    return g


def lev(a, b, cap=3):
    """Edit distance, giving up past `cap`."""
    if abs(len(a) - len(b)) > cap:
        return cap + 1
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        if min(cur) > cap:
            return cap + 1
        prev = cur
    return prev[-1]


def forms(n):
    out = {n, n.replace(" ", "")}
    if n.endswith("s") and len(n) > 3:
        out.add(n[:-1])
    else:
        out.add(n + "s")
        out.add(n + "es")
    return out


def matches(guess, it):
    """(True, how) if the guess is the object: 'exact', 'loose' (a typo or plural) or 'ends' (adjectives in front)."""
    g = clean(guess)
    if not g:
        return False, "empty"
    names = it["names"]
    for n in names:
        if g in forms(n):
            return True, "exact"
    # another catalogue thing by exact name is a different guess ("toy car" is not "car")
    if g in C.NAME_INDEX and it["id"] not in C.NAME_INDEX[g]:
        return False, "other"
    for n in names:
        if len(n) >= 5:
            cap = 2 if len(n) >= 9 else 1
            if any(lev(g, f, cap) <= cap for f in forms(n)):
                return True, "loose"
    words = g.split()
    for n in names:
        nw = n.split()
        if len(words) > len(nw) and len(words) - len(nw) <= 2 and words[-len(nw):] == nw:
            return True, "ends"
        if len(words) > len(nw) and len(words) - len(nw) <= 2 and " ".join(words[-len(nw):]) in forms(n):
            return True, "ends"
    return False, "no"


def resolve(guess):
    """The catalogue thing a guess names, if any (for near-miss hints)."""
    g = clean(guess)
    for cand in (g, g[:-1] if g.endswith("s") else g, g[:-2] if g.endswith("es") else g):
        if cand in C.NAME_INDEX:
            return C.BY_ID[C.NAME_INDEX[cand][0]]
    return None
