// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA BASE DES DOSSIERS PÉDAGOGIQUES DU SUPÉRIEUR — relevée sur le site du CPEONS
 * (cpeons.be/dossiers-pedagogiques), seul catalogue public des dossiers de l'enseignement pour adultes.
 *
 * Périmètre : le niveau SU, archives comprises. « Archivé » est une mention du CPEONS, jamais un filtre :
 * le site marque archivés des dossiers que l'école organise, et ne publie plus de dossiers récents — l'écran
 * donne la date du plus récent et nomme nos codes absents.
 *
 * Trois temps, à un rythme poli (une requête par seconde) :
 *  1. la LISTE (≈ 180 pages de 30) : la fiche de chaque dossier — code, libellé, niveau, dates, périodes ;
 *     un dossier nouveau ou dont la fiche change est à relire ;
 *  2. la FICHE de chaque dossier à relire : son fichier Word et ses liens section ↔ UE ;
 *  3. le FICHIER : téléchargé, gardé sous DATA_DIR/dossiers-fwb, lu par le parseur de l'import des dossiers
 *     (`parseDossierPedagogique`) — acquis, cours, programme, et le texte pour la recherche.
 * La liste se relit chaque semaine (production seulement) ; fiches et fichiers par lots, toutes les heures.
 * Seconde source, lue en direct : les dossiers déjà importés dans Lucie (`dossiersLucie`).
 * Ce qui touche nos codes (nouveau, modifié) prévient la direction.
 */
import db from '../db/index.js';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { parse as parseHtml } from 'node-html-parser';
import JSZip from 'jszip';
import { parseDossierPedagogique, pdfEnTexte } from '../parseDossierPedagogique.js';
import { estDocAncien, docEnDocx } from '../services/docx-to-pdf.js';
import { analyserFichier } from './texteCorpus.js';
import { statutsOpenUe, dernierReleveOpenUe, releveOpenUeEnCours } from './openUe.js';
import { motsClesDe, codesDuMotCle, nombreMotsCles, analyseDe, nombreAnalyses } from './motsClesDossiers.js';

const SITE = 'https://www.cpeons.be';
const NIVEAU = 'SU';
const PAUSE_MS = 1000;                       // une requête par seconde : le site n'est pas le nôtre
const LOT_HEURE = 300;                       // fiches relues par tour horaire
const SEMAINE_MS = 7 * 24 * 3600 * 1000;
const AGENT = 'Lucie (releve hebdomadaire des dossiers pedagogiques)';
const DATA_DIR = () => process.env.DATA_DIR || '/app/data';
const dodo = ms => new Promise(r => setTimeout(r, ms));
const maintenant = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

/* Un code s'écrit avec ou sans espaces (« 2150 30 U11 D1 ») : on compare sans. La BASE d'un code est le code
   sans sa version (« 824600S34 » pour « 824600S34D2 ») : deux versions d'un même dossier la partagent. */
export const normCode = c => String(c || '').replace(/\s+/g, '').toUpperCase();
export const baseCode = c => { const n = normCode(c); const m = /^(.*[US]\d{2})[A-Z]\d+$/.exec(n); return m ? m[1] : n; };
const dateIso = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || '').trim()); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const entier = s => { const n = parseInt(String(s || '').trim(), 10); return Number.isFinite(n) ? n : null; };

export function migrerDossiersFwb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS fwb_dossier (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      source           TEXT NOT NULL DEFAULT 'cpeons',
      type             TEXT NOT NULL,              -- 'section' | 'ue'
      source_id        INTEGER NOT NULL,           -- le numéro de la fiche sur le site
      code             TEXT NOT NULL,
      code_norm        TEXT NOT NULL,
      code_base        TEXT NOT NULL,
      libelle          TEXT,
      niveau           TEXT,
      date_approbation TEXT,
      date_cloture     TEXT,
      per_eleves       INTEGER,
      per_prof         INTEGER,
      archive_source   INTEGER NOT NULL DEFAULT 0, -- la mention du CPEONS, jamais un filtre
      signature        TEXT,                       -- ce que dit la fiche de la liste : change → à relire
      fichier_url      TEXT,
      fichier_nom      TEXT,
      fichier_empreinte TEXT,
      analyse_json     TEXT,                       -- { ue, cours, acquis } du parseur
      texte            TEXT,                       -- le texte du dossier, pour la recherche
      erreur           TEXT,
      premier_vu_le    TEXT DEFAULT (datetime('now')),
      vu_le            TEXT,
      modifie_le       TEXT,
      detail_le        TEXT,                       -- fiche relue (NULL = à relire)
      analyse_le       TEXT,
      disparu_le       TEXT,
      UNIQUE (source, type, source_id)
    );
    CREATE INDEX IF NOT EXISTS idx_fwb_dossier_code ON fwb_dossier(code_norm);
    CREATE INDEX IF NOT EXISTS idx_fwb_dossier_base ON fwb_dossier(code_base);
    CREATE TABLE IF NOT EXISTS fwb_dossier_lien (
      section_code TEXT NOT NULL,                  -- codes normalisés
      ue_code      TEXT NOT NULL,
      ue_libelle   TEXT,
      PRIMARY KEY (section_code, ue_code)
    );
    CREATE TABLE IF NOT EXISTS fwb_releve (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      nature      TEXT NOT NULL,                   -- 'liste' | 'lot'
      debut       TEXT DEFAULT (datetime('now')),
      fin         TEXT,
      par         TEXT,
      pages       INTEGER DEFAULT 0,
      lus         INTEGER DEFAULT 0,
      nouveaux    INTEGER DEFAULT 0,
      modifies    INTEGER DEFAULT 0,
      disparus    INTEGER DEFAULT 0,
      analyses    INTEGER DEFAULT 0,
      erreurs     INTEGER DEFAULT 0,
      statut      TEXT DEFAULT 'en_cours',         -- en_cours | fini | echec
      message     TEXT
    );
  `);
  // Le dossier mis en page (titres et tableaux du Word), pour le lire comme dans Lucie.
  if (!db.prepare(`PRAGMA table_info(fwb_dossier)`).all().some(c => c.name === 'html')) db.exec(`ALTER TABLE fwb_dossier ADD COLUMN html TEXT`);
  // Le réseau d'origine du dossier (CPEONS, FeLSI, WBE, SeGEC…) : montré dans les listes, jamais dans les titres.
  if (!db.prepare(`PRAGMA table_info(fwb_dossier)`).all().some(c => c.name === 'reseau')) db.exec(`ALTER TABLE fwb_dossier ADD COLUMN reseau TEXT NOT NULL DEFAULT 'CPEONS'`);
}

async function lire(url, { binaire = false } = {}) {
  const r = await fetch(url.startsWith('http') ? url : SITE + url, {
    headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw Object.assign(new Error(`${r.status} sur ${url}`), { status: r.status });
  return binaire ? Buffer.from(await r.arrayBuffer()) : r.text();
}

/* ── 1. LA LISTE ───────────────────────────────────────────────────────── */
export function lirePageListe(html) {
  const doc = parseHtml(html);
  return doc.querySelectorAll('tbody tr').map(tr => {
    const td = tr.querySelectorAll('td');
    const a = td[0]?.querySelector('a');
    const href = a?.getAttribute('href') || '';
    const m = /\/dossiers-pedagogiques\/(section|unite-enseignement)\/(\d+)/.exec(href);
    if (!m || td.length < 9) return null;
    const t = i => td[i].text.replace(/\s+/g, ' ').trim();
    return {
      type: m[1] === 'section' ? 'section' : 'ue', source_id: Number(m[2]),
      code: a.text.replace(/\s+/g, ' ').trim(), libelle: t(2), niveau: t(3),
      date_approbation: dateIso(t(4)), date_cloture: dateIso(t(5)),
      per_eleves: entier(t(6)), per_prof: entier(t(7)), archive_source: /^oui/i.test(t(8)) ? 1 : 0,
    };
  }).filter(Boolean);
}

const signatureDe = f => [f.code, f.libelle, f.date_approbation, f.date_cloture, f.per_eleves, f.per_prof, f.archive_source].join('|');

function poserFiche(f, debut) {
  const sig = signatureDe(f);
  const ex = db.prepare(`SELECT id, signature, disparu_le FROM fwb_dossier WHERE source = 'cpeons' AND type = ? AND source_id = ?`).get(f.type, f.source_id);
  const champs = { ...f, code_norm: normCode(f.code), code_base: baseCode(f.code), signature: sig, vu: debut };
  if (!ex) {
    db.prepare(`INSERT INTO fwb_dossier (type, source_id, code, code_norm, code_base, libelle, niveau, date_approbation, date_cloture,
        per_eleves, per_prof, archive_source, signature, vu_le)
      VALUES (@type, @source_id, @code, @code_norm, @code_base, @libelle, @niveau, @date_approbation, @date_cloture,
        @per_eleves, @per_prof, @archive_source, @signature, @vu)`).run(champs);
    return 'nouveau';
  }
  if (ex.signature !== sig) {
    db.prepare(`UPDATE fwb_dossier SET code = @code, code_norm = @code_norm, code_base = @code_base, libelle = @libelle,
        niveau = @niveau, date_approbation = @date_approbation, date_cloture = @date_cloture, per_eleves = @per_eleves,
        per_prof = @per_prof, archive_source = @archive_source, signature = @signature, vu_le = @vu, disparu_le = NULL,
        modifie_le = @vu, detail_le = NULL WHERE id = @id`).run({ ...champs, id: ex.id });
    return 'modifie';
  }
  db.prepare(`UPDATE fwb_dossier SET vu_le = ?, disparu_le = NULL WHERE id = ?`).run(debut, ex.id);
  return 'inchange';
}

/* ── 2 et 3. LA FICHE, PUIS LE FICHIER ─────────────────────────────────── */
export function lireFiche(html) {
  const doc = parseHtml(html);
  const main = doc.querySelector('main') || doc;
  const fichiers = main.querySelectorAll('a').map(a => a.getAttribute('href') || '')
    .filter(h => /dossiers-pedagogiques-eps\//i.test(h));
  // Les liens : sous « Unités enseignements » (fiche d'une section) ou « Sections » (fiche d'une UE), chaque
  // élément s'ouvre sur « <code> - <libellé> ».
  const liens = [];
  for (const h2 of main.querySelectorAll('h2')) {
    const titre = h2.text.trim();
    if (!/^(Unités? enseignements?|Sections?)$/i.test(titre)) continue;
    const ul = h2.nextElementSibling;
    for (const li of ul?.querySelectorAll('li') || []) {
      const s = li.querySelector('strong')?.text.replace(/\s+/g, ' ').trim() || '';
      const m = /^(.+?)\s+-\s*(.*)$/.exec(s);
      if (m) liens.push({ vers: /^Section/i.test(titre) ? 'section' : 'ue', code: m[1].trim(), libelle: m[2].trim() || null });
    }
  }
  return { fichier: fichiers[0] || null, liens };
}

/* LE TEXTE ENTIER DU DOSSIER, pour la recherche : le parseur range une UE (acquis, cours, programme) mais ne garde
   presque rien d'un dossier de SECTION ; on lit donc aussi tout le document, paragraphe par paragraphe. */
async function texteEntier(buf) {
  if (buf.slice(0, 4).toString('latin1') === '%PDF') return pdfEnTexte(buf);
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) return '';
  return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

/** Le Word mis en page par la conversion des textes de Documentation : titres, listes et vrais tableaux. */
async function miseEnPage(docx) {
  if (docx.slice(0, 4).toString('latin1') === '%PDF') return null;
  try { return (await analyserFichier(docx, 'dossier.docx')).html || null; } catch { return null; }
}

async function relireDossier(d) {
  const { fichier, liens } = lireFiche(await lire(`/dossiers-pedagogiques/${d.type === 'section' ? 'section' : 'unite-enseignement'}/${d.source_id}`));
  const ins = db.prepare(`INSERT INTO fwb_dossier_lien (section_code, ue_code, ue_libelle) VALUES (?, ?, ?)
    ON CONFLICT(section_code, ue_code) DO UPDATE SET ue_libelle = COALESCE(excluded.ue_libelle, ue_libelle)`);
  for (const l of liens) {
    if (d.type === 'section' && l.vers === 'ue') ins.run(d.code_norm, normCode(l.code), l.libelle);
    if (d.type === 'ue' && l.vers === 'section') ins.run(normCode(l.code), d.code_norm, d.libelle);
  }
  let analyse = 0, erreur = null;
  if (fichier) {
    await dodo(PAUSE_MS);
    const buf = await lire(fichier, { binaire: true });
    const empreinte = createHash('sha256').update(buf).digest('hex');
    const nom = decodeURIComponent(fichier.split('/').pop());
    const dir = path.join(DATA_DIR(), 'dossiers-fwb'); mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${d.id}${path.extname(nom).toLowerCase() || '.bin'}`), buf);
    if (empreinte !== d.fichier_empreinte || !d.analyse_le) {
      try {
        const docx = estDocAncien(buf) ? await docEnDocx(buf) : buf;     // un ancien .doc : converti une fois
        const texte = await texteEntier(docx);
        let a = null;
        try { a = await parseDossierPedagogique(docx); } catch (e) { erreur = `Analyse du dossier : ${e.message}`; }
        db.prepare(`UPDATE fwb_dossier SET analyse_json = ?, texte = ?, html = ?, analyse_le = ? WHERE id = ?`)
          .run(a ? JSON.stringify(a) : null, texte || null, await miseEnPage(docx), maintenant(), d.id);
        analyse = 1;
      } catch (e) { erreur = `Lecture du Word : ${e.message}`; }
    }
    db.prepare(`UPDATE fwb_dossier SET fichier_url = ?, fichier_nom = ?, fichier_empreinte = ? WHERE id = ?`)
      .run(fichier, nom, empreinte, d.id);
  }
  db.prepare(`UPDATE fwb_dossier SET detail_le = ?, erreur = ? WHERE id = ?`).run(maintenant(), erreur, d.id);
  return { analyse, erreur: erreur ? 1 : 0 };
}

/* ── LE RELEVÉ ─────────────────────────────────────────────────────────── */
let enCours = null;
export const releveEnCours = () => enCours;

function journal(nature, par) {
  return db.prepare(`INSERT INTO fwb_releve (nature, par) VALUES (?, ?)`).run(nature, par || 'Lucie').lastInsertRowid;
}
const majJournal = (id, champs) => db.prepare(`UPDATE fwb_releve SET ${Object.keys(champs).map(k => `${k} = @${k}`).join(', ')} WHERE id = @id`)
  .run({ ...champs, id });

/** Relit toute la liste du supérieur. Ce qui n'y est plus est marqué disparu ; rien ne s'efface. */
async function releverListe(par) {
  const id = journal('liste', par);
  const debut = maintenant();
  const cpt = { pages: 0, lus: 0, nouveaux: 0, modifies: 0 };
  // Le premier remplissage n'avertit personne : tout y est « nouveau », rien n'a changé.
  const premier = !db.prepare(`SELECT 1 FROM fwb_dossier WHERE source = 'cpeons' LIMIT 1`).get();
  const touches = [];
  try {
    for (let page = 0; page < 2000; page++) {
      if (page) await dodo(PAUSE_MS);
      const fiches = lirePageListe(await lire(`/dossiers-pedagogiques?niveau=${NIVEAU}&page=${page}`));
      if (!fiches.length) break;
      cpt.pages++;
      db.transaction(() => {
        for (const f of fiches) {
          const r = poserFiche(f, debut);
          cpt.lus++;
          if (r === 'nouveau') { cpt.nouveaux++; touches.push({ ...f, quoi: 'nouveau' }); }
          if (r === 'modifie') { cpt.modifies++; touches.push({ ...f, quoi: 'modifié' }); }
        }
      })();
      majJournal(id, cpt);
    }
    if (cpt.pages < 10) throw new Error(`la liste n'a donné que ${cpt.pages} page(s) : le site a changé ? Rien n'est marqué disparu.`);
    const disparus = db.prepare(`UPDATE fwb_dossier SET disparu_le = ? WHERE source = 'cpeons' AND disparu_le IS NULL AND (vu_le IS NULL OR vu_le < ?)`)
      .run(debut, debut).changes;
    majJournal(id, { ...cpt, disparus, fin: maintenant(), statut: 'fini' });
    if (!premier) prevenir(touches);
    return { ...cpt, disparus };
  } catch (e) {
    majJournal(id, { ...cpt, fin: maintenant(), statut: 'echec', message: e.message });
    throw e;
  }
}

/** Relit un lot de fiches à relire (nouvelles ou modifiées), et leurs fichiers. */
async function releverLot(par, max = LOT_HEURE) {
  const aRelire = db.prepare(`SELECT * FROM fwb_dossier WHERE source = 'cpeons' AND detail_le IS NULL AND disparu_le IS NULL
    ORDER BY (code_base IN (${nosBasesSql()})) DESC, type = 'section' DESC, id LIMIT ?`).all(...nosBases(), max);
  if (!aRelire.length) return { lus: 0 };
  const id = journal('lot', par);
  const cpt = { lus: 0, analyses: 0, erreurs: 0 };
  try {
    for (const d of aRelire) {
      await dodo(PAUSE_MS);
      try { const r = await relireDossier(d); cpt.analyses += r.analyse; cpt.erreurs += r.erreur; }
      catch (e) {
        cpt.erreurs++;
        db.prepare(`UPDATE fwb_dossier SET erreur = ?, detail_le = ? WHERE id = ?`).run(e.message, e.status === 404 ? maintenant() : null, d.id);
        if (!e.status) throw e;        // le site ne répond plus : on s'arrête, le lot reprendra
      }
      cpt.lus++;
      if (cpt.lus % 10 === 0) majJournal(id, cpt);
    }
    majJournal(id, { ...cpt, fin: maintenant(), statut: 'fini' });
  } catch (e) { majJournal(id, { ...cpt, fin: maintenant(), statut: 'echec', message: e.message }); }
  return cpt;
}

/** Un tour : la liste si elle a plus d'une semaine (ou `liste`), puis un lot de fiches — ou toutes (`tout`), lot après lot,
 *  jusqu'à la dernière ou jusqu'à ce que le site ne réponde plus. Un seul tour à la fois. */
export function releverDossiers({ par = null, liste = false, max = LOT_HEURE, tout = false } = {}) {
  if (enCours) return enCours;
  enCours = (async () => {
    const der = db.prepare(`SELECT MAX(debut) d FROM fwb_releve WHERE nature = 'liste' AND statut = 'fini'`).get()?.d;
    const vieille = !der || Date.now() - Date.parse(`${der.replace(' ', 'T')}Z`) > SEMAINE_MS;
    const r = {};
    if (liste || vieille) r.liste = await releverListe(par);
    r.lot = await releverLot(par, max);
    while (tout && r.lot.lus === max && r.lot.erreurs < max) {
      const suite = await releverLot(par, max);
      r.lot = { lus: r.lot.lus + suite.lus, analyses: r.lot.analyses + (suite.analyses || 0), erreurs: r.lot.erreurs + (suite.erreurs || 0) };
      if (suite.lus < max) break;
    }
    return r;
  })().finally(() => { enCours = null; });
  return enCours;
}

/** Toutes les heures, en production seulement : la dev ne double pas les visites au site. */
export function planifierDossiersFwb(travail) {
  if (process.env.NODE_ENV !== 'production') return;
  const tour = () => releverDossiers().then(r => { if (r.liste || r.lot?.lus) console.log('[dossiers FWB]', JSON.stringify(r)); })
    .catch(e => console.error('[dossiers FWB]', e.message));
  setTimeout(() => travail('dossiersFwb', tour), 10 * 60 * 1000).unref?.();
  setInterval(() => travail('dossiersFwb', tour), 60 * 60 * 1000).unref?.();
}

/* ── NOS CODES ─────────────────────────────────────────────────────────── */
function anneeActive() { return db.prepare('SELECT code FROM annee_scolaire WHERE active = 1').get()?.code; }
export function nosCodes() {
  const a = anneeActive();
  const ues = db.prepare(`SELECT DISTINCT ue_code_fwb c, ue_num, ue_nom, section FROM ue WHERE annee_scolaire = ? AND TRIM(COALESCE(ue_code_fwb, '')) <> ''`).all(a);
  let secs = [];
  try { secs = db.prepare(`SELECT code_fwb c, code section, libelle FROM section WHERE TRIM(COALESCE(code_fwb, '')) <> ''`).all(); } catch { /* colonne absente */ }
  return [
    ...secs.map(s => ({ type: 'section', code: normCode(s.c), section: s.section, libelle: s.libelle })),
    ...ues.map(u => ({ type: 'ue', code: normCode(u.c), ue_num: u.ue_num, libelle: u.ue_nom, section: u.section })),
  ];
}
const nosBases = () => [...new Set(nosCodes().map(c => baseCode(c.code)))];
const nosBasesSql = () => nosBases().map(() => '?').join(', ') || `''`;

function prevenir(touches) {
  if (!touches.length) return;
  const nos = new Set(nosCodes().map(c => baseCode(c.code)));
  const les = touches.filter(t => nos.has(baseCode(t.code)));
  if (!les.length) return;
  const lignes = les.slice(0, 20).map(t => `<li>${t.code} — ${t.libelle || ''} (${t.quoi})</li>`).join('');
  try {
    db.prepare(`INSERT INTO lucie_notification (type, titre, corps, lien, cible_role, cree_par) VALUES ('dp_fwb', ?, ?, ?, 'admin', 'Lucie')`)
      .run(`${les.length} dossier(s) pédagogique(s) de nos sections ${les.length > 1 ? 'ont' : 'a'} changé dans la base des dossiers`,
        `<ul>${lignes}</ul>`, '/microcertifications?face=catalogue');
  } catch (e) { console.error('[dossiers FWB] notification :', e.message); }
}

/* ── LUCIE, SECONDE SOURCE ─────────────────────────────────────────────────
   Les dossiers déjà importés dans Lucie (le texte d'une UE, `ue.ue_dp`) sont lus en direct, jamais recopiés :
   ce sont eux qui portent les versions que le CPEONS n'a pas. Par code FWB, la dernière année qui a un dossier
   (à défaut, la dernière année tout court). Les sections n'ont qu'un code : elles paraissent sans texte. */
function aDp() { try { db.prepare('SELECT ue_dp FROM ue LIMIT 1').get(); return true; } catch { return false; } }
export function dossiersLucie() {
  const dp = aDp() ? `TRIM(COALESCE(ue_dp, '')) <> ''` : '0';
  const parCode = new Map();
  for (const u of db.prepare(`SELECT ue_num, annee_scolaire annee, ue_nom, ue_code_fwb, section, ue_niveau, ue_per_etudiants, ${dp} a_dp
      FROM ue WHERE TRIM(COALESCE(ue_code_fwb, '')) <> '' ORDER BY ${dp} DESC, annee_scolaire DESC`).all()) {
    const code = normCode(u.ue_code_fwb);
    if (!parCode.has(code)) parCode.set(code, { source: 'lucie', id: `lucie:${u.ue_num}:${u.annee}`, type: 'ue', code, code_base: baseCode(code),
      libelle: u.ue_nom, niveau: u.ue_niveau, annee: u.annee, ue_num: u.ue_num, section: u.section, per_eleves: u.ue_per_etudiants, a_dp: !!u.a_dp });
  }
  let secs = [];
  try { secs = db.prepare(`SELECT code section, libelle, code_fwb FROM section WHERE TRIM(COALESCE(code_fwb, '')) <> ''`).all(); } catch { /* colonne absente */ }
  for (const x of secs) {
    const code = normCode(x.code_fwb);
    if (!parCode.has(code)) parCode.set(code, { source: 'lucie', id: `lucie-section:${x.section}`, type: 'section', code, code_base: baseCode(code),
      libelle: x.libelle || x.section, section: x.section, a_dp: false });
  }
  return [...parCode.values()];
}

/** NOS DOSSIERS, À EXPORTER : pour chaque code FWB de nos unités, la dernière année qui a un dossier importé — code, intitulé,
 *  section, niveau et le texte du dossier ; pour chaque section, son code et ses unités. Aucune donnée personnelle. Sert à écrire
 *  hors de Lucie les mots-clés de nos dossiers (`donnees/mots-cles-dp.json`). */
export function exporterNosDossiers() {
  const unites = [];
  if (aDp()) {
    const vus = new Set();
    for (const u of db.prepare(`SELECT ue_num, annee_scolaire annee, ue_nom, ue_code_fwb, section, ue_niveau, ue_per_etudiants, ects, ue_dp FROM ue
        WHERE TRIM(COALESCE(ue_code_fwb, '')) <> '' AND TRIM(COALESCE(ue_dp, '')) <> '' ORDER BY annee_scolaire DESC, ue_num`).all()) {
      const code = normCode(u.ue_code_fwb);
      if (vus.has(code)) continue;
      vus.add(code);
      unites.push({ code, ue_num: u.ue_num, annee: u.annee, intitule: u.ue_nom, section: u.section, niveau: u.ue_niveau,
        periodes: u.ue_per_etudiants, ects: u.ects, texte: u.ue_dp });
    }
  }
  let sections = [];
  try {
    sections = db.prepare(`SELECT code, libelle, code_fwb FROM section WHERE TRIM(COALESCE(code_fwb, '')) <> ''`).all()
      .map(x => ({ code: normCode(x.code_fwb), section: x.code, intitule: x.libelle,
        unites: unites.filter(u => u.section === x.code).map(u => ({ code: u.code, intitule: u.intitule })) }));
  } catch { /* colonne absente */ }
  return { produit_le: maintenant(), unites, sections };
}

// Un dossier proche, d'où qu'il vienne : la base du CPEONS d'abord, sinon un dossier importé dans Lucie (sa dernière année).
function procheDe(c) {
  const f = db.prepare(`SELECT id, code, libelle FROM fwb_dossier WHERE code_norm = ? ORDER BY date_approbation DESC LIMIT 1`).get(c);
  if (f) return f;
  try {
    const u = aDp() && db.prepare(`SELECT ue_num, annee_scolaire annee, ue_nom, ue_code_fwb FROM ue WHERE UPPER(REPLACE(ue_code_fwb, ' ', '')) = ?
      AND TRIM(COALESCE(ue_dp, '')) <> '' ORDER BY annee_scolaire DESC LIMIT 1`).get(c);
    if (u) return { id: `lucie:${u.ue_num}:${u.annee}`, code: u.ue_code_fwb, libelle: u.ue_nom };
  } catch { /* colonne absente */ }
  return null;
}
const fondDe = code => { const A = analyseDe(code); return A && { synthese: A.synthese, metiers: A.metiers, competences: A.competences, proches: (A.proches || []).map(procheDe).filter(Boolean) }; };

export function ficheLucie(ueNum, annee) {
  const u = db.prepare(`SELECT ue_num, annee_scolaire annee, ue_nom, ue_code_fwb, section, ue_niveau, ue_per_etudiants, ects${aDp() ? ', ue_dp' : ''}
    FROM ue WHERE ue_num = ? AND annee_scolaire = ?`).get(ueNum, annee);
  if (!u) return null;
  const code = normCode(u.ue_code_fwb);
  const cours = db.prepare(`SELECT cours_nom nom, ct_pp classement, cours_per periodes FROM cours WHERE ue_num = ? AND annee_scolaire = ? ORDER BY cours_code`)
    .all(ueNum, annee).map(c => ({ ...c, codeU: '' }));
  let acquis = [];
  try { acquis = db.prepare(`SELECT description FROM aa WHERE ue_num = ? ORDER BY aa_num, aa_code`).all(ueNum); } catch { /* table absente */ }
  const versions = db.prepare(`SELECT id, code, date_approbation, archive_source FROM fwb_dossier WHERE code_base = ? ORDER BY date_approbation DESC`)
    .all(baseCode(code));
  return { source: 'lucie', type: 'ue', code: u.ue_code_fwb, code_norm: code, libelle: u.ue_nom, niveau: u.ue_niveau, annee: u.annee,
    ue_num: u.ue_num, section: u.section, per_eleves: u.ue_per_etudiants, ects: u.ects, texte_lucie: u.ue_dp || null,
    analyse: { cours, acquis }, versions, liens: [], chez_nous: [], detail_le: true, mots_cles: motsClesDe(code), fond: fondDe(code) };
}

/* ── LECTURE ───────────────────────────────────────────────────────────── */
export function bilanDossiers() {
  const n = db.prepare(`SELECT COUNT(*) total, SUM(type = 'section') sections, SUM(type = 'ue') ues,
      SUM(archive_source) archives, SUM(disparu_le IS NOT NULL) disparus, SUM(detail_le IS NULL AND disparu_le IS NULL) a_relire,
      SUM(fichier_url IS NOT NULL) avec_fichier, SUM(analyse_le IS NOT NULL) analyses, SUM(erreur IS NOT NULL) erreurs,
      MAX(CASE WHEN date_approbation < '2100' THEN date_approbation END) plus_recent
    FROM fwb_dossier WHERE source = 'cpeons'`).get();
  const releves = db.prepare(`SELECT * FROM fwb_releve ORDER BY id DESC LIMIT 8`).all();
  const index = new Map();
  for (const d of db.prepare(`SELECT id, code_norm, code_base, code, libelle, date_approbation, archive_source, disparu_le FROM fwb_dossier`).all()) {
    (index.get(d.code_base) || index.set(d.code_base, []).get(d.code_base)).push(d);
  }
  const lucie = new Map(dossiersLucie().map(d => [d.code, d]));
  const openue = statutsOpenUe();
  const nos = nosCodes().map(c => {
    const memeBase = index.get(baseCode(c.code)) || [];
    const exact = memeBase.find(d => d.code_norm === c.code) || null;
    return { ...c, trouve: exact, autres_versions: memeBase.filter(d => d !== exact).map(d => ({ id: d.id, code: d.code, date_approbation: d.date_approbation })),
      lucie: lucie.get(c.code) || null, openue: openue.get(`${c.type}|${c.code}`) || null };
  });
  return { ...n, releves, en_cours: !!enCours, nos, openue_le: dernierReleveOpenUe(), openue_en_cours: releveOpenUeEnCours(), mots_cles: nombreMotsCles(), analyses: nombreAnalyses() };
}

function chercherLucie({ q, type, nos, plein }) {
  const mots = String(q || '').trim().toLowerCase(), code = normCode(q);
  const bases = nos ? new Set(nosBases()) : null;
  let textes = null;
  if (mots && plein && aDp()) textes = new Set(db.prepare(`SELECT DISTINCT ue_code_fwb c FROM ue WHERE ue_dp LIKE ?`).all(`%${q}%`).map(r => normCode(r.c)));
  return dossiersLucie().filter(d => (!type || d.type === type) && (!bases || bases.has(d.code_base))
    && (!mots || d.code.includes(code) || String(d.libelle || '').toLowerCase().includes(mots) || textes?.has(d.code)))
    .sort((a, b) => a.code.localeCompare(b.code));
}

export function chercherDossiers({ q = '', type = '', archive = '', nos = false, plein = false, cle = '', page = 0, parPage = 50 } = {}) {
  const ou = [`source = 'cpeons'`], p = [];
  // Un mot-clé cliqué : les dossiers qui le portent.
  if (cle) { const c = codesDuMotCle(cle); ou.push(c.length ? `code_norm IN (${c.map(() => '?').join(', ')})` : '0'); p.push(...c); }
  const mots = String(q).trim();
  if (mots) {
    const code = normCode(mots);
    if (plein) { ou.push(`(code_norm LIKE ? OR libelle LIKE ? OR texte LIKE ?)`); p.push(`%${code}%`, `%${mots}%`, `%${mots}%`); }
    else { ou.push(`(code_norm LIKE ? OR libelle LIKE ?)`); p.push(`%${code}%`, `%${mots}%`); }
  }
  if (type === 'section' || type === 'ue') { ou.push('type = ?'); p.push(type); }
  if (archive === 'non') ou.push('archive_source = 0');
  if (archive === 'oui') ou.push('archive_source = 1');
  if (nos) { const b = nosBases(); ou.push(b.length ? `code_base IN (${b.map(() => '?').join(', ')})` : '0'); p.push(...b); }
  const where = ou.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) n FROM fwb_dossier WHERE ${where}`).get(...p).n;
  const lignes = db.prepare(`SELECT id, reseau, type, code, libelle, niveau, date_approbation, date_cloture, per_eleves, per_prof,
      archive_source, fichier_nom, analyse_le IS NOT NULL analyse, erreur, disparu_le, modifie_le, premier_vu_le
    FROM fwb_dossier WHERE ${where} ORDER BY COALESCE(date_approbation, '') DESC, code LIMIT ? OFFSET ?`)
    .all(...p, parPage, page * parPage).map(l => ({ ...l, mots_cles: motsClesDe(l.code), synthese: analyseDe(l.code)?.synthese || '' }));
  const lucie = cle ? [] : chercherLucie({ q, type, nos, plein }).map(l => ({ ...l, reseau: 'Lucie', mots_cles: motsClesDe(l.code) }));
  return { total, lignes, lucie };
}

/** Une fiche ouverte avant son tour se relit tout de suite (sa page et son Word), puis elle sort du lot. */
export async function relireSiBesoin(id) {
  // Un dossier lu avant la mise en page : son Word est sur le disque, on le met en page sans revisiter le site.
  const lu = db.prepare(`SELECT id, fichier_nom FROM fwb_dossier WHERE id = ? AND analyse_le IS NOT NULL AND html IS NULL`).get(id);
  if (lu?.fichier_nom) {
    const chemin = path.join(DATA_DIR(), 'dossiers-fwb', `${lu.id}${path.extname(lu.fichier_nom).toLowerCase() || '.bin'}`);
    if (existsSync(chemin)) {
      try {
        const buf = readFileSync(chemin);
        const html = await miseEnPage(estDocAncien(buf) ? await docEnDocx(buf) : buf);
        if (html) db.prepare(`UPDATE fwb_dossier SET html = ? WHERE id = ?`).run(html, lu.id);
      } catch { /* le texte brut reste */ }
    }
  }
  const d = db.prepare(`SELECT * FROM fwb_dossier WHERE id = ? AND source = 'cpeons' AND detail_le IS NULL AND disparu_le IS NULL`).get(id);
  if (!d) return;
  try { await relireDossier(d); }
  catch (e) { db.prepare(`UPDATE fwb_dossier SET erreur = ?, detail_le = ? WHERE id = ?`).run(e.message, e.status === 404 ? maintenant() : null, d.id); }
}

export function ficheDossier(id) {
  const d = db.prepare(`SELECT * FROM fwb_dossier WHERE id = ?`).get(id);
  if (!d) return null;
  const analyse = d.analyse_json ? JSON.parse(d.analyse_json) : null;
  const liens = d.type === 'section'
    ? db.prepare(`SELECT l.ue_code code, COALESCE(f.libelle, l.ue_libelle) libelle, f.id FROM fwb_dossier_lien l
        LEFT JOIN fwb_dossier f ON f.code_norm = l.ue_code AND f.type = 'ue' WHERE l.section_code = ? ORDER BY l.ue_code`).all(d.code_norm)
    : db.prepare(`SELECT l.section_code code, f.libelle, f.id FROM fwb_dossier_lien l
        LEFT JOIN fwb_dossier f ON f.code_norm = l.section_code AND f.type = 'section' WHERE l.ue_code = ? ORDER BY l.section_code`).all(d.code_norm);
  const versions = db.prepare(`SELECT id, code, date_approbation, archive_source FROM fwb_dossier WHERE code_base = ? AND id <> ? ORDER BY date_approbation DESC`)
    .all(d.code_base, d.id);
  const chezNous = nosCodes().filter(c => baseCode(c.code) === d.code_base);
  const { analyse_json, signature, ...reste } = d;
  const fond = fondDe(d.code);
  return { ...reste, analyse, liens, versions, chez_nous: chezNous, mots_cles: motsClesDe(d.code), fond, lien_site: `${SITE}/dossiers-pedagogiques/${d.type === 'section' ? 'section' : 'unite-enseignement'}/${d.source_id}` };
}

export function fichierDossier(id) {
  const d = db.prepare(`SELECT id, fichier_nom FROM fwb_dossier WHERE id = ?`).get(id);
  if (!d?.fichier_nom) return null;
  const chemin = path.join(DATA_DIR(), 'dossiers-fwb', `${d.id}${path.extname(d.fichier_nom).toLowerCase() || '.bin'}`);
  if (!existsSync(chemin)) return null;
  return { nom: d.fichier_nom, contenu: readFileSync(chemin) };
}
