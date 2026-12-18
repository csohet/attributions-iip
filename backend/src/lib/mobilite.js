/**
 * LA MOBILITÉ (Erasmus) — Charles, 18/12/2026, demande de Loubna : « un P mais Erasmus ».
 * Une période posée sur la fiche de l'étudiant : chacune de ses séances de la période compte comme une PRÉSENCE,
 * marquée « P+ » au registre (P sur fond bleu, + jaune à l'écran). ecrirePresences (lib/cep.js) l'impose à toute écriture ;
 * `appliquerMobilites` écrit les séances passées que personne n'a encodées (règle des groupes de « Remplir »).
 */
import db from '../db/index.js';
import { ecrirePresences } from './cep.js';

export function migrerMobilite() {
  db.exec(`CREATE TABLE IF NOT EXISTS etudiant_mobilite (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    etudiant_id INTEGER NOT NULL REFERENCES etudiant(id) ON DELETE CASCADE,
    du TEXT NOT NULL, au TEXT NOT NULL,
    programme TEXT NOT NULL DEFAULT 'Erasmus+',
    remarque TEXT,
    cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')),
    retire_le TEXT, retire_par TEXT, retire_motif TEXT);
    CREATE INDEX IF NOT EXISTS idx_mobilite_etudiant ON etudiant_mobilite(etudiant_id);`);
}

const jour = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const aujourdhui = () => new Date().toISOString().slice(0, 10);

export function mobilitesDe(etudId) {
  migrerMobilite();
  return db.prepare(`SELECT * FROM etudiant_mobilite WHERE etudiant_id = ? ORDER BY du DESC`).all(Number(etudId));
}

/** Les séances passées de la période : celles que « Remplir » écrirait pour lui, et celles déjà encodées autrement. */
async function lignesDe(m) {
  const fin = m.au < aujourdhui() ? m.au : aujourdhui();
  if (fin < m.du) return [];
  const { aRemplir } = await import('../routes/presencesUE.js');
  const ues = db.prepare(`SELECT DISTINCT i.annee_scolaire AS annee, i.ue_num AS ue FROM etudiant_inscription i
    WHERE i.etudiant_id = ? AND EXISTS (SELECT 1 FROM horaire_seance s WHERE s.annee_scolaire = i.annee_scolaire
      AND s.ue_num = i.ue_num AND s.date BETWEEN ? AND ?)`).all(m.etudiant_id, m.du, fin);
  const lignes = new Map();
  for (const u of ues) {
    try {
      const a = aRemplir(u.ue, u.annee, { jusquau: fin });
      for (const l of a.lignes || []) {
        if (Number(l.etudiant_id) !== Number(m.etudiant_id)) continue;
        const d = db.prepare('SELECT date FROM horaire_seance WHERE id = ?').get(l.seance_id)?.date;
        if (d && d >= m.du && d <= fin) lignes.set(l.seance_id, { seance_id: l.seance_id, etudiant_id: m.etudiant_id, statut: 'present' });
      }
    } catch { /* une UE illisible n'arrête pas les autres */ }
  }
  for (const p of db.prepare(`SELECT p.seance_id FROM presence p JOIN horaire_seance s ON s.id = p.seance_id
      WHERE p.etudiant_id = ? AND s.date BETWEEN ? AND ? AND p.statut <> 'non_concerne' AND COALESCE(p.mobilite, 0) = 0`).all(m.etudiant_id, m.du, fin)) {
    lignes.set(p.seance_id, { seance_id: p.seance_id, etudiant_id: m.etudiant_id, statut: 'present' });
  }
  return [...lignes.values()];
}

/** Écrire les séances passées des périodes actives (toutes, ou celles d'un étudiant). Rend le nombre de cases écrites. */
export async function appliquerMobilites({ etudId = null, par = 'Lucie (mobilité)' } = {}) {
  migrerMobilite();
  const actives = db.prepare(`SELECT * FROM etudiant_mobilite WHERE retire_le IS NULL AND du <= ?${etudId ? ' AND etudiant_id = ?' : ''}`)
    .all(...(etudId ? [aujourdhui(), Number(etudId)] : [aujourdhui()]));
  let n = 0;
  for (const m of actives) {
    const l = await lignesDe(m);
    if (l.length) n += ecrirePresences(l, par, 'mobilite').ecrites || 0;
  }
  return n;
}

export async function poserMobilite({ etudId, du, au, programme, remarque, par }) {
  migrerMobilite();
  if (!db.prepare('SELECT 1 FROM etudiant WHERE id = ?').get(Number(etudId))) return { erreur: 'Étudiant inconnu.' };
  if (!jour(du) || !jour(au)) return { erreur: 'Les dates de la mobilité (du … au …) sont requises.' };
  if (au < du) return { erreur: 'La fin de la mobilité précède son début.' };
  const chevauche = db.prepare(`SELECT 1 FROM etudiant_mobilite WHERE etudiant_id = ? AND retire_le IS NULL AND du <= ? AND au >= ?`).get(Number(etudId), au, du);
  if (chevauche) return { erreur: 'Une période de mobilité couvre déjà une partie de ces dates : retirez-la ou modifiez ses dates.' };
  const id = db.prepare(`INSERT INTO etudiant_mobilite (etudiant_id, du, au, programme, remarque, cree_par) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(Number(etudId), du, au, String(programme || 'Erasmus+').slice(0, 80), remarque ? String(remarque).slice(0, 500) : null, par).lastInsertRowid;
  const ecrites = await appliquerMobilites({ etudId, par });
  return { id, ecrites };
}

/** Retirer une période (motif) : ses « P+ » redeviennent des séances à encoder, sauf celles qu'une autre période couvre. */
export function retirerMobilite({ id, motif, par }) {
  migrerMobilite();
  const m = db.prepare('SELECT * FROM etudiant_mobilite WHERE id = ? AND retire_le IS NULL').get(Number(id));
  if (!m) return { erreur: 'Période introuvable ou déjà retirée.' };
  if (!String(motif || '').trim()) return { erreur: 'Dites pourquoi cette période est retirée.' };
  db.prepare(`UPDATE etudiant_mobilite SET retire_le = datetime('now'), retire_par = ?, retire_motif = ? WHERE id = ?`).run(par, String(motif).slice(0, 300), m.id);
  const lignes = db.prepare(`SELECT p.seance_id FROM presence p JOIN horaire_seance s ON s.id = p.seance_id
    WHERE p.etudiant_id = ? AND s.date BETWEEN ? AND ? AND COALESCE(p.mobilite, 0) = 1`).all(m.etudiant_id, m.du, m.au)
    .map(p => ({ seance_id: p.seance_id, etudiant_id: m.etudiant_id, statut: null }));
  const r = lignes.length ? ecrirePresences(lignes, par, 'mobilite') : { ecrites: 0 };
  return { ok: true, effacees: r.ecrites || 0 };
}
