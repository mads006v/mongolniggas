// Fælles motor for forsiden og de seks geografispil: lande, grænser, ruter, flag og afstande.
// Kræver d3, topojson, data/geo.js (GEO), data/flag.js (FLAGS) og js/faelles.js.
const R = 6371, EARTH_HALF = Math.PI * R;
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9æøå]+/g,' ').trim();

const GAMES = {
  shape:{name:'Omrids', max:6, seed:20260101, foot:'Afstand måles mellem landenes midtpunkter. Pilen peger mod det rigtige land.',
    dist:['1','2','3','4','5','6','X']},
  globe:{name:'Globus', max:Infinity, seed:20260202, foot:'Afstand måles mellem landenes nærmeste grænser. Jo mørkere rød, jo tættere på.',
    dist:['1–5','6–10','11–15','16–20','21+','Opgav']},
  flag:{name:'Flag', max:6, seed:20260303, foot:'Hvert forkert gæt afslører et felt mere af flaget. Afstand og retning hjælper dig på vej.',
    dist:['1','2','3','4','5','6','X']},
  mix:{name:'Farvespor', max:6, seed:20260404, foot:'Procenten viser, hvor stor en del af dit flag der har samme farve på samme sted som det skjulte flag.',
    dist:['1','2','3','4','5','6','X']},
  route:{name:'Rute', route:true, strict:false, spare:4, kmin:2, kmax:5, seed:20260505,
    foot:'Kun landegrænser tæller, ikke færger eller broer. Du vinder, når dine gæt danner en sammenhængende kæde fra start til mål.',
    dist:['Perfekt','+1','+2','+3','+4','X']},
  route2:{name:'Omvej', route:true, rules:true, strict:false, spare:3, kmin:3, kmax:8, seed:20260606,
    foot:'Hver dag har sin egen regel: kun kystlande, eller uden om et bestemt land. Reglen tvinger dig altid ud på en omvej.',
    dist:['Perfekt','+1','+2','+3','X']},
};

// ---------- data ----------
const geoms = GEO.objects.countries.geometries;
const fc = topojson.feature(GEO, GEO.objects.countries);
const nbrs = topojson.neighbors(geoms);
function polys(g){ return g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []; }
function area(g){ const a = d3.geoArea(g); return a > 2*Math.PI ? 4*Math.PI - a : a; }
const countries = fc.features.map((f, i) => {
  const p = f.properties;
  const parts = polys(f.geometry).map((c, k) => { const g = {type:'Polygon', coordinates:c}; return {c, k, a: area(g), ctr: d3.geoCentroid(g)}; });
  parts.sort((x,y) => y.a - x.a);
  const main = parts[0];
  const keep = parts.filter(q => q === main || q.a >= main.a*0.17 || d3.geoDistance(q.ctr, main.ctr)*R < 1800);
  return { i, code:p.c, keepIdx: new Set(keep.map(q => q.k)), name:p.n, aliases:p.al || [], answerable:!!p.a, feature:f,
    shape:{type:'Feature', geometry:{type:'MultiPolygon', coordinates: keep.map(q => q.c)}},
    ctr: main.ctr, km2: parts.reduce((s,q) => s + q.a, 0) * R * R,
    keys: [p.n, ...(p.al||[])].map(norm), pts:null };
});
const byCode = new Map(countries.map(c => [c.code, c]));
const pool = countries.filter(c => c.answerable && c.km2 >= 800 && FLAGS[c.code]).sort((a,b) => a.code < b.code ? -1 : 1);

// land-border graph, using only the home territory of each country (no overseas parts)
const adj = topojson.neighbors(geoms.map((g, i) => g.type === 'MultiPolygon' ? {type:'MultiPolygon', arcs: g.arcs.filter((_, k) => countries[i].keepIdx.has(k))} : g));
function bfs(src, allowed){
  const n = countries.length, dist = new Int16Array(n).fill(-1), par = new Int16Array(n).fill(-1), q = [src]; dist[src] = 0;
  for (let h = 0; h < q.length; h++){ const u = q[h]; for (const v of adj[u]) if (dist[v] < 0 && (!allowed || allowed.has(v))){ dist[v] = dist[u] + 1; par[v] = u; q.push(v); } }
  return {dist, par};
}
// Countries without a sea coast (the Caspian Sea does not count as sea)
const LANDLOCKED = new Set('AF AD AM AT AZ BY BT BO BW BF BI CF TD CZ SZ ET HU KZ XK KG LA LS LI LU ML MD MN NP NE MK PY RW SM RS SK SS CH TJ TM UG UZ VA ZM ZW'.split(' '));
const ruleKey = rule => !rule ? '' : rule.type === 'avoid' ? 'avoid:' + rule.x : rule.type;
const allowedCache = new Map();
function ruleAllowed(rule){
  if (!rule) return null;
  const k = ruleKey(rule); if (allowedCache.has(k)) return allowedCache.get(k);
  const set = new Set(countries.filter(c => rule.type === 'coast' ? !LANDLOCKED.has(c.code) : c.code !== rule.x).map(c => c.i));
  allowedCache.set(k, set); return set;
}
function ruleOk(code, rule){ return !rule || (rule.type === 'coast' ? !LANDLOCKED.has(code) : code !== rule.x); }
const routeCache = new Map();
function routeInfo(s, e, rule){
  const key = s + '>' + e + '|' + ruleKey(rule); if (routeCache.has(key)) return routeCache.get(key);
  const al = ruleAllowed(rule), si = byCode.get(s).i, ei = byCode.get(e).i, A = bfs(si, al), B = bfs(ei, al), D = A.dist[ei];
  const path = []; for (let u = A.par[ei]; u >= 0 && u !== si; u = A.par[u]) path.unshift(countries[u].code);
  const info = {ds:A.dist, de:B.dist, D, K:D-1, path}; routeCache.set(key, info); return info;
}
const routeStarts = pool.filter(c => adj[c.i].length);
function makeRoute(game, rnd){
  const cfg = GAMES[game];
  if (!cfg.rules){
    for (let t = 0; t < 400; t++){
      const s = routeStarts[Math.floor(rnd()*routeStarts.length)], {dist} = bfs(s.i);
      const ends = routeStarts.filter(c => dist[c.i]-1 >= cfg.kmin && dist[c.i]-1 <= cfg.kmax);
      if (ends.length) return {start:s.code, end:ends[Math.floor(rnd()*ends.length)].code, rule:null};
    }
    return {start:'DK', end:'GR', rule:null};
  }
  // Omvej: the rule must force a longer route than the plain shortest one
  const type = rnd() < 0.5 ? 'coast' : 'avoid';
  for (let t = 0; t < 600; t++){
    const s = routeStarts[Math.floor(rnd()*routeStarts.length)];
    if (type === 'coast'){
      if (LANDLOCKED.has(s.code)) continue;
      const rule = {type:'coast'}, plain = bfs(s.i), co = bfs(s.i, ruleAllowed(rule));
      const ends = routeStarts.filter(c => !LANDLOCKED.has(c.code) && co.dist[c.i] > 0 && co.dist[c.i]-1 >= cfg.kmin && co.dist[c.i]-1 <= cfg.kmax && co.dist[c.i] > plain.dist[c.i]);
      if (ends.length) return {start:s.code, end:ends[Math.floor(rnd()*ends.length)].code, rule};
    } else {
      const plain = bfs(s.i);
      const ends = routeStarts.filter(c => plain.dist[c.i]-1 >= cfg.kmin - 1 && plain.dist[c.i]-1 <= cfg.kmax - 2);
      if (!ends.length) continue;
      const e = ends[Math.floor(rnd()*ends.length)], path = routeInfo(s.code, e.code).path.slice();
      for (let j = path.length - 1; j > 0; j--){ const r = Math.floor(rnd()*(j+1)); [path[j], path[r]] = [path[r], path[j]]; }
      for (const x of path){
        const rule = {type:'avoid', x}, alt = bfs(s.i, ruleAllowed(rule)).dist[e.i];
        if (alt > plain.dist[e.i] && alt - 1 <= cfg.kmax) return {start:s.code, end:e.code, rule};
      }
    }
  }
  return {start:'NO', end:'GR', rule:{type:'coast'}};
}
function ruleText(rule){ return !rule ? '' : rule.type === 'coast' ? 'Kun kystlande' : `Uden om ${byCode.get(rule.x).name}`; }
function ruleLower(rule){ const t = ruleText(rule); return t.charAt(0).toLowerCase() + t.slice(1); }
function routeFeedback(c, info, strict){
  const i = byCode.get(c).i, x = info.ds[i], y = info.de[i];
  if (x < 0 || y < 0) return 'far';
  if (x + y === info.D) return 'on';
  return !strict && x + y <= info.D + 2 ? 'near' : 'far';
}
const FBCOL = {on:'var(--on)', near:'var(--near)', far:'var(--far)'};
const FBTXT = {on:'På en korteste rute', near:'Tæt på ruten', far:'Uden for ruten'};
function routeConnected(s, e, guesses){
  const allowed = new Set([s, e, ...guesses].map(c => byCode.get(c).i));
  return bfs(byCode.get(s).i, allowed).dist[byCode.get(e).i] >= 0;
}
function wonFor(game, d){ return GAMES[game].route ? routeConnected(d.start, d.answer, d.guesses) : d.guesses.includes(d.answer); }
function maxFor(game, d){ return GAMES[game].route ? routeInfo(d.start, d.answer, d.rule).K + GAMES[game].spare : GAMES[game].max; }

function mulberry(a){ return () => { a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function shuffled(n, seed){ const r = mulberry(seed), idx = [...Array(n).keys()]; for (let i = n-1; i > 0; i--){ const j = Math.floor(r()*(i+1)); [idx[i],idx[j]] = [idx[j],idx[i]]; } return idx; }
const orders = Object.fromEntries(Object.entries(GAMES).map(([k,g]) => [k, shuffled(pool.length, g.seed)]));
function dailyAnswer(game, n){ return pool[orders[game][((n % pool.length) + pool.length) % pool.length]].code; }
const hashStr = s => [...s].reduce((h,ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261);

const flagUrls = new Map();
function flagUrl(code){
  if (!FLAGS[code]) return '';
  if (!flagUrls.has(code)){
    let s = FLAGS[code];
    if (!/^<svg[^>]*\swidth=/.test(s)) s = s.replace('<svg', '<svg width="640" height="480"');
    flagUrls.set(code, URL.createObjectURL(new Blob([s], {type:'image/svg+xml'})));
  }
  return flagUrls.get(code);
}

// ---------- Farvespor: pixel colour matching ----------
const MW = 400, MH = 300;
const imgCache = new Map(), pixCache = new Map(), matchPct = new Map();
function loadImg(code){
  if (!imgCache.has(code)) imgCache.set(code, new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = flagUrl(code); }));
  return imgCache.get(code);
}
async function pixels(code){
  if (pixCache.has(code)) return pixCache.get(code);
  const im = await loadImg(code), c = document.createElement('canvas'); c.width = MW; c.height = MH;
  const x = c.getContext('2d', {willReadFrequently:true}); x.drawImage(im, 0, 0, MW, MH);
  const d = x.getImageData(0, 0, MW, MH).data; pixCache.set(code, d); return d;
}
function matchMask(t, g, mask){
  let n = 0;
  for (let i = 0; i < t.length; i += 4){
    const dr = t[i]-g[i], dg = t[i+1]-g[i+1], db = t[i+2]-g[i+2];
    if (dr*dr + dg*dg + db*db < 4900){ n++; if (mask) mask[i>>2] = 1; }
  }
  return n / (t.length/4);
}
function paintMask(ctx, t, mask){
  const out = ctx.createImageData(MW, MH);
  for (let i = 0; i < mask.length; i++) if (mask[i]) out.data.set(t.subarray(i*4, i*4+4), i*4);
  ctx.clearRect(0, 0, MW, MH); ctx.putImageData(out, 0, 0);
}

// ---------- geometry ----------
function bearing(a, b){
  const [l1,p1] = a.map(x => x*Math.PI/180), [l2,p2] = b.map(x => x*Math.PI/180);
  const y = Math.sin(l2-l1)*Math.cos(p2), x = Math.cos(p1)*Math.sin(p2) - Math.sin(p1)*Math.cos(p2)*Math.cos(l2-l1);
  return (Math.atan2(y,x)*180/Math.PI + 360) % 360;
}
const COMPASS = ['N','NØ','Ø','SØ','S','SV','V','NV'];
const ARROWS = ['⬆️','↗️','➡️','↘️','⬇️','↙️','⬅️','↖️'];
function centroidResult(gc, ac){
  const g = byCode.get(gc), a = byCode.get(ac);
  if (gc === ac) return {km:0, pct:100, deg:0, hit:true};
  const km = d3.geoDistance(g.ctr, a.ctr) * R;
  return {km, pct: Math.max(0, Math.round(100*(1 - km/EARTH_HALF))), deg: bearing(g.ctr, a.ctr), hit:false};
}
function points(c){
  if (c.pts) return c.pts;
  const all = []; polys(c.feature.geometry).forEach(p => p.forEach(ring => ring.forEach(pt => all.push(pt))));
  const step = Math.max(1, Math.floor(all.length / 600)), out = [];
  for (let i = 0; i < all.length; i += step){ const [lo, la] = all[i].map(v => v*Math.PI/180); out.push(Math.cos(la)*Math.cos(lo), Math.cos(la)*Math.sin(lo), Math.sin(la)); }
  return c.pts = new Float64Array(out);
}
const borderCache = new Map();
function borderKm(gc, ac){
  if (gc === ac) return 0;
  const key = gc < ac ? gc+'|'+ac : ac+'|'+gc;
  if (borderCache.has(key)) return borderCache.get(key);
  const g = byCode.get(gc), a = byCode.get(ac);
  let km;
  if (nbrs[g.i].includes(a.i)) km = 0;
  else { const P = points(g), Q = points(a); let best = -1;
    for (let i = 0; i < P.length; i += 3) for (let j = 0; j < Q.length; j += 3){ const d = P[i]*Q[j] + P[i+1]*Q[j+1] + P[i+2]*Q[j+2]; if (d > best) best = d; }
    km = Math.acos(Math.min(1, best)) * R; }
  borderCache.set(key, km); return km;
}
const HEAT_FAR = 10000;
const heat = km => d3.interpolateYlOrRd(0.08 + 0.92 * Math.pow(1 - Math.min(km, HEAT_FAR)/HEAT_FAR, 1.6));
const fmtKm = km => km < 1 ? '0 km' : Math.round(km).toLocaleString('da-DK') + ' km';
function roundSig(x){ const p = Math.pow(10, Math.floor(Math.log10(x)) - 1); return Math.round(x/p)*p; }


// ---------- statistik og dagens opgaver ----------
const blankStats = g => ({played:0, won:0, streak:0, best:0, dist:GAMES[g].dist.map(() => 0), lastDay:null});
for (const g in GAMES){ if (!store.stats[g]) store.stats[g] = blankStats(g); }

function newDaily(game){
  const n = dayNumber(), cfg = GAMES[game]; let d = store.daily[game];
  const stale = !d || d.day !== n || !byCode.has(d.answer) || (cfg.route && !byCode.has(d.start)) || (cfg.rules && !d.rule);
  if (stale){
    if (cfg.route){ const p = makeRoute(game, mulberry(cfg.seed + n*7919)); d = {day:n, start:p.start, answer:p.end, rule:p.rule, guesses:[], gaveUp:false}; }
    else d = {day:n, answer: dailyAnswer(game, n), guesses:[], gaveUp:false};
    store.daily[game] = d;
  }
  return {game, mode:'daily', day:n, start:d.start, answer:d.answer, rule:d.rule || null, guesses:d.guesses, gaveUp:!!d.gaveUp};
}
function newFree(game, prev){
  if (GAMES[game].route){ const p = makeRoute(game, Math.random); return {game, mode:'free', start:p.start, answer:p.end, rule:p.rule, guesses:[], gaveUp:false}; }
  let c; do { c = pool[Math.floor(Math.random()*pool.length)].code; } while (c === prev && pool.length > 1);
  return {game, mode:'free', answer:c, guesses:[], gaveUp:false};
}

// ---------- Rute: map of the route ----------
function routeMap(svgEl, w, h, s, e, guesses, opts){
  const svg = d3.select(svgEl); svg.on('.drag', null).selectAll('*').remove();
  const rule = opts.rule || null, ban = rule && rule.type === 'avoid' ? rule.x : null;
  const info = routeInfo(s, e, rule), reveal = opts.reveal ? info.path : [];
  const focus = [s, e, ...guesses, ...reveal, ...(ban ? [ban] : []), ...(opts.extra || [])].map(c => byCode.get(c).shape);
  const fc = {type:'FeatureCollection', features: focus};
  const lon = d3.geoCentroid(fc)[0];
  const padX = w*0.1, padY = h*0.12;
  const proj = d3.geoMercator().rotate([-lon, 0]).fitExtent([[padX, padY],[w-padX, h-padY]], fc);
  const path = d3.geoPath(proj);
  const fb = new Map(guesses.map(c => [c, routeFeedback(c, info, opts.strict)]));
  const rv = new Set(reveal);
  // Only the countries the player knows about are drawn: start, goal, guesses, the closed country, and the answer route once the game is over.
  const shown = new Set([s, e, ...guesses, ...reveal, ...(ban ? [ban] : [])]);
  svg.append('path').datum(d3.geoGraticule().extent([[-180,-80],[180.01,80.01]]).step([10,10])()).attr('class','gl-grat').attr('d', path);
  svg.append('g').selectAll('path').data(countries.filter(d => shown.has(d.code))).join('path')
    .attr('class', d => 'rt-c' + (d.code === s || d.code === e ? ' end' : '') + (rv.has(d.code) && !fb.has(d.code) ? ' reveal' : '')
      + (d.code === ban ? ' banned' : ''))
    .style('fill', d => fb.has(d.code) ? FBCOL[fb.get(d.code)] : null)
    .attr('d', d => path(d.feature));
  if (opts.labels !== false){
    const lab = [s, e, ...guesses, ...reveal.filter(c => !fb.has(c)), ...(ban ? [ban] : [])];
    svg.append('g').selectAll('text').data(lab).join('text')
      .attr('class', c => 'rt-label' + (c === s || c === e ? ' end' : ''))
      .attr('transform', c => { const p = proj(byCode.get(c).ctr); return p ? `translate(${p[0].toFixed(1)},${(p[1]+4).toFixed(1)})` : 'translate(-999,-999)'; })
      .text(c => c === ban ? `${byCode.get(c).name} (lukket)` : byCode.get(c).name);
  }
}
