#!/usr/bin/env python3
"""Build _server/d20/data/srd.json from the SRD 5.2.1 markdown.

The markdown is a community conversion of the System Reference Document 5.2.1 (CC-BY-4.0),
https://github.com/nemo-illusionist/ttrpg_srd_markdown  (folder src/dnd/srd-5.2/en).

    git clone --depth 1 https://github.com/nemo-illusionist/ttrpg_srd_markdown /tmp/srdmd
    python3 _server/d20/tools/build_srd.py /tmp/srdmd/src/dnd/srd-5.2/en

Only run this to refresh the data; the game reads the JSON it writes.
"""
import json
import os
import re
import sys

ABIL = ["str", "dex", "con", "int", "wis", "cha"]
ABIL_NAME = {"Strength": "str", "Dexterity": "dex", "Constitution": "con",
             "Intelligence": "int", "Wisdom": "wis", "Charisma": "cha"}


def slug(s):
    s = s.lower().replace("’", "").replace("'", "")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def strip_md(s):
    s = re.sub(r"\*\*_(.*?)_\*\*", r"\1", s)
    s = re.sub(r"\*\*(.*?)\*\*", r"\1", s)
    s = re.sub(r"\*(.*?)\*", r"\1", s)
    s = re.sub(r"_(.*?)_", r"\1", s)
    return s.strip()


def parse_dmg(text):
    """'5 (1d6 + 2) Slashing damage plus 7 (2d6) Fire damage' -> [{'dice': '1d6+2', 'type': 'slashing', 'avg': 5}, ...]"""
    out = []
    for m in re.finditer(r"(\d+) \(([0-9d +−-]+)\) ([A-Z][a-z]+) damage", text):
        dice = m.group(2).replace(" ", "").replace("−", "-")
        out.append({"avg": int(m.group(1)), "dice": dice, "type": m.group(3).lower()})
    if not out:
        m = re.search(r"\b(\d+) ([A-Z][a-z]+) damage", text)
        if m:
            out.append({"avg": int(m.group(1)), "dice": m.group(1), "type": m.group(2).lower()})
    return out


AREA_RE = re.compile(r"(\d+)-foot(?:-long, (\d+)-foot-wide)? (Cone|Cube|Line|Sphere|Emanation|Cylinder)", re.I)


def parse_action(name, body):
    a = {"name": name, "text": strip_md(body)}
    rec = re.search(r"\(Recharge (\d)(?:[–-](\d))?\)", name)
    if rec:
        a["recharge"] = int(rec.group(1))
        a["name"] = name[:rec.start()].strip()
    uses = re.search(r"\((\d)/Day(?: Each)?\)", name)
    if uses:
        a["per_day"] = int(uses.group(1))
        a["name"] = name[:uses.start()].strip()
    m = re.match(r"\*(Melee or Ranged|Melee|Ranged) Attack Roll:\* ([+−-]\d+), (.*)", body)
    if m:
        kind = {"Melee": "melee", "Ranged": "ranged", "Melee or Ranged": "both"}[m.group(1)]
        rest = m.group(3)
        at = {"kind": kind, "bonus": int(m.group(2).replace("−", "-"))}
        r = re.search(r"reach (\d+) ft", rest)
        if r:
            at["reach"] = int(r.group(1))
        r = re.search(r"range (\d+)(?:/(\d+))? ft", rest)
        if r:
            at["range"] = [int(r.group(1)), int(r.group(2) or r.group(1))]
        hit = rest.split("*Hit or Miss", 1)[0]
        at["dmg"] = parse_dmg(hit.split(". If ", 1)[0].split("damage.", 1)[0] + "damage")
        extra = []
        for cond in ["Prone", "Grappled", "Restrained", "Poisoned", "Frightened", "Blinded", "Charmed",
                     "Paralyzed", "Stunned", "Incapacitated"]:
            if f"{cond} condition" in rest or f"has the {cond}" in rest:
                extra.append(cond.lower())
        if extra:
            at["rider"] = extra
        if "Advantage" in rest and "plus" in rest:
            at["adv_bonus"] = True
        a["attack"] = at
        return a
    m = re.match(r"\*(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw\*?:\*? DC (\d+)(.*)",
                 body)
    if m:
        sv = {"ability": ABIL_NAME[m.group(1)], "dc": int(m.group(2))}
        rest = m.group(3)
        ar = AREA_RE.search(rest)
        if ar:
            sv["area"] = {"shape": ar.group(3).lower(), "size": int(ar.group(1))}
            if ar.group(2):
                sv["area"]["width"] = int(ar.group(2))
        fail = re.search(r"\*Failure:\*(.*?)(\*Success|\*Failure or Success|$)", rest)
        if fail:
            sv["dmg"] = parse_dmg(fail.group(1))
            conds = [c.lower() for c in re.findall(r"has the (\w+) condition", fail.group(1))]
            if conds:
                sv["rider"] = conds
        if "*Success:* Half damage" in rest:
            sv["half"] = True
        a["save"] = sv
    return a


def parse_multi(text):
    words = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5}
    t = strip_md(text)
    parts = re.findall(r"(one|two|three|four|five) ([A-Z][\w' ]*?) attacks?", t)
    if parts:
        return [{"n": words[n], "name": nm.strip()} for n, nm in parts]
    m = re.search(r"makes (one|two|three|four|five) attacks", t)
    if m:
        names = re.findall(r"using ([A-Z][\w']*(?: [A-Z][\w']*)*)", t)
        return [{"n": words[m.group(1)], "name": "any", "choices": names}]
    return []


def parse_stat_blocks(path, group):
    lines = open(path, encoding="utf-8").read().split("\n")
    mons = {}
    i = 0
    while i < len(lines):
        if lines[i].startswith("### ") and i + 2 < len(lines) and lines[i + 2].startswith("*") and \
                any(x in lines[i + 2] for x in ("Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan")):
            name = lines[i][4:].strip()
            j = i + 1
            block = []
            while j < len(lines) and not lines[j].startswith("### ") and not lines[j].startswith("## "):
                block.append(lines[j])
                j += 1
            m = parse_monster(name, block, group)
            if m:
                mons[m["id"]] = m
            i = j
        else:
            i += 1
    return mons


def parse_monster(name, block, group):
    text = "\n".join(block)
    head = strip_md(block[1]) if len(block) > 1 else ""
    hm = re.match(r"(Tiny|Small|Medium|Large|Huge|Gargantuan)(?: or (?:Small|Medium|Tiny))? (.+?), (.+)", head)
    if not hm:
        return None
    mon = {"id": slug(name), "name": name, "group": group, "size": hm.group(1).lower(),
           "type": hm.group(2), "align": hm.group(3)}

    def field(label):
        m = re.search(r"- \*\*" + label + r":?\*\*:? (.*)", text)
        return m.group(1).strip() if m else ""
    ac = field("Armor Class")
    mon["ac"] = int(re.match(r"(\d+)", ac).group(1)) if ac else 10
    hp = field("Hit Points")
    m = re.match(r"(\d+)(?: \(([^)]*)\))?", hp)
    mon["hp"] = int(m.group(1))
    mon["hp_dice"] = (m.group(2) or "").replace(" ", "")
    sp = {}
    for part in field("Speed").split(","):
        part = part.strip()
        m = re.match(r"(?:(Fly|Swim|Climb|Burrow) )?(\d+) ft\.?( \(hover\))?", part)
        if m:
            sp[(m.group(1) or "walk").lower()] = int(m.group(2))
            if m.group(3):
                sp["hover"] = True
    mon["speed"] = sp or {"walk": 30}
    ini = field("Initiative")
    m = re.match(r"([+−-]\d+)", ini)
    mon["init"] = int(m.group(1).replace("−", "-")) if m else 0
    rows = [l for l in block if l.startswith("|")]
    score = next((r for r in rows if "SCORE" in r), None)
    save = next((r for r in rows if "SAVE" in r), None)
    if score:
        vals = [c.strip() for c in score.strip("|").split("|")][1:7]
        mon["abil"] = dict(zip(ABIL, [int(v) for v in vals]))
    else:
        mon["abil"] = dict.fromkeys(ABIL, 10)
    if save:
        vals = [c.strip().replace("−", "-") for c in save.strip("|").split("|")][1:7]
        mon["saves"] = dict(zip(ABIL, [int(v) for v in vals]))
    sk = field("Skills")
    if sk:
        mon["skills"] = {slug(m.group(1)): int(m.group(2).replace("−", "-"))
                         for m in re.finditer(r"([A-Z][a-z]+(?: [A-Za-z]+)*) ([+−-]\d+)", sk)}
    for lab, key in (("Vulnerabilities", "vuln"), ("Resistances", "resist"), ("Immunities", "immune")):
        v = field(lab)
        if v:
            dm, _, cond = v.partition(";")
            mon[key] = [x.strip().lower() for x in re.split(r",| and ", dm) if x.strip()]
            if cond.strip():
                mon["cond_immune"] = [x.strip().lower() for x in cond.split(",") if x.strip()]
            elif key == "immune":
                # immunities line may list only conditions
                conds = {"blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated",
                         "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned",
                         "unconscious"}
                if all(x in conds for x in mon[key]):
                    mon["cond_immune"] = mon.pop(key)
    mon["senses"] = field("Senses")
    mon["languages"] = field("Languages")
    cr = re.search(r"- \*\*CR\*\* ([0-9/]+) \(XP ([0-9,]+)(?:, or [0-9,]+ in lair)?; PB \+(\d+)\)", text)
    if cr:
        mon["cr"] = cr.group(1)
        mon["xp"] = int(cr.group(2).replace(",", ""))
        mon["pb"] = int(cr.group(3))
    else:
        mon["cr"], mon["xp"], mon["pb"] = "0", 0, 2
    gear = re.search(r"- \*\*Gear\*\*:? (.*)", text)
    if gear:
        mon["gear"] = gear.group(1).strip()
    section = None
    for key in ("traits", "actions", "bonus", "reactions", "legendary"):
        mon[key] = []
    for line in block:
        if line.startswith("#### "):
            h = line[5:].strip().lower()
            section = {"traits": "traits", "actions": "actions", "bonus actions": "bonus", "reactions": "reactions",
                       "legendary actions": "legendary"}.get(h)
            continue
        m = re.match(r"\*\*_(.+?)\._\*\* ?(.*)", line)
        if m and section:
            nm, body = m.group(1), m.group(2)
            if section == "actions" and nm == "Multiattack":
                mon["multi"] = parse_multi(body)
                mon["multi_text"] = strip_md(body)
                continue
            if section == "traits":
                mon["traits"].append({"name": nm, "text": strip_md(body)})
            else:
                mon[section].append(parse_action(nm, body))
    for key in ("traits", "bonus", "reactions", "legendary"):
        if not mon[key]:
            del mon[key]
    return mon


def parse_spells(path):
    lines = open(path, encoding="utf-8").read().split("\n")
    spells = {}
    i = 0
    while i < len(lines):
        if lines[i].startswith("### ") and i + 2 < len(lines) and re.match(r"\*(Level \d|\w+ Cantrip)", lines[i + 2]):
            name = lines[i][4:].strip()
            j = i + 1
            block = []
            while j < len(lines) and not lines[j].startswith("### ") and not lines[j].startswith("## "):
                block.append(lines[j])
                j += 1
            head = lines[i + 2].strip("* ")
            m = re.match(r"Level (\d) (\w+) \((.*)\)", head)
            if m:
                lvl, school, cls = int(m.group(1)), m.group(2), m.group(3)
            else:
                m = re.match(r"(\w+) Cantrip \((.*)\)", head)
                lvl, school, cls = 0, m.group(1), m.group(2)
            sp = {"id": slug(name), "name": name, "level": lvl, "school": school.lower(),
                  "classes": [c.strip().lower() for c in cls.split(",")]}
            body = []
            for l in block[2:]:
                m = re.match(r"\*\*(Casting Time|Range|Components|Duration):\*\* (.*)", l)
                if m:
                    sp[{"Casting Time": "time", "Range": "range", "Components": "comp",
                        "Duration": "dur"}[m.group(1)]] = m.group(2).strip()
                elif l.strip():
                    body.append(strip_md(l))
            sp["ritual"] = "Ritual" in sp.get("time", "")
            sp["conc"] = "Concentration" in sp.get("dur", "")
            up = [b for b in body if b.startswith(("Using a Higher-Level Spell Slot.", "Cantrip Upgrade."))]
            sp["text"] = "\n".join(b for b in body if b not in up)
            if up:
                sp["higher"] = "\n".join(up)
            spells[sp["id"]] = sp
            i = j
        else:
            i += 1
    return spells


def parse_table(lines, start):
    rows = []
    i = start
    while i < len(lines) and not lines[i].startswith("|"):
        i += 1
    hdr = [c.strip() for c in lines[i].strip("|").split("|")]
    i += 2
    while i < len(lines) and lines[i].startswith("|"):
        rows.append(dict(zip(hdr, [c.strip() for c in lines[i].strip("|").split("|")])))
        i += 1
    return rows


def cost_gp(s):
    s = s.replace(",", "")
    m = re.match(r"([\d.]+) (GP|SP|CP|EP|PP)", s)
    if not m:
        return 0
    return round(float(m.group(1)) * {"GP": 1, "SP": .1, "CP": .01, "EP": .5, "PP": 10}[m.group(2)], 2)


def weight_lb(s):
    m = re.match(r"([\d.¼½]+) lb", s)
    if not m:
        return 0
    return float(m.group(1).replace("¼", ".25").replace("½", ".5"))


def parse_equipment(path):
    lines = open(path, encoding="utf-8").read().split("\n")
    items = {}
    for idx, l in enumerate(lines):
        if not l.startswith("Table: "):
            continue
        t = l[7:]
        if "Weapons" in t:
            cat = "simple" if "Simple" in t else "martial"
            kind = "ranged" if "Ranged" in t else "melee"
            for r in parse_table(lines, idx):
                dm = re.match(r"(\d+d\d+|\d+) (\w+)", r["Damage"])
                props = [p.strip() for p in re.split(r",(?![^(]*\))", r["Properties"]) if p.strip() not in ("—", "")]
                w = {"id": slug(r["Name"]), "name": r["Name"], "kind": "weapon", "cat": cat, "wkind": kind,
                     "dmg": dm.group(1), "dtype": dm.group(2).lower(), "mastery": r["Mastery"].lower(),
                     "props": [], "cost": cost_gp(r["Cost"]), "weight": weight_lb(r["Weight"])}
                for p in props:
                    pm = re.match(r"(\w[\w-]*)(?: \((.*)\))?", p)
                    pn = pm.group(1).lower()
                    arg = pm.group(2) or ""
                    w["props"].append(pn)
                    rg = re.search(r"Range (\d+)/(\d+)", arg)
                    if rg:
                        w["range"] = [int(rg.group(1)), int(rg.group(2))]
                    if pn == "versatile":
                        w["versatile"] = arg
                    if pn == "ammunition":
                        am = re.search(r"; (\w+)", arg)
                        w["ammo"] = am.group(1).lower() if am else "arrow"
                items[w["id"]] = w
        elif t.startswith(("Light Armor", "Medium Armor", "Heavy Armor", "Shield")):
            cat = t.split()[0].lower()
            for r in parse_table(lines, idx):
                acs = r["Armor Class (AC)"]
                a = {"id": slug(r["Armor"]), "name": r["Armor"], "kind": "armor", "cat": cat,
                     "cost": cost_gp(r["Cost"]), "weight": weight_lb(r["Weight"]),
                     "stealth_dis": r["Stealth"] == "Disadvantage"}
                if cat == "shield":
                    a["ac_bonus"] = 2
                else:
                    a["ac"] = int(re.match(r"(\d+)", acs).group(1))
                    a["dex"] = "full" if "Dex modifier" in acs and "max" not in acs else ("max2" if "max 2" in acs else "none")
                    sm = re.search(r"Str (\d+)", r["Strength"])
                    if sm:
                        a["str_req"] = int(sm.group(1))
                items[a["id"]] = a
        elif t == "Adventuring Gear":
            for r in parse_table(lines, idx):
                if r["Cost"] == "Varies":
                    continue
                g = {"id": slug(r["Item"]), "name": r["Item"], "kind": "gear", "cost": cost_gp(r["Cost"]),
                     "weight": weight_lb(r["Weight"])}
                items[g["id"]] = g
        elif t == "Ammunition":
            for r in parse_table(lines, idx):
                nm = r.get("Type", "")
                if nm:
                    g = {"id": slug(nm), "name": nm, "kind": "ammo", "cost": cost_gp(r.get("Cost", "")),
                         "weight": weight_lb(r.get("Weight", "")), "bundle": r.get("Amount", "")}
                    items[g["id"]] = g
    # descriptions for gear
    text = "\n".join(lines)
    for m in re.finditer(r"^#### (.+?) \(([^)]*)\)\n\n(.+?)(?=\n#### |\n## |\nTable:)", text, re.M | re.S):
        i = slug(m.group(1))
        if i in items:
            items[i]["text"] = strip_md(m.group(3).strip())[:600]
    return items


def parse_magic_items(path):
    lines = open(path, encoding="utf-8").read().split("\n")
    out = {}
    i = 0
    while i < len(lines):
        if lines[i].startswith("#### ") and i + 2 < len(lines) and lines[i + 2].startswith("*"):
            name = lines[i][5:].strip()
            head = lines[i + 2].strip("* ")
            j = i + 3
            body = []
            while j < len(lines) and not lines[j].startswith(("#### ", "### ", "## ")):
                if lines[j].strip():
                    body.append(strip_md(lines[j]))
                j += 1
            m = re.match(r"(.+?), (Common|Uncommon|Rare|Very Rare|Legendary|Artifact|Varies|Rarity Varies)", head)
            out[slug(name)] = {"id": slug(name), "name": name, "kind": "magic", "head": head,
                               "rarity": (m.group(2).lower() if m else ""), "attune": "Attunement" in head,
                               "text": "\n".join(body)[:1500]}
            i = j
        else:
            i += 1
    return out


def main(src):
    out = {"version": "SRD 5.2.1",
           "attribution": "This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) "
                          "by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is "
                          "licensed under the Creative Commons Attribution 4.0 International License, available at "
                          "https://creativecommons.org/licenses/by/4.0/legalcode."}
    mons = parse_stat_blocks(os.path.join(src, "12_MonstersA-Z.md"), "monster")
    mons.update(parse_stat_blocks(os.path.join(src, "13_Animals.md"), "animal"))
    out["monsters"] = dict(sorted(mons.items()))
    out["spells"] = dict(sorted(parse_spells(os.path.join(src, "07_Spells.md")).items()))
    out["items"] = parse_equipment(os.path.join(src, "06_Equipment.md"))
    out["magic"] = parse_magic_items(os.path.join(src, "10_MagicItems.md"))
    dst = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "srd.json")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(out['monsters'])} monsters, {len(out['spells'])} spells, {len(out['items'])} items, "
          f"{len(out['magic'])} magic items -> {dst} ({os.path.getsize(dst) // 1024} KB)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/home/claude/srdmd/src/dnd/srd-5.2/en")
