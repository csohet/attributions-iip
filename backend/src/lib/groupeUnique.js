// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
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
  /* LES PASSAGES D'EXAMEN SUIVENT (3.5.844) : un passage qui choisissait « Ts » choisit désormais le groupe où ces étudiants sont
     rangés — sans quoi ils sortiraient des listes d'examen. Seulement quand plus aucun étudiant du cours n'est sous « Ts ». */
  const restants = db.prepare(`SELECT COUNT(*) n FROM etudiant_cours_groupe WHERE annee_scolaire = ? AND cours_code = ? AND UPPER(TRIM(groupe_code)) = 'TS'`);
  const passages = (() => { try { return db.prepare(`SELECT id, groupes FROM epreuve_passage WHERE annee_scolaire = ? AND cours_code = ?`); } catch { return null; } })();
  const majP = (() => { try { return db.prepare('UPDATE epreuve_passage SET groupes = ? WHERE id = ?'); } catch { return null; } })();
  let n = 0;
  db.transaction(() => {
    const versParCours = new Map();
    for (const l of lignes) {
      const c = codes.all(l.a, l.c, l.act, l.org);
      if (c.length !== 1) continue;
      const k = `${l.a}|${l.c}`;
      const avaitTs = db.prepare(`SELECT COUNT(*) n FROM etudiant_cours_groupe WHERE annee_scolaire = ? AND cours_code = ? AND activite_id = ?
        AND COALESCE(num_organisation, 1) = ? AND UPPER(TRIM(groupe_code)) = 'TS'`).get(l.a, l.c, l.act, l.org).n;
      n += maj.run(c[0].code, l.a, l.c, l.act, l.org).changes;
      if (avaitTs) { if (!versParCours.has(k)) versParCours.set(k, new Set()); versParCours.get(k).add(c[0].code); }
    }
    if (passages && majP) for (const [k, vers] of versParCours) {
      const [a, cours] = k.split('|');
      if (restants.get(a, cours).n) continue;
      for (const p of passages.all(a, cours)) {
        let g; try { g = JSON.parse(p.groupes || '[]'); } catch { continue; }
        if (!g.some(x => String(x).toUpperCase() === 'TS')) continue;
        const nv = [...new Set([...g.filter(x => String(x).toUpperCase() !== 'TS'), ...vers])];
        majP.run(JSON.stringify(nv), p.id);
      }
    }
  })();
  return n;
}
