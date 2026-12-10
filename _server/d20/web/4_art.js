
// =====================================================================================================  ART
// Every picture is painted in code: places, faces, monster tokens and the travel map.
const SKINS = {
  human: ['#f6d7c3', '#eec1a2', '#dcab88', '#c68a62', '#a86f4b', '#8a5638', '#6b3f27', '#4f2c1b'],
  goblin: ['#8fae5a', '#7c9c48', '#6b8c3e', '#a5b96a', '#88a050', '#5f7f37', '#9bbf73', '#77933f'],
  orc: ['#8a9f78', '#7d9168', '#a3b08c', '#6e8560', '#93a07a', '#5f7552', '#879a6f', '#70806a'],
  tiefling: ['#c25b4a', '#a8444f', '#8e3d67', '#b56a8a', '#d0735c', '#7e3b55', '#a65a3b', '#9a4d7a'],
  goliath: ['#9aa3a8', '#8a9499', '#b0b6b8', '#7d878c', '#a7a091', '#c0b7a8', '#8f8a80', '#6f777c'],
  spirit: ['#cfe8ff', '#d8f0ff', '#e0f8ff', '#c0dcff', '#cfe8ff', '#d8f0ff', '#e0f8ff', '#c0dcff'],
};
const DRAGON_SKIN = { black: '#3a3a3f', blue: '#3f6fb5', brass: '#c9a14a', bronze: '#a8743b', copper: '#b86a3c', gold: '#e0b84a', green: '#4f8a4a', red: '#b8352d', silver: '#b8c2c8', white: '#e8eef2' };
const HAIRS = ['#2b1b10', '#5a3418', '#8a5a2b', '#c08a3e', '#e3c07a', '#a23b1f', '#6b6b6b', '#d8d8d8', '#1d1d2b', '#f2f2f2'];
const CLOTHS = ['#7a2d22', '#2f5d8a', '#3d6b3a', '#6b4a8a', '#8a6b2f', '#2f2f3a', '#a85a2a', '#5a2f4a', '#4a6b6b', '#8a2f5a', '#3a4a2a', '#6b6b6b'];
const EYES = ['#3b6fb0', '#5a8a3a', '#6b4a2a', '#2a2a2a', '#8a6b2a', '#7a3a8a'];

function face(x, S, p) {
  // p: {kind, skin, hair, eyes, style, beard, cloth, age, hat, mood, dragon, horns, seed}
  const k = p.kind || 'human';
  const R = rnd((p.seed || 7) * 97 + 13);
  const pal = SKINS[k] || SKINS.human;
  let skin = k === 'dragonborn' ? (DRAGON_SKIN[p.dragon] || '#b8352d') : pal[(p.skin || 0) % pal.length];
  if (k === 'elf' || k === 'dwarf' || k === 'halfling' || k === 'gnome') skin = SKINS.human[(p.skin || 0) % 8];
  const hair = HAIRS[(p.hair || 0) % HAIRS.length], cloth = CLOTHS[(p.cloth || 0) % CLOTHS.length], eye = EYES[(p.eyes || 0) % EYES.length];
  const old = p.age === 'old';
  x.save();
  x.clearRect(0, 0, S, S);
  // backdrop
  const g = x.createRadialGradient(S * .5, S * .4, S * .1, S * .5, S * .5, S * .7);
  g.addColorStop(0, k === 'spirit' ? '#2a3a5a' : '#f4e3bf'); g.addColorStop(1, k === 'spirit' ? '#0a1020' : '#b99a64');
  x.fillStyle = g; x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, 7); x.fill();
  x.beginPath(); x.arc(S / 2, S / 2, S / 2 - .5, 0, 7); x.clip();
  if (k === 'spirit') {
    for (let i = 0; i < 4; i++) { const gg = x.createRadialGradient(S * .5, S * .48, 2, S * .5, S * .5, S * (.42 - i * .07)); gg.addColorStop(0, 'rgba(220,245,255,.9)'); gg.addColorStop(1, 'rgba(120,180,255,0)'); x.fillStyle = gg; x.fillRect(0, 0, S, S); }
    x.fillStyle = 'rgba(20,40,80,.55)';
    x.beginPath(); x.ellipse(S * .41, S * .46, S * .05, S * .07, 0, 0, 7); x.ellipse(S * .59, S * .46, S * .05, S * .07, 0, 0, 7); x.fill();
    x.beginPath(); x.ellipse(S * .5, S * .62, S * .06, S * .035, 0, 0, 7); x.fill();
    x.restore(); return;
  }
  // body
  x.fillStyle = cloth;
  x.beginPath(); x.ellipse(S * .5, S * 1.04, S * .42, S * .3, 0, 0, 7); x.fill();
  x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(S * .47, S * .78, S * .06, S * .3);
  // neck
  x.fillStyle = skin; x.fillRect(S * .43, S * .62, S * .14, S * .16);
  const W = k === 'dwarf' || k === 'goliath' || k === 'orc' ? .26 : k === 'halfling' || k === 'gnome' ? .25 : k === 'goblin' ? .24 : .22;
  const H = k === 'goblin' ? .2 : k === 'dragonborn' ? .25 : .27;
  // ears
  if (k === 'elf' || k === 'goblin' || k === 'gnome') {
    x.fillStyle = skin;
    const ew = k === 'goblin' ? .2 : .1;
    for (const sgn_ of [-1, 1]) { x.beginPath(); x.moveTo(S * (.5 + sgn_ * W * .9), S * .44); x.lineTo(S * (.5 + sgn_ * (W + ew)), S * (k === 'goblin' ? .34 : .3)); x.lineTo(S * (.5 + sgn_ * W * .9), S * .52); x.fill(); }
  }
  // head
  x.fillStyle = skin;
  x.beginPath();
  if (k === 'dragonborn') { x.ellipse(S * .5, S * .44, S * W, S * H, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(S * .5, S * .56, S * .14, S * .1, 0, 0, 7); }
  else x.ellipse(S * .5, S * .45, S * W, S * H, 0, 0, 7);
  x.fill();
  x.fillStyle = 'rgba(0,0,0,.08)'; x.beginPath(); x.ellipse(S * .58, S * .5, S * W * .6, S * H * .8, 0, 0, 7); x.fill();
  if (k === 'dragonborn' || k === 'tiefling') {   // horns
    x.fillStyle = k === 'dragonborn' ? '#e9dcc0' : '#3a2a2a';
    for (const sgn_ of [-1, 1]) { x.beginPath(); x.moveTo(S * (.5 + sgn_ * .12), S * .24); x.quadraticCurveTo(S * (.5 + sgn_ * .3), S * .12, S * (.5 + sgn_ * .32), S * .02); x.lineTo(S * (.5 + sgn_ * .18), S * .26); x.fill(); }
  }
  if (k === 'dragonborn') { x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = S * .01; for (let i = 0; i < 8; i++) { x.beginPath(); x.arc(S * (.38 + (i % 4) * .08), S * (.3 + (i >> 2) * .06), S * .03, 0, 3.14); x.stroke(); } }
  if (k === 'goliath') { x.strokeStyle = 'rgba(40,40,60,.45)'; x.lineWidth = S * .012; x.beginPath(); x.moveTo(S * .36, S * .32); x.lineTo(S * .42, S * .42); x.moveTo(S * .64, S * .3); x.lineTo(S * .6, S * .4); x.stroke(); }
  // hair (back + top)
  const style = (p.style || 0) % 6;
  x.fillStyle = old ? '#d8d8d8' : hair;
  if (k !== 'dragonborn' && k !== 'goliath' && style !== 5 && p.hat !== 'helm') {
    x.beginPath(); x.ellipse(S * .5, S * .3, S * W * 1.05, S * .15, 0, 3.14, 6.29); x.fill();
    if (style === 1 || style === 4) { x.fillRect(S * (.5 - W * 1.05), S * .3, S * .07, S * .32); x.fillRect(S * (.5 + W * 1.05 - .07), S * .3, S * .07, S * .32); }
    if (style === 2) { x.beginPath(); x.arc(S * .5, S * .14, S * .08, 0, 7); x.fill(); }
    if (style === 3) { for (let i = 0; i < 7; i++) { x.beginPath(); x.arc(S * (.3 + i * .066), S * (.22 + R() * .05), S * .05, 0, 7); x.fill(); } }
    if (style === 4) { for (const sx of [.28, .72]) { for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(S * sx, S * (.6 + i * .06), S * .035, 0, 7); x.fill(); } } }
  }
  // eyes
  const mood = p.mood || 'calm';
  const ey = k === 'dragonborn' ? .4 : .45;
  for (const sx of [-1, 1]) {
    x.fillStyle = k === 'goblin' || k === 'tiefling' ? '#f3e46a' : '#fffdf6';
    x.beginPath(); x.ellipse(S * (.5 + sx * .085), S * ey, S * .04, S * (mood === 'scared' ? .04 : .03), 0, 0, 7); x.fill();
    x.fillStyle = k === 'goblin' || k === 'tiefling' || k === 'dragonborn' ? '#2a1a10' : eye;
    x.beginPath(); x.arc(S * (.5 + sx * .085 + (mood === 'sly' ? .012 : 0)), S * ey, S * .02, 0, 7); x.fill();
    // brows
    x.strokeStyle = old ? '#bbb' : (k === 'goblin' ? '#3a4a20' : hair); x.lineWidth = S * .018; x.lineCap = 'round';
    x.beginPath();
    const by = S * (ey - .055);
    const tilt = mood === 'angry' ? .025 : mood === 'sad' || mood === 'scared' ? -.02 : 0;
    x.moveTo(S * (.5 + sx * .045), by + S * tilt); x.lineTo(S * (.5 + sx * .125), by - S * tilt); x.stroke();
  }
  // nose
  x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = S * .014;
  x.beginPath();
  if (k === 'gnome') { x.fillStyle = skin; x.arc(S * .5, S * .52, S * .045, 0, 7); x.fill(); x.stroke(); }
  else if (k !== 'dragonborn') { x.moveTo(S * .5, S * .47); x.lineTo(S * .48, S * .54); x.lineTo(S * .515, S * .545); x.stroke(); }
  else { x.fillStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.arc(S * .46, S * .55, S * .012, 0, 7); x.arc(S * .54, S * .55, S * .012, 0, 7); x.fill(); }
  // mouth
  x.strokeStyle = '#5a2a1a'; x.lineWidth = S * .016;
  x.beginPath();
  const my = S * (k === 'dragonborn' ? .62 : .595);
  if (mood === 'happy') x.arc(S * .5, my - S * .02, S * .06, .3, 2.84);
  else if (mood === 'angry' || mood === 'sad') x.arc(S * .5, my + S * .035, S * .05, 3.5, 5.9);
  else if (mood === 'scared') { x.ellipse(S * .5, my, S * .03, S * .025, 0, 0, 7); }
  else if (mood === 'sly') { x.moveTo(S * .45, my); x.quadraticCurveTo(S * .52, my + S * .02, S * .56, my - S * .02); }
  else { x.moveTo(S * .45, my); x.lineTo(S * .55, my); }
  x.stroke();
  if (k === 'orc') { x.fillStyle = '#f3ecd8'; x.beginPath(); x.moveTo(S * .44, my + S * .01); x.lineTo(S * .43, my - S * .05); x.lineTo(S * .46, my); x.moveTo(S * .56, my + S * .01); x.lineTo(S * .57, my - S * .05); x.lineTo(S * .54, my); x.fill(); }
  if (k === 'goblin') { x.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(S * (.465 + i * .03), my); x.lineTo(S * (.475 + i * .03), my + S * .025); x.lineTo(S * (.485 + i * .03), my); x.fill(); } }
  // beard
  const beard = (p.beard || 0) % 4;
  if (beard && k !== 'dragonborn' && k !== 'goblin') {
    x.fillStyle = old ? '#e0e0e0' : hair;
    x.beginPath();
    if (beard === 1) x.ellipse(S * .5, S * .64, S * .1, S * .05, 0, 0, 3.14);
    else if (beard === 2) { x.moveTo(S * .34, S * .5); x.quadraticCurveTo(S * .5, S * .86, S * .66, S * .5); x.quadraticCurveTo(S * .5, S * .62, S * .34, S * .5); }
    else { x.moveTo(S * .3, S * .46); x.quadraticCurveTo(S * .5, S * 1.02, S * .7, S * .46); x.quadraticCurveTo(S * .5, S * .64, S * .3, S * .46); }
    x.fill();
    x.strokeStyle = '#5a2a1a'; x.lineWidth = S * .014; x.beginPath(); x.moveTo(S * .45, my); x.lineTo(S * .55, my); x.stroke();
  }
  if (old) { x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = S * .008; x.beginPath(); x.moveTo(S * .36, S * .34); x.lineTo(S * .44, S * .34); x.moveTo(S * .56, S * .34); x.lineTo(S * .64, S * .34); x.moveTo(S * .38, S * .52); x.lineTo(S * .4, S * .56); x.moveTo(S * .62, S * .52); x.lineTo(S * .6, S * .56); x.stroke(); }
  // hats
  const hat = p.hat || 'none';
  x.fillStyle = cloth;
  if (hat === 'witch' || hat === 'wizard') { x.fillStyle = hat === 'witch' ? '#2a2233' : '#2f3f7a'; x.beginPath(); x.ellipse(S * .5, S * .22, S * .32, S * .06, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(S * .33, S * .22); x.quadraticCurveTo(S * .5, S * -.05, S * .7, S * -.08); x.quadraticCurveTo(S * .58, S * .1, S * .67, S * .22); x.fill(); if (hat === 'wizard') { x.fillStyle = '#f6d48a'; x.font = `${S * .09}px serif`; x.fillText('✦', S * .48, S * .17); } }
  else if (hat === 'crown') { x.fillStyle = '#9a9aa6'; x.beginPath(); x.moveTo(S * .3, S * .24); x.lineTo(S * .3, S * .12); x.lineTo(S * .4, S * .19); x.lineTo(S * .5, S * .08); x.lineTo(S * .6, S * .19); x.lineTo(S * .7, S * .12); x.lineTo(S * .7, S * .24); x.fill(); x.fillStyle = '#c0392b'; x.beginPath(); x.arc(S * .5, S * .2, S * .03, 0, 7); x.fill(); }
  else if (hat === 'hood') { x.fillStyle = cloth; x.beginPath(); x.moveTo(S * .2, S * .78); x.quadraticCurveTo(S * .14, S * .1, S * .5, S * .1); x.quadraticCurveTo(S * .86, S * .1, S * .8, S * .78); x.lineTo(S * .72, S * .78); x.quadraticCurveTo(S * .74, S * .22, S * .5, S * .2); x.quadraticCurveTo(S * .26, S * .22, S * .28, S * .78); x.fill(); }
  else if (hat === 'bonnet') { x.fillStyle = '#f0e6d8'; x.beginPath(); x.ellipse(S * .5, S * .25, S * .3, S * .14, 0, 3.0, 6.42); x.fill(); x.fillStyle = '#d65a7a'; x.beginPath(); x.arc(S * .5, S * .13, S * .04, 0, 7); x.fill(); }
  else if (hat === 'kerchief') { x.fillStyle = '#c0392b'; x.beginPath(); x.ellipse(S * .5, S * .26, S * .27, S * .12, 0, 3.14, 6.29); x.fill(); }
  else if (hat === 'cap') { x.fillStyle = '#3d6b3a'; x.beginPath(); x.ellipse(S * .5, S * .24, S * .25, S * .1, 0, 3.14, 6.29); x.fill(); x.strokeStyle = '#c0392b'; x.lineWidth = S * .02; x.beginPath(); x.moveTo(S * .62, S * .2); x.quadraticCurveTo(S * .76, S * .04, S * .86, S * .1); x.stroke(); }
  else if (hat === 'helm') { x.fillStyle = '#8a8f98'; x.beginPath(); x.ellipse(S * .5, S * .32, S * (W + .03), S * .2, 0, 3.14, 6.29); x.fill(); x.fillRect(S * (.5 - W - .03), S * .3, S * .06, S * .2); x.fillRect(S * (.5 + W - .03), S * .3, S * .06, S * .2); x.fillStyle = '#6c7078'; x.fillRect(S * .485, S * .3, S * .03, S * .2); }
  else if (hat === 'circlet') { x.strokeStyle = '#e0b84a'; x.lineWidth = S * .025; x.beginPath(); x.ellipse(S * .5, S * .28, S * .22, S * .05, 0, 3.3, 6.1); x.stroke(); x.fillStyle = '#4e7fae'; x.beginPath(); x.arc(S * .5, S * .23, S * .025, 0, 7); x.fill(); }
  else if (hat === 'fur') { x.fillStyle = '#7a5a3a'; x.beginPath(); x.ellipse(S * .5, S * .25, S * .3, S * .13, 0, 3.14, 6.29); x.fill(); x.fillStyle = '#e8e0d0'; for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(S * (.28 + i * .088), S * .26, S * .03, 0, 7); x.fill(); } }
  x.restore();
}
const CLASS_HAT = { fighter: 'helm', wizard: 'wizard', cleric: 'circlet', rogue: 'hood', ranger: 'cap', barbarian: 'fur' };
function heroFace(cv, c, mood) {
  const L = c.look || {};
  const kind = { dwarf: 'dwarf', elf: 'elf', gnome: 'gnome', goliath: 'goliath', halfling: 'halfling', human: 'human', orc: 'orc', tiefling: 'tiefling', dragonborn: 'dragonborn' }[c.species] || 'human';
  face(cv.getContext('2d'), cv.width, { kind, skin: L.skin, hair: L.hair, eyes: L.eyes, style: L.style, beard: L.beard, cloth: L.cloth, hat: L.mark === 3 ? 'none' : CLASS_HAT[c.cls], mood: mood || (c.hp <= 0 ? 'sad' : 'calm'), seed: L.seed, dragon: (c.species_opt || {}).dragon });
}
function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }

// ---- monster tokens
function monsterIcon(x, S, mid, type) {
  const id = mid || '', R = rnd(id.length * 31 + id.charCodeAt(0));
  const bg = /undead/i.test(type) ? '#3a3a4a' : /beast/i.test(type) ? '#5a3a1a' : /fiend/i.test(type) ? '#5a1a1a' : /fey|celestial/i.test(type) ? '#1a3a5a' : '#3a2a1a';
  x.save(); x.clearRect(0, 0, S, S);
  const g = x.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2); g.addColorStop(0, bg); g.addColorStop(1, '#0a0503');
  x.fillStyle = g; x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, 7); x.fill();
  x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 1, 0, 7); x.clip();
  const has = re => re.test(id);
  if (has(/goblin|hobgoblin|bugbear/)) face(x, S, { kind: 'goblin', skin: id.length, cloth: 6, mood: 'angry', seed: id.length, hat: has(/boss|captain/) ? 'crown' : 'none' });
  else if (has(/orc/)) face(x, S, { kind: 'orc', skin: 1, cloth: 5, mood: 'angry', seed: 3 });
  else if (has(/wisp|light/)) face(x, S, { kind: 'spirit' });
  else if (has(/skeleton|lich|skull/)) { x.fillStyle = '#ece6d6'; x.beginPath(); x.ellipse(S * .5, S * .44, S * .26, S * .27, 0, 0, 7); x.fill(); x.fillRect(S * .38, S * .6, S * .24, S * .14); x.fillStyle = '#1a1a1a'; x.beginPath(); x.ellipse(S * .41, S * .45, S * .07, S * .08, 0, 0, 7); x.ellipse(S * .59, S * .45, S * .07, S * .08, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(S * .5, S * .52); x.lineTo(S * .47, S * .58); x.lineTo(S * .53, S * .58); x.fill(); for (let i = 0; i < 5; i++) x.fillRect(S * (.39 + i * .05), S * .64, S * .02, S * .08); }
  else if (has(/zombie|ghoul|ghast|mummy/)) { face(x, S, { kind: 'orc', skin: 5, cloth: 11, mood: 'sad', seed: 5, style: 3, hair: 6 }); x.strokeStyle = '#3a1a1a'; x.lineWidth = S * .02; x.beginPath(); x.moveTo(S * .36, S * .32); x.lineTo(S * .44, S * .4); x.moveTo(S * .38, S * .38); x.lineTo(S * .42, S * .34); x.stroke(); }
  else if (has(/wolf|dog|worg|jackal|hyena|mastiff|winter-wolf/)) { x.fillStyle = has(/winter/) ? '#e0e8ef' : '#6b625a'; x.beginPath(); x.moveTo(S * .2, S * .3); x.lineTo(S * .32, S * .08); x.lineTo(S * .42, S * .28); x.lineTo(S * .58, S * .28); x.lineTo(S * .68, S * .08); x.lineTo(S * .8, S * .3); x.quadraticCurveTo(S * .86, S * .6, S * .62, S * .72); x.lineTo(S * .5, S * .9); x.lineTo(S * .38, S * .72); x.quadraticCurveTo(S * .14, S * .6, S * .2, S * .3); x.fill(); x.fillStyle = '#f3e46a'; x.beginPath(); x.arc(S * .4, S * .42, S * .035, 0, 7); x.arc(S * .6, S * .42, S * .035, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(S * .5, S * .78, S * .05, 0, 7); x.fill(); }
  else if (has(/rat/)) { x.fillStyle = '#7a6a5a'; x.beginPath(); x.ellipse(S * .5, S * .55, S * .22, S * .2, 0, 0, 7); x.fill(); x.beginPath(); x.arc(S * .33, S * .32, S * .09, 0, 7); x.arc(S * .67, S * .32, S * .09, 0, 7); x.fill(); x.fillStyle = '#d08a8a'; x.beginPath(); x.arc(S * .5, S * .72, S * .04, 0, 7); x.fill(); x.fillStyle = '#c33'; x.beginPath(); x.arc(S * .42, S * .5, S * .03, 0, 7); x.arc(S * .58, S * .5, S * .03, 0, 7); x.fill(); }
  else if (has(/spider|ettercap/)) { x.strokeStyle = '#1a1a1a'; x.lineWidth = S * .04; for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) { x.beginPath(); x.moveTo(S * .5, S * .5); x.quadraticCurveTo(S * (.5 + sx * .3), S * (.25 + i * .12), S * (.5 + sx * .44), S * (.35 + i * .14)); x.stroke(); } x.fillStyle = '#2a2a2a'; x.beginPath(); x.arc(S * .5, S * .55, S * .17, 0, 7); x.arc(S * .5, S * .35, S * .1, 0, 7); x.fill(); x.fillStyle = '#c33'; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(S * (.44 + i * .04), S * .33, S * .015, 0, 7); x.fill(); } }
  else if (has(/stirge|bat/)) { x.fillStyle = '#4a2a3a'; x.beginPath(); x.moveTo(S * .5, S * .4); x.quadraticCurveTo(S * .2, S * .1, S * .06, S * .45); x.quadraticCurveTo(S * .3, S * .4, S * .5, S * .6); x.quadraticCurveTo(S * .7, S * .4, S * .94, S * .45); x.quadraticCurveTo(S * .8, S * .1, S * .5, S * .4); x.fill(); x.beginPath(); x.arc(S * .5, S * .52, S * .1, 0, 7); x.fill(); x.strokeStyle = '#c88'; x.lineWidth = S * .02; x.beginPath(); x.moveTo(S * .5, S * .6); x.lineTo(S * .5, S * .82); x.stroke(); }
  else if (has(/dragon|wyrmling|wyvern|drake/)) face(x, S, { kind: 'dragonborn', dragon: (id.split('-')[0]), mood: 'angry', cloth: 0 });
  else if (has(/ogre|troll|giant|ettin/)) face(x, S, { kind: 'orc', skin: 6, cloth: 4, mood: 'angry', seed: 9, beard: 1, hair: 1, style: 3 });
  else if (has(/ooze|jelly|cube|pudding/)) { x.fillStyle = has(/black/) ? '#1a1a1a' : has(/ochre/) ? '#c8902a' : '#6fbf6a'; x.beginPath(); x.moveTo(S * .15, S * .8); x.quadraticCurveTo(S * .1, S * .3, S * .5, S * .25); x.quadraticCurveTo(S * .9, S * .3, S * .85, S * .8); x.fill(); x.fillStyle = 'rgba(255,255,255,.5)'; x.beginPath(); x.arc(S * .4, S * .45, S * .05, 0, 7); x.fill(); }
  else if (has(/imp|devil|demon|quasit|hell|fiend/)) face(x, S, { kind: 'tiefling', skin: 1, cloth: 5, mood: 'sly', seed: 4 });
  else if (has(/elemental|mephit/)) { for (let i = 0; i < 5; i++) { x.strokeStyle = `hsla(${has(/fire|magma/) ? 20 : has(/ice|water/) ? 200 : 40},80%,${50 + i * 8}%,.8)`; x.lineWidth = S * .04; x.beginPath(); x.arc(S * .5, S * .5, S * (.1 + i * .07), i, i + 4); x.stroke(); } }
  else if (/humanoid/i.test(type) || has(/bandit|cultist|guard|scout|tough|spy|noble|priest|mage|commoner|knight|pirate|warrior|berserker|gladiator|assassin|veteran|druid/)) {
    const seed = id.length * 7 + (id.charCodeAt(1) || 0);
    face(x, S, { kind: 'human', skin: seed, hair: seed >> 1, style: seed % 6, beard: seed % 3, cloth: seed % 12, mood: 'angry', seed, hat: has(/cultist|fanatic|bandit|assassin|spy/) ? 'hood' : has(/guard|knight|warrior|veteran|gladiator/) ? 'helm' : has(/priest/) ? 'circlet' : has(/mage/) ? 'wizard' : 'none' });
  } else {
    x.fillStyle = '#d6a943'; x.font = `800 ${S * .5}px Cinzel,serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText((id[0] || '?').toUpperCase(), S / 2, S / 2 + 2);
  }
  x.restore();
}

// ---- scenes
const TIMES = {
  dawn: { sky: ['#f0a77f', '#fbe1b0'], hill: '#7b6a73', ground: '#6d7f4a', light: 'rgba(255,190,140,.15)', dark: 0 },
  day: { sky: ['#5b98cf', '#cfe7f5'], hill: '#7f9bb0', ground: '#6f9a48', light: 'rgba(255,250,220,.06)', dark: 0 },
  dusk: { sky: ['#3d2c5e', '#e98d5b'], hill: '#5c4660', ground: '#4f5d3a', light: 'rgba(255,140,80,.18)', dark: .15 },
  night: { sky: ['#0a1230', '#29406d'], hill: '#1f2a44', ground: '#1f2b24', light: 'rgba(40,60,120,.2)', dark: .45 },
};
function mix(a, b, t) { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); const r = (pa >> 16) + ((pb >> 16) - (pa >> 16)) * t, g = ((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t, bl = (pa & 255) + ((pb & 255) - (pa & 255)) * t; return `rgb(${r | 0},${g | 0},${bl | 0})`; }
function hillsLayer(x, W, H, y0, amp, col, R) { x.fillStyle = col; x.beginPath(); x.moveTo(0, H); let y = y0; for (let i = 0; i <= 24; i++) { y = y0 - Math.abs(Math.sin(i * .7 + R() * 2)) * amp - R() * amp * .3; x.lineTo(W * i / 24, y); } x.lineTo(W, H); x.fill(); }
function tree(x, cx, by, h, col, kind = 'round') { x.fillStyle = '#3a2614'; x.fillRect(cx - h * .05, by - h * .45, h * .1, h * .45); x.fillStyle = col; if (kind === 'pine') { for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(cx - h * (.32 - i * .07), by - h * (.3 + i * .22)); x.lineTo(cx, by - h * (.75 + i * .2)); x.lineTo(cx + h * (.32 - i * .07), by - h * (.3 + i * .22)); x.fill(); } } else { x.beginPath(); x.arc(cx, by - h * .62, h * .3, 0, 7); x.arc(cx - h * .2, by - h * .5, h * .22, 0, 7); x.arc(cx + h * .2, by - h * .52, h * .22, 0, 7); x.fill(); } }
function cottage(x, cx, by, w, T, R) { const h = w * .62; x.fillStyle = mix('#d8c49a', '#3a3040', T.dark); x.fillRect(cx - w / 2, by - h, w, h); x.fillStyle = mix('#b08a4a', '#2a2420', T.dark); x.beginPath(); x.moveTo(cx - w * .62, by - h); x.lineTo(cx, by - h - w * .5); x.lineTo(cx + w * .62, by - h); x.fill(); x.strokeStyle = 'rgba(0,0,0,.15)'; x.lineWidth = 1; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(cx - w * .5 + i * w * .2, by - h); x.lineTo(cx, by - h - w * .48); x.stroke(); } const lit = T.dark > .1; x.fillStyle = lit ? '#ffd77a' : '#4a5a6a'; x.fillRect(cx - w * .3, by - h * .7, w * .18, w * .16); x.fillRect(cx + w * .12, by - h * .7, w * .18, w * .16); x.fillStyle = '#5a3a1a'; x.fillRect(cx - w * .08, by - h * .5, w * .16, h * .5); if (lit) { const g = x.createRadialGradient(cx, by - h * .6, 2, cx, by - h * .6, w); g.addColorStop(0, 'rgba(255,200,100,.25)'); g.addColorStop(1, 'rgba(255,200,100,0)'); x.fillStyle = g; x.fillRect(cx - w, by - h * 1.6, w * 2, w * 2); } }
function stoneTower(x, cx, by, w, h, T, broken) { x.fillStyle = mix('#a49a8a', '#2e3038', T.dark); x.fillRect(cx - w / 2, by - h, w, h); x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1; for (let y = by - h; y < by; y += 9) { x.beginPath(); x.moveTo(cx - w / 2, y); x.lineTo(cx + w / 2, y); x.stroke(); } if (broken) { x.fillStyle = T.sky1; x.beginPath(); x.moveTo(cx - w / 2 - 1, by - h - 1); x.lineTo(cx - w * .1, by - h + w * .3); x.lineTo(cx + w * .2, by - h + w * .1); x.lineTo(cx + w / 2 + 1, by - h + w * .5); x.lineTo(cx + w / 2 + 1, by - h - 1); x.fill(); } else { x.fillStyle = mix('#7a4a3a', '#2a2228', T.dark); x.beginPath(); x.moveTo(cx - w * .65, by - h); x.lineTo(cx, by - h - w * 1.1); x.lineTo(cx + w * .65, by - h); x.fill(); } x.fillStyle = T.dark > .1 ? '#ffd77a' : '#2a2a3a'; x.fillRect(cx - w * .12, by - h * .7, w * .24, w * .4); }
function water(x, W, y0, y1, T) { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, mix(T.sky[1], '#203040', .4)); g.addColorStop(1, mix('#2a4a5a', '#0a1018', T.dark)); x.fillStyle = g; x.fillRect(0, y0, W, y1 - y0); }
function reeds(x, cx, by, n, h, R, col = '#4a5a2a') { x.strokeStyle = col; x.lineWidth = 2; for (let i = 0; i < n; i++) { const xx = cx + (R() - .5) * h; x.beginPath(); x.moveTo(xx, by); x.quadraticCurveTo(xx + (R() - .5) * 8, by - h * .5, xx + (R() - .5) * 14, by - h * (.6 + R() * .6)); x.stroke(); } }

function paintScene(cv, art) {
  const W = cv.width, H = cv.height, x = cv.getContext('2d');
  const kind = art.scene || 'road', T = Object.assign({}, TIMES[art.time] || TIMES.day);
  T.sky1 = T.sky[0];
  const R = rnd((kind.length * 1009 + (art.time || 'x').length * 17) | 0);
  const interior = ['interior', 'tavern', 'dungeon', 'cave'].includes(kind);
  // sky
  const g = x.createLinearGradient(0, 0, 0, H * .7); g.addColorStop(0, T.sky[0]); g.addColorStop(1, T.sky[1]); x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (!interior) {
    if (art.time === 'night') { for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,255,240,${.3 + R() * .7})`; x.fillRect(R() * W, R() * H * .5, 1.5, 1.5); } x.fillStyle = '#f4f0d8'; x.beginPath(); x.arc(W * .82, H * .18, H * .07, 0, 7); x.fill(); x.fillStyle = T.sky[0]; x.beginPath(); x.arc(W * .84, H * .16, H * .065, 0, 7); x.fill(); }
    else { const sx = art.time === 'dawn' ? W * .2 : art.time === 'dusk' ? W * .78 : W * .7, sy = art.time === 'day' ? H * .15 : H * .45; const sg = x.createRadialGradient(sx, sy, 2, sx, sy, H * .4); sg.addColorStop(0, 'rgba(255,245,200,.95)'); sg.addColorStop(.1, 'rgba(255,230,170,.6)'); sg.addColorStop(1, 'rgba(255,220,150,0)'); x.fillStyle = sg; x.fillRect(0, 0, W, H); }
    for (let i = 0; i < 5; i++) { x.fillStyle = `rgba(255,255,255,${art.time === 'night' ? .04 : .25})`; const cx = R() * W, cy = R() * H * .3; for (let j = 0; j < 4; j++) { x.beginPath(); x.ellipse(cx + j * 22, cy + (j % 2) * 5, 30, 10, 0, 0, 7); x.fill(); } }
    hillsLayer(x, W, H, H * .55, H * .18, mix(T.hill, T.sky[1], .45), R);
    hillsLayer(x, W, H, H * .66, H * .12, T.hill, R);
    x.fillStyle = T.ground; x.fillRect(0, H * .7, W, H * .3);
    const gg = x.createLinearGradient(0, H * .7, 0, H); gg.addColorStop(0, 'rgba(0,0,0,0)'); gg.addColorStop(1, 'rgba(0,0,0,.35)'); x.fillStyle = gg; x.fillRect(0, H * .7, W, H * .3);
  }
  const tcol = mix('#3f6b32', '#102018', T.dark), tfar = mix('#5b7f4a', '#1a2a24', T.dark);
  const ground = H * .78;
  switch (kind) {
    case 'village': case 'town': {
      for (let i = 0; i < 8; i++) tree(x, R() * W, H * .7, H * (.16 + R() * .08), tfar);
      stoneTower(x, W * .62, ground - 6, H * .09, H * .42, T, false);
      x.fillStyle = art.lantern === false ? '#333' : '#ffe08a'; x.beginPath(); x.arc(W * .62, ground - 6 - H * .46, H * .022, 0, 7); x.fill();
      const n = kind === 'town' ? 7 : 5;
      for (let i = 0; i < n; i++) cottage(x, W * (.08 + i * .19) + (i > 2 ? W * .04 : 0), ground + (i % 2) * 6, H * (.16 + R() * .05), T, R);
      x.strokeStyle = 'rgba(60,40,20,.6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(W * .05, H * .55); x.quadraticCurveTo(W * .3, H * .65, W * .55, H * .55); x.stroke();
      ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#e67e22', '#9b59b6'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(W * (.08 + i * .08), H * (.56 + Math.sin(i * 1.3) * .015 + i * .006), 4, 0, 7); x.fill(); });
      break; }
    case 'ford': case 'river': case 'bridge': case 'lake': {
      for (let i = 0; i < 6; i++) tree(x, R() * W, H * .72, H * .18, tfar);
      water(x, W, H * .74, H, T);
      for (let i = 0; i < 6; i++) { x.fillStyle = mix('#8a8278', '#2a2a2a', T.dark); x.beginPath(); x.ellipse(W * (.15 + i * .1), H * (.86 + (i % 2) * .03), W * .025, H * .018, 0, 0, 7); x.fill(); }
      if (kind === 'ford') { cottage(x, W * .78, H * .74, H * .22, T, R); }
      if (kind === 'bridge') { x.fillStyle = mix('#9a9080', '#2a2a30', T.dark); x.beginPath(); x.moveTo(W * .1, H * .74); x.quadraticCurveTo(W * .5, H * .55, W * .9, H * .74); x.lineTo(W * .9, H * .8); x.quadraticCurveTo(W * .5, H * .62, W * .1, H * .8); x.fill(); }
      reeds(x, W * .05, H * .8, 16, H * .12, R); reeds(x, W * .95, H * .82, 14, H * .12, R);
      break; }
    case 'forest': case 'hollow': {
      for (let i = 0; i < 16; i++) tree(x, R() * W, H * (.66 + R() * .05), H * (.25 + R() * .1), tfar, R() > .5 ? 'pine' : 'round');
      for (let i = 0; i < 9; i++) { const tx = R() * W; x.fillStyle = mix('#4a3420', '#100a08', T.dark); x.fillRect(tx, 0, W * .025 + R() * W * .02, H * .9); }
      x.fillStyle = mix('#3d5a2a', '#0a1408', T.dark); x.fillRect(0, 0, W, H * .12);
      for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(R() * W, R() * H * .16, H * .1, 0, 7); x.fill(); }
      if (kind === 'hollow') { x.fillStyle = mix('#5a3a1e', '#1a120a', T.dark); x.beginPath(); x.moveTo(W * .35, ground + 6); x.quadraticCurveTo(W * .38, H * .3, W * .5, H * .25); x.quadraticCurveTo(W * .62, H * .3, W * .65, ground + 6); x.fill(); x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(W * .46, H * .52, H * .04, 0, 7); x.fill(); x.fillStyle = '#6b3a1a'; x.beginPath(); x.ellipse(W * .54, H * .66, H * .06, H * .1, 0, 3.14, 6.29); x.fillRect(W * .54 - H * .06, H * .66, H * .12, H * .12); x.fill(); x.fillStyle = mix('#3f6b32', '#102018', T.dark); x.beginPath(); x.ellipse(W * .5, H * .22, W * .2, H * .14, 0, 0, 7); x.fill(); }
      if (art.time === 'day') { x.fillStyle = 'rgba(255,250,200,.12)'; for (let i = 0; i < 4; i++) { x.beginPath(); const bx = W * (.2 + i * .2); x.moveTo(bx, 0); x.lineTo(bx + W * .04, 0); x.lineTo(bx + W * .12, H); x.lineTo(bx + W * .06, H); x.fill(); } }
      break; }
    case 'camp': {
      for (let i = 0; i < 6; i++) tree(x, R() * W, H * .7, H * .2, tfar);
      x.fillStyle = mix('#5a4a2a', '#1a140a', T.dark); x.beginPath(); x.moveTo(0, H * .72); x.quadraticCurveTo(W * .5, H * .55, W, H * .72); x.lineTo(W, H); x.lineTo(0, H); x.fill();
      for (let i = 0; i < 5; i++) { x.fillStyle = '#120a04'; x.beginPath(); x.ellipse(W * (.15 + i * .17), H * (.74 + (i % 2) * .05), W * .035, H * .045, 0, 3.14, 6.29); x.fill(); }
      x.strokeStyle = '#6b4a2a'; x.lineWidth = 4; x.beginPath(); x.moveTo(W * .78, ground); x.lineTo(W * .8, H * .35); x.moveTo(W * .88, ground); x.lineTo(W * .86, H * .35); x.stroke(); x.fillStyle = '#6b4a2a'; x.fillRect(W * .76, H * .33, W * .14, H * .04);
      x.strokeStyle = 'rgba(80,60,40,.7)'; x.lineWidth = 1; x.beginPath(); x.moveTo(W * .1, H * .5); x.quadraticCurveTo(W * .4, H * .6, W * .76, H * .38); x.stroke();
      for (let i = 0; i < 8; i++) { x.fillStyle = ['#c0392b', '#2980b9', '#f1c40f', '#8e44ad'][i % 4]; x.fillRect(W * (.12 + i * .08), H * (.52 + Math.sin(i) * .02 + i * .006), 6, 10); }
      break; }
    case 'tower': case 'hills': case 'mountain': case 'castle': case 'ruin': {
      x.fillStyle = mix('#6b7a4a', '#1a2018', T.dark); x.beginPath(); x.moveTo(0, H); x.lineTo(0, H * .8); x.quadraticCurveTo(W * .45, H * .3, W * .9, H * .75); x.lineTo(W, H * .8); x.lineTo(W, H); x.fill();
      if (kind === 'tower') stoneTower(x, W * .46, H * .5, H * .12, H * .32, T, true);
      if (kind === 'castle') { for (let i = 0; i < 3; i++) stoneTower(x, W * (.34 + i * .12), H * .5, H * .08, H * (.22 + (i % 2) * .1), T, false); x.fillStyle = mix('#a49a8a', '#2e3038', T.dark); x.fillRect(W * .34, H * .38, W * .24, H * .14); }
      if (kind === 'ruin') { for (let i = 0; i < 5; i++) { x.fillStyle = mix('#a49a8a', '#2e3038', T.dark); x.fillRect(W * (.2 + i * .13), H * (.5 - R() * .1), W * .035, H * (.2 + R() * .1)); } }
      if (kind === 'mountain') { x.fillStyle = mix('#8a8f9a', '#202230', T.dark); x.beginPath(); x.moveTo(W * .2, H * .7); x.lineTo(W * .45, H * .15); x.lineTo(W * .75, H * .7); x.fill(); x.fillStyle = '#f0f4f8'; x.beginPath(); x.moveTo(W * .4, H * .25); x.lineTo(W * .45, H * .15); x.lineTo(W * .5, H * .25); x.fill(); }
      for (let i = 0; i < 5; i++) { x.strokeStyle = '#111'; x.lineWidth = 1.5; const bx = W * (.55 + R() * .3), by = H * (.15 + R() * .2); x.beginPath(); x.moveTo(bx - 6, by); x.quadraticCurveTo(bx - 3, by - 4, bx, by); x.quadraticCurveTo(bx + 3, by - 4, bx + 6, by); x.stroke(); }
      break; }
    case 'marsh': {
      water(x, W, H * .7, H, T);
      for (let i = 0; i < 7; i++) { const bx = R() * W; x.strokeStyle = mix('#3a2a1a', '#0a0808', T.dark); x.lineWidth = 4; x.beginPath(); x.moveTo(bx, H * .8); x.lineTo(bx + 4, H * .45); x.lineTo(bx + 18, H * .38); x.moveTo(bx + 3, H * .55); x.lineTo(bx - 12, H * .48); x.stroke(); }
      for (let i = 0; i < 6; i++) reeds(x, R() * W, H * (.78 + R() * .15), 12, H * .14, R, mix('#5a6a2a', '#101808', T.dark));
      for (let i = 0; i < 6; i++) { x.fillStyle = mix('#5a4a3a', '#151010', T.dark); x.fillRect(W * (.1 + i * .15), H * (.74 + (i % 2) * .04), 5, H * .1); }
      break; }
    case 'chapel': {
      water(x, W, H * .72, H, T);
      const cx = W * .5, by = H * .78;
      x.fillStyle = mix('#a49a8a', '#262830', T.dark); x.fillRect(cx - W * .16, by - H * .3, W * .32, H * .3);
      x.beginPath(); x.moveTo(cx - W * .19, by - H * .3); x.lineTo(cx, by - H * .5); x.lineTo(cx + W * .19, by - H * .3); x.fill();
      x.fillRect(cx - W * .03, by - H * .64, W * .06, H * .2);
      x.fillStyle = '#d8c060'; x.beginPath(); x.arc(cx, by - H * .58, H * .025, 0, 7); x.fill();
      x.fillStyle = T.dark > .1 ? '#9fe0ff' : '#2a3040'; for (const ox of [-.09, 0, .09]) { x.beginPath(); x.ellipse(cx + W * ox, by - H * .17, W * .02, H * .06, 0, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(20,40,50,.55)'; x.fillRect(cx - W * .2, by - H * .06, W * .4, H * .06);
      for (let i = 0; i < 6; i++) reeds(x, R() * W, H * .9, 10, H * .12, R, mix('#4a5a2a', '#101808', T.dark));
      break; }
    case 'tavern': case 'interior': case 'dungeon': case 'cave': {
      const wall = kind === 'cave' ? '#3a332c' : kind === 'dungeon' ? '#4a4a52' : '#6b4a2c';
      x.fillStyle = mix(wall, '#0a0806', .35); x.fillRect(0, 0, W, H);
      if (kind === 'tavern' || kind === 'interior') { x.fillStyle = '#3a2412'; for (let i = 0; i < 4; i++) x.fillRect(0, H * (.08 + i * .015) + i * H * .02, W, H * .03); for (let i = 0; i < 6; i++) x.fillRect(W * (.08 + i * .17), 0, W * .02, H * .7); x.fillStyle = '#4a3220'; x.fillRect(0, H * .7, W, H * .3); x.fillStyle = '#5a4030'; x.fillRect(W * .7, H * .35, W * .2, H * .35); x.fillStyle = '#1a0e06'; x.fillRect(W * .73, H * .45, W * .14, H * .25); for (let i = 0; i < 3; i++) { x.fillStyle = '#5a3a1e'; x.fillRect(W * (.1 + i * .2), H * .72, W * .14, H * .04); x.fillRect(W * (.12 + i * .2), H * .76, W * .02, H * .12); x.fillRect(W * (.22 + i * .2), H * .76, W * .02, H * .12); } }
      else { x.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 40; i++) { x.fillRect(R() * W, R() * H, W * .06, H * .04); } x.fillStyle = '#1a1410'; x.fillRect(0, H * .78, W, H * .22); if (kind === 'cave') { x.fillStyle = '#05030a'; x.beginPath(); x.ellipse(W * .5, H * .6, W * .22, H * .35, 0, 0, 7); x.fill(); } }
      break; }
    case 'coast': { water(x, W, H * .6, H, T); x.fillStyle = mix('#d8c49a', '#2a2420', T.dark); x.beginPath(); x.moveTo(0, H); x.lineTo(0, H * .7); x.quadraticCurveTo(W * .4, H * .82, W, H * .8); x.lineTo(W, H); x.fill(); break; }
    case 'farm': { for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#c8b060' : '#8aa050'; x.beginPath(); x.moveTo(0, H * (.72 + i * .05)); x.lineTo(W, H * (.7 + i * .05)); x.lineTo(W, H * (.75 + i * .05)); x.lineTo(0, H * (.77 + i * .05)); x.fill(); } cottage(x, W * .7, H * .72, H * .24, T, R); break; }
    default: { x.fillStyle = mix('#a08a5a', '#2a2418', T.dark); x.beginPath(); x.moveTo(W * .42, H * .7); x.lineTo(W * .58, H * .7); x.lineTo(W * .8, H); x.lineTo(W * .2, H); x.fill(); for (let i = 0; i < 8; i++) tree(x, i < 4 ? R() * W * .3 : W * .7 + R() * W * .3, H * (.72 + R() * .1), H * .2, tcol); }
  }
  if (!interior) for (let i = 0; i < 5; i++) tree(x, (i < 3 ? R() * .15 : .85 + R() * .15) * W, H * (.98 + R() * .05), H * (.3 + R() * .15), tcol, R() > .5 ? 'pine' : 'round');
  x.fillStyle = T.light; x.fillRect(0, 0, W, H);
  if (T.dark) { x.fillStyle = `rgba(5,8,25,${T.dark * .5})`; x.fillRect(0, 0, W, H); }
  const vg = x.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, W * .7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
}

// animated overlays on top of a cached scene
const Scene = (() => {
  let cv, base, art = {}, raf = 0, last = 0, parts = [];
  function set(canvasEl, a) {
    cv = canvasEl; art = a || { scene: 'road', time: 'day' };
    const r = cv.getBoundingClientRect();
    const W = Math.max(320, Math.round(r.width * Math.min(2, devicePixelRatio || 1))), H = Math.max(120, Math.round(r.height * Math.min(2, devicePixelRatio || 1)));
    cv.width = W; cv.height = H;
    base = document.createElement('canvas'); base.width = W; base.height = H;
    paintScene(base, art);
    parts = [];
    const R = rnd(7);
    const wx = art.weather || 'clear';
    for (let i = 0; i < (wx === 'rain' || wx === 'storm' ? 140 : wx === 'snow' ? 90 : 0); i++) parts.push({ k: wx === 'snow' ? 's' : 'r', x: R() * W, y: R() * H, v: .6 + R() * .6 });
    if (['marsh', 'chapel'].includes(art.scene) || art.time === 'night') for (let i = 0; i < 9; i++) parts.push({ k: art.scene === 'marsh' || art.scene === 'chapel' ? 'w' : 'f', x: R() * W, y: H * (.4 + R() * .45), p: R() * 6 });
    if (['camp', 'tavern', 'hollow', 'interior'].includes(art.scene)) parts.push({ k: 'fire', x: art.scene === 'camp' ? W * .5 : art.scene === 'hollow' ? W * .46 : W * .8, y: art.scene === 'camp' ? H * .86 : art.scene === 'hollow' ? H * .22 : H * .66 });
    if (art.scene === 'ford') parts.push({ k: 'wheel', x: W * .9, y: H * .66 });
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function loop(now) {
    raf = 0;
    if (!cv || !document.body.contains(cv) || S.screen !== 'table') return;
    if (now - last > 45) {
      last = now;
      const x = cv.getContext('2d'), W = cv.width, H = cv.height, t = now / 1000;
      x.drawImage(base, 0, 0);
      if (art.weather === 'mist' || ['marsh'].includes(art.scene)) {
        for (let i = 0; i < 4; i++) { const yy = H * (.55 + i * .1), off = ((t * (8 + i * 4)) % W); const g = x.createLinearGradient(0, yy - 30, 0, yy + 30); g.addColorStop(0, 'rgba(220,230,240,0)'); g.addColorStop(.5, `rgba(220,230,240,${.16 + i * .04})`); g.addColorStop(1, 'rgba(220,230,240,0)'); x.fillStyle = g; for (const ox of [-W, 0]) { x.beginPath(); x.ellipse(off + ox + W * .5, yy, W * .6, 34, 0, 0, 7); x.fill(); } }
      }
      for (const p of parts) {
        if (p.k === 'r') { p.y += 14 * p.v; p.x -= 3; if (p.y > H) { p.y = -10; p.x = Math.random() * W * 1.2; } x.strokeStyle = 'rgba(200,210,230,.45)'; x.lineWidth = 1; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x - 3, p.y + 10); x.stroke(); }
        else if (p.k === 's') { p.y += 1.6 * p.v; p.x += Math.sin(t + p.v * 9) * .6; if (p.y > H) p.y = -4; x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(p.x, p.y, 2 * p.v, 0, 7); x.fill(); }
        else if (p.k === 'w' || p.k === 'f') { const yy = p.y + Math.sin(t * 1.3 + p.p) * 8, xx = p.x + Math.sin(t * .7 + p.p * 2) * 14; const g = x.createRadialGradient(xx, yy, 0, xx, yy, p.k === 'w' ? 16 : 6); g.addColorStop(0, p.k === 'w' ? 'rgba(200,240,255,.95)' : 'rgba(255,240,140,.9)'); g.addColorStop(1, 'rgba(160,220,255,0)'); x.fillStyle = g; x.fillRect(xx - 20, yy - 20, 40, 40); }
        else if (p.k === 'fire') { for (let i = 0; i < 5; i++) { const fx = p.x + Math.sin(t * 9 + i) * 4, fh = 18 + Math.sin(t * 13 + i * 2) * 6; const g = x.createRadialGradient(fx, p.y - fh * .4, 1, fx, p.y - fh * .4, fh); g.addColorStop(0, 'rgba(255,240,160,.9)'); g.addColorStop(.4, 'rgba(255,140,40,.6)'); g.addColorStop(1, 'rgba(255,60,0,0)'); x.fillStyle = g; x.fillRect(fx - fh, p.y - fh * 2, fh * 2, fh * 2); } if (art.scene !== 'tavern') for (let i = 0; i < 5; i++) { const sy = p.y - 30 - ((t * 20 + i * 18) % 90); x.fillStyle = `rgba(160,160,160,${.25 * (1 - (p.y - 30 - sy) / 90)})`; x.beginPath(); x.arc(p.x + Math.sin(t + i) * 8, sy, 8 + (p.y - sy) * .08, 0, 7); x.fill(); } }
        else if (p.k === 'wheel') { x.save(); x.translate(p.x, p.y); x.rotate(t * .8); x.strokeStyle = '#4a3a2a'; x.lineWidth = 4; x.beginPath(); x.arc(0, 0, H * .1, 0, 7); x.stroke(); for (let i = 0; i < 8; i++) { x.rotate(Math.PI / 4); x.beginPath(); x.moveTo(0, 0); x.lineTo(H * .1, 0); x.stroke(); } x.restore(); }
      }
      if (art.weather === 'storm' && Math.random() < .012) { x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(0, 0, W, H); }
    }
    raf = requestAnimationFrame(loop);
  }
  return { set, kick() { if (!raf && cv) raf = requestAnimationFrame(loop); } };
})();

// ---- travel map
function paintMap(cv, m, opts = {}) {
  const W = cv.width, H = cv.height, x = cv.getContext('2d');
  const sx = W / (m.w || 100), sy = H / (m.h || 70);
  x.clearRect(0, 0, W, H);
  const g = x.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * .7); g.addColorStop(0, '#f3e5c4'); g.addColorStop(1, '#cdb282');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const R = rnd(11);
  for (const f of m.features || []) {
    if (f.kind === 'river') { x.strokeStyle = '#6e9cb8'; x.lineWidth = 5 * Math.min(sx, sy) / 4; x.lineCap = 'round'; x.beginPath(); f.pts.forEach((p, i) => i ? x.lineTo(p[0] * sx, p[1] * sy) : x.moveTo(p[0] * sx, p[1] * sy)); x.stroke(); }
    else if (f.kind === 'forest') { for (let i = 0; i < f.r * 1.5; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * f.r; const tx = (f.x + Math.cos(a) * d) * sx, ty = (f.y + Math.sin(a) * d * .7) * sy; x.fillStyle = '#4f6b3a'; x.beginPath(); x.moveTo(tx, ty - 7); x.lineTo(tx - 5, ty + 3); x.lineTo(tx + 5, ty + 3); x.fill(); x.fillStyle = '#5a3a1a'; x.fillRect(tx - 1, ty + 3, 2, 3); } }
    else if (f.kind === 'hills' || f.kind === 'mountains') { x.strokeStyle = '#7a5a3a'; x.lineWidth = 1.5; for (let i = 0; i < f.r; i++) { const tx = (f.x + (R() - .5) * f.r * 1.6) * sx, ty = (f.y + (R() - .5) * f.r) * sy; x.beginPath(); x.arc(tx, ty + 6, 7, 3.6, 5.8); x.stroke(); } }
    else if (f.kind === 'marsh') { for (let i = 0; i < f.r * 2; i++) { const tx = (f.x + (R() - .5) * f.r * 1.8) * sx, ty = (f.y + (R() - .5) * f.r) * sy; x.strokeStyle = '#5a7a6a'; x.lineWidth = 1; x.beginPath(); x.moveTo(tx - 4, ty); x.lineTo(tx + 4, ty); x.moveTo(tx, ty); x.lineTo(tx - 2, ty - 5); x.moveTo(tx, ty); x.lineTo(tx + 2, ty - 6); x.stroke(); } }
    else if (f.kind === 'fields') { x.strokeStyle = '#a8904a'; x.lineWidth = 1; for (let i = 0; i < 4; i++) { const tx = (f.x + (R() - .5) * f.r * 1.4) * sx, ty = (f.y + (R() - .5) * f.r) * sy; x.strokeRect(tx - 8, ty - 5, 16, 10); x.beginPath(); for (let k = -6; k <= 6; k += 3) { x.moveTo(tx + k, ty - 5); x.lineTo(tx + k, ty + 5); } x.stroke(); } }
  }
  const L = Object.fromEntries((m.locations || []).map(l => [l.id, l]));
  x.setLineDash([5, 5]); x.strokeStyle = '#7a4a1e'; x.lineWidth = 2;
  for (const [a, b] of m.paths || []) { if (!L[a] || !L[b]) continue; x.beginPath(); x.moveTo(L[a].x * sx, L[a].y * sy); x.lineTo(L[b].x * sx, L[b].y * sy); x.stroke(); }
  x.setLineDash([]);
  const icon = { village: '🏘', town: '🏘', ford: '🌊', forest: '🌲', hollow: '🏚', camp: '⛺', tower: '🗼', marsh: '🌾', chapel: '⛪', road: '🪧', cave: '🕳', ruin: '🏛', castle: '🏰', tavern: '🍺', hills: '⛰', mountain: '🏔', coast: '🏖', dungeon: '🗝', farm: '🌾', bridge: '🌉', lake: '💧' };
  for (const l of m.locations || []) {
    const px = l.x * sx, py = l.y * sy;
    x.globalAlpha = l.seen ? 1 : .45;
    x.font = `${Math.max(16, W / 26)}px serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(l.seen ? (icon[l.kind] || '●') : '❔', px, py);
    x.font = `700 ${Math.max(15, W / 30)}px Caveat, cursive`; x.fillStyle = '#3a2410';
    x.fillText(l.seen ? l.name : '???', px, py + Math.max(15, W / 26));
    x.globalAlpha = 1;
  }
  const at = L[opts.at || m.at];
  if (at) { const px = (opts.pos ? opts.pos[0] : at.x) * sx, py = (opts.pos ? opts.pos[1] : at.y) * sy; x.fillStyle = '#9b2318'; x.beginPath(); x.moveTo(px, py - 4); x.arc(px, py - 18, 8, 2.6, .55); x.closePath(); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(px, py - 18, 3, 0, 7); x.fill(); }
  x.font = `800 ${Math.max(14, W / 28)}px Cinzel, serif`; x.fillStyle = '#5a2c10'; x.textAlign = 'left'; x.fillText(m.title || '', 10, 18);
  x.save(); x.translate(W - 26, H - 26); x.strokeStyle = '#5a2c10'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, -16); x.lineTo(5, 0); x.lineTo(0, 16); x.lineTo(-5, 0); x.closePath(); x.stroke(); x.font = '700 11px Cinzel'; x.fillStyle = '#5a2c10'; x.textAlign = 'center'; x.fillText('N', 0, -20); x.restore();
}
