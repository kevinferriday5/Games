/* Kevarcade cloud saves for game pages (loaded by /shared/tracker.js on every game).
 *
 * Every game keeps its save in the browser (localStorage). This copies the game's keys up to Kevarcade
 * (/api/saves/<game>) whenever they change, under the player's browser ID (kg-uid). A Kevarcade pass code
 * (homepage, 🎟️ button) moves that ID to another device, and then this offers "Load your cloud save?".
 *
 * Which keys belong to a game: the prefixes in PREFIX below, plus any other key the game page writes
 * (learned in kg-cs-learn). Shared kg-* keys are never copied. kg-cs-meta remembers, per key, the
 * server time and a hash of the value at the last sync, so we can tell who changed what:
 *   only this device changed it        -> upload
 *   only the cloud changed it          -> offer to load it (the game is reloaded with the cloud save)
 *   both changed / never synced here   -> ask which to keep
 * ("changed here" looks at the save as it was before the game ran this visit, from KG_LS_START in scoreboard.js.)
 * While a question is open nothing is uploaded, so a fresh save can't overwrite the cloud by accident.
 * Saves over 2 KB are gzipped and sent as base64 (CompressionStream), so big saves fit Nginx's 1 MB limit.
 */
(function () {
  if (window.KGCloud) return;
  const m = location.pathname.match(/^\/([a-z0-9][a-z0-9-]{0,39})\/(?:index\.html)?$/);
  if (!m || ['admin', 'shared', 'brand', 'thumbs'].includes(m[1])) return;
  const game = m[1];
  let LS; try { LS = window.localStorage; LS.getItem('kg-uid'); } catch (e) { return; }

  const PREFIX = {
    archerclub: ['archertd_'], ashvale: ['ashvale_'], athleticsclub: ['athleticsclub'], basketballclub: ['basketballclub-'],
    blastlings: ['blastlings.'], bullsbears: ['bbbi-', 'bullsbears'], burstbuddies: ['burstbuddies-'], caferush: ['cafeRush.'], clonebreak: ['clonebreak-'],
    coldfall: ['coldfall-'], crumblekeep: ['crumblekeep'], crunchkings: ['crunchkings-'], deadcentre: ['deadcentre-'], deepdrop: ['deepdrop-'], nanschippy: ['nanschippy-'], knockitoff: ['knockitoff-'], bangersmash: ['bangersmash-'], deepdrop5: ['deepdrop5-'], deepdrop2: ['deepdrop2-'], deepdrop3: ['deepdrop3-'], deepdrop4: ['deepdrop4-'], deepkeep: ['deepkeep-'], dopewars: ['dw-'],
    earthshapers: ['earthshapers-'], earthshapers2: ['earthshapers2-'], emberwood: ['emberwood-'], flickstar: ['flickstar-'],
    fragrantharbour: ['fragrantharbour.'], fruitmerge: ['fruitmerge.'], geckogobble: ['geckogobble-'], glowpane: ['glowpane-'], godspan: ['godspan.'],
    grandprix: ['gpm.'], gravewake: ['gravewake.'], hollowgate: ['hollowgate_'], horsearcher: ['horsearcher-'], knucklealley: ['knucklealley-'],
    parcelrush: ['parcelrush-'], portallords: ['portal-lords-'], ringwarden: ['ringwarden-'], rimefall: ['rimefall.'], rugbyclub: ['rugbyclub.', 'rugby.'],
    katescoloursort: ['katescoloursort-'], moggymerge: ['moggymerge-'], toastrack: ['toastrack-'], nightbus: ['nightbus-'], sockdrawer: ['sockdrawer-'], littlelanterns: ['littlelanterns-'], tidyup: ['tidyup-'], marbellous: ['marbellous-'], elevenses: ['elevenses-'], skylob: ['skylob-v'], tennischampion: ['tennischampion-v'], wellyit: ['wellyit-'], boingvoyage: ['boingvoyage-'], hookedonbooks: ['hookedonbooks-'], shushhour: ['shushhour-'], wriggleroom: ['wriggleroom-'],
    schooloffish1: ['schooloffish1-'], shellstorm: ['shellstorm'], snake: ['snake-'], spellwrack: ['sw-', 'spellwrack'], sproutfall: ['sproutfall-'],
    tattoriches: ['tattoriches-'], mytennisclub: ['mytennisclub-'], firsttoseven: ['firsttoseven-'], tennisclub: ['tennisclub-'], warcrafting: ['wc.'], neonmandate: ['neonmandate.'], wordwood: ['wordwood-'],
  };
  const mine0 = PREFIX[game] || [game];
  const theirs = Object.entries(PREFIX).filter(([g]) => g !== game).flatMap(([, p]) => p);
  const jget = (k, d) => { try { return JSON.parse(LS.getItem(k)) || d; } catch (e) { return d; } };
  const oSet = Storage.prototype.setItem, oRem = Storage.prototype.removeItem;
  const put = (k, v) => { try { oSet.call(LS, k, v); } catch (e) { } };

  let uid = LS.getItem('kg-uid');
  if (!uid || !/^[A-Za-z0-9_-]{8,64}$/.test(uid)) {
    uid = ((window.crypto && crypto.randomUUID && crypto.randomUUID()) || (Math.random().toString(36).slice(2) + Date.now().toString(36))).replace(/[^A-Za-z0-9_-]/g, '');
    put('kg-uid', uid);
  }
  const learnAll = jget('kg-cs-learn', {}), learned = new Set(learnAll[game] || []);
  let metaAll = jget('kg-cs-meta', {});
  if (metaAll.uid !== uid) metaAll = { uid, games: {} };          // a pass code switched this browser's ID
  const meta = metaAll.games[game] = metaAll.games[game] || {};
  const saveMeta = () => put('kg-cs-meta', JSON.stringify(metaAll));

  const START = window.KG_LS_START || null;   // set by /shared/scoreboard.js before the game runs, if the game uses it
  const isMine = k => !k.startsWith('kg-') && (mine0.some(p => k.startsWith(p)) || learned.has(k)) && !/probe$/.test(k);
  const foreign = k => k.startsWith('kg-') || theirs.some(p => k.startsWith(p));
  function learn(k) {
    if (learned.has(k) || foreign(k) || /probe$/.test(k) || mine0.some(p => k.startsWith(p))) return;
    learned.add(k); learnAll[game] = [...learned]; put('kg-cs-learn', JSON.stringify(learnAll));
  }
  function hash(s) {
    if (s == null) return 'x';
    let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36) + '.' + s.length;
  }
  const localKeys = () => { const out = []; for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && isMine(k)) out.push(k); } return out; };

  // ---- spot changes: wrap setItem/removeItem (writes after this loads) and re-scan now and then (writes before)
  let frozen = false; const dirty = new Set();
  Storage.prototype.setItem = function (k, v) {
    if (this === LS) {
      k = String(k);
      if (frozen && isMine(k)) return;
      if (!foreign(k)) { learn(k); if (isMine(k)) { dirty.add(k); soon(); } }
    }
    return oSet.call(this, k, v);
  };
  Storage.prototype.removeItem = function (k) {
    if (this === LS) { k = String(k); if (frozen && isMine(k)) return; if (isMine(k)) { dirty.add(k); soon(); } }
    return oRem.call(this, k);
  };

  // ---- packing: gzip + base64 for anything over 2 KB
  async function pack(v) {
    if (v == null) return { enc: 'gone', data: '' };
    if (v.length < 2048 || !window.CompressionStream) return { enc: 'raw', data: v };
    try {
      const buf = await new Response(new Blob([v]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
      const b = new Uint8Array(buf); let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      return { enc: 'gz64', data: btoa(s) };
    } catch (e) { return { enc: 'raw', data: v }; }
  }
  async function unpack(c) {
    if (c.enc === 'gone') return null;
    if (c.enc !== 'gz64') return c.data;
    const bin = atob(c.data), b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }

  // ---- uploading
  let pending = false, busy = false, timer = 0, told = false, lastOk = 0;
  function soon() { if (!timer) timer = setTimeout(() => { timer = 0; flush(); }, 6000); }   // at most one upload round per 6 s
  async function flush() {
    if (pending || busy || !ready) return;
    busy = true;
    try {
      for (const k of new Set([...dirty, ...localKeys()])) {
        dirty.delete(k);
        const v = LS.getItem(k), h = hash(v);
        if (meta[k] && meta[k].h === h) continue;
        if (v == null && !meta[k]) continue;
        const p = await pack(v);
        if (p.data.length > 1000000) { console.warn('[Kevarcade] save too big for the cloud:', k); continue; }
        const r = await fetch('/api/saves/' + game, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid, k, enc: p.enc, data: p.data, size: v ? v.length : 0 }) });
        if (!r.ok) { dirty.add(k); break; }
        const j = await r.json(); meta[k] = { ts: j.ts, h }; saveMeta(); lastOk = Date.now();
        if (!told) { told = true; firstTimeNote(); }
      }
    } catch (e) { }
    busy = false;
  }
  setInterval(() => { if (document.visibilityState === 'visible') flush(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

  // ---- on load: compare with the cloud
  let ready = false;
  async function check() {
    let cloud;
    try { const r = await fetch('/api/saves/' + game + '?uid=' + encodeURIComponent(uid), { cache: 'no-store' }); if (!r.ok) return; cloud = (await r.json()).keys || []; }
    catch (e) { return; }
    const C = {}; cloud.forEach(c => { C[c.k] = c; if (!foreign(c.k)) learn(c.k); });
    let cloudNewer = false, localChanged = false, newest = 0;
    for (const k of new Set([...Object.keys(C), ...localKeys()])) {
      const c = C[k], v = LS.getItem(k), h = hash(v), mk = meta[k];
      // what the save was before the game touched it this visit (games often re-save on load; that isn't new progress)
      const v0 = START ? (k in START ? START[k] : null) : v;
      if (c) {
        let cv; try { cv = await unpack(c); } catch (e) { continue; }
        if (hash(cv) === h) { meta[k] = { ts: c.ts, h }; continue; }        // already the same
        if (!mk || c.ts > mk.ts) { cloudNewer = true; newest = Math.max(newest, c.ts); }
        if (v0 != null && (!mk || mk.h !== hash(v0))) localChanged = true;
      }
    }
    saveMeta();
    if (!cloudNewer) { ready = true; flush(); return; }
    pending = true; ready = true;
    ask(localChanged && localKeys().length > 0, newest, C);
  }
  async function loadCloud(C) {
    const vals = {};
    for (const k in C) { try { vals[k] = await unpack(C[k]); } catch (e) { } }
    frozen = true;                                   // stop the game saving over it while the page reloads
    for (const k in vals) { if (vals[k] == null) oRem.call(LS, k); else put(k, vals[k]); meta[k] = { ts: C[k].ts, h: hash(vals[k]) }; }
    saveMeta();
    location.reload();
  }
  function keepLocal(C) {
    for (const k in C) if (!meta[k] || C[k].ts > meta[k].ts) meta[k] = { ts: C[k].ts, h: 'mine' };  // so ours uploads over it
    saveMeta(); pending = false; flush();
  }

  // ---- little panel (shadow root, so the game's CSS can't touch it)
  const ago = ts => { const s = Math.max(0, (Date.now() - ts) / 1000); if (s < 90) return 'just now'; const mi = Math.round(s / 60); if (mi < 60) return mi + ' minutes ago';
    const h = Math.round(mi / 60); if (h < 36) return h + (h === 1 ? ' hour ago' : ' hours ago'); const d = Math.round(h / 24); return d + ' days ago'; };
  function panel(html, buttons, autoClose) {
    const show = () => {
      if (!document.body) return void document.addEventListener('DOMContentLoaded', show, { once: true });
      const host = document.createElement('div'); host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483001';
      const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
      root.innerHTML = `<style>
        .b{position:fixed;left:50%;top:14px;transform:translate(-50%,-20px);opacity:0;transition:.25s;width:min(440px,calc(100vw - 24px));box-sizing:border-box;
          background:#1b0a26;color:#ffe9c4;border:2px solid #ffd23f;border-radius:16px;padding:14px 16px;box-shadow:0 12px 40px rgba(0,0,0,.6);
          font:500 14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
        .b.on{transform:translate(-50%,0);opacity:1}
        h3{margin:0 0 6px;font-size:16px;color:#fff}
        p{margin:0 0 10px} b{color:#ffd23f}
        .r{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
        button{font:700 13px system-ui,sans-serif;border-radius:999px;padding:8px 14px;cursor:pointer;border:2px solid #ffd23f;background:transparent;color:#ffe9c4}
        button.y{background:#ffd23f;color:#2a1d00}</style><div class="b" role="dialog">${html}<div class="r"></div></div>`;
      const box = root.querySelector('.b'), row = root.querySelector('.r');
      const close = () => { box.classList.remove('on'); setTimeout(() => host.remove(), 300); };
      buttons.forEach(([label, cls, fn]) => { const b = document.createElement('button'); b.textContent = label; b.className = cls || ''; b.onclick = () => { close(); fn && fn(); }; row.appendChild(b); });
      ['keydown', 'keyup', 'pointerdown', 'mousedown', 'click', 'touchstart', 'wheel'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
      document.body.appendChild(host); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('on')));
      if (autoClose) setTimeout(close, autoClose);
    };
    show();
  }
  function ask(conflict, ts, C) {
    if (conflict) {
      panel(`<h3>☁️ Which save do you want?</h3><p>Your <b>Kevarcade pass</b> has a cloud save for this game from <b>${ago(ts)}</b>, and this device has its own, different save.</p>
        <p>Load the cloud save to carry on where you left off on your other device, or keep this one (it replaces the cloud save).</p>`,
        [['Keep this device’s save', '', () => keepLocal(C)], ['Load cloud save', 'y', () => loadCloud(C)]]);
    } else {
      panel(`<h3>☁️ Cloud save found</h3><p>Your <b>Kevarcade pass</b> has a save for this game from <b>${ago(ts)}</b>, newer than the one on this device. Load it and carry on?</p>`,
        [['Not now', '', () => { }], ['Load my save', 'y', () => loadCloud(C)]]);
    }
  }
  function firstTimeNote() {
    if (LS.getItem('kg-cs-told')) return; put('kg-cs-told', '1');
    panel(`<h3>☁️ Your progress is backed up</h3><p>Kevarcade now keeps a copy of your saves. To <b>move your saves to another phone, tablet or computer</b>, get your <b>pass code</b> from the 🎟️ button on the Kevarcade homepage and type it in there.</p>`,
      [['Got it', 'y', null]], 14000);
  }

  window.KGCloud = { game, flush: () => flush(), get status() { return { pending, lastOk, keys: localKeys() }; } };
  check();
})();
