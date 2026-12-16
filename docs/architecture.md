# Architecture de GenStudio

## Vue d'ensemble

GenStudio est un serveur Node.js unique (Hono) qui sert la PWA, expose l'API, conserve l'état dans SQLite et exécute les rendus dans un worker interne. Le worker ne lance qu'un job GPU à la fois et choisit le moteur ComfyUI ou tela selon le manifeste du mode.

```mermaid
flowchart LR
  B["Navigateur / PWA"] -->|"HTTPS via Cloudflare Access ou tailnet"| H["Hono 127.0.0.1:8787"]
  H -->|"web/ statique + SPA"| B
  H -->|"GET /api/events : SSE"| B
  H -->|"sessions, jobs, uploads, profils, jokers, audit"| DB[("SQLite data/genstudio.db")]
  H -->|"POST /api/jobs"| W["Worker interne (1 job à la fois)"]
  W -->|"priorité DESC, created_at ASC"| DB
  W -->|"mode ComfyUI"| C["ComfyUI dédié 127.0.0.1:8190"]
  W -->|"mode tela"| T["tela 127.0.0.1:18765"]
  C -->|"exclusif"| G["RTX 3090 24 Go"]
  T -->|"exclusif"| G
  W -->|"sorties"| O[("data/outputs/<jobId>")]
  H -->|"uploads vérifiés"| U[("data/uploads/<userId>")]
  C -->|"input/output ComfyUI"| F[("data/comfy")]
```

## Composants

### PWA et API

- `web/` est une application vanilla JavaScript sans étape de build. Le service worker `web/sw.js` met en cache uniquement la coque (`/`, CSS, JS, aide, icône, manifeste) avec une stratégie *network first* ; les requêtes `/api/` et `/local/` ne sont jamais mises en cache.
- `server/src/routes.mjs` construit l'application Hono : authentification par cookie, CSRF, validation des entrées, routes API, SSE et contrôle local `/local/*`.
- `server/src/index.mjs` initialise les dossiers, crée `secrets/local.token` s'il manque, amorce le compte administrateur sur une base vide, charge les manifests, démarre le moniteur GPU et le worker, puis écoute sur `config.host:config.port` (`127.0.0.1:8787` par défaut).

### Stockage SQLite

`server/src/db.mjs` utilise `node:sqlite` avec le mode WAL et les tables suivantes :

| Table | Contenu principal |
| --- | --- |
| `users` | comptes, rôle, état désactivé, solde et quota de jokers, limite de file, changement de mot de passe obligatoire |
| `sessions` | empreinte SHA-256 du jeton de session, utilisateur, expiration, user-agent |
| `jobs` | mode, paramètres JSON, statut, priorité, joker utilisé, progression, stade, sortie, erreur, favori, dates |
| `uploads` | identifiant, propriétaire, chemin, type, MIME, taille, dimensions |
| `profiles` | presets de réglages nommés par utilisateur |
| `joker_ledger` | historique des débits, crédits et remboursements de jokers |
| `audit` | actions de connexion, jobs, comptes, état serveur et jokers, avec IP |
| `settings` | état serveur, règles de jokers, moyennes de durée, moteur chargé |

Les statuts d'un job sont `queued`, `running`, `done`, `failed` et `cancelled`. Un job laissé en `running` par un arrêt brutal est remis en `queued` au démarrage du worker.

### Worker et moteurs

- Le worker (`server/src/queue.mjs`) tourne dans le même processus Node et vérifie la file toutes les secondes.
- L'ordre de sélection est `priority DESC, created_at ASC`. Un joker donne la priorité `1` ; l'administrateur peut régler une priorité de `0` à `9`.
- Un job tela utilise `buildTela` puis `POST /v1/videos` sur `127.0.0.1:18765`, avec polling `GET /v1/videos/:id` et téléchargement `GET /v1/videos/:id/content`.
- Un job ComfyUI dépose les uploads dans `data/comfy/input`, envoie le prompt à `POST /prompt` sur `127.0.0.1:8190`, suit la progression par WebSocket et polling de `/history/:id`, puis récupère les sorties par `/view`.

## Cycle d'un job

1. **Création** : un client authentifié envoie `POST /api/jobs` avec `appId`, `params` et éventuellement `useJoker`. Le serveur valide les paramètres contre `app.json`, vérifie la disponibilité des modèles et l'appartenance des uploads. La limite de file, l'insertion dans `jobs` et le débit éventuel d'un joker sont faits dans une transaction SQLite `BEGIN IMMEDIATE`.
2. **Mise en file** : le job est inséré avec `status = 'queued'`, `priority = 0` ou `1`, `used_joker`, et l'événement SSE `queue` est émis.
3. **Sélection** : quand l'état est `online` et qu'aucun job n'est actif, le worker prend le premier job `queued` par priorité puis ancienneté.
4. **Préparation du moteur** :
   - pour ComfyUI, si ComfyUI n'est pas vivant, le worker arrête tela (`stopTela`) puis démarre ComfyUI (`startComfy`) ;
   - pour tela, si ComfyUI est vivant, le worker arrête ComfyUI (`stopComfy`), puis appelle `ensureTela` avec le checkpoint et le LoRA requis.
5. **Exécution** :
   - ComfyUI : uploads vérifiés, construction du prompt depuis le workflow, envoi, suivi de progression, récupération des fichiers ;
   - tela : vérification des uploads et de leur propriétaire, conversion en data URI streamés, envoi de la requête, polling, téléchargement de la vidéo.
6. **Finalisation** : les fichiers sont rangés dans `data/outputs/<jobId>/`. Le job passe à `done`, `failed` ou `cancelled`, la durée réelle est enregistrée dans `app_durations`, et les événements SSE `queue` puis `done` sont émis.
7. **Annulation** : un job `queued` est annulé directement ; si un joker était utilisé, il est remboursé exactement une fois. Un job `running` est interrompu auprès du moteur ; un arrêt pour mode jeu remet le job en file au lieu de le supprimer.

## États du serveur et file

| État | Effet sur le worker | Effet sur les moteurs | File |
| --- | --- | --- | --- |
| `online` | Exécute les jobs dans l'ordre de priorité | Démarre le moteur requis par le prochain job ; ComfyUI peut aussi démarrer au boot si `comfy.autostart` est actif | Les jobs avancent |
| `paused` | Ne prend plus de nouveau job | ComfyUI reste chargé ; un job déjà actif continue | Conservée |
| `offline` | Interrompt le job actif et le remet en file ; ne prend aucun job | `stopComfy` et `stopTela` sont appelés pour libérer la VRAM | Conservée |

`tools\gs.cmd off` correspond à `offline`, `on` à `online`, `pause` à `paused`. Le passage à `online` ne démarre pas immédiatement ComfyUI : le moteur est lancé à la demande par le prochain job.

## Partage du GPU entre ComfyUI et tela

GenStudio applique une règle stricte : **un seul rendu et un seul moteur lourd à la fois**.

- Une seule boucle de worker traite les jobs ; il n'y a jamais deux rendus simultanés.
- Avant un job ComfyUI, `stopTela` est appelé si tela répond encore ; tela est arrêté par `taskkill` sur son arbre de processus et sur les éventuels `tela.exe` orphelins.
- Avant un job tela, `stopComfy` est appelé si ComfyUI répond ; il ferme le WebSocket, tue l'arbre du processus et tout processus qui écoute sur le port ComfyUI configuré (`8190` par défaut).
- `ensureTela` conserve le processus si le couple `[checkpoint, lora]` est déjà chargé et vivant ; sinon il arrête tela et le relance. Le changement de LoRA ou de version du modèle provoque donc un redémarrage du moteur.
- Au démarrage du serveur, ComfyUI n'est lancé automatiquement que si `config.comfy.autostart` vaut `true`, que l'état est `online` et que le prochain job éventuel de la file n'est pas un job tela (`hasQueuedTelaJob` examine `nextJob()`). Un mode jeu `offline` libère la VRAM ; Comfy Desktop sur `8188` reste un processus séparé que GenStudio ne pilote pas.

## Estimation de la durée et de la mémoire

`POST /api/estimate` s'appuie sur `server/src/estimate.mjs`, sans lancer de rendu.

### Durée

- Le volume de travail combine méga-pixels, nombre d'images, nombre d'étapes et un facteur de complexité lié aux images/vidéos/audios de référence et aux modes d'édition. Les valeurs sont extraites des options du manifeste (`frames`, `steps`, `size`, `megapixels`) ou, à défaut, des valeurs par défaut.
- Le coefficient de durée est la médiane d'un historique de rendus réussis (jusqu'à 600 jobs), regroupé par `application + LoRA + étapes + modèle`, puis par `application + LoRA`, puis par application. Le calcul normalise chaque job par son facteur de ralentissement mémoire pour éviter de compter deux fois l'offload.
- Un coût de démarrage est ajouté si le moteur ou le LoRA chargé diffère : `30 s` pour tela, `20 s` pour ComfyUI, `56 s` pour `video-dwd`.
- Sans historique, un coefficient initial dérivé de `estSeconds` du manifeste sert de repli.
- La durée finale estime `work × coefficient × facteur d'offload + démarrage`, avec un minimum d'une seconde. C'est une estimation, pas une garantie : une charge concurrente, une température élevée ou un redémarrage de moteur peuvent la modifier.

### VRAM et RAM

- Les tailles réelles des fichiers de modèles sont lues dans `config.modelsDir`.
- Le pic VRAM est estimé par étapes : `max(encodeur texte, DiT ou modèle principal + activations, VAE)`, au lieu d'additionner tous les fichiers simultanément.
- Pour tela, le budget par défaut est `22gb` de VRAM et `20gb` de RAM. Le modèle est découpé en 50 blocs ; au-delà du budget utile, le nombre de blocs diffusés depuis la RAM, le ring buffer et le ralentissement sont estimés. Les seuils renvoyés sont `green` (jusqu'à 6 blocs diffusés et RAM suffisante), `orange` (7 à 20 blocs ou RAM serrée) et `red` (plus de 20 blocs ou RAM insuffisante).
- Pour ComfyUI, le passage en `orange` commence au-delà de `23 Go` estimés et le rouge au-delà de `28 Go`, ou si la RAM libre est insuffisante.
- La RAM libre et totale sont lues en direct sur l'hôte (`os.freemem()` et `os.totalmem()`) et renvoyées dans `ramFreeGB` et `ramTotalGB`.

La réponse contient notamment `seconds`, `vramGB`, `ramGB`, `level`, `offload`, `partialOffload`, `offloadFactor`, `slowdownPct`, `streamedBlocks`, `totalBlocks`, `warnings`, `notes`, `startupSeconds`, `calibration` et `details`. Voir [api.md](api.md).

## SSE et télémétrie

- Le navigateur ouvre `GET /api/events` après connexion. Hono maintient un flux `text/event-stream` avec un maximum de 8 connexions simultanées par utilisateur.
- Événements émis :
  - `queue` : état serveur et file ordonnée ; les prompts des autres utilisateurs sont retirés (`redactQueue`), sauf pour un administrateur ;
  - `progress` : étape et progression d'un job actif ;
  - `gpu` : métriques GPU, envoyées uniquement aux administrateurs ;
  - `done` : job terminé, envoyé à son propriétaire et aux administrateurs ;
  - `ping` : toutes les 20 s, avec vérification que la session est toujours valide.
- Le moniteur GPU exécute `nvidia-smi` toutes les 2 s lorsqu'un job est actif ou qu'un administrateur écoute le panneau GPU, et toutes les 30 s sinon. Il tient à jour les métriques de `/api/status` et écrit `logs/gpu_AAAA-MM-JJ.csv`.
- La barre d'état de la PWA est présente sur tous les écrans pour tous les comptes ; Admin → Serveur affiche les détails GPU et l'état du serveur.

## Fichiers et exploitation

Les données d'exécution ne sont pas versionnées. Les sauvegardes, le mode jeu et le dépannage sont décrits dans [exploitation.md](exploitation.md), et les frontières de sécurité dans [securite.md](securite.md).
