// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES LOCAUX DU CAMPUS ET LES BESOINS DES COURS — ce que l'outil « Locaux du campus » sait avant de placer.
 *
 *  - `campus_local` : tous les locaux du campus (IIP, HELB, ASBL), un par nom tel qu'Hyperplanning l'écrit : bâtiment, étage,
 *    places, type, équipements, accès PMR. Pré-rempli des salles vues dans l'horaire et des places de la table des locaux de l'IIP ;
 *    importé d'un classeur (colonnes reconnues à leur intitulé) ; corrigé à l'écran. Ses places l'emportent sur toute autre source.
 *  - `campus_besoin` : par cours (intitulé + formation, d'une période à l'autre), les places posées à la main (elles remplacent
 *    l'effectif calculé) et les besoins pédagogiques : type de local, équipements, même salle tout le quadrimestre, bâtiment, PMR.
 */
import ExcelJS from 'exceljs';
import db from '../db/index.js';

export const TYPES = [
  ['auditoire', 'Auditoire'], ['classe', 'Classe'], ['labo', 'Laboratoire'], ['informatique', 'Salle informatique'],
  ['pratique', 'Salle de pratique'], ['reunion', 'Salle de réunion'], ['autre', 'Autre'],
];
const TYPES_OK = new Set(TYPES.map(t => t[0]));

export function migrerLocauxCampus() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS campus_local (
      nom TEXT PRIMARY KEY,
      batiment TEXT, etage TEXT, places INTEGER, type TEXT, equipements TEXT, pmr INTEGER NOT NULL DEFAULT 0, note TEXT,
      actif INTEGER NOT NULL DEFAULT 1, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS campus_besoin (
      cle TEXT PRIMARY KEY,
      mat TEXT, dip TEXT, places INTEGER, type TEXT, equipements TEXT, meme_salle INTEGER NOT NULL DEFAULT 0,
      batiment TEXT, pmr INTEGER NOT NULL DEFAULT 0, note TEXT, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')));
    -- LE RATTACHEMENT D'UNE FORMATION DE L'EXPORT À SA SECTION (« ERGO BA », « ERGO B2 » → Ergothérapie), posé à la main dans l'éditeur
    -- visuel de l'étape « Les cours » ; il l'emporte sur la lecture automatique des sigles.
    CREATE TABLE IF NOT EXISTS campus_formation (
      libelle TEXT PRIMARY KEY, section TEXT NOT NULL, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')));
    -- Ce qu'on sait d'une section de l'éditeur : son établissement (IIP, HELB, ASBL) et son type (Bacheliers, BES…), types créés à l'écran.
    CREATE TABLE IF NOT EXISTS campus_section (nom TEXT PRIMARY KEY, etab TEXT, type TEXT, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS campus_type (nom TEXT PRIMARY KEY, ordre INTEGER NOT NULL DEFAULT 0);
    -- Un local DES PLANS renommé ou corrigé à l'écran (« R3.110 » → « Salle des profs ») : il l'emporte sur le relevé des plans.
    CREATE TABLE IF NOT EXISTS campus_plan_local (code TEXT PRIMARY KEY, nom TEXT, type TEXT, places INTEGER, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')));
    -- Chaque geste de l'éditeur garde l'état d'avant de ce qu'il touche : « Annuler » le rétablit, du plus récent au plus ancien.
    CREATE TABLE IF NOT EXISTS campus_rattachement_journal (
      id INTEGER PRIMARY KEY AUTOINCREMENT, quoi TEXT NOT NULL, avant TEXT NOT NULL, par TEXT, le TEXT DEFAULT (datetime('now')),
      annule_le TEXT, annule_par TEXT);
  `);
  // LE RAPPROCHEMENT d'une salle d'Hyperplanning avec son local sur les plans (« R3.110 ») : posé et vérifié à l'écran, il l'emporte
  // sur la lecture du nom. hors_campus = la salle n'est pas un local des plans (hôpital, extérieur).
  const cols = new Set(essai(() => db.prepare('PRAGMA table_info(campus_local)').all(), []).map(c => c.name));
  for (const [c, t] of [['code_plan', 'TEXT'], ['hors_campus', 'INTEGER NOT NULL DEFAULT 0'], ['rapproche_par', 'TEXT'], ['rapproche_le', 'TEXT']])
    if (!cols.has(c)) db.exec(`ALTER TABLE campus_local ADD COLUMN ${c} ${t}`);
  // LE FAUX IMPORT DU 14/12/2026 (13 h 33) : l'horaire des examens passé par « Importer des locaux » ; sa colonne « NOMBRE ETUDIANTS »
  // a été lue comme le nom du local (124 « locaux » nommés « 2 », « 3 », « 84 »…). Retirés une fois, eux seuls : nom fait de chiffres
  // (éventuellement suivis d'une parenthèse) et posés dans cette minute-là.
  try {
    const fait = db.prepare("SELECT valeur FROM lucie_config WHERE cle = 'campus_faux_import_1412'").get();
    if (!fait) {
      const n = db.prepare(`DELETE FROM campus_local WHERE maj_le >= '2026-12-14 12:30' AND maj_le < '2026-12-14 12:40'
        AND ((nom GLOB '[0-9]*' AND nom NOT GLOB '*[A-Za-z]*') OR nom GLOB '[0-9]* (*')`).run().changes;
      db.prepare("INSERT INTO lucie_config (cle, valeur) VALUES ('campus_faux_import_1412', ?)").run(String(n));
      if (n) console.log(`[locaux du campus] ${n} faux locaux du 14/12 retirés`);
    }
  } catch (e) { console.error('[locaux du campus] nettoyage du 14/12', e.message); }
}

const TYPES_PLAN = new Set(['salle', 'aud', 'bur', 'arch', 'labo', 'autre']);
/** Les locaux des plans renommés ou corrigés. */
export function locauxDesPlansCorriges() { return essai(() => db.prepare('SELECT code, nom, type, places, maj_par, maj_le FROM campus_plan_local').all(), []); }
/** Renommer ou corriger un local des plans ; tout vide = on revient au relevé des plans. */
export function poserLocalPlan(c, par) {
  const code = String(c?.code || '').trim();
  if (!/^(P|R|Tc|N|A)\d\.[0-9a-z]{1,5}$/.test(code)) throw refus('Quel local ?');
  const nom = String(c.nom ?? '').trim().slice(0, 80) || null;
  const type = String(c.type ?? '').trim() || null; if (type && !TYPES_PLAN.has(type)) throw refus('Type de local inconnu.');
  const places = c.places === '' || c.places == null ? null : Math.round(Number(c.places));
  if (places != null && (!Number.isFinite(places) || places < 0 || places > 2000)) throw refus('Nombre de places illisible.');
  if (!nom && !type && places == null) { db.prepare('DELETE FROM campus_plan_local WHERE code = ?').run(code); return; }
  db.prepare(`INSERT INTO campus_plan_local (code, nom, type, places, maj_par, maj_le) VALUES (?,?,?,?,?,datetime('now'))
    ON CONFLICT(code) DO UPDATE SET nom = excluded.nom, type = excluded.type, places = excluded.places, maj_par = excluded.maj_par, maj_le = excluded.maj_le`).run(code, nom, type, places, par);
}

/** Rapprocher une salle d'Hyperplanning d'un local des plans : un code (« R3.110 »), « hors du campus », ou rien (Lucie relit le nom). */
export function poserRapprochement(nom, c, par) {
  nom = String(nom || '').trim(); if (!nom) throw refus('Quelle salle ?');
  const code = c?.code_plan == null || c.code_plan === '' ? null : String(c.code_plan).trim().slice(0, 20);
  if (code && !/^(P|R|Tc|N|A)\d\.[0-9a-z]{1,5}$/.test(code)) throw refus('Code de local illisible.');
  const hors = c?.hors_campus ? 1 : 0;
  const efface = !code && !hors && !c?.confirme;
  db.prepare(`INSERT INTO campus_local (nom, code_plan, hors_campus, rapproche_par, rapproche_le) VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(nom) DO UPDATE SET code_plan = excluded.code_plan, hors_campus = excluded.hors_campus, rapproche_par = excluded.rapproche_par, rapproche_le = excluded.rapproche_le`)
    .run(nom, code, hors, efface ? null : par);
  if (efface) db.prepare('UPDATE campus_local SET rapproche_le = NULL WHERE nom = ?').run(nom);
  rafraichir();
}

/** La clé d'un cours : son intitulé et sa formation, sans casse ni espaces en trop (la même règle à l'écran). */
export const cleCours = (mat, dip) => `${String(mat || '').trim().toLowerCase().replace(/\s+/g, ' ')}|${String(dip || '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
/** Le bâtiment d'un local : la lettre qui ouvre son nom (« P2.4 Auditoire » → P), à défaut d'en avoir un posé. */
export const batimentDe = nom => (/^([A-Za-z]{1,2})[\d.]/.exec(String(nom || '').trim())?.[1] || '').toUpperCase();
const typeDevine = nom => (/audit/i.test(nom) ? 'auditoire' : /labo/i.test(nom) ? 'labo' : /info|PC\b/i.test(nom) ? 'informatique' : /classe|^R\d/i.test(nom) ? 'classe' : null);
const essai = (f, d) => { try { return f(); } catch { return d; } };
const nettoyerListe = v => [...new Set(String(v || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean))].join(', ');

/** Les places connues : celles de l'outil d'abord, puis celles de la table des locaux de l'IIP (par le début du nom). */
export function placesConnues() {
  const camp = Object.fromEntries(essai(() => db.prepare('SELECT nom, places FROM campus_local WHERE places > 0').all(), []).map(l => [l.nom, l.places]));
  const loc = {};
  essai(() => db.prepare('SELECT nom, places FROM local WHERE places > 0').all(), []).forEach(l => { loc[l.nom] = l.places; });
  const noms = Object.keys(loc).sort((a, b) => b.length - a.length);
  return s => {
    if (camp[s] != null) return camp[s];
    const k = noms.find(n => s === n || s.startsWith(n + ' ')); return k ? loc[k] : null;
  };
}

/** Le type de l'outil d'après celui de la table des locaux de Lucie (« Auditoire », « TP Kiné », « Labo Ergo », « Cyber »…). */
const typeDeLucie = t => {
  const s = sansAccent(t); if (!s) return null;
  return /audit/.test(s) ? 'auditoire' : /cyber|info/.test(s) ? 'informatique' : /labo|clinique|orthese/.test(s) ? 'labo'
    : /tp|psychomot|fitness|sport|pratique/.test(s) ? 'pratique' : /classe/.test(s) ? 'classe' : /reunion/.test(s) ? 'reunion' : 'autre';
};
/** Ce que Lucie sait d'un local (Organisation → Locaux), retrouvé par le début du nom que lui donne Hyperplanning. */
function fichesDeLucie() {
  const rows = essai(() => db.prepare('SELECT * FROM local').all(), []);
  const noms = rows.map(r => r.nom).filter(Boolean).sort((a, b) => b.length - a.length);
  const par = new Map(rows.map(r => [r.nom, r]));
  return s => { const k = noms.find(n => s === n || s.startsWith(n + ' ')); return k ? par.get(k) : null; };
}

/** La liste des locaux : ceux de l'outil, plus ceux que l'horaire cite, complétés de ce que Lucie sait déjà (places, type, équipements). */
export function listeLocaux(nomsHoraire = []) {
  const fiches = new Map(essai(() => db.prepare('SELECT * FROM campus_local').all(), []).map(l => [l.nom, l]));
  const places = placesConnues();
  const lucie = fichesDeLucie();
  const vus = new Set(nomsHoraire);
  const tous = new Set([...fiches.keys(), ...vus]);
  return [...tous].map(nom => {
    const f = fiches.get(nom), l = lucie(nom);
    return {
      nom, fiche: !!f, lucie: l ? l.nom : null, dans_horaire: vus.has(nom),
      batiment: f?.batiment || batimentDe(nom), etage: f?.etage || (/^[PR](\d)\s/.exec(nom)?.[1] ?? ''), places: f?.places ?? places(nom),
      type: f?.type || typeDeLucie(l?.type) || typeDevine(nom) || '', equipements: f?.equipements || l?.equipements || l?.equipement || '', pmr: f?.pmr ? 1 : 0, note: f?.note || '',
      actif: f ? !!f.actif : true, maj_par: f?.maj_par || null, maj_le: f?.maj_le || null,
      code_plan: f?.code_plan || null, hors_campus: f?.hors_campus ? 1 : 0, rapproche_par: f?.rapproche_par || null, rapproche_le: f?.rapproche_le || null,
    };
  }).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
}

const refus = m => { const e = new Error(m); e.status = 400; return e; };
function champsLocal(c) {
  const places = c.places === '' || c.places == null ? null : Math.round(Number(c.places));
  if (places != null && (!Number.isFinite(places) || places < 0 || places > 2000)) throw refus('Nombre de places illisible.');
  const type = String(c.type || '').trim();
  if (type && !TYPES_OK.has(type)) throw refus('Type de local inconnu.');
  return { batiment: String(c.batiment || '').trim().slice(0, 20) || null, etage: String(c.etage || '').trim().slice(0, 20) || null, places, type: type || null,
    equipements: nettoyerListe(c.equipements).slice(0, 300) || null, pmr: c.pmr ? 1 : 0, note: String(c.note || '').trim().slice(0, 300) || null, actif: c.actif === false || c.actif === 0 ? 0 : 1 };
}
export function poserLocal(nom, c, par) {
  nom = String(nom || '').trim();
  if (!nom) throw refus('Un local a un nom.');
  const f = champsLocal(c || {});
  db.prepare(`INSERT INTO campus_local (nom, batiment, etage, places, type, equipements, pmr, note, actif, maj_par, maj_le) VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(nom) DO UPDATE SET batiment = excluded.batiment, etage = excluded.etage, places = excluded.places, type = excluded.type, equipements = excluded.equipements,
    pmr = excluded.pmr, note = excluded.note, actif = excluded.actif, maj_par = excluded.maj_par, maj_le = excluded.maj_le`)
    .run(nom, f.batiment, f.etage, f.places, f.type, f.equipements, f.pmr, f.note, f.actif, par);
  rafraichir();
}

const cleFormation = l => String(l || '').trim().toLowerCase().replace(/\s+/g, ' ');
/** Les rattachements posés : { libellé normalisé : section }. */
export function rattachements() {
  const o = {};
  for (const r of essai(() => db.prepare('SELECT libelle, section FROM campus_formation').all(), [])) o[r.libelle] = r.section;
  return o;
}
/** Rattacher une formation de l'export à une section ; sans section, le rattachement est retiré (la lecture automatique revient). */
export function poserRattachement(libelle, section, par) {
  const l = cleFormation(libelle); if (!l) throw refus('Quelle formation ?');
  const s = String(section || '').trim();
  if (!s) { db.prepare('DELETE FROM campus_formation WHERE libelle = ?').run(l); return; }
  if (s.length > 80) throw refus('Nom de section trop long.');
  db.prepare(`INSERT INTO campus_formation (libelle, section, maj_par, maj_le) VALUES (?,?,?,datetime('now'))
    ON CONFLICT(libelle) DO UPDATE SET section = excluded.section, maj_par = excluded.maj_par, maj_le = excluded.maj_le`).run(l, s, par);
}

const ETABS = new Set(['IIP', 'HELB', 'ASBL']);
const nomSection = x => { const t = String(x || '').trim(); if (t.length > 80) throw refus('Nom trop long.'); return t; };
const ligneSection = nom => essai(() => db.prepare('SELECT etab, type FROM campus_section WHERE nom = ?').get(nom), null) || null;
const typesListe = () => essai(() => db.prepare('SELECT nom FROM campus_type ORDER BY ordre, nom').all().map(r => r.nom), []);
function poserSection(nom, v) {
  if (!v || (!v.etab && !v.type)) { db.prepare('DELETE FROM campus_section WHERE nom = ?').run(nom); return; }
  db.prepare(`INSERT INTO campus_section (nom, etab, type, maj_le) VALUES (?,?,?,datetime('now'))
    ON CONFLICT(nom) DO UPDATE SET etab = excluded.etab, type = excluded.type, maj_le = excluded.maj_le`).run(nom, v.etab || null, v.type || null);
}
/** Tout ce que l'éditeur des rattachements lit : rattachements, sections (établissement, type), types, sections officielles de Lucie, et
 *  le nombre de gestes qu'on peut encore annuler. */
export function etatRattachements() {
  const sections = {};
  for (const r of essai(() => db.prepare('SELECT nom, etab, type FROM campus_section').all(), [])) sections[r.nom] = { etab: r.etab, type: r.type };
  return {
    rattachements: rattachements(), sections, types: typesListe(),
    lucie: essai(() => db.prepare('SELECT code, libelle FROM section ORDER BY code').all(), []),
    annulables: essai(() => db.prepare('SELECT COUNT(*) n FROM campus_rattachement_journal WHERE annule_le IS NULL').get().n, 0),
    dernier: essai(() => db.prepare('SELECT quoi FROM campus_rattachement_journal WHERE annule_le IS NULL ORDER BY id DESC LIMIT 1').get()?.quoi, null),
  };
}
/** UN GESTE DE L'ÉDITEUR, tout ou rien, avec l'état d'avant au journal. quoi : rattacher {libelles, section} · renommer {libelles, ancien,
 *  nouveau} · fusionner {libelles, sources, dest} · section {nom, etab, type} · type {ajouter | retirer | renommer, a} · annuler. */
export function gesteRattachement(op, par) {
  const quoi = String(op?.quoi || 'rattacher');
  if (quoi === 'annuler') {
    const j = db.prepare('SELECT * FROM campus_rattachement_journal WHERE annule_le IS NULL ORDER BY id DESC LIMIT 1').get();
    if (!j) throw refus('Plus rien à annuler.');
    const a = JSON.parse(j.avant);
    db.transaction(() => {
      for (const [l, sec] of Object.entries(a.ratt || {})) poserRattachement(l, sec, par);
      for (const [n, v] of Object.entries(a.sections || {})) poserSection(n, v);
      if (a.types) { db.prepare('DELETE FROM campus_type').run(); a.types.forEach((t, i) => db.prepare('INSERT INTO campus_type (nom, ordre) VALUES (?,?)').run(t, i)); }
      db.prepare("UPDATE campus_rattachement_journal SET annule_le = datetime('now'), annule_par = ? WHERE id = ?").run(par, j.id);
    })();
    return etatRattachements();
  }
  const ratt = rattachements();
  const avant = { ratt: {}, sections: {} };
  const garderR = l => { const k = cleFormation(l); if (k && !(k in avant.ratt)) avant.ratt[k] = ratt[k] || ''; };
  const garderS = n => { if (n && !(n in avant.sections)) avant.sections[n] = ligneSection(n); };
  const libelles = [].concat(op.libelles || op.libelle || []).map(String).filter(Boolean);
  let libelleGeste = quoi;
  db.transaction(() => {
    if (quoi === 'rattacher') {
      const sec = nomSection(op.section);
      libelles.forEach(l => { garderR(l); poserRattachement(l, sec, par); });
      libelleGeste = sec ? `rattacher ${libelles.length} formation(s) à « ${sec} »` : `retirer ${libelles.length} rattachement(s)`;
    } else if (quoi === 'renommer' || quoi === 'fusionner') {
      const dest = nomSection(op.nouveau ?? op.dest); if (!dest) throw refus('Quel nom ?');
      const sources = (quoi === 'renommer' ? [op.ancien] : [].concat(op.sources || [])).map(nomSection).filter(x => x && x !== dest);
      if (!sources.length) throw refus('Rien à changer.');
      libelles.forEach(l => { garderR(l); poserRattachement(l, dest, par); });
      // Les rattachements déjà posés vers une source suivent aussi.
      for (const [k, sec] of Object.entries(ratt)) if (sources.includes(sec)) { garderR(k); poserRattachement(k, dest, par); }
      [dest, ...sources].forEach(garderS);
      const meta = ligneSection(dest) || sources.map(ligneSection).find(Boolean) || null;
      poserSection(dest, meta);
      sources.forEach(n => poserSection(n, null));
      libelleGeste = quoi === 'renommer' ? `renommer « ${sources[0]} » en « ${dest} »` : `fusionner ${sources.map(x => `« ${x} »`).join(', ')} dans « ${dest} »`;
    } else if (quoi === 'section' || quoi === 'sections') {
      // Une section, ou plusieurs d'un coup (cochées à l'écran) : établissement et type ; un seul geste au journal.
      const noms = (quoi === 'section' ? [op.nom] : [].concat(op.noms || [])).map(nomSection).filter(Boolean);
      if (!noms.length) throw refus('Quelle section ?');
      if (op.etab && !ETABS.has(op.etab)) throw refus('Établissement inconnu.');
      const type = 'type' in op ? nomSection(op.type) || null : undefined;
      if (type && !typesListe().includes(type)) { avant.types = typesListe(); db.prepare('INSERT OR IGNORE INTO campus_type (nom, ordre) VALUES (?, 999)').run(type); }
      for (const n of noms) {
        garderS(n);
        const v = { ...(ligneSection(n) || {}) };
        if ('etab' in op) v.etab = op.etab || null;
        if (type !== undefined) v.type = type;
        poserSection(n, v);
      }
      libelleGeste = noms.length > 1 ? `régler ${noms.length} sections` : `régler « ${noms[0]} »`;
    } else if (quoi === 'type') {
      avant.types = typesListe();
      const t = nomSection(op.ajouter || op.retirer || op.renommer); if (!t) throw refus('Quel type ?');
      if (op.ajouter) db.prepare('INSERT OR IGNORE INTO campus_type (nom, ordre) VALUES (?, ?)').run(t, avant.types.length);
      else {
        const a = op.renommer ? nomSection(op.a) : null;
        if (op.renommer && !a) throw refus('Quel nouveau nom ?');
        for (const r of db.prepare('SELECT nom FROM campus_section WHERE type = ?').all(t)) { garderS(r.nom); db.prepare('UPDATE campus_section SET type = ? WHERE nom = ?').run(a, r.nom); }
        if (a) db.prepare('UPDATE campus_type SET nom = ? WHERE nom = ?').run(a, t); else db.prepare('DELETE FROM campus_type WHERE nom = ?').run(t);
      }
      libelleGeste = op.ajouter ? `créer le type « ${t} »` : op.renommer ? `renommer le type « ${t} »` : `retirer le type « ${t} »`;
    } else throw refus('Geste inconnu.');
    db.prepare('INSERT INTO campus_rattachement_journal (quoi, avant, par) VALUES (?,?,?)').run(libelleGeste, JSON.stringify(avant), par);
  })();
  return etatRattachements();
}

/** Les besoins posés, par clé de cours. */
/** Les UE de Lucie (la dernière année où chacune existe) : leur section et leur nom, pour ranger les cours de l'horaire. */
export function uesDeLucie() {
  const o = {};
  for (const r of essai(() => db.prepare('SELECT ue_num, ue_nom, section, annee_scolaire FROM ue WHERE ue_num IS NOT NULL ORDER BY annee_scolaire').all(), []))
    o[r.ue_num] = { s: r.section || '', n: r.ue_nom || '' };
  return o;
}
export function besoinsPoses() {
  return new Map(essai(() => db.prepare('SELECT * FROM campus_besoin').all(), []).map(b => [b.cle, b]));
}
export function poserBesoin(c, par) {
  const mat = String(c?.mat || '').trim(), dip = String(c?.dip || '').trim();
  if (!mat) throw refus('Un besoin porte sur un cours.');
  const places = c.places === '' || c.places == null ? null : Math.round(Number(c.places));
  if (places != null && (!Number.isFinite(places) || places < 0 || places > 2000)) throw refus('Nombre de places illisible.');
  const type = String(c.type || '').trim();
  if (type && !TYPES_OK.has(type)) throw refus('Type de local inconnu.');
  db.prepare(`INSERT INTO campus_besoin (cle, mat, dip, places, type, equipements, meme_salle, batiment, pmr, note, maj_par, maj_le) VALUES (?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(cle) DO UPDATE SET places = excluded.places, type = excluded.type, equipements = excluded.equipements, meme_salle = excluded.meme_salle,
    batiment = excluded.batiment, pmr = excluded.pmr, note = excluded.note, maj_par = excluded.maj_par, maj_le = excluded.maj_le`)
    .run(cleCours(mat, dip), mat, dip, places, type || null, nettoyerListe(c.equipements).slice(0, 300) || null, c.meme_salle ? 1 : 0,
      String(c.batiment || '').trim().toUpperCase().slice(0, 20) || null, c.pmr ? 1 : 0, String(c.note || '').trim().slice(0, 300) || null, par);
  if ('places' in (c || {})) rafraichir();
}
/** Les places posées à la main, par clé de cours : la composition des simulations les lit à la place de l'effectif calculé. */
export function effectifsPoses() {
  return new Map(essai(() => db.prepare('SELECT cle, places FROM campus_besoin WHERE places IS NOT NULL').all(), []).map(b => [b.cle, b.places]));
}
// Les places changent : les simulations se recomposent à leur prochaine ouverture.
const rafraichir = () => essai(() => db.prepare('UPDATE salles_simulation SET compose_le = NULL').run(), null);

/* ─── Les imports : un classeur (.xlsx) ou un CSV, colonnes reconnues à leur intitulé ─── */
const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
async function lireTableau(buf) {
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    const ws = wb.worksheets[0]; if (!ws) return [];
    const val = v => (v == null ? '' : typeof v === 'object' ? (v.richText ? v.richText.map(t => t.text).join('') : 'result' in v ? String(v.result ?? '') : v.text || String(v)) : String(v));
    const rows = []; ws.eachRow(r => { const a = []; r.eachCell({ includeEmpty: true }, (c, i) => { a[i - 1] = val(c.value).trim(); }); rows.push(a); });
    return rows;
  }
  const t = buf.toString('utf8').replace(/^﻿/, '');
  const sep = (t.split('\n')[0].match(/;/g) || []).length >= (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  return t.split(/\r?\n/).filter(l => l.trim()).map(l => l.split(sep).map(x => x.replace(/^"|"$/g, '').trim()));
}
function colonnes(entete, motifs) {
  const e = entete.map(sansAccent), o = {};
  for (const [k, re] of Object.entries(motifs)) { const i = e.findIndex(x => re.test(x)); if (i >= 0) o[k] = i; }
  return o;
}
const oui = v => /^(1|x|oui|yes|vrai|true|o)$/i.test(String(v || '').trim());
const typeLu = v => {
  const s = sansAccent(v); if (!s) return '';
  return /audit/.test(s) ? 'auditoire' : /labo/.test(s) ? 'labo' : /info|ordi|pc/.test(s) ? 'informatique' : /prati|atelier|gym|motric/.test(s) ? 'pratique'
    : /reunion/.test(s) ? 'reunion' : /classe|cours|seminaire/.test(s) ? 'classe' : 'autre';
};

/** Le code d'un local, quelle que soit son écriture : « R3 101 », « R.3.101 », « R3.101 Cl. » → « R3.101 » (règle de `codeLocal`, écran). */
export function codeDuLocal(nom) {
  // Le Wybran s'écrit « Tc. 104 » : le chiffre des centaines est le niveau (Tc. 104 = Tc1.104).
  const w = /^\s*Tc\s*\.?\s*([1-9])(\d{2}[a-z]?)\b/i.exec(String(nom || ''));
  if (w) return `Tc${w[1]}.${w[1]}${w[2].toLowerCase()}`;
  const m = /^\s*(P|R|Tc|N|A)\s*\.?\s*(\d)\s*[.\s]\s*(\d{1,3}[a-z]?)\b/i.exec(String(nom || ''));
  if (!m) return null;
  const b = m[1].toLowerCase() === 'tc' ? 'Tc' : m[1].toUpperCase();
  return `${b}${m[2]}.${m[3].toLowerCase().replace(/^0+(?=\d)/, '')}`;
}

/** Importe des locaux. Rend { lus, poses, refuses, rapproches }. Avec `ecrire: false`, ne fait que lire.
 *  UN LOCAL, UN NOM (Charles, 14/12 — le registre de la gestionnaire des locaux écrit « R3 101 », Hyperplanning « R3 101 Cl. ») :
 *  une ligne dont le code est celui d'UN SEUL local déjà connu (horaire, outil) se range sous ce nom-là, au lieu d'en créer un second. */
export async function importerLocaux(buf, { ecrire = true, par, noms = [] } = {}) {
  const connus = new Map();
  for (const n of new Set([...noms, ...essai(() => db.prepare('SELECT nom FROM campus_local').all(), []).map(r => r.nom)])) {
    const k = codeDuLocal(n); if (!k) continue; connus.set(k, [...(connus.get(k) || []), n]);
  }
  const rapproches = [];
  const rows = await lireTableau(buf); if (rows.length < 2) throw refus('Le fichier est vide.');
  const c = colonnes(rows[0], { nom: /^(nom(?!bre)|local(?! inclusif| doublon)|salle|nom_sal|libelle)/, batiment: /^bat/, etage: /^(etage|niveau)/, places: /(places|capacite|nb)/, type: /^type/, equipements: /equip/, pmr: /(pmr|accessib)/, note: /^(note|remarque)/ });
  if (c.nom == null) throw refus('Colonne du nom du local introuvable (Nom, Local ou Salle).');
  const entetes = rows[0].map(x => sansAccent(x));
  if (entetes.some(x => /examen|debut|titulaire|surveillance/.test(x)))
    throw refus('Ce fichier ressemble à un horaire des examens, pas à un registre des locaux. L’horaire de janvier se dépose dans Examens → La session de janvier → « Déposer un nouvel horaire ».');
  const lus = [], refuses = [];
  for (const r of rows.slice(1)) {
    const lu = String(r[c.nom] ?? '').trim(); if (!lu) continue;
    if (/^\d+(\s*\(.*\))?$/.test(lu)) { refuses.push(`« ${lu} » : un nombre n’est pas le nom d’un local`); continue; }
    const k = codeDuLocal(lu), memes = k ? (connus.get(k) || []) : [];
    const nom = memes.includes(lu) ? lu : memes.length === 1 ? memes[0] : lu;
    if (nom !== lu) rapproches.push({ fichier: lu, nom });
    try {
      const champ = { batiment: c.batiment != null ? r[c.batiment] : undefined, etage: c.etage != null ? r[c.etage] : undefined, places: c.places != null ? r[c.places] : undefined,
        type: c.type != null ? typeLu(r[c.type]) : undefined, equipements: c.equipements != null ? r[c.equipements] : undefined, pmr: c.pmr != null ? oui(r[c.pmr]) : undefined, note: c.note != null ? r[c.note] : undefined };
      champsLocal({ ...champ, places: champ.places === undefined ? null : champ.places });
      lus.push({ nom, champ });
    } catch (e) { refuses.push(`${nom} : ${e.message}`); }
  }
  if (ecrire) db.transaction(() => {
    for (const { nom, champ } of lus) {
      const avant = listeLocaux([nom]).find(x => x.nom === nom) || {};
      // Une colonne absente du fichier, ou une case vide, garde ce qui était là.
      poserLocal(nom, Object.fromEntries(Object.entries({ ...avant, ...Object.fromEntries(Object.entries(champ).filter(([, v]) => v !== undefined && v !== null && v !== '')) })), par);
    }
  })();
  return { lus: lus.length, poses: ecrire ? lus.length : 0, refuses, rapproches, colonnes: Object.keys(c) };
}

/** Importe des besoins de cours (cours, formation, places, type, équipements, même salle, bâtiment, PMR). */
export async function importerBesoins(buf, { ecrire = true, par } = {}) {
  const rows = await lireTableau(buf); if (rows.length < 2) throw refus('Le fichier est vide.');
  const c = colonnes(rows[0], { mat: /^(cours|libelle|matiere|intitule)/, dip: /^(formation|nom_dip|section|classe)/, places: /(places|effectif|inscrits|nb)/, type: /type/, equipements: /equip/, meme_salle: /meme/, batiment: /^bat/, pmr: /(pmr|accessib)/, note: /^(note|remarque)/ });
  if (c.mat == null) throw refus('Colonne du cours introuvable (Cours, Libellé ou Intitulé).');
  const lus = [], refuses = [];
  for (const r of rows.slice(1)) {
    const mat = r[c.mat]; if (!mat) continue;
    const prec = besoinsPoses().get(cleCours(mat, c.dip != null ? r[c.dip] : '')) || {};
    const b = { mat, dip: c.dip != null ? r[c.dip] : '', places: c.places != null ? r[c.places] : prec.places, type: c.type != null ? typeLu(r[c.type]) : prec.type,
      equipements: c.equipements != null ? r[c.equipements] : prec.equipements, meme_salle: c.meme_salle != null ? oui(r[c.meme_salle]) : prec.meme_salle,
      batiment: c.batiment != null ? r[c.batiment] : prec.batiment, pmr: c.pmr != null ? oui(r[c.pmr]) : prec.pmr, note: c.note != null ? r[c.note] : prec.note };
    if (b.places !== '' && b.places != null && !Number.isFinite(Number(b.places))) { refuses.push(`${mat} : places illisibles`); continue; }
    lus.push(b);
  }
  if (ecrire) db.transaction(() => { for (const b of lus) poserBesoin(b, par); })();
  if (ecrire) rafraichir();
  return { lus: lus.length, poses: ecrire ? lus.length : 0, refuses, colonnes: Object.keys(c) };
}
