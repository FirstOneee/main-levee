# Main Levée • dessiner l'espace à la main

Une application de dessin en 3D qu'on pilote avec ses mains, sans souris ni clavier. La caméra repère tes mains (MediaPipe) et des gestes simples permettent de dessiner, choisir ses outils, tourner autour du dessin et zoomer. Elle marche sur ordinateur (webcam), sur téléphone (caméra arrière) et sur casque VR (WebXR).

Le détail du projet, des gestes et des outils est dans [BRIEF.md](BRIEF.md).

## Essayer tout de suite (sans rien installer)

- **Téléphone** (remplace le casque : on vise la pièce et on dessine dedans) : https://firstoneee.github.io/main-levee/
- **Ordinateur** (webcam) : même lien. Sur téléphone, la version webcam reste dispo avec `?ordi` à la fin du lien.
- **Casque VR** : https://firstoneee.github.io/main-levee/vr.html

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
- **Casque, les mains** : la main qui dessine porte aussi le menu (paume vers soi) ; l'autre main appuie sur les boutons et ne dessine jamais. « Dessin + menu à droite » dans les Réglages inverse les deux.
- **Casque, pinceaux** : Pinceau et Plume font un trait plat tourné vers soi, avec pleins et déliés selon la vitesse ; Crayon fin et lisse.
- **Casque, couleurs** : carré + teinte qu'on peut tenir du doigt sans rester collé au menu, pipette, et rangée des couleurs récentes.
- **Casque, portée au vol** : pendant qu'on dessine, l'autre main pince et avance (le trait part plus loin) ou recule (plus près), jusqu'à 1,5 m. Lâcher garde la portée.
- **Casque, poser le menu** : pincer le menu n'importe où (avec n'importe quelle main ; toucher du doigt = appuyer sur un bouton) et lâcher où on veut, au-dessus de soi ou sur le côté. « Me suit » : il garde sa place par rapport à soi quand on marche ou tourne. « Fixé ici » : il reste dans la pièce. « Au poignet » le remet sur la main. Un V tenu le remet sur la main.
- **Casque, aide** : un rappel discret en bas à gauche ; lever le petit doigt (seul) affiche la liste de toutes les commandes.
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
| Kilian Ravet | [à compléter] |
| Jean-José [nom] | [à compléter] |
| Swann [nom] | [à compléter] |

## Usage de l'IA

Une grande partie du code, des tests automatiques et des supports (slides, charte graphique, documentation Figma) a été écrite avec l'assistant **Claude** (Anthropic), utilisé dans **Claude Code**, à partir de nos consignes. Nous avons décidé des fonctionnalités, des gestes et de la direction graphique, testé chaque version à la main (webcam, téléphone, casque) et demandé les corrections. [À compléter : autres outils d'IA utilisés, et ce qui a été fait sans IA.]

Ressources externes : détection des mains MediaPipe (Google), bibliothèques p5.js et three.js, décors 360° Poly Haven (CC0, voir `decors/CREDITS.md`).

## Participer

1. Crée une branche : `git checkout -b ma-modif`
2. Fais ta modif, teste-la, puis ouvre une pull request.
3. Règle du projet : **toute modif de la version ordinateur doit être reportée pareil sur la version casque et téléphone**. Ordinateur et téléphone partagent `moteur.js` (p5.js) ; le casque a son propre moteur `core3d.js` (three.js), une fonction de dessin s'écrit donc dans les deux.

Une idée ou un bug : ouvre une issue sur GitHub.
