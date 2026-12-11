
// =====================================================================================================  COMBAT UI
const Combat = (() => {
  let on = false, st = null, C = null, cv = null, vis = {}, mode = null, sel = null, hover = null, faces = {}, busy = false, lastTurn = null, use3d = false;
  const want3d = () => { try { return localStorage.getItem('d20-view') !== '2d'; } catch (e) { return true; } };
  const TERR = { forest: ['#3d5a2c', '#33502a'], interior: ['#6b4a2c', '#5e4026'], camp: ['#6b5a3a', '#5e4f32'], river: ['#4f6a3a', '#45603a'], ruin: ['#7a7468', '#6e685c'], marsh: ['#3f4f3a', '#364633'], chapel: ['#6e6a60', '#625e55'], road: ['#7a6a4a', '#6e5f42'], cave: ['#3a332c', '#322c26'], village: ['#5f7f3f', '#577537'], open: ['#5f7f3f', '#577537'] };
  function enter(state, instant) {
    st = state; C = state.combat;
    if (!on) {
      on = true;
      $('#art').classList.add('hidden'); $('#story').classList.add('hidden');
      const box = document.createElement('div'); box.className = 'battle'; box.id = 'battle';
      box.innerHTML = `<div class="initbar" id="initbar"></div><div class="gridwrap" id="gridwrap"><canvas id="gridcv"></canvas><div class="camtools" id="camtools"><button data-cam="l" title="Turn left">⟲</button><button data-cam="r" title="Turn right">⟳</button><button data-cam="in" title="Closer">＋</button><button data-cam="out" title="Further">－</button><button data-cam="c" title="Back to the whole field">⌖</button><button data-cam="v" title="Switch between 3D and flat">${want3d() ? '2D' : '3D'}</button></div></div><div class="cmsg" id="cmsg"></div><div class="actbar" id="actbar"></div>`;
      $('#center').insertBefore(box, $('#bottom'));
      cv = $('#gridcv');
      cv.addEventListener('pointerdown', onTap);
      cv.addEventListener('pointermove', e => { hover = cell(e); draw(); });
      new ResizeObserver(() => draw()).observe($('#gridwrap'));
      vis = {};
      document.body.classList.add('incombat');
      sfx('hit');
      $$('#camtools [data-cam]').forEach(b => b.onclick = () => camTool(b.dataset.cam));
      if (want3d()) mount3d();
    } else if (use3d) Battle3D.sync(C, st);
    for (const u of C.units) {
      if (!vis[u.id] || !vis[u.id].moving) vis[u.id] = Object.assign(vis[u.id] || {}, { x: u.x, y: u.y });
      if (!faces[u.id]) { const c = canvas(96); if (u.pc) { const p = st.party.find(x => x.id === u.pc); heroFace(c, p || u); } else monsterIcon(c.getContext('2d'), 96, u.mid, u.type); faces[u.id] = c; }
    }
    if (C.turn !== lastTurn) { mode = null; sel = null; lastTurn = C.turn; }
    renderBars(); draw();
    if (!instant) autoPrompts();
  }
  async function mount3d() {
    if (window.Stage) Stage.hide();
    if (Battle3D.on) Battle3D.unmount();
    const ok = await Battle3D.mount($('#gridwrap'), C, st).catch(e => { console.error(e); return false; });
    if (!ok || !on) { if (ok) Battle3D.unmount(); return; }
    use3d = true; cv.style.display = 'none';
    Battle3D.onTap = (p, e) => tapCell(p, e);
    Battle3D.onHover = p => { if (!p && !hover) return; if (p && hover && p[0] === hover[0] && p[1] === hover[1]) return; hover = p; draw(); };
    Battle3D.setTurn(C.turn); draw();
  }
  function camTool(k) {
    if (k === 'v') {
      const to3 = !use3d; try { localStorage.setItem('d20-view', to3 ? '3d' : '2d'); } catch (e) { }
      $('#camtools [data-cam="v"]').textContent = to3 ? '2D' : '3D';
      if (to3) mount3d(); else { use3d = false; Battle3D.unmount(); cv.style.display = ''; draw(); }
      return;
    }
    if (!use3d) return;
    if (k === 'l') Battle3D.turnBy(-Math.PI / 4); if (k === 'r') Battle3D.turnBy(Math.PI / 4);
    if (k === 'in') Battle3D.zoomBy(.85); if (k === 'out') Battle3D.zoomBy(1.18); if (k === 'c') Battle3D.recenter();
  }
  function leave() {
    if (!on) return;
    if (use3d) { Battle3D.unmount(); use3d = false; }
    on = false; st = null; C = null; mode = null; faces = {}; vis = {}; initDone = {}; initWait = {};
    document.body.classList.remove('incombat');
    const b = $('#battle'); if (b) b.remove();
    $('#art').classList.remove('hidden'); $('#story').classList.remove('hidden');
    $('#story').scrollTop = $('#story').scrollHeight;
    if (TB && TB.st) { TB.lastArt = ''; Scene.set($('#artcv'), TB.st.art); }
  }
  const mine = u => u && u.pc && st.mine.includes(u.pc);
  const unit = id => C.units.find(u => u.id === id);
  const cur = () => unit(C.turn);
  function msg(html) { const m = $('#cmsg'); if (!m) return; const d = document.createElement('div'); d.innerHTML = html; m.appendChild(d); while (m.children.length > 40) m.firstChild.remove(); m.scrollTop = m.scrollHeight; }
  // ---- geometry
  function layout() {
    const wrap = $('#gridwrap'); if (!wrap) return null;
    const r = wrap.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const g = C.grid, cs = Math.min(cv.width / g.w, cv.height / g.h);
    return { cs, ox: (cv.width - cs * g.w) / 2, oy: (cv.height - cs * g.h) / 2, dpr };
  }
  let L = null;
  function cell(e) { if (!L) return null; const r = cv.getBoundingClientRect(); const x = ((e.clientX - r.left) * L.dpr - L.ox) / L.cs, y = ((e.clientY - r.top) * L.dpr - L.oy) / L.cs; if (x < 0 || y < 0 || x >= C.grid.w || y >= C.grid.h) return null; return [Math.floor(x), Math.floor(y)]; }
  const tile = (x, y) => C.grid.tiles[x + ',' + y];
  const occ = (x, y) => C.units.find(u => u.alive && !u.fled && u.x === x && u.y === y);
  const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  function reach(u) {
    const budget = u.speed - u.mv; const best = { [u.x + ',' + u.y]: 0 }; let fr = [[u.x, u.y]];
    while (fr.length) { const nx = []; for (const [x, y] of fr) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= C.grid.w || Y >= C.grid.h) continue; const t = tile(X, Y); if (t === 'block') continue; const o = occ(X, Y); if (o && o.side !== u.side) continue; const c = best[x + ',' + y] + (t === 'rough' || t === 'water' ? 10 : 5); if (c > budget) continue; const k = X + ',' + Y; if (best[k] == null || best[k] > c) { best[k] = c; nx.push([X, Y]); } } fr = nx; }
    return Object.keys(best).filter(k => { const [x, y] = k.split(',').map(Number); return !occ(x, y); }).map(k => k.split(',').map(Number));
  }
  function los(a, b) { let x0 = a.x, y0 = a.y; const x1 = b.x, y1 = b.y, dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx + dy; while (x0 !== x1 || y0 !== y1) { const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } if ((x0 !== x1 || y0 !== y1) && tile(x0, y0) === 'block') return false; } return true; }
  function area(u, shape, size, p) {
    const sz = Math.max(1, size / 5 | 0), out = [], W = C.grid.w, H = C.grid.h;
    if (shape === 'sphere') { for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (Math.max(Math.abs(x - p[0]), Math.abs(y - p[1])) <= sz) out.push([x, y]); }
    else if (shape === 'square') { const h = sz >> 1; for (let x = p[0] - h; x < p[0] - h + sz; x++) for (let y = p[1] - h; y < p[1] - h + sz; y++) out.push([x, y]); }
    else { let dx = p[0] - u.x, dy = p[1] - u.y; if (!dx && !dy) dx = 1; const ang = Math.atan2(dy, dx);
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { const vx = x - u.x, vy = y - u.y; if (!vx && !vy) continue; const d = Math.max(Math.abs(vx), Math.abs(vy));
        if (shape === 'cone') { if (d > sz) continue; const a = Math.atan2(vy, vx); const diff = Math.abs(((a - ang + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI); if (diff <= Math.PI / 6) out.push([x, y]); }
        else if (shape === 'cube') { const ux = Math.round(Math.cos(ang)), uy = Math.round(Math.sin(ang)); const x0 = u.x + (ux > 0 ? 1 : ux < 0 ? -sz : -(sz >> 1)), y0 = u.y + (uy > 0 ? 1 : uy < 0 ? -sz : -(sz >> 1)); if (x >= x0 && x < x0 + sz && y >= y0 && y < y0 + sz) out.push([x, y]); }
        else { const t = vx * Math.cos(ang) + vy * Math.sin(ang), perp = Math.abs(-vx * Math.sin(ang) + vy * Math.cos(ang)); if (t > 0 && t <= sz + .5 && perp <= .6) out.push([x, y]); } } }
    return out.filter(([x, y]) => x >= 0 && y >= 0 && x < W && y < H);
  }
  // ---- drawing
  function draw() {
    if (!on || !cv) return;
    if (use3d) {
      const me = cur(), H = { reach: [], targets: [], area: [], point: null, hover: null };
      if (myTurn() && !busy && me) {
        if (!mode || mode.k === 'move') H.reach = reach(me);
        if (mode && mode.targets) H.targets = mode.targets.map(t => ({ id: t.id, ally: !!mode.ally }));
        if (mode && mode.area && hover) H.area = area(me, mode.area.shape, mode.area.size, hover);
        else if (mode && mode.point && hover) H.point = hover;
        H.hover = hover;
      }
      Battle3D.highlights(H);
      return;
    }
    L = layout(); if (!L) return;
    const x = cv.getContext('2d'), { cs, ox, oy } = L, g = C.grid, col = TERR[g.terrain] || TERR.open;
    x.fillStyle = '#1a120a'; x.fillRect(0, 0, cv.width, cv.height);
    const R = rnd(C.grid.w * 7 + C.grid.h);
    for (let i = 0; i < g.w; i++) for (let j = 0; j < g.h; j++) {
      x.fillStyle = (i + j) % 2 ? col[0] : col[1]; x.fillRect(ox + i * cs, oy + j * cs, cs + 1, cs + 1);
      x.fillStyle = 'rgba(0,0,0,.06)'; for (let k = 0; k < 3; k++) x.fillRect(ox + (i + R()) * cs, oy + (j + R()) * cs, cs * .12, cs * .06);
    }
    for (const [k, t] of Object.entries(g.tiles)) {
      const [i, j] = k.split(',').map(Number), px = ox + i * cs, py = oy + j * cs;
      if (t === 'water') { x.fillStyle = '#3f6a8a'; x.fillRect(px, py, cs + 1, cs + 1); x.strokeStyle = 'rgba(255,255,255,.25)'; x.beginPath(); x.arc(px + cs * .3, py + cs * .5, cs * .15, 3.6, 5.8); x.arc(px + cs * .7, py + cs * .35, cs * .12, 3.6, 5.8); x.stroke(); }
      else if (t === 'rough') {
        if (g.terrain === 'interior' || g.terrain === 'camp') { x.fillStyle = '#8a5a2a'; x.fillRect(px + cs * .18, py + cs * .18, cs * .64, cs * .64); x.strokeStyle = '#5a3a1a'; x.lineWidth = 2; x.strokeRect(px + cs * .18, py + cs * .18, cs * .64, cs * .64); x.beginPath(); x.moveTo(px + cs * .18, py + cs * .18); x.lineTo(px + cs * .82, py + cs * .82); x.moveTo(px + cs * .82, py + cs * .18); x.lineTo(px + cs * .18, py + cs * .82); x.stroke(); }
        else if (g.terrain === 'chapel') { x.fillStyle = '#6b4a2a'; x.fillRect(px + cs * .1, py + cs * .35, cs * .8, cs * .3); x.fillStyle = '#5a3a1e'; x.fillRect(px + cs * .1, py + cs * .3, cs * .8, cs * .08); }
        else { x.fillStyle = ['ruin', 'cave', 'road'].includes(g.terrain) ? '#8a8070' : '#4f7a3a'; for (let k2 = 0; k2 < 5; k2++) { x.beginPath(); x.arc(px + cs * (.2 + (k2 % 3) * .3), py + cs * (.3 + (k2 >> 1) * .3), cs * .12, 0, 7); x.fill(); } } }
      else if (t === 'block') { const wood = ['forest', 'camp', 'village', 'open', 'river', 'marsh', 'road'].includes(g.terrain); if (wood) { x.fillStyle = '#3a2614'; x.fillRect(px + cs * .44, py + cs * .5, cs * .12, cs * .4); x.fillStyle = '#2f5a2a'; x.beginPath(); x.arc(px + cs * .5, py + cs * .4, cs * .38, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.arc(px + cs * .4, py + cs * .32, cs * .16, 0, 7); x.fill(); } else { x.fillStyle = '#9a9488'; x.beginPath(); x.arc(px + cs * .5, py + cs * .5, cs * .42, 0, 7); x.fill(); x.fillStyle = '#7a7468'; x.beginPath(); x.arc(px + cs * .55, py + cs * .55, cs * .3, 0, 7); x.fill(); } }
    }
    x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1;
    for (let i = 0; i <= g.w; i++) { x.beginPath(); x.moveTo(ox + i * cs, oy); x.lineTo(ox + i * cs, oy + g.h * cs); x.stroke(); }
    for (let j = 0; j <= g.h; j++) { x.beginPath(); x.moveTo(ox, oy + j * cs); x.lineTo(ox + g.w * cs, oy + j * cs); x.stroke(); }
    const me = cur();
    // highlights
    if (myTurn() && !busy) {
      if (!mode || mode.k === 'move') for (const [i, j] of reach(me)) { x.fillStyle = 'rgba(110,190,255,.3)'; x.fillRect(ox + i * cs + 2, oy + j * cs + 2, cs - 4, cs - 4); x.strokeStyle = 'rgba(180,225,255,.55)'; x.lineWidth = 1; x.strokeRect(ox + i * cs + 3, oy + j * cs + 3, cs - 6, cs - 6); }
      if (mode && mode.targets) for (const t of mode.targets) { const v = vis[t.id] || t; x.strokeStyle = mode.ally ? '#7fe07a' : '#ff5a4a'; x.lineWidth = 3 * L.dpr; x.strokeRect(ox + v.x * cs + 3, oy + v.y * cs + 3, cs - 6, cs - 6); }
      if (mode && mode.area && hover) { const sq = area(me, mode.area.shape, mode.area.size, hover); x.fillStyle = 'rgba(255,120,40,.35)'; for (const [i, j] of sq) x.fillRect(ox + i * cs, oy + j * cs, cs, cs); }
      if (mode && mode.point && !mode.area && hover) { x.fillStyle = 'rgba(160,120,255,.35)'; x.fillRect(ox + hover[0] * cs, oy + hover[1] * cs, cs, cs); }
    }
    if (flash) { x.fillStyle = flash.col; for (const [i, j] of flash.sq) x.fillRect(ox + i * cs, oy + j * cs, cs, cs); }
    // tokens
    const order = [...C.units].sort((a, b) => (a.alive ? 1 : 0) - (b.alive ? 1 : 0));
    for (const u of order) {
      if (u.fled) continue;
      const v = vis[u.id] || u, px = ox + v.x * cs + cs / 2, py = oy + v.y * cs + cs / 2;
      const big = u.size === 'large' ? 1.25 : u.size === 'huge' || u.size === 'gargantuan' ? 1.5 : u.size === 'tiny' ? .65 : u.size === 'small' ? .82 : .92;
      const r = cs * .46 * big;
      x.save();
      if (!u.alive || (!u.up && !u.pc)) { x.globalAlpha = .35; }
      if (u.id === C.turn) { x.shadowColor = '#ffd77a'; x.shadowBlur = 18 * L.dpr; }
      x.fillStyle = u.side === 'party' ? '#2f5d8a' : '#7a2d22'; x.beginPath(); x.arc(px, py, r + 3 * L.dpr, 0, 7); x.fill();
      x.shadowBlur = 0;
      x.save(); x.beginPath(); x.arc(px, py, r, 0, 7); x.clip(); x.drawImage(faces[u.id], px - r, py - r, r * 2, r * 2); x.restore();
      // health ring
      const f = u.pc ? Math.max(0, u.hp / u.max) : u.bar;
      x.strokeStyle = f > .5 ? '#6fd36a' : f > .25 ? '#f0c040' : '#ff5a4a'; x.lineWidth = 3.5 * L.dpr;
      x.beginPath(); x.arc(px, py, r + 1.5 * L.dpr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); x.stroke();
      if (u.conds.length || u.effects.includes('rage')) { x.font = `${cs * .22}px serif`; x.textAlign = 'center'; x.fillText([...u.conds.slice(0, 2).map(c => ({ prone: '⤵', poisoned: '🤢', restrained: '🕸', frightened: '😨', blinded: '🙈', unconscious: '💤', paralyzed: '⛓', grappled: '✊', charmed: '💗', incapacitated: '💫', invisible: '👻', outlined: '✨' }[c] || '•')), u.effects.includes('rage') ? '💢' : ''].join(''), px, py - r - 4 * L.dpr); }
      if (u.pc && !u.up && u.alive) { x.font = `${cs * .4}px serif`; x.textAlign = 'center'; x.fillText('💤', px, py + cs * .14); }
      if (!u.alive) { x.font = `${cs * .45}px serif`; x.textAlign = 'center'; x.fillText(u.pc ? '✝' : '✖', px, py + cs * .16); }
      x.restore();
      if (cs > 34 * L.dpr) { x.font = `700 ${Math.max(10, cs * .16)}px Alegreya, serif`; x.textAlign = 'center'; x.fillStyle = '#fff'; x.strokeStyle = 'rgba(0,0,0,.8)'; x.lineWidth = 3; const nm = u.name.length > 12 ? u.name.slice(0, 11) + '…' : u.name; x.strokeText(nm, px, py + r + cs * .17); x.fillText(nm, px, py + r + cs * .17); }
    }
  }
  let flash = null;
  function pop(u, text, color, big) {
    if (use3d) return Battle3D.pop(u, text, color, big);
    if (!L) return;
    const v = vis[u] || unit(u); if (!v) return;
    const r = cv.getBoundingClientRect(), wr = $('#gridwrap').getBoundingClientRect();
    const d = document.createElement('div'); d.className = 'pop'; d.textContent = text; d.style.color = color;
    d.style.left = ((L.ox + (v.x + .5) * L.cs) / L.dpr + r.left - wr.left) + 'px'; d.style.top = ((L.oy + v.y * L.cs) / L.dpr + r.top - wr.top) + 'px';
    $('#gridwrap').appendChild(d); setTimeout(() => d.remove(), 1400);
  }
  // ---- bars
  function myTurn() { const u = cur(); return C.phase === 'fight' && mine(u) && !C.need && u.up; }
  function renderBars() {
    const ib = $('#initbar'); if (!ib) return;
    const order = C.order.length ? C.order : C.units.map(u => u.id);
    ib.innerHTML = order.map(id => { const u = unit(id); return `<div class="it ${id === C.turn ? 'cur' : ''} ${!u.alive || u.fled ? 'out' : ''}" data-u="${id}"><canvas width="40" height="40"></canvas>${esc(u.name.split(' ')[0])}${u.init != null ? `<br><b>${u.init}</b>` : ''}</div>`; }).join('');
    $$('.it', ib).forEach(el => { const f = faces[el.dataset.u]; if (f) el.querySelector('canvas').getContext('2d').drawImage(f, 0, 0, 40, 40); });
    const bar = $('#actbar');
    const me = cur();
    if (C.phase === 'init') {
      const need = C.units.filter(u => mine(u) && u.init == null && !initDone[u.pc]);
      bar.innerHTML = `<span class="eco">Round 0: roll initiative!</span>${need.map(u => `<button class="btn gold" data-init="${u.pc}">🎲 ${esc(u.name)}</button>`).join('')}${C.trivial ? '<button class="btn ghost" id="autores" title="An easy fight: play it out at once">⚡ Auto-resolve</button>' : ''}${need.length ? '' : '<span class="eco">Waiting for the others…</span>'}`;
      $$('[data-init]', bar).forEach(b => b.onclick = () => rollInit(b.dataset.init));
      if ($('#autores')) $('#autores').onclick = () => act('auto-resolve', {});
      return;
    }
    if (C.phase !== 'fight') { bar.innerHTML = '<span class="eco">The fight is over.</span>'; return; }
    if (C.need) {
      const n = C.need, mineNeed = n.kind === 'death' ? mine(unit(n.u)) : (n.targets || []).some(id => mine(unit(id)) && !(n.done || []).includes(id));
      bar.innerHTML = mineNeed ? `<button class="btn gold" id="needroll">🎲 ${n.kind === 'death' ? 'Death save!' : esc(n.label) + ': ' + esc(S.srd.abil_name[n.abil]) + ' save'}</button>` : `<span class="eco">Waiting for a roll…</span>`;
      if ($('#needroll')) $('#needroll').onclick = () => needRoll();
      return;
    }
    if (!myTurn()) { bar.innerHTML = `<span class="eco">${me ? esc(me.name) + "'s turn" : ''}${TB.st.busy ? ' · <span class="thinking">the DM is deciding</span>' : ''}</span>`; return; }
    const c = st.party.find(p => p.id === me.pc), d = c.d;
    const left = Math.max(0, me.speed - me.mv);
    const btn = (k, label, title, cls = '') => `<button class="btn ${cls} ${mode && mode.k === k ? 'on' : ''}" data-a="${k}" title="${esc(title || '')}">${label}</button>`;
    let h = `<span class="eco">${esc(me.name)}: 👣 ${left} ft · ${me.act ? '<s>Action</s>' : 'Action'} · ${me.bon ? '<s>Bonus</s>' : 'Bonus'}</span>`;
    if (!me.act) h += btn('attack', '⚔ Attack', 'Attack with a weapon');
    const spells = Object.keys(c.known || {}).filter(s => S.srd.spells[s] && S.srd.spells[s].fx && !['reaction', 'long'].includes(S.srd.spells[s].ftime));
    if (spells.length) h += btn('cast', '✨ Cast', 'Cast a spell');
    if (!me.act) h += btn('dash', 'Dash', 'Double your movement') + btn('dodge', 'Dodge', 'Attacks against you have disadvantage') + btn('disengage', 'Disengage', 'Move away without opportunity attacks') + btn('hide', 'Hide', 'Stealth check to hide');
    const R = c.uses || {};
    if (c.cls === 'fighter' && R['second-wind'] && !me.bon) h += btn('second-wind', '❤ Second Wind', 'Bonus action: heal 1d10 + level', 'gold');
    if (c.cls === 'fighter' && R['action-surge'] && me.act) h += btn('action-surge', '⚡ Action Surge', 'Take another action', 'gold');
    if (c.cls === 'barbarian' && R.rage && !me.bon && !me.effects.includes('rage')) h += btn('rage', '💢 Rage', 'Bonus action', 'gold');
    if (c.cls === 'rogue' && c.level >= 2 && !me.bon) h += btn('cunning', '🎭 Cunning Action', 'Dash, Disengage or Hide as a bonus action', 'gold');
    if (c.cls === 'rogue' && c.level >= 3 && !me.bon && !me.mv) h += btn('steady-aim', '🎯 Steady Aim', 'Advantage on your next attack; you can\'t move', 'gold');
    if (c.cls === 'cleric' && c.level >= 2 && R['channel-divinity'] && !me.act) h += btn('channel', '☀ Channel Divinity', 'Divine Spark, Turn Undead or Preserve Life', 'gold');
    if (c.species === 'dragonborn' && R.breath && !me.act) h += btn('breath', '🐉 Breath', 'Breath Weapon', 'gold');
    if (c.species === 'orc' && R.adrenaline && !me.bon) h += btn('adrenaline', '🏃 Adrenaline', 'Dash as a bonus action and gain temp HP', 'gold');
    if (c.species === 'goliath' && (c.species_opt || {}).giant === 'cloud' && R.giant && !me.bon) h += btn('jaunt', '☁ Jaunt', 'Teleport 30 ft', 'gold');
    if ((c.effects || []).some(e => e.id === 'spiritual-weapon') && !me.bon) h += btn('spiritual', '🗡 Spiritual Weapon', 'Bonus action strike', 'gold');
    if ((c.inv || []).some(i => (S.srd.items[i.id] || {}).use && S.srd.items[i.id].use.heal) && !me.bon) h += btn('potion', '🧪 Potion', 'Bonus action');
    if (me.conds.includes('prone')) h += btn('stand', 'Stand up', 'Costs half your speed');
    if (!me.act) h += btn('improvise', '✍ Improvise', 'Try something else: the DM decides');
    if (mode && mode.k === 'cast' && mode.multi > 1) h += `<button class="btn gold" id="castnow">✨ Cast ${esc(mode.name)} (${mode.picked.length} picked)</button>`;
    h += `<button class="btn ghost" data-a="end">⏭ End turn</button>`;
    bar.innerHTML = h;
    $$('[data-a]', bar).forEach(b => b.onclick = ev => choose(b.dataset.a, c, me, ev));
    if ($('#castnow')) $('#castnow').onclick = () => { if (!mode.picked.length) return toast('Pick at least one target first.', true); cast(me, mode.picked); };
  }
  // ---- choosing actions
  function menu(anchor, items) {
    $$('.menu').forEach(m => m.remove());
    const m = document.createElement('div'); m.className = 'parch menu';
    m.innerHTML = items.map((it, i) => `<button data-i="${i}" ${it.off ? 'disabled style="opacity:.45"' : ''}>${it.label}${it.sub ? `<small>${it.sub}</small>` : ''}</button>`).join('');
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(innerWidth - 260, r.left)) + 'px';
    m.style.top = Math.max(6, r.top - Math.min(m.offsetHeight, innerHeight * .6) - 6) + 'px';
    m.style.position = 'fixed';
    $$('button', m).forEach(b => b.onclick = () => { m.remove(); items[+b.dataset.i].fn(); });
    setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off); } }), 10);
  }
  function foes(me) { return C.units.filter(u => u.side !== me.side && u.alive && !u.fled); }
  function friends(me) { return C.units.filter(u => u.side === me.side && u.alive); }
  function choose(k, c, me, ev) {
    const anchor = ev.currentTarget;
    if (['dash', 'dodge', 'disengage', 'hide', 'second-wind', 'action-surge', 'rage', 'steady-aim', 'adrenaline', 'stand', 'end'].includes(k)) return act(k, {});
    if (k === 'cunning') return menu(anchor, ['dash', 'disengage', 'hide'].map(x => ({ label: x[0].toUpperCase() + x.slice(1), fn: () => act('cunning-' + x, {}) })));
    if (k === 'attack') {
      const atks = c.d.attacks;
      return menu(anchor, atks.map(a => ({ label: `${esc(a.name)} <b>${sgn(a.bonus)}</b>`, sub: `${esc(a.dmg)} ${esc(a.dtype)}${a.range ? ' · range ' + a.range[0] + '/' + a.range[1] : ' · reach ' + a.reach}${a.mastery ? ' · ' + esc(a.mastery) : ''}`, fn: () => {
        const ts = foes(me).filter(t => { const d = dist(me, t); return (a.ranged || a.thrown) ? (d * 5 <= (a.range ? a.range[1] : 5) && los(me, t)) || d * 5 <= a.reach : d * 5 <= a.reach; });
        if (!ts.length) return toast('No enemy in reach. Move closer first' + (a.ranged ? ' or get a clear shot.' : '.'), true);
        mode = { k: 'attack', targets: ts, weapon: a.id, name: a.name }; renderBars(); draw();
        msg(`Tap a red-marked enemy to attack with <b>${esc(a.name)}</b>${c.cls === 'barbarian' && c.level >= 2 && !me.act ? ' (hold Shift or long-press for Reckless)' : ''}.`);
      } })));
    }
    if (k === 'cast') {
      const known = Object.keys(c.known || {}).filter(s => S.srd.spells[s] && S.srd.spells[s].fx && !['reaction', 'long'].includes(S.srd.spells[s].ftime));
      const slots = c.slots || {};
      return menu(anchor, known.map(s => { const x = S.srd.spells[s]; const bonus = x.ftime === 'bonus'; const off = (bonus ? me.bon : me.act) || (x.lv > 0 && !Object.entries(slots).some(([l, v]) => +l >= x.lv && v[1] > 0) && !['mi', 'species'].includes(c.known[s]) && !(s === 'hunters-mark' && (c.uses || {})['favored-enemy'])); return { label: `${esc(x.name)} ${x.lv ? '<small style="display:inline">L' + x.lv + '</small>' : ''}${bonus ? ' <small style="display:inline">(bonus)</small>' : ''}`, sub: esc(x.range) + ' · ' + esc(x.text.slice(0, 80)) + '…', off, fn: () => startCast(s, c, me) }; }));
    }
    if (k === 'channel') {
      const items = [{ label: '☀ Divine Spark: heal', sub: '1d8 + Wis to an ally within 30 ft', fn: () => { mode = { k: 'channel', m: 'spark-heal', targets: friends(me).filter(u => u.id !== me.id && dist(me, u) <= 6), ally: true }; renderBars(); draw(); } },
        { label: '☀ Divine Spark: harm', sub: 'Con save or 1d8 + Wis radiant', fn: () => { mode = { k: 'channel', m: 'spark-harm', targets: foes(me).filter(u => dist(me, u) <= 6) }; renderBars(); draw(); } },
        { label: '✝ Turn Undead', sub: 'Undead within 30 ft must flee', fn: () => act('channel', { mode: 'turn' }) }];
      if (c.level >= 3) items.push({ label: '💖 Preserve Life', sub: 'Heal bloodied allies within 30 ft', fn: () => act('channel', { mode: 'preserve' }) });
      return menu(anchor, items);
    }
    if (k === 'breath') return menu(anchor, [{ label: '🔺 Cone (15 ft)', fn: () => { mode = { k: 'breath', area: { shape: 'cone', size: 15 }, shape: 'cone' }; msg('Tap a square to aim your breath.'); draw(); } }, { label: '➖ Line (30 ft)', fn: () => { mode = { k: 'breath', area: { shape: 'line', size: 30 }, shape: 'line' }; msg('Tap a square to aim your breath.'); draw(); } }]);
    if (k === 'jaunt') { mode = { k: 'jaunt', point: true }; msg('Tap an empty square within 30 ft.'); return draw(); }
    if (k === 'spiritual') { mode = { k: 'spiritual', targets: foes(me).filter(u => dist(me, u) <= 12) }; return draw(); }
    if (k === 'potion') {
      const pots = (c.inv || []).filter(i => (S.srd.items[i.id] || {}).use && S.srd.items[i.id].use.heal);
      return menu(anchor, pots.flatMap(p => [{ label: `${esc(S.srd.items[p.id].n)}: drink`, fn: () => act('potion', { item: p.id }) }, ...friends(me).filter(u => u.pc && u.id !== me.id && dist(me, u) <= 1).map(u => ({ label: `${esc(S.srd.items[p.id].n)}: give to ${esc(u.name)}`, fn: () => act('potion', { item: p.id, target: u.id }) }))]));
    }
    if (k === 'improvise') {
      const t = prompt('What do you try? (The DM decides, and may ask for a roll.)\ne.g. "I kick the brazier onto the goblins" or "I hold up the Lantern and speak the old words"');
      if (t && t.trim()) act('improvise', { text: t.trim() });
    }
  }
  function startCast(s, c, me) {
    const x = S.srd.spells[s];
    const lvls = Object.entries(c.slots || {}).filter(([l, v]) => +l >= x.lv && v[1] > 0).map(([l]) => +l);
    const free = ['mi', 'species'].includes(c.known[s]) || (s === 'hunters-mark' && (c.uses || {})['favored-enemy']);
    const go = slot => {
      const F = FXC[s] || {};
      mode = { k: 'cast', spell: s, slot, name: x.name };
      if (F.area) { mode.area = F.area; mode.point = true; msg(`Tap where to cast <b>${esc(x.name)}</b>.`); }
      else if (F.self) return act('cast', { spell: s, slot, targets: [me.id] });
      else if (F.point) { mode.point = true; msg(`Tap a square for <b>${esc(x.name)}</b>.`); }
      else { const ally = F.ally; const rr = (F.range || 60) / 5; mode.targets = (ally ? friends(me) : foes(me)).filter(u => dist(me, u) <= Math.max(1, rr) && (ally || los(me, u))); mode.ally = ally; mode.multi = F.n || 1; mode.picked = []; if (!mode.targets.length) { mode = null; return toast('Nobody in range for that.', true); } msg(`Tap ${mode.multi > 1 ? 'up to ' + mode.multi + ' targets (the same one more than once is fine for darts and rays), then press Cast' : 'a target'} for <b>${esc(x.name)}</b>.`); }
      renderBars(); draw();
    };
    if (x.lv === 0 || free || lvls.length <= 1) return go(free ? null : (lvls[0] || null));
    menu($('#actbar'), lvls.map(l => ({ label: `Use a level ${l} slot`, fn: () => go(l) })));
  }
  // what the browser needs to know to aim each spell (mirrors the server's spells.py)
  const FXC = {
    'fire-bolt': { range: 120 }, 'ray-of-frost': { range: 60 }, 'shocking-grasp': { range: 5 }, 'chill-touch': { range: 5 }, 'poison-spray': { range: 30 }, 'starry-wisp': { range: 60 },
    'acid-splash': { area: { shape: 'sphere', size: 5 } }, 'sacred-flame': { range: 60 }, 'spare-the-dying': { range: 15, ally: true }, guidance: { range: 5, ally: true }, resistance: { range: 5, ally: true },
    'magic-missile': { range: 120, n: 3 }, 'burning-hands': { area: { shape: 'cone', size: 15 } }, thunderwave: { area: { shape: 'cube', size: 15 } }, 'chromatic-orb': { range: 90 }, 'ice-knife': { range: 60 },
    'ray-of-sickness': { range: 60 }, 'color-spray': { area: { shape: 'cone', size: 15 } }, sleep: { area: { shape: 'sphere', size: 5 } }, 'mage-armor': { range: 5, ally: true }, 'false-life': { self: true },
    grease: { area: { shape: 'square', size: 10 } }, 'cure-wounds': { range: 5, ally: true }, 'healing-word': { range: 60, ally: true }, 'guiding-bolt': { range: 120 }, 'inflict-wounds': { range: 5 },
    bless: { range: 30, ally: true, n: 3 }, bane: { range: 30, n: 3 }, 'shield-of-faith': { range: 60, ally: true }, command: { range: 60 }, sanctuary: { range: 30, ally: true },
    'hunters-mark': { range: 90 }, 'ensnaring-strike': { self: true }, entangle: { area: { shape: 'square', size: 20 } }, goodberry: { self: true }, 'expeditious-retreat': { self: true },
    longstrider: { range: 5, ally: true }, 'charm-person': { range: 30 }, 'faerie-fire': { area: { shape: 'sphere', size: 10 } }, aid: { range: 30, ally: true, n: 3 }, 'hold-person': { range: 60 },
    'lesser-restoration': { range: 5, ally: true }, 'spiritual-weapon': { range: 60 }, 'scorching-ray': { range: 120, n: 3 }, shatter: { area: { shape: 'sphere', size: 10 } }, 'acid-arrow': { range: 90 },
    'misty-step': { point: true }, blur: { self: true }, invisibility: { range: 5, ally: true }, 'blindness-deafness': { range: 120 }, web: { area: { shape: 'sphere', size: 10 } },
  };
  async function onTap(e) { return tapCell(cell(e), e); }
  async function tapCell(p, e) {
    if (!p || !myTurn() || busy) return;
    const me = cur();
    const u = occ(p[0], p[1]);
    if (mode && mode.targets && u && mode.targets.some(t => t.id === u.id)) {
      if (mode.k === 'attack') return doAttack(me, u, e.shiftKey || e.pointerType === 'touch' && e.pressure > .8);
      if (mode.k === 'cast') {
        if (mode.multi > 1) { mode.picked.push(u.id); msg(`${esc(u.name)} picked (${mode.picked.length}/${mode.multi}).`); if (mode.picked.length >= mode.multi) return cast(me, mode.picked); renderBars(); return; }
        return cast(me, [u.id]);
      }
      if (mode.k === 'channel') return act('channel', { mode: mode.m, target: u.id });
      if (mode.k === 'spiritual') return roll20(me, 'Spiritual Weapon', () => act('spiritual', { target: u.id }));
    }
    if (mode && mode.point) {
      if (mode.k === 'cast') return cast(me, [], p);
      if (mode.k === 'breath') return act('breath', { shape: mode.shape, point: p });
      if (mode.k === 'jaunt') return act('jaunt', { point: p });
    }
    if (!u && (!mode || mode.k === 'move' || true)) { if (reach(me).some(([x, y]) => x === p[0] && y === p[1])) { mode = null; return act('move', { to: p }); } }
    if (mode) { mode = null; renderBars(); draw(); }
  }
  async function roll20(me, label, fn) { await Dice.prompt(`${me.name}: ${label}`, [20]); return fn(); }
  async function doAttack(me, t, reckless) {
    const c = st.party.find(p => p.id === me.pc);
    const opts = { weapon: mode.weapon, target: t.id };
    if (c.cls === 'barbarian' && c.level >= 2 && !me.act && confirmReckless()) opts.reckless = true;
    if (c.species === 'goliath' && ['fire', 'frost', 'hill'].includes((c.species_opt || {}).giant) && (c.uses || {}).giant) opts.giant = confirm(`Use your giant boon on this attack if it hits? (${c.uses.giant} left)`);
    const name = mode.name; mode = null;
    await Dice.prompt(`${me.name} attacks ${t.name} with ${name}`, [20]);
    act('attack', opts, true);
  }
  function confirmReckless() { return confirm('Attack recklessly? Advantage on your Strength attacks this turn, but attacks against you have advantage until your next turn.'); }
  async function cast(me, targets, point) {
    const m = mode; mode = null;
    const x = S.srd.spells[m.spell];
    if (x.fx === 'attack') await Dice.prompt(`${me.name} casts ${x.name}`, [20]);
    else sfx('spell');
    act('cast', { spell: m.spell, slot: m.slot, targets, point }, x.fx === 'attack');
  }
  let initWait = {}, initDone = {};
  async function rollInit(cid) { const iu = C && C.units.find(x => x.pc === cid); if (initWait[cid] || initDone[cid] || !iu || iu.init != null) return; initWait[cid] = true; $$('[data-init="' + cid + '"]').forEach(b => b.disabled = true); try { await Dice.prompt('Roll initiative!', [20], diceFor(cid)); initDone[cid] = true; await act('init', { cid }, true); } finally { initWait[cid] = false; } }
  async function needRoll() { const n = C.need; await Dice.prompt(n.kind === 'death' ? 'Death saving throw' : `${n.label}: ${S.srd.abil_name[n.abil]} save`, [20]); act('roll', {}, true); }
  async function act(a, data, tapped) {
    busy = true; draw();
    try { await api('table/combat', { table: TB.id, act: a, data }); }
    catch (e) { toast(e.message, true); if (tapped) Dice.hide(200); }
    busy = false; mode = null;
    renderBars(); draw();
  }
  function autoPrompts() { }
  function flyBonus(u, v, label) { if (u && u.pc && window.SheetDock) SheetDock.fly(u.pc, 'atk', sgn(v), label); }
  // ---- events from the server, animated in order
  async function move(id, path, tele) {
    const v = vis[id] || (vis[id] = {}); v.moving = true;
    if (use3d) { await Battle3D.walk(id, path, tele); const end = path[path.length - 1]; v.x = end[0]; v.y = end[1]; v.moving = false; draw(); return; }
    if (tele) { sfx('spell'); v.x = path[path.length - 1][0]; v.y = path[path.length - 1][1]; draw(); await sleep(250); v.moving = false; return; }
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1], [x1, y1] = path[i];
      const n = Q.fast ? 2 : 6;
      for (let k = 1; k <= n; k++) { v.x = x0 + (x1 - x0) * k / n; v.y = y0 + (y1 - y0) * k / n; draw(); await sleep(16); }
    }
    v.moving = false;
  }
  async function event(e) {
    if (!on) { logEvent(e, true); if (e.t === 'c_start') { banner('Battle!'); sfx('hit'); } return; }
    const u = e.u ? unit(e.u) : null, nm = u ? u.name : '';
    switch (e.t) {
      case 'c_init_foes': msg(e.rolls.map(r => `${esc(r.name)} ${r.total}`).join(' · ')); return;
      case 'c_init': { const iu = C.units.find(x => x.name === e.name && x.pc); await Dice.d20(e, `${e.name}: initiative`, `🎲 ${e.d20.v} ${sgn(e.mod)} DEX = <b>${e.total}</b>`, { quick: true, small: true, color: iu ? diceFor(iu.pc) : 'd20' }); msg(`🎲 ${esc(e.name)} initiative ${e.total}`); return; }
      case 'c_order': banner('Round 1'); return;
      case 'c_round': msg(`<b>— Round ${e.round} —</b>`); return;
      case 'c_turn': { if (u) { const was = C.turn; C.turn = e.u; renderBars(); draw(); if (use3d) Battle3D.setTurn(e.u); if (mine(u)) { sfx('turn'); banner('Your turn: ' + u.name.split(' ')[0]); await sleep(Q.fast ? 200 : 700); } else await sleep(Q.fast ? 60 : 220); } return; }
      case 'c_move': await move(e.u, e.path, e.teleport); if (e.push) pop(e.u, 'pushed!', '#fff'); return;
      case 'c_attack': {
        const t = unit(e.target), self = mine(u), hero = u && u.pc;
        const kind = e.spell ? 'spell' : e.ranged ? (e.thrown ? 'thrown' : 'ranged') : 'melee';
        const col = use3d ? Battle3D.elementOf(e.dtype, (e.spell && C.lastSpell) || '') : '';
        const anim = use3d ? Battle3D.attack(e.u, e.target, kind, { wid: e.wid, col }) : null;
        const parts = (e.parts || [{ n: hero ? 'bonus' : 'attack', v: e.mod }]).filter(p => p.v);
        const extra = (e.extra || []).map(x => ` <span class="rb">${sgn(x.roll.total)} ${esc(x.name)}</span>`).join('');
        const verdict = e.crit ? '<span class="ok big">CRITICAL HIT!</span>' : e.d20.v === 1 ? '<span class="no big">FUMBLE!</span>' : e.hit ? '<span class="ok big">HIT</span>' : '<span class="no big">MISS</span>';
        const res = `<span class="rd">🎲 ${e.d20.v}</span> ${parts.map(p => `<span class="rb">${sgn(p.v)} ${esc(p.n)}</span>`).join('')}${extra} = <b class="rt">${e.total}</b> vs AC ${e.ac} ${verdict}`;
        flyBonus(u, parts.reduce((a, p) => a + p.v, 0), e.weapon);
        await Promise.all([Dice.d20(e, `${esc(nm)} → ${esc(t ? t.name : '')}: ${esc(e.weapon)}${e.adv > 0 ? ' <span class="ok">▲ adv</span>' : e.adv < 0 ? ' <span class="no">▼ dis</span>' : ''}`, res, { quick: !self, color: hero ? diceFor(u.pc) : 'mon', small: true, quiet: !self && !e.crit, hold: 900 }), anim]);
        if (e.hit) {
          sfx('hit');
          if (use3d) { Battle3D.react(e.target, 'hit', { crit: e.crit, col: col || '#ffe8a0' }); C.lastHit = { id: e.target, at: performance.now() }; }
          if (e.crit) { use3d ? Battle3D.banner('CRITICAL HIT!', 'crit') : banner('CRITICAL HIT!'); }
          if (e.dmg && e.dmg.length) {
            const total = e.dmg.reduce((a, r) => a + r.roll.total + (r.mod || 0), 0);
            const txt = e.dmg.map(r => `<span class="rb">${esc(r.name)}: ${(r.roll.dice || []).map(d => `<span class="rd small">${d.v}</span>`).join('')}${r.mod ? ' ' + sgn(r.mod) : ''}</span>`).join(' + ') + ` = <b class="rt">${Math.max(1, total)}</b> ${esc(e.dtype || '')}${e.crit ? ' <span class="ok">(dice doubled)</span>' : ''}`;
            await Dice.damage({ dice: e.dmg.flatMap(r => r.roll.dice || []) }, `💥 ${esc(e.weapon)} damage`, txt, hero ? diceFor(u.pc) : 'dmg', { quick: true, quiet: true, hold: 900 });
          }
        } else {
          sfx('miss'); pop(e.target, e.d20.v === 1 ? 'fumble!' : 'miss', '#ddd');
          if (use3d) Battle3D.react(e.target, 'miss');
        }
        msg(`${e.spell ? '✨' : '⚔'} ${esc(nm)} → ${esc(t ? t.name : '')}: ${esc(e.weapon)} <b>${e.total}</b> <span class="tiny">(🎲${e.d20.v} ${parts.map(p => sgn(p.v) + ' ' + esc(p.n)).join(' ')})</span> vs AC ${e.ac} ${e.crit ? '<b class="ok">CRIT!</b>' : e.hit ? '<span class="ok">hit</span>' : '<span class="no">miss</span>'}${e.why && e.why.length ? ' <i class="tiny">(' + esc(e.why.join(', ')) + ')</i>' : ''}`);
        return; }
      case 'c_dmg': { const t = unit(e.u); if (t) { if (t.pc) { t.hp = e.hp; } else { t.bar = e.status === 'unhurt' ? 1 : e.status === 'hurt' ? .7 : e.status === 'bloodied' ? .4 : e.status === 'near death' ? .15 : 0; } }
        pop(e.u, e.amount ? '-' + e.amount : '0', e.crit ? '#ffd77a' : '#ff6a5a', e.crit || e.amount >= 10); draw();
        if (use3d && e.amount && !(C.lastHit && C.lastHit.id === e.u && performance.now() - C.lastHit.at < 2500)) Battle3D.react(e.u, 'hit', { col: '#ffb070' });
        msg(`💥 ${esc(t ? t.name : '')} takes ${e.amount}${e.status ? ' (' + e.status + ')' : e.hp != null ? ' (HP ' + e.hp + '/' + e.max + ')' : ''}${e.down ? ' <b>DOWN!</b>' : ''}`);
        await sleep(Q.fast ? 80 : 350); return; }
      case 'c_heal': { const t = unit(e.u); if (t && e.hp != null) t.hp = e.hp; sfx('heal'); if (use3d) Battle3D.react(e.u, 'heal'); if (e.roll && e.roll.dice && e.roll.dice.length) await Dice.damage(e.roll, e.label || 'Healing', `+${e.amount}`, 'heal', { quick: true, quiet: true, hold: 500 }); pop(e.u, '+' + e.amount + (e.temp ? ' temp' : ''), '#7fe07a'); draw(); msg(`💚 ${esc(t ? t.name : '')} ${e.label ? '(' + esc(e.label) + ') ' : ''}+${e.amount}`); return; }
      case 'c_save': case 'c_check': { const t = unit(e.u); const self = mine(t); await Dice.d20(e, `${t ? t.name : ''}: ${e.label}`, `${e.total} vs DC ${e.dc}: <span class="${e.success ? 'ok' : 'no'}">${e.success ? 'SUCCESS' : 'FAIL'}</span>`, { quick: true, color: t && t.side === 'foe' ? 'mon' : t && t.pc ? diceFor(t.pc) : 'd20b', small: true, quiet: !self, hold: 500 }); msg(`🎲 ${esc(t ? t.name : '')} ${esc(e.label)}: ${e.total} vs ${e.dc} ${e.success ? '<span class="ok">✓</span>' : '<span class="no">✗</span>'}`); return; }
      case 'c_roll': { await Dice.damage(e.roll, `${nm ? nm + ': ' : ''}${e.label}`, `<b>${e.roll.total}</b>`, 'dmg', { quick: true, quiet: true, hold: 500 }); msg(`🎲 ${esc(e.label)}: ${e.roll.total}`); return; }
      case 'c_spell': {
        C.lastSpell = e.spell;
        const sp = S.srd.spells[e.spell] || {};
        if (use3d && sp.fx !== 'attack' && u) {
          const col = Battle3D.elementOf('', e.spell);
          const tg = (e.targets || []).filter(id => id !== e.u);
          if (sp.fx === 'darts' || (tg.length && ['save', 'mark'].includes(sp.fx))) await Promise.all(tg.slice(0, 4).map((id, i) => sleep(i * 120).then(() => Battle3D.attack(e.u, id, 'spell', { col })).catch(() => { })));
          else { await Battle3D.attack(e.u, (e.targets || [e.u])[0] || e.u, 'spell', { col }).catch(() => { }); (e.targets || []).forEach(id => Battle3D.react(id, sp.fx === 'heal' ? 'heal' : 'buff', { col })); }
        }
        sfx('spell'); msg(`✨ ${esc(nm)} casts <b>${esc(e.name)}</b>${e.slot ? ' (level ' + e.slot + ' slot)' : ''}`); const t = e.targets && e.targets[0]; if (t) pop(t, '✨', '#c9a0ff'); await sleep(250); return; }
      case 'c_area': if (use3d) { Battle3D.blast(e.squares, Battle3D.elementOf(e.dtype || '', C.lastSpell || '')); await sleep(Q.fast ? 150 : 600); return; } flash = { sq: e.squares, col: 'rgba(255,140,40,.45)' }; draw(); await sleep(Q.fast ? 150 : 600); flash = null; draw(); return;
      case 'c_cond': { const t = unit(e.u); if (t) { if (e.on && !t.conds.includes(e.cond)) t.conds.push(e.cond); if (!e.on) t.conds = t.conds.filter(c => c !== e.cond); } pop(e.u, (e.on ? '' : 'no longer ') + e.cond, '#9fd0ff'); draw(); msg(`${esc(t ? t.name : '')} ${e.on ? 'is' : 'is no longer'} <b>${esc(e.cond)}</b>`); await sleep(150); return; }
      case 'c_down': { const t = unit(e.u); if (t) { t.alive = t.pc ? t.alive : false; t.up = false; } sfx('down'); if (use3d) { Battle3D.react(e.u, t && t.pc ? 'down' : 'death'); if (t && !t.pc) Battle3D.banner('☠ ' + esc(e.name) + ' defeated!', 'ko'); } draw(); msg(`☠ <b>${esc(e.name)}</b> is defeated!`); await sleep(300); return; }
      case 'c_flee': case 'c_yield': { const t = unit(e.u); if (use3d) Battle3D.react(e.u, e.t === 'c_yield' ? 'yield' : 'flee'); if (t) t.fled = true; draw(); msg(`🏃 ${esc(e.name)} ${e.t === 'c_yield' ? 'surrenders!' : 'runs away!'}`); return; }
      case 'c_death': { const t = unit(e.u); const self = mine(t); await Dice.d20(e, `${t ? t.name : ''}: death save`, `${e.d20.v}: ${{ success: 'success', fail: 'failure', crit: 'NATURAL 20, back on your feet!', fumble: 'natural 1: two failures' }[e.result]} (✓${e.s} ✗${e.f})`, { quick: !self, small: true }); msg(`💀 ${esc(t ? t.name : '')} death save: ${e.result}${e.stable ? ', stable' : ''}${e.dead ? ', <b>dead</b>' : ''}`); return; }
      case 'c_text': msg(esc(e.text)); await sleep(Q.fast ? 30 : 150); return;
      case 'c_end': if (use3d && e.result === 'won') C.units.filter(x => x.pc && x.up).forEach(x => Battle3D.react(x.id, 'cheer')); if (use3d) Battle3D.banner({ won: '⚔ Victory!', lost: '☠ Defeat…', peace: '🕊 Peace', fled: '🏃 Escaped!' }[e.result] || '', 'end'); msg(`<b>${{ won: 'Victory!', lost: 'Defeat', peace: 'Peace', fled: 'Escaped' }[e.result] || ''}</b> ${e.xp ? '+' + e.xp + ' XP' : ''}`); return;
      case 'c_start': logEvent(e, true); banner('Battle!'); return;
    }
  }
  return { enter, leave, event, active: () => on, tap: (x, y) => tapCell([x, y], {}), get is3d() { return use3d; } };
})();
