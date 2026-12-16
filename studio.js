// Main Levée • version ordinateur : l'atelier (thèmes de l'interface, ambiances de la scène, matières des blocs)
//
// Chargé après moteur.js et avant sketch.js (p5 en mode global). Branché au moteur par ses points d'extension
// (ML.ext : matières des formes, lumières de l'ambiance) et à la palette de sketch.js par bindUI().
// Tout se règle à la main dans la palette (onglets Matières, Ambiance, Thème) :
//   pincer un bouton = cliquer, pincer une glissière et bouger la main = régler.
// Les thèmes et ambiances fournis ne se modifient pas : les retoucher crée une copie à soi,
// gardée dans le navigateur (localStorage) avec les choix en cours.

const STUDIO_KEY = 'mainlevee.ordi';
const TILE = 1;            // taille d'un motif de matière dans la scène (mètres) : les grands blocs répètent le motif
const TEX = 256;           // taille des textures générées
const state = ML.state, COLORS = ML.COLORS, icon = ML.iconSVG, flash = ML.flash;
// palette de sketch.js : panel (élément #menu), menuOpen, pressButton(kind, val), refreshMenu()
let UI = { panel: null, menuOpen: false, pressButton() {}, refreshMenu() {} };
function bindUI(o) { UI = o; }

// ---------- matières ----------

const MATERIALS = [
  { key: 'uni', name: 'Uni', shine: 0.25 },
  { key: 'bois', name: 'Bois', shine: 0.15 },
  { key: 'beton', name: 'Béton', shine: 0 },
  { key: 'brique', name: 'Brique', shine: 0 },
  { key: 'tissu', name: 'Tissu', shine: 0 },
  { key: 'metal', name: 'Métal', shine: 0.9 },
  { key: 'marbre', name: 'Marbre', shine: 0.6 },
  { key: 'damier', name: 'Damier', shine: 0.3 },
];
const MAT = Object.fromEntries(MATERIALS.map(m => [m.key, m]));

// bruit à valeurs, périodique (les textures se raccordent sans couture quand le motif se répète)
function rng(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const NOISE = (() => { const r = rng(7); return Float32Array.from({ length: 256 * 256 }, r); })();
function vnoise(x, y, px, py) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const i0 = ((xi % px) + px) % px, i1 = (i0 + 1) % px;
  const j0 = ((yi % py) + py) % py, j1 = (j0 + 1) % py;
  const at = (i, j) => NOISE[(j & 255) * 256 + (i & 255)];
  const a = at(i0, j0), b = at(i1, j0), c = at(i0, j1), d = at(i1, j1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
// u, v dans [0, 1[ ; px, py = nombre de cellules sur le motif (entiers)
function fbm(u, v, px, py, oct = 4) {
  let s = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) {
    s += amp * vnoise(u * px, v * py, px, py);
    tot += amp;
    px *= 2; py *= 2; amp *= 0.5;
  }
  return s / tot;
}
const clamp01 = x => Math.max(0, Math.min(1, x));
const mixRGB = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mulRGB = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

const PATTERNS = {
  bois(u, v) {
    const n = fbm(u, v, 2, 8, 4);
    const ring = 0.5 + 0.5 * Math.sin(2 * Math.PI * (7 * u + 2.2 * n));
    const fibre = fbm(u, v, 64, 4, 3);
    let k = 0.2 + 0.6 * Math.pow(ring, 0.7) + 0.35 * (fibre - 0.5);
    if ((u * 4) % 1 < 0.012) k *= 0.45;                       // joints entre les planches
    return mixRGB([92, 56, 28], [184, 132, 78], clamp01(k));
  },
  beton(u, v) {
    const f = fbm(u, v, 8, 8, 5);
    let k = 0.78 + 0.55 * (f - 0.5);
    const h = NOISE[(Math.floor(v * TEX) & 255) * 256 + (Math.floor(u * TEX) & 255)];
    if (h > 0.985) k *= 0.62;                                 // petits trous
    else if (h > 0.95) k *= 0.88;
    return mulRGB([168, 166, 160], k);
  },
  brique(u, v) {
    const rows = 8, cols = 4;
    const r = Math.floor(v * rows), fv = v * rows - r;
    const uu = u * cols + (r % 2) * 0.5, c = Math.floor(uu), fu = uu - c;
    const g = fbm(u, v, 16, 16, 3);
    if (fu < 0.05 || fv < 0.1) return mulRGB([196, 190, 178], 0.85 + 0.25 * g);
    const h = NOISE[(r * 37 + ((c % cols) + cols) % cols * 101) & 65535];
    return mulRGB(mixRGB([140, 54, 36], [190, 96, 62], h), 0.82 + 0.35 * g);
  },
  tissu(u, v) {
    const n = 48, a = u * n, b = v * n, ia = Math.floor(a), ib = Math.floor(b);
    const over = (ia + ib) % 2 === 0;
    const k = 0.55 + 0.45 * Math.sin(Math.PI * (over ? b - ib : a - ia));
    return mulRGB([72, 98, 142], k * 0.9 + 0.25 * fbm(u, v, 8, 8, 3));
  },
  metal(u, v) {
    const f = fbm(u, v, 4, 128, 4);
    return mulRGB([182, 186, 192], 0.84 + 0.4 * (f - 0.5));
  },
  marbre(u, v) {
    const n = fbm(u, v, 4, 4, 5);
    const d = Math.abs(Math.sin(Math.PI * (3 * (u + v) + 3.5 * n)));
    const vein = Math.pow(1 - d, 10);
    return mixRGB(mulRGB([238, 235, 228], 0.95 + 0.1 * n), [110, 108, 106], vein * 0.75);
  },
  damier(u, v) {
    return (Math.floor(u * 4) + Math.floor(v * 4)) % 2 ? [236, 236, 236] : [38, 38, 38];
  },
};

const patternCache = {};   // matière -> pixels RGBA (couleurs naturelles) + luminosité moyenne
function patternPixels(key) {
  if (patternCache[key]) return patternCache[key];
  const px = new Uint8ClampedArray(TEX * TEX * 4);
  let sum = 0;
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const c = PATTERNS[key](x / TEX, y / TEX), i = (y * TEX + x) * 4;
    px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
    sum += (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255;
  }
  return (patternCache[key] = { px, mean: sum / (TEX * TEX) });
}

// pixels de la matière, au naturel ou teintés par une couleur (le motif garde ses clairs et ses sombres)
function materialPixels(key, tint) {
  const { px, mean } = patternPixels(key);
  if (!tint) return px;
  const c = hexRGB(tint), out = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) {
    const k = (0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]) / 255 / mean;
    out[i] = c[0] * k; out[i + 1] = c[1] * k; out[i + 2] = c[2] * k; out[i + 3] = 255;
  }
  return out;
}

const texCache = new Map();
function matTexture(key, tint) {
  if (!PATTERNS[key]) return null;
  const id = key + '|' + (tint || '');
  if (!texCache.has(id)) {
    const img = createImage(TEX, TEX);
    img.loadPixels();
    img.pixels.set(materialPixels(key, tint));
    img.updatePixels();
    texCache.set(id, img);
  }
  return texCache.get(id);
}

const thumbCache = {};
function matThumb(key, tint) {
  const id = key + '|' + (tint || '');
  if (thumbCache[id]) return thumbCache[id];
  const cv = document.createElement('canvas');
  cv.width = cv.height = TEX;
  const ctx = cv.getContext('2d');
  if (PATTERNS[key]) ctx.putImageData(new ImageData(materialPixels(key, tint), TEX, TEX), 0, 0);
  else { ctx.fillStyle = tint || '#ccc'; ctx.fillRect(0, 0, TEX, TEX); }
  return (thumbCache[id] = cv.toDataURL('image/jpeg', 0.8));
}

const textured = it => !it.wire && !!PATTERNS[it.mat];

// à appeler entre push() et pop(), avant de dessiner une forme pleine
function setMaterial(it) {
  const m = MAT[it.mat] || MAT.uni;
  const tex = PATTERNS[m.key] ? matTexture(m.key, it.tint ? it.color : null) : null;
  noStroke();
  if (tex) texture(tex);
  else { const c = hexRGB(it.color || '#ffffff'); fill(c[0], c[1], c[2], (it.alpha ?? 1) * 255); }
  const sh = it.shine ?? m.shine;
  if (sh > 0.02) { specularMaterial(70 + 185 * sh); shininess(2 + 70 * sh); }
}

// pavé aux coordonnées de texture « à l'échelle » : le motif garde sa taille quel que soit le bloc.
// unit : le pavé fait 1 × 1 × 1 (la matrice de l'élément porte déjà la taille w, h, d)
function texturedBox(w, h, d, tile = TILE, unit = false) {
  const x = unit ? 0.5 : w / 2, y = unit ? 0.5 : h / 2, z = unit ? 0.5 : d / 2;
  const faces = [
    [[1, 0, 0], [[x, -y, -z], [x, -y, z], [x, y, z], [x, y, -z]], d, h],
    [[-1, 0, 0], [[-x, -y, z], [-x, -y, -z], [-x, y, -z], [-x, y, z]], d, h],
    [[0, 1, 0], [[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]], w, d],
    [[0, -1, 0], [[-x, -y, z], [x, -y, z], [x, -y, -z], [-x, -y, -z]], w, d],
    [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], w, h],
    [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]], w, h],
  ];
  beginShape(TRIANGLES);
  for (const [n, c, us, vs] of faces) {
    const U = us / tile, V = vs / tile, uv = [[0, 0], [U, 0], [U, V], [0, V]];
    normal(n[0], n[1], n[2]);
    for (const k of [0, 1, 2, 0, 2, 3]) vertex(c[k][0], c[k][1], c[k][2], uv[k][0], uv[k][1]);
  }
  endShape();
}

// moteur : formes pleines avec une matière (cube, plan, sphère, cylindre, cône) et objets tout faits (objets.js)
const SOLIDS = ['cube', 'plane', 'sphere', 'cylinder', 'cone'];
function extDraw(it, U) {
  if (it.kind === 'object') { drawObjectParts(it); return true; }
  if (!it.mat || it.wire || !SOLIDS.includes(it.kind)) return false;
  setMaterial(it);
  if ((it.kind === 'cube' || it.kind === 'plane') && textured(it)) texturedBox(it.size[0], it.size[1], it.size[2], TILE, true);
  else model({ cube: U.box, plane: U.box, sphere: U.sphere, cylinder: U.cyl, cone: U.cone }[it.kind]);
  return true;
}

// ---------- couleurs ----------

function hexRGB(h) {
  h = String(h).replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16) || 0;
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
const rgbHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mixHex = (a, b, t) => rgbHex(mixRGB(hexRGB(a), hexRGB(b), t));
const lum = h => { const c = hexRGB(h); return (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255; };

const SWATCHES = ['#ffffff', '#fbf9f4', '#e9e6df', '#b8b4aa', '#6f6c66', '#2b2b2b', '#151515', '#000000',
  '#1d3cff', '#38bdf8', '#0f9d6c', '#4ade80', '#facc15', '#e87d0d', '#e5484d', '#f472b6', '#a78bfa', '#12305a'];

// ---------- thèmes de l'interface ----------

const THEME_PRESETS = [
  { id: 'papier', name: 'Papier', paper: '#fbf9f4', ink: '#151515', accent: '#1d3cff', round: 1 },
  { id: 'nuit', name: 'Nuit', paper: '#1d1e23', ink: '#ececec', accent: '#7c9cff', round: 1 },
  { id: 'blender', name: 'Blender', paper: '#2b2b2b', ink: '#e6e6e6', accent: '#e87d0d', round: 0.35 },
  { id: 'menthe', name: 'Menthe', paper: '#eaf6f0', ink: '#0f2e24', accent: '#0f9d6c', round: 1.4 },
  { id: 'contraste', name: 'Contraste', paper: '#000000', ink: '#ffffff', accent: '#facc15', round: 0.2 },
];
const THEME_ROLES = [['paper', 'Fond'], ['ink', 'Texte'], ['accent', 'Accent']];

// ---------- ambiances de la scène ----------

const DECOR_LIST = [
  { key: 'none', name: 'Aucun' },
  { key: 'atelier', name: 'Atelier' },
  { key: 'loft', name: 'Loft' },
  { key: 'ciel', name: 'Ciel' },
  { key: 'crepuscule', name: 'Crépuscule' },
];
const FLOORS = [['grille', 'Grille'], ['uni', 'Uni'], ['bois', 'Bois'], ['beton', 'Béton'], ['marbre', 'Marbre'], ['damier', 'Damier'], ['aucun', 'Aucun']];
const AMB_PRESETS = [
  { id: 'nuit', name: 'Nuit', decor: 'none', bg: '#080808', floor: 'grille', ambient: 118, sun: 1, sunH: 53, warm: 0 },
  { id: 'studio', name: 'Studio', decor: 'none', bg: '#e9e6df', floor: 'uni', ambient: 150, sun: 0.75, sunH: 60, warm: 0.1 },
  { id: 'plan', name: 'Plan', decor: 'none', bg: '#12305a', floor: 'grille', ambient: 150, sun: 0.6, sunH: 70, warm: -0.3 },
  { id: 'atelier', name: 'Atelier', decor: 'atelier', bg: '#2a2622', floor: 'bois', ambient: 120, sun: 0.9, sunH: 45, warm: 0.35 },
  { id: 'loft', name: 'Loft', decor: 'loft', bg: '#3a3a3a', floor: 'beton', ambient: 130, sun: 0.8, sunH: 65, warm: 0 },
  { id: 'ciel', name: 'Plein air', decor: 'ciel', bg: '#8fb4d9', floor: 'aucun', ambient: 140, sun: 1.1, sunH: 65, warm: 0.05 },
  { id: 'crepuscule', name: 'Crépuscule', decor: 'crepuscule', bg: '#3b2a3a', floor: 'aucun', ambient: 90, sun: 0.95, sunH: 12, warm: 0.8 },
];

// glissières : clé -> [libellé, min, max, pas, affichage]
const SLIDERS = {
  'obj.scale': ['Taille', 0.25, 3, 0.05, v => '×' + v.toFixed(2).replace('.', ',')],
  'pen.reach': ['Distance', 0.5, 6, 0.1, v => v.toFixed(1).replace('.', ',') + ' m'],   // distance d'écriture devant la caméra
  'mat.shine': ['Brillance', 0, 1, 0.05, v => Math.round(v * 100) + ' %'],
  'theme.round': ['Arrondi', 0, 1.6, 0.05, v => Math.round(v * 100) + ' %'],
  'amb.ambient': ['Lumière', 0, 255, 5, v => Math.round(v / 2.55) + ' %'],
  'amb.sun': ['Soleil', 0, 1.5, 0.05, v => Math.round(v * 100) + ' %'],
  'amb.sunH': ['Hauteur', 5, 90, 1, v => Math.round(v) + '°'],
  'amb.warm': ['Chaleur', -1, 1, 0.05, v => v > 0.04 ? 'chaud' : v < -0.04 ? 'froid' : 'neutre'],
};

// ---------- état et sauvegarde ----------

const studio = {
  tab: 'outils', theme: 'papier', themes: [], amb: 'nuit', ambs: [], trole: 'accent',
  mat: 'uni', tint: false, shine: MAT.uni.shine,
};
let studioSaveT = 0, delArmed = { theme: 0, amb: 0 }, noteT = 0;

function loadStudio() {
  try {
    const s = JSON.parse(localStorage.getItem(STUDIO_KEY) || '{}');
    for (const k of ['theme', 'amb', 'trole', 'mat', 'tint', 'shine']) if (s[k] !== undefined) studio[k] = s[k];
    if (Array.isArray(s.themes)) studio.themes = s.themes.filter(t => t && t.id);
    if (Array.isArray(s.ambs)) studio.ambs = s.ambs.filter(a => a && a.id);
  } catch (e) { /* stockage illisible : on repart des réglages par défaut */ }
  if (!MAT[studio.mat]) studio.mat = 'uni';
}
function saveStudio() {
  clearTimeout(studioSaveT);
  studioSaveT = setTimeout(() => {
    const { tab, ...keep } = studio;
    try { localStorage.setItem(STUDIO_KEY, JSON.stringify(keep)); } catch (e) { /* stockage plein ou interdit */ }
  }, 250);
}

const allThemes = () => [...THEME_PRESETS, ...studio.themes];
const allAmbs = () => [...AMB_PRESETS, ...studio.ambs];
const currentTheme = () => allThemes().find(t => t.id === studio.theme) || THEME_PRESETS[0];
const currentAmb = () => allAmbs().find(a => a.id === studio.amb) || AMB_PRESETS[0];
const isPreset = x => !x.id.startsWith('u');
const newId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);   // les créations à soi commencent par u

function nextName(base, list) {
  let i = 1;
  while (list.some(x => x.name === `${base} ${i}`)) i++;
  return `${base} ${i}`;
}

// retoucher un thème fourni en crée une copie à soi
function editableTheme() {
  const t = currentTheme();
  if (!isPreset(t)) return t;
  const c = { ...t, id: newId(), name: nextName('Mon thème', studio.themes) };
  studio.themes.push(c);
  studio.theme = c.id;
  note('Copie créée : ' + c.name);
  renderStudioLists();
  return c;
}
function editableAmb() {
  const a = currentAmb();
  if (!isPreset(a)) return a;
  const c = { ...a, id: newId(), name: nextName('Ma scène', studio.ambs) };
  studio.ambs.push(c);
  studio.amb = c.id;
  note('Copie créée : ' + c.name);
  renderStudioLists();
  return c;
}

function applyTheme() {
  const t = currentTheme(), s = document.documentElement.style;
  s.setProperty('--paper', t.paper);
  s.setProperty('--ink', t.ink);
  s.setProperty('--accent', t.accent);
  s.setProperty('--muted', mixHex(t.ink, t.paper, 0.45));
  s.setProperty('--line', mixHex(t.ink, t.paper, 0.85));
  s.setProperty('--soft', mixHex(t.ink, t.paper, 0.91));
  s.setProperty('--round', t.round);
}

// ---------- décors 360° ----------

const decorImgs = {};
function decorImage(key) {
  if (!key || key === 'none') return null;
  if (!(key in decorImgs)) {
    decorImgs[key] = 'chargement';
    // une simple balise <img> recopiée dans une p5.Image (marche aussi en ouvrant le fichier sans serveur)
    const el = new Image();
    el.onload = () => {
      const img = createImage(el.naturalWidth, el.naturalHeight);
      img.drawingContext.drawImage(el, 0, 0);
      img.setModified(true);
      decorImgs[key] = img;
    };
    el.onerror = () => { decorImgs[key] = null; note('Décor introuvable'); };
    el.src = `decors/${key}.jpg`;
  }
  const img = decorImgs[key];
  return img && img !== 'chargement' ? img : null;
}

// ---------- rendu de l'ambiance (appelé par draw de sketch.js) ----------

const ambBackground = () => background(currentAmb().bg);

// décor 360° : grande sphère texturée centrée sur la caméra (c), sans lumière, puis on efface la profondeur
function drawSky(c) {
  const img = decorImage(currentAmb().decor);
  if (!img) return;
  push();
  noLights();
  noStroke();
  translate(c[0], c[1], c[2]);
  scale(-1, -1, 1);                 // vue de l'intérieur, image à l'endroit (haut du ciel en haut)
  texture(img);
  sphere(150, 48, 32);
  pop();
  drawingContext.clear(drawingContext.DEPTH_BUFFER_BIT);
}

// lumières de l'ambiance (remplacent celles du moteur, via ML.ext.lights)
function ambLights() {
  const a = currentAmb(), A = a.ambient;
  ambientLight(A * 0.95, A * 0.97, A);
  const h = radians(a.sunH), az = radians(35), w = a.warm, k = a.sun * 0.8;
  const col = w >= 0 ? [255, 255 - 55 * w, 255 - 125 * w] : [255 + 110 * w, 255 + 50 * w, 255];
  directionalLight(col[0] * k, col[1] * k, col[2] * k, -Math.cos(h) * Math.sin(az), -Math.sin(h), -Math.cos(h) * Math.cos(az));
  const f = A / 118 * 0.9;          // contre-jour léger, comme le moteur
  directionalLight(60 * f, 64 * f, 76 * f, 0.4, 0.5, 0.6);
}

// sol plein (uni ou matière) : une estrade de 16 × 16 m autour du point de départ (plus loin, la grille de texture scintille)
function drawSolidFloor() {
  const a = currentAmb(), half = 8, ox = 0, oz = 0, Y = -0.003;
  push();
  ambLights();
  noStroke();
  if (a.floor === 'uni') fill(mixHex(a.bg, lum(a.bg) < 0.5 ? '#ffffff' : '#000000', 0.12));
  else texture(matTexture(a.floor, null));
  beginShape(TRIANGLES);
  normal(0, 1, 0);
  const P = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].map(([i, j]) => [ox + i * half, oz + j * half]);
  for (const [x, z] of P) vertex(x, Y, z, x / TILE, z / TILE);
  endShape();
  pop();
}
const floorKind = () => currentAmb().floor;
// couleur des lignes et ombres selon le fond : claires sur fond sombre, sombres sur fond clair
const inkOnBg = () => lum(currentAmb().bg) < 0.5 ? 255 : 0;

// ---------- palette : onglets Matières, Ambiance, Thème ----------

const TABS = [['outils', 'Outils'], ['objets', 'Objets'], ['matieres', 'Matières'], ['ambiance', 'Ambiance'], ['theme', 'Thème']];
const studioGroups = {};

function buildStudio(group, btn) {
  buildObjets(group, btn);                       // onglet Objets (objets.js)
  let g = group('Matière <span>pour les blocs, sphères, cylindres et surfaces</span>', 'wrap mats', 'matieres');
  MATERIALS.forEach(m => btn(g, 'mat', m.key, `<i class="tile"></i>${m.name}`));
  studioGroups.mats = g;
  g = group('Couleur', 'wrap', 'matieres');
  COLORS.forEach(c => btn(g, 'color', c, ''));
  g = group('Réglage', 'wide', 'matieres');
  btn(g, 'tint', '', '');
  slider(g, 'mat.shine');
  g = group('Appliquer <span>pince un dessin déjà posé</span>', 'actions', 'matieres');
  btn(g, 'tool', 'paint', icon('paint') + 'Outil Matière');

  g = group('Ambiances', 'wrap list', 'ambiance');
  studioGroups.ambs = g;
  g = group('', 'actions', 'ambiance');
  btn(g, 'anew', '', icon('plus') + 'Nouvelle');
  btn(g, 'adel', '', icon('trash') + 'Supprimer');
  g = group('Décor 360°', 'decors', 'ambiance');
  DECOR_LIST.forEach(d => {
    const b = btn(g, 'adecor', d.key, `<i class="thumb"></i>${d.name}`);
    if (d.key !== 'none') b.querySelector('.thumb').style.backgroundImage = `url(decors/${d.key}.jpg)`;
  });
  g = group('Fond', 'wrap', 'ambiance');
  SWATCHES.forEach(c => { const b = btn(g, 'abg', c, ''); b.classList.add('swatch'); b.style.background = c; });
  g = group('Sol', 'wrap floors', 'ambiance');
  FLOORS.forEach(([k, l]) => btn(g, 'afloor', k, l));
  g = group('Lumière', 'wide', 'ambiance');
  ['amb.ambient', 'amb.sun', 'amb.sunH', 'amb.warm'].forEach(k => slider(g, k));

  g = group('Thèmes', 'wrap list', 'theme');
  studioGroups.themes = g;
  g = group('', 'actions', 'theme');
  btn(g, 'tnew', '', icon('plus') + 'Nouveau');
  btn(g, 'tdel', '', icon('trash') + 'Supprimer');
  g = group('Modifier <span>choisis une teinte, puis sa couleur</span>', '', 'theme');
  THEME_ROLES.forEach(([k, l]) => btn(g, 'trole', k, `<i class="dot"></i>${l}`));
  g = group('', 'wrap', 'theme');
  SWATCHES.forEach(c => { const b = btn(g, 'tcolor', c, ''); b.classList.add('swatch'); b.style.background = c; });
  g = group('', 'wide', 'theme');
  slider(g, 'theme.round');

  // glissières à la souris (la main passe par updateGestures)
  UI.panel.addEventListener('pointerdown', e => {
    const s = e.target.closest && e.target.closest('.slider');
    if (!s || e.pointerType === 'touch') return;
    sliderFrom(s, e.clientX);
    const move = ev => sliderFrom(s, ev.clientX);
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    e.preventDefault();
  });
  renderStudioLists();
}

function slider(g, key) {
  const [label] = SLIDERS[key];
  const s = document.createElement('div');
  s.className = 'slider';
  s.dataset.key = key;
  s.innerHTML = `<b>${label}</b><span class="track"><i></i></span><em></em>`;
  g.appendChild(s);
}

function renderStudioLists() {
  if (!studioGroups.themes) return;
  const list = (g, items, kind, face) => {
    g.innerHTML = '';
    items.forEach(x => {
      const b = document.createElement('button');
      b.dataset.kind = kind;
      b.dataset.val = x.id;
      b.innerHTML = face(x) + `<span class="name">${x.name}</span>`;
      b.onclick = () => UI.pressButton(kind, x.id);
      g.appendChild(b);
    });
  };
  list(studioGroups.themes, allThemes(), 'theme', t =>
    `<span class="dots" style="background:${t.paper}"><i style="background:${t.ink}"></i><i style="background:${t.accent}"></i></span>`);
  list(studioGroups.ambs, allAmbs(), 'amb', a =>
    `<span class="amb" style="background:${a.bg}${a.decor !== 'none' ? ` url(decors/${a.decor}.jpg) center/cover` : ''}"></span>`);
  refreshStudio();
}

// met à jour les boutons et glissières des onglets (appelé par refreshMenu)
function refreshStudio() {
  const t = currentTheme(), a = currentAmb();
  for (const [k, armed] of Object.entries(delArmed)) if (armed && millis() - armed > 2500) delArmed[k] = 0;
  UI.panel.querySelectorAll('section[data-tab]').forEach(s => { s.hidden = s.dataset.tab !== studio.tab; });
  UI.panel.querySelectorAll('button').forEach(b => {
    const { kind, val } = b.dataset;
    refreshObjet(b);
    if (kind === 'tab') b.classList.toggle('on', studio.tab === val);
    if (kind === 'mat') {
      b.classList.toggle('on', state.mat === val);
      b.querySelector('.tile').style.background = val === 'uni' ? state.color
        : `url(${matThumb(val, state.tint ? state.color : null)}) center/cover`;
    }
    if (kind === 'tint') b.innerHTML = `<i class="dot" style="background:${state.tint ? state.color : 'transparent'}"></i>` +
      (state.tint ? 'Teinté par la couleur' : 'Couleurs naturelles');
    if (kind === 'theme') b.classList.toggle('on', t.id === val);
    if (kind === 'amb') b.classList.toggle('on', a.id === val);
    if (kind === 'adecor') b.classList.toggle('on', a.decor === val);
    if (kind === 'abg') b.classList.toggle('on', a.bg === val);
    if (kind === 'afloor') b.classList.toggle('on', a.floor === val);
    if (kind === 'trole') {
      b.classList.toggle('on', studio.trole === val);
      b.querySelector('.dot').style.background = t[val];
    }
    if (kind === 'tcolor') b.classList.toggle('on', t[studio.trole] === val);
    if (kind === 'tdel' || kind === 'adel') {
      const which = kind === 'tdel' ? 'theme' : 'amb', cur = which === 'theme' ? t : a;
      b.disabled = isPreset(cur);
      b.innerHTML = icon('trash') + (delArmed[which] ? 'Sûr ?' : 'Supprimer');
      b.classList.toggle('danger', !!delArmed[which]);
    }
  });
  UI.panel.querySelectorAll('.slider').forEach(s => {
    const [, min, max, , fmt] = SLIDERS[s.dataset.key], v = sliderValue(s.dataset.key);
    s.querySelector('.track i').style.width = (100 * (v - min) / (max - min)) + '%';
    s.querySelector('em').textContent = fmt(v);
  });
}

function sliderValue(key) {
  const [obj, k] = key.split('.');
  if (obj === 'mat') return state.shine;
  if (obj === 'obj') return state.objScale;
  if (obj === 'pen') return state.reach;
  if (obj === 'theme') return currentTheme()[k];
  return currentAmb()[k];
}

function sliderAt(pt) {
  if (!pt || !UI.menuOpen) return null;
  const el = document.elementFromPoint(pt.x, pt.y);
  return el && el.closest ? el.closest('#menu .slider') : null;
}

// règle une glissière d'après la position x (souris ou main)
function sliderFrom(s, x) {
  const key = s.dataset.key, [, min, max, step] = SLIDERS[key];
  const r = s.querySelector('.track').getBoundingClientRect();
  if (!r.width) return;                              // palette pas encore affichée
  let v = min + clamp01((x - r.left) / r.width) * (max - min);
  v = Math.round(v / step) * step;
  v = +Math.max(min, Math.min(max, v)).toFixed(3);
  if (v === sliderValue(key)) return;
  const [obj, k] = key.split('.');
  if (obj === 'mat') state.shine = v;
  if (obj === 'obj') state.objScale = v;
  if (obj === 'pen') { state.reach = v; localStorage.setItem('ml-reach', v); }
  if (obj === 'theme') { editableTheme()[k] = v; applyTheme(); }
  if (obj === 'amb') editableAmb()[k] = v;
  syncStudio();
}

// boutons des onglets ; renvoie true si le bouton était pour l'atelier
function studioPress(kind, val) {
  if (kind !== 'tdel') delArmed.theme = 0;
  if (kind !== 'adel') delArmed.amb = 0;
  const o = objetsPress(kind, val);
  if (o === 'done') return true;
  if (o) { syncStudio(); return true; }
  switch (kind) {
    case 'tab': studio.tab = val; break;
    case 'mat': state.mat = val; state.shine = MAT[val].shine; break;
    case 'tint': state.tint = !state.tint; break;
    case 'theme': studio.theme = val; applyTheme(); break;
    case 'amb': studio.amb = val; break;
    case 'tnew': {
      const c = { ...currentTheme(), id: newId(), name: nextName('Mon thème', studio.themes) };
      studio.themes.push(c); studio.theme = c.id; note('Créé : ' + c.name); renderStudioLists(); break;
    }
    case 'anew': {
      const c = { ...currentAmb(), id: newId(), name: nextName('Ma scène', studio.ambs) };
      studio.ambs.push(c); studio.amb = c.id; note('Créée : ' + c.name); renderStudioLists(); break;
    }
    case 'tdel': case 'adel': {
      const which = kind === 'tdel' ? 'theme' : 'amb';
      const cur = which === 'theme' ? currentTheme() : currentAmb();
      if (isPreset(cur)) { note('Les modèles fournis restent'); break; }
      if (!delArmed[which]) { delArmed[which] = millis(); break; }
      delArmed[which] = 0;
      if (which === 'theme') { studio.themes = studio.themes.filter(x => x !== cur); studio.theme = 'papier'; applyTheme(); }
      else { studio.ambs = studio.ambs.filter(x => x !== cur); studio.amb = 'nuit'; }
      note('Supprimé : ' + cur.name);
      renderStudioLists();
      break;
    }
    case 'adecor': editableAmb().decor = val; decorImage(val); break;
    case 'abg': editableAmb().bg = val; break;
    case 'afloor': editableAmb().floor = val; break;
    case 'trole': studio.trole = val; break;
    case 'tcolor': editableTheme()[studio.trole] = val; applyTheme(); break;
    default: return false;
  }
  syncStudio();
  return true;
}

// après un changement : listes (pastilles), boutons, sauvegarde
function syncStudio() {
  const t = currentTheme(), a = currentAmb();
  UI.panel.querySelectorAll('button[data-kind=theme]').forEach(b => {
    if (b.dataset.val !== t.id) return;
    const d = b.querySelector('.dots');
    d.style.background = t.paper;
    d.children[0].style.background = t.ink;
    d.children[1].style.background = t.accent;
  });
  UI.panel.querySelectorAll('button[data-kind=amb]').forEach(b => {
    if (b.dataset.val === a.id) b.querySelector('.amb').style.background =
      a.bg + (a.decor !== 'none' ? ` url(decors/${a.decor}.jpg) center/cover` : '');
  });
  studio.mat = state.mat; studio.tint = state.tint; studio.shine = state.shine;
  saveStudio();
  UI.refreshMenu();
}

// petit message dans la barre de la palette
function note(msg) {
  const h = UI.panel && UI.panel.querySelector('header .handle');
  if (!h) return;
  h.textContent = msg;
  clearTimeout(noteT);
  noteT = setTimeout(() => { h.textContent = 'Palette'; }, 1800);
}

// raccourcis clavier : T = thème suivant, E = ambiance suivante
function cycleStudio(which) {
  const list = which === 'theme' ? allThemes() : allAmbs();
  const cur = which === 'theme' ? studio.theme : studio.amb;
  const next = list[(list.findIndex(x => x.id === cur) + 1) % list.length];
  if (which === 'theme') { studio.theme = next.id; applyTheme(); } else { studio.amb = next.id; decorImage(next.decor); }
  flash((which === 'theme' ? 'Thème : ' : 'Ambiance : ') + next.name);
  syncStudio();
}

function initStudio() {
  Object.assign(state, { mat: 'uni', tint: false, shine: MAT.uni.shine, preset: 'maison', objScale: 1, objRot: 0 });
  Object.assign(ML.ICON_PATHS, {
    paint: ['M4 4h11v6H4z', 'M15 7h3v6h-7v3', 'M10 16h2v5h-2z'],
    place: ['M4 11 12 4l8 7', 'M6 10v10h12V10', 'M10 20v-6h4v6'],
    plus: ['M12 5v14M5 12h14'],
  });
  ML.ext.draw = extDraw;
  ML.ext.hits = (it, q, tol) => it.kind === 'object' && hitObject(it, q, tol / it.sc);
  ML.ext.lights = ambLights;
  textureMode(NORMAL);
  textureWrap(REPEAT);
  loadStudio();
  state.mat = studio.mat;
  state.tint = studio.tint;
  state.shine = studio.shine;
  applyTheme();
  decorImage(currentAmb().decor);
}
