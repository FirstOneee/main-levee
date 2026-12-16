// Main Levée • réglages partagés (casque et téléphone) : son, lumière, affichage, sauvegardes.
// Les réglages sont gardés dans le navigateur (localStorage) et reviennent à la prochaine ouverture.

import * as THREE from 'three';
import { hooks, serialize, deserialize, drawing, flash, changes, action, physics } from './core3d.js';

const KEY = 'main-levee:reglages';
const SLOT = i => `main-levee:sauvegarde:${i}`;
const AUTO = 'main-levee:auto';
export const SLOTS = 3;

export const DEFAULTS = {
  volume: 0.6,        // 0 = coupé
  light: 1,           // intensité générale (0,2 à 2)
  ambient: 0.6,       // part de lumière d'ambiance (0 = tout vient du soleil)
  sun: 30,            // orientation du soleil, en degrés autour de soi
  grid: true,         // grille au sol (casque, mode VR)
  hints: true,        // consignes près du curseur
  autosave: true,     // sauvegarde auto + reprise à l'ouverture
  // monde
  collision: false,   // un dessin déplacé bute contre les autres et le sol
  gravity: false,     // un dessin lâché tombe et s'empile
  snap: false,        // formes, règle et déplacements aimantés sur une grille de 5 cm
  // confort
  haptics: true,      // vibrations (téléphone, manettes du casque)
  rightDraw: false,   // casque : dessiner de la main droite (le menu passe au poignet gauche) ; par défaut, menu à droite, dessin à gauche
  shadows: false,     // casque : ombres des dessins au sol (aussi sur le vrai sol en passthrough)
  bg: '#0c0c10',      // casque, mode VR : couleur du fond
  menuScale: 1,       // casque : taille de la palette
  footGrid: true,     // casque : grille au sol autour des pieds (suit la tête)
  objScale: 1,        // casque : taille des objets tout faits avant de les poser (×0,25 à ×3)
  reach: 0,           // casque : portée, distance du point de tracé devant la main (0 à 1,5 m)
  decor: 'none',      // décor 360° (casque en mode VR ; téléphone : remplace l'image de la caméra)
};
export const BG_COLORS = [['#0c0c10', 'Nuit'], ['#2b2e36', 'Ardoise'], ['#e8e4dc', 'Papier'], ['#0f2236', 'Bleu']];
export const settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* réglages abîmés : valeurs par défaut */ }

const listeners = [];
export function onSettings(fn) { listeners.push(fn); fn(settings); }
export function setSetting(k, v) {
  settings[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* stockage plein ou interdit */ }
  applyLights();
  applyWorld();
  listeners.forEach(fn => fn(settings));
}
export function resetSettings() { Object.keys(DEFAULTS).forEach(k => setSetting(k, DEFAULTS[k])); }

// ---------- son : petits sons synthétisés (aucun fichier à charger) ----------

let ac = null, master = null;
// à appeler sur un geste de l'utilisateur (clic d'entrée) : les navigateurs bloquent le son avant
export function unlockAudio() {
  try {
    if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.connect(ac.destination); }
    if (ac.state === 'suspended') ac.resume();
  } catch { ac = null; }
}

function tone(f0, f1, dur, type = 'sine', vol = 0.25, delay = 0) {
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, freq, vol = 0.2) {
  const n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start();
}

const SOUNDS = {
  click: () => tone(1200, 900, 0.04, 'sine', 0.15),
  tick: () => tone(700, 620, 0.03, 'sine', 0.08),
  pop: () => tone(480, 920, 0.07, 'sine', 0.18),
  undo: () => tone(700, 380, 0.09, 'triangle', 0.16),
  redo: () => tone(380, 700, 0.09, 'triangle', 0.16),
  erase: () => noise(0.07, 2400, 0.25),
  clear: () => { noise(0.3, 900, 0.3); tone(400, 120, 0.3, 'sine', 0.12); },
  save: () => { tone(1046, 1046, 0.12, 'sine', 0.16); tone(1318, 1318, 0.18, 'sine', 0.16, 0.09); },
  load: () => { tone(1318, 1318, 0.12, 'sine', 0.16); tone(1046, 1046, 0.18, 'sine', 0.16, 0.09); },
  no: () => tone(240, 200, 0.12, 'square', 0.06),
};
// vibrations : durée (ms) par événement ; le casque branche ses manettes avec setHaptic
const BUZZ = { click: 6, tick: 4, pop: 14, undo: 10, redo: 10, erase: 12, clear: 40, save: 20, load: 20, no: 30 };
let hapticFn = ms => { if (navigator.vibrate) navigator.vibrate(ms); };
export function setHaptic(fn) { hapticFn = fn; }

let lastSfx = {};
export function sfx(name) {
  const now = performance.now();
  if (now - (lastSfx[name] || 0) < 45) return;          // pas de mitraillette (la gomme qui efface plusieurs traits)
  lastSfx[name] = now;
  if (settings.haptics && BUZZ[name]) { try { hapticFn(BUZZ[name]); } catch { /* pas de vibreur */ } }
  if (!ac || settings.volume <= 0 || !SOUNDS[name]) return;
  master.gain.value = settings.volume;
  try { SOUNDS[name](); } catch { /* contexte audio fermé */ }
}
hooks.sfx = sfx;

// ---------- lumière : ambiance + soleil, réglables ----------

export const lights = new THREE.Group();
const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 2);
export const sunLight = new THREE.DirectionalLight(0xffffff, 1.5);
sunLight.shadow.mapSize.set(1024, 1024);
Object.assign(sunLight.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 12 });
sunLight.shadow.bias = -0.0005;
lights.add(hemi, sunLight, sunLight.target);
export function applyLights() {
  const L = settings.light, a = settings.ambient;
  hemi.intensity = 3.4 * L * a;                         // valeurs par défaut ≈ l'éclairage d'avant (2 et 1,5)
  sunLight.intensity = 3.6 * L * (1 - a);
  const r = THREE.MathUtils.degToRad(settings.sun);
  sunLight.userData.offset = new THREE.Vector3(Math.sin(r) * 2.2, 3, Math.cos(r) * 2.2);   // autour de la cible (voir followSun)
  sunLight.position.copy(sunLight.target.position).add(sunLight.userData.offset);
  sunLight.castShadow = !!settings.shadows;
}
applyLights();
// le soleil suit un point (soi) : l'ombre reste nette autour de là où on dessine
export function followSun(at) {
  sunLight.target.position.set(at.x, 0, at.z);
  sunLight.position.copy(sunLight.target.position).add(sunLight.userData.offset);
}

// ---------- monde : collisions, gravité, grille (moteur dans core3d.js) ----------

export function applyWorld() {
  physics.collide = !!settings.collision;
  physics.gravity = !!settings.gravity;
  physics.snap = !!settings.snap;
}
applyWorld();

// ---------- sauvegardes : 3 emplacements + sauvegarde auto + fichier ----------

function store(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); return true; }
  catch { flash('Mémoire pleine : exporte en fichier'); sfx('no'); return false; }
}
function read(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }

const DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// { empty, text } pour afficher un emplacement
export function slotInfo(i) {
  const d = read(SLOT(i));
  if (!d) return { empty: true, text: 'Vide' };
  const n = d.objs.length;
  return { empty: false, text: `${DATE.format(new Date(d.date))} • ${n} dessin${n > 1 ? 's' : ''}` };
}

export function saveSlot(i) {
  if (!drawing.children.length) { flash('Rien à sauvegarder'); sfx('no'); return false; }
  if (!store(SLOT(i), serialize())) return false;
  flash(`Sauvegardé (emplacement ${i})`);
  sfx('save');
  return true;
}

export async function loadData(data, what = 'Sauvegarde') {
  try {
    const n = await deserialize(data);
    flash(`${what} chargée : ${n} dessin${n > 1 ? 's' : ''}`);
    sfx('load');
    return true;
  } catch (e) {
    flash(e.message || 'Chargement impossible');
    sfx('no');
    return false;
  }
}
export async function loadSlot(i) {
  const d = read(SLOT(i));
  if (!d) { flash('Emplacement vide'); sfx('no'); return false; }
  return loadData(d);
}

// fichier .json : à garder, à envoyer, à rouvrir sur un autre appareil
export function exportFile() {
  if (!drawing.children.length) { flash('Rien à exporter'); sfx('no'); return; }
  const url = URL.createObjectURL(new Blob([JSON.stringify(serialize())], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `main-levee-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  flash('Fichier exporté');
  sfx('save');
}
export async function importFile(file) {
  try { return loadData(JSON.parse(await file.text()), 'Fichier'); }
  catch { flash('Fichier illisible'); sfx('no'); return false; }
}

// sauvegarde auto : toutes les 5 s s'il y a eu un changement ; reprise à l'ouverture
let savedAt = -1;
setInterval(() => {
  if (!settings.autosave || changes === savedAt || action) return;     // changes / action : liaisons vivantes du moteur
  savedAt = changes;
  try { localStorage.setItem(AUTO, JSON.stringify(serialize())); } catch { /* plein : tant pis pour l'auto */ }
}, 5000);
export async function resumeAuto() {
  if (!settings.autosave) return false;
  const d = read(AUTO);
  if (!d || !d.objs.length) return false;
  const ok = await loadData(d, 'Dessin précédent');
  if (ok) flash('Dessin précédent repris');
  return ok;
}

// ---------- décors : panoramas 360° de Poly Haven (CC0), dans decors/ ----------
// h : hauteur de l'appareil photo à la prise de vue (le sol de l'image se pose au vrai sol), r : rayon de la bulle
export const DECORS = [
  { key: 'none', name: 'Aucun' },
  { key: 'atelier', name: 'Atelier', h: 1.6, r: 7 },
  { key: 'loft', name: 'Loft', h: 1.6, r: 7 },
  { key: 'ciel', name: 'Ciel', h: 4, r: 60 },
  { key: 'crepuscule', name: 'Crépuscule', h: 4, r: 60 },
];
const decorURL = key => new URL(`decors/${key}.jpg`, import.meta.url).href;
const decorCache = {};
// texture du décor (chargée une fois)
export function loadDecor(key) {
  if (!decorCache[key]) {
    decorCache[key] = new THREE.TextureLoader().loadAsync(decorURL(key)).then(t => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.mapping = THREE.EquirectangularReflectionMapping;
      return t;
    }).catch(e => { delete decorCache[key]; flash('Décor introuvable'); throw e; });
  }
  return decorCache[key];
}
// petite vignette (canvas 240 × 120) pour les boutons
const thumbCache = {};
export function decorThumb(key) {
  if (key === 'none') return Promise.resolve(null);
  if (!thumbCache[key]) {
    thumbCache[key] = new Promise((ok, ko) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 240; c.height = 120;
        c.getContext('2d').drawImage(img, 0, img.height * 0.2, img.width, img.height * 0.6, 0, 0, 240, 120);   // bande de l'horizon
        ok(c);
      };
      img.onerror = ko;
      img.src = decorURL(key);
    });
  }
  return thumbCache[key];
}
