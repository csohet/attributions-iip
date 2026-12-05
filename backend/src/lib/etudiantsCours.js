// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * QUI SONT LES ÉTUDIANTS D'UN COURS, POUR UN PROFESSEUR.
 *
 * Sortis de `routes/mesCours.js` (28 octobre 2026) pour que Mes cours et la
 * prise de présence par QR lisent la MÊME liste : deux copies de cette règle
 * finiraient par ne plus nommer les mêmes étudiants.
 */
import { sansNonAdmis } from './nonAdmis.js';
import db from '../db/index.js';

// Les lignes d'attribution du professeur pour l'année : cours, organisation,
// lettre de groupe — c'est à ce titre qu'il voit et propose.
export function attributionsDe(profId, annee) {
  return db.prepare(`
    SELECT DISTINCT a.code_cours, a.ue_num,
           COALESCE(a.num_organisation, 1) AS org, a.code AS groupe,
           COALESCE(a.activite_id, 0) AS activite_id,
           (SELECT t.libelle FROM activite_type t WHERE t.id = a.activite_id) AS activite_libelle,
           (SELECT c.cours_nom FROM cours c WHERE c.cours_code = a.code_cours
             ORDER BY (c.annee_scolaire = ?) DESC LIMIT 1) AS cours_nom,
           (SELECT x.ue_nom FROM ue x WHERE x.ue_num = a.ue_num AND x.ue_nom IS NOT NULL
             ORDER BY x.annee_scolaire DESC LIMIT 1) AS ue_nom,
           a.section,
           -- Le bloc de l'unité DANS la section de l'attribution : un même
           -- numéro vit sous plusieurs sections (l'UE 95).
           (SELECT x.ue_niv FROM ue x WHERE x.ue_num = a.ue_num AND x.ue_niv IS NOT NULL
             AND (a.section IS NULL OR x.section = a.section)
             ORDER BY (x.annee_scolaire = ?) DESC, x.annee_scolaire DESC LIMIT 1) AS ue_niv
    FROM attribution a
    WHERE a.professeur_id = ? AND a.annee_scolaire = ? AND a.code_cours IS NOT NULL
      -- Les activités retirées du carnet de cotes (Répartition des étudiants) :
      -- de l'EPT, des périodes de correction… ne font pas un carnet.
      AND NOT EXISTS (SELECT 1 FROM carnet_exclusion x WHERE x.annee_scolaire = a.annee_scolaire
            AND x.cours_code = a.code_cours AND x.activite_id = COALESCE(a.activite_id, 0))
    ORDER BY a.ue_num, a.code_cours, org, groupe
  `).all(annee, annee, profId, annee);
}

/* Les étudiants du professeur pour UN cours : ceux de ses groupes quand la
 * répartition du cours existe, tous les inscrits de l'unité sinon. */
export function etudiantsDuCours(profId, coursCode, annee) {
  const miennes = attributionsDe(profId, annee).filter(a => a.code_cours === coursCode);
  if (!miennes.length) return null;   // pas son cours
  const ueNum = miennes[0].ue_num;

  /* PAR ACTIVITÉ. Un professeur porte une ou plusieurs lignes d'attribution
   * — « labo, groupe 3 », « théorie » — et chacune désigne ses étudiants :
   * ceux que la répartition a placés dans CE groupe de CETTE activité ; et
   * si l'activité n'est pas répartie (la théorie, suivie par tous), tous les
   * inscrits de l'unité. On réunit, sans doublon. */
  const repartis = db.prepare(`
    SELECT g.etudiant_id, g.num_organisation, g.groupe_code, COALESCE(g.activite_id, 0) AS activite_id,
           e.nom, e.prenom, e.id_ecampus, e.email_ecole
    FROM etudiant_cours_groupe g JOIN etudiant e ON e.id = g.etudiant_id
    WHERE g.annee_scolaire = ? AND g.cours_code = ? AND e.actif = 1${sansNonAdmis('g.etudiant_id', 'g.annee_scolaire', String(Number(ueNum) || 0))}
    ORDER BY e.nom, e.prenom
  `).all(annee, coursCode);
  const inscrits = () => db.prepare(`
    SELECT e.id, e.nom, e.prenom, e.id_ecampus, e.email_ecole
    FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
    WHERE i.annee_scolaire = ? AND i.ue_num = ? AND e.actif = 1${sansNonAdmis()}
    ORDER BY e.nom, e.prenom
  `).all(annee, ueNum);

  const parId = new Map();
  let repartition = false;
  for (const a of miennes) {
    const deLActivite = repartis.filter(x => x.activite_id === a.activite_id);
    const prefixe = a.activite_libelle ? `${a.activite_libelle} · ` : '';
    let lot;
    if (deLActivite.length) {
      repartition = true;
      lot = deLActivite
        .filter(x => (x.num_organisation ?? 1) === a.org && String(x.groupe_code || '') === String(a.groupe || ''))
        .map(x => ({ id: x.etudiant_id, nom: x.nom, prenom: x.prenom, id_ecampus: x.id_ecampus, email_ecole: x.email_ecole,
          groupe: `${prefixe}Org ${x.num_organisation ?? 1}${x.groupe_code ? ` · Gr. ${x.groupe_code}` : ''}` }));
    } else {
      lot = inscrits().map(x => ({ ...x, groupe: a.activite_libelle ? `${a.activite_libelle} · tous` : '' }));
    }
    for (const e of lot) {
      const deja = parId.get(e.id);
      if (!deja) parId.set(e.id, e);
      else if (e.groupe && !deja.groupe.split(' + ').includes(e.groupe)) {
        deja.groupe = deja.groupe ? `${deja.groupe} + ${e.groupe}` : e.groupe;
      }
    }
  }
  const premiere = miennes.find(a => a.section)?.section || null;
  const { etudiants, parSection } = rangerParSection([...parId.values()], ueNum, annee, premiere);
  return { miennes, ueNum, etudiants, repartition, parSection };
}

/* LE TRONC COMMUN, EN DEUX PARTIES (3.5.858, Charles : « vérifie que ses listes séparent bien opto et ortho » ; « intègre bien la
   notion d'opto, d'ortho et de tronc commun » ; tranché : une liste, deux parties). Une UE partagée entre sections (ue_section, ou
   ue_tc) range ses étudiants par SECTION de l'étudiant — `premiere` (celle de l'attribution) d'abord, « Sans section » en dernier —,
   puis par nom ; chacun porte `section_partie`. Listes, grille de présence et carnet suivent cet ordre. Hors tronc commun : par nom. */
export function estTroncCommun(ueNum, annee) {
  try {
    return !!db.prepare('SELECT 1 FROM ue_section WHERE annee_scolaire = ? AND ue_num = ? LIMIT 1').get(annee, ueNum)
      || !!db.prepare("SELECT 1 FROM ue WHERE ue_num = ? AND annee_scolaire = ? AND ue_tc = 'x' LIMIT 1").get(ueNum, annee);
  } catch { return false; }
}
export function rangerParSection(liste, ueNum, annee, premiere = null) {
  const parSection = estTroncCommun(ueNum, annee);
  const sec = db.prepare('SELECT section_rattachement s FROM etudiant WHERE id = ?');
  if (parSection) for (const e of liste) e.section_partie = (() => { try { return sec.get(e.id)?.s || ''; } catch { return ''; } })() || 'Sans section';
  const tete = premiere || (() => { try { return db.prepare('SELECT section FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(ueNum, annee)?.section || null; } catch { return null; } })();
  const rang = x => (x === tete ? 0 : x === 'Sans section' ? 2 : 1);
  const etudiants = liste.sort((x, y) => (parSection ? rang(x.section_partie) - rang(y.section_partie)
      || String(x.section_partie).localeCompare(String(y.section_partie), 'fr') : 0)
    || `${x.nom} ${x.prenom}`.localeCompare(`${y.nom} ${y.prenom}`, 'fr'));
  return { etudiants, parSection };
}
