# API HTTP de GenStudio

## Conventions générales

- Base locale : `http://127.0.0.1:8787`.
- Les routes `/api/*` renvoient du JSON, sauf `GET /api/uploads/:id`, `GET /api/files/:jobId/:name` (fichiers binaires) et `GET /api/events` (`text/event-stream`).
- Une erreur est renvoyée sous la forme `{ "error": "message" }` avec le code HTTP approprié. Les statuts fréquents sont `400` (entrée invalide), `401` (non connecté), `403` (droit refusé ou CSRF), `404` (introuvable), `409` (conflit), `413` (trop volumineux), `415` (format non supporté) et `429` (limitation).
- Toute requête non `GET`/`HEAD` vers `/api/*` doit porter `x-requested-with: genstudio`. Si l'en-tête `Origin` est présent, son hôte doit correspondre à l'hôte attendu de la requête (derrière un proxy loopback, `x-forwarded-host` est utilisé en priorité). Le contrôle s'applique aussi à `/api/login`.
- Les corps JSON sont limités à `256 Kio`. `POST /api/uploads` est limité à `maxUploadMB` Mo par fichier, avec 64 Kio de marge pour le multipart.
- Les réponses `/api/*` portent `Cache-Control: no-store` par défaut, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` et une CSP stricte. HSTS est ajouté lorsque la requête arrive par HTTPS derrière un proxy loopback.
- La session utilise le cookie `gs_session` (`HttpOnly`, `SameSite=Strict`, `Secure` lorsque la requête est HTTPS). `auth` exige une session valide ; `admin` exige en plus `role = 'admin'`. Tant qu'un compte doit changer son mot de passe, les autres routes protégées par `auth` renvoient `403` ; seules `GET /api/me`, `POST /api/me/password` et `POST /api/logout` restent utilisables.

### Objets communs

**Utilisateur public (`publicUser`)** : `id`, `username`, `displayName`, `role`, `jokers`, `monthlyJokers`, `maxQueued`, `disabled`, `mustChangePassword`, `createdAt`.

**Vue d'un job (`jobView`)** : `id`, `appId`, `owner` (nom d'utilisateur), `userId`, `status` (`queued`, `running`, `done`, `failed`, `cancelled`), `priority`, `joker` (booléen), `progress`, `stage`, `params`, `outputs`, `error`, `favorite`, `createdAt`, `startedAt`, `finishedAt`.

**Élément de file (`redactQueue`)** : `id`, `appId`, `status`, `priority`, `joker`, `progress`, `stage`, `position`, `etaSeconds`, `createdAt`, `startedAt`, `owner`, `mine`. Le champ `prompt` n'est présent que pour le propriétaire du job ou pour un administrateur.

**Sortie** : `{ "name": "fichier.ext", "kind": "image|video|3d|audio|file", "size": nombre }`.

## Session

| Méthode et route | Auth | Corps | Réponse |
| --- | --- | --- | --- |
| `POST /api/login` | Publique | `{ "username": "...", "password": "..." }` | `{ "user": ... }` et cookie `gs_session`. Limitation des tentatives : 8/15 min par IP+utilisateur, 25/15 min par IP, 20/15 min par utilisateur. |
| `POST /api/logout` | Publique avec cookie optionnel | Aucun | `{ "ok": true }` ; détruit la session et supprime le cookie. |
| `GET /api/me` | Session | Aucun | `{ "user": ... }`. |
| `POST /api/me/password` | Session | `{ "current": "...", "next": "..." }` ; le nouveau mot de passe doit faire de 10 à 200 caractères | `{ "ok": true }` ; révoque toutes les sessions du compte, en crée une nouvelle et remet le cookie. Limite : 10/15 min par utilisateur. |

## Catalogue, état et estimation

| Méthode et route | Auth | Corps | Réponse |
| --- | --- | --- | --- |
| `GET /api/apps` | Session | Aucun | `{ "apps": [...] }`. Chaque mode contient `id`, `name`, `category` (`image`, `video` ou `text`), `task`, `taskLabel`, `modelLabel`, `capabilities`, `kind`, `engine`, `icon`, `description`, `order`, `estSeconds`, `license`, `beta`, `legacyLists`, `missing` et `inputs`. Le bloc `capabilities[engine]` décrit les champs simples, formats, références, qualité et durée. Les champs internes de liaison `bind`, `setTrue`, `setFalse`, `pruneTrue`, `pruneFalse` et `set` des options ne sont pas exposés. Les options de modèle manquantes portent `disabled` et `missing`. |
| `GET /api/status` | Session | Aucun | `{ state, engine, comfy, tela, loaded, gpu, llm, activeJob, activeJobId, queueCount, vramUsedGB, vramTotalGB, temperatureC }`. `engine` vaut `comfy`, `tela` ou `null` ; `llm` décrit le lanceur local ; `loaded` décrit moteur, modèle, LoRA(s), encodeur texte et VAE connus ; `activeJob` contient `id`, `appId`, `engine`, `stage`, `progress`, `startedAt`. |

## Serveur LLM local

| Méthode et route | Auth | Corps | Réponse |
| --- | --- | --- | --- |
| `GET /api/llm/profiles` | Session | Aucun | `{ "profiles": [...] }`. Les six profils contiennent nom, usage, vitesse mesurée, contexte, mémoire, limites, disponibilité et raison si un fichier manque. Les chemins absolus ne sont pas exposés. |
| `GET /api/llm/status` | Session | Aucun | `{ "status": { state, profileId, profileName, hardware, pid, startedAt, readyAt, error, port, apiUrl, priority, resumePending, logs, warnings } }`. `state` vaut `stopped`, `loading`, `ready` ou `error`. |
| `POST /api/llm/chat` | Session | `{ "messages": [...], "temperature"?: 0..2, "enableThinking"?: booléen, "maxTokens"?: 1..4096 }` | Flux SSE OpenAI relayé depuis le serveur local. 1 à 80 messages de rôle `system`, `user` ou `assistant`, 24 000 caractères maximum par message. Refus `409` si le profil n'est pas prêt. |

Chaque requête de chat est authentifiée par GenStudio, limitée par le corps JSON global de 256 Kio, puis relayée uniquement vers `127.0.0.1:<port>`. Le port, l'alias `qwen4`, la température et `chat_template_kwargs.enable_thinking` sont fixés côté serveur.
| `POST /api/estimate` | Session | `{ "appId": "...", "params": {...}, "uploads"?: ... }` | Estimation sans rendu : `seconds`, `vramGB`, `ramGB`, `ramFreeGB`, `ramTotalGB`, `level` (`green`, `orange`, `red`), `offload`, `partialOffload`, `offloadFactor`, `slowdownPct`, `streamedBlocks`, `totalBlocks`, `warnings`, `notes`, `startupSeconds`, `calibration`, `details`. Le champ `uploads` fourni par le client est ignoré ; le serveur relit les identifiants en base et vérifie leur propriétaire. |

## Uploads

| Méthode et route | Auth | Corps | Réponse |
| --- | --- | --- | --- |
| `POST /api/uploads` | Session | `multipart/form-data` avec le champ `file` | `{ id, kind, mime, size, width, height }` (`width`/`height` seulement pour les images). Vérification par signature : PNG, JPEG, WebP, MP4, WebM, WAV, MP3, FLAC, OGG ; fichier non vide, dimensions d'image entre 1 et 32768. Limite : 60 envois/10 min pour un non-admin. |
| `GET /api/uploads/:id` | Propriétaire ou admin | Aucun | Contenu binaire avec `Content-Type` et support `Range`. `404` si le fichier n'appartient pas à l'utilisateur (sauf admin). |

## Jobs et résultats

| Méthode et route | Auth | Corps / requête | Réponse |
| --- | --- | --- | --- |
| `POST /api/jobs` | Session | `{ "appId": "...", "params": {...}, "useJoker"?: booléen }` | `{ "id": entier }`. Validation complète contre le manifeste, vérification des modèles et des uploads. Limite : 30 créations/10 min pour un non-admin ; plafond `maxQueued` pour un non-admin, sauf admin. Un joker fixe la priorité à `1` et est débité atomiquement. |
| `POST /api/jobs/:id/joker` | Propriétaire du job | Aucun | `{ "ok": true }`. Le job doit être `queued`, ne pas déjà utiliser un joker et le solde doit être positif. |
| `GET /api/queue` | Session | Aucun | `{ state, jobs: [...] }` avec les éléments de file expurgés des prompts d'autrui et une estimation `etaSeconds`. |
| `GET /api/jobs` | Session | Query : `q`, `app`, `engine` (`tela`/`comfy`), `lora`, `from`, `to` (`AAAA-MM-JJ`), `duration` (`short`/`medium`/`long`), `format` (ou `kind` : `image`/`video`/`3d`/`audio`), `fav=1`, `all=1` (admin uniquement), `sort=recent|oldest`, `before`, `after`, `limit` (1 à 100, défaut 40) | `{ jobs: [JobView...], end, nextBefore, nextAfter, nextCursor, sort }`. Par défaut, seuls les jobs du compte courant sont retournés. |
| `GET /api/jobs/:id` | Propriétaire ou admin | Aucun | `{ "job": JobView }`. |
| `PATCH /api/jobs/:id` | Propriétaire ou admin | Champs optionnels : `favorite` (booléen), `priority` (entier 0 à 9, admin uniquement), `params` (objet complet, job `queued` seulement) | `{ "job": JobView }`. `params` est revalidé comme un nouvel ensemble de paramètres, avec contrôle des modèles et des uploads. |
| `POST /api/jobs/:id/cancel` | Propriétaire ou admin | Aucun | `{ "ok": true }`. Un job en attente est annulé et son joker est remboursé une seule fois ; un job en cours est interrompu auprès du moteur, sans remboursement. |
| `POST /api/jobs/:id/retry` | Propriétaire ou admin | Query facultative `newSeed=1` | `{ "id": nouvelId }`. Crée un nouveau job avec les mêmes paramètres et le même propriétaire ; `newSeed=1` remet tous les inputs de type `seed` à `-1`. Le plafond de file et la validation sont réappliqués. |
| `DELETE /api/jobs/:id` | Propriétaire ou admin | Aucun | `{ "ok": true }`. Refuse `409` si le job est `queued` ou `running`. Supprime la ligne et le dossier `data/outputs/<id>`. |
| `GET /api/files/:jobId/:name` | Propriétaire ou admin | Aucun ; `?dl=1` facultatif | Fichier binaire avec support `Range`. `name` doit figurer dans les sorties déclarées du job. `dl=1` ajoute `Content-Disposition: attachment`. |
| `POST /api/jobs/:id/outputs/:name/reuse` | Propriétaire ou admin | Aucun | `{ id, kind }`. Copie une sortie image/vidéo/audio du job dans les uploads du compte courant afin de l'utiliser dans un autre mode. Limite d'upload pour un non-admin. |

## Profils de réglages

| Méthode et route | Auth | Corps | Réponse |
| --- | --- | --- | --- |
| `GET /api/profiles` | Session | Aucun | `{ "profiles": [{ "id", "name", "app_id", "params", "created_at" }] }`. |
| `POST /api/profiles` | Session | `{ "name": "...", "appId": "...", "params": {...} }` | `{ "id": entier }`. Nom de 1 à 60 caractères ; paramètres validés ; les inputs média sont retirés du profil. Maximum 100 profils par compte. |
| `DELETE /api/profiles/:id` | Session | Aucun | `{ "ok": true }`. Supprime le profil du compte courant. |

## SSE

| Méthode et route | Auth | Requête | Réponse |
| --- | --- | --- | --- |
| `GET /api/events` | Session | Cookie `gs_session` ; l'en-tête `x-requested-with` n'est pas exigé pour un `GET` | Flux `text/event-stream`. Au plus 8 connexions simultanées par compte (`429` au-delà). Événements `queue`, `progress`, `gpu` (admin seulement), `done` (propriétaire du job ou admin) et `ping` toutes les 20 s. |

## Administration

Toutes les routes `/api/admin/*` exigent une session **et** le rôle `admin`.

| Méthode et route | Corps / requête | Réponse |
| --- | --- | --- |
| `GET /api/admin/users` | Aucun | `{ "users": [{ ...publicUser, "totalJobs": n, "doneJobs": n }] }`. |
| `POST /api/admin/users` | `{ "username": "...", "displayName"?: "...", "role"?: "user|admin", "monthlyJokers"?: entier|null, "maxQueued"?: entier }` | `{ "id": entier, "temporaryPassword": "..." }`. `username` fait 3 à 32 caractères (`\w.-`) ; `maxQueued` est borné de 1 à 50 ; `monthlyJokers` de 0 à 500 ou `null` (règle globale). |
| `PATCH /api/admin/users/:id` | Champs optionnels `displayName`, `role`, `disabled`, `monthlyJokers`, `maxQueued`, `resetPassword` | `{ "ok": true, "temporaryPassword"?: "..." }`. Un admin ne peut pas se retirer son rôle ni se désactiver. Désactivation ou réinitialisation supprime les sessions du compte. |
| `DELETE /api/admin/users/:id` | Aucun | `{ "ok": true }`. Impossible pour son propre compte ou si l'utilisateur a un job actif. Supprime le compte, ses jobs et ses fichiers. |
| `POST /api/admin/users/:id/jokers` | `{ "delta": entier, "reason"?: "..." }` | `{ "balance": entier }`. Refuse un solde négatif (`409`). |
| `GET /api/admin/joker-rules` | Aucun | `{ "monthly": entier, "carryOver": booléen, "maxBalance": entier }`. |
| `PUT /api/admin/joker-rules` | `{ "monthly": entier, "carryOver": booléen, "maxBalance": entier }` | Les règles enregistrées. |
| `GET /api/admin/audit` | Query facultative `before` | `{ "entries": [...] }`, 200 entrées maximum, ordre décroissant, avec nom d'utilisateur acteur. |
| `GET /api/admin/ledger` | Aucun | `{ "entries": [...] }`, 300 entrées maximum du registre des jokers, avec utilisateur et acteur. |
| `POST /api/admin/server` | `{ "state": "online|paused|offline" }` | `{ "state": "..." }`. Applique le même changement d'état que le contrôle local. |
| `POST /api/admin/llm/start` | `{ "profileId": "...", "overrides"?: { ctx, kv, mtp, threads, parallel, port } }` | `{ "status": ... }`. Refuse `409` si un rendu est en cours, si un LLM est déjà actif ou si un modèle manque. Un profil GPU arrête ComfyUI et tela avant le lancement. |
| `POST /api/admin/llm/stop` | Aucun | `{ "status": ... }`. Arrête uniquement le PID lancé par GenStudio et annule une reprise différée. |
| `PUT /api/admin/llm/priority` | `{ "priority": "generations|llm" }` | `{ "status": ... }`. En mode générations, un job arrivant arrête le LLM GPU puis le même profil reprend à file vide. En mode LLM, les jobs restent en attente pendant que le LLM GPU tourne. |
| `POST /api/admin/apps/reload` | Aucun | `{ "apps": nombreDeModesCharges }`. Recharge les manifests et workflows sans redémarrer Node. |

Toute autre route `/api/*` renvoie `404` avec `{ "error": "Introuvable" }`.

## Contrôle local `/local/*`

Ces routes ne sont pas accessibles par formulaire de navigateur ni par une session utilisateur. Elles exigent :

1. une socket distante loopback (`127.0.0.1`, `::1` ou `::ffff:127.0.0.1`) ;
2. un en-tête `Host` strictement loopback (`127.0.0.1`, `localhost` ou `[::1]`, avec port facultatif) ;
3. l'absence de tout en-tête de proxy (`forwarded`, `via`, `x-real-ip`, `true-client-ip`, `x-forwarded-*`, `cf-*`, `tailscale-*`) ;
4. le bon jeton dans `x-local-token`, comparé en temps constant en octets avec `secrets/local.token`.

| Méthode et route | Corps | Réponse |
| --- | --- | --- |
| `GET /local/state` | Aucun | `{ state, comfy, queue, gpu, llm }` ; `comfy` est le booléen de disponibilité du moteur, `queue` le nombre de jobs en attente et `llm` l'état du lanceur local. |
| `POST /local/state/:state` | Aucun ; `:state` vaut `online`, `paused` ou `offline` | `{ "state": "..." }`. Applique l'état au serveur et aux moteurs. |

Toute autre route `/local/*` renvoie `{ "error": "Introuvable" }` en `404`, mais uniquement après les contrôles locaux.

## Fichiers statiques

Le serveur sert les fichiers de `web/` pour les chemins non API, puis renvoie `web/index.html` pour les routes SPA inconnues. Les routes `/api/*` et `/local/*` ne retombent jamais sur l'interface.
