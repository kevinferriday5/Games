/* Homepage "🎟️ My pass" button (#hbPass): shows this browser's Kevarcade pass code, explains how to move saves to
 * another device, lists the games saved in the cloud, and lets you type a code from another device
 * (POST /api/pass/claim), after which this browser uses that pass (kg-uid) and games offer to load the cloud save.
 * Needs SECTIONS (homepage) for game names; KGScores for the browser ID.
 */
(function () {
  const btn = document.getElementById('hbPass'); if (!btn) return;
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => window.KGScores ? KGScores.uid() : localStorage.getItem('kg-uid');
  const byId = id => { try { for (const s of SECTIONS) for (const g of s.games) if (g.id === id) return g; } catch (e) { } return null; };
  const ago = ts => { const s = Math.max(0, (Date.now() - ts) / 1000); if (s < 90) return 'just now'; const m = Math.round(s / 60); if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60); if (h < 36) return h + (h === 1 ? ' hour ago' : ' hours ago'); return Math.round(h / 24) + ' days ago'; };

  const css = document.createElement('style');
  css.textContent = `
  .pp-back { position: fixed; inset: 0; z-index: 9004; background: rgba(10, 2, 16, .78); display: grid; place-items: center; padding: 14px; overflow: auto; }
  .pp { width: min(480px, 100%); background: #1b0a26; color: #ffe9c4; border: 3px solid #ffd23f; border-radius: 20px; padding: 18px 18px 16px; position: relative;
    box-shadow: 0 20px 60px rgba(0,0,0,.6); font: 500 .95rem/1.45 system-ui, sans-serif; text-align: left; }
  .pp h2 { margin: 0 0 12px; font: 400 1.05rem 'Press Start 2P', monospace; color: #ffd23f; text-shadow: 2px 2px 0 #7a1d4a; }
  .pp .x { position: absolute; top: 10px; right: 12px; background: none; border: 0; color: #ffe9c4; font-size: 1.2rem; cursor: pointer; }
  .pp-code { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; padding: 14px; border-radius: 14px;
    background: linear-gradient(135deg, #5b2a86, #2a1046); border: 2px dashed #ffd23f; }
  .pp-code code { font: 400 clamp(1rem, 4.6vw, 1.35rem) 'Press Start 2P', monospace; color: #fff; letter-spacing: .04em; user-select: all; }
  .pp button.b { font: 700 .88rem system-ui, sans-serif; border-radius: 999px; padding: 8px 14px; cursor: pointer; border: 2px solid #ffd23f; background: transparent; color: #ffe9c4; }
  .pp button.y { background: #ffd23f; color: #2a1d00; }
  .pp-how { margin: 14px 0 0; padding: 12px 14px; border-radius: 12px; background: rgba(70, 224, 255, .1); border: 1px solid rgba(127, 240, 255, .45); }
  .pp-how b { color: #7ff0ff; }
  .pp-how ol { margin: 6px 0 0; padding-left: 20px; } .pp-how li { margin: 2px 0; }
  .pp-warn { margin: 8px 0 0; font-size: .82rem; color: #e9c9a6; }
  .pp h3 { margin: 16px 0 6px; font-size: .78rem; letter-spacing: .12em; text-transform: uppercase; color: #ffd23f; }
  .pp-list { display: flex; flex-wrap: wrap; gap: 6px; font-size: .85rem; }
  .pp-list a { color: #ffe9c4; text-decoration: none; background: rgba(255,255,255,.07); border-radius: 999px; padding: 4px 10px; }
  .pp-list a small { color: #c9b3da; }
  .pp-claim { display: flex; gap: 8px; flex-wrap: wrap; }
  .pp-claim input { flex: 1 1 180px; min-width: 0; font: 400 .95rem 'Press Start 2P', monospace; text-transform: uppercase; padding: 10px 12px; border-radius: 10px;
    border: 2px solid rgba(255, 214, 120, .6); background: #0d0614; color: #fff; }
  .pp-msg { margin-top: 8px; font-size: .88rem; min-height: 1.2em; } .pp-msg.ok { color: #4be37a; } .pp-msg.bad { color: #ff7a7a; }
  @media (max-width: 600px) { .pp { padding: 16px 14px 14px; } .pp-claim input { font-size: .8rem; } }`;
  document.head.appendChild(css);

  async function open() {
    const back = document.createElement('div'); back.className = 'pp-back';
    back.innerHTML = `<div class="pp" role="dialog" aria-label="Your Kevarcade pass"><button type="button" class="x" aria-label="Close">✕</button>
      <h2>🎟️ Your Kevarcade pass</h2>
      <div class="pp-code"><code id="ppCode">…</code><button type="button" class="b y" id="ppCopy">📋 Copy</button>${navigator.share ? '<button type="button" class="b" id="ppShare">📤 Send it</button>' : ''}</div>
      <div class="pp-how"><b>Move your saves to another device</b>
        <ol><li>On your other phone, tablet or computer, open <b>kevarcade.uk</b>.</li>
        <li>Tap <b>🎟️ My pass</b> and type this code in “Got a code?”.</li>
        <li>Open any game there and choose <b>Load cloud save</b>. Your saved games, high-score name and picks all come over.</li></ol>
        <p class="pp-warn">Saves back up by themselves while you play. Keep the code to yourself: anyone with it can load your saves.</p></div>
      <h3>☁️ Saved in the cloud</h3><div class="pp-list" id="ppList">Loading…</div>
      <h3>📥 Got a code from another device?</h3>
      <div class="pp-claim"><input id="ppIn" placeholder="KEV-XXXX-XXXX" maxlength="14" autocomplete="off" spellcheck="false" aria-label="Pass code from your other device"><button type="button" class="b y" id="ppGo">Bring my saves over</button></div>
      <div class="pp-msg" id="ppMsg"></div></div>`;
    document.body.appendChild(back);
    const $ = id => back.querySelector('#' + id);
    const close = () => { back.remove(); document.removeEventListener('keydown', key, true); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', key, true);
    back.addEventListener('click', e => { if (e.target === back) close(); });
    back.querySelector('.x').onclick = close;
    let code = '';
    const loadCode = async () => {
      try { const r = await fetch('/api/pass', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: uid() }) });
        code = (await r.json()).code; $('ppCode').textContent = code; } catch (e) { $('ppCode').textContent = 'Can’t reach Kevarcade right now'; }
    };
    const loadList = async () => {
      try {
        const r = await fetch('/api/saves?uid=' + encodeURIComponent(uid()), { cache: 'no-store' }); const games = (await r.json()).games || [];
        $('ppList').innerHTML = games.length ? games.map(x => { const g = byId(x.game);
          return `<a href="/${esc(x.game)}/">${g ? g.emoji + ' ' + esc(g.title) : esc(x.game)} <small>${ago(x.ts)}</small></a>`; }).join('')
          : 'Nothing yet. Play any game and its save is backed up here automatically.';
      } catch (e) { $('ppList').textContent = 'Can’t load the list right now.'; }
    };
    $('ppCopy').onclick = async () => { try { await navigator.clipboard.writeText(code); $('ppCopy').textContent = '✅ Copied'; } catch (e) { getSelection().selectAllChildren($('ppCode')); } setTimeout(() => { $('ppCopy').textContent = '📋 Copy'; }, 2000); };
    const sh = $('ppShare'); if (sh) sh.onclick = () => navigator.share({ title: 'My Kevarcade pass', text: 'My Kevarcade pass code: ' + code + '\nOpen kevarcade.uk, tap 🎟️ My pass and type it in to bring my saves over.' }).catch(() => { });
    $('ppIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('ppGo').click(); });
    $('ppGo').onclick = async () => {
      const msg = $('ppMsg'), v = $('ppIn').value.trim();
      if (!v) { $('ppIn').focus(); return; }
      if (code && v.toUpperCase().replace(/[^A-Z0-9]/g, '') === code.replace(/[^A-Z0-9]/g, '')) { msg.className = 'pp-msg'; msg.textContent = 'That’s this device’s own code. Type it on your other device instead.'; return; }
      msg.className = 'pp-msg'; msg.textContent = 'Checking…';
      try {
        const r = await fetch('/api/pass/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: uid(), code: v }) });
        const j = await r.json();
        if (!r.ok) { msg.className = 'pp-msg bad'; msg.textContent = j.error || 'That code didn’t work.'; return; }
        localStorage.setItem('kg-uid', j.uid);
        if (j.name && window.KGScores) KGScores.setName(j.name); else if (j.name) localStorage.setItem('kg-name', j.name);
        msg.className = 'pp-msg ok';
        msg.innerHTML = `✅ Done! This device now uses pass <b>${esc(j.code)}</b>${j.name ? ' (' + esc(j.name) + ')' : ''}. Open any game below and choose <b>Load cloud save</b> to carry on.`;
        if (window.KGSfx) KGSfx.play('best');
        $('ppIn').value = ''; code = j.code; $('ppCode').textContent = j.code; loadList();
      } catch (e) { msg.className = 'pp-msg bad'; msg.textContent = 'Can’t reach Kevarcade right now. Try again in a moment.'; }
    };
    loadCode(); loadList();
  }
  btn.addEventListener('click', open);
  window.KGPass = { open };
})();
