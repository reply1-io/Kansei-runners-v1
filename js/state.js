// Game state, car generation, performance math, economy and save/load.
import {
  START_MONEY, MODELS, COMPONENTS, UPGRADES, SELLERS, SELLER_NOTES, COLORS,
  PROBLEM_THRESHOLD, DEAD_THRESHOLD,
} from './data.js';

const SAVE_KEY = 'kansei-runners-save-v1';

export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const uid = () => Math.random().toString(36).slice(2, 10);
export const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');

export const modelOf = (car) => MODELS.find((m) => m.id === car.modelId);
export const carName = (car) => `${car.year} ${modelOf(car).name}`;

export function newState() {
  return {
    gameId: uid(), // which playthrough this is
    savedAt: 0,    // when it last changed
    money: START_MONEY,
    day: 1,
    cars: [],
    activeCarId: null,
    listings: [],
    inventory: [], // parts bought but not yet installed: { id, carId, kind: 'repair'|'mod', target, price }
    log: [],
    stats: { races: 0, wins: 0, earned: 0, spent: 0 },
    character: null, // your driver's look (see js/character.js); null until the creator has been shown
    records: {}, // best times per race+difficulty, e.g. { 'pass:hard': 118.4 }
  };
}

export let state = newState();

// Every action saves right away. Two copies are kept: the save itself, and the last one that loaded
// fine, in case the main one is ever damaged.
const BACKUP_KEY = 'kansei-runners-save-backup', BROKEN_KEY = 'kansei-runners-save-broken';
let fresh = false, saveOk = true;
const listeners = [];
export const onSaved = (fn) => { listeners.push(fn); };
export const canSave = () => saveOk;     // false when this browser won't keep anything
export const wasFresh = () => fresh;     // true when this visit began without a save
export const adoptState = (s) => { state = Object.assign(newState(), s); fresh = false; };

// Writes the save. played: something happened in the game, so this is now the newest version of it.
export function persist(played) {
  if (played) state.savedAt = Math.max(Date.now(), (state.savedAt || 0) + 1);
  const json = JSON.stringify(state);
  try {
    localStorage.setItem(SAVE_KEY, json);
    saveOk = localStorage.getItem(SAVE_KEY) === json;
  } catch (e) { saveOk = false; }
  if (played) for (const fn of listeners) fn();
}
export const save = () => persist(true);

function readSave(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    const s = Object.assign(newState(), JSON.parse(raw));
    if (!Array.isArray(s.cars) || !Array.isArray(s.listings) || !Number.isFinite(s.money)) throw new Error('damaged save');
    // Older saves had made-up car names; swap them for the closest real car.
    const OLD = { volvo242: 'mb190e', camra: 'mb190e', accordo: 'mb190e', civix: 'e30', roadstar: 'e30', kaze86: 'e30', s13: 's180sx', fc: 'supra', s14: 's180sx', wrx: 'r32', evo: 'r32', supremo: 'supra' };
    for (const car of s.cars) if (!MODELS.some((m) => m.id === car.modelId)) car.modelId = OLD[car.modelId] || 'e30';
    return s;
  } catch (e) {
    try { localStorage.setItem(BROKEN_KEY, raw); } catch (e2) { /* full */ }
    return null;
  }
}

export function load() {
  try {
    const s = readSave(SAVE_KEY) || readSave(BACKUP_KEY);
    if (s) {
      state = s;
      if (!s.listings.length || s.listings.some((l) => !MODELS.some((m) => m.id === l.car?.modelId))) refreshListings();
      try { localStorage.setItem(BACKUP_KEY, JSON.stringify(state)); } catch (e) { /* full */ }
      return true;
    }
  } catch (e) { /* storage blocked */ }
  state = newState();
  fresh = true;
  return false;
}

export function resetGame() {
  state = newState();
  refreshListings();
  save();
}

export function addLog(msg) {
  state.log.unshift({ day: state.day, msg });
  state.log = state.log.slice(0, 40);
}

// ---------- Cars ----------

function problemFor(compId) {
  return pick(COMPONENTS.find((c) => c.id === compId).problems);
}

export function generateCar(model, badChance = 0.3) {
  const cond = {};
  const problems = {};
  // Each component: mostly worn, with a decent chance of a major problem.
  for (const c of COMPONENTS) {
    const bad = Math.random() < badChance;
    cond[c.id] = bad ? randInt(5, PROBLEM_THRESHOLD - 1) : randInt(45, 95);
    if (cond[c.id] < PROBLEM_THRESHOLD) problems[c.id] = problemFor(c.id);
  }
  const upgrades = {};
  for (const u of UPGRADES) upgrades[u.id] = 0;
  // Occasionally a previous owner left some mods on it.
  if (Math.random() < 0.25) upgrades.intake = 1;
  if (Math.random() < 0.12) upgrades.tires = 1;
  if (Math.random() < 0.08) upgrades.coilovers = 1;
  return {
    id: uid(),
    modelId: model.id,
    year: randInt(model.years[0], model.years[1]),
    color: pick(model.colors || COLORS),
    miles: randInt(90, 260) * 1000,
    cond, problems, upgrades,
  };
}

export function avgCondition(car) {
  let s = 0;
  for (const c of COMPONENTS) s += car.cond[c.id] * c.weightInValue;
  return s;
}

function upgradeValue(car) {
  let v = 0;
  for (const u of UPGRADES) for (let i = 0; i < (car.upgrades[u.id] || 0); i++) v += u.cost[i];
  return v;
}

// Market value: condition matters a lot, major problems crater the price.
export function carValue(car) {
  const m = modelOf(car);
  const condFactor = 0.25 + 0.85 * Math.pow(avgCondition(car) / 100, 1.3);
  const nProblems = Object.keys(car.problems).length;
  const problemFactor = Math.pow(0.82, nProblems);
  const mileFactor = clamp(1.15 - car.miles / 400000, 0.6, 1.1);
  return m.price * condFactor * problemFactor * mileFactor + upgradeValue(car) * 0.45;
}

export function repairCost(car, compId) {
  // A replacement part costs the same no matter how worn the old one is; pricier cars have pricier parts.
  const comp = COMPONENTS.find((c) => c.id === compId);
  return Math.round(comp.repair * modelOf(car).parts / 10) * 10;
}

export function upgradeCost(car, upId) {
  const u = UPGRADES.find((x) => x.id === upId);
  const lvl = car.upgrades[upId] || 0; // (older saves predate some mods)
  if (lvl >= u.max) return null;
  return Math.round(u.cost[lvl] * (0.6 + 0.4 * modelOf(car).parts) / 10) * 10;
}

// What the ad says: factory numbers, which don't reveal the car's actual condition.
export function factorySpecs(model) {
  const driveGrip = { AWD: 1.08, FWD: 1.0, RWD: 0.97 }[model.drive];
  return { hp: model.hp, weight: model.weight, handling: Math.round(driveGrip * 100), drive: model.drive };
}

export function canRun(car) {
  if (car.cond.engine < DEAD_THRESHOLD) return 'Engine is dead — it won\'t start.';
  if (car.cond.trans < DEAD_THRESHOLD) return 'Transmission is shot — it won\'t move.';
  return null;
}

// Derived performance numbers used by the race sim and shown in the garage.
export function performance(car) {
  const m = modelOf(car);
  const u = car.upgrades;
  const c = car.cond;
  const engineHealth = c.engine < DEAD_THRESHOLD ? 0 : 0.55 + 0.45 * (c.engine / 100);
  const hp = m.hp * (1 + 0.08 * u.intake + 0.10 * u.ecu + 0.25 * u.turbo) * engineHealth;
  const weight = m.weight * (1 - 0.05 * u.weight) * (c.body < PROBLEM_THRESHOLD ? 1.03 : 1);
  const transFactor = 0.6 + 0.4 * (c.trans / 100);
  const driveGrip = { AWD: 1.08, FWD: 1.0, RWD: 0.97 }[m.drive];
  const grip = driveGrip
    * (0.72 + 0.28 * c.tires / 100) * (1 + 0.08 * u.tires)
    * (0.85 + 0.15 * c.susp / 100) * (1 + 0.05 * u.coilovers);
  const brake = (0.55 + 0.45 * c.brakes / 100) * (1 + 0.2 * u.bbk);
  const pw = hp / weight;
  const launch = m.drive === 'AWD' ? 1.1 : m.drive === 'FWD' ? 0.95 : 1;
  const stats = {
    handling: Math.round(grip * 100),
    hp: Math.round(hp),
    weight: Math.round(weight),
    drive: m.drive,
    topSpeed: 350 + 2400 * pw,              // px/s
    accel: 1800 * pw * transFactor * launch, // px/s^2
    grip,
    brake,
    turn: 2.5 * (1 + 0.06 * u.coilovers) * (0.9 + 0.1 * c.susp / 100),
  };
  // Performance index for comparing cars at a glance.
  stats.pi = Math.round(pw * 1000 * 0.9 + grip * 40 + brake * 10);
  stats.cls = stats.pi < 130 ? 'D' : stats.pi < 160 ? 'C' : stats.pi < 200 ? 'B' : stats.pi < 250 ? 'A' : 'S';
  return stats;
}

// Apply wear from a race; returns list of human-readable changes.
export function applyWear(car, wear) {
  const report = [];
  for (const c of COMPONENTS) {
    const amt = Math.round(wear[c.id] || 0);
    if (amt <= 0) continue;
    const before = car.cond[c.id];
    car.cond[c.id] = clamp(before - amt, 0, 100);
    report.push({ comp: c.name, amt });
    if (car.cond[c.id] < PROBLEM_THRESHOLD && !car.problems[c.id]) {
      car.problems[c.id] = problemFor(c.id);
      report.push({ comp: c.name, problem: car.problems[c.id] });
    }
  }
  car.miles += randInt(8, 25);
  return report;
}

export function repair(car, compId) {
  car.cond[compId] = 100;
  delete car.problems[compId];
}

// ---------- Marketplace ----------

export function refreshListings() {
  const listings = [];
  // Every model is for sale every day (one of each, in random condition), plus a few extra cheap ones.
  const models = [...MODELS, ...Array.from({ length: randInt(1, 3) }, () => pick(MODELS))];
  for (const model of models) {
    const car = generateCar(model, rand(0.3, 0.85));
    const price = Math.round(carValue(car) * rand(0.8, 1.15) / 50) * 50;
    // Sellers hide some of the mechanical problems unless you pay for an inspection.
    const hidden = ['engine', 'trans', 'susp', 'brakes', 'tires'].filter(() => Math.random() < 0.45);
    listings.push({
      id: uid(), car, price: Math.max(price, 600), hidden,
      seller: pick(SELLERS), notes: pick(SELLER_NOTES), inspected: false,
    });
  }
  listings.sort((a, b) => a.price - b.price);
  state.listings = listings;
}

export function activeCar() {
  return state.cars.find((c) => c.id === state.activeCarId) || null;
}

export function spend(n) { state.money -= n; state.stats.spent += n; }
export function earn(n) { state.money += n; state.stats.earned += n; }

export function nextDay() {
  state.day += 1;
  refreshListings();
}
