"""Daily packs for the trading games' Daily Challenge modes.

The game's seed decides every price, event and fad; the server runs the same seeded generator (seeds.py) to list the
day's events, and Claude writes only the words for them, keyed by event id. Each game checks the id AND what the event
is about (drug and direction, company and kind, fad and category) before using the words, and falls back to its own
built-in text for anything missing or different. No pack at all (404) = the game plays exactly as before.
Packs are made a day ahead (ahead = True), so they're ready at midnight.
"""
import json
import re

from .. import core, seeds
from ..core import Feature, register


def S(n):
    return {"type": "string", "maxLength": n}


def A(n, lo, hi):
    return {"type": "array", "minItems": lo, "maxItems": hi, "items": S(n)}


def ids_match(got, want, what="events"):
    got, want = [x.get("id") for x in got], set(want)
    errs = []
    missing = want - set(got)
    extra = [g for g in got if g not in want]
    if missing:
        errs.append("%s missing ids: %s" % (what, ", ".join(sorted(missing)[:20])))
    if extra:
        errs.append("%s has ids that weren't asked for: %s" % (what, ", ".join(map(str, extra[:20]))))
    if len(got) != len(set(got)):
        errs.append("%s has an id twice" % what)
    return errs


# ------------------------------------------------------------------------------------------------ Drug Wars
class DrugWars(Feature):
    name = "dopewars"
    title = "Drug Wars: Daily Deal pack"
    order = 30
    ahead = True
    max_tokens = 6000
    system = """You write the words for the day's "Daily Deal" in Drug Wars, the arcade's one grown-ups-only game
(behind an age check): a cartoonish 1984 New York trading game with a wink, played for laughs like the 1984 original.
Voice: a shouting newsboy and tabloid front pages, neon, loan sharks, the subway, Mets jokes. Keep it silly and
cartoonish: no glamorising, no violence detail, no real people or brands, nothing a teenager couldn't hear on TV.

For each event write the newsboy's headline explaining that day's price move: it must name the drug exactly as given
and say clearly whether its price shot up ("up": true) or crashed ("up": false), with a silly 1984 reason. No numbers
or prices (the game shows them). Also: "notice" is today's Mayor's Notice, a silly civic announcement the whole city
wakes up to (one or two sentences); "gossip" is overheard at the Rusty Nail bar in Brooklyn (no tips about prices);
"lady" is what the eccentric old lady next to you on the subway says (non sequiturs, like "My late husband was a parking meter.
Lovely man."); "idle" are newsboy headlines for quiet days about 1984 New York life."""
    schema = {"type": "object", "properties": {
        "notice": S(220), "gossip": A(160, 4, 8), "lady": A(140, 4, 8), "idle": A(120, 4, 8),
        "events": {"type": "array", "items": {"type": "object", "properties": {"id": S(8), "text": S(140)},
                                              "required": ["id", "text"]}}},
        "required": ["notice", "gossip", "lady", "idle", "events"]}

    def facts(self, ctx):
        evs = seeds.dopewars_events(ctx.date)
        return {"date": ctx.date, "seed": "daily-" + ctx.date, "events": evs}

    def prompt(self, facts):
        evs = [{"id": e["id"], "day": e["day"], "district": e["district"], "drug": e["drug"], "up": e["up"]}
               for e in facts["events"]]
        return "Today's seeded price events (one headline each):\n" + json.dumps(evs, ensure_ascii=False)

    def check(self, c, facts):
        errs = ids_match(c.get("events", []), [e["id"] for e in facts["events"]])
        want = {e["id"]: e for e in facts["events"]}
        for x in c.get("events", []):
            e = want.get(x.get("id"))
            if not e:
                continue
            if e["drug"].lower() not in x.get("text", "").lower():
                errs.append("event %s must name %s" % (e["id"], e["drug"]))
            if re.search(r"\d{2,}|\$", x.get("text", "")):
                errs.append("event %s: no numbers or prices" % e["id"])
        return errs

    def fake(self, facts):
        return {"notice": "The Mayor reminds citizens that pigeons are not a form of currency.",
                "gossip": ["Somebody says the jukebox only knows one song.", "The barman claims he invented the cherry.",
                           "Two guys are arguing about whether the Mets exist.", "A man in a cape is waiting for a bus."],
                "lady": ["The moon owes me a dollar.", "Never trust a sandwich with a moustache.",
                         "I taught a cat to whistle. It refuses to perform.", "My hat is older than the subway."],
                "idle": ["Man finds working payphone.", "Hot dog vendor declares himself mayor.",
                         "Subway train arrives on time; commuters suspicious.", "Breakdancers seize Times Square."],
                "events": [{"id": e["id"], "text": "%s %s in %s!" % (e["drug"], "prices go sky-high" if e["up"]
                                                                       else "prices crash", e["district"])}
                           for e in facts["events"]]}

    def public(self, doc, ctx, uid=None):
        c = doc.get("content")
        if not c:
            return None
        want = {e["id"]: e for e in doc["facts"]["events"]}
        evs = {x["id"]: {"g": want[x["id"]]["g"], "up": want[x["id"]]["up"], "text": x["text"]}
               for x in c["events"] if x["id"] in want}
        return {"date": doc["date"], "notice": c["notice"], "gossip": c["gossip"], "lady": c["lady"], "idle": c["idle"],
                "events": evs}


# ------------------------------------------------------------------------------------------------ Bulls, Bears
KIND_HELP = {
    "co": "company news: 'up' = good news for that company, 'down' = bad news (the game picks which happens)",
    "rum": "a rumour about the company (involving 'other'): 'up' = the rumour itself, 'down' = how it turned out "
           "(start with CONFIRMED: if turns_out_true, else DENIED:). Direction says if the rumour is good or bad news "
           "for the company. False rumours are the red herrings",
    "tip": "a stock tip from 'source': 'up' = their excited quip if they say BUY, 'down' = their quip if they say SELL "
           "(just the quip, e.g. 'Going up like a zeppelin!'; the game adds 'TIP from ... BUY XYZ!')",
    "mac": "market-wide news: 'up' = good news for the whole market, 'down' = bad news",
    "fluff": "a silly human-interest story from the era with nothing to do with prices: in 'up'; 'down' empty",
    "warn": "an ominous early warning that the market is overheating (the crash is coming): in 'up'; 'down' empty",
}


class BullsBears(Feature):
    name = "bullsbears"
    title = "Bulls, Bears & Bad Ideas: Daily Challenge news"
    order = 31
    ahead = True
    max_tokens = 12000          # per part: ~85 events of two short lines each is ~6-7k tokens
    system = """You write the news tape for today's Daily Challenge in "Bulls, Bears & Bad Ideas", a comedic stock
market game. Everybody plays the same 60 trading days in the same era with the same made-up companies, and the game
decides every price move; you write the words for each scripted news item, in the voice of that era's newspapers and
tickers (1929 broadsheets, 1987 yuppie TV, 2000 dot-com e-news). Silly, punny, specific to the company. No numbers,
prices or percentages, no real people, companies or brands. Headlines like: "Radiant Radium Tonic now endorsed by 'a
doctor' (credentials pending)"."""
    schema = {"type": "object", "properties": {
        "events": {"type": "array", "minItems": 1, "items": {"type": "object", "properties": {
            "id": S(8), "up": S(170), "down": S(170)}, "required": ["id", "up", "down"]}}},
        "required": ["events"]}

    def facts(self, ctx):
        era_id, evs = seeds.bullsbears_script(ctx.date)
        E = seeds.data("bullsbears")["eras"][era_id]
        return {"date": ctx.date, "era": era_id, "eraInfo": {k: E[k] for k in ("title", "years", "idxName", "blurb",
                                                                               "contact", "examples")},
                "companies": E["companies"], "tipSources": E["tipSources"], "events": evs}

    def chunks(self, facts):
        parts = []
        for lo in (0, 15, 30, 45):      # four calls of 15 trading days each
            p = dict(facts)
            p["events"] = [e for e in facts["events"] if lo <= e["d"] < lo + 15]
            if p["events"]:
                parts.append(p)
        return parts

    def merge(self, parts):
        return {"events": [e for p in parts for e in p["events"]]}

    def prompt(self, facts):
        co = facts["companies"]
        evs = []
        for e in facts["events"]:
            x = {"id": e["id"], "kind": e["kind"], "trading_day": e["d"] + 1}
            if e["kind"] in ("co", "rum", "tip"):
                x["company"] = "%s (%s)" % (co[e["s"]]["name"], co[e["s"]]["sym"])
            if e["kind"] == "rum":
                x["other"] = "%s (%s)" % (co[e["o"]]["name"], co[e["o"]]["sym"])
                x["direction"] = "good news" if e["u"] < 0.5 else "bad news"
                x["turns_out_true"] = e["v"] < 0.5
            if e["kind"] == "tip":
                x["source"] = facts["tipSources"][e["src"]]
            evs.append(x)
        return ("Era: %s\n\nCompanies:\n%s\n\nKinds:\n%s\n\nWrite one item per event:\n%s" % (
            json.dumps(facts["eraInfo"], ensure_ascii=False),
            json.dumps([{k: c[k] for k in ("sym", "name", "ceo", "desc")} for c in co], ensure_ascii=False),
            "\n".join("- %s: %s" % kv for kv in KIND_HELP.items()), json.dumps(evs, ensure_ascii=False)))

    def check(self, c, facts):
        errs = ids_match(c.get("events", []), [e["id"] for e in facts["events"]])
        want = {e["id"]: e for e in facts["events"]}
        co = facts["companies"]
        for x in c.get("events", []):
            e = want.get(x.get("id"))
            if not e:
                continue
            up, down = x.get("up", ""), x.get("down", "")
            if not up.strip():
                errs.append("event %s: 'up' is empty" % e["id"])
            if e["kind"] in ("co", "rum", "tip", "mac") and not down.strip():
                errs.append("event %s: 'down' is empty" % e["id"])
            if e["kind"] in ("co", "rum"):
                c0 = co[e["s"]]
                keys = [c0["sym"].lower(), c0["name"].lower()] + [w.lower() for w in re.findall(r"[A-Za-z]{5,}", c0["name"])]
                if not any(k in up.lower() for k in keys):
                    errs.append("event %s must mention %s" % (e["id"], c0["name"]))
            if e["kind"] == "rum":
                tag = "CONFIRMED" if e["v"] < 0.5 else "DENIED"
                if not down.upper().startswith(tag):
                    errs.append("event %s: 'down' must start with %s:" % (e["id"], tag))
            if re.search(r"[$£€%]|\d{3,}", up + down) and not re.search(r"\b(19|20)\d\d\b", up + down):
                errs.append("event %s: no prices or percentages" % e["id"])
        return errs

    def fake(self, facts):
        co = facts["companies"]
        evs = []
        for e in facts["events"]:
            c = co[e["s"]]
            if e["kind"] == "rum":
                evs.append({"id": e["id"], "up": "Whispers: %s up to something" % c["name"],
                            "down": ("CONFIRMED: " if e["v"] < 0.5 else "DENIED: ") + c["name"] + " says nothing"})
            elif e["kind"] in ("co", "tip", "mac"):
                evs.append({"id": e["id"], "up": "%s has a splendid day" % c["name"], "down": "%s has a dreadful day" % c["name"]})
            else:
                evs.append({"id": e["id"], "up": "Man in hat does something", "down": ""})
        return {"events": evs}

    def public(self, doc, ctx, uid=None):
        c = doc.get("content")
        if not c:
            return None
        want = {e["id"]: e for e in doc["facts"]["events"]}
        evs = {x["id"]: {"kind": want[x["id"]]["kind"], "s": want[x["id"]]["s"], "up": x["up"], "down": x["down"]}
               for x in c["events"] if x["id"] in want}
        return {"date": doc["date"], "era": doc["facts"]["era"], "events": evs}


# ------------------------------------------------------------------------------------------------ Tat to Riches
class TatToRiches(Feature):
    name = "tattoriches"
    title = "Tat to Riches: Daily Challenge cast and fads"
    order = 32
    ahead = True
    max_tokens = 12000
    system = """You write today's cast and fads for the Daily Challenge in "Tat to Riches", a British wheeler-dealer
game of car boot sales, charity shops, market stalls and auctions, in the spirit of cosy British TV comedy: tea, drizzle,
vans, gnomes, nans and dodgy geezers (all lovable). Everyone plays the same 30 days.

CAST: a fresh character for each roster slot. Keep the slot's emoji, role and numbers in mind (patience and
flexibility for sellers: low patience = walks off quickly, high flexibility = barely drops the price; budget and likes
for customers), but invent a new name (short, memorable, no real people) and personality. Lines: "hi" is what they say
first; "bye" what a seller says when you push your luck too far (empty for customers and volunteers); "counter" are two
haggling counter-offers, each containing {p} exactly once where the game puts the price; "insult" is their reaction to
a cheeky lowball offer; "deal" what they say shaking on it. No other numbers.
FADS: for each fad starting, a tabloid headline in capitals like "GNOME FEVER! Celebrity gardener says 'every lawn needs
a little fella'" (hot = prices up, cold = slump) and a one-sentence "blurb" for the paper; for each fad that's "over",
a short plain sentence saying the craze or slump has ended, and an empty blurb. Name the category. No numbers.
FILLERS: 4 silly front-page filler headlines in capitals about nothing much ("LOCAL MAN'S SHED 'TOO FULL', SAYS WIFE")."""
    schema = {"type": "object", "properties": {
        "fads": {"type": "array", "minItems": 1, "items": {"type": "object", "properties": {
            "id": S(24), "head": S(110), "blurb": S(200)}, "required": ["id", "head", "blurb"]}},
        "cast": {"type": "array", "minItems": 1, "items": {"type": "object", "properties": {
            "id": S(4), "n": S(34), "about": S(100), "hi": S(130), "bye": S(110),
            "counter": {"type": "array", "minItems": 2, "maxItems": 2, "items": S(100)},
            "insult": S(100), "deal": S(100)},
            "required": ["id", "n", "about", "hi", "bye", "counter", "insult", "deal"]}},
        "fillers": A(80, 3, 6)},
        "required": ["fads", "cast", "fillers"]}

    def facts(self, ctx):
        D = seeds.data("tattoriches")
        cast = []
        for c in D["sellers"]:
            cast.append({"id": c["id"], "role": "car boot seller", "emoji": c["e"], "old_name": c["n"],
                         "patience": "%d of 5" % c["pat"], "flexibility": "stubborn" if c["flex"] >= .75 else
                         "haggles a bit" if c["flex"] >= .6 else "easy-going"})
        for c in D["customers"]:
            cast.append({"id": c["id"], "role": "market stall customer", "emoji": c["e"], "old_name": c["n"],
                         "budget": "small" if c["bud"][1] <= 60 else "middling" if c["bud"][1] <= 600 else "deep pockets",
                         "likes": ", ".join(c["likes"])})
        for c in D["volunteers"]:
            cast.append({"id": c["id"], "role": "charity shop volunteer", "emoji": c["e"], "old_name": c["n"]})
        fads = [{k: f[k] for k in ("id", "day", "name", "hot", "kind")} for f in seeds.tattoriches_fads(ctx.date)]
        return {"date": ctx.date, "fads": fads, "cast": cast}

    def prompt(self, facts):
        return "CAST slots:\n%s\n\nFADS:\n%s" % (json.dumps(facts["cast"], ensure_ascii=False),
                                                 json.dumps(facts["fads"], ensure_ascii=False))

    def check(self, c, facts):
        errs = ids_match(c.get("fads", []), [f["id"] for f in facts["fads"]], "fads")
        errs += ids_match(c.get("cast", []), [x["id"] for x in facts["cast"]], "cast")
        fw = {f["id"]: f for f in facts["fads"]}
        for x in c.get("fads", []):
            f = fw.get(x.get("id"))
            words = [w.lower().rstrip("s") for w in re.findall(r"[A-Za-z]{4,}", f["name"])] if f else []
            if f and not any(w in (x.get("head", "") + x.get("blurb", "")).lower() for w in words):
                errs.append("fad %s should name %s" % (f["id"], f["name"]))
            if re.search(r"\d{2,}|£", x.get("head", "") + x.get("blurb", "")):
                errs.append("fad %s: no numbers or prices" % x.get("id"))
        names = [x.get("n", "") for x in c.get("cast", [])]
        if len(set(n.lower() for n in names)) != len(names):
            errs.append("every cast member needs a different name")
        for x in c.get("cast", []):
            for line in x.get("counter", []):
                if line.count("{p}") != 1:
                    errs.append("cast %s: each counter line needs {p} exactly once" % x.get("id"))
            if re.search(r"\d|£", " ".join([x.get("n", ""), x.get("hi", ""), x.get("bye", ""), x.get("insult", ""),
                                             x.get("deal", "")] + [l.replace("{p}", "") for l in x.get("counter", [])])):
                errs.append("cast %s: no numbers or prices" % x.get("id"))
        return errs

    def fake(self, facts):
        return {"fads": [{"id": f["id"], "head": ("%s CRAZE!" % f["name"].upper()) if f["kind"] == "start" else
                          "The %s fuss is over." % f["name"].lower(), "blurb": ""} for f in facts["fads"]],
                "cast": [{"id": x["id"], "n": "Test %s%s" % (x["id"][0].upper(), chr(65 + i)), "about": "A test person.",
                          "hi": "Hello love.", "bye": "Ta-ra.", "counter": ["{p} and not a penny less.", "Call it {p}."],
                          "insult": "Cheeky!", "deal": "Lovely."} for i, x in enumerate(facts["cast"])],
                "fillers": ["KETTLE BOILS", "BUS LATE", "CAT SITS ON MAT"]}

    def public(self, doc, ctx, uid=None):
        c = doc.get("content")
        if not c:
            return None
        fw = {f["id"]: f for f in doc["facts"]["fads"]}
        cw = {x["id"] for x in doc["facts"]["cast"]}
        return {"date": doc["date"],
                "fads": {x["id"]: {"head": x["head"], "blurb": x["blurb"]} for x in c["fads"] if x["id"] in fw},
                "cast": {x["id"]: {k: x[k] for k in ("n", "about", "hi", "bye", "counter", "insult", "deal")}
                         for x in c["cast"] if x["id"] in cw},
                "fillers": c.get("fillers", [])}


register(DrugWars())
register(BullsBears())
register(TatToRiches())
