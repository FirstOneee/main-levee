// Main Levée VR • dessin 3D dans l'espace avec un casque VR (three.js + WebXR)
//
// Main droite (ou manette droite) : pincer / gâchette = utiliser l'outil.
// Main gauche : tourne la paume vers toi (montre l'intérieur du poignet) = la palette s'ouvre au-dessus.
//   On touche ses boutons avec l'index droit. Pincer la barre du haut et tirer = poser la palette dans l'espace.
// Navigation : main gauche pincée = attraper le dessin et le déplacer (plus vite que la main),
//   les deux mains pincées = écarter pour agrandir, rapprocher pour réduire, tourner autour.
// Annuler : petit pincement pouce + majeur, n'importe quelle main (manettes : bouton A ou X).
// Repère 'local-floor' : tout ce qui est dessiné est fixé dans la pièce, rien ne suit la tête.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';

const COLORS = ['#ffffff', '#38bdf8', '#f472b6', '#facc15', '#4ade80', '#fb923c', '#a78bfa', '#1f1f1f'];
const SIZES = { S: 0.003, M: 0.007, L: 0.015 };           // rayon en mètres
const state = { tool: 'brush', color: COLORS[1], size: 'M', wire: false };

// ---------- scène ----------

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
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

scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(1, 3, 2);
scene.add(sun);

const env = new THREE.Group();                               // sol, caché en passthrough
env.add(new THREE.GridHelper(10, 40, 0x334466, 0x1c2233));
scene.add(env);

// tous les dessins : fixés à la pièce, mais on peut les déplacer / agrandir / tourner à deux mains
const drawing = new THREE.Group();
scene.add(drawing);
const toLocal = p => { drawing.updateMatrixWorld(); return drawing.worldToLocal(p.clone()); };
const zs = () => drawing.scale.x;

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
    pressed: false, trigger: false,
    mid: false, midTap: false, gamepad: null, btnWas: false,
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
    if (!inp.pressed && d < 0.018) inp.pressed = true;          // hystérésis
    else if (inp.pressed && d > 0.032) inp.pressed = false;
    // annuler : pouce + majeur, index bien écarté (jamais confondu avec dessiner)
    const md = j['middle-finger-tip'];
    if (md) {
      const dm = md.getWorldPosition(_p).distanceTo(_b);
      if (!inp.mid && dm < 0.02 && d > 0.04) { inp.mid = true; inp.midTap = true; }
      else if (inp.mid && dm > 0.035) inp.mid = false;
    }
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
    const btn = !!(inp.gamepad && inp.gamepad.buttons[4] && inp.gamepad.buttons[4].pressed);   // A ou X
    if (btn && !inp.btnWas) inp.midTap = true;
    inp.btnWas = btn;
  }
  if (!inp.smooth) inp.smooth = target.clone();
  else inp.smooth.lerp(target, 0.5);
  inp.pos.copy(inp.smooth);
}

const bySide = s => inputs.find(x => x.active && x.tracked && x.side === s);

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
  return _n.dot(_h.subVectors(head, left.wrist).normalize());
}

// ---------- palette (canvas sur un plan) ----------

// Même palette que la version ordinateur.
const ICON_PATHS = {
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
};
const ICON2D = Object.fromEntries(Object.entries(ICON_PATHS).map(([k, ds]) => [k, ds.map(d => new Path2D(d))]));
const DRAW_TOOLS = [['pencil', 'Crayon'], ['brush', 'Pinceau'], ['fill', 'Remplir'], ['eraser', 'Gomme']];
const SHAPE_TOOLS = [['ruler', 'Règle'], ['cube', 'Cube'], ['sphere', 'Sphère'], ['cylinder', 'Cylindre']];
const TOOL_LIST = [...DRAW_TOOLS, ...SHAPE_TOOLS];
const SHAPES = ['ruler', 'cube', 'sphere', 'cylinder'];
const UI = { paper: '#fbf9f4', ink: '#151515', muted: '#8a857a', line: '#e6e0d3', soft: '#efeadf', red: '#e5484d', accent: '#1d3cff' };

// mise en page en pixels du canvas (2x la version ordi)
const CW = 720, PAD = 32, PANEL_H = 888, CH = 1016;
const BUTTONS = [];      // {kind, val, label, x, y, w, h, panel}
const SECTIONS = [];     // {title, y}
(function layout() {
  const inner = CW - PAD * 2;
  const row = (items, y, h, gap = 12) => {
    const tot = items.reduce((s, it) => s + (it.flex || 1), 0);
    let x = PAD;
    const unit = (inner - gap * (items.length - 1)) / tot;
    items.forEach(it => { const w = unit * (it.flex || 1); BUTTONS.push({ ...it, x, y, w, h, panel: true }); x += w + gap; });
  };
  BUTTONS.push({ kind: 'grip', x: 0, y: 0, w: CW - PAD - 72, h: 84, panel: true });   // barre pour déplacer
  BUTTONS.push({ kind: 'close', x: CW - PAD - 56, y: 16, w: 56, h: 56, panel: true });
  SECTIONS.push({ title: 'DESSIN', y: 104 });
  row(DRAW_TOOLS.map(([v, l]) => ({ kind: 'tool', val: v, label: l })), 140, 116, 8);
  SECTIONS.push({ title: 'FORMES', y: 280 });
  row(SHAPE_TOOLS.map(([v, l]) => ({ kind: 'tool', val: v, label: l })), 316, 116, 8);
  SECTIONS.push({ title: 'COULEUR', y: 456 });
  const d = 64, g = (inner - d * 8) / 7;
  COLORS.forEach((c, i) => BUTTONS.push({ kind: 'color', val: c, x: PAD + i * (d + g), y: 492, w: d, h: d, panel: true }));
  SECTIONS.push({ title: 'ÉPAISSEUR', y: 580 });
  row([{ kind: 'size', val: 'S' }, { kind: 'size', val: 'M' }, { kind: 'size', val: 'L' }, { kind: 'wire', flex: 1.4 }], 616, 92);
  SECTIONS.push({ title: 'ACTIONS', note: 'pouce + majeur = annuler', y: 732 });
  row([{ kind: 'undo', label: 'Annuler' }, { kind: 'redo', label: 'Rétablir' }, { kind: 'clear', label: 'Vider' }], 768, 88, 12);
  // pastille repliée, sous la palette (au plus près du poignet)
  BUTTONS.push({ kind: 'chip', x: 0, y: CH - 112, w: 460, h: 104, panel: false });
})();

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

let hover = null, lastPoke = 0, clearArmed = 0, menuOpen = false, openT = 0;
let pinned = false, drag = null, handMode = false;

function drawIcon(g, name, cx, cy, size, color) {
  g.save();
  g.translate(cx - size / 2, cy - size / 2);
  g.scale(size / 24, size / 24);
  g.strokeStyle = color; g.lineWidth = 1.8; g.lineCap = 'round'; g.lineJoin = 'round';
  ICON2D[name].forEach(p => g.stroke(p));
  g.restore();
}

function drawMenu() {
  const g = menuCanvas.getContext('2d');
  g.clearRect(0, 0, CW, CH);
  g.textBaseline = 'middle';
  const toolName = TOOL_LIST.find(t => t[0] === state.tool)[1];

  if (menuOpen) {
    // effet d'ouverture : la palette monte depuis la pastille
    const k = Math.min(1, (performance.now() - openT) / 220), e = 1 - Math.pow(1 - k, 3);
    g.save();
    g.globalAlpha = e;
    g.translate(0, (1 - e) * 24);
    g.fillStyle = UI.paper;
    g.beginPath(); g.roundRect(0, 0, CW, PANEL_H, 40); g.fill();
    g.textAlign = 'left';
    for (const s of SECTIONS) {
      g.fillStyle = UI.line; g.fillRect(PAD, s.y - 16, CW - PAD * 2, 2);
      g.fillStyle = UI.muted; g.font = '600 22px ui-monospace, monospace';
      g.fillText(s.title, PAD, s.y + 12);
      if (s.note) { g.textAlign = 'right'; g.font = '500 22px system-ui'; g.fillText(s.note, CW - PAD, s.y + 12); g.textAlign = 'left'; }
    }
    for (const b of BUTTONS) {
      if (!b.panel) continue;
      const on = (b.kind === 'tool' && state.tool === b.val) || (b.kind === 'color' && state.color === b.val)
        || (b.kind === 'size' && state.size === b.val);
      const isHover = hover === b;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      if (b.kind === 'grip') {
        const active = isHover || drag;
        if (active) { g.fillStyle = UI.soft; g.beginPath(); g.roundRect(12, 12, b.w - 12, b.h - 16, 24); g.fill(); }
        g.fillStyle = active ? UI.ink : UI.line;
        g.beginPath(); g.roundRect(PAD + 4, cy - 6, active ? 72 : 56, 12, 6); g.fill();
        g.fillStyle = UI.muted; g.font = '600 22px ui-monospace, monospace';
        g.fillText('PALETTE', PAD + 96, cy + 2);
        continue;
      }
      if (b.kind === 'color') {
        if (on) { g.fillStyle = UI.ink; g.beginPath(); g.arc(cx, cy, b.w / 2 + 8, 0, 7); g.fill();
          g.fillStyle = UI.paper; g.beginPath(); g.arc(cx, cy, b.w / 2 + 4, 0, 7); g.fill(); }
        g.fillStyle = b.val; g.beginPath(); g.arc(cx, cy, b.w / 2 * (isHover ? 1.08 : 1), 0, 7); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 3; g.stroke();
        continue;
      }
      let bg = 'transparent', fg = UI.ink;
      if (['wire', 'undo', 'redo', 'clear', 'close'].includes(b.kind)) bg = UI.soft;
      if (isHover) bg = '#e4ddcd';
      if (on) { bg = UI.ink; fg = UI.paper; }
      if (b.kind === 'clear' && clearArmed) { bg = UI.red; fg = '#fff'; }
      g.fillStyle = bg;
      g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, b.kind === 'close' ? b.h / 2 : 24); g.fill();
      g.fillStyle = fg; g.textAlign = 'center';
      if (b.kind === 'tool') {
        drawIcon(g, b.val, cx, cy - 16, 44, fg);
        g.font = '600 21px system-ui'; g.fillText(b.label, cx, cy + 32);
      } else if (b.kind === 'size') {
        g.beginPath(); g.arc(cx, cy, { S: 6, M: 11, L: 18 }[b.val], 0, 7); g.fill();
      } else if (b.kind === 'wire') {
        g.font = '600 26px system-ui'; g.fillText(state.wire ? 'Fil de fer' : 'Plein', cx, cy);
      } else if (b.kind === 'close') {
        drawIcon(g, 'close', cx, cy, 28, fg);
      } else {
        const text = b.kind === 'clear' && clearArmed ? 'Sûr ?' : b.label;
        g.font = '600 24px system-ui';
        const tw = g.measureText(text).width;
        drawIcon(g, b.kind === 'clear' ? 'trash' : b.kind, cx - tw / 2 - 6, cy, 32, fg);
        g.textAlign = 'left'; g.fillText(text, cx - tw / 2 + 18, cy);
      }
      g.textAlign = 'left';
    }
    g.restore();
  }

  // pastille : outil + couleur + taille
  const c = BUTTONS.find(b => b.kind === 'chip');
  g.fillStyle = UI.paper;
  g.beginPath(); g.roundRect(c.x, c.y, c.w, c.h, c.h / 2); g.fill();
  if (hover === c) { g.strokeStyle = UI.accent; g.lineWidth = 6; g.stroke(); }
  const r = 36, cy = c.y + c.h / 2;
  g.fillStyle = UI.ink; g.beginPath(); g.arc(c.x + 16 + r, cy, r, 0, 7); g.fill();
  drawIcon(g, state.tool, c.x + 16 + r, cy, 40, UI.paper);
  g.fillStyle = UI.ink; g.textAlign = 'left'; g.font = '600 32px system-ui';
  g.fillText(toolName, c.x + 108, cy);
  const x = c.x + 108 + g.measureText(toolName).width + 22;
  g.fillStyle = state.color; g.beginPath(); g.arc(x + 16, cy, 16, 0, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = UI.ink; g.fillText(state.size, x + 44, cy);
  menuTex.needsUpdate = true;
}
drawMenu();

// renvoie {near, btn, at} pour un point du monde
//   btn : bouton touché (doigt collé au plan), at : bouton visé à quelques cm (pour attraper la barre)
function menuHit(p) {
  if (!menu.visible) return { near: false, btn: null, at: null };
  const l = menu.worldToLocal(p.clone());
  const px = (l.x + MENU_W / 2) / MENU_W * CW, py = (MENU_H / 2 - l.y) / MENU_H * CH;
  const at = BUTTONS.find(b => (b.panel ? menuOpen : true) && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null;
  const overPanel = menuOpen && px >= 0 && px <= CW && py >= 0 && py <= PANEL_H;
  const near = (overPanel || !!at) && Math.abs(l.z) < 0.06;
  return { near, at: Math.abs(l.z) < 0.05 ? at : null, btn: Math.abs(l.z) > 0.015 ? null : at };
}

function toggleMenu(open = !menuOpen) {
  if (open !== menuOpen) openT = performance.now();
  menuOpen = open;
  clearArmed = 0;
  drawMenu();
}

function pressButton(b) {
  const { kind, val } = b;
  if (kind === 'grip') return;
  if (kind !== 'clear') clearArmed = 0;
  if (kind === 'chip') {
    if (pinned) { pinned = false; toggleMenu(false); }      // palette posée : la pastille la renvoie au poignet
    else if (!handMode) toggleMenu();                        // manettes : la pastille ouvre / ferme
  }
  if (kind === 'close') { pinned = false; palmShut = true; toggleMenu(false); }
  if (kind === 'tool') {
    state.tool = val; toolChangedAt = performance.now();
    if (!pinned) { palmShut = true; toggleMenu(false); }     // choisir un outil referme la palette
  }
  if (kind === 'color') state.color = val;
  if (kind === 'size') state.size = val;
  if (kind === 'wire') state.wire = !state.wire;
  if (kind === 'undo') undo();
  if (kind === 'redo') redo();
  if (kind === 'clear') {
    if (clearArmed && performance.now() - clearArmed < 2500) { clearAll(); clearArmed = 0; }
    else clearArmed = performance.now();
  }
  drawMenu();
}

const head = new THREE.Vector3();
let palmShut = false;   // après un choix d'outil, il faut retourner la main pour rouvrir
function updateMenu(left, right) {
  renderer.xr.getCamera().getWorldPosition(head);
  handMode = !!(left && left.isHand);
  menu.visible = pinned || !!left;
  if (!menu.visible) return;
  const now = performance.now();

  // ouvrir / fermer en tournant la paume gauche vers soi
  if (!pinned && left) {
    const f = palmFacing(left);
    if (f !== null) {
      if (f < 0.25) { palmShut = false; if (menuOpen) toggleMenu(false); }
      else if (f > 0.6 && !menuOpen && !palmShut) toggleMenu(true);
    }
  }

  // déplacer la palette : pincer la barre du haut avec la main droite, la lâcher où on veut
  const hit = right ? menuHit(right.tip) : { at: null, btn: null };
  if (!drag && right && right.pressed && !wasPressed && menuOpen && hit.at && hit.at.kind === 'grip') {
    drag = { off: menu.position.clone().sub(right.pos) };
  }
  if (drag) {
    if (right && right.pressed) menu.position.copy(right.pos).add(drag.off);
    else { drag = null; pinned = true; drawMenu(); }
  } else if (!pinned && left) {
    _a.copy(left.wrist);
    _a.y += 0.05 + MENU_H / 2;      // la palette flotte juste au-dessus du poignet
    menu.position.lerp(_a, 0.4);
  }
  menu.lookAt(head);
  menu.updateMatrixWorld();

  if (clearArmed && now - clearArmed > 2500) { clearArmed = 0; drawMenu(); }
  if (menuOpen && now - openT < 260) drawMenu();   // animation d'ouverture

  const btn = drag ? null : (hit.btn || (hit.at && hit.at.kind === 'grip' ? hit.at : null));
  const changed = btn !== hover;
  if (btn && changed && now - lastPoke > 350) {
    lastPoke = now;
    hover = btn;
    pressButton(btn);
  }
  if (changed) { hover = btn; drawMenu(); }
}

// ---------- trait : tube construit au fil des points ----------

class Stroke {
  constructor(color, radius, style = 'brush') {
    this.r = radius; this.seg = style === 'brush' ? 8 : 5; this.max = 3000; this.rings = 0;
    this.pts = [];
    this.n = new THREE.Vector3();
    const seg = this.seg;
    this.pos = new Float32Array(this.max * seg * 3);
    this.nor = new Float32Array(this.max * seg * 3);
    const idx = new Uint32Array((this.max - 1) * seg * 6);
    for (let i = 0; i < this.max - 1; i++) for (let s = 0; s < seg; s++) {
      const a = i * seg + s, b = i * seg + (s + 1) % seg, c = a + seg, d = b + seg;
      idx.set([a, c, b, b, c, d], (i * seg + s) * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    // crayon : trait fin et mat ; pinceau : tube rond et satiné
    const m = new THREE.MeshStandardMaterial({ color, roughness: style === 'brush' ? 0.45 : 1, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.userData = { kind: 'stroke', pts: this.pts, r: radius };
  }

  add(p) {
    const last = this.pts[this.pts.length - 1];
    if (last && last.distanceTo(p) < Math.max(0.003 / zs(), this.r * 0.6)) return;
    if (this.rings >= this.max) return;
    this.pts.push(p.clone());
    if (!last) return;
    const t = p.clone().sub(last).normalize();
    if (this.rings === 0) {
      this.n.set(0, 1, 0);
      if (Math.abs(t.y) > 0.9) this.n.set(1, 0, 0);
      this.ring(last, t);
    }
    this.ring(p, t);
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.setDrawRange(0, (this.rings - 1) * this.seg * 6);
  }

  // anneau de sommets autour de p, repère transporté pour éviter les torsions
  ring(p, t) {
    this.n.addScaledVector(t, -this.n.dot(t));
    if (this.n.lengthSq() < 1e-8) this.n.set(t.y, -t.x, 0);
    this.n.normalize();
    const b = new THREE.Vector3().crossVectors(t, this.n);
    for (let s = 0; s < this.seg; s++) {
      const ang = s / this.seg * Math.PI * 2;
      const nx = this.n.x * Math.cos(ang) + b.x * Math.sin(ang);
      const ny = this.n.y * Math.cos(ang) + b.y * Math.sin(ang);
      const nz = this.n.z * Math.cos(ang) + b.z * Math.sin(ang);
      const k = (this.rings * this.seg + s) * 3;
      this.nor.set([nx, ny, nz], k);
      this.pos.set([p.x + nx * this.r, p.y + ny * this.r, p.z + nz * this.r], k);
    }
    this.rings++;
  }

  finish() {
    if (this.pts.length < 2) return false;
    const capGeo = new THREE.SphereGeometry(this.r, 12, 8);
    for (const p of [this.pts[0], this.pts[this.pts.length - 1]]) {
      const cap = new THREE.Mesh(capGeo, this.mesh.material);
      cap.position.copy(p);
      this.mesh.add(cap);
    }
    return true;
  }
}

// remplissage : surface plane qui passe au mieux par le contour tracé
function makeFill(pts, color) {
  if (pts.length < 3) return null;
  const c = new THREE.Vector3();
  pts.forEach(p => c.add(p));
  c.divideScalar(pts.length);
  const n = new THREE.Vector3();                     // normale de Newell
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  if (n.lengthSq() < 1e-12) return null;
  n.normalize();
  const u = new THREE.Vector3(1, 0, 0);
  if (Math.abs(n.x) > 0.9) u.set(0, 1, 0);
  u.addScaledVector(n, -u.dot(n)).normalize();
  const v = new THREE.Vector3().crossVectors(n, u);
  const shape = new THREE.Shape(pts.map(p => { const d = p.clone().sub(c); return new THREE.Vector2(d.dot(u), d.dot(v)); }));
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide }));
  mesh.position.copy(c);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
  mesh.userData.kind = 'fill';
  return mesh;
}

// ---------- formes, règle, étiquettes ----------

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_EDGES = new THREE.EdgesGeometry(UNIT_BOX);
const UNIT_SPHERE = new THREE.SphereGeometry(1, 32, 16);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 32);
const UNIT_ROD = new THREE.CylinderGeometry(1, 1, 1, 12);
const Y = new THREE.Vector3(0, 1, 0);

const mat = (color, wire = false) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, wireframe: wire });

function createShape(type) {
  let obj;
  if (type === 'cube' && state.wire) obj = new THREE.LineSegments(UNIT_EDGES, new THREE.LineBasicMaterial({ color: state.color }));
  else if (type === 'cube') obj = new THREE.Mesh(UNIT_BOX, mat(state.color));
  else if (type === 'sphere') obj = new THREE.Mesh(UNIT_SPHERE, mat(state.color, state.wire));
  else obj = new THREE.Mesh(UNIT_CYL, mat(state.color, state.wire));
  obj.userData.kind = type;
  return obj;
}

const cm = v => (v * 100).toFixed(1).replace('.', ',');

// place la forme entre le point de départ a et le point courant b (repère du dessin), renvoie le texte de mesure
function updateShape(obj, type, a, b) {
  const m = 0.005;
  if (type === 'cube') {
    obj.position.addVectors(a, b).multiplyScalar(0.5);
    obj.scale.set(Math.max(m, Math.abs(b.x - a.x)), Math.max(m, Math.abs(b.y - a.y)), Math.max(m, Math.abs(b.z - a.z)));
    return `${cm(obj.scale.x)} × ${cm(obj.scale.y)} × ${cm(obj.scale.z)} cm`;
  }
  if (type === 'sphere') {
    const r = Math.max(m, a.distanceTo(b));
    obj.position.copy(a);
    obj.scale.setScalar(r);
    return `r ${cm(r)} cm`;
  }
  const h = b.y - a.y;
  const r = Math.max(m, Math.hypot(b.x - a.x, b.z - a.z));
  obj.position.set(a.x, a.y + h / 2, a.z);
  obj.scale.set(r, Math.max(m, Math.abs(h)), r);
  return `r ${cm(r)} • h ${cm(Math.abs(h))} cm`;
}

function setRod(rod, a, b, radius) {
  const d = _a.subVectors(b, a);
  rod.position.addVectors(a, b).multiplyScalar(0.5);
  rod.scale.set(radius, Math.max(0.0001, d.length()), radius);
  if (d.lengthSq() > 1e-10) rod.quaternion.setFromUnitVectors(Y, d.normalize());
}

// aimante la direction sur les axes X / Y / Z si on est à moins de 8°
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
function snap(a, b) {
  const d = b.clone().sub(a);
  const len = d.length();
  if (len < 1e-4) return b.clone();
  for (const ax of AXES) {
    const c = d.dot(ax) / len;
    if (Math.abs(c) > Math.cos(THREE.MathUtils.degToRad(8))) return a.clone().addScaledVector(ax, Math.sign(c) * len);
  }
  return b.clone();
}

function makeLabel(cw = 512, sx = 0.16) {
  const c = document.createElement('canvas');
  c.width = cw; c.height = 96;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(sx, sx * 96 / cw, 1);
  s.renderOrder = 10;
  s.userData.canvas = c;
  return s;
}
function setLabel(s, text, light = false) {
  if (s.userData.text === text) return;
  s.userData.text = text;
  const c = s.userData.canvas, g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  g.font = '600 44px system-ui';
  const w = Math.min(c.width - 8, g.measureText(text).width + 40);
  g.fillStyle = light ? UI.paper : 'rgba(0,0,0,0.7)';
  g.beginPath(); g.roundRect((c.width - w) / 2, 8, w, 80, 20); g.fill();
  g.fillStyle = light ? UI.ink : '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, 50);
  s.material.map.needsUpdate = true;
}

const measure = makeLabel();                 // étiquette de mesure pendant le tracé des formes
measure.visible = false;
const hint = makeLabel(1024, 0.3);           // consigne : dit quoi faire maintenant
hint.visible = false;
scene.add(measure, hint);

// ---------- historique ----------

const history = [];
let redoStack = [], flashText = '', flashT = -1e9;
function record(h) { history.push(h); redoStack = []; }
function addObj(obj) { drawing.add(obj); record({ type: 'add', objs: [obj] }); }
function apply(h, reverse) {
  const add = (h.type === 'add') !== reverse;
  h.objs.forEach(o => add ? drawing.add(o) : drawing.remove(o));
}
function flash(t) { flashText = t; flashT = performance.now(); }
function undo() {
  const h = history.pop();
  if (!h) { flash('Rien à annuler'); return; }
  apply(h, true);
  redoStack.push(h);
  flash('Annulé');
}
function redo() {
  const h = redoStack.pop();
  if (!h) { flash('Rien à rétablir'); return; }
  apply(h, false);
  history.push(h);
  flash('Rétabli');
}
function clearAll() {
  if (!drawing.children.length) return;
  const objs = [...drawing.children];
  objs.forEach(o => drawing.remove(o));
  record({ type: 'remove', objs });
}

// ---------- outils ----------

let action = null, actionT = 0, toolChangedAt = 0;

function hitTest(pw, pl) {
  const box = new THREE.Box3();
  for (let i = drawing.children.length - 1; i >= 0; i--) {
    const o = drawing.children[i];
    if (o.userData.kind === 'stroke') {
      const lim = o.userData.r + 0.015 / zs();
      if (o.userData.pts.some(q => q.distanceTo(pl) < lim)) return o;
    } else if (box.setFromObject(o).expandByScalar(0.015).containsPoint(pw)) {
      return o;
    }
  }
  return null;
}

function erase(pw) {
  const o = hitTest(pw, toLocal(pw));
  if (!o) return;
  drawing.remove(o);
  record({ type: 'remove', objs: [o] });
}

function begin(pw) {
  const tool = state.tool, p = toLocal(pw), k = zs();
  actionT = performance.now();
  if (tool === 'brush' || tool === 'pencil' || tool === 'fill') {
    const r = tool === 'brush' ? SIZES[state.size] : tool === 'pencil' ? Math.max(0.0012, SIZES[state.size] * 0.35) : 0.0015;
    const s = new Stroke(state.color, r / k, tool === 'brush' ? 'brush' : 'pencil');
    drawing.add(s.mesh);
    s.add(p);
    action = { tool, stroke: s, color: state.color };
  } else if (tool === 'eraser') {
    action = { tool };
    erase(pw);
  } else if (tool === 'ruler') {
    const g = new THREE.Group();
    g.userData.kind = 'ruler';
    const m = mat(state.color);
    const r = SIZES[state.size] * 0.6 / k;
    const rod = new THREE.Mesh(UNIT_ROD, m);
    const capA = new THREE.Mesh(UNIT_SPHERE, m), capB = new THREE.Mesh(UNIT_SPHERE, m);
    capA.scale.setScalar(r * 2.2); capB.scale.setScalar(r * 2.2);
    capA.position.copy(p);
    const label = makeLabel();
    label.scale.multiplyScalar(1 / k);
    g.add(rod, capA, capB, label);
    drawing.add(g);
    action = { tool, a: p.clone(), g, rod, capB, label, r };
    move(pw);
  } else {
    const obj = createShape(tool);
    drawing.add(obj);
    action = { tool, a: p.clone(), obj };
    measure.visible = true;
    move(pw);
  }
}

function move(pw) {
  if (!action) return;
  const t = action.tool, p = toLocal(pw);
  if (action.stroke) action.stroke.add(p);
  else if (t === 'eraser') erase(pw);
  else if (t === 'ruler') {
    const b = snap(action.a, p);
    setRod(action.rod, action.a, b, action.r);
    action.capB.position.copy(b);
    action.label.position.addVectors(action.a, b).multiplyScalar(0.5).y += 0.03 / zs();
    action.b = b;
    setLabel(action.label, `${cm(action.a.distanceTo(b))} cm`);
  } else {
    setLabel(measure, updateShape(action.obj, t, action.a, p));
    measure.position.copy(pw).y += 0.05;
  }
}

function end() {
  if (!action) return;
  const t = action.tool;
  if (t === 'fill') {
    drawing.remove(action.stroke.mesh);
    const m = makeFill(action.stroke.pts, action.color);
    if (m) addObj(m);
  } else if (action.stroke) {
    drawing.remove(action.stroke.mesh);
    if (action.stroke.finish()) addObj(action.stroke.mesh);
  } else if (t === 'ruler') {
    drawing.remove(action.g);
    if (action.b && action.a.distanceTo(action.b) > 0.01) addObj(action.g);
  } else if (t !== 'eraser') {
    drawing.remove(action.obj);
    const s = action.obj.scale;
    if (Math.max(s.x, s.y, s.z) > 0.01) addObj(action.obj);
    measure.visible = false;
  }
  action = null;
}

// abandonne le tracé en cours sans rien garder
function cancel() {
  if (!action) return;
  if (action.stroke) drawing.remove(action.stroke.mesh);
  if (action.g) drawing.remove(action.g);
  if (action.obj) drawing.remove(action.obj);
  measure.visible = false;
  action = null;
}

// ---------- navigation : attraper le dessin ----------

let nav = null;
const _m0 = new THREE.Vector3(), _m1 = new THREE.Vector3(), _rq = new THREE.Quaternion();

function updateNav(left, right) {
  const palmMenu = menuOpen && !pinned;                       // main gauche occupée à tenir la palette
  const lp = !!(left && left.pressed && !palmMenu);
  const rp = !!(right && right.pressed && !drag);
  if (lp && rp) {
    // deux mains pincées : écarter = agrandir, rapprocher = réduire, tourner = faire pivoter
    if (!nav || nav.mode !== 'two') {
      if (action) { if (performance.now() - actionT < 400) cancel(); else end(); }   // trait à peine commencé : on l'oublie
      blocked = true;
      nav = {
        mode: 'two', L0: left.pos.clone(), R0: right.pos.clone(),
        pos0: drawing.position.clone(), quat0: drawing.quaternion.clone(), s0: zs(),
      };
    }
    const { L0, R0 } = nav, L = left.pos, R = right.pos;
    _m0.addVectors(L0, R0).multiplyScalar(0.5);
    _m1.addVectors(L, R).multiplyScalar(0.5);
    const s = THREE.MathUtils.clamp(nav.s0 * L.distanceTo(R) / Math.max(L0.distanceTo(R0), 0.02), 0.05, 20);
    const k = s / nav.s0;
    const da = Math.atan2(R.x - L.x, R.z - L.z) - Math.atan2(R0.x - L0.x, R0.z - L0.z);
    _rq.setFromAxisAngle(Y, da);
    drawing.scale.setScalar(s);
    drawing.quaternion.copy(_rq).multiply(nav.quat0);
    drawing.position.copy(nav.pos0).sub(_m0).multiplyScalar(k).applyQuaternion(_rq).add(_m1);
  } else if (lp && !(right && right.pressed)) {
    // main gauche pincée seule : on attrape le dessin et on le déplace, 2,5 fois plus vite que la main
    if (!nav || nav.mode !== 'one') nav = { mode: 'one', L0: left.pos.clone(), pos0: drawing.position.clone() };
    drawing.position.copy(nav.pos0).addScaledVector(_m0.subVectors(left.pos, nav.L0), 2.5);
  } else {
    nav = null;
  }
}

// ---------- curseur et consigne ----------

const cursor = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: state.color }));
const eraserCursor = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: 0xff4444, wireframe: true }));
eraserCursor.scale.setScalar(0.02);
scene.add(cursor, eraserCursor);

let wasPressed = false, blocked = false;

function updateTools(right) {
  if (!right) {
    if (wasPressed) end();
    wasPressed = false;
    cursor.visible = eraserCursor.visible = false;
    return;
  }
  const hit = menuHit(right.tip);
  const p = right.pos.clone();

  if (right.pressed && !wasPressed) {
    blocked = hit.near || !!drag || !!nav;    // un pincement près de la palette ou pendant la navigation ne dessine pas
    if (!blocked) begin(p);
  } else if (right.pressed && !blocked) move(p);
  else if (!right.pressed && wasPressed && !blocked) end();
  wasPressed = right.pressed;

  const erasing = state.tool === 'eraser';
  const show = !hit.near && !(nav && nav.mode === 'two');
  cursor.visible = show && !erasing;
  eraserCursor.visible = show && erasing;
  cursor.position.copy(p);
  eraserCursor.position.copy(p);
  cursor.material.color.set(state.color);
  cursor.scale.setScalar(Math.max(SIZES[state.size], 0.004) * (right.pressed ? 1.2 : 1));
}

const HINTS = {
  pencil: 'Pince pour dessiner',
  brush: 'Pince pour peindre',
  fill: 'Pince et fais le tour de la zone',
  eraser: 'Pince sur un trait pour l\'effacer',
  ruler: 'Pince au point de départ',
  cube: 'Pince à un coin du cube',
  sphere: 'Pince au centre de la sphère',
  cylinder: 'Pince au centre de la base',
};
function hintText(right) {
  if (performance.now() - flashT < 900) return flashText;
  if (nav && nav.mode === 'two') return `Échelle ×${zs().toFixed(2).replace('.', ',')}`;
  if (nav) return 'Déplacement';
  if (drag) return 'Lâche pour poser la palette';
  if (!right || (menuOpen && !pinned)) return '';
  const t = state.tool;
  if (action) {
    if (t === 'fill') return 'Fais le tour, relâche pour remplir';
    if (t === 'ruler') return 'Tire, relâche pour poser';
    if (SHAPES.includes(t)) return 'Garde pincé, écarte, relâche pour poser';
    return '';
  }
  if (performance.now() - toolChangedAt < 4000 || t === 'fill' || SHAPES.includes(t)) return HINTS[t];
  return '';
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

renderer.setAnimationLoop(() => {
  if (renderer.xr.isPresenting) {
    inputs.forEach(updateInput);
    const left = bySide('left'), right = bySide('right');
    for (const inp of inputs) if (inp.midTap) {          // pouce + majeur (ou A / X) : annuler
      inp.midTap = false;
      if (!action && !nav) undo();
    }
    updateMenu(left, right);
    updateNav(left, right);
    updateTools(right);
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
  try {
    const session = await navigator.xr.requestSession(mode, {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['hand-tracking'],
    });
    const ar = mode === 'immersive-ar';
    scene.background = ar ? null : BG;
    env.visible = !ar;
    renderer.setClearColor(0x000000, ar ? 0 : 1);
    await renderer.xr.setSession(session);
    overlay.style.display = 'none';
    session.addEventListener('end', () => {
      overlay.style.display = '';
      scene.background = BG;
      env.visible = true;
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
