// One-off bulk maintenance: guarantee a useful, concise help text on every
// manifest input and every select option. Existing authored help is preserved.
import fs from 'node:fs';
import path from 'node:path';

const root = 'C:/GenStudio/server/apps';

function inputHelp(inp) {
  const key = inp.key || '';
  const label = inp.label || key;
  if (key === 'prompt') return 'Texte qui guide la génération ; sa longueur a peu d’effet sur le temps de rendu.';
  if (key.startsWith('negative')) return 'Éléments à éviter ; coût négligeable, utile pour limiter les défauts visuels.';
  if (key === 'seed') return 'Vide = aléatoire ; une valeur fixe reproduit ou compare un rendu sans changer son coût.';
  if (key === 'steps') return 'Nombre d’étapes ; plus élevé améliore les détails mais augmente le temps de rendu.';
  if (key === 'enhance') return 'Améliore automatiquement le prompt avec l’IA ; ajoute un modèle et du temps de rendu.';
  if (key === 'transparent') return 'Produit un PNG avec transparence ; temps et VRAM légèrement supérieurs.';
  if (key === 'lora' || key === 'accel') return 'Choix du LoRA et du nombre d’étapes ; plus rapide réduit le temps, avec un compromis de qualité.';
  if (key === 'model') return 'Version des poids ; W6A8 économise environ 5 Go de VRAM avec un léger compromis de qualité.';
  if (key === 'spark') return 'Active l’attention creuse ; accélère le rendu quand la taille le permet, sinon repli dense.';
  if (key === 'duration') return 'Durée de sortie ; plus longue = davantage d’images, de temps et de VRAM.';
  if (key === 'denoise') return 'Force de modification (0,1 à 1) ; plus élevée change davantage la source et peut allonger le rendu.';
  if (key === 'mask') return 'Image PNG noir/blanc : blanc = zone modifiée, noir = zone conservée ; réduit la surface de calcul.';
  if (key === 'aspect' || key === 'format') return 'Cadrage de sortie ; à définition égale, la consommation mémoire change peu.';
  if (key === 'size' || key === 'quality' || key === 'res' || key === 'detail' || key === 'scale') {
    return 'Définition ou niveau de détail ; plus élevé donne un meilleur rendu mais consomme plus de temps et de VRAM.';
  }
  if (key === 'engine') return 'Moteur de génération ; les modèles diffèrent par leur qualité, leur temps et leur empreinte mémoire.';
  if (key === 'sound') return 'Décrit l’ambiance et les effets sonores ; n’a qu’un effet limité sur le temps de rendu.';
  if (key === 'music') return 'Décrit la musique optionnelle ; vide pour aucune musique, coût quasi inchangé.';
  if (inp.type === 'image') {
    return inp.optional
      ? 'Image optionnelle ; si fournie, elle améliore le contrôle mais peut allonger l’encodage et utiliser plus de VRAM.'
      : 'Image d’entrée ; sa définition influence le temps de préparation et la VRAM.';
  }
  if (inp.type === 'video') {
    return inp.optional
      ? 'Vidéo optionnelle ; si fournie, elle guide le mouvement et ajoute du temps d’encodage.'
      : 'Vidéo d’entrée ; sa durée et sa définition augmentent le temps et la VRAM.';
  }
  if (inp.type === 'audio') return 'Piste audio optionnelle (WAV, MP3, FLAC ou OGG) ; léger surcoût mémoire.';
  if (inp.options?.length) return `Choix « ${label} » ; les options modifient le compromis qualité, temps et VRAM.`;
  return `${label} ; ce réglage modifie le rendu ou son coût, sans action destructive.`;
}

function optionHelp(inp, opt, preserve = true) {
  if (preserve && opt.help && String(opt.help).trim()) return opt.help;
  const key = inp.key || '';
  const label = String(opt.label ?? opt.value ?? '');
  const value = String(opt.value ?? '');
  const steps = label.match(/(\d+)\s*étapes/i) || label.match(/\b(\d+)\s*steps?\b/i);
  if (steps) {
    const n = Number(steps[1]);
    if (n <= 4) return `${n} étapes : rendu plus rapide, avec une qualité plus souple.`;
    if (n <= 8) return `${n} étapes : bon compromis entre vitesse et qualité.`;
    return `${n} étapes : rendu plus lent pour davantage de qualité.`;
  }
  if (/sans lora/i.test(label)) return 'Sans LoRA : rendu plus lent et généralement plus gourmand en VRAM.';
  if (/w6a8|5 go de moins/i.test(label)) return 'Environ 5 Go de VRAM en moins, avec un léger compromis de qualité.';
  if (/^int8|\(référence\)/i.test(label)) return 'Version de référence : meilleure fidélité, environ 20 Go de VRAM.';
  if (key === 'spark') {
    return value === 'on'
      ? 'Activée : accélère l’attention quand la taille le permet, avec un léger changement de rendu.'
      : 'Désactivée : attention dense, plus lente et plus gourmande en VRAM.';
  }
  if (key === 'quality') {
    return /draft|brouillon/i.test(`${label} ${value}`)
      ? 'Brouillon : moins de pixels, rendu plus rapide et moins de VRAM.'
      : 'Qualité finale : plus de détail, temps et VRAM plus élevés.';
  }
  if (key === 'duration' || key === 'seconds') {
    return /(\d+)\s*s/i.test(label)
      ? `${label} : une durée plus longue augmente le nombre d’images, le temps et la VRAM.`
      : `${label} : plus d’images à générer, donc plus de temps et de VRAM.`;
  }
  if (key === 'size') {
    const res = label.match(/(480|720|1080)p/i);
    if (res) {
      const n = Number(res[1]);
      if (n <= 480) return `${label} : définition réduite, rendu plus rapide et moins de VRAM.`;
      if (n <= 720) return `${label} : bon équilibre qualité/vitesse ; environ 0,9 MP par image.`;
      return `${label} : plus de détail, rendu nettement plus lent et plus de VRAM.`;
    }
    const mp = (inp.options || []).find((o) => o.value === opt.value)?.set?.find((x) => /megapixels/.test(x[1]))?.[2];
    if (Number(mp)) return `${label} : ${mp > 1 ? 'plus de détail, environ proportionnellement plus de temps et de VRAM' : 'rendu plus rapide et économe en VRAM'}.`;
  }
  if (key === 'scale') return `${label} : multiplie les dimensions ; les pixels, le temps et la VRAM augmentent fortement.`;
  if (key === 'detail') return /700k/i.test(label) ? '700k faces : maillage très détaillé, plus lent et plus gourmand.' : /200k/i.test(label) ? '200k faces : bon compromis détail/temps pour le jeu.' : '50k faces : maillage léger, génération plus rapide.';
  if (key === 'res') return /1536/.test(value) ? '1536³ : voxels plus fins, meilleure fidélité mais calcul plus long et plus de VRAM.' : '1024³ : calcul voxel plus rapide et plus léger, avec moins de détail fin.';
  if (key === 'engine') return `${label} : moteur de génération au compromis qualité/temps/VRAM propre ; le changement peut nécessiter un rechargement.`;
  if (key === 'aspect' || key === 'format') {
    const res = label.match(/(480|720|1080)p/i);
    if (res) {
      const n = Number(res[1]);
      return n >= 1080 ? `${label} : plus de détail, rendu plus lent et plus de VRAM.` : n <= 480 ? `${label} : définition réduite, rendu plus rapide et moins de VRAM.` : `${label} : équilibre qualité/vitesse, environ 0,9 MP par image.`;
    }
    if (/rapide/i.test(label)) return `${label} : définition réduite pour un rendu plus rapide et moins de VRAM.`;
    if (/lent/i.test(label)) return `${label} : définition plus élevée, rendu plus lent et plus de VRAM.`;
    return `${label} : cadrage de sortie ; à définition égale, le temps varie peu.`;
  }
  if (key === 'model') return /l[ée]ger|w6/i.test(label) ? 'Version plus légère : moins de VRAM, léger compromis de qualité.' : `${label} : version des poids, avec un compromis qualité/VRAM.`;
  if (key === 'lora' || key === 'accel' || key === 'mode') return `${label} : modifie le nombre d’étapes et donc le temps, la qualité et parfois la VRAM.`;
  if (value === 'auto') return 'Comme la source : évite un recadrage et garde une charge proche de l’entrée.';
  return `${label} : modifie le compromis entre qualité, temps et VRAM ; aucun changement irréversible.`;
}

let changed = 0;
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const file = path.join(root, entry.name, 'app.json');
  if (!fs.existsSync(file)) continue;
  const app = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const inp of app.inputs || []) {
    if (!inp.help || !String(inp.help).trim()) { inp.help = inputHelp(inp); changed++; }
    for (const opt of inp.options || []) {
      const generic = opt.help && /^.* : modifie le compromis entre qualité, temps et VRAM ; aucun changement irréversible\.$/.test(opt.help);
      if (!opt.help || !String(opt.help).trim() || generic) { opt.help = optionHelp(inp, opt, false); changed++; }
    }
  }
  fs.writeFileSync(file, `${JSON.stringify(app, null, 1)}\n`, 'utf8');
}
console.log(`Aides ajoutées : ${changed}`);
