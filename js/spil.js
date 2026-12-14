// De seks geografispil (spil.html). Hvilket spil der vises, står i adressen: spil.html#omrids, #globus osv.
(function(){
let state;
const G = () => GAMES[state.game];
const isWon = () => wonFor(state.game, state);
const isOver = () => isWon() || state.gaveUp || state.guesses.length >= maxFor(state.game, state);

let mixToken = 0;
async function drawMix(){
  const tok = ++mixToken, cv = $('mix-canvas'), ctx = cv.getContext('2d');
  const answer = state.answer, guesses = state.guesses.slice(), over = isOver();
  try {
    const t = await pixels(answer), mask = new Uint8Array(MW*MH);
    for (const g of guesses){
      if (g === answer){ mask.fill(1); matchPct.set(g+'|'+answer, 1); continue; }
      if (!FLAGS[g]){ matchPct.set(g+'|'+answer, 0); continue; }
      matchPct.set(g+'|'+answer, matchMask(t, await pixels(g), mask));
    }
    if (tok !== mixToken) return;
    if (over){ ctx.clearRect(0, 0, MW, MH); ctx.drawImage(await loadImg(answer), 0, 0, MW, MH); $('mix-rev').textContent = ''; }
    else { paintMask(ctx, t, mask); const rev = mask.reduce((s,v) => s+v, 0) / mask.length;
      $('mix-rev').textContent = guesses.length ? `${Math.round(rev*100)}% afsløret` : 'Intet afsløret endnu'; }
    updateMixRows();
  } catch(e){ if (tok === mixToken) $('mix-rev').textContent = 'Flaget kunne ikke tegnes'; }
}
function updateMixRows(){
  document.querySelectorAll('#log .row[data-code]').forEach(li => {
    const p = matchPct.get(li.dataset.code + '|' + state.answer); if (p == null) return;
    const pc = Math.round(p*100); li.querySelector('.pct').textContent = pc + '%'; li.querySelector('.bar').style.width = pc + '%';
  });
}

// ---------- Omrids: silhouette ----------
function drawShape(animate){
  const svg = d3.select('#shape-svg'), box = $('chart').getBoundingClientRect();
  const w = Math.max(240, box.width), h = Math.max(190, box.height);
  svg.attr('viewBox', `0 0 ${w} ${h}`).on('.drag', null).selectAll('*').remove();
  const c = byCode.get(state.answer);
  const proj = d3.geoAzimuthalEqualArea().rotate([-c.ctr[0], -c.ctr[1]]).fitExtent([[34,30],[w-34,h-40]], c.shape);
  svg.append('path').attr('class', 'shape' + (animate ? ' ink' : '')).attr('d', d3.geoPath(proj)(c.shape))
    .attr('pathLength', 1).attr('stroke-dasharray', animate ? 1 : null);
  const a = proj.invert([w/2,h/2]), b = proj.invert([w/2+100,h/2]);
  const kmPer100 = d3.geoDistance(a,b)*R, target = kmPer100 * (w*0.22)/100;
  const mag = Math.pow(10, Math.floor(Math.log10(target)));
  const nice = [1,2,5,10].map(m => m*mag).filter(v => v <= target).pop() || mag;
  // I pixels: en procent ville gælde den lille boks om målestokken, ikke kortet.
  const fit = Math.min(box.width / w, box.height / h);
  $('scale-bar').style.width = (nice / kmPer100 * 100 * fit).toFixed(1) + 'px';
  $('scale-label').textContent = nice.toLocaleString('da-DK') + ' km';
}

// ---------- Globus: draggable globe ----------
let globeRot = [-10, -25], globeAnim = null, globeRedraw = null;
function drawGlobe(){
  const svg = d3.select('#shape-svg'), box = $('chart').getBoundingClientRect();
  const w = Math.max(240, box.width), h = Math.max(220, box.height);
  svg.attr('viewBox', `0 0 ${w} ${h}`).selectAll('*').remove();
  const proj = d3.geoOrthographic().scale(Math.min(w, h)/2 - 14).translate([w/2, h/2]).clipAngle(90).rotate(globeRot);
  const path = d3.geoPath(proj);
  const guessed = new Map(state.guesses.map(c => [c, borderKm(c, state.answer)]));
  const over = isOver();
  svg.append('path').datum({type:'Sphere'}).attr('class','gl-sphere');
  svg.append('path').datum(d3.geoGraticule10()).attr('class','gl-grat');
  const cs = svg.append('g').selectAll('path').data(countries).join('path')
    .attr('class', d => 'gl-c' + ((d.code === state.answer && (isWon() || over)) ? ' hit' : ''))
    .style('fill', d => d.code === state.answer && over ? null : guessed.has(d.code) ? heat(guessed.get(d.code)) : null);
  cs.append('title').text(d => guessed.has(d.code) || (over && d.code === state.answer) ? d.name : '');
  const small = countries.filter(d => (guessed.has(d.code) || (over && d.code === state.answer)) && d.km2 < 6000);
  const dots = svg.append('g').selectAll('circle').data(small).join('circle').attr('class','gl-dot').attr('r', 4.5)
    .style('fill', d => d.code === state.answer ? 'var(--good)' : heat(guessed.get(d.code)));
  globeRedraw = () => {
    proj.rotate(globeRot);
    svg.selectAll('.gl-sphere,.gl-grat').attr('d', path);
    cs.attr('d', d => path(d.feature));
    const center = proj.invert([w/2, h/2]);
    dots.attr('display', d => d3.geoDistance(d.ctr, center) < Math.PI/2 - 0.05 ? null : 'none')
      .attr('transform', d => `translate(${proj(d.ctr)})`);
  };
  globeRedraw();
  const k = 75 / proj.scale();
  let raf = 0;
  svg.call(d3.drag().on('start', () => { if (globeAnim) globeAnim.stop(); })
    .on('drag', e => { globeRot = [globeRot[0] + e.dx*k*2, Math.max(-85, Math.min(85, globeRot[1] - e.dy*k*2)), 0];
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; globeRedraw(); }); }));
  $('legend-bar').style.background = `linear-gradient(90deg, ${heat(HEAT_FAR)}, ${heat(HEAT_FAR*0.5)}, ${heat(HEAT_FAR*0.15)}, ${heat(0)})`;
}
function spinTo(lonlat){
  if (globeAnim) globeAnim.stop();
  const from = globeRot.slice(), to = [-lonlat[0], Math.max(-60, Math.min(60, -lonlat[1])), 0];
  while (to[0] - from[0] > 180) to[0] -= 360; while (to[0] - from[0] < -180) to[0] += 360;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches){ globeRot = to; globeRedraw && globeRedraw(); return; }
  const it = d3.interpolate(from, to);
  globeAnim = d3.timer(el => { const t = Math.min(1, el/750); globeRot = it(d3.easeCubicInOut(t)); globeRedraw && globeRedraw(); if (t >= 1) globeAnim.stop(); });
}

// ---------- Flag: tiles ----------
function drawFlag(){
  $('flag-img').src = flagUrl(state.answer);
  const order = shuffled(6, hashStr(state.answer + (state.day ?? 'free')));
  const wrong = state.guesses.filter(c => c !== state.answer).length;
  const openAll = isOver();
  const tiles = $('tiles'); tiles.innerHTML = '';
  for (let i = 0; i < 6; i++){
    const t = document.createElement('i'), rank = order.indexOf(i);
    if (openAll || rank < wrong + 1) t.className = 'open';
    t.textContent = rank + 1; tiles.append(t);
  }
}

function drawRoute(){
  const box = $('chart').getBoundingClientRect(), w = Math.max(240, box.width), h = Math.max(190, box.height);
  const svg = $('shape-svg'); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  routeMap(svg, w, h, state.start, state.answer, state.guesses, {strict: G().strict, rule: state.rule, reveal: isOver() && !isWon()});
}

// ---------- shared renderers ----------
function drawStage(animate){
  const g = state.game;
  $('chart').hidden = g === 'flag' || g === 'mix'; $('flagbox').hidden = g !== 'flag'; $('mixbox').hidden = g !== 'mix';
  $('chart').classList.toggle('globe', g === 'globe');
  $('chart').classList.toggle('route', !!GAMES[g].route);
  if (GAMES[g].route){ $('scale').hidden = true; $('legend').hidden = true; $('drag-tip').hidden = true; drawRoute(); return; }
  $('scale').hidden = g !== 'shape'; $('legend').hidden = g !== 'globe'; $('drag-tip').hidden = g !== 'globe';
  if (g === 'shape') drawShape(animate);
  else if (g === 'globe') drawGlobe();
  else if (g === 'mix') drawMix();
  else drawFlag();
}
function renderHints(){
  const el = $('hints'); el.innerHTML = '';
  el.hidden = state.game === 'globe' || !!G().route; if (el.hidden) return;
  const c = byCode.get(state.answer), n = state.guesses.length, over = isOver();
  const list = [
    {at:2, label:'Halvkugle', val:`${c.ctr[1] >= 0 ? 'Nord' : 'Syd'}${c.ctr[0] >= 0 ? 'øst' : 'vest'}`},
    {at:3, label:'Areal', val:`ca. ${roundSig(c.km2).toLocaleString('da-DK')} km²`},
    {at:5, label:'Forbogstav', val:`${c.name[0]} · ${c.name.replace(/[^\p{L}]/gu,'').length} bogstaver`},
  ];
  for (const h of list){
    const open = over || n >= h.at, d = document.createElement('div');
    d.className = 'hint' + (open ? '' : ' locked');
    const b = document.createElement('b'); b.textContent = h.label;
    const s = document.createElement('span'); s.textContent = open ? h.val : `efter ${h.at}. gæt`;
    d.append(b, s); el.append(d);
  }
}
function arrowSvg(deg){
  return `<svg viewBox="-12 -12 24 24" aria-hidden="true"><g transform="rotate(${deg.toFixed(1)})"><path d="M0 -9 L6 1 L1.8 1 L1.8 9 L-1.8 9 L-1.8 1 L-6 1 Z" fill="currentColor"/></g></svg>`;
}
const CHECK = `<svg viewBox="0 0 24 24" aria-label="Rigtigt"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function nameCell(code, withFlag){
  const c = byCode.get(code), nm = document.createElement('span'); nm.className = 'nm';
  if (withFlag && FLAGS[code]){ const im = document.createElement('img'); im.src = flagUrl(code); im.alt = ''; nm.append(im); }
  const s = document.createElement('span'); s.textContent = c.name; nm.append(s); return nm;
}
function renderLog(newCode){
  const ol = $('log'); ol.innerHTML = '';
  $('keyline').hidden = !G().route;
  if (G().route){
    $('loghead').hidden = true;
    const kl = $('keyline'); kl.innerHTML = '';
    (G().strict ? ['on','far'] : ['on','near','far']).forEach(k => { const s = document.createElement('span'), i = document.createElement('i');
      i.style.background = FBCOL[k]; s.append(i, G().strict && k === 'far' ? 'Ikke på en korteste rute' : FBTXT[k]); kl.append(s); });
    const info = routeInfo(state.start, state.answer, state.rule);
    state.guesses.forEach((c, idx) => {
      const f = routeFeedback(c, info, G().strict), li = document.createElement('li');
      li.className = 'row rt' + (c === newCode ? ' new' : '');
      const sw = document.createElement('i'); sw.className = 'sw'; sw.style.background = FBCOL[f];
      const st = document.createElement('span'); st.className = 'st'; st.textContent = G().strict && f === 'far' ? 'Ikke på ruten' : FBTXT[f];
      li.append(sw, nameCell(c, false), st); ol.append(li);
    });
  } else if (state.game === 'globe'){
    $('loghead').hidden = !state.guesses.length;
    $('logcount').textContent = `${state.guesses.length} gæt`;
    const rows = state.guesses.map((c, i) => ({c, i, km: borderKm(c, state.answer)})).sort((a,b) => (a.c === state.answer ? -1 : b.c === state.answer ? 1 : a.km - b.km));
    for (const r of rows){
      const hit = r.c === state.answer, li = document.createElement('li');
      li.className = 'row heat' + (hit ? ' hit' : '') + (r.c === newCode ? ' new' : '');
      const sw = document.createElement('i'); sw.className = 'sw'; sw.style.background = hit ? 'var(--good)' : heat(r.km);
      const km = document.createElement('span'); km.className = 'km'; km.textContent = hit ? 'Fundet' : r.km === 0 ? 'Nabo' : fmtKm(r.km);
      const no = document.createElement('span'); no.className = 'no'; no.textContent = '#' + (r.i+1);
      li.append(sw, nameCell(r.c, false), km, no); ol.append(li);
    }
  } else {
    $('loghead').hidden = true;
    for (let i = 0; i < G().max; i++){
      const li = document.createElement('li'), code = state.guesses[i];
      if (!code){ li.className = 'row empty'; li.dataset.n = `${i+1}.`; ol.append(li); continue; }
      const r = centroidResult(code, state.answer);
      li.className = 'row' + (r.hit ? ' hit' : '') + (code === newCode ? ' new' : '');
      const km = document.createElement('span'); km.className = 'km'; km.textContent = fmtKm(r.km);
      const dir = document.createElement('span'); dir.className = 'dir';
      if (r.hit) dir.innerHTML = CHECK;
      else { dir.innerHTML = arrowSvg(r.deg); dir.title = 'Retning: ' + COMPASS[Math.round(r.deg/45)%8]; dir.setAttribute('aria-label', dir.title); }
      let shown = r.pct;
      if (state.game === 'mix'){ li.dataset.code = code; const m = matchPct.get(code + '|' + state.answer); shown = m == null ? null : Math.round(m*100); }
      const pct = document.createElement('span'); pct.className = 'pct'; pct.textContent = shown == null ? '…' : shown + '%';
      if (state.game === 'mix') pct.title = 'Andel af flaget med samme farve';
      const bar = document.createElement('i'); bar.className = 'bar'; bar.style.width = (shown || 0) + '%';
      li.append(nameCell(code, state.game === 'flag' || state.game === 'mix'), km, dir, pct, bar); ol.append(li);
    }
  }
  const n = state.guesses.length, max = maxFor(state.game, state);
  $('tries').textContent = isWon() ? `Løst på ${n}` : isOver() ? 'Ikke løst' : max === Infinity ? `Gæt ${n+1}` : `Gæt ${n+1} / ${max}`;
  $('puzzle-no').textContent = `${G().name} · ` + (state.mode === 'daily' ? `Nr. ${state.day+1}` : 'Fri leg');
  $('foot').textContent = G().foot;
}

// ---------- result ----------
let tick;
function renderResult(){
  const box = $('result'); clearInterval(tick);
  const over = isOver();
  $('form').hidden = over; $('below').hidden = over;
  $('giveup').hidden = state.game !== 'globe' || !state.guesses.length;
  if (!over){ box.hidden = true; return; }
  $('sugg').hidden = true; box.hidden = false;
  const won = isWon(), a = byCode.get(state.answer), n = state.guesses.length;
  box.className = 'result' + (won ? ' won' : ''); box.innerHTML = '';
  const h = document.createElement('h2'), em = document.createElement('em'), p = document.createElement('p');
  if (G().route){
    const info = routeInfo(state.start, state.answer, state.rule), s = byCode.get(state.start).name;
    em.textContent = a.name;
    h.append(won ? 'Fremme i ' : 'Du nåede ikke til ', em, won ? '' : '.');
    p.textContent = won ? (n === info.K ? `En perfekt rute fra ${s}: ${n} lande, ligesom den korteste.` : `Du kom fra ${s} med ${n} gæt. Den korteste rute går gennem ${info.K} lande.`)
      : `Den stiplede rute på kortet er en af de korteste.`;
    const r = document.createElement('p'); r.textContent = (state.rule ? `Korteste rute (${ruleLower(state.rule)}): ` : 'Korteste rute: ') + [state.start, ...info.path, state.answer].map(c => byCode.get(c).name).join(' → ');
    box.append(h, p, r);
  } else {
    em.textContent = a.name;
    h.append(won ? 'Rigtigt, det var ' : 'Det var ', em, won ? '' : '.');
    p.textContent = won ? (n === 1 ? 'I første forsøg. Imponerende.' : `Du fandt det på ${n} forsøg.`)
      : state.game === 'globe' ? 'Du gav op. Landet er markeret med grønt på globussen.' : 'Bedre held næste gang. Kortet viser dine gæt.';
    box.append(h, p);
    if (state.game !== 'globe') box.append(worldMap());
  }
  const act = document.createElement('div'); act.className = 'actions';
  const share = document.createElement('button'); share.className = 'btn primary'; share.type = 'button'; share.textContent = 'Kopiér resultat';
  share.onclick = () => copyResult(share); act.append(share);
  if (state.mode === 'free'){
    const next = document.createElement('button'); next.className = 'btn'; next.type = 'button'; next.textContent = 'Nyt land';
    next.onclick = () => start(newFree(state.game, state.answer), true); act.append(next);
  } else {
    const cd = document.createElement('span'); cd.className = 'countdown';
    const upd = () => { const d = new Date(), m = new Date(d); m.setHours(24,0,0,0); const s = Math.max(0, Math.floor((m-d)/1000));
      if (s === 0){ start(newDaily(state.game), true); return; }
      cd.textContent = `Nyt land om ${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; };
    const free = document.createElement('button'); free.className = 'btn'; free.type = 'button'; free.textContent = 'Spil fri leg';
    free.onclick = () => setMode('free');
    act.append(free, cd); upd(); tick = setInterval(upd, 1000);
  }
  box.append(act);
}
function worldMap(){
  const w = 560, proj = d3.geoEqualEarth().rotate([-10,0]).fitWidth(w, {type:'Sphere'});
  const path = d3.geoPath(proj), hgt = Math.ceil(path.bounds({type:'Sphere'})[1][1]);
  const svg = d3.create('svg').attr('class','map').attr('viewBox', `0 0 ${w} ${hgt}`).attr('role','img').attr('aria-label','Verdenskort med dine gæt');
  svg.append('path').attr('class','grat').attr('d', path(d3.geoGraticule10()));
  const guessed = new Set(state.guesses);
  svg.append('g').selectAll('path').data(countries).join('path')
    .attr('class', d => 'c' + (d.code === state.answer ? ' a' : guessed.has(d.code) ? ' g' : '')).attr('d', d => path(d.feature));
  const a = byCode.get(state.answer);
  svg.append('g').selectAll('path').data(state.guesses.filter(c => c !== state.answer)).join('path')
    .attr('class','arc').attr('d', c => path({type:'LineString', coordinates:[byCode.get(c).ctr, a.ctr]}));
  return svg.node();
}
function shareText(){
  const won = isWon(), n = state.guesses.length, tag = state.mode === 'daily' ? '#' + (state.day+1) : '(fri leg)';
  if (G().route){
    const info = routeInfo(state.start, state.answer, state.rule), E = {on:'🟩', near:'🟧', far:'🟥'};
    const marks = state.guesses.map(c => E[routeFeedback(c, info, G().strict)]);
    const lines = [`Landejagt · ${G().name} ${tag}`, `${byCode.get(state.start).name} → ${byCode.get(state.answer).name}` + (state.rule ? ` · ${ruleText(state.rule)}` : '')];
    for (let i = 0; i < marks.length; i += 10) lines.push(marks.slice(i, i+10).join(''));
    lines.push(won ? `Fremme med ${n} gæt (korteste: ${info.K})` : `Ikke fremme (${n} gæt)`);
    return lines.join('\n');
  }
  if (state.game === 'globe'){
    const marks = state.guesses.map(c => { if (c === state.answer) return '✅'; const km = borderKm(c, state.answer);
      return km === 0 ? '🟥' : km < 1500 ? '🟧' : km < 4000 ? '🟨' : '⬜'; });
    const lines = [`Landejagt · Globus ${tag}`, won ? `Fundet på ${n} gæt` : `Opgivet efter ${n} gæt`];
    for (let i = 0; i < marks.length; i += 10) lines.push(marks.slice(i, i+10).join(''));
    return lines.join('\n');
  }
  const lines = [`Landejagt · ${G().name} ${tag} ${won ? n : 'X'}/${maxFor(state.game, state)}`];
  for (const c of state.guesses){
    const r = centroidResult(c, state.answer);
    const pc = state.game === 'mix' ? Math.round((matchPct.get(c + '|' + state.answer) || 0) * 100) : r.pct;
    const full = Math.floor(pc/20), half = pc - full*20 >= 10 ? 1 : 0;
    lines.push('🟩'.repeat(full) + '🟨'.repeat(half) + '⬜'.repeat(5-full-half) + (r.hit ? '🎉' : ARROWS[Math.round(r.deg/45)%8]));
  }
  return lines.join('\n');
}
function copyResult(btn){
  const text = shareText();
  const done = () => { btn.textContent = 'Kopieret'; setTimeout(() => btn.textContent = 'Kopiér resultat', 1800); };
  const fallback = () => { const ta = document.createElement('textarea'); ta.value = text; ta.style.position='fixed'; ta.style.opacity='0'; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch(e){ btn.textContent = 'Markér og kopiér selv'; } ta.remove(); };
  try { navigator.clipboard.writeText(text).then(done, fallback); } catch(e){ fallback(); }
}

// ---------- stats ----------
function distIndex(){
  const n = state.guesses.length;
  if (state.game === 'globe') return isWon() ? Math.min(4, Math.floor((n-1)/5)) : 5;
  if (G().route) return isWon() ? Math.max(0, Math.min(G().spare, n - routeInfo(state.start, state.answer, state.rule).K)) : G().spare + 1;
  return isWon() ? n-1 : 6;
}
function recordDaily(){
  const s = store.stats[state.game], won = isWon();
  s.played++; s.dist[distIndex()]++;
  if (won){ s.won++; s.streak = (s.lastDay === state.day-1 ? s.streak : 0) + 1; s.best = Math.max(s.best, s.streak); s.lastDay = state.day; }
  else { s.streak = 0; s.lastDay = null; }
}
function renderStats(){
  const s = store.stats[state.game], el = $('stats'); el.innerHTML = '';
  const h = document.createElement('h2'); h.textContent = `${G().name}: dagens land`;
  const nums = document.createElement('div'); nums.className = 'nums';
  const streak = s.lastDay !== null && s.lastDay >= dayNumber()-1 ? s.streak : 0;
  [[s.played,'Spillet'],[s.played ? Math.round(100*s.won/s.played)+'%' : '–','Vundet'],[streak,'Stime'],[s.best,'Bedste stime']].forEach(([v,l]) => {
    const d = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span'); b.textContent = v; sp.textContent = l; d.append(b, sp); nums.append(d); });
  const dist = document.createElement('div'); dist.className = 'dist';
  const mx = Math.max(1, ...s.dist), cur = state.mode === 'daily' && isOver() ? distIndex() : -1;
  s.dist.forEach((v,i) => { const l = document.createElement('span'); l.textContent = G().dist[i]; const bar = document.createElement('i');
    bar.style.width = Math.max(8, 100*v/mx) + '%'; bar.textContent = v; if (i === cur) bar.className = 'cur'; dist.append(l, bar); });
  el.append(h, nums, dist);
}

// ---------- guessing ----------
function findCountry(q){ const k = norm(q); return k ? countries.find(c => c.keys.includes(k)) || null : null; }
function suggestions(q){
  const k = norm(q); if (!k) return [];
  const out = [];
  for (const c of countries){
    let best = -1, via = null; const labels = [c.name, ...c.aliases];
    c.keys.forEach((key, i) => { const s = key.startsWith(k) ? 3 : key.includes(' ' + k) ? 2 : key.includes(k) ? 1 : -1;
      if (s > best || (s === best && i === 0)){ best = s; via = i === 0 ? null : labels[i]; } });
    if (best > 0) out.push({c, via, s:best});
  }
  return out.sort((x,y) => y.s - x.s || x.c.name.localeCompare(y.c.name, 'da')).slice(0, 8);
}
let sel = -1, items = [];
function showSugg(){
  const ul = $('sugg'); items = suggestions($('guess').value); sel = items.length ? 0 : -1; ul.innerHTML = '';
  items.forEach((it, i) => { const li = document.createElement('li'); li.setAttribute('role','option'); li.id = 'opt-'+i;
    if (state.guesses.includes(it.c.code)) li.classList.add('used');
    const s = document.createElement('span'); s.textContent = it.c.name; li.append(s);
    if (it.via){ const sm = document.createElement('small'); sm.textContent = it.via; li.append(sm); }
    li.addEventListener('mousedown', e => { e.preventDefault(); submitGuess(it.c); });
    ul.append(li); });
  ul.hidden = !items.length; $('guess').setAttribute('aria-expanded', String(!ul.hidden)); markSel();
}
function markSel(){ [...$('sugg').children].forEach((li,i) => li.setAttribute('aria-selected', String(i === sel)));
  $('guess').setAttribute('aria-activedescendant', sel >= 0 ? 'opt-'+sel : ''); const cur = $('sugg').children[sel]; if (cur) cur.scrollIntoView({block:'nearest'}); }
function hideSugg(){ $('sugg').hidden = true; $('guess').setAttribute('aria-expanded','false'); }

function persist(){
  if (state.mode !== 'daily') return;
  const d = store.daily[state.game]; d.guesses = state.guesses; d.gaveUp = state.gaveUp;
  save();
}
function afterMove(code){
  if (state.mode === 'daily' && isOver()) recordDaily();
  persist(); keepFree();
  $('guess').value = ''; hideSugg();
  drawStage(false); renderLog(code); renderHints(); renderResult();
  if (!$('stats').hidden) renderStats();
  if (state.game === 'globe') spinTo(byCode.get(code || state.answer).ctr);
  if (!isOver()) $('guess').focus();
}
function submitGuess(c){
  $('msg').textContent = '';
  if (!c){ $('msg').textContent = 'Det land kender jeg ikke. Vælg et fra listen.'; return; }
  if (isOver()) return;
  if (state.guesses.includes(c.code)){ $('msg').textContent = `Du har allerede gættet ${c.name}.`; return; }
  if (G().route && (c.code === state.start || c.code === state.answer)){ $('msg').textContent = `${c.name} er ${c.code === state.start ? 'start' : 'mål'}. Gæt landene imellem.`; return; }
  if (G().route && !ruleOk(c.code, state.rule)){
    $('msg').textContent = state.rule.type === 'coast' ? `${c.name} har ingen kyst. I dag tæller kun kystlande.` : `Du må ikke rejse gennem ${c.name} i dag.`; return; }
  state.guesses.push(c.code);
  afterMove(c.code);
}
$('giveup').onclick = () => { if (isOver()) return; state.gaveUp = true; afterMove(null); };

$('guess').addEventListener('input', showSugg);
$('guess').addEventListener('keydown', e => {
  if ($('sugg').hidden) return;
  if (e.key === 'ArrowDown'){ e.preventDefault(); sel = Math.min(items.length-1, sel+1); markSel(); }
  else if (e.key === 'ArrowUp'){ e.preventDefault(); sel = Math.max(0, sel-1); markSel(); }
  else if (e.key === 'Escape'){ hideSugg(); }
});
$('guess').addEventListener('blur', () => setTimeout(hideSugg, 100));
$('form').addEventListener('submit', e => {
  e.preventDefault();
  const exact = findCountry($('guess').value);
  if (exact) return submitGuess(exact);
  if (!$('sugg').hidden && sel >= 0 && items[sel]) return submitGuess(items[sel].c);
  submitGuess(null);
});

// ---------- navigation ----------
const HASH = {shape:'omrids', globe:'globus', flag:'flag', mix:'farvespor', route:'rute', route2:'omvej'};
const fresh = (game, mode) => mode === 'daily' ? newDaily(game) : newFree(game);
const freeStates = {};
function setMode(m){ if (m !== state.mode) start(fresh(state.game, m), true); }
function setGame(g){
  if (g === state.game) return;
  if (state.mode === 'free') freeStates[state.game] = state;
  start(state.mode === 'free' && freeStates[g] ? freeStates[g] : fresh(g, state.mode), true);
}
$('m-daily').onclick = () => setMode('daily');
$('m-free').onclick = () => setMode('free');
document.querySelectorAll('.games button').forEach(b => b.onclick = () => setGame(b.dataset.game));
$('stats-btn').onclick = () => { const el = $('stats'), open = el.hidden; if (open) renderStats(); el.hidden = !open; $('stats-btn').setAttribute('aria-expanded', String(open)); };
const gameFromHash = () => Object.keys(HASH).find(k => HASH[k] === location.hash.slice(1));
window.addEventListener('hashchange', () => { const g = gameFromHash(); if (g) setGame(g); });

// Fri leg gemmes kun for denne fane (sessionStorage), så et spil i gang overlever en tur forbi forsiden.
const FREE_KEY = 'landejagt:fri';
function keepFree(){
  if (state.mode === 'free') freeStates[state.game] = state;
  try { sessionStorage.setItem(FREE_KEY, JSON.stringify({mode: state.mode, free: freeStates})); } catch(e){}
}
function loadFree(){
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem(FREE_KEY)); } catch(e){}
  if (!saved) return 'daily';
  for (const [g, s] of Object.entries(saved.free || {})){
    const cfg = GAMES[g];
    if (cfg && s && byCode.has(s.answer) && (!cfg.route || byCode.has(s.start)) && (!cfg.rules || s.rule))
      freeStates[g] = {game:g, mode:'free', start:s.start, answer:s.answer, rule:s.rule || null, guesses:s.guesses || [], gaveUp:!!s.gaveUp};
  }
  return saved.mode === 'free' ? 'free' : 'daily';
}

function start(s, animate){
  state = s; store.game = s.game; save(); keepFree();
  $('msg').textContent = ''; $('guess').value = ''; hideSugg();
  $('m-daily').setAttribute('aria-pressed', String(s.mode === 'daily')); $('m-free').setAttribute('aria-pressed', String(s.mode === 'free'));
  document.querySelectorAll('.games button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.game === s.game)));
  if (location.hash.slice(1) !== HASH[s.game]) history.replaceState(null, '', '#' + HASH[s.game]);
  document.title = `${GAMES[s.game].name} · Landejagt`;
  const bn = $('banner'); bn.hidden = !GAMES[s.game].route; bn.innerHTML = '';
  if (GAMES[s.game].route){
    const info = routeInfo(s.start, s.answer, s.rule), a = document.createElement('span'), to = document.createElement('span'), b = document.createElement('span'), sm = document.createElement('small');
    a.textContent = byCode.get(s.start).name; to.className = 'to'; to.textContent = 'til'; b.textContent = byCode.get(s.answer).name;
    sm.textContent = `Den korteste rute går gennem ${info.K} lande. Du har ${maxFor(s.game, s)} gæt.`;
    bn.append(a, to, b);
    if (s.rule){
      const rl = document.createElement('span'); rl.className = 'rule';
      const rb = document.createElement('b'); rb.textContent = 'Regel'; rl.append(rb, ruleText(s.rule));
      sm.textContent += s.rule.type === 'coast' ? ' Lande uden kyst tæller ikke.' : ` Du må ikke rejse gennem ${byCode.get(s.rule.x).name}.`;
      bn.append(rl);
    }
    bn.append(sm);
  }
  if (s.game === 'globe'){ const last = s.guesses[s.guesses.length-1]; const c = byCode.get(isOver() ? s.answer : last || 'DK'); globeRot = [-c.ctr[0], -Math.max(-60, Math.min(60, c.ctr[1])), 0]; }
  drawStage(animate); renderHints(); renderLog(null); renderResult();
  if (!$('stats').hidden) renderStats();
}
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => drawStage(false), 120); });

// Start: spillet i adressen, ellers det sidst spillede
const firstMode = loadFree(), first = gameFromHash() || (GAMES[store.game] ? store.game : 'shape');
start(firstMode === 'free' && freeStates[first] ? freeStates[first] : fresh(first, firstMode), true);
})();

