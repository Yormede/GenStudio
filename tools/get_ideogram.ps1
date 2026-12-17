# Télécharge les 2 fichiers Ideogram 4.6 (dépôt protégé : connexion Hugging Face + conditions acceptées).
$ErrorActionPreference = 'Stop'
$env:HF_HUB_DISABLE_UPDATE_CHECK = 1
$hf = "$env:USERPROFILE\.local\bin\hf.exe"
$models = "$env:LOCALAPPDATA\Comfy-Desktop\ComfyUI-Shared\models"
$tmp = "$env:LOCALAPPDATA\Comfy-Desktop\ComfyUI-Shared\dl_ideogram"
& $hf download ideogram-ai/Ideogram-4.6-dev-Comfy diffusion_models/ideogram_4.6_int8_convrot.safetensors loras/qwen3vl_8b_ideogram_4.6_magic_prompt_lora_bf16.safetensors --local-dir $tmp
Move-Item "$tmp\diffusion_models\ideogram_4.6_int8_convrot.safetensors" "$models\diffusion_models\" -Force
Move-Item "$tmp\loras\qwen3vl_8b_ideogram_4.6_magic_prompt_lora_bf16.safetensors" "$models\loras\" -Force
Remove-Item $tmp -Recurse -Force
Write-Output 'Ideogram 4.6 : fichiers en place.'