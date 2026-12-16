"""Ajoute aux modes vidéo GenStudio un choix de version du modèle et de LoRA.

Pour Pika Flex (6 étapes avec knots fixes), on ajoute un nœud ManualSigmas et un
switch qui remplace la sortie du BasicScheduler quand Pika est choisi.
Sauvegarde *.bak avant écriture.
"""
import io, json, shutil, sys

ROOT = r"C:\GenStudio\server\apps"
KNOTS = "1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0"

APPS = {
    # app: ids (unet, lora, steps_switch_bool, steps_on, sampler, scheduler, samplercustom, quality key)
    "video-t2v": dict(unet="140:127", lora="140:134", on="140:139", steps="140:138",
                      sampler="140:123", sched="140:124", sca="140:125", base="fl2va"),
    "video-i2v": dict(unet="105:6", lora="105:121", on="105:126", steps="105:125",
                      sampler="105:17", sched="105:9", sca="105:14", base="fl2va"),
    "video-r2v": dict(unet="127", lora="145", on="146", steps="144",
                      sampler="123", sched="124", sca="125", base="ref2va"),
}


def load(p):
    return json.load(io.open(p, encoding="utf-8"))


def save(p, obj):
    shutil.copyfile(p, p + ".bak")
    json.dump(obj, io.open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


for app, ids in APPS.items():
    wp = f"{ROOT}\\{app}\\workflow.api.json"
    ap = f"{ROOT}\\{app}\\app.json"
    wf, man = load(wp), load(ap)

    # 1) nœuds Pika : sigmas manuels + switch entre scheduler et sigmas manuels
    if "900" not in wf:
        wf["900"] = {"class_type": "ManualSigmas", "inputs": {"sigmas": KNOTS},
                     "_meta": {"title": "Pika knots"}}
        wf["901"] = {"class_type": "PrimitiveBoolean", "inputs": {"value": False},
                     "_meta": {"title": "Pika on"}}
        wf["902"] = {"class_type": "ComfySwitchNode",
                     "inputs": {"switch": ["901", 0], "on_false": [ids["sched"], 0],
                                "on_true": ["900", 0]},
                     "_meta": {"title": "Sigmas switch"}}
        wf[ids["sca"]]["inputs"]["sigmas"] = ["902", 0]

    base = ids["base"]
    def off_pika():
        return [["901", "value", False]]

    # 2) options LoRA / vitesse
    if base == "fl2va":
        lora_opts = [
            {"value": "pika", "label": "Pika Flex 6 étapes",
             "set": [[ids["on"], "value", True],
                     [ids["lora"], "lora_name", "pika_h3_flex_fl2va_comfy_bf16.safetensors"],
                     [ids["sampler"], "sampler_name", "lcm"], ["901", "value", True]]},
            {"value": "turbo", "label": "Turbo 8 étapes",
             "set": [[ids["on"], "value", True],
                     [ids["lora"], "lora_name", "minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors"],
                     [ids["steps"], "value", 8], [ids["sampler"], "sampler_name", "res_multistep"]] + off_pika()},
            {"value": "dmad", "label": "DMAD 6 étapes",
             "set": [[ids["on"], "value", True],
                     [ids["lora"], "lora_name", "dmad_minimax_h3_4step_full_critic_comfyui.safetensors"],
                     [ids["steps"], "value", 6], [ids["sampler"], "sampler_name", "lcm"]] + off_pika()},
            {"value": "turbo4", "label": "Turbo 4 étapes (768p)",
             "set": [[ids["on"], "value", True],
                     [ids["lora"], "lora_name", "minimax_h3_fl2v_turbo_4step_v1.0_768p_comfyui_bf16.safetensors"],
                     [ids["steps"], "value", 4], [ids["sampler"], "sampler_name", "res_multistep"]] + off_pika()},
            {"value": "full", "label": "Sans LoRA (20 étapes)",
             "set": [[ids["on"], "value", False], [ids["sampler"], "sampler_name", "res_multistep"]] + off_pika()},
        ]
        default_lora = "pika"
    else:
        lora_opts = [
            {"value": "pika", "label": "Pika Flex 6 étapes",
             "set": [[ids["on"], "value", True],
                     [ids["lora"], "lora_name", "pika_h3_flex_ref2va_comfy_bf16.safetensors"],
                     [ids["sampler"], "sampler_name", "lcm"], ["901", "value", True]]},
            {"value": "turbo4", "label": "Turbo 4 étapes",
             "set": [[ids["on"], "value", True],
                     [ids["lora"], "lora_name", "minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors"],
                     [ids["steps"], "value", 4], [ids["sampler"], "sampler_name", "res_multistep"]] + off_pika()},
            {"value": "full", "label": "Sans LoRA (20 étapes)",
             "set": [[ids["on"], "value", False], [ids["sampler"], "sampler_name", "res_multistep"]] + off_pika()},
        ]
        default_lora = "pika"

    model_opts = [
        {"value": "int8", "label": "INT8 (référence)",
         "set": [[ids["unet"], "unet_name", f"minimax_h3_{base}_pruned_int8_convrot.safetensors"]]},
        {"value": "w6a8", "label": "W6A8 (5 Go de moins)",
         "set": [[ids["unet"], "unet_name", f"minimax_h3_{base}_pruned_w6a8.safetensors"]]},
    ]

    inputs = man["inputs"]
    # retire l'ancien sélecteur de vitesse et les doublons éventuels
    inputs = [i for i in inputs if i["key"] not in ("accel", "lora", "model")]
    # la qualité ne choisit plus le fichier du modèle
    for i in inputs:
        if i["key"] == "quality":
            for o in i.get("options", []):
                o["set"] = [s for s in o.get("set", []) if s[1] != "unet_name"]
    idx = next((n for n, i in enumerate(inputs) if i["key"] == "seed"), len(inputs))
    inputs[idx:idx] = [
        {"key": "lora", "type": "select", "label": "LoRA / vitesse", "default": default_lora,
         "ui": "chips", "options": lora_opts, "bind": []},
        {"key": "model", "type": "select", "label": "Version du modèle", "default": "int8",
         "ui": "chips", "advanced": True, "options": model_opts, "bind": []},
    ]
    man["inputs"] = inputs
    save(wp, wf)
    save(ap, man)
    print("ok", app, [i["key"] for i in inputs])
