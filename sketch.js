// Main Levée • version ordinateur : dessin 3D à la main (MediaPipe HandLandmarker + p5 WEBGL)
//
// Main qui dessine (ta main droite, ou la seule main visible) :
//   pincer pouce + index      -> utiliser l'outil
//   V tenu immobile (index + majeur) -> ouvrir / fermer la palette
//   palette ouverte : le rond suit la main, pincer = cliquer, pincer la barre du haut = déplacer la palette,
//   pincer une glissière et bouger = régler, pincer le fond de la palette et tirer = faire défiler
//   poing bien fermé 1,2 s    -> tout effacer
// Deuxième main (navigation) :
//   main ouverte qui bouge    -> tourner autour du dessin
//   pincer et tirer           -> déplacer la scène
// Les deux mains pincées      -> écarter = zoomer, rapprocher = dézoomer (et déplacer)
// N'importe quelle main : index + majeur tendus, glisser vite vers la gauche -> annuler, vers la droite -> rétablir
// Téléphone (même code) : caméra frontale, téléphone posé face à toi. Au doigt : 1 doigt = tourner,
//   2 doigts = zoomer / déplacer, tap à 2 doigts = annuler, tap à 3 doigts = rétablir.
// Secours clavier / souris : M palette, C effacer, Z annuler, Y rétablir, 0 recentrer, T thème suivant, E ambiance suivante, R tourner l'objet à poser,
//   glisser = tourner, molette = zoom.
// Palette, onglet Objets (maison, lit, pot de fleur… tout faits) : voir objets.js.
// Palette, onglets Matières / Ambiance / Thème : voir studio.js (matières des blocs, décors, thèmes à créer soi-même).

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const COLORS = ['#ffffff', '#38bdf8', '#f472b6', '#facc15', '#4ade80', '#fb923c', '#a78bfa', '#1f1f1f'];
const SIZES = { S: 3, M: 8, L: 16 };
const DRAW_TOOLS = [['pencil', 'Crayon'], ['brush', 'Pinceau'], ['fill', 'Remplir'], ['eraser', 'Gomme'], ['grab', 'Déplacer'], ['paint', 'Matière']];
const SHAPE_TOOLS = [['ruler', 'Règle'], ['cube', 'Cube'], ['sphere', 'Sphère'], ['cylinder', 'Cylindre']];
const TOOLS = [...DRAW_TOOLS, ...SHAPE_TOOLS, ['place', 'Poser']];
const FLOOR_Y = 300;

const state = { tool: 'brush', color: COLORS[1], size: 'M', wire: false, mat: 'uni', tint: false, shine: 0.25,
  preset: 'maison', objScale: 1, objRot: 0 };   // objet à poser : voir objets.js   // matière : voir studio.js

let video, landmarker, lastT = -1;
let hands = [];
let items = [], undoStack = [], redoStack = [], action = null, actionT = 0;
let flashText = '', flashT = -1e9;
let swipes = [null, null];        // glissé à deux doigts, une mémoire par main
let rotX = -0.35, rotY = 0.5, tRotX = -0.35, tRotY = 0.5;
const MOBILE = matchMedia('(pointer: coarse)').matches;
let zoom = 1, tZoom = 1, zoom0 = 1, pan = { x: 0, y: 0 }, tPan = { x: 0, y: 0 };
let cur3d = null;          // position 3D lissée, repère caméra
let screenPt = null;        // position 2D lissée à l'écran (pour la palette)
let pinching = false, blocked = false, lastPinchT = -1e9;
let navPinch = false, navGrab = null, twoHand = null;
let palmPrev = null;
let fistStart = 0;
let peaceStart = 0, peaceFired = false, peaceAt = null;
const SWIPE_MS = 450, SWIPE_DIST = 1.1;   // glissé : plus d'une taille de paume en moins de 450 ms
let menuOpen = false, clearArmed = 0, toolChangedAt = 0;
let panelDrag = null, sliderDrag = null, scrollDrag = null;
let ghost = null;          // aperçu de l'objet à poser
let hud, dot, chip, hintEl, panel, statusMsg = 'Chargement du modèle…';

function setup() {
  if (MOBILE) pixelDensity(1);                    // téléphone : on ménage le GPU pour MediaPipe
  const cnv = createCanvas(windowWidth, windowHeight, WEBGL);
  fitView();
  zoom = tZoom;
  setupTouch(cnv.elt);
  hud = document.getElementById('hud');
  dot = document.getElementById('dot');
  chip = document.getElementById('chip');
  hintEl = document.getElementById('hint');
  panel = document.getElementById('menu');
  chip.onclick = () => toggleMenu();
  initStudio();
  buildMenu();
  video = createCapture({ audio: false, video: { facingMode: 'user', width: 640, height: 480 } });
  video.size(320, 240);
  video.elt.setAttribute('playsinline', '');      // iPhone : pas de lecture plein écran
  video.elt.muted = true;
  video.id('cam');
  initLandmarker();
}

async function initLandmarker() {
  try {
    const vision = await import(`${MP}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    landmarker = await vision.HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 2,
    });
    statusMsg = 'Prêt';
  } catch (e) {
    statusMsg = 'Erreur MediaPipe : ' + e.message;
    console.error(e);
  }
}

// ---------- palette (HTML, pilotée au curseur de la main) ----------

const ICON_PATHS = {
  grab: ['M12 3v18M3 12h18', 'M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3'],
  pencil: ['M4 20l1.2-4.2L16.5 4.5a2.1 2.1 0 0 1 3 3L8.2 18.8z', 'M14.5 6.5l3 3'],
  brush: ['M4 20c2.5 0 4-1.5 4-3.5S9.5 13 11 13s3 1.5 3 3', 'M11 13 20 4'],
  fill: ['M11 3 4 10l6.5 6.5a2 2 0 0 0 2.8 0L19 10.8z', 'M4 10h15', 'M20.5 15.5s1.5 1.8 1.5 3a1.5 1.5 0 0 1-3 0c0-1.2 1.5-3 1.5-3z'],
  ruler: ['M3 17 17 3l4 4L7 21z', 'm7 13 2 2M10 10l2 2M13 7l2 2'],
  cube: ['M12 3 20 7.5v9L12 21l-8-4.5v-9z', 'M12 12 20 7.5M12 12 4 7.5M12 12v9'],
  sphere: ['M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0', 'M3.5 12a8.5 3.2 0 1 0 17 0a8.5 3.2 0 1 0 -17 0'],
  cylinder: ['M4 6a8 3 0 1 0 16 0a8 3 0 1 0 -16 0', 'M4 6v12a8 3 0 0 0 16 0V6'],
  eraser: ['M8 20h12', 'M4.5 15.5 14 6l5 5-8.5 8.5H8z', 'm9.5 10.5 5 5'],
  undo: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  redo: ['M15 14l5-5-5-5', 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13'],
  trash: ['M4 7h16M10 11v6M14 11v6', 'M6 7l1 13h10l1-13M9 7V4h6v3'],
  close: ['M6 6l12 12M18 6 6 18'],
  paint: ['M4 4h11v6H4z', 'M15 7h3v6h-7v3', 'M10 16h2v5h-2z'],
  plus: ['M12 5v14M5 12h14'],
  place: ['M4 11 12 4l8 7', 'M6 10v10h12V10', 'M10 20v-6h4v6'],
};
const icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[n].map(d => `<path d="${d}"/>`).join('')}</svg>`;

function buildMenu() {
  const head = document.createElement('header');
  head.innerHTML = '<span class="handle">Palette</span>';
  panel.appendChild(head);
  const tabs = document.createElement('nav');
  tabs.className = 'tabs';
  panel.appendChild(tabs);
  const group = (title, cls = '', tab = 'outils') => {
    const s = document.createElement('section');
    s.dataset.tab = tab;
    s.innerHTML = title ? `<h2>${title}</h2>` : '';
    const g = document.createElement('div');
    g.className = 'group ' + cls;
    s.appendChild(g);
    panel.appendChild(s);
    return g;
  };
  const btn = (g, kind, val, label) => {
    const b = document.createElement('button');
    b.dataset.kind = kind;
    b.dataset.val = val;
    b.innerHTML = label;
    if (kind === 'color') b.style.background = val;
    b.onclick = () => pressButton(kind, val);
    g.appendChild(b);
    return b;
  };
  btn(head, 'close', '', icon('close'));
  TABS.forEach(([v, l]) => btn(tabs, 'tab', v, l));
  let g = group('Dessin');
  DRAW_TOOLS.forEach(([v, l]) => btn(g, 'tool', v, icon(v) + l));
  g = group('Formes');
  SHAPE_TOOLS.forEach(([v, l]) => btn(g, 'tool', v, icon(v) + l));
  g = group('Couleur');
  COLORS.forEach(c => btn(g, 'color', c, ''));
  g = group('Épaisseur');
  Object.entries(SIZES).forEach(([k, w]) => btn(g, 'size', k, `<i style="width:${w + 4}px;height:${w + 4}px"></i>`));
  btn(g, 'wire', '', 'Plein');
  g = group('Actions <span>2 doigts : ← annuler, → rétablir</span>', 'actions');
  btn(g, 'undo', '', icon('undo') + 'Annuler');
  btn(g, 'redo', '', icon('redo') + 'Rétablir');
  btn(g, 'clear', '', icon('trash') + 'Vider');
  buildStudio(group, btn);

  // déplacer la palette à la souris (la main : pincer la barre du haut)
  head.addEventListener('mousedown', e => {
    if (e.target.closest('button')) return;
    const r = panel.getBoundingClientRect();
    panelDrag = { dx: e.clientX - r.left, dy: e.clientY - r.top, mouse: true };
    e.preventDefault();
  });
  addEventListener('mousemove', e => { if (panelDrag && panelDrag.mouse) movePanel(e.clientX, e.clientY); });
  addEventListener('mouseup', () => { if (panelDrag && panelDrag.mouse) panelDrag = null; });
  refreshMenu();
}

function movePanel(x, y) {
  const r = panel.getBoundingClientRect();
  panel.style.left = constrain(x - panelDrag.dx, 8, innerWidth - r.width - 8) + 'px';
  panel.style.top = constrain(y - panelDrag.dy, 8, innerHeight - r.height - 8) + 'px';
}

function refreshMenu() {
  if (clearArmed && millis() - clearArmed > 2500) clearArmed = 0;
  document.querySelectorAll('#menu button').forEach(b => {
    const { kind, val } = b.dataset;
    const on = (kind === 'tool' && state.tool === val) || (kind === 'color' && state.color === val)
      || (kind === 'size' && state.size === val);
    b.classList.toggle('on', on);
    if (kind === 'wire') b.textContent = state.wire ? 'Fil de fer' : 'Plein';
    if (kind === 'clear') { b.innerHTML = icon('trash') + (clearArmed ? 'Sûr ?' : 'Vider'); b.classList.toggle('danger', !!clearArmed); }
  });
  refreshStudio();
  const tool = state.tool === 'place' ? OBJ[state.preset].ico + ' ' + OBJ[state.preset].name : TOOLS.find(t => t[0] === state.tool)[1];
  const sw = state.mat === 'uni' ? state.color : `url(${matThumb(state.mat, state.tint ? state.color : null)}) center/cover`;
  chip.innerHTML = `<span class="ic">${icon(state.tool)}</span>${tool}` +
    `<span class="sw" style="background:${sw}"></span>${state.size}<kbd>V</kbd>`;
}

function toggleMenu(open = !menuOpen) {
  menuOpen = open;
  toolEnd();
  pinching = blocked = false;
  clearArmed = 0;
  panelDrag = sliderDrag = scrollDrag = null;
  panel.classList.toggle('open', menuOpen);
  refreshMenu();
}

function pressButton(kind, val) {
  if (kind !== 'clear') clearArmed = 0;
  if (studioPress(kind, val)) return;              // onglets Matières, Ambiance, Thème
  if (kind === 'tool') { state.tool = val; toolChangedAt = millis(); toggleMenu(false); }   // choisir un outil referme la palette
  if (kind === 'color') state.color = val;
  if (kind === 'size') state.size = val;
  if (kind === 'wire') state.wire = !state.wire;
  if (kind === 'undo') undo();
  if (kind === 'redo') redo();
  if (kind === 'close') toggleMenu(false);
  if (kind === 'clear') {
    if (clearArmed) { clearAll(); clearArmed = 0; }
    else clearArmed = millis();
  }
  refreshMenu();
}

// bouton de la palette sous un point de l'écran (ou null)
function buttonAt(pt) {
  if (!pt || !menuOpen) return null;
  const el = document.elementFromPoint(pt.x, pt.y);
  return el && el.closest ? el.closest('#menu button') : null;
}
function inPanel(pt) {
  if (!pt || !menuOpen) return false;
  const el = document.elementFromPoint(pt.x, pt.y);
  return !!(el && el.closest && el.closest('#menu'));
}
function gripAt(pt) {
  if (!pt || !menuOpen) return false;
  const el = document.elementFromPoint(pt.x, pt.y);
  return !!(el && el.closest && el.closest('#menu header'));
}

// la zone utile de la webcam (centre) couvre tout l'écran : pas besoin d'aller au bord du cadre
function remap(p) {
  return { x: constrain((p.x - 0.15) / 0.7, 0, 1), y: constrain((p.y - 0.12) / 0.7, 0, 1) };
}

// ---------- détection ----------

function detectHands() {
  const v = video.elt;
  if (!landmarker || v.readyState < 2) return;
  const t = performance.now();
  if (t <= lastT) return;
  lastT = t;
  hands = landmarker.detectForVideo(v, t).landmarks || [];
}

function aspect() {
  const v = video.elt;
  return v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 4 / 3;
}

function dist2(a, b) {
  const ar = aspect();
  return Math.hypot((a.x - b.x) * ar, a.y - b.y);
}

// doigt tendu si le bout est nettement plus loin du poignet que l'articulation
function extended(h, tip, pip) {
  return dist2(h[0], h[tip]) > dist2(h[0], h[pip]) * 1.15;
}

function classify(h) {
  const scale = dist2(h[0], h[9]);               // poignet -> base du majeur
  const pinch = dist2(h[4], h[8]) / scale;
  const idx = extended(h, 8, 6), mid = extended(h, 12, 10);
  const ring = extended(h, 16, 14), pink = extended(h, 20, 18);
  // poing : les 4 doigts vraiment repliés (bout plus près du poignet que la 2e phalange)
  // et l'index rentré dans la paume. Un pincement garde l'index sorti, donc ce n'est jamais un poing.
  const palmC = [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + h[i].x / 5, y: s.y + h[i].y / 5 }), { x: 0, y: 0 });
  const curled = [[8, 6], [12, 10], [16, 14], [20, 18]].every(([t, p]) => dist2(h[0], h[t]) < dist2(h[0], h[p]));
  const fist = curled && dist2(h[8], palmC) < scale * 0.6;
  return {
    h, scale, pinch, fist, idx,
    palm: idx && mid && ring && pink && pinch > 0.5,
    peace: idx && mid && !ring && !pink,
  };
}

// point de pincement en pixels écran
function pinchScreen(c) {
  const rp = remap({ x: (c.h[4].x + c.h[8].x) / 2, y: (c.h[4].y + c.h[8].y) / 2 });
  return { x: (1 - rp.x) * width, y: rp.y * height };
}

// repère caméra : x,y en pixels autour du centre, z selon la taille de la main
function toCam(raw, scale) {
  const p = remap(raw);
  return createVector(
    (0.5 - p.x) * width,                          // miroir
    (p.y - 0.5) * height,
    map(scale, 0.12, 0.32, -400, 400, true)
  );
}

// repère caméra -> repère monde (inverse de translate(pan), scale(zoom), rotateX(rotX), rotateY(rotY))
function camToWorld(c) {
  const x0 = (c.x - pan.x) / zoom, y0 = (c.y - pan.y) / zoom, z0 = c.z / zoom;
  const cx = Math.cos(-rotX), sx = Math.sin(-rotX);
  const y1 = y0 * cx - z0 * sx;
  const z1 = y0 * sx + z0 * cx;
  const cy = Math.cos(-rotY), sy = Math.sin(-rotY);
  return createVector(x0 * cy + z1 * sy, y1, -x0 * sy + z1 * cy);
}

// ---------- historique ----------

function record(h) { undoStack.push(h); redoStack = []; }
function addItem(it) { items.push(it); record({ type: 'add', objs: [it] }); }

// décale un élément (traits, formes) d'un vecteur
function shiftItem(it, d) {
  if (it.pts) it.pts.forEach(q => q.add(d));
  if (it.a) it.a.add(d);
  if (it.b) it.b.add(d);
}

function apply(h, reverse) {
  if (h.type === 'move') { shiftItem(h.objs[0], reverse ? p5.Vector.mult(h.delta, -1) : h.delta); return; }
  if (h.type === 'mat') { Object.assign(h.objs[0], reverse ? h.from : h.to); return; }
  const add = (h.type === 'add') !== reverse;
  if (add) items.push(...h.objs);
  else items = items.filter(i => !h.objs.includes(i));
}
function undo() {
  const h = undoStack.pop();
  if (!h) { flash('Rien à annuler'); return; }
  apply(h, true);
  redoStack.push(h);
  flash('Annulé');
}
function redo() {
  const h = redoStack.pop();
  if (!h) { flash('Rien à rétablir'); return; }
  apply(h, false);
  undoStack.push(h);
  flash('Rétabli');
}
function flash(t) { flashText = t; flashT = millis(); }

function clearAll() {
  if (!items.length) return;
  record({ type: 'remove', objs: items });
  items = [];
}

// ---------- outils ----------

const SHAPES = ['ruler', 'cube', 'sphere', 'cylinder'];

// aimante la direction sur les axes X / Y / Z si on est à moins de 8°
function snap(a, b) {
  const d = p5.Vector.sub(b, a);
  const len = d.mag();
  if (len < 1) return b.copy();
  for (const ax of [createVector(1, 0, 0), createVector(0, 1, 0), createVector(0, 0, 1)]) {
    const c = d.dot(ax) / len;
    if (Math.abs(c) > Math.cos(radians(8))) return p5.Vector.add(a, ax.mult(Math.sign(c) * len));
  }
  return b.copy();
}

function distToSegment(p, a, b) {
  const ab = p5.Vector.sub(b, a);
  const t = constrain(p5.Vector.sub(p, a).dot(ab) / Math.max(ab.magSq(), 1e-6), 0, 1);
  return p5.Vector.dist(p, p5.Vector.add(a, ab.mult(t)));
}

function hitTest(p) {
  const tol = 25 / zoom;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.type === 'group' && hitObject(it, p, tol)) return it;
    if (it.type === 'stroke' && it.pts.some(q => p5.Vector.dist(q, p) < tol + it.w)) return it;
    if (it.type === 'fill' && it.pts.some(q => p5.Vector.dist(q, p) < tol * 2)) return it;
    if (it.type === 'line' && distToSegment(p, it.a, it.b) < tol + it.w) return it;
    if (it.type === 'sphere' && p5.Vector.dist(p, it.a) < it.r + tol) return it;
    if (it.type === 'cylinder') {
      const r = Math.hypot(it.b.x - it.a.x, it.b.z - it.a.z);
      if (Math.hypot(p.x - it.a.x, p.z - it.a.z) < r + tol
        && p.y > Math.min(it.a.y, it.b.y) - tol && p.y < Math.max(it.a.y, it.b.y) + tol) return it;
    }
    if (it.type === 'cube') {
      const inside = ['x', 'y', 'z'].every(k =>
        p[k] > Math.min(it.a[k], it.b[k]) - tol && p[k] < Math.max(it.a[k], it.b[k]) + tol);
      if (inside) return it;
    }
  }
  return null;
}

function eraseAt(p) {
  const it = hitTest(p);
  if (!it) return;
  items = items.filter(i => i !== it);
  record({ type: 'remove', objs: [it] });
}

// outil Matière : donne la matière et la couleur en cours au dessin pincé (les traits ne prennent que la couleur)
const matOf = o => ({ color: o.color, mat: o.mat || 'uni', tint: !!o.tint, shine: o.shine ?? null });
function paintAt(p) {
  const hit = hitTest(p);
  const it = hit && hit.type === 'group' ? partAt(hit, p, 25 / zoom) : hit;   // objet : seulement la pièce visée
  if (!it || action.done.has(it)) return;
  action.done.add(it);
  const from = matOf(it), to = matOf(state);
  if (JSON.stringify(from) === JSON.stringify(to)) return;
  Object.assign(it, to);
  record({ type: 'mat', objs: [it], from, to });
}

// point de pose d'un objet : sa base au curseur, aimantée au sol quand on en est proche
function placeAt(p) {
  const q = p.copy();
  if (q.y > FLOOR_Y - 90) q.y = FLOOR_Y;
  return q;
}

function toolStart(p) {
  const base = { color: state.color, w: SIZES[state.size], wire: state.wire, mat: state.mat, tint: state.tint, shine: state.shine };
  const t = state.tool;
  actionT = millis();
  if (t === 'eraser') { action = { type: 'eraser' }; eraseAt(p); return; }
  if (t === 'place') {
    const it = makeObject(state.preset, placeAt(p), state.objScale, state.objRot);
    items.push(it);
    action = { type: 'place', it, x0: p.x, ry0: it.ry };
    return;
  }
  if (t === 'paint') {
    action = { type: 'paint', done: new Set() };
    paintAt(p);
    if (!action.done.size) flash('Rien à peindre ici');
    return;
  }
  if (t === 'grab') {
    const it = hitTest(p);
    action = { type: 'grab', it, last: p.copy(), total: createVector(0, 0, 0) };
    if (!it) flash('Rien à attraper ici');
    return;
  }
  if (t === 'pencil') action = { ...base, type: 'stroke', style: 'pencil', w: Math.max(1.5, base.w * 0.35), pts: [p] };
  if (t === 'brush') action = { ...base, type: 'stroke', style: 'brush', pts: [p] };
  if (t === 'fill') action = { ...base, type: 'fill', pts: [p] };
  if (t === 'ruler') action = { ...base, type: 'line', a: p, b: p.copy() };
  if (t === 'cube') action = { ...base, type: 'cube', a: p, b: p.copy() };
  if (t === 'sphere') action = { ...base, type: 'sphere', a: p, r: 0 };
  if (t === 'cylinder') action = { ...base, type: 'cylinder', a: p, b: p.copy() };
}

function toolMove(p) {
  if (!action) return;
  if (action.type === 'eraser') eraseAt(p);
  if (action.type === 'paint') paintAt(p);
  if (action.type === 'place') {           // garder pincé et glisser de côté = tourner l'objet (crans de 15°)
    const step = PI / 12;
    action.it.ry = Math.round((action.ry0 + (p.x - action.x0) * 0.012) / step) * step;
  }
  if (action.type === 'grab' && action.it) {
    const d = p5.Vector.sub(p, action.last);
    shiftItem(action.it, d);
    action.total.add(d);
    action.last = p.copy();
  }
  if (action.type === 'stroke' || action.type === 'fill') {
    const last = action.pts[action.pts.length - 1];
    if (p5.Vector.dist(last, p) > 4) action.pts.push(p);
  }
  if (action.type === 'line') action.b = snap(action.a, p);
  if (action.type === 'cube' || action.type === 'cylinder') action.b = p;
  if (action.type === 'sphere') action.r = p5.Vector.dist(action.a, p);
}

function toolEnd() {
  if (!action) return;
  const a = action;
  action = null;
  if (a.type === 'eraser' || a.type === 'paint') return;
  if (a.type === 'place') { record({ type: 'add', objs: [a.it] }); return; }
  if (a.type === 'grab') {
    if (a.it && a.total.mag() > 2) record({ type: 'move', objs: [a.it], delta: a.total });
    return;
  }
  const big = a.type === 'stroke' ? a.pts.length > 1
    : a.type === 'fill' ? a.pts.length > 2
    : a.type === 'sphere' ? a.r > 5
    : p5.Vector.dist(a.a, a.b) > 5;
  if (big) addItem(a);
}

// ---------- logique des gestes ----------

function updateGestures() {
  if (!hands.length) {
    toolEnd();
    cur3d = screenPt = palmPrev = navGrab = twoHand = null;
    swipes = [null, null];
    if (panelDrag && !panelDrag.mouse) panelDrag = null;
    sliderDrag = scrollDrag = null;
    pinching = blocked = peaceFired = navPinch = false;
    fistStart = peaceStart = 0;
    return 'aucune main';
  }

  // main qui dessine = ta main droite (à gauche de l'image brute, la webcam n'est pas en miroir)
  const g = hands.map(classify).sort((a, b) => a.h[0].x - b.h[0].x);
  const main = g[0], nav = g[1] || null;

  // annuler / rétablir : index + majeur tendus (pouce écarté), la main glisse vite vers la gauche ou la droite
  g.forEach((c, i) => {
    if (!c.peace || c.pinch < 0.45 || (i === 0 && pinching)) { swipes[i] = null; return; }
    const x = (1 - c.h[9].x) * aspect(), t = millis(), s = swipes[i];   // x vers ta droite
    if (!s) { swipes[i] = { x0: x, t0: t, done: false }; return; }
    if (s.done) return;
    if (t - s.t0 > SWIPE_MS) { s.x0 = x; s.t0 = t; return; }          // trop lent : ce n'est pas un glissé
    const dx = (x - s.x0) / c.scale;
    if (Math.abs(dx) > SWIPE_DIST) {
      s.done = true;
      if (i === 0) peaceFired = true;                                   // un glissé n'ouvre jamais la palette
      if (!action && !twoHand) { if (dx < 0) undo(); else redo(); }
    }
  });

  // palette : V tenu immobile 0,5 s pour ouvrir / fermer
  if (main.peace) {
    const at = { x: main.h[9].x * aspect(), y: main.h[9].y };
    if (!peaceStart || Math.hypot(at.x - peaceAt.x, at.y - peaceAt.y) > main.scale * 0.35) { peaceStart = millis(); peaceAt = at; }
    if (!peaceFired && millis() - peaceStart > 500) { toggleMenu(); peaceFired = true; }
  } else {
    peaceStart = 0;
    peaceFired = false;
  }

  // curseur au point de pincement de la main qui dessine
  const pp = { x: (main.h[4].x + main.h[8].x) / 2, y: (main.h[4].y + main.h[8].y) / 2 };
  const target = toCam(pp, main.scale);
  if (!cur3d) cur3d = target.copy();
  cur3d.x = lerp(cur3d.x, target.x, 0.4);
  cur3d.y = lerp(cur3d.y, target.y, 0.4);
  cur3d.z = lerp(cur3d.z, target.z, 0.15);       // z bruité, lissé plus fort
  const sp = pinchScreen(main);
  screenPt = screenPt ? { x: lerp(screenPt.x, sp.x, 0.4), y: lerp(screenPt.y, sp.y, 0.4) } : sp;

  // pincements avec hystérésis
  const was = pinching;
  if (!pinching && main.pinch < 0.3 && !main.fist && !main.peace) pinching = true;
  else if (pinching && (main.pinch > 0.45 || main.fist)) pinching = false;
  if (pinching) lastPinchT = millis();
  if (nav && !navPinch && nav.pinch < 0.3 && !nav.fist) navPinch = true;
  else if (!nav || (navPinch && nav.pinch > 0.45)) navPinch = false;
  const navPt = nav ? pinchScreen(nav) : null;

  // deux mains pincées : écarter = zoomer, rapprocher = dézoomer, bouger ensemble = déplacer
  if (pinching && navPinch && !menuOpen) {
    const d = Math.hypot(sp.x - navPt.x, sp.y - navPt.y);
    const mid = { x: (sp.x + navPt.x) / 2, y: (sp.y + navPt.y) / 2 };
    if (!twoHand) {
      if (action) { if (millis() - actionT < 400) action = null; else toolEnd(); }   // trait à peine commencé : on l'oublie
      blocked = true;
      twoHand = { d0: Math.max(d, 20), z0: tZoom, mid0: mid, pan0: { ...tPan } };
      navGrab = null;
    }
    tZoom = constrain(twoHand.z0 * d / twoHand.d0, 0.3, 4);
    tPan = { x: twoHand.pan0.x + (mid.x - twoHand.mid0.x), y: twoHand.pan0.y + (mid.y - twoHand.mid0.y) };
  } else {
    twoHand = null;
  }

  // deuxième main pincée seule : on attrape la scène et on la déplace (plus vite que la main)
  if (navPinch && !twoHand && !menuOpen) {
    if (!navGrab) navGrab = { p0: navPt, pan0: { ...tPan } };
    tPan = { x: navGrab.pan0.x + (navPt.x - navGrab.p0.x) * 1.8, y: navGrab.pan0.y + (navPt.y - navGrab.p0.y) * 1.8 };
  } else {
    navGrab = null;
  }

  // rotation : deuxième main ouverte, ou la main qui dessine ouverte si elle ne dessine pas
  const rotHand = menuOpen ? null : (nav && nav.palm ? nav : (!pinching && main.palm ? main : null));
  if (rotHand) {
    const p = { x: 1 - rotHand.h[9].x, y: rotHand.h[9].y };
    if (palmPrev) {
      tRotY += (p.x - palmPrev.x) * PI * 3;
      tRotX = constrain(tRotX - (p.y - palmPrev.y) * PI * 3, -HALF_PI, HALF_PI);
    }
    palmPrev = p;
  } else {
    palmPrev = null;
  }

  // effacer : poing bien fermé et tenu, jamais pendant ou juste après un pincement
  const fistOk = main.fist && !pinching && !menuOpen && !twoHand && millis() - lastPinchT > 500;
  if (fistOk) {
    if (!fistStart) fistStart = millis();
    if (millis() - fistStart > 1200) { clearAll(); fistStart = 0; }
  } else {
    fistStart = 0;
  }

  // pincement de la main qui dessine : bouton, barre de la palette ou outil
  const overBtn = buttonAt(screenPt);
  const overGrip = !overBtn && gripAt(screenPt);
  const overSlider = !overBtn && !overGrip ? sliderAt(screenPt) : null;
  if (pinching && !was) {
    blocked = menuOpen || navPinch || !!twoHand;   // palette ouverte : pincer = cliquer, jamais dessiner
    if (overBtn) { if (!overBtn.disabled) pressButton(overBtn.dataset.kind, overBtn.dataset.val); }
    else if (overGrip) {
      const r = panel.getBoundingClientRect();
      panelDrag = { dx: screenPt.x - r.left, dy: screenPt.y - r.top };
    } else if (overSlider) { sliderDrag = overSlider; sliderFrom(overSlider, screenPt.x); }   // pincer une glissière puis glisser
    else if (inPanel(screenPt)) scrollDrag = { y0: screenPt.y, top0: panel.scrollTop };   // pincer le fond et tirer = faire défiler
    else if (!blocked) toolStart(camToWorld(cur3d));
  } else if (pinching && sliderDrag) sliderFrom(sliderDrag, screenPt.x);
  else if (pinching && scrollDrag) panel.scrollTop = scrollDrag.top0 - (screenPt.y - scrollDrag.y0) * 1.5;
  else if (pinching && panelDrag && !panelDrag.mouse) movePanel(screenPt.x, screenPt.y);
  else if (pinching && !blocked) toolMove(camToWorld(cur3d));
  else if (!pinching && was) {
    if (panelDrag && !panelDrag.mouse) panelDrag = null;
    sliderDrag = scrollDrag = null;
    toolEnd();
  }

  document.querySelectorAll('#menu button.hover, #menu .slider.hover').forEach(b => b.classList.remove('hover'));
  if (overBtn) overBtn.classList.add('hover');
  if (sliderDrag || overSlider) (sliderDrag || overSlider).classList.add('hover');
  panel.querySelector('header').classList.toggle('hover', overGrip || !!panelDrag);
  panel.classList.toggle('scroll', !!scrollDrag);
  if (clearArmed) refreshMenu();

  if (menuOpen) return scrollDrag ? 'défilement' : sliderDrag ? 'réglage' : panelDrag ? 'déplacement de la palette' : pinching ? 'clic' : 'palette ouverte';
  if (twoHand) return 'zoom';
  if (navGrab) return 'déplacement';
  if (main.peace) return 'V (palette…)';
  if (fistStart) return 'poing (effacer)';
  if (pinching) return 'outil actif';
  if (rotHand) return 'rotation';
  return 'main détectée';
}

// petite consigne à côté du curseur : dit quoi faire maintenant
const HINTS = {
  pencil: 'Pince pour dessiner',
  brush: 'Pince pour peindre',
  fill: 'Pince et fais le tour de la zone',
  eraser: 'Pince sur un trait pour l\'effacer',
  ruler: 'Pince au point de départ',
  cube: 'Pince à un coin du cube',
  sphere: 'Pince au centre de la sphère',
  cylinder: 'Pince au centre de la base',
  grab: 'Pince un dessin pour l\'attraper',
  paint: 'Pince un dessin pour lui donner la matière',
  place: 'Pince pour poser l\'objet',
};
function hintText() {
  if (millis() - flashT < 900) return flashText;
  if (fistStart) return `Poing tenu : effacement ${Math.min(100, Math.round((millis() - fistStart) / 12))} %`;
  if (twoHand) return `Zoom ×${zoom.toFixed(1).replace('.', ',')}`;
  if (navGrab) return 'Déplacement';
  const t = state.tool;
  if (action) {
    if (t === 'fill') return 'Fais le tour, relâche pour remplir';
    if (t === 'ruler') return 'Tire, relâche pour poser';
    if (SHAPES.includes(t)) return 'Garde pincé, écarte, relâche pour poser';
    if (t === 'grab') return action.it ? 'Emmène-le où tu veux, relâche pour le poser' : '';
    if (t === 'paint') return 'Passe sur d\'autres dessins pour les peindre aussi';
    if (t === 'place') return 'Glisse de côté pour tourner, relâche pour poser';
    return '';
  }
  if (millis() - toolChangedAt < 4000 || t === 'fill' || t === 'grab' || t === 'paint' || SHAPES.includes(t)) return HINTS[t];
  if (t === 'place') return 'Pince pour poser : ' + OBJ[state.preset].name.toLowerCase();
  return '';
}

// ---------- rendu ----------

function draw() {
  detectHands();
  const gesture = landmarker ? updateGestures() : '';

  rotX = lerp(rotX, tRotX, 0.2);
  rotY = lerp(rotY, tRotY, 0.2);
  zoom = lerp(zoom, tZoom, 0.2);
  pan.x = lerp(pan.x, tPan.x, 0.25);
  pan.y = lerp(pan.y, tPan.y, 0.25);

  drawAmbiance(rotX, rotY);                        // fond, décor 360° et lumières de l'ambiance (studio.js)

  push();
  translate(pan.x, pan.y, 0);
  scale(zoom);
  rotateX(rotX);
  rotateY(rotY);
  drawFloor(FLOOR_Y, 400);
  for (const it of items) drawItem(it);
  if (action && !['eraser', 'grab', 'paint', 'place'].includes(action.type)) drawItem(action);
  if (action && action.type === 'place') drawObjectFrame(action.it);

  // ombre du curseur au sol, pour lire la profondeur
  const showCursor = cur3d && !menuOpen && !twoHand;
  if (showCursor) {
    const w = camToWorld(cur3d);
    const ink = lum(currentAmb().bg) < 0.5 ? 255 : 0;   // ombre claire sur fond sombre, sombre sur fond clair
    stroke(ink, 60);
    strokeWeight(1);
    line(w.x, w.y, w.z, w.x, FLOOR_Y, w.z);
    push();
    translate(w.x, FLOOR_Y, w.z);
    rotateX(HALF_PI);
    noStroke();
    fill(ink, 40);
    circle(0, 0, 30);
    pop();
    // outil Poser : aperçu de l'objet là où il sera posé
    if (state.tool === 'place' && !action) {
      if (!ghost || ghost.key !== state.preset) ghost = makeObject(state.preset, w, 1, 0);
      ghost.a = placeAt(w);
      ghost.s = state.objScale;
      ghost.ry = state.objRot;
      drawObject(ghost);
      drawObjectFrame(ghost);
    }
  }
  pop();

  // curseur dans le repère caméra
  if (showCursor) {
    push();
    translate(cur3d.x, cur3d.y, cur3d.z);
    if (state.tool === 'eraser') {
      noFill();
      stroke('#ff4444');
      strokeWeight(1);
      sphere(25, 8, 6);
    } else {
      noStroke();
      fill(state.color);
      sphere(Math.max(SIZES[state.size], 5) * (pinching ? 1.4 : 1));
    }
    pop();
  }

  // point 2D pour viser la palette
  dot.style.display = screenPt && menuOpen ? 'block' : 'none';
  if (screenPt && menuOpen) {
    dot.style.left = screenPt.x + 'px';
    dot.style.top = screenPt.y + 'px';
    dot.classList.toggle('pinch', pinching);
  }

  // consigne près du curseur
  const hint = !menuOpen && (screenPt || millis() - flashT < 900) ? hintText() : '';
  hintEl.style.display = hint ? 'block' : 'none';
  if (hint) {
    hintEl.textContent = hint;
    const at = screenPt || { x: width / 2 - 40, y: height / 2 };
    hintEl.style.left = (at.x + 24) + 'px';
    hintEl.style.top = (at.y + 20) + 'px';
  }

  hud.innerHTML =
    `<b>${statusMsg}</b> • ${gesture} • ${items.length} éléments` +
    `<br><small>pincer = outil • 2 doigts glissés ← annuler, → rétablir • V immobile = palette • autre main : ouverte = tourner, pincée = déplacer • deux mains pincées = zoom • poing = vider</small>`;
}

function drawItem(it) {
  if (it.type === 'group') { drawObject(it); return; }   // objet de la bibliothèque (objets.js)
  if (it.type === 'stroke' || it.type === 'line') {
    noFill();
    const c = color(it.color);
    if (it.style === 'pencil') c.setAlpha(210);
    stroke(c);
    strokeWeight(it.w);
    if (it.type === 'line') {
      line(it.a.x, it.a.y, it.a.z, it.b.x, it.b.y, it.b.z);
      return;
    }
    beginShape();
    for (const p of it.pts) vertex(p.x, p.y, p.z);
    endShape();
    return;
  }

  if (it.type === 'fill') {
    push();
    const n = polyNormal(it.pts), tex = it !== action && textured(it);
    if (it === action) { noFill(); stroke(it.color); strokeWeight(2); }   // pendant le tracé : le contour
    else { noStroke(); setMaterial(it); }
    beginShape();
    normal(n[0], n[1], n[2]);
    for (const p of it.pts) {
      if (tex) { const uv = planarUV(p, n); vertex(p.x, p.y, p.z, uv[0], uv[1]); }
      else vertex(p.x, p.y, p.z);
    }
    endShape(it === action ? undefined : CLOSE);
    pop();
    return;
  }

  push();
  if (it.wire) { noFill(); stroke(it.color); strokeWeight(1.5); }
  else { noStroke(); setMaterial(it); }           // matière : couleur unie ou texture (studio.js)
  if (it.type === 'cube') {
    translate((it.a.x + it.b.x) / 2, (it.a.y + it.b.y) / 2, (it.a.z + it.b.z) / 2);
    const w = Math.abs(it.b.x - it.a.x) || 1, h = Math.abs(it.b.y - it.a.y) || 1, d = Math.abs(it.b.z - it.a.z) || 1;
    if (textured(it)) texturedBox(w, h, d);       // le motif garde sa taille sur les grands blocs
    else box(w, h, d);
  } else if (it.type === 'cylinder') {
    const r = Math.max(Math.hypot(it.b.x - it.a.x, it.b.z - it.a.z), 1);
    translate(it.a.x, (it.a.y + it.b.y) / 2, it.a.z);
    cylinder(r, Math.max(Math.abs(it.b.y - it.a.y), 1), 24, 1);
  } else {
    translate(it.a.x, it.a.y, it.a.z);
    sphere(Math.max(it.r, 1), 24, 16);
  }
  pop();
}

// zoom de départ : en portrait (téléphone) on recule pour voir toute la pièce
function fitView() {
  zoom0 = Math.min(1, Math.max(0.45, width / 1000));
  tZoom = zoom0;
}

// ---------- doigts sur l'écran (téléphone) ----------

let touchG = null;
const tPts = e => [...e.touches].map(t => ({ x: t.clientX, y: t.clientY }));
const tMid = p => ({ x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length });
const tDist = p => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);

function setupTouch(el) {
  const start = e => {
    e.preventDefault();
    const p = tPts(e);
    const prev = touchG;
    touchG = { n: p.length, max: Math.max(p.length, prev ? prev.max : 0), t0: prev ? prev.t0 : millis(), moved: prev ? prev.moved : false,
      last: tMid(p), m0: tMid(p), pan0: { ...tPan }, z0: tZoom, d0: p.length > 1 ? Math.max(tDist(p), 20) : 0 };
    if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {});   // l'écran reste allumé
  };
  el.addEventListener('touchstart', start, { passive: false });
  el.addEventListener('touchmove', e => {
    e.preventDefault();
    if (!touchG) return;
    const p = tPts(e), m = tMid(p);
    if (p.length >= 2 && touchG.d0) {
      const d = tDist(p);
      tZoom = constrain(touchG.z0 * d / touchG.d0, 0.3, 4);
      tPan = { x: touchG.pan0.x + m.x - touchG.m0.x, y: touchG.pan0.y + m.y - touchG.m0.y };
      if (Math.abs(d - touchG.d0) > 12 || Math.hypot(m.x - touchG.m0.x, m.y - touchG.m0.y) > 12) touchG.moved = true;
    } else if (p.length === 1) {
      tRotY += (m.x - touchG.last.x) * 0.01;
      tRotX = constrain(tRotX - (m.y - touchG.last.y) * 0.01, -HALF_PI, HALF_PI);
      if (Math.hypot(m.x - touchG.m0.x, m.y - touchG.m0.y) > 12) touchG.moved = true;
    }
    touchG.last = m;
  }, { passive: false });
  el.addEventListener('touchend', e => {
    e.preventDefault();
    if (!touchG) return;
    if (e.touches.length) { start(e); return; }
    // tap court sans bouger : 2 doigts = annuler, 3 doigts = rétablir (comme dans les applis de dessin)
    if (!touchG.moved && millis() - touchG.t0 < 350) {
      if (touchG.max === 2) undo();
      if (touchG.max === 3) redo();
    }
    touchG = null;
  }, { passive: false });
}

// ---------- secours clavier / souris ----------

function mouseDragged(e) {
  if (e && e.pointerType === 'touch') return;     // le doigt est géré à part
  if (panelDrag) return;
  if (e && e.target && e.target.closest && e.target.closest('#menu, #chip')) return;
  tRotY += movedX * 0.01;
  tRotX = constrain(tRotX - movedY * 0.01, -HALF_PI, HALF_PI);
}

function mouseWheel(e) {
  if (e.target && e.target.closest && e.target.closest('#menu')) return;
  tZoom = constrain(tZoom * (e.delta > 0 ? 0.9 : 1.1), 0.3, 4);
  return false;
}

function keyPressed() {
  if (key === 'c' || key === 'C') clearAll();
  if (key === 'z' || key === 'Z') undo();
  if (key === 'y' || key === 'Y') redo();
  if (key === 'm' || key === 'M') toggleMenu();
  if (key === '0') { tZoom = zoom0; tPan = { x: 0, y: 0 }; }
  if (key === 't' || key === 'T') cycleStudio('theme');
  if (key === 'e' || key === 'E') cycleStudio('amb');
  if (key === 'r' || key === 'R') { rotateNext(); refreshMenu(); }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  fitView();
}
