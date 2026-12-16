// Main Levée • version ordinateur : bibliothèque d'objets tout faits (onglet Objets de la palette)
//
// Chaque objet est un assemblage de formes simples (pavés, sphères, cylindres, cônes, tores), chacune avec
// sa couleur et sa matière (voir studio.js). Choisir un objet donne l'outil Poser :
//   pincer = poser l'objet au curseur (aimanté au sol s'il en est proche),
//   garder pincé et glisser la main de côté = le faire tourner avant de relâcher.
// Une fois posé, c'est un dessin comme un autre : Déplacer, Gomme, Annuler, et l'outil Matière repeint
// la pièce visée (le toit, la porte…) sans toucher au reste.
//
// Repère des objets : en centimètres, y vers le haut, 0 = la base posée au sol. Dans la scène (en mètres),
// un objet est un élément { kind: 'object', pos, yaw, sc, parts } : le moteur le place (sc = 0,01 × taille choisie),
// le déplace et le vise comme un modèle, et studio.js le dessine (ML.ext).

// --- briques de construction : x, y (bas de la forme), z, dimensions, couleur, matière, options ---
//   options : rot [rx, ry, rz] en degrés, s [sx, sy, sz] (étirement), det (nombre de côtés), tint, shine
const PB = (x, y, z, w, h, d, color, mat = 'uni', o = {}) => ({ k: 'box', p: [x, y + h / 2, z], d: [w, h, d], color, mat, ...o });
const PS = (x, y, z, r, color, mat = 'uni', o = {}) => ({ k: 'sph', p: [x, y, z], r, color, mat, ...o });   // y = centre
const PC = (x, y, z, r, h, color, mat = 'uni', o = {}) => ({ k: 'cyl', p: [x, y + h / 2, z], r, h, color, mat, ...o });
const PK = (x, y, z, r, h, color, mat = 'uni', o = {}) => ({ k: 'cone', p: [x, y + h / 2, z], r, h, color, mat, ...o });
const PT = (x, y, z, r, t, color, mat = 'uni', o = {}) => ({ k: 'torus', p: [x, y, z], r, t, color, mat, ...o });   // à plat

// couleurs courantes
const BOIS = '#a8743f', BOIS_F = '#6b4423', BLANC = '#f4f1ea', VERT = '#3f8f3a', VERT_F = '#2d6a2e', TERRE = '#c0643a',
  GRIS = '#8a8a8a', NOIR = '#222222', VITRE = '#9fd3f0', ROUGE = '#c9372c', JAUNE = '#f5c542', METAL = '#b8bcc2';

// quatre pieds aux coins d'un rectangle
const legs = (w, d, h, r, color, mat = 'uni', inset = 8) =>
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => PC(sx * (w / 2 - inset), 0, sz * (d / 2 - inset), r, h, color, mat));

// grille de fenêtres sur une façade (face avant, z = zf)
function windows(cols, rows, w, h, x0, y0, dx, dy, zf, color = VITRE) {
  const out = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++)
    out.push(PB(x0 + i * dx, y0 + j * dy, zf, w, h, 4, color, 'uni', { shine: 0.9 }));
  return out;
}

const OBJ_CATS = [['maison', 'Maison'], ['meubles', 'Meubles'], ['nature', 'Nature'], ['ville', 'Ville'], ['divers', 'Divers']];

const OBJETS = [
  // ---------- maison ----------
  { key: 'maison', name: 'Maison', cat: 'maison', ico: '🏠', parts: [
    PB(0, 0, 0, 240, 160, 200, '#e9dcc6', 'beton', { tint: true }),
    PK(0, 160, 0, 175, 110, '#8b3a2b', 'uni', { det: 4, rot: [0, 45, 0] }),
    PB(60, 170, -40, 26, 90, 26, '#7a3a2a', 'brique'),
    PB(0, 0, 101, 44, 90, 4, BOIS_F, 'bois'),
    PS(14, 45, 104, 3, JAUNE, 'uni', { shine: 1 }),
    ...windows(2, 1, 40, 40, -75, 80, 150, 0, 101),
    PB(0, 0, 112, 70, 6, 22, GRIS, 'beton'),
  ] },
  { key: 'cabane', name: 'Cabane', cat: 'maison', ico: '🛖', parts: [
    PB(0, 0, 0, 200, 120, 160, BOIS, 'bois'),
    PB(-52, 150, 0, 128, 10, 180, BOIS_F, 'bois', { rot: [0, 0, 35] }),
    PB(52, 150, 0, 128, 10, 180, BOIS_F, 'bois', { rot: [0, 0, -35] }),
    PB(0, 120, 0, 190, 6, 150, BOIS, 'bois'),
    PB(-40, 0, 81, 40, 80, 3, BOIS_F, 'bois'),
    PB(40, 55, 81, 36, 30, 3, VITRE, 'uni', { shine: 0.9 }),
  ] },
  { key: 'immeuble', name: 'Immeuble', cat: 'maison', ico: '🏢', parts: [
    PB(0, 0, 0, 160, 420, 140, '#b9b4aa', 'beton', { tint: true }),
    PB(0, 420, 0, 170, 10, 150, GRIS, 'beton'),
    PB(0, 0, 71, 50, 60, 3, '#333b44', 'uni', { shine: 0.8 }),
    ...windows(3, 5, 30, 40, -50, 90, 50, 64, 71),
  ] },
  { key: 'tour', name: 'Tour', cat: 'maison', ico: '🏰', parts: [
    PC(0, 0, 0, 60, 220, '#b9a58a', 'brique', { tint: true }),
    PK(0, 220, 0, 72, 110, '#4a5a8a'),
    PB(0, 0, 58, 34, 60, 6, BOIS_F, 'bois'),
    PB(0, 140, 58, 16, 34, 6, NOIR),
  ] },
  { key: 'mur', name: 'Mur', cat: 'maison', ico: '🧱', parts: [PB(0, 0, 0, 300, 150, 20, '#a54a32', 'brique')] },
  { key: 'porte', name: 'Porte', cat: 'maison', ico: '🚪', parts: [
    PB(0, 0, 0, 100, 210, 14, BLANC),
    PB(0, 0, 4, 84, 200, 10, BOIS_F, 'bois'),
    PS(30, 100, 12, 4, JAUNE, 'uni', { shine: 1 }),
  ] },
  { key: 'fenetre', name: 'Fenêtre', cat: 'maison', ico: '🪟', parts: [
    PB(0, 0, 0, 120, 10, 12, BLANC), PB(0, 110, 0, 120, 10, 12, BLANC),
    PB(-55, 10, 0, 10, 100, 12, BLANC), PB(55, 10, 0, 10, 100, 12, BLANC),
    PB(0, 10, 0, 6, 100, 10, BLANC), PB(0, 10, 0, 100, 100, 3, VITRE, 'uni', { shine: 1 }),
    PB(0, -4, 6, 130, 6, 20, BLANC),
  ] },
  { key: 'escalier', name: 'Escalier', cat: 'maison', ico: '🪜',
    parts: Array.from({ length: 7 }, (_, i) => PB(0, 0, 90 - i * 30, 120, 22 * (i + 1), 30, BOIS, 'bois')) },
  { key: 'cloture', name: 'Clôture', cat: 'maison', ico: '🚧', parts: [
    ...Array.from({ length: 6 }, (_, i) => PB(-125 + i * 50, 0, 0, 12, 90, 8, BLANC, 'bois', { tint: true })),
    PB(0, 25, -6, 270, 10, 4, BLANC, 'bois', { tint: true }), PB(0, 60, -6, 270, 10, 4, BLANC, 'bois', { tint: true }),
  ] },
  { key: 'colonne', name: 'Colonne', cat: 'maison', ico: '🏛️', parts: [
    PB(0, 0, 0, 70, 14, 70, '#ece9e2', 'marbre'), PC(0, 14, 0, 26, 220, '#ece9e2', 'marbre'),
    PB(0, 234, 0, 70, 14, 70, '#ece9e2', 'marbre'),
  ] },

  // ---------- meubles ----------
  { key: 'lit', name: 'Lit', cat: 'meubles', ico: '🛏️', parts: [
    PB(0, 0, 0, 160, 30, 210, BOIS, 'bois'),
    PB(0, 0, -103, 160, 100, 8, BOIS_F, 'bois'),
    PB(0, 30, 5, 150, 22, 195, BLANC, 'tissu', { tint: true }),
    PB(0, 52, -78, 110, 14, 36, '#ffffff', 'tissu', { tint: true }),
    PB(0, 52, 30, 152, 6, 130, '#3d5a80', 'tissu', { tint: true }),
  ] },
  { key: 'table', name: 'Table', cat: 'meubles', ico: '🍽️', parts: [PB(0, 72, 0, 160, 6, 90, BOIS, 'bois'), ...legs(160, 90, 72, 4, BOIS_F, 'bois')] },
  { key: 'chaise', name: 'Chaise', cat: 'meubles', ico: '🪑', parts: [
    PB(0, 44, 0, 44, 5, 44, BOIS, 'bois'), ...legs(44, 44, 44, 2.5, BOIS_F, 'bois', 4),
    PB(0, 49, -20, 44, 46, 4, BOIS, 'bois'),
  ] },
  { key: 'canape', name: 'Canapé', cat: 'meubles', ico: '🛋️', parts: [
    PB(0, 8, 0, 200, 34, 85, '#6c7a89', 'tissu', { tint: true }),
    PB(-48, 42, 6, 92, 12, 70, '#7d8b9a', 'tissu', { tint: true }), PB(48, 42, 6, 92, 12, 70, '#7d8b9a', 'tissu', { tint: true }),
    PB(0, 42, -34, 200, 46, 18, '#6c7a89', 'tissu', { tint: true }),
    PB(-94, 42, 0, 14, 26, 85, '#6c7a89', 'tissu', { tint: true }), PB(94, 42, 0, 14, 26, 85, '#6c7a89', 'tissu', { tint: true }),
    ...legs(190, 75, 8, 3, NOIR),
  ] },
  { key: 'bureau', name: 'Bureau', cat: 'meubles', ico: '🖥️', parts: [
    PB(0, 74, 0, 140, 4, 70, BOIS, 'bois'), PB(-66, 0, 0, 6, 74, 66, BOIS_F, 'bois'), PB(46, 0, 0, 44, 74, 66, BOIS_F, 'bois'),
    PB(46, 50, 34, 36, 14, 2, BOIS, 'bois'), PB(46, 25, 34, 36, 14, 2, BOIS, 'bois'),
    PB(-20, 78, -16, 56, 34, 3, NOIR, 'uni', { shine: 0.8 }), PB(-20, 78, -20, 8, 10, 8, NOIR),
  ] },
  { key: 'etagere', name: 'Étagère', cat: 'meubles', ico: '📚', parts: [
    PB(-48, 0, 0, 4, 180, 30, BOIS, 'bois'), PB(48, 0, 0, 4, 180, 30, BOIS, 'bois'),
    ...[0, 44, 88, 132, 176].map(y => PB(0, y, 0, 100, 4, 30, BOIS, 'bois')),
    ...[[-38, 4, 26, ROUGE], [-26, 4, 30, '#3d5a80'], [-14, 4, 24, VERT], [20, 48, 28, JAUNE], [32, 48, 32, '#a78bfa'],
      [-30, 92, 30, '#fb923c'], [-18, 92, 26, '#38bdf8'], [10, 136, 30, ROUGE], [22, 136, 24, VERT]]
      .map(([x, y, h, c]) => PB(x, y, 0, 10, h, 22, c)),
  ] },
  { key: 'armoire', name: 'Armoire', cat: 'meubles', ico: '🚪', parts: [
    PB(0, 0, 0, 110, 200, 55, BOIS, 'bois'), PB(0, 8, 28, 2, 186, 2, BOIS_F),
    PC(-8, 100, 29, 2, 20, METAL, 'metal', { rot: [0, 0, 0] }), PC(8, 100, 29, 2, 20, METAL, 'metal'),
  ] },
  { key: 'lampe', name: 'Lampe', cat: 'meubles', ico: '💡', parts: [
    PC(0, 0, 0, 18, 4, NOIR), PC(0, 4, 0, 2, 140, METAL, 'metal'),
    PK(0, 130, 0, 26, 34, '#f6e7b8', 'tissu', { tint: true }), PS(0, 136, 0, 7, '#fff6c8', 'uni', { shine: 1 }),
  ] },
  { key: 'tapis', name: 'Tapis', cat: 'meubles', ico: '🟫', parts: [PC(0, 0, 0, 110, 2, '#a2463a', 'tissu', { tint: true, det: 48 })] },
  { key: 'tele', name: 'Télé', cat: 'meubles', ico: '📺', parts: [
    PB(0, 0, 0, 140, 45, 40, BOIS_F, 'bois'), PB(0, 45, 0, 30, 4, 20, NOIR), PB(0, 49, 0, 6, 10, 6, NOIR),
    PB(0, 59, 0, 120, 70, 4, NOIR, 'uni', { shine: 0.9 }), PB(0, 63, 2.5, 112, 62, 1, '#1d3a5f', 'uni', { shine: 1 }),
  ] },
  { key: 'baignoire', name: 'Baignoire', cat: 'meubles', ico: '🛁', parts: [
    PB(0, 0, 0, 170, 55, 75, BLANC, 'uni', { shine: 0.8 }), PB(0, 50, 0, 150, 6, 58, VITRE, 'uni', { shine: 1 }),
    PC(-78, 55, 0, 3, 22, METAL, 'metal'),
  ] },
  { key: 'frigo', name: 'Frigo', cat: 'meubles', ico: '🧊', parts: [
    PB(0, 0, 0, 65, 180, 65, '#e8e8e8', 'metal', { tint: true }), PB(0, 120, 33, 63, 2, 2, GRIS),
    PB(-26, 130, 34, 4, 30, 3, GRIS), PB(-26, 60, 34, 4, 40, 3, GRIS),
  ] },

  // ---------- nature ----------
  { key: 'pot', name: 'Pot de fleur', cat: 'nature', ico: '🪴', parts: [
    PC(0, 0, 0, 20, 30, TERRE), PC(0, 30, 0, 23, 6, TERRE), PC(0, 33, 0, 19, 2, '#4a3222'),
    PC(0, 34, 0, 2, 30, VERT_F),
    PS(-10, 50, 4, 9, VERT, 'uni', { s: [1.4, 0.5, 0.8] }), PS(10, 56, -3, 9, VERT, 'uni', { s: [1.4, 0.5, 0.8] }),
    ...[[0, 68, 0], [-9, 64, 6], [8, 66, 6]].map(([x, y, z]) => PS(x, y, z, 6, '#f472b6')),
    PS(0, 68, 5, 2.5, JAUNE),
  ] },
  { key: 'arbre', name: 'Arbre', cat: 'nature', ico: '🌳', parts: [
    PC(0, 0, 0, 13, 120, BOIS_F, 'bois'),
    PS(0, 165, 0, 60, VERT), PS(-40, 140, 15, 42, VERT_F), PS(38, 145, -10, 45, VERT), PS(5, 200, -5, 40, VERT_F),
  ] },
  { key: 'sapin', name: 'Sapin', cat: 'nature', ico: '🌲', parts: [
    PC(0, 0, 0, 10, 40, BOIS_F, 'bois'),
    PK(0, 30, 0, 65, 90, VERT_F), PK(0, 80, 0, 50, 80, VERT_F), PK(0, 125, 0, 34, 70, VERT_F),
  ] },
  { key: 'palmier', name: 'Palmier', cat: 'nature', ico: '🌴', parts: [
    ...Array.from({ length: 6 }, (_, i) => PC(i * 3, i * 30, 0, 10 - i * 0.6, 30, '#9b7b52', 'bois', { tint: true })),
    ...[0, 72, 144, 216, 288].map(a => PB(15 + 48 * Math.cos(a * Math.PI / 180), 170, 48 * Math.sin(a * Math.PI / 180),
      100, 4, 22, VERT, 'uni', { rot: [0, -a, -22] })),
    PS(15, 178, 0, 10, '#6b4423'),
  ] },
  { key: 'buisson', name: 'Buisson', cat: 'nature', ico: '🌿', parts: [
    PS(0, 30, 0, 38, VERT), PS(-35, 22, 10, 28, VERT_F), PS(34, 24, -8, 30, VERT_F), PS(5, 55, -10, 26, VERT),
  ] },
  { key: 'fleur', name: 'Fleur', cat: 'nature', ico: '🌷', parts: [
    PC(0, 0, 0, 1.5, 50, VERT_F), PS(6, 20, 0, 6, VERT, 'uni', { s: [1.6, 0.4, 0.8] }),
    ...[0, 72, 144, 216, 288].map(a => PS(8 * Math.cos(a * Math.PI / 180), 54, 8 * Math.sin(a * Math.PI / 180), 6, ROUGE)),
    PS(0, 55, 0, 4, JAUNE),
  ] },
  { key: 'cactus', name: 'Cactus', cat: 'nature', ico: '🌵', parts: [
    PC(0, 0, 0, 18, 22, TERRE), PC(0, 22, 0, 12, 80, '#4c9a45'), PS(0, 102, 0, 12, '#4c9a45'),
    PC(-22, 50, 0, 6, 30, '#4c9a45'), PS(-22, 80, 0, 6, '#4c9a45'), PB(-14, 47, 0, 16, 8, 8, '#4c9a45'),
    PC(22, 60, 0, 6, 24, '#4c9a45'), PS(22, 84, 0, 6, '#4c9a45'), PB(14, 57, 0, 16, 8, 8, '#4c9a45'),
  ] },
  { key: 'rocher', name: 'Rocher', cat: 'nature', ico: '🪨', parts: [
    PS(0, 22, 0, 34, '#8f8d88', 'beton', { s: [1.3, 0.7, 1] }), PS(30, 14, 18, 20, '#7d7b76', 'beton', { s: [1.2, 0.7, 1] }),
    PS(-28, 12, -14, 16, '#9a9893', 'beton'),
  ] },
  { key: 'champignon', name: 'Champignon', cat: 'nature', ico: '🍄', parts: [
    PC(0, 0, 0, 9, 34, BLANC), PS(0, 38, 0, 28, ROUGE, 'uni', { s: [1, 0.6, 1], shine: 0.6 }),
    ...[[0, 54, 0], [-14, 46, 12], [15, 47, -8], [-6, 45, -18], [12, 44, 16]].map(([x, y, z]) => PS(x, y, z, 4.5, '#ffffff')),
  ] },

  // ---------- ville ----------
  { key: 'lampadaire', name: 'Lampadaire', cat: 'ville', ico: '🏮', parts: [
    PC(0, 0, 0, 12, 10, '#2f3a40'), PC(0, 10, 0, 4, 280, '#2f3a40', 'metal', { tint: true }),
    PB(18, 285, 0, 40, 4, 4, '#2f3a40'), PK(36, 262, 0, 14, 20, '#2f3a40'), PS(36, 262, 0, 8, '#fff2b0', 'uni', { shine: 1 }),
  ] },
  { key: 'banc', name: 'Banc', cat: 'ville', ico: '🪑', parts: [
    ...[-12, 0, 12].map(z => PB(0, 42, z, 160, 4, 10, BOIS, 'bois')),
    PB(0, 60, -20, 160, 10, 4, BOIS, 'bois'), PB(0, 76, -20, 160, 10, 4, BOIS, 'bois'),
    ...[-65, 65].flatMap(x => [PB(x, 0, 0, 6, 42, 36, '#2f3a40', 'metal'), PB(x, 42, -20, 6, 46, 4, '#2f3a40', 'metal')]),
  ] },
  { key: 'voiture', name: 'Voiture', cat: 'ville', ico: '🚗', parts: [
    PB(0, 20, 0, 200, 45, 90, ROUGE, 'uni', { shine: 0.9 }), PB(-10, 65, 0, 110, 40, 84, ROUGE, 'uni', { shine: 0.9 }),
    PB(-10, 68, 0, 112, 32, 86, VITRE, 'uni', { shine: 1, s: [0.98, 1, 1] }),
    ...[[-60, -45], [60, -45], [-60, 45], [60, 45]].map(([x, z]) => PC(x, 14, z, 22, 16, NOIR, 'uni', { rot: [90, 0, 0] })),
    PS(98, 45, 28, 6, '#fffbe0', 'uni', { shine: 1 }), PS(98, 45, -28, 6, '#fffbe0', 'uni', { shine: 1 }),
  ] },
  { key: 'stop', name: 'Panneau', cat: 'ville', ico: '🛑', parts: [
    PC(0, 0, 0, 3, 200, METAL, 'metal'), PC(0, 195, 4, 34, 3, ROUGE, 'uni', { det: 8, rot: [90, 0, 22.5] }),
    PC(0, 195, 6, 28, 1, '#ffffff', 'uni', { det: 8, rot: [90, 0, 22.5] }), PC(0, 195, 7, 24, 1, ROUGE, 'uni', { det: 8, rot: [90, 0, 22.5] }),
  ] },
  { key: 'feu', name: 'Feu tricolore', cat: 'ville', ico: '🚦', parts: [
    PC(0, 0, 0, 4, 220, '#2f3a40', 'metal', { tint: true }), PB(0, 220, 0, 30, 80, 24, '#2f3a40'),
    PS(0, 284, 12, 9, ROUGE, 'uni', { shine: 1 }), PS(0, 260, 12, 9, '#e0a020', 'uni', { shine: 1 }), PS(0, 236, 12, 9, '#38b04a', 'uni', { shine: 1 }),
  ] },
  { key: 'boite', name: 'Boîte aux lettres', cat: 'ville', ico: '📮', parts: [
    PC(0, 0, 0, 4, 90, GRIS, 'metal'), PB(0, 90, 0, 40, 30, 50, JAUNE, 'uni', { shine: 0.6 }),
    PC(0, 95, 0, 20, 50, JAUNE, 'uni', { rot: [90, 0, 0], s: [1, 1, 0.5] }), PB(0, 102, 26, 24, 3, 2, NOIR),
  ] },
  { key: 'fontaine', name: 'Fontaine', cat: 'ville', ico: '⛲', parts: [
    PC(0, 0, 0, 100, 30, '#d6d0c4', 'beton', { tint: true, det: 36 }), PC(0, 28, 0, 90, 3, VITRE, 'uni', { shine: 1, det: 36 }),
    PC(0, 30, 0, 12, 70, '#d6d0c4', 'beton', { tint: true }), PC(0, 100, 0, 40, 10, '#d6d0c4', 'beton', { tint: true, det: 28 }),
    PS(0, 120, 0, 10, VITRE, 'uni', { shine: 1 }),
  ] },
  { key: 'poubelle', name: 'Poubelle', cat: 'ville', ico: '🗑️', parts: [
    PC(0, 0, 0, 24, 70, '#2e7d4f', 'metal', { tint: true }), PC(0, 70, 0, 26, 6, '#245f3c'), PB(0, 76, 0, 18, 4, 4, NOIR),
  ] },

  // ---------- divers ----------
  { key: 'personnage', name: 'Personnage', cat: 'divers', ico: '🧍', parts: [
    PC(-10, 0, 0, 7, 85, '#2f4b7c'), PC(10, 0, 0, 7, 85, '#2f4b7c'),
    PB(0, 85, 0, 42, 60, 22, '#e5484d', 'tissu', { tint: true }),
    PC(-27, 92, 0, 5, 55, '#f0c8a0'), PC(27, 92, 0, 5, 55, '#f0c8a0'),
    PC(0, 145, 0, 6, 10, '#f0c8a0'), PS(0, 168, 0, 15, '#f0c8a0'),
  ] },
  { key: 'bonhomme', name: 'Bonhomme de neige', cat: 'divers', ico: '⛄', parts: [
    PS(0, 40, 0, 42, '#ffffff'), PS(0, 102, 0, 30, '#ffffff'), PS(0, 148, 0, 21, '#ffffff'),
    PK(0, 139, 20, 4, 18, '#f28c28', 'uni', { rot: [90, 0, 0] }),
    PS(-7, 154, 18, 2.5, NOIR), PS(7, 154, 18, 2.5, NOIR),
    PC(0, 164, 0, 20, 4, NOIR), PC(0, 166, 0, 13, 26, NOIR), PT(0, 128, 0, 20, 5, ROUGE),
  ] },
  { key: 'fusee', name: 'Fusée', cat: 'divers', ico: '🚀', parts: [
    PC(0, 20, 0, 24, 140, '#e8e8e8', 'metal', { tint: true }), PK(0, 160, 0, 24, 50, ROUGE),
    ...[0, 120, 240].map(a => PB(30 * Math.cos(a * Math.PI / 180), 20, 30 * Math.sin(a * Math.PI / 180), 22, 50, 4, ROUGE, 'uni', { rot: [0, -a, 0] })),
    PC(0, 100, 22, 9, 4, VITRE, 'uni', { rot: [90, 0, 0], shine: 1 }), PK(0, 0, 0, 16, 20, '#f28c28', 'uni', { rot: [180, 0, 0] }),
  ] },
  { key: 'robot', name: 'Robot', cat: 'divers', ico: '🤖', parts: [
    PB(-14, 0, 0, 18, 60, 20, METAL, 'metal'), PB(14, 0, 0, 18, 60, 20, METAL, 'metal'),
    PB(0, 60, 0, 60, 60, 36, '#8aa1b4', 'metal', { tint: true }), PB(-38, 70, 0, 12, 48, 12, METAL, 'metal'), PB(38, 70, 0, 12, 48, 12, METAL, 'metal'),
    PB(0, 124, 0, 40, 32, 30, '#8aa1b4', 'metal', { tint: true }), PS(-9, 142, 16, 5, '#38bdf8', 'uni', { shine: 1 }), PS(9, 142, 16, 5, '#38bdf8', 'uni', { shine: 1 }),
    PC(0, 156, 0, 1.5, 16, METAL), PS(0, 174, 0, 4, ROUGE),
  ] },
  { key: 'cadeau', name: 'Cadeau', cat: 'divers', ico: '🎁', parts: [
    PB(0, 0, 0, 60, 50, 60, '#a78bfa'), PB(0, 0, 0, 62, 51, 10, JAUNE), PB(0, 0, 0, 10, 51, 62, JAUNE),
    PT(-8, 56, 0, 8, 2.5, JAUNE, 'uni', { rot: [90, 0, 30] }), PT(8, 56, 0, 8, 2.5, JAUNE, 'uni', { rot: [90, 0, -30] }),
  ] },
  { key: 'gateau', name: 'Gâteau', cat: 'divers', ico: '🎂', parts: [
    PC(0, 0, 0, 40, 26, '#f3d3e0'), PC(0, 26, 0, 30, 22, '#f9e7ef'), PT(0, 26, 0, 38, 3, '#f472b6'),
    ...[-12, 0, 12].map(x => PC(x, 48, 0, 1.5, 12, '#38bdf8')), ...[-12, 0, 12].map(x => PS(x, 63, 0, 2.5, JAUNE, 'uni', { shine: 1 })),
  ] },
  { key: 'tasse', name: 'Tasse', cat: 'divers', ico: '☕', parts: [
    PC(0, 0, 0, 14, 22, BLANC, 'uni', { shine: 0.8 }), PC(0, 20, 0, 12, 1, '#5a3520'),
    PT(15, 11, 0, 6, 2, BLANC, 'uni', { rot: [90, 0, 0] }), PC(0, -1, 0, 22, 2, BLANC),
  ] },
  { key: 'ballon', name: 'Ballon', cat: 'divers', ico: '⚽', parts: [PS(0, 22, 0, 22, '#ffffff', 'damier', { shine: 0.5 })] },
  { key: 'globe', name: 'Globe', cat: 'divers', ico: '🌍', parts: [
    PC(0, 0, 0, 16, 4, BOIS_F, 'bois'), PC(0, 4, 0, 2, 20, METAL, 'metal'), PS(0, 46, 0, 22, '#3b82c4', 'uni', { shine: 0.6 }),
    PS(6, 52, 14, 9, '#4c9a45', 'uni', { s: [1.3, 1, 0.6] }), PS(-12, 40, 10, 7, '#4c9a45'),
  ] },
];
const OBJ = Object.fromEntries(OBJETS.map(o => [o.key, o]));

// --- géométrie ---

// demi-taille d'une pièce dans le repère de l'objet (ignore la rotation : boîte englobante large si tournée)
function partHalf(pt) {
  const s = pt.s || [1, 1, 1];
  let h;
  if (pt.k === 'box') h = [pt.d[0] / 2, pt.d[1] / 2, pt.d[2] / 2];
  else if (pt.k === 'sph') h = [pt.r, pt.r, pt.r];
  else if (pt.k === 'torus') h = [pt.r + pt.t, pt.t, pt.r + pt.t];
  else h = [pt.r, pt.h / 2, pt.r];
  h = h.map((v, i) => v * s[i]);
  if (pt.rot && (pt.rot[0] % 360 || pt.rot[2] % 360)) { const m = Math.hypot(...h); h = [m, m, m]; }
  else if (pt.rot && pt.rot[1] % 360) { const m = Math.hypot(h[0], h[2]); h = [m, h[1], m]; }   // tourné à plat : même hauteur
  return h;
}
function objBounds(parts) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const pt of parts) {
    const h = partHalf(pt);
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], pt.p[i] - h[i]); hi[i] = Math.max(hi[i], pt.p[i] + h[i]); }
  }
  return { lo, hi };
}

// crée l'élément de dessin d'un objet de la bibliothèque, base posée en pos (repère de la scène, mètres)
function makeObject(key, pos, size, yaw) {
  const o = OBJ[key];
  const parts = o.parts.map(pt => ({ ...pt, tint: !!pt.tint, alpha: 1 }));
  return { kind: 'object', key, name: o.name, pos, yaw, sc: 0.01 * size, parts, color: parts[0].color, alpha: 1 };
}

// la pièce sous le point q (repère de l'objet, cm) : la plus proche (0 = dedans), puis la plus petite
// (la porte plutôt que le mur), ou null
function partAt(it, q, t) {
  let best = null, bestD = Infinity, bestV = Infinity;
  for (const pt of it.parts) {
    const h = partHalf(pt);
    const d = Math.hypot(...h.map((v, i) => Math.max(0, Math.abs(q[i] - pt.p[i]) - v)));
    if (d > t) continue;
    const vol = h[0] * h[1] * h[2];
    if (d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && vol < bestV)) { best = pt; bestD = d; bestV = vol; }
  }
  return best;
}
function hitObject(it, q, t) {
  if (!it.bounds) it.bounds = objBounds(it.parts);
  const { lo, hi } = it.bounds;
  return q.every((v, i) => v > lo[i] - t && v < hi[i] + t) && !!partAt(it, q, t * 1.5);
}
// point de la scène -> repère de l'objet (cm)
const inObject = (it, pl) => ML.V.mul(ML.V.rotY(ML.V.sub(pl, it.pos), -it.yaw), 1 / it.sc);

// --- rendu (dans le repère de l'objet : la matrice du moteur porte déjà position, rotation et échelle) ---

function drawObjectParts(it) {
  for (const pt of it.parts) {
    push();
    translate(pt.p[0], pt.p[1], pt.p[2]);
    if (pt.rot) { rotateY(radians(pt.rot[1])); rotateX(radians(pt.rot[0])); rotateZ(radians(pt.rot[2])); }
    if (pt.s) scale(pt.s[0], pt.s[1], pt.s[2]);
    setMaterial(pt);
    if (pt.k === 'box') { if (textured(pt)) texturedBox(pt.d[0], pt.d[1], pt.d[2], 100); else box(...pt.d); }
    else if (pt.k === 'sph') sphere(pt.r, 24, 16);
    else if (pt.k === 'cyl') cylinder(pt.r, pt.h, pt.det || 24, 1);
    else if (pt.k === 'cone') cone(pt.r, pt.h, pt.det || 24, 1);       // pointe vers le haut
    else if (pt.k === 'torus') { rotateX(HALF_PI); torus(pt.r, pt.t, 24, 12); }
    pop();
  }
}

// objet hors du moteur (aperçu avant de le poser), avec un cadre fin autour
function drawObjectGhost(it) {
  const S = ML.scene, M = ML.M4;
  if (!it.bounds) it.bounds = objBounds(it.parts);
  const { lo, hi } = it.bounds;
  push();
  applyMatrix(...M.trs(S.pos, S.yaw, [S.s, S.s, S.s]));
  applyMatrix(...M.trs(it.pos, it.yaw, [it.sc, it.sc, it.sc]));
  ML.setLights();
  drawObjectParts(it);
  noLights();
  translate((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
  noFill();
  stroke(currentTheme().accent);
  strokeWeight(1.5);
  box(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  pop();
}

// --- palette : onglet Objets ---

const objUI = { cat: 'maison' };

function buildObjets(group, btn) {
  let g = group('', 'wrap cats', 'objets');
  OBJ_CATS.forEach(([k, l]) => btn(g, 'ocat', k, l));
  g = group('Objets <span>pince-en un, puis pince dans la scène pour le poser</span>', 'wrap objs', 'objets');
  OBJETS.forEach(o => { const b = btn(g, 'preset', o.key, `<i class="emo">${o.ico}</i>${o.name}`); b.dataset.cat = o.cat; });
  g = group('Avant de poser', 'wide', 'objets');
  slider(g, 'obj.scale');
  g = group('', 'actions', 'objets');
  btn(g, 'orot', '', icon('redo') + 'Tourner de 45°');
}

function refreshObjet(b) {
  const { kind, val } = b.dataset;
  if (kind === 'ocat') b.classList.toggle('on', objUI.cat === val);
  if (kind === 'preset') {
    b.hidden = b.dataset.cat !== objUI.cat;
    b.classList.toggle('on', state.tool === 'place' && state.preset === val);
  }
  if (kind === 'orot') b.innerHTML = icon('redo') + `Tourner de 45° <span class="deg">${Math.round(degrees(state.objRot)) % 360}°</span>`;
}

function objetsPress(kind, val) {
  if (kind === 'ocat') { objUI.cat = val; return true; }
  if (kind === 'preset') { state.preset = val; UI.pressButton('tool', 'place'); return 'done'; }
  if (kind === 'orot') { rotateNext(); return true; }
  return false;
}

function rotateNext() { state.objRot = (state.objRot + QUARTER_PI) % TWO_PI; }
