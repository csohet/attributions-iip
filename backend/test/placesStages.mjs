// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* Banc des places, périodes, règle de parcours et charge des superviseures. node test/placesStages.mjs */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucie-places-'));
process.env.DB_PATH = path.join(dir, 'test.db');
const db = (await import('../src/db/index.js')).default;
const P = await import('../src/lib/placesStages.js');
let ok = 0, ko = 0;
const t = (nom, c, d = '') => { if (c) { ok++; console.log('  ok   ' + nom); } else { ko++; console.log('  FAUX ' + nom + (d ? '  → ' + JSON.stringify(d) : '')); } };

console.log('\nCalculs purs');
t('catégorie : hôpital', P.categorieDe('Hôpital') === 'hopital');
t('catégorie : maison de repos', P.categorieDe('Maison de repos') === 'mr' && P.categorieDe('MRS') === 'mr');
t('catégorie : revalidation', P.categorieDe('Revalidation') === 'revalidation' && P.categorieDe('CRG') === 'revalidation');
const minimum = { type: 'minimum', min: { hopital: 1, mr: 1 } };
t('minimum : 2 MR sur 3, le 3e reste → rien à dire', !P.ecartsParcours(minimum, [{ numero: 1, categorie: 'mr' }, { numero: 2, categorie: 'mr' }], 3).length);
t('minimum : 3 MR sur 3 → l’hôpital manque', P.ecartsParcours(minimum, [1, 2, 3].map(n => ({ numero: n, categorie: 'mr' })), 3).some(x => /hôpital/.test(x)));
const seq = { type: 'sequence', etapes: [['mr'], ['mr'], ['hopital', 'revalidation']] };
t('séquence : stage 1 en hôpital → signalé', P.ecartsParcours(seq, [{ numero: 1, categorie: 'hopital' }], 3).length === 1);
t('séquence : stage 3 en revalidation → bon', !P.ecartsParcours(seq, [{ numero: 3, categorie: 'revalidation' }], 3).length);
t('règle lue : séquence vide refusée', !!P.lireRegle({ type: 'sequence', etapes: [[]] }).erreur);
t('semaines : du lundi 5/10 au vendredi 13/11 → 6', P.semainesDe('2026-10-05', '2026-11-13').length === 6);

console.log('\nEn base');
for (const q of [
  'CREATE TABLE IF NOT EXISTS professeur (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT)',
  'CREATE TABLE IF NOT EXISTS etudiant (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT, email_ecole TEXT, section_rattachement TEXT, actif INTEGER DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS ue (ue_num INTEGER, annee_scolaire TEXT, ue_nom TEXT, section TEXT)',
  'CREATE TABLE IF NOT EXISTS cours (cours_code TEXT, ue_num INTEGER, annee_scolaire TEXT, cours_nom TEXT, is_stage INTEGER)',
  'CREATE TABLE IF NOT EXISTS attribution (id INTEGER PRIMARY KEY, annee_scolaire TEXT, ue_num INTEGER, code_cours TEXT, professeur_id INTEGER, periodes_attribuees REAL)',
  'CREATE TABLE IF NOT EXISTS etudiant_inscription (etudiant_id INTEGER, annee_scolaire TEXT, ue_num INTEGER, num_organisation INTEGER)',
  'CREATE TABLE IF NOT EXISTS organisation_ue (ue_num INTEGER, annee_scolaire TEXT, num_organisation INTEGER, section TEXT, date_debut TEXT, date_fin TEXT)',
]) { try { db.exec(q); } catch { /* existe */ } }
const { migrerStages } = await import('../src/routes/stages.js');
const stages = (await import('../src/routes/stages.js')).default;
migrerStages(db);
const A = '2026-2027', S = 'AESI';
db.prepare("INSERT INTO professeur (id, nom, prenom) VALUES (1,'Dupont','Anne'),(2,'Martin','Lise')").run();
db.prepare("INSERT INTO ue VALUES (337, ?, 'Enseignement clinique', 'AESI')").run(A);
db.prepare("INSERT INTO cours VALUES ('337.1', 337, ?, 'Enseignement clinique', 1)").run(A);
db.prepare("INSERT INTO attribution (annee_scolaire, ue_num, code_cours, professeur_id, periodes_attribuees) VALUES (?,337,'337.1',1,180),(?,337,'337.1',2,60)").run(A, A);
db.prepare("INSERT INTO organisation_ue VALUES (337, ?, 1, 'AESI', '2026-10-05', '2027-05-28'),(337, ?, 2, 'AESI', '2026-10-05', '2027-05-28')").run(A, A);
for (let i = 1; i <= 4; i++) {
  db.prepare("INSERT INTO etudiant (id, nom, prenom, section_rattachement) VALUES (?, ?, 'X', 'AESI')").run(i, `E${i}`);
  db.prepare('INSERT INTO etudiant_inscription VALUES (?, ?, 337, ?)').run(i, A, i <= 3 ? 1 : 2);
}
const mr = db.prepare("INSERT INTO stage_lieu (nom, service, secteur, section, annees_accueil, places_periode, superviseur_id) VALUES ('Scheutbos','MR','Maison de repos','AESI','1',2,2)").run().lastInsertRowid;
const hop = db.prepare("INSERT INTO stage_lieu (nom, service, secteur, section, annees_accueil, places_periode, stages_admis) VALUES ('Bordet','Oncologie','Hôpital','AESI','2,3',4,'3')").run().lastInsertRowid;
let x = P.ecrirePeriodes(A, S, [
  { ue_num: 337, bloc: 1, numero: 1, org: 1, classe: 'GR1', date_debut: '2026-10-05', date_fin: '2026-11-13' },
  { ue_num: 337, bloc: 1, numero: 1, org: 2, classe: 'B/C', date_debut: '2027-02-08', date_fin: '2027-03-19' },
  { ue_num: 337, bloc: 1, numero: 2, org: 1, classe: 'GR1', date_debut: '2026-11-23', date_fin: '2026-12-18' },
], 'essai');
t('trois périodes posées', x.ok && x.periodes.length === 3, x);
t('deux fois la même période : refusé', !!P.ecrirePeriodes(A, S, [{ bloc: 1, numero: 1, org: 1 }, { bloc: 1, numero: 1, org: 1 }], 'e').erreur);
t('règle séquence posée', P.ecrireRegle(A, S, 1, seq, 'essai').ok);
const p1 = x.periodes.find(p => p.numero === 1 && p.org === 1);

const appel = (methode, chemin, body) => new Promise(res => {
  const couche = stages.stack.find(l => l.route?.path === chemin && l.route.methods[methode]);
  const h = couche.route.stack.at(-1).handle;
  const rep = { code: 200, status(c) { this.code = c; return this; }, json(j) { res({ code: this.code, j }); }, setHeader() {} };
  h({ user: { id: 1, role: 'directeur' }, query: body, body, params: {}, headers: {} }, rep);
});
x = await appel('post', '/lot', { annee: A, ue_num: 337, etudiant_ids: [1, 2, 3, 4], lieu_id: mr, periode_id: p1.id });
t('lot : chacun prend sa classe (4e en org 2, février)', x.j.plan.find(p => p.etudiant_id === 4).periode.date_debut === '2027-02-08', x.j.plan);
t('lot : le 3e en GR1 dépasse les 2 places', x.j.plan.find(p => p.etudiant_id === 3).avertissements.some(a => /3 étudiants pour 2 places/.test(a)), x.j.plan);
t('lot : la 4e (autre classe, autres dates) ne compte pas dans les places de GR1', !x.j.plan.find(p => p.etudiant_id === 4).avertissements.some(a => /places/.test(a)), x.j.plan);
t('lot : superviseure du service reprise (Martin, 60 p. → 2 en même temps) → dépassée au 3e', x.j.plan.find(p => p.etudiant_id === 3).avertissements.some(a => /MARTIN/.test(a)), x.j.plan);
x = await appel('post', '/lot', { annee: A, ue_num: 337, etudiant_ids: [1, 2], lieu_id: mr, periode_id: p1.id, ecrire: true });
t('lot écrit : 2 stages', x.j.ecrits === 2);
const st = db.prepare('SELECT * FROM stage WHERE etudiant_id = 1').get();
t('le stage porte la période, ses dates, l’intitulé et la superviseure', st.periode_id === p1.id && st.date_debut === '2026-10-05' && st.intitule === 'Stage 1' && st.professeur_id === 2, st);
const p2 = x.j.plan && P.periodes(A, S).find(p => p.numero === 2);
x = await appel('post', '/lot', { annee: A, ue_num: 337, etudiant_ids: [1], lieu_id: hop, periode_id: p2.id });
t('Bordet : n’accueille pas la 1re année', x.j.plan[0].avertissements.some(a => /n'accueille pas la 1re/.test(a)), x.j.plan);
t('Bordet : seulement au stage 3', x.j.plan[0].avertissements.some(a => /seulement au stage 3/.test(a)));
t('parcours : stage 2 en hôpital au lieu de maison de repos', x.j.plan[0].avertissements.some(a => /parcours : stage 2/.test(a)), x.j.plan);
x = await appel('post', '/lot', { annee: A, ue_num: 337, etudiant_ids: [1], lieu_id: mr, periode_id: p1.id });
t('relancer la même période : on complète, on ne double pas', x.j.plan[0].geste === 'compléter');
const c = P.charge(A, S);
const ru = c.find(z => z.professeur_id === 2), ca = c.find(z => z.professeur_id === 1);
t('charge : Dupont 180 p. → 12 étudiants/an, 6 en même temps', ca.etudiants_an === 12 && ca.max_simultane === 6, ca);
t('charge : Martin 2 stages de 6 semaines → 16 périodes utilisées', ru.stages === 2 && ru.utilisees === 16 && ru.pic === 2 && !ru.depassements.length, ru);
x = await appel('get', '/propositions', { annee: A });
t('propositions : par période de la classe (étudiant 3 : stages 1 et 2 ; étudiant 1 : stage 2)', x.j.filter(p => p.etudiant_id === 3).length === 2 && x.j.filter(p => p.etudiant_id === 1).length === 1, x.j);
t('une période qui porte des stages ne se retire pas', !!P.ecrirePeriodes(A, S, [], 'e').erreur);
const ctl = P.controle(A, S);
t('contrôle : rien au-delà des places', !ctl.places.length, ctl.places);

console.log(`\n${ok} ok, ${ko} faux`);
process.exit(ko ? 1 : 0);
