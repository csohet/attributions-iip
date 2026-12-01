// (CS) Lucie — Charles Sohet
import db from '../db/index.js';

/* UNE ORGANISATION À UN SEUL GROUPE (3.5.843, Charles, 1er décembre 2026 — UE 335 : « le groupe C ne compte aucun étudiant »).
   La répartition du 3 novembre avait rangé les 26 étudiants de l'organisation 2 sous « Ts » (ou sans groupe), alors que ses
   attributions nomment ce groupe « C ». Règle : quand les attributions d'un cours, pour une organisation (et une activité),
   ne portent qu'UN nom de groupe, « Ts » et « sans groupe » y valent ce groupe. Appliquée au démarrage et après chaque
   enregistrement de la répartition ; elle ne touche jamais un étudiant placé dans un groupe nommé. */
export function rangerGroupeUnique({ annee = null, cours = null } = {}) {
  const lignes = db.prepare(`SELECT DISTINCT annee_scolaire a, cours_code c, activite_id act, COALESCE(num_organisation, 1) org
    FROM etudiant_cours_groupe
    WHERE (groupe_code IS NULL OR TRIM(groupe_code) = '' OR UPPER(TRIM(groupe_code)) = 'TS')
      AND (? IS NULL OR annee_scolaire = ?) AND (? IS NULL OR cours_code = ?)`).all(annee, annee, cours, cours);
  const codes = db.prepare(`SELECT DISTINCT TRIM(code) code FROM attribution
    WHERE annee_scolaire = ? AND code_cours = ? AND COALESCE(activite_id, 0) = ? AND COALESCE(num_organisation, 1) = ?
      AND code IS NOT NULL AND TRIM(code) <> '' AND UPPER(TRIM(code)) <> 'TS' AND code NOT LIKE '\\_\\_%' ESCAPE '\\'`);
  const maj = db.prepare(`UPDATE etudiant_cours_groupe SET groupe_code = ?, maj_le = datetime('now'), maj_par = 'Lucie (groupe unique)'
    WHERE annee_scolaire = ? AND cours_code = ? AND activite_id = ? AND COALESCE(num_organisation, 1) = ?
      AND (groupe_code IS NULL OR TRIM(groupe_code) = '' OR UPPER(TRIM(groupe_code)) = 'TS')`);
  let n = 0;
  db.transaction(() => {
    for (const l of lignes) {
      const c = codes.all(l.a, l.c, l.act, l.org);
      if (c.length === 1) n += maj.run(c[0].code, l.a, l.c, l.act, l.org).changes;
    }
  })();
  return n;
}
