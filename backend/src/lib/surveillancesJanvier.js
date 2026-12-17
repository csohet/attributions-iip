// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE GESTIONNAIRE DES EXAMENS (Charles, 15/12/2026 : « savoir qui a examen où, dans quel local ; le plan du local, un carré est un
 * banc ; placer des étudiants ; en cliquant sur le local, qui y est, à quelle heure, combien de surveillants ; les manques »).
 *
 * Deux choses s'enregistrent ici, le reste se lit de l'horaire des examens et de ses retouches :
 *  - LE PLAN DES BANCS d'un local d'examen (nom de la feuille des places) : rangées × bancs par rangée, et les allées (après quelles
 *    rangées on laisse un passage). Il vaut pour toutes les sessions.
 *  - LES SURVEILLANTS POSÉS À LA MAIN sur un local et un créneau d'une simulation : un ajout (une personne de plus) ou un retrait (une
 *    personne que le fichier y mettait et qui n'y est pas). Lucie déduit le reste du fichier (titulaires, colonnes SURVEILLANCE).
 * Chaque geste entre au journal de la session ; une session validée est gelée.
 */
import db from '../db/index.js';

export function migrerSurveillancesJanvier() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_examens_banc (
      nom TEXT PRIMARY KEY, rangees INTEGER NOT NULL, par_rangee INTEGER NOT NULL, allees TEXT, par TEXT, le TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS salles_examens_surveillant (
      id INTEGER PRIMARY KEY AUTOINCREMENT, simulation_id INTEGER NOT NULL, date TEXT NOT NULL, local TEXT NOT NULL,
      h1 INTEGER NOT NULL, h2 INTEGER NOT NULL, nom TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'surveillant', sens TEXT NOT NULL DEFAULT 'ajout',
      par TEXT, le TEXT DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS salles_examens_surveillant_sim ON salles_examens_surveillant (simulation_id, date);
  `);
  // Le damier choisi (Charles, 15/12/2026) ; la ligne « * » porte celui de toute la session. 0 rangée = plan non encodé.
  if (!db.prepare('PRAGMA table_info(salles_examens_banc)').all().some(c => c.name === 'disposition'))
    db.exec('ALTER TABLE salles_examens_banc ADD COLUMN disposition TEXT');
  // Combien de surveillants par local (Charles, 16/12/2026 : « paramétrer, par local, combien de surveillants nécessaires en fonction du
  // nombre d'étudiants ») : `surv_base` d'office, plus un par tranche de `surv_par` étudiants ; « * » = la règle de la session.
  const cols = db.prepare('PRAGMA table_info(salles_examens_banc)').all().map(c => c.name);
  if (!cols.includes('surv_base')) db.exec('ALTER TABLE salles_examens_banc ADD COLUMN surv_base INTEGER');
  if (!cols.includes('surv_par')) db.exec('ALTER TABLE salles_examens_banc ADD COLUMN surv_par INTEGER');
  // Un petit groupe n'a qu'un surveillant (Charles, 17/12/2026 : « moins de surveillants par local ») : jusqu'à `surv_petit` étudiants.
  if (!cols.includes('surv_petit')) db.exec('ALTER TABLE salles_examens_banc ADD COLUMN surv_petit INTEGER');
}
/** Une ligne qui ne porte plus rien (ni plan, ni damier, ni règle de surveillance) s'en va. */
const menage = () => db.prepare('DELETE FROM salles_examens_banc WHERE rangees = 0 AND disposition IS NULL AND surv_base IS NULL').run();
const DAMIERS = ['auto', 'aere', 'diagonale', 'deux_rangs', 'tiers_aligne', 'quinconce', 'rang_sur_deux', 'banc_sur_deux', 'serre'];

const erreur = (status, m) => { const e = new Error(m); e.status = status; return e; };
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const journal = (id, qui, quoi) => db.prepare('INSERT INTO salles_examens_journal (simulation_id, qui, quoi) VALUES (?,?,?)').run(id, qui, quoi);
const gelee = id => db.prepare('SELECT statut FROM salles_examens_etat WHERE simulation_id = ?').get(id)?.statut === 'valide';

/** Les plans de bancs : { nom : { rangees, par_rangee, allees: [n], disposition } } ; « * » = le damier de toute la session. */
export function bancsExamens() {
  const o = {};
  for (const r of db.prepare('SELECT nom, rangees, par_rangee, allees, disposition, surv_base, surv_par, surv_petit FROM salles_examens_banc').all())
    o[r.nom] = { rangees: r.rangees, par_rangee: r.par_rangee, allees: String(r.allees || '').split(',').map(Number).filter(n => n > 0), disposition: r.disposition || null,
      ...(r.surv_base != null ? { surv_base: r.surv_base, surv_par: r.surv_par || null, surv_petit: r.surv_petit || null } : {}) };
  return o;
}

/** Choisir le damier d'un local (ou de toute la session : nom « * ») ; vide = suivre la session (ou « auto »). Le plan encodé ne bouge pas. */
export function poserDamier({ nom, disposition }, qui) {
  nom = String(nom || '').trim(); if (!nom) throw erreur(400, 'Quel local ?');
  const d = disposition ? String(disposition) : null;
  if (d && !DAMIERS.includes(d)) throw erreur(400, 'Damier inconnu.');
  db.prepare(`INSERT INTO salles_examens_banc (nom, rangees, par_rangee, allees, disposition, par, le) VALUES (?,0,0,'',?,?,datetime('now'))
    ON CONFLICT(nom) DO UPDATE SET disposition = excluded.disposition, par = excluded.par, le = excluded.le`).run(nom, d, qui);
  menage();
  return bancsExamens();
}
/** La règle des surveillants d'un local (ou de toute la session : « * ») : `base` d'office (1 à 10), plus un par tranche de `par`
 *  étudiants (5 à 300 ; vide = jamais plus). Base vide = suivre la session (ou 2 + 1 par 40). */
export function poserRegleSurveillants({ nom, base, par, petit }, qui) {
  nom = String(nom || '').trim(); if (!nom) throw erreur(400, 'Quel local ?');
  if (base === '' || base == null) {
    db.prepare('UPDATE salles_examens_banc SET surv_base = NULL, surv_par = NULL, surv_petit = NULL WHERE nom = ?').run(nom); menage(); return bancsExamens();
  }
  const b = Math.round(Number(base)), q = par === '' || par == null ? null : Math.round(Number(par));
  if (!(b >= 1 && b <= 10)) throw erreur(400, 'Entre 1 et 10 surveillants d’office.');
  if (q != null && !(q >= 5 && q <= 300)) throw erreur(400, 'Un surveillant de plus par tranche de 5 à 300 étudiants (ou rien).');
  const pt = petit === '' || petit == null ? null : Math.round(Number(petit));
  if (pt != null && !(pt >= 1 && pt <= 60)) throw erreur(400, 'Un petit groupe : de 1 à 60 étudiants (ou rien).');
  db.prepare(`INSERT INTO salles_examens_banc (nom, rangees, par_rangee, allees, surv_base, surv_par, surv_petit, par, le) VALUES (?,0,0,'',?,?,?,?,datetime('now'))
    ON CONFLICT(nom) DO UPDATE SET surv_base = excluded.surv_base, surv_par = excluded.surv_par, surv_petit = excluded.surv_petit, par = excluded.par, le = excluded.le`).run(nom, b, q, pt, qui);
  return bancsExamens();
}
/** Les surveillants posés à la main sur une simulation. */
export function surveillancesPosees(id) {
  return db.prepare('SELECT id, date, local, h1, h2, nom, role, sens, par, le FROM salles_examens_surveillant WHERE simulation_id = ? ORDER BY date, h1, local, id').all(id);
}

/** Poser le plan des bancs d'un local ; rangées ou bancs vides = retirer le plan. */
export function poserBancs({ nom, rangees, par_rangee, allees }, qui) {
  nom = String(nom || '').trim(); if (!nom) throw erreur(400, 'Quel local ?');
  const r = Math.round(Number(rangees)), b = Math.round(Number(par_rangee));
  if (!rangees && !par_rangee) {   // retirer le plan ; le damier choisi reste
    db.prepare('UPDATE salles_examens_banc SET rangees = 0, par_rangee = 0, allees = \'\' WHERE nom = ?').run(nom);
    menage();
    return bancsExamens();
  }
  if (!(r >= 1 && r <= 60) || !(b >= 1 && b <= 60)) throw erreur(400, 'Entre 1 et 60 rangées, et 1 à 60 bancs par rangée.');
  const al = [...new Set(String(Array.isArray(allees) ? allees.join(',') : allees || '').split(/[\s,;]+/).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n < r))].sort((a, c) => a - c);
  db.prepare(`INSERT INTO salles_examens_banc (nom, rangees, par_rangee, allees, par, le) VALUES (?,?,?,?,?,datetime('now'))
    ON CONFLICT(nom) DO UPDATE SET rangees = excluded.rangees, par_rangee = excluded.par_rangee, allees = excluded.allees, par = excluded.par, le = excluded.le`)
    .run(nom, r, b, al.join(','), qui);
  return bancsExamens();
}

/** Ajouter une personne à un local et un créneau, ou retirer celle que le fichier y mettait (sens « retrait »). */
export function poserSurveillant(id, c, qui) {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  const date = String(c.date || ''), local = String(c.local || '').trim(), nom = String(c.nom || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const h1 = Math.round(Number(c.h1)), h2 = Math.round(Number(c.h2));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !local || !nom || !(h1 >= 0 && h2 > h1 && h2 <= 24 * 60)) throw erreur(400, 'Il faut un jour, un local, une heure et un nom.');
  const role = c.role === 'titulaire' ? 'titulaire' : 'surveillant', sens = c.sens === 'retrait' ? 'retrait' : 'ajout';
  if (sens === 'ajout') {
    const deja = db.prepare(`SELECT id FROM salles_examens_surveillant WHERE simulation_id = ? AND date = ? AND upper(nom) = upper(?) AND sens = 'ajout' AND local = ? AND h1 < ? AND ? < h2`).get(id, date, nom, local, h2, h1);
    if (deja) throw erreur(409, `${nom} est déjà dans ce local à cette heure.`);
  }
  db.prepare('INSERT INTO salles_examens_surveillant (simulation_id, date, local, h1, h2, nom, role, sens, par) VALUES (?,?,?,?,?,?,?,?,?)').run(id, date, local, h1, h2, nom, role, sens, qui);
  journal(id, qui, `${date} ${heure(h1)} · ${local} : ${sens === 'ajout' ? `${nom} ajouté (${role})` : `${nom} retiré`}`);
  return surveillancesPosees(id);
}

/** Défaire un geste (un ajout ou un retrait posé à la main). */
export function defaireSurveillant(id, sid, qui) {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  const x = db.prepare('SELECT * FROM salles_examens_surveillant WHERE id = ? AND simulation_id = ?').get(Number(sid), id);
  if (!x) throw erreur(404, 'Introuvable.');
  db.prepare('DELETE FROM salles_examens_surveillant WHERE id = ?').run(x.id);
  journal(id, qui, `${x.date} ${heure(x.h1)} · ${x.local} : ${x.sens === 'ajout' ? `${x.nom} n’y est plus` : `${x.nom} y revient`}`);
  return surveillancesPosees(id);
}

/* LES MODÈLES DU PLAN ET DE L'AFFICHE D'UN EXAMEN (Charles, 16/12/2026 : « pour chaque examen, imprimer un plan sur base d'un modèle
 * au choix dans la configuration » ; tranché : le plan des bancs sans noms ET l'affiche de porte). Réglés dans Configuration →
 * Documents et envois → Plans et affiches d'examen (`lucie_config` « examens_modeles »), choisis à l'impression dans Éditions.
 * Un modèle dit ce que la page porte : `blocs` (titre, epreuves, surveillants, plan, consignes), l'orientation, la taille du titre
 * et le texte des consignes. Le damier reste celui du local (ou de la session). */
export const BLOCS_MODELE = ['epreuves', 'surveillants', 'plan', 'consignes'];
const CONSIGNES = 'GSM éteints et rangés dans le sac. Sacs et manteaux à l’avant du local. Une pièce d’identité ou la carte d’étudiant sur le banc. Un banc libre entre deux étudiants : suivez le plan affiché.';
const MODELES_DEFAUT = [
  { id: 'affiche', nom: 'Affiche de porte', orientation: 'portrait', titre: 'grand', blocs: ['epreuves', 'surveillants', 'plan', 'consignes'], consignes: CONSIGNES },
  { id: 'plan', nom: 'Plan des bancs seul', orientation: 'paysage', titre: 'normal', blocs: ['epreuves', 'plan'], consignes: '' },
  { id: 'porte', nom: 'Affiche sans plan', orientation: 'portrait', titre: 'grand', blocs: ['epreuves', 'surveillants', 'consignes'], consignes: CONSIGNES },
];
export function modelesExamens() {
  try {
    const v = db.prepare("SELECT valeur FROM lucie_config WHERE cle = 'examens_modeles'").get()?.valeur;
    const m = v ? JSON.parse(v) : null;
    if (m && Array.isArray(m.modeles) && m.modeles.length) return { modeles: m.modeles, defaut: m.defaut || m.modeles[0].id };
  } catch { /* illisible : les modèles de départ */ }
  return { modeles: MODELES_DEFAUT, defaut: 'affiche' };
}
export function poserModelesExamens({ modeles, defaut } = {}) {
  if (!Array.isArray(modeles) || !modeles.length) throw erreur(400, 'Il faut au moins un modèle.');
  if (modeles.length > 12) throw erreur(400, 'Douze modèles au plus.');
  const propres = modeles.map((m, i) => {
    const nom = String(m?.nom || '').trim().slice(0, 80);
    if (!nom) throw erreur(400, `Le modèle ${i + 1} n’a pas de nom.`);
    const blocs = (Array.isArray(m.blocs) ? m.blocs : []).filter(b => BLOCS_MODELE.includes(b));
    return { id: String(m.id || `m${Date.now().toString(36)}${i}`).replace(/[^\w-]/g, '').slice(0, 30) || `m${i}`, nom,
      orientation: m.orientation === 'paysage' ? 'paysage' : 'portrait', titre: m.titre === 'normal' ? 'normal' : 'grand',
      blocs, consignes: String(m.consignes || '').slice(0, 1500) };
  });
  const ids = new Set(propres.map(m => m.id));
  if (ids.size !== propres.length) throw erreur(400, 'Deux modèles portent le même identifiant.');
  const d = ids.has(defaut) ? defaut : propres[0].id;
  db.prepare("INSERT INTO lucie_config (cle, valeur) VALUES ('examens_modeles', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur")
    .run(JSON.stringify({ modeles: propres, defaut: d }));
  return modelesExamens();
}
export const modelesDeDepart = () => ({ modeles: MODELES_DEFAUT, defaut: 'affiche' });

/* LA CHARGE DES ENSEIGNANTS, POUR LE PRORATA DES SURVEILLANCES (Charles, 16/12/2026 : « une liste détaillée des surveillants, du
 * nombre d'heures qu'ils font et d'un calcul au prorata de leurs horaires si on les connaît »). L'ETP de l'année de la simulation,
 * comme Pilotage (CT/800, PP/1000, le reste /800), attributions hors congé, toutes sections. Lucie ne connaît que la charge IIP :
 * un surveillant qu'elle ne retrouve pas dans ses fiches reste « charge inconnue ». */
export function chargesEnseignants(id) {
  const annee = db.prepare('SELECT annee_scolaire FROM salles_simulation WHERE id = ?').get(id)?.annee_scolaire;
  if (!annee) throw erreur(404, 'Simulation inconnue.');
  const conge = db.prepare('PRAGMA table_info(attribution)').all().some(c => c.name === 'en_conge') ? 'AND COALESCE(a.en_conge, 0) = 0' : '';
  const L = db.prepare(`SELECT p.id, p.nom, p.prenom,
      SUM(CASE WHEN a.type_cours = 'PP' THEN COALESCE(a.total_attribue_professeur, 0) / 1000.0 ELSE COALESCE(a.total_attribue_professeur, 0) / 800.0 END) AS etp
    FROM attribution a JOIN professeur p ON p.id = a.professeur_id
    WHERE a.annee_scolaire = ? ${conge}
    GROUP BY p.id`).all(annee);
  return { annee, enseignants: L.filter(x => x.etp > 0).map(x => ({ id: x.id, nom: x.nom, prenom: x.prenom, etp: Math.round(x.etp * 100) / 100 })) };
}
