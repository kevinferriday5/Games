
// =====================================================================================================  CREATION WIZARD
const Create = (() => {
  const STEPS = ['Class', 'Species', 'Background', 'Abilities', 'Skills', 'Spells', 'Look & name', 'Review'];
  let W = null;
  const NAMES = ['Ash', 'Bryn', 'Cora', 'Dain', 'Edda', 'Finn', 'Gwen', 'Hal', 'Isla', 'Jory', 'Kit', 'Lark', 'Mira', 'Nell', 'Oswin', 'Pip', 'Quill', 'Rook', 'Sable', 'Tamsin', 'Ulf', 'Vale', 'Wren', 'Yara', 'Zeb'];
  const SUR = ['Ashdown', 'Brightwater', 'Copperkettle', 'Dunmore', 'Emberly', 'Fernsby', 'Greymantle', 'Hollowell', 'Ironfoot', 'Kettleby', 'Larkspur', 'Mossbottom', 'Nettlefield', 'Oakhart', 'Puddlefoot', 'Quickwater', 'Ravensworth', 'Stonebrook', 'Thistledown', 'Underhill', 'Wildmoor'];
  function start() {
    W = { step: 0, spec: { name: '', species: null, cls: null, background: null, species_opt: {}, cls_opt: { kit: 'A' }, bg_opt: { kit: 'A' }, bg_bonus: {}, skills: [], skilled: [], abilities: { method: 'array', scores: {} }, look: { skin: 2, hair: 1, eyes: 0, cloth: 1, style: 0, beard: 0, mark: 0, seed: Math.random() * 99999 | 0 } }, rolled: null, preview: null, err: '' };
    show('create');
    render();
  }
  const D = () => S.srd;
  const sp = () => W.spec;
  function caster() { return (D().classes[sp().cls] || {}).caster; }
  function miList() { const bg = D().backgrounds[sp().background]; if (bg && bg.feat === 'magic-initiate') return bg.feat_list; if (sp().species === 'human' && sp().species_opt.feat === 'magic-initiate') return sp().bg_opt.mi_list || 'wizard'; return null; }
  function stepOk(i) {
    const s = sp();
    switch (i) {
      case 0: return !!s.cls;
      case 1: { if (!s.species) return false; const o = D().species[s.species].opts || {}; return Object.keys(o).every(k => s.species_opt[k] != null || k === 'spell_abil' || k === 'size'); }
      case 2: return !!s.background && (Object.values(s.bg_bonus).reduce((a, b) => a + b, 0) === 3) && (!miList() || ((s.bg_opt.cantrips || []).length === 2 && s.bg_opt.spell));
      case 3: return Object.keys(s.abilities.scores).length === 6 && !abilErr();
      case 4: { const cl = D().classes[s.cls]; if (!cl) return false; if (s.skills.length !== cl.skill_n) return false; if (s.cls === 'rogue' && (s.cls_opt.expertise || []).length !== 2) return false; if (s.cls === 'fighter' && !s.cls_opt.style) return false; if (s.cls === 'cleric' && !s.cls_opt.order) return false; if (cl.masteries && (s.cls_opt.masteries || []).length !== cl.masteries) return false; if (s.species_opt.feat === 'skilled' && s.skilled.length !== 3) return false; return true; }
      case 5: { const C = caster(); if (!C) return true; const nc = C.cantrips[1] + (s.cls_opt.order === 'thaumaturge' ? 1 : 0); if ((s.cls_opt.cantrips || []).length !== nc) return false; if (s.cls === 'wizard') return (s.cls_opt.spells || []).length === 6 && (s.cls_opt.prepared || []).length === 4; return (s.cls_opt.prepared || []).length === C.prepared[1]; }
      case 6: return s.name.trim().length >= 2;
      default: return true;
    }
  }
  function abilErr() {
    const a = sp().abilities, v = Object.values(a.scores);
    if (v.length < 6 || v.some(x => x == null)) return 'Set all six scores.';
    if (a.method === 'pointbuy') { const cost = v.reduce((t, x) => t + D().point_cost[x], 0); if (cost > 27) return `That's ${cost} points: 27 at most.`; }
    if (a.method === 'array') { const s = [...v].sort((x, y) => y - x).join(); if (s !== D().array.join()) return 'Use each array number once.'; }
    if (a.method === 'rolled') { if (!W.rolled) return 'Roll your scores first.'; const s = [...v].sort((x, y) => y - x).join(); if (s !== [...W.rolled].sort((x, y) => y - x).join()) return 'Use each rolled number once.'; }
    return '';
  }
  function render() {
    const s = sp();
    const steps = STEPS.map((n, i) => `<button class="${i === W.step ? 'on' : ''} ${stepOk(i) && i < W.step ? 'done' : ''}" data-st="${i}">${i + 1}. ${n}</button>`).join('');
    $('#create').innerHTML = `<div class="wrap"><div class="row" style="margin-bottom:8px"><button class="btn ghost" id="cback">← Heroes</button><h2 class="grow" style="color:#f6d48a">Make a hero</h2></div><div class="steps">${steps}</div><div class="parch card" id="cbody"></div></div>`;
    $('#cback').onclick = () => heroes();
    $$('[data-st]').forEach(b => b.onclick = () => { const i = +b.dataset.st; if (i <= W.step || [...Array(i).keys()].every(stepOk)) { W.step = i; render(); } });
    const body = $('#cbody');
    body.innerHTML = [stClass, stSpecies, stBackground, stAbilities, stSkills, stSpells, stLook, stReview][W.step]() +
      `<div class="wiz-nav"><button class="btn ghost" id="cprev" ${W.step ? '' : 'disabled'}>← Back</button><span class="err" id="cerr">${esc(W.err)}</span><button class="btn" id="cnext">${W.step === STEPS.length - 1 ? '✦ Create hero' : 'Next →'}</button></div>`;
    W.err = '';
    bind(body);
    $('#cprev').onclick = () => { W.step--; if (W.step === 5 && !caster() && !miList()) W.step--; render(); };
    $('#cnext').onclick = async () => {
      if (W.step === STEPS.length - 1) return create();
      if (!stepOk(W.step)) { $('#cerr').textContent = W.step === 3 ? abilErr() || 'Finish this step first.' : 'Finish this step first.'; return; }
      W.step++;
      if (W.step === 5 && !caster()) W.step++;
      if (W.step === 3 && !Object.keys(s.abilities.scores).length && s.cls) { s.abilities = { method: 'array', scores: { ...D().classes[s.cls].array } }; }
      sfx('page'); render();
    };
  }
  const optCard = (k, on, title, sub, sub2) => `<button class="opt ${on ? 'on' : ''}" data-k="${k}"><b>${title}</b><small>${sub || ''}</small>${sub2 ? `<small>${sub2}</small>` : ''}</button>`;
  function stClass() {
    const C = D().classes, s = sp();
    const icons = { barbarian: '🪓', cleric: '✨', fighter: '⚔️', ranger: '🏹', rogue: '🗡️', wizard: '🔮' };
    return `<h3>Choose a class</h3><p class="tiny">This version has six of the SRD's classes, from level 1 to 3.</p><div class="opts" data-group="cls">${Object.entries(C).map(([k, c]) => optCard(k, s.cls === k, icons[k] + ' ' + c.name, c.blurb, `d${c.hd} hit die · ${c.primary.map(a => D().abil_name[a]).join(' or ')}`)).join('')}</div>
     ${s.cls ? `<div class="sect">${esc(C[s.cls].name)} features</div><ul class="tiny">${Object.entries(C[s.cls].features).map(([l, fs]) => fs.map(f => `<li>Level ${l}: <b>${esc(f)}</b>: ${esc(D().feature_text[f] || '')}</li>`).join('')).join('')}</ul>` : ''}`;
  }
  function stSpecies() {
    const s = sp(), SP = D().species;
    let opts = '';
    if (s.species) {
      const o = SP[s.species].opts || {};
      const label = { dragon: 'Dragon ancestor', lineage: 'Lineage', keen: 'Keen Senses skill', giant: 'Giant ancestry', legacy: 'Fiendish legacy', skill: 'Skillful: one more skill', feat: 'Versatile: an Origin feat', size: 'Size', spell_abil: 'Spellcasting ability for species magic' };
      const text = (k, v) => k === 'dragon' ? `${v} (${D().dragons[v]})` : k === 'giant' ? D().giant[v].split(':')[0] : k === 'lineage' && s.species === 'elf' ? `${v} elf` : k === 'feat' ? D().feats[v].name : k === 'skill' || k === 'keen' ? D().skill_name[v] : k === 'spell_abil' ? D().abil_name[v] : v;
      opts = Object.entries(o).map(([k, vals]) => `<div class="sect">${label[k] || k}</div><div class="chips" data-sopt="${k}">${vals.map(v => `<button class="chip ${s.species_opt[k] === v ? 'on' : ''}" data-v="${v}">${esc(text(k, v))}</button>`).join('')}</div>${k === 'giant' && s.species_opt.giant ? `<p class="tiny">${esc(D().giant[s.species_opt.giant])}</p>` : ''}${k === 'feat' && s.species_opt.feat ? `<p class="tiny">${esc(D().feats[s.species_opt.feat].text)}</p>` : ''}`).join('');
    }
    return `<h3>Choose a species</h3><div class="opts" data-group="species">${Object.entries(SP).map(([k, v]) => optCard(k, s.species === k, v.name, v.blurb, `${v.size}, speed ${v.speed} ft${v.dark ? ', darkvision' : ''}`)).join('')}</div>
      ${s.species ? `<div class="sect">Traits</div><ul class="tiny">${SP[s.species].traits.map(t => `<li><b>${esc(t)}</b>: ${esc(D().trait_text[t] || '')}</li>`).join('')}</ul>` : ''}${opts}`;
  }
  function stBackground() {
    const s = sp(), B = D().backgrounds;
    let more = '';
    if (s.background) {
      const b = B[s.background];
      const tot = Object.values(s.bg_bonus).reduce((a, x) => a + x, 0);
      more += `<div class="sect">Ability score increase</div><p class="tiny">${esc(b.name)} raises ${b.abil.map(a => D().abil_name[a]).join(', ')}. Give +2 to one and +1 to another, or +1 to all three.</p>
      <div class="row">${b.abil.map(a => `<div class="abox" style="width:110px"><div class="k">${D().abil_name[a]}</div><div class="v">+${s.bg_bonus[a] || 0}</div><div class="pm"><button data-bb="${a}" data-d="-1">−</button><button data-bb="${a}" data-d="1">+</button></div></div>`).join('')}<span class="tiny ${tot === 3 ? 'ok' : ''}">${tot}/3 points</span></div>
      <div class="sect">Equipment</div><div class="chips" data-bgkit><button class="chip ${s.bg_opt.kit !== 'B' ? 'on' : ''}" data-v="A">The background's kit + ${b.gold} gp</button><button class="chip ${s.bg_opt.kit === 'B' ? 'on' : ''}" data-v="B">50 gp instead</button></div>`;
      const lst = miList();
      if (lst) {
        const can = (D().lists[lst] || {})[0] || [], l1 = (D().lists[lst] || {})[1] || [];
        if (s.species === 'human' && s.species_opt.feat === 'magic-initiate' && b.feat !== 'magic-initiate') more += `<div class="sect">Magic Initiate list</div><div class="chips" data-milist>${['cleric', 'druid', 'wizard'].map(v => `<button class="chip ${lst === v ? 'on' : ''}" data-v="${v}">${v}</button>`).join('')}</div>`;
        more += `<div class="sect">Magic Initiate (${lst}): two cantrips</div><div class="chips" data-mic>${can.map(v => `<button class="chip ${(s.bg_opt.cantrips || []).includes(v) ? 'on' : ''}" data-v="${v}">${esc(D().spells[v]?.name || v)}</button>`).join('')}</div>
        <div class="sect">…and one level 1 spell (free once a day)</div><div class="chips" data-mis>${l1.map(v => `<button class="chip ${s.bg_opt.spell === v ? 'on' : ''}" data-v="${v}">${esc(D().spells[v]?.name || v)}</button>`).join('')}</div>`;
      }
    }
    return `<h3>Choose a background</h3><div class="opts" data-group="background">${Object.entries(B).map(([k, b]) => optCard(k, s.background === k, b.name, b.blurb, `Skills: ${b.skills.map(x => D().skill_name[x]).join(', ')} · Feat: ${D().feats[b.feat].name}`)).join('')}</div>${more}`;
  }
  function stAbilities() {
    const s = sp(), a = s.abilities, AB = D().abil;
    const final = k => (a.scores[k] || 0) + (s.bg_bonus[k] || 0);
    const mod = v => Math.floor((v - 10) / 2);
    let editor = '';
    if (a.method === 'array' || a.method === 'rolled') {
      const pool = a.method === 'array' ? D().array : (W.rolled || []);
      editor = `<div class="abil-grid">${AB.map(k => `<div class="abox"><div class="k">${D().abil_name[k]}</div><select data-as="${k}"><option value="">–</option>${pool.map((v, i) => `<option value="${v}" ${a.scores[k] === v ? 'selected' : ''}>${v}</option>`).join('')}</select><div class="v">${a.scores[k] ? final(k) : '–'}</div><div class="m">${a.scores[k] ? sgn(mod(final(k))) : ''}</div></div>`).join('')}</div>`;
      if (a.method === 'rolled') editor = `<div class="row" style="margin-bottom:10px"><button class="btn" id="rollstats">🎲 Roll 4d6 ×6 (drop the lowest)</button>${W.rolled ? `<span class="hand" style="font-size:26px">${W.rolled.join(', ')}</span>` : ''}</div>` + (W.rolled ? editor : '');
    } else {
      const cost = AB.reduce((t, k) => t + D().point_cost[a.scores[k] || 8], 0);
      editor = `<p>Points spent: <b>${cost}</b> / 27</p><div class="abil-grid">${AB.map(k => `<div class="abox"><div class="k">${D().abil_name[k]}</div><div class="v">${final(k)}</div><div class="m">${sgn(mod(final(k)))}</div><div class="pm"><button data-pb="${k}" data-d="-1">−</button><span>${a.scores[k] || 8}</span><button data-pb="${k}" data-d="1">+</button></div></div>`).join('')}</div>`;
    }
    const cl = D().classes[s.cls];
    return `<h3>Ability scores</h3><div class="chips" data-meth>${[['array', 'Standard array'], ['pointbuy', 'Point buy'], ['rolled', 'Roll the dice']].map(([k, n]) => `<button class="chip ${a.method === k ? 'on' : ''}" data-v="${k}">${n}</button>`).join('')}</div>
     <p class="tiny">${cl ? `${esc(cl.name)}s rely on ${cl.primary.map(x => D().abil_name[x]).join(' or ')}. ` : ''}Your background bonuses are already added to the big numbers.</p>${editor}<p class="err">${esc(abilErr() && Object.keys(a.scores).length === 6 ? abilErr() : '')}</p>`;
  }
  function stSkills() {
    const s = sp(), cl = D().classes[s.cls], bg = D().backgrounds[s.background];
    const fixed = new Set([...bg.skills, ...(s.species === 'elf' && s.species_opt.keen ? [s.species_opt.keen] : []), ...(s.species === 'human' && s.species_opt.skill ? [s.species_opt.skill] : [])]);
    const sk = k => D().skill_name[k];
    let html = `<h3>Skills and training</h3><div class="sect">Choose ${cl.skill_n} ${esc(cl.name)} skills</div><div class="chips" data-skills>${cl.skill_list.map(k => `<button class="chip ${fixed.has(k) ? 'fixed' : ''} ${s.skills.includes(k) ? 'on' : ''}" data-v="${k}" ${fixed.has(k) ? 'disabled' : ''}>${esc(sk(k))}</button>`).join('')}</div><p class="tiny">Green ones you already have from your background or species.</p>`;
    if (s.species_opt.feat === 'skilled') { const have = new Set([...fixed, ...s.skills]); html += `<div class="sect">Skilled feat: three more skills</div><div class="chips" data-skilled>${Object.keys(D().skills).filter(k => !have.has(k) || s.skilled.includes(k)).map(k => `<button class="chip ${s.skilled.includes(k) ? 'on' : ''}" data-v="${k}">${esc(sk(k))}</button>`).join('')}</div>`; }
    if (s.cls === 'rogue') { const all = [...fixed, ...s.skills]; html += `<div class="sect">Expertise: double your bonus in two of your skills</div><div class="chips" data-exp>${all.map(k => `<button class="chip ${(s.cls_opt.expertise || []).includes(k) ? 'on' : ''}" data-v="${k}">${esc(sk(k))}</button>`).join('')}</div>`; }
    if (s.cls === 'fighter') html += `<div class="sect">Fighting Style</div><div class="opts" data-style>${Object.entries(D().feats).filter(([, f]) => f.kind === 'style').map(([k, f]) => optCard(k, s.cls_opt.style === k, f.name, f.text)).join('')}</div>`;
    if (s.cls === 'cleric') html += `<div class="sect">Divine Order</div><div class="opts" data-order>${optCard('protector', s.cls_opt.order === 'protector', 'Protector', 'Martial weapons and heavy armour.')}${optCard('thaumaturge', s.cls_opt.order === 'thaumaturge', 'Thaumaturge', 'An extra cantrip, and your Wisdom bonus on Arcana and Religion.')}</div>`;
    if (cl.masteries) {
      const ws = Object.entries(D().items).filter(([k, w]) => w.k === 'weapon' && !k.endsWith('-plus-1') && (w.cat === 'simple' || cl.weapons === 'martial' || (cl.weapons === 'rogue' && (w.props.includes('finesse') || w.props.includes('light')))));
      html += `<div class="sect">Weapon Mastery: choose ${cl.masteries} weapons</div><div class="chips" data-mast>${ws.map(([k, w]) => `<button class="chip ${(s.cls_opt.masteries || []).includes(k) ? 'on' : ''}" data-v="${k}" title="${esc(w.dmg + ' ' + w.dtype)}">${esc(w.n)} <small>(${esc(w.mastery)})</small></button>`).join('')}</div><p class="tiny">Your starting kit has: ${cl.kits.A.items.filter(([i]) => D().items[i]?.k === 'weapon').map(([i]) => D().items[i].n).join(', ')}.</p>`;
    }
    const kits = Object.entries(cl.kits);
    html += `<div class="sect">Starting kit</div><div class="opts" data-kit>${kits.map(([k, v]) => optCard(k, (s.cls_opt.kit || 'A') === k, v.label || 'Kit ' + k, v.items.map(([i, n]) => (n > 1 ? n + ' ' : '') + (D().items[i]?.n || i)).join(', ') + ', ' + v.gold + ' gp')).join('')}</div>`;
    return html;
  }
  function stSpells() {
    const s = sp(), C = caster();
    if (!C) return '<p>No spells for this class.</p>';
    const L = D().lists[C.list] || {};
    const nc = C.cantrips[1] + (s.cls_opt.order === 'thaumaturge' ? 1 : 0);
    const chip = (v, on) => `<button class="chip ${on ? 'on' : ''}" data-v="${v}" title="${esc((D().spells[v] || {}).text || '')}">${esc(D().spells[v]?.name || v)}${D().spells[v]?.fx ? ' ⚔' : ''}</button>`;
    let html = `<h3>Spells</h3><p class="tiny">⚔ = the game handles it in battle. Long-press or hover for details.</p>`;
    if (nc) html += `<div class="sect">Cantrips: choose ${nc}</div><div class="chips" data-can>${(L[0] || []).map(v => chip(v, (s.cls_opt.cantrips || []).includes(v))).join('')}</div>`;
    const l1 = (L[1] || []).filter(v => v !== 'hunters-mark');
    if (s.cls === 'wizard') {
      html += `<div class="sect">Spellbook: choose 6 level 1 spells</div><div class="chips" data-book>${l1.map(v => chip(v, (s.cls_opt.spells || []).includes(v))).join('')}</div>`;
      html += `<div class="sect">Prepare 4 of them</div><div class="chips" data-prep>${(s.cls_opt.spells || []).map(v => chip(v, (s.cls_opt.prepared || []).includes(v))).join('') || '<span class="tiny">Pick your spellbook first.</span>'}</div>`;
    } else html += `<div class="sect">Prepare ${C.prepared[1]} level 1 spells${s.cls === 'ranger' ? ' (Hunter\'s Mark is always ready)' : ''}</div><div class="chips" data-prep>${l1.map(v => chip(v, (s.cls_opt.prepared || []).includes(v))).join('')}</div>`;
    return html;
  }
  function stLook() {
    const s = sp(), L = s.look;
    const swatch = (k, cols) => `<div class="sw" data-look="${k}">${cols.map((c, i) => `<button class="${L[k] === i ? 'on' : ''}" data-v="${i}" style="background:${c}"></button>`).join('')}</div>`;
    const skinPal = s.species === 'tiefling' ? SKINS.tiefling : s.species === 'goliath' ? SKINS.goliath : s.species === 'orc' ? SKINS.orc : SKINS.human;
    return `<h3>Look & name</h3><div class="lookrow"><canvas id="lookcv" width="180" height="180" style="border-radius:50%;box-shadow:0 0 0 4px rgba(80,50,20,.4)"></canvas><div class="grow">
      <div class="sect">Name</div><div class="row"><input id="hname" maxlength="24" value="${esc(s.name)}" placeholder="Your hero's name" style="flex:1;padding:8px 10px;border-radius:10px;border:2px solid rgba(80,50,20,.4);background:#fbf1dc;font-family:var(--hand);font-size:26px"><button class="btn ghost small" id="rname">🎲 Random</button></div>
      ${s.species !== 'dragonborn' ? `<div class="sect">Skin</div>${swatch('skin', skinPal)}` : ''}
      <div class="sect">Hair</div>${swatch('hair', HAIRS)}<div class="sect">Eyes</div>${swatch('eyes', EYES)}<div class="sect">Clothes</div>${swatch('cloth', CLOTHS)}
      <div class="sect">Style</div><div class="chips" data-lk="style">${['Short', 'Long', 'Bun', 'Messy', 'Braids', 'Bald'].map((n, i) => `<button class="chip ${L.style === i ? 'on' : ''}" data-v="${i}">${n}</button>`).join('')}</div>
      <div class="sect">Beard</div><div class="chips" data-lk="beard">${['None', 'Moustache', 'Short', 'Long'].map((n, i) => `<button class="chip ${L.beard === i ? 'on' : ''}" data-v="${i}">${n}</button>`).join('')}</div>
      <div class="sect">Headgear</div><div class="chips" data-lk="mark">${['Class hat', 'Bare head'].map((n, i) => `<button class="chip ${(L.mark === 3 ? 1 : 0) === i ? 'on' : ''}" data-v="${i ? 3 : 0}">${n}</button>`).join('')}</div>
    </div></div>`;
  }
  function stReview() {
    if (!W.preview) { preview(); return '<p class="thinking">Writing up your character sheet</p>'; }
    if (!W.preview.ok) return `<h3>Almost there</h3><p class="err">${esc(W.preview.error)}</p>`;
    return sheetHTML(W.preview.char, {});
  }
  async function preview() {
    const r = await tryApi('char/preview', { spec: cleanSpec() });
    W.preview = r || { ok: false, error: 'Could not reach the server.' };
    if (W.step === STEPS.length - 1) { const b = $('#cbody'); render(); }
  }
  function cleanSpec() {
    const s = JSON.parse(JSON.stringify(sp()));
    s.bg_opt = s.bg_opt || {};
    if (!miList()) { delete s.bg_opt.cantrips; delete s.bg_opt.spell; }
    if (!caster()) { delete s.cls_opt.cantrips; delete s.cls_opt.spells; delete s.cls_opt.prepared; }
    return s;
  }
  async function create() {
    const r = await tryApi('char/create', { spec: cleanSpec() });
    if (!r) return;
    sfx('level'); confetti(); banner(r.char.name + '!');
    await refreshMe();
    heroes();
    setTimeout(() => openSheet(r.char, { standalone: true }), 900);
  }
  function toggle(arr, v, max) { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else { arr.push(v); if (max && arr.length > max) arr.shift(); } return arr; }
  function bind(body) {
    const s = sp();
    const re = () => { W.preview = null; render(); };
    $$('[data-group] .opt', body).forEach(b => b.onclick = () => { const g = b.closest('[data-group]').dataset.group; s[g] = b.dataset.k; if (g === 'species') s.species_opt = {}; if (g === 'background') { s.bg_bonus = {}; } if (g === 'cls') { s.cls_opt = { kit: 'A' }; s.skills = []; s.abilities = { method: 'array', scores: { ...D().classes[b.dataset.k].array } }; } sfx('page'); re(); });
    $$('[data-sopt] .chip', body).forEach(b => b.onclick = () => { s.species_opt[b.closest('[data-sopt]').dataset.sopt] = b.dataset.v; re(); });
    $$('[data-bb]', body).forEach(b => b.onclick = () => { const a = b.dataset.bb, dd = +b.dataset.d; const cur = s.bg_bonus[a] || 0, tot = Object.values(s.bg_bonus).reduce((t, x) => t + x, 0); const nv = cur + dd; if (nv < 0 || nv > 2 || (dd > 0 && tot >= 3)) return; if (nv === 2 && Object.values(s.bg_bonus).some(x => x === 2)) return; if (nv === 0) delete s.bg_bonus[a]; else s.bg_bonus[a] = nv; if (Object.values(s.bg_bonus).filter(x => x === 1).length === 3 || Object.values(s.bg_bonus).includes(2) || true) re(); });
    $$('[data-bgkit] .chip', body).forEach(b => b.onclick = () => { s.bg_opt.kit = b.dataset.v; re(); });
    $$('[data-milist] .chip', body).forEach(b => b.onclick = () => { s.bg_opt.mi_list = b.dataset.v; s.bg_opt.cantrips = []; s.bg_opt.spell = null; re(); });
    $$('[data-mic] .chip', body).forEach(b => b.onclick = () => { s.bg_opt.cantrips = toggle(s.bg_opt.cantrips || [], b.dataset.v, 2); re(); });
    $$('[data-mis] .chip', body).forEach(b => b.onclick = () => { s.bg_opt.spell = b.dataset.v; re(); });
    $$('[data-meth] .chip', body).forEach(b => b.onclick = () => { const m = b.dataset.v; s.abilities = { method: m, scores: m === 'array' ? { ...D().classes[s.cls].array } : m === 'pointbuy' ? Object.fromEntries(D().abil.map(a => [a, 8])) : {} }; re(); });
    $$('[data-as]', body).forEach(sel => sel.onchange = () => { const k = sel.dataset.as, v = sel.value ? +sel.value : null; const pool = s.abilities.method === 'array' ? D().array : W.rolled;
      // swap: if another ability already uses this value (and the pool has it once), give it the old value
      const used = Object.entries(s.abilities.scores).filter(([kk, vv]) => kk !== k && vv === v);
      const count = pool.filter(x => x === v).length;
      if (v != null && used.length >= count) s.abilities.scores[used[0][0]] = s.abilities.scores[k] ?? null;
      if (v == null) delete s.abilities.scores[k]; else s.abilities.scores[k] = v;
      Object.keys(s.abilities.scores).forEach(kk => { if (s.abilities.scores[kk] == null) delete s.abilities.scores[kk]; });
      re(); });
    $$('[data-pb]', body).forEach(b => b.onclick = () => { const k = b.dataset.pb, v = (s.abilities.scores[k] || 8) + +b.dataset.d; if (v < 8 || v > 15) return; const tot = D().abil.reduce((t, a) => t + D().point_cost[a === k ? v : (s.abilities.scores[a] || 8)], 0); if (tot > 27) return toast('Out of points', true); s.abilities.scores[k] = v; re(); });
    const rs = $('#rollstats', body);
    if (rs) rs.onclick = async () => {
      await Dice.prompt('Roll 4d6, drop the lowest', [6, 6, 6, 6], 'dmg');
      const r = await tryApi('roll-stats', {});
      if (!r) return;
      for (const set of r.sets) { await Dice.throw(set.dice.map(v => ({ sides: 6, value: v, color: 'dmg' })), 'Rolling…', `<b>${set.total}</b>`, { quick: true, hold: 300 }); }
      W.rolled = r.sets.map(x => x.total); s.abilities.scores = {};
      const order = [...D().classes[s.cls].primary, 'con', 'dex', 'wis', 'int', 'cha', 'str'].filter((v, i, a) => a.indexOf(v) === i);
      [...W.rolled].sort((a, b) => b - a).forEach((v, i) => { s.abilities.scores[order[i]] = v; });
      re();
    };
    $$('[data-skills] .chip', body).forEach(b => b.onclick = () => { s.skills = toggle(s.skills, b.dataset.v, D().classes[s.cls].skill_n); re(); });
    $$('[data-skilled] .chip', body).forEach(b => b.onclick = () => { s.skilled = toggle(s.skilled, b.dataset.v, 3); re(); });
    $$('[data-exp] .chip', body).forEach(b => b.onclick = () => { s.cls_opt.expertise = toggle(s.cls_opt.expertise || [], b.dataset.v, 2); re(); });
    $$('[data-style] .opt', body).forEach(b => b.onclick = () => { s.cls_opt.style = b.dataset.k; re(); });
    $$('[data-order] .opt', body).forEach(b => b.onclick = () => { s.cls_opt.order = b.dataset.k; s.cls_opt.cantrips = []; re(); });
    $$('[data-mast] .chip', body).forEach(b => b.onclick = () => { s.cls_opt.masteries = toggle(s.cls_opt.masteries || [], b.dataset.v, D().classes[s.cls].masteries); re(); });
    $$('[data-kit] .opt', body).forEach(b => b.onclick = () => { s.cls_opt.kit = b.dataset.k; re(); });
    const C = caster();
    $$('[data-can] .chip', body).forEach(b => b.onclick = () => { s.cls_opt.cantrips = toggle(s.cls_opt.cantrips || [], b.dataset.v, C.cantrips[1] + (s.cls_opt.order === 'thaumaturge' ? 1 : 0)); re(); });
    $$('[data-book] .chip', body).forEach(b => b.onclick = () => { s.cls_opt.spells = toggle(s.cls_opt.spells || [], b.dataset.v, 6); s.cls_opt.prepared = (s.cls_opt.prepared || []).filter(x => s.cls_opt.spells.includes(x)); re(); });
    $$('[data-prep] .chip', body).forEach(b => b.onclick = () => { s.cls_opt.prepared = toggle(s.cls_opt.prepared || [], b.dataset.v, s.cls === 'wizard' ? 4 : C.prepared[1]); re(); });
    $$('[data-look] button', body).forEach(b => b.onclick = () => { s.look[b.closest('[data-look]').dataset.look] = +b.dataset.v; re(); });
    $$('[data-lk] .chip', body).forEach(b => b.onclick = () => { s.look[b.closest('[data-lk]').dataset.lk] = +b.dataset.v; re(); });
    const nm = $('#hname', body);
    if (nm) { nm.oninput = () => { s.name = nm.value; W.preview = null; }; $('#rname', body).onclick = () => { s.name = NAMES[Math.random() * NAMES.length | 0] + ' ' + SUR[Math.random() * SUR.length | 0]; re(); }; }
    const lc = $('#lookcv', body);
    if (lc) heroFace(lc, { look: s.look, species: s.species, cls: s.cls, species_opt: s.species_opt, hp: 1 });
    if (W.step === STEPS.length - 1 && W.preview && W.preview.ok) { drawFaces(body, [W.preview.char]); }
  }
  return { start };
})();
