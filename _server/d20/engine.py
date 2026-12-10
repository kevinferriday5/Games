"""The rules engine for characters: d20 tests, damage, healing, conditions, rests, items, gold, XP and spells.

Pure functions on character dicts (see rules.build). Every random number comes from dice.Rng. The DM never
does arithmetic: it asks for a roll, a condition or an item, and these functions decide what happens.
"""
from . import dice, rules as R, spells as S

ADV_COND = {"poisoned": -1, "frightened": -1, "blinded": 0}


def _cond(c, cid):
    return any(x["id"] == cid for x in c.get("conditions", []))


def has_cond(c, cid):
    return _cond(c, cid)


def add_condition(c, cid, end=None, src=None):
    """Add a condition (no duplicates). end: None (until removed) | 'scene' | 'rest' | {'turn', 'when', 'round'}."""
    if cid == "exhaustion":
        c["exhaustion"] = min(6, c.get("exhaustion", 0) + 1)
        if c["exhaustion"] >= 6:
            kill(c, "exhaustion")
        return True
    if cid in ("charmed",) and c["species"] == "elf":
        pass  # Fey Ancestry gives Advantage on the save, not immunity
    for x in c.setdefault("conditions", []):
        if x["id"] == cid:
            if end is not None:
                x["end"] = end
            return False
    c["conditions"].append({"id": cid, "end": end, "src": src})
    if cid in ("unconscious", "paralyzed", "stunned", "petrified", "incapacitated"):
        end_conc(c, reason=cid)
    if cid == "unconscious":
        add_condition(c, "prone", src="unconscious")
    return True


def remove_condition(c, cid):
    before = len(c.get("conditions", []))
    c["conditions"] = [x for x in c.get("conditions", []) if x["id"] != cid]
    if cid == "exhaustion":
        c["exhaustion"] = max(0, c.get("exhaustion", 0) - 1)
        return True
    return len(c["conditions"]) != before


def clear_conditions(c, ends):
    """Remove every condition whose end is in `ends` (e.g. 'scene', 'combat')."""
    keep = []
    for x in c.get("conditions", []):
        e = x.get("end")
        tag = e if isinstance(e, str) else ("combat" if isinstance(e, dict) else None)
        if tag in ends:
            continue
        keep.append(x)
    c["conditions"] = keep


def incapacitated(c):
    return any(_cond(c, k) for k in ("incapacitated", "paralyzed", "stunned", "unconscious", "petrified"))


# ------------------------------------------------------------------------------------------------ effects
def add_effect(c, eff):
    c.setdefault("effects", [])
    c["effects"] = [e for e in c["effects"] if not (e["id"] == eff["id"] and e.get("by") == eff.get("by"))]
    c["effects"].append(eff)


def remove_effect(c, eid, by=None):
    before = len(c.get("effects", []))
    c["effects"] = [e for e in c.get("effects", []) if not (e["id"] == eid and (by is None or e.get("by") == by))]
    return len(c["effects"]) != before


def effect(c, eid):
    for e in c.get("effects", []):
        if e["id"] == eid:
            return e
    return None


def end_conc(c, reason=""):
    """Drop whatever this character is concentrating on. Returns the spell id that ended (the caller removes the
    effect from other creatures through conc_targets)."""
    cc = c.pop("conc", None)
    if cc:
        remove_effect(c, cc["spell"], by=c.get("id"))
    return cc


# ------------------------------------------------------------------------------------------------ d20 tests
def test_adv(c, kind, key, vs=None, extra_adv=0):
    """Advantage (+1) / Disadvantage (-1) / both (0) and the reasons, for a check or save."""
    adv, dis, why = 0, 0, []
    d = R.derive(c)
    arm = R.ITEMS.get(c["equip"].get("armor") or "", {})
    raging = R.has_effect(c, "rage")
    if kind in ("skill", "ability"):
        abil = R.SKILLS.get(key, key)
        if _cond(c, "poisoned"):
            dis += 1; why.append("poisoned")
        if _cond(c, "frightened"):
            dis += 1; why.append("frightened")
        if key == "stealth" and arm.get("stealth_dis"):
            dis += 1; why.append("noisy armour")
        if raging and abil == "str":
            adv += 1; why.append("rage")
        if key == "athletics" and c["cls"] == "fighter" and c["level"] >= 3:
            adv += 1; why.append("Remarkable Athlete")
        for iid in [it["id"] for it in c["inv"]]:
            if R.ITEMS.get(iid, {}).get("adv_skill") == key:
                adv += 1; why.append(R.item_name(iid)); break
        if arm and arm["cat"] not in R.armor_training(c) and abil in ("str", "dex"):
            dis += 1; why.append("untrained armour")
    if kind == "save":
        if key == "dex" and c["cls"] == "barbarian" and c["level"] >= 2 and not incapacitated(c):
            adv += 1; why.append("Danger Sense")
        if c["species"] == "gnome" and key in ("int", "wis", "cha"):
            adv += 1; why.append("Gnomish Cunning")
        if raging and key == "str":
            adv += 1; why.append("rage")
        if vs == "poisoned" and c["species"] == "dwarf":
            adv += 1; why.append("Dwarven Resilience")
        if vs == "frightened" and c["species"] == "halfling":
            adv += 1; why.append("Brave")
        if vs == "charmed" and c["species"] == "elf":
            adv += 1; why.append("Fey Ancestry")
        if key == "dex" and _cond(c, "restrained"):
            dis += 1; why.append("restrained")
        if arm and arm["cat"] not in R.armor_training(c) and key in ("str", "dex"):
            dis += 1; why.append("untrained armour")
    if extra_adv > 0:
        adv += 1; why.append("advantage")
    elif extra_adv < 0:
        dis += 1; why.append("disadvantage")
    net = (1 if adv else 0) - (1 if dis else 0)
    return net, why


def check_parts(c, kind, key, adv=0, vs=None):
    """What a check or save is made of, for showing before the roll: the ability it uses, each piece of the
    modifier (they add up to exactly the modifier d20_test uses), bonus dice, and advantage with its reasons."""
    d = R.derive(c)
    abil = R.SKILLS[key] if kind == "skill" else key
    parts = [{"n": abil.upper(), "v": d["mod"][abil]}]
    if kind == "skill":
        total, rank = d["skills"][key], c["skills"].get(key, 0)
        if rank:
            parts.append({"n": "Expertise" if rank == 2 else "Proficient", "v": d["pb"] * rank})
        if c.get("order") == "thaumaturge" and key in ("arcana", "religion"):
            parts.append({"n": "Thaumaturge", "v": max(1, d["mod"]["wis"])})
    elif kind == "save":
        total = d["saves"][key]
        rank = 1 if key in R.CLASSES[c["cls"]]["saves"] else 0
        if rank:
            parts.append({"n": "Proficient", "v": d["pb"]})
    else:
        total, rank = d["mod"][key], 0
    rest = total - sum(p["v"] for p in parts)
    if rest:
        parts.append({"n": "Magic items", "v": rest})
    if c.get("exhaustion"):
        parts.append({"n": "Exhaustion", "v": -2 * c["exhaustion"]})
    extra = []
    g = effect(c, "guidance")
    if kind == "skill" and g and g.get("skill") == key:
        extra.append("+1d4 Guidance")
    if kind == "save" and effect(c, "bless"):
        extra.append("+1d4 Bless")
    if kind == "save" and effect(c, "bane"):
        extra.append("−1d4 Bane")
    net, why = test_adv(c, kind, key, vs, adv)
    label = R.SKILL_NAME[key] if kind == "skill" else R.ABIL_NAME[key] + (" save" if kind == "save" else " check")
    return {"kind": kind, "key": key, "label": label, "abil": abil, "abil_name": R.ABIL_NAME[abil],
            "rank": rank, "parts": parts, "mod": sum(p["v"] for p in parts), "extra": extra, "adv": net, "why": why}


def d20_test(c, kind, key, dc=None, adv=0, vs=None, rng=None, bonus=0):
    """Roll an ability check ('skill' or 'ability'), or a saving throw ('save'). Returns a result dict the
    browser animates: d20 faces, modifier, extra dice (Bless, Guidance...), total and success."""
    rng = rng or dice.RNG
    d = R.derive(c)
    if kind == "skill":
        mod_ = d["skills"][key]
        label = R.SKILL_NAME[key]
    elif kind == "ability":
        mod_ = d["mod"][key]
        label = R.ABIL_NAME[key]
    else:
        mod_ = d["saves"][key]
        label = R.ABIL_NAME[key] + " save"
    auto_fail = kind == "save" and key in ("str", "dex") and any(
        _cond(c, k) for k in ("paralyzed", "stunned", "unconscious", "petrified"))
    net, why = test_adv(c, kind, key, vs, adv)
    roll = dice.d20(net, rng, luck=c["species"] == "halfling")
    extra = []
    ex = effect(c, "guidance")
    if kind == "skill" and ex and ex.get("skill") == key:
        r = dice.roll("1d4", rng); extra.append({"name": "Guidance", "roll": r})
        remove_effect(c, "guidance")
    if kind == "save":
        if effect(c, "bless"):
            extra.append({"name": "Bless", "roll": dice.roll("1d4", rng)})
        if effect(c, "bane"):
            r = dice.roll("1d4", rng); r["total"] = -r["total"]; extra.append({"name": "Bane", "roll": r})
    ex_total = sum(e["roll"]["total"] for e in extra)
    exh = -2 * c.get("exhaustion", 0)
    total = roll["v"] + mod_ + ex_total + exh + bonus
    out = {"kind": kind, "key": key, "label": label, "d20": roll, "mod": mod_ + exh + bonus, "extra": extra,
           "total": total, "adv": net, "why": why, "dc": dc}
    if dc is not None:
        out["success"] = (total >= dc) and not auto_fail
    if auto_fail:
        out["auto_fail"] = True
    return out


def initiative(c, rng=None):
    rng = rng or dice.RNG
    d = R.derive(c)
    adv = 1 if (c["cls"] == "fighter" and c["level"] >= 3) or any(
        R.ITEMS.get(it["id"], {}).get("init_adv") for it in c["inv"] if it["id"] == c["equip"].get("shield")) else 0
    if _cond(c, "incapacitated"):
        adv = -1
    roll = dice.d20(adv, rng, luck=c["species"] == "halfling")
    return {"d20": roll, "mod": d["init"], "total": roll["v"] + d["init"], "adv": adv}


# ------------------------------------------------------------------------------------------------ hp
def resists(c):
    out = set(c.get("resist", []))
    if R.has_effect(c, "rage"):
        out |= {"bludgeoning", "piercing", "slashing"}
    for e in c.get("effects", []):
        if e.get("resist"):
            out.add(e["resist"])
    return out


def damage(c, amount, dtype="", crit=False, rng=None, source=None):
    """Apply damage. Returns what happened: {'taken', 'resisted', 'temp', 'hp', 'down', 'dead', 'conc'}.
    'conc' is the save DC if the character was concentrating (the caller rolls it)."""
    rng = rng or dice.RNG
    amount = max(0, int(amount))
    out = {"raw": amount, "resisted": False, "temp": 0}
    if dtype and dtype in resists(c):
        amount //= 2
        out["resisted"] = True
    if c.get("dead"):
        out.update(taken=0, hp=0, dead=True)
        return out
    if c.get("temp_hp", 0) > 0 and amount > 0:
        t = min(c["temp_hp"], amount)
        c["temp_hp"] -= t
        amount -= t
        out["temp"] = t
    hp_max = R.derive(c)["hp_max"]
    out["taken"] = amount
    if amount <= 0:
        out["hp"] = c["hp"]
        return out
    if c.get("conc"):
        out["conc"] = min(30, max(10, amount // 2))
    if c["hp"] <= 0:
        # already dying: a failed death save, two on a critical hit; massive damage kills
        if amount >= hp_max:
            kill(c, "massive damage"); out["dead"] = True
        else:
            c["death"]["f"] += 2 if crit else 1
            c["death"]["stable"] = False
            if c["death"]["f"] >= 3:
                kill(c, "death saves"); out["dead"] = True
        out["hp"] = 0
        return out
    left = c["hp"] - amount
    if left <= 0:
        over = -left
        if over >= hp_max:
            c["hp"] = 0
            kill(c, "massive damage")
            out.update(hp=0, dead=True, down=True)
            return out
        if c.get("uses", {}).get("relentless", 0) > 0:
            c["uses"]["relentless"] -= 1
            c["hp"] = 1
            out.update(hp=1, relentless=True)
            return out
        c["hp"] = 0
        c["death"] = {"s": 0, "f": 0, "stable": False}
        add_condition(c, "unconscious", src="0 hp")
        remove_effect(c, "rage")
        out.update(hp=0, down=True)
        return out
    c["hp"] = left
    out["hp"] = left
    return out


def kill(c, why):
    c["hp"] = 0
    c["dead"] = True
    c["death"] = {"s": 0, "f": 3, "stable": False}
    c["dead_why"] = why
    end_conc(c, "death")


def heal(c, amount):
    """Heal. A character at 0 HP who isn't dead wakes up. Returns HP gained."""
    if c.get("dead") or amount <= 0:
        return 0
    if any(e.get("no_heal") for e in c.get("effects", [])):
        return 0
    hp_max = R.derive(c)["hp_max"]
    was = c["hp"]
    c["hp"] = min(hp_max, c["hp"] + int(amount))
    if was <= 0 and c["hp"] > 0:
        c["death"] = {"s": 0, "f": 0, "stable": False}
        remove_condition(c, "unconscious")
    return c["hp"] - was


def temp_hp(c, n):
    c["temp_hp"] = max(c.get("temp_hp", 0), int(n))   # temporary HP don't stack: keep the higher
    return c["temp_hp"]


def stabilize(c):
    if c["hp"] <= 0 and not c.get("dead"):
        c["death"] = {"s": 0, "f": 0, "stable": True}
        return True
    return False


def death_save(c, rng=None):
    """Roll a death save. Returns {'d20', 'result': 'success'|'fail'|'crit'|'fumble', 'stable', 'dead', 'up'}."""
    rng = rng or dice.RNG
    roll = dice.d20(0, rng, luck=c["species"] == "halfling")
    v = roll["v"]
    extra = []
    if effect(c, "bless"):
        b = dice.roll("1d4", rng); extra.append({"name": "Bless", "roll": b}); v += b["total"]
    d = c["death"]
    out = {"d20": roll, "extra": extra}
    if roll["v"] == 20:
        heal(c, 1)
        out.update(result="crit", up=True)
        return out
    if roll["v"] == 1:
        d["f"] += 2; out["result"] = "fumble"
    elif v >= 10:
        d["s"] += 1; out["result"] = "success"
    else:
        d["f"] += 1; out["result"] = "fail"
    if d["f"] >= 3:
        kill(c, "death saves"); out["dead"] = True
    elif d["s"] >= 3:
        d["stable"] = True; out["stable"] = True
    out["s"], out["f"] = d["s"], d["f"]
    return out


# ------------------------------------------------------------------------------------------------ rests
def short_rest(c, spend=0, rng=None):
    """Spend up to `spend` Hit Point Dice (each heals 1dHD + Con). Refills short-rest features."""
    rng = rng or dice.RNG
    d = R.derive(c)
    rolls = []
    n = max(0, min(int(spend), c.get("hd_left", 0)))
    if c["hp"] > 0:
        for _ in range(n):
            r = dice.roll("1d%d" % d["hd"], rng)
            gain = max(1, r["total"] + d["mod"]["con"]) if not c.get("dead") else 0
            heal(c, gain)
            c["hd_left"] -= 1
            rolls.append({"roll": r, "gain": gain})
            if c["hp"] >= d["hp_max"]:
                break
    R.reset_uses(c, "short")
    return {"rolls": rolls, "hp": c["hp"]}


def long_rest(c):
    """Full HP, all Hit Point Dice back, spells and features refilled, one level of Exhaustion gone."""
    if c.get("dead"):
        return {"hp": 0}
    for e in list(c.get("effects", [])):
        if e.get("lasts") in ("long", "rest") or e["id"] in ("rage",):
            remove_effect(c, e["id"])
    c.pop("conc", None)
    c["effects"] = [e for e in c.get("effects", []) if not e.get("conc_by")]
    c["temp_hp"] = 0
    c["hp"] = R.derive(c)["hp_max"]
    c["hd_left"] = c["level"]
    c["death"] = {"s": 0, "f": 0, "stable": False}
    clear_conditions(c, {"rest", "scene", "combat"})
    remove_condition(c, "unconscious")
    if c.get("exhaustion"):
        c["exhaustion"] -= 1
    R.reset_uses(c, "long")
    if c["species"] == "human":
        c["inspiration"] = True
    return {"hp": c["hp"]}


# ------------------------------------------------------------------------------------------------ stuff
def give_item(c, iid, qty=1):
    if iid not in R.ITEMS:
        raise ValueError("unknown item " + iid)
    qty = max(1, min(99, int(qty)))
    for it in c["inv"]:
        if it["id"] == iid:
            it["qty"] += qty
            break
    else:
        c["inv"].append({"id": iid, "qty": qty})
        d = R.ITEMS[iid]
        if d.get("charges"):
            c["inv"][-1]["charges"] = d["charges"]
    d = R.ITEMS[iid]
    if d.get("attune") and len(c.get("attuned", [])) < 3 and iid not in c.get("attuned", []):
        c.setdefault("attuned", []).append(iid)
    if d.get("kind") == "armor" or d.get("shield"):
        before = R.derive(c)["ac"]
        old = dict(c["equip"])
        R.auto_equip(c)
        if R.derive(c)["ac"] < before:
            c["equip"] = old
    return qty


def remove_item(c, iid, qty=1):
    for it in c["inv"]:
        if it["id"] == iid:
            n = min(it["qty"], max(1, int(qty)))
            it["qty"] -= n
            if it["qty"] <= 0:
                c["inv"].remove(it)
                if iid in c.get("attuned", []):
                    c["attuned"].remove(iid)
                if c["equip"].get("armor") == iid:
                    c["equip"]["armor"] = None
                if c["equip"].get("shield") == iid:
                    c["equip"]["shield"] = None
            return n
    return 0


def item_count(c, iid):
    return sum(it["qty"] for it in c["inv"] if it["id"] == iid)


def add_gold(c, gp):
    c["gold"] = round(max(0.0, c.get("gold", 0) + float(gp)), 2)
    if gp > 0:
        st = c.setdefault("stats", {})
        st["gold_earned"] = round(st.get("gold_earned", 0) + gp, 2)
    return c["gold"]


def add_xp(c, n):
    """Add XP. Returns the level-up info if a level is now due (the player chooses, then apply_level_up)."""
    c["xp"] = max(0, c["xp"] + int(n))
    return R.level_up_info(c)


def use_potion(c, iid, target=None, rng=None):
    """Drink (or give) a healing potion. Returns the heal roll."""
    rng = rng or dice.RNG
    d = R.ITEMS.get(iid, {})
    use = d.get("use") or {}
    if "heal" not in use or item_count(c, iid) < 1:
        raise ValueError("no such potion")
    remove_item(c, iid, 1)
    r = dice.roll(use["heal"], rng)
    got = heal(target or c, r["total"])
    return {"roll": r, "gain": got}


# ------------------------------------------------------------------------------------------------ spells
def can_cast(c, sid, slot=None):
    """(ok, reason, slot_level, free_source). Doesn't spend anything."""
    known = R.known_spells(c)
    if sid not in known:
        return False, "You don't have that spell ready.", None, None
    if R.has_effect(c, "rage"):
        return False, "You can't cast spells while raging.", None, None
    sp = R.SPELLS[sid]
    lvl = sp["level"]
    if lvl == 0:
        return True, "", 0, None
    src = known[sid]
    slots = R.spell_slots(c)
    if slot is None:
        if src == "mi" and c.get("uses", {}).get("mi-spell", 0) > 0:
            return True, "", lvl, "mi-spell"
        if src == "species" and c.get("uses", {}).get("species-spell", 0) > 0:
            return True, "", lvl, "species-spell"
        if sid == "hunters-mark" and c.get("uses", {}).get("favored-enemy", 0) > 0:
            return True, "", lvl, "favored-enemy"
        if sid == "speak-with-animals" and c.get("uses", {}).get("speak-animals", 0) > 0:
            return True, "", lvl, "speak-animals"
        for l in sorted(slots):
            if l >= lvl and slots[l][1] > 0:
                return True, "", l, None
        return False, "No spell slots left for that.", None, None
    slot = int(slot)
    if slot < lvl or slot not in slots or slots[slot][1] <= 0:
        return False, "No level %d slot left." % slot, None, None
    return True, "", slot, None


def spend_cast(c, sid, slot, free):
    if free:
        c["uses"][free] -= 1
    elif slot and R.SPELLS[sid]["level"] > 0:
        u = c["spells"].setdefault("used", {})
        u[str(slot)] = u.get(str(slot), 0) + 1


def cast_outside(c, sid, slot=None, targets=None, rng=None, opt=None):
    """Cast a spell outside combat. Healing, temporary HP and buffs work at once; any other spell spends its
    slot and becomes a fact the DM narrates. targets: list of characters (for heals and buffs).
    Returns {'ok', 'msg', 'rolls': [...], 'narrate': bool}."""
    rng = rng or dice.RNG
    opt = opt or {}
    ok, why, slot, free = can_cast(c, sid, slot)
    if not ok:
        return {"ok": False, "msg": why}
    sp = R.SPELLS[sid]
    f = S.fx(sid) or {}
    targets = [t for t in (targets or []) if t] or [c]
    known = R.known_spells(c)
    abil = R.spell_abil_for(c, sid, known[sid])
    m = R.mod(R.abilities(c)[abil])
    extra = (slot or sp["level"]) - sp["level"] if sp["level"] else 0
    rolls, msg = [], ""
    kind = f.get("kind")
    if kind == "heal":
        n = f.get("n", 1)
        for t in targets[:n]:
            expr = S.scaled(f["dmg"], f.get("per"), extra)
            r = dice.roll(expr, rng)
            amt = r["total"] + (m if f.get("add_mod") else 0)
            if c["cls"] == "cleric" and c["level"] >= 3 and sp["level"] > 0 and not free:
                amt += 2 + slot
            got = heal(t, amt)
            rolls.append({"who": t["name"], "roll": r, "gain": got})
        msg = ", ".join("%s +%d HP" % (x["who"], x["gain"]) for x in rolls)
    elif kind == "temp":
        r = dice.roll(f["dmg"], rng)
        amt = r["total"] + f.get("per_flat", 0) * extra
        temp_hp(c, amt)
        rolls.append({"who": c["name"], "roll": r, "gain": amt})
        msg = "%s gains %d temporary HP" % (c["name"], amt)
    elif kind == "cleanse":
        t = targets[0]
        ended = [x for x in f["ends"] if remove_condition(t, x)]
        msg = ("%s is no longer %s" % (t["name"], ", ".join(ended))) if ended else "%s feels refreshed" % t["name"]
    elif kind == "stabilize":
        t = targets[0]
        msg = "%s is stable" % t["name"] if stabilize(t) else "Nothing happens"
    elif kind == "buff" and f.get("fx") in ("mage-armor", "aid", "longstrider", "guidance", "resistance", "bless",
                                             "shield-of-faith", "invisible", "blur"):
        n = f.get("n", 1) + f.get("n_per", 0) * extra
        names = []
        for t in targets[:n]:
            e = {"id": f["fx"], "by": c.get("id"), "src": sid}
            if f.get("lasts"):
                e["lasts"] = f["lasts"]
            if f["fx"] == "aid":
                bonus = 5 + 5 * max(0, (slot or 2) - 2)
                e["max_hp"] = bonus
                add_effect(t, e)
                t["hp"] += bonus
            elif f["fx"] == "shield-of-faith":
                e["ac"] = 2; add_effect(t, e)
            elif f["fx"] == "longstrider":
                e["speed"] = 10; add_effect(t, e)
            elif f["fx"] == "guidance":
                e["skill"] = opt.get("skill") or "perception"; add_effect(t, e)
            elif f["fx"] == "resistance":
                e["resist"] = opt.get("type") if opt.get("type") in R.DAMAGE_TYPES else "slashing"
                add_effect(t, e)
            elif f["fx"] == "invisible":
                add_effect(t, e); add_condition(t, "invisible", src=sid)
            else:
                add_effect(t, e)
            if f.get("conc"):
                e["conc_by"] = c.get("id")
            names.append(t["name"])
        if f.get("conc"):
            end_conc(c)
            c["conc"] = {"spell": f["fx"], "sid": sid, "targets": [t.get("id") for t in targets[:n]]}
        msg = "%s: %s" % (sp["name"], ", ".join(names))
    elif f.get("fx") == "goodberry":
        give_item(c, "goodberry", 10) if "goodberry" in R.ITEMS else None
        msg = "Ten glowing berries appear"
    else:
        msg = "%s casts %s" % (c["name"], sp["name"])
        if sp.get("conc"):
            end_conc(c)
            c["conc"] = {"spell": sid, "sid": sid, "targets": []}
    spend_cast(c, sid, slot, free)
    return {"ok": True, "msg": msg, "rolls": rolls, "spell": sid, "slot": slot, "narrate": kind not in
            ("heal", "temp", "cleanse")}


R.ITEMS.setdefault("goodberry", {"id": "goodberry", "name": "Goodberry", "kind": "gear", "cost": 0, "weight": 0,
                                 "use": {"heal": "1"}, "text": "Restores 1 Hit Point. Gone after 24 hours."})


def end_conc_everywhere(caster, party):
    """Concentration ended: remove the caster's effects from everyone in the party."""
    cc = end_conc(caster)
    if not cc:
        return None
    for t in party:
        before = len(t.get("effects", []))
        t["effects"] = [e for e in t.get("effects", []) if e.get("conc_by") != caster.get("id")]
        if before != len(t["effects"]) and cc["spell"] == "invisible":
            remove_condition(t, "invisible")
    return cc


def arcane_recovery(c, levels):
    """Wizard Arcane Recovery on a Short Rest: levels = list of slot levels to recover (total <= ceil(level/2))."""
    if c.get("uses", {}).get("arcane-recovery", 0) < 1:
        return False
    budget = (c["level"] + 1) // 2
    if sum(levels) > budget or any(l < 1 for l in levels):
        return False
    u = c["spells"].setdefault("used", {})
    for l in levels:
        if u.get(str(l), 0) > 0:
            u[str(l)] -= 1
    c["uses"]["arcane-recovery"] -= 1
    return True


# ------------------------------------------------------------------------------------------------ sheet view
def sheet(c):
    """The character as the browser shows it: stored choices plus derived numbers."""
    d = R.derive(c)
    out = {k: v for k, v in c.items() if k not in ("base",)}
    out["d"] = d
    out["slots"] = R.spell_slots(c)
    out["known"] = R.known_spells(c)
    out["next_xp"] = R.XP_LEVELS[c["level"]] if c["level"] < len(R.XP_LEVELS) else None
    out["level_up"] = R.level_up_info(c)
    out["res"] = {k: [c["uses"].get(k, 0), R.resource_max(c, k), R.RESOURCES[k][0]] for k in c.get("uses", {})}
    out["base"] = c["base"]
    return out
