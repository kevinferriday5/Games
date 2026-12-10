"""How the engine resolves spells. One entry per spell it understands; values follow the SRD 5.2.1 spell text.

Keys
  time     action | bonus | reaction | long (10 minutes or more: out of combat only)
  range    feet (0 = self, 5 = touch)
  kind     attack (spell attack roll) | save | heal | darts | buff | temp | util | teleport | stabilize | cleanse
  melee    True for melee spell attacks (touch)
  dmg      dice, type  (per: extra dice per slot level above the spell's level)
  save     ability for a saving throw; half: True if a success halves the damage
  area     {'shape': 'sphere'|'cone'|'cube'|'square', 'size': feet}  ('at': 'self' or 'point')
  n        number of targets (n_per: more per slot level above)
  rider    condition(s) on a failed save / on a hit, with 'until'
  conc     needs Concentration
  fx       a named effect the engine knows (bless, bane, shield-of-faith, mage-armor, hunters-mark, ...)
Any other SRD spell can still be cast outside combat: it spends the slot and the DM narrates what it does.
"""

FX = {
    # ------------------------------------------------------------------ cantrips
    "fire-bolt": {"time": "action", "range": 120, "kind": "attack", "dmg": "1d10", "type": "fire"},
    "ray-of-frost": {"time": "action", "range": 60, "kind": "attack", "dmg": "1d8", "type": "cold", "slow": 10},
    "shocking-grasp": {"time": "action", "range": 5, "kind": "attack", "melee": True, "dmg": "1d8",
                       "type": "lightning", "no_oa": True},
    "chill-touch": {"time": "action", "range": 5, "kind": "attack", "melee": True, "dmg": "1d10", "type": "necrotic",
                    "no_heal": True},
    "poison-spray": {"time": "action", "range": 30, "kind": "attack", "dmg": "1d12", "type": "poison"},
    "starry-wisp": {"time": "action", "range": 60, "kind": "attack", "dmg": "1d8", "type": "radiant"},
    "acid-splash": {"time": "action", "range": 60, "kind": "save", "save": "dex", "dmg": "1d6", "type": "acid",
                    "area": {"shape": "sphere", "size": 5, "at": "point"}},
    "sacred-flame": {"time": "action", "range": 60, "kind": "save", "save": "dex", "dmg": "1d8", "type": "radiant"},
    "spare-the-dying": {"time": "action", "range": 15, "kind": "stabilize"},
    "guidance": {"time": "action", "range": 5, "kind": "buff", "fx": "guidance", "conc": True, "target": "ally"},
    "resistance": {"time": "action", "range": 5, "kind": "buff", "fx": "resistance", "conc": True, "target": "ally"},
    # ------------------------------------------------------------------ level 1
    "magic-missile": {"time": "action", "range": 120, "kind": "darts", "n": 3, "n_per": 1, "dmg": "1d4+1",
                      "type": "force"},
    "burning-hands": {"time": "action", "range": 0, "kind": "save", "save": "dex", "half": True, "dmg": "3d6",
                      "per": "1d6", "type": "fire", "area": {"shape": "cone", "size": 15, "at": "self"}},
    "thunderwave": {"time": "action", "range": 0, "kind": "save", "save": "con", "half": True, "dmg": "2d8",
                    "per": "1d8", "type": "thunder", "push": 10, "area": {"shape": "cube", "size": 15, "at": "self"}},
    "chromatic-orb": {"time": "action", "range": 90, "kind": "attack", "dmg": "3d8", "per": "1d8", "type": "fire",
                      "types": ["acid", "cold", "fire", "lightning", "poison", "thunder"]},
    "ice-knife": {"time": "action", "range": 60, "kind": "attack", "dmg": "1d10", "type": "piercing",
                  "burst": {"save": "dex", "dmg": "2d6", "per": "1d6", "type": "cold", "size": 5}},
    "ray-of-sickness": {"time": "action", "range": 60, "kind": "attack", "dmg": "2d8", "per": "1d8", "type": "poison",
                        "rider": [{"id": "poisoned", "until": "caster_end"}]},
    "color-spray": {"time": "action", "range": 0, "kind": "save", "save": "con",
                    "rider": [{"id": "blinded", "until": "caster_end"}],
                    "area": {"shape": "cone", "size": 15, "at": "self"}},
    "sleep": {"time": "action", "range": 60, "kind": "save", "save": "wis", "conc": True, "fx": "sleep",
              "rider": [{"id": "incapacitated", "until": "own_end", "then": "sleep"}],
              "area": {"shape": "sphere", "size": 5, "at": "point"}, "foes_only": True},
    "shield": {"time": "reaction", "range": 0, "kind": "buff", "fx": "shield", "target": "self"},
    "mage-armor": {"time": "action", "range": 5, "kind": "buff", "fx": "mage-armor", "target": "ally",
                   "lasts": "long"},
    "false-life": {"time": "action", "range": 0, "kind": "temp", "dmg": "2d4+4", "per_flat": 5, "target": "self"},
    "grease": {"time": "action", "range": 60, "kind": "save", "save": "dex", "rider": [{"id": "prone"}],
               "area": {"shape": "square", "size": 10, "at": "point"}},
    "cure-wounds": {"time": "action", "range": 5, "kind": "heal", "dmg": "2d8", "per": "2d8", "add_mod": True,
                    "target": "ally"},
    "healing-word": {"time": "bonus", "range": 60, "kind": "heal", "dmg": "2d4", "per": "2d4", "add_mod": True,
                     "target": "ally"},
    "guiding-bolt": {"time": "action", "range": 120, "kind": "attack", "dmg": "4d6", "per": "1d6", "type": "radiant",
                     "mark_adv": True},
    "inflict-wounds": {"time": "action", "range": 5, "kind": "save", "save": "con", "half": True, "dmg": "2d10",
                       "per": "1d10", "type": "necrotic"},
    "bless": {"time": "action", "range": 30, "kind": "buff", "fx": "bless", "conc": True, "n": 3, "n_per": 1,
              "target": "ally"},
    "bane": {"time": "action", "range": 30, "kind": "save", "save": "cha", "fx": "bane", "conc": True, "n": 3,
             "n_per": 1},
    "shield-of-faith": {"time": "bonus", "range": 60, "kind": "buff", "fx": "shield-of-faith", "conc": True,
                        "target": "ally"},
    "command": {"time": "action", "range": 60, "kind": "save", "save": "wis", "n": 1, "n_per": 1,
                "rider": [{"id": "commanded", "until": "own_end"}]},
    "sanctuary": {"time": "bonus", "range": 30, "kind": "buff", "fx": "sanctuary", "target": "ally"},
    "hunters-mark": {"time": "bonus", "range": 90, "kind": "mark", "fx": "hunters-mark", "conc": True,
                     "dmg": "1d6", "type": "force"},
    "ensnaring-strike": {"time": "bonus", "range": 0, "kind": "buff", "fx": "ensnaring-strike", "conc": True,
                         "target": "self", "dmg": "1d6", "per": "1d6"},
    "entangle": {"time": "action", "range": 90, "kind": "save", "save": "str", "conc": True,
                 "rider": [{"id": "restrained", "until": "conc"}], "area": {"shape": "square", "size": 20, "at": "point"}},
    "goodberry": {"time": "action", "range": 0, "kind": "util", "fx": "goodberry", "target": "self"},
    "expeditious-retreat": {"time": "bonus", "range": 0, "kind": "buff", "fx": "expeditious", "conc": True,
                            "target": "self"},
    "longstrider": {"time": "action", "range": 5, "kind": "buff", "fx": "longstrider", "target": "ally",
                    "lasts": "long"},
    "charm-person": {"time": "action", "range": 30, "kind": "save", "save": "wis", "adv_in_combat": True,
                     "rider": [{"id": "charmed", "until": "damage"}], "humanoid": True},
    "faerie-fire": {"time": "action", "range": 60, "kind": "save", "save": "dex", "conc": True,
                    "rider": [{"id": "outlined", "until": "conc"}], "area": {"shape": "cube", "size": 20, "at": "point"}},
    "hellish-rebuke": {"time": "reaction", "range": 60, "kind": "save", "save": "dex", "half": True, "dmg": "2d10",
                       "per": "1d10", "type": "fire"},
    # ------------------------------------------------------------------ level 2
    "aid": {"time": "action", "range": 30, "kind": "buff", "fx": "aid", "n": 3, "target": "ally", "lasts": "long"},
    "hold-person": {"time": "action", "range": 60, "kind": "save", "save": "wis", "conc": True, "n": 1, "n_per": 1,
                    "rider": [{"id": "paralyzed", "until": "conc", "repeat": True}], "humanoid": True},
    "lesser-restoration": {"time": "bonus", "range": 5, "kind": "cleanse", "target": "ally",
                           "ends": ["blinded", "deafened", "paralyzed", "poisoned"]},
    "prayer-of-healing": {"time": "long", "range": 30, "kind": "heal", "dmg": "2d8", "per": "1d8", "n": 5,
                          "target": "ally"},
    "spiritual-weapon": {"time": "bonus", "range": 60, "kind": "attack", "melee": True, "dmg": "1d8", "per": "1d8",
                         "add_mod": True, "type": "force", "conc": True, "fx": "spiritual-weapon", "reach": 60},
    "scorching-ray": {"time": "action", "range": 120, "kind": "attack", "dmg": "2d6", "type": "fire", "rays": 3,
                      "rays_per": 1},
    "shatter": {"time": "action", "range": 60, "kind": "save", "save": "con", "half": True, "dmg": "3d8",
                "per": "1d8", "type": "thunder", "area": {"shape": "sphere", "size": 10, "at": "point"}},
    "acid-arrow": {"time": "action", "range": 90, "kind": "attack", "dmg": "4d4", "per": "1d4", "type": "acid",
                   "miss_half": True, "later": "2d4"},
    "misty-step": {"time": "bonus", "range": 30, "kind": "teleport", "target": "self"},
    "blur": {"time": "action", "range": 0, "kind": "buff", "fx": "blur", "conc": True, "target": "self"},
    "invisibility": {"time": "action", "range": 5, "kind": "buff", "fx": "invisible", "conc": True, "target": "ally"},
    "blindness-deafness": {"time": "action", "range": 120, "kind": "save", "save": "con", "n": 1, "n_per": 1,
                           "rider": [{"id": "blinded", "until": "minute", "repeat": True}]},
    "web": {"time": "action", "range": 60, "kind": "save", "save": "dex", "conc": True,
            "rider": [{"id": "restrained", "until": "conc"}], "area": {"shape": "cube", "size": 20, "at": "point"}},
}


def fx(sid):
    return FX.get(sid)


def scaled(expr, per, extra):
    """'3d6' with per '1d6' and 2 extra levels -> '5d6'. Handles '2d8' per '2d8' etc."""
    if not per or extra <= 0:
        return expr
    import re
    m = re.match(r"(\d+)d(\d+)(.*)", expr)
    pm = re.match(r"(\d+)d(\d+)", per)
    if m and pm and m.group(2) == pm.group(2):
        return "%dd%s%s" % (int(m.group(1)) + int(pm.group(1)) * extra, m.group(2), m.group(3))
    return expr + "".join("+" + per for _ in range(extra))
