// Main Levée • version ordinateur : dessin 3D à la main (MediaPipe HandLandmarker + p5.js WEBGL, moteur commun moteur.js)
//
// On se promène dans un grand espace noir (sol quadrillé quasi infini) avec une caméra libre.
// Une seule main à l'image : elle dessine (n'importe laquelle) :
//   pincer pouce + index      -> utiliser l'outil
//   V tenu immobile (index + majeur) -> ouvrir / fermer la palette
//   palette ouverte : le rond suit la main, pincer = cliquer, pincer la barre du haut = déplacer la palette,
//                     pincer une glissière et bouger = régler, pincer le fond de la palette et tirer = faire défiler
//   poing bien fermé 1,2 s    -> tout effacer
// Deux mains à l'image : on navigue. Une main à plat (la droite par défaut, inversable dans Réglages), l'autre :
//   poing fermé + bouger      -> se déplacer (comme un joystick : plus on s'éloigne du point de départ, plus on va vite ;
//                                gauche / droite, haut / bas, et main vers l'écran = avancer, vers soi = reculer)
//   main ouverte + bouger     -> tourner la tête (regarder à gauche, à droite, en haut, en bas)
// N'importe quelle main : index + majeur tendus, glisser vite vers la gauche -> annuler, vers la droite -> rétablir
// Téléphone (?ordi) : caméra frontale, téléphone posé face à toi. Au doigt : 1 doigt = regarder autour,
//   2 doigts = avancer / reculer et se décaler, tap à 2 doigts = annuler, tap à 3 doigts = rétablir.
// Secours clavier / souris : flèches = se déplacer, glisser = regarder, molette = avancer / reculer,
//   M palette, C effacer, Z annuler, Y rétablir, 0 revenir au départ, T thème suivant, E ambiance suivante,
//   R tourner l'objet à poser.
// Banc d'essai des gestes : touche B (ou ?banc), L lumière, X effacer : taux de réussite de chaque geste.
// Palette, onglets Objets (maison, lit, pot de fleur… tout faits : objets.js), Matières, Ambiance et Thème (studio.js).
(() => {
  'use strict';
  const { V, state, SIZES, COLORS, BRUSH_TOOLS, EDIT_TOOLS, SHAPE_TOOLS, MODELS, PICK_TOOLS, iconSVG: icon } = ML;

  const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  const MOBILE = matchMedia('(pointer: coarse)').matches;
  const FOV = 50 * Math.PI / 180, FAR = 250;
  const START = { p: [0, 1.5, 3.2], yaw: 0, pitch: 0.12 };
  const REACH = 1.6;                        // distance d'écriture par défaut (mètres) ; réglable : palette (Distance) ou touches + / -
  const REACH_MIN = 0.5, REACH_MAX = 6;
  state.reach = Math.min(REACH_MAX, Math.max(REACH_MIN, +localStorage.getItem('ml-reach') || REACH));
  const SWIPE_MS = 450, SWIPE_DIST = 1.1;   // glissé : plus d'une taille de paume en moins de 450 ms
  const MOVE_SPEED = 7, MAX_SPEED = 3.5;    // joystick du poing : m/s par unité d'écart, vitesse max

  let video, landmarker, lastT = -1, testHands = null, testLabels = null;
  let hands = [], labels = [];
  let swipes = [null, null];        // glissé à deux doigts, une mémoire par main (0 = dessin, 1 = navigation)
  // caméra libre : position, cap (yaw) et inclinaison (pitch > 0 = regarde vers le bas), avec cibles lissées
  let camP = START.p.slice(), tCamP = START.p.slice(), yaw = START.yaw, tYaw = START.yaw, pitch = START.pitch, tPitch = START.pitch;
  let drawSide = localStorage.getItem('ml-main') === 'left' ? 'left' : 'right';
  let cur = null;             // curseur lissé : x, y écran + profondeur (mètres devant la caméra)
  let screenPt = null;        // position 2D lissée à l'écran (pour la palette)
  let pinching = false, blocked = false, lastPinchT = -1e9;
  let twoHand = null, joy = null, look = null, navHint = '';
  let fistStart = 0;
  let peaceStart = 0, peaceFired = false, peaceAt = null;
  let pickOff = null;         // outil qui vise un dessin : décalage entre le curseur et le dessin attrapé
  let menuOpen = false, clearArmed = 0;
  let panelDrag = null, sliderDrag = null, scrollDrag = null;
  let custom = null;          // outils de l'ordinateur hors moteur : Matière (paint) et Poser (place)
  let ghost = null;           // aperçu de l'objet à poser
  let hud, dot, chip, hintEl, panel, statusMsg = 'Chargement du modèle…';

  function setup() {
    if (MOBILE) pixelDensity(1);                    // téléphone : on ménage le GPU pour MediaPipe
    const cnv = createCanvas(windowWidth, windowHeight, WEBGL);
    ML.setLabelScale(1.6);                          // vu de plus loin qu'au casque : étiquettes plus grandes
    setupTouch(cnv.elt);
    hud = document.getElementById('hud');
    dot = document.getElementById('dot');
    chip = document.getElementById('chip');
    hintEl = document.getElementById('hint');
    panel = document.getElementById('menu');
    chip.onclick = () => toggleMenu();
    applySide();
    bindUI({ panel, get menuOpen() { return menuOpen; }, pressButton, refreshMenu });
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

  // ---------- caméra libre ----------

  function camBasis() {
    const f = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const z = V.mul(f, -1), x = V.norm(V.cross([0, 1, 0], z)), y = V.cross(z, x);
    return { p: camP, x, y, z, f };
  }
  // directions à plat (pour marcher sans monter ni descendre)
  const flatFwd = a => [-Math.sin(a), 0, -Math.cos(a)];
  const flatRight = a => [Math.cos(a), 0, -Math.sin(a)];
  function moveCam(right, up, fwd) {
    tCamP = V.add(V.add(V.addS(tCamP, flatRight(tYaw), right), [0, up, 0]), V.mul(flatFwd(tYaw), fwd));
    tCamP[1] = Math.max(0.15, tCamP[1]);                  // jamais sous le sol
  }
  // rayon de la caméra à travers un point de l'écran (pixels)
  function screenRay(sx, sy) {
    const b = camBasis(), t = Math.tan(FOV / 2);
    const nx = (2 * sx / width - 1) * t * width / height, ny = (1 - 2 * sy / height) * t;
    const d = V.norm(V.add(V.add(V.mul(b.x, nx), V.mul(b.y, ny)), V.mul(b.z, -1)));
    return { o: b.p, d, cos: -V.dot(d, b.z) };
  }
  // point du monde sous l'écran (sx, sy), à `depth` mètres devant la caméra
  function screenToWorld(sx, sy, depth) {
    const r = screenRay(sx, sy);
    return V.addS(r.o, r.d, depth / r.cos);
  }

  // ---------- palette (HTML, pilotée au curseur de la main) ----------

  const OPACITIES = [[1, '100 %'], [0.6, '60 %'], [0.3, '30 %']];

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
    let g = group('Pinceaux', 'grid');
    BRUSH_TOOLS.forEach(([v, l]) => btn(g, 'tool', v, icon(v) + l));
    g = group('Outils', 'grid');
    EDIT_TOOLS.forEach(([v, l]) => btn(g, 'tool', v, icon(v) + l));
    btn(g, 'tool', 'paint', icon('paint') + 'Matière');
    g = group('Formes', 'grid');
    SHAPE_TOOLS.forEach(([v, l]) => btn(g, 'tool', v, icon(v) + l));
    g = group('Modèles <span>transparents, dessine par-dessus</span>', 'grid');
    MODELS.forEach(([v, l]) => btn(g, 'model', v, icon(v) + l));
    g = group('Couleur');
    COLORS.forEach(c => btn(g, 'color', c, ''));
    g = group('Trait <span>épaisseur • formes • opacité</span>', 'line');
    Object.entries(SIZES).forEach(([k, r]) => btn(g, 'size', k, `<i style="width:${Math.round(r * 1000) + 4}px;height:${Math.round(r * 1000) + 4}px"></i>`));
    btn(g, 'wire', '', 'Plein');
    OPACITIES.forEach(([v, l]) => btn(g, 'alpha', v, l));
    g = group('Actions <span>2 doigts : ← annuler, → rétablir</span>', 'actions');
    btn(g, 'undo', '', icon('undo') + 'Annuler');
    btn(g, 'redo', '', icon('redo') + 'Rétablir');
    btn(g, 'export', '', icon('export') + 'Exporter');
    btn(g, 'clear', '', icon('trash') + 'Vider');
    g = group('Distance d\'écriture <span>près ou loin de toi • touches + / -</span>', 'wide');
    slider(g, 'pen.reach');
    g = group('Réglages <span>à deux mains : celle-ci à plat, l\'autre déplace</span>', 'actions');
    btn(g, 'hand', '', '');
    buildStudio(group, btn);                        // onglets Objets, Matières, Ambiance, Thème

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

  // la palette et la pastille d'outil vont du côté de la main qui dessine
  function applySide() {
    document.body.classList.toggle('menu-droite', drawSide === 'right');
    panel.style.left = panel.style.top = panel.style.right = '';
  }

  function movePanel(x, y) {
    const r = panel.getBoundingClientRect();
    panel.style.right = 'auto';
    panel.style.left = constrain(x - panelDrag.dx, 8, innerWidth - r.width - 8) + 'px';
    panel.style.top = constrain(y - panelDrag.dy, 8, innerHeight - r.height - 8) + 'px';
  }

  function refreshMenu() {
    if (clearArmed && millis() - clearArmed > 2500) clearArmed = 0;
    document.querySelectorAll('#menu button').forEach(b => {
      const { kind, val } = b.dataset;
      const on = (kind === 'tool' && state.tool === val) || (kind === 'color' && state.color === val)
        || (kind === 'size' && state.size === val && !state.r) || (kind === 'alpha' && Number(val) === state.opacity);
      b.classList.toggle('on', on);
      if (kind === 'wire') b.textContent = state.wire ? 'Fil de fer' : 'Plein';
      if (kind === 'clear') { b.innerHTML = icon('trash') + (clearArmed ? 'Sûr ?' : 'Vider'); b.classList.toggle('danger', !!clearArmed); }
      if (kind === 'hand') b.textContent = `Main principale : ${drawSide === 'right' ? 'droite' : 'gauche'}`;
    });
    refreshStudio();
    const label = state.tool === 'place' ? OBJ[state.preset].ico + ' ' + OBJ[state.preset].name
      : state.tool === 'paint' ? 'Matière' : ML.toolLabel(state.tool);
    const sw = state.mat && state.mat !== 'uni' ? `url(${matThumb(state.mat, state.tint ? state.color : null)}) center/cover` : state.color;
    chip.innerHTML = `<span class="ic">${icon(state.tool)}</span>${label}` +
      `<span class="sw" style="background:${sw}"></span>${state.size}<kbd>V</kbd>`;
  }

  function toggleMenu(open = !menuOpen) {
    menuOpen = open;
    ML.end();
    endCustom();
    pinching = blocked = false;
    clearArmed = 0;
    panelDrag = sliderDrag = scrollDrag = null;
    panel.classList.toggle('open', menuOpen);
    refreshMenu();
  }

  function pressButton(kind, val) {
    if (kind !== 'clear') clearArmed = 0;
    if (studioPress(kind, val)) return;              // onglets Objets, Matières, Ambiance, Thème (studio.js)
    if (kind === 'tool') { ML.setTool(val); toggleMenu(false); }   // choisir un outil referme la palette
    if (kind === 'model') {
      // posé au sol, 2 m devant soi, tourné vers soi
      const at = V.addS([camP[0], 0, camP[2]], flatFwd(yaw), 2);
      ML.placeModel(val, at, 0, Math.atan2(camP[0] - at[0], camP[2] - at[2]));
      toggleMenu(false);
    }
    if (kind === 'color') state.color = val;
    if (kind === 'size') { state.size = val; state.r = null; }
    if (kind === 'alpha') state.opacity = Number(val);
    if (kind === 'wire') state.wire = !state.wire;
    if (kind === 'undo') ML.undo();
    if (kind === 'redo') ML.redo();
    if (kind === 'export') ML.exportOBJ();
    if (kind === 'close') toggleMenu(false);
    if (kind === 'hand') {
      drawSide = drawSide === 'right' ? 'left' : 'right';
      localStorage.setItem('ml-main', drawSide);
      applySide();
      ML.flash(`Tu dessines avec la main ${drawSide === 'right' ? 'droite' : 'gauche'}`);
    }
    if (kind === 'clear') {
      if (clearArmed) { ML.clearAll(); clearArmed = 0; }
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
    if (testHands) { hands = testHands; labels = testLabels || []; return; }
    const v = video.elt;
    if (!landmarker || v.readyState < 2) return;
    const t = performance.now();
    if (t <= lastT) return;
    lastT = t;
    const r = landmarker.detectForVideo(v, t);
    hands = r.landmarks || [];
    labels = (r.handedness || r.handednesses || []).map(c => c && c[0] ? c[0].categoryName : '');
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

  // qui dessine, qui navigue : avec deux mains, la position à l'image (la webcam n'est pas en miroir :
  // ta main droite est à gauche de l'image brute) ; avec une seule, l'étiquette de MediaPipe
  // (calculée pour une image en miroir, donc inversée ici : « Left » = ta main droite)
  // Une seule main à l'image : c'est toujours elle qui dessine (plus d'erreur de main possible).
  // Deux mains : on navigue. La position à l'image dit qui est qui (webcam pas en miroir : ta main droite est à gauche
  // de l'image brute). La main qui dessine (droite par défaut) se pose à plat, l'autre déplace la caméra.
  // Palette ouverte ou trait en cours : la main qui dessine garde la main, l'autre est ignorée.
  function roles(list) {
    if (!list.length) return { main: null, nav: null, anchor: null };
    if (list.length === 1) return { main: list[0], nav: null, anchor: null };
    const s = list.slice().sort((a, b) => a.h[0].x - b.h[0].x);
    const drawH = drawSide === 'right' ? s[0] : s[1], other = drawSide === 'right' ? s[1] : s[0];
    if (menuOpen || pinching) return { main: drawH, nav: null, anchor: null };
    return { main: null, nav: other, anchor: drawH };
  }

  // point de pincement en pixels écran
  function pinchScreen(c) {
    const rp = remap({ x: (c.h[4].x + c.h[8].x) / 2, y: (c.h[4].y + c.h[8].y) / 2 });
    return { x: (1 - rp.x) * width, y: rp.y * height };
  }

  // point 3D du curseur : sous le point de pincement, plus ou moins loin selon la taille de la main
  function cursorWorld(extra = 0) {
    return cur ? screenToWorld(cur.x, cur.y, cur.z + extra) : null;
  }

  // ---------- logique des gestes ----------

  // filtre One Euro (Casiez et al.) : coupure qui monte avec la vitesse
  function oneEuro(minCut, beta) {
    let x = null, dx = 0, t0 = 0;
    const a = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    const f = (v, t) => {
      if (x === null) { x = v; t0 = t; return v; }
      const dt = Math.max(1e-3, t - t0); t0 = t;
      dx += a(1, dt) * ((v - x) / dt - dx);
      x += a(minCut + beta * Math.abs(dx), dt) * (v - x);
      return x;
    };
    f.reset = () => { x = null; dx = 0; };
    return f;
  }
  const fX = oneEuro(1.2, 0.006), fY = oneEuro(1.2, 0.006), fZ = oneEuro(0.6, 0.4);

  function resetHand(main, nav) {
    if (!main) {
      fX.reset(); fY.reset(); fZ.reset();
      ML.end();
      cur = screenPt = pickOff = null;
      swipes[0] = null;
      if (panelDrag && !panelDrag.mouse) panelDrag = null;
      sliderDrag = scrollDrag = null;
      endCustom();
      pinching = blocked = peaceFired = false;
      fistStart = peaceStart = 0;
    }
    if (!nav) { joy = look = null; swipes[1] = null; }
    if (!main || !nav) twoHand = null;
  }

  function updateGestures(dt) {
    const list = hands.map((h, i) => ({ ...classify(h), label: labels[i] || '' }));
    const { main, nav, anchor } = roles(list);
    resetHand(main, nav);
    navHint = '';
    if (!main && !nav) return 'aucune main';

    // annuler / rétablir : index + majeur tendus (pouce écarté), la main glisse vite vers la gauche ou la droite
    [main, nav].forEach((c, i) => {
      if (!c) return;
      if (!c.peace || c.pinch < 0.45 || (i === 0 && pinching)) { swipes[i] = null; return; }
      const x = (1 - c.h[9].x) * aspect(), t = millis(), s = swipes[i];   // x vers ta droite
      if (!s) { swipes[i] = { x0: x, t0: t, done: false }; return; }
      if (s.done) return;
      if (t - s.t0 > SWIPE_MS) { s.x0 = x; s.t0 = t; return; }          // trop lent : ce n'est pas un glissé
      const dx = (x - s.x0) / c.scale;
      if (Math.abs(dx) > SWIPE_DIST) {
        s.done = true;
        if (i === 0) peaceFired = true;                                   // un glissé n'ouvre jamais la palette
        if (!ML.action && !twoHand) { if (dx < 0) ML.undo(); else ML.redo(); }
      }
    });

    // ----- main qui navigue : poing = se déplacer, main ouverte = tourner la tête -----
    let navState = '';
    const flat = anchor && anchor.palm;                                    // l'autre main posée à plat : on peut naviguer
    if (nav && !flat) { joy = null; look = null; navHint = 'Pose une main à plat, l\'autre déplace'; }
    if (nav && flat && !menuOpen) {
      const p = { x: (1 - nav.h[9].x) * aspect(), y: nav.h[9].y };      // repère écran : x vers ta droite
      if (nav.fist) {
        look = null;
        if (!joy) joy = { x: p.x, y: p.y, s: nav.scale };
        // écart au point où le poing s'est fermé = vitesse (zone morte pour pouvoir tenir sans bouger)
        const dead = (v, z) => Math.sign(v) * Math.max(0, Math.abs(v) - z);
        const sp = v => constrain(v * MOVE_SPEED, -MAX_SPEED, MAX_SPEED) * dt;
        moveCam(sp(dead(p.x - joy.x, 0.04)), sp(-dead(p.y - joy.y, 0.04)), sp(dead(nav.scale / joy.s - 1, 0.1) * 0.8));
        navState = 'move';
      } else {
        joy = null;
        if (nav.palm) {
          // position lissée ; la vue ne tourne qu'une fois la main sortie d'une petite zone morte (une main qui tremble ne fait rien)
          if (!look) look = { x: p.x, y: p.y, ax: p.x, ay: p.y, on: false, still: 0 };
          const nx = lerp(look.x, p.x, 0.35), ny = lerp(look.y, p.y, 0.35);
          if (!look.on && Math.hypot(nx - look.ax, ny - look.ay) > 0.035) look.on = true;
          if (look.on) {
            tYaw -= (nx - look.x) * PI * 1.6;
            tPitch = constrain(tPitch + (ny - look.y) * PI * 1.6, -1.35, 1.35);
            look.still = Math.hypot(nx - look.x, ny - look.y) < 0.0015 ? look.still + dt : 0;
            if (look.still > 0.3) { look.on = false; look.ax = nx; look.ay = ny; }   // main arrêtée : zone morte à nouveau
          }
          look.x = nx; look.y = ny;
          navState = look.on ? 'look' : '';
        } else look = null;
      }
      navHint = navState === 'move' ? 'Déplacement : éloigne le poing pour aller plus vite'
        : navState === 'look' ? 'Regarde autour' : 'Poing = se déplacer, main ouverte = tourner';
    }
    if (!main) {
      if (navState === 'move') return 'déplacement';
      if (navState === 'look') return 'regarder autour';
      return nav ? (flat ? 'deux mains : navigation' : 'deux mains : une à plat') : 'aucune main';
    }

    // palette : V tenu immobile 0,5 s pour ouvrir / fermer
    if (main.peace) {
      const at = { x: main.h[9].x * aspect(), y: main.h[9].y };
      if (!peaceStart || Math.hypot(at.x - peaceAt.x, at.y - peaceAt.y) > main.scale * 0.35) { peaceStart = millis(); peaceAt = at; }
      if (!peaceFired && millis() - peaceStart > 500) { toggleMenu(); peaceFired = true; }
    } else {
      peaceStart = 0;
      peaceFired = false;
    }

    // curseur au point de pincement de la main qui dessine ; profondeur d'après la taille de la main
    const sp = pinchScreen(main);
    // la main qui s'approche de la webcam avance un peu le trait (± 0,5 m, proportionnel à la distance choisie)
    const depth = state.reach * (1 - map(main.scale, 0.12, 0.32, -0.3, 0.3, true));
    // filtre « One Euro » : lisse fort quand la main va lentement (plus de tremblement), suit vite quand elle accélère
    const tNow = millis() / 1000;
    if (!cur) cur = { x: sp.x, y: sp.y, z: depth };
    cur.x = fX(sp.x, tNow);
    cur.y = fY(sp.y, tNow);
    cur.z = fZ(depth, tNow);
    screenPt = screenPt ? { x: lerp(screenPt.x, sp.x, 0.4), y: lerp(screenPt.y, sp.y, 0.4) } : sp;

    // pincement avec hystérésis
    const was = pinching;
    if (!pinching && main.pinch < 0.3 && !main.fist && !main.peace) pinching = true;
    else if (pinching && main.pinch > 0.45) pinching = false;   // doigts serrés fort = toujours un pincement, pas un poing
    if (pinching) lastPinchT = millis();

    twoHand = null;

    // effacer : poing bien fermé et tenu, jamais pendant ou juste après un pincement
    const fistOk = main.fist && !pinching && !menuOpen && !twoHand && millis() - lastPinchT > 500;
    if (fistOk) {
      if (!fistStart) fistStart = millis();
      if (millis() - fistStart > 1200) { ML.clearAll(); fistStart = 0; }
    } else {
      fistStart = 0;
    }

    // pincement de la main qui dessine : bouton, barre de la palette ou outil
    const overBtn = buttonAt(screenPt);
    const overGrip = !overBtn && gripAt(screenPt);
    const overSlider = !overBtn && !overGrip ? sliderAt(screenPt) : null;
    if (pinching && !was) {
      blocked = menuOpen;   // palette ouverte : pincer = cliquer, jamais dessiner
      if (overBtn) { if (!overBtn.disabled) pressButton(overBtn.dataset.kind, overBtn.dataset.val); }
      else if (overGrip) {
        const r = panel.getBoundingClientRect();
        panelDrag = { dx: screenPt.x - r.left, dy: screenPt.y - r.top };
      } else if (overSlider) { sliderDrag = overSlider; sliderFrom(overSlider, screenPt.x); }   // pincer une glissière puis glisser
      else if (inPanel(screenPt)) scrollDrag = { y0: screenPt.y, top0: panel.scrollTop };      // pincer le fond et tirer = défiler
      else if (!blocked) startTool();
    } else if (pinching && sliderDrag) sliderFrom(sliderDrag, screenPt.x);
    else if (pinching && scrollDrag) panel.scrollTop = scrollDrag.top0 - (screenPt.y - scrollDrag.y0) * 1.5;
    else if (pinching && panelDrag && !panelDrag.mouse) movePanel(screenPt.x, screenPt.y);
    else if (pinching && !blocked) moveTool();
    else if (!pinching && was) {
      if (panelDrag && !panelDrag.mouse) panelDrag = null;
      sliderDrag = scrollDrag = null;
      ML.end();
      endCustom();
      pickOff = null;
    }

    document.querySelectorAll('#menu button.hover, #menu .slider.hover').forEach(b => b.classList.remove('hover'));
    if (overBtn) overBtn.classList.add('hover');
    if (sliderDrag || overSlider) (sliderDrag || overSlider).classList.add('hover');
    panel.classList.toggle('scroll', !!scrollDrag);
    panel.querySelector('header').classList.toggle('hover', overGrip || !!panelDrag);
    if (clearArmed) refreshMenu();

    if (menuOpen) return scrollDrag ? 'défilement' : sliderDrag ? 'réglage' : panelDrag ? 'déplacement de la palette' : pinching ? 'clic' : 'palette ouverte';
    if (twoHand) return 'avancer / reculer';
    if (navState === 'move') return 'déplacement';
    if (navState === 'look') return 'regarder autour';
    if (main.peace) return 'V (palette…)';
    if (fistStart) return 'poing (effacer)';
    if (pinching) return 'outil actif';
    return 'main détectée';
  }

  // outils qui visent un dessin (déplacer, pipette, dupliquer, gomme) : on prend ce qui est sous le curseur à l'écran,
  // à n'importe quelle profondeur, et la main garde le contrôle de la distance
  function aimed() {
    const r = screenRay(cur.x, cur.y);
    return ML.pickRay(r.o, r.d, 12);
  }
  // ----- outils de l'ordinateur : Matière (repeindre un dessin ou la pièce visée d'un objet) et Poser (objets.js) -----

  const matOf = o => ({ color: o.color, mat: o.mat || 'uni', tint: !!o.tint, shine: o.shine ?? null });
  function paintAimed() {
    const hit = aimed();
    if (!hit) return;
    const o = hit.obj;
    let target = o;
    if (o.kind === 'object') {
      const r = screenRay(cur.x, cur.y);
      target = partAt(o, inObject(o, ML.toLocal(V.addS(r.o, r.d, hit.dist))), 0.03 / o.sc);   // seulement la pièce visée
    }
    if (!target || o.kind === 'model' || custom.done.has(target)) return;
    custom.done.add(target);
    const from = matOf(target), to = matOf(state);
    if (JSON.stringify(from) === JSON.stringify(to)) return;
    Object.assign(target, to);
    ML.record({ type: 'set', obj: target, from, to });
  }
// point de pose : sous le curseur, l'objet tombe sur le sol ou sur le dessus d'un objet ou d'un bloc
  // (un pot sur une table) ; la surface la plus haute qui reste sous la main
  function placeAt() {
    const p = ML.toLocal(cursorWorld());
    p[1] = surfaceUnder(p);
    return p;
  }
  function surfaceUnder(p) {
    let top = 0;
    for (const it of ML.items) {
      let t = null;
      if (it.kind === 'object') {
        if (!it.bounds) it.bounds = objBounds(it.parts);
        const q = inObject(it, p), { lo, hi } = it.bounds;
        if (q[0] > lo[0] && q[0] < hi[0] && q[2] > lo[2] && q[2] < hi[2]) t = it.pos[1] + hi[1] * it.sc;
      } else if (it.kind === 'cube' || it.kind === 'plane') {
        if (Math.abs(p[0] - it.pos[0]) < it.size[0] / 2 && Math.abs(p[2] - it.pos[2]) < it.size[2] / 2) t = it.pos[1] + it.size[1] / 2;
      } else if (it.kind === 'cylinder') {
        if (Math.hypot(p[0] - it.pos[0], p[2] - it.pos[2]) < it.size[0]) t = it.pos[1] + it.size[1] / 2;
      }
      if (t !== null && t <= p[1] + 0.05 && t > top) top = t;
    }
    return top;
  }
  function startCustom(t) {
    if (t === 'paint') {
      custom = { tool: t, done: new Set() };
      paintAimed();
      if (!custom.done.size) ML.flash('Vise un dessin pour lui donner la matière');
    } else {
      const it = makeObject(state.preset, placeAt(), state.objScale, state.objRot);
      ML.items.push(it);
      custom = { tool: t, it, x0: cur.x, yaw0: it.yaw };
    }
  }
  function moveCustom() {
    if (!custom) return;
    if (custom.tool === 'paint') paintAimed();
    else {                                   // garder pincé et glisser de côté = tourner l'objet (crans de 15°)
      const step = PI / 12;
      custom.it.yaw = Math.round((custom.yaw0 - (cur.x - custom.x0) * 0.008) / step) * step;
    }
  }
  function endCustom() {
    if (custom && custom.tool === 'place') ML.record({ type: 'add', objs: [custom.it] });
    custom = null;
  }

  function startTool() {
    const t = state.tool;
    if (t === 'paint' || t === 'place') { startCustom(t); return; }
    let pick = null;
    pickOff = 0;
    if (PICK_TOOLS.includes(t) || t === 'eraser') {
      const hit = aimed();
      if (hit) { pick = hit.obj; pickOff = hit.dist * screenRay(cur.x, cur.y).cos - cur.z; }
    }
    ML.begin(cursorWorld(pickOff), pick);
  }
  function moveTool() {
    if (custom) { moveCustom(); return; }
    const pick = state.tool === 'eraser' ? (aimed() || {}).obj || null : null;
    ML.move(cursorWorld(pickOff || 0), pick);
  }

  // petite consigne à côté du curseur : dit quoi faire maintenant
  function hintText() {
    const f = ML.flashMsg();
    if (f) return f;
    if (fistStart) return `Poing tenu : effacement ${Math.min(100, Math.round((millis() - fistStart) / 12))} %`;
    if (twoHand) return 'Écarte pour avancer, rapproche pour reculer';
    if (navHint) return navHint;
    if (state.tool === 'place') return custom ? 'Glisse de côté pour tourner, relâche pour poser'
      : 'Pince pour poser : ' + OBJ[state.preset].name.toLowerCase() + ' (au sol, ou sur un meuble)';
    if (state.tool === 'paint') return custom ? 'Passe sur d\'autres dessins pour les peindre aussi' : 'Pince un dessin pour lui donner la matière';
    return ML.toolHint();
  }

  // ---------- rendu ----------

  // ---------- banc d'essai des gestes (retour de Cédric) ----------
  // Touche B (ou ?banc dans l'adresse) : l'app demande 20 fois chaque geste dans le désordre, regarde 1 s ce
  // qu'elle reconnaît, puis affiche le taux de réussite et les confusions. Touche L : changer la lumière notée
  // (jour, lampe, pénombre), chaque lumière a ses propres résultats. Touche X : effacer ceux de la lumière en cours.
  // Les résultats restent dans le navigateur (localStorage) et rapport() les écrit aussi dans la console.
  // Pendant le banc, les gestes ne déclenchent rien (le poing n'efface pas le dessin).
  const BANC_GESTES = ['pincement', 'V', 'poing'], BANC_N = 20, LUMIERES = ['jour', 'lampe', 'pénombre'];
  const BANC_PREP = 1600, BANC_MESURE = 1000, BANC_RETOUR = 600;   // ms : se mettre en place, mesurer, afficher le résultat
  const essaisParLumiere = JSON.parse(localStorage.getItem('ml-banc') || '{}');
  let lumiere = LUMIERES[0];
  let essais = essaisParLumiere[lumiere] ??= {};    // essais['pincement'] = { ok, total, confusions }
  let banc = null, bancEl = null;

  // code fourni par Cédric, branché tel quel sur la détection
  function noterEssai(attendu, reconnu) {
    const e = essais[attendu] ??= { ok: 0, total: 0, confusions: {} };
    e.total++;
    if (reconnu === attendu) e.ok++;
    else e.confusions[reconnu] = (e.confusions[reconnu] || 0) + 1;
    localStorage.setItem('ml-banc', JSON.stringify(essaisParLumiere));
  }
  function rapport() {
    const lignes = [];
    for (const [g, e] of Object.entries(essais)) {
      const pires = Object.entries(e.confusions).sort((a, b) => b[1] - a[1]).slice(0, 2)
        .map(([r, n]) => `${r} ×${n}`).join(', ');
      lignes.push(`${g} : ${Math.round(100 * e.ok / e.total)} % (${e.ok}/${e.total})`
        + (pires ? ` · confondu avec ${pires}` : ''));
    }
    console.log(`Lumière : ${lumiere}\n` + (lignes.join('\n') || 'aucun essai'));
    return lignes;
  }

  // ce que l'app comprend d'une main, avec les mêmes règles que pour dessiner (voir updateGestures)
  function reconnaitre() {
    if (!hands.length) return 'aucune main';
    if (hands.length > 1) return 'deux mains';
    const c = classify(hands[0]);
    if (c.fist) return 'poing';
    if (c.peace) return 'V';
    if (c.pinch < 0.3) return 'pincement';
    if (c.palm) return 'main ouverte';
    return 'autre';
  }

  function bancDemarrer() {
    const ordre = BANC_GESTES.flatMap(g => Array(BANC_N).fill(g));
    for (let i = ordre.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ordre[i], ordre[j]] = [ordre[j], ordre[i]]; }
    if (ML.action) ML.end();
    if (menuOpen) toggleMenu(false);
    pinching = false; fistStart = 0; cur = null; screenPt = null; joy = null; look = null;
    banc = { ordre, i: 0, phase: 'prep', t: millis(), vus: {}, dernier: '' };
  }

  function bancArreter() { banc = null; bancAfficher(); }

  function bancUpdate() {
    const now = millis(), r = reconnaitre();
    if (banc.phase === 'prep' && now - banc.t > BANC_PREP) { banc.phase = 'mesure'; banc.t = now; banc.vus = {}; }
    else if (banc.phase === 'mesure') {
      banc.vus[r] = (banc.vus[r] || 0) + 1;
      if (now - banc.t > BANC_MESURE) {
        // geste reconnu = celui vu le plus souvent pendant la seconde de mesure
        const reconnu = Object.entries(banc.vus).sort((a, b) => b[1] - a[1])[0][0];
        noterEssai(banc.ordre[banc.i], reconnu);
        banc.dernier = reconnu; banc.phase = 'retour'; banc.t = now;
      }
    } else if (banc.phase === 'retour' && now - banc.t > BANC_RETOUR) {
      banc.i++;
      if (banc.i >= banc.ordre.length) { banc = null; rapport(); }
      else { banc.phase = 'prep'; banc.t = now; }
    }
    bancAfficher(r);
    return 'banc d\'essai';
  }

  function bancAfficher(live = '') {
    if (!bancEl) {
      bancEl = document.createElement('div');
      bancEl.id = 'banc';
      bancEl.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:8;min-width:420px;max-width:90vw;' +
        'padding:28px 32px;border-radius:24px;background:var(--paper,#fbf9f4);color:var(--ink,#151515);font:15px/1.5 system-ui,sans-serif;' +
        'box-shadow:0 20px 60px rgba(0,0,0,.35);text-align:center;pointer-events:none';
      document.body.appendChild(bancEl);
    }
    const tete = `<div style="font:600 12px ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--accent,#1d3cff)">Banc d'essai • lumière : ${lumiere}</div>`;
    if (banc) {
      const attendu = banc.ordre[banc.i], n = banc.ordre.length;
      const etat = banc.phase === 'prep' ? 'prépare-toi…' : banc.phase === 'mesure' ? 'on mesure, ne bouge pas' :
        banc.dernier === attendu ? `reconnu : ${banc.dernier} ✓` : `reconnu : ${banc.dernier} ✗`;
      const k = banc.phase === 'prep' ? (millis() - banc.t) / BANC_PREP : banc.phase === 'mesure' ? (millis() - banc.t) / BANC_MESURE : 1;
      bancEl.innerHTML = tete +
        `<div style="margin:14px 0 4px;color:#7a7468">Fais avec une seule main :</div>` +
        `<div style="font:700 56px/1.1 system-ui,sans-serif">${attendu}</div>` +
        `<div style="margin:10px 0;height:6px;border-radius:3px;background:#e6e0d3"><div style="height:6px;border-radius:3px;width:${Math.min(100, k * 100)}%;background:${banc.phase === 'mesure' ? 'var(--accent,#1d3cff)' : '#b9b2a4'}"></div></div>` +
        `<div style="font-weight:600">${etat}</div>` +
        `<div style="margin-top:6px;color:#7a7468">vu maintenant : ${live} • essai ${banc.i + 1} / ${n} • B pour arrêter</div>`;
      bancEl.style.display = 'block';
      return;
    }
    const lignes = Object.keys(essais).length ? rapport() : [];
    if (!lignes.length && !bancEl.dataset.ouvert) { bancEl.style.display = 'none'; return; }
    bancEl.innerHTML = tete +
      `<div style="margin:14px 0;text-align:left;font:15px/1.8 ui-monospace,monospace">${lignes.join('<br>') || 'aucun essai pour cette lumière'}</div>` +
      `<div style="color:#7a7468">B relancer • L changer de lumière • X effacer cette lumière • Échap fermer</div>`;
    bancEl.style.display = 'block';
  }

  function bancTouche(k) {
    if (k === 'b' || k === 'B') { if (banc) bancArreter(); else bancDemarrer(); return true; }
    if (!bancEl || bancEl.style.display === 'none') return false;
    if (k === 'l' || k === 'L') {
      lumiere = LUMIERES[(LUMIERES.indexOf(lumiere) + 1) % LUMIERES.length];
      essais = essaisParLumiere[lumiere] ??= {};
      bancEl.dataset.ouvert = '1'; bancAfficher(); return true;
    }
    if (k === 'x' || k === 'X') { if (banc) return true; for (const g of Object.keys(essais)) delete essais[g]; localStorage.setItem('ml-banc', JSON.stringify(essaisParLumiere)); bancEl.dataset.ouvert = '1'; bancAfficher(); return true; }
    if (k === 'Escape') { if (banc) bancArreter(); bancEl.dataset.ouvert = ''; bancEl.style.display = 'none'; return true; }
    return false;
  }

  function draw() {
    const dt = Math.min(deltaTime, 100) / 1000;
    detectHands();
    if (/[?&]banc/.test(location.search) && !banc && !bancEl && (landmarker || testHands)) bancDemarrer();
    const gesture = banc ? bancUpdate() : landmarker || testHands ? updateGestures(dt) : '';
    keyMove(dt);

    camP = V.lerp(camP, tCamP, 0.25);
    yaw = lerp(yaw, tYaw, 0.25);
    pitch = lerp(pitch, tPitch, 0.25);

    ambBackground();                                // fond, décor 360°, sol et lumières de l'ambiance (studio.js)
    const b = camBasis();
    ML.setCamera(ML.M4.perspective(FOV, width / height, 0.01, FAR), ML.M4.invertRigid(ML.M4.basis(b.x, b.y, b.z, b.p)));
    drawSky(camP);
    drawFloor();
    ML.render();
    // outil Poser : aperçu de l'objet là où il sera posé
    if (state.tool === 'place' && cur && !menuOpen && !custom && !twoHand) {
      if (!ghost || ghost.key !== state.preset) ghost = makeObject(state.preset, [0, 0, 0], 1, 0);
      ghost.pos = placeAt();
      ghost.sc = 0.01 * state.objScale;
      ghost.yaw = state.objRot;
      drawObjectGhost(ghost);
    }

    // ombre du curseur au sol, pour lire la profondeur
    const showCursor = cur && !menuOpen && !twoHand;
    if (showCursor) {
      const w = cursorWorld(ML.action && ML.action.grab ? pickOff : 0);
      const ink = inkOnBg();                       // ombre claire sur fond sombre, sombre sur fond clair
      push();
      noLights();
      stroke(ink, 60);
      strokeWeight(1);
      line(w[0], w[1], w[2], w[0], 0, w[2]);
      translate(w[0], 0.002, w[2]);
      rotateX(HALF_PI);
      noStroke();
      fill(ink, 40);
      circle(0, 0, 0.06);
      pop();
      ML.drawCursor(cursorWorld(), pinching);
    }

    // point 2D pour viser la palette
    dot.style.display = screenPt && menuOpen ? 'block' : 'none';
    if (screenPt && menuOpen) {
      dot.style.left = screenPt.x + 'px';
      dot.style.top = screenPt.y + 'px';
      dot.classList.toggle('pinch', pinching);
    }

    // consigne près du curseur
    const hint = !menuOpen && (screenPt || navHint || ML.flashMsg()) ? hintText() : '';
    hintEl.style.display = hint ? 'block' : 'none';
    if (hint) {
      hintEl.textContent = hint;
      const at = screenPt || { x: width / 2 - 40, y: height / 2 };
      hintEl.style.left = (at.x + 24) + 'px';
      hintEl.style.top = (at.y + 20) + 'px';
    }

    const L = drawSide === 'right' ? ['droite', 'gauche'] : ['gauche', 'droite'];
    hud.innerHTML =
      `<b>${statusMsg}</b> • ${gesture} • ${ML.items.length} éléments` +
      `<br><small>une main : pincer = outil, V immobile = palette, poing = vider • deux mains : main ${L[0]} à plat, main ${L[1]} poing = se déplacer, ouverte = tourner • 2 doigts glissés ← annuler, → rétablir</small>`;
  }

  // sol noir quadrillé, quasi infini : trois grilles centrées sur la caméra (fine et vive près de soi, large au loin).
  // Le shader de traits de p5 ne coupe pas les lignes qui passent derrière la caméra (ça fait une grande bande) :
  // on coupe donc chaque ligne au plan de la caméra avant de la tracer.
  const GRIDS = [[12, 1, 26], [40, 1, 12], [200, 10, 14]];   // demi-taille (m), pas (m), opacité
  function drawFloor() {
    const kind = floorKind();
    if (kind === 'aucun') return;
    if (kind !== 'grille') { drawSolidFloor(); return; }
    const ink = inkOnBg(), light = ink === 0;
    const f = camBasis().f, near = 0.05;
    const depth = (x, z) => (x - camP[0]) * f[0] - camP[1] * f[1] + (z - camP[2]) * f[2] - near;
    const seg = (x1, z1, x2, z2) => {
      const d1 = depth(x1, z1), d2 = depth(x2, z2);
      if (d1 < 0 && d2 < 0) return;
      if (d1 < 0) { const t = d1 / (d1 - d2); x1 += (x2 - x1) * t; z1 += (z2 - z1) * t; }
      else if (d2 < 0) { const t = d1 / (d1 - d2); x2 = x1 + (x2 - x1) * t; z2 = z1 + (z2 - z1) * t; }
      vertex(x1, 0, z1); vertex(x2, 0, z2);
    };
    push();
    noLights();
    noFill();
    strokeWeight(1);
    for (const [half, step, a] of GRIDS) {
      const ox = Math.round(camP[0] / step) * step, oz = Math.round(camP[2] / step) * step;
      stroke(ink, light ? a * 1.3 : a);
      beginShape(LINES);
      for (let i = -half; i <= half + 1e-6; i += step) {
        seg(ox + i, oz - half, ox + i, oz + half);
        seg(ox - half, oz + i, ox + half, oz + i);
      }
      endShape();
    }
    // repère de départ : une croix au sol
    stroke(29, 60, 255, 160);
    strokeWeight(2);
    beginShape(LINES);
    seg(-0.3, 0, 0.3, 0);
    seg(0, -0.3, 0, 0.3);
    endShape();
    pop();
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
        last: tMid(p), m0: tMid(p), p0: tCamP.slice(), d0: p.length > 1 ? Math.max(tDist(p), 20) : 0 };
      if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {});   // l'écran reste allumé
    };
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchmove', e => {
      e.preventDefault();
      if (!touchG) return;
      const p = tPts(e), m = tMid(p);
      if (p.length >= 2 && touchG.d0) {
        // 2 doigts : écarter = avancer, glisser = se décaler
        const d = tDist(p);
        tCamP = touchG.p0.slice();
        moveCam(-(m.x - touchG.m0.x) * 0.01, (m.y - touchG.m0.y) * 0.01, (d / touchG.d0 - 1) * 3);
        if (Math.abs(d - touchG.d0) > 12 || Math.hypot(m.x - touchG.m0.x, m.y - touchG.m0.y) > 12) touchG.moved = true;
      } else if (p.length === 1) {
        tYaw += (m.x - touchG.last.x) * 0.005;
        tPitch = constrain(tPitch + (m.y - touchG.last.y) * 0.005, -1.35, 1.35);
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
        if (touchG.max === 2) ML.undo();
        if (touchG.max === 3) ML.redo();
      }
      touchG = null;
    }, { passive: false });
  }

  // ---------- secours clavier / souris ----------

  // flèches : avancer, reculer, se décaler (1,5 m/s)
  function keyMove(dt) {
    const k = 1.5 * dt;
    const f = (keyIsDown(UP_ARROW) ? 1 : 0) - (keyIsDown(DOWN_ARROW) ? 1 : 0);
    const r = (keyIsDown(RIGHT_ARROW) ? 1 : 0) - (keyIsDown(LEFT_ARROW) ? 1 : 0);
    if (f || r) moveCam(r * k, 0, f * k);
  }

  function mouseDragged(e) {
    if (e && e.pointerType === 'touch') return;     // le doigt est géré à part
    if (panelDrag) return;
    if (e && e.target && e.target.closest && e.target.closest('#menu, #chip')) return;
    tYaw += movedX * 0.005;
    tPitch = constrain(tPitch + movedY * 0.005, -1.35, 1.35);
  }

  function mouseWheel(e) {
    if (e.target && e.target.closest && e.target.closest('#menu')) return;
    moveCam(0, 0, e.delta > 0 ? -0.4 : 0.4);
    return false;
  }

  function keyPressed() {
    if (bancTouche(key)) return false;
    if (key === 'c' || key === 'C') ML.clearAll();
    if (key === 'z' || key === 'Z') ML.undo();
    if (key === 'y' || key === 'Y') ML.redo();
    if (key === 'm' || key === 'M') toggleMenu();
    if (key === '0') { tCamP = START.p.slice(); tYaw = START.yaw; tPitch = START.pitch; }
    if (key === 't' || key === 'T') cycleStudio('theme');
    if (key === 'e' || key === 'E') cycleStudio('amb');
    if (key === 'r' || key === 'R') { rotateNext(); refreshMenu(); }
    if (key === '+' || key === '=' || key === '-') setReach(state.reach + (key === '-' ? -0.25 : 0.25));
    if ([UP_ARROW, DOWN_ARROW, LEFT_ARROW, RIGHT_ARROW].includes(keyCode)) return false;
  }

  function setReach(v) {
    state.reach = +Math.min(REACH_MAX, Math.max(REACH_MIN, v)).toFixed(2);
    localStorage.setItem('ml-reach', state.reach);
    ML.flash(`Distance d'écriture : ${state.reach.toFixed(1).replace('.', ',')} m`);
    syncStudio();
  }

  function windowResized() {
    resizeCanvas(windowWidth, windowHeight);
  }

  Object.assign(window, { setup, draw, mouseDragged, mouseWheel, keyPressed, windowResized });
  Object.assign(window, { noterEssai, rapport });   // banc d'essai : rapport() dans la console
  // tests automatiques (?test) : on injecte des mains simulées (et leurs étiquettes MediaPipe)
  if (/[?&]test/.test(location.search)) {
    window.__desk = {
      setHands: (h, l) => { testHands = h; testLabels = l || null; },
      get menuOpen() { return menuOpen; },
      pressButton, toggleMenu, get cur() { return cur; }, setCur: c => { cur = c; },
      startTool, moveTool, end: () => { ML.end(); endCustom(); }, surface: p => surfaceUnder(p),
      get cam() { return { p: tCamP.slice(), yaw: tYaw, pitch: tPitch }; },
      get banc() { return banc; }, bancTouche, get essais() { return essaisParLumiere; },
    };
  }
})();
