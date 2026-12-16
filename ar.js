// Main Levée • téléphone : le téléphone remplace le casque VR.
//
// La caméra arrière filme la pièce, le gyroscope oriente la vue : les dessins restent accrochés à leur place
// quand on tourne le téléphone (on ne suit pas les pas, le navigateur ne le permet pas sur iPhone).
// Main libre devant la caméra : pincer pouce + index = dessiner là où est la main (profondeur = taille de la main),
//   index + majeur tendus glissés vite vers la gauche = annuler, vers la droite = rétablir,
//   V tenu immobile = palette, poing tenu = tout effacer.
// Au doigt : 1 doigt = dessiner devant le téléphone, 2 doigts = déplacer / agrandir / tourner le dessin,
//   dessin tenu (Déplacer) + 2e doigt = tourner / agrandir cet objet,
//   tap à 2 doigts = annuler, tap à 3 doigts = rétablir.
// Mode pièce (WebXR : Android, ou iPhone via Variant Launch) : le téléphone suit sa position dans la pièce,
//   le dessin reste à sa place. On dessine en gardant le doigt sur l'écran et en bougeant le téléphone.
// Interface inspirée de Tilt Brush : la palette est sous le pouce de la main qui tient le téléphone, l'autre main peint.

import * as THREE from 'three';
import {
  COLORS, state, drawing, ICON_PATHS, DRAW_TOOLS, SHAPE_TOOLS, UNIT_SPHERE, Y, measure, actionT,
  undo, redo, clearAll, begin, move, end, cancel, setTool, flashMsg, toolHint, radius, hitTest, PICK_TOOLS, MODELS, placeModel,
  mirror, setMirror, guides, updateGuides, mirrorPoint, held, regrab, MIRROR_TOOLS, updateHover, HOVER_TOOLS, updatePhysics, physics,
} from './core3d.js';
import {
  settings, setSetting, lights, unlockAudio, sfx, SLOTS, slotInfo, saveSlot, loadSlot, exportFile, importFile, resumeAuto,
  DECORS, loadDecor, decorThumb,
} from './reglages.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FOV_LONG = 66;      // champ de vision de la caméra arrière sur son grand côté (degrés), valeur typique des téléphones
const PALM = 0.085;       // poignet -> base du majeur, en mètres (main adulte moyenne)
const R_MIN = 0.0015, R_MAX = 0.03;

const $ = id => document.getElementById(id);
const video = $('cam');
const now = () => performance.now();

// ---------- scène : transparente par-dessus la vidéo ----------

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, canvas: $('gl') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 50);
scene.add(lights, drawing, measure, guides);
physics.floorY = -1.4;                                       // le sol : ~1,4 m sous le téléphone au démarrage                  // lumière réglable (onglet Réglages)
state.r = 0.006;

// ---------- correspondance vidéo / écran / espace ----------

let vw = 0, vh = 0, sc = 1, ox = 0, oy = 0, fPx = 500, fS = 500;
function layout() {
  const W = innerWidth, H = innerHeight;
  vw = video.videoWidth; vh = video.videoHeight;
  if (vw && vh) {
    sc = Math.max(W / vw, H / vh);                 // la vidéo remplit l'écran (object-fit: cover)
    ox = (W - vw * sc) / 2; oy = (H - vh * sc) / 2;
    fPx = (Math.max(vw, vh) / 2) / Math.tan(THREE.MathUtils.degToRad(FOV_LONG / 2));
    fS = fPx * sc;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(H / 2 / fS));   // la 3D voit comme la caméra
  } else {
    camera.fov = 60;
    fS = H / 2 / Math.tan(THREE.MathUtils.degToRad(30));
  }
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  renderer.setSize(W, H);
}
addEventListener('resize', layout);
video.addEventListener('loadedmetadata', layout);
layout();

// point de l'écran (px) à z mètres devant le téléphone -> repère de la pièce
function screenToWorld(x, y, z) {
  camera.updateMatrixWorld();
  return new THREE.Vector3((x - innerWidth / 2) / fS * z, -(y - innerHeight / 2) / fS * z, -z).applyMatrix4(camera.matrixWorld);
}

// ---------- orientation : le gyroscope fait tourner la vue ----------

let ori = null, yaw0 = 0, lookYaw = 0, lookPitch = 0, centered = false;
const zee = new THREE.Vector3(0, 0, 1), euler = new THREE.Euler();
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), qy = new THREE.Quaternion();
addEventListener('deviceorientation', e => {
  if (e.alpha === null) return;
  ori = e;
  if (!centered) { centered = true; setTimeout(recenter, 200); }
});
const screenAngle = () => THREE.MathUtils.degToRad((screen.orientation && screen.orientation.angle) || window.orientation || 0);

function updateView() {
  const d = THREE.MathUtils.degToRad;
  if (ori) {
    euler.set(d(ori.beta), d(ori.alpha), -d(ori.gamma), 'YXZ');
    camera.quaternion.setFromEuler(euler).multiply(q1).multiply(q0.setFromAxisAngle(zee, -screenAngle()));
    camera.quaternion.premultiply(qy.setFromAxisAngle(Y, -yaw0));
  } else {
    euler.set(lookPitch, lookYaw, 0, 'YXZ');        // sans gyroscope (ordinateur) : on regarde autour à la souris
    camera.quaternion.setFromEuler(euler);
  }
}

// la direction où pointe le téléphone devient « devant »
function recenter() {
  updateView();
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  if (ori) yaw0 += Math.atan2(-f.x, -f.z);
  else lookYaw = 0;
}

// ---------- mains (MediaPipe sur la caméra arrière) ----------

let landmarker = null, lastT = -1, hands = [];
async function initHands() {
  try {
    const vision = await import(`${MP}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    landmarker = await vision.HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 1,
    });
  } catch (e) {
    console.error(e);
    flashHint('Détection des mains indisponible : dessine au doigt');
  }
}
function detect() {
  if (!landmarker || video.readyState < 2) return;
  const t = now();
  if (t <= lastT) return;
  lastT = t;
  hands = landmarker.detectForVideo(video, t).landmarks || [];
}

const vd = (a, b) => Math.hypot((a.x - b.x) * vw, (a.y - b.y) * vh);
const ext = (h, tip, pip) => vd(h[0], h[tip]) > vd(h[0], h[pip]) * 1.15;
function classify(h) {
  const scale = vd(h[0], h[9]);
  const idx = ext(h, 8, 6), mid = ext(h, 12, 10), ring = ext(h, 16, 14), pink = ext(h, 20, 18);
  const palmC = [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + h[i].x / 5, y: s.y + h[i].y / 5 }), { x: 0, y: 0 });
  const curled = [[8, 6], [12, 10], [16, 14], [20, 18]].every(([t, p]) => vd(h[0], h[t]) < vd(h[0], h[p]));
  return {
    h, scale, idx,
    pinch: vd(h[4], h[8]) / scale,
    fist: curled && vd(h[8], palmC) < scale * 0.6,     // poing : jamais confondu avec un pincement (index sorti)
    peace: idx && mid && !ring && !pink,
  };
}
const toScreen = l => ({ x: l.x * vw * sc + ox, y: l.y * vh * sc + oy });

let hp = null, pinching = false, handDrawing = false, swipe = null, relN = 0;
let peaceStart = 0, peaceFired = false, peaceAt = null, fistStart = 0, lastPinchT = -1e9;
const SWIPE_MS = 450, SWIPE_DIST = 1.1;   // glissé : plus d'une taille de paume en moins de 450 ms

function updateHand() {
  const st = $('status');
  if (!hands.length || !vw) {
    if (handDrawing) end();
    handDrawing = pinching = peaceFired = false;
    hp = swipe = null; fistStart = peaceStart = 0;
    st.classList.remove('on');
    return null;
  }
  st.classList.add('on');
  const c = classify(hands[0]);

  // point de pincement à l'écran + profondeur d'après la taille de la main
  const a = toScreen(c.h[4]), b = toScreen(c.h[8]);
  const target = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: THREE.MathUtils.clamp(fPx * PALM / c.scale, 0.15, 1.2) };
  if (!hp) hp = target;
  else { hp.x += (target.x - hp.x) * 0.45; hp.y += (target.y - hp.y) * 0.45; hp.z += (target.z - hp.z) * 0.2; }
  const wp = screenToWorld(hp.x, hp.y, hp.z);

  // annuler / rétablir : index + majeur tendus (pouce écarté), la main glisse vite vers la gauche ou la droite
  if (c.peace && c.pinch > 0.45 && !pinching) {
    const x = c.h[9].x * vw, t = now();                 // caméra arrière : x vers ta droite
    if (!swipe) swipe = { x0: x, t0: t, done: false };
    else if (!swipe.done) {
      if (t - swipe.t0 > SWIPE_MS) { swipe.x0 = x; swipe.t0 = t; }      // trop lent : ce n'est pas un glissé
      else {
        const dx = (x - swipe.x0) / c.scale;
        if (Math.abs(dx) > SWIPE_DIST) {
          swipe.done = peaceFired = true;                // un glissé n'ouvre jamais la palette
          if (!handDrawing && !fingerDraw) { if (dx < 0) undo(); else redo(); }
        }
      }
    }
  } else swipe = null;

  // V tenu immobile 0,5 s : palette
  if (c.peace) {
    const at = { x: c.h[9].x * vw, y: c.h[9].y * vh };
    if (!peaceStart || Math.hypot(at.x - peaceAt.x, at.y - peaceAt.y) > c.scale * 0.35) { peaceStart = now(); peaceAt = at; }
    if (!peaceFired && now() - peaceStart > 500) { togglePanel(); peaceFired = true; }
  } else { peaceStart = 0; peaceFired = false; }

  // pincement pouce + index avec hystérésis
  const was = pinching;
  // relâcher confirmé sur 2 images : le trait ne se coupe pas sur une détection ratée
  if (!pinching && c.pinch < 0.3 && !c.fist && !c.peace) { pinching = true; relN = 0; }
  else if (pinching && c.fist) pinching = false;
  else if (pinching && c.pinch > 0.45) { if (++relN >= 2) pinching = false; }
  else relN = 0;
  if (pinching) lastPinchT = now();

  // poing bien fermé et tenu : tout effacer
  if (c.fist && !pinching && now() - lastPinchT > 500) {
    if (!fistStart) fistStart = now();
    if (now() - fistStart > 1200) { clearAll(); fistStart = 0; }
  } else fistStart = 0;

  if (pinching && !was && !fingerDraw && !touchNav) { begin(wp); handDrawing = true; }
  else if (pinching && handDrawing) move(wp);
  else if (!pinching && was && handDrawing) { end(); handDrawing = false; }
  return wp;
}

// ---------- attraper un dessin : ce que vise le doigt ----------

const ray = new THREE.Raycaster();
// renvoie { obj, dist } : le dessin touché par le rayon (ou frôlé à 1,5 cm près pour les traits fins)
// fine = false : rayon seul, sans la recherche pas à pas (assez rapide pour le survol, à chaque image)
function pickAlong(origin, dir, fine = true) {
  ray.set(origin, dir);
  ray.far = 5;
  const hits = ray.intersectObjects(drawing.children, true).filter(h => h.object.visible && !h.object.isSprite);
  if (hits.length) {
    let o = hits[0].object;
    while (o.parent && o.parent !== drawing) o = o.parent;
    return { obj: o, dist: hits[0].distance };
  }
  if (!fine) return null;
  for (let d = 0.1; d <= 2.5; d += 0.015) {
    const o = hitTest(origin.clone().addScaledVector(dir, d));
    if (o) return { obj: o, dist: d };
  }
  return null;
}
function screenRay(x, y) {
  camera.updateMatrixWorld();
  const o = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  return { o, d: screenToWorld(x, y, 1).sub(o).normalize() };
}

// ---------- doigts sur l'écran ----------
//
// 1 doigt : dessiner (ou attraper un dessin avec Déplacer / Dupliquer).
// 2 doigts : glisser = déplacer, écarter = agrandir, tourner = faire pivoter le dessin. Taille et rotation ne
//   démarrent qu'au-delà d'un petit seuil (pas de zoom involontaire), et la taille s'aimante sur ×1.
// Un dessin tenu au doigt + un 2e doigt : on tourne / agrandit cet objet seulement ; on relève le 2e doigt
//   et le premier continue de le déplacer.

const SCALE_DZ = Math.log(1.1), ANGLE_DZ = THREE.MathUtils.degToRad(10), SNAP_1 = Math.log(1.06);
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const deadzone = (v, dz) => Math.sign(v) * Math.max(0, Math.abs(v) - dz);
// geste à deux doigts : met à jour g.lr (log de l'échelle) et g.da (angle), seuils compris
function pinchTwist(g, p) {
  const lrRaw = Math.log(Math.max(tDist(p), 20) / g.d0);
  if (!g.scaleOn && Math.abs(lrRaw) > SCALE_DZ) g.scaleOn = true;
  g.lr = g.scaleOn ? deadzone(lrRaw, SCALE_DZ) : 0;
  const daRaw = -wrapAngle(tAng(p) - g.a0);
  if (!g.angleOn && Math.abs(daRaw) > ANGLE_DZ) g.angleOn = true;
  g.da = g.angleOn ? deadzone(daRaw, ANGLE_DZ) : 0;
}

let fingerDraw = null, touchG = null, touchNav = false, fingerDist = 0.45;
const tPts = e => [...e.touches].map(t => ({ x: t.clientX, y: t.clientY }));
const tMid = p => ({ x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length });
const tDist = p => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
const tAng = p => Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
const gl = $('gl');
const _rq = new THREE.Quaternion();

function startFinger(x, y) {
  fingerDraw = { x, y, dist: fingerDist };
  let pick = null;
  if (PICK_TOOLS.includes(state.tool)) {                      // on attrape à la distance où se trouve le dessin
    const r = screenRay(x, y), hit = pickAlong(r.o, r.d);
    if (hit) { pick = hit.obj; fingerDraw.dist = hit.dist; }
  }
  begin(screenToWorld(x, y, fingerDraw.dist), pick);
}

gl.addEventListener('touchstart', e => {
  e.preventDefault();
  const p = tPts(e);
  if (p.length === 1 && !touchG) {
    touchG = { max: 1, t0: now(), moved: false, x0: p[0].x, y0: p[0].y };
    if (!handDrawing) startFinger(p[0].x, p[0].y);
    return;
  }
  const m = tMid(p);
  // un dessin tenu au doigt + 2e doigt : retouche de cet objet
  if (fingerDraw && held() && p.length === 2) {
    const o = held();
    fingerDraw.paused = true;
    touchG = { max: 2, t0: touchG ? touchG.t0 : now(), moved: true, obj: o, m0: m, d0: Math.max(tDist(p), 20), a0: tAng(p),
      s0: o.scale.clone(), q0: o.quaternion.clone(), lr: 0, da: 0, scaleOn: false, angleOn: false };
    return;
  }
  if (touchG && touchG.obj) return;                              // 3e doigt pendant la retouche : on l'ignore
  // 2 doigts ou plus : on arrête le trait (oublié s'il venait de commencer) et on passe en navigation
  if (fingerDraw) { if (now() - actionT < 300) cancel(); else end(); fingerDraw = null; }
  touchNav = true;
  touchG = {
    max: Math.max(touchG ? touchG.max : 0, p.length), t0: touchG ? touchG.t0 : now(), moved: touchG ? touchG.moved : false,
    m0: m, d0: p.length > 1 ? Math.max(tDist(p), 20) : 0, a0: p.length > 1 ? tAng(p) : 0,
    s0: drawing.scale.x, pos0: drawing.position.clone(), q0: drawing.quaternion.clone(),
    pivot: screenToWorld(m.x, m.y, fingerDist), lr: 0, da: 0, scaleOn: false, angleOn: false,
  };
}, { passive: false });

gl.addEventListener('touchmove', e => {
  e.preventDefault();
  if (!touchG) return;
  const p = tPts(e);
  if (touchG.obj && p.length >= 2) {
    // retouche : l'objet tourne sur lui-même et grandit / rétrécit
    pinchTwist(touchG, p);
    const o = touchG.obj;
    o.scale.copy(touchG.s0).multiplyScalar(THREE.MathUtils.clamp(Math.exp(touchG.lr), 0.05, 20));
    o.quaternion.copy(_rq.setFromAxisAngle(Y, touchG.da)).multiply(touchG.q0);
  } else if (fingerDraw && !fingerDraw.paused && p.length === 1) {
    fingerDraw.x = p[0].x; fingerDraw.y = p[0].y;
    if (Math.hypot(p[0].x - touchG.x0, p[0].y - touchG.y0) > 12) touchG.moved = true;
  } else if (touchG.d0 && p.length >= 2) {
    // 2 doigts : glisser = déplacer, écarter = agrandir, tourner = pivoter (autour du point visé)
    const m = tMid(p);
    pinchTwist(touchG, p);
    let s = THREE.MathUtils.clamp(touchG.s0 * Math.exp(touchG.lr), 0.05, 20);
    if (touchG.scaleOn && Math.abs(Math.log(s)) < SNAP_1) s = 1;           // aimant : taille réelle
    const k = s / touchG.s0;
    _rq.setFromAxisAngle(Y, touchG.da);
    const shift = screenToWorld(m.x, m.y, fingerDist).sub(touchG.pivot);
    drawing.scale.setScalar(s);
    drawing.quaternion.copy(_rq).multiply(touchG.q0);
    drawing.position.copy(touchG.pos0).sub(touchG.pivot).multiplyScalar(k).applyQuaternion(_rq).add(touchG.pivot).add(shift);
    if (touchG.scaleOn || touchG.angleOn || Math.hypot(m.x - touchG.m0.x, m.y - touchG.m0.y) > 12) touchG.moved = true;
  }
}, { passive: false });

const touchEnd = e => {
  e.preventDefault();
  if (!touchG) return;
  if (e.touches.length) {
    if (touchG.obj) {
      // 2e doigt relevé : le doigt qui reste reprend l'objet là où il est, sans saut
      const t = e.touches[0];
      fingerDraw.x = t.clientX; fingerDraw.y = t.clientY; fingerDraw.paused = false;
      regrab(screenToWorld(t.clientX, t.clientY, fingerDraw.dist));
      touchG = { max: 2, t0: touchG.t0, moved: true, x0: t.clientX, y0: t.clientY };
    } else if (touchG.max >= 2) touchG.d0 = 0;
    return;
  }
  if (fingerDraw) { end(); fingerDraw = null; }
  // tap court sans bouger : 2 doigts = annuler, 3 doigts = rétablir
  if (touchG.max >= 2 && !touchG.moved && now() - touchG.t0 < 350) touchG.max === 2 ? undo() : redo();
  touchG = null; touchNav = false;
};
gl.addEventListener('touchend', touchEnd, { passive: false });
gl.addEventListener('touchcancel', touchEnd, { passive: false });

// ordinateur (test) : glisser à la souris = regarder autour, Maj + glisser = dessiner
let mouse = null;
gl.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch') return;
  mouse = { x: e.clientX, y: e.clientY, draw: e.shiftKey };
  if (mouse.draw) { fingerDraw = { x: e.clientX, y: e.clientY }; begin(screenToWorld(e.clientX, e.clientY, fingerDist)); }
});
addEventListener('pointermove', e => {
  if (!mouse || e.pointerType === 'touch') return;
  if (mouse.draw) { fingerDraw.x = e.clientX; fingerDraw.y = e.clientY; }
  else if (!ori) {
    lookYaw += (e.clientX - mouse.x) * 0.004;
    lookPitch = THREE.MathUtils.clamp(lookPitch + (e.clientY - mouse.y) * 0.004, -1.4, 1.4);
  }
  mouse.x = e.clientX; mouse.y = e.clientY;
});
addEventListener('pointerup', e => {
  if (!mouse || e.pointerType === 'touch') return;
  if (mouse.draw) { end(); fingerDraw = null; }
  mouse = null;
});

// ---------- curseur et consigne ----------

const cursor = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: state.color }));
const eraserCursor = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: 0xff4444, wireframe: true }));
eraserCursor.scale.setScalar(0.02);
scene.add(cursor, eraserCursor);

// symétrie : un second curseur, discret, montre où le reflet se dessine
const ghost = new THREE.Mesh(UNIT_SPHERE, new THREE.MeshBasicMaterial({ color: state.color, transparent: true, opacity: 0.45 }));
ghost.visible = false;
scene.add(ghost);
function showGhost(at) {
  ghost.visible = !!at && mirror.on && MIRROR_TOOLS(state.tool);
  if (!ghost.visible) return;
  ghost.position.copy(mirrorPoint(at));
  ghost.scale.copy(cursor.scale);
  ghost.material.color.set(state.color);
}

const fmtX = v => `×${v.toFixed(2).replace('.', ',')}`;
const fmtDeg = a => `${Math.round(THREE.MathUtils.radToDeg(a))}°`;
function navHint(g) {
  const parts = [];
  if (g.scaleOn) parts.push(drawing.scale.x === 1 ? 'Taille réelle' : fmtX(drawing.scale.x));
  if (g.angleOn) parts.push(fmtDeg(g.da));
  return parts.length ? parts.join(' · ') : 'Glisse pour déplacer, écarte pour agrandir, tourne pour pivoter';
}
function objHint(g) {
  const parts = [];
  if (g.scaleOn) parts.push(fmtX(Math.exp(g.lr)));
  if (g.angleOn) parts.push(fmtDeg(g.da));
  return parts.length ? 'Objet ' + parts.join(' · ') : 'Écarte pour agrandir l\'objet, tourne pour le pivoter';
}

let hintMsg = '', hintT = -1e9;
function flashHint(t) { hintMsg = t; hintT = now(); }
function hintText(handSeen) {
  const f = flashMsg();
  if (f) return f;
  if (now() - hintT < 2500) return hintMsg;
  if (fistStart) return `Poing tenu : effacement ${Math.min(100, Math.round((now() - fistStart) / 12))} %`;
  if (touchG && touchG.obj) return objHint(touchG);
  if (touchNav && touchG && touchG.d0) return navHint(touchG);
  if (!settings.hints) return '';                     // consignes coupées : seuls les messages courts restent
  if (held()) return 'Emmène-le • 2e doigt : tourner, agrandir';
  const t = toolHint();
  if (t) return t;
  if (!handSeen && !drawing.children.length) return 'Main devant la caméra, ou dessine au doigt';
  return '';
}

// ---------- boucle ----------

let lastFrame = now();
renderer.setAnimationLoop(() => {
  const t = now();
  updatePhysics((t - lastFrame) / 1000);                    // chutes (gravité)
  lastFrame = t;
  if (xrOn) { xrFrame(); return; }
  updateView();
  detect();
  const hw = updateHand();
  const fw = fingerDraw ? screenToWorld(fingerDraw.x, fingerDraw.y, fingerDraw.dist || fingerDist) : null;
  if (fw && !fingerDraw.paused) move(fw);                                   // le trait suit aussi le téléphone qui bouge

  const at = fw || hw;
  const erasing = state.tool === 'eraser';
  cursor.visible = !!at && !erasing;
  eraserCursor.visible = !!at && erasing;
  if (at) {
    cursor.position.copy(at);
    eraserCursor.position.copy(at);
    cursor.material.color.set(state.color);
    cursor.scale.setScalar(Math.max(radius(), 0.003) * (pinching || fw ? 1.2 : 1));
  }
  updateGuides();
  showGhost(at && !erasing ? at : null);
  updateHover(at);                                    // cadre autour du dessin visé par la main ou le doigt

  const text = hintText(!!hw);
  const h = $('hint');
  h.style.display = text ? 'block' : 'none';
  if (text && h.textContent !== text) h.textContent = text;

  renderer.render(scene, camera);
});

// ---------- mode pièce : WebXR, le dessin reste fixé dans la pièce ----------

let xrOn = false, xrTracking = true, xrDraw = null, xrTap = null, xrDist = 0.45;
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _qq = new THREE.Quaternion();
const xrCtrls = [0, 1].map(i => { const c = renderer.xr.getController(i); c.userData.sel = false; scene.add(c); return c; });

// point visé par le doigt, à la distance réglée devant le téléphone
function ctrlPoint(c, dist = fingerDist) {
  c.getWorldPosition(_o); c.getWorldQuaternion(_qq);
  return _o.clone().addScaledVector(_d.set(0, 0, -1).applyQuaternion(_qq), dist);
}
function viewPoint() {
  const cam = renderer.xr.getCamera();
  cam.getWorldPosition(_o); cam.getWorldDirection(_d);
  return _o.clone().addScaledVector(_d, fingerDist);
}

xrCtrls.forEach(c => {
  c.addEventListener('selectstart', () => {
    c.userData.sel = true;
    const n = xrCtrls.filter(x => x.userData.sel).length;
    if (n === 1) {
      xrTap = { t0: now(), max: 1 }; xrDraw = c; xrDist = fingerDist;
      let pick = null;
      if (PICK_TOOLS.includes(state.tool)) {                      // le dessin touché suit le téléphone, à sa distance
        c.getWorldPosition(_o); c.getWorldQuaternion(_qq);
        const hit = pickAlong(_o.clone(), _d.set(0, 0, -1).applyQuaternion(_qq).clone());
        if (hit) { pick = hit.obj; xrDist = hit.dist; }
      }
      begin(ctrlPoint(c, xrDist), pick);
    }
    else {
      if (xrTap) xrTap.max = n;
      if (xrDraw) { if (now() - actionT < 300) cancel(); else end(); xrDraw = null; }   // 2e doigt : pas un trait
    }
  });
  c.addEventListener('selectend', () => {
    c.userData.sel = false;
    if (xrDraw === c) { end(); xrDraw = null; }
    if (!xrCtrls.some(x => x.userData.sel) && xrTap) {
      if (xrTap.max >= 2 && now() - xrTap.t0 < 400) xrTap.max === 2 ? undo() : redo();   // tap à 2 / 3 doigts
      xrTap = null;
    }
  });
});
// toucher la palette ne doit pas dessiner
['panel', 'dock', 'size'].forEach(id => $(id).addEventListener('beforexrselect', e => e.preventDefault()));
addEventListener('vlaunch-ar-tracking', e => { xrTracking = e.detail.status === 'normal'; });

function xrHint() {
  const f = flashMsg();
  if (f) return f;
  if (!xrTracking) return 'Bouge doucement le téléphone pour scanner la pièce';
  if (!settings.hints) return '';
  const t = toolHint().replace('Garde pincé', 'Garde le doigt').replace(/^Pince/, 'Touche');
  if (t) return t;
  if (!drawing.children.length) return 'Garde le doigt sur l\'écran et bouge le téléphone';
  return '';
}

function xrFrame() {
  const p = xrDraw ? ctrlPoint(xrDraw, xrDist) : null;
  if (p) move(p);
  const at = p || viewPoint();                         // au repos : le point où le trait commencera
  const erasing = state.tool === 'eraser';
  cursor.visible = !erasing;
  eraserCursor.visible = erasing;
  cursor.position.copy(at);
  eraserCursor.position.copy(at);
  cursor.material.color.set(state.color);
  cursor.scale.setScalar(Math.max(radius(), 0.003) * (p ? 1.2 : 1));
  updateGuides();
  showGhost(erasing ? null : at);
  // mode pièce : on vise avec le centre de l'écran (là où le trait commencera)
  if (!xrDraw && HOVER_TOOLS.includes(state.tool)) {
    const cam = renderer.xr.getCamera();
    cam.getWorldPosition(_o); cam.getWorldDirection(_d);
    const hit = pickAlong(_o.clone(), _d.clone(), false);
    updateHover(null, hit && hit.obj);
  } else updateHover(p);
  const text = xrHint(), h = $('hint');
  h.style.display = text ? 'block' : 'none';
  if (text && h.textContent !== text) h.textContent = text;
  renderer.render(scene, camera);
}

async function startRoom() {
  unlockAudio();
  document.documentElement.classList.add('xr');       // fond transparent avant d'ouvrir la caméra
  try {
    const session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local'],
      optionalFeatures: ['dom-overlay', 'hit-test', 'anchors'],
      domOverlay: { root: $('ui') },
    });
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    await renderer.xr.setSession(session);
    xrOn = true;
    applyDecor();                                     // mode pièce : on voit la vraie pièce, pas le décor
    $('start').remove();
    if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {});
    session.addEventListener('end', () => location.reload());
  } catch (e) {
    document.documentElement.classList.remove('xr');
    $('err').textContent = 'Mode pièce impossible : ' + e.message;
  }
}

// le bouton « Mode pièce » n'apparaît que si le téléphone sait le faire
async function checkRoom() {
  const btn = $('goRoom'), note = $('roomNote');
  if (!btn) return;
  const ok = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
  const vl = window.__vlaunch;
  if (ok) {
    btn.hidden = false; btn.textContent = 'Mode pièce'; btn.onclick = startRoom;
    note.textContent = 'Le dessin reste à sa place : tourne autour, pars et reviens.';
  } else if (vl && vl.launchRequired) {
    btn.hidden = false; btn.textContent = 'Ouvrir le mode pièce'; btn.onclick = () => window.VLaunch.launch();
    note.textContent = 'S\'ouvre dans Variant Launch (App Clip), sans installation.';
  } else {
    btn.hidden = true;
    note.textContent = 'Mode pièce : Android (Chrome) pour l\'instant, iPhone dès que la clé Variant Launch est ajoutée.';
  }
}
checkRoom();
addEventListener('vlaunch-ready', checkRoom);

// ---------- interface (inspirée de Tilt Brush) ----------

const icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[n].map(d => `<path d="${d}"/>`).join('')}</svg>`;

function togglePanel(open = !document.body.classList.contains('panel-open')) {
  document.body.classList.toggle('panel-open', open);
}
$('palBtn').onclick = () => togglePanel();
$('undoBtn').innerHTML = icon('undo');
$('redoBtn').innerHTML = icon('redo');
$('undoBtn').onclick = () => undo();
$('redoBtn').onclick = () => redo();

// onglets
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.dataset.page === b.dataset.tab));
  if (b.dataset.tab === 'color') drawPicker();
  if (b.dataset.tab === 'settings') renderSlots();
});

// pinceaux et formes
function toolButtons(list, el) {
  list.forEach(([v, l]) => {
    const b = document.createElement('button');
    b.className = 'tool';
    b.dataset.tool = v;
    b.innerHTML = icon(v) + l;
    b.onclick = () => { setTool(v); refresh(); togglePanel(false); };
    el.appendChild(b);
  });
}
toolButtons(DRAW_TOOLS, $('drawTools'));
toolButtons(SHAPE_TOOLS, $('shapeTools'));
// modèles de référence : posés en transparence à 1,5 m devant le téléphone, pour dessiner par-dessus
MODELS.forEach(([v, l]) => {
  const b = document.createElement('button');
  b.className = 'tool';
  b.innerHTML = icon(v) + l;
  b.onclick = () => {
    const cam = xrOn ? renderer.xr.getCamera() : camera;
    cam.updateMatrixWorld();
    const o = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()));
    d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
    const at = o.clone().addScaledVector(d.normalize(), 1.5);
    placeModel(v, at, o.y - 1.4, Math.atan2(o.x - at.x, o.z - at.z));   // téléphone tenu à ~1,4 m du sol
    togglePanel(false);
  };
  $('modelTools').appendChild(b);
});
$('solid').onclick = () => { state.wire = false; refresh(); };
$('wire').onclick = () => { state.wire = true; refresh(); };

// outils
let clearArmed = 0;
$('tUndo').innerHTML = icon('undo') + 'Annuler';
$('tRedo').innerHTML = icon('redo') + 'Rétablir';
$('tUndo').onclick = () => undo();
$('tRedo').onclick = () => redo();
$('tClear').onclick = () => {
  if (clearArmed && now() - clearArmed < 2500) { clearAll(); clearArmed = 0; }
  else { clearArmed = now(); setTimeout(refresh, 2600); }
  refresh();
};
$('tCenter').onclick = () => { recenter(); flashHint('Vue recentrée'); };
// symétrie : plan vertical devant le téléphone, face à lui (la gauche se reflète à droite)
$('tMirror').innerHTML = icon('mirror') + 'Symétrie';
$('tMirror').onclick = () => {
  const cam = xrOn ? renderer.xr.getCamera() : camera;
  cam.updateMatrixWorld();
  const o = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
  const d = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()));
  d.y = 0;
  if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
  d.normalize();
  setMirror(!mirror.on, o.addScaledVector(d, fingerDist), new THREE.Vector3(-d.z, 0, d.x));
  refresh();
  togglePanel(false);
};
// taille réelle : le dessin reprend sa taille et son orientation, ce qui est devant le téléphone y reste
$('tReal').innerHTML = icon('scale1') + 'Taille réelle';
$('tReal').onclick = () => {
  const cam = xrOn ? renderer.xr.getCamera() : camera;
  cam.updateMatrixWorld();
  const pivot = new THREE.Vector3(0, 0, -fingerDist).applyMatrix4(cam.matrixWorld);
  drawing.updateMatrixWorld();
  const local = drawing.worldToLocal(pivot.clone());
  drawing.scale.setScalar(1);
  drawing.quaternion.identity();
  drawing.position.copy(pivot).sub(local);
  flashHint('Taille réelle');
  togglePanel(false);
};
$('dist').oninput = e => { fingerDist = e.target.value / 100; $('distOut').textContent = `${e.target.value} cm`; };

// couleur : teinte + saturation / luminosité, comme une roue de peintre
let hsv = hexToHsv(state.color);
const recents = [];
function hexToHsv(hex) {
  const c = new THREE.Color(hex), r = c.r, g = c.g, b = c.b;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h * 60) + 360) % 360, s: mx ? d / mx : 0, v: mx };
}
function hsvToHex({ h, s, v }) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
function drawPicker() {
  const sv = $('sv').querySelector('canvas'), g = sv.getContext('2d');
  g.fillStyle = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  g.fillRect(0, 0, sv.width, sv.height);
  let gr = g.createLinearGradient(0, 0, sv.width, 0);
  gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, sv.width, sv.height);
  gr = g.createLinearGradient(0, 0, 0, sv.height);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, sv.width, sv.height);
  const hc = $('hue').querySelector('canvas'), hg = hc.getContext('2d');
  const hgr = hg.createLinearGradient(0, 0, hc.width, 0);
  for (let i = 0; i <= 6; i++) hgr.addColorStop(i / 6, `hsl(${i * 60},100%,50%)`);
  hg.fillStyle = hgr; hg.fillRect(0, 0, hc.width, hc.height);
  const sp = $('sv').querySelector('.pick'), hp2 = $('hue').querySelector('.pick');
  sp.style.left = hsv.s * 100 + '%'; sp.style.top = (1 - hsv.v) * 100 + '%';
  sp.style.background = state.color;
  hp2.style.left = hsv.h / 360 * 100 + '%';
  hp2.style.background = hsvToHex({ h: hsv.h, s: 1, v: 1 });
}
function setColor(hex, fromPicker = false) {
  state.color = hex;
  if (!fromPicker) hsv = hexToHsv(hex);
  drawPicker();
  refresh();
}
function remember(hex) {
  const i = recents.indexOf(hex);
  if (i >= 0) recents.splice(i, 1);
  recents.unshift(hex);
  recents.length = Math.min(recents.length, 8);
  refresh();
}
function dragOn(el, fn) {
  const at = e => { const r = el.getBoundingClientRect(); fn(THREE.MathUtils.clamp((e.clientX - r.left) / r.width, 0, 1), THREE.MathUtils.clamp((e.clientY - r.top) / r.height, 0, 1)); };
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); at(e); });
  el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) at(e); });
  el.addEventListener('pointerup', () => remember(state.color));
}
dragOn($('sv'), (x, y) => { hsv.s = x; hsv.v = 1 - y; setColor(hsvToHex(hsv), true); });
dragOn($('hue'), x => { hsv.h = x * 359.9; if (hsv.s < 0.05) hsv.s = 1; if (hsv.v < 0.05) hsv.v = 1; setColor(hsvToHex(hsv), true); });
function swatches(el, list) {
  el.innerHTML = '';
  list.forEach(c => {
    const b = document.createElement('button');
    b.style.background = c;
    b.classList.toggle('on', c.toLowerCase() === state.color.toLowerCase());
    b.onclick = () => { setColor(c); remember(c); };
    el.appendChild(b);
  });
}

// taille : curseur vertical continu (échelle douce, plus de précision sur les petits traits)
const sizeEl = $('size'), track = sizeEl.querySelector('.track');
const rToT = r => Math.log(r / R_MIN) / Math.log(R_MAX / R_MIN);
const tToR = t => R_MIN * Math.pow(R_MAX / R_MIN, t);
function setSize(e) {
  const r = track.getBoundingClientRect();
  state.r = tToR(THREE.MathUtils.clamp(1 - (e.clientY - r.top) / r.height, 0, 1));
  refresh();
}
sizeEl.addEventListener('pointerdown', e => { sizeEl.setPointerCapture(e.pointerId); setSize(e); });
sizeEl.addEventListener('pointermove', e => { if (sizeEl.hasPointerCapture(e.pointerId)) setSize(e); });

function refresh() {
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === state.tool));
  $('solid').classList.toggle('on', !state.wire);
  $('wire').classList.toggle('on', state.wire);
  $('tMirror').classList.toggle('on', mirror.on);
  $('tClear').innerHTML = icon('trash') + (clearArmed && now() - clearArmed < 2500 ? 'Sûr ?' : 'Vider');
  $('tClear').classList.toggle('danger', !!clearArmed && now() - clearArmed < 2500);
  $('palIcon').innerHTML = icon(state.tool);
  document.documentElement.style.setProperty('--c', state.color);
  const t = rToT(radius());
  sizeEl.querySelector('.fill').style.height = t * 100 + '%';
  sizeEl.querySelector('.knob').style.top = (1 - t) * 100 + '%';
  const px = 6 + t * 18;
  Object.assign(sizeEl.querySelector('.dot').style, { width: px + 'px', height: px + 'px' });
  swatches($('presets'), COLORS);
  swatches($('recents'), recents);
  $('recentsLabel').style.display = recents.length ? '' : 'none';
}
refresh();

// ---------- démarrage : caméra arrière + gyroscope (iPhone : il faut une autorisation) ----------

$('go').onclick = async () => {
  unlockAudio();                                       // le toucher de départ autorise le son
  const err = $('err');
  err.textContent = '';
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
      await DeviceOrientationEvent.requestPermission().catch(() => {});
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    video.srcObject = stream;
    await video.play();
  } catch (e) {
    err.textContent = isSecureContext
      ? 'Caméra refusée ou indisponible : autorise-la dans les réglages du navigateur.'
      : 'La caméra exige une adresse https.';
    return;
  }
  layout();
  $('start').remove();
  if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {});
  initHands();
};

// ---------- réglages : son, lumière, affichage, sauvegardes ----------

addEventListener('pointerdown', unlockAudio, { once: true });
$('ui').addEventListener('click', e => { if (e.target.closest('button') && !e.target.closest('.slot')) sfx('click'); });

// curseur lié à un réglage : valeur affichée à côté, enregistrée tout de suite
function bindRange(id, key, toVal, fromVal, fmt) {
  const el = $(id), out = el.parentElement.querySelector('output');
  el.value = fromVal(settings[key]);
  out.textContent = fmt(settings[key]);
  el.oninput = () => { setSetting(key, toVal(+el.value)); out.textContent = fmt(settings[key]); };
}
bindRange('sVolume', 'volume', v => v / 100, v => v * 100, v => v > 0 ? Math.round(v * 100) + ' %' : 'Coupé');
$('sVolume').onchange = () => sfx('pop');                 // on entend le volume choisi
bindRange('sLight', 'light', v => v / 100, v => v * 100, v => Math.round(v * 100) + ' %');
bindRange('sAmbient', 'ambient', v => v / 100, v => v * 100, v => Math.round(v * 100) + ' %');
bindRange('sSun', 'sun', v => v, v => v, v => Math.round(v) + '°');

// interrupteurs : bouton -> réglage
const TOGGLES = { tHints: 'hints', tAuto: 'autosave', tHaptics: 'haptics', tCollide: 'collision', tGravity: 'gravity', tSnap: 'snap' };
function refreshToggles() { Object.entries(TOGGLES).forEach(([id, k]) => $(id).classList.toggle('on', !!settings[k])); }
Object.entries(TOGGLES).forEach(([id, k]) => { $(id).onclick = () => { setSetting(k, !settings[k]); refreshToggles(); }; });
refreshToggles();

// confirmation : un premier toucher arme le bouton (« Sûr ? »), le second agit
function confirmFirst(btn, needed) {
  if (!needed || (btn.dataset.armed && now() - btn.dataset.armed < 2500)) return true;
  btn.dataset.armed = now();
  btn.textContent = 'Sûr ?';
  btn.classList.add('danger');
  setTimeout(renderSlots, 2600);
  return false;
}
function renderSlots() {
  const box = $('slots');
  box.innerHTML = '';
  for (let i = 1; i <= SLOTS; i++) {
    const info = slotInfo(i), row = document.createElement('div');
    row.className = 'slot';
    row.innerHTML = `<b>${i}</b><span class="${info.empty ? 'empty' : ''}">${info.text}</span>`;
    const save = document.createElement('button'), load = document.createElement('button');
    save.className = load.className = 'pill';
    save.textContent = 'Sauver';
    load.textContent = 'Charger';
    load.disabled = info.empty;
    save.onclick = () => { if (confirmFirst(save, !info.empty) && saveSlot(i)) renderSlots(); };
    load.onclick = async () => { if (confirmFirst(load, drawing.children.length > 0) && await loadSlot(i)) togglePanel(false); };
    row.append(save, load);
    box.appendChild(row);
  }
}
$('tExport').innerHTML = icon('export') + 'Exporter';
$('tImport').innerHTML = icon('load') + 'Ouvrir';
$('tExport').onclick = () => exportFile();
$('tImport').onclick = () => $('importFile').click();
$('importFile').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f && await importFile(f)) togglePanel(false);
};

// reprise du dessin précédent (sauvegarde auto), si le réglage est activé
resumeAuto();

// ---------- décor : un panorama 360° à la place de l'image de la caméra ----------
// Le gyroscope fait toujours tourner la vue : on regarde autour de soi dans le décor. En mode pièce, la vraie pièce reste.
let decorShown = 'none';
async function applyDecor() {
  const key = xrOn ? 'none' : settings.decor;
  if (key === decorShown) return;
  decorShown = key;
  video.style.visibility = key === 'none' ? '' : 'hidden';    // la vidéo continue (détection des mains), on ne la voit plus
  if (key === 'none') { scene.background = null; return; }
  try {
    const tex = await loadDecor(key);
    if (decorShown === key) scene.background = tex;
  } catch { /* décor introuvable : message déjà affiché */ }
}
function renderDecors() {
  const box = $('decors');
  box.innerHTML = '';
  DECORS.forEach(d => {
    const b = document.createElement('button');
    b.className = 'decor' + (settings.decor === d.key ? ' on' : '');
    b.innerHTML = `<span>${d.name}</span>`;
    decorThumb(d.key).then(c => { if (c) b.style.backgroundImage = `url(${c.toDataURL('image/jpeg', 0.8)})`; }).catch(() => {});
    b.onclick = () => { setSetting('decor', d.key); applyDecor(); renderDecors(); };
    box.appendChild(b);
  });
}
renderDecors();
applyDecor();
