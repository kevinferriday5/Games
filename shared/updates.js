/* Kevarcade "Just updated" notes.
 *
 * ADD AN ENTRY HERE (at the top) WHENEVER YOU UPDATE OR FIX A GAME, in plain words for players:
 *   { game: '<folder>', when: 'YYYY-MM-DD HH:MM' (UK time it went live), kind: 'update' | 'fix',
 *     title: 'short headline', notes: ['what changed, one line each', ...] }
 * The homepage card then shows 🔄 UPDATED (or 🛠️ FIXED) for 7 days with the headline, and a "What's new" pop-up with
 * the last few entries. Players who played the game before the update see a "Updated since you last played" note
 * once, inside the game (shared/tracker.js). Not needed for a brand new game (it gets NEW instead).
 */
window.KG_UPDATES = [
  { game: 'parcelrush', when: '2026-12-09 16:10', kind: 'update', title: 'Advanced planner, busy hours and timed services',
    notes: ['New 🧠 Advanced planner (Company tab, after auto-dispatch): plans the whole auto fleet together, picks the right vehicle for each load and keeps a safety margin on deadlines',
      'It books services for quiet times at your depots and moves idle vehicles to where the work is. It costs £250 a day while switched on, so it pays off with a big fleet',
      'The week now has a rhythm: day 1 is a Monday, weekdays 8am–6pm are busy, nights and weekends are quiet',
      'A service now takes 2 hours at a depot or 3 hours elsewhere, so pick your moment'] },
  { game: 'parcelrush', when: '2026-12-09 15:05', kind: 'update', title: 'Motorbikes, auto-pause and auto-dispatch',
    notes: ['New 🏍️ Courier Motorbike: cheap, the fastest thing on the road, and made for ⏱️ urgent jobs',
      'More small urgent parcels between cities for motorbikes to grab',
      '⏸ Auto-pause (top right) stops the clock when a free vehicle can take a job',
      '🤖 Auto-dispatch in the Company tab: set each vehicle to Safe, Mid or Risky and it finds its own jobs',
      'Auto vehicles hunt for the loads they are built for first: urgent for motorbikes, cold chain with a fridge, high value with security, fragile with suspension'] },
  { game: 'spellwrack', when: '2026-12-09 13:10', kind: 'update', title: 'A whole new look: painted arenas, new art and sound',
    notes: ['Painted stone arenas in three styles, lit by the wizards and their spells',
      'The floor changes with the world: silver runes glow under Law, molten cracks open under Chaos',
      'Battles leave their mark: scorch marks, slime, craters and bloodstains stay on the floor',
      'Sharper, bigger creatures that breathe, hop, fly, lunge, flash when hit and shatter when they fall',
      'New spell effects: lightning, fire breath, curses, unmasking and summoning circles',
      'Clearer sounds for every spell, hit and turn, and a fresh spell picker with chance bars',
      'A computer battle plays behind the title menu'] },
  { game: 'crunchkings', when: '2026-12-09 12:45', kind: 'update', title: 'A controls guide, and nitro explained',
    notes: ['New ❓ Controls & guide with the buttons for keyboard, tablet and gamepad, plus what nitro, drift and the garage do',
      'It opens by itself the first time you play; press H or tap ❓ any time',
      'The tablet ⚡ button now says NITRO, and the nitro bar shows which button to hold and when it is READY',
      'Pop-up panels no longer get cut off on smaller screens'] },
  { game: 'crunchkings', when: '2026-12-09 01:08', kind: 'fix', title: 'Cars no longer drive through each other',
    notes: ['Fast head-on and glancing crashes now hit every time instead of passing through',
      'Wheels and big bumpers no longer sink into other cars',
      'Cars can no longer pop up onto containers or cake tiers when shoved into them',
      'Online, cars and crates you hit react straight away on your screen'] },
  { game: 'crunchkings', when: '2026-12-09 00:01', kind: 'update', title: 'Painted arenas, skid marks and paint jobs',
    notes: ['Every arena has painted floor art, and skid marks, scorch marks and paint splats build up as you play',
      'Skies, mountains, billboards, flags and floodlights around the arenas',
      '11 paint jobs to pick in the garage, on glossy paint that scratches when you are hit'] },
  { game: 'overforge', when: '2026-12-09 11:16', kind: 'fix', title: 'Factories you leave half-built now tell you',
    notes: ['A factory your builder walked away from shows “Unfinished” on the map and in its panel, with how to finish it',
      'Units queued in an unfinished factory start as soon as it is done',
      'Factories show “Low energy” or “Low metal” when a shortage is slowing them, with a tip to fix it',
      'Buildings can no longer be placed over metal spots',
      'Build hotkeys switch straight away when you change tab'] },
  { game: 'athleticsclub', when: '2026-12-09 01:10', kind: 'update', title: 'A living stadium with little 3D athletes',
    notes: ['Athletes are little 3D figures in their club kit, with running arms and legs and shadows',
      'Tiered stands with seats, aisles, a roof and a crowd that does the Mexican wave',
      'Mown grass, track markings, standing hurdles, high jump and vault stands, and a netted hammer cage',
      'The light turns golden through a meet and the floodlights come on',
      'A bigger track with a tidier field, and you can zoom and drag the stadium'] },
  { game: 'grandprix', when: '2026-12-09 00:59', kind: 'update', title: 'Engine sounds, easier pit stops and a bookie',
    notes: ['Every car has its own engine you hear rev through the gears and roar past, plus the crowd and the rain',
      'Pit stops: hold a wheel on the car or its button; much easier on phones and tablets',
      'Bet on drivers to win, make the podium or score points before each race'] },
  { game: 'dopewars', when: '2026-12-09 00:17', kind: 'update', title: 'Living painted scenes',
    notes: ['Every part of town is a painted scene that moves', 'The subway ride is now drawn live as you travel'] },
  { game: 'grandprix', when: '2026-12-09 00:08', kind: 'update', title: 'Detailed 3D cars and a living track',
    notes: ['Proper 3D cars in each team’s colours, with turning wheels', 'The track shows rubber lines, launch marks, lock-ups, spins and crashes',
      'Rain soaks in and a dry line appears as it clears'] },
  { game: 'crunchkings', when: '2026-12-09 00:00', kind: 'update', title: 'Painted arenas and paint jobs',
    notes: ['Every arena has its own painted floor, sky and scenery', 'Skid marks, scorch marks, paint splats and oil build up during a round',
      'Pick a paint job and stripe colour in the garage', 'Glossy paint that gets scratched where you’re hit'] },
  { game: 'basketballclub', when: '2026-12-08 23:56', kind: 'update', title: 'Better court, smoother players',
    notes: ['Painted hardwood court with your club on it, floor reflections, LED boards and a live centre screen',
      'Rounder, smoother players with proper shadows', 'Fixed: subs no longer sit on the court in the first game'] },
  { game: 'portallords', when: '2026-12-08 23:48', kind: 'update', title: 'New Skirmish mode',
    notes: ['Skirmish: 2 to 4 wizards all against all on one map', 'Each seat can be a person or the computer, taking turns on one screen', 'Balance changes'] },
  { game: 'emberwood', when: '2026-12-08 23:47', kind: 'update', title: 'Make your own camper',
    notes: ['Character maker: colours, hair, hat, height, build and a starting perk for each player',
      'Aim with the mouse and click the item bar, sack and workbench', 'Restart a run or go back to the menu from pause'] },
  { game: 'squirmish', when: '2026-12-08 23:36', kind: 'update', title: 'Team builder and 3D view',
    notes: ['Build your own teams: colours, hats and faces', '3D view, slow-mo on big hits and some crazy new weapons', 'Fixed: the screen shaking forever in 3D'] },
  { game: 'knucklealley', when: '2026-12-08 23:25', kind: 'update', title: 'Painted look and a fighter maker',
    notes: ['A hand-painted art style for streets and buildings, in 2D and 3D', 'Build your own fighter', 'Button prompts, remappable controls, and a second player can drop in'] },
  { game: 'ashvale', when: '2026-12-08 23:24', kind: 'update', title: 'Online high scores',
    notes: ['A high-score table for the furthest campaign level', 'Bring your progress over from the Claude page with a progress code'] },
  { game: 'fruitmerge', when: '2026-12-08 19:53', kind: 'update', title: 'Shaped fruit and bounce',
    notes: ['Fruit are real shapes now and bounce', 'Slower falls, and a monster watching you'] },
  { game: 'parcelrush', when: '2026-12-08 17:01', kind: 'update', title: 'Auto-pause and auto-dispatch',
    notes: ['The game pauses when something needs you', 'Auto-dispatch sends free vans out for you'] },
  { game: 'tennisclub', when: '2026-12-08 16:56', kind: 'update', title: 'Play the points yourself',
    notes: ['Move your player, click to aim and time your shots', 'A camera that follows the rally'] },
];

window.KGUpdates = (function () {
  const T = w => { const t = new Date(String(w).replace(' ', 'T')); return isNaN(t) ? 0 : +t; };
  const all = () => (window.KG_UPDATES || []).slice().sort((a, b) => T(b.when) - T(a.when));
  const forGame = id => all().filter(u => u.game === id);
  // the update to flag on the card: newest one in the last `days` days
  const recent = (id, days) => { const u = forGame(id)[0]; return u && Date.now() - T(u.when) < (days || 7) * 864e5 ? u : null; };
  return { all, forGame, recent, time: T };
})();
