import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.env.GENSTUDIO_ROOT || 'C:/GenStudio');
const db = new DatabaseSync(path.join(root, 'data', 'genstudio.db'));
const ahmi = db.prepare("SELECT id FROM users WHERE username='AHMI'").get().id;
const t = db.prepare("SELECT id FROM users WHERE username='gs_selftest'").get();
if (t) {
  db.prepare('UPDATE jobs SET user_id=? WHERE user_id=?').run(ahmi, t.id);
  db.prepare('UPDATE uploads SET user_id=? WHERE user_id=?').run(ahmi, t.id);
  db.prepare('UPDATE joker_ledger SET user_id=? WHERE user_id=?').run(ahmi, t.id);
  db.prepare("DELETE FROM users WHERE id=?").run(t.id);
  db.prepare("INSERT INTO audit(actor_id,action,target,detail,created_at) VALUES(NULL,'selftest.cleanup','gs_selftest','jobs de test transférés à AHMI',?)").run(Date.now());
}
try { fs.unlinkSync(path.join(root, 'secrets', 'selftest.pw')); } catch { /* absent */ }
console.log(JSON.stringify(db.prepare('SELECT username, role FROM users').all()), db.prepare('SELECT COUNT(*) n FROM jobs WHERE user_id=?').get(ahmi).n, 'jobs AHMI');
