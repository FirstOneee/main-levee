// Main Levée • moteur de dessin 3D commun (ordinateur, téléphone, casque), écrit en p5.js
//
// Tout est en mètres, y vers le haut. Les dessins vivent dans un repère « scène » qu'on peut déplacer, agrandir
// et tourner (navigation), sans jamais modifier les traits eux-mêmes.
// Contenu : pinceaux, remplissage, formes, règle, modèles de référence, gomme, pipette, dupliquer, déplacer,
// annuler / rétablir, export .obj, étiquettes, curseur, et le pont WebXR (casque VR et mode pièce du téléphone).
// Chaque page (sketch.js, ar.js, vr.js) gère ses entrées et son interface, puis appelle ML.render().
/* global p5 */
(() => {
  'use strict';

  // ---------- maths : vecteurs [x, y, z], quaternions [x, y, z, w], matrices 4x4 en colonnes (comme WebGL) ----------

  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    addS: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    mid: (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
    // rotation autour de l'axe vertical (même sens que three.js : +x part vers -z)
    rotY: (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; },
  };

  const Q = {
    axis: (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; },
    mul: (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ],
    // angles d'Euler dans l'ordre 'YXZ' (celui des capteurs d'orientation)
    eulerYXZ: (x, y, z) => {
      const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
      return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
    },
    rot: (q, v) => {
      const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2];
      const iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
      return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
    },
  };

  const M4 = {
    // colonnes : axe x, axe y, axe z, position
    basis: (x, y, z, p) => [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1],
    fromQuat: (q, p) => M4.basis(Q.rot(q, [1, 0, 0]), Q.rot(q, [0, 1, 0]), Q.rot(q, [0, 0, 1]), p),
    // inverse d'une matrice rotation + translation (pose de caméra -> matrice de vue)
    invertRigid: m => {
      const t = [m[12], m[13], m[14]];
      const x = [m[0], m[1], m[2]], y = [m[4], m[5], m[6]], z = [m[8], m[9], m[10]];
      return [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, -V.dot(x, t), -V.dot(y, t), -V.dot(z, t), 1];
    },
    perspective: (fovy, aspect, near = 0.01, far = 50) => {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
    },
    apply: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
    applyDir: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]],
    // translation, rotation verticale, échelle (x, y, z)
    trs: (p, yaw, s) => {
      const c = Math.cos(yaw), n = Math.sin(yaw);
      return [c * s[0], 0, -n * s[0], 0, 0, s[1], 0, 0, n * s[2], 0, c * s[2], 0, p[0], p[1], p[2], 1];
    },
  };

  const now = () => performance.now();
  // points d'extension (vides par défaut) : studio.js et objets.js (ordinateur) y branchent matières, lumières et objets
  //   draw(it, U) -> true si l'élément a été dessiné ; hits(it, q, tol) -> touché ? ; lights() -> remplace setLights
  const ext = { draw: null, hits: null, lights: null };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- réglages et catalogues ----------

  const COLORS = ['#ffffff', '#38bdf8', '#f472b6', '#facc15', '#4ade80', '#fb923c', '#a78bfa', '#1f1f1f'];
  const SIZES = { S: 0.003, M: 0.007, L: 0.015 };        // rayon en mètres
  // r : rayon libre (curseurs de taille) ; sinon on prend la taille S / M / L
  const state = { tool: 'brush', color: COLORS[1], size: 'M', wire: false, r: null, opacity: 1 };
  const radius = () => state.r || SIZES[state.size];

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
  // icône en SVG (pages HTML)
  const iconSVG = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${(ICON_PATHS[n] || []).map(d => `<path d="${d}"/>`).join('')}</svg>`;
  // icône dessinée dans un canvas 2D (palette du casque, étiquettes)
  let ICON2D = null;
  function drawIcon(g, name, cx, cy, size, col) {
    if (!ICON2D) ICON2D = Object.fromEntries(Object.entries(ICON_PATHS).map(([k, ds]) => [k, ds.map(d => new Path2D(d))]));
    if (!ICON2D[name]) return;
    g.save();
    g.translate(cx - size / 2, cy - size / 2);
    g.scale(size / 24, size / 24);
    g.strokeStyle = col; g.lineWidth = 1.8; g.lineCap = 'round'; g.lineJoin = 'round';
    ICON2D[name].forEach(p => g.stroke(p));
    g.restore();
  }

  // pinceaux : k = épaisseur relative, seg = côtés du tube, alpha = transparence, glow = lumineux, flat = facettes
  const BRUSH_STYLES = {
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
  const BRUSH_TOOLS = [['pencil', 'Crayon'], ['brush', 'Pinceau'], ['marker', 'Feutre'], ['highlighter', 'Surligneur'],
    ['ink', 'Plume'], ['charcoal', 'Fusain'], ['watercolor', 'Aquarelle'], ['neon', 'Néon'], ['chalk', 'Craie']];
  const EDIT_TOOLS = [['fill', 'Peindre'], ['eraser', 'Gomme'], ['grab', 'Déplacer'], ['picker', 'Pipette'], ['duplicate', 'Dupliquer']];
  const DRAW_TOOLS = [...BRUSH_TOOLS, ...EDIT_TOOLS];
  const SHAPE_TOOLS = [['ruler', 'Règle'], ['cube', 'Cube'], ['sphere', 'Sphère'], ['cylinder', 'Cylindre'], ['cone', 'Cône'], ['plane', 'Plan']];
  const TOOL_LIST = [...DRAW_TOOLS, ...SHAPE_TOOLS];
  const SHAPES = SHAPE_TOOLS.map(t => t[0]);
  // modèles de référence en silhouette, posés en transparence pour dessiner par-dessus
  // [clé, nom, fichier .obj (déjà à la bonne hauteur, pieds à y = 0), hauteur en mètres] ; crédits dans modeles/CREDITS.md
  const MODELS = [['figure', 'Mannequin', 'figure.obj', 1.75], ['chair', 'Chaise', 'chair.obj', 0.95],
    ['sofa', 'Canapé', 'sofa.obj', 0.85], ['fox', 'Renard', 'fox.obj', 0.6]];
  const MODEL_ALPHA = 0.35, MODEL_COLOR = '#e4dfd5';
  // outils qui visent un dessin existant (au rayon du doigt ou de la caméra)
  const PICK_TOOLS = ['grab', 'picker', 'duplicate'];
  const toolLabel = t => (TOOL_LIST.find(x => x[0] === t) || ['', ''])[1];

  // ---------- couleurs ----------

  const rgbOf = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
  const toHex = rgb => '#' + rgb.map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
  // teinte h de 0 à 1
  function hexToHsv(hex) {
    const [r, g, b] = rgbOf(hex).map(x => x / 255);
    const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    let h = 0;
    if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; if (h < 0) h += 1; }
    return { h, s: mx ? d / mx : 0, v: mx };
  }
  function hsvToHex({ h, s, v }) {
    const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return toHex([f(5), f(3), f(1)].map(x => x * 255));
  }

  // ---------- la scène : repère des dessins (déplacé / agrandi / tourné par la navigation) ----------

  const scene = { pos: [0, 0, 0], yaw: 0, s: 1 };
  const zs = () => scene.s;
  const toLocal = p => V.mul(V.rotY(V.sub(p, scene.pos), -scene.yaw), 1 / scene.s);
  const toWorld = l => V.add(V.rotY(V.mul(l, scene.s), scene.yaw), scene.pos);
  const sceneMatrix = () => M4.trs(scene.pos, scene.yaw, [scene.s, scene.s, scene.s]);

  // ---------- géométries p5 ----------

  let gidN = 0;
  const vec = a => new p5.Vector(a[0], a[1], a[2]);
  function makeGeom(verts, norms, faces) {
    const g = new p5.Geometry(1, 1);
    g.gid = 'ml-' + (++gidN);
    g.vertices = verts.map(vec);
    g.vertexNormals = norms.map(vec);
    g.faces = faces;
    return g;
  }
  // facettes : un sommet par coin de triangle, normale du triangle
  function flatten(verts, faces) {
    const v = [], n = [], f = [];
    for (const [a, b, c] of faces) {
      const nn = V.norm(V.cross(V.sub(verts[b], verts[a]), V.sub(verts[c], verts[a])));
      const i = v.length;
      v.push(verts[a], verts[b], verts[c]); n.push(nn, nn, nn); f.push([i, i + 1, i + 2]);
    }
    return { v, n, f };
  }
  const freeGeom = g => { if (g) try { freeGeometry(g); } catch { /* déjà libérée */ } };

  // formes unitaires (créées au premier rendu, p5 doit tourner)
  let UNIT = null;
  function units() {
    if (UNIT) return UNIT;
    const mk = fn => {
      const g = buildGeometry(() => { stroke(255); fill(255); fn(); });
      g.vertexColors = [];
      return g;
    };
    UNIT = {
      box: mk(() => box(1)),
      sphere: mk(() => sphere(1, 24, 16)),
      cyl: mk(() => cylinder(1, 1, 24, 1)),
      cone: mk(() => cone(1, 1, 24, 1)),
      rod: mk(() => cylinder(1, 1, 12, 1)),
    };
    return UNIT;
  }

  // petite sphère gabarit pour les bouts des traits
  const CAP = (() => {
    const v = [], f = [], W = 10, H = 6;
    for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
      const th = j / H * Math.PI, ph = i / W * Math.PI * 2;
      v.push([Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]);
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, d = c + 1;
      f.push([a, c, b], [b, c, d]);
    }
    return { v, f };
  })();

  // ---------- trait : tube construit au fil des points ----------

  class Stroke {
    constructor(col, r, style = 'brush') {
      const S = BRUSH_STYLES[style] || BRUSH_STYLES.brush;
      this.S = S; this.style = style; this.r = r; this.seg = S.seg; this.max = 3000;
      this.pts = []; this.rings = []; this.n = [0, 1, 0];
      let c = rgbOf(col);
      if (S.dark) c = c.map(x => x * S.dark);
      this.item = { kind: 'stroke', pos: [0, 0, 0], color: toHex(c), alpha: (S.alpha ?? 1) * state.opacity, glow: !!S.glow,
        style, r, pts: this.pts, geom: null, bmin: null, bmax: null };
    }

    add(p) {
      const last = this.pts[this.pts.length - 1];
      if (last && V.dist(last, p) < Math.max(0.003 / zs(), this.r * 0.6)) return;
      if (this.rings.length >= this.max) return;
      this.pts.push(p.slice());
      if (!last) return;
      const t = V.norm(V.sub(p, last));
      if (!this.rings.length) {
        this.n = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        this.ring(last, t);
      }
      this.ring(p, t);
      this.build(false);
    }

    // anneau de sommets autour de p, repère transporté pour éviter les torsions
    ring(p, t) {
      let n = V.addS(this.n, t, -V.dot(this.n, t));
      if (V.dot(n, n) < 1e-8) n = [t[1], -t[0], 0];
      n = V.norm(n);
      this.n = n;
      const b = V.cross(t, n), ns = [];
      for (let s = 0; s < this.seg; s++) {
        const a = s / this.seg * Math.PI * 2;
        ns.push(V.add(V.mul(n, Math.cos(a)), V.mul(b, Math.sin(a))));
      }
      this.rings.push({ p: p.slice(), ns });
    }

    build(caps) {
      const it = this.item, seg = this.seg;
      let verts = [], norms = [], faces = [];
      this.rings.forEach(({ p, ns }) => ns.forEach(nn => { verts.push(V.addS(p, nn, this.r)); norms.push(nn); }));
      for (let i = 0; i < this.rings.length - 1; i++) for (let s = 0; s < seg; s++) {
        const a = i * seg + s, b = i * seg + (s + 1) % seg, c = a + seg, d = b + seg;
        faces.push([a, c, b], [b, c, d]);
      }
      if (caps) {
        for (const p of [this.pts[0], this.pts[this.pts.length - 1]]) {
          const o = verts.length;
          CAP.v.forEach(n => { verts.push(V.addS(p, n, this.r)); norms.push(n); });
          CAP.f.forEach(f => faces.push([f[0] + o, f[1] + o, f[2] + o]));
        }
      }
      if (this.S.flat) { const fl = flatten(verts, faces); verts = fl.v; norms = fl.n; faces = fl.f; }
      freeGeom(it.geom);
      it.geom = verts.length ? makeGeom(verts, norms, faces) : null;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const q of this.pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k] - this.r); hi[k] = Math.max(hi[k], q[k] + this.r); }
      it.bmin = lo; it.bmax = hi;
    }

    finish() {
      if (this.pts.length < 2) return false;
      this.build(true);
      return true;
    }
  }

  // remplissage : surface plane qui passe au mieux par le contour tracé
  function makeFill(pts, col) {
    if (pts.length < 3) return null;
    let c = [0, 0, 0];
    pts.forEach(p => { c = V.add(c, p); });
    c = V.mul(c, 1 / pts.length);
    let n = [0, 0, 0];                                 // normale de Newell
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      n = V.add(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]);
    }
    if (V.dot(n, n) < 1e-12) return null;
    n = V.norm(n);
    let u = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
    u = V.norm(V.addS(u, n, -V.dot(u, n)));
    const v = V.cross(n, u);
    const flat = pts.map(p => { const d = V.sub(p, c); return [V.dot(d, u), V.dot(d, v)]; });
    const g = buildGeometry(() => {
      noStroke(); fill(255);
      beginShape();
      flat.forEach(q => vertex(q[0], q[1], 0));
      endShape(CLOSE);
    });
    g.vertexColors = [];
    g.vertices = g.vertices.map(q => vec(V.add(c, V.add(V.mul(u, q.x), V.mul(v, q.y)))));
    g.vertexNormals = g.vertices.map(() => vec(n));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const q of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
    return { kind: 'fill', pos: [0, 0, 0], color: col, alpha: state.opacity, geom: g, pts: pts.map(p => p.slice()), bmin: lo, bmax: hi };
  }

  // ---------- formes, règle ----------

  const cm = v => (v * 100).toFixed(1).replace('.', ',');

  function makeShape(type) {
    return { kind: type, pos: [0, 0, 0], size: [0.005, 0.005, 0.005], color: state.color, alpha: state.opacity, wire: state.wire,
      mat: state.mat, tint: state.tint, shine: state.shine };   // matière : ordinateur seulement (studio.js)
  }

  // place la forme entre le point de départ a et le point courant b (repère de la scène), renvoie le texte de mesure
  function updateShape(o, type, a, b) {
    const m = 0.005;
    if (type === 'cube') {
      o.pos = V.mid(a, b);
      o.size = [0, 1, 2].map(k => Math.max(m, Math.abs(b[k] - a[k])));
      return `${cm(o.size[0])} × ${cm(o.size[1])} × ${cm(o.size[2])} cm`;
    }
    if (type === 'plane') {
      // plan : rectangle entre les deux coins, épaisseur 2 mm sur l'axe le moins étiré
      o.pos = V.mid(a, b);
      const d = [0, 1, 2].map(k => Math.abs(b[k] - a[k]));
      const thin = d.indexOf(Math.min(...d));
      const big = d.filter((_, i) => i !== thin);
      o.size = d.map((x, i) => i === thin ? 0.002 / zs() : Math.max(m, x));
      return `${cm(big[0])} × ${cm(big[1])} cm`;
    }
    if (type === 'sphere') {
      const r = Math.max(m, V.dist(a, b));
      o.pos = a.slice();
      o.size = [r, r, r];
      return `r ${cm(r)} cm`;
    }
    const h = b[1] - a[1];
    const r = Math.max(m, Math.hypot(b[0] - a[0], b[2] - a[2]));
    o.pos = [a[0], a[1] + h / 2, a[2]];
    o.size = [r, Math.max(m, Math.abs(h)), r];
    return `r ${cm(r)} • h ${cm(Math.abs(h))} cm`;
  }

  // aimante la direction sur les axes X / Y / Z si on est à moins de 8°
  function snap(a, b) {
    const d = V.sub(b, a), l = V.len(d);
    if (l < 1e-4) return b.slice();
    for (const ax of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const c = V.dot(d, ax) / l;
      if (Math.abs(c) > Math.cos(8 * Math.PI / 180)) return V.addS(a, ax, Math.sign(c) * l);
    }
    return b.slice();
  }

  // matrice qui couche un cylindre unitaire (axe y, hauteur 1) entre a et b
  function rodMatrix(a, b, r) {
    const d = V.sub(b, a), l = Math.max(1e-4, V.len(d));
    const y = V.mul(d, 1 / l);
    let x = Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    x = V.norm(V.addS(x, y, -V.dot(x, y)));
    const z = V.cross(x, y);
    return M4.basis(V.mul(x, r), V.mul(y, l), V.mul(z, r), V.mid(a, b));
  }

  // ---------- étiquettes : texte dessiné dans une image, affichée face à la caméra ----------

  let labelScale = 1;
  class Label {
    constructor(cw = 512, w = 0.16) { this.cw = cw; this.w = w; this.img = null; this.txt = null; this.light = false; }
    set(txt, light = false) {
      if (this.txt === txt && this.light === light && this.img) return;
      this.txt = txt; this.light = light;
      if (!this.img) this.img = createImage(this.cw, 96);
      const g = this.img.drawingContext, W = this.cw;
      g.clearRect(0, 0, W, 96);
      g.font = '600 44px system-ui, sans-serif';
      const w = Math.min(W - 8, g.measureText(txt).width + 40);
      g.fillStyle = light ? '#fbf9f4' : 'rgba(0,0,0,0.7)';
      g.beginPath(); g.roundRect((W - w) / 2, 8, w, 80, 20); g.fill();
      g.fillStyle = light ? '#151515' : '#fff';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(txt, W / 2, 50);
      this.img.setModified(true);
    }
    // p : position dans le monde ; toujours lisible (par-dessus le reste)
    draw(p) {
      if (!this.img || !this.txt) return;
      billboard(this.img, p, this.w * labelScale, this.w * labelScale * 96 / this.cw, true);
    }
  }

  // ---------- caméra : p5 dessine avec nos matrices (vue + projection), en mètres, y vers le haut ----------

  const cam = { view: null, pos: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1] };
  const R = () => p5.instance._renderer;

  // proj, view : 16 nombres en colonnes ; vp : [x, y, largeur, hauteur] (casque : un œil)
  function setCamera(proj, view, vp) {
    const r = R(), P = Float32Array.from(proj), W = Float32Array.from(view);
    r._curCamera.cameraType = 'custom';
    r._curCamera.useLinePerspective = false;              // traits en pixels, quelle que soit la distance
    r._curCamera.projMatrix.mat4 = P;
    r.uPMatrix.mat4 = Float32Array.from(P);
    r._curCamera.cameraMatrix.mat4 = W;
    if (vp) r._viewport = vp;
    r.resetMatrix();
    cam.view = W;
    cam.right = [W[0], W[4], W[8]]; cam.up = [W[1], W[5], W[9]]; cam.back = [W[2], W[6], W[10]];
    cam.pos = V.mul(V.add(V.add(V.mul(cam.right, W[12]), V.mul(cam.up, W[13])), V.mul(cam.back, W[14])), -1);
  }
  // caméra posée en p, orientée par le quaternion q (regarde vers -z), champ vertical fovy (radians)
  function setCameraPose(p, q, fovy, aspect) {
    setCamera(M4.perspective(fovy, aspect), M4.invertRigid(M4.fromQuat(q, p)));
  }
  // caméra en p qui regarde vers t
  function lookAtMatrix(p, t) {
    const z = V.norm(V.sub(p, t));
    let x = V.cross([0, 1, 0], z);
    x = V.dot(x, x) < 1e-8 ? [1, 0, 0] : V.norm(x);
    const y = V.cross(z, x);
    return M4.invertRigid(M4.basis(x, y, z, p));
  }

  // plan texturé face à la caméra
  function billboard(img, p, w, h, onTop) {
    const gl = drawingContext;
    push();
    resetMatrix();
    applyMatrix(...M4.basis(V.mul(cam.right, w), V.mul(cam.up, -h), cam.back, p));
    noLights(); noStroke();
    if (onTop) gl.disable(gl.DEPTH_TEST);
    texture(img);
    plane(1, 1);
    if (onTop) gl.enable(gl.DEPTH_TEST);
    pop();
  }

  function setLights() {
    noLights();
    if (ext.lights) { ext.lights(); return; }
    ambientLight(118, 120, 128);
    directionalLight(205, 205, 205, -0.35, -0.8, -0.5);
    directionalLight(60, 64, 76, 0.4, 0.5, 0.6);
  }

  // ---------- éléments dessinés et historique ----------

  let items = [];
  const history = [];
  let redoStack = [], flashText = '', flashT = -1e9;
  function record(h) { history.push(h); redoStack = []; }
  function addItem(it) { items.push(it); record({ type: 'add', objs: [it] }); }
  function apply(h, reverse) {
    if (h.type === 'set') { Object.assign(h.obj, reverse ? h.from : h.to); return; }   // propriétés changées (matière…)
    if (h.type === 'move') { h.objs[0].pos = (reverse ? h.from : h.to).slice(); return; }
    const add = (h.type === 'add') !== reverse;
    if (add) h.objs.forEach(o => { if (!items.includes(o)) items.push(o); });
    else items = items.filter(o => !h.objs.includes(o));
  }
  function flash(t) { flashText = t; flashT = now(); }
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
    if (!items.length) return;
    record({ type: 'remove', objs: items });
    items = [];
  }

  // ---------- modèles de référence ----------

  const modelCache = {};
  function loadModelDef(def) {
    if (!modelCache[def[0]]) {
      modelCache[def[0]] = new Promise((ok, ko) => {
        loadModel('modeles/' + def[2], false, g => {
          g.gid = 'ml-model-' + def[0];
          g.vertexColors = [];
          g.computeNormals();
          const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (const q of g.vertices) [q.x, q.y, q.z].forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); });
          ok({ geom: g, bmin: lo, bmax: hi });
        }, e => { delete modelCache[def[0]]; ko(e); }, '.obj');
      });
    }
    return modelCache[def[0]];
  }

  // pose le modèle `key` au point `at` (monde), les pieds à floorY, tourné vers yaw ; s'annule comme le reste
  async function placeModel(key, at, floorY, yaw) {
    const def = MODELS.find(m => m[0] === key);
    if (!def) return null;
    flash('Chargement du modèle…');
    let m;
    try { m = await loadModelDef(def); } catch { flash('Modèle introuvable'); return null; }
    const it = { kind: 'model', model: key, pos: toLocal([at[0], floorY ?? at[1], at[2]]), sc: 1 / zs(), yaw: yaw - scene.yaw,
      color: MODEL_COLOR, alpha: MODEL_ALPHA, geom: m.geom, bmin: m.bmin, bmax: m.bmax };
    addItem(it);
    flash(`${def[1]} posé : dessine par-dessus`);
    return it;
  }

  // ---------- viser un dessin ----------

  // point de la scène -> repère propre de l'élément (sans l'échelle des formes)
  function inItem(pl, it) {
    let q = V.sub(pl, it.pos);
    if (it.yaw) q = V.rotY(q, -it.yaw);
    if (it.sc) q = V.mul(q, 1 / it.sc);
    return q;
  }
  function segDist(p, a, b) {
    const ab = V.sub(b, a), t = clamp(V.dot(V.sub(p, a), ab) / Math.max(V.dot(ab, ab), 1e-12), 0, 1);
    return V.dist(p, V.addS(a, ab, t));
  }
  const inBox = (q, lo, hi, e) => q.every((x, k) => x > lo[k] - e && x < hi[k] + e);

  function hits(it, pl, tol) {
    const q = inItem(pl, it);
    if ((it.kind === 'stroke' || it.kind === 'fill') && !inBox(q, it.bmin, it.bmax, tol)) return false;
    switch (it.kind) {
      case 'stroke': return it.pts.some(p => V.dist(p, q) < it.r + tol);
      case 'fill': return true;
      case 'ruler': return segDist(q, it.a, it.b) < it.r * 2.2 + tol;
      case 'cube': case 'plane': return q.every((x, k) => Math.abs(x) < it.size[k] / 2 + tol);
      case 'sphere': return V.len(q) < it.size[0] + tol;
      case 'cylinder': case 'cone': return Math.hypot(q[0], q[2]) < it.size[0] + tol && Math.abs(q[1]) < it.size[1] / 2 + tol;
      case 'model': return inBox(q, it.bmin, it.bmax, tol / it.sc);
      default: return ext.hits ? ext.hits(it, q, tol) : false;
    }
  }

  // dessin au point pw du monde (le plus récent d'abord), à 1,5 cm près
  function hitTest(pw, tol = 0.015) {
    const pl = toLocal(pw), t = tol / zs();
    for (let i = items.length - 1; i >= 0; i--) if (hits(items[i], pl, t)) return items[i];
    return null;
  }
  // premier dessin le long d'un rayon (o, d normalisé) : renvoie { obj, dist } ou null
  function pickRay(o, d, far = 2.5) {
    for (let k = 0.05; k <= far; k += 0.012) {
      const obj = hitTest(V.addS(o, d, k), 0.012);
      if (obj) return { obj, dist: k };
    }
    return null;
  }

  // ---------- outils ----------

  let action = null, actionT = 0, toolChangedAt = 0;
  const measure = new Label();
  let measureAt = null;

  function eraseItem(o) {
    if (!o) return;
    items = items.filter(x => x !== o);
    record({ type: 'remove', objs: [o] });
  }

  // pick : dessin déjà visé (rayon du doigt ou de la caméra) ; sinon on prend ce qui est au point pw
  function begin(pw, pick = null) {
    const tool = state.tool, p = toLocal(pw), k = zs();
    actionT = now();
    if (tool === 'grab') {
      const obj = pick || hitTest(pw);
      if (obj) action = { tool, grab: obj, last: p, from: obj.pos.slice() };
      else { action = { tool }; flash('Rien à attraper ici'); }
    } else if (tool === 'duplicate') {
      // la copie part du même endroit et suit la main ; on la pose en relâchant
      const obj = pick || hitTest(pw);
      if (obj) {
        const c = { ...obj, pos: obj.pos.slice() };
        if (obj.parts) c.parts = obj.parts.map(p => ({ ...p }));   // objet tout fait : pièces à soi
        items.push(c);
        action = { tool, grab: c, last: p, from: c.pos.slice() };
      } else { action = { tool }; flash('Rien à dupliquer ici'); }
    } else if (tool === 'picker') {
      action = { tool };
      const obj = pick || hitTest(pw);
      if (obj && obj.kind !== 'model') { state.color = obj.color; flash('Couleur prise'); }
      else flash('Vise un dessin pour prendre sa couleur');
    } else if (BRUSH_STYLES[tool] || tool === 'fill') {
      const r = tool === 'fill' ? 0.0015 : Math.max(0.0012, radius() * BRUSH_STYLES[tool].k);
      const s = new Stroke(state.color, r / k, tool === 'fill' ? 'pencil' : tool);
      s.add(p);
      action = { tool, stroke: s, color: state.color };
    } else if (tool === 'eraser') {
      action = { tool };
      eraseItem(pick || hitTest(pw));
    } else if (tool === 'ruler') {
      const it = { kind: 'ruler', pos: [0, 0, 0], a: p, b: p.slice(), r: radius() * 0.6 / k, color: state.color, alpha: state.opacity, label: new Label() };
      action = { tool, draft: it };
      move(pw);
    } else {
      action = { tool, a: p, draft: makeShape(tool) };
      move(pw);
    }
  }

  function move(pw, pick = null) {
    if (!action) return;
    const t = action.tool, p = toLocal(pw);
    if (t === 'grab' || t === 'duplicate') {
      if (action.grab) { action.grab.pos = V.add(action.grab.pos, V.sub(p, action.last)); action.last = p; }
    } else if (action.stroke) action.stroke.add(p);
    else if (t === 'eraser') eraseItem(pick || hitTest(pw));
    else if (t === 'ruler') {
      const d = action.draft;
      d.b = snap(d.a, p);
      d.label.set(`${cm(V.dist(d.a, d.b))} cm`);
    } else if (action.draft) {
      measure.set(updateShape(action.draft, t, action.a, p));
      measureAt = V.add(pw, [0, 0.05, 0]);
    }
  }

  function end() {
    if (!action) return;
    const t = action.tool;
    if (t === 'grab') {
      const o = action.grab;
      if (o && V.dist(o.pos, action.from) > 0.002) record({ type: 'move', objs: [o], from: action.from, to: o.pos.slice() });
    } else if (t === 'duplicate') {
      if (action.grab) record({ type: 'add', objs: [action.grab] });
    } else if (t === 'fill') {
      const m = makeFill(action.stroke.pts, action.color);
      freeGeom(action.stroke.item.geom);
      if (m) addItem(m);
    } else if (action.stroke) {
      if (action.stroke.finish()) addItem(action.stroke.item);
      else freeGeom(action.stroke.item.geom);
    } else if (t === 'ruler') {
      const d = action.draft;
      if (V.dist(d.a, d.b) > 0.01) addItem(d);
    } else if (action.draft) {
      if (Math.max(...action.draft.size) > 0.01) addItem(action.draft);
      measureAt = null;
    }
    action = null;
  }

  // abandonne le tracé en cours sans rien garder
  function cancel() {
    if (!action) return;
    if (action.tool === 'grab' && action.grab) action.grab.pos = action.from.slice();
    if (action.tool === 'duplicate' && action.grab) items = items.filter(x => x !== action.grab);
    if (action.stroke) freeGeom(action.stroke.item.geom);
    measureAt = null;
    action = null;
  }

  function setTool(t) { state.tool = t; toolChangedAt = now(); }
  const flashMsg = () => now() - flashT < 900 ? flashText : '';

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
  function toolHint() {
    const t = state.tool;
    if (action) {
      if (t === 'fill') return 'Fais le tour, relâche pour remplir';
      if (t === 'ruler') return 'Tire, relâche pour poser';
      if (SHAPES.includes(t)) return 'Garde pincé, écarte, relâche pour poser';
      if (t === 'grab' || t === 'duplicate') return action.grab ? 'Emmène-le où tu veux, relâche pour le poser' : '';
      return '';
    }
    if (now() - toolChangedAt < 4000 || t === 'fill' || PICK_TOOLS.includes(t) || SHAPES.includes(t)) return HINTS[t];
    return '';
  }

  // ---------- rendu ----------

  function itemMatrix(it) {
    if (it.kind === 'model' || it.kind === 'object') return M4.trs(it.pos, it.yaw, [it.sc, it.sc, it.sc]);
    if (it.size) return M4.trs(it.pos, 0, it.size);
    return M4.trs(it.pos, 0, [1, 1, 1]);
  }

  function setColor(it) {
    const c = rgbOf(it.color);
    if (it.wire) { noFill(); stroke(c[0], c[1], c[2], it.alpha * 255); strokeWeight(1.5); }
    else { noStroke(); fill(c[0], c[1], c[2], it.alpha * 255); }
  }

  function drawItem(it, U) {
    push();
    applyMatrix(...itemMatrix(it));
    if (it.glow) noLights();
    if (ext.draw && ext.draw(it, U)) { pop(); if (it.glow) setLights(); return; }
    setColor(it);
    switch (it.kind) {
      case 'stroke': case 'fill': case 'model': if (it.geom) model(it.geom); break;
      case 'cube': case 'plane': model(U.box); break;
      case 'sphere': model(U.sphere); break;
      case 'cylinder': model(U.cyl); break;
      case 'cone': model(U.cone); break;
      case 'ruler': {
        noStroke();
        push(); applyMatrix(...rodMatrix(it.a, it.b, it.r)); model(U.rod); pop();
        for (const e of [it.a, it.b]) { push(); translate(e[0], e[1], e[2]); scale(it.r * 2.2); model(U.sphere); pop(); }
        break;
      }
    }
    pop();
    if (it.glow) setLights();
  }

  // dessine tous les éléments (après setCamera) ; les transparents en dernier, sans écrire la profondeur
  function render() {
    const U = units(), gl = drawingContext;
    setLights();
    const all = items.slice();
    if (action && action.stroke && action.stroke.item.geom && action.tool !== 'fill') all.push(action.stroke.item);
    if (action && action.draft) all.push(action.draft);
    push();
    applyMatrix(...sceneMatrix());
    for (const it of all) if (it.alpha >= 1) drawItem(it, U);
    // modèles transparents : d'abord leur profondeur seule, puis la couleur, pour ne voir que la surface avant
    // (sinon faces avant et arrière se mélangent dans le désordre et font un damier)
    const ghosts = all.filter(it => it.alpha < 1 && it.kind === 'model');
    if (ghosts.length) {
      gl.colorMask(false, false, false, false);
      for (const it of ghosts) drawItem(it, U);
      gl.colorMask(true, true, true, true);
    }
    gl.depthMask(false);
    for (const it of all) if (it.alpha < 1) drawItem(it, U);
    gl.depthMask(true);
    // remplissage en cours : le contour
    if (action && action.tool === 'fill' && action.stroke.item.geom) { push(); noLights(); fill(state.color); noStroke(); model(action.stroke.item.geom); pop(); }
    pop();
    // étiquettes (règles, mesure en cours)
    for (const it of all) if (it.kind === 'ruler' && it.label && V.dist(it.a, it.b) > 1e-4) {
      it.label.set(`${cm(V.dist(it.a, it.b))} cm`);
      it.label.draw(toWorld(V.add(V.mid(it.a, it.b), [0, 0.03 / zs(), 0])));
    }
    if (measureAt) measure.draw(measureAt);
  }

  // curseur : boule de la couleur courante, ou sphère rouge en fil de fer pour la gomme
  function drawCursor(p, pressed) {
    push();
    resetMatrix();
    translate(p[0], p[1], p[2]);
    noLights();
    if (state.tool === 'eraser') { noFill(); stroke(255, 68, 68); strokeWeight(1); sphere(0.02, 8, 6); }
    else { noStroke(); fill(state.color); sphere(Math.max(radius(), 0.004) * (pressed ? 1.2 : 1), 16, 12); }
    pop();
  }

  // ---------- export .obj (couleurs par sommet, lues par Blender et MeshLab) ----------

  function exportOBJ(name = 'main-levee.obj') {
    const U = units(), S = sceneMatrix(), out = ['# Main Levée • dessin exporté (mètres, y vers le haut)'];
    let base = 1;
    const put = (g, m, col) => {
      if (!g || !g.vertices.length) return;
      const [r, gg, b] = rgbOf(col).map(x => (x / 255).toFixed(3));
      g.vertices.forEach(q => { const w = M4.apply(m, [q.x, q.y, q.z]); out.push(`v ${w[0].toFixed(5)} ${w[1].toFixed(5)} ${w[2].toFixed(5)} ${r} ${gg} ${b}`); });
      g.faces.forEach(f => out.push(`f ${f[0] + base} ${f[1] + base} ${f[2] + base}`));
      base += g.vertices.length;
    };
    const mul = (a, b) => { const r = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) for (let i = 0; i < 4; i++) r[c * 4 + i] += a[k * 4 + i] * b[c * 4 + k]; return r; };
    for (const it of items) {
      out.push(`o ${it.kind}`);
      const m = mul(S, itemMatrix(it));
      if (it.kind === 'ruler') {
        put(U.rod, mul(m, rodMatrix(it.a, it.b, it.r)), it.color);
        for (const e of [it.a, it.b]) put(U.sphere, mul(m, M4.trs(e, 0, [it.r * 2.2, it.r * 2.2, it.r * 2.2])), it.color);
      } else {
        const g = { cube: U.box, plane: U.box, sphere: U.sphere, cylinder: U.cyl, cone: U.cone }[it.kind] || it.geom;
        put(g, m, it.color);
      }
    }
    if (!items.length) { flash('Rien à exporter'); return; }
    const url = URL.createObjectURL(new Blob([out.join('\n') + '\n'], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    flash('Exporté : ' + name);
  }

  // ---------- pont WebXR : p5 dessine chaque œil du casque (ou l'écran du téléphone en mode pièce) ----------

  const xr = { session: null, ref: null, refType: '', frame: null, pose: null };

  // à appeler directement dans un clic (le navigateur l'exige). refTypes : repères essayés dans l'ordre.
  // update(frame, pose) : logique, une fois par image ; draw(view) : rendu, une fois par œil ; clear : [r, g, b, a] de 0 à 1
  function startXR(mode, init, { refTypes = ['local-floor', 'local'], clear = [0, 0, 0, 0], update, draw: drawEye, onEnd }) {
    return navigator.xr.requestSession(mode, init).then(async s => {
      const gl = drawingContext;
      try {
        await gl.makeXRCompatible();
        s.updateRenderState({ baseLayer: new XRWebGLLayer(s, gl), depthNear: 0.01, depthFar: 50 });
        let ref = null;
        for (const t of refTypes) {
          try { ref = await s.requestReferenceSpace(t); xr.refType = t; break; } catch { /* repère suivant */ }
        }
        if (!ref) throw new Error('aucun repère disponible');
        xr.session = s; xr.ref = ref;
      } catch (e) { s.end().catch(() => {}); throw e; }
      noLoop();
      const frameLoop = (t, frame) => {
        if (xr.session !== s) return;
        s.requestAnimationFrame(frameLoop);
        const pose = frame.getViewerPose(xr.ref);
        xr.frame = frame; xr.pose = pose;
        if (!pose) return;
        const layer = s.renderState.baseLayer;
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (update) update(frame, pose);
        for (const view of pose.views) {
          const vp = layer.getViewport(view);
          gl.viewport(vp.x, vp.y, vp.width, vp.height);
          R()._update();                                   // remet à zéro les lumières et les matrices de p5
          setCamera(view.projectionMatrix, view.transform.inverse.matrix, [vp.x, vp.y, vp.width, vp.height]);
          drawEye(view);
        }
      };
      s.requestAnimationFrame(frameLoop);
      s.addEventListener('end', () => {
        xr.session = null; xr.frame = null; xr.pose = null;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        resizeCanvas(windowWidth, windowHeight);
        loop();
        if (onEnd) onEnd();
      });
      return s;
    });
  }

  // position d'un espace XR (main, manette, rayon) dans le repère courant, ou null
  function xrPose(space) {
    if (!xr.frame || !space) return null;
    const p = xr.frame.getPose(space, xr.ref);
    if (!p) return null;
    const { position: o, orientation: q } = p.transform;
    return { p: [o.x, o.y, o.z], q: [q.x, q.y, q.z, q.w] };
  }

  window.ML = {
    V, Q, M4, clamp, now,
    COLORS, SIZES, state, radius, ICON_PATHS, iconSVG, drawIcon, BRUSH_STYLES, BRUSH_TOOLS, EDIT_TOOLS, DRAW_TOOLS,
    SHAPE_TOOLS, TOOL_LIST, SHAPES, MODELS, MODEL_ALPHA, PICK_TOOLS, HINTS, toolLabel,
    rgbOf, toHex, hexToHsv, hsvToHex, ext, record, addItem,
    scene, zs, toLocal, toWorld,
    get items() { return items; },
    get action() { return action; },
    get actionT() { return actionT; },
    undo, redo, clearAll, flash, flashMsg, toolHint, setTool,
    begin, move, end, cancel, hitTest, pickRay, placeModel, exportOBJ,
    Label, setLabelScale: k => { labelScale = k; }, setCamera, setCameraPose, lookAtMatrix, billboard, setLights, render, drawCursor, cam,
    xr, startXR, xrPose,
  };
})();
