// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* Banc d'essai de la lecture des documents 2 et 3 d'eProm : un faux service de l'ETNIC répond comme dans les
   manuels, une petite base porte une UE. node test/etnicDocuments.mjs */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import http from 'node:http';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucie-etnic-'));
process.env.DB_PATH = path.join(dir, 'test.db');
let ok = 0, ko = 0;
const t = (nom, c, d = '') => { if (c) { ok++; console.log('  ok   ' + nom); } else { ko++; console.log('  FAUX ' + nom + (d ? '  → ' + JSON.stringify(d) : '')); } };

const { default: db } = await import('../src/db/index.js');
const ws = await import('../src/lib/etnicWs.js');

console.log('\nL’enveloppe');
const env = ws.enveloppe(3, { annee: '2026-2027', ue: 250, org: 2, login: 'lucie<1>', motDePasse: 'a&b' });
t('opération LireDocument3', env.includes('<v1:LireDocument3>'));
t('FASE 292', env.includes('<v12:etabId>292</v12:etabId>'));
t('UE et organisation', env.includes('<v12:numAdmFormation>250<') && env.includes('<v12:numOrganisation>2<'));
t('login et mot de passe échappés', env.includes('lucie&lt;1&gt;') && env.includes('a&amp;b') && env.includes('#PasswordText'));

const doc2 = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body>
<LireDocument2Reponse xmlns="http://services-web.etnic.be/eprom/formation/document2/messages/v1">
<success xmlns="http://etnic.be/types/technical/ResponseStatus/v3">true</success><response>
<p575:document2 xmlns:p575="x"><p575:activiteEnseignementDetail><p575:activiteEnseignementListe>
<p575:activiteEnseignement><p575:coNumBranche>1</p575:coNumBranche><p575:coCategorie>CTni</p575:coCategorie>
<p575:teNomBranche>ANATOMIE &amp; PHYSIOLOGIE</p575:teNomBranche><p575:coAnnEtude>1</p575:coAnnEtude><p575:nbEleveC1>40</p575:nbEleveC1>
<p575:nbPeriodeBranche>60.0</p575:nbPeriodeBranche><p575:nbPeriodePrevueAn1>30.0</p575:nbPeriodePrevueAn1><p575:nbPeriodePrevueAn2>30.0</p575:nbPeriodePrevueAn2>
<p575:nbPeriodeReelleAn1>60.0</p575:nbPeriodeReelleAn1><p575:nbPeriodeReelleAn2>60.0</p575:nbPeriodeReelleAn2></p575:activiteEnseignement>
<p575:activiteEnseignement><p575:coNumBranche>2</p575:coNumBranche><p575:coCategorie>PPms</p575:coCategorie>
<p575:teNomBranche>RADIOPROTECTION</p575:teNomBranche><p575:nbPeriodeBranche>40.0</p575:nbPeriodeBranche>
<p575:nbPeriodePrevueAn1>40.0</p575:nbPeriodePrevueAn1><p575:nbPeriodePrevueAn2>0</p575:nbPeriodePrevueAn2>
<p575:nbPeriodeReelleAn1>40.0</p575:nbPeriodeReelleAn1><p575:nbPeriodeReelleAn2>0</p575:nbPeriodeReelleAn2></p575:activiteEnseignement>
<p575:activiteEnseignement><p575:coNumBranche>3</p575:coNumBranche><p575:coCategorie>Auto</p575:coCategorie>
<p575:teNomBranche>AUTONOMIE</p575:teNomBranche><p575:nbPeriodeBranche>20.0</p575:nbPeriodeBranche>
<p575:nbPeriodeReelleAn1>20.0</p575:nbPeriodeReelleAn1><p575:nbPeriodeReelleAn2>0</p575:nbPeriodeReelleAn2></p575:activiteEnseignement>
</p575:activiteEnseignementListe></p575:activiteEnseignementDetail>
<p575:swAppD2>true</p575:swAppD2><p575:tsMaj>2026-10-01</p575:tsMaj></p575:document2></response></LireDocument2Reponse></soapenv:Body></soapenv:Envelope>`;
const doc3 = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body>
<LireDocument3Reponse xmlns="y"><success xmlns="z">true</success><response><p784:document3 xmlns:p784="w"><p784:activiteListe>
<p784:activite><p784:coNumBranche>1</p784:coNumBranche><p784:coCategorie>CTni</p784:coCategorie><p784:teNomBranche>ANATOMIE &amp; PHYSIOLOGIE</p784:teNomBranche>
<p784:enseignantListe><p784:enseignant><p784:noMatEns>11111111111</p784:noMatEns><p784:teNomEns>DUPONT</p784:teNomEns><p784:tePrenomEns>ANNE</p784:tePrenomEns>
<p784:coDispo/><p784:teStatut>D</p784:teStatut><p784:nbPeriodesAttribuees>60.0</p784:nbPeriodesAttribuees></p784:enseignant>
<p784:enseignant><p784:noMatEns>33333333333</p784:noMatEns><p784:teNomEns>MARTIN</p784:teNomEns><p784:tePrenomEns>LUC</p784:tePrenomEns>
<p784:teStatut>T</p784:teStatut><p784:nbPeriodesAttribuees>0</p784:nbPeriodesAttribuees></p784:enseignant></p784:enseignantListe></p784:activite>
<p784:activite><p784:coNumBranche>2</p784:coNumBranche><p784:coCategorie>PPms</p784:coCategorie><p784:teNomBranche>RADIOPROTECTION</p784:teNomBranche>
<p784:enseignantListe><p784:enseignant><p784:noMatEns>22222222222</p784:noMatEns><p784:teNomEns>DURAND</p784:teNomEns><p784:tePrenomEns>PAUL</p784:tePrenomEns>
<p784:teStatut>D</p784:teStatut><p784:nbPeriodesAttribuees>40.0</p784:nbPeriodesAttribuees></p784:enseignant></p784:enseignantListe></p784:activite>
</p784:activiteListe></p784:document3></response></LireDocument3Reponse></soapenv:Body></soapenv:Envelope>`;
const refus = `<soapenv:Envelope xmlns:soapenv="s"><soapenv:Body><R><success xmlns="z">false</success><messages><error><code>EPR-0001</code><description>Organisation inconnue</description></error></messages></R></soapenv:Body></soapenv:Envelope>`;

console.log('\nLire les réponses');
const r2 = ws.lireReponseDocument2(doc2);
t('document 2 trouvé et approuvé', r2.succes && r2.trouve && r2.approuve === true);
t('trois activités', r2.activites.length === 3, r2.activites);
t('entité décodée', r2.activites[0].nom === 'ANATOMIE & PHYSIOLOGIE');
t('réel = année 1 + année 2', r2.activites[0].reel === 120);
const r3 = ws.lireReponseDocument3(doc3);
t('document 3 : enseignants', r3.activites[0].enseignants.length === 2 && r3.activites[0].enseignants[0].statut === 'D');
const rr = ws.lireReponseDocument2(refus);
t('refus de l’ETNIC lu', !rr.succes && !rr.trouve && rr.messages[0].code === 'EPR-0001');

console.log('\nComparer à Lucie');
db.exec(`CREATE TABLE IF NOT EXISTS organisation_ue (id INTEGER PRIMARY KEY, ue_num INTEGER, section TEXT, annee_scolaire TEXT,
  num_organisation INTEGER, date_debut TEXT, date_fin TEXT)`);
db.function('lucie_auteur', () => 'banc'); db.function('lucie_auteur_id', () => null); db.function('lucie_geste', () => null);
const A = '2026-2027';
db.prepare(`INSERT INTO organisation_ue (ue_num, section, annee_scolaire, num_organisation) VALUES (250,'TIM',?,1)`).run(A);
const manque = t => !db.prepare('PRAGMA table_info(' + t + ')').all().length;
if (manque('ue')) db.exec('CREATE TABLE ue (ue_num INTEGER, section TEXT, annee_scolaire TEXT, ue_nom TEXT)');
if (manque('cours')) db.exec('CREATE TABLE cours (cours_code TEXT, ue_num INTEGER, section TEXT, annee_scolaire TEXT, cours_nom TEXT, ct_pp TEXT, cours_per REAL, ue_autonomie REAL)');
if (manque('professeur')) db.exec('CREATE TABLE professeur (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT, matricule TEXT, statut_ea12 TEXT)');
if (manque('attribution')) db.exec('CREATE TABLE attribution (id INTEGER PRIMARY KEY, ue_num INTEGER, section TEXT, annee_scolaire TEXT, num_organisation INTEGER, code_cours TEXT, professeur_id INTEGER, periodes_attribuees REAL, autonomie_attribuee REAL, type_cours TEXT, contrat_mdp TEXT, coordination_encadrement TEXT, en_conge INTEGER)');
for (const [t, c] of [['professeur', 'statut_ea12 TEXT'], ['attribution', 'en_conge INTEGER']])
  if (!db.prepare('PRAGMA table_info(' + t + ')').all().some(x => x.name === c.split(' ')[0])) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`);
if (manque('etnic_traduction')) db.exec("CREATE TABLE etnic_traduction (famille TEXT, valeur TEXT, code TEXT, origine TEXT, maj_par TEXT, maj_le TEXT, PRIMARY KEY (famille, valeur))");
const ins = (table, o) => { const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name); const k = Object.keys(o).filter(x => cols.includes(x));
  return db.prepare(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; };
try { ins('section', { code: 'TIM', nom: 'TIM', libelle: 'TIM' }); } catch {}
try { ins('ue', { ue_num: 250, section: 'TIM', annee_scolaire: A, ue_nom: 'Imagerie' }); } catch (e) { console.log('ue :', e.message); }
ins('cours', { cours_code: '250.1', ue_num: 250, section: 'TIM', annee_scolaire: A, cours_nom: 'Anatomie et physiologie', ct_pp: 'CT', cours_per: 60, ue_autonomie: 20 });
ins('cours', { cours_code: '250.2', ue_num: 250, section: 'TIM', annee_scolaire: A, cours_nom: 'Radioprotection', ct_pp: 'PP', cours_per: 40, ue_autonomie: 20 });
const p1 = ins('professeur', { nom: 'Dupont', prenom: 'Anne', matricule: '111 111 111 11', statut_ea12: 'D' });
const p2 = ins('professeur', { nom: 'Durand', prenom: 'Paul', matricule: '22222222222', statut_ea12: 'T' });
const p3 = ins('professeur', { nom: 'Petit', prenom: 'Zoé', matricule: null, statut_ea12: 'T' });
const att = o => ins('attribution', { ue_num: 250, section: 'TIM', annee_scolaire: A, num_organisation: 1, ...o });
att({ code_cours: '250.1', professeur_id: p1, periodes_attribuees: 60, autonomie_attribuee: 10 });
att({ code_cours: '250.1', professeur_id: p3, periodes_attribuees: 60 });
att({ code_cours: '250.2', professeur_id: p2, periodes_attribuees: 30, autonomie_attribuee: 10 });
att({ code_cours: '250.2', professeur_id: p2, periodes_attribuees: 10, contrat_mdp: 'HELB' });

const srv = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    res.setHeader('Content-Type', 'text/xml');
    if (!b.includes('<wsse:Username>essai</wsse:Username>')) { res.statusCode = 500; return res.end(refus); }
    res.end(req.url.includes('document2') ? doc2 : doc3);
  });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const { comparerDocuments } = await import('../src/lib/etnicDocuments.js');
let refuse = null;
try { await comparerDocuments({ annee: A, ue: 250, org: 1 }); } catch (e) { refuse = e; }
t('sans accès réglé : refus 409', refuse?.status === 409);
process.env.ETNIC_WS_BASE = `http://127.0.0.1:${srv.address().port}`;
process.env.ETNIC_WS_LOGIN = 'essai'; process.env.ETNIC_WS_MOTDEPASSE = 'x';
const c = await comparerDocuments({ annee: A, ue: 250, org: 1 });
const act = n => c.activites.find(a => a.num === n);
t('trouvé, approuvé', c.trouve && c.approuve === true, c.messages);
t('cours 1 apparié par l’intitulé', act(1)?.nom_lucie === 'Anatomie et physiologie');
t('cours 1 : réel 120 = 120', act(1) && !act(1).ecarts.includes('reel'), act(1));
const e1 = act(1).enseignants;
t('DUPONT : matricule avec espaces reconnu, rien à dire', e1.find(x => x.nom.startsWith('DUPONT'))?.ecarts.length === 0, e1);
t('MARTIN : dans eProm, pas dans Lucie', e1.find(x => x.nom.startsWith('MARTIN'))?.ecarts.includes('absent_lucie'));
t('PETIT : dans Lucie, pas dans eProm', e1.find(x => x.nom.startsWith('PETIT'))?.ecarts.includes('absent_eprom'));
const e2 = act(2).enseignants[0];
t('cours 2 : ligne HELB écartée, réel 40 = 30 ? non → écart', act(2).ecarts.includes('reel') && act(2).reel_lucie === 30, act(2));
t('DURAND : périodes et statut différents', e2.ecarts.includes('periodes') && e2.ecarts.includes('statut'), e2);
const au = c.activites.find(a => a.categorie === 'Auto');
t('autonomie appariée (20 = 20)', au && au.nom_lucie === 'Autonomie' && !au.ecarts.length, au);
t('écarts comptés', c.nb_ecarts >= 4, c.nb_ecarts);
process.env.ETNIC_WS_LOGIN = 'mauvais';
const c2 = await comparerDocuments({ annee: A, ue: 250, org: 1 });
t('mauvais login : rien trouvé, message de l’ETNIC rendu', !c2.trouve && c2.messages.some(m => m.code === 'EPR-0001'), c2);
srv.close();
console.log(`\n${ok} ok, ${ko} faux`);
process.exit(ko ? 1 : 0);
