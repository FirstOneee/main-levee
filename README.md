# Main Levée • dessiner l'espace à la main

Une application de dessin en 3D qu'on pilote avec ses mains, sans souris ni clavier. La caméra repère tes mains (MediaPipe) et des gestes simples permettent de dessiner, choisir ses outils, tourner autour du dessin et zoomer. Elle marche sur ordinateur (webcam), sur téléphone (caméra arrière) et sur casque VR (WebXR).

Le détail du projet, des gestes et des outils est dans [BRIEF.md](BRIEF.md).

**Version de démonstration : l'ordinateur (webcam).** C'est elle que nous présentons et que nous continuons d'améliorer en priorité. Le casque VR est un bonus, amélioré quand l'ordinateur est prêt. La version téléphone reste en ligne mais n'évolue plus (corrections seulement).

## Essayer tout de suite (sans rien installer)

- **Ordinateur** (webcam), la démo : https://firstoneee.github.io/main-levee/
- **Casque VR** (bonus) : https://firstoneee.github.io/main-levee/vr.html
- **Téléphone** (n'évolue plus : on vise la pièce et on dessine dedans) : même lien que l'ordinateur, ouvert sur un téléphone. Sur téléphone, la version webcam reste dispo avec `?ordi` à la fin du lien.

Autorise la caméra (et les mouvements sur iPhone). Sur téléphone : tiens-le d'une main, mets l'autre devant la caméra et pince pour dessiner, ou dessine au doigt.

## Installer

Il faut [Node.js](https://nodejs.org) (version 18 ou plus) et git.

```bash
git clone https://github.com/FirstOneee/main-levee.git
cd main-levee
npm install
```

## Lancer

| Où | Commande | Ouvrir |
|---|---|---|
| Ordinateur | `npm run dev` | http://localhost:5173 |
| Téléphone | `npm run cert` (une seule fois), puis `npm run dev:tel` | https://IP-DE-TON-ORDI:5174 sur le téléphone |
| Casque VR | `npm run cert` (une seule fois), puis `npm run dev:vr` | https://IP-DE-TON-ORDI:5174/vr.html dans le navigateur du casque |

- Autorise l'accès à la caméra quand le navigateur le demande.
- Téléphone et casque : ils doivent être sur le même wifi que l'ordinateur. Le certificat est local, donc le navigateur affiche un avertissement : choisis « Avancé » puis « Continuer ».
- Pour trouver l'IP de ton ordi : `ipconfig getifaddr en0` sur Mac, `ipconfig` sur Windows.
- Sur téléphone, pose-le face à toi pour avoir les deux mains libres.

## Les gestes en bref

- **Pincer pouce + index** : dessiner avec l'outil choisi.
- **V (index + majeur) tenu immobile** : ouvrir la palette (sur casque : tourner la paume gauche vers soi).
- **Index + majeur tendus, glisser vite vers la gauche** : annuler. **Vers la droite** : rétablir.
- **Tout effacer** : uniquement dans la palette (Outils › Vider, à confirmer).
- **Distance d'écriture (ordinateur)** : palette, onglet Outils, glissière « Distance » (de 0,5 à 6 m), ou touches **+** / **-**. Casque : Réglages, « Portée » (jusqu'à 1,5 m devant la main).
- **Casque** : V tenu immobile = le menu s'ouvre devant soi ; un petit menu ouvert reste affiché jusqu'à ce qu'on choisisse quelque chose.
- **Casque, portée au vol** : pendant qu'on dessine, l'autre main pince et avance (le trait part plus loin) ou recule (plus près), jusqu'à 1,5 m. Lâcher garde la portée.
- **Casque, poser le menu** : pincer la poignée sous la barre (avec n'importe quelle main) et lâcher où on veut, au-dessus de soi ou sur le côté. « Me suit » : il garde sa place par rapport à soi quand on marche ou tourne. « Fixé ici » : il reste dans la pièce. « Au poignet » le remet sur la main. Un V tenu le ramène devant soi s'il est hors de vue.
- **Se déplacer (ordinateur), il faut deux mains** : la main qui dessine se pose à plat, l'autre bouge. **Poing fermé** : se déplacer, comme un joystick. **Main ouverte** : tourner la tête. Avec une seule main, la caméra ne bouge jamais. La main qui dessine est la droite par défaut (inversable dans la palette, Réglages).

## Organisation du code

| Fichier | Rôle |
|---|---|
| `moteur.js` | Moteur de dessin 3D en p5.js, partagé par l'ordinateur et le téléphone (traits, formes, modèles, annuler, export .obj, pont WebXR du mode pièce) |
| `index.html` + `sketch.js` | Version ordinateur (p5.js + MediaPipe) |
| `ar.html` + `ar.js` | Version téléphone : caméra arrière + gyroscope, remplace le casque (p5.js + MediaPipe, mode pièce en WebXR) |
| `vr.html` + `vr.js` + `core3d.js` | Version casque, restée en three.js + WebXR (`core3d.js` est son moteur) |
| `modeles/` | Modèles de référence : `.obj` (silhouettes, ordinateur et téléphone) et `.glb` (casque) |

La présentation du projet, la charte graphique et la doc « Comment ça marche » sont dans Figma, fichier « dessin », pages « Présentation », « Charte graphique » et « Doc • Comment ça marche ».

## Mesurer la fiabilité des gestes

Version ordinateur : touche **B** (ou `?banc` à la fin du lien). L'app demande 20 fois chaque geste (pincement, V, poing) dans le désordre, regarde pendant une seconde ce qu'elle reconnaît, puis affiche le taux de réussite et les gestes confondus. Pendant le banc, les gestes ne déclenchent rien.

- **L** : changer la lumière notée (jour, lampe, pénombre). Chaque lumière garde ses propres résultats.
- **X** : effacer les résultats de la lumière en cours. **Échap** : fermer.
- Les résultats restent dans le navigateur. `rapport()` dans la console les affiche aussi.

Résultats mesurés :

| Lumière | Pincement | V | Poing |
|---|---|---|---|
| Jour | à mesurer | à mesurer | à mesurer |
| Lampe | à mesurer | à mesurer | à mesurer |
| Pénombre | à mesurer | à mesurer | à mesurer |

## Équipe

| Membre | Part du travail |
|---|---|
| Kilian Ravet | Code, avec Jean-José : base des trois versions, moteur commun p5.js (`moteur.js`), version téléphone, menu du casque (barre au poignet, menu qu'on pose), gestes (annuler au glissé, V, navigation à deux mains), banc d'essai des gestes |
| Jean-José [nom] | Code, avec Kilian : atelier de la version ordinateur (objets tout faits, matières, ambiances, thèmes), réglages et sauvegardes, décors 360°, casque (dessin main gauche et menu main droite, déplacement en marchant, mode Focus, objets en couleur, vraie pièce) |
| Swann [nom] | Toute la direction artistique : identité visuelle, charte graphique, couleurs et typographies, rendu de l'interface |

## Usage de l'IA

Une grande partie du code, des tests automatiques et des supports (slides, charte graphique, documentation Figma) a été écrite avec l'assistant **Claude** (Anthropic), utilisé dans **Claude Code**, à partir de nos consignes. Nous avons décidé des fonctionnalités, des gestes et de la direction graphique, testé chaque version à la main (webcam, téléphone, casque) et demandé les corrections. [À compléter : autres outils d'IA utilisés, et ce qui a été fait sans IA.]

Ressources externes : détection des mains MediaPipe (Google), bibliothèques p5.js et three.js, décors 360° Poly Haven (CC0, voir `decors/CREDITS.md`).

## Participer

1. Crée une branche : `git checkout -b ma-modif`
2. Fais ta modif, teste-la, puis ouvre une pull request.
3. Règle du projet : **les nouveautés vont d'abord sur la version ordinateur** (la démo). Le casque peut les recevoir ensuite, en bonus ; il a son propre moteur `core3d.js` (three.js), une fonction de dessin s'y écrit donc à part. Le téléphone partage `moteur.js` avec l'ordinateur mais n'évolue plus : on n'y fait que des corrections.

Une idée ou un bug : ouvre une issue sur GitHub.
