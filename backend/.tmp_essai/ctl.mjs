import Database from 'better-sqlite3';
const d = new Database(process.env.DB_PATH);
d.exec(`DROP TABLE IF EXISTS horaire_seance; DROP TABLE IF EXISTS attribution; DROP TABLE IF EXISTS professeur; DROP TABLE IF EXISTS activite_type; DROP TABLE IF EXISTS cours;
CREATE TABLE professeur (id INTEGER PRIMARY KEY, nom TEXT, prenom TEXT);
CREATE TABLE activite_type (id INTEGER PRIMARY KEY, libelle TEXT);
CREATE TABLE cours (cours_code TEXT, annee_scolaire TEXT, cours_nom TEXT);
CREATE TABLE attribution (id INTEGER PRIMARY KEY, annee_scolaire TEXT, code_cours TEXT, code TEXT, professeur_id INT, activite_id INT, periodes_attribuees INT, section TEXT, en_conge INT);
CREATE TABLE horaire_seance (id INTEGER PRIMARY KEY, annee_scolaire TEXT, date TEXT, heure_debut TEXT, heure_fin TEXT, cours_code TEXT, matiere TEXT, sous_groupe TEXT, professeur_id INT, professeur_texte TEXT, section TEXT, minutes INT, annule INT, attribution_id INT, modifie_lucie INT, modifie_par TEXT, modifie_le TEXT);
INSERT INTO professeur VALUES (1,'VIEIRA','Sara'),(2,'ARTIGAS','Carlos'),(3,'DOUBLON','Caro');
INSERT INTO cours VALUES ('250.3','2026-2027','Médecine nucléaire');
INSERT INTO attribution VALUES (10,'2026-2027','250.3','1',2,NULL,4,'TIM',0),(11,'2026-2027','250.3','2',1,NULL,4,'TIM',0);
INSERT INTO horaire_seance (id,annee_scolaire,date,heure_debut,cours_code,matiere,sous_groupe,professeur_id,professeur_texte,section) VALUES
(1,'2026-2027','2026-11-27','15:00','250.3',NULL,'2',NULL,NULL,'TIM'),
(2,'2026-2027','2026-11-28','15:00','250.3',NULL,'1',3,'DOUBLON Caro','TIM'),
(3,'2026-2027','2026-11-29','15:00',NULL,'Matière à préciser',NULL,NULL,NULL,'TIM'),
(4,'2026-2027','2026-11-29','15:00',NULL,'X',NULL,NULL,'ZEKULIC Nensi','Orthoptie'),
(5,'2026-2027','2026-11-30','15:00','250.3',NULL,'1',2,NULL,'TIM');`);
d.close();
const C = await import('../src/lib/controleHoraire.js');
const r = C.controleHoraire('2026-2027');
console.log(r.totaux, r.lignes.map(l => [l.famille, l.cle, l.n, (l.candidats||[]).length]));
console.log(C.prendreAttribution([2], 10, {}), C.controleHoraire('2026-2027').totaux);
console.log(C.controleHoraire('2026-2027', { sections: ['Orthoptie'] }).totaux);
process.exit(0);
