
// =====================================================================================================  DICE
// Chunky 3D dice drawn with three.js. The server rolls; these tumble and land on the server's numbers.
// Dice a hero can design for themselves: palette indices saved in look.dice (the server checks the ranges).
const DICE_PAL = ['#9b2318', '#e8c46a', '#fff4d8', '#1a1a1f', '#2f5d8a', '#2f8a45', '#6b3fa0', '#c8562a', '#d64a7a', '#38b8c8',
  '#efe3c8', '#7a5230', '#b8c2c8', '#0f2a4a', '#5a0f1f', '#a6ff6a'];
const DICE_MATS = [['resin', 'Resin'], ['marble', 'Marble'], ['gem', 'Gemstone'], ['metal', 'Metal'], ['bone', 'Bone'], ['wood', 'Wood'],
  ['starry', 'Starry'], ['obsidian', 'Obsidian'], ['pearl', 'Pearl'], ['glass', 'Glass']];
const DICE_FONTS = ['Classic', 'Handwritten', 'Bold'];
const DICE_PRESETS = [
  ['Dragonfire', { mat: 0, a: 0, b: 7, ink: 1, glow: 0, font: 0 }], ['Moonstone', { mat: 8, a: 12, b: 9, ink: 13, glow: 0, font: 0 }],
  ['Old Bone', { mat: 4, a: 10, b: 11, ink: 3, glow: 0, font: 2 }], ['Oakheart', { mat: 5, a: 11, b: 3, ink: 1, glow: 0, font: 1 }],
  ['Starfall', { mat: 6, a: 13, b: 6, ink: 2, glow: 1, font: 0 }], ['Gilded', { mat: 3, a: 1, b: 2, ink: 3, glow: 0, font: 0 }],
  ['Witchglass', { mat: 9, a: 15, b: 5, ink: 15, glow: 1, font: 1 }], ['Frostgem', { mat: 2, a: 9, b: 2, ink: 2, glow: 0, font: 0 }],
  ['Nightshade', { mat: 7, a: 3, b: 6, ink: 6, glow: 1, font: 2 }], ['Rosewater', { mat: 1, a: 2, b: 8, ink: 14, glow: 0, font: 1 }]];
function diceStyle(d) {
  if (!d) return null;
  return { mat: (DICE_MATS[d.mat] || DICE_MATS[0])[0], a: DICE_PAL[d.a] || DICE_PAL[0], b: DICE_PAL[d.b] || DICE_PAL[1],
    ink: DICE_PAL[d.ink] || DICE_PAL[2], glow: !!d.glow, font: d.font || 0 };
}
const Dice = (() => {
  let T = null, ready = null, renderer, scene, camera, cv, live = [], raf = 0, idle = false, fallback = false;
  const tray = $('#tray'), lab = $('.lab', tray), res = $('.res', tray), tap = $('.tap', tray);
  // Dice looks. A style is { mat, a, b, ink, glow, font } with colours as hex; heroes keep palette indices in
  // look.dice (see DICE_PAL / DICE_MATS) and diceStyle() turns them into a style.
  const COLORS = { d20: { mat: 'resin', a: '#9b2318', b: '#5e0f09', ink: '#ffe7a8' }, d20b: { mat: 'resin', a: '#3e4f8f', b: '#1f2a55', ink: '#ffe7a8' },
    dmg: { mat: 'bone', a: '#efe3c8', b: '#b89b6a', ink: '#2a1a10' }, heal: { mat: 'gem', a: '#2f9a45', b: '#bff5c8', ink: '#fff4d8' },
    mon: { mat: 'obsidian', a: '#2a2a2e', b: '#7a1d1d', ink: '#f0f0f0' }, gold: { mat: 'metal', a: '#d6a943', b: '#fff0b0', ink: '#2a1806' } };
  const sty = c => (c && typeof c === 'object') ? c : (COLORS[c] || COLORS.d20);
  const texCache = {};
  async function init() {
    if (ready) return ready;
    ready = (async () => {
      try { T = await import('/shared/three.module.min.js'); } catch (e) {
        try { T = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'); } catch (e2) { T = null; } }
      if (!T) { fallback = true; return false; }
      cv = $('#dicecv');
      try { renderer = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true }); } catch (e) { fallback = true; return false; }
      renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      scene = new T.Scene();
      camera = new T.PerspectiveCamera(34, 2, .1, 100);
      camera.position.set(0, 12, 5.2); camera.lookAt(0, 0, .3);
      scene.environment = env(renderer);
      scene.add(new T.AmbientLight(0xffffff, .45));
      const l = new T.DirectionalLight(0xffffff, 1.7); l.position.set(3, 10, 6); scene.add(l);
      const l2 = new T.DirectionalLight(0xffd9a0, .6); l2.position.set(-5, 6, -2); scene.add(l2);
      return true;
    })();
    return ready;
  }
  function size() {
    const r = cv.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix();
  }
  // ---- painting the faces
  function rngOf(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const FONTS = ['800 {s}px Cinzel, Georgia, serif', '700 {s}px Caveat, cursive', '900 {s}px Alegreya, Georgia, serif'];
  function paintBody(x, S, st, rnd) {
    const W = 192, a = st.a, b = st.b;
    const grad = (c1, c2) => { const g = x.createRadialGradient(W * .4, W * .35, 8, W / 2, W / 2, W * .75); g.addColorStop(0, c1); g.addColorStop(1, c2); return g; };
    switch (st.mat) {
      case 'marble': {
        x.fillStyle = grad(a, a); x.fillRect(0, 0, W, W);
        for (let i = 0; i < 7; i++) {
          x.strokeStyle = b; x.globalAlpha = .25 + rnd() * .45; x.lineWidth = 1 + rnd() * 4; x.beginPath();
          let px = rnd() * W, py = -10; x.moveTo(px, py);
          for (let k = 0; k < 6; k++) { const nx = px + (rnd() - .5) * 90, ny = py + 40 + rnd() * 20; x.quadraticCurveTo(px + (rnd() - .5) * 60, (py + ny) / 2, nx, ny); px = nx; py = ny; }
          x.stroke();
        }
        x.globalAlpha = 1; break;
      }
      case 'wood': {
        x.fillStyle = a; x.fillRect(0, 0, W, W);
        const off = rnd() * 40;
        for (let y = -20; y < W + 20; y += 3 + rnd() * 5) {
          x.strokeStyle = b; x.globalAlpha = .18 + rnd() * .35; x.lineWidth = 1 + rnd() * 2.5; x.beginPath();
          for (let xx = 0; xx <= W; xx += 12) x.lineTo(xx, y + Math.sin((xx + off) / 23 + y / 40) * 6 + Math.sin(xx / 7) * 1.2);
          x.stroke();
        }
        x.globalAlpha = .35; x.fillStyle = b; x.beginPath(); x.ellipse(rnd() * W, rnd() * W, 6 + rnd() * 8, 3 + rnd() * 4, rnd() * 3, 0, 7); x.fill(); x.globalAlpha = 1; break;
      }
      case 'bone': {
        x.fillStyle = grad(a, b); x.fillRect(0, 0, W, W);
        for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(90,60,30,${rnd() * .18})`; x.fillRect(rnd() * W, rnd() * W, 1 + rnd() * 2, 1 + rnd() * 2); }
        for (let i = 0; i < 3; i++) { x.strokeStyle = 'rgba(90,60,30,.18)'; x.lineWidth = 1; x.beginPath(); let px = rnd() * W, py = rnd() * W; x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (rnd() - .5) * 40; py += (rnd() - .5) * 40; x.lineTo(px, py); } x.stroke(); }
        break;
      }
      case 'starry': {
        x.fillStyle = a; x.fillRect(0, 0, W, W);
        for (let i = 0; i < 5; i++) { const g = x.createRadialGradient(rnd() * W, rnd() * W, 2, rnd() * W, rnd() * W, 40 + rnd() * 60); g.addColorStop(0, b); g.addColorStop(1, 'transparent'); x.globalAlpha = .35 + rnd() * .3; x.fillStyle = g; x.fillRect(0, 0, W, W); }
        x.globalAlpha = 1;
        for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(255,255,255,${.4 + rnd() * .6})`; const r = rnd() < .9 ? .6 + rnd() : 1.6 + rnd(); x.beginPath(); x.arc(rnd() * W, rnd() * W, r, 0, 7); x.fill(); }
        break;
      }
      case 'metal': {
        x.fillStyle = a; x.fillRect(0, 0, W, W);
        for (let y = 0; y < W; y += 2) { x.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '0,0,0'},${rnd() * .08})`; x.fillRect(0, y, W, 1); }
        x.strokeStyle = b; x.globalAlpha = .5; x.lineWidth = 5; x.strokeRect(10, 10, W - 20, W - 20); x.globalAlpha = 1; break;
      }
      case 'obsidian': {
        x.fillStyle = grad(a, '#050507'); x.fillRect(0, 0, W, W);
        const g = x.createLinearGradient(0, 0, W, W); g.addColorStop(0, 'transparent'); g.addColorStop(.5, b); g.addColorStop(1, 'transparent');
        x.globalAlpha = .28; x.fillStyle = g; x.fillRect(0, 0, W, W); x.globalAlpha = 1; break;
      }
      case 'pearl': {
        x.fillStyle = grad('#ffffff', a); x.fillRect(0, 0, W, W);
        for (let i = 0; i < 4; i++) { const g = x.createRadialGradient(rnd() * W, rnd() * W, 4, rnd() * W, rnd() * W, 70); g.addColorStop(0, b); g.addColorStop(1, 'transparent'); x.globalAlpha = .3; x.fillStyle = g; x.fillRect(0, 0, W, W); }
        x.globalAlpha = 1; break;
      }
      case 'gem': case 'glass': {
        x.fillStyle = grad(b, a); x.fillRect(0, 0, W, W);
        x.globalAlpha = .25; x.fillStyle = '#fff';
        for (let i = 0; i < 3; i++) { x.beginPath(); const cx = rnd() * W, cy = rnd() * W; x.moveTo(cx, cy); x.lineTo(cx + 40 + rnd() * 40, cy + 10); x.lineTo(cx + 10, cy + 40 + rnd() * 30); x.fill(); }
        x.globalAlpha = 1; break;
      }
      default: {   // resin: a soft swirl of the second colour
        x.fillStyle = grad(a, a); x.fillRect(0, 0, W, W);
        for (let i = 0; i < 4; i++) { x.strokeStyle = b; x.globalAlpha = .22 + rnd() * .2; x.lineWidth = 8 + rnd() * 18; x.beginPath(); x.arc(rnd() * W, rnd() * W, 30 + rnd() * 70, rnd() * 6, rnd() * 6 + 2); x.stroke(); }
        x.globalAlpha = 1;
        const g = x.createRadialGradient(80, 70, 6, 96, 96, 120); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(0,0,0,.2)'); x.fillStyle = g; x.fillRect(0, 0, W, W);
      }
    }
  }
  function numText(x, st, n, sides, col, shadow) {
    const W = 192, fs = (sides >= 20 ? 66 : sides >= 10 ? 76 : 88) * (st.font === 1 ? 1.3 : 1);
    x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = FONTS[st.font || 0].replace('{s}', fs | 0);
    if (shadow) { x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowOffsetY = 3; x.shadowBlur = 3; }
    x.fillText(String(n), W / 2, W / 2 + 6);
    x.shadowColor = 'transparent';
    if ((n === 6 || n === 9) && sides > 6) x.fillRect(W / 2 - 26, W / 2 + 46, 52, 7);
  }
  function faceTex(st, n, sides, fi) {
    const key = JSON.stringify(st) + '|' + n + '/' + sides;
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = c.height = 192;
    const x = c.getContext('2d');
    paintBody(x, 192, st, rngOf(key + fi));
    numText(x, st, n, sides, st.ink, true);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    let glow = null;
    if (st.glow) {
      const g = document.createElement('canvas'); g.width = g.height = 192; const gx = g.getContext('2d');
      gx.fillStyle = '#000'; gx.fillRect(0, 0, 192, 192); gx.shadowColor = '#fff'; gx.shadowBlur = 10; numText(gx, st, n, sides, '#fff', false);
      glow = new T.CanvasTexture(g); glow.colorSpace = T.SRGBColorSpace;
    }
    return (texCache[key] = { map: t, glow });
  }
  let envTex = null;
  function env(renderer_) {   // a soft painted room for shiny dice to reflect
    if (envTex) return envTex;
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#fff6e0'); g.addColorStop(.45, '#a08060'); g.addColorStop(.55, '#3a2a1c'); g.addColorStop(1, '#120c08');
    x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    [[40, 22, 26, '#ffffff'], [170, 30, 18, '#ffe2a8'], [230, 50, 10, '#bfe0ff']].forEach(([px, py, r, col]) => { const h = x.createRadialGradient(px, py, 1, px, py, r); h.addColorStop(0, col); h.addColorStop(1, 'transparent'); x.fillStyle = h; x.fillRect(0, 0, 256, 128); });
    const tx = new T.CanvasTexture(c); tx.mapping = T.EquirectangularReflectionMapping; tx.colorSpace = T.SRGBColorSpace;
    const pm = new T.PMREMGenerator(renderer_); envTex = pm.fromEquirectangular(tx).texture; pm.dispose();
    return envTex;
  }
  function material(st, f) {
    const o = { map: f.map, flatShading: true };
    if (f.glow) { o.emissiveMap = f.glow; o.emissive = new T.Color(st.ink); o.emissiveIntensity = 1.6; }
    switch (st.mat) {
      case 'metal': return new T.MeshStandardMaterial(Object.assign(o, { metalness: 1, roughness: .3 }));
      case 'gem': return new T.MeshPhysicalMaterial(Object.assign(o, { roughness: .06, transmission: .55, thickness: 1.2, ior: 1.7, clearcoat: 1, transparent: true, opacity: .96 }));
      case 'glass': return new T.MeshPhysicalMaterial(Object.assign(o, { roughness: .02, transmission: .85, thickness: .6, ior: 1.5, clearcoat: 1, transparent: true, opacity: .9 }));
      case 'obsidian': return new T.MeshPhysicalMaterial(Object.assign(o, { roughness: .08, metalness: .2, clearcoat: 1, clearcoatRoughness: .05 }));
      case 'pearl': return new T.MeshPhysicalMaterial(Object.assign(o, { roughness: .25, iridescence: 1, iridescenceIOR: 1.6, clearcoat: .6 }));
      case 'starry': return new T.MeshPhysicalMaterial(Object.assign(o, { roughness: .15, clearcoat: 1 }));
      case 'marble': return new T.MeshPhysicalMaterial(Object.assign(o, { roughness: .22, clearcoat: .7 }));
      case 'bone': return new T.MeshStandardMaterial(Object.assign(o, { roughness: .75 }));
      case 'wood': return new T.MeshStandardMaterial(Object.assign(o, { roughness: .6 }));
      default: return new T.MeshPhysicalMaterial(Object.assign(o, { roughness: .3, clearcoat: .5 }));
    }
  }
  // geometry with one material group per face and a face table {normal, value}
  function d10Tris() {
    const k = .1056, P = [], top = [0, 1, 0], bot = [0, -1, 0];
    const U = j => [Math.cos(j * 1.2566), k, Math.sin(j * 1.2566)], L = j => [Math.cos(j * 1.2566 + .6283), -k, Math.sin(j * 1.2566 + .6283)];
    const faces = [];
    for (let j = 0; j < 5; j++) faces.push([[top, U(j), L(j)], [top, L(j), U(j + 1)]]);
    for (let j = 0; j < 5; j++) faces.push([[bot, L(j), U(j + 1)], [bot, U(j + 1), L(j + 1)]]);
    return faces;
  }
  function build(sides) {
    let faces = [];
    if (sides === 10) faces = d10Tris().map(f => f.map(tri => tri.map(v => new T.Vector3(...v).multiplyScalar(1.1))));
    else {
      let g = sides === 4 ? new T.TetrahedronGeometry(1.25) : sides === 6 ? new T.BoxGeometry(1.45, 1.45, 1.45) :
        sides === 8 ? new T.OctahedronGeometry(1.2) : sides === 12 ? new T.DodecahedronGeometry(1.15) : new T.IcosahedronGeometry(1.2);
      g = g.toNonIndexed();
      const p = g.attributes.position, tris = [];
      for (let i = 0; i < p.count; i += 3) tris.push([0, 1, 2].map(k => new T.Vector3(p.getX(i + k), p.getY(i + k), p.getZ(i + k))));
      const norm = t => new T.Vector3().subVectors(t[1], t[0]).cross(new T.Vector3().subVectors(t[2], t[0])).normalize();
      for (const t of tris) {
        const n = norm(t);
        const f = faces.find(F => F.n.dot(n) > .995);
        if (f) f.tris.push(t); else faces.push({ n, tris: [t] });
      }
      faces = faces.map(f => f.tris);
    }
    const pos = [], uv = [], groups = [], table = [];
    let idx = 0;
    faces.forEach((tris, fi) => {
      const c = new T.Vector3(); let cnt = 0;
      tris.forEach(t => t.forEach(v => { c.add(v); cnt++; }));
      c.divideScalar(cnt);
      let n = new T.Vector3();
      tris.forEach(t => {
        let tn = new T.Vector3().subVectors(t[1], t[0]).cross(new T.Vector3().subVectors(t[2], t[0]));
        if (tn.dot(c) < 0) { t.reverse(); tn.negate(); }
        n.add(tn);
      });
      n.normalize();
      const u = new T.Vector3().subVectors(tris[0][0], c); u.sub(n.clone().multiplyScalar(u.dot(n))).normalize();
      const v = new T.Vector3().crossVectors(n, u);
      let R = 0; tris.forEach(t => t.forEach(p => { R = Math.max(R, p.distanceTo(c)); }));
      if (sides === 10) {   // point the number along the kite's long axis
        const apex = tris[0][0]; u.subVectors(apex, c); u.sub(n.clone().multiplyScalar(u.dot(n))).normalize(); v.crossVectors(n, u);
      }
      const start = idx;
      tris.forEach(t => t.forEach(p => {
        pos.push(p.x, p.y, p.z);
        const d = new T.Vector3().subVectors(p, c);
        let a = d.dot(u) / (R * 2.1), b = d.dot(v) / (R * 2.1);
        if (sides === 10) { const tmp = a; a = b; b = -tmp; }
        uv.push(.5 + a, .5 + b); idx++;
      }));
      groups.push([start, idx - start, fi]);
      table.push({ n, value: fi + 1 });
    });
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    groups.forEach(g => geo.addGroup(...g));
    geo.computeVertexNormals();
    return { geo, table };
  }
  const geoCache = {};
  function makeDie(sides, color) {
    if (!geoCache[sides]) geoCache[sides] = build(sides);
    const { geo, table } = geoCache[sides], st = sty(color);
    const mats = table.map((f, i) => material(st, faceTex(st, sides === 100 ? f.value * 10 : f.value, sides, i)));
    const m = new T.Mesh(geo, mats);
    m.userData.table = table;
    return m;
  }
  function clear() { live.forEach(d => { scene.remove(d.mesh); d.mesh.material.forEach(m => m.dispose()); }); live = []; }
  function frame(t0) {
    const now = performance.now();
    let moving = false;
    for (const d of live) {
      if (d.idle) continue;
      const t = Math.min(1, (now - d.start) / d.dur);
      if (t < 1) moving = true;
      if (t <= 0) continue;
      const e = 1 - Math.pow(1 - t, 3);
      d.mesh.position.x = d.from.x + (d.to.x - d.from.x) * e;
      d.mesh.position.z = d.from.z + (d.to.z - d.from.z) * e;
      d.mesh.position.y = .9 + Math.abs(Math.sin(t * Math.PI * 3.2)) * 1.8 * Math.pow(1 - t, 2);
      if (t < .62) {
        const sp = (1 - t / .62) * d.spin;
        d.mesh.rotateOnWorldAxis(d.axis, sp * .016 * 60 / 60);
        d.q0 = d.mesh.quaternion.clone();
      } else {
        const k = Math.min(1, (t - .62) / .38), s = k * k * (3 - 2 * k);
        if (!d.q0) d.q0 = d.mesh.quaternion.clone();
        d.mesh.quaternion.copy(d.q0).slerp(d.qf, s);
      }
      if (d.glow != null) d.mesh.scale.setScalar(1 + (t >= 1 ? d.glow : 0));
      if (t >= 1 && !d.landed) { d.landed = true; sfx('land'); }
    }
    if (idle) {
      for (const d of live) { d.mesh.rotation.y += .01; d.mesh.position.y = .9 + Math.sin(now / 300 + d.to.x) * .12; }
      moving = true;
    }
    renderer.render(scene, camera);
    if (moving) raf = requestAnimationFrame(frame); else raf = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  const up = () => new T.Vector3(0, 12, 5.2).normalize();
  function finalQuat(mesh, value) {
    const f = mesh.userData.table.find(x => x.value === value) || mesh.userData.table[0];
    const q = new T.Quaternion().setFromUnitVectors(f.n.clone().normalize(), up());
    const tw = new T.Quaternion().setFromAxisAngle(up(), (Math.random() - .5) * .9);
    return tw.multiply(q);
  }
  function spread(n) { const w = Math.min(2.2, 6 / Math.max(1, n)); return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * w); }
  function showTray(label) {
    tray.classList.add('on'); lab.innerHTML = label || ''; res.innerHTML = ''; tap.classList.add('hidden');
  }
  let hideT = 0, waiting = null;
  function arm() {
    if (!waiting) return;
    clearTimeout(hideT);
    showTray(waiting.label);
    tray.classList.add('wait'); tap.classList.remove('hidden');
    if (!fallback) {
      size(); clear(); idle = true;
      const xs = spread(waiting.sides.length);
      waiting.sides.forEach((sd, i) => { const m = makeDie(sd, waiting.color); m.position.set(xs[i], .9, .4); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); scene.add(m); live.push({ mesh: m, idle: true, to: m.position.clone() }); });
      kick();
    } else fb(waiting.sides.map(() => ({ color: waiting.color })), waiting.label);
  }
  tray.addEventListener('pointerdown', () => {
    if (!waiting || !tray.classList.contains('wait')) return;
    const w = waiting; waiting = null;
    tray.classList.remove('wait'); tap.classList.add('hidden'); idle = false; ac(); sfx('clack');
    w.res();
  });
  function hide(ms = 1400) { clearTimeout(hideT); hideT = setTimeout(() => { if (waiting) return arm(); tray.classList.remove('on', 'wait'); idle = false; }, ms); }
  // ---- 2D fallback
  function fb(dice, label, result, wait) {
    showTray(label);
    const box = $('.felt', tray);
    $$('.fbd', box).forEach(e => e.remove());
    const els = dice.map((d, i) => { const e = document.createElement('div'); e.className = 'fbd'; e.style.cssText = `position:absolute;top:70px;left:calc(50% + ${(i - (dice.length - 1) / 2) * 70}px - 28px);width:56px;height:56px;display:grid;place-items:center;background:${sty(d.color).a};color:${sty(d.color).ink};font:800 24px Cinzel,serif;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)`; e.textContent = '?'; box.appendChild(e); return e; });
    return { els };
  }
  return {
    // Show dice waiting to be tapped. Resolves when the player taps the tray. If another animation borrows the
    // tray meanwhile, the waiting dice come back afterwards.
    async prompt(label, sides = [20], color = 'd20') {
      await init();
      return new Promise(res_ => { waiting = { label, sides, color, res: res_ }; arm(); sfx('turn'); });
    },
    // Throw dice that land on the given values. dice: [{sides, value, color, dim}]. Resolves when they've landed.
    async throw(dice, label, result, opts = {}) {
      await init();
      clearTimeout(hideT);
      tray.classList.remove('wait'); tap.classList.add('hidden');
      if (!opts.keepLabel) showTray(label); else tray.classList.add('on');
      const dur = Q.fast ? 350 : (opts.quick ? 650 : 1050);
      if (fallback) {
        const { els } = fb(dice, label);
        const t0 = performance.now();
        await new Promise(r => { (function f() { const t = performance.now() - t0; els.forEach((e, i) => { e.textContent = t < dur ? (1 + Math.random() * dice[i].sides | 0) : dice[i].value; e.style.transform = t < dur ? `rotate(${t * .8}deg)` : 'none'; e.style.opacity = dice[i].dim ? .4 : 1; }); if (t < dur) requestAnimationFrame(f); else r(); })(); });
      } else {
        size(); clear(); idle = false;
        if (!opts.quiet) sfx('clack');
        const xs = spread(dice.length);
        dice.forEach((d, i) => {
          const m = makeDie(d.sides, d.color);
          const from = new T.Vector3(-6 + Math.random() * 1.5, 2, 2.6 + Math.random());
          m.position.copy(from);
          m.quaternion.setFromEuler(new T.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
          scene.add(m);
          live.push({ mesh: m, from, to: new T.Vector3(xs[i], .9, .2 + (i % 2) * .5), start: performance.now() + i * 60, dur, spin: 9 + Math.random() * 6,
            axis: new T.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(), qf: finalQuat(m, d.value), q0: null, landed: false, glow: d.dim ? -.25 : (d.glow ? .15 : 0) });
          if (d.dim) m.material.forEach(mm => { mm.transparent = true; mm.opacity = .45; });
        });
        kick();
        await sleep(dur + 60 * dice.length + 30);
      }
      if (result) res.innerHTML = result;
      if (waiting) { clearTimeout(hideT); hideT = setTimeout(arm, opts.hold || (Q.fast ? 400 : 1100)); }
      else if (!opts.stay) hide(opts.hold || (Q.fast ? 500 : 1500));
    },
    hide, init,
    // forget a waiting prompt (the player rolled with a button instead of tapping the dice)
    cancel() { if (!waiting) return; const w = waiting; waiting = null; tray.classList.remove('wait'); tap.classList.add('hidden'); idle = false; if (!fallback) clear(); hide(500); w.res(); },
    // A little turntable of dice in its own canvas, for the dice workshop. Returns { set(style), roll(), stop() }.
    async preview(canvas) {
      await init();
      if (fallback) return null;
      const r2 = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
      r2.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      const sc = new T.Scene(); sc.environment = env(r2);
      sc.add(new T.AmbientLight(0xffffff, .4));
      const l = new T.DirectionalLight(0xffffff, 1.8); l.position.set(3, 8, 6); sc.add(l);
      const l2 = new T.DirectionalLight(0xffc890, .7); l2.position.set(-5, 4, -3); sc.add(l2);
      const cam = new T.PerspectiveCamera(32, 1, .1, 100); cam.position.set(0, 5.2, 12.5); cam.lookAt(0, .1, 0);
      const SIDES = [4, 6, 8, 10, 12, 20, 20], dice_ = [];
      let style = COLORS.d20, run = true, spinT = 0;
      function set(st) {
        style = st || COLORS.d20;
        dice_.forEach(d => { sc.remove(d.m); d.m.material.forEach(m => m.dispose()); }); dice_.length = 0;
        SIDES.forEach((sd, i) => {
          const m = makeDie(sd, style), big = i === 6;
          const ang = i / 6 * Math.PI * 2;
          m.position.set(big ? 0 : Math.cos(ang) * 3, big ? .6 : 0, big ? 0 : Math.sin(ang) * 1.6);
          m.scale.setScalar(big ? 1.45 : .78);
          m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
          sc.add(m); dice_.push({ m, big, ang, v: 0 });
        });
      }
      function roll() { spinT = performance.now(); dice_.forEach(d => d.v = 14 + Math.random() * 8); sfx('clack'); }
      function loop() {
        if (!run) return;
        const rc = canvas.getBoundingClientRect();
        if (rc.width && (canvas.width !== (rc.width * r2.getPixelRatio() | 0))) { r2.setSize(rc.width, rc.height, false); cam.aspect = rc.width / rc.height; cam.updateProjectionMatrix(); }
        const now = performance.now();
        dice_.forEach((d, i) => {
          d.v *= .955;
          d.m.rotation.x += .004 + d.v * .016; d.m.rotation.y += .007 + d.v * .02;
          const base = d.big ? .6 : 0, hop = d.v > .4 ? Math.abs(Math.sin((now - spinT) / 140 + i)) * d.v * .06 : 0;
          d.m.position.y = base + Math.sin(now / 600 + i) * .08 + hop;
          if (!d.big) { d.ang += .002; d.m.position.x = Math.cos(d.ang) * 3; d.m.position.z = Math.sin(d.ang) * 1.6; }
        });
        r2.render(sc, cam);
        requestAnimationFrame(loop);
      }
      set(style); loop();
      return { set, roll, stop() { run = false; dice_.forEach(d => d.m.material.forEach(m => m.dispose())); r2.dispose(); } };
    },
    // a d20 test result: dice + text, with fanfare for 20s and a groan for 1s
    async d20(r, label, extraText, opts = {}) {
      const rolls = r.d20.rolls || [r.d20.v];
      const kept = r.d20.v;
      let keptDone = false;
      const dd = rolls.map(v => { const k = !keptDone && v === kept; if (k) keptDone = true; return { sides: 20, value: v, color: opts.color || 'd20', dim: rolls.length > 1 && !k, glow: k && rolls.length > 1 }; });
      (r.extra || []).forEach(x => (x.roll.dice || []).forEach(d => dd.push({ sides: d.d, value: d.v, color: 'gold' })));
      await this.throw(dd, label, extraText, opts);
      if (kept === 20 && !opts.quiet) { sfx('crit'); confetti(opts.small ? 60 : 160); } else if (kept === 1 && !opts.quiet) sfx('fumble');
    },
    async damage(roll, label, result, color = 'dmg', opts = {}) {
      const dd = (roll.dice || []).slice(0, 12).map(d => ({ sides: d.d, value: d.v, color }));
      if (!dd.length) { if (result) { showTray(label); res.innerHTML = result; hide(900); } return; }
      await this.throw(dd, label, result, opts);
    },
  };
})();
