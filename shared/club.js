/* Kevarcade: link-only copies of the three tennis games for a real tennis club (first one: /bagshot/).
 *
 *   /<club>/            the club's own page (bagshot/index.html): the three games and the club's high scores
 *   /<club>/champion/   Tennis Champion   (a symlink to ../tennischampion, so every update reaches it by itself)
 *   /<club>/club/       Tennis Club       (a symlink to ../mytennisclub)
 *   /<club>/skylob/     Sky Lob           (a symlink to ../skylob)
 *
 * At one of those addresses this sets window.KG_CLUB, and the games then use the club's name, their own saves,
 * their own high-score tables (games '<club>-champion', '<club>-club' and '<club>-skylob') and their own online rooms. Anywhere else it does nothing.
 * Nothing here is linked from the homepage, and the server keeps '<club>-…' scores out of the homepage lists (CLUB_IDS in scores_api.py).
 * ANOTHER CLUB: a line in CLUBS, its id in CLUB_IDS, and a folder like bagshot/ with the page and the three symlinks.
 * ANOTHER GAME: a line in GAMES, its tables in C.boards, a symlink in each club's folder and a card on its page.
 */
(function () {
  const CLUBS = { bagshot: { name: 'Bagshot Tennis Club' } };
  const GAMES = { // here: [folder on Kevarcade, name, the line in the Exit pop-up, its heading]
    champion: ['tennischampion', 'Tennis Champion', 'Everything you’ve earned is kept on this device. Only a match you’re in the middle of is lost.', 'You’re saved'],
    club: ['mytennisclub', 'Tennis Club', 'It carries on from right here next time, on this device.', 'Your club is saved'],
    skylob: ['skylob', 'Sky Lob', 'Your cash, kit and finds are kept on this device. Only a lob you’re in the middle of is lost.', 'You’re saved'],
  };
  const m = location.pathname.match(/^\/([a-z0-9-]+)\/(?:(champion|club|skylob)\/)?(?:index\.html)?$/);
  const css = `.kcb{--k:#12392d;--y:#dff24a;--m:#56685f;--l:#dbe5de;color:#15231d;font:600 16px/1.35 'Barlow Semi Condensed','Barlow',system-ui,sans-serif;text-align:left}
  .kcb *{box-sizing:border-box}.kcb p,.kcb h2{margin:0}
  .kcb .gs,.kcb .ts{display:flex;gap:6px;flex-wrap:wrap}.kcb .gs{margin-bottom:10px}
  .kcb button{font:inherit;color:inherit;border:0;cursor:pointer;min-height:44px;border-radius:10px;padding:8px 14px;background:#e9f0eb;touch-action:manipulation}
  .kcb .gs button{flex:1;font-weight:800;font-size:17px}.kcb .gs .on{background:var(--k);color:#fff}
  .kcb .ts .on{background:var(--y)}.kcb button:focus-visible{outline:3px solid #2f6fd8;outline-offset:2px}
  .kcb .s{color:var(--m);margin:10px 0 6px}
  .kcb ol{list-style:none;margin:0;padding:0}.kcb li{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:8px;align-items:center;min-height:42px;padding:5px 10px;border-top:1px solid var(--l)}
  .kcb li i{font-style:normal;color:var(--m);font-variant-numeric:tabular-nums}.kcb li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kcb li small{color:var(--m);margin-left:6px}.kcb li b{font-weight:800;font-variant-numeric:tabular-nums}
  .kcb li.me{background:var(--y);border-radius:10px;border-color:transparent}.kcb li.me i,.kcb li.me small{color:#3c4a10}
  .kcb .e{padding:22px 8px;color:var(--m);text-align:center}
  .kcb .w{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid var(--l)}.kcb .w span{flex:1;min-width:150px}
  .kcb-b{position:fixed;inset:0;z-index:2147482500;background:rgba(8,28,21,.66);display:grid;place-items:center;padding:12px;user-select:none;-webkit-user-select:none}
  .kcb-b .kcb{background:#fff;border-radius:16px;width:min(540px,100%);max-height:calc(100dvh - 24px);overflow:auto;padding:16px;overscroll-behavior:contain;touch-action:pan-y}
  .kcb .h{display:flex;align-items:center;gap:10px;margin-bottom:12px}.kcb .h h2{flex:1;font:400 25px/1.1 Shrikhand,'Barlow Condensed',serif}.kcb .x{width:44px;padding:0;flex:none}
  .kcb .go{display:grid;gap:8px;margin-top:14px}.kcb .go a,.kcb .go button{display:block;width:100%;min-height:50px;padding:12px 14px;border-radius:12px;text-align:center;font-weight:800;font-size:18px;text-decoration:none;background:var(--k);color:#fff}.kcb .go a.l{background:var(--y);color:#15231d}.kcb .go button{background:#e9f0eb;color:#15231d}.kcb .go .q{background:none;min-height:44px;padding:6px;font-size:16px;font-weight:600;color:var(--m)}
  .kcb-t{position:fixed;right:calc(8px + env(safe-area-inset-right));top:calc(8px + env(safe-area-inset-top));z-index:21;width:44px;height:44px;box-sizing:border-box;border:0;border-radius:10px;padding:3px 0 0;background:#fff;color:#15231d;font:800 13px/1 'Barlow Semi Condensed','Barlow Condensed','Barlow',system-ui,sans-serif;text-align:center;cursor:pointer;touch-action:manipulation;box-shadow:0 2px 0 rgba(0,0,0,.35),0 2px 10px rgba(0,0,0,.25)}.kcb-t i{display:block;font-style:normal;font-size:20px;line-height:1.1}.kcb-t:hover{background:#dff24a}.kcb-t:focus-visible{outline:3px solid #2f6fd8;outline-offset:2px}`;
  function addCss() { if (document.getElementById('kcb-css')) return; const s = document.createElement('style'); s.id = 'kcb-css'; s.textContent = css; document.head.appendChild(s); }
  const sheet = el => ['pointerdown', 'pointerup', 'mousedown', 'touchstart', 'touchmove', 'wheel'].forEach(t => el.addEventListener(t, e => e.stopPropagation(), { passive: true }));

  /* THE WAY OUT: one 🚪 Exit button, in the top right corner of all three tennis games, on Kevarcade and on the club copies. It is 44 x 44 px, 8 px from the
     top and the right, and the games keep that corner clear. A game can set KG_EXIT.save (keep everything now), .hold (pause) and .on (is there anything to save) */
  const at = location.pathname, own0 = at.match(/^\/(tennischampion|mytennisclub|skylob)\/(?:index\.html)?$/), cl = m && CLUBS[m[1]] && m[2] ? m : null;
  const X = own0 ? { home: '/', here: Object.keys(GAMES).find(k => GAMES[k][0] === own0[1]), url: k => '/' + GAMES[k][0] + '/', back: '🕹️ Back to the arcade', bug: 1 }
    : cl ? { home: '/' + cl[1] + '/', here: cl[2], url: k => '/' + cl[1] + '/' + k + '/', back: '🏠 Back to the club page' } : null;
  if (X) {
    window.KG_EXIT = X;
    X.exit = () => {
      addCss(); if (document.querySelector('.kcb-b')) return; try { if (X.hold) X.hold(); if (X.save) X.save(); } catch (e) { /* ignore */ }
      const g = GAMES[X.here], others = Object.keys(GAMES).filter(k => k !== X.here), none = X.on && !X.on(), back = document.createElement('div'); back.className = 'kcb-b';
      back.innerHTML = `<div class="kcb" role="dialog" aria-label="Leave the game"><div class="h"><h2>${none ? 'Leaving already?' : g[3]}</h2><button class="x" data-x="1" aria-label="Close">✕</button></div>
      <p>${!none ? g[2] : X.here === 'club' ? 'Any club you’ve already started is kept on this device.' : 'You can come back any time. There’s nothing to lose yet.'}</p>
      <div class="go">${others.map(k => `<a href="${X.url(k)}">🎾 Play ${GAMES[k][1]}</a>`).join('')}<a class="l" href="${X.home}">${X.back}</a><button data-x="1">Keep playing</button>${X.bug ? '<button class="q" data-bug="1">🐞 Report a problem</button>' : ''}</div></div>`;
      document.body.append(back); const close = () => { back.remove(); removeEventListener('keydown', key, true); }, key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; addEventListener('keydown', key, true); sheet(back);
      back.addEventListener('click', e => {
        e.stopPropagation(); if (e.target.closest('[data-bug]')) { close(); const go = () => window.KGReport && KGReport.open({ game: own0[1] }); if (window.KGReport) return go(); const r = document.createElement('script'); r.src = '/shared/report.js?v=5'; r.onload = go; document.head.appendChild(r); return; }
        if (e.target === back || e.target.closest('[data-x]')) close();
      });
    };
    addEventListener('DOMContentLoaded', () => {
      addCss(); const t = document.createElement('button'); t.className = 'kcb-t'; t.innerHTML = '<i>🚪</i>Exit'; t.title = 'Leave the game, or switch to another one'; t.setAttribute('aria-label', 'Exit: ' + t.title.toLowerCase());
      sheet(t); t.addEventListener('click', e => { e.stopPropagation(); t.blur(); X.exit(); }); document.body.append(t);
    });
  }

  if (!m || !CLUBS[m[1]]) return;
  const id = m[1], C = window.KG_CLUB = { id, name: CLUBS[id].name, home: '/' + id + '/', here: m[2] || '' };
  if (!document.querySelector('meta[name=robots]')) { const r = document.createElement('meta'); r.name = 'robots'; r.content = 'noindex'; document.head.appendChild(r); }
  if (C.here) document.title = GAMES[C.here][1] + ' – ' + C.name;

  window.KGTrack = window.KGTrack || { game: '', off: true };   // no play counting, arcade tab or cloud saves on club pages

  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const num = n => Math.round(n).toLocaleString('en-GB');
  const money = n => n >= 1e12 ? '£' + (n / 1e12).toFixed(2) + 'tn' : n >= 1e9 ? '£' + (n / 1e9).toFixed(2) + 'bn' : n >= 1e6 ? '£' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'm' : n >= 1e4 ? '£' + Math.round(n / 1e3) + 'k' : '£' + num(n);
  const own = r => r.meta && r.meta.club && r.meta.club !== C.name ? r.meta.club : '';
  C.games = {}; for (const k in GAMES) C.games[k] = GAMES[k][1];
  C.boards = {
    champion: [
      { id: 'rating', n: 'Rating', s: 'Best rating reached in Tennis Champion' },
      { id: 'serve', n: 'Fastest serve', s: 'Miles an hour, and it has to go in', f: n => num(n) + ' mph' },
      { id: 'rally', n: 'Longest rally', s: 'Shots in one point', f: n => num(n) + ' shots' },
      { id: 'day', b: () => 'daily-' + today(), n: 'Today’s drill', s: 'The same 25 balls for everybody, new every day' },
      { id: 'wins', n: 'Online wins', s: 'Matches won against other members' }],
    club: [
      { id: 'value', n: 'Richest club', s: 'The most your club has ever been worth', f: money, x: own },
      { id: 'champs', n: 'Champions made', s: 'Grand Slams won by players you brought up', x: own }],
    skylob: [
      { id: 'haul', n: 'Biggest haul', s: 'The most money from one lob', f: money },
      { id: 'high', n: 'Highest lob', s: 'How far up the ball has been', f: n => num(n) + ' m' },
      { id: 'book', n: 'Lost property', s: 'Kinds of things found, out of 50', f: n => num(n) + ' of 50' },
      { id: 'day', b: () => 'daily-' + today(), n: 'Today’s lob', s: 'The same sky and kit for everybody, new every day' }],
  };
  const uid = () => window.KGScores ? KGScores.uid() : '', myName = () => window.KGScores ? KGScores.getName() : '';
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  C.load = async (g, b, limit) => {
    const r = await fetch('/api/scores/' + id + '-' + g + '/' + (b.b ? b.b() : b.id) + '?limit=' + (limit || 50) + '&uid=' + encodeURIComponent(uid()), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };

  const row = (i, r, b, me) => `<li class="${me ? 'me' : ''}"><i>${i < 4 ? ['🥇', '🥈', '🥉'][i - 1] : i}</i><span>${esc(r.name)}${me ? '<small>you</small>' : ''}${b.x && b.x(r) ? `<small>${esc(b.x(r))}</small>` : ''}</span><b>${(b.f || num)(r.score)}</b></li>`;
  // the rows of one table: the top `n`, plus the player's own line if they are further down
  C.rows = (d, b, n) => { const R = d.rows || [], top = R.slice(0, n), k = R.findIndex(r => r.me); let h = top.map((r, i) => row(i + 1, r, b, r.me)).join(''); if (k >= n) h += row(k + 1, R[k], b, 1); else if (k < 0 && d.you) h += row(d.you.rank, d.you, b, 1); return h ? `<ol>${h}</ol>` : ''; };
  const names = () => `<div class="w"><span>${myName() ? 'You’re on the tables as <b>' + esc(myName()) + '</b>' : 'Add a name and your scores go on these tables. A first name or nickname is best.'}</span><button data-nm="1">${myName() ? 'Change name' : 'Add my name'}</button></div>`;

  /* Draw the tables into `el`. o: { g: game, b: board id, one: only that game's tables, n: rows } */
  C.draw = (el, o) => {
    addCss(); el.classList.add('kcb'); o = o || {}; let g = o.g || 'champion', b = C.boards[g].find(x => x.id === o.b) || C.boards[g][0], turn = 0; const n = o.n || 20;
    const head = document.createElement('div'), list = document.createElement('div'), foot = document.createElement('div'); el.append(head, list, foot);
    const fill = async quiet => {
      const t = ++turn; if (!quiet) list.innerHTML = `<p class="s">${b.s}</p><p class="e">Loading…</p>`;
      try { const d = await C.load(g, b); if (t === turn) list.innerHTML = `<p class="s">${b.s}</p>` + (C.rows(d, b, n) || '<p class="e">Nobody is on this one yet. Be the first!</p>'); }
      catch (e) { if (t === turn && !quiet) list.innerHTML = '<p class="e">Can’t reach the scores just now. Your best is kept, and goes up next time.</p>'; }
    };
    const tabs = () => {
      head.innerHTML = (o.one ? '' : `<div class="gs">${Object.keys(C.games).map(k => `<button data-g="${k}" class="${k === g ? 'on' : ''}" aria-pressed="${k === g}">${C.games[k]}</button>`).join('')}</div>`) + `<div class="ts">${C.boards[g].map(x => `<button data-b="${x.id}" class="${x === b ? 'on' : ''}" aria-pressed="${x === b}">${x.n}</button>`).join('')}</div>`;
      foot.innerHTML = names();
    };
    el.addEventListener('click', async e => {
      const q = e.target.closest('button'); if (!q) return;
      if (q.dataset.g) { g = q.dataset.g; b = C.boards[g][0]; } else if (q.dataset.b) b = C.boards[g].find(x => x.id === q.dataset.b); else if (q.dataset.nm) { if (!(await KGScores.askName('This is the name other members see. A first name or nickname is best.'))) return; if (o.named) o.named(); } else return;
      tabs(); fill();
    });
    tabs(); fill(); return { again: () => fill(1) };
  };
  /* The tables as a pop-up inside a game */
  C.show = (g, b, named) => {
    addCss(); const back = document.createElement('div'), box = document.createElement('div'), h = document.createElement('div'), in_ = document.createElement('div');
    back.className = 'kcb-b'; box.className = 'kcb'; h.className = 'h'; h.innerHTML = `<h2>${esc(C.name)}</h2><button class="x" aria-label="Close">✕</button>`; box.append(h, in_); back.append(box); document.body.append(back);
    const key = e => { if (e.target.closest && e.target.closest('.kgs-back')) return; if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (!back.contains(e.target)) e.stopPropagation(); };
    const close = () => { back.remove(); removeEventListener('keydown', key, true); const t = document.getElementById('ctab'); if (t) C.mini(t, g); }; addEventListener('keydown', key, true);
    ['pointerdown', 'pointerup', 'mousedown', 'touchstart', 'touchmove', 'wheel', 'keydown'].forEach(t => back.addEventListener(t, e => e.stopPropagation(), { passive: true }));
    back.addEventListener('click', e => { e.stopPropagation(); if (e.target === back) close(); }); h.querySelector('.x').onclick = close;
    const T = C.draw(in_, { g, b, named: () => { if (named) named(); setTimeout(T.again, 1500); } }); setTimeout(() => back.isConnected && T.again(), 1500); return close;   // once more, for a score the game sent as this opened
  };
  /* A small top three (plus you) for a game's own menu */
  C.mini = async (el, g, n) => {
    addCss(); const b = C.boards[g][0]; el.classList.add('kcb');
    try { const d = await C.load(g, b); el.innerHTML = C.rows(d, b, n || 3) || '<p class="e" style="padding:8px">Nobody is on the club table yet. Be the first!</p>'; } catch (e) { el.innerHTML = '<p class="e" style="padding:8px">Can’t reach the club table just now.</p>'; }
  };
})();
