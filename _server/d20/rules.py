"""SRD 5.2.1 character rules: species, backgrounds, feats, classes (levels 1-3), items, and the character builder.

Everything here is rules data or pure functions on a character dict. No I/O except loading srd.json once.
Text in quotes comes from the System Reference Document 5.2.1 (CC-BY-4.0); see SRD_ATTRIBUTION.
"""
import copy
import json
import os
import re

from . import dice

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "data", "srd.json"), encoding="utf-8") as _f:
    SRD = json.load(_f)
SRD_ATTRIBUTION = SRD["attribution"]
MONSTERS = SRD["monsters"]
SPELLS = SRD["spells"]

ABIL = ["str", "dex", "con", "int", "wis", "cha"]
ABIL_NAME = {"str": "Strength", "dex": "Dexterity", "con": "Constitution", "int": "Intelligence",
             "wis": "Wisdom", "cha": "Charisma"}
SKILLS = {
    "acrobatics": "dex", "animal-handling": "wis", "arcana": "int", "athletics": "str", "deception": "cha",
    "history": "int", "insight": "wis", "intimidation": "cha", "investigation": "int", "medicine": "wis",
    "nature": "int", "perception": "wis", "performance": "cha", "persuasion": "cha", "religion": "int",
    "sleight-of-hand": "dex", "stealth": "dex", "survival": "wis",
}
SKILL_NAME = {k: k.replace("-", " ").title().replace("Of", "of") for k in SKILLS}
XP_LEVELS = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000,
             165000, 195000, 225000, 265000, 305000, 355000]
MAX_LEVEL = 3          # levels this version supports; XP keeps counting past it
POINT_COST = {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9}
STANDARD_ARRAY = [15, 14, 13, 12, 10, 8]
CONDITIONS = ["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated",
              "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"]
DAMAGE_TYPES = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison",
                "psychic", "radiant", "slashing", "thunder"]


def mod(score):
    return (score - 10) // 2


def prof_bonus(level):
    return 2 + (max(1, level) - 1) // 4


def level_for_xp(xp):
    lv = 1
    for i, need in enumerate(XP_LEVELS):
        if xp >= need:
            lv = i + 1
    return lv


# ------------------------------------------------------------------------------------------------ species
DRAGONS = {"black": "acid", "blue": "lightning", "brass": "fire", "bronze": "lightning", "copper": "acid",
           "gold": "fire", "green": "poison", "red": "fire", "silver": "cold", "white": "cold"}
SPECIES = {
    "dragonborn": {"name": "Dragonborn", "size": "medium", "speed": 30, "dark": 60,
                   "opts": {"dragon": list(DRAGONS)},
                   "traits": ["Draconic Ancestry", "Breath Weapon", "Damage Resistance", "Darkvision"],
                   "blurb": "Proud dragon-blooded folk who breathe elemental energy."},
    "dwarf": {"name": "Dwarf", "size": "medium", "speed": 30, "dark": 120, "resist": ["poison"],
              "traits": ["Darkvision", "Dwarven Resilience", "Dwarven Toughness", "Stonecunning"],
              "blurb": "Tough and steady, at home under stone. +1 HP every level."},
    "elf": {"name": "Elf", "size": "medium", "speed": 30, "dark": 60,
            "opts": {"lineage": ["drow", "high", "wood"], "keen": ["insight", "perception", "survival"],
                     "spell_abil": ["int", "wis", "cha"]},
            "traits": ["Darkvision", "Elven Lineage", "Fey Ancestry", "Keen Senses", "Trance"],
            "blurb": "Graceful and long-lived, with a touch of fey magic."},
    "gnome": {"name": "Gnome", "size": "small", "speed": 30, "dark": 60,
              "opts": {"lineage": ["forest", "rock"], "spell_abil": ["int", "wis", "cha"]},
              "traits": ["Darkvision", "Gnomish Cunning", "Gnomish Lineage"],
              "blurb": "Small, clever and hard to fool. Advantage on Int, Wis and Cha saves."},
    "goliath": {"name": "Goliath", "size": "medium", "speed": 35, "dark": 0,
                "opts": {"giant": ["cloud", "fire", "frost", "hill", "stone", "storm"]},
                "traits": ["Giant Ancestry", "Large Form", "Powerful Build"],
                "blurb": "Towering giant-kin with a boon from their ancestors."},
    "halfling": {"name": "Halfling", "size": "small", "speed": 30, "dark": 0,
                 "traits": ["Brave", "Halfling Nimbleness", "Luck", "Naturally Stealthy"],
                 "blurb": "Small, brave and lucky: rolling a 1 on a d20 gets a reroll."},
    "human": {"name": "Human", "size": "medium", "speed": 30, "dark": 0,
              "opts": {"skill": list(SKILLS), "feat": ["alert", "magic-initiate", "savage-attacker", "skilled"],
                       "size": ["medium", "small"]},
              "traits": ["Resourceful", "Skillful", "Versatile"],
              "blurb": "Adaptable and ambitious. An extra skill and an extra Origin feat."},
    "orc": {"name": "Orc", "size": "medium", "speed": 30, "dark": 120,
            "traits": ["Adrenaline Rush", "Darkvision", "Relentless Endurance"],
            "blurb": "Strong and relentless. Once a day, drop to 1 HP instead of 0."},
    "tiefling": {"name": "Tiefling", "size": "medium", "speed": 30, "dark": 60,
                 "opts": {"legacy": ["abyssal", "chthonic", "infernal"], "spell_abil": ["int", "wis", "cha"],
                          "size": ["medium", "small"]},
                 "traits": ["Darkvision", "Fiendish Legacy", "Otherworldly Presence"],
                 "blurb": "Touched by the Lower Planes, with a spark of fiendish magic."},
}
TRAIT_TEXT = {
    "Draconic Ancestry": "Your lineage stems from a dragon progenitor, which sets your breath weapon and resistance.",
    "Breath Weapon": "When you take the Attack action, you can replace one attack with a 15-ft Cone or 30-ft Line of "
                     "energy: Dex save (DC 8 + Con mod + PB), 1d10 damage, half on a success. Uses = PB per Long Rest.",
    "Damage Resistance": "Resistance to your ancestry's damage type.",
    "Darkvision": "You can see in dim light as if it were bright, and in darkness as if it were dim light.",
    "Dwarven Resilience": "Resistance to Poison damage; Advantage on saves to avoid or end the Poisoned condition.",
    "Dwarven Toughness": "Your Hit Point maximum increases by 1, and by 1 again whenever you gain a level.",
    "Stonecunning": "As a Bonus Action, gain Tremorsense 60 ft for 10 minutes on stone. PB uses per Long Rest.",
    "Elven Lineage": "Drow, High Elf or Wood Elf magic: a cantrip now, a spell at level 3.",
    "Fey Ancestry": "Advantage on saving throws to avoid or end the Charmed condition.",
    "Keen Senses": "Proficiency in Insight, Perception or Survival.",
    "Trance": "You don't need to sleep, and magic can't put you to sleep.",
    "Gnomish Cunning": "Advantage on Intelligence, Wisdom and Charisma saving throws.",
    "Gnomish Lineage": "Forest Gnome (Minor Illusion, Speak with Animals) or Rock Gnome (Mending, Prestidigitation).",
    "Giant Ancestry": "A giant's boon, used PB times per Long Rest.",
    "Large Form": "From level 5 you can become Large for 10 minutes.",
    "Powerful Build": "Advantage on checks to end the Grappled condition; you carry like a bigger creature.",
    "Brave": "Advantage on saving throws to avoid or end the Frightened condition.",
    "Halfling Nimbleness": "You can move through the space of any creature that is a size larger than you.",
    "Luck": "When you roll a 1 on the d20 of a D20 Test, you reroll it and must use the new roll.",
    "Naturally Stealthy": "You can hide behind a creature at least one size larger than you.",
    "Resourceful": "You gain Heroic Inspiration whenever you finish a Long Rest.",
    "Skillful": "Proficiency in one skill of your choice.",
    "Versatile": "An Origin feat of your choice.",
    "Adrenaline Rush": "Dash as a Bonus Action and gain Temporary HP equal to your PB. PB uses per Short or Long Rest.",
    "Relentless Endurance": "When reduced to 0 HP but not killed outright, drop to 1 HP instead. Once per Long Rest.",
    "Fiendish Legacy": "Abyssal, Chthonic or Infernal: a resistance and a cantrip, then a spell at level 3.",
    "Otherworldly Presence": "You know the Thaumaturgy cantrip.",
}
ELF_LINEAGE = {"drow": {"cantrip": "dancing-lights", "l3": "faerie-fire", "dark": 120},
               "high": {"cantrip": "prestidigitation", "l3": "detect-magic"},
               "wood": {"cantrip": "druidcraft", "l3": "longstrider", "speed": 35}}
GNOME_LINEAGE = {"forest": {"cantrips": ["minor-illusion"], "free": "speak-with-animals"},
                 "rock": {"cantrips": ["mending", "prestidigitation"]}}
TIEFLING_LEGACY = {"abyssal": {"resist": "poison", "cantrip": "poison-spray", "l3": "ray-of-sickness"},
                   "chthonic": {"resist": "necrotic", "cantrip": "chill-touch", "l3": "false-life"},
                   "infernal": {"resist": "fire", "cantrip": "fire-bolt", "l3": "hellish-rebuke"}}
GIANT_BOON = {"cloud": "Cloud's Jaunt: as a Bonus Action, teleport up to 30 feet.",
              "fire": "Fire's Burn: when you hit, deal an extra 1d10 Fire damage.",
              "frost": "Frost's Chill: when you hit, deal an extra 1d6 Cold damage and reduce its Speed by 10 ft.",
              "hill": "Hill's Tumble: when you hit a Large or smaller creature, knock it Prone.",
              "stone": "Stone's Endurance: when you take damage, reduce it by 1d12 + your Con modifier.",
              "storm": "Storm's Thunder: when a creature within 60 ft damages you, deal 1d8 Thunder damage to it."}

# ------------------------------------------------------------------------------------------------ backgrounds & feats
BACKGROUNDS = {
    "acolyte": {"name": "Acolyte", "abil": ["int", "wis", "cha"], "feat": "magic-initiate", "feat_list": "cleric",
                "skills": ["insight", "religion"], "tool": "Calligrapher's Supplies",
                "kit": [("calligraphers-supplies", 1), ("book", 1), ("holy-symbol", 1), ("parchment", 10),
                        ("robe", 1)], "gold": 8,
                "blurb": "You served in a temple, learning rites and a little divine magic."},
    "criminal": {"name": "Criminal", "abil": ["dex", "con", "int"], "feat": "alert",
                 "skills": ["sleight-of-hand", "stealth"], "tool": "Thieves' Tools",
                 "kit": [("dagger", 2), ("thieves-tools", 1), ("crowbar", 1), ("pouch", 2),
                         ("clothes-travelers", 1)], "gold": 16,
                 "blurb": "You made a living in back alleys, quick of hand and quicker to spot trouble."},
    "sage": {"name": "Sage", "abil": ["con", "int", "wis"], "feat": "magic-initiate", "feat_list": "wizard",
             "skills": ["arcana", "history"], "tool": "Calligrapher's Supplies",
             "kit": [("quarterstaff", 1), ("calligraphers-supplies", 1), ("book", 1), ("parchment", 8), ("robe", 1)],
             "gold": 8, "blurb": "Years among old books taught you history, lore and a spark of arcane magic."},
    "soldier": {"name": "Soldier", "abil": ["str", "dex", "con"], "feat": "savage-attacker",
                "skills": ["athletics", "intimidation"], "tool": "Gaming Set",
                "kit": [("spear", 1), ("shortbow", 1), ("arrows", 20), ("gaming-set", 1), ("healers-kit", 1),
                        ("quiver", 1), ("clothes-travelers", 1)], "gold": 14,
                "blurb": "You trained for war, and you hit hard when it counts."},
}
FEATS = {
    "alert": {"name": "Alert", "kind": "origin",
              "text": "Add your Proficiency Bonus to Initiative. After rolling Initiative you can swap with a willing ally."},
    "magic-initiate": {"name": "Magic Initiate", "kind": "origin",
                       "text": "Two cantrips and one level 1 spell from the Cleric, Druid or Wizard list. Cast the "
                               "level 1 spell once per Long Rest without a slot."},
    "savage-attacker": {"name": "Savage Attacker", "kind": "origin",
                        "text": "Once per turn when you hit with a weapon, roll its damage dice twice and use either."},
    "skilled": {"name": "Skilled", "kind": "origin", "text": "Proficiency in any combination of three skills."},
    "archery": {"name": "Archery", "kind": "style", "text": "+2 bonus to attack rolls with Ranged weapons."},
    "defense": {"name": "Defense", "kind": "style", "text": "+1 bonus to AC while you wear Light, Medium or Heavy armor."},
    "great-weapon-fighting": {"name": "Great Weapon Fighting", "kind": "style",
                              "text": "Treat any 1 or 2 on a damage die as a 3 with a two-handed or versatile weapon held in two hands."},
    "two-weapon-fighting": {"name": "Two-Weapon Fighting", "kind": "style",
                            "text": "Add your ability modifier to the damage of the extra attack from a Light weapon."},
}

# ------------------------------------------------------------------------------------------------ classes
FULL_SLOTS = {1: {1: 2}, 2: {1: 3}, 3: {1: 4, 2: 2}}
CLASSES = {
    "barbarian": {
        "name": "Barbarian", "hd": 12, "saves": ["str", "con"], "primary": ["str"],
        "skill_n": 2, "skill_list": ["animal-handling", "athletics", "intimidation", "nature", "perception", "survival"],
        "weapons": "martial", "armor": ["light", "medium", "shield"], "masteries": 2,
        "kits": {"A": {"items": [("greataxe", 1), ("handaxe", 4), ("explorers-pack", 1)], "gold": 15}},
        "array": {"str": 15, "con": 14, "dex": 13, "wis": 12, "cha": 10, "int": 8},
        "sub": "Path of the Berserker",
        "features": {1: ["Rage", "Unarmored Defense", "Weapon Mastery"], 2: ["Danger Sense", "Reckless Attack"],
                     3: ["Primal Knowledge", "Frenzy"]},
        "blurb": "A fury of a fighter. Rage to shrug off blows and hit harder."},
    "cleric": {
        "name": "Cleric", "hd": 8, "saves": ["wis", "cha"], "primary": ["wis"],
        "skill_n": 2, "skill_list": ["history", "insight", "medicine", "persuasion", "religion"],
        "weapons": "simple", "armor": ["light", "medium", "shield"], "masteries": 0,
        "kits": {"A": {"items": [("chain-shirt", 1), ("shield", 1), ("mace", 1), ("holy-symbol", 1),
                                 ("priests-pack", 1)], "gold": 7}},
        "array": {"wis": 15, "con": 14, "str": 13, "cha": 12, "dex": 10, "int": 8},
        "caster": {"abil": "wis", "list": "cleric", "cantrips": {1: 3, 2: 3, 3: 3}, "prepared": {1: 4, 2: 5, 3: 6},
                   "slots": FULL_SLOTS},
        "sub": "Life Domain",
        "features": {1: ["Spellcasting", "Divine Order"], 2: ["Channel Divinity"],
                     3: ["Disciple of Life", "Life Domain Spells", "Preserve Life"]},
        "blurb": "A healer and holy warrior. Heals friends and smites the undead."},
    "fighter": {
        "name": "Fighter", "hd": 10, "saves": ["str", "con"], "primary": ["str", "dex"],
        "skill_n": 2, "skill_list": ["acrobatics", "animal-handling", "athletics", "history", "insight", "intimidation",
                                     "persuasion", "perception", "survival"],
        "weapons": "martial", "armor": ["light", "medium", "heavy", "shield"], "masteries": 3,
        "kits": {"A": {"items": [("chain-mail", 1), ("greatsword", 1), ("flail", 1), ("javelin", 8),
                                 ("dungeoneers-pack", 1)], "gold": 4, "label": "Heavy armour and a greatsword"},
                 "B": {"items": [("studded-leather-armor", 1), ("scimitar", 1), ("shortsword", 1), ("longbow", 1),
                                 ("arrows", 20), ("quiver", 1), ("dungeoneers-pack", 1)], "gold": 11,
                       "label": "Light armour, blades and a longbow"}},
        "array": {"str": 15, "con": 14, "dex": 13, "wis": 12, "cha": 10, "int": 8},
        "sub": "Champion",
        "features": {1: ["Fighting Style", "Second Wind", "Weapon Mastery"], 2: ["Action Surge", "Tactical Mind"],
                     3: ["Improved Critical", "Remarkable Athlete"]},
        "blurb": "A master of weapons and armour who keeps fighting when others fall."},
    "ranger": {
        "name": "Ranger", "hd": 10, "saves": ["str", "dex"], "primary": ["dex", "wis"],
        "skill_n": 3, "skill_list": ["animal-handling", "athletics", "insight", "investigation", "nature", "perception",
                                     "stealth", "survival"],
        "weapons": "martial", "armor": ["light", "medium", "shield"], "masteries": 2,
        "kits": {"A": {"items": [("studded-leather-armor", 1), ("scimitar", 1), ("shortsword", 1), ("longbow", 1),
                                 ("arrows", 20), ("quiver", 1), ("druidic-focus", 1), ("explorers-pack", 1)],
                       "gold": 7}},
        "array": {"dex": 15, "wis": 14, "con": 13, "str": 12, "int": 10, "cha": 8},
        "caster": {"abil": "wis", "list": "ranger", "cantrips": {1: 0, 2: 0, 3: 0}, "prepared": {1: 2, 2: 3, 3: 4},
                   "slots": {1: {1: 2}, 2: {1: 2}, 3: {1: 3}}},
        "sub": "Hunter",
        "features": {1: ["Spellcasting", "Favored Enemy", "Weapon Mastery"], 2: ["Deft Explorer", "Fighting Style"],
                     3: ["Hunter's Lore", "Hunter's Prey"]},
        "blurb": "A wilderness hunter with a bow, a blade and a little nature magic."},
    "rogue": {
        "name": "Rogue", "hd": 8, "saves": ["dex", "int"], "primary": ["dex"],
        "skill_n": 4, "skill_list": ["acrobatics", "athletics", "deception", "insight", "intimidation", "investigation",
                                     "perception", "persuasion", "sleight-of-hand", "stealth"],
        "weapons": "rogue", "armor": ["light"], "masteries": 2,
        "kits": {"A": {"items": [("leather-armor", 1), ("dagger", 2), ("shortsword", 1), ("shortbow", 1),
                                 ("arrows", 20), ("quiver", 1), ("thieves-tools", 1), ("burglars-pack", 1)],
                       "gold": 8}},
        "array": {"dex": 15, "con": 14, "int": 13, "wis": 12, "cha": 10, "str": 8},
        "sub": "Thief",
        "features": {1: ["Expertise", "Sneak Attack", "Thieves' Cant", "Weapon Mastery"], 2: ["Cunning Action"],
                     3: ["Steady Aim", "Fast Hands", "Second-Story Work"]},
        "blurb": "Sneaky and precise. Strikes hard when a foe is distracted."},
    "wizard": {
        "name": "Wizard", "hd": 6, "saves": ["int", "wis"], "primary": ["int"],
        "skill_n": 2, "skill_list": ["arcana", "history", "insight", "investigation", "medicine", "nature",
                                     "religion"],
        "weapons": "simple", "armor": [], "masteries": 0,
        "kits": {"A": {"items": [("dagger", 2), ("quarterstaff", 1), ("robe", 1), ("spellbook", 1),
                                 ("scholars-pack", 1)], "gold": 5}},
        "array": {"int": 15, "con": 14, "dex": 13, "wis": 12, "cha": 10, "str": 8},
        "caster": {"abil": "int", "list": "wizard", "cantrips": {1: 3, 2: 3, 3: 3}, "prepared": {1: 4, 2: 5, 3: 6},
                   "slots": FULL_SLOTS, "book": {1: 6, 2: 8, 3: 10}},
        "sub": "Evoker",
        "features": {1: ["Spellcasting", "Ritual Adept", "Arcane Recovery"], 2: ["Scholar"],
                     3: ["Evocation Savant", "Potent Cantrip"]},
        "blurb": "A scholar of arcane magic with a spellbook full of fire and tricks."},
}
FEATURE_TEXT = {
    "Rage": "Bonus Action: Resistance to Bludgeoning, Piercing and Slashing, +2 damage on Strength attacks, "
            "Advantage on Strength checks and saves. Lasts while you keep attacking. 2 uses (3 at level 3), "
            "one back on a Short Rest.",
    "Unarmored Defense": "Without armour, your AC is 10 + Dex modifier + Con modifier (a Shield still counts).",
    "Weapon Mastery": "You can use the mastery property of your chosen weapons.",
    "Danger Sense": "Advantage on Dexterity saving throws unless you're Incapacitated.",
    "Reckless Attack": "Advantage on Strength attacks this turn, but attacks against you have Advantage too.",
    "Primal Knowledge": "One more skill proficiency, and Strength for some skill checks while raging.",
    "Frenzy": "Raging + Reckless: the first Strength hit each turn deals extra d6s equal to your Rage Damage.",
    "Spellcasting": "You cast spells using spell slots, which come back on a Long Rest.",
    "Divine Order": "Protector (martial weapons and heavy armour) or Thaumaturge (an extra cantrip and +Wis to "
                    "Arcana and Religion).",
    "Channel Divinity": "Two uses: Divine Spark (heal or harm 1d8 + Wis) or Turn Undead. One back on a Short Rest.",
    "Disciple of Life": "Healing spells with a slot heal an extra 2 + slot level.",
    "Life Domain Spells": "Aid, Bless, Cure Wounds and Lesser Restoration are always prepared.",
    "Preserve Life": "Channel Divinity: share 5 x Cleric level HP among Bloodied allies within 30 ft (up to half their max).",
    "Fighting Style": "A Fighting Style feat.",
    "Second Wind": "Bonus Action: regain 1d10 + Fighter level HP. 2 uses, one back on a Short Rest.",
    "Action Surge": "Take one extra action on your turn. Once per Short Rest.",
    "Tactical Mind": "When you fail an ability check, spend a Second Wind to add 1d10.",
    "Improved Critical": "Your weapon attacks score a Critical Hit on a 19 or 20.",
    "Remarkable Athlete": "Advantage on Initiative and Strength (Athletics) checks.",
    "Favored Enemy": "Hunter's Mark is always prepared; cast it twice per Long Rest without a slot.",
    "Deft Explorer": "Expertise in one skill and two languages.",
    "Hunter's Lore": "You can sense a marked creature's immunities, resistances and vulnerabilities.",
    "Hunter's Prey": "Colossus Slayer: once per turn, +1d8 damage to a creature that's missing HP.",
    "Expertise": "Double your Proficiency Bonus for two skills.",
    "Sneak Attack": "Once per turn, +1d6 (2d6 at level 3) damage with a Finesse or Ranged weapon when you have "
                    "Advantage or an ally is next to the target.",
    "Thieves' Cant": "You know the secret language of thieves.",
    "Cunning Action": "Dash, Disengage or Hide as a Bonus Action.",
    "Steady Aim": "Bonus Action: Advantage on your next attack this turn if you haven't moved (your Speed becomes 0).",
    "Fast Hands": "Use Sleight of Hand or an object as a Bonus Action.",
    "Second-Story Work": "You climb as fast as you walk, and jump further using Dexterity.",
    "Ritual Adept": "Cast Ritual spells from your spellbook without preparing them.",
    "Arcane Recovery": "Once a day on a Short Rest, regain spell slots worth up to half your Wizard level (rounded up).",
    "Scholar": "Expertise in one of Arcana, History, Investigation, Medicine, Nature or Religion.",
    "Evocation Savant": "Two free Evocation spells for your spellbook.",
    "Potent Cantrip": "When a damage cantrip misses or the target saves, it still takes half damage.",
}
SPELL_LISTS = {}
for _sid, _sp in SPELLS.items():
    for _c in _sp["classes"]:
        SPELL_LISTS.setdefault(_c, []).append(_sid)


def class_spells(lst, level):
    return sorted(s for s in SPELL_LISTS.get(lst, []) if SPELLS[s]["level"] == level)


# ------------------------------------------------------------------------------------------------ items
ITEMS = {}
for _k, _v in SRD["items"].items():
    ITEMS[_k] = dict(_v)
EXTRA_GEAR = {   # tools and foci named in starting kits that the gear table lists under other headings
    "holy-symbol": ("Holy Symbol", 5, 1), "druidic-focus": ("Druidic Focus", 1, 0), "spellbook": ("Spellbook", 50, 3),
    "thieves-tools": ("Thieves' Tools", 25, 1), "calligraphers-supplies": ("Calligrapher's Supplies", 10, 5),
    "gaming-set": ("Gaming Set", 1, 0), "arcane-focus": ("Arcane Focus", 10, 1)}
for _k, (_n, _c, _w) in EXTRA_GEAR.items():
    ITEMS.setdefault(_k, {"id": _k, "name": _n, "kind": "gear", "cost": _c, "weight": _w})
PACKS = {}
for _k, _v in ITEMS.items():
    if _k.endswith("-pack") and "contains the following items" in _v.get("text", ""):
        lst = _v["text"].split("following items:", 1)[1].strip(" .").replace(", and ", ", ").replace(" and ", ", ")
        PACKS[_k] = lst
NUM_WORDS = {"two": 2, "three": 3, "four": 4, "five": 5}
MAGIC = {
    # id: name, rarity, effect (engine-readable), attune
    "potion-of-healing": {"name": "Potion of Healing", "rarity": "common", "use": {"heal": "2d4+2"}, "cost": 50},
    "potion-of-greater-healing": {"name": "Potion of Greater Healing", "rarity": "uncommon",
                                  "use": {"heal": "4d4+4"}, "cost": 150},
    "potion-of-climbing": {"name": "Potion of Climbing", "rarity": "common", "use": {"note": "climb"}, "cost": 75},
    "potion-of-resistance": {"name": "Potion of Resistance", "rarity": "uncommon", "use": {"note": "resist"},
                             "cost": 150},
    "potion-of-water-breathing": {"name": "Potion of Water Breathing", "rarity": "uncommon",
                                  "use": {"note": "water"}, "cost": 150},
    "potion-of-animal-friendship": {"name": "Potion of Animal Friendship", "rarity": "uncommon",
                                    "use": {"note": "animals"}, "cost": 150},
    "cloak-of-protection": {"name": "Cloak of Protection", "rarity": "uncommon", "attune": True,
                            "ac": 1, "saves": 1, "cost": 500},
    "ring-of-protection": {"name": "Ring of Protection", "rarity": "rare", "attune": True, "ac": 1, "saves": 1,
                           "cost": 3500},
    "stone-of-good-luck-luckstone": {"name": "Stone of Good Luck (Luckstone)", "rarity": "uncommon", "attune": True,
                                     "checks": 1, "saves": 1, "cost": 500},
    "boots-of-elvenkind": {"name": "Boots of Elvenkind", "rarity": "uncommon", "adv_skill": "stealth", "cost": 500},
    "cloak-of-elvenkind": {"name": "Cloak of Elvenkind", "rarity": "uncommon", "attune": True,
                           "adv_skill": "stealth", "cost": 500},
    "bracers-of-archery": {"name": "Bracers of Archery", "rarity": "uncommon", "attune": True, "ranged_dmg": 2,
                           "cost": 500},
    "gauntlets-of-ogre-power": {"name": "Gauntlets of Ogre Power", "rarity": "uncommon", "attune": True,
                                "set_abil": ["str", 19], "cost": 500},
    "headband-of-intellect": {"name": "Headband of Intellect", "rarity": "uncommon", "attune": True,
                              "set_abil": ["int", 19], "cost": 500},
    "amulet-of-health": {"name": "Amulet of Health", "rarity": "rare", "attune": True, "set_abil": ["con", 19],
                         "cost": 4000},
    "sentinel-shield": {"name": "Sentinel Shield", "rarity": "uncommon", "shield": True, "init_adv": True,
                        "cost": 600},
    "periapt-of-wound-closure": {"name": "Periapt of Wound Closure", "rarity": "uncommon", "attune": True,
                                 "cost": 500},
    "pearl-of-power": {"name": "Pearl of Power", "rarity": "uncommon", "attune": True, "use": {"slot": 3},
                       "cost": 500},
    "wand-of-magic-missiles": {"name": "Wand of Magic Missiles", "rarity": "uncommon", "charges": 7,
                               "use": {"spell": "magic-missile"}, "cost": 500},
    "bag-of-holding": {"name": "Bag of Holding", "rarity": "uncommon", "cost": 500},
    "immovable-rod": {"name": "Immovable Rod", "rarity": "uncommon", "cost": 500},
    "goggles-of-night": {"name": "Goggles of Night", "rarity": "uncommon", "cost": 500},
    "rope-of-climbing": {"name": "Rope of Climbing", "rarity": "uncommon", "cost": 500},
    "driftglobe": {"name": "Driftglobe", "rarity": "uncommon", "cost": 500},
    "spell-scroll-cantrip": {"name": "Spell Scroll (Cantrip)", "rarity": "common", "cost": 30},
    "spell-scroll-level-1": {"name": "Spell Scroll (Level 1)", "rarity": "common", "cost": 50},
}
for _k, _v in MAGIC.items():
    srdk = {"potion-of-healing": "potions-of-healing", "potion-of-greater-healing": "potions-of-healing"}.get(_k, _k)
    base = SRD["magic"].get(srdk) or SRD["items"].get(_k) or {}
    ITEMS[_k] = dict(base, **_v, id=_k, kind="magic")
for _wk in [k for k, v in list(ITEMS.items()) if v.get("kind") == "weapon"]:
    w = ITEMS[_wk]
    ITEMS[_wk + "-plus-1"] = dict(w, id=_wk + "-plus-1", name=w["name"] + ", +1", magic=1, rarity="uncommon",
                                  cost=w["cost"] + 500)


def item_name(iid):
    it = ITEMS.get(iid)
    return it["name"] if it else iid.replace("-", " ").title()


def expand_pack(iid):
    """An equipment pack -> list of (item id, qty)."""
    out = [(iid, 1)] if iid not in PACKS else []
    if iid in PACKS:
        for part in [p.strip() for p in PACKS[iid].split(",") if p.strip()]:
            m = re.match(r"(\d+|two|three|four|five) (?:flasks of |days of |sheets of )?(.+)", part)
            n, nm = (int(m.group(1)) if m.group(1).isdigit() else NUM_WORDS[m.group(1)], m.group(2)) if m else (1, part)
            nm = {"Rations": "Rations", "Torches": "Torch", "Candles": "Candle", "Ink Pen": "Ink Pen",
                  "Map or Scroll Cases": "Case, Map or Scroll", "Hooded Lantern": "Lantern, Hooded",
                  "Bullseye Lantern": "Lantern, Bullseye", "Fine Clothes": "Clothes, Fine",
                  "Ink Pens": "Ink Pen", "Costumes": "Costume", "Pouches": "Pouch"}.get(nm, nm)
            out.append((re.sub(r"[^a-z0-9]+", "-", nm.lower()).strip("-"), n))
    return out


# ------------------------------------------------------------------------------------------------ building
class BuildError(ValueError):
    pass


def _need(cond, msg):
    if not cond:
        raise BuildError(msg)


def build(spec, rolled=None):
    """Make a level 1 character from creation choices. Raises BuildError with a plain-English reason.

    spec = {name, species, species_opt: {...}, cls, cls_opt: {kit, style, order, expertise[], masteries[],
            cantrips[], spells[], prepared[]}, background, bg_bonus: {abil: 2, abil: 1} | {a:1,b:1,c:1},
            bg_opt: {cantrips[], spell, kit: 'A'|'B'}, skills: [], abilities: {method, scores}, look: {}}
    rolled: the six numbers the server rolled for this player when method is 'rolled'.
    """
    s = spec
    name = re.sub(r"[\x00-\x1f<>]", "", str(s.get("name", ""))).strip()[:24]
    _need(len(name) >= 2, "Give your hero a name.")
    sp_id = s.get("species")
    _need(sp_id in SPECIES, "Pick a species.")
    cl_id = s.get("cls")
    _need(cl_id in CLASSES, "Pick a class.")
    bg_id = s.get("background")
    _need(bg_id in BACKGROUNDS, "Pick a background.")
    SP, CL, BG = SPECIES[sp_id], CLASSES[cl_id], BACKGROUNDS[bg_id]
    so = s.get("species_opt") or {}
    co = s.get("cls_opt") or {}
    bo = s.get("bg_opt") or {}
    for k, opts in SP.get("opts", {}).items():
        if k == "spell_abil":
            so.setdefault(k, "int" if sp_id == "gnome" else "cha" if sp_id == "tiefling" else "wis")
        if k == "size":
            so.setdefault(k, "medium")
        _need(so.get(k) in opts, "Choose your %s for %s." % (k, SP["name"]))

    # ability scores
    ab = s.get("abilities") or {}
    method = ab.get("method")
    sc = ab.get("scores") or {}
    _need(set(sc) == set(ABIL) and all(isinstance(sc[a], int) for a in ABIL), "Set all six ability scores.")
    vals = sorted(sc.values(), reverse=True)
    if method == "array":
        _need(vals == STANDARD_ARRAY, "Standard array is 15, 14, 13, 12, 10 and 8.")
    elif method == "pointbuy":
        _need(all(8 <= v <= 15 for v in vals), "Point buy scores go from 8 to 15.")
        _need(sum(POINT_COST[v] for v in vals) <= 27, "That costs more than 27 points.")
    elif method == "rolled":
        _need(rolled is not None and sorted(rolled, reverse=True) == vals, "Use the scores you rolled.")
    else:
        raise BuildError("Choose how to make your ability scores.")
    bonus = s.get("bg_bonus") or {}
    _need(all(k in BG["abil"] for k in bonus), "%s raises only %s." % (BG["name"], ", ".join(ABIL_NAME[a] for a in BG["abil"])))
    _need(sorted(bonus.values()) in ([1, 2], [1, 1, 1]), "Add +2 and +1, or +1 to all three.")
    base = {a: sc[a] for a in ABIL}

    # skills
    skills = {}
    for k in BG["skills"]:
        skills[k] = 1
    picks = list(dict.fromkeys(s.get("skills") or []))
    _need(len(picks) == CL["skill_n"] and all(p in CL["skill_list"] for p in picks),
          "Choose %d %s skills." % (CL["skill_n"], CL["name"]))
    _need(not any(p in skills for p in picks), "You already have %s from your background." %
          ", ".join(SKILL_NAME[p] for p in picks if p in skills))
    for p in picks:
        skills[p] = 1
    feats = [BG["feat"]]
    species_spells = {"cantrips": [], "free": []}
    resist = list(SP.get("resist", []))
    if sp_id == "elf":
        _need(so["keen"] not in skills, "Keen Senses must be a skill you don't have yet.")
        skills[so["keen"]] = 1
        species_spells["cantrips"].append(ELF_LINEAGE[so["lineage"]]["cantrip"])
    if sp_id == "human":
        _need(so["skill"] not in skills, "Skillful must be a skill you don't have yet.")
        skills[so["skill"]] = 1
        _need(so["feat"] != BG["feat"] or so["feat"] in ("skilled",), "Pick a different Origin feat from your background's.")
        feats.append(so["feat"])
    if sp_id == "gnome":
        species_spells["cantrips"] += GNOME_LINEAGE[so["lineage"]]["cantrips"]
    if sp_id == "tiefling":
        lg = TIEFLING_LEGACY[so["legacy"]]
        resist.append(lg["resist"])
        species_spells["cantrips"] += [lg["cantrip"], "thaumaturgy"]
    if sp_id == "dragonborn":
        resist.append(DRAGONS[so["dragon"]])
    if "skilled" in feats:
        sk = list(dict.fromkeys(s.get("skilled") or []))
        _need(len(sk) == 3 and all(k in SKILLS and k not in skills for k in sk), "Skilled: choose three new skills.")
        for k in sk:
            skills[k] = 1
    expertise = []
    if cl_id == "rogue":
        ex = list(dict.fromkeys(co.get("expertise") or []))
        _need(len(ex) == 2 and all(skills.get(k) for k in ex), "Rogue: choose two of your skills for Expertise.")
        for k in ex:
            skills[k] = 2
        expertise = ex

    # magic initiate (from background or human Versatile)
    mi = None
    if "magic-initiate" in feats:
        lst = BG.get("feat_list") if BG["feat"] == "magic-initiate" else (bo.get("mi_list") or "wizard")
        _need(lst in ("cleric", "wizard", "druid"), "Magic Initiate list must be Cleric, Druid or Wizard.")
        cs = list(dict.fromkeys(bo.get("cantrips") or []))
        _need(len(cs) == 2 and all(c in class_spells(lst, 0) for c in cs),
              "Magic Initiate: choose two %s cantrips." % lst.title())
        l1 = bo.get("spell")
        _need(l1 in class_spells(lst, 1), "Magic Initiate: choose one level 1 %s spell." % lst.title())
        mi = {"list": lst, "cantrips": cs, "spell": l1,
              "abil": bo.get("mi_abil") if bo.get("mi_abil") in ("int", "wis", "cha") else
              {"cleric": "wis", "druid": "wis", "wizard": "int"}[lst]}

    # class choices
    style = None
    if cl_id == "fighter":
        style = co.get("style")
        _need(FEATS.get(style, {}).get("kind") == "style", "Fighter: pick a Fighting Style.")
        feats.append(style)
    order = None
    if cl_id == "cleric":
        order = co.get("order")
        _need(order in ("protector", "thaumaturge"), "Cleric: choose Protector or Thaumaturge.")
    masteries = list(dict.fromkeys(co.get("masteries") or []))
    if CL["masteries"]:
        _need(len(masteries) == CL["masteries"] and all(ITEMS.get(m, {}).get("kind") == "weapon" and
                                                       weapon_prof(cl_id, m, order) for m in masteries),
              "Choose %d weapons for Weapon Mastery." % CL["masteries"])
    else:
        masteries = []
    kit = co.get("kit") or "A"
    _need(kit in CL["kits"], "Choose a starting kit.")
    spells = None
    if CL.get("caster"):
        C = CL["caster"]
        ncan = C["cantrips"][1] + (1 if order == "thaumaturge" else 0)
        cans = list(dict.fromkeys(co.get("cantrips") or []))
        _need(len(cans) == ncan and all(c in class_spells(C["list"], 0) for c in cans),
              "Choose %d %s cantrips." % (ncan, CL["name"]))
        l1 = class_spells(C["list"], 1)
        if cl_id == "wizard":
            book = list(dict.fromkeys(co.get("spells") or []))
            _need(len(book) == C["book"][1] and all(x in l1 for x in book), "Choose 6 level 1 spells for your spellbook.")
            prep = list(dict.fromkeys(co.get("prepared") or []))
            _need(len(prep) == C["prepared"][1] and all(x in book for x in prep),
                  "Prepare 4 spells from your spellbook.")
        else:
            book = []
            prep = list(dict.fromkeys(co.get("prepared") or []))
            always = ["hunters-mark"] if cl_id == "ranger" else []
            _need(len(prep) == C["prepared"][1] and all(x in l1 and x not in always for x in prep),
                  "Prepare %d level 1 %s spells." % (C["prepared"][1], CL["name"]))
        spells = {"abil": C["abil"], "cantrips": cans, "book": book, "prepared": prep,
                  "always": ["hunters-mark"] if cl_id == "ranger" else [],
                  "slots": {str(k): v for k, v in C["slots"][1].items()}, "used": {}}

    # inventory
    inv = []

    def add(iid, n):
        for sub, q in expand_pack(iid):
            if sub not in ITEMS:
                ITEMS[sub] = {"id": sub, "name": sub.replace("-", " ").title(), "kind": "gear", "cost": 0, "weight": 0}
            for it in inv:
                if it["id"] == sub:
                    it["qty"] += q * n
                    break
            else:
                inv.append({"id": sub, "qty": q * n})
    for iid, n in CL["kits"][kit]["items"]:
        add(iid, n)
    gold = CL["kits"][kit]["gold"]
    if bo.get("kit") == "B":
        gold += 50
    else:
        for iid, n in BG["kit"]:
            add(iid, n)
        gold += BG["gold"]

    c = {
        "v": 1, "name": name, "species": sp_id, "species_opt": so, "cls": cl_id, "background": bg_id,
        "level": 1, "xp": 0, "base": base, "bg_bonus": bonus, "skills": skills, "expertise": expertise,
        "feats": feats, "style": style, "order": order, "masteries": masteries, "resist": sorted(set(resist)),
        "mi": mi, "species_spells": species_spells, "spells": spells, "inv": inv, "gold": round(gold, 2),
        "equip": {}, "hp_rolls": [], "conditions": [], "effects": [], "exhaustion": 0,
        "death": {"s": 0, "f": 0}, "temp_hp": 0, "inspiration": sp_id == "human",
        "uses": {}, "look": clean_look(s.get("look") or {}, sp_id), "stats": {}, "attuned": [],
    }
    auto_equip(c)
    c["hp"] = derive(c)["hp_max"]
    c["hd_left"] = 1
    reset_uses(c, "long")
    return c


# A hero's look: palette indices only (the browser owns the colours), so nothing odd can be stored.
# key: (choices, default). model: cloth2 = second colour, cloak 0 none/1 cape/2 cloak/3 hooded, hat 0 class/1 none/
# 2 hood/3 wide brim/4 pointed/5 helmet/6 circlet, build 0 slender..4 burly, height 0 short..4 tall, horns (tieflings).
LOOK_KEYS = {"skin": (8, 0), "hair": (10, 0), "eyes": (6, 0), "cloth": (12, 0), "style": (6, 0), "beard": (4, 0),
             "mark": (4, 0), "cloth2": (12, 5), "cloak": (4, 0), "hat": (7, 0), "build": (5, 2), "height": (5, 2),
             "horns": (4, 0)}
# dice: mat (10 materials), a/b body colours and ink from a 16-colour palette, glow on/off, font (3)
DICE_KEYS = {"mat": (10, 0), "a": (16, 0), "b": (16, 1), "ink": (16, 2), "glow": (2, 0), "font": (3, 0)}


def _pick(d, k, n, dflt):
    try:
        v = int(d.get(k, dflt))
    except (TypeError, ValueError):
        v = dflt
    return max(0, min(n - 1, v))


def clean_look(look, species):
    look = look if isinstance(look, dict) else {}
    out = {k: _pick(look, k, n, dflt) for k, (n, dflt) in LOOK_KEYS.items()}
    try:
        out["seed"] = int(look.get("seed", 0) or 0) % 100000
    except (TypeError, ValueError):
        out["seed"] = 0
    if isinstance(look.get("dice"), dict):
        out["dice"] = {k: _pick(look["dice"], k, n, dflt) for k, (n, dflt) in DICE_KEYS.items()}
    return out


def weapon_prof(cls, wid, order=None):
    w = ITEMS.get(wid) or {}
    if w.get("kind") != "weapon":
        return False
    kind = CLASSES[cls]["weapons"]
    if w["cat"] == "simple":
        return True
    if kind == "martial" or (cls == "cleric" and order == "protector"):
        return True
    if kind == "rogue":
        return "finesse" in w["props"] or "light" in w["props"]
    return False


def armor_training(c):
    t = list(CLASSES[c["cls"]]["armor"])
    if c["cls"] == "cleric" and c.get("order") == "protector":
        t.append("heavy")
    return t


def auto_equip(c):
    """Wear the best armour you're trained for, hold a shield, and ready the best weapons."""
    tr = armor_training(c)
    best, best_ac = None, -1
    shield = False
    for it in c["inv"]:
        d = ITEMS.get(it["id"], {})
        if d.get("kind") == "armor" and d["cat"] in tr and d["cat"] != "shield":
            ac = d["ac"]
            if ac > best_ac:
                best, best_ac = it["id"], ac
        if d.get("kind") == "armor" and d["cat"] == "shield" and "shield" in tr:
            shield = it["id"]
    c["equip"]["armor"] = best
    c["equip"]["shield"] = shield or None


def has_feature(c, feat):
    feats = CLASSES[c["cls"]]["features"]
    return any(feat in feats.get(l, []) for l in range(1, min(c["level"], MAX_LEVEL) + 1))


def abilities(c):
    out = {}
    for a in ABIL:
        v = c["base"][a] + c.get("bg_bonus", {}).get(a, 0) + c.get("asi", {}).get(a, 0)
        out[a] = min(20, v)
    for iid in c.get("attuned", []):
        sa = ITEMS.get(iid, {}).get("set_abil")
        if sa and out[sa[0]] < sa[1]:
            out[sa[0]] = sa[1]
    return out


def has_effect(c, eid):
    return any(e.get("id") == eid for e in c.get("effects", []))


def derive(c):
    """Everything on the character sheet that's worked out from the choices: mods, HP max, AC, skills, attacks."""
    A = abilities(c)
    M = {a: mod(A[a]) for a in ABIL}
    lv = min(c["level"], MAX_LEVEL)
    pb = prof_bonus(lv)
    CL = CLASSES[c["cls"]]
    hd = CL["hd"]
    hp = hd + M["con"]
    for r in c.get("hp_rolls", []):
        hp += max(1, r + M["con"])
    if c["species"] == "dwarf":
        hp += lv
    hp += sum(e.get("max_hp", 0) for e in c.get("effects", []))
    hp = max(1, hp)
    magic = [ITEMS.get(i, {}) for i in c.get("attuned", [])] + \
            [ITEMS.get(it["id"], {}) for it in c["inv"] if not ITEMS.get(it["id"], {}).get("attune")
             and ITEMS.get(it["id"], {}).get("kind") == "magic"]
    # armour class
    arm = ITEMS.get(c["equip"].get("armor") or "", None)
    shield = bool(c["equip"].get("shield"))
    if arm:
        ac = arm["ac"] + (M["dex"] if arm["dex"] == "full" else min(2, M["dex"]) if arm["dex"] == "max2" else 0)
    elif has_effect(c, "mage-armor"):
        ac = 13 + M["dex"]
    elif c["cls"] == "barbarian":
        ac = 10 + M["dex"] + M["con"]
    else:
        ac = 10 + M["dex"]
    if shield:
        ac += 2
    if arm and c.get("style") == "defense":
        ac += 1
    ac += sum(m.get("ac", 0) for m in magic)
    ac += sum(e.get("ac", 0) for e in c.get("effects", []))
    speed = SPECIES[c["species"]]["speed"]
    if c["species"] == "elf" and c["species_opt"].get("lineage") == "wood":
        speed = 35
    if arm and arm.get("str_req", 0) > A["str"]:
        speed -= 10
    speed += sum(e.get("speed", 0) for e in c.get("effects", []))
    init = M["dex"] + (pb if "alert" in c["feats"] else 0)
    save_bonus = sum(m.get("saves", 0) for m in magic)
    saves = {a: M[a] + (pb if a in CL["saves"] else 0) + save_bonus for a in ABIL}
    check_bonus = sum(m.get("checks", 0) for m in magic)
    skills = {}
    for k, a in SKILLS.items():
        p = c["skills"].get(k, 0)
        v = M[a] + pb * p + check_bonus
        if c.get("order") == "thaumaturge" and k in ("arcana", "religion"):
            v += max(1, M["wis"])
        skills[k] = v
    attacks = []
    rage = 2 if has_effect(c, "rage") else 0
    for it in c["inv"]:
        w = ITEMS.get(it["id"], {})
        if w.get("kind") != "weapon":
            continue
        attacks.append(weapon_attack(c, it["id"], A, M, pb, rage, magic))
    unarmed = {"id": "unarmed", "name": "Unarmed Strike", "bonus": M["str"] + pb,
               "parts": [{"n": "STR", "v": M["str"]}, {"n": "Proficient", "v": pb}], "dmg": str(max(1, 1 + M["str"] + rage)),
               "die": "1", "dmg_mod": M["str"] + rage, "dtype": "bludgeoning", "reach": 5, "abil": "str", "props": [],
               "mastery": None, "ranged": False, "thrown": False, "two": False, "ammo": None, "prof": True,
               "range": None}
    attacks.append(unarmed)
    sp = None
    if c.get("spells"):
        a = c["spells"]["abil"]
        sp = {"abil": a, "attack": pb + M[a], "dc": 8 + pb + M[a]}
    passive = 10 + skills["perception"]
    return {"abil": A, "mod": M, "pb": pb, "hp_max": hp, "ac": ac, "speed": speed, "init": init, "saves": saves,
            "skills": skills, "attacks": attacks, "spell": sp, "passive": passive, "hd": hd,
            "dark": ELF_LINEAGE.get(c["species_opt"].get("lineage"), {}).get("dark") if c["species"] == "elf"
            and c["species_opt"].get("lineage") == "drow" else SPECIES[c["species"]]["dark"],
            "size": c["species_opt"].get("size") or SPECIES[c["species"]]["size"]}


def weapon_attack(c, wid, A=None, M=None, pb=None, rage=0, magic=()):
    A = A or abilities(c)
    M = M or {a: mod(A[a]) for a in ABIL}
    pb = pb if pb is not None else prof_bonus(c["level"])
    w = ITEMS[wid]
    ranged = w["wkind"] == "ranged"
    if ranged:
        ab = "dex"
    elif "finesse" in w["props"]:
        ab = "dex" if M["dex"] > M["str"] else "str"
    else:
        ab = "str"
    prof = weapon_prof(c["cls"], wid.replace("-plus-1", ""), c.get("order"))
    bonus = M[ab] + (pb if prof else 0) + w.get("magic", 0)
    if ranged and c.get("style") == "archery":
        bonus += 2
    dmg_mod = M[ab] + w.get("magic", 0)
    if ab == "str" and rage:
        dmg_mod += rage
    if ranged:
        dmg_mod += sum(m.get("ranged_dmg", 0) for m in magic)
    die = w["dmg"]
    two = "two-handed" in w["props"]
    if "versatile" in w["props"] and not c["equip"].get("shield"):
        die = w["versatile"]
        two = True
    base = wid.replace("-plus-1", "")
    parts = [{"n": ab.upper(), "v": M[ab]}] + ([{"n": "Proficient", "v": pb}] if prof else []) + \
        ([{"n": "Magic", "v": w["magic"]}] if w.get("magic") else []) + \
        ([{"n": "Archery", "v": 2}] if ranged and c.get("style") == "archery" else [])
    return {"id": wid, "name": w["name"], "bonus": bonus, "parts": parts, "dmg": dice.add_mod(die, dmg_mod) if die[0].isdigit() and "d" in die
            else str(max(1, int(die) + dmg_mod)), "die": die, "dmg_mod": dmg_mod, "dtype": w["dtype"],
            "reach": 10 if "reach" in w["props"] else 5, "range": w.get("range"), "abil": ab, "props": w["props"],
            "mastery": w["mastery"] if base in c.get("masteries", []) else None, "ranged": ranged, "prof": prof,
            "two": two, "thrown": "thrown" in w["props"], "ammo": w.get("ammo")}


# ------------------------------------------------------------------------------------------------ resources
def resource_max(c, key):
    lv = min(c["level"], MAX_LEVEL)
    pb = prof_bonus(lv)
    cl = c["cls"]
    return {
        "rage": {1: 2, 2: 2, 3: 3}[lv] if cl == "barbarian" else 0,
        "second-wind": 2 if cl == "fighter" else 0,
        "action-surge": 1 if cl == "fighter" and lv >= 2 else 0,
        "channel-divinity": 2 if cl == "cleric" and lv >= 2 else 0,
        "arcane-recovery": 1 if cl == "wizard" else 0,
        "favored-enemy": 2 if cl == "ranger" else 0,
        "breath": pb if c["species"] == "dragonborn" else 0,
        "giant": pb if c["species"] == "goliath" else 0,
        "adrenaline": pb if c["species"] == "orc" else 0,
        "relentless": 1 if c["species"] == "orc" else 0,
        "stonecunning": pb if c["species"] == "dwarf" else 0,
        "mi-spell": 1 if c.get("mi") else 0,
        "species-spell": 1 if lv >= 3 and c["species"] in ("elf", "tiefling") else 0,
        "speak-animals": pb if c["species"] == "gnome" and c["species_opt"].get("lineage") == "forest" else 0,
    }.get(key, 0)


RESOURCES = {  # key: (name, regain on short rest: 'all' | 'one' | None)
    "rage": ("Rage", "one"), "second-wind": ("Second Wind", "one"), "action-surge": ("Action Surge", "all"),
    "channel-divinity": ("Channel Divinity", "one"), "arcane-recovery": ("Arcane Recovery", None),
    "favored-enemy": ("Favored Enemy (free Hunter's Mark)", None), "breath": ("Breath Weapon", None),
    "giant": ("Giant Ancestry", None), "adrenaline": ("Adrenaline Rush", "all"),
    "relentless": ("Relentless Endurance", None), "stonecunning": ("Stonecunning", None),
    "mi-spell": ("Magic Initiate spell", None), "species-spell": ("Species spell", None),
    "speak-animals": ("Speak with Animals", None),
}


def reset_uses(c, kind):
    """kind 'long' refills everything; 'short' refills per the RESOURCES table."""
    u = c.setdefault("uses", {})
    for k, (_, short) in RESOURCES.items():
        mx = resource_max(c, k)
        if not mx:
            u.pop(k, None)
            continue
        if kind == "long" or k not in u:
            u[k] = mx
        elif short == "all":
            u[k] = mx
        elif short == "one":
            u[k] = min(mx, u[k] + 1)
    if kind == "long" and c.get("spells"):
        c["spells"]["used"] = {}


def spell_slots(c):
    """{level: [max, left]} for the character's current level."""
    if not c.get("spells"):
        return {}
    C = CLASSES[c["cls"]]["caster"]
    out = {}
    for lv, n in C["slots"][min(c["level"], MAX_LEVEL)].items():
        used = c["spells"].get("used", {}).get(str(lv), 0)
        out[lv] = [n, max(0, n - used)]
    return out


def known_spells(c):
    """Every spell the character can cast now -> {id: source}. Source: 'class', 'always', 'mi', 'species', 'cantrip'."""
    out = {}
    s = c.get("spells")
    if s:
        for x in s["cantrips"]:
            out[x] = "cantrip"
        for x in s["prepared"]:
            out[x] = "class"
        for x in s.get("always", []):
            out[x] = "always"
        if c["cls"] == "cleric" and c["level"] >= 3:
            for x in ("aid", "bless", "cure-wounds", "lesser-restoration"):
                out[x] = "always"
    if c.get("mi"):
        for x in c["mi"]["cantrips"]:
            out.setdefault(x, "cantrip")
        out.setdefault(c["mi"]["spell"], "mi")
    for x in c.get("species_spells", {}).get("cantrips", []):
        out.setdefault(x, "cantrip")
    if c["level"] >= 3:
        if c["species"] == "elf":
            out.setdefault(ELF_LINEAGE[c["species_opt"]["lineage"]]["l3"], "species")
        if c["species"] == "tiefling":
            out.setdefault(TIEFLING_LEGACY[c["species_opt"]["legacy"]]["l3"], "species")
    if c["species"] == "gnome" and c["species_opt"].get("lineage") == "forest":
        out.setdefault("speak-with-animals", "species")
    return out


def spell_abil_for(c, sid, source):
    if source == "mi" or (source == "cantrip" and c.get("mi") and sid in c["mi"]["cantrips"]
                          and not (c.get("spells") and sid in c["spells"]["cantrips"])):
        return c["mi"]["abil"]
    if source == "species" or (source == "cantrip" and sid in c.get("species_spells", {}).get("cantrips", [])
                               and not (c.get("spells") and sid in c["spells"]["cantrips"])):
        return c["species_opt"].get("spell_abil") or "cha"
    return c["spells"]["abil"] if c.get("spells") else "int"


# ------------------------------------------------------------------------------------------------ levelling
def level_up_info(c):
    """What the next level gives, and what the player must choose. None if no level-up is due."""
    if c["level"] >= MAX_LEVEL or level_for_xp(c["xp"]) <= c["level"]:
        return None
    nl = c["level"] + 1
    CL = CLASSES[c["cls"]]
    info = {"level": nl, "hd": CL["hd"], "features": CL["features"].get(nl, []), "choose": {}}
    C = CL.get("caster")
    if C:
        need = C["prepared"][nl] - C["prepared"][c["level"]]
        maxl = max(C["slots"][nl])
        pool = []
        for l in range(1, maxl + 1):
            pool += class_spells(C["list"], l)
        if c["cls"] == "wizard":
            info["choose"]["book"] = {"n": 2, "from": [x for x in pool if x not in c["spells"]["book"]]}
        info["choose"]["prepare"] = {"n": need, "from": pool}
        info["slots"] = C["slots"][nl]
    if c["cls"] == "ranger" and nl == 2:
        info["choose"]["style"] = {"n": 1, "from": ["archery", "defense", "great-weapon-fighting", "two-weapon-fighting"]}
        info["choose"]["expertise"] = {"n": 1, "from": [k for k, v in c["skills"].items() if v == 1]}
    if c["cls"] == "wizard" and nl == 2:
        info["choose"]["expertise"] = {"n": 1, "from": [k for k in ("arcana", "history", "investigation", "medicine",
                                                                    "nature", "religion") if c["skills"].get(k) == 1]}
    if c["cls"] == "barbarian" and nl == 3:
        info["choose"]["skill"] = {"n": 1, "from": [k for k in CL["skill_list"] if not c["skills"].get(k)]}
    return info


def apply_level_up(c, choice, hp_roll):
    """Apply a level-up. choice = {book: [], prepare: [], style, expertise: [], skill: []}; hp_roll is the hit die
    result (rolled by the dice service) or None to take the fixed value. Raises BuildError."""
    info = level_up_info(c)
    _need(info, "No level-up is due.")
    for key, req in info["choose"].items():
        got = list(dict.fromkeys(choice.get(key) or []))
        if key == "style" and isinstance(choice.get("style"), str):
            got = [choice["style"]]
        _need(len(got) == req["n"] and all(g in req["from"] for g in got), "Level %d: choose %d for %s." %
              (info["level"], req["n"], key))
    hd = info["hd"]
    v = hp_roll if hp_roll is not None else hd // 2 + 1
    _need(1 <= v <= hd, "Bad hit die roll.")
    before = derive(c)["hp_max"]
    c["level"] = info["level"]
    c["hp_rolls"].append(v)
    if "book" in info["choose"]:
        c["spells"]["book"] += choice["book"]
    if "prepare" in info["choose"]:
        prep = choice["prepare"]
        if c["cls"] == "wizard":
            _need(all(p in c["spells"]["book"] for p in prep), "Prepare spells from your spellbook.")
        c["spells"]["prepared"] += [p for p in prep if p not in c["spells"]["prepared"]]
    if "style" in info["choose"]:
        st = choice["style"] if isinstance(choice["style"], str) else choice["style"][0]
        c["style"] = st
        c["feats"].append(st)
    for k in (choice.get("expertise") or []) if "expertise" in info["choose"] else []:
        c["skills"][k] = 2
        c["expertise"].append(k)
    for k in (choice.get("skill") or []) if "skill" in info["choose"] else []:
        c["skills"][k] = 1
    after = derive(c)
    c["hp"] += after["hp_max"] - before
    c["hd_left"] = c.get("hd_left", 0) + 1
    for k in RESOURCES:   # new uses arrive full
        mx = resource_max(c, k)
        if mx and k not in c["uses"]:
            c["uses"][k] = mx
        elif mx and c["uses"].get(k, 0) < mx and k in ("rage", "action-surge", "channel-divinity", "species-spell"):
            c["uses"][k] = c["uses"].get(k, 0) + (mx - resource_max(dict(c, level=c["level"] - 1), k))
    return info


def auto_level_up(c):
    """Level up with sensible defaults (average HP, first options). Used for heroes whose players are away."""
    info = level_up_info(c)
    if not info:
        return None
    ch = {}
    for k, req in info["choose"].items():
        pool = list(req["from"])
        if k in ("book", "prepare"):
            pool.sort(key=lambda s: -SPELLS[s]["level"])
        ch[k] = pool[:req["n"]] if k != "style" else (["defense"] if "defense" in pool else pool[:1])[0]
    if "prepare" in info["choose"] and c["cls"] == "wizard":
        ch["prepare"] = (ch.get("book") or [])[:info["choose"]["prepare"]["n"]]
    apply_level_up(c, ch, None)
    return info


# ------------------------------------------------------------------------------------------------ pre-made heroes
PREMADE = [
    {"name": "Brakka Stonejaw", "species": "dwarf", "cls": "fighter", "background": "soldier",
     "bg_bonus": {"str": 2, "con": 1}, "skills": ["perception", "survival"],
     "abilities": {"method": "array", "scores": {"str": 15, "dex": 10, "con": 14, "int": 8, "wis": 13, "cha": 12}},
     "cls_opt": {"kit": "A", "style": "defense", "masteries": ["greatsword", "flail", "javelin"]},
     "look": {"skin": 2, "hair": 5, "eyes": 1, "cloth": 3, "style": 2, "beard": 3, "seed": 11},
     "tag": "Tough as old boots. Big sword, heavy armour, never backs down."},
    {"name": "Wren Ashdown", "species": "elf", "cls": "wizard", "background": "sage",
     "species_opt": {"lineage": "high", "keen": "perception", "spell_abil": "int"},
     "bg_bonus": {"int": 2, "con": 1}, "skills": ["investigation", "insight"],
     "abilities": {"method": "array", "scores": {"str": 8, "dex": 13, "con": 14, "int": 15, "wis": 12, "cha": 10}},
     "cls_opt": {"cantrips": ["fire-bolt", "light", "mage-hand"],
                 "spells": ["magic-missile", "shield", "sleep", "burning-hands", "mage-armor", "detect-magic"],
                 "prepared": ["magic-missile", "shield", "sleep", "mage-armor"]},
     "bg_opt": {"cantrips": ["ray-of-frost", "minor-illusion"], "spell": "thunderwave"},
     "look": {"skin": 1, "hair": 8, "eyes": 4, "cloth": 7, "style": 4, "beard": 0, "seed": 22},
     "tag": "Clever and curious. Fire bolts, magic missiles and a spellbook full of tricks."},
    {"name": "Sister Maren", "species": "human", "cls": "cleric", "background": "acolyte",
     "species_opt": {"skill": "medicine", "feat": "alert", "size": "medium"},
     "bg_bonus": {"wis": 2, "cha": 1}, "skills": ["persuasion", "history"],
     "abilities": {"method": "array", "scores": {"str": 13, "dex": 10, "con": 14, "int": 8, "wis": 15, "cha": 12}},
     "cls_opt": {"order": "protector", "cantrips": ["sacred-flame", "guidance", "spare-the-dying"],
                 "prepared": ["cure-wounds", "healing-word", "bless", "guiding-bolt"]},
     "bg_opt": {"cantrips": ["light", "thaumaturgy"], "spell": "shield-of-faith"},
     "look": {"skin": 4, "hair": 2, "eyes": 2, "cloth": 1, "style": 1, "beard": 0, "seed": 33},
     "tag": "Kind but fierce. Heals friends, shields the weak, smites the wicked."},
    {"name": "Pip Nettlefoot", "species": "halfling", "cls": "rogue", "background": "criminal",
     "bg_bonus": {"dex": 2, "int": 1}, "skills": ["acrobatics", "perception", "deception", "investigation"],
     "abilities": {"method": "array", "scores": {"str": 8, "dex": 15, "con": 14, "int": 12, "wis": 13, "cha": 10}},
     "cls_opt": {"expertise": ["stealth", "perception"], "masteries": ["shortsword", "shortbow"]},
     "look": {"skin": 3, "hair": 1, "eyes": 3, "cloth": 9, "style": 0, "beard": 0, "seed": 44},
     "tag": "Small, sneaky and very lucky. Strikes from the shadows."},
    {"name": "Thorn Ashvane", "species": "goliath", "cls": "barbarian",
     "background": "soldier", "species_opt": {"giant": "stone"},
     "bg_bonus": {"str": 2, "con": 1}, "skills": ["perception", "survival"],
     "abilities": {"method": "array", "scores": {"str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10}},
     "cls_opt": {"masteries": ["greataxe", "handaxe"]},
     "look": {"skin": 6, "hair": 0, "eyes": 5, "cloth": 4, "style": 3, "beard": 1, "seed": 55},
     "tag": "A giant-kin with a giant axe. Rages through anything."},
    {"name": "Lark Fennick", "species": "gnome", "cls": "ranger", "background": "criminal",
     "species_opt": {"lineage": "forest", "spell_abil": "wis"},
     "bg_bonus": {"dex": 2, "con": 1}, "skills": ["nature", "survival", "animal-handling"],
     "abilities": {"method": "array", "scores": {"str": 10, "dex": 15, "con": 13, "int": 12, "wis": 14, "cha": 8}},
     "cls_opt": {"masteries": ["longbow", "shortsword"], "prepared": ["cure-wounds", "ensnaring-strike"]},
     "look": {"skin": 0, "hair": 3, "eyes": 0, "cloth": 2, "style": 5, "beard": 0, "seed": 66},
     "tag": "A sharp-eyed gnome archer who talks to animals."},
]


def premade(i, name=None):
    p = copy.deepcopy(PREMADE[i])
    p.pop("tag", None)
    if name:
        p["name"] = name
    return build(p)
