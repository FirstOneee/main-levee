// Main Levée • moteur de dessin 3D partagé (casque VR et téléphone)
// Traits, remplissage, formes, règle, gomme, annuler / rétablir. Tout est en mètres, dans le groupe `drawing`.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export const COLORS = ['#ffffff', '#38bdf8', '#f472b6', '#facc15', '#4ade80', '#fb923c', '#a78bfa', '#1f1f1f'];
export const SIZES = { S: 0.003, M: 0.007, L: 0.015 };           // rayon en mètres
// r : rayon libre (curseur de taille du téléphone) ; sinon on prend la taille S / M / L
export const state = { tool: 'brush', color: COLORS[1], size: 'M', wire: false, r: null, opacity: 1 };
export const radius = () => state.r || SIZES[state.size];

// tous les dessins : fixés à la pièce, mais on peut les déplacer / agrandir / tourner
export const drawing = new THREE.Group();
export const toLocal = p => { drawing.updateMatrixWorld(); return drawing.worldToLocal(p.clone()); };
export const zs = () => drawing.scale.x;
const _a = new THREE.Vector3();
const UI = { paper: '#fbf9f4', ink: '#151515' };

export const ICON_PATHS = {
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
  marker: ['M14 4l6 6-9 9H5v-6z', 'M12 6l6 6'],
  highlighter: ['M9 15l-4 4h6l2-2', 'M9 15l8-8 3 3-8 8z'],
  ink: ['M12 3l5 9-5 9-5-9z', 'M12 12v.01'],
  charcoal: ['M5 19l3-1 11-11-2-2L6 16z', 'M3 21h.01M6.5 21.5h.01M2.5 17.5h.01'],
  watercolor: ['M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z', 'M9 14a3 3 0 0 0 3 3'],
  neon: ['M3 12h4l2-5 4 10 2-5h6'],
  chalk: ['M4 16l9-9 4 4-9 9H4z', 'M13 7l2-2 4 4-2 2'],
  picker: ['M14 4l6 6', 'M17 7 7 17l-3 1 1-3L15 5'],
  duplicate: ['M8 8h12v12H8z', 'M4 16V4h12'],
  cone: ['M12 3 5 18', 'M12 3l7 15', 'M5 18a7 2.5 0 0 0 14 0'],
  plane: ['M3 16l6-7h12l-6 7z'],
  export: ['M12 3v12', 'M7 8l5-5 5 5', 'M5 21h14'],
  figure: ['M12 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4', 'M12 8v7M7 10.5h10M12 15l-3 6M12 15l3 6'],
  chair: ['M7 3h10v8H7z', 'M5 11h14v3H5z', 'M6 14v7M18 14v7'],
  sofa: ['M5 10V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3', 'M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3z', 'M5 17v2M19 17v2'],
  fox: ['M4 4l4 5h8l4-5-1 8-7 8-7-8z', 'M9.5 12h.01M14.5 12h.01'],
};
// pinceaux : k = épaisseur relative, seg = côtés du tube, alpha = transparence, glow = lumineux
export const BRUSH_STYLES = {
  pencil: { k: 0.35, seg: 5, rough: 1 },
  brush: { k: 1, seg: 8, rough: 0.45 },
  marker: { k: 1, seg: 4, rough: 0.8, flat: true },
  highlighter: { k: 1.8, seg: 6, rough: 0.9, alpha: 0.45 },
  ink: { k: 0.55, seg: 8, rough: 0.25, metal: 0.2 },
  charcoal: { k: 0.8, seg: 4, rough: 1, flat: true, dark: 0.55 },
  watercolor: { k: 1.5, seg: 10, rough: 0.9, alpha: 0.35 },
  neon: { k: 0.8, seg: 8, glow: true },
  chalk: { k: 0.9, seg: 5, rough: 1, flat: true, alpha: 0.85 },
};
export const BRUSH_TOOLS = [['pencil', 'Crayon'], ['brush', 'Pinceau'], ['marker', 'Feutre'], ['highlighter', 'Surligneur'],
  ['ink', 'Plume'], ['charcoal', 'Fusain'], ['watercolor', 'Aquarelle'], ['neon', 'Néon'], ['chalk', 'Craie']];
export const EDIT_TOOLS = [['fill', 'Peindre'], ['eraser', 'Gomme'], ['grab', 'Déplacer'], ['picker', 'Pipette'], ['duplicate', 'Dupliquer']];
export const DRAW_TOOLS = [...BRUSH_TOOLS, ...EDIT_TOOLS];
export const SHAPE_TOOLS = [['ruler', 'Règle'], ['cube', 'Cube'], ['sphere', 'Sphère'], ['cylinder', 'Cylindre'], ['cone', 'Cône'], ['plane', 'Plan']];
export const TOOL_LIST = [...DRAW_TOOLS, ...SHAPE_TOOLS];
export const SHAPES = SHAPE_TOOLS.map(t => t[0]);
// modèles de référence, posés en transparence pour dessiner par-dessus (fichiers dans modeles/, crédits dans modeles/CREDITS.md)
// [clé, nom, fichier, hauteur en mètres]
export const MODELS = [['figure', 'Mannequin', 'RiggedFigure.glb', 1.75], ['chair', 'Chaise', 'ChairDamaskPurplegold.glb', 0.95],
  ['sofa', 'Canapé', 'GlamVelvetSofa.glb', 0.85], ['fox', 'Renard', 'Fox.glb', 0.6]];
export const MODEL_ALPHA = 0.35;
// outils qui visent un dessin existant (le téléphone le choisit au rayon du doigt)
export const PICK_TOOLS = ['grab', 'picker', 'duplicate'];

// ---------- trait : tube construit au fil des points ----------

class Stroke {
  constructor(color, radius, style = 'brush') {
    const S = BRUSH_STYLES[style] || BRUSH_STYLES.brush;
    this.r = radius; this.seg = S.seg; this.max = 3000; this.rings = 0;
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
    const alpha = (S.alpha ?? 1) * state.opacity;
    const c = new THREE.Color(color);
    if (S.dark) c.multiplyScalar(S.dark);
    const see = { transparent: alpha < 1, opacity: alpha, depthWrite: alpha >= 1, side: THREE.DoubleSide };
    const m = S.glow ? new THREE.MeshBasicMaterial({ color: c, ...see })
      : new THREE.MeshStandardMaterial({ color: c, roughness: S.rough, metalness: S.metal || 0, flatShading: !!S.flat, ...see });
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
    new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide, transparent: state.opacity < 1, opacity: state.opacity }));
  mesh.position.copy(c);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
  mesh.userData.kind = 'fill';
  return mesh;
}

// ---------- modèles de référence ----------

const gltf = new GLTFLoader();
const modelCache = {};
function loadModel(def) {
  if (!modelCache[def[0]]) {
    modelCache[def[0]] = gltf.loadAsync(new URL('modeles/' + def[2], import.meta.url).href).then(g => {
      const s = g.scene;
      s.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(s).getSize(new THREE.Vector3());
      s.scale.multiplyScalar(def[3] / Math.max(size.y, 1e-6));        // à la bonne hauteur
      s.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(s), c = b.getCenter(new THREE.Vector3());
      s.position.x -= c.x; s.position.z -= c.z; s.position.y -= b.min.y;   // centré, posé au sol
      s.traverse(n => {
        n.frustumCulled = false;
        if (!n.material) return;
        const see = m => { const k = m.clone(); k.transparent = true; k.opacity = MODEL_ALPHA; k.depthWrite = false; return k; };
        n.material = Array.isArray(n.material) ? n.material.map(see) : see(n.material);
      });
      const wrap = new THREE.Group();
      wrap.add(s);
      return wrap;
    }).catch(e => { delete modelCache[def[0]]; throw e; });
  }
  return modelCache[def[0]];
}

// pose le modèle `key` au point `at` (monde), les pieds à floorY, tourné vers yaw ; s'annule comme le reste
export async function placeModel(key, at, floorY, yaw) {
  const def = MODELS.find(m => m[0] === key);
  if (!def) return null;
  flash('Chargement du modèle…');
  let base;
  try { base = await loadModel(def); } catch { flash('Modèle introuvable'); return null; }
  const obj = cloneSkinned(base);
  obj.userData = { kind: 'model', model: key };
  obj.position.copy(toLocal(new THREE.Vector3(at.x, floorY ?? at.y, at.z)));
  obj.scale.setScalar(1 / zs());
  const inv = drawing.getWorldQuaternion(new THREE.Quaternion()).invert();
  obj.quaternion.copy(inv).multiply(new THREE.Quaternion().setFromAxisAngle(Y, yaw));
  addObj(obj);
  flash(`${def[1]} posé : dessine par-dessus`);
  return obj;
}

// ---------- formes, règle, étiquettes ----------

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_EDGES = new THREE.EdgesGeometry(UNIT_BOX);
export const UNIT_SPHERE = new THREE.SphereGeometry(1, 32, 16);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 32);
const UNIT_CONE = new THREE.ConeGeometry(1, 1, 32);
const UNIT_ROD = new THREE.CylinderGeometry(1, 1, 1, 12);
export const Y = new THREE.Vector3(0, 1, 0);

const mat = (color, wire = false) => new THREE.MeshStandardMaterial({
  color, roughness: 0.5, wireframe: wire, transparent: state.opacity < 1, opacity: state.opacity,
});

function createShape(type) {
  let obj;
  const box = type === 'cube' || type === 'plane';
  if (box && state.wire) obj = new THREE.LineSegments(UNIT_EDGES, new THREE.LineBasicMaterial({ color: state.color }));
  else if (box) obj = new THREE.Mesh(UNIT_BOX, mat(state.color));
  else if (type === 'sphere') obj = new THREE.Mesh(UNIT_SPHERE, mat(state.color, state.wire));
  else if (type === 'cone') obj = new THREE.Mesh(UNIT_CONE, mat(state.color, state.wire));
  else obj = new THREE.Mesh(UNIT_CYL, mat(state.color, state.wire));
  obj.userData.kind = type;
  return obj;
}

export const cm = v => (v * 100).toFixed(1).replace('.', ',');

// place la forme entre le point de départ a et le point courant b (repère du dessin), renvoie le texte de mesure
function updateShape(obj, type, a, b) {
  const m = 0.005;
  if (type === 'cube') {
    obj.position.addVectors(a, b).multiplyScalar(0.5);
    obj.scale.set(Math.max(m, Math.abs(b.x - a.x)), Math.max(m, Math.abs(b.y - a.y)), Math.max(m, Math.abs(b.z - a.z)));
    return `${cm(obj.scale.x)} × ${cm(obj.scale.y)} × ${cm(obj.scale.z)} cm`;
  }
  if (type === 'plane') {
    // plan : rectangle entre les deux coins, épaisseur 2 mm sur l'axe le moins étiré
    obj.position.addVectors(a, b).multiplyScalar(0.5);
    const d = [Math.abs(b.x - a.x), Math.abs(b.y - a.y), Math.abs(b.z - a.z)];
    const thin = d.indexOf(Math.min(...d));
    const big = d.filter((_, i) => i !== thin);
    const s = d.map((v, i) => i === thin ? 0.002 / zs() : Math.max(m, v));
    obj.scale.set(s[0], s[1], s[2]);
    return `${cm(big[0])} × ${cm(big[1])} cm`;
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

export function makeLabel(cw = 512, sx = 0.16) {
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
export function setLabel(s, text, light = false) {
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


export const measure = makeLabel();                 // étiquette de mesure pendant le tracé des formes
measure.visible = false;

// ---------- historique ----------

const history = [];
let redoStack = [], flashText = '', flashT = -1e9;
function record(h) { history.push(h); redoStack = []; }
function addObj(obj) { drawing.add(obj); record({ type: 'add', objs: [obj] }); }
function apply(h, reverse) {
  if (h.type === 'move') { h.objs[0].position.copy(reverse ? h.from : h.to); return; }
  const add = (h.type === 'add') !== reverse;
  h.objs.forEach(o => add ? drawing.add(o) : drawing.remove(o));
}
export function flash(t) { flashText = t; flashT = performance.now(); }
export function undo() {
  const h = history.pop();
  if (!h) { flash('Rien à annuler'); return; }
  apply(h, true);
  redoStack.push(h);
  flash('Annulé');
}
export function redo() {
  const h = redoStack.pop();
  if (!h) { flash('Rien à rétablir'); return; }
  apply(h, false);
  history.push(h);
  flash('Rétabli');
}
export function clearAll() {
  if (!drawing.children.length) return;
  const objs = [...drawing.children];
  objs.forEach(o => drawing.remove(o));
  record({ type: 'remove', objs });
}

// ---------- outils ----------

export let action = null, actionT = 0, toolChangedAt = 0;

export function hitTest(pw, pl = toLocal(pw)) {
  const box = new THREE.Box3();
  for (let i = drawing.children.length - 1; i >= 0; i--) {
    const o = drawing.children[i];
    if (o.userData.kind === 'stroke') {
      const lim = o.userData.r + 0.015 / zs();
      const lp = pl.clone().sub(o.position);           // le trait a pu être déplacé
      if (o.userData.pts.some(q => q.distanceTo(lp) < lim)) return o;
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

// pick : objet déjà visé (rayon du doigt sur téléphone) ; sinon on prend ce qui est au point pw
export function begin(pw, pick = null) {
  const tool = state.tool, p = toLocal(pw), k = zs();
  actionT = performance.now();
  if (tool === 'grab') {
    const obj = pick || hitTest(pw, p);
    if (obj) action = { tool, grab: obj, last: p.clone(), from: obj.position.clone() };
    else { action = { tool }; flash('Rien à attraper ici'); }
  } else if (tool === 'duplicate') {
    // la copie part du même endroit et suit la main ; on la pose en relâchant
    const obj = pick || hitTest(pw, p);
    if (obj) {
      const c = obj.userData.kind === 'model' ? cloneSkinned(obj) : obj.clone();
      c.userData = { ...obj.userData };
      drawing.add(c);
      action = { tool, grab: c, last: p.clone(), from: c.position.clone() };
    } else { action = { tool }; flash('Rien à dupliquer ici'); }
  } else if (tool === 'picker') {
    action = { tool };
    const obj = pick || hitTest(pw, p);
    let m = null;
    if (obj) obj.traverse(n => { if (!m && n.material && n.material.color) m = n.material; });
    if (m) { state.color = '#' + m.color.getHexString(); flash('Couleur prise'); }
    else flash('Vise un dessin pour prendre sa couleur');
  } else if (BRUSH_STYLES[tool] || tool === 'fill') {
    const r = tool === 'fill' ? 0.0015 : Math.max(0.0012, radius() * BRUSH_STYLES[tool].k);
    const s = new Stroke(state.color, r / k, tool === 'fill' ? 'pencil' : tool);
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
    const r = radius() * 0.6 / k;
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

export function move(pw) {
  if (!action) return;
  const t = action.tool, p = toLocal(pw);
  if (t === 'grab' || t === 'duplicate') {
    if (action.grab) { action.grab.position.add(p.clone().sub(action.last)); action.last.copy(p); }
  } else if (action.stroke) action.stroke.add(p);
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

export function end() {
  if (!action) return;
  const t = action.tool;
  if (t === 'grab') {
    const o = action.grab;
    if (o && o.position.distanceTo(action.from) > 0.002) record({ type: 'move', objs: [o], from: action.from, to: o.position.clone() });
  } else if (t === 'duplicate') {
    if (action.grab) record({ type: 'add', objs: [action.grab] });
  } else if (t === 'picker') {
    // rien à garder
  } else if (t === 'fill') {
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
export function cancel() {
  if (!action) return;
  if (action.tool === 'grab') { if (action.grab) action.grab.position.copy(action.from); action = null; return; }
  if (action.tool === 'duplicate' && action.grab) drawing.remove(action.grab);
  if (action.stroke) drawing.remove(action.stroke.mesh);
  if (action.g) drawing.remove(action.g);
  if (action.obj) drawing.remove(action.obj);
  measure.visible = false;
  action = null;
}

export function setTool(t) { state.tool = t; toolChangedAt = performance.now(); }
export function flashMsg() { return performance.now() - flashT < 900 ? flashText : ''; }

export const HINTS = {
  pencil: 'Pince pour dessiner',
  brush: 'Pince pour peindre',
  fill: 'Pince et fais le tour de la zone',
  eraser: 'Pince sur un trait pour l\'effacer',
  ruler: 'Pince au point de départ',
  cube: 'Pince à un coin du cube',
  sphere: 'Pince au centre de la sphère',
  cylinder: 'Pince au centre de la base',
  grab: 'Pince un dessin pour l\'attraper',
  marker: 'Pince pour dessiner',
  highlighter: 'Pince pour surligner',
  ink: 'Pince pour dessiner',
  charcoal: 'Pince pour dessiner',
  watercolor: 'Pince pour peindre',
  neon: 'Pince pour dessiner en lumière',
  chalk: 'Pince pour dessiner',
  picker: 'Pince un dessin pour prendre sa couleur',
  duplicate: 'Pince un dessin, tire la copie où tu veux',
  cone: 'Pince au centre de la base',
  plane: 'Pince à un coin du plan',
};

// consigne liée à l'outil : quoi faire maintenant (vide si rien à dire)
export function toolHint() {
  const t = state.tool;
  if (action) {
    if (t === 'fill') return 'Fais le tour, relâche pour remplir';
    if (t === 'ruler') return 'Tire, relâche pour poser';
    if (SHAPES.includes(t)) return 'Garde pincé, écarte, relâche pour poser';
    if (t === 'grab' || t === 'duplicate') return action.grab ? 'Emmène-le où tu veux, relâche pour le poser' : '';
    return '';
  }
  if (performance.now() - toolChangedAt < 4000 || t === 'fill' || PICK_TOOLS.includes(t) || SHAPES.includes(t)) return HINTS[t];
  return '';
}
