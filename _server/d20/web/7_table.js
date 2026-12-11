
// =====================================================================================================  TABLE
async function newTable(mode) {
  await refreshMe();
  const camps = (await get('campaigns').catch(() => ({ campaigns: [] }))).campaigns;
  const free = (S.me.chars || []).filter(c => !c.table);
  if (!free.length) { toast('Make a hero first (or free one from another game).', true); return heroes(); }
  const max = mode === 'solo' ? 4 : 1;
  const sel = [free[0].id];
  const m = modal(`<h2>${mode === 'solo' ? 'Play solo' : 'Open a party table'}</h2>
   <div class="sect">Campaign</div><div class="opts" data-camp>${camps.map((c, i) => `<button class="opt ${i ? '' : 'on'}" data-k="${c.id}"><b>${c.open ? '🧭 ' : ''}${esc(c.title)}</b><small>${esc(c.blurb)}</small><small>${c.open ? '<b>Open world</b>: your choices shape the story · up to ' + c.sessions + ' chapters' : c.sessions + ' sessions'} · levels ${c.levels[0]}-${c.levels[1]} · ${esc(c.minutes)}</small></button>`).join('')}</div>
   <div class="sect">${mode === 'solo' ? 'Your heroes (1 to 4: you play them all)' : 'Your hero'}</div><div class="heroes" data-pick>${free.map(c => `<div class="parch hcard ${sel.includes(c.id) ? 'on' : ''}" data-hid="${c.id}" style="${sel.includes(c.id) ? 'box-shadow:0 0 0 3px var(--red)' : ''}"><canvas width="56" height="56" data-face="${c.id}"></canvas><div><div class="nm" style="font-size:22px">${esc(c.name)}</div><div class="sub">${esc(S.srd.classes[c.cls].name)} ${c.level}${c.hardcore ? ' 💀' : ''}</div></div></div>`).join('')}</div>
   <div class="sect">Tone</div><div class="chips" data-tone><button class="chip on" data-v="family">Family-friendly</button><button class="chip" data-v="dark">Darker campaign</button></div>
   <div class="sect">Hardcore</div><label class="row"><input type="checkbox" id="hc"> <span>Permanent death: fallen heroes go to the Graveyard for good. Fresh heroes only.</span></label>
   <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" id="go">${mode === 'solo' ? '⚔ Begin the adventure' : '🎲 Open the table'}</button></div>`);
  drawFaces(m.el, free);
  let camp = camps[0] && camps[0].id, tone = 'family';
  $$('[data-camp] .opt', m.el).forEach(b => b.onclick = () => { camp = b.dataset.k; $$('[data-camp] .opt', m.el).forEach(x => x.classList.toggle('on', x === b)); });
  $$('[data-tone] .chip', m.el).forEach(b => b.onclick = () => { tone = b.dataset.v; $$('[data-tone] .chip', m.el).forEach(x => x.classList.toggle('on', x === b)); });
  $$('[data-hid]', m.el).forEach(b => b.onclick = () => {
    const id = b.dataset.hid;
    if (sel.includes(id)) { if (sel.length > 1) sel.splice(sel.indexOf(id), 1); } else { sel.push(id); if (sel.length > max) sel.shift(); }
    $$('[data-hid]', m.el).forEach(x => x.style.boxShadow = sel.includes(x.dataset.hid) ? '0 0 0 3px var(--red)' : '');
  });
  $('#go', m.el).onclick = async () => {
    const r = await tryApi('table/new', { mode, campaign: camp, chars: sel, tone, hardcore: $('#hc', m.el).checked, name: S.name });
    if (r) { m.close(); openTable(r.table); }
  };
}
async function joinTable() {
  await refreshMe();
  const free = (S.me.chars || []).filter(c => !c.table);
  if (!free.length) { toast('Make a hero first.', true); return heroes(); }
  let pick = free[0].id;
  const m = modal(`<h2>Join a table</h2><p>Ask the host for the 4-letter code.</p><input id="jcode" maxlength="4" style="font-family:var(--cin);font-size:36px;letter-spacing:.3em;width:200px;text-transform:uppercase;padding:6px 12px;border-radius:10px;border:2px solid rgba(80,50,20,.4);background:#fbf1dc">
   <div class="sect">Bring a hero</div><div class="heroes">${free.map((c, i) => `<div class="parch hcard" data-hid="${c.id}" style="${i ? '' : 'box-shadow:0 0 0 3px var(--red)'}"><canvas width="56" height="56" data-face="${c.id}"></canvas><div><div class="nm" style="font-size:22px">${esc(c.name)}</div><div class="sub">${esc(S.srd.classes[c.cls].name)} ${c.level}</div></div></div>`).join('')}</div>
   <div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn" id="jgo">Join</button></div>`);
  drawFaces(m.el, free);
  $$('[data-hid]', m.el).forEach(b => b.onclick = () => { pick = b.dataset.hid; $$('[data-hid]', m.el).forEach(x => x.style.boxShadow = x === b ? '0 0 0 3px var(--red)' : ''); });
  $('#jgo', m.el).onclick = async () => { const r = await tryApi('table/join', { code: $('#jcode', m.el).value.toUpperCase(), cid: pick, name: S.name }); if (r) { m.close(); openTable(r.table); } };
}

let TB = null;   // the open table: {id, since, ver, st, gen}
function openTable(tid) {
  TB = { id: tid, since: 0, ver: -1, st: null, gen: (TB ? TB.gen : 0) + 1, first: true, pendingTap: null, lastArt: '' };
  history.replaceState(null, '', '?table=' + tid);
  show('table');
  $('#table').innerHTML = `<div class="tbar"><div class="grow" style="min-width:0"><div class="t1" id="ttitle">…</div><div class="t2" id="tsub"></div></div>
    <button class="ib" id="tparty" title="Party">👥</button><button class="ib" id="tmap" title="Map">🗺</button><button class="ib" id="tsheet" title="My sheet">📜</button><button class="ib" id="tmenu" title="Menu">☰</button></div>
   <div class="tmain" id="tmain"><div class="side-l" id="party"></div><div class="center" id="center"><div class="art" id="art"><canvas id="artcv"></canvas><div class="cap" id="artcap"></div><div class="portrait" id="npcp" style="opacity:0"><canvas width="192" height="192"></canvas><span></span></div></div><div class="parch story" id="story"></div><div class="bottom" id="bottom"></div></div><div class="side-r" id="sider"><div class="parch mapbox"><canvas id="mapcv" width="560" height="392"></canvas></div><div class="parch info" id="info"></div></div></div>`;
  $('#tparty').onclick = () => $('#party').classList.toggle('show');
  $('#tmap').onclick = () => $('#sider').classList.toggle('show');
  $('#tsheet').onclick = () => { const st = TB.st; if (!st) return; const mine = st.party.filter(c => st.mine.includes(c.id)); if (!mine.length) return; if (SheetDock.docked()) return SheetDock.close(); if (!SheetDock.open(mine[0].id)) tableSheet(mine[0]); };
  $('#tmenu').onclick = tableMenu;
  syncLoop(TB.gen);
}
function tableMenu() {
  const st = TB.st || {};
  const m = modal(`<h2>${esc(st.title || 'Table')}</h2>${st.mode === 'party' ? `<p>Table code: <span class="code" style="font-size:26px">${esc(st.code)}</span></p>` : ''}
   <p>Session ${st.session} of ${st.sessions}: ${esc(st.session_title || '')}<br><i>${esc(st.goal || '')}</i></p>
   <div class="row"><button class="btn ghost" id="mh">🏠 Back to the tavern</button><button class="btn ghost" id="mhelp">❓ How to play</button><button class="btn ghost" id="mfast">${Q.fast ? '🐢 Normal speed' : '⚡ Fast animations'}</button><button class="btn" id="mleave">🚪 Leave this table</button></div>
   <p class="tiny muted">Leaving takes your hero out of the game (if a fight is on, they finish it on autopilot). You can just close the page instead: your game is saved.</p>`);
  $('#mh', m.el).onclick = () => { m.close(); TB = null; history.replaceState(null, '', location.pathname); refreshMe().then(home); };
  $('#mhelp', m.el).onclick = helpBox;
  $('#mfast', m.el).onclick = () => { Q.fast = !Q.fast; m.close(); toast(Q.fast ? 'Fast animations on' : 'Normal speed'); };
  $('#mleave', m.el).onclick = async () => { if (!confirm('Leave this table?')) return; if (await tryApi('table/leave', { table: TB.id })) { m.close(); TB = null; history.replaceState(null, '', location.pathname); await refreshMe(); home(); } };
}
async function syncLoop(gen) {
  let fails = 0;
  while (TB && TB.gen === gen && S.screen === 'table') {
    try {
      const r = await get('sync', { table: TB.id, since: TB.since, ver: TB.ver, wait: TB.first ? 0 : 15000 });
      if (!TB || TB.gen !== gen) return;
      fails = 0;
      handleSync(r);
    } catch (e) {
      fails++;
      if (/not at this table|gone/i.test(e.message)) { toast(e.message, true); TB = null; return home(); }
      $('#tsub') && ($('#tsub').textContent = 'Reconnecting…');
      await sleep(Math.min(8000, 1000 * fails));
    }
  }
}
function handleSync(r) {
  const first = TB.first;
  TB.first = false;
  TB.since = r.seq;
  if (r.state) { TB.ver = r.state.ver; }
  const evs = r.events || [];
  if (first) {
    if (r.state) applyState(r.state);
    const story = $('#story');
    story.innerHTML = '';
    evs.forEach(e => logEvent(e, false));
    story.scrollTop = story.scrollHeight;
    if (r.state && r.state.combat) Combat.enter(r.state, true);
    return;
  }
  // state changes that need no animation go straight in; events animate in order, then the state settles
  const st = r.state;
  for (const e of evs) enqueue(() => playEvent(e));
  if (st) enqueue(async () => applyState(st));
}
function applyState(st) {
  const prev = TB.st;
  TB.st = st;
  $('#ttitle').textContent = st.title;
  $('#tsub').textContent = `Session ${st.session} of ${st.sessions}: ${st.session_title}${st.mode === 'party' ? ' · code ' + st.code : ''}${st.hardcore ? ' · 💀 hardcore' : ''}`;
  renderParty(st);
  const artKey = JSON.stringify(st.art) + st.loc.id;
  if (artKey !== TB.lastArt) { TB.lastArt = artKey; requestAnimationFrame(() => Scene.set($('#artcv'), st.art)); }
  Stage.show(st);
  $('#artcap').textContent = st.scene && st.scene.title ? st.scene.title : st.loc.name;
  const mc = $('#mapcv'); if (mc) paintMap(mc, st.map);
  $('#info').innerHTML = `<h4 style="font-family:var(--cin);color:var(--red);margin:0">Session ${st.session}: ${esc(st.session_title)}</h4>${questCard(st)}${st.mode === 'party' ? `<p>Table code <b class="code" style="font-size:22px">${esc(st.code)}</b></p>` : ''}<div class="tiny">${st.seats.map(s => `${s.spot ? '⭐ ' : ''}${esc(s.name)}${s.me ? ' (you)' : ''}${s.here ? '' : ' <i>(away)</i>'}`).join(' · ')}</div>`;
  if (st.combat) Combat.enter(st, false); else Combat.leave();
  renderBottom(st);
  // level-up nudge
  const mine = st.party.filter(c => st.mine.includes(c.id) && c.level_up);
  if (mine.length && !(prev && prev.party.some(c => c.id === mine[0].id && c.level_up))) { toast('⭐ ' + mine[0].name + ' can level up! Tap their card.'); sfx('level'); }
}
// ---- the quest card (right-hand side) and the end-of-session story
function questCard(st) {
  const qs = st.quests || [];
  if (!qs.length) return `<p style="margin:4px 0"><i>${esc(st.goal)}</i></p>`;
  const step = x => `<li class="${x.done ? 'qd' : x.now ? 'qn' : ''}"><span class="qb">${x.done ? '✔' : x.now ? '▶' : '◻'}</span>${esc(x.text)}${(x.subs && x.subs.length) || x.left ? `<ul class="qsub">${(x.subs || []).map(u => `<li class="qd"><span class="qb">✔</span>${esc(u.text)}</li>`).join('')}${x.left ? `<li class="qh"><span class="qb">·</span>${x.left} more thing${x.left > 1 ? 's' : ''} to find out</li>` : ''}</ul>` : ''}</li>`;
  return `<div class="quests">${qs.map(q => `<div class="quest ${q.kind} ${q.status}" data-q="${q.id}">
    <div class="qt"><span class="qi">${q.kind === 'main' ? (st.open ? '🧭' : '📜') : q.status === 'done' ? '✅' : q.status === 'failed' ? '✖' : q.kind === 'thread' ? (q.status === 'lead' ? '❔' : '🧵') : '🔸'}</span><b>${esc(q.title)}</b>${q.giver ? `<small> · for ${esc(q.giver)}</small>` : ''}${q.kind === 'thread' && q.status === 'lead' ? '<small> · a lead</small>' : ''}</div>
    ${q.hook && (q.status === 'open' || q.status === 'lead') ? `<div class="qhook">${esc(q.hook)}</div>` : ''}
    ${(q.status === 'open' || q.status === 'lead' || q.kind === 'main') && (q.steps.length || q.hidden) ? `<ul class="qsteps">${q.steps.map(step).join('')}${q.hidden ? `<li class="qh"><span class="qb">?</span>${q.hidden} more to discover…</li>` : ''}</ul>` : ''}</div>`).join('')}</div>`;
}
function questPop(e) {
  const th = TB && TB.st && TB.st.open && /^(x-|[a-z])/.test(e.quest || '') && e.quest !== 'main' && !/^q\d/.test(e.quest || ''); const t = (th ? { new: '🧵 New thread', sub: '🧵 The story moves', done: '🏆 Thread tied off', fail: '✖ Thread lost' } : { new: '📜 New quest', step: '✔ Quest step done', sub: '✔ Done', done: '🏆 Quest complete', fail: '✖ Quest failed' })[e.kind] || 'Quest';
  const b = document.createElement('div'); b.className = 'qpop ' + e.kind;
  b.innerHTML = `<small>${t}</small><b>${esc(e.text)}</b>${e.title && e.kind === 'sub' ? `<i>${esc(e.title)}</i>` : ''}`;
  document.body.appendChild(b); setTimeout(() => b.remove(), 3600);
  sfx(e.kind === 'done' || e.kind === 'step' ? 'level' : 'coin');
  setTimeout(() => { const card = $(`#info [data-q="${e.quest}"]`); if (card) { card.classList.remove('qflash'); void card.offsetWidth; card.classList.add('qflash'); } }, 400);
}
function recapHtml(r) {
  if (!r) return '';
  const hero = h => `<div class="rh"><b>${esc(h.name)}</b>${h.dead ? ' 💀' : ''}<span>${[h.xp ? `+${h.xp} XP` : '', h.dmg ? `${h.dmg} damage` : '', h.kills ? `${h.kills} beaten` : '', h.gold > 0 ? `${h.gold} gp` : '', h.rolls ? `${h.passed}/${h.rolls} checks` : '', h.nat20 ? `${h.nat20}× 20` : ''].filter(Boolean).join(' · ') || 'kept watch'}</span>${h.best ? `<em>Best roll: ${h.best.total} on ${esc(h.best.label)}${h.best.d20 === 20 ? ' (natural 20!)' : ''}</em>` : ''}${h.items && h.items.length ? `<em>Found: ${esc(h.items.slice(0, 5).join(', '))}</em>` : ''}</div>`;
  const tile = (n, l) => `<div class="rt2"><b>${n}</b><small>${l}</small></div>`;
  return `<div class="recap">
    <div class="rhead"><small>The story of session ${r.session}</small><h2>${esc(r.title)}</h2></div>
    <p class="rstory">${esc(r.recap || '')}</p>
    ${r.cliffhanger ? `<p class="rcliff">…${esc(r.cliffhanger)}</p>` : ''}
    <div class="rtiles">${tile(r.minutes, 'minutes')}${tile(r.foes.length, 'foes beaten')}${tile(r.npcs.length, 'folk met')}${tile(r.quests.filter(q => q.kind !== 'new').length, 'quest steps')}${tile(r.heroes.reduce((a, h) => a + h.gold, 0), 'gold found')}</div>
    ${r.stars.length ? `<h4>🏅 Awards</h4><div class="rstars">${r.stars.map(s => `<div><b>${esc(s.award)}</b><span>${esc(s.name)}</span><small>${esc(s.why)}</small></div>`).join('')}</div>` : ''}
    <h4>⚔️ The heroes</h4>${r.heroes.map(hero).join('')}
    ${r.quests.length ? `<h4>📜 Quests</h4><ul class="rq">${r.quests.map(q => `<li>${q.kind === 'new' ? '📜 Took on' : '✔'} ${esc(q.text)}</li>`).join('')}</ul>` : ''}
    ${r.places.length || r.npcs.length ? `<h4>🗺️ Places and people</h4><p class="tiny">${esc([...r.places, ...r.npcs].join(' · '))}</p>` : ''}
    ${r.world && r.world.length ? `<h4>⏳ Meanwhile, in the world</h4><ul class="rq">${r.world.map(w => `<li><b>${esc(w.title)}:</b> ${esc(w.text)}</li>`).join('')}</ul>` : ''}
    ${r.foes.length ? `<h4>💀 Foes beaten</h4><p class="tiny">${esc(r.foes.join(', '))}</p>` : ''}
  </div>`;
}
function showRecap(r) { if (r) modal(recapHtml(r)); }

// ---- the story stage: the scene picture becomes a live 3D place where the party acts things out
const Stage = window.Stage = (() => {
  let key = null, mounting = null, lastNpc = null;
  const TERR = { village: 'village', town: 'village', farm: 'village', tavern: 'interior', interior: 'interior', inn: 'interior', house: 'interior', hall: 'interior', forest: 'forest', hollow: 'forest', woods: 'forest',
    ford: 'river', river: 'river', lake: 'river', bridge: 'river', coast: 'river', camp: 'camp', tower: 'ruin', ruin: 'ruin', castle: 'ruin', marsh: 'marsh', swamp: 'marsh', fen: 'marsh',
    chapel: 'chapel', temple: 'chapel', church: 'chapel', crypt: 'cave', cave: 'cave', dungeon: 'cave', mine: 'cave', road: 'road', hills: 'open', mountain: 'open', meadow: 'open' };
  const want = () => { try { return localStorage.getItem('d20-view') !== '2d'; } catch (e) { return true; } };
  const on = () => Battle3D.on && Battle3D.stage;
  const hash = s => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return h; };
  async function show(st) {
    if (!st || st.combat || !want() || st.status === 'lobby' || (Combat.active && Combat.active())) return;
    const art = st.art || {}, terrain = TERR[art.scene] || TERR[(st.loc || {}).kind] || 'open';
    const k = [st.loc && st.loc.id, terrain, art.time, art.weather, st.party.map(c => c.id + (c.dead ? 'x' : '') + JSON.stringify(c.look || {})).join(',')].join('|');
    if (k === key && on()) return;
    if (mounting) return;
    key = k;
    const el = $('#art'); if (!el) return;
    const lid = st.loc && st.loc.id, ex = !!st.here;
    mounting = Battle3D.mountStage(el, { terrain, time: art.time, weather: art.weather, seed: hash(lid), heroes: st.party, st, explore: ex, start: pos[lid] }).catch(e => { console.error(e); return false; });
    const ok = await mounting; mounting = null;
    if (ok) { el.classList.add('s3'); el.classList.toggle('ex3', ex); lastNpc = null; if (ex) { await layout(st); Battle3D.focusLead(); } if (lastEv && lastEv.loc === (st.loc && st.loc.id)) { const k_ = lastEv.e.npc || lastEv.e.name; Battle3D.npc(k_, lastEv.e.portrait || {}, null, lastEv.e.name).then(() => { lastNpc = 'n:' + k_; }); } if (!$('.s3tog', el)) { const b = document.createElement('button'); b.className = 's3tog'; b.textContent = '2D'; b.title = 'Switch between the 3D stage and the painted picture'; b.onclick = () => { try { localStorage.setItem('d20-view', '2d'); } catch (e) { } hide(); }; el.appendChild(b); } }
    else key = null;
  }
  function hide() {
    if (on()) Battle3D.unmount();
    key = null; lastNpc = null;
    const el = $('#art'); if (el) { el.classList.remove('s3'); const b = $('.s3tog', el); if (b) b.remove(); }
    if (TB && TB.st) { TB.lastArt = ''; Scene.set($('#artcv'), TB.st.art); }
  }
  const hid = cid => 'p-' + cid;
  const ACT = [[/attack|hit |strike|swing|fight|punch|stab|shoot/, 'melee'], [/cast|spell|magic|pray|chant|bless/, 'cast'], [/sneak|hide|creep|tiptoe/, 'crouch'], [/jump|climb|leap|vault/, 'jump'],
    [/look|search|examine|inspect|investigate|scan|watch|listen/, 'look'], [/pick|take|grab|open|lift|loot|collect/, 'pickup'], [/rest|sit|sleep|camp|kneel|heal|bandage/, 'kneel'], [/cheer|dance|celebrat|sing/, 'cheer'],
    [/talk|ask|say|tell|greet|persuade|chat|speak|thank|introduce|offer|explain|shout|call/, 'talk']];
  async function heroDoes(cid, text) {
    if (!on() || !Battle3D.hasUnit(hid(cid))) return;
    const t = String(text || '').toLowerCase();
    const anim = (ACT.find(([re]) => re.test(t)) || [0, 'nod'])[1];
    if (anim === 'talk' && lastNpc && Battle3D.hasUnit(lastNpc)) await Battle3D.stepToward(hid(cid), lastNpc);
    Battle3D.act(hid(cid), anim);
  }
  const ROLL = { stealth: 'crouch', athletics: 'jump', acrobatics: 'dodge', perception: 'look', investigation: 'look', survival: 'look', insight: 'look', persuasion: 'talk', deception: 'talk', intimidation: 'melee', performance: 'cheer',
    arcana: 'cast', religion: 'cast', nature: 'look', history: 'look', medicine: 'kneel', 'animal handling': 'kneel', 'sleight of hand': 'pickup' };
  function rollAnim(e) { if (!on()) return; const k = String(e.label || '').toLowerCase(); const a = ROLL[k] || (/save/.test(k) ? 'block' : /strength/.test(k) ? 'melee' : 'nod'); Battle3D.act(hid(e.cid), a); }
  function rollResult(e) { if (!on()) return; setTimeout(() => Battle3D.act(hid(e.cid), e.success ? 'nod' : 'hit'), 200); }
  let lastEv = null;
  async function npc(e) { lastEv = { e, loc: TB && TB.st && TB.st.loc && TB.st.loc.id }; if (!on()) return false; const k_ = e.npc || e.name; await Battle3D.npc(k_, e.portrait || {}, null, e.name); lastNpc = 'n:' + k_; Battle3D.say(lastNpc, e.line); return true; }

  // ---- walking about: tap the ground to walk, tap a glowing spot to do something there
  const pos = {}; let spotInfo = {}, walking = false, menuEl = null, hinted = false;
  const BLOCK = new Set(['block', 'house', 'hx', 'water']);
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  function rngOf(n) { let a = n >>> 0 || 1; return () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296; }
  function free(g, x, y, taken) { return x >= 0 && y >= 0 && x < g.w && y < g.h && !BLOCK.has(g.tiles[x + ',' + y]) && !taken.has(x + ',' + y); }
  function path(g, from, to, taken) {
    const key = (x, y) => x + ',' + y, prev = { [key(...from)]: null }, q = [from];
    while (q.length) { const [x, y] = q.shift(); if (x === to[0] && y === to[1]) { const out = []; let k = key(x, y); while (k) { out.unshift(k.split(',').map(Number)); k = prev[k]; } return out; }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const nx = x + dx, ny = y + dy, k = key(nx, ny); if (k in prev || !free(g, nx, ny, taken)) continue; if (dx && dy && (!free(g, x + dx, y, taken) || !free(g, x, y + dy, taken))) continue; prev[k] = key(x, y); q.push([nx, ny]); } }
    return null;
  }
  function leadId() { const st = TB && TB.st; if (!st) return null; const sel = $('#saywho'); const cid = (sel && sel.value) || (st.party.find(c => st.mine.includes(c.id) && !c.dead) || st.party.find(c => !c.dead) || {}).id; return cid ? 'p-' + cid : null; }
  function blockedSet(g, lead) { const t = new Set(); g.units.forEach(u => { if (!u.pc) t.add(u.x + ',' + u.y); }); Object.values(spotInfo).forEach(sp => { if (sp.solid) t.add(sp.x + ',' + sp.y); }); return t; }
  async function goTo(cell, near) {
    const g = Battle3D.grid; if (!g || walking) return false;
    const lid = leadId(); Battle3D.setLead(lid); const me = g.units.find(u => u.id === lid); if (!me) return false;
    const taken = blockedSet(g, lid);
    let targets = [cell];
    if (near || !free(g, cell[0], cell[1], taken)) { targets = []; for (let r = 1; r <= 2 && !targets.length; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(g, cell[0] + dx, cell[1] + dy, taken)) targets.push([cell[0] + dx, cell[1] + dy]); targets.sort((a, b) => Math.hypot(a[0] - me.x, a[1] - me.y) - Math.hypot(b[0] - me.x, b[1] - me.y)); }
    for (const tg of targets) { if (tg[0] === me.x && tg[1] === me.y) return true; const p_ = path(g, [me.x, me.y], tg, taken); if (p_) { walking = true; sfx('page'); try { await Battle3D.walkParty(p_); } finally { walking = false; } pos[TB.st.loc.id] = tg; reveal(); return true; } }
    return false;
  }
  function reveal() {
    const g = Battle3D.grid; if (!g) return; const me = g.units.find(u => u.id === leadId()); if (!me) return;
    for (const id in spotInfo) { const sp = spotInfo[id]; if (sp.hidden && Math.hypot(sp.x - me.x, sp.y - me.y) < 3.3) { sp.hidden = false; Battle3D.spotOn(id, true); sfx('coin'); toast('✨ You found something: ' + sp.label); } }
  }
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  async function pick(id) {
    const sp = spotInfo[id]; if (!sp || walking) return;
    closeMenu();
    if (!(await goTo([sp.x, sp.y], true))) { toast("You can't get there from here.", true); return; }
    Battle3D.lookAtCell(leadId(), sp.x, sp.y);
    const st = TB.st, can = st.spot_me && !st.busy && !st.combat;
    const art = $('#art'); menuEl = document.createElement('div'); menuEl.className = 'spm';
    menuEl.innerHTML = `<b>${esc(sp.title || sp.label)}</b>${sp.acts.map((a, i) => `<button class="btn small" data-sa="${i}" ${can ? '' : 'disabled'}>${a[0]}</button>`).join('')}${can ? '' : `<small>${st.busy ? 'The DM is busy…' : 'Wait for your turn'}</small>`}<button class="btn ghost small" data-sa="x">Not now</button>`;
    art.appendChild(menuEl);
    menuEl.onclick = async e => { const b = e.target.closest('[data-sa]'); if (!b) return; closeMenu(); if (b.dataset.sa === 'x') return; const a = sp.acts[+b.dataset.sa]; await tryApi('table/act', { table: TB.id, text: a[1], cid: leadId().slice(2) }); };
  }
  async function layout(st) {
    spotInfo = {}; closeMenu();
    const g = Battle3D.grid, h = st.here; if (!g || !h) return;
    const r = rngOf(hash(h.loc) + 99), taken = new Set(g.units.map(u => u.x + ',' + u.y)), list = [];
    const dark = ['cave', 'ruin', 'chapel', 'marsh'].includes(TERR[(st.art || {}).scene] || TERR[h.kind]);
    const used = [];
    const place = (rows, cols) => { let best = null, bd = -1; for (let n = 0; n < 80; n++) { const x = cols[0] + Math.floor(r() * (cols[1] - cols[0])), y = rows[0] + Math.floor(r() * (rows[1] - rows[0])); if (!free(g, x, y, taken) || [[0, 1], [1, 0], [-1, 0], [0, -1]].every(([dx, dy]) => !free(g, x + dx, y + dy, taken))) continue; const d = used.length ? Math.min(...used.map(([a, b]) => Math.hypot(a - x, b - y))) : 9; if (d > bd) { bd = d; best = [x, y]; } if (d >= 4) break; } if (best) { used.push(best); taken.add(best.join(',')); } return best; };
    const place0 = (rows, cols) => { for (let n = 0; n < 60; n++) { const x = cols[0] + Math.floor(r() * (cols[1] - cols[0])), y = rows[0] + Math.floor(r() * (rows[1] - rows[0])); if (free(g, x, y, taken) && ![[0, 1], [1, 0], [-1, 0], [0, -1]].every(([dx, dy]) => !free(g, x + dx, y + dy, taken))) { taken.add(x + ',' + y); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) taken.add((x + dx) + ',' + (y + dy)); return [x, y]; } } return null; };
    // people
    for (const p of h.npcs) {
      const at = place([1, 6], [1, g.w - 1]); if (!at) continue;
      const nm = p.met ? p.name : 'Stranger';
      await Battle3D.npc(p.id, p.portrait || {}, at, nm);
      const id = 'np-' + p.id; spotInfo[id] = { x: at[0], y: at[1], label: '', title: p.met ? p.name : (p.look ? cap(p.look) : 'A stranger'), solid: true,
        acts: [['💬 Talk', p.met ? `I go over and talk to ${p.name}.` : `I go over and say hello to the ${p.look ? p.look.toLowerCase() : 'stranger'}.`], ['❓ Ask about the quest', `I ask ${p.met ? p.name : 'them'} what they know about ${st.goal ? st.goal.replace(/\.$/, '').toLowerCase() : 'all this'}.`], ['👀 Size them up', `I watch ${p.met ? p.name : 'them'} closely: are they hiding something?`]] };
      list.push({ id, x: at[0], y: at[1], icon: '💬', label: '', beam: false, hy: 2.15, col: '#8fd3ff', kind: 'npc' });
    }
    // things to look at
    h.sights.forEach((t, i) => {
      const at = place([1, 7], [1, g.w - 1]); if (!at) return;
      const id = 'si-' + i, label = cap(t.replace(/^(the|a|an) /i, ''));
      spotInfo[id] = { x: at[0], y: at[1], label, title: cap(t), hidden: dark, solid: false,
        acts: [['🔍 Take a closer look', `I take a closer look at ${t}.`], ['✋ Search around it', `I search carefully around ${t}.`]] };
      list.push({ id, x: at[0], y: at[1], icon: dark ? '❔' : '✨', label: label.length > 22 ? label.slice(0, 21) + '…' : label, kind: 'sight', on: !dark, chest: dark && r() < .4 });
    });
    // ways out, on the edges
    const edges = [[g.w - 1, 5], [0, 5], [g.w - 2, 1], [1, 1], [g.w >> 1, 0]];
    h.exits.forEach((x_, i) => {
      const e = edges[i % edges.length]; let at = null;
      for (let d = 0; d < 4 && !at; d++) for (const [dx, dy] of [[0, d], [0, -d], [-d, 0], [d, 0]]) { const xx = e[0] + dx, yy = e[1] + dy; if (free(g, xx, yy, taken)) { at = [xx, yy]; break; } }
      if (!at) return; taken.add(at.join(','));
      const id = 'ex-' + x_.id; spotInfo[id] = { x: at[0], y: at[1], label: x_.name, title: 'The way to ' + x_.name, solid: true,
        acts: [['🚶 Set off', `We set off for ${x_.name}.`], ['👂 Ask about the road', `Before going, I ask around about the road to ${x_.name}.`]] };
      list.push({ id, x: at[0], y: at[1], icon: '🧭', label: x_.name, post: true, beam: false, col: '#a8ff9a', kind: 'exit' });
    });
    Battle3D.setSpots(list, pick);
    Battle3D.onTap = (cell, ev) => { if (!cell || !on()) return; closeMenu(); const hit = Object.entries(spotInfo).find(([k, sp]) => sp.x === cell[0] && sp.y === cell[1] && !sp.hidden); if (hit) return pick(hit[0]); goTo(cell); };
    if (!hinted) { hinted = true; const hn = document.createElement('div'); hn.className = 'xhint'; hn.textContent = dark ? '👆 Tap to walk · your torch shows what\'s near' : '👆 Tap the ground to walk · tap a glowing spot or a person'; $('#art').appendChild(hn); setTimeout(() => hn.remove(), 7000); }
    reveal();
  }
  return { show, hide, on, closeMenu, heroDoes, rollAnim, rollResult, npc, react: (cid, what) => on() && Battle3D.react(hid(cid), what), walkOff: () => on() ? Battle3D.walkOff() : Promise.resolve() };
})();

// ---- the docked sheet: your hero's sheet stays open on the left while you play (wide screens)
const SheetDock = window.SheetDock = (() => {
  let cid = null;
  const docked = () => !!cid && document.body.classList.contains('docked');
  const canDock = () => innerWidth >= 900;
  function open(id) { if (!canDock()) return false; cid = id; document.body.classList.add('docked'); try { localStorage.setItem('d20-dock', id); } catch (e) { } if (TB && TB.st) renderParty(TB.st); return true; }
  function close() { cid = null; document.body.classList.remove('docked'); try { localStorage.removeItem('d20-dock'); } catch (e) { } if (TB && TB.st) renderParty(TB.st); }
  function html(st) {
    const c = st.party.find(x => x.id === cid); if (!c) return '';
    const others = st.party.filter(x => x.id !== c.id);
    return `<div class="dockbar">${others.map(x => `<button class="dkf" data-dk="${x.id}" title="${esc(x.name)}"><canvas width="36" height="36" data-face="${x.id}"></canvas></button>`).join('')}<span class="grow"></span><button class="btn ghost small" id="dkx" title="Close the sheet">✕</button></div><div class="parch dock" id="dock">${sheetHTML(c, { table: true, combat: !!st.combat, dock: true, mine: st.mine.includes(c.id) })}</div>`;
  }
  function bind(st, el) {
    const c = st.party.find(x => x.id === cid); if (!c) return;
    const box = $('#dock', el);
    const mine = st.mine.includes(c.id);
    const o = { table: true, combat: !!st.combat };
    if (mine) { o.onUse = async (ch, item) => { if (st.combat) return toast('In a fight, use potions from the battle bar.', true); const r = await tryApi('table/use', { table: TB.id, cid: ch.id, item }); if (r) sfx('heal'); }; o.onCast = (ch, sid) => castOutside(ch, sid); }
    bindSheet(box, c, o, null);
    drawFaces(el, st.party);
    $$('[data-dk]', el).forEach(b => b.onclick = () => open(b.dataset.dk));
    $('#dkx', el).onclick = close;
  }
  // a chip that flies from one element to another (or from a point)
  function fly(from, to, content, o = {}) {
    if (!from || !to) return;
    const a = from.getBoundingClientRect ? from.getBoundingClientRect() : from, b = to.getBoundingClientRect();
    if (!a.width && !a.x) return;
    const d = document.createElement('div'); d.className = 'flychip ' + (o.cls || ''); d.innerHTML = content; document.body.appendChild(d);
    const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + b.width / 2, y1 = b.top + b.height / 2, lift = o.lift ?? 80;
    const anim = d.animate([{ transform: `translate(${x0}px,${y0}px) translate(-50%,-50%) scale(.6)`, opacity: 0 },
      { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - lift}px) translate(-50%,-50%) scale(1.15)`, opacity: 1, offset: .45 },
      { transform: `translate(${x1}px,${y1}px) translate(-50%,-50%) scale(.8)`, opacity: .95 }], { duration: o.dur || 900, delay: o.delay || 0, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' });
    anim.onfinish = () => { d.remove(); to.classList.remove('bump'); void to.offsetWidth; to.classList.add('bump'); };
  }
  const target = (id, sel) => { const el = docked() && id === cid ? $(sel, $('#dock')) : null; if (el) show(el); return el; };
  function show(el) { const box = $('#dock'); if (!box) return; const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(); if (r.top < b.top + 10 || r.bottom > b.bottom - 10) box.scrollTop += (r.top - b.top) - b.height / 3; }
  const card = id => $(`#party [data-pc="${id}"]`) || $('#party');
  const storyEnd = () => { const s = $('#story'); const last = s && s.lastElementChild; return last || s || document.body; };
  return {
    open, close, html, bind, docked, get cid() { return cid; }, canDock,
    // gold coming in (or going out)
    gold(id, amount) {
      const to = target(id, '[data-gold]') || card(id), from = storyEnd();
      const n = Math.min(8, 1 + Math.floor(Math.abs(amount) / 4));
      for (let i = 0; i < n; i++) amount > 0 ? fly(from, to, '🪙', { delay: 250 + i * 90, cls: 'coin' }) : fly(to, from, '🪙', { delay: 250 + i * 90, cls: 'coin' });
      if (n) setTimeout(() => sfx('coin'), 500);
    },
    item(id, name, lost) { const to = target(id, '[data-pack]') || card(id), from = storyEnd(); lost ? fly(to, from, '✧ ' + esc(name), { cls: 'item' }) : fly(from, to, '✦ ' + esc(name), { cls: 'item', dur: 1100 }); },
    // a bonus chip from the sheet row into the dice tray
    fly(id, kind, text, label) {
      if (!docked() || id !== cid) return;
      const D = $('#dock');
      let from = null;
      if (kind === 'atk') from = $$('[data-atk]', D).find(x => x.dataset.atk === label) || $('.atk', D);
      else from = $(`[data-roll="${kind}"]`, D);
      if (!from) return;
      show(from);
      from.classList.remove('glowrow'); void from.offsetWidth; from.classList.add('glowrow');
      setTimeout(() => fly(from, $('#tray .lab') || $('#tray'), esc(text), { cls: 'bonus', dur: 800, lift: 40 }), 380);
    },
  };
})();
function renderParty(st) {
  if (SheetDock.cid && !SheetDock.canDock()) SheetDock.close();
  if (!SheetDock.cid) { let saved = null; try { saved = localStorage.getItem('d20-dock'); } catch (e) { } if (saved && st.party.some(c => c.id === saved) && SheetDock.canDock() && !TB.dockTried) { TB.dockTried = true; SheetDock.open(saved); return; } }
  if (SheetDock.docked() && st.party.some(c => c.id === SheetDock.cid)) { const el = $('#party'); const sc = $('#dock', el) ? $('#dock', el).scrollTop : 0; el.innerHTML = SheetDock.html(st); SheetDock.bind(st, el); pencil(el); if ($('#dock', el)) $('#dock', el).scrollTop = sc; return; }
  const el = $('#party');
  el.innerHTML = st.party.map(c => {
    const seat = st.seats.find(s => s.chars.includes(c.id)) || {};
    const pct = Math.max(0, 100 * c.hp / c.d.hp_max);
    return `<div class="parch pcard ${st.mine.includes(c.id) ? 'me' : ''} ${c.hp <= 0 ? 'down' : ''}" data-pc="${c.id}"><canvas width="52" height="52" data-face="${c.id}"></canvas><div class="nm">${seat.spot ? '⭐ ' : ''}${esc(c.name)}</div><div class="sub">${esc(S.srd.classes[c.cls].name)} ${c.level} · ${esc(seat.name || '')}${seat.here === false ? ' <span class="away">(away)</span>' : ''}</div><div class="hpbar"><i style="width:${pct}%"></i></div><div class="meta"><span>HP ${c.hp}/${c.d.hp_max}${c.temp_hp ? ' +' + c.temp_hp : ''}</span><span>AC ${c.d.ac}</span>${(c.conditions || []).map(x => `<span class="stamp" style="font-size:10px">${esc(x.id)}</span>`).join('')}${c.level_up && st.mine.includes(c.id) ? '<span class="lvup" style="padding:0 6px;font-size:11px">Level up!</span>' : ''}${c.dead ? '<span class="stamp">fallen</span>' : ''}</div></div>`;
  }).join('');
  drawFaces(el, st.party);
  $$('[data-pc]', el).forEach(b => b.onclick = () => { if (!SheetDock.open(b.dataset.pc)) tableSheet(st.party.find(c => c.id === b.dataset.pc)); });
}
function tableSheet(c) {
  const st = TB.st;
  const mine = st.mine.includes(c.id);
  const o = { table: true, combat: !!st.combat };
  if (mine) {
    o.onUse = async (ch, item) => { if (st.combat) return toast('In a fight, use potions from the battle bar.', true); const r = await tryApi('table/use', { table: TB.id, cid: ch.id, item }); if (r) { m.close(); sfx('heal'); } };
    o.onCast = (ch, sid) => castOutside(ch, sid);
    o.after = () => { };
  }
  const m = openSheet(c, o);
  if (!mine) $$('#lvbtn', m.el).forEach(b => b.remove());
  if (mine && !st.combat && c.spells && c.can_prepare) { const b = document.createElement('button'); b.className = 'btn ghost small'; b.textContent = 'Change prepared spells'; b.onclick = () => prepareBox(c, { after: () => { } }); m.el.querySelector('.sheet').appendChild(b); }
}
async function castOutside(c, sid) {
  const st = TB.st;
  const x = S.srd.spells[sid];
  let targets = [];
  if (['heal', 'buff', 'cleanse', 'stabilize'].includes(x.fx)) {
    const others = st.party;
    const pick = await new Promise(res => { const m = modal(`<h3>${esc(x.name)}: on whom?</h3><div class="chips">${others.map(o => `<button class="chip" data-t="${o.id}">${esc(o.name)} (${o.hp}/${o.d.hp_max})</button>`).join('')}</div>`, () => res(null)); $$('[data-t]', m.el).forEach(b => b.onclick = () => { res(b.dataset.t); m.close(); }); });
    if (!pick) return;
    targets = [pick];
  }
  const r = await tryApi('table/cast', { table: TB.id, cid: c.id, spell: sid, targets });
  if (r) sfx('spell');
}
// the dice a hero rolls with (their own design, or the table's red ones)
function diceFor(cid) { const c = TB && TB.st && TB.st.party.find(x => x.id === cid); return heroDiceOf(c) || 'd20'; }
// ---- skills: icons, a hero's bonus, the roll card and the skill chips on choices
const SK_ICON = { athletics: '🧗', acrobatics: '🤸', 'sleight-of-hand': '🪙', stealth: '👣', arcana: '✨', history: '📜', investigation: '🔍',
  nature: '🌿', religion: '🕯️', 'animal-handling': '🐾', insight: '💭', medicine: '🩹', perception: '👁️', survival: '🧭', deception: '🎭',
  intimidation: '😠', performance: '🎵', persuasion: '🤝', str: '💪', dex: '🏃', con: '❤️', int: '🧠', wis: '🦉', cha: '🗣️' };
// bonus of hero c for a skill or ability id: { name, abil, v, rank }
function skillOf(c, k) {
  const D = S.srd;
  if (D.skills[k]) return { name: D.skill_name[k], abil: D.skills[k], v: c.d.skills[k], rank: c.skills[k] || 0 };
  return { name: D.abil_name[k], abil: k, v: c.d.mod[k], rank: 0 };
}
function advPill(adv, why) {
  if (!adv) return '';
  const w = (why || []).filter(x => x !== 'advantage' && x !== 'disadvantage');
  return `<span class="advp ${adv > 0 ? 'up' : 'down'}">${adv > 0 ? '▲ Advantage' : '▼ Disadvantage'}${w.length ? ' · ' + esc(w.join(', ')) : ''}</span>`;
}
function rollCard(r) {
  const p = r.pv;
  if (!p) return `<div class="parch pend"><div><b>${esc(r.who)}</b>: roll <b>${esc(r.label)}</b>${r.adv > 0 ? ' with advantage' : r.adv < 0 ? ' with disadvantage' : ''}<div class="tiny">${esc(r.reason)}</div></div><button class="btn gold" data-roll="${r.id}">🎲 Roll!</button></div>`;
  const kind = p.kind === 'skill' ? p.abil_name + ' check' : p.kind === 'save' ? 'Saving throw' : 'Ability check';
  const parts = p.parts.map((x, i) => `<span class="pc ${/Expertise/.test(x.n) ? 'exp' : /Proficient|Thaumaturge/.test(x.n) ? 'pro' : x.v < 0 ? 'neg' : ''}">${i ? '<i>+</i>' : ''}${esc(x.n)} ${sgn(x.v)}</span>`).join('');
  return `<div class="parch pend2 a-${p.abil}">
    <div class="skb"><span class="ic">${SK_ICON[p.key] || SK_ICON[p.abil] || '🎲'}</span><span class="ab">${p.abil.toUpperCase()}</span></div>
    <div class="pd"><div class="pt"><b>${esc(p.label)}</b><span class="tot">${sgn(p.mod)}</span></div>
      <div class="pk">${esc(r.who)} · ${esc(kind)}${p.rank === 2 ? ' · <span class="rk e">★ expert</span>' : p.rank ? ' · <span class="rk">● proficient</span>' : ''}</div>
      <div class="why">${esc(r.reason)}</div>
      <div class="brk">${parts}${p.extra.map(x => `<span class="pc dice">${esc(x)}</span>`).join('')}${advPill(p.adv, p.why)}</div></div>
    <button class="btn gold" data-roll="${r.id}">🎲 Roll!</button></div>`;
}
// text for the dice tray while it waits for the tap
function rollTray(r) {
  const p = r.pv;
  if (!p) return `${esc(r.who)}: ${esc(r.label)}${r.adv > 0 ? ' (advantage)' : r.adv < 0 ? ' (disadvantage)' : ''}`;
  return `<span class="tl">${SK_ICON[p.key] || SK_ICON[p.abil] || ''} ${esc(r.who)}: ${esc(p.label)} <span class="tb">${sgn(p.mod)}</span></span>
    <span class="tsub">${p.parts.map(x => esc(x.n) + ' ' + sgn(x.v)).join(' · ')}${p.extra.length ? ' · ' + p.extra.map(esc).join(' · ') : ''}${p.adv ? ` · <span class="${p.adv > 0 ? 'ok' : 'no'}">${p.adv > 0 ? '▲ advantage' : '▼ disadvantage'}</span>` : ''}</span>`;
}
// skill chips on the choice buttons, for the hero who would act
function choiceChips(st) {
  const sel = $('#saywho'), mine = st.party.filter(c => st.mine.includes(c.id) && !c.dead);
  const c = (sel && mine.find(x => x.id === sel.value)) || mine[0];
  $$('[data-ck]').forEach(el => {
    const k = el.dataset.ck, D = S.srd;
    const abil = D.skills[k] || k, name = D.skills[k] ? D.skill_name[k] : D.abil_name[k];
    if (!c) { el.innerHTML = `${SK_ICON[k] || ''} ${esc(name)}`; return; }
    const s = skillOf(c, k);
    el.className = `ck a-${abil} r${s.rank}${s.v < 0 ? ' neg' : ''}`;
    el.title = `${c.name}: ${name} (${D.abil_name[abil]}) ${sgn(s.v)}${s.rank === 2 ? ', expert' : s.rank ? ', proficient' : ''}`;
    el.innerHTML = `${SK_ICON[k] || ''} ${esc(name)} <b>${sgn(s.v)}</b>${s.rank === 2 ? '<em>★</em>' : s.rank ? '<em>●</em>' : ''}`;
  });
}
function renderBottom(st) {
  const b = $('#bottom');
  const status = st.paused ? '' : st.busy ? `<div class="status thinking">${st.dm_kind === 'combat' ? 'The DM is deciding what happens' : 'The DM is thinking'}</div>` : '';
  if (st.paused) {
    b.innerHTML = `<div class="parch paused"><b>⏸ Paused</b><p>${esc(st.paused.msg)}</p><button class="btn" id="resume">Try again</button></div>`;
    $('#resume').onclick = () => tryApi('table/resume', { table: TB.id });
    return;
  }
  if (st.status === 'lobby') {
    b.innerHTML = `<div class="parch card lobby"><h3>Gathering the party</h3><p>Friends join from <b>d20 Tales → Join a table</b> with this code:</p><div class="code">${esc(st.code)}</div>
      ${st.seats.map(s => `<div class="seat"><b>${esc(s.name)}</b>${s.me ? ' (you)' : ''} with ${s.chars.map(id => esc((st.party.find(c => c.id === id) || {}).name || '')).join(', ')}${s.here ? '' : ' <i>(away)</i>'}</div>`).join('')}
      <p class="tiny">Up to 4 players. You can start with whoever's here; late arrivals can join between scenes.</p>${st.owner ? `<div class="chips" data-tone2><button class="chip ${st.tone === 'family' ? 'on' : ''}" data-v="family">Family-friendly</button><button class="chip ${st.tone === 'dark' ? 'on' : ''}" data-v="dark">Darker</button></div>` : ''}
      <button class="btn" id="begin" style="margin-top:10px">⚔ Begin the adventure</button></div>`;
    $('#begin').onclick = () => tryApi('table/start', { table: TB.id });
    $$('[data-tone2] .chip').forEach(x => x.onclick = () => tryApi('table/tone', { table: TB.id, tone: x.dataset.v }));
    return;
  }
  if (st.status === 'between') {
    const ups = st.party.filter(c => st.mine.includes(c.id) && c.level_up);
    b.innerHTML = `<div class="parch card"><h3>Session ${st.session - 1} complete</h3>${st.memory ? `<p><i>${esc(st.memory)}</i></p>` : ''}${ups.length ? `<p>⭐ Level up first: ${ups.map(c => `<button class="btn gold small" data-lv="${c.id}">${esc(c.name)}</button>`).join(' ')}</p>` : ''}${st.last_recap ? `<p><button class="btn ghost" id="readrec">📖 The story of session ${st.session - 1}</button></p>` : ''}<p>Next: <b>Session ${st.session}: ${esc(st.session_title)}</b>. Take a break, or carry straight on.</p><button class="btn" id="nexts">▶ Begin session ${st.session}</button></div>`;
    if ($('#readrec')) $('#readrec').onclick = () => showRecap(st.last_recap);
    $('#nexts').onclick = () => tryApi('table/start', { table: TB.id });
    $$('[data-lv]', b).forEach(x => x.onclick = () => { const c = st.party.find(p => p.id === x.dataset.lv); levelUp(c, { after: () => { } }); });
    return;
  }
  if (st.status === 'finished') {
    b.innerHTML = `<div class="parch card" style="text-align:center"><h3>${esc((st.ending || {}).title || 'The End')}</h3><p>${esc((st.ending || {}).text || '')}</p><div class="row" style="justify-content:center"><button class="btn" id="fin">🏆 Hall of Heroes</button><button class="btn ghost" id="fin2">🏠 Back to the tavern</button></div></div>`;
    $('#fin').onclick = () => { TB = null; hallPage(); };
    $('#fin2').onclick = () => { TB = null; history.replaceState(null, '', location.pathname); refreshMe().then(home); };
    return;
  }
  if (st.combat) { b.innerHTML = status; return; }
  const myRolls = st.pending.rolls.filter(r => r.mine), theirs = st.pending.rolls.filter(r => !r.mine);
  let html = status;
  if (myRolls.length) html += myRolls.map(rollCard).join('');
  if (theirs.length) html += `<div class="status">Waiting for ${theirs.map(r => esc(r.who) + ' (' + esc(r.label) + ')').join(', ')} to roll…</div>`;
  const ch = st.pending.choices;
  if (ch && !st.busy && !st.pending.rolls.length) html += `${ch.prompt ? `<div class="status">${esc(ch.prompt)}</div>` : ''}<div class="choices">${ch.list.map((c, i) => { const sk = (ch.skills || [])[i] || []; return `<button class="btn ghost${sk.length ? ' chb' : ''}" data-ch="${i}" ${st.spot_me ? '' : 'disabled'}><span class="ct">${esc(c)}</span>${sk.length ? `<span class="cks">${sk.map(k => `<span class="ck" data-ck="${esc(k)}"></span>`).join('')}</span>` : ''}</button>`; }).join('')}</div>`;
  const mine = st.party.filter(c => st.mine.includes(c.id) && !c.dead);
  const spotName = (st.seats.find(s => s.spot) || {}).name;
  const G = st.gather;
  if (G && !st.busy && !st.pending.rolls.length) {
    const myA = G.answers.find(a => a.me);
    html += `<div class="parch gath"><div class="gh">🎭 Party round <span class="tiny">everyone answers, then the DM goes on</span>${G.auto_in != null ? `<span class="gt" data-auto="${Date.now() + G.auto_in}"></span>` : ''}</div>
      ${G.answers.map(a => `<div class="ga ${a.me ? 'me' : ''}"><span class="gk">${a.kind === 'pass' || a.kind === 'agree' ? '🤝' : '✓'}</span><b>${esc(a.who)}</b><span class="tiny">(${esc(a.player)})</span> <span class="gtx">${esc(a.text)}</span>${!a.me && (a.kind === 'say' || a.kind === 'choice') ? `<button class="btn ghost small" data-agree="${esc(a.uid)}">👍 Me too</button>` : ''}${a.me ? '<span class="tiny muted">tap another choice or type to change</span>' : ''}</div>`).join('')}
      ${G.waiting.length ? `<div class="gw">⏳ Waiting for ${G.waiting.map(esc).join(', ')}</div>` : ''}
      <div class="row" style="gap:6px;margin-top:6px">${!myA ? '<button class="btn ghost small" id="gpass">🤝 Go along with the others</button>' : ''}${G.answers.length ? `<button class="btn small" id="ggo" data-go="${Date.now() + (G.go_in || 0)}" data-mine="${myA ? 1 : 0}" ${myA && !G.go_in ? '' : 'disabled'} title="Send the answers so far">▶ Go now</button>` : ''}</div></div>`;
  }
  html += `<div class="say">${mine.length > 1 ? `<select id="saywho">${mine.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>` : ''}<textarea id="saytxt" maxlength="400" placeholder="${G ? 'What does your hero do? Everyone answers…' : st.spot_me ? 'What do you do?' : 'Chip in… (' + esc(spotName || 'someone') + ' has the spotlight)'}"></textarea><button class="btn" id="saygo">${st.spot_me ? 'Do it' : 'Chip in'}</button>${st.mode === 'party' && st.spot_me && !G ? '<button class="btn ghost small" id="pass" title="Pass the spotlight">Pass</button>' : ''}</div>`;
  b.innerHTML = html;
  $$('[data-roll]', b).forEach(x => x.onclick = () => tapRoll(st.pending.rolls.find(r => r.id === x.dataset.roll)));
  $$('[data-ch]', b).forEach(x => x.onclick = () => { $$('[data-ch]', b).forEach(y => y.disabled = true); tryApi('table/choose', { table: TB.id, i: +x.dataset.ch, cid: $('#saywho') ? $('#saywho').value : null }); sfx('page'); });
  choiceChips(st);
  if ($('#saywho')) $('#saywho').onchange = () => choiceChips(st);
  const send = async () => { const t = $('#saytxt').value.trim(); if (!t) return; const who = $('#saywho') ? $('#saywho').value : null; $('#saytxt').value = ''; const r = await tryApi('table/act', { table: TB.id, text: t, cid: who }); if (!r) $('#saytxt').value = t; };
  $('#saygo').onclick = send;
  $('#saytxt').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  if ($('#pass')) $('#pass').onclick = () => tryApi('table/pass', { table: TB.id });
  if ($('#gpass')) $('#gpass').onclick = () => tryApi('table/pass', { table: TB.id });
  if ($('#ggo')) $('#ggo').onclick = () => tryApi('table/go', { table: TB.id });
  $$('[data-agree]', b).forEach(x => x.onclick = () => tryApi('table/agree', { table: TB.id, with: x.dataset.agree, cid: $('#saywho') ? $('#saywho').value : null }));
  clearInterval(TB.gtick);
  if (G && $('[data-auto]', b)) TB.gtick = setInterval(() => { const el = $('[data-auto]'); if (!el) return clearInterval(TB.gtick); const left = Math.max(0, +el.dataset.auto - Date.now()); el.textContent = `moving on in ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`; const go = $('#ggo'); if (go && go.dataset.mine === '1' && Date.now() >= +go.dataset.go) go.disabled = false; }, 500);
  if (myRolls.length && TB.pendingTap !== myRolls[0].id) tapRoll(myRolls[0], true);
}
async function tapRoll(r, auto) {
  if (!r) return;
  if (auto) {
    if (TB.prompted === r.id) return;
    TB.prompted = r.id;
    const pr = Dice.prompt(rollTray(r), r.adv ? [20, 20] : [20], diceFor(r.cid));
    if (r.pv) setTimeout(() => SheetDock.fly(r.cid, r.pv.kind + ':' + r.pv.key, sgn(r.pv.mod) + ' ' + r.pv.label), 450);
    await pr;
  }
  if (!TB || TB.pendingTap === r.id) return;
  TB.pendingTap = r.id;
  if (!auto) { sfx('clack'); Dice.cancel(); }
  const ok = await tryApi('table/roll', { table: TB.id, id: r.id });
  if (!ok && TB) TB.pendingTap = null;
}

// ---- story log
function logEvent(e, anim) {
  const story = $('#story');
  if (!story) return null;
  const el = document.createElement('div');
  const C = S.srd;
  switch (e.t) {
    case 'narrate': el.className = 'ev narr' + (e.style === 'recap' ? ' recap' : ''); el.textContent = e.text; break;
    case 'scene': el.className = 'ev scene'; el.innerHTML = `<h3>📍 ${esc(e.title || e.loc_name)}</h3>${e.text ? `<div>${esc(e.text)}</div>` : ''}`; break;
    case 'travel': el.className = 'ev sys'; el.innerHTML = `🧭 The party travels to <b>${esc(e.name)}</b>.${e.text ? ' ' + esc(e.text) : ''}`; break;
    case 'npc': { el.className = 'ev npc'; const cv = canvas(56); face(cv.getContext('2d'), 56, Object.assign({ mood: e.mood }, e.portrait)); el.appendChild(cv); const d = document.createElement('div'); d.className = 'bub'; d.innerHTML = `<div class="who">${esc(e.name)}</div>${esc(e.line)}`; el.appendChild(d); break; }
    case 'answer': el.className = 'ev player'; el.innerHTML = `${e.kind === 'say' || e.kind === 'choice' ? esc(e.text) : '<i>' + esc(e.text) + '</i>'}<small>${esc(e.who)} (${esc(e.player)}) answers</small>`; break;
    case 'gathered': el.className = 'ev sys'; el.textContent = `🎭 All answers in${e.quiet && e.quiet.length ? ' (' + e.quiet.join(', ') + ' stayed quiet)' : ''}. The DM considers…`; break;
    case 'player': case 'choice': el.className = 'ev player' + (e.chip ? ' chip' : ''); el.innerHTML = `${esc(e.text)}<small>${esc(e.who)} (${esc(e.player)})${e.t === 'choice' ? ' chose' : ''}${e.chip ? ' chips in' : ''}</small>`; break;
    case 'roll': el.className = 'ev roll'; el.innerHTML = `<span class="d ${e.d20.v === 20 ? 'crit' : e.d20.v === 1 ? 'fumble' : ''}">${e.d20.v}</span><span><b>${esc(e.who)}</b> ${esc(e.label)}: ${e.total} <span class="tiny muted">(${e.d20.v} ${sgn(e.mod)}${(e.extra || []).map(x => ' ' + sgn(x.roll.total)).join('')})</span>${e.dc ? ' vs DC ' + e.dc : ''} <span class="${e.success ? 'ok' : 'no'}">${e.success ? '✓ success' : '✗ fail'}</span>${e.auto ? ' <i class="tiny">(rolled for them)</i>' : ''}</span>`; break;
    case 'roll_req': el.className = 'ev sys'; el.textContent = `🎲 ${e.who}: roll ${e.label} (${e.reason})`; break;
    case 'item': el.className = 'ev loot'; el.textContent = `✦ ${e.who} gets ${e.qty > 1 ? e.qty + ' × ' : ''}${e.name}`; break;
    case 'item_lost': el.className = 'ev loot'; el.textContent = `✧ ${e.who} hands over ${e.name}${e.reason ? ' (' + e.reason + ')' : ''}`; break;
    case 'gold': el.className = 'ev loot'; el.textContent = e.amount > 0 ? `🪙 ${e.who} +${e.amount} gp` : `🪙 ${e.who} pays ${-e.amount} gp`; break;
    case 'xp': el.className = 'ev loot'; el.textContent = `⭐ ${e.who} +${e.amount} XP${e.reason ? ' for ' + e.reason : ''}`; break;
    case 'dmg': el.className = 'ev roll'; el.innerHTML = `💥 <b>${esc(e.who)}</b> takes ${e.amount} ${esc(e.type || '')} damage${e.reason ? ' (' + esc(e.reason) + ')' : ''}: HP ${e.hp}/${e.max}${e.down ? ' — knocked out!' : ''}`; break;
    case 'heal': el.className = 'ev roll'; el.innerHTML = `💚 <b>${esc(e.who)}</b> heals ${e.amount}${e.reason ? ' (' + esc(e.reason) + ')' : ''}: HP ${e.hp}/${e.max}`; break;
    case 'cond': el.className = 'ev sys'; el.textContent = `${e.who} is ${e.on ? 'now' : 'no longer'} ${e.cond}`; break;
    case 'cast': el.className = 'ev sys'; el.textContent = `✨ ${e.who} casts ${e.name}. ${e.msg || ''}`; break;
    case 'rest': el.className = 'ev sys'; el.textContent = `${e.kind === 'long' ? '🌙' : '☕'} ${e.who} ${e.kind === 'long' ? 'sleeps well' : 'rests a while'}: HP ${e.hp}/${e.max}`; break;
    case 'session': el.className = 'ev bigend'; el.innerHTML = `<div class="tiny">Session ${e.n}</div><h2>${esc(e.title)}</h2><i>${esc(e.goal)}</i>`; break;
    case 'chapter': el.className = 'ev sys'; el.innerHTML = `📖 <b>Chapter ${e.n}: ${esc(e.title)}</b> · ${esc(e.goal)}`; break;
    case 'quest': el.className = 'ev loot'; el.textContent = `${(TB && TB.st && TB.st.open && e.quest !== 'main' && !/^q\d/.test(e.quest || '') ? { new: '🧵 New thread', sub: '🧵', done: '🏆 Thread tied off', fail: '✖ Thread lost' } : 0) ? { new: '🧵 New thread', sub: '🧵', done: '🏆 Thread tied off', fail: '✖ Thread lost' }[e.kind] : { new: '📜 New quest', step: '✔ Quest step', sub: '✔', done: '🏆 Quest complete', fail: '✖ Quest failed' }[e.kind] || '📜'}: ${e.text}`; break;
    case 'session_end': el.className = 'ev bigend'; el.innerHTML = `<h2>End of session ${e.n}</h2>${e.cliffhanger ? `<i>${esc(e.cliffhanger)}</i>` : ''}${e.level_ups && e.level_ups.length ? `<p>⭐ Level up: ${esc(e.level_ups.join(', '))}</p>` : ''}`; break;
    case 'campaign_end': el.className = 'ev bigend'; el.innerHTML = `<div class="tiny">The End</div><h2>${esc(e.title)}</h2><p>${esc(e.text)}</p>`; break;
    case 'combat_over': el.className = 'ev bigend'; el.innerHTML = `<h3>${{ won: '⚔ Victory!', lost: '☠ Defeat…', peace: '🕊 The fight ends peacefully', fled: '🏃 You got away!' }[e.result] || 'The fight is over'}</h3>${e.xp ? `<div>+${e.xp} XP each</div>` : ''}${e.fallen && e.fallen.length ? `<div>Fallen for ever: ${esc(e.fallen.join(', '))}</div>` : ''}`; break;
    case 'grave': el.className = 'ev bigend'; el.innerHTML = `<h3>🪦 ${esc(e.who)} has fallen</h3><div class="tiny">Their name goes to the Graveyard.</div>`; break;
    case 'epitaph': el.className = 'ev sys'; el.textContent = `Epitaph for ${e.who}: "${e.text}"`; break;
    case 'paused': el.className = 'ev sys'; el.textContent = '⏸ ' + e.text; break;
    case 'system': el.className = 'ev sys'; el.textContent = e.text; break;
    case 'sheet': if (e.kind !== 'levelup') return null; el.className = 'ev loot'; el.textContent = `⭐ ${e.who} reaches level ${e.level}!`; break;
    case 'c_start': el.className = 'ev bigend'; el.innerHTML = `<h3>⚔ Battle!</h3><div>${esc(e.reason || '')}</div><div class="tiny">${e.foes.map(f => f[1] + ' × ' + esc(f[0])).join(', ')}</div>${e.objective ? `<div class="tiny"><b>Objective:</b> ${esc(e.objective)}</div>` : ''}`; break;
    default: return null;
  }
  story.appendChild(el);
  while (story.children.length > 250) story.firstChild.remove();
  story.scrollTop = story.scrollHeight;
  return el;
}
async function typeIn(el, text) {
  if (Q.fast || !el) return;
  el.textContent = '';
  const story = $('#story');
  let skip = false;
  const stop = () => { skip = true; };
  story.addEventListener('pointerdown', stop, { once: true });
  for (let i = 0; i < text.length && !skip; i += 2) { el.textContent = text.slice(0, i + 2); if (i % 24 === 0) story.scrollTop = story.scrollHeight; await sleep(14); }
  el.textContent = text;
  story.scrollTop = story.scrollHeight;
}
async function playEvent(e) {
  if (e.t && e.t.startsWith('c_')) return Combat.event(e);
  const st = TB && TB.st;
  switch (e.t) {
    case 'narrate': { sfx('page'); const el = logEvent(e, true); await typeIn(el, e.text); return; }
    case 'scene': { if (e.art) { TB.lastArt = ''; Scene.set($('#artcv'), e.art); } $('#artcap').textContent = e.title || e.loc_name; logEvent(e, true); await sleep(300); return; }
    case 'travel': { logEvent(e, true); await Stage.walkOff(); await travelAnim(e); if (e.art) Scene.set($('#artcv'), e.art); return; }
    case 'npc': { if (await Stage.npc(e)) { logEvent(e, true); await sleep(Q.fast ? 100 : 600); return; } const p = $('#npcp'); face($('canvas', p).getContext('2d'), 192, Object.assign({ mood: e.mood }, e.portrait)); $('span', p).textContent = e.name; p.style.opacity = 1; clearTimeout(TB.npcT); TB.npcT = setTimeout(() => p.style.opacity = 0, 9000); logEvent(e, true); await sleep(250); return; }
    case 'roll': {
      const mineTap = TB.pendingTap === e.id;
      TB.pendingTap = null;
      const txt = `${e.d20.v}${e.mod ? ' ' + sgn(e.mod) : ''}${(e.extra || []).map(x => ' ' + sgn(x.roll.total) + ' ' + x.name).join('')} = <b>${e.total}</b>${e.dc ? ` vs DC ${e.dc}` : ''} <span class="${e.success ? 'ok' : 'no'}">${e.success ? 'SUCCESS' : 'FAIL'}</span>`;
      Stage.rollAnim(e);
      await Dice.d20(e, `${e.who}: ${e.label}`, txt, { quiet: !mineTap && e.auto, color: diceFor(e.cid) });
      Stage.rollResult(e);
      sfx(e.success ? 'good' : 'bad');
      logEvent(e, true);
      return;
    }
    case 'dmg': { Stage.react(e.cid || (TB.st.party.find(c => c.name === e.who) || {}).id, e.down ? 'down' : 'hit'); if (e.roll) await Dice.damage(e.roll, `${e.who}: ${e.reason || 'ouch'}`, `${e.amount} ${e.type || ''} damage`, 'dmg', { quick: true }); sfx('hit'); logEvent(e, true); return; }
    case 'heal': { Stage.react(e.cid || (TB.st.party.find(c => c.name === e.who) || {}).id, 'heal'); if (e.roll) await Dice.damage(e.roll, `${e.who}: ${e.reason || 'healing'}`, `+${e.amount} HP`, 'heal', { quick: true }); sfx('heal'); logEvent(e, true); return; }
    case 'item': case 'gold': case 'item_lost': { sfx('coin'); logEvent(e, true); const cidOf = e.cid || (TB.st.party.find(c => c.name === e.who) || {}).id; if (e.t !== 'item_lost') { Stage.react(cidOf, 'buff'); if (Stage.on()) Battle3D.act('p-' + cidOf, 'pickup'); } if (e.t === 'gold') SheetDock.gold(cidOf, e.amount); else SheetDock.item(cidOf, e.name, e.t === 'item_lost'); await sleep(Q.fast ? 200 : 700); return; }
    case 'xp': sfx('coin'); logEvent(e, true); if (e.levelup) { await sleep(300); } return;
    case 'cast': sfx('spell'); for (const r of e.rolls || []) await Dice.damage(r.roll, `${e.name}: ${r.who}`, `+${r.gain}`, 'heal', { quick: true }); logEvent(e, true); return;
    case 'session': sfx('level'); banner('Session ' + e.n); logEvent(e, true); await sleep(900); return;
    case 'session_end': sfx('level'); banner('End of session'); logEvent(e, true); await sleep(1400); showRecap(e.rundown); return;
    case 'chapter': sfx('page'); banner('Chapter ' + e.n + ': ' + e.title); logEvent(e, true); await sleep(Q.fast ? 100 : 900); return;
    case 'quest': logEvent(e, true); questPop(e); await sleep(Q.fast ? 100 : 700); return;
    case 'campaign_end': sfx('crit'); confetti(220); banner(e.title || 'The End'); logEvent(e, true); await sleep(1500); return;
    case 'combat_over': { banner({ won: 'Victory!', lost: 'Defeat', peace: 'Peace', fled: 'Escaped!' }[e.result] || 'Over'); if (e.result === 'won' || e.result === 'peace') { sfx('crit'); confetti(120); } else sfx('down'); logEvent(e, true); await sleep(1400); Combat.leave(); return; }
    case 'grave': sfx('down'); logEvent(e, true); await sleep(800); return;
    case 'paused': logEvent(e, true); sfx('bad'); return;
    case 'player': case 'choice': case 'answer': { logEvent(e, true); if (e.cid && (e.t !== 'answer' || e.kind === 'say' || e.kind === 'choice')) Stage.heroDoes(e.cid, e.text); await sleep(150); return; }
    default: logEvent(e, true);
  }
}
async function travelAnim(e) {
  const st = TB.st; if (!st || !st.map) return;
  const L = Object.fromEntries(st.map.locations.map(l => [l.id, l]));
  const pts = (e.path || []).map(id => L[id]).filter(Boolean);
  if (pts.length < 2) return;
  const cv = $('#mapcv');
  const box = $('#sider');
  const shown = getComputedStyle(box).display !== 'none';
  if (!shown) { toast('🧭 Travelling to ' + e.name); return; }
  const m = Object.assign({}, st.map);
  m.locations = st.map.locations.map(l => Object.assign({}, l, { seen: l.seen || e.path.includes(l.id) }));
  for (let i = 1; i < pts.length; i++) {
    for (let k = 0; k <= 20; k++) { const f = k / 20; paintMap(cv, m, { at: pts[i].id, pos: [pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f] }); await sleep(Q.fast ? 5 : 30); }
  }
}
