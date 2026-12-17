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

/** ADOPTER UN SCÉNARIO DE LA SIMULATION (Charles, 17/12/2026) : les déplacements de l'IIP sont acceptés d'emblée (au nom de qui adopte),
 *  ceux de la HELB partent en proposition sur son lien ; un déplacement déjà décidé ne change pas ; les autres propositions restent.
 *  `retoucher` est passé par la route (les locaux, sous la clé de l'écrit APRÈS son déplacement). Tout ou rien. */
export function adopterSimulation(id, { deplacements = [], locaux = [] } = {}, qui, retoucher, ecoleDecide = 'IIP') {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  if (!Array.isArray(deplacements) || !Array.isArray(locaux)) throw erreur(400, 'Listes attendues.');
  const lignes = new Map(lignesDe(id).map(l => [cleActivite(l), l]));
  const decides = new Set(db.prepare("SELECT cle FROM salles_examens_deplacement WHERE simulation_id = ? AND statut <> 'propose'").all(id).map(x => x.cle));
  const up = db.prepare(`INSERT INTO salles_examens_deplacement (simulation_id, cle, ecole, date, h1, h2, gain, raison, statut, propose_par, decide_par, decide_le)
    VALUES (?,?,?,?,?,?,NULL,?,?,?,?,${"CASE WHEN ? = 'accepte' THEN datetime('now') ELSE NULL END"})
    ON CONFLICT(simulation_id, cle) DO UPDATE SET date = excluded.date, h1 = excluded.h1, h2 = excluded.h2, raison = excluded.raison, statut = excluded.statut,
      propose_par = excluded.propose_par, propose_le = datetime('now'), decide_par = excluded.decide_par, decide_le = excluded.decide_le, motif = NULL`);
  let acceptes = 0, proposes = 0, poses = 0; const ignores = [];
  db.transaction(() => {
    for (const d of deplacements.slice(0, 500)) {
      const l = lignes.get(String(d.cle || ''));
      if (!l || decides.has(d.cle)) { ignores.push(d.cle); continue; }
      const date = String(d.date || ''), h1 = Math.round(Number(d.h1)), h2 = Math.round(Number(d.h2));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(h1 >= 0 && h2 > h1 && h2 <= 24 * 60)) throw erreur(400, 'Déplacement invalide.');
      const ecole = ecoleDe(l), statut = ecoleDecide === '*' || ecole === ecoleDecide ? 'accepte' : 'propose';
      up.run(id, d.cle, ecole, date, h1, h2, String(d.raison || 'Simulation de la session').slice(0, 300), statut, qui, statut === 'accepte' ? qui : null, statut);
      if (statut === 'accepte') acceptes++; else proposes++;
    }
    for (const x of locaux.slice(0, 500)) { retoucher(id, { cle: String(x.cle || ''), locaux: x.locaux }, qui, { lignesAvecDeplacements: true }); poses++; }
    journal(id, qui, `Simulation adoptée : ${acceptes} déplacement${acceptes > 1 ? 's' : ''} accepté${acceptes > 1 ? 's' : ''}, ${proposes} proposé${proposes > 1 ? 's' : ''} à l’autre école, ${poses} écrit${poses > 1 ? 's' : ''} aux locaux fixés`);
  })();
  return { acceptes, proposes, locaux: poses, ignores, deplacements: deplacementsDe(id) };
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
  const { annee, enseignants: ens0 } = chargesEnseignants(id);
  // Une personne de la HELB qui enseigne aussi à l'IIP n'est comptée qu'une fois (son dû IIP fait foi).
  const deja = new Set(ens0.map(e => `${e.nom} ${e.prenom || ''}`.toUpperCase().replace(/\s+/g, ' ').trim()));
  const enseignants = [...ens0, ...chargesSaisies().filter(p => !deja.has(`${p.nom} ${p.prenom || ''}`.toUpperCase().replace(/\s+/g, ' ').trim()))];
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

/* ─── LES PERSONNES DE LA SESSION (Charles, 16/12/2026 : « je dois faire les rapprochements entre noms et prénoms proches… car ils sont
 * en HE » ; tranché : Lucie propose, on confirme et on choisit le nom gardé ; la charge d'une personne de la HELB se saisit à la main ;
 * une face « Les personnes »). Deux registres, pour tout le campus (ils valent d'une session et d'un fichier à l'autre) :
 *  · `salles_examens_alias` : une façon d'écrire un nom (« A. DUPONT », « Dupont A ») → le nom gardé. `donneesServies` récrit avec lui
 *    les titulaires, les surveillants du fichier et les surveillances posées : tout le simulateur ne voit plus qu'une personne ;
 *  · `salles_examens_personne` : le nom gardé, son école, et sa charge (ETP) quand Lucie n'a pas sa fiche (la HELB). Une charge saisie
 *    entre dans le dû (4 h par dixième) comme celle d'un enseignant de l'IIP. */
export function migrerPersonnesExamens() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_examens_alias (
      variante TEXT PRIMARY KEY,
      nom TEXT NOT NULL,
      par TEXT, le TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS salles_examens_personne (
      nom TEXT PRIMARY KEY,
      ecole TEXT,
      etp REAL,
      par TEXT, le TEXT DEFAULT (datetime('now')));
  `);
}
export const cleNom = n => String(n || '').replace(/\s+/g, ' ').trim().toUpperCase();
const propre = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 80);

export function personnesExamens() {
  return {
    alias: Object.fromEntries(db.prepare('SELECT variante, nom FROM salles_examens_alias').all().map(a => [a.variante, a.nom])),
    personnes: db.prepare('SELECT nom, ecole, etp, par, le FROM salles_examens_personne ORDER BY nom').all(),
  };
}

/** Réunir des façons d'écrire sous un nom gardé. Le nom gardé ne pointe vers rien ; une variante déjà réunie ailleurs change de groupe. */
export function reunirNoms({ variantes, nom, ecole }, qui) {
  const garde = propre(nom);
  if (garde.length < 3) throw erreur(400, 'Le nom gardé est trop court.');
  const V = [...new Set((variantes || []).map(propre).filter(Boolean))].filter(v => cleNom(v) !== cleNom(garde));
  if (!V.length) throw erreur(400, 'Rien à réunir.');
  db.transaction(() => {
    const ins = db.prepare(`INSERT INTO salles_examens_alias (variante, nom, par) VALUES (?,?,?)
      ON CONFLICT(variante) DO UPDATE SET nom = excluded.nom, par = excluded.par, le = datetime('now')`);
    for (const v of V) ins.run(cleNom(v), garde, qui);
    db.prepare('DELETE FROM salles_examens_alias WHERE variante = ?').run(cleNom(garde));
    // Ce qui pointait vers une variante pointe désormais vers le nom gardé ; sa charge saisie suit si le nom gardé n'en a pas.
    for (const v of V) {
      db.prepare('UPDATE salles_examens_alias SET nom = ? WHERE upper(nom) = ?').run(garde, cleNom(v));
      const p = db.prepare('SELECT * FROM salles_examens_personne WHERE upper(nom) = ?').get(cleNom(v));
      if (p) {
        db.prepare(`INSERT INTO salles_examens_personne (nom, ecole, etp, par) VALUES (?,?,?,?)
          ON CONFLICT(nom) DO UPDATE SET ecole = COALESCE(salles_examens_personne.ecole, excluded.ecole), etp = COALESCE(salles_examens_personne.etp, excluded.etp)`).run(garde, p.ecole, p.etp, qui);
        db.prepare('DELETE FROM salles_examens_personne WHERE nom = ?').run(p.nom);
      }
    }
    // Venu d'un annuaire : l'école se pose si la personne n'en a pas encore.
    if (['IIP', 'HELB', 'ASBL'].includes(ecole)) db.prepare(`INSERT INTO salles_examens_personne (nom, ecole, etp, par) VALUES (?,?,NULL,?)
      ON CONFLICT(nom) DO UPDATE SET ecole = COALESCE(salles_examens_personne.ecole, excluded.ecole)`).run(garde, ecole, qui);
  })();
  return personnesExamens();
}
/** Séparer : la variante redevient une personne à part. */
export function separerNom({ variante }) {
  db.prepare('DELETE FROM salles_examens_alias WHERE variante = ?').run(cleNom(variante));
  return personnesExamens();
}
/** L'école et la charge (ETP, 0 à 1,5) d'une personne ; vide = inconnue. */
export function poserPersonne({ nom, ecole, etp }, qui) {
  const n = propre(nom); if (n.length < 3) throw erreur(400, 'Nom manquant.');
  const e = ['IIP', 'HELB', 'ASBL'].includes(ecole) ? ecole : null;
  const x = etp === '' || etp == null ? null : Number(String(etp).replace(',', '.'));
  if (x != null && !(x >= 0 && x <= 1.5)) throw erreur(400, 'Une charge va de 0 à 1,5 ETP.');
  db.prepare(`INSERT INTO salles_examens_personne (nom, ecole, etp, par) VALUES (?,?,?,?)
    ON CONFLICT(nom) DO UPDATE SET ecole = excluded.ecole, etp = excluded.etp, par = excluded.par, le = datetime('now')`).run(n, e, x, qui);
  return personnesExamens();
}

/** Récrire les noms d'un horaire servi avec les noms gardés (titulaires, surveillants du fichier, surveillances posées). */
const SEP_TIT = /[,;\/\n+&]|\s+et\s+|\s+-\s+|-(?=[A-Za-zÀ-ÿ]\.)/;
const couper = x => String(x).split(/[+&]|\s+-\s+|-(?=[A-Za-zÀ-ÿ]\.)/).map(y => y.trim()).filter(Boolean);
export function canoniserNoms(ex) {
  const { alias, personnes } = personnesExamens();
  if (!Object.keys(alias).length && !personnes.length) return;
  const c = n => alias[cleNom(n)] || n;
  // Deux personnes collées par un trait d'union (« BOULENGIER-VERTES ») : séparées seulement quand CHAQUE moitié désigne une seule
  // personne connue (nom gardé ou fiche saisie) ; un vrai nom double, inconnu en morceaux, reste entier (Charles, 17/12/2026).
  const sa = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  const connus = new Set([...Object.values(alias), ...personnes.map(p => p.nom)]);
  const parNom = new Map();
  for (const full of connus) {
    const nomFam = String(full).split(/\s+/).filter(m => /\p{L}{2}/u.test(m) && m === m.toUpperCase()).join(' ');
    if (!nomFam) continue;
    const k = sa(nomFam); (parNom.get(k) || parNom.set(k, new Set()).get(k)).add(full);
  }
  // Collés par des traits d'union (« BENI-BOULENGIER-LAMBERT-LAROCK-TAHRI », « BENI-VAN DER HEYDEN ») : séparés quand au moins un
  // morceau désigne une seule personne connue, ou dès trois morceaux (personne n'a trois noms de famille) ; un morceau inconnu
  // reste un nom à lui. Un vrai nom double inconnu (« SOMOANO-TARNO ») reste entier (Charles, 17/12/2026 : « ce sont 5 personnes »).
  const deplier = n => {
    const t = String(n).trim();
    if (alias[cleNom(t)] || connus.has(t) || !t.includes('-') || /\p{Ll}/u.test(t)) return [t];
    const morceaux = t.split('-').map(m => m.trim());
    if (morceaux.some(m => m.replace(/[^\p{L}]/gu, '').length < 2)) return [t];
    const trouve = morceaux.map(m => alias[cleNom(m)] || (parNom.get(sa(m))?.size === 1 ? [...parNom.get(sa(m))][0] : null));
    const n2 = trouve.filter(Boolean).length;
    if (n2 < 1 && morceaux.length < 3) return [t];
    return morceaux.map((m, i) => trouve[i] || m);
  };
  for (const l of ex.lignes || []) {
    if (l.titulaire) l.titulaire = [...new Set(String(l.titulaire).split(SEP_TIT).map(x => x.trim()).filter(Boolean).flatMap(deplier).map(c))].join(', ');
    if (Array.isArray(l.surveillants)) l.surveillants = [...new Set(l.surveillants.flatMap(couper).flatMap(deplier).map(c))];
  }
  for (const s of ex.surveillances || []) s.nom = c(s.nom);
}

/** La charge saisie des personnes sans fiche dans Lucie, au format des enseignants (nom de famille, initiales en prénom). */
export function chargesSaisies() {
  // Tout le campus surveille (Charles, 17/12/2026 : « on mutualise tout ») : la HELB et l'ASBL entrent même sans charge encodée —
  // leur dû est alors le minimum de surveillances par personne. Les enseignants de l'IIP viennent de leurs attributions.
  return db.prepare("SELECT nom, ecole, etp FROM salles_examens_personne WHERE COALESCE(ecole, 'HELB') <> 'IIP' OR (etp IS NOT NULL AND etp > 0)").all().map(p => {
    const mots = String(p.nom).replace(/\./g, ' ').split(/\s+/).filter(Boolean).filter(m => !/^(MME|MMES|M|MR|DR|PR|MLLE)$/i.test(m));
    return { id: `p:${p.nom}`, nom: mots.filter(m => m.length > 2).join(' ') || p.nom, prenom: mots.filter(m => m.length <= 2).join(' '), etp: p.etp || 0, ecole: p.ecole || 'HELB', saisie: true };
  });
}
