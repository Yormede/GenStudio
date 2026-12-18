# Configuration de GenStudio

## Fichier `config.json`

Le serveur lit le fichier `config.json` placé à la racine (`C:\GenStudio\config.json` par défaut, ou `%GENSTUDIO_ROOT%\config.json`). Il est optionnel : s'il est absent ou illisible, les valeurs par défaut du code sont utilisées.

Les objets sont fusionnés récursivement avec les valeurs par défaut. Les tableaux sont remplacés en bloc : si `comfy.extraArgs` est fourni, la liste complète doit être répétée.

Le tableau suivant couvre toutes les clés de `server/src/config.mjs` et les valeurs par défaut du moteur tela dans `server/src/tela.mjs`.

| Clé | Type | Valeur par défaut dans le code | Rôle |
| --- | --- | --- | --- |
| `host` | chaîne | `127.0.0.1` | Adresse d'écoute Hono. Ne pas exposer directement sur le réseau. |
| `port` | entier | `8787` | Port HTTP local de GenStudio. |
| `llm.root` | chaîne | `C:\Users\Ahmi\Documents\LocalLLM` | Racine des modèles et de `rustingstrata.exe` pour la rubrique Texte. |
| `llm.exe` | chaîne | `rustingstrata.exe` | Exécutable relatif à `llm.root`, ou chemin absolu. |
| `llm.profilesFile` | chaîne | `%ROOT%\server\llm-profiles.json` | Fichier des profils LLM versionnés, relu avant chaque lancement. |
| `llm.port` | entier | `8080` | Port local par défaut du serveur LLM. Les six profils proposent ce port ; il reste modifiable avant lancement. Le défaut `8080` et l'alias `qwen4` gardent la compatibilité du routeur. |
| `llm.startupTimeoutSeconds` | entier | `900` | Délai maximal d'attente de `GET /v1/models` après le lancement d'un profil. |
| `comfy.port` | entier | `8190` | Port de l'instance ComfyUI dédiée lancée par GenStudio, distincte de Comfy Desktop (`8188`). |
| `comfy.installDir` | chaîne | `C:\Users\Ahmi\AppData\Local\Comfy-Desktop\ComfyUI-Installs\ComfyUI\ComfyUI` | Dossier de travail contenant `main.py`. |
| `comfy.python` | chaîne | `...\ComfyUI\.venv\Scripts\python.exe` | Interpréteur Python de ComfyUI. |
| `comfy.modelPaths` | chaîne | `C:\Users\Ahmi\AppData\Roaming\Comfy Desktop\instance-model-paths\inst-1797120846620.yaml` | Fichier YAML `--extra-model-paths-config` transmis à ComfyUI. |
| `comfy.extraArgs` | tableau | `["--disable-auto-launch", "--preview-method", "none"]` | Arguments supplémentaires ajoutés au lancement de ComfyUI. |
| `comfy.autostart` | booléen | `true` | Démarre ComfyUI au démarrage du serveur si l'état est `online` et que le prochain job éventuel de la file n'est pas un job tela. |
| `modelsDir` | chaîne | `C:\Users\Ahmi\AppData\Local\Comfy-Desktop\ComfyUI-Shared\models` | Racine des modèles : utilisée pour le scan des disponibilités, l'estimation et la variable `COMFYUI_MODELS` de tela. |
| `maxUploadMB` | entier | `40` | Taille maximale d'un fichier envoyé (et limite de corps multipart avec une marge de 64 Kio). |
| `defaultMonthlyJokers` | entier | `5` | Quota mensuel de jokers par défaut, si les règles enregistrées en base n'en définissent pas d'autre. |
| `sessionDays` | entier | `30` | Durée de vie d'un cookie de session, en jours. |
| `outputRetentionDays` | entier | `0` | Clé présente dans la configuration ; le commentaire d'origine indique `0 = conserver indéfiniment`. Aucun code actuel n'effectue de purge automatique à partir de cette clé. |
| `localAppOptions` | objet | `{}` | Options ajoutées localement aux champs `select` des modes (par identifiant de mode puis clé de champ). Les options marquées `adminOnly: true` sont masquées aux non-admins. À garder dans `config.json`, jamais publié. |
| `tela.exe` | chaîne | `C:\Users\Ahmi\Apps\tela\bin\tela.exe` | Exécutable tela. |
| `tela.cwd` | chaîne | `C:\Users\Ahmi\Apps\tela` | Répertoire de travail du processus tela. |
| `tela.port` | entier | `18765` | Port HTTP local de tela. |
| `tela.ffmpeg` | chaîne | `C:\Users\Ahmi\Apps\ffmpeg\ffmpeg-master-latest-win64-gpl\bin\ffmpeg.exe` | FFmpeg transmis dans `TELA_FFMPEG`. |
| `tela.ffprobe` | chaîne | `C:\Users\Ahmi\Apps\ffmpeg\ffmpeg-master-latest-win64-gpl\bin\ffprobe.exe` | FFprobe transmis dans `TELA_FFPROBE`. |
| `tela.textEncoder` | chaîne | `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | Encodeur texte passé à `tela serve --text-encoder` et utilisé par l'estimateur. |
| `tela.vramBudget` | chaîne | `22gb` | Budget VRAM transmis à `tela serve --vram-budget`. |
| `tela.ramBudget` | chaîne | `20gb` | Budget RAM transmis à `tela serve --ram-budget`. |

### Exemple de `config.json`

```json
{
  "host": "127.0.0.1",
  "port": 8787,
  "llm": {
    "root": "C:\\Users\\<profil>\\Documents\\LocalLLM",
    "exe": "rustingstrata.exe",
    "profilesFile": "C:\\GenStudio\\server\\llm-profiles.json",
    "port": 8080,
    "startupTimeoutSeconds": 900
  },
  "comfy": {
    "port": 8190,
    "installDir": "C:\\Users\\<profil>\\AppData\\Local\\Comfy-Desktop\\ComfyUI-Installs\\ComfyUI\\ComfyUI",
    "python": "C:\\Users\\<profil>\\AppData\\Local\\Comfy-Desktop\\ComfyUI-Installs\\ComfyUI\\ComfyUI\\.venv\\Scripts\\python.exe",
    "modelPaths": "C:\\Users\\<profil>\\AppData\\Roaming\\Comfy Desktop\\instance-model-paths\\instance.yaml",
    "extraArgs": ["--disable-auto-launch", "--preview-method", "none"],
    "autostart": true
  },
  "modelsDir": "C:\\Users\\<profil>\\AppData\\Local\\Comfy-Desktop\\ComfyUI-Shared\\models",
  "maxUploadMB": 40,
  "defaultMonthlyJokers": 5,
  "sessionDays": 30,
  "outputRetentionDays": 0,
  "tela": {
    "exe": "C:\\Users\\<profil>\\Apps\\tela\\bin\\tela.exe",
    "cwd": "C:\\Users\\<profil>\\Apps\\tela",
    "port": 18765,
    "ffmpeg": "C:\\Users\\<profil>\\Apps\\ffmpeg\\ffmpeg-master-latest-win64-gpl\\bin\\ffmpeg.exe",
    "ffprobe": "C:\\Users\\<profil>\\Apps\\ffmpeg\\ffmpeg-master-latest-win64-gpl\\bin\\ffprobe.exe",
    "textEncoder": "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
    "vramBudget": "22gb",
    "ramBudget": "20gb"
  }
}
```

Le code fournit par défaut le profil Windows `Ahmi` dans les chemins ComfyUI, modèles, tela et FFmpeg ; remplacez-les par le profil réel de la machine cible.

### Dossiers dérivés

`config.mjs` crée automatiquement, sous `ROOT`, les dossiers suivants :

- `data/` : base SQLite et données de travail ;
- `data/uploads/` : fichiers envoyés, rangés par identifiant utilisateur ;
- `data/outputs/` : sorties des jobs, rangées par numéro de job ;
- `data/comfy/input/` et `data/comfy/output/` : entrées et sorties de l'instance ComfyUI dédiée ;
- `logs/` : journaux serveur, moteurs, GPU, LLM et tunnel ;
- `secrets/` : `local.token`, `admin-initial-password.txt`, éventuel `cloudflared.token` ;
- `server/apps/` et `web/` : catalogue et interface.

Les valeurs par défaut de `tela` utilisent `tela.mjs` puis sont remplacées par `config.tela` s'il est présent. Une modification de `config.json` nécessite un redémarrage du serveur ; pour tela, le prochain lancement du moteur utilise les nouvelles options.

## Variables d'environnement

| Variable | Lue par | Effet |
| --- | --- | --- |
| `GENSTUDIO_ROOT` | `server/src/config.mjs` | Racine du projet et des dossiers dérivés. Défaut : `C:\GenStudio`. |
| `GENSTUDIO_PORT` | `server/src/config.mjs` | Remplace le port HTTP du serveur, en entier de 1 à 65535. Défaut : `config.port`, puis `8787`. |
| `GS_BASE` | `tools/selftest.mjs` | URL de base du serveur pour les tests. Défaut : `http://127.0.0.1:8787`. |
| `COMFY_URL` | `tools/convert/convert.mjs` | URL du frontend ComfyUI utilisé pour convertir les workflows UI. Défaut : `http://127.0.0.1:8188/`. |
| `HF_XET_HIGH_PERFORMANCE` | `tools/run_download.cmd`, `tools/run_download_q2.cmd` | Active le mode haute performance de Hugging Face Hub. |
| `HF_HUB_DISABLE_XET` | `tools/download_watchdog.ps1` | Désactive Xet pour le téléchargement surveillé. |
| `PYTHONIOENCODING` | scripts de téléchargement | Force une sortie UTF-8. |

Le serveur transmet aussi à `tela.exe` les quatre variables internes `COMFYUI_MODELS`, `TELA_FFMPEG`, `TELA_FFPROBE` et `TELA_OUTPUT_DIR`, calculées à partir de `config.mjs`, `tela.mjs` et `config.json`. Elles ne remplacent pas les clés de `config.json`.

## Tâches planifiées Windows

Les scripts d'exploitation utilisent deux noms de tâches. Le dépôt ne contient pas leur définition XML ; sur une machine, elles doivent exister avec ces noms pour que `tools\gs.ps1` et `tools\tunnel_activer.ps1` fonctionnent.

| Tâche | Commande ou script | Rôle | Journal |
| --- | --- | --- | --- |
| `GenStudio-Server` | `tools\run_server.cmd` | Lance Node sur `server\src\index.mjs` avec `--disable-warning=ExperimentalWarning`. `tools\gs.cmd start` et `stop` démarrent ou arrêtent cette tâche ; `stop` arrête aussi le processus Node correspondant. | `logs\server.log` |
| `GenStudio-Tunnel` | `tools\tunnel.cmd` | Connecteur cloudflared optionnel avec `tunnel --no-autoupdate run --token-file secrets\cloudflared.token`. `tools\tunnel_activer.ps1` vérifie la tâche, active le connecteur et attend `Registered tunnel connection` dans `logs\tunnel.log`. | `logs\tunnel.log` |

La tâche `GenStudio-Server` est prévue pour démarrer à l'ouverture de session. La tâche `GenStudio-Tunnel` est optionnelle et redémarre le connecteur selon sa configuration Windows ; elle ne doit pas être activée si le jeton `secrets\cloudflared.token` est absent.
