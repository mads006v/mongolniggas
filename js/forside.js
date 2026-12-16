// Forsiden (index.html): kort med smagsprøver på hvert spil og status for i dag.
(function(){
let homeTick;

// ---------- status på kortene ----------
function cardStatus(g){
  const d = store.daily[g], s = store.stats[g], day = dayNumber();
  const streak = s.lastDay !== null && s.lastDay >= day-1 ? s.streak : 0;
  const st = streak > 1 ? ` · stime ${streak}` : '';
  if (!d || d.day !== day || !d.guesses.length || (GAMES[g].route && !d.start)) return {cls:'', txt:'Ikke spillet i dag' + st, play:'Spil'};
  const n = d.guesses.length, won = wonFor(g, d), over = won || d.gaveUp || n >= maxFor(g, d);
  if (won) return {cls:'done', txt:`Løst på ${n} gæt` + st, play:'Se igen'};
  if (over) return {cls:'lost', txt: d.gaveUp ? 'Opgivet i dag' : 'Ikke løst i dag', play:'Se igen'};
  return {cls:'going', txt:`I gang · ${n} gæt`, play:'Fortsæt'};
}
function renderHome(){
  const day = dayNumber();
  $('home-date').textContent = `Nr. ${day+1} · ${new Date().toLocaleDateString('da-DK', {weekday:'long', day:'numeric', month:'long'})}`;
  for (const g in GAMES){
    const s = cardStatus(g), el = $('st-'+g); el.className = 'status ' + s.cls; el.innerHTML = '';
    const left = document.createElement('span'), dot = document.createElement('i'), tx = document.createElement('span');
    dot.className = 'dot'; tx.textContent = s.txt; left.append(dot, tx);
    const play = document.createElement('span'); play.className = 'play'; play.textContent = s.play + ' →';
    el.append(left, play);
  }
  for (const [id, s] of [['st-ord', Ordjagt.status()], ['st-kabale', Kabale.status()]]){
    const el = $(id); el.className = 'status ' + s.cls; el.innerHTML = '';
    const left = document.createElement('span'), dot = document.createElement('i'), tx = document.createElement('span');
    dot.className = 'dot'; tx.textContent = s.txt; left.append(dot, tx);
    const play = document.createElement('span'); play.className = 'play'; play.textContent = s.play + ' →'; el.append(left, play); }
  clearInterval(homeTick);
  const upd = () => { const t = untilMidnight(); if (!t){ renderHome(); return; } $('home-cd').textContent = `Nye lande om ${t}`; };
  upd(); homeTick = setInterval(upd, 1000);
}
function drawPreviews(){
  // Omrids: Danmark som eksempel
  const dk = byCode.get('DK');
  const ps = d3.geoAzimuthalEqualArea().rotate([-dk.ctr[0], -dk.ctr[1]]).fitExtent([[50,60],[250,250]], dk.shape);
  d3.select('#pv-shape').append('path').attr('class','shape').attr('d', d3.geoPath(ps)(dk.shape));
  // Globus: et par lande farvet efter afstand til et skjult mål
  const svg = d3.select('#pv-globe'), target = byCode.get('PL');
  const po = d3.geoOrthographic().scale(128).translate([150,152]).clipAngle(90).rotate([-18,-42]), pg = d3.geoPath(po);
  const lit = new Map(['DE','UA','FR','ES','IT','NO','GB','TR','MA','EG','SE','LT','IS'].map(c => [c, d3.geoDistance(byCode.get(c).ctr, target.ctr)*R]));
  svg.append('path').datum({type:'Sphere'}).attr('class','gl-sphere').attr('d', pg);
  svg.append('path').datum(d3.geoGraticule10()).attr('class','gl-grat').attr('d', pg);
  svg.append('g').selectAll('path').data(countries).join('path').attr('class','gl-c').attr('d', d => pg(d.feature))
    .style('fill', d => lit.has(d.code) ? heat(Math.max(0, lit.get(d.code) - 300) * 1.6) : null);
  // Flag: Dannebrog med to felter åbne
  $('pv-flag').src = flagUrl('DK');
  const t = $('pv-tiles'); [0,1,2,3,4,5].forEach(i => { const e = document.createElement('i'); if (i === 0 || i === 4) e.className = 'open'; t.append(e); });
  // Farvespor: det skjulte Frankrig, gættet med Italien
  drawMixPreview();
  // Rute og Langtur: eksempler med rigtige afstande i grænsenettet
  routeMap($('pv-route'), 400, 300, 'DK', 'GR', ['DE','AT','PL','IT'], {strict:false, labels:false});
  // Omvej: vis dagens regel på kortet uden at afsløre start og mål
  const today = newDaily('route2'), rule = today.rule;
  if (rule && rule.type === 'avoid'){
    const around = adj[byCode.get(rule.x).i].map(j => countries[j].code);
    routeMap($('pv-route2'), 400, 300, rule.x, rule.x, [], {rule, labels:false, extra: around});
  } else routeMap($('pv-route2'), 400, 300, 'NO', 'GR', ['SE','RU','UA'], {rule:{type:'coast'}, labels:false});
  $('pv-rule').textContent = 'I dag: ' + ruleLower(rule || {type:'coast'});
  drawOrdPreview();
  drawKabalePreview();
}
async function drawMixPreview(){
  try {
    const t = await pixels('FR'), mask = new Uint8Array(MW*MH);
    matchMask(t, await pixels('IT'), mask);
    paintMask($('pv-mix').getContext('2d'), t, mask);
  } catch(e){}
}
function drawOrdPreview(){
  // Tre gæt frem mod HYGGE
  const pv = $('pv-ord'), g = document.createElement('div'); g.className = 'oj-mini'; pv.innerHTML = '';
  [['skole','aaaac'], ['gryde','papac'], ['hygge','ccccc'], ['','']].forEach(([w, m]) => {
    for (let i = 0; i < 5; i++){
      const t = document.createElement('i'); t.textContent = w[i] || '';
      t.className = 'oj-t' + (m ? ' ' + {a:'absent', p:'present', c:'correct'}[m[i]] : ''); g.append(t);
    }
  });
  pv.append(g);
}
function drawKabalePreview(){
  const pv = $('pv-kabale'); pv.innerHTML = ''; pv.style.setProperty('--cw', '74px');
  const cards = [[1,0],[13,1],[7,2],[12,3],[10,1]];
  cards.forEach(([r, s], i) => {
    const el = document.createElement('div'), red = s === 1 || s === 2, face = r > 10 || r === 1, SU = ['♠','♥','♦','♣'], RK = ['','A','2','3','4','5','6','7','8','9','10','J','Q','K'];
    el.className = 'pc' + (red ? ' red' : '');
    el.innerHTML = `<span class="c">${RK[r]}<br>${SU[s]}</span><span class="big${face ? ' face' : ''}">${face ? RK[r] + SU[s] : SU[s]}</span><span class="c c2">${RK[r]}<br>${SU[s]}</span>`;
    el.style.left = `calc(50% - 37px + ${(i-2)*44}px)`; el.style.top = `calc(50% - 52px + ${Math.abs(i-2)*8}px)`;
    el.style.transform = `rotate(${(i-2)*9}deg)`; el.style.transformOrigin = '50% 120%'; el.style.cursor = 'pointer';
    pv.append(el);
  });
}

renderHome();
drawPreviews();
})();
