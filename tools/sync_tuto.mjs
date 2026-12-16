// Régénère TUTO.md depuis l’unique source web/aide-content.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AIDE_SECTIONS } from '../web/aide-content.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lines = [
  '# Guide GenStudio pour débuter',
  '',
  'Ce guide suit l’écran Aide intégré à GenStudio. Il explique uniquement les actions disponibles dans l’application, avec des mots simples.',
  '',
];
for (const section of AIDE_SECTIONS) {
  lines.push(`## ${section.title}`, '');
  for (const block of section.blocks) {
    if (block.type === 'h') lines.push(`### ${block.text}`, '');
    else if (block.type === 'p') lines.push(block.text, '');
    else if (block.type === 'steps') lines.push(...block.items.map((item, i) => `${i + 1}. ${item}`), '');
    else if (block.type === 'bullets') lines.push(...block.items.map((item) => `- ${item}`), '');
    else if (block.type === 'note') lines.push(`> **À retenir :** ${block.text}`, '');
  }
}
fs.writeFileSync(path.join(root, 'TUTO.md'), `${lines.join('\n').trimEnd()}\n`, 'utf8');
console.log(`${AIDE_SECTIONS.length} sections écrites dans TUTO.md`);
