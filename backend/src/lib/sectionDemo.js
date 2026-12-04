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
     · les nouveaux attendus du BA1 (simu_effectif, clé du bloc) et l'effectif saisi de l'UE de BA2 (clé « ue:N ») : la projection
       et la simulation en tirent groupes, périodes et ETP. Aucun étudiant, aucune personne. */
import db from '../db/index.js';

export const SECTION = 'DEMO';
export const LIBELLE = 'Bachelier de démonstration';
export const ANNEE_DEMO = '2027-2028';

// Le dossier fictif. per = périodes du cours (dossier) ; type = activité d'enseignement ; local = type de local.
const UES = [
  { num: 9001, nom: 'Anatomie et physiologie', bloc: 'BA1', quad: 'Q1', ects: 6, aut: 16,
    finalites: "Permettre à l'étudiant de décrire l'organisation du corps humain et le fonctionnement de ses grands systèmes, en vue de comprendre les situations rencontrées dans la pratique professionnelle.",
    cours: [
      { nom: 'Anatomie générale', per: 40, ct_pp: 'CT', type: 'auditoire', local: 'Auditoire', points: ["Organisation générale du corps humain", "Système locomoteur", "Système nerveux"] },
      { nom: 'Physiologie', per: 36, ct_pp: 'CT', type: 'auditoire', local: 'Auditoire', points: ["Physiologie cardio-respiratoire", "Physiologie digestive et rénale", "Homéostasie"] },
      { nom: "Travaux pratiques d'anatomie", per: 24, ct_pp: 'PP', type: 'tp', local: 'Laboratoire de simulation', points: ["Lecture de modèles anatomiques", "Repérage de surface"] },
    ],
    acquis: ["Décrire l'organisation anatomique des grands systèmes du corps humain en utilisant la terminologie adéquate",
      "Expliquer le fonctionnement physiologique d'un système et ses mécanismes de régulation",
      "Identifier sur un modèle les structures anatomiques étudiées"] },
  { num: 9002, nom: 'Méthodologie du travail universitaire', bloc: 'BA1', quad: 'Q1', ects: 4, aut: 10,
    finalites: "Permettre à l'étudiant d'organiser son travail d'apprentissage, de rechercher et d'exploiter des sources fiables et de produire un écrit structuré.",
    cours: [
      { nom: 'Méthodes de travail et gestion du temps', per: 24, ct_pp: 'CT', type: 'auditoire', local: 'Salle de classe', points: ["Planifier son apprentissage", "Prise de notes et synthèse"] },
      { nom: "Recherche documentaire et écrit scientifique", per: 36, ct_pp: 'CT', type: 'tp', local: 'Salle de classe', points: ["Rechercher et évaluer une source", "Citer ses sources", "Structurer un écrit"] },
    ],
    acquis: ["Planifier son travail personnel en fonction des échéances de la formation",
      "Rechercher, sélectionner et citer des sources pertinentes et fiables",
      "Rédiger un écrit structuré respectant les règles de présentation et de citation"] },
  { num: 9003, nom: 'Communication professionnelle', bloc: 'BA1', quad: 'Q2', ects: 4, aut: 8,
    finalites: "Permettre à l'étudiant de communiquer de façon adaptée avec les bénéficiaires, leurs proches et l'équipe pluridisciplinaire.",
    cours: [
      { nom: 'Communication interpersonnelle', per: 32, ct_pp: 'CT', type: 'auditoire', local: 'Salle de classe', points: ["Écoute active", "Communication verbale et non verbale"] },
      { nom: 'Ateliers de communication', per: 24, ct_pp: 'PP', type: 'tp', local: 'Laboratoire de simulation', points: ["Mises en situation", "Transmissions orales et écrites"] },
    ],
    acquis: ["Adopter une communication adaptée à son interlocuteur et à la situation",
      "Transmettre une information professionnelle claire, complète et respectueuse du secret professionnel"] },
  { num: 9004, nom: "Stage d'observation", bloc: 'BA2', quad: 'Q1', ects: 6, aut: 0,
    finalites: "Permettre à l'étudiant d'observer le fonctionnement d'un service et d'y situer le rôle du professionnel.",
    cours: [
      { nom: "Stage d'observation", per: 60, ct_pp: 'PP', type: 'stage', local: 'Lieu de stage (extérieur)', stage: true, points: ["Observation du service", "Journal de bord"] },
      { nom: 'Séminaire de retour de stage', per: 20, ct_pp: 'PP', type: 'tp', local: 'Salle de classe', points: ["Analyse des observations", "Rapport de stage"] },
    ],
    acquis: ["Décrire l'organisation d'un service et le rôle des professionnels qui y travaillent",
      "Analyser ses observations de terrain à l'aide des notions vues en cours"] },
];
// Types de locaux de la section et leur capacité (la taille des groupes en découle).
const LOCAUX = [['Auditoire', 120], ['Salle de classe', 30], ['Laboratoire de simulation', 16], ['Lieu de stage (extérieur)', 12]];
const NOUVEAUX_BA1 = 60;
const EFFECTIF_BA2 = { 9004: 42 };
const DATES = { Q1: ['2027-09-20', '2028-01-29'], Q2: ['2028-02-07', '2028-06-24'] };
const PERIODES_EVALUATION = 4;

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

/** Ce qui serait écrit (lecture seule) ou l'écriture elle-même. */
export function sectionDemo({ ecrire = false, annee = ANNEE_DEMO, qui = 'Démonstration' } = {}) {
  const refus = [];
  if (!db.prepare('SELECT 1 FROM annee_scolaire WHERE code = ?').get(annee)) refus.push(`L'année ${annee} n'existe pas : l'ouvrir d'abord (Configuration → Années).`);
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
    effectifs: { BA1: NOUVEAUX_BA1, ...Object.fromEntries(Object.entries(EFFECTIF_BA2).map(([k, v]) => [`ue:${k}`, v])) },
    due: 'validée', refus,
  };
  if (!ecrire || refus.length) return { ok: !refus.length, ecrit: false, ...resume };

  const maintenant = new Date().toISOString().slice(0, 19).replace('T', ' ');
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
    const ph = nums.map(() => '?').join(',');
    db.prepare(`DELETE FROM aa_ponderation WHERE annee_scolaire = ? AND ue_num IN (${ph})`).run(annee, ...nums);
    try { db.prepare(`DELETE FROM cours_ponderation WHERE annee_scolaire = ? AND ue_num IN (${ph})`).run(annee, ...nums); } catch { /* */ }
    // Un cours retiré du dossier fictif d'une version à l'autre ne traîne pas.
    const codesVoulus = new Set(UES.flatMap(u => u.cours.map((_, i) => `${u.num}.${i + 1}`)));
    for (const c of db.prepare(`SELECT cours_code FROM cours WHERE annee_scolaire = ? AND ue_num IN (${ph})`).all(annee, ...nums))
      if (!codesVoulus.has(c.cours_code)) db.prepare('DELETE FROM cours WHERE cours_code = ? AND annee_scolaire = ?').run(c.cours_code, annee);

    const colUE = colonnes('ue'), colCours = colonnes('cours'), colDue = colonnes('due'), colOrg = colonnes('organisation_ue');
    for (const u of UES) {
      const perCours = u.cours.reduce((t, c) => t + c.per, 0);
      const codesAA = u.acquis.map((_, i) => `AA${u.num}.${i + 1}`);
      // 4. L'UE de l'année (référentiel), son rattachement et sa place au schéma.
      const champsUE = { ue_nom: u.nom, section: SECTION, ue_niv: u.bloc, ue_niveau: 'SUP', ue_quad: u.quad, ects: u.ects, ue_aut: u.aut,
        ue_per_cours: perCours, ue_per_etudiants: perCours + u.aut, ue_tot_prf: perCours + u.aut };
      if (colUE.includes('ue_dp')) champsUE.ue_dp = dossier(u);
      if (colUE.includes('ue_dp_origine')) champsUE.ue_dp_origine = champsUE.ue_dp;
      const kUE = Object.keys(champsUE);
      db.prepare(`INSERT INTO ue (ue_num, annee_scolaire, ${kUE.join(', ')}) VALUES (@ue_num, @annee, ${kUE.map(k => '@' + k).join(', ')})
        ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET ${kUE.map(k => `${k} = excluded.${k}`).join(', ')}`).run({ ue_num: u.num, annee, ...champsUE });
      db.prepare('INSERT OR IGNORE INTO ue_section (ue_num, section_code, annee_scolaire) VALUES (?,?,?)').run(u.num, SECTION, annee);
      db.prepare(`INSERT INTO ue_niveau_section (section, annee_scolaire, ue_num, niveau, quadri) VALUES (?,?,?,?,?)
        ON CONFLICT(section, annee_scolaire, ue_num) DO UPDATE SET niveau = excluded.niveau, quadri = excluded.quadri`).run(SECTION, annee, u.num, u.bloc, u.quad);

      // 5. Les acquis (sans année) et leurs points par cours pour l'année.
      u.acquis.forEach((txt, i) => db.prepare(`INSERT INTO aa (aa_code, aa_num, ue_num, cours_code, description) VALUES (?,?,?,NULL,?)
        ON CONFLICT(aa_code) DO UPDATE SET aa_num = excluded.aa_num, ue_num = excluded.ue_num, description = excluded.description`).run(codesAA[i], i + 1, u.num, txt));

      // 6. L'organisation 1, ses dates, et le verre de chaque cours.
      const [debut, fin] = DATES[u.quad] || DATES.Q1;
      db.prepare(`INSERT INTO organisation_ue (ue_num, section, annee_scolaire, num_organisation) VALUES (?,?,?,1)
        ON CONFLICT(ue_num, section, annee_scolaire, num_organisation) DO NOTHING`).run(u.num, SECTION, annee);
      const org = db.prepare('SELECT id FROM organisation_ue WHERE ue_num = ? AND section = ? AND annee_scolaire = ? AND num_organisation = 1').get(u.num, SECTION, annee);
      if (colOrg.includes('date_debut')) db.prepare('UPDATE organisation_ue SET date_debut = ?, date_fin = ? WHERE id = ?').run(debut, fin, org.id);

      const pts = points(u.acquis.length);
      u.cours.forEach((c, i) => {
        const code = `${u.num}.${i + 1}`;
        const champsC = { cours_num: i + 1, cours_nom: c.nom, ct_pp: c.ct_pp, section: SECTION, ue_num: u.num, quadrimestre_cours: u.quad,
          cours_per: c.per, cours_total: c.per, ue_autonomie: u.aut, ue_per_total: perCours + u.aut, ue_niveau: 'SUP', enc_cours: c.stage ? 'Encadrement' : 'Cours' };
        if (colCours.includes('is_stage')) champsC.is_stage = c.stage ? 1 : 0;
        if (colCours.includes('cours_autonomie')) champsC.cours_autonomie = i === 0 ? u.aut : 0;
        if (colCours.includes('plafond_groupe')) champsC.plafond_groupe = null;
        const kC = Object.keys(champsC);
        db.prepare(`INSERT INTO cours (cours_code, annee_scolaire, ${kC.join(', ')}) VALUES (@code, @annee, ${kC.map(k => '@' + k).join(', ')})
          ON CONFLICT(cours_code, annee_scolaire) DO UPDATE SET ${kC.map(k => `${k} = excluded.${k}`).join(', ')}`).run({ code, annee, ...champsC });
        codesAA.forEach((aa, j) => db.prepare('INSERT INTO aa_ponderation (annee_scolaire, ue_num, cours_code, aa_code, poids) VALUES (?,?,?,?,?)')
          .run(annee, u.num, code, aa, pts[j]));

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

      // 7. La DUE de l'année, validée.
      const evaluation = Object.fromEntries(u.cours.map((c, i) => [`${u.num}.${i + 1}`,
        c.stage ? { s1: { travail: true }, s2: { travail: true } } : c.ct_pp === 'PP' ? { s1: { pratique: true }, s2: { pratique: true } } : { s1: { ecrit: true }, s2: { oral: true } }]));
      const contenu = JSON.stringify({ bloc: u.bloc.replace(/^BA/, ''), responsable: 'Équipe pédagogique de démonstration', finalites: u.finalites,
        evaluation, demonstration: true });
      const champsD = { contenu, statut: 'validee', maj_le: maintenant, maj_par: qui, valide_le: maintenant, valide_par: qui };
      for (const k of ['soumis_le', 'ponderation_fixee_le']) if (colDue.includes(k)) champsD[k] = maintenant;
      for (const k of ['soumis_par', 'ponderation_fixee_par']) if (colDue.includes(k)) champsD[k] = qui;
      const kD = Object.keys(champsD);
      db.prepare(`INSERT INTO due (ue_num, annee_scolaire, ${kD.join(', ')}) VALUES (@ue_num, @annee, ${kD.map(k => '@' + k).join(', ')})
        ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET ${kD.map(k => `${k} = excluded.${k}`).join(', ')}`).run({ ue_num: u.num, annee, ...champsD });
    }

    // 8. Les effectifs : les nouveaux attendus du BA1, l'effectif de l'UE de BA2.
    db.prepare('DELETE FROM simu_effectif WHERE section = ? AND annee_scolaire = ?').run(SECTION, annee);
    const eff = db.prepare("INSERT INTO simu_effectif (annee_scolaire, section, cle, n, maj_le, maj_par) VALUES (?,?,?,?, datetime('now'), ?)");
    eff.run(annee, SECTION, 'BA1', NOUVEAUX_BA1, qui);
    for (const [ue, n] of Object.entries(EFFECTIF_BA2)) eff.run(annee, SECTION, `ue:${ue}`, n, qui);
  })();
  return { ok: true, ecrit: true, ...resume };
}
