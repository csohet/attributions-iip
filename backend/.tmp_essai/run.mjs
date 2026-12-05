import fs from 'fs';
const D = process.argv[2];
const db = (await import('../src/db/index.js')).default;
const { importerGroupesHoraire } = await import('../src/lib/groupesHoraire.js');
const { planRenommage } = await import('../src/lib/renommerCommeHoraire.js');
db.exec(`CREATE TABLE IF NOT EXISTS etudiant (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT); CREATE TABLE IF NOT EXISTS etudiant_inscription (etudiant_id INT, annee_scolaire TEXT, ue_num INT);`);
for (const r of JSON.parse(fs.readFileSync(D+'/ins.json'))) { db.prepare('INSERT OR IGNORE INTO etudiant (id,nom,prenom) VALUES (?,?,?)').run(r.id, r.nom, r.prenom); db.prepare('INSERT INTO etudiant_inscription (etudiant_id, annee_scolaire, ue_num) VALUES (?,?,?)').run(r.id,'2026-2027',r.ue_num); }
const lignes = fs.readFileSync('../Groupes_horaire_TIM_250-252-255-259.csv','utf8').split(/\r?\n/).slice(1).filter(Boolean).map(l => { const [nom,prenom,ue,g]=l.split(';'); return {nom,prenom,ue_num:Number(ue),groupe:g}; });
console.log('retenues', importerGroupesHoraire({ annee:'2026-2027', lignes, simulation:false }).retenues);
const p = planRenommage('2026-2027', [250,252,255,259]);
for (const c of p.cours) console.log(c.code_cours, c.act, c.unites.join(' '), '|', c.correspondance.map(x=>x.lettre+'→'+x.unite).join(' '), '| étudiants', c.etudiants.length, 'déplacés', c.deplaces, 'ajoutés', c.ajoutes);
console.log(JSON.stringify(p.ignores));

const { appliquerRenommage } = await import('../src/lib/renommerCommeHoraire.js');
console.log(appliquerRenommage('2026-2027', p, 'essai'));
console.log(db.prepare("SELECT code_cours, activite_id, GROUP_CONCAT(DISTINCT code) c FROM attribution WHERE code_cours IN ('250.1','255.1','259.2') GROUP BY 1,2").all());
console.log(db.prepare("SELECT cours_code, activite_id, groupe_code, COUNT(*) n FROM etudiant_cours_groupe WHERE cours_code='255.1' GROUP BY 1,2,3").all());
console.log(planRenommage('2026-2027', [250,252,255,259]).cours.length, 'restants');
process.exit(0);
