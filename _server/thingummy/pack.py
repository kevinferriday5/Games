"""The day's pack: a richer fact sheet, cheeky clue lines and a reveal paragraph, written by Claude at 5am UK.

Claude's facts are checked against a schema and against the catalogue. Anything that touches a topic the catalogue
already covers (alive, size, colour, legs, where you find it...) is dropped, so the catalogue always wins. Clues that
give the name away are dropped. If Claude fails, the pack is the catalogue's facts with clues made by code.
"""
import re

from storyteller import claude as SC, ledger, schema
from . import catalogue as C, facts as F, pick, store

APP = "thingummy"
EST_PACK = 0.06
KEYS = ["alive", "natural", "size", "material", "where", "eat", "drink", "hold", "ride", "supermarket", "electric",
        "flies", "water", "legs", "wheels", "colour", "category", "none"]
PACK_SCHEMA = {
    "type": "object", "required": ["facts", "clues", "reveal"], "additionalProperties": False,
    "properties": {
        "facts": {"type": "array", "minItems": 40, "maxItems": 60, "items": {
            "type": "object", "required": ["text", "v"], "additionalProperties": False,
            "properties": {"text": {"type": "string", "minLength": 6, "maxLength": 100},
                           "v": {"type": "string", "enum": ["yes", "no", "sometimes"]},
                           "key": {"type": "string", "enum": KEYS}}}},
        "clues": {"type": "array", "minItems": 3, "maxItems": 5,
                  "items": {"type": "string", "minLength": 8, "maxLength": 120}},
        "reveal": {"type": "string", "minLength": 80, "maxLength": 700},
    },
}
_COL = r"(red|orange|yellow|green|blue|purple|pink|brown|black|white|grey|gray|silver|gold|golden)"
TOPIC = [  # facts Claude writes on these topics are dropped: the catalogue covers them
    ("alive", r"\b(alive|living thing|a living)\b"),
    ("natural", r"\b(man[- ]made|made by (people|humans|hand)|natural(ly)?|in nature)\b"),
    ("size", r"\b(bread ?box|fits? in (your|a|one) hand|as big as a car|bigger than a car|smaller than a car)\b"),
    ("material", r"\b(made (of|from|out of)|mostly (metal|wood|plastic|glass|paper))\b"),
    ("eat", r"\b(you can eat|edible|you eat it|eaten)\b"),
    ("drink", r"\b(you drink|a drink)\b"),
    ("hold", r"\b(pick it up|hold it|in your hands?)\b"),
    ("ride", r"\b(ride|riding)\b"),
    ("supermarket", r"\bsupermarkets?\b"),
    ("electric", r"\b(electric(ity)?|batter(y|ies)|plug(ged)? in)\b"),
    ("flies", r"\b(fly|flies|flying|float(s)? (up|in the air))\b"),
    ("water", r"\b(swims?|in (the )?water|on (the )?water|underwater)\b"),
    ("legs", r"\blegs?\b"),
    ("wheels", r"\bwheels?\b"),
    ("colour", r"^it(?:'s| is)(?: usually| often| always| mostly| normally)? " + _COL + r"\b"),
    ("category", r"\b(it is|it's) (an? )?(animal|vehicle|plant|food|building|place|toy|game|musical instrument|pet|"
                 r"bird|insect|fruit|vegetable)\b"),
    ("where", r"\b(find it|found|lives?) (in|at|on|by|up) (the |a |an )?(kitchen|bathroom|bedroom|school|farm|zoo|sea|"
              r"sky|space|fridge|freezer|roads?|beach|garden|home|house|shops?|park|woods|forest|countryside|towns?|"
              r"city|cities|rivers?|lakes?|ponds?|mountains|playground|outdoors|outside)\b"),
]


def says_name(text, it):
    """Does text name the object (or one of its other names)?"""
    t = " " + C.norm(text) + " "
    for n in it["names"]:
        if not n:
            continue
        for form in {n, n + "s", n + "es", n[:-1] if n.endswith("s") and len(n) > 3 else n}:
            if " " + form + " " in t:
                return True
    return False


def topic_of(text):
    t = text.strip().lower()
    for key, rx in TOPIC:
        if re.search(rx, t):
            return key
    return None


def merge(it, ai_facts):
    """Catalogue facts first (ids c1..), then Claude's that survive (ids f1..). Returns (sheet, dropped notes)."""
    sheet = F.core_facts(it)
    seen = {C.norm(f["text"]) for f in sheet}
    dropped = []
    n = 0
    for f in ai_facts:
        text = re.sub(r"\s+", " ", f["text"]).strip().rstrip(".")
        if f.get("key") and f["key"] != "none":
            dropped.append("catalogue topic (%s): %s" % (f["key"], text))
            continue
        k = topic_of(text)
        if k:
            dropped.append("catalogue topic (%s): %s" % (k, text))
            continue
        if says_name(text, it):
            dropped.append("names it: %s" % text)
            continue
        if C.norm(text) in seen:
            continue
        seen.add(C.norm(text))
        n += 1
        sheet.append({"id": "f%d" % n, "text": text, "v": f["v"], "src": "ai"})
    return sheet, dropped


def code_clues(it):
    """Clue lines made from catalogue facts (used when Claude can't write them)."""
    lo, hi = it["size"]
    size = {1: "small enough to hold in one hand", 2: "smaller than a breadbox", 3: "about breadbox-sized",
            4: "bigger than a breadbox", 5: "really big"}[hi if lo == hi else 3]
    where = [C.PLACES[w] for w in it["w"] if not w.startswith("~")]
    out = ["Hoot's hunch: it's %s." % C.KINDS[it["kind"]]["label"],
           "Size-wise? Usually %s." % size]
    if where:
        out.append("You'd often find it %s." % where[0])
    return out


def code_reveal(it):
    k = C.KINDS[it["kind"]]["label"]
    where = [C.PLACES[w] for w in it["w"] if not w.startswith("~")]
    return ("It was %s %s! %s, and you'd usually find one %s. Come back tomorrow for a brand new mystery thing."
            % (("an" if it["name"][0] in "aeiou" else "a"), it["name"], k[0].upper() + k[1:],
               where[0] if where else "all over the place"))


def fallback(it, why):
    return {"sheet": F.core_facts(it), "clues": code_clues(it), "reveal": code_reveal(it)}, "catalogue", why


PROMPT = """You are writing the daily fact pack for Thingummy, a family guessing game on a kids' games website. Players ask yes/no questions in their own words to work out the secret thing. Later, a quizmaster AI will answer their questions using ONLY the facts you write here (plus the catalogue facts below), so your facts decide what questions can be answered.

The secret thing today is: {name}  ({kind})

The catalogue already covers these topics, so DO NOT write facts about them: whether it is alive, made by people or natural, its size or a breadbox, what it is mostly made of, colours, where you would find it (kitchen, school, farm, sea, sky and so on), whether you can eat, drink, hold, ride or buy it in a supermarket, electricity or batteries, flying, water, legs, wheels, or which category it is (animal, food, vehicle, toy...). For reference, here are the catalogue's facts:
{core}

Write 40 to 60 short facts (under 100 characters each, plain words a 7-year-old understands, always calling it "it", never its name). Each is true (v "yes"), false (v "no") or depends (v "sometimes"). Cover the things children ask about in 20 questions: its shape and parts (handle? lid? spout? tail? fur? feathers? buttons? screen?), what it does or what people do with it, how it feels (soft, hard, hot, cold, sharp, heavy, light, smooth, bumpy), sounds and smells, who uses it and when (every day? at Christmas? at night? grown-ups only?), how many there are in a home, whether it is older than your grandparents, whether it is dangerous, whether it moves by itself, whether it holds things. Include at least 12 "no" facts that rule out tempting wrong guesses (for example "It has a screen" = no). Only write facts that are clearly true for the usual everyday version of it; when it really varies, use "sometimes". Set "key" to "none" on every fact.

Also write 3 to 5 cheeky clue lines (under 120 characters, never the name or another name for it, from vague to quite helpful), spoken by Hoot the owl quizmaster, and a "reveal" paragraph (2 to 4 friendly sentences, 80 to 700 characters) shown after the game: what it is, one surprising or funny fact, and a warm send-off. The reveal may use the name.

Reply only by calling write_pack."""


def ask_claude(it):
    core = "\n".join("- %s: %s" % (f["text"], f["v"]) for f in F.core_facts(it))
    mdl = ledger.get_setting(APP + ".pack_model") or SC.SONNET
    body = SC.forced_tool(mdl, "You write fact packs for a family guessing game. Be accurate and kind.",
                          PROMPT.format(name=it["name"], kind=C.KINDS[it["kind"]]["label"], core=core),
                          "write_pack", "The day's fact pack.", PACK_SCHEMA, max_tokens=6000, cache_system=False)
    reply, ms = SC.call(body, timeout=150, app=APP)
    ledger.log(APP, "pack", mdl, reply.get("usage") or {}, ms, ref=it["id"])
    data = SC.tool_input(reply, "write_pack")
    if data is None:
        return None, "Claude didn't call write_pack"
    errs = schema.errors(data, PACK_SCHEMA)
    if errs:
        return None, "schema: " + "; ".join(errs[:4])
    return data, ""


def build(it):
    """Make a pack for an object. Returns (data, source, note)."""
    why = ledger.check(APP, None, EST_PACK)
    if why:
        return fallback(it, "Claude not used: " + why)
    data, err = None, ""
    for _ in range(2):
        try:
            data, err = ask_claude(it)
        except SC.Unavailable as e:
            err = "Claude unavailable: %s %s" % (e.reason, e.code or "")
            data = None
        if data:
            break
    if not data:
        return fallback(it, err)
    sheet, dropped = merge(it, data["facts"])
    ai = sum(1 for f in sheet if f["src"] == "ai")
    if ai < 25:
        return fallback(it, "only %d of Claude's facts survived the checks" % ai)
    clues = [c.strip() for c in data["clues"] if not says_name(c, it)]
    if len(clues) < 2:
        clues = code_clues(it)
    reveal = data["reveal"].strip()
    note = "%d facts from Claude kept, %d dropped" % (ai, len(dropped))
    return {"sheet": sheet, "clues": clues[:5], "reveal": reveal, "dropped": dropped[:60]}, "claude", note


def make(day, force=False):
    """The pack for `day`, made now if there isn't one (or force). Returns the pack."""
    p = store.get_pack(day)
    it = pick.for_day(day)
    if p and not force and p["obj"] == it["id"] and p["source"] == "claude":
        return p
    data, source, note = build(it)
    if p and not force and p["obj"] == it["id"] and source != "claude":
        return p                      # already have a catalogue pack; don't churn versions
    store.save_pack(day, it["id"], data, source, note)
    return store.get_pack(day)


def current(day):
    """Today's pack, or a catalogue-only one (made instantly) if the 5am job hasn't run yet."""
    p = store.get_pack(day)
    it = pick.for_day(day)
    if p and p["obj"] == it["id"]:
        return p
    data, source, note = fallback(it, "made before the daily pack")
    store.save_pack(day, it["id"], data, source, note)
    return store.get_pack(day)


def job(day):
    """The 5am storyteller job."""
    p = make(day)
    return p["source"] == "claude", "%s pack v%d for %s: %s" % (p["source"], p["ver"], p["obj"], p["note"])
