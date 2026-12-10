"""Hall of Heroes, the Graveyard, and KevArcade high-score boards for the d20 section (game id 'd20').

Boards
  renown     a player's best hero: XP + 250 per campaign completed + 10 per foe felled + gold
  campaigns  campaigns a player has completed, all heroes together
  hardcore   a player's best hardcore hero: level x 1000 + XP (fallen heroes count too, for bragging rights)
"""
from . import rules as R, store


def renown(c):
    st = c.get("stats", {})
    return int(c.get("xp", 0) + 250 * len(st.get("campaigns", [])) + 10 * st.get("kills", 0) + int(c.get("gold", 0)))


def scores_for_char(c, CFG):
    sub = CFG.get("submit_score")
    if not sub or not c.get("owner"):
        return
    name = store.get_name(c["owner"]) or c["name"]
    meta = {"hero": c["name"], "level": c["level"], "cls": c["cls"], "species": c["species"]}
    try:
        sub("d20", "renown", c["owner"], name, renown(c), meta)
        if c.get("hardcore"):
            sub("d20", "hardcore", c["owner"], name, c["level"] * 1000 + c["xp"],
                dict(meta, fallen=c.get("status") == "dead"))
    except Exception:
        pass


def scores_for_player(uid, name, CFG):
    sub = CFG.get("submit_score")
    if not sub:
        return
    n = sum(len(c.get("stats", {}).get("campaigns", [])) for c in store.chars_of(uid, ("active", "retired", "dead")))
    if n:
        try:
            sub("d20", "campaigns", uid, name or store.get_name(uid) or "Adventurer", n, {})
        except Exception:
            pass


def card(c, player):
    st = c.get("stats", {})
    return {"id": c["id"], "name": c["name"], "player": player, "species": R.SPECIES[c["species"]]["name"],
            "cls": R.CLASSES[c["cls"]]["name"], "cls_id": c["cls"], "level": c["level"], "xp": c["xp"],
            "gold": c.get("gold", 0), "campaigns": [x["title"] for x in st.get("campaigns", [])],
            "kills": st.get("kills", 0), "nat20": st.get("nat20", 0), "nat1": st.get("nat1", 0),
            "sessions": st.get("sessions", 0), "hardcore": bool(c.get("hardcore")), "renown": renown(c),
            "look": c.get("look"), "species_id": c["species"], "status": c.get("status", "active"),
            "hp": c.get("hp"), "ac": R.derive(c)["ac"], "abil": R.abilities(c)}


def hall():
    heroes = [card(c, p) for c, p in store.all_heroes(300)]
    heroes.sort(key=lambda h: -h["renown"])
    return {"heroes": heroes[:150]}


def graveyard():
    out = []
    for c, ep, camp, died, hard, player in store.graves(100):
        x = card(c, player)
        x.update(epitaph=ep or "", campaign=camp, died=died, cause=c.get("dead_why", ""))
        out.append(x)
    return {"graves": out}
