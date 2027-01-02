/* Kevarcade: "Get the app" and playing with no internet (homepage only).
 *
 * The homepage's 📲 Get the app button (#hbApp, or kevarcade.uk/#app) opens a panel with install steps for this device and a
 * Download button. Downloading registers /sw.js and copies the homepage and every game into the browser (cache kg-offline).
 * Nothing is switched on for anyone who doesn't ask for it. Opened as an installed app, it downloads by itself, because an
 * iPhone or iPad keeps an installed app's storage apart from Safari's.
 *
 * NO LIST TO KEEP UP TO DATE: the games come from SECTIONS, and each page is read for the files it mentions (/shared/…, ./x.js,
 * Google Fonts), and those files for theirs. A new game is picked up by itself, as long as it names its files in plain text.
 * NEEDS lists games that can't work without the server; ADULT games are only copied on a device that has passed the
 * grown-ups check. Every 6 hours online it asks the site what changed (ETag, so unchanged files cost next to nothing).
 * State: localStorage kg-offline { on, at (last full check), games: [ids ready], seen }. */
(function () {
  const btn = document.getElementById('hbApp'); if (!btn) return;
  const can = 'serviceWorker' in navigator && 'caches' in window && isSecureContext;
  const app = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  const NEEDS = ['d20', 'thingummy'], CACHE = 'kg-offline', OUT = 'kg-outbox', EVERY = 6 * 3600e3, AT_ONCE = 6;
  const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  let ST = ls.get('kg-offline', {}); const put = o => { ST = { ...ls.get('kg-offline', {}), ...o }; ls.set('kg-offline', ST); };
  const all = () => { const l = []; try { for (const s of SECTIONS) for (const g of s.games) l.push(g); } catch (e) { } return l; };
  const grown = () => { try { return !!localStorage.getItem('kg-grownup'); } catch (e) { return false; } };
  const adult = id => { try { return id in ADULT; } catch (e) { return false; } };
  const want = () => all().map(g => g.id).filter(id => !NEEDS.includes(id) && (!adult(id) || grown()));
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---- which device is this?
  const ua = navigator.userAgent, ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), ios = ipad || /iPhone|iPod/.test(ua);
  const fire = /Silk|KF[A-Z]{2,}/.test(ua), android = /Android/.test(ua) && !fire, ff = /Firefox/.test(ua), edge = /Edg\//.test(ua), saf = /Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS/.test(ua);

  // ==== DOWNLOADING ====
  let run = null, slots = 0; const waiters = [];
  const slot = async f => { if (slots >= AT_ONCE) await new Promise(r => waiters.push(r)); slots++; try { return await f(); } finally { slots--; const w = waiters.shift(); if (w) w(); } };
  // every file a page or script mentions
  function mentions(text, from) {
    const out = new Set(), add = (u, b) => { try { const x = new URL(u.replace(/&amp;/g, '&'), b || from); x.hash = ''; out.add(x.href); } catch (e) { } };
    for (const m of text.matchAll(/["'`(=]((?:\/shared|\/brand)\/[\w./-]+\.(?:js|css|png|jpg|woff2)(?:\?v=[\w.]+)?)/g)) if (!/share\.jpg/.test(m[1])) add(m[1]);
    for (const m of text.matchAll(/["'`](\.\.?\/[\w./-]+\.(?:js|css|png|jpg|woff2|json|wasm)(?:\?v=[\w.]+)?)["'`]/g)) add(m[1]);
    for (const m of text.matchAll(/https:\/\/fonts\.googleapis\.com\/css2?\?[^"'`\s)<>\\]+/g)) add(m[0]);
    return out;
  }
  async function download(quiet) {
    if (run) return run;
    run = (async () => {
      const cache = await caches.open(CACHE), done = new Map(), ids = want(), ready = [], P = { n: 0, of: ids.length, bad: 0, quiet };
      show(P);
      const isFont = u => /^https:\/\/fonts\./.test(u);
      // fetch one file (only if it changed): { ok, needs: files it mentions, save() }. It never waits for another file, as the shared scripts mention each other in circles
      async function one(url, soft) {
        const have = await cache.match(url), read = async (res, type) => {
          if (isFont(url)) return /css/.test(type) ? [...(await res.text()).matchAll(/\/\* ([\w-]+) \*\/\s*@font-face\s*\{[^}]*?url\((https:[^)]+)\)/g)].filter(m => m[1] === 'latin').map(m => m[2]) : [];   // only the ordinary alphabet
          return /html|javascript/.test(type) && !/three(\.module)?\.min\.js/.test(url) ? [...mentions(await res.text(), url)] : [];
        };
        const typeOf = r => r.headers.get('Content-Type') || '';
        if (have && isFont(url)) return { ok: true, needs: await read(have, typeOf(have)) };
        const h = {}; if (!isFont(url)) { h['x-kg-sync'] = '1'; const t = have && have.headers.get('ETag'), d = have && have.headers.get('Last-Modified'); if (t) h['If-None-Match'] = t; else if (d) h['If-Modified-Since'] = d; }
        let res = null; for (let go = 0; go < 3; go++) { try { res = await slot(() => fetch(url, isFont(url) ? {} : { headers: h, cache: 'no-store' })); if (res.status < 500) break; } catch (e) { res = null; if (soft) break; await new Promise(r => setTimeout(r, 700 * (go + 1))); } }
        if (!res || res.status >= 500) { if (soft) return { ok: false, needs: [] }; throw new Error('no answer: ' + url); }
        if (res.status === 304 && have) return { ok: true, needs: await read(have, typeOf(have)) };
        if (!res.ok) return { ok: false, needs: [] };                     // named in a comment, or gone from the site
        const copy = res.clone(), needs = await read(res, typeOf(res)); let saved = null;
        return { ok: true, needs, save: () => saved || (saved = cache.put(url, copy)) };
      }
      const file = (url, soft) => { if (!done.has(url)) done.set(url, one(url, soft)); return done.get(url); };
      // a page and everything it needs. The page itself is saved last, once all of that is there
      async function get(url, soft) {
        const top = await file(url, soft), seen = new Set([url]); let next = top.needs;
        while (next.length) { next = next.filter(u => !seen.has(u)); next.forEach(u => seen.add(u)); const got = await Promise.all(next.map(u => file(u, isFont(u)))); await Promise.all(got.map(f => f.save && f.save())); next = got.flatMap(f => f.needs); }
        if (top.save) await top.save(); return top.ok;
      }
      const O = location.origin;
      await Promise.all([get(O + '/'), ...['/site.webmanifest', '/favicon.ico', '/brand/icon-192.png', '/brand/icon-512.png', '/brand/apple-touch-icon.png'].map(u => get(O + u, true))]);
      // the last games played come first, then the rest in order
      const last = ls.get('kg-recent', []).map(x => x && x.g); ids.sort((a, b) => (last.includes(b) ? 1 : 0) - (last.includes(a) ? 1 : 0));
      let i = 0; const line = async () => { while (i < ids.length) { const id = ids[i++]; try { await get(O + '/thumbs/' + id + '.jpg', true); if (await get(O + '/' + id + '/')) ready.push(id); else P.bad++; } catch (e) { P.bad++; if (!navigator.onLine) throw e; } P.n++; show(P); put({ games: [...new Set([...(ST.games || []), ...ready])] }); } };
      await Promise.all([line(), line(), line(), line()]);
      all().forEach(g => { if (!ids.includes(g.id)) get(O + '/thumbs/' + g.id + '.jpg', true).catch(() => { }); });
      if (!P.bad) { for (const r of await cache.keys()) if (!done.has(r.url) && !/\/thumbs\//.test(r.url)) await cache.delete(r); put({ games: ready, at: Date.now() }); }
      else put({ at: 0 });
      P.end = true; show(P); return P;
    })().catch(e => { show({ fail: true, quiet }); }).finally(() => { run = null; mark(); });
    return run;
  }
  async function on() {                                                   // switch it on for this browser
    if (!can) return false;
    try { await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }); } catch (e) { return false; }
    put({ on: 1 }); try { navigator.storage && navigator.storage.persist && await navigator.storage.persist(); } catch (e) { }
    return true;
  }
  async function off() {
    try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); await caches.delete(CACHE); } catch (e) { }
    localStorage.removeItem('kg-offline'); ST = {}; mark(); bar('');
  }

  // ==== IS THERE ANY INTERNET? ====
  let net = navigator.onLine;
  async function ping() { if (!navigator.onLine) return false; try { const c = new AbortController(), t = setTimeout(() => c.abort(), 5000); const r = await fetch('/favicon.ico?ping=' + Date.now(), { method: 'HEAD', cache: 'no-store', signal: c.signal }); clearTimeout(t); return r.ok; } catch (e) { return false; } }
  // scores made with no internet
  async function post() {
    if (!can) return; let sent = 0; const c = await caches.open(OUT), uid = window.KGScores && KGScores.uid ? KGScores.uid() : null;
    for (const k of await c.keys()) {
      try { const b = await (await c.match(k)).json(); if (uid) b.uid = uid;
        const r = await fetch(new URL(k.url).pathname, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-kg-sync': '1' }, body: JSON.stringify(b) });
        if (r.ok) sent++; if (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 429)) await c.delete(k); else break;
      } catch (e) { break; }
    }
    if (sent) bar(`🏆 Sent ${sent} high score${sent > 1 ? 's' : ''} from while you had no internet`, 'ok', 7000);
  }

  // ==== WHAT YOU SEE ====
  const css = document.createElement('style'); css.textContent = `
  .of-bar { position: fixed; left: 50%; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 8000; width: min(460px, calc(100vw - 20px)); box-sizing: border-box; display: flex; align-items: center; gap: 12px;
    background: #1b0a26; color: #ffe9c4; border: 2px solid #ffd23f; border-radius: 16px; padding: 11px 14px; font: 600 .92rem/1.35 system-ui, sans-serif; box-shadow: 0 12px 34px rgba(0,0,0,.55); }
  .of-bar[hidden] { display: none; } .of-bar.ok { border-color: #4be37a; } .of-bar.no { border-color: #7ff0ff; }
  .of-bar > div { flex: 1; min-width: 0; } .of-bar button { flex: none; font: 800 .85rem system-ui, sans-serif; border: 0; border-radius: 999px; padding: 9px 14px; min-height: 40px; background: #ffd23f; color: #2a1d00; cursor: pointer; }
  .of-pb { height: 10px; border-radius: 99px; background: rgba(255,255,255,.16); overflow: hidden; margin-top: 7px; } .of-pb i { display: block; height: 100%; background: linear-gradient(90deg, #ffd23f, #4be37a); border-radius: 99px; transition: width .3s; }
  .of-back { position: fixed; inset: 0; z-index: 9004; background: rgba(10, 2, 16, .78); display: grid; place-items: center; padding: 14px; overflow: auto; }
  .of { width: min(480px, 100%); box-sizing: border-box; background: #1b0a26; color: #ffe9c4; border: 3px solid #ffd23f; border-radius: 20px; padding: 18px; position: relative; font: 500 1rem/1.45 system-ui, sans-serif; text-align: left; }
  .of h2 { margin: 0 34px 8px 0; font: 400 1rem/1.5 'Press Start 2P', monospace; color: #ffd23f; } .of p { margin: 0 0 12px; }
  .of .x { position: absolute; top: 8px; right: 8px; width: 44px; height: 44px; background: none; border: 0; color: #ffe9c4; font-size: 1.2rem; cursor: pointer; }
  .of ol { margin: 0; padding: 0; list-style: none; counter-reset: s; } .of li { counter-increment: s; position: relative; padding: 0 0 12px 40px; min-height: 30px; }
  .of li:before { content: counter(s); position: absolute; left: 0; top: -2px; width: 28px; height: 28px; border-radius: 50%; background: #ffd23f; color: #2a1d00; font-weight: 800; display: grid; place-items: center; }
  .of li b { color: #fff; } .of .go { width: 100%; font: 800 1.05rem system-ui, sans-serif; border: 0; border-radius: 14px; padding: 15px; background: #ffd23f; color: #2a1d00; box-shadow: 0 4px 0 #a07a00; cursor: pointer; margin: 2px 0 14px; }
  .of .lk { font: 600 .88rem system-ui, sans-serif; background: none; border: 0; padding: 8px 0; color: #7ff0ff; text-decoration: underline; cursor: pointer; }
  .of .nb { font-size: .9rem; color: #e9c9a6; border-top: 1px solid rgba(255,214,120,.25); padding-top: 12px; margin: 4px 0 0; }
  body.kg-nonet .online-row, body.kg-nonet .tables, body.kg-nonet .nrate, body.kg-nonet #hbReq, body.kg-nonet #mbReq, body.kg-nonet #dailyRow, body.kg-nonet .champ, body.kg-nonet .foot { display: none !important; }
  .card.of-no, .feat.of-no { opacity: .45; filter: grayscale(.8); }`;
  document.head.appendChild(css);
  const B = document.createElement('div'); B.className = 'of-bar'; B.hidden = true; B.setAttribute('role', 'status'); document.body.appendChild(B); let bt = 0;
  function bar(html, cls = '', ms = 0, act) { clearTimeout(bt); B.hidden = !html; if (!html) return; B.className = 'of-bar ' + cls; B.innerHTML = `<div>${html}</div>` + (act ? `<button type="button">${act[0]}</button>` : ''); if (act) B.querySelector('button').onclick = act[1]; if (ms) bt = setTimeout(() => { B.hidden = true; }, ms); }
  const count = () => (ST.games || []).length;
  function show(P) {
    if (P.fail) return P.quiet && count() ? bar('') : bar(net ? 'The download stopped before the end.' : 'The internet dropped out part way.', '', 0, ['Carry on', () => download()]);
    if (P.quiet && !P.end) return;
    if (!P.end) return bar(`📥 Saving the games: ${P.n} of ${P.of}<div class="of-pb"><i style="width:${Math.max(3, P.n / P.of * 100)}%"></i></div><div style="font-weight:500;font-size:.82rem;margin-top:5px">Stay on wifi and leave this open.</div>`);
    if (P.quiet) return;
    if (P.bad) return bar(`${P.bad} game${P.bad > 1 ? 's' : ''} didn’t save.`, '', 0, ['Try again', () => download()]);
    bar(`✅ All ${P.of} games are saved. They work with no internet now!`, 'ok', 0, ['Great', () => bar('')]);
  }
  // with no internet: grey out what can't be played, and say so
  function mark() {
    document.body.classList.toggle('kg-nonet', !net); const ok = new Set(ST.games || []);
    document.querySelectorAll('.card, .feat').forEach(c => { const a = c.matches('a') ? c : c.querySelector('a.cover'), m = a && /^\/([a-z0-9-]+)\/$/.exec(a.getAttribute('href') || ''); c.classList.toggle('of-no', !net && !!m && !ok.has(m[1])); });
    btn.innerHTML = app || ST.on ? '<span aria-hidden="true">📥</span><span>Offline</span>' : '<span aria-hidden="true">📲</span><span>Get app</span>';
  }
  document.addEventListener('click', e => {
    if (net) return; const a = e.target.closest('a[href]'), m = a && /^\/([a-z0-9-]+)\/$/.exec(a.getAttribute('href')); if (!m || (ST.games || []).includes(m[1])) return;
    e.preventDefault(); e.stopPropagation(); bar(NEEDS.includes(m[1]) ? '🔌 That one only works with the internet.' : '🔌 That one isn’t saved on this device.', 'no', 4000);
  }, true);

  // the steps for getting it on to this device
  function steps() {
    if (ios) return `<ol>${saf ? '' : `<li>Open <b>kevarcade.uk</b> in <b>Safari</b>.</li>`}<li>Tap <b>Share</b> (the square with an arrow pointing up). If you can’t see it, tap <b>•••</b> first.</li><li>Scroll down and tap <b>Add to Home Screen</b>. If there’s an <b>Open as Web App</b> switch, leave it on. Tap <b>Add</b>.</li>
      <li>Open <b>Kevarcade</b> from the new icon, still on wifi. It saves all the games by itself. Wait for the green ✅.</li></ol>`;
    if (fire) return `<p>Amazon Fire tablets don’t let websites install as apps, but you can try saving the games in the browser: tap the button, wait for the green ✅, then bookmark this page and open it from the bookmark. <b>Turn the wifi off and test it before you rely on it.</b></p>`;
    if (window.KGInstall) return '';
    if (android) return `<ol><li>Tap the browser’s menu (<b>⋮</b>) and choose <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Open <b>Kevarcade</b> from the new icon, still on wifi. It saves all the games by itself. Wait for the green ✅.</li></ol>`;
    if (saf) return `<ol><li>In the menu bar choose <b>File</b>, then <b>Add to Dock</b>.</li><li>Open <b>Kevarcade</b> from the Dock, still online. It saves all the games by itself. Wait for the green ✅.</li></ol>`;
    if (ff) return `<p>This browser may not install apps, but it can still save the games. Press the button, wait for the green ✅, and bookmark this page. For a proper app icon, use Chrome or Edge.</p>`;
    return `<ol><li>In Chrome or Edge, look for the <b>install icon</b> at the right-hand end of the address bar, or open the browser’s menu and choose <b>Install</b>.</li><li>Open <b>Kevarcade</b> from the new icon, still online. It saves all the games by itself. Wait for the green ✅.</li></ol>`;
  }
  function open() {
    const back = document.createElement('div'); back.className = 'of-back'; const n = count(), full = ST.at && n;
    const own = ST.on || app, direct = !ios && can;          // on an iPhone or iPad the games must be saved from the icon, not from Safari
    back.innerHTML = `<div class="of" role="dialog" aria-label="Kevarcade app"><button type="button" class="x" aria-label="Close">✕</button>
      ${!can ? `<h2>📲 Kevarcade app</h2><p>This browser can’t save the games. Try Chrome, Edge or Safari.</p>` : own ? `<h2>📥 Offline games</h2>
        <p>${full ? `✅ <b>${n} games</b> are saved on this device and work with no internet.` : n ? `<b>${n} of ${want().length}</b> games are saved so far.` : 'No games are saved yet.'}</p>
        ${net ? `<button type="button" class="go" data-a="dl">${full ? '🔄 Check for new games' : '📥 Save all the games'}</button>` : '<p>There’s no internet right now. New games and updates come next time there is.</p>'}`
      : `<h2>📲 Get the Kevarcade app</h2><p>Put the arcade on this device and play with <b>no internet</b>: in the car, on a plane, anywhere. You only need wifi once, to save the games (about 30 MB).</p>
        ${window.KGInstall ? '<button type="button" class="go" data-a="in">📲 Install Kevarcade</button>' : ''}${steps()}
        ${direct && !window.KGInstall && (fire || ff) ? '<button type="button" class="go" data-a="dl">📥 Save all the games here</button>' : direct ? '<button type="button" class="lk" data-a="dl">Or just save the games in this browser</button>' : ''}`}
      <p class="nb">High scores you get with no internet are kept, and sent next time you open the arcade online. Online play, d20 Tales and Thingummy still need the internet.${ios && !own ? ' The app starts with its own saves, so to bring yours over use 🎟️ My pass.' : ''}</p>
      ${ST.on ? `<button type="button" class="lk" data-a="off">Remove the saved games</button>` : ''}</div>`;
    document.body.appendChild(back); const shut = () => back.remove();
    back.addEventListener('click', async e => {
      if (e.target === back || e.target.closest('.x')) return shut(); const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'off') { if (b.dataset.sure) { shut(); await off(); bar('Saved games removed. Your progress and scores are still here.', '', 5000); } else { b.dataset.sure = 1; b.textContent = 'Tap again to remove them (your progress stays)'; } return; }
      if (b.dataset.a === 'in') { const p = window.KGInstall; window.KGInstall = null; p.prompt(); const c = await p.userChoice.catch(() => ({})); if (c.outcome !== 'accepted') { shut(); return; } }
      shut(); if (await on()) download(); else bar('This browser wouldn’t save the games. A private window can’t; try a normal one.', '', 7000);
    });
    addEventListener('keydown', function k(e) { if (e.key === 'Escape') { shut(); removeEventListener('keydown', k); } });
  }
  btn.onclick = open;
  if (location.hash === '#app') setTimeout(open, 300);
  addEventListener('hashchange', () => { if (location.hash === '#app') open(); });

  // ==== STARTING UP ====
  async function start() {
    net = await ping(); mark();
    if (!can) return;
    if (net) {
      if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage('net-ok');
      if (ST.on || app) { const had = ST.on; if (!await on()) return; post(); const fresh = want().some(id => !(ST.games || []).includes(id)), cn = navigator.connection || {};
        if (!count() || !ST.at) { if (cn.saveData || cn.type === 'cellular') bar(`📥 Save the games so they work with no internet? About 30 MB.`, '', 0, ['Save', () => download()]); else download(); }
        else if (fresh || Date.now() - ST.at > EVERY) download(true); }
    } else if (ST.on) bar(`✈️ No internet, no problem: ${count()} games are ready to play.`, 'no', 6000);
  }
  addEventListener('online', start); addEventListener('offline', () => { net = false; mark(); });
  // cards are drawn again when the device filter or picks change
  new MutationObserver(() => { if (!net) { clearTimeout(mark.t); mark.t = setTimeout(mark, 60); } }).observe(document.getElementById('list'), { childList: true, subtree: true });
  start();
  window.KGOffline = { open, download, on, off, get state() { return ST; }, get net() { return net; }, mentions };
})();
