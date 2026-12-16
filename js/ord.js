// Ordjagt: dansk ordleg med fem bogstaver. Kører på ordjagt.html. Forsiden bruger kun Ordjagt.status().
const Ordjagt = (() => {
  const ROWS = 6, LEN = 5;
  if (!store.ordjagt) store.ordjagt = {mode:'daily', daily:null, free:null, stats:{played:0, won:0, streak:0, best:0, lastDay:null, dist:[0,0,0,0,0,0,0]}};
  const O = store.ordjagt;
  const isWon = g => g.guesses[g.guesses.length-1] === g.answer;
  const isOver = g => isWon(g) || g.guesses.length >= ROWS;
  const streakNow = () => { const s = O.stats; return s.lastDay !== null && s.lastDay >= dayNumber()-1 ? s.streak : 0; };

  function status(){
    const d = O.daily, streak = streakNow(), st = streak > 1 ? ` · stime ${streak}` : '';
    if (!d || d.day !== dayNumber() || !d.guesses.length) return {cls:'', txt:'Ikke spillet i dag' + st, play:'Spil'};
    const n = d.guesses.length;
    if (isWon(d)) return {cls:'done', txt:`Løst på ${n} gæt` + st, play:'Se igen'};
    if (isOver(d)) return {cls:'lost', txt:'Ikke løst i dag', play:'Se igen'};
    return {cls:'going', txt:`I gang · ${n} gæt`, play:'Fortsæt'};
  }

  // Uden spilleplade (forsiden) er der kun brug for status.
  const gridEl = $('oj-grid');
  if (!gridEl) return {status};

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FLIP = reduced ? 0 : 250 * (LEN - 1) + 500;   // tid til hele rækken er vendt

  // Dagens ord: alle løsningsord blandes i en fast rækkefølge, og dag nr. N tager ord nr. N.
  const ORDER = (() => {
    let seed = 20260101;
    const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const a = ORD_SVAR.slice().sort();
    for (let i = a.length-1; i > 0; i--){ const j = Math.floor(rnd()*(i+1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  })();
  const dailyWord = day => ORDER[((day % ORDER.length) + ORDER.length) % ORDER.length];

  // Farver for et gæt. Dobbelte bogstaver tælles rigtigt: et bogstav bliver kun gult, hvis der er et tilbage i ordet.
  function score(guess, answer){
    const res = Array(LEN).fill('absent'), left = {};
    for (let i = 0; i < LEN; i++){
      if (guess[i] === answer[i]) res[i] = 'correct';
      else left[answer[i]] = (left[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < LEN; i++){
      if (res[i] !== 'correct' && left[guess[i]] > 0){ res[i] = 'present'; left[guess[i]]--; }
    }
    return res;
  }

  let game = null, typing = '', busy = false, tick = null, msgTimer = null;
  const tiles = [], rows = [], keys = new Map();

  // ---------- opbygning ----------
  for (let r = 0; r < ROWS; r++){
    const row = document.createElement('div'); row.className = 'oj-row'; rows.push(row); tiles.push([]);
    for (let i = 0; i < LEN; i++){
      const t = document.createElement('div'); t.className = 'oj-t'; t.style.setProperty('--i', i); t.setAttribute('aria-hidden', 'true');
      row.append(t); tiles[r].push(t);
    }
    gridEl.append(row);
  }
  const LAYOUT = ['qwertyuiopå', 'asdfghjklæø', '⏎zxcvbnm⌫'];
  for (const line of LAYOUT){
    const row = document.createElement('div'); row.className = 'kbd-row';
    for (const ch of line){
      const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1;
      if (ch === '⏎'){ b.textContent = 'Gæt'; b.className = 'wide'; b.onclick = submit; }
      else if (ch === '⌫'){ b.textContent = '⌫'; b.className = 'wide'; b.setAttribute('aria-label', 'Slet'); b.onclick = back; }
      else { b.textContent = ch; b.onclick = () => type(ch); keys.set(ch, b); }
      b.addEventListener('mousedown', e => e.preventDefault());   // tasterne tager ikke fokus, så Enter på det rigtige tastatur virker
      row.append(b);
    }
    $('oj-kbd').append(row);
  }

  // ---------- tegning ----------
  function paint(revealRow = -1){
    const g = game.guesses;
    for (let r = 0; r < ROWS; r++){
      const word = r < g.length ? g[r] : r === g.length ? typing : '';
      const res = r < g.length ? score(word, game.answer) : null;
      for (let i = 0; i < LEN; i++){
        const t = tiles[r][i], ch = word[i] || '';
        t.textContent = ch;
        t.className = 'oj-t' + (ch ? ' filled' : '') + (res ? ' ' + res[i] : '') + (r === revealRow ? ' flip' : '');
      }
      const NAME = {correct:'rigtig plads', present:'med, forkert plads', absent:'ikke med'};
      rows[r].setAttribute('aria-label', res ? `Gæt ${r+1}: ${word.toUpperCase()}. ` + [...word].map((c, i) => `${c.toUpperCase()} ${NAME[res[i]]}`).join(', ')
        : r === g.length && typing ? `Gæt ${r+1}: ${typing.toUpperCase()}` : `Gæt ${r+1}: tom`);
      rows[r].setAttribute('role', 'img');
    }
    // Tastaturet viser det bedste, vi ved om hvert bogstav. Mens en række vendes, venter tastaturet.
    const best = new Map(), RANK = {absent:1, present:2, correct:3};
    g.slice(0, revealRow < 0 ? g.length : revealRow).forEach(w => score(w, game.answer).forEach((s, i) => {
      if ((RANK[best.get(w[i])] || 0) < RANK[s]) best.set(w[i], s); }));
    for (const [ch, b] of keys){ b.className = best.get(ch) || ''; b.setAttribute('aria-label', ch.toUpperCase() + (best.has(ch) ? ', ' + {correct:'rigtig plads', present:'med i ordet', absent:'ikke med'}[best.get(ch)] : '')); }

    $('oj-no').textContent = game.mode === 'daily' ? `Nr. ${game.day+1} · ${new Date().toLocaleDateString('da-DK', {day:'numeric', month:'long'})}` : 'Fri leg';
    $('oj-tries').textContent = `${g.length}/${ROWS} gæt`;
    $('m-daily').setAttribute('aria-pressed', String(game.mode === 'daily'));
    $('m-free').setAttribute('aria-pressed', String(game.mode === 'free'));
  }
  function say(text, ms = 1600){
    clearTimeout(msgTimer); $('oj-msg').textContent = text;
    if (ms) msgTimer = setTimeout(() => $('oj-msg').textContent = '', ms);
  }
  function shake(){ const row = rows[game.guesses.length]; row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }

  // ---------- input ----------
  function type(ch){
    if (busy || isOver(game) || typing.length >= LEN) return;
    typing += ch; paint();
    const t = tiles[game.guesses.length][typing.length-1]; t.classList.add('pop');
  }
  function back(){ if (busy || isOver(game) || !typing) return; typing = typing.slice(0, -1); paint(); }
  function submit(){
    if (busy || isOver(game)) return;
    if (typing.length < LEN){ say('For få bogstaver'); shake(); return; }
    if (!ORD_GYLDIGE.has(typing)){ say('Ikke i ordlisten'); shake(); return; }
    game.guesses.push(typing); typing = ''; busy = true;
    const r = game.guesses.length - 1, over = isOver(game);
    if (over && game.mode === 'daily' && !game.counted){ recordDaily(); game.counted = true; }
    save(); paint(r);
    setTimeout(() => {
      busy = false; paint();
      if (!over) return;
      if (isWon(game)){
        if (!reduced) rows[r].classList.add('win');
        say(['Genialt!', 'Fantastisk!', 'Flot!', 'Godt gået!', 'Pyha!', 'Lige i sidste ende!'][r], 2200);
      } else say(game.answer.toUpperCase(), 0);
      setTimeout(showResult, reduced ? 0 : 900);
    }, FLIP);
  }
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target.tagName;
    if (e.key === 'Enter'){ if (tag === 'BUTTON' || tag === 'A') return; e.preventDefault(); submit(); }
    else if (e.key === 'Backspace'){ e.preventDefault(); back(); }
    else if (/^[a-zæøå]$/i.test(e.key)){ type(e.key.toLowerCase()); }
  });

  // ---------- spil ----------
  function newDaily(){ const day = dayNumber(); return {mode:'daily', day, answer:dailyWord(day), guesses:[]}; }
  function newFree(prev){ let w; do w = ORD_SVAR[Math.floor(Math.random()*ORD_SVAR.length)]; while (w === prev && ORD_SVAR.length > 1); return {mode:'free', answer:w, guesses:[]}; }
  function start(g){
    game = g; typing = ''; busy = false; O.mode = g.mode; O[g.mode] = g; save();
    clearInterval(tick); $('result').hidden = true; $('oj-msg').textContent = '';
    rows.forEach(r => r.classList.remove('win', 'shake'));
    paint();
    if (isOver(game)) showResult();
    if (!$('stats').hidden) renderStats();
  }
  function setMode(mode){
    if (mode === 'daily') start(O.daily && O.daily.day === dayNumber() ? O.daily : newDaily());
    else start(O.free && !isOver(O.free) ? O.free : newFree(O.free && O.free.answer));
  }
  $('m-daily').onclick = () => setMode('daily');
  $('m-free').onclick = () => setMode('free');

  // ---------- resultat ----------
  function showResult(){
    const box = $('result'), won = isWon(game), n = game.guesses.length;
    box.hidden = false; box.className = 'result' + (won ? ' won' : ''); box.innerHTML = '';
    const h = document.createElement('h2'), em = document.createElement('em'), p = document.createElement('p');
    em.textContent = game.answer.toUpperCase();
    h.append(won ? 'Rigtigt, ordet var ' : 'Ordet var ', em, '.');
    p.textContent = won ? (n === 1 ? 'I første forsøg. Imponerende.' : `Du fandt det på ${n} forsøg.`) : 'Bedre held næste gang.';
    const look = document.createElement('p'); look.className = 'oj-word';
    const a = document.createElement('a'); a.href = 'https://ordnet.dk/ddo/ordbog?query=' + encodeURIComponent(game.answer); a.target = '_blank'; a.rel = 'noopener';
    a.textContent = `Slå „${game.answer}“ op i Den Danske Ordbog`; look.append(a);
    const act = document.createElement('div'); act.className = 'actions';
    const share = document.createElement('button'); share.className = 'btn primary'; share.type = 'button'; share.textContent = 'Kopiér resultat';
    share.onclick = () => copyResult(share); act.append(share);
    if (game.mode === 'free'){
      const next = document.createElement('button'); next.className = 'btn'; next.type = 'button'; next.textContent = 'Nyt ord';
      next.onclick = () => start(newFree(game.answer)); act.append(next);
    } else {
      const free = document.createElement('button'); free.className = 'btn'; free.type = 'button'; free.textContent = 'Spil fri leg';
      free.onclick = () => setMode('free');
      const cd = document.createElement('span'); cd.className = 'countdown';
      const upd = () => { const t = untilMidnight(); if (!t){ start(newDaily()); return; } cd.textContent = `Nyt ord om ${t}`; };
      act.append(free, cd); upd(); clearInterval(tick); tick = setInterval(upd, 1000);
    }
    box.append(h, p, look, act);
  }
  function shareText(){
    const E = {correct:'🟩', present:'🟨', absent:'⬜'}, won = isWon(game);
    const tag = game.mode === 'daily' ? '#' + (game.day+1) : '(fri leg)';
    return [`Landejagt · Ordjagt ${tag} ${won ? game.guesses.length : 'X'}/${ROWS}`,
      ...game.guesses.map(w => score(w, game.answer).map(s => E[s]).join(''))].join('\n');
  }
  function copyResult(btn){
    const text = shareText();
    const done = () => { btn.textContent = 'Kopieret'; setTimeout(() => btn.textContent = 'Kopiér resultat', 1800); };
    const fallback = () => { const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch(e){ btn.textContent = 'Markér og kopiér selv'; } ta.remove(); };
    try { navigator.clipboard.writeText(text).then(done, fallback); } catch(e){ fallback(); }
  }

  // ---------- statistik ----------
  function recordDaily(){
    const s = O.stats, won = isWon(game);
    s.played++; s.dist[won ? game.guesses.length-1 : 6]++;
    if (won){ s.won++; s.streak = (s.lastDay === game.day-1 ? s.streak : 0) + 1; s.best = Math.max(s.best, s.streak); s.lastDay = game.day; }
    else { s.streak = 0; s.lastDay = null; }
  }
  function renderStats(){
    const s = O.stats, el = $('stats'); el.innerHTML = '';
    const h = document.createElement('h2'); h.textContent = 'Ordjagt: dagens ord';
    const nums = document.createElement('div'); nums.className = 'nums';
    [[s.played,'Spillet'],[s.played ? Math.round(100*s.won/s.played)+'%' : '–','Vundet'],[streakNow(),'Stime'],[s.best,'Bedste stime']].forEach(([v,l]) => {
      const d = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span'); b.textContent = v; sp.textContent = l; d.append(b, sp); nums.append(d); });
    const dist = document.createElement('div'); dist.className = 'dist';
    const mx = Math.max(1, ...s.dist), d = O.daily;
    const cur = d && d.day === dayNumber() && isOver(d) ? (isWon(d) ? d.guesses.length-1 : 6) : -1;
    s.dist.forEach((v, i) => { const l = document.createElement('span'); l.textContent = i < 6 ? String(i+1) : 'X'; const bar = document.createElement('i');
      bar.style.width = Math.max(8, 100*v/mx) + '%'; bar.textContent = v; if (i === cur) bar.className = 'cur'; dist.append(l, bar); });
    el.append(h, nums, dist);
  }
  $('stats-btn').onclick = () => { const el = $('stats'), open = el.hidden; if (open) renderStats(); el.hidden = !open; $('stats-btn').setAttribute('aria-expanded', String(open)); };

  // Kommer man tilbage til fanen efter midnat, er der et nyt dagens ord.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && game.mode === 'daily' && game.day !== dayNumber() && !busy) start(newDaily());
  });

  setMode(O.mode === 'free' ? 'free' : 'daily');
  return {status};
})();
