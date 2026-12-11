"""The DM's commands. Claude can only change the game through these; each one is checked here first.

execute(table, name, args, ctx) -> (ok, text_for_the_DM, blocking)
  ok        False when the engine refused (the DM is told why and can try something else)
  blocking  True when the turn should stop and wait for the players (rolls, choices, a fight, session end)
"""
import re

from . import campaign as CP, combat as K, dice, engine as E, quests as Q, rules as R

MAX_TEXT = 1200
MODERATE = {1: 75, 2: 150, 3: 225, 4: 375, 5: 750}
TOOL_DEFS = [
    {"name": "narrate", "description": "Tell the players what happens. 1 to 4 short, vivid sentences. Use style "
     "'recap' for a 'Previously on...' recap at the start of a session.",
     "input_schema": {"type": "object", "properties": {
         "text": {"type": "string"}, "style": {"type": "string", "enum": ["story", "recap", "aside"]}},
         "required": ["text"]}},
    {"name": "describe_scene", "description": "Set the scene picture and describe where the heroes are. Use when "
     "arriving somewhere or when the place changes (time of day, weather). Use move_to_location to travel.",
     "input_schema": {"type": "object", "properties": {
         "title": {"type": "string"}, "text": {"type": "string"},
         "time": {"type": "string", "enum": ["dawn", "day", "dusk", "night"]},
         "weather": {"type": "string", "enum": ["clear", "mist", "rain", "storm", "snow"]},
         "scene": {"type": "string", "description": "Picture kind if the spot differs from the location's usual "
                   "look, e.g. interior, tavern, cave, road, bridge, river."}},
         "required": ["text"]}},
    {"name": "voice_npc", "description": "An NPC speaks. Use the campaign NPC id when there is one; for a minor "
     "made-up character use their name. One or two lines of dialogue, in their voice.",
     "input_schema": {"type": "object", "properties": {
         "npc": {"type": "string"}, "line": {"type": "string"},
         "mood": {"type": "string", "enum": ["calm", "happy", "angry", "scared", "sad", "sly", "spooky"]},
         "attitude": {"type": "string", "enum": ["friendly", "indifferent", "hostile"]},
         "kind": {"type": "string", "description": "For a new minor NPC: human, elf, dwarf, halfling, goblin, "
                  "gnome, orc, spirit or animal."}},
         "required": ["npc", "line"]}},
    {"name": "request_roll", "description": "Ask hero(s) to roll a skill check, ability check or saving throw "
     "against a DC. The players tap the dice; you get the results next turn. 'who' is a hero id, or 'each' for "
     "every hero. Optional on_fail applies harm automatically if the roll fails (e.g. a trap).",
     "input_schema": {"type": "object", "properties": {
         "who": {"type": "string"},
         "check": {"type": "string", "enum": ["skill", "ability", "save"]},
         "name": {"type": "string", "description": "Skill id (e.g. stealth, sleight-of-hand) or ability "
                  "(str, dex, con, int, wis, cha)."},
         "dc": {"type": "integer"},
         "advantage": {"type": "string", "enum": ["none", "advantage", "disadvantage"]},
         "reason": {"type": "string", "description": "What they're attempting, in a few words."},
         "on_fail": {"type": "object", "properties": {
             "damage": {"type": "string", "description": "Dice, e.g. 1d6"}, "type": {"type": "string"},
             "condition": {"type": "string"}, "half_on_success": {"type": "boolean"}}}},
         "required": ["who", "check", "name", "dc", "reason"]}},
    {"name": "offer_choices", "description": "Show 2 to 4 short choices the players can tap (they can still type "
     "anything). Usually the last thing in your turn. Tag a choice with the skill(s) it would test if the outcome "
     "is uncertain (e.g. sneaking past = stealth; reading the stranger = insight); the players see their bonus "
     "on the button. Leave skills empty for choices that need no roll.",
     "input_schema": {"type": "object", "properties": {
         "choices": {"type": "array", "items": {"type": "object", "properties": {
             "text": {"type": "string"},
             "skills": {"type": "array", "items": {"type": "string"},
                        "description": "0 to 2 skill ids (e.g. stealth, sleight-of-hand) or abilities (str, dex, "
                                       "con, int, wis, cha)."}},
             "required": ["text"]}},
         "prompt": {"type": "string"}},
         "required": ["choices"]}},
    {"name": "start_combat", "description": "Start a fight on the battle map. Prefer one of the campaign's "
     "encounter ids; otherwise list SRD monster ids and counts. The engine runs the battle; you'll get a summary.",
     "input_schema": {"type": "object", "properties": {
         "encounter": {"type": "string"},
         "monsters": {"type": "array", "items": {"type": "object", "properties": {
             "id": {"type": "string"}, "count": {"type": "integer"}}, "required": ["id", "count"]}},
         "terrain": {"type": "string", "enum": K.TERRAIN},
         "surprise": {"type": "string", "enum": ["none", "party", "foes"],
                      "description": "'party' if the heroes ambush the foes, 'foes' if the foes ambush the heroes."},
         "reason": {"type": "string"}},
         "required": ["reason"]}},
    {"name": "give_item", "description": "Give a hero an item by SRD item id (from the campaign's loot, or small "
     "mundane things).", "input_schema": {"type": "object", "properties": {
         "who": {"type": "string"}, "item": {"type": "string"}, "qty": {"type": "integer"},
         "loot": {"type": "string", "description": "Campaign loot id it comes from, if any."}},
         "required": ["who", "item"]}},
    {"name": "remove_item", "description": "Take an item away from a hero (used up, given away, traded, lost).",
     "input_schema": {"type": "object", "properties": {
         "who": {"type": "string"}, "item": {"type": "string"}, "qty": {"type": "integer"},
         "reason": {"type": "string"}}, "required": ["who", "item"]}},
    {"name": "give_gold", "description": "Give gold pieces to a hero, or to 'each' hero.",
     "input_schema": {"type": "object", "properties": {
         "who": {"type": "string"}, "amount": {"type": "integer"}, "loot": {"type": "string"},
         "reason": {"type": "string"}}, "required": ["who", "amount"]}},
    {"name": "take_gold", "description": "A hero pays or loses gold (bribes, shopping, fines).",
     "input_schema": {"type": "object", "properties": {
         "who": {"type": "string"}, "amount": {"type": "integer"}, "reason": {"type": "string"}},
         "required": ["who", "amount"]}},
    {"name": "award_xp", "description": "Award XP to every hero for clever play, good roleplay or a milestone. "
     "Small amounts (25 to 100 each).", "input_schema": {"type": "object", "properties": {
         "amount": {"type": "integer", "description": "XP for each hero"}, "reason": {"type": "string"}},
         "required": ["amount", "reason"]}},
    {"name": "apply_damage_or_condition", "description": "Harm or affect hero(s) outside battle (traps, falls, "
     "poison, magic), or, during a battle, a monster or hero as the result of an improvised action. Give dice, not "
     "numbers. Optional save lets the target roll to avoid it.",
     "input_schema": {"type": "object", "properties": {
         "who": {"type": "string", "description": "Hero id, 'each', or (in battle) a monster's id."},
         "damage": {"type": "string"}, "type": {"type": "string"},
         "condition": {"type": "string"}, "remove_condition": {"type": "string"},
         "save": {"type": "object", "properties": {
             "ability": {"type": "string"}, "dc": {"type": "integer"}, "half": {"type": "boolean"}}},
         "reason": {"type": "string"}}, "required": ["who", "reason"]}},
    {"name": "heal", "description": "An NPC, potion or magic heals hero(s). Dice, or 'full' after real rest care.",
     "input_schema": {"type": "object", "properties": {
         "who": {"type": "string"}, "dice": {"type": "string"}, "reason": {"type": "string"}},
         "required": ["who", "dice"]}},
    {"name": "rest", "description": "The heroes take a Short Rest (an hour) or a Long Rest (a night's sleep) in a "
     "safe place. The engine restores HP, spells and features.", "input_schema": {"type": "object", "properties": {
         "kind": {"type": "string", "enum": ["short", "long"]}, "reason": {"type": "string"}}, "required": ["kind"]}},
    {"name": "move_to_location", "description": "The heroes travel to another map location (must be linked by a "
     "path from where they are).", "input_schema": {"type": "object", "properties": {
         "location": {"type": "string"}, "text": {"type": "string"}}, "required": ["location"]}},
    {"name": "remember", "description": "Update the campaign memory: a running summary of the story so far "
     "(under 120 words), quest flags and NPC attitudes.", "input_schema": {"type": "object", "properties": {
         "summary": {"type": "string"},
         "flags": {"type": "object", "additionalProperties": {"type": "boolean"}},
         "npc_attitudes": {"type": "object", "additionalProperties": {"type": "string"}}}}},
    {"name": "end_scene", "description": "Close the current scene and move to the next one from the campaign.",
     "input_schema": {"type": "object", "properties": {
         "next_scene": {"type": "string"}, "summary": {"type": "string"}}, "required": ["next_scene"]}},
    {"name": "end_session", "description": "End this session at its natural end. Give a cliffhanger line and a "
     "recap: the story of this session told to the players like a storyteller, 4 to 8 sentences, naming the heroes "
     "and their best moments (what they did, who they met, what they found, how fights went).",
     "input_schema": {"type": "object", "properties": {
         "cliffhanger": {"type": "string"}, "recap": {"type": "string"}, "summary": {"type": "string"}},
         "required": ["cliffhanger", "recap"]}},
    {"name": "thread", "description": "OPEN CAMPAIGNS ONLY. The story threads (loose ends) on the players' quest "
     "card. reveal: the heroes hear of a thread (a rumour, a person, a sign). pursue: they take it up. develop: "
     "something changes in it because of what they did (note, one line players read). advance: it gets worse or "
     "moves on (note). resolve / fail: it's over (note how). new: spin a new thread from what the players are chasing "
     "(title, hook the players read, truth only you know, clock = 2 to 4 lines of how it grows if left alone).",
     "input_schema": {"type": "object", "properties": {
         "action": {"type": "string", "enum": ["reveal", "pursue", "develop", "advance", "resolve", "fail", "new"]},
         "id": {"type": "string"}, "note": {"type": "string"}, "title": {"type": "string"},
         "hook": {"type": "string"}, "truth": {"type": "string"},
         "clock": {"type": "array", "items": {"type": "string"}}}, "required": ["action"]}},
    {"name": "set_chapter", "description": "OPEN CAMPAIGNS ONLY. Name this chapter after what the heroes are "
     "chasing (title, 2-5 words) and its goal (one line). Call it early in each chapter, and again if the party "
     "changes course.", "input_schema": {"type": "object", "properties": {
         "title": {"type": "string"}, "goal": {"type": "string"}}, "required": ["title", "goal"]}},
    {"name": "quest", "description": "Side quests on the players' quest card (the session's main quest and its steps "
     "are tracked for you from scenes and flags). add: a new side quest someone gives the heroes or they take on "
     "(title, giver, 1 to 4 short steps). step: tick a step (its text; a new step text adds and ticks it). done or "
     "fail: finish it (id or title). Keep them small and fun; reward a finished one with award_xp or loot.",
     "input_schema": {"type": "object", "properties": {
         "action": {"type": "string", "enum": ["add", "step", "done", "fail"]}, "id": {"type": "string"},
         "title": {"type": "string"}, "giver": {"type": "string"},
         "steps": {"type": "array", "items": {"type": "string"}}, "step": {"type": "string"}},
         "required": ["action"]}},
    {"name": "end_campaign", "description": "The campaign is over: pick the ending that fits and give an epilogue.",
     "input_schema": {"type": "object", "properties": {
         "ending": {"type": "string"}, "epilogue": {"type": "string"}}, "required": ["ending", "epilogue"]}},
    {"name": "end_combat", "description": "Only during a battle: end it because of an improvised action "
     "(foes surrender, flee, or the objective is done) or because the heroes escape.",
     "input_schema": {"type": "object", "properties": {
         "outcome": {"type": "string", "enum": ["won", "peace", "fled"]}, "reason": {"type": "string"}},
         "required": ["outcome", "reason"]}},
]
STORY_ONLY = {"start_combat", "rest", "move_to_location", "end_scene", "end_session", "end_campaign", "offer_choices"}
COMBAT_ONLY = {"end_combat"}


OPEN_ONLY = {"thread", "set_chapter"}


def tools_for(kind, camp=None):
    if not (camp and CP.is_open(camp)):
        return [t for t in _tools_for(kind) if t["name"] not in OPEN_ONLY]
    return [t for t in _tools_for(kind) if t["name"] != "end_scene"]


def _tools_for(kind):
    if kind == "combat":
        return [t for t in TOOL_DEFS if t["name"] not in STORY_ONLY]
    if kind == "epitaph":
        return []
    return [t for t in TOOL_DEFS if t["name"] not in COMBAT_ONLY]


def clean(s, n=MAX_TEXT):
    s = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", str(s or "")).strip()
    s = re.sub(r"<[^>]{0,40}>", "", s)
    return s[:n]


def find_heroes(t, who, allow_each=True):
    """Hero ids from a reference: an id, a name (or first name), 'each', 'party' or 'all'."""
    w = str(who or "").strip().lower()
    party = [t["chars"][k] for k in t["party"] if not t["chars"][k].get("dead")]
    if allow_each and w in ("each", "party", "all", "everyone", "every hero"):
        return party
    for c in party:
        if w in (c["id"].lower(), c["name"].lower(), c["name"].split()[0].lower()):
            return [c]
    for c in party:
        if w and (c["name"].lower().startswith(w) or w in c["name"].lower()):
            return [c]
    return []


def find_unit(t, who):
    C = t.get("combat")
    if not C:
        return None
    w = str(who or "").strip().lower()
    for u in C["units"].values():
        if w in (u["id"].lower(), u["name"].lower()) and K.alive(t, u):
            return u
    for u in C["units"].values():
        if w and w in u["name"].lower() and K.alive(t, u):
            return u
    return None


def dmg_cap(t, heroes):
    lv = max([c["level"] for c in heroes] or [1])
    return 3 + 4 * lv


def execute(t, name, a, ctx):
    """Run one DM command. ctx: {'camp', 'ev' (list), 'kind', 'rng', 'tb' (the tables module)}."""
    fn = HANDLERS.get(name)
    if not fn:
        return False, "Unknown tool %s." % name, False
    if not isinstance(a, dict):
        return False, "Bad input.", False
    if ctx["kind"] == "combat" and name in STORY_ONLY:
        return False, "%s isn't available during a battle." % name, False
    if ctx["kind"] != "combat" and name in COMBAT_ONLY:
        return False, "There's no battle to end.", False
    try:
        return fn(t, a, ctx)
    except (KeyError, ValueError, TypeError, IndexError) as e:
        return False, "Bad input for %s (%s)." % (name, e.__class__.__name__), False


# ------------------------------------------------------------------------------------------------ handlers
def h_narrate(t, a, ctx):
    text = clean(a.get("text"))
    if not text:
        return False, "Empty narration.", False
    style = a.get("style") if a.get("style") in ("story", "recap", "aside") else "story"
    ctx["ev"].append({"t": "narrate", "text": text, "style": style})
    if style == "recap":
        t["recap"] = text
    return True, "shown", False


def h_scene(t, a, ctx):
    camp = ctx["camp"]
    loc = camp["locations"].get(t["loc"], {})
    art = dict(loc.get("art") or {"scene": loc.get("kind", "road")})
    for k in ("time", "weather"):
        if a.get(k) in ({"time": ("dawn", "day", "dusk", "night"),
                         "weather": ("clear", "mist", "rain", "storm", "snow")}[k]):
            art[k] = a[k]
    if a.get("scene") in CP.SCENES:
        art["scene"] = a["scene"]
    t["art"] = art
    title = clean(a.get("title"), 60) or loc.get("name", "")
    t["scene_title"] = title
    ctx["ev"].append({"t": "scene", "title": title, "text": clean(a.get("text")), "art": art, "loc": t["loc"],
                      "loc_name": loc.get("name", "")})
    return True, "scene set", False


def h_npc(t, a, ctx):
    camp = ctx["camp"]
    nid = str(a.get("npc", "")).strip()
    line = clean(a.get("line"), 600)
    if not line:
        return False, "Empty line.", False
    npc = camp["npcs"].get(nid)
    if not npc:
        low = nid.lower()
        hit = next((k for k, v in camp["npcs"].items() if v["name"].lower() == low or low in v["name"].lower()), None)
        if hit:
            nid, npc = hit, camp["npcs"][hit]
    if npc:
        if a.get("attitude") in ("friendly", "indifferent", "hostile"):
            t["npc"][nid] = a["attitude"]
        att = t["npc"].get(nid, npc["attitude"])
        info = {"id": nid, "name": npc["name"], "portrait": npc.get("portrait", {}), "attitude": att}
    else:
        name = clean(nid, 40) or "Stranger"
        kind = a.get("kind") if a.get("kind") in ("human", "elf", "dwarf", "halfling", "goblin", "gnome", "orc",
                                                  "spirit", "animal") else "human"
        seed = sum(ord(ch) * (i + 1) for i, ch in enumerate(name))
        info = {"id": "x-" + re.sub(r"[^a-z0-9]+", "-", name.lower())[:30], "name": name, "attitude":
                a.get("attitude") if a.get("attitude") in ("friendly", "indifferent", "hostile") else "indifferent",
                "portrait": {"kind": kind, "seed": seed, "skin": seed % 8, "hair": (seed // 8) % 10,
                             "style": (seed // 80) % 6, "beard": (seed // 3) % 4, "cloth": (seed // 7) % 12,
                             "age": ["young", "middle", "old"][seed % 3], "hat": ["none", "hood", "cap"][seed % 3]}}
    t.setdefault("met", {})[info["id"]] = {"name": info["name"], "portrait": info["portrait"],
                                          "attitude": info["attitude"]}
    mood = a.get("mood") if a.get("mood") in ("calm", "happy", "angry", "scared", "sad", "sly", "spooky") else "calm"
    ctx["ev"].append({"t": "npc", "npc": info["id"], "name": info["name"], "portrait": info["portrait"],
                      "line": line, "mood": mood, "attitude": info["attitude"]})
    return True, "spoken", False


def _effects(t, a, heroes, ctx):
    """Validate an on_fail block / damage+condition request. Returns a cleaned dict or raises ValueError."""
    out = {}
    if a.get("damage"):
        d = str(a["damage"]).replace(" ", "")
        if not dice.valid(d) or "d" not in d:
            raise ValueError("damage must be dice like 1d6")
        cap = dmg_cap(t, heroes)
        if dice.avg(d) > cap:
            return {"error": "That's too much damage for heroes of this level (keep it to about %d on average)." % cap}
        out["damage"] = d
        typ = str(a.get("type") or "bludgeoning").lower()
        out["type"] = typ if typ in R.DAMAGE_TYPES else "bludgeoning"
    if a.get("condition"):
        cd = str(a["condition"]).lower()
        if cd not in R.CONDITIONS or cd in ("petrified", "unconscious"):
            return {"error": "Condition must be one of: " + ", ".join(x for x in R.CONDITIONS if x not in
                                                                    ("petrified", "unconscious"))}
        out["condition"] = cd
    if a.get("half_on_success") or a.get("half"):
        out["half"] = True
    return out


def h_roll(t, a, ctx):
    heroes = find_heroes(t, a.get("who"))
    if not heroes:
        return False, "No hero called '%s'. Use a hero id or 'each'." % a.get("who"), False
    kind = a.get("check")
    key = str(a.get("name", "")).lower().replace(" ", "-")
    key = {"strength": "str", "dexterity": "dex", "constitution": "con", "intelligence": "int", "wisdom": "wis",
           "charisma": "cha"}.get(key, key)
    if kind == "skill" and key not in R.SKILLS:
        if key in R.ABIL:
            kind = "ability"
        else:
            return False, "Unknown skill '%s'. Skills: %s" % (key, ", ".join(R.SKILLS)), False
    if kind in ("ability", "save") and key not in R.ABIL:
        return False, "Ability must be str, dex, con, int, wis or cha.", False
    dc = int(a.get("dc", 0))
    if not 5 <= dc <= 30:
        return False, "DC must be 5 to 30.", False
    adv = {"advantage": 1, "disadvantage": -1}.get(a.get("advantage"), 0)
    fx = {}
    if a.get("on_fail"):
        fx = _effects(t, a["on_fail"], heroes, ctx)
        if fx.get("error"):
            return False, fx["error"], False
    reason = clean(a.get("reason"), 120) or "a check"
    batch = ctx["tb"].new_batch(t)
    for c in heroes:
        if c["hp"] <= 0:
            continue
        ctx["tb"].add_pending_roll(t, {"cid": c["id"], "kind": kind, "key": key, "dc": dc, "adv": adv,
                                       "reason": reason, "on_fail": fx, "batch": batch}, ctx["ev"])
    return True, "Waiting for %s to roll. You'll get the results next turn; end your turn now." % \
        ", ".join(c["name"] for c in heroes), True


ABIL_WORDS = {"strength": "str", "dexterity": "dex", "constitution": "con", "intelligence": "int", "wisdom": "wis",
              "charisma": "cha"}


def skill_key(x):
    """A skill or ability id from whatever the DM wrote ('Sleight of Hand', 'DEX', 'wisdom'), or None."""
    k = str(x or "").strip().lower().replace("_", "-").replace(" ", "-")
    k = ABIL_WORDS.get(k, k)
    return k if k in R.SKILLS or k in R.ABIL else None


def h_choices(t, a, ctx):
    ch, tags = [], []
    for x in (a.get("choices") or []):
        text, sk = (x.get("text"), x.get("skills") or []) if isinstance(x, dict) else (x, [])
        text = clean(text, 90)
        if not text:
            continue
        keys = []
        for k in (sk if isinstance(sk, list) else [sk]):
            k = skill_key(k)
            if k and k not in keys:
                keys.append(k)
        ch.append(text)
        tags.append(keys[:2])
    ch, tags = ch[:5], tags[:5]
    if len(ch) < 2:
        return False, "Give at least 2 choices.", False
    prompt = clean(a.get("prompt"), 140)
    t["pending"]["choices"] = {"list": ch, "skills": tags, "prompt": prompt}
    ctx["ev"].append({"t": "choices", "list": ch, "skills": tags, "prompt": prompt})
    return True, "Choices shown. End your turn now.", True


def scale_for_level(t, camp, foes, party, level=None):
    """Encounters are written for the session's level. A stronger party meets tougher, more numerous foes; a weaker
    one meets fewer and softer ones. Sets t['_hp_mult'] for combat.start to use."""
    try:
        want = int(level or camp["sessions"][t["session"] - 1].get("level", 1))
    except (IndexError, KeyError, TypeError, ValueError):
        want = 1
    if not party or not foes:
        return foes
    avg = sum(c["level"] for c in party) / len(party)
    gap = int(round(avg - want))
    foes = [list(f) for f in foes]
    main = max(range(len(foes)), key=lambda i: foes[i][1])
    if gap >= 1:
        t["_hp_mult"] = 1 + .25 * gap
        foes[main][1] += min(2, gap)
    elif gap <= -1:
        t["_hp_mult"] = max(.7, 1 + .2 * gap)
        if sum(n for _, n in foes) > 1 and foes[main][1] > 1:
            foes[main][1] -= 1
    return [tuple(f) for f in foes]


def h_combat(t, a, ctx):
    camp = ctx["camp"]
    if t.get("combat"):
        return False, "A battle is already going.", False
    party = [t["chars"][k] for k in t["party"] if not t["chars"][k].get("dead")]
    size = len(party)
    enc = a.get("encounter")
    objective, surrender, terrain = None, {}, a.get("terrain")
    if enc:
        if enc not in camp.get("encounters", {}):
            return False, "Unknown encounter '%s'. Encounters: %s" % (enc, ", ".join(camp.get("encounters", {}))), False
        if enc in t.get("fought", []):
            return False, "The heroes already dealt with '%s'." % enc, False
        foes = CP.encounter_monsters(camp, enc, size)
        foes = scale_for_level(t, camp, foes, party, camp["encounters"][enc].get("level"))
        E_ = camp["encounters"][enc]
        objective = E_.get("objective")
        surrender = CP.encounter_surrender(camp, enc)
        terrain = terrain or E_.get("terrain")
    else:
        foes = []
        for m in (a.get("monsters") or [])[:6]:
            mid = str(m.get("id", "")).lower()
            n = max(1, min(8, int(m.get("count", 1))))
            if mid not in R.MONSTERS:
                return False, "'%s' isn't an SRD monster id. Use ids from the list." % mid, False
            foes.append((mid, n))
        if not foes:
            return False, "Give an encounter id or a monsters list.", False
        lv = round(sum(c["level"] for c in party) / max(1, size))
        budget = sum(MODERATE.get(min(c["level"], 5), 225) for c in party) * 1.2
        xp = sum(R.MONSTERS[m]["xp"] * n for m, n in foes)
        crs = [eval_cr(R.MONSTERS[m]["cr"]) for m, _ in foes]
        if xp > budget or max(crs) > max(1, lv + 1) or sum(n for _, n in foes) > 8:
            return False, ("That fight is too deadly for this party (budget about %d XP of monsters, CR up to %d). "
                           "Use fewer or weaker monsters, or a campaign encounter." % (budget, max(1, lv + 1))), False
    if terrain not in K.TERRAIN:
        terrain = {"village": "village", "ford": "river", "forest": "forest", "hollow": "forest", "camp": "camp",
                   "tower": "ruin", "marsh": "marsh", "chapel": "chapel"}.get(
            camp["locations"].get(t["loc"], {}).get("kind"), "open")
    sur = a.get("surprise") if a.get("surprise") in ("party", "foes") else None
    reason = clean(a.get("reason"), 200) or "A fight breaks out!"
    t["pending"]["choices"] = None
    ctx["tb"].begin_combat(t, foes, terrain, sur, enc, reason, objective, surrender, ctx["ev"])
    return True, "The battle begins. End your turn; you'll get a summary when it's over.", True


def eval_cr(cr):
    if "/" in str(cr):
        a, b = str(cr).split("/")
        return int(a) / int(b)
    return float(cr)


def loot_allows(t, camp, item, qty, loot_id):
    """Is this item in the campaign's loot (and not all given out yet)? Returns (ok, loot id)."""
    given = t.setdefault("loot_given", {})
    ids = [loot_id] if loot_id in camp.get("loot", {}) else list(camp.get("loot", {}))
    for lid in ids:
        for it_id, n in camp["loot"][lid].get("items", []):
            if it_id == item:
                key = lid + ":" + item
                have = given.get(key, 0)
                cap = n * max(1, len(t["party"])) if lid in ("festival-prizes",) else n
                if have + qty <= cap:
                    return True, key
    return False, None


def h_give_item(t, a, ctx):
    camp = ctx["camp"]
    heroes = find_heroes(t, a.get("who"), allow_each=False)
    if not heroes:
        return False, "Give items to one hero at a time (use their id).", False
    c = heroes[0]
    item = str(a.get("item", "")).lower().strip()
    if item not in R.ITEMS:
        close = [k for k in R.ITEMS if item and (item in k or k in item)][:6]
        return False, "'%s' isn't an item id.%s" % (item, (" Did you mean: " + ", ".join(close)) if close else ""), False
    qty = max(1, min(20, int(a.get("qty") or 1)))
    d = R.ITEMS[item]
    ok, key = loot_allows(t, camp, item, qty, a.get("loot"))
    if not ok:
        mundane = d.get("kind") in ("gear", "weapon", "armor", "ammo") and not d.get("magic") and \
            d.get("cost", 0) * (1 if d.get("kind") != "ammo" else 0.05) <= 25 and item not in ("potion-of-healing",)
        if not mundane or qty > 20 or (d.get("kind") not in ("ammo",) and qty > 5):
            return False, ("%s isn't in the campaign's loot (or has already been handed out). You can give small "
                           "mundane things worth up to 25 gp." % d["name"]), False
    else:
        t["loot_given"][key] = t["loot_given"].get(key, 0) + qty
    E.give_item(c, item, qty)
    ctx["tb"].char_dirty(t, c)
    ctx["ev"].append({"t": "item", "cid": c["id"], "who": c["name"], "item": item, "name": d["name"], "qty": qty})
    return True, "%s gets %s%s." % (c["name"], ("%d x " % qty) if qty > 1 else "", d["name"]), False


def h_remove_item(t, a, ctx):
    heroes = find_heroes(t, a.get("who"), allow_each=False)
    if not heroes:
        return False, "Which hero?", False
    c = heroes[0]
    item = str(a.get("item", "")).lower().strip()
    qty = max(1, int(a.get("qty") or 1))
    if E.item_count(c, item) < 1:
        have = ", ".join(R.item_name(i["id"]) + " (" + i["id"] + ")" for i in c["inv"][:25])
        return False, "%s doesn't have '%s'. They carry: %s" % (c["name"], item, have), False
    n = E.remove_item(c, item, qty)
    ctx["tb"].char_dirty(t, c)
    ctx["ev"].append({"t": "item_lost", "cid": c["id"], "who": c["name"], "item": item, "name": R.item_name(item),
                      "qty": n, "reason": clean(a.get("reason"), 100)})
    return True, "%s no longer has %s." % (c["name"], R.item_name(item)), False


def h_give_gold(t, a, ctx):
    camp = ctx["camp"]
    heroes = find_heroes(t, a.get("who"))
    if not heroes:
        return False, "Which hero? (id or 'each')", False
    amt = int(a.get("amount", 0))
    if amt <= 0:
        return False, "Amount must be positive.", False
    cap = (camp.get("limits") or {}).get("gold_per_scene", 80)
    msgs = []
    for c in heroes:
        got = t.setdefault("gold_scene", {}).get(c["id"], 0)
        give = max(0, min(amt, cap - got))
        if give <= 0:
            msgs.append("%s has had enough gold for this scene" % c["name"])
            continue
        t["gold_scene"][c["id"]] = got + give
        E.add_gold(c, give)
        ctx["tb"].char_dirty(t, c)
        ctx["ev"].append({"t": "gold", "cid": c["id"], "who": c["name"], "amount": give,
                          "reason": clean(a.get("reason"), 100)})
        msgs.append("%s +%d gp%s" % (c["name"], give, " (reduced)" if give < amt else ""))
    return True, "; ".join(msgs), False


def h_take_gold(t, a, ctx):
    heroes = find_heroes(t, a.get("who"), allow_each=False)
    if not heroes:
        return False, "Which hero?", False
    c = heroes[0]
    amt = int(a.get("amount", 0))
    if amt <= 0:
        return False, "Amount must be positive.", False
    if c["gold"] < amt:
        return False, "%s only has %s gp." % (c["name"], c["gold"]), False
    E.add_gold(c, -amt)
    ctx["tb"].char_dirty(t, c)
    ctx["ev"].append({"t": "gold", "cid": c["id"], "who": c["name"], "amount": -amt,
                      "reason": clean(a.get("reason"), 100)})
    return True, "%s pays %d gp (%s gp left)." % (c["name"], amt, c["gold"]), False


def h_xp(t, a, ctx):
    camp = ctx["camp"]
    amt = int(a.get("amount", 0))
    cap = (camp.get("limits") or {}).get("xp_per_award", 100)
    if amt <= 0:
        return False, "Amount must be positive.", False
    amt = min(amt, cap)
    out = []
    for c in [t["chars"][k] for k in t["party"] if not t["chars"][k].get("dead")]:
        sess = t.setdefault("xp_dm", {}).get(c["id"], 0)
        give = max(0, min(amt, 300 - sess))
        if not give:
            continue
        t["xp_dm"][c["id"]] = sess + give
        up = E.add_xp(c, give)
        ctx["tb"].char_dirty(t, c)
        ctx["ev"].append({"t": "xp", "cid": c["id"], "who": c["name"], "amount": give,
                          "reason": clean(a.get("reason"), 100), "levelup": bool(up)})
        out.append("%s +%d" % (c["name"], give))
    if not out:
        return False, "The heroes have had all the bonus XP this session allows.", False
    return True, "XP: " + ", ".join(out), False


def h_harm(t, a, ctx):
    unit = find_unit(t, a.get("who")) if ctx["kind"] == "combat" else None
    if unit and not unit.get("pc"):
        return harm_monster(t, unit, a, ctx)
    heroes = find_heroes(t, a.get("who"))
    if not heroes:
        return False, "No hero '%s'." % a.get("who"), False
    if a.get("remove_condition"):
        cd = str(a["remove_condition"]).lower()
        for c in heroes:
            if E.remove_condition(c, cd):
                ctx["ev"].append({"t": "cond", "cid": c["id"], "who": c["name"], "cond": cd, "on": False})
                ctx["tb"].char_dirty(t, c)
        if not a.get("damage") and not a.get("condition"):
            return True, "Removed %s." % cd, False
    fx = _effects(t, a, heroes, ctx)
    if fx.get("error"):
        return False, fx["error"], False
    if not fx:
        return False, "Give damage dice and/or a condition.", False
    sv = a.get("save")
    if sv:
        ab = str(sv.get("ability", "")).lower()[:3]
        dc = int(sv.get("dc", 0))
        if ab not in R.ABIL or not 5 <= dc <= 25:
            return False, "save needs an ability (str..cha) and a DC of 5-25.", False
        if sv.get("half"):
            fx["half"] = True
        batch = ctx["tb"].new_batch(t)
        for c in heroes:
            ctx["tb"].add_pending_roll(t, {"cid": c["id"], "kind": "save", "key": ab, "dc": dc, "adv": 0,
                                           "reason": clean(a.get("reason"), 120) or "avoid harm", "on_fail": fx,
                                           "batch": batch}, ctx["ev"])
        return True, "Waiting for the saving throw%s. End your turn." % ("s" if len(heroes) > 1 else ""), True
    out = []
    for c in heroes:
        out.append(ctx["tb"].apply_fx(t, c, fx, clean(a.get("reason"), 100), ctx["ev"], ctx["rng"]))
    return True, "; ".join(out), False


def harm_monster(t, u, a, ctx):
    party = [t["chars"][k] for k in t["party"]]
    fx = _effects(t, a, party, ctx)
    if fx.get("error"):
        return False, fx["error"], False
    rng = ctx["rng"]
    if fx.get("damage"):
        r = dice.roll(fx["damage"], rng)
        ctx["ev"].append({"t": "c_roll", "u": u["id"], "label": clean(a.get("reason"), 60) or "Improvised", "roll": r})
        K.hit_target(t, None, u, [(r["total"], fx["type"])], False, ctx["ev"], "improvised", rng=rng)
    if fx.get("condition"):
        K.add_cond(t, u, fx["condition"], "improvised", ctx["ev"])
    return True, "Done. %s is %s." % (u["name"], K.status(u)), False


def h_heal(t, a, ctx):
    heroes = find_heroes(t, a.get("who"))
    if not heroes:
        return False, "No hero '%s'." % a.get("who"), False
    dz = str(a.get("dice", "")).replace(" ", "").lower()
    out = []
    for c in heroes:
        if dz == "full":
            if t.get("combat"):
                return False, "Not during a battle.", False
            amt = R.derive(c)["hp_max"]
            got = E.heal(c, amt)
            roll = None
        else:
            if not dice.valid(dz) or dice.avg(dz) > 20:
                return False, "Heal with dice up to about 4d8, or 'full'.", False
            roll = dice.roll(dz, ctx["rng"])
            got = E.heal(c, roll["total"])
        ctx["tb"].char_dirty(t, c)
        ctx["ev"].append({"t": "heal", "cid": c["id"], "who": c["name"], "amount": got, "roll": roll,
                          "hp": c["hp"], "max": R.derive(c)["hp_max"], "reason": clean(a.get("reason"), 100)})
        out.append("%s +%d HP" % (c["name"], got))
    return True, "; ".join(out), False


def h_rest(t, a, ctx):
    kind = a.get("kind")
    if kind not in ("short", "long"):
        return False, "kind must be short or long.", False
    if kind == "long" and t.get("turns", 0) - t.get("last_long", -99) < 4:
        return False, "They rested very recently. Let the story move on first.", False
    out = ctx["tb"].do_rest(t, kind, ctx["ev"], ctx["rng"])
    if kind == "long":
        t["last_long"] = t.get("turns", 0)
    return True, out, False


def h_move(t, a, ctx):
    camp = ctx["camp"]
    to = str(a.get("location", "")).strip().lower()
    locs = {l["id"]: l for l in camp["map"]["locations"]}
    if to not in locs:
        hit = next((k for k, v in locs.items() if v["name"].lower() == to or to in v["name"].lower()), None)
        if not hit:
            return False, "Unknown location. Locations: %s" % ", ".join(locs), False
        to = hit
    if to == t["loc"]:
        return True, "Already there.", False
    # a path through known places
    seen = set(t["visited"]) | {to}
    frontier, prev = [t["loc"]], {t["loc"]: None}
    while frontier:
        nxt = []
        for x in frontier:
            for y in camp["_adj"].get(x, ()):
                if y not in prev and (y in seen):
                    prev[y] = x
                    nxt.append(y)
        frontier = nxt
    if to not in prev:
        near = ", ".join(sorted(camp["_adj"].get(t["loc"], ())))
        return False, "No known path to %s from here. Paths from here go to: %s" % (to, near), False
    path = [to]
    while prev[path[-1]]:
        path.append(prev[path[-1]])
    path.reverse()
    t["loc"] = to
    for p in path:
        if p not in t["visited"]:
            t["visited"].append(p)
    loc = camp["locations"].get(to, {})
    t["art"] = dict(loc.get("art") or {"scene": locs[to]["kind"]})
    ctx["ev"].append({"t": "travel", "path": path, "loc": to, "name": locs[to]["name"], "text": clean(a.get("text"), 300),
                      "art": t["art"]})
    return True, "Travelled to %s." % locs[to]["name"], False


def h_remember(t, a, ctx):
    camp = ctx["camp"]
    out = []
    if a.get("summary"):
        t["memory"] = clean(a["summary"], 1500)
        out.append("summary saved")
    for f, v in (a.get("flags") or {}).items():
        f = str(f)[:40]
        if f in camp.get("flags", {}) or (f.startswith("x-") and len(t["flags"]) < 60):
            if v and not t["flags"].get(f):
                Q.flag_set(t, camp, f, ctx["ev"])
            t["flags"][f] = bool(v)
            out.append("flag %s=%s" % (f, bool(v)))
    for n, v in (a.get("npc_attitudes") or {}).items():
        if n in camp["npcs"] and v in ("friendly", "indifferent", "hostile"):
            t["npc"][n] = v
            out.append("%s is %s" % (n, v))
    ctx["ev"].append({"t": "memory"})
    return True, ", ".join(out) or "nothing changed", False


def h_end_scene(t, a, ctx):
    camp = ctx["camp"]
    nxt = str(a.get("next_scene", ""))
    sc = CP.scene(camp, nxt)
    if not sc:
        cur = CP.scene(camp, t["scene"]) or {}
        return False, "Unknown scene. Next scenes from here: %s" % ", ".join(cur.get("next", [])), False
    if sc["session"] != t["session"]:
        return False, "That scene belongs to session %d. Finish this session with end_session first." % sc["session"], \
            False
    if a.get("summary"):
        t["memory"] = clean((t.get("memory", "") + " " + clean(a["summary"], 400)).strip(), 1500)
    Q.scene_done(t, camp, t["scene"], ctx["ev"])
    t["scene"] = nxt
    t["gold_scene"] = {}
    for c in t["chars"].values():
        E.clear_conditions(c, {"scene"})
    ctx["ev"].append({"t": "scene_change", "scene": nxt, "title": sc["title"]})
    msg = "Now in scene %s (%s)." % (nxt, sc["title"])
    if sc["where"] != t["loc"]:
        msg += " That scene is at %s: use move_to_location." % sc["where"]
    return True, msg, False


def h_end_session(t, a, ctx):
    camp = ctx["camp"]
    if t["session"] >= camp["sessions_n"]:
        return False, "This is the last session: use end_campaign with an ending.", False
    Q.scene_done(t, camp, t["scene"], ctx["ev"])
    ctx["tb"].finish_session(t, clean(a.get("cliffhanger"), 400), clean(a.get("summary"), 800), ctx["ev"],
                             clean(a.get("recap"), 1600))
    return True, "Session over.", True


def h_end_campaign(t, a, ctx):
    camp = ctx["camp"]
    ids = {e["id"]: e for e in camp["endings"]}
    end = a.get("ending")
    if end not in ids:
        return False, "Ending must be one of: %s" % ", ".join(ids), False
    need = camp.get("min_sessions", camp["sessions_n"]) if CP.is_open(camp) else camp["sessions_n"]
    if t["session"] < need:
        return False, "Not yet: this is session %d; the story can end from session %d." % (t["session"], need), False
    ctx["tb"].finish_campaign(t, end, ids[end]["title"], clean(a.get("epilogue"), 1500), ctx["ev"])
    return True, "The campaign is over.", True


def h_end_combat(t, a, ctx):
    C = t.get("combat")
    if not C or C["phase"] == "over":
        return False, "No battle.", False
    out = a.get("outcome")
    if out not in ("won", "peace", "fled"):
        return False, "outcome must be won, peace or fled.", False
    K.finish(t, out, ctx["ev"], note=clean(a.get("reason"), 200))
    return True, "The battle is over (%s)." % out, True


HANDLERS = {"narrate": h_narrate, "describe_scene": h_scene, "voice_npc": h_npc, "request_roll": h_roll,
            "offer_choices": h_choices, "start_combat": h_combat, "give_item": h_give_item,
            "remove_item": h_remove_item, "give_gold": h_give_gold, "take_gold": h_take_gold, "award_xp": h_xp,
            "apply_damage_or_condition": h_harm, "heal": h_heal, "rest": h_rest, "move_to_location": h_move,
            "remember": h_remember, "end_scene": h_end_scene, "end_session": h_end_session,
            "end_campaign": h_end_campaign, "end_combat": h_end_combat, "quest": lambda t, a, ctx: Q.tool(t, a, ctx),
            "thread": lambda t, a, ctx: Q.thread_tool(t, a, ctx) if CP.is_open(ctx["camp"]) else
            (False, "This campaign has a fixed story: use quest for side quests.", False),
            "set_chapter": lambda t, a, ctx: Q.chapter_tool(t, a, ctx) if CP.is_open(ctx["camp"]) else
            (False, "Only for open campaigns.", False)}
