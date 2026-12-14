// 7-kabale (Klondike). Kører på kabale.html. Forsiden bruger kun Kabale.status().
const Kabale = (() => {
  const SU = ['♠','♥','♦','♣'], RK = ['','A','2','3','4','5','6','7','8','9','10','J','Q','K'];
  let st = null, hist = [], M = null, posOf = new Map(), drag = null, clock = null, autoRun = null;
  if (!store.kabale) store.kabale = {draw:1, played:0, won:0, best:null, bestMoves:null};
  const K = store.kabale;
  // Tidligere var antal kort en del af sværhedsgraden: 1 = Let (1 kort), 2 = Mellem (3 kort), 3 = Svær (3 kort, 2 omvendinger).
  // Nu vælges antal kort for sig. De gamle niveauer svarer præcis til Let/1 kort, Let/3 kort og Mellem/3 kort.
  const OLD = {1:[1, 1], 2:[1, 3], 3:[2, 3]};
  if (!K.stats){
    const [l, d] = OLD[K.level] || (K.draw === 3 ? OLD[2] : OLD[1]);
    K.level = l; K.draw = d; K.stats = {};
    if (K.lv) for (const o of [1, 2, 3]) if (K.lv[o]) K.stats[OLD[o].join('-')] = K.lv[o];
    delete K.lv;
  }
  const fmtT = ms => { const s = Math.floor(ms/1000); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; };
  let hintTimer = null;
  const LV = {1:{name:'Let', redeals:-1}, 2:{name:'Mellem', redeals:2}, 3:{name:'Svær', redeals:1}};
  const lvOf = s => ({...(LV[s.level] || LV[1]), draw: s.draw === 3 ? 3 : 1});
  const modeName = s => `${lvOf(s).name}, ${lvOf(s).draw} kort`;
  const statsOf = s => K.stats[`${s.level}-${s.draw}`] || (K.stats[`${s.level}-${s.draw}`] = {played:0, won:0, best:null});

  // Uden spillebord (forsiden) er der kun brug for status.
  const board = $('kb-board');
  if (!board) return {status};
  const isRed = c => c.s === 1 || c.s === 2;
  const fCan = (s, c) => s.found[c.s].length === c.r - 1;
  const tCan = (s, c, j) => { const p = s.tab[j], t = p[p.length-1]; return !t ? c.r === 13 : t.up && isRed(t) !== isRed(c) && t.r === c.r + 1; };
  const pileS = (s, loc) => loc.pile === 'tab' ? s.tab[loc.col] : loc.pile === 'found' ? s.found[loc.col] : s[loc.pile];
  const canRedeal = s => { const L = lvOf(s); return L.redeals < 0 || (s.passes || 0) < L.redeals; };

  function deal(level, draw){
    const deck = []; for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({id:s*13+r, s, r, up:false});
    for (let i = deck.length-1; i > 0; i--){ const j = Math.floor(Math.random()*(i+1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const tab = [[],[],[],[],[],[],[]]; let k = 0;
    for (let i = 0; i < 7; i++) for (let j = i; j < 7; j++){ const c = deck[k++]; c.up = j === i; tab[j].push(c); }
    return {stock: deck.slice(k), waste:[], found:[[],[],[],[]], tab, moves:0, elapsed:0, won:false, counted:false, level, draw, passes:0, hints:0};
  }
  // Vend kort fra bunken (eller vend bunken om). Returnerer false, hvis det ikke kan lade sig gøre.
  function drawS(s){
    if (!s.stock.length){
      if (!s.waste.length || !canRedeal(s)) return false;
      s.stock = s.waste.reverse().map(c => ({...c, up:false})); s.waste = []; s.passes = (s.passes || 0) + 1; return true;
    }
    for (let k = 0; k < lvOf(s).draw && s.stock.length; k++){ const c = s.stock.pop(); c.up = true; s.waste.push(c); }
    return true;
  }
  function applyS(s, m){
    if (m.kind === 'draw') return drawS(s);
    const src = pileS(s, m.from), cards = src.splice(src.length - m.n, m.n);
    (m.to.pile === 'found' ? s.found : s.tab)[m.to.col].push(...cards);
    if (m.from.pile === 'tab' && src.length && !src[src.length-1].up) src[src.length-1].up = true;
    return true;
  }
  // Giver det mening at vende kort? Kun hvis et kort i bunken kan spilles, før vi er rundt.
  function drawHelps(s){
    let stock = s.stock.slice(), waste = s.waste.slice(), passes = s.passes || 0;
    const L = lvOf(s), total = stock.length + waste.length;
    for (let n = 0; n < 2*(total + 2); n++){
      if (!stock.length){
        if (!waste.length || (L.redeals >= 0 && passes >= L.redeals)) return false;
        stock = waste.reverse(); waste = []; passes++; continue;
      }
      for (let k = 0; k < L.draw && stock.length; k++) waste.push(stock.pop());
      const c = waste[waste.length-1];
      if (fCan(s, c) || s.tab.some((p, j) => tCan(s, c, j))) return true;
    }
    return false;
  }
  // Find det bedste træk lige nu (bruges af hint-knappen og af løseren til "Let").
  function findMove(s){
    if (s.won) return null;
    const mv = (j, i, to) => ({kind:'move', from:{pile:'tab', col:j, idx:i}, n:s.tab[j].length - i, to});
    const w = s.waste[s.waste.length-1];
    // 1. Op på grundbunkerne – helst et kort der afslører et skjult kort
    let fb = null;
    for (let j = 0; j < 7; j++){
      const p = s.tab[j], c = p[p.length-1];
      if (!c || !fCan(s, c)) continue;
      const rev = p.length > 1 && !p[p.length-2].up;
      if (!fb || rev) fb = mv(j, p.length-1, {pile:'found', col:c.s});
      if (rev) break;
    }
    if (fb) return fb;
    if (w && fCan(s, w)) return {kind:'move', from:{pile:'waste', idx:s.waste.length-1}, n:1, to:{pile:'found', col:w.s}};
    // 2. Flyt en hel række, så et skjult kort bliver vendt – flest skjulte kort først
    let rv = null, most = 0;
    for (let j = 0; j < 7; j++){
      const p = s.tab[j], i = p.findIndex(c => c.up);
      if (i <= most) continue;
      for (let k = 0; k < 7; k++) if (k !== j && tCan(s, p[i], k)){ rv = mv(j, i, {pile:'tab', col:k}); most = i; break; }
    }
    if (rv) return rv;
    // 3. Flyt en del af en række, så kortet under kan komme op
    for (let j = 0; j < 7; j++){
      const p = s.tab[j], first = p.findIndex(c => c.up);
      if (first < 0) continue;
      for (let i = first + 1; i < p.length; i++){
        if (!fCan(s, p[i-1])) continue;
        for (let k = 0; k < 7; k++) if (k !== j && tCan(s, p[i], k)) return mv(j, i, {pile:'tab', col:k});
      }
    }
    // 4. Kort fra bunken ned i rækkerne
    if (w){ for (let k = 0; k < 7; k++) if (tCan(s, w, k)) return {kind:'move', from:{pile:'waste', idx:s.waste.length-1}, n:1, to:{pile:'tab', col:k}}; }
    // 5. Tøm en række, hvis der er en konge der venter på pladsen
    const kingWaits = s.stock.some(c => c.r === 13) || s.waste.some(c => c.r === 13) || s.tab.some(p => p.some((c, i) => i > 0 && c.r === 13));
    if (kingWaits){
      for (let j = 0; j < 7; j++){
        const p = s.tab[j];
        if (!p.length || !p[0].up || p[0].r === 13) continue;
        for (let k = 0; k < 7; k++) if (k !== j && s.tab[k].length && tCan(s, p[0], k)) return mv(j, 0, {pile:'tab', col:k});
      }
    }
    // 6. Vend kort fra bunken
    if (drawHelps(s)) return {kind:'draw'};
    return null;
  }
  // Kan kabalen gå op, hvis man følger hintene hele vejen?
  function solves(s0){
    const s = JSON.parse(JSON.stringify(s0));
    for (let n = 0; n < 2000; n++){
      if (s.found.every(p => p.length === 13)) return true;
      const m = findMove(s);
      if (!m || !applyS(s, m)) return false;
    }
    return false;
  }
  // Giv kun spil, som er spillet igennem og kan gå op
  function dealFor(level, draw){
    for (let t = 0; t < 3000; t++){ const s = deal(level, draw); if (solves(s)) return s; }
    return deal(level, draw);
  }

  function persist(){ store.kabaleGame = st; save(); }
  function snap(){ hist.push(JSON.stringify(st)); if (hist.length > 300) hist.shift(); }

  function build(){
    board.innerHTML = '';
    const slot = (cls, txt) => { const d = document.createElement('div'); d.className = 'slot ' + cls; d.textContent = txt; board.append(d); return d; };
    slot('stock', '↻'); slot('waste', '');
    for (let s = 0; s < 4; s++) slot('found f' + s, SU[s]);
    for (let j = 0; j < 7; j++) slot('tabslot t' + j, 'K');
    for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++){
      const el = document.createElement('div'), red = s === 1 || s === 2, face = r > 10 || r === 1;
      el.className = 'pc' + (red ? ' red' : ''); el.dataset.id = s*13+r;
      el.innerHTML = `<span class="c">${RK[r]}<br>${SU[s]}</span><span class="big${face ? ' face' : ''}">${face ? RK[r] + SU[s] : SU[s]}</span><span class="c c2">${RK[r]}<br>${SU[s]}</span>`;
      el.setAttribute('aria-label', `${RK[r]} ${['spar','hjerter','ruder','klør'][s]}`);
      board.append(el);
    }
    const w = document.createElement('div'); w.className = 'kb-win'; w.id = 'kb-win'; w.hidden = true; board.append(w);
  }
  const elOf = id => board.querySelector(`.pc[data-id="${id}"]`);

  function layout(){
    if (!st) return;
    const W = board.clientWidth, gap = Math.max(4, W*0.014), pad = gap*1.4;
    const cw = (W - 2*pad - 6*gap) / 7, ch = cw*1.4;
    M = {W, gap, pad, cw, ch, y0: pad + ch + gap*2};
    board.style.setProperty('--cw', cw + 'px');
    board.classList.add('noanim'); render();
    requestAnimationFrame(() => requestAnimationFrame(() => board.classList.remove('noanim')));
  }
  const colX = j => M.pad + j*(M.cw + M.gap);
  function tabOffsets(pile){
    const dn = M.ch*0.12, up = M.ch*0.27, offs = [0];
    for (let i = 1; i < pile.length; i++) offs.push(offs[i-1] + (pile[i-1].up ? up : dn));
    const room = Math.max(M.ch*3, window.innerHeight*0.82 - M.y0 - M.ch);
    const last = offs[offs.length-1] || 0;
    if (last > room){ const k = room/last; for (let i = 0; i < offs.length; i++) offs[i] *= k; }
    return offs;
  }
  function render(){
    if (!M) return;
    posOf.clear(); let maxY = M.y0 + M.ch;
    const put = (c, x, y, z) => { posOf.set(c.id, {x, y}); const el = elOf(c.id);
      el.classList.toggle('down', !c.up); el.style.zIndex = z; el.style.transform = `translate(${x}px,${y}px)`; };
    st.stock.forEach((c, i) => put(c, colX(0), M.pad, 10 + i));
    const fan = lvOf(st).draw, wl = st.waste.length;
    st.waste.forEach((c, i) => { const k = Math.max(0, i - (wl - fan)); put(c, colX(1) + k*M.cw*0.24, M.pad, 100 + i); });
    st.found.forEach((p, s) => p.forEach((c, i) => put(c, colX(3+s), M.pad, 200 + i)));
    st.tab.forEach((p, j) => { const offs = tabOffsets(p); p.forEach((c, i) => { put(c, colX(j), M.y0 + offs[i], 300 + i); maxY = Math.max(maxY, M.y0 + offs[i] + M.ch); }); });
    const slots = board.querySelectorAll('.slot');
    slots[0].style.transform = `translate(${colX(0)}px,${M.pad}px)`; slots[0].textContent = st.stock.length || !st.waste.length ? '' : canRedeal(st) ? '↻' : '✕';
    slots[1].style.transform = `translate(${colX(1)}px,${M.pad}px)`;
    for (let s = 0; s < 4; s++) slots[2+s].style.transform = `translate(${colX(3+s)}px,${M.pad}px)`;
    for (let j = 0; j < 7; j++) slots[6+j].style.transform = `translate(${colX(j)}px,${M.y0}px)`;
    board.style.height = (maxY + M.pad) + 'px';
    const L = lvOf(st), ls = statsOf(st), mn = modeName(st);
    $('kb-moves').textContent = `${st.moves} træk` + (st.hints ? ` · ${st.hints} hint${st.hints > 1 ? 's' : ''}` : '') + (L.redeals >= 0 ? ` · ${Math.max(0, L.redeals - (st.passes || 0))} vendinger tilbage` : '');
    $('kb-time').textContent = fmtT(st.elapsed);
    $('kb-stats').textContent = ls.played ? `${mn}: vundet ${ls.won} af ${ls.played}` + (ls.best ? ` · bedste tid ${fmtT(ls.best)}` : '') : '';
    $('kb-undo').disabled = !hist.length;
    const canAuto = !st.won && !st.stock.length && !st.waste.length && st.tab.every(p => p.every(c => c.up));
    $('kb-auto').hidden = !canAuto || !!autoRun;
    for (const l of [1, 2, 3]) $('kb-l' + l).setAttribute('aria-pressed', String(st.level === l));
    for (const d of [1, 3]) $('kb-d' + d).setAttribute('aria-pressed', String(L.draw === d));
    $('kb-hint').disabled = st.won || !!autoRun;
    const w = $('kb-win'); w.hidden = !st.won; w.style.zIndex = 5000;
    if (st.won && !w.childElementCount){
      const h = document.createElement('h3'); h.textContent = 'Kabalen gik op!';
      const p = document.createElement('p'); p.textContent = `${mn}: ${st.moves} træk på ${fmtT(st.elapsed)}` + (st.hints ? ` med ${st.hints} hint${st.hints > 1 ? 's' : ''}.` : '.') + (ls.best === st.elapsed ? ' Ny bedste tid.' : '');
      const b = document.createElement('button'); b.className = 'btn primary'; b.type = 'button'; b.textContent = 'Ny kabale'; b.onclick = () => newGame();
      w.append(h, p, b);
    }
    if (!st.won) w.innerHTML = '';
  }

  function locate(id){
    for (const [name, piles] of [['tab', st.tab], ['found', st.found]]) for (let j = 0; j < piles.length; j++){ const i = piles[j].findIndex(c => c.id === id); if (i >= 0) return {pile:name, col:j, idx:i}; }
    let i = st.waste.findIndex(c => c.id === id); if (i >= 0) return {pile:'waste', idx:i};
    i = st.stock.findIndex(c => c.id === id); return {pile:'stock', idx:i};
  }
  const pileOf = loc => loc.pile === 'tab' ? st.tab[loc.col] : loc.pile === 'found' ? st.found[loc.col] : st[loc.pile];
  function movable(loc){
    const p = pileOf(loc), c = p[loc.idx];
    if (!c || !c.up || st.won) return false;
    if (loc.pile === 'tab') return true;
    return loc.idx === p.length - 1;
  }
  const canFound = c => fCan(st, c);
  const canTab = (c, j) => tCan(st, c, j);

  function tick(){
    if (st.won || document.hidden || !st.moves) return;
    st.elapsed += 1000; $('kb-time').textContent = fmtT(st.elapsed);
    if (st.elapsed % 5000 === 0) persist();
  }
  function afterMove(){
    st.moves++; clearHint();
    const ls = statsOf(st);
    if (!st.counted){ st.counted = true; K.played++; ls.played++; }
    if (st.found.every(p => p.length === 13)){
      st.won = true; K.won++; ls.won++;
      if (K.best == null || st.elapsed < K.best) K.best = st.elapsed;
      if (ls.best == null || st.elapsed < ls.best) ls.best = st.elapsed;
    }
    persist(); render();
  }
  function moveCards(loc, n, dest){
    snap();
    applyS(st, {kind:'move', from:loc, n, to:dest});
    afterMove();
  }
  function drawCards(){
    if (st.won) return;
    if (!st.stock.length && !st.waste.length) return;
    if (!st.stock.length && !canRedeal(st)){ clearHint(); $('kb-msg').textContent = `Bunken må ikke vendes om flere gange på ${lvOf(st).name}.`; return; }
    snap(); drawS(st); afterMove();
  }

  // ---------- Hint ----------
  const cardName = c => `${RK[c.r]}${SU[c.s]}`;
  function clearHint(){
    clearTimeout(hintTimer); hintTimer = null;
    board.querySelectorAll('.hint').forEach(el => el.classList.remove('hint'));
    $('kb-msg').textContent = '';
  }
  function showHint(){
    if (!st || st.won || autoRun) return;
    clearHint();
    const m = findMove(st), msg = $('kb-msg');
    if (!m){ msg.textContent = 'Der er ingen gode træk tilbage. Prøv Fortryd, eller start en ny kabale.'; return; }
    st.hints = (st.hints || 0) + 1; persist(); render();
    const els = [];
    if (m.kind === 'draw'){
      els.push(st.stock.length ? elOf(st.stock[st.stock.length-1].id) : board.querySelector('.slot.stock'));
      msg.textContent = st.stock.length ? 'Vend kort fra bunken.' : 'Vend bunken om, og gå den igennem igen.';
    } else {
      const src = pileOf(m.from), cards = src.slice(src.length - m.n), dst = m.to.pile === 'found' ? st.found[m.to.col] : st.tab[m.to.col], top = dst[dst.length-1];
      cards.forEach(c => els.push(elOf(c.id)));
      els.push(top ? elOf(top.id) : board.querySelector(m.to.pile === 'found' ? `.slot.f${m.to.col}` : `.slot.t${m.to.col}`));
      msg.textContent = `Flyt ${cardName(cards[0])} ` + (m.to.pile === 'found' ? 'op på grundbunken.' : top ? `over på ${cardName(top)}.` : 'til den tomme plads.');
    }
    els.forEach(el => { el.classList.remove('hint'); void el.offsetWidth; el.classList.add('hint'); });
    hintTimer = setTimeout(() => board.querySelectorAll('.hint').forEach(el => el.classList.remove('hint')), 2100);
  }
  function bestTarget(loc){
    const src = pileOf(loc), c = src[loc.idx], n = src.length - loc.idx;
    if (n === 1 && loc.pile !== 'found' && canFound(c)) return {pile:'found', col:c.s};
    const cols = [...Array(7).keys()].filter(j => !(loc.pile === 'tab' && j === loc.col));
    const full = cols.find(j => st.tab[j].length && canTab(c, j)); if (full != null) return {pile:'tab', col:full};
    if (!(loc.pile === 'tab' && loc.idx === 0)){ const empty = cols.find(j => !st.tab[j].length && canTab(c, j)); if (empty != null) return {pile:'tab', col:empty}; }
    return null;
  }
  function nope(id){ const el = elOf(id); el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope'); }

  board.addEventListener('pointerdown', e => {
    if (!st || autoRun) return;
    const el = e.target.closest('.pc');
    if (!el){ if (e.target.closest('.slot.stock')) drawCards(); return; }
    const loc = locate(+el.dataset.id);
    if (loc.pile === 'stock'){ drawCards(); return; }
    if (!movable(loc)) return;
    const src = pileOf(loc), ids = src.slice(loc.idx).map(c => c.id);
    drag = {loc, ids, sx:e.clientX, sy:e.clientY, moved:false, pid:e.pointerId};
    try { board.setPointerCapture(e.pointerId); } catch(err){}
    e.preventDefault();
  });
  board.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true; drag.dx = dx; drag.dy = dy;
    drag.ids.forEach((id, k) => { const el = elOf(id), p = posOf.get(id); el.classList.add('drag'); el.style.zIndex = 4000 + k; el.style.transform = `translate(${p.x+dx}px,${p.y+dy}px)`; });
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag; drag = null;
    d.ids.forEach(id => elOf(id).classList.remove('drag'));
    if (!d.moved){
      const t = bestTarget(d.loc);
      if (t) moveCards(d.loc, d.ids.length, t); else nope(d.ids[0]);
      return;
    }
    const p = posOf.get(d.ids[0]), cx = p.x + d.dx + M.cw/2, cy = p.y + d.dy + M.ch/2;
    const col = Math.max(0, Math.min(6, Math.floor((cx - M.pad + M.gap/2) / (M.cw + M.gap))));
    const c = pileOf(d.loc)[d.loc.idx];
    let t = null;
    if (cy < M.y0 - M.gap/2){ if (col >= 3 && d.ids.length === 1 && d.loc.pile !== 'found' && canFound(c)) t = {pile:'found', col:c.s}; }
    else if (!(d.loc.pile === 'tab' && d.loc.col === col) && canTab(c, col)) t = {pile:'tab', col};
    if (t) moveCards(d.loc, d.ids.length, t); else render();
  };
  board.addEventListener('pointerup', endDrag);
  board.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.pid){ drag.ids.forEach(id => elOf(id).classList.remove('drag')); drag = null; render(); } });

  function autoFinish(){
    if (autoRun) return; snap();
    autoRun = setInterval(() => {
      const j = st.tab.findIndex(p => p.length && canFound(p[p.length-1]));
      if (j < 0){ clearInterval(autoRun); autoRun = null; render(); return; }
      const c = st.tab[j].pop(); st.found[c.s].push(c);
      if (st.found.every(p => p.length === 13)){ clearInterval(autoRun); autoRun = null; st.moves--; afterMove(); return; }
      render();
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 10 : 90);
  }
  function newGame(){
    if (autoRun){ clearInterval(autoRun); autoRun = null; }
    st = dealFor(K.level, K.draw); hist = []; clearHint(); persist(); build(); layout();
  }
  function setMode(l, d){
    if (st && st.level === l && lvOf(st).draw === d) return;
    if (st && st.moves > 0 && !st.won && !confirm(`Start en ny kabale på ${modeName({level:l, draw:d})}? Det spil, du er i gang med, bliver ikke gemt.`)) return;
    K.level = l; K.draw = d; save(); newGame();
  }
  $('kb-new').onclick = () => newGame();
  $('kb-undo').onclick = () => {
    if (!hist.length || autoRun) return;
    const wasWon = st.won, hints = st.hints || 0; st = JSON.parse(hist.pop()); st.hints = hints;
    if (wasWon && !st.won){ K.won = Math.max(0, K.won-1); const ls = statsOf(st); ls.won = Math.max(0, ls.won-1); }
    clearHint(); persist(); render();
  };
  $('kb-auto').onclick = () => autoFinish();
  $('kb-hint').onclick = () => showHint();
  for (const l of [1, 2, 3]) $('kb-l' + l).onclick = () => setMode(l, st ? lvOf(st).draw : K.draw);
  for (const d of [1, 3]) $('kb-d' + d).onclick = () => setMode(st ? st.level : K.level, d);

  function open(){
    if (!st){
      const g = store.kabaleGame;
      if (g && g.tab && g.tab.length === 7 && !g.won){
        st = g;
        if (st.draw == null){ const [l, d] = OLD[st.level] || OLD[1]; st.level = l; st.draw = d; }
        if (!LV[st.level]) st.level = 1;
        if (st.passes == null) st.passes = 0;
      } else st = dealFor(K.level, K.draw);
      hist = [];
      build();
    }
    layout();
    if (!clock) clock = setInterval(tick, 1000);
  }
  function status(){
    const g = store.kabaleGame, going = g && g.moves > 0 && !g.won;
    const txt = K.played ? `Vundet ${K.won} af ${K.played}` + (K.best ? ` · bedste ${fmtT(K.best)}` : '') : 'Ikke spillet endnu';
    return {cls: going ? 'going' : K.won ? 'done' : '', txt: going ? `I gang · ${g.draw == null ? (LV[g.level] || LV[1]).name : modeName(g)} · ${g.moves} træk` : txt, play: going ? 'Fortsæt' : 'Spil'};
  }
  open();
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layout, 120); });
  return {status};
})();
