# Daily content

Shared daily content for KevArcade, written by Claude **once a day**, saved on the server and served to every
player. It runs inside the existing score service (`_server/scores_api.py`, systemd unit `games-scores`), the same
way d20 Tales and Thingummy do: no new processes, no Nginx changes, Python standard library only.

It asks Claude through **the storyteller** (`_server/storyteller/`), Kevarcade's one shared Claude client, cost
ledger, caps and daily-job runner, as its app `daily`. So its spending shows up with everything else on
/admin/storyteller/, is covered by the site-wide cap, and its 5am run is a storyteller job.

What it makes each morning:

| Feature | What players see | Where |
|---|---|---|
| `roundup` | **The KevArcade Morning Edition**: yesterday's new champions (and who they knocked off), close races, personal bests, play streaks, the best newcomer, Daily winners, challenges done, a one to watch. Archive of past days, "Copy for family chat", "Keep me out of the paper". | Homepage, under the top row (`shared/morning.js`) |
| `challenges` | 3 **daily challenges**: one "new personal best", two "score at least X" (X = about the middle of that game's table) | Homepage, next to the paper |
| `weekly` | 2 **weekly challenges** (Monday to Sunday): a harder "score at least X" (near the top of the table) and "get into the top 5" | Homepage |
| `dopewars` | Drug Wars **Daily Deal** words: a newsboy headline for each seeded price spike or crash, the Mayor's Notice, gossip at the Rusty Nail, the old lady's sayings, quiet-day headlines | `dopewars/` in Daily Deal mode |
| `bullsbears` | Bulls, Bears & Bad Ideas **Daily Challenge** news tape: company news, rumours (true or false, the false ones are the red herrings), tips, market news, silly stories, crash warnings | `bullsbears/` Daily Challenge card |
| `tattoriches` | Tat to Riches **Daily Challenge**: today's cast (a new name, personality, greeting and haggling lines for every seller, customer and volunteer) and the paper's fad headlines | `tattoriches/` Daily Challenge button |

## The rule: code decides, Claude only writes

Claude never decides a number, an event or a winner.

* **Morning Edition:** the code works out every fact from the score tables (`features/roundup.py`), and Claude
  writes them up. Each story must point at one of the given facts and name its players. Any number in the text
  must appear in the facts, and players who opted out are never in the facts. All of this is checked.
* **Challenges:** the code picks the games (seeded by the date, a spread of sections, not the same games as the
  last two days or as this week's weekly) and sets every target from the real table. Claude writes the title and
  blurb. The only number Claude may use is the target text.
* **Trading games:** each game's Daily mode is seeded. The server runs an exact Python copy of the game's seeded
  generator (`seeds.py`) to list the day's events, and Claude writes words for them, matched by event id. The game
  only uses the words when the event matches (same drug and direction, same company and kind, same fad). Using
  them never changes how many random numbers the game draws, so play is identical with or without the pack. No
  pack at all (404, held, cap reached, no key) means the game uses its own built-in words.
  `tests/test_parity.py` runs each game's own JavaScript in Node and checks that the Python lists match exactly.

### The new Daily Challenges

* **Bulls, Bears & Bad Ideas:** the era comes from the date. Every market draw comes from a stream seeded by the
  date and trading tick, and the news follows the day's script (`dailyScript()` in the game). The insider's tip
  comes true (or not) whether you pay for it or not. Only your trades and your luck with the investigators are
  your own. It has a board `daily-YYYY-MM-DD` (net worth). Tested: two players, one trading madly and paying for
  every tip and one doing nothing, see identical prices and news.
* **Tat to Riches:** the game reseeds at fixed points (`seedR`): the fads each morning, each place you visit
  (by day, part of day and place), each drive, each night. So the same choices give the same stalls, prices and
  people for everyone. It has a board `daily-YYYY-MM-DD` and its own save (`tattoriches-daily-v1`), so a normal
  game in progress is never touched.
* **Drug Wars** already had its Daily Deal. Only the words are new.

## Setup

1. Push to `main` (the server pulls it within a minute, and the score service restarts itself).
2. On the server, as root: `bash /var/www/games/_server/daily_setup.sh`. If d20 Tales and Thingummy already have
   their key, this just checks it and makes today's content. Otherwise it asks for a key first.
3. Open https://kevarcade.uk/admin/daily/ (your admin key must be saved on /admin/ in that browser).

Without a key everything still works: the homepage shows built-in editions and challenge blurbs, and the games
use their own words.

### Environment variables

| Variable | Where | What |
|---|---|---|
| `ANTHROPIC_API_KEY` | `/etc/kevarcade/d20.env` (root only), passed to the service by a systemd drop-in made by `d20_setup.sh` | The Claude API key, shared with d20 Tales and Thingummy through the storyteller. Never in the repo or the browser. |
| `STORY_MODEL` | same file (optional) | The model. Default `claude-haiku-5-5` (Claude Haiku 5.5, the fastest and cheapest current model). The admin page setting wins over this. |
| `STORY_FAKE=1` | tests / trying it locally | Use each feature's stand-in writer instead of Claude. |
| `STORYTELLER_NO_JOBS=1` | tests / trying it locally | Don't start the storyteller's daily-job thread. |
| `SCORES_DB`, `SCORES_PORT` | as before | The data folder is the folder of `SCORES_DB` (normally `~/game-data/`). |

Files on the server:
* `~/game-data/daily.db`: the hold setting, generation runs (`runs`), the score log the Morning Edition reads
  (`scorelog`: every posted score, its previous best, its rank and who was No. 1 before), opt-outs and challenge
  ticks (`done`).
* `~/game-data/storyteller.db` (the storyteller's): every Claude call's cost (`usage`, app `daily`), the caps and
  model settings (`daily.enabled`, `daily.daily_cap`, `daily.model`, `site.daily_cap`) and the job results.
* `~/game-data/daily/<YYYY-MM-DD>/<feature>.json`: each day's content with the facts it was written from,
  its status and where it came from. Older versions are kept in `.old/`. Weekly content is filed under its Monday.

## The schedule

The storyteller's job runner runs the job `daily-content` once a day at **05:00 UK time** (`jobs.register` in
`core.init`). It makes everything that's missing for today, in order: weekly (on Mondays), daily challenges, the
three game packs, then the Morning Edition. If anything errors, the job is tried again every 15 minutes (up to 4
times that day). It also makes **tomorrow's** game packs,
so they're ready at midnight. Packs don't depend on yesterday, so tomorrow's can be previewed a day early. If the
server was down at 05:00, the run happens as soon as it's back. Nothing that already exists is remade (so your
edits are safe). Use ↻ on the admin page to remake something on purpose.

When there's nothing to write about (for example, no scores on any table yet), the challenges are skipped that day.

## The admin page (/admin/daily/)

* Tiles: spend today against the cap, whether the key is set, the model, on/off/hold, the run time, the number
  of players who opted out of the paper.
* Today and tomorrow for every feature: live or held, where it came from (claude, fallback, edited), when and
  any note (e.g. "fixed on the second go", "daily cap reached").
* **Preview / edit**: a readable preview, the facts Claude was given, and the words as JSON to edit. Saving runs
  the same checks as Claude's reply, so you can't break a game.
* **↻ Regenerate** makes a fresh version now (it takes up to a minute with Claude; the page updates itself).
* **Publish / Hold**: held content isn't served (players get the built-in text). Tick **Hold new content for my
  OK** to have each morning's content wait for you. With it unticked (the default), it goes live by itself.
* Settings: on/off, hold, daily cap, model (on/off, cap and model are the storyteller's settings for app `daily`).

## Costs

Each call's tokens and cost go in the storyteller's ledger under app `daily`. /admin/daily/ shows this app's spend
per day, latest calls and runs, and /admin/storyteller/ shows it next to d20 Tales and Thingummy.
Claude Haiku 5.5 costs $0.10 per million input tokens and $0.50 per million output tokens (for prompts under 100k
tokens; ours are a few thousand). A normal morning is about 8 calls (today's challenges and Morning Edition, and
tomorrow's three packs, with Bulls, Bears split into four parts of 15 trading days), plus one on Mondays for the
weekly challenges. The very first run also makes today's packs, so about 14 calls. That's roughly 30k input and
40k output tokens, so **about 2 or 3 cents a day**, or about 10 cents with a retry or two. The **daily cap** (default $0.50) is checked before every call, against the worst case for
that call, as is the storyteller's site-wide cap. Once either would be passed, everything falls back to built-in
text until tomorrow. Prices are in `storyteller/claude.py` (`PRICES`).

To look from the server instead: `sqlite3 ~/game-data/storyteller.db "SELECT day, COUNT(*), ROUND(SUM(cost),4)
FROM usage WHERE app='daily' GROUP BY day ORDER BY day DESC LIMIT 14"`.

## How a reply is checked

1. Claude is asked to reply by calling one tool whose input is the feature's schema (`claude.forced_tool` in the
   storyteller; limits like `maxLength` are left out of what's sent and checked here instead).
2. `core.validate()` checks the shape and lengths, and `feature.check()` checks the content (every event id
   exactly once, drug/company/fad named, `{p}` in haggling lines, no made-up numbers, no opted-out names...).
3. On any problem Claude gets **one** more go with the list of problems. If that fails too (or the API is down,
   no key, cap reached), the feature's `fallback()` is used: a built-in edition and blurbs for the homepage, and
   "no pack" for the games.

## Players' privacy

Names are whatever players typed for a high score. "Keep me out of the paper" (on the Morning Edition, shown to
players who have a browser ID) stores their ID in `optout`. From the next edition on, they're left out of every
fact (including as "knocked off"), and the check refuses any edition that names them. The grown-ups-only game
(Drug Wars) is never in the family paper or the challenges.

## Adding a daily feature

1. Write `features/<name>.py` with a `Feature` subclass and `register(...)` it, then import it in
   `features/__init__.py`:
   ```python
   from ..core import Feature, register

   class Horoscopes(Feature):
       name = "horoscopes"            # GET /api/daily/horoscopes?date=YYYY-MM-DD
       title = "Arcade horoscopes"
       order = 40                     # morning run order
       ahead = True                   # also make tomorrow's (if it doesn't need yesterday's data)
       period = "day"                 # or "week" (filed under the Monday)
       max_tokens = 1500
       system = "You write silly horoscopes for the arcade's sections..."
       schema = {"type": "object", "properties": {"signs": {"type": "array", "items": {...}}}, "required": ["signs"]}

       def facts(self, ctx):          # code decides everything; return None to skip the day
           return {"sections": [...]}
       def check(self, content, facts):   # extra checks, a list of problems
           return []
       def fallback(self, facts):     # built-in content, or None for "no pack"
           return {...}
       def public(self, doc, ctx, uid=None):   # what players get (default: the content)
           return doc["content"]

   register(Horoscopes())
   ```
2. Use it from a page with `fetch('/api/daily/horoscopes?date=' + date)`, keeping the built-in text when it 404s.
3. Add a stand-in (`fake()`) and a test in `tests/test_daily.py`.
4. If it copies a game's seeded generator, add it to `seeds.py`, `tools/extract.js` (data the copy needs) and
   `tests/parity.js` + `tests/test_parity.py`. After changing a game's data tables, re-run
   `node _server/daily/tools/extract.js`.

The server restarts itself when any `.py` file here changes (`watched_files()` in `scores_api.py`).

## Routes

Public: `GET /api/daily/<feature>?date=` (today by default, at most a day ahead), `GET /api/daily/roundup/archive`,
`GET /api/daily/challenges?date=&uid=` (today's and this week's challenges, your ticks, this week's champs),
`GET|POST /api/daily/optout`. Admin (header `X-Admin-Key`): `GET status | doc | usage`,
`POST regenerate | save | status | settings | run`. Details at the top of `api.py`.

The game packs key their events by a hash of the seed and event id rather than by day, so a peek at the download
doesn't read like a list of tomorrow's price moves.

## Tests

```
cd _server
python3 -m unittest daily.tests.test_daily     # pretend Claude: retry, fallback, cap, costs, facts, opt-out, challenges, job
python3 -m unittest daily.tests.test_parity    # needs node: Python generators = the games' own JavaScript
```
To try it all locally with the stand-in writer:
`SCORES_DB=/tmp/k/scores.db SCORES_PORT=18081 STORY_FAKE=1 THINGUMMY_FAKE=1 python3 scores_api.py`, then
`curl -X POST -H "X-Admin-Key: $(cat /tmp/k/admin_key)" -d '{}' localhost:18081/api/daily/admin/run`.
