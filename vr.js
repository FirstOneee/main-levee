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
import {
  COLORS, SIZES, state, drawing, toLocal, zs, ICON_PATHS, DRAW_TOOLS, SHAPE_TOOLS, TOOL_LIST, SHAPES,
  UNIT_SPHERE, Y, makeLabel, setLabel, measure, action, actionT, undo, redo, clearAll, begin, move, end, cancel,
  setTool, flashMsg, toolHint,
} from './core3d.js';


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
scene.add(drawing);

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
const ICON2D = Object.fromEntries(Object.entries(ICON_PATHS).map(([k, ds]) => [k, ds.map(d => new Path2D(d))]));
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
    setTool(val);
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

const hint = makeLabel(1024, 0.3);           // consigne : dit quoi faire maintenant
hint.visible = false;
scene.add(measure, hint);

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

function hintText(right) {
  const f = flashMsg();
  if (f) return f;
  if (nav && nav.mode === 'two') return `Échelle ×${zs().toFixed(2).replace('.', ',')}`;
  if (nav) return 'Déplacement';
  if (drag) return 'Lâche pour poser la palette';
  if (!right || (menuOpen && !pinned)) return '';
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
