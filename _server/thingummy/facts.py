"""Facts: what is true about an object, and the code that decides answers from them.

A fact is {"id", "text", "v", "src", "key"}: v is "yes", "no" or "sometimes"; src is "cat" (from the catalogue,
always wins) or "ai" (from the daily pack); key names the catalogue field a fact restates, if any.

Claude never decides an answer by itself. For a question it cites facts (with "same" = the question asks whether
the fact is true, "opposite" = it asks whether it's false) and how they combine ("all" = and, "any" = or).
derive() turns that into an answer, and the code refuses Claude's answer if it doesn't match.
"""
from . import catalogue as C

YES, NO, SOMETIMES = "yes", "no", "sometimes"
ANSWERS = ["Yes", "No", "Sometimes", "Doesn't matter", "Not a yes-or-no question"]
_FLIP = {YES: NO, NO: YES, SOMETIMES: SOMETIMES}


def _yn(b):
    return YES if b else NO


def _range(lo, hi, test):
    """For a size range: yes if the test holds at every size in it, no if at none, else sometimes."""
    got = {test(s) for s in range(lo, hi + 1)}
    return YES if got == {True} else NO if got == {False} else SOMETIMES


def core_facts(it):
    """The catalogue's own facts about an item, as fact dicts with ids c1, c2, ..."""
    out = []

    def add(key, text, v):
        out.append({"key": key, "text": text, "v": v, "src": "cat"})

    for c, label in C.CATS.items():
        add("cat", "It is %s" % label, _yn(it["cat"] == c))
    add("kind", "It is %s" % C.KINDS[it["kind"]]["label"], YES)
    if it["cat"] == "animal":
        add("kind", "It is a bird", _yn(it["kind"] == "bird"))
        add("kind", "It is an insect, spider, worm, snail or other minibeast", _yn(it["kind"] == "bug"))
        add("kind", "It is a reptile or amphibian (like a snake, lizard, turtle or frog)", _yn(it["kind"] == "reptile"))
        add("kind", "It is a fish, or another creature that lives in the sea",
            YES if it["kind"] == "sea" else SOMETIMES if it["kind"] == "reptile" and "sea" in it["w"] else NO)
        add("pet", "People keep it as a pet", it["pet"])
        add("farmanimal", "It is a farm animal", it["farmanimal"])
        add("wildanimal", "It lives in the wild", it["wildanimal"])
    if it["cat"] == "food":
        add("isfruit", "It is a fruit", it["isfruit"])
        add("isveg", "It is a vegetable", it["isveg"])
        add("drink", "It is a drink", it["drink"])
        add("sweet", "It tastes sweet", it["sweet"] if it["sweet"] != NO else (SOMETIMES if it["isfruit"] == YES else NO))
        add("hot", "It is usually eaten or drunk hot", it["hot"])
        add("baked", "It is baked in an oven", it["baked"])
        add("grows", "It grows on a plant or tree", it["grows"])
    add("alive", "It is alive", it["alive"])
    add("natural", "It is made by people", _FLIP[it["natural"]])
    lo, hi = it["size"]
    add("size", "It fits in your hand", _range(lo, hi, lambda s: s == 1))
    add("size", "It is smaller than a breadbox", _range(lo, hi, lambda s: s <= 2))
    add("size", "It is about the same size as a breadbox", _range(lo, hi, lambda s: s == 3))
    add("size", "It is bigger than a breadbox", _range(lo, hi, lambda s: s >= 4))
    add("size", "It is as big as a car, or bigger", _range(lo, hi, lambda s: s == 5))
    mats = it["mat"]
    for m in ("metal", "wood", "plastic", "glass", "fabric", "paper", "ceramic", "stone", "rubber", "water", "food",
              "flesh", "plant", "leather", "animal"):
        if m in mats:
            v = YES if len(mats) == 1 else SOMETIMES
        else:
            v = NO
        if it["cat"] == "food" and (v != NO or m in ("water", "plant", "flesh")):
            continue                     # food: packaging and "is it plant stuff?" are too slippery to state
        if m == "flesh":
            add("mat", "It has a body with skin, fur, feathers or scales", v)
        elif m == "food":
            continue
        else:
            add("mat", "It is mostly made of %s" % C.MATERIALS[m], v)
    places = {w.lstrip("~"): (SOMETIMES if w.startswith("~") else YES) for w in it["w"]}
    for w, v in places.items():
        add("where", "You would usually find it %s" % C.PLACES[w], v)
    for w in C.NO_PLACES:
        if it["cat"] == "animal" and w in ("kitchen", "bathroom", "bedroom"):
            continue                     # pets wander about the house
        if w not in places:
            if w == "sky" and it["flies"] != NO:
                continue
            if w == "sea" and it["water"] != NO:
                continue
            add("where", "You would usually find it %s" % C.PLACES[w], NO)
    add("eat", "You can eat it", it["eat"])
    if it["cat"] != "food":
        add("drink", "You drink it", it["drink"])
    add("hold", "You can pick it up and hold it", it["hold"])
    add("ride", "You can ride on it or in it", it["ride"])
    add("smkt", "You can buy it in a supermarket", it["smkt"])
    add("elec", "It uses electricity or batteries", it["elec"])
    add("flies", "It can fly or float up in the air", it["flies"])
    add("water", "It lives in water, or goes on or in water", it["water"])
    legs, wheels = it["legs"], it["wheels"]
    if legs == "s":
        add("legs", "It has legs", SOMETIMES)
    else:
        add("legs", "It has legs", _yn(legs > 0))
        if legs:
            add("legs", "It has exactly %d legs" % legs, YES)
            add("legs", "It has more than 4 legs", _yn(legs > 4))
            add("legs", "It has 2 legs", _yn(legs == 2))
            add("legs", "It has 4 legs", _yn(legs == 4))
    if wheels == "s":
        add("wheels", "It has wheels", SOMETIMES)
    else:
        add("wheels", "It has wheels", _yn(wheels > 0))
        if wheels:
            add("wheels", "It has exactly %d wheels" % wheels, YES)
            add("wheels", "It has more than 4 wheels", _yn(wheels > 4))
    if it["cat"] == "object":
        add("wear", "You wear it", it["wear"])
        add("toy", "It is a toy or game", it["toy"])
        add("music", "It is a musical instrument", it["music"])
        add("sport", "It is used for sport", it["sport"])
    if it["cat"] == "place":
        add("building", "It is a building", it["building"])
    if it["any_colour"]:
        add("colour", "It can be any colour", YES)
    cols = it["colours"]
    for c in C.COLOURS:
        if c in cols:
            v = SOMETIMES if (len(cols) > 1 or it["any_colour"]) else YES
        else:
            v = SOMETIMES if it["any_colour"] else NO
        add("colour", "It is %s" % c, v)
    for i, f in enumerate(out):
        f["id"] = "c%d" % (i + 1)
    return out


# ------------------------------------------------------------------ the code decides the answer
def derive(sheet, cited, combine="all"):
    """cited: [{"id", "polarity": "same"|"opposite"}]. Returns (value, facts used) or (None, why) if it can't."""
    by = {f["id"]: f for f in sheet}
    vals, used = [], []
    for c in cited or []:
        f = by.get(c.get("id"))
        if not f:
            return None, "cited a fact that isn't on the sheet: %s" % c.get("id")
        v = f["v"] if c.get("polarity", "same") == "same" else _FLIP[f["v"]]
        vals.append(v)
        used.append(f)
    if not vals:
        return None, "no facts cited"
    if combine == "any":
        out = YES if YES in vals else NO if all(v == NO for v in vals) else SOMETIMES
    else:
        out = NO if NO in vals else YES if all(v == YES for v in vals) else SOMETIMES
    return out, used


def backs(answer, sheet, cited, combine="all"):
    """Is this answer backed up by the cited facts? Returns (ok, why)."""
    if answer == "Not a yes-or-no question":
        return True, "gives nothing away"
    v, used = derive(sheet, cited, combine)
    if v is None:
        return False, used
    if answer == "Yes":
        return v == YES, "facts say %s" % v
    if answer == "No":
        return v == NO, "facts say %s" % v
    if answer in ("Sometimes", "Doesn't matter"):
        return v == SOMETIMES, "facts say %s" % v
    return False, "unknown answer"


def square(answer):
    """The share-text square for an answer."""
    return {"Yes": "🟩", "No": "🟥", "Sometimes": "🟨", "Doesn't matter": "🟨"}.get(answer, "⬜")
