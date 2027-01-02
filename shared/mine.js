/* Kevarcade: My games (homepage). A player's own favourites list and a dashboard of their own play. Other players are never sent any of it (Kev's /admin/ has its own play figures).
 *
 *   Opens from ❤️ My games (#hbMine, #mbMine) or kevarcade.uk/#mine. Hearts: any [data-fav="<game id>"] button, and the
 *   ❤️ button under the back tab inside every game (shared/tracker.js).
 *   Favourites: localStorage kg-favs = { l: [ids in their order], p: changes not sent yet }, kept on the server (POST /api/me) so they follow a
 *   Kevarcade pass. Only the change is sent, never an old copy of the whole list. Dashboard: GET /api/me?uid=&plays=1 = every go [game, started, seconds], added up here
 *   in the player's own time zone. Play counting switched off (kg-notrack) = favourites still work, the dashboard says why it's empty.
 *   Needs SECTIONS, BYID, PEOPLE, howTxt-style scores and KGGuide from the homepage. window.KGMine is a test hook.
 */
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  const uid = () => window.KGScores ? KGScores.uid() : ls('kg-uid');
  const G = id => BYID[id], secOf = {}; SECTIONS.forEach(s => s.games.forEach(g => { secOf[g.id] = s.name; }));
  const all = SECTIONS.flatMap(s => s.games);

  // ==== FAVOURITES ====
  // p = changes the server hasn't had yet: [[id, 1 | 0], ...], or 'all' when the order changed
  const read = () => { try { const o = JSON.parse(ls('kg-favs') || 'null'); if (o && Array.isArray(o.l)) return o; } catch (e) { } return { l: [], p: [] }; };
  const write = o => ls('kg-favs', JSON.stringify(o)), owes = o => o.p === 'all' || (o.p || []).length > 0, favs = () => read().l.filter(G);
  let busy = false;
  async function send() {
    const o = read(); if (busy || !owes(o)) return; busy = true; let again = false;
    try {
      const r = await fetch('/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o.p === 'all' ? { uid: uid(), favs: o.l } : { uid: uid(), ops: o.p }) });
      if (r.ok) { const sv = (await r.json()).favs, n = read(); if (JSON.stringify(n) === JSON.stringify(o)) { write({ l: sv.list, p: [] }); paint(); } else { if (o.p !== 'all' && n.p !== 'all') write({ l: n.l, p: n.p.slice(o.p.length) }); again = true; } }
    } catch (e) { }
    busy = false; if (again) send();
  }
  function toggle(id) {
    const o = read(), on = !o.l.includes(id); write({ l: on ? o.l.concat(id) : o.l.filter(x => x !== id), p: o.p === 'all' ? 'all' : (o.p || []).concat([[id, on ? 1 : 0]]) }); paint(); send();
    if (window.KGSfx) KGSfx.play(on ? 'coin' : 'blip'); say(on ? `❤️ ${esc(G(id).title)} is in My games` : `${esc(G(id).title)} taken out of My games`); return on;
  }
  const order = l => { write({ l: l.concat(read().l.filter(x => !G(x))), p: 'all' }); paint(); send(); };
  function sync(me) { if (!me) return; const o = read(); if (owes(o)) send(); else if (me.favs) { if (JSON.stringify(me.favs.list) !== JSON.stringify(o.l)) { write({ l: me.favs.list, p: [] }); paint(); } } else if (o.l.length) { write({ l: o.l, p: 'all' }); send(); } }
  function paint() {
    const l = new Set(read().l);
    document.querySelectorAll('[data-fav]').forEach(b => { const on = l.has(b.dataset.fav), g = G(b.dataset.fav); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', (on ? 'Take ' : 'Add ') + (g ? g.title : 'this') + (on ? ' out of My games' : ' to My games')); b.title = on ? 'In My games' : 'Add to My games'; });
    row(); if (D && !editing) drawFavs();
  }
  // the row near the top of the homepage, once there is something in it
  function row() {
    const el = document.getElementById('favRow'); if (!el) return; const l = favs();
    el.innerHTML = l.length ? `<section class="favr" aria-label="My games"><button type="button" class="favr-h" data-mine>❤️ My games</button><div class="favr-l">${l.map(id => `<a href="/${id}/"><img src="/thumbs/${id}.jpg" alt="" loading="lazy"><span>${esc(G(id).title)}</span></a>`).join('')}</div></section>` : '';
  }
  let T = null, tt = 0;
  function say(html) { if (!T) { T = document.createElement('div'); T.className = 'mi-say'; T.setAttribute('role', 'status'); document.body.appendChild(T); } T.innerHTML = html; T.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => T.classList.remove('on'), 2400); }

  // ==== NUMBERS (all worked out here, from this player's own goes) ====
  const DAY = 864e5, dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  const dayAt = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };   // n days ago, at noon so clock changes don't matter
  const tm = s => { const m = Math.round(s / 60); if (m < 1) return s > 0 ? 'under a minute' : '0 min'; if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + ' h' + (r && h < 100 ? ' ' + r + ' min' : ''); };
  const nice = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  function work(me) {
    const plays = (me.plays || []).filter(p => G(p[0])), games = {}, days = {}, parts = [0, 0, 0, 0], secs = {}; let total = 0, longest = null;
    Object.entries(me.games || {}).forEach(([id, x]) => { if (G(id) && x.seconds > 0) { games[id] = { s: x.seconds, n: x.sessions, last: x.last }; total += x.seconds; secs[secOf[id]] = (secs[secOf[id]] || 0) + x.seconds; } });
    plays.forEach(([id, t, s]) => { const k = dayKey(t); days[k] = (days[k] || 0) + s; const h = new Date(t).getHours(); parts[h < 5 ? 3 : h < 12 ? 0 : h < 17 ? 1 : h < 22 ? 2 : 3] += s; if (!longest || s > longest[2]) longest = [id, t, s]; });
    // days in a row: counts up to today, or to yesterday if they haven't played yet today
    let run = 0, best = 0, cur = 0; const first = plays.length ? plays[plays.length - 1][1] : 0, span = first ? Math.ceil((Date.now() - first) / DAY) + 1 : 0;
    for (let n = span; n >= 0; n--) { if (days[dayKey(dayAt(n))]) { cur++; best = Math.max(best, cur); } else if (n > 0) cur = 0; } run = cur;
    const big = Object.entries(days).sort((a, b) => b[1] - a[1])[0], sum = (a, b) => { let t = 0; for (let n = a; n < b; n++) t += days[dayKey(dayAt(n))] || 0; return t; };
    const scores = {}; (me.scores || []).forEach(x => { if (onBoard(x)) (scores[x.game] = scores[x.game] || []).push(x); });
    return { plays, games, days, parts, secs, total, longest, run, best, first, big, sum, scores, tables: Object.values(scores).reduce((a, l) => a + l.length, 0) };
  }
  // best score on a game's main table (or any table of theirs on it), in words
  const bestOf = (W, id) => { const l = W.scores[id]; if (!l) return ''; const g = G(id), x = l.find(y => y.board === g.scores.board) || l[0]; return g.scores.fmt(x.score, x.board); };

  // ==== THE PAGE ====
  const css = document.createElement('style'); css.textContent = `
  .favr{display:flex;align-items:center;gap:12px;margin:4px 0 14px;padding:10px 12px;border-radius:16px;background:rgba(30,8,2,.5);border:2px solid rgba(255,111,145,.6)}
  .favr-h{flex:none;font:800 .9rem/1.2 system-ui,sans-serif;color:#2a0714;background:#ff8fab;border:0;border-radius:999px;min-height:40px;padding:0 14px;cursor:pointer}
  .favr-l{display:flex;gap:9px;overflow-x:auto;scrollbar-width:thin;scrollbar-color:#ff8fab66 transparent;min-width:0;overscroll-behavior-x:contain}
  .favr-l a{flex:none;width:104px;color:#ffe9d2;text-decoration:none;font:700 .76rem/1.2 system-ui,sans-serif}.favr-l img{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:9px;display:block;border:2px solid transparent;box-sizing:border-box}.favr-l a:hover img,.favr-l a:focus-visible img{border-color:#ffd23f}
  .favr-l span{display:block;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  @media(max-width:600px){.favr{flex-direction:column;align-items:stretch;gap:8px;padding:9px}.favr-h{align-self:flex-start;min-height:36px}.favr-l a{width:92px}}
  .fav{flex:none;background:none;border:0;border-left:1px solid var(--line,#2a3054);cursor:pointer;padding:0 13px;font-size:1rem;line-height:1;color:#ffe9d2}.fav::before{content:"🤍";opacity:.75}.fav.on::before{content:"❤️";opacity:1}.fav:hover{background:rgba(255,255,255,.07)}.fav:focus-visible{outline:3px solid #46e0ff;outline-offset:-3px}
  .mi-say{position:fixed;left:50%;bottom:22px;transform:translate(-50%,20px);z-index:9100;max-width:calc(100vw - 24px);box-sizing:border-box;background:#1b0a26;color:#fff;border:2px solid #ff8fab;border-radius:999px;padding:11px 18px;font:700 .92rem/1.3 system-ui,sans-serif;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;text-align:center}.mi-say.on{opacity:1;transform:translate(-50%,0)}
  .mi-back{position:fixed;inset:0;z-index:960;background:rgba(8,3,14,.82);overflow-y:auto;overscroll-behavior:contain;padding:18px}
  .mi{max-width:1000px;margin:0 auto;background:linear-gradient(180deg,#241036,#140a22);color:#efe4fb;border:2px solid #ff8fab;border-radius:22px;padding:20px 22px 26px;box-sizing:border-box;font:400 1rem/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}
  .mi *{box-sizing:border-box}.mi-h{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.mi-h h2{margin:0;font:400 1.6rem/1.1 Bungee,Impact,sans-serif;color:#fff;text-shadow:0 3px 0 #7a1d4a;letter-spacing:.01em;text-transform:none;display:block}.mi-h h2::after{display:none}
  .mi-h p{margin:0;color:#cbb6e0;font-size:.9rem}.mi-x{margin-left:auto;width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.1);color:#fff;font-size:18px;cursor:pointer;flex:none}
  .mi section{margin-top:24px}.mi h3{margin:0;font:800 1.1rem/1.25 system-ui,sans-serif;color:#fff;display:flex;align-items:center;gap:10px;flex-wrap:wrap}.mi h3 .r{margin-left:auto;display:flex;gap:7px}
  .mi-b{font:700 .84rem/1 system-ui,sans-serif;min-height:40px;padding:0 14px;border-radius:999px;border:1.5px solid rgba(255,143,171,.7);background:none;color:#ffe1e8;cursor:pointer}.mi-b:hover,.mi-b[aria-pressed=true]{background:#ff8fab;color:#2a0714;border-color:#ff8fab}.mi button:focus-visible,.mi a:focus-visible,.mi input:focus-visible{outline:3px solid #46e0ff;outline-offset:2px}
  .mi-t{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:18px}.mi-t div{background:rgba(255,255,255,.06);border-radius:14px;padding:12px 14px}.mi-t b{display:block;font-size:1.5rem;line-height:1.15;color:#fff}.mi-t span{color:#cbb6e0;font-size:.84rem}.mi-t i{display:block;font-style:normal;color:#ffd98a;font-size:.8rem;margin-top:3px}
  .mi-g{list-style:none;margin:12px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:8px}.mi-g li{display:flex;align-items:center;background:rgba(255,255,255,.05);border-radius:13px;overflow:hidden;min-height:64px}
  .mi-g a{flex:1;min-width:0;display:flex;align-items:center;gap:11px;color:inherit;text-decoration:none}.mi-g a:hover b{text-decoration:underline}.mi-g img{width:100px;aspect-ratio:16/10;object-fit:cover;flex:none;display:block}.mi-g .tx{min-width:0;padding:5px 6px 5px 0}.mi-g b{display:block;color:#fff;font-size:.96rem;line-height:1.2}.mi-g small{display:block;color:#cbb6e0;font-size:.8rem;line-height:1.35;margin-top:2px}
  .mi-g .ed{flex:none;display:flex}.mi-g .ed button{width:42px;height:44px;border:0;background:none;color:#ffe1e8;font-size:1.05rem;cursor:pointer}.mi-g .ed button:hover{background:rgba(255,255,255,.12)}.mi-g .ed button:disabled{opacity:.25;cursor:default}
  .mi-add{margin-top:12px;background:rgba(0,0,0,.25);border-radius:14px;padding:12px}.mi-add input{width:100%;font:600 16px system-ui,sans-serif;color:#fff;background:#140a22;border:2px solid rgba(255,143,171,.6);border-radius:12px;padding:11px 14px}.mi-add ul{max-height:330px;overflow-y:auto}
  .mi-none{margin:12px 0 0;padding:14px 16px;border-radius:14px;background:rgba(255,255,255,.05);color:#dccbee}
  .mi-c{margin-top:12px;background:rgba(0,0,0,.25);border-radius:16px;padding:14px 16px 10px}.mi-say2{min-height:1.5em;color:#dccbee;font-size:.92rem;margin:0 0 10px}.mi-say2 b{color:#fff}
  .mi-p{position:relative;height:150px;display:flex;gap:2px;align-items:flex-end;margin-left:46px;border-bottom:1px solid rgba(255,255,255,.28)}.mi-p .ln{position:absolute;left:0;right:0;height:1px;background:rgba(255,255,255,.12)}.mi-p .ln span{position:absolute;right:calc(100% + 7px);top:-.7em;font-size:.72rem;color:#b9a6d0;white-space:nowrap}
  .mi-d{flex:1;height:100%;display:flex;align-items:flex-end;justify-content:center;cursor:pointer;position:relative}.mi-d i{display:block;width:100%;max-width:38px;background:#ff8fab;border-radius:4px 4px 0 0;min-height:0}.mi-d:hover,.mi-d.on{background:rgba(255,255,255,.07)}.mi-d:hover i,.mi-d.on i{background:#ffc2d1}
  .mi-xl{display:flex;gap:2px;margin:5px 0 0 46px;color:#b9a6d0;font-size:.72rem}.mi-xl span{flex:1;text-align:center;white-space:nowrap;overflow:visible;width:0;display:flex;justify-content:center}
  .mi details{margin-top:8px;font-size:.84rem;color:#b9a6d0}.mi summary{cursor:pointer;padding:7px 0}.mi details table{border-collapse:collapse}.mi details td{padding:3px 16px 3px 0;color:#efe4fb}
  .mi-2{display:grid;grid-template-columns:1fr 1fr;gap:12px 22px}.mi-hb{margin-top:12px;display:grid;gap:9px}.mi-hb>div{display:grid;grid-template-columns:132px minmax(0,1fr);gap:10px;align-items:center;font-size:.88rem}.mi-hb .tr{display:flex;align-items:center;gap:8px}.mi-hb .tr i{display:block;height:16px;background:#ff8fab;border-radius:0 4px 4px 0;min-width:2px}.mi-hb .tr span{white-space:nowrap;color:#dccbee;font-size:.82rem}
  .mi-f{margin:12px 0 0;padding:0;list-style:none;display:grid;gap:8px}.mi-f li{background:rgba(255,255,255,.05);border-radius:12px;padding:9px 13px;font-size:.92rem;color:#dccbee}.mi-f b{color:#fff}
  .mi-n{margin:24px 0 0;color:#b9a6d0;font-size:.84rem}.mi-n button{font:inherit;color:#ffc2d1;background:none;border:0;padding:6px 0;text-decoration:underline;cursor:pointer}
  @media(max-width:700px){.mi-back{padding:0}.mi{border:0;border-radius:0;min-height:100%;padding:14px 14px 40px}.mi-t{grid-template-columns:1fr 1fr}.mi-t b{font-size:1.25rem}.mi-2{grid-template-columns:1fr}.mi-h h2{font-size:1.3rem}.mi-h p{order:3;width:100%}.mi-p{height:130px}.mi-hb>div{grid-template-columns:118px minmax(0,1fr)}.mi-g img{width:86px}}
  @media(prefers-reduced-motion:reduce){.mi-say{transition:none}}`;
  document.head.appendChild(css);

  let D = null, W = null, state = 'load', editing = false, adding = false, range = +(ls('kg-mine-range') || 7) === 30 ? 30 : 7, more = false, back = null, was = null;
  const item = (id, sub, tools) => `<li><a href="/${id}/"><img src="/thumbs/${id}.jpg" alt="" loading="lazy"><span class="tx"><b>${G(id).emoji} ${esc(G(id).title)}</b><small>${sub}</small></span></a>${tools}</li>`;
  const lineOf = id => { const x = W && W.games[id], b = W ? bestOf(W, id) : ''; return [x ? tm(x.s) + ' played' : W ? 'Not played yet' : esc(secOf[id]), b ? '🏆 ' + esc(b) : ''].filter(Boolean).join('<br>'); };
  const heart = id => `<button type="button" class="fav" data-fav="${id}"></button>`;
  function drawFavs() {
    const el = D && D.querySelector('#miFavs'); if (!el) return; const l = favs();
    el.innerHTML = `<h3>❤️ Favourites <span class="r">${l.length ? `<button type="button" class="mi-b" data-a="edit" aria-pressed="${editing}">${editing ? 'Done' : 'Change order'}</button>` : ''}<button type="button" class="mi-b" data-a="add" aria-pressed="${adding}">${adding ? 'Close' : '+ Add games'}</button></span></h3>
      ${adding ? `<div class="mi-add"><input type="search" id="miFind" placeholder="Type a game’s name" aria-label="Find a game to add" autocomplete="off"><ul class="mi-g" id="miFound"></ul></div>` : ''}
      ${l.length ? `<ul class="mi-g">${l.map((id, i) => item(id, lineOf(id), editing ? `<span class="ed"><button type="button" data-mv="${id}|-1" ${i ? '' : 'disabled'} aria-label="Move ${esc(G(id).title)} up">▲</button><button type="button" data-mv="${id}|1" ${i < l.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(G(id).title)} down">▼</button></span>` : heart(id))).join('')}</ul>`
        : `<p class="mi-none">Nothing here yet. Tap the 🤍 on any game, or <b>+ Add games</b>, and it stays here and at the top of the homepage.</p>`}`;
    if (adding) { const f = el.querySelector('#miFind'); f.value = adding === true ? '' : adding; f.oninput = () => { adding = f.value || true; found(f.value); }; found(f.value); }
    hearts(el);
  }
  const hearts = el => { const l = new Set(read().l); el.querySelectorAll('[data-fav]').forEach(b => { const on = l.has(b.dataset.fav); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', (on ? 'Take ' : 'Add ') + G(b.dataset.fav).title + (on ? ' out of favourites' : ' to favourites')); }); };
  function found(q) {
    const el = D.querySelector('#miFound'); if (!el) return; q = q.trim().toLowerCase(); const l = new Set(favs());
    const list = (q ? all.filter(g => g.title.toLowerCase().includes(q)) : Object.keys(W ? W.games : {}).sort((a, b) => W.games[b].s - W.games[a].s).map(G)).filter(g => !l.has(g.id)).slice(0, q ? 30 : 8);
    el.innerHTML = list.length ? list.map(g => item(g.id, lineOf(g.id), heart(g.id))).join('') : `<li style="padding:12px;min-height:0">${q ? (all.some(g => g.title.toLowerCase().includes(q)) ? '❤️ Already in your favourites.' : 'No game with that in its name.') : 'Type a name to find a game.'}</li>`; hearts(el);
  }
  function chart() {
    const el = D.querySelector('#miTime'); if (!el) return; const ds = []; for (let n = range - 1; n >= 0; n--) { const d = dayAt(n); ds.push([d, W.days[dayKey(d)] || 0]); }
    const tot = W.sum(0, range), prev = W.sum(range, range * 2), had = W.first && Date.now() - W.first > range * DAY, top = Math.max(...ds.map(d => d[1])) / 60, max = [10, 20, 30, 60, 90, 120, 180, 240, 360, 480, 720, 1440].find(m => m >= top) || 1440, diff = tot - prev;
    const lab = m => m < 60 ? m + ' min' : (m / 60) + ' h', line = `<b>${tm(tot)}</b> in the last ${range} days${had && Math.abs(diff) >= 60 ? `, ${tm(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than the ${range} before` : ''}`;
    el.innerHTML = `<h3>📅 Time played <span class="r">${[7, 30].map(r => `<button type="button" class="mi-b" data-r="${r}" aria-pressed="${r === range}">${r} days</button>`).join('')}</span></h3>
      <div class="mi-c"><p class="mi-say2" id="miDay">${line}</p><div class="mi-p" role="img" aria-label="Minutes played each day for the last ${range} days. The numbers are in the table below.">${[1, .5].map(f => `<span class="ln" style="bottom:${f * 100}%"><span>${lab(max * f)}</span></span>`).join('')}${ds.map((d, i) => `<div class="mi-d" data-i="${i}"><i style="height:${d[1] ? Math.max(2, d[1] / 60 / max * 100) : 0}%"></i></div>`).join('')}</div>
      <div class="mi-xl" aria-hidden="true">${ds.map((d, i) => `<span>${range === 7 ? (i === 6 ? 'Today' : d[0].toLocaleDateString('en-GB', { weekday: 'short' })) : (range - 1 - i) % 7 === 0 ? (i === range - 1 ? 'Today' : d[0].toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : ''}</span>`).join('')}</div>
      <details><summary>Show as a table</summary><table>${ds.slice().reverse().map(d => `<tr><td>${nice(d[0])}</td><td>${tm(d[1])}</td></tr>`).join('')}</table></details></div>`;
    const out = el.querySelector('#miDay'), on = e => { const b = e.target.closest('.mi-d'); el.querySelectorAll('.mi-d.on').forEach(x => x.classList.remove('on')); if (!b) { out.innerHTML = line; return; } b.classList.add('on'); const d = ds[b.dataset.i], g = {}; W.plays.forEach(p => { if (dayKey(p[1]) === dayKey(d[0])) g[p[0]] = (g[p[0]] || 0) + p[2]; }); const t = Object.entries(g).sort((a, c) => c[1] - a[1])[0]; out.innerHTML = `<b>${nice(d[0])}</b>: ${d[1] ? tm(d[1]) + (t ? `, mostly ${G(t[0]).emoji} ${esc(G(t[0]).title)}` : '') : 'no games'}`; };
    const pl = el.querySelector('.mi-p'); pl.addEventListener('pointerover', on); pl.addEventListener('click', on); pl.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') on({ target: document.body }); });
  }
  function draw() {
    const name = window.KGScores && KGScores.getName(), off = ls('kg-notrack') === '1', has = W && W.total > 0; let h = '';
    if (state === 'load') h = '<p class="mi-none">Adding up your games…</p>';
    else if (state === 'fail') h = '<p class="mi-none">Your stats can’t be reached right now. Your favourites still work. <button type="button" class="mi-b" data-a="again">Try again</button></p>';
    else if (!has) h = `<p class="mi-none">${off ? 'Your stats are empty because play counting is switched off on this device. <button type="button" class="mi-b" data-a="track">Switch it on</button>' : 'Play any game for a minute and your stats start filling in here.'}</p>`;
    else {
      const ids = Object.keys(W.games).sort((a, b) => W.games[b].s - W.games[a].s), sc = Object.entries(W.secs).sort((a, b) => b[1] - a[1]), smax = sc[0][1], P = ['mornings', 'afternoons', 'evenings', 'nights'], pt = W.parts.reduce((a, b) => a + b, 0), pi = W.parts.indexOf(Math.max(...W.parts)), left = all.length - ids.length, rec = name && PEOPLE.list.find(p => p.name.toLowerCase() === name.trim().toLowerCase());
      const bk = W.big && W.big[0].split('-').map(Number);
      h = `<div class="mi-t"><div><b>${tm(W.total)}</b><span>played in all</span><i>${tm(W.sum(0, 7))} this week</i></div><div><b>${ids.length} of ${all.length}</b><span>games tried</span><i>${left ? left + ' still to try' : 'Every single one!'}</i></div>
        <div><b>${W.run} ${W.run === 1 ? 'day' : 'days'}</b><span>in a row</span><i>Best: ${W.best} ${W.best === 1 ? 'day' : 'days'}</i></div><div><b>${W.tables}</b><span>${W.tables === 1 ? 'score table' : 'score tables'} you’re on</span><i>${rec ? `🥇 ${rec.m[0]} 🥈 ${rec.m[1]} 🥉 ${rec.m[2]}` : 'Get a high score to join one'}</i></div></div>
        ${off ? '<p class="mi-none">Play counting is switched off on this device, so new games aren’t being added. <button type="button" class="mi-b" data-a="track">Switch it on</button></p>' : ''}
        <section id="miTime"></section>
        <div class="mi-2"><section><h3>🎮 What you play</h3><div class="mi-hb">${sc.map(([n, s]) => `<div><span>${(THEMES[n] || {}).ico || ''} ${esc(n)}</span><span class="tr"><i style="width:${Math.max(1, s / smax * 62)}%"></i><span>${tm(s)}</span></span></div>`).join('')}</div></section>
        <section><h3>💡 About you</h3><ul class="mi-f">${[pt ? `You mostly play in the <b>${P[pi]}</b>` : '', bk ? `Biggest day: <b>${nice(new Date(bk[0], bk[1] - 1, bk[2]))}</b>, ${tm(W.big[1])}` : '', W.longest && W.longest[2] >= 300 ? `Longest go: <b>${tm(W.longest[2])}</b> on ${G(W.longest[0]).emoji} ${esc(G(W.longest[0]).title)}` : '', W.first ? `First game: <b>${nice(new Date(W.first))}</b>, ${G(W.plays[W.plays.length - 1][0]).emoji} ${esc(G(W.plays[W.plays.length - 1][0]).title)}` : ''].filter(Boolean).map(x => `<li>${x}</li>`).join('')}</ul></section></div>
        <section><h3>⭐ Most played${rec ? `<span class="r"><button type="button" class="mi-b" data-who="${esc(rec.name)}">My high scores</button></span>` : ''}</h3><ul class="mi-g">${ids.slice(0, more ? 999 : 6).map(id => item(id, `${tm(W.games[id].s)} · ${W.games[id].n} ${W.games[id].n === 1 ? 'go' : 'goes'} · ${ago(W.games[id].last)}${bestOf(W, id) ? '<br>🏆 ' + esc(bestOf(W, id)) : ''}`, heart(id))).join('')}</ul>${ids.length > 6 ? `<p style="text-align:center;margin:12px 0 0"><button type="button" class="mi-b" data-a="more">${more ? 'Show fewer' : 'Show all ' + ids.length}</button></p>` : ''}</section>
        ${left ? `<section><h3>🎲 Something new</h3><ul class="mi-g" id="miNew"></ul><p style="margin:10px 0 0"><button type="button" class="mi-b" data-a="dice">Show me others</button></p></section>` : ''}`;
    }
    D.innerHTML = `<div class="mi-h"><h2>${name ? esc(name) + '’s arcade' : 'My arcade'}</h2><p>🔒 Just for you. Other players can’t see it.</p><button type="button" class="mi-x" data-a="close" aria-label="Close">✕</button></div><section id="miFavs" style="margin-top:18px"></section><div id="miStats">${h}</div>
      <p class="mi-n">Play on more than one device? <button type="button" data-a="pass">Use My pass</button> on the others and it all adds up here.</p>`;
    drawFavs(); if (has && state === 'ok') { chart(); dice(); } hearts(D);
  }
  // three they haven't played that work on this device; their favourite sections come up more
  function dice() { const el = D.querySelector('#miNew'); if (!el) return; const dv = window.KGDevice ? KGDevice.pick : 'all'; const l = all.filter(g => !W.games[g.id] && !(devNo(g.id) || '').split(' ').includes(dv)).map(g => [Math.random() * (1 + 2 * (W.secs[secOf[g.id]] || 0) / W.total), g]).sort((a, b) => b[0] - a[0]).slice(0, 3); el.innerHTML = l.map(([, g]) => item(g.id, esc(secOf[g.id]), heart(g.id))).join(''); hearts(el); }
  async function load() {
    state = 'load'; if (D) draw();
    try { const r = await fetch('/api/me?plays=1&uid=' + encodeURIComponent(uid()), { cache: 'no-store' }); if (!r.ok) throw 0; const me = await r.json(); W = work(me); state = 'ok'; sync(me); } catch (e) { state = 'fail'; }
    if (D) draw();
  }
  function open() {
    if (back) return; was = document.activeElement; back = document.createElement('div'); back.className = 'mi-back'; D = document.createElement('div'); D.className = 'mi'; D.setAttribute('role', 'dialog'); D.setAttribute('aria-modal', 'true'); D.setAttribute('aria-label', 'My games'); back.appendChild(D); document.body.appendChild(back);
    document.documentElement.style.overflow = 'hidden'; editing = adding = more = false; load(); D.querySelector('.mi-x').focus({ preventScroll: true });
    back.addEventListener('mousedown', e => { if (e.target === back) close(); });
    D.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
      if (a === 'close') close(); else if (a === 'again') load(); else if (a === 'edit') { editing = !editing; drawFavs(); } else if (a === 'add') { adding = !adding; drawFavs(); if (adding) D.querySelector('#miFind').focus(); }
      else if (a === 'more') { more = !more; draw(); } else if (a === 'dice') dice(); else if (a === 'pass') { close(); document.getElementById('hbPass').click(); }
      else if (a === 'track') { try { localStorage.removeItem('kg-notrack'); } catch (x) { } const t = document.getElementById('noTrack'); if (t) t.textContent = 'Don’t count my plays'; draw(); say('Play counting is on'); }
      else if (b.dataset.r) { range = +b.dataset.r; ls('kg-mine-range', range); chart(); }
      else if (b.dataset.mv) { const [id, d] = b.dataset.mv.split('|'), l = favs(), i = l.indexOf(id), j = i + +d; l.splice(i, 1); l.splice(j, 0, id); order(l); drawFavs(); const n = D.querySelector(`[data-mv="${id}|${d}"]`); if (n) (n.disabled ? D.querySelector(`[data-mv="${id}|${-d}"]`) : n).focus(); } });
  }
  function close() { if (!back) return; back.remove(); back = D = null; document.documentElement.style.overflow = ''; if (location.hash === '#mine') history.replaceState(null, '', location.pathname + location.search); if (was && was.isConnected) was.focus({ preventScroll: true }); }
  document.addEventListener('keydown', e => { if (!back || document.querySelector('.lbx-back')) return; if (e.key === 'Escape') return close();
    if (e.key === 'Tab') { const f = [...D.querySelectorAll('a[href],button:not(:disabled),input,summary')].filter(x => x.offsetParent), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } });
  document.addEventListener('click', e => { const f = e.target.closest('[data-fav]'); if (f) { e.preventDefault(); e.stopPropagation(); toggle(f.dataset.fav); return; } if (e.target.closest('#hbMine, #mbMine, [data-mine]')) open(); }, true);
  const hash = () => { if (location.hash === '#mine') open(); }; addEventListener('hashchange', hash);
  addEventListener('storage', e => { if (e.key === 'kg-favs') paint(); }); addEventListener('pageshow', e => { if (e.persisted) paint(); });
  paint(); hash(); if (!back) KGGuide.loadMe().then(sync).catch(() => { });
  window.KGMine = { open, close, work, favs, toggle, get W() { return W; } };
})();
