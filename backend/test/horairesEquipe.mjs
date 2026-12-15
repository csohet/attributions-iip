// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* Banc d'essai des horaires du personnel en trois modules (lib/horairesEquipe.js) — node test/horairesEquipe.mjs.
   Gestion : grille par défaut, grille peinte, période, charges. Besoins : règles, jour ordinaire, examen, samedi, délibération,
   école fermée. Ajustement : un jour d'examen couvert jusqu'à 21 h 30 sans rouge, un samedi couvert contre une récupération,
   la simulation qui n'écrit rien, l'écriture qui prévient. */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucie-he-'));
process.env.DB_PATH = path.join(dir, 'test.db');
process.env.JWT_SECRET = 'banc-he';
const { default: db } = await import('../src/db/index.js');
db.function('lucie_auteur', () => 'banc'); db.function('lucie_auteur_id', () => null); db.function('lucie_geste', () => null);
db.exec(`
  CREATE TABLE IF NOT EXISTS lucie_config (cle TEXT PRIMARY KEY, valeur TEXT);
  CREATE TABLE IF NOT EXISTS annee_calendrier (annee_scolaire TEXT, type TEXT, date_debut TEXT, date_fin TEXT, label TEXT);
  CREATE TABLE IF NOT EXISTS evenement_etablissement (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, titre TEXT NOT NULL,
    date_debut TEXT NOT NULL, date_fin TEXT, heure_debut TEXT, heure_fin TEXT, lieu TEXT, description TEXT, annee_scolaire TEXT,
    responsable_user_id INTEGER, cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS deliberation_seance (id INTEGER PRIMARY KEY AUTOINCREMENT, ue_num INTEGER, annee_scolaire TEXT, date_seance TEXT, heure_seance TEXT);
  CREATE TABLE IF NOT EXISTS epreuve_session1 (ue_num INTEGER, annee_scolaire TEXT, cours_code TEXT, s1_date TEXT, s1_heure TEXT);
  CREATE TABLE IF NOT EXISTS deliberation_session2 (ue_num INTEGER, annee_scolaire TEXT, cours_code TEXT, s2_date TEXT, s2_heure TEXT);
  CREATE TABLE IF NOT EXISTS horaire_seance (id INTEGER PRIMARY KEY AUTOINCREMENT, annee_scolaire TEXT, date TEXT, heure_debut TEXT, heure_fin TEXT, annule INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS lucie_notification (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT, titre TEXT, corps TEXT, lien TEXT, cible_user_id INTEGER, cree_par TEXT);
`);
try { db.exec('CREATE TABLE utilisateur (id INTEGER PRIMARY KEY, email TEXT, nom_complet TEXT, role TEXT, actif INTEGER)'); } catch { /* existe */ }
const sem = (d, f, l) => db.prepare("INSERT INTO annee_calendrier VALUES ('2026-2027','vacances',?,?,?)").run(d, f, l);
sem('2026-10-19', '2026-10-30', 'Toussaint'); sem('2026-12-21', '2027-01-01', 'Noël');
sem('2027-02-15', '2027-02-26', 'Carnaval'); sem('2027-04-26', '2027-05-07', 'Pâques'); sem('2027-07-05', '2027-08-06', 'Vacances d’été');
for (const [id, r] of [[1, 'secretariat'], [2, 'secretariat'], [3, 'directeur_adjoint'], [4, 'secretariat'], [5, 'secretariat']])
  db.prepare('INSERT OR IGNORE INTO utilisateur (id, email, nom_complet, role, actif) VALUES (?,?,?,?,1)').run(id, `u${id}@x.be`, `Personne ${id}`, r);
// Le lundi 11 janvier 2027 : un examen d'un cours du jour ; le jeudi 14 : un examen d'un cours du soir ; le samedi 16 : un examen à 9 h ; le mercredi 13 : une délibération à 18 h ; des cours le mardi soir.
db.prepare("INSERT INTO epreuve_session1 VALUES (250,'2026-2027','250.1','2027-01-11','09:00')").run();
db.prepare("INSERT INTO epreuve_session1 VALUES (333,'2026-2027','333.1','2027-01-16','09:00')").run();
db.prepare("INSERT INTO epreuve_session1 VALUES (251,'2026-2027','251.1','2027-01-14','18:00')").run();   // un examen d'un cours du soir
db.prepare("INSERT INTO deliberation_seance (ue_num, annee_scolaire, date_seance, heure_seance) VALUES (250,'2026-2027','2027-01-13','18:00')").run();
db.prepare("INSERT INTO horaire_seance (annee_scolaire, date, heure_debut, heure_fin) VALUES ('2026-2027','2027-01-12','18:00','21:00')").run();

const T = await import('../src/lib/tempsTravail.js');
const L = await import('../src/lib/ligneTemps.js');
const H = await import('../src/lib/horairesEquipe.js');
T.migrerTempsTravail(); L.migrerLigneTemps(); H.migrerHorairesEquipe();
let ok = 0, ko = 0;
const t = (nom, c, d = '') => { if (c) { ok++; console.log('  ok   ' + nom); } else { ko++; console.log('  FAUX ' + nom + (d !== '' ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); } };
const A = '2026-2027';
T.ecrireReglage(A, { rt_variable: true });
for (const id of [1, 2, 3, 4, 5]) {
  db.prepare("INSERT INTO tt_personne (utilisateur_id, fraction, formule) VALUES (?, 1, 'annualise')").run(id);
  T.genererAnnee(id, A, { formule: '5j', fraction: 1 }, { ecrire: true, par: 'banc' });
}

console.log('\n1. La gestion');
let d = H.desiderata(1);
t('une grille par défaut de 7 × 29 demi-heures', d.type.grille.length === 7 * H.CASES && !d.type.peinte);
t('le dimanche est rouge par défaut', d.type.grille.slice(6 * H.CASES).split('').every(x => x === '0'));
const g = Array(7 * H.CASES).fill('2');
for (let k = 0; k < H.CASES; k++) { g[6 * H.CASES + k] = '0'; if (k >= 24) g[0 * H.CASES + k] = '0'; }   // lundi après 19 h : rouge (personne 1)
d = H.ecrireDesiderata(1, { grille: g.join('') }, 'banc');
t('la grille type se peint', d.type.peinte && d.type.grille[24] === '0');
d = H.ecrireDesiderata(1, { libelle: 'Examens', du: '2027-01-04', au: '2027-01-29', grille: g.join('') }, 'banc');
t('une période s’ajoute', d.periodes.length === 1 && d.periodes[0].libelle === 'Examens');
let refus = ''; try { H.ecrireDesiderata(1, { grille: '12' }, 'banc'); } catch (e) { refus = e.message; }
t('une grille incomplète est refusée', /203/.test(refus), refus);
let ch = H.ecrireCharge(2, { type: 'plage', libelle: 'Réunion', jour: 1, debut: '09:00', fin: '10:00' }, 'banc');
ch = H.ecrireCharge(2, { type: 'mission', mission: 'examens' }, 'banc');
t('plage fixe et mission', ch.length === 2 && ch.some(c => c.libelle_mission === 'Examens'), ch);
refus = ''; try { H.ecrireCharge(2, { type: 'plage', jour: 1 }, 'banc'); } catch (e) { refus = e.message; }
t('une plage sans heures est refusée', /plage fixe/.test(refus), refus);

console.log('\n2. Les besoins');
let S = H.semaineCouverture(A, '2027-01-11');
const k = h => (Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) - 420) / 30;
t('un jour ordinaire demande 2 à 10 h', S.jours[3].n[k('10:00')] === 2, S.jours[3].n);
t('un examen d’un cours du jour demande 1 dès 7 h 30, personne le soir', S.jours[0].n[k('07:30')] === 1 && S.jours[0].n[k('07:00')] === 0 && S.jours[0].n[k('21:00')] === 0, S.jours[0].n);
t('un examen d’un cours du soir demande 1 jusqu’à 21 h 30', S.jours[3].n[k('21:00')] === 1 && S.jours[3].evenements.some(e => /cours du soir/.test(e)), S.jours[3].evenements);
t('un soir de cours ordinaire ne demande personne (règle par défaut)', S.jours[1].n[k('20:00')] === 0);
t('une délibération à 18 h demande quelqu’un jusqu’à 21 h', S.jours[2].n[k('20:30')] === 1 && S.jours[2].evenements.some(e => /Délibération/.test(e)), S.jours[2].evenements);
t('le samedi d’examen : de 8 h 30 à 12 h 30', S.jours[5].n[k('08:30')] === 1 && S.jours[5].n[k('08:00')] === 0 && S.jours[5].n[k('12:00')] === 1 && S.jours[5].n[k('12:30')] === 0, S.jours[5].n);
t('des trous le jeudi soir et le samedi', S.jours[3].trous.length > 0 && S.jours[5].trous.length > 0, S.jours.map(j => j.trous));
H.ecrireReglesCouverture([{ cle: 'soir', n: 1, de: '16:30', a: '21:30' }]);
S = H.semaineCouverture(A, '2027-01-11');
t('la direction règle le soir : 1 personne', S.jours[1].n[k('20:00')] === 1);
H.ecrireReglesCouverture([]);
S = H.semaineCouverture(A, '2026-12-21');
t('une semaine de congé scolaire n’est pas fermée si l’agenda ne la ferme pas', S.jours.length === 7);
const Y = H.besoinsAnnee(A);
t('l’année : 52 semaines', Y.semaines.length === 52);
t('la semaine du 11 janvier est une semaine d’examens', Y.semaines.find(s => s.lundi === '2027-01-11').nature === 'examens');

console.log('\n3. L’ajustement');
const avant = JSON.stringify(T.anneeDe(1, A));
const P = H.ajuster(A, { lundis: ['2027-01-11'], depuis: '2027-01-01' });
const s11 = P.semaines.find(s => s.lundi === '2027-01-11');
t('la simulation propose des changements', s11 && s11.changes.length > 0, P);
t('la simulation n’écrit rien', JSON.stringify(T.anneeDe(1, A)) === avant);
t('le jeudi d’examen du soir est couvert jusqu’à 21 h 30', !s11.trous_apres.some(x => x.date === '2027-01-14'), s11.trous_apres);
t('jamais le rouge : la personne 1 ne fait pas le soir du lundi', !s11.changes.some(c => c.uid === 1 && c.date === '2027-01-11' && c.apres.slice(-5) > '19:00'), s11.changes);
t('le samedi est couvert, contre une récupération', s11.changes.some(c => c.date === '2027-01-16' && c.recupere), s11.changes);
t('la plage fixe du mardi de la personne 2 est tenue', !s11.changes.some(c => c.uid === 2 && c.date === '2027-01-12' && (c.apres.slice(0, 5) > '09:00' || c.apres.slice(-5) < '10:00')), s11.changes);
const E = H.ajuster(A, { lundis: ['2027-01-11'], ecrire: true, depuis: '2027-01-01', nomUser: 'banc', user: { id: 99, role: 'directeur' } });
t('écrit : les semaines changent', E.semaines[0].personnes.length > 0, E.semaines[0].signale);
t('écrit : chacun est prévenu', db.prepare("SELECT COUNT(*) n FROM lucie_notification WHERE titre = 'Votre horaire a été ajusté'").get().n > 0);
S = H.semaineCouverture(A, '2027-01-11');
t('après écriture, plus de trou ce lundi', !S.jours[0].trous.length, { trous: S.jours[0].trous, signale: E.semaines[0].signale, changes: E.semaines[0].changes.filter(c => c.date === '2027-01-11') });
const total = id => T.anneeDe(id, A).reduce((x, s) => x + s.minutes, 0);
t('chaque personne garde ses heures de l’année (± le solde dit)', [1, 2, 3, 4, 5].every(id => Math.abs(total(id) - Math.round(1404 * 60)) <= 30), [1, 2, 3, 4, 5].map(total));

const t0 = Date.now(); const Z = H.ajuster(A, { depuis: '2026-09-01' });
t('toute l’année en simulation, en moins de 20 s', Date.now() - t0 < 20000 && Z.resume.semaines_vues > 40, { ms: Date.now() - t0, r: Z.resume });
console.log('   ', JSON.stringify(Z.resume), `${Date.now() - t0} ms`);
console.log(`\n${ok} ok, ${ko} faux`);
process.exit(ko ? 1 : 0);
