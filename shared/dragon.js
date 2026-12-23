/* Toastie, the Kevarcade dragon: a little pet that lives on the homepage.
 * A full-screen canvas (#kgDragon, pointer-events: none, z-index 400: above the games, below the condensed bar,
 * Joy and pop-ups) draws him; a small invisible button follows him so he can be clicked or tapped.
 *  - chases the mouse every so often (`startChase`): catches it (`caught`, celebrates and stops) or gets bored after 10 s
 *    (`giveUp`); next chase in 30-80 s (`D.nextChase`). Eyes always on the pointer; on touch screens he looks at taps
 *  - looks at games: flies over to a card you hover and comments; when bored he perches on top of a card
 *  - breathes fire (menu, tickle him with 3 quick clicks, or a little puff now and then); fire toasts cards it hits
 *  - eats: 🍪 Snack drops food, he chases and chomps it (a 🌶️ makes him breathe a big flame)
 *  - sleeps: gets tired, or nods off when nobody's about (sooner late at night), in his nest bottom-left; he wakes
 *    when you come back or click him
 * Click him for his menu (Pet, Snack, Fire, Nap/Wake, Hide). Hidden with kg-dragon = 'off' (footer button brings him back).
 * His tummy, energy and mood are kept in kg-dragon-pet. prefers-reduced-motion: he naps unless you play with him.
 * Window.KGDragon = { on(), off(), feed(), fire(), state } for testing. */
(() => {
  if (window.KGDragon) return;
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  const mq = q => window.matchMedia && matchMedia(q).matches;
  const REDUCE = mq('(prefers-reduced-motion: reduce)'), TOUCH = mq('(pointer: coarse)');
  const sfx = n => { try { window.KGSfx && !KGSfx.muted && KGSfx.play(n); } catch (e) { } };
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => performance.now() / 1000;

  const css = document.createElement('style');
  css.textContent = `
  #kgDragon { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 400; }
  .kgd-hit { position: fixed; left: 0; top: 0; z-index: 401; border: 0; padding: 0; margin: 0; background: transparent; border-radius: 45%;
    cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
  .kgd-hit:focus-visible { outline: 2px dashed #7dffb0; outline-offset: 2px; }
  .kgd-menu { position: fixed; z-index: 402; width: 230px; padding: 10px 12px 12px; border-radius: 16px; background: #1b0f2c; color: #f3eaff;
    border: 2px solid #7dffb0; box-shadow: 0 12px 30px rgba(0,0,0,.5), 0 0 18px rgba(125,255,176,.25); font: 500 .85rem system-ui, sans-serif; }
  .kgd-menu[hidden] { display: none; }
  .kgd-menu h4 { margin: 0 0 6px; font: 800 1rem Fredoka, system-ui, sans-serif; color: #7dffb0; display: flex; justify-content: space-between; align-items: center; }
  .kgd-menu h4 span { font-size: .78rem; color: #ffb4d0; font-weight: 700; }
  .kgd-bar { display: grid; grid-template-columns: 62px 1fr; gap: 6px; align-items: center; font-size: .74rem; color: #c9bde0; margin: 3px 0; }
  .kgd-bar i { height: 8px; border-radius: 99px; background: rgba(255,255,255,.1); overflow: hidden; display: block; }
  .kgd-bar i b { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #ffb43a, #7dffb0); transition: width .4s; }
  .kgd-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 9px; }
  .kgd-btns button { font: 700 .8rem system-ui, sans-serif; padding: 7px 6px; border-radius: 10px; cursor: pointer; color: #1b0f2c; background: #7dffb0; border: 0; }
  .kgd-btns button:hover { filter: brightness(1.1); }
  .kgd-btns button[data-a="hide"] { background: transparent; color: #c9bde0; border: 1px solid rgba(255,255,255,.25); }
  .kgd-toasty { animation: kgd-toast 1.4s ease-out; }
  @keyframes kgd-toast { 0% { filter: none; } 15% { filter: sepia(.6) saturate(2) brightness(1.25) hue-rotate(-12deg); transform: translateX(-2px) rotate(-.6deg); }
    30% { transform: translateX(2px) rotate(.6deg); } 45% { transform: none; } 100% { filter: none; } }
  @media (prefers-reduced-motion: reduce) { .kgd-toasty { animation: none; } }`;
  document.head.appendChild(css);

  // ---------- pet state (kept between visits) ----------
  const st = (() => { let s = null; try { s = JSON.parse(get('kg-dragon-pet') || 'null'); } catch (e) { }
    const first = !s; s = Object.assign({ full: 0.7, happy: 0.6, energy: 0.9, seen: Date.now(), visits: 0 }, s || {});
    const hrs = Math.max(0, (Date.now() - s.seen) / 3.6e6);                 // time away: a bit hungrier, rested
    s.full = clamp(s.full - hrs * 0.08, 0.15, 1); s.energy = clamp(s.energy + hrs * 0.5, 0, 1); s.happy = clamp(s.happy - hrs * 0.03, 0.3, 1);
    s.visits++; s.first = first; return s; })();
  const save = () => { st.seen = Date.now(); set('kg-dragon-pet', JSON.stringify({ full: st.full, happy: st.happy, energy: st.energy, seen: st.seen, visits: st.visits })); };
  setInterval(save, 10000); addEventListener('pagehide', save);

  // ---------- elements ----------
  const cv = document.createElement('canvas'); cv.id = 'kgDragon'; cv.setAttribute('aria-hidden', 'true');
  const hit = document.createElement('button'); hit.type = 'button'; hit.className = 'kgd-hit';
  hit.setAttribute('aria-label', 'Toastie the dragon. Click to play with him.'); hit.title = 'Toastie the dragon';
  const menu = document.createElement('div'); menu.className = 'kgd-menu'; menu.hidden = true; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Toastie the dragon');
  const g = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1, S = 1;
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    S = W < 600 ? 0.72 : W < 1000 ? 0.85 : 1;
    hit.style.width = Math.round(84 * S) + 'px'; hit.style.height = Math.round(66 * S) + 'px';
  }

  // ---------- the dragon ----------
  const D = { x: 0, y: 0, vx: 0, vy: 0, face: -1, lx: 0, ly: 0, mode: 'fly', tx: 0, ty: 0, max: 240,
    flap: 0, blink: 0, nextBlink: 2, mouth: 0, curl: 0, happyEyes: 0, fire: 0, fireBig: false, fireTick: 0,
    perch: null, perchF: 0.5, perchUntil: 0, nextThink: 0, acc: 700, chaseStart: 0, chaseEnd: 0, nextChase: now() + 8 + Math.random() * 12, chomp: 0, food: null, menuOpen: false, say: null, sleptAt: 0, tickle: [] };
  const P = [];                                                    // particles
  const ptr = { x: -1, y: -1, t: -99 };                            // last pointer position + time
  let lastInput = now(), hoverCard = null, hoverSaid = new WeakSet(), running = false, raf = 0, last = 0, frame = 0;

  const nest = () => ({ x: 64 * S + 12 + (innerWidth >= 1100 && document.getElementById('side') ? 232 : 0), y: H - 22 * S - 8 });
  const say = (text, secs) => { D.say = { text, until: now() + (secs || 2.6) }; };
  const awake = () => D.mode !== 'sleep' && D.mode !== 'tonest';
  const cardTitle = c => { const h = c && c.querySelector('h3'); return h ? h.textContent.trim().replace(/\s+/g, ' ') : ''; };
  const visibleCards = () => [...document.querySelectorAll('#list .card, .top-row .card, #forYou .card')]
    .filter(c => { if (!c.offsetParent) return false; const r = c.getBoundingClientRect(); return r.top > 90 && r.top < H - 60 && r.left > 10 && r.right < W - 10; });

  function goTo(x, y, max) { D.tx = clamp(x, 40 * S, W - 40 * S); D.ty = clamp(y, 76, H - 30 * S); D.max = max || 240; }
  function wander() {
    D.perch = null;
    const cards = visibleCards();
    if (cards.length && Math.random() < 0.55 && !REDUCE) {             // go and sit on a game
      D.perch = pick(cards); D.perchF = rnd(0.2, 0.8); D.mode = 'toperch'; D.perchUntil = 0; return;
    }
    let x, y, n = 0;
    do { x = rnd(60, W - 60); y = rnd(100, H - 80); n++; } while (n < 8 && x > W - 170 && y > H - 170);   // keep clear of Joy
    D.mode = 'fly'; goTo(x, y, 160);
  }
  function perchSpot() {
    const r = D.perch.getBoundingClientRect();
    return { x: r.left + r.width * D.perchF, y: r.top - 15 * S, r };
  }
  function sleep() { if (!awake()) return; D.mode = 'tonest'; D.perch = null; closeMenu(); const n = nest(); goTo(n.x, n.y - 14 * S, 270); }
  function wake(msg) {
    if (awake()) return;
    D.mode = 'fly'; D.mouth = 1; setTimeout(() => { D.mouth = 0; }, 700); D.vy = -120;
    say(msg || pick(['*yaaawn*', 'Five more minutes…', 'Oh! Hello!', 'Was I snoring?']), 2.4); D.nextThink = now() + 2.5;
    goTo(D.x + 90, D.y - 120, 160);
  }
  function breathe(big) {
    if (!awake() || D.fire > 0) return;
    D.fire = big ? 1.1 : 0.45; D.fireBig = !!big; D.fireTick = 0;
    st.energy = clamp(st.energy - (big ? 0.06 : 0.02), 0, 1);
    if (big) sfx('swoosh');
  }
  function feed() {
    const food = pick(['🍪', '🍗', '🍕', '🧁', '🍓', '🥐', '🌶️']);
    let x = D.x + rnd(-260, 260), y = D.y + rnd(-160, 160);
    x = clamp(x, 60, W - 60); y = clamp(y, 110, H - 90);
    D.food = { e: food, x, y: y - 120, ty: y, t: now() };
    sfx('blip');
    if (!awake()) wake('Did someone say snack?!');
    closeMenu();
  }
  function pet() {
    st.happy = clamp(st.happy + 0.12, 0, 1); D.happyEyes = 1.4;
    for (let i = 0; i < 4; i++) P.push({ k: 'heart', x: D.x + rnd(-20, 20) * S, y: D.y - 30 * S, vx: rnd(-25, 25), vy: rnd(-70, -40), life: 0, max: rnd(1, 1.5), s: rnd(10, 15) * S });
    if (Math.random() < 0.6) say(pick(['Purrrr 💗', 'Hehe!', 'More scratches!', '💗', 'Best human.']), 1.8);
    sfx('chirps');
  }

  // ---------- menu ----------
  function menuHtml() {
    const bar = (lab, v) => `<div class="kgd-bar">${lab}<i><b style="width:${Math.round(v * 100)}%"></b></i></div>`;
    const mood = st.happy > 0.75 ? 'over the moon' : st.happy > 0.5 ? 'happy' : st.happy > 0.3 ? 'a bit bored' : 'grumpy';
    return `<h4>🐉 Toastie <span>${mood}</span></h4>${bar('Tummy', st.full)}${bar('Energy', st.energy)}${bar('Happiness', st.happy)}
      <div class="kgd-btns"><button type="button" data-a="pet">💗 Pet</button><button type="button" data-a="feed">🍪 Snack</button>
      <button type="button" data-a="fire">🔥 Fire!</button><button type="button" data-a="nap">${awake() ? '😴 Nap time' : '☀️ Wake up'}</button>
      <button type="button" data-a="hide" style="grid-column:1/-1">👋 Hide Toastie</button></div>`;
  }
  let menuTimer = 0;
  function openMenu() {
    menu.innerHTML = menuHtml(); menu.hidden = false; D.menuOpen = true; placeMenu();
    clearTimeout(menuTimer); menuTimer = setTimeout(() => { if (!menu.matches(':hover')) closeMenu(); }, 9000);
  }
  function closeMenu() { menu.hidden = true; D.menuOpen = false; }
  function placeMenu() {
    if (menu.hidden) return;
    const w = 230, h = menu.offsetHeight || 190, gap = 46 * S;
    let x = clamp(D.x - w / 2, 8, W - w - 8), y = D.y - gap - h;
    if (y < 70) y = D.y + gap;
    menu.style.left = x + 'px'; menu.style.top = clamp(y, 8, H - h - 8) + 'px';
  }
  menu.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'pet') { if (!awake()) wake(); pet(); menu.innerHTML = menuHtml(); }
    else if (a === 'feed') feed();
    else if (a === 'fire') { if (!awake()) wake('Huh? FIRE!'); setTimeout(() => breathe(true), awake() ? 0 : 500); closeMenu(); }
    else if (a === 'nap') { if (awake()) { sleep(); say('Night night…', 1.6); } else wake(); closeMenu(); }
    else if (a === 'hide') { off(true); }
  });
  menu.addEventListener('mouseleave', () => { clearTimeout(menuTimer); menuTimer = setTimeout(closeMenu, 2500); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && D.menuOpen) closeMenu(); }, true);
  document.addEventListener('pointerdown', e => { if (D.menuOpen && !menu.contains(e.target) && e.target !== hit) closeMenu(); }, true);

  hit.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const t = now(); D.tickle = D.tickle.filter(x => t - x < 1.1); D.tickle.push(t);
    if (!awake()) { wake(); pet(); openMenu(); return; }
    if (D.tickle.length >= 3) { D.tickle = []; closeMenu(); say(pick(['Hehe… ah… ACHOO!', 'Stop it, that tickles!', 'Ha-ha-HAAA-CHOO!']), 1.6); setTimeout(() => breathe(true), 550); return; }
    pet(); if (D.menuOpen) menu.innerHTML = menuHtml(); else openMenu();
  });

  // ---------- inputs ----------
  addEventListener('mousemove', e => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = now(); lastInput = ptr.t; }, { passive: true });
  addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = now(); } lastInput = now(); }, { passive: true });
  addEventListener('scroll', () => { lastInput = now(); }, { passive: true });
  addEventListener('keydown', () => { lastInput = now(); }, { passive: true });
  document.addEventListener('mouseover', e => { const c = e.target.closest && e.target.closest('.card'); if (c !== hoverCard) hoverCard = c || null; }, { passive: true });
  addEventListener('resize', resize);

  // ---------- simulation ----------
  // Chasing the pointer: every so often he tries to catch it. Caught = celebrate and stop; not caught in 10 s = bored, gives up.
  function startChase(t) {
    D.mode = 'chase'; D.perch = null; D.chaseStart = t; D.chaseEnd = t + 10;
    say(pick(['I\u2019m gonna get you! 😼', 'Tag! You\u2019re it!', 'Ooh, a cursor! 👀', 'Come here, you!']), 1.8);
  }
  function caught(t) {
    D.mode = 'fly'; D.nextChase = t + rnd(35, 80); D.nextThink = t + 2.5;
    st.happy = clamp(st.happy + 0.15, 0, 1); D.happyEyes = 1.6; D.mouth = 1; setTimeout(() => { if (!D.fire) D.mouth = 0; }, 350);
    for (let i = 0; i < 5; i++) P.push({ k: 'heart', x: ptr.x + rnd(-14, 14), y: ptr.y - 6, vx: rnd(-40, 40), vy: rnd(-90, -50), life: 0, max: rnd(0.9, 1.4), s: rnd(10, 15) * S });
    say(pick(['Got you! 🎉', 'Caught it! 😋', 'GOTCHA!', 'Too easy 😎']), 2); sfx('coin');
    D.vx = -D.face * 260; D.vy = -140; goTo(D.x - D.face * 150 * S, D.y - 70 * S, 200);   // hop back off the pointer
  }
  function giveUp(t) {
    D.nextChase = t + rnd(30, 70); say(pick(['Too quick for me 😮\u200d💨', 'Pfff… boring 🥱', 'You win. This time.', 'I\u2019m puffed out!']), 2.2);
    wander(); D.nextThink = t + rnd(5, 9);
  }
  function think(t) {
    D.acc = 700;
    if (D.mode === 'sleep' || D.mode === 'tonest' || D.mode === 'eat') return;
    const idle = t - lastInput, hr = new Date().getHours(), night = hr >= 22 || hr < 6;
    if (st.energy < 0.12 || idle > (REDUCE ? 8 : night ? 25 : 55)) { sleep(); return; }
    if (D.food) { D.mode = 'tofood'; D.perch = null; return; }
    if (D.menuOpen) { D.mode = 'fly'; goTo(D.x, D.y, 60); return; }
    if (REDUCE) { D.mode = 'fly'; return; }
    if (D.mode === 'chase') {
      const m = mouthPos();
      if (Math.hypot(ptr.x - m.x, ptr.y - m.y) < 26 * S) { caught(t); return; }
      if (t > D.chaseEnd) { giveUp(t); return; }
      D.acc = 1300; goTo(ptr.x - D.face * 38 * S, ptr.y + 7 * S, 290 + (t - D.chaseStart) * 14); return;
    }
    if (hoverCard && hoverCard.isConnected && !TOUCH) {              // look at the game they're pointing at
      const r = hoverCard.getBoundingClientRect();
      const right = r.right + 70 * S < W, x = right ? r.right + 34 * S : r.left - 34 * S;
      D.mode = 'look'; D.perch = null; goTo(x, Math.max(r.top + 30, 110), 300);
      if (!hoverSaid.has(hoverCard) && Math.random() < 0.45) {
        hoverSaid.add(hoverCard); const n = cardTitle(hoverCard);
        if (n) say(pick([`Ooh, ${n}!`, `${n}? Good choice!`, `Play ${n}! 🥺`, `I love ${n}!`, `${n}! I'll watch.`, '👀']), 2.4);
      }
      return;
    }
    if (!TOUCH && t > D.nextChase && t - ptr.t < 1.5 && ptr.x >= 0 && st.energy > 0.25) { startChase(t); return; }
    if (D.mode === 'perch' && t < D.perchUntil) return;
    if (t > D.nextThink) { wander(); D.nextThink = t + rnd(5, 10); }
  }

  function step(dt, t) {
    // needs
    const flying = D.mode !== 'sleep' && D.mode !== 'perch';
    st.full = clamp(st.full - dt / 700, 0, 1);
    st.energy = clamp(st.energy + (D.mode === 'sleep' ? dt / 45 : D.mode === 'chase' ? -dt / 150 : flying ? -dt / 420 : -dt / 1500), 0, 1);
    st.happy = clamp(st.happy - dt / 1400, 0, 1);
    if (awake() && st.full < 0.22 && Math.random() < dt / 22 && !D.say) say(pick(['I’m hungry… 🍖', 'Snack? 🥺', 'My tummy’s rumbling', '🍪?']), 2.6);

    think(t);

    // where to go
    if (D.mode === 'tofood' && D.food) { goTo(D.food.x - D.face * 30 * S, D.food.y + 4 * S, 380); }
    if (D.mode === 'toperch' || D.mode === 'perch') {
      if (!D.perch || !D.perch.isConnected) { D.mode = 'fly'; D.perch = null; }
      else {
        const p = perchSpot();
        if (p.r.top < 80 || p.r.top > H - 40 || p.r.right < 0 || p.r.left > W) { D.mode = 'fly'; D.perch = null; D.nextThink = 0; }
        else if (D.mode === 'perch') { D.x = p.x; D.y = p.y; D.vx = D.vy = 0; }
        else goTo(p.x, p.y, 220);
      }
    }

    // move
    if (D.mode !== 'perch' && D.mode !== 'sleep') {
      const dx = D.tx - D.x, dy = D.ty - D.y, d = Math.hypot(dx, dy) || 1;
      const sp = D.max * Math.min(1, d / 140), wx = dx / d * sp, wy = dy / d * sp;
      const acc = D.acc * dt; let ax = wx - D.vx, ay = wy - D.vy; const am = Math.hypot(ax, ay);
      if (am > acc) { ax *= acc / am; ay *= acc / am; }
      D.vx += ax; D.vy += ay; D.x += D.vx * dt; D.y += D.vy * dt;
      if (d < 8) {
        if (D.mode === 'toperch') { D.mode = 'perch'; D.perchUntil = t + rnd(5, 9); const n = cardTitle(D.perch); if (n && Math.random() < 0.35) say(pick([`Comfy up here on ${n}`, `${n} looks fun 👀`, 'Nice view!']), 2.2); }
        else if (D.mode === 'tonest') { D.mode = 'sleep'; D.sleptAt = t; D.vx = D.vy = 0; }
      }
    }
    if (D.mode === 'sleep') {
      const n = nest(); D.x += (n.x - D.x) * Math.min(1, dt * 4); D.y += (n.y - 14 * S - D.y) * Math.min(1, dt * 4);
      if (Math.random() < dt * 0.9) P.push({ k: 'z', x: D.x + 16 * S, y: D.y - 22 * S, vx: rnd(8, 18), vy: rnd(-26, -18), life: 0, max: 2.2, s: rnd(11, 16) * S });
      if (t - D.sleptAt > 20 && st.energy > 0.6 && t - lastInput < 1.5 && !REDUCE) wake();
    }

    // eating
    if (D.food) {
      const f = D.food; f.y += (f.ty - f.y) * Math.min(1, dt * 3);
      if (D.mode === 'tofood' && Math.hypot(D.x + D.face * 30 * S - f.x, D.y - f.y) < 26 * S) { D.mode = 'eat'; D.chomp = 0; D.vx = D.vy = 0; }
      if (D.mode === 'eat') {
        D.chomp += dt; D.mouth = Math.abs(Math.sin(D.chomp * 11));
        if (Math.random() < dt * 14) P.push({ k: 'crumb', x: f.x, y: f.y, vx: rnd(-60, 60), vy: rnd(-90, -20), life: 0, max: 0.7, s: rnd(2, 4) * S });
        if (D.chomp > 1.3) {
          const chilli = f.e === '🌶️'; D.food = null; D.mouth = 0; st.full = clamp(st.full + 0.28, 0, 1); st.happy = clamp(st.happy + 0.08, 0, 1);
          D.mode = 'fly'; D.nextThink = t + 1.5; sfx('coin');
          if (chilli) { say('HOT HOT HOT!! 🔥', 1.6); setTimeout(() => breathe(true), 350); }
          else say(pick(['Nom nom nom!', 'Yum! 😋', 'Delicious!', 'More please!', '*burp* 🔥']), 2);
        }
      }
    }

    // looks: eyes and face
    let lx = ptr.x, ly = ptr.y;
    if (D.food) { lx = D.food.x; ly = D.food.y; }
    else if ((D.mode === 'look') && hoverCard) { const r = hoverCard.getBoundingClientRect(); lx = r.left + r.width / 2; ly = r.top + r.height / 3; }
    else if (D.mode === 'perch' && D.perch) { const r = D.perch.getBoundingClientRect(); lx = r.left + r.width / 2; ly = r.top + r.height / 2; }
    else if (ptr.x < 0 || t - ptr.t > 8) { lx = D.x + D.face * 100; ly = D.y + 10; }
    const ex = lx - (D.x + D.face * 20 * S), ey = ly - (D.y - 18 * S), el = Math.hypot(ex, ey) || 1;
    D.lx += (ex / el - D.lx) * Math.min(1, dt * 8); D.ly += (ey / el - D.ly) * Math.min(1, dt * 8);
    if (D.mode !== 'sleep') {
      if (Math.abs(D.vx) > 30) D.face = Math.sign(D.vx);
      else if (Math.abs(ex) > 30) D.face = Math.sign(ex);
    }
    D.curl += ((D.mode === 'sleep' ? 1 : 0) - D.curl) * Math.min(1, dt * 3);
    D.flap += dt * (D.mode === 'perch' || D.mode === 'sleep' || D.mode === 'eat' ? 0 : 9 + Math.hypot(D.vx, D.vy) / 40);
    D.nextBlink -= dt; if (D.nextBlink < 0) { D.blink = 0.16; D.nextBlink = rnd(2, 5); }
    D.blink = Math.max(0, D.blink - dt); D.happyEyes = Math.max(0, D.happyEyes - dt);

    // little puffs when happy and flying about
    if (awake() && D.mode !== 'eat' && !D.fire && st.happy > 0.55 && st.energy > 0.3 && Math.random() < dt / 70 && !REDUCE) breathe(false);

    // fire
    if (D.fire > 0) {
      D.fire -= dt; D.mouth = Math.max(D.mouth, 0.9);
      const m = mouthPos(), ax = D.lx * D.face < 0.2 ? D.face : D.lx, ay = D.ly, al = Math.hypot(ax, ay) || 1;
      const n = Math.round((D.fireBig ? 160 : 70) * dt) + 1;
      for (let i = 0; i < n; i++) {
        const a = Math.atan2(ay / al, ax / al) + rnd(-0.22, 0.22), sp = rnd(260, D.fireBig ? 520 : 320);
        P.push({ k: 'fire', x: m.x, y: m.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rnd(0.45, D.fireBig ? 0.85 : 0.5), s: rnd(5, 9) * S });
      }
      D.fireTick -= dt;
      if (D.fireBig && D.fireTick <= 0) {                               // toast whatever game card the flame reaches
        D.fireTick = 0.15; const dist = rnd(90, 220) * S;
        const el = document.elementFromPoint(m.x + ax / al * dist, m.y + ay / al * dist), c = el && el.closest && el.closest('.card');
        if (c && !c.classList.contains('kgd-toasty')) { c.classList.add('kgd-toasty'); setTimeout(() => c.classList.remove('kgd-toasty'), 1400); }
      }
      if (D.fire <= 0) { D.fire = 0; D.mouth = 0; }
    }

    // particles
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.life += dt;
      if (p.life >= p.max) { P.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.k === 'fire') { p.vx *= 1 - dt * 1.6; p.vy = p.vy * (1 - dt * 1.6) - 60 * dt; }
      else if (p.k === 'crumb') p.vy += 400 * dt;
      else if (p.k === 'z') p.vx = Math.sin(p.life * 3) * 14;
    }
    if (P.length > 600) P.splice(0, P.length - 600);
    if (D.say && now() > D.say.until) D.say = null;
  }
  function mouthPos() { return { x: D.x + D.face * 38 * S, y: D.y - 7 * S }; }

  // ---------- drawing ----------
  const COL = { body: '#6fdc9f', dark: '#3fae74', deep: '#2b8a5a', belly: '#fff0b8', wing: '#ffb4d0', wingD: '#f08bb4', horn: '#fff6dc', eye: '#1d1b3a', cheek: 'rgba(255,110,150,.55)' };
  function ell(x, y, rx, ry, fill, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); }
  function wing(px, py, a, fill, edge, sc) {
    g.save(); g.translate(px, py); g.rotate(a); g.scale(sc, sc);
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-6, -26, -16, -38); g.quadraticCurveTo(-22, -28, -34, -30);
    g.quadraticCurveTo(-30, -20, -36, -12); g.quadraticCurveTo(-20, -8, 0, 0); g.closePath();
    g.fillStyle = fill; g.fill(); g.lineWidth = 2; g.strokeStyle = edge; g.stroke();
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-16, -38); g.moveTo(-2, -2); g.lineTo(-30, -22); g.strokeStyle = edge; g.lineWidth = 1.5; g.stroke();
    g.restore();
  }
  function drawNest(x, y) {
    g.save(); g.translate(x, y); g.scale(S, S);
    ell(0, 4, 56, 15, '#6b4226'); ell(0, -2, 50, 11, '#8a5a34');
    g.strokeStyle = '#a8743f'; g.lineWidth = 2;
    for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * 11 - 6, 8); g.quadraticCurveTo(i * 11, -6, i * 11 + 8, 6); g.stroke(); }
    ell(0, -6, 38, 7, '#ffd6e6');
    g.restore();
  }
  function drawDragon(t) {
    const c = D.curl, fly = D.mode !== 'perch' && D.mode !== 'sleep' && D.mode !== 'eat';
    const bob = fly ? Math.sin(t * 3.2) * 3 : c * Math.sin(t * 1.4) * 1.2;  // breathing while asleep
    g.save(); g.translate(D.x, D.y + bob * S); g.scale(S * D.face, S);
    g.rotate(clamp(D.vy / 1400, -0.2, 0.2) * (fly ? 1 : 0));

    // tail (wraps round the body when asleep)
    const wag = Math.sin(t * (fly ? 6 : 2)) * (6 - c * 5);
    const ex = -58 + c * 50, ey = -10 + wag + c * 26;
    g.beginPath(); g.moveTo(-14, 2); g.bezierCurveTo(-40 + c * 6, 24 + c * 8, -50 + c * 40, -4 + c * 30, ex, ey);
    g.lineWidth = 9; g.lineCap = 'round'; g.strokeStyle = COL.body; g.stroke();
    g.save(); g.translate(ex, ey); g.rotate(-0.6 + c * 2.2 + wag * 0.02);
    g.beginPath(); g.moveTo(0, -1); g.lineTo(-11, -9); g.lineTo(-7, 2); g.lineTo(-11, 10); g.closePath(); g.fillStyle = COL.wingD; g.fill(); g.restore();

    // back wing
    const fa = fly ? Math.sin(D.flap) * 0.75 : 0.35 + c * 0.4;
    wing(-4, -12, fa - 0.15, COL.wingD, COL.deep, 1 - c * 0.35);
    // legs
    if (c < 0.5) {
      const tuck = fly ? 3 : 0;
      ell(-9, 16 - tuck, 6, 5, COL.dark); ell(10, 16 - tuck, 6, 5, COL.dark);
      if (!fly) { ell(-6, 20, 4, 2, COL.horn); ell(13, 20, 4, 2, COL.horn); }
    }
    // spikes
    g.fillStyle = COL.dark;
    [[-15, -12, -0.7], [-6, -17, -0.25], [4, -18, 0.15]].forEach(([x, y, r]) => { g.save(); g.translate(x, y); g.rotate(r); g.beginPath(); g.moveTo(-4, 2); g.lineTo(0, -7); g.lineTo(4, 2); g.fill(); g.restore(); });
    // body + belly
    ell(0, 0, 22 + c * 2, 18 - c * 1, COL.body); ell(7, 5, 12, 11, COL.belly);
    g.strokeStyle = 'rgba(200,160,80,.45)'; g.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(0 + i, -2 + i * 5); g.quadraticCurveTo(7, 0 + i * 5, 14 - i, -2 + i * 5); g.stroke(); }

    // head
    g.save(); g.translate(18 - c * 2, -14 + c * 9);
    const tilt = c > 0.5 ? 0.35 : clamp(D.ly * 0.35, -0.3, 0.35);
    g.rotate(tilt);
    // horns
    g.fillStyle = COL.horn;
    g.beginPath(); g.moveTo(-9, -9); g.quadraticCurveTo(-17, -18, -15, -26); g.quadraticCurveTo(-8, -18, -3, -12); g.fill();
    g.beginPath(); g.moveTo(-2, -12); g.quadraticCurveTo(-4, -22, 1, -29); g.quadraticCurveTo(4, -20, 5, -13); g.fill();
    ell(0, 0, 15, 14, COL.body); ell(12, 4, 11, 8.5, COL.body);
    ell(19, 1, 1.3, 1.1, COL.deep); ell(15.5, 0, 1.3, 1.1, COL.deep);                    // nostrils
    ell(8, 7, 4, 2.6, COL.cheek);                                                     // blush
    // mouth
    if (D.mouth > 0.05) {
      ell(15, 8.5, 5.5, 1 + 4.5 * D.mouth, '#5a1e3a'); ell(15, 9 + 3 * D.mouth, 3.2, 1.6 * D.mouth, '#ff7fa8');
    } else {
      g.beginPath(); g.moveTo(11, 8); g.quadraticCurveTo(15, 11, 20, 7.5); g.strokeStyle = COL.deep; g.lineWidth = 1.4; g.stroke();
    }
    // eye
    const shut = c > 0.5, happy = D.happyEyes > 0 && !shut;
    if (shut || happy) {
      g.beginPath(); g.lineWidth = 2; g.strokeStyle = COL.eye;
      if (shut) { g.moveTo(-3, -2); g.quadraticCurveTo(2, 2, 7, -2); } else { g.moveTo(-3, -1); g.quadraticCurveTo(2, -7, 7, -1); }
      g.stroke();
    } else {
      const bl = D.blink > 0 ? 0.15 : 1;
      ell(2, -3, 6, 7 * bl, '#fff');
      if (bl > 0.5) {
        const px = 2 + clamp(D.lx * D.face, -1, 1) * 2.3, py = -3 + clamp(D.ly, -1, 1) * 2.6;
        ell(px, py, 3.5, 3.9, COL.eye); ell(px - 1.2, py - 1.4, 1.3, 1.3, '#fff');
      }
    }
    g.restore();

    // front wing
    wing(2, -10, fly ? Math.sin(D.flap + 0.4) * 0.8 - 0.1 : 0.25 + c * 0.5, COL.wing, COL.deep, 1.05 - c * 0.4);
    g.restore();
  }
  function heart(x, y, s, a) {
    g.save(); g.globalAlpha = a; g.translate(x, y); g.scale(s / 10, s / 10); g.fillStyle = '#ff6fa8';
    g.beginPath(); g.moveTo(0, 3); g.bezierCurveTo(-8, -3, -4, -10, 0, -5); g.bezierCurveTo(4, -10, 8, -3, 0, 3); g.fill(); g.restore();
  }
  function bubble(text) {
    g.save(); g.font = `700 ${Math.round(13 * Math.max(S, 0.85))}px Fredoka, system-ui, sans-serif`;
    const w = g.measureText(text).width + 18, h = 26, x = clamp(D.x - w / 2, 6, W - w - 6);
    let y = D.y - 58 * S - h; if (y < 64) y = D.y + 40 * S;
    g.fillStyle = 'rgba(255,255,255,.96)'; g.strokeStyle = '#2b8a5a'; g.lineWidth = 2;
    g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 12) : g.rect(x, y, w, h); g.fill(); g.stroke();
    g.fillStyle = '#1b0f2c'; g.textBaseline = 'middle'; g.fillText(text, x + 9, y + h / 2 + 1); g.restore();
  }
  function draw(t) {
    g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    if (D.mode === 'sleep' || D.mode === 'tonest') { const n = nest(); g.globalAlpha = D.mode === 'sleep' ? 1 : 0.75; drawNest(n.x, n.y); g.globalAlpha = 1; }
    if (D.food) { g.save(); g.font = `${Math.round(30 * S)}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(D.food.e, D.food.x, D.food.y + Math.sin(t * 4) * 3); g.restore(); }
    drawDragon(t);
    // particles
    for (const p of P) {
      const a = 1 - p.life / p.max;
      if (p.k === 'fire') {
        const u = p.life / p.max, r = p.s * (1 + u * 2.2);
        g.globalCompositeOperation = u < 0.65 ? 'lighter' : 'source-over';
        g.fillStyle = u < 0.2 ? `rgba(255,246,176,${a})` : u < 0.45 ? `rgba(255,180,58,${a})` : u < 0.65 ? `rgba(255,90,42,${a * 0.9})` : `rgba(70,64,80,${a * 0.5})`;
        g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
      } else if (p.k === 'heart') heart(p.x, p.y, p.s, a);
      else if (p.k === 'z') { g.globalAlpha = a; g.fillStyle = '#c9e7ff'; g.font = `800 ${Math.round(p.s)}px Fredoka, system-ui, sans-serif`; g.fillText('z', p.x, p.y); g.globalAlpha = 1; }
      else if (p.k === 'crumb') { g.globalAlpha = a; g.fillStyle = '#d9a45a'; g.fillRect(p.x, p.y, p.s, p.s); g.globalAlpha = 1; }
    }
    g.globalCompositeOperation = 'source-over';
    if (D.say) bubble(D.say.text);
  }

  // ---------- loop ----------
  function loop(ms) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const t = ms / 1000, dt = Math.min(0.05, t - (last || t)); last = t; frame++;
    if (document.hidden) return;
    if (D.mode === 'sleep' && !P.length && frame % 3) { step(dt, now()); return; }   // asleep: draw at ~20 fps
    step(dt, now()); draw(t);
    const hw = 84 * S, hh = 66 * S;
    hit.style.transform = `translate(${Math.round(D.x - hw / 2)}px, ${Math.round(D.y - hh / 2 - 4 * S)}px)`;
    if (D.menuOpen) placeMenu();
  }
  function on() {
    set('kg-dragon', 'on'); if (running) return;
    resize();
    if (!cv.isConnected) document.body.append(cv, hit, menu);
    cv.style.display = hit.style.display = '';
    running = true; last = 0;
    // fly in from the right, or start asleep in the nest if it's late or he's worn out
    const hr = new Date().getHours();
    if (REDUCE || st.energy < 0.15 || hr >= 23 || hr < 6) { const n = nest(); D.x = n.x; D.y = n.y - 14 * S; D.mode = 'sleep'; D.sleptAt = now(); }
    else {
      D.x = W + 60; D.y = rnd(140, Math.max(160, H * 0.45)); D.mode = 'fly'; goTo(W * rnd(0.55, 0.8), D.y + rnd(-30, 40), 260); D.nextThink = now() + 3;
      setTimeout(() => say(st.first ? 'Hi! I’m Toastie 🔥 ' + (TOUCH ? 'Tap me!' : 'Click me!') : pick(['Hello again!', 'You’re back! 💗', 'What are we playing?', 'Hi!']), 3), 900);
    }
    raf = requestAnimationFrame(loop); footBtn();
  }
  function off(byUser) {
    running = false; cancelAnimationFrame(raf); closeMenu();
    cv.style.display = hit.style.display = 'none';
    if (byUser) set('kg-dragon', 'off');
    footBtn();
  }
  // footer switch: hide him, or bring him back
  function footBtn() {
    const f = document.querySelector('footer'); if (!f) return;
    let b = document.getElementById('kgdToggle');
    if (!b) { const p = document.createElement('p'); b = document.createElement('button'); b.type = 'button'; b.id = 'kgdToggle'; b.className = 'nt';
      b.onclick = () => running ? off(true) : on(); p.append('Toastie the dragon lives on this page. ', b); f.insertBefore(p, f.lastElementChild); }
    b.textContent = running ? '🐉 Hide Toastie' : '🐉 Bring Toastie back';
  }

  window.KGDragon = { on, off: () => off(true), feed, fire: () => breathe(true), pet, sleep, wake, state: D, pet_state: st };
  const start = () => { if (get('kg-dragon') === 'off') { footBtn(); return; } on(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
