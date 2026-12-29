// Your driver: the look options for the character creator, and a low-poly PS1-style person built from
// them. Everything is made of "lofts" (stacks of eight-sided rings), so bodies are faceted, not boxy.
// The model stands at the origin facing +z, about 1.75 m tall.
import * as THREE from '../lib/three.module.min.js';
import { makeRetroStage } from './stage.js';

// ---------- options ----------
export const GENDERS = [['man', 'Man'], ['woman', 'Woman']];
export const SKINS = ['#fbe0cc', '#f3c9a5', '#e5b088', '#d39a6c', '#bd7f50', '#a0653b', '#84502f', '#673c24', '#4b2a1a', '#33201a'];
export const HAIR_COLORS = [
  ['Black', '#17141a'], ['Dark brown', '#3a2418'], ['Brown', '#6a4227'], ['Auburn', '#8a3a1e'], ['Ginger', '#c8602a'], ['Dark blond', '#a9824a'],
  ['Blond', '#e2bf72'], ['Bleached', '#f3ead0'], ['Grey', '#8f9298'], ['Red', '#c41f2c'], ['Pink', '#ee78ac'], ['Purple', '#7440b8'], ['Blue', '#2862cc'], ['Teal', '#1f9c96'],
];
export const HAIRCUTS = [
  ['buzz', 'Buzz cut'], ['crop', 'Crop'], ['sidepart', 'Side part'], ['curtains', 'Curtains'], ['spiky', 'Spiky'], ['slick', 'Slicked back'],
  ['afro', 'Afro'], ['locs', 'Locs'], ['mohawk', 'Mohawk'], ['bob', 'Bob'], ['ponytail', 'Ponytail'], ['bun', 'Top bun'], ['long', 'Long'], ['bald', 'Bald'],
];
// full: covers the legs too, so there are no separate bottoms.
export const TOPS = [
  { id: 'tee', name: 'T-shirt' }, { id: 'hoodie', name: 'Hoodie' }, { id: 'bomber', name: 'Bomber jacket' }, { id: 'flannel', name: 'Flannel' },
  { id: 'coveralls', name: 'Coveralls', full: true }, { id: 'racesuit', name: 'Race suit', full: true },
];
export const BOTTOMS = [['jeans', 'Jeans'], ['cargos', 'Cargos'], ['joggers', 'Joggers'], ['shorts', 'Shorts'], ['skirt', 'Skirt']];
export const CLOTH_COLORS = [
  ['Black', '#1d1e24'], ['Grey', '#7d828c'], ['White', '#f0efe9'], ['Tan', '#b99a6b'], ['Brown', '#5f4028'], ['Red', '#c0261f'], ['Orange', '#e2701d'],
  ['Yellow', '#f0c020'], ['Olive', '#586238'], ['Green', '#1f7d46'], ['Teal', '#1b8790'], ['Denim', '#3a5d8f'], ['Navy', '#1c2c56'], ['Purple', '#5f3896'], ['Pink', '#ea86ae'],
];
export const isFull = (look) => !!TOPS.find((t) => t.id === look.top)?.full;

export const DEFAULT_LOOK = {
  gender: 'man', skin: SKINS[2], hairColor: '#17141a', haircut: 'curtains',
  top: 'hoodie', topColor: '#c0261f', bottom: 'jeans', bottomColor: '#3a5d8f', shoeColor: '#f0efe9',
};
// Every choice, by field: used to check saved looks and to roll random ones.
const CHOICES = {
  gender: GENDERS.map((x) => x[0]), skin: SKINS, hairColor: HAIR_COLORS.map((x) => x[1]), haircut: HAIRCUTS.map((x) => x[0]),
  top: TOPS.map((x) => x.id), topColor: CLOTH_COLORS.map((x) => x[1]), bottom: BOTTOMS.map((x) => x[0]), bottomColor: CLOTH_COLORS.map((x) => x[1]), shoeColor: CLOTH_COLORS.map((x) => x[1]),
};
export const validChoice = (field, value) => !!CHOICES[field]?.includes(value);
export function cleanLook(look) {
  const out = { ...DEFAULT_LOOK };
  for (const k of Object.keys(CHOICES)) if (validChoice(k, look?.[k])) out[k] = look[k];
  return out;
}
export function randomLook() {
  const out = {};
  for (const [k, v] of Object.entries(CHOICES)) out[k] = v[Math.floor(Math.random() * v.length)];
  return out;
}

// ---------- geometry ----------
// rings: [y, width, depth, z offset, x offset], bottom to top. Eight points a ring, with a wide flat front.
function loft(rings, { a = 0.62, b = 0.5 } = {}) {
  const pos = [], uv = [], idx = [];
  const unit = [[a, 1], [1, b], [1, -b], [a, -1], [-a, -1], [-1, -b], [-1, b], [-a, 1]]; // counter-clockwise from above
  const N = unit.length;
  rings.forEach(([y, w, d, z = 0, x = 0]) => {
    for (let i = 0; i <= N; i++) { const [ux, uz] = unit[i % N]; pos.push(x + (ux * w) / 2, y, z + (uz * d) / 2); uv.push(i / N, y); }
  });
  const S = N + 1;
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < N; i++) {
    const p = r * S + i, q = p + 1, s = p + S, t = q + S;
    idx.push(p, s, q, q, s, t);
  }
  const cap = (r, up) => {
    const [y, , , z = 0, x = 0] = rings[r], c = pos.length / 3;
    pos.push(x, y, z); uv.push(0.5, y);
    for (let i = 0; i < N; i++) { const p = r * S + i; idx.push(...(up ? [c, p + 1, p] : [c, p, p + 1])); }
  };
  cap(0, false); cap(rings.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // The rings run clockwise seen from outside, so flip every face to point outward.
  for (let i = 0; i < idx.length; i += 3) { const k = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = k; }
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const shade = (hex, f) => { const c = new THREE.Color(hex); return f < 1 ? c.multiplyScalar(f) : c.lerp(new THREE.Color('#ffffff'), f - 1); };

function plaid(hex) {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = hex; g.fillRect(0, 0, 32, 32);
  g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(0, 0, 12, 32); g.fillRect(0, 0, 32, 12);
  g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(21, 0, 2, 32); g.fillRect(0, 21, 32, 2);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 7); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeCharacter(rawLook) {
  const look = cleanLook(rawLook);
  const woman = look.gender === 'woman', full = isFull(look);
  const g = new THREE.Group();
  const trash = [];
  const mat = (color, map) => { const m = new THREE.MeshLambertMaterial({ color, map: map || null, flatShading: true, side: THREE.DoubleSide }); m.userData.affine = 0; trash.push(m); if (map) trash.push(map); return m; };
  const add = (parent, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); trash.push(geo); return o; };
  const box = (parent, w, h, d, m, x, y, z) => add(parent, new THREE.BoxGeometry(w, h, d), m, x, y, z);
  const group = (parent, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };

  const skin = mat(look.skin), skinDark = mat(shade(look.skin, 0.72)), hair = mat(look.hairColor);
  const topMap = look.top === 'flannel' ? plaid(look.topColor) : null;
  const top = mat(topMap ? '#ffffff' : look.topColor, topMap), topDark = mat(shade(look.topColor, 0.62)), white = mat('#f0efe9'), black = mat('#17181c');
  const topLight = mat(shade(look.topColor, 1.45));
  const legs = full ? top : mat(look.bottomColor), legsDark = full ? topDark : mat(shade(look.bottomColor, 0.65));
  const shoe = mat(look.shoeColor), sole = mat(look.shoeColor === '#f0efe9' ? '#a9abb0' : '#f0efe9');

  const S = woman ? { sh: 0.37, chest: 0.33, waist: 0.265, hip: 0.35, arm: 0.082, leg: 0.15, neck: 0.085 } : { sh: 0.45, chest: 0.4, waist: 0.335, hip: 0.345, arm: 0.1, leg: 0.162, neck: 0.11 };
  const bulky = { hoodie: 0.045, bomber: 0.055, flannel: 0.025, coveralls: 0.03, racesuit: 0.02 }[look.top] || 0;
  const HIP = 0.9;

  // ---- legs and shoes ----
  const legL = [], bare = !full && (look.bottom === 'shorts' || look.bottom === 'skirt');
  const wide = full ? 0.012 : { jeans: 0.01, cargos: 0.035, joggers: 0.018, shorts: 0.035, skirt: 0 }[look.bottom];
  for (const s of [-1, 1]) {
    const l = group(g, s * S.hip * 0.255, HIP, 0); legL.push(l);
    const w = S.leg;
    if (bare) {
      add(l, loft([[-0.83, 0.075, 0.085], [-0.62, 0.105, 0.12, -0.012], [-0.46, 0.098, 0.11], [-0.2, w * 0.95, w], [0, w, w * 1.05]]), skin);
      add(l, loft([[-0.83, 0.083, 0.093], [-0.72, 0.09, 0.1]]), white); // socks
      if (look.bottom === 'shorts') add(l, loft([[-0.42, w + wide + 0.02, w + wide + 0.03], [0.02, w + wide * 0.6, w + 0.03]]), legs);
    } else {
      const cuff = !full && look.bottom === 'joggers';
      add(l, loft([[-0.84, cuff ? 0.088 : 0.115 + wide, cuff ? 0.098 : 0.13 + wide], [-0.76, 0.118 + wide, 0.132 + wide], [-0.44, 0.12 + wide, 0.135 + wide], [-0.15, w + wide * 0.8, w + 0.02 + wide * 0.8], [0.02, w + 0.01, w + 0.035]]), legs);
      if (cuff) add(l, loft([[-0.85, 0.098, 0.108], [-0.8, 0.098, 0.108]]), legsDark);
      if (!full && look.bottom === 'cargos') { box(l, 0.035, 0.17, 0.13, legsDark, s * (w / 2 + 0.018), -0.36, 0); box(l, 0.042, 0.05, 0.14, legs, s * (w / 2 + 0.018), -0.29, 0); }
      if (!full && look.bottom === 'jeans') add(l, loft([[-0.845, 0.137, 0.152], [-0.8, 0.137, 0.152]]), mat(shade(look.bottomColor, 1.3)));
      if (look.top === 'racesuit') box(l, 0.014, 0.8, 0.045, white, s * (w / 2 + 0.006), -0.42, 0);
    }
    add(l, loft([[-0.9, 0.105, 0.27, 0.045], [-0.872, 0.105, 0.27, 0.045]]), sole);
    add(l, loft([[-0.872, 0.1, 0.262, 0.045], [-0.835, 0.1, 0.24, 0.035], [-0.8, 0.09, 0.13, -0.015]]), shoe);
  }
  if (!full && look.bottom === 'skirt') add(g, loft([[HIP - 0.33, S.hip + 0.13, 0.36], [HIP - 0.05, S.hip + 0.045, 0.27], [HIP + 0.1, S.waist + 0.035, 0.225]]), legs);

  // ---- torso (leans and breathes as one piece) ----
  const torso = group(g, 0, HIP, 0);
  add(torso, loft([[-0.07, S.hip * 0.8, 0.2], [0.0, S.hip, 0.225], [0.1, S.waist + 0.02, 0.2]]), legs); // hips
  const B = bulky, chestZ = woman ? 0.012 : 0;
  add(torso, loft([
    [B > 0.04 ? 0.02 : -0.01, (B > 0.04 ? S.waist + 0.03 : S.hip) + 0.012 + B * 0.6, 0.222 + B * 0.6],
    [0.16, S.waist + 0.015 + B, 0.2 + B],
    [0.34, S.chest + 0.01 + B, (woman ? 0.248 : 0.235) + B, chestZ],
    [0.44, S.sh + B * 0.5, 0.2 + B * 0.8],
    [0.485, S.sh * 0.86, 0.18 + B * 0.4], [0.518, S.sh * 0.6, 0.155], [0.54, S.neck + 0.05, 0.13],
  ]), top);
  // The front of the torso leans in towards the neck, so chest details sit on z = front(y).
  const front = (woman ? 0.136 : 0.117) + B * 0.5;
  // A flat detail on the chest, sunk well in so it never floats off the narrower parts.
  const panel = (w, h, m, x, y, out = 0.006) => box(torso, w, h, 0.09, m, x, y, front - 0.045 + out);
  if (full || look.bottom !== 'skirt') { if (B <= 0.04) add(torso, loft([[-0.018, S.hip + 0.022 + B * 0.6, 0.234 + B * 0.6], [0.016, S.hip + 0.018 + B * 0.6, 0.232 + B * 0.6]]), full ? topDark : legsDark); }
  if (look.top === 'hoodie') {
    add(torso, loft([[0.475, 0.27, 0.13, -0.085], [0.55, 0.28, 0.17, -0.09], [0.6, 0.22, 0.12, -0.105]]), topDark); // hood, down
    add(torso, loft([[0.005, S.waist + 0.055 + B, 0.24 + B * 0.6], [0.055, S.waist + 0.055 + B, 0.24 + B * 0.6]]), topDark);
    panel(0.2, 0.1, topDark, 0, 0.14, woman ? -0.012 : 0.003); // front pocket
    for (const s of [-1, 1]) panel(0.012, 0.12, white, s * 0.04, 0.39, 0.007);
  }
  if (look.top === 'bomber') {
    add(torso, loft([[0.0, S.waist + 0.05 + B, 0.24 + B * 0.6], [0.06, S.waist + 0.05 + B, 0.24 + B * 0.6]]), topDark);
    add(torso, loft([[0.5, 0.2, 0.17], [0.56, 0.18, 0.155]]), topDark);
    panel(0.085, 0.42, white, 0, 0.28, 0.005); // open over a white tee
    for (const s of [-1, 1]) panel(0.014, 0.44, topDark, s * 0.05, 0.27, 0.011);
  }
  if (look.top === 'flannel') {
    panel(0.09, 0.44, white, 0, 0.25, 0.005);
    for (const s of [-1, 1]) { const c = box(torso, 0.075, 0.05, 0.05, topDark, s * 0.062, 0.52, 0.062); c.rotation.z = s * 0.45; }
  }
  if (look.top === 'tee') add(torso, loft([[0.515, S.neck + 0.075, 0.15], [0.545, S.neck + 0.055, 0.135]]), topDark);
  if (look.top === 'coveralls') {
    panel(0.014, 0.46, black, 0, 0.23); // zip
    panel(0.075, 0.042, white, 0.08, 0.36); // name patch
    panel(0.075, 0.08, topDark, -0.08, 0.34);
    for (const s of [-1, 1]) { const c = box(torso, 0.08, 0.05, 0.05, topDark, s * 0.064, 0.52, 0.062); c.rotation.z = s * 0.45; }
  }
  if (look.top === 'racesuit') {
    panel(S.chest * 0.62, 0.05, white, 0, 0.35);
    panel(S.chest * 0.62, 0.02, topLight, 0, 0.3);
    add(torso, loft([[0.08, S.waist + 0.055, 0.245], [0.125, S.waist + 0.055, 0.245]]), black);
    box(torso, 0.05, 0.05, 0.02, white, 0, 0.1, 0.125);
    add(torso, loft([[0.515, 0.17, 0.15], [0.575, 0.155, 0.14]]), white);
  }

  // ---- arms ----
  const arms = [], longSleeve = look.top !== 'tee', cuffed = look.top === 'hoodie' || look.top === 'bomber';
  for (const s of [-1, 1]) {
    const up = group(torso, s * (S.sh / 2 + B * 0.2 - 0.022), 0.432, 0); up.rotation.z = s * 0.13;
    const w = S.arm;
    add(up, loft([[-0.27, w * 0.86, w * 0.9], [-0.1, w * 1.02, w * 1.08], [-0.05, w, w]]), longSleeve ? top : skin);
    add(up, loft([[-0.29, w * 0.95 + B * 0.7, w + B * 0.7], [-0.05, w * 1.12 + B * 0.6, w * 1.25 + B * 0.6], [0.012, w * 0.95 + B * 0.3, w * 1.1 + B * 0.3], [0.042, w * 0.45, w * 0.6]].map((r, i) => (i === 0 && !longSleeve ? [-0.15, w * 1.28, w * 1.34] : r))), top);
    const lo = group(up, 0, -0.27, 0); lo.rotation.x = -0.18;
    add(lo, loft([[-0.25, w * 0.6, w * 0.66], [-0.06, w * 0.9, w * 0.95], [0.02, w * 0.84, w * 0.9]]), skin);
    if (longSleeve) {
      add(lo, loft([[-0.235, w * 0.84 + B * 0.3, w * 0.9 + B * 0.3], [-0.05, w * 0.96 + B * 0.7, w * 1.02 + B * 0.7], [0.03, w * 0.92 + B * 0.7, w + B * 0.7]]), top);
      if (cuffed) add(lo, loft([[-0.25, w * 0.82, w * 0.88], [-0.205, w * 0.94 + B * 0.3, w + B * 0.3]]), topDark);
      if (look.top === 'racesuit') { box(up, 0.014, 0.27, 0.04, white, s * (w * 0.6 + 0.008), -0.14, 0); box(lo, 0.014, 0.23, 0.04, white, s * (w * 0.5 + 0.006), -0.11, 0); }
    }
    add(lo, loft([[-0.365, 0.035, 0.05, 0.012], [-0.325, 0.045, 0.078, 0.008], [-0.265, 0.045, 0.078], [-0.24, 0.04, 0.055]]), skin);
    const thumb = box(lo, 0.024, 0.065, 0.026, skin, -s * 0.012, -0.29, 0.046); thumb.rotation.x = -0.4;
    arms.push(up);
  }

  // ---- head ----
  add(torso, loft([[0.5, S.neck + 0.02, S.neck + 0.02], [0.62, S.neck, S.neck, 0.006]]), skin);
  const head = group(torso, 0, 0.585, 0.01);
  const jaw = woman ? 0.088 : 0.12;
  add(head, loft([[0, jaw * 0.72, 0.1, 0.036], [0.028, jaw, 0.155, 0.022], [0.09, 0.172, 0.2, 0.004], [0.15, 0.186, 0.216], [0.21, 0.18, 0.212, -0.002], [0.25, 0.14, 0.165, -0.006], [0.268, 0.07, 0.09, -0.008]]), skin);
  const fz = 0.106; // front of the face at eye height
  for (const s of [-1, 1]) {
    box(head, 0.036, 0.02, 0.008, white, s * 0.04, 0.134, fz);
    box(head, 0.017, 0.02, 0.01, black, s * 0.038, 0.134, fz + 0.001);
    if (woman) box(head, 0.042, 0.007, 0.013, black, s * 0.042, 0.147, fz + 0.001);
    const brow = box(head, 0.046, woman ? 0.007 : 0.012, 0.012, hair, s * 0.042, 0.165, fz + 0.001); brow.rotation.z = s * (woman ? 0.12 : 0.05);
    box(head, 0.02, 0.05, 0.032, skin, s * 0.096, 0.12, -0.004); // ears
  }
  add(head, loft([[0.082, 0.034, 0.05, 0.1], [0.1, 0.026, 0.036, 0.1], [0.145, 0.013, 0.014, 0.1]]), skin);
  box(head, 0.052, woman ? 0.013 : 0.009, 0.008, woman ? mat(shade(look.skin, 1).lerp(new THREE.Color('#b03040'), 0.5)) : skinDark, 0, 0.056, 0.1);

  // Hair: a cap over the skull plus whatever hangs, stands or swings.
  const cut = look.haircut, tail = [];
  const cap = (t, y0 = 0.185) => add(head, loft([[y0, 0.19 + t, 0.2 + t, -0.012], [0.215, 0.188 + t, 0.216 + t, -0.004], [0.252 + t * 0.4, 0.15 + t, 0.176 + t, -0.006], [0.272 + t * 0.7, 0.08 + t, 0.1 + t, -0.008]]), hair);
  const back = (y, t = 0.02, flare = 0) => add(head, loft([[y, 0.15 + t + flare, 0.09 + t * 0.6, -0.072 - flare * 0.2], [0.06, 0.182 + t, 0.115 + t * 0.7, -0.062], [0.2, 0.19 + t, 0.13 + t * 0.6, -0.052]]), hair);
  const sides = (y, z = 0.0, d = 0.075, w = 0.026) => { for (const s of [-1, 1]) add(head, loft([[y, w * 0.8, d * 0.8, z, s * 0.103], [y + 0.04, w, d, z, s * 0.107], [0.21, w, d + 0.03, z, s * 0.1]]), hair); };
  const spike = (x, y, z, h, r, rx, rz) => { const c = add(head, new THREE.ConeGeometry(r, h, 4), hair, x, y, z); c.rotation.set(rx, 0.7, rz, 'XZY'); return c; };
  if (cut === 'buzz') { cap(0.006, 0.178); back(0.07, 0.002); }
  if (cut === 'crop') {
    cap(0.024); back(0.055, 0.008); sides(0.145, -0.005, 0.08, 0.014);
    for (let i = -2; i <= 2; i++) box(head, 0.036, 0.036, 0.03, hair, i * 0.034, 0.2 + (i % 2 ? 0.006 : 0), 0.106);
  }
  if (cut === 'sidepart') {
    cap(0.022); back(0.05, 0.012); sides(0.12, -0.01, 0.08, 0.016);
    const q = add(head, loft([[-0.02, 0.13, 0.07], [0.022, 0.15, 0.1], [0.045, 0.1, 0.08]]), hair, 0.022, 0.24, 0.06); q.rotation.z = -0.22;
    const p = add(head, loft([[-0.02, 0.05, 0.06], [0.02, 0.06, 0.08]]), hair, -0.072, 0.226, 0.062); p.rotation.z = 0.5;
  }
  if (cut === 'curtains') {
    cap(0.032); back(0.0, 0.024); sides(0.085, 0.0, 0.1, 0.022);
    for (const s of [-1, 1]) { const f = add(head, loft([[-0.085, 0.022, 0.03], [-0.03, 0.056, 0.04], [0.03, 0.05, 0.05]]), hair, s * 0.062, 0.228, 0.1); f.rotation.z = s * 0.5; }
  }
  if (cut === 'spiky') {
    cap(0.014); back(0.05, 0.008);
    for (const [x, z, h, rx, rz] of [[0, 0.075, 0.12, 0.75, 0], [-0.055, 0.07, 0.11, 0.7, 0.45], [0.055, 0.07, 0.11, 0.7, -0.45], [0, 0.015, 0.14, 0.15, 0], [-0.06, 0, 0.13, 0.1, 0.6], [0.06, 0, 0.13, 0.1, -0.6], [0, -0.06, 0.13, -0.6, 0], [-0.06, -0.07, 0.12, -0.7, 0.5], [0.06, -0.07, 0.12, -0.7, -0.5], [-0.085, -0.02, 0.1, 0, 1.15], [0.085, -0.02, 0.1, 0, -1.15], [0, -0.1, 0.11, -1.25, 0]]) spike(x, 0.262 - Math.abs(x) * 0.45 - Math.max(0, -z - 0.05) * 0.5, z, h, 0.042, rx, rz);
  }
  if (cut === 'slick') { cap(0.014, 0.2); back(-0.005, 0.014); add(head, loft([[0.2, 0.13, 0.03, 0.095], [0.245, 0.14, 0.07, 0.07], [0.285, 0.12, 0.12, 0.01]]), hair); sides(0.15, -0.02, 0.08, 0.01); }
  if (cut === 'afro') {
    // One round shape: the front half starts at the hairline, the back half carries on down to the neck.
    const o = { a: 0.55, b: 0.55 };
    add(head, loft([[0.178, 0.29, 0.2, 0.02], [0.225, 0.325, 0.3, -0.02], [0.29, 0.315, 0.31, -0.024], [0.345, 0.25, 0.25, -0.024], [0.38, 0.14, 0.14, -0.024]], o), hair);
    add(head, loft([[0.02, 0.17, 0.11, -0.078], [0.07, 0.255, 0.165, -0.08], [0.14, 0.31, 0.2, -0.078], [0.225, 0.325, 0.2, -0.07]], o), hair);
  }
  if (cut === 'locs') {
    cap(0.028);
    for (let i = 0; i < 13; i++) {
      const an = Math.PI * (0.97 + (i / 12) * 1.06), x = Math.cos(an) * 0.106, z = Math.sin(an) * 0.108 - 0.004, len = 0.25 + (i % 3) * 0.035;
      const l = group(head, x, 0.215, z); tail.push([l, i * 0.7, 0.03]);
      add(l, loft([[-len, 0.022, 0.022], [-len + 0.03, 0.034, 0.034], [0.01, 0.036, 0.036]]), hair);
      box(l, 0.037, 0.012, 0.037, mat('#d9a93a'), 0, -len + 0.05, 0).visible = i % 4 === 1;
    }
  }
  if (cut === 'mohawk') {
    for (let i = 0; i < 7; i++) { const an = -0.55 + i * 0.42, c = add(head, new THREE.ConeGeometry(0.044, 0.15, 4), hair, 0, 0.165 + Math.cos(an) * 0.145, -Math.sin(an) * 0.145); c.rotation.set(-an, 0, 0); c.scale.x = 0.55; }
    add(head, loft([[0.09, 0.05, 0.05, -0.095], [0.2, 0.052, 0.21, -0.012], [0.275, 0.048, 0.14, -0.008]]), hair);
  }
  if (cut === 'bob') { cap(0.034); back(-0.01, 0.04, 0.02); sides(-0.005, 0.012, 0.11, 0.032); add(head, loft([[0.172, 0.158, 0.022, 0.108], [0.225, 0.17, 0.05, 0.098]]), hair); }
  if (cut === 'ponytail' || cut === 'bun') {
    cap(0.018); back(0.055, 0.008); sides(0.1, 0.045, 0.02, 0.012);
    add(head, loft([[0.19, 0.14, 0.02, 0.104], [0.24, 0.14, 0.05, 0.085]]), hair);
    if (cut === 'bun') { add(head, loft([[-0.045, 0.05, 0.05], [-0.02, 0.105, 0.105], [0.03, 0.11, 0.11], [0.065, 0.055, 0.055]], { a: 0.45, b: 0.45 }), hair, 0, 0.32, -0.045); }
    else {
      const t = group(head, 0, 0.225, -0.115); tail.push([t, 0, 0.09]);
      box(t, 0.05, 0.05, 0.035, topDark, 0, 0, -0.005);
      add(t, loft([[-0.36, 0.022, 0.026, -0.05], [-0.26, 0.07, 0.065, -0.062], [-0.08, 0.088, 0.08, -0.055], [0.025, 0.05, 0.05, -0.02]]), hair);
    }
  }
  if (cut === 'long') { cap(0.032); back(look.top === 'hoodie' ? -0.06 : -0.22, 0.035, 0.035); sides(-0.1, 0.0, 0.085, 0.03); for (const s of [-1, 1]) { const f = add(head, loft([[-0.07, 0.018, 0.022], [-0.02, 0.055, 0.03], [0.03, 0.06, 0.05]]), hair, s * 0.058, 0.226, 0.1); f.rotation.z = s * 0.45; } }

  // Soft shadow under the feet.
  const sh = add(g, new THREE.CircleGeometry(0.34, 12), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }), 0, 0.02, 0);
  sh.rotation.x = -Math.PI / 2; trash.push(sh.material);
  g.scale.setScalar(woman ? 0.96 : 1.02);

  return {
    group: g,
    // Idle: breathing, a slow shift of weight, a look round.
    update(t) {
      torso.rotation.z = Math.sin(t * 0.7) * 0.018;
      torso.position.y = HIP + Math.sin(t * 1.8) * 0.003;
      torso.scale.z = 1 + Math.sin(t * 1.8) * 0.012;
      head.rotation.y = Math.sin(t * 0.45) * 0.16 * (0.5 + 0.5 * Math.sin(t * 0.21));
      head.rotation.x = Math.sin(t * 0.9) * 0.025;
      arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 0.9 + i) * 0.03; });
      for (const [o, ph, amp] of tail) o.rotation.x = Math.sin(t * 1.3 + ph) * amp;
    },
    dispose() { g.removeFromParent(); for (const x of trash) x.dispose(); },
  };
}

// ---------- the creator's 3D stage ----------
// Your driver on a lit platform. Drag to turn them; focus('head') moves in for the haircut.
let active = null;
export function mountCharacterStage(canvas, look) {
  unmountCharacterStage();
  let model = null, spin = 0.35, vel = 0, drag = null, near = 0, wantNear = 0;
  const stage = makeRetroStage(canvas, { platform: 0.62, lines: 460 }, (scene, camera, t, dt) => {
    if (!drag) { spin += vel * dt; vel *= Math.exp(-dt * 3); }
    near += (wantNear - near) * Math.min(1, dt * 7);
    model.group.rotation.y = spin;
    model.update(t);
    const y = 0.93 + near * 0.72, d = 6.1 - near * 3.7;
    camera.position.set(0, y + 0.25 - near * 0.1, d); camera.lookAt(0, y, 0);
  });
  const set = (l) => { model?.dispose(); model = makeCharacter(l); stage.scene.add(model.group); };
  set(look);
  canvas.onpointerdown = (e) => { drag = { x: e.clientX, t: performance.now() }; vel = 0; try { canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ } };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const now = performance.now(), dx = (e.clientX - drag.x) * 0.012;
    spin += dx; vel = dx / Math.max(0.008, (now - drag.t) / 1000); drag = { x: e.clientX, t: now };
  };
  canvas.onpointerup = canvas.onpointercancel = () => { drag = null; vel = Math.max(-6, Math.min(6, vel)); };
  stage.start(() => { active = null; model?.dispose(); });
  active = { set, focus: (part) => { wantNear = part === 'head' ? 1 : 0; }, stop: () => stage.stop() };
  return active;
}
export const characterStage = () => active;
export function unmountCharacterStage() { active?.stop(); active = null; }
