/* Grown-ups only check for adult games (Drug Wars and any added to GAMES below).
 * Add it to the game page's <head> BEFORE anything else that draws: <script src="/shared/agegate.js"></script>
 * and give the game a line in GAMES here and in ADULT in index.html (the 🔞 18+ card badge).
 * The page is hidden behind a full-screen check of 4 questions: 2 multiple choice (4 shuffled answers) and 2 you type
 * in, mixed (choice, type, choice, type), picked at random from pools of UK adult-life questions (tax, payslips,
 * insurance, MOTs…). Typed answers are matched loosely (`close()`: case, spaces and punctuation ignored, a typo or
 * two allowed for longer answers; numbers must match). All 4 right = in, remembered on this device for 30 days
 * (kg-grownup). A wrong answer ends that go; 3 goes (kg-grownup-tries, kept across reloads), then it locks for
 * an hour (kg-grownup-lock). A speed bump, not proof of age: the answers are in this file, lightly encoded. */
(() => {
  const GAMES = { dopewars: { name: 'Drug Wars', why: 'drugs, crime and dodgy dealing' } };
  const id = (location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
  const G = GAMES[id]; if (!G) return;
  const KEY = 'kg-grownup', TRIES = 'kg-grownup-tries', LOCK = 'kg-grownup-lock', DAYS = 30, GOES = 3, LOCK_MS = 3600e3;
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  const t0 = +get(KEY); if (t0 && Date.now() - t0 < DAYS * 864e5) return;

  const DATA = JSON.parse(decodeURIComponent(escape(atob('eyJtYyI6IFtbIklmIHlvdXIgdGF4IGNvZGUgaXMgMTI1N0wsIHJvdWdobHkgaG93IG11Y2ggY2FuIHlvdSBlYXJuIGluIGEgeWVhciBiZWZvcmUgeW91IHBheSBpbmNvbWUgdGF4PyIsIFsiwqMxMiw1NzAiLCAiwqMxLDI1NyIsICLCozEyNSw3MDAiLCAiwqMxMi41NyJdXSwgWyJXaGF0IGlzIGEgUDQ1PyIsIFsiVGhlIGZvcm0geW91IGdldCB3aGVuIHlvdSBsZWF2ZSBhIGpvYiIsICJBIHBhcmtpbmcgZmluZSIsICJZb3VyIHllYXJseSB0YXggcmVmdW5kIiwgIkEgZm9ybSB0byByZW5ldyB5b3VyIHBhc3Nwb3J0Il1dLCBbIk9uIGEgcGF5c2xpcCwgd2hhdCBkb2VzICdncm9zcyBwYXknIG1lYW4/IiwgWyJZb3VyIHBheSBiZWZvcmUgdGF4IGFuZCBkZWR1Y3Rpb25zIiwgIllvdXIgcGF5IGFmdGVyIHRheCIsICJZb3VyIG92ZXJ0aW1lIG9ubHkiLCAiWW91ciBwZW5zaW9uIG1vbmV5Il1dLCBbIldoYXQgaXMgdGhlICdleGNlc3MnIG9uIGFuIGluc3VyYW5jZSBwb2xpY3k/IiwgWyJUaGUgcGFydCBvZiBhIGNsYWltIHlvdSBwYXkgeW91cnNlbGYiLCAiQSByZWZ1bmQgaWYgeW91IGRvbid0IGNsYWltIiwgIlRoZSB5ZWFybHkgcHJpY2Ugb2YgdGhlIHBvbGljeSIsICJFeHRyYSBjb3ZlciB5b3UgY2FuIGFkZCBvbiJdXSwgWyJXaGF0IGRvZXMgdGhlIEFQUiB0ZWxsIHlvdSBhYm91dCBhIGxvYW4gb3IgY3JlZGl0IGNhcmQ/IiwgWyJUaGUgeWVhcmx5IGNvc3Qgb2YgYm9ycm93aW5nIiwgIkhvdyBtdWNoIHlvdSBjYW4gYm9ycm93IiwgIkhvdyBsb25nIHlvdSBoYXZlIHRvIHBheSBpdCBiYWNrIiwgIlRoZSBiYW5rJ3Mgc3RhciByYXRpbmciXV0sIFsiQXQgYSBVSyBwZXRyb2wgc3RhdGlvbiwgd2hhdCBjb2xvdXIgaXMgdGhlIGRpZXNlbCBwdW1wIG5venpsZSB1c3VhbGx5PyIsIFsiQmxhY2siLCAiR3JlZW4iLCAiUmVkIiwgIkJsdWUiXV0sIFsiV2hhdCBpcyBhbiBJU0E/IiwgWyJBIHNhdmluZ3Mgb3IgaW52ZXN0bWVudCBhY2NvdW50IHlvdSBkb24ndCBwYXkgdGF4IG9uIiwgIkEgdHlwZSBvZiBtb3J0Z2FnZSIsICJBIGNyZWRpdCBjYXJkIGZvciBzdHVkZW50cyIsICJBIHBlbnNpb24geW91IGNhbid0IHRvdWNoIHVudGlsIDY3Il1dLCBbIldoaWNoIG9mIHRoZXNlIGlzIHRha2VuIHN0cmFpZ2h0IG91dCBvZiB5b3VyIHdhZ2VzPyIsIFsiTmF0aW9uYWwgSW5zdXJhbmNlIiwgIlZBVCIsICJDb3VuY2lsIHRheCIsICJSb2FkIHRheCJdXSwgWyJXaGF0IGlzIGEgZGlyZWN0IGRlYml0PyIsIFsiTGV0dGluZyBhIGNvbXBhbnkgdGFrZSBwYXltZW50cyBmcm9tIHlvdXIgYmFuayBhY2NvdW50IGF1dG9tYXRpY2FsbHkiLCAiUGF5aW5nIHdpdGggYSBjYXJkIGluIGEgc2hvcCIsICJBIGxvYW4gc3RyYWlnaHQgZnJvbSB0aGUgYmFuayIsICJNb3ZpbmcgbW9uZXkgYmV0d2VlbiB5b3VyIG93biBhY2NvdW50cyJdXSwgWyJPbmNlIGEgY2FyIGlzIG92ZXIgMyB5ZWFycyBvbGQsIGhvdyBvZnRlbiBkb2VzIGl0IG5lZWQgYW4gTU9UPyIsIFsiRXZlcnkgeWVhciIsICJFdmVyeSAzIHllYXJzIiwgIkV2ZXJ5IDUgeWVhcnMiLCAiT25seSB3aGVuIHlvdSBzZWxsIGl0Il1dLCBbIldoZW4geW91IHJlbnQgYSBmbGF0LCB3aGF0IGlzIHRoZSBkZXBvc2l0IGZvcj8iLCBbIk1vbmV5IGhlbGQgYmFjayB0byBjb3ZlciBkYW1hZ2Ugb3IgdW5wYWlkIHJlbnQiLCAiVGhlIGZpcnN0IG1vbnRoJ3MgcmVudCIsICJUaGUgbGV0dGluZyBhZ2VudCdzIGZlZSIsICJZb3VyIHNoYXJlIG9mIHRoZSBiaWxscyJdXSwgWyJXaGljaCBvZiB0aGVzZSBkbyB5b3UgTk9UIHBheSBWQVQgb24gaW4gdGhlIFVLPyIsIFsiQ2hpbGRyZW4ncyBjbG90aGVzIiwgIkFkdWx0IGNsb3RoZXMiLCAiUGV0cm9sIiwgIlJlc3RhdXJhbnQgbWVhbHMiXV0sIFsiV2hhdCBkb2VzIHlvdXIgY3JlZGl0IHNjb3JlIG1vc3RseSBhZmZlY3Q/IiwgWyJXaGV0aGVyIHlvdSBjYW4gYm9ycm93IG1vbmV5LCBhbmQgaG93IGNoZWFwbHkiLCAiSG93IG11Y2ggaW5jb21lIHRheCB5b3UgcGF5IiwgIllvdXIgY291bmNpbCB0YXggYmFuZCIsICJIb3cgbXVjaCB5b3VyIHBlbnNpb24gcGF5cyBvdXQiXV0sIFsiV2hhdCBkb2VzIGEgJ2ZpeGVkIHJhdGUnIG1vcnRnYWdlIG1lYW4/IiwgWyJUaGUgaW50ZXJlc3QgcmF0ZSBzdGF5cyB0aGUgc2FtZSBmb3IgYSBzZXQgdGltZSIsICJUaGUgaG91c2UgcHJpY2UgY2FuJ3QgZ28gdXAiLCAiWW91IGNhbiBuZXZlciBwYXkgaXQgb2ZmIGVhcmx5IiwgIllvdXIgYmlsbHMgYXJlIGluY2x1ZGVkIGluIHRoZSBwYXltZW50Il1dLCBbIldoYXQgaXMgcHJvYmF0ZT8iLCBbIlNvcnRpbmcgb3V0IHNvbWVvbmUncyBtb25leSBhbmQgYmVsb25naW5ncyBhZnRlciB0aGV5IGRpZSIsICJBIHRlc3QgYmVmb3JlIHlvdXIgZHJpdmluZyB0ZXN0IiwgIkEgdHlwZSBvZiBiYW5rIGFjY291bnQiLCAiQ2hlY2tpbmcgcmVmZXJlbmNlcyBmb3IgYSBuZXcgam9iIl1dLCBbIk9uIGFuIGVuZXJneSBiaWxsLCB3aGF0IGlzIHRoZSAnc3RhbmRpbmcgY2hhcmdlJz8iLCBbIkEgZGFpbHkgZmVlIHlvdSBwYXkgZXZlbiBpZiB5b3UgdXNlIG5vIGVuZXJneSIsICJFeHRyYSBmb3IgdXNpbmcgZW5lcmd5IGF0IGJ1c3kgdGltZXMiLCAiQSBmaW5lIGZvciBwYXlpbmcgbGF0ZSIsICJUaGUgY29zdCBvZiBhIHNtYXJ0IG1ldGVyIl1dXSwgInR5IjogW1siV2hhdCBkbyB0aGUgbGV0dGVycyBQQVlFIHN0YW5kIGZvcj8gKGhvdyBtb3N0IHBlb3BsZSBwYXkgaW5jb21lIHRheCkiLCBbInBheSBhcyB5b3UgZWFybiJdLCAiRm91ciB3b3JkcyJdLCBbIldoYXQgZG8gdGhlIGxldHRlcnMgTU9UIHN0YW5kIGZvcj8iLCBbIm1pbmlzdHJ5IG9mIHRyYW5zcG9ydCJdLCAiVGhyZWUgd29yZHMiXSwgWyJXaGF0IGRvZXMgVkFUIHN0YW5kIGZvcj8iLCBbInZhbHVlIGFkZGVkIHRheCJdLCAiVGhyZWUgd29yZHMiXSwgWyJXaGF0IGRvZXMgSVNBIHN0YW5kIGZvciAodGhlIHRheC1mcmVlIHNhdmluZ3MgYWNjb3VudCk/IiwgWyJpbmRpdmlkdWFsIHNhdmluZ3MgYWNjb3VudCJdLCAiVGhyZWUgd29yZHMiXSwgWyJXaGF0IGRvZXMgQVBSIHN0YW5kIGZvciwgb24gYSBsb2FuIG9yIGNyZWRpdCBjYXJkPyIsIFsiYW5udWFsIHBlcmNlbnRhZ2UgcmF0ZSJdLCAiVGhyZWUgd29yZHMiXSwgWyJXaGF0IGRvZXMgTkkgc3RhbmQgZm9yIG9uIHlvdXIgcGF5c2xpcD8iLCBbIm5hdGlvbmFsIGluc3VyYW5jZSJdLCAiVHdvIHdvcmRzIl0sIFsiV2hhdCBpcyB0aGUgc3RhbmRhcmQgcmF0ZSBvZiBWQVQgaW4gdGhlIFVLPyAoanVzdCB0aGUgbnVtYmVyKSIsIFsiIzIwIl0sICJBIG51bWJlciJdLCBbIldoYXQncyB0aGUgbmFtZSBvZiB0aGUgZm9ybSB5b3VyIGVtcGxveWVyIGdpdmVzIHlvdSBhZnRlciBlYWNoIHRheCB5ZWFyLCBzaG93aW5nIHlvdXIgcGF5IGFuZCB0YXg/IChsZXR0ZXIgYW5kIG51bWJlcikiLCBbInA2MCJdLCAiTGlrZSBQNDUiXSwgWyJXaGF0J3MgdGhlIHllYXJseSBmZWUgeW91IG5lZWQgdG8gcGF5IHRvIHdhdGNoIGxpdmUgVFYgaW4gdGhlIFVLIGNhbGxlZD8iLCBbInR2IGxpY2VuY2UiLCAidHYgbGljZW5zZSIsICJ0ZWxldmlzaW9uIGxpY2VuY2UiLCAidGVsZXZpc2lvbiBsaWNlbnNlIiwgInR2IGxpY2VuY2UgZmVlIiwgImxpY2VuY2UgZmVlIiwgImxpY2Vuc2UgZmVlIl0sICJUd28gd29yZHMiXSwgWyJXaGF0IHRheCBkbyB5b3UgcGF5IHlvdXIgbG9jYWwgY291bmNpbCBmb3IgeW91ciBob21lPyIsIFsiY291bmNpbCB0YXgiXSwgIlR3byB3b3JkcyJdLCBbIldoYXQgZG8gdGhlIGxldHRlcnMgSE1SQyBzdGFuZCBmb3I/IiwgWyJoaXMgbWFqZXN0eXMgcmV2ZW51ZSBhbmQgY3VzdG9tcyIsICJoZXIgbWFqZXN0eXMgcmV2ZW51ZSBhbmQgY3VzdG9tcyIsICJobSByZXZlbnVlIGFuZCBjdXN0b21zIiwgImhpcyBtYWplc3R5IHJldmVudWUgYW5kIGN1c3RvbXMiLCAiaGVyIG1hamVzdHkgcmV2ZW51ZSBhbmQgY3VzdG9tcyJdLCAiRm91ciB3b3JkcyJdLCBbIldoYXQncyB0aGUgeWVhcmx5IHRheCBvbiBhIGNhciwgdGhhdCB5b3UgbmVlZCB0byBkcml2ZSBpdCBvbiBVSyByb2FkcywgdXN1YWxseSBjYWxsZWQ/IiwgWyJyb2FkIHRheCIsICJjYXIgdGF4IiwgInZlaGljbGUgdGF4IiwgInZlaGljbGUgZXhjaXNlIGR1dHkiLCAidmVkIl0sICJUd28gd29yZHMiXV19'))));
  const hide = document.createElement('style'); hide.textContent = 'body{visibility:hidden!important}';
  document.documentElement.appendChild(hide);
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;display:block';
  document.documentElement.appendChild(host);
  const R = host.attachShadow({ mode: 'open' });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  R.innerHTML = `<style>
    :host { all: initial; }
    .bg { position: fixed; inset: 0; display: grid; place-items: center; padding: 16px; box-sizing: border-box; overflow: auto;
      background: radial-gradient(120% 90% at 50% 0%, #3a0d18 0%, #120610 60%, #07040a 100%); font: 16px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #f6eef2; }
    .box { width: min(560px, 100%); background: #1b0d16; border: 2px solid #ff5a6e; border-radius: 20px; padding: 26px 24px 20px; box-sizing: border-box;
      box-shadow: 0 20px 60px rgba(0,0,0,.6), 0 0 40px rgba(255,90,110,.18); text-align: center; }
    .ring { width: 74px; height: 74px; margin: 0 auto 10px; border-radius: 50%; display: grid; place-items: center; font: 900 1.5rem system-ui, sans-serif;
      color: #fff; background: radial-gradient(circle at 35% 30%, #ff7a86, #c4142b); border: 4px solid #ffe1e4; box-shadow: 0 6px 18px rgba(196,20,43,.5); }
    h1 { margin: 0 0 6px; font: 900 1.6rem system-ui, sans-serif; letter-spacing: .01em; }
    .sub { margin: 0 0 16px; color: #d9c4cd; font-size: .95rem; }
    .step { display: flex; justify-content: center; gap: 10px; align-items: center; font: 800 .72rem system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #ff9aa6; margin-bottom: 8px; }
    .dots { display: inline-flex; gap: 5px; } .dots i { width: 9px; height: 9px; border-radius: 50%; background: rgba(255,255,255,.18); } .dots i.on { background: #ff5a6e; } .dots i.ok { background: #7dffb0; }
    .q { font-weight: 700; font-size: 1.08rem; margin: 0 0 14px; }
    .opts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .opts button { font: 600 .95rem system-ui, sans-serif; color: #1b0d16; background: #fff3f5; border: 2px solid transparent; border-radius: 12px;
      padding: 12px 10px; cursor: pointer; text-align: left; line-height: 1.3; transition: transform .1s, border-color .1s; }
    .opts button:hover, .opts button:focus-visible { border-color: #ff5a6e; outline: none; transform: translateY(-1px); }
    .opts button b { display: inline-block; min-width: 1.4em; color: #c4142b; }
    .typed { display: flex; gap: 8px; }
    .typed input { flex: 1; min-width: 0; font: 600 1rem system-ui, sans-serif; padding: 12px 14px; border-radius: 12px; border: 2px solid #ff9aa6; background: #fff3f5; color: #1b0d16; outline: none; }
    .typed input:focus { border-color: #ff5a6e; box-shadow: 0 0 0 3px rgba(255,90,110,.25); }
    .btn { font: 800 .95rem system-ui, sans-serif; padding: 12px 18px; border-radius: 12px; border: 0; cursor: pointer; color: #fff; background: #c4142b; }
    .btn:hover { filter: brightness(1.1); } .btn:disabled { opacity: .5; cursor: default; }
    .msg { margin: 6px 0 6px; font-weight: 800; font-size: 1.1rem; color: #ffb4bd; }
    .wait { font-size: .92rem; color: #d9c4cd; margin: 0 0 14px; }
    .foot { margin-top: 18px; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; align-items: center; font-size: .8rem; color: #a8939c; }
    .foot a { color: #ffd166; font-weight: 700; text-decoration: none; }
    .foot a:hover { text-decoration: underline; }
    @media (max-width: 480px) { .opts { grid-template-columns: 1fr; } .box { padding: 20px 16px 16px; } h1 { font-size: 1.35rem; } .typed { flex-direction: column; } }
  </style>
  <div class="bg"><div class="box" role="dialog" aria-modal="true" aria-labelledby="t">
    <div class="ring" aria-hidden="true">18+</div>
    <h1 id="t">Grown-ups only</h1>
    <p class="sub">${esc(G.name)} has ${esc(G.why)}. Answer four grown-up questions to play: two to pick, two to type.</p>
    <div id="body" aria-live="polite"></div>
    <div class="foot"><a href="/">← Back to the arcade</a><span>Get them all right and this device is remembered for ${DAYS} days.</span></div>
  </div></div>`;
  const body = R.getElementById('body');

  // Keep keys, clicks and taps away from the game while the check is up. Our own keys are handled here too
  // (typing still works: only the event is stopped, not the typing).
  const EVTS = ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'wheel', 'contextmenu'];
  const block = e => {
    const mine = e.composedPath().includes(host);
    if (!mine) { e.stopImmediatePropagation(); if (e.cancelable && e.type.startsWith('key')) e.preventDefault(); return; }
    if (e.type.startsWith('key')) { e.stopImmediatePropagation(); if (e.type === 'keydown') ownKey(e); }
  };
  const stopHere = e => e.stopPropagation();
  EVTS.forEach(t => { addEventListener(t, block, { capture: true, passive: false }); host.addEventListener(t, stopHere); });

  // ---------- tries and lock (kept across reloads) ----------
  const tries = () => { try { const o = JSON.parse(get(TRIES) || 'null'); if (o && Date.now() - o.t < LOCK_MS) return o.n; } catch (e) { } return 0; };
  const lockedUntil = () => { const u = +get(LOCK); return u > Date.now() ? u : 0; };

  // ---------- loose matching for typed answers ----------
  const norm = s => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/^(the|a|an) /, '').trim();
  function lev(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let p = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[n];
  }
  function close(input, accepted) {
    const got = norm(input); if (!got) return false;
    return accepted.some(a => {
      if (a[0] === '#') { const n = (got.match(/\d+(\.\d+)?/) || [])[0]; return n !== undefined && +n === +a.slice(1); }
      const want = norm(a), g = got.replace(/ /g, ''), w = want.replace(/ /g, '');
      const slack = w.length <= 3 ? 0 : w.length <= 8 ? 1 : 2;
      if (lev(g, w) <= slack) return true;
      return got.length <= want.length + 14 && (' ' + got + ' ').includes(' ' + want + ' ');   // "it's pay as you earn"
    });
  }

  // ---------- the questions ----------
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const usedMC = [], usedTY = [];
  function take(pool, used, k) {
    let ids = pool.map((q, i) => i).filter(i => !used.includes(i)); if (ids.length < k) { used.length = 0; ids = pool.map((q, i) => i); }
    const p = shuffle(ids).slice(0, k); used.push(...p); return p;
  }
  let set = [], step = 0;
  function newGo() {
    const mc = take(DATA.mc, usedMC, 2), ty = take(DATA.ty, usedTY, 2);
    set = [{ k: 'mc', i: mc[0] }, { k: 'ty', i: ty[0] }, { k: 'mc', i: mc[1] }, { k: 'ty', i: ty[1] }]; step = 0; ask();
  }
  function header() {
    const n = tries(), left = GOES - n;
    return `<div class="step"><span>Question ${step + 1} of 4</span><span class="dots">${set.map((s, i) => `<i class="${i < step ? 'ok' : i === step ? 'on' : ''}"></i>`).join('')}</span>
      <span>Go ${n + 1} of ${GOES}</span></div>`;
  }
  function ask() {
    const s = set[step];
    if (s.k === 'mc') {
      const [text, answers] = DATA.mc[s.i];
      const opts = shuffle(answers.map((a, i) => ({ a, ok: i === 0 })));
      body.innerHTML = `${header()}<p class="q">${esc(text)}</p>
        <div class="opts">${opts.map((o, i) => `<button type="button"><b>${i + 1}</b>${esc(o.a)}</button>`).join('')}</div>`;
      body.querySelectorAll('.opts button').forEach((b, i) => b.onclick = () => answer(opts[i].ok));
    } else {
      const [text, , ph] = DATA.ty[s.i];
      body.innerHTML = `${header()}<p class="q">${esc(text)}</p>
        <form class="typed" autocomplete="off"><input type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
          maxlength="60" placeholder="${esc(ph || 'Type your answer')}" aria-label="Your answer"><button class="btn" type="submit">Check ✓</button></form>`;
      const f = body.querySelector('form'), inp = f.querySelector('input');
      f.onsubmit = e => { e.preventDefault(); if (inp.value.trim()) answer(close(inp.value, DATA.ty[s.i][1])); };
      setTimeout(() => inp.focus(), 30);
    }
  }
  function ownKey(e) {
    const t = e.composedPath()[0];
    if (t && t.tagName === 'INPUT') { if (e.key === 'Enter') { e.preventDefault(); const f = t.form; f && f.requestSubmit ? f.requestSubmit() : f && f.onsubmit && f.onsubmit(new Event('submit')); } return; }
    const n = +e.key; if (n >= 1 && n <= 4) { const b = body.querySelectorAll('.opts button')[n - 1]; b && b.click(); }
  }
  function answer(ok) {
    if (!ok) return fail();
    if (++step < set.length) return ask();
    pass();
  }
  function fail() {
    const n = tries() + 1; put(TRIES, JSON.stringify({ n, t: Date.now() }));
    if (n >= GOES) { put(LOCK, String(Date.now() + LOCK_MS)); return locked(); }
    const left = GOES - n;
    body.innerHTML = `<p class="msg">Not quite!</p><p class="wait">That one wasn't right. You've got ${left} more go${left > 1 ? 'es' : ''}, with new questions.</p>
      <button class="btn" type="button" id="again">Try again</button>`;
    const b = R.getElementById('again'); b.disabled = true; let s = 3; b.textContent = `Try again (${s})`;
    const iv = setInterval(() => { if (--s <= 0) { clearInterval(iv); b.disabled = false; b.textContent = 'Try again'; } else b.textContent = `Try again (${s})`; }, 1000);
    b.onclick = () => { if (!b.disabled) newGo(); };
  }
  function locked() {
    const tick = () => {
      const ms = lockedUntil() - Date.now();
      if (ms <= 0) { clearInterval(iv); try { localStorage.removeItem(TRIES); localStorage.removeItem(LOCK); } catch (e) { } newGo(); return; }
      const m = Math.ceil(ms / 60000);
      body.innerHTML = `<p class="msg">No more goes for now</p><p class="wait">That's 3 goes used. You can try again in ${m} minute${m > 1 ? 's' : ''}.<br>
        If you're not a grown-up, there are loads of other games in the arcade 🕹️</p>`;
    };
    const iv = setInterval(tick, 15000); tick();
  }
  function pass() {
    put(KEY, String(Date.now())); try { localStorage.removeItem(TRIES); localStorage.removeItem(LOCK); } catch (e) { }
    EVTS.forEach(t => { removeEventListener(t, block, { capture: true }); });
    host.remove(); hide.remove();
  }
  if (lockedUntil()) locked(); else newGo();
  window.KGAgeGate = { close };   // for testing the loose matching
})();
