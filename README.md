# GenStudio

GenStudio est une file d'attente multi-utilisateurs de génération IA : images, édition d'image, vidéos MiniMax H3 et LTX-2.5, objets 3D et upscale. Il fonctionne sur un mini-PC Windows 11 avec un GPU NVIDIA de 24 Go et propose une PWA installable sur téléphone ou ordinateur.

**Licence : [CC BY-NC-SA 4.0](LICENSE)** — © Yormede. Réutilisation autorisée avec attribution, **pas d'usage commercial**, et toute version modifiée doit être partagée sous la même licence. Les modèles d'IA utilisés ont leurs propres licences : voir [docs/licences-tierces.md](docs/licences-tierces.md).

![Accueil mobile de GenStudio](docs/img/accueil-mobile.png)

## Captures

| Créer une vidéo tela avec l'aide intégrée | Galerie et filtres |
| --- | --- |
| ![Formulaire de création vidéo tela](docs/img/creation-video-tela.png) | ![Galerie mobile avec filtres](docs/img/galerie-filtres.png) |

| Administration et GPU en direct |
| --- |
| ![Administration mobile pendant un rendu tela](docs/img/administration-gpu.png) |

## Fonctionnalités

- File d'attente partagée : un seul rendu GPU à la fois, priorité par joker, annulation, modification d'un prompt en attente et remboursement du joker si l'annulation intervient avant le démarrage.
- Navigation par intention : **Image**, **Vidéo** et **Texte**, puis choix de la tâche, du modèle et du moteur. La vue simple garde les réglages essentiels ; « Réglages avancés » conserve tous les paramètres existants.
- Capacités déclarées par modèle et moteur : formats, références, qualité possible et durée réelle. Les modes MiniMax H3 exposent un curseur jusqu'à 15 s (362 images après alignement `17k + 5`), contrôlé côté interface et serveur.
- 27 modes intégrés, répartis entre ComfyUI et tela. GenStudio pilote une instance ComfyUI dédiée sur le port `8190`, séparée de Comfy Desktop (`8188`), et le moteur tela sur `18765`.
- Lanceur de LLM local dans **Texte** : six profils Qwen4/Bonsai versionnés, lancement et arrêt par l'administrateur, chat authentifié en streaming, priorité envers les générations ou le LLM, reprise automatique du profil GPU après la file.
- Modes image et édition avec Qwen-Image 2.1 et Ideogram 4.6 ; vidéo MiniMax H3 avec texte, image, références, extension, modification et doublage ; modes tela FL2VA et Ref2VA ; vidéo 1080p DWD UltraFrame ; LTX-2.5 ; objet 3D TRELLIS.2 ou Pixal3D ; upscale SeedVR2, RelayVSR, Real-ESRGAN ×2 et NVIDIA RTX Video Super Resolution.
- Estimation avant rendu : durée, VRAM, RAM disponible, blocs tela diffusés depuis la RAM, ralentissement estimé et alertes mémoire, à partir de l'historique des rendus réussis et de la taille réelle des modèles installés.
- PWA vanilla JavaScript : formulaire adaptatif, galerie avec recherche et filtres, profils de réglages, favoris, variante avec nouveau seed, réutilisation d'un rendu comme entrée, notification SSE et aide intégrée.
- Administration : comptes, rôles, mots de passe temporaires, jokers, journal d'audit, état du serveur et pilotage du mode jeu.
- Sécurité : sessions en cookie `HttpOnly`/`SameSite=Strict`, CSRF, limitation des tentatives, uploads vérifiés par signature, isolement des fichiers par propriétaire et route locale `/local/*` refusée derrière un proxy ou un tunnel.
- Rendu tela : les médias sont envoyés en data URI par lecture streamée, sans charger tout le fichier en RAM ; ComfyUI et tela ne partagent jamais le GPU simultanément.

## Les 27 modes

| Catégorie | Mode | Identifiant | Moteur | Modèle ou usage |
| --- | --- | --- | --- | --- |
| Image | Image rapide | `image-turbo` | ComfyUI | Qwen-Image 2.1 Turbo, texte vers image |
| Image | Image qualité | `image-quality` | ComfyUI | Qwen-Image 2.1 complet, 25 étapes |
| Image | Éditer une image | `image-edit` | ComfyUI | Qwen-Image 2.1 Edit, seconde image de référence optionnelle |
| Image | Éditer (rapide) | `image-edit-turbo` | ComfyUI | Qwen-Image 2.1 Turbo Edit |
| Image | Ideogram 4.6 | `image-ideogram` | ComfyUI | Ideogram 4.6 Dev, texte vers image, fort sur le texte |
| Image | Retouche Ideogram 4.6 | `image-ideogram-edit` | ComfyUI | Ideogram 4.6 Dev, retouche d'image avec conservation du reste |
| Vidéo | Vidéo rapide (tela) | `video-tela` | tela | MiniMax H3 FL2VA, texte vers vidéo avec son |
| Vidéo | Vidéo image → vidéo (tela) | `video-tela-i2v` | tela | MiniMax H3 FL2VA, image de départ et dernière image optionnelle |
| Vidéo | Vidéo références → vidéo (tela) | `video-tela-r2v` | tela | MiniMax H3 Ref2VA, 1 à 9 images, 0 à 2 vidéos guide et 1 audio de référence |
| Vidéo | Prolonger une vidéo (tela) | `video-tela-extend` | tela | Extension d'une vidéo existante avec audio verrouillé |
| Vidéo | Modifier une vidéo (tela) | `video-tela-edit` | tela | Vidéo canvas, masque PNG optionnel et force `denoise` |
| Vidéo | Doubler une vidéo (tela) | `video-tela-dub` | tela | Nouvelle piste audio Ref2VA, flux vidéo source recopié sans réencodage |
| Vidéo | Vidéo depuis texte | `video-t2v` | ComfyUI | MiniMax H3 FL2VA avec LoRA Pika, Turbo, DMAD ou sans LoRA |
| Vidéo | Vidéo depuis image | `video-i2v` | ComfyUI | MiniMax H3 FL2VA à partir d'une image |
| Vidéo | Vidéo depuis références | `video-r2v` | ComfyUI | MiniMax H3 Ref2VA avec 1 à 2 images de référence |
| Vidéo | Vidéo 1080p UltraFrame | `video-dwd` | ComfyUI | MiniMax H3 Ref2VA et adaptateur DWD UltraFrame |
| Vidéo | Vidéo LTX (texte) | `ltx-t2v` | ComfyUI | LTX-2.5 distillé, vidéo et son |
| Vidéo | Vidéo LTX (image) | `ltx-i2v` | ComfyUI | LTX-2.5 distillé, animation d'une image avec son |
| 3D | Objet 3D | `model-3d` | ComfyUI | TRELLIS.2 ou Pixal3D, image vers GLB texturé PBR |
| Upscale | Upscale image | `upscale-image` | ComfyUI | SeedVR2 7B, ×2 ou ×4 |
| Upscale | Upscale image Real-ESRGAN ×2 | `upscale-image-esrgan` | ComfyUI | Real-ESRGAN x2plus, ×2 |
| Upscale | Upscale image RTX (NVIDIA) | `upscale-image-rtx` | ComfyUI | NVIDIA RTX Video Super Resolution, ×1 à ×4 |
| Upscale | Upscale vidéo (SeedVR2) | `upscale-video` | ComfyUI | SeedVR2 3B, ×2 ou ×3 |
| Upscale | Upscale vidéo Real-ESRGAN ×2 | `upscale-video-esrgan` | ComfyUI | Real-ESRGAN x2plus, ×2 |
| Upscale | Upscale vidéo RTX (NVIDIA) | `upscale-video-rtx` | ComfyUI | NVIDIA RTX Video Super Resolution, ×1 à ×4 |
| Upscale | Upscale vidéo rapide ×2 | `upscale-video-fast-x2` | ComfyUI | RelayVSR ×2 |
| Upscale | Upscale vidéo ×4 (4K) | `upscale-video-fast-x4` | ComfyUI | RelayVSR ×4 |

## Démarrage rapide

1. Installer les prérequis détaillés dans [docs/installation.md](docs/installation.md) : Windows 11, GPU NVIDIA de 24 Go, RAM, Node 24, ComfyUI Desktop, tela, ffmpeg et, uniquement pour l'accès Internet, cloudflared.
2. Installer les dépendances du serveur :

   ```powershell
   cd C:\GenStudio\server
   npm ci
   ```

3. Créer `C:\GenStudio\config.json` à partir de [docs/configuration.md](docs/configuration.md) et adapter les chemins (ComfyUI, modèles, tela, ffmpeg).
4. Lancer le serveur :

   ```powershell
   cd C:\GenStudio\server
   npm start
   ```

   En production, la tâche planifiée `GenStudio-Server` lance `tools\run_server.cmd`. Les commandes d'exploitation sont documentées dans [docs/exploitation.md](docs/exploitation.md).
5. Ouvrir `http://127.0.0.1:8787`. Sur une base vide, GenStudio crée le compte administrateur `AHMI` et écrit son mot de passe temporaire dans `secrets\admin-initial-password.txt` ; le changement de mot de passe est imposé à la première connexion, puis le fichier doit être supprimé.
6. Vérifier l'état avec `tools\gs.cmd status`. Les modes dont les fichiers de modèles manquent restent désactivés jusqu'à leur installation.

## Documentation

- [Installation](docs/installation.md) : prérequis, modèles par mode, sources Hugging Face, nœuds personnalisés et première configuration.
- [Configuration](docs/configuration.md) : `config.json`, variables d'environnement et tâches planifiées.
- [Architecture](docs/architecture.md) : serveur Hono, SQLite, worker, ComfyUI/tela, estimation et SSE.
- [API](docs/api.md) : toutes les routes, authentification, CSRF, corps et réponses.
- [Applications](docs/apps.md) : format complet d'un mode ComfyUI ou tela et ajout d'un mode.
- [Exploitation](docs/exploitation.md) : `gs`, mode jeu, comptes, jokers, Cloudflare Access, sauvegardes, publication et dépannage.
- [Sécurité](docs/securite.md) : modèle de menace, mesures, tests et signalement d'une faille.
- [Licences tierces](docs/licences-tierces.md) : moteurs, modèles et nœuds tiers.
- [Guide débutant](TUTO.md) : parcours pas à pas de l'interface.

## Structure du dépôt

```text
server/src/        API Hono, SQLite, worker, ComfyUI, tela, estimation
server/apps/       un dossier par mode : app.json (tâche, capacités, inputs) + workflow.api.json
server/src/llm.mjs et server/llm-profiles.json  lanceur LLM local et profils versionnés
web/               PWA vanilla JavaScript
tools/             exploitation, conversion, téléchargement et tests
workflows/         modèles de workflows et fichiers d'origine
```

Les données d'exécution (`data/`, `secrets/`, `logs/`, `backups/`, `bench/`, `config.json`) ne sont pas versionnées. Les modèles ne sont pas inclus dans le dépôt.
