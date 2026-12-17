# Licences des composants et modèles tiers

**Aucun modèle ni poids n'est inclus dans le dépôt GenStudio.** Les nœuds ComfyUI, moteurs, LoRA et fichiers de modèles sont installés ou téléchargés séparément par l'utilisateur et restent soumis à leurs licences respectives. Les indications ci-dessous reprennent les manifests `server/apps/*/app.json`, les métadonnées des workflows, les notices des paquets installés et les sources citées dans le dépôt ; elles ne remplacent pas les textes officiels.

## Composants et familles de modèles

| Composant ou famille | Licence indiquée par les sources disponibles | Source ou éléments concernés |
| --- | --- | --- |
| MiniMax H3 | Licence communautaire MiniMax (`MiniMax H3 Community License`) | Manifests `video-t2v`, `video-i2v`, `video-r2v`, `video-dwd` et modes `video-tela*` ; les notices de tela distinguent la licence du logiciel tela de celle des poids MiniMax H3. Les manifests signalent une exclusion UE/Royaume-Uni/États-Unis/Corée pour certains usages : vérifier le texte officiel avant utilisation. |
| tela 0.5.22 | Business Source License 1.1 (`BUSL-1.1`) | Fichier `LICENSE` de la distribution tela ; il contient un *Additional Use Grant* et prévoit une licence de changement. Le logiciel tela n'est pas distribué dans ce dépôt. |
| DWD UltraFrame | GNU Affero General Public License 3.0 (`AGPL-3.0-or-later` dans `pyproject.toml`, désignée `AGPL-3.0` dans les workflows) | Pack `Relic-Studios/ComfyUI-DWD-UltraFrame` et adaptateur `DWD_Ultraframe.safetensors` du dépôt Hugging Face `Relic-Studios/DWD-UltraFrame`. |
| Temporal Upscaler MiniMax H3 | CC BY-NC 4.0 pour le poids temporel de base indiqué par la documentation du pack | Documentation du pack `HyRo34/Minimax-H3-Temporal-Latent-Upscaler` ; elle attribue le checkpoint temporel de base à `George0667/MiniMax_Temporal_Upscaler` sous CC BY-NC 4.0 et cite le checkpoint V2 `BobMcoy/MinimaxH3_Temporal_Upscaler4x`. Le pack de nœuds lui-même ne comportait pas de fichier de licence unique distinct dans les sources lues ; vérifier les licences des sous-composants. |
| Pika H3 Flex | Aucune licence spécifique n'est fournie dans les fichiers GenStudio | Les templates `workflows/pika` renvoient au dépôt GitHub `Pika-Labs/Pika-H3-Flex` et à la fiche Hugging Face `Pika-Labs/Pika-H3-Flex`. Les manifests GenStudio attendent les LoRA `pika_h3_flex_*_comfy_bf16.safetensors` ; vérifier les conditions sur les sources Pika avant usage ou redistribution. |
| Qwen-Image 2.1 | Qwen Research License (mention des manifests `image-turbo`, `image-quality`, `image-edit`, `image-edit-turbo`) | Sources Hugging Face `Comfy-Org/Qwen-Image-2.1` ; consulter la licence officielle Qwen pour le cas d'usage envisagé. |
| TRELLIS.2 | MIT (mention du manifest `model-3d`) | Source Hugging Face `Comfy-Org/TRELLIS.2` ; le mode `model-3d` mentionne aussi une alternative Pixal3D, dont les conditions propres doivent être vérifiées séparément. |
| SeedVR2 | Apache-2.0 (mention des manifests `upscale-image` et `upscale-video`) | Sources Hugging Face `Comfy-Org/SeedVR2` pour les modèles 3B et 7B et leur VAE. |

## Autres éléments présents dans les manifests

- Les manifests `ltx-t2v` et `ltx-i2v` indiquent `LTX-2 Community License` pour LTX-2.5 ; le dépôt ne contient pas le texte complet de cette licence.
- Les manifests `upscale-video-fast-x2` et `upscale-video-fast-x4` indiquent `voir modèle` pour RelayVSR. Vérifier la licence du modèle RelayVSR auprès de sa source avant distribution ou usage commercial.
- Le manifest `model-3d` porte `MIT`, mais combine les familles TRELLIS.2 et Pixal3D ainsi que des modèles auxiliaires (MoGe, BiRefNet, DINO) ; vérifier chaque poids installé séparément.
- Les workflows et notices de tela citent également Qwen3-VL-32B (Apache-2.0 dans les notices de tela), Gemma et d'autres encodeurs texte ; leurs licences propres s'appliquent aux fichiers téléchargés.
**Licence : [CC BY-NC-SA 4.0](../LICENSE)** — © Yormede. Réutilisation autorisée avec attribution, **pas d'usage commercial**, et toute version modifiée doit être partagée sous la même licence. Les modèles d'IA utilisés ont leurs propres licences : voir [docs/licences-tierces.md](licences-tierces.md).

## Vérification avant téléchargement ou redistribution

1. Lire la licence du dépôt Hugging Face ou du paquet au moment du téléchargement : les noms de fichiers et les versions peuvent évoluer.
2. Conserver les notices et licences des packs de nœuds installés avec les modèles utilisés.
3. Ne pas supposer qu'une licence de code (par exemple MIT ou Apache-2.0) s'applique aux poids ou aux sorties générées.
4. Pour une utilisation commerciale, vérifier particulièrement les licences MiniMax H3, Qwen-Image, tela, Temporal Upscaler, Pika H3 Flex, RelayVSR et LTX-2.5.


## Ajouts du 18/12/2026

- **Ideogram 4.6 Dev** (apps `image-ideogram`, `image-ideogram-edit`) : poids sous *Ideogram 4.6 Non-Commercial Model Agreement* (usage non commercial ou organisation < 1 M$ de CA annuel ; pas de revente d'accès). Fichier int8 redistribué par AcademiaSD (non officiel, NOTICE conservée) ; la version officielle se récupère avec `tools\get_ideogram.ps1` après acceptation de la licence sur Hugging Face. Le module « magic prompt » officiel n'est pas inclus : le prompt est envoyé tel quel.
- **NVIDIA RTX Video Super Resolution** (apps `upscale-image-rtx`, `upscale-video-rtx`) : nœuds Comfy-Org (Nvidia_RTX_Nodes_ComfyUI) et SDK `nvidia-vfx` de NVIDIA ; fonctionne uniquement sur GPU NVIDIA RTX.
