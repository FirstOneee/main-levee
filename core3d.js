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
  focus: ['M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6'],
  tree: ['M12 3 6 11h3l-4 6h14l-4-6h3z', 'M12 17v4'],
  rotate: ['M20 12a8 8 0 1 1-2.3-5.6', 'M20 4v5h-5'],
  down: ['M12 4v14', 'M6 12l6 6 6-6', 'M4 21h16'],
  plus: ['M12 5v14M5 12h14'],
  minus: ['M5 12h14'],
  export: ['M12 3v12', 'M7 8l5-5 5 5', 'M5 21h14'],
  figure: ['M12 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4', 'M12 8v7M7 10.5h10M12 15l-3 6M12 15l3 6'],
  chair: ['M7 3h10v8H7z', 'M5 11h14v3H5z', 'M6 14v7M18 14v7'],
  sofa: ['M5 10V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3', 'M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3z', 'M5 17v2M19 17v2'],
  fox: ['M4 4l4 5h8l4-5-1 8-7 8-7-8z', 'M9.5 12h.01M14.5 12h.01'],
  recolor: ['M12 21a9 9 0 1 1 9-9c0 2-1.5 3-3 3h-2a2 2 0 0 0-1.5 3.3A1.6 1.6 0 0 1 12 21z', 'M7.5 11h.01M10 7.5h.01M14.5 7.5h.01'],
  mirror: ['M12 3v18', 'M9 7 4 17h5z', 'M15 7l5 10h-5z'],
  scale1: ['M4 9V4h5M20 15v5h-5', 'M4 4l6 6M20 20l-6-6', 'M15 4h5v5M9 20H4v-5'],
  gear: ['M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6', 'M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1'],
  save: ['M5 3h11l3 3v15H5z', 'M8 3v5h7V3', 'M8 21v-7h8v7'],
  load: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M12 10v6M9 13l3 3 3-3'],
  sound: ['M4 9h4l5-4v14l-5-4H4z', 'M16 9a4 4 0 0 1 0 6', 'M18.5 6.5a8 8 0 0 1 0 11'],
  sun: ['M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8', 'M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5'],
};
// pinceaux : k = épaisseur relative, seg = côtés du tube, alpha = transparence, glow = lumineux
//   stab = stabilisateur (0 = colle à la main, 0,6 = très lissé), taper = bouts effilés,
//   speed = plus fin quand on va vite (comme une vraie plume)
export const BRUSH_STYLES = {
  pencil: { k: 0.35, seg: 5, rough: 1, stab: 0.25 },
  brush: { k: 1, seg: 8, rough: 0.45, stab: 0.5, taper: true, speed: true },
  marker: { k: 1, seg: 4, rough: 0.8, flat: true, stab: 0.35 },
  highlighter: { k: 1.8, seg: 6, rough: 0.9, alpha: 0.45, stab: 0.4 },
  ink: { k: 0.55, seg: 8, rough: 0.25, metal: 0.2, stab: 0.55, taper: true, speed: true },
  charcoal: { k: 0.8, seg: 4, rough: 1, flat: true, dark: 0.55, stab: 0.3 },
  watercolor: { k: 1.5, seg: 10, rough: 0.9, alpha: 0.35, stab: 0.5, taper: true },
  neon: { k: 0.8, seg: 8, glow: true, stab: 0.5 },
  chalk: { k: 0.9, seg: 5, rough: 1, flat: true, alpha: 0.85, stab: 0.3 },
};
export const BRUSH_TOOLS = [['pencil', 'Crayon'], ['brush', 'Pinceau'], ['marker', 'Feutre'], ['highlighter', 'Surligneur'],
  ['ink', 'Plume'], ['charcoal', 'Fusain'], ['watercolor', 'Aquarelle'], ['neon', 'Néon'], ['chalk', 'Craie']];
export const EDIT_TOOLS = [['fill', 'Peindre'], ['eraser', 'Gomme'], ['grab', 'Déplacer'], ['picker', 'Pipette'],
  ['duplicate', 'Dupliquer'], ['recolor', 'Recolorer'], ['focus', 'Focus']];
export const DRAW_TOOLS = [...BRUSH_TOOLS, ...EDIT_TOOLS];
export const SHAPE_TOOLS = [['ruler', 'Règle'], ['cube', 'Cube'], ['sphere', 'Sphère'], ['cylinder', 'Cylindre'], ['cone', 'Cône'], ['plane', 'Plan']];
export const TOOL_LIST = [...DRAW_TOOLS, ...SHAPE_TOOLS];
export const SHAPES = SHAPE_TOOLS.map(t => t[0]);
// modèles de référence, posés en transparence pour dessiner par-dessus (fichiers dans modeles/, crédits dans modeles/CREDITS.md)
// [clé, nom, fichier, hauteur en mètres]
export const MODELS = [['figure', 'Mannequin', 'RiggedFigure.glb', 1.75], ['chair', 'Chaise', 'ChairDamaskPurplegold.glb', 0.95],
  ['sofa', 'Canapé', 'GlamVelvetSofa.glb', 0.85], ['fox', 'Renard', 'Fox.glb', 0.6]];
export const MODEL_ALPHA = 1;                   // modèles opaques : ils gardent leurs vraies couleurs
// outils qui visent un dessin existant (le téléphone le choisit au rayon du doigt)
export const PICK_TOOLS = ['grab', 'picker', 'duplicate', 'recolor'];
// outils qu'on peut tracer en symétrie
export const MIRROR_TOOLS = t => !!BRUSH_STYLES[t] || t === 'fill' || SHAPES.includes(t);

// ---------- trait : tube construit au fil des points ----------

const TAPER = 5;                                  // nombre d'anneaux effilés à chaque bout
const taperK = i => 0.2 + 0.8 * Math.min(1, i / TAPER);

class Stroke {
  constructor(color, radius, style = 'brush') {
    const S = BRUSH_STYLES[style] || BRUSH_STYLES.brush;
    this.S = S;
    this.r = radius; this.seg = S.seg; this.max = 3000; this.rings = 0;
    this.pts = [];
    this.frames = [];                              // par anneau : centre, repère (n, b), rayon (pour effiler la fin)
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
    g.boundingBox = new THREE.Box3();               // cadre exact, tenu à jour anneau par anneau (le tampon est plein de zéros)
    const alpha = (S.alpha ?? 1) * state.opacity;
    const c = new THREE.Color(color);
    if (S.dark) c.multiplyScalar(S.dark);
    const see = { transparent: alpha < 1, opacity: alpha, depthWrite: alpha >= 1, side: THREE.DoubleSide };
    const m = S.glow ? new THREE.MeshBasicMaterial({ color: c, ...see })
      : new THREE.MeshStandardMaterial({ color: c, roughness: S.rough, metalness: S.metal || 0, flatShading: !!S.flat, ...see });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.rs = [];                                   // rayon de chaque anneau (sauvegarde)
    this.mesh.userData = { kind: 'stroke', pts: this.pts, r: radius, style, rs: this.rs };
  }

  // w : facteur d'épaisseur (pression, vitesse), 1 = normal
  add(p, w = 1) {
    const last = this.pts[this.pts.length - 1];
    if (last && last.distanceTo(p) < Math.max(0.003 / zs(), this.r * 0.6)) return;
    if (this.rings >= this.max) return;
    this.pts.push(p.clone());
    if (!last) { this.w0 = w; return; }
    const t = p.clone().sub(last).normalize();
    if (this.rings === 0) {
      this.n.set(0, 1, 0);
      if (Math.abs(t.y) > 0.9) this.n.set(1, 0, 0);
      this.ring(last, t, this.w0);
    }
    this.ring(p, t, w);
    this.upload();
  }

  upload() {
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.setDrawRange(0, (this.rings - 1) * this.seg * 6);
  }

  // anneau de sommets autour de p, repère transporté pour éviter les torsions
  ring(p, t, w) {
    this.n.addScaledVector(t, -this.n.dot(t));
    if (this.n.lengthSq() < 1e-8) this.n.set(t.y, -t.x, 0);
    this.n.normalize();
    const b = new THREE.Vector3().crossVectors(t, this.n);
    const r = this.r * w * (this.S.taper ? taperK(this.rings) : 1);     // début effilé
    this.frames.push({ p: p.clone(), n: this.n.clone(), b, r });
    this.write(this.rings, r);
    this.rings++;
  }

  write(i, r) {
    const { p, n, b } = this.frames[i];
    for (let s = 0; s < this.seg; s++) {
      const ang = s / this.seg * Math.PI * 2, c = Math.cos(ang), sn = Math.sin(ang);
      const nx = n.x * c + b.x * sn, ny = n.y * c + b.y * sn, nz = n.z * c + b.z * sn;
      const k = (i * this.seg + s) * 3;
      this.nor.set([nx, ny, nz], k);
      this.pos.set([p.x + nx * r, p.y + ny * r, p.z + nz * r], k);
    }
    this.frames[i].r = r;
    this.rs[i] = r;
    const bb = this.mesh.geometry.boundingBox;
    bb.expandByPoint(_a.copy(p).addScalar(r)).expandByPoint(_a.copy(p).addScalar(-r));
  }

  // reconstruit un trait sauvegardé : mêmes points, mêmes rayons (effilés compris)
  static build(color, radius, style, pts, rs) {
    const s = new Stroke(color, radius, style);
    s.S = { ...s.S, taper: false };
    for (let i = 0; i < pts.length && i < s.max; i++) {
      const p = pts[i];
      s.pts.push(p);
      if (i === 0) continue;
      const t = p.clone().sub(pts[i - 1]).normalize();
      if (s.rings === 0) {
        s.n.set(0, 1, 0);
        if (Math.abs(t.y) > 0.9) s.n.set(1, 0, 0);
        s.ring(pts[0], t, (rs[0] ?? radius) / radius);
      }
      s.ring(p, t, (rs[i] ?? radius) / radius);
    }
    s.upload();                                     // déjà effilé : finish() ne refait pas la fin (taper coupé)
    return s.finish() ? s.mesh : null;
  }

  finish() {
    if (this.pts.length < 2 || !this.rings) return false;
    if (this.S.taper) {                                    // fin effilée, comme le début
      const n = this.rings;
      for (let j = 0; j < Math.min(TAPER, n - 1); j++) this.write(n - 1 - j, this.frames[n - 1 - j].r * taperK(j));
      this.upload();
    }
    const bb = this.mesh.geometry.boundingBox.makeEmpty();     // cadre exact, bouts effilés compris
    for (const f of this.frames) bb.expandByPoint(_a.copy(f.p).addScalar(f.r)).expandByPoint(_a.copy(f.p).addScalar(-f.r));
    const ends = [this.frames[0], this.frames[this.rings - 1]];
    for (const f of ends) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(Math.max(f.r, 1e-5), 12, 8), this.mesh.material);
      cap.position.copy(f.p);
      this.mesh.add(cap);
    }
    return true;
  }
}

// remplissage : surface plane qui passe au mieux par le contour tracé
function makeFill(pts, color, opacity = state.opacity) {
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
    new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide, transparent: opacity < 1, opacity }));
  mesh.position.copy(c);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
  mesh.userData = { kind: 'fill', pts: pts.map(p => p.clone()) };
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
        if (MODEL_ALPHA >= 1) return;                                  // opaque : matériaux d'origine, couleurs intactes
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

// ---------- objets tout faits (arbre, chaise, maison…) : la même bibliothèque que l'ordinateur (objets.js) ----------
// objets.js est chargé avant (script classique) : OBJETS / OBJ_CATS y sont des globales. Chaque pièce garde sa couleur.
// Repère des objets : centimètres, y vers le haut, 0 = la base au sol.

export const objLib = () => (typeof OBJETS !== 'undefined' ? OBJETS : []);
export const objCats = () => (typeof OBJ_CATS !== 'undefined' ? OBJ_CATS : []);
const objDef = key => objLib().find(o => o.key === key);
export const objName = o => (o && o.userData.kind === 'object' && (objDef(o.userData.key) || {}).name)
  || (o && o.userData.kind === 'model' && (MODELS.find(m => m[0] === o.userData.model) || [])[1]) || '';

const objGeo = {};
function partGeo(pt) {
  const key = pt.k + ':' + [pt.r, pt.h, pt.t, pt.det, ...(pt.d || [])].join(',');
  if (!objGeo[key]) {
    objGeo[key] = pt.k === 'box' ? new THREE.BoxGeometry(...pt.d)
      : pt.k === 'sph' ? new THREE.SphereGeometry(pt.r, 24, 16)
      : pt.k === 'cyl' ? new THREE.CylinderGeometry(pt.r, pt.r, pt.h, pt.det || 24)
      : pt.k === 'cone' ? new THREE.ConeGeometry(pt.r, pt.h, pt.det || 24)
      : new THREE.TorusGeometry(pt.r, pt.t, 12, 32);
  }
  return objGeo[key];
}
const objMat = {};
function partMat(color, shine = 0) {
  const key = color + ':' + shine;
  if (!objMat[key]) objMat[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.9 - 0.7 * shine, metalness: 0.05 });
  return objMat[key];
}

// l'objet `key` (groupe three.js, en mètres), ou null si inconnu
export function buildObject(key) {
  const def = objDef(key);
  if (!def) return null;
  const g = new THREE.Group();
  for (const pt of def.parts) {
    const m = new THREE.Mesh(partGeo(pt), partMat(pt.color, pt.shine || 0));
    m.position.set(...pt.p);
    if (pt.rot) m.rotation.set(...pt.rot.map(THREE.MathUtils.degToRad), 'YXZ');
    if (pt.k === 'torus') m.rotateX(Math.PI / 2);                 // à plat
    if (pt.s) m.scale.set(...pt.s);
    m.castShadow = true;
    g.add(m);
  }
  g.scale.setScalar(0.01);                                         // cm -> m
  const wrap = new THREE.Group();
  wrap.add(g);
  wrap.userData = { kind: 'object', key };
  return wrap;
}

// hauteur de la surface sous le point (monde) : le dessus d'un dessin (table, lit…) s'il y en a un sous la main, sinon le sol
const _sb = new THREE.Box3();
let roomSurfaceFn = null;                            // casque : vraies surfaces de la pièce (tables, lit…), branchées par vr.js
export const setRoomSurface = fn => { roomSurfaceFn = fn; };
export function surfaceY(pw, exclude = null, below = pw.y + 0.05) {
  let y = physics.floorY;
  const r = roomSurfaceFn && roomSurfaceFn(pw, below);
  if (r !== null && r !== undefined && r > y) y = r;
  for (const o of drawing.children) {
    if (o === exclude || o.userData.kind === 'stroke') continue;
    _sb.setFromObject(o);
    if (pw.x < _sb.min.x || pw.x > _sb.max.x || pw.z < _sb.min.z || pw.z > _sb.max.z) continue;
    if (_sb.max.y <= below && _sb.max.y > y) y = _sb.max.y;
  }
  return y;
}

// pose l'objet `key` : base au point `at` (monde), tourné vers yaw, taille × k ; s'annule comme le reste
export function placeObject(key, at, yaw = 0, k = 1) {
  const obj = buildObject(key);
  if (!obj) return null;
  obj.position.copy(toLocal(at));
  obj.scale.setScalar(k / zs());
  const inv = drawing.getWorldQuaternion(new THREE.Quaternion()).invert();
  obj.quaternion.copy(inv).multiply(new THREE.Quaternion().setFromAxisAngle(Y, yaw));
  addObj(obj);
  sfx('pop');
  return obj;
}

// ---------- retouches d'un élément (mode Focus), toutes annulables ----------

// change la pose de o avec fn(o) ; garde une trace pour Annuler
export function editPose(o, fn) {
  const from = pose(o);
  fn(o);
  const to = pose(o);
  if (!samePose(from, to)) record({ type: 'xform', objs: [o], from, to });
}
// pivot d'un élément dans le repère du dessin : centre de sa boîte, à sa base (il reste posé)
function pivotOf(o) {
  const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3());
  c.y = b.min.y;
  return toLocal(c);
}
export function scaleObj(o, k) {
  editPose(o, x => {
    const p = pivotOf(x);
    x.scale.multiplyScalar(k);
    x.position.sub(p).multiplyScalar(k).add(p);
  });
}
export function turnObj(o, a) {
  editPose(o, x => {
    const p = pivotOf(x), q = new THREE.Quaternion().setFromAxisAngle(Y, a);
    x.quaternion.premultiply(q);
    x.position.sub(p).applyQuaternion(q).add(p);
  });
}
// pose l'élément sur ce qu'il y a dessous (meuble ou sol)
export function dropObj(o) {
  editPose(o, x => {
    const b = new THREE.Box3().setFromObject(x), c = b.getCenter(new THREE.Vector3());
    const y = surfaceY(c, x, b.min.y + 0.01);
    x.position.y -= (b.min.y - y) / zs();
  });
}
export function removeObj(o) {
  if (o.parent !== drawing) return;
  drawing.remove(o);
  record({ type: 'remove', objs: [o] });
  sfx('erase');
}
export function recolorObj(o, hex, part = null) { return recolor(part || o, hex, o); }
// copie posée à côté (dx mètres vers la droite de la tête)
export function duplicateObj(o, offset) {
  const c = o.userData.kind === 'model' ? cloneSkinned(o) : o.clone();
  c.userData = { ...o.userData };
  c.position.add(offset.clone().divideScalar(zs()));
  addObj(c);
  sfx('pop');
  return c;
}

// ---------- formes, règle, étiquettes ----------

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_EDGES = new THREE.EdgesGeometry(UNIT_BOX);
export const UNIT_SPHERE = new THREE.SphereGeometry(1, 32, 16);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 32);
const UNIT_CONE = new THREE.ConeGeometry(1, 1, 32);
const UNIT_ROD = new THREE.CylinderGeometry(1, 1, 1, 12);
export const Y = new THREE.Vector3(0, 1, 0);

const mat = (color, wire = false, opacity = state.opacity) => new THREE.MeshStandardMaterial({
  color, roughness: 0.5, wireframe: wire, transparent: opacity < 1, opacity,
});

function createShape(type, color = state.color, wire = state.wire, opacity = state.opacity) {
  let obj;
  const box = type === 'cube' || type === 'plane';
  if (box && wire) obj = new THREE.LineSegments(UNIT_EDGES, new THREE.LineBasicMaterial({ color }));
  else if (box) obj = new THREE.Mesh(UNIT_BOX, mat(color, false, opacity));
  else if (type === 'sphere') obj = new THREE.Mesh(UNIT_SPHERE, mat(color, wire, opacity));
  else if (type === 'cone') obj = new THREE.Mesh(UNIT_CONE, mat(color, wire, opacity));
  else obj = new THREE.Mesh(UNIT_CYL, mat(color, wire, opacity));
  obj.userData = { kind: type, wire };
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

// règle : tige + deux bouts + étiquette de longueur, du point a (repère du dessin)
function makeRuler(a, r, color, opacity = state.opacity) {
  const g = new THREE.Group();
  g.userData.kind = 'ruler';
  const m = mat(color, false, opacity);
  const rod = new THREE.Mesh(UNIT_ROD, m);
  const capA = new THREE.Mesh(UNIT_SPHERE, m), capB = new THREE.Mesh(UNIT_SPHERE, m);
  capA.scale.setScalar(r * 2.2); capB.scale.setScalar(r * 2.2);
  capA.position.copy(a);
  const label = makeLabel();
  g.add(rod, capA, capB, label);
  return { g, rod, capB, label, r };
}
function setRuler(rl, a, b) {
  setRod(rl.rod, a, b, rl.r);
  rl.capB.position.copy(b);
  rl.label.position.addVectors(a, b).multiplyScalar(0.5).y += 0.03 / zs();
  setLabel(rl.label, `${cm(a.distanceTo(b))} cm`);
  rl.g.userData = { kind: 'ruler', a: a.clone(), b: b.clone(), r: rl.r };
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

// ---------- symétrie miroir ----------
// Plan vertical, rangé dans le repère du dessin (il suit le dessin quand on le déplace).
// La copie miroir est un groupe { kind: 'mirror' } dont la transformation est le reflet : position, rotation et
// échelle (-1, 1, 1). Elle s'attrape, se gomme, s'annule et s'exporte comme n'importe quel dessin.

export const mirror = { on: false, c: new THREE.Vector3(), phi: 0 };
export const guides = new THREE.Group();          // repères visuels (à ajouter à la scène, hors du dessin)
const mirrorGuide = new THREE.Group();
{
  const plane = new THREE.PlaneGeometry(1.4, 1.4);
  mirrorGuide.add(
    new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: 0x8fb4ff, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })),
    new THREE.LineSegments(new THREE.EdgesGeometry(plane), new THREE.LineBasicMaterial({ color: 0x8fb4ff, transparent: true, opacity: 0.5 })),
    new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -0.7, 0), new THREE.Vector3(0, 0.7, 0)]),
      new THREE.LineBasicMaterial({ color: 0x8fb4ff, transparent: true, opacity: 0.8 })),
  );
  mirrorGuide.traverse(o => { o.renderOrder = 5; o.frustumCulled = false; });
  guides.add(mirrorGuide);
  mirrorGuide.visible = false;
}

// at : point du plan (monde), normal : direction perpendiculaire au plan (monde, horizontale de préférence)
export function setMirror(on, at, normal) {
  mirror.on = on;
  if (on && at && normal) {
    mirror.c.copy(toLocal(at));
    const n = normal.clone().applyQuaternion(drawing.getWorldQuaternion(new THREE.Quaternion()).invert());
    mirror.phi = Math.atan2(-n.z, n.x);
  }
  flash(on ? 'Symétrie : ce que tu dessines est reflété' : 'Symétrie coupée');
}

// à appeler à chaque image : place le plan visible là où est le plan de symétrie
const _gq = new THREE.Quaternion();
export function updateGuides() {
  mirrorGuide.visible = mirror.on;
  if (!mirror.on) return;
  drawing.updateMatrixWorld();
  mirrorGuide.position.copy(mirror.c).applyMatrix4(drawing.matrixWorld);
  drawing.getWorldQuaternion(mirrorGuide.quaternion);
  mirrorGuide.quaternion.multiply(_gq.setFromAxisAngle(Y, mirror.phi + Math.PI / 2));   // normale du plan = n
}

// reflet d'un point du monde (pour montrer un second curseur)
export function mirrorPoint(pw) {
  const p = toLocal(pw), n = new THREE.Vector3(Math.cos(mirror.phi), 0, -Math.sin(mirror.phi));
  p.addScaledVector(n, -2 * p.clone().sub(mirror.c).dot(n));
  drawing.updateMatrixWorld();
  return p.applyMatrix4(drawing.matrixWorld);
}

// groupe miroir autour d'une copie de obj (même géométrie : un trait en cours se reflète en direct)
function makeTwin(obj) {
  const g = new THREE.Group();
  g.userData = { kind: 'mirror' };
  const q = new THREE.Quaternion().setFromAxisAngle(Y, 2 * mirror.phi);
  g.quaternion.copy(q);
  g.scale.set(-1, 1, 1);
  const mc = mirror.c.clone();                     // position = c - M c, M = R(2φ) · S
  mc.x = -mc.x;
  g.position.copy(mirror.c).sub(mc.applyQuaternion(q));
  g.add(twinChild(obj));
  return g;
}
function twinChild(obj) {
  const c = obj.clone();
  c.traverse(n => { if (n.isSprite) n.visible = false; });   // pas d'étiquette à l'envers
  return c;
}
function syncTwin(twin, obj) {
  const c = twin.children[0];
  c.position.copy(obj.position); c.quaternion.copy(obj.quaternion); c.scale.copy(obj.scale);
}
function refreshTwin(twin, obj) {                 // l'original a changé (caps du trait, règle finie) : on recopie
  twin.remove(twin.children[0]);
  twin.add(twinChild(obj));
}

// ---------- historique ----------

// sons et sauvegarde auto : branchés de l'extérieur (reglages.js), rien par défaut
export const hooks = { sfx: () => {} };
const sfx = n => hooks.sfx(n);

const history = [];
let redoStack = [], flashText = '', flashT = -1e9;
export let changes = 0;                              // augmente à chaque modification (sauvegarde auto)
function record(h) { history.push(h); redoStack = []; changes++; }
function addObj(obj) { drawing.add(obj); record({ type: 'add', objs: [obj] }); }
// transformation d'un objet (position, rotation, taille), pour l'annuler
export const pose = o => ({ p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
const setPose = (o, t) => { o.position.copy(t.p); o.quaternion.copy(t.q); o.scale.copy(t.s); };
const samePose = (a, b) => a.p.distanceTo(b.p) < 0.002 && a.s.distanceTo(b.s) < 0.002 && a.q.angleTo(b.q) < 0.01;

function apply(h, reverse) {
  if (h.type === 'xform') { setPose(h.objs[0], reverse ? h.from : h.to); return; }
  if (h.type === 'mat') { h.list.forEach(([n, a, b]) => { n.material = reverse ? a : b; }); return; }
  const add = (h.type === 'add') !== reverse;
  h.objs.forEach(o => add ? drawing.add(o) : drawing.remove(o));
}
export function flash(t) { flashText = t; flashT = performance.now(); }
export function undo() {
  const h = history.pop();
  if (!h) { flash('Rien à annuler'); return; }
  apply(h, true);
  redoStack.push(h);
  changes++;
  sfx('undo');
  flash('Annulé');
}
export function redo() {
  const h = redoStack.pop();
  if (!h) { flash('Rien à rétablir'); return; }
  apply(h, false);
  history.push(h);
  changes++;
  sfx('redo');
  flash('Rétabli');
}
export function clearAll() {
  if (!drawing.children.length) return;
  const objs = [...drawing.children];
  objs.forEach(o => drawing.remove(o));
  record({ type: 'remove', objs });
  sfx('clear');
}

// ---------- outils ----------

export let action = null, actionT = 0, toolChangedAt = 0;

const _box = new THREE.Box3(), _m4 = new THREE.Matrix4();
// pl : le point dans le repère du parent de o
function hits(o, pw, pl) {
  const kind = o.userData.kind;
  if (kind === 'mirror') {                          // copie miroir : on teste l'original dans le repère du reflet
    const c = o.children[0];
    return !!c && hits(c, pw, pl.clone().applyMatrix4(_m4.compose(o.position, o.quaternion, o.scale).invert()));
  }
  if (kind === 'stroke') {
    // le trait a pu être déplacé, tourné ou agrandi : on ramène le point dans son repère
    const lp = pl.clone().applyMatrix4(_m4.compose(o.position, o.quaternion, o.scale).invert());
    const lim = o.userData.r + 0.015 / (zs() * Math.abs(o.scale.x));
    return o.userData.pts.some(q => lp.distanceToSquared(q) < lim * lim);
  }
  return _box.setFromObject(o).expandByScalar(0.015).containsPoint(pw);
}

export function hitTest(pw, pl = toLocal(pw)) {
  for (let i = drawing.children.length - 1; i >= 0; i--) {
    const o = drawing.children[i];
    if (hits(o, pw, pl)) return o;
  }
  return null;
}

// ---------- survol : le dessin visé s'entoure d'un cadre, avant même de pincer ----------
// Outils qui visent un dessin existant : Déplacer, Dupliquer, Gomme, Pipette, Recolorer. Chacun a sa couleur.

export const HOVER_TOOLS = ['grab', 'duplicate', 'eraser', 'picker', 'recolor'];
const HOVER_COLOR = { grab: 0x5b8cff, duplicate: 0x4ade80, eraser: 0xff4d4f, picker: 0xffffff };
const HOVER_HINT = {
  grab: 'Pince pour l\'attraper', duplicate: 'Pince pour le dupliquer', eraser: 'Pince pour l\'effacer',
  picker: 'Pince pour prendre sa couleur', recolor: 'Pince pour lui donner ta couleur',
};
export let hovered = null;
const hoverBox = new THREE.Box3Helper(new THREE.Box3(), 0xffffff);
hoverBox.material.transparent = true;
hoverBox.material.depthTest = false;                 // visible même à travers le dessin
hoverBox.renderOrder = 6;
hoverBox.visible = false;
guides.add(hoverBox);

// pw : point visé (monde), ou null ; pick : objet déjà trouvé par un rayon (téléphone), sinon on teste au point pw
export function updateHover(pw, pick = null) {
  const t = state.tool;
  let o = null, holding = false;
  if (action && action.grab) { o = action.grab; holding = true; }                 // objet tenu : il reste encadré
  else if (HOVER_TOOLS.includes(t) && (!action || t === 'eraser') && (pick || pw)) o = pick || hitTest(pw);
  hovered = holding ? null : o;
  hoverBox.visible = !!o;
  if (!o) return;
  hoverBox.box.setFromObject(o).expandByScalar(0.012);
  hoverBox.material.color.set(t === 'recolor' ? state.color : HOVER_COLOR[t] ?? 0xffffff);
  // tenu : trait plein ; survolé : léger battement pour attirer l'œil
  hoverBox.material.opacity = holding ? 1 : 0.55 + 0.35 * Math.sin(performance.now() / 160);
}

// objet attrapé en ce moment (outil Déplacer ou Dupliquer), pour le tourner / l'agrandir à deux mains
export const held = () => (action && action.grab) || null;
// reprendre l'objet tenu au point pw sans le faire sauter (après une retouche à deux mains)
export function regrab(pw) {
  if (!action || !action.grab) return;
  action.last = toLocal(pw);
  action.p0 = action.last.clone();
  action.base = action.grab.position.clone();
  action.obs = obstacles(action.grab);
}

// ---------- monde : collisions, gravité, aimant à la grille ----------
// Réglés de l'extérieur (reglages.js). Tout se calcule dans le repère du dessin, avec les boîtes englobantes.
//   collide : un dessin qu'on déplace bute contre les autres et contre le sol au lieu de les traverser ;
//   gravity : un dessin lâché (ou une forme posée) tombe et s'empile ;
//   snap    : formes, règle et déplacements s'aimantent sur une grille de 5 cm.
export const physics = { collide: false, gravity: false, snap: false, floorY: 0, step: 0.05 };
const _inv = new THREE.Matrix4(), _ob = new THREE.Box3();
const EPS = 0.002;

function localBox(o, out = new THREE.Box3()) {
  drawing.updateMatrixWorld(true);
  out.setFromObject(o);
  return out.applyMatrix4(_inv.copy(drawing.matrixWorld).invert());
}
// le sol, dans le repère du dessin (le dessin ne tourne qu'autour de la verticale)
const floorLocal = () => (physics.floorY - drawing.position.y) / zs();
// obstacles de o : les autres dessins, sauf ceux qu'il touche déjà (sinon il resterait coincé dedans)
function obstacles(o) {
  const mine = localBox(o), eps = EPS / zs();
  return drawing.children.filter(x => x !== o).map(x => localBox(x)).filter(b => !overlaps(mine, b, eps));
}
const overlaps = (a, b, e) => a.max.x > b.min.x + e && a.min.x < b.max.x - e && a.max.y > b.min.y + e && a.min.y < b.max.y - e
  && a.max.z > b.min.z + e && a.min.z < b.max.z - e;
function collides(o, obs, wasBelow) {
  const b = localBox(o, _ob), e = EPS / zs();
  if (!wasBelow && b.min.y < floorLocal() - e) return true;
  return obs.some(x => overlaps(b, x, e));
}
// déplace o de d (repère du dessin), axe par axe : il glisse le long de ce qui le bloque. Renvoie true s'il a buté.
function slide(o, d, obs) {
  let hit = false;
  const wasBelow = localBox(o, _ob).min.y < floorLocal() - EPS / zs();
  for (const ax of ['x', 'y', 'z']) {
    if (!d[ax]) continue;
    const before = o.position[ax];
    o.position[ax] = before + d[ax];
    if (!collides(o, obs, wasBelow)) continue;
    // bloqué : on avance quand même jusqu'au contact (dichotomie sur la fraction du pas)
    let lo = 0, hi = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      o.position[ax] = before + d[ax] * mid;
      if (collides(o, obs, wasBelow)) hi = mid; else lo = mid;
    }
    o.position[ax] = before + d[ax] * lo;
    hit = true;
  }
  return hit;
}
function snapLocal(p) {
  const st = physics.step / zs();
  return p.set(Math.round(p.x / st) * st, Math.round(p.y / st) * st, Math.round(p.z / st) * st);
}

// chute : vitesse, et l'enregistrement d'historique à corriger à l'atterrissage (pour qu'annuler revienne au bon endroit)
const falling = new Map();
function startFall(o, rec = null) {
  if (!physics.gravity || !o) return;
  falling.set(o, { v: 0, rec, obs: obstacles(o), t: 0 });
}
export const isFalling = o => falling.has(o);
// à appeler à chaque image (dt en secondes)
export function updatePhysics(dt) {
  if (!falling.size) return;
  dt = Math.min(dt, 0.05);
  for (const [o, f] of falling) {
    if (o.parent !== drawing || (action && action.grab === o)) { falling.delete(o); continue; }
    f.v = Math.min(f.v + 9.81 * dt, 8);
    f.t += dt;
    const dy = -f.v * dt / zs();
    if (slide(o, new THREE.Vector3(0, dy, 0), f.obs) || f.t > 6) {
      falling.delete(o);
      if (f.v > 1) sfx('pop');                          // il a vraiment chuté : petit « toc »
      if (f.rec) f.rec.to = pose(o);
      changes++;
    }
  }
}

// recolorer : chaque matériau est copié (une copie, un miroir ou un doublon partagent leurs matériaux)
function recolor(obj, hex, owner = obj) {
  const list = [];
  obj.traverse(n => {
    if (!n.material || Array.isArray(n.material) || !n.material.color) return;
    const m = n.material.clone();
    m.color.set(hex);
    list.push([n, n.material, m]);
    n.material = m;
  });
  if (list.length) record({ type: 'mat', objs: [owner], list });
  return list.length > 0;
}
// la pièce d'un objet tout fait sous le point pw (monde) : celle qui le contient (la plus petite), sinon la plus proche
const _pb = new THREE.Box3();
export function partUnder(obj, pw) {
  obj.updateWorldMatrix(true, true);                 // positions à jour (les pièces sont dans un groupe à l'échelle)
  let best = null, bd = Infinity, bv = Infinity;
  obj.traverse(n => {
    if (!n.isMesh) return;
    _pb.setFromObject(n);
    const d = _pb.distanceToPoint(pw), sz = _pb.getSize(_v3), v = sz.x * sz.y * sz.z;
    if (d < bd - 1e-4 || (Math.abs(d - bd) <= 1e-4 && v < bv)) { best = n; bd = d; bv = v; }
  });
  return bd < 0.05 ? best : null;
}
const _v3 = new THREE.Vector3();

function erase(pw, pick = null) {
  const o = pick || hitTest(pw, toLocal(pw));
  if (!o) return;
  drawing.remove(o);
  record({ type: 'remove', objs: [o] });
  sfx('erase');
}

// pick : objet déjà visé (rayon du doigt sur téléphone) ; sinon on prend ce qui est au point pw
export function begin(pw, pick = null) {
  const tool = state.tool, p = toLocal(pw), k = zs();
  if (physics.snap && (SHAPES.includes(tool))) snapLocal(p);
  actionT = performance.now();
  if (tool === 'grab') {
    const obj = pick || hitTest(pw, p);
    if (obj) { falling.delete(obj); action = { tool, grab: obj, last: p.clone(), from: pose(obj), p0: p.clone(), base: obj.position.clone(), obs: obstacles(obj) }; sfx('tick'); }
    else { action = { tool }; flash('Rien à attraper ici'); }
  } else if (tool === 'duplicate') {
    // la copie part du même endroit et suit la main ; on la pose en relâchant
    const obj = pick || hitTest(pw, p);
    if (obj) {
      const c = obj.userData.kind === 'model' ? cloneSkinned(obj) : obj.clone();
      c.userData = { ...obj.userData };
      drawing.add(c);
      action = { tool, grab: c, last: p.clone(), from: pose(c), p0: p.clone(), base: c.position.clone(), obs: obstacles(c) };
      sfx('tick');
    } else { action = { tool }; flash('Rien à dupliquer ici'); }
  } else if (tool === 'picker') {
    action = { tool };
    const obj = pick || hitTest(pw, p);
    let m = null;
    if (obj) obj.traverse(n => { if (!m && n.material && n.material.color) m = n.material; });
    if (m) { state.color = '#' + m.color.getHexString(); flash('Couleur prise'); sfx('click'); }
    else flash('Vise un dessin pour prendre sa couleur');
  } else if (tool === 'recolor') {
    action = { tool };
    const obj = pick || hitTest(pw, p);
    const part = obj && obj.userData.kind === 'object' ? partUnder(obj, pw) : null;   // objet tout fait : seulement la pièce visée
    if (obj && recolor(part || obj, state.color, obj)) { flash(part ? 'Pièce recolorée' : 'Recoloré'); sfx('pop'); }
    else flash('Vise un dessin pour lui donner la couleur');
  } else if (BRUSH_STYLES[tool] || tool === 'fill') {
    const r = tool === 'fill' ? 0.0015 : Math.max(0.0012, radius() * BRUSH_STYLES[tool].k);
    const s = new Stroke(state.color, r / k, tool === 'fill' ? 'pencil' : tool);
    drawing.add(s.mesh);
    s.add(p);
    sfx('tick');
    action = { tool, stroke: s, color: state.color, sp: p.clone(), raw: p.clone(), pw: pw.clone(), t: performance.now(), w: 1 };
  } else if (tool === 'eraser') {
    action = { tool };
    erase(pw, pick);                                  // pick : visé de loin au rayon
  } else if (tool === 'ruler') {
    const rl = makeRuler(p, radius() * 0.6 / k, state.color);
    rl.label.scale.multiplyScalar(1 / k);
    drawing.add(rl.g);
    action = { tool, a: p.clone(), ...rl };
    move(pw);
  } else {
    const obj = createShape(tool);
    drawing.add(obj);
    action = { tool, a: p.clone(), obj };
    measure.visible = true;
    move(pw);
  }
  // symétrie : la copie miroir se dessine en même temps (la règle est reflétée à la fin)
  if (mirror.on && MIRROR_TOOLS(tool) && action) {
    const src = action.stroke ? action.stroke.mesh : action.obj;
    if (src && tool !== 'fill') { action.twin = makeTwin(src); drawing.add(action.twin); }
  }
}

// pressure : 0..1 (gâchette analogique d'une manette), sinon l'épaisseur suit la vitesse pour certains pinceaux
export function move(pw, pressure = null) {
  if (!action) return;
  const t = action.tool, p = toLocal(pw);
  if (physics.snap && SHAPES.includes(t)) snapLocal(p);
  if (t === 'grab' || t === 'duplicate') {
    const o = action.grab;
    if (o) {
      const want = action.base.clone().add(p).sub(action.p0);
      if (physics.snap) snapLocal(want);
      if (physics.collide) {
        const hit = slide(o, want.sub(o.position), action.obs);
        if (hit && !action.hit) sfx('tick');            // au contact
        action.hit = hit;
      } else o.position.copy(want);
      action.last.copy(p);
    }
  } else if (action.stroke) {
    const S = action.stroke.S, now = performance.now();
    // épaisseur : pression, ou vitesse de la main (vite = fin, lent = épais)
    let target = 1;
    if (pressure !== null) target = 0.3 + pressure;
    else if (S.speed) {
      const dt = Math.max(1, now - action.t) / 1000;
      target = THREE.MathUtils.clamp(1.3 - (pw.distanceTo(action.pw) / dt) * 0.9, 0.45, 1.3);
    }
    action.w += (target - action.w) * 0.15;
    action.pw.copy(pw); action.t = now;
    // stabilisateur : le trait suit la main avec un léger retard qui gomme les tremblements
    action.raw.copy(p);
    action.sp.lerp(p, 1 - (S.stab ?? 0.4));
    action.stroke.add(action.sp, action.w);
  } else if (t === 'eraser') erase(pw);
  else if (t === 'ruler') {
    const b = snap(action.a, p);
    setRuler(action, action.a, b);
    action.b = b;
  } else if (action.obj) {
    setLabel(measure, updateShape(action.obj, t, action.a, p));
    measure.position.copy(pw).y += 0.05;
    if (action.twin) syncTwin(action.twin, action.obj);
  }
}

// garde obj (et sa copie miroir) dans le dessin, en un seul pas d'annulation
function keep(obj, twin) {
  sfx('pop');
  drawing.add(obj);
  if (twin) { refreshTwin(twin, obj); drawing.add(twin); }
  record({ type: 'add', objs: twin ? [obj, twin] : [obj] });
  if (SHAPES.includes(obj.userData.kind) && obj.userData.kind !== 'ruler') { startFall(obj); if (twin) startFall(twin); }   // les formes tombent ; les traits restent en l'air
}

export function end() {
  if (!action) return;
  const t = action.tool, twin = action.twin;
  if (twin) drawing.remove(twin);
  if (t === 'grab') {
    const o = action.grab;
    if (o) {
      const to = pose(o);
      const h = samePose(action.from, to) ? null : { type: 'xform', objs: [o], from: action.from, to };
      if (h) record(h);
      startFall(o, h);
    }
  } else if (t === 'duplicate') {
    if (action.grab) { record({ type: 'add', objs: [action.grab] }); startFall(action.grab); }
  } else if (t === 'picker' || t === 'recolor') {
    // déjà fait au début
  } else if (t === 'fill') {
    drawing.remove(action.stroke.mesh);
    const m = makeFill(action.stroke.pts, action.color);
    if (m) keep(m, mirror.on ? makeTwin(m) : null);
  } else if (action.stroke) {
    // le trait rattrape la main (le stabilisateur avait un peu de retard)
    for (let i = 0; i < 3; i++) action.stroke.add(action.sp.lerp(action.raw, 0.5), action.w);
    drawing.remove(action.stroke.mesh);
    if (action.stroke.finish()) keep(action.stroke.mesh, twin);
  } else if (t === 'ruler') {
    drawing.remove(action.g);
    if (action.b && action.a.distanceTo(action.b) > 0.01) keep(action.g, mirror.on ? makeTwin(action.g) : null);
  } else if (t !== 'eraser') {
    drawing.remove(action.obj);
    const s = action.obj.scale;
    if (Math.max(s.x, s.y, s.z) > 0.01) { if (twin) syncTwin(twin, action.obj); keep(action.obj, twin); }
    measure.visible = false;
  }
  action = null;
}

// abandonne le tracé en cours sans rien garder
export function cancel() {
  if (!action) return;
  if (action.twin) drawing.remove(action.twin);
  if (action.tool === 'grab') { if (action.grab) setPose(action.grab, action.from); action = null; return; }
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
  recolor: 'Pince un dessin pour lui donner la couleur',
  cone: 'Pince au centre de la base',
  plane: 'Pince à un coin du plan',
  focus: 'Vise un élément avec le rayon, pince pour le cibler',
  place: 'Pince pour poser l\'objet',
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
  if (hovered && HOVER_HINT[t]) return HOVER_HINT[t];
  if (performance.now() - toolChangedAt < 4000 || t === 'fill' || PICK_TOOLS.includes(t) || SHAPES.includes(t)) return HINTS[t];
  return '';
}

// ---------- sauvegarde : le dessin en JSON ----------
// Chaque dessin est décrit par ce qu'il faut pour le reconstruire (points, rayons, type, couleur, transformation),
// pas par sa géométrie : un fichier reste petit et lisible.

const SAVE_VERSION = 1;
const rnd = v => Math.round(v * 1e4) / 1e4;
const flat = pts => pts.flatMap(p => [rnd(p.x), rnd(p.y), rnd(p.z)]);
const unflat = a => { const out = []; for (let i = 0; i + 2 < a.length; i += 3) out.push(new THREE.Vector3(a[i], a[i + 1], a[i + 2])); return out; };
const poseOut = o => [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()].map(rnd);
function poseIn(o, a) {
  if (!a) return;
  o.position.fromArray(a, 0); o.quaternion.fromArray(a, 3).normalize(); o.scale.fromArray(a, 7);
}
function firstMat(o) { let m = null; o.traverse(n => { if (!m && n.material && n.material.color) m = n.material; }); return m; }

function serObj(o) {
  const u = o.userData, out = { k: u.kind, pose: poseOut(o) };
  if (u.kind === 'mirror') { const c = o.children[0] && serObj(o.children[0]); return c ? { ...out, child: c } : null; }
  if (u.kind === 'model') return { ...out, model: u.model };
  if (u.kind === 'object') {
    // couleurs pièce par pièce (une pièce a pu être recolorée)
    const cols = [];
    o.traverse(n => { if (n.isMesh && n.material && n.material.color) cols.push('#' + n.material.color.getHexString()); });
    return { ...out, key: u.key, cols };
  }
  const m = firstMat(o);
  if (m) { out.color = '#' + m.color.getHexString(); out.opacity = rnd(m.opacity); }
  if (u.kind === 'stroke') return { ...out, style: u.style || 'brush', r: rnd(u.r), pts: flat(u.pts), rs: (u.rs || []).map(rnd) };
  if (u.kind === 'fill') return u.pts ? { ...out, pts: flat(u.pts) } : null;
  if (u.kind === 'ruler') return u.a ? { ...out, a: flat([u.a]), b: flat([u.b]), r: rnd(u.r) } : null;
  if (SHAPES.includes(u.kind)) return { ...out, wire: !!u.wire };
  return null;
}

export function serialize() {
  return {
    app: 'main-levee', v: SAVE_VERSION, date: new Date().toISOString(),
    view: poseOut(drawing),
    objs: drawing.children.map(serObj).filter(Boolean),
  };
}

// couleur / opacité exactes (pinceaux assombris, recolorés…)
function paint(o, color, opacity) {
  if (!color) return;
  o.traverse(n => {
    if (!n.material || !n.material.color) return;
    n.material.color.set(color);
    if (opacity !== undefined) { n.material.opacity = opacity; n.material.transparent = opacity < 1; n.material.depthWrite = opacity >= 1; }
  });
}

let loadScale = 1;                                   // échelle du dessin sauvegardé (taille des étiquettes)
async function deserObj(d) {
  let o = null;
  if (d.k === 'mirror') {
    const c = await deserObj(d.child);
    if (!c) return null;
    o = new THREE.Group();
    o.userData = { kind: 'mirror' };
    o.add(c);
  } else if (d.k === 'model') {
    const def = MODELS.find(m => m[0] === d.model);
    if (!def) return null;
    try { o = cloneSkinned(await loadModel(def)); } catch { return null; }
    o.userData = { kind: 'model', model: d.model };
  } else if (d.k === 'object') {
    o = buildObject(d.key);
    if (!o) return null;
    if (Array.isArray(d.cols)) {
      let i = 0;
      o.traverse(n => {
        if (!n.isMesh) return;
        const c = d.cols[i++];
        if (c && '#' + n.material.color.getHexString() !== c) { n.material = n.material.clone(); n.material.color.set(c); }
      });
    }
  } else if (d.k === 'stroke') {
    o = Stroke.build(d.color, d.r, d.style, unflat(d.pts), d.rs || []);
  } else if (d.k === 'fill') {
    o = makeFill(unflat(d.pts), d.color, d.opacity ?? 1);
  } else if (d.k === 'ruler') {
    const [a] = unflat(d.a), [b] = unflat(d.b);
    const rl = makeRuler(a, d.r, d.color, d.opacity ?? 1);
    setRuler(rl, a, b);
    rl.label.scale.multiplyScalar(1 / loadScale);
    o = rl.g;
  } else if (SHAPES.includes(d.k)) {
    o = createShape(d.k, d.color, d.wire, d.opacity ?? 1);
  }
  if (!o) return null;
  if (d.k !== 'mirror' && d.k !== 'model' && d.k !== 'object') paint(o, d.color, d.opacity);
  poseIn(o, d.pose);
  return o;
}

// remplace le dessin par celui de data ; l'historique repart de zéro (on ne peut pas « annuler » un chargement)
export async function deserialize(data) {
  if (!data || data.app !== 'main-levee' || !Array.isArray(data.objs)) throw new Error('Fichier non reconnu');
  cancel();
  loadScale = (data.view && data.view[7]) || 1;
  const objs = [];
  for (const d of data.objs) { const o = await deserObj(d); if (o) objs.push(o); }
  [...drawing.children].forEach(o => drawing.remove(o));
  poseIn(drawing, data.view);
  objs.forEach(o => drawing.add(o));
  history.length = 0;
  redoStack = [];
  changes++;
  return objs.length;
}
