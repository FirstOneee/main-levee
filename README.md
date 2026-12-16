# Main Levée • dessiner l'espace à la main

Une application de dessin en 3D qu'on pilote avec ses mains, sans souris ni clavier. La caméra repère tes mains (MediaPipe) et des gestes simples permettent de dessiner, choisir ses outils, tourner autour du dessin et zoomer. Elle marche sur ordinateur (webcam), sur téléphone (caméra frontale) et sur casque VR (WebXR).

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
- **Autre main ouverte qui bouge** : tourner autour du dessin. **Autre main pincée** : déplacer la scène.
- **Deux mains pincées** : écarter pour zoomer, rapprocher pour dézoomer.
- **Poing fermé 1,2 s** : tout effacer.

## Organisation du code

| Fichier | Rôle |
|---|---|
| `index.html` + `sketch.js` | Version ordinateur et téléphone (p5.js + MediaPipe) |
| `ar.html` + `ar.js` | Version téléphone : caméra arrière + gyroscope, remplace le casque (three.js + MediaPipe) |
| `vr.html` + `vr.js` | Version casque (three.js + WebXR) |
| `core3d.js` | Moteur de dessin 3D partagé par le casque et le téléphone (traits, formes, annuler) |
| `presentation/` | Slides de présentation du projet |

## Participer

1. Crée une branche : `git checkout -b ma-modif`
2. Fais ta modif, teste-la, puis ouvre une pull request.
3. Règle du projet : **toute modif de la version ordinateur doit être reportée pareil sur la version casque et téléphone**. Le dessin 3D commun est dans `core3d.js` : une modif là profite aux deux.

Une idée ou un bug : ouvre une issue sur GitHub.
