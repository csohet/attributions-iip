// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'ATTRIBUTION DES LOCAUX DU CAMPUS (3.5.928, Charles, 2 décembre 2026 : « aller plus loin et créer un outil d'attribution des
 * locaux » ; tranché : tout le campus — IIP et HELB ; Lucie propose, la direction ou le secrétariat retouche et valide, la HELB lit
 * et commente par le lien ; le résultat part en fichier pour Hyperplanning, qui reste l'outil de l'horaire ; maquette validée :
 * « je VEUX que le design SOIT exactement celui que tu proposes »).
 *
 * Une attribution par simulation (`salles_attribution`). La PROPOSITION se calcule à l'écran avec le moteur du simulateur
 * (`frontend/src/lib/attributionSalles.js`, sur l'algorithme hongrois) : une ligne par cours récurrent et par créneau dont la salle
 * change, avec, semaine par semaine, l'ancienne salle, la nouvelle et le rang de la ligne d'export (`ri`). Le serveur la garde, avec
 * une DÉCISION par ligne (accepter, garder, autre salle), et ne l'écrit plus une fois validée : rouvrir demande un motif. Tout geste
 * entre au journal (`salles_attribution_journal`, en ajout seul). La HELB commente une ligne (`salles_commentaire`) ; l'IIP répond.
 * Le fichier rendu à Hyperplanning reprend les lignes de l'export d'ORIGINE (mêmes colonnes), une par ligne et par nouvelle salle,
 * avec les seules semaines qui changent, NOM_SAL remplacé ; l'ancienne salle à côté, pour contrôler.
 */
import ExcelJS from 'exceljs';
import db from '../db/index.js';
import { lireExport } from './simulateurSalles.js';

export function migrerAttributionSalles() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_attribution (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      simulation_id INTEGER NOT NULL UNIQUE REFERENCES salles_simulation(id) ON DELETE CASCADE,
      regle TEXT NOT NULL DEFAULT 'creneau',
      presents INTEGER NOT NULL DEFAULT 80,
      lignes TEXT NOT NULL DEFAULT '[]',
      mesure TEXT,
      statut TEXT NOT NULL DEFAULT 'brouillon',
      calcule_par TEXT, calcule_le TEXT,
      valide_par TEXT, valide_le TEXT, mot TEXT);
    CREATE TABLE IF NOT EXISTS salles_attribution_journal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      simulation_id INTEGER NOT NULL,
      le TEXT DEFAULT (datetime('now')), qui TEXT, quoi TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS salles_journal_sans_retouche BEFORE UPDATE ON salles_attribution_journal
      BEGIN SELECT RAISE(ABORT, 'Le journal des attributions ne se modifie pas.'); END;
    CREATE TABLE IF NOT EXISTS salles_commentaire (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      simulation_id INTEGER NOT NULL,
      cle TEXT NOT NULL,
      cours TEXT,
      auteur TEXT, texte TEXT NOT NULL,
      ip TEXT, cree_le TEXT DEFAULT (datetime('now')),
      reponse TEXT, repondu_par TEXT, repondu_le TEXT);
  `);
}

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const court = (v, n) => String(v ?? '').slice(0, n);
const journal = (simId, qui, quoi) => db.prepare('INSERT INTO salles_attribution_journal (simulation_id, qui, quoi) VALUES (?,?,?)').run(simId, qui, quoi);
const lire = simId => db.prepare('SELECT * FROM salles_attribution WHERE simulation_id = ?').get(simId);
const lignesDe = a => { try { return JSON.parse(a?.lignes || '[]'); } catch { return []; } };
const bilan = L => ({ total: L.length, acceptes: L.filter(l => l.decision === 'ok' || l.decision === 'autre').length,
  gardes: L.filter(l => l.decision === 'non').length, attente: L.filter(l => !l.decision || l.decision === 'attente').length });

/** Une ligne reçue de l'écran, ramenée à ce que le serveur garde (rien d'autre n'entre). */
function ligneNette(l) {
  const sem = (Array.isArray(l.sem) ? l.sem : []).slice(0, 60).map(x => [Number(x[0]) | 0, court(x[1], 60), court(x[2], 60), Number.isInteger(x[3]) ? x[3] : null]);
  return { cle: court(l.cle, 200), j: Number(l.j) | 0, b: Number(l.b) | 0, cours: court(l.cours, 160), form: court(l.form, 160),
    eff: l.eff == null ? null : Number(l.eff) | 0, avant: court(l.avant, 60), apres: court(l.apres, 60), pourquoi: court(l.pourquoi, 160), sem };
}

export function attributionDe(simId) {
  const a = lire(simId);
  const L = lignesDe(a);
  return {
    attribution: a ? { regle: a.regle, presents: a.presents, statut: a.statut, calcule_par: a.calcule_par, calcule_le: a.calcule_le,
      valide_par: a.valide_par, valide_le: a.valide_le, mot: a.mot, lignes: L, bilan: bilan(L), mesure: (() => { try { return JSON.parse(a.mesure || 'null'); } catch { return null; } })() } : null,
    commentaires: db.prepare('SELECT id, cle, cours, auteur, texte, cree_le, reponse, repondu_par, repondu_le FROM salles_commentaire WHERE simulation_id = ? ORDER BY id').all(simId),
    journal: db.prepare('SELECT le, qui, quoi FROM salles_attribution_journal WHERE simulation_id = ? ORDER BY id').all(simId),
  };
}

/** La proposition calculée à l'écran. Une attribution validée ne se recalcule pas : la rouvrir d'abord. Les décisions déjà
 *  posées sur une ligne qui reste (même clé, même salle proposée) sont gardées. */
export function enregistrerProposition(simId, { regle, presents, lignes, mesure }, qui) {
  const a = lire(simId);
  if (a?.statut === 'valide') { const e = new Error('L’attribution est validée : rouvrez-la (avec un motif) avant de recalculer.'); e.status = 409; throw e; }
  if (!Array.isArray(lignes) || lignes.length > 3000) { const e = new Error('Proposition illisible.'); e.status = 400; throw e; }
  const avant = new Map(lignesDe(a).map(l => [l.cle, l]));
  const L = lignes.map(ligneNette).filter(l => l.cle).map(l => {
    const v = avant.get(l.cle);
    return v && v.apres === l.apres && v.decision ? { ...l, decision: v.decision, autre: v.autre } : { ...l, decision: 'attente' };
  });
  const rg = regle === 'fixe' ? 'fixe' : 'creneau', pr = Math.min(100, Math.max(30, Number(presents) || 80));
  const m = mesure && Number.isFinite(+mesure.avant) && Number.isFinite(+mesure.apres) ? JSON.stringify({ avant: +mesure.avant | 0, apres: +mesure.apres | 0 }) : null;
  db.prepare(`INSERT INTO salles_attribution (simulation_id, regle, presents, lignes, mesure, statut, calcule_par, calcule_le)
    VALUES (?,?,?,?,?, 'brouillon', ?, datetime('now'))
    ON CONFLICT(simulation_id) DO UPDATE SET regle = excluded.regle, presents = excluded.presents, lignes = excluded.lignes, mesure = excluded.mesure,
      statut = 'brouillon', calcule_par = excluded.calcule_par, calcule_le = excluded.calcule_le`).run(simId, rg, pr, JSON.stringify(L), m, qui);
  journal(simId, qui, `proposition calculée (${rg === 'fixe' ? 'même salle tout le quadrimestre' : 'créneau par créneau'}, ${pr} % de présents) : ${L.length} cours dont la salle change`);
  return attributionDe(simId);
}

/** Les décisions : { cle: 'ok' | 'non' | 'attente' | { autre: '<salle>' } }. */
export function decider(simId, decisions, qui) {
  const a = lire(simId);
  if (!a) { const e = new Error('Aucune proposition à décider : calculez-la d’abord.'); e.status = 404; throw e; }
  if (a.statut === 'valide') { const e = new Error('L’attribution est validée : rouvrez-la (avec un motif) pour changer une décision.'); e.status = 409; throw e; }
  const L = lignesDe(a); const par = new Map(L.map(l => [l.cle, l]));
  let n = 0;
  for (const [cle, d] of Object.entries(decisions || {})) {
    const l = par.get(cle); if (!l) continue;
    if (d && typeof d === 'object' && d.autre) {
      // Choisir sa salle d'aujourd'hui, c'est la garder ; choisir la salle proposée, c'est accepter.
      if (d.autre === l.avant) { l.decision = 'non'; delete l.autre; } else if (d.autre === l.apres) { l.decision = 'ok'; delete l.autre; }
      else { l.decision = 'autre'; l.autre = court(d.autre, 60); }
      n++;
    }
    else if (['ok', 'non', 'attente'].includes(d)) { l.decision = d; delete l.autre; n++; }
  }
  db.prepare('UPDATE salles_attribution SET lignes = ? WHERE simulation_id = ?').run(JSON.stringify(L), simId);
  const b = bilan(L);
  if (n) journal(simId, qui, `${n} décision${n > 1 ? 's' : ''} posée${n > 1 ? 's' : ''} — ${b.acceptes} acceptées, ${b.gardes} gardées comme avant, ${b.attente} sans décision`);
  return attributionDe(simId);
}

export function valider(simId, mot, qui) {
  const a = lire(simId);
  if (!a) { const e = new Error('Aucune proposition à valider.'); e.status = 404; throw e; }
  if (a.statut === 'valide') { const e = new Error('Déjà validée.'); e.status = 409; throw e; }
  const L = lignesDe(a); const b = bilan(L);
  if (!b.acceptes) { const e = new Error('Aucun changement accepté : il n’y a rien à valider.'); e.status = 409; throw e; }
  db.prepare("UPDATE salles_attribution SET statut = 'valide', valide_par = ?, valide_le = datetime('now'), mot = ? WHERE simulation_id = ?").run(qui, court(mot, 1000) || null, simId);
  journal(simId, qui, `répartition validée : ${b.acceptes} changements, ${b.gardes + b.attente} cours gardent leur salle${mot ? ` — « ${court(mot, 300)} »` : ''}`);
  return attributionDe(simId);
}

export function rouvrir(simId, motif, qui) {
  const a = lire(simId);
  if (a?.statut !== 'valide') { const e = new Error('Elle n’est pas validée.'); e.status = 409; throw e; }
  if (!String(motif || '').trim()) { const e = new Error('Dites pourquoi vous la rouvrez : le motif reste au journal.'); e.status = 400; throw e; }
  db.prepare("UPDATE salles_attribution SET statut = 'brouillon', valide_par = NULL, valide_le = NULL WHERE simulation_id = ?").run(simId);
  journal(simId, qui, `validation retirée — « ${court(motif, 300)} »`);
  return attributionDe(simId);
}

export function repondre(simId, id, texte, qui) {
  const c = db.prepare('SELECT * FROM salles_commentaire WHERE id = ? AND simulation_id = ?').get(id, simId);
  if (!c) { const e = new Error('Commentaire introuvable.'); e.status = 404; throw e; }
  if (!String(texte || '').trim()) { const e = new Error('Écrivez la réponse.'); e.status = 400; throw e; }
  db.prepare("UPDATE salles_commentaire SET reponse = ?, repondu_par = ?, repondu_le = datetime('now') WHERE id = ?").run(court(texte, 2000), qui, id);
  journal(simId, qui, `réponse au commentaire de la HELB sur « ${c.cours || c.cle} »`);
  return attributionDe(simId);
}

/* ─── La porte de la HELB ─── */

/** Ce que voit la HELB : les lignes dont la salle change (pas celles gardées comme avant), leurs commentaires. */
export function pourLaHelb(simId) {
  const a = lire(simId);
  if (!a) return null;
  // Validée, seuls les changements acceptés comptent : un cours resté sans décision garde sa salle.
  const L = lignesDe(a).filter(l => a.statut === 'valide' ? l.decision === 'ok' || l.decision === 'autre' : l.decision !== 'non');
  const C = db.prepare('SELECT cle, auteur, texte, cree_le, reponse, repondu_le FROM salles_commentaire WHERE simulation_id = ? ORDER BY id').all(simId);
  return { statut: a.statut, valide_le: a.valide_le, calcule_le: a.calcule_le,
    lignes: L.map(l => ({ cle: l.cle, j: l.j, b: l.b, cours: l.cours, form: l.form, eff: l.eff, avant: l.avant,
      apres: l.decision === 'autre' ? l.autre : l.apres, pourquoi: l.pourquoi, decision: l.decision })),
    commentaires: C };
}

export function commenterDepuisLeLien(simId, { cle, texte, auteur }, ip) {
  const a = lire(simId);
  if (!a) { const e = new Error('Aucune proposition à commenter.'); e.status = 404; throw e; }
  const l = lignesDe(a).find(x => x.cle === cle);
  if (!l) { const e = new Error('Ce cours n’est plus dans la proposition.'); e.status = 404; throw e; }
  const t = String(texte || '').trim();
  if (!t) { const e = new Error('Écrivez le commentaire.'); e.status = 400; throw e; }
  const recents = db.prepare("SELECT COUNT(*) n FROM salles_commentaire WHERE ip = ? AND cree_le > datetime('now', '-1 hour')").get(ip).n;
  if (recents >= 60) { const e = new Error('Trop de commentaires en une heure. Réessayez plus tard.'); e.status = 429; throw e; }
  db.prepare('INSERT INTO salles_commentaire (simulation_id, cle, cours, auteur, texte, ip) VALUES (?,?,?,?,?,?)')
    .run(simId, cle, l.cours, court(auteur, 80) || null, court(t, 2000), ip);
  journal(simId, `${court(auteur, 80) || 'HELB'} (par le lien)`, `commentaire sur « ${l.cours} » (${JOURS[l.j] || ''})`);
  return pourLaHelb(simId);
}

/* ─── Le fichier pour Hyperplanning ─── */

const hm = m => m == null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Des semaines → la forme d'Hyperplanning « [37..40, 42] ». */
export function periodeDe(ws) {
  const s = [...new Set(ws)].sort((a, b) => a - b), o = [];
  for (let i = 0; i < s.length; i++) { let k = i; while (k + 1 < s.length && s[k + 1] === s[k] + 1) k++; o.push(k > i ? `${s[i]}..${s[k]}` : `${s[i]}`); i = k; }
  return `[${o.join(', ')}]`;
}

/** Les lignes du fichier : une par ligne d'export et par nouvelle salle, avec ses seules semaines qui changent. */
export async function lignesHyperplanning(simId) {
  const a = lire(simId);
  const s = db.prepare('SELECT fichier_export FROM salles_simulation WHERE id = ?').get(simId);
  if (!a || !s?.fichier_export) return { lignes: [], avertissements: ['Aucun export d’origine gardé : composez la simulation de nouveau.'] };
  const rows = await lireExport(s.fichier_export);
  const groupes = new Map(), parSemaine = new Map(), avert = [];
  for (const l of lignesDe(a)) {
    if (l.decision !== 'ok' && l.decision !== 'autre') continue;
    for (const [w, avant, apresP, ri] of l.sem) {
      const apres = l.decision === 'autre' ? l.autre : apresP;
      if (ri == null || !rows[ri] || !apres || apres === avant) continue;
      const k = `${ri}|${apres}|${avant}`;
      (groupes.get(k) || groupes.set(k, { ri, apres, avant, ws: [] }).get(k)).ws.push(w);
      const kw = `${ri}|${w}`, deja = parSemaine.get(kw);
      if (deja && deja !== apres) avert.push(`${rows[ri].mat} (${rows[ri].jour}, semaine ${w}) : deux salles proposées selon l’heure (${deja}, ${apres}) — à trancher dans Hyperplanning.`);
      parSemaine.set(kw, apres);
    }
  }
  const lignes = [...groupes.values()].sort((x, y) => x.ri - y.ri || x.ws[0] - y.ws[0]).map(g => {
    const r = rows[g.ri];
    return { PERIODE: periodeDe(g.ws), JOUR: r.jour.charAt(0).toUpperCase() + r.jour.slice(1), HDEBUT: hm(r.h1), HFIN: hm(r.h2),
      LIBELLE_MAT: r.mat, NOM_DIP: r.dip, ANCIENNE: g.avant, NOM_SAL: g.apres };
  });
  return { lignes, avertissements: [...new Set(avert)] };
}

export async function classeurHyperplanning(simId) {
  const { lignes, avertissements } = await lignesHyperplanning(simId);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Salles à changer');
  ws.columns = [['PERIODE', 16], ['JOUR', 11], ['HDEBUT', 9], ['HFIN', 9], ['LIBELLE_MAT', 44], ['NOM_DIP', 28], ['Ancienne salle', 26], ['NOM_SAL', 26]]
    .map(([h, w]) => ({ header: h, width: w }));
  lignes.forEach(l => ws.addRow([l.PERIODE, l.JOUR, l.HDEBUT, l.HFIN, l.LIBELLE_MAT, l.NOM_DIP, l.ANCIENNE, l.NOM_SAL]));
  ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
  if (avertissements.length) { const w2 = wb.addWorksheet('À vérifier'); w2.columns = [{ header: 'À vérifier', width: 120 }]; avertissements.forEach(t => w2.addRow([t])); }
  return wb.xlsx.writeBuffer();
}
