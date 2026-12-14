// Fælles for alle sider: gem/hent i localStorage og små hjælpefunktioner.
// Alle sider deler samme gemte data, så statistik og spil i gang følger med fra side til side.
const $ = id => document.getElementById(id);

const KEY = 'landejagt:v1';
function load(){ try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch(e){ return {}; } }
function save(){ try { localStorage.setItem(KEY, JSON.stringify(store)); } catch(e){} }
const store = Object.assign({game:'shape', daily:{}, stats:{}}, load());

// Dagens nummer: 0 = 1. januar 2026
function dayNumber(){ const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026,0,1)) / 864e5); }
// Tid til midnat som "tt:mm:ss" (null, når det er midnat)
function untilMidnight(){
  const d = new Date(), m = new Date(d); m.setHours(24,0,0,0); const s = Math.max(0, Math.floor((m-d)/1000));
  if (s === 0) return null;
  return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
}
