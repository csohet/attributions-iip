// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'HORAIRE D'EXAMENS SUR MESURE (Charles, 16/12/2026 : « proposer de créer un horaire d'examens sur mesure selon les dispos des profs
 * pour réduire l'encadrement dans les locaux » ; tranché : tout le campus ; aussi déplacer des examens ; une demi-journée = 4 h de
 * travail, donc deux examens de 2 h ; le titulaire compte ; les disponibilités = l'agenda habituel, l'espace de l'enseignant plus tard ;
 * le secrétariat surveille aussi).
 *
 * Le calcul se fait à l'écran (`frontend/src/lib/horaireSurMesure.js`). Le serveur garde :
 *  · les DÉPLACEMENTS proposés et la décision de chaque école (`salles_examens_deplacement`) : proposé → accepté | refusé (motif).
 *    L'IIP décide dans Lucie, la HELB par son lien. Seul un déplacement ACCEPTÉ change le jour et l'heure de l'examen
 *    (`appliquerDeplacements`, lu par `donneesServies`) ;
 *  · les RENFORTS du secrétariat (`salles_examens_renfort`) : des personnes qui surveillent sans charge d'enseignement ;
 *  · ce qu'il faut pour juger les disponibilités : la charge de chaque enseignant, son agenda (vert, orange, rouge), ses séances de cours
 *    pendant la session.
 */
import db from '../db/index.js';
import { cleActivite } from './retouchesJanvier.js';
import { cleExamen, SECTION_HELB } from './examensJanvier.js';
import { chargesEnseignants } from './surveillancesJanvier.js';

const erreur = (status, m) => { const e = new Error(m); e.status = status; return e; };
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const journal = (id, qui, quoi) => db.prepare('INSERT INTO salles_examens_journal (simulation_id, qui, quoi) VALUES (?,?,?)').run(id, qui, quoi);
const gelee = id => db.prepare('SELECT statut FROM salles_examens_etat WHERE simulation_id = ?').get(id)?.statut === 'valide';
const minutes = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : null; };

export function migrerHoraireSurMesure() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_examens_deplacement (
      simulation_id INTEGER NOT NULL,
      cle TEXT NOT NULL,
      ecole TEXT NOT NULL,
      date TEXT NOT NULL, h1 INTEGER NOT NULL, h2 INTEGER NOT NULL,
      gain INTEGER, raison TEXT,
      statut TEXT NOT NULL DEFAULT 'propose',
      motif TEXT, propose_par TEXT, propose_le TEXT DEFAULT (datetime('now')),
      decide_par TEXT, decide_le TEXT,
      PRIMARY KEY (simulation_id, cle));
    CREATE TABLE IF NOT EXISTS salles_examens_renfort (
      simulation_id INTEGER NOT NULL,
      nom TEXT NOT NULL,
      par TEXT, le TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (simulation_id, nom));
  `);
}

/** L'école d'un examen : le code d'UE de la HELB, sinon la section du fichier ; le reste est à l'IIP. */
export function ecoleDe(l) {
  if (cleExamen(l.intitule || '')?.helb) return 'HELB';
  return SECTION_HELB[String(l.section || '').split(/[\s/]/)[0].toUpperCase()] ? 'HELB' : 'IIP';
}

export const deplacementsDe = id => db.prepare(`SELECT cle, ecole, date, h1, h2, gain, raison, statut, motif, propose_par, propose_le, decide_par, decide_le
  FROM salles_examens_deplacement WHERE simulation_id = ? ORDER BY propose_le, cle`).all(id);

/** Les examens déplacés ACCEPTÉS prennent leur nouveau jour et leur nouvelle heure (la durée suit). Rend le nombre appliqué. */
export function appliquerDeplacements(id, lignes) {
  let n = 0;
  const acc = new Map(db.prepare("SELECT cle, date, h1, h2 FROM salles_examens_deplacement WHERE simulation_id = ? AND statut = 'accepte'").all(id).map(d => [d.cle, d]));
  if (!acc.size) return 0;
  for (const l of lignes) {
    const d = acc.get(cleActivite(l)); if (!d) continue;
    l.deplace = { date: l.date, h1: l.h1, h2: l.h2 };
    l.date = d.date; l.h1 = d.h1; l.h2 = d.h2; n++;
  }
  return n;
}

const lignesDe = id => {
  const s = db.prepare('SELECT examens FROM salles_simulation WHERE id = ?').get(id);
  if (!s?.examens) throw erreur(404, 'Aucun horaire des examens déposé sur cette simulation.');
  return JSON.parse(s.examens).lignes;
};

/** Enregistrer une proposition : elle remplace les déplacements encore « proposés » ; une décision déjà prise reste. */
export function proposerDeplacements(id, liste, qui) {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  if (!Array.isArray(liste)) throw erreur(400, 'Liste attendue.');
  const lignes = new Map(lignesDe(id).map(l => [cleActivite(l), l]));
  const decides = new Set(db.prepare("SELECT cle FROM salles_examens_deplacement WHERE simulation_id = ? AND statut <> 'propose'").all(id).map(x => x.cle));
  const ins = db.prepare(`INSERT INTO salles_examens_deplacement (simulation_id, cle, ecole, date, h1, h2, gain, raison, propose_par) VALUES (?,?,?,?,?,?,?,?,?)`);
  let n = 0;
  db.transaction(() => {
    db.prepare("DELETE FROM salles_examens_deplacement WHERE simulation_id = ? AND statut = 'propose'").run(id);
    for (const d of liste.slice(0, 500)) {
      const l = lignes.get(String(d.cle || '')); if (!l || decides.has(d.cle)) continue;
      const date = String(d.date || ''), h1 = Math.round(Number(d.h1)), h2 = Math.round(Number(d.h2));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(h1 >= 0 && h2 > h1 && h2 <= 24 * 60)) continue;
      ins.run(id, d.cle, ecoleDe(l), date, h1, h2, Number.isFinite(+d.gain) ? Math.round(+d.gain) : null, String(d.raison || '').slice(0, 300), qui);
      n++;
    }
    journal(id, qui, `Horaire sur mesure : ${n} déplacement${n > 1 ? 's' : ''} proposé${n > 1 ? 's' : ''}`);
  })();
  return { enregistres: n, deplacements: deplacementsDe(id) };
}

/** Accepter ou refuser un déplacement (un refus se motive) ; `statut` « propose » le remet à décider. `ecole` borne qui décide quoi. */
export function deciderDeplacement(id, { cle, statut, motif }, qui, ecole = null) {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  const d = db.prepare('SELECT * FROM salles_examens_deplacement WHERE simulation_id = ? AND cle = ?').get(id, String(cle || ''));
  if (!d) throw erreur(404, 'Déplacement introuvable.');
  if (ecole && d.ecole !== ecole) throw erreur(403, 'Ce déplacement est décidé par l’autre école.');
  if (!['accepte', 'refuse', 'propose'].includes(statut)) throw erreur(400, 'Décision inconnue.');
  const m = String(motif || '').trim().slice(0, 300);
  if (statut === 'refuse' && !m) throw erreur(400, 'Un refus se motive.');
  db.prepare(`UPDATE salles_examens_deplacement SET statut = ?, motif = ?, decide_par = ?, decide_le = ${statut === 'propose' ? 'NULL' : "datetime('now')"} WHERE simulation_id = ? AND cle = ?`)
    .run(statut, statut === 'refuse' ? m : null, statut === 'propose' ? null : qui, id, d.cle);
  const [date0, h0, ...t] = d.cle.split('|');
  journal(id, qui, `Déplacement ${statut === 'accepte' ? 'accepté' : statut === 'refuse' ? `refusé (${m})` : 'remis à décider'} : ${t.join('|').slice(0, 70)} · ${date0} ${heure(+h0)} → ${d.date} ${heure(d.h1)}`);
  return deplacementsDe(id);
}

export const renfortsDe = id => db.prepare('SELECT nom, par, le FROM salles_examens_renfort WHERE simulation_id = ? ORDER BY nom').all(id);
export function poserRenfort(id, { nom, retirer }, qui) {
  const n = String(nom || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (n.length < 3) throw erreur(400, 'Un nom, s’il vous plaît.');
  if (retirer) db.prepare('DELETE FROM salles_examens_renfort WHERE simulation_id = ? AND nom = ?').run(id, n);
  else db.prepare('INSERT OR IGNORE INTO salles_examens_renfort (simulation_id, nom, par) VALUES (?,?,?)').run(id, n, qui);
  return renfortsDe(id);
}

/** Ce que l'écran lit pour juger : la charge (ETP) de chaque enseignant, son agenda habituel (cases de la base de l'école, 0 rouge,
 *  2 orange, sans case = vert ; « toute l'année » et le premier quadrimestre), ses séances de cours pendant la session, les renforts,
 *  et les déplacements. `du`/`au` = les jours de la session. */
export function disponibilitesExamens(id, { du, au } = {}) {
  const { annee, enseignants } = chargesEnseignants(id);
  const base = db.prepare('SELECT jour, debut, fin FROM planning_base ORDER BY jour, debut').all().map(b => ({ jour: b.jour, h1: minutes(b.debut), h2: minutes(b.fin), debut: b.debut }));
  const ids = new Set(enseignants.map(e => String(e.id)));
  const agenda = new Map();
  try {
    for (const c of db.prepare("SELECT cible, quadrimestre, jour, debut, valeur FROM planning_contrainte WHERE type = 'prof' AND quadrimestre IN ('AN', 'Q1')").all()) {
      if (!ids.has(c.cible)) continue;
      const b = base.find(x => x.jour === c.jour && x.debut === c.debut); if (!b) continue;
      const l = agenda.get(c.cible) || agenda.set(c.cible, []).get(c.cible);
      const deja = l.find(x => x.jour === c.jour && x.h1 === b.h1);
      if (deja) deja.v = Math.min(deja.v, c.valeur); else l.push({ jour: c.jour, h1: b.h1, h2: b.h2, v: c.valeur });
    }
  } catch { /* pas de planning */ }
  const cours = new Map();
  if (du && au) {
    try {
      for (const s of db.prepare(`SELECT professeur_id p, date, heure_debut d, heure_fin f FROM horaire_seance
          WHERE professeur_id IS NOT NULL AND date BETWEEN ? AND ? AND COALESCE(annule, 0) = 0`).all(du, au)) {
        const h1 = minutes(s.d), h2 = minutes(s.f); if (h1 == null || h2 == null) continue;
        const k = String(s.p); (cours.get(k) || cours.set(k, []).get(k)).push({ date: s.date, h1, h2 });
      }
    } catch { /* pas d'horaire */ }
  }
  return {
    annee,
    enseignants: enseignants.map(e => ({ ...e, agenda: agenda.get(String(e.id)) || [], cours: cours.get(String(e.id)) || [] })),
    avec_agenda: enseignants.filter(e => agenda.has(String(e.id))).length,
    avec_cours: enseignants.filter(e => cours.has(String(e.id))).length,
    renforts: renfortsDe(id),
    deplacements: deplacementsDe(id),
  };
}

/** Plusieurs surveillances en un geste (la proposition acceptée) ; un doublon est passé, pas une erreur. */
export function poserSurveillances(id, liste, qui, poserSurveillant) {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  if (!Array.isArray(liste) || !liste.length) throw erreur(400, 'Rien à poser.');
  let n = 0, deja = 0;
  db.transaction(() => {
    for (const c of liste.slice(0, 2000)) {
      try { poserSurveillant(id, { ...c, role: 'surveillant', sens: 'ajout' }, qui); n++; }
      catch (e) { if (e.status === 409) deja++; else throw e; }
    }
  })();
  return { poses: n, deja };
}
