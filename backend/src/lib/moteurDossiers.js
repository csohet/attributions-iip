// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE MOTEUR DE RECHERCHE DES DOSSIERS PÉDAGOGIQUES — pour monter une certification.
 *
 * La direction décrit son projet en mots (métier, public, compétences) et, si elle veut, pose des mots-clés qui doivent
 * figurer et des filtres. Lucie classe les dossiers de la base (CPEONS, et ceux de Lucie absents du CPEONS) par
 * pertinence, sans service extérieur :
 *   — chaque mot est ramené à sa racine (accents, pluriels, terminaisons) et les mots vides sont écartés ;
 *   — quelques familles de mots de l'enseignement se répondent (SYNONYMES), à demi-poids ;
 *   — le classement est un BM25 sur des champs pondérés : l'intitulé compte plus que les acquis, les acquis plus que
 *     le programme et les finalités, le programme plus que le reste du texte ;
 *   — chaque résultat dit POURQUOI : les mots du projet qu'il porte, et les lignes de ses acquis ou de son programme
 *     qui en portent le plus.
 * Puis il propose un PARCOURS : les unités qui, ensemble, couvrent le plus de mots du projet (couverture gloutonne,
 * le mot rare compte plus que le mot courant), leurs périodes et ECTS, les sections qui les réunissent déjà, et ce
 * qui manque encore.
 *
 * L'index se construit à la première recherche et se refait quand la base a changé (nombre de dossiers, dernier Word lu).
 */
import db from '../db/index.js';
import { normCode } from './dossiersFwb.js';
import { motsClesDe, analyseDe } from './motsClesDossiers.js';

/* ── LES MOTS ──────────────────────────────────────────────────────────── */
const VIDES = new Set(`a au aux avec ce ces cet cette dans de des du elle en et eux il ils je la le les leur leurs lui ma mais me
meme mes moi mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous
y d l j m n s t c qu est sont etre avoir ont a sera seront peut peuvent doit doivent tout tous toute toutes autre autres
ainsi afin lors selon entre sans sous vers chez dont tel telle tels telles plus moins tres bien deja aussi comme si non oui
cela ceci celui celle ceux celles leur etc ici la ou quand donc car ni soit soient dit fait faire faites etant ete
etudiant etudiants etudiante capable capables sera unite unites enseignement enseignements activite activites cours
seuil reussite niveau base cadre domaine ensemble utilisant utiliser mettre oeuvre partir lien liens type
former formation formations certificat certification compris capacite capacites permettre vise visant projet public
`.split(/\s+/).filter(Boolean));

const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// La racine d'un mot français, à la main : assez pour que « gestion », « gérer », « gestionnaire » se rejoignent.
const SUFFIXES = ['issements', 'issement', 'ications', 'ication', 'iquer', 'atrices', 'ateurs', 'ations', 'atrice', 'ateur', 'ation',
  'ibilites', 'ibilite', 'abilites', 'abilite', 'logies', 'logie', 'ements', 'ement', 'ments', 'ment', 'ances', 'ences', 'ance', 'ence',
  'iciens', 'icien', 'iennes', 'ienne', 'iens', 'ien', 'ieres', 'iere', 'iers', 'ier', 'ites', 'ite', 'ismes', 'isme', 'istes', 'iste',
  'iques', 'ique', 'ables', 'able', 'ibles', 'ible', 'euses', 'euse', 'eurs', 'eur', 'ives', 'ive', 'ifs', 'if', 'aires', 'aire',
  'ages', 'age', 'ions', 'ion', 'ies', 'ie', 'elles', 'elle', 'ees', 'ee', 'er', 'es', 'e', 's', 'x'];
function couper(m) {
  for (const s of SUFFIXES) if (m.length - s.length >= 4 && m.endsWith(s)) return m.slice(0, -s.length);
  return m;
}
export function racine(mot) {
  let m = sansAccent(mot).replace(/[^a-z0-9]/g, '');
  if (m.length <= 3 || /^\d+$/.test(m)) return m;
  m = couper(m);
  if (/nn$/.test(m)) m = m.slice(0, -1);         // « gestionnaire » → « gestion », puis la seconde passe
  return couper(m);
}

/* LES FAMILLES DE MOTS : une racine du projet appelle aussi les autres de sa famille, à demi-poids. On les ajoute ici. */
const SYNONYMES = [
  ['numer', 'digital', 'informat', 'logiciel'],
  ['soin', 'infirm', 'sant', 'patient', 'clinique'],
  ['gestion', 'ger', 'manag', 'administr'],
  ['enseign', 'pedagog', 'didact', 'format'],
  ['commun', 'redact', 'express'],
  ['comptabl', 'financ', 'budget'],
  ['jur', 'droit', 'legisl', 'reglement'],
  ['ergonom', 'utilisat', 'ux', 'interfac'],
  ['marketing', 'commercial', 'vent'],
  ['social', 'accompagn', 'aid'],
  ['securit', 'prevent', 'risqu'],
  ['qualit', 'evalu', 'amelior'],
  ['lingu', 'langu', 'anglais', 'neerlandais'],
  ['web', 'internet', 'site'],
  ['donn', 'statist', 'analys'],
].map(f => f.map(r => racine(r)));
const famille = new Map();
for (const f of SYNONYMES) for (const r of f) famille.set(r, f);

export function mots(texte) {
  return sansAccent(texte).split(/[^a-z0-9]+/).filter(m => m.length > 1 && !VIDES.has(m));
}

/* ── L'INDEX ───────────────────────────────────────────────────────────── */
const POIDS = { titre: 6, cles: 5, acquis: 3, programme: 2, finalites: 2, reste: 1 };

// Les rubriques d'un texte à marques « ## » (analyse de l'import, dossier de Lucie).
function rubriques(texte) {
  const r = {};
  let cle = null;
  for (const l of String(texte || '').split('\n')) {
    const m = /^##\s+(.*)$/.exec(l.trim());
    if (m) { cle = m[1].trim(); r[cle] = []; continue; }
    if (cle) r[cle].push(l.replace(/^#+\s*/, ''));
  }
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.join('\n')]));
}

// Les mots-clés et, quand l'analyse existe, ses métiers et compétences ESCO : ils pèsent comme des mots-clés.
const clesFond = code => { const A = analyseDe(code); return [...motsClesDe(code), ...(A ? [...A.metiers, ...A.competences].map(x => x.libelle) : [])]; };
function champsDe(titre, det, texte, acquisListe = [], cles = [], synthese = '') {
  const R = rubriques(det);
  const acquis = R["Acquis d'apprentissage"] || acquisListe.join('\n');
  const programme = R.Programme || '';
  const finalites = R['Finalités'] || '';
  // Le reste : le texte entier, moins ce qui est déjà compté dans un champ plus lourd.
  const deja = acquis.length + programme.length + finalites.length;
  return { titre, cles: cles.join('\n'), acquis, programme, finalites: [finalites, synthese].filter(Boolean).join('\n'), reste: deja ? (texte && texte.length > deja * 1.5 ? texte : '') : (texte || '') };
}

let INDEX = null;
function signature() {
  const a = db.prepare(`SELECT COUNT(*) n, MAX(analyse_le) d FROM fwb_dossier`).get();
  let l = { n: 0 };
  try { l = db.prepare(`SELECT COUNT(*) n FROM ue WHERE TRIM(COALESCE(ue_dp, '')) <> ''`).get(); } catch { /* colonne absente */ }
  return `${a.n}|${a.d}|${l.n}`;
}

function construire() {
  const docs = [];
  const cpeons = db.prepare(`SELECT id, reseau, type, code, code_norm, libelle, niveau, per_eleves, per_prof, date_approbation, archive_source,
      disparu_le, analyse_json, texte FROM fwb_dossier WHERE source = 'cpeons'`).all();
  const avecTexte = new Set();
  for (const d of cpeons) {
    let a = null; try { a = d.analyse_json ? JSON.parse(d.analyse_json) : null; } catch { /* analyse illisible */ }
    const titre = [d.libelle, a?.ue?.ue_nom].filter(Boolean).join(' · ');
    if (d.texte) avecTexte.add(d.code_norm);
    docs.push({ ref: String(d.id), source: 'cpeons', reseau: d.reseau || 'CPEONS', type: d.type, code: d.code, code_norm: d.code_norm, libelle: d.libelle,
      niveau: d.niveau, per_eleves: d.per_eleves, per_prof: d.per_prof, ects: a?.ue?.ects ?? null, date_approbation: d.date_approbation,
      archive: !!d.archive_source, disparu: !!d.disparu_le, lu: !!d.texte,
      mots_cles: motsClesDe(d.code), champs: champsDe(titre, a?.ue?.ue_det, d.texte, (a?.acquis || []).map(x => x.description), clesFond(d.code), analyseDe(d.code)?.synthese || '') });
  }
  // Les dossiers de Lucie dont le CPEONS n'a pas le texte : la dernière année qui a un dossier importé.
  try {
    const vus = new Set();
    for (const u of db.prepare(`SELECT ue_num, annee_scolaire annee, ue_nom, ue_code_fwb, ue_niveau, ue_per_etudiants, ects, ue_dp FROM ue
        WHERE TRIM(COALESCE(ue_dp, '')) <> '' AND TRIM(COALESCE(ue_code_fwb, '')) <> '' ORDER BY annee_scolaire DESC`).all()) {
      const code = normCode(u.ue_code_fwb);
      if (vus.has(code) || avecTexte.has(code)) continue;
      vus.add(code);
      docs.push({ ref: `lucie:${u.ue_num}:${u.annee}`, source: 'lucie', reseau: 'Lucie', type: 'ue', code: u.ue_code_fwb, code_norm: code, libelle: u.ue_nom,
        niveau: u.ue_niveau, per_eleves: u.ue_per_etudiants, per_prof: null, ects: u.ects ?? null, date_approbation: null,
        archive: false, disparu: false, lu: true, ue_num: u.ue_num, annee: u.annee,
        mots_cles: motsClesDe(u.ue_code_fwb), champs: champsDe(u.ue_nom, u.ue_dp, u.ue_dp.replace(/^#+\s*/gm, ''), [], clesFond(u.ue_code_fwb), analyseDe(u.ue_code_fwb)?.synthese || '') });
    }
  } catch { /* colonne absente */ }

  // Fréquences pondérées par document, longueurs, et fréquence documentaire de chaque racine.
  const df = new Map();
  let somme = 0;
  for (const d of docs) {
    const tf = new Map(); const champ = new Map();
    let long = 0;
    for (const [k, txt] of Object.entries(d.champs)) {
      const w = POIDS[k];
      for (const m of mots(txt)) {
        const r = racine(m);
        tf.set(r, (tf.get(r) || 0) + w); long += w;
        if (!champ.has(r) || POIDS[champ.get(r)] < w) champ.set(r, k);
      }
    }
    d.tf = tf; d.champ = champ; d.long = long || 1; somme += d.long;
    for (const r of tf.keys()) df.set(r, (df.get(r) || 0) + 1);
  }
  return { docs, df, N: docs.length, moyen: somme / (docs.length || 1) };
}

function index() {
  const sig = signature();
  if (!INDEX || INDEX.sig !== sig) INDEX = { sig, ...construire() };
  return INDEX;
}
export const viderIndex = () => { INDEX = null; };

/* ── LA RECHERCHE ──────────────────────────────────────────────────────── */
const idf = (I, r) => { const n = I.df.get(r) || 0; return Math.log(1 + (I.N - n + 0.5) / (n + 0.5)); };
const K1 = 1.2, B = 0.75;
function bm25(I, d, r) {
  const f = d.tf.get(r); if (!f) return 0;
  return idf(I, r) * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.long / I.moyen));
}

// Les termes de la requête : chaque mot du projet, sa racine, et sa famille à demi-poids.
function termes(texte) {
  const out = new Map();   // racine → { poids, mot }
  for (const m of mots(texte)) {
    const r = racine(m);
    if (r.length < 2) continue;
    const avant = out.get(r);
    out.set(r, { poids: 1, mot: avant && !avant.famille ? avant.mot : m });
    for (const s of famille.get(r) || []) if (s !== r && !out.has(s)) out.set(s, { poids: 0.5, mot: m, famille: true });
  }
  return out;
}

const NOM_CHAMP = { titre: 'intitulé', cles: 'mots-clés', acquis: 'acquis', programme: 'programme', finalites: 'finalités', reste: 'texte' };

// Les lignes qui portent le plus de mots du projet : acquis et programme d'abord.
function extraits(d, T) {
  const lignes = [];
  for (const k of ['acquis', 'programme', 'finalites', 'reste']) {
    for (const l of String(d.champs[k] || '').split('\n')) {
      const t = l.replace(/\s+/g, ' ').trim();
      if (t.length < 25) continue;
      const rs = new Set(mots(t).map(racine).filter(r => T.has(r)));
      if (!rs.size) continue;
      const score = [...rs].reduce((s, r) => s + T.get(r).poids, 0) + (k === 'acquis' ? 0.5 : k === 'programme' ? 0.3 : 0);
      lignes.push({ champ: NOM_CHAMP[k], texte: t.length > 260 ? `${t.slice(0, 257)}…` : t, score });
    }
  }
  const vus = new Set();
  return lignes.sort((a, b) => b.score - a.score).filter(l => !vus.has(l.texte) && vus.add(l.texte)).slice(0, 3)
    .map(({ champ, texte }) => ({ champ, texte }));
}

export function chercherProjet({ description = '', motsCles = '', type = '', perMin = null, perMax = null, depuis = '',
  archives = true, nonLus = false, limite = 60, plafond = null } = {}) {
  const I = index();
  const T = termes(`${description} ${motsCles}`);
  const exiges = [...new Set(mots(motsCles).map(racine).filter(r => r.length >= 2))];
  for (const r of exiges) if (T.has(r)) T.get(r).poids = 2;          // un mot-clé posé compte double
  if (!T.size) return { termes: [], resultats: [], total: 0, parcours: null };

  const candidats = [];
  for (const d of I.docs) {
    if (type && d.type !== type) continue;
    if (!archives && d.archive) continue;
    if (d.disparu) continue;
    if (!nonLus && !d.lu) continue;
    if (perMin != null && (d.per_eleves ?? 0) < perMin) continue;
    if (perMax != null && (d.per_eleves ?? Infinity) > perMax) continue;
    if (depuis && (!d.date_approbation || d.date_approbation < depuis)) continue;
    if (exiges.some(r => !d.tf.has(r))) continue;
    let score = 0; const portes = [];
    for (const [r, t] of T) {
      const s = bm25(I, d, r);
      if (s > 0) { score += s * t.poids; portes.push(r); }
    }
    if (score > 0) candidats.push({ d, score, portes });
  }
  candidats.sort((a, b) => b.score - a.score);
  const max = candidats[0]?.score || 1;
  const directs = [...T].filter(([, t]) => !t.famille).map(([r]) => r);
  const resultats = candidats.slice(0, limite).map(({ d, score, portes }) => ({
    ref: d.ref, source: d.source, reseau: d.reseau, type: d.type, code: d.code, libelle: d.libelle, niveau: d.niveau, per_eleves: d.per_eleves,
    per_prof: d.per_prof, ects: d.ects, date_approbation: d.date_approbation, archive: d.archive, lu: d.lu, mots_cles: d.mots_cles, synthese: analyseDe(d.code)?.synthese || '',
    pertinence: Math.round(100 * score / max),
    mots: [...new Set(portes.map(r => T.get(r).mot))],
    couverture: directs.length ? Math.round(100 * directs.filter(r => d.tf.has(r)).length / directs.length) : 0,
    champs: [...new Set(portes.map(r => NOM_CHAMP[d.champ.get(r)]))],
    extraits: extraits(d, T),
  }));
  return {
    termes: [...T].filter(([, t]) => !t.famille).map(([r, t]) => ({ racine: r, mot: t.mot, exige: exiges.includes(r), dossiers: I.df.get(r) || 0 })),
    total: candidats.length, resultats,
    parcours: proposerParcours(I, T, candidats, plafond),
  };
}

/* ── LE PARCOURS PROPOSÉ ───────────────────────────────────────────────── */
// Parmi les unités les mieux classées, celles qui ensemble couvrent le plus de mots du projet : à chaque tour, l'unité
// qui ajoute le plus de mots encore non couverts (un mot rare vaut plus qu'un mot courant). On s'arrête quand plus rien
// ne s'ajoute, ou à huit unités.
// Avec un plafond (une microcertification : 9 ECTS au plus), le parcours n'ajoute jamais une unité qui le ferait dépasser.
function proposerParcours(I, T, candidats, plafond = null) {
  // Les mots qui comptent : ni familles, ni mots portés par plus d'un tiers des dossiers (ils ne distinguent rien).
  const directs = [...T].filter(([r, t]) => !t.famille && (I.df.get(r) || 0) < I.N / 3).map(([r]) => r);
  if (!directs.length) return null;
  // Les unités candidates : bien classées (au moins le quart du meilleur score), sans épreuve intégrée ni stage.
  const max = candidats[0]?.score || 1;
  const ues = candidats.filter(c => c.d.type === 'ue' && c.score >= max / 4 && !/[ée]preuve\s+int[ée]gr|stage/i.test(c.d.libelle || '')).slice(0, 40);
  const total = directs.reduce((s, r) => s + idf(I, r), 0);
  const couvert = new Set(); const choisis = [];
  while (choisis.length < 8) {
    let best = null;
    const deja = choisis.reduce((s, c) => s + (c.d.per_eleves || 0), 0);
    for (const c of ues) {
      if (choisis.includes(c)) continue;
      if (plafond && deja + (c.d.per_eleves || 0) > plafond) continue;
      const neufs = directs.filter(r => !couvert.has(r) && c.d.tf.has(r));
      // Ce qu'elle ajoute, pondéré par sa pertinence : une unité à peine liée n'entre pas pour un seul mot.
      const gain = neufs.reduce((s, r) => s + idf(I, r), 0) * Math.sqrt(c.score / max);
      if (gain > 0 && (!best || gain > best.gain)) best = { c, gain, neufs };
    }
    if (!best || (choisis.length && best.gain < total * 0.08)) break;
    best.neufs.forEach(r => couvert.add(r));
    choisis.push(best.c); best.c.apporte = best.neufs;
  }
  if (!choisis.length) return null;
  const codes = choisis.map(c => c.d.code_norm);
  let sections = [];
  try {
    sections = db.prepare(`SELECT l.section_code code, f.libelle, f.id, COUNT(*) n FROM fwb_dossier_lien l
        LEFT JOIN fwb_dossier f ON f.code_norm = l.section_code AND f.type = 'section'
        WHERE l.ue_code IN (${codes.map(() => '?').join(',')}) GROUP BY l.section_code HAVING n >= 2 ORDER BY n DESC LIMIT 5`).all(...codes);
  } catch { /* liens absents */ }
  return {
    unites: choisis.map(c => ({ ref: c.d.ref, source: c.d.source, reseau: c.d.reseau, code: c.d.code, libelle: c.d.libelle, per_eleves: c.d.per_eleves,
      ects: c.d.ects, apporte: c.apporte.map(r => T.get(r).mot) })),
    periodes: choisis.reduce((s, c) => s + (c.d.per_eleves || 0), 0),
    ects: choisis.every(c => c.d.ects != null) ? choisis.reduce((s, c) => s + c.d.ects, 0) : null,
    couverts: directs.filter(r => couvert.has(r)).map(r => T.get(r).mot),
    manquants: directs.filter(r => !couvert.has(r)).map(r => T.get(r).mot),
    sections: sections.map(s => ({ code: s.code, libelle: s.libelle, id: s.id, unites: s.n })),
    plafond,
  };
}

/* ── LES PROJETS DE CERTIFICATION (le panier) ──────────────────────────── */
export function migrerProjets() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS fwb_projet (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      nom         TEXT NOT NULL,
      description TEXT,
      mots_cles   TEXT,
      cree_par    TEXT,
      cree_le     TEXT DEFAULT (datetime('now')),
      maj_le      TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS fwb_projet_dossier (
      projet_id   INTEGER NOT NULL REFERENCES fwb_projet(id) ON DELETE CASCADE,
      ref         TEXT NOT NULL,                    -- id d'un dossier du CPEONS, ou « lucie:<ue>:<année> »
      note        TEXT,
      rang        INTEGER DEFAULT 0,
      ajoute_par  TEXT,
      ajoute_le   TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (projet_id, ref)
    );
  `);
}

// Ce qu'on montre d'un dossier gardé : lu dans l'index (CPEONS ou Lucie).
function decrire(ref) {
  const d = index().docs.find(x => x.ref === String(ref));
  if (!d) return { ref, code: '—', libelle: 'dossier introuvable', manquant: true };
  return { ref: d.ref, source: d.source, reseau: d.reseau, type: d.type, code: d.code, libelle: d.libelle, niveau: d.niveau, per_eleves: d.per_eleves,
    per_prof: d.per_prof, ects: d.ects, date_approbation: d.date_approbation, archive: d.archive };
}

export function listeProjets() {
  return db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM fwb_projet_dossier x WHERE x.projet_id = p.id) dossiers FROM fwb_projet p ORDER BY maj_le DESC`).all();
}
export function lireProjet(id) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id);
  if (!p) return null;
  const lignes = db.prepare(`SELECT * FROM fwb_projet_dossier WHERE projet_id = ? ORDER BY rang, ajoute_le`).all(id)
    .map(l => ({ ...decrire(l.ref), note: l.note, rang: l.rang, ajoute_par: l.ajoute_par, ajoute_le: l.ajoute_le }));
  const ues = lignes.filter(l => l.type === 'ue');
  return { ...p, dossiers: lignes,
    totaux: { unites: ues.length, periodes: ues.reduce((s, l) => s + (l.per_eleves || 0), 0),
      ects: ues.length && ues.every(l => l.ects != null) ? ues.reduce((s, l) => s + l.ects, 0) : null } };
}
export function creerProjet({ nom, description = '', mots_cles = '', nature = 'titre' }, par) {
  if (!String(nom || '').trim()) throw Object.assign(new Error('Donnez un nom au projet.'), { status: 400 });
  return db.prepare(`INSERT INTO fwb_projet (nom, description, mots_cles, cree_par, nature) VALUES (?, ?, ?, ?, ?)`)
    .run(String(nom).trim(), description, mots_cles, par, nature === 'micro' ? 'micro' : 'titre').lastInsertRowid;
}
export function modifierProjet(id, { nom, description, mots_cles }) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id);
  if (!p) return false;
  if (nom != null && !String(nom).trim()) throw Object.assign(new Error('Donnez un nom au projet.'), { status: 400 });
  db.prepare(`UPDATE fwb_projet SET nom = ?, description = ?, mots_cles = ?, maj_le = datetime('now') WHERE id = ?`)
    .run(nom != null ? String(nom).trim() : p.nom, description ?? p.description, mots_cles ?? p.mots_cles, id);
  return true;
}
export function supprimerProjet(id) {
  db.prepare(`DELETE FROM fwb_projet_dossier WHERE projet_id = ?`).run(id);
  return db.prepare(`DELETE FROM fwb_projet WHERE id = ?`).run(id).changes > 0;
}
export function garderDossiers(id, refs, par) {
  if (!db.prepare(`SELECT 1 FROM fwb_projet WHERE id = ?`).get(id)) return false;
  const rang = (db.prepare(`SELECT MAX(rang) m FROM fwb_projet_dossier WHERE projet_id = ?`).get(id)?.m || 0);
  const ins = db.prepare(`INSERT INTO fwb_projet_dossier (projet_id, ref, rang, ajoute_par) VALUES (?, ?, ?, ?) ON CONFLICT(projet_id, ref) DO NOTHING`);
  db.transaction(() => refs.forEach((r, i) => ins.run(id, String(r), rang + i + 1, par)))();
  db.prepare(`UPDATE fwb_projet SET maj_le = datetime('now') WHERE id = ?`).run(id);
  return true;
}
export function noterDossier(id, ref, note) {
  db.prepare(`UPDATE fwb_projet_dossier SET note = ? WHERE projet_id = ? AND ref = ?`).run(note || null, id, String(ref));
  db.prepare(`UPDATE fwb_projet SET maj_le = datetime('now') WHERE id = ?`).run(id);
}
export function retirerDossier(id, ref) {
  db.prepare(`DELETE FROM fwb_projet_dossier WHERE projet_id = ? AND ref = ?`).run(id, String(ref));
  db.prepare(`UPDATE fwb_projet SET maj_le = datetime('now') WHERE id = ?`).run(id);
}

/* ── LA PIÈCE DU PROJET ────────────────────────────────────────────────── */
export async function documentProjet(id) {
  const p = lireProjet(id);
  if (!p) return null;
  const { envelopperDocument } = await import('./document.js');
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const n = v => (v == null ? '—' : String(v));
  const ligne = (l, i) => `<tr><td class="c">${i + 1}</td><td class="nw">${esc(l.code)}</td><td class="nw">${esc(l.reseau || '—')}</td><td>${esc(l.libelle)}${l.type === 'section' ? ' <em>(section)</em>' : ''}${
    ''}${l.note ? `<div class="note">${esc(l.note)}</div>` : ''}</td>
    <td class="r">${n(l.per_eleves)}</td><td class="r">${n(l.ects)}</td><td class="nw">${l.date_approbation ? esc(l.date_approbation.split('-').reverse().join('/')) : '—'}</td></tr>`;
  const corps = `
    ${p.description ? `<h3>Le projet</h3><p>${esc(p.description).replace(/\n/g, '<br>')}</p>` : ''}
    ${p.mots_cles ? `<p><strong>Mots-clés :</strong> ${esc(p.mots_cles)}</p>` : ''}
    <h3>Les dossiers retenus</h3>
    <table><thead><tr><th>N°</th><th>Code</th><th>Réseau</th><th>Intitulé</th><th class="r">Périodes</th><th class="r">ECTS</th><th>Approuvé le</th></tr></thead>
      <tbody><tr class="t"><td></td><td colspan="3">Total des unités (${p.totaux.unites})</td><td class="r">${p.totaux.periodes}</td>
        <td class="r">${n(p.totaux.ects)}</td><td></td></tr>${p.dossiers.map(ligne).join('')}</tbody></table>
    <p class="m">Dossiers pédagogiques de l’enseignement pour adultes ; la colonne « Réseau » dit d’où vient chaque dossier.</p>`;
  return envelopperDocument({
    titre: `Projet de certification — ${p.nom}`,
    entete: { titre: 'Projet de certification', sous: p.nom },
    html: corps,
    styles: `h3{font-size:11pt;color:#1B2B4B;margin:5mm 0 2mm}p{font-size:9.5pt;margin:0 0 2mm}
      table{width:100%;border-collapse:collapse;font-size:9pt}th{text-align:left;border-bottom:.4mm solid #1B2B4B;padding:1.2mm}
      td{border-bottom:.2mm solid #D8DCE4;padding:1.2mm;vertical-align:top}.r{text-align:right}.c{text-align:center;width:8mm}.nw{white-space:nowrap}
      tr.t td{background:#EDF2F8;font-weight:700}.note{font-size:8.5pt;color:#555;margin-top:.8mm}.m{font-size:8pt;color:#666;margin-top:4mm}`,
  });
}
