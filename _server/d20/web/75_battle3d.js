// =====================================================================================================  3D BATTLES
// The battle grid as a little painted diorama: ground painted per terrain, props on the blocked and rough squares, a
// landscape (or room) around the grid, hero figures from their sheets, monster models, projectiles, spell effects,
// floating numbers and a camera you can turn. The rules stay on the server; Combat (8_combat.js) drives this.
const Battle3D = (() => {
  let T = null, R = null, scene = null, cam = null, wrap = null, cv = null, over = null, raf = 0, on = false, C = null, ST = null;
  let last = 0, time = 0, units = {}, groundY = 0, hlGroup = null, gridLines = null, waterMats = [], fires = [], flyers = [], parts = [], pops = [];
  let perf = { n: 0, sum: 0, low: false }, shake = 0, slow = 1, slowT = 0, sunL = null, OX = 0, OZ = 0, W = 0, H = 0, seed = 1, theme = null;
  let stage = null, bubbles = {}, rainPts = null, spots = {}, spotGroup = null;
  const view = { yaw: 0, pitch: .92, dist: 14, tx: 0, tz: 0, want: { yaw: 0, pitch: .92, dist: 14, tx: 0, tz: 0 }, follow: true };
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rng = s => { let h = s | 0; return () => { h = Math.imul(h ^ h >>> 15, 2246822507) + 0x9e3779b9 | 0; h = Math.imul(h ^ h >>> 13, 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
  const SC = .8;    // figures are chunky tabletop miniatures: a hero stands about 1.4 squares tall
  const SIZE = { tiny: .5, small: .78, medium: 1, large: 1.75, huge: 2.5, gargantuan: 3.4 };
  const cellPos = (x, y) => [x - W / 2 + .5, y - H / 2 + .5];

  // ---- looks per terrain: sky top/horizon, fog, sun colour/strength/height, ambient, ground palette, outdoor?
  const THEMES = {
    forest: { sky: ['#5f8fc4', '#f2d9a0'], fog: '#b8c79a', fogN: 18, sun: ['#ffe0a0', 2.6, .9], amb: ['#cfe6ff', '#3a4a22', 1.1], g: ['#4b6b2e', '#3c5a24', '#6a8a3a', '#2d4a1c'], out: true },
    open: { sky: ['#4f8fd8', '#e8f0e0'], fog: '#cfe0c8', fogN: 26, sun: ['#fff4d8', 2.8, 1.1], amb: ['#d8ecff', '#4a5a2a', 1.15], g: ['#6a8f3a', '#5b7f32', '#86a548', '#4a6a2a'], out: true },
    village: { sky: ['#5a92d2', '#f4e6c8'], fog: '#d8dcc0', fogN: 24, sun: ['#fff0c8', 2.7, 1], amb: ['#d8ecff', '#4a5a2a', 1.1], g: ['#62853a', '#557a33', '#7e9e48', '#4a6a2a'], out: true },
    road: { sky: ['#6a9ad8', '#f6e2bc'], fog: '#e0d6b8', fogN: 24, sun: ['#ffe8b8', 2.7, .95], amb: ['#d8ecff', '#5a4a2a', 1.1], g: ['#6f8a3c', '#5f7c34', '#8aa04a', '#4f6a2c'], out: true },
    river: { sky: ['#4a8ad4', '#e6f2ee'], fog: '#c8dcd8', fogN: 24, sun: ['#fff4dc', 2.6, 1.05], amb: ['#d0ecff', '#3a5a3a', 1.15], g: ['#5a843a', '#4c7432', '#78a04a', '#3f6229'], out: true },
    camp: { sky: ['#3a4a7a', '#f0a060'], fog: '#c89070', fogN: 20, sun: ['#ffb070', 2.3, .45], amb: ['#ffd0a0', '#3a2a1a', .95], g: ['#6b6a3a', '#5e5a32', '#7e7a44', '#4a4426'], out: true },
    marsh: { sky: ['#5a6a6a', '#b8c4a8'], fog: '#8a9a80', fogN: 10, sun: ['#e8f0d0', 1.6, .7], amb: ['#c0d0c0', '#2a3a2a', 1.1], g: ['#4a5a32', '#3e4e2a', '#5a6a3a', '#33402a'], out: true, mist: true },
    ruin: { sky: ['#6a7a8e', '#d0d4d0'], fog: '#a8acaa', fogN: 18, sun: ['#f0f0e8', 2.1, .85], amb: ['#d0d8e0', '#4a4a40', 1.15], g: ['#6a7048', '#5e6440', '#808060', '#4f5236'], out: true, stones: true },
    interior: { sky: ['#1a120a', '#2a1a10'], fog: '#1a120a', fogN: 12, sun: ['#ffd09a', 1.6, 1.6], amb: ['#ffe2bc', '#4a3020', 1.35], g: ['#7a5230', '#6a4628', '#8a6038', '#5a3a20'], out: false, walls: 'wood' },
    chapel: { sky: ['#14141e', '#22202a'], fog: '#1a1a24', fogN: 12, sun: ['#c8d8ff', 1.4, 1.6], amb: ['#d0d8ff', '#3a3a44', 1.25], g: ['#77736a', '#6a665e', '#86827a', '#5a564e'], out: false, walls: 'stone' },
    cave: { sky: ['#0c0a08', '#16120e'], fog: '#100c0a', fogN: 11, sun: ['#8ab0ff', .9, 1.6], amb: ['#b8c8e0', '#2a2018', 1.1], g: ['#4a4038', '#3f3630', '#5a5046', '#2f2822'], out: false, walls: 'rock' },
  };

  // ---- painting the ground
  function paintGround(sz, px) {
    const c = document.createElement('canvas'); c.width = c.height = px; const x = c.getContext('2d'), r = rng(seed * 31 + 7);
    const k = px / sz, th = theme, g = th.g, terr = C.grid.terrain;
    const toPx = (wx, wz) => [(wx + sz / 2) * k, (wz + sz / 2) * k];
    x.fillStyle = g[0]; x.fillRect(0, 0, px, px);
    // big soft colour patches
    for (let i = 0; i < 70; i++) { const cx = r() * px, cy = r() * px, rad = (40 + r() * 160) * px / 1024; const gr = x.createRadialGradient(cx, cy, 1, cx, cy, rad); gr.addColorStop(0, g[1 + (i % 3)] + 'aa'); gr.addColorStop(1, g[1 + (i % 3)] + '00'); x.fillStyle = gr; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); }
    if (terr === 'interior') {   // planks
      const pw = k * .5; for (let yy = 0; yy < px; yy += pw) { const off = r() * 300; for (let xx = -off; xx < px; xx += k * (2 + r() * 2)) { x.fillStyle = Fig.shade(g[(r() * 3 | 0)], .85 + r() * .3); const L = k * (2 + r() * 2); x.fillRect(xx, yy, L - 2, pw - 2); x.fillStyle = 'rgba(30,15,5,.25)'; for (let q = 0; q < 4; q++) x.fillRect(xx + r() * L, yy + r() * pw, 1 + r() * L * .3, 1); x.fillStyle = 'rgba(20,10,0,.55)'; x.fillRect(xx + 3, yy + pw * .5, 2, 2); } }
    } else if (terr === 'chapel' || terr === 'ruin') {   // flagstones
      const fs = k * .75; for (let yy = 0; yy < px; yy += fs) for (let xx = (yy / fs % 2) * fs * .5; xx < px; xx += fs) { if (terr === 'ruin' && r() < .45) continue; x.fillStyle = Fig.shade(terr === 'ruin' ? '#8a8676' : g[r() * 3 | 0], .8 + r() * .35); x.fillRect(xx + 2, yy + 2, fs - 4, fs - 4); x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 2; x.strokeRect(xx + 2, yy + 2, fs - 4, fs - 4); if (r() < .3) { x.beginPath(); x.moveTo(xx + r() * fs, yy); x.lineTo(xx + r() * fs, yy + fs); x.stroke(); } }
    } else if (terr === 'cave') {
      for (let i = 0; i < 900; i++) { x.fillStyle = Fig.shade(g[r() * 4 | 0], .7 + r() * .5); const s = (4 + r() * 22) * px / 1024; x.beginPath(); x.ellipse(r() * px, r() * px, s, s * (.5 + r() * .5), r() * 3, 0, 7); x.fill(); }
    }
    if (th.out) {   // grass and soil strokes
      for (let i = 0; i < 9000; i++) { const cx = r() * px, cy = r() * px; x.strokeStyle = Fig.shade(g[r() * 4 | 0], .75 + r() * .6); x.globalAlpha = .55; x.lineWidth = (1 + r() * 2) * px / 2048; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + (r() - .5) * 6, cy - (4 + r() * 9) * px / 2048); x.stroke(); }
      x.globalAlpha = 1;
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${r() < .5 ? '90,70,40' : '40,30,15'},${.12 + r() * .15})`; const s = (3 + r() * 14) * px / 2048; x.beginPath(); x.ellipse(r() * px, r() * px, s, s * .6, r() * 3, 0, 7); x.fill(); }
      if (['open', 'village', 'forest', 'river'].includes(terr)) for (let i = 0; i < 380; i++) { x.fillStyle = ['#f4f0e0', '#ffd84a', '#e86a8a', '#b88aff', '#ffffff'][r() * 5 | 0]; x.beginPath(); x.arc(r() * px, r() * px, (1.4 + r() * 1.6) * px / 2048, 0, 7); x.fill(); }
      if (terr === 'forest') for (let i = 0; i < 600; i++) { x.fillStyle = ['#8a5a22', '#a86a2a', '#6a4a1a', '#b8842a'][r() * 4 | 0]; x.save(); x.translate(r() * px, r() * px); x.rotate(r() * 6); x.beginPath(); x.ellipse(0, 0, 4 * px / 2048, 2 * px / 2048, 0, 0, 7); x.fill(); x.restore(); }
    }
    if (terr === 'road' || terr === 'village' || terr === 'camp') {   // a dirt path through the middle and beyond
      const vert = W < H; x.lineCap = 'round';
      [[k * 1.5, '#8a7650'], [k * 1.1, '#9a8660'], [k * .4, '#a89470']].forEach(([w, col], i) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); for (let t = -sz / 2; t <= sz / 2; t += .5) { const off = Math.sin(t * .35 + seed) * 1.2; const [a, b] = vert ? toPx(off, t) : toPx(t, off); if (t === -sz / 2) x.moveTo(a, b); else x.lineTo(a, b); } x.stroke(); });
      for (let i = 0; i < 400; i++) { const t = (r() - .5) * sz, off = Math.sin(t * .35 + seed) * 1.2 + (r() - .5) * 1.2; const [a, b] = vert ? toPx(off, t) : toPx(t, off); x.fillStyle = `rgba(60,45,25,${.2 + r() * .3})`; x.beginPath(); x.arc(a, b, (1 + r() * 3) * px / 2048, 0, 7); x.fill(); }
    }
    if (terr === 'marsh') for (let i = 0; i < 40; i++) { const cx = r() * px, cy = r() * px, s = (20 + r() * 70) * px / 1024; const gr = x.createRadialGradient(cx, cy, 1, cx, cy, s); gr.addColorStop(0, 'rgba(40,55,45,.85)'); gr.addColorStop(.7, 'rgba(50,70,50,.5)'); gr.addColorStop(1, 'rgba(50,70,50,0)'); x.fillStyle = gr; x.fillRect(cx - s, cy - s, s * 2, s * 2); }
    // the grid's own tiles: mud banks under water, darker earth under rough
    for (const [key, t] of Object.entries(C.grid.tiles)) {
      const [i, j] = key.split(',').map(Number), [wx, wz] = cellPos(i, j), [a, b] = toPx(wx - .5, wz - .5);
      if (t === 'water') { x.fillStyle = '#4a3a24'; x.beginPath(); x.ellipse(a + k / 2, b + k / 2, k * .75, k * .75, 0, 0, 7); x.fill(); }
      if (t === 'rough' && th.out) { x.fillStyle = 'rgba(40,30,15,.35)'; x.beginPath(); x.ellipse(a + k / 2, b + k / 2, k * .55, k * .5, 0, 0, 7); x.fill(); }
    }
    // a soft darker frame round the play area so the grid reads clearly
    const [ga, gb] = toPx(-W / 2, -H / 2);
    x.strokeStyle = 'rgba(20,12,5,.35)'; x.lineWidth = k * .12; x.strokeRect(ga, gb, W * k, H * k);
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = R.capabilities.getMaxAnisotropy(); return tx;
  }

  // ---- props (all on a 1-square footprint unless said)
  const tm = (col, o) => Fig.toon(col, o);
  function tree(r, kind) {
    const g = new T.Group(), s = .8 + r() * .5;
    const tr = Fig.M(new T.CylinderGeometry(.09 * s, .14 * s, 1.1 * s, 7), tm('#5a3a20'), .012); tr.position.y = .55 * s; g.add(tr);
    if (kind === 'pine') for (let i = 0; i < 4; i++) { const c = Fig.M(new T.ConeGeometry((.75 - i * .15) * s, .9 * s, 8), tm(Fig.shade('#2f5a2e', .85 + r() * .3)), .014); c.position.y = (1.0 + i * .45) * s; c.rotation.y = r() * 3; g.add(c); }
    else if (kind === 'dead') { for (let i = 0; i < 4; i++) { const b = Fig.M(new T.CylinderGeometry(.02, .05, .7 * s, 5), tm('#4a3a2a'), .008); b.position.set((r() - .5) * .3, (1 + r() * .4) * s, (r() - .5) * .3); b.rotation.set((r() - .5) * 1.6, 0, (r() - .5) * 1.6); g.add(b); } }
    else for (let i = 0; i < 5; i++) { const b = Fig.M(new T.IcosahedronGeometry((.42 + r() * .22) * s, 1), tm(Fig.shade(C.grid.terrain === 'camp' ? '#6a7a2e' : '#3f7a34', .8 + r() * .35), { flatShading: true }), .014); b.position.set((r() - .5) * .6 * s, (1.25 + r() * .55) * s, (r() - .5) * .6 * s); g.add(b); }
    g.rotation.y = r() * 6; return g;
  }
  function rock(r, big) { const geo = new T.DodecahedronGeometry(.4, 1); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const f = .75 + r() * .45; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * .8, p.getZ(i) * f); } geo.computeVertexNormals(); const m = Fig.M(geo, tm(Fig.shade('#8a8478', .75 + r() * .35), { flatShading: true }), .012); m.scale.setScalar(big ? 1.1 : .6); m.position.y = .2; m.rotation.set(r(), r() * 6, r()); return m; }
  function bush(r) { const g = new T.Group(); for (let i = 0; i < 4; i++) { const b = Fig.M(new T.IcosahedronGeometry(.22 + r() * .12, 1), tm(Fig.shade('#4a7a34', .8 + r() * .4), { flatShading: true }), .01); b.position.set((r() - .5) * .5, .2 + r() * .15, (r() - .5) * .5); g.add(b); } return g; }
  function crate(r) { const tex = Fig.patternTex('wood', '#9a6a38'); const m = Fig.M(new T.BoxGeometry(.6, .55, .6), Fig.texMat(tex), .012); m.position.y = .28; m.rotation.y = r() * .5; const g = new T.Group(); g.add(m); [[-1], [1]].forEach(([s]) => { const b = Fig.box(.62, .06, .06, tm('#5a3a1a'), 0); b.position.set(0, .28 + s * .2, .31); g.add(b); }); return g; }
  function barrel() { const g = new T.Group(); const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new T.Vector2(.24 + Math.sin(t * Math.PI) * .05, t * .7)); } const b = Fig.M(new T.LatheGeometry(pts, 14), Fig.texMat(Fig.patternTex('wood', '#8a5a2a')), .012); g.add(b); [.12, .58].forEach(y => { const h = new T.Mesh(new T.TorusGeometry(.27, .018, 5, 16), Fig.metal('#555', .5)); h.rotation.x = Math.PI / 2; h.position.y = y; g.add(h); }); return g; }
  function pew(r) { const g = new T.Group(); const s = Fig.box(.9, .06, .32, tm('#6a4424'), .01); s.position.y = .32; g.add(s); const bk = Fig.box(.9, .45, .05, tm('#5a3a1e'), .01); bk.position.set(0, .55, -.15); g.add(bk); [-.4, .4].forEach(xx => { const l = Fig.box(.05, .32, .3, tm('#4a2e16'), .006); l.position.set(xx, .16, 0); g.add(l); }); g.rotation.y = r() < .5 ? 0 : Math.PI; return g; }
  function pillar(r, broken) { const g = new T.Group(); const h = broken ? .6 + r() * 1.1 : 2.6; const c = Fig.M(new T.CylinderGeometry(.26, .3, h, 12), tm('#9a958a'), .014); c.position.y = h / 2; g.add(c); const base = Fig.box(.7, .18, .7, tm('#88837a'), .01); base.position.y = .09; g.add(base); if (!broken) { const cap_ = Fig.box(.7, .16, .7, tm('#88837a'), .01); cap_.position.y = h; g.add(cap_); } else for (let i = 0; i < 3; i++) { const ch = rock(r, false); ch.scale.setScalar(.35); ch.position.set((r() - .5) * .8, .1, (r() - .5) * .8); g.add(ch); } return g; }
  function reeds(r) { const g = new T.Group(); for (let i = 0; i < 9; i++) { const h = .5 + r() * .6; const s = Fig.M(new T.CylinderGeometry(.012, .02, h, 4), tm('#7a8a3a'), 0); s.position.set((r() - .5) * .7, h / 2, (r() - .5) * .7); s.rotation.set((r() - .5) * .3, 0, (r() - .5) * .3); g.add(s); if (r() < .5) { const t = Fig.M(new T.CapsuleGeometry(.03, .1, 3, 5), tm('#5a3a1a'), 0); t.position.set(s.position.x, h, s.position.z); g.add(t); } } return g; }
  function stalag(r) { const g = new T.Group(); for (let i = 0; i < 3; i++) { const h = .5 + r() * 1.2; const s = Fig.M(new T.ConeGeometry(.14 + r() * .12, h, 7), tm(Fig.shade('#6a6056', .8 + r() * .3), { flatShading: true }), .01); s.position.set((r() - .5) * .5, h / 2, (r() - .5) * .5); g.add(s); } if (r() < .4) { const m = new T.Mesh(new T.SphereGeometry(.06, 8, 6), new T.MeshBasicMaterial({ color: '#7affd0' })); m.position.set(.25, .1, .2); g.add(m); } return g; }
  function table_(r) { const g = new T.Group(); const top = Fig.box(.9, .07, .6, tm('#7a5028'), .01); top.position.y = .5; g.add(top); [[-.38, -.24], [.38, -.24], [-.38, .24], [.38, .24]].forEach(([a, b]) => { const l = Fig.box(.06, .5, .06, tm('#5a3a1a'), .006); l.position.set(a, .25, b); g.add(l); }); const mug = Fig.cyl(.05, .05, .1, tm('#c8b890'), .005); mug.position.set(.15, .59, .05); g.add(mug); g.rotation.y = r() * .6; return g; }
  function tent(r, col) { const g = new T.Group(); const geo = new T.ConeGeometry(1.1, 1.5, 4, 1, true); const m = Fig.M(geo, tm(col, { side: T.DoubleSide }), .015); m.position.y = .75; m.rotation.y = Math.PI / 4; g.add(m); const pole = Fig.cyl(.03, .03, 1.7, tm('#5a3a1a'), 0); pole.position.y = .85; g.add(pole); return g; }
  function house(r) { const g = new T.Group(); const w = 2 + r(), d = 1.8 + r() * .6, h = 1.4 + r() * .4; const walls = Fig.M(new T.BoxGeometry(w, h, d), tm(['#e8dcc0', '#d8c8a0', '#c8b890'][r() * 3 | 0]), .02); walls.position.y = h / 2; g.add(walls); const roof = Fig.M(new T.CylinderGeometry(.01, d * .8, w + .3, 3, 1), tm(['#8a3a22', '#5a4a3a', '#9a6a2a'][r() * 3 | 0]), .02); roof.rotation.z = Math.PI / 2; roof.position.y = h + .35; roof.scale.set(1, 1, .9); g.add(roof); const door = Fig.box(.4, .7, .05, tm('#5a3a1a'), .005); door.position.set(0, .35, d / 2 + .01); g.add(door); [-.6, .6].forEach(xx => { const wi = new T.Mesh(new T.PlaneGeometry(.3, .3), new T.MeshBasicMaterial({ color: '#ffd890' })); wi.position.set(xx * w / 2, h * .62, d / 2 + .02); g.add(wi); }); return g; }
  function fence(len) { const g = new T.Group(); for (let i = 0; i <= len; i++) { const p = Fig.box(.07, .55, .07, tm('#7a5a32'), .006); p.position.set(i - len / 2, .27, 0); g.add(p); } [.18, .4].forEach(y => { const rl = Fig.box(len, .05, .04, tm('#8a6a3a'), .006); rl.position.y = y; g.add(rl); }); return g; }
  function campfire() { const g = new T.Group(); for (let i = 0; i < 8; i++) { const st = rock(rng(i), false); st.scale.setScalar(.25); const a = i / 8 * 6.28; st.position.set(Math.cos(a) * .38, .08, Math.sin(a) * .38); g.add(st); } for (let i = 0; i < 3; i++) { const l = Fig.cyl(.05, .05, .6, tm('#4a2e16'), .006); l.rotation.z = Math.PI / 2; l.rotation.y = i * 1.05; l.position.y = .08; g.add(l); } addFire(g, 0, .12, 0, 1); return g; }
  function torch(x, y, z, parent) { const t = Fig.cyl(.035, .03, .35, tm('#4a2e16'), .005); t.position.set(x, y, z); parent.add(t); addFire(parent, x, y + .22, z, .45); }
  // fire: additive sprite particles plus a flickering light
  let flameTex = null;
  function addFire(parent, x, y, z, s) {
    if (!flameTex) flameTex = Fig.canvasTex('flame', 64, 64, (c, w) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,220,1)'); gr.addColorStop(.3, 'rgba(255,200,80,.85)'); gr.addColorStop(.7, 'rgba(255,90,20,.35)'); gr.addColorStop(1, 'rgba(255,40,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
    const n = Math.round(26 * s), geo = new T.BufferGeometry(), pos = new Float32Array(n * 3), sd = new Float32Array(n);
    for (let i = 0; i < n; i++) sd[i] = Math.random();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const m = new T.Points(geo, new T.PointsMaterial({ map: flameTex, size: .5 * s, transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: '#ffb060' }));
    m.position.set(x, y, z); m.frustumCulled = false; parent.add(m);
    const L = new T.PointLight('#ff9a40', 2.2 * s, 6 * s + 2, 1.6); L.position.set(x, y + .3, z); parent.add(L);
    fires.push({ pts: m, sd, n, s, L });
  }
  function stepFires(dt) {
    for (const f of fires) {
      const p = f.pts.geometry.attributes.position.array;
      for (let i = 0; i < f.n; i++) { f.sd[i] = (f.sd[i] + dt * (1.1 + (i % 5) * .15)) % 1; const t = f.sd[i]; p[i * 3] = Math.sin(i * 12.9 + time * 3) * .12 * f.s * (1 - t); p[i * 3 + 1] = t * .9 * f.s; p[i * 3 + 2] = Math.cos(i * 7.1 + time * 2.6) * .12 * f.s * (1 - t); }
      f.pts.geometry.attributes.position.needsUpdate = true;
      f.L.intensity = 2.2 * f.s * (.8 + Math.sin(time * 13 + f.s * 9) * .1 + Math.sin(time * 7.3) * .1);
    }
  }
  // water: a gently moving shader on each water square (and out past the edge of the grid)
  function waterMat() {
    const m = new T.ShaderMaterial({ transparent: true, uniforms: { t: { value: 0 }, deep: { value: new T.Color('#2a5a7a') }, light: { value: new T.Color('#7ab8d0') } },
      vertexShader: 'varying vec2 vw; void main(){ vec4 w = modelMatrix * vec4(position,1.); vw = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float t; uniform vec3 deep; uniform vec3 light; varying vec2 vw;
        float n(vec2 p){ return sin(p.x*3.1+t*1.3)*sin(p.y*2.7-t*1.1) + sin((p.x+p.y)*5.3+t*2.)*.5; }
        void main(){ float a = n(vw*1.3); float b = n(vw*3.7+5.); vec3 c = mix(deep, light, .35+.25*a); c += vec3(1.)*smoothstep(.9,1.4,a+b*.6)*.5; gl_FragColor = vec4(c,.88); }` });
    waterMats.push(m); return m;
  }

  // ---- build the whole scene
  function build() {
    const terr = C.grid.terrain || 'open'; theme = Object.assign({}, THEMES[terr] || THEMES.open);
    if (stage && theme.out) {   // the story stage: light it for the time of day and the weather
      if (stage.time === 'night') Object.assign(theme, { sky: ['#070b22', '#26305a'], fog: '#1a2240', sun: ['#9ab8ff', 1.1, .9], amb: ['#8aa0d8', '#1a1a28', .75] });
      if (stage.time === 'dusk' || stage.time === 'dawn') Object.assign(theme, { sky: stage.time === 'dusk' ? ['#33285e', '#f29a5c'] : ['#5a7ab8', '#ffc8a0'], fog: '#b88a78', sun: ['#ffb070', 2.1, .35], amb: ['#ffd0b0', '#3a2a2a', .95] });
      if (/mist|fog/.test(stage.weather || '')) theme.fogN = Math.min(theme.fogN, 8);
    }
    W = C.grid.w; H = C.grid.h; seed = (W * 131 + H * 17 + terr.length * 7 + Object.keys(C.grid.tiles).length * 3) | 0;
    const r = rng(seed);
    scene = new T.Scene();
    scene.fog = new T.Fog(theme.fog, theme.fogN, theme.fogN * 3.2);
    scene.environment = Fig.env(R);
    // sky dome
    const sky = new T.Mesh(new T.SphereGeometry(120, 24, 12), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new T.Color(theme.sky[0]) }, hor: { value: new T.Color(theme.sky[1]) } },
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vp; void main(){ float h = clamp(vp.y,0.,1.); gl_FragColor = vec4(mix(hor, top, pow(h,.55)),1.); }' }));
    scene.add(sky);
    // light
    const hemi = new T.HemisphereLight(theme.amb[0], theme.amb[1], theme.amb[2]); scene.add(hemi);
    sunL = new T.DirectionalLight(theme.sun[0], theme.sun[1]);
    const ang = theme.sun[2]; sunL.position.set(Math.cos(seed) * 8, 10 * Math.sin(ang) + 2, Math.sin(seed) * 8 + 4);
    sunL.castShadow = true; const sh = Math.max(W, H) * .75 + 3;
    Object.assign(sunL.shadow.camera, { left: -sh, right: sh, top: sh, bottom: -sh, near: .5, far: 40 }); sunL.shadow.mapSize.set(2048, 2048); sunL.shadow.bias = -.0006; sunL.shadow.normalBias = .02;
    scene.add(sunL); scene.add(sunL.target);
    // ground
    const out = theme.out, M = out ? 16 : 3, sz = Math.max(W, H) + M * 2;
    const geo = new T.PlaneGeometry(sz, sz, out ? 90 : 4, out ? 90 : 4); geo.rotateX(-Math.PI / 2);
    if (out) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const dx = Math.max(0, Math.abs(x) - W / 2 - 1.2), dz = Math.max(0, Math.abs(z) - H / 2 - 1.2), d = Math.hypot(dx, dz); if (d > 0) p.setY(i, (Math.sin(x * .31 + seed) * Math.cos(z * .27 - seed) + 1.1) * Math.min(1, d / 6) * (terr === 'marsh' ? .4 : 1.6) * Math.min(1, d / 3)); } geo.computeVertexNormals(); }
    const gm = new T.MeshLambertMaterial({ map: paintGround(sz, innerWidth < 900 ? 1536 : 2048) });
    const ground = new T.Mesh(geo, gm); ground.receiveShadow = true; scene.add(ground);
    // grid lines
    const lp = []; for (let i = 0; i <= W; i++) lp.push(i - W / 2, .012, -H / 2, i - W / 2, .012, H / 2); for (let j = 0; j <= H; j++) lp.push(-W / 2, .012, j - H / 2, W / 2, .012, j - H / 2);
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lp, 3));
    gridLines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: out ? '#1a1408' : '#000', transparent: true, opacity: out ? .16 : .22 })); if (!stage) scene.add(gridLines);
    if (stage && out && (stage.time === 'night' || stage.time === 'dusk')) { const r2 = rng(seed + 3); [[-W / 2 - .6, -H / 2 + .5], [W / 2 + .6, -H / 2 + .8], [-W / 2 + 1, H / 2 + .8]].forEach(([x, z]) => { const post = Fig.cyl(.05, .06, 1.6, tm('#3a2a1a'), .008); post.position.set(x, .8, z); scene.add(post); addFire(scene, x, 1.62, z, .4); }); }
    if (stage && /rain|snow/.test(stage.weather || '')) weather(stage.weather);
    // tiles
    const wm = waterMat();
    for (const [key, t] of Object.entries(C.grid.tiles)) {
      const [i, j] = key.split(',').map(Number), [x, z] = cellPos(i, j), rr = rng(seed + i * 977 + j * 131);
      let p = null;
      if (t === 'water') { const q = new T.Mesh(new T.PlaneGeometry(1.02, 1.02), wm); q.rotation.x = -Math.PI / 2; q.position.set(x, .03, z); scene.add(q);
        // carry rivers on past the edge
        [[i === 0, -1, 0], [i === W - 1, 1, 0], [j === 0, 0, -1], [j === H - 1, 0, 1]].forEach(([edge, dx, dz]) => { if (!edge || !out) return; const L = M + 2; const s = new T.Mesh(new T.PlaneGeometry(dx ? L : 1.02, dz ? L : 1.02), wm); s.rotation.x = -Math.PI / 2; s.position.set(x + dx * (L / 2 + .5), .05, z + dz * (L / 2 + .5)); scene.add(s); });
        continue; }
      if (t === 'hx') continue;
      if (t === 'house') { p = house(rr); p.scale.setScalar(.72); p.position.x += .5; p.position.z -= .2; }
      else if (t === 'block') {
        if (terr === 'interior') p = rr() < .5 ? (() => { const g = new T.Group(); [[0, 0], [.2, .05]].forEach(([a, b], n) => { const bb = barrel(); bb.position.set(a - .1, n * .7, b); g.add(bb); }); return g; })() : (() => { const g = new T.Group(); const s = Fig.box(.9, 1.6, .4, tm('#5a3a1e'), .015); s.position.y = .8; g.add(s); for (let k = 0; k < 3; k++) { const sh_ = Fig.box(.86, .04, .38, tm('#7a5028'), 0); sh_.position.set(0, .4 + k * .45, .02); g.add(sh_); for (let q = 0; q < 3; q++) { const bk = Fig.box(.07, .25, .2, tm(['#8a2a2a', '#2a4a8a', '#3a6a3a', '#7a6a2a'][q + k & 3]), 0); bk.position.set(-.3 + q * .12 + rr() * .1, .55 + k * .45, .05); g.add(bk); } } return g; })();
        else if (terr === 'chapel') p = pillar(rr, false);
        else if (terr === 'ruin') p = rr() < .6 ? pillar(rr, true) : rock(rr, true);
        else if (terr === 'cave') p = rr() < .5 ? rock(rr, true) : stalag(rr);
        else if (terr === 'marsh') p = rr() < .5 ? tree(rr, 'dead') : rock(rr, true);
        else if (terr === 'road' || terr === 'village') p = rr() < .4 ? rock(rr, true) : tree(rr, rr() < .5 ? 'oak' : 'pine');
        else p = tree(rr, terr === 'forest' && rr() < .5 ? 'pine' : 'oak');
      } else if (t === 'rough') {
        if (terr === 'interior') p = rr() < .5 ? crate(rr) : table_(rr);
        else if (terr === 'camp') p = rr() < .5 ? crate(rr) : barrel();
        else if (terr === 'chapel') p = pew(rr);
        else if (terr === 'marsh') p = reeds(rr);
        else if (terr === 'ruin') { p = new T.Group(); for (let k = 0; k < 4; k++) { const st = rock(rr, false); st.scale.setScalar(.35 + rr() * .2); st.position.set((rr() - .5) * .6, .05, (rr() - .5) * .6); p.add(st); } }
        else if (terr === 'cave') { p = new T.Group(); for (let k = 0; k < 5; k++) { const st = rock(rr, false); st.scale.setScalar(.25 + rr() * .2); st.position.set((rr() - .5) * .6, 0, (rr() - .5) * .6); p.add(st); } }
        else if (terr === 'river') p = (() => { const g = reeds(rr); const st = rock(rr, false); st.scale.setScalar(.45); g.add(st); return g; })();
        else p = rr() < .7 ? bush(rr) : (() => { const l = Fig.cyl(.15, .17, 1, tm('#5a3a20'), .012); l.rotation.z = Math.PI / 2; l.rotation.y = rr() * 3; l.position.y = .15; const g = new T.Group(); g.add(l); return g; })();
      }
      if (p) { p.position.x += x; p.position.z += z; p.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); scene.add(p); }
    }
    if (out) landscape(r, sz, terr); else room(r, terr);
    if (theme.mist) mist(sz);
    // highlight layer
    hlGroup = new T.Group(); scene.add(hlGroup);
    if (stage && stage.dark) { scene.traverse(o => { if (o.isLight && !o.isPointLight) o.intensity *= .6; }); stage.torch = new T.PointLight('#ffb060', 10, 9, 1.1); stage.torch.position.set(0, 1.8, 0); scene.add(stage.torch); }
    spotGroup = new T.Group(); scene.add(spotGroup);
    frame0();
  }
  function scatterOutside(r, sz, n, make, min = 1.6) {
    for (let k = 0; k < n; k++) {
      let x, z, tries = 0;
      do { x = (r() - .5) * sz * .92; z = (r() - .5) * sz * .92; tries++; } while ((Math.abs(x) < W / 2 + min && Math.abs(z) < H / 2 + min) && tries < 20);
      if (tries >= 20) continue;
      const o = make(); o.position.set(x, groundAt(x, z), z); o.traverse(m => { if (m.isMesh) m.castShadow = true; }); scene.add(o);
    }
  }
  function groundAt(x, z) { const dx = Math.max(0, Math.abs(x) - W / 2 - 1.2), dz = Math.max(0, Math.abs(z) - H / 2 - 1.2), d = Math.hypot(dx, dz); return d > 0 ? (Math.sin(x * .31 + seed) * Math.cos(z * .27 - seed) + 1.1) * Math.min(1, d / 6) * (C.grid.terrain === 'marsh' ? .4 : 1.6) * Math.min(1, d / 3) : 0; }
  function landscape(r, sz, terr) {
    const trees = { forest: 110, open: 26, village: 30, road: 40, river: 46, camp: 40, marsh: 30, ruin: 22 }[terr] || 30;
    scatterOutside(r, sz, trees, () => terr === 'marsh' ? tree(r, r() < .6 ? 'dead' : 'oak') : tree(r, terr === 'forest' || terr === 'camp' ? (r() < .6 ? 'pine' : 'oak') : (r() < .3 ? 'pine' : 'oak')), terr === 'forest' ? 1.4 : 2.2);
    scatterOutside(r, sz, 30, () => rock(r, r() < .3), 1.4);
    scatterOutside(r, sz, 40, () => terr === 'marsh' ? reeds(r) : bush(r), 1.2);
    if (terr === 'village') { [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([a, b], i) => { if (r() < .2) return; const h = house(r); h.position.set(a * (W / 2 + 3.5 + r() * 2) + (b ? (r() - .5) * 6 : 0), 0, b * (H / 2 + 3.5 + r() * 2) + (a ? (r() - .5) * 6 : 0)); h.position.y = groundAt(h.position.x, h.position.z); h.lookAt(0, h.position.y, 0); scene.add(h); }); const f = fence(6); f.position.set(-W / 2 - 1.5, 0, H / 2 + 1.2); scene.add(f); }
    if (terr === 'camp') { [['#8a6a4a', -1, -1], ['#6a5a3a', 1, -1], ['#7a4a3a', -1, 1]].forEach(([col, a, b]) => { const t = tent(r, col); t.position.set(a * (W / 2 + 2), 0, b * (H / 2 + 2)); scene.add(t); }); const cf = campfire(); cf.position.set(W / 2 + 1.6, 0, H / 2 + 1.4); scene.add(cf); }
    if (terr === 'ruin') scatterOutside(r, sz, 14, () => pillar(r, r() < .8), 1.8);
    if (terr === 'road') { const f = fence(5); f.position.set(W / 2 + 2, 0, -H / 2 - 1.5); scene.add(f); }
    // far hills: a ring of painted silhouettes
    const tex = Fig.canvasTex('hills' + terr, 2048, 256, (x, w, h) => { const rr = rng(seed + 5); x.clearRect(0, 0, w, h);
      [[.55, Fig.shade(theme.fog, .78)], [.7, Fig.shade(theme.fog, .62)], [.85, Fig.shade(theme.g[3], .7)]].forEach(([base, col], li) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= w; i += 8) { const y = h * (1 - base) - Math.sin(i * .004 + li * 2 + seed) * h * .18 - Math.sin(i * .013 + li) * h * .06 - (terr === 'forest' || terr === 'camp' ? Math.abs(Math.sin(i * .09 + li)) * h * .06 : 0); x.lineTo(i, h - y); } x.lineTo(w, h); x.fill(); }); });
    const ring = new T.Mesh(new T.CylinderGeometry(sz * .72, sz * .72, 16, 48, 1, true), new T.MeshBasicMaterial({ map: tex, transparent: true, side: T.BackSide, fog: false, depthWrite: false }));
    ring.position.y = 5.5; scene.add(ring);
  }
  function room(r, terr) {
    const wallTex = Fig.canvasTex('wall' + terr, 512, 256, (x, w, h) => { const rr = rng(seed);
      if (terr === 'interior') { for (let i = 0; i < w; i += 32) { x.fillStyle = Fig.shade('#7a5230', .8 + rr() * .3); x.fillRect(i, 0, 30, h); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(i + 30, 0, 2, h); } x.fillStyle = '#4a2e16'; x.fillRect(0, h * .45, w, 12); }
      else if (terr === 'chapel') { for (let y = 0; y < h; y += 28) for (let i = (y / 28 % 2) * 24; i < w; i += 48) { x.fillStyle = Fig.shade('#8a867c', .75 + rr() * .35); x.fillRect(i + 1, y + 1, 46, 26); } }
      else { for (let i = 0; i < 400; i++) { x.fillStyle = Fig.shade('#4a4038', .6 + rr() * .7); x.beginPath(); x.ellipse(rr() * w, rr() * h, 8 + rr() * 30, 6 + rr() * 18, rr() * 3, 0, 7); x.fill(); } } });
    wallTex.wrapS = T.RepeatWrapping;
    const wm = new T.MeshLambertMaterial({ map: wallTex });
    const hgt = terr === 'cave' ? 3.2 : 2.6;
    const mk = (len, x, z, ry) => { const geo = new T.BoxGeometry(len, hgt, .5); const m = new T.Mesh(geo, wm); m.position.set(x, hgt / 2, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m); wallTex.repeat.set(len / 3, 1); return m; };
    mk(W + 2, 0, -H / 2 - .75, 0); mk(H + 2, -W / 2 - .75, 0, Math.PI / 2); mk(H + 2, W / 2 + .75, 0, Math.PI / 2);
    // light from torches and candles (and stained glass in the chapel)
    const ts = Math.max(2, Math.round((W + H) / 5));
    for (let i = 0; i < ts; i++) { const t = (i + .5) / ts; if (i % 2) torch(-W / 2 - .45, 1.4, (t - .5) * H, scene); else torch(W / 2 + .45, 1.4, (t - .5) * H, scene); }
    torch((r() - .5) * W, 1.4, -H / 2 - .45, scene);
    if (terr === 'chapel') for (let i = 0; i < 3; i++) { const win = new T.Mesh(new T.PlaneGeometry(.8, 1.4), new T.MeshBasicMaterial({ map: Fig.canvasTex('glass' + i, 64, 128, (x) => { const cols = ['#c83a3a', '#3a6ac8', '#e8c040', '#3aa85a', '#9a4ac8']; for (let y = 0; y < 128; y += 16) for (let q = 0; q < 64; q += 16) { x.fillStyle = cols[(q / 16 + y / 16 + i) % 5]; x.fillRect(q, y, 15, 15); } x.strokeStyle = '#111'; x.lineWidth = 3; x.strokeRect(0, 0, 64, 128); }) })); win.position.set((i - 1) * W / 3, 1.7, -H / 2 - .49); scene.add(win);
      const beam = new T.Mesh(new T.CylinderGeometry(.35, 1.1, 4, 12, 1, true), new T.MeshBasicMaterial({ color: ['#ff9a9a', '#9ab8ff', '#ffe89a'][i], transparent: true, opacity: .08, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); beam.position.set((i - 1) * W / 3, 1.2, -H / 2 + 1); beam.rotation.x = .55; scene.add(beam); }
    if (terr === 'interior') { const fp = new T.Group(); const st = Fig.box(1.6, 1.2, .6, tm('#7a7066'), .02); st.position.y = .6; fp.add(st); const hole = Fig.box(.9, .6, .1, new T.MeshBasicMaterial({ color: '#1a0a04' }), 0); hole.position.set(0, .4, .31); fp.add(hole); addFire(fp, 0, .2, .3, .8); fp.position.set(0, 0, -H / 2 - .2); scene.add(fp); }
    if (terr === 'cave') for (let i = 0; i < 14; i++) { const s = stalag(r); s.rotation.x = Math.PI; s.position.set((r() - .5) * (W + 1), hgt, -H / 2 - .4 + r() * .2); scene.add(s); }
    // a dark floor beyond the walls
    const back = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshBasicMaterial({ color: theme.fog })); back.rotation.x = -Math.PI / 2; back.position.y = -.02; scene.add(back);
  }
  let mistPts = null;
  function mist(sz) {
    const tex = Fig.canvasTex('mistp', 128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(230,240,230,.5)'); g.addColorStop(1, 'rgba(230,240,230,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
    const n = 90, pos = new Float32Array(n * 3), r = rng(seed + 9);
    for (let i = 0; i < n; i++) { pos[i * 3] = (r() - .5) * sz * .7; pos[i * 3 + 1] = .3 + r() * .6; pos[i * 3 + 2] = (r() - .5) * sz * .7; }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    mistPts = new T.Points(geo, new T.PointsMaterial({ map: tex, size: 4, transparent: true, depthWrite: false, opacity: .55 })); scene.add(mistPts);
  }

  // ---- monsters
  const MON_COL = { red: '#b8352d', blue: '#3f6fb5', green: '#4f8a4a', black: '#3a3a3f', white: '#e8eef2', gold: '#e0b84a', silver: '#b8c2c8', brass: '#c9a14a', bronze: '#a8743b', copper: '#b86a3c' };
  function quadruped(o) {   // wolves, rats, boars, cats, drakes...
    const root = new T.Group(), body = Fig.joint(root, 'body'), j = {}, s = o.scale || 1;
    body.scale.setScalar(s);
    const fur = o.tex ? Fig.texMat(Fig.patternTex('fur', o.col)) : Fig.toon(o.col), dark = Fig.toon(Fig.shade(o.col, .7));
    const L = o.leg || .42, bl = o.len || .55;
    j.hips = Fig.joint(body, 'hips', 0, L + .02, 0);
    const torso = Fig.M(new T.CapsuleGeometry(o.girth || .17, bl, 4, 12), fur, .012); torso.rotation.x = Math.PI / 2; torso.scale.set(1, 1, .95); j.hips.add(torso);
    j.chest = Fig.joint(j.hips, 'chest', 0, .02, bl / 2);
    j.neck = Fig.joint(j.chest, 'neck', 0, .08, .08);
    j.head = Fig.joint(j.neck, 'head', 0, .1, .12);
    const hd = Fig.ball(o.headR || .13, fur, .01, 1, .9, 1.1); j.head.add(hd);
    const sn = Fig.M(new T.ConeGeometry((o.headR || .13) * .62, (o.snout || .22), 8), fur, .008); sn.rotation.x = Math.PI / 2; sn.position.set(0, -.03, (o.headR || .13) + (o.snout || .22) * .35); j.head.add(sn);
    const nose = Fig.ball(.03, Fig.toon('#1a1010'), 0); nose.position.set(0, -.02, (o.headR || .13) + (o.snout || .22) * .82); j.head.add(nose);
    [-1, 1].forEach(sd => {
      const e = new T.Mesh(new T.SphereGeometry(.024, 8, 6), new T.MeshBasicMaterial({ color: o.eye || '#ffd040' })); e.position.set(sd * .07, .04, (o.headR || .13) * .78); j.head.add(e);
      const ear = Fig.M(new T.ConeGeometry(o.earR || .045, o.ear || .12, 5), dark, .006); ear.position.set(sd * .07, (o.headR || .13) * .9, -.01); ear.rotation.z = -sd * .25; j.head.add(ear);
    });
    if (o.horns) [-1, 1].forEach(sd => { const h = Fig.M(new T.ConeGeometry(.035, .22, 6), Fig.toon('#e8dcc0'), .006); h.position.set(sd * .07, .12, -.06); h.rotation.x = -.9; j.head.add(h); });
    if (o.tusks) [-1, 1].forEach(sd => { const t = Fig.M(new T.ConeGeometry(.02, .1, 5), Fig.toon('#f2ecd8'), .004); t.position.set(sd * .06, -.06, .25); t.rotation.x = -2.4; j.head.add(t); });
    const legs = [['FL', .1, bl / 2], ['FR', -.1, bl / 2], ['BL', .1, -bl / 2], ['BR', -.1, -bl / 2]];
    legs.forEach(([n, x, z]) => { const lg = j['lg' + n] = Fig.joint(j.hips, 'lg' + n, x * (o.wide || 1), -.03, z); lg.add(Fig.cap(.05 * (o.legW || 1), L * .45, fur)); const kn = j['kn' + n] = Fig.joint(lg, 'kn' + n, 0, -L * .55, 0); kn.add(Fig.cap(.038 * (o.legW || 1), L * .38, dark)); const paw = Fig.ball(.05 * (o.legW || 1), dark, .006, 1, .6, 1.3); paw.position.set(0, -L * .48, .02); kn.add(paw); });
    j.tail = Fig.joint(j.hips, 'tail', 0, .05, -bl / 2 - .1);
    const tl = o.tail || .35; const tgeo = new T.CapsuleGeometry(o.tailR || .04, tl, 3, 6); tgeo.translate(0, tl / 2, 0); const tm_ = Fig.M(tgeo, o.tailCol ? Fig.toon(o.tailCol) : fur, .006); tm_.rotation.x = -2.1; j.tail.add(tm_);
    if (o.wings) { [-1, 1].forEach(sd => { const w = j['wing' + (sd < 0 ? 'R' : 'L')] = Fig.joint(j.hips, 'wing', sd * .12, .14, .05); const sh = new T.Shape(); sh.moveTo(0, 0); sh.lineTo(sd * .9, .25); sh.lineTo(sd * .75, -.05); sh.lineTo(sd * .55, -.15); sh.lineTo(sd * .3, -.2); sh.lineTo(0, -.1); const m = Fig.M(new T.ShapeGeometry(sh), Fig.toon(Fig.shade(o.col, .75), { side: T.DoubleSide }), .008); m.rotation.x = -Math.PI / 2; w.add(m); }); }
    root.userData.j = j; root.userData.anim = { name: 'idle', t: 0 }; root.userData.anims = Q_ANIMS; root.userData.height = (L + .4) * s;
    return root;
  }
  const Q_ANIMS = {
    idle: { loop: true, f(j, t) { j.hips.position.y = j.hips.userData.y0 + Math.sin(t * 2.4) * .006; j.neck.rotation.x = Math.sin(t * .9) * .08; j.head.rotation.y = Math.sin(t * .6) * .3; j.tail.rotation.y = Math.sin(t * 6) * .45; } },
    walk: { loop: true, f(j, t) { const p = t * 9; ['FL', 'BR'].forEach(n => { j['lg' + n].rotation.x = Math.sin(p) * .55; j['kn' + n].rotation.x = Math.max(0, -Math.sin(p)) * .6; }); ['FR', 'BL'].forEach(n => { j['lg' + n].rotation.x = -Math.sin(p) * .55; j['kn' + n].rotation.x = Math.max(0, Math.sin(p)) * .6; }); j.hips.position.y = j.hips.userData.y0 + Math.abs(Math.cos(p)) * .04; j.tail.rotation.y = Math.sin(p) * .35; if (j.wingL) { j.wingL.rotation.z = Math.sin(t * 20) * .7; j.wingR.rotation.z = -Math.sin(t * 20) * .7; } } },
    melee: { dur: .75, hit: .45, f(j, t, k) { const a = k < .35 ? Math.sin(k / .35 * Math.PI / 2) : k < .5 ? 1 : 1 - (k - .5) / .5; const lunge = k > .3 && k < .6 ? Math.sin((k - .3) / .3 * Math.PI) : 0; j.hips.position.z = lunge * .35 - a * .08; j.hips.rotation.x = -a * .12 + lunge * .2; j.neck.rotation.x = -a * .5 + lunge * .9; j.head.rotation.x = lunge * -.4; ['BL', 'BR'].forEach(n => { j['lg' + n].rotation.x = a * .4; j['kn' + n].rotation.x = a * .5; }); ['FL', 'FR'].forEach(n => j['lg' + n].rotation.x = -lunge * .7); j.tail.rotation.x = a * .4; } },
    hit: { dur: .45, f(j, t, k) { const a = Math.sin(Math.min(1, k * 1.6) * Math.PI) * (1 - k); j.hips.position.z = -.15 * a; j.neck.rotation.x = -.5 * a; j.hips.rotation.z = .2 * a; } },
    dodge: { dur: .5, f(j, t, k) { const a = Math.sin(k * Math.PI); j.hips.position.x = .3 * a; j.hips.position.y = j.hips.userData.y0 + .12 * a; } },
    death: { dur: 1.1, hold: true, f(j, t, k) { const a = Math.min(1, k * 1.4); j.hips.rotation.z = 1.5 * a; j.hips.position.y = j.hips.userData.y0 * (1 - .55 * a); j.neck.rotation.x = .3 * a; ['FL', 'FR', 'BL', 'BR'].forEach(n => j['lg' + n].rotation.x = .3 * a * (n[0] === 'F' ? -1 : 1)); } },
    down: { loop: true, f(j) { j.hips.rotation.z = 1.5; j.hips.position.y = j.hips.userData.y0 * .45; j.neck.rotation.x = .3; } },
  };
  Q_ANIMS.shoot = Q_ANIMS.melee; Q_ANIMS.thrust = Q_ANIMS.melee; Q_ANIMS.cast = Q_ANIMS.melee; Q_ANIMS.cheer = Q_ANIMS.idle; Q_ANIMS.block = Q_ANIMS.hit;
  function flyer(o) {   // stirges, bats, birds, wisps: a body that hovers and darts
    const root = new T.Group(), body = Fig.joint(root, 'body'), j = {};
    body.scale.setScalar(o.scale || 1);
    j.hips = Fig.joint(body, 'hips', 0, o.hover || 1, 0);
    if (o.wisp) {
      const core = new T.Mesh(new T.SphereGeometry(.16, 18, 14), new T.MeshBasicMaterial({ color: '#e8fbff' })); j.hips.add(core);
      const halo = new T.Mesh(new T.SphereGeometry(.34, 18, 14), new T.MeshBasicMaterial({ color: o.col || '#7ad8ff', transparent: true, opacity: .25, blending: T.AdditiveBlending, depthWrite: false })); j.hips.add(halo); j.halo = halo;
      const L = new T.PointLight(o.col || '#7ad8ff', 2.5, 5, 1.6); j.hips.add(L); j.light = L;
    } else {
      const col = Fig.toon(o.col), dk = Fig.toon(Fig.shade(o.col, .65));
      const b = Fig.ball(.16, col, .01, 1, .85, 1.2); j.hips.add(b);
      const hd = Fig.ball(.09, col, .008); hd.position.set(0, .04, .17); j.hips.add(hd);
      [-1, 1].forEach(sd => { const e = new T.Mesh(new T.SphereGeometry(.022, 8, 6), new T.MeshBasicMaterial({ color: '#ff4030' })); e.position.set(sd * .045, .07, .24); j.hips.add(e); });
      if (o.beak) { const p = Fig.M(new T.ConeGeometry(.018, .26, 6), dk, .004); p.rotation.x = Math.PI / 2; p.position.set(0, .02, .36); j.hips.add(p); }
      [-1, 1].forEach(sd => { const w = j[sd < 0 ? 'wingR' : 'wingL'] = Fig.joint(j.hips, 'wing', sd * .1, .06, 0); const sh = new T.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(sd * .3, .25, sd * .55, .05); sh.lineTo(sd * .45, -.08); sh.lineTo(sd * .3, -.02); sh.lineTo(sd * .18, -.12); sh.lineTo(0, -.06); const m = Fig.M(new T.ShapeGeometry(sh), Fig.toon(Fig.shade(o.col, .8), { side: T.DoubleSide }), .006); m.rotation.x = -Math.PI / 2; w.add(m); });
      for (let i = 0; i < 4; i++) { const l = Fig.M(new T.CylinderGeometry(.008, .008, .16, 4), dk, 0); l.position.set((i % 2 ? 1 : -1) * .05, -.14, (i < 2 ? .05 : -.05)); l.rotation.x = .4; j.hips.add(l); }
    }
    root.userData.j = j; root.userData.anim = { name: 'idle', t: 0 }; root.userData.anims = F_ANIMS; root.userData.height = (o.hover || 1) * (o.scale || 1) + .3; root.userData.flyer = true;
    return root;
  }
  const F_ANIMS = {
    idle: { loop: true, f(j, t) { j.hips.position.y = j.hips.userData.y0 + Math.sin(t * 3) * .08; if (j.wingL) { j.wingL.rotation.z = Math.sin(t * 28) * .8; j.wingR.rotation.z = -Math.sin(t * 28) * .8; } if (j.halo) { const s = 1 + Math.sin(t * 5) * .15; j.halo.scale.setScalar(s); j.light.intensity = 2.2 + Math.sin(t * 7) * .6; } } },
    melee: { dur: .7, hit: .45, f(j, t, k) { F_ANIMS.idle.f(j, t); const a = Math.sin(Math.min(1, k * 1.3) * Math.PI); j.hips.position.z = .55 * a; j.hips.position.y -= .25 * a; j.hips.rotation.x = .4 * a; } },
    hit: { dur: .4, f(j, t, k) { F_ANIMS.idle.f(j, t); j.hips.position.z = -.2 * Math.sin(k * Math.PI); j.hips.rotation.z = .6 * Math.sin(k * Math.PI); } },
    death: { dur: 1, hold: true, f(j, t, k) { j.hips.position.y = j.hips.userData.y0 * (1 - k) + .05; j.hips.rotation.z = 2 * k; if (j.halo) { j.halo.scale.setScalar(1 + k * 2); j.halo.material.opacity = .25 * (1 - k); j.light.intensity = 2 * (1 - k); } } },
    down: { loop: true, f(j) { j.hips.position.y = .05; j.hips.rotation.z = 2; if (j.halo) { j.halo.material.opacity = 0; j.light.intensity = 0; } } },
  };
  F_ANIMS.walk = F_ANIMS.idle; F_ANIMS.shoot = F_ANIMS.melee; F_ANIMS.thrust = F_ANIMS.melee; F_ANIMS.cast = F_ANIMS.melee; F_ANIMS.dodge = F_ANIMS.hit; F_ANIMS.block = F_ANIMS.hit; F_ANIMS.cheer = F_ANIMS.idle;
  function blob(o) {   // oozes, elementals, plants, aberrations: a wobbly lump with eyes
    const root = new T.Group(), body = Fig.joint(root, 'body'), j = {};
    body.scale.setScalar(o.scale || 1);
    j.hips = Fig.joint(body, 'hips', 0, .38, 0);
    const mat = o.glow ? new T.MeshStandardMaterial({ color: o.col, emissive: o.col, emissiveIntensity: .6, roughness: .3, transparent: !!o.clear, opacity: o.clear ? .75 : 1 }) : Fig.toon(o.col, o.clear ? { transparent: true, opacity: .72 } : {});
    const b = Fig.M(new T.SphereGeometry(.42, 22, 16), mat, .014); b.scale.set(1, .85, 1); j.hips.add(b); j.blob = b;
    [-1, 1].forEach(sd => { const e = Fig.ball(.07, Fig.toon('#fff'), .005); e.position.set(sd * .14, .12, .36); j.hips.add(e); const p = Fig.ball(.035, Fig.toon('#111'), 0); p.position.set(sd * .14, .12, .42); j.hips.add(p); });
    if (o.leaves) for (let i = 0; i < 7; i++) { const l = Fig.M(new T.ConeGeometry(.08, .35, 4), Fig.toon('#3f8a3a'), .006); const a = i / 7 * 6.28; l.position.set(Math.cos(a) * .3, .32, Math.sin(a) * .3); l.rotation.set(Math.sin(a) * .7, 0, -Math.cos(a) * .7); j.hips.add(l); }
    if (o.tentacles) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; const t = Fig.M(new T.CapsuleGeometry(.04, .4, 3, 6), mat, .006); t.position.set(Math.cos(a) * .32, -.25, Math.sin(a) * .32); t.rotation.set(Math.sin(a) * .9, 0, -Math.cos(a) * .9); j.hips.add(t); }
    if (o.glow) { const L = new T.PointLight(o.col, 1.6, 4, 1.6); L.position.y = .3; j.hips.add(L); }
    root.userData.j = j; root.userData.anim = { name: 'idle', t: 0 }; root.userData.anims = B_ANIMS; root.userData.height = .9 * (o.scale || 1);
    return root;
  }
  const B_ANIMS = {
    idle: { loop: true, f(j, t) { const s = Math.sin(t * 2.6); j.blob.scale.set(1 + s * .05, .85 - s * .05, 1 + s * .05); j.hips.rotation.y = Math.sin(t * .7) * .2; } },
    walk: { loop: true, f(j, t) { const s = Math.abs(Math.sin(t * 7)); j.blob.scale.set(1 - s * .08, .85 + s * .12, 1 - s * .08); j.hips.position.y = j.hips.userData.y0 + s * .12; } },
    melee: { dur: .7, hit: .45, f(j, t, k) { const a = Math.sin(Math.min(1, k * 1.3) * Math.PI); j.hips.position.z = .4 * a; j.blob.scale.set(1 + a * .2, .85 - a * .2, 1.2 + a * .2); } },
    hit: { dur: .4, f(j, t, k) { const a = Math.sin(k * Math.PI); j.blob.scale.set(1.2 * a + (1 - a), .85 - .3 * a, 1); } },
    death: { dur: 1.1, hold: true, f(j, t, k) { j.blob.scale.set(1 + k * .6, .85 * (1 - k * .85), 1 + k * .6); j.hips.position.y = j.hips.userData.y0 * (1 - k * .8); } },
    down: { loop: true, f(j) { j.blob.scale.set(1.6, .13, 1.6); j.hips.position.y = j.hips.userData.y0 * .2; } },
  };
  B_ANIMS.shoot = B_ANIMS.melee; B_ANIMS.thrust = B_ANIMS.melee; B_ANIMS.cast = B_ANIMS.melee; B_ANIMS.dodge = B_ANIMS.hit; B_ANIMS.block = B_ANIMS.hit; B_ANIMS.cheer = B_ANIMS.idle;
  // humanoid monsters reuse the hero rig with a monster's look
  function monsterHumanoid(o) {
    const L = Object.assign({ skin: 0, hair: 0, eyes: 0, cloth: 0, style: 0, beard: 0, mark: 0, cloth2: 5, cloak: 0, hat: 1, build: 2, height: 2, horns: 0, seed: 3 }, o.look || {});
    const rig = Fig.humanoid({ sp: o.sp || 'human', L, skin: o.skin, hair: o.hair || '#2b1b10', eye: o.eye || '#2a2a2a', cloth: o.cloth || '#6b5a3a', cloth2: o.cloth2 || '#3a2f22', hat: L.hat, cls: o.cls || 'fighter', gear: { main: o.main || null, shield: o.shield ? 'shield' : null, off: o.off || null, bow: o.bow || null }, armor: o.armor || null });
    if (o.paint) o.paint(rig);
    Fig.rest(rig.userData.j);
    return rig;
  }
  function monster(u) {
    const id = (u.mid || '').toLowerCase(), type = (u.type || '').toLowerCase(), name = (u.name || '').toLowerCase(), hr = rng(id.length * 77 + (id.charCodeAt(1) || 3));
    const pick = a => a[hr() * a.length | 0];
    let rig;
    if (/goblin|hobgoblin|bugbear|kobold/.test(id)) {
      const boss = /boss|captain|chief/.test(id), big = /bugbear|hobgoblin/.test(id);
      rig = monsterHumanoid({ sp: big ? 'orc' : 'gnome', skin: id.includes('kobold') ? '#a8542a' : big ? '#c8862a' : '#7c9c48', eye: '#ffd040', cloth: boss ? '#7a2d22' : '#6a5a3a', cloth2: '#3a2a1a', main: boss ? 'scimitar' : pick(['scimitar', 'shortsword', 'spear']), shield: boss, armor: boss ? 'chain-shirt' : 'leather-armor', look: { build: boss ? 3 : 1, style: 5, hair: 0, hat: boss ? 5 : 1 } });
      rig.userData.j.head.children.filter(c => c.geometry && c.geometry.type === 'ConeGeometry').forEach(c => c.scale.set(1.6, 1.8, 1.6));
    } else if (/skeleton/.test(id) || /skeleton/.test(name)) {
      rig = monsterHumanoid({ sp: 'human', skin: '#e8e0c8', eye: '#ff3020', cloth: '#5a5650', cloth2: '#3a3630', main: pick(['shortsword', 'scimitar']), bow: 'shortbow', look: { build: 0, style: 5, hat: 1 }, paint: r => skull(r) });
    } else if (/zombie|ghoul|ghast|mummy/.test(id)) {
      rig = monsterHumanoid({ sp: 'human', skin: id.includes('mummy') ? '#c8b890' : '#8a9a78', eye: '#e8e8a0', cloth: '#5a4a3a', cloth2: '#3a3226', look: { build: 3, style: 3, hair: 6, hat: 1 } });
      rig.userData.zombie = true;
    } else if (/ghost|wraith|specter|banshee|shadow/.test(id)) {
      rig = monsterHumanoid({ sp: 'human', skin: '#c8e0ff', eye: '#ffffff', cloth: '#a8c0e0', cloth2: '#6880a8', cls: 'wizard', look: { hat: 2, style: 1 } });
      rig.traverse(m => { if (m.isMesh && m.material && !m.material.isShaderMaterial) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = .55; } });
      rig.userData.float = .3;
    } else if (/cultist|priest|acolyte|mage|archmage|druid/.test(id)) {
      const fan = /fanatic|priest|archmage/.test(id);
      rig = monsterHumanoid({ sp: 'human', skin: SKINS.human[hr() * 6 | 0], cloth: fan ? '#5a1a2a' : '#3a2a3a', cloth2: '#1a1418', cls: 'cleric', main: 'dagger', look: { hat: 2, cloak: 2, beard: fan ? 2 : 0 } });
      rig.userData.caster = true;
    } else if (/wolf|dog|hyena|jackal|mastiff|worg|panther|lion|tiger|cat/.test(id)) {
      const big = /dire|worg|lion|tiger/.test(id);
      rig = quadruped({ col: /winter|white/.test(id) ? '#e0e4e8' : /panther/.test(id) ? '#2a2a30' : /lion/.test(id) ? '#c89a4a' : /tiger/.test(id) ? '#d8822a' : '#7a7068', tex: true, scale: big ? 1.4 : 1, eye: '#ffd040' });
    } else if (/rat/.test(id)) {
      rig = quadruped({ col: '#6e6258', tex: true, scale: .65, leg: .2, len: .42, girth: .16, headR: .11, snout: .18, ear: .06, earR: .045, tail: .65, tailR: .022, tailCol: '#d8a0a0', eye: '#ff3030' });
    } else if (/boar|pig/.test(id)) {
      rig = quadruped({ col: '#5a4030', tex: true, scale: 1.05, leg: .32, girth: .25, headR: .16, snout: .16, tusks: true, tail: .12, eye: '#ff6020' });
    } else if (/bear/.test(id)) {
      rig = quadruped({ col: /polar/.test(id) ? '#ece8e0' : /black/.test(id) ? '#2a2420' : '#6a4a2a', tex: true, scale: 1.6, leg: .38, girth: .26, len: .6, headR: .17, snout: .14, ear: .07, earR: .05, tail: .08, legW: 1.5, wide: 1.4 });
    } else if (/horse|pony|elk|deer|camel|mule/.test(id)) {
      rig = quadruped({ col: '#7a5230', scale: 1.5, leg: .6, girth: .2, len: .62, headR: .12, snout: .26, ear: .1, tail: .4, horns: /elk|deer/.test(id) });
    } else if (/dragon|wyrmling|drake|wyvern/.test(id)) {
      const col = Object.keys(MON_COL).find(k => id.includes(k)); rig = quadruped({ col: MON_COL[col] || '#4f8a4a', scale: SIZE[u.size] > 1 ? 1.2 : .9, leg: .36, girth: .22, len: .7, headR: .15, snout: .3, horns: true, wings: true, tail: .9, tailR: .06, eye: '#ffe040' });
    } else if (/stirge|bat|bird|hawk|eagle|owl|raven|vulture|blood hawk/.test(id) || (u.fly && /beast|monstrosity/.test(type) && SIZE[u.size] <= 1)) {
      rig = flyer({ col: /stirge/.test(id) ? '#8a3a3a' : /owl/.test(id) ? '#a08060' : /raven/.test(id) ? '#2a2a30' : '#6a5040', beak: true, scale: SIZE[u.size] < .6 ? .8 : 1.1, hover: 1.1 });
    } else if (/wisp/.test(id)) {
      rig = flyer({ wisp: true, col: '#7ad8ff', hover: 1.2 });
    } else if (/elemental|mephit/.test(type + id)) {
      const col = /fire|magma/.test(id) ? '#ff7a2a' : /water|ice/.test(id) ? '#4a9adf' : /air|dust/.test(id) ? '#c8d8e8' : '#8a6a4a';
      rig = blob({ col, glow: true, clear: /water|air/.test(id), scale: SIZE[u.size] * .9 });
    } else if (/ooze|pudding|jelly|cube|slime/.test(type + id)) {
      rig = blob({ col: /black/.test(id) ? '#2a2a30' : /grey|gray/.test(id) ? '#8a8a8a' : '#6ad04a', clear: true, scale: SIZE[u.size] * .9 });
    } else if (/plant|shrub|blight|myconid/.test(type + id)) {
      rig = blob({ col: '#5a7a3a', leaves: true, scale: SIZE[u.size] * .85 });
    } else if (/aberration/.test(type) || /eye|otyugh|grick|tentacle/.test(id)) {
      rig = blob({ col: '#7a4a8a', tentacles: true, scale: SIZE[u.size] * .85 });
    } else if (/beast|monstrosity|swarm/.test(type)) {
      rig = quadruped({ col: pick(['#7a6048', '#5a5040', '#8a7050', '#4a4038']), tex: true, scale: SIZE[u.size] * .9, girth: .2 });
    } else {   // humanoids, giants, fiends, celestials, fey, constructs...
      const fiend = /fiend|devil|demon|imp|quasit/.test(type + id), giant = /giant|ogre|troll/.test(type + id), cons = /construct|golem|animated|armor/.test(type + id);
      rig = monsterHumanoid({ sp: giant ? 'goliath' : fiend ? 'tiefling' : /elf|drow/.test(id) ? 'elf' : /dwarf|duergar/.test(id) ? 'dwarf' : /orc/.test(id) ? 'orc' : /fey|sprite|pixie|dryad/.test(type + id) ? 'elf' : 'human',
        skin: fiend ? '#b8352d' : cons ? '#8a8a90' : giant ? '#a89a80' : /celestial/.test(type) ? '#f0d8a0' : SKINS.human[hr() * 8 | 0],
        cloth: pick(['#6b5a3a', '#4a3a2a', '#5a2a2a', '#3a4a5a']), cloth2: '#2a2018',
        main: /archer|scout/.test(id) ? 'shortbow' : pick(['shortsword', 'mace', 'spear', 'club', 'longsword']), shield: /guard|knight|soldier|veteran/.test(id),
        armor: /guard|soldier|knight|veteran/.test(id) ? 'chain-mail' : /bandit|thug|scout|tribal/.test(id) ? 'leather-armor' : cons ? 'plate-armor' : null,
        look: { build: giant ? 4 : 2, hat: /guard|knight|soldier/.test(id) ? 5 : /bandit/.test(id) ? 2 : 1, beard: hr() * 4 | 0, style: hr() * 6 | 0, horns: hr() * 4 | 0 } });
      if (giant) rig.userData.j.body.scale.multiplyScalar(1.1);
    }
    rig.userData.kind = 'monster';
    return rig;
  }
  function skull(rig) {   // paint a skull face and rib stripes on a skeleton
    const j = rig.userData.j, tex = Fig.canvasTex('skull', 512, 256, (x, w, h) => { x.fillStyle = '#e8e0c8'; x.fillRect(0, 0, w, h); const cx = w * .25, ey = h * .47; x.fillStyle = '#1a1010'; [-1, 1].forEach(s => { x.beginPath(); x.ellipse(cx + s * 34, ey, 18, 15, 0, 0, 7); x.fill(); }); x.fillStyle = '#ff3020'; [-1, 1].forEach(s => { x.beginPath(); x.arc(cx + s * 34, ey + 2, 4, 0, 7); x.fill(); }); x.fillStyle = '#1a1010'; x.beginPath(); x.moveTo(cx, ey + 18); x.lineTo(cx - 8, ey + 34); x.lineTo(cx + 8, ey + 34); x.fill(); for (let i = -3; i <= 3; i++) x.fillRect(cx + i * 9 - 3, ey + 46, 6, 14); });
    j.headMesh.material = new T.MeshToonMaterial({ map: tex });
    const ribs = Fig.canvasTex('ribs', 128, 128, (x) => { x.fillStyle = '#3a3630'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#e8e0c8'; for (let y = 10; y < 128; y += 20) x.fillRect(10, y, 108, 8); x.fillRect(58, 0, 12, 128); });
    j.chest.children.filter(c => c.isMesh).forEach(c => c.material = Fig.texMat(ribs));
  }

  // ---- units on the board
  async function figureFor(u) {
    let rig;
    if (u.pc) { const c = ST.party.find(p => p.id === u.pc); rig = c ? await Fig.hero(c) : null; }
    if (!rig) rig = u.npc ? npcFigure(u.portrait || {}) : monster(u);
    const holder = new T.Group(); holder.add(rig);
    const k = u.pc ? SC * (SIZE[u.size] || 1) * (u.size === 'small' ? 1.25 : 1) : SC * (SIZE[u.size] || 1) * (rig.userData.flyer ? 1 : 1.1);
    rig.scale.setScalar(k);
    // a coloured base so sides read at a glance
    if (u.npc) rig = rig || null;
    const base = new T.Mesh(new T.CircleGeometry(.42 * Math.max(1, SIZE[u.size] || 1), 32), new T.MeshBasicMaterial({ color: u.side === 'party' ? '#3a7ad8' : '#c8342a', transparent: true, opacity: .55, depthWrite: false }));
    base.rotation.x = -Math.PI / 2; base.position.y = .02; holder.add(base); if (stage) base.visible = false;
    const ring = new T.Mesh(new T.RingGeometry(.44 * Math.max(1, SIZE[u.size] || 1), .5 * Math.max(1, SIZE[u.size] || 1), 40), new T.MeshBasicMaterial({ color: '#ffd77a', transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .03; holder.add(ring);
    holder.traverse(m => { if (m.isMesh && m !== base && m !== ring) m.castShadow = true; });
    const lab = document.createElement('div'); lab.className = 'u3 ' + (u.side === 'party' ? 'p' : 'f'); over.appendChild(lab);
    const big = SIZE[u.size] > 1 ? (SIZE[u.size] - 1) * .5 : 0;
    const [x, z] = cellPos(u.x + big, u.y + big);
    holder.position.set(x, 0, z);
    holder.rotation.y = u.side === 'party' ? Math.PI : 0;
    if (stage) holder.rotation.y = u.side === 'party' ? -.15 : Math.PI;
    scene.add(holder);
    return { u, holder, rig, base, ring, lab, h: (rig.userData.height || 1.7) * k, dead: false, yaw: holder.rotation.y };
  }
  async function syncUnits() {
    for (const u of C.units) {
      if (!units[u.id]) { units[u.id] = { pending: true }; units[u.id] = await figureFor(u); setPose(units[u.id], u, true); }
      else if (!units[u.id].pending) { units[u.id].u = u; setPose(units[u.id], u, false); }
    }
  }
  function setPose(F, u, first) {
    if (!F || F.pending) return;
    const downNow = !u.alive || (!u.up && u.pc) || (!u.pc && !u.alive);
    if (u.fled) { F.holder.visible = false; F.lab.style.display = 'none'; return; }
    if (downNow && !F.dead) { F.dead = true; if (first) Fig.play(F.rig, 'down'); }
    if (!downNow && F.dead) { F.dead = false; Fig.play(F.rig, 'rise', { then: 'idle' }); }
  }
  function placeAt(F, x, y) { const big = SIZE[F.u.size] > 1 ? (SIZE[F.u.size] - 1) * .5 : 0; const [wx, wz] = cellPos(x + big, y + big); F.holder.position.x = wx; F.holder.position.z = wz; }
  function faceTo(F, tx, tz) { const dx = tx - F.holder.position.x, dz = tz - F.holder.position.z; if (Math.abs(dx) + Math.abs(dz) < .01) return; F.yaw = Math.atan2(dx, dz); }

  // ---- highlights
  const HL = { reach: [], targets: [], area: [], point: null, hover: null, flash: null, turn: null };
  let hlDirty = true;
  function highlights(o) { Object.assign(HL, o); hlDirty = true; }
  const quadGeo = () => { const g = new T.PlaneGeometry(.94, .94); g.rotateX(-Math.PI / 2); return g; };
  let qGeo = null;
  function rebuildHL() {
    hlDirty = false;
    if (!qGeo) qGeo = quadGeo();
    hlGroup.clear();
    const add = (cells, col, op) => { if (!cells || !cells.length) return; const m = new T.InstancedMesh(qGeo, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false }), cells.length); const mt = new T.Matrix4(); cells.forEach(([i, j], n) => { const [x, z] = cellPos(i, j); mt.makeTranslation(x, .035, z); m.setMatrixAt(n, mt); }); hlGroup.add(m); };
    add(HL.reach, '#6ab8ff', .32);
    add(HL.area, '#ff8a2a', .45);
    if (HL.flash) add(HL.flash.sq, HL.flash.col || '#ff8a2a', .6);
    if (HL.point) add([HL.point], '#b88aff', .5);
    if (HL.hover) { const [x, z] = cellPos(HL.hover[0], HL.hover[1]); const e = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(.96, .01, .96)), new T.LineBasicMaterial({ color: '#fff4c8' })); e.position.set(x, .04, z); hlGroup.add(e); }
    for (const t of HL.targets || []) { const F = units[t.id]; if (!F || F.pending) continue; const r = new T.Mesh(new T.RingGeometry(.48, .58, 40), new T.MeshBasicMaterial({ color: t.ally ? '#7fe07a' : '#ff4a3a', transparent: true, opacity: .9, depthWrite: false, side: T.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.set(F.holder.position.x, .05, F.holder.position.z); r.userData.pulse = true; hlGroup.add(r); }
  }

  // ---- effects: sparks, rings, projectiles, floating text
  let sparkTex = null;
  function burst(x, y, z, col, n = 26, speed = 3, size = .22, life = .7, up = 1) {
    if (!sparkTex) sparkTex = Fig.canvasTex('spark', 32, 32, (c) => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); });
    const geo = new T.BufferGeometry(), pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; const a = Math.random() * 6.28, b = Math.random() * 1.2 - .2; vel.push([Math.cos(a) * Math.cos(b) * speed * (.4 + Math.random() * .6), (Math.sin(b) * speed + up) * (.4 + Math.random() * .6), Math.sin(a) * Math.cos(b) * speed * (.4 + Math.random() * .6)]); }
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const m = new T.Points(geo, new T.PointsMaterial({ map: sparkTex, color: col, size, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    m.frustumCulled = false; scene.add(m); parts.push({ m, vel, life, t: 0, grav: 4.5 });
  }
  function shock(x, z, col, r = 1.2) { const m = new T.Mesh(new T.RingGeometry(.1, .22, 48), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .9, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, .08, z); scene.add(m); parts.push({ ring: m, life: .55, t: 0, r }); }
  function stepParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.t += dt; const k = p.t / p.life;
      if (p.ring) { p.ring.scale.setScalar(1 + k * p.r * 6); p.ring.material.opacity = .9 * (1 - k); }
      else { const a = p.m.geometry.attributes.position.array; p.vel.forEach((v, n) => { v[1] -= p.grav * dt; a[n * 3] += v[0] * dt; a[n * 3 + 1] = Math.max(.03, a[n * 3 + 1] + v[1] * dt); a[n * 3 + 2] += v[2] * dt; }); p.m.geometry.attributes.position.needsUpdate = true; p.m.material.opacity = 1 - k; }
      if (k >= 1) { const o = p.ring || p.m; scene.remove(o); o.geometry.dispose(); o.material.dispose(); parts.splice(i, 1); }
    }
  }
  const ELEM = { fire: '#ff7a2a', cold: '#8adfff', lightning: '#e8f0ff', thunder: '#a8c8ff', radiant: '#ffe48a', necrotic: '#9a6aff', poison: '#8ae04a', acid: '#b8f04a', force: '#c89aff', psychic: '#ff8ad8', piercing: '#fff0c8', slashing: '#ffffff', bludgeoning: '#ffe0a0' };
  const SPELL_EL = { 'fire-bolt': 'fire', 'burning-hands': 'fire', 'scorching-ray': 'fire', 'ray-of-frost': 'cold', 'ice-knife': 'cold', 'shocking-grasp': 'lightning', 'chill-touch': 'necrotic', 'poison-spray': 'poison', 'ray-of-sickness': 'poison', 'acid-splash': 'acid', 'acid-arrow': 'acid', 'sacred-flame': 'radiant', 'guiding-bolt': 'radiant', 'magic-missile': 'force', 'chromatic-orb': 'fire', thunderwave: 'thunder', shatter: 'thunder', 'inflict-wounds': 'necrotic', 'starry-wisp': 'radiant', 'spiritual-weapon': 'force', 'color-spray': 'psychic', sleep: 'psychic' };
  async function projectile(from, to, kind, col, arc = .5) {
    let mesh;
    if (kind === 'arrow' || kind === 'bolt') { mesh = new T.Group(); const sh = new T.Mesh(new T.CylinderGeometry(.012, .012, .6, 5), Fig.toon('#7a5a32')); sh.rotation.x = Math.PI / 2; mesh.add(sh); const tip = new T.Mesh(new T.ConeGeometry(.03, .08, 5), Fig.metal('#ccc')); tip.rotation.x = Math.PI / 2; tip.position.z = .33; mesh.add(tip); const fl = new T.Mesh(new T.PlaneGeometry(.06, .12), Fig.toon('#e8e0d0', { side: T.DoubleSide })); fl.position.z = -.26; fl.rotation.x = Math.PI / 2; mesh.add(fl); }
    else if (kind === 'thrown') { mesh = Fig.weaponMesh(arguments[5] || 'dagger'); mesh.scale.setScalar(.75); }
    else { mesh = new T.Group(); const core = new T.Mesh(new T.SphereGeometry(.1, 12, 10), new T.MeshBasicMaterial({ color: '#fff' })); const halo = new T.Mesh(new T.SphereGeometry(.22, 12, 10), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .55, blending: T.AdditiveBlending, depthWrite: false })); mesh.add(core); mesh.add(halo); const L = new T.PointLight(col, 2.2, 4, 1.6); mesh.add(L); }
    scene.add(mesh);
    const d = from.distanceTo(to), dur = Math.max(.18, d / (kind === 'spell' ? 11 : kind === 'thrown' ? 9 : 16)), t0 = time;
    await new Promise(res => {
      flyers.push({ step() {
        const k = Math.min(1, (time - t0) / dur);
        const p = from.clone().lerp(to, k); p.y += Math.sin(k * Math.PI) * arc * d * .12;
        const p2 = from.clone().lerp(to, Math.min(1, k + .02)); p2.y += Math.sin(Math.min(1, k + .02) * Math.PI) * arc * d * .12;
        mesh.position.copy(p);
        if (kind === 'thrown') mesh.rotation.x += .5; else mesh.lookAt(p2);
        if (kind === 'spell' && Math.random() < .6) burst(p.x, p.y, p.z, col, 2, .3, .18, .35, 0);
        if (k >= 1) { scene.remove(mesh); res(); return true; }
        return false;
      } });
    });
  }
  function pop(id, text, color, big) {
    const F = units[id]; if (!F || F.pending) return;
    const d = document.createElement('div'); d.className = 'pop3' + (big ? ' big' : ''); d.textContent = text; d.style.color = color || '#fff';
    over.appendChild(d); pops.push({ el: d, F, t: 0, dx: (Math.random() - .5) * 30 });
    setTimeout(() => { d.remove(); pops = pops.filter(p => p.el !== d); }, big ? 1900 : 1400);
  }
  function banner(text, cls) { const b = document.createElement('div'); b.className = 'ban3 ' + (cls || ''); b.innerHTML = text; over.appendChild(b); setTimeout(() => b.remove(), 1700); }

  // ---- actions the battle asks for
  const head = F => new T.Vector3(F.holder.position.x, F.h * .62, F.holder.position.z);
  async function walk(id, path, tele) {
    const F = units[id]; if (!F || F.pending || !path || !path.length) return;
    if (tele) { const p0 = head(F); burst(p0.x, p0.y, p0.z, '#c89aff', 30, 2); placeAt(F, ...path[path.length - 1]); const p1 = head(F); burst(p1.x, p1.y, p1.z, '#c89aff', 30, 2); await sleep(250); return; }
    Fig.play(F.rig, 'walk');
    const big = SIZE[F.u.size] > 1 ? (SIZE[F.u.size] - 1) * .5 : 0;
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = cellPos(path[i - 1][0] + big, path[i - 1][1] + big), [bx, bz] = cellPos(path[i][0] + big, path[i][1] + big);
      faceTo(F, bx, bz);
      const dur = (Q.fast ? .1 : .3) * Math.hypot(bx - ax, bz - az), t0 = time;
      await new Promise(res => flyers.push({ step() { const k = Math.min(1, (time - t0) / dur); F.holder.position.x = lerp(ax, bx, k); F.holder.position.z = lerp(az, bz, k); if (k >= 1) { res(); return true; } return false; } }));
    }
    Fig.play(F.rig, 'idle');
  }
  // one attack from a to b. kind: 'melee' | 'ranged' | 'thrown' | 'spell'. Resolves when it lands.
  async function attack(aid, tid, kind, o = {}) {
    const A = units[aid], B = units[tid]; if (!A || A.pending || !B || B.pending) return;
    faceTo(A, B.holder.position.x, B.holder.position.z);
    if (!B.dead) faceTo(B, A.holder.position.x, A.holder.position.z);
    if (view.follow) focusOn([A, B]);
    const wid = o.wid || A.rig.userData.weapon || '';
    if (kind === 'melee') {
      const anim = /spear|rapier|dagger|pike|lance|trident|javelin|shortsword/.test(wid) ? 'thrust' : 'melee';
      await Fig.play(A.rig, anim, { weapon: o.wid && o.wid !== A.rig.userData.weapon && A.u.pc ? o.wid : undefined });
      return;
    }
    if (kind === 'spell') {
      const col = o.col || '#c89aff';
      await Fig.play(A.rig, 'cast');
      const s = head(A); s.y += .15; s.add(new T.Vector3(Math.sin(A.yaw) * .3, 0, Math.cos(A.yaw) * .3));
      await projectile(s, head(B), 'spell', col, .4);
      return;
    }
    const pose = kind === 'thrown' ? 'melee' : 'shoot';
    await Fig.play(A.rig, pose, { weapon: kind === 'ranged' && o.wid && A.u.pc ? o.wid : undefined });
    const s = head(A); s.y += .1;
    await projectile(s, head(B), kind === 'thrown' ? 'thrown' : /crossbow/.test(wid) ? 'bolt' : 'arrow', '#fff', kind === 'thrown' ? .9 : .35, o.wid);
  }
  function react(id, what, o = {}) {
    const F = units[id]; if (!F || F.pending) return;
    const p = head(F);
    if (what === 'hit') { Fig.play(F.rig, 'hit'); burst(p.x, p.y, p.z, o.col || '#ffe8a0', o.crit ? 46 : 24, o.crit ? 4.5 : 3); if (o.crit) { shock(p.x, p.z, '#ffd77a', 1.6); shake = .5; slow = .25; slowT = .35; } else shake = Math.max(shake, .12); }
    if (what === 'miss') { Fig.play(F.rig, F.rig.userData.j && F.rig.userData.j.shield ? 'block' : 'dodge'); if (F.rig.userData.j && F.rig.userData.j.shield) burst(p.x, p.y, p.z, '#fff', 12, 2); }
    if (what === 'death') { F.dead = true; Fig.play(F.rig, 'death'); burst(p.x, p.y * .6, p.z, '#ffffff', 30, 2, .3, .9); shock(F.holder.position.x, F.holder.position.z, '#ff6a4a', 1); }
    if (what === 'down') { F.dead = true; Fig.play(F.rig, 'death', { then: 'down' }); }
    if (what === 'heal') { burst(p.x, p.y * .5, p.z, '#7fe07a', 34, 1.3, .25, 1.1, 2.5); shock(F.holder.position.x, F.holder.position.z, '#7fe07a', .8); }
    if (what === 'buff') burst(p.x, p.y, p.z, o.col || '#ffe48a', 24, 1.2, .22, 1, 2);
    if (what === 'flee') { F.lab.style.display = 'none'; const dir = F.u.side === 'party' ? 1 : -1; Fig.play(F.rig, 'walk'); const t0 = time, x0 = F.holder.position.x, z0 = F.holder.position.z; faceTo(F, x0, z0 - dir * 10); flyers.push({ step() { const k = (time - t0) / 1.6; F.holder.position.z = z0 - dir * k * 6; if (k >= 1) { F.holder.visible = false; return true; } return false; } }); }
    if (what === 'yield') { Fig.play(F.rig, 'hit', { then: 'idle' }); pop(id, '🏳 yields', '#fff'); }
    if (what === 'cheer') Fig.play(F.rig, 'cheer');
  }
  function blast(squares, col) {
    if (!squares || !squares.length) return;
    let sx = 0, sz = 0; squares.forEach(([i, j]) => { const [x, z] = cellPos(i, j); sx += x; sz += z; burst(x, .4, z, col, 8, 2.2, .3, .7, 1.5); });
    shock(sx / squares.length, sz / squares.length, col, Math.sqrt(squares.length) * .5);
    highlights({ flash: { sq: squares, col } }); setTimeout(() => highlights({ flash: null }), Q.fast ? 200 : 650);
    shake = Math.max(shake, .25);
  }
  function setTurn(id) { HL.turn = id; for (const k in units) { const F = units[k]; if (F.pending) continue; F.ring.material.opacity = k === id ? .95 : 0; } if (view.follow && units[id] && !units[id].pending) focusOn([units[id]]); }
  let fitDist = 14;
  function focusOn(list) {
    const ok = list.filter(F => F && !F.pending); if (!ok.length) return;
    if (!stage && view.want.dist > fitDist * .85) { view.want.tx = 0; view.want.tz = .6; return; }   // the whole board is in view: stay put
    const x = ok.reduce((a, F) => a + F.holder.position.x, 0) / ok.length, z = ok.reduce((a, F) => a + F.holder.position.z, 0) / ok.length;
    view.want.tx = clamp(x * .8, -W / 2, W / 2); view.want.tz = clamp(z * .8 + .4, -H / 2, H / 2);
    if (stage && stage.explore) { view.want.tx = clamp(x, -W / 2 + 3, W / 2 - 3); view.want.tz = clamp(z - 1.2, -H / 2 + 1, H / 2 - 1); return; }
    if (stage) { const xs = ok.map(F => F.holder.position.x); view.want.dist = clamp((Math.max(...xs) - Math.min(...xs)) * .85 + 2.9, 4, 7); view.want.tx = x; view.want.tz = z + .3; }
  }

  // ---- the story stage: rain/snow, NPCs, speech
  function weather(kind) {
    const n = kind === 'snow' ? 500 : 900, pos = new Float32Array(n * 3), r = rng(seed + 11);
    for (let i = 0; i < n; i++) { pos[i * 3] = (r() - .5) * 26; pos[i * 3 + 1] = r() * 8; pos[i * 3 + 2] = (r() - .5) * 20; }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    rainPts = new T.Points(geo, new T.PointsMaterial({ color: kind === 'snow' ? '#ffffff' : '#a8c0e0', size: kind === 'snow' ? .09 : .045, transparent: true, opacity: .7, depthWrite: false }));
    rainPts.userData.snow = kind === 'snow'; rainPts.frustumCulled = false; scene.add(rainPts);
  }
  const NPC_HAT = { helm: 5, wizard: 4, circlet: 6, hood: 2, cap: 3, fur: 1, none: 1, crown: 6, hat: 3 };
  function npcFigure(p) {
    const k = p.kind || 'human';
    if (k === 'goblin') return monster({ mid: 'goblin-warrior', size: 'small', name: '' });
    const sp = { dwarf: 'dwarf', elf: 'elf', halfling: 'halfling', gnome: 'gnome', orc: 'orc', goliath: 'goliath', tiefling: 'tiefling', dragonborn: 'dragonborn' }[k] || 'human';
    const pal = SKINS[k] || SKINS.human, old = p.age === 'old';
    const rig = monsterHumanoid({ sp, skin: k === 'spirit' ? '#cfe8ff' : pal[(p.skin || 0) % pal.length], hair: old ? '#d8d8d8' : HAIRS[(p.hair || 0) % 10], eye: EYES[(p.eyes || 0) % 6], cloth: CLOTHS[(p.cloth || 0) % 12], cloth2: CLOTHS[((p.cloth || 0) + 5) % 12],
      cls: /wizard|circlet/.test(p.hat || '') ? 'wizard' : 'fighter', look: { style: (p.style || 0) % 6, beard: (p.beard || 0) % 4, hat: NPC_HAT[p.hat] || 1, build: old ? 1 : 2, seed: p.seed || 3 } });
    if (k === 'spirit') { rig.traverse(m => { if (m.isMesh && m.material && !m.material.isShaderMaterial) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = .5; } }); rig.userData.float = .25; }
    return rig;
  }
  function freeSpot(prefer) {
    const taken = new Set(Object.values(units).filter(F => !F.pending).map(F => F.u.x + ',' + F.u.y));
    for (const [x, y] of prefer) if (!taken.has(x + ',' + y) && C.grid.tiles[x + ',' + y] == null) return [x, y];
    for (let y = 1; y < H; y++) for (let x = 1; x < W - 1; x++) if (!taken.has(x + ',' + y) && C.grid.tiles[x + ',' + y] == null) return [x, y];
    return [W >> 1, 1];
  }
  async function npc(name, portrait, at, label) {
    const id = 'n:' + name;
    if (units[id] && !units[id].pending) { if (label !== undefined || units[id].u.name !== name) units[id].u.name = label || name; return units[id]; }
    if (units[id]) return null;
    const cx = W >> 1, [x, y] = at || freeSpot([[cx + 2, 4], [cx - 2, 4], [cx + 2, 3], [cx - 2, 3], [cx + 3, 5], [cx - 3, 5], [cx, 2]]);
    const u = { id, npc: true, portrait, name: label || name, side: 'npc', x, y, size: 'medium', alive: true, up: true, conds: [], effects: [] };
    units[id] = { pending: true }; units[id] = await figureFor(u);
    const F = units[id], p = head(F); burst(p.x, .3, p.z, '#fff4d8', 18, 1.2, .25, .8, 1.5);
    // NPCs and heroes face each other
    const heroes = Object.values(units).filter(H_ => !H_.pending && H_.u.pc);
    if (heroes.length && !at) { const hx = heroes.reduce((a, H_) => a + H_.holder.position.x, 0) / heroes.length, hz = heroes.reduce((a, H_) => a + H_.holder.position.z, 0) / heroes.length; faceTo(F, hx, hz); F.holder.rotation.y = F.yaw; heroes.forEach(H_ => faceTo(H_, F.holder.position.x, F.holder.position.z)); }
    return F;
  }
  function say(id, text, ms) {
    const F = units[id]; if (!F || F.pending) return;
    let b = bubbles[id];
    if (!b) { const el = document.createElement('div'); el.className = 'bub3'; over.appendChild(el); b = bubbles[id] = { el }; }
    clearTimeout(b.t); b.el.innerHTML = ''; const sp = document.createElement('span'); b.el.appendChild(sp);
    let i = 0; const words = String(text).split(' ');
    clearInterval(b.iv); b.iv = setInterval(() => { sp.textContent = words.slice(0, ++i).join(' '); if (i >= words.length) clearInterval(b.iv); }, Q.fast ? 15 : 70);
    b.t = setTimeout(() => { b.el.remove(); delete bubbles[id]; }, ms || Math.min(12000, 2500 + words.length * 330));
    Fig.play(F.rig, 'talk');
    if (view.follow) focusOn([F, ...Object.values(units).filter(H_ => !H_.pending && H_.u.pc)]);
  }
  async function stepToward(id, tid, n = .8) {
    const A = units[id], B = units[tid]; if (!A || A.pending || !B || B.pending) return;
    const dx = B.holder.position.x - A.holder.position.x, dz = B.holder.position.z - A.holder.position.z, d = Math.hypot(dx, dz);
    if (d < 1.4) { faceTo(A, B.holder.position.x, B.holder.position.z); return; }
    const k = Math.min(n, d - 1.2) / d, x0 = A.holder.position.x, z0 = A.holder.position.z, x1 = x0 + dx * k, z1 = z0 + dz * k;
    faceTo(A, x1, z1); Fig.play(A.rig, 'walk'); const t0 = time, dur = .7;
    await new Promise(res => flyers.push({ step() { const q = Math.min(1, (time - t0) / dur); A.holder.position.x = lerp(x0, x1, q); A.holder.position.z = lerp(z0, z1, q); if (q >= 1) { res(); return true; } return false; } }));
    Fig.play(A.rig, 'idle'); faceTo(A, B.holder.position.x, B.holder.position.z);
  }
  // ---- exploring: hotspots you can tap, and the party walking about
  function leader() { const L = stage && stage.lead && units[stage.lead]; if (L && !L.pending) return L; return Object.values(units).find(F => !F.pending && F.u.pc); }
  function setSpots(list, onPick) {
    for (const id in spots) { spots[id].el.remove(); spotGroup && spotGroup.remove(spots[id].g); }
    spots = {};
    for (const s_ of list || []) {
      const [wx, wz] = cellPos(s_.x, s_.y), g = new T.Group(), col = s_.col || '#ffd36a';
      const ring = new T.Mesh(new T.RingGeometry(.3, .42, 24), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = .04; g.add(ring);
      let beam = null;
      if (s_.beam !== false) { beam = new T.Mesh(new T.CylinderGeometry(.06, .3, 2.2, 12, 1, true), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .15, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })); beam.position.y = 1.1; g.add(beam); }
      if (s_.post) { const pst = Fig.cyl(.05, .06, 1.3, tm('#6a4a2a'), .008); pst.position.y = .65; g.add(pst); const bd = Fig.box(.7, .22, .05, tm('#9a7040'), .008); bd.position.set(.2, 1.15, 0); g.add(bd); }
      if (s_.chest) { const c_ = crate(rng(s_.x * 7 + s_.y)); c_.scale.setScalar(.7); g.add(c_); }
      g.position.set(wx, 0, wz); spotGroup.add(g);
      const el = document.createElement('button'); el.className = 'spot3 ' + (s_.kind || ''); el.innerHTML = `<span class="si">${s_.icon || '✨'}</span><span class="sl">${esc(s_.label || '')}</span>`;
      el.onclick = e => { e.stopPropagation(); onPick && onPick(s_.id); }; over.appendChild(el);
      spots[s_.id] = { g, ring, beam, el, wx, wz, hy: s_.hy || (s_.post ? 1.6 : 1.1), ph: Math.random() * 6, on: s_.on !== false, s: s_ };
    }
  }
  function spotOn(id, v) { if (spots[id]) { if (v && !spots[id].on) { const S_ = spots[id]; burst(S_.wx, .6, S_.wz, S_.s.col || '#ffd36a', 22, 1.6, .3, .9, 1.5); } spots[id].on = v; spots[id].g.visible = v; } }
  async function walkParty(path) {
    const L = leader(); if (!L || !path || path.length < 2) return;
    const lid = Object.keys(units).find(k => units[k] === L);
    const others = Object.entries(units).filter(([k, F]) => !F.pending && F.u.pc && F !== L);
    const trail = [[L.u.x, L.u.y], ...path.slice(1)];
    const go = walk(lid, path);
    others.forEach(([k, F], i) => { const end = trail[Math.max(0, trail.length - 2 - i)]; const p2 = trail.slice(0, Math.max(1, trail.length - 1 - i)); setTimeout(() => walk(k, [[F.u.x, F.u.y], ...p2.slice(Math.max(1, p2.length - 5))]).then(() => { F.u.x = end[0]; F.u.y = end[1]; }), 250 * (i + 1)); });
    await go; const last = path[path.length - 1]; L.u.x = last[0]; L.u.y = last[1];
    if (view.follow) focusOn([L]);
  }
  function lookAtCell(id, x, y) { const F = units[id]; if (!F || F.pending) return; const [wx, wz] = cellPos(x, y); faceTo(F, wx, wz); }

  async function walkOff() {
    const heroes = Object.values(units).filter(F => !F.pending && F.u.pc);
    heroes.forEach((F, i) => { Fig.play(F.rig, 'walk'); faceTo(F, W, F.holder.position.z); const x0 = F.holder.position.x, t0 = time + i * .15; flyers.push({ step() { const q = Math.max(0, (time - t0) / 2.2); F.holder.position.x = x0 + q * (W + 2); return q >= 1; } }); });
    await sleep(1600);
  }

  // ---- camera and input
  function frame0() {
    if (stage) { const d = stage.explore ? 8.8 : Math.max(4.6, W * .44), pt = stage.explore ? .82 : .36, tz = stage.explore ? 1.2 : .5; stage.yaw0 = -.3; Object.assign(view, { yaw: -.3, pitch: pt, dist: d, tx: 0, tz }); Object.assign(view.want, { yaw: -.3, pitch: pt, dist: d, tx: 0, tz }); fitDist = d * 1.6; return; } const asp = cv && cv.clientHeight ? cv.clientWidth / cv.clientHeight : 1.4; const tv = Math.tan(19 * Math.PI / 180), d = Math.max((W / 2 + 1.2) / (tv * Math.max(.6, asp)) * 1.1, (H / 2 + 1.2) / tv * .9) + 1.5; fitDist = d; Object.assign(view, { yaw: 0, pitch: .9, dist: d, tx: 0, tz: .6 }); Object.assign(view.want, { yaw: 0, pitch: .9, dist: d, tx: 0, tz: .6 }); }
  function placeCam() {
    const s = shake > 0 ? shake : 0;
    const tx = view.tx + (Math.random() - .5) * s * .3, tz = view.tz + (Math.random() - .5) * s * .3;
    cam.position.set(tx + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist, Math.sin(view.pitch) * view.dist, tz + Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist);
    cam.lookAt(tx, 0, tz);
  }
  const ray = () => new T.Raycaster();
  function cellAt(cx, cy) {
    if (!on) return null;
    const r = cv.getBoundingClientRect(), v = new T.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1);
    const rc = ray(); rc.setFromCamera(v, cam);
    // a unit under the pointer wins (tall figures overlap squares behind them)
    const hits = []; for (const k in units) { const F = units[k]; if (F.pending || !F.holder.visible) continue; const c = new T.Vector3(F.holder.position.x, F.h * .5, F.holder.position.z); const d = rc.ray.distanceSqToPoint(c); if (d < Math.pow(.42 * Math.max(1, SIZE[F.u.size] || 1), 2)) hits.push([rc.ray.origin.distanceTo(c), F]); }
    if (hits.length) { hits.sort((a, b) => a[0] - b[0]); const u = hits[0][1].u; return [u.x, u.y]; }
    const p = new T.Vector3(); if (!rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p)) return null;
    const x = Math.floor(p.x + W / 2), y = Math.floor(p.z + H / 2);
    return x < 0 || y < 0 || x >= W || y >= H ? null : [x, y];
  }
  let ptrs = new Map(), dragStart = null, moved = 0, pinch0 = 0;
  function bindInput() {
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); dragStart = { x: e.clientX, y: e.clientY, yaw: view.want.yaw, pitch: view.want.pitch, btn: e.button }; moved = 0; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    cv.addEventListener('pointermove', e => {
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch0) view.want.dist = clamp(view.want.dist * pinch0 / d, 5, 40); pinch0 = d; moved = 99; return; }
      if (dragStart && ptrs.size) { const dx = e.clientX - dragStart.x, dy = e.clientY - dragStart.y; moved = Math.max(moved, Math.abs(dx) + Math.abs(dy)); if (moved > 8) { view.want.yaw = dragStart.yaw - dx * .008; view.want.pitch = clamp(dragStart.pitch + dy * .005, .45, 1.45); view.follow = false; } }
      else if (api_.onHover) api_.onHover(cellAt(e.clientX, e.clientY));
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; if (dragStart && moved <= 8 && api_.onTap) api_.onTap(cellAt(e.clientX, e.clientY), e); if (!ptrs.size) dragStart = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); dragStart = null; });
    cv.addEventListener('wheel', e => { e.preventDefault(); view.want.dist = clamp(view.want.dist * (1 + Math.sign(e.deltaY) * .1), 5, 40); }, { passive: false });
    cv.addEventListener('contextmenu', e => e.preventDefault());
  }

  // ---- the loop
  function loop() {
    if (!on) return;
    raf = requestAnimationFrame(loop);
    const now = performance.now(), rdt = Math.min(.05, (now - last) / 1000);
    perf.n++; perf.sum += now - last; last = now;
    if (perf.n === 90 && !perf.low && perf.sum / perf.n > 38) {   // a slow device: fewer pixels, simpler shadows
      perf.low = true; R.setPixelRatio(1); R.shadowMap.type = T.BasicShadowMap; if (sunL) { sunL.shadow.mapSize.set(1024, 1024); if (sunL.shadow.map) { sunL.shadow.map.dispose(); sunL.shadow.map = null; } }
    }
    if (slowT > 0) { slowT -= rdt; if (slowT <= 0) slow = 1; }
    const dt = rdt * slow; time += dt;
    const r = wrap.getBoundingClientRect();
    if (r.width && (cv.width !== Math.round(r.width * R.getPixelRatio()) || cv.height !== Math.round(r.height * R.getPixelRatio()))) { R.setSize(r.width, r.height, false); cam.aspect = r.width / Math.max(1, r.height); cam.updateProjectionMatrix(); if (view.follow) { const w = view.want.yaw, f = view.follow; frame0(); view.want.yaw = w; view.yaw = w; view.follow = f; } }
    const k = 1 - Math.pow(.002, rdt);
    view.yaw = lerp(view.yaw, view.want.yaw, k); view.pitch = lerp(view.pitch, view.want.pitch, k); view.dist = lerp(view.dist, view.want.dist, k); view.tx = lerp(view.tx, view.want.tx, k * .6); view.tz = lerp(view.tz, view.want.tz, k * .6);
    shake = Math.max(0, shake - rdt * 1.4);
    placeCam();
    for (let i = flyers.length - 1; i >= 0; i--) if (flyers[i].step()) flyers.splice(i, 1);
    for (const key in units) { const F = units[key]; if (F.pending) continue; Fig.update(F.rig, dt); let d = F.yaw - F.holder.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); F.holder.rotation.y += d * Math.min(1, dt * 10); if (F.rig.userData.zombie && !F.dead) { const j = F.rig.userData.j; j.shL.rotation.x = -1.45 + Math.sin(time * 2) * .08; j.shR.rotation.x = -1.35 - Math.sin(time * 2) * .08; j.head.rotation.z = .25; } if (F.rig.userData.float) F.rig.position.y = F.rig.userData.float + Math.sin(time * 2 + F.holder.position.x) * .06; F.ring.rotation.z += dt; }
    stepParts(dt); stepFires(dt); waterMats.forEach(m => m.uniforms.t.value = time);
    if (mistPts) mistPts.rotation.y += dt * .01;
    if (rainPts) { const a = rainPts.geometry.attributes.position.array, sp = rainPts.userData.snow ? 1.2 : 11; for (let i = 0; i < a.length; i += 3) { a[i + 1] -= sp * dt; if (rainPts.userData.snow) a[i] += Math.sin(time + i) * dt * .3; if (a[i + 1] < 0) a[i + 1] = 8; } rainPts.geometry.attributes.position.needsUpdate = true; }
    if (stage && view.follow) view.want.yaw = stage.yaw0 + Math.sin(time * .07) * .22;
    if (hlDirty) rebuildHL();
    hlGroup.children.forEach(m => { if (m.userData.pulse) m.scale.setScalar(1 + Math.sin(time * 6) * .06); });
    R.render(scene, cam);
    labels();
  }
  const v3 = () => new T.Vector3();
  function project(p) { const q = p.clone().project(cam); return [(q.x + 1) / 2 * cv.clientWidth, (1 - q.y) / 2 * cv.clientHeight, q.z]; }
  function labels() {
    for (const key in units) {
      const F = units[key]; if (F.pending) continue; const u = F.u;
      if (!F.holder.visible) { F.lab.style.display = 'none'; continue; }
      const [x, y, z] = project(v3().set(F.holder.position.x, F.holder.position.y + F.h + .18, F.holder.position.z));
      if (z > 1) { F.lab.style.display = 'none'; continue; }
      F.lab.style.display = '';
      F.lab.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
      const f = u.pc ? Math.max(0, u.hp / u.max) : (u.bar != null ? u.bar : 1);
      const conds = (u.conds || []).slice(0, 3).map(c => ({ prone: '⤵', poisoned: '🤢', restrained: '🕸', frightened: '😨', blinded: '🙈', unconscious: '💤', paralyzed: '⛓', grappled: '✊', charmed: '💗', incapacitated: '💫', invisible: '👻', outlined: '✨' }[c] || '•')).join('') + ((u.effects || []).includes('rage') ? '💢' : '');
      const html = stage ? `<b>${esc(u.name.length > 16 ? u.name.slice(0, 15) + '…' : u.name)}</b>` : `${conds ? `<i>${conds}</i>` : ''}<b>${esc(u.name.length > 14 ? u.name.slice(0, 13) + '…' : u.name)}</b><span class="hb"><span style="width:${(f * 100) | 0}%;background:${f > .5 ? '#6fd36a' : f > .25 ? '#f0c040' : '#ff5a4a'}"></span></span>`;
      if (F.lab._h !== html) { F.lab.innerHTML = html; F.lab._h = html; }
      F.lab.classList.toggle('cur', HL.turn === u.id); F.lab.classList.toggle('dead', F.dead);
    }
    if (stage && stage.torch) { const L = leader(); if (L) { stage.torch.position.x = L.holder.position.x; stage.torch.position.z = L.holder.position.z; stage.torch.intensity = 10 + Math.sin(time * 9) * .7 + Math.sin(time * 23) * .4; } }
    for (const id in spots) { const sp = spots[id]; sp.ring.rotation.z += .013; sp.ring.material.opacity = .45 + Math.sin(time * 3 + sp.ph) * .2; if (sp.beam) sp.beam.material.opacity = .14 + Math.sin(time * 2 + sp.ph) * .06;
      const [x, y, z] = project(v3().set(sp.wx, sp.hy, sp.wz)); const vis = z <= 1 && sp.on; sp.el.style.display = vis ? '' : 'none'; if (vis) sp.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`; }
    for (const id in bubbles) { const b = bubbles[id], F = units[id]; if (!F || F.pending) continue; const [x, y, z] = project(v3().set(F.holder.position.x, F.holder.position.y + F.h + .45, F.holder.position.z)); b.el.style.display = z > 1 ? 'none' : ''; const bw = b.el.offsetWidth / 2 + 6, cw = over.clientWidth; b.el.style.transform = `translate(${clamp(x, bw, cw - bw)}px,${Math.max(y, b.el.offsetHeight + 8)}px) translate(-50%,-100%)`; }
    for (const p of pops) { p.t += 1 / 60; const [x, y] = project(v3().set(p.F.holder.position.x, p.F.h + .4, p.F.holder.position.z)); p.el.style.transform = `translate(${x + p.dx}px,${y - p.t * 70}px) translate(-50%,-50%)`; }
  }

  // ---- mount and unmount
  const api_ = {
    available: () => !!window.WebGLRenderingContext,
    async mount(el, C_, st_) {
      T = await loadThree(); if (!T) return false;
      await Fig.init();
      wrap = el; C = C_; ST = st_;
      cv = document.createElement('canvas'); cv.className = 'b3cv'; wrap.appendChild(cv);
      over = document.createElement('div'); over.className = 'b3over'; wrap.appendChild(over);
      try { R = new T.WebGLRenderer({ canvas: cv, antialias: true }); } catch (e) { cv.remove(); over.remove(); return false; }
      R.setPixelRatio(Math.min(innerWidth < 900 ? 1.5 : 2, devicePixelRatio || 1));
      const low = /gfx=low/.test(location.search); perf = { n: 0, sum: 0, low };
      if (low) R.setPixelRatio(1);
      R.shadowMap.enabled = !low; R.shadowMap.type = T.PCFSoftShadowMap; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.outputColorSpace = T.SRGBColorSpace;
      cam = new T.PerspectiveCamera(38, 1, .1, 400);
      units = {}; parts = []; fires = []; flyers = []; waterMats = []; pops = []; mistPts = null;
      build(); bindInput();
      on = true; last = performance.now(); loop();
      await syncUnits();
      return true;
    },
    // the story stage: the current place with the party standing in it
    async mountStage(el, spec) {
      if (on) api_.unmount();
      stage = { time: spec.time, weather: spec.weather, yaw0: -.35 };
      const ex = !!spec.explore, W_ = ex ? 15 : 11, H_ = ex ? 10 : 7, r = rng(spec.seed || 7), tiles = {};
      stage.explore = ex; stage.dark = ex && ['cave', 'ruin', 'chapel', 'marsh'].includes(spec.terrain);
      if (ex) {
        const village = spec.terrain === 'village', inside = spec.terrain === 'interior';
        for (let x = 0; x < W_; x++) for (let y = 0; y < H_; y++) {
          const k = x + ',' + y, edge = x === 0 || x === W_ - 1 || y === 0;
          if (village && y === 0 && x % 4 === 1 && x < W_ - 2) { tiles[k] = 'house'; tiles[(x + 1) + ',' + y] = 'hx'; continue; }
          if (tiles[k]) continue;
          const v = r();
          if (edge && v < (inside ? .7 : .5)) tiles[k] = 'block';
          else if (!edge && y < H_ - 2 && v < .07) tiles[k] = r() < .5 ? 'rough' : 'block';
        }
        if (spec.terrain === 'river') for (let x = 0; x < W_; x++) { if (x === (W_ >> 1) || x === (W_ >> 1) + 1) continue; tiles[x + ',' + 2] = 'water'; }
        for (let x = 5; x < 10; x++) for (let y = 6; y < H_; y++) delete tiles[x + ',' + y];   // room to start in
      }
      if (!ex) for (let x = 0; x < W_; x++) for (let y = 0; y < H_; y++) {
        const edge = y === 0 || x === 0 || x === W_ - 1, center = x > 2 && x < W_ - 3 && y > 0 && y < H_ - 1;
        if (center) continue;
        const v = r(); if (y === 0 && v < .45) tiles[x + ',' + y] = 'block'; else if (edge && v < .3) tiles[x + ',' + y] = 'rough'; else if (!edge && v < .08) tiles[x + ',' + y] = 'rough';
      }
      if (spec.terrain === 'river') for (let x = 0; x < W_; x++) { delete tiles[x + ',' + (H_ - 1)]; tiles[x + ',' + (H_ - 1)] = 'water'; }
      const party = (spec.heroes || []).filter(c => !c.dead), n = party.length, cx = W_ >> 1;
      const start = spec.start || [cx, ex ? 7 : 3];
      const units_ = party.map((c, i) => ({ id: 'p-' + c.id, pc: c.id, side: 'party', name: c.name, x: clamp(start[0] - Math.floor(n / 2) + i, 0, W_ - 1), y: clamp(start[1] + (i % 2), 0, H_ - 1), size: c.d.size, alive: true, up: c.hp > 0, hp: c.hp, max: c.d.hp_max, conds: [], effects: [] }));
      const ok = await api_.mount(el, { grid: { w: W_, h: H_, terrain: spec.terrain, tiles }, units: units_, turn: null }, spec.st);
      if (!ok) stage = null;
      return ok;
    },
    get stage() { return !!stage; }, get _dbg() { return { view, units: Object.keys(units), W, H }; },
    npc, say, stepToward, walkOff, setSpots, spotOn, walkParty, lookAtCell,
    get grid() { return C && { w: W, h: H, tiles: C.grid.tiles, units: Object.values(units).filter(F => !F.pending).map(F => ({ id: F.u.id, pc: F.u.pc, x: F.u.x, y: F.u.y })) }; },
    setLead(id) { if (stage) stage.lead = id; },
    focusLead() { const L = leader(); if (L) focusOn([L]); }, act(id, anim, o) { const F = units[id]; if (!F || F.pending) return Promise.resolve(); return Fig.play(F.rig, anim, Object.assign({ waitEnd: true }, o || {})); },
    hasUnit: id => !!(units[id] && !units[id].pending),
    unmount() { stage = null; for (const id in spots) spots[id].el.remove(); spots = {}; spotGroup = null; Object.values(bubbles).forEach(b => { clearInterval(b.iv); clearTimeout(b.t); b.el.remove(); }); bubbles = {}; rainPts = null; on = false; cancelAnimationFrame(raf); if (R) { R.dispose(); R.forceContextLoss && R.forceContextLoss(); } cv && cv.remove(); over && over.remove(); units = {}; scene = null; R = null; },
    async sync(C_, st_) { C = C_; ST = st_ || ST; if (on) await syncUnits(); },
    highlights, cellAt, walk, attack, react, blast, pop, banner, setTurn, projectile,
    elementOf: (dtype, spell) => ELEM[SPELL_EL[spell] || dtype] || '#c89aff',
    turnBy(dy) { view.want.yaw += dy; view.follow = false; }, zoomBy(f) { view.want.dist = clamp(view.want.dist * f, 5, 40); }, recenter() { frame0(); view.follow = true; },
    get on() { return on; },
    onTap: null, onHover: null,
  };
  return api_;
})();
