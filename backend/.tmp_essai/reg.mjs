const { composer } = await import('../src/lib/examens.js');
const e = { session: 1, ue_num: 250, cours_code: '250.1', date: '2027-01-12', heure: '09:00', heure_fin: '11:00', local: 'P2', professeurs: 'X', surveillants: '', copies_reserve: 3,
  etudiants: [{ nom: 'DUPONT Marie', matricule: '1', ar: [] }, { nom: 'MARTIN Léa', matricule: '2', ar: [{ libelle: 'Temps supplémentaire', precisions: '1/3' }] }] };
e.ar = e.etudiants.filter(x => x.ar.length);
const h = composer([e], ['registre']);
console.log(h.includes('×'), h.includes('marqués ×'), h.length);
process.exit(0);
