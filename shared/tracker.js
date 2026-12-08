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
