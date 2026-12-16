// Main Levée VR • dessin 3D dans l'espace avec un casque VR (three.js + WebXR)
//
// Main gauche (ou manette gauche) : pincer / gâchette = dessiner, utiliser l'outil.
// Main droite : tourne la paume vers toi (montre l'intérieur du poignet) = une petite barre apparaît au-dessus :
//   Couleur, Pinceaux, Outils, Formes (un seul petit menu ouvert à la fois), Annuler, Rétablir.
//   On touche avec l'index gauche ; on glisse le doigt sur les curseurs. Pincer la poignée du menu = le poser dans l'espace.
//   Avec les manettes, la barre reste au-dessus de la manette droite. Réglage « Dessiner à droite » : tout s'inverse.
// Se déplacer : en vrai, en marchant. Le dessin est à taille réelle et ne bouge jamais tout seul (pas de déplacement artificiel).
// Retoucher : tenir un dessin (outil Déplacer) avec la main qui dessine et pincer l'autre = le tourner / l'agrandir.
// Symétrie (onglet Outils) : un plan vertical devant soi, ce qu'on dessine est reflété de l'autre côté.
// Annuler / rétablir : index + majeur tendus, glisser vite la main vers la gauche (annuler) ou la droite (rétablir),
//   n'importe quelle main (manettes : A ou X = annuler, B ou Y = rétablir).
// Repère 'local-floor' : y = 0 est le vrai sol, 1 unité = 1 mètre ; tout ce qui est dessiné est fixé dans la pièce,
//   rien ne suit la tête.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import {
  state, drawing, radius, ICON_PATHS, BRUSH_TOOLS, EDIT_TOOLS, SHAPE_TOOLS, TOOL_LIST, MODELS, placeModel,
  UNIT_SPHERE, Y, makeLabel, setLabel, measure, action, undo, redo, clearAll, begin, move, end,
  setTool, flashMsg, flash, toolHint, mirror, setMirror, guides, updateGuides, mirrorPoint, held, regrab, MIRROR_TOOLS, updateHover, updatePhysics, setViewer,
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
  const key = settings.decor;                       // aussi en passthrough : un décor couleur peut remplacer la pièce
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

// tous les dessins : fixés à la pièce, à taille réelle ; on se déplace en marchant

// ---------- entrées (mains ou manettes) ----------

const handFactory = new XRHandModelFactory();
const ctrlFactory = new XRControllerModelFactory();
const inputs = [];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _dir = new THREE.Vector3();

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
    pos: new THREE.Vector3(),    // point d'action lissé (pincement ou bout de manette, + la portée)
    base: new THREE.Vector3(),   // le même, sans la portée (sur la main)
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
    // poing : les 4 doigts repliés et le bout de l'index rentré près de la base du majeur (un pincement garde l'index sorti)
    const curled = n => { const t = j[n + '-finger-tip'], m = j[n + '-finger-phalanx-intermediate'];
      return !!(t && m) && t.getWorldPosition(_p).distanceTo(inp.wrist) < m.getWorldPosition(_i).distanceTo(inp.wrist); };
    const knuckle = j['middle-finger-metacarpal'] || j['middle-finger-phalanx-proximal'];
    inp.fist = ['index', 'middle', 'ring', 'pinky'].every(curled) && !!knuckle && _a.distanceTo(knuckle.getWorldPosition(_p)) < 0.06;
    if (inp.fist) { inp.pressed = false; inp.relN = 0; }
    // hystérésis + relâcher confirmé sur 3 images : un trait ne se coupe plus sur un tremblement du suivi
    if (inp.fist) { /* poing : pas de trait */ }
    else if (!inp.pressed && d < 0.018) { inp.pressed = true; inp.relN = 0; }
    else if (inp.pressed && d > 0.032) { if (++inp.relN >= 3) inp.pressed = false; }
    else inp.relN = 0;
    // deux doigts : index + majeur tendus, annulaire et auriculaire repliés, pouce écarté
    const ext = n => {
      const t = j[n + '-finger-tip'], m = j[n + '-finger-phalanx-intermediate'];
      return !!(t && m) && t.getWorldPosition(_p).distanceTo(inp.wrist) > m.getWorldPosition(_i).distanceTo(inp.wrist) * 1.1;
    };
    inp.two = d > 0.045 && ext('index') && ext('middle') && !ext('ring') && !ext('pinky');
    // petit doigt levé seul : afficher l'aide (jamais de trait pendant ce temps)
    inp.pinky = ext('pinky') && !ext('index') && !ext('middle') && !ext('ring');
    if (inp.pinky) inp.pressed = false;
    target = _a.add(_b).multiplyScalar(0.5);
    // portée : on avance dans l'axe de la main (poignet vers la base du majeur)
    const mid = j['middle-finger-phalanx-proximal'];
    if (mid) mid.getWorldPosition(_dir).sub(inp.wrist).normalize(); else _dir.subVectors(target, inp.wrist).normalize();
  } else {
    inp.tracked = true;
    inp.ctrl.getWorldPosition(_a);
    inp.ctrl.getWorldQuaternion(_q);
    inp.grip.getWorldPosition(inp.wrist);
    _b.set(0, 0, -0.06).applyQuaternion(_q);
    target = _a.add(_b);
    inp.tip.copy(target);
    _dir.set(0, 0, -1).applyQuaternion(_q);                     // portée : dans l'axe de la manette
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
  inp.base.copy(inp.smooth);
  inp.pos.copy(inp.smooth).addScaledVector(_dir, settings.reach || 0);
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

// paume de la main du menu tournée vers la tête ? renvoie le cosinus (1 = face à toi), ou null avec une manette
const _i = new THREE.Vector3(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _h = new THREE.Vector3();
function palmFacing(m) {
  if (!m.isHand) return null;
  const j = m.hand.joints;
  const a = j['index-finger-phalanx-proximal'], b = j['pinky-finger-phalanx-proximal'];
  if (!a || !b) return null;
  a.getWorldPosition(_i).sub(m.wrist);
  b.getWorldPosition(_p).sub(m.wrist);
  _n.crossVectors(_i, _p).normalize();                        // normale qui sort de la paume pour une main gauche
  if (m.side === 'right') _n.negate();                         // main droite : c'est l'autre sens
  return _n.dot(_h.subVectors(head, m.wrist).normalize());
}

// ---------- palette : petite barre au poignet + un seul petit menu ouvert (maquette Figma « Menu compact V3 ») ----------

const ICON2D = Object.fromEntries(Object.entries(ICON_PATHS).map(([k, ds]) => [k, ds.map(d => new Path2D(d))]));
const UI = { white: '#ffffff', ink: '#151515', muted: '#78746c', line: '#e6e0d3', soft: '#f4f2ed', hover: '#e9e5dc', sel: '#eef1ff', blue: '#1d3cff', red: '#e5484d' };
const PAL = ['#ffffff', '#a8a29e', '#1f1f1f', '#ef4444', '#f472b6', '#fb923c', '#facc15', '#4ade80', '#16a34a',
  '#2dd4bf', '#38bdf8', '#1d3cff', '#a78bfa', '#7c3aed', '#d946ef', '#fca5a5', '#fdba74', '#78350f'];
const TABS = [['color', 'Couleur'], ['brush', 'Pinceaux'], ['tools', 'Outils'], ['shapes', 'Formes'], ['settings', 'Réglages']];
const TAB_ICON = { brush: 'brush', tools: 'eraser', shapes: 'cube', settings: 'gear' };
const TITLES = { color: 'Couleur', brush: 'Pinceaux', tools: 'Outils', shapes: 'Formes', settings: 'Réglages' };
const SLIDERS = new Set(['sv', 'hue', 'alpha', 'size', 'volume', 'light', 'ambient', 'sun', 'menuScale', 'reach']);
const R_MIN = 0.001, R_MAX = 0.025;
const REACH_MAX = 1.5;                                  // portée : on peut écrire jusqu'à 1,5 m devant la main

// canvas en pixels (2x la maquette) : le menu en haut, la barre en bas, au plus près du poignet
const CW = 720, CH = 1100, MX = 12, PW = CW - MX * 2, PP = 20, IN = PW - PP * 2;
const DOCK_H = 136, ROW_H = 48, DOCK_Y = CH - DOCK_H - ROW_H - 18, ROW_Y = DOCK_Y + DOCK_H + 12, GAP = 20;
let tab = null, BUTTONS = [], PANEL = null, DOCK = null, ROW = null, spage = 'general';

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
  // sous la barre : la poignée (pincer pour emmener la palette où on veut) ; une fois posée : « Me suit / Fixé ici » et « Au poignet »
  ROW = { x: MX, y: ROW_Y, w: PW, h: ROW_H };
  BUTTONS.push({ kind: 'grip', x: CW / 2 - 110, y: ROW_Y, w: 220, h: ROW_H });
  if (placed()) {
    BUTTONS.push({ kind: 'follow', x: MX, y: ROW_Y, w: 220, h: ROW_H });
    BUTTONS.push({ kind: 'home', x: CW - MX - 220, y: ROW_Y, w: 220, h: ROW_H });
  }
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
    if (recent.length) {
      add({ kind: 'label', label: 'RÉCENTES', note: '', x: x0, y, w: IN, h: 36 });
      y += 44;
      recent.forEach((c, i) => add({ kind: 'color', val: c, x: x0 + i * 74, y, w: 64, h: 64 }));
      y += 84;
    }
  } else if (tab === 'brush') {
    tiles(BRUSH_TOOLS);
    slider('size', 'TAILLE');
    slider('alpha', 'OPACITÉ');
  } else if (tab === 'tools') {
    tiles(EDIT_TOOLS);
    const w = (IN - 12) / 2;
    add({ kind: 'mirror', label: 'Symétrie', x: x0, y, w, h: 76 });
    add({ kind: 'real', label: 'Recaler', x: x0 + w + 12, y, w, h: 76 });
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
      [['haptics', 'Vibrations'], ['rightDraw', 'Dessin + menu à droite']].forEach(([v, l], i) =>
        add({ kind: 'toggle', val: v, label: l, x: x0 + i * (w2 + 12), y, w: w2, h: 60 }));
      y += 80;
      slider('menuScale', 'PALETTE');
      slider('reach', 'PORTÉE');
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
menuTex.anisotropy = renderer.capabilities.getMaxAnisotropy();   // texte net même quand le menu est vu de biais
const menu = new THREE.Mesh(
  new THREE.PlaneGeometry(MENU_W, MENU_H),
  new THREE.MeshBasicMaterial({ map: menuTex, transparent: true, side: THREE.DoubleSide })
);
menu.visible = false;
scene.add(menu);

let hover = null, lastPoke = 0, clearArmed = 0, quitArmed = 0, menuOpen = false, openT = 0;
let pinned = false, drag = null, handMode = false;
let autoPin = false;          // menu resté sur place tout seul (paume retournée, ou ouvert d'un V) : se ferme après un choix
let gripHot = false;          // un doigt est sur la poignée
let sliding = null;           // curseur tenu par un doigt
// couleurs récentes (gardées dans ce navigateur)
let recent = (() => { try { return JSON.parse(localStorage.getItem('ml-vr-recent')) || []; } catch { return []; } })();
function pushRecent(c) {
  c = c.toLowerCase();
  if (recent[0] === c) return;
  recent = [c, ...recent.filter(x => x !== c)].slice(0, 9);
  try { localStorage.setItem('ml-vr-recent', JSON.stringify(recent)); } catch { /* plein */ }
  if (tab === 'color') { layout(); drawMenu(); }
}
let follow = localStorage.getItem('ml-vr-suivi') !== '0';   // palette posée : elle te suit (au-dessus de toi, sur le côté...) ou reste fixée dans la pièce
const placed = () => pinned && !autoPin;                    // palette posée exprès par l'utilisateur
const body = { off: new THREE.Vector3(), yaw: 0, turning: false };
const UP = new THREE.Vector3(0, 1, 0);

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
  if (kind === 'reach') return Math.sqrt(settings.reach / REACH_MAX);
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
  if (kind === 'reach') return settings.reach > 0 ? Math.round(settings.reach * 100) + ' cm' : 'Sur la main';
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
      if (b.kind === 'tab' || b.kind === 'undo' || b.kind === 'redo' || b.y >= ROW_Y) continue;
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

  // poignée sous la barre (comme une fenêtre qu'on attrape) + réglages de la palette posée
  for (const b of BUTTONS) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (b.kind === 'grip') {
      const hot = drag || gripHot;
      rr(cx - (hot ? 90 : 70), cy - (hot ? 9 : 7), hot ? 180 : 140, hot ? 18 : 14, 9, hot ? UI.blue : 'rgba(255,255,255,0.92)', hot ? null : UI.line);
    } else if (b.kind === 'follow' || b.kind === 'home') {
      const on = b.kind === 'follow' && follow;
      rr(b.x, b.y, b.w, b.h, 24, on ? UI.sel : hover === b ? UI.hover : UI.white, on ? UI.blue : UI.line, 2);
      const text = b.kind === 'home' ? 'Au poignet' : follow ? 'Me suit' : 'Fixé ici';
      txt(text, cx, cy + 1, '600 22px system-ui', on ? UI.blue : UI.ink, 'center');
    }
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
  const near = (inside(PANEL) || inside(DOCK) || inside(ROW)) && Math.abs(l.z) < 0.06;
  return { near, px, py, z: l.z, at: Math.abs(l.z) < 0.05 ? at : null, btn: Math.abs(l.z) > 0.015 ? null : at };
}

// pincer n'importe où sur la palette (hors boutons qu'on touche du doigt) l'attrape ; marge de ~1 cm autour, 8 cm devant / derrière
function menuZone(p) {
  if (!menu.visible) return false;
  const l = menu.worldToLocal(_c.copy(p));
  const px = (l.x + MENU_W / 2) / MENU_W * CW, py = (MENU_H / 2 - l.y) / MENU_H * CH;
  const top = PANEL ? PANEL.y : DOCK.y, M = 36;
  return Math.abs(l.z) < 0.08 && px > MX - M && px < CW - MX + M && py > top - M && py < ROW_Y + ROW_H + M;
}
const pinchOnMenu = m => menuZone(m.base) || menuZone(m.tip);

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

function afterPick() {
  if (pinned && !autoPin) return;                    // menu posé exprès dans l'espace : il reste ouvert
  tab = null; layout();
  if (autoPin) { autoPin = pinned = false; if (!facing) toggleMenu(false); }
}

// V tenu immobile (index + majeur tendus, comme sur ordinateur) : ouvre la barre devant soi, à 45 cm ; un V de plus la ferme
function openInFront() {
  const d = new THREE.Vector3(0, 0, -1).applyQuaternion(renderer.xr.getCamera().getWorldQuaternion(new THREE.Quaternion()));
  menu.position.copy(head).addScaledVector(d, 0.45);
  menu.position.y -= 0.12;
  pinned = autoPin = true;
  toggleMenu(true);
}
function updatePeace(inp) {
  if (!inp.isHand || !inp.tracked || !inp.two || inp.pressed || (menu.visible && menuHit(inp.tip).near)) { inp.vT = 0; inp.vFired = false; return; }
  const now = performance.now();
  if (!inp.vT || inp.wrist.distanceTo(inp.vAt) > 0.03) { inp.vT = now; inp.vAt = (inp.vAt || new THREE.Vector3()).copy(inp.wrist); return; }
  if (inp.vFired || now - inp.vT < 600) return;
  inp.vFired = true;
  if (menu.visible && autoPin) { autoPin = pinned = false; toggleMenu(false); }
  else if (!menu.visible) openInFront();
  else if (pinned) { pinned = autoPin = false; drag = null; layout(); if (handMode && !facing) toggleMenu(false); else drawMenu(); flash('Menu remis sur la main'); }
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
  else if (b.kind === 'reach') setSetting('reach', Math.round(t * t * REACH_MAX * 100) / 100);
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
  if (kind === 'grip') return;                         // la poignée s'attrape, elle ne se touche pas
  if (!['undo', 'redo', 'clear', 'save', 'load', 'header', 'label', 'slot'].includes(kind)) sfx('click');
  if (kind === 'follow') {
    follow = !follow;
    localStorage.setItem('ml-vr-suivi', follow ? '1' : '0');
    if (follow) anchorHere();
    flash(follow ? 'La palette te suit quand tu marches ou tournes' : 'Palette fixée ici, dans la pièce');
  }
  if (kind === 'home') { pinned = autoPin = false; layout(); if (!facing && handMode) toggleMenu(false); drawMenu(); return; }
  if (kind === 'toggle') setSetting(val, !settings[val]);
  if (kind === 'seg') { spage = val; layout(); }
  if (kind === 'bgc') setSetting('bg', val);
  if (kind === 'decor') { setSetting('decor', val); layout(); }
  if (kind === 'json') exportFile();
  if (kind === 'save' && confirmFirst(b, !(slots[val - 1] || {}).empty)) { saveSlot(val); refreshSlots(); }
  if (kind === 'load' && !(slots[val - 1] || {}).empty && confirmFirst(b, drawing.children.length > 0)) loadSlot(val);
  if (kind === 'header') { if (pinned && !handMode) { pinned = false; toggleMenu(false); } return; }   // manettes : toucher la poignée renvoie le menu au poignet
  if (kind === 'tab') { setTab(tab === val ? null : val); if (!tab && autoPin) afterPick(); return; }
  if (kind === 'tool') {
    setTool(val);
    afterPick();                                       // choisir un outil referme le petit menu, la barre reste
  }
  if (kind === 'model') {
    // posé au sol, à 1,2 m devant soi, tourné vers soi
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(renderer.xr.getCamera().getWorldQuaternion(new THREE.Quaternion()));
    d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
    const at = head.clone().addScaledVector(d.normalize(), 1.2);
    placeModel(val, at, 0, Math.atan2(head.x - at.x, head.z - at.z));
    afterPick();
  }
  if (kind === 'color') { state.color = val; Object.assign(hsv, hexToHsv(val)); shownColor = val; }
  if (kind === 'wire') state.wire = !state.wire;
  if (kind === 'undo') undo();
  if (kind === 'redo') redo();
  if (kind === 'export') exportScene();
  if (kind === 'real') recaler();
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

// orientation horizontale de la tête (null si on regarde droit en haut ou en bas)
function headYaw() {
  const d = new THREE.Vector3(0, 0, -1).applyQuaternion(renderer.xr.getCamera().getWorldQuaternion(new THREE.Quaternion()));
  if (Math.hypot(d.x, d.z) < 0.2) return null;
  return Math.atan2(-d.x, -d.z);
}
// retient où est la palette par rapport à soi (entre 45 et 80 cm : plus près, le Quest 2 rend flou)
function anchorHere() {
  const y = headYaw();
  if (y !== null) body.yaw = y;
  body.turning = false;
  body.off.copy(menu.position).sub(head).applyAxisAngle(UP, -body.yaw);
  const L = body.off.length();
  if (L < 0.45) body.off.setLength(0.45);
  if (L > 0.8) body.off.setLength(0.8);
}
function updateMenu(left, right) {
  renderer.xr.getCamera().getWorldPosition(head);
  handMode = !!(left && left.isHand);
  const now = performance.now();

  // mains : la barre apparaît quand on tourne la paume de la main du menu (droite) vers soi ; manettes : elle est toujours là
  if (left) {
    const f = palmFacing(left);
    if (f !== null) {
      if (f > 0.6 && !facing && !left.pressed && !reachAdj) { facing = true; if (autoPin) pinned = autoPin = false; toggleMenu(true); }
      else if (f < 0.25 && facing) {
        facing = false;
        if (tab && !pinned) pinned = autoPin = true;        // un petit menu est ouvert : il reste où il est jusqu'au choix
        if (!pinned) toggleMenu(false);
      }
    } else if (!menuOpen) toggleMenu(true);
  }
  menu.visible = pinned || (!!left && menuOpen);
  if (!menu.visible) { for (const m of inputs) m.menuWas = m.pressed; sliding = null; return; }

  // la pipette a pu changer la couleur
  if (state.color !== shownColor) { shownColor = state.color; Object.assign(hsv, hexToHsv(state.color)); drawMenu(); }

  // les mains qui peuvent toucher la palette : celle qui dessine, et l'autre aussi quand la palette est posée
  const hands = [right, pinned && left].filter(m => m && m.tracked !== false);
  let hit = { at: null, btn: null, near: false }, who = null;
  for (const m of hands) {
    const h = menuHit(m.tip);
    if (!who || (h.btn && !hit.btn) || (h.at && !hit.at)) { hit = h; who = m; }
  }
  const onGrip = h => h.at && (h.at.kind === 'grip' || h.at.kind === 'header');

  // attraper la palette : pincer la poignée (sous la barre, ou le titre du menu ouvert) avec n'importe quelle main, lâcher où on veut
  if (!drag) {
    for (const m of hands) {
      if (m.pressed && !m.menuWas && (onGrip(menuHit(m.tip)) || pinchOnMenu(m))) {
        drag = { inp: m, off: menu.position.clone().sub(m.pos) };
        sfx('click');
        drawMenu();
        break;
      }
    }
  }
  for (const m of inputs) m.menuWas = m.pressed;
  const hot = !drag && !!who && onGrip(hit);
  if (hot !== gripHot) { gripHot = hot; drawMenu(); }

  if (drag) {
    if (drag.inp.pressed) menu.position.lerp(_a.copy(drag.inp.pos).add(drag.off), 0.6);
    else {
      drag = null;
      pinned = true; autoPin = false;
      if (follow) anchorHere();
      layout();
      sfx('click');
      flash(follow ? 'Palette posée • elle te suit' : 'Palette fixée ici');
      drawMenu();
    }
  } else if (placed() && follow) {
    // elle te suit : même place par rapport à toi ; elle ne tourne avec toi qu'au-delà de 35° (pas de tremblement)
    const y = headYaw();
    if (y !== null) {
      const d = Math.atan2(Math.sin(y - body.yaw), Math.cos(y - body.yaw));
      if (Math.abs(d) > 0.6) body.turning = true;
      if (body.turning) { body.yaw += d * 0.07; if (Math.abs(d) < 0.05) body.turning = false; }
    }
    // immobile quand une main s'en approche : on peut se pencher pour viser sans qu'elle recule
    const close = hands.some(m => m.tip.distanceTo(menu.position) < 0.3 * menu.scale.y);
    if (!close) menu.position.lerp(_a.copy(body.off).applyAxisAngle(UP, body.yaw).add(head), 0.12);
  } else if (!pinned && left) {
    _a.copy(left.wrist);
    _a.y += 0.1 + MENU_H / 2 * menu.scale.y;       // la barre flotte 10 cm au-dessus du poignet (pas collée à la main)
    _b.copy(_a).sub(head); _b.y = 0;                // et 6 cm plus loin de soi : moins flou dans le casque
    if (_b.lengthSq() > 1e-4) _a.addScaledVector(_b.normalize(), 0.06);
    menu.position.lerp(_a, 0.4);
  }
  menu.lookAt(head);
  menu.updateMatrixWorld();

  if (clearArmed && now - clearArmed > 2500) { clearArmed = 0; drawMenu(); }
  if (quitArmed && now - quitArmed > 2500) { quitArmed = 0; drawMenu(); }
  if (armed && now - armed.t > 2500) { armed = null; drawMenu(); }
  if (PANEL && now - openT < 240) drawMenu();      // animation d'ouverture

  // curseur attrapé : il suit le doigt même s'il s'éloigne un peu du menu (jusqu'à 5 cm, ou 3 cm hors du curseur)
  if (sliding && !drag) {
    const h = sliding.inp.active ? menuHit(sliding.inp.tip) : null, b = sliding.b, M = 110;
    if (h && Math.abs(h.z) < 0.05 && h.px > b.x - M && h.px < b.x + b.w + M && h.py > b.y - M && h.py < b.y + b.h + M) {
      slide(b, h.px, h.py);
      hover = b;
      drawMenu();
      return;
    }
    sliding = null; hover = null; drawMenu();
  }
  let btn = drag ? null : (hit.btn || (hit.at && hit.at.kind === 'header' ? hit.at : null));
  if (btn && btn.kind === 'grip') btn = null;
  if (btn && SLIDERS.has(btn.kind)) {               // curseur : suit le doigt tant qu'il touche
    sliding = { b: btn, inp: who };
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


// ---------- se déplacer : en vrai ----------
//
// Pas de déplacement artificiel : le dessin reste à taille réelle, fixé dans la pièce ('local-floor', y = 0 au sol).
// On tourne autour, on s'approche, on s'éloigne en marchant.
// Retoucher un objet : la main qui dessine tient un dessin (outil Déplacer ou Dupliquer), l'autre main pince :
//   écarter / rapprocher l'agrandit, tourner le fait pivoter (cet objet seulement, jamais la scène).

const SCALE_DZ = Math.log(1.12);              // ±12 % d'écart des mains avant de changer la taille
const ANGLE_DZ = THREE.MathUtils.degToRad(12); // 12° avant de tourner

let nav = null;
const _m0 = new THREE.Vector3(), _m1 = new THREE.Vector3(), _rq = new THREE.Quaternion();

// repère visuel pendant la retouche : un fil entre les mains et un anneau au milieu
const navLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }),
);
const navRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.025, 0.0025, 8, 32),
  new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.7 }),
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

// menuHand : la main du menu ; drawHand : celle qui dessine
function updateNav(menuHand, drawHand) {
  const palmMenu = handMode && menuOpen && !pinned;                       // la main du menu tient la palette
  const lp = !!(menuHand && menuHand.pressed && !palmMenu && !drag);
  const rp = !!(drawHand && drawHand.pressed && !drag);
  const obj = rp ? held() : null;                                         // objet tenu par la main qui dessine

  if (lp && obj) {
    // retouche : on tourne / agrandit l'objet tenu, dans le repère du dessin
    if (!nav) {
      nav = {
        mode: 'obj', obj, L0: toDrawing(menuHand.pos, new THREE.Vector3()), R0: toDrawing(drawHand.pos, new THREE.Vector3()),
        pos0: obj.position.clone(), quat0: obj.quaternion.clone(), s0: obj.scale.clone(),
        scaleOn: false, angleOn: false, lr: 0, da: 0,
      };
    }
    twoHands(toDrawing(menuHand.pos, _lL), toDrawing(drawHand.pos, _lR));
    const k = THREE.MathUtils.clamp(Math.exp(nav.lr), 0.05, 20);
    obj.scale.copy(nav.s0).multiplyScalar(k);
    obj.quaternion.copy(_rq).multiply(nav.quat0);
    obj.position.copy(nav.pos0).sub(_m0).multiplyScalar(k).applyQuaternion(_rq).add(_m1);
    showNavGuide(menuHand.pos, drawHand.pos, _m0.addVectors(menuHand.pos, drawHand.pos).multiplyScalar(0.5));
    return;
  }
  if (nav && rp) regrab(drawHand.pos);                                    // l'autre main a lâché : on reprend l'objet sans saut
  nav = null;
  showNavGuide(null);
  const lr = !!(menuHand && menuHand.pressed && !drag && !obj && !pinchOnMenu(menuHand));
  updateReach(lr ? menuHand : null);
}

// raccourci portée : l'autre main pince et avance (plus loin) ou recule (plus près), même en plein trait
let reachAdj = null;
function updateReach(m) {
  if (!m) {
    if (reachAdj) { setSetting('reach', settings.reach); reachAdj = null; drawMenu(); }
    return;
  }
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(renderer.xr.getCamera().getWorldQuaternion(_q));
  f.y = 0;
  if (f.lengthSq() < 1e-4) return;
  f.normalize();
  if (!reachAdj) { reachAdj = { r0: settings.reach || 0, p0: m.base.clone(), f }; sfx('tick'); }
  const d = _b.copy(m.base).sub(reachAdj.p0).dot(reachAdj.f);           // cm gagnés vers l'avant
  settings.reach = Math.round(THREE.MathUtils.clamp(reachAdj.r0 + d * 2.5, 0, REACH_MAX) * 100) / 100;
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
}

// remet tout en place : dessin à taille réelle dans le repère de la pièce (son sol au vrai sol),
// palette revenue au poignet
function recaler(quiet = false) {
  drawing.position.set(0, 0, 0);
  drawing.quaternion.identity();
  drawing.scale.setScalar(1);
  drawing.updateMatrixWorld(true);
  pinned = false;
  drag = null;
  if (!quiet) flash('Recalé : taille réelle, au sol');
}

function navHint() {
  if (!nav) return '';
  const parts = [];
  if (nav.scaleOn) parts.push(`×${Math.exp(nav.lr).toFixed(2).replace('.', ',')}`);
  if (nav.angleOn) parts.push(`${Math.round(THREE.MathUtils.radToDeg(nav.da))}°`);
  if (parts.length) return 'Objet ' + parts.join(' · ');
  return 'Écarte pour agrandir l\'objet, tourne pour le pivoter';
}

// ---------- curseur et consigne ----------

const hint = makeLabel(1024, 0.3);           // consigne : dit quoi faire maintenant

// ---------- aide : un rappel discret dans un coin, la liste des commandes quand on lève le petit doigt ----------
const helpTag = makeLabel(1024, 0.22);
helpTag.material.opacity = 0.5;
setLabel(helpTag, 'Lève le petit doigt : aide');
scene.add(helpTag);
const helpCanvas = document.createElement('canvas');
helpCanvas.width = 960; helpCanvas.height = 1120;
const helpTex = new THREE.CanvasTexture(helpCanvas);
helpTex.colorSpace = THREE.SRGBColorSpace;
helpTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
const help = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44 * 1120 / 960),
  new THREE.MeshBasicMaterial({ map: helpTex, transparent: true, depthTest: false }));
help.renderOrder = 12;
help.visible = false;
scene.add(help);
helpTag.visible = false;
renderer.xr.addEventListener('sessionend', () => { helpTag.visible = help.visible = false; });

function drawHelp() {
  const D = settings.rightDraw ? 'droite' : 'gauche', O = settings.rightDraw ? 'gauche' : 'droite';
  const rows = [
    ['Dessiner', `pincer avec la main ${D}`],
    ['Ouvrir le menu', `paume ${D} tournée vers toi`],
    ['Appuyer sur un bouton', `le toucher avec l'index ${O}`],
    ['Déplacer le menu', 'le pincer n\'importe où et lâcher'],
    ['Menu remis sur la main', 'V tenu (index + majeur)'],
    ['Menu devant toi', 'V tenu quand il est fermé'],
    ['Dessiner plus loin / près', `pendant un trait, main ${O} pince et avance / recule`],
    ['Annuler', 'index + majeur glissés vers la gauche'],
    ['Rétablir', 'index + majeur glissés vers la droite'],
    ['Tourner, agrandir un dessin', 'outil Déplacer, l\'autre main pince et écarte'],
    ['Tout effacer', 'menu Outils › Vider (deux touches)'],
    ['Manettes', 'gâchette = dessiner, A / X annule, B / Y rétablit'],
  ];
  const g = helpCanvas.getContext('2d'), W = helpCanvas.width, H = helpCanvas.height;
  g.clearRect(0, 0, W, H);
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 48); g.fillStyle = UI.white; g.fill();
  g.lineWidth = 3; g.strokeStyle = UI.line; g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.font = '700 46px system-ui'; g.fillStyle = UI.ink; g.fillText('Commandes', 48, 82);
  g.font = '500 26px system-ui'; g.fillStyle = UI.muted; g.textAlign = 'right'; g.fillText('baisse le petit doigt pour fermer', W - 48, 84);
  g.textAlign = 'left';
  rows.forEach(([a, b], i) => {
    const y = 170 + i * 76;
    if (i % 2 === 0) { g.beginPath(); g.roundRect(28, y - 36, W - 56, 72, 20); g.fillStyle = UI.soft; g.fill(); }
    g.font = '600 30px system-ui'; g.fillStyle = UI.ink; g.fillText(a, 52, y - 12);
    g.font = '500 26px system-ui'; g.fillStyle = UI.muted; g.fillText(b, 52, y + 20);
  });
  helpTex.needsUpdate = true;
}

let helpOn = 0, helpOff = 0;
function updateHelp() {
  renderer.xr.getCamera().getWorldQuaternion(_q);
  const raised = inputs.some(m => m.isHand && m.tracked && m.pinky);
  const now = performance.now();
  if (raised) { helpOff = 0; if (!helpOn) helpOn = now; } else { helpOn = 0; if (!helpOff) helpOff = now; }
  const show = raised ? now - helpOn > 250 : help.visible && now - helpOff < 400;   // ni clignotement, ni ouverture par erreur
  _c.set(0, -0.04, -0.7).applyQuaternion(_q).add(head);
  if (show && !help.visible) { drawHelp(); help.position.copy(_c); sfx('tick'); }
  help.visible = show;
  if (show) { help.position.lerp(_c, 0.12); help.lookAt(head); }
  helpTag.visible = !show;
  helpTag.position.copy(head).add(_c.set(-0.3, -0.28, -0.9).applyQuaternion(_q));   // en bas à gauche, toujours dans le champ
}
hint.visible = false;
scene.add(measure, hint);

const cursor = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: state.color }));
const eraserCursor = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: 0xff4444, wireframe: true }));
eraserCursor.scale.setScalar(0.02);
// symétrie : un second curseur, discret, montre où le reflet se dessine
const ghost = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: state.color, transparent: true, opacity: 0.45 }));
scene.add(cursor, eraserCursor, ghost);
// portée : un fil fin relie la main au point de tracé
const reachLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }),
);
reachLine.frustumCulled = false;
reachLine.visible = false;
scene.add(reachLine);

let wasPressed = false, blocked = false;

function updateTools(right) {
  if (!right) {
    if (wasPressed) end();
    wasPressed = false;
    cursor.visible = eraserCursor.visible = ghost.visible = reachLine.visible = false;
    updateHover(null);
    return;
  }
  const hit = menuHit(right.tip);
  const p = right.pos.clone();

  if (right.pressed && !wasPressed) {
    blocked = hit.near || pinchOnMenu(right) || !!drag || !!nav || (handMode && facing && !pinned);   // paume tournée = on regarde le menu, pas de trait    // un pincement sur la palette (on l'attrape) ou pendant une retouche ne dessine pas
    if (!blocked) { if (BRUSH_TOOLS.some(t => t[0] === state.tool)) pushRecent(state.color); begin(p); }
  } else if (right.pressed && !blocked) {
    if (!nav) move(p, right.pressure);       // pendant la retouche, l'autre main pilote l'objet
  }
  else if (!right.pressed && wasPressed && !blocked) end();
  wasPressed = right.pressed;
  updateHover(hit.near ? null : p);   // cadre autour du dessin visé

  const erasing = state.tool === 'eraser';
  const show = !hit.near;
  cursor.visible = show && !erasing;
  eraserCursor.visible = show && erasing;
  cursor.position.copy(p);
  eraserCursor.position.copy(p);
  reachLine.visible = show && settings.reach > 0.005;
  if (reachLine.visible) {
    const a = reachLine.geometry.attributes.position;
    a.setXYZ(0, right.base.x, right.base.y, right.base.z);
    a.setXYZ(1, p.x, p.y, p.z);
    a.needsUpdate = true;
  }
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
  if (reachAdj) return settings.reach > 0.005 ? `Portée : ${Math.round(settings.reach * 100)} cm • avance ou recule l'autre main` : 'Portée : sur la main';
  if (drag) return follow ? 'Lâche : la palette restera là et te suivra' : 'Lâche : la palette restera fixée là';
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
    // « left » = main du menu (droite par défaut), « right » = main qui dessine (gauche par défaut) ;
    // le réglage « Dessiner à droite » les échange
    const left = bySide(settings.rightDraw ? 'left' : 'right'), right = bySide(settings.rightDraw ? 'right' : 'left');
    renderer.xr.getCamera().getWorldQuaternion(_cq);
    _right.set(1, 0, 0).applyQuaternion(_cq);
    for (const inp of inputs) {
      updateSwipe(inp);
      if (!inp.swipeDir) continue;                       // glissé à deux doigts (ou A / X, B / Y)
      const dir = inp.swipeDir;
      inp.swipeDir = 0;
      if (!action && !nav) { if (dir < 0) undo(); else redo(); }
    }
    for (const inp of inputs) updatePeace(inp);
    updateMenu(right, left);                           // menu au poignet de la main qui dessine, l'autre main appuie (elle ne dessine pas)
    setViewer(head);
    updateNav(left, right);
    updateTools(right);
    updateGuides();
    updatePhysics(dt);
    followSun(head);
    if (settings.shadows && ++shadowTick % 30 === 0) drawing.traverse(n => { if (n.isMesh) n.castShadow = true; });
    updateHint(left, right);
    updateHelp();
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
    recaler(true);                     // on entre : dessin à taille réelle, son sol au vrai sol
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
