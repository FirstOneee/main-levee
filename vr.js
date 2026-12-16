// Main Levée VR • dessin 3D dans l'espace avec un casque VR (three.js + WebXR)
//
// Main droite (ou manette droite) : pincer / gâchette = utiliser l'outil.
// Main gauche : tourne la paume vers toi (montre l'intérieur du poignet) = une petite barre apparaît au-dessus :
//   Couleur, Pinceaux, Outils, Formes (un seul petit menu ouvert à la fois), Annuler, Rétablir.
//   On touche avec l'index droit ; on glisse le doigt sur les curseurs. Pincer la poignée du menu = le poser dans l'espace.
// Navigation : main gauche pincée = attraper le dessin, il suit la main exactement,
//   puis pincer aussi la droite = écarter / rapprocher pour la taille (aimant sur ×1), tourner pour pivoter.
// Retoucher : tenir un dessin (outil Déplacer) avec la main droite et pincer la gauche = le tourner / l'agrandir.
// Symétrie (onglet Outils) : un plan vertical devant soi, ce qu'on dessine est reflété de l'autre côté.
// Annuler / rétablir : index + majeur tendus, glisser vite la main vers la gauche (annuler) ou la droite (rétablir),
//   n'importe quelle main (manettes : A ou X = annuler, B ou Y = rétablir).
// Repère 'local-floor' : tout ce qui est dessiné est fixé dans la pièce, rien ne suit la tête.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import {
  state, drawing, zs, radius, ICON_PATHS, BRUSH_TOOLS, EDIT_TOOLS, SHAPE_TOOLS, TOOL_LIST, MODELS, placeModel,
  UNIT_SPHERE, Y, makeLabel, setLabel, measure, action, actionT, undo, redo, clearAll, begin, move, end, cancel,
  setTool, flashMsg, flash, toolHint, mirror, setMirror, guides, updateGuides, mirrorPoint, held, regrab, MIRROR_TOOLS, updateHover, updatePhysics,
} from './core3d.js';
import {
  settings, setSetting, onSettings, lights, unlockAudio, sfx, SLOTS, slotInfo, saveSlot, loadSlot, exportFile, resumeAuto,
  BG_COLORS, setHaptic, followSun, DECORS, loadDecor, decorThumb,
} from './reglages.js';


// ---------- scène ----------

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.shadowMap.enabled = true;                           // ombres : activées seulement si le réglage le demande (soleil)
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const BG = new THREE.Color(0x0c0c10);
scene.background = BG;

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.01, 50);
camera.position.set(0, 1.6, 1);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 1.3, -0.4);
orbit.update();

scene.add(lights);                                           // ambiance + soleil, réglables (onglet Réglages)

const env = new THREE.Group();                               // sol, caché en passthrough
env.add(new THREE.GridHelper(10, 40, 0x334466, 0x1c2233));
scene.add(env);
scene.add(drawing, guides);
let inAR = false;
// grille au sol et décor : en VR seulement (en passthrough, on voit sa vraie pièce)
const applyEnv = () => { env.visible = !inAR && settings.grid; applyDecor(); };
// décor 360° posé au sol (GroundedSkybox) : le sol de la photo est sous nos pieds, pas à l'infini
let sky = null, skyKey = 'none';
async function applyDecor() {
  const key = inAR ? 'none' : settings.decor;
  if (key === skyKey) return;
  skyKey = key;
  if (sky) { scene.remove(sky); sky.geometry.dispose(); sky.material.dispose(); sky = null; }
  const def = DECORS.find(d => d.key === key);
  if (!def || key === 'none') return;
  let tex;
  try { tex = await loadDecor(key); } catch { return; }
  if (skyKey !== key) return;                                 // on a changé d'avis pendant le chargement
  sky = new GroundedSkybox(tex, def.h, def.r);
  sky.position.y = def.h - 0.01;
  sky.renderOrder = -1;
  scene.add(sky);
}
onSettings(applyEnv);
// ombres au sol : un plan invisible qui ne garde que l'ombre (marche aussi sur le vrai sol en passthrough)
const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.32 }));
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = 0.001;
shadowFloor.receiveShadow = true;
scene.add(shadowFloor);
onSettings(st => {
  shadowFloor.visible = !!st.shadows;
  BG.set(st.bg);                                             // fond du mode VR
});

// tous les dessins : fixés à la pièce, mais on peut les déplacer / agrandir / tourner à deux mains

// ---------- entrées (mains ou manettes) ----------

const handFactory = new XRHandModelFactory();
const ctrlFactory = new XRControllerModelFactory();
const inputs = [];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();

for (let i = 0; i < 2; i++) {
  const ctrl = renderer.xr.getController(i);
  const grip = renderer.xr.getControllerGrip(i);
  const hand = renderer.xr.getHand(i);
  grip.add(ctrlFactory.createControllerModel(grip));
  hand.add(handFactory.createHandModel(hand, 'mesh'));
  scene.add(ctrl, grip, hand);

  const inp = {
    ctrl, grip, hand, side: null, isHand: false, active: false, tracked: false,
    pressed: false, trigger: false, relN: 0, pressure: null,
    two: false, swipe: null, swipeDir: 0, gamepad: null, btnWas: false, btn2Was: false,
    pos: new THREE.Vector3(),    // point d'action lissé (pincement ou bout de manette)
    tip: new THREE.Vector3(),    // bout de l'index (pour toucher la palette)
    wrist: new THREE.Vector3(),
    smooth: null,
  };
  ctrl.addEventListener('connected', e => {
    inp.side = e.data.handedness;
    inp.isHand = !!e.data.hand;
    inp.gamepad = e.data.gamepad || null;
    inp.active = true;
    inp.smooth = null;
  });
  ctrl.addEventListener('disconnected', () => {
    inp.active = inp.tracked = inp.pressed = inp.trigger = false;
  });
  ctrl.addEventListener('selectstart', () => { if (!inp.isHand) inp.trigger = true; });
  ctrl.addEventListener('selectend', () => { inp.trigger = false; });
  inputs.push(inp);
}

function updateInput(inp) {
  if (!inp.active) return;
  let target;
  if (inp.isHand) {
    const j = inp.hand.joints;
    const it = j['index-finger-tip'], th = j['thumb-tip'], wr = j['wrist'];
    inp.tracked = !!(it && th && wr && it.visible);
    if (!inp.tracked) { inp.pressed = false; return; }
    it.getWorldPosition(_a);
    th.getWorldPosition(_b);
    wr.getWorldPosition(inp.wrist);
    inp.tip.copy(_a);
    const d = _a.distanceTo(_b);
    // hystérésis + relâcher confirmé sur 3 images : un trait ne se coupe plus sur un tremblement du suivi
    if (!inp.pressed && d < 0.018) { inp.pressed = true; inp.relN = 0; }
    else if (inp.pressed && d > 0.032) { if (++inp.relN >= 3) inp.pressed = false; }
    else inp.relN = 0;
    // deux doigts : index + majeur tendus, annulaire et auriculaire repliés, pouce écarté
    const ext = n => {
      const t = j[n + '-finger-tip'], m = j[n + '-finger-phalanx-intermediate'];
      return !!(t && m) && t.getWorldPosition(_p).distanceTo(inp.wrist) > m.getWorldPosition(_i).distanceTo(inp.wrist) * 1.1;
    };
    inp.two = d > 0.045 && ext('index') && ext('middle') && !ext('ring') && !ext('pinky');
    target = _a.add(_b).multiplyScalar(0.5);
  } else {
    inp.tracked = true;
    inp.ctrl.getWorldPosition(_a);
    inp.ctrl.getWorldQuaternion(_q);
    inp.grip.getWorldPosition(inp.wrist);
    _b.set(0, 0, -0.06).applyQuaternion(_q);
    target = _a.add(_b);
    inp.tip.copy(target);
    inp.pressed = inp.trigger;
    const trig = inp.gamepad && inp.gamepad.buttons[0];
    inp.pressure = trig ? trig.value : null;                     // gâchette analogique = pression du trait
    const btn = !!(inp.gamepad && inp.gamepad.buttons[4] && inp.gamepad.buttons[4].pressed);   // A ou X
    if (btn && !inp.btnWas) inp.swipeDir = -1;
    inp.btnWas = btn;
    const btn2 = !!(inp.gamepad && inp.gamepad.buttons[5] && inp.gamepad.buttons[5].pressed);  // B ou Y
    if (btn2 && !inp.btn2Was) inp.swipeDir = 1;
    inp.btn2Was = btn2;
  }
  if (!inp.smooth) inp.smooth = target.clone();
  else inp.smooth.lerp(target, 0.5);
  inp.pos.copy(inp.smooth);
}

const bySide = s => inputs.find(x => x.active && x.tracked && x.side === s);

// glissé à deux doigts : plus de 12 cm vers la gauche ou la droite (vu de la tête) en moins de 450 ms
const _right = new THREE.Vector3(), _cq = new THREE.Quaternion();
function updateSwipe(inp) {
  if (!inp.isHand || !inp.tracked || !inp.two || (menu.visible && menuHit(inp.tip).near)) { inp.swipe = null; return; }
  const x = inp.wrist.dot(_right), t = performance.now(), s = inp.swipe;
  if (!s) { inp.swipe = { x0: x, t0: t, done: false }; return; }
  if (s.done) return;
  if (t - s.t0 > 450) { s.x0 = x; s.t0 = t; return; }       // trop lent : ce n'est pas un glissé
  if (Math.abs(x - s.x0) > 0.12) { s.done = true; inp.swipeDir = Math.sign(x - s.x0); }
}

// paume gauche tournée vers la tête ? renvoie le cosinus (1 = face à toi), ou null avec une manette
const _i = new THREE.Vector3(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _h = new THREE.Vector3();
function palmFacing(left) {
  if (!left.isHand) return null;
  const j = left.hand.joints;
  const a = j['index-finger-phalanx-proximal'], b = j['pinky-finger-phalanx-proximal'];
  if (!a || !b) return null;
  a.getWorldPosition(_i).sub(left.wrist);
  b.getWorldPosition(_p).sub(left.wrist);
  _n.crossVectors(_i, _p).normalize();                        // normale qui sort de la paume (main gauche)
  if (left.side === 'right') _n.negate();                      // gaucher : le menu est au poignet droit
  return _n.dot(_h.subVectors(head, left.wrist).normalize());
}

// ---------- palette : petite barre au poignet + un seul petit menu ouvert (maquette Figma « Menu compact V3 ») ----------

const ICON2D = Object.fromEntries(Object.entries(ICON_PATHS).map(([k, ds]) => [k, ds.map(d => new Path2D(d))]));
const UI = { white: '#ffffff', ink: '#151515', muted: '#78746c', line: '#e6e0d3', soft: '#f4f2ed', hover: '#e9e5dc', sel: '#eef1ff', blue: '#1d3cff', red: '#e5484d' };
const PAL = ['#ffffff', '#a8a29e', '#1f1f1f', '#ef4444', '#f472b6', '#fb923c', '#facc15', '#4ade80', '#16a34a',
  '#2dd4bf', '#38bdf8', '#1d3cff', '#a78bfa', '#7c3aed', '#d946ef', '#fca5a5', '#fdba74', '#78350f'];
const TABS = [['color', 'Couleur'], ['brush', 'Pinceaux'], ['tools', 'Outils'], ['shapes', 'Formes'], ['settings', 'Réglages']];
const TAB_ICON = { brush: 'brush', tools: 'eraser', shapes: 'cube', settings: 'gear' };
const TITLES = { color: 'Couleur', brush: 'Pinceaux', tools: 'Outils', shapes: 'Formes', settings: 'Réglages' };
const SLIDERS = new Set(['sv', 'hue', 'alpha', 'size', 'volume', 'light', 'ambient', 'sun', 'menuScale']);
const R_MIN = 0.001, R_MAX = 0.025;                     // taille du trait : rayon de 1 à 25 mm

// canvas en pixels (2x la maquette) : le menu en haut, la barre en bas, au plus près du poignet
const CW = 720, CH = 1100, MX = 12, PW = CW - MX * 2, PP = 20, IN = PW - PP * 2;
const DOCK_H = 136, DOCK_Y = CH - DOCK_H - 6, GAP = 20;
let tab = null, BUTTONS = [], PANEL = null, DOCK = null, spage = 'general';

// couleur courante en teinte / saturation / luminosité (pour le carré et la barre de teinte)
function hexToHsv(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0;
  if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; if (h < 0) h += 1; }
  return { h, s: mx ? d / mx : 0, v: mx };
}
function hsvToHex({ h, s, v }) {
  const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
const hsv = hexToHsv(state.color);
let shownColor = state.color;
const rgbOf = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
const toolLabel = t => (TOOL_LIST.find(x => x[0] === t) || ['', ''])[1];

function layout() {
  BUTTONS = [];
  // barre : 4 onglets | annuler, rétablir
  let x = MX + 12;
  const ty = DOCK_Y + 12, th = DOCK_H - 24, tw = 86;
  for (const [v, l] of TABS) { BUTTONS.push({ kind: 'tab', val: v, label: l, x, y: ty, w: tw, h: th }); x += tw + 8; }
  const sepX = x + 6;
  x += 20;
  BUTTONS.push({ kind: 'undo', x, y: ty, w: 84, h: th }); x += 92;
  BUTTONS.push({ kind: 'redo', x, y: ty, w: 84, h: th }); x += 84;
  DOCK = { x: MX, y: DOCK_Y, w: x + 12 - MX, h: DOCK_H, sepX };
  PANEL = null;
  if (!tab) return;

  // contenu du menu ouvert, empilé depuis y = 0 puis posé juste au-dessus de la barre
  const items = [], x0 = MX + PP;
  const add = o => { items.push(o); return o; };
  add({ kind: 'header', x: MX, y: 0, w: PW, h: 72 });
  let y = 72;
  const tiles = list => {
    list.forEach(([v, l], i) => add({ kind: 'tool', val: v, label: l, x: x0 + (i % 4) * 168, y: y + Math.floor(i / 4) * 144, w: 152, h: 128 }));
    y += Math.ceil(list.length / 4) * 144 + 4;
  };
  const slider = (kind, label) => { add({ kind, label, x: x0 + 128, y, w: IN - 128 - 100, h: 44 }); y += 64; };
  if (tab === 'color') {
    add({ kind: 'sv', x: x0, y, w: IN, h: 290 }); y += 310;
    slider('hue', 'TEINTE');
    slider('alpha', 'OPACITÉ');
    const unit = (IN - 64 - 48) / 4.6;
    let fx = x0;
    ['R', 'V', 'B'].forEach((n, i) => { add({ kind: 'rgb', val: i, label: n, x: fx, y, w: unit, h: 64 }); fx += unit + 12; });
    add({ kind: 'hex', x: fx, y, w: unit * 1.6, h: 64 }); fx += unit * 1.6 + 12;
    add({ kind: 'tool', val: 'picker', iconOnly: true, x: fx, y, w: 64, h: 64 });
    y += 84;
    PAL.forEach((c, i) => add({ kind: 'color', val: c, x: x0 + (i % 9) * 74, y: y + Math.floor(i / 9) * 74, w: 64, h: 64 }));
    y += 2 * 74 + 10;
  } else if (tab === 'brush') {
    tiles(BRUSH_TOOLS);
    slider('size', 'TAILLE');
    slider('alpha', 'OPACITÉ');
  } else if (tab === 'tools') {
    tiles(EDIT_TOOLS);
    const w = (IN - 12) / 2;
    add({ kind: 'mirror', label: 'Symétrie', x: x0, y, w, h: 76 });
    add({ kind: 'real', label: 'Taille réelle', x: x0 + w + 12, y, w, h: 76 });
    y += 96;
    add({ kind: 'clear', label: 'Vider', x: x0, y, w, h: 76 });
    add({ kind: 'export', label: 'Exporter', x: x0 + w + 12, y, w, h: 76 });
    y += 96;
    add({ kind: 'quit', label: 'Quitter la VR', x: x0, y, w: IN, h: 76 });   // sans manette, pas d'autre moyen simple de sortir
    y += 96;
  } else if (tab === 'settings') {
    // trois pages : son et vue, monde (collisions, gravité, grille), sauvegardes
    const sec = (label, note = '') => { add({ kind: 'label', label, note, x: x0, y, w: IN, h: 40 }); y += 52; };
    const w3 = (IN - 24) / 3, w2 = (IN - 12) / 2;
    [['general', 'Son et vue'], ['world', 'Monde'], ['saves', 'Sauvegardes']].forEach(([v, l], i) =>
      add({ kind: 'seg', val: v, label: l, x: x0 + i * (w3 + 12), y, w: w3, h: 60 }));
    y += 80;
    if (spage === 'general') {
      sec('SON', 'à 0 : coupé');
      slider('volume', 'VOLUME');
      sec('LUMIÈRE');
      slider('light', 'FORCE');
      slider('ambient', 'AMBIANCE');
      slider('sun', 'SOLEIL');
      sec('AFFICHAGE');
      [['grid', 'Grille'], ['hints', 'Consignes'], ['shadows', 'Ombres']].forEach(([v, l], i) =>
        add({ kind: 'toggle', val: v, label: l, x: x0 + i * (w3 + 12), y, w: w3, h: 60 }));
      y += 72;
      [['haptics', 'Vibrations'], ['lefty', 'Je suis gaucher']].forEach(([v, l], i) =>
        add({ kind: 'toggle', val: v, label: l, x: x0 + i * (w2 + 12), y, w: w2, h: 60 }));
      y += 80;
      slider('menuScale', 'PALETTE');
    } else if (spage === 'world') {
      sec('DÉCOR', 'en mode VR');
      const w5 = (IN - 48) / 5;
      DECORS.forEach((d, i) => add({ kind: 'decor', val: d.key, label: d.name, x: x0 + i * (w5 + 12), y, w: w5, h: 96 }));
      y += 108;
      if (settings.decor === 'none') {
        const w4 = (IN - 36) / 4;
        BG_COLORS.forEach(([c, l], i) => add({ kind: 'bgc', val: c, label: l, x: x0 + i * (w4 + 12), y, w: w4, h: 52 }));
        y += 72;
      }
      sec('MONDE', 'pour poser, caler et empiler');
      [['collision', 'Collisions', 'Un dessin déplacé bute contre les autres et le sol'],
        ['gravity', 'Gravité', 'Ce que tu lâches tombe et s\'empile (pas les traits)'],
        ['snap', 'Aimant à la grille', 'Formes, règle et déplacements tous les 5 cm']].forEach(([v, l, n]) => {
        add({ kind: 'toggle', val: v, label: l, note: n, x: x0, y, w: IN, h: 96 });
        y += 112;
      });
    } else {
      sec('SAUVEGARDES', 'gardées dans le casque');
      add({ kind: 'toggle', val: 'autosave', label: 'Sauvegarde auto (reprise à l\'ouverture)', x: x0, y, w: IN, h: 60 });
      y += 80;
      refreshSlots();
      const bw = 128;
      for (let i = 1; i <= SLOTS; i++) {
        add({ kind: 'slot', val: i, x: x0, y, w: IN - 2 * (bw + 12), h: 64 });
        add({ kind: 'save', val: i, label: 'Sauver', x: x0 + IN - 2 * bw - 12, y, w: bw, h: 64 });
        add({ kind: 'load', val: i, label: 'Charger', x: x0 + IN - bw, y, w: bw, h: 64 });
        y += 76;
      }
      y += 8;
      add({ kind: 'json', label: 'Exporter en fichier .json', x: x0, y, w: IN, h: 64 });
      y += 84;
    }
  } else {
    tiles(SHAPE_TOOLS);
    add({ kind: 'wire', x: x0, y, w: IN, h: 76 });
    y += 96;
    add({ kind: 'label', label: 'MODÈLES', note: 'transparents, dessine par-dessus', x: x0, y, w: IN, h: 40 });
    y += 52;
    MODELS.forEach(([v, l], i) => add({ kind: 'model', val: v, label: l, x: x0 + i * 168, y, w: 152, h: 128 }));
    y += 148;
  }
  const top = DOCK_Y - GAP - y;
  for (const o of items) { o.y += top; BUTTONS.push(o); }
  PANEL = { x: MX, y: top, w: PW, h: y };
}

const MENU_W = 0.2, MENU_H = MENU_W * CH / CW;
const menuCanvas = document.createElement('canvas');
menuCanvas.width = CW;
menuCanvas.height = CH;
const menuTex = new THREE.CanvasTexture(menuCanvas);
menuTex.colorSpace = THREE.SRGBColorSpace;
const menu = new THREE.Mesh(
  new THREE.PlaneGeometry(MENU_W, MENU_H),
  new THREE.MeshBasicMaterial({ map: menuTex, transparent: true, side: THREE.DoubleSide })
);
menu.visible = false;
scene.add(menu);

let hover = null, lastPoke = 0, clearArmed = 0, quitArmed = 0, menuOpen = false, openT = 0;
let pinned = false, drag = null, handMode = false;

// vignettes des décors (chargées une fois, puis le menu se redessine)
const thumbs = {};
DECORS.forEach(d => decorThumb(d.key).then(c => { if (c) { thumbs[d.key] = c; drawMenu(); } }).catch(() => {}));

let slots = [];
function refreshSlots() { slots = Array.from({ length: SLOTS }, (_, i) => slotInfo(i + 1)); }
// confirmation : un premier toucher arme le bouton (« Sûr ? »), le second agit
let armed = null;
const armKey = b => b.kind + ':' + (b.val ?? '');
const isArmed = b => (b.kind === 'clear' && !!clearArmed) || (b.kind === 'quit' && !!quitArmed) || (!!armed && armed.key === armKey(b) && performance.now() - armed.t < 2500);
function confirmFirst(b, needed) {
  if (!needed || isArmed(b)) { armed = null; return true; }
  armed = { key: armKey(b), t: performance.now() };
  sfx('click');
  return false;
}

function drawIcon(g, name, cx, cy, size, color) {
  if (!ICON2D[name]) return;
  g.save();
  g.translate(cx - size / 2, cy - size / 2);
  g.scale(size / 24, size / 24);
  g.strokeStyle = color; g.lineWidth = 1.8; g.lineCap = 'round'; g.lineJoin = 'round';
  ICON2D[name].forEach(p => g.stroke(p));
  g.restore();
}

function sliderValue(kind) {
  if (kind === 'hue') return hsv.h;
  if (kind === 'volume') return settings.volume;
  if (kind === 'light') return (settings.light - 0.2) / 1.8;
  if (kind === 'ambient') return settings.ambient;
  if (kind === 'sun') return settings.sun / 360;
  if (kind === 'menuScale') return (settings.menuScale - 0.7) / 0.8;
  if (kind === 'alpha') return state.opacity;
  return (radius() - R_MIN) / (R_MAX - R_MIN);
}
function sliderText(kind) {
  if (kind === 'hue') return Math.round(hsv.h * 360) + '°';
  if (kind === 'volume') return settings.volume > 0 ? Math.round(settings.volume * 100) + ' %' : 'Coupé';
  if (kind === 'light') return Math.round(settings.light * 100) + ' %';
  if (kind === 'ambient') return Math.round(settings.ambient * 100) + ' %';
  if (kind === 'sun') return Math.round(settings.sun) + '°';
  if (kind === 'menuScale') return Math.round(settings.menuScale * 100) + ' %';
  if (kind === 'alpha') return Math.round(state.opacity * 100) + ' %';
  return (radius() * 2000).toFixed(0).replace('.', ',') + ' mm';
}

function drawMenu() {
  const g = menuCanvas.getContext('2d');
  g.clearRect(0, 0, CW, CH);
  g.textBaseline = 'middle';
  const rr = (x, y, w, h, r, fill, stroke, lw = 2) => {
    g.beginPath(); g.roundRect(x, y, w, h, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  };
  const txt = (s, x, y, font, color, align = 'left') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };

  // menu ouvert : il monte depuis la barre
  if (PANEL) {
    const k = Math.min(1, (performance.now() - openT) / 200), e = 1 - Math.pow(1 - k, 3);
    g.save();
    g.globalAlpha = e;
    g.translate(0, (1 - e) * 20);
    rr(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 44, UI.white, UI.line);
    for (const b of BUTTONS) {
      if (b.kind === 'tab' || b.kind === 'undo' || b.kind === 'redo') continue;
      const isHover = hover === b, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      if (b.kind === 'header') {
        const active = isHover || drag;
        rr(cx - 36, b.y + 12, 72, 8, 4, active ? UI.ink : UI.line);          // poignée : pincer pour poser le menu
        const meta = tab === 'color' ? state.color.toUpperCase()
          : tab === 'brush' ? `${BRUSH_TOOLS.some(t => t[0] === state.tool) ? toolLabel(state.tool) : 'Pinceau'} • ${sliderText('size')}`
          : tab === 'tools' ? (EDIT_TOOLS.some(t => t[0] === state.tool) ? toolLabel(state.tool) : '')
          : tab === 'settings' ? 'gardés dans ce navigateur'
          : state.wire ? 'Fil de fer' : 'Plein';
        txt(TITLES[tab], b.x + 28, b.y + 46, '600 28px system-ui', UI.ink);
        txt(meta, b.x + b.w - 28, b.y + 46, '500 24px system-ui', UI.muted, 'right');
      } else if (b.kind === 'label') {
        txt(b.label, b.x, cy, '500 22px ui-monospace, monospace', UI.muted);
        txt(b.note, b.x + b.w, cy, '500 22px system-ui', UI.muted, 'right');
      } else if (b.kind === 'tool' || b.kind === 'model') {
        const on = b.kind === 'tool' && state.tool === b.val;
        rr(b.x, b.y, b.w, b.h, b.iconOnly ? 20 : 28, on ? UI.sel : isHover ? UI.hover : UI.soft, on ? UI.blue : null, 4);
        if (b.iconOnly) drawIcon(g, b.val, cx, cy, 34, UI.ink);
        else {
          drawIcon(g, b.val, cx, cy - 16, 44, on ? UI.blue : UI.ink);
          txt(b.label, cx, cy + 36, `${on ? 600 : 500} 22px system-ui`, on ? UI.blue : UI.ink, 'center');
        }
      } else if (b.kind === 'sv') {
        g.save();
        g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 28); g.clip();
        g.fillStyle = hsvToHex({ h: hsv.h, s: 1, v: 1 }); g.fillRect(b.x, b.y, b.w, b.h);
        let gr = g.createLinearGradient(b.x, 0, b.x + b.w, 0);
        gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(b.x, b.y, b.w, b.h);
        gr = g.createLinearGradient(0, b.y, 0, b.y + b.h);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000');
        g.fillStyle = gr; g.fillRect(b.x, b.y, b.w, b.h);
        g.restore();
        const px = b.x + hsv.s * b.w, py = b.y + (1 - hsv.v) * b.h;
        g.beginPath(); g.arc(px, py, 22, 0, 7); g.fillStyle = state.color; g.fill();
        g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke();
      } else if (SLIDERS.has(b.kind)) {
        txt(b.label, b.x - 128, cy, '500 22px ui-monospace, monospace', UI.muted);
        txt(sliderText(b.kind), b.x + b.w + 100, cy, '600 24px system-ui', UI.ink, 'right');
        const gr = g.createLinearGradient(b.x, 0, b.x + b.w, 0);
        if (b.kind === 'hue') ['#f00', '#ff0', '#0f0', '#0ff', '#00f', '#f0f', '#f00'].forEach((c, i) => gr.addColorStop(i / 6, c));
        else if (b.kind === 'alpha') { gr.addColorStop(0, 'rgba(21,21,21,0.05)'); gr.addColorStop(1, state.color); }
        else { gr.addColorStop(0, UI.line); gr.addColorStop(1, '#c8c3b9'); }
        rr(b.x, cy - 10, b.w, 20, 10, gr, 'rgba(0,0,0,0.06)');
        const tx = b.x + Math.max(0, Math.min(1, sliderValue(b.kind))) * b.w;
        g.beginPath(); g.arc(tx, cy, 20, 0, 7); g.fillStyle = '#fff'; g.fill();
        g.lineWidth = 3; g.strokeStyle = isHover ? UI.blue : 'rgba(0,0,0,0.2)'; g.stroke();
      } else if (b.kind === 'rgb' || b.kind === 'hex') {
        rr(b.x, b.y, b.w, b.h, 20, UI.soft);
        if (b.kind === 'rgb') {
          txt(b.label, b.x + 18, cy, '500 22px ui-monospace, monospace', UI.muted);
          txt(String(rgbOf(state.color)[b.val]), b.x + b.w - 16, cy, '500 24px ui-monospace, monospace', UI.ink, 'right');
        } else txt(state.color.toUpperCase(), cx, cy, '500 24px ui-monospace, monospace', UI.ink, 'center');
      } else if (b.kind === 'color') {
        const on = state.color.toLowerCase() === b.val;
        rr(b.x, b.y, b.w, b.h, 18, b.val, on ? UI.blue : 'rgba(0,0,0,0.1)', on ? 6 : 2);
        if (isHover && !on) rr(b.x - 4, b.y - 4, b.w + 8, b.h + 8, 22, null, UI.ink, 3);
      } else if (b.kind === 'wire') {
        rr(b.x, b.y, b.w, b.h, 24, UI.soft);
        const half = (b.w - 12) / 2;
        rr(b.x + 6 + (state.wire ? half : 0), b.y + 6, half, b.h - 12, 18, UI.white);
        txt('Plein', b.x + 6 + half / 2, cy, `${state.wire ? 500 : 600} 24px system-ui`, state.wire ? UI.muted : UI.ink, 'center');
        txt('Fil de fer', b.x + 6 + half * 1.5, cy, `${state.wire ? 600 : 500} 24px system-ui`, state.wire ? UI.ink : UI.muted, 'center');
      } else if (b.kind === 'toggle' && b.note) {
        // grand interrupteur : titre, explication, pastille oui / non
        const on = !!settings[b.val];
        rr(b.x, b.y, b.w, b.h, 24, on ? UI.sel : isHover ? UI.hover : UI.soft, on ? UI.blue : null, 4);
        txt(b.label, b.x + 26, b.y + 34, '600 26px system-ui', on ? UI.blue : UI.ink);
        txt(b.note, b.x + 26, b.y + 68, '500 20px system-ui', UI.muted);
        const sx = b.x + b.w - 100, sy = cy - 20;
        rr(sx, sy, 76, 40, 20, on ? UI.blue : UI.line);
        g.beginPath(); g.arc(on ? sx + 56 : sx + 20, cy, 15, 0, 7); g.fillStyle = '#fff'; g.fill();
      } else if (b.kind === 'toggle' || b.kind === 'seg') {
        const on = b.kind === 'seg' ? spage === b.val : !!settings[b.val];
        rr(b.x, b.y, b.w, b.h, 20, on ? UI.sel : isHover ? UI.hover : UI.soft, on ? UI.blue : null, 4);
        txt(b.label, cx, cy, `${on ? 600 : 500} 22px system-ui`, on ? UI.blue : b.kind === 'seg' ? UI.ink : UI.muted, 'center');
      } else if (b.kind === 'decor') {
        // vignette du panorama, nom en bas
        const on = settings.decor === b.val, th = thumbs[b.val];
        g.save();
        g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 18); g.clip();
        if (th) g.drawImage(th, b.x, b.y, b.w, b.h);
        else { g.fillStyle = b.val === 'none' ? settings.bg : UI.soft; g.fillRect(b.x, b.y, b.w, b.h); }
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(b.x, b.y + b.h - 34, b.w, 34);
        g.restore();
        txt(b.label, cx, b.y + b.h - 17, `${on ? 600 : 500} 19px system-ui`, '#fff', 'center');
        rr(b.x, b.y, b.w, b.h, 18, null, on ? UI.blue : isHover ? UI.ink : 'rgba(0,0,0,0.12)', on ? 6 : 2);
      } else if (b.kind === 'bgc') {
        const on = settings.bg === b.val, light = b.val === '#e8e4dc';
        rr(b.x, b.y, b.w, b.h, 18, b.val, on ? UI.blue : 'rgba(0,0,0,0.12)', on ? 6 : 2);
        txt(b.label, cx, cy, '500 20px system-ui', light ? UI.ink : '#fff', 'center');
      } else if (b.kind === 'slot') {
        const info = slots[b.val - 1] || { empty: true, text: 'Vide' };
        rr(b.x, b.y, b.w, b.h, 20, UI.soft);
        txt(String(b.val), b.x + 22, cy, '600 24px ui-monospace, monospace', UI.ink);
        txt(info.text, b.x + 56, cy, '500 21px system-ui', info.empty ? UI.muted : UI.ink);
      } else {
        // symétrie / taille réelle / vider / exporter / sauver / charger
        const armed = isArmed(b), on = b.kind === 'mirror' && mirror.on;
        const off = b.kind === 'load' && (slots[b.val - 1] || {}).empty;
        rr(b.x, b.y, b.w, b.h, 24, armed ? UI.red : on ? UI.sel : isHover && !off ? UI.hover : UI.soft, on ? UI.blue : null, 4);
        const text = armed ? (b.w < 200 ? 'Sûr ?' : 'Sûr ? Touche encore') : on ? 'Symétrie : oui' : b.label;
        const fg = armed ? '#fff' : on ? UI.blue : off ? UI.muted : UI.ink;
        g.font = '500 24px system-ui';
        const tw = g.measureText(text).width;
        const ic = { quit: 'close', clear: 'trash', export: 'export', mirror: 'mirror', real: 'scale1', save: 'save', load: 'load', json: 'export' }[b.kind];
        if (b.w >= 200) { drawIcon(g, ic, cx - tw / 2 - 8, cy, 30, fg); txt(text, cx - tw / 2 + 16, cy, '500 24px system-ui', fg); }
        else txt(text, cx, cy, '500 22px system-ui', fg, 'center');
      }
    }
    g.restore();
  }

  // barre : toujours là quand la palette est visible
  rr(DOCK.x, DOCK.y, DOCK.w, DOCK.h, 44, UI.white, UI.line);
  g.fillStyle = UI.line; g.fillRect(DOCK.sepX, DOCK.y + 32, 2, DOCK.h - 64);
  for (const b of BUTTONS) {
    if (b.kind !== 'tab' && b.kind !== 'undo' && b.kind !== 'redo') continue;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, on = b.kind === 'tab' && tab === b.val;
    if (on || hover === b) rr(b.x, b.y, b.w, b.h, 32, on ? UI.sel : UI.hover);
    if (b.kind !== 'tab') { drawIcon(g, b.kind, cx, cy, 40, UI.ink); continue; }
    if (b.val === 'color') {
      g.beginPath(); g.arc(cx, cy - 14, 22, 0, 7); g.fillStyle = state.color; g.fill();
      g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,0.15)'; g.stroke();
    } else drawIcon(g, TAB_ICON[b.val], cx, cy - 14, 44, on ? UI.blue : UI.ink);
    txt(b.label, cx, cy + 34, `${on ? 600 : 500} 20px system-ui`, on ? UI.blue : UI.ink, 'center');
  }
  menuTex.needsUpdate = true;
}
layout();
drawMenu();

// renvoie {near, btn, at, px, py} pour un point du monde
//   btn : bouton touché (doigt collé au plan), at : bouton visé à quelques cm (pour attraper la poignée)
function menuHit(p) {
  if (!menu.visible) return { near: false, btn: null, at: null };
  const l = menu.worldToLocal(p.clone());
  const px = (l.x + MENU_W / 2) / MENU_W * CW, py = (MENU_H / 2 - l.y) / MENU_H * CH;
  const inside = r => r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  const at = BUTTONS.find(inside) || null;
  const near = (inside(PANEL) || inside(DOCK)) && Math.abs(l.z) < 0.06;
  return { near, px, py, at: Math.abs(l.z) < 0.05 ? at : null, btn: Math.abs(l.z) > 0.015 ? null : at };
}

function setTab(v) {
  tab = v;
  openT = performance.now();
  clearArmed = 0; quitArmed = 0;
  layout();
  drawMenu();
}

// aperçu sans casque : vr.html?apercu=color (ou brush, tools, shapes) affiche la palette à plat
const apercu = new URLSearchParams(location.search).get('apercu');
if (apercu !== null) {
  menuCanvas.style.cssText = 'position:fixed;right:0;top:0;height:100vh;z-index:9;background:#d9d6cf';
  addEventListener('DOMContentLoaded', () => document.body.appendChild(menuCanvas));
  if (document.body) document.body.appendChild(menuCanvas);
  if (apercu) { setTab(apercu); setTimeout(drawMenu, 300); }
}

function toggleMenu(open = !menuOpen) {
  menuOpen = open;
  if (!open) { tab = null; layout(); }
  clearArmed = 0; quitArmed = 0;
  drawMenu();
}

// curseurs : on règle en glissant le doigt dessus
function slide(b, px, py) {
  const t = Math.max(0, Math.min(1, (px - b.x) / b.w));
  if (b.kind === 'sv') { hsv.s = t; hsv.v = 1 - Math.max(0, Math.min(1, (py - b.y) / b.h)); state.color = hsvToHex(hsv); }
  else if (b.kind === 'hue') { hsv.h = Math.min(t, 0.999); state.color = hsvToHex(hsv); }
  else if (b.kind === 'alpha') state.opacity = Math.max(0.05, Math.round(t * 20) / 20);
  else if (b.kind === 'volume') { const v = Math.round(t * 20) / 20; if (v !== settings.volume) { setSetting('volume', v); sfx('tick'); } }
  else if (b.kind === 'light') setSetting('light', 0.2 + Math.round(t * 36) / 20);
  else if (b.kind === 'ambient') setSetting('ambient', Math.round(t * 20) / 20);
  else if (b.kind === 'sun') setSetting('sun', Math.round(t * 72) * 5);
  else if (b.kind === 'menuScale') setSetting('menuScale', 0.7 + Math.round(t * 16) / 20);
  else state.r = R_MIN + t * (R_MAX - R_MIN);
  shownColor = state.color;
}

function exportScene() {
  new GLTFExporter().parse(drawing, glb => {
    const url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'main-levee.glb'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    flash('Exporté : main-levee.glb');
  }, () => flash('Export impossible'), { binary: true });
}

// emplacements de sauvegarde, relus quand le menu Réglages s'ouvre ou après une sauvegarde

function pressButton(b) {
  const { kind, val } = b;
  if (kind !== 'clear') clearArmed = 0;
  if (kind !== 'quit') quitArmed = 0;
  if (!['undo', 'redo', 'clear', 'save', 'load', 'header', 'label', 'slot'].includes(kind)) sfx('click');
  if (kind === 'toggle') setSetting(val, !settings[val]);
  if (kind === 'seg') { spage = val; layout(); }
  if (kind === 'bgc') setSetting('bg', val);
  if (kind === 'decor') { setSetting('decor', val); layout(); }
  if (kind === 'json') exportFile();
  if (kind === 'save' && confirmFirst(b, !(slots[val - 1] || {}).empty)) { saveSlot(val); refreshSlots(); }
  if (kind === 'load' && !(slots[val - 1] || {}).empty && confirmFirst(b, drawing.children.length > 0)) loadSlot(val);
  if (kind === 'header') { if (pinned && !handMode) { pinned = false; toggleMenu(false); } return; }   // manettes : toucher la poignée renvoie le menu au poignet
  if (kind === 'tab') { setTab(tab === val ? null : val); return; }
  if (kind === 'tool') {
    setTool(val);
    if (!pinned) { tab = null; layout(); }            // choisir un outil referme le petit menu, la barre reste
  }
  if (kind === 'model') {
    // posé au sol, à 1,2 m devant soi, tourné vers soi
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(renderer.xr.getCamera().getWorldQuaternion(new THREE.Quaternion()));
    d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
    const at = head.clone().addScaledVector(d.normalize(), 1.2);
    placeModel(val, at, 0, Math.atan2(head.x - at.x, head.z - at.z));
    if (!pinned) { tab = null; layout(); }
  }
  if (kind === 'color') { state.color = val; Object.assign(hsv, hexToHsv(val)); shownColor = val; }
  if (kind === 'wire') state.wire = !state.wire;
  if (kind === 'undo') undo();
  if (kind === 'redo') redo();
  if (kind === 'export') exportScene();
  if (kind === 'real') realSize();
  if (kind === 'mirror') {
    // plan vertical juste devant soi, face à soi : la gauche se reflète à droite
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(renderer.xr.getCamera().getWorldQuaternion(new THREE.Quaternion()));
    d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
    d.normalize();
    const at = head.clone().addScaledVector(d, 0.45);
    at.y -= 0.2;
    setMirror(!mirror.on, at, new THREE.Vector3(-d.z, 0, d.x));
  }
  if (kind === 'quit') {
    // deux touches pour ne pas sortir par erreur ; le dessin reste (sauvegarde auto si activée)
    if (quitArmed && performance.now() - quitArmed < 2500) { quitArmed = 0; const se = renderer.xr.getSession(); if (se) se.end(); }
    else quitArmed = performance.now();
  }
  if (kind === 'clear') {
    if (clearArmed && performance.now() - clearArmed < 2500) { clearAll(); clearArmed = 0; }
    else clearArmed = performance.now();
  }
  drawMenu();
}

const head = new THREE.Vector3();
let facing = false;
function updateMenu(left, right) {
  renderer.xr.getCamera().getWorldPosition(head);
  handMode = !!(left && left.isHand);
  const now = performance.now();

  // mains : la barre apparaît quand on tourne la paume gauche vers soi ; manettes : elle est toujours là
  if (left) {
    const f = palmFacing(left);
    if (f !== null) {
      if (f > 0.6 && !facing) { facing = true; if (pinned) pinned = false; toggleMenu(true); }
      else if (f < 0.25 && facing) { facing = false; if (!pinned) toggleMenu(false); }
    } else if (!menuOpen) toggleMenu(true);
  }
  menu.visible = pinned || (!!left && menuOpen);
  if (!menu.visible) return;

  // la pipette a pu changer la couleur
  if (state.color !== shownColor) { shownColor = state.color; Object.assign(hsv, hexToHsv(state.color)); drawMenu(); }

  // poser le menu dans l'espace : pincer la poignée avec la main droite, lâcher où on veut
  const hit = right ? menuHit(right.tip) : { at: null, btn: null };
  if (!drag && right && right.pressed && !wasPressed && hit.at && hit.at.kind === 'header') {
    drag = { off: menu.position.clone().sub(right.pos) };
  }
  if (drag) {
    if (right && right.pressed) menu.position.copy(right.pos).add(drag.off);
    else { drag = null; pinned = true; drawMenu(); }
  } else if (!pinned && left) {
    _a.copy(left.wrist);
    _a.y += 0.04 + MENU_H / 2 * menu.scale.y;      // la barre flotte juste au-dessus du poignet, le menu au-dessus d'elle
    menu.position.lerp(_a, 0.4);
  }
  menu.lookAt(head);
  menu.updateMatrixWorld();

  if (clearArmed && now - clearArmed > 2500) { clearArmed = 0; drawMenu(); }
  if (quitArmed && now - quitArmed > 2500) { quitArmed = 0; drawMenu(); }
  if (armed && now - armed.t > 2500) { armed = null; drawMenu(); }
  if (PANEL && now - openT < 240) drawMenu();      // animation d'ouverture

  const btn = drag ? null : (hit.btn || (hit.at && hit.at.kind === 'header' ? hit.at : null));
  if (btn && SLIDERS.has(btn.kind)) {               // curseur : suit le doigt tant qu'il touche
    slide(btn, hit.px, hit.py);
    hover = btn;
    drawMenu();
    return;
  }
  const changed = btn !== hover;
  if (btn && changed && now - lastPoke > 350) {
    lastPoke = now;
    hover = btn;
    pressButton(btn);
  }
  if (changed) { hover = btn; drawMenu(); }
}


// ---------- navigation : attraper le dessin ----------
//
// Une main (gauche) pincée : le dessin suit la main, exactement (1:1), rien d'autre.
// Deux mains pincées : on garde la main gauche, puis on pince la droite.
//   - le dessin suit le milieu des deux mains ;
//   - écarter / rapprocher ne change la taille qu'au-delà d'un petit seuil (les tremblements ne font rien) ;
//   - tourner ne fait pivoter qu'au-delà d'un petit angle ;
//   - près de la taille réelle, ça s'aimante sur ×1.
// Retoucher un objet : la main droite tient un dessin (outil Déplacer ou Dupliquer), la gauche pince :
//   les mêmes gestes tournent / agrandissent cet objet seulement.
// Un trait de la main droite déjà bien commencé n'est jamais coupé : la main gauche attend qu'il soit fini.

const SCALE_DZ = Math.log(1.12);              // ±12 % d'écart des mains avant de changer la taille
const ANGLE_DZ = THREE.MathUtils.degToRad(12); // 12° avant de tourner
const SNAP_1 = Math.log(1.06);                // aimant autour de ×1
const GRACE = 350;                            // un trait plus jeune que ça est annulé si on prend à deux mains

let nav = null;
const _m0 = new THREE.Vector3(), _m1 = new THREE.Vector3(), _rq = new THREE.Quaternion();

// repère visuel pendant la prise à deux mains : un fil entre les mains et un anneau au milieu
const navLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }),
);
const navRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.025, 0.0025, 8, 32),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }),
);
navLine.visible = navRing.visible = false;
navLine.frustumCulled = false;
scene.add(navLine, navRing);

const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
// zone morte sans saut : rien sous le seuil, puis on repart de zéro au seuil
const deadzone = (v, dz) => Math.sign(v) * Math.max(0, Math.abs(v) - dz);

// geste à deux mains : L, R positions courantes, dans le même repère que L0, R0.
// Met à jour nav.lr (log de l'échelle) et nav.da (angle autour de la verticale), seuils et lissage compris.
function twoHands(L, R) {
  const { L0, R0 } = nav;
  const lrRaw = Math.log(Math.max(L.distanceTo(R), 0.02) / Math.max(L0.distanceTo(R0), 0.02));
  if (!nav.scaleOn && Math.abs(lrRaw) > SCALE_DZ) nav.scaleOn = true;
  nav.lr += ((nav.scaleOn ? deadzone(lrRaw, SCALE_DZ) : 0) - nav.lr) * 0.35;   // lissage : ne tremble pas
  const daRaw = wrapAngle(Math.atan2(R.x - L.x, R.z - L.z) - Math.atan2(R0.x - L0.x, R0.z - L0.z));
  if (!nav.angleOn && Math.abs(daRaw) > ANGLE_DZ) nav.angleOn = true;
  nav.da += ((nav.angleOn ? deadzone(daRaw, ANGLE_DZ) : 0) - nav.da) * 0.35;
  _m0.addVectors(L0, R0).multiplyScalar(0.5);
  _m1.addVectors(L, R).multiplyScalar(0.5);
  _rq.setFromAxisAngle(Y, nav.da);
}

const _lL = new THREE.Vector3(), _lR = new THREE.Vector3();
const toDrawing = (p, out) => { drawing.updateMatrixWorld(); return drawing.worldToLocal(out.copy(p)); };

function updateNav(left, right) {
  const palmMenu = handMode && menuOpen && !pinned;                       // main gauche occupée à tenir la palette
  const lp = !!(left && left.pressed && !palmMenu);
  const rp = !!(right && right.pressed && !drag);
  const obj = rp ? held() : null;                                         // objet tenu par la main droite
  const drawingNow = rp && !!action && !blocked && !obj;                  // la main droite est en train de tracer

  // la main droite trace depuis un moment : on ne la dérange pas
  if (drawingNow && (!nav || nav.mode !== 'two') && performance.now() - actionT > GRACE) {
    nav = null;
    showNavGuide(null);
    return;
  }

  if (lp && obj) {
    // retouche : on tourne / agrandit l'objet tenu, dans le repère du dessin
    if (!nav || nav.mode !== 'obj') {
      nav = {
        mode: 'obj', obj, L0: toDrawing(left.pos, new THREE.Vector3()), R0: toDrawing(right.pos, new THREE.Vector3()),
        pos0: obj.position.clone(), quat0: obj.quaternion.clone(), s0: obj.scale.clone(),
        scaleOn: false, angleOn: false, lr: 0, da: 0,
      };
    }
    twoHands(toDrawing(left.pos, _lL), toDrawing(right.pos, _lR));
    const k = THREE.MathUtils.clamp(Math.exp(nav.lr), 0.05, 20);
    obj.scale.copy(nav.s0).multiplyScalar(k);
    obj.quaternion.copy(_rq).multiply(nav.quat0);
    obj.position.copy(nav.pos0).sub(_m0).multiplyScalar(k).applyQuaternion(_rq).add(_m1);
    showNavGuide(left.pos, right.pos, _m0.addVectors(left.pos, right.pos).multiplyScalar(0.5));
    return;
  }
  if (nav && nav.mode === 'obj' && rp) regrab(right.pos);                 // main gauche lâchée : on reprend l'objet sans saut

  if (lp && rp) {
    if (!nav || nav.mode !== 'two') {
      if (action) cancel();                 // pincement des deux mains presque en même temps : pas de trait
      blocked = true;
      nav = {
        mode: 'two', L0: left.pos.clone(), R0: right.pos.clone(),
        pos0: drawing.position.clone(), quat0: drawing.quaternion.clone(), s0: zs(),
        scaleOn: false, angleOn: false, lr: 0, da: 0,
      };
    }
    twoHands(left.pos, right.pos);
    let s = THREE.MathUtils.clamp(nav.s0 * Math.exp(nav.lr), 0.05, 20);
    if (nav.scaleOn && Math.abs(Math.log(s)) < SNAP_1) s = 1;            // aimant : taille réelle
    const k = s / nav.s0;
    drawing.scale.setScalar(s);
    drawing.quaternion.copy(_rq).multiply(nav.quat0);
    drawing.position.copy(nav.pos0).sub(_m0).multiplyScalar(k).applyQuaternion(_rq).add(_m1);
    showNavGuide(left.pos, right.pos, _m1);
  } else if (lp && !rp) {
    // main gauche seule : le dessin suit la main, à la même vitesse
    if (!nav || nav.mode !== 'one') nav = { mode: 'one', L0: left.pos.clone(), pos0: drawing.position.clone() };
    drawing.position.copy(nav.pos0).add(_m0.subVectors(left.pos, nav.L0));
    showNavGuide(null);
  } else {
    nav = null;
    showNavGuide(null);
  }
}

function showNavGuide(L, R, mid) {
  navLine.visible = navRing.visible = !!L;
  if (!L) return;
  const a = navLine.geometry.attributes.position;
  a.setXYZ(0, L.x, L.y, L.z);
  a.setXYZ(1, R.x, R.y, R.z);
  a.needsUpdate = true;
  navRing.position.copy(mid);
  navRing.lookAt(head);
  navLine.material.opacity = nav.scaleOn || nav.angleOn ? 0.8 : 0.4;
  navRing.material.color.set(nav.mode === 'two' && zs() === 1 ? 0x7cff9a : nav.mode === 'obj' ? 0xffd166 : 0xffffff);
}

// remet le dessin à sa taille réelle, sans rotation ; ce qui était juste devant soi y reste
function realSize() {
  const d = new THREE.Vector3(0, 0, -1).applyQuaternion(renderer.xr.getCamera().getWorldQuaternion(new THREE.Quaternion()));
  const pivot = head.clone().addScaledVector(d, 0.6);
  drawing.updateMatrixWorld();
  const local = drawing.worldToLocal(pivot.clone());
  drawing.scale.setScalar(1);
  drawing.quaternion.identity();
  drawing.position.copy(pivot).sub(local);
  flash('Taille réelle');
}

function navHint() {
  if (!nav) return '';
  if (nav.mode === 'one') return 'Déplacer';
  const parts = [];
  if (nav.scaleOn) {
    const s = nav.mode === 'obj' ? Math.exp(nav.lr) : zs();
    parts.push(nav.mode === 'two' && s === 1 ? 'Taille réelle' : `×${s.toFixed(2).replace('.', ',')}`);
  }
  if (nav.angleOn) parts.push(`${Math.round(THREE.MathUtils.radToDeg(nav.da))}°`);
  if (parts.length) return (nav.mode === 'obj' ? 'Objet ' : '') + parts.join(' · ');
  return nav.mode === 'obj' ? 'Écarte pour agrandir l\'objet, tourne pour le pivoter' : 'Écarte pour agrandir, tourne pour pivoter';
}

// ---------- curseur et consigne ----------

const hint = makeLabel(1024, 0.3);           // consigne : dit quoi faire maintenant
hint.visible = false;
scene.add(measure, hint);

const cursor = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: state.color }));
const eraserCursor = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: 0xff4444, wireframe: true }));
eraserCursor.scale.setScalar(0.02);
// symétrie : un second curseur, discret, montre où le reflet se dessine
const ghost = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: state.color, transparent: true, opacity: 0.45 }));
scene.add(cursor, eraserCursor, ghost);

let wasPressed = false, blocked = false;

function updateTools(right) {
  if (!right) {
    if (wasPressed) end();
    wasPressed = false;
    cursor.visible = eraserCursor.visible = ghost.visible = false;
    updateHover(null);
    return;
  }
  const hit = menuHit(right.tip);
  const p = right.pos.clone();

  if (right.pressed && !wasPressed) {
    blocked = hit.near || !!drag || !!nav;    // un pincement près de la palette ou pendant la navigation ne dessine pas
    if (!blocked) begin(p);
  } else if (right.pressed && !blocked) {
    if (!(nav && nav.mode === 'obj')) move(p, right.pressure);       // pendant la retouche, la main gauche pilote l'objet
  }
  else if (!right.pressed && wasPressed && !blocked) end();
  wasPressed = right.pressed;
  updateHover(hit.near || (nav && nav.mode === 'two') ? null : p);   // cadre autour du dessin visé

  const erasing = state.tool === 'eraser';
  const show = !hit.near && !(nav && nav.mode === 'two');
  cursor.visible = show && !erasing;
  eraserCursor.visible = show && erasing;
  cursor.position.copy(p);
  eraserCursor.position.copy(p);
  cursor.material.color.set(state.color);
  cursor.scale.setScalar(Math.max(radius(), 0.004) * (right.pressed ? 1.2 : 1));
  ghost.visible = cursor.visible && mirror.on && MIRROR_TOOLS(state.tool);
  if (ghost.visible) {
    ghost.position.copy(mirrorPoint(p));
    ghost.scale.copy(cursor.scale);
    ghost.material.color.set(state.color);
  }
}

function hintText(right) {
  const f = flashMsg();
  if (f) return f;
  if (nav) return navHint();
  if (drag) return 'Lâche pour poser la palette';
  if (!settings.hints) return '';                    // consignes coupées : seuls les messages courts restent
  if (held()) return 'Emmène-le • pince l\'autre main : tourner, agrandir';
  if (!right || (tab && !pinned)) return '';
  return toolHint();
}

function updateHint(left, right) {
  const text = hintText(right);
  const at = right || left;
  hint.visible = !!(text && at);
  if (!hint.visible) return;
  setLabel(hint, text, true);
  hint.position.copy(at.pos).y += action && action.obj ? 0.09 : 0.06;
}

// ---------- boucle ----------

let lastFrame = performance.now(), shadowTick = 0;
renderer.setAnimationLoop(() => {
  const nowT = performance.now(), dt = (nowT - lastFrame) / 1000;
  lastFrame = nowT;
  if (renderer.xr.isPresenting) {
    inputs.forEach(updateInput);
    // « left » = main du menu et de la navigation, « right » = main qui dessine (inversées pour les gauchers)
    const left = bySide(settings.lefty ? 'right' : 'left'), right = bySide(settings.lefty ? 'left' : 'right');
    renderer.xr.getCamera().getWorldQuaternion(_cq);
    _right.set(1, 0, 0).applyQuaternion(_cq);
    for (const inp of inputs) {
      updateSwipe(inp);
      if (!inp.swipeDir) continue;                       // glissé à deux doigts (ou A / X, B / Y)
      const dir = inp.swipeDir;
      inp.swipeDir = 0;
      if (!action && !nav) { if (dir < 0) undo(); else redo(); }
    }
    updateMenu(left, right);
    updateNav(left, right);
    updateTools(right);
    updateGuides();
    updatePhysics(dt);
    followSun(head);
    if (settings.shadows && ++shadowTick % 30 === 0) drawing.traverse(n => { if (n.isMesh) n.castShadow = true; });
    updateHint(left, right);
  } else {
    orbit.update();
  }
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- entrée en session ----------

const msg = document.getElementById('msg');
const overlay = document.getElementById('overlay');

async function enter(mode) {
  unlockAudio();                       // le clic d'entrée autorise le son
  try {
    const session = await navigator.xr.requestSession(mode, {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['hand-tracking'],
    });
    const ar = mode === 'immersive-ar';
    scene.background = ar ? null : BG;
    inAR = ar;
    applyEnv();
    renderer.setClearColor(0x000000, ar ? 0 : 1);
    await renderer.xr.setSession(session);
    overlay.style.display = 'none';
    session.addEventListener('end', () => {
      overlay.style.display = '';
      scene.background = BG;
      inAR = false;
      applyEnv();
    });
  } catch (e) {
    msg.textContent = 'Impossible de lancer la session : ' + e.message;
  }
}

async function initButtons() {
  if (!navigator.xr) {
    msg.textContent = isSecureContext
      ? 'WebXR indisponible : ouvre cette page dans le navigateur du casque.'
      : 'WebXR exige HTTPS : lance « npm run dev:vr » et ouvre l\'adresse https.';
    return;
  }
  for (const [id, mode] of [['btn-ar', 'immersive-ar'], ['btn-vr', 'immersive-vr']]) {
    const btn = document.getElementById(id);
    if (await navigator.xr.isSessionSupported(mode).catch(() => false)) {
      btn.disabled = false;
      btn.onclick = () => enter(mode);
    }
  }
}
initButtons();

// reprise du dessin précédent (sauvegarde auto), si le réglage est activé
resumeAuto();

// taille de la palette (réglage) ; vibrations : les manettes, s'il y en a
onSettings(st => menu.scale.setScalar(st.menuScale));
setHaptic(ms => {
  for (const inp of inputs) {
    const h = inp.active && inp.gamepad && inp.gamepad.hapticActuators && inp.gamepad.hapticActuators[0];
    if (h && h.pulse) h.pulse(0.5, ms);
  }
});
