# Installation de GenStudio

Ce document décrit l'installation de référence sur Windows. Les chemins marqués `<profil>` doivent être adaptés à la machine ; les valeurs par défaut du code pointent vers le profil `C:\Users\Ahmi\...` de la machine d'origine.

## Prérequis

### Matériel et système

- Windows 11.
- GPU NVIDIA avec 24 Go de VRAM (configuration de référence : RTX 3090).
- 44 Go de RAM sur l'installation de référence. L'estimateur lit la RAM libre réelle et signale un manque de mémoire avant le rendu.
- Espace disque suffisant pour les modèles (plusieurs dizaines de gigaoctets), les uploads et les sorties.

### Logiciels

| Composant | Version ou rôle | Emplacement attendu dans la configuration |
| --- | --- | --- |
| Node.js | 24 ou plus (`server/package.json` demande `>=24`) | `node.exe` dans le `PATH` ; `tools\run_server.cmd` utilise `C:\Program Files\nodejs\node.exe` |
| ComfyUI Desktop | Installation ComfyUI avec Python et interface web ; GenStudio lance sa propre instance sans interface sur `8190` | `comfy.installDir` et `comfy.python` dans `config.json` |
| Configuration des chemins de modèles ComfyUI | Fichier YAML `extra-model-paths` utilisé par ComfyUI | `comfy.modelPaths` |
| tela | Moteur C++/CUDA MiniMax H3, version ciblée `0.5.22` | `tela.exe` et `tela.cwd` dans `config.json` |
| FFmpeg et FFprobe | Encodage ou inspection des médias utilisés par tela | `tela.ffmpeg` et `tela.ffprobe` |
| cloudflared | Optionnel : accès Internet via Cloudflare Tunnel | `C:\Users\Ahmi\Apps\cloudflared\cloudflared.exe` dans `tools\tunnel.cmd` et `tools\tunnel_activer.ps1` |
| Chrome | Optionnel : conversion de workflows UI avec Playwright | Canal `chrome` de Playwright |

### Installation initiale

1. Placer le dépôt dans `C:\GenStudio` ou définir `GENSTUDIO_ROOT` vers un autre dossier.
2. Installer les dépendances Node :

   ```powershell
   cd C:\GenStudio\server
   npm ci
   ```

3. Installer ComfyUI Desktop et ses dépendances Python. Noter le dossier d'installation et l'exécutable Python de son environnement virtuel pour `config.json`.
4. Installer tela et FFmpeg. GenStudio n'inclut ni les binaires tela, ni ffmpeg, ni les modèles.
5. Facultatif : installer cloudflared et adapter les scripts `tools\tunnel.cmd` et `tools\tunnel_activer.ps1` si le binaire n'est pas au chemin attendu.
6. Créer `C:\GenStudio\config.json` en suivant [configuration.md](configuration.md).
7. Démarrer le serveur. Au premier démarrage sur une base vide, il crée `secrets\local.token` et le compte administrateur `AHMI` avec un mot de passe temporaire dans `secrets\admin-initial-password.txt`.

> Le dossier `config.json`, `secrets/`, `data/`, `logs/`, `backups/`, `bench/` et `dl_stage/` ne doit jamais être publié. Voir [exploitation.md](exploitation.md) et [securite.md](securite.md).

## Modèles par mode

Tous les dossiers ci-dessous sont relatifs à `config.modelsDir` (par défaut `C:\Users\Ahmi\AppData\Local\Comfy-Desktop\ComfyUI-Shared\models`). Les fichiers ne sont pas inclus dans le dépôt. Les dépôts Hugging Face cités sont ceux lus dans `tools\download_models.py`, les workflows et les manifests `server/apps/*/app.json`.

### Image — Qwen-Image 2.1

Modes : `image-turbo`, `image-quality`, `image-edit`, `image-edit-turbo`.

| Fichier | Dossier cible | Dépôt Hugging Face | Usage |
| --- | --- | --- | --- |
| `qwen_image_2.1_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/Qwen-Image-2.1` | Image qualité et édition |
| `qwen_image_2.1_turbo_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/Qwen-Image-2.1` | Image rapide et édition rapide |
| `qwen3vl_8b_int8_convrot.safetensors` | `text_encoders/` | `Comfy-Org/Qwen-Image-2.1` | Encodeur texte principal |
| `qwen_image_2.1_vae_bf16.safetensors` | `vae/` | `Comfy-Org/Qwen-Image-2.1` | VAE image |
| `qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors` | `text_encoders/` | `Comfy-Org/Qwen-Image-2.1` | Amélioration du prompt texte-vers-image (branche optionnelle) |
| `qwen3.5_9b_qwen_image_2.1_pe_i2i.int8_convrot.safetensors` | `text_encoders/` | `Comfy-Org/Qwen-Image-2.1` | Amélioration du prompt édition (branche optionnelle) |

### Vidéo — MiniMax H3

Modes : `video-t2v`, `video-i2v`, `video-r2v`, `video-dwd`, `video-tela`, `video-tela-i2v`, `video-tela-r2v`, `video-tela-extend`, `video-tela-edit`, `video-tela-dub`.

| Fichier | Dossier cible | Dépôt Hugging Face | Usage |
| --- | --- | --- | --- |
| `minimax_h3_fl2va_pruned_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/MiniMax-H3` | FL2VA, version de référence |
| `minimax_h3_fl2va_pruned_w6a8.safetensors` | `diffusion_models/` | `Comfy-Org/MiniMax-H3` | FL2VA, option W6A8 |
| `minimax_h3_ref2va_pruned_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/MiniMax-H3` | Ref2VA, version de référence |
| `minimax_h3_ref2va_pruned_w6a8.safetensors` | `diffusion_models/` | `Comfy-Org/MiniMax-H3` | Ref2VA, option W6A8 |
| `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | `text_encoders/` | `Comfy-Org/MiniMax-H3` | Encodeur texte MiniMax H3 |
| `minimax_h3_video_vae_int8_convrot.safetensors` | `vae/` | `Comfy-Org/MiniMax-H3` | VAE vidéo |
| `minimax_h3_audio_vae_fp32.safetensors` | `vae/` | `Comfy-Org/MiniMax-H3` | VAE audio |
| `pika_h3_flex_fl2va_comfy_bf16.safetensors` | `loras/` | Voir la note Pika ci-dessous | LoRA Pika FL2VA attendu par plusieurs modes |
| `pika_h3_flex_ref2va_comfy_bf16.safetensors` | `loras/` | Voir la note Pika ci-dessous | LoRA Pika Ref2VA attendu par les modes références |
| `dmad_minimax_h3_4step_full_critic_comfyui.safetensors` | `loras/` | `ZhengmingYu/DMAD` (`minimax_h3/`) | LoRA DMAD 6 étapes |
| `minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors` | `loras/` | `lightx2v/Minimax-h3-Turbo` | Turbo 8 étapes |
| `minimax_h3_fl2v_turbo_4step_v1.0_768p_comfyui_bf16.safetensors` | `loras/` | `Comfy-Org/MiniMax-H3` (`loras/`) | Turbo 4 étapes 768p |
| `minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors` | `loras/` | `Comfy-Org/MiniMax-H3` (`loras/`) | Turbo 4 étapes Ref2VA |

Les modes `video-tela*` utilisent les mêmes checkpoints MiniMax H3 et les mêmes encodeurs/VAE, mais le moteur tela les charge lui-même depuis `config.modelsDir` (variable `COMFYUI_MODELS` passée au processus enfant). `video-tela-extend`, `video-tela-edit` et `video-tela-dub` acceptent les entrées vidéo et audio décrites dans leurs manifests.

**Note Pika H3 Flex.** Les manifests GenStudio attendent les fichiers `pika_h3_flex_fl2va_comfy_bf16.safetensors` et `pika_h3_flex_ref2va_comfy_bf16.safetensors`. Les templates `workflows/pika` renvoient vers le dépôt GitHub `Pika-Labs/Pika-H3-Flex` et la fiche Hugging Face `Pika-Labs/Pika-H3-Flex`, et citent aussi les LoRA `pika_h3_flex_fl2va_v1_bf16.safetensors` / `pika_h3_flex_ref2va_v1_bf16.safetensors` dans `Comfy-Org/MiniMax-H3/loras/`. `tools\download_models.py` ne télécharge pas les variantes `comfy_bf16` : vérifier le nom et le format du LoRA installé avant de lancer un mode Pika.

### Vidéo 1080p — DWD UltraFrame

Mode : `video-dwd`.

| Fichier | Dossier cible | Dépôt Hugging Face | Usage |
| --- | --- | --- | --- |
| `minimax_h3_ref2va_pruned_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/MiniMax-H3` | Base Ref2VA |
| `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | `text_encoders/` | `Comfy-Org/MiniMax-H3` | Encodeur texte |
| `minimax_h3_audio_vae_fp32.safetensors` | `vae/` | `Comfy-Org/MiniMax-H3` | VAE audio |
| `DWD_Ultraframe.safetensors` | `loras/` | `Relic-Studios/DWD-UltraFrame` | Adaptateur DWD UltraFrame |
| `h3_upscaler_lms_v0.1.safetensors` | `latent_upscale_models/` | `Alissonerdx/Minimax-H3-ComfyUI` (`latent_upscaler/`) | Upscaler latent LMS |

`tools\download_models.py` ne couvre pas l'adaptateur DWD ni `h3_upscaler_lms_v0.1.safetensors` ; récupérer ces deux fichiers depuis leurs dépôts ci-dessus. Le pack de nœuds `ComfyUI-DWD-UltraFrame` est nécessaire pour ce mode (voir plus bas).

### Vidéo alternative — LTX-2.5

Modes : `ltx-t2v`, `ltx-i2v`.

| Fichier | Dossier cible | Dépôt Hugging Face | Usage |
| --- | --- | --- | --- |
| `ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors` | `diffusion_models/` | `Lightricks/LTX-2.5` | Transformer distillé |
| `ltx-2.5-video-vae-bf16.safetensors` | `vae/` | `Lightricks/LTX-2.5` | VAE vidéo |
| `ltx-2.5-audio-vae-bf16.safetensors` | `vae/` | `Lightricks/LTX-2.5` | VAE audio |
| `ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors` | `latent_upscale_models/` | `Lightricks/LTX-2.5` | Upscaler latent ×2 |
| `gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors` | `text_encoders/` | `Lightricks/LTX-2.5` | Encodeur texte |
| `gemma4_e2b_it_int8_convrot.safetensors` | `text_encoders/` | `Comfy-Org/gemma-4` | Second encodeur texte |

### 3D — TRELLIS.2 et Pixal3D

Mode : `model-3d`.

| Fichier | Dossier cible | Dépôt Hugging Face | Usage |
| --- | --- | --- | --- |
| `trellis_2_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/TRELLIS.2` | Modèle TRELLIS.2 |
| `pixal3d_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/Pixal3D` | Alternative Pixal3D |
| `trellis_2_texture_vae_bf16.safetensors` | `vae/` | `Comfy-Org/Pixal3D` | VAE texture |
| `trellis_2_shape_vae_bf16.safetensors` | `vae/` | `Comfy-Org/Pixal3D` | VAE forme |
| `dino_v3_L_naf_fp32.safetensors` | `clip_vision/` | `Comfy-Org/Pixal3D` | Encodeur vision |
| `moge_2_vitl_normal_fp16.safetensors` | `geometry_estimation/` | `Comfy-Org/MoGe` | Estimation géométrique |
| `birefnet.safetensors` | `background_removal/` | `Comfy-Org/BiRefNet` | Suppression de fond |

### Upscale — SeedVR2 et RelayVSR

Modes : `upscale-image`, `upscale-video`, `upscale-video-fast-x2`, `upscale-video-fast-x4`.

| Fichier | Dossier cible | Dépôt Hugging Face | Mode |
| --- | --- | --- | --- |
| `seedvr2_7b_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/SeedVR2` | `upscale-image` |
| `seedvr2_3b_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/SeedVR2` | `upscale-video` |
| `seedvr2_ema_vae_fp16.safetensors` | `vae/` | `Comfy-Org/SeedVR2` | Les deux modes SeedVR2 |
| `relayvsr_x2_lightx2v_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/RelayVSR` | `upscale-video-fast-x2` |
| `relayvsr_flash_vae_x2_fp32.safetensors` | `vae/` | `Comfy-Org/RelayVSR` | `upscale-video-fast-x2` |
| `relayvsr_x4_int8_convrot.safetensors` | `diffusion_models/` | `Comfy-Org/RelayVSR` | `upscale-video-fast-x4` |
| `relayvsr_flash_vae_x4_fp32.safetensors` | `vae/` | `Comfy-Org/RelayVSR` | `upscale-video-fast-x4` |

### Téléchargement avec `tools\download_models.py`

Le script utilise `huggingface_hub` et télécharge les fichiers listés dans `Q` (ou `Q2` avec l'argument `q2`) vers un dossier `modelsDir` codé en dur, puis sépare les fichiers par dossier cible (`diffusion_models`, `text_encoders`, `vae`, `loras`, `clip_vision`, `geometry_estimation`, `background_removal`, `latent_upscale_models`). Avant de l'exécuter, adapter dans le script :

- `M` : dossier de modèles ComfyUI ;
- `STAGE` : dossier temporaire de téléchargement ;
- `LOG` : journal de téléchargement.

`tools\run_download.cmd` et `tools\run_download_q2.cmd` appellent ce script avec l'environnement Python de ComfyUI. `tools\download_watchdog.ps1` relance le téléchargement si aucun octet n'est reçu pendant 90 secondes. Le script ne télécharge pas les LoRA Pika `comfy_bf16`, l'adaptateur DWD UltraFrame, l'upscaler LMS ni les poids du pack Temporal.

## Nœuds personnalisés ComfyUI

Les modes livrés dans `server/apps` utilisent d'abord les nœuds du cœur ComfyUI récent (`cnr_id: comfy-core` dans les templates). Les workflows DWD portent en plus `aux_id: Relic-Studios/ComfyUI-DWD-UltraFrame`.

| Pack | Nécessité | Dépôt | Version ou licence |
| --- | --- | --- | --- |
| `ComfyUI-DWD-UltraFrame` | Obligatoire pour `video-dwd` | `https://github.com/Relic-Studios/ComfyUI-DWD-UltraFrame` | Métadonnées du workflow : `1.2.0` ; pack local constaté : `1.2.2` ; AGPL-3.0-or-later |
| `Minimax-H3-Temporal-Latent-Upscaler` | Nécessaire uniquement pour le template `workflows/temporal/01_Temporal_Upscaler_Example.api.json` ; aucun mode GenStudio actuel ne l'appelle | `https://github.com/HyRo34/Minimax-H3-Temporal-Latent-Upscaler` | Pack local : `2.0.0` |

Pour `video-dwd`, un correctif local est présent dans `custom_nodes\ComfyUI-DWD-UltraFrame\nodes.py` : `spark_attn=False` dans l'appel du nœud DWD. Il est destiné à la compatibilité avec ComfyUI récent et doit être réappliqué après une mise à jour du pack si le fichier est remplacé.

Les modes locaux Pika H3 Flex n'ont pas de nœud partenaire obligatoire : `server/apps/video-t2v`, `video-i2v` et `video-r2v` utilisent les nœuds MiniMax H3 du cœur ComfyUI et un LoRA. Les fichiers `workflows/pika` restent des modèles de référence.

## Première configuration

1. Copier la configuration décrite dans [configuration.md](configuration.md) vers `C:\GenStudio\config.json`.
2. Vérifier que `comfy.installDir`, `comfy.python` et `comfy.modelPaths` pointent vers l'installation ComfyUI réelle. Le port dédié de GenStudio est `8190` ; Comfy Desktop sur `8188` reste une instance distincte.
3. Vérifier `tela.exe`, `tela.cwd`, `ffmpeg.exe`, `ffprobe.exe` et `modelsDir`.
4. Télécharger ou copier les modèles dans les sous-dossiers indiqués, puis démarrer le serveur ou utiliser Admin → Serveur → Recharger. Le catalogue scanne `modelsDir` et affiche « Modèles en cours d'installation » tant qu'un fichier requis manque.
5. Créer les comptes depuis Admin → Utilisateurs. Chaque compte reçoit un mot de passe temporaire affiché une seule fois et doit le changer à la première connexion.
6. Pour un accès hors du PC, suivre [exploitation.md](exploitation.md) : Cloudflare Access par e-mail et tunnel pour Internet, ou accès tailnet avec authentification GenStudio en plus. Ne jamais exposer directement le port `8787`.
