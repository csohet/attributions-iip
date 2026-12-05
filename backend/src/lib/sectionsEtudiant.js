// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LES SECTIONS EN PLUS D'UN ÉTUDIANT. Fiche → Identité → « + Ajouter une section ». */
import db from '../db/index.js';

export function migrerSectionsPlus(base = db) {
  base.exec(`CREATE TABLE IF NOT EXISTS etudiant_section_plus (
    etudiant_id INTEGER NOT NULL, section TEXT NOT NULL, depuis TEXT, par TEXT, le TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (etudiant_id, section))`);
}
try { migrerSectionsPlus(); } catch (e) { console.error('[sections en plus] migration', e.message); }

/** Les sections en plus d'un étudiant (sans la principale). */
export function sectionsPlus(etudId) {
  try { return db.prepare('SELECT section FROM etudiant_section_plus WHERE etudiant_id = ? ORDER BY section').all(Number(etudId)).map(x => x.section); }
  catch { return []; }
}

/** L'étudiant est-il (aussi) de cette section par une section en plus ? */
export function aLaSectionEnPlus(etudId, section) {
  if (!section) return false;
  try { return !!db.prepare('SELECT 1 FROM etudiant_section_plus WHERE etudiant_id = ? AND section = ?').get(Number(etudId), section); }
  catch { return false; }
}

export function ajouterSection(etudId, section, { depuis = null, par = null } = {}) {
  db.prepare(`INSERT INTO etudiant_section_plus (etudiant_id, section, depuis, par) VALUES (?,?,?,?)
    ON CONFLICT(etudiant_id, section) DO UPDATE SET depuis = COALESCE(excluded.depuis, depuis), par = excluded.par, le = datetime('now')`)
    .run(Number(etudId), section, depuis, par);
}
export function retirerSection(etudId, section) {
  return db.prepare('DELETE FROM etudiant_section_plus WHERE etudiant_id = ? AND section = ?').run(Number(etudId), section).changes;
}
export function listeSectionsPlus(etudId) {
  try { return db.prepare('SELECT section, depuis, par, le FROM etudiant_section_plus WHERE etudiant_id = ? ORDER BY section').all(Number(etudId)); }
  catch { return []; }
}
