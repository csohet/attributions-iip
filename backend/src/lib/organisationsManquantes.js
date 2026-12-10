// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* UNE ORGANISATION QUI A DES ATTRIBUTIONS A SA FICHE DE DATES. « Réouvrir cette UE » créait les attributions d'une nouvelle organisation
   sans sa ligne `organisation_ue` : elle n'apparaissait ni dans les dates des UE, ni dans le laboratoire, l'horaire ou les présences.
   La nouvelle organisation reprend la fiche de l'organisation d'origine (dates, semaines, cohorte, classe…), à modifier ensuite. */
import db from '../db/index.js';

/** Copie la fiche de l'organisation `src` (à défaut, la plus petite qui existe) vers `dst`, si `dst` n'en a pas. Rend vrai si elle a été posée. */
export function copierOrganisation(ue, section, annee, src, dst) {
  const existe = db.prepare('SELECT 1 FROM organisation_ue WHERE ue_num = ? AND section = ? AND annee_scolaire = ? AND num_organisation = ?');
  if (existe.get(ue, section, annee, dst)) return false;
  const modele = db.prepare(`SELECT * FROM organisation_ue WHERE ue_num = ? AND section = ? AND annee_scolaire = ?
    ORDER BY (num_organisation = ?) DESC, num_organisation LIMIT 1`).get(ue, section, annee, src);
  if (!modele) {
    db.prepare('INSERT INTO organisation_ue (ue_num, section, annee_scolaire, num_organisation) VALUES (?,?,?,?)').run(ue, section, annee, dst);
    return true;
  }
  const cols = Object.keys(modele).filter(c => c !== 'id' && c !== 'num_organisation');
  db.prepare(`INSERT INTO organisation_ue (${cols.join(', ')}, num_organisation) VALUES (${cols.map(() => '?').join(', ')}, ?)`)
    .run(...cols.map(c => modele[c]), dst);
  return true;
}

/** Au démarrage : les organisations qui ont des attributions et dont une organisation sœur a une fiche, sans fiche elles-mêmes. */
export function reparerOrganisationsManquantes() {
  const manquantes = db.prepare(`SELECT DISTINCT a.ue_num, a.section, a.annee_scolaire, a.num_organisation AS org FROM attribution a
    WHERE COALESCE(a.num_organisation, 1) > 1
      AND NOT EXISTS (SELECT 1 FROM organisation_ue o WHERE o.ue_num = a.ue_num AND o.section = a.section AND o.annee_scolaire = a.annee_scolaire
                        AND o.num_organisation = a.num_organisation)
      AND EXISTS (SELECT 1 FROM organisation_ue o WHERE o.ue_num = a.ue_num AND o.section = a.section AND o.annee_scolaire = a.annee_scolaire)`).all();
  let n = 0;
  for (const m of manquantes) if (copierOrganisation(m.ue_num, m.section, m.annee_scolaire, 1, m.org)) n++;
  if (n) console.log(`[organisations] ${n} fiche(s) d'organisation rétablie(s) d'après l'organisation d'origine`);
  return n;
}
