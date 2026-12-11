"""Grid combat. The engine runs every roll: players tap to roll their own initiative, attacks, saves and death saves
(the roll is made here when they tap), and the monsters' rolls are made here and shown on screen.

A combat lives in table['combat']. Units are party characters ('p-<char id>') and monsters ('m1', 'm2', ...).
Every function appends events to `ev` (a list of dicts) that the table log shows and the browser animates.
"""
import math
import random

from . import dice, engine as E, rules as R, spells as S

SQ = 5   # feet per square
TERRAIN = ["forest", "interior", "camp", "river", "ruin", "marsh", "chapel", "road", "cave", "village", "open"]


# ------------------------------------------------------------------------------------------------ setup
def make_grid(terrain, n_units, seed):
    rnd = random.Random(seed)
    w, h = (12, 8) if n_units <= 7 else (14, 9)
    tiles = {}   # "x,y" -> 'block' | 'rough' | 'water'
    t = terrain if terrain in TERRAIN else "open"
    k = {"forest": (7, 6, 0), "interior": (6, 5, 0), "camp": (5, 4, 0), "river": (3, 3, 10), "ruin": (7, 6, 0),
         "marsh": (2, 4, 12), "chapel": (6, 4, 6), "road": (2, 3, 0), "cave": (9, 4, 0), "village": (5, 3, 0),
         "open": (2, 3, 0)}[t]
    blocks, rough, water = k
    if t in ("river", "marsh", "chapel"):
        cx = w // 2 + rnd.randint(-1, 1)
        for y in range(h):
            for dx in (0, 1) if t == "river" else (0,):
                x = cx + dx + (1 if (y + rnd.randint(0, 1)) % 4 == 0 else 0)
                tiles["%d,%d" % (x, y)] = "water"
        water -= h
    for kind, n in (("block", blocks), ("rough", rough), ("water", max(0, water))):
        for _ in range(n):
            x, y = rnd.randint(3, w - 4), rnd.randint(0, h - 1)
            if "%d,%d" % (x, y) not in tiles:
                tiles["%d,%d" % (x, y)] = kind
    return {"w": w, "h": h, "tiles": tiles, "terrain": t}


def tile(C, x, y):
    return C["grid"]["tiles"].get("%d,%d" % (x, y))


def inside(C, x, y):
    return 0 <= x < C["grid"]["w"] and 0 <= y < C["grid"]["h"]


def free_squares(C, xs, rnd):
    out = []
    for x in xs:
        for y in range(C["grid"]["h"]):
            if inside(C, x, y) and tile(C, x, y) != "block" and not unit_at(C, x, y):
                out.append((x, y))
    rnd.shuffle(out)
    return out


def start(table, foes, terrain="open", rng=None, surprise=None, enc_id=None, reason="", objective=None, ev=None,
          surrender=None):
    """Begin a fight. foes: [(monster id, count)]. surrender: {monster id: fraction of HP at which it gives up}.
    Returns the combat dict (also stored in table['combat'])."""
    surrender = surrender or {}
    rng = rng or dice.RNG
    ev = ev if ev is not None else []
    seed = int(rng.random() * 1e9)
    rnd = random.Random(seed)
    party = [table["chars"][k] for k in table["party"] if not table["chars"][k].get("dead")]
    C = {"round": 0, "turn": -1, "order": [], "units": {}, "phase": "init", "seed": seed, "enc": enc_id,
         "reason": reason, "objective": objective, "surprise": surprise, "ammo": {}, "thrown": {},
         "timers": [], "result": None, "xp": 0, "log_from": table.get("seq", 0)}
    C["grid"] = make_grid(terrain, len(party) + sum(n for _, n in foes), seed)
    w = C["grid"]["w"]
    spots = free_squares(C, [1, 2, 0], rnd)
    for c in party:
        x, y = spots.pop(0)
        d = R.derive(c)
        C["units"]["p-" + c["id"]] = {"id": "p-" + c["id"], "side": "party", "pc": c["id"], "name": c["name"],
                                      "x": x, "y": y, "size": d["size"], "init": None}
    spots = free_squares(C, [w - 2, w - 3, w - 1], rnd)
    count = {}
    hp_mult = table.pop("_hp_mult", 1)
    for mid, n in foes:
        M = R.MONSTERS[mid]
        for i in range(n):
            count[mid] = count.get(mid, 0) + 1
            uid = "m%d" % (len([u for u in C["units"] if u.startswith("m")]) + 1)
            if not spots:
                spots = free_squares(C, range(w // 2, w), rnd)
            x, y = spots.pop(0)
            hp = dice.roll(M["hp_dice"], rng)["total"] if M.get("hp_dice") and dice.valid(M["hp_dice"]) else M["hp"]
            hp = max(1, int(round(hp * hp_mult)))
            label = M["name"] + (" %d" % count[mid] if n > 1 or count[mid] > 1 else "")
            sp = M["speed"]
            C["units"][uid] = {"id": uid, "side": "foe", "mid": mid, "name": label, "x": x, "y": y,
                               "hp": hp, "hp_max": hp, "ac": M["ac"], "speed": max(sp.get("walk", 30), sp.get("fly", 0)),
                               "fly": bool(sp.get("fly")), "size": M["size"], "conds": [], "effects": [],
                               "recharge": {}, "init": None, "xp": M["xp"],
                               "yield": surrender.get(mid)}
    # monsters roll initiative now (shown); heroes tap to roll theirs
    for u in C["units"].values():
        if u["side"] == "foe":
            M = R.MONSTERS[u["mid"]]
            adv = -1 if surprise == "foes" else 0
            r = dice.d20(adv, rng)
            u["init"] = r["v"] + M["init"]
            u["init_roll"] = {"d20": r, "mod": M["init"]}
    table["combat"] = C
    ev.append({"t": "c_start", "reason": reason, "foes": [[R.MONSTERS[m]["name"], n] for m, n in foes],
               "terrain": C["grid"]["terrain"], "objective": objective})
    ev.append({"t": "c_init_foes", "rolls": [{"u": u["id"], "name": u["name"], "d20": u["init_roll"]["d20"],
                                              "mod": u["init_roll"]["mod"], "total": u["init"]}
                                             for u in C["units"].values() if u["side"] == "foe"]})
    return C


def trivial(table):
    """True when the fight is easy enough to auto-resolve: foes worth no more than 60% of the party's Low budget."""
    C = table["combat"]
    low = {1: 50, 2: 100, 3: 150, 4: 250, 5: 500}
    party = [table["chars"][u["pc"]] for u in C["units"].values() if u["side"] == "party"]
    budget = sum(low.get(min(c["level"], 5), 150) for c in party)
    foes = sum(u["xp"] for u in C["units"].values() if u["side"] == "foe")
    return foes <= 0.6 * budget


def roll_initiative(table, uid, rng=None, ev=None):
    rng = rng or dice.RNG
    C = table["combat"]
    u = C["units"][uid]
    if u["init"] is not None or C["phase"] != "init":
        return False
    c = table["chars"][u["pc"]]
    r = E.initiative(c, rng)
    if C.get("surprise") == "party" and r["adv"] >= 0:
        r = dict(r)
    u["init"] = r["total"]
    ev.append({"t": "c_init", "u": uid, "name": u["name"], "d20": r["d20"], "mod": r["mod"], "total": r["total"]})
    if all(x["init"] is not None for x in C["units"].values()):
        begin(table, rng, ev)
    return True


def begin(table, rng, ev):
    C = table["combat"]
    dexs = {}
    for u in C["units"].values():
        if u["side"] == "party":
            dexs[u["id"]] = R.derive(table["chars"][u["pc"]])["mod"]["dex"]
        else:
            dexs[u["id"]] = R.mod(R.MONSTERS[u["mid"]]["abil"]["dex"])
    C["order"] = sorted(C["units"], key=lambda k: (-C["units"][k]["init"], -dexs[k], C["units"][k]["side"] != "party",
                                                   k))
    C["phase"] = "fight"
    C["round"] = 1
    C["turn"] = -1
    ev.append({"t": "c_order", "order": C["order"]})
    next_turn(table, rng, ev)


# ------------------------------------------------------------------------------------------------ unit helpers
def char_of(table, u):
    return table["chars"].get(u.get("pc")) if u.get("pc") else None


def hp_of(table, u):
    c = char_of(table, u)
    return c["hp"] if c else u["hp"]


def alive(table, u):
    """Still in the fight: monsters with HP that haven't fled; heroes not dead."""
    if u.get("fled") or u.get("gone"):
        return False
    c = char_of(table, u)
    if c:
        return not c.get("dead")
    return u["hp"] > 0


def up(table, u):
    """Alive and conscious."""
    if not alive(table, u):
        return False
    c = char_of(table, u)
    if c:
        return c["hp"] > 0
    return True


def conds(table, u):
    c = char_of(table, u)
    return [x["id"] for x in (c["conditions"] if c else u["conds"])]


def has(table, u, cid):
    return cid in conds(table, u)


def add_cond(table, u, cid, src=None, ev=None):
    c = char_of(table, u)
    if c:
        ok = E.add_condition(c, cid, end="combat" if cid not in ("unconscious",) else None, src=src)
    else:
        M = R.MONSTERS[u["mid"]]
        if cid in M.get("cond_immune", []):
            if ev is not None:
                ev.append({"t": "c_text", "text": "%s is immune to being %s." % (u["name"], cid)})
            return False
        ok = cid not in [x["id"] for x in u["conds"]]
        if ok:
            u["conds"].append({"id": cid, "src": src})
    if ok and ev is not None:
        ev.append({"t": "c_cond", "u": u["id"], "cond": cid, "on": True})
    if cid in ("incapacitated", "paralyzed", "stunned", "unconscious") and ok:
        drop_conc(table, u, ev, why=cid)
    return ok


def rm_cond(table, u, cid, ev=None):
    c = char_of(table, u)
    if c:
        ok = E.remove_condition(c, cid)
    else:
        before = len(u["conds"])
        u["conds"] = [x for x in u["conds"] if x["id"] != cid]
        ok = len(u["conds"]) != before
    if ok and ev is not None:
        ev.append({"t": "c_cond", "u": u["id"], "cond": cid, "on": False})
    return ok


def effects(table, u):
    c = char_of(table, u)
    return c.get("effects", []) if c else u["effects"]


def has_eff(table, u, eid):
    return any(e["id"] == eid for e in effects(table, u))


def add_eff(table, u, eff):
    c = char_of(table, u)
    if c:
        E.add_effect(c, eff)
    else:
        u["effects"] = [e for e in u["effects"] if not (e["id"] == eff["id"] and e.get("by") == eff.get("by"))]
        u["effects"].append(eff)


def rm_eff(table, u, eid, by=None):
    c = char_of(table, u)
    if c:
        return E.remove_effect(c, eid, by)
    before = len(u["effects"])
    u["effects"] = [e for e in u["effects"] if not (e["id"] == eid and (by is None or e.get("by") == by))]
    return before != len(u["effects"])


def ac_of(table, u):
    c = char_of(table, u)
    ac = R.derive(c)["ac"] if c else u["ac"]
    if has_eff(table, u, "shield"):
        ac += 5
    if not c:
        ac += sum(e.get("ac", 0) for e in u["effects"])
    return ac


def speed_of(table, u):
    c = char_of(table, u)
    sp = R.derive(c)["speed"] if c else u["speed"]
    if any(has(table, u, k) for k in ("grappled", "restrained", "paralyzed", "stunned", "unconscious",
                                      "incapacitated", "petrified")):
        return 0
    sp -= u.get("slowed", 0)
    if c and c.get("exhaustion"):
        sp -= 5 * c["exhaustion"]
    return max(0, sp)


def dist(a, b):
    """Grid distance in squares (diagonals count as one square, as in the SRD's default grid rule)."""
    return max(abs(a["x"] - b["x"]), abs(a["y"] - b["y"]))


def unit_at(C, x, y):
    for u in C["units"].values():
        if u["x"] == x and u["y"] == y and not u.get("fled") and not u.get("gone") and not (
                u["side"] == "foe" and u["hp"] <= 0):
            return u
    return None


def enemies(table, u):
    C = table["combat"]
    return [v for v in C["units"].values() if v["side"] != u["side"] and alive(table, v)]


def allies(table, u):
    C = table["combat"]
    return [v for v in C["units"].values() if v["side"] == u["side"] and v["id"] != u["id"] and alive(table, v)]


def line_clear(C, a, b):
    """No blocking tile between two squares (Bresenham)."""
    x0, y0, x1, y1 = a["x"], a["y"], b["x"], b["y"]
    dx, dy = abs(x1 - x0), -abs(y1 - y0)
    sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
    err = dx + dy
    while (x0, y0) != (x1, y1):
        e2 = 2 * err
        if e2 >= dy:
            err += dy; x0 += sx
        if e2 <= dx:
            err += dx; y0 += sy
        if (x0, y0) != (x1, y1) and tile(C, x0, y0) == "block":
            return False
    return True


def passive_perception(table, u):
    c = char_of(table, u)
    if c:
        return R.derive(c)["passive"]
    import re
    m = re.search(r"Passive Perception (\d+)", R.MONSTERS[u["mid"]].get("senses", ""))
    return int(m.group(1)) if m else 10


# ------------------------------------------------------------------------------------------------ movement
def reachable(table, u, budget_ft=None):
    """Squares this unit can reach this turn -> {(x, y): (cost_ft, path)}. Allies can be passed through."""
    C = table["combat"]
    budget = (speed_of(table, u) - u.get("mv", 0)) if budget_ft is None else budget_ft
    start_ = (u["x"], u["y"])
    best = {start_: (0, [start_])}
    frontier = [start_]
    while frontier:
        nxt = []
        for (x, y) in frontier:
            cost, path = best[(x, y)]
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    if not dx and not dy:
                        continue
                    nx, ny = x + dx, y + dy
                    if not inside(C, nx, ny):
                        continue
                    t = tile(C, nx, ny)
                    if t == "block":
                        continue
                    o = unit_at(C, nx, ny)
                    if o and o["side"] != u["side"] and alive(table, o):
                        if not (u.get("pc") and char_of(table, u)["species"] == "halfling"
                                and o["size"] in ("medium", "large", "huge", "gargantuan")):
                            continue
                    step = SQ * (2 if t in ("rough", "water") and not u.get("fly") else 1)
                    nc = cost + step
                    if nc > budget:
                        continue
                    if (nx, ny) not in best or best[(nx, ny)][0] > nc:
                        best[(nx, ny)] = (nc, path + [(nx, ny)])
                        nxt.append((nx, ny))
        frontier = nxt
    return {k: v for k, v in best.items() if k == start_ or not unit_at(C, *k)}


def move(table, u, to, rng, ev, free=False):
    """Move along the cheapest path to `to`. Leaving an enemy's reach provokes Opportunity Attacks unless
    Disengaged. Returns True if the move happened (the mover may still have been stopped by a hit)."""
    C = table["combat"]
    if has(table, u, "prone") and up(table, u):
        cost = speed_of(table, u) // 2
        if u.get("mv", 0) + cost > speed_of(table, u):
            return False
        rm_cond(table, u, "prone", ev)
        u["mv"] = u.get("mv", 0) + cost
        ev.append({"t": "c_text", "text": "%s stands up." % u["name"]})
    opts = reachable(table, u)
    to = tuple(to)
    if to not in opts or to == (u["x"], u["y"]):
        return False
    cost, path = opts[to]
    walked = [(u["x"], u["y"])]
    for (x, y) in path[1:]:
        # opportunity attacks from enemies whose reach we are leaving
        for e in enemies(table, u):
            if not up(table, e) or e.get("rx") or u.get("dis") or has(table, e, "incapacitated"):
                continue
            if e.get("no_oa"):
                continue
            reach = reach_of(table, e)
            was = max(abs(u["x"] - e["x"]), abs(u["y"] - e["y"])) <= reach
            now = max(abs(x - e["x"]), abs(y - e["y"])) <= reach
            if was and not now:
                ev.append({"t": "c_move", "u": u["id"], "path": walked + [(u["x"], u["y"])] if len(walked) == 1 else walked})
                walked = [(u["x"], u["y"])]
                e["rx"] = True
                ev.append({"t": "c_text", "text": "%s gets an opportunity attack on %s!" % (e["name"], u["name"])})
                opportunity(table, e, u, rng, ev)
                if not up(table, u):
                    u["mv"] = speed_of(table, u)
                    return True
        u["x"], u["y"] = x, y
        walked.append((x, y))
    u["mv"] = u.get("mv", 0) + cost
    ev.append({"t": "c_move", "u": u["id"], "path": walked})
    if u.get("hidden"):
        pass
    return True


def reach_of(table, u):
    c = char_of(table, u)
    if c:
        best = 1
        for a in R.derive(c)["attacks"]:
            if not a.get("ranged"):
                best = max(best, a["reach"] // SQ)
        return best
    best = 1
    for a in R.MONSTERS[u["mid"]]["actions"]:
        at = a.get("attack")
        if at and at.get("reach"):
            best = max(best, at["reach"] // SQ)
    return best


# ------------------------------------------------------------------------------------------------ attacks
def attack_adv(table, a, t, ranged, rng=None, spell=False):
    """Net advantage for a attacking t, with reasons."""
    adv, dis, why = 0, 0, []
    C = table["combat"]
    d = dist(a, t)
    ac_ = conds(table, a)
    tc = conds(table, t)
    for k in ("poisoned", "blinded", "frightened", "prone", "restrained"):
        if k in ac_:
            dis += 1; why.append("you're " + k)
    if "invisible" in ac_ or a.get("hidden"):
        adv += 1; why.append("unseen")
    if a.get("reckless_now") and not ranged:
        adv += 1; why.append("reckless")
    if a.get("steady"):
        adv += 1; why.append("steady aim")
    if any(e["id"] == "vex" and e.get("on") == t["id"] for e in effects(table, a)):
        adv += 1; why.append("vex")
    if any(e["id"] == "sapped" for e in effects(table, a)):
        dis += 1; why.append("sapped")
    if "prone" in tc:
        if d <= 1 and not ranged:
            adv += 1; why.append("target prone")
        else:
            dis += 1; why.append("target prone")
    for k in ("restrained", "paralyzed", "stunned", "unconscious", "blinded", "outlined"):
        if k in tc:
            adv += 1; why.append("target " + k)
            break
    if "invisible" in tc or t.get("hidden"):
        dis += 1; why.append("target unseen")
    if t.get("dodge") and not any(k in tc for k in ("incapacitated", "unconscious", "paralyzed", "stunned")):
        dis += 1; why.append("dodging")
    if t.get("reckless"):
        adv += 1; why.append("target reckless")
    if has_eff(table, t, "blur"):
        dis += 1; why.append("blurred")
    if any(e["id"] == "guided" for e in effects(table, t)):
        adv += 1; why.append("guiding bolt")
    if ranged:
        for e in enemies(table, a):
            if dist(a, e) <= 1 and up(table, e) and not has(table, e, "incapacitated"):
                dis += 1; why.append("enemy next to you"); break
    if not a.get("pc"):
        M = R.MONSTERS[a["mid"]]
        if any(tr["name"] == "Pack Tactics" for tr in M.get("traits", [])):
            if any(dist(x, t) <= 1 and up(table, x) for x in allies(table, a)):
                adv += 1; why.append("pack tactics")
    net = (1 if adv else 0) - (1 if dis else 0)
    return net, why


def auto_crit(table, a, t):
    return dist(a, t) <= 1 and any(has(table, t, k) for k in ("paralyzed", "unconscious"))


def hit_target(table, a, t, amount_parts, crit, ev, src_name, magical=False, rng=None):
    """Deal damage parts [(amount, type)] to t. Handles resistances, Undead Fortitude, concentration, waking
    sleepers, dropping to 0. Returns total dealt."""
    rng = rng or dice.RNG
    total = 0
    c = char_of(table, t)
    if c:
        for amt, typ in amount_parts:
            out = E.damage(c, amt, typ, crit=crit, rng=rng)
            total += out.get("taken", 0) + out.get("temp", 0)
            if out.get("resisted"):
                ev.append({"t": "c_text", "text": "%s resists %s damage." % (t["name"], typ)})
            if out.get("relentless"):
                ev.append({"t": "c_text", "text": "%s refuses to fall! (Relentless Endurance)" % t["name"]})
            if out.get("conc") and c.get("conc"):
                concentration_check(table, t, out["conc"], rng, ev)
        reactions_on_damage(table, t, a, total, rng, ev)
        ev.append({"t": "c_dmg", "u": t["id"], "amount": total, "hp": c["hp"], "max": R.derive(c)["hp_max"],
                   "down": c["hp"] <= 0, "dead": bool(c.get("dead")), "crit": crit, "by": a["id"] if a else None})
        if c["hp"] <= 0:
            drop_conc(table, t, ev, why="down")
            if c.get("dead"):
                ev.append({"t": "c_text", "text": "%s has fallen." % t["name"]})
        return total
    M = R.MONSTERS[t["mid"]]
    for amt, typ in amount_parts:
        if typ in M.get("immune", []):
            amt = 0
            ev.append({"t": "c_text", "text": "%s is immune to %s damage!" % (t["name"], typ)})
        elif typ in M.get("resist", []):
            amt //= 2
            ev.append({"t": "c_text", "text": "%s resists %s damage." % (t["name"], typ)})
        elif typ in M.get("vuln", []):
            amt *= 2
            ev.append({"t": "c_text", "text": "%s is vulnerable to %s!" % (t["name"], typ)})
        total += amt
    if total <= 0:
        ev.append({"t": "c_dmg", "u": t["id"], "amount": 0, "status": status(t), "crit": crit,
                   "by": a["id"] if a else None})
        return 0
    t["hp"] -= total
    if t.get("conc"):
        save = d20_monster(table, t, "con", rng)
        dc = min(30, max(10, total // 2))
        if save["total"] < dc:
            drop_conc(table, t, ev, why="hit")
    for k in ("charmed",):
        if has(table, t, k):
            rm_cond(table, t, k, ev)
    if any(x.get("src") == "sleep" for x in t["conds"]):
        t["conds"] = [x for x in t["conds"] if x.get("src") != "sleep"]
        ev.append({"t": "c_text", "text": "%s wakes up!" % t["name"]})
    if t["hp"] <= 0 and any(tr["name"] == "Undead Fortitude" for tr in M.get("traits", [])):
        if not crit and not any(typ == "radiant" for _, typ in amount_parts):
            sv = d20_monster(table, t, "con", rng)
            dc = 5 + total
            ev.append({"t": "c_save", "u": t["id"], "label": "Undead Fortitude", "d20": sv["d20"], "mod": sv["mod"],
                       "total": sv["total"], "dc": dc, "success": sv["total"] >= dc})
            if sv["total"] >= dc:
                t["hp"] = 1
                ev.append({"t": "c_text", "text": "%s staggers back up!" % t["name"]})
    ev.append({"t": "c_dmg", "u": t["id"], "amount": total, "status": status(t), "crit": crit,
               "by": a["id"] if a else None, "down": t["hp"] <= 0})
    if 0 < t["hp"] <= (t.get("yield") or 0) * t["hp_max"]:
        t["fled"] = True
        drop_conc(table, t, ev, why="down")
        ev.append({"t": "c_yield", "u": t["id"], "name": t["name"]})
        ev.append({"t": "c_text", "text": "%s gives up and surrenders!" % t["name"]})
    if t["hp"] <= 0:
        t["hp"] = 0
        drop_conc(table, t, ev, why="down")
        ev.append({"t": "c_down", "u": t["id"], "name": t["name"]})
        if a and a.get("pc"):
            st = char_of(table, a).setdefault("stats", {})
            st["kills"] = st.get("kills", 0) + 1
    return total


def status(u):
    """How hurt a monster looks (players don't see exact HP)."""
    if u["hp"] <= 0:
        return "down"
    f = u["hp"] / max(1, u["hp_max"])
    return "unhurt" if f >= 1 else "hurt" if f > 0.5 else "bloodied" if f > 0.25 else "near death"


def reactions_on_damage(table, t, a, amount, rng, ev):
    c = char_of(table, t)
    if not c or amount <= 0 or t.get("rx") or c["hp"] <= 0:
        return
    if c["species"] == "goliath" and c["species_opt"].get("giant") == "storm" and a and c["uses"].get("giant", 0) > 0 \
            and dist(t, a) <= 12 and alive(table, a):
        c["uses"]["giant"] -= 1
        t["rx"] = True
        r = dice.roll("1d8", rng)
        ev.append({"t": "c_text", "text": "%s strikes back with thunder! (Storm's Thunder)" % t["name"]})
        ev.append({"t": "c_roll", "u": t["id"], "label": "Storm's Thunder", "roll": r})
        hit_target(table, t, a, [(r["total"], "thunder")], False, ev, "Storm's Thunder", rng=rng)
    known = R.known_spells(c)
    if "hellish-rebuke" in known and a and alive(table, a) and dist(t, a) <= 12 and not t.get("rx"):
        ok, _, slot, free = E.can_cast(c, "hellish-rebuke")
        if ok:
            E.spend_cast(c, "hellish-rebuke", slot, free)
            t["rx"] = True
            ev.append({"t": "c_text", "text": "%s answers with Hellish Rebuke!" % t["name"]})
            dc = 8 + R.derive(c)["pb"] + R.mod(R.abilities(c)[R.spell_abil_for(c, "hellish-rebuke", known["hellish-rebuke"])])
            save_damage(table, t, [a], "dex", dc, S.scaled("2d10", "1d10", (slot or 1) - 1), "fire", True, rng, ev,
                        "Hellish Rebuke")


def concentration_check(table, u, dc, rng, ev):
    c = char_of(table, u)
    r = E.d20_test(c, "save", "con", dc=dc, rng=rng)
    ev.append({"t": "c_save", "u": u["id"], "label": "Concentration", "d20": r["d20"], "mod": r["mod"],
               "extra": r["extra"], "total": r["total"], "dc": dc, "success": r["success"]})
    if not r["success"]:
        drop_conc(table, u, ev, why="lost")


def drop_conc(table, u, ev, why=""):
    """End whatever u was concentrating on, and its effects on every unit."""
    C = table.get("combat")
    c = char_of(table, u)
    cc = (c.pop("conc", None) if c else u.pop("conc", None))
    if not cc:
        return
    if C:
        for v in C["units"].values():
            vc = char_of(table, v)
            effs = vc.get("effects", []) if vc else v["effects"]
            keep = [e for e in effs if e.get("conc_by") != u["id"]]
            if vc:
                vc["effects"] = keep
                vc["conditions"] = [x for x in vc["conditions"] if x.get("src") != "conc:" + u["id"]]
            else:
                v["effects"] = keep
                v["conds"] = [x for x in v["conds"] if x.get("src") != "conc:" + u["id"]]
        C["timers"] = [tm for tm in C["timers"] if tm.get("conc_by") != u["id"]]
    for p in table["chars"].values():
        p["effects"] = [e for e in p.get("effects", []) if e.get("conc_by") not in (u["id"], u.get("pc"))]
    if ev is not None and why not in ("down",):
        ev.append({"t": "c_text", "text": "%s's %s ends." % (u["name"], R.SPELLS.get(cc.get("sid"), {}).get("name",
                                                                                                         "spell"))})


def d20_monster(table, u, abil, rng, adv=0, vs=None):
    M = R.MONSTERS[u["mid"]]
    mod_ = M.get("saves", {}).get(abil, R.mod(M["abil"][abil]))
    if abil in ("str", "dex") and any(has(table, u, k) for k in ("paralyzed", "stunned", "unconscious")):
        return {"d20": {"v": 1, "rolls": [1]}, "mod": mod_, "total": -99}
    if abil == "dex" and has(table, u, "restrained"):
        adv -= 1
    if vs == "spell" and any("Magic Resistance" in tr["name"] for tr in M.get("traits", [])):
        adv += 1
    if has_eff(table, u, "bane"):
        mod_ -= dice.roll("1d4", rng)["total"]
    r = dice.d20(max(-1, min(1, adv)), rng)
    return {"d20": r, "mod": mod_, "total": r["v"] + mod_}


def opportunity(table, e, u, rng, ev):
    """e takes an opportunity attack at u (who is leaving e's reach)."""
    if e.get("pc"):
        c = char_of(table, e)
        melee = [a for a in R.derive(c)["attacks"] if not a.get("ranged")]
        if not melee:
            return
        best = max(melee, key=lambda a: (dice.avg(a["dmg"]) if dice.valid(a["dmg"]) else 1, a["bonus"]))
        pc_attack(table, e, u, best, rng, ev, opportunity=True)
    else:
        acts = [a for a in R.MONSTERS[e["mid"]]["actions"] if a.get("attack") and a["attack"]["kind"] in ("melee", "both")]
        if acts:
            monster_attack(table, e, u, acts[0], rng, ev)


def pc_attack(table, a, t, atk, rng, ev, opportunity=False, opts=None):
    """A hero attacks with a weapon (atk from derive()['attacks']). Rolls to hit and damage, applies everything."""
    opts = opts or {}
    C = table["combat"]
    c = char_of(table, a)
    d = dist(a, t)
    ranged = atk.get("ranged") or (atk.get("thrown") and d > atk["reach"] // SQ)
    if ranged and atk.get("ammo"):
        ammo_id = {"arrow": "arrows", "bolt": "bolts", "bullet": "bullets-sling", "needle": "needles"}.get(atk["ammo"],
                                                                                                            "arrows")
        if E.item_count(c, ammo_id) < 1:
            ev.append({"t": "c_text", "text": "%s is out of %s!" % (c["name"], R.item_name(ammo_id))})
            return None
        E.remove_item(c, ammo_id, 1)
        C["ammo"].setdefault(c["id"], {}).setdefault(ammo_id, 0)
        C["ammo"][c["id"]][ammo_id] += 1
    elif ranged and atk.get("thrown"):
        if E.item_count(c, atk["id"]) < 1:
            return None
        E.remove_item(c, atk["id"], 1)
        C["thrown"].setdefault(c["id"], {}).setdefault(atk["id"], 0)
        C["thrown"][c["id"]][atk["id"]] += 1
    if a.get("reckless_turn") and not ranged and atk["abil"] == "str":
        a["reckless_now"] = True
    net, why = attack_adv(table, a, t, ranged, rng)
    a["reckless_now"] = False
    rng_ = atk.get("range")
    if ranged and rng_ and d * SQ > rng_[0]:
        net = max(-1, net - 1) if net <= 0 else 0
        why.append("long range")
    roll = dice.d20(net, rng, luck=c["species"] == "halfling")
    extra = []
    if E.effect(c, "bless"):
        b = dice.roll("1d4", rng); extra.append({"name": "Bless", "roll": b})
    if E.effect(c, "bane"):
        b = dice.roll("1d4", rng); b["total"] = -b["total"]; extra.append({"name": "Bane", "roll": b})
    total = roll["v"] + atk["bonus"] + sum(x["roll"]["total"] for x in extra) - 2 * c.get("exhaustion", 0)
    crit_on = 19 if (c["cls"] == "fighter" and c["level"] >= 3) else 20
    crit = roll["v"] >= crit_on or (roll["v"] != 1 and auto_crit(table, a, t))
    hit = roll["v"] != 1 and (crit or roll["v"] == 20 or total >= ac_of(table, t))
    a["steady"] = False
    if a.get("hidden"):
        a["hidden"] = False
    rm_eff(table, t, "guided")
    if any(e["id"] == "vex" and e.get("on") == t["id"] for e in effects(table, a)):
        rm_eff(table, a, "vex")
    if any(e["id"] == "sapped" for e in effects(table, a)):
        rm_eff(table, a, "sapped")
    out = {"t": "c_attack", "u": a["id"], "target": t["id"], "weapon": atk["name"], "d20": roll, "mod": atk["bonus"],
           "extra": extra, "total": total, "ac": ac_of(table, t), "hit": hit, "crit": crit, "adv": net, "why": why,
           "ranged": bool(ranged), "opp": opportunity, "wid": atk["id"], "dtype": atk["dtype"],
           "parts": atk.get("parts"), "thrown": bool(atk.get("thrown") and not atk.get("ranged") and ranged)}
    st = c.setdefault("stats", {})
    if roll["v"] == 20:
        st["nat20"] = st.get("nat20", 0) + 1
    if roll["v"] == 1:
        st["nat1"] = st.get("nat1", 0) + 1
    if R.has_effect(c, "rage"):
        a["rage_kept"] = True
    if not hit:
        ev.append(out)
        if atk.get("mastery") == "graze" and roll["v"] != 1:
            m = R.derive(c)["mod"][atk["abil"]]
            if m > 0:
                ev.append({"t": "c_text", "text": "Graze: %s still clips %s." % (atk["name"], t["name"])})
                hit_target(table, a, t, [(m, atk["dtype"])], False, ev, atk["name"], rng=rng)
        return out
    # damage
    gwf = c.get("style") == "great-weapon-fighting" and atk.get("two") and not ranged
    twice = "savage-attacker" in c["feats"] and not a.get("savage_used")
    if twice:
        a["savage_used"] = True
    base = dice.roll(atk["die"], rng, crit=crit, gwf=gwf, twice=twice) if "d" in atk["die"] else \
        {"total": int(atk["die"]), "dice": [], "mod": 0}
    parts = [(max(1, base["total"] + atk["dmg_mod"]) if "d" in atk["die"] else max(1, int(atk["dmg"])), atk["dtype"])]
    rolls = [{"name": atk["name"], "roll": base, "mod": atk["dmg_mod"]}]
    finesse_or_ranged = "finesse" in atk["props"] or atk.get("ranged")
    if c["cls"] == "rogue" and finesse_or_ranged and not a.get("sneak_used") and net >= 0:
        ally_close = any(dist(x, t) <= 1 and up(table, x) and not has(table, x, "incapacitated")
                         for x in allies(table, a))
        if net > 0 or ally_close:
            sd = "2d6" if c["level"] >= 3 else "1d6"
            r = dice.roll(sd, rng, crit=crit)
            parts.append((r["total"], atk["dtype"])); rolls.append({"name": "Sneak Attack", "roll": r})
            a["sneak_used"] = True
    hm = next((e for e in c.get("effects", []) if e["id"] == "hunters-mark-on" and e.get("on") == t["id"]), None)
    if hm:
        r = dice.roll("1d6", rng, crit=crit)
        parts.append((r["total"], "force")); rolls.append({"name": "Hunter's Mark", "roll": r})
    if c["cls"] == "ranger" and c["level"] >= 3 and not a.get("colossus") and \
            (t.get("hp", 1) < t.get("hp_max", 0) if not t.get("pc") else False):
        r = dice.roll("1d8", rng, crit=crit)
        parts.append((r["total"], atk["dtype"])); rolls.append({"name": "Colossus Slayer", "roll": r})
        a["colossus"] = True
    if c["cls"] == "barbarian" and c["level"] >= 3 and R.has_effect(c, "rage") and a.get("reckless_turn") \
            and not a.get("frenzy") and atk["abil"] == "str":
        r = dice.roll("2d6", rng, crit=crit)
        parts.append((r["total"], atk["dtype"])); rolls.append({"name": "Frenzy", "roll": r})
        a["frenzy"] = True
    giant = c["species_opt"].get("giant") if c["species"] == "goliath" else None
    if opts.get("giant") and giant in ("fire", "frost", "hill") and c["uses"].get("giant", 0) > 0:
        c["uses"]["giant"] -= 1
        if giant == "fire":
            r = dice.roll("1d10", rng); parts.append((r["total"], "fire")); rolls.append({"name": "Fire's Burn", "roll": r})
        elif giant == "frost":
            r = dice.roll("1d6", rng); parts.append((r["total"], "cold")); rolls.append({"name": "Frost's Chill", "roll": r})
            t["slowed"] = 10
        elif giant == "hill" and t["size"] in ("tiny", "small", "medium", "large"):
            add_cond(table, t, "prone", "Hill's Tumble", ev)
    ens = next((e for e in c.get("effects", []) if e["id"] == "ensnaring-strike" and e.get("armed")), None)
    out["dmg"] = rolls
    ev.append(out)
    dealt = hit_target(table, a, t, parts, crit, ev, atk["name"], rng=rng)
    # weapon mastery
    m = atk.get("mastery")
    if m and alive(table, t):
        if m == "vex" and dealt > 0:
            add_eff(table, a, {"id": "vex", "on": t["id"]})
        elif m == "sap":
            add_eff(table, t, {"id": "sapped"})
        elif m == "slow" and dealt > 0:
            t["slowed"] = 10
        elif m == "push" and t["size"] in ("tiny", "small", "medium", "large"):
            push(table, a, t, 2, ev)
        elif m == "topple":
            dc = 8 + R.derive(c)["mod"][atk["abil"]] + R.derive(c)["pb"]
            sv = save_any(table, t, "con", dc, rng)
            ev.append(dict(sv, t="c_save", u=t["id"], label="Topple (Con)", dc=dc))
            if not sv["success"]:
                add_cond(table, t, "prone", "Topple", ev)
        elif m == "cleave" and not a.get("cleave") and not ranged:
            a["cleave"] = True
            others = [e for e in enemies(table, a) if e["id"] != t["id"] and dist(e, t) <= 1 and
                      dist(a, e) <= atk["reach"] // SQ and up(table, e)]
            if others:
                ev.append({"t": "c_text", "text": "Cleave! The swing carries on into %s." % others[0]["name"]})
                cl = dict(atk, dmg_mod=min(0, atk["dmg_mod"]), mastery=None)
                pc_attack(table, a, others[0], cl, rng, ev)
    if ens and alive(table, t):
        ens["armed"] = False
        known = R.known_spells(c)
        dc = 8 + R.derive(c)["pb"] + R.mod(R.abilities(c)["wis"])
        sv = save_any(table, t, "str", dc, rng, adv=1 if t["size"] in ("large", "huge", "gargantuan") else 0)
        ev.append(dict(sv, t="c_save", u=t["id"], label="Ensnaring Strike (Str)", dc=dc))
        if not sv["success"]:
            add_cond(table, t, "restrained", "conc:" + a["id"], ev)
            add_eff(table, t, {"id": "ensnared", "conc_by": a["id"], "dmg": "1d6"})
        else:
            drop_conc(table, a, ev)
    return out


def push(table, a, t, squares, ev):
    C = table["combat"]
    dx = (t["x"] > a["x"]) - (t["x"] < a["x"])
    dy = (t["y"] > a["y"]) - (t["y"] < a["y"])
    path = [(t["x"], t["y"])]
    for _ in range(squares):
        nx, ny = t["x"] + dx, t["y"] + dy
        if not inside(C, nx, ny) or tile(C, nx, ny) == "block" or unit_at(C, nx, ny):
            break
        t["x"], t["y"] = nx, ny
        path.append((nx, ny))
    if len(path) > 1:
        ev.append({"t": "c_move", "u": t["id"], "path": path, "push": True})


def save_any(table, u, abil, dc, rng, adv=0, vs=None, spell=False):
    """Saving throw for any unit (heroes use their sheet; monsters their stat block)."""
    c = char_of(table, u)
    if c:
        r = E.d20_test(c, "save", abil, dc=dc, adv=adv, vs=vs, rng=rng)
        return {"d20": r["d20"], "mod": r["mod"], "extra": r["extra"], "total": r["total"], "success": r["success"]}
    r = d20_monster(table, u, abil, rng, adv, vs="spell" if spell else vs)
    return {"d20": r["d20"], "mod": r["mod"], "extra": [], "total": r["total"], "success": r["total"] >= dc}


def monster_attack(table, m, t, act, rng, ev):
    at = act["attack"]
    d = dist(m, t)
    ranged = at["kind"] == "ranged" or (at["kind"] == "both" and d > (at.get("reach", 5) // SQ))
    net, why = attack_adv(table, m, t, ranged, rng)
    if ranged and at.get("range") and d * SQ > at["range"][0]:
        net = max(-1, net - 1) if net <= 0 else 0
        why.append("long range")
    roll = dice.d20(net, rng)
    crit = roll["v"] == 20 or (roll["v"] != 1 and auto_crit(table, m, t))
    ac = ac_of(table, t)
    total = roll["v"] + at["bonus"]
    if has_eff(table, m, "bane"):
        total -= dice.roll("1d4", rng)["total"]
    if any(e["id"] == "sapped" for e in m["effects"]):
        rm_eff(table, m, "sapped")
    hit = roll["v"] != 1 and (crit or total >= ac)
    c = char_of(table, t)
    # Shield: a wizard turns a hit into a miss when it would work
    if hit and not crit and c and "shield" in R.known_spells(c) and not t.get("rx") and total < ac + 5 \
            and c["hp"] > 0:
        ok, _, slot, free = E.can_cast(c, "shield")
        if ok:
            E.spend_cast(c, "shield", slot, free)
            add_eff(table, t, {"id": "shield", "ac": 0})
            t["rx"] = True
            C = table["combat"]
            C["timers"].append({"unit": t["id"], "kind": "eff", "id": "shield", "who": t["id"], "at": "start", "n": 1})
            ev.append({"t": "c_text", "text": "%s throws up a Shield! (+5 AC)" % t["name"]})
            ac += 5
            hit = total >= ac
    # Stone's Endurance and the like happen when damage lands (see reactions_on_damage)
    if has(table, m, "invisible"):
        rm_cond(table, m, "invisible", ev)
    out = {"t": "c_attack", "u": m["id"], "target": t["id"], "weapon": act["name"], "d20": roll, "mod": at["bonus"],
           "total": total, "ac": ac, "hit": hit, "crit": crit, "adv": net, "why": why, "ranged": ranged,
           "dtype": (at.get("dmg") or [{}])[0].get("type")}
    if not hit:
        ev.append(out)
        return out
    parts, rolls = [], []
    for i, dm in enumerate(at.get("dmg", [])):
        if at.get("adv_bonus") and i == len(at["dmg"]) - 1 and len(at["dmg"]) > 1 and net <= 0:
            continue
        r = dice.roll(dm["dice"], rng, crit=crit) if dice.valid(dm["dice"]) else {"total": dm["avg"], "dice": []}
        parts.append((r["total"], dm["type"]))
        rolls.append({"name": dm["type"], "roll": r})
    out["dmg"] = rolls
    ev.append(out)
    if c and c["species"] == "goliath" and c["species_opt"].get("giant") == "stone" and c["uses"].get("giant", 0) > 0 \
            and not t.get("rx") and sum(p[0] for p in parts) >= 5 and c["hp"] > 0:
        c["uses"]["giant"] -= 1
        t["rx"] = True
        r = dice.roll("1d12", rng)
        cut = r["total"] + R.derive(c)["mod"]["con"]
        ev.append({"t": "c_roll", "u": t["id"], "label": "Stone's Endurance", "roll": r, "cut": cut})
        left = cut
        new = []
        for amt, typ in parts:
            take = min(amt, left)
            left -= take
            new.append((amt - take, typ))
        parts = new
    hit_target(table, m, t, parts, crit, ev, act["name"], rng=rng)
    for r_ in at.get("rider", []):
        if r_ == "prone" and t["size"] in ("tiny", "small", "medium") and alive(table, t):
            add_cond(table, t, "prone", act["name"], ev)
        elif r_ == "grappled" and alive(table, t):
            add_cond(table, t, "grappled", m["id"], ev)
    return out


# ------------------------------------------------------------------------------------------------ spells in combat
def area_squares(C, caster, shape, size, point):
    """Squares hit by an area. point = (x, y) target square (or a direction for cones/cubes from self)."""
    sz = max(1, size // SQ)
    px, py = point
    out = set()
    W, H = C["grid"]["w"], C["grid"]["h"]
    if shape in ("sphere", "emanation", "cylinder"):
        for x in range(W):
            for y in range(H):
                if max(abs(x - px), abs(y - py)) <= sz:
                    out.add((x, y))
    elif shape == "square":
        half = sz // 2
        for x in range(px - half, px - half + sz):
            for y in range(py - half, py - half + sz):
                out.add((x, y))
    elif shape in ("cone", "cube", "line"):
        ax, ay = caster["x"], caster["y"]
        dx, dy = px - ax, py - ay
        if not dx and not dy:
            dx = 1
        ang = math.atan2(dy, dx)
        for x in range(W):
            for y in range(H):
                vx, vy = x - ax, y - ay
                if not vx and not vy:
                    continue
                d = max(abs(vx), abs(vy))
                if shape == "cone":
                    if d > sz:
                        continue
                    a = math.atan2(vy, vx)
                    diff = abs((a - ang + math.pi) % (2 * math.pi) - math.pi)
                    if diff <= math.radians(30):
                        out.add((x, y))
                elif shape == "cube":
                    ux, uy = round(math.cos(ang)), round(math.sin(ang))
                    # a cube of side sz adjacent to the caster in that direction
                    x0 = ax + (1 if ux > 0 else -sz if ux < 0 else -(sz // 2))
                    y0 = ay + (1 if uy > 0 else -sz if uy < 0 else -(sz // 2))
                    if x0 <= x < x0 + sz and y0 <= y < y0 + sz:
                        out.add((x, y))
                else:
                    t = (vx * math.cos(ang) + vy * math.sin(ang))
                    perp = abs(-vx * math.sin(ang) + vy * math.cos(ang))
                    if 0 < t <= sz + 0.5 and perp <= 0.6:
                        out.add((x, y))
    return {(x, y) for (x, y) in out if 0 <= x < W and 0 <= y < H}


def units_in(table, squares, exclude=None):
    C = table["combat"]
    return [u for u in C["units"].values() if (u["x"], u["y"]) in squares and alive(table, u)
            and (not exclude or u["id"] not in exclude)]


def save_damage(table, caster, targets, abil, dc, expr, dtype, half, rng, ev, label, riders=None, potent=False,
                spell=True):
    r = dice.roll(expr, rng) if expr else None
    if r:
        ev.append({"t": "c_roll", "u": caster["id"], "label": label, "roll": r})
    for t in targets:
        sv = save_any(table, t, abil, dc, rng, spell=spell, vs=(riders or [{}])[0].get("id") if riders else None)
        ev.append(dict(sv, t="c_save", u=t["id"], label="%s (%s)" % (label, R.ABIL_NAME[abil][:3]), dc=dc))
        if r:
            amt = r["total"]
            if sv["success"]:
                amt = amt // 2 if (half or potent) else 0
            if amt > 0:
                hit_target(table, caster, t, [(amt, dtype)], False, ev, label, rng=rng)
        if not sv["success"] and riders:
            for rd in riders:
                apply_rider(table, caster, t, rd, ev, dc=dc, abil=abil)


def apply_rider(table, caster, t, rd, ev, dc=None, abil=None):
    C = table["combat"]
    cid = rd["id"]
    until = rd.get("until")
    if cid == "commanded":
        add_cond(table, t, "prone", "command", ev)
        t["skip"] = True
        ev.append({"t": "c_text", "text": "%s grovels! (it loses its next turn)" % t["name"]})
        return
    src = "conc:" + caster["id"] if until == "conc" else rd.get("src") or ("sleep" if rd.get("then") == "sleep" else cid)
    if cid == "outlined":
        add_eff(table, t, {"id": "outlined", "conc_by": caster["id"]})
        add_cond(table, t, "outlined", src, None)
        ev.append({"t": "c_cond", "u": t["id"], "cond": "outlined", "on": True})
        return
    if not add_cond(table, t, cid, src, ev):
        return
    mine = C["order"][C["turn"]] == caster["id"] if C["order"] and C["turn"] >= 0 else False
    if until == "caster_end":
        C["timers"].append({"unit": t["id"], "kind": "cond", "id": cid, "who": caster["id"], "at": "end",
                            "n": 2 if mine else 1})
    elif until == "own_end":
        tm = {"unit": t["id"], "kind": "cond", "id": cid, "who": t["id"], "at": "end", "n": 1}
        if rd.get("then") == "sleep":
            tm.update(then="sleep", abil=abil, dc=dc, conc_by=caster["id"])
        C["timers"].append(tm)
    elif until in ("conc", "minute") and rd.get("repeat"):
        C["timers"].append({"unit": t["id"], "kind": "cond", "id": cid, "who": t["id"], "at": "end", "n": 1,
                            "repeat": {"abil": abil, "dc": dc}, "conc_by": caster["id"] if until == "conc" else None,
                            "left": 10})


def cast(table, u, sid, slot, targets, point, rng, ev, opt=None):
    """A hero casts a spell in combat. targets: unit ids; point: [x, y]. Returns (ok, message)."""
    opt = opt or {}
    C = table["combat"]
    c = char_of(table, u)
    f = S.fx(sid)
    if not f:
        return False, "That spell isn't one you can use in a fight. Try Improvise."
    if f["time"] == "long":
        return False, "That takes too long to cast in a fight."
    if f["time"] == "reaction":
        return False, "That spell is cast automatically when it's needed."
    ok, why, slot, free = E.can_cast(c, sid, slot)
    if not ok:
        return False, why
    if f["time"] == "bonus" and u.get("bon"):
        return False, "You've used your Bonus Action."
    if f["time"] == "action" and u.get("act"):
        return False, "You've used your Action."
    # one spell with a slot per turn
    sp = R.SPELLS[sid]
    if sp["level"] > 0 and not free and u.get("slot_cast"):
        return False, "You can only cast one spell with a spell slot each turn."
    known = R.known_spells(c)
    abil = R.spell_abil_for(c, sid, known[sid])
    M = R.derive(c)
    mod_ = R.mod(R.abilities(c)[abil])
    dc = 8 + M["pb"] + mod_
    atk_bonus = M["pb"] + mod_
    extra = (slot or sp["level"]) - sp["level"] if sp["level"] else 0
    rng_ft = f["range"]
    tgt = [C["units"][x] for x in (targets or []) if x in C["units"] and alive(table, C["units"][x])]
    kind = f["kind"]
    want_foe = kind in ("attack", "save", "darts", "mark") and not f.get("area") and f.get("target") not in ("ally",
                                                                                                          "self")
    if f.get("target") == "self":
        tgt = [u]
    if f.get("area"):
        if f["area"]["at"] == "point":
            if not point:
                return False, "Pick a spot."
            if max(abs(point[0] - u["x"]), abs(point[1] - u["y"])) * SQ > rng_ft:
                return False, "That's out of range (%d ft)." % rng_ft
        elif not point:
            return False, "Pick a direction."
    elif kind not in ("teleport",) and f.get("target") != "self":
        if not tgt:
            return False, "Pick a target."
        n = f.get("n", 1) + f.get("n_per", 0) * extra
        if kind not in ("darts",) and len(tgt) > n:
            return False, "That spell can affect %d target%s." % (n, "s" if n > 1 else "")
        for t in tgt:
            reach = f.get("reach", rng_ft)
            if dist(u, t) * SQ > max(5, reach):
                return False, "%s is out of range (%d ft)." % (t["name"], reach)
            if not line_clear(C, u, t):
                return False, "You can't see %s from here." % t["name"]
            if want_foe and t["side"] == u["side"]:
                return False, "Pick an enemy."
            if f.get("target") == "ally" and t["side"] != u["side"]:
                return False, "Pick a friend."
            if f.get("humanoid") and not t.get("pc") and "Humanoid" not in R.MONSTERS[t["mid"]]["type"]:
                return False, "%s isn't a Humanoid." % t["name"]
    # pay
    if f["time"] == "bonus":
        u["bon"] = True
    else:
        u["act"] = True
    if sp["level"] > 0 and not free:
        u["slot_cast"] = True
    E.spend_cast(c, sid, slot, free)
    if sp["conc"]:
        drop_conc(table, u, ev)
        c["conc"] = {"spell": sid, "sid": sid, "targets": [t["id"] for t in tgt]}
    if u.get("hidden"):
        u["hidden"] = False
    if has(table, u, "invisible") and kind in ("attack", "save", "darts"):
        rm_cond(table, u, "invisible", ev)
        drop_conc_named(table, "invisible", u, ev)
    ev.append({"t": "c_spell", "u": u["id"], "spell": sid, "name": sp["name"], "slot": slot, "targets": [t["id"] for t in tgt],
               "point": point, "free": bool(free)})
    st = c.setdefault("stats", {})
    st["spells"] = st.get("spells", 0) + 1
    potent = c["cls"] == "wizard" and c["level"] >= 3 and sp["level"] == 0
    if kind == "attack":
        rays = f.get("rays", 1) + f.get("rays_per", 0) * extra
        dtype = opt.get("type") if opt.get("type") in f.get("types", []) else f["type"]
        if f.get("fx") == "spiritual-weapon":
            add_eff(table, u, {"id": "spiritual-weapon", "conc_by": u["id"], "slot": slot})
        for i in range(rays):
            t = tgt[i % len(tgt)] if tgt else None
            if not t or not alive(table, t):
                break
            spell_attack(table, u, t, sp["name"], atk_bonus, S.scaled(f["dmg"], f.get("per"), extra), dtype,
                         f.get("melee"), rng, ev, f, mod_ if f.get("add_mod") else 0, potent=potent)
        if f.get("burst") and tgt:
            b = f["burst"]
            sq = area_squares(C, u, "sphere", b["size"], (tgt[0]["x"], tgt[0]["y"]))
            hit = [x for x in units_in(table, sq)]
            save_damage(table, u, hit, b["save"], dc, S.scaled(b["dmg"], b.get("per"), extra), b["type"], False, rng,
                        ev, sp["name"] + " burst")
        return True, ""
    if kind == "darts":
        n = f["n"] + f.get("n_per", 0) * extra
        for i in range(n):
            t = tgt[i % len(tgt)]
            if not alive(table, t):
                continue
            r = dice.roll(f["dmg"], rng)
            ev.append({"t": "c_roll", "u": u["id"], "label": "Magic dart", "roll": r, "target": t["id"]})
            hit_target(table, u, t, [(r["total"], f["type"])], False, ev, sp["name"], rng=rng)
        return True, ""
    if kind == "save":
        if f.get("area"):
            sq = area_squares(C, u, f["area"]["shape"], f["area"]["size"], tuple(point))
            hit = units_in(table, sq, exclude=[u["id"]])
            if f.get("foes_only"):
                hit = [h for h in hit if h["side"] != u["side"]]
            ev.append({"t": "c_area", "u": u["id"], "squares": sorted(sq), "spell": sid})
        else:
            hit = tgt
        expr = S.scaled(f["dmg"], f.get("per"), extra) if f.get("dmg") else None
        if f.get("fx") == "bane":
            for t in hit:
                sv = save_any(table, t, "cha", dc, rng, spell=True)
                ev.append(dict(sv, t="c_save", u=t["id"], label="Bane (Cha)", dc=dc))
                if not sv["success"]:
                    add_eff(table, t, {"id": "bane", "conc_by": u["id"]})
                    ev.append({"t": "c_cond", "u": t["id"], "cond": "bane", "on": True})
            return True, ""
        if f.get("fx") == "sleep":
            hit = [h for h in hit if not (h.get("pc") is None and "Undead" in R.MONSTERS[h["mid"]]["type"])
                   and not (h.get("pc") and char_of(table, h)["species"] == "elf")]
        adv = 1 if f.get("adv_in_combat") else 0
        save_damage(table, u, hit, f["save"], dc, expr, f.get("type", ""), f.get("half"), rng, ev, sp["name"],
                    riders=f.get("rider"), potent=potent)
        if f.get("push"):
            for t in hit:
                if alive(table, t) and t["size"] in ("tiny", "small", "medium", "large") and \
                        any(e["t"] == "c_save" and e["u"] == t["id"] and not e["success"] for e in ev[-12:]):
                    push(table, u, t, f["push"] // SQ, ev)
        return True, ""
    if kind == "heal":
        for t in tgt[:f.get("n", 1)]:
            tc = char_of(table, t)
            if not tc:
                continue
            r = dice.roll(S.scaled(f["dmg"], f.get("per"), extra), rng)
            amt = r["total"] + (mod_ if f.get("add_mod") else 0)
            if c["cls"] == "cleric" and c["level"] >= 3 and sp["level"] > 0 and not free:
                amt += 2 + slot
            got = E.heal(tc, amt)
            ev.append({"t": "c_heal", "u": t["id"], "roll": r, "amount": got, "hp": tc["hp"],
                       "max": R.derive(tc)["hp_max"], "label": sp["name"]})
        return True, ""
    if kind == "temp":
        r = dice.roll(f["dmg"], rng)
        amt = r["total"] + f.get("per_flat", 0) * extra
        E.temp_hp(c, amt)
        ev.append({"t": "c_heal", "u": u["id"], "roll": r, "amount": amt, "temp": True, "label": sp["name"]})
        return True, ""
    if kind == "stabilize":
        t = tgt[0]
        tc = char_of(table, t)
        if tc and tc["hp"] <= 0 and E.stabilize(tc):
            ev.append({"t": "c_text", "text": "%s is stable." % t["name"]})
        return True, ""
    if kind == "cleanse":
        t = tgt[0]
        for k in f["ends"]:
            rm_cond(table, t, k, ev)
        return True, ""
    if kind == "teleport":
        if not point or tuple(point) not in [(x, y) for x in range(C["grid"]["w"]) for y in range(C["grid"]["h"])]:
            return False, "Pick a spot."
        if max(abs(point[0] - u["x"]), abs(point[1] - u["y"])) * SQ > rng_ft or unit_at(C, *point) or \
                tile(C, *point) == "block":
            return False, "You can't teleport there."
        ev.append({"t": "c_move", "u": u["id"], "path": [(u["x"], u["y"]), tuple(point)], "teleport": True})
        u["x"], u["y"] = point
        return True, ""
    if kind == "mark":
        t = tgt[0]
        add_eff(table, u, {"id": "hunters-mark-on", "on": t["id"], "conc_by": u["id"]})
        ev.append({"t": "c_cond", "u": t["id"], "cond": "marked", "on": True})
        return True, ""
    if kind == "buff":
        n = f.get("n", 1) + f.get("n_per", 0) * extra
        for t in tgt[:n]:
            e = {"id": f["fx"], "by": u["id"], "src": sid}
            if f.get("conc"):
                e["conc_by"] = u["id"]
            if f["fx"] == "shield-of-faith":
                e["ac"] = 2
            if f["fx"] == "mage-armor":
                e["lasts"] = "long"
            if f["fx"] == "aid":
                e["max_hp"] = 5 + 5 * max(0, (slot or 2) - 2)
                e["lasts"] = "long"
                tc = char_of(table, t)
                if tc:
                    tc["hp"] += e["max_hp"]
            if f["fx"] == "ensnaring-strike":
                e["armed"] = True
            if f["fx"] == "longstrider":
                e["speed"] = 10
                e["lasts"] = "long"
            if f["fx"] == "expeditious":
                u["mv"] = u.get("mv", 0) - speed_of(table, u)
            if f["fx"] == "sanctuary":
                e["save_dc"] = dc
            add_eff(table, t, e)
            if f["fx"] == "invisible":
                add_cond(table, t, "invisible", "conc:" + u["id"], ev)
            ev.append({"t": "c_cond", "u": t["id"], "cond": f["fx"], "on": True})
        return True, ""
    return True, ""


def drop_conc_named(table, spell, u, ev):
    c = char_of(table, u)
    for v in table["combat"]["units"].values():
        vc = char_of(table, v)
        if vc and vc.get("conc", {}).get("spell") == spell:
            drop_conc(table, v, ev)


def spell_attack(table, u, t, name, bonus, expr, dtype, melee, rng, ev, f, add=0, potent=False):
    c = char_of(table, u)
    net, why = attack_adv(table, u, t, not melee, rng, spell=True)
    roll = dice.d20(net, rng, luck=c["species"] == "halfling")
    extra = []
    if E.effect(c, "bless"):
        b = dice.roll("1d4", rng); extra.append({"name": "Bless", "roll": b})
    total = roll["v"] + bonus + sum(x["roll"]["total"] for x in extra)
    crit = roll["v"] == 20 or (roll["v"] != 1 and auto_crit(table, u, t))
    hit = roll["v"] != 1 and (crit or total >= ac_of(table, t))
    rm_eff(table, t, "guided")
    out = {"t": "c_attack", "u": u["id"], "target": t["id"], "weapon": name, "d20": roll, "mod": bonus,
           "extra": extra, "total": total, "ac": ac_of(table, t), "hit": hit, "crit": crit, "adv": net, "why": why,
           "ranged": not melee, "spell": True, "dtype": dtype}
    if not hit:
        ev.append(out)
        if f.get("miss_half"):
            r = dice.roll(expr, rng)
            ev.append({"t": "c_roll", "u": u["id"], "label": name + " (splash)", "roll": r})
            hit_target(table, u, t, [(r["total"] // 2, dtype)], False, ev, name, rng=rng)
        elif potent:
            r = dice.roll(expr, rng)
            ev.append({"t": "c_roll", "u": u["id"], "label": name + " (Potent Cantrip)", "roll": r})
            hit_target(table, u, t, [(r["total"] // 2, dtype)], False, ev, name, rng=rng)
        return out
    r = dice.roll(expr, rng, crit=crit)
    out["dmg"] = [{"name": name, "roll": r, "mod": add}]
    ev.append(out)
    hit_target(table, u, t, [(r["total"] + add, dtype)], crit, ev, name, rng=rng)
    if alive(table, t):
        if f.get("slow"):
            t["slowed"] = f["slow"]
        if f.get("no_oa"):
            t["no_oa"] = True
        if f.get("mark_adv"):
            add_eff(table, t, {"id": "guided"})
        if f.get("no_heal"):
            add_eff(table, t, {"id": "no-heal", "no_heal": True})
            C = table["combat"]
            C["timers"].append({"unit": t["id"], "kind": "eff", "id": "no-heal", "who": u["id"], "at": "end", "n": 2})
        for rd in f.get("rider", []):
            apply_rider(table, u, t, rd, ev)
        if f.get("later"):
            add_eff(table, t, {"id": "acid-later", "dmg": f["later"], "type": dtype, "by": u["id"]})
    return out


# ------------------------------------------------------------------------------------------------ turns
def current(table):
    C = table["combat"]
    if C["phase"] != "fight" or C["turn"] < 0:
        return None
    return C["units"][C["order"][C["turn"]]]


def run_timers(table, who, at, rng, ev):
    C = table["combat"]
    keep = []
    for tm in C["timers"]:
        if tm["who"] != who or tm["at"] != at:
            keep.append(tm)
            continue
        u = C["units"].get(tm["unit"])
        if not u or not alive(table, u):
            continue
        if tm.get("repeat"):
            rp = tm["repeat"]
            sv = save_any(table, u, rp["abil"], rp["dc"], rng)
            ev.append(dict(sv, t="c_save", u=u["id"], label="Shake off %s" % tm["id"], dc=rp["dc"]))
            tm["left"] = tm.get("left", 10) - 1
            if sv["success"] or tm["left"] <= 0:
                rm_cond(table, u, tm["id"], ev)
                continue
            keep.append(tm)
            continue
        tm["n"] -= 1
        if tm["n"] > 0:
            keep.append(tm)
            continue
        if tm["kind"] == "cond":
            if tm.get("then") == "sleep" and has(table, u, tm["id"]):
                sv = save_any(table, u, tm["abil"], tm["dc"], rng, spell=True)
                ev.append(dict(sv, t="c_save", u=u["id"], label="Sleep (Wis)", dc=tm["dc"]))
                rm_cond(table, u, tm["id"], ev)
                if not sv["success"]:
                    add_cond(table, u, "unconscious", "sleep", ev)
                    ev.append({"t": "c_text", "text": "%s falls fast asleep." % u["name"]})
                continue
            rm_cond(table, u, tm["id"], ev)
        else:
            rm_eff(table, u, tm["id"])
            if tm["id"] == "shield":
                ev.append({"t": "c_text", "text": "%s's Shield fades." % u["name"]})
    C["timers"] = keep


def next_turn(table, rng, ev):
    """End the current turn and start the next. Runs monster turns (and absent heroes on autopilot) until it's a
    present hero's turn, someone must roll a save, or the fight ends."""
    C = table["combat"]
    guard = 0
    while C["phase"] == "fight":
        guard += 1
        if guard > 200:
            break
        cur = current(table)
        if cur:
            end_turn_effects(table, cur, rng, ev)
            if check_end(table, ev):
                return
        C["turn"] += 1
        if C["turn"] >= len(C["order"]):
            C["turn"] = 0
            C["round"] += 1
            ev.append({"t": "c_round", "round": C["round"]})
        u = current(table)
        if not alive(table, u):
            continue
        start_turn_effects(table, u, rng, ev)
        if check_end(table, ev):
            return
        if not alive(table, u):
            continue
        ev.append({"t": "c_turn", "u": u["id"], "name": u["name"], "round": C["round"]})
        if u.get("skip"):
            u["skip"] = False
            ev.append({"t": "c_text", "text": "%s loses its turn." % u["name"]})
            continue
        if u["side"] == "foe":
            if has(table, u, "unconscious") or any(has(table, u, k) for k in ("paralyzed", "stunned", "incapacitated")):
                continue
            res = monster_turn(table, u, rng, ev)
            if res == "wait":
                return
            if check_end(table, ev):
                return
            continue
        c = char_of(table, u)
        if c["hp"] <= 0:
            if c["death"].get("stable"):
                continue
            C["need"] = {"kind": "death", "u": u["id"]}
            if table.get("_auto_pc", lambda x: False)(u):
                death_roll(table, u, rng, ev)
                continue
            return
        if any(has(table, u, k) for k in ("paralyzed", "stunned", "unconscious", "incapacitated")):
            ev.append({"t": "c_text", "text": "%s can't act this turn." % u["name"]})
            continue
        if table.get("_auto_pc", lambda x: False)(u):
            pc_ai_turn(table, u, rng, ev)
            if check_end(table, ev):
                return
            continue
        return


def start_turn_effects(table, u, rng, ev):
    u.update(mv=0, act=False, bon=False, rx=False, sneak_used=False, savage_used=False, colossus=False,
             frenzy=False, cleave=False, dodge=False, dis=False, slot_cast=False, reckless=False,
             reckless_turn=False, steady=False, no_oa=False, slowed=0, surge_used=False)
    C = table["combat"]
    run_timers(table, u["id"], "start", rng, ev)
    if not u.get("pc"):
        M = R.MONSTERS[u["mid"]]
        for a in M["actions"]:
            if a.get("recharge") and u["recharge"].get(a["name"]) is False:
                r = dice.roll("1d6", rng)
                if r["total"] >= a["recharge"]:
                    u["recharge"][a["name"]] = True
                    ev.append({"t": "c_text", "text": "%s's %s is ready again!" % (u["name"], a["name"])})
    for e in list(effects(table, u)):
        if e["id"] == "ensnared":
            r = dice.roll(e.get("dmg", "1d6"), rng)
            ev.append({"t": "c_roll", "u": u["id"], "label": "Ensnaring vines", "roll": r})
            hit_target(table, None, u, [(r["total"], "piercing")], False, ev, "vines", rng=rng)
    c = char_of(table, u)
    if c and R.has_effect(c, "rage"):
        if not u.get("rage_kept") and not u.get("rage_new"):
            E.remove_effect(c, "rage")
            ev.append({"t": "c_text", "text": "%s's Rage fades." % u["name"]})
        u["rage_kept"] = False
        u["rage_new"] = False


def end_turn_effects(table, u, rng, ev):
    run_timers(table, u["id"], "end", rng, ev)
    for e in list(effects(table, u)):
        if e["id"] == "acid-later":
            r = dice.roll(e["dmg"], rng)
            ev.append({"t": "c_roll", "u": u["id"], "label": "Acid", "roll": r})
            hit_target(table, None, u, [(r["total"], e["type"])], False, ev, "acid", rng=rng)
            rm_eff(table, u, "acid-later")
    rm_eff(table, u, "vex") if False else None
    # Bless/Bane etc. are tied to concentration; Rage is checked at the start of the next turn
    u["hidden"] = u.get("hidden") and not u.get("attacked")


def check_end(table, ev):
    """Victory when no foe is still standing (dead, fled or asleep); defeat when no hero is conscious."""
    C = table["combat"]
    foes = [u for u in C["units"].values() if u["side"] == "foe"]
    party = [u for u in C["units"].values() if u["side"] == "party"]
    foes_left = [u for u in foes if alive(table, u) and not (has(table, u, "unconscious"))]
    heroes_up = [u for u in party if up(table, u)]
    if not foes_left:
        finish(table, "won", ev)
        return True
    if not heroes_up:
        finish(table, "lost", ev)
        return True
    return False


def finish(table, result, ev, note=""):
    C = table["combat"]
    if C["phase"] == "over":
        return
    C["phase"] = "over"
    C["result"] = result
    C["need"] = None
    beaten = [u for u in C["units"].values() if u["side"] == "foe" and (
        u["hp"] <= 0 or u.get("fled") or has(table, u, "unconscious") or result in ("peace", "won"))]
    xp = sum(u["xp"] for u in beaten) if result in ("won", "peace") else 0
    C["xp"] = xp
    ev.append({"t": "c_end", "result": result, "xp": xp, "rounds": C["round"], "note": note,
               "beaten": [u["name"] for u in beaten]})


def death_roll(table, u, rng, ev):
    C = table["combat"]
    c = char_of(table, u)
    r = E.death_save(c, rng)
    ev.append({"t": "c_death", "u": u["id"], "d20": r["d20"], "result": r["result"], "s": c["death"].get("s", 0),
               "f": c["death"].get("f", 0), "stable": bool(r.get("stable")), "dead": bool(r.get("dead")),
               "up": bool(r.get("up"))})
    if r.get("up"):
        ev.append({"t": "c_heal", "u": u["id"], "amount": 1, "hp": c["hp"], "max": R.derive(c)["hp_max"],
                   "label": "Natural 20!"})
    C["need"] = None


# ------------------------------------------------------------------------------------------------ hero actions
def pc_action(table, u, act, data, rng, ev):
    """Do one thing on a hero's turn. Returns (ok, message). `act` names the action."""
    C = table["combat"]
    c = char_of(table, u)
    d = R.derive(c)
    if act == "move":
        to = data.get("to")
        if not (isinstance(to, (list, tuple)) and len(to) == 2):
            return False, "Pick a square."
        ok = move(table, u, (int(to[0]), int(to[1])), rng, ev)
        return (True, "") if ok else (False, "You can't get there this turn.")
    if act == "attack":
        if u.get("act") and not u.get("attacks_left"):
            return False, "You've used your Action."
        atk = next((a for a in d["attacks"] if a["id"] == data.get("weapon")), None)
        t = C["units"].get(data.get("target"))
        if not atk or not t or t["side"] == u["side"] or not alive(table, t):
            return False, "Pick a weapon and an enemy."
        dd = dist(u, t)
        reach = atk["reach"] // SQ
        if atk.get("ranged") or (atk.get("thrown") and dd > reach):
            rmax = (atk.get("range") or [0, 0])[1]
            if dd * SQ > rmax:
                return False, "%s is out of range." % t["name"]
            if not line_clear(C, u, t):
                return False, "Something's in the way."
        elif dd > reach:
            return False, "%s is out of reach. Move closer first." % t["name"]
        if data.get("reckless") and c["cls"] == "barbarian" and c["level"] >= 2 and not u.get("act"):
            u["reckless_turn"] = True
            u["reckless"] = True
        if not u.get("act"):
            u["act"] = True
            u["attacks_left"] = 0
        else:
            u["attacks_left"] -= 1
        if sanctuary_blocks(table, u, t, rng, ev):
            return True, ""
        pc_attack(table, u, t, atk, rng, ev, opts={"giant": data.get("giant")})
        u["attacked"] = True
        if has(table, u, "invisible"):
            rm_cond(table, u, "invisible", ev)
            drop_conc_named(table, "invisible", u, ev)
        return True, ""
    if act == "cast":
        ok, msg = cast(table, u, data.get("spell"), data.get("slot"), data.get("targets") or [], data.get("point"),
                       rng, ev, data.get("opt"))
        return ok, msg
    if act in ("dash", "dodge", "disengage", "hide") or act.startswith("cunning-"):
        bonus = act.startswith("cunning-")
        base = act.replace("cunning-", "")
        if bonus:
            if c["cls"] != "rogue" or c["level"] < 2 or base not in ("dash", "disengage", "hide"):
                return False, "You can't do that as a Bonus Action."
            if u.get("bon"):
                return False, "You've used your Bonus Action."
            u["bon"] = True
        else:
            if u.get("act"):
                return False, "You've used your Action."
            u["act"] = True
        if base == "dash":
            u["mv"] = u.get("mv", 0) - speed_of(table, u)
        elif base == "dodge":
            u["dodge"] = True
        elif base == "disengage":
            u["dis"] = True
        elif base == "hide":
            r = E.d20_test(c, "skill", "stealth", rng=rng)
            pp = max([passive_perception(table, e) for e in enemies(table, u)] or [10])
            ok = r["total"] >= max(15, pp) if False else r["total"] >= pp
            ev.append({"t": "c_check", "u": u["id"], "label": "Stealth (hide)", "d20": r["d20"], "mod": r["mod"],
                       "total": r["total"], "dc": pp, "success": ok})
            u["hidden"] = ok
            return True, ""
        ev.append({"t": "c_text", "text": "%s %s." % (u["name"], {"dash": "dashes", "dodge": "takes the Dodge action",
                                                               "disengage": "disengages"}[base])})
        return True, ""
    if act == "second-wind":
        if c["cls"] != "fighter" or c["uses"].get("second-wind", 0) < 1 or u.get("bon"):
            return False, "Second Wind isn't available."
        u["bon"] = True
        c["uses"]["second-wind"] -= 1
        r = dice.roll("1d10", rng)
        got = E.heal(c, r["total"] + c["level"])
        ev.append({"t": "c_heal", "u": u["id"], "roll": r, "amount": got, "hp": c["hp"], "max": d["hp_max"],
                   "label": "Second Wind"})
        return True, ""
    if act == "rage":
        if c["cls"] != "barbarian" or c["uses"].get("rage", 0) < 1 or u.get("bon") or R.has_effect(c, "rage"):
            return False, "You can't rage now."
        arm = R.ITEMS.get(c["equip"].get("armor") or "", {})
        if arm.get("cat") == "heavy":
            return False, "Not in heavy armour."
        u["bon"] = True
        c["uses"]["rage"] -= 1
        E.add_effect(c, {"id": "rage"})
        drop_conc(table, u, ev)
        u["rage_new"] = True
        ev.append({"t": "c_cond", "u": u["id"], "cond": "rage", "on": True})
        ev.append({"t": "c_text", "text": "%s flies into a Rage!" % u["name"]})
        return True, ""
    if act == "action-surge":
        if c["cls"] != "fighter" or c["level"] < 2 or c["uses"].get("action-surge", 0) < 1 or u.get("surge_used"):
            return False, "Action Surge isn't available."
        if not u.get("act"):
            return False, "Use your Action first."
        c["uses"]["action-surge"] -= 1
        u["surge_used"] = True
        u["act"] = False
        u["attacks_left"] = 0
        ev.append({"t": "c_text", "text": "%s surges into action!" % u["name"]})
        return True, ""
    if act == "steady-aim":
        if c["cls"] != "rogue" or c["level"] < 3 or u.get("bon") or u.get("mv", 0) > 0:
            return False, "Steady Aim needs your Bonus Action and no movement this turn."
        u["bon"] = True
        u["steady"] = True
        u["mv"] = speed_of(table, u)
        return True, ""
    if act == "potion":
        iid = data.get("item")
        t = C["units"].get(data.get("target")) or u
        if u.get("bon"):
            return False, "Drinking a potion takes your Bonus Action."
        if t["id"] != u["id"] and (not t.get("pc") or dist(u, t) > 1):
            return False, "Stand next to them to give them a potion."
        try:
            r = E.use_potion(c, iid, target=char_of(table, t), rng=rng)
        except ValueError:
            return False, "You don't have that."
        u["bon"] = True
        tc = char_of(table, t)
        ev.append({"t": "c_heal", "u": t["id"], "roll": r["roll"], "amount": r["gain"], "hp": tc["hp"],
                   "max": R.derive(tc)["hp_max"], "label": R.item_name(iid)})
        return True, ""
    if act == "channel":
        if c["cls"] != "cleric" or c["level"] < 2 or c["uses"].get("channel-divinity", 0) < 1 or u.get("act"):
            return False, "Channel Divinity isn't available."
        mode = data.get("mode")
        wis = d["mod"]["wis"]
        dc = d["spell"]["dc"]
        if mode == "turn":
            u["act"] = True
            c["uses"]["channel-divinity"] -= 1
            ev.append({"t": "c_text", "text": "%s presents a holy symbol: Turn Undead!" % u["name"]})
            for e in enemies(table, u):
                if not e.get("pc") and "Undead" in R.MONSTERS[e["mid"]]["type"] and dist(u, e) <= 6:
                    sv = save_any(table, e, "wis", dc, rng)
                    ev.append(dict(sv, t="c_save", u=e["id"], label="Turn Undead (Wis)", dc=dc))
                    if not sv["success"]:
                        add_cond(table, e, "frightened", "turn", ev)
                        add_cond(table, e, "incapacitated", "turn", ev)
                        e["turned"] = True
            return True, ""
        t = C["units"].get(data.get("target"))
        if mode in ("spark-heal", "spark-harm"):
            if not t or dist(u, t) > 6 or t["id"] == u["id"]:
                return False, "Pick someone else within 30 ft."
            u["act"] = True
            c["uses"]["channel-divinity"] -= 1
            r = dice.roll("1d8", rng)
            amt = r["total"] + wis
            if mode == "spark-heal" and t.get("pc"):
                got = E.heal(char_of(table, t), amt)
                tc = char_of(table, t)
                ev.append({"t": "c_heal", "u": t["id"], "roll": r, "amount": got, "hp": tc["hp"],
                           "max": R.derive(tc)["hp_max"], "label": "Divine Spark"})
            else:
                ev.append({"t": "c_roll", "u": u["id"], "label": "Divine Spark", "roll": r})
                sv = save_any(table, t, "con", dc, rng)
                ev.append(dict(sv, t="c_save", u=t["id"], label="Divine Spark (Con)", dc=dc))
                if not sv["success"]:
                    hit_target(table, u, t, [(amt, "radiant")], False, ev, "Divine Spark", rng=rng)
                else:
                    hit_target(table, u, t, [(amt // 2, "radiant")], False, ev, "Divine Spark", rng=rng)
            return True, ""
        if mode == "preserve" and c["level"] >= 3:
            u["act"] = True
            c["uses"]["channel-divinity"] -= 1
            pool = 5 * c["level"]
            hurt = sorted([v for v in [u] + allies(table, u) if v.get("pc") and dist(u, v) <= 6],
                          key=lambda v: char_of(table, v)["hp"])
            for v in hurt:
                vc = char_of(table, v)
                cap = R.derive(vc)["hp_max"] // 2
                if vc["hp"] >= cap or pool <= 0:
                    continue
                give = min(pool, cap - vc["hp"])
                got = E.heal(vc, give)
                pool -= got
                ev.append({"t": "c_heal", "u": v["id"], "amount": got, "hp": vc["hp"], "max": R.derive(vc)["hp_max"],
                           "label": "Preserve Life"})
            return True, ""
        return False, "Choose Divine Spark or Turn Undead."
    if act == "breath":
        if c["species"] != "dragonborn" or c["uses"].get("breath", 0) < 1 or u.get("act"):
            return False, "Breath Weapon isn't available."
        shape = "cone" if data.get("shape") != "line" else "line"
        point = data.get("point")
        if not point:
            return False, "Pick a direction."
        u["act"] = True
        c["uses"]["breath"] -= 1
        dtype = R.DRAGONS[c["species_opt"]["dragon"]]
        sq = area_squares(C, u, shape, 15 if shape == "cone" else 30, tuple(point))
        ev.append({"t": "c_area", "u": u["id"], "squares": sorted(sq), "spell": "breath"})
        hit = units_in(table, sq, exclude=[u["id"]])
        dc = 8 + d["mod"]["con"] + d["pb"]
        save_damage(table, u, hit, "dex", dc, "1d10", dtype, True, rng, ev, "Breath Weapon", spell=False)
        return True, ""
    if act == "adrenaline":
        if c["species"] != "orc" or c["uses"].get("adrenaline", 0) < 1 or u.get("bon"):
            return False, "Adrenaline Rush isn't available."
        u["bon"] = True
        c["uses"]["adrenaline"] -= 1
        u["mv"] = u.get("mv", 0) - speed_of(table, u)
        E.temp_hp(c, d["pb"])
        ev.append({"t": "c_text", "text": "%s surges forward! (+%d temporary HP)" % (u["name"], d["pb"])})
        return True, ""
    if act == "jaunt":
        if not (c["species"] == "goliath" and c["species_opt"].get("giant") == "cloud") or \
                c["uses"].get("giant", 0) < 1 or u.get("bon"):
            return False, "Cloud's Jaunt isn't available."
        p = data.get("point")
        if not p or max(abs(p[0] - u["x"]), abs(p[1] - u["y"])) > 6 or unit_at(C, *p) or tile(C, *p) == "block":
            return False, "You can't teleport there."
        u["bon"] = True
        c["uses"]["giant"] -= 1
        ev.append({"t": "c_move", "u": u["id"], "path": [(u["x"], u["y"]), tuple(p)], "teleport": True})
        u["x"], u["y"] = p
        return True, ""
    if act == "spiritual":
        if not R.has_effect(c, "spiritual-weapon") or u.get("bon"):
            return False, "No spiritual weapon to command."
        t = C["units"].get(data.get("target"))
        if not t or t["side"] == u["side"] or dist(u, t) > 12:
            return False, "Pick an enemy within 60 ft."
        u["bon"] = True
        eff = E.effect(c, "spiritual-weapon")
        slot = eff.get("slot") or 2
        spell_attack(table, u, t, "Spiritual Weapon", d["spell"]["attack"], S.scaled("1d8", "1d8", slot - 2), "force",
                     True, rng, ev, {}, d["mod"][d["spell"]["abil"]])
        return True, ""
    if act == "stand":
        if not has(table, u, "prone"):
            return False, "You're already standing."
        cost = speed_of(table, u) // 2
        if u.get("mv", 0) + cost > speed_of(table, u):
            return False, "Not enough movement left to stand."
        u["mv"] = u.get("mv", 0) + cost
        rm_cond(table, u, "prone", ev)
        return True, ""
    if act == "drop-conc":
        drop_conc(table, u, ev)
        return True, ""
    if act == "end":
        next_turn(table, rng, ev)
        return True, ""
    return False, "Unknown action."


def player_roll(table, u, rng, ev):
    """A player tapped the dice for something the fight is waiting on (a death save or a saving throw).
    Returns (ok, message)."""
    C = table["combat"]
    nd = C.get("need")
    if not nd:
        return False, "Nothing to roll right now."
    if nd["kind"] == "death" and nd["u"] == u["id"]:
        death_roll(table, u, rng, ev)
        c = char_of(table, u)
        if c["hp"] <= 0 or c.get("dead"):
            next_turn(table, rng, ev)
        return True, ""
    if nd["kind"] == "save" and u["id"] in nd["targets"]:
        pc_save(table, u, rng, ev)
        if not C.get("need") and C["phase"] == "fight" and not check_end(table, ev):
            next_turn(table, rng, ev)
        return True, ""
    return False, "Not your roll."


def sanctuary_blocks(table, a, t, rng, ev):
    e = next((x for x in effects(table, t) if x["id"] == "sanctuary"), None)
    if not e:
        return False
    sv = save_any(table, a, "wis", e.get("save_dc", 13), rng)
    ev.append(dict(sv, t="c_save", u=a["id"], label="Sanctuary (Wis)", dc=e.get("save_dc", 13)))
    if not sv["success"]:
        ev.append({"t": "c_text", "text": "%s can't bring itself to attack %s." % (a["name"], t["name"])})
        return True
    return False


# ------------------------------------------------------------------------------------------------ monster AI
def monster_turn(table, m, rng, ev):
    """The monster's whole turn: maybe flee, pick a target, move, attack. Always takes the rolls on screen."""
    C = table["combat"]
    M = R.MONSTERS[m["mid"]]
    if m.get("turned"):
        far = farthest_square(table, m)
        if far:
            move(table, m, far, rng, ev)
        return "done"
    targets = [p for p in enemies(table, m) if up(table, p)]
    if not targets:
        return "done"
    # morale: living things run when badly hurt and their side is losing
    if not any(k in M["type"] for k in ("Undead", "Construct", "Ooze", "Elemental")) and m["hp"] <= m["hp_max"] / 4:
        mates = [u for u in C["units"].values() if u["side"] == "foe"]
        down = [u for u in mates if not alive(table, u)]
        if len(down) * 2 >= len(mates) and rng.random() < 0.6:
            m["fled"] = True
            ev.append({"t": "c_flee", "u": m["id"], "name": m["name"]})
            return "done"
    melee_acts = [a for a in M["actions"] if a.get("attack") and a["attack"]["kind"] in ("melee", "both")]
    ranged_acts = [a for a in M["actions"] if a.get("attack") and a["attack"]["kind"] in ("ranged", "both")
                   and a["attack"].get("range")]
    save_acts = [a for a in M["actions"] if a.get("save") and a["save"].get("dmg") and
                 (not a.get("recharge") or m["recharge"].get(a["name"], True))]

    def score(p):
        c = char_of(table, p)
        return dist(m, p) * 10 + (c["hp"] if c else 0) * 0.5 + (5 if p.get("hidden") or has(table, p, "invisible")
                                                               else 0) + rng.random() * 6
    targets.sort(key=score)
    tgt = targets[0]
    # breath weapons and other area attacks first, if they'd catch a hero
    for a in save_acts:
        sv = a["save"]
        area = sv.get("area")
        if not area:
            continue
        if dist(m, tgt) * SQ > area["size"] + 10:
            continue
        sq = area_squares(C, m, area["shape"], area["size"], (tgt["x"], tgt["y"]))
        hit = [u for u in units_in(table, sq, exclude=[m["id"]]) if u["side"] != m["side"]]
        if hit:
            if a.get("recharge"):
                m["recharge"][a["name"]] = False
            ev.append({"t": "c_text", "text": "%s uses %s!" % (m["name"], a["name"])})
            ev.append({"t": "c_area", "u": m["id"], "squares": sorted(sq), "spell": a["name"]})
            dm = sv["dmg"][0]
            r = dice.roll(dm["dice"], rng) if dice.valid(dm["dice"]) else {"total": dm["avg"], "dice": []}
            ev.append({"t": "c_roll", "u": m["id"], "label": a["name"], "roll": r})
            C["need"] = {"kind": "save", "by": m["id"], "label": a["name"], "abil": sv["ability"], "dc": sv["dc"],
                         "dmg": r["total"], "type": dm["type"], "half": bool(sv.get("half")),
                         "riders": sv.get("rider", []), "targets": [h["id"] for h in hit], "done": []}
            # heroes roll their own saves; anyone on autopilot rolls at once
            for h in hit:
                if not h.get("pc") or table.get("_auto_pc", lambda x: False)(h):
                    pc_save(table, h, rng, ev)
            if C.get("need"):
                return "wait"
            return "done"
    adjacent = [p for p in targets if dist(m, p) <= reach_of(table, m)]
    prefer_range = bool(ranged_acts) and (not melee_acts or (not adjacent and dice.avg(
        ranged_acts[0]["attack"]["dmg"][0]["dice"]) >= dice.avg(melee_acts[0]["attack"]["dmg"][0]["dice"]) - 1))
    if prefer_range and not adjacent:
        visible = [p for p in targets if line_clear(C, m, p) and dist(m, p) * SQ <= ranged_acts[0]["attack"]["range"][1]]
        if visible:
            tgt = sorted(visible, key=score)[0]
            do_attacks(table, m, tgt, ranged_acts, rng, ev)
            nimble(table, m, rng, ev)
            return "done"
    if not adjacent and melee_acts:
        # move next to the target
        opts = reachable(table, m)
        best, bd = None, 999
        for (x, y), (cost, path) in opts.items():
            dd = max(abs(x - tgt["x"]), abs(y - tgt["y"]))
            if dd < bd or (dd == bd and best and cost < opts[best][0]):
                best, bd = (x, y), dd
        if best and best != (m["x"], m["y"]):
            move(table, m, best, rng, ev)
        if not alive(table, m) or not up(table, m):
            return "done"
        adjacent = [p for p in enemies(table, m) if up(table, p) and dist(m, p) <= reach_of(table, m)]
        if not adjacent:
            if ranged_acts:
                visible = [p for p in targets if line_clear(C, m, p)]
                if visible:
                    do_attacks(table, m, sorted(visible, key=score)[0], ranged_acts, rng, ev)
            return "done"
        tgt = sorted(adjacent, key=score)[0]
    elif adjacent:
        tgt = sorted(adjacent, key=score)[0]
    if melee_acts and dist(m, tgt) <= reach_of(table, m):
        do_attacks(table, m, tgt, melee_acts, rng, ev)
    elif ranged_acts:
        do_attacks(table, m, tgt, ranged_acts, rng, ev)
    nimble(table, m, rng, ev)
    return "done"


def do_attacks(table, m, tgt, acts, rng, ev):
    M = R.MONSTERS[m["mid"]]
    plan = []
    for part in M.get("multi") or []:
        name = part["name"]
        if name == "any":
            plan += [acts[0]] * part["n"]
        else:
            a = next((x for x in M["actions"] if x["name"] == name and x.get("attack")), None)
            if a and a in acts:
                plan += [a] * part["n"]
            elif a:
                plan += [a] * part["n"] if dist(m, tgt) <= (a["attack"].get("reach", 5) // SQ) else []
    if not plan:
        plan = [acts[0]]
    for a in plan:
        if not up(table, tgt):
            others = [p for p in enemies(table, m) if up(table, p) and
                      (dist(m, p) <= (a["attack"].get("reach", 5) // SQ) or a["attack"].get("range"))]
            if not others:
                break
            tgt = others[0]
        monster_attack(table, m, tgt, a, rng, ev)
        if not up(table, m):
            break


def nimble(table, m, rng, ev):
    """Nimble Escape (goblins): after attacking, disengage and step back."""
    M = R.MONSTERS[m["mid"]]
    if not any(b["name"].startswith("Nimble Escape") for b in M.get("bonus", [])):
        return
    if not any(dist(m, p) <= 1 for p in enemies(table, m) if up(table, p)):
        return
    if rng.random() < 0.5:
        m["dis"] = True
        far = farthest_square(table, m)
        if far:
            move(table, m, far, rng, ev)


def farthest_square(table, m):
    opts = reachable(table, m)
    foes = [p for p in enemies(table, m) if up(table, p)]
    if not foes:
        return None
    best = max(opts, key=lambda k: min(max(abs(k[0] - p["x"]), abs(k[1] - p["y"])) for p in foes))
    return best if best != (m["x"], m["y"]) else None


# ------------------------------------------------------------------------------------------------ hero autopilot
def pc_ai_turn(table, u, rng, ev):
    """Play a hero's turn sensibly (for players who've gone quiet, and for auto-resolve)."""
    C = table["combat"]
    c = char_of(table, u)
    d = R.derive(c)
    foes = [e for e in enemies(table, u) if up(table, e)]
    if not foes:
        next_turn(table, rng, ev) if False else None
        return
    # heal a fallen friend first
    down = [p for p in allies(table, u) if p.get("pc") and char_of(table, p)["hp"] <= 0 and
            not char_of(table, p).get("dead")]
    known = R.known_spells(c)
    if down:
        for sid in ("healing-word", "cure-wounds"):
            if sid in known and E.can_cast(c, sid)[0]:
                t = down[0]
                f = S.fx(sid)
                if dist(u, t) * SQ <= f["range"] or (f["range"] <= 5 and move_next_to(table, u, t, rng, ev)):
                    ok, _ = cast(table, u, sid, None, [t["id"]], None, rng, ev)
                    if ok:
                        break
    if c["cls"] == "barbarian" and not R.has_effect(c, "rage") and c["uses"].get("rage", 0) > 0 and not u.get("bon"):
        pc_action(table, u, "rage", {}, rng, ev)
    if c["cls"] == "fighter" and c["hp"] < d["hp_max"] * 0.4 and c["uses"].get("second-wind", 0) > 0 \
            and not u.get("bon"):
        pc_action(table, u, "second-wind", {}, rng, ev)
    if not u.get("act"):
        foes.sort(key=lambda e: dist(u, e))
        tgt = foes[0]
        melee = [a for a in d["attacks"] if not a.get("ranged") and a["id"] != "unarmed"]
        ranged = [a for a in d["attacks"] if a.get("ranged") and (not a.get("ammo") or E.item_count(
            c, {"arrow": "arrows", "bolt": "bolts"}.get(a["ammo"], "arrows")) > 0)]
        dmg_cantrips = [s for s in known if (S.fx(s) or {}).get("kind") == "attack" and R.SPELLS[s]["level"] == 0
                        and not (S.fx(s) or {}).get("melee")]
        best_melee = max(melee, key=lambda a: dice.avg(a["dmg"]) if dice.valid(a["dmg"]) else 0) if melee else None
        caster = c["cls"] == "wizard" or (c["cls"] == "cleric" and not best_melee)
        if dist(u, tgt) > 1 and best_melee and not caster:
            move_next_to(table, u, tgt, rng, ev)
        if best_melee and dist(u, tgt) <= best_melee["reach"] // SQ and not caster:
            pc_action(table, u, "attack", {"weapon": best_melee["id"], "target": tgt["id"]}, rng, ev)
        elif dmg_cantrips and any(line_clear(C, u, f) for f in foes):
            vis = [f for f in foes if line_clear(C, u, f) and dist(u, f) * SQ <= S.fx(dmg_cantrips[0])["range"]]
            if not vis:
                move_next_to(table, u, foes[0], rng, ev, keep=4)
                vis = [f for f in foes if line_clear(C, u, f) and dist(u, f) * SQ <= S.fx(dmg_cantrips[0])["range"]]
            if vis:
                cast(table, u, dmg_cantrips[0], None, [vis[0]["id"]], None, rng, ev)
        elif ranged:
            a = ranged[0]
            vis = [f for f in foes if line_clear(C, u, f) and dist(u, f) * SQ <= a["range"][1]]
            if vis:
                pc_action(table, u, "attack", {"weapon": a["id"], "target": vis[0]["id"]}, rng, ev)
        elif best_melee:
            move_next_to(table, u, tgt, rng, ev)
            if dist(u, tgt) <= best_melee["reach"] // SQ:
                pc_action(table, u, "attack", {"weapon": best_melee["id"], "target": tgt["id"]}, rng, ev)
        else:
            pc_action(table, u, "dodge", {}, rng, ev)


def move_next_to(table, u, t, rng, ev, keep=1):
    opts = reachable(table, u)
    best, bd = None, 999
    for (x, y), (cost, _) in opts.items():
        dd = max(abs(x - t["x"]), abs(y - t["y"]))
        score = abs(dd - keep)
        if score < bd:
            best, bd = (x, y), score
    if best and best != (u["x"], u["y"]):
        move(table, u, best, rng, ev)
    return dist(u, t) <= keep


def auto_resolve(table, rng, ev):
    """Fight it out at once with everyone on autopilot (only offered for trivial fights)."""
    C = table["combat"]
    ev.append({"t": "c_text", "text": "Auto-resolving the fight..."})
    for u in C["units"].values():
        if u["init"] is None:
            c = char_of(table, u)
            u["init"] = E.initiative(c, rng)["total"]
    saved = table.get("_auto_pc")
    table["_auto_pc"] = lambda x: True
    if C["phase"] == "init":
        begin(table, rng, ev)
    else:
        next_turn(table, rng, ev)
    guard = 0
    while C["phase"] == "fight" and guard < 60:
        guard += 1
        cur = current(table)
        if cur and cur.get("pc"):
            c = char_of(table, cur)
            if c["hp"] <= 0 and not c["death"].get("stable") and not c.get("dead"):
                death_roll(table, cur, rng, ev)
            elif c["hp"] > 0:
                pc_ai_turn(table, cur, rng, ev)
        if C.get("need") and C["need"].get("kind") == "save":
            resolve_pending_saves(table, rng, ev, auto=True)
        if C["phase"] == "fight":
            next_turn(table, rng, ev)
    table["_auto_pc"] = saved
    if C["phase"] == "fight":
        finish(table, "won" if not [u for u in C["units"].values() if u["side"] == "foe" and up(table, u)] else "lost",
               ev)


def pc_save(table, u, rng, ev):
    """Roll one target's save against the monster effect waiting in C['need'] and apply the result."""
    C = table["combat"]
    nd = C.get("need")
    if not nd or nd["kind"] != "save" or u["id"] not in nd["targets"] or u["id"] in nd["done"]:
        return False
    nd["done"].append(u["id"])
    src = C["units"].get(nd["by"])
    sv = save_any(table, u, nd["abil"], nd["dc"], rng, vs=(nd["riders"] or [None])[0])
    ev.append(dict(sv, t="c_save", u=u["id"], label="%s (%s)" % (nd["label"], R.ABIL_NAME[nd["abil"]][:3]),
                   dc=nd["dc"]))
    amt = nd["dmg"] or 0
    if sv["success"]:
        amt = amt // 2 if nd["half"] else 0
    if amt > 0 and alive(table, u):
        hit_target(table, src, u, [(amt, nd["type"])], False, ev, nd["label"], rng=rng)
    if not sv["success"]:
        for rd in nd["riders"]:
            add_cond(table, u, rd, nd["label"], ev)
    if all(t in nd["done"] for t in nd["targets"]):
        C["need"] = None
    return True


def resolve_pending_saves(table, rng, ev, auto=False):
    """Roll every save still waiting (for heroes whose players are away, or auto-resolve)."""
    C = table["combat"]
    nd = C.get("need")
    if not nd or nd["kind"] != "save":
        return
    for tid in list(nd["targets"]):
        if tid not in nd["done"]:
            pc_save(table, C["units"][tid], rng, ev)


def after_combat(table, hardcore, rng, ev):
    """Tidy up: recover ammunition, revive the fallen in normal mode, award XP. Returns a summary for the DM."""
    C = table["combat"]
    res = C["result"]
    party = [table["chars"][u["pc"]] for u in C["units"].values() if u.get("pc")]
    for cid, am in C["ammo"].items():
        c = table["chars"][cid]
        for iid, n in am.items():
            back = n // 2
            if back:
                E.give_item(c, iid, back)
    for cid, th in C["thrown"].items():
        c = table["chars"][cid]
        for iid, n in th.items():
            E.give_item(c, iid, n)
    fallen = []
    for c in party:
        E.clear_conditions(c, {"combat"})
        c["conditions"] = [x for x in c["conditions"] if not str(x.get("src", "")).startswith("conc:")]
        for e in list(c.get("effects", [])):
            if e["id"] in ("vex", "sapped", "guided", "hunters-mark-on", "shield", "spiritual-weapon",
                           "ensnaring-strike", "rage", "outlined", "ensnared", "acid-later", "no-heal"):
                E.remove_effect(c, e["id"])
        c.pop("conc", None)
        if c.get("dead"):
            if hardcore:
                fallen.append(c)
                continue
            c["dead"] = False
            c["death"] = {"s": 0, "f": 0, "stable": False}
            c["hp"] = 1
            E.remove_condition(c, "unconscious")
            c["exhaustion"] = min(5, c.get("exhaustion", 0) + 1)
            ev.append({"t": "c_text", "text": "%s is pulled back from the brink: 1 HP and a level of Exhaustion."
                       % c["name"]})
        elif c["hp"] <= 0:
            if res == "lost" and hardcore:
                while not c.get("dead") and not c["death"].get("stable") and c["hp"] <= 0:
                    r = E.death_save(c, rng)
                    ev.append({"t": "c_death", "u": "p-" + c["id"], "d20": r["d20"], "result": r["result"],
                               "s": c["death"].get("s", 0), "f": c["death"].get("f", 0), "dead": bool(r.get("dead"))})
                if c.get("dead"):
                    fallen.append(c)
                    continue
            c["hp"] = 1
            c["death"] = {"s": 0, "f": 0, "stable": False}
            E.remove_condition(c, "unconscious")
            E.remove_condition(c, "prone")
    xp = C["xp"]
    living = [c for c in party if not c.get("dead")]
    each = xp // max(1, len(living)) if living else 0
    ups = []
    for c in living:
        if each:
            if E.add_xp(c, each):
                ups.append(c["name"])
    foes = [{"name": u["name"], "state": "defeated" if u["hp"] <= 0 else "fled" if u.get("fled") else
             "asleep" if has(table, u, "unconscious") else "standing"} for u in C["units"].values() if u["side"] == "foe"]
    return {"result": res, "rounds": C["round"], "xp_each": each, "fallen": [c["name"] for c in fallen],
            "fallen_ids": [c["id"] for c in fallen], "level_ups": ups, "foes": foes,
            "party": [{"name": c["name"], "hp": c["hp"], "max": R.derive(c)["hp_max"]} for c in party]}


def public(table, viewer_chars=()):
    """The combat as the browser sees it (monster HP shown as a status word, not a number)."""
    C = table.get("combat")
    if not C:
        return None
    units = []
    for u in C["units"].values():
        c = char_of(table, u)
        x = {"id": u["id"], "side": u["side"], "name": u["name"], "x": u["x"], "y": u["y"], "size": u["size"],
             "init": u["init"], "conds": conds(table, u), "fled": bool(u.get("fled")), "alive": alive(table, u),
             "up": up(table, u), "hidden": bool(u.get("hidden")), "mv": u.get("mv", 0), "act": bool(u.get("act")),
             "bon": bool(u.get("bon")), "rx": bool(u.get("rx")), "speed": speed_of(table, u),
             "effects": [e["id"] for e in effects(table, u)], "reach": reach_of(table, u)}
        if c:
            d = R.derive(c)
            x.update(pc=c["id"], hp=c["hp"], max=d["hp_max"], temp=c.get("temp_hp", 0), ac=ac_of(table, u),
                     death=c.get("death"), dead=bool(c.get("dead")), cls=c["cls"], species=c["species"],
                     look=c.get("look"))
        else:
            M = R.MONSTERS[u["mid"]]
            x.update(mid=u["mid"], status=status(u), type=M["type"], fly=u.get("fly"),
                     bar=round(max(0, u["hp"]) / max(1, u["hp_max"]), 2))
        units.append(x)
    cur = current(table)
    return {"round": C["round"], "phase": C["phase"], "order": C["order"], "turn": cur["id"] if cur else None,
            "grid": C["grid"], "units": units, "need": C.get("need"), "result": C.get("result"),
            "reason": C.get("reason"), "objective": C.get("objective"), "xp": C.get("xp"),
            "trivial": trivial(table) if C["phase"] == "init" else False}
