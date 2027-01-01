/* Kevarcade: shared online high scores.
 *
 *   KGScores.submit(game, board, score, meta, name)  save a score (each player keeps their best)
 *   KGScores.show(game, board, { title, label, fmt })  open the high-score table
 *
 * The player's name is asked for once and remembered in this browser.
 * Scores are stored by the score service on the server (/api/scores/...).
 */
(function () {
  // Cloud saves: remember how the saves looked before the game touched them this visit (see /shared/cloudsave.js)
  try {
    if (!window.KG_LS_START) { const s0 = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && !k.startsWith('kg-')) s0[k] = localStorage.getItem(k); } window.KG_LS_START = s0; }
  } catch (e) { }
  // Count play time on game pages (anonymous; see /shared/tracker.js)
  if (!window.KGTrack && !document.querySelector('script[src="/shared/tracker.js"]')) {
    const t = document.createElement('script'); t.src = '/shared/tracker.js'; t.defer = true; (document.head || document.documentElement).appendChild(t);
  }
  const API = '/api/scores/';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
  };
  function uid() {
    let u = store.get('kg-uid');
    if (!u || !/^[A-Za-z0-9_-]{8,64}$/.test(u)) {
      u = ((window.crypto && crypto.randomUUID && crypto.randomUUID()) || (Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2))).replace(/[^A-Za-z0-9_-]/g, '');
      store.set('kg-uid', u);
    }
    return u;
  }
  const getName = () => store.get('kg-name') || '';
  const setName = n => { store.set('kg-name', String(n).trim().slice(0, 22)); setTimeout(checkSaved, 0); };
  // Names have to be fit for everybody: the server says yes, or gives a friendly one to use instead (_server/names.py).
  async function checkName(n) {
    try {
      const r = await fetch(API + 'name', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: n }) });
      const j = r.ok ? await r.json() : null; return j && typeof j.ok === 'boolean' ? j : { ok: true, name: n, later: 1 };
    } catch (e) { return { ok: true, name: n, later: 1 }; }          // no internet: the server checks it when a score goes up
  }
  // A name kept in this browser from before, or typed into a game's own name box, gets the same check (once per name)
  async function checkSaved() {
    const n = getName(); if (!n || store.get('kg-name-ok') === n) return;
    const j = await checkName(n); if (j.later || getName() !== n) return;
    if (!j.ok) store.set('kg-name', j.name);
    store.set('kg-name-ok', getName());
  }
  setTimeout(checkSaved, 1500);

  // ------------------------------------------------------------- look
  const css = `
  .kgs-back{position:fixed;inset:0;z-index:2147483000;background:rgba(5,6,12,.72);display:grid;place-items:center;padding:16px;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eef0ff;animation:kgs-in .18s ease-out}
  .kgs-box{width:min(520px,94vw);max-height:88vh;overflow:auto;background:linear-gradient(180deg,#1c2036,#141729);border:1px solid #343a5e;border-radius:16px;padding:20px 22px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
  .kgs-box h2{margin:0 0 2px;font-size:22px;letter-spacing:-.01em}
  .kgs-sub{margin:0 0 14px;color:#9aa1c8;font-size:13px}
  .kgs-t{width:100%;border-collapse:collapse}
  .kgs-t th{text-align:left;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8a91b8;padding:6px 8px;border-bottom:1px solid #2c3254}
  .kgs-t td{padding:8px;border-bottom:1px solid #22274a}
  .kgs-t td.n,.kgs-t th.n{text-align:right;font-variant-numeric:tabular-nums}
  .kgs-t tr.me td{color:#ffd45e;font-weight:700}
  .kgs-t td.r{width:34px;color:#8a91b8}
  .kgs-t tr:nth-child(1) td.r{color:#ffd45e}.kgs-t tr:nth-child(2) td.r{color:#cfd5e6}.kgs-t tr:nth-child(3) td.r{color:#e0a06a}
  .kgs-x{color:#8a91b8;font-size:12px}
  .kgs-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;align-items:center}
  .kgs-row .sp{flex:1}
  .kgs-b{font:inherit;font-weight:700;cursor:pointer;border:0;border-radius:10px;padding:9px 16px;background:#7c9cff;color:#0c1024}
  .kgs-b.g{background:transparent;color:#cfd5f5;box-shadow:inset 0 0 0 1px #3a4170}
  .kgs-b:hover{filter:brightness(1.1)}
  .kgs-in{width:100%;font:inherit;font-size:17px;padding:10px 12px;border-radius:10px;border:1px solid #3a4170;background:#0e1122;color:#fff;margin-top:6px}
  .kgs-bad{color:#ffd45e;margin:10px 0 0;font-size:14.5px}.kgs-bad:empty{display:none}.kgs-b:disabled{opacity:.6}
  .kgs-empty{color:#9aa1c8;padding:18px 0;text-align:center}
  @keyframes kgs-in{from{opacity:0}to{opacity:1}}`;
  function ensureCss() {
    if (document.getElementById('kgs-css')) return;
    const s = document.createElement('style'); s.id = 'kgs-css'; s.textContent = css; document.head.appendChild(s);
  }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function overlay() {
    ensureCss();
    const back = el('div', 'kgs-back'), box = el('div', 'kgs-box');
    back.appendChild(box); document.body.appendChild(back);
    // Keep the game from reacting to keys while this is open, but let typing into the box work.
    const outside = e => { if (back.contains(e.target)) return; e.stopPropagation(); if (e.type === 'keydown' && e.key === 'Escape') close(); };
    const inside = e => { e.stopPropagation(); if (e.type === 'keydown' && e.key === 'Escape') close(); };
    function close() { ['keydown', 'keyup'].forEach(t => window.removeEventListener(t, outside, true)); back.remove(); }
    ['keydown', 'keyup'].forEach(t => { window.addEventListener(t, outside, true); back.addEventListener(t, inside); });
    back.addEventListener('pointerdown', e => { if (e.target === back) close(); });
    ['pointerdown', 'mousedown', 'click', 'wheel', 'touchstart'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
    return { back, box, close };
  }

  // ------------------------------------------------------------- name
  function askName(why) {
    return new Promise(resolve => {
      const o = overlay();
      o.box.appendChild(el('h2', null, 'Your name for the high scores'));
      o.box.appendChild(el('p', 'kgs-sub', why || 'Pick a name to show on the score table. You only need to do this once.'));
      const inp = el('input', 'kgs-in'); inp.maxLength = 22; inp.value = getName(); inp.placeholder = 'e.g. Kev'; o.box.appendChild(inp);
      const bad = el('p', 'kgs-sub kgs-bad'); bad.setAttribute('role', 'alert'); o.box.appendChild(bad);
      const row = el('div', 'kgs-row'), skip = el('button', 'kgs-b g', 'Not now'), ok = el('button', 'kgs-b', 'Save name');
      row.append(el('span', 'sp'), skip, ok); o.box.appendChild(row);
      const done = v => { o.close(); resolve(v); };
      ok.onclick = async () => {
        const v = inp.value.trim(); if (!v) { inp.focus(); return; } if (ok.disabled) return;
        ok.disabled = true; const j = await checkName(v); ok.disabled = false; if (!o.back.isConnected) return;
        if (!j.ok) { bad.textContent = 'Let’s keep names friendly for everyone. Try a different one, or how about “' + j.name + '”?'; inp.select(); inp.focus(); return; }
        if (!j.later) store.set('kg-name-ok', v.slice(0, 22)); setName(v); done(getName());
      };
      skip.onclick = () => done('');
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok.click(); });
      setTimeout(() => inp.focus(), 30);
    });
  }

  // ------------------------------------------------------------- api
  let asked = false;
  async function submit(game, board, score, meta, name) {
    try {
      if (typeof score !== 'number' || !isFinite(score)) return null;
      name = (name && String(name).trim()) || getName();
      if (!name && !asked) { asked = true; name = await askName('You set a score! Pick a name for the high-score table. You only need to do this once.'); }
      if (!name) return null;
      const r = await fetch(API + game + '/' + board, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: uid(), name, score, meta: meta || {} }),
      });
      return r.ok ? r.json() : null;
    } catch (e) { return null; }
  }
  async function top(game, board, limit) {
    const r = await fetch(API + game + '/' + board + '?limit=' + (limit || 20) + '&uid=' + encodeURIComponent(uid()), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (await r.json()).rows || [];
  }

  // ------------------------------------------------------------- table
  function show(game, board, opts) {
    opts = opts || {};
    const fmt = opts.fmt || (s => Math.round(s).toLocaleString('en-GB'));
    const o = overlay();
    o.box.appendChild(el('h2', null, opts.title || 'High scores'));
    o.box.appendChild(el('p', 'kgs-sub', opts.sub || 'Everyone who plays on this site. Each player’s best counts.'));
    const holder = el('div', 'kgs-empty', 'Loading…'); o.box.appendChild(holder);
    const row = el('div', 'kgs-row'), who = el('span', 'kgs-x'), rename = el('button', 'kgs-b g', 'Change name'), close = el('button', 'kgs-b', 'Close');
    const setWho = () => { who.textContent = getName() ? 'Playing as ' + getName() : 'No name set yet'; };
    setWho(); row.append(who, el('span', 'sp'), rename, close); o.box.appendChild(row);
    close.onclick = o.close;
    rename.onclick = async () => { const n = await askName(); setWho(); if (n && opts.onRename) opts.onRename(n); };
    top(game, board, opts.limit).then(rows => {
      holder.textContent = '';
      if (!rows.length) { holder.textContent = 'No scores yet. Be the first!'; return; }
      holder.className = '';
      const t = el('table', 'kgs-t'), head = el('tr');
      head.append(el('th', null, '#'), el('th', null, 'Player'), el('th', 'n', opts.label || 'Score'));
      const thead = el('thead'); thead.appendChild(head); t.appendChild(thead);
      const tb = el('tbody');
      rows.forEach((r, i) => {
        const tr = el('tr', r.me ? 'me' : null), nm = el('td');
        nm.appendChild(document.createTextNode(r.name));
        const extra = opts.extra ? opts.extra(r) : '';
        if (extra) { nm.appendChild(document.createTextNode(' ')); nm.appendChild(el('span', 'kgs-x', extra)); }
        tr.append(el('td', 'r', String(i + 1)), nm, el('td', 'n', fmt(r.score, r)));
        tb.appendChild(tr);
      });
      t.appendChild(tb); holder.appendChild(t);
    }).catch(() => { holder.textContent = navigator.serviceWorker && navigator.serviceWorker.controller ? 'Can’t reach the scores right now. Your best scores are kept on this device, and sent next time you open the arcade online.' : 'Could not load the scores right now.'; });
    return o;
  }

  window.KGScores = { submit, show, top, getName, setName, askName, uid };
})();
