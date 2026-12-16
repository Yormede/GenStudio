// Last engine configuration accepted by the dedicated ComfyUI instance.
import { getSetting, setSetting } from './db.mjs';

const MODEL_FIELD = /^(unet_name|ckpt_name|model_name|bg_removal_name|lora_name|adapter_name|clip_name|text_encoder|vae_name)/;
const BUCKET = (k) => {
  if (k.startsWith('lora_name') || k.startsWith('adapter_name')) return 'lora';
  if (k.startsWith('clip_name') || k.startsWith('text_encoder')) return 'text';
  if (k.startsWith('vae_name')) return 'vae';
  return 'model';
};

let comfy = null;
const savedComfy = () => getSetting('comfy_loaded', null);

export function summaryFromPrompt(prompt) {
  const models = { model: [], lora: [], text: [], vae: [] };
  for (const node of Object.values(prompt || {})) {
    for (const [field, value] of Object.entries(node?.inputs || {})) {
      if (!MODEL_FIELD.test(field) || typeof value !== 'string' || !value.trim()) continue;
      const bucket = models[BUCKET(field)];
      if (!bucket.includes(value)) bucket.push(value);
    }
  }
  const key = JSON.stringify(models);
  return { key, models };
}

export function noteComfyPrompt(prompt, appId) {
  const s = summaryFromPrompt(prompt);
  comfy = { ...s, appId, at: Date.now() };
  setSetting('comfy_loaded', comfy);
  return comfy;
}

export const getComfyRuntime = () => comfy || savedComfy();
export const clearComfyRuntime = () => { comfy = null; setSetting('comfy_loaded', null); };
