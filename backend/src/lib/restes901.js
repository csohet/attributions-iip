// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES RESTES DE L'UE 901 EN 2026-2027. 901 est l'ancien numéro de l'UE 333 (AeSI, référentiel 2025-2026). En 2026-2027 tout vit sous
   333, mais le calendrier des sessions et deux séances de délibération vides portaient encore 901 : l'UE paraissait sous les deux
   numéros. Retirés une fois (`lucie_config` « restes_901_2026 »), et seulement s'ils n'ont toujours ni inscrit, ni note, ni décision. */
import db from '../db/index.js';

const FAIT = 'restes_901_2026', A = '2026-2027', UE = 901;

export function retirerRestes901() {
  try {
    if (db.prepare('SELECT 1 FROM lucie_config WHERE cle = ?').get(FAIT)) return;
    const n = (sql, ...p) => { try { return db.prepare(sql).get(...p)?.n || 0; } catch { return 0; } };
    const vivant = n('SELECT COUNT(*) n FROM etudiant_inscription WHERE ue_num = ? AND annee_scolaire = ?', UE, A)
      + n('SELECT COUNT(*) n FROM etudiant_note_detail WHERE ue_num = ? AND annee_scolaire = ?', UE, A)
      + n('SELECT COUNT(*) n FROM deliberation_resultat WHERE ue_num = ?', UE)
      + n('SELECT COUNT(*) n FROM attribution WHERE ue_num = ? AND annee_scolaire = ?', UE, A)
      + n('SELECT COUNT(*) n FROM deliberation_seance WHERE ue_num = ? AND annee_scolaire = ? AND cloturee = 1', UE, A);
    if (vivant) { console.warn(`[restes 901] non retirés : ${vivant} trace(s) vivante(s) sous 901 en ${A}.`); return; }
    const compte = db.transaction(() => {
      let t = 0;
      const ids = db.prepare('SELECT id FROM deliberation_seance WHERE ue_num = ? AND annee_scolaire = ?').all(UE, A).map(x => x.id);
      for (const id of ids) { try { t += db.prepare('DELETE FROM deliberation_presence WHERE seance_id = ?').run(id).changes; } catch { /* */ } }
      t += db.prepare('DELETE FROM deliberation_seance WHERE ue_num = ? AND annee_scolaire = ?').run(UE, A).changes;
      for (const tb of ['epreuve_session1', 'deliberation_session2']) {
        try { t += db.prepare(`DELETE FROM ${tb} WHERE ue_num = ? AND annee_scolaire = ?`).run(UE, A).changes; } catch { /* */ }
      }
      db.prepare("INSERT INTO lucie_config (cle, valeur) VALUES (?, datetime('now'))").run(FAIT);
      return t;
    })();
    console.log(`[restes 901] ${compte} ligne(s) retirée(s) (calendrier et séances vides de ${A}).`);
  } catch (e) { console.warn('[restes 901]', e.message); }
}
