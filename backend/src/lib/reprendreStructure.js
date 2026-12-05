// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
// ─────────────────────────────────────────────────────────────────────────────
// OUVRIR UNE ANNÉE EN REPRENANT LA STRUCTURE, SANS LES ATTRIBUTIONS
// (Lucie 4, Charles, 29 novembre 2026 : « on lance 2027-2028 depuis zéro »).
//
// Préparer une année commence par la pédagogie, pas par les personnes : le
// dossier, le schéma, la conception de chaque UE (le verre), ses dates. Les
// attributions viennent APRÈS l'analyse des besoins. L'ancienne création
// d'année recopiait les attributions de l'année source : on préparait donc
// l'année avec les professeurs de l'an dernier déjà posés.
//
// Ce qui est repris, et rien d'autre :
//   le référentiel de l'année (ue, cours — dossier pédagogique compris), les
//   rattachements (ue_section), les points des acquis (aa_ponderation, jamais
//   le poids des cours : règle de 2.12.179), le schéma (ue_niveau_section,
//   ue_niveau_cohorte), l'épreuve intégrée et l'évaluation unique, les
//   organisations d'UE avec leurs dates décalées de 52 semaines (même jour de
//   la semaine), et le verre de chaque organisation (grille_cours,
//   grille_activite), dates décalées de même ; les effectifs du simulateur.
//
// Ce qui ne l'est pas, volontairement : attributions, groupes, horaire,
// inscriptions, DUE (les modalités se revoient chaque année), échéances
// (elles s'instancient), calendrier (il se peint dans l'agenda).
//
// RIEN NE S'ÉCRASE : tout passe par INSERT OR IGNORE sur la clé de chaque
// table. Relancée, la reprise ne complète que ce qui manque. La simulation
// fait la même chose dans une transaction qu'elle défait : les nombres
// annoncés sont ceux qui seront écrits.
// ─────────────────────────────────────────────────────────────────────────────

import db from '../db/index.js';

const colonnes = t => {
  try { return db.prepare(`PRAGMA table_info(${t})`).all(); } catch { return []; }
};
const existe = t => colonnes(t).length > 0;

// Recopie toutes les lignes de l'année source d'une table qui porte
// annee_scolaire, sauf un identifiant auto-incrémenté. `remplace` donne une
// expression SQL pour certaines colonnes (dates décalées).
function copier(t, source, cible, remplace = {}) {
  const cols = colonnes(t);
  if (!cols.length || !cols.some(c => c.name === 'annee_scolaire')) return 0;
  const garder = cols.filter(c => !(c.pk && c.name === 'id'));
  const noms = garder.map(c => c.name);
  const valeurs = noms.map(n => (n === 'annee_scolaire' ? '@cible' : (remplace[n] || n)));
  const sql = `INSERT OR IGNORE INTO ${t} (${noms.join(', ')})
    SELECT ${valeurs.join(', ')} FROM ${t} WHERE annee_scolaire = @source`;
  return db.prepare(sql).run({ source, cible }).changes;
}

const decale = c => `CASE WHEN ${c} IS NULL OR ${c} = '' THEN ${c} ELSE date(${c}, '+364 days') END`;

class Simulation extends Error {}

export function reprendreStructure({ source, cible, libelle, ecrire = false }) {
  if (!/^\d{4}-\d{4}$/.test(source || '') || !/^\d{4}-\d{4}$/.test(cible || '')) {
    throw Object.assign(new Error('Années invalides (format AAAA-AAAA)'), { statut: 400 });
  }
  if (source === cible) throw Object.assign(new Error("L'année source et l'année à préparer sont la même"), { statut: 400 });
  if (!db.prepare('SELECT 1 FROM annee_scolaire WHERE code = ?').get(source)) {
    throw Object.assign(new Error(`L'année ${source} n'existe pas`), { statut: 404 });
  }

  const compte = {};
  const avant = {
    attributions: db.prepare('SELECT COUNT(*) n FROM attribution WHERE annee_scolaire = ?').get(cible).n,
  };

  const faire = () => {
    compte.annee = db.prepare(`INSERT OR IGNORE INTO annee_scolaire (code, libelle, active) VALUES (?, ?, 0)`)
      .run(cible, libelle || `Année ${cible}`).changes;

    for (const t of ['ue', 'cours', 'ue_section', 'aa_ponderation', 'ue_niveau_section',
      'ue_niveau_cohorte', 'ue_epreuve_integree', 'ue_evaluation_unique', 'simu_effectif']) {
      if (existe(t)) compte[t] = copier(t, source, cible);
    }

    compte.organisation_ue = copier('organisation_ue', source, cible, {
      date_debut: decale('date_debut'), date_fin: decale('date_fin'),
    });

    // Le verre : chaque organisation de l'année source retrouve la sienne dans
    // la cible par (unité, section, numéro d'organisation).
    const colsGC = colonnes('grille_cours').map(c => c.name).filter(n => n !== 'id' && n !== 'organisation_id');
    const valGC = colsGC.map(n => (n === 'date_debut' || n === 'date_fin') ? decale(`g.${n}`) : `g.${n}`);
    compte.grille_cours = db.prepare(`
      INSERT OR IGNORE INTO grille_cours (organisation_id, ${colsGC.join(', ')})
      SELECT n.id, ${valGC.join(', ')}
      FROM grille_cours g
      JOIN organisation_ue o ON o.id = g.organisation_id AND o.annee_scolaire = @source
      JOIN organisation_ue n ON n.annee_scolaire = @cible AND n.ue_num = o.ue_num
        AND n.section = o.section AND n.num_organisation = o.num_organisation
    `).run({ source, cible }).changes;

    // Les activités ne vont que dans un cours du verre cible qui n'en a encore
    // aucune : relancer la reprise ne les double pas, et un verre déjà retouché
    // dans la cible n'est pas touché.
    const colsGA = colonnes('grille_activite').map(c => c.name).filter(n => n !== 'id' && n !== 'grille_cours_id');
    const valGA = colsGA.map(n => (n === 'date_debut' || n === 'date_fin') ? decale(`a.${n}`) : `a.${n}`);
    compte.grille_activite = db.prepare(`
      INSERT INTO grille_activite (grille_cours_id, ${colsGA.join(', ')})
      SELECT gn.id, ${valGA.join(', ')}
      FROM grille_activite a
      JOIN grille_cours g ON g.id = a.grille_cours_id
      JOIN organisation_ue o ON o.id = g.organisation_id AND o.annee_scolaire = @source
      JOIN organisation_ue n ON n.annee_scolaire = @cible AND n.ue_num = o.ue_num
        AND n.section = o.section AND n.num_organisation = o.num_organisation
      JOIN grille_cours gn ON gn.organisation_id = n.id AND gn.cours_code = g.cours_code
      WHERE NOT EXISTS (SELECT 1 FROM grille_activite x WHERE x.grille_cours_id = gn.id)
      ORDER BY a.grille_cours_id, a.ordre, a.id
    `).run({ source, cible }).changes;

    // Les cases du croisement (locaux, matériel) suivent leur activité, appariée par unité, section, organisation, cours et rang.
    if (existe('grille_activite_local')) {
      const rang = annee => db.prepare(`SELECT a.id, o.ue_num || '|' || o.section || '|' || o.num_organisation || '|' || g.cours_code
          || '|' || ROW_NUMBER() OVER (PARTITION BY a.grille_cours_id ORDER BY a.ordre, a.id) AS cle
        FROM grille_activite a JOIN grille_cours g ON g.id = a.grille_cours_id
        JOIN organisation_ue o ON o.id = g.organisation_id WHERE o.annee_scolaire = ?`).all(annee);
      const cibleParCle = new Map(rang(cible).map(x => [x.cle, x.id]));
      for (const [t, col] of [['grille_activite_local', 'type_local_id'], ['grille_activite_materiel', 'materiel_id']]) {
        if (!existe(t)) continue;
        const lire = db.prepare(`SELECT ${col} v FROM ${t} WHERE grille_activite_id = ?`);
        const ins = db.prepare(`INSERT OR IGNORE INTO ${t} (grille_activite_id, ${col}) VALUES (?, ?)`);
        let n = 0;
        for (const x of rang(source)) {
          const id = cibleParCle.get(x.cle);
          if (!id || lire.all(id).length) continue;
          for (const l of lire.all(x.id)) n += ins.run(id, l.v).changes;
        }
        compte[t] = n;
      }
    }

    if (!ecrire) throw new Simulation();
  };

  try { db.transaction(faire)(); } catch (e) { if (!(e instanceof Simulation)) throw e; }

  return { ok: true, ecrit: !!ecrire, source, cible, compte, attributions_cible: avant.attributions };
}
