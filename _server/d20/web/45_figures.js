// =====================================================================================================  FIGURES
// 3D people and creatures, built in code from simple shapes with a painted toon look and ink outlines.
// Fig.hero(c, look) dresses a hero from their sheet (species, look, armour, weapons); Fig.monster(...) lives in the
// battle part. Every figure is a rig of joints; Fig.play(rig, 'melee') etc. animate it (see ANIMS).
let THREE_ = null;
async function loadThree() {
  if (THREE_) return THREE_;
  try { THREE_ = await import('/shared/three.module.min.js'); } catch (e) {
    try { THREE_ = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'); } catch (e2) { THREE_ = null; } }
  return THREE_;
}
const Fig = (() => {
  let T = null, toonGrad = null;
  const matCache = {}, texCache = {};
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const seeded = s => { let h = (s | 0) * 2654435761 + 1013904223; return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; };
  function shade(hex, k) { const c = new T.Color(hex); const h = {}; c.getHSL(h); c.setHSL(h.h, h.s, clamp(h.l * k, 0, 1)); return '#' + c.getHexString(); }

  // ---- materials: 3-step toon shading, plus real shine for metal; an ink outline drawn by pushing back faces out
  function toon(col, o = {}) {
    const key = 'toon' + col + JSON.stringify(o);
    if (matCache[key]) return matCache[key];
    if (!toonGrad) {
      const d = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]);
      toonGrad = new T.DataTexture(d, 3, 1, T.RGBAFormat); toonGrad.minFilter = toonGrad.magFilter = T.NearestFilter; toonGrad.needsUpdate = true;
    }
    const m = new T.MeshToonMaterial(Object.assign({ color: new T.Color(col), gradientMap: toonGrad }, o));
    return (matCache[key] = m);
  }
  function metal(col, rough = .32) {
    const key = 'metal' + col + rough;
    return matCache[key] || (matCache[key] = new T.MeshStandardMaterial({ color: new T.Color(col), metalness: .85, roughness: rough }));
  }
  function texMat(tex, o = {}) { return new T.MeshToonMaterial(Object.assign({ map: tex, gradientMap: toonGrad || (toon('#fff'), toonGrad) }, o)); }
  let outlineMat = null;
  function outline(mesh, w = .012) {
    if (!outlineMat) outlineMat = new T.ShaderMaterial({ side: T.BackSide, uniforms: { w: { value: 1 } },
      vertexShader: 'uniform float w; attribute float ow; void main(){ vec3 p = position + normal * ow; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.); }',
      fragmentShader: 'void main(){ gl_FragColor = vec4(.09,.06,.04,1.); }' });
    const g = mesh.geometry, n = g.attributes.position.count;
    if (!g.attributes.ow) g.setAttribute('ow', new T.Float32BufferAttribute(new Float32Array(n).fill(w), 1));
    const o = new T.Mesh(g, outlineMat); o.raycast = () => { }; mesh.add(o);
    return mesh;
  }
  function M(geo, mat, line = .012) { const m = new T.Mesh(geo, mat); m.castShadow = true; if (line) outline(m, line); return m; }
  function cap(r, len, mat, line) { const m = M(new T.CapsuleGeometry(r, len, 4, 10), mat, line); m.position.y = -len / 2 - r * .3; return m; }
  function ball(r, mat, line, sx = 1, sy = 1, sz = 1) { const m = M(new T.SphereGeometry(r, 16, 12), mat, line); m.scale.set(sx, sy, sz); return m; }
  function box(w, h, d, mat, line) { return M(new T.BoxGeometry(w, h, d), mat, line); }
  function cyl(r1, r2, h, mat, line, seg = 14, open = false) { return M(new T.CylinderGeometry(r1, r2, h, seg, 1, open), mat, line); }
  function joint(parent, name, x = 0, y = 0, z = 0) { const g = new T.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; }

  // ---- painted textures
  function canvasTex(key, w, h, paint) {
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    return (texCache[key] = t);
  }
  // a face painted onto the front of the head sphere (front = u 0.25 on three's sphere)
  function faceTex(o) {
    return canvasTex('face' + JSON.stringify(o), 512, 256, (x, W, H) => {
      x.fillStyle = o.skin; x.fillRect(0, 0, W, H);
      const cx = W * .25, ey = H * .47, gap = o.snout ? 64 : 36;
      if (o.marks) { x.strokeStyle = shade(o.skin, .55); x.lineWidth = 5; [[-1], [1]].forEach(([s]) => { x.beginPath(); x.moveTo(cx + s * 60, ey - 40); x.lineTo(cx + s * 44, ey + 30); x.lineTo(cx + s * 58, ey + 60); x.stroke(); }); }
      x.fillStyle = 'rgba(255,120,110,.18)'; [-1, 1].forEach(s => { x.beginPath(); x.ellipse(cx + s * (gap + 16), ey + 30, 16, 9, 0, 0, 7); x.fill(); });
      [-1, 1].forEach(s => {
        const ex = cx + s * gap;
        x.fillStyle = '#fbf6ee'; x.beginPath(); x.ellipse(ex, ey, 13, 10, 0, 0, 7); x.fill();
        x.fillStyle = o.eye; x.beginPath(); x.arc(ex + s * 1, ey + 1, 7.5, 0, 7); x.fill();
        x.fillStyle = '#100808'; x.beginPath(); x.arc(ex + s * 1, ey + 1, 3.6, 0, 7); x.fill();
        x.fillStyle = '#fff'; x.beginPath(); x.arc(ex - 2.5, ey - 3, 2.2, 0, 7); x.fill();
        x.strokeStyle = '#2a1a10'; x.lineWidth = 3; x.beginPath(); x.ellipse(ex, ey, 13, 10, 0, Math.PI * 1.05, Math.PI * 1.95); x.stroke();
        x.strokeStyle = o.brow; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.moveTo(ex - s * 14, ey - 19 + (o.fierce ? 4 : 0)); x.lineTo(ex + s * 10, ey - 21 - (o.fierce ? 4 : 0)); x.stroke();
      });
      if (!o.snout) {
        x.strokeStyle = shade(o.skin, .62); x.lineWidth = 4; x.lineCap = 'round';
        x.beginPath(); x.moveTo(cx - 14, ey + 52); x.quadraticCurveTo(cx, ey + 60 + (o.smile ? 6 : 0), cx + 14, ey + 52); x.stroke();
        x.fillStyle = shade(o.skin, .8); x.beginPath(); x.ellipse(cx, ey + 26, 7, 5, 0, 0, 7); x.fill();
      }
      if (o.freckles) { const r = seeded(o.seed); x.fillStyle = shade(o.skin, .7); for (let i = 0; i < 24; i++) { x.beginPath(); x.arc(cx + (r() - .5) * 110, ey + 18 + r() * 22, 1.6, 0, 7); x.fill(); } }
    });
  }
  function patternTex(kind, col) {
    return canvasTex('pat' + kind + col, 128, 128, (x, W, H) => {
      x.fillStyle = col; x.fillRect(0, 0, W, H);
      if (kind === 'chain') { x.strokeStyle = shade(col, .55); x.lineWidth = 2; for (let y = 0; y < H + 8; y += 8) for (let i = 0; i < W + 8; i += 8) { x.beginPath(); x.arc(i + (y / 8 % 2) * 4, y, 3.4, 0, 7); x.stroke(); } x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, 0, W, 4); }
      if (kind === 'scale') { for (let y = -8; y < H + 8; y += 10) for (let i = -8; i < W + 8; i += 12) { const ox = (Math.round(y / 10) % 2) * 6; x.fillStyle = shade(col, .7 + ((i + y) % 3) * .1); x.beginPath(); x.arc(i + ox, y, 7, 0, Math.PI); x.fill(); x.strokeStyle = shade(col, .45); x.lineWidth = 1.5; x.stroke(); } }
      if (kind === 'studs') { x.fillStyle = shade(col, .8); for (let y = 6; y < H; y += 14) for (let i = 6; i < W; i += 14) { x.fillStyle = '#c8c0a8'; x.beginPath(); x.arc(i, y, 2.6, 0, 7); x.fill(); } }
      if (kind === 'quilt') { x.strokeStyle = shade(col, .7); x.lineWidth = 2; for (let i = -W; i < W * 2; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + H, H); x.stroke(); x.beginPath(); x.moveTo(i + H, 0); x.lineTo(i, H); x.stroke(); } }
      if (kind === 'fur') { const r = seeded(7); for (let i = 0; i < 500; i++) { x.strokeStyle = shade(col, .6 + r() * .7); x.lineWidth = 1.5; const px = r() * W, py = r() * H; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 6, py + 6 + r() * 6); x.stroke(); } }
      if (kind === 'cloth') { const r = seeded(3); for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},.05)`; x.fillRect(r() * W, r() * H, 1 + r() * 30, 1); } }
      if (kind === 'wood') { for (let y = 0; y < H; y += 3) { x.strokeStyle = `rgba(40,20,5,${.1 + (y * 7 % 11) / 40})`; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(40, y + 3, 80, y - 3, W, y + 1); x.stroke(); } }
    });
  }

  // ---- species and look
  const SKIN = { human: SKINS.human, elf: SKINS.human, dwarf: SKINS.human, halfling: SKINS.human, gnome: SKINS.human, orc: SKINS.orc, goliath: SKINS.goliath, tiefling: SKINS.tiefling };
  const BODY = {   // height, width, head size, leg share
    human: [1, 1, 1, 1], elf: [1.05, .9, .96, 1.04], dwarf: [.76, 1.3, 1.08, .82], halfling: [.62, .95, 1.16, .9], gnome: [.58, .9, 1.2, .88],
    orc: [1.06, 1.22, 1, 1], goliath: [1.18, 1.32, .95, 1.02], tiefling: [1, .98, 1, 1], dragonborn: [1.06, 1.18, 1.05, 1] };
  const CLASS_DEFAULT_HAT = { fighter: 5, wizard: 4, cleric: 6, rogue: 2, ranger: 2, barbarian: 1 };
  function lookOf(c, look) {
    const L = Object.assign({ skin: 0, hair: 0, eyes: 0, cloth: 0, style: 0, beard: 0, mark: 0, cloth2: 5, cloak: 0, hat: 0, build: 2, height: 2, horns: 0, seed: 1 }, look || c.look || {});
    const sp = c.species || 'human';
    const skin = sp === 'dragonborn' ? (DRAGON_SKIN[(c.species_opt || {}).dragon] || '#b8352d') : (SKIN[sp] || SKINS.human)[L.skin % 8];
    let hat = L.hat === 0 ? (L.mark === 3 ? 1 : CLASS_DEFAULT_HAT[c.cls] || 1) : L.hat;
    return { sp, L, skin, hair: HAIRS[L.hair % 10], eye: EYES[L.eyes % 6], cloth: CLOTHS[L.cloth % 12], cloth2: CLOTHS[L.cloth2 % 12], hat };
  }
  // which weapons to show: main hand, off hand, and a stowed ranged weapon
  function gearOf(c) {
    const D = S.srd, inv = (c.inv || []).map(i => i.id), it = id => D.items[id] || {};
    const shield = c.equip && c.equip.shield;
    const weapons = inv.filter(id => it(id).k === 'weapon');
    const melee = weapons.filter(id => it(id).wkind === 'melee'), ranged = weapons.filter(id => it(id).wkind === 'ranged');
    const two = id => (it(id).props || []).includes('two-handed');
    let main = shield ? melee.find(id => !two(id)) : melee[0];
    if (c.cls === 'wizard' || (c.cls === 'cleric' && !shield)) main = melee.find(id => /quarterstaff/.test(id)) || (c.cls === 'wizard' ? 'quarterstaff' : main);
    let off = null;
    if (!shield && main && !two(main)) off = melee.find(id => id !== main && (it(id).props || []).includes('light') && (it(main).props || []).includes('light')) || null;
    if (c.cls === 'wizard' && !main) main = 'quarterstaff';
    const bow = ranged.find(id => /bow|crossbow/.test(id)) || null;
    if (c.cls === 'ranger' && bow && !main) main = bow;
    return { main: main || null, off, shield: shield || null, bow: bow !== main ? bow : null, armor: c.equip && c.equip.armor, focus: inv.includes('arcane-focus') ? 'orb' : inv.includes('holy-symbol') ? 'holy' : null };
  }

  // ---- weapons: built along +y from the grip (hand at the origin)
  const STEEL = '#c9d1d8', DARKWOOD = '#5a3a1f', GOLD = '#d6a943', LEATHER = '#6a4326';
  function weaponMesh(id) {
    const g = new T.Group(); g.name = 'weapon:' + id;
    const base = String(id || '').replace(/-plus-1$/, ''), magic = /-plus-1$/.test(id || '');
    const st = magic ? metal('#d8e6ff', .2) : metal(STEEL), wd = toon(DARKWOOD), lt = toon(LEATHER), gd = metal(GOLD, .3);
    const add = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
    const blade = (len, w, curve) => { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2 + (curve || 0) * .3, len * .85); s.lineTo(curve || 0, len); s.lineTo(w / 2, len * .82); s.lineTo(w / 2, 0); const geo = new T.ExtrudeGeometry(s, { depth: .012, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 1 }); geo.translate(0, 0, -.006); return M(geo, st, .006); };
    const hilt = (len) => { add(cyl(.018, .018, len, lt, .005), 0, -len / 2 + .04, 0); add(box(.16, .025, .04, gd, .005), 0, .05, 0); add(ball(.026, gd, .005), 0, -len + .03, 0); };
    switch (base) {
      case 'dagger': case 'sickle': hilt(.1); add(blade(base === 'sickle' ? .22 : .24, .045, base === 'sickle' ? .1 : 0), 0, .06, 0); break;
      case 'shortsword': case 'scimitar': case 'rapier': hilt(.12); add(blade(base === 'rapier' ? .72 : .52, base === 'rapier' ? .028 : .06, base === 'scimitar' ? .07 : 0), 0, .06, 0); if (base === 'rapier') add(new T.Mesh(new T.TorusGeometry(.05, .008, 6, 14, Math.PI), gd), 0, .03, 0, 0, Math.PI / 2, 0); break;
      case 'longsword': hilt(.18); add(blade(.78, .07), 0, .06, 0); break;
      case 'greatsword': hilt(.32); add(blade(1.05, .1), 0, .06, 0); break;
      case 'handaxe': case 'battleaxe': case 'greataxe': {
        const L = base === 'greataxe' ? 1.25 : base === 'battleaxe' ? .78 : .45;
        add(cyl(.02, .024, L, wd, .006), 0, L / 2 - .12, 0);
        const s = new T.Shape(); const r = base === 'greataxe' ? .24 : base === 'battleaxe' ? .17 : .11;
        s.moveTo(0, -r * .35); s.quadraticCurveTo(r * 1.3, -r, r * 1.25, 0); s.quadraticCurveTo(r * 1.3, r, 0, r * .35); s.lineTo(0, -r * .35);
        const geo = new T.ExtrudeGeometry(s, { depth: .014, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 1 }); geo.translate(.01, 0, -.007);
        const am = toon('#c4ccd4', { side: T.DoubleSide });
        add(M(geo, am, 0), 0, L - .2, 0); if (base === 'greataxe') add(M(geo.clone(), am, 0), 0, L - .2, 0, 0, Math.PI, 0); break;
      }
      case 'mace': case 'morningstar': case 'light-hammer': case 'warhammer': case 'war-pick': case 'maul': case 'club': case 'greatclub': {
        const L = base === 'maul' || base === 'greatclub' ? 1.15 : base === 'light-hammer' ? .4 : .62;
        add(cyl(.022, .024, L, wd, .006), 0, L / 2 - .12, 0);
        if (base === 'club' || base === 'greatclub') { add(cyl(base === 'greatclub' ? .09 : .06, .03, L * .55, wd, .008), 0, L * .62 - .12, 0); break; }
        if (base === 'mace' || base === 'morningstar') { add(ball(.075, st, .006), 0, L - .14, 0); if (base === 'morningstar') for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28, sp = new T.Mesh(new T.ConeGeometry(.018, .06, 5), st); sp.position.set(Math.cos(a) * .08, L - .14 + (i % 2 ? .03 : -.03), Math.sin(a) * .08); sp.lookAt(sp.position.x * 3, L - .14, sp.position.z * 3); sp.rotateX(Math.PI / 2); g.add(sp); } else for (let i = 0; i < 6; i++) { const f = box(.012, .1, .05, st, .004); f.position.set(0, L - .14, 0); f.rotation.y = i / 6 * Math.PI; f.translateZ(.06); g.add(f); } break; }
        const hw = base === 'maul' ? .3 : base === 'light-hammer' ? .14 : .22;
        add(box(hw, base === 'maul' ? .16 : .1, base === 'maul' ? .16 : .1, st, .006), 0, L - .16, 0);
        if (base === 'war-pick') add(new T.Mesh(new T.ConeGeometry(.03, .18, 6), st), .17, L - .16, 0, 0, 0, -Math.PI / 2);
        break;
      }
      case 'flail': add(cyl(.022, .024, .5, wd, .006), 0, .13, 0); for (let i = 0; i < 4; i++) add(new T.Mesh(new T.TorusGeometry(.016, .005, 4, 8), st), 0, .4 + i * .03, 0, 0, i % 2 * 1.57, 0); add(ball(.07, st, .006), 0, .55, 0); break;
      case 'quarterstaff': add(cyl(.026, .026, 1.75, wd, .007), 0, .3, 0); add(cyl(.032, .032, .06, gd, .005), 0, 1.1, 0); add(cyl(.032, .032, .06, gd, .005), 0, -.5, 0); break;
      case 'spear': case 'javelin': case 'pike': case 'lance': case 'trident': case 'glaive': case 'halberd': {
        const L = base === 'javelin' ? 1.2 : base === 'pike' || base === 'lance' ? 2.5 : base === 'spear' ? 1.7 : 1.9;
        add(cyl(.022, .022, L, wd, .006), 0, L / 2 - .5, 0);
        const top = L - .5;
        if (base === 'trident') { [-.06, 0, .06].forEach(x => add(new T.Mesh(new T.ConeGeometry(.016, .2, 5), st), x, top + .1, 0)); add(box(.16, .02, .02, st, .004), 0, top, 0); }
        else if (base === 'glaive') add(blade(.38, .09, .06), 0, top - .02, 0);
        else if (base === 'halberd') { add(blade(.22, .05), 0, top, 0); const s = new T.Shape(); s.moveTo(0, -.12); s.quadraticCurveTo(.22, -.08, .2, .05); s.lineTo(0, .08); const geo = new T.ExtrudeGeometry(s, { depth: .015, bevelEnabled: false }); add(M(geo, st, .005), .01, top - .12, -.007); }
        else add(M(new T.ConeGeometry(.04, base === 'lance' ? .4 : .22, 6), st, .005), 0, top + .1, 0);
        if (base === 'lance') add(new T.Mesh(new T.ConeGeometry(.08, .2, 10, 1, true), st), 0, .1, 0, Math.PI, 0, 0);
        break;
      }
      case 'shortbow': case 'longbow': {
        const R = base === 'longbow' ? .82 : .6;
        const curve = new T.QuadraticBezierCurve3(new T.Vector3(0, -R, 0), new T.Vector3(0, 0, .28), new T.Vector3(0, R, 0));
        add(M(new T.TubeGeometry(curve, 16, .022, 6), wd, .006), 0, 0, 0);
        const str = new T.Mesh(new T.CylinderGeometry(.004, .004, R * 2, 4), toon('#efe6d0')); str.name = 'string'; add(str, 0, 0, 0);
        add(cyl(.03, .03, .14, lt, .005), 0, 0, .14);
        g.userData.bow = true; break;
      }
      case 'light-crossbow': case 'heavy-crossbow': case 'hand-crossbow': {
        const L = base === 'hand-crossbow' ? .3 : base === 'heavy-crossbow' ? .75 : .6;
        add(box(.05, .06, L, wd, .006), 0, .05, L / 2 - .1);
        const curve = new T.QuadraticBezierCurve3(new T.Vector3(-L * .6, 0, 0), new T.Vector3(0, 0, .12), new T.Vector3(L * .6, 0, 0));
        add(M(new T.TubeGeometry(curve, 12, .015, 5), st, .005), 0, .08, L - .18);
        g.userData.xbow = true; break;
      }
      case 'sling': add(cyl(.006, .006, .5, lt, 0), 0, -.2, 0); add(ball(.035, lt, .005), 0, -.45, 0); break;
      case 'whip': { const pts = []; for (let i = 0; i < 12; i++) pts.push(new T.Vector3(Math.sin(i * .9) * .06 * i / 4, -i * .07, Math.cos(i * .9) * .06)); add(M(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 30, .012, 5), lt, .004), 0, 0, 0); add(cyl(.02, .02, .18, lt, .005), 0, .06, 0); break; }
      case 'pistol': case 'musket': { const L = base === 'musket' ? 1.1 : .32; add(cyl(.02, .02, L, metal('#555'), .005), 0, .05, L / 2, Math.PI / 2, 0, 0); add(box(.05, .12, .14, wd, .005), 0, -.03, .02); break; }
      case 'blowgun': add(cyl(.018, .018, 1.1, wd, .005), 0, .4, 0); break;
      case 'dart': add(new T.Mesh(new T.ConeGeometry(.014, .14, 5), st), 0, .07, 0); break;
      case 'orb': add(cyl(.026, .03, 1.65, wd, .007), 0, .28, 0); { const o = new T.Mesh(new T.SphereGeometry(.075, 16, 12), new T.MeshStandardMaterial({ color: '#9fd8ff', emissive: '#4aa8ff', emissiveIntensity: 1.6, roughness: .1 })); o.name = 'glow'; add(o, 0, 1.16, 0); } add(new T.Mesh(new T.TorusGeometry(.08, .012, 6, 12), gd), 0, 1.1, 0, Math.PI / 2, 0, 0); break;
      default: hilt(.12); add(blade(.5, .06), 0, .06, 0);
    }
    if (/quarterstaff|orb|spear|javelin|pike|lance|trident|glaive|halberd|blowgun/.test(base)) g.userData.upright = true;
    if (magic) g.traverse(m => { if (m.material === st) m.material = new T.MeshStandardMaterial({ color: '#dce8ff', metalness: .9, roughness: .15, emissive: '#3060ff', emissiveIntensity: .35 }); });
    return g;
  }
  function shieldMesh(L, cls) {
    const g = new T.Group(); g.name = 'shield';
    const round = cls !== 'fighter';
    const face = canvasTex('shield' + L.cloth2 + L.cloth + round, 256, 256, (x, W, H) => {
      x.fillStyle = CLOTHS[L.cloth2 % 12]; x.fillRect(0, 0, W, H);
      x.fillStyle = CLOTHS[L.cloth % 12];
      if (cls === 'cleric') { x.beginPath(); x.arc(128, 128, 46, 0, 7); x.fill(); for (let i = 0; i < 12; i++) { x.save(); x.translate(128, 128); x.rotate(i / 12 * 6.28); x.fillRect(-6, 52, 12, 40); x.restore(); } }
      else { x.beginPath(); x.moveTo(128, 30); x.lineTo(170, 128); x.lineTo(128, 226); x.lineTo(86, 128); x.fill(); x.fillRect(40, 116, 176, 24); }
      x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 3; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, 40 * i + 10); x.lineTo(W, 40 * i + 14); x.stroke(); }
    });
    let shape;
    if (round) { shape = new T.Shape(); shape.absarc(0, 0, .3, 0, Math.PI * 2); }
    else { shape = new T.Shape(); shape.moveTo(-.25, .3); shape.lineTo(.25, .3); shape.lineTo(.25, 0); shape.quadraticCurveTo(.22, -.3, 0, -.42); shape.quadraticCurveTo(-.22, -.3, -.25, 0); shape.lineTo(-.25, .3); }
    const geo = new T.ExtrudeGeometry(shape, { depth: .03, bevelEnabled: true, bevelSize: .02, bevelThickness: .015, bevelSegments: 2 });
    geo.computeBoundingBox(); const bb = geo.boundingBox;
    const uv = geo.attributes.uv, p = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (p.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
    const sh = M(geo, [texMat(face), metal('#8a7a5a', .5)], .012); g.add(sh);
    const boss = ball(.06, metal(GOLD, .3), .006); boss.position.z = .05; g.add(boss);
    return g;
  }

  // ---- the humanoid rig. spec: { skin, hair, eye, cloth, cloth2, L (look), sp (species), cls, gear, armor }
  function humanoid(o) {
    const [H, Wd, Hd, Lg] = BODY[o.sp] || BODY.human;
    const build = (o.L.build - 2) * .1, hgt = 1 + (o.L.height - 2) * .035;
    const wx = Wd * (1 + build);
    const root = new T.Group(); root.name = 'figure';
    const body = joint(root, 'body'); body.scale.setScalar(H * hgt);
    const j = {};
    const skinM = toon(o.skin), clothM = texMat(patternTex('cloth', o.cloth)), cloth2M = toon(shade(o.cloth2, .85)), bootM = toon('#4a2f1c'), beltM = toon('#3a2414');
    const legL = .74 * Lg, thigh = legL * .5, shin = legL * .5;
    j.hips = joint(body, 'hips', 0, legL + .04, 0);
    const pelvis = M(new T.SphereGeometry(.18, 14, 10), cloth2M); pelvis.scale.set(wx * 1.05, .7, .85); j.hips.add(pelvis);
    j.spine = joint(j.hips, 'spine', 0, .06, 0);
    const belly = M(new T.CapsuleGeometry(.165, .1, 4, 12), clothM); belly.scale.set(wx * 1.05, 1, .8); belly.position.y = .08; j.spine.add(belly);
    j.chest = joint(j.spine, 'chest', 0, .2, 0);
    const chest = M(new T.CapsuleGeometry(.19, .08, 4, 12), clothM); chest.scale.set(wx * 1.12, 1, .8); chest.position.y = .08; j.chest.add(chest);
    const belt = cyl(.17 * wx * 1.07, .17 * wx * 1.07, .055, beltM, .006); belt.scale.z = .84; belt.position.y = .02; j.spine.add(belt);
    j.neck = joint(j.chest, 'neck', 0, .26, 0);
    { const nk = cyl(.055, .065, .08, skinM, .008); nk.position.y = .02; j.neck.add(nk); }
    j.head = joint(j.neck, 'head', 0, .08, 0);
    const hs = Hd * .158;
    // head
    const fo = { skin: o.skin, eye: o.eye, brow: o.sp === 'dragonborn' ? shade(o.skin, .6) : shade(o.hair, .9), smile: true, freckles: o.L.seed % 3 === 0 && /human|halfling|gnome/.test(o.sp), seed: o.L.seed, marks: o.sp === 'goliath', fierce: /orc|goliath|dragonborn/.test(o.sp), snout: o.sp === 'dragonborn' };
    const headMat = new T.MeshToonMaterial({ map: faceTex(fo), gradientMap: toonGrad });
    const head = M(new T.SphereGeometry(hs, 24, 18), headMat, .01); head.scale.set(1, 1.08, 1); head.position.y = hs; j.head.add(head); j.headMesh = head;
    if (o.sp === 'dragonborn') {
      const sn = M(new T.SphereGeometry(hs * .62, 14, 10), skinM); sn.scale.set(.9, .62, 1.4); sn.position.set(0, hs * .72, hs * .86); j.head.add(sn);
      [-1, 1].forEach(s => { const n = ball(hs * .07, toon('#221'), 0); n.position.set(s * hs * .2, hs * .86, hs * 1.6); j.head.add(n); });
      for (let i = 0; i < 4; i++) { const hn = M(new T.ConeGeometry(hs * .14, hs * .9, 6), toon(shade(o.skin, .7)), .006); hn.position.set((i % 2 ? 1 : -1) * hs * .4, hs * (1.6 - (i >> 1) * .25), -hs * .55); hn.rotation.x = -1.1; j.head.add(hn); }
    } else {
      const nose = ball(hs * (o.sp === 'gnome' ? .24 : .15), toon(shade(o.skin, .95)), .006); nose.position.set(0, hs * .86, hs * .97); j.head.add(nose);
      [-1, 1].forEach(s => {
        const ear = o.sp === 'elf' || o.sp === 'tiefling' || o.sp === 'gnome' ? M(new T.ConeGeometry(hs * .2, hs * (o.sp === 'elf' ? 1 : .7), 6), skinM, .006) : ball(hs * .2, skinM, .006, .5, 1, .8);
        ear.position.set(s * hs * .98, hs * 1.02, -hs * .05);
        if (ear.geometry.type === 'ConeGeometry') { ear.rotation.z = -s * 1.1; ear.rotation.x = -.35; ear.position.y += hs * .1; }
        j.head.add(ear);
      });
      if (o.sp === 'orc') [-1, 1].forEach(s => { const t = M(new T.ConeGeometry(hs * .07, hs * .3, 5), toon('#f2ecd8'), .004); t.position.set(s * hs * .3, hs * .55, hs * .88); j.head.add(t); });
    }
    if (o.sp === 'tiefling') {
      const hm = toon(shade(o.skin, .45));
      [-1, 1].forEach(s => {
        const kind = o.L.horns % 4;
        let pts;
        if (kind === 0) pts = [[0, 0, 0], [s * .05, .08, -.05], [s * .1, .06, -.14], [s * .08, -.04, -.12]];
        else if (kind === 1) pts = [[0, 0, 0], [s * .02, .12, 0], [s * .03, .24, -.02]];
        else if (kind === 2) pts = [[0, 0, 0], [s * .02, .05, -.1], [s * .03, .06, -.24]];
        else pts = [[0, 0, 0], [s * .01, .06, -.02]];
        const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)));
        const geo = new T.TubeGeometry(curve, 10, hs * .1, 6);
        const pos = geo.attributes.position; // taper toward the tip
        for (let i = 0; i < pos.count; i++) { const k = 1 - (Math.floor(i / 7) / 11) * .85; const c0 = curve.getPoint(Math.floor(i / 7) / 10); pos.setXYZ(i, c0.x + (pos.getX(i) - c0.x) * k, c0.y + (pos.getY(i) - c0.y) * k, c0.z + (pos.getZ(i) - c0.z) * k); }
        geo.computeVertexNormals();
        const h = M(geo, hm, .006); h.position.set(s * hs * .45, hs * 1.75, hs * .15); j.head.add(h);
      });
    }
    // hair
    const hairM = toon(o.hair), st = o.L.style % 6;
    if (o.sp !== 'dragonborn' && st !== 5 && !(o.hat === 5)) {
      const capH = M(new T.SphereGeometry(hs * 1.06, 20, 12, 0, Math.PI * 2, 0, Math.PI * .5), hairM, .008); capH.position.y = hs * 1.08; capH.rotation.x = -.18; j.head.add(capH);
      const back = M(new T.SphereGeometry(hs * 1.05, 16, 10, Math.PI * .82, Math.PI * 1.36, Math.PI * .3, Math.PI * (st === 0 ? .26 : .36)), hairM, .006); back.position.y = hs * 1.02; j.head.add(back);
      if (st === 1) { const l = M(new T.CapsuleGeometry(hs * .8, hs * 1.4, 4, 10), hairM, .008); l.scale.set(1.1, 1, .45); l.position.set(0, hs * .35, -hs * .62); j.head.add(l); }
      if (st === 2) { const b = ball(hs * .45, hairM, .008); b.position.set(0, hs * 1.75, -hs * .75); j.head.add(b); }
      if (st === 3) for (let i = 0; i < 9; i++) { const sp = M(new T.ConeGeometry(hs * .22, hs * .55, 5), hairM, .005); const a = i / 9 * Math.PI * 2; sp.position.set(Math.cos(a) * hs * .7, hs * 1.75, Math.sin(a) * hs * .65 - hs * .1); sp.lookAt(Math.cos(a) * 3, 4, Math.sin(a) * 3); sp.rotateX(Math.PI / 2); j.head.add(sp); }
      if (st === 4) [-1, 1].forEach(s => { const br = M(new T.CapsuleGeometry(hs * .16, hs * 1.7, 4, 8), hairM, .006); br.position.set(s * hs * .75, hs * .05, hs * .1); j.head.add(br); });
    }
    if (o.sp !== 'dragonborn' && o.L.beard) {
      const b = o.L.beard;
      if (b === 1) [-1, 1].forEach(sd => { const m = M(new T.CapsuleGeometry(hs * .085, hs * .32, 3, 6), hairM, .005); m.rotation.z = sd * 1.25; m.position.set(sd * hs * .2, hs * .66, hs * .96); j.head.add(m); });
      else {
        const m = ball(hs * .66, hairM, .008, 1.05, .78, .62); m.position.set(0, hs * .42, hs * .52); j.head.add(m);
        [-1, 1].forEach(sd => { const sb = ball(hs * .3, hairM, .006, .8, 1.2, .8); sb.position.set(sd * hs * .72, hs * .72, hs * .38); j.head.add(sb); });
        if (b === 3) { const c2 = M(new T.ConeGeometry(hs * .55, hs * 1.25, 10), hairM, .008); c2.rotation.x = Math.PI + .3; c2.position.set(0, -hs * .25, hs * .62); j.head.add(c2); }
      }
    }
    // headgear
    const hatM = toon(shade(o.cloth, .8));
    const hat = o.hat;
    if (hat === 2) { const hd = M(new T.SphereGeometry(hs * 1.2, 18, 12, Math.PI * .85, Math.PI * 1.3, 0, Math.PI * .66), toon(o.cloth2, { side: T.DoubleSide }), .01); hd.position.set(0, hs * 1.0, -hs * .08); hd.rotation.x = -.3; j.head.add(hd); }
    if (hat === 3) { const br = cyl(hs * 1.9, hs * 1.9, hs * .08, hatM, .008, 20); br.position.y = hs * 1.62; j.head.add(br); const cr = cyl(hs * .85, hs * 1.0, hs * .7, hatM, .008, 16); cr.position.y = hs * 1.95; j.head.add(cr); const bd = cyl(hs * 1.01, hs * 1.01, hs * .12, toon(o.cloth2), 0, 16); bd.position.y = hs * 1.7; j.head.add(bd); }
    if (hat === 4) { const br = cyl(hs * 1.7, hs * 1.7, hs * .07, hatM, .008, 20); br.position.y = hs * 1.62; j.head.add(br); const cone = M(new T.ConeGeometry(hs * 1.0, hs * 2.6, 16), hatM, .01); cone.position.set(0, hs * 2.9, -hs * .15); cone.rotation.x = -.22; j.head.add(cone); const st2 = ball(hs * .14, metal(GOLD), .004); st2.position.set(0, hs * 2.3, hs * .78); j.head.add(st2); }
    if (hat === 5) { const hm = M(new T.SphereGeometry(hs * 1.16, 18, 12, 0, Math.PI * 2, 0, Math.PI * .58), metal('#b8c0c8', .35), .01); hm.position.y = hs * 1.0; j.head.add(hm); const nose = box(hs * .14, hs * .7, hs * .1, metal('#b8c0c8', .35), .005); nose.position.set(0, hs * 1.05, hs * 1.12); j.head.add(nose); const rim = cyl(hs * 1.18, hs * 1.18, hs * .12, metal('#a8b0b8', .35), .006, 18); rim.position.y = hs * 1.18; j.head.add(rim); }
    if (hat === 6) { const ci = new T.Mesh(new T.TorusGeometry(hs * 1.02, hs * .06, 6, 24), metal(GOLD, .3)); ci.rotation.x = Math.PI / 2 - .12; ci.position.y = hs * 1.32; j.head.add(ci); const gem = ball(hs * .12, new T.MeshStandardMaterial({ color: '#4ac0ff', emissive: '#1a60a0', emissiveIntensity: .6, roughness: .1 }), .004); gem.position.set(0, hs * 1.38, hs * 1.02); j.head.add(gem); }
    // arms
    const armR = .066 * (1 + build * .8), sw = .25 * wx;
    ['L', 'R'].forEach(s => {
      const sgn_ = s === 'L' ? 1 : -1;
      const sh = j['sh' + s] = joint(j.chest, 'sh' + s, sgn_ * sw, .17, 0);
      sh.rotation.z = sgn_ * .08;
      sh.add(ball(armR * 1.35, clothM, .008));
      sh.add(cap(armR, .14, clothM));
      const el = j['el' + s] = joint(sh, 'el' + s, 0, -.24, 0);
      el.add(cap(armR * .92, .12, clothM));
      const cuff = cyl(armR * 1.08, armR * 1.15, .05, cloth2M, .005); cuff.position.y = -.17; el.add(cuff);
      const ha = j['ha' + s] = joint(el, 'ha' + s, 0, -.24, 0);
      ha.add(ball(armR * 1.3, skinM, .007, 1, 1.1, .95));
      const leg = j['lg' + s] = joint(j.hips, 'lg' + s, sgn_ * .085 * wx, -.02, 0);
      leg.add(cap(.088 * (1 + build * .6), thigh - .12, cloth2M));
      const kn = j['kn' + s] = joint(leg, 'kn' + s, 0, -thigh, 0);
      kn.add(cap(.074 * (1 + build * .5), shin * .45, cloth2M));
      const boot = cyl(.083 * (1 + build * .5), .078 * (1 + build * .5), shin * .55, bootM, .008); boot.position.y = -shin * .66; kn.add(boot);
      const turn = cyl(.092 * (1 + build * .5), .088 * (1 + build * .5), .04, toon('#5a3a22'), .005); turn.position.y = -shin * .38; kn.add(turn);
      const ft = j['ft' + s] = joint(kn, 'ft' + s, 0, -shin + .03, 0);
      const foot = M(new T.CapsuleGeometry(.07, .1, 4, 8), bootM, .008); foot.rotation.x = Math.PI / 2; foot.scale.set(1.05, 1, .7); foot.position.set(0, -.02, .06); ft.add(foot);
    });
    // armour and clothes
    const ar = o.armor || '', A = S.srd.items[ar] || {};
    const wrap = (parent, geo, mat, sx, sy, sz, y, z = 0) => { const m = M(geo, mat, .01); m.scale.set(sx, sy, sz); m.position.set(0, y, z); parent.add(m); return m; };
    const robe = !ar && (o.cls === 'wizard' || o.cls === 'cleric');
    if (robe) {
      const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new T.Vector2(.185 * wx + t * t * .14, -t * (legL - .02))); }
      const sk = M(new T.LatheGeometry(pts, 20), clothM, .012); sk.scale.z = .9; j.hips.add(sk); j.skirt = sk;
      const trim = new T.Mesh(new T.TorusGeometry(.325 * wx, .018, 6, 24), toon(o.cloth2)); trim.rotation.x = Math.PI / 2; trim.position.y = -(legL - .02); trim.scale.z = .9; j.hips.add(trim);
    }
    if (A.cat === 'light' || A.cat === 'medium' || A.cat === 'heavy') {
      const kind = /chain|ring/.test(ar) ? 'chain' : /scale/.test(ar) ? 'scale' : /studded/.test(ar) ? 'studs' : /padded/.test(ar) ? 'quilt' : /hide/.test(ar) ? 'fur' : null;
      const plate = /plate|breastplate|splint/.test(ar);
      const baseCol = kind === 'chain' ? '#9aa3aa' : kind === 'scale' ? '#8a8f7a' : kind === 'fur' ? '#7a5a3a' : kind === 'quilt' ? '#b8a27a' : '#6e4525';
      const amat = plate ? metal('#c8d0d8', .28) : texMat(patternTex(kind || 'cloth', baseCol));
      wrap(j.chest, new T.CapsuleGeometry(.205, .08, 4, 14), amat, wx * 1.12, 1.02, .82, .085);
      wrap(j.spine, new T.CapsuleGeometry(.178, .1, 4, 14), plate && !/breastplate/.test(ar) ? metal('#c8d0d8', .28) : amat, wx * 1.1, 1, .86, .08);
      if (/chain-mail|ring-mail|scale/.test(ar) || /plate-armor|splint|half-plate/.test(ar)) {
        const pts = []; for (let i = 0; i <= 5; i++) { const t = i / 5; pts.push(new T.Vector2(.19 * wx + t * .05, -t * thigh * .8)); }
        const sk = M(new T.LatheGeometry(pts, 16), /plate|splint/.test(ar) ? metal('#b8c0c8', .3) : amat, .01); sk.scale.z = .88; j.hips.add(sk);
      }
      if (plate || /chain-shirt|scale|chain-mail|ring/.test(ar)) ['L', 'R'].forEach(s => { const sgn_ = s === 'L' ? 1 : -1; const pa = M(new T.SphereGeometry(armR * 2.2, 14, 10, 0, Math.PI * 2, 0, Math.PI * .55), plate ? metal('#c8d0d8', .28) : amat, .01); pa.position.y = .03; pa.rotation.z = sgn_ * .3; j['sh' + s].add(pa); });
      if (/plate-armor|splint|half-plate/.test(ar)) ['L', 'R'].forEach(s => { const gr = cyl(.07, .06, shin * .7, metal('#c0c8d0', .3), .008); gr.position.y = -shin * .45; j['kn' + s].add(gr); const vb = cyl(armR * 1.2, armR * 1.05, .18, metal('#c0c8d0', .3), .008); vb.position.y = -.12; j['el' + s].add(vb); });
      if (kind === 'fur' || o.cls === 'barbarian') { const fc = new T.Mesh(new T.TorusGeometry(.2 * wx, .065, 8, 20), texMat(patternTex('fur', '#8a6a42'))); fc.rotation.x = Math.PI / 2; fc.position.y = .2; fc.scale.z = .8; j.chest.add(fc); }
      if (!plate) ['L', 'R'].forEach(s => { const br = cyl(armR * 1.1, armR * 1.0, .12, toon(LEATHER), .006); br.position.y = -.15; j['el' + s].add(br); });
    }
    if (o.cls === 'barbarian' && !ar) { const fc = new T.Mesh(new T.TorusGeometry(.2 * wx, .07, 8, 20), texMat(patternTex('fur', '#8a6a42'))); fc.rotation.x = Math.PI / 2; fc.position.y = .2; fc.scale.z = .8; j.chest.add(fc); }
    // cloak
    if (o.L.cloak) {
      const len = o.L.cloak === 1 ? .55 : legL + .2;
      const geo = new T.CylinderGeometry(.2 * wx, .32 * wx, len, 16, 6, true, Math.PI * .58, Math.PI * .84);
      geo.translate(0, -len / 2, 0);
      const cl = M(geo, toon(o.cloth2, { side: T.DoubleSide }), .008); cl.position.set(0, .24, -.04); cl.scale.z = .8; j.chest.add(cl); j.cloak = cl;
      if (o.L.cloak === 3 && o.hat !== 2 && o.hat !== 5) { const hd = M(new T.SphereGeometry(hs * 1.15, 14, 10, Math.PI, Math.PI, 0, Math.PI * .6), toon(o.cloth2, { side: T.DoubleSide }), .008); hd.position.set(0, .3, -.08); hd.rotation.x = .9; j.chest.add(hd); }
    }
    if (o.sp === 'tiefling' || o.sp === 'dragonborn') {
      const pts = []; for (let i = 0; i < 6; i++) pts.push(new T.Vector3(0, -i * .06 - Math.pow(i, 2) * .01, -.1 - i * .09));
      const tail = M(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, o.sp === 'dragonborn' ? .05 : .022, 6), skinM, .006);
      j.tail = joint(j.hips, 'tail', 0, -.02, -.08); j.tail.add(tail);
      if (o.sp === 'tiefling') { const tip = M(new T.ConeGeometry(.04, .08, 4), skinM, .005); tip.position.copy(pts[5]); tip.rotation.x = -2.2; j.tail.add(tip); }
    }
    // gear in hand and stowed
    const g = o.gear || {};
    j.mainSlot = joint(j.haR, 'mainSlot', 0, -.03, .02); j.mainSlot.rotation.x = Math.PI / 2;   // weapons point forward from the fist
    j.offSlot = joint(j.haL, 'offSlot', 0, -.03, .02); j.offSlot.rotation.x = Math.PI / 2;
    j.back = joint(j.chest, 'back', 0, .1, -.17);
    j.hipSlot = joint(j.hips, 'hipSlot', -.17 * wx, .02, .02);
    function setMain(id) {
      j.mainSlot.clear(); j.offSlot.children.filter(c => c.name.startsWith('weapon')).forEach(c => j.offSlot.remove(c));
      if (!id) return;
      const w = weaponMesh(id);
      if (w.userData.bow) { j.offSlot.add(w); j.bow = w; }   // a bow sits in the left fist, upright when the arm points forward
      else { if (w.userData.upright) w.rotation.x = -Math.PI / 2; j.mainSlot.add(w); }   // staffs and polearms stand upright
      root.userData.weapon = id;
    }
    setMain(g.main === 'quarterstaff' && (g.focus === 'orb' || o.cls === 'wizard') ? 'orb' : g.main);
    if (g.off) { const w = weaponMesh(g.off); j.offSlot.add(w); }
    if (g.shield) { const s = shieldMesh(o.L, o.cls); s.position.set(armR * 1.6, -.13, .02); s.rotation.set(0, Math.PI / 2, 0); s.scale.setScalar(.9); j.shield = s; j.elL.add(s); }
    if (g.bow) { const b = weaponMesh(g.bow); b.rotation.set(0, Math.PI / 2, .5); b.scale.setScalar(.95); j.back.add(b); j.stowedBow = b; }
    if (g.focus === 'holy') { const am = new T.Mesh(new T.TorusGeometry(.035, .01, 6, 12), metal(GOLD, .3)); am.position.set(0, .12, .16); j.chest.add(am); }
    root.userData.j = j; root.userData.setMain = setMain; root.userData.gear = g;
    root.userData.anim = { name: 'idle', t: 0, once: null };
    root.userData.height = H * hgt * (legL + .7);
    root.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; } });
    return root;
  }

  // ---- animations: functions of (j, t, k) that set joint angles. t = seconds since start; k = 0..1 for one-shots.
  const ANIMS = {
    idle: { loop: true, f(j, t) { const b = Math.sin(t * 2.1); j.chest.rotation.x = b * .025; j.spine.rotation.y = Math.sin(t * .7) * .05; j.head.rotation.y = Math.sin(t * .5) * .25; j.head.rotation.x = Math.sin(t * .9) * .04;
      j.shL.rotation.x = .05 + b * .03; j.shR.rotation.x = -.08 + b * .03; j.elL.rotation.x = -.2; j.elR.rotation.x = -.35; j.hips.position.y = j.hips.userData.y0 + b * .004; if (j.tail) j.tail.rotation.y = Math.sin(t * 1.3) * .4; if (j.cloak) j.cloak.rotation.x = .05 + Math.sin(t * 1.1) * .02; } },
    walk: { loop: true, f(j, t) { const p = t * 7.5, s = Math.sin(p); j.lgL.rotation.x = s * .6; j.lgR.rotation.x = -s * .6; j.knL.rotation.x = Math.max(0, -Math.cos(p)) * .9; j.knR.rotation.x = Math.max(0, Math.cos(p)) * .9;
      j.shL.rotation.x = -s * .5; j.shR.rotation.x = s * .5 - .1; j.elL.rotation.x = -.35; j.elR.rotation.x = -.45; j.hips.position.y = j.hips.userData.y0 + Math.abs(Math.cos(p)) * .035; j.spine.rotation.y = s * .12; j.chest.rotation.x = .08; if (j.cloak) j.cloak.rotation.x = .25 + Math.abs(s) * .1; if (j.tail) j.tail.rotation.y = s * .5; } },
    melee: { dur: .9, hit: .42, f(j, t, k) {   // wind up over the shoulder, then a big diagonal chop
      const up = k < .35 ? ease(k / .35) : 1 - ease(clamp((k - .35) / .2, 0, 1)), rec = k > .6 ? ease((k - .6) / .4) : 0;
      j.shR.rotation.x = lerp(-.1, -2.7, up) * (1 - rec) + (k > .35 && k < .6 ? -.4 : 0); j.shR.rotation.z = -.4 * up; j.elR.rotation.x = -.9 * up - .2;
      j.spine.rotation.y = lerp(.45, -.55, clamp((k - .3) / .25, 0, 1)) * (1 - rec); j.chest.rotation.x = lerp(-.1, .35, clamp((k - .32) / .2, 0, 1)) * (1 - rec);
      j.lgL.rotation.x = -.45 * (1 - rec); j.knL.rotation.x = .3 * (1 - rec); j.lgR.rotation.x = .35 * (1 - rec); j.shL.rotation.x = -.6 * (1 - rec); j.elL.rotation.x = -.8; } },
    thrust: { dur: .75, hit: .38, f(j, t, k) { const a = k < .3 ? ease(k / .3) : k < .5 ? 1 - ease((k - .3) / .2) : 0, b = k < .3 ? 0 : k < .55 ? ease((k - .3) / .25) : 1 - ease((k - .55) / .45);
      j.shR.rotation.x = -.4 - a * .4 - b * 1.1; j.elR.rotation.x = -1.4 * a - .1 + b * 1.1 - .3; j.spine.rotation.y = .35 * a - .3 * b; j.lgL.rotation.x = -.6 * b; j.knL.rotation.x = .5 * b; j.lgR.rotation.x = .4 * b; j.chest.rotation.x = .2 * b; } },
    shoot: { dur: 1.1, hit: .62, f(j, t, k) { const draw = k < .55 ? ease(k / .55) : 1 - ease(clamp((k - .6) / .4, 0, 1)), rel = k > .58 && k < .75 ? 1 : 0;
      j.shL.rotation.x = -1.5 * draw; j.shL.rotation.z = .1 * draw; j.elL.rotation.x = -.1; j.shR.rotation.x = -1.45 * draw; j.shR.rotation.z = -.15 * draw; j.elR.rotation.x = -2.3 * draw * (1 - rel * .7); j.spine.rotation.y = .9 * draw; j.head.rotation.y = -.8 * draw; j.lgL.rotation.x = -.25 * draw; } },
    cast: { dur: 1.2, hit: .62, f(j, t, k) { const up = k < .5 ? ease(k / .5) : 1, push = k > .5 ? (k < .7 ? ease((k - .5) / .2) : 1 - ease((k - .7) / .3)) : 0, w = Math.sin(t * 22) * .05 * up * (1 - push);
      j.shL.rotation.x = -1.2 * up - .5 * push + w; j.shR.rotation.x = -1.2 * up - .5 * push - w; j.shL.rotation.z = .5 * up * (1 - push); j.shR.rotation.z = -.5 * up * (1 - push); j.elL.rotation.x = -.9 * up * (1 - push); j.elR.rotation.x = -.9 * up * (1 - push);
      j.chest.rotation.x = -.15 * up + .25 * push; j.head.rotation.x = -.15 * up; j.hips.position.y = j.hips.userData.y0 + .03 * up * (1 - push); } },
    hit: { dur: .5, f(j, t, k) { const a = Math.sin(Math.min(1, k * 1.6) * Math.PI) * (1 - k); j.chest.rotation.x = -.5 * a; j.head.rotation.x = -.5 * a; j.shL.rotation.x = .5 * a; j.shR.rotation.x = .5 * a; j.shL.rotation.z = .5 * a; j.shR.rotation.z = -.5 * a; j.lgR.rotation.x = .3 * a; j.spine.rotation.z = .15 * a; } },
    block: { dur: .6, f(j, t, k) { const a = Math.sin(k * Math.PI); j.shL.rotation.x = -1.4 * a; j.elL.rotation.x = -.9 * a; j.spine.rotation.y = -.3 * a; j.chest.rotation.x = .12 * a; j.lgL.rotation.x = -.3 * a; j.knR.rotation.x = .3 * a; } },
    dodge: { dur: .55, f(j, t, k) { const a = Math.sin(k * Math.PI); j.spine.rotation.z = .5 * a; j.hips.position.x = -.25 * a; j.lgL.rotation.z = .3 * a; j.knR.rotation.x = .6 * a; j.shL.rotation.z = .7 * a; } },
    cheer: { loop: true, f(j, t) { const a = Math.sin(t * 8); j.shL.rotation.x = -2.8 + a * .15; j.shR.rotation.x = -2.8 - a * .15; j.elL.rotation.x = -.3; j.elR.rotation.x = -.3; j.hips.position.y = j.hips.userData.y0 + Math.abs(Math.sin(t * 6)) * .07; j.head.rotation.x = -.25; } },
    death: { dur: 1.4, hold: true, f(j, t, k) { const a = ease(clamp(k * 1.25, 0, 1)); j.knL.rotation.x = 1.5 * a; j.knR.rotation.x = 1.4 * a; j.lgL.rotation.x = -1.2 * a; j.lgR.rotation.x = -1.1 * a;
      j.hips.position.y = j.hips.userData.y0 * (1 - .78 * a); j.spine.rotation.x = -1.1 * ease(clamp((k - .3) / .7, 0, 1)); j.chest.rotation.x = -.3 * a; j.head.rotation.x = -.4 * a; j.shL.rotation.z = 1.2 * a; j.shR.rotation.z = -1.2 * a; j.shL.rotation.x = -.4 * a; } },
    down: { loop: true, f(j, t) { j.knL.rotation.x = 1.5; j.knR.rotation.x = 1.4; j.lgL.rotation.x = -1.2; j.lgR.rotation.x = -1.1; j.hips.position.y = j.hips.userData.y0 * .22; j.spine.rotation.x = -1.1; j.chest.rotation.x = -.3 + Math.sin(t * 1.5) * .02; j.head.rotation.x = -.4; j.shL.rotation.z = 1.2; j.shR.rotation.z = -1.2; } },
    talk: { dur: 1.8, f(j, t, k) { const a = Math.sin(k * Math.PI), g = Math.sin(t * 7); j.shR.rotation.x = -.7 * a + g * .15 * a; j.elR.rotation.x = -1.1 * a; j.shR.rotation.z = -.25 * a; j.shL.rotation.x = -.35 * a - g * .1 * a; j.elL.rotation.x = -.8 * a; j.head.rotation.x = Math.sin(t * 9) * .06 * a; j.head.rotation.y = Math.sin(t * 2) * .15; j.chest.rotation.y = Math.sin(t * 3) * .08 * a; } },
    nod: { dur: .8, f(j, t, k) { j.head.rotation.x = Math.sin(k * Math.PI * 2) * .25; j.shR.rotation.x = -.2 * Math.sin(k * Math.PI); } },
    look: { dur: 2.2, f(j, t, k) { const a = Math.sin(Math.min(1, k * 1.3) * Math.PI); j.head.rotation.y = Math.sin(k * Math.PI * 2) * .9; j.chest.rotation.y = Math.sin(k * Math.PI * 2) * .3; j.shR.rotation.x = -2.2 * a; j.elR.rotation.x = -2.1 * a; j.shR.rotation.z = -.3 * a; } },
    crouch: { dur: 1.6, f(j, t, k) { const a = Math.sin(Math.min(1, k * 1.4) * Math.PI / 2) * (k > .8 ? 1 - (k - .8) / .2 : 1); j.lgL.rotation.x = -1 * a; j.lgR.rotation.x = -.6 * a; j.knL.rotation.x = 1.5 * a; j.knR.rotation.x = 1.6 * a; j.hips.position.y = j.hips.userData.y0 * (1 - .32 * a); j.spine.rotation.x = .45 * a; j.shL.rotation.x = -.5 * a; j.shR.rotation.x = -.3 * a; j.head.rotation.x = -.3 * a; } },
    jump: { dur: 1.1, f(j, t, k) { const crouch = k < .3 ? Math.sin(k / .3 * Math.PI / 2) : k < .4 ? 1 - (k - .3) / .1 : k > .85 ? Math.sin((k - .85) / .15 * Math.PI) * .6 : 0, air = k > .35 && k < .85 ? Math.sin((k - .35) / .5 * Math.PI) : 0; j.hips.position.y = j.hips.userData.y0 * (1 - .25 * crouch) + air * .45; j.knL.rotation.x = 1.2 * crouch + .6 * air; j.knR.rotation.x = 1.2 * crouch + .8 * air; j.lgL.rotation.x = -.7 * crouch - .4 * air; j.lgR.rotation.x = -.7 * crouch - .2 * air; j.shL.rotation.x = -2.6 * air + .5 * crouch; j.shR.rotation.x = -2.6 * air + .5 * crouch; } },
    kneel: { dur: 2, f(j, t, k) { const a = Math.sin(Math.min(1, k * 1.5) * Math.PI / 2) * (k > .85 ? 1 - (k - .85) / .15 : 1); j.lgL.rotation.x = -1.5 * a; j.knL.rotation.x = 1.5 * a; j.lgR.rotation.x = .2 * a; j.knR.rotation.x = 1.9 * a; j.hips.position.y = j.hips.userData.y0 * (1 - .42 * a); j.spine.rotation.x = .3 * a; j.shR.rotation.x = -.9 * a; j.elR.rotation.x = -.4 * a; j.head.rotation.x = .35 * a; } },
    pickup: { dur: 1.3, f(j, t, k) { const a = Math.sin(k * Math.PI); j.spine.rotation.x = .9 * a; j.knL.rotation.x = .6 * a; j.knR.rotation.x = .6 * a; j.lgL.rotation.x = -.3 * a; j.lgR.rotation.x = -.3 * a; j.hips.position.y = j.hips.userData.y0 * (1 - .12 * a); j.shR.rotation.x = -.8 * a; j.head.rotation.x = .3 * a; } },
    rise: { dur: .9, f(j, t, k) { ANIMS.down.f(j, t); const a = ease(k); ['knL', 'knR', 'lgL', 'lgR', 'spine', 'chest', 'head', 'shL', 'shR'].forEach(n => { j[n].rotation.x *= 1 - a; j[n].rotation.z *= 1 - a; }); j.hips.position.y = lerp(j.hips.userData.y0 * .22, j.hips.userData.y0, a); } },
  };
  const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'elL', 'haL', 'shR', 'elR', 'haR', 'lgL', 'knL', 'ftL', 'lgR', 'knR', 'ftR'];
  // every joint goes back to the pose it was built in, then the animation bends it
  function rest(j) {
    for (const k in j) {
      const o = j[k]; if (!o || !o.isObject3D) continue;
      const b = o.userData.b0 || (o.userData.b0 = { r: o.rotation.clone(), p: o.position.clone(), s: o.scale.clone() });
      o.rotation.copy(b.r); o.position.copy(b.p); o.scale.copy(b.s);
      if (k === 'hips' && o.userData.y0 == null) o.userData.y0 = b.p.y;
    }
  }
  // play a one-shot (resolves at the 'hit' moment and again at the end) or switch the looping pose
  // hold a different weapon for a moment (the bow from the back for a shot); returns a function that puts it back
  function swapTo(rig, id) {
    const j = rig.userData.j, hidden = [];
    [...j.mainSlot.children, ...j.offSlot.children.filter(c => c.name.startsWith('weapon'))].forEach(c => { if (c.visible) { c.visible = false; hidden.push(c); } });
    const w = weaponMesh(id);
    if (w.userData.bow) j.offSlot.add(w); else { if (w.userData.upright) w.rotation.x = -Math.PI / 2; j.mainSlot.add(w); }
    if (j.stowedBow && /bow/.test(id)) j.stowedBow.visible = false;
    return () => { w.parent && w.parent.remove(w); hidden.forEach(c => c.visible = true); if (j.stowedBow) j.stowedBow.visible = true; };
  }
  function play(rig, name, o = {}) {
    const AN = rig.userData.anims || ANIMS, A = rig.userData.anim, def = AN[name] || AN.idle || ANIMS.idle;
    // a new animation cuts off the one playing: let whoever was waiting for that one carry on
    if (A.once) { const P = A.once; A.once = null; if (!P.hitDone) { P.hitDone = true; P.hitRes(); } P.endRes(); }
    if (A.restore) { A.restore(); A.restore = null; }
    const g = rig.userData.gear || {};
    const want = o.weapon || (name === 'shoot' && g.bow && !(g.main && /bow/.test(g.main)) ? g.bow : null);
    if (want && want !== rig.userData.weapon) A.restore = swapTo(rig, want);
    if (def.loop) { if (A.name !== name) { A.name = name; A.t = 0; } A.once = null; return Promise.resolve(); }
    let hitRes, endRes;
    const hit = new Promise(r => hitRes = r), end = new Promise(r => endRes = r);
    A.once = { name, t: 0, dur: (def.dur || 1) / (o.speed || 1), hitAt: def.hit || .5, hitDone: false, hitRes, endRes, then: o.then || (def.hold ? 'down' : A.name) };
    // never wait forever (a figure that was removed, or a paused tab)
    const cap = ms => p => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
    const ms = ((def.dur || 1) / (o.speed || 1)) * 1000 + 2500;
    return cap(ms)(o.waitEnd ? end : hit);
  }
  function update(rig, dt) {
    const A = rig.userData.anim, j = rig.userData.j, AN = rig.userData.anims || ANIMS;
    rest(j);
    A.t += dt;
    if (A.once) {
      const O = A.once; O.t += dt; const k = clamp(O.t / O.dur, 0, 1);
      (AN[O.name] || ANIMS.hit).f(j, O.t, k);
      if (!O.hitDone && k >= O.hitAt) { O.hitDone = true; O.hitRes(); }
      if (k >= 1) { if (!O.hitDone) O.hitRes(); O.endRes(); A.once = null; A.name = O.then; A.t = 0; if (A.restore) { A.restore(); A.restore = null; } }
    } else (AN[A.name] || AN.idle).f(j, A.t);
  }

  async function hero(c, look) {
    T = await loadThree();
    if (!T) return null;
    toon('#fff');
    const o = lookOf(c, look);
    const rig = humanoid(Object.assign(o, { cls: c.cls, gear: gearOf(c), armor: c.equip && c.equip.armor }));
    rest(rig.userData.j);
    rig.userData.kind = 'hero';
    return rig;
  }
  let envTex = null;
  function env(r) {   // a warm painted sky-and-ground for metal to reflect
    if (envTex) return envTex;
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#dfe9ff'); g.addColorStop(.48, '#fff1d6'); g.addColorStop(.52, '#a08868'); g.addColorStop(1, '#5a4630');
    x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    const h = x.createRadialGradient(60, 30, 2, 60, 30, 30); h.addColorStop(0, '#fff'); h.addColorStop(1, 'transparent'); x.fillStyle = h; x.fillRect(0, 0, 256, 128);
    const tx = new T.CanvasTexture(c); tx.mapping = T.EquirectangularReflectionMapping; tx.colorSpace = T.SRGBColorSpace;
    const pm = new T.PMREMGenerator(r); envTex = pm.fromEquirectangular(tx).texture; pm.dispose();
    return envTex;
  }
  return { env, hero, humanoid, play, swapTo, update, rest, ANIMS, weaponMesh, toon, metal, texMat, outline, M, ball, box, cyl, cap, joint, patternTex, canvasTex, shade, seeded, lookOf, gearOf, get T() { return T; }, async init() { T = await loadThree(); if (T) toon('#fff'); return T; } };
})();

// ---- the 3D look editor inside the hero workshop
const HeroModel = window.HeroModel = (() => {
  const POSES = [['idle', '🧍 Idle'], ['walk', '🚶 Walk'], ['melee', '⚔ Attack'], ['shoot', '🏹 Shoot'], ['cast', '✨ Cast'], ['cheer', '🎉 Cheer'], ['hit', '💥 Ouch']];
  async function preview(canvas, c, look) {
    const T = await Fig.init();
    if (!T) return null;
    const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    const sc = new T.Scene();
    sc.environment = Fig.env(r);
    sc.add(new T.HemisphereLight(0xfff1d6, 0x3a2a1a, 1.2));
    const key = new T.DirectionalLight(0xffe2b0, 2.4); key.position.set(2.5, 4, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = key.shadow.camera.bottom = -2; key.shadow.camera.right = key.shadow.camera.top = 2; sc.add(key);
    const rim = new T.DirectionalLight(0x9fc8ff, 1.6); rim.position.set(-3, 2.5, -3); sc.add(rim);
    // a little round stage of flagstones
    const stoneTex = Fig.canvasTex('podium', 256, 256, (x, W, H) => { x.fillStyle = '#6a6258'; x.fillRect(0, 0, W, H); const rr = Fig.seeded(4); for (let i = 0; i < 26; i++) { x.fillStyle = Fig.shade('#7a7266', .8 + rr() * .4); const px = rr() * W, py = rr() * H, s = 30 + rr() * 30; x.beginPath(); x.moveTo(px, py); x.lineTo(px + s, py + rr() * 8); x.lineTo(px + s - rr() * 6, py + s); x.lineTo(px - rr() * 5, py + s - 4); x.closePath(); x.fill(); x.strokeStyle = '#3a342c'; x.lineWidth = 3; x.stroke(); } });
    const pod = new T.Mesh(new T.CylinderGeometry(1.05, 1.15, .22, 40), [Fig.texMat(stoneTex), Fig.texMat(stoneTex), Fig.texMat(stoneTex)]); pod.position.y = -.11; pod.receiveShadow = true; sc.add(pod);
    const cam = new T.PerspectiveCamera(30, 1, .05, 50);
    let rig = null, yaw = .5, auto = true, run = true, last = performance.now(), dragX = null;
    async function set(lk) {
      const nr = await Fig.hero(c, lk);
      if (!nr) return;
      if (rig) sc.remove(rig);
      rig = nr; rig.rotation.y = yaw; sc.add(rig);
      const h = rig.userData.height || 1.7;
      cam.position.set(0, h * .78, h * 3.1); cam.lookAt(0, h * .46, 0);
    }
    canvas.onpointerdown = e => { dragX = e.clientX; auto = false; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => { if (dragX == null) return; yaw += (e.clientX - dragX) * .012; dragX = e.clientX; };
    canvas.onpointerup = () => { dragX = null; };
    function loop() {
      if (!run) return;
      const now = performance.now(), dt = Math.min(.05, (now - last) / 1000); last = now;
      const rc = canvas.getBoundingClientRect();
      if (rc.width && canvas.width !== (rc.width * r.getPixelRatio() | 0)) { r.setSize(rc.width, rc.height, false); cam.aspect = rc.width / rc.height; cam.updateProjectionMatrix(); }
      if (rig) { if (auto) yaw += dt * .35; rig.rotation.y = yaw; Fig.update(rig, dt); }
      r.render(sc, cam);
      requestAnimationFrame(loop);
    }
    await set(look); loop();
    return { set, pose(n) { if (!rig) return; const loop_ = Fig.ANIMS[n] && Fig.ANIMS[n].loop; if (loop_) Fig.play(rig, n); else { Fig.play(rig, 'idle'); Fig.play(rig, n, { then: 'idle' }); } }, stop() { run = false; r.dispose(); } };
  }
  function poseButtons() { return POSES.map(([k, n]) => `<button class="btn ghost small" data-pose="${k}">${n}</button>`).join(''); }
  function bindPoses(el, prev) { $$('[data-pose]', el).forEach(b => b.onclick = () => prev && prev.pose(b.dataset.pose)); }
  function workshopOpts(el, c, look, changed) {
    const L = Object.assign({ cloth2: 5, cloak: 0, hat: 0, build: 2, height: 2, horns: 0 }, look);
    Object.assign(look, L);
    const sp = c.species, skins = { orc: SKINS.orc, goliath: SKINS.goliath, tiefling: SKINS.tiefling }[sp] || SKINS.human;
    const sw = (k, cols) => `<div class="sw" data-lk3="${k}">${cols.map((col, i) => `<button class="${L[k] === i ? 'on' : ''}" data-v="${i}" style="background:${col}"></button>`).join('')}</div>`;
    const chips = (k, names) => `<div class="chips" data-lc3="${k}">${names.map((n, i) => `<button class="chip ${L[k] === i ? 'on' : ''}" data-v="${i}">${n}</button>`).join('')}</div>`;
    $('#wopts', el).innerHTML = `
      <div class="sect">Build</div>${chips('build', ['Slender', 'Lean', 'Average', 'Sturdy', 'Burly'])}
      <div class="sect">Height</div>${chips('height', ['Short', 'Shortish', 'Average', 'Tallish', 'Tall'])}
      ${sp === 'dragonborn' ? '<p class="tiny muted">Scales take the colour of your dragon ancestry.</p>' : `<div class="sect">Skin</div>${sw('skin', skins)}`}
      ${sp !== 'dragonborn' ? `<div class="sect">Hair</div>${sw('hair', HAIRS)}${chips('style', ['Short', 'Long', 'Bun', 'Wild', 'Braids', 'Bald'])}<div class="sect">Beard</div>${chips('beard', ['None', 'Moustache', 'Short', 'Long'])}` : ''}
      ${sp === 'tiefling' ? `<div class="sect">Horns</div>${chips('horns', ['Ram', 'Tall', 'Swept', 'Nubs'])}` : ''}
      <div class="sect">Eyes</div>${sw('eyes', EYES)}
      <div class="sect">Clothes</div>${sw('cloth', CLOTHS)}<div class="sect">Trim, cloak and shield</div>${sw('cloth2', CLOTHS)}
      <div class="sect">Cloak</div>${chips('cloak', ['None', 'Cape', 'Long cloak', 'Hooded'])}
      <div class="sect">Headgear</div>${chips('hat', ['Class style', 'None', 'Hood', 'Wide hat', 'Pointed hat', 'Helmet', 'Circlet'])}
      <p class="tiny muted" style="margin-top:8px">Armour, weapons and shield come from what ${esc(c.name)} carries.</p>`;
    $$('[data-lk3] button', el).forEach(b => b.onclick = () => { look[b.closest('[data-lk3]').dataset.lk3] = +b.dataset.v; workshopOpts(el, c, look, changed); changed(); });
    $$('[data-lc3] .chip', el).forEach(b => b.onclick = () => { const k = b.closest('[data-lc3]').dataset.lc3; look[k] = +b.dataset.v; if (k === 'hat' && +b.dataset.v === 1) look.mark = 3; else if (k === 'hat') look.mark = 0; workshopOpts(el, c, look, changed); changed(); });
  }
  return { preview, poseButtons, bindPoses, workshopOpts };
})();
