// (CS) Lucie — Charles Sohet
import db from '../db/index.js';

/* INSCRIT, NON ADMIS (3.5.845, Charles, 1er décembre 2026 : « en AeSI, certains étudiants ne sont pas désinscrits — SLE, la loi
   nous interdit de les désinscrire — mais ils n'ont pas accès aux UE dépendantes ; les mettre en rouge refus n'a pas de sens ;
   ils restent inscrits MAIS ne peuvent pas présenter les cours et les examens ; ils doivent être sur une autre liste »).
   Tranché : « Inscrit, non admis » (pas rouge : ce n'est pas un refus), posé depuis l'écran du refus en seconde session, avec
   motif ; l'étudiant sort des groupes, des listes d'examen, des feuilles de notes et de délibération, des présences et des stages
   de CETTE unité. L'inscription reste (frais, attestation d'inscription, titre de séjour). Une ligne se retire, jamais ne s'efface. */
db.exec(`CREATE TABLE IF NOT EXISTS inscription_non_admise (
  id INTEGER PRIMARY KEY AUTOINCREMENT, etudiant_id INTEGER NOT NULL, annee_scolaire TEXT NOT NULL, ue_num INTEGER NOT NULL,
  prerequis_ue INTEGER, motif TEXT, refus_id INTEGER,
  pose_le TEXT NOT NULL DEFAULT (datetime('now')), pose_par TEXT,
  retire_le TEXT, retire_par TEXT, retire_motif TEXT)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_non_admise ON inscription_non_admise (annee_scolaire, ue_num, etudiant_id)`);

/** La clause SQL qui écarte les non-admis ; `e`, `a`, `u` : les expressions de l'étudiant, de l'année et de l'unité. */
export const sansNonAdmis = (e = 'i.etudiant_id', a = 'i.annee_scolaire', u = 'i.ue_num') =>
  ` AND NOT EXISTS (SELECT 1 FROM inscription_non_admise na WHERE na.etudiant_id = ${e} AND na.annee_scolaire = ${a}
      AND na.ue_num = ${u} AND na.retire_le IS NULL)`;

/** Les non-admis d'une unité pour l'année : Map id → { prerequis_ue, motif, pose_le, pose_par }. */
export function nonAdmisDe(annee, ueNum) {
  return new Map(db.prepare(`SELECT etudiant_id, prerequis_ue, motif, pose_le, pose_par FROM inscription_non_admise
    WHERE annee_scolaire = ? AND ue_num = ? AND retire_le IS NULL`).all(annee, Number(ueNum)).map(x => [x.etudiant_id, x]));
}

export function estNonAdmis(etudId, annee, ueNum) {
  return !!db.prepare(`SELECT 1 FROM inscription_non_admise WHERE etudiant_id = ? AND annee_scolaire = ? AND ue_num = ? AND retire_le IS NULL`)
    .get(Number(etudId), annee, Number(ueNum));
}

/** Les unités où l'étudiant est non admis (fiche, PAE). */
export function nonAdmisDeLEtudiant(etudId) {
  return db.prepare(`SELECT annee_scolaire, ue_num, prerequis_ue, motif, pose_le, pose_par FROM inscription_non_admise
    WHERE etudiant_id = ? AND retire_le IS NULL ORDER BY annee_scolaire, ue_num`).all(Number(etudId));
}

export function poserNonAdmis({ etudId, annee, ueNum, prerequis = null, motif, par, refusId = null }) {
  if (estNonAdmis(etudId, annee, ueNum)) return false;
  db.prepare(`INSERT INTO inscription_non_admise (etudiant_id, annee_scolaire, ue_num, prerequis_ue, motif, refus_id, pose_par)
    VALUES (?,?,?,?,?,?,?)`).run(Number(etudId), annee, Number(ueNum), prerequis, String(motif || '').trim() || null, refusId, par || null);
  return true;
}

export function retirerNonAdmis({ etudId, annee, ueNum, par, motif }) {
  return db.prepare(`UPDATE inscription_non_admise SET retire_le = datetime('now'), retire_par = ?, retire_motif = ?
    WHERE etudiant_id = ? AND annee_scolaire = ? AND ue_num = ? AND retire_le IS NULL`)
    .run(par || null, String(motif || '').trim() || null, Number(etudId), annee, Number(ueNum)).changes;
}
