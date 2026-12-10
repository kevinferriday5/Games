/* Grown-ups only check for adult games (Drug Wars and any added to GAMES below).
 * Add it to the game page's <head> BEFORE anything else that draws: <script src="/shared/agegate.js"></script>
 * and give the game a line in GAMES here and in ADULT in index.html (the 🔞 18+ card badge).
 * The page is hidden behind a full-screen check: two grown-up questions picked at random from a pool of 16 UK
 * adult-life questions (tax codes, payslips, insurance excess, MOTs…), 4 answers each, shuffled. Both right = in,
 * remembered on this device for 30 days (kg-grownup = time passed). A wrong answer means a 20 s wait and two new
 * questions. Keys, clicks and taps don't reach the game while the check is up. It is a speed bump, not proof of age:
 * the answers are in this file (lightly encoded so they aren't readable at a glance). */
(() => {
  const GAMES = { dopewars: { name: 'Drug Wars', why: 'drugs, crime and dodgy dealing' } };
  const id = (location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
  const G = GAMES[id]; if (!G) return;
  const KEY = 'kg-grownup', DAYS = 30;
  try { const t = +localStorage.getItem(KEY); if (t && Date.now() - t < DAYS * 864e5) return; } catch (e) { }

  const Q = JSON.parse(decodeURIComponent(escape(atob('W1siSWYgeW91ciB0YXggY29kZSBpcyAxMjU3TCwgcm91Z2hseSBob3cgbXVjaCBjYW4geW91IGVhcm4gaW4gYSB5ZWFyIGJlZm9yZSB5b3UgcGF5IGluY29tZSB0YXg/IiwgWyLCozEyLDU3MCIsICLCozEsMjU3IiwgIsKjMTI1LDcwMCIsICLCozEyLjU3Il1dLCBbIldoYXQgaXMgYSBQNDU/IiwgWyJUaGUgZm9ybSB5b3UgZ2V0IHdoZW4geW91IGxlYXZlIGEgam9iIiwgIkEgcGFya2luZyBmaW5lIiwgIllvdXIgeWVhcmx5IHRheCByZWZ1bmQiLCAiQSBmb3JtIHRvIHJlbmV3IHlvdXIgcGFzc3BvcnQiXV0sIFsiT24gYSBwYXlzbGlwLCB3aGF0IGRvZXMgJ2dyb3NzIHBheScgbWVhbj8iLCBbIllvdXIgcGF5IGJlZm9yZSB0YXggYW5kIGRlZHVjdGlvbnMiLCAiWW91ciBwYXkgYWZ0ZXIgdGF4IiwgIllvdXIgb3ZlcnRpbWUgb25seSIsICJZb3VyIHBlbnNpb24gbW9uZXkiXV0sIFsiV2hhdCBpcyB0aGUgJ2V4Y2Vzcycgb24gYW4gaW5zdXJhbmNlIHBvbGljeT8iLCBbIlRoZSBwYXJ0IG9mIGEgY2xhaW0geW91IHBheSB5b3Vyc2VsZiIsICJBIHJlZnVuZCBpZiB5b3UgZG9uJ3QgY2xhaW0iLCAiVGhlIHllYXJseSBwcmljZSBvZiB0aGUgcG9saWN5IiwgIkV4dHJhIGNvdmVyIHlvdSBjYW4gYWRkIG9uIl1dLCBbIldoYXQgZG9lcyB0aGUgQVBSIHRlbGwgeW91IGFib3V0IGEgbG9hbiBvciBjcmVkaXQgY2FyZD8iLCBbIlRoZSB5ZWFybHkgY29zdCBvZiBib3Jyb3dpbmciLCAiSG93IG11Y2ggeW91IGNhbiBib3Jyb3ciLCAiSG93IGxvbmcgeW91IGhhdmUgdG8gcGF5IGl0IGJhY2siLCAiVGhlIGJhbmsncyBzdGFyIHJhdGluZyJdXSwgWyJBdCBhIFVLIHBldHJvbCBzdGF0aW9uLCB3aGF0IGNvbG91ciBpcyB0aGUgZGllc2VsIHB1bXAgbm96emxlIHVzdWFsbHk/IiwgWyJCbGFjayIsICJHcmVlbiIsICJSZWQiLCAiQmx1ZSJdXSwgWyJXaGF0IGlzIGFuIElTQT8iLCBbIkEgc2F2aW5ncyBvciBpbnZlc3RtZW50IGFjY291bnQgeW91IGRvbid0IHBheSB0YXggb24iLCAiQSB0eXBlIG9mIG1vcnRnYWdlIiwgIkEgY3JlZGl0IGNhcmQgZm9yIHN0dWRlbnRzIiwgIkEgcGVuc2lvbiB5b3UgY2FuJ3QgdG91Y2ggdW50aWwgNjciXV0sIFsiV2hpY2ggb2YgdGhlc2UgaXMgdGFrZW4gc3RyYWlnaHQgb3V0IG9mIHlvdXIgd2FnZXM/IiwgWyJOYXRpb25hbCBJbnN1cmFuY2UiLCAiVkFUIiwgIkNvdW5jaWwgdGF4IiwgIlJvYWQgdGF4Il1dLCBbIldoYXQgaXMgYSBkaXJlY3QgZGViaXQ/IiwgWyJMZXR0aW5nIGEgY29tcGFueSB0YWtlIHBheW1lbnRzIGZyb20geW91ciBiYW5rIGFjY291bnQgYXV0b21hdGljYWxseSIsICJQYXlpbmcgd2l0aCBhIGNhcmQgaW4gYSBzaG9wIiwgIkEgbG9hbiBzdHJhaWdodCBmcm9tIHRoZSBiYW5rIiwgIk1vdmluZyBtb25leSBiZXR3ZWVuIHlvdXIgb3duIGFjY291bnRzIl1dLCBbIk9uY2UgYSBjYXIgaXMgb3ZlciAzIHllYXJzIG9sZCwgaG93IG9mdGVuIGRvZXMgaXQgbmVlZCBhbiBNT1Q/IiwgWyJFdmVyeSB5ZWFyIiwgIkV2ZXJ5IDMgeWVhcnMiLCAiRXZlcnkgNSB5ZWFycyIsICJPbmx5IHdoZW4geW91IHNlbGwgaXQiXV0sIFsiV2hlbiB5b3UgcmVudCBhIGZsYXQsIHdoYXQgaXMgdGhlIGRlcG9zaXQgZm9yPyIsIFsiTW9uZXkgaGVsZCBiYWNrIHRvIGNvdmVyIGRhbWFnZSBvciB1bnBhaWQgcmVudCIsICJUaGUgZmlyc3QgbW9udGgncyByZW50IiwgIlRoZSBsZXR0aW5nIGFnZW50J3MgZmVlIiwgIllvdXIgc2hhcmUgb2YgdGhlIGJpbGxzIl1dLCBbIldoaWNoIG9mIHRoZXNlIGRvIHlvdSBOT1QgcGF5IFZBVCBvbiBpbiB0aGUgVUs/IiwgWyJDaGlsZHJlbidzIGNsb3RoZXMiLCAiQWR1bHQgY2xvdGhlcyIsICJQZXRyb2wiLCAiUmVzdGF1cmFudCBtZWFscyJdXSwgWyJXaGF0IGRvZXMgeW91ciBjcmVkaXQgc2NvcmUgbW9zdGx5IGFmZmVjdD8iLCBbIldoZXRoZXIgeW91IGNhbiBib3Jyb3cgbW9uZXksIGFuZCBob3cgY2hlYXBseSIsICJIb3cgbXVjaCBpbmNvbWUgdGF4IHlvdSBwYXkiLCAiWW91ciBjb3VuY2lsIHRheCBiYW5kIiwgIkhvdyBtdWNoIHlvdXIgcGVuc2lvbiBwYXlzIG91dCJdXSwgWyJXaGF0IGRvZXMgYSAnZml4ZWQgcmF0ZScgbW9ydGdhZ2UgbWVhbj8iLCBbIlRoZSBpbnRlcmVzdCByYXRlIHN0YXlzIHRoZSBzYW1lIGZvciBhIHNldCB0aW1lIiwgIlRoZSBob3VzZSBwcmljZSBjYW4ndCBnbyB1cCIsICJZb3UgY2FuIG5ldmVyIHBheSBpdCBvZmYgZWFybHkiLCAiWW91ciBiaWxscyBhcmUgaW5jbHVkZWQgaW4gdGhlIHBheW1lbnQiXV0sIFsiV2hhdCBpcyBwcm9iYXRlPyIsIFsiU29ydGluZyBvdXQgc29tZW9uZSdzIG1vbmV5IGFuZCBiZWxvbmdpbmdzIGFmdGVyIHRoZXkgZGllIiwgIkEgdGVzdCBiZWZvcmUgeW91ciBkcml2aW5nIHRlc3QiLCAiQSB0eXBlIG9mIGJhbmsgYWNjb3VudCIsICJDaGVja2luZyByZWZlcmVuY2VzIGZvciBhIG5ldyBqb2IiXV0sIFsiT24gYW4gZW5lcmd5IGJpbGwsIHdoYXQgaXMgdGhlICdzdGFuZGluZyBjaGFyZ2UnPyIsIFsiQSBkYWlseSBmZWUgeW91IHBheSBldmVuIGlmIHlvdSB1c2Ugbm8gZW5lcmd5IiwgIkV4dHJhIGZvciB1c2luZyBlbmVyZ3kgYXQgYnVzeSB0aW1lcyIsICJBIGZpbmUgZm9yIHBheWluZyBsYXRlIiwgIlRoZSBjb3N0IG9mIGEgc21hcnQgbWV0ZXIiXV1d'))));
  const hide = document.createElement('style'); hide.textContent = 'body{visibility:hidden!important}';
  document.documentElement.appendChild(hide);
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;display:block';
  document.documentElement.appendChild(host);
  const R = host.attachShadow({ mode: 'open' });
  R.innerHTML = `<style>
    :host { all: initial; }
    .bg { position: fixed; inset: 0; display: grid; place-items: center; padding: 16px; box-sizing: border-box; overflow: auto;
      background: radial-gradient(120% 90% at 50% 0%, #3a0d18 0%, #120610 60%, #07040a 100%); font: 16px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #f6eef2; }
    .box { width: min(560px, 100%); background: #1b0d16; border: 2px solid #ff5a6e; border-radius: 20px; padding: 26px 24px 20px; box-sizing: border-box;
      box-shadow: 0 20px 60px rgba(0,0,0,.6), 0 0 40px rgba(255,90,110,.18); text-align: center; }
    .ring { width: 74px; height: 74px; margin: 0 auto 10px; border-radius: 50%; display: grid; place-items: center; font: 900 1.5rem system-ui, sans-serif;
      color: #fff; background: radial-gradient(circle at 35% 30%, #ff7a86, #c4142b); border: 4px solid #ffe1e4; box-shadow: 0 6px 18px rgba(196,20,43,.5); }
    h1 { margin: 0 0 6px; font: 900 1.6rem system-ui, sans-serif; letter-spacing: .01em; }
    .sub { margin: 0 0 18px; color: #d9c4cd; font-size: .95rem; }
    .step { font: 800 .72rem system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #ff9aa6; margin-bottom: 6px; }
    .q { font-weight: 700; font-size: 1.08rem; margin: 0 0 14px; }
    .opts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .opts button { font: 600 .95rem system-ui, sans-serif; color: #1b0d16; background: #fff3f5; border: 2px solid transparent; border-radius: 12px;
      padding: 12px 10px; cursor: pointer; text-align: left; line-height: 1.3; transition: transform .1s, border-color .1s; }
    .opts button:hover, .opts button:focus-visible { border-color: #ff5a6e; outline: none; transform: translateY(-1px); }
    .opts button b { display: inline-block; min-width: 1.4em; color: #c4142b; }
    .msg { margin: 6px 0 4px; font-weight: 700; color: #ffb4bd; }
    .wait { font-size: .9rem; color: #d9c4cd; }
    .foot { margin-top: 18px; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; align-items: center; font-size: .8rem; color: #a8939c; }
    .foot a { color: #ffd166; font-weight: 700; text-decoration: none; }
    .foot a:hover { text-decoration: underline; }
    @media (max-width: 480px) { .opts { grid-template-columns: 1fr; } .box { padding: 20px 16px 16px; } h1 { font-size: 1.35rem; } }
  </style>
  <div class="bg"><div class="box" role="dialog" aria-modal="true" aria-labelledby="t">
    <div class="ring" aria-hidden="true">18+</div>
    <h1 id="t">Grown-ups only</h1>
    <p class="sub">${G.name} has ${G.why}. Answer two grown-up questions to play.</p>
    <div id="body"></div>
    <div class="foot"><a href="/">← Back to the arcade</a><span>Your answer is remembered on this device for ${DAYS} days.</span></div>
  </div></div>`;
  const body = R.getElementById('body');

  // keep keys, clicks and taps away from the game while the check is up
  const block = e => { if (!e.composedPath().includes(host)) { e.stopImmediatePropagation(); if (e.type !== 'wheel' && e.cancelable && e.type.startsWith('key')) e.preventDefault(); } };
  const EVTS = ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'wheel', 'contextmenu'];
  EVTS.forEach(t => addEventListener(t, block, { capture: true, passive: false }));

  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let used = [], picks = [], step = 0;
  function newRound() {
    let pool = Q.map((q, i) => i).filter(i => !used.includes(i)); if (pool.length < 2) { used = []; pool = Q.map((q, i) => i); }
    picks = shuffle(pool).slice(0, 2); used.push(...picks); step = 0; ask();
  }
  function ask() {
    const [text, answers] = Q[picks[step]];
    const opts = shuffle(answers.map((a, i) => ({ a, ok: i === 0 })));
    body.innerHTML = `<div class="step">Question ${step + 1} of 2</div><p class="q">${text}</p>
      <div class="opts">${opts.map((o, i) => `<button type="button" data-ok="${o.ok ? 1 : 0}"><b>${i + 1}</b>${o.a}</button>`).join('')}</div>`;
    body.querySelectorAll('button').forEach(b => b.onclick = () => answer(b.dataset.ok === '1'));
  }
  function answer(ok) {
    if (!ok) return fail();
    if (++step < 2) return ask();
    pass();
  }
  function fail() {
    let s = 20;
    body.innerHTML = `<p class="msg">Not quite!</p><p class="wait">If you're a grown-up, you can have another go in <b id="s">${s}</b> seconds.<br>
      If you're not, there are loads of other games in the arcade 🕹️</p>`;
    const el = R.getElementById('s'), iv = setInterval(() => { s--; if (s <= 0) { clearInterval(iv); newRound(); } else el.textContent = s; }, 1000);
  }
  function pass() {
    try { localStorage.setItem(KEY, String(Date.now())); } catch (e) { }
    EVTS.forEach(t => removeEventListener(t, block, { capture: true }));
    host.remove(); hide.remove();
  }
  R.addEventListener('keydown', e => { const n = +e.key; if (n >= 1 && n <= 4) { const b = body.querySelectorAll('.opts button')[n - 1]; b && b.click(); } });
  newRound();
})();
