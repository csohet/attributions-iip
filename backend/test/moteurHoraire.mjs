// Banc d'essai du moteur : un campus fictif à l'échelle (20 sections × 3 blocs, demi-groupes, TP, hôpital, soirée).
import { resoudre } from '../../frontend/src/lib/moteurHoraire.js';
const H = (h, m = 0) => h * 60 + m;
const blocs = [[H(8), H(10)], [H(10, 15), H(12, 15)], [H(13, 15), H(15, 15)], [H(15, 30), H(17, 30)], [H(17, 30), H(19, 30)], [H(19, 30), H(21, 30)]];
const plages = []; for (let j = 1; j <= 5; j++) for (const [d, f] of blocs) plages.push({ jour: j, debut: d, fin: f });
let r = 1; const al = () => ((r = (r * 16807) % 2147483647) / 2147483647);
const locaux = [];
for (let i = 0; i < 6; i++) locaux.push({ nom: `AUD${i}`, places: 120, type: 'cours' });
for (let i = 0; i < 40; i++) locaux.push({ nom: `C${i}`, places: 40 + (i % 3) * 15, type: 'cours' });
for (let i = 0; i < 34; i++) locaux.push({ nom: `LAB${i}`, places: 24, type: 'labo' });
for (let i = 0; i < 4; i++) locaux.push({ nom: `HOP${i}`, places: 30, type: 'labo', lieu: 'hopital' });
const demandes = []; const profs = 320; const dispos = {};
for (let p = 0; p < profs; p++) { const g = {}; for (let k = 0; k < 4; k++) { const x = plages[Math.floor(al() * plages.length)]; g[`${x.jour}|${x.debut}`] = al() < .5 ? 0 : 2; } dispos[`P${p}`] = g; }
const soir = new Set([0, 1, 2, 3, 4, 5]);   // six sections du soir (promotion sociale)
for (let s = 0; s < 20; s++) for (let b = 1; b <= 3; b++) {
  const gr = ['A', 'B'].map(g => `S${s}|B${b}|${g}`), dg = ['A1', 'A2', 'B1', 'B2'].map(g => `S${s}|B${b}|${g}`);
  const eff = 30 + Math.floor(al() * 60);
  const perm = soir.has(s) ? plages.map((x, i) => i).filter(i => plages[i].debut >= H(17, 30)) : null;
  for (let u = 0; u < 6; u++) {
    const prof = `P${Math.floor(al() * profs)}`;
    demandes.push({ id: `S${s}B${b}U${u}T`, unites: dg, profs: [prof], duree: 120, n: soir.has(s) ? 1 : 1 + (u % 2), effectif: eff, type: 'cours', plages: perm });
    if (u % 2 === 0) for (const g of ['A1', 'A2', 'B1', 'B2']) demandes.push({ id: `S${s}B${b}U${u}${g}`, unites: [`S${s}|B${b}|${g}`], profs: [`P${Math.floor(al() * profs)}`], duree: 120, n: 1,
      effectif: Math.ceil(eff / 4), type: 'labo', plages: perm, lieu: s % 7 === 1 && u === 2 ? 'hopital' : undefined });
  }
}
const entree = { plages, locaux, trajets: { 'campus|hopital': 30 }, dispos, demandes };
const n = demandes.reduce((t, d) => t + (d.n || 1), 0);
console.log('demandes', demandes.length, 'séances', n, 'plages', plages.length, 'locaux', locaux.length);
const mesure = (nom, x) => console.log(nom.padEnd(22), 'non placées', String(x.nonPlacees.length).padStart(4), '· journées > 8 h', String(x.journeesDeHuit).padStart(4), '· coût', Math.round(x.cout), `· ${x.ms} ms`, '· jours/ens.', x.mesures.joursParEnseignant, '· trou ens. (h)', x.mesures.trouEnseignantHeures, '· trou étu./jour (h)', x.mesures.trouEtudiantParJour);
mesure('construction seule', resoudre(entree, { tempsMs: 0 }));
mesure('avec recherche 5 s', resoudre(entree, { tempsMs: 5000 }));
