// Main Levée • téléphone : le téléphone remplace le casque VR (p5.js, moteur commun moteur.js).
//
// La caméra arrière filme la pièce, le gyroscope oriente la vue : les dessins restent accrochés à leur place
// quand on tourne le téléphone (on ne suit pas les pas, le navigateur ne le permet pas sur iPhone).
// Main libre devant la caméra : pincer pouce + index = dessiner là où est la main (profondeur = taille de la main),
//   index + majeur tendus glissés vite vers la gauche = annuler, vers la droite = rétablir,
//   V tenu immobile = palette, poing tenu = tout effacer.
// Au doigt : 1 doigt = dessiner devant le téléphone, 2 doigts = déplacer / agrandir le dessin,
//   tap à 2 doigts = annuler, tap à 3 doigts = rétablir.
// Mode pièce (WebXR : Android, ou iPhone via Variant Launch) : le téléphone suit sa position dans la pièce,
//   le dessin reste à sa place. On dessine en gardant le doigt sur l'écran et en bougeant le téléphone.
// Interface inspirée de Tilt Brush : la palette est sous le pouce de la main qui tient le téléphone, l'autre main peint.
(() => {
  'use strict';
  const { V, Q, state, COLORS, BRUSH_TOOLS, EDIT_TOOLS, SHAPE_TOOLS, MODELS, PICK_TOOLS, radius, scene, iconSVG: icon } = ML;

  const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  const FOV_LONG = 66;      // champ de vision de la caméra arrière sur son grand côté (degrés), valeur typique des téléphones
  const PALM = 0.085;       // poignet -> base du majeur, en mètres (main adulte moyenne)
  const R_MIN = 0.0015, R_MAX = 0.03;
  const DEG = Math.PI / 180;

  const $ = id => document.getElementById(id);
  const video = $('cam');
  const now = () => performance.now();
  state.r = 0.006;

  // ---------- correspondance vidéo / écran / espace ----------

  let vw = 0, vh = 0, sc = 1, ox = 0, oy = 0, fPx = 500, fS = 500, fovy = 60 * DEG;
  let camP = [0, 0, 0], camQ = [0, 0, 0, 1];          // pose de la caméra (mode simple)
  function layout() {
    const W = innerWidth, H = innerHeight;
    vw = video.videoWidth; vh = video.videoHeight;
    if (vw && vh) {
      sc = Math.max(W / vw, H / vh);                 // la vidéo remplit l'écran (object-fit: cover)
      ox = (W - vw * sc) / 2; oy = (H - vh * sc) / 2;
      fPx = (Math.max(vw, vh) / 2) / Math.tan(FOV_LONG / 2 * DEG);
      fS = fPx * sc;
      fovy = 2 * Math.atan(H / 2 / fS);              // la 3D voit comme la caméra
    } else {
      fovy = 60 * DEG;
      fS = H / 2 / Math.tan(30 * DEG);
    }
  }
  video.addEventListener('loadedmetadata', layout);

  // point de l'écran (px) à z mètres devant le téléphone -> repère de la pièce
  function screenToWorld(x, y, z) {
    return V.add(camP, Q.rot(camQ, [(x - innerWidth / 2) / fS * z, -(y - innerHeight / 2) / fS * z, -z]));
  }

  // ---------- orientation : le gyroscope fait tourner la vue ----------

  let ori = null, yaw0 = 0, lookYaw = 0, lookPitch = 0, centered = false;
  const Q1 = [-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)];
  addEventListener('deviceorientation', e => {
    if (e.alpha === null) return;
    ori = e;
    if (!centered) { centered = true; setTimeout(recenter, 200); }
  });
  const screenAngle = () => ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * DEG;

  function updateView() {
    if (ori) {
      let q = Q.mul(Q.eulerYXZ(ori.beta * DEG, ori.alpha * DEG, -ori.gamma * DEG), Q1);
      q = Q.mul(q, Q.axis([0, 0, 1], -screenAngle()));
      camQ = Q.mul(Q.axis([0, 1, 0], -yaw0), q);
    } else {
      camQ = Q.eulerYXZ(lookPitch, lookYaw, 0);     // sans gyroscope (ordinateur) : on regarde autour à la souris
    }
  }

  // la direction où pointe le téléphone devient « devant »
  function recenter() {
    updateView();
    const f = Q.rot(camQ, [0, 0, -1]);
    if (ori) yaw0 += Math.atan2(-f[0], -f[2]);
    else lookYaw = 0;
  }

  // ---------- mains (MediaPipe sur la caméra arrière) ----------

  let landmarker = null, lastT = -1, hands = [], testHands = null;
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
    if (testHands) { hands = testHands; return; }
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

  let hp = null, pinching = false, handDrawing = false, swipe = null;
  let peaceStart = 0, peaceFired = false, peaceAt = null, fistStart = 0, lastPinchT = -1e9;
  const SWIPE_MS = 450, SWIPE_DIST = 1.1;   // glissé : plus d'une taille de paume en moins de 450 ms

  function updateHand() {
    const st = $('status');
    if (!hands.length || !vw) {
      if (handDrawing) ML.end();
      handDrawing = pinching = peaceFired = false;
      hp = swipe = null; fistStart = peaceStart = 0;
      st.classList.remove('on');
      return null;
    }
    st.classList.add('on');
    const c = classify(hands[0]);

    // point de pincement à l'écran + profondeur d'après la taille de la main
    const a = toScreen(c.h[4]), b = toScreen(c.h[8]);
    const target = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ML.clamp(fPx * PALM / c.scale, 0.15, 1.2) };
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
            if (!handDrawing && !fingerDraw) { if (dx < 0) ML.undo(); else ML.redo(); }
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
    if (!pinching && c.pinch < 0.3 && !c.fist && !c.peace) pinching = true;
    else if (pinching && c.pinch > 0.45) pinching = false;   // doigts serrés fort = toujours un pincement
    if (pinching) lastPinchT = now();

    // poing bien fermé et tenu : tout effacer
    if (c.fist && !pinching && now() - lastPinchT > 500) {
      if (!fistStart) fistStart = now();
      if (now() - fistStart > 1200) { ML.clearAll(); fistStart = 0; }
    } else fistStart = 0;

    if (pinching && !was && !fingerDraw && !touchNav) { ML.begin(wp); handDrawing = true; }
    else if (pinching && handDrawing) ML.move(wp);
    else if (!pinching && was && handDrawing) { ML.end(); handDrawing = false; }
    return wp;
  }

  // ---------- attraper un dessin : ce que vise le doigt ----------

  function screenRay(x, y) {
    return { o: camP, d: V.norm(V.sub(screenToWorld(x, y, 1), camP)) };
  }

  // ---------- doigts sur l'écran ----------

  let fingerDraw = null, touchG = null, touchNav = false, fingerDist = 0.45;
  const tPts = e => [...e.touches].map(t => ({ x: t.clientX, y: t.clientY }));
  const tMid = p => ({ x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length });
  const tDist = p => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);

  function setupTouch(gl) {
    gl.addEventListener('touchstart', e => {
      e.preventDefault();
      const p = tPts(e);
      if (p.length === 1 && !touchG) {
        touchG = { max: 1, t0: now(), moved: false, x0: p[0].x, y0: p[0].y };
        if (!handDrawing) {
          fingerDraw = { x: p[0].x, y: p[0].y, dist: fingerDist };
          let pick = null;
          if (PICK_TOOLS.includes(state.tool)) {                      // on attrape à la distance où se trouve le dessin
            const r = screenRay(p[0].x, p[0].y), hit = ML.pickRay(r.o, r.d);
            if (hit) { pick = hit.obj; fingerDraw.dist = hit.dist; }
          }
          ML.begin(screenToWorld(p[0].x, p[0].y, fingerDraw.dist), pick);
        }
        return;
      }
      // 2 doigts ou plus : on arrête le trait (oublié s'il venait de commencer) et on passe en navigation
      if (fingerDraw) { if (now() - ML.actionT < 300) ML.cancel(); else ML.end(); fingerDraw = null; }
      const m = tMid(p);
      touchNav = true;
      touchG = {
        max: Math.max(touchG ? touchG.max : 0, p.length), t0: touchG ? touchG.t0 : now(), moved: touchG ? touchG.moved : false,
        m0: m, d0: p.length > 1 ? Math.max(tDist(p), 20) : 0, s0: scene.s, pos0: scene.pos.slice(),
        pivot: screenToWorld(m.x, m.y, fingerDist),
      };
    }, { passive: false });

    gl.addEventListener('touchmove', e => {
      e.preventDefault();
      if (!touchG) return;
      const p = tPts(e);
      if (fingerDraw && p.length === 1) {
        fingerDraw.x = p[0].x; fingerDraw.y = p[0].y;
        if (Math.hypot(p[0].x - touchG.x0, p[0].y - touchG.y0) > 12) touchG.moved = true;
      } else if (touchG.d0 && p.length >= 2) {
        // 2 doigts : écarter = agrandir le dessin, glisser = le déplacer (autour du point visé)
        const m = tMid(p), d = tDist(p);
        const s = ML.clamp(touchG.s0 * d / touchG.d0, 0.05, 20), k = s / touchG.s0;
        const shift = V.sub(screenToWorld(m.x, m.y, fingerDist), touchG.pivot);
        scene.s = s;
        scene.pos = V.add(V.add(V.mul(V.sub(touchG.pos0, touchG.pivot), k), touchG.pivot), shift);
        if (Math.abs(d - touchG.d0) > 12 || Math.hypot(m.x - touchG.m0.x, m.y - touchG.m0.y) > 12) touchG.moved = true;
      }
    }, { passive: false });

    const touchEnd = e => {
      e.preventDefault();
      if (!touchG) return;
      if (e.touches.length) { if (touchG.max >= 2) touchG.d0 = 0; return; }
      if (fingerDraw) { ML.end(); fingerDraw = null; }
      // tap court sans bouger : 2 doigts = annuler, 3 doigts = rétablir
      if (touchG.max >= 2 && !touchG.moved && now() - touchG.t0 < 350) touchG.max === 2 ? ML.undo() : ML.redo();
      touchG = null; touchNav = false;
    };
    gl.addEventListener('touchend', touchEnd, { passive: false });
    gl.addEventListener('touchcancel', touchEnd, { passive: false });

    // ordinateur (test) : glisser à la souris = regarder autour, Maj + glisser = dessiner
    let mouse = null;
    gl.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return;
      mouse = { x: e.clientX, y: e.clientY, draw: e.shiftKey };
      if (mouse.draw) { fingerDraw = { x: e.clientX, y: e.clientY }; ML.begin(screenToWorld(e.clientX, e.clientY, fingerDist)); }
    });
    addEventListener('pointermove', e => {
      if (!mouse || e.pointerType === 'touch') return;
      if (mouse.draw) { fingerDraw.x = e.clientX; fingerDraw.y = e.clientY; }
      else if (!ori) {
        lookYaw += (e.clientX - mouse.x) * 0.004;
        lookPitch = ML.clamp(lookPitch + (e.clientY - mouse.y) * 0.004, -1.4, 1.4);
      }
      mouse.x = e.clientX; mouse.y = e.clientY;
    });
    addEventListener('pointerup', e => {
      if (!mouse || e.pointerType === 'touch') return;
      if (mouse.draw) { ML.end(); fingerDraw = null; }
      mouse = null;
    });
  }

  // ---------- consigne ----------

  let hintMsg = '', hintT = -1e9;
  function flashHint(t) { hintMsg = t; hintT = now(); }
  function hintText(handSeen) {
    const f = ML.flashMsg();
    if (f) return f;
    if (now() - hintT < 2500) return hintMsg;
    if (fistStart) return `Poing tenu : effacement ${Math.min(100, Math.round((now() - fistStart) / 12))} %`;
    if (touchNav && touchG && touchG.d0) return `Échelle ×${scene.s.toFixed(2).replace('.', ',')}`;
    const t = ML.toolHint();
    if (t) return t;
    if (!handSeen && !ML.items.length) return 'Main devant la caméra, ou dessine au doigt';
    return '';
  }
  function showHint(text) {
    const h = $('hint');
    h.style.display = text ? 'block' : 'none';
    if (text && h.textContent !== text) h.textContent = text;
  }

  // ---------- boucle (mode simple) ----------

  function setup() {
    pixelDensity(Math.min(devicePixelRatio, 2));
    const cnv = createCanvas(windowWidth, windowHeight, WEBGL);
    cnv.id('gl');
    setupTouch(cnv.elt);
    layout();
  }

  function draw() {
    clear();
    updateView();
    detect();
    const hw = updateHand();
    const fw = fingerDraw ? screenToWorld(fingerDraw.x, fingerDraw.y, fingerDraw.dist || fingerDist) : null;
    if (fw) ML.move(fw);                                   // le trait suit aussi le téléphone qui bouge

    ML.setCameraPose(camP, camQ, fovy, width / height);
    ML.render();
    const at = fw || hw;
    if (at) ML.drawCursor(at, pinching || !!fw);
    showHint(hintText(!!hw));
  }

  function windowResized() {
    resizeCanvas(windowWidth, windowHeight);
    layout();
  }

  // ---------- mode pièce : WebXR, le dessin reste fixé dans la pièce ----------

  let xrOn = false, xrTracking = true, xrDraw = null, xrTap = null, xrDist = 0.45, xrView = null;
  const selecting = new Set();

  // rayon d'une source (le doigt posé sur l'écran) dans la pièce
  function srcRay(frame, src) {
    const p = frame && frame.getPose(src.targetRaySpace, ML.xr.ref);
    if (!p) return null;
    const { position: o, orientation: q } = p.transform;
    return { o: [o.x, o.y, o.z], d: Q.rot([q.x, q.y, q.z, q.w], [0, 0, -1]) };
  }

  function xrSelectStart(e) {
    selecting.add(e.inputSource);
    const n = selecting.size;
    if (n === 1) {
      const r = srcRay(e.frame, e.inputSource);
      if (!r) return;
      xrTap = { t0: now(), max: 1 }; xrDraw = e.inputSource; xrDist = fingerDist;
      let pick = null;
      if (PICK_TOOLS.includes(state.tool)) {                      // le dessin touché suit le téléphone, à sa distance
        const hit = ML.pickRay(r.o, r.d);
        if (hit) { pick = hit.obj; xrDist = hit.dist; }
      }
      ML.begin(V.addS(r.o, r.d, xrDist), pick);
    } else {
      if (xrTap) xrTap.max = n;
      if (xrDraw) { if (now() - ML.actionT < 300) ML.cancel(); else ML.end(); xrDraw = null; }   // 2e doigt : pas un trait
    }
  }
  function xrSelectEnd(e) {
    selecting.delete(e.inputSource);
    if (xrDraw === e.inputSource) { ML.end(); xrDraw = null; }
    if (!selecting.size && xrTap) {
      if (xrTap.max >= 2 && now() - xrTap.t0 < 400) xrTap.max === 2 ? ML.undo() : ML.redo();   // tap à 2 / 3 doigts
      xrTap = null;
    }
  }

  function xrHint() {
    const f = ML.flashMsg();
    if (f) return f;
    if (!xrTracking) return 'Bouge doucement le téléphone pour scanner la pièce';
    const t = ML.toolHint().replace('Garde pincé', 'Garde le doigt').replace(/^Pince/, 'Touche');
    if (t) return t;
    if (!ML.items.length) return 'Garde le doigt sur l\'écran et bouge le téléphone';
    return '';
  }

  let xrCursor = null, xrPressed = false;
  function xrUpdate(frame, pose) {
    const { position: o, orientation: q } = pose.transform;
    xrView = { p: [o.x, o.y, o.z], q: [q.x, q.y, q.z, q.w] };
    const r = xrDraw ? srcRay(frame, xrDraw) : null;
    const p = r ? V.addS(r.o, r.d, xrDist) : null;
    if (p) ML.move(p);
    xrCursor = p || V.addS(xrView.p, Q.rot(xrView.q, [0, 0, -1]), fingerDist);   // au repos : le point où le trait commencera
    xrPressed = !!p;
    showHint(xrHint());
  }
  function xrRender() {
    ML.render();
    ML.drawCursor(xrCursor, xrPressed);
  }

  function startRoom() {
    document.documentElement.classList.add('xr');       // fond transparent avant d'ouvrir la caméra
    ML.startXR('immersive-ar', {
      requiredFeatures: ['local'],
      optionalFeatures: ['dom-overlay', 'hit-test', 'anchors'],
      domOverlay: { root: $('ui') },
    }, { refTypes: ['local'], clear: [0, 0, 0, 0], update: xrUpdate, draw: xrRender, onEnd: () => location.reload() })
      .then(s => {
        xrOn = true;
        s.addEventListener('selectstart', xrSelectStart);
        s.addEventListener('selectend', xrSelectEnd);
        $('start').remove();
        if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {});
      })
      .catch(e => {
        document.documentElement.classList.remove('xr');
        $('err').textContent = 'Mode pièce impossible : ' + e.message;
      });
  }

  // toucher la palette ne doit pas dessiner
  ['panel', 'dock', 'size'].forEach(id => $(id).addEventListener('beforexrselect', e => e.preventDefault()));
  addEventListener('vlaunch-ar-tracking', e => { xrTracking = e.detail.status === 'normal'; });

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

  function togglePanel(open = !document.body.classList.contains('panel-open')) {
    document.body.classList.toggle('panel-open', open);
  }
  $('palBtn').onclick = () => togglePanel();
  $('undoBtn').innerHTML = icon('undo');
  $('redoBtn').innerHTML = icon('redo');
  $('undoBtn').onclick = () => ML.undo();
  $('redoBtn').onclick = () => ML.redo();

  // onglets
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.dataset.page === b.dataset.tab));
    if (b.dataset.tab === 'color') drawPicker();
  });

  // pinceaux et formes
  function toolButtons(list, el) {
    list.forEach(([v, l]) => {
      const b = document.createElement('button');
      b.className = 'tool';
      b.dataset.tool = v;
      b.innerHTML = icon(v) + l;
      b.onclick = () => { ML.setTool(v); refresh(); togglePanel(false); };
      el.appendChild(b);
    });
  }
  toolButtons([...BRUSH_TOOLS, ...EDIT_TOOLS], $('drawTools'));
  toolButtons(SHAPE_TOOLS, $('shapeTools'));
  // modèles de référence : posés en transparence à 1,5 m devant le téléphone, pour dessiner par-dessus
  MODELS.forEach(([v, l]) => {
    const b = document.createElement('button');
    b.className = 'tool';
    b.innerHTML = icon(v) + l;
    b.onclick = () => {
      const c = xrOn && xrView ? xrView : { p: camP, q: camQ };
      const d = Q.rot(c.q, [0, 0, -1]);
      d[1] = 0;
      const dir = V.len(d) < 1e-2 ? [0, 0, -1] : V.norm(d);
      const at = V.addS(c.p, dir, 1.5);
      ML.placeModel(v, at, c.p[1] - 1.4, Math.atan2(c.p[0] - at[0], c.p[2] - at[2]));   // téléphone tenu à ~1,4 m du sol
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
  $('tUndo').onclick = () => ML.undo();
  $('tRedo').onclick = () => ML.redo();
  $('tClear').onclick = () => {
    if (clearArmed && now() - clearArmed < 2500) { ML.clearAll(); clearArmed = 0; }
    else { clearArmed = now(); setTimeout(refresh, 2600); }
    refresh();
  };
  $('tExport').innerHTML = icon('export') + 'Exporter (.obj)';
  $('tExport').onclick = () => ML.exportOBJ();
  $('tCenter').onclick = () => { recenter(); flashHint('Vue recentrée'); };
  $('dist').oninput = e => { fingerDist = e.target.value / 100; $('distOut').textContent = `${e.target.value} cm`; };
  $('alpha').oninput = e => { state.opacity = e.target.value / 100; $('alphaOut').textContent = `${e.target.value} %`; };

  // couleur : teinte + saturation / luminosité, comme une roue de peintre
  let hsv = ML.hexToHsv(state.color);
  const recents = [];
  function drawPicker() {
    const sv = $('sv').querySelector('canvas'), g = sv.getContext('2d');
    g.fillStyle = ML.hsvToHex({ h: hsv.h, s: 1, v: 1 });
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
    hp2.style.left = hsv.h * 100 + '%';
    hp2.style.background = ML.hsvToHex({ h: hsv.h, s: 1, v: 1 });
  }
  function setColor(hex, fromPicker = false) {
    state.color = hex;
    if (!fromPicker) hsv = ML.hexToHsv(hex);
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
    const at = e => { const r = el.getBoundingClientRect(); fn(ML.clamp((e.clientX - r.left) / r.width, 0, 1), ML.clamp((e.clientY - r.top) / r.height, 0, 1)); };
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); at(e); });
    el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) at(e); });
    el.addEventListener('pointerup', () => remember(state.color));
  }
  dragOn($('sv'), (x, y) => { hsv.s = x; hsv.v = 1 - y; setColor(ML.hsvToHex(hsv), true); });
  dragOn($('hue'), x => { hsv.h = Math.min(x, 0.9999); if (hsv.s < 0.05) hsv.s = 1; if (hsv.v < 0.05) hsv.v = 1; setColor(ML.hsvToHex(hsv), true); });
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
    state.r = tToR(ML.clamp(1 - (e.clientY - r.top) / r.height, 0, 1));
    refresh();
  }
  sizeEl.addEventListener('pointerdown', e => { sizeEl.setPointerCapture(e.pointerId); setSize(e); });
  sizeEl.addEventListener('pointermove', e => { if (sizeEl.hasPointerCapture(e.pointerId)) setSize(e); });

  let shownColor = '';
  function refresh() {
    document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === state.tool));
    $('solid').classList.toggle('on', !state.wire);
    $('wire').classList.toggle('on', state.wire);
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
    shownColor = state.color;
  }
  refresh();
  // la pipette a pu changer la couleur
  setInterval(() => { if (state.color !== shownColor) { hsv = ML.hexToHsv(state.color); refresh(); } }, 250);

  // ---------- démarrage : caméra arrière + gyroscope (iPhone : il faut une autorisation) ----------

  $('go').onclick = async () => {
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
    } catch {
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

  Object.assign(window, { setup, draw, windowResized });
  // tests automatiques (?test) : mains simulées, taille de vidéo simulée
  if (/[?&]test/.test(location.search)) {
    window.__tel = { setHands: h => { testHands = h; }, fakeVideo: (w, h) => { Object.defineProperty(video, 'videoWidth', { value: w }); Object.defineProperty(video, 'videoHeight', { value: h }); layout(); }, get panelOpen() { return document.body.classList.contains('panel-open'); } };
  }
})();
