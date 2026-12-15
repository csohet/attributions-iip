// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* Banc d'essai des grilles AeSI (calcul pur) et de leur passage par le moteur des grilles, en base d'essai.
   node test/grilleAesi.mjs — code de sortie non nul au premier faux. */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucie-aesi-'));
process.env.DB_PATH = path.join(dir, 'test.db');
const A = await import('../src/lib/grilleAesi.js');
let ok = 0, ko = 0;
const t = (nom, c, d = '') => { if (c) { ok++; console.log('  ok   ' + nom); } else { ko++; console.log('  FAUX ' + nom + (d ? '  → ' + JSON.stringify(d) : '')); } };
const ind = (n, etoiles = []) => Array.from({ length: n }, (_, j) => ({ texte: `i${j + 1}`, etoile: etoiles.includes(j) }));

console.log('\nLe statut d’une compétence, sans moyenne');
t('2 RA sur 4 → acquise (RA)', A.statutCompetence(ind(4), ['RA', 'RA', 'EA', 'EA']).statut === 'RA');
t('1 RA sur 4 → EA', A.statutCompetence(ind(4), ['RA', 'EA', 'EA', 'NA']).statut === 'EA');
t('2 AA sur 4 → AA', A.statutCompetence(ind(4), ['AA', 'AA', 'EA', 'EA']).statut === 'AA');
t('★ en NA → NA, même si le reste est acquis', A.statutCompetence(ind(4, [0]), ['NA', 'AA', 'AA', 'AA']).statut === 'NA');
t('★ en EA compte normalement (double)', A.statutCompetence(ind(3, [0]), ['EA', 'RA', 'RA']).statut === 'RA');
t('★ en RA compte double : 1 ★ RA + 2 EA → acquise', A.statutCompetence(ind(3, [0]), ['RA', 'EA', 'EA']).acquise === true);
t('NO hors calcul', A.statutCompetence(ind(3), ['NO', 'RA', 'EA']).statut === 'RA');
t('tout NO → non évaluée', A.statutCompetence(ind(2), ['NO', 'NO']).statut === null);
t('3 NA sur 4 → NA', A.statutCompetence(ind(4), ['NA', 'NA', 'NA', 'EA']).statut === 'NA');

const grille = { competences: [{ titre: 'AA3', indicateurs: ind(2, [0]) }, { titre: 'AA4', indicateurs: ind(2) }] };
console.log('\nLe superviseur : un % dans la fourchette');
let c = A.calculerAesi({ type: 'aesi', mode: 'fourchette' }, grille, { '0.0': 'RA', '0.1': 'RA', '1.0': 'AA', '1.1': 'AA', 'p:0': '70', 'p:1': '' });
t('RA à 70 et AA par défaut 100 → 85', c.pct === 85, c);
c = A.calculerAesi({ type: 'aesi', mode: 'fourchette' }, grille, { '0.0': 'RA', '0.1': 'RA', '1.0': 'AA', '1.1': 'AA', 'p:0': '90' });
t('RA à 90 : hors fourchette, refusé', c.manque.length === 1, c.manque);
c = A.calculerAesi({ type: 'aesi', mode: 'fourchette' }, grille, { '0.0': 'NA', '0.1': 'AA', '1.0': 'AA', '1.1': 'AA' });
t('★ NA sans commentaire : à justifier', c.manque.some(x => /commentaire/.test(x)), c.manque);
c = A.calculerAesi({ type: 'aesi', mode: 'fourchette' }, grille, { '0.0': 'NA', '0.1': 'AA', '1.0': 'AA', '1.1': 'AA', 'c:0.0': 'hygiène des mains' });
t('★ NA commenté → AA3 à 0, AA4 à 100 → 50', !c.manque.length && c.pct === 50, c);

console.log('\nL’équipe soignante : l’appréciation globale');
c = A.calculerAesi({ type: 'aesi', mode: 'appreciation' }, grille, { '0.0': 'RA', '0.1': 'RA', '1.0': 'AA', '1.1': 'AA' });
t('sans appréciation : à compléter', c.manque.length === 1);
c = A.calculerAesi({ type: 'aesi', mode: 'appreciation' }, grille, { '0.0': 'RA', '0.1': 'RA', '1.0': 'AA', '1.1': 'AA', app: 'solide' });
t('Solide : RA 77, AA 97 → 87', c.pct === 87, c);

console.log('\nLe rapport et l’ECOS');
const rap = { competences: [{ titre: 'AA7', indicateurs: ind(2, [1]) }] };
c = A.calculerAesi({ type: 'aesi_rapport' }, rap, { '0.0': 'A', 'p:0.0': '90', '0.1': 'VA', 'p:0.1': '60' });
t('A 90 + VA 60 (★ double) → 70', c.pct === 70, c);
c = A.calculerAesi({ type: 'aesi_rapport' }, rap, { '0.0': 'A', '0.1': 'NA', 'c:0.1': 'secret professionnel' });
t('★ NA → rapport à 0', c.pct === 0, c);
c = A.calculerAesi({ type: 'stations' }, { stations: [{ titre: 'S1', sur: 20 }, { titre: 'S2', sur: 10 }] }, { 's:0': '15', 's:1': '6' });
t('ECOS 15/20 et 6/10 → 67,5', c.pct === 67.5, c);

console.log('\nLa cote du stage et de l’UE');
let s = A.coteStageAesi([{ poids: 50, pct: 75 }, { poids: 30, pct: 51 }, { poids: 20, pct: 45 }]);
t('exemple de la présentation : 62 % VA', s.pct === 61.8 && s.mention === 'VA', s);
s = A.coteStageAesi([{ poids: 50, pct: 40 }, { poids: 30, pct: 50 }, { poids: 20, pct: 50 }]);
t('sous 50 % → 0, échec d’office', s.pct === 0 && s.echec, s);
s = A.coteStageAesi([{ poids: 50, pct: 75 }, { poids: 30, pct: null, intitule: 'Superviseur' }]);
t('une grille manque → pas de cote', s.pct === null && s.manque[0] === 'Superviseur', s);
const u = A.coteUEAesi([{ pct: 60 }, { pct: 80 }, { pct: 70 }], { pct: 90, part: 25 });
t('UE : 3 × 25 % + ECOS 25 % → 75', u.pct === 75 && u.cote === 15, u);
t('UE : un stage sans cote → rien', A.coteUEAesi([{ pct: 60 }, { pct: null }], null).pct === null);

console.log('\nLe détail défini par la coordination');
t('compétence sans indicateur : écartée', !!A.lireDetail('aesi', { competences: [{ titre: 'X', indicateurs: [] }] }).erreur);
t('★ gardé', A.lireDetail('aesi', { competences: [{ titre: 'X', indicateurs: [{ texte: 'a', etoile: 1 }] }] }).detail.competences[0].indicateurs[0].etoile === true);
t('station sans maximum : refusée', !!A.lireDetail('stations', { stations: [{ titre: 'S1' }] }).erreur);

// ── De bout en bout : Mes stages → grilles → cote du stage → cote de l'UE dans le carnet ──
const db = (await import('../src/db/index.js')).default;
const { migrerStages } = await import('../src/routes/stages.js');
const fe = await import('../src/routes/fichesEvaluation.js');
const ms = (await import('../src/routes/mesStages.js')).default;
for (const q of [
  'CREATE TABLE IF NOT EXISTS professeur (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT)',
  'CREATE TABLE IF NOT EXISTS utilisateur (id INTEGER PRIMARY KEY, email TEXT, nom TEXT, nom_complet TEXT, role TEXT, professeur_id INTEGER, actif INTEGER DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS etudiant (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT, email_ecole TEXT, section_rattachement TEXT, actif INTEGER DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS ue (ue_num INTEGER, annee_scolaire TEXT, ue_nom TEXT, section TEXT)',
  'CREATE TABLE IF NOT EXISTS cours (cours_code TEXT, ue_num INTEGER, annee_scolaire TEXT, cours_nom TEXT, is_stage INTEGER)',
  'CREATE TABLE IF NOT EXISTS aa (aa_code TEXT PRIMARY KEY, ue_num INTEGER, cours_code TEXT, aa_num INTEGER, description TEXT)',
  'CREATE TABLE IF NOT EXISTS aa_ponderation (annee_scolaire TEXT, ue_num INTEGER, cours_code TEXT, aa_code TEXT, poids REAL)',
]) { try { db.exec(q); } catch { /* existe */ } }
migrerStages(db); fe.migrerFiches(db);
const AN = '2026-2027';
db.prepare("INSERT INTO professeur (id, nom, prenom) VALUES (1,'Dupont','Anne')").run();
db.prepare("INSERT INTO utilisateur (id, email, role, professeur_id) VALUES (10,'anne@x','directeur',1)").run();
db.prepare("INSERT INTO etudiant (id, nom, prenom, section_rattachement) VALUES (7,'Lambert','Marie','AESI')").run();
db.prepare("INSERT INTO ue (ue_num, annee_scolaire, ue_nom, section) VALUES (337, ?, 'Enseignement clinique', 'AESI')").run(AN);
db.prepare("INSERT INTO cours (cours_code, ue_num, annee_scolaire, cours_nom, is_stage) VALUES ('337.1', 337, ?, 'Enseignement clinique', 1)").run(AN);
db.prepare("INSERT INTO aa (aa_code, ue_num, cours_code, aa_num, description) VALUES ('AA337.3',337,'337.1',3,'Hygiène'),('AA337.4',337,'337.1',4,'Soins')").run();
db.prepare("INSERT INTO aa_ponderation (annee_scolaire, ue_num, cours_code, aa_code, poids) VALUES (?,337,'337.1','AA337.3',5),(?,337,'337.1','AA337.4',5)").run(AN, AN);
const st1 = db.prepare(`INSERT INTO stage (etudiant_id, annee_scolaire, ue_num, section, professeur_id, date_debut, date_fin) VALUES (7, ?, 337, 'AESI', 1, '2026-10-05', '2026-11-13')`).run(AN).lastInsertRowid;
const appel = (routeur, methode, chemin, user, { query = {}, body = {}, params = {} } = {}) => new Promise(res => {
  const couche = routeur.stack.find(l => l.route?.path === chemin && l.route.methods[methode]);
  const h = couche.route.stack.at(-1).handle;
  const rep = { code: 200, status(c) { this.code = c; return this; }, json(j) { res({ code: this.code, j }); }, setHeader() {} };
  h({ user, query: { annee: AN, ...query }, body, params, headers: {} }, rep);
});
const anne = { id: 10, email: 'anne@x', role: 'directeur' };

console.log('\nLe dispositif AeSI en un geste');
let x = await appel(fe.default, 'post', '/dispositif-aesi', anne, { body: { annee: AN, ue_num: 337, cours_code: '337.1' } });
t('quatre fiches créées', x.code === 200 && x.j.crees.length === 4, x);
x = await appel(fe.default, 'post', '/dispositif-aesi', anne, { body: { annee: AN, ue_num: 337, cours_code: '337.1' } });
t('relancé : rien de plus', x.j.crees.length === 0);
const fiches = db.prepare("SELECT * FROM fiche_modele WHERE ue_num = 337").all();
const F = g => fiches.find(f => f.grille === g);
const comps = d => ({ competences: [{ aa_code: 'AA337.3', titre: 'AA337.3 — Hygiène', indicateurs: [{ texte: 'Hygiène des mains', etoile: true }, { texte: 'Port des gants' }] },
  { aa_code: 'AA337.4', titre: 'AA337.4 — Soins', indicateurs: [{ texte: 'Toilette' }, { texte: 'Pansement' }] }] });
for (const g of ['aesi_equipe', 'aesi_superviseur', 'aesi_rapport']) {
  const f = F(g);
  x = await appel(fe.default, 'put', '/fiche/:id', anne, { params: { id: f.id }, body: { intitule: f.intitule, rempli_par: f.rempli_par, moment: f.moment, poids: f.poids, cours_code: '337.1', grille: g, grille_detail: comps() } });
  t(`indicateurs posés (${f.intitule})`, x.code === 200, x);
}
const fec = F('aesi_ecos');
x = await appel(fe.default, 'put', '/fiche/:id', anne, { params: { id: fec.id }, body: { intitule: 'ECOS', rempli_par: 'examinateur', poids: 25, cours_code: '337.1', grille: 'aesi_ecos', grille_detail: { stations: [{ titre: 'S1', sur: 20 }] } } });
t('stations de l’ECOS posées', x.code === 200, x);

console.log('\nLe superviseur remplit');
const put = (f, reponses) => appel(ms, 'put', '/:stageId/fiche/:ficheId', anne, { params: { stageId: st1, ficheId: f.id }, body: { reponses } });
x = await put(F('aesi_equipe'), { '0.0': 'RA', '0.1': 'RA', '1.0': 'RA', '1.1': 'AA' });
t('équipe sans appréciation : refusé', x.code === 400 && /appréciation/.test(x.j.error), x);
x = await put(F('aesi_equipe'), { '0.0': 'RA', '0.1': 'RA', '1.0': 'RA', '1.1': 'AA', app: 'conforme' });
t('équipe encodée (RA 72 + AA 90 → 81)', x.code === 200 && x.j.pct === 81, x);
x = await put(F('aesi_superviseur'), { '0.0': 'NA', '0.1': 'AA', '1.0': 'AA', '1.1': 'AA' });
t('superviseur : ★ NA sans commentaire refusé', x.code === 400, x);
x = await put(F('aesi_superviseur'), { '0.0': 'RA', '0.1': 'EA', '1.0': 'AA', '1.1': 'AA', 'p:0': '70', 'p:1': '90' });
t('superviseur : ★ RA compte double → RA 70 ; AA 90 → 80', x.code === 200 && x.j.pct === 80, x);
let cs = (await appel(ms, 'get', '/', anne)).j.stages[0].note_stage;
t('stage incomplet : le rapport manque', cs?.aesi && cs.pct === null && cs.manque.includes('Rapport de stage'), cs);
x = await put(F('aesi_rapport'), { '0.0': 'A', 'p:0.0': '80', '0.1': 'A', 'p:0.1': '80', '1.0': 'A', 'p:1.0': '80', '1.1': 'A', 'p:1.1': '80' });
t('rapport à 80', x.code === 200 && x.j.pct === 80, x);
cs = (await appel(ms, 'get', '/', anne)).j.stages[0].note_stage;
t('cote du stage : 81×50 + 80×30 + 80×20 → 80,5 % A', cs.pct === 80.5 && cs.mention === 'A', cs);
const syn = db.prepare('SELECT evaluation_id FROM aesi_synthese WHERE ue_num = 337').get()?.evaluation_id;
t('sans ECOS : rien au carnet', !db.prepare('SELECT 1 FROM carnet_note WHERE evaluation_id = ? AND etudiant_id = 7').get(syn));
x = await put(fec, { 's:0': '18' });
t('ECOS 18/20 → 90', x.code === 200 && x.j.pct === 90, x);
t('l’ECOS se garde hors stage', db.prepare('SELECT stage_id FROM fiche_grille_reponse WHERE fiche_id = ?').get(fec.id).stage_id === 0);
const n = db.prepare('SELECT points FROM carnet_note WHERE evaluation_id = ? AND etudiant_id = 7').get(syn);
t('cote de l’UE au carnet : 80,5×75 % + 90×25 % = 82,9 % → 16,6 / 20', n?.points === 16.6, n);
t('l’évaluation de synthèse vise les acquis du cours', db.prepare('SELECT COUNT(*) n FROM carnet_evaluation_aa WHERE evaluation_id = ?').get(syn).n === 2);
t('les fiches AeSI restent des repères', db.prepare('SELECT COUNT(*) n FROM carnet_evaluation_aa WHERE evaluation_id = ?').get(F('aesi_equipe').evaluation_id).n === 0);
x = await appel(fe.default, 'put', '/fiche/:id', anne, { params: { id: F('aesi_equipe').id }, body: { intitule: 'Équipe', rempli_par: 'maitre_stage', poids: 50, cours_code: '337.1', grille: 'aesi_equipe', grille_detail: { competences: comps().competences.slice(0, 1) } } });
t('grilles remplies : on ne retire pas une compétence', x.code === 409, x);

console.log(`\n${ok} ok, ${ko} faux`);
process.exit(ko ? 1 : 0);
