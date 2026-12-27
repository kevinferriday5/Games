/* Kevarcade: player reviews (stars + comments) and private game requests, used on the homepage.
 *
 *   KGFeedback.init(games, requestsEl)
 *     games: [{ id, title, emoji }]  each card needs a button with id "rate-<id>"
 *     requestsEl: element to draw the requests form into (players see only their own requests, Kev sees all)
 *
 * Needs /shared/scoreboard.js first (for the player's name and ID).
 * Admin: open /admin/ and enter the key once; then delete buttons appear here.
 */
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const adminKey = () => { try { return localStorage.getItem('kg-admin') || ''; } catch (e) { return ''; } };
  const when = ts => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const starsTxt = n => '★★★★★'.slice(0, Math.round(n)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(n));
  async function api(path, opts) {
    const r = await fetch('/api/' + path, Object.assign({ cache: 'no-store' }, opts || {}));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  const post = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const del = path => api(path, { method: 'DELETE', headers: { 'X-Admin-Key': adminKey() } });
  async function needName(why) {
    let n = KGScores.getName();
    if (!n) n = await KGScores.askName(why);
    return n;
  }

  const css = `
  .kgf-back{position:fixed;inset:0;z-index:1000;background:rgba(5,6,12,.72);display:grid;place-items:center;padding:16px;animation:kgf-in .15s ease-out}
  .kgf-box{width:min(600px,96vw);max-height:90vh;overflow:auto;background:linear-gradient(180deg,#1c2036,#141729);border:1px solid #343a5e;border-radius:16px;padding:20px 22px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
  .kgf-box h2{margin:0;font-size:22px}
  .kgf-avg{display:flex;align-items:baseline;gap:10px;margin:6px 0 16px;color:#9aa1c8}
  .kgf-avg b{font-size:26px;color:#ffd45e}
  .kgf-stars{color:#ffd45e;letter-spacing:2px}
  .kgf-form{background:#121633;border:1px solid #2c3254;border-radius:12px;padding:12px 14px;margin-bottom:16px}
  .kgf-pick{display:flex;gap:4px;margin:4px 0 8px}
  .kgf-pick button{font-size:28px;line-height:1;background:none;border:0;cursor:pointer;color:#3a4170;padding:0 2px}
  .kgf-pick button.on{color:#ffd45e}
  .kgf-ta,.kgf-in{width:100%;font:inherit;font-size:15px;padding:10px 12px;border-radius:10px;border:1px solid #3a4170;background:#0e1122;color:#fff;resize:vertical}
  .kgf-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}
  .kgf-row .sp{flex:1}
  .kgf-b{font:inherit;font-weight:700;cursor:pointer;border:0;border-radius:10px;padding:9px 16px;background:#7c9cff;color:#0c1024}
  .kgf-b.g{background:transparent;color:#cfd5f5;box-shadow:inset 0 0 0 1px #3a4170}
  .kgf-b:disabled{opacity:.5;cursor:default}
  .kgf-x{color:#8a91b8;font-size:13px}
  .kgf-rev{padding:12px 0;border-top:1px solid #22274a}
  .kgf-rev .h{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
  .kgf-rev .t{margin:6px 0 0;white-space:pre-wrap;word-wrap:break-word;color:#d6dbf5;line-height:1.45}
  .kgf-rev.me .h b{color:#ffd45e}
  .kgf-del{margin-left:auto;font:inherit;font-size:12px;cursor:pointer;border:0;border-radius:8px;padding:3px 8px;background:#5a1f2a;color:#ffc2c8}
  .kgf-req{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid #22274a}
  .kgf-vote{flex:none;min-width:58px;font:inherit;font-weight:800;cursor:pointer;border-radius:10px;padding:6px 8px;background:#151a36;color:#cfd5f5;border:1px solid #3a4170;display:flex;flex-direction:column;align-items:center;line-height:1.2}
  .kgf-vote.on{background:#24306a;border-color:#7c9cff;color:#fff}
  .kgf-vote small{font-size:11px;font-weight:600;color:#8a91b8}
  .kgf-req .t{flex:1;white-space:pre-wrap;word-wrap:break-word}
  .kgf-req .t .kgf-x{display:block;margin-top:2px}
  .kgf-empty{color:#8a91b8;padding:10px 0}
  @keyframes kgf-in{from{opacity:0}to{opacity:1}}`;
  function ensureCss() { if (!document.getElementById('kgf-css')) { const s = document.createElement('style'); s.id = 'kgf-css'; s.textContent = css; document.head.appendChild(s); } }

  // ------------------------------------------------------------ rating buttons on the cards
  let GAMES = [];
  async function refreshSummary() {
    let sum = {};
    try { sum = await api('reviews'); } catch (e) { }
    GAMES.forEach(g => {
      const b = document.getElementById('rate-' + g.id); if (!b) return;
      const s = sum[g.id];
      b.innerHTML = s && s.count
        ? `<span class="kgf-stars">★</span> <b>${s.avg.toFixed(1)}</b> <span class="kgf-x">· ${s.count} review${s.count > 1 ? 's' : ''}</span>`
        : `<span class="kgf-stars">☆</span> <span>Rate & review</span>`;
    });
  }

  // ------------------------------------------------------------ reviews window
  function openReviews(g) {
    ensureCss();
    const back = document.createElement('div'); back.className = 'kgf-back';
    const box = document.createElement('div'); box.className = 'kgf-box'; back.appendChild(box);
    document.body.appendChild(back);
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.kgs-back')) close(); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('mousedown', e => { if (e.target === back) close(); });
    let stars = 0;
    async function load() {
      box.innerHTML = `<h2>${esc(g.emoji)} ${esc(g.title)}</h2><p class="kgf-empty">Loading reviews…</p>`;
      let d;
      try { d = await api(`reviews/${g.id}?limit=50&uid=${encodeURIComponent(KGScores.uid())}`); }
      catch (e) { box.innerHTML = `<h2>${esc(g.emoji)} ${esc(g.title)}</h2><p class="kgf-empty">Reviews can't be loaded right now.</p><div class="kgf-row"><span class="sp"></span><button class="kgf-b" data-close>Close</button></div>`; box.querySelector('[data-close]').onclick = close; return; }
      const mine = d.mine; stars = mine ? mine.stars : 0;
      const admin = !!adminKey();
      box.innerHTML = `
        <h2>${esc(g.emoji)} ${esc(g.title)}</h2>
        <div class="kgf-avg">${d.count ? `<b>${d.avg.toFixed(1)}</b><span class="kgf-stars">${starsTxt(d.avg)}</span><span>${d.count} review${d.count > 1 ? 's' : ''}</span>` : '<span>No reviews yet. Be the first!</span>'}</div>
        <div class="kgf-form">
          <div class="kgf-x">${mine ? 'Your review (posting again updates it)' : 'Your rating'}</div>
          <div class="kgf-pick" role="radiogroup" aria-label="Stars">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-s="${i}" aria-label="${i} star${i > 1 ? 's' : ''}">★</button>`).join('')}</div>
          <textarea class="kgf-ta" rows="3" maxlength="600" placeholder="What did you think? Ideas, bugs, what you'd change… (optional)">${esc(mine ? mine.text : '')}</textarea>
          <div class="kgf-row"><span class="kgf-x" data-who></span><span class="sp"></span><button class="kgf-b" data-post disabled>${mine ? 'Update review' : 'Post review'}</button></div>
        </div>
        <div data-list>${d.rows.length ? d.rows.map(r => `
          <div class="kgf-rev${r.me ? ' me' : ''}">
            <div class="h"><span class="kgf-stars">${starsTxt(r.stars)}</span><b>${esc(r.name)}</b><span class="kgf-x">${when(r.ts)}</span>${admin ? `<button class="kgf-del" data-del="${r.id}">Delete</button>` : ''}</div>
            ${r.text ? `<p class="t">${esc(r.text)}</p>` : ''}
          </div>`).join('') : ''}</div>
        <div class="kgf-row"><span class="sp"></span><button class="kgf-b g" data-close>Close</button></div>`;
      const who = box.querySelector('[data-who]'), postB = box.querySelector('[data-post]'), ta = box.querySelector('textarea');
      who.textContent = KGScores.getName() ? 'Posting as ' + KGScores.getName() : '';
      const paint = () => { box.querySelectorAll('.kgf-pick button').forEach(b => b.classList.toggle('on', +b.dataset.s <= stars)); postB.disabled = !stars; };
      paint();
      box.querySelectorAll('.kgf-pick button').forEach(b => b.onclick = () => { stars = +b.dataset.s; paint(); });
      box.querySelector('[data-close]').onclick = close;
      postB.onclick = async () => {
        const name = await needName('Pick a name to show with your review. You only need to do this once.');
        if (!name) return;
        postB.disabled = true; postB.textContent = 'Posting…';
        try { await post('reviews/' + g.id, { uid: KGScores.uid(), name, stars, text: ta.value }); await load(); refreshSummary(); }
        catch (e) { postB.disabled = false; postB.textContent = 'Try again'; who.textContent = 'Could not post just now.'; }
      };
      box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        if (!confirm('Delete this review?')) return;
        try { await del(`reviews/${g.id}/${b.dataset.del}`); await load(); refreshSummary(); } catch (e) { alert('Delete failed. Check your admin key at /admin/.'); }
      });
    }
    load();
  }

  // ------------------------------------------------------------ requests board
  function drawRequests(el, prefill) {
    ensureCss();
    el.innerHTML = `
      <h2>💡 Requests</h2>
      <p class="sub" style="margin:4px 0 12px;color:#9aa1c8">What game, or type of game, would you like to see here? Your idea goes straight to Kev. Nobody else can see it.</p>
      <div class="kgf-form">
        <textarea class="kgf-ta" rows="2" maxlength="300" placeholder="e.g. A football manager game, or something like Worms"></textarea>
        <div class="kgf-row"><span class="kgf-x" data-msg></span><span class="sp"></span><button class="kgf-b" data-add>Suggest it</button></div>
      </div>
      <div data-list><p class="kgf-empty">Loading…</p></div>`;
    const list = el.querySelector('[data-list]'), ta = el.querySelector('textarea'), add = el.querySelector('[data-add]'), msg = el.querySelector('[data-msg]');
    if (prefill) { ta.value = String(prefill).slice(0, 300); msg.textContent = 'We filled in what you searched for. Change it if you like, then press Suggest it.'; }
    async function load() {
      let d;
      try { d = await api('requests?uid=' + encodeURIComponent(KGScores.uid()), adminKey() ? { headers: { 'X-Admin-Key': adminKey() } } : null); }
      catch (e) { list.innerHTML = ''; return; }
      const admin = !!d.admin;
      if (!admin) {   // requests are private: a player only gets their own back
        const mine = d.rows.filter(r => r.me);
        list.innerHTML = mine.length ? '<p class="kgf-x" style="margin:0 0 8px">Your ideas so far (only you and Kev can see these)</p>' + mine.map(r => `<div class="kgf-req"><div class="t">${esc(r.text)}<span class="kgf-x">${when(r.ts)}</span></div></div>`).join('') : '';
        return;
      }
      list.innerHTML = d.rows.length ? d.rows.map(r => `
        <div class="kgf-req">
          <button class="kgf-vote${r.voted ? ' on' : ''}" data-vote="${r.id}" aria-pressed="${r.voted}" title="${r.voted ? 'Remove your vote' : 'Vote for this'}">👍 ${r.votes}<small>${r.voted ? 'voted' : 'vote'}</small></button>
          <div class="t">${esc(r.text)}<span class="kgf-x">${esc(r.name)} · ${when(r.ts)}</span></div>
          ${admin ? `<button class="kgf-del" data-del="${r.id}">Delete</button>` : ''}
        </div>`).join('') : '<p class="kgf-empty">No requests yet.</p>';
      list.querySelectorAll('[data-vote]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try { await post(`requests/${b.dataset.vote}/vote`, { uid: KGScores.uid() }); } catch (e) { }
        load();
      });
      list.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        if (!confirm('Delete this request?')) return;
        try { await del('requests/' + b.dataset.del); load(); } catch (e) { alert('Delete failed. Check your admin key at /admin/.'); }
      });
    }
    add.onclick = async () => {
      const text = ta.value.trim();
      if (text.length < 3) { msg.textContent = 'Type your idea first.'; ta.focus(); return; }
      const name = await needName('Pick a name so Kev knows who asked. You only need to do this once.');
      if (!name) return;
      add.disabled = true; msg.textContent = 'Sending…';
      try { await post('requests', { uid: KGScores.uid(), name, text }); ta.value = ''; msg.textContent = 'Thanks! Kev has got your idea.'; load(); }
      catch (e) { msg.textContent = 'Could not send just now. Try again in a minute.'; }
      add.disabled = false;
    };
    load();
  }

  // Requests board in a pop-up (opened from the homepage header)
  function openRequests(opts) {
    const prefill = opts && opts.text ? String(opts.text).trim() : '';
    ensureCss();
    const back = document.createElement('div'); back.className = 'kgf-back';
    const box = document.createElement('div'); box.className = 'kgf-box'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Game requests');
    back.appendChild(box); document.body.appendChild(back);
    const inner = document.createElement('div'); box.appendChild(inner);
    const row = document.createElement('div'); row.className = 'kgf-row'; row.innerHTML = '<span class="sp"></span><button class="kgf-b g" type="button">Close</button>'; box.appendChild(row);
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.kgs-back')) close(); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('mousedown', e => { if (e.target === back) close(); });
    row.querySelector('button').onclick = close;
    drawRequests(inner, prefill);
    const ta = inner.querySelector('textarea');
    if (ta) setTimeout(() => { ta.focus(); if (prefill) { const n = ta.value.length; ta.setSelectionRange(n, n); } }, 50);
  }

  function init(games, requestsEl) {
    GAMES = games;
    games.forEach(g => { const b = document.getElementById('rate-' + g.id); if (b) b.onclick = () => openReviews(g); });
    refreshSummary();
    if (requestsEl) drawRequests(requestsEl);
  }
  window.KGFeedback = { init, openReviews, openRequests };
})();
