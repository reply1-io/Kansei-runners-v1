// Keeping progress safe beyond this browser's own save (js/state.js):
//  - backup codes: your whole game as text, to keep somewhere or load on another phone or browser
//  - cloud save: when the game runs as a Claude artifact, a private copy tied to your account
import { MODELS, COMPONENTS, UPGRADES } from './data.js';
import { state, newState, refreshListings, adoptState, persist, onSaved, wasFresh, clamp } from './state.js';
import { cleanLook } from './character.js';

// ---------- backup codes ----------
const PREFIX = 'KR1.';

export function makeCode() {
  const { listings, log, ...keep } = state; // the ads and the bank log aren't worth the length
  const bytes = new TextEncoder().encode(JSON.stringify(keep));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return PREFIX + btoa(s);
}

// Codes can come from anyone, so nothing is trusted: the game is rebuilt from known values only.
// Returns a full game state, or null if it isn't a usable code.
export function readCode(text) {
  try {
    const t = String(text).replace(/\s+/g, '');
    if (!t.startsWith(PREFIX) || t.length > 200000) return null;
    const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.slice(PREFIX.length)), (c) => c.charCodeAt(0))));
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.cars) || !Number.isFinite(raw.money)) return null;
    const num = (v, d = 0, lo = -1e9, hi = 1e9) => (Number.isFinite(v) ? clamp(v, lo, hi) : d);
    const id = (v) => (/^[a-z0-9]{1,20}$/i.test(v) ? v : null);
    const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : null);
    const s = newState();
    s.gameId = id(raw.gameId) || s.gameId;
    s.money = num(raw.money); s.day = Math.round(num(raw.day, 1, 1));
    for (const k of Object.keys(s.stats)) s.stats[k] = num(raw.stats?.[k]);
    s.character = cleanLook(raw.character);
    for (const [k, v] of Object.entries(raw.records || {})) if (/^[\w-]+:[\w-]+$/.test(k) && Number.isFinite(v) && v > 0) s.records[k] = v;
    for (const c of raw.cars.slice(0, 3)) {
      const model = MODELS.find((m) => m.id === c?.modelId);
      if (!model || !id(c.id)) return null;
      const car = { id: c.id, modelId: model.id, year: Math.round(num(c.year, 1990, 1900, 2100)), miles: num(c.miles, 100000, 0), color: hex(c.color) || '#c8ccd2', cond: {}, problems: {}, upgrades: {} };
      if (hex(c.wheelColor)) car.wheelColor = c.wheelColor;
      for (const k of COMPONENTS) {
        car.cond[k.id] = num(c.cond?.[k.id], 50, 0, 100);
        if (k.problems.includes(c.problems?.[k.id])) car.problems[k.id] = c.problems[k.id];
      }
      for (const u of UPGRADES) car.upgrades[u.id] = Math.round(num(c.upgrades?.[u.id], 0, 0, u.max));
      s.cars.push(car);
    }
    s.activeCarId = s.cars.find((c) => c.id === raw.activeCarId)?.id || s.cars[0]?.id || null;
    for (const p of Array.isArray(raw.inventory) ? raw.inventory.slice(0, 200) : []) {
      const list = p?.kind === 'repair' ? COMPONENTS : p?.kind === 'mod' ? UPGRADES : [];
      const def = list.find((x) => x.id === p.target);
      if (!def || !id(p.id) || !s.cars.some((c) => c.id === p.carId)) continue;
      const it = { id: p.id, carId: p.carId, kind: p.kind, target: def.id, price: num(p.price, 0, 0) };
      if (p.kind === 'mod') it.level = Math.round(num(p.level, 1, 1, def.max));
      s.inventory.push(it);
    }
    return s;
  } catch { return null; }
}

export function loadCode(text) {
  const s = readCode(text);
  if (!s) return false;
  adoptState(s); refreshListings(); persist(true);
  return true;
}

// ---------- cloud save ----------
// Only where the page offers one (window.claude); everywhere else this quietly does nothing.
export const cloud = { status: 'off' }; // off | on | error
let docs = null, busy = false, dirty = false, timer = 0, ready = false;
const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error('timeout')), ms); })]);

// canSwap(): false while you're driving or answering a question. onSwap(): the state was replaced.
export async function startCloud({ canSwap, onSwap }) {
  if (typeof window.claude?.use !== 'function') return;
  try {
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    const uid = db && user && await user.id();
    if (!uid) return;
    docs = { main: db.doc(`data/users/${uid}/game`), prev: db.doc(`data/users/${uid}/previous`) };
  } catch { return; }
  let pulling = false;
  const pull = async () => {
    if (pulling) return;
    pulling = true;
    try {
      const snap = await timeout(docs.main.get(), 15000);
      const c = snap.exists ? snap.data() : null;
      if (!c && snap.metadata?.fromCache) throw new Error('offline'); // unknown, not empty
      if (c) {
        while (!canSwap()) await new Promise((r) => { setTimeout(r, 500); });
        const same = c.gameId === state.gameId;
        // A newer save wins. A game only just started here never beats one you were already playing.
        if ((wasFresh() && !same) || c.savedAt > (state.savedAt || 0)) {
          const s = JSON.parse(c.json);
          if (Array.isArray(s.cars) && Number.isFinite(s.money)) { adoptState(s); persist(false); onSwap(); }
        } else if (!same) await docs.prev.set({ json: c.json, savedAt: c.savedAt, gameId: c.gameId }); // keep the older game
      }
      ready = true; cloud.status = 'on';
      if (!c || (state.savedAt || 0) > c.savedAt) queue(0);
    } catch { cloud.status = 'error'; if (!ready) setTimeout(pull, 20000); }
    pulling = false;
  };
  onSaved(() => queue(1200));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (dirty) queue(0); } else pull(); });
  await pull();
}

function queue(ms) {
  dirty = true;
  if (!ready) return; // never write before the first read has answered
  clearTimeout(timer); timer = setTimeout(push, ms);
}
async function push() {
  if (busy || !dirty) return;
  busy = true; dirty = false;
  try {
    await timeout(docs.main.set({ json: JSON.stringify(state), savedAt: state.savedAt || 0, gameId: state.gameId }), 15000);
    cloud.status = 'on';
  } catch { cloud.status = 'error'; dirty = true; }
  busy = false;
  if (dirty) { clearTimeout(timer); timer = setTimeout(push, cloud.status === 'error' ? 20000 : 1200); }
}
