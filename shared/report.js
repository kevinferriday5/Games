/* Kevarcade "Report a problem" form: KGReport.open({ game }) — used from every game's back tab (shared/tracker.js)
 * and from the homepage (cards, footer). Asks what happened and what device they're on, takes up to 4 pictures
 * (drop, paste, pick, or a snapshot of the game's canvas), and sends the browser, screen size, page and recent
 * script errors (window.KG_ERRORS, collected by tracker.js) along with it. Kev reads them on /admin/.
 * API: POST /api/issues then POST /api/issues/<id>/shot for each picture (JPEG, shrunk to fit under ~850 KB).
 */
(function () {
  if (window.KGReport) return;
  const MAX_SHOTS = 4;
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  function uid() {
    if (window.KGScores) return KGScores.uid();
    let u = get('kg-uid');
    if (!u) { u = ((crypto.randomUUID && crypto.randomUUID()) || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^A-Za-z0-9_-]/g, ''); try { localStorage.setItem('kg-uid', u); } catch (e) { } }
    return u;
  }
  function guessDevice() {
    const coarse = matchMedia('(pointer: coarse)').matches, small = Math.min(window.screen.width, window.screen.height);
    if (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) return 'tablet';
    return coarse && matchMedia('(hover: none)').matches ? (small < 600 ? 'phone' : 'tablet') : 'computer';
  }
  function browserText() {
    const ua = navigator.userAgent;
    const b = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
      : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'a browser';
    const v = (ua.match(/(?:Edg|Firefox|Chrome|CriOS|Version|SamsungBrowser|OPR)\/(\d+)/) || [])[1];
    const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android'
      : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
    return `${b}${v ? ' ' + v : ''} on ${os}`;
  }
  function gamesList() { try { return SECTIONS.flatMap(s => s.games); } catch (e) { return []; } }

  // shrink a picture to a JPEG data URL that fits the upload limit
  // Pictures are sent in 256 KB pieces (the web server takes at most 1 MB per request), so they can be big:
  // up to 2560 px on the long side and ~6 MB.
  const LIMIT = 8000000;
  async function toJpeg(src, limit) {
    limit = limit || LIMIT;
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    for (const [max, q] of [[2560, .9], [2560, .82], [1920, .8], [1600, .75], [1200, .7], [1000, .6], [800, .55], [640, .5]]) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', q); if (d.length < limit) return d;
    }
    throw new Error('too big');
  }
  const fileToUrl = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  function snapGame() {   // the biggest visible canvas on the page, if it can be read
    const cs = [...document.querySelectorAll('canvas')].map(c => ({ c, r: c.getBoundingClientRect() })).filter(o => o.r.width > 80 && o.r.height > 60)
      .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
    for (const { c } of cs) {
      try {
        const d = c.toDataURL('image/png');
        const t = document.createElement('canvas'); t.width = t.height = 12; const x = t.getContext('2d'); const im = new Image();
        return new Promise(res => { im.onload = () => { x.drawImage(im, 0, 0, 12, 12); const px = x.getImageData(0, 0, 12, 12).data; let same = true;
          for (let i = 4; i < px.length; i += 4) if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 6) { same = false; break; }
          res(same ? null : d); }; im.onerror = () => res(null); im.src = d; });
      } catch (e) { }
    }
    return Promise.resolve(null);
  }

  function open(opts) {
    opts = opts || {};
    const here = (location.pathname.match(/^\/([a-z0-9][a-z0-9-]{0,39})\//) || [])[1];
    const inGame = !!here && !['admin', 'shared'].includes(here);
    let game = opts.game || (inGame ? here : '');
    const all = gamesList();
    const titleOf = id => { const g = all.find(x => x.id === id); return g ? g.emoji + ' ' + g.title : (document.title || id).replace(/\s*[–|-]\s*Kevarcade.*$/i, ''); };
    const host = document.createElement('div'); host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483600';
    const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    const dev0 = guessDevice();
    root.innerHTML = `<style>
      *{box-sizing:border-box}
      .bk{position:fixed;inset:0;background:rgba(8,3,14,.72);display:grid;place-items:center;padding:12px;overflow:auto;font:500 14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#ffe9c4}
      .bx{width:min(520px,100%);background:#1b0a26;border:3px solid #ffd23f;border-radius:18px;padding:16px 16px 14px;position:relative;box-shadow:0 20px 60px rgba(0,0,0,.6)}
      h2{margin:0 0 4px;font-size:19px;color:#fff} .sub{margin:0 0 12px;color:#d9c6ea;font-size:13px}
      label{display:block;font-weight:700;margin:12px 0 5px;color:#ffd23f;font-size:13px;letter-spacing:.02em}
      select,textarea,input{width:100%;font:inherit;font-size:15px;color:#fff;background:#0d0614;border:2px solid rgba(255,214,120,.45);border-radius:10px;padding:9px 11px}
      textarea{min-height:96px;resize:vertical} select:focus,textarea:focus,input:focus{outline:none;border-color:#ffd23f}
      .chips{display:flex;gap:6px;flex-wrap:wrap} .chips button{font:700 13px system-ui,sans-serif;padding:7px 12px;border-radius:999px;cursor:pointer;color:#ffe9c4;background:transparent;border:2px solid rgba(255,214,120,.45)}
      .chips button.on{background:#ffd23f;color:#2a1d00;border-color:#ffd23f}
      .model{margin-top:6px;font-size:14px;padding:7px 10px}
      .drop{border:2px dashed rgba(255,214,120,.55);border-radius:12px;padding:12px;text-align:center;cursor:pointer;color:#e9d6f5;font-size:13px}
      .drop.over{background:rgba(255,210,63,.12);border-color:#ffd23f}
      .shots{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px} .shot{position:relative;width:92px;height:64px;border-radius:8px;overflow:hidden;border:2px solid #ffd23f}
      .shot img{width:100%;height:100%;object-fit:cover;display:block} .shot button{position:absolute;top:2px;right:2px;width:22px;height:22px;border-radius:50%;border:0;background:rgba(0,0,0,.75);color:#fff;cursor:pointer;font-size:12px;line-height:22px;padding:0}
      .snap{margin-top:8px;font:700 13px system-ui,sans-serif;padding:7px 12px;border-radius:999px;cursor:pointer;color:#ffe9c4;background:transparent;border:2px solid rgba(127,240,255,.6)}
      .auto{margin-top:12px;font-size:12px;color:#bfa9cf}
      .row{display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap;align-items:center}
      .row .msg{margin-right:auto;font-size:13px} .ok{color:#4be37a} .bad{color:#ff8a8a}
      .b{font:700 14px system-ui,sans-serif;border-radius:999px;padding:9px 16px;cursor:pointer;border:2px solid #ffd23f;background:transparent;color:#ffe9c4}
      .b.y{background:#ffd23f;color:#2a1d00} .b[disabled]{opacity:.5;cursor:default}
      .kind{display:flex;gap:6px;margin:0 0 10px} .kind button{flex:1;font:700 13px system-ui,sans-serif;padding:8px 10px;border-radius:10px;cursor:pointer;color:#ffe9c4;background:transparent;border:2px solid rgba(255,214,120,.45)}
      .kind button.on{background:#ffd23f;color:#2a1d00;border-color:#ffd23f}
      .x{position:absolute;top:8px;right:10px;background:none;border:0;color:#ffe9c4;font-size:20px;cursor:pointer}
      .done{text-align:center;padding:18px 6px} .done b{font-size:40px;display:block}
    </style>
    <div class="bk"><div class="bx" role="dialog" aria-label="Report a problem"><button class="x" aria-label="Close">✕</button>
      <h2 id="hd">🐞 Report a problem</h2><p class="sub" id="sb">Something broken, stuck or weird? Tell Kev and he'll take a look.</p>
      <div class="kind" id="kd"><button type="button" data-k="problem">🐞 Something's wrong</button><button type="button" data-k="feedback">💬 Feedback or an idea</button></div>
      <label for="g">Which game?</label>
      ${inGame && !opts.pick ? `<div>${esc(titleOf(game))}</div>` : `<select id="g"><option value="">Choose a game…</option>${all.map(g => `<option value="${g.id}"${g.id === game ? ' selected' : ''}>${esc(g.emoji + ' ' + g.title)}</option>`).join('')}<option value="site"${game === 'site' ? ' selected' : ''}>🕹️ The Kevarcade site itself</option></select>`}
      <label for="t" id="tl">What happened?</label>
      <textarea id="t" maxlength="2000" placeholder="e.g. After I paused on level 3, the jump button stopped working. What did you expect to happen?"></textarea>
      <label>What are you playing on?</label>
      <div class="chips" id="dv"><button type="button" data-d="phone">📱 Phone</button><button type="button" data-d="tablet">📲 Tablet</button><button type="button" data-d="computer">💻 Computer</button></div>
      <input class="model" id="m" maxlength="60" placeholder="Which one? e.g. iPhone 13, Samsung tablet, Windows laptop (optional)">
      <label>Screenshots <span style="font-weight:500;color:#bfa9cf">(optional, up to ${MAX_SHOTS})</span></label>
      <div class="drop" id="drop" tabindex="0" role="button">📷 Drop screenshots here, paste them (Ctrl+V), or <u>tap to choose</u><input type="file" id="f" accept="image/*" multiple hidden></div>
      ${inGame ? '<button type="button" class="snap" id="snap">📸 Add a picture of the game screen</button>' : ''}
      <div class="shots" id="shots"></div>
      ${get('kg-name') ? '' : '<label for="n">Your name <span style="font-weight:500;color:#bfa9cf">(optional, so Kev knows who it was)</span></label><input id="n" maxlength="24">'}
      <p class="auto">We'll also send: ${esc(browserText())} · screen ${window.screen.width}×${window.screen.height} · this page${(window.KG_ERRORS || []).length ? ` · ${window.KG_ERRORS.length} recent error message${window.KG_ERRORS.length > 1 ? 's' : ''}` : ''}. Nothing else.</p>
      <div class="row"><span class="msg" id="msg"></span><button class="b" id="cancel">Cancel</button><button class="b y" id="send">Send report</button></div>
    </div></div>`;
    document.body.appendChild(host);
    const $ = id => root.getElementById ? root.getElementById(id) : root.querySelector('#' + id);
    const box = root.querySelector('.bx'), bk = root.querySelector('.bk');
    // keep the game from reacting to typing and clicks in the form
    ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'wheel', 'contextmenu'].forEach(t => host.addEventListener(t, e => e.stopPropagation()));
    const close = () => { host.remove(); document.removeEventListener('paste', onPaste, true); };
    root.querySelector('.x').onclick = close; $('cancel').onclick = close;
    bk.addEventListener('click', e => { if (e.target === bk) close(); });
    host.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    let kind = opts.kind === 'feedback' ? 'feedback' : 'problem';
    const KIND = {
      problem: ['🐞 Report a problem', 'Something broken, stuck or weird? Tell Kev and he\u2019ll take a look.', 'What happened?', 'e.g. After I paused on level 3, the jump button stopped working. What did you expect to happen?'],
      feedback: ['💬 Send feedback', 'Love it, hate it, got an idea? Kev reads every one.', 'What would you like to tell Kev?', 'e.g. The bosses are too easy on Normal. It would be great to have a 2-player mode.'] };
    const paintKind = () => { const k = KIND[kind]; $('hd').textContent = k[0]; $('sb').textContent = k[1]; $('tl').textContent = k[2]; $('t').placeholder = k[3];
      root.querySelectorAll('#kd button').forEach(b => b.classList.toggle('on', b.dataset.k === kind)); $('send').textContent = kind === 'feedback' ? 'Send feedback' : 'Send report'; };
    root.querySelectorAll('#kd button').forEach(b => b.onclick = () => { kind = b.dataset.k; paintKind(); });
    let device = dev0; const paintDev = () => root.querySelectorAll('#dv button').forEach(b => b.classList.toggle('on', b.dataset.d === device));
    root.querySelectorAll('#dv button').forEach(b => b.onclick = () => { device = b.dataset.d; paintDev(); }); paintDev();
    const shots = [];
    const msg = (t, cls) => { $('msg').textContent = t; $('msg').className = 'msg ' + (cls || ''); };
    function drawShots() {
      $('shots').innerHTML = shots.map((s, i) => `<div class="shot"><img src="${s}" alt="Screenshot ${i + 1}"><button type="button" data-i="${i}" aria-label="Remove">✕</button></div>`).join('');
      $('shots').querySelectorAll('button').forEach(b => b.onclick = () => { shots.splice(+b.dataset.i, 1); drawShots(); });
    }
    async function addUrl(u) {
      if (shots.length >= MAX_SHOTS) return msg(`Up to ${MAX_SHOTS} pictures.`, 'bad');
      try { shots.push(await toJpeg(u)); drawShots(); msg(''); } catch (e) { msg('That picture couldn’t be used.', 'bad'); }
    }
    async function addFiles(list) {
      for (const f of [...list].filter(f => /^image\//.test(f.type))) {
        // a normal PNG or JPEG screenshot goes as it is (no re-saving, so it stays sharp and small); others are converted
        if (/^image\/(png|jpeg)$/.test(f.type) && f.size <= 6000000) {
          if (shots.length >= MAX_SHOTS) { msg(`Up to ${MAX_SHOTS} pictures.`, 'bad'); break; }
          shots.push(await fileToUrl(f)); drawShots(); msg('');
        } else await addUrl(await fileToUrl(f));
      }
    }
    const drop = $('drop');
    drop.onclick = () => $('f').click(); drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('f').click(); } };
    $('f').onchange = () => { addFiles($('f').files); $('f').value = ''; };
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addFiles(e.dataTransfer.files); });
    box.addEventListener('dragover', e => e.preventDefault()); box.addEventListener('drop', e => { e.preventDefault(); addFiles(e.dataTransfer.files); });
    function onPaste(e) { const fs = [...(e.clipboardData || {}).files || []]; if (fs.length) { e.preventDefault(); addFiles(fs); } }
    document.addEventListener('paste', onPaste, true);
    const snap = $('snap');
    if (snap) snap.onclick = async () => { const d = await snapGame(); if (d) addUrl(d); else msg('Couldn’t grab the game picture. Use your device’s screenshot instead.', 'bad'); };
    paintKind();
    setTimeout(() => $('t').focus(), 50);
    $('send').onclick = async () => {
      const g = $('g') ? $('g').value : game, text = $('t').value.trim();
      if (!g) return msg('Pick the game first.', 'bad'), $('g').focus();
      if (text.length < 3) return msg('Tell us what happened first.', 'bad'), $('t').focus();
      const name = get('kg-name') || ($('n') ? $('n').value.trim() : '');
      const info = { browser: browserText(), ua: navigator.userAgent, screen: `${window.screen.width}×${window.screen.height}`, view: `${innerWidth}×${innerHeight}`,
        dpr: devicePixelRatio, kind, model: $('m').value.trim(), page: location.pathname, lang: navigator.language, guess: dev0,
        errors: (window.KG_ERRORS || []).slice(-8) };
      $('send').disabled = true; msg('Sending…');
      try {
        const r = await fetch('/api/issues', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: uid(), name, game: g, text, device, info }) });
        const j = await r.json(); if (!r.ok) throw new Error(j.error || 'failed');
        let sent = 0, why = '';
        // Pictures go up in pieces. Start with 192 KB; if the web server says "too large" (413) or the connection drops,
        // halve the piece and try that piece again, down to 8 KB, so any upload limit is fine.
        let piece = 196608;
        const errText = async r => { let t = ''; try { const raw = await r.text(); try { t = JSON.parse(raw).error || raw; } catch (e) { t = raw; } } catch (e) { }
          return `${r.status} ${String(t).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}`.slice(0, 140); };
        const up = async (d, slot) => {
          const b64 = d.split(',').pop(); let part = 0, at = 0, last = null;
          while (at < b64.length) {
            const final = at + piece >= b64.length;
            let r = null, err = '';
            try {
              r = await fetch(`/api/issues/${j.id}/shot`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ uid: uid(), slot, part, final, data: b64.slice(at, at + piece) }) });
            } catch (e) { err = 'connection dropped'; }
            if (r && r.ok) { at += piece; part++; last = r; continue; }
            if ((err || r.status === 413) && piece > 8192) { piece = Math.max(8192, piece / 2); continue; }   // smaller pieces, same place
            return { ok: false, why: err || await errText(r) };
          }
          return { ok: true, last };
        };
        const note = t => fetch(`/api/issues/${j.id}/note`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: uid(), note: t }) }).catch(() => { });
        for (let i = 0; i < shots.length; i++) {
          msg(`Sending pictures… ${i + 1} of ${shots.length}`);
          const res = await up(shots[i], i + 1);
          if (res.ok) { sent++; continue; }
          why = why || res.why;
          note(`Picture ${i + 1} didn't upload: ${res.why} (${Math.round(shots[i].length * 0.75 / 1024)} KB, piece ${Math.round(piece / 1024)} KB)`);
        }
        box.innerHTML = `<button class="x" aria-label="Close">✕</button><div class="done"><b>✅</b><h2>Thanks! ${kind === 'feedback' ? 'Feedback' : 'Report'} sent.</h2><p class="sub">Kev will take a look${sent < shots.length ? ` (${shots.length - sent} picture${shots.length - sent > 1 ? 's' : ''} didn’t make it${why ? ': ' + esc(why) : ''})` : ''}.</p><button class="b y" id="ok">Back to ${inGame ? 'the game' : 'the arcade'}</button></div>`;
        box.querySelector('.x').onclick = close; box.querySelector('#ok').onclick = close;
        if (opts.onSent) try { opts.onSent({ kind, game: g, pictures: sent }); } catch (e) { }
      } catch (e) { $('send').disabled = false; msg(e.message && e.message !== 'failed' ? e.message : 'Couldn’t send just now. Try again in a minute.', 'bad'); }
    };
  }
  window.KGReport = { open };
})();
