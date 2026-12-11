// Runs the trading games' OWN daily generator code (pulled out of their pages) and prints what it makes, so
// test_parity.py can check the server's Python copies (seeds.py) give exactly the same events.
//     node parity.js <dopewars|bullsbears|tattoriches|key> <YYYY-MM-DD>
'use strict';
const vm = require('vm');
const { grab, page } = require('../tools/extract.js');

function fnSrc(src, name) {           // a `function name(...) {...}` declaration
  const m = new RegExp('\\nfunction ' + name + '\\s*\\(').exec(src);
  if (!m) throw new Error('no function ' + name);
  let i = src.indexOf('{', m.index), depth = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) return src.slice(m.index + 1, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}
const lineOf = (src, re) => { const m = re.exec(src); if (!m) throw new Error('no line ' + re); return src.slice(m.index, src.indexOf('\n', m.index)); };
const literal = (src, name) => 'const ' + name + ' = ' + grab(src, name) + ';';

const [, , game, date] = process.argv;
const ctx = vm.createContext({ console, Math, JSON, Object, Array, String, Number, fetch: () => Promise.reject(new Error('offline')) });
const run = code => vm.runInContext(code, ctx);

if (game === 'dopewars') {
  const s = page('dopewars');
  run([fnSrc(s, 'hashStr'), fnSrc(s, 'mulb'), literal(s, 'GOODS'), lineOf(s, /const GI = \{\}/), literal(s, 'DIST'), literal(s, 'SPIKE'), literal(s, 'CRASH'),
    'let G = null; const D = () => DIST[G.loc]; const pick = a => a[0];', fnSrc(s, 'genPrices')].join('\n'));
  const out = run(`(() => { const out = [];
    for (let day = 2; day <= 30; day++) for (let loc = 0; loc < 6; loc++) {
      G = { seed: 'daily-${date}', day, loc, tips: [], hist: {}, seen: {} }; GOODS.forEach(g => G.hist[g.id] = []);
      genPrices(false);
      if (G.evtId) out.push({ id: G.evtId, g: G.evt.g, up: G.evt.up, key: hashStr(G.seed + '|' + G.evtId).toString(36) });
    } return out; })()`);
  console.log(JSON.stringify(out));
} else if (game === 'bullsbears') {
  const s = page('bullsbears');
  run([fnSrc(s, 'hashStr'), fnSrc(s, 'mulb'), literal(s, 'ERAS'), lineOf(s, /const T = /), lineOf(s, /const DAYS = /), lineOf(s, /const dailyEra = /), fnSrc(s, 'dailyScript')].join('\n'));
  const out = run(`(() => { const era = dailyEra('${date}'), seed = 'bbbi-${date}', sc = dailyScript(seed, ERAS[era]);
    return { era, events: Object.values(sc).map(e => Object.assign({ key: hashStr(seed + '|' + e.id).toString(36) }, e)) }; })()`);
  console.log(JSON.stringify(out));
} else if (game === 'tattoriches') {
  const s = page('tattoriches');
  run([lineOf(s, /let RF=Math\.random/), fnSrc(s, 'hashStr'), fnSrc(s, 'mulb'), fnSrc(s, 'seedR'),
    lineOf(s, /const rnd=/), lineOf(s, /const ri=/), lineOf(s, /const pick=/), lineOf(s, /const chance=/), lineOf(s, /const shuffle=/), fnSrc(s, 'wpick'),
    literal(s, 'CATS'), literal(s, 'FAD_HOT'), literal(s, 'FAD_COLD'), literal(s, 'CLEAR_NAMES'), lineOf(s, /const wd=/),
    'let G = null, SCR = "title", V = null, DAILY = null; const PAPER = { blurb: "" }; const store = { get() { return null; }, set() {}, del() {} };',
    'function save() {} function render() {} function setTicker() {} function runSeq() {} function paper() {} function checkRaid() { return null; } function rollEvent() { return null; }',
    'function genLead() { return false; } const leadToday = () => null; function loadDaily() {}',
    fnSrc(s, 'log'), fnSrc(s, 'fadWords'), fnSrc(s, 'addFad'), fnSrc(s, 'schedNext'), fnSrc(s, 'newGame'), fnSrc(s, 'morning')].join('\n'));
  const out = run(`(() => { const out = []; const real = addFad;
    addFad = function (hot, cat, len, m) { const c = real(hot, cat, len, m); out.push({ kind: 'start', day: G.day, cat: c, hot: !!hot }); return c; };
    newGame('Test', '${date}');
    for (let d = 2; d <= 30; d++) { G.day = d; G.fads.filter(f => f.until < d).forEach(f => out.push({ kind: 'over', day: d, cat: f.cat })); morning(); }
    return out; })()`);
  console.log(JSON.stringify(out));
} else {
  throw new Error('which game?');
}
