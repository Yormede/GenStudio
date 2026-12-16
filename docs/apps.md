# Ajouter ou modifier un mode

## Structure d'un mode

Un mode est un dossier `server/apps/<id>/` contenant :

- `app.json` : manifeste du formulaire, des valeurs par défaut, des liaisons et des options ;
- `workflow.api.json` : workflow ComfyUI au format API, ou `{}` pour un mode tela. Le nom du fichier peut être changé avec le champ `workflow` du manifeste, mais `loadApps()` lit toujours un fichier JSON, même pour tela.

`server/src/apps.mjs` charge tous les dossiers, vérifie que chaque nœud référencé par les liaisons existe dans le workflow, scanne `config.modelsDir` et expose les modes non masqués via `GET /api/apps`.

## Champs du manifeste `app.json`

### Champs principaux

| Champ | Rôle |
| --- | --- |
| `id` | Identifiant du mode ; par défaut le nom du dossier. |
| `name`, `category`, `kind`, `icon`, `description`, `order` | Métadonnées d'affichage. `category` vaut strictement `image`, `video` ou `text` pour la navigation. `kind` sert à l'estimation (`image`, `video`, `3d`, etc.) et `order` trie le catalogue. |
| `task`, `taskLabel`, `modelLabel` | Intention proposée en premier dans la rubrique (`create-text`, `create-image`, `edit-image`, etc.), son libellé français et le nom du modèle/moteur affiché sur la carte. |
| `capabilities` | Contrat par moteur : champs simples, formats, références, qualité et durée réelle. L'interface et la validation serveur lisent ce bloc. |
| `engine` | `comfy` par défaut, ou `tela`. |
| `estSeconds` | Estimation initiale utilisée par l'interface et comme repli de calibration. |
| `license` | Mention de licence affichée dans l'interface. |
| `timeoutMinutes` | Délai maximal d'un job, 60 minutes par défaut. |
| `hidden`, `beta` | `hidden` retire le mode de `GET /api/apps` ; `beta` est exposé à l'interface. |
| `source` | Nom de fichier ou de template d'origine, informatif. |
| `workflow` | Nom du fichier de workflow dans le dossier du mode ; défaut `workflow.api.json`. |
| `fixed` | Liste de constantes écrites dans le workflow : `[[nodeId, field, value], ...]`. |
| `legacyLists` | Migration de champs historiques vers une liste : `{ "refs": ["ref1", "ref2", "ref3"] }` transforme les anciens champs en tableau `refs` si `refs` est absent. |

### Champs d'un input

Chaque entrée de `inputs` possède au minimum `key`, `type` et `label`. Les champs complémentaires reconnus sont :

| Champ | Effet |
| --- | --- |
| `required` | Pour un texte, le texte ne doit pas être vide. Pour un média non multiple, l'identifiant est obligatoire. Pour un média multiple, la borne minimale par défaut devient 1. |
| `default` | Valeur utilisée quand le client omet le champ ou envoie `null`/`""`. |
| `maxLength` | Longueur maximale d'un `text`/`textarea`, 4000 par défaut. |
| `min`, `max`, `integer` | Bornes d'un `number` ; une valeur hors borne est refusée en `400`, et `integer` impose un entier. |
| `options` | Choix d'un `select` : chaque option a `value`, `label`, `help`, éventuellement `set` et `tela`. |
| `legacyValues` | Correspondance d'anciennes valeurs vers les nouvelles, par exemple `{"73":"3","124":"5","192":"8"}` pour les durées tela. |
| `placeholder`, `ui`, `advanced`, `help` | Présentation du formulaire. `ui: "chips"` affiche les choix en pastilles ; `advanced` les masque dans les réglages avancés ; `help` est affiché par l'icône `(i)`. |
| `optional` | Pour un média : si la valeur est vide, le nœud lié et ses liens sont élagués côté ComfyUI ; côté tela, l'entrée vide est ignorée. |
| `multiple` | Pour `image`, `video` ou `audio` : la valeur est un tableau ordonné d'identifiants d'upload. `min` vaut `1` si `required`, sinon `0` ; `max` vaut `9` par défaut. Les doublons sont supprimés. |
| `bind` | Liste `[[nodeId, field], ...]` : la valeur validée est écrite dans chaque entrée du workflow ComfyUI. |
| `transform` | Transformation appliquée avant `bind` ou le champ tela. `secondsToH3Frames` convertit des secondes en images à 24 i/s et monte au prochain `17k + 5`. |
| `setTrue`, `setFalse` | Pour un booléen : listes `[[nodeId, field, value], ...]` appliquées selon que la valeur est vraie ou fausse. |
| `pruneTrue`, `pruneFalse` | Pour un booléen : listes de nœuds supprimés du workflow quand la valeur est vraie ou fausse. Les liens qui pointent vers un nœud supprimé sont retirés récursivement. |
| `autoFrom` | Pour un `aspect` avec la valeur `auto`, déduit le format à partir des dimensions de l'image d'un autre input (`autoFrom: "image"`). Sans dimensions, repli sur `16:9 (Widescreen)`. |
| `tela` | Mapping tela décrit ci-dessous ; sans effet pour un mode ComfyUI. |

### Bloc `capabilities`

Chaque manifeste V3 contient `capabilities[engine]` avec :

- `engine` et `model` ;
- `simple` : ordre des champs de la vue simple ;
- `formats` : champs de format/résolution et valeurs admises ;
- `references` : objets `images`, `videos` et `audios`, avec `input`, `min`, `max` ;
- `quality` : champ piloté par les préréglages `rapide`, `equilibre`, `qualite` ; un `input: null` signale un mode à qualité fixe ;
- `duration` : `input`, `min`, `max`, `step`, `fps`, règle de trames et `maxFrames` éventuel.

`validateParams()` applique à la fois les types d'input et ce contrat. Un dépassement de durée, de références ou un format hors capacité est refusé, jamais tronqué. `listApps()` expose le bloc à l'interface, qui s'en sert pour filtrer les choix et construire les curseurs.

### Validation des types

`server/src/apps.mjs` implémente les types suivants :

- `text`, `textarea` : chaîne de caractères, longueur contrôlée ;
- `select` : la valeur doit figurer dans `options`, après migration éventuelle par `legacyValues` ;
- `number` : nombre fini, borné par `min`/`max`, entier si `integer` ; une borne dépassée renvoie `400` ;
- `boolean` : `true`, `"true"` ou `1` deviennent vrais, le reste devient faux ;
- `seed` : `-1`, `null` ou vide signifie aléatoire ; sinon entier sûr supérieur ou égal à `-1` ;
- `image`, `video`, `audio` : identifiant unique ou tableau multiple. Un identifiant doit correspondre à `^[\w-]{8,64}$`.

Pour un média multiple, `min` et `max` sont contrôlés. Le worker vérifie ensuite dans SQLite que chaque upload appartient au propriétaire du job, possède le bon `kind` et existe sur le disque.

## Liaisons et workflow ComfyUI

Le manifeste ne contient pas de logique de graphe : il décrit les champs utilisateur et les écritures à effectuer dans le workflow API.

### Exemple simplifié (illustratif)

```json
{
  "id": "mon-mode",
  "name": "Mon mode",
  "category": "image",
  "task": "create-text",
  "taskLabel": "Créer depuis un texte",
  "modelLabel": "Mon modèle",
  "kind": "image",
  "order": 10,
  "estSeconds": 15,
  "inputs": [
    {
      "key": "prompt",
      "type": "textarea",
      "label": "Prompt",
      "required": true,
      "bind": [["459:471", "prompt"]],
      "help": "Texte qui guide la génération."
    },
    {
      "key": "enhance",
      "type": "boolean",
      "label": "Améliorer le prompt (IA)",
      "default": false,
      "setTrue": [["459:474", "switch", true]],
      "setFalse": [["459:474", "switch", false]],
      "pruneFalse": ["459:471", "459:473", "459:475"],
      "help": "Ajoute un modèle d'amélioration et du temps de rendu."
    }
  ],
  "capabilities": {
    "comfy": {
      "engine": "comfy",
      "model": "Mon modèle",
      "simple": ["prompt"],
      "formats": [],
      "references": { "images": [], "videos": [], "audios": [] },
      "quality": { "input": null, "presets": {}, "note": "Qualité fixe." }
    }
  },
  "fixed": [["459:451", "weight_dtype", "default"]],
  "workflow": "workflow.api.json"
}
```

### Fonctionnement de `buildPrompt`

1. Le workflow est cloné.
2. Pour un `seed` à `-1`, une graine aléatoire positive est générée.
3. Pour un média, l'identifiant d'upload est remplacé par le nom du fichier déjà déposé dans le dossier d'entrée ComfyUI.
4. Les valeurs sont écrites via `bind`, puis les écritures `set`, `setTrue` et `setFalse` sont appliquées.
5. Les branches déclarées dans `pruneTrue`/`pruneFalse` sont supprimées, ainsi que les liens orphelins.
6. Les constantes `fixed` sont appliquées.
7. Le `filename_prefix` de chaque nœud de sortie est remplacé par un préfixe propre au job (`genstudio/job_<id>`) pour éviter les collisions.

### Disponibilité des modèles

`apps.mjs` scanne récursivement `config.modelsDir` et indexe les fichiers ayant l'extension `.safetensors`, `.gguf`, `.ckpt`, `.pt` ou `.pth`. Les champs contrôlés sont `unet_name`, `clip_name`, `vae_name`, `model_name`, `lora_name`, `bg_removal_name`, `ckpt_name` et `adapter_name`. Un mode est désactivé si un fichier requis manque ; une option peut être désactivée individuellement. Les branches explicitement élaguées par un booléen ne sont pas comptées comme obligatoires.

## Ajouter un mode ComfyUI

1. Créer le dossier `server/apps/<id>/`.
2. Préparer un workflow UI-format dans un dossier de travail.
3. Convertir ce workflow en format API avec le script Playwright :

   ```powershell
   node tools/convert/convert.mjs <dossier_source> <dossier_sortie> <nom>
   ```

   Le script lit `<dossier_source>/<nom>.json`, ouvre le frontend ComfyUI (`COMFY_URL`, par défaut `http://127.0.0.1:8188/`), appelle `window.app.graphToPrompt()` et écrit `<dossier_sortie>/<nom>.api.json`. Pour utiliser une autre instance, définir `COMFY_URL`, par exemple `http://127.0.0.1:8190/`. Le canal Chrome de Playwright doit être disponible (`npm ci` dans `tools/convert` si besoin).
4. Copier le résultat vers `server/apps/<id>/workflow.api.json`, ou déclarer un autre nom dans `workflow`.
5. Écrire `app.json` : champs, types, `bind`, `fixed`, branches optionnelles et `help`. Vérifier que chaque identifiant de nœud cité existe dans le workflow ; `loadApps()` ignore le mode avec un message d'erreur si une liaison pointe vers un nœud absent.
6. Recharger le catalogue depuis Admin → Serveur → Recharger (`POST /api/admin/apps/reload`) ou redémarrer le serveur. Le compteur renvoyé indique le nombre de modes chargés.

## Ajouter un mode tela

Un mode tela utilise le même manifeste `app.json`, un `workflow.api.json` vide (`{}`) et `"engine": "tela"`.

### Champs racine `tela`

```json
{
  "engine": "tela",
  "tela": {
    "server": {
      "checkpoint": "minimax_h3_fl2va_pruned_int8_convrot.safetensors"
    },
    "request": {
      "shift": "12/3"
    }
  }
}
```

- `tela.server` est fusionné avec les `server` des options sélectionnées. Le processus tela lit actuellement `checkpoint` et `lora` dans cet objet ; il transmet aussi `--text-encoder`, `--vram-budget` et `--ram-budget` depuis `config.tela`/`tela.mjs`.
- `tela.request` fournit les valeurs JSON de base envoyées à `POST /v1/videos`. Les options sélectionnées peuvent ajouter ou remplacer des clés via `option.tela.request`.
- Le worker vérifie d'abord que les fichiers sont possédés par l'utilisateur et du bon type, puis transmet leurs chemins à `buildTela`.

### Mapping des inputs en tela

Pour un input non média :

```json
{ "key": "prompt", "type": "textarea", "tela": "prompt" }
```

Copie la valeur dans `request.prompt`. Pour un `seed` à `-1`, `buildTela` remplace la valeur par un entier aléatoire positif ; si `request.seed` est absent, une graine aléatoire est générée.

Si l'input porte `"transform": "secondsToH3Frames"`, la valeur est convertie en nombre d'images H3 avant d'être copiée dans le champ `tela`. Par exemple, `duration: 15` vers `frames` produit 362 images.

Pour un média :

```json
{
  "key": "first_frame",
  "type": "image",
  "required": true,
  "tela": "first_frame"
}
```

Le fichier est envoyé sous forme de data URI `data:<mime>;base64,<contenu>` dans le champ indiqué. Les autres formes de mapping sont :

- `"tela": { "ref": true }` : ajoute les fichiers au tableau ordonné `request.refs` ;
- `"tela": { "array": "videos" }` ou `{ "array": "audios" }` : ajoute les fichiers au tableau correspondant ; les valeurs `images` et `refs` sont aussi acceptées par le code et placées dans `request.images` ou `request.refs` ;
- `multiple: true` : parcourt le tableau ordonné d'identifiants et ajoute chaque fichier ; une entrée vide optionnelle est ignorée ;
- `telaSuffixByFrame` : pour un input média ou texte, applique un suffixe selon le nombre d'images demandé, par exemple `{"73": ":39", "124": ":90", "192": ":141"}` pour l'ancrage de `video-tela-extend`.

Les options d'un `select` peuvent modifier le serveur et la requête :

```json
{
  "value": "pika",
  "label": "Pika Flex 6 étapes",
  "tela": {
    "server": { "lora": "pika_h3_flex_fl2va_comfy_bf16.safetensors:1:fold" },
    "request": { "sampler": "lcm", "steps": 6 }
  }
}
```

Les médias sont lus en flux de 48 Kio pour calculer un `Content-Length` exact et éviter de charger tout le fichier en RAM. Le serveur tela peut choisir une autre configuration de checkpoint/LoRA : `ensureTela` compare la clé `[checkpoint, lora]` et redémarre le processus lorsque nécessaire.

## Aide et maintenance

Chaque input et chaque option devraient avoir un `help` court : l'interface affiche une icône `(i)` et une bulle tactile. `tools/fill_app_help.mjs` est un script de maintenance ponctuel qui complète les textes manquants génériques ; relire les textes générés avant de les conserver.

Pour tester un mode sans passer par l'interface :

1. `tools/mk_selftest.mjs` crée le compte temporaire `gs_selftest` ;
2. `tools/selftest.mjs login` ou `tools/selftest.mjs run <appId> @params.json [--clé fichier]` appelle l'API et suit le job ;
3. `tools/cleanup_selftest.mjs` remet les jobs et uploads de test sur le compte admin et supprime le compte temporaire. Cette dernière étape est obligatoire après les tests.

Ne pas lancer de rendu GPU pendant une simple modification de manifeste : `POST /api/estimate` et `GET /api/apps` suffisent à vérifier la validation et la disponibilité des modèles.
