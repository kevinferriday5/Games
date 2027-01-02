/* Kevarcade: anonymous play-time counter for game pages.
 *
 * Works out the game from the address (/<game>/), and every 30 seconds tells the server how many seconds
 * the player was actively playing (tab visible and some input in the last 3 minutes). It uses the same
 * random browser ID as the high scores; no names or personal details are sent.
 * Players can switch it off from the homepage footer ("Don't count my plays"), which sets kg-notrack.
 * Loaded by /shared/scoreboard.js automatically, or with <script src="/shared/tracker.js" defer></script>.
 */
(function () {
  if (window.KGTrack) return;
  const m = location.pathname.match(/^\/([a-z0-9][a-z0-9-]{0,39})\/(?:index\.html)?$/);
  if (!m || ['admin', 'shared', 'brand', 'thumbs'].includes(m[1])) return;
  const game = m[1];

  // ---- "Updated since you last played": a one-off note inside the game for returning players (from /shared/updates.js)
  (function updNote() {
    let lastPlayed = 0, seen = 0;
    try {
      const r = (JSON.parse(localStorage.getItem('kg-recent') || '[]') || []).find(x => x && x.g === game); lastPlayed = r ? r.t : 0;
      seen = +localStorage.getItem('kg-upd-seen-' + game) || 0;
    } catch (e) { }
    if (!lastPlayed) return;                       // first visit: nothing to compare with
    const sc = document.createElement('script'); sc.src = '/shared/updates.js?v=131';
    sc.onload = () => {
      const list = window.KGUpdates ? KGUpdates.forGame(game) : [], since = Math.max(lastPlayed, seen);
      const fresh = list.filter(u => KGUpdates.time(u.when) > since && Date.now() - KGUpdates.time(u.when) < 30 * 864e5).slice(0, 3);
      if (!fresh.length) return;
      try { localStorage.setItem('kg-upd-seen-' + game, String(Date.now())); } catch (e) { }
      const show = () => {
        if (!document.body) return void document.addEventListener('DOMContentLoaded', show, { once: true });
        const host = document.createElement('div'); host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483001';
        const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
        const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        root.innerHTML = `<style>.b{position:fixed;left:50%;top:14px;transform:translateX(-50%);width:min(420px,calc(100vw - 24px));box-sizing:border-box;background:#10182b;color:#e8f2ff;
          border:2px solid #46b8ff;border-radius:16px;padding:12px 14px;box-shadow:0 12px 40px rgba(0,0,0,.6);font:500 14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
          h3{margin:0 0 6px;font-size:15px;color:#9fdcff} b{color:#fff} ul{margin:4px 0 8px;padding-left:18px} li{margin:1px 0;color:#cfe2f7}
          button{float:right;font:700 13px system-ui,sans-serif;border-radius:999px;padding:6px 14px;cursor:pointer;border:0;background:#46b8ff;color:#04203a}</style>
          <div class="b" role="status"><h3>🔄 Updated since you last played</h3>${fresh.map(u => `<b>${u.kind === 'fix' ? '🛠️ ' : ''}${esc(u.title)}</b><ul>${(u.notes || []).map(n => `<li>${esc(n)}</li>`).join('')}</ul>`).join('')}<button>Got it</button></div>`;
        const close = () => host.remove();
        root.querySelector('button').onclick = close;
        ['keydown', 'pointerdown', 'mousedown', 'click', 'touchstart'].forEach(t => root.querySelector('.b').addEventListener(t, e => e.stopPropagation()));
        document.body.appendChild(host); setTimeout(close, 15000);
      };
      show();
    };
    (document.head || document.documentElement).appendChild(sc);
  })();

  // ---- Recently played (for the homepage "Carry on" strip; kept even when play counting is off, it never leaves the browser)
  const noteRecent = () => {
    try {
      const L = (JSON.parse(localStorage.getItem('kg-recent') || '[]') || []).filter(x => x && x.g !== game);
      L.unshift({ g: game, t: Date.now() }); localStorage.setItem('kg-recent', JSON.stringify(L.slice(0, 8)));
    } catch (e) { }
  };
  noteRecent(); setInterval(() => { if (document.visibilityState === 'visible') noteRecent(); }, 60000);

  // ---- Remember the last few script errors, so a problem report can include them (see /shared/report.js)
  window.KG_ERRORS = window.KG_ERRORS || [];
  const noteErr = (msg, where) => { const L = window.KG_ERRORS; L.push({ m: String(msg).slice(0, 300), at: String(where || '').slice(0, 160), t: Date.now() }); if (L.length > 12) L.shift(); };
  addEventListener('error', e => { if (e.message) noteErr(e.message, (e.filename || '').replace(location.origin, '') + ':' + e.lineno + ':' + e.colno); });
  addEventListener('unhandledrejection', e => noteErr('Unhandled promise: ' + ((e.reason && (e.reason.message || e.reason)) || ''), ''));

  // ---- Cloud saves (copies this game's browser save to the player's Kevarcade pass; see /shared/cloudsave.js)
  if (!window.KGCloud && !document.querySelector('script[src="/shared/cloudsave.js"]')) {
    const c = document.createElement('script'); c.src = '/shared/cloudsave.js'; (document.head || document.documentElement).appendChild(c);
  }

  // ---- Back to the arcade: the same small tab on every game (shown even when play counting is switched off)
  (function backTab() {
    if (document.getElementById('kg-back-host') || window.KG_EXIT) return;   // the tennis games have their own Exit button (shared/club.js)
    const put = () => {
      if (!document.body) return void document.addEventListener('DOMContentLoaded', put, { once: true });
      const host = document.createElement('div'); host.id = 'kg-back-host';
      host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000';
      const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
      // Where the tab sits: which side edge ('l' or 'r') and how far down (5-95 %). Drag it anywhere; it settles on the nearer side.
      const key = 'kg-back-pos-' + game;
      let side = 'l', y = 50;
      try {
        const p = JSON.parse(localStorage.getItem(key) || 'null');
        if (p && (p.s === 'l' || p.s === 'r') && p.y >= 5 && p.y <= 95) { side = p.s; y = p.y; }
        else { const v = parseFloat(localStorage.getItem('kg-back-y-' + game)); if (v >= 5 && v <= 95) y = v; }   // older, left-edge-only setting
      } catch (e) { }
      root.innerHTML = `<style>
        .t{position:fixed;left:0;transform:translateY(-50%);display:flex;align-items:center;gap:7px;height:42px;padding:0 10px 0 8px;box-sizing:border-box;
          font:700 14px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff6c9;text-decoration:none;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-user-drag:none;-webkit-touch-callout:none;touch-action:none;
          background:linear-gradient(135deg,#c2550f,#6e2406);border:2px solid #ffd23f;border-left:0;border-radius:0 14px 14px 0;box-shadow:0 4px 14px rgba(0,0,0,.45);
          opacity:.6;transition:opacity .2s,padding .2s,left .22s ease,right .22s ease,top .22s ease;-webkit-tap-highlight-color:transparent}
        .t.r{left:auto;right:0;flex-direction:row-reverse;padding:0 8px 0 10px;border-left:2px solid #ffd23f;border-right:0;border-radius:14px 0 0 14px}
        .t:hover,.t:focus-visible,.t.open{opacity:1;outline:none}
        .j{font-size:20px;line-height:1}
        .l{max-width:0;overflow:hidden;white-space:nowrap;transition:max-width .25s ease}
        .t.r .l{text-align:right}
        .t:hover .l,.t:focus-visible .l,.t.open .l{max-width:240px}
        .l small{display:block;font-weight:600;font-size:11px;color:#ffd9b0;margin-top:3px}
        .t.drag{opacity:1;cursor:grabbing;border:2px solid #ffd23f;border-radius:14px;transition:none;box-shadow:0 10px 26px rgba(0,0,0,.55)}
        .t.drag .l{max-width:0}
        .rp{position:fixed;left:0;margin-top:21px;display:flex;align-items:center;gap:6px;height:30px;padding:0 12px 0 10px;box-sizing:border-box;cursor:pointer;
          font:700 12.5px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#2a1d00;background:#ffd23f;border:2px solid #ffd23f;border-left:0;border-radius:0 0 12px 0;
          box-shadow:0 4px 12px rgba(0,0,0,.4);opacity:0;pointer-events:none;transition:opacity .15s;-webkit-tap-highlight-color:transparent}
        .rp.r{left:auto;right:0;border-left:2px solid #ffd23f;border-right:0;border-radius:0 0 0 12px}
        .t:hover+.rp,.t:focus-visible+.rp,.t.open+.rp,.rp:hover,.rp:focus-visible{opacity:1;pointer-events:auto;outline:none}
        .t:hover~.fv,.t:focus-visible~.fv,.t.open~.fv,.rp:hover~.fv,.rp:focus-visible~.fv,.fv:hover,.fv:focus-visible{opacity:1;pointer-events:auto;outline:none}
        .fv{margin-top:51px;background:#3a1204;color:#ffe9c4;border-radius:0 0 12px 0}.fv.r{border-radius:0 0 0 12px}.fv.up{margin-top:-51px;border-radius:0 12px 0 0}.fv.up.r{border-radius:12px 0 0 0}
        .t.drag+.rp,.t.drag~.fv{display:none}
        @media (prefers-reduced-motion:reduce){.t,.l{transition:none}}
      </style><a class="t${side === 'r' ? ' r' : ''}" href="/" draggable="false" aria-label="Back to the Kevarcade arcade" style="top:${y}%"><span class="j" aria-hidden="true">🕹️</span><span class="l">← Back to the arcade<small class="hint"></small></span></a><button type="button" class="rp${side === 'r' ? ' r' : ''}" style="top:${y}%">🐞 Report a problem</button><button type="button" class="rp fv"></button>`;
      document.body.appendChild(host);
      const t = root.querySelector('.t'), hint = root.querySelector('.hint'), rpb = root.querySelector('.rp');
      const syncRp = () => { for (const b of [rpb, fv]) { b.style.top = y + '%'; b.classList.toggle('r', side === 'r'); } fv.classList.toggle('up', y > 50); };
      // ♥ My games: the player's own favourites (kg-favs here, and on the server so they follow a Kevarcade pass; see shared/mine.js)
      const fv = root.querySelector('.fv'), favs = () => { try { const o = JSON.parse(localStorage.getItem('kg-favs') || 'null'); return o && Array.isArray(o.l) ? o.l : []; } catch (e) { return []; } };
      const paintFv = () => { const on = favs().includes(game); fv.textContent = on ? '❤️ In My games' : '🤍 Add to My games'; fv.setAttribute('aria-pressed', on); };
      if (document.querySelector('script[src*="agegate"]')) fv.remove(); else { paintFv(); syncRp(); }
      fv.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation(); let o = null; try { o = JSON.parse(localStorage.getItem('kg-favs') || 'null'); } catch (x) { }
        if (!o || !Array.isArray(o.l)) o = { l: [], p: [] }; const on = !o.l.includes(game), op = [game, on ? 1 : 0], put = v => { try { localStorage.setItem('kg-favs', JSON.stringify(v)); } catch (x) { } paintFv(); };
        o.l = on ? o.l.concat(game) : o.l.filter(x => x !== game); if (o.p !== 'all') o.p = (o.p || []).concat([op]); put(o);
        const uid = localStorage.getItem('kg-uid'), was = JSON.stringify(o); if (uid && o.p !== 'all') fetch('/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid, ops: o.p }) })
          .then(r => r.ok ? r.json() : null).then(j => { if (j && localStorage.getItem('kg-favs') === was) put({ l: j.favs.list, p: [] }); }).catch(() => { });
      });
      rpb.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation(); close();
        const go = () => window.KGReport && KGReport.open({ game });
        if (window.KGReport) return go();
        const sc = document.createElement('script'); sc.src = '/shared/report.js?v=5'; sc.onload = go; document.head.appendChild(sc);
      });
      ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'].forEach(k => [rpb, fv].forEach(b => b.addEventListener(k, e => e.stopPropagation())));
      const touchy = matchMedia('(hover: none)').matches;
      hint.textContent = touchy ? 'Tap again to leave · drag to move it' : 'Drag to move it anywhere';
      let openTimer = 0, start = null, moved = false;
      const close = () => { t.classList.remove('open'); clearTimeout(openTimer); };
      // drag it anywhere on the screen if it's in the way; let go and it tucks into the nearer side edge.
      // While dragging, the moves are read on the window (capture), so a game that grabs the pointer for itself
      // can't stop the tab following your finger; and the browser's own "drag this link" is switched off.
      t.addEventListener('dragstart', e => e.preventDefault());
      t.addEventListener('pointerdown', e => {
        if (e.button > 0) return;
        const r = t.getBoundingClientRect();
        start = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - (r.top + r.height / 2) }; moved = false;
        try { t.setPointerCapture(e.pointerId); } catch (x) { }
        addEventListener('pointermove', onMove, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
      });
      function onMove(e) {
        if (!start || e.pointerId !== start.id) return;
        if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
        if (!moved) { moved = true; close(); t.classList.add('drag'); }
        e.preventDefault(); e.stopPropagation();          // the game shouldn't see this drag
        const w = t.offsetWidth;
        t.style.right = 'auto';
        t.style.left = Math.max(0, Math.min(innerWidth - w, e.clientX - start.dx)) + 'px';
        t.style.top = Math.max(24, Math.min(innerHeight - 24, e.clientY - start.dy)) + 'px';
      }
      function end(e) {
        if (start && e && e.pointerId !== start.id) return;
        removeEventListener('pointermove', onMove, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true);
        if (moved && start) {
          const r = t.getBoundingClientRect();
          side = (r.left + r.width / 2) > innerWidth / 2 ? 'r' : 'l';
          y = Math.max(5, Math.min(95, (r.top + r.height / 2) / innerHeight * 100));
          t.classList.remove('drag'); t.classList.toggle('r', side === 'r');
          t.style.left = ''; t.style.right = ''; t.style.top = y + '%'; syncRp();
          try { localStorage.setItem(key, JSON.stringify({ s: side, y: Math.round(y * 10) / 10 })); } catch (x) { }
          if (e) e.stopPropagation();
        }
        start = null; t.classList.remove('drag');
      }
      // touch screens: stop the page scrolling or the game reacting while the tab is being dragged
      t.addEventListener('touchmove', e => { if (start) e.preventDefault(); }, { passive: false });
      t.addEventListener('click', e => {
        if (moved) { e.preventDefault(); moved = false; return; }
        if (touchy && !t.classList.contains('open')) {   // phones and tablets: first tap opens, second tap leaves
          e.preventDefault(); t.classList.add('open'); clearTimeout(openTimer); openTimer = setTimeout(close, 4000);
        }
      });
      // keep the game from reacting to touches and keys on the tab itself
      ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'wheel'].forEach(k => t.addEventListener(k, e => e.stopPropagation()));
    };
    put();
  })();
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const off = get('kg-notrack') === '1';
  window.KGTrack = { game, off };
  if (off) return;

  let uid = get('kg-uid');
  if (!uid || !/^[A-Za-z0-9_-]{8,64}$/.test(uid)) {
    uid = ((window.crypto && crypto.randomUUID && crypto.randomUUID()) || (Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2))).replace(/[^A-Za-z0-9_-]/g, '');
    try { localStorage.setItem('kg-uid', uid); } catch (e) { }
  }
  const hex = n => Array.from((window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(new Uint8Array(n)) : Array.from({ length: n }, () => Math.random() * 256 | 0)).map(b => (b | 0).toString(16).padStart(2, '0')).join('');
  const sid = hex(8);
  // phone / tablet / desktop, from the screen size and touch (for the admin stats only)
  const small = Math.min(screen.width || 9999, screen.height || 9999), touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  const dev = touch && small < 600 ? 'phone' : touch && small < 1100 ? 'tablet' : 'desktop';

  const IDLE_MS = 180000;          // no input for 3 minutes = not playing
  let active = 0, lastTick = Date.now(), lastInput = Date.now();
  ['pointerdown', 'keydown', 'touchstart', 'wheel', 'mousemove'].forEach(t => addEventListener(t, () => { lastInput = Date.now(); }, { passive: true, capture: true }));
  function tick() {
    const now = Date.now();
    if (document.visibilityState === 'visible' && now - lastInput < IDLE_MS) active += Math.min(now - lastTick, 5000);
    lastTick = now;
  }
  function send(beacon) {
    tick();
    const add = Math.min(60, Math.round(active / 1000)); active -= add * 1000;
    const body = JSON.stringify({ uid, game, sid, add, dev });
    try {
      if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/play', new Blob([body], { type: 'application/json' }));
      else fetch('/api/play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => { });
    } catch (e) { }
  }
  setInterval(tick, 1000);
  setInterval(() => send(false), 30000);
  send(false);                                       // "started playing"
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(true); });
  addEventListener('pagehide', () => send(true));

  // "Others are playing this right now": a small note that shows for a few seconds and never blocks the game
  let lastOthers = -1;
  function toast(text) {
    if (!document.body) return;
    let st = document.getElementById('kg-on-css');
    if (!st) { st = document.createElement('style'); st.id = 'kg-on-css'; st.textContent = '.kg-on{position:fixed;left:50%;top:12px;transform:translate(-50%,-20px);z-index:2147482000;pointer-events:none;opacity:0;transition:opacity .35s,transform .35s;font:600 14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eafff1;background:rgba(6,30,14,.92);border:1.5px solid #3ddc84;border-radius:999px;padding:7px 16px 7px 30px;box-shadow:0 6px 20px rgba(0,0,0,.45);max-width:90vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kg-on:before{content:"";position:absolute;left:12px;top:50%;width:9px;height:9px;margin-top:-4.5px;border-radius:50%;background:#3ddc84}.kg-on.show{opacity:1;transform:translate(-50%,0)}'; document.head.appendChild(st); }
    const el = document.createElement('div'); el.className = 'kg-on'; el.textContent = text; document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 500); }, 5500);
  }
  async function checkOthers() {
    if (document.visibilityState !== 'visible') return;
    try {
      const r = await fetch('/api/online?uid=' + encodeURIComponent(uid), { cache: 'no-store' }); if (!r.ok) return;
      const d = await r.json(), g = (d.games || []).find(x => x.game === game);
      const n = g ? g.players - (g.me ? 1 : 0) : 0, title = (document.title || '').split(/ [–|-] /)[0] || 'this game';
      if (lastOthers < 0 ? n > 0 : n > lastOthers) {
        const who = g.names.length ? (g.names.length === 1 && n === 1 ? g.names[0] + ' is' : g.names.slice(0, 2).join(' and ') + (n > g.names.slice(0, 2).length ? ` and ${n - g.names.slice(0, 2).length} other${n - g.names.slice(0, 2).length > 1 ? 's' : ''}` : '') + ' are')
          : (n === 1 ? '1 other player is' : n + ' other players are');
        toast(lastOthers < 0 ? `${who} playing ${title} right now` : `${who} now playing ${title} too`);
      }
      lastOthers = n;
    } catch (e) { }
  }
  setTimeout(checkOthers, 4000);
  setInterval(checkOthers, 60000);
})();
