# Sécurité de GenStudio

## Modèle de menace

GenStudio est une application web multi-utilisateurs accessible depuis un navigateur, potentiellement au travers de Cloudflare Access ou d'un tailnet. Le serveur et les moteurs tournent sur le même PC Windows et manipulent des fichiers utilisateur ainsi que des commandes GPU coûteuses.

### Actifs protégés

- comptes, mots de passe hachés et sessions ;
- prompts, uploads, paramètres et rendus de chaque utilisateur ;
- file d'attente, priorités et soldes de jokers ;
- jeton de contrôle local `secrets\local.token`, jeton du tunnel `secrets\cloudflared.token` et secrets de configuration ;
- disponibilité du serveur, du GPU et de l'espace disque ;
- journal d'audit et intégrité de la base SQLite.

### Frontières de confiance

| Zone | Confiance | Contrôles principaux |
| --- | --- | --- |
| Internet | Non fiable | Cloudflare Access et TLS devant le tunnel ; authentification GenStudio ; limitation des requêtes |
| Tailnet ou proxy local | Semi-fiable | Authentification GenStudio ; CSRF ; contrôle des rôles et des propriétaires |
| PC local | Fiable uniquement pour l'administration | `/local/*` exige socket loopback, `Host` loopback, absence d'en-tête proxy et jeton `x-local-token` |
| Contenu envoyé par un utilisateur | Non fiable | Limite de taille, détection du type réel, contrôle de dimensions, propriété en base, chemins confinés |
| Processus moteurs et modèles | Code local de confiance | Aucun accès direct depuis le navigateur ; commandes et paramètres validés par le serveur |

Le contrôle d'accès est logique et applicatif : un administrateur compromis ou un processus local qui lit `secrets\local.token` contrôle le serveur. GenStudio n'isole pas chaque job dans une machine virtuelle ou un compte Windows distinct.

## Mesures mises en place

### Réseau et contrôle local

- Le serveur écoute par défaut sur `127.0.0.1:8787`. Les moteurs écoutent eux aussi en loopback (`127.0.0.1:8190` et `127.0.0.1:18765`). L'exposition directe du port `8787` est proscrite.
- `/local/*` exige une socket loopback, un `Host` strictement loopback, aucun en-tête de proxy (`forwarded`, `via`, `x-real-ip`, `true-client-ip`, `x-forwarded-*`, `cf-*`, `tailscale-*`) et le jeton `x-local-token` comparé en temps constant avec `secrets\local.token`. Une requête qui traverse cloudflared ou Tailscale Serve est donc refusée, même si le connecteur arrive lui-même depuis `127.0.0.1`.
- Une route `/local/*` inconnue renvoie un `404` JSON après les contrôles locaux ; elle ne retombe pas sur l'interface SPA.
- `secrets\local.token` est généré aléatoirement au premier démarrage s'il manque. Il doit rester lisible uniquement par le compte qui exécute le serveur.
- Le jeton cloudflared est saisi par `Read-Host -AsSecureString`, écrit dans `secrets\cloudflared.token` avec des droits NTFS limités au compte courant et n'est jamais affiché par le script d'activation.

### Sessions et mots de passe

- Les mots de passe sont hachés avec scrypt (`N = 32768`, `r = 8`, `p = 1`, sel aléatoire de 16 octets, clé de 32 octets). Les vérifications utilisent une comparaison en temps constant. Le changement de mot de passe et la création de compte utilisent la version asynchrone de scrypt pour ne pas bloquer la boucle d'événements.
- Un mot de passe doit faire de 10 à 200 caractères. Un compte créé par l'administrateur reçoit un mot de passe temporaire et porte `must_change_password` ; tant qu'il n'est pas changé, les autres routes protégées par `auth` renvoient `403` et seules `GET /api/me`, `POST /api/me/password` et `POST /api/logout` restent utilisables.
- Le jeton de session est un secret aléatoire de 32 octets encodé en base64url ; la base ne stocke que son empreinte SHA-256. Le cookie `gs_session` est `HttpOnly`, `SameSite=Strict`, avec `Secure` lorsque la requête arrive en HTTPS derrière un proxy local. La durée par défaut est de 30 jours (`sessionDays`).
- Un changement de mot de passe révoque toutes les sessions du compte puis en crée une nouvelle. Un compte désactivé ou dont le mot de passe est réinitialisé perd ses sessions. Les sessions expirées sont supprimées au démarrage puis toutes les 6 heures.
- Le login est limité à 8 échecs/15 min par couple IP+utilisateur, 25/15 min par IP et 20/15 min par utilisateur. L'IP est prise sur la socket ou sur `CF-Connecting-IP` uniquement avec `CF-Ray` derrière loopback ; sinon l'entrée la plus à droite de `X-Forwarded-For` est utilisée, ce qui empêche un client de réinitialiser le compteur en forgeant la partie gauche de l'en-tête. Les compteurs ont une taille mémoire bornée.
- Les limites de création de jobs (30/10 min), d'upload (60/10 min), de changement de mot de passe (10/15 min) et de flux SSE (8 simultanés par compte) complètent la protection contre les abus d'un compte authentifié.

### CSRF, en-têtes et cache

- Toute requête non `GET`/`HEAD` vers `/api/*` doit inclure `x-requested-with: genstudio`. Si `Origin` est présent, son hôte doit correspondre à l'hôte attendu de la requête ; une origine étrangère ou invalide donne `403`.
- Le cookie de session est `SameSite=Strict`, ce qui limite l'envoi inter-site. Ces contrôles s'appliquent aussi à `/api/login`.
- Les réponses API reçoivent `Cache-Control: no-store`, y compris celles qui contiennent un mot de passe temporaire.
- Les en-têtes HTTP incluent `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, une CSP `default-src 'self'` avec `frame-ancestors 'none'` et `base-uri 'none'`, et HSTS lorsque HTTPS est détecté derrière un proxy local. La CSP autorise encore `style-src 'unsafe-inline'` car l'interface pose des styles dynamiques ; le code front utilise `textContent` via le helper `h()` pour les contenus utilisateur.
- Le serveur transmet aussi les réponses `GET` de fichiers avec support `Range` et un nom de téléchargement assaini lorsqu'il est fourni.

### Validation des requêtes et uploads

- Les corps JSON sont limités à `256 Kio`. `readJsonObj` refuse tout ce qui n'est pas un objet JSON (tableau, `null`, chaîne, JSON mal formé).
- Chaque upload est limité à `maxUploadMB` (40 Mo par défaut). Le serveur détecte le type réel par signature : PNG, JPEG, WebP, MP4, WebM, WAV, MP3, FLAC, OGG. Il refuse un fichier vide, un faux type, un en-tête MP4 incohérent, un MP3 trop court ou une image dont les dimensions sortent de 1 à 32768.
- Les fichiers sont rangés sous `data/uploads/<userId>/<uploadId>.<ext>` avec un identifiant aléatoire. Toute lecture vérifie le propriétaire ou le rôle admin et que le chemin reste dans `data/uploads`.
- Avant l'estimation, `ownedUploadMeta` vérifie l'appartenance des fichiers ; avant une création, une modification ou une relance de job, `verifyUserUploads` vérifie en plus que chaque identifiant possède le bon `kind` et existe encore. Les paramètres sont validés par type et bornes dans `validateParams`.
- Les sorties sont écrites sous `data/outputs/<jobId>/` avec un nom de fichier assaini. `GET /api/files` vérifie que le nom demandé figure dans les sorties du job et que le chemin reste sous `data/outputs`. Les réponses binaires ne permettent pas d'accéder à un autre job ni à un secret.
- Les profils sont limités à 100 par compte ; les noms sont bornés à 60 caractères et les médias ne sont pas enregistrés dans un profil.

### Isolation, file et administration

- Les jobs, uploads et profils sont liés à un `user_id`. Un non-admin ne peut lire ni modifier le job ou l'upload d'un autre compte ; les erreurs d'appartenance renvoient `404` ou `400` sans révéler le contenu de l'autre compte.
- Un non-admin ne voit que les prompts de ses propres jobs dans la file ; les autres voient le propriétaire, le mode, la position et l'attente. Un administrateur voit les prompts de tous les comptes.
- Les opérations sur la file, les jokers et les annulations utilisent des transactions SQLite `BEGIN IMMEDIATE` pour éviter les doubles remboursements, les dépassements de plafond et les insertions concurrentes. Un job en cours ne peut pas être supprimé ou modifié comme s'il était en attente.
- Les routes `/api/admin/*` vérifient le rôle admin avant chaque action. Un admin ne peut pas se retirer ses propres droits, se désactiver ni supprimer son propre compte.
- Les messages d'erreur stockés dans `jobs.error` masquent les chemins Windows `C:\Users\...` et `C:\GenStudio\...`.
- Les arguments `checkpoint` et `lora` transmis à `tela.exe` sont refusés s'ils commencent par `-` ou contiennent un saut de ligne ou un octet nul.

## Limites et risques résiduels

- **Cloudflare Access est externe.** GenStudio exige le login applicatif, mais ne vérifie pas la signature du JWT `Cf-Access-Jwt-Assertion` dans le code actuel. La politique Access doit donc être maintenue côté Cloudflare ; un accès par tailnet contourne cette couche et reste protégé uniquement par le compte GenStudio.
- **Même hôte, même compte Windows.** Les moteurs, les modèles et les fichiers partagent le compte de service. Une vulnérabilité native dans ComfyUI, un nœud personnalisé ou tela échapperait à l'isolation logique de GenStudio.
- **Secrets locaux.** Toute personne ou tout processus capable de lire `secrets\local.token` depuis le PC peut piloter l'état du serveur via `/local/*`. Protéger les ACL du dossier `secrets` et ne pas publier les journaux contenant des chemins locaux.
- **Limites en mémoire.** Les compteurs de débit sont dans le processus Node ; un redémarrage les remet à zéro. Ils ne remplacent pas un WAF ou une limitation au niveau du proxy.
- **CSP partiellement permissive sur les styles.** `style-src 'unsafe-inline'` est conservé pour les styles dynamiques de la PWA ; les scripts restent limités à `'self'`.
- **Rétention.** `outputRetentionDays` n'est pas appliqué dans le code actuel. Les sorties restent sur disque jusqu'à suppression manuelle ; surveiller l'espace disque et sauvegarder avant toute suppression.
- **Données de télémétrie et journaux.** Les logs et `logs/gpu_*.csv` contiennent des noms de modèles, des stades et des chemins. Ils sont ignorés par Git mais doivent être protégés comme des données d'exploitation.

## Tests de sécurité

La suite `tools/test_security_audit.mjs` démarre un vrai serveur HTTP sur un port éphémère avec une racine temporaire isolée (`GENSTUDIO_ROOT`), sans toucher la base ni les secrets de production, puis supprime cette racine à la fin. Elle nécessite les dépendances `server/node_modules` (`npm ci`) et s'exécute depuis la racine :

```powershell
node tools\test_security_audit.mjs
```

Couverture actuelle :

1. `/local/*` : accès loopback accepté, refus de dix variantes de proxy/tunnel/Host/jeton UTF-8, route inconnue en `404`.
2. En-têtes de sécurité, HSTS derrière proxy HTTPS, cookie `Secure`/`HttpOnly`/`SameSite=Strict` et `Cache-Control: no-store`.
3. CSRF : absence de `x-requested-with`, `Origin` étrangère et `Origin` correcte.
4. Limite de taille JSON, JSON non-objet et JSON mal formé.
5. Anti-usurpation IP derrière `X-Forwarded-For` et `CF-Connecting-IP`, limitation par IP+utilisateur, par IP et par utilisateur.
6. Rotation des sessions au changement de mot de passe et invalidation de l'ancien cookie.
7. Validation des uploads (fichier vide, faux PNG, dimensions absurdes, PNG valide), isolation entre comptes, correction d'un upload dans un job, absence de prompt d'autrui et tentative de traversée de chemin.
8. Course d'annulations concurrentes avec joker : une seule annulation gagnante et un seul remboursement.
9. Streaming base64 tela : longueur `Content-Length` exacte et JSON décodé identique pour un fichier dont la taille n'est pas multiple de 3.
10. Limite de huit connexions SSE simultanées par compte.

Les résultats de la suite ne dispensent pas de vérifier le déploiement réel : politique Cloudflare Access, ACL de `secrets`, absence d'exposition directe du port et sauvegarde de la base.

## Signaler une faille

Pour le dépôt public `Yormede/GenStudio`, utiliser le canal privé **Report a vulnerability** (GitHub Security Advisories) du dépôt lorsqu'il est disponible. Ne pas publier d'exploit, de jeton, de mot de passe, d'adresse Tailscale, de chemin privé, de contenu de `secrets/` ou de `data/`, ni de données d'utilisateur dans une issue publique. Indiquer la version ou le commit concerné, le mode d'accès (Cloudflare, tailnet ou local), les étapes de reproduction minimales et l'impact observé. Si le canal privé n'est pas disponible, demander à l'auteur un canal privé avant de divulguer des détails exploitables.
