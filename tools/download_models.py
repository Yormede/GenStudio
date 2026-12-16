# GenStudio model downloader - resumable, logs to download.log
import os, sys, shutil, time, json, traceback
from huggingface_hub import hf_hub_download
M = r"C:\Users\Ahmi\AppData\Local\Comfy-Desktop\ComfyUI-Shared\models"
STAGE = r"C:\GenStudio\dl_stage"
LOG = r"C:\GenStudio\logs\download.log"
os.makedirs(os.path.dirname(LOG), exist_ok=True)
# (repo, path_in_repo, target_folder)
Q = [
 # --- Image : Qwen-Image 2.1 ---
 ("Comfy-Org/Qwen-Image-2.1","vae/qwen_image_2.1_vae_bf16.safetensors","vae"),
 ("Comfy-Org/Qwen-Image-2.1","text_encoders/qwen3vl_8b_int8_convrot.safetensors","text_encoders"),
 ("Comfy-Org/Qwen-Image-2.1","diffusion_models/qwen_image_2.1_int8_convrot.safetensors","diffusion_models"),
 ("Comfy-Org/Qwen-Image-2.1","diffusion_models/qwen_image_2.1_turbo_int8_convrot.safetensors","diffusion_models"),
 # --- 3D : TRELLIS.2 / Pixal3D ---
 ("Comfy-Org/TRELLIS.2","diffusion_models/trellis_2_int8_convrot.safetensors","diffusion_models"),
 ("Comfy-Org/Pixal3D","vae/trellis_2_texture_vae_bf16.safetensors","vae"),
 ("Comfy-Org/Pixal3D","vae/trellis_2_shape_vae_bf16.safetensors","vae"),
 ("Comfy-Org/Pixal3D","clip_vision/dino_v3_L_naf_fp32.safetensors","clip_vision"),
 ("Comfy-Org/Pixal3D","diffusion_models/pixal3d_int8_convrot.safetensors","diffusion_models"),
 ("Comfy-Org/MoGe","geometry_estimation/moge_2_vitl_normal_fp16.safetensors","geometry_estimation"),
 ("Comfy-Org/BiRefNet","background_removal/birefnet.safetensors","background_removal"),
 # --- Video : MiniMax H3 ---
 ("Comfy-Org/MiniMax-H3","vae/minimax_h3_video_vae_int8_convrot.safetensors","vae"),
 ("Comfy-Org/MiniMax-H3","vae/minimax_h3_audio_vae_fp32.safetensors","vae"),
 ("Comfy-Org/MiniMax-H3","text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors","text_encoders"),
 ("Comfy-Org/MiniMax-H3","diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors","diffusion_models"),
 ("ZhengmingYu/DMAD","minimax_h3/dmad_minimax_h3_4step_full_critic_comfyui.safetensors","loras"),
 ("lightx2v/Minimax-h3-Turbo","minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors","loras"),
 ("Comfy-Org/MiniMax-H3","loras/minimax_h3_fl2v_turbo_4step_v1.0_768p_comfyui_bf16.safetensors","loras"),
 ("Comfy-Org/MiniMax-H3","diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors","diffusion_models"),
 ("Comfy-Org/MiniMax-H3","loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors","loras"),
 # --- Upscale ---
 ("Comfy-Org/SeedVR2","vae/seedvr2_ema_vae_fp16.safetensors","vae"),
 ("Comfy-Org/SeedVR2","diffusion_models/seedvr2_3b_int8_convrot.safetensors","diffusion_models"),
 ("Comfy-Org/SeedVR2","diffusion_models/seedvr2_7b_int8_convrot.safetensors","diffusion_models"),
 ("Comfy-Org/RelayVSR","diffusion_models/relayvsr_x2_lightx2v_int8_convrot.safetensors","diffusion_models"),
 ("Comfy-Org/RelayVSR","vae/relayvsr_flash_vae_x2_fp32.safetensors","vae"),
 ("Comfy-Org/RelayVSR","diffusion_models/relayvsr_x4_int8_convrot.safetensors","diffusion_models"),
 ("Comfy-Org/RelayVSR","vae/relayvsr_flash_vae_x4_fp32.safetensors","vae"),
 # --- Prompt enhancers Qwen-Image ---
 ("Comfy-Org/Qwen-Image-2.1","text_encoders/qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors","text_encoders"),
 ("Comfy-Org/Qwen-Image-2.1","text_encoders/qwen3.5_9b_qwen_image_2.1_pe_i2i.int8_convrot.safetensors","text_encoders"),
 # --- Video alternative sans exclusion UE : LTX-2.5 (si place) ---
 ("Lightricks/LTX-2.5","vae/ltx-2.5-video-vae-bf16.safetensors","vae"),
 ("Lightricks/LTX-2.5","vae/ltx-2.5-audio-vae-bf16.safetensors","vae"),
 ("Lightricks/LTX-2.5","latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors","latent_upscale_models"),
 ("Comfy-Org/gemma-4","text_encoders/gemma4_e2b_it_int8_convrot.safetensors","text_encoders"),
 ("Lightricks/LTX-2.5","text_encoders/gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors","text_encoders"),
 ("Lightricks/LTX-2.5","diffusion_models/ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors","diffusion_models"),
]
Q2 = [
 ("Comfy-Org/MiniMax-H3","diffusion_models/minimax_h3_fl2va_pruned_w6a8.safetensors","diffusion_models"),
 ("Comfy-Org/MiniMax-H3","diffusion_models/minimax_h3_ref2va_pruned_w6a8.safetensors","diffusion_models"),
]
import sys as _s
if len(_s.argv) > 1 and _s.argv[1] == "q2": Q = Q2
def log(*a):
    s=time.strftime("%Y-%m-%d %H:%M:%S ")+" ".join(str(x) for x in a)
    print(s, flush=True); open(LOG,"a",encoding="utf-8").write(s+"\n")
status={}
for repo,path,folder in Q:
    name=os.path.basename(path); dst=os.path.join(M,folder,name)
    if os.path.exists(dst): log("SKIP exists",name); status[name]="ok"; continue
    free=shutil.disk_usage("C:\\").free/1e9
    if free<35: log("STOP disk low",round(free),"GB before",name); status[name]="no_space"; continue
    for attempt in range(4):
        try:
            t=time.time(); log("GET",repo,path)
            p=hf_hub_download(repo,path,local_dir=STAGE)
            os.makedirs(os.path.dirname(dst),exist_ok=True); shutil.move(p,dst)
            sz=os.path.getsize(dst)/1e9; dt=time.time()-t
            log("OK",name,f"{sz:.2f}GB in {dt:.0f}s ({sz*8/max(dt,1):.2f} Gbit/s)"); status[name]="ok"; break
        except Exception as e:
            log("ERR",name,attempt,repr(e)[:300]); status[name]="err:"+repr(e)[:120]; time.sleep(20)
json.dump(status,open(r"C:\GenStudio\logs\download_status.json","w"),indent=1)
log("DONE")

