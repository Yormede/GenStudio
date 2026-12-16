// Run selftest.mjs with JSON read from a UTF-8 file, avoiding PowerShell argument escaping.
// Usage: node selftest-file.mjs <appId> <params.json> [--image path] [--image2 path] ...
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const [appId, paramsFile, ...mediaArgs] = process.argv.slice(2);
if (!appId || !paramsFile) {
  console.error('Usage: node selftest-file.mjs <appId> <params.json> [media args]');
  process.exit(2);
}
const params = fs.readFileSync(paramsFile, 'utf8').replace(/^\uFEFF/, '');
const r = spawnSync(process.execPath, [path.join(dir, 'selftest.mjs'), 'run', appId, params, ...mediaArgs], {
  cwd: dir, stdio: 'inherit',
});
process.exit(r.status ?? 1);
