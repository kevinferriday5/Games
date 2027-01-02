/* Kevarcade: Joy the Joystick, a little guide who asks a few questions and recommends a game.
 *
 *   KGGuide.init(SECTIONS, { newest })   call once on the homepage, after SECTIONS exists
 *   KGGuide.open()                       open the chat (also opened by the floating Joy button)
 *   KGGuide.loadMe()                     this browser's play history (from /api/me), then KGGuide.forYou(me)
 *   KGGuide.forYou(me, n)                personal picks: { recs: [{ g, because }], favourites, last } or null
 *
 * Each game can be tagged in TAGS below:
 *   mood:    what it feels like: puzzle, build, conquer, action, trade, sport (first one is the main one)
 *   len:     how long a sitting is: quick (minutes), medium (about an hour), long (settle in)
 *   depth:   1 easy to pick up, 2 a bit of both, 3 deep and meaty
 *   friends: 'online' or 'screen' (same screen) if it can be played with other people
 * A game with no entry gets sensible tags from its homepage section (see FROM_SECTION).
 */
(function () {
  const TAGS = {
    portallords:     { mood: ['conquer'], len: 'long', depth: 3 },
    spellwrack:      { mood: ['conquer', 'puzzle'], len: 'medium', depth: 2 },
    ashvale:         { mood: ['build', 'conquer'], len: 'long', depth: 3 },
    archerclub:      { mood: ['build', 'puzzle'], len: 'medium', depth: 2 },
    tailback:        { mood: ['build', 'puzzle', 'trade'], len: 'long', depth: 2 },
    bramblehold:     { mood: ['build', 'puzzle', 'action'], len: 'medium', depth: 2, friends: 'online' },
    sirenyard:       { mood: ['build', 'action'], len: 'medium', depth: 2, friends: 'online' },
    rampartriot:     { mood: ['build', 'action'], len: 'long', depth: 2 },
    loopwright:      { mood: ['build', 'trade'], len: 'long', depth: 2, friends: 'online' },
    hollowgate:      { mood: ['build', 'conquer'], len: 'long', depth: 3 },
    gravewake:       { mood: ['conquer', 'puzzle'], len: 'medium', depth: 3 },
    alieninvasion:   { mood: ['action', 'conquer'], len: 'quick', depth: 2 },
    coldfall:        { mood: ['conquer'], len: 'long', depth: 3 },
    rimefall:        { mood: ['conquer', 'build'], len: 'long', depth: 3 },
    warcrafting:     { mood: ['conquer', 'build'], len: 'long', depth: 3, friends: 'online' },
    neonmandate:     { mood: ['conquer', 'action'], len: 'long', depth: 3 },
    overforge:       { mood: ['conquer', 'build'], len: 'long', depth: 3 },
    geckogobble:     { mood: ['action'], len: 'quick', depth: 1 },
    glowstrike:      { mood: ['action'], len: 'quick', depth: 1 },
    stackstar:       { mood: ['action'], len: 'quick', depth: 1 },
    rumbledown: { mood: ['puzzle', 'action'], len: 'quick', depth: 1 },
    botchjob: { mood: ['puzzle'], len: 'quick', depth: 2 },
    katescoloursort: { mood: ['puzzle'], len: 'quick', depth: 2 },
    moggymerge: { mood: ['puzzle'], len: 'quick', depth: 2 },
    toastrack: { mood: ['puzzle'], len: 'quick', depth: 2 },
    nightbus: { mood: ['puzzle'], len: 'quick', depth: 2 },
    sockdrawer: { mood: ['puzzle'], len: 'quick', depth: 2 },
    littlelanterns: { mood: ['puzzle'], len: 'quick', depth: 2 },
    hookedonbooks:   { mood: ['action', 'build'], len: 'quick', depth: 1 },
    shushhour:       { mood: ['puzzle', 'build'], len: 'medium', depth: 2 },
    wriggleroom:     { mood: ['puzzle'], len: 'quick', depth: 1 },
    tidyup: { mood: ['puzzle'], len: 'quick', depth: 2 },
    glowpane:        { mood: ['puzzle', 'action'], len: 'quick', depth: 1 },
    wellyit:         { mood: ['action'], len: 'quick', depth: 1 },
    skylob:          { mood: ['action', 'sport', 'build'], len: 'quick', depth: 2 },
    tennischampion:  { mood: ['sport', 'action'], len: 'quick', depth: 2, friends: 'online' },
    elevenses:       { mood: ['sport', 'action'], len: 'quick', depth: 1, friends: 'online' },
    marbellous:      { mood: ['action'], len: 'quick', depth: 1, friends: 'online' },
    boingvoyage:     { mood: ['action', 'build'], len: 'quick', depth: 1 },
    schooloffish1:   { mood: ['puzzle', 'action'], len: 'quick', depth: 1 },
    deadcentre:      { mood: ['action', 'build'], len: 'quick', depth: 1 },
    deepdrop:        { mood: ['action', 'build'], len: 'quick', depth: 1 },
    deepdrop5: { mood: ['action', 'build'], len: 'quick', depth: 1 },
    bangersmash: { mood: ['build'], len: 'quick', depth: 1 },
    knockitoff: { mood: ['action'], len: 'quick', depth: 1 },
    nanschippy: { mood: ['trade', 'build'], len: 'quick', depth: 1 },
    deepdrop4:       { mood: ['action', 'build'], len: 'quick', depth: 2, friends: 'online' },
    deepdrop3:       { mood: ['action', 'build'], len: 'quick', depth: 1, friends: 'online' },
    deepdrop2:       { mood: ['action', 'build'], len: 'quick', depth: 1, friends: 'online' },
    puttabout:       { mood: ['puzzle', 'action'], len: 'quick', depth: 1, friends: 'screen' },
    deckdelve:       { mood: ['conquer', 'puzzle'], len: 'medium', depth: 2 },
    pulsegrid:       { mood: ['action'], len: 'quick', depth: 1 },
    shatterbelt:     { mood: ['action'], len: 'quick', depth: 1, friends: 'screen' },
    skyguard:        { mood: ['action'], len: 'quick', depth: 2 },
    rimrunner:       { mood: ['action'], len: 'quick', depth: 1 },
    drivingworld:    { mood: ['action'], len: 'quick', depth: 1 },
    shoveoff:        { mood: ['action'], len: 'quick', depth: 2, friends: 'online' },
    starbrawl:       { mood: ['action'], len: 'quick', depth: 2, friends: 'screen' },
    horsearcher:     { mood: ['action'], len: 'quick', depth: 2 },
    earthshapers:    { mood: ['build', 'conquer'], len: 'medium', depth: 2 },
    earthshapers2:   { mood: ['build', 'conquer'], len: 'long', depth: 3 },
    godspan:         { mood: ['conquer', 'build'], len: 'long', depth: 3 },
    kindlecinder:    { mood: ['build'], len: 'long', depth: 2 },
    fannoncodder:    { mood: ['action', 'conquer'], len: 'medium', depth: 2 },
    thingummy:       { mood: ['puzzle'], len: 'quick', depth: 1 },
    bullsbears:      { mood: ['trade'], len: 'medium', depth: 2 },
    tattoriches:     { mood: ['trade'], len: 'quick', depth: 1 },
    parcelrush:      { mood: ['trade', 'build'], len: 'medium', depth: 2 },
    fragrantharbour: { mood: ['trade', 'conquer'], len: 'medium', depth: 2 },
    grandprix:       { mood: ['sport', 'build'], len: 'medium', depth: 2 },
    athleticsclub:   { mood: ['sport', 'build'], len: 'long', depth: 3 },
    rugbyclub:       { mood: ['sport', 'build'], len: 'long', depth: 3 },
    mytennisclub:    { mood: ['sport', 'build'], len: 'long', depth: 3 },
    tennisclub:      { mood: ['sport', 'action'], len: 'medium', depth: 2, friends: 'online' },
    basketballclub:  { mood: ['sport', 'build'], len: 'long', depth: 3 },
    sproutfall:      { mood: ['puzzle'], len: 'medium', depth: 2 },
    wordwood:        { mood: ['puzzle'], len: 'medium', depth: 3 },
    fruitmerge:      { mood: ['puzzle', 'action'], len: 'quick', depth: 1 },
    clonebreak:      { mood: ['puzzle'], len: 'medium', depth: 2 },
    crunchkings:     { mood: ['action'], len: 'quick', depth: 1, friends: 'online' },
    shellstorm:      { mood: ['action'], len: 'quick', depth: 1, friends: 'online' },
    blastlings:      { mood: ['action'], len: 'quick', depth: 1, friends: 'online' },
    squirmish:       { mood: ['action', 'conquer'], len: 'quick', depth: 2, friends: 'online' },
    burstbuddies:    { mood: ['puzzle', 'action'], len: 'quick', depth: 1, friends: 'online' },
    deepkeep:        { mood: ['conquer', 'puzzle'], len: 'medium', depth: 2 },
    ringwarden:      { mood: ['build', 'conquer'], len: 'long', depth: 2 },
    caferush:        { mood: ['action', 'build'], len: 'quick', depth: 1 },
    redtaperush:     { mood: ['build', 'puzzle', 'trade'], len: 'medium', depth: 2 },
    crumblekeep:     { mood: ['action', 'conquer'], len: 'quick', depth: 1 },
    flickstar:       { mood: ['action'], len: 'medium', depth: 2 },
    emberwood:       { mood: ['action', 'build'], len: 'medium', depth: 2, friends: 'screen' },
    farhaven:        { mood: ['build', 'puzzle'], len: 'medium', depth: 2 },
    knucklealley:    { mood: ['action'], len: 'medium', depth: 2, friends: 'screen' },
    snake:           { mood: ['action'], len: 'quick', depth: 1 },
    d20:             { mood: ['conquer', 'puzzle'], len: 'long', depth: 3, friends: 'online' },
  };
  const FROM_SECTION = {
    'Strategy': { mood: ['conquer'], len: 'long', depth: 3 },
    'RTS': { mood: ['conquer', 'build'], len: 'long', depth: 3 },
    'God games': { mood: ['build', 'conquer'], len: 'long', depth: 3 },
    'Trading': { mood: ['trade'], len: 'medium', depth: 2 },
    'Sports management': { mood: ['sport', 'build'], len: 'long', depth: 2 },
    'RPG': { mood: ['conquer'], len: 'long', depth: 3 },
    'D20': { mood: ['conquer', 'puzzle'], len: 'long', depth: 3 },
    'Puzzle & time management': { mood: ['puzzle'], len: 'medium', depth: 2 },
    'Survival': { mood: ['action', 'build'], len: 'long', depth: 2 },
    'Arcade': { mood: ['action'], len: 'quick', depth: 1 },
  };

  const Q = [
    { key: 'mood', ask: 'What are you in the mood for?', opts: [
      ['puzzle', '🧠 Puzzle it out'], ['build', '🏗️ Build & manage'], ['conquer', '⚔️ Battle & conquer'],
      ['action', '⚡ Fast action'], ['trade', '💰 Wheel & deal'], ['sport', '🏆 Sport'], ['any', '🤷 Anything!']] },
    { key: 'len', ask: 'How long have you got?', opts: [['quick', '⏱️ A quick go'], ['medium', '☕ An hour or so'], ['long', '🌙 Settle in for ages']] },
    { key: 'depth', ask: 'Easy to pick up, or something to get your teeth into?', opts: [['1', '🎈 Easy to pick up'], ['2', '🧩 Bit of both'], ['3', '📚 Deep and meaty']] },
    { key: 'friends', ask: 'Playing on your own, or with mates?', opts: [['solo', '🙋 Just me'], ['friends', '👯 With mates']] },
  ];
  const LEN_I = { quick: 0, medium: 1, long: 2 };
  const MOOD_WORD = { puzzle: 'a proper puzzle', build: 'building and managing', conquer: 'a good battle', action: 'fast action', trade: 'wheeling and dealing', sport: 'sport' };
  const LEN_WORD = { quick: 'quick to play', medium: 'a nice hour or so', long: 'one to really sink into' };
  const DEPTH_WORD = { 1: 'easy to pick up', 2: 'easy to start with plenty to learn', 3: 'deep and meaty' };

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };

  let GAMES = [], NEWEST = null, RATINGS = {}, ME = null, answers = {}, picks = [], shown = 0;
  let root, log, opts, panel, launcher, bubble;

  // ------------------------------------------------------------ Joy's face (the logo joystick with eyes)
  const JOY_SVG = (size, cls) => `<svg class="${cls || ''}" width="${size}" height="${Math.round(size * 1.12)}" viewBox="0 0 118 132" aria-hidden="true">
    <defs><linearGradient id="jg-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b2a86"/><stop offset="1" stop-color="#2a1046"/></linearGradient>
    <radialGradient id="jg-ball" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ff9a8a"/><stop offset=".45" stop-color="#ff2d4a"/><stop offset="1" stop-color="#9a0a22"/></radialGradient>
    <linearGradient id="jg-r" x1="0" x2="1"><stop offset="0" stop-color="#9aa3b5"/><stop offset=".5" stop-color="#f1f4fa"/><stop offset="1" stop-color="#7c8496"/></linearGradient></defs>
    <path d="M10 92 Q12 80 26 80 H92 Q106 80 108 92 L112 112 Q112 120 102 120 H16 Q6 120 6 112 Z" fill="url(#jg-b)" stroke="#1a0830" stroke-width="3"/>
    <ellipse cx="59" cy="86" rx="16" ry="5" fill="#1a0830"/>
    <rect x="54" y="40" width="10" height="48" rx="5" fill="url(#jg-r)"/>
    <g class="joy-head"><circle cx="59" cy="34" r="28" fill="url(#jg-ball)" stroke="#5a0614" stroke-width="3"/>
    <ellipse cx="49" cy="22" rx="8" ry="5" fill="rgba(255,255,255,.55)" transform="rotate(-25 49 22)"/>
    <g class="joy-eyes"><ellipse cx="49" cy="34" rx="5" ry="6.5" fill="#fff"/><ellipse cx="69" cy="34" rx="5" ry="6.5" fill="#fff"/>
    <circle cx="50" cy="35" r="3" fill="#1a0830"/><circle cx="70" cy="35" r="3" fill="#1a0830"/></g>
    <path d="M50 46 Q59 54 68 46" fill="none" stroke="#5a0614" stroke-width="3" stroke-linecap="round"/></g>
    <circle cx="26" cy="100" r="7" fill="#ffd23f" stroke="#7a5a00" stroke-width="2"/><circle cx="92" cy="100" r="7" fill="#46e0ff" stroke="#0a5a70" stroke-width="2"/></svg>`;

  const css = `
  .joy-launch{position:fixed;right:18px;bottom:18px;z-index:900;display:flex;align-items:flex-end;gap:10px;pointer-events:none}
  .joy-btn{pointer-events:auto;width:74px;height:74px;border-radius:50%;border:3px solid #ffd23f;cursor:pointer;display:grid;place-items:center;padding:0;
    background:radial-gradient(circle at 35% 30%,#f07a22,#8e360a 75%);box-shadow:0 8px 24px rgba(0,0,0,.5),0 0 0 4px rgba(255,210,63,.18);animation:joy-bob 3s ease-in-out infinite}
  .joy-btn:hover,.joy-btn:focus-visible{outline:none;box-shadow:0 8px 24px rgba(0,0,0,.5),0 0 0 6px rgba(255,210,63,.45)}
  .joy-btn svg{margin-top:4px}
  .joy-tip{pointer-events:auto;max-width:210px;background:#fff8e6;color:#3a1c00;font:600 14px/1.35 system-ui,sans-serif;padding:10px 14px;border-radius:16px 16px 4px 16px;
    box-shadow:0 8px 20px rgba(0,0,0,.35);cursor:pointer;animation:joy-pop .35s cubic-bezier(.2,1.6,.4,1)}
  .joy-tip b{color:#c2550f}
  .joy-panel{position:fixed;right:18px;bottom:104px;z-index:950;width:min(400px,calc(100vw - 24px));height:min(640px,calc(100vh - 124px));display:flex;flex-direction:column;
    background:linear-gradient(180deg,#2a1440,#170c26);border:2px solid #ffd23f;border-radius:20px;box-shadow:0 20px 50px rgba(0,0,0,.6);overflow:hidden;
    font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#f3ecff;animation:joy-pop .25s ease-out}
  .joy-head-bar{display:flex;align-items:center;gap:10px;padding:10px 12px;background:linear-gradient(90deg,#c2550f,#8e360a);border-bottom:2px solid #ffd23f}
  .joy-head-bar .t{flex:1;line-height:1.15}
  .joy-head-bar .t b{display:block;font-family:'Bungee',Impact,sans-serif;font-weight:400;font-size:17px;color:#fff6c9;letter-spacing:.02em}
  .joy-head-bar .t span{font-size:12px;color:#ffe2c4}
  .joy-x{background:rgba(0,0,0,.25);border:0;color:#fff;width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:18px;line-height:1}
  .joy-log{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px 12px 10px;display:flex;flex-direction:column;gap:8px}
  .joy-msg{max-width:88%;padding:9px 13px;border-radius:16px;animation:joy-in .2s ease-out}
  .joy-msg.bot{align-self:flex-start;background:#3b2160;border-bottom-left-radius:4px}
  .joy-msg.me{align-self:flex-end;background:#ffd23f;color:#2a1d00;font-weight:600;border-bottom-right-radius:4px}
  .joy-typing{align-self:flex-start;background:#3b2160;border-radius:16px;padding:12px 14px;display:flex;gap:4px}
  .joy-typing i{width:7px;height:7px;border-radius:50%;background:#cbb6ea;animation:joy-dot 1s infinite}
  .joy-typing i:nth-child(2){animation-delay:.15s}.joy-typing i:nth-child(3){animation-delay:.3s}
  .joy-opts{flex:none;display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px 10px;border-top:1px solid rgba(255,210,63,.2);max-height:40%;overflow-y:auto}
  .joy-opts:empty{display:none}
  .joy-opts button{font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;padding:6px 11px;border-radius:999px;border:2px solid #ffd23f;background:transparent;color:#ffe9a8}
  .joy-opts button:hover,.joy-opts button:focus-visible{background:#ffd23f;color:#2a1d00;outline:none}
  .joy-opts button.solid{background:#ffd23f;color:#2a1d00}
  .joy-sel{flex:1;min-width:0;font:inherit;font-size:14px;padding:6px 10px;border-radius:10px;border:2px solid #ffd23f;background:#1b0a26;color:#fff}
  .joy-pick{flex:none;align-self:stretch;background:#1d1230;border:2px solid #ffd23f;border-radius:14px;overflow:hidden;animation:joy-in .25s ease-out}
  .joy-pick img{display:block;width:100%;aspect-ratio:2/1;object-fit:cover}
  .joy-pick.old{display:flex;align-items:center;gap:10px;padding:6px 8px;border-width:1px;opacity:.85}
  .joy-pick.old img{width:64px;aspect-ratio:16/10;border-radius:6px;flex:none}
  .joy-pick.old .in{padding:0}.joy-pick.old h4{font-size:14px;margin:0 0 3px}.joy-pick.old p,.joy-pick.old .why{display:none}
  .joy-pick.old a{padding:4px 10px;font-size:12px;box-shadow:none}
  .joy-pick .in{padding:10px 12px 12px}
  .joy-pick h4{margin:0 0 4px;font-family:'Bungee',Impact,sans-serif;font-weight:400;font-size:19px;color:#fff;line-height:1.1}
  .joy-pick p{margin:0 0 6px;font-size:13.5px;color:#d7cce8}
  .joy-pick .why{font-size:13px;color:#ffd23f;margin-bottom:10px}
  .joy-pick a{display:inline-block;padding:9px 18px;border-radius:999px;background:#ffd23f;color:#2a1d00;font-weight:800;text-decoration:none;box-shadow:0 3px 0 #a07a00}
  @keyframes joy-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
  @keyframes joy-pop{from{opacity:0;transform:scale(.85) translateY(10px)}to{opacity:1;transform:none}}
  @keyframes joy-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  @keyframes joy-dot{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
  .joy-eyes{animation:joy-blink 4s infinite;transform-origin:59px 34px}
  @keyframes joy-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
  @media (max-width:600px){.joy-btn{width:60px;height:60px}.joy-btn svg{width:42px;height:47px}.joy-launch{right:10px;bottom:10px}
    .joy-panel{right:6px;left:6px;width:auto;bottom:78px;height:calc(100dvh - 92px);max-height:calc(100vh - 92px)}.joy-tip{font-size:13px;max-width:170px}}
  @media (prefers-reduced-motion:reduce){.joy-btn,.joy-eyes,.joy-typing i{animation:none}}`;

  // ------------------------------------------------------------ recommending
  function tagsOf(g) {
    const t = TAGS[g.id] || FROM_SECTION[g.section] || { mood: ['action'], len: 'medium', depth: 2 };
    return Object.assign({ friends: null }, t);
  }
  function score(g) {
    const t = tagsOf(g); let s = 0;
    if (answers.mood && answers.mood !== 'any') s += t.mood[0] === answers.mood ? 10 : t.mood.includes(answers.mood) ? 6 : -4;
    if (answers.len) s += 3 - 2 * Math.abs(LEN_I[t.len] - LEN_I[answers.len]);
    if (answers.depth) s += 3 - 2 * Math.abs(t.depth - +answers.depth);
    if (answers.friends === 'friends') s += t.friends ? 8 : -3;
    const r = RATINGS[g.id]; if (r && r.count) s += (r.avg - 3) * 0.6;
    if (NEWEST && g.id === NEWEST.id) s += 0.5;
    return s + Math.random() * 0.8;   // a little variety between equal matches
  }
  function why(g) {
    const t = tagsOf(g), bits = [];
    if (answers.mood && answers.mood !== 'any' && t.mood.includes(answers.mood)) bits.push(MOOD_WORD[answers.mood]);
    if (answers.len && t.len === answers.len) bits.push(LEN_WORD[t.len]);
    if (answers.depth && t.depth === +answers.depth) bits.push(DEPTH_WORD[t.depth]);
    if (answers.friends === 'friends' && t.friends) bits.push(t.friends === 'online' ? 'you can play with mates online' : 'up to 4 of you on one screen');
    const r = RATINGS[g.id]; if (r && r.count && r.avg >= 4) bits.push(`players rate it ★ ${r.avg.toFixed(1)}`);
    if (!bits.length) return 'A bit different from what you asked, but I reckon you’ll like it!';
    const list = bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1] : bits[0];
    return 'Why: ' + list.charAt(0).toUpperCase() + list.slice(1) + '.';
  }

  // ------------------------------------------------------------ personal picks from play history
  const byId = id => GAMES.find(g => g.id === id);
  function uid() { try { return localStorage.getItem('kg-uid') || ''; } catch (e) { return ''; } }
  async function loadMe() {
    const u = uid(); if (!u) return null;
    try { const r = await fetch('/api/me?uid=' + encodeURIComponent(u), { cache: 'no-store' }); ME = r.ok ? await r.json() : null; } catch (e) { ME = null; }
    return ME;
  }
  async function loadRatings() {
    try { const r = await fetch('/api/reviews', { cache: 'no-store' }); RATINGS = r.ok ? await r.json() : {}; } catch (e) { }
    return RATINGS;
  }
  // Personal picks. The more someone has played, the more picks (none under 5 minutes, never more than 4),
  // and a headline that says what they seem to love: one game, a type of game (homepage section), or a kind of fun.
  const SECTION_PLURAL = { 'Strategy': 'strategy games', 'RTS': 'RTS games', 'God games': 'god games', 'Trading': 'trading games',
    'Sports management': 'sports management games', 'RPG': 'RPGs', 'D20': 'dice-rolling D20 games', 'Puzzle & time management': 'puzzle and time-management games', 'Survival': 'survival games', 'Arcade': 'arcade games' };
  const SECTION_ONE = { 'Strategy': 'strategy game', 'RTS': 'RTS', 'God games': 'god game', 'Trading': 'trading game',
    'Sports management': 'sports management game', 'RPG': 'RPG', 'D20': 'D20 game', 'Puzzle & time management': 'puzzle', 'Survival': 'survival game', 'Arcade': 'arcade game' };
  const MOOD_LOVE = { puzzle: 'a good puzzle', build: 'building and managing', conquer: 'a good battle', action: 'fast action', trade: 'wheeling and dealing', sport: 'sport' };
  function howMany(mins) { return mins < 5 ? 0 : mins < 30 ? 1 : mins < 90 ? 2 : mins < 240 ? 3 : 4; }
  function forYou(me, n) {
    const played = (me && me.games) || {};
    const ids = Object.keys(played).filter(id => byId(id) && played[id].seconds >= 30);
    const total = ids.reduce((a, id) => a + played[id].seconds, 0) / 60;
    const count = Math.min(4, n || 4, howMany(total));
    if (!ids.length || !count) return null;
    const scored = new Set(((me && me.scores) || []).map(x => x.game));
    const most = ids.slice().sort((a, b) => played[b].seconds - played[a].seconds);
    const share = id => played[id].seconds / 60 / total;

    // what do they love?
    const secT = {}; ids.forEach(id => { const sec = byId(id).section; secT[sec] = (secT[sec] || 0) + played[id].seconds; });
    const topSec = Object.keys(secT).sort((a, b) => secT[b] - secT[a])[0], secShare = secT[topSec] / 60 / total;
    const secGames = ids.filter(id => byId(id).section === topSec && played[id].seconds >= 120).length;
    const moodW = {}; ids.forEach(id => { tagsOf(byId(id)).mood.forEach((m, i) => { moodW[m] = (moodW[m] || 0) + played[id].seconds * (i ? 0.5 : 1); }); });
    const topMood = Object.keys(moodW).sort((a, b) => moodW[b] - moodW[a])[0];
    let love, headline;
    if (share(most[0]) >= 0.6 || ids.length === 1) { love = { kind: 'game', id: most[0] }; headline = `You love ${byId(most[0]).title}!`; }
    else if (secShare >= 0.5 && secGames >= 2) { love = { kind: 'section', sec: topSec }; headline = `You seem to love ${SECTION_PLURAL[topSec] || topSec.toLowerCase() + ' games'}`; }
    else if (topMood && moodW[topMood] / 60 / total >= 0.45) { love = { kind: 'mood', mood: topMood }; headline = `You seem to love ${MOOD_LOVE[topMood]}`; }
    else { love = { kind: 'mix' }; headline = 'You like a bit of everything'; }

    // their taste: moods, session length and depth, weighted by time (games with a score count a bit more)
    const w = {}; let L = 0, D = 0, W = 0;
    ids.forEach(id => {
      const t = tagsOf(byId(id)), k = Math.pow(played[id].seconds / 60, 0.75) * (scored.has(id) ? 1.3 : 1);   // long play counts far more than a quick dabble
      t.mood.forEach((m, i) => { w[m] = (w[m] || 0) + k * (i ? 0.5 : 1); });
      L += LEN_I[t.len] * k; D += t.depth * k; W += k;
    });
    L /= W; D /= W;
    const wMax = Math.max(...Object.values(w)); Object.keys(w).forEach(m => { w[m] = w[m] / wMax * 6; });
    const fav = love.kind === 'game' ? byId(love.id) : null, favT = fav ? tagsOf(fav) : null;
    const recs = GAMES.filter(g => !(played[g.id] && played[g.id].seconds >= 120)).map(g => {
      const t = tagsOf(g); let sc = 0;
      t.mood.forEach((m, i) => { sc += (w[m] || 0) * (i ? 0.5 : 1); });
      sc -= (Math.abs(LEN_I[t.len] - L) + Math.abs(t.depth - D)) * 0.6;
      if (love.kind === 'section' && g.section === love.sec) sc += 4 + 4 * secShare;
      if (love.kind === 'mood' && t.mood[0] === love.mood) sc += 3;
      if (fav) {   // closest to their favourite game: same section, same main mood, similar length and depth
        if (g.section === fav.section) sc += 3;
        if (t.mood[0] === favT.mood[0]) sc += 3; else if (t.mood.some(m => favT.mood.includes(m))) sc += 1.5;
        sc -= Math.abs(LEN_I[t.len] - LEN_I[favT.len]) * 0.8 + Math.abs(t.depth - favT.depth) * 0.8;
        if (favT.friends && t.friends) sc += 1;
      }
      const r = RATINGS[g.id]; if (r && r.count) sc += (r.avg - 3) * 0.4;
      return { g, t, sc: sc + Math.random() * 0.2 };
    }).sort((a, b) => b.sc - a.sc);
    // only good matches: fewer, better picks rather than padding to the limit
    const best = recs.length ? recs[0].sc : 0;
    recs.splice(0, recs.length, ...recs.filter((x, i) => i === 0 || (x.sc > 0 && x.sc >= best * 0.55)).slice(0, count));

    recs.forEach(x => {
      if (fav) { x.because = fav; x.reason = `More like ${fav.title}`; return; }
      if (love.kind === 'section' && x.g.section === love.sec) { x.reason = `Another ${SECTION_ONE[love.sec] || 'one'} for you`; }
      const b = most.find(id => tagsOf(byId(id)).mood[0] === x.t.mood[0]) || most.find(id => tagsOf(byId(id)).mood.some(m => x.t.mood.includes(m)));
      x.because = b ? byId(b) : null;
      if (!x.reason) x.reason = x.because ? `Because you play ${x.because.title}` : 'Something a bit different';
    });
    const last = ids.slice().sort((a, b) => (played[b].last || 0) - (played[a].last || 0))[0];
    return { recs, favourites: most.slice(0, 3).map(byId), last: byId(last), headline, love, minutes: Math.round(total) };
  }
  async function mine(label) {
    add(esc(label), 'me');
    const fy = forYou(ME, 4);
    if (!fy) { await say('I haven’t seen you play much yet! Play a game or two and I’ll learn what you like. 😉'); return choices([['🎯 Find me a game', start, true], ['🏠 Back', () => menu()]]); }
    let i = 0;
    await say(`${esc(fy.headline)} ${fy.recs.length > 1 ? 'Here’s what I’d try next:' : 'Try this one next:'}`);
    const show = x => showGame(x.g, x.reason + '.');
    show(fy.recs[0]);
    const more = () => choices((fy.recs.length > 1 ? [['👉 Show me another', async l => { add(esc(l), 'me'); i = (i + 1) % fy.recs.length; await say(i === 0 ? 'Back to my first idea:' : 'Or this one:'); show(fy.recs[i]); more(); }, true]] : [])
      .concat([['🎯 Ask me questions instead', start, fy.recs.length < 2], ['🏠 Back', () => menu()]]));
    more();
  }

  // ------------------------------------------------------------ chat
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function toEnd() { if (!log) return; const go = () => { log.scrollTop = log.scrollHeight; }; go(); requestAnimationFrame(go); setTimeout(go, 60); }
  function add(html, who) { const d = document.createElement('div'); d.className = 'joy-msg ' + (who || 'bot'); d.innerHTML = html; log.appendChild(d); toEnd(); return d; }
  async function say(html) {
    const t = document.createElement('div'); t.className = 'joy-typing'; t.innerHTML = '<i></i><i></i><i></i>'; log.appendChild(t); toEnd();
    await sleep(Math.min(900, 300 + html.length * 6)); t.remove(); return add(html);
  }
  function choices(list) {
    opts.innerHTML = '';
    list.forEach(([label, fn, solid]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (solid) b.className = 'solid'; b.onclick = () => { opts.innerHTML = ''; fn(label); }; opts.appendChild(b); });
    const first = opts.querySelector('button'); if (first && panel.contains(document.activeElement)) first.focus({ preventScroll: true });
    toEnd();
  }
  function showGame(g, intro) {
    log.querySelectorAll('.joy-pick:not(.old)').forEach(o => o.classList.add('old'));
    const d = document.createElement('div'); d.className = 'joy-pick';
    d.innerHTML = `<img src="/thumbs/${g.id}.jpg" alt=""><div class="in"><h4>${g.emoji} ${esc(g.title)}</h4><p>${esc(g.blurb)}</p>${intro ? `<div class="why">${esc(intro)}</div>` : ''}<a href="/${g.id}/">Play ${esc(g.title)} ▶</a></div>`;
    log.appendChild(d); const im = d.querySelector('img'); if (im) { im.addEventListener('load', toEnd); im.addEventListener('error', toEnd); } toEnd();
  }
  async function menu(first) {
    await say(first ? 'Alright! I’m <b>Joy</b>, Kev’s joystick. 🕹️ Can’t decide what to play? Answer four quick questions and I’ll pick something for you.' : 'What next?');
    const hasMe = !!forYou(ME, 1);
    choices([['🎯 Find me a game', start, true]].concat(hasMe ? [['❤️ More like what I play', mine]] : []).concat([['🎲 Surprise me!', surprise], ['🆕 What’s new?', whatsNew], ['⭐ Players’ favourite', favourite], ['🐞 Report a problem', l => tellKev(l, 'problem')], ['💬 Give feedback', l => tellKev(l, 'feedback')]]));
  }
  // Report a problem / give feedback: pick the game here, then the report form opens with it filled in (/shared/report.js)
  async function tellKev(label, kind) {
    add(esc(label), 'me');
    await say(kind === 'feedback' ? 'Ooh, I love feedback! Which game is it about?' : 'Oh no! Let’s get that sorted. Which game is it?');
    let recent = [];
    try { recent = (JSON.parse(localStorage.getItem('kg-recent') || '[]') || []).map(x => byId(x.g)).filter(Boolean).slice(0, 4); } catch (e) { }
    const pick = g => async l => {
      add(esc(l), 'me');
      await say(kind === 'feedback' ? `Great, tell Kev what you think of <b>${g ? esc(g.title) : 'the site'}</b>. 👇` : `Right, tell me what happened in <b>${g ? esc(g.title) : 'the site'}</b>, and add a screenshot if you can. 👇`);
      openForm(g ? g.id : 'site', kind);
    };
    choices(recent.map(g => [g.emoji + ' ' + g.title, pick(g), true]).concat([['🔎 Another game…', async l => {
      add(esc(l), 'me'); await say('Pick it from the list:');
      opts.innerHTML = '';
      const sel = document.createElement('select'); sel.className = 'joy-sel';
      sel.innerHTML = '<option value="">Choose a game…</option>' + GAMES.slice().sort((a, b) => a.title.localeCompare(b.title)).map(g => `<option value="${g.id}">${esc(g.emoji + ' ' + g.title)}</option>`).join('');
      const go = document.createElement('button'); go.type = 'button'; go.className = 'solid'; go.textContent = 'OK';
      go.onclick = () => { const g = byId(sel.value); if (!g) return sel.focus(); opts.innerHTML = ''; pick(g)(g.emoji + ' ' + g.title); };
      sel.onchange = () => go.click();
      opts.append(sel, go); sel.focus(); toEnd();
    }], ['🕹️ The Kevarcade site', pick(null)], ['🏠 Back', () => menu()]]));
  }
  function openForm(game, kind) {
    const go = () => KGReport.open({ game, kind, pick: true, onSent: async r => {
      await say(r.kind === 'feedback' ? 'Sent! Kev reads every one. Thanks for helping make the arcade better 🙌' : 'Sent to Kev! 🛠️ Thanks for telling us, he’ll take a look.');
      choices([['🎯 Find me a game', start, true], ['🏠 Back', () => menu()]]);
    } });
    choices([['📝 Open the form again', () => openForm(game, kind), true], ['🏠 Back', () => menu()]]);
    if (window.KGReport) return go();
    const sc = document.createElement('script'); sc.src = '/shared/report.js?v=5'; sc.onload = go; document.head.appendChild(sc);
  }
  async function start(label) {
    if (label && log.querySelector('.joy-pick')) { log.innerHTML = ''; }
    if (label) add(esc(label), 'me');
    answers = {}; ask(0);
  }
  async function ask(i) {
    if (i >= Q.length) return recommend();
    const q = Q[i]; await say(q.ask);
    choices(q.opts.map(([v, label]) => [label, l => { add(esc(l), 'me'); answers[q.key] = v; ask(i + 1); }]));
  }
  async function recommend() {
    picks = GAMES.map(g => ({ g, s: score(g) })).sort((a, b) => b.s - a.s).map(x => x.g); shown = 0;
    await say(pickLine());
    showGame(picks[0], why(picks[0]));
    afterPick();
  }
  function pickLine() { return ['Ooh, I’ve got just the thing…', 'Right, try this one:', 'This is the one for you, I reckon:', 'Easy. Have a go at this:'][Math.floor(Math.random() * 4)]; }
  function afterPick() { choices([['👉 Show me another', another, true], ['🔁 Start again', start], ['🎲 Surprise me', surprise]]); }
  async function another(label) {
    add(esc(label), 'me'); shown = (shown + 1) % Math.min(picks.length, 6);
    await say(shown === 0 ? 'Back to my first idea, it’s still the best!' : ['How about this?', 'Or there’s this one:', 'Then try this:'][shown % 3]);
    showGame(picks[shown], why(picks[shown])); afterPick();
  }
  async function surprise(label) {
    if (label) add(esc(label), 'me'); answers = {};
    const g = GAMES[Math.floor(Math.random() * GAMES.length)];
    await say('🎲 Spinning the wheel… and it’s…'); showGame(g, 'Pure luck! Give it a go.');
    choices([['🎲 Spin again', surprise, true], ['🎯 Find me a game', start], ['🏠 Back', () => menu()]]);
  }
  async function whatsNew(label) {
    add(esc(label), 'me');
    if (!NEWEST) { await say('Hmm, I can’t tell what’s newest right now.'); return menu(); }
    await say('Fresh in the arcade:'); showGame(NEWEST, 'The newest game on Kevarcade.');
    choices([['🎯 Find me a game', start, true], ['🏠 Back', () => menu()]]);
  }
  async function favourite(label) {
    add(esc(label), 'me');
    const rated = GAMES.filter(g => RATINGS[g.id] && RATINGS[g.id].count).sort((a, b) => (RATINGS[b.id].avg - RATINGS[a.id].avg) || (RATINGS[b.id].count - RATINGS[a.id].count));
    if (!rated.length) { await say('Nobody’s rated anything yet! Play something and leave the first review ⭐'); return choices([['🎯 Find me a game', start, true], ['🏠 Back', () => menu()]]); }
    const g = rated[0], r = RATINGS[g.id];
    await say(`Top rated by players right now (★ ${r.avg.toFixed(1)} from ${r.count} review${r.count > 1 ? 's' : ''}):`); showGame(g, '');
    choices([['🎯 Find me a game', start, true], ['🏠 Back', () => menu()]]);
  }

  // ------------------------------------------------------------ open / close
  function open() {
    if (panel) { panel.querySelector('.joy-x').focus(); return; }
    store.set('kg-joy-seen', '1'); if (bubble) { bubble.remove(); bubble = null; }
    panel = document.createElement('div'); panel.className = 'joy-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Joy the Joystick: game picker');
    panel.innerHTML = `<div class="joy-head-bar">${JOY_SVG(38)}<div class="t"><b>Joy</b><span>Kev’s game picker</span></div><button class="joy-x" type="button" aria-label="Close">✕</button></div><div class="joy-log" aria-live="polite"></div><div class="joy-opts"></div>`;
    document.body.appendChild(panel);
    log = panel.querySelector('.joy-log'); opts = panel.querySelector('.joy-opts');
    panel.querySelector('.joy-x').onclick = close;
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    loadRatings(); loadMe();
    menu(true);
  }
  function close() { if (panel) { panel.remove(); panel = null; } launcher.querySelector('.joy-btn').focus(); }

  function init(sections, o) {
    GAMES = sections.flatMap(sec => sec.games.map(g => Object.assign({ section: sec.name }, g)));
    NEWEST = (o && o.newest) || null;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    launcher = document.createElement('div'); launcher.className = 'joy-launch';
    launcher.innerHTML = `<button class="joy-btn" type="button" aria-label="Ask Joy to pick you a game">${JOY_SVG(52)}</button>`;
    document.body.appendChild(launcher);
    launcher.querySelector('.joy-btn').onclick = () => panel ? close() : open();
    if (!store.get('kg-joy-seen')) setTimeout(() => {
      if (panel) return;
      bubble = document.createElement('div'); bubble.className = 'joy-tip'; bubble.innerHTML = 'Can’t decide? <b>Ask me</b> and I’ll pick you a game!';
      bubble.onclick = open; launcher.insertBefore(bubble, launcher.firstChild);
      setTimeout(() => { if (bubble) { bubble.remove(); bubble = null; } }, 9000);
    }, 2500);
  }
  window.KGGuide = { init, open, loadMe, loadRatings, forYou, TAGS, tagsOf };
})();
