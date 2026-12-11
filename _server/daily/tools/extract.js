#!/usr/bin/env node
// Pulls the data tables the daily content needs out of the trading games' pages, so the server's Python copy of each
// game's seeded daily generator works from exactly the same data. Run from the repo root after changing those tables:
//     node _server/daily/tools/extract.js
// It rewrites _server/daily/data/<game>.json. The tests (tests/test_parity.py) check they still match.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const OUT = path.resolve(__dirname, '..', 'data');

// The text of `const NAME = <literal>` from a page: finds the literal by matching brackets, skipping strings.
function grab(src, name) {
  const m = new RegExp('(?:^|\\n)\\s*(?:const|let|var)\\s+' + name + '\\s*=\\s*').exec(src);
  if (!m) throw new Error('not found: ' + name);
  let i = m.index + m[0].length;
  const open = src[i], close = { '{': '}', '[': ']' }[open];
  if (!close) throw new Error(name + ' is not an object or array literal');
  let depth = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '/' && src[j + 1] === '/') { j = src.indexOf('\n', j); continue; }
    if (c === open || c === '{' || c === '[') depth++;
    else if (c === close || c === '}' || c === ']') { depth--; if (depth === 0) return src.slice(i, j + 1); }
  }
  throw new Error('unbalanced: ' + name);
}
function value(src, name, extra) {
  return vm.runInNewContext('(' + grab(src, name) + ')', Object.assign({}, extra || {}));
}
function page(game) { return fs.readFileSync(path.join(ROOT, game, 'index.html'), 'utf8'); }

function dopewars() {
  const s = page('dopewars');
  const GOODS = value(s, 'GOODS'), DIST = value(s, 'DIST');
  return {
    goods: GOODS.map(g => ({ id: g.id, name: g.name, lo: g.lo, hi: g.hi })),
    dist: DIST.map(d => ({ id: d.id, name: d.name, bias: d.bias || {} })),
    hot: ['coke', 'heroin', 'opium', 'pcp', 'mda'],
  };
}

function bullsbears() {
  const s = page('bullsbears');
  const ERAS = value(s, 'ERAS');
  const eras = {};
  for (const [id, E] of Object.entries(ERAS)) {
    eras[id] = {
      id, title: E.title, years: E.years, idxName: E.idxName, blurb: E.blurb,
      warnDays: E.warnDays, nWarn: E.warnings.length,
      companies: E.companies.map(c => ({ sym: c.sym, name: c.name, ceo: c.ceo, desc: c.desc, scam: !!c.scam })),
      tipSources: E.tipSources.map(t => t.n),
      contact: E.contact.name,
      examples: { good: E.companies[0].good[0], bad: E.companies[0].bad[0], macroGood: E.macroGood[0], macroBad: E.macroBad[0],
        fluff: E.fluff[0], warn: E.warnings[0], rumour: E.rumours[0], quip: E.quips[0] },
    };
  }
  return { order: Object.keys(ERAS), eras, days: 60, ticks: 26 };
}

function tattoriches() {
  const s = page('tattoriches');
  const CATS = value(s, 'CATS'), FAD_HOT = value(s, 'FAD_HOT'), FAD_COLD = value(s, 'FAD_COLD');
  const SELLERS = value(s, 'SELLERS'), CUSTOMERS = value(s, 'CUSTOMERS'), VOLUNTEERS = value(s, 'VOLUNTEERS');
  return {
    cats: Object.keys(CATS).map(k => ({ id: k, name: CATS[k].n })),
    fadHot: FAD_HOT, fadCold: FAD_COLD,
    sellers: SELLERS.map((c, i) => ({ id: 's' + i, n: c.n, e: c.e, pat: c.pat, flex: c.flex, hi: c.hi, bye: c.bye })),
    customers: CUSTOMERS.map((c, i) => ({ id: 'c' + i, n: c.n, e: c.e, bud: c.bud, gen: c.gen, likes: c.likes, hi: c.hi })),
    volunteers: VOLUNTEERS.map((c, i) => ({ id: 'v' + i, n: c.n, e: c.e, hi: c.hi })),
    days: 30,
  };
}

const ALL = { dopewars, bullsbears, tattoriches };
module.exports = { grab, value, page, ALL };

if (require.main === module) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [g, fn] of Object.entries(ALL)) {
    const data = fn();
    fs.writeFileSync(path.join(OUT, g + '.json'), JSON.stringify(data, null, 1) + '\n');
    console.log('wrote data/' + g + '.json');
  }
}
