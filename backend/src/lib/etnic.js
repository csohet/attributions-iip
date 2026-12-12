// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES TABLES ETNIC — la correspondance entre Lucie et les services de l'ETNIC (eProm, SIEL/SEPS).
 *
 * Deux sortes de tables :
 *  1. les TRADUCTIONS : une valeur de Lucie → un code de l'ETNIC (titre d'accès, exemption, base de VA,
 *     résultat, niveau, statut de l'enseignant, pays…). Les codes viennent des manuels de l'ETNIC
 *     (SEPS EnregistrerInscriptions 2.4, EnregistrerEtudiants 2.3, eProm Document 3). Lucie propose une
 *     traduction (origine « propose ») que la direction confirme ou corrige (origine « direction »).
 *     Une valeur sans code est « à traduire » : rien ne bloque ici, seul un envoi futur la refusera.
 *  2. les NUMÉROS : l'identifiant que l'ETNIC donne à nos objets (numéro administratif d'une UE,
 *     numéro d'organisation, branche d'un cours, cfNum d'un étudiant, matricule d'un enseignant,
 *     identifiants FASE). Ils se rempliront par les services ; on peut les saisir d'ici là.
 *     Le matricule de l'enseignant vit déjà sur sa fiche (`professeur.matricule`) : on l'y écrit.
 */
import db from '../db/index.js';
import { MOTIFS_DI, MOTIFS_DIS } from '../routes/droitInscription.js';
import { BASES } from './valorisation.js';
import { TITRES_ACCES } from './profilEtudiant.js';
import { paysDe } from './pays.js';
import { readFileSync } from 'node:fs';

/* Les codes INS des pays : nomenclature GEOBEL de Statbel (donnees/pays-ins.json), par code ISO.
   Un pays apparu après la nomenclature (Kosovo, Soudan du Sud) n'y est pas : il reste « à traduire ». */
let PAYS_INS = {};
try { PAYS_INS = JSON.parse(readFileSync(new URL('../donnees/pays-ins.json', import.meta.url), 'utf-8')).pays || {}; }
catch (e) { console.error('[etnic] codes INS des pays :', e.message); }
const CODES_PAYS = (() => {
  const vus = new Map();
  for (const { ins, nom } of Object.values(PAYS_INS)) vus.set(ins, vus.has(ins) ? `${vus.get(ins)} · ${nom}` : nom);
  return [...vus].sort((a, b) => a[0].localeCompare(b[0]));
})();
const PROPOSE_PAYS = Object.fromEntries(Object.entries(PAYS_INS).map(([iso, p]) => [iso, p.ins]));

export function migrerEtnic(dbx = db) {
  dbx.exec(`CREATE TABLE IF NOT EXISTS etnic_traduction (
      famille TEXT NOT NULL, valeur TEXT NOT NULL, code TEXT, origine TEXT NOT NULL DEFAULT 'direction',
      maj_par TEXT, maj_le TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (famille, valeur))`);
  dbx.exec(`CREATE TABLE IF NOT EXISTS etnic_identifiant (
      objet TEXT NOT NULL, cle TEXT NOT NULL, annee_scolaire TEXT NOT NULL DEFAULT '', valeur TEXT,
      maj_par TEXT, maj_le TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (objet, cle, annee_scolaire))`);
}
migrerEtnic();

/* Une colonne peut manquer sur une base ancienne : la liste reste celle par défaut. */
const lire = (sql, ...a) => { try { return db.prepare(sql).all(...a); } catch { return []; } };

const SOURCE_INSCRIPTIONS = 'SEPS — EnregistrerInscriptions 2.4';

/* Les codes de l'admission se composent : CodeAdmission, puis le type d'enseignement et le titre (TITREBEL),
   l'équivalence (TITREETR) ou la valorisation (AUTRE). Un code de Lucie les écrit d'un tenant, séparés par « / ». */
const TYPES_ENS = {
  PRI: 'Primaire', SIPE: 'Secondaire inférieur de plein exercice', SSPE: 'Secondaire supérieur de plein exercice',
  SIPS: 'Secondaire inférieur de promotion sociale', SSPS: 'Secondaire supérieur de promotion sociale',
  SCPE: 'Supérieur de plein exercice, type court', SLPE: 'Supérieur de plein exercice, type long',
  SCPS: 'Supérieur de promotion sociale, type court', SLPS: 'Supérieur de promotion sociale, type long',
};
const TITRES_PAR_TYPE = {
  PRI: ['CEB'], SIPE: ['CE1D', 'CESI'], SIPS: ['CEB', 'CE1D', 'CESI', 'CQINF'],
  SSPE: ['CE2D', 'CQ4', 'CESSG', 'CESST', 'CESSQ', 'CESSP', 'CESSA', 'CE6P', 'CQ6', 'CQ7', 'DAES'],
  SSPS: ['CE2D', 'CESS', 'CQSUP'],
  SCPE: ['BES', 'BACH', 'BACHSPE'], SCPS: ['BES', 'BACH', 'BACHSPE'],
  SLPE: ['MAST', 'MASTSPE', 'DOC'], SLPS: ['MAST'],
};
const ADM_VA = {
  C01: 'Admission ou dispense V1 (formelle)', C02: 'Admission ou dispense V2 (formelle)',
  C03: 'Admission ou dispense V3 (formelle)', C04: 'Admission ou dispense V4 (formelle)',
  C10: 'VANFI — test ou épreuve', C20: 'VANFI — dossier', C30: 'Autres', C40: 'Aucun titre requis',
};
const codesAdmission = () => [
  ['REUSSITE', 'Certificat de réussite d’une UE'],
  ...Object.entries(TITRES_PAR_TYPE).flatMap(([t, titres]) =>
    titres.map(ti => [`TITREBEL/${t}/${ti}`, `Titre belge — ${TYPES_ENS[t]} — ${ti}`])),
  ['TITREETR/C01', 'Titre étranger — équivalence du secondaire inférieur'],
  ['TITREETR/C02', 'Titre étranger — équivalence du secondaire supérieur'],
  ['TITREETR/C03', 'Titre étranger — équivalence du supérieur'],
  ['TITREETR/C04', 'Titre étranger — équivalence du CEB'],
  ...Object.entries(ADM_VA).map(([c, l]) => [`AUTRE/${c}`, `Autre — ${l}`]),
  ['AUCUN', 'Aucun titre requis'],
];

/*
 * LE CATALOGUE DES FAMILLES. `valeurs()` rend ce que Lucie connaît (code, libellé) ; `codes` ce que l'ETNIC
 * accepte ; `propose` la traduction que Lucie suggère ; `libre` : la liste de l'ETNIC n'est pas publiée
 * (« hors contrat »), un code tapé est accepté.
 */
export const FAMILLES = [
  { cle: 'sexe', titre: 'Sexe', service: 'SEPS — étudiants (SexeType)', champ: 'sexe',
    valeurs: () => [['M', 'Masculin'], ['F', 'Féminin'], ['X', 'Autre']],
    codes: [['M', 'Masculin'], ['F', 'Féminin'], ['X', 'Autre']],
    propose: { M: 'M', F: 'F', X: 'X' } },

  { cle: 'titre_acces', titre: 'Titre d’accès → admission', service: SOURCE_INSCRIPTIONS, champ: 'admission',
    aide: 'Un titre de Lucie peut recouvrir plusieurs titres de l’ETNIC (CESS général, technique…) : la traduction donne le cas le plus fréquent ; l’inscription pourra le préciser.',
    valeurs: () => TITRES_ACCES,
    codes: codesAdmission(),
    propose: { cess: 'TITREBEL/SSPE/CESSG', secondaire_etranger: 'TITREETR/C02', bachelier: 'TITREBEL/SCPE/BACH',
      master: 'TITREBEL/SLPE/MAST', superieur_etranger: 'TITREETR/C03', test_admission: 'AUTRE/C10',
      valorisation: 'AUTRE/C20', autre: 'AUTRE/C30' } },

  { cle: 'exemption_di', titre: 'Exemption du droit d’inscription', service: SOURCE_INSCRIPTIONS, champ: 'motifExemption',
    aide: 'L’ETNIC n’a que sept motifs ; ceux de la circulaire qu’il ne nomme pas vont en C07 « Autre ».',
    valeurs: () => MOTIFS_DI.map(m => [m.code, m.libelle]),
    codes: [['C01', "Mineur soumis à l'obligation scolaire"], ['C02', 'Chômeur complet indemnisé'],
      ['C03', 'Étudiant avec handicap reconnu'], ['C04', "Bénéficiaire du revenu d'intégration"],
      ['C05', 'Personnel enseignant en formation continuée ou recyclage'], ['C06', 'Obligation autorité publique'], ['C07', 'Autre']],
    propose: { mineur: 'C01', chomeur: 'C02', chomeur_form: 'C02', mutuelle: 'C02', handicap: 'C03', ris: 'C04',
      personnel_fc: 'C05', numerique_educatif: 'C05', obligation: 'C06' },
    defaut: 'C07' },

  { cle: 'exemption_dis', titre: 'Exemption du droit d’inscription spécifique', service: SOURCE_INSCRIPTIONS, champ: 'motifExemptionSpec',
    valeurs: () => MOTIFS_DIS.map(m => [m.code, m.libelle]),
    codes: [['C01', "Soumis à l'obligation scolaire"], ['C02', "Ressortissant d'un État membre de l'UE"],
      ['C03', 'Parents ou tuteur belges'], ['C04', 'Parents ou tuteur non belges résidant en Belgique'],
      ['C05', 'Marié ou cohabitant avec un conjoint résidant en Belgique'],
      ['C06', 'Résidant en Belgique avec activité professionnelle ou revenu de remplacement'],
      ['C07', 'Réfugié ou candidat réfugié reconnu'], ['C08', 'Pris en charge par le CPAS'],
      ['C09', 'Admis à séjourner plus de 3 mois'], ['C10', 'Demande de régularisation'],
      ['C11', 'Placé par le juge de la jeunesse'], ['C12', 'Sous tutelle officieuse'],
      ['C13', 'Visé par l’art. 42bis du décret du 30/06/1998'], ['C50', 'Séjour limité aux études']],
    propose: { ue_membre: 'C02', conjoint: 'C05', tutelle: 'C12', refugie: 'C07', regularisation: 'C10',
      protection: 'C09', cpas: 'C08', activite: 'C06', juge: 'C11' } },

  { cle: 'base_va_admission', titre: 'Base de la VA → admission', service: SOURCE_INSCRIPTIONS, champ: 'admission (ValorisationAcquis)',
    valeurs: () => BASES.map(b => [b.code, `${b.famille} ${b.code} — ${b.libelle}`]),
    codes: Object.entries(ADM_VA).map(([c, l]) => [`AUTRE/${c}`, l]),
    propose: { V1: 'AUTRE/C01', V2: 'AUTRE/C02', V3: 'AUTRE/C03', V4: 'AUTRE/C04', D: 'AUTRE/C20', E: 'AUTRE/C10' } },

  { cle: 'base_va_sanction', titre: 'Base de la VA → réussite', service: SOURCE_INSCRIPTIONS, champ: 'valorisationAcquisSanction',
    aide: 'Pour la réussite, l’ETNIC ne distingue pas le dossier de l’épreuve en VANFI : les deux vont en C05.',
    valeurs: () => BASES.map(b => [b.code, `${b.famille} ${b.code} — ${b.libelle}`]),
    codes: [['C01', 'Valorisation des acquis formels V1'], ['C02', 'Valorisation des acquis formels V2'],
      ['C03', 'Valorisation des acquis formels V3'], ['C04', 'Valorisation des acquis formels V4'],
      ['C05', 'VANFI — test ou épreuves']],
    propose: { V1: 'C01', V2: 'C02', V3: 'C03', V4: 'C04', D: 'C05', E: 'C05' } },

  { cle: 'resultat', titre: 'Résultat d’une UE → sanction', service: SOURCE_INSCRIPTIONS, champ: 'sanction',
    aide: 'Un ajourné n’a pas de sanction : l’ETNIC note seulement l’ajournement en 1re session. Une UE valorisée prend la base de sa VA (table précédente).',
    valeurs: () => [['reussi', 'Réussi'], ['faveur', 'Réussi par faveur'], ['valorise', 'Acquis par valorisation'],
      ['ajourne', 'Ajourné'], ['refuse', 'Refusé'], ['desinscrit', 'Désinscrit ou abandon']],
    codes: [['RE/C00', 'Réussite'], ['RE/VA', 'Réussite par valorisation (code de la base de la VA)'],
      ['AJ1', 'Pas de sanction — ajournement en 1re session'], ['EH', 'Échec'], ['AB', 'Abandon']],
    propose: { reussi: 'RE/C00', faveur: 'RE/C00', valorise: 'RE/VA', ajourne: 'AJ1', refuse: 'EH', desinscrit: 'AB' } },

  { cle: 'niveau', titre: 'Niveau de l’unité', service: SOURCE_INSCRIPTIONS, champ: 'codeNiveau',
    valeurs: () => {
      const v = lire(`SELECT DISTINCT UPPER(TRIM(ue_niveau)) n FROM ue WHERE COALESCE(TRIM(ue_niveau),'') <> '' ORDER BY 1`).map(r => r.n);
      const nom = { SUP: 'Supérieur', DS: 'Secondaire supérieur', DI: 'Secondaire inférieur' };
      return [...new Set(['SUP', 'DS', 'DI', ...v])].map(n => [n, nom[n] || n]);
    },
    codes: [['SI', 'Secondaire inférieur'], ['SS', 'Secondaire supérieur'], ['SC', 'Supérieur court'], ['SL', 'Supérieur long']],
    propose: { SUP: 'SC', DS: 'SS', DI: 'SI' } },

  { cle: 'statut_enseignant', titre: 'Statut de l’enseignant', service: 'eProm — Document 3 (teStatut)', champ: 'teStatut',
    aide: 'Liste du manuel du service Document 3 de l’ETNIC (valeurs au 1er mai 2023). Temporaire prioritaire et stagiaire n’ont pas de code propre : Lucie propose T.',
    valeurs: () => {
      const v = lire(`SELECT DISTINCT TRIM(statut_ea12) s FROM professeur WHERE COALESCE(TRIM(statut_ea12),'') <> '' ORDER BY 1`).map(r => r.s);
      const nom = { D: 'Définitif', T: 'Temporaire', TPr: 'Temporaire prioritaire', St: 'Stagiaire' };
      return [...new Set(['D', 'T', 'TPr', 'St', ...v])].map(s => [s, nom[s] || s]);
    },
    codes: [['D', 'Définitif'], ['A', 'Définitif accessoire'], ['T', 'Temporaire'], ['E', 'Expert'],
      ['X', 'Expertise pédagogique et technique'], ['C', 'ACS'], ['P', 'ACS discriminations positives']],
    propose: { D: 'D', T: 'T', TPr: 'T', St: 'T' } },

  { cle: 'pays', titre: 'Pays → code INS', service: 'SEPS — étudiants (codePays)', champ: 'codePays',
    aide: 'Le pays de naissance et de l’adresse se donnent par le code INS du pays (5 chiffres). La nationalité, elle, part en code ISO, que Lucie connaît déjà. Lucie propose le code de la nomenclature des pays de Statbel (GEOBEL) ; un pays qu’elle ne contient pas (Kosovo, Soudan du Sud) reste à traduire.',
    libre: true, motif: /^\d{5}$/,
    valeurs: () => {
      const n = lire(`SELECT nationalite v, COUNT(*) c FROM etudiant WHERE COALESCE(TRIM(nationalite),'') <> '' GROUP BY nationalite ORDER BY c DESC`);
      const vus = new Map([['BE', 'Belgique']]);
      for (const r of n) { const iso = paysDe(r.v)?.code; if (iso && !vus.has(iso)) vus.set(iso, paysDe(r.v).nom || r.v); }
      return [...vus].map(([iso, nom]) => [iso, `${nom} (${iso})`]);
    },
    codes: CODES_PAYS.length ? CODES_PAYS : [['00150', 'Belgique']],
    propose: { BE: '00150', ...PROPOSE_PAYS } },

  { cle: 'motif_abandon', titre: 'Motif d’abandon', service: SOURCE_INSCRIPTIONS, champ: 'MotifAbandon',
    aide: 'Lucie garde le motif d’une désinscription en texte libre : il n’y a rien à traduire tant qu’il n’a pas de liste. À l’envoi, Lucie proposera « INC — Inconnu ».',
    valeurs: () => [],
    codes: [['TPS', 'Manque de temps'], ['PRO', 'Raisons professionnelles'], ['FAM', 'Raisons familiales'],
      ['SAN', 'Raison de santé'], ['ATT', 'La formation ne correspond pas aux attentes'], ['MEM', "Mise à l'emploi"],
      ['FMJ', 'Cas de force majeure'], ['NUM', 'Fracture numérique'], ['AUT', 'Autres'], ['INC', 'Inconnu']],
    propose: {} },
];

const famille = cle => FAMILLES.find(f => f.cle === cle);

/** Les familles avec, pour chaque valeur de Lucie, le code retenu et son origine. */
export function lireTraductions() {
  const enBase = new Map(db.prepare('SELECT * FROM etnic_traduction').all().map(r => [`${r.famille}|${r.valeur}`, r]));
  return FAMILLES.map(f => {
    const codes = new Map(f.codes);
    const lignes = f.valeurs().map(([valeur, libelle]) => {
      const r = enBase.get(`${f.cle}|${valeur}`);
      const code = r ? r.code : (f.propose[valeur] ?? f.defaut ?? null);
      const origine = r ? r.origine : (code ? 'propose' : null);
      return { valeur, libelle, code: code || null, origine, libelle_code: code ? (codes.get(code) || null) : null,
        maj_par: r?.maj_par || null, maj_le: r?.maj_le || null };
    });
    return { cle: f.cle, titre: f.titre, service: f.service, champ: f.champ, aide: f.aide || null, libre: !!f.libre,
      codes: f.codes.map(([code, libelle]) => ({ code, libelle })), lignes,
      a_traduire: lignes.filter(l => !l.code).length, proposes: lignes.filter(l => l.origine === 'propose').length };
  });
}

/** Le code ETNIC d'une valeur de Lucie, ou null (« à traduire »). */
export function traduire(cleFamille, valeur) {
  const f = famille(cleFamille);
  if (!f || valeur == null) return null;
  const r = db.prepare('SELECT code FROM etnic_traduction WHERE famille = ? AND valeur = ?').get(cleFamille, String(valeur));
  if (r) return r.code || null;
  return f.propose[valeur] ?? f.defaut ?? null;
}

/** Écrire une traduction. `code` vide = « à traduire » (la proposition de Lucie ne revient pas). */
export function ecrireTraduction(cleFamille, valeur, code, par) {
  const f = famille(cleFamille);
  if (!f) throw Object.assign(new Error('Famille inconnue.'), { status: 404 });
  if (!f.valeurs().some(([v]) => v === valeur)) throw Object.assign(new Error('Valeur inconnue dans Lucie.'), { status: 404 });
  const c = String(code ?? '').trim().toUpperCase() || null;
  if (c && !f.libre && !f.codes.some(([k]) => k === c))
    throw Object.assign(new Error(`« ${c} » n’est pas un code de l’ETNIC pour ${f.titre.toLowerCase()}.`), { status: 400 });
  if (c && f.motif && !f.motif.test(c)) throw Object.assign(new Error('Le code INS d’un pays a cinq chiffres.'), { status: 400 });
  db.prepare(`INSERT INTO etnic_traduction (famille, valeur, code, origine, maj_par, maj_le) VALUES (?,?,?,'direction',?,datetime('now'))
    ON CONFLICT(famille, valeur) DO UPDATE SET code = excluded.code, origine = 'direction', maj_par = excluded.maj_par, maj_le = excluded.maj_le`)
    .run(cleFamille, valeur, c, par);
}

/** Confirmer d'un geste les propositions de Lucie d'une famille (elles deviennent celles de la direction). */
export function confirmerPropositions(cleFamille, par) {
  const f = lireTraductions().find(x => x.cle === cleFamille);
  if (!f) throw Object.assign(new Error('Famille inconnue.'), { status: 404 });
  const ins = db.prepare(`INSERT INTO etnic_traduction (famille, valeur, code, origine, maj_par) VALUES (?,?,?,'direction',?)
    ON CONFLICT(famille, valeur) DO UPDATE SET origine = 'direction', maj_par = excluded.maj_par, maj_le = datetime('now')`);
  let n = 0;
  db.transaction(() => { for (const l of f.lignes) if (l.origine === 'propose') { ins.run(f.cle, l.valeur, l.code, par); n++; } })();
  return n;
}

/* ─────────────────────────────── LES NUMÉROS ─────────────────────────────── */

export const OBJETS = [
  { cle: 'etablissement', titre: 'Établissement', champ: 'idEtab, implId', annuel: false },
  { cle: 'ue', titre: 'Unités', champ: 'numAdmFormation (eProm) — noAdministratif (SEPS)', annuel: false },
  { cle: 'organisation', titre: 'Organisations', champ: 'numOrganisation (eProm) — noOrganisation (SEPS)', annuel: true },
  { cle: 'cours', titre: 'Cours', champ: 'coNumBranche (Documents 2 et 3)', annuel: true },
  { cle: 'etudiant', titre: 'Étudiants', champ: 'cfNum (SEPS)', annuel: false },
  { cle: 'enseignant', titre: 'Enseignants', champ: 'noMatEns — matricule de la fiche', annuel: false },
];

const CHAMPS_ETABLISSEMENT = [
  ['idEtab', 'Identifiant FASE de l’établissement', '292'],
  ['implId', 'Identifiant FASE de l’implantation (Campus Erasme)', null],
];

const valeursDe = (objet, annee) => new Map(db.prepare(
  'SELECT cle, valeur, maj_par, maj_le FROM etnic_identifiant WHERE objet = ? AND annee_scolaire = ?').all(objet, annee).map(r => [r.cle, r]));

/** La liste d'un objet, avec le numéro de l'ETNIC quand il est connu. */
export function lireIdentifiants(objet, { annee, section = null, q = '', limite = 400 } = {}) {
  const o = OBJETS.find(x => x.cle === objet);
  if (!o) throw Object.assign(new Error('Objet inconnu.'), { status: 404 });
  const an = o.annuel ? annee : '';
  const v = valeursDe(objet, an);
  const avec = (cle, r) => ({ cle: String(cle), ...r, valeur: v.get(String(cle))?.valeur || null,
    maj_par: v.get(String(cle))?.maj_par || null, maj_le: v.get(String(cle))?.maj_le || null });
  const filtre = t => !q || String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .includes(q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  let lignes = [];
  if (objet === 'etablissement') {
    lignes = CHAMPS_ETABLISSEMENT.map(([cle, libelle, defaut]) => {
      const r = avec(cle, { libelle });
      return { ...r, valeur: r.valeur ?? defaut, propose: r.valeur == null && defaut != null };
    });
  } else if (objet === 'ue') {
    lignes = db.prepare(`SELECT ue_num, MAX(ue_nom) ue_nom, MAX(ue_code_fwb) code, GROUP_CONCAT(DISTINCT section) sections
        FROM ue WHERE annee_scolaire = ? ${section ? 'AND section = ?' : ''} GROUP BY ue_num ORDER BY ue_num`)
      .all(...[annee, section].filter(x => x != null))
      .map(u => avec(u.ue_num, { libelle: `UE ${u.ue_num} — ${u.ue_nom || ''}`, detail: [u.code, u.sections].filter(Boolean).join(' · ') }));
  } else if (objet === 'organisation') {
    lignes = db.prepare(`SELECT o.ue_num, o.num_organisation, o.section, o.date_debut, o.date_fin,
        (SELECT ue_nom FROM ue WHERE ue_num = o.ue_num ORDER BY (annee_scolaire = ?) DESC LIMIT 1) ue_nom
        FROM organisation_ue o WHERE o.annee_scolaire = ? ${section ? 'AND o.section = ?' : ''} ORDER BY o.ue_num, o.num_organisation`)
      .all(...[annee, annee, section].filter(x => x != null))
      .map(o => avec(`${o.ue_num}#${o.num_organisation}`, { libelle: `UE ${o.ue_num} · org ${o.num_organisation} — ${o.ue_nom || ''}`,
        detail: [o.section, o.date_debut && o.date_fin ? `${o.date_debut} → ${o.date_fin}` : null].filter(Boolean).join(' · ') }));
  } else if (objet === 'cours') {
    lignes = db.prepare(`SELECT cours_code, MAX(cours_nom) cours_nom, MAX(ct_pp) ct_pp, MAX(section) section FROM cours
        WHERE annee_scolaire = ? ${section ? 'AND section = ?' : ''} GROUP BY cours_code ORDER BY ue_num, cours_code`)
      .all(...[annee, section].filter(x => x != null))
      .map(c => avec(c.cours_code, { libelle: `${c.cours_code} — ${c.cours_nom || ''}`, detail: [c.ct_pp, c.section].filter(Boolean).join(' · ') }));
  } else if (objet === 'etudiant') {
    lignes = db.prepare(`SELECT e.id, e.nom, e.prenom, e.id_ecampus AS matricule, e.section_rattachement s FROM etudiant e
        WHERE EXISTS (SELECT 1 FROM etudiant_inscription i WHERE i.etudiant_id = e.id AND i.annee_scolaire = ?)
          ${section ? 'AND e.section_rattachement = ?' : ''}
        ORDER BY e.nom COLLATE NOCASE, e.prenom COLLATE NOCASE`)
      .all(...[annee, section].filter(x => x != null))
      .map(e => avec(e.id, { libelle: `${String(e.nom || '').toUpperCase()} ${e.prenom || ''}`.trim(), detail: [e.matricule, e.s].filter(Boolean).join(' · ') }));
  } else if (objet === 'enseignant') {
    lignes = db.prepare(`SELECT p.id, p.nom, p.prenom, p.matricule FROM professeur p
        WHERE EXISTS (SELECT 1 FROM attribution a WHERE a.professeur_id = p.id AND a.annee_scolaire = ?)
        ORDER BY p.nom COLLATE NOCASE, p.prenom COLLATE NOCASE`).all(annee)
      .map(p => ({ cle: String(p.id), libelle: `${String(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim(),
        detail: 'fiche du personnel', valeur: p.matricule || null, maj_par: null, maj_le: null }));
  }
  const vues = lignes.filter(l => filtre(`${l.libelle} ${l.detail || ''} ${l.valeur || ''}`));
  return { objet: o.cle, titre: o.titre, champ: o.champ, annuel: o.annuel, total: lignes.length,
    remplis: lignes.filter(l => l.valeur).length, lignes: vues.slice(0, limite), tronque: vues.length > limite };
}

/** Écrire un numéro. Vide = retiré. */
export function ecrireIdentifiant(objet, cle, valeur, { annee, par }) {
  const o = OBJETS.find(x => x.cle === objet);
  if (!o) throw Object.assign(new Error('Objet inconnu.'), { status: 404 });
  const v = String(valeur ?? '').trim() || null;
  if (v && v.length > 40) throw Object.assign(new Error('Numéro trop long.'), { status: 400 });
  if (objet === 'enseignant') {
    const r = db.prepare('UPDATE professeur SET matricule = ? WHERE id = ?').run(v, Number(cle));
    if (!r.changes) throw Object.assign(new Error('Enseignant introuvable.'), { status: 404 });
    return;
  }
  if (objet === 'etablissement' && !CHAMPS_ETABLISSEMENT.some(([k]) => k === cle))
    throw Object.assign(new Error('Champ inconnu.'), { status: 404 });
  const an = o.annuel ? annee : '';
  if (!v) { db.prepare('DELETE FROM etnic_identifiant WHERE objet = ? AND cle = ? AND annee_scolaire = ?').run(objet, String(cle), an); return; }
  db.prepare(`INSERT INTO etnic_identifiant (objet, cle, annee_scolaire, valeur, maj_par, maj_le) VALUES (?,?,?,?,?,datetime('now'))
    ON CONFLICT(objet, cle, annee_scolaire) DO UPDATE SET valeur = excluded.valeur, maj_par = excluded.maj_par, maj_le = excluded.maj_le`)
    .run(objet, String(cle), an, v, par);
}

/** Le bilan d'en tête : ce qui reste à traduire et à numéroter. */
export function bilanEtnic(annee) {
  const t = lireTraductions();
  return {
    traductions: { familles: t.length, a_traduire: t.reduce((s, f) => s + f.a_traduire, 0), proposes: t.reduce((s, f) => s + f.proposes, 0) },
    numeros: OBJETS.map(o => { const r = lireIdentifiants(o.cle, { annee, limite: 0 }); return { objet: o.cle, titre: o.titre, total: r.total, remplis: r.remplis }; }),
  };
}
