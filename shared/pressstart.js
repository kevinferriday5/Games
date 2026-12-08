/* PRESS START on the Kevarcade homepage: every press makes a noise and does something silly at random
 * (coin drop, earthquake, tape loading, dizzy joystick, fake GAME OVER, invaders to zap, confetti, card hop),
 * and often offers the Game-o-matic, a slot machine that picks a game for you.
 * Needs #pressStart in the page; uses SECTIONS (homepage games), KGSfx (sounds) and KGGuide (Joy) if present.
 * Press count is kept in localStorage 'kg-presses' just for the joke labels.
 */
(function () {
  const btn = document.getElementById('pressStart'); if (!btn) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sfx = (n, a) => { if (window.KGSfx) KGSfx.play(n, a); };
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const games = () => { try { return SECTIONS.flatMap(s => s.games); } catch (e) { return []; } };

  const css = document.createElement('style');
  css.textContent = `
  #pressStart { font: inherit; color: inherit; letter-spacing: inherit; text-shadow: inherit; background: none; border: 0; padding: 6px 12px; margin: -6px -12px;
    cursor: pointer; border-radius: 8px; transition: transform .08s, background .15s; }
  #pressStart:hover, #pressStart:focus-visible { background: rgba(30, 8, 2, .35); outline: none; transform: scale(1.04); }
  #pressStart:active { transform: scale(.94) translateY(2px); }
  .ps-toast { position: fixed; left: 50%; bottom: 22px; transform: translate(-50%, 30px); opacity: 0; z-index: 9000; transition: opacity .25s, transform .25s;
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: center; max-width: min(560px, calc(100vw - 24px));
    background: #1b0a26; color: #ffe9c4; border: 2px solid #ffd23f; border-radius: 14px; padding: 10px 12px 10px 16px; box-shadow: 0 10px 30px rgba(0,0,0,.5);
    font: 600 .92rem system-ui, sans-serif; }
  .ps-toast.on { opacity: 1; transform: translate(-50%, 0); }
  .ps-toast button { font: 700 .85rem system-ui, sans-serif; border-radius: 999px; padding: 7px 13px; cursor: pointer; border: 2px solid #ffd23f; background: #ffd23f; color: #2a1d00; }
  .ps-toast button.x { background: none; color: #ffe9c4; border-color: transparent; padding: 4px 8px; }
  .ps-coin { position: fixed; z-index: 9001; font-size: 2rem; pointer-events: none; animation: ps-drop .9s cubic-bezier(.5, 0, .7, 1) forwards; }
  @keyframes ps-drop { 0% { transform: translateY(var(--from)) rotateY(0); } 60% { transform: translateY(0) rotateY(720deg); } 72% { transform: translateY(-26px) rotateY(800deg); }
    84% { transform: translateY(0) rotateY(900deg); } 92% { transform: translateY(-8px); } 100% { transform: translateY(0) scale(.2); opacity: 0; } }
  .ps-quake { animation: ps-quake .08s linear 10; }
  @keyframes ps-quake { 0% { transform: translate(0, 0) rotate(0); } 25% { transform: translate(-7px, 3px) rotate(-.6deg); } 50% { transform: translate(6px, -4px) rotate(.5deg); } 75% { transform: translate(-4px, -2px) rotate(-.3deg); } }
  .ps-crt { position: fixed; inset: 0; z-index: 9000; pointer-events: none; border: 22px solid #000; animation: ps-load .12s steps(1) infinite;
    background: repeating-linear-gradient(0deg, rgba(0,0,0,.28) 0 2px, transparent 2px 4px); mix-blend-mode: normal; }
  .ps-crt::after { content: 'LOADING…'; position: absolute; left: 50%; top: 40%; transform: translateX(-50%); font: 400 clamp(1rem, 4vw, 2rem) 'Press Start 2P', monospace; color: #fff; text-shadow: 3px 3px 0 #000; }
  @keyframes ps-load { 0% { border-color: #00c8ff; } 25% { border-color: #ffd800; } 50% { border-color: #ff2a2a; } 75% { border-color: #20e020; } }
  .ps-green { filter: sepia(1) hue-rotate(60deg) saturate(2.5) contrast(1.2); transition: filter .3s; }
  .ps-spin { animation: ps-spin 1.1s cubic-bezier(.3, 1.4, .5, 1); transform-origin: 50% 65%; }
  @keyframes ps-spin { to { transform: rotate(1080deg) scale(1); } 50% { transform: rotate(540deg) scale(1.6); } }
  .ps-wob { display: inline-block; animation: ps-wob .9s cubic-bezier(.3, 1.5, .5, 1); }
  @keyframes ps-wob { 20% { transform: scale(1.12, .86) rotate(-3deg); } 45% { transform: scale(.94, 1.1) rotate(2deg); } 70% { transform: scale(1.04, .97) rotate(-1deg); } }
  .ps-over { position: fixed; inset: 0; z-index: 9002; background: rgba(0, 0, 0, .86); display: grid; place-items: center; text-align: center; cursor: pointer;
    font-family: 'Press Start 2P', monospace; color: #ff3b3b; opacity: 0; transition: opacity .3s; }
  .ps-over.on { opacity: 1; }
  .ps-over .big { font-size: clamp(1.8rem, 8vw, 4.5rem); text-shadow: 4px 4px 0 #400; }
  .ps-over .small { margin-top: 26px; font-size: clamp(.8rem, 2.6vw, 1.3rem); color: #ffe066; min-height: 1.5em; line-height: 1.6; }
  .ps-inv { position: fixed; z-index: 9001; font-size: 2.1rem; cursor: crosshair; user-select: none; transition: left .12s steps(2), top .3s; filter: drop-shadow(0 3px 0 rgba(0,0,0,.4)); }
  .ps-inv.dead { pointer-events: none; animation: ps-pop .4s forwards; }
  @keyframes ps-pop { to { transform: scale(2.2); opacity: 0; } }
  .ps-pts { position: fixed; z-index: 9002; pointer-events: none; font: 400 .8rem 'Press Start 2P', monospace; color: #ffe066; text-shadow: 2px 2px 0 #000; animation: ps-up .8s forwards; }
  @keyframes ps-up { to { transform: translateY(-40px); opacity: 0; } }
  .ps-bit { position: fixed; z-index: 9001; width: 9px; height: 9px; pointer-events: none; animation: ps-bit 1.3s cubic-bezier(.2, .7, .4, 1) forwards; }
  @keyframes ps-bit { to { transform: translate(var(--dx), var(--dy)) rotate(var(--r)); opacity: 0; } }
  .ps-hop { animation: ps-hop .55s cubic-bezier(.3, 1.6, .6, 1) both; }
  @keyframes ps-hop { 40% { transform: translateY(-26px) rotate(var(--r, -3deg)); } }
  .ps-slot-back { position: fixed; inset: 0; z-index: 9003; background: rgba(10, 2, 16, .78); display: grid; place-items: center; padding: 16px; }
  .ps-slot { width: min(420px, 100%); background: linear-gradient(180deg, #5b2a86, #2a1046); border: 4px solid #ffd23f; border-radius: 22px; padding: 16px 18px 18px;
    box-shadow: 0 0 0 4px #7a1d4a, 0 20px 60px rgba(0,0,0,.6); color: #ffe9c4; text-align: center; position: relative; font-family: system-ui, sans-serif; }
  .ps-slot h2 { margin: 0 0 12px; font: 400 clamp(1rem, 4vw, 1.3rem) 'Press Start 2P', monospace; color: #ffd23f; text-shadow: 3px 3px 0 #7a1d4a; }
  .ps-slot .lights { position: absolute; inset: 6px; border-radius: 16px; pointer-events: none; border: 3px dotted #ffe066; animation: ps-lights .5s steps(2) infinite; }
  @keyframes ps-lights { 50% { border-color: #ff5a3c; } }
  .ps-win { background: #0d0614; border-radius: 12px; overflow: hidden; border: 3px solid #1a0830; box-shadow: inset 0 0 18px rgba(0,0,0,.9); }
  .ps-win img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: cover; background: #2a1046; }
  .ps-win .nm { padding: 10px 8px; font: 800 1.15rem system-ui, sans-serif; color: #fff; }
  .ps-slot.spinning .ps-win img { filter: blur(1.5px) brightness(.9); }
  .ps-slot.won .ps-win { box-shadow: 0 0 0 3px #ffd23f, 0 0 30px #ffd23f; }
  .ps-slot .bl { margin: 10px 2px 0; font-size: .9rem; line-height: 1.4; min-height: 2.8em; color: #f3dcff; }
  .ps-slot .row { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 12px; }
  .ps-slot .row a, .ps-slot .row button { font: 700 .92rem system-ui, sans-serif; border-radius: 999px; padding: 9px 15px; cursor: pointer; text-decoration: none;
    border: 2px solid #ffd23f; background: transparent; color: #ffe9c4; }
  .ps-slot .row .go { background: #ffd23f; color: #2a1d00; box-shadow: 0 4px 0 #a07a00; }
  .ps-slot .row [disabled] { opacity: .4; cursor: default; }
  .ps-slot .cl { position: absolute; top: 8px; right: 10px; background: none; border: 0; color: #ffe9c4; font-size: 1.2rem; cursor: pointer; z-index: 1; }
  @media (prefers-reduced-motion: reduce) { .ps-quake, .ps-spin, .ps-wob, .ps-hop, .ps-slot .lights, .ps-crt { animation: none !important; } }`;
  document.head.appendChild(css);

  // ---- the button's label gets cheekier the more you press it
  let presses = 0; try { presses = +localStorage.getItem('kg-presses') || 0; } catch (e) { }
  const LINES = ['PRESS IT AGAIN', 'OOH, AGAIN!', 'THAT TICKLES', 'STOP IT, I’M SHY', 'FINE. ONE MORE', 'YOU LOVE THIS', 'PRESS HARDER', 'I’M TELLING KEV', 'NEARLY THERE', 'THERE’S NO END'];
  let labelTimer = 0;
  function label() {
    const t = presses > LINES.length && presses % 3 === 0 ? `PRESSED ${presses} TIMES` : LINES[(presses - 1) % LINES.length];
    btn.innerHTML = esc(t) + ' <b>▶</b>';
    clearTimeout(labelTimer); labelTimer = setTimeout(() => { btn.innerHTML = 'PRESS START <b>▶</b>'; }, 3500);
  }

  // ---- toast: a joke line, with the offer to pick a game
  let toastEl = null, toastTimer = 0;
  function toast(msg, offer = true, ms = 6000) {
    if (toastEl) toastEl.remove();
    const t = toastEl = document.createElement('div'); t.className = 'ps-toast'; t.setAttribute('role', 'status');
    t.innerHTML = `<span>${msg}</span>${offer ? '<button type="button" class="pick">🎰 Pick me a game</button>' : ''}<button type="button" class="x" aria-label="Close">✕</button>`;
    document.body.appendChild(t); requestAnimationFrame(() => t.classList.add('on'));
    const close = () => { t.classList.remove('on'); setTimeout(() => t.remove(), 300); if (toastEl === t) toastEl = null; };
    t.querySelector('.x').onclick = close;
    const p = t.querySelector('.pick'); if (p) p.onclick = () => { close(); slots(); };
    clearTimeout(toastTimer); toastTimer = setTimeout(close, ms);
  }
  const btnBox = () => btn.getBoundingClientRect();

  // ---- the gags
  const GAGS = {
    coin() {
      sfx('coindrop'); const r = btnBox(), c = document.createElement('span');
      c.className = 'ps-coin'; c.textContent = '🪙'; c.style.left = (r.left + r.width / 2 - 16) + 'px'; c.style.top = (r.top - 34) + 'px';
      c.style.setProperty('--from', -(r.top + 60) + 'px'); document.body.appendChild(c); setTimeout(() => c.remove(), 950);
      setTimeout(() => { btn.innerHTML = 'CREDIT 01 <b>▶</b>'; }, 800);
      toast('Clunk! <b>CREDIT 01</b>. Player 1, you’re up.');
    },
    quake() {
      sfx('rumble'); const els = [document.querySelector('header'), document.getElementById('list')].filter(Boolean);
      els.forEach(e => { e.classList.remove('ps-quake'); void e.offsetWidth; e.classList.add('ps-quake'); setTimeout(() => e.classList.remove('ps-quake'), 900); });
      toast(rnd(['Easy, tiger! You’ll tip the cabinet over.', 'Whoa. Someone kicked the machine again.', 'TILT! Mind the cabinet.']));
    },
    tape() {
      sfx('tape'); const o = document.createElement('div'); o.className = 'ps-crt'; document.body.appendChild(o);
      document.documentElement.classList.add('ps-green');
      setTimeout(() => { o.remove(); document.documentElement.classList.remove('ps-green'); }, 2300);
      toast('Loading from tape… only 4 more minutes. Don’t touch the volume knob.', true, 7000);
    },
    spin() {
      sfx('swoosh'); const j = document.getElementById('waggle'), w = document.querySelector('h1.logo .word');
      if (j) { j.classList.remove('ps-spin'); void j.getBoundingClientRect(); j.classList.add('ps-spin'); setTimeout(() => j.classList.remove('ps-spin'), 1150); }
      if (w) { w.classList.remove('ps-wob'); void w.offsetWidth; w.classList.add('ps-wob'); setTimeout(() => w.classList.remove('ps-wob'), 1000); }
      toast(rnd(['Wheeee! The joystick’s dizzy now.', 'Do a barrel roll! (It did three.)', 'Round and round she goes…']));
    },
    gameover() {
      sfx('gameover');
      const o = document.createElement('div'); o.className = 'ps-over';
      o.innerHTML = '<div><div class="big">GAME OVER</div><div class="small"></div></div>'; document.body.appendChild(o);
      requestAnimationFrame(() => o.classList.add('on'));
      const small = o.querySelector('.small'); let n = 9, done = false, timer = 0;
      const end = () => { if (done) return; done = true; clearTimeout(timer); sfx('tada'); small.innerHTML = 'Only joking!<br>It’s free play here. 🎉';
        o.querySelector('.big').style.color = '#46e0ff'; o.querySelector('.big').textContent = 'CONTINUE!';
        setTimeout(() => { o.classList.remove('on'); setTimeout(() => o.remove(), 300); toast('Phew. That was close. Have another go at something.'); }, 1400); };
      const count = () => { if (done) return; small.textContent = 'CONTINUE? ' + n; sfx('slot'); if (n-- <= 0) return end(); timer = setTimeout(count, n > 4 ? 260 : 180); };
      timer = setTimeout(count, 1100); o.onclick = end;
    },
    invaders() {
      const n = Math.max(4, Math.min(8, Math.floor(innerWidth / 160))), list = [];
      let score = 0, step = 0, dx = 1, row = 70, gone = 0;
      for (let i = 0; i < n; i++) {
        const e = document.createElement('span'); e.className = 'ps-inv'; e.textContent = rnd(['👾', '👾', '👽', '🛸']);
        e.style.left = (14 + i * 56) + 'px'; e.style.top = row + 'px'; e.setAttribute('role', 'button'); e.setAttribute('aria-label', 'Zap the invader');
        e.addEventListener('pointerdown', ev => {
          ev.preventDefault(); if (e.classList.contains('dead')) return;
          e.classList.add('dead'); sfx('zap'); score += 100; gone++;
          const p = document.createElement('span'); p.className = 'ps-pts'; p.textContent = '+100'; p.style.left = ev.clientX + 'px'; p.style.top = ev.clientY + 'px';
          document.body.appendChild(p); setTimeout(() => p.remove(), 800); setTimeout(() => e.remove(), 400);
          toast(`Zap them! Score: <b>${score}</b>`, false, 9000);
          if (gone === n) finish(true);
        });
        document.body.appendChild(e); list.push({ e, x: 14 + i * 56 });
      }
      toast('Invaders! Click or tap them to zap them. 👾', false, 9000);
      let finished = false;
      const iv = setInterval(() => {
        sfx('march', step++);
        const live = list.filter(o => !o.e.classList.contains('dead'));
        const maxX = Math.max(...live.map(o => o.x)), minX = Math.min(...live.map(o => o.x));
        if ((dx > 0 && maxX + 60 > innerWidth) || (dx < 0 && minX < 10)) { dx = -dx; row += 40; live.forEach(o => { o.e.style.top = row + 'px'; }); }
        else live.forEach(o => { o.x += dx * 26; o.e.style.left = o.x + 'px'; });
        if (row > innerHeight * 0.6 || step > 70) finish(false);
      }, 330);
      function finish(all) {
        if (finished) return; finished = true; clearInterval(iv);
        list.forEach(o => { if (!o.e.classList.contains('dead')) { o.e.classList.add('dead'); setTimeout(() => o.e.remove(), 400); } });
        const day = new Date().toLocaleDateString('en-GB', { weekday: 'long' });
        if (all) { sfx('tada'); toast(`All zapped! <b>${score}</b> points. Earth is safe this ${day}.`); }
        else toast(score ? `They got away, but you scored <b>${score}</b>. Not bad for a ${day}.` : 'The invaders landed. They just want to play games too.');
      }
    },
    confetti() {
      sfx('tada'); const r = btnBox(), cols = ['#ffd23f', '#46e0ff', '#ff2d4a', '#4be37a', '#ff9a1f', '#c77dff'];
      for (let i = 0; i < (still ? 0 : 70); i++) {
        const b = document.createElement('span'); b.className = 'ps-bit'; b.style.background = rnd(cols);
        b.style.left = (r.left + r.width / 2) + 'px'; b.style.top = (r.top + r.height / 2) + 'px';
        const a = Math.random() * Math.PI * 2, d = 80 + Math.random() * 260;
        b.style.setProperty('--dx', (Math.cos(a) * d).toFixed(0) + 'px'); b.style.setProperty('--dy', (Math.sin(a) * d * 0.7 + 120).toFixed(0) + 'px');
        b.style.setProperty('--r', (Math.random() * 720 - 360).toFixed(0) + 'deg');
        document.body.appendChild(b); setTimeout(() => b.remove(), 1350);
      }
      toast(rnd(['🏆 Achievement unlocked: <b>Pressed Start</b>.', '🏆 Achievement unlocked: <b>Button Masher</b>.', '🏆 New record! Most confetti in one click.']));
    },
    hop() {
      const cards = [...document.querySelectorAll('.card')].filter(c => { const r = c.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
      cards.forEach((c, i) => { c.classList.remove('ps-hop'); void c.offsetWidth; c.style.setProperty('--r', (i % 2 ? 3 : -3) + 'deg'); c.style.animationDelay = (i * 60) + 'ms'; c.classList.add('ps-hop');
        setTimeout(() => { c.classList.remove('ps-hop'); c.style.animationDelay = ''; }, 700 + i * 60); });
      sfx('boing'); setTimeout(() => sfx('boing'), 260);
      toast(cards.length ? 'Everybody jump! The games are excited to see you.' : 'Boing! (The games are just below. Scroll down and they’ll jump too.)');
    },
  };

  // ---- the Game-o-matic: spins through the games and stops on one for you
  let lastPick = '';
  function slots() {
    const all = games(); if (!all.length) return;
    document.querySelectorAll('.ps-slot-back').forEach(x => x.remove());
    const back = document.createElement('div'); back.className = 'ps-slot-back';
    back.innerHTML = `<div class="ps-slot" role="dialog" aria-label="Game-o-matic"><div class="lights"></div><button type="button" class="cl" aria-label="Close">✕</button>
      <h2>🎰 GAME-O-MATIC</h2><div class="ps-win"><img alt=""><div class="nm"></div></div><p class="bl">Spinning…</p>
      <div class="row"><a class="go" href="#" aria-disabled="true">▶ Play it</a><button type="button" class="again" disabled>🎰 Spin again</button>${window.KGGuide ? '<button type="button" class="joy">🕹️ Ask Joy</button>' : ''}</div></div>`;
    document.body.appendChild(back);
    const box = back.querySelector('.ps-slot'), img = back.querySelector('img'), nm = back.querySelector('.nm'), bl = back.querySelector('.bl'),
      go = back.querySelector('.go'), again = back.querySelector('.again');
    const close = () => { stop = true; back.remove(); document.removeEventListener('keydown', key, true); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', key, true);
    back.addEventListener('click', e => { if (e.target === back) close(); });
    back.querySelector('.cl').onclick = close;
    const j = back.querySelector('.joy'); if (j) j.onclick = () => { close(); KGGuide.open(); };
    let stop = false;
    const show = g => { img.src = '/thumbs/' + g.id + '.jpg'; nm.textContent = g.emoji + ' ' + g.title; };
    function spin() {
      box.classList.add('spinning'); box.classList.remove('won'); again.disabled = true; go.setAttribute('aria-disabled', 'true'); go.href = '#'; bl.textContent = 'Spinning…';
      const pool = all.filter(g => g.id !== lastPick), pick = rnd(pool); lastPick = pick.id;
      let i = Math.floor(Math.random() * all.length), wait = 45; const t0 = performance.now(), len = still ? 700 : 2300;
      const tickOnce = () => {
        if (stop) return;
        const el = performance.now() - t0;
        if (el >= len) { show(pick); land(pick); return; }
        i = (i + 1) % all.length; show(all[i]); sfx('slot');
        wait = 45 + Math.pow(el / len, 2.2) * 330; setTimeout(tickOnce, wait);
      };
      tickOnce();
    }
    function land(g) {
      box.classList.remove('spinning'); box.classList.add('won'); sfx('jackpot');
      bl.innerHTML = `<b>${esc(rnd(['Tonight you’re playing', 'The machine has spoken', 'Jackpot! Off you go to', 'Your next obsession']))}: ${esc(g.title)}</b>${g.blurb ? '<br>' + esc(g.blurb.length > 120 ? g.blurb.slice(0, 118).replace(/\s+\S*$/, '') + '…' : g.blurb) : ''}`;
      go.href = '/' + g.id + '/'; go.removeAttribute('aria-disabled'); again.disabled = false; go.focus({ preventScroll: true });
    }
    go.addEventListener('click', e => { if (go.getAttribute('aria-disabled')) e.preventDefault(); });
    again.onclick = spin;
    spin();
  }

  // ---- pressing
  let last = '', session = 0;
  btn.addEventListener('click', () => {
    presses++; session++; try { localStorage.setItem('kg-presses', String(presses)); } catch (e) { }
    label();
    if (session === 3 || (session > 3 && Math.random() < 0.25)) { sfx('coin'); return slots(); }
    const keys = Object.keys(GAGS).filter(k => k !== last && !(k === 'invaders' && document.querySelector('.ps-inv')));
    last = rnd(keys); GAGS[last]();
  });
  window.KGPress = { GAGS, slots };   // for testing
})();
