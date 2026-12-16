/* Homepage game search (#gameSearch). Finds games by Kevarcade title, blurb or section, and by the classic
 * each one is in the style of. The classics' names are never on the site: shared/search-index.js holds only
 * scrambled codes (window.KG_LIKE, made by _server/build_search.py), and a hit through one just says
 * "in the style of the classic you typed". Needs SECTIONS from the homepage script.
 */
(function () {
  const inp = document.getElementById('gameSearch'), res = document.getElementById('searchRes');
  if (!inp || !res) return;
  const norm = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  function code(s) {            // 32-bit FNV-1a, base 36 (same as _server/build_search.py)
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  }
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let list = null;
  function games() {
    if (list) return list;
    const like = window.KG_LIKE || {};
    try {
      list = SECTIONS.flatMap(sec => sec.games.map(g => ({
        g, sec: sec.name, t: norm(g.title), tw: g.title.toLowerCase().split(/[^a-z0-9]+/).map(norm).filter(Boolean),
        b: (g.blurb || '').toLowerCase(), like: new Set((like[g.id] || '').split(' ').filter(Boolean)),
      })));
    } catch (e) { list = []; }
    return list;
  }

  // Edit distance (letters swapped count as one), stopping early once it passes max.
  function near(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    const m = a.length, n = b.length; let pp = null, p = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const c = [i]; let low = i;
      for (let j = 1; j <= n; j++) {
        let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
        c.push(v); if (v < low) low = v;
      }
      if (low > max) return false; pp = p; p = c;
    }
    return p[n] <= max;
  }
  const typos = len => len >= 9 ? 2 : len >= 4 ? 1 : 0;

  function find(q) {
    const qn = norm(q); if (!qn) return [];
    const words = q.toLowerCase().split(/[^a-z0-9&]+/).map(norm).filter(w => w.length >= 2);
    const tries = new Set([qn]); words.forEach((w, i) => { if (w.length >= 3) tries.add(w); if (words[i + 1]) tries.add(w + words[i + 1]); });
    const codes = [...tries].map(code);
    const out = [];
    games().forEach(x => {
      let s = 0, via = '';
      if (x.t.startsWith(qn)) s = 100;
      else if (x.t.includes(qn)) s = 85;
      else if (words.some(w => w.length >= 2 && x.tw.some(tw => tw.startsWith(w)))) s = 60;
      // small typos in the title ("skygard", "shaterbelt"): whole title, its start, or one of its words
      if (!s && typos(qn.length)) {
        const k = typos(qn.length);
        if (near(qn, x.t, k) || (x.t.length > qn.length && near(qn, x.t.slice(0, qn.length), k)) || x.tw.some(tw => tw.length >= 4 && near(qn, tw, k))) s = 55;
      }
      if (s < 70 && x.like.has(code(qn))) { s = Math.max(s, 75); via = 'like'; }
      else if (s < 50 && codes.some(c => x.like.has(c))) { s = 50; via = 'like'; }
      if (s < 40 && qn.length >= 3) {
        if (norm(x.sec).includes(qn)) { s = 40; via = 'sec'; }
        else if (words.filter(w => w.length >= 3).every(w => x.b.includes(w)) && words.some(w => w.length >= 3)) { s = 30; via = 'blurb'; }
      }
      if (s) out.push({ x, s, via });
    });
    return out.sort((a, b) => b.s - a.s || a.x.g.title.localeCompare(b.x.g.title)).slice(0, 8);
  }

  let rows = [], sel = -1;
  function render() {
    const q = inp.value.trim();
    if (!q) { res.hidden = true; res.innerHTML = ''; rows = []; return; }
    rows = find(q); sel = rows.length ? 0 : -1;
    if (!rows.length) {
      res.innerHTML = `<div class="sr-none">No game matches “${esc(q)}” yet.${window.KGFeedback ? ` <button type="button" class="sr-req">💡 Ask Kev for “${esc(q.length > 30 ? q.slice(0, 28) + '…' : q)}”</button>` : ''}</div>`;
      const b = res.querySelector('.sr-req'); if (b) b.onclick = () => { res.hidden = true; KGFeedback.openRequests({ text: q }); };
    } else {
      res.innerHTML = rows.map((r, i) => {
        const g = r.x.g, why = r.via === 'like' ? '<span class="sr-like">🕹️ In the style of the classic you typed</span>'
          : esc((g.blurb || '').length > 80 ? g.blurb.slice(0, 78).replace(/\s+\S*$/, '') + '…' : (g.blurb || ''));
        return `<a class="sr${i === sel ? ' on' : ''}" href="/${g.id}/" role="option" data-i="${i}"><img src="/thumbs/${g.id}.jpg" alt="" loading="lazy">
          <span class="sr-t"><b>${g.emoji} ${esc(g.title)}</b><small>${esc(r.x.sec)}</small><span class="sr-why">${why}</span></span></a>`;
      }).join('');
    }
    res.hidden = false;
  }
  function mark() { res.querySelectorAll('.sr').forEach((a, i) => a.classList.toggle('on', i === sel)); const on = res.querySelector('.sr.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }
  inp.addEventListener('input', render);
  inp.addEventListener('focus', () => { if (inp.value.trim()) render(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); sel = (sel + 1) % rows.length; mark(); }
    else if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); sel = (sel - 1 + rows.length) % rows.length; mark(); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); if (window.KGSfx) KGSfx.play('select'); location.href = '/' + rows[sel].x.g.id + '/'; }
    else if (e.key === 'Escape') { inp.value = ''; render(); inp.blur(); }
  });
  res.addEventListener('mousemove', e => { const a = e.target.closest('.sr'); if (a && +a.dataset.i !== sel) { sel = +a.dataset.i; mark(); } });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.srch')) res.hidden = true; });
  // "/" jumps to the search box (unless you're already typing somewhere)
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target; if (t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
    e.preventDefault(); inp.focus(); inp.select();
  });
  window.KGSearch = { find };   // for testing
})();
