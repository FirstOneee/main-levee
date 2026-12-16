# Main Levée • dessiner l'espace à la main

## Le projet

**Main Levée** est une application de dessin en trois dimensions qu'on pilote avec ses mains, sans souris ni clavier. Le projet part de la détection des mains par ordinateur (MediaPipe) et la pousse jusqu'à la réalité virtuelle. Il existe en deux versions. La première tourne sur un simple ordinateur : la webcam filme la main, MediaPipe repère 21 points sur chaque main, et le programme reconnaît des gestes pour dessiner, choisir ses outils et faire tourner la scène. La seconde version tourne sur un casque Meta Quest et va plus loin. On y dessine directement dans l'espace qui nous entoure, en réalité virtuelle ou en passthrough, c'est-à-dire par-dessus sa vraie pièce, que le casque filme. Les créations restent fixées à leur place dans la pièce : on peut tourner autour, s'en approcher ou s'en éloigner. L'objectif est d'imaginer et d'esquisser un espace à taille réelle, aussi naturellement qu'on dessinerait sur une feuille.

## Version ordinateur (webcam)

Technologies : p5.js 1.11 (rendu 3D, moteur commun `moteur.js` avec le téléphone) et MediaPipe HandLandmarker (détection des mains).

Main qui dessine (la main droite, ou la seule main visible) :

| Geste | Action |
|---|---|
| Pincer pouce et index | Utiliser l'outil choisi |
| V (index et majeur) tenu immobile 0,5 s | Ouvrir ou fermer la palette |
| Palette ouverte : pincer sur un bouton | Cliquer le bouton (un rond sert de curseur) |
| Palette ouverte : pincer la barre du haut | Déplacer la palette |
| Palette ouverte : pincer une glissière et bouger la main | Régler (lumière, soleil, brillance, arrondi…) |
| Palette ouverte : pincer le fond et tirer | Faire défiler la palette |
| Poing bien fermé 1,2 s | Tout effacer (jamais pendant ou juste après un pincement) |
| Index et majeur tendus, glisser vite vers la gauche / la droite (n'importe quelle main) | Annuler / rétablir |

Main gauche (navigation ; les rôles s'inversent dans la palette, section Réglages). On se promène dans un grand espace noir au sol quadrillé, quasi infini (une salle de classe viendra plus tard) :

| Geste | Action |
|---|---|
| Poing fermé qui bouge | Se déplacer, comme un joystick : gauche / droite, haut / bas, poing vers l'écran = avancer, vers soi = reculer. Plus on s'éloigne du point de départ, plus on va vite |
| Main ouverte qui bouge | Tourner la tête (gauche, droite, haut, bas) |
| Les deux mains pincées | Écarter pour avancer, rapprocher pour reculer |

Palette, onglet Outils : pinceaux (crayon, pinceau, feutre, surligneur, plume, fusain, aquarelle, néon, craie), remplissage (on fait le tour d'une zone, elle se remplit), gomme, déplacer (on pince un dessin et on l'emmène où on veut), pipette, dupliquer, Matière (voir plus bas), règle (ligne droite aimantée sur les axes), cube, sphère, cylindre, cône, plan, modèles de référence transparents, 8 couleurs, 3 tailles, opacité, formes pleines ou en fil de fer, annuler, rétablir, exporter en .obj, vider. Une consigne près du curseur dit quoi faire à chaque étape (« Pince à un coin du cube », « Garde pincé, écarte, relâche pour poser »).

La palette a cinq onglets, qu'on choisit en pinçant (fichiers `studio.js` et `objets.js`) :

- **Outils** : les outils de dessin ci-dessus.
- **Objets** : une bibliothèque de 48 objets tout faits, rangés en cinq catégories. Maison : maison, cabane, immeuble, tour, mur, porte, fenêtre, escalier, clôture, colonne. Meubles : lit, table, chaise, canapé, bureau, étagère, armoire, lampe, tapis, télé, baignoire, frigo. Nature : pot de fleur, arbre, sapin, palmier, buisson, fleur, cactus, rocher, champignon. Ville : lampadaire, banc, voiture, panneau, feu tricolore, boîte aux lettres, fontaine, poubelle. Divers : personnage, bonhomme de neige, fusée, robot, cadeau, gâteau, tasse, ballon, globe. Les objets sont à taille réelle (un lit fait 2,1 m). On pince un objet, puis on pince dans la scène pour le poser : un aperçu encadré suit la main, l'objet tombe sur le sol ou sur le meuble en dessous (un pot de fleur sur une table), et garder pincé en glissant la main de côté le fait tourner (crans de 15°). Taille et rotation se règlent avant de poser (R au clavier tourne de 45°). Un objet posé se déplace, se duplique, se gomme et s'annule comme un dessin, et l'outil Matière repeint seulement la pièce visée (la porte, le toit, la couverture du lit…).
- **Matières** : comme dans Blender, on donne une matière aux cubes, plans, sphères, cylindres, cônes et aux pièces des objets : uni, bois, béton, brique, tissu, métal, marbre, damier. Les textures sont fabriquées par le programme (sans image à télécharger) et se raccordent sans couture : le motif garde sa taille sur un grand bloc. Chaque matière peut garder ses couleurs naturelles ou être teintée par la couleur choisie, et sa brillance se règle. Les nouvelles formes prennent la matière en cours ; l'outil **Matière** la donne à un dessin déjà posé (on pince, on peut passer sur plusieurs dessins d'affilée, annuler fonctionne).
- **Ambiance** : la scène autour du dessin. Sept ambiances fournies (Nuit, Studio, Plan, Atelier, Loft, Plein air, Crépuscule), et on crée les siennes : décor 360° (les panoramas Poly Haven du dossier `decors/`), couleur du fond, sol (grille infinie, ou estrade de 16 m unie, en bois, béton, marbre, damier, ou rien), lumière ambiante, force, hauteur et chaleur du soleil.
- **Thème** : les couleurs de l'interface. Cinq thèmes fournis (Papier, Nuit, Blender, Menthe, Contraste), et on crée les siens : on choisit la teinte à changer (fond, texte, accent), puis sa couleur, et l'arrondi des boutons.

Le moteur commun (`moteur.js`) reste le même pour le téléphone : l'ordinateur s'y branche par de petits points d'extension (`ML.ext` : dessin des matières et des objets, visée des objets, lumières). Les objets ne partent pas encore dans l'export .obj.

Retoucher une ambiance ou un thème fourni en crée une copie à soi (« Ma scène 1 », « Mon thème 1 ») : les modèles ne changent jamais. Les créations et les choix en cours restent dans le navigateur. Au clavier, en secours : T passe au thème suivant, E à l'ambiance suivante, R tourne l'objet à poser.

La profondeur est estimée d'après la taille de la main à l'image : plus la main est proche de la webcam, plus le trait est en avant. Le sol quadrillé et l'ombre du curseur aident à lire la profondeur.

## Version téléphone (remplace le casque)

En attendant un casque, le téléphone en fait office : la caméra arrière montre la pièce et on dessine dedans. Le gyroscope oriente la vue, donc les dessins restent accrochés à leur place quand on tourne le téléphone (le navigateur ne suit pas les déplacements à pied, surtout sur iPhone). Interface inspirée de Tilt Brush : la palette est sous le pouce de la main qui tient le téléphone, l'autre main peint.

| Geste | Action |
|---|---|
| Main devant la caméra, pincer pouce + index | Dessiner là où est la main (la profondeur vient de la taille de la main) |
| Index + majeur tendus, glisser vers la gauche / la droite | Annuler / rétablir |
| V tenu | Ouvrir ou fermer la palette |
| Poing tenu 1,2 s | Tout effacer |
| 1 doigt sur l'écran | Dessiner devant le téléphone (distance réglable) |
| 2 doigts | Déplacer, agrandir et tourner le dessin (seuils anti-faux mouvements, aimant sur la taille réelle) |
| Dessin tenu au doigt (Déplacer) + 2e doigt | Tourner et agrandir cet objet seulement |
| Tap à 2 doigts / 3 doigts | Annuler / rétablir |

Palette : onglets Pinceaux (mêmes outils que partout), Couleur (sélecteur teinte + saturation / luminosité, couleurs récentes), Outils (annuler, rétablir, vider, exporter en .obj, recentrer, distance du dessin au doigt). Opacité réglable dans l'onglet Couleur. Rendu en p5.js, même moteur que l'ordinateur (`moteur.js`). Taille du trait : curseur vertical continu au-dessus du bouton palette. La version webcam reste disponible sur téléphone en ajoutant `?ordi` au lien.

## Version casque (Meta Quest)

Technologies : three.js et WebXR, avec le suivi des mains natif du Quest (pas besoin de MediaPipe ici). Elle marche aussi avec les manettes.

- **Main gauche** : pincer pour dessiner et utiliser l'outil (manettes : gâchette gauche).
- **Main droite** : tourner la paume vers soi fait apparaître une petite barre au-dessus du poignet : Couleur, Pinceaux, Outils, Formes, Annuler, Rétablir (manettes : la barre suit la manette droite). Toucher un onglet (index gauche) ouvre un seul petit menu au-dessus de la barre ; on glisse le doigt sur les curseurs. Pincer la poignée du menu et tirer le pose où on veut dans l'espace. Maquette : Figma, cadre « VR • Menu compact V3 ». Aperçu sans casque : `vr.html?apercu=color` (ou `brush`, `tools`, `shapes`).
- **Se déplacer** : en vrai, en marchant. Pas de déplacement artificiel : repère `local-floor` (y = 0 au vrai sol, 1 unité = 1 m), le dessin reste à taille réelle et fixé dans la pièce. Outils › « Recaler » remet le dessin à taille réelle, au sol, et la palette au poignet (fait aussi à chaque entrée dans le casque).
- **Retoucher un objet** : le tenir avec l’outil Déplacer (main gauche), pincer la droite : écarter pour l’agrandir, tourner pour le pivoter. Lâcher la gauche : on continue de le déplacer. Tout s’annule.
- **Modes de travail** : Dessin, Formes, Objets, Focus. Raccourcis : pouce + majeur de la main du menu = mode suivant ; pouce + majeur de la main qui dessine = Focus, ou retour au mode d’avant. Manettes : stick gauche / droite = mode précédent / suivant, bouton de prise (côté) de la main qui dessine = Focus.
- **Focus** (outil Focus ou raccourci) : un rayon part de la main qui dessine ; pincer un élément le cible (cadre jaune, nom et hauteur au-dessus). Pincer ailleurs le déplace (il suit la main, collisions et aimant compris), l’autre main pincée le tourne et l’agrandit. La palette s’ouvre sur ses retouches : plus petit, plus grand, tourner de 45°, au sol (sur le meuble dessous ou le sol), dupliquer, peindre (sur un objet tout fait : seulement la pièce visée), supprimer, terminer. Tout s’annule. Aperçu sans casque : `vr.html?apercu=focus`.
- **Objets tout faits** (Formes › Objets) : la bibliothèque de l’ordinateur (`objets.js`, 48 objets en 5 catégories : maison, cabane, lit, table, chaise, arbre, sapin, voiture, lampadaire…), à taille réelle et **avec leurs couleurs**. Un aperçu transparent suit la main et se pose sur ce qu’il y a dessous (table, lit, ou le sol) ; pincer pour poser, tourné vers soi. Recolorer ne repeint que la pièce visée (la porte, le toit…). Sauvegardés pièce par pièce. Curseur **Taille** (×0,25 à ×3) pour choisir la taille avant de poser.
- **Vraie pièce** (détection des plans du Quest, si l’espace est configuré) : les objets se posent sur les vrais meubles (table, lit, canapé) et se calent dos aux vrais murs à moins de 35 cm, tournés vers la pièce ; un contour vert montre la surface ou le mur utilisé. « Au sol » du Focus s’en sert aussi.
- **Viser de loin** : Déplacer, Dupliquer, Gomme, Pipette et Recolorer ont un rayon quand la main ne touche rien ; pincer agit sur l’élément visé au bout (un élément attrapé de loin suit la main).
- **Grille aux pieds** (Réglages › Son et vue) : un disque de grille (10 cm, lignes fortes tous les 50 cm) qui suit la tête et s’efface au loin, pour juger le sol en marchant, en VR comme en passthrough. Aperçu sans casque : `vr.html?apercu=objets`.
- **Annuler / rétablir** : index + majeur tendus, glisser vite la main vers la gauche (annuler) ou la droite (rétablir), n'importe quelle main ; ignoré quand la main touche le menu. Manettes : A ou X annule, B ou Y rétablit. Annuler et Rétablir sont aussi dans la barre.
- **Deux modes** : passthrough (on dessine dans sa vraie pièce) ou VR (fond noir avec une grille au sol).
- **Couleur** : carré saturation / luminosité, barre de teinte, opacité, valeurs R V B et hex, pipette, 18 couleurs prêtes.
- **Pinceaux** (9) : crayon, pinceau, feutre, surligneur, plume, fusain, aquarelle, néon, craie. Taille continue de 2 à 50 mm, opacité. Chaque pinceau a son stabilisateur (le trait gomme les tremblements de la main) ; pinceau, plume et aquarelle ont des bouts effilés ; pinceau et plume s’affinent quand on va vite. Avec les manettes, la gâchette règle l’épaisseur comme une pression.
- **Outils** : peindre (remplir une zone), gomme, déplacer, pipette, dupliquer, recolorer (donne la couleur choisie à un dessin), focus, symétrie, recaler, vider, exporter en .glb.
- **Survol** (casque) : avec Déplacer, Dupliquer, Gomme, Pipette ou Recolorer, le dessin visé s’entoure d’un cadre qui bat doucement, avant même de pincer, et la consigne dit ce qui va se passer (« Pince pour l’attraper »). Couleur du cadre selon l’outil : bleu Déplacer, vert Dupliquer, rouge Gomme, blanc Pipette, la couleur choisie pour Recolorer. Un dessin tenu reste encadré.
- **Symétrie** (casque) : un plan vertical apparaît devant soi ; traits, remplissages, règles et formes sont reflétés de l’autre côté en direct (un second curseur montre où). Le reflet s’annule avec l’original.
- **Formes** : règle avec mesure en centimètres, cube, sphère, cylindre, cône, plan (dimensions affichées pendant le tracé), plein ou fil de fer. Modèles 3D (mannequin, chaise, canapé, renard) opaques, avec leurs textures.
- **Modèles de référence** (onglet Formes, aussi sur téléphone) : mannequin, chaise, canapé, renard. Posés au sol à 1,2 m, à 35 % d'opacité, pour dessiner par-dessus ; on les déplace, duplique, gomme ou annule comme un dessin. Fichiers dans `modeles/` (CC-BY 4.0, crédits dans `modeles/CREDITS.md`).
- **Dessins fixés dans la pièce** : ils ne suivent pas la tête.
- **Réglages** (5e onglet de la barre), en trois pages :
  - *Son et vue* : volume (0 = coupé), lumière (force, part d’ambiance, orientation du soleil), grille au sol, consignes, ombres des dessins au sol (aussi sur le vrai sol en passthrough), vibrations des manettes, « Dessiner à droite » (inverse les mains : dessin à droite, menu au poignet gauche), taille de la palette, **portée** (le point de tracé est avancé de 0 à 30 cm devant la main ou la manette, un fil fin le relie à la main).
  - *Monde* : **décor 360°** en mode VR (Atelier d’artiste, Loft, Ciel, Crépuscule ; le sol de la photo est posé au vrai sol), couleur du fond quand il n’y a pas de décor, **collisions** (un dessin qu’on déplace bute contre les autres et le sol, et glisse le long), **gravité** (ce qu’on lâche et les formes posées tombent et s’empilent ; les traits restent en l’air), **aimant à la grille** (formes, règle et déplacements tous les 5 cm). Chacun s’active ou non.
  - *Sauvegardes* : sauvegarde auto, trois emplacements (Sauver / Charger, avec confirmation avant de remplacer), export en fichier `.json`.
  - Les réglages et les sauvegardes restent dans le navigateur de l’appareil. Aperçu sans casque : `vr.html?apercu=settings`.

## Réglages et sauvegardes (casque)

- Code commun dans `reglages.js` : réglages gardés dans le navigateur (localStorage), petits sons synthétisés (aucun fichier audio) et vibrations, lumière et ombres, emplacements de sauvegarde. Le moteur des collisions et de la gravité est dans `core3d.js` (boîtes englobantes, dans le repère du dessin).
- Une sauvegarde décrit chaque dessin (points et rayons du trait, type de forme, couleur, position, rotation, taille, reflet miroir, modèle de référence), pas sa géométrie : quelques kilo-octets pour un dessin ordinaire.
- Sauvegarde auto : toutes les 5 secondes s’il y a eu un changement ; le dessin revient tout seul à la prochaine ouverture. Charger une sauvegarde remet l’historique à zéro (on ne peut pas annuler un chargement).

## Lancer le projet

En ligne, sans rien installer : https://firstoneee.github.io/main-levee/ (téléphone et ordinateur) et https://firstoneee.github.io/main-levee/vr.html (casque).

| Version | Commande | Adresse |
|---|---|---|
| Ordinateur | `npm run dev` | http://localhost:5173 |
| Téléphone | `npm run dev:tel` | https://IP-DU-MAC:5174 dans le navigateur du téléphone (même wifi) |
| Casque | `npm run dev:vr` | https://IP-DU-MAC:5174/vr.html dans le navigateur du Quest |

Le téléphone et le casque exigent HTTPS (sinon pas d'accès à la caméra). Le certificat est local (`npm run cert` pour le régénérer) : au premier accès, le navigateur du Quest signale un site non sécurisé, il faut choisir « Avancé » puis « Continuer ». L'adresse IP du Mac s'obtient avec `ipconfig getifaddr en0`.

## Limites actuelles

- Décors : panoramas de Poly Haven (CC0), réduits à 4096 × 2048, dans `decors/` (crédits dans `decors/CREDITS.md`). Dans le casque et sur ordinateur (onglet Ambiance).
- Les sauvegardes du casque restent dans le navigateur de l’appareil (export possible en fichier `.json`). La version webcam ne sauvegarde pas encore ses dessins (seuls ses thèmes, ambiances et choix de matière sont gardés).
- Sur ordinateur, la profondeur reste approximative, car une webcam ne mesure pas la distance.
- Casque : par défaut on dessine de la main gauche et le menu est au poignet droit (réglage pour inverser). On se déplace en marchant : il faut un espace dégagé (limites Guardian du Quest).
