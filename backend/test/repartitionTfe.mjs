// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* Banc de la répartition des TFE : la part juste, les vœux, les promoteurs gardés, la compensation de l'an dernier,
   puis les routes (lire, régler, appliquer : simulation d'abord). node test/repartitionTfe.mjs — code de sortie non nul au premier faux. */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucie-reptfe-'));
process.env.DB_PATH = path.join(dir, 'test.db');
const { calculerRepartition, hongrois } = await import('../src/lib/repartitionTfe.js');
let ok = 0, ko = 0;
const t = (nom, c, d = '') => { if (c) { ok++; console.log('  ok   ' + nom); } else { ko++; console.log('  FAUX ' + nom + (d ? '  → ' + JSON.stringify(d) : '')); } };
const somme = o => Object.values(o).reduce((a, b) => a + b, 0);

console.log('\nL’algorithme hongrois');
t('trouve le moindre coût', JSON.stringify(hongrois([[4, 1, 3], [2, 0, 5], [3, 2, 2]])) === JSON.stringify([1, 0, 2]));

console.log('\nLa part juste');
const profs = [{ id: 1, charge: 20, prev: 0 }, { id: 2, charge: 10, prev: 0 }, { id: 3, charge: 10, prev: 0 }];
const etus = n => Array.from({ length: n }, (_, i) => ({ id: 100 + i, voeux: [] }));
let x = calculerRepartition({ profs, etudiants: etus(8), regles: { compenser: false } });
t('proportionnelle à la charge', x.ideal[1] === 4 && x.ideal[2] === 2 && x.compte[1] === 4 && x.compte[2] === 2 && x.compte[3] === 2, x.compte);
x = calculerRepartition({ profs, etudiants: etus(9), regles: { mode: 'egal', compenser: false } });
t('parts égales', x.compte[1] === 3 && x.compte[2] === 3 && x.compte[3] === 3, x.compte);
x = calculerRepartition({ profs, etudiants: etus(7), regles: { compenser: false } });
t('arrondi : la somme tombe juste, écart < 1', somme(x.compte) === 7 && x.ecart_max < 1, x);
x = calculerRepartition({ profs: [...profs, { id: 4, charge: 30, inclus: false }], etudiants: etus(8), regles: { compenser: false } });
t('un professeur retiré du partage ne reçoit rien', x.compte[4] === 0 && somme(x.compte) === 8, x.compte);

console.log('\nLa compensation de l’an dernier');
x = calculerRepartition({ profs: [{ id: 1, charge: 10, prev: 6 }, { id: 2, charge: 10, prev: 0 }], etudiants: etus(6), regles: {} });
t('qui en a eu 6 l’an dernier en reçoit moins', x.compte[1] === 0 && x.compte[2] === 6, x.compte);
x = calculerRepartition({ profs: [{ id: 1, charge: 10, prev: 2 }, { id: 2, charge: 10, prev: 0 }], etudiants: etus(6), regles: {} });
t('sur deux ans, chacun arrive à 4', x.compte[1] === 2 && x.compte[2] === 4, x.compte);

console.log('\nLes vœux et les promoteurs posés');
const e = [{ id: 1, voeux: [2, 1] }, { id: 2, voeux: [2] }, { id: 3, voeux: [1] }, { id: 4, voeux: [2, 3] }];
x = calculerRepartition({ profs, etudiants: e, regles: { compenser: false } });
t('les vœux départagent dans les places de chacun', x.attribution[3] === 1 && x.compte[1] === 2 && x.compte[2] === 1 && x.compte[3] === 1, x);
t('le résumé compte les vœux obtenus', x.avec_voeux === 4 && x.voeux_obtenus === 4 && x.premiers >= 2, x);
x = calculerRepartition({ profs, etudiants: [{ id: 1, promoteur_id: 3, voeux: [] }, ...etus(3)], regles: { compenser: false } });
t('un promoteur posé est gardé et compte dans sa part', x.attribution[1] === 3 && x.compte[3] === 1 && somme(x.compte) === 4, x.compte);
x = calculerRepartition({ profs, etudiants: [{ id: 1, promoteur_id: 2, copromoteur_id: 3, voeux: [] }], regles: { compenser: false } });
t('une co-promotion compte ½ chez chacun', x.compte[2] === 0.5 && x.compte[3] === 0.5, x.compte);
x = calculerRepartition({ profs: [{ id: 1, charge: 0 }], etudiants: etus(2), regles: {} });
t('sans professeur retenu : places manquantes, pas d’erreur', x.places_manquantes === 2, x);

console.log('\nLes bornes');
x = calculerRepartition({ profs: [{ id: 1, charge: 10, prev: 6, min: 1 }, { id: 2, charge: 10, prev: 0, min: 1 }], etudiants: etus(6), regles: {} });
t('minimum 1 : personne à 0, même compensé', x.compte[1] === 1 && x.compte[2] === 5 && !x.min_non_tenus.length, x.compte);
x = calculerRepartition({ profs: [{ id: 1, charge: 30, min: 1, max: 2 }, { id: 2, charge: 10, min: 1 }], etudiants: etus(6), regles: { compenser: false } });
t('maximum : jamais dépassé quand d’autres ont de la place', x.compte[1] === 2 && x.compte[2] === 4 && !x.max_depasses.length, x.compte);
x = calculerRepartition({ profs: [{ id: 1, charge: 10, max: 1 }, { id: 2, charge: 10, max: 1 }], etudiants: etus(3), regles: {} });
t('maximums trop courts : tout le monde placé, dépassement signalé', Object.keys(x.attribution).length === 3 && x.max_depasses.length === 1, x);
x = calculerRepartition({ profs: [1, 2, 3].map(id => ({ id, charge: 10, min: 1 })), etudiants: etus(2), regles: {} });
t('minimums intenables (2 TFE, 3 profs) : signalés', x.min_non_tenus.length === 1 && Object.keys(x.attribution).length === 2, x);

console.log('\nLes routes');
const db = (await import('../src/db/index.js')).default;
for (const s of [
  'CREATE TABLE IF NOT EXISTS professeur (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT, est_a_designer INTEGER DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS etudiant (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT, email_ecole TEXT, section_rattachement TEXT, sortie_statut TEXT, actif INTEGER DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS ue (ue_num INTEGER, annee_scolaire TEXT, ue_nom TEXT, section TEXT, is_epreuve_integree INTEGER)',
  'CREATE TABLE IF NOT EXISTS etudiant_inscription (id INTEGER PRIMARY KEY, etudiant_id INTEGER, annee_scolaire TEXT, ue_num INTEGER, num_organisation INTEGER, resultat TEXT, points REAL, resultat_s1 TEXT, resultat_s2 TEXT)',
  'CREATE TABLE IF NOT EXISTS utilisateur (id INTEGER PRIMARY KEY, email TEXT, role TEXT, perimetre_toutes INTEGER DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS utilisateur_section (utilisateur_id INTEGER, section_code TEXT)',
  'CREATE TABLE IF NOT EXISTS attribution (id INTEGER PRIMARY KEY, annee_scolaire TEXT, section TEXT, ue_num INTEGER, professeur_id INTEGER, periodes_attribuees REAL, en_conge INTEGER DEFAULT 0)',
]) { try { db.exec(s); } catch { /* existe */ } }
const { migrerTfe } = await import('../src/routes/tfe.js');
migrerTfe(db);
const r = (await import('../src/routes/tfe.js')).default;
const A = '2026-2027', AV = '2025-2026', S = 'TIM';
db.prepare("INSERT INTO professeur (id, nom, prenom) VALUES (1,'Dupont','Anne'),(2,'Martin','Paul'),(3,'Leroy','Lea')").run();
db.prepare(`INSERT INTO attribution (annee_scolaire, section, ue_num, professeur_id, periodes_attribuees) VALUES (?,?,1,1,200),(?,?,2,2,100),(?,?,3,3,100)`).run(A, S, A, S, A, S);
for (const i of [1, 2, 3, 4]) db.prepare("INSERT INTO etudiant (id, nom, prenom, section_rattachement) VALUES (?, ?, 'X', ?)").run(i, 'Etud' + i, S);
// Etud5 : rattaché à une autre section, inscrit à l'épreuve intégrée de TIM, sans TFE. Etud6 : archivé.
db.prepare("INSERT INTO etudiant (id, nom, prenom, section_rattachement) VALUES (5, 'Etud5', 'X', 'AUTRE')").run();
db.prepare("INSERT INTO etudiant (id, nom, prenom, section_rattachement, sortie_statut) VALUES (6, 'Etud6', 'X', ?, 'archive')").run(S);
db.prepare("INSERT INTO ue (ue_num, annee_scolaire, ue_nom, section, is_epreuve_integree) VALUES (9, ?, 'Épreuve intégrée', ?, 1)").run(A, S);
for (const i of [1, 2, 5, 6]) db.prepare('INSERT INTO etudiant_inscription (etudiant_id, annee_scolaire, ue_num) VALUES (?, ?, 9)').run(i, A);
const tfe1 = db.prepare("INSERT INTO tfe (etudiant_id, annee_scolaire, ue_num, titre, section) VALUES (1, ?, 9, 'Un sujet', ?)").run(A, S).lastInsertRowid;
db.prepare("INSERT INTO tfe (etudiant_id, annee_scolaire, ue_num, titre, section) VALUES (2, ?, 9, 'Autre sujet', ?)").run(A, S);
const ancien = db.prepare("INSERT INTO tfe (etudiant_id, annee_scolaire, ue_num, titre, section) VALUES (4, ?, 9, 'Ancien', ?)").run(AV, S).lastInsertRowid;
db.prepare("INSERT INTO tfe_membre (tfe_id, role, professeur_id) VALUES (?, 'promoteur', 2)").run(ancien);

const appel = (methode, chemin, { query = {}, body = {}, params = {}, user = { role: 'admin', email: 'a@x' } } = {}) => new Promise(res => {
  const couche = r.stack.find(l => l.route?.path === chemin && l.route.methods[methode]);
  const h = couche.route.stack.at(-1).handle;
  const rep = { code: 200, status(c) { this.code = c; return this; }, json(j) { res({ code: this.code, j }); }, setHeader() {} };
  h({ user, query: { annee: A, ...query }, body, params, headers: {} }, rep);
});
x = await appel('get', '/repartition', { query: { section: S } });
t('lit la section : 3 profs, 3 inscrits', x.code === 200 && x.j.profs.length === 3 && x.j.etudiants.length === 3, x.j);
t('l’inscrit rattaché ailleurs est compté, l’archivé non', x.j.etudiants.some(e => e.id === 5 && !e.tfe_id) && !x.j.etudiants.some(e => e.id === 6), x.j.etudiants);
t('la charge vient des attributions', x.j.profs.find(p => p.id === 1).charge === 200, x.j.profs);
t('l’an dernier : 1 TFE pour Martin', x.j.profs.find(p => p.id === 2).prev === 1 && x.j.annee_precedente === AV, x.j.profs);
await appel('put', '/repartition/voeux', { body: { annee: A, etudiant_id: 1, voeux: [3, 1, null] } });
x = await appel('get', '/repartition', { query: { section: S } });
t('le vœu est lu et suivi', x.j.etudiants.find(e => e.id === 1).voeux[0] === 3 && x.j.proposition.attribution[1] === 3, x.j.proposition);
await appel('put', '/repartition/profs', { body: { annee: A, section: S, professeur_id: 3, inclus: false } });
x = await appel('get', '/repartition', { query: { section: S } });
t('un professeur retiré n’est plus proposé', !Object.values(x.j.proposition.attribution).includes(3), x.j.proposition);
await appel('put', '/repartition/profs', { body: { annee: A, section: S, professeur_id: 3, inclus: true, charge: '' } });
await appel('put', '/repartition/regles', { body: { annee: A, section: S, mode: 'egal', compenser: false } });
x = await appel('get', '/repartition', { query: { section: S } });
t('les règles sont gardées', x.j.regles.mode === 'egal' && x.j.regles.compenser === false && x.j.regles.voeux === true, x.j.regles);
await appel('put', '/repartition/regles', { body: { annee: A, section: S, mode: 'egal', compenser: false, min_defaut: '', max_defaut: '' } });
await appel('put', '/repartition/etudiants', { body: { annee: A, section: S, etudiant_id: 2, choix: 'exclu' } });
await appel('put', '/repartition/etudiants', { body: { annee: A, section: S, etudiant_id: 3, choix: 'ajoute' } });
x = await appel('get', '/repartition', { query: { section: S } });
t('un étudiant exclu reste listé mais n’est pas réparti', x.j.etudiants.find(e => e.id === 2)?.exclu && !x.j.proposition.attribution[2], x.j.proposition);
t('un étudiant ajouté est réparti', x.j.etudiants.find(e => e.id === 3)?.ajoute && x.j.proposition.attribution[3], x.j.etudiants);
x = await appel('put', '/repartition/profs', { body: { annee: A, section: S, professeur_id: 1, inclus: true, min_tfe: 3, max_tfe: 1 } });
t('un maximum sous le minimum : refusé', x.code === 400, x);
await appel('put', '/repartition/etudiants', { body: { annee: A, section: S, etudiant_id: 2, choix: null } });
await appel('put', '/repartition/etudiants', { body: { annee: A, section: S, etudiant_id: 3, choix: null } });
x = await appel('post', '/repartition/appliquer', { body: { annee: A, section: S } });
t('simulation : rien n’est écrit', x.j.simulation && x.j.poses.length === 3 && x.j.a_creer === 1 && !db.prepare('SELECT COUNT(*) n FROM tfe_membre WHERE tfe_id = ?').get(tfe1).n, x.j);
x = await appel('post', '/repartition/appliquer', { body: { annee: A, section: S, ecrire: true } });
t('appliquer pose les promoteurs', x.j.ok && x.j.poses === 3 && db.prepare("SELECT titre FROM tfe WHERE etudiant_id = 5").get()?.titre === 'Sujet à préciser' && db.prepare("SELECT professeur_id p FROM tfe_membre WHERE tfe_id = ? AND role = 'promoteur'").get(tfe1)?.p === 3, x.j);
x = await appel('post', '/repartition/appliquer', { body: { annee: A, section: S } });
t('une seconde fois : plus rien à poser', x.j.poses.length === 0, x.j);
db.prepare("INSERT INTO utilisateur (id, email, role) VALUES (99, 'c@x', 'coordination')").run();
db.prepare("INSERT INTO utilisateur_section (utilisateur_id, section_code) VALUES (99, 'AUTRE')").run();
x = await appel('get', '/repartition', { query: { section: S }, user: { id: 99, role: 'coordination' } });
t('hors périmètre : refusé', x.code === 404, x);

console.log(`\n${ok} ok, ${ko} faux`);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(ko ? 1 : 0);
