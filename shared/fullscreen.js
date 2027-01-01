/* Kevarcade: full screen for a game. Put data-full on any button: it turns full screen on and off.
 * <span class="kgf0"> inside it shows while it is off, <span class="kgf1"> while it is on. KGFull.icon is the picture.
 * Moving to another page always drops out of full screen (a browser rule), so a game that was full screen goes back
 * to it on the first tap of the next page that loads this. An iPhone can't do it for a web page: the button says how to
 * get the same thing from the Home Screen. Hidden when the game is already running as an app.
 * Bump fullscreen.js?v=N in every page that loads it after a change.
 */
(function () {
  const d = document, h = d.documentElement, KEY = 'kg-full', can = !!(d.fullscreenEnabled || d.webkitFullscreenEnabled), on = () => !!(d.fullscreenElement || d.webkitFullscreenElement);
  const app = !!navigator.standalone || matchMedia('(display-mode: standalone)').matches, ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const put = v => { try { v ? sessionStorage.setItem(KEY, Date.now()) : sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ } };
  const enter = async () => { try { const f = h.requestFullscreen || h.webkitRequestFullscreen; await f.call(h, { navigationUI: 'hide' }); } catch (e) { /* the browser said no */ } };
  const leave = () => { put(0); const f = d.exitFullscreen || d.webkitExitFullscreen; if (f) f.call(d); };
  const st = d.createElement('style'); st.textContent = `html.kgfull .kgf0,html:not(.kgfull) .kgf1{display:none!important}html.kgapp [data-full]{display:none!important}
  .kgf-b{position:fixed;inset:0;z-index:2147483647;background:rgba(8,28,21,.66);display:grid;place-items:center;padding:14px}.kgf-b div{background:#fff;color:#15231d;border-radius:16px;padding:18px;width:min(420px,100%);font:500 17px/1.4 system-ui,sans-serif;text-align:left}.kgf-b b{display:block;font-size:21px;margin-bottom:8px}.kgf-b p{margin:0 0 10px}.kgf-b button{width:100%;min-height:48px;border:0;border-radius:12px;background:#12392d;color:#fff;font:700 17px system-ui,sans-serif}`; d.head.appendChild(st);
  if (app || !can && !ios) h.classList.add('kgapp');
  function tip() {
    const b = d.createElement('div'); b.className = 'kgf-b'; b.innerHTML = `<div role="dialog" aria-label="Full screen"><b>Full screen on an iPhone</b><p>An iPhone won’t let a web page fill the screen, but this does the same job:</p><p>1. Tap the Share button in Safari.<br>2. Choose <strong>Add to Home Screen</strong>.<br>3. Open the game from there.</p><p>It may start you off with a new save, so do it before you get too far.</p><button>Got it</button></div>`;
    ['pointerdown', 'pointerup', 'touchstart', 'mousedown'].forEach(t => b.addEventListener(t, e => e.stopPropagation(), { passive: true })); b.addEventListener('click', e => { e.stopPropagation(); if (e.target === b || e.target.tagName === 'BUTTON') b.remove(); }); d.body.appendChild(b);
  }
  const toggle = () => { if (!can) return ios && !app ? tip() : 0; return on() ? leave() : enter(); };
  let was = 0; const seen = () => { const o = on(); h.classList.toggle('kgfull', o); if (o) put(1); else { was = Date.now(); setTimeout(() => { if (!on()) put(0); }, 400); } setTimeout(() => dispatchEvent(new Event('resize')), 60); };
  d.addEventListener('fullscreenchange', seen); d.addEventListener('webkitfullscreenchange', seen);
  addEventListener('pagehide', () => { if (on() || Date.now() - was < 400) put(1); });
  d.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-full]'); if (b) { b.blur(); toggle(); } });
  let back = 0; try { back = +sessionStorage.getItem(KEY) || 0; } catch (e) { /* ignore */ }
  if (can && !app && back && Date.now() - back < 36e5) { put(0); const go = e => { d.removeEventListener('click', go, true); if (!(e.target.closest && e.target.closest('[data-full],a[href]')) && !on()) enter(); }; d.addEventListener('click', go, true); }
  window.KGFull = { toggle, on, can, icon: '<svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-.2em" aria-hidden="true"><g class="kgf0"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></g><g class="kgf1"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></g></svg>' };
})();
