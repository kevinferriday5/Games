# d20 Tales

Pen-and-paper fantasy role-playing on Kevarcade, with Claude as the live Dungeon Master. Play solo (one hero, or one
person running a party) or as a party of up to 4 online with a join code. Page: `https://kevarcade.uk/d20/`.

**The game does all the rules; Claude only tells the story.** Dice, ability scores, HP, AC, inventory, gold, XP,
levelling, conditions, spell slots and all combat maths happen in Python on the server. Claude can only act through a
fixed set of commands (narrate, describe_scene, voice_npc, request_roll, offer_choices, start_combat, give_item,
give_gold, award_xp, apply_damage_or_condition, move_to_location, end_scene, end_session and a few more). The engine
checks every command against the rules and the campaign file and refuses anything that doesn't fit (unknown monsters,
loot that isn't in the campaign, too much gold or XP, moves along roads that don't exist).

## Setting it up on the server

Everything runs inside the existing `games-scores` service (`_server/scores_api.py`), so there is no new service and
no new Nginx route: `/api/d20/...` goes through the same `/api/` proxy as the high scores.

1. Push to `main` as usual (the server pulls it within a minute; the service restarts itself when its code changes).
2. Get an API key from the Anthropic Console (console.anthropic.com, *API keys*). Put some credit on the account.
3. On the server, as root (Contabo console or ssh):

   ```
   bash /var/www/games/_server/d20_setup.sh
   ```

   It asks for the key (typing is hidden), checks it with Anthropic, saves it in `/etc/kevarcade/d20.env` (root only,
   mode 600, never in this repository), adds a systemd drop-in so `games-scores` gets it as an environment variable,
   restarts the service and checks that the DM is ready. Run it again to change the key;
   `bash /var/www/games/_server/d20_setup.sh --remove` takes it away.

Without a key the game still works up to the point where the DM speaks: tables then pause politely ("the DM hasn't
arrived yet") and keep the game saved.

### Environment variables

| Variable | What it does |
|---|---|
| `ANTHROPIC_API_KEY` | The Claude API key. Only the server reads it; it is never sent to a browser. |
| `D20_MODEL` | Optional default model (default `claude-sonnet-5-5`). A model saved on the admin page wins over this. |
| `D20_FAKE_DM` | `1` = a stand-in DM with canned replies and no API calls. For tests only. |
| `D20_RATE` | Requests a minute per address (default 900). |

To set the optional ones, add lines to `/etc/kevarcade/d20.env` (e.g. `D20_MODEL=claude-haiku-5-5`) and run
`systemctl restart games-scores`.

### Data

`~/game-data/d20.db` (SQLite, next to `scores.db`): heroes, tables (games in progress, saved after every change),
the Graveyard, the token and cost log, and settings (caps, model). Back it up with the rest of `~/game-data`.

## Costs and caps

* Admin page: `https://kevarcade.uk/d20/admin/` (save your admin key on `https://kevarcade.uk/admin/` first; there is
  a link there). It shows today's spend against the cap, calls and tokens per day, spend per player, every DM call
  (tokens in/out, cache writes/reads, time, cost), tables open now, and lets you change the caps, switch the DM off,
  or change the model.
* Caps (per UK day): **$5 for the whole site** and **$2 per player**. In a party game the cost of each DM turn is
  shared between the players at the table. When a cap would be passed the table pauses with a friendly note, the
  game is saved, and it carries on from the same spot next day (or when you raise the cap; players press *Try again*).
* If the API fails (network, overload, a bad key) the call is retried once, then the table pauses the same way.
* Prompt caching: the DM rules, the SRD summary and the whole campaign file are one cached system prompt, so after the
  first call each turn mostly pays the cheap cache-read price. A typical turn costs about 1–3 cents.
* Prices used for the log are in `PRICES` at the top of `dm.py`; update them if Anthropic changes its prices.

## Adding a campaign

Drop a JSON file in `_server/d20/campaigns/` and push. It appears in the campaign list straight away (no restart).
Check it first, from the `_server` folder:

```
cd _server && python3 -m d20.campaign d20/campaigns/my-campaign.json
```

It prints `OK` or a list of problems (unknown monster or item ids, scenes pointing at places not on the map, and so
on). A file with problems is left out of the list rather than breaking the site. `lantern-of-thornbrook.json` is the
full example to copy.

Use only SRD 5.2.1 material (monsters, items and spells by their SRD id, e.g. `goblin-warrior`, `potion-of-healing`)
and your own places and people: no named published settings.

### The format

```jsonc
{
  "format": 1,
  "id": "my-campaign",                 // must match the file name
  "title": "…", "blurb": "…",          // shown on the campaign list
  "levels": [1, 3],                    // hero levels it is written for (the engine supports levels 1-3)
  "players": [1, 4], "sessions_n": 3, "minutes": "30-45 minutes a session",
  "tone": "family",                    // or "dark"; players can also pick the tone per table
  "goal": "One line: what the heroes are trying to do.",
  "premise": "The background the DM knows.",
  "dm_notes": ["Advice for the DM: tone, other ways through fights, how the big puzzle works."],

  "map": {                             // the travel map, drawn in code; 100 × 70 units
    "title": "…", "w": 100, "h": 70,
    "features": [{"kind": "river", "pts": [[0, 40], [30, 46]]}, {"kind": "forest", "x": 50, "y": 28, "r": 15}],
    "locations": [{"id": "home", "name": "Home", "x": 16, "y": 52, "kind": "village", "start": true}],
    "paths": [["home", "wood"]]        // the only roads the heroes (and the DM) can travel
  },
  "locations": {                       // one per map location
    "home": {"name": "…", "kind": "village", "desc": "…", "sights": ["…"],
             "art": {"scene": "village", "time": "dusk", "weather": "clear"}}
  },
  "npcs": {
    "mayor": {"name": "…", "where": "home", "attitude": "friendly",   // friendly | indifferent | hostile
              "look": "…", "voice": "…", "motive": "…", "secret": "…", "reward": "…"}
  },
  "encounters": {
    "rats": {"where": "home", "difficulty": "low", "terrain": "interior",
             "monsters": [{"id": "giant-rat", "n": [1, 2, 3, 3]}],      // count for 1, 2, 3, 4 heroes (or one number)
             "tactics": "…", "avoid": "How to get past without fighting.",
             "objective": "optional: what winning means if it isn't 'defeat them all'"}
  },                                   // add "surrender": 0.5 to a monster to have it give up at half HP
  "loot": {"prizes": {"where": "home", "gold": 5, "items": [["potion-of-healing", 1]], "note": "…"}},
  "flags": {"met-mayor": "What it means when this is set."},           // quest flags the DM can set
  "sessions": [
    {"n": 1, "title": "…", "level": 1, "start": "home", "goal": "…", "summary": "…",
     "scenes": [
       {"id": "s1-start", "title": "…", "where": "home", "npcs": ["mayor"],
        "setup": "What is going on and what checks fit (with DCs).",
        "beats": ["Things that should happen"], "loot": ["prizes"], "flags": ["met-mayor"],
        "encounter": "rats", "optional_encounter": "…", "end_when": "…", "next": ["s1-wood"]}
     ]}
  ],
  "endings": [{"id": "…", "title": "…", "when": "Which outcome this is.", "text": "The epilogue."}],
  "milestones": {"1": 300, "2": 600, "3": 900},  // XP each hero is raised to at the end of that session
  "limits": {"gold_per_scene": 80, "xp_per_award": 100}
}
```

### Open campaigns (sandbox)

Add `"style": "open"` and leave out `sessions`: the game makes plain chapters (`sessions_n` of them, at most;
`"min_sessions"` is when the DM may end the story). Instead of scenes, give `threads`: loose ends the heroes can pick
up or ignore. The DM reveals, pursues, develops and ties them off with its `thread` tool, names each chapter after
what the party chases (`set_chapter`), and can spin new threads from what the players do. A thread the heroes knew
about but left alone for a whole chapter moves one step along its `clock` between chapters. Give each encounter a
`level` (what it is written for): the engine scales it to the party. `tides-of-gullhaven.json` is the example.

```jsonc
"threads": {
  "lights-in-the-caves": {"title": "Lights in the caves", "known": true,          // known from the start, or hidden
    "hook": "What the players hear.", "truth": "What is really going on (DM only).",
    "clock": ["what is happening now", "if ignored, then…", "…and then the worst"],
    "where": ["old-wick"], "npcs": ["lark"], "encounters": ["grey-gulls"], "loot": ["smuggler-crates"],
    "ends": ["ways it could turn out"]}
}
```

Allowed map `kind`s: village, ford, forest, hollow, camp, tower, marsh, chapel, road, cave, ruin, castle, town, tavern,
hills, mountain, coast, dungeon, farm, bridge, lake. Art `scene`s: the same plus `interior` and `river`. Battle
`terrain`: forest, interior, camp, river, ruin, marsh, chapel, road, cave, village, open.

Balance: `python3 -m unittest d20.tests.test_combat` (from `_server`) plays every encounter in every campaign file 20
times for 1–4 heroes on autopilot and prints the win rates. Aim for 80%+ on ordinary fights; boss fights can be lower
if there is a trick to them (put it in `dm_notes`).

## Code map

| File | What it is |
|---|---|
| `api.py` | The `/api/d20/*` routes (called from `scores_api.py`). |
| `rules.py` | Species, backgrounds, 6 classes (Barbarian, Cleric, Fighter, Ranger, Rogue, Wizard) for levels 1–3, items, building and deriving a character, levelling, pre-made heroes. |
| `dice.py`, `engine.py` | Dice; checks, saves, advantage, damage, healing, death saves, rests, inventory, spell slots. |
| `spells.py` | How each supported spell works in play. |
| `combat.py` | Grid battles: initiative, movement, opportunity attacks, attacks, spells, monster AI, auto-resolve. |
| `campaign.py` | Loads and checks campaign files. |
| `dmtools.py` | The DM's command set and the checks on every command. |
| `dm.py` | Calls the Claude API: prompts, caching, the tool loop, caps, the cost log, epitaphs. |
| `tables.py` | Live tables: seats, spotlight turns, pending rolls, sessions, long-poll updates, pausing. |
| `hall.py`, `store.py` | Hall of Heroes, Graveyard and high scores; the SQLite store. |
| `data/srd.json` | SRD monsters, spells and items, made by `tools/build_srd.py` from the SRD 5.2.1 markdown. |
| `web/` | The page's source parts. Edit them, then `sh _server/d20/web/build.sh` writes `d20/index.html`. |

High-score boards (game `d20`): `renown` (XP + 250 per campaign finished + 10 per kill + gold, per hero), `campaigns`
(campaigns finished, per player), `hardcore` (permadeath heroes: level × 1000 + XP).

## Tests

From the `_server` folder:

```
python3 -m unittest d20.tests.test_rules d20.tests.test_combat d20.tests.test_play
```

`test_play` starts a copy of the score service on port 8097 with the stand-in DM and plays the whole starter campaign
solo and as a party over HTTP, plus the cap and pause checks. It never calls the real API.

## Licence and attribution

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC,
available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0
International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

The same notice is shown at the foot of the game's home page. d20 Tales is compatible with fifth edition; it is not
affiliated with or endorsed by Wizards of the Coast.
