/* KevArcade homepage: the Morning Edition (yesterday's high-score roundup, written each morning by the storyteller)
   and the daily / weekly challenges. Both come from /api/daily/* (see _server/storyteller/README.md) and go in
   #dailyRow, which index.html puts under the top row. If the storyteller has nothing, the row stays empty. */
(function () {
  'use strict';
  const row = document.getElementById('dailyRow');
  if (!row) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (() => { try { return localStorage.getItem('kg-uid') || ''; } catch (e) { return ''; } })();
  const get = u => fetch(u, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const longDate = d => { const [y, m, dd] = d.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, dd)); return `${DAYS[dt.getUTCDay()]} ${dd} ${MONTHS[m - 1]} ${y}`; };

  const css = document.createElement('style');
  css.textContent = `
  #dailyRow:empty { display: none; }
  .daily-row { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; margin-top: 18px; }
  @media (min-width: 1200px) { .daily-row.two { grid-template-columns: minmax(0, 1.55fr) minmax(360px, 1fr); align-items: start; } }
  /* ---- the newspaper ---- */
  .me-paper { position: relative; color: #1d1a16; border-radius: 6px; padding: 18px 22px 16px; overflow: hidden;
    background: radial-gradient(120% 90% at 30% 10%, #fbf5e6 0%, #f2e8cf 60%, #e9dcbc 100%);
    box-shadow: 0 1px 0 #fff8 inset, 0 18px 40px rgba(0,0,0,.45), 0 0 0 1px #c8b88f; font-family: Georgia, 'Times New Roman', serif; }
  .me-paper::after { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .35; mix-blend-mode: multiply;
    background-image: radial-gradient(rgba(90,70,30,.18) 1px, transparent 1.2px); background-size: 3px 3px; }
  .me-top { display: flex; justify-content: space-between; gap: 10px; font: 700 .68rem/1.2 Georgia, serif; letter-spacing: .12em; text-transform: uppercase; color: #5b4e35; }
  .me-mast { text-align: center; margin: 4px 0 2px; font-family: 'Cinzel', Georgia, serif; font-weight: 700; font-size: clamp(1.5rem, 4.2vw, 2.6rem); letter-spacing: .03em; line-height: 1; color: #15120d; }
  .me-mast small { display: block; font: italic 400 .8rem Georgia, serif; letter-spacing: .02em; color: #5b4e35; margin-top: 5px; }
  .me-rule { border: 0; border-top: 3px double #2b2418; margin: 8px 0 10px; }
  .me-date { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; font: 400 .74rem Georgia, serif; color: #3d3425; border-bottom: 1px solid #2b2418; padding-bottom: 6px; margin-bottom: 10px; }
  .me-head { font: 900 clamp(1.35rem, 3.4vw, 2.05rem)/1.08 Georgia, 'Times New Roman', serif; margin: 2px 0 6px; letter-spacing: -.01em; }
  .me-stand { font: italic 1.02rem/1.4 Georgia, serif; color: #3a3125; margin: 0 0 12px; }
  .me-cols { column-count: 2; column-gap: 26px; column-rule: 1px solid rgba(43,36,24,.35); }
  @media (max-width: 680px) { .me-cols { column-count: 1; } .me-paper { padding: 14px 14px 12px; } }
  .me-story { break-inside: avoid; margin: 0 0 12px; }
  .me-story h3 { font: 800 1.02rem/1.2 Georgia, serif; margin: 0 0 3px; color: #15120d; }
  .me-story h3 a { color: inherit; text-decoration: none; } .me-story h3 a:hover { text-decoration: underline; }
  .me-story p { margin: 0; font-size: .93rem; line-height: 1.45; text-align: justify; hyphens: auto; }
  .me-story .k { font: 700 .62rem Georgia, serif; letter-spacing: .14em; text-transform: uppercase; color: #8c2b12; }
  .me-watch { break-inside: avoid; border: 2px solid #2b2418; padding: 8px 10px; margin: 0 0 12px; background: rgba(255,255,255,.35); }
  .me-watch b { font: 700 .66rem Georgia, serif; letter-spacing: .16em; text-transform: uppercase; display: block; color: #8c2b12; margin-bottom: 2px; }
  .me-watch p { margin: 0; font-size: .93rem; line-height: 1.4; }
  .me-sign { font: italic .9rem Georgia, serif; text-align: center; color: #4a3f2c; margin: 4px 0 10px; }
  .me-more { display: none; }
  .me-paper.short .me-body { max-height: 330px; overflow: hidden; -webkit-mask-image: linear-gradient(#000 70%, transparent); mask-image: linear-gradient(#000 70%, transparent); }
  .me-paper.short .me-more { display: inline-flex; }
  .me-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; border-top: 1px solid #2b2418; padding-top: 10px; position: relative; z-index: 1; }
  .me-btn { font: 700 .82rem system-ui, sans-serif; border: 1.5px solid #2b2418; background: #fffaf0; color: #1d1a16; border-radius: 999px; padding: 6px 12px; cursor: pointer; }
  .me-btn:hover { background: #2b2418; color: #fbf5e6; }
  .me-btn.main { background: #1d1a16; color: #fbf5e6; } .me-btn.main:hover { background: #8c2b12; border-color: #8c2b12; }
  .me-sel { font: .82rem system-ui, sans-serif; border: 1.5px solid #2b2418; background: #fffaf0; border-radius: 999px; padding: 5px 10px; color: #1d1a16; max-width: 220px; }
  .me-opt { margin-left: auto; font: .74rem system-ui, sans-serif; color: #5b4e35; background: none; border: 0; text-decoration: underline; cursor: pointer; padding: 4px; }
  .me-note { font: .78rem system-ui, sans-serif; color: #5b4e35; width: 100%; }
  .me-old { font: 700 .72rem system-ui, sans-serif; background: #8c2b12; color: #fff; padding: 2px 8px; border-radius: 4px; }
  /* ---- challenges ---- */
  .ch-box { margin: 0 !important; border-radius: 22px; padding: 16px 16px 12px; color: #e8ebff; background: linear-gradient(180deg, #1c0b2e, #0e0618);
    border: 2px solid #ff7ad9; box-shadow: 0 0 0 4px rgba(255,122,217,.12), 0 18px 40px rgba(0,0,0,.45); }
  .ch-box h2 { margin: 0 0 2px; font: 400 .95rem 'Press Start 2P', monospace; color: #ffe066; text-shadow: 2px 2px 0 #7a1d4a; }
  .ch-box h2::after { display: none; }
  .ch-sub { color: #f5b8e6; font-size: .84rem; margin: 6px 0 10px; }
  .ch-grp { display: flex; justify-content: space-between; align-items: baseline; margin: 12px 0 6px; font: 700 .7rem system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #c9a7ff; }
  .ch-grp span { font-weight: 600; letter-spacing: 0; text-transform: none; color: #9e8fc2; }
  .ch { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 9px 10px; border-radius: 14px;
    background: rgba(255,255,255,.05); border: 1px solid rgba(255,122,217,.18); margin-bottom: 7px; color: inherit; text-decoration: none; }
  .ch:hover { border-color: #ff7ad9; background: rgba(255,122,217,.09); }
  .ch .em { font-size: 1.5rem; text-align: center; }
  .ch b { display: block; font-size: .95rem; color: #fff; }
  .ch .bl { display: block; font-size: .8rem; color: #d9cdf0; margin-top: 2px; line-height: 1.3; }
  .ch .gl { display: block; font-size: .74rem; color: #ffe066; margin-top: 3px; font-weight: 700; }
  .ch .st { text-align: center; font-size: .7rem; color: #9e8fc2; min-width: 54px; }
  .ch .tick { display: block; font-size: 1.45rem; line-height: 1; }
  .ch.done { border-color: #3ddc84; background: rgba(61,220,132,.1); }
  .ch.done b::after { content: ' ✓'; color: #3ddc84; }
  .ch-champs { margin-top: 10px; font-size: .8rem; color: #d9cdf0; }
  .ch-champs b { color: #ffe066; }
  .ch-foot { font-size: .72rem; color: #8f82b2; margin-top: 8px; }
  @media (max-width: 600px) { .ch-box { border-radius: 16px; padding: 12px 10px 10px; } .ch-box h2 { font-size: .72rem; } .ch .bl { display: none; } }
  .me-toast { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); background: #1d1a16; color: #fbf5e6; padding: 10px 16px; border-radius: 999px;
    font: 700 .9rem system-ui, sans-serif; z-index: 900; box-shadow: 0 8px 24px rgba(0,0,0,.4); }`;
  document.head.appendChild(css);

  function toast(t) {
    const d = document.createElement('div'); d.className = 'me-toast'; d.textContent = t; document.body.appendChild(d);
    setTimeout(() => d.remove(), 2600);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { }
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { } ta.remove(); return ok;
  }

  let paper = null, chal = null, archive = [], today = null, optedOut = false;
  const box = { paper: document.createElement('div'), chal: document.createElement('div') };

  function paperHtml(p) {
    const stories = (p.stories || []).map(s => `<div class="me-story">${s.kind ? `<div class="k">${esc({ new_champ: 'New champion', close_race: 'Neck and neck', daily_winner: 'Daily winner', new_game: 'New arrival', newcomer: 'Welcome', streak: 'On a run', challenge_done: 'Challenge', personal_best: 'Personal best' }[s.kind] || '')}</div>` : ''}
      <h3>${s.emoji ? esc(s.emoji) + ' ' : ''}${s.game ? `<a href="/${esc(s.game)}/">${esc(s.title)}</a>` : esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('');
    const opts = archive.map(a => `<option value="${esc(a.date)}"${a.date === p.date ? ' selected' : ''}>${esc(longDate(a.date))}: ${esc(a.headline.slice(0, 40))}</option>`).join('');
    return `<div class="me-paper short">
      <div class="me-top"><span>Est. 2026</span><span>Price: one coin</span></div>
      <div class="me-mast">The KevArcade Morning Edition<small>All the high-score news that fits, and some that doesn't</small></div>
      <hr class="me-rule">
      <div class="me-date"><span>${esc(longDate(p.date))}</span>${p.date !== today ? '<span class="me-old">From the archive</span>' : ''}<span>Covering ${esc(p.covers ? longDate(p.covers) : 'yesterday')}</span></div>
      <div class="me-body"><h2 class="me-head">${esc(p.headline)}</h2><p class="me-stand">${esc(p.standfirst)}</p>
        <div class="me-cols">${stories}${p.watch ? `<div class="me-watch"><b>👀 One to watch</b><p>${esc(p.watch)}</p></div>` : ''}</div>
        ${p.sign_off ? `<p class="me-sign">${esc(p.sign_off)}</p>` : ''}</div>
      <div class="me-bar">
        <button class="me-btn me-more" data-a="more">Read the full edition</button>
        <button class="me-btn main" data-a="copy">📋 Copy for family chat</button>
        ${navigator.share ? '<button class="me-btn" data-a="share">📤 Share</button>' : ''}
        ${archive.length > 1 ? `<select class="me-sel" data-a="arch" aria-label="Past editions">${opts}</select>` : ''}
        ${p.date !== today && archive.some(a => a.date === today) ? '<button class="me-btn" data-a="today">Back to today</button>' : ''}
        ${uid ? `<button class="me-opt" data-a="opt">${optedOut ? 'You’re kept out of the paper. Let me back in' : 'Keep me out of the paper'}</button>` : ''}
      </div></div>`;
  }

  function left(ms) {
    const m = Math.max(0, Math.round((ms - Date.now()) / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
    return d ? `${d}d ${h}h left` : h ? `${h}h ${m % 60}m left` : `${m}m left`;
  }
  function chalHtml(c) {
    const one = x => `<a class="ch${x.done ? ' done' : ''}" href="/${esc(x.game)}/"><span class="em">${esc(x.emoji)}</span>
        <span><b>${esc(x.title)}</b><span class="bl">${esc(x.blurb)}</span><span class="gl">${esc(x.gameTitle)} · ${esc(x.goal)}</span></span>
        <span class="st">${x.done ? '<span class="tick">✅</span>Done!' : `<span class="tick">🎯</span>${x.count ? x.count + ' done' : 'Be first'}`}</span></a>`;
    const champs = (c.champs || []).slice(0, 5);
    return `<section class="ch-box" aria-labelledby="chH"><h2 id="chH">🎯 Challenges</h2>
      ${c.dailyIntro ? `<div class="ch-sub">${esc(c.dailyIntro)}</div>` : ''}
      ${c.daily.length ? `<div class="ch-grp">Today<span>${esc(left(c.dayEnds))}</span></div>${c.daily.map(one).join('')}` : ''}
      ${c.weekly.length ? `<div class="ch-grp">This week<span>${esc(left(c.weekEnds))}</span></div>${c.weeklyIntro ? `<div class="ch-sub" style="margin-top:0">${esc(c.weeklyIntro)}</div>` : ''}${c.weekly.map(one).join('')}` : ''}
      ${champs.length ? `<div class="ch-champs">🏅 This week’s challenge champs: ${champs.map(x => `<b>${esc(x.name)}</b> ${x.n}`).join(' · ')}</div>` : ''}
      <div class="ch-foot">Ticked off automatically when the game sends your score, on any device using your Kevarcade pass.</div></section>`;
  }

  function draw() {
    row.className = 'daily-row' + (paper && chal ? ' two' : '');
    row.innerHTML = '';
    if (paper) { box.paper.innerHTML = paperHtml(paper); row.appendChild(box.paper); }
    if (chal && (chal.daily.length || chal.weekly.length)) { box.chal.innerHTML = chalHtml(chal); row.appendChild(box.chal); }
    const pp = box.paper.querySelector('.me-paper');
    if (pp) { const body = pp.querySelector('.me-body'); if (body && body.scrollHeight <= 350) pp.classList.remove('short'); }
  }

  box.paper.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]'); if (!a || a.tagName === 'SELECT') return;
    const act = a.dataset.a;
    if (act === 'more') a.closest('.me-paper').classList.remove('short');
    else if (act === 'copy') toast(await copy(paper.chat) ? 'Copied! Paste it into the family chat 📱' : 'Couldn’t copy, sorry');
    else if (act === 'share') { try { await navigator.share({ title: 'KevArcade Morning Edition', text: paper.chat }); } catch (err) { } }
    else if (act === 'today') show(today);
    else if (act === 'opt') {
      const r = await fetch('/api/daily/optout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid, out: !optedOut }) }).then(r => r.ok ? r.json() : null).catch(() => null);
      if (r) { optedOut = r.out; draw(); toast(optedOut ? 'Done: the paper won’t mention you from tomorrow.' : 'Welcome back to the paper!'); }
    }
  });
  box.paper.addEventListener('change', e => { if (e.target.dataset.a === 'arch') show(e.target.value); });

  async function show(date) {
    const p = await get('/api/daily/roundup?date=' + encodeURIComponent(date));
    if (p) { paper = p; draw(); box.paper.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }

  async function start() {
    const [arch, ch, opt] = await Promise.all([get('/api/daily/roundup/archive?limit=40'), get('/api/daily/challenges' + (uid ? '?uid=' + encodeURIComponent(uid) : '')),
      uid ? get('/api/daily/optout?uid=' + encodeURIComponent(uid)) : null]);
    archive = (arch && arch.rows) || [];
    chal = ch; optedOut = !!(opt && opt.out);
    today = ch && ch.date;
    if (archive.length) {
      today = today || archive[0].date;
      paper = await get('/api/daily/roundup?date=' + encodeURIComponent(archive[0].date));
    }
    draw();
  }
  start();
  window.KGMorning = { reload: start };
})();
