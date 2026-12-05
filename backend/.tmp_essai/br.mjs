const { composer, STYLES_EXAMENS } = await import('../src/lib/examens.js');
const { envelopperDocument } = await import('../src/lib/document.js');
const e = { annee: '2026-2027', session: 1, ue_num: 250, cours_code: '250.1', cours_nom: 'Techniques', date: '2027-01-12', heure: '09:00', heure_fin: '11:00', duree_min: 120, local: 'P2 523', professeurs: 'BRAHMI Samir', surveillants: '', copies_reserve: 3,
  etudiants: [{ nom: 'DUPONT Marie', matricule: '12345', ar: [] }, { nom: 'MARTIN Léa', matricule: '67890', ar: [{ libelle: 'Utilisation de feuilles de brouillon lors des évaluations' }, { libelle: 'Temps supplémentaire lors des évaluations', precisions: '1/3' }, { libelle: 'Questionnaire adapté (police aérée, interligne 1,5, recto seul)' }] }] };
e.ar = e.etudiants.filter(x => x.ar.length);
const fs = await import('fs');
fs.writeFileSync(process.argv[2], envelopperDocument({ html: composer([e], ['fiche','ar','registre','incident']), titre: 'Essai', styles: STYLES_EXAMENS, entete: { titre: 'Essai', sous: 'x' } }));
process.exit(0);
