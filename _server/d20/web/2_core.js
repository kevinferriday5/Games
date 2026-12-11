<script type="module">
// =====================================================================================================  CORE
// d20 Tales. The server (/api/d20/...) owns every rule and every die; this page shows things and sends choices.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sgn = n => (n >= 0 ? '+' : '') + n;
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };
function myUid() {
  let u = store.get('kg-uid');
  if (!u || !/^[A-Za-z0-9_-]{8,64}$/.test(u)) { u = ((crypto.randomUUID && crypto.randomUUID()) || (Math.random().toString(36).slice(2) + Date.now().toString(36))).replace(/[^A-Za-z0-9_-]/g, ''); store.set('kg-uid', u); }
  return u;
}
const UID = myUid();
const S = { srd: null, me: null, name: store.get('kg-name') || '', screen: 'home', table: null, sound: store.get('d20-sound') !== 'off' };

async function api(path, body) {
  const opt = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: UID, ...body }) } : { cache: 'no-store' };
  let r;
  try { r = await fetch('/api/d20/' + path, opt); } catch (e) { throw new Error('Can\'t reach the server. Check your connection.'); }
  let d = {};
  try { d = await r.json(); } catch (e) { }
  if (!r.ok) throw new Error(d.error || ('Server error ' + r.status));
  return d;
}
const get = (path, q = {}) => api(path + '?' + new URLSearchParams({ uid: UID, ...q }));
async function tryApi(path, body) { try { return await api(path, body); } catch (e) { toast(e.message, true); return null; } }

function toast(msg, err) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toast').appendChild(t);
  setTimeout(() => t.remove(), err ? 4200 : 2800);
  if (err) sfx('bad');
}
function modal(html, onclose) {
  const m = $('#modal');
  $('.mbody', m).innerHTML = html;
  m.classList.remove('hidden');
  const close = () => { m.classList.add('hidden'); $('.mbody', m).innerHTML = ''; onclose && onclose(); };
  $('.x', m).onclick = close;
  m.onclick = e => { if (e.target === m) close(); };
  return { el: $('.mbody', m), close };
}
function show(id) {
  $$('#app > section').forEach(s => s.classList.toggle('hidden', s.id !== id));
  S.screen = id;
  window.scrollTo(0, 0);
}
function banner(text) {
  const b = document.createElement('div');
  b.className = 'banner';
  b.textContent = text;
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 2300);
}

// ----------------------------------------------------------------------------- sound (Web Audio, made in code)
let AC = null;
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
function tone(f, t0, dur, type = 'sine', vol = .15, f2) {
  const a = ac(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, a.currentTime + t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, a.currentTime + t0 + dur);
  g.gain.setValueAtTime(0, a.currentTime + t0); g.gain.linearRampToValueAtTime(vol, a.currentTime + t0 + .01);
  g.gain.exponentialRampToValueAtTime(.001, a.currentTime + t0 + dur);
  o.connect(g).connect(a.destination); o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + dur + .05);
}
function noise(t0, dur, vol = .2, hp = 900) {
  const a = ac(); if (!a) return;
  const b = a.createBuffer(1, Math.max(1, a.sampleRate * dur), a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
  f.type = 'highpass'; f.frequency.value = hp; s.buffer = b; g.gain.value = vol;
  s.connect(f).connect(g).connect(a.destination); s.start(a.currentTime + t0);
}
function sfx(k) {
  if (!S.sound) return;
  switch (k) {
    case 'clack': for (let i = 0; i < 5; i++) noise(i * .09 + Math.random() * .05, .05, .25 - i * .04, 1600); break;
    case 'land': noise(0, .08, .3, 700); tone(180, 0, .08, 'triangle', .1); break;
    case 'good': tone(523, 0, .14, 'triangle'); tone(784, .1, .22, 'triangle'); break;
    case 'bad': tone(220, 0, .2, 'sawtooth', .06, 140); break;
    case 'crit': [523, 659, 784, 1046].forEach((f, i) => tone(f, i * .09, .3, 'triangle', .14)); tone(1318, .4, .5, 'sine', .1); break;
    case 'fumble': tone(300, 0, .25, 'sawtooth', .07, 200); tone(200, .22, .45, 'sawtooth', .07, 90); break;
    case 'hit': noise(0, .12, .35, 300); tone(110, 0, .12, 'square', .06, 60); break;
    case 'miss': noise(0, .2, .12, 2500); break;
    case 'spell': tone(400, 0, .4, 'sine', .08, 1400); tone(800, .05, .35, 'triangle', .05, 2000); break;
    case 'heal': [440, 554, 659].forEach((f, i) => tone(f, i * .07, .3, 'sine', .09)); break;
    case 'coin': tone(1300, 0, .08, 'square', .05); tone(1750, .06, .14, 'square', .05); break;
    case 'page': noise(0, .25, .08, 3000); break;
    case 'level': [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, i * .1, .35, 'triangle', .12)); break;
    case 'turn': tone(660, 0, .1, 'sine', .08); tone(880, .08, .12, 'sine', .08); break;
    case 'down': tone(300, 0, .5, 'sine', .1, 80); break;
  }
}
$('#sound').onclick = () => { S.sound = !S.sound; store.set('d20-sound', S.sound ? 'on' : 'off'); $('#sound').textContent = S.sound ? '🔊' : '🔇'; if (S.sound) sfx('good'); };
$('#sound').textContent = S.sound ? '🔊' : '🔇';

// ----------------------------------------------------------------------------- confetti (natural 20s, level-ups, victory)
function confetti(n = 140) {
  const cv = $('#confetti'), x = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ['#d6a943', '#9b2318', '#f6d48a', '#2f7a35', '#4e7fae', '#fff4d8'];
  const P = Array.from({ length: n }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .55, vx: (Math.random() - .5) * 14, vy: -Math.random() * 16 - 6, r: Math.random() * 6.28, vr: (Math.random() - .5) * .4, c: cols[Math.random() * cols.length | 0], w: 5 + Math.random() * 6 }));
  let t = 0;
  (function f() {
    t++; x.clearRect(0, 0, cv.width, cv.height);
    P.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .45; p.vx *= .99; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2); x.restore(); });
    if (t < 150) requestAnimationFrame(f); else x.clearRect(0, 0, cv.width, cv.height);
  })();
}

// ----------------------------------------------------------------------------- animation queue (events play one after another)
const Q = { list: [], busy: false, fast: false };
function enqueue(fn) { Q.list.push(fn); if (!Q.busy) runQ(); }
async function runQ() {
  Q.busy = true;
  // one stuck animation must never freeze the table: give up on an event after 30 s and carry on
  while (Q.list.length) { const f = Q.list.shift(); try { await Promise.race([f(), new Promise(r => setTimeout(() => { console.warn('event timed out'); r(); }, 30000))]); } catch (e) { console.error(e); } }
  Q.busy = false;
}
function rnd(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
