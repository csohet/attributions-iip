// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/* LA SECTION DE DÉMONSTRATION (Charles, 4 décembre 2026 : le 7 décembre, Lucie 4 est présentée au cabinet de la ministre, sur la dev ;
   il faut une section FICTIVE, prête dans Organisation → Préparer l'année, sans aucune personne réelle).
   Réservée au développement (la route refuse ailleurs). Simulation d'abord : `sectionDemo({ ecrire: false })` rend ce qui serait
   écrit ; `ecrire: true` l'écrit dans une transaction. Idempotente : relancer remet la section à neuf (même UE, mêmes cours, même
   verre), sans rien doubler.
   Ce qu'elle écrit, et pourquoi là :
     · section DEMO ;
     · le référentiel de l'année (ue, cours, ue_section, ue_niveau_section = le schéma : bloc et quadrimestre), comme l'import d'un
       dossier pédagogique (ue_dp en rubriques « ## », le programme en « ### cours ») ;
     · les acquis (aa, codes AA9001.1…) et leurs points par cours pour l'année (aa_ponderation : 10 points par cours, la règle de
       2026-2027 et après ; le poids des cours vient des périodes, pas de cours_ponderation) ;
     · le verre de l'organisation 1 (organisation_ue → grille_cours → grille_activite) : chaque cours reçoit au moins ses périodes du
       dossier (enseignement + 4 p. d'évaluation), l'autonomie de l'UE est placée par une activité « sur l'autonomie »
       (grille_cours.autonomie_placee), chaque activité a son local (grille_activite_local + type_local_id, types de la section dans
       simu_type_local) — ce que lit GET /api/grille/croisement-locaux ;
     · la DUE de l'année, validée (table due) — le champ `due` de croisement-locaux ;
     · les nouveaux attendus du BE1 (simu_effectif, clé du bloc) et l'effectif saisi des UE de BE2 (clé « ue:N ») : la projection
       et la simulation en tirent groupes, périodes et ETP ;
     · (4 décembre 2026, Charles : « BE1 et BE2, des UE dépendantes, un stage, une épreuve intégrée ; un historique de réussite sur
       5 ans ») un BES de 120 ECTS en huit UE, ses prérequis légaux (ue_prerequis, section DEMO), l'épreuve intégrée cochée
       (ue_epreuve_integree), le référentiel des cinq années passées et, sur ces années, des étudiants FICTIFS et leurs résultats
       (ecrireHistorique). Aucune personne réelle ; aucune adresse de courriel. */
import db from '../db/index.js';

export const SECTION = 'DEMO';
export const LIBELLE = 'Brevet de l’enseignement supérieur de démonstration (BES, 120 ECTS)';
export const ANNEE_DEMO = '2027-2028';

// Le dossier fictif : un BES de 120 ECTS en deux blocs (Charles, 4 décembre 2026 : « BE1 et BE2, des UE dépendantes, un stage, une
// épreuve intégrée » ; « la 1 donne accès à la 2 en BE1, la 2 et la 3 donnent accès à la 4 »). per = périodes du cours (dossier) ;
// type = activité d'enseignement ; local = type de local ; prerequis = UE à réussir avant (prérequis légaux de la section).
const UES = [
  { num: 9001, nom: 'Anatomie et physiologie', bloc: 'BE1', quad: 'Q1', ects: 15, aut: 30, prerequis: [],
    finalites: "Permettre à l'étudiant de décrire l'organisation du corps humain et le fonctionnement de ses grands systèmes, en vue de comprendre les situations rencontrées dans la pratique professionnelle.",
    cours: [
      { nom: 'Anatomie générale', per: 60, ct_pp: 'CT', type: 'auditoire', local: 'Auditoire', points: ["Organisation générale du corps humain", "Système locomoteur", "Système nerveux"] },
      { nom: 'Physiologie', per: 56, ct_pp: 'CT', type: 'auditoire', local: 'Auditoire', points: ["Physiologie cardio-respiratoire", "Physiologie digestive et rénale", "Homéostasie"] },
      { nom: "Travaux pratiques d'anatomie", per: 40, ct_pp: 'PP', type: 'tp', local: 'Laboratoire de simulation', points: ["Lecture de modèles anatomiques", "Repérage de surface"] },
    ],
    acquis: ["Décrire l'organisation anatomique des grands systèmes du corps humain en utilisant la terminologie adéquate",
      "Expliquer le fonctionnement physiologique d'un système et ses mécanismes de régulation",
      "Identifier sur un modèle les structures anatomiques étudiées"] },
  { num: 9002, nom: 'Soins de base', bloc: 'BE1', quad: 'Q2', ects: 15, aut: 28, prerequis: [9001],
    finalites: "Permettre à l'étudiant de réaliser les soins de base en sécurité, en s'appuyant sur ses connaissances du corps humain.",
    cours: [
      { nom: 'Principes des soins', per: 48, ct_pp: 'CT', type: 'auditoire', local: 'Auditoire', points: ["Hygiène et prévention des infections", "Confort et mobilisation", "Surveillance des paramètres"] },
      { nom: 'Pratique des soins en laboratoire', per: 80, ct_pp: 'PP', type: 'tp', local: 'Laboratoire de simulation', points: ["Gestes de soins", "Mesure des paramètres vitaux", "Transmissions"] },
    ],
    acquis: ["Réaliser un soin de base en respectant les règles d'hygiène et de sécurité",
      "Mesurer et interpréter les paramètres vitaux d'un bénéficiaire",
      "Justifier ses gestes à l'aide des notions d'anatomie et de physiologie"] },
  { num: 9003, nom: 'Communication professionnelle', bloc: 'BE1', quad: 'Q1', ects: 15, aut: 30, prerequis: [],
    finalites: "Permettre à l'étudiant de communiquer de façon adaptée avec les bénéficiaires, leurs proches et l'équipe pluridisciplinaire.",
    cours: [
      { nom: 'Communication interpersonnelle', per: 60, ct_pp: 'CT', type: 'auditoire', local: 'Salle de classe', points: ["Écoute active", "Communication verbale et non verbale"] },
      { nom: 'Ateliers de communication', per: 56, ct_pp: 'PP', type: 'tp', local: 'Laboratoire de simulation', points: ["Mises en situation", "Transmissions orales et écrites"] },
    ],
    acquis: ["Adopter une communication adaptée à son interlocuteur et à la situation",
      "Transmettre une information professionnelle claire, complète et respectueuse du secret professionnel"] },
  { num: 9004, nom: "Stage d'observation", bloc: 'BE2', quad: 'Q1', ects: 20, aut: 0, prerequis: [9002, 9003],
    finalites: "Permettre à l'étudiant d'observer le fonctionnement d'un service et d'y réaliser, sous supervision, les soins de base.",
    cours: [
      { nom: "Stage d'observation", per: 160, ct_pp: 'PP', type: 'stage', local: 'Lieu de stage (extérieur)', stage: true, points: ["Observation du service", "Soins de base supervisés", "Journal de bord"] },
      { nom: 'Séminaire de retour de stage', per: 24, ct_pp: 'PP', type: 'tp', local: 'Salle de classe', points: ["Analyse des observations", "Rapport de stage"] },
    ],
    acquis: ["Décrire l'organisation d'un service et le rôle des professionnels qui y travaillent",
      "Réaliser sous supervision les soins de base dans une situation réelle",
      "Analyser ses observations de terrain à l'aide des notions vues en cours"] },
  { num: 9005, nom: 'Pathologie', bloc: 'BE1', quad: 'Q2', ects: 15, aut: 30, prerequis: [9001],
    finalites: "Permettre à l'étudiant de reconnaître les principales pathologies et leurs conséquences sur la prise en charge.",
    cours: [
      { nom: 'Pathologie générale', per: 64, ct_pp: 'CT', type: 'auditoire', local: 'Auditoire', points: ["Mécanismes de la maladie", "Pathologies cardio-respiratoires", "Pathologies chroniques"] },
      { nom: 'Pharmacologie', per: 40, ct_pp: 'CT', type: 'auditoire', local: 'Auditoire', points: ["Classes de médicaments", "Effets indésirables et surveillance"] },
      { nom: 'Études de cas', per: 32, ct_pp: 'PP', type: 'tp', local: 'Salle de classe', points: ["Analyse de situations cliniques"] },
    ],
    acquis: ["Expliquer les mécanismes des principales pathologies",
      "Identifier les effets attendus et indésirables d'un traitement",
      "Adapter une prise en charge à la pathologie d'un bénéficiaire"] },
  { num: 9006, nom: 'Méthodologie de la recherche', bloc: 'BE2', quad: 'Q1', ects: 15, aut: 30, prerequis: [],
    finalites: "Permettre à l'étudiant de rechercher, d'analyser et d'exploiter des sources fiables et de produire un écrit structuré.",
    cours: [
      { nom: 'Recherche documentaire', per: 48, ct_pp: 'CT', type: 'tp', local: 'Salle de classe', points: ["Rechercher et évaluer une source", "Citer ses sources"] },
      { nom: 'Écrit scientifique', per: 56, ct_pp: 'CT', type: 'auditoire', local: 'Salle de classe', points: ["Structurer un écrit", "Présenter des données"] },
    ],
    acquis: ["Rechercher, sélectionner et citer des sources pertinentes et fiables",
      "Rédiger un écrit structuré respectant les règles de présentation et de citation"] },
  { num: 9007, nom: "Stage d'intégration", bloc: 'BE2', quad: 'Q2', ects: 15, aut: 0, prerequis: [9004, 9005],
    finalites: "Permettre à l'étudiant d'assurer, avec une autonomie croissante, la prise en charge globale d'un bénéficiaire.",
    cours: [
      { nom: "Stage d'intégration", per: 160, ct_pp: 'PP', type: 'stage', local: 'Lieu de stage (extérieur)', stage: true, points: ["Prise en charge globale", "Travail en équipe", "Portfolio"] },
      { nom: 'Supervision de stage', per: 24, ct_pp: 'PP', type: 'tp', local: 'Salle de classe', points: ["Analyse réflexive de la pratique"] },
    ],
    acquis: ["Assurer la prise en charge globale d'un bénéficiaire avec une autonomie croissante",
      "Collaborer avec l'équipe pluridisciplinaire",
      "Analyser sa pratique et proposer des pistes d'amélioration"] },
  { num: 9008, nom: 'Épreuve intégrée', bloc: 'BE2', quad: 'Q2', ects: 10, aut: 0, ei: true, prerequis: [9001, 9002, 9003, 9004, 9005, 9006, 9007],
    finalites: "Vérifier que l'étudiant a intégré les acquis de la section, au travers d'un travail personnel défendu devant un jury.",
    cours: [
      { nom: "Épreuve intégrée de la section", per: 40, ct_pp: 'PP', type: 'tp', local: 'Salle de classe', ei: true, points: ["Travail de fin d'études", "Défense devant le jury"] },
    ],
    acquis: ["Mobiliser de manière intégrée les acquis de la section dans une situation professionnelle",
      "Présenter et défendre son travail devant un jury"] },
];
// Types de locaux de la section et leur capacité (la taille des groupes en découle).
const LOCAUX = [['Auditoire', 120], ['Salle de classe', 30], ['Laboratoire de simulation', 16], ['Lieu de stage (extérieur)', 12]];
const NOUVEAUX_BE1 = 60;
// L'effectif attendu des UE de BE2 (clé « ue:N » de simu_effectif).
const EFFECTIF_BE2 = { 9004: 46, 9006: 46, 9007: 42, 9008: 38 };
/** Les dates d'organisation d'une année « 2027-2028 » : Q1 de fin septembre à fin janvier, Q2 de février à fin juin. */
const datesDe = an => { const y = Number(String(an).slice(0, 4)); return { Q1: [`${y}-09-20`, `${y + 1}-01-29`], Q2: [`${y + 1}-02-07`, `${y + 1}-06-24`] }; };
const PERIODES_EVALUATION = 4;
// Les promotions qui entrent en BE1, de la plus ancienne à la plus récente (l'historique en prend autant qu'il y a d'années passées).
const COHORTES = [38, 44, 47, 52, 56];
const MATRICULE = 'DEMO-';

const colonnes = t => { try { return db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name); } catch { return []; } };
const tableExiste = t => colonnes(t).length > 0;

/** Les types d'activité globaux de l'école, lus et non supposés. */
function typesActivite() {
  const globaux = db.prepare('SELECT id, libelle, role FROM activite_type WHERE section IS NULL AND ue_num IS NULL ORDER BY ordre, id').all();
  const par = re => globaux.find(t => re.test(t.libelle || ''))?.id ?? null;
  const premier = globaux.find(t => t.role !== 'evaluation')?.id ?? null;
  return {
    auditoire: par(/auditoire/i) ?? par(/^th[ée]orie/i) ?? premier,
    tp: par(/travaux pratiques/i) ?? par(/^exercices/i) ?? premier,
    stage: par(/^stage/i) ?? premier,
    evaluation: globaux.find(t => t.role === 'evaluation')?.id ?? par(/visite des copies/i) ?? null,
  };
}

/** Le dossier pédagogique en rubriques, comme l'import (lib/texteDossier.js). */
function dossier(u) {
  const prog = u.cours.map(c => `### ${c.nom}\n${c.points.map(p => `- ${p}`).join('\n')}`).join('\n');
  return [`## Finalités\n${u.finalites}`, `## Capacités préalables\nCelles du titre d'accès à la section.`,
    `## Acquis d'apprentissage\nPour atteindre le seuil de réussite, l'étudiant sera capable de :\n${u.acquis.map(a => `- ${a}`).join('\n')}`,
    `## Degré de maîtrise\nPour la détermination du degré de maîtrise, il sera tenu compte de la précision du vocabulaire, de la cohérence et du degré d'autonomie.`,
    `## Programme\n${prog}`, `## Constitution des groupes\nSelon la capacité des locaux.`,
  ].join('\n\n');
}

/** 10 points par cours, par pas de 0,5, répartis entre les acquis que le cours évalue (ici : tous ceux de l'UE). */
function points(n) {
  const base = Math.floor((10 / n) * 2) / 2;
  const t = Array(n).fill(base);
  let reste = Math.round((10 - base * n) * 2);
  for (let i = 0; reste > 0; i = (i + 1) % n, reste--) t[i] += 0.5;
  return t;
}

/* L'HISTORIQUE DE LA SECTION (Charles, 4 décembre 2026 : « un historique de réussite, sur 5 ans par exemple »). Des étudiants FICTIFS
   (section de rattachement DEMO, sans adresse de courriel : aucun envoi ne peut partir vers eux) et leurs inscriptions, année par année,
   tirées au sort avec une graine fixe — relancer redonne le même historique. Les règles suivies : une promotion entre chaque année en BE1 ;
   une UE ne se prend que si ses prérequis sont réussis à un quadrimestre antérieur ; le BE2 s'ouvre à partir de la deuxième année ; une UE
   échouée se reprend l'année suivante ; les abandons sont plus fréquents après des échecs ; l'épreuve intégrée réussie, c'est le diplôme.
   L'année en cours (la dernière avant celle de la démonstration) n'a de décision qu'au premier quadrimestre. Ce que les statistiques de
   délibération, la population et la projection des effectifs lisent : etudiant_inscription (resultat, points). */
const NOMS_DEMO = ['MARTIN', 'DUBOIS', 'LAMBERT', 'PEETERS', 'JANSSENS', 'MAES', 'WILLEMS', 'CLAEYS', 'GOOSSENS', 'WOUTERS', 'DUPONT',
  'LEROY', 'MOREAU', 'SIMON', 'LAURENT', 'LEFEBVRE', 'MICHEL', 'DAVID', 'BERTRAND', 'ROUX', 'VINCENT', 'FOURNIER', 'GIRARD', 'MERCIER',
  'RENARD', 'HUBERT', 'LECLERCQ', 'GILLET', 'COLLIN', 'THIRY', 'EVRARD', 'PONCELET', 'DELVAUX', 'HALLET', 'PIRARD', 'LECOMTE', 'NGUYEN',
  'DIALLO', 'BENALI', 'EL AMRANI', 'KABONGO', 'MUKENDI', 'YILMAZ', 'POPESCU', 'ROSSI', 'GARCIA', 'MARTINEZ', 'NOWAK', 'SANTOS', 'HAMDI'];
const PRENOMS_DEMO = { F: ['Marie', 'Julie', 'Sarah', 'Laura', 'Camille', 'Manon', 'Inès', 'Fatima', 'Aïcha', 'Léa', 'Chloé', 'Emma',
  'Sophie', 'Nadia', 'Amina', 'Élodie', 'Charlotte', 'Yasmine', 'Lucie', 'Pauline'], M: ['Thomas', 'Nicolas', 'Mehdi', 'Youssef',
  'Antoine', 'Maxime', 'Lucas', 'Hugo', 'Karim', 'Samuel', 'Julien', 'Arnaud', 'Ibrahim', 'Kevin', 'Simon', 'Louis'] };
const COMMUNES_DEMO = [['1070', 'Anderlecht'], ['1000', 'Bruxelles'], ['1080', 'Molenbeek-Saint-Jean'], ['1190', 'Forest'], ['1030', 'Schaerbeek'],
  ['1060', 'Saint-Gilles'], ['1050', 'Ixelles'], ['1180', 'Uccle'], ['1700', 'Dilbeek'], ['1600', 'Sint-Pieters-Leeuw'], ['1420', "Braine-l'Alleud"],
  ['1480', 'Tubize'], ['1300', 'Wavre'], ['7000', 'Mons'], ['6000', 'Charleroi']];
// L'UE délibérée EN DIRECT le 7 décembre : ses notes sont encodées pour l'année en cours, sa séance est ouverte, aucune décision.
export const UE_EN_DIRECT = 9001;
const DATE_EN_DIRECT = '2026-12-07';
const REUSSITE = { 9001: 0.72, 9002: 0.8, 9003: 0.86, 9004: 0.9, 9005: 0.76, 9006: 0.84, 9007: 0.9, 9008: 0.86 };

function graine(n) { return () => { n |= 0; n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Retire les étudiants fictifs de la section (ceux qui n'ont d'inscription qu'aux UE de démonstration) et leurs inscriptions. */
function viderHistorique() {
  const nums = UES.map(u => u.num); const ph = nums.map(() => '?').join(',');
  const ids = db.prepare(`SELECT e.id FROM etudiant e WHERE e.section_rattachement = ?
    AND NOT EXISTS (SELECT 1 FROM etudiant_inscription i WHERE i.etudiant_id = e.id AND i.ue_num NOT IN (${ph}))`).all(SECTION, ...nums).map(e => e.id);
  // Les séances d'abord : une note d'une séance close ne s'efface pas (garde des notes).
  for (const t of ['deliberation_resultat', 'deliberation_seance']) try { db.prepare(`DELETE FROM ${t} WHERE ue_num IN (${ph})`).run(...nums); } catch { /* table absente */ }
  for (const id of ids) {
    try { db.prepare('DELETE FROM etudiant_note_detail WHERE etudiant_id = ?').run(id); } catch { /* */ }
    db.prepare('DELETE FROM etudiant_inscription WHERE etudiant_id = ?').run(id);
    db.prepare('DELETE FROM etudiant WHERE id = ?').run(id);
  }
  return ids.length;
}

function ecrireHistorique(passees, annee) {
  const retires = viderHistorique();
  if (!passees.length) return { retires, etudiants: 0, inscriptions: 0, diplomes: 0, parAnnee: [] };
  const alea = graine(20261207);
  const pioche = t => t[Math.floor(alea() * t.length)];
  const colE = colonnes('etudiant');
  const ordre = [['BE1', 'Q1'], ['BE1', 'Q2'], ['BE2', 'Q1'], ['BE2', 'Q2']];
  const rang = u => ordre.findIndex(([b, q]) => b === u.bloc && q === u.quad);
  const parRang = [...UES].sort((a, b) => rang(a) - rang(b) || a.num - b.num);
  const cohortes = COHORTES.slice(-passees.length);
  const etudiants = []; let inscriptions = 0, diplomes = 0, n = 0, nbNotes = 0;
  const decisions = [];
  /* Les notes par acquis, sur 20, clé « s1|cours|AA » (la clé que lisent la délibération, Mes cours et les pièces) : réussie, chaque
     acquis à 10 au moins ; échouée, un acquis au moins sous 10 (pas de compensation : la moyenne peut dépasser 10). Rend la note d'unité. */
  const insNote = db.prepare(`INSERT INTO etudiant_note_detail (etudiant_id, annee_scolaire, ue_num, type, code, points, va, cours_code, non_evalue)
    VALUES (?,?,?,'aa',?,?,0,?,0)`);
  const demi = x => Math.round(x * 2) / 2;
  function ecrireNotes(etu, an, u, reussit) {
    const codes = u.acquis.map((_, i) => `AA${u.num}.${i + 1}`);
    const cases = u.cours.flatMap((c, i) => codes.map(aa => ({ cours: `${u.num}.${i + 1}`, aa })));
    // L'acquis échoué l'est dans TOUS les cours qui l'évaluent : Lucie consolide un acquis sur ses cours, un échec isolé serait compensé.
    const echec = reussit ? null : codes[Math.floor(alea() * codes.length)];
    const proche = !reussit && alea() < 0.3; // un échec de peu : le cas où le Conseil peut accorder une faveur
    let somme = 0;
    cases.forEach(c => {
      const v = c.aa === echec ? (proche ? demi(8.5 + alea()) : demi(4 + alea() * 5)) : demi(10.5 + alea() * 7);
      insNote.run(etu, an, u.num, `s1|${c.cours}|${c.aa}`, Math.min(20, v), c.cours); nbNotes++; somme += Math.min(20, v);
    });
    return Math.round(somme / cases.length);
  }
  const parAnnee = [];
  const insIns = db.prepare(`INSERT INTO etudiant_inscription (etudiant_id, annee_scolaire, ue_num, statut, resultat, points${colonnes('etudiant_inscription').includes('date_inscription') ? ', date_inscription' : ''})
    VALUES (?,?,?,'inscrit',?,?${colonnes('etudiant_inscription').includes('date_inscription') ? ',?' : ''})`);
  passees.forEach((an, k) => {
    const y = Number(an.slice(0, 4)); const enCours = k === passees.length - 1;
    // La promotion de l'année.
    for (let i = 0; i < cohortes[k]; i++) {
      const sexe = alea() < 0.68 ? 'F' : 'M'; const [cp, localite] = pioche(COMMUNES_DEMO);
      const age = 19 + Math.floor(alea() * alea() * 24);
      const champs = { nom: pioche(NOMS_DEMO), prenom: pioche(PRENOMS_DEMO[sexe]),
        date_naissance: `${y - age}-${String(1 + Math.floor(alea() * 12)).padStart(2, '0')}-${String(1 + Math.floor(alea() * 28)).padStart(2, '0')}`,
        id_ecampus: `${MATRICULE}${y}-${String(++n).padStart(3, '0')}`, cp, localite, actif: 1 };
      if (colE.includes('sexe')) champs.sexe = sexe;
      if (colE.includes('titre')) champs.titre = sexe === 'F' ? 'Madame' : 'Monsieur';
      if (colE.includes('section_rattachement')) champs.section_rattachement = SECTION;
      if (colE.includes('nationalite')) champs.nationalite = alea() < 0.78 ? 'Belge' : pioche(['Française', 'Marocaine', 'Congolaise (RDC)', 'Roumaine', 'Italienne']);
      const kE = Object.keys(champs);
      const id = Number(db.prepare(`INSERT INTO etudiant (${kE.join(', ')}) VALUES (${kE.map(() => '?').join(', ')})`).run(...kE.map(c => champs[c])).lastInsertRowid);
      etudiants.push({ id, entree: k, reussies: new Set(), quand: new Map(), actif: true });
    }
    const bilan = { annee: an, inscrits: 0, decisions: 0, reussies: 0, diplomes: 0, abandons: 0 };
    for (const e of etudiants.filter(x => x.actif)) {
      const reussiesAvant = new Set(e.reussies); let echecs = 0; let inscrit = false;
      for (const u of parRang) {
        if (e.reussies.has(u.num)) continue;
        if (u.bloc === 'BE2' && e.entree === k) continue; // le BE2 s'ouvre à partir de la deuxième année
        // Les prérequis : réussis une année antérieure, ou ce même année au premier quadrimestre pour une UE du second. Seule l'épreuve
        // intégrée accepte un prérequis du même quadrimestre (elle se présente à la fin, après le stage), décidé ou, l'année en cours, à venir.
        const ok = u.prerequis.every(p => {
          const q = e.quand.get(p);
          if (q && (q.annee < k || (q.quad === 'Q1' && u.quad === 'Q2'))) return true;
          // L'année en cours n'a encore rien délibéré : le PAE de septembre compte une UE du Q1 suivie cette année pour celle du Q2.
          if (enCours && e.prisCetteAnnee?.has(p) && UES.find(x => x.num === p).quad === 'Q1' && u.quad === 'Q2') return true;
          return !!u.ei && e.prisCetteAnnee?.has(p) && UES.find(x => x.num === p).quad === u.quad && (q || enCours);
        });
        if (!ok) continue;
        inscrit = true; (e.prisCetteAnnee ||= new Set()).add(u.num);
        let resultat = null, points = null;
        const decide = !enCours;
        const enDirect = enCours && u.num === UE_EN_DIRECT;
        if (decide || enDirect) {
          const p = (REUSSITE[u.num] || 0.8) - (reussiesAvant.size === 0 && e.entree < k ? 0.08 : 0);
          const reussit = alea() < p;
          points = ecrireNotes(e.id, an, u, reussit);
          if (decide) {
            if (reussit) { resultat = 'reussi'; e.reussies.add(u.num); e.quand.set(u.num, { annee: k, quad: u.quad }); }
            else { resultat = 'refuse'; echecs++; }
            bilan.decisions++; if (resultat === 'reussi') bilan.reussies++;
            decisions.push({ etudiant: e.id, annee: an, ue: u.num, quad: u.quad, resultat, points });
          } else points = null; // en direct : la note d'unité se calcule à la délibération
        }
        insIns.run(...[e.id, an, u.num, resultat, points, ...(colonnes('etudiant_inscription').includes('date_inscription') ? [`${y}-09-15`] : [])]);
        inscriptions++;
      }
      e.prisCetteAnnee = null;
      if (inscrit) bilan.inscrits++;
      if (e.reussies.has(9008)) { e.actif = false; diplomes++; bilan.diplomes++; continue; }
      if (enCours) continue;
      if (!inscrit || alea() < (echecs >= 2 ? 0.45 : echecs === 1 ? 0.15 : 0.06)) { e.actif = false; bilan.abandons++; }
    }
    parAnnee.push(bilan);
  });
  // Les séances : closes et publiées pour les années délibérées (une par UE et par année, toute l'unité), ouverte pour l'UE en direct.
  const seances = new Map();
  const colS = colonnes('deliberation_seance');
  const seance = (an, ue, quad, close) => {
    const cle = `${an}|${ue}`; if (seances.has(cle)) return;
    const y = Number(an.slice(0, 4));
    const date = close ? (quad === 'Q1' ? `${y + 1}-02-05` : `${y + 1}-06-30`) : DATE_EN_DIRECT;
    const ch = { ue_num: ue, annee_scolaire: an, session: 1, num_organisation: 0, date_seance: date, cloturee: close ? 1 : 0, maj_par: 'Démonstration' };
    if (colS.includes('publie_le') && close) ch.publie_le = date;
    if (colS.includes('heure_seance')) ch.heure_seance = close ? '16:00' : '10:00';
    const kS = Object.keys(ch).filter(c => colS.includes(c));
    seances.set(cle, db.prepare(`INSERT INTO deliberation_seance (${kS.join(', ')}) VALUES (${kS.map(() => '?').join(', ')})`).run(...kS.map(c => ch[c])).lastInsertRowid);
  };
  if (colS.length) {
    const colR = colonnes('deliberation_resultat');
    const insR = colR.length ? db.prepare(`INSERT INTO deliberation_resultat (etudiant_id, annee_scolaire, ue_num, session, resultat, points, decide_le, decide_par)
      VALUES (?,?,?,1,?,?,?, 'Démonstration')`) : null;
    for (const x of decisions) {
      seance(x.annee, x.ue, x.quad, true);
      if (insR) { const y = Number(x.annee.slice(0, 4)); insR.run(x.etudiant, x.annee, x.ue, x.resultat, x.points, x.quad === 'Q1' ? `${y + 1}-02-05` : `${y + 1}-06-30`); }
    }
    const enCours = passees[passees.length - 1];
    if (db.prepare('SELECT 1 FROM etudiant_inscription WHERE annee_scolaire = ? AND ue_num = ? LIMIT 1').get(enCours, UE_EN_DIRECT)) seance(enCours, UE_EN_DIRECT, 'Q1', false);
  }
  return { retires, etudiants: etudiants.length, inscriptions, diplomes, parAnnee, notes: nbNotes, seances: seances.size };
}

/** Ce qui serait écrit (lecture seule) ou l'écriture elle-même. */
export function sectionDemo({ ecrire = false, annee = ANNEE_DEMO, qui = 'Démonstration' } = {}) {
  const refus = [];
  if (!db.prepare('SELECT 1 FROM annee_scolaire WHERE code = ?').get(annee)) refus.push(`L'année ${annee} n'existe pas : l'ouvrir d'abord (Configuration → Années).`);
  // Les années passées de l'historique : les cinq qui précèdent, parmi celles que l'école a ouvertes.
  const passees = db.prepare('SELECT code FROM annee_scolaire WHERE code < ? ORDER BY code DESC LIMIT 5').all(annee).map(a => a.code).reverse();
  const nums = UES.map(u => u.num);
  const ailleurs = db.prepare(`SELECT ue_num, annee_scolaire, section FROM ue WHERE ue_num IN (${nums.map(() => '?').join(',')})
    AND COALESCE(section, '') <> ?`).all(...nums, SECTION);
  for (const a of ailleurs) refus.push(`L'UE ${a.ue_num} existe déjà en ${a.annee_scolaire} (section ${a.section || '—'}) : la démonstration ne l'écrase pas.`);
  const aaAilleurs = db.prepare(`SELECT aa_code, ue_num FROM aa WHERE aa_code LIKE 'AA900_.%' AND ue_num NOT IN (${nums.map(() => '?').join(',')})`).all(...nums);
  for (const a of aaAilleurs) refus.push(`L'acquis ${a.aa_code} appartient à l'UE ${a.ue_num}.`);
  for (const t of ['organisation_ue', 'grille_cours', 'grille_activite', 'grille_activite_local', 'simu_type_local', 'simu_effectif', 'due', 'aa_ponderation', 'ue_niveau_section'])
    if (!tableExiste(t)) refus.push(`Table ${t} absente : base trop ancienne.`);
  const act = typesActivite();
  if (!act.auditoire) refus.push("Aucun type d'activité global : rien à poser dans le verre.");

  const sectionExiste = !!db.prepare('SELECT 1 FROM section WHERE code = ?').get(SECTION);
  const nbCours = UES.reduce((t, u) => t + u.cours.length, 0);
  const nbActivites = UES.reduce((t, u) => t + u.cours.reduce((s, c) => s + (c.stage || c.per <= PERIODES_EVALUATION || !act.evaluation ? 1 : 2), 0) + (u.aut ? 1 : 0), 0);
  const resume = {
    annee, section: { code: SECTION, libelle: LIBELLE, existe: sectionExiste },
    ues: UES.map(u => ({ ue_num: u.num, nom: u.nom, bloc: u.bloc, quad: u.quad, ects: u.ects,
      periodes_cours: u.cours.reduce((t, c) => t + c.per, 0), autonomie: u.aut, cours: u.cours.length, acquis: u.acquis.length })),
    cours: nbCours, acquis: UES.reduce((t, u) => t + u.acquis.length, 0), activites: nbActivites,
    locaux: LOCAUX.map(([libelle, capacite]) => ({ libelle, capacite })),
    effectifs: { BE1: NOUVEAUX_BE1, ...Object.fromEntries(Object.entries(EFFECTIF_BE2).map(([k, v]) => [`ue:${k}`, v])) },
    prerequis: UES.flatMap(u => u.prerequis.map(pr => `${pr} → ${u.num}`)),
    passees,
    due: 'validée', refus,
  };
  if (!ecrire || refus.length) return { ok: !refus.length, ecrit: false, ...resume };

  const maintenant = new Date().toISOString().slice(0, 19).replace('T', ' ');
  let historique = null;
  db.transaction(() => {
    // 1. La section.
    const colSec = colonnes('section');
    if (sectionExiste) db.prepare('UPDATE section SET libelle = ? WHERE code = ?').run(LIBELLE, SECTION);
    else db.prepare(`INSERT INTO section (code, libelle, niveau, type_horaire${colSec.includes('type_enseignement') ? ', type_enseignement' : ''})
      VALUES (?, ?, 'Bachelier', 'Jour'${colSec.includes('type_enseignement') ? ", 'Enseignement supérieur de type court'" : ''})`).run(SECTION, LIBELLE);
    try { db.prepare('DELETE FROM section_masquee WHERE section = ? AND annee_scolaire = ?').run(SECTION, annee); } catch { /* table absente */ }
    try { db.prepare('DELETE FROM simu_bloc WHERE section = ? AND annee_scolaire = ?').run(SECTION, annee); } catch { /* table absente */ }

    // 2. Les types de locaux de la section (repris par libellé, les autres retirés : seules les activités DEMO les portent).
    const idsLocaux = {};
    LOCAUX.forEach(([lib, cap], i) => {
      const t = db.prepare('SELECT id FROM simu_type_local WHERE section = ? AND libelle = ?').get(SECTION, lib);
      if (t) { db.prepare('UPDATE simu_type_local SET capacite = ?, ordre = ? WHERE id = ?').run(cap, i, t.id); idsLocaux[lib] = t.id; }
      else idsLocaux[lib] = Number(db.prepare('INSERT INTO simu_type_local (section, libelle, capacite, ordre) VALUES (?,?,?,?)').run(SECTION, lib, cap, i).lastInsertRowid);
    });

    // 3. Le verre d'avant se vide (organisations DEMO de l'année gardées, leurs cours et activités refaits).
    const orgs = db.prepare('SELECT id FROM organisation_ue WHERE section = ? AND annee_scolaire = ?').all(SECTION, annee).map(o => o.id);
    for (const o of orgs) {
      const gcs = db.prepare('SELECT id FROM grille_cours WHERE organisation_id = ?').all(o).map(g => g.id);
      for (const g of gcs) {
        const acts = db.prepare('SELECT id FROM grille_activite WHERE grille_cours_id = ?').all(g).map(a => a.id);
        for (const a of acts) {
          db.prepare('DELETE FROM grille_activite_local WHERE grille_activite_id = ?').run(a);
          try { db.prepare('DELETE FROM grille_activite_materiel WHERE grille_activite_id = ?').run(a); } catch { /* */ }
        }
        db.prepare('DELETE FROM grille_activite WHERE grille_cours_id = ?').run(g);
      }
      db.prepare('DELETE FROM grille_cours WHERE organisation_id = ?').run(o);
    }
    const garder = new Set(Object.values(idsLocaux));
    for (const t of db.prepare('SELECT id FROM simu_type_local WHERE section = ?').all(SECTION)) if (!garder.has(t.id)) {
      db.prepare('DELETE FROM grille_activite_local WHERE type_local_id = ?').run(t.id);
      db.prepare('DELETE FROM simu_type_local WHERE id = ?').run(t.id);
    }
    // Le référentiel de chaque année : les années passées (pour l'historique) et l'année de la démonstration (avec verre et DUE).
    for (const an of [...passees, annee]) {
      const verre = an === annee;
      const ph = nums.map(() => '?').join(',');
      db.prepare(`DELETE FROM aa_ponderation WHERE annee_scolaire = ? AND ue_num IN (${ph})`).run(an, ...nums);
      try { db.prepare(`DELETE FROM cours_ponderation WHERE annee_scolaire = ? AND ue_num IN (${ph})`).run(an, ...nums); } catch { /* */ }
      // Un cours retiré du dossier fictif d'une version à l'autre ne traîne pas.
      const codesVoulus = new Set(UES.flatMap(u => u.cours.map((_, i) => `${u.num}.${i + 1}`)));
      for (const c of db.prepare(`SELECT cours_code FROM cours WHERE annee_scolaire = ? AND ue_num IN (${ph})`).all(an, ...nums))
        if (!codesVoulus.has(c.cours_code)) db.prepare('DELETE FROM cours WHERE cours_code = ? AND annee_scolaire = ?').run(c.cours_code, an);

      const colUE = colonnes('ue'), colCours = colonnes('cours'), colDue = colonnes('due'), colOrg = colonnes('organisation_ue');
      for (const u of UES) {
        const perCours = u.cours.reduce((t, c) => t + c.per, 0);
        const codesAA = u.acquis.map((_, i) => `AA${u.num}.${i + 1}`);
        // 4. L'UE de l'année (référentiel), son rattachement et sa place au schéma.
        const champsUE = { ue_nom: u.nom, section: SECTION, ue_niv: u.bloc, ue_niveau: 'SUP', ue_quad: u.quad, ects: u.ects, ue_aut: u.aut,
          ue_per_cours: perCours, ue_per_etudiants: perCours + u.aut, ue_tot_prf: perCours + u.aut };
        if (colUE.includes('is_epreuve_integree')) champsUE.is_epreuve_integree = u.ei ? 1 : 0;
        if (colUE.includes('ue_dp')) champsUE.ue_dp = dossier(u);
        if (colUE.includes('ue_dp_origine')) champsUE.ue_dp_origine = champsUE.ue_dp;
        const kUE = Object.keys(champsUE);
        db.prepare(`INSERT INTO ue (ue_num, annee_scolaire, ${kUE.join(', ')}) VALUES (@ue_num, @annee, ${kUE.map(k => '@' + k).join(', ')})
          ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET ${kUE.map(k => `${k} = excluded.${k}`).join(', ')}`).run({ ue_num: u.num, annee: an, ...champsUE });
        db.prepare('INSERT OR IGNORE INTO ue_section (ue_num, section_code, annee_scolaire) VALUES (?,?,?)').run(u.num, SECTION, an);
        db.prepare(`INSERT INTO ue_niveau_section (section, annee_scolaire, ue_num, niveau, quadri) VALUES (?,?,?,?,?)
          ON CONFLICT(section, annee_scolaire, ue_num) DO UPDATE SET niveau = excluded.niveau, quadri = excluded.quadri`).run(SECTION, an, u.num, u.bloc, u.quad);

        if (u.ei && tableExiste('ue_epreuve_integree')) db.prepare(`INSERT INTO ue_epreuve_integree (ue_num, annee_scolaire, actif, maj_par) VALUES (?,?,1,?)
          ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET actif = 1`).run(u.num, an, qui);
        // 5. Les acquis (sans année) et leurs points par cours pour l'année.
        u.acquis.forEach((txt, i) => db.prepare(`INSERT INTO aa (aa_code, aa_num, ue_num, cours_code, description) VALUES (?,?,?,NULL,?)
          ON CONFLICT(aa_code) DO UPDATE SET aa_num = excluded.aa_num, ue_num = excluded.ue_num, description = excluded.description`).run(codesAA[i], i + 1, u.num, txt));

        // 6. L'organisation 1, ses dates, et le verre de chaque cours.
        const [debut, fin] = datesDe(an)[u.quad] || datesDe(an).Q1;
        db.prepare(`INSERT INTO organisation_ue (ue_num, section, annee_scolaire, num_organisation) VALUES (?,?,?,1)
          ON CONFLICT(ue_num, section, annee_scolaire, num_organisation) DO NOTHING`).run(u.num, SECTION, an);
        const org = db.prepare('SELECT id FROM organisation_ue WHERE ue_num = ? AND section = ? AND annee_scolaire = ? AND num_organisation = 1').get(u.num, SECTION, an);
        if (colOrg.includes('date_debut')) db.prepare('UPDATE organisation_ue SET date_debut = ?, date_fin = ? WHERE id = ?').run(debut, fin, org.id);

        const pts = points(u.acquis.length);
        u.cours.forEach((c, i) => {
          const code = `${u.num}.${i + 1}`;
          const champsC = { cours_num: i + 1, cours_nom: c.nom, ct_pp: c.ct_pp, section: SECTION, ue_num: u.num, quadrimestre_cours: u.quad,
            cours_per: c.per, cours_total: c.per, ue_autonomie: u.aut, ue_per_total: perCours + u.aut, ue_niveau: 'SUP', enc_cours: c.stage ? 'Encadrement' : 'Cours' };
          if (colCours.includes('is_stage')) champsC.is_stage = c.stage ? 1 : 0;
          if (colCours.includes('cours_autonomie')) champsC.cours_autonomie = i === 0 ? u.aut : 0;
          if (colCours.includes('plafond_groupe')) champsC.plafond_groupe = null;
          if (colCours.includes('is_epreuve_integree')) champsC.is_epreuve_integree = c.ei ? 1 : 0;
          const kC = Object.keys(champsC);
          db.prepare(`INSERT INTO cours (cours_code, annee_scolaire, ${kC.join(', ')}) VALUES (@code, @annee, ${kC.map(k => '@' + k).join(', ')})
            ON CONFLICT(cours_code, annee_scolaire) DO UPDATE SET ${kC.map(k => `${k} = excluded.${k}`).join(', ')}`).run({ code, annee: an, ...champsC });
          codesAA.forEach((aa, j) => db.prepare('INSERT INTO aa_ponderation (annee_scolaire, ue_num, cours_code, aa_code, poids) VALUES (?,?,?,?,?)')
            .run(an, u.num, code, aa, pts[j]));

          if (!verre) return; // les années passées : le référentiel seul, pas de verre.
          // Le verre : enseignement + 4 p. d'évaluation (la structure par défaut), un local pour chacune ; l'autonomie de l'UE sur le premier cours.
          const gc = Number(db.prepare(`INSERT INTO grille_cours (organisation_id, cours_code, autonomie_placee${colonnes('grille_cours').includes('evaluation_mode') ? ', evaluation_mode' : ''})
            VALUES (?,?,?${colonnes('grille_cours').includes('evaluation_mode') ? ", 'examen'" : ''})`).run(org.id, code, i === 0 ? u.aut : 0).lastInsertRowid);
          const local = idsLocaux[c.local];
          const lignes = [];
          const typeEns = act[c.type] ?? act.auditoire;
          if (c.stage || c.per <= PERIODES_EVALUATION || !act.evaluation) lignes.push({ type: typeEns, per: c.per, nature: 'enseignement', local });
          else {
            lignes.push({ type: typeEns, per: c.per - PERIODES_EVALUATION, nature: 'enseignement', local });
            lignes.push({ type: act.evaluation, per: PERIODES_EVALUATION, nature: 'evaluation', local: c.local === 'Laboratoire de simulation' ? local : idsLocaux['Salle de classe'] });
          }
          if (i === 0 && u.aut) lignes.push({ type: act.tp ?? typeEns, per: u.aut, nature: 'enseignement', local: idsLocaux['Salle de classe'], autonomie: 1 });
          lignes.forEach((l, k) => {
            const id = Number(db.prepare(`INSERT INTO grille_activite (grille_cours_id, activite_id, periodes, vu_etudiant, ordre, groupes, nature, type_local_id, autonomie)
              VALUES (?,?,?,1,?,1,?,?,?)`).run(gc, l.type, l.per, k, l.nature, l.local, l.autonomie ? 1 : 0).lastInsertRowid);
            db.prepare('INSERT OR IGNORE INTO grille_activite_local (grille_activite_id, type_local_id) VALUES (?,?)').run(id, l.local);
          });
        });

        // La DUE se pose chaque année (une délibération sur une DUE non validée le signale) ; le verre, seulement l'année de la démonstration.
        // 7. La DUE de l'année, validée.
        const evaluation = Object.fromEntries(u.cours.map((c, i) => [`${u.num}.${i + 1}`,
          c.stage ? { s1: { travail: true }, s2: { travail: true } } : c.ct_pp === 'PP' ? { s1: { pratique: true }, s2: { pratique: true } } : { s1: { ecrit: true }, s2: { oral: true } }]));
        const contenu = JSON.stringify({ bloc: u.bloc.replace(/^B[AE]/, ''), responsable: 'Équipe pédagogique de démonstration', finalites: u.finalites,
          evaluation, demonstration: true });
        const champsD = { contenu, statut: 'validee', maj_le: maintenant, maj_par: qui, valide_le: maintenant, valide_par: qui };
        for (const k of ['soumis_le', 'ponderation_fixee_le']) if (colDue.includes(k)) champsD[k] = maintenant;
        for (const k of ['soumis_par', 'ponderation_fixee_par']) if (colDue.includes(k)) champsD[k] = qui;
        const kD = Object.keys(champsD);
        db.prepare(`INSERT INTO due (ue_num, annee_scolaire, ${kD.join(', ')}) VALUES (@ue_num, @annee, ${kD.map(k => '@' + k).join(', ')})
          ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET ${kD.map(k => `${k} = excluded.${k}`).join(', ')}`).run({ ue_num: u.num, annee: an, ...champsD });
      }
    }

    // Les acquis d'une version précédente du dossier fictif qui n'existent plus ne traînent pas.
    const aaVoulus = new Set(UES.flatMap(u => u.acquis.map((_, i) => `AA${u.num}.${i + 1}`)));
    for (const a of db.prepare(`SELECT aa_code FROM aa WHERE ue_num IN (${nums.map(() => '?').join(',')})`).all(...nums))
      if (!aaVoulus.has(a.aa_code)) db.prepare('DELETE FROM aa WHERE aa_code = ?').run(a.aa_code);

    // 8. Les prérequis légaux de la section (toutes années) : ce que lisent le schéma, le PAE et l'organisation de base.
    if (tableExiste('ue_prerequis')) {
      db.prepare('DELETE FROM ue_prerequis WHERE section = ?').run(SECTION);
      const colPr = colonnes('ue_prerequis');
      const insPr = db.prepare(`INSERT OR IGNORE INTO ue_prerequis (ue_num, prerequis_num, section, annee_scolaire${colPr.includes('type') ? ', type' : ''})
        VALUES (?,?,?,NULL${colPr.includes('type') ? ", 'legal'" : ''})`);
      for (const u of UES) for (const pr of u.prerequis) insPr.run(u.num, pr, SECTION);
    }

    // 9. L'historique : des étudiants fictifs et leurs résultats sur les années passées.
    historique = ecrireHistorique(passees, annee);

    // 10. Les effectifs attendus : les nouveaux du BE1, l'effectif de chaque UE de BE2.
    db.prepare('DELETE FROM simu_effectif WHERE section = ? AND annee_scolaire = ?').run(SECTION, annee);
    const eff = db.prepare("INSERT INTO simu_effectif (annee_scolaire, section, cle, n, maj_le, maj_par) VALUES (?,?,?,?, datetime('now'), ?)");
    eff.run(annee, SECTION, 'BE1', NOUVEAUX_BE1, qui);
    for (const [ue, n] of Object.entries(EFFECTIF_BE2)) eff.run(annee, SECTION, `ue:${ue}`, n, qui);
  })();
  return { ok: true, ecrit: true, ...resume, historique };
}
