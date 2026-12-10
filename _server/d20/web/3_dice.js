
// =====================================================================================================  DICE
// Chunky 3D dice drawn with three.js. The server rolls; these tumble and land on the server's numbers.
const Dice = (() => {
  let T = null, ready = null, renderer, scene, camera, cv, live = [], raf = 0, idle = false, fallback = false;
  const tray = $('#tray'), lab = $('.lab', tray), res = $('.res', tray), tap = $('.tap', tray);
  const COLORS = { d20: ['#9b2318', '#ffe7a8'], d20b: ['#3e4f8f', '#ffe7a8'], dmg: ['#efe3c8', '#2a1a10'], heal: ['#2f7a35', '#fff4d8'],
    mon: ['#3b3b3b', '#f0f0f0'], gold: ['#d6a943', '#2a1806'] };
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
      scene.add(new T.AmbientLight(0xffffff, .65));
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
  function faceTex(bg, fg, n, sides) {
    const key = bg + fg + n + '/' + sides;
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, 128, 128);
    const g = x.createRadialGradient(64, 54, 6, 64, 64, 80); g.addColorStop(0, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(0,0,0,.18)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    const fs = sides >= 20 ? 46 : sides >= 10 ? 52 : 60;
    x.font = '800 ' + fs + 'px Cinzel, Georgia, serif';
    x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowOffsetY = 2; x.shadowBlur = 2;
    const s = String(n);
    x.fillText(s, 64, 68);
    if (n === 6 || n === 9) { x.fillRect(46, 96, 36, 6); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    texCache[key] = t;
    return t;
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
  function makeDie(sides, colors) {
    if (!geoCache[sides]) geoCache[sides] = build(sides);
    const { geo, table } = geoCache[sides];
    const mats = table.map(f => new T.MeshStandardMaterial({ map: faceTex(colors[0], colors[1], sides === 100 ? f.value * 10 : f.value, sides), roughness: .38, metalness: .05, flatShading: true }));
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
      waiting.sides.forEach((sd, i) => { const m = makeDie(sd, COLORS[waiting.color] || COLORS.d20); m.position.set(xs[i], .9, .4); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); scene.add(m); live.push({ mesh: m, idle: true, to: m.position.clone() }); });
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
    const els = dice.map((d, i) => { const e = document.createElement('div'); e.className = 'fbd'; e.style.cssText = `position:absolute;top:70px;left:calc(50% + ${(i - (dice.length - 1) / 2) * 70}px - 28px);width:56px;height:56px;display:grid;place-items:center;background:${(COLORS[d.color] || COLORS.d20)[0]};color:${(COLORS[d.color] || COLORS.d20)[1]};font:800 24px Cinzel,serif;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)`; e.textContent = '?'; box.appendChild(e); return e; });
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
          const m = makeDie(d.sides, COLORS[d.color] || COLORS.d20);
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
