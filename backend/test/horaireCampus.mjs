// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* Banc d'essai de l'horaire des locaux du campus : les changements posés sur l'export, le registre, la validation. */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horaire-campus-'));
process.env.DB_PATH = path.join(dir, 'test.db');
const db = (await import('../src/db/index.js')).default;
const H = await import('../src/lib/horaireCampus.js');
const { occurrences } = await import('../src/lib/simulateurSalles.js');
db.exec('CREATE TABLE IF NOT EXISTS salles_lien (id INTEGER PRIMARY KEY, simulation_id INTEGER, empreinte TEXT)');
H.migrerHoraireCampus();

let ok = 0, faux = 0;
const voir = (nom, cond) => { if (cond) ok++; else { faux++; console.log('FAUX :', nom); } };
const rows = [
  { per: '[1..6]', jour: 'mardi', h1: 615, h2: 735, mat: '250.1 Anatomie', dip: 'TIM B1', sal: 'R1.12 Classe' },
  { per: '[1..6]', jour: 'mardi', h1: 615, h2: 735, mat: 'Physiologie', dip: 'Kiné B2', sal: 'P2.4 Auditoire' },
];
const par = { par: 'Essai', lien: false };
const SIM = 1;

// Rien : l'export tel quel.
let p = H.appliquerChangements(rows, []);
voir('deux morceaux sans changement', p.length === 2 && p[0].ws.length === 6 && p[0].ri === 0);

// Changer la salle à partir de la semaine 4.
const c1 = H.poserChangement(SIM, { nature: 'modifier', ri: 0, semaines: [4, 5, 6], salle: 'P2.6 Auditoire' }, p, par);
p = H.appliquerChangements(rows, H.changementsActifs(SIM));
const de0 = p.filter(x => x.ri === 0);
voir('ligne coupée en deux', de0.length === 2);
voir('S1-3 restent en R1.12', de0.some(x => x.sal === 'R1.12 Classe' && x.ws.join() === '1,2,3'));
voir('S4-6 en P2.6, marquées', de0.some(x => x.sal === 'P2.6 Auditoire' && x.ws.join() === '4,5,6' && x.chg === c1));
voir('avant enregistré', H.changementsActifs(SIM)[0].avant.sal === 'R1.12 Classe');

// Un second changement sur la semaine 5 seulement : l'heure (il se compose avec le premier).
H.poserChangement(SIM, { nature: 'modifier', ri: 0, semaines: [5], debut: '13:15', fin: '15:15' }, p, par);
p = H.appliquerChangements(rows, H.changementsActifs(SIM));
const s5 = p.find(x => x.ri === 0 && x.ws.includes(5));
voir('S5 : nouvelle heure ET salle du premier changement', s5.h1 === 795 && s5.h2 === 915 && s5.sal === 'P2.6 Auditoire');
voir('l’avant du second = état du moment', H.changementsActifs(SIM)[1].avant.sal === 'P2.6 Auditoire');

// Retirer la séance de Kiné en semaine 2.
H.poserChangement(SIM, { nature: 'supprimer', ri: 1, semaines: [2] }, p, par);
p = H.appliquerChangements(rows, H.changementsActifs(SIM));
voir('Kiné sans la semaine 2', p.filter(x => x.ri === 1).flatMap(x => x.ws).sort().join() === '1,3,4,5,6');

// Réservation ponctuelle.
H.poserChangement(SIM, { nature: 'ponctuelle', intitule: 'Conseil des études', salle: 'P2.4 Auditoire', jour: 4, debut: '09:00', fin: '11:00', semaines: [3] }, p, par);
p = H.appliquerChangements(rows, H.changementsActifs(SIM));
const pc = p.find(x => x.ponctuelle);
voir('réservation posée', pc && pc.ri === null && pc.jour === 'vendredi' && pc.h1 === 540 && pc.ws.join() === '3');

// Refus.
const refuse = (nom, f) => { try { f(); voir(nom, false); } catch { voir(nom, true); } };
refuse('rien ne change', () => H.poserChangement(SIM, { nature: 'modifier', ri: 1, salle: 'P2.4 Auditoire' }, p, par));
refuse('fin avant début', () => H.poserChangement(SIM, { nature: 'modifier', ri: 1, debut: '12:00', fin: '11:00' }, p, par));
refuse('séance inconnue', () => H.poserChangement(SIM, { nature: 'modifier', ri: 9, salle: 'X' }, p, par));
refuse('réservation sans intitulé', () => H.poserChangement(SIM, { nature: 'ponctuelle', salle: 'X', jour: 1, debut: '9:00', fin: '10:00', semaines: [1] }, p, par));

// Les occurrences du simulateur lisent les morceaux : Kiné n'est plus en semaine 2, l'anatomie est en P2.6 en S4.
const o = occurrences(p);
voir('occurrence déplacée', o.occ.some(x => x.s === 'P2.6 Auditoire' && x.w === 4 && x.ri === 0));
voir('occurrence retirée', !o.occ.some(x => x.ri === 1 && x.w === 2));
voir('réservation dans les occurrences', o.occ.some(x => x.ponctuelle && x.w === 3));

// Retirer un changement, valider, geler, rouvrir.
const c4 = H.changementsActifs(SIM).find(c => c.nature === 'supprimer').id;
H.retirerChangement(SIM, c4, { par: 'Essai' });
p = H.appliquerChangements(rows, H.changementsActifs(SIM));
voir('retrait du changement : la semaine 2 revient', p.filter(x => x.ri === 1).flatMap(x => x.ws).includes(2));
H.validerHoraire(SIM, { par: 'Vanessa (lien de l’ASBL)' });
refuse('validé = gelé', () => H.poserChangement(SIM, { nature: 'modifier', ri: 1, salle: 'R2.03 Classe' }, p, par));
refuse('rouvrir sans motif', () => H.rouvrirHoraire(SIM, { par: 'Essai', motif: '' }));
H.rouvrirHoraire(SIM, { par: 'Essai', motif: 'Un cours oublié' });
voir('rouvert', H.etatHoraire(SIM).etat === 'brouillon');
refuse('journal en ajout seul', () => db.prepare('DELETE FROM salles_horaire_journal').run());
voir('notation des semaines', H.periode([3, 4, 5, 9, 11, 12]) === '[3..5, 9, 11..12]');
const buf = await H.classeurChangements(SIM);
voir('fichier pour Hyperplanning', buf.byteLength > 1000);

console.log(`${ok} ok, ${faux} faux`);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(faux ? 1 : 0);
