// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA GRILLE D'ORGANISATION — LA COUCHE QUI MANQUAIT.
 *
 * Le DOSSIER PÉDAGOGIQUE dit ce qu'EST l'unité : il ne bouge pas, c'est le
 * référentiel approuvé par le Gouvernement. L'ATTRIBUTION dit QUI fait quoi.
 * Entre les deux manquait ce qu'on FAIT de l'unité cette année — comment ses
 * périodes se découpent, où l'autonomie se place, quand elle tombe dans
 * l'année. C'est la structure de l'année, et elle se planifie AVANT
 * d'attribuer.
 *
 * `PlanificateurVisuel` a été bâti sur les attributions (`voie =
 * l.attribution_id`) pour faire ce travail-là : on ne pouvait donc planifier
 * qu'après avoir attribué, et chaque bloc pendait à une ligne d'attribution.
 * C'est pour cela qu'il n'a jamais été fini.
 *
 * ELLE NE TOUCHE RIEN. Elle ne modifie ni le dossier pédagogique, ni les
 * attributions existantes : elle PROPOSE. C'est l'écran d'attribution qui
 * demandera « ajouter selon la planification ? », et la réponse appartient à
 * celui qui attribue.
 */
import { envelopperDocument } from '../lib/document.js';
import { STYLES_CAMPUS } from '../lib/correctionsTextes.js';
import { reelParCours } from '../lib/reelAttributions.js';
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired, roleRequired } from '../middleware/auth.js';
import { anneeDeTravail } from '../helpers/annee.js';
import { organisationsDe, cohorte as cohorteBloc } from '../lib/groupesCommuns.js';
import { codeGroupe, modeGroupes } from '../lib/groupes.js';
import { cohortesDe } from './capitalisation.js';
import { placementsSection, uesDuBloc } from '../lib/placement.js';
import { pyramideSection } from '../lib/pyramideSection.js';
import { projeterEffectifs, inscritsDeLaSection } from '../lib/projectionEffectifs.js';
import { marquerPrimo } from '../lib/primo.js';

// Une activité d'un type « hors du dossier » ne compte ni dans le cours ni dans l'autonomie.
const DANS_DOSSIER = "COALESCE(activite_id, 0) NOT IN (SELECT id FROM activite_type WHERE role = 'hors')";
import { EPREUVES } from './due.js';
import { exigeValidation, sectionAutorisee, deposerDemande } from './demandes.js';

const r = Router();

export function migrerGrille(dbx) {
  try {
    /* ON NE CRÉE PAS LA TABLE DE L'UNITÉ : ELLE EXISTE.
     *
     * `organisation_ue` porte déjà `annee_scolaire, section, ue_num,
     * date_debut, date_fin, nb_semaines` — c'est-à-dire exactement la couche
     * « ce qu'on fait de l'unité cette année », avec son écran de saisie
     * (Configuration → Dates des UE) et son commentaire qui dit la bonne
     * chose : « ces dates ne relèvent PAS du référentiel légal, elles se
     * rejouent chaque année ».
     *
     * En créer une seconde aurait donné deux sources pour la même date, et
     * c'est celle qu'on ne regarde pas qui aurait fini par faire foi. La
     * grille s'y BRANCHE : elle lit ces dates, et les complète quand elles
     * manquent.
     *
     * Le calendrier non plus ne se réinvente pas : `annee_calendrier` porte
     * déjà les semaines de l'année avec leurs dates réelles et leur type
     * (cours, congé, EV1, EV2, stage, férié), réglable à l'écran. La grille le
     * LIT — elle est calée sur le calendrier de l'institut, et l'on déroge par
     * les dates de l'unité.
     */
    dbx.exec(`
      -- Le cours dans l'unité, et la part d'autonomie qu'on lui a posée.
      -- Rattaché à l'organisation de l'UE, qui est la couche déjà en place.
      CREATE TABLE IF NOT EXISTS grille_cours (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        organisation_id  INTEGER NOT NULL,
        cours_code       TEXT NOT NULL,
        date_debut       TEXT,
        date_fin         TEXT,
        autonomie_placee REAL NOT NULL DEFAULT 0,
        UNIQUE(organisation_id, cours_code)
      );

      /* L'ACTIVITÉ EST UN SOUS-COURS, ET ELLE NE PARAÎT SUR AUCUNE PIÈCE
         OFFICIELLE. Leur somme retombe sur les périodes du cours, et c'est le
         COURS qui figure au contrat de travail, sur l'attestation et sur le
         procès-verbal. La colonne vu_etudiant porte la SECONDE LECTURE : ce
         qui est confié au professeur et ce que vit l'étudiant coïncident
         presque toujours — presque : sur un stage, les heures d'encadrement du
         superviseur ne sont pas les heures de l'étudiant. Une seule grille,
         deux lectures : deux grilles finiraient par diverger, et c'est celle
         qu'on ne regarde pas qui serait affichée aux étudiants. */
      CREATE TABLE IF NOT EXISTS grille_activite (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        grille_cours_id  INTEGER NOT NULL REFERENCES grille_cours(id) ON DELETE CASCADE,
        activite_id      INTEGER REFERENCES activite_type(id),
        periodes         REAL NOT NULL DEFAULT 0,
        vu_etudiant      INTEGER NOT NULL DEFAULT 1,
        ordre            INTEGER DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_grille_cours_org ON grille_cours(organisation_id);
      CREATE INDEX IF NOT EXISTS idx_grille_act_cours ON grille_activite(grille_cours_id);
    `);

    /* TOUT COURS EST ÉVALUÉ, ET CELA SE PLANIFIE COMME LE RESTE.
     *
     * Un examen de fin d'unité, sa correction et la visite des copies prennent
     * des périodes RÉELLES — trois, chez nous — et personne ne pensait à les
     * poser : on découpait le cours en théorie et exercices jusqu'au dernier
     * quart d'heure, puis l'évaluation se tenait « en plus », hors grille. La
     * grille la PROPOSE donc d'office, cochée, et l'on décoche quand le cours
     * est en évaluation continue — auquel cas il n'y a pas de périodes à
     * compter, l'évaluation se faisant pendant le cours.
     *
     * Elle est une ACTIVITÉ comme les autres, et c'est voulu : son nombre de
     * périodes se corrige, elle entre dans le total, et elle se placera dans
     * l'année au moment venu — une partie en janvier, le reste en juin, si
     * c'est le choix du professeur. Un champ « nombre d'heures d'examen » posé
     * à côté n'aurait rien permis de tout cela. */
    const colsAct = dbx.prepare('PRAGMA table_info(activite_type)').all().map(c => c.name);
    if (!colsAct.includes('role')) {
      dbx.exec("ALTER TABLE activite_type ADD COLUMN role TEXT");
    }
    /* On la RECONNAÎT par son rôle, jamais par son libellé : un libellé se
       renomme à l'écran, et le jour où quelqu'un écrit « Examen » au lieu
       d'« Évaluation », la proposition d'office cesserait sans bruit. */
    const evalExistante = dbx.prepare("SELECT id FROM activite_type WHERE role = 'evaluation'").get();
    if (!evalExistante) {
      const ordre = (dbx.prepare('SELECT MAX(ordre) AS m FROM activite_type').get().m || 0) + 1;
      dbx.prepare(`INSERT INTO activite_type (libelle, ordre, role)
        VALUES (?, ?, 'evaluation')`)
        .run('Évaluation et visite des copies', ordre);
    }
    /* HORS DU DOSSIER.
       Un type marqué `role = 'hors'` (International — ME, de la coordination) reste dans la charge du professeur, mais n'entre ni dans
       les périodes du cours, ni dans l'autonomie de l'UE, ni dans les contrôles de la grille. ME est marquée une fois, d'office. */
    dbx.exec('CREATE TABLE IF NOT EXISTS lucie_config (cle TEXT PRIMARY KEY, valeur TEXT)');
    if (!dbx.prepare("SELECT 1 FROM lucie_config WHERE cle = 'activite_hors_me'").get()) {
      dbx.prepare("UPDATE activite_type SET role = 'hors' WHERE role IS NULL AND libelle LIKE '%(ME)%'").run();
      dbx.prepare("INSERT INTO lucie_config (cle, valeur) VALUES ('activite_hors_me', '1')").run();
    }

    /* LE MODE D'ÉVALUATION DU COURS : examen de fin d'unité (le défaut), ou
       évaluation continue. Il vit sur le cours et non sur l'activité, parce
       que c'est un choix du cours — et qu'en continue il n'y a justement
       aucune ligne d'activité pour le porter. */
    const colsGC = dbx.prepare('PRAGMA table_info(grille_cours)').all().map(c => c.name);
    if (!colsGC.includes('evaluation_mode')) {
      dbx.exec("ALTER TABLE grille_cours ADD COLUMN evaluation_mode TEXT NOT NULL DEFAULT 'examen'");
    }
    /* LE LABORATOIRE TEMPOREL : une activité se
       donne en GROUPES — ses `periodes` restent celles de l'enseignant, tous
       groupes confondus (la règle des multiples les lit ainsi) ; l'étudiant en
       vit periodes / groupes. Et un stage peut BLOQUER les cours du bloc
       pendant ses semaines : c'est une case sur l'unité, pas une règle. */
    const colsGA = dbx.prepare('PRAGMA table_info(grille_activite)').all().map(c => c.name);
    if (!colsGA.includes('groupes')) dbx.exec('ALTER TABLE grille_activite ADD COLUMN groupes INTEGER NOT NULL DEFAULT 1');
    /* L'ACTIVITÉ A SES DATES. Sans dates, elle court
       sur toute la période de son unité. */
    if (!colsGA.includes('date_debut')) dbx.exec('ALTER TABLE grille_activite ADD COLUMN date_debut TEXT');
    if (!colsGA.includes('date_fin')) dbx.exec('ALTER TABLE grille_activite ADD COLUMN date_fin TEXT');
    /* LE LOCAL D'UNE ACTIVITÉ ET SA TAILLE DE GROUPE. La capacité vient du type de local
       de la SECTION (une section n'a pas tout l'auditoire : « 150, car j'ai d'autres formations ») ; une activité peut fixer un
       maximum plus bas. Les effectifs simulés : par bloc, corrigibles par UE. */
    if (!colsGA.includes('type_local_id')) dbx.exec('ALTER TABLE grille_activite ADD COLUMN type_local_id INTEGER');
    if (!colsGA.includes('max_groupe')) dbx.exec('ALTER TABLE grille_activite ADD COLUMN max_groupe INTEGER');
    /* LE NOMBRE DE GROUPES FORCÉ. Vide = le verre suit
       le calcul (effectif ÷ la plus petite capacité : local, taille max, plafond du cours) ; `groupes` garde le nombre retenu. */
    if (!colsGA.includes('groupes_force')) dbx.exec('ALTER TABLE grille_activite ADD COLUMN groupes_force INTEGER');
    // UN LOCAL PRÉCIS : son nom ; sa capacité fait la taille.
    if (!colsGA.includes('local_nom')) dbx.exec('ALTER TABLE grille_activite ADD COLUMN local_nom TEXT');
    /* LA NATURE D'UNE ACTIVITÉ DANS L'UE (fiche de conception) : enseignement, remédiation, évaluation, seconde session.
       La seconde session ne compte pas dans le minimum du dossier : seuls les ajournés la passent. */
    if (!colsGA.includes('nature')) dbx.exec("ALTER TABLE grille_activite ADD COLUMN nature TEXT");
    /* L'AUTONOMIE EST UNE ACTIVITÉ, ET ELLE SE JUSTIFIE.
       `autonomie` = 1 : l'activité est prise sur l'autonomie de l'UE ; grille_cours.autonomie_placee en est la somme (périodes
       étudiant), recalculée à chaque écriture (`recalculerAutonomie`). */
    if (!colsGA.includes('autonomie')) dbx.exec('ALTER TABLE grille_activite ADD COLUMN autonomie INTEGER NOT NULL DEFAULT 0');
    /* LA CONVERSION, UNE FOIS : l'autonomie déjà placée sur un cours était fondue dans
       ses activités (le verre : dossier + autonomie) ; elle sort de la plus grosse activité d'enseignement et devient une activité
       du même type marquée « autonomie ». Ce que reçoit l'étudiant ne change pas. */
    try {
      dbx.exec('CREATE TABLE IF NOT EXISTS lucie_config (cle TEXT PRIMARY KEY, valeur TEXT)');
      if (!dbx.prepare("SELECT 1 FROM lucie_config WHERE cle = 'autonomie_activites'").get()) {
        dbx.transaction(() => {
          let n = 0;
          for (const g of dbx.prepare(`SELECT id, autonomie_placee a FROM grille_cours WHERE autonomie_placee > 0
              AND NOT EXISTS (SELECT 1 FROM grille_activite x WHERE x.grille_cours_id = grille_cours.id AND x.autonomie = 1)`).all()) {
            const aut = Number(g.a) || 0;
            // Une activité qui porte exactement l'autonomie, les autres couvrant le dossier : on la marque, rien d'autre ne bouge.
            const acts = dbx.prepare('SELECT * FROM grille_activite WHERE grille_cours_id = ? ORDER BY ordre DESC, id DESC').all(g.id);
            const dp = Number(dbx.prepare(`SELECT c.cours_per p FROM grille_cours gc JOIN organisation_ue o ON o.id = gc.organisation_id
              JOIN cours c ON c.cours_code = gc.cours_code AND c.annee_scolaire = o.annee_scolaire WHERE gc.id = ? LIMIT 1`).get(g.id)?.p) || 0;
            const parG = a => Number(a.periodes) / Math.max(1, Number(a.groupes) || 1);
            const total = acts.reduce((t, a) => t + parG(a), 0);
            const juste = acts.find(a => Math.abs(parG(a) - aut) < 0.01 && total - parG(a) + 0.01 >= dp);
            if (juste) { dbx.prepare('UPDATE grille_activite SET autonomie = 1 WHERE id = ?').run(juste.id); n++; continue; }
            const src = dbx.prepare(`SELECT * FROM grille_activite WHERE grille_cours_id = ? AND COALESCE(nature, '') NOT IN ('evaluation', 'seconde_session')
              ORDER BY periodes * 1.0 / MAX(1, groupes) DESC, ordre, id LIMIT 1`).get(g.id);
            const grp = Math.max(1, Number(src?.groupes) || 1);
            if (src && Number(src.periodes) / grp > aut + 0.001) dbx.prepare('UPDATE grille_activite SET periodes = ? WHERE id = ?').run(Math.round((Number(src.periodes) - aut * grp) * 100) / 100, src.id);
            const ordre = Number(dbx.prepare('SELECT COALESCE(MAX(ordre), 0) m FROM grille_activite WHERE grille_cours_id = ?').get(g.id).m) + 1;
            dbx.prepare(`INSERT INTO grille_activite (grille_cours_id, activite_id, periodes, vu_etudiant, ordre, groupes, nature, type_local_id, max_groupe, autonomie)
              VALUES (?,?,?,1,?,?,'enseignement',?,?,1)`).run(g.id, src?.activite_id ?? null, Math.round(aut * grp * 100) / 100, ordre, grp, src?.type_local_id ?? null, src?.max_groupe ?? null);
            n++;
          }
          dbx.prepare("INSERT INTO lucie_config (cle, valeur) VALUES ('autonomie_activites', ?)").run(`${n} cours convertis`);
        })();
      }
    } catch (e) { console.error('[grille] conversion de l’autonomie :', e.message); }
    /* LE CROISEMENT ACTIVITÉS × LOCAUX ET MATÉRIEL.
       grille_activite.type_local_id reste le local qui fixe la taille des groupes : celui des locaux cochés qui a la plus petite
       capacité (`synchroniserLocal`). */
    dbx.exec(`CREATE TABLE IF NOT EXISTS grille_activite_local (
        grille_activite_id INTEGER NOT NULL, type_local_id INTEGER NOT NULL, PRIMARY KEY (grille_activite_id, type_local_id));
      CREATE TABLE IF NOT EXISTS simu_materiel (
        id INTEGER PRIMARY KEY AUTOINCREMENT, section TEXT NOT NULL, libelle TEXT NOT NULL, ordre INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS grille_activite_materiel (
        grille_activite_id INTEGER NOT NULL, materiel_id INTEGER NOT NULL, PRIMARY KEY (grille_activite_id, materiel_id));`);
    dbx.exec(`INSERT OR IGNORE INTO grille_activite_local (grille_activite_id, type_local_id)
      SELECT id, type_local_id FROM grille_activite WHERE type_local_id IS NOT NULL`);
    /* LES BLOCS ORGANISÉS D'UNE SECTION POUR UNE ANNÉE (assistant « Préparer l'année ») : un bloc marqué non organisé
       sort de la conception et de la simulation. Absent = organisé. */
    dbx.exec(`CREATE TABLE IF NOT EXISTS simu_bloc (
        annee_scolaire TEXT NOT NULL, section TEXT NOT NULL, bloc TEXT NOT NULL, organise INTEGER NOT NULL DEFAULT 1,
        maj_le TEXT, maj_par TEXT, PRIMARY KEY (annee_scolaire, section, bloc));`);
    dbx.exec(`CREATE TABLE IF NOT EXISTS simu_type_local (
        id INTEGER PRIMARY KEY AUTOINCREMENT, section TEXT NOT NULL, libelle TEXT NOT NULL,
        capacite INTEGER NOT NULL DEFAULT 0, ordre INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS simu_effectif (
        annee_scolaire TEXT NOT NULL, section TEXT NOT NULL, cle TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0,
        maj_le TEXT, maj_par TEXT, PRIMARY KEY (annee_scolaire, section, cle));`);
    /* LA CLASSE D'UNE ORGANISATION. Vide : le bloc que la section donne à l'UE. */
    const colsOrg = dbx.prepare('PRAGMA table_info(organisation_ue)').all().map(c => c.name);
    if (colsOrg.length && !colsOrg.includes('bloc')) dbx.exec('ALTER TABLE organisation_ue ADD COLUMN bloc TEXT');
    /* LA COHORTE QU'UNE ORGANISATION SERT : sa classe se déduit alors du schéma de
       cette cohorte. Vide : la cohorte 1. */
    if (colsOrg.length && !colsOrg.includes('cohorte')) dbx.exec('ALTER TABLE organisation_ue ADD COLUMN cohorte INTEGER');
    const colsOU = dbx.prepare('PRAGMA table_info(organisation_ue)').all().map(c => c.name);
    if (!colsOU.includes('stage_bloquant')) dbx.exec('ALTER TABLE organisation_ue ADD COLUMN stage_bloquant INTEGER NOT NULL DEFAULT 0');
    // Par défaut, pas de cours pendant les vacances ; une UE peut en décider autrement.
    if (!colsOU.includes('cours_pendant_conges')) dbx.exec('ALTER TABLE organisation_ue ADD COLUMN cours_pendant_conges INTEGER NOT NULL DEFAULT 0');
    /* L'AUTONOMIE MISE DE CÔTÉ : volontairement, avec un
       motif ; elle reste rattachée à son UE et se lit au niveau de la section. */
    if (!colsOU.includes('autonomie_reservee')) dbx.exec('ALTER TABLE organisation_ue ADD COLUMN autonomie_reservee REAL NOT NULL DEFAULT 0');
    if (!colsOU.includes('autonomie_motif')) dbx.exec('ALTER TABLE organisation_ue ADD COLUMN autonomie_motif TEXT');
  } catch (e) { console.error('[migration] grille :', e.message); }
}

/** L'organisation d'une unité : celle qui existe, ou celle qu'on ouvre. */
/* UNE UE EN PLUSIEURS ORGANISATIONS : `org` désigne la
   sienne ; sans `org`, la première, comme avant. */
function organisationDe(annee, section, ueNum, creer = false, org = null) {
  const lire = () => org
    ? db.prepare(`SELECT * FROM organisation_ue WHERE annee_scolaire = ? AND section = ? AND ue_num = ? AND COALESCE(num_organisation, 1) = ?`).get(annee, section, ueNum, org)
    : db.prepare(`SELECT * FROM organisation_ue WHERE annee_scolaire = ? AND section = ? AND ue_num = ? ORDER BY num_organisation LIMIT 1`).get(annee, section, ueNum);
  let o = lire();
  if (!o && creer) {
    db.prepare(`INSERT INTO organisation_ue (ue_num, section, annee_scolaire, num_organisation)
      VALUES (?,?,?,?)`).run(ueNum, section, annee, org || 1);
    o = lire();
  }
  return o || null;
}

/**
 * LES SEMAINES DE L'ANNÉE — lues, jamais réinventées.
 * `annee_calendrier` les porte avec leurs dates réelles et leur type. La frise
 * s'y cale ; une unité déroge par SES dates, pas en redessinant le calendrier.
 */
function semainesDe(annee) {
  try {
    return db.prepare(`SELECT semaine_num, date_debut, date_fin, type, label
      FROM annee_calendrier WHERE annee_scolaire = ? ORDER BY semaine_num`).all(annee);
  } catch { return []; }
}

/** Le rang de semaine qui contient une date, ou null. */
function semaineDe(semaines, date) {
  if (!date) return null;
  const d = String(date).slice(0, 10);
  const s = semaines.find(x => d >= x.date_debut && d <= x.date_fin)
    || semaines.find(x => d <= x.date_fin);
  return s ? s.semaine_num : null;
}

/**
 * LE CONTRÔLE DES MULTIPLES — OBLIGATOIRE, ET IL SE DIT.
 *
 * Les périodes d'un cours doivent être un multiple de ce que fixe le dossier
 * pédagogique. On peut combler avec de l'autonomie pour y parvenir. Ce qui
 * compte, c'est que l'écran ANNONCE : de combien on s'écarte, et si l'autonomie
 * disponible suffit. Un contrôle qui bloque sans expliquer fait recommencer à
 * l'aveugle ; un contrôle muet laisse partir une grille fausse.
 *
 * Il se calcule ICI et nulle part ailleurs : deux contrôles pour une même règle
 * finiraient par ne plus dire la même chose, et c'est celui qu'on ne regarde
 * pas qui aurait raison.
 */
function controlerUE(annee, section, ueNum) {
  const cours = db.prepare(`
    SELECT cours_code, cours_nom, cours_per, ue_autonomie
    FROM cours WHERE ue_num = ? AND annee_scolaire = ? AND cours_code IS NOT NULL
      -- Les activités Z ne se planifient pas : travail de l'étudiant, sans
      -- enseignant.
      AND (ct_pp IS NULL OR ct_pp <> 'Z')
    ORDER BY cours_code`).all(ueNum, annee);

  const o = organisationDe(annee, section, ueNum);
  const parCours = new Map();
  let autonomiePlacee = 0;
  if (o) {
    for (const gc of db.prepare('SELECT * FROM grille_cours WHERE organisation_id = ?').all(o.id)) {
      const somme = db.prepare(`SELECT COALESCE(SUM(periodes),0) AS s
        FROM grille_activite WHERE grille_cours_id = ? AND ${DANS_DOSSIER}`).get(gc.id).s;
      /* CE QUE L'ÉTUDIANT REÇOIT : chaque activité qu'il vit, divisée par son nombre de groupes — il n'est que
         dans l'un d'eux. */
      const parEtudiant = db.prepare(`SELECT COALESCE(SUM(CAST(periodes AS REAL) / MAX(1, COALESCE(groupes, 1))), 0) AS s
        FROM grille_activite WHERE grille_cours_id = ? AND COALESCE(vu_etudiant, 1) = 1 AND COALESCE(nature, '') <> 'seconde_session' AND ${DANS_DOSSIER}`).get(gc.id).s;
      parCours.set(gc.cours_code, { somme, parEtudiant, autonomie: Number(gc.autonomie_placee) || 0 });
      autonomiePlacee += Number(gc.autonomie_placee) || 0;
    }
  }

  const autonomieUE = Number(cours.find(c => c.ue_autonomie != null)?.ue_autonomie) || 0;
  const restante = Math.round((autonomieUE - autonomiePlacee) * 100) / 100;
  /* L'AUTONOMIE A SON PROPRE CONTRÔLE, et c'est le seul qui la concerne : on
     n'en place pas plus que l'unité n'en porte. Ce qui reste non placé est
     SIGNALÉ, jamais réparti d'office. */
  const autonomieDepassee = restante < 0;

  const anomalies = [];
  for (const c of cours) {
    const dp = Number(c.cours_per) || 0;
    if (!dp) continue;                        // sans périodes au dossier, rien à contrôler
    const p = parCours.get(c.cours_code);
    if (!p) continue;                         // cours pas encore organisé : ce n'est pas une faute
    /* L'AUTONOMIE N'ENTRE PAS DANS LE MULTIPLE. ELLE SE COMPTE À PART.
     *
     * Elle y entrait, et le calcul était FAUX : un cours de 64 découpé en 64
     * périodes de théorie est conforme ; y poser 4 d'autonomie le portait à 68
     * et déclenchait « il manque 60 pour un multiple de 64 ». On demandait donc
     * de casser une grille juste pour satisfaire un contrôle qui l'était moins.
     *
     * Ce sont deux grandeurs distinctes : les périodes du COURS, qui doivent
     * tomber sur un multiple de ce que fixe le dossier, et l'AUTONOMIE de
     * l'unité, qui se répartit sur ses cours et se contrôle contre son propre
     * plafond. Les additionner revenait à comparer des heures de cours à des
     * heures de travail autonome. */
    const total = Math.round(p.somme * 100) / 100;
    /* UN COURS ORGANISÉ À ZÉRO N'EXISTE PAS, ET C'ÉTAIT COMPTÉ « CONFORME ».
     *
     * Zéro passait le modulo sans bruit : on retirait toutes les activités d'un
     * cours, et la grille le déclarait en règle. Or on ne SUPPRIME pas un cours
     * — il vient du dossier pédagogique, qui ne bouge pas. Un cours vidé n'est
     * donc pas un cours sans périodes : c'est un découpage qu'on a perdu, et il
     * faut le dire. L'écriture, elle, ne le laisse plus arriver (voir
     * `PUT /cours`) ; ce contrôle rattrape ce qui a pu être enregistré avant. */
    if (total === 0) {
      anomalies.push({
        cours_code: c.cours_code, cours_nom: c.cours_nom,
        total: 0, multiple: dp, manque: dp, vide: true,
      });
      continue;
    }
    /* LA RÈGLE DE L'ÉTUDIANT D'ABORD : au moins le dossier, par étudiant. Le multiple côté professeur peut être juste (250.1 :
       156 = 3 × 52) pendant que l'étudiant n'en reçoit que 24. */
    const parEtud = Math.round(p.parEtudiant * 10) / 10;
    if (parEtud + 0.01 < dp) {
      anomalies.push({ cours_code: c.cours_code, cours_nom: c.cours_nom, sous_dossier: true,
        par_etudiant: parEtud, multiple: dp, manque: Math.round((dp - parEtud) * 10) / 10 });
      continue;
    }
    const reste = Math.round((total % dp) * 100) / 100;
    if (reste === 0) continue;
    const manque = Math.round((dp - reste) * 100) / 100;
    anomalies.push({
      cours_code: c.cours_code, cours_nom: c.cours_nom,
      total, multiple: dp, manque,
    });
  }

  return {
    ue_num: ueNum,
    conforme: anomalies.length === 0 && !autonomieDepassee,
    anomalies,
    autonomie_depassee: autonomieDepassee,
    autonomie: { unite: autonomieUE, placee: Math.round(autonomiePlacee * 100) / 100, restante },
  };
}

/**
 * LA COUPURE ENTRE LES DEUX QUADRIMESTRES — déduite, jamais saisie.
 *
 * C'est la plus longue suite de semaines sans cours au milieu de l'année. Elle
 * se calculait déjà à l'écran pour dessiner la frise ; la voici côté serveur,
 * parce que l'intensité en dépend maintenant. DEUX calculs de la même coupure
 * finiraient par ne plus tomber au même endroit, et c'est celui qu'on ne
 * regarde pas qui aurait raison.
 */
function coupureQuadri(semaines) {
  if (!semaines.length) return 0;
  const milieu = Math.floor(semaines.length / 2);
  let best = semaines[milieu]?.semaine_num ?? 0, bestLen = 0, i = 0;
  while (i < semaines.length) {
    if (semaines[i].type === 'cours') { i++; continue; }
    let j = i;
    while (j < semaines.length && semaines[j].type !== 'cours') j++;
    const len = j - i;
    if (len > bestLen && Math.abs(i - milieu) < semaines.length / 3) {
      bestLen = len;
      best = semaines[i + Math.floor(len / 2)]?.semaine_num ?? best;
    }
    i = j;
  }
  return best;
}

/** Le calendrier de l'année, pour que la frise sache où sont les semaines. */
r.get('/calendrier', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req);
  res.json({ annee, semaines: semainesDe(annee) });
});

/**
 * LA GRILLE D'UNE SECTION : les unités, leurs cours, leurs activités.
 *
 * Les dates viennent de `organisation_ue` — celles que l'on saisit déjà dans
 * « Dates des UE ». La grille ne les double pas : elle les LIT, et l'écran les
 * complète là où elles manquent. L'épaisseur de la barre vient des périodes
 * rapportées aux semaines : longue et fine, ou courte et épaisse.
 */
r.get('/', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req);
  const section = String(req.query.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });

  const semaines = semainesDe(annee);
  // Les UE de la section — rattachées comprises —, au bloc et au Q prévus par la section.
  const plac = placementsSection(section, annee);
  const ues = db.prepare(`
    SELECT u.ue_num, MAX(u.ue_nom) ue_nom, MAX(u.ue_per_etudiants) ue_per_etudiants
    FROM ue u WHERE u.annee_scolaire = ? AND u.ue_num IN (SELECT value FROM json_each(?))
    GROUP BY u.ue_num ORDER BY u.ue_num`).all(annee, JSON.stringify(Object.keys(plac).map(Number)))
    .map(u => ({ ...u, ue_niv: plac[u.ue_num]?.bloc || '', ue_quad: plac[u.ue_num]?.quad || '' }));

  // Une fiche par organisation : une UE dédoublée paraît deux fois, chacune avec ses dates.
  const sortie = ues.flatMap(u => organisationsDe(section, u.ue_num, annee).map((num, _, toutes) => {
    const o = organisationDe(annee, section, u.ue_num, false, num);
    // Le verre d'une organisation sans découpe propre est celui de la première (même UE, même contenu).
    const propre = o && db.prepare('SELECT 1 FROM grille_cours WHERE organisation_id = ? LIMIT 1').get(o.id);
    const ov = num > 1 && !propre ? organisationDe(annee, section, u.ue_num) : o;

    const cours = db.prepare(`
      SELECT cours_code, cours_nom, cours_per, ue_autonomie, ct_pp, COALESCE(is_stage, 0) AS is_stage, plafond_groupe
      FROM cours WHERE ue_num = ? AND annee_scolaire = ? AND cours_code IS NOT NULL
        AND (ct_pp IS NULL OR ct_pp <> 'Z')          -- Z : ni planifié, ni compté
      ORDER BY cours_code`).all(u.ue_num, annee).map(c => {
      const gc = ov ? db.prepare(`SELECT * FROM grille_cours
        WHERE organisation_id = ? AND cours_code = ?`).get(ov.id, c.cours_code) : null;
      const activites = gc ? db.prepare(`
        SELECT ga.*, at.libelle AS activite_nom, at.section AS activite_section, at.role AS activite_role
        FROM grille_activite ga LEFT JOIN activite_type at ON at.id = ga.activite_id
        WHERE ga.grille_cours_id = ? ORDER BY ga.ordre, ga.id`).all(gc.id) : [];
      return {
        ...c,
        date_debut: gc?.date_debut || null, date_fin: gc?.date_fin || null,
        sem_debut: semaineDe(semaines, gc?.date_debut || o?.date_debut),
        sem_fin: semaineDe(semaines, gc?.date_fin || o?.date_fin),
        autonomie_placee: gc ? Number(gc.autonomie_placee) || 0 : 0,
        /* `organise` dit si ce cours a déjà été ouvert dans la grille. Il ne
           commande plus la proposition — c'est la PRÉSENCE DE LIGNES qui la
           commande, côté écran : un cours ouvert puis vidé se rouvrait sinon à
           zéro. Le champ reste parce qu'il distingue « jamais touché » de
           « organisé », ce que le nombre de lignes ne dit pas. */
        organise: !!gc,
        evaluation_mode: gc ? (gc.evaluation_mode || 'examen') : 'examen',
        activites,
      };
    });

    const perTotal = cours.reduce((t, c) => t + (Number(c.cours_per) || 0), 0);
    const semDeb = semaineDe(semaines, o?.date_debut);
    const semFin = semaineDe(semaines, o?.date_fin);
    /* L'ÉPAISSEUR EST L'INTENSITÉ, ET ELLE NE SE TAIT JAMAIS.
     *
     * Les périodes rapportées aux semaines de COURS traversées — on ne compte
     * pas les congés, sinon une unité qui enjambe Noël paraîtrait plus légère
     * qu'elle n'est.
     *
     * MAIS ELLE NE PEUT PAS DÉPENDRE DES SEULES DATES ENCODÉES. Tant qu'une
     * unité n'avait pas ses dates, il n'y avait pas d'assiette, donc pas
     * d'intensité, donc une barre au minimum : les unités pas encore posées
     * — c'est-à-dire précisément celles qu'on vient planifier — se ressemblaient
     * toutes, la plus lourde comme la plus légère. Or on en sait assez pour
     * répondre : le dossier dit le QUADRIMESTRE, et le calendrier dit combien
     * de semaines de cours ce quadrimestre porte.
     *
     * Deux assiettes, dans cet ordre : les DATES quand elles sont encodées —
     * c'est ce qu'on a décidé pour cette unité —, le QUADRIMESTRE sinon.
     * L'écran dit laquelle a servi : une épaisseur calculée sur une hypothèse
     * ne doit pas se lire comme une épaisseur mesurée. */
    const semainesCoursEntre = (a, b) => semaines.filter(
      s => s.semaine_num >= a && s.semaine_num <= b && s.type === 'cours').length;

    let semCours = 0;
    let assiette = null;
    if (semDeb && semFin) {
      semCours = semainesCoursEntre(semDeb, semFin);
      if (semCours > 0) assiette = 'dates';
    }
    if (!semCours) {
      /* LE QUADRIMESTRE VIENT DU DOSSIER (`ue_quad`), la coupure du CALENDRIER.
         Elle se déduit de la plus longue suite de semaines sans cours au milieu
         de l'année : c'est ce qui sépare Q1 de Q2, et on ne la saisit pas une
         seconde fois. Une unité annuelle, ou dont le quadrimestre n'est pas
         renseigné, s'étale sur toutes les semaines de cours. */
      const q0 = String(u.ue_quad ?? '').trim().toUpperCase();
      // « Q1 », « 1 », « Q1/Q2 » : un seul quadrimestre borne, deux ou AN laissent toute l'année.
      const q = /1/.test(q0) && !/2/.test(q0) ? '1' : /2/.test(q0) && !/1/.test(q0) ? '2' : '';
      const toutes = semaines.filter(s => s.type === 'cours').map(s => s.semaine_num);
      let fenetre = toutes;
      if (toutes.length) {
        const coupure = coupureQuadri(semaines);
        if (q === '1') fenetre = toutes.filter(n => n <= coupure);
        else if (q === '2') fenetre = toutes.filter(n => n > coupure);
      }
      semCours = fenetre.length;
      if (semCours > 0) assiette = 'quadrimestre';
    }
    const perSemaine = semCours > 0 ? Math.round((perTotal / semCours) * 10) / 10 : null;

    /* LE NOMBRE D'ÉTUDIANTS DE CETTE ORGANISATION. Les groupes font foi quand
       les cours de l'UE sont répartis ; sinon l'inscription (sans organisation = la 1). */
    const parGroupes = db.prepare(`SELECT COUNT(DISTINCT g.etudiant_id) n, COUNT(*) lignes FROM etudiant_cours_groupe g
        JOIN etudiant e ON e.id = g.etudiant_id AND COALESCE(e.actif, 1) = 1
        WHERE g.annee_scolaire = ? AND COALESCE(g.num_organisation, 1) = ?
          AND g.cours_code IN (SELECT cours_code FROM cours WHERE annee_scolaire = ? AND ue_num = ?)`).get(annee, num, annee, u.ue_num);
    const repartie = db.prepare(`SELECT 1 FROM etudiant_cours_groupe WHERE annee_scolaire = ?
        AND cours_code IN (SELECT cours_code FROM cours WHERE annee_scolaire = ? AND ue_num = ?) LIMIT 1`).get(annee, annee, u.ue_num);
    const inscrits = db.prepare(`SELECT COUNT(DISTINCT i.etudiant_id) n FROM etudiant_inscription i
        JOIN etudiant e ON e.id = i.etudiant_id AND COALESCE(e.actif, 1) = 1
        WHERE i.annee_scolaire = ? AND i.ue_num = ? AND (? = 1 OR COALESCE(i.num_organisation, 1) = ?)`).get(annee, u.ue_num, toutes.length > 1 ? 0 : 1, num).n;
    const nbEtudiants = repartie ? parGroupes.n : inscrits;

    return {
      ...u,
      nb_etudiants: nbEtudiants, etudiants_selon: repartie ? 'groupes' : 'inscriptions',
      // La classe de CETTE organisation : la sienne si elle en a une, sinon celle de l'UE.
      // Sa cohorte d'abord (le schéma de cette cohorte), puis une classe posée à la main, puis celle de l'UE.
      ue_niv: ((Number(o?.cohorte) > 1 ? placementsSection(section, annee, o.cohorte)[u.ue_num]?.bloc : null) || o?.bloc || u.ue_niv || '').toUpperCase(),
      bloc_propre: o?.bloc || null, bloc_ue: u.ue_niv || '', cohorte: Number(o?.cohorte) || 1,
      hors_schema: Number(o?.cohorte) > 1 && !placementsSection(section, annee, o.cohorte)[u.ue_num],
      num_organisation: num, nb_organisations: toutes.length, cle: toutes.length > 1 ? `${u.ue_num}#${num}` : String(u.ue_num),
      verre_repris: ov !== o,
      organisation_id: o?.id || null,
      date_debut: o?.date_debut || null, date_fin: o?.date_fin || null,
      stage: cours.some(c => c.is_stage), stage_bloquant: !!o?.stage_bloquant, cours_pendant_conges: !!o?.cours_pendant_conges,
      autonomie_reservee: Number(o?.autonomie_reservee) || 0, autonomie_motif: o?.autonomie_motif || null,
      nb_semaines: o?.nb_semaines ?? null,
      sem_debut: semDeb, sem_fin: semFin,
      // Vide, l'unité n'est pas encore posée dans l'année : c'est ce que la
      // grille sert à compléter, et l'écran doit le dire plutôt que d'inventer.
      planifiee: !!(o && o.date_debut && o.date_fin),
      per_total: perTotal, per_semaine: perSemaine,
      // Sur quoi l'intensité a été calculée — l'écran le dit, pour qu'une
      // épaisseur supposée ne se lise pas comme une épaisseur mesurée.
      intensite_assiette: assiette, semaines_cours: semCours,
      cours,
      controle: controlerUE(annee, section, u.ue_num),
    };
  }));

  /* UNE PÉRIODE N'EST PAS UNE HEURE, ET LA DURÉE NE SE DEVINE PAS.
     Cinquante minutes chez nous, mais c'est un RÉGLAGE (`planning.periode_minutes`,
     Configuration → Planification) : l'écrire en dur ici en ferait une seconde
     source, et le jour où il change c'est la grille qui aurait tort en silence.
     Le planificateur le sert à l'écran, qui convertit sans rien décider. */
  let periodeMinutes = 50;
  try {
    const p = db.prepare("SELECT valeur FROM parametre WHERE cle = 'planning.periode_minutes'").get();
    if (p && Number(p.valeur) > 0) periodeMinutes = Number(p.valeur);
  } catch { /* paramètre absent : la valeur de la maison */ }

  /* TROIS PÉRIODES POUR L'EXAMEN, LA CORRECTION ET LA VISITE DES COPIES —
     c'est l'usage de la maison, donc un RÉGLAGE et non une constante du code.
     Écrit en dur, il aurait rejoint la liste des décisions invisibles et
     indiscutables que ce projet passe son temps à déterrer. */
  let evalPeriodes = 3;
  try {
    const p = db.prepare("SELECT valeur FROM parametre WHERE cle = 'planning.evaluation_periodes'").get();
    if (p && Number(p.valeur) >= 0) evalPeriodes = Number(p.valeur);
  } catch { /* paramètre absent : l'usage de la maison */ }
  let evalActiviteId = null;
  let matiereId = null;
  try {
    evalActiviteId = db.prepare("SELECT id FROM activite_type WHERE role = 'evaluation'").get()?.id ?? null;
    /* LA MATIÈRE : la première activité de la maison qui n'est pas
       l'évaluation — « Théorie » chez nous. C'est ce que la grille propose
       pour le corps du cours, parce qu'un cours est donné : ouvrir la fenêtre
       sur zéro période obligeait à retaper ce que le dossier pédagogique sait
       déjà, et affichait « il manque 64 » sur un cours dont personne n'avait
       encore rien dit. */
    matiereId = db.prepare(`SELECT id FROM activite_type
      WHERE section IS NULL AND (role IS NULL OR role <> 'evaluation')
      ORDER BY ordre, id LIMIT 1`).get()?.id ?? null;
  } catch { /* pas encore migré */ }

  res.json({ annee, section, semaines, periode_minutes: periodeMinutes,
    evaluation: { activite_id: evalActiviteId, matiere_id: matiereId, periodes: evalPeriodes },
    ues: sortie });
});

/**
 * POSER UNE UNITÉ DANS L'ANNÉE.
 * On écrit dans `organisation_ue` — la table des dates d'UE, celle que l'écran
 * « Dates des UE » remplit déjà. Une seule vérité par fait.
 */
r.put('/ue', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req);
  const section = String(b.section || '').trim();
  const ueNum = Number(b.ue_num);
  if (!section || !ueNum) return res.status(400).json({ error: 'section et ue_num requis' });

  /* LES DATES D'UNE UE ONT UNE RÈGLE, QUELLE QUE SOIT LA PORTE : celle de
     « Dates des UE » (PUT /annuel/dates-ue) — le périmètre de section, la fin après le
     début, et pour la coordination une DEMANDE que la direction valide. Le laboratoire
     écrivait directement, sans aucune des trois. */
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const a = k => Object.prototype.hasOwnProperty.call(b, k);
  if ((a('date_debut') || a('date_fin')) && b.date_debut && b.date_fin && b.date_fin < b.date_debut) {
    return res.status(400).json({ error: 'La date de fin précède la date de début.' });
  }
  const o = organisationDe(annee, section, ueNum, true, Number(b.num_organisation) || null);
  if (!o) return res.status(500).json({ error: "L'organisation de l'unité n'a pas pu être ouverte." });

  let demande = null;
  if ((a('date_debut') || a('date_fin')) && exigeValidation(req.user)) {
    demande = deposerDemande({ type: 'date_ue', operation: 'modifier', cible_id: o.id, section, annee_scolaire: annee,
      libelle: `Dates de l'UE ${ueNum}${(o.num_organisation || 1) > 1 ? ` (organisation ${o.num_organisation})` : ''}`,
      avant: { date_debut: o.date_debut, date_fin: o.date_fin },
      apres: { date_debut: a('date_debut') ? (b.date_debut || null) : o.date_debut, date_fin: a('date_fin') ? (b.date_fin || null) : o.date_fin },
      user: req.user });
  }
  // Seuls les champs ENVOYÉS changent : cocher « stage bloquant » ne vide pas les dates.
  if ((a('date_debut') || a('date_fin')) && !demande) {
    db.prepare(`UPDATE organisation_ue SET date_debut = ?, date_fin = ?, nb_semaines = ?
      WHERE id = ?`).run(b.date_debut || null, b.date_fin || null,
        b.nb_semaines != null ? Number(b.nb_semaines) : o.nb_semaines, o.id);
  }
  if (a('stage_bloquant')) db.prepare('UPDATE organisation_ue SET stage_bloquant = ? WHERE id = ?').run(b.stage_bloquant ? 1 : 0, o.id);
  if (a('cours_pendant_conges')) db.prepare('UPDATE organisation_ue SET cours_pendant_conges = ? WHERE id = ?').run(b.cours_pendant_conges ? 1 : 0, o.id);
  if (a('autonomie_reservee')) {
    const v = Math.max(0, Number(b.autonomie_reservee) || 0), motif = String(b.autonomie_motif || '').trim();
    if (v > 0 && !motif) return res.status(400).json({ error: 'Mettre de l’autonomie de côté demande un motif.' });
    db.prepare('UPDATE organisation_ue SET autonomie_reservee = ?, autonomie_motif = ? WHERE id = ?').run(v, v > 0 ? motif : null, o.id);
  }

  res.json({ ok: true, controle: controlerUE(annee, section, ueNum),
    ...(demande ? { en_attente: true, message: demande.message } : {}) });
});

/**
 * La découpe d'un cours : ses activités et sa part d'autonomie.
 * On remplace le lot — une découpe est un tout, la corriger ligne à ligne
 * laisserait des activités orphelines d'un état antérieur.
 */
r.put('/cours', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req);
  const section = String(b.section || '').trim();
  const ueNum = Number(b.ue_num);
  const code = String(b.cours_code || '').trim();
  if (!section || !ueNum || !code) {
    return res.status(400).json({ error: 'section, ue_num et cours_code requis' });
  }

  let repli = { applique: false, periodes: 0 };
  try { db.transaction(() => {
    const o = organisationDe(annee, section, ueNum, true, Number(b.num_organisation) || null);
    /* LA PREMIÈRE DÉCOUPE PROPRE D'UNE ORGANISATION DÉDOUBLÉE : son verre était celui
       de l'organisation 1 ; on le recopie d'abord en entier, sinon les autres cours
       paraîtraient vides dès qu'on en retouche un. */
    if ((o.num_organisation || 1) > 1 && !db.prepare('SELECT 1 FROM grille_cours WHERE organisation_id = ? LIMIT 1').get(o.id)) {
      const p1 = organisationDe(annee, section, ueNum);
      if (p1 && p1.id !== o.id) for (const g of db.prepare('SELECT * FROM grille_cours WHERE organisation_id = ?').all(p1.id)) {
        const id = db.prepare('INSERT INTO grille_cours (organisation_id, cours_code, date_debut, date_fin, autonomie_placee, evaluation_mode) VALUES (?,?,?,?,?,?)')
          .run(o.id, g.cours_code, null, null, g.autonomie_placee, g.evaluation_mode).lastInsertRowid;
        for (const a of db.prepare('SELECT * FROM grille_activite WHERE grille_cours_id = ?').all(g.id))
          db.prepare('INSERT INTO grille_activite (grille_cours_id, activite_id, periodes, vu_etudiant, ordre, groupes, nature, type_local_id, max_groupe) VALUES (?,?,?,?,?,?,?,?,?)')
            .run(id, a.activite_id, a.periodes, a.vu_etudiant, a.ordre, a.groupes, a.nature ?? null, a.type_local_id ?? null, a.max_groupe ?? null);
      }
    }
    /* Le mode d'évaluation : 'examen' (le défaut) ou 'continue'. Toute autre
       valeur est ramenée au défaut — un mode inconnu écrit en base ferait
       disparaître la proposition sans que rien ne le dise. */
    const mode = ['continue', 'controles'].includes(b.evaluation_mode) ? b.evaluation_mode : 'examen';
    db.prepare(`INSERT INTO grille_cours
        (organisation_id, cours_code, date_debut, date_fin, autonomie_placee, evaluation_mode)
      VALUES (?,?,?,?,?,?)
      ON CONFLICT(organisation_id, cours_code) DO UPDATE SET
        date_debut = excluded.date_debut, date_fin = excluded.date_fin,
        autonomie_placee = excluded.autonomie_placee,
        evaluation_mode = excluded.evaluation_mode`)
      .run(o.id, code, b.date_debut || null, b.date_fin || null,
           Number(b.autonomie_placee) || 0, mode);

    const gc = db.prepare(`SELECT id FROM grille_cours
      WHERE organisation_id = ? AND cours_code = ?`).get(o.id, code);

    if (Array.isArray(b.activites)) {
      /* ON NE SUPPRIME PAS UN COURS, DONC ON NE L'ENREGISTRE PAS À ZÉRO.
       *
       * Le cours vient du dossier pédagogique : il existe, qu'on l'ait découpé
       * ou non. Vider ses activités n'était pourtant pas empêché — on retirait
       * les lignes, on enregistrait, et le cours se retrouvait à zéro période
       * avec un contrôle qui le déclarait en règle. AU PIRE, ON REVIENT AU
       * CONTENU DU COURS : le dossier dit combien il porte, et c'est ce qu'on
       * réécrit, en une ligne de matière. On ne perd pas le cours, on perd
       * seulement le découpage qu'on venait d'effacer — et la réponse le dit,
       * pour que l'écran ne fasse pas semblant d'avoir enregistré autre chose. */
      /* Une activité posée sans temps (première étape de la conception) ou une évaluation continue à 0 se garde : le contrôle
         la signale. Le repli ne vaut que pour un cours sans aucune activité. */
      const utiles = b.activites.filter(a => a.activite_id && (Number(a.periodes) || 0) >= 0);

      let lignes = utiles;
      if (!utiles.length) {
        const dp = Number(db.prepare(`SELECT cours_per FROM cours
          WHERE ue_num = ? AND cours_code = ? AND annee_scolaire = ?`)
          .get(ueNum, code, annee)?.cours_per) || 0;
        const matiere = db.prepare(`SELECT id FROM activite_type
          WHERE section IS NULL AND (role IS NULL OR role <> 'evaluation')
          ORDER BY ordre, id LIMIT 1`).get()?.id ?? null;
        if (dp > 0 && matiere) {
          lignes = [{ activite_id: matiere, periodes: dp, vu_etudiant: true }];
          repli = { applique: true, periodes: dp };
        }
      }

      /* LES CASES DU CROISEMENT SURVIVENT À LA RÉÉCRITURE : le verre du laboratoire réécrit toutes les activités d'un
         cours ; les locaux et le matériel cochés suivent l'activité qui garde son identifiant, à défaut la première de même type. */
      const anciennes = db.prepare('SELECT id, activite_id, autonomie FROM grille_activite WHERE grille_cours_id = ? ORDER BY ordre, id').all(gc.id);
      // Un écran qui ne connaît pas encore la marque d'autonomie (le verre) la garde par identifiant.
      const marqueDe = new Map(anciennes.map(x => [x.id, x.autonomie === 1 ? 1 : 0]));
      const liensDe = id => ({
        locaux: (() => { try { return db.prepare('SELECT type_local_id v FROM grille_activite_local WHERE grille_activite_id = ?').all(id).map(x => x.v); } catch { return []; } })(),
        materiels: (() => { try { return db.prepare('SELECT materiel_id v FROM grille_activite_materiel WHERE grille_activite_id = ?').all(id).map(x => x.v); } catch { return []; } })(),
      });
      const gardes = anciennes.map(a => ({ ...a, ...liensDe(a.id), pris: false }));
      for (const a of anciennes) {
        try { db.prepare('DELETE FROM grille_activite_local WHERE grille_activite_id = ?').run(a.id); } catch { /* */ }
        try { db.prepare('DELETE FROM grille_activite_materiel WHERE grille_activite_id = ?').run(a.id); } catch { /* */ }
      }
      db.prepare('DELETE FROM grille_activite WHERE grille_cours_id = ?').run(gc.id);
      const ins = db.prepare(`INSERT INTO grille_activite
        (grille_cours_id, activite_id, periodes, vu_etudiant, ordre, groupes, date_debut, date_fin, nature, type_local_id, max_groupe, autonomie, groupes_force, local_nom)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      const NATURES = ['enseignement', 'remediation', 'evaluation', 'seconde_session'];
      const jour = d => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d) : null);
      lignes.forEach((a, i) => {
        const d = jour(a.date_debut), f = jour(a.date_fin);
        const nouveau = ins.run(gc.id, a.activite_id ? Number(a.activite_id) : null,
                Number(a.periodes) || 0, a.vu_etudiant === false ? 0 : 1, i,
                Math.max(1, Math.min(30, Math.round(Number(a.groupes) || 1))),
                d, f && d && f < d ? d : f,
                NATURES.includes(a.nature) ? a.nature : null,
                a.type_local_id ? Number(a.type_local_id) : null,
                a.max_groupe ? Math.max(1, Math.round(Number(a.max_groupe))) : null,
                a.autonomie !== undefined ? (a.autonomie ? 1 : 0) : (marqueDe.get(Number(a.id)) || 0),
                a.groupes_force ? Math.max(1, Math.min(30, Math.round(Number(a.groupes_force)))) : null,
                a.local_nom ? String(a.local_nom).slice(0, 120) : null).lastInsertRowid;
        const g = gardes.find(x => !x.pris && a.id && x.id === Number(a.id))
          || gardes.find(x => !x.pris && Number(x.activite_id) === Number(a.activite_id));
        if (g) g.pris = true;
        // Un local choisi dans le verre remplace les cases du croisement, comme le simulateur ; sinon elles suivent l'activité.
        if (a.local_choisi) {
          try { if (a.type_local_id) db.prepare('INSERT OR IGNORE INTO grille_activite_local (grille_activite_id, type_local_id) VALUES (?,?)').run(nouveau, Number(a.type_local_id)); } catch { /* */ }
          if (g) try { for (const v of g.materiels) db.prepare('INSERT OR IGNORE INTO grille_activite_materiel (grille_activite_id, materiel_id) VALUES (?,?)').run(nouveau, v); } catch { /* */ }
        } else if (g) {
          try { for (const v of g.locaux) db.prepare('INSERT OR IGNORE INTO grille_activite_local (grille_activite_id, type_local_id) VALUES (?,?)').run(nouveau, v); } catch { /* */ }
          try { for (const v of g.materiels) db.prepare('INSERT OR IGNORE INTO grille_activite_materiel (grille_activite_id, materiel_id) VALUES (?,?)').run(nouveau, v); } catch { /* */ }
        }
      });
      // L'autonomie = ses activités ; le verre, qui ne les marque pas encore, garde ce qu'il avait posé s'il en demande plus.
      const marquees = b.activites.some(a => a.autonomie !== undefined);
      recalculerAutonomie(gc.id);
      if (Number(b.autonomie_placee) > 0) {
        const f = Number(db.prepare('SELECT autonomie_placee a FROM grille_cours WHERE id = ?').get(gc.id).a) || 0;
        if (Number(b.autonomie_placee) > f) db.prepare('UPDATE grille_cours SET autonomie_placee = ? WHERE id = ?').run(Number(b.autonomie_placee), gc.id);
      }
    }
  })(); } catch (e) { return res.status(e.statut || 500).json({ error: e.message }); }

  res.json({ ok: true, repli, controle: controlerUE(annee, section, ueNum) });
});

/**
 * REMPLIR LES VERRES DEPUIS LES ATTRIBUTIONS. Pour chaque cours de l'unité : ses activités, leur
 * nombre de groupes (les codes de groupe distincts) et leurs périodes — côté
 * enseignant, la somme de tous les groupes ; l'étudiant en vit le total divisé par
 * les groupes. On lit l'organisation de la SECTION seulement (l'organisation 2 de
 * la 282 est celle d'orthoptie), sans les lignes Z ni les remplacements (la ligne
 * remplacée porte déjà les périodes du groupe). Un cours déjà découpé n'est
 * remplacé que si on le demande ; rien ne s'écrit sans le compte rendu d'abord.
 */
function propositionDepuisAttributions(annee, section, ueNum, org = 1) {
  let matiere = null;
  try { matiere = db.prepare(`SELECT id FROM activite_type WHERE section IS NULL AND (role IS NULL OR role <> 'evaluation') ORDER BY ordre, id LIMIT 1`).get()?.id ?? null; } catch { /* */ }
  const lignes = db.prepare(`SELECT a.code_cours, a.activite_id, a.code, COALESCE(a.periodes_attribuees, 0) AS p,
      COALESCE(a.autonomie_attribuee, 0) AS au, t.libelle
    FROM attribution a LEFT JOIN activite_type t ON t.id = a.activite_id
    WHERE a.annee_scolaire = ? AND a.ue_num = ? AND COALESCE(a.num_organisation, 1) = ?
      AND (a.section = ? OR a.section IS NULL) AND a.code_cours IS NOT NULL
      AND COALESCE(a.type_cours, '') <> 'Z' AND a.remplace_attribution_id IS NULL`).all(annee, ueNum, org, section);
  /* LE VERRE SUIT LE RÉEL :
     dans une activité à plusieurs groupes, chaque groupe reçoit ce que reçoit le groupe le mieux servi (lib/reelAttributions.js) —
     un groupe à « 0 p. + 7 d'autonomie » sur papier suit en réalité ses TP. Les attributions (les papiers) ne bougent pas ; l'écart
     se lit dans Attributions et dans la fiche de l'UE. */
  const reel = reelParCours(lignes.map(l => ({ ...l, activite_id: l.activite_id || matiere })));
  const locaux = localDesCours(annee, section, ueNum);
  const r2 = x => Math.round(x * 100) / 100;
  return Object.entries(reel).map(([cours_code, r]) => {
    const loc = locaux.get(cours_code) || null;
    const activites = [];
    for (const a of r.activites) {
      const g = Math.max(1, a.groupes);
      const base = { activite_id: a.activite_id, activite_nom: a.nom || 'Théorie', groupes: g, type_local: loc };
      if (a.reel_per > 0) activites.push({ ...base, periodes: r2(a.reel_per), par_etudiant: a.per });
      if (a.reel_aut > 0) activites.push({ ...base, periodes: r2(a.reel_aut), par_etudiant: a.aut, autonomie: true });
    }
    return { cours_code, activites, local: loc, papier: { periodes: r.papier_per, autonomie: r.papier_aut }, reel: { periodes: r.reel_per, autonomie: r.reel_aut } };
  }).filter(c => c.activites.length);
}
/** Le type de local de chaque cours d'une UE, lu de l'horaire de l'année : le local le plus employé, son type (`local.type`). */
function localDesCours(annee, section, ueNum) {
  const res = new Map();
  try {
    const rows = db.prepare(`SELECT h.cours_code, h.local_texte, COUNT(*) n FROM horaire_seance h
      WHERE h.annee_scolaire = ? AND h.ue_num = ? AND COALESCE(h.annule, 0) = 0 AND COALESCE(h.local_texte, '') <> ''
        AND (h.section = ? OR h.section IS NULL) GROUP BY h.cours_code, h.local_texte ORDER BY n DESC`).all(annee, ueNum, section);
    const typeDe = db.prepare('SELECT type FROM local WHERE nom = ? COLLATE NOCASE');
    const compte = new Map();
    for (const r of rows) {
      // « P.1.01 + P.1.04 » : le premier local fait foi.
      const nom = String(r.local_texte).split('+')[0].trim();
      const type = typeDe.get(nom)?.type;
      if (!type) continue;
      if (!compte.has(r.cours_code)) compte.set(r.cours_code, new Map());
      const c = compte.get(r.cours_code);
      c.set(type, (c.get(type) || 0) + r.n);
    }
    for (const [cours, c] of compte) res.set(cours, [...c.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  } catch { /* horaire ou locaux absents */ }
  return res;
}
/** L'identifiant du type de local de la section ; créé s'il manque (capacité = le plus grand local de ce type). */
function typeLocalSection(section, libelle) {
  if (!libelle) return null;
  const t = db.prepare('SELECT id FROM simu_type_local WHERE section = ? AND libelle = ? COLLATE NOCASE').get(section, libelle);
  if (t) return t.id;
  const cap = Number(db.prepare('SELECT MAX(places) m FROM local WHERE type = ?').get(libelle)?.m) || 0;
  const ordre = Number(db.prepare('SELECT MAX(ordre) m FROM simu_type_local WHERE section = ?').get(section)?.m) || 0;
  return db.prepare('INSERT INTO simu_type_local (section, libelle, capacite, ordre) VALUES (?,?,?,?)').run(section, libelle, cap, ordre + 1).lastInsertRowid;
}

/* DÉDOUBLER UNE UE : une organisation de plus, sans dates — on la pose ensuite dans
   l'année. Son verre est celui de la première tant qu'on ne le découpe pas. */
r.post('/organisation', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req), section = String(b.section || '').trim(), ueNum = Number(b.ue_num);
  if (!section || !ueNum) return res.status(400).json({ error: 'section et ue_num requis' });
  organisationDe(annee, section, ueNum, true);
  const n = (db.prepare('SELECT MAX(COALESCE(num_organisation, 1)) m FROM organisation_ue WHERE annee_scolaire = ? AND section = ? AND ue_num = ?').get(annee, section, ueNum).m || 1) + 1;
  db.prepare('INSERT INTO organisation_ue (ue_num, section, annee_scolaire, num_organisation) VALUES (?,?,?,?)').run(ueNum, section, annee, n);
  res.json({ ok: true, num_organisation: n });
});
/* LA CLASSE D'UNE ORGANISATION : BA2 pour l'org 2 de l'UE 77, quand l'UE est en BA1.
   Vide = le bloc que la section donne à l'UE (schéma de capitalisation). */
r.put('/organisation/bloc', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req), section = String(b.section || '').trim(), ueNum = Number(b.ue_num), n = Number(b.num_organisation) || 1;
  const bloc = String(b.bloc || '').toUpperCase().trim();
  if (!section || !ueNum) return res.status(400).json({ error: 'section et ue_num requis' });
  if (bloc && !/^(BA|BE)\d+$|^FC$/.test(bloc)) return res.status(400).json({ error: 'classe attendue : BA1, BA2, BA3…, BE1… ou FC' });
  // L'organisation 1 naît au besoin ; une autre ne se crée que par « Dédoubler ».
  const o = organisationDe(annee, section, ueNum, n === 1, n);
  if (!o) return res.status(404).json({ error: `L’UE ${ueNum} n’a pas d’organisation ${n}.` });
  db.prepare('UPDATE organisation_ue SET bloc = ? WHERE id = ?').run(bloc || null, o.id);
  res.json({ ok: true, bloc: bloc || null });
});

/* LA COHORTE D'UNE ORGANISATION. */
r.put('/organisation/cohorte', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req), section = String(b.section || '').trim(), ueNum = Number(b.ue_num), n = Number(b.num_organisation) || 1;
  const coh = Math.max(1, Number(b.cohorte) || 1);
  if (!section || !ueNum) return res.status(400).json({ error: 'section et ue_num requis' });
  const o = organisationDe(annee, section, ueNum, n === 1, n);
  if (!o) return res.status(404).json({ error: `L’UE ${ueNum} n’a pas d’organisation ${n}.` });
  db.prepare('UPDATE organisation_ue SET cohorte = ? WHERE id = ?').run(coh > 1 ? coh : null, o.id);
  const place = coh > 1 ? placementsSection(section, annee, coh)[ueNum] : null;
  res.json({ ok: true, cohorte: coh, hors_schema: coh > 1 && !place, bloc: place?.bloc || null });
});

/* RETIRER UNE ORGANISATION : seulement la dernière, et seulement si aucune
   attribution ni aucun étudiant n'y est rattaché — sinon on effacerait ce qui la fait vivre. */
r.delete('/organisation', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req), section = String(b.section || '').trim(), ueNum = Number(b.ue_num), n = Number(b.num_organisation);
  if (!section || !ueNum || !(n > 1)) return res.status(400).json({ error: 'section, ue_num et une organisation au-delà de la première' });
  const max = db.prepare('SELECT MAX(COALESCE(num_organisation, 1)) m FROM organisation_ue WHERE annee_scolaire = ? AND section = ? AND ue_num = ?').get(annee, section, ueNum).m;
  if (n !== max) return res.status(400).json({ error: `Seule la dernière organisation (${max}) se retire.` });
  const attr = db.prepare('SELECT COUNT(*) n FROM attribution WHERE annee_scolaire = ? AND ue_num = ? AND COALESCE(num_organisation, 1) = ?').get(annee, ueNum, n).n;
  const etu = db.prepare('SELECT COUNT(*) n FROM etudiant_inscription WHERE annee_scolaire = ? AND ue_num = ? AND num_organisation = ?').get(annee, ueNum, n).n;
  if (attr || etu) return res.status(409).json({ error: `L’organisation ${n} porte ${attr} attribution(s) et ${etu} étudiant(s) : elle ne se retire pas.` });
  const o = organisationDe(annee, section, ueNum, false, n);
  db.transaction(() => {
    db.prepare('DELETE FROM grille_activite WHERE grille_cours_id IN (SELECT id FROM grille_cours WHERE organisation_id = ?)').run(o.id);
    db.prepare('DELETE FROM grille_cours WHERE organisation_id = ?').run(o.id);
    db.prepare('DELETE FROM organisation_ue WHERE id = ?').run(o.id);
  })();
  res.json({ ok: true });
});

/* L'ORGANISATION DE BASE. Lucie PROPOSE des dates pour chaque
   UE de la section ; on retouche ensuite dans l'année. Les règles, dans l'ordre :
     · le QUADRIMESTRE du dossier (`ue_quad`) borne l'UE ; sans quadrimestre, toute l'année ;
     · un PRÉREQUIS du même bloc (schéma de capitalisation, `ue_prerequis`, légal
       ou interne) se termine AVANT que l'UE qui en dépend commence : la fenêtre se
       découpe en autant de tranches que la plus longue chaîne ;
     · une UE sans lien avec aucune autre court sur toute sa fenêtre ;
     · l'ÉPREUVE INTÉGRÉE se place en dernier, après tout le reste du bloc ;
     · seule l'organisation 1 est proposée : celle d'une UE dédoublée dépend des
       cohortes (stages alternés), elle se pose à la main.
   Ce que la proposition ne peut pas tenir (un prérequis au Q2 pour une UE du Q1,
   une boucle) se NOMME. Compte rendu d'abord ; des dates déjà posées ne sont
   remplacées que sur demande, après une sauvegarde du laboratoire. */
function organisationDeBase(annee, section) {
  const semaines = semainesDe(annee);
  const cours = semaines.filter(s => s.type === 'cours');
  const coupure = coupureQuadri(semaines);
  const fen = { '1': cours.filter(s => s.semaine_num <= coupure), '2': cours.filter(s => s.semaine_num > coupure), '': cours };
  // Bloc et quadrimestre prévus : ceux que la section donne à l'UE cette année.
  const plac = placementsSection(section, annee);
  const ues = db.prepare(`SELECT ue_num, MAX(ue_nom) ue_nom, MAX(COALESCE(is_epreuve_integree, 0)) ei FROM ue
      WHERE annee_scolaire = ? AND ue_num IN (SELECT value FROM json_each(?)) GROUP BY ue_num ORDER BY ue_num`).all(annee, JSON.stringify(Object.keys(plac).map(Number)))
    .map(u => ({ ...u, bloc: (plac[u.ue_num]?.bloc || '').toUpperCase(), quad: plac[u.ue_num]?.quad || '' }));
  // La ligne annuelle l'emporte quand elle existe (deux sources pour un même fait, CLAUDE.md).
  const eiAnnuelle = new Map(lire('SELECT ue_num, actif FROM ue_epreuve_integree WHERE annee_scolaire = ?', annee).map(x => [x.ue_num, !!x.actif]));
  for (const u of ues) u.ei = eiAnnuelle.has(u.ue_num) ? eiAnnuelle.get(u.ue_num) : !!u.ei;
  const parNum = new Map(ues.map(u => [u.ue_num, u]));
  const liens = lire('SELECT ue_num, prerequis_num FROM ue_prerequis WHERE section IS NULL OR section = ?', section)
    .filter(l => parNum.has(l.ue_num) && parNum.has(l.prerequis_num) && parNum.get(l.ue_num).bloc === parNum.get(l.prerequis_num).bloc);
  const avant = new Map(), apres = new Map();
  for (const l of liens) {
    if (!avant.has(l.ue_num)) avant.set(l.ue_num, new Set()); avant.get(l.ue_num).add(l.prerequis_num);
    if (!apres.has(l.prerequis_num)) apres.set(l.prerequis_num, new Set()); apres.get(l.prerequis_num).add(l.ue_num);
  }
  const alertes = [];
  const quadDe = u => (u.quad === '1' || u.quad === '2') ? u.quad : '';
  const propositions = [];
  for (const bloc of [...new Set(ues.map(u => u.bloc))]) {
    const duBloc = ues.filter(u => u.bloc === bloc && !u.ei);
    // La profondeur dans la chaîne, PAR FENÊTRE : un prérequis du Q1 ne retarde pas une UE du Q2.
    const prof = new Map();
    const calc = (n, vus = new Set()) => {
      if (prof.has(n)) return prof.get(n);
      if (vus.has(n)) { alertes.push(`Boucle de prérequis autour de l’UE ${n}`); return 0; }
      vus.add(n);
      const u = parNum.get(n);
      const ps = [...(avant.get(n) || [])].map(p => parNum.get(p)).filter(p => p && !p.ei && quadDe(p) === quadDe(u));
      const d = ps.length ? 1 + Math.max(...ps.map(p => calc(p.ue_num, vus))) : 0;
      prof.set(n, d); return d;
    };
    duBloc.forEach(u => calc(u.ue_num));
    for (const u of duBloc) for (const p of avant.get(u.ue_num) || []) {
      const pu = parNum.get(p);
      if (pu && quadDe(pu) === '2' && quadDe(u) === '1') alertes.push(`UE ${u.ue_num} (Q1) dépend de l’UE ${p}, donnée au Q2 : le dossier les place à l’envers`);
    }
    for (const q of ['1', '2', '']) {
      const lot = duBloc.filter(u => quadDe(u) === q);
      if (!lot.length) continue;
      const w = fen[q]; if (!w.length) continue;
      const etages = 1 + Math.max(0, ...lot.map(u => prof.get(u.ue_num) || 0));
      for (const u of lot) {
        const lie = (avant.get(u.ue_num)?.size || 0) + (apres.get(u.ue_num)?.size || 0) > 0;
        let de = 0, fin = w.length - 1, raison = q ? `Q${q}` : 'toute l’année';
        if (lie && etages > 1) {
          const d = prof.get(u.ue_num) || 0;
          de = Math.floor(d * w.length / etages); fin = Math.max(de, Math.floor((d + 1) * w.length / etages) - 1);
          const ps = [...(avant.get(u.ue_num) || [])].filter(p => quadDe(parNum.get(p)) === q);
          raison += ps.length ? ` · après l’UE ${ps.join(', ')}` : ` · avant l’UE ${[...(apres.get(u.ue_num) || [])].join(', ')}`;
        }
        propositions.push({ ue_num: u.ue_num, ue_nom: u.ue_nom, bloc, date_debut: w[de].date_debut, date_fin: w[fin].date_fin || w[fin].date_debut, raison });
      }
    }
    // L'épreuve intégrée : les dernières semaines de cours, après tout le reste du bloc.
    for (const u of ues.filter(x => x.bloc === bloc && x.ei)) {
      const n = Math.min(4, cours.length), w = cours.slice(-n);
      if (w.length) propositions.push({ ue_num: u.ue_num, ue_nom: u.ue_nom, bloc, date_debut: w[0].date_debut, date_fin: w[w.length - 1].date_fin || w[w.length - 1].date_debut, raison: 'épreuve intégrée · en dernier' });
    }
  }
  for (const p of propositions) {
    const o = organisationDe(annee, section, p.ue_num, false, 1);
    p.actuel = o?.date_debut && o?.date_fin ? { de: o.date_debut, fin: o.date_fin } : null;
  }
  return { propositions, alertes: [...new Set(alertes)] };
}
r.post('/organisation-de-base', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req), section = String(b.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const { propositions, alertes } = organisationDeBase(annee, section);
  const remplacer = !!b.remplacer;
  const a_ecrire = propositions.filter(p => remplacer || !p.actuel);
  if (b.simulation !== false) return res.json({ propositions, alertes, a_ecrire: a_ecrire.length, deja_posees: propositions.filter(p => p.actuel).length });
  // La coordination propose : une demande par unité, que la direction valide (même règle que « Dates des UE »).
  if (exigeValidation(req.user)) {
    for (const p of a_ecrire) {
      const o = organisationDe(annee, section, p.ue_num, true, 1);
      deposerDemande({ type: 'date_ue', operation: 'modifier', cible_id: o.id, section, annee_scolaire: annee,
        libelle: `Dates de l'UE ${p.ue_num} — organisation de base`,
        avant: { date_debut: o.date_debut, date_fin: o.date_fin }, apres: { date_debut: p.date_debut, date_fin: p.date_fin }, user: req.user });
    }
    return res.json({ ok: true, ecrit: 0, en_attente: true, deposees: a_ecrire.length,
      message: `${a_ecrire.length} demande(s) transmise(s) : les dates ne changeront qu'après accord de la direction.` });
  }
  let sauvegarde = null;
  if (remplacer && propositions.some(p => p.actuel)) sauvegarde = sauvegarder(annee, section, 'avant l’organisation de base', req.user?.email || null);
  db.transaction(() => {
    for (const p of a_ecrire) {
      const o = organisationDe(annee, section, p.ue_num, true, 1);
      db.prepare('UPDATE organisation_ue SET date_debut = ?, date_fin = ? WHERE id = ?').run(p.date_debut, p.date_fin, o.id);
    }
  })();
  res.json({ ok: true, ecrit: a_ecrire.length, sauvegarde });
});

/* LES UE DÉDOUBLÉES D'UN BLOC : celles qui ont plus d'une organisation., une
   cohorte n'est plus un numéro d'organisation : c'est une cohorte de la section
   (`cohorte`), et chaque organisation dit laquelle elle sert (`organisation_ue.cohorte`). */
function uesDedoublees(annee, section, bloc) {
  return db.prepare(`SELECT o.ue_num, GROUP_CONCAT(DISTINCT COALESCE(o.num_organisation, 1)) orgs FROM organisation_ue o
    WHERE o.annee_scolaire = ? AND o.section = ? AND o.ue_num IN (SELECT value FROM json_each(?))
    GROUP BY o.ue_num HAVING COUNT(DISTINCT COALESCE(o.num_organisation, 1)) > 1 ORDER BY o.ue_num`).all(annee, section, JSON.stringify(uesDuBloc(section, bloc, annee)))
    .map(x => ({ ue_num: x.ue_num, orgs: String(x.orgs).split(',').map(Number).sort() }));
}
/* LA COHORTE DE CHAQUE ÉTUDIANT. Elle s'écrit par
   section ET par année (`etudiant_cohorte`, l'historique reste), et ses conséquences
   suivent : dans chaque UE dédoublée, l'étudiant passe dans l'organisation qui sert sa
   cohorte (`organisation_ue.cohorte`, vide = cohorte 1). La répartition par groupes,
   cours par cours, garde le dernier mot là où elle existe. Compte rendu d'abord. */
try {
  db.exec(`CREATE TABLE IF NOT EXISTS etudiant_cohorte (
    etudiant_id INTEGER NOT NULL, section TEXT NOT NULL, annee_scolaire TEXT NOT NULL, cohorte INTEGER NOT NULL DEFAULT 1,
    maj_le TEXT DEFAULT (datetime('now')), maj_par TEXT, PRIMARY KEY (etudiant_id, section, annee_scolaire))`);
} catch (e) { console.error('[migration] etudiant_cohorte :', e.message); }

/** Organisation qui sert une cohorte dans une UE : { "ue#cohorte": org }. */
function orgsParCohorte(annee, section, ueNums) {
  const m = {};
  if (!ueNums.length) return m;
  for (const o of db.prepare(`SELECT ue_num, COALESCE(num_organisation, 1) org, COALESCE(cohorte, 1) cohorte FROM organisation_ue
      WHERE annee_scolaire = ? AND section = ? AND ue_num IN (${ueNums.map(() => '?').join(',')}) ORDER BY org`).all(annee, section, ...ueNums)) {
    const k = `${o.ue_num}#${o.cohorte}`;
    if (!(k in m)) m[k] = o.org;
  }
  return m;
}

r.get('/cohortes', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || ''), bloc = String(req.query.bloc || '');
  if (!section || !bloc) return res.status(400).json({ error: 'section et bloc requis' });
  const ues = uesDedoublees(annee, section, bloc);
  const nums = ues.map(u => u.ue_num);
  const parCoh = orgsParCohorte(annee, section, nums);
  for (const u of ues) u.cohortes = Object.fromEntries(Object.entries(parCoh).filter(([k]) => k.startsWith(`${u.ue_num}#`)).map(([k, o]) => [k.split('#')[1], o]));
  // Les étudiants du bloc (la cohorte du laboratoire), avec leur organisation par UE dédoublée.
  const base = cohorteBloc(section, bloc, annee).etudiants;
  const ids = base.map(e => e.id);
  const insc = new Map();
  if (ids.length && nums.length) for (const l of db.prepare(`SELECT etudiant_id, ue_num, COALESCE(num_organisation, 1) org FROM etudiant_inscription
      WHERE annee_scolaire = ? AND ue_num IN (${nums.map(() => '?').join(',')})`).all(annee, ...nums)) insc.set(`${l.etudiant_id}|${l.ue_num}`, l.org);
  /* Les groupes font foi : là où les cours de l'UE ont leur répartition, l'organisation se
     LIT des groupes — « 1+2 » quand elle change d'un cours à l'autre (AESI, UE 333). */
  const parGroupes = new Map();
  if (nums.length) for (const g of db.prepare(`SELECT g.etudiant_id, c.ue_num, COALESCE(g.num_organisation, 1) org FROM etudiant_cours_groupe g
      JOIN (SELECT DISTINCT cours_code, ue_num FROM cours WHERE annee_scolaire = ?) c ON c.cours_code = g.cours_code
      WHERE g.annee_scolaire = ? AND c.ue_num IN (${nums.map(() => '?').join(',')})`).all(annee, annee, ...nums)) {
    const k = `${g.etudiant_id}|${g.ue_num}`;
    if (!parGroupes.has(k)) parGroupes.set(k, new Set());
    parGroupes.get(k).add(g.org);
  }
  for (const u of ues) u.par_groupes = [...parGroupes.keys()].some(k => k.endsWith(`|${u.ue_num}`));
  const cohDe = new Map(db.prepare('SELECT etudiant_id, cohorte FROM etudiant_cohorte WHERE section = ? AND annee_scolaire = ?').all(section, annee).map(x => [x.etudiant_id, x.cohorte]));
  const etudiants = base.map(e => {
    const orgs = {};
    for (const n of nums) {
      const g = parGroupes.get(`${e.id}|${n}`);
      if (g) orgs[n] = g.size === 1 ? [...g][0] : [...g].sort().join('+');
      else if (insc.has(`${e.id}|${n}`)) orgs[n] = insc.get(`${e.id}|${n}`);
    }
    return { id: e.id, nom: e.nom, prenom: e.prenom, cohorte: cohDe.get(e.id) || 1, orgs };
  });
  res.json({ cohortes: cohortesDe(section), ues, etudiants: marquerPrimo(etudiants, annee) });
});
r.put('/cohortes', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req), section = String(b.section || ''), bloc = String(b.bloc || '');
  const aff = Array.isArray(b.affectations) ? b.affectations : [];
  if (!section || !bloc || !aff.length) return res.status(400).json({ error: 'section, bloc et affectations requis' });
  const valides = new Set(cohortesDe(section).map(c => c.numero));
  const ues = uesDedoublees(annee, section, bloc);
  const parCoh = orgsParCohorte(annee, section, ues.map(u => u.ue_num));
  const lireCoh = db.prepare('SELECT cohorte FROM etudiant_cohorte WHERE etudiant_id = ? AND section = ? AND annee_scolaire = ?');
  const lire = db.prepare('SELECT COALESCE(num_organisation, 1) org FROM etudiant_inscription WHERE etudiant_id = ? AND ue_num = ? AND annee_scolaire = ?');
  const cohortesChangees = [], changements = [], sansOrg = new Set();
  for (const x of aff) {
    const eid = Number(x.etudiant_id), coh = Number(x.cohorte);
    if (!Number.isInteger(eid) || !valides.has(coh)) continue;
    if ((lireCoh.get(eid, section, annee)?.cohorte || 1) !== coh) cohortesChangees.push({ eid, coh });
    for (const u of ues) {
      const org = parCoh[`${u.ue_num}#${coh}`];
      if (!org) { sansOrg.add(u.ue_num); continue; }               // aucune organisation ne sert cette cohorte ici
      const cur = lire.get(eid, u.ue_num, annee);
      if (cur && cur.org !== org) changements.push({ etudiant_id: eid, ue_num: u.ue_num, de: cur.org, vers: org });
    }
  }
  const rapport = { etudiants: cohortesChangees.length, changements: changements.length, ue_sans_organisation: [...sansOrg] };
  if (b.simulation !== false) return res.json(rapport);
  const par = req.user?.nom || req.user?.email || null;
  const ecrireCoh = db.prepare(`INSERT INTO etudiant_cohorte (etudiant_id, section, annee_scolaire, cohorte, maj_par) VALUES (?,?,?,?,?)
    ON CONFLICT(etudiant_id, section, annee_scolaire) DO UPDATE SET cohorte = excluded.cohorte, maj_le = datetime('now'), maj_par = excluded.maj_par`);
  const maj = db.prepare('UPDATE etudiant_inscription SET num_organisation = ? WHERE etudiant_id = ? AND ue_num = ? AND annee_scolaire = ?');
  db.transaction(() => {
    for (const c of cohortesChangees) ecrireCoh.run(c.eid, section, annee, c.coh, par);
    for (const c of changements) maj.run(c.vers, c.etudiant_id, c.ue_num, annee);
  })();
  res.json({ ok: true, ...rapport });
});

/* LE VERRE FACE AUX ATTRIBUTIONS : pour chaque UE de la section et chaque cours, ce que porte le verre (périodes des professeurs,
   autonomie des professeurs, groupes) face à ce que donnent les attributions de l'année. Lecture seule ; la reprise passe par
   POST /depuis-attributions (remplacer). */
/* LE SUIVI PÉDAGOGIQUE QUI COMBLE LE PLAFOND DE L'AUTONOMIE. Dédoubler un cours n'ajoute aux professeurs que 20 % de ce qu'on
   ajoute en autonomie ; ce qui manque se comble par du suivi pédagogique (encadrement 96). Une ligne d'encadrement vit dans une
   organisation à elle : celle qui ne porte déjà que de l'encadrement, sinon l'organisation 2 si elle est libre, sinon la suivante. */
const CODES_ENCADREMENT = ['91', '92', '93', '94', '95', '96', '97', '98', '99'];
function orgEncadrement(section, ue, annee) {
  const lignes = db.prepare(`SELECT COALESCE(NULLIF(num_organisation, 0), 1) n, coordination_encadrement ce FROM attribution
    WHERE section = ? AND ue_num = ? AND annee_scolaire = ?`).all(section, ue, annee);
  const parOrg = new Map();
  for (const l of lignes) (parOrg.get(l.n) || parOrg.set(l.n, []).get(l.n)).push(l);
  for (const [n, ls] of [...parOrg].sort((a, b) => a[0] - b[0])) if (n > 1 && ls.every(l => CODES_ENCADREMENT.includes(String(l.ce || '')))) return n;
  const prises = new Set([...parOrg.keys()]);
  try { for (const x of db.prepare('SELECT num_organisation n FROM organisation_ue WHERE section = ? AND ue_num = ? AND annee_scolaire = ?').all(section, ue, annee)) prises.add(Number(x.n) || 1); } catch { /* */ }
  try { for (const x of db.prepare('SELECT DISTINCT COALESCE(NULLIF(num_organisation, 0), 1) n FROM etudiant_inscription WHERE ue_num = ? AND annee_scolaire = ?').all(ue, annee)) prises.add(x.n); } catch { /* */ }
  let n = 2; while (prises.has(n)) n++;
  return n;
}
const lignes96 = (section, ue, annee) => db.prepare(`SELECT id, COALESCE(NULLIF(num_organisation, 0), 1) num_organisation, COALESCE(periodes_attribuees, 0) periodes, professeur_id
  FROM attribution WHERE section = ? AND ue_num = ? AND annee_scolaire = ? AND coordination_encadrement = '96' ORDER BY num_organisation, id`).all(section, ue, annee);
r.get('/suivi-pedagogique', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '').trim(), ue = Number(req.query.ue_num);
  if (!section || !ue) return res.status(400).json({ error: 'section et UE requises' });
  const l = lignes96(section, ue, annee);
  res.json({ periodes: l.reduce((t, x) => t + Number(x.periodes), 0), lignes: l, organisation: l[0]?.num_organisation || orgEncadrement(section, ue, annee) });
});
/* Poser (ou ajuster) le suivi pédagogique : `periodes` = le total voulu. Simulation d'abord ; une ligne 96 existante est mise au
   total, sinon une ligne naît « À DÉSIGNER » dans l'organisation d'encadrement. */
r.post('/suivi-pedagogique', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const annee = req.body?.annee || anneeDeTravail(req), section = String(req.body?.section || '').trim(), ue = Number(req.body?.ue_num);
  const periodes = Math.round((Number(req.body?.periodes) || 0) * 100) / 100, simulation = req.body?.simulation !== false;
  if (!section || !ue || !(periodes > 0)) return res.status(400).json({ error: 'section, UE et périodes requises' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const l = lignes96(section, ue, annee);
  const org = l[0]?.num_organisation || orgEncadrement(section, ue, annee);
  const plan = l.length ? { geste: 'ajuster', organisation: org, avant: l.reduce((t, x) => t + Number(x.periodes), 0), periodes }
    : { geste: 'creer', organisation: org, avant: 0, periodes };
  if (simulation) return res.json({ simulation: true, ...plan });
  if (l.length) {
    db.transaction(() => {
      db.prepare('UPDATE attribution SET periodes_attribuees = ? WHERE id = ?').run(periodes, l[0].id);
      for (const x of l.slice(1)) db.prepare('UPDATE attribution SET periodes_attribuees = 0 WHERE id = ?').run(x.id);
    })();
  } else {
    const aDesigner = db.prepare("SELECT id FROM professeur WHERE nom = 'À DÉSIGNER' LIMIT 1").get();
    if (!aDesigner) return res.status(500).json({ error: 'Le professeur « À DÉSIGNER » est introuvable.' });
    db.prepare(`INSERT INTO attribution (section, ue_num, annee_scolaire, coordination_encadrement, professeur_id, periodes_attribuees, autonomie_attribuee,
        num_organisation, organisation, contrat_mdp, etablissement_referent, type_cours, code_cours, nb_groupes, split_groupe, code, num_groupe)
      VALUES (?, ?, ?, '96', ?, ?, 0, ?, 'x', 'IIP', 'IIP', NULL, NULL, 1, 'N', 'A', 1)`).run(section, ue, annee, aDesigner.id, periodes, org);
  }
  res.json({ ok: true, ...plan });
});

r.get('/controle-attributions', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
  const nums = Object.keys(placementsSection(section, annee)).map(Number).sort((a, b) => a - b);
  const ues = [];
  for (const ueNum of nums) {
    const nom = db.prepare('SELECT ue_nom FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(ueNum, annee)?.ue_nom || '';
    for (const org of organisationsDe(section, ueNum, annee)) {
      const prop = propositionDepuisAttributions(annee, section, ueNum, org);
      const o = organisationDe(annee, section, ueNum, false, org);
      const codes = new Set(prop.map(c => c.cours_code));
      const verre = new Map();
      if (o) for (const gc of db.prepare('SELECT id, cours_code FROM grille_cours WHERE organisation_id = ?').all(o.id)) {
        const acts = db.prepare('SELECT periodes, groupes, autonomie FROM grille_activite WHERE grille_cours_id = ?').all(gc.id);
        if (!acts.length) continue;
        codes.add(gc.cours_code);
        verre.set(gc.cours_code, { per: r2(acts.filter(a => a.autonomie !== 1).reduce((t, a) => t + (Number(a.periodes) || 0), 0)),
          aut: r2(acts.filter(a => a.autonomie === 1).reduce((t, a) => t + (Number(a.periodes) || 0), 0)),
          groupes: Math.max(1, ...acts.map(a => Number(a.groupes) || 1)) });
      }
      const cours = [...codes].sort().map(code => {
        const p = prop.find(c => c.cours_code === code);
        const at = p ? { per: r2(p.activites.filter(a => !a.autonomie).reduce((t, a) => t + a.periodes, 0)),
          aut: r2(p.activites.filter(a => a.autonomie).reduce((t, a) => t + a.periodes, 0)),
          groupes: Math.max(1, ...p.activites.map(a => a.groupes || 1)) } : null;
        const v = verre.get(code) || null;
        const ecart = !at || !v || Math.abs(at.per - v.per) > 0.01 || Math.abs(at.aut - v.aut) > 0.01 || at.groupes !== v.groupes;
        return { cours_code: code, verre: v, attributions: at, ecart };
      });
      if (!cours.length) continue;
      ues.push({ ue_num: ueNum, nom, num_organisation: org, cours, ecart: cours.some(c => c.ecart), sans_attribution: !prop.length });
    }
  }
  res.json({ annee, section, ues });
});

r.post('/depuis-attributions', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req);
  const section = String(b.section || '').trim();
  const ues = (Array.isArray(b.ue_nums) ? b.ue_nums : [b.ue_num]).map(Number).filter(Boolean);
  if (!section || !ues.length) return res.status(400).json({ error: 'section et unité(s) requises' });
  const remplacer = !!b.remplacer, simulation = b.simulation !== false;
  // LA SOURCE PEUT ÊTRE L'ANNÉE D'AVANT : on prépare 2027-2028 sur les attributions de 2026-2027.
  const depuis = /^\d{4}-\d{4}$/.test(String(b.depuis || '')) ? String(b.depuis) : annee;
  const rapport = { a_ecrire: [], deja: [], sans_attribution: [] };
  for (const ueNum of ues) {
    // Chaque organisation se remplit de SES attributions.
    let rien = true;
    for (const org of organisationsDe(section, ueNum, depuis)) {
      const prop = propositionDepuisAttributions(depuis, section, ueNum, org);
      if (!prop.length) continue;
      rien = false;
      const o = organisationDe(annee, section, ueNum, false, org);
      for (const c of prop) {
        const gc = o ? db.prepare('SELECT id FROM grille_cours WHERE organisation_id = ? AND cours_code = ?').get(o.id, c.cours_code) : null;
        const n = gc ? db.prepare('SELECT COUNT(*) n FROM grille_activite WHERE grille_cours_id = ?').get(gc.id).n : 0;
        (n && !remplacer ? rapport.deja : rapport.a_ecrire).push({ ue_num: ueNum, num_organisation: org, ...c });
      }
    }
    if (rien) rapport.sans_attribution.push(ueNum);
  }
  if (simulation) return res.json(rapport);
  const avertissements = [];
  db.transaction(() => {
    for (const c of rapport.a_ecrire) {
      const o = organisationDe(annee, section, c.ue_num, true, c.num_organisation || 1);
      db.prepare(`INSERT INTO grille_cours (organisation_id, cours_code) VALUES (?, ?)
        ON CONFLICT(organisation_id, cours_code) DO NOTHING`).run(o.id, c.cours_code);
      const gc = db.prepare('SELECT id FROM grille_cours WHERE organisation_id = ? AND cours_code = ?').get(o.id, c.cours_code);
      for (const x of db.prepare('SELECT id FROM grille_activite WHERE grille_cours_id = ?').all(gc.id)) {
        try { db.prepare('DELETE FROM grille_activite_local WHERE grille_activite_id = ?').run(x.id); } catch { /* */ }
      }
      db.prepare('DELETE FROM grille_activite WHERE grille_cours_id = ?').run(gc.id);
      const ins = db.prepare(`INSERT INTO grille_activite (grille_cours_id, activite_id, periodes, vu_etudiant, ordre, groupes, nature, type_local_id, autonomie)
        VALUES (?,?,?,1,?,?,?,?,?)`);
      c.activites.forEach((a, i) => ins.run(gc.id, a.activite_id, a.periodes, i, a.groupes, 'enseignement',
        typeLocalSection(section, a.type_local), a.autonomie ? 1 : 0));
      /* LES ATTRIBUTIONS SONT REPRISES TELLES QUELLES. L'autonomie au-delà du dossier n'est plus refusée en silence : elle
         est posée, et l'écran la signale (badge d'autonomie, total de l'UE). */
      const dep = recalculerAutonomie(gc.id, { plafond: false });
      if (dep) avertissements.push(`${c.cours_code} : ${dep}`);
    }
  })();
  res.json({ ...rapport, ecrit: rapport.a_ecrire.length, avertissements });
});

/* ── LE SIMULATEUR DE LA SECTION ─────────────────────────────────────────────────────────────────────────────────
   Une seule règle de calcul, ici et recopiée à l'écran (frontend/src/lib/groupes.js, `groupesPour`) : groupes = étudiants ÷ capacité,
   arrondi au-dessus ; capacité = la plus petite du type de local, du maximum de l'activité et du PLAFOND DU COURS ; sans rien, un seul
   groupe. Les périodes d'un groupe = périodes de l'activité ÷ ses groupes actuels (le verre garde le total de l'enseignant). */
export function groupesPour(n, capacite, max, plafond) {
  const cap = [Number(capacite) || 0, Number(max) || 0, Number(plafond) || 0].filter(x => x > 0);
  if (!cap.length || !(Number(n) > 0)) return 1;
  return Math.max(1, Math.ceil(Number(n) / Math.min(...cap)));
}
const MATIERE_ID = () => db.prepare(`SELECT id FROM activite_type WHERE section IS NULL AND (role IS NULL OR role <> 'evaluation')
  ORDER BY ordre, id LIMIT 1`).get()?.id ?? null;

/* LA STRUCTURE PAR DÉFAUT D'UN COURS. Prises dans les périodes du cours. */
const AUDITOIRE_ID = () => db.prepare(`SELECT id FROM activite_type WHERE section IS NULL AND ue_num IS NULL AND libelle LIKE '%auditoire%'
  ORDER BY ordre, id LIMIT 1`).get()?.id ?? MATIERE_ID();
const EVALUATION_ID = () => db.prepare(`SELECT id FROM activite_type WHERE section IS NULL AND ue_num IS NULL AND role = 'evaluation'
  ORDER BY ordre, id LIMIT 1`).get()?.id ?? null;
// 4 PÉRIODES DE BASE POUR L'ÉVALUATION.
const PERIODES_EVALUATION = 4;
function structureParDefaut(dp) {
  const ev = EVALUATION_ID();
  if (!ev || dp <= PERIODES_EVALUATION) return [{ activite_id: AUDITOIRE_ID(), periodes: dp, nature: 'enseignement' }];
  return [{ activite_id: AUDITOIRE_ID(), periodes: Math.round((dp - PERIODES_EVALUATION) * 100) / 100, nature: 'enseignement' },
    { activite_id: ev, periodes: PERIODES_EVALUATION, nature: 'evaluation' }];
}
/** L'autonomie d'un cours = la somme de ses activités prises sur l'autonomie ; l'UE n'en donne jamais plus qu'elle n'en porte. */
function recalculerAutonomie(gcId, { plafond = true } = {}) {
  const a = Number(db.prepare(`SELECT COALESCE(SUM(periodes * 1.0 / MAX(1, groupes)), 0) s FROM grille_activite
    WHERE grille_cours_id = ? AND autonomie = 1`).get(gcId).s) || 0;
  const o = db.prepare(`SELECT o.id, o.ue_num, o.annee_scolaire FROM grille_cours g JOIN organisation_ue o ON o.id = g.organisation_id
    WHERE g.id = ?`).get(gcId);
  const totalAvant = o ? Number(db.prepare('SELECT COALESCE(SUM(autonomie_placee), 0) s FROM grille_cours WHERE organisation_id = ?').get(o.id).s) || 0 : 0;
  db.prepare('UPDATE grille_cours SET autonomie_placee = ? WHERE id = ?').run(Math.round(a * 100) / 100, gcId);
  if (!o) return;
  const total = Number(db.prepare('SELECT COALESCE(SUM(autonomie_placee), 0) s FROM grille_cours WHERE organisation_id = ?').get(o.id).s) || 0;
  // Une UE déjà au-delà du dossier se retouche ; seul un geste qui AJOUTE est refusé.
  if (plafond && total <= totalAvant + 0.01) plafond = false;
  const porte = Number(db.prepare('SELECT ue_aut FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(o.ue_num, o.annee_scolaire)?.ue_aut)
    || Number(db.prepare('SELECT MAX(ue_autonomie) a FROM cours WHERE ue_num = ? AND annee_scolaire = ?').get(o.ue_num, o.annee_scolaire)?.a) || 0;
  if (total > porte + 0.01) {
    const msg = `L’UE ${o.ue_num} porte ${porte} périodes d’autonomie : on ne peut pas en placer ${Math.round(total * 100) / 100}.`;
    if (!plafond) return `les attributions donnent ${Math.round(total * 100) / 100} périodes d’autonomie par étudiant pour ${porte} au dossier de l’UE ${o.ue_num} — reprises telles quelles, à vérifier.`;
    const e = new Error(msg);
    e.statut = 409; throw e;
  }
  return null;
}

function blocsFermes(annee, section) {
  try { return new Set(db.prepare('SELECT bloc FROM simu_bloc WHERE annee_scolaire = ? AND section = ? AND organise = 0').all(annee, section).map(x => x.bloc)); }
  catch { return new Set(); }
}

function lireSimulateur(annee, section) {
  const registre = db.prepare(`SELECT type, COUNT(*) n, MAX(places) max, MIN(places) min FROM local
    WHERE COALESCE(actif, 1) = 1 AND COALESCE(externe, 0) = 0 AND type IS NOT NULL AND TRIM(type) <> '' GROUP BY type ORDER BY max DESC`).all();
  /* LES LOCAUX VIENNENT DU REGISTRE DE L'ÉCOLE ET LA SECTION CHOISIT
     LES SIENS : une section
     sans type reçoit les salles communes du registre (auditoire, classe, cyber) ; les autres se cochent dans l'outil. Une section
     qui avait reçu tout le registre d'un coup et ne s'en sert pas encore revient aux salles communes. */
  const COMMUNES = /auditoire|classe|cyber/i;
  let types = db.prepare('SELECT id, libelle, capacite, ordre FROM simu_type_local WHERE section = ? ORDER BY ordre, id').all(section);
  const tousDuRegistre = types.length > 3 && registre.length === types.length
    && registre.every(r => types.some(t => String(t.libelle).trim().toLowerCase() === String(r.type).trim().toLowerCase()));
  const servis = () => db.prepare(`SELECT COUNT(*) n FROM grille_activite_local l JOIN simu_type_local t ON t.id = l.type_local_id WHERE t.section = ?`).get(section).n
    + db.prepare(`SELECT COUNT(*) n FROM grille_activite a JOIN simu_type_local t ON t.id = a.type_local_id WHERE t.section = ?`).get(section).n;
  if (tousDuRegistre && !servis()) {
    db.prepare('DELETE FROM simu_type_local WHERE section = ? AND NOT (libelle LIKE ? OR libelle LIKE ? OR libelle LIKE ?)')
      .run(section, '%uditoire%', '%lasse%', '%yber%');
    types = db.prepare('SELECT id, libelle, capacite, ordre FROM simu_type_local WHERE section = ? ORDER BY ordre, id').all(section);
  }
  if (!types.length && registre.length) {
    const ins = db.prepare('INSERT INTO simu_type_local (section, libelle, capacite, ordre) VALUES (?,?,?,?)');
    db.transaction(() => registre.filter(r => COMMUNES.test(r.type)).forEach((r, i) => ins.run(section, r.type, Number(r.max) || 0, i)))();
    types = db.prepare('SELECT id, libelle, capacite, ordre FROM simu_type_local WHERE section = ? ORDER BY ordre, id').all(section);
  }
  const maxRegistre = new Map(registre.map(r => [String(r.type).trim().toLowerCase(), Number(r.max) || 0]));
  types = types.map(t => ({ ...t, capacite: Number(t.capacite) || maxRegistre.get(String(t.libelle || '').trim().toLowerCase()) || 0 }));
  const eff = {};
  for (const e of db.prepare('SELECT cle, n FROM simu_effectif WHERE annee_scolaire = ? AND section = ?').all(annee, section)) eff[e.cle] = e.n;
  const plac = placementsSection(section, annee);
  const fermes = blocsFermes(annee, section);
  const nums = Object.keys(plac).map(Number).filter(n => !fermes.has(plac[n]?.bloc || '')).sort((a, b) => a - b);
  const ues = nums.map(n => {
    const nom = db.prepare('SELECT ue_nom FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(n, annee)?.ue_nom || '';
    const o = organisationDe(annee, section, n);
    const cours = db.prepare(`SELECT cours_code, cours_nom, cours_per, ct_pp, COALESCE(is_stage, 0) is_stage, plafond_groupe FROM cours
      WHERE ue_num = ? AND annee_scolaire = ? AND cours_code IS NOT NULL AND (ct_pp IS NULL OR ct_pp <> 'Z') ORDER BY cours_code`).all(n, annee)
      .map(c => {
        const gc = o ? db.prepare('SELECT * FROM grille_cours WHERE organisation_id = ? AND cours_code = ?').get(o.id, c.cours_code) : null;
        const acts = gc ? db.prepare(`SELECT ga.*, at.libelle FROM grille_activite ga LEFT JOIN activite_type at ON at.id = ga.activite_id
          WHERE ga.grille_cours_id = ? ORDER BY ga.ordre, ga.id`).all(gc.id) : [];
        const activites = acts.length
          ? acts.map(a => ({ id: a.id, activite_id: a.activite_id, libelle: a.libelle || 'Matière', vu_etudiant: a.vu_etudiant !== 0,
              groupes: Math.max(1, Number(a.groupes) || 1), periodes_groupe: Math.round(Number(a.periodes) / Math.max(1, Number(a.groupes) || 1) * 100) / 100,
              type_local_id: a.type_local_id || null, max_groupe: a.max_groupe || null, autonomie: a.autonomie === 1, nature_base: a.nature || null,
              nb_locaux: db.prepare('SELECT COUNT(*) n FROM grille_activite_local WHERE grille_activite_id = ?').get(a.id).n }))
          : structureParDefaut(Number(c.cours_per) || 0).map(a => ({ id: null, activite_id: a.activite_id, nature_base: a.nature,
              libelle: db.prepare('SELECT libelle FROM activite_type WHERE id = ?').get(a.activite_id)?.libelle || 'Cours', vu_etudiant: true, groupes: 1,
              periodes_groupe: a.periodes, type_local_id: null, max_groupe: null, autonomie: false }));
        return { cours_code: c.cours_code, nom: c.cours_nom, dp: Number(c.cours_per) || 0, ct_pp: c.ct_pp || 'CT', stage: !!c.is_stage,
          plafond: Number(c.plafond_groupe) > 0 ? Number(c.plafond_groupe) : null, activites };
      });
    return { ue_num: n, nom, bloc: plac[n]?.bloc || '', quad: plac[n]?.quad || '', cours };
  });
  return { annee, section, types, registre, effectifs: eff, ues };
}

/* LA FICHE DE CONCEPTION D'UNE UE. Elle LIT et ÉCRIT le verre de l'organisation 1 (l'écriture passe par PUT /cours, la porte de toujours). */
/* L'ÉVALUATION SE LIT DE LA DUE : son état et, par cours, les
   épreuves cochées en première et en seconde session. */
function dueDeLUE(ue, annee) {
  let d = null;
  try { d = db.prepare('SELECT statut, soumis_le, valide_le, contenu FROM due WHERE ue_num = ? AND annee_scolaire = ?').get(ue, annee); } catch { /* */ }
  if (!d) return { statut: 'absente', evaluation: {} };
  let c = {}; try { c = JSON.parse(d.contenu || '{}'); } catch { /* */ }
  const evaluation = {};
  for (const [cours, sess] of Object.entries(c.evaluation || {})) {
    evaluation[cours] = {};
    for (const k of ['s1', 's2']) evaluation[cours][k] = EPREUVES.filter(([e]) => sess?.[k]?.[e]).map(([, l]) => l);
  }
  const statut = d.statut === 'validee' ? 'validee' : d.soumis_le ? 'soumise' : 'redaction';
  return { statut, valide_le: d.valide_le || null, evaluation };
}
export function donneesConception(annee, section, ue) {
  const sim = lireSimulateur(annee, section);
  const u = sim.ues.find(x => x.ue_num === ue);
  if (!u) return null;
  const o = organisationDe(annee, section, ue);
  const ueRow = db.prepare('SELECT ue_nom, ue_aut, ue_per_etudiants, ects FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(ue, annee) || {};
  // LES PAPIERS À CÔTÉ : ce que disent les attributions de l'année, et ce qu'elles donnent en réel, cours par cours.
  let papiers = {};
  try {
    const lignes = db.prepare(`SELECT code_cours, activite_id, code, COALESCE(periodes_attribuees, 0) p, COALESCE(autonomie_attribuee, 0) au
      FROM attribution WHERE annee_scolaire = ? AND ue_num = ? AND COALESCE(NULLIF(num_organisation, 0), 1) = ? AND (section = ? OR section IS NULL)
        AND code_cours IS NOT NULL AND COALESCE(en_conge, 0) = 0 AND COALESCE(type_cours, '') <> 'Z' AND remplace_attribution_id IS NULL`)
      .all(annee, ue, o?.num_organisation || 1, section);
    papiers = reelParCours(lignes);
  } catch { /* sans attributions : rien à comparer */ }
  const cours = u.cours.map(c => {
    const gc = o ? db.prepare('SELECT * FROM grille_cours WHERE organisation_id = ? AND cours_code = ?').get(o.id, c.cours_code) : null;
    const brutes = gc ? db.prepare('SELECT * FROM grille_activite WHERE grille_cours_id = ? ORDER BY ordre, id').all(gc.id) : [];
    const parId = new Map(brutes.map(a => [a.id, a]));
    const pa = papiers[c.cours_code];
    return { ...c, papiers: pa ? { periodes: pa.papier_per, autonomie: pa.papier_aut, reel_periodes: pa.reel_per, reel_autonomie: pa.reel_aut } : null,
      evaluation_mode: gc?.evaluation_mode || 'examen', autonomie_placee: Number(gc?.autonomie_placee) || 0, organise: !!gc,
      activites: c.activites.map(a => ({ ...a, nature: parId.get(a.id)?.nature || null,
        date_debut: parId.get(a.id)?.date_debut || null, date_fin: parId.get(a.id)?.date_fin || null,
        materiels: a.id ? db.prepare('SELECT materiel_id FROM grille_activite_materiel WHERE grille_activite_id = ?').all(a.id).map(x => x.materiel_id) : [] })) };
  });
  // LE DÉTAIL VIT DANS LA FICHE : le matériel de la section et les locaux du registre, comme « Concevoir la section ».
  const typesActivite = db.prepare(`SELECT id, libelle, role FROM activite_type
    WHERE (section IS NULL AND ue_num IS NULL) OR (section = ? AND ue_num IS NULL) OR ue_num = ? ORDER BY ordre, id`).all(section, ue);
  const materiels = db.prepare('SELECT id, libelle FROM simu_materiel WHERE section = ? ORDER BY ordre, id').all(section);
  const due = dueDeLUE(ue, annee);
  return { annee, section, ue_num: ue, nom: ueRow.ue_nom || u.nom, bloc: u.bloc, quad: u.quad, ects: ueRow.ects,
    autonomie_ue: Number(ueRow.ue_aut) || 0, periodes_etudiant: Number(ueRow.ue_per_etudiants) || 0,
    effectif: sim.effectifs[`ue:${ue}`] ?? sim.effectifs[u.bloc] ?? null, types_local: sim.types, registre: sim.registre, materiels, due, types_activite: typesActivite,
    organisation: o ? { num: o.num_organisation || 1, date_debut: o.date_debut, date_fin: o.date_fin } : null, cours };
}
r.get('/conception', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '').trim(), ue = Number(req.query.ue_num);
  if (!section || !ue) return res.status(400).json({ error: 'section et UE requises' });
  const d = donneesConception(annee, section, ue);
  if (!d) return res.status(404).json({ error: `L’UE ${ue} n’est pas au schéma de ${section} en ${annee}.` });
  res.json(d);
});

/* LA FICHE DE CONCEPTION D'UNE UE, À IMPRIMER : les cinq étapes en tableaux — 1 les activités, 2 le temps (périodes et heures par
   étudiant, et des professeurs), 3 l'évaluation, 4 les groupes et les locaux, 5 la synthèse face au dossier. */
r.get('/conception/document', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '').trim();
  const nums = String(req.query.ue_num || '').split(',').map(Number).filter(Boolean);
  if (!section || !nums.length) return res.status(400).json({ error: 'section et UE requises' });
  const fiches = nums.map(n => donneesConception(annee, section, n)).filter(Boolean);
  if (!fiches.length) return res.status(404).json({ error: 'Aucune de ces UE n’est au schéma de la section.' });
  const corps = fiches.map((d, i) => (i ? '<div class="saut"></div>' : '') + ficheConceptionHtml(d) + organisationsHtml(annee, section, d.ue_num)).join('');
  const titre = fiches.length === 1 ? `Conception de l’UE ${fiches[0].ue_num}` : `Conception des UE — ${section}`;
  res.json({ titre, sous: `${section} · ${annee}`, nom: `Conception_${fiches.length === 1 ? `UE${fiches[0].ue_num}` : section}_${annee}`,
    html: envelopperDocument({ html: pieceConception(fiches, annee, section, corps), titre, orientation: 'paysage', styles: STYLES_CONCEPTION_CAMPUS, entete: false }) });
});
/* LES ORGANISATIONS ET LES ATTRIBUTIONS, AU DESSIN DES ÉCRANS D'eProm : ce que le secrétariat recopie. Le DOC 2 et le DOC 3 sont
   des documents de la Fédération : seules les attributions IIP hors congé y entrent (les lignes HELB se nomment à part).
   Une organisation à la fois : ses dates et sa population, puis le DOC 2 (population scolaire par activité, au 1/10e, les périodes
   réparties entre les deux années civiles au prorata des jours de l'organisation), puis le DOC 3 (la liste des activités, puis
   les attributions activité par activité, une ligne par enseignant). Catégories d'eProm : CT → CTni, PP → PPms, Auto, et les
   lignes 91 à 99 (SEtu, ExPT, PeSu, PSup, CEtu). */
const CAT_EPROM = { CT: 'CTni', PP: 'PPms', CTni: 'CTni', CTms: 'CTms', PPni: 'PPni', PPms: 'PPms' };
const LIGNES_EPT = [
  ['91', 'SEtu', 'VAF impliquant une admission ou une dispense'], ['92', 'SEtu', 'VAF impliquant la sanction'],
  ['93', 'SEtu', 'VANFI impliquant une admission ou une dispense'], ['94', 'SEtu', 'VANFI impliquant la sanction'],
  ['95', 'ExPT', 'Expertise pédagogique et technique'], ['96', 'SEtu', 'Admission, suivi pédagogique et sanction des études'],
  ['97', 'PeSu', 'Périodes supplémentaires'], ['98', 'PSup', 'Part supplémentaire'], ['99', 'CEtu', 'Conseil des études'],
];
export function organisationsHtml(annee, section, ue) {
  const esc = x => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const nf = x => (Number(x) || 0).toFixed(2).replace('.', ',');
  const dt = x => (x ? String(x).slice(0, 10).split('-').reverse().join('/') : '—');
  const essai = (f, d) => { try { return f(); } catch { return d; } };
  const u = essai(() => db.prepare('SELECT * FROM ue WHERE ue_num = ? AND section = ? AND annee_scolaire = ?').get(ue, section, annee), null);
  if (!u) return '';
  let orgs = essai(() => db.prepare('SELECT * FROM organisation_ue WHERE ue_num = ? AND section = ? AND annee_scolaire = ? ORDER BY num_organisation').all(ue, section, annee), []);
  if (!orgs.length) orgs = [{ num_organisation: 1 }];
  const cours = essai(() => db.prepare(`SELECT cours_code, cours_nom, ct_pp, cours_per, ue_autonomie FROM cours
    WHERE ue_num = ? AND section = ? AND annee_scolaire = ? AND COALESCE(ct_pp, '') != 'Z' ORDER BY cours_code`).all(ue, section, annee), []);
  const autPrevu = Number(cours.find(c => Number(c.ue_autonomie) > 0)?.ue_autonomie) || 0;   // portée par chaque cours : une fois pour l'UE
  const toutes = essai(() => db.prepare(`SELECT a.*, p.nom AS prof_nom, p.prenom AS prof_prenom, p.matricule
    FROM attribution a LEFT JOIN professeur p ON p.id = a.professeur_id
    WHERE a.ue_num = ? AND a.section = ? AND a.annee_scolaire = ? AND COALESCE(a.type_cours, '') != 'Z'
    ORDER BY a.code_cours, a.num_groupe, a.id`).all(ue, section, annee), []);
  const definitif = (profId, coursCode) => !!profId && !!essai(() => db.prepare(`SELECT 1 FROM nomination_definitive WHERE professeur_id = ? AND actif = 1
    AND (ue_num = ? OR code_fwb = ?) AND (cours_code IS NULL OR cours_code = '' OR cours_code = ?) LIMIT 1`).get(profId, ue, u.ue_code_fwb || '#', coursCode), null);
  const EPT = /^9[1-9]$/;
  const cat = c => CAT_EPROM[c.ct_pp] || c.ct_pp || '—';
  const [a1, a2] = String(annee).split('-').map(Number);

  const parties = orgs.map(o => {
    const n = Number(o.num_organisation) || 1;
    const lignes = toutes.filter(a => (Number(a.num_organisation) || 1) === n);
    const fwb = lignes.filter(a => (a.contrat_mdp || 'IIP') === 'IIP' && !Number(a.en_conge));
    const helb = lignes.filter(a => a.contrat_mdp === 'HELB');
    const conges = lignes.filter(a => Number(a.en_conge));
    const ens = fwb.filter(a => !EPT.test(String(a.coordination_encadrement || '')));
    const ept = fwb.filter(a => EPT.test(String(a.coordination_encadrement || '')));
    const pop = essai(() => db.prepare(`SELECT COUNT(DISTINCT i.etudiant_id) n, COUNT(DISTINCT CASE WHEN e.sexe = 'F' THEN i.etudiant_id END) f,
      COUNT(DISTINCT CASE WHEN e.sexe = 'M' THEN i.etudiant_id END) h
      FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
      WHERE i.ue_num = ? AND i.annee_scolaire = ? AND COALESCE(NULLIF(i.num_organisation, 0), 1) = ?`).get(ue, annee, n), null);

    // LA PART DE LA PREMIÈRE ANNÉE CIVILE : les jours de l'organisation jusqu'au 31 décembre, sur tous ses jours.
    const d0 = new Date(o.date_debut || `${a1}-09-15`), d1 = new Date(o.date_fin || `${a2}-06-30`), fin1 = new Date(`${a1}-12-31`);
    const jours = Math.max(1, (d1 - d0) / 864e5 + 1);
    const part1 = d1 <= fin1 ? 1 : d0 > fin1 ? 0 : ((fin1 - d0) / 864e5 + 1) / jours;
    const coupe = v => { const x = Math.round((Number(v) || 0) * part1 * 100) / 100; return [x, Math.round(((Number(v) || 0) - x) * 100) / 100]; };

    // Les activités, numérotées comme dans eProm : les cours, puis l'autonomie.
    const somme = (as, champ) => as.reduce((t, a) => t + (Number(a[champ]) || 0), 0);
    const acts = cours.map(c => ({ cat: cat(c), nom: c.cours_nom || c.cours_code, code: c.cours_code, prevu: Number(c.cours_per) || 0,
      as: ens.filter(a => a.code_cours === c.cours_code), champ: 'periodes_attribuees' }));
    const autAs = ens.filter(a => Number(a.autonomie_attribuee) > 0);
    if (autPrevu || autAs.length) acts.push({ cat: 'Auto', nom: 'Autonomie', prevu: autPrevu, as: autAs, champ: 'autonomie_attribuee' });
    acts.forEach((x, i) => { x.num = i + 1; x.reel = somme(x.as, x.champ); });
    const eptActs = LIGNES_EPT.map(([code, c2, lib]) => {
      const as = ept.filter(a => String(a.coordination_encadrement) === code);
      return { num: code, cat: c2, nom: lib, prevu: null, as, champ: 'periodes_attribuees', reel: somme(as, 'periodes_attribuees') };
    });

    // DOC 2 — population scolaire par activité, au 1/10e.
    const tot = [0, 0, 0, 0];
    const ligneDoc2 = (x, nb) => {
      const [p1, p2] = x.prevu != null ? coupe(x.prevu) : [null, null];
      const [r1, r2] = x.reel ? coupe(x.reel) : x.prevu != null ? [0, 0] : [null, null];
      [p1, p2, r1, r2].forEach((v, i) => { tot[i] += Number(v) || 0; });
      const c = v => (v == null ? '' : nf(v));
      return `<tr><td class="n0">${x.num}</td><td class="code">${x.cat}</td><td>${esc(String(x.nom).toUpperCase())}</td><td class="n">1</td>
        <td class="n">${nb ?? ''}</td><td class="n">${x.prevu != null ? nf(x.prevu) : ''}</td><td class="n">${c(p1)}</td><td class="n">${c(p2)}</td><td class="n">${c(r1)}</td><td class="n">${c(r2)}</td></tr>`;
    };
    const doc2 = acts.map(x => ligneDoc2(x, pop ? pop.n : '')).join('') + eptActs.map(x => ligneDoc2(x, null)).join('');

    // DOC 3 — la liste des activités, puis une table par activité : une ligne par enseignant (ses groupes en mention).
    const liste = acts.map(x => `<tr><td class="n0">${x.num}</td><td class="code">${x.cat}</td><td>${esc(String(x.nom).toUpperCase())}</td><td class="n">1</td>
      <td class="n">${nf(x.prevu)}</td><td class="n">${nf(x.prevu)}</td><td class="n">${nf(x.reel)}</td></tr>`).join('');
    const tableAttr = x => {
      const parProf = new Map();
      for (const a of x.as) {
        const k = a.professeur_id || `x${a.id}`;
        const v = parProf.get(k) || { a, per: 0, groupes: [] };
        v.per += Number(a[x.champ]) || 0;
        const g = a.code || (a.num_groupe ? String(a.num_groupe) : '');
        if (g && !v.groupes.includes(g)) v.groupes.push(g);
        parProf.set(k, v);
      }
      const rows = [...parProf.values()].map((v, i) => `<tr><td class="n0">${i + 1}</td>
        <td>${v.a.prof_nom ? `${esc(String(v.a.prof_nom).toUpperCase())} ${esc(String(v.a.prof_prenom || '').toUpperCase())} ${esc(v.a.matricule || '')}` : '<span class="ko">À DÉSIGNER</span>'}${v.groupes.length > 1 || (v.groupes[0] && v.groupes[0] !== 'Ts') ? `<span class="gr">groupe${v.groupes.length > 1 ? 's' : ''} ${esc(v.groupes.join(', '))}</span>` : ''}</td>
        <td></td><td>${definitif(v.a.professeur_id, v.a.code_cours) ? 'Définitif' : 'Temporaire'}</td><td class="n">${nf(v.per)}</td></tr>`).join('');
      return `<div class="bloc-attr"><div class="eprom-t">Attribution des enseignants pour l’activité d’enseignement ${esc(String(x.nom).toUpperCase())}</div>
        <table class="eprom attr"><colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"><col class="c5"></colgroup><thead><tr><th>N° attribution</th><th>Enseignant</th><th>Code dispo</th><th>Statut</th><th class="n">Périodes attribuées</th></tr></thead>
        <tbody>${rows || '<tr><td></td><td colspan="4"><span class="ko">aucune attribution</span></td></tr>'}</tbody></table></div>`;
    };
    const attributions = [...acts, ...eptActs.filter(x => x.as.length)].map(tableAttr).join('');

    const horsDoc = [
      helb.length ? `${helb.length} ligne${helb.length > 1 ? 's' : ''} HELB (${nf(somme(helb, 'periodes_attribuees'))} p.), hors DOC 3` : '',
      conges.length ? `${conges.length} ligne${conges.length > 1 ? 's' : ''} en congé, hors DOC 3` : '',
    ].filter(Boolean).join(' · ');

    return `<div class="org">
      <div class="org-tete"><div class="org-t">${orgs.length > 1 ? `Organisation ${n}` : 'L’organisation'} · UE ${esc(u.ue_num)} — ${esc(String(u.ue_nom || '').toUpperCase())}</div>
        <div class="org-g">
          <div><span>N° organisation</span><b>${n}</b></div><div><span>Du</span><b>${dt(o.date_debut)}</b></div><div><span>Au</span><b>${dt(o.date_fin)}</b></div>
          <div><span>Code</span><b>${esc(u.ue_code_fwb || '—')}</b></div><div><span>Inscrits</span><b>${pop ? pop.n : '—'}</b></div>
          <div><span>Femmes</span><b>${pop ? pop.f : '—'}</b></div><div><span>Hommes</span><b>${pop ? pop.h : '—'}</b></div>
        </div></div>
      <h3>DOC 2</h3>
      <div class="eprom-t">Population scolaire par activité d’enseignement, au 1/10<sup>e</sup></div>
      <table class="eprom doc2"><colgroup>${[7, 9, 27.5, 7, 7, 8.5, 8.5, 8.5, 8.5, 8.5].map(w => `<col style="width:${w}%">`).join('')}</colgroup><thead><tr><th class="n0">N° activité</th><th>Catégorie</th><th>Activité d’enseignement (12)</th><th class="n">Année études (13)</th>
        <th class="n">Nb élèves (14)</th><th class="n">Pér. prévues (15)</th><th class="n">Prévue (16) ${a1}</th><th class="n">Prévue (17) ${a2}</th><th class="n">Réel (18) ${a1}</th><th class="n">Réel (19) ${a2}</th></tr></thead>
        <tbody>${doc2}<tr class="tot"><td colspan="6">Total</td>${tot.map(v => `<td class="n">${nf(v)}</td>`).join('')}</tr></tbody></table>
      <p class="m">Colonnes 16 à 19 : périodes réparties entre ${a1} et ${a2} au prorata des jours de l’organisation (${Math.round(part1 * 100)} % en ${a1}). Catégories : CT → CTni, PP → PPms ; à corriger dans eProm si l’activité est d’une autre catégorie.</p>
      <h3>DOC 3</h3>
      <div class="eprom-t">Liste des activités d’enseignement pour attribution des enseignants</div>
      <table class="eprom"><colgroup>${[10, 10, 40, 10, 10, 10, 10].map(w => `<col style="width:${w}%">`).join('')}</colgroup><thead><tr><th class="n0">N° activité</th><th>Catégorie</th><th>Activité d’enseignement</th><th class="n">Année études</th>
        <th class="n">Périodes Doc 8</th><th class="n">Pér. prévues doc2</th><th class="n">Pér. réelles doc2</th></tr></thead><tbody>${liste}</tbody></table>
      ${attributions}
      ${horsDoc ? `<p class="m">${horsDoc}.</p>` : ''}</div>`;
  });
  return `<div class="fc organisations"><h2>6. Les organisations et les attributions (DOC 2 et DOC 3)</h2>
    <p class="m">Au dessin des écrans d’eProm. Attributions IIP hors congé ; périodes. Statut « Définitif » : une nomination encodée pour cette unité.</p>
    ${parties.join('')}</div>`;
}

export const STYLES_CONCEPTION = `
  .fc h2 { font-size: 11pt; margin: 4mm 0 1.5mm; color: #16406A; }
  .fc h3 { font-size: 9.5pt; margin: 3mm 0 1mm; }
  .fc table { width: 100%; border-collapse: collapse; font-size: 8.8pt; margin-bottom: 2mm; }
  .fc th, .fc td { border-bottom: 0.2mm solid #D8DCE4; padding: 1mm 1.5mm; text-align: left; vertical-align: top; }
  .fc th { background: #EEF2F7; font-weight: 600; }
  .fc td.n, .fc th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .fc tr.tot td { font-weight: 700; border-top: 0.3mm solid #16406A; }
  .fc .ok { color: #3E7D5E; font-weight: 600; } .fc .ko { color: #9D4A38; font-weight: 600; }
  .fc h2, .fc h3 { break-after: avoid; }
  .fc tr { break-inside: avoid; }
  .fc .ue-titre { font-size: 12pt; font-weight: 700; margin: 0 0 1mm; }
  .fc .meta { color: #555; margin: 0 0 2mm; }
  .fc .m { color: #64748B; font-size: 8pt; font-weight: 400; }
  .fc .deux { display: grid; grid-template-columns: 40% 1fr; gap: 7mm; align-items: start; }
  .fc .deux > .cadre { min-width: 0; }
  .cp-unite .fc .deux h2 { margin-top: 2mm; }
  .fc .temps-t { break-after: avoid; }
  .organisations .org { margin-top: 3mm; }
  .organisations .org + .org { margin-top: 8mm; }
  .organisations .org-tete { border: 0.3mm solid #16406A; border-radius: 1.5mm; padding: 2mm 3mm; break-inside: avoid; break-after: avoid; margin-bottom: 2mm; }
  .organisations .org-t { font-weight: 700; font-size: 10.5pt; color: #16406A; margin-bottom: 1.2mm; }
  .organisations .org-g { display: flex; flex-wrap: nowrap; justify-content: space-between; gap: 4mm; }
  .organisations .org-g > div { white-space: nowrap; }
  .organisations .org-g span { display: block; font-size: 7.5pt; color: #64748B; } .organisations .org-g b { font-size: 9.5pt; }
  .organisations h3 { break-after: avoid; color: #16406A; }
  .organisations thead { display: table-header-group; }
  .organisations tbody.act { break-inside: avoid; }
  .organisations .eprom-t { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: .02em; margin: 3mm 0 1mm; break-after: avoid; }
  .organisations .bloc-attr { break-inside: avoid; }
  .organisations table.eprom td.code { white-space: nowrap; font-weight: 600; }
  .organisations table.eprom .gr { display: block; font-size: 7.2pt; color: #64748B; }
  .organisations table.doc2 { font-size: 7.6pt; }
  .organisations table.doc2 th { font-size: 6pt !important; letter-spacing: 0 !important; padding: 1.6mm 1.2mm !important; vertical-align: bottom; }
  .organisations table.doc2 td { padding: 1.3mm 1.2mm !important; }
  .organisations table.eprom { table-layout: fixed; }
  .organisations table.eprom th { white-space: normal !important; }
  .organisations table.attr col.c1 { width: 14%; } .organisations table.attr col.c2 { width: 44%; } .organisations table.attr col.c3 { width: 12%; }
  .organisations table.attr col.c4 { width: 14%; } .organisations table.attr col.c5 { width: 16%; }
  .organisations tr.sous td { background: #F5F7FA; font-weight: 600; border-top: 0.2mm solid #C9D2DE; }
  .organisations .t3 td:first-child, .organisations .t2 td:first-child { white-space: nowrap; width: 1%; }`;
/* LA PIÈCE DE L'UNITÉ AU MODÈLE CAMPUS : le bloc de titre pâle à angle, des intertitres à angle, des tableaux à bande d'en-tête,
   l'en-tête de l'organisation en bloc pâle — dans l'enveloppe commune (pied, marges, code). Une seule fonction pour ses trois portes
   (Organisation, Éditions → Organisation, Éditions → Gestion). */
export function pieceConception(fiches, annee, section, corps) {
  const esc = x => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const un = fiches.length === 1;
  const titre = un ? `UE ${fiches[0].ue_num} — ${fiches[0].nom}` : `Les unités de ${section}`;
  return `<div class="cp"><div class="cp-entete"><div style="flex:1"><div class="k">Conception de l’unité · DOC 2 et DOC 3</div>
<div class="t">${esc(titre)}</div><div class="s">${esc(section)} · ${esc(annee)}</div></div>
<div class="lieu"><b>Institut Ilya Prigogine</b>Route de Lennik 808<br>1070 Anderlecht</div></div>
<div class="cp-corps cp-unite">${corps}</div></div>`;
}
export const STYLES_CONCEPTION_CAMPUS = STYLES_CAMPUS + STYLES_CONCEPTION + `
  .cp-unite .fc .ue-titre { display: none; }
  .cp-unite .fc .meta { color: #5E6B7A; font-size: 9pt; margin: 0 0 4mm; }
  .cp-unite .fc h2 { position: relative; font-size: 12.5pt; color: #002855; margin: 7mm 0 3mm; padding: 2.4mm 0 1.6mm 3.2mm; border-bottom: .6pt solid #D9E3EC; }
  .cp-unite .fc h2::before { content: ""; position: absolute; left: 0; top: 0; width: 22mm; height: 6mm; border-top: 1.4pt solid #3AA3E6; border-left: 1.4pt solid #3AA3E6; }
  .cp-unite .fc h3 { font-size: 10pt; color: #0E7EC8; margin: 5mm 0 2mm; }
  .cp-unite .fc table { font-size: 8.8pt; margin: 2mm 0 3mm; }
  .cp-unite .fc th { background: #EEF4FA; color: #5B7FA6; font-size: 7.2pt; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; border-bottom: 1.4pt solid #002855; padding: 2mm 2.5mm; }
  .cp-unite .fc td { border-bottom: .6pt solid #E4EFF8; padding: 1.8mm 2.5mm; }
  .cp-unite .fc tr:first-child td { background: none; color: inherit; font-size: inherit; letter-spacing: 0; text-transform: none; border-bottom: .6pt solid #E4EFF8; }
  .cp-unite .fc tr.tot td { background: #F4F8FC; border-top: 1.2pt solid #002855; color: #002855; }
  .cp-unite .organisations tr.sous td { background: #EEF4FA; color: #002855; border-top: .6pt solid #C9D9EA; }
  .cp-unite .organisations .org-tete { position: relative; border: 0; border-radius: 0; border-left: 1.2pt solid #002855; background: #EEF4FA; padding: 4mm 5mm 3.5mm 6mm; margin-bottom: 3mm; }
  .cp-unite .organisations .org-tete::before { content: ""; position: absolute; left: -1.2pt; top: 0; width: 26mm; border-top: 1.2pt solid #002855; }
  .cp-unite .organisations .org-t { color: #002855; font-size: 11pt; margin-bottom: 2mm; }
  .cp-unite .organisations .org-g span { color: #5B7FA6; font-size: 6.8pt; letter-spacing: .1em; text-transform: uppercase; }
  .cp-unite .organisations .org-g b { color: #002855; font-size: 10pt; }
  .cp-unite .fc .ok { color: #2E7D5B; } .cp-unite .fc .ko { color: #C0392B; }`;

/* LE VERRE, DESSINÉ : un étudiant, cours par cours (le premier en haut), couches proportionnelles aux périodes, l'évaluation en
   bas, l'autonomie hachurée en haut ; à gauche le cours et son dossier, à droite chaque activité, ses périodes et ses heures. */
function verreSvg(d, lignes, h) {
  const esc = x => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const nf = x => String(Math.round((Number(x) || 0) * 100) / 100).replace('.', ',');
  const estEval = a => a.nature === 'evaluation' || a.nature_base === 'evaluation';
  const total = lignes.reduce((t, l) => t + Math.max(l.etud, Number(l.c.dp) || 0), 0) || 1;
  const GAP = 10, MIN = 16, W = 680, X0 = 150, LV = 300, XR = X0 + LV + 14;
  const px = Math.max(1.2, Math.min(4, 520 / total));
  const TEINTES = ['#9C7B4C', '#B98E4E', '#7E6A4F', '#A88B62', '#8D7348'];
  let y = 4; const parts = [];
  parts.push(`<defs><pattern id="hach" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="none"/><line x1="0" y1="0" x2="0" y2="7" stroke="#5B3E14" stroke-width="3" opacity="0.55"/></pattern></defs>`);
  lignes.forEach((l, ci) => {
    const acts = [...l.acts.filter(a => !estEval(a)).reverse(), ...l.acts.filter(estEval)];
    const hs = acts.map(a => Math.max(Number(a.periodes_groupe) > 0 ? MIN : 6, (Number(a.periodes_groupe) || 0) * px));
    const H = hs.reduce((t, v) => t + v, 0) || MIN;
    const base = TEINTES[ci % TEINTES.length];
    parts.push(`<text x="0" y="${y + 13}" font-size="11" font-weight="700" fill="#16406A">${esc(l.c.cours_code)} · ${nf(l.c.dp)} p.</text>`);
    parts.push(`<text x="0" y="${y + 27}" font-size="9" fill="#555">${esc(String(l.c.nom || '').slice(0, 30))}</text>`);
    parts.push(`<text x="0" y="${y + 40}" font-size="9" fill="#555">${nf(l.etud)} p. · ${h(l.etud)}</text>`);
    parts.push(`<rect x="${X0 - 8}" y="${y}" width="3" height="${H}" fill="${Math.abs(l.etud - (Number(l.c.dp) || 0) - (Number(l.c.autonomie_placee) || 0)) < 0.26 ? '#3E7D5E' : '#B45309'}"/>`);
    let yy = y;
    acts.forEach((a, k) => {
      const fond = estEval(a) ? '#6B4A16' : base;
      parts.push(`<rect x="${X0}" y="${yy}" width="${LV}" height="${hs[k]}" fill="${fond}" stroke="#fff" stroke-width="1"/>`);
      if (a.autonomie) parts.push(`<rect x="${X0}" y="${yy}" width="${LV}" height="${hs[k]}" fill="url(#hach)"/>`);
      if (hs[k] >= 12) parts.push(`<text x="${X0 + 8}" y="${yy + Math.min(hs[k] / 2 + 4, 15)}" font-size="9.5" fill="#fff">${esc(a.libelle)}${a.autonomie ? ' (autonomie)' : ''}</text>`);
      const ym = yy + hs[k] / 2;
      parts.push(`<line x1="${X0 + LV}" y1="${ym}" x2="${XR - 2}" y2="${ym}" stroke="#999" stroke-width="0.6"/>`);
      parts.push(`<text x="${XR}" y="${ym + 3.5}" font-size="9.5" fill="#222">${esc(a.libelle)} · <tspan font-weight="700">${nf(a.periodes_groupe)} p.</tspan> · ${h(a.periodes_groupe)}${Math.max(1, Number(a.groupes) || 1) > 1 ? ` · ${a.groupes} gr.` : ''}</text>`);
      yy += hs[k];
    });
    // L'AUTONOMIE PRISE PAR LE COURS, HACHURÉE EN HAUT, comme à l'écran (« dont autonomie »).
    const aut = Number(l.c.autonomie_placee) || 0;
    if (aut > 0 && !acts.some(a => a.autonomie) && l.etud > 0) {
      const ha = Math.min(H, H * aut / l.etud);
      parts.push(`<rect x="${X0}" y="${y}" width="${LV}" height="${ha}" fill="url(#hach)"/>`);
      parts.push(`<text x="${X0 + LV - 6}" y="${y + 11}" font-size="9" fill="#fff" text-anchor="end">dont autonomie · ${nf(aut)} p.</text>`);
    }
    y += Math.max(H, 44) + GAP;
  });
  return `<svg viewBox="0 0 ${W} ${y}" width="100%" style="max-height:70mm;margin:1mm 0 1mm" xmlns="http://www.w3.org/2000/svg" font-family="Inter, Arial, sans-serif">${parts.join('')}</svg>`;
}
export function ficheConceptionHtml(d) {
  const esc = x => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const nf = x => String(Math.round((Number(x) || 0) * 100) / 100).replace('.', ',');
  const h = p => { const m = Math.round((Number(p) || 0) * 50); return `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
  const estEval = a => a.nature === 'evaluation' || a.nature_base === 'evaluation';
  const local = a => (d.types_local || []).find(t => Number(t.id) === Number(a.type_local_id))?.libelle || '—';
  const lignes = d.cours.map(c => {
    const acts = c.activites.filter(a => a.vu_etudiant !== false);
    const parEt = a => Number(a.periodes_groupe) || 0;
    const etud = acts.reduce((t, a) => t + parEt(a), 0);
    const ev = acts.filter(estEval).reduce((t, a) => t + parEt(a), 0);
    const prof = acts.reduce((t, a) => t + parEt(a) * Math.max(1, Number(a.groupes) || 1), 0);
    return { c, acts, etud, ev, prof };
  });
  const totEt = lignes.reduce((t, l) => t + l.etud, 0), totDp = d.cours.reduce((t, c) => t + (Number(c.dp) || 0), 0);
  const totProf = lignes.reduce((t, l) => t + l.prof, 0), aut = d.autonomie_ue || 0;
  const cible = totDp + aut;
  const etat = Math.abs(totEt - cible) < 0.26 ? '<span class="ok">complète</span>'
    : totEt < cible ? `<span class="ko">il manque ${nf(cible - totEt)} p.</span>` : `<span class="ko">${nf(totEt - cible)} p. de trop</span>`;
  const evalTxt = (d.due?.evaluation || {});
  return `<div class="fc">
  <p class="ue-titre">UE ${d.ue_num} — ${esc(d.nom)}</p>
  <p class="meta">${esc(d.section)} · ${esc(d.bloc || '')}${d.quad ? ` · ${esc(d.quad)}` : ''}${d.ects ? ` · ${nf(d.ects)} ECTS` : ''} · dossier : ${nf(totDp)} p. de cours + ${nf(aut)} p. d’autonomie${d.effectif != null ? ` · ${d.effectif} étudiants prévus` : ''}</p>
  <div class="deux"><div class="cadre"><h2>1. Les activités</h2>
  <table><tr><th>Cours</th><th>Activités</th></tr>
  ${lignes.map(l => `<tr><td><b>${esc(l.c.cours_code)}</b> ${esc(l.c.nom || '')}</td><td>${l.acts.map(a => esc(a.libelle)).join(' · ') || '—'}</td></tr>`).join('')}
  </table></div>
  <div class="cadre"><h2>2. Le temps</h2>
  ${verreSvg(d, lignes, h)}</div></div>
  <h3 class="temps-t">Le temps, en périodes et en heures</h3>
  <table><tr><th>Cours · activité</th><th class="n">Un étudiant</th><th class="n">Heures</th><th class="n">Professeurs (tous groupes)</th></tr>
  ${lignes.map(l => `<tr><td><b>${esc(l.c.cours_code)}</b> · dossier ${nf(l.c.dp)} p.</td><td class="n"><b>${nf(l.etud)} p.</b></td><td class="n">${h(l.etud)}</td><td class="n">${nf(l.prof)} p.</td></tr>`
    + l.acts.map(a => `<tr><td style="padding-left:5mm">${esc(a.libelle)}${a.autonomie ? ' (autonomie)' : ''}</td><td class="n">${nf(a.periodes_groupe)} p.</td><td class="n">${h(a.periodes_groupe)}</td><td class="n">${nf((Number(a.periodes_groupe) || 0) * Math.max(1, Number(a.groupes) || 1))} p.</td></tr>`).join('')).join('')}
  <tr class="tot"><td>L’UE</td><td class="n">${nf(totEt)} / ${nf(cible)} p.</td><td class="n">${h(totEt)}</td><td class="n">${nf(totProf)} p.</td></tr>
  </table></div>
  <div class="cadre"><h2>3. L’évaluation</h2>
  <table><tr><th>Cours</th><th>Mode</th><th class="n">Périodes</th><th>1re session</th><th>2e session</th></tr>
  ${lignes.map(l => `<tr><td><b>${esc(l.c.cours_code)}</b></td><td>${l.ev > 0 ? 'examen' : 'continue'}</td><td class="n">${nf(l.ev)} p.</td><td>${esc((evalTxt[l.c.cours_code]?.s1 || []).join(', ') || '—')}</td><td>${esc((evalTxt[l.c.cours_code]?.s2 || []).join(', ') || '—')}</td></tr>`).join('')}
  </table></div>
  <div class="cadre"><h2>4. Les groupes et les locaux</h2>
  <table><tr><th>Cours · activité</th><th>Local</th><th class="n">Taille max.</th><th class="n">Groupes</th></tr>
  ${lignes.map(l => l.acts.map(a => `<tr><td><b>${esc(l.c.cours_code)}</b> · ${esc(a.libelle)}</td><td>${esc(local(a))}</td><td class="n">${a.max_groupe || '—'}</td><td class="n">${Math.max(1, Number(a.groupes) || 1)}</td></tr>`).join('')).join('')}
  </table></div>
  <div class="cadre"><h2>5. La synthèse</h2>
  <table><tr><th>Cours</th><th class="n">Un étudiant</th><th class="n">dont évaluation</th><th class="n">Dossier</th><th class="n">Autonomie prise</th></tr>
  ${lignes.map(l => `<tr><td><b>${esc(l.c.cours_code)}</b> ${esc(l.c.nom || '')}</td><td class="n">${nf(l.etud)} p. · ${h(l.etud)}</td><td class="n">${nf(l.ev)} p.</td><td class="n">${nf(l.c.dp)} p.</td><td class="n">${nf(l.c.autonomie_placee)} p.</td></tr>`).join('')}
  <tr class="tot"><td>L’UE</td><td class="n">${nf(totEt)} p. · ${h(totEt)}</td><td class="n">${nf(lignes.reduce((t, l) => t + l.ev, 0))} p.</td><td class="n">${nf(totDp)} + ${nf(aut)} aut.</td><td class="n">${etat}</td></tr>
  </table></div>
</div>`;
}

r.get('/simulateur', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  // Tous les locaux de l'école, rangés par type, pour choisir une salle précise dans le verre.
  let salles = [];
  try { salles = db.prepare("SELECT nom, COALESCE(type, 'Autres') type, places FROM local WHERE COALESCE(actif, 1) = 1 ORDER BY type, places DESC, nom").all(); } catch { /* */ }
  res.json({ ...lireSimulateur(annee, section), salles });
});

/** Les types de locaux de la section : la liste entière ; un type retiré libère les activités qui le portaient. */
r.put('/simulateur/types', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const section = String(req.body?.section || '').trim(), types = Array.isArray(req.body?.types) ? req.body.types : null;
  if (!section || !types) return res.status(400).json({ error: 'section et types requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  db.transaction(() => {
    const gardes = new Set();
    types.forEach((t, i) => {
      const lib = String(t.libelle || '').trim(); if (!lib) return;
      const cap = Math.max(0, Math.round(Number(t.capacite) || 0));
      if (t.id && db.prepare('SELECT 1 FROM simu_type_local WHERE id = ? AND section = ?').get(t.id, section)) {
        db.prepare('UPDATE simu_type_local SET libelle = ?, capacite = ?, ordre = ? WHERE id = ?').run(lib, cap, i, t.id); gardes.add(Number(t.id));
      } else gardes.add(Number(db.prepare('INSERT INTO simu_type_local (section, libelle, capacite, ordre) VALUES (?,?,?,?)').run(section, lib, cap, i).lastInsertRowid));
    });
    for (const x of db.prepare('SELECT id FROM simu_type_local WHERE section = ?').all(section)) if (!gardes.has(x.id)) {
      const touchees = db.prepare('SELECT grille_activite_id g FROM grille_activite_local WHERE type_local_id = ?').all(x.id);
      db.prepare('DELETE FROM grille_activite_local WHERE type_local_id = ?').run(x.id);
      db.prepare('UPDATE grille_activite SET type_local_id = NULL WHERE type_local_id = ?').run(x.id);
      db.prepare('DELETE FROM simu_type_local WHERE id = ?').run(x.id);
      for (const t of touchees) synchroniserLocal(t.g);
    }
  })();
  res.json({ ok: true, types: db.prepare('SELECT id, libelle, capacite, ordre FROM simu_type_local WHERE section = ? ORDER BY ordre, id').all(section) });
});

/** L'activité d'un cours du verre (organisation 1) ; un cours sans découpage reçoit d'abord sa ligne « matière » aux périodes du
    dossier. Rend son identifiant. */
function activiteDe(annee, section, ue, coursCode, id) {
  if (id) return id;
  const o = organisationDe(annee, section, ue, true);
  db.prepare('INSERT INTO grille_cours (organisation_id, cours_code) VALUES (?, ?) ON CONFLICT(organisation_id, cours_code) DO NOTHING').run(o.id, coursCode);
  const gc = db.prepare('SELECT id FROM grille_cours WHERE organisation_id = ? AND cours_code = ?').get(o.id, coursCode);
  const deja = db.prepare('SELECT id FROM grille_activite WHERE grille_cours_id = ? ORDER BY ordre, id LIMIT 1').get(gc.id);
  if (deja) return deja.id;
  const dp = Number(db.prepare('SELECT cours_per FROM cours WHERE ue_num = ? AND cours_code = ? AND annee_scolaire = ?').get(ue, coursCode, annee)?.cours_per) || 0;
  const ins = db.prepare('INSERT INTO grille_activite (grille_cours_id, activite_id, periodes, vu_etudiant, ordre, groupes, nature) VALUES (?,?,?,1,?,1,?)');
  const ids = structureParDefaut(dp).map((a, i) => Number(ins.run(gc.id, a.activite_id, a.periodes, i, a.nature).lastInsertRowid));
  return ids[0];
}

/** Le local qui fixe la taille des groupes : parmi ceux cochés, la plus petite capacité (non nulle d'abord). */
function synchroniserLocal(id) {
  const t = db.prepare(`SELECT t.id FROM grille_activite_local l JOIN simu_type_local t ON t.id = l.type_local_id
    WHERE l.grille_activite_id = ? ORDER BY (t.capacite > 0) DESC, t.capacite, t.ordre, t.id LIMIT 1`).get(id);
  db.prepare('UPDATE grille_activite SET type_local_id = ? WHERE id = ?').run(t?.id ?? null, id);
}

/* ── LE CROISEMENT ACTIVITÉS × LOCAUX ET MATÉRIEL ─────────────────────────────────────────────────────────────── */
r.get('/croisement-locaux', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  const sim = lireSimulateur(annee, section);
  const materiels = db.prepare('SELECT id, libelle, ordre FROM simu_materiel WHERE section = ? ORDER BY ordre, id').all(section);
  const locaux = db.prepare('SELECT type_local_id FROM grille_activite_local WHERE grille_activite_id = ?');
  const mats = db.prepare('SELECT materiel_id FROM grille_activite_materiel WHERE grille_activite_id = ?');
  const brute = db.prepare('SELECT nature FROM grille_activite WHERE id = ?');
  const ues = sim.ues.map(u => {
    const o = organisationDe(annee, section, u.ue_num);
    const ueRow = db.prepare('SELECT ue_aut FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(u.ue_num, annee) || {};
    return { ...u, autonomie_ue: Number(ueRow.ue_aut) || 0, cours: u.cours.map(c => {
      const gc = o ? db.prepare('SELECT autonomie_placee, evaluation_mode FROM grille_cours WHERE organisation_id = ? AND cours_code = ?').get(o.id, c.cours_code) : null;
      return { ...c, autonomie_placee: Number(gc?.autonomie_placee) || 0, evaluation_mode: gc?.evaluation_mode || 'examen',
        activites: c.activites.map(a => ({ ...a, nature: a.id ? brute.get(a.id)?.nature || null : null,
          locaux: a.id ? locaux.all(a.id).map(x => x.type_local_id) : [], materiels: a.id ? mats.all(a.id).map(x => x.materiel_id) : [] })) };
    }) };
  });
  const typesActivite = db.prepare(`SELECT id, libelle, role, section, ue_num FROM activite_type
    WHERE (section IS NULL AND ue_num IS NULL) OR section = ? ORDER BY ordre, id`).all(section);
  for (const u of ues) u.due = dueDeLUE(u.ue_num, annee).statut;
  res.json({ annee, section, types: sim.types, registre: sim.registre, effectifs: sim.effectifs, materiels, types_activite: typesActivite, ues });
});

r.put('/croisement-locaux', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim(), ue = Number(b.ue_num);
  if (!section || !ue || !b.cours_code) return res.status(400).json({ error: 'section, UE et cours requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const local = b.type_local_id ? Number(b.type_local_id) : null, mat = b.materiel_id ? Number(b.materiel_id) : null;
  if (!local && !mat) return res.status(400).json({ error: 'un local ou un matériel requis' });
  if (local && !db.prepare('SELECT 1 FROM simu_type_local WHERE id = ? AND section = ?').get(local, section)) return res.status(400).json({ error: 'Type de local inconnu.' });
  if (mat && !db.prepare('SELECT 1 FROM simu_materiel WHERE id = ? AND section = ?').get(mat, section)) return res.status(400).json({ error: 'Matériel inconnu.' });
  let id = b.id ? Number(b.id) : null;
  db.transaction(() => {
    id = activiteDe(annee, section, ue, b.cours_code, id);
    if (local) {
      if (b.coche) db.prepare('INSERT OR IGNORE INTO grille_activite_local (grille_activite_id, type_local_id) VALUES (?, ?)').run(id, local);
      else db.prepare('DELETE FROM grille_activite_local WHERE grille_activite_id = ? AND type_local_id = ?').run(id, local);
      synchroniserLocal(id);
    } else if (b.coche) db.prepare('INSERT OR IGNORE INTO grille_activite_materiel (grille_activite_id, materiel_id) VALUES (?, ?)').run(id, mat);
    else db.prepare('DELETE FROM grille_activite_materiel WHERE grille_activite_id = ? AND materiel_id = ?').run(id, mat);
  })();
  res.json({ ok: true, id, type_local_id: db.prepare('SELECT type_local_id FROM grille_activite WHERE id = ?').get(id)?.type_local_id ?? null });
});

/* ── COUPER UN COURS ET PLACER L'AUTONOMIE, ACTIVITÉ PAR ACTIVITÉ. PUT /cours réécrit toutes les activités d'un cours (et perd
   donc leurs cases du croisement) : ces routes ne touchent que la ligne visée. Les périodes s'écrivent PAR GROUPE (ce que vit
   l'étudiant) ; le verre garde le total de l'enseignant = périodes d'un groupe × groupes. */
const NATURES_ACT = ['enseignement', 'remediation', 'evaluation', 'seconde_session'];
function activiteDeLaSection(id) {
  return db.prepare(`SELECT a.*, o.section, o.annee_scolaire, o.ue_num, g.cours_code FROM grille_activite a
    JOIN grille_cours g ON g.id = a.grille_cours_id JOIN organisation_ue o ON o.id = g.organisation_id WHERE a.id = ?`).get(id);
}
r.post('/conception/activite', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim(), ue = Number(b.ue_num);
  if (!section || !ue || !b.cours_code) return res.status(400).json({ error: 'section, UE et cours requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const nature = NATURES_ACT.includes(b.nature) ? b.nature : 'enseignement';
  const typeAct = b.activite_id ? Number(b.activite_id) : MATIERE_ID();
  let id;
  const tx = db.transaction(() => {
    const base = activiteDe(annee, section, ue, b.cours_code, null);   // le cours entier existe d'abord
    const gcId = db.prepare('SELECT grille_cours_id g FROM grille_activite WHERE id = ?').get(base).g;
    const ordre = Number(db.prepare('SELECT COALESCE(MAX(ordre), 0) m FROM grille_activite WHERE grille_cours_id = ?').get(gcId).m) + 1;
    id = Number(db.prepare(`INSERT INTO grille_activite (grille_cours_id, activite_id, periodes, vu_etudiant, ordre, groupes, nature, autonomie)
      VALUES (?,?,?,1,?,1,?,?)`).run(gcId, typeAct, Math.max(0, Number(b.periodes_groupe) || 0), ordre, nature, b.autonomie ? 1 : 0).lastInsertRowid);
    recalculerAutonomie(gcId);
  });
  try { tx(); } catch (e) { return res.status(e.statut || 500).json({ error: e.message }); }
  res.json({ ok: true, id });
});
r.patch('/conception/activite/:id', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const a = activiteDeLaSection(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Activité introuvable.' });
  if (!sectionAutorisee(req.user, a.section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const b = req.body || {};
  const champs = {};
  if (b.activite_id !== undefined) champs.activite_id = b.activite_id ? Number(b.activite_id) : null;
  if (b.nature !== undefined) champs.nature = NATURES_ACT.includes(b.nature) ? b.nature : null;
  if (b.vu_etudiant !== undefined) champs.vu_etudiant = b.vu_etudiant ? 1 : 0;
  if (b.autonomie !== undefined) champs.autonomie = b.autonomie ? 1 : 0;
  if (b.periodes_groupe !== undefined) {
    const pg = Math.max(0, Number(b.periodes_groupe) || 0);
    champs.periodes = Math.round(pg * Math.max(1, Number(a.groupes) || 1) * 100) / 100;
  }
  const cles = Object.keys(champs);
  if (!cles.length) return res.json({ ok: true });
  try {
    db.transaction(() => {
      db.prepare(`UPDATE grille_activite SET ${cles.map(k => `${k} = ?`).join(', ')} WHERE id = ?`).run(...cles.map(k => champs[k]), a.id);
      recalculerAutonomie(a.grille_cours_id);
    })();
  } catch (e) { return res.status(e.statut || 500).json({ error: e.message }); }
  res.json({ ok: true });
});
r.delete('/conception/activite/:id', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const a = activiteDeLaSection(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Activité introuvable.' });
  if (!sectionAutorisee(req.user, a.section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const n = db.prepare('SELECT COUNT(*) n FROM grille_activite WHERE grille_cours_id = ?').get(a.grille_cours_id).n;
  if (n <= 1) return res.status(409).json({ error: 'Un cours garde au moins une activité : on ne retire pas le cours du dossier pédagogique.' });
  db.transaction(() => {
    db.prepare('DELETE FROM grille_activite_local WHERE grille_activite_id = ?').run(a.id);
    db.prepare('DELETE FROM grille_activite_materiel WHERE grille_activite_id = ?').run(a.id);
    db.prepare('DELETE FROM grille_activite WHERE id = ?').run(a.id);
    recalculerAutonomie(a.grille_cours_id);
  })();
  res.json({ ok: true });
});
/** L'autonomie placée sur un cours et son mode d'évaluation, sans toucher à ses activités. */
r.put('/conception/cours', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim(), ue = Number(b.ue_num);
  if (!section || !ue || !b.cours_code) return res.status(400).json({ error: 'section, UE et cours requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  db.transaction(() => {
    const base = activiteDe(annee, section, ue, b.cours_code, null);
    const gcId = db.prepare('SELECT grille_cours_id g FROM grille_activite WHERE id = ?').get(base).g;
    // L'autonomie ne se saisit plus : elle se lit de ses activités.
    if (b.evaluation_mode !== undefined) db.prepare('UPDATE grille_cours SET evaluation_mode = ? WHERE id = ?')
      .run(['continue', 'controles'].includes(b.evaluation_mode) ? b.evaluation_mode : 'examen', gcId);
  })();
  res.json({ ok: true });
});

/** Le matériel de la section (comme les types de locaux) : ce qu'une activité peut demander. */
r.put('/simulateur/materiels', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const section = String(req.body?.section || '').trim(), liste = Array.isArray(req.body?.materiels) ? req.body.materiels : null;
  if (!section || !liste) return res.status(400).json({ error: 'section et matériels requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  db.transaction(() => {
    const gardes = new Set();
    liste.forEach((m, i) => {
      const lib = String(m.libelle || '').trim(); if (!lib) return;
      if (m.id && db.prepare('SELECT 1 FROM simu_materiel WHERE id = ? AND section = ?').get(m.id, section)) {
        db.prepare('UPDATE simu_materiel SET libelle = ?, ordre = ? WHERE id = ?').run(lib, i, m.id); gardes.add(Number(m.id));
      } else gardes.add(Number(db.prepare('INSERT INTO simu_materiel (section, libelle, ordre) VALUES (?,?,?)').run(section, lib, i).lastInsertRowid));
    });
    for (const x of db.prepare('SELECT id FROM simu_materiel WHERE section = ?').all(section)) if (!gardes.has(x.id)) {
      db.prepare('DELETE FROM grille_activite_materiel WHERE materiel_id = ?').run(x.id);
      db.prepare('DELETE FROM simu_materiel WHERE id = ?').run(x.id);
    }
  })();
  res.json({ ok: true, materiels: db.prepare('SELECT id, libelle, ordre FROM simu_materiel WHERE section = ? ORDER BY ordre, id').all(section) });
});

/** Le local d'une activité et son maximum. Un cours sans découpage reçoit d'abord sa ligne « matière » aux périodes du dossier. */
r.put('/simulateur/activite', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim(), ue = Number(b.ue_num);
  if (!section || !ue || !b.cours_code) return res.status(400).json({ error: 'section, UE et cours requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const type = b.type_local_id ? Number(b.type_local_id) : null;
  if (type && !db.prepare('SELECT 1 FROM simu_type_local WHERE id = ? AND section = ?').get(type, section)) return res.status(400).json({ error: 'Type de local inconnu.' });
  const max = b.max_groupe ? Math.max(1, Math.round(Number(b.max_groupe))) : null;
  let id = b.id ? Number(b.id) : null;
  db.transaction(() => {
    id = activiteDe(annee, section, ue, b.cours_code, id);
    db.prepare('UPDATE grille_activite SET max_groupe = ? WHERE id = ?').run(max, id);
    if (b.type_local_id !== undefined) {
      // Le choix d'un seul local (le simulateur) remplace les cases du croisement ; plusieurs cases se règlent dans le croisement.
      db.prepare('DELETE FROM grille_activite_local WHERE grille_activite_id = ?').run(id);
      if (type) db.prepare('INSERT INTO grille_activite_local (grille_activite_id, type_local_id) VALUES (?, ?)').run(id, type);
      synchroniserLocal(id);
    }
  })();
  res.json({ ok: true, id });
});

/** Le plafond de groupe d'un cours, pour l'année (cours.plafond_groupe ; vide = pas de plafond). */
r.put('/simulateur/plafond', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim();
  if (!section || !b.cours_code) return res.status(400).json({ error: 'section et cours requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const v = b.plafond === null || b.plafond === '' || b.plafond === undefined ? null : Math.max(1, Math.round(Number(b.plafond) || 0));
  const n = db.prepare('UPDATE cours SET plafond_groupe = ? WHERE cours_code = ? AND annee_scolaire = ?').run(v, b.cours_code, annee).changes;
  if (!n) return res.status(404).json({ error: `Cours ${b.cours_code} absent de ${annee}.` });
  res.json({ ok: true, plafond: v });
});

/* ── L'ASSISTANT « PRÉPARER L'ANNÉE ». ─────────────────────────────────────────────────────────────── */
const anneeAvant = a => { const d = Number(String(a).slice(0, 4)) - 1; return `${d}-${d + 1}`; };

r.get('/preparation', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req);
  const existe = !!db.prepare('SELECT 1 FROM annee_scolaire WHERE code = ?').get(annee);
  const source = anneeAvant(annee);
  const masquees = new Set(db.prepare('SELECT section FROM section_masquee WHERE annee_scolaire = ?').all(annee).map(x => x.section));
  const sections = db.prepare('SELECT code, libelle FROM section ORDER BY libelle, code').all().map(sec => {
    const plac = existe ? placementsSection(sec.code, annee) : {};
    const fermes = blocsFermes(annee, sec.code);
    const eff = Object.fromEntries(db.prepare('SELECT cle, n FROM simu_effectif WHERE annee_scolaire = ? AND section = ?').all(annee, sec.code).map(x => [x.cle, x.n]));
    const parBloc = {};
    for (const p of Object.values(plac)) { const b = p.bloc || ''; (parBloc[b] ||= []).push(p.ue_num); }
    const blocs = Object.entries(parBloc).filter(([b]) => b).sort((a, b) => a[0].localeCompare(b[0])).map(([bloc, ues]) => ({
      bloc, nb_ue: ues.length, organise: !fermes.has(bloc), nouveaux: eff[bloc] ?? null,
      inscrits_passe: inscritsDeLaSection(sec.code, source, ues),
    }));
    return { code: sec.code, libelle: sec.libelle || sec.code, ouverte: !masquees.has(sec.code), nb_ue: Object.keys(plac).length, blocs };
  }).filter(x => x.nb_ue > 0 || !x.ouverte);
  res.json({ annee, source, existe, sections });
});

r.put('/preparation/bloc', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim(), bloc = String(b.bloc || '').trim();
  if (!section || !bloc) return res.status(400).json({ error: 'section et bloc requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  db.prepare(`INSERT INTO simu_bloc (annee_scolaire, section, bloc, organise, maj_le, maj_par) VALUES (?,?,?,?, datetime('now'), ?)
    ON CONFLICT(annee_scolaire, section, bloc) DO UPDATE SET organise = excluded.organise, maj_le = excluded.maj_le, maj_par = excluded.maj_par`)
    .run(annee, section, bloc, b.organise === false ? 0 : 1, req.user?.email || null);
  res.json({ ok: true });
});

/** La simulation d'une section : chaque UE avec 1. les inscrits réels de l'année passée, 2. l'effectif projeté (saisi pour l'UE,
    sinon l'estimation, sinon l'effectif du bloc). Même règle de groupes que partout (`groupesPour`). */
function simulerSection(section, annee) {
  const sim = lireSimulateur(annee, section);
  const proj = new Map(projeterEffectifs(section, annee).ues.map(u => [u.ue_num, u]));
  const cap = new Map(sim.types.map(t => [t.id, Number(t.capacite) || 0]));
  const nomLocal = new Map(sim.types.map(t => [t.id, t.libelle]));
  const vide = () => ({ n: 0, groupes: 0, periodes: 0, etp: 0 });
  const tot = { passe: vide(), projete: vide(), locaux: {} };
  const ues = sim.ues.map(u => {
    const p = proj.get(u.ue_num) || {};
    const nP = p.inscrits_actuels ?? 0;
    const nJ = sim.effectifs[`ue:${u.ue_num}`] ?? p.estimation ?? sim.effectifs[u.bloc] ?? 0;
    const r = { ue_num: u.ue_num, nom: u.nom, bloc: u.bloc, passe: { ...vide(), n: nP }, projete: { ...vide(), n: nJ },
      source: sim.effectifs[`ue:${u.ue_num}`] != null ? 'saisi' : p.estimation != null ? 'estime' : 'bloc' };
    for (const c of u.cours) for (const a of c.activites) {
      for (const [cle, n] of [['passe', nP], ['projete', nJ]]) {
        const g = groupesPour(n, cap.get(a.type_local_id), a.max_groupe, c.plafond);
        const per = (Number(a.periodes_groupe) || 0) * g;
        r[cle].groupes += g; r[cle].periodes += per; r[cle].etp += per / (c.ct_pp === 'PP' ? 1000 : 800);
        const k = nomLocal.get(a.type_local_id) || 'Sans local';
        (tot.locaux[k] ||= { passe: 0, projete: 0 })[cle] += g;
      }
    }
    for (const cle of ['passe', 'projete']) for (const f of ['n', 'groupes', 'periodes', 'etp']) tot[cle][f] += r[cle][f];
    return r;
  });
  return { section, ues, total: tot };
}

r.get('/simulation-annee', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req);
  const masquees = new Set(db.prepare('SELECT section FROM section_masquee WHERE annee_scolaire = ?').all(annee).map(x => x.section));
  const voulue = String(req.query.section || '').trim();
  const codes = voulue ? [voulue] : db.prepare('SELECT code FROM section ORDER BY libelle, code').all().map(x => x.code).filter(c => !masquees.has(c));
  const sections = codes.map(c => simulerSection(c, annee)).filter(x => x.ues.length);
  if (voulue) return res.json({ annee, source: anneeAvant(annee), ...sections[0] });
  res.json({ annee, source: anneeAvant(annee), sections: sections.map(x => ({ section: x.section, nb_ue: x.ues.length, total: x.total })) });
});

/* L'EFFECTIF ESTIMÉ DE CHAQUE UE : taux de réussite des 3 dernières années, doublement mesuré, prérequis du schéma.
   Lecture seule ; « reprendre » écrit les effectifs par UE (ue:N), sans écraser une saisie sauf si on le demande. */
r.get('/projection', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  res.json(projeterEffectifs(section, annee));
});
/* LA PYRAMIDE : blocs, UE et cohortes d'une section, trois années passées, l'année en cours et la projetée. Lecture seule. */
r.get('/pyramide', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  try { res.json(pyramideSection(section, annee)); } catch (e) { res.status(500).json({ error: e.message }); }
});
r.post('/projection/reprendre', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const p = projeterEffectifs(section, annee);
  const changes = p.ues.filter(u => u.estimation != null && u.estimation !== u.saisi && (b.ecraser || u.saisi == null))
    .map(u => ({ ue_num: u.ue_num, avant: u.saisi, apres: u.estimation }));
  if (!b.ecrire) return res.json({ simulation: true, changes, gardes: p.ues.filter(u => u.saisi != null && u.estimation != null && u.saisi !== u.estimation && !b.ecraser).length });
  db.transaction(() => {
    for (const c of changes) db.prepare(`INSERT INTO simu_effectif (annee_scolaire, section, cle, n, maj_le, maj_par) VALUES (?,?,?,?, datetime('now'), ?)
      ON CONFLICT(annee_scolaire, section, cle) DO UPDATE SET n = excluded.n, maj_le = excluded.maj_le, maj_par = excluded.maj_par`)
      .run(annee, section, `ue:${c.ue_num}`, c.apres, req.user?.email || null);
  })();
  res.json({ ok: true, ecrit: changes.length, changes });
});

/** Les effectifs simulés : par bloc (« BA1 ») et, au besoin, par UE (« ue:250 »). */
r.put('/simulateur/effectifs', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim();
  if (!section || !b.effectifs || typeof b.effectifs !== 'object') return res.status(400).json({ error: 'section et effectifs requis' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  db.transaction(() => {
    for (const [cle, v] of Object.entries(b.effectifs)) {
      if (!/^(BA\d|BE\d|FC|ue:\d+|[A-Z]{1,3}\d?)$/.test(cle)) continue;
      if (v === null || v === '') db.prepare('DELETE FROM simu_effectif WHERE annee_scolaire = ? AND section = ? AND cle = ?').run(annee, section, cle);
      else db.prepare(`INSERT INTO simu_effectif (annee_scolaire, section, cle, n, maj_le, maj_par) VALUES (?,?,?,?, datetime('now'), ?)
        ON CONFLICT(annee_scolaire, section, cle) DO UPDATE SET n = excluded.n, maj_le = excluded.maj_le, maj_par = excluded.maj_par`)
        .run(annee, section, cle, Math.max(0, Math.round(Number(v) || 0)), req.user?.email || null);
    }
  })();
  res.json({ ok: true });
});

/** « Adopter » : les groupes simulés entrent dans le verre (organisation 1), périodes de l'enseignant recalculées. Simulation d'abord. */
r.post('/simulateur/adopter', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee || anneeDeTravail(req), section = String(b.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  if (!sectionAutorisee(req.user, section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const d = lireSimulateur(annee, section);
  const cap = new Map(d.types.map(t => [t.id, t.capacite]));
  const changes = [];
  // Sans effectif saisi pour l'UE ni pour son bloc, son estimation — comme à l'écran.
  let est = new Map(); try { est = new Map(projeterEffectifs(section, annee).ues.map(u => [u.ue_num, u.estimation])); } catch { /* sans projection */ }
  for (const u of d.ues) {
    const n = d.effectifs[`ue:${u.ue_num}`] ?? d.effectifs[u.bloc] ?? est.get(u.ue_num);
    if (!(n > 0)) continue;
    for (const c of u.cours) for (const a of c.activites) {
      if (!a.id || (!a.type_local_id && !a.max_groupe && !c.plafond)) continue;
      const g = groupesPour(n, cap.get(a.type_local_id), a.max_groupe, c.plafond);
      if (g !== a.groupes) changes.push({ id: a.id, ue_num: u.ue_num, cours_code: c.cours_code, activite: a.libelle, avant: a.groupes, apres: g,
        periodes: Math.round(a.periodes_groupe * g * 100) / 100 });
    }
  }
  if (!b.ecrire) return res.json({ simulation: true, changes });
  db.transaction(() => {
    for (const x of changes) db.prepare('UPDATE grille_activite SET groupes = ?, periodes = ? WHERE id = ?').run(x.apres, x.periodes, x.id);
  })();
  res.json({ ok: true, ecrit: changes.length, changes });
});

/* LES ATTRIBUTIONS NAISSENT DU VERRE. Pour chaque organisation d'une UE et chaque activité de son verre : une
   ligne par groupe (« Ts » s'il n'y en a qu'un, sinon la suite de la section : A, B… ou 1, 2…), aux périodes du verre divisées
   par le nombre de groupes, « à désigner ». L'autonomie placée sur un cours va sur sa première ligne. Une activité qui a déjà des
   lignes d'attribution n'est pas touchée (elle est nommée) : on ne double rien. Simulation d'abord ; les attributions s'écrivent
   par la direction et le secrétariat (une coordination demande). */
r.post('/vers-attributions', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req);
  const section = String(b.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  const simulation = b.simulation !== false;
  if (!simulation && req.user?.role === 'coordination') return res.status(403).json({ error: 'Les attributions s’écrivent par la direction ou le secrétariat : demandez-leur de les créer depuis le verre.' });
  let ues = (Array.isArray(b.ue_nums) ? b.ue_nums : b.ue_num ? [b.ue_num] : []).map(Number).filter(Boolean);
  if (!ues.length) ues = db.prepare(`SELECT DISTINCT o.ue_num FROM organisation_ue o JOIN grille_cours gc ON gc.organisation_id = o.id
    WHERE o.annee_scolaire = ? AND o.section = ? ORDER BY o.ue_num`).all(annee, section).map(x => x.ue_num);
  const mode = modeGroupes(section);
  const aDes = db.prepare(`SELECT id FROM professeur WHERE COALESCE(est_a_designer, 0) = 1 OR nom = 'À DÉSIGNER' LIMIT 1`).get()?.id ?? null;
  const ctpp = db.prepare('SELECT ct_pp FROM cours WHERE cours_code = ? ORDER BY (annee_scolaire = ?) DESC LIMIT 1');
  const existe = db.prepare(`SELECT COUNT(*) n FROM attribution WHERE annee_scolaire = ? AND ue_num = ? AND COALESCE(num_organisation, 1) = ?
    AND code_cours = ? AND COALESCE(activite_id, 0) = COALESCE(?, 0) AND (section = ? OR section IS NULL)`);
  const rapport = { a_creer: [], a_retirer: [], renommer: [], deja: [], sans_verre: [] };
  for (const ue of ues) {
    let vide = true;
    for (const org of organisationsDe(section, ue, annee)) {
      const o = organisationDe(annee, section, ue, false, org);
      if (!o) continue;
      for (const gc of db.prepare('SELECT * FROM grille_cours WHERE organisation_id = ? ORDER BY cours_code').all(o.id)) {
        const acts = db.prepare(`SELECT ga.*, at.libelle FROM grille_activite ga LEFT JOIN activite_type at ON at.id = ga.activite_id
          WHERE ga.grille_cours_id = ? ORDER BY ga.ordre, ga.id`).all(gc.id).filter(a => Number(a.periodes) > 0);
        let autonomie = Number(gc.autonomie_placee) || 0;
        for (const a of acts) {
          vide = false;
          const n = Math.max(1, Number(a.groupes) || 1);
          const ligne = { ue_num: ue, num_organisation: org, cours_code: gc.cours_code, activite_id: a.activite_id || null,
            activite: a.libelle || 'Matière', groupes: n, periodes_par_groupe: Math.round(Number(a.periodes) / n * 100) / 100 };
          if (existe.get(annee, ue, org, gc.cours_code, a.activite_id || null, section).n) {
            /* LES GROUPES SUIVENT LA PRÉPARATION : une activité qui a déjà ses lignes reçoit une ligne « à désigner » par groupe
               nouveau ; un groupe en trop n'est retiré que s'il est encore « à désigner » (un professeur nommé ne disparaît pas). */
            const lignesEx = db.prepare(`SELECT id, code, professeur_id FROM attribution WHERE annee_scolaire = ? AND ue_num = ?
              AND COALESCE(num_organisation, 1) = ? AND code_cours = ? AND COALESCE(activite_id, 0) = COALESCE(?, 0)
              AND (section = ? OR section IS NULL) ORDER BY COALESCE(num_groupe, 0), id`).all(annee, ue, org, gc.cours_code, a.activite_id || null, section);
            if (n > lignesEx.length) {
              // Une ligne « Ts » qui devient un groupe parmi d'autres prend le premier code de groupe.
              if (lignesEx.length === 1 && String(lignesEx[0].code) === 'Ts') { const c0 = codeGroupe(0, mode, org); rapport.renommer.push({ id: lignesEx[0].id, code: c0 }); lignesEx[0].code = c0; }
              const pris = new Set(lignesEx.map(x => String(x.code)));
              const tous = Array.from({ length: n + lignesEx.length + 2 }, (_, i) => codeGroupe(i, mode, org)).filter(c => !pris.has(String(c)) && c !== 'Ts');
              ligne.codes = tous.slice(0, n - lignesEx.length); ligne.autonomie = 0; ligne.ajout = true;
              rapport.a_creer.push(ligne);
            } else if (n < lignesEx.length) {
              const libres = lignesEx.filter(x => aDes != null && Number(x.professeur_id) === Number(aDes)).reverse().slice(0, lignesEx.length - n);
              rapport.a_retirer.push({ ...ligne, ids: libres.map(x => x.id), codes: libres.map(x => x.code), nommes: lignesEx.length - n - libres.length });
            } else rapport.deja.push(ligne);
            continue;
          }
          ligne.codes = n === 1 ? ['Ts'] : Array.from({ length: n }, (_, i) => codeGroupe(i, mode, org));
          ligne.autonomie = autonomie; autonomie = 0;
          rapport.a_creer.push(ligne);
        }
      }
    }
    if (vide) rapport.sans_verre.push(ue);
  }
  rapport.lignes = rapport.a_creer.reduce((t, l) => t + l.codes.length, 0);
  rapport.retraits = rapport.a_retirer.reduce((t, l) => t + l.ids.length, 0);
  if (simulation) return res.json(rapport);
  const ins = db.prepare(`INSERT INTO attribution (section, etablissement_referent, contrat_mdp, organisation, annee_scolaire, ue_num,
      num_organisation, code_cours, type_cours, code, nb_groupes, split_groupe, num_groupe, activite_id, professeur_id,
      cours_ept_ad, coordination_encadrement, periodes_attribuees, autonomie_attribuee, commentaire, created_by)
    VALUES (?, 'IIP', 'IIP', 'x', ?, ?, ?, ?, ?, ?, ?, 'N', ?, ?, ?, 'C', 'Cours', ?, ?, 'Créée depuis le verre (laboratoire)', ?)`);
  db.transaction(() => {
    for (const l of rapport.a_creer) l.codes.forEach((code, i) => ins.run(section, annee, l.ue_num, l.num_organisation, l.cours_code,
      ctpp.get(l.cours_code, annee)?.ct_pp || null, code, l.groupes, i + 1, l.activite_id, aDes, l.periodes_par_groupe,
      i === 0 ? l.autonomie : 0, req.user?.email || null));
    for (const l of rapport.a_retirer) for (const id of l.ids) db.prepare('DELETE FROM attribution WHERE id = ?').run(id);
    for (const x of rapport.renommer) db.prepare('UPDATE attribution SET code = ? WHERE id = ?').run(x.code, x.id);
  })();
  res.json({ ...rapport, ecrit: rapport.lignes, retire: rapport.retraits });
});

/**
 * LE GRAND NETTOYAGE DU LABORATOIRE.
 * Ce qui part : les verres et leurs couches (grille_cours, grille_activite), le plan
 * enregistré (plan_creneau), les briques et leurs réglages, les locaux des
 * activités, les cases stage bloquant, congés et autonomie mise de côté — et, sur
 * demande seulement, les dates des UE (Dates des UE et l'échéancier les lisent).
 * Ce qui reste : les UE, les cours (le dossier), les plages, les priorités, les
 * attributions. TOUT EST SAUVEGARDÉ AVANT (labo_sauvegarde) et se restaure.
 */
function migrerSauvegardes() {
  db.exec(`CREATE TABLE IF NOT EXISTS labo_sauvegarde (
    id INTEGER PRIMARY KEY AUTOINCREMENT, annee_scolaire TEXT NOT NULL, section TEXT NOT NULL,
    motif TEXT, contenu TEXT NOT NULL, cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')))`);
}
const lire = (sql, ...p) => { try { return db.prepare(sql).all(...p); } catch { return []; } };
function instantane(annee, section) {
  const orgs = lire('SELECT * FROM organisation_ue WHERE annee_scolaire = ? AND section = ?', annee, section);
  const ids = orgs.map(o => o.id);
  const gc = ids.length ? lire(`SELECT * FROM grille_cours WHERE organisation_id IN (${ids.map(() => '?').join(',')})`, ...ids) : [];
  const gcIds = gc.map(x => x.id);
  const ga = gcIds.length ? lire(`SELECT * FROM grille_activite WHERE grille_cours_id IN (${gcIds.map(() => '?').join(',')})`, ...gcIds) : [];
  return { organisations: orgs, grille_cours: gc, grille_activite: ga,
    plan_creneau: lire('SELECT * FROM plan_creneau WHERE annee_scolaire = ? AND section = ?', annee, section),
    horaire_local_activite: lire('SELECT * FROM horaire_local_activite WHERE annee_scolaire = ? AND section = ?', annee, section),
    groupe_commun_reglage: lire('SELECT * FROM groupe_commun_reglage WHERE annee_scolaire = ? AND section = ?', annee, section),
    groupe_commun_brique: lire('SELECT * FROM groupe_commun_brique WHERE annee_scolaire = ? AND section = ?', annee, section) };
}
function sauvegarder(annee, section, motif, par) {
  migrerSauvegardes();
  const c = instantane(annee, section);
  const id = db.prepare('INSERT INTO labo_sauvegarde (annee_scolaire, section, motif, contenu, cree_par) VALUES (?,?,?,?,?)')
    .run(annee, section, motif, JSON.stringify(c), par).lastInsertRowid;
  return { id, compte: { verres: c.grille_cours.length, couches: c.grille_activite.length, plan: c.plan_creneau.length, briques: c.groupe_commun_brique.length } };
}
function vider(annee, section, avecDates) {
  const orgs = lire('SELECT id FROM organisation_ue WHERE annee_scolaire = ? AND section = ?', annee, section).map(o => o.id);
  const run = (sql, ...p) => { try { return db.prepare(sql).run(...p).changes; } catch { return 0; } };
  if (orgs.length) {
    const ph = orgs.map(() => '?').join(',');
    run(`DELETE FROM grille_activite WHERE grille_cours_id IN (SELECT id FROM grille_cours WHERE organisation_id IN (${ph}))`, ...orgs);
    run(`DELETE FROM grille_cours WHERE organisation_id IN (${ph})`, ...orgs);
    run(`UPDATE organisation_ue SET stage_bloquant = 0, cours_pendant_conges = 0, autonomie_reservee = 0, autonomie_motif = NULL${avecDates ? ', date_debut = NULL, date_fin = NULL' : ''} WHERE id IN (${ph})`, ...orgs);
  }
  for (const t of ['plan_creneau', 'horaire_local_activite', 'groupe_commun_reglage', 'groupe_commun_brique'])
    run(`DELETE FROM ${t} WHERE annee_scolaire = ? AND section = ?`, annee, section);
}
function inserer(table, lignes) {
  for (const l of lignes) {
    const cols = Object.keys(l);
    try { db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map(k => l[k])); } catch { /* colonne disparue : on passe */ }
  }
}

r.post('/nettoyer', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  const b = req.body || {};
  const annee = b.annee_scolaire || anneeDeTravail(req), section = String(b.section || '').trim();
  if (!section) return res.status(400).json({ error: 'section requise' });
  const c = instantane(annee, section);
  const compte = { verres: c.grille_cours.length, couches: c.grille_activite.length, plan: c.plan_creneau.length,
    briques: c.groupe_commun_brique.length, ues_datees: c.organisations.filter(o => o.date_debut).length };
  if (b.simulation !== false) return res.json({ compte });
  let sauvegarde;
  db.transaction(() => {
    sauvegarde = sauvegarder(annee, section, 'avant le grand nettoyage', req.user?.email || null);
    vider(annee, section, !!b.dates);
  })();
  res.json({ ok: true, compte, sauvegarde_id: sauvegarde.id });
});

r.get('/sauvegardes', authRequired, (req, res) => {
  migrerSauvegardes();
  const annee = req.query.annee || anneeDeTravail(req), section = String(req.query.section || '');
  res.json(db.prepare(`SELECT id, motif, cree_par, cree_le, length(contenu) taille FROM labo_sauvegarde
    WHERE annee_scolaire = ? AND section = ? ORDER BY id DESC LIMIT 30`).all(annee, section));
});

r.post('/sauvegardes/:id/restaurer', authRequired, roleRequired('admin', 'editeur', 'coordination'), (req, res) => {
  migrerSauvegardes();
  const s0 = db.prepare('SELECT * FROM labo_sauvegarde WHERE id = ?').get(Number(req.params.id));
  if (!s0) return res.status(404).json({ error: 'Sauvegarde introuvable' });
  const c = JSON.parse(s0.contenu);
  db.transaction(() => {
    // L'état actuel est sauvé lui aussi : une restauration se défait.
    sauvegarder(s0.annee_scolaire, s0.section, `avant la restauration du ${s0.cree_le}`, req.user?.email || null);
    vider(s0.annee_scolaire, s0.section, true);
    for (const o of c.organisations || []) {
      try {
        db.prepare(`UPDATE organisation_ue SET date_debut = ?, date_fin = ?, nb_semaines = ?, stage_bloquant = ?, cours_pendant_conges = ?,
          autonomie_reservee = ?, autonomie_motif = ? WHERE id = ?`).run(o.date_debut, o.date_fin, o.nb_semaines, o.stage_bloquant || 0,
          o.cours_pendant_conges || 0, o.autonomie_reservee || 0, o.autonomie_motif || null, o.id);
      } catch { /* */ }
    }
    inserer('grille_cours', c.grille_cours || []); inserer('grille_activite', c.grille_activite || []);
    inserer('plan_creneau', c.plan_creneau || []); inserer('horaire_local_activite', c.horaire_local_activite || []);
    inserer('groupe_commun_reglage', c.groupe_commun_reglage || []); inserer('groupe_commun_brique', c.groupe_commun_brique || []);
  })();
  res.json({ ok: true });
});

/** Les activités proposables : celles de la maison, plus celles de la section. */
r.get('/activites', authRequired, (req, res) => {
  const section = String(req.query.section || '').trim();
  try {
    res.json(db.prepare(`SELECT id, libelle, section, ordre, role FROM activite_type
      WHERE section IS NULL OR section = ? ORDER BY section IS NOT NULL, ordre, libelle`)
      .all(section));
  } catch { res.json([]); }
});

export default r;
