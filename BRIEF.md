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
| Poing bien fermé 1,2 s | Tout effacer (jamais pendant ou juste après un pincement) |
| Index et majeur tendus, glisser vite vers la gauche / la droite (n'importe quelle main) | Annuler / rétablir |

Main gauche (navigation ; les rôles s'inversent dans la palette, section Réglages). On se promène dans un grand espace noir au sol quadrillé, quasi infini (une salle de classe viendra plus tard) :

| Geste | Action |
|---|---|
| Poing fermé qui bouge | Se déplacer, comme un joystick : gauche / droite, haut / bas, poing vers l'écran = avancer, vers soi = reculer. Plus on s'éloigne du point de départ, plus on va vite |
| Main ouverte qui bouge | Tourner la tête (gauche, droite, haut, bas) |
| Les deux mains pincées | Écarter pour avancer, rapprocher pour reculer |

Palette : crayon, pinceau, remplissage (on fait le tour d'une zone, elle se remplit), gomme, déplacer (on pince un dessin et on l'emmène où on veut), règle (ligne droite aimantée sur les axes), cube, sphère, cylindre, 8 couleurs, 3 tailles, formes pleines ou en fil de fer, annuler, rétablir, vider. Une consigne près du curseur dit quoi faire à chaque étape (« Pince à un coin du cube », « Garde pincé, écarte, relâche pour poser »).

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
| 2 doigts | Déplacer et agrandir le dessin |
| Tap à 2 doigts / 3 doigts | Annuler / rétablir |

Palette : onglets Pinceaux (mêmes outils que partout), Couleur (sélecteur teinte + saturation / luminosité, couleurs récentes), Outils (annuler, rétablir, vider, exporter en .obj, recentrer, distance du dessin au doigt). Opacité réglable dans l'onglet Couleur. Rendu en p5.js, même moteur que l'ordinateur (`moteur.js`). Taille du trait : curseur vertical continu au-dessus du bouton palette. La version webcam reste disponible sur téléphone en ajoutant `?ordi` au lien.

## Version casque (Meta Quest)

Technologies : three.js et WebXR, avec le suivi des mains natif du Quest (pas besoin de MediaPipe ici). Elle marche aussi avec les manettes.

- **Main droite** : pincer pour utiliser l'outil.
- **Main gauche** : tourner la paume vers soi fait apparaître une petite barre au-dessus du poignet : Couleur, Pinceaux, Outils, Formes, Annuler, Rétablir. Toucher un onglet (index droit) ouvre un seul petit menu au-dessus de la barre ; on glisse le doigt sur les curseurs. Pincer la poignée du menu et tirer le pose où on veut dans l'espace. Maquette : Figma, cadre « VR • Menu compact V3 ». Aperçu sans casque : `vr.html?apercu=color` (ou `brush`, `tools`, `shapes`).
- **Se déplacer** : main gauche pincée, on attrape le dessin et on le déplace. Les deux mains pincées : écarter pour agrandir, rapprocher pour réduire, tourner pour faire pivoter.
- **Annuler / rétablir** : index + majeur tendus, glisser vite la main vers la gauche (annuler) ou la droite (rétablir), n'importe quelle main ; ignoré quand la main touche le menu. Manettes : A ou X annule, B ou Y rétablit. Annuler et Rétablir sont aussi dans la barre.
- **Deux modes** : passthrough (on dessine dans sa vraie pièce) ou VR (fond noir avec une grille au sol).
- **Couleur** : carré saturation / luminosité, barre de teinte, opacité, valeurs R V B et hex, pipette, 18 couleurs prêtes.
- **Pinceaux** (9) : crayon, pinceau, feutre, surligneur, plume, fusain, aquarelle, néon, craie. Taille continue de 2 à 50 mm, opacité.
- **Outils** : peindre (remplir une zone), gomme, déplacer, pipette, dupliquer, vider, exporter en .glb.
- **Formes** : règle avec mesure en centimètres, cube, sphère, cylindre, cône, plan (dimensions affichées pendant le tracé), plein ou fil de fer.
- **Modèles de référence** (onglet Formes, aussi sur téléphone) : mannequin, chaise, canapé, renard. Posés au sol à 1,2 m, à 35 % d'opacité, pour dessiner par-dessus ; on les déplace, duplique, gomme ou annule comme un dessin. Fichiers dans `modeles/` (CC-BY 4.0, crédits dans `modeles/CREDITS.md`).
- **Dessins fixés dans la pièce** : ils ne suivent pas la tête.

## Lancer le projet

En ligne, sans rien installer : https://firstoneee.github.io/main-levee/ (téléphone et ordinateur) et https://firstoneee.github.io/main-levee/vr.html (casque).

| Version | Commande | Adresse |
|---|---|---|
| Ordinateur | `npm run dev` | http://localhost:5173 |
| Téléphone | `npm run dev:tel` | https://IP-DU-MAC:5174 dans le navigateur du téléphone (même wifi) |
| Casque | `npm run dev:vr` | https://IP-DU-MAC:5174/vr.html dans le navigateur du Quest |

Le téléphone et le casque exigent HTTPS (sinon pas d'accès à la caméra). Le certificat est local (`npm run cert` pour le régénérer) : au premier accès, le navigateur du Quest signale un site non sécurisé, il faut choisir « Avancé » puis « Continuer ». L'adresse IP du Mac s'obtient avec `ipconfig getifaddr en0`.

## Limites actuelles

- Les dessins ne sont pas sauvegardés : ils disparaissent à la fin de la session.
- Sur ordinateur, la profondeur reste approximative, car une webcam ne mesure pas la distance.
- La version casque est pensée pour les droitiers (dessin à droite, menu à gauche).
