// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* Banc du rapport de la semaine (qui doit faire quoi). node test/rapportHebdo.mjs [--pdf chemin] */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucie-rapport-hebdo-'));
process.env.DB_PATH = path.join(dir, 'test.db'); process.env.DATA_DIR = dir;
const db = (await import('../src/db/index.js')).default;
const cols = t => { try { return db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name); } catch { return []; } };
for (const s of [
  'CREATE TABLE IF NOT EXISTS lucie_config (cle TEXT PRIMARY KEY, valeur TEXT)',
  "CREATE TABLE IF NOT EXISTS utilisateur (id INTEGER PRIMARY KEY, email TEXT, nom_complet TEXT, role TEXT, actif INTEGER DEFAULT 1)",
  'CREATE TABLE IF NOT EXISTS professeur (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT)',
  'CREATE TABLE IF NOT EXISTS reunion (id INTEGER PRIMARY KEY, titre TEXT)',
  "CREATE TABLE IF NOT EXISTS tache (id INTEGER PRIMARY KEY, annee_scolaire TEXT, titre TEXT, responsable_user_id INTEGER, responsable_professeur_id INTEGER, responsable_role TEXT, echeance TEXT, statut TEXT DEFAULT 'a_faire', priorite INTEGER DEFAULT 1, reunion_id INTEGER)",
  'CREATE TABLE IF NOT EXISTS tache_personne (id INTEGER PRIMARY KEY, tache_id INTEGER, user_id INTEGER, professeur_id INTEGER, role TEXT, rang INTEGER DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS echeance_type (id INTEGER PRIMARY KEY, libelle TEXT, categorie TEXT, zone TEXT)',
  "CREATE TABLE IF NOT EXISTS echeance (id INTEGER PRIMARY KEY, type_id INTEGER, annee_scolaire TEXT, date_due TEXT, statut TEXT, libelle_override TEXT, responsable_user_id INTEGER, responsable_role TEXT, source_type TEXT, source_id INTEGER)",
  'CREATE TABLE IF NOT EXISTS organisation_ue (id INTEGER PRIMARY KEY, ue_num INTEGER, annee_scolaire TEXT, num_organisation INTEGER, section TEXT)',
  "CREATE TABLE IF NOT EXISTS annee_scolaire (code TEXT, active INTEGER)",
  'CREATE TABLE IF NOT EXISTS deliberation_seance (id INTEGER PRIMARY KEY, ue_num INTEGER, annee_scolaire TEXT, num_organisation INTEGER, session INTEGER, date_seance TEXT)',
]) db.exec(s);
if (!cols('organisation_ue').includes('section')) db.exec('ALTER TABLE organisation_ue ADD COLUMN section TEXT');
db.exec("DELETE FROM annee_scolaire; INSERT INTO annee_scolaire (code, active) VALUES ('2026-2027', 1)");
const R = await import('../src/lib/rapportHebdo.js');
let ok = 0, ko = 0;
const t = (nom, c, d = '') => { if (c) { ok++; console.log('  ok   ' + nom); } else { ko++; console.log('  FAUX ' + nom + (d ? '  → ' + JSON.stringify(d) : '')); } };

db.exec(`INSERT INTO utilisateur (id, email, nom_complet, role) VALUES (1,'adjoint@exemple.test','Martin Paul','directeur_adjoint'),(2,'secr@exemple.test','Durand Anne','secretariat'),(3,'vieux@exemple.test','Ancien Compte','directeur_adjoint')`);
db.exec("UPDATE utilisateur SET actif = 0 WHERE id = 3");
db.exec("INSERT INTO professeur (id, nom, prenom) VALUES (9,'Lambert','Marie')");
db.exec("INSERT INTO reunion (id, titre) VALUES (1,'Réunion de section')");
db.exec(`INSERT INTO tache (id, titre, responsable_user_id, echeance, statut, priorite, reunion_id) VALUES
  (1,'Relancer les conventions de stage',2,'2026-12-10','a_faire',2,1),
  (2,'Préparer le conseil',NULL,'2026-12-16','en_cours',1,NULL),
  (3,'Déjà fait',2,'2026-12-01','fait',1,NULL)`);
db.exec("INSERT INTO tache_personne (tache_id, user_id, professeur_id) VALUES (2,1,NULL),(2,NULL,9)");
db.exec(`INSERT INTO echeance_type (id, libelle, categorie) VALUES (1,'Préparation de l''UE','pedagogique'),(2,'Fiche de paie','paie'),(3,'Inconnue',NULL)`);
db.exec("INSERT INTO organisation_ue (id, ue_num, annee_scolaire, num_organisation, section) VALUES (50,250,'2026-2027',1,'TIM'),(51,251,'2026-2027',1,'AeSI')");
db.exec(`INSERT INTO echeance (type_id, annee_scolaire, date_due, statut, libelle_override, responsable_user_id, responsable_role, source_type, source_id) VALUES
  (1,'2026-2027','2026-11-20','en_retard','UE 250 — TIM',NULL,'secretariat','organisation_ue',50),
  (1,'2026-2027','2026-12-16','a_faire','UE 251 — AeSI',NULL,'secretariat','organisation_ue',51),
  (2,'2026-2027','2026-12-15','a_faire',NULL,2,NULL,NULL,NULL),
  (3,'2026-2027','2026-12-30','a_faire',NULL,NULL,'admin',NULL,NULL),
  (2,'2026-2027','2026-12-01','fait',NULL,2,NULL,NULL,NULL)`);

const d = R.donneesRapport({ jour: '2026-12-13', annee: '2026-2027' });
const P = nom => d.personnes.find(p => p.nom.includes(nom));
t('la semaine va du lundi au dimanche suivant', d.fin === '2026-12-20', d.fin);
t('tâches ouvertes seulement', d.totaux.taches === 2 && d.totaux.taches_retard === 1, d.totaux);
t('une tâche à deux personnes paraît chez chacune', !!P('MARTIN')?.types.find(x => x.type === 'taches') && !!P('LAMBERT')?.types.find(x => x.type === 'taches'), d.personnes.map(p => p.nom));
const secr = P('Secrétariat (sans');
t('les échéances sans personne vont sous leur rôle', !!secr && secr.nomme === false, d.personnes.map(p => p.nom));
const peda = secr?.types.find(x => x.type === 'pedagogique');
t('une ligne par type d’échéance, retard et semaine réunis', peda?.lignes.length === 1 && /2 en retard|1 en retard, 1 cette semaine/.test(peda.lignes[0].etat), peda);
t('la ligne nomme les sections et les objets', /UE 251 — AeSI/.test(peda?.lignes[0].detail || '') && /UE 250/.test(peda?.lignes[0].detail || ''), peda?.lignes[0]);
t('l’échéance au-delà de la semaine n’entre pas', !d.personnes.some(p => p.types.some(x => x.type === 'autre')));
t('l’échéance faite n’entre pas', d.totaux.echeances_semaine === 2 && d.totaux.echeances_retard === 1, d.totaux);
t('les personnes nommées avant les rôles', d.personnes.findIndex(p => !p.nomme) > d.personnes.findIndex(p => p.nomme));
t('le type paie est rangé en administratif', P('DURAND')?.types.some(x => x.libelle.startsWith('Administratif — paie')));
const html = R.documentRapport(d).replace(/data:[^"')]+/g, '');
t('le document porte le titre et le résumé', /Qui doit faire quoi/.test(html) && /class="resume"/.test(html));
t('aucun « undefined » dans le document', !/undefined|NaN/.test(html), (html.match(/.{60}(undefined|NaN).{60}/) || [])[0]);
t('le destinataire par défaut : la direction adjointe active', JSON.stringify(R.destinataires().map(x => x.id)) === '[1]', R.destinataires());
db.exec("INSERT INTO lucie_config (cle, valeur) VALUES ('rapport_hebdo_destinataires', '2')");
t('le destinataire se règle', JSON.stringify(R.destinataires().map(x => x.id)) === '[2]');

const h = process.argv.indexOf('--html');
if (h > 0) fs.writeFileSync(process.argv[h + 1], R.documentRapport(d));
const i = process.argv.indexOf('--pdf');
if (i > 0) { const pdf = await R.pdfRapport(d); fs.writeFileSync(process.argv[i + 1], Buffer.from(pdf)); console.log('  PDF : ' + process.argv[i + 1]); }
console.log(`\n${ok} ok, ${ko} faux`);
process.exit(ko ? 1 : 0);
