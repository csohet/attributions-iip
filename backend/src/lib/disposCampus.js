// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES DISPONIBILITÉS DE TOUT LE CAMPUS (Horaires et logistique, étape 2 ; Charles, 18/12/2026 : « le choix des desiderata des professeurs,
 * vert orange rouge » ; « tout Prigogine, HELB et IIP »).
 * Une seule mécanique : `planning_contrainte`, posée sur la base de l'école, le vert ne s'écrit pas (2 orange, 0 rouge).
 *  - un enseignant de l'IIP : type « prof », cible = son numéro de fiche (l'agenda que Lucie connaît déjà, commun à ses sections) ;
 *  - une personne de la HELB ou de l'ASBL : type « campus », cible = son nom en capitales (la clé des personnes des examens).
 * « A peint » = au moins une case orange ou rouge ; « proposé » = une proposition de l'enseignant attend (espace enseignant).
 */
import db from '../db/index.js';
import { baseEcole, ecrireContraintes } from './simulationHoraire.js';
import { cleNom } from './horaireSurMesure.js';

const erreur = (status, message) => Object.assign(new Error(message), { status });

/** La liste : qui doit dire ses disponibilités, et où il en est. */
export function vueDisponibilites(annee) {
  const peint = new Map(db.prepare(`SELECT type, cible, COUNT(*) n, MAX(maj_le) le FROM planning_contrainte WHERE type IN ('prof', 'campus') GROUP BY type, cible`).all()
    .map(x => [`${x.type}|${x.cible}`, x]));
  let props = new Map();
  try { props = new Map(db.prepare(`SELECT professeur_id, COUNT(*) n FROM dispo_proposition WHERE statut = 'en_attente' GROUP BY professeur_id`).all().map(x => [String(x.professeur_id), x.n])); }
  catch { /* table absente : aucune proposition */ }
  const iip = db.prepare(`SELECT p.id, p.nom, p.prenom,
      GROUP_CONCAT(DISTINCT COALESCE(NULLIF(a.section, ''), (SELECT section FROM ue WHERE ue_num = a.ue_num AND annee_scolaire = a.annee_scolaire LIMIT 1))) sections
    FROM attribution a JOIN professeur p ON p.id = a.professeur_id
    WHERE a.annee_scolaire = ? AND COALESCE(a.periodes_attribuees, 0) > 0 AND COALESCE(a.type_cours, '') <> 'Z'
    GROUP BY p.id ORDER BY p.nom, p.prenom`).all(annee).map(p => {
    const k = peint.get(`prof|${p.id}`);
    return { type: 'prof', cible: String(p.id), ecole: 'IIP', nom: `${String(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim(),
      sections: String(p.sections || '').split(',').filter(Boolean).sort(), cases: k?.n || 0, maj_le: k?.le || null, proposition: props.get(String(p.id)) || 0 };
  });
  let autres = [];
  try {
    autres = db.prepare(`SELECT nom, ecole FROM salles_examens_personne WHERE upper(COALESCE(ecole, '')) NOT IN ('', 'IIP') ORDER BY nom`).all().map(p => {
      const k = peint.get(`campus|${cleNom(p.nom)}`);
      return { type: 'campus', cible: cleNom(p.nom), ecole: String(p.ecole).toUpperCase(), nom: p.nom, sections: [], cases: k?.n || 0, maj_le: k?.le || null, proposition: 0 };
    });
  } catch { /* table absente : personne de la HELB connue */ }
  return { base: baseEcole(), personnes: [...iip, ...autres] };
}

/** L'agenda d'une personne, tous quadrimestres. */
export function agendaDe(type, cible) {
  if (!['prof', 'campus'].includes(type) || !cible) throw erreur(400, 'Personne inconnue.');
  return { base: baseEcole(), cases: db.prepare(`SELECT quadrimestre, jour, debut, valeur FROM planning_contrainte WHERE type = ? AND cible = ?`).all(type, String(cible)) };
}

/** Peindre l'agenda d'une personne pour un quadrimestre (AN, Q1, Q2) : remplace ses cases. */
export function poserAgenda({ type, cible, quadrimestre, cases }, par) {
  if (!['prof', 'campus'].includes(type) || !cible) throw erreur(400, 'Personne inconnue.');
  if (type === 'prof' && !db.prepare('SELECT 1 FROM professeur WHERE id = ?').get(Number(cible))) throw erreur(404, 'Enseignant inconnu.');
  ecrireContraintes(type, String(cible), quadrimestre || 'AN', Array.isArray(cases) ? cases : [], par);
  return agendaDe(type, cible);
}
