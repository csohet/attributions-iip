// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE RÉGLAGE DES PERTES D'UNE PÉRIODE DES LOCAUX DU CAMPUS — gardé dans Lucie pour que Lucie et le lien de l'ASBL voient les mêmes
 * effectifs. Taux mensuels par bloc (ba1, ba2, ba3, spe, autre), exceptions par UE (« UE 250 » ou le nom d'un cours sans numéro), taux de
 * présents. Le calcul lui-même vit à l'écran (`frontend/src/lib/pertesLocaux.js`). Seule la direction et le secrétariat le modifient.
 */
import db from '../db/index.js';

const BLOCS = ['ba1', 'ba2', 'ba3', 'spe', 'autre'];

export function migrerPertesSalles(dbx = db) {
  dbx.exec(`CREATE TABLE IF NOT EXISTS salles_pertes (
    simulation_id INTEGER PRIMARY KEY, reglage TEXT NOT NULL, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')))`);
}
try { migrerPertesSalles(); } catch (e) { console.error('[pertes salles] migration', e.message); }

const refus = m => { const e = new Error(m); e.status = 400; return e; };
const taux = (v, quoi) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 0.5) throw refus(`Taux illisible pour ${quoi} (entre 0 et 50 % par mois).`);
  return Math.round(n * 10000) / 10000;
};

/** Le réglage gardé d'une période, ou null (l'écran prend alors les valeurs par défaut). */
export function reglagePertes(simId) {
  const r = db.prepare('SELECT reglage, maj_par, maj_le FROM salles_pertes WHERE simulation_id = ?').get(Number(simId));
  if (!r) return { reglage: null, maj_par: null, maj_le: null };
  let reglage = null; try { reglage = JSON.parse(r.reglage); } catch { reglage = null; }
  return { reglage, maj_par: r.maj_par, maj_le: r.maj_le };
}

export function poserReglagePertes(simId, corps, par) {
  const id = Number(simId);
  if (!db.prepare('SELECT 1 FROM salles_simulation WHERE id = ?').get(id)) throw refus('Période introuvable.');
  const bloc = {};
  for (const k of BLOCS) if (corps?.bloc?.[k] != null) bloc[k] = taux(corps.bloc[k], k.toUpperCase());
  const ue = {};
  const entrees = Object.entries(corps?.ue || {});
  if (entrees.length > 300) throw refus('Trop d’exceptions (300 au plus).');
  for (const [k, v] of entrees) { const c = String(k).trim().slice(0, 160); if (c) ue[c] = taux(v, c); }
  let presents = null;
  if (corps?.presents != null) {
    presents = Number(corps.presents);
    if (!Number.isFinite(presents) || presents < 0.3 || presents > 1) throw refus('Taux de présents illisible (entre 30 et 100 %).');
    presents = Math.round(presents * 100) / 100;
  }
  const reglage = JSON.stringify({ bloc, ue, ...(presents != null ? { presents } : {}) });
  db.prepare(`INSERT INTO salles_pertes (simulation_id, reglage, maj_par, maj_le) VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(simulation_id) DO UPDATE SET reglage = excluded.reglage, maj_par = excluded.maj_par, maj_le = excluded.maj_le`).run(id, reglage, par || null);
  return reglagePertes(id);
}
