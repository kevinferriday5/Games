
// =====================================================================================================  HOME & HEROES
const D20_SVG = `<svg viewBox="0 0 100 100"><defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8453a"/><stop offset="1" stop-color="#7d1a14"/></linearGradient></defs><polygon points="50,3 93,27 93,73 50,97 7,73 7,27" fill="url(#dg)" stroke="#f6d48a" stroke-width="3"/><polygon points="50,22 76,64 24,64" fill="none" stroke="#f6d48a" stroke-width="2.5"/><path d="M50 3L50 22M93 27L76 64M7 27L24 64M50 97L24 64M50 97L76 64M7 73L24 64M93 73L76 64M7 27L50 22M93 27L50 22" stroke="#f6d48a" stroke-width="2" opacity=".7"/><text x="50" y="56" font-family="Cinzel" font-weight="800" font-size="18" fill="#fff4d8" text-anchor="middle">20</text></svg>`;
const SRDNOTE = () => `<div class="foot">${esc(S.srd ? S.srd.attribution : '')}<br>Compatible with fifth edition. Monsters, spells, classes and items come from the SRD 5.2.1; the campaigns and art are original to Kevarcade. The DM is Claude, an AI.</div>`;

async function boot() {
  try { S.srd = await get('srd'); } catch (e) { $('#home').innerHTML = `<div class="wrap parch card"><h2>The tavern is closed</h2><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div>`; return; }
  await refreshMe();
  const tid = new URLSearchParams(location.search).get('table');
  if (tid) return openTable(tid);
  home();
}
async function refreshMe() { try { S.me = await get('me'); if (S.me.name) S.name = S.me.name; } catch (e) { S.me = S.me || { chars: [], tables: [], dm: {} }; } }
function dmLine() {
  const d = (S.me && S.me.dm) || {};
  if (!d.ready) return '<span class="pill red">DM not set up yet</span> <span class="tiny">The server needs its API key. You can still make heroes.</span>';
  if (d.fake) return '<span class="pill">Practice DM</span> <span class="tiny">A stand-in DM for testing.</span>';
  if (!d.enabled) return '<span class="pill red">DM switched off</span>';
  return `<span class="pill green">DM ready</span> <span class="tiny">Your DM budget left today: $${(d.left_today ?? 0).toFixed(2)}</span>`;
}
function home() {
  show('home');
  const me = S.me || { chars: [], tables: [] };
  const tabs = me.tables || [];
  $('#home').innerHTML = `<div class="wrap">
    <div class="logo">${D20_SVG}<h1>d20 Tales</h1></div>
    <div class="tag">Pen-and-paper adventures with a live Dungeon Master. Roll the dice, tell the tale.</div>
    <div class="home-grid">
      <div class="parch card">
        ${S.name ? `<div class="row" style="justify-content:space-between"><div>Welcome back, <span class="hand" style="font-size:28px">${esc(S.name)}</span></div><button class="btn ghost small" id="rename">Change name</button></div>` :
      `<h3>What's your name, adventurer?</h3><div class="row"><input id="pname" maxlength="22" placeholder="Your name" value="${esc(store.get('kg-name') || '')}" style="flex:1;padding:10px;border-radius:10px;border:2px solid rgba(80,50,20,.4);background:#fbf1dc;font-family:var(--hand);font-size:24px"><button class="btn" id="setname">Save</button></div>`}
        <div class="sect">Play</div>
        <div class="bigbtns">
          <button class="btn" id="b-solo">⚔ Play solo<small>One hero, or a little party of yours</small></button>
          <button class="btn" id="b-party">🎲 Party table<small>Up to 4 players, each with a hero</small></button>
          <button class="btn gold" id="b-join">🔑 Join a table<small>Got a code from a friend?</small></button>
          <button class="btn gold" id="b-heroes">📜 My heroes<small>${(me.chars || []).length} hero${(me.chars || []).length === 1 ? '' : 'es'}</small></button>
        </div>
        <div class="sect">Your Dungeon Master</div><div>${dmLine()}</div>
      </div>
      <div class="parch card">
        <h3>Your games</h3>
        ${tabs.length ? tabs.map(t => `<div class="listrow"><div class="grow"><b>${esc(t.title)}</b> <span class="pill">${t.mode === 'solo' ? 'Solo' : 'Party ' + esc(t.code)}</span><div class="tiny muted">Session ${t.session} · ${esc(t.party.join(', '))} · ${t.status === 'lobby' ? 'waiting to start' : t.status === 'between' ? 'between sessions' : t.status === 'finished' ? 'finished' : 'in progress'}</div></div><button class="btn small" data-open="${t.id}">${t.status === 'finished' ? 'View' : 'Continue'}</button></div>`).join('') : '<p class="muted">No games yet. Make a hero and start an adventure!</p>'}
        <div class="sect">The tavern wall</div>
        <div class="row"><button class="btn ghost" id="b-hall">🏆 Hall of Heroes</button><button class="btn ghost" id="b-grave">🪦 Graveyard</button><button class="btn ghost" id="b-help">❓ How to play</button></div>
      </div>
    </div>${SRDNOTE()}</div>`;
  const setname = async () => { const n = $('#pname').value.trim(); if (n.length < 2) return toast('Pick a name with at least 2 letters', true); const r = await tryApi('name', { name: n }); if (r) { S.name = r.name; store.set('kg-name', r.name); home(); } };
  if ($('#setname')) $('#setname').onclick = setname;
  if ($('#rename')) $('#rename').onclick = () => { S.name = ''; home(); };
  const needName = () => { if (!S.name) { toast('Tell us your name first!', true); return true; } return false; };
  $('#b-heroes').onclick = () => heroes();
  $('#b-solo').onclick = () => { if (!needName()) newTable('solo'); };
  $('#b-party').onclick = () => { if (!needName()) newTable('party'); };
  $('#b-join').onclick = () => { if (!needName()) joinTable(); };
  $('#b-hall').onclick = () => hallPage();
  $('#b-grave').onclick = () => gravePage();
  $('#b-help').onclick = helpBox;
  $$('[data-open]').forEach(b => b.onclick = () => openTable(b.dataset.open));
}
function helpBox() {
  modal(`<h2>How to play d20 Tales</h2><ol class="help">
  <li><b>Make a hero</b> (or grab a ready-made one). Your hero is kept on your Kevarcade pass, so it follows you to other devices.</li>
  <li><b>Start a table</b>: solo, or a party table with a 4-letter code for up to 4 players.</li>
  <li><b>Tell the DM what you do</b>. Type anything ("I bribe the guard with the fake ruby") or tap one of the suggested choices.</li>
  <li><b>Roll when asked</b>. When the DM asks for a check, tap the dice tray. The dice decide; the DM tells you what happens.</li>
  <li><b>Fight on the battle map</b>. On your turn: Move, then Attack, Cast or use a feature, then End turn. Tap the dice for attacks and saves. Easy fights can be auto-resolved.</li>
  <li><b>Party play</b>: outside fights a ⭐ spotlight goes round the table; it's your go when you see it. Others can chip in at any time. If someone leaves, their hero follows along quietly.</li>
  <li><b>Level up</b> between sessions: tap the glowing Level up! on your sheet.</li>
  <li><b>Hardcore</b> tables: if your hero dies, they're gone for good and go to the Graveyard, for bragging rights. Otherwise fallen heroes get back up after the fight.</li></ol>
  <p class="tiny muted">All dice are rolled by the game server, and the rules come from the SRD 5.2.1. The DM is Claude, an AI: it tells the story, the game does the maths.</p>`);
}

// ---- heroes
function heroCard(c) {
  return `<div class="parch hcard" data-hero="${c.id}"><canvas width="72" height="72" data-face="${c.id}"></canvas><div><div class="nm">${esc(c.name)}</div><div class="sub">${esc(S.srd.species[c.species].name)} ${esc(S.srd.classes[c.cls].name)} · level ${c.level}${c.hardcore ? ' · 💀' : ''}</div><div class="sub">HP ${c.hp}/${c.d.hp_max} · AC ${c.d.ac} · ${c.gold} gp</div>${c.level_up ? '<div class="lvup" style="margin-top:4px;font-size:13px;padding:2px 8px">Level up!</div>' : ''}${c.table ? '<div class="sub">⚔ in a game</div>' : ''}</div></div>`;
}
function drawFaces(root, list) { $$('canvas[data-face]', root).forEach(cv => { const c = list.find(x => x.id === cv.dataset.face); if (c) heroFace(cv, c); }); }
async function heroes() {
  await refreshMe();
  show('heroes');
  const list = S.me.chars || [];
  $('#heroes').innerHTML = `<div class="wrap"><div class="row" style="margin-bottom:12px"><button class="btn ghost" id="hback">← Back</button><h2 class="grow" style="color:#f6d48a">My heroes</h2><button class="btn" id="hnew">✒ New hero</button><button class="btn gold" id="hquick">⚡ Quick hero</button></div>
  ${list.length ? `<div class="heroes">${list.map(heroCard).join('')}</div>` : '<div class="parch card"><p>No heroes yet. Make one from scratch, or pick a ready-made hero to jump straight in.</p></div>'}</div>`;
  drawFaces($('#heroes'), list);
  $('#hback').onclick = home;
  $('#hnew').onclick = () => Create.start();
  $('#hquick').onclick = premadeBox;
  $$('[data-hero]').forEach(el => el.onclick = () => openSheet(list.find(c => c.id === el.dataset.hero), { standalone: true }));
}
function premadeBox() {
  const P = S.srd.premade;
  const m = modal(`<h2>Quick heroes</h2><p>Ready to play. You can rename them.</p><div class="opts">${P.map((p, i) => `<div class="opt" style="display:flex;gap:10px;align-items:center"><canvas width="64" height="64" data-pm="${i}" style="border-radius:50%"></canvas><div><b>${esc(p.name)}</b><small>${esc(S.srd.species[p.species].name)} ${esc(S.srd.classes[p.cls].name)}</small><small>${esc(p.tag)}</small><button class="btn small" data-pick="${i}" style="margin-top:6px">Take this hero</button></div></div>`).join('')}</div>`);
  $$('canvas[data-pm]', m.el).forEach(cv => { const p = P[cv.dataset.pm]; heroFace(cv, { look: p.look, species: p.species, cls: p.cls, species_opt: p.species_opt || {}, hp: 1 }); });
  $$('[data-pick]', m.el).forEach(b => b.onclick = async () => {
    const p = P[b.dataset.pick];
    const name = prompt('Name your hero:', p.name);
    if (name === null) return;
    const r = await tryApi('char/premade', { i: +b.dataset.pick, name: name.trim() || p.name });
    if (r) { m.close(); toast(r.char.name + ' joins your roster!'); sfx('level'); heroes(); }
  });
}

// ---- character sheet (parchment, handwritten, pencil-mark updates)
const PV = {};
function pv(cid, k, v) { return `<span class="pv" data-k="${cid}:${k}">${esc(v)}</span>`; }
function pencil(root) {
  $$('.pv[data-k]', root).forEach(el => {
    const k = el.dataset.k, v = el.textContent;
    if (k in PV && PV[k] !== v) { el.dataset.old = PV[k]; el.classList.remove('write'); void el.offsetWidth; el.classList.add('write'); }
    PV[k] = v;
  });
}
function sheetHTML(c, o = {}) {
  const D = S.srd, d = c.d, sp = D.species[c.species], cl = D.classes[c.cls];
  const next = c.next_xp, prevXp = D.xp[c.level - 1] || 0;
  const xpTicks = next ? Math.round(10 * (c.xp - prevXp) / Math.max(1, next - prevXp)) : 10;
  const hpPct = Math.max(0, Math.min(100, 100 * c.hp / d.hp_max)), tmpPct = Math.min(100, 100 * (c.temp_hp || 0) / d.hp_max);
  const skills = Object.keys(D.skills).map(k => `<div class="sk" data-roll="skill:${k}"><span><span class="dot ${c.skills[k] === 2 ? 'e' : c.skills[k] ? 'p' : ''}"></span>${esc(D.skill_name[k])} <span class="tiny muted">(${D.skills[k]})</span></span><span class="v">${pv(c.id, 'sk' + k, sgn(d.skills[k]))}</span></div>`).join('');
  const saves = D.abil.map(a => `<div class="sk" data-roll="save:${a}"><span><span class="dot ${cl.saves.includes(a) ? 'p' : ''}"></span>${esc(D.abil_name[a])}</span><span class="v">${pv(c.id, 'sv' + a, sgn(d.saves[a]))}</span></div>`).join('');
  const atks = d.attacks.map(a => `<span data-atk="${esc(a.name)}">${esc(a.name)}${a.mastery ? ` <span class="tiny muted" title="Weapon mastery">✦${esc(a.mastery)}</span>` : ''}</span><span class="v">${sgn(a.bonus)}</span><span class="v" style="font-size:19px">${esc(a.dmg)} ${esc(a.dtype)}</span>`).join('');
  const slots = Object.entries(c.slots || {}).map(([l, [mx, left]]) => `<div class="slots"><span class="tiny" style="width:52px">Level ${l}</span>${Array.from({ length: mx }, (_, i) => `<span class="slot ${i < left ? 'f' : ''}"></span>`).join('')}</div>`).join('');
  const known = Object.entries(c.known || {}).sort((a, b) => (D.spells[a[0]]?.lv ?? 0) - (D.spells[b[0]]?.lv ?? 0));
  const spells = known.map(([s, src]) => { const x = D.spells[s] || { name: s, lv: 0 }; return `<div class="spl" data-spell="${s}"><span class="pill">${x.lv ? 'L' + x.lv : 'C'}</span><span class="grow">${esc(x.name)}</span>${src === 'mi' || src === 'species' ? '<span class="tiny muted">free 1/day</span>' : ''}${o.cast && (x.fx || x.lv === 0) ? '' : ''}</div>`; }).join('');
  const inv = (c.inv || []).map(it => { const x = D.items[it.id] || { n: it.id }; const eq = c.equip && (c.equip.armor === it.id || c.equip.shield === it.id); const usable = x.use && x.use.heal; return `<div class="inv"><span>${eq ? '🛡 ' : ''}${esc(x.n)}${it.charges != null ? ` (${it.charges} charges)` : ''}</span><span class="row" style="gap:6px"><span class="hand">${it.qty > 1 ? '×' + it.qty : ''}</span>${usable && o.table ? `<button class="btn small" data-use="${it.id}">Use</button>` : ''}${x.k === 'armor' && !o.table ? `<button class="btn ghost small" data-equip="${it.id}">${eq ? 'Take off' : 'Wear'}</button>` : ''}</span></div>`; }).join('');
  const feats = [...(sp.traits || []).map(t => [t, D.trait_text[t] || '']), ...Object.entries(cl.features).filter(([l]) => +l <= c.level).flatMap(([, fs]) => fs.map(f => [f, D.feature_text[f] || ''])), ...(c.feats || []).map(f => [D.feats[f]?.name || f, D.feats[f]?.text || ''])];
  const res = Object.entries(c.res || {}).map(([k, [left, mx, name]]) => `<div class="row" style="justify-content:space-between"><span>${esc(name)}</span><span class="ticks">${Array.from({ length: mx }, (_, i) => `<span class="o ${i < left ? 'tk' : ''}"></span>`).join('')}</span></div>`).join('');
  const conds = [...(c.conditions || []).map(x => x.id), ...(c.exhaustion ? ['exhaustion ' + c.exhaustion] : []), ...(c.effects || []).map(e => e.id).filter(e => !['vex', 'sapped'].includes(e))];
  return `<div class="sheet">
  <div class="sh-top"><canvas width="96" height="96" data-face="${c.id}" style="border-radius:50%;box-shadow:0 0 0 3px rgba(80,50,20,.4)"></canvas>
   <div class="grow"><div class="sh-name">${esc(c.name)}</div><div class="sh-sub">${esc(sp.name)} ${esc(cl.name)} ${c.level >= 3 ? '(' + esc(cl.sub) + ')' : ''} · ${esc(D.backgrounds[c.background].name)} · level ${pv(c.id, 'lv', c.level)}${c.hardcore ? ' · <b>💀 Hardcore</b>' : ''}</div>
   <div class="row tiny" style="gap:6px;margin-top:4px">XP ${pv(c.id, 'xp', c.xp)}${next ? ' / ' + next : ''} <span class="ticks">${Array.from({ length: 10 }, (_, i) => `<span class="${i < xpTicks ? 'tk' : ''}"></span>`).join('')}</span></div>
   ${conds.length ? `<div>${conds.map(x => `<span class="stamp">${esc(x)}</span>`).join('')}</div>` : ''}</div>
   ${c.level_up ? `<button class="lvup" id="lvbtn">★ Level up!</button>` : ''}${o.mine !== false && (o.standalone || o.table) ? `<div class="wkbtns">${window.HeroModel ? '<button class="btn ghost small" data-wk="look">🧍 Look</button>' : ''}<button class="btn ghost small" data-wk="dice">🎲 Dice</button></div>` : ''}</div>
  <div class="sh-grid">
   <div>
    <div class="sh-ab">${D.abil.map(a => `<div class="abox" data-roll="ability:${a}"><div class="k">${a.toUpperCase()}</div><div class="v">${pv(c.id, 'm' + a, sgn(d.mod[a]))}</div><div class="m">${pv(c.id, 'a' + a, d.abil[a])}</div></div>`).join('')}</div>
    <div class="sh-box" style="margin-top:8px"><h4>Saving throws</h4>${saves}</div>
    <div class="sh-box" style="margin-top:8px"><h4>Senses</h4><div class="tiny">Passive Perception ${d.passive}${d.dark ? ' · Darkvision ' + d.dark + ' ft' : ''} · ${esc(d.size)}</div></div>
   </div>
   <div>
    <div class="stat3"><div class="shield" style="background:rgba(255,255,255,.3)"><div class="k">ARMOUR</div><div class="v">${pv(c.id, 'ac', d.ac)}</div></div><div><div class="k">INITIATIVE</div><div class="v">${pv(c.id, 'in', sgn(d.init))}</div></div><div><div class="k">SPEED</div><div class="v">${pv(c.id, 'sp', d.speed)}</div></div></div>
    <div class="sh-box" style="margin-top:8px"><h4>Hit points</h4><div class="hp"><span class="big">${pv(c.id, 'hp', c.hp)}</span><span class="hand" style="font-size:26px">/ ${pv(c.id, 'hpm', d.hp_max)}</span>${c.temp_hp ? `<span class="pill">+${c.temp_hp} temp</span>` : ''}<span class="grow"></span><span class="tiny">Hit dice ${c.hd_left}/${c.level} d${d.hd}</span></div>
     <div class="hpbar" style="margin-top:6px"><i style="width:${hpPct}%"></i></div>${c.temp_hp ? `<div class="hpbar" style="height:5px;margin-top:2px"><i class="temp" style="width:${tmpPct}%"></i></div>` : ''}
     ${c.hp <= 0 ? `<div class="row tiny" style="margin-top:6px">Death saves ✓ <span class="ticks">${[0, 1, 2].map(i => `<span class="o ${i < (c.death || {}).s ? 'tk' : ''}"></span>`).join('')}</span> ✗ <span class="ticks">${[0, 1, 2].map(i => `<span class="o ${i < (c.death || {}).f ? 'tk' : ''}"></span>`).join('')}</span></div>` : ''}</div>
    <div class="sh-box" style="margin-top:8px"><h4>Attacks</h4><div class="atk">${atks}</div><div class="tiny muted" style="margin-top:4px">Proficiency bonus ${sgn(d.pb)}</div></div>
    ${res ? `<div class="sh-box" style="margin-top:8px"><h4>Features to use</h4>${res}</div>` : ''}
    ${c.spells || known.length ? `<div class="sh-box" style="margin-top:8px"><h4>Spells${d.spell ? ` · attack ${sgn(d.spell.attack)} · save DC ${d.spell.dc}` : ''}</h4>${slots}${spells}${c.spells && !o.table ? '<button class="btn ghost small" id="prepbtn" style="margin-top:6px">Change prepared spells</button>' : ''}</div>` : ''}
   </div>
   <div>
    <div class="sh-box"><h4>Skills</h4>${skills}</div>
    <div class="sh-box" data-pack style="margin-top:8px"><h4>Pack · <span class="hand" data-gold style="font-size:22px">🪙 ${pv(c.id, 'gp', c.gold)} gp</span></h4>${inv}</div>
    <div class="sh-box" style="margin-top:8px"><h4>Features & traits</h4>${feats.map(([n, t]) => `<div class="spl" data-feat="${esc(n)}" title="${esc(t)}"><span class="grow">${esc(n)}</span></div>`).join('')}</div>
   </div>
  </div>
  ${o.standalone ? `<div class="row" style="margin-top:12px;justify-content:space-between"><span class="tiny muted">Tap a skill, save or ability to make a practice roll.</span><button class="btn ghost small" id="retire">Retire this hero</button></div>` : ''}
  </div>`;
}
function openSheet(c, o = {}) {
  const m = modal(sheetHTML(c, o));
  bindSheet(m.el, c, o, m);
  return m;
}
function bindSheet(el, c, o, m) {
  drawFaces(el, [c]);
  pencil(el);
  $$('[data-feat]', el).forEach(f => f.onclick = () => toast(f.dataset.feat + ': ' + f.title));
  $$('[data-spell]', el).forEach(f => f.onclick = () => spellInfo(f.dataset.spell, c, o));
  if (o.standalone) {
    $$('[data-roll]', el).forEach(b => b.onclick = async () => {
      const [kind, key] = b.dataset.roll.split(':');
      await Dice.prompt('Practice: ' + (kind === 'skill' ? S.srd.skill_name[key] : S.srd.abil_name[key] + (kind === 'save' ? ' save' : '')), [20], heroDiceOf(c) || 'd20');
      const r = await tryApi('char/practice', { id: c.id, kind, key });
      if (r) Dice.d20(r.roll, r.roll.label, `${r.roll.d20.v} ${sgn(r.roll.mod)}${r.roll.extra && r.roll.extra.length ? ' + extras' : ''} = <b>${r.roll.total}</b>`, { small: true, color: heroDiceOf(c) || 'd20' });
    });
    const ret = $('#retire', el);
    if (ret) ret.onclick = async () => { if (!confirm('Retire ' + c.name + '? They stay in the Hall of Heroes but leave your roster.')) return; if (await tryApi('char/retire', { id: c.id })) { m && m.close(); heroes(); } };
    $$('[data-equip]', el).forEach(b => b.onclick = async () => {
      const it = S.srd.items[b.dataset.equip]; const slot = it.cat === 'shield' ? 'shield' : 'armor';
      const on = c.equip[slot] === b.dataset.equip;
      const r = await tryApi('char/equip', { id: c.id, slot, item: on ? null : b.dataset.equip });
      if (r) { Object.assign(c, r.char); m.el.innerHTML = sheetHTML(c, o); bindSheet(m.el, c, o, m); }
    });
  }
  $$('[data-wk]', el).forEach(b => b.onclick = () => heroWorkshop(c, b.dataset.wk, () => { if (m && m.el) { m.el.innerHTML = sheetHTML(c, o); bindSheet(m.el, c, o, m); } o.onLook && o.onLook(c); }));
  const lv = $('#lvbtn', el);
  if (lv) lv.onclick = () => levelUp(c, o, m);
  const pb = $('#prepbtn', el);
  if (pb) pb.onclick = () => prepareBox(c, o, m);
  $$('[data-use]', el).forEach(b => b.onclick = () => o.onUse && o.onUse(c, b.dataset.use));
}
function spellInfo(sid, c, o) {
  const x = S.srd.spells[sid];
  if (!x) return;
  const mm = modal(`<h2>${esc(x.name)}</h2><p class="tiny"><i>${x.lv ? 'Level ' + x.lv : 'Cantrip'} ${esc(x.school)}</i> · ${esc(x.time)} · ${esc(x.range)} · ${esc(x.dur)}${x.conc ? ' · Concentration' : ''}</p><p>${esc(x.text)}</p>${x.higher ? `<p class="tiny">${esc(x.higher)}</p>` : ''}
   ${o.table && o.onCast && !o.combat ? `<button class="btn" id="castnow">Cast ${esc(x.name)}</button>` : ''}<p class="tiny muted">${x.fx ? 'The game works this spell out for you in battle.' : 'Outside battle, the DM decides what this spell does.'}</p>`);
  const cb = $('#castnow', mm.el);
  if (cb) cb.onclick = () => { mm.close(); o.onCast(c, sid); };
}
async function levelUp(c, o, m) {
  const info = c.level_up;
  const D = S.srd;
  const pick = {};
  const choose = Object.entries(info.choose);
  const box = modal(`<h2>Level ${info.level}!</h2><p>${esc(c.name)} grows stronger.</p>
   <div class="sect">New features</div><ul>${info.features.map(f => `<li><b>${esc(f)}</b>: ${esc(D.feature_text[f] || '')}</li>`).join('')}</ul>
   ${info.slots ? `<p>Spell slots: ${Object.entries(info.slots).map(([l, n]) => `level ${l} × ${n}`).join(', ')}</p>` : ''}
   ${choose.map(([k, req]) => `<div class="sect">${{ book: 'Add spells to your spellbook', prepare: 'Prepare more spells', style: 'Fighting Style', expertise: 'Expertise', skill: 'New skill' }[k] || k} (choose ${req.n})</div><div class="chips" data-ch="${k}">${req.from.map(v => `<button class="chip" data-v="${v}">${esc(D.spells[v]?.name || D.skill_name[v] || D.feats[v]?.name || v)}${D.spells[v] ? ` <small>L${D.spells[v].lv}</small>` : ''}</button>`).join('')}</div>`).join('')}
   <div class="sect">Hit points</div><p>Roll your d${info.hd} for extra HP, or take the safe ${info.hd / 2 + 1}.</p>
   <div class="row"><button class="btn" id="lvroll">🎲 Roll the d${info.hd}</button><button class="btn ghost" id="lvfix">Take ${info.hd / 2 + 1}</button></div><p class="err" id="lverr"></p>`);
  choose.forEach(([k, req]) => {
    pick[k] = [];
    $$(`[data-ch="${k}"] .chip`, box.el).forEach(b => b.onclick = () => {
      const v = b.dataset.v, a = pick[k];
      if (a.includes(v)) a.splice(a.indexOf(v), 1); else { if (a.length >= req.n) a.shift(); a.push(v); }
      $$(`[data-ch="${k}"] .chip`, box.el).forEach(x => x.classList.toggle('on', a.includes(x.dataset.v)));
      if (k === 'book' && pick.prepare) { $$(`[data-ch="prepare"] .chip`, box.el).forEach(x => x.disabled = !(c.spells.book.includes(x.dataset.v) || a.includes(x.dataset.v))); }
    });
  });
  if (c.cls === 'wizard' && pick.prepare) $$(`[data-ch="prepare"] .chip`, box.el).forEach(x => x.disabled = !c.spells.book.includes(x.dataset.v));
  const go = async hp => {
    const choice = { ...pick };
    if (choice.style) choice.style = choice.style[0];
    for (const [k, req] of choose) if ((pick[k] || []).length !== req.n) { $('#lverr', box.el).textContent = `Choose ${req.n} for ${k}.`; return; }
    if (hp === 'roll') await Dice.prompt('Hit points: roll a d' + info.hd, [info.hd], 'heal');
    const r = await tryApi('char/levelup', { id: c.id, choice, hp });
    if (!r) return;
    if (r.roll) await Dice.damage(r.roll, 'Hit points', `+${r.roll.total} + Con`, 'heal');
    box.close(); sfx('level'); confetti(); banner('Level ' + r.level + '!');
    Object.assign(c, r.char);
    if (o.after) o.after(r.char); else if (o.standalone) { const mm = openSheet(r.char, o); }
  };
  $('#lvroll', box.el).onclick = () => go('roll');
  $('#lvfix', box.el).onclick = () => go('fixed');
}
function prepareBox(c, o, m) {
  const D = S.srd, cl = D.classes[c.cls], C = cl.caster;
  const n = C.prepared[Math.min(c.level, D.max_level)];
  const maxl = Math.max(...Object.keys(C.slots[Math.min(c.level, D.max_level)]).map(Number));
  const pool = c.cls === 'wizard' ? c.spells.book : Object.entries(D.lists[C.list] || {}).filter(([l]) => +l >= 1 && +l <= maxl).flatMap(([, v]) => v);
  const sel = [...c.spells.prepared];
  const box = modal(`<h2>Prepared spells</h2><p>Choose ${n}. ${c.spells.always.length ? 'Always ready: ' + c.spells.always.map(s => D.spells[s]?.name).join(', ') + '.' : ''}</p><div class="chips">${pool.filter(s => !c.spells.always.includes(s)).map(s => `<button class="chip ${sel.includes(s) ? 'on' : ''}" data-s="${s}">${esc(D.spells[s]?.name || s)} <small>L${D.spells[s]?.lv}</small></button>`).join('')}</div><p class="err" id="perr"></p><button class="btn" id="psave" style="margin-top:10px">Save</button>`);
  $$('[data-s]', box.el).forEach(b => b.onclick = () => { const s = b.dataset.s; if (sel.includes(s)) sel.splice(sel.indexOf(s), 1); else sel.push(s); b.classList.toggle('on'); });
  $('#psave', box.el).onclick = async () => { if (sel.length !== n) { $('#perr', box.el).textContent = `Pick exactly ${n}.`; return; } const r = await tryApi('char/prepare', { id: c.id, prepared: sel }); if (r) { box.close(); Object.assign(c, r.char); toast('Spells prepared'); if (o.after) o.after(r.char); } };
}

// ---- Hall of Heroes & Graveyard
async function hallPage() {
  show('hall');
  $('#hall').innerHTML = '<div class="wrap"><p class="thinking">Opening the Hall</p></div>';
  const d = await tryApi('hall').catch(() => null) || await get('hall').catch(() => ({ heroes: [] }));
  const H = d.heroes || [];
  $('#hall').innerHTML = `<div class="wrap"><div class="row" style="margin-bottom:12px"><button class="btn ghost" id="hb">← Back</button><h2 class="grow" style="color:#f6d48a">🏆 Hall of Heroes</h2><button class="btn ghost" id="hs">High scores</button><button class="btn ghost" id="hg">🪦 Graveyard</button></div>
  ${H.length ? `<div class="hall-grid">${H.map((h, i) => `<div class="parch card"><div class="row"><canvas width="64" height="64" data-hf="${i}" style="border-radius:50%"></canvas><div class="grow"><div class="hand" style="font-size:28px;line-height:1">${esc(h.name)}</div><div class="tiny">${esc(h.species)} ${esc(h.cls)} · level ${h.level}${h.hardcore ? ' · 💀 hardcore' : ''}</div><div class="tiny muted">played by ${esc(h.player || '?')}</div></div><div style="text-align:center"><div class="hand" style="font-size:30px;color:var(--red)">${h.renown}</div><div class="tiny">renown</div></div></div>
  <div class="tiny" style="margin-top:6px">${h.xp} XP · ${h.gold} gp · ${h.kills} foes felled · ${h.nat20} natural 20s</div>${h.campaigns.length ? `<div class="tiny">✦ ${h.campaigns.map(esc).join(', ')}</div>` : ''}</div>`).join('')}</div>` : '<div class="parch card">No heroes yet. Be the first!</div>'}</div>`;
  $$('canvas[data-hf]', $('#hall')).forEach(cv => { const h = H[cv.dataset.hf]; heroFace(cv, { look: h.look, species: h.species_id, cls: h.cls_id, hp: 1 }); });
  $('#hb').onclick = home; $('#hg').onclick = gravePage;
  $('#hs').onclick = () => { if (window.KGScores) KGScores.show('d20', 'renown', { title: 'd20 Tales: Renown', sub: 'Your best hero: XP + 250 per campaign + 10 per foe + gold', label: 'Renown' }); else toast('High scores need the Kevarcade site', true); };
}
async function gravePage() {
  show('hall');
  const d = await get('graveyard').catch(() => ({ graves: [] }));
  const G = d.graves || [];
  $('#hall').innerHTML = `<div class="wrap"><div class="row" style="margin-bottom:12px"><button class="btn ghost" id="gb">← Back</button><h2 class="grow" style="color:#f6d48a">🪦 The Graveyard</h2><button class="btn ghost" id="gh">🏆 Hall of Heroes</button><button class="btn ghost" id="gs">Hardcore board</button></div>
  <p style="text-align:center;font-style:italic;opacity:.8">Here lie the hardcore heroes who fell for good.</p>
  ${G.length ? `<div class="hall-grid">${G.map(g => `<div class="grave"><div>✝</div><div class="nm">${esc(g.name)}</div><div class="tiny">${esc(g.species)} ${esc(g.cls)}, level ${g.level}</div><div class="tiny">Fell in ${esc(g.campaign || '')} · ${new Date(g.died).toLocaleDateString()}</div><div class="ep">${esc(g.epitaph || 'Rest well, brave one.')}</div><div class="tiny" style="margin-top:6px">${g.kills} foes · ${g.nat20} natural 20s · played by ${esc(g.player || '?')}</div></div>`).join('')}</div>` : '<div class="parch card">The graveyard is empty. So far.</div>'}</div>`;
  $('#gb').onclick = home; $('#gh').onclick = hallPage;
  $('#gs').onclick = () => { if (window.KGScores) KGScores.show('d20', 'hardcore', { title: 'd20 Tales: Hardcore', sub: 'Best hardcore hero: level × 1000 + XP', label: 'Score' }); };
}

// ---- the hero workshop: dice (and, from the model builder, the 3D look)
function heroDiceOf(c) { return c && c.look && c.look.dice ? diceStyle(c.look.dice) : null; }
async function heroWorkshop(c, tab = 'dice', onSaved) {
  const look = JSON.parse(JSON.stringify(c.look || {}));
  look.dice = look.dice || { mat: 0, a: 0, b: 7, ink: 1, glow: 0, font: 0 };
  let cur = tab, prev = null;
  const m = modal(`<div class="wks"><div class="wtabs">${window.HeroModel ? '<button data-wt="look">🧍 Look</button>' : ''}<button data-wt="dice">🎲 Dice</button></div>
    <div class="wbody"><div class="wprev"><canvas id="wcv"></canvas><div class="wpbtns" id="wpb"></div></div><div class="wopts" id="wopts"></div></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px;gap:8px"><button class="btn ghost" id="wcancel">Cancel</button><button class="btn gold" id="wsave">Save ${esc(c.name)}'s ${'look'}</button></div></div>`, () => { prev && prev.stop(); });
  const el = m.el, D = look.dice;
  const sw = (k, n = 16) => `<div class="sw dsw" data-dk="${k}">${DICE_PAL.slice(0, n).map((col, i) => `<button class="${D[k] === i ? 'on' : ''}" data-v="${i}" style="background:${col}"></button>`).join('')}</div>`;
  function diceOpts() {
    $('#wopts', el).innerHTML = `
      <div class="sect">Ready-made sets</div><div class="chips">${DICE_PRESETS.map(([n, d], i) => { const st = diceStyle(d); return `<button class="chip dpre" data-pre="${i}"><i style="background:linear-gradient(135deg,${st.a},${st.b});color:${st.ink}">20</i>${esc(n)}</button>`; }).join('')}</div>
      <div class="sect">Material</div><div class="chips" data-dc="mat">${DICE_MATS.map(([, n], i) => `<button class="chip ${D.mat === i ? 'on' : ''}" data-v="${i}">${n}</button>`).join('')}</div>
      <div class="sect">Main colour</div>${sw('a')}
      <div class="sect">${['Swirl', 'Veins', 'Inner light', 'Sheen', 'Shading', 'Grain', 'Nebula', 'Glint', 'Shimmer', 'Tint'][D.mat] || 'Second colour'}</div>${sw('b')}
      <div class="sect">Numbers</div>${sw('ink')}
      <div class="row" style="gap:16px;margin-top:6px"><div><div class="sect">Glowing numbers</div><div class="chips" data-dc="glow"><button class="chip ${!D.glow ? 'on' : ''}" data-v="0">Off</button><button class="chip ${D.glow ? 'on' : ''}" data-v="1">✨ On</button></div></div>
      <div><div class="sect">Lettering</div><div class="chips" data-dc="font">${DICE_FONTS.map((n, i) => `<button class="chip ${D.font === i ? 'on' : ''}" data-v="${i}">${n}</button>`).join('')}</div></div></div>`;
    $$('[data-dk] button', el).forEach(b => b.onclick = () => { D[b.closest('[data-dk]').dataset.dk] = +b.dataset.v; redraw(); });
    $$('[data-dc] .chip', el).forEach(b => b.onclick = () => { D[b.closest('[data-dc]').dataset.dc] = +b.dataset.v; redraw(); });
    $$('[data-pre]', el).forEach(b => b.onclick = () => { Object.assign(D, DICE_PRESETS[+b.dataset.pre][1]); redraw(); prev && prev.roll(); });
  }
  function redraw() { if (cur === 'dice') { diceOpts(); prev && prev.set(diceStyle(D)); } else if (window.HeroModel) HeroModel.workshopOpts(el, c, look, () => prev && prev.set(look)); }
  async function show(t) {
    cur = t;
    $$('[data-wt]', el).forEach(b => b.classList.toggle('on', b.dataset.wt === t));
    $('#wsave', el).textContent = `Save ${c.name}'s ${t === 'dice' ? 'dice' : 'look'}`;
    prev && prev.stop(); prev = null;
    const old = $('#wcv', el), cv = old.cloneNode(); old.replaceWith(cv);   // a fresh canvas for a fresh renderer
    if (t === 'dice') {
      $('#wpb', el).innerHTML = '<button class="btn" id="wroll">🎲 Roll them</button>';
      prev = await Dice.preview(cv); prev && prev.set(diceStyle(D));
      $('#wroll', el).onclick = () => prev && prev.roll();
      diceOpts();
    } else if (window.HeroModel) {
      $('#wpb', el).innerHTML = HeroModel.poseButtons();
      prev = await HeroModel.preview(cv, c, look);
      HeroModel.bindPoses(el, prev);
      HeroModel.workshopOpts(el, c, look, () => prev && prev.set(look));
    }
  }
  $$('[data-wt]', el).forEach(b => b.onclick = () => show(b.dataset.wt));
  $('#wcancel', el).onclick = () => m.close();
  $('#wsave', el).onclick = async () => {
    const r = await tryApi('char/look', { id: c.id, look });
    if (!r) return;
    Object.assign(c, r.char);
    const mine = (S.me && S.me.chars || []).find(x => x.id === c.id); if (mine) Object.assign(mine, r.char);
    toast('Saved ✓'); m.close(); onSaved && onSaved(c);
  };
  show(tab);
}
