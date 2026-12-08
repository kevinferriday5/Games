# Kevarcade

This repository is Kevarcade, Kevin's games website, live at https://kevarcade.uk (HTTPS via Let's Encrypt; the old
address http://77.216.203.145 redirects there). The server (77.216.203.145, Ubuntu, Nginx) pulls `main`
from GitHub every minute, so anything pushed to `main` is live about a minute later.
Push straight to `main`; there is no review step.

## Layout

- `index.html` — the homepage. To add a game, add one entry to `SECTIONS` in its script
  (id, `added: 'YYYY-MM-DD HH:MM'` (UK time it went live), title, emoji, blurb, and `scores` if it has a
  high-score table; `scores.also` lists extra boards for the Latest high scores table, and `fmt(score, board)` gets the board). The game with the latest `added` is shown at the top as the New arrival (and keeps its
  place in its section). Cards are compact on tablets (about 4 across) and phones (2–3 across, no blurb). Sections: Strategy, RTS, God games,
  Trading, Sports management, RPG, Survival, Puzzle & time management, Arcade. Empty sections are hidden.
  A section can have subsections: `subs: [...]` on the section and `sub: '...'` on a game (no `sub` = the first one).
  Arcade has 'Arcade action' (default) and 'Arcade classics' (Gecko Gobble, Snake).
  Games you can play with other people get a badge on their card picture from `MULTI` (next to `DEVICES`):
  `id: ['🤝 Co-op 1–4 · Online', 'longer description']`. Add one for any new co-op, versus or online game.
  Each section has its own look (colours, heading font, background), set in `THEMES` just below
  `SECTIONS`; a new section needs a `THEMES` entry and a `.t-<name>` style.
- `<game>/index.html` — one folder per game, each a single self-contained HTML file.
  Served at `https://kevarcade.uk/<game>/`. Use relative or https links only, never `http://`,
  or browsers will block them on the HTTPS site.
- `thumbs/<game>.jpg` — the homepage picture for each game, 640×400 JPEG.
- `shared/scoreboard.js` — the shared online high-score table (see below).
- `shared/three.module.min.js` — three.js r170 (MIT), for 3D games: `import * as THREE from '/shared/three.module.min.js'` in a `<script type="module">`.
- `shared/feedback.js` — player reviews (1–5 stars + comment, one per player per game) on every homepage card,
  and the Requests board under the games. Works for any game in `SECTIONS` automatically.
- `brand/` — the Kevarcade logo look: `share.jpg` (1200×630 link-preview card used by the og/twitter tags in
  `index.html`), app icons, and their HTML sources in `brand/source/` (rendered with headless Chrome; fonts Bungee,
  Press Start 2P, Fredoka). `site.webmanifest` and `favicon.ico` are at the top level.
- `shared/guide.js` — Joy the Joystick, the homepage game picker (asks mood, time, depth, solo/mates). Each game's
  tags are in `TAGS` at the top (mood, len, depth, friends); add a line there when you add a game, or it guesses
  from the game's section.
- The logo joystick on the homepage is a toy: drag it side to side (or press ← → in turn when it has focus) and a meter
  shows RPM (full left-right waggles a minute, from turns of 14°+ in the last 1.6 s; peak counts after 2 full waggles,
  capped at 1,200). The best goes on high-score game `joystick`, board `rpm` (not a game in `SECTIONS`, so it's left out
  of Latest high scores), sent when it beats `kg-waggle-best` and is 100+; the line under the logo shows the High waggler.
- `shared/sfx.js` — `KGSfx`: arcade sounds made with Web Audio (no files, original tunes). The homepage plays a random
  start-up jingle on the first tap/click/key (browsers block sound before that), blips on card hover, revs and clicks
  for the joystick, and a fanfare for a new best. The 🔊/🔇 button top right mutes it (`kg-sound` = `off`).
- `shared/pressstart.js` — the homepage PRESS START button: each press makes a noise and does a random gag (coin drop,
  quake, tape loading, dizzy joystick, fake GAME OVER, invaders to zap, confetti, card hop; data in `GAGS`) with a joke
  toast that offers the Game-o-matic (a slot machine that picks a random game; also every 3rd press). Labels get
  cheekier with the press count (`kg-presses`).
- Homepage search (`shared/search.js`, `#gameSearch`, `/` focuses it): matches title, blurb and section, and the classic
  each game is in the style of WITHOUT showing that name. The classics' names live only in
  `_server/search_aliases.json` (not served); `python3 _server/build_search.py` turns them into scrambled codes in
  `shared/search-index.js`. When you add a game, add its line to the JSON and re-run the script.
- Homepage condensed bar (`#mbar`): once the big header scrolls away, a slim fixed bar shows the logo (click = back to
  top), the search box (the real `.srch` element is moved into the bar, or into a 🔍 drop-down row on phones, and back)
  and Joy / Request / My pass / sound buttons, which just click the header's own buttons.
- Searching for a game that isn't there offers "💡 Ask Kev for “…”", which opens the Requests pop-up with the search
  already filled in (`KGFeedback.openRequests({ text })`).
- Devices: `DEVICES` in `index.html` (next to `THEMES`) says per game [phone, tablet, computer]: 2 = best on, 1 = works,
  0 = not really; `PADS` lists games that take a gamepad. Cards (and the New arrival and Picked for you) show 📱 📲 💻
  (gold = best, faded/struck = no) and "Best on …". The "Playing on" filter under the search guesses the device
  (phone/tablet/computer; iPads count as tablets) and hides games marked 0 for it; players can change it or show all
  (kept in `kg-device`). When you add a game, add its line to `DEVICES` (and `PADS` if it reads gamepads).
- Homepage header buttons open Joy and the Requests board (a pop-up). Next to the New arrival is the
  Latest high scores table, from `GET /api/scores/latest` (newest personal bests, daily boards left out).
- `shared/tracker.js` — anonymous play-time counter on every game page (random browser ID, no names). It is loaded
  automatically by `shared/scoreboard.js`; a game page without the scoreboard needs
  `<script src="/shared/tracker.js" defer></script>` in its `<head>` (a new game must have one or the other).
  It posts active seconds to `/api/play` every 30 s; players can switch it off in the homepage footer (`kg-notrack`).
  It also puts the standard way home on every game: a small 🕹️ tab on the left edge ("← Back to the arcade";
  hover/click on computers, tap twice on touch screens; drag it anywhere and it tucks into the nearer left or right
  edge, remembered per game as `kg-back-pos-<game>` = `{s: 'l'|'r', y: %}`). It lives in a shadow root so game CSS can't touch it. Games don't need their own back link.
- Homepage "Picked for you" row and Joy's "More like what I play" use `/api/me` (that browser's time per game and
  scores) and the moods in `shared/guide.js` `TAGS` (`forYou()`). Picks grow with total play time (none under 5 min,
  1 under 30 min, 2 under 1.5 h, 3 under 4 h, never more than 4), weak matches are dropped, and the headline says what
  they love: one game if it has 60%+ of their time, else a homepage section if it has half their time across 2+ games,
  else a mood, else "a bit of everything".
- Online now: the homepage pings `POST /api/here` (memory only) and game pages are counted from their play pings;
  `GET /api/online?uid=` (public, cached 5 s) gives counts per game, names players chose for a score, review or request
  (never anyone else's), homepage browsers, new players today and recent activity (scores, reviews, requests). The
  homepage shows a "N online now" pill (opens a panel with Join in buttons), "N playing" badges on cards and a 📣 activity
  line; `shared/tracker.js` shows a short "X is playing this right now" note inside games. Opted-out players are not counted.
- `admin/` — Kevin enters his admin key here once; then Delete buttons show on reviews and requests, and the
  admin page shows Insights from `/api/stats` (players, plays, time, returning players per game, by section and by
  Joy mood, daily players, top requests, and a plain-English 'what to make next' summary). Opening the admin page
  marks that browser as Kev's (`POST /api/admin/me`), so the stats can show everyone else, just Kev, or everyone
  (`/api/stats?who=others|me|all`). It also shows who is playing now, a players list (names are whatever players typed
  for a score, review or request), hours of the day, phone/tablet/computer (the tracker sends `dev`), new vs returning
  players and the latest reviews.
- Cloud saves and the Kevarcade pass: `shared/cloudsave.js` (loaded by `shared/tracker.js` on every game) copies each game's
  browser save keys to `/api/saves/<game>` under the player's `kg-uid` whenever they change (gzipped over 2 KB), and on
  load offers "Cloud save found" / "Which save do you want?" when the cloud has a newer save (it reloads the game after
  writing it). Which keys belong to a game: `PREFIX` at the top of `cloudsave.js` plus any key the game page writes
  (learned in `kg-cs-learn`); `kg-*` keys are never copied. A NEW GAME should use a save key starting with its folder name,
  or get a line in `PREFIX`. `shared/scoreboard.js` snapshots saves before the game runs (`KG_LS_START`) so a game
  re-saving on load doesn't count as new progress. The homepage 🎟️ My pass button (`shared/pass.js`) shows the pass code
  (`KEV-XXXX-XXXX`, from `POST /api/pass`), explains how to move saves to another device, lists cloud saves, and
  takes a code from another device (`POST /api/pass/claim`: this browser's saves/scores/plays merge into the pass
  owner's, then it uses that `kg-uid`).
- `_server/` — the score service. Not served to the public.

## Games

| Folder | Game | Made in the style of | High scores |
|---|---|---|---|
| `dopewars` | Drug Wars | Drug Wars (1984) | Own table: boards `all` and `daily-YYYY-MM-DD` |
| `portallords` | Portal Lords | Lords of Chaos | `vp`: best victory points in one game |
| `earthshapers` | Earthshapers | Populous | none |
| `earthshapers2` | Earthshapers II: The Ascent | Populous II | none |
| `ashvale` | Crown of Ashvale | Majesty | `level`: furthest campaign level won × 100 + total campaign stars (up to 48 over 16 levels), shown as "Level 9 · 21★". Sent after each campaign win (asks for a name the first time) and re-sent quietly on load once a name is set. Hooks are `sendScore()`/`showScores()` in the game's `Game` class, guarded by `window.KGScores`; a High scores button shows on the title screen. Progress lives separately in the Claude artifact copy (Claude account storage, which can't reach this site) and here, so the title screen has a progress-code transfer (`progressCode()`/`readCode()`/`mergeProgress()`: an `ASHVALE-` code of deflated JSON with a checksum; merging keeps the best of both, then sends the score). Built from a separate source project (`/home/claude/game` in Claude sessions: data/engine/heroes/warden/render/ui.js + shell.html, `build.sh`); copy the build here and keep the `/shared/scoreboard.js` tag before `</head>`. Saves stay in the browser (`ashvale_*` keys) |
| `hollowgate` | Hollowgate | Exodus Borealis | `glory`: best colony, (100 × nights survived + demons slain) × map difficulty (×1 to ×2.5). Sent at each dawn (once a name is set) and at the end screen |
| `sproutfall` | Sproutfall | Lemmings | `levels`: highest level cleared |
| `caferush` | Café Rush | Diner Dash | Own table on board `day`: best single day's coins |
| `snake` | Snake | Snake | none |
| `archerclub` | Archer Club: Tower Defence | Tower defence mazing games | `wave`: highest wave cleared in Free build (not counted if the test panel was used) |
| `spellwrack` | Spellwrack | Chaos (1985) | `victory`: best win vs computer wizards (60/100/150 per wizard beaten by skill, +5 per round to spare) |
| `crumblekeep` | Crumble Keep | Crossbows and Catapults (1983 board game) | `stars`: total campaign stars, out of 24 (human campaign wins only) |
| `grandprix` | Paddock Boss '87 | 1980s ZX Spectrum Grand Prix management games | `season`: most points one team scores in a season (sent when a season ends) |
| `godspan` | Godspan | Mega-lo-Mania (1991) | `conquest`: islands conquered in one campaign (out of 28; the Summit counts as one) × difficulty (Gentle ×1, Fair ×2, Fierce ×3). Sent after each island won |
| `athleticsclub` | Athletics Club | Football Manager (club management sims) | `rating`: best club rating. Best division reached (Premier 7,000, Div 1 4,500, Div 2 2,500, Div 3 1,000, Div 4 0) + a league title is worth 600 in Division 4 up to 3,000 in the Premier (600 per level) + 40 per Championship gold + 500 per world record. Sent at the start of each week when it rises; not sent from a save that used the dev panel (`?dev`). Built from a separate source project (the hooks live in its `scores.js`); saves stay in the browser, with backup download/load in Settings |
| `rugbyclub` | Rugby Club | Rugby union management games | `season`: best finished league season, tier × 1000 + league points (a higher tier always beats a lower one). Sent when a league season finishes, and re-checked on load |
| `wordwood` | Wordwood | Baba Is You (2019) | `lamps`: lamps lit, i.e. puzzles solved, out of 42 (37 on the map + 5 optional Thicket levels). Sent after each solved puzzle (asks for a name the first time) and re-sent quietly on load once a name is set. The hook is `sendScore()` in the game script, guarded by `window.KGScores`; saves stay in the browser (`wordwood-save-v1`) |
| `gravewake` | Gravewake | Space Hulk (1993 video game) | `renown`: campaign renown. Each mission scores 100 the first time it is cleared, plus 25 the first time everyone comes home, × difficulty (Recruit ×1, Veteran ×1.5, Iron ×2.5). Sent after each campaign win that earns renown |
| `coldfall` | Coldfall | Midwinter (1989) | `resistance`: best campaign, won or lost. 100 per recruit (not counting the starting captain) + 50 per sabotage + 200 per enemy commander killed + 75 per prisoner freed + 5 per enemy soldier + 100 per full day held, + max(1,000, 5,000 − 25 × game hours taken) for a win. Sent at each dawn (once a name is set) and once at the end screen. The optional Claude voices and account saves only work as an artifact, so here it plays with offline voices and saves in the browser |
| `fruitmerge` | Fruit Merge | Suika Game (2021) | `score`: best score in one game. A merge scores the new fruit's points × the combo count (×3 with a golden fruit); two watermelons merging score 150 × combo. Sent once at game over (asks for a name the first time). Saves, best score and unlocked fruit stay in the browser (`fruitmerge.*` keys) |
| `flickstar` | Flickstar | Zool (1992) | `score`: best score in one run (gems, enemies, stage bonuses, 5,000 per guardian, 5,000 per life left if the game is beaten). Sent at game over, when the player ends the game from pause, or when all 12 stages are cleared. Not sent with `?dev` or `?stage=N` (test start). Saves only best score, sound settings and furthest world (`flickstar-v1`) |
| `bullsbears` | Bulls, Bears & Bad Ideas | Wall Street Raider (1986) and other stock market sims | `networth`: best final net worth after 60 trading days, any era (1929, 1987 or 2000). Sent once at the end screen when net worth is above $0 (asks for a name the first time), with the era and rank in meta. The hook is `sendScore()` in the game script, guarded by `window.KGScores`. Only the best local results per era are kept in the browser (`bbbi-scores`) |
| `rimefall` | Rimefall | Dune II (1992) and Command & Conquer: Red Alert (1996) | `victory`: best single win. Skirmish: 1,000 per AI beaten × its difficulty (Easy ×1, Normal ×2, Hard ×3), ×1.5 when the AIs are allied against you; campaign: 1,000 × mission number (1–5); plus a speed bonus of max(0, 2,000 − 2 × seconds taken). Sent at the victory screen (asks for a name the first time). The hooks are `winScore()`/`showBoard()` and the end-screen submit in the game script, guarded by `window.KGScores`; the High scores buttons stay hidden without it. Campaign progress (`rimefall.prog`) and the 3 save slots (`rimefall.save.N`) stay in the browser |
| `clonebreak` | Clonebreak | Cloning Clyde (2006) | `stars`: total campaign stars, out of 60. Each of the 20 rooms gives up to 3: escape, every clone saved, beat par time (stars are kept across replays). Sent after a room is won when the total rises (asks for a name the first time), and re-sent quietly on load once a name is set. The hook is `sendScore()` in the game script, guarded by `window.KGScores`; saves stay in the browser (`clonebreak-save-v1`). Rooms are ASCII maps in `CB.LEVELS` at the top of the script (legend in the comment above them) |
| `tennisclub` | Tennis Club Manager | Tennis career and club-management games | `rating`: best rating reached (Elo from matches, tournaments and online play; starts at 1,000). Sent whenever it beats the player's best (asks for a name the first time). Saves stay in the browser (`tennisclub-save-v1`). Online 1 v 1 uses the live relay (below) |
| `tattoriches` | Tat to Riches | British wheeler-dealer TV comedies and trading games | `networth`: best final net worth after 30 days (cash + stock at 80% of true value + van + shop). Sent once at the end screen (asks for a name the first time). Saves stay in the browser (`tattoriches-save-v1`) |
| `parcelrush` | Parcel Rush | Transport/courier tycoon games (e.g. Transport Tycoon, 1994) | `networth`: best net worth at the end of day 60 (cash − loan + vehicle resale + depots/office). Sent once at the end screen when above £0 (asks for a name the first time), with rank, fleet size and deliveries in meta; not sent if the player goes bust. The hooks are `sendScore()`/`showScores()` in the game script, guarded by `window.KGScores`. Saves stay in the browser (`parcelrush-save-v1`, autosaved each game night) |
| `fragrantharbour` | Fragrant Harbour | Taipan! (1979/1982) | `score`: the classic score, net worth (cash + bank − debt) ÷ 100 ÷ months traded. Sent once when a game ends (retired, sunk, broke or quit), only if above 0 (asks for a name the first time). The hooks are `sendScore()`/`showScores()` in the game script, guarded by `window.KGScores`. Saves stay in the browser (`fragrantharbour.save.v1`, saved in port and at each departure, so a reload replays the same voyage) |
| `emberwood` | Emberwood Nights | 99 Nights in the Forest (Roblox) | `survival`: best run, 100 per night survived + 250 per lost camper rescued (out of 4). Sent at each dawn (once a name is set) and at the end screen (asks for a name the first time), with nights, campers, player count and night goal in meta. Not sent once the `window.EW` dev hook has stepped the game. Hooks are `sendScore()`/`showScores()` in the game script, guarded by `window.KGScores`. Local co-op only for now (split-screen: WASD, arrows, gamepads, one touch player); the sim is input-driven (`step(dt, inputs)`) so it can move to a server later. Two views chosen on the title screen and in pause (remembered as `emberwood-view`): 2D canvas (`render()`) or 3D (`render3D()`, Three.js r128 from cdnjs, falls back to 2D if it can't load); both only read the sim. 3D camera per player (`p.cv`, `camState()`): Follow (top, turnable), Third person (default on touch; swings behind you when running), Free (pan the map); mouse right-drag/middle-drag/wheel, keys V/Z/X and =/[/], pad right stick + L3, touch swipe/pinch/Cam button; movement is turned to match the camera (`camRelative()`); last desktop camera remembered as `emberwood-cam`. Mouse (WASD player only): faces the cursor (`mouseAim()`, `screenToWorld()` for both views), left-click attacks, guns fire where you point past melee reach (`fireGun(p,free)`, light aim assist), dashed aim line `drawAim()`; any player's item bar, sack, workbench and perk cards are clickable (`uiClick()`/`uiHover()`, double-click uses an item). Combat: 3-hit combo with a heavy finisher, slashes in `G.slashes`, hit-stop `G.hitstop`, enemy wind-ups (`e.wind`), perfect dodge slow-mo `G.slowmo`, falling bodies in `G.corpses`. The sack (inventory) is `p.sack`, an array of item ids; the item bar and bag panel are `drawHotbar()`/`drawBag()`, actions `useItem()`/`dropFrom()`/`vacuum()`. Nothing is saved in the browser |
| `crunchkings` | Crunch Kings | Roblox car-crushing / demolition derby games | `round` (shown on the homepage): best single-round score, damage dealt + 100 per KO + 5 per prop smashed + 2 per second on a hill + 300/150/75 for 1st/2nd/3rd. Sent at the end of a round when it beats the player's best (and once on the first round). `wins`: total rounds won, all time, sent after each win, shown from the in-game league's "Online: most wins" button. Both need the driver name the menu asks for (a blank name becomes "Driver NN"). Saves stay in the browser: `crunchkings-save-v1` (cash, part levels, cars owned, paint, best round, graphics setting) and `crunchkings-bots-v1` (the bot league: 30 named bots, each with its own car, cash, wins and KOs; after every round they bank their winnings and buy random upgrades, and bots not in the round play a simulated one, so the league spreads out). Each round picks bots near the players' power, sometimes a tougher one. Upgrades only in the 30-second garage break. 17 arenas are data in `MAPS` (floor pieces `circle`/`box`/`ramp` with optional base height `b`, `walls`, `pillars`, boost `pads`, spinning `sweep` bars, `safe`/`way` points for bot routing on maps with gaps). Tablet: thumb stick + buttons, graphics step down by themselves if it runs slowly; gamepad drives and works the menus (D-pad + A, B to close). 3D via `shared/three.module.min.js`. Online for up to 4 uses the arena rooms (below); in a room the host's bot league is used. `window.CK` is a test hook (`CK.botMe = true` lets the bot brain drive your car; `CK.noRender` skips drawing) |
| `geckogobble` | Gecko Gobble | Pac-Man (1980) | `score`: best score in one game. 10 per glow-bug, 50 per sun beetle, 200/400/800/1,600 for each predator caught during one blaze, and a golden moth worth 100 up to 5,000 by level; extra life at 10,000. Sent once at game over (asks for a name the first time). Not sent with `?dev` or once the `window.GG` test hook is used (`GG.auto()` turns on the autopilot, `GG.level(n)` jumps to a level). Only the best score and sound setting stay in the browser (`geckogobble-best`, `geckogobble-sound`). The three mazes are ASCII maps in `MAZES` at the top of the script (legend in the comment above them); keep them symmetric with no dead ends |
| `warcrafting` | Warcrafting | Warcraft II (1995) and Warcraft III (2002) | `victory`: best single win. 1,000 per computer enemy beaten × its difficulty (Easy ×1, Normal ×2, Hard ×3), 3,000 per human enemy, plus max(0, 3,000 − 2 × game seconds); × 0.8 on High resources, × 1.2 on Low. Sent once at the victory screen, only if your own side is still standing. Not sent once the `window.WC` test hook is read (`WC.S` is the state, `WC.step(n)` runs n ticks). Edit `warcrafting/index.html` directly (one file; sections are marked with `// ====` banners: data, map, sim, units, AI, sprites, render, UI, net, main). The simulation is deterministic (no `Math.random`/trig/clock inside it, seeded RNG) because online play is lockstep: every browser runs the same game and players only send commands, one message per 100 ms turn, through the arena rooms; every 10 turns a state hash is compared. On Start the host moves everyone to a fresh private room (so quick-match can't wander into a game); a player who drops is taken over by the computer. Saves only settings in the browser (`wc.*` keys) |
| `horsearcher` | Horse Archer | Mount & Blade's horse archery | Six rides (`meadow`, `lists`, `pass`, `caravan`, `wolves`, `warlord`), each with three boards: `daily-<ride>-YYYYMMDD` and `<ride>-YYYY-wNN` (UK date and ISO week the run started) and `<ride>-all`. The homepage card shows the `meadow-all` No. 1; every ride's `-all` board feeds the homepage Latest high scores table (via `scores.also`). Score = shooting points (kill value × 2 for a headshot, + 75 long shot, × combo up to ×5) + a ride bonus: Meadow 1 per metre; Raven's Pass 2 per metre; Tournament ring points + up to 1,500 for accuracy; Caravan 2,000 + up to 3,000 for wagon health if delivered (2½ min), else 10 per second; Wolf Night 15 per second; Warlord 5,000 + speed bonus max(0, (240 − s) × 25) + 20 per horse health if slain, else up to 2,000 for wounds. Sent once at the end screen to all three boards (asks for a name the first time), with distance, accuracy, headshots and time in meta. Each day's courses are built from a seed of the date and ride, so everyone rides the same course that day. `window.HA` is a test hook (`HA.start(i)`, `HA.step(n)`, `HA.bot`, `HA.god`); a run that used it is not sent. Only personal bests and the sound setting stay in the browser (`horsearcher-v1`) |
| `deepkeep` | Deepkeep | Dungeon Master (1987) | `glory`: 10 per rat swarm, 5 per slimeling, 25 per mire slime, 40 per bone guard, 300 per new floor reached, 500 once floor 2's stair gate is open. Sent when the party wipes, when floor 2's way down opens, and when the menu opens (asks for a name the first time); not sent once the `window.DK` test hook is used. A port of the Roblox Deepkeep build (steps 1-3: grid engine, Hall of Heroes, monsters and combat). Floors are ASCII maps in `FLOORS` at the top of the script (legend in the comment above them); champions, weapons and monsters are data just below; the odds maths is `odds()`/`monsterHit()`. Saves stay in the browser (`deepkeep-save-v1`) |
| `basketballclub` | Basketball Club | Basketball management games | `season`: best finished season, division tier (1 lowest to 5) × 1000 + 40 × (13 − finishing place) + 300 for a title. Sent when the player starts the next season. The page is BUILT, don't hand-edit it: it is the Roblox game "Basketball Club" (its real Lua scripts) running in the browser through wasmoon (Lua in WebAssembly, embedded) and a small Roblox look-alike runtime (`rbxweb.lua`, embedded) that feeds GUI changes to an HTML renderer and Parts to a three.js renderer. Sources and `build_web.py` live outside this repo; the build applies web patches (no Online tab, no sound button, the score hook `WEB_SCORE`). `window.BBC` is a test hook (`BBC.nodes`, `BBC.errors()`). Saves stay in the browser (`basketballclub-save-v1`, the game's DataStores as JSON) |
| `shellstorm` | Shellstorm | Death Tank (Sega Saturn hidden game) and other real-time artillery games | `match`: best single match. Damage dealt × victim factor + 200 × factor per kill + 150 × (sum of opponents' factors) per round won + 500 × (sum of opponents' factors) for winning the match. Factor: easy bot 0.5, normal 1, hard 1.5, human 1.5 online / 1 on a shared screen. Sent once at the end screen for the first human seat (local) or for yourself (online); asks for a name if the seat still says "Player N". Not sent once the `window.SS` test hook is read (`SS.step(n)`, `SS.S`). One file: weapons are data in `WEAP` (shop = those with a price), arenas are random heightmaps `G[x]` from a seed with 6 looks in `THEMES`; ground changes are crater ops `[seq, 0 dig/1 add, x, y, r]`. Up to 4 seats on one screen (WASD+Space/mouse/touch, Arrows+Enter, gamepads 1-4, bots easy/normal/hard). Online for up to 4 uses the arena rooms: the host runs the battle and sends keyed `s` snapshots (~20/s, with the last 30 crater ops and effects), `m` match info (~4/s, includes the round seed, tank pads, shop state and results) and `g` full ground (1/s); players send keyed `in` (move, aim, charge, fire counter, weapon) and `shop` (cumulative buy list + ready). A player who leaves becomes a bot; newcomers take over a bot at the next round. Saves only seat setup and sound (`shellstorm-v1`, `shellstorm-sound`) |
| `burstbuddies` | Burst Buddies | Puzzle Bobble (1994) and other match-3 shooters, made co-op | `endless`: best Endless score (blocks burst 10 each, falling blocks 20 each, bombs 15, locks 150 or 300 for a team unlock, all × the team chain multiplier up to ×5; 500 per clean sweep), × pace (Relaxed ×0.6, Normal ×1, Frantic ×1.5). Sent once at the end screen (asks for a name the first time), with players, pace and rows in meta; in a team game every human browser sends the team score. `stars`: total stage stars out of 90 (3 per stage: clear it, beat 1.8 × par time, beat par time), sent when the total rises. Not sent with `?dev` or once the `window.BB` test hook is read (`BB.S`, `BB.step(n)`, `BB.startLocal(mode, stage)`, `BB.seats`). One file. The 30 stages are generated from a seed per stage in `genStage(n)` (mirrored shapes from `PROFILES`, colour patterns, then stones from stage 3, twin locks 5, bombs 8, frozen 11, prisms 14; first-time tips in `TIPS`). Shots, the aim guide and the bots share `shotStep()` so the guide is exact. Up to 4 seats on one screen (WASD + mouse, Arrows, touch, gamepads 1-4, bot buddies); the ceiling moves faster with more players (`NPF`). Online for up to 4 uses the arena rooms: the host runs the game and sends keyed `s` snapshots (~15/s: grid as a string, shots, buddies, effects from the last 1.5 s) and `m` info (~2/s, or the lobby settings); players send keyed `in` (x, angle, fire and swap counters) and move their own buddy locally. A player who leaves becomes a bot; if the host leaves, everyone goes back to the lobby. Saves stars, best score, pace, seat setup and sound in the browser (`burstbuddies-v1`) |
| `ringwarden` | Ringwarden | Loop Hero (2021) | `renown`: best single expedition. Per kill: monster xp × 4 × chapter × (1 + 0.1 × (loop − 1)); 40 × chapter per loop finished; 1,500 × chapter for the boss. Sent once when the expedition ends (headed home, retreated, fell or beat the boss), with outcome, chapter, loops, hero and level in meta. Not sent once the `window.RW` test hook is read (`RW.step(n)`, `RW.R` the expedition, `RW.M` the camp, `RW.bot = true` + `RW.noRender = true` autoplays for balancing; results in `RW.last`). One file: cards in `CARDS` (place: road/side/land/any, boss points, `spawn`), monsters `MOBS`, bosses `BOSSES`, chapters `CHAPTERS` (+ `CH_MULT` for monsters only), heroes `CLASSES`, level-up traits `PERKS`, camp `BUILDINGS`. The ring road is made by bumping a rectangle (`genPath`); combos: 3×3 Rock/Mountain → Summit (harpies), Meadow next to any tile blooms, Gloom Manor burns Hamlets into ruins (ghouls), Beacon doubles lairs within 2. Balance (bot, never retreating): fresh Warden beats chapter I about 30–50%, with a few camp upgrades ~100%. Saves stay in the browser: `ringwarden-meta-v1` (camp, resources, unlocks), `ringwarden-run-v1` (the expedition in progress, saved each dawn/lap; Continue on the camp screen), `ringwarden-sound` |
| `knucklealley` | Knuckle Alley | Double Dragon (1987) and other belt-scrolling beat 'em ups | `score`: best score in one run. 10 + 2 × combo count per hit, combo bonus (hits² × 4 at 5+), enemy KO value (grub 150, blade 200, lash 220, boxer 300, brute 400, boss 5,000, Marrow 10,000), items (cash 500, diamond 2,000), car wreck 2,500, parry 200, Double Down 1,000, stage clear time bonus max(0, (300 − s) × 15) + health bonus up to 3,000; all × difficulty (Easy ×0.7, Normal ×1, Hard ×1.5). Sent for the best player at game over, on quitting and at the ending (asks for a name the first time); a continue starts the score again. Not sent with `?dev` or once the `window.KA` test hook is read (`KA.start(np, heroes, stage)`, `KA.step(n)`, `KA.god()`, `KA.G.bot = true` autoplays, `KA.sheet([...moves])` draws a pose sheet, `KA.spawn`/`KA.move` stage scenes). One file, sections marked `// ====`: core (input, Web Audio sfx, original music sequencer `MUSIC.SONGS`), anim (poses are 15 numbers in facing space with 2-bone IK for arms and legs, `PO` poses, `MV` moves: keyframes, hit windows `hits`, chains `ch`, movement `mv`), data (`HEROES` Rook/Juno, `ENEMIES`, `STAGES` with sections/waves/props/hazards, `PROPS`, `ITEMS`, `DIFF`), sim (`G`, fighters, `applyHit` with parry/block/armour/juggles, grabs and throws, enemy AI with attack tokens `tokMax()`, belts, crane crates, roof ledge ring-outs, club fire jets, stage flow `updateStage`), pose (`animate()` blends poses each frame, smear trails, ponytail lag), render 2D (`render2D`, canvas, hand-drawn), render 3D (`make3D`, three.js from `/shared/three.module.min.js`, loaded only when 3D is picked; same joints drive capsule rigs; cameras Arcade/Close/Action in `updateCam`), ui (HUD, menus, char select, `submitScore`). maker (fighter maker: `MK`, builds in `BUILDS`, saved as `SET.custom` = `{id, name, sup, body: {h, fat, mus}, look}`; `customLook()`/`customHero()`/`getHero()` in sim turn them into heroes; `look.fat` draws a jiggling belly (`f.jg`) in both views, widens the hurtbox and cuts knockback; 3D preview is `R3.makePreview(canvas)`). Supers: `cyclone`, `wheel`, `flop` (Belly Flop, lands with a big `meteorBlast`). Enemy `tubby` (belly bump `ebelly`, jump flop `eflop`). 1–2 players on one screen; P2 can drop in from the pause menu or by pressing Start on a second pad. Input: keyboard sets `KEYSETS` and pad buttons `PADMAP` are remappable on the Controls screen (saved as `SET.keys`/`SET.pad`); `G.padFor` remembers which pad belongs to which player; each player's last-used device is `p.dev`, which picks the on-screen button labels (`btnLabel()`): a key strip at the top (`drawKeyStrip`, H toggles, `SET.hints`) and context callouts over heads (`contextTips`). Touch stick + buttons. Saves settings, controls, custom fighters and best score in the browser (`knucklealley-v1`, so they follow the Kevarcade pass) |
| `squirmish` | Squirmish | Worms (1995) and Worms Armageddon (1999) | `match`: best single match for the first human team (local) or yourself (online): damage to enemies + 100 per grub finished off + 1,000 for winning, × the average opponent factor (easy bot 0.5, normal 1, hard 1.5, local human 1, online human 1.5). Sent once at the end screen (asks for a name the first time). Not sent once the `window.SQ` test hook is read (`SQ.S`, `SQ.step(n)`, `SQ.playLocal()`, `SQ.botPlan`). One file, sections marked with `// ====` banners. Turn-based: 2–4 teams of 2–6 grubs; humans share one screen (whoever's go it is uses keys, mouse, touch or any gamepad). Ground is a 1-pixel mask `MASK` plus a painted canvas `TC`, generated from a seed (`genTerrain`, styles island/arch/caves, 5 looks in `THEMES`); every change is an op `[seq, 0 hole/1 girder, x, y, r|angle]` in `OPS` so clients can replay it. Weapons are data in `WEAP` (`ready` = first round it can be used) with projectile stats in `PK`; crate loot in `CRATE_LOOT`. A turn is `turn` → `retreat` (3 s after attacking) → `settle` (waits for everything to stop; 10 s safety net) → `nextTurn()`. After round 8 the sea rises each turn. Bots (`botPlan`/`botInput`) simulate hundreds of shots with the real physics (`simShot`) and act them out with the same inputs a player uses. Online for up to 4 uses the arena rooms: the host runs the match and sends keyed `s` snapshots (~20/s, with the last 30 ground ops and recent effects), `m` match info (~2/s) and `g` all ground ops (~1/s); the player whose go it is sends keyed `in` (held keys + press counters, weapon, fuse, target). Players who leave become bots; people who join mid-match watch until the next one. Saves only setup and sound in the browser (`squirmish-v1`, `squirmish-sound`) |

Each game has its own name. Don't name games, characters or art after the original games.

## Updating a game

Edit the file in this repository, not a Claude artifact copy. The copies here differ from the artifacts:
they have high-score hooks added. If you copy a newer artifact version over a game here,
put the high-score hooks back (search the old file for `KGScores` or `SH.`).

Before pushing: check the game's JavaScript parses (`node --check` on the extracted script), and
load the page in a headless browser if you can. Don't break saved progress without saying so.

## High scores

Score service: `_server/scores_api.py` (Python standard library, SQLite at `~/game-data/scores.db`
on the server), run by systemd as `games-scores`, behind Nginx at `/api/scores/<game>/<board>`.
It restarts itself when the file changes. Each player keeps their best score per board.

In a game page:

```html
<script src="/shared/scoreboard.js"></script>
```

```js
KGScores.submit('mygame', 'board', score, { any: 'extra info' }, optionalName); // keeps each player's best
KGScores.show('mygame', 'board', { title, sub, label, fmt: s => ..., extra: r => ... });
```

The player's name is asked for once and remembered in the browser. Higher scores rank first.

### Live relay (online play)

`scores_api.py` also relays live 1 v 1 matches at `/api/scores/live/<command>` (same Nginx route, no database).
POST `hello` (lobby heartbeat), `invite`, `decline`, `accept`, `quick` (matchmaking queue), `send` (messages
to your room) and `leave`; GET `poll?uid=&room=&since=` long-polls for up to 1.5 s. Everything is in memory:
lobby entries expire after 12 s, rooms after 45 s without traffic. Each address may make 6000 live requests a
minute. Used by `tennisclub`; the command list is at the top of the file.

### Arena rooms (online play for up to 4)

`scores_api.py` also runs arena rooms at `/api/scores/arena/<command>` (POST only, memory only, no database).
`join` (`mode`: `quick` = fullest open public room of that game or a new one, `create` = private room with a
4-letter code, `code` = join by code), `sync` (send messages, get yours after `since`, waiting up to `wait` ms),
`leave`, `info` (players on now). The first member is host; if the host is quiet for 8 s the next member takes
over (`hostGen` goes up). A message sent with a key `k` replaces that sender's earlier one with the same key, so
state like snapshots never queues up. Each address may make 15,000 arena requests a minute. Used by
`crunchkings`: the host's browser runs the fight and sends snapshots ~20 times a second; every player drives
their own car locally and sends its state, and the host sends back damage, effects and cash. The command list
is at the top of the file. `warcrafting` uses the same rooms for lockstep (see its row above), and its own `goto`/`start` messages are keyed, because the relay only gives unkeyed messages to clients whose `since` is above 0.

## Reviews and requests

Same service (`_server/scores_api.py`): `/api/reviews`, `/api/reviews/<game>`, `/api/requests`,
`/api/requests/<id>/vote`. Deleting needs the header `X-Admin-Key`; the key lives in
`~/game-data/admin_key` on the server (created on first run). Never put the key in this repository.
