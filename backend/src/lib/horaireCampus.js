// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'HORAIRE DES LOCAUX DU CAMPUS — les changements posés sur l'export Hyperplanning d'une simulation.
 *
 * Hyperplanning reste la source : on n'écrit jamais dans l'export gardé. Chaque changement est une ligne (`salles_changement`)
 * qui dit, pour une ligne de l'export (`ri`) et des semaines, la nouvelle salle, le nouveau jour ou les nouvelles heures ; ou une
 * séance retirée ; ou une réservation ponctuelle (sans ligne d'export). `appliquerChangements` les pose dans l'ordre sur les lignes
 * lues de l'export, et la simulation se recompose dessus : le simulateur, l'attribution, les statistiques et le plan lisent l'horaire
 * modifié. Le fichier pour Hyperplanning reprend les changements actifs.
 *
 * Qui : direction et secrétariat dans Lucie ; l'ASBL (Vanessa) par un lien secret EN ÉCRITURE, toujours protégé par un code.
 * Valider gèle le lot (direction, secrétariat ou le lien en écriture) ; rouvrir demande un motif. Un changement retiré reste au
 * registre (`retire_le`), le journal est en ajout seul.
 */
import db from '../db/index.js';

export const JOURS_NOMS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const NATURES = new Set(['modifier', 'supprimer', 'ponctuelle']);

export function migrerHoraireCampus() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_changement (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      simulation_id INTEGER NOT NULL,
      nature TEXT NOT NULL,
      ri INTEGER,
      semaines TEXT,
      avant TEXT,
      apres TEXT,
      motif TEXT,
      par TEXT, par_lien INTEGER NOT NULL DEFAULT 0,
      le TEXT DEFAULT (datetime('now')),
      retire_le TEXT, retire_par TEXT);
    CREATE INDEX IF NOT EXISTS salles_changement_sim ON salles_changement(simulation_id);
    CREATE TABLE IF NOT EXISTS salles_horaire_etat (
      simulation_id INTEGER PRIMARY KEY,
      etat TEXT NOT NULL DEFAULT 'brouillon',
      valide_par TEXT, valide_le TEXT);
    CREATE TABLE IF NOT EXISTS salles_horaire_journal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      simulation_id INTEGER NOT NULL,
      geste TEXT NOT NULL, detail TEXT, par TEXT,
      le TEXT DEFAULT (datetime('now')));
    CREATE TRIGGER IF NOT EXISTS salles_horaire_journal_fige_u BEFORE UPDATE ON salles_horaire_journal
      BEGIN SELECT RAISE(ABORT, 'Le journal de l''horaire du campus ne se modifie pas.'); END;
    CREATE TRIGGER IF NOT EXISTS salles_horaire_journal_fige_d BEFORE DELETE ON salles_horaire_journal
      BEGIN SELECT RAISE(ABORT, 'Le journal de l''horaire du campus ne s''efface pas.'); END;
  `);
  // Le lien en écriture de l'ASBL : un second lien à côté de celui, en lecture, de la HELB.
  if (!db.prepare('PRAGMA table_info(salles_lien)').all().some(c => c.name === 'droit'))
    db.exec("ALTER TABLE salles_lien ADD COLUMN droit TEXT NOT NULL DEFAULT 'lecture'");
}

const semainesDe = p => { const o = []; String(p).replace(/[[\]]/g, '').split(',').forEach(t => { if (!t.trim()) return; const m = t.split('..').map(Number); for (let w = m[0]; w <= (m[1] || m[0]); w++) if (Number.isFinite(w)) o.push(w); }); return o; };
/** Les semaines en notation d'Hyperplanning : [3, 4, 5, 9] → « [3..5, 9] ». */
export function periode(ws) {
  const s = [...new Set(ws)].sort((a, b) => a - b), o = [];
  for (let i = 0; i < s.length; i++) { let k = i; while (k + 1 < s.length && s[k + 1] === s[k] + 1) k++; o.push(k > i ? `${s[i]}..${s[k]}` : `${s[i]}`); i = k; }
  return `[${o.join(', ')}]`;
}
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const lireJ = (t, d = null) => { if (t == null || t === '') return d; try { return JSON.parse(t); } catch { return d; } };

/** Les changements actifs d'une simulation, dans l'ordre où ils ont été posés. */
export function changementsActifs(simId) {
  try {
    return db.prepare('SELECT * FROM salles_changement WHERE simulation_id = ? AND retire_le IS NULL ORDER BY id').all(simId)
      .map(c => ({ ...c, semaines: lireJ(c.semaines), avant: lireJ(c.avant, {}), apres: lireJ(c.apres, {}) }));
  } catch { return []; }
}

/**
 * Pose les changements sur les lignes lues de l'export. Rend des MORCEAUX : chacun garde la ligne d'export dont il vient (`ri`, null
 * pour une réservation ponctuelle), ses semaines (`ws`) et, s'il vient d'un changement, son numéro (`chg`). Fonction pure.
 * Un changement porte sur TOUS les morceaux de sa ligne dans ses semaines : deux changements successifs se composent.
 */
export function appliquerChangements(rows, changements = []) {
  let pieces = rows.map((r, i) => ({ ...r, ri: i, ws: semainesDe(r.per) }));
  for (const ch of changements) {
    if (ch.nature === 'ponctuelle') {
      const a = ch.apres || {};
      if (!a.sal || !a.jour || a.h1 == null || a.h2 == null || !ch.semaines?.length) continue;
      pieces.push({ debut: null, per: periode(ch.semaines), jour: a.jour, h1: a.h1, h2: a.h2, mat: a.mat || 'Réservation', dip: a.dip || '',
        sal: a.sal, ri: null, ws: [...ch.semaines], chg: ch.id, ponctuelle: true });
      continue;
    }
    const W = ch.semaines?.length ? new Set(ch.semaines) : null;
    const out = [];
    for (const p of pieces) {
      if (p.ri !== ch.ri || p.ri == null) { out.push(p); continue; }
      const pris = p.ws.filter(w => !W || W.has(w));
      if (!pris.length) { out.push(p); continue; }
      const reste = W ? p.ws.filter(w => !W.has(w)) : [];
      if (reste.length) out.push({ ...p, ws: reste, per: periode(reste) });
      if (ch.nature !== 'supprimer') out.push({ ...p, ...champs(ch.apres), ws: pris, per: periode(pris), chg: ch.id });
    }
    pieces = out;
  }
  return pieces;
}
// Seuls les champs qu'un changement peut toucher, et seulement ceux qu'il porte.
const champs = a => Object.fromEntries(['sal', 'jour', 'h1', 'h2', 'mat', 'dip'].filter(k => a && a[k] != null && a[k] !== '').map(k => [k, a[k]]));

export function etatHoraire(simId) {
  return db.prepare('SELECT etat, valide_par, valide_le FROM salles_horaire_etat WHERE simulation_id = ?').get(simId) || { etat: 'brouillon' };
}
const journal = (simId, geste, detail, par) =>
  db.prepare('INSERT INTO salles_horaire_journal (simulation_id, geste, detail, par) VALUES (?,?,?,?)').run(simId, geste, detail || null, par || null);
const gele = simId => { if (etatHoraire(simId).etat === 'valide') { const e = new Error('L’horaire est validé : rouvrez-le (avec un motif) pour le modifier.'); e.status = 409; throw e; } };
const refus = m => { const e = new Error(m); e.status = 400; return e; };

/** Une heure « 10:15 », « 10h15 » ou un nombre de minutes → minutes. */
const enMinutes = v => {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  const m = /^(\d{1,2})[:hH](\d{2})?$/.exec(String(v || '').trim());
  return m ? +m[1] * 60 + +(m[2] || 0) : null;
};

/**
 * Enregistre un changement. `pieces` = l'horaire tel qu'il est (morceaux d'`appliquerChangements`), pour dire ce qu'il y avait avant.
 * corps : { nature, ri, semaines, salle, jour (0-5), debut, fin, intitule, formation, motif }.
 */
export function poserChangement(simId, corps, pieces, { par, lien = false }) {
  gele(simId);
  const nature = String(corps?.nature || 'modifier');
  if (!NATURES.has(nature)) throw refus('Nature de changement inconnue.');
  const semaines = Array.isArray(corps?.semaines) ? [...new Set(corps.semaines.map(Number).filter(Number.isFinite))].sort((a, b) => a - b) : null;
  const jour = corps?.jour != null && corps.jour !== '' ? JOURS_NOMS[Number(corps.jour)] : null;
  if (corps?.jour != null && corps.jour !== '' && !jour) throw refus('Jour inconnu.');
  const h1 = corps?.debut != null && corps.debut !== '' ? enMinutes(corps.debut) : null;
  const h2 = corps?.fin != null && corps.fin !== '' ? enMinutes(corps.fin) : null;
  if ((corps?.debut && h1 == null) || (corps?.fin && h2 == null)) throw refus('Heure illisible : écrivez par exemple 10:15.');
  const sal = String(corps?.salle || '').trim();
  const motif = String(corps?.motif || '').trim().slice(0, 500) || null;

  if (nature === 'ponctuelle') {
    const mat = String(corps?.intitule || '').trim().slice(0, 120);
    if (!mat) throw refus('Dites ce qui occupe la salle (par exemple « Conseil des études »).');
    if (!sal || !jour || h1 == null || h2 == null) throw refus('Une réservation demande une salle, un jour, une heure de début et de fin.');
    if (h2 <= h1) throw refus('L’heure de fin vient avant celle du début.');
    if (!semaines?.length) throw refus('Choisissez au moins une semaine.');
    const apres = { sal, jour, h1, h2, mat, dip: String(corps?.formation || '').trim().slice(0, 80) };
    const id = db.prepare('INSERT INTO salles_changement (simulation_id, nature, ri, semaines, avant, apres, motif, par, par_lien) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(simId, nature, null, JSON.stringify(semaines), null, JSON.stringify(apres), motif, par, lien ? 1 : 0).lastInsertRowid;
    journal(simId, 'reservation', `${mat} · ${sal} · ${jour} ${hm(h1)}-${hm(h2)} · semaines ${periode(semaines)}`, par);
    return id;
  }

  const ri = Number(corps?.ri);
  const miens = pieces.filter(p => p.ri === ri);
  if (!Number.isInteger(ri) || !miens.length) throw refus('Cette séance n’existe pas dans l’export.');
  const toutes = [...new Set(miens.flatMap(p => p.ws))];
  const W = semaines?.length ? semaines.filter(w => toutes.includes(w)) : toutes;
  if (!W.length) throw refus('Aucune des semaines choisies ne porte cette séance.');
  // L'avant : le morceau qui porte la première semaine visée (deux changements se suivent : l'avant est l'état du moment).
  const ref = miens.find(p => p.ws.includes(W[0])) || miens[0];
  const avant = { sal: ref.sal, jour: ref.jour, h1: ref.h1, h2: ref.h2, mat: ref.mat, dip: ref.dip };
  let apres = {};
  if (nature === 'modifier') {
    if (sal && sal !== ref.sal) apres.sal = sal;
    if (jour && jour !== ref.jour) apres.jour = jour;
    if (h1 != null && h1 !== ref.h1) apres.h1 = h1;
    if (h2 != null && h2 !== ref.h2) apres.h2 = h2;
    const a1 = apres.h1 ?? ref.h1, a2 = apres.h2 ?? ref.h2;
    if (a2 <= a1) throw refus('L’heure de fin vient avant celle du début.');
    if (!Object.keys(apres).length) throw refus('Rien ne change : choisissez une autre salle, un autre jour ou d’autres heures.');
  }
  const id = db.prepare('INSERT INTO salles_changement (simulation_id, nature, ri, semaines, avant, apres, motif, par, par_lien) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(simId, nature, ri, JSON.stringify(W.length === toutes.length && !semaines?.length ? null : W), JSON.stringify(avant), JSON.stringify(apres), motif, par, lien ? 1 : 0).lastInsertRowid;
  journal(simId, nature === 'supprimer' ? 'retrait_seance' : 'changement',
    `${ref.mat} (${ref.dip}) · semaines ${periode(W)}${nature === 'supprimer' ? ' · séance retirée' : ` · ${Object.entries(apres).map(([k, v]) => `${k} → ${k.startsWith('h') ? hm(v) : v}`).join(', ')}`}`, par);
  return id;
}

export function retirerChangement(simId, cid, { par, motif }) {
  gele(simId);
  const c = db.prepare('SELECT * FROM salles_changement WHERE id = ? AND simulation_id = ? AND retire_le IS NULL').get(cid, simId);
  if (!c) { const e = new Error('Changement introuvable.'); e.status = 404; throw e; }
  db.prepare("UPDATE salles_changement SET retire_le = datetime('now'), retire_par = ? WHERE id = ?").run(par, cid);
  journal(simId, 'retrait', `changement n° ${cid}${motif ? ` · ${String(motif).slice(0, 300)}` : ''}`, par);
}

export function validerHoraire(simId, { par }) {
  gele(simId);
  if (!changementsActifs(simId).length) throw refus('Aucun changement à valider.');
  db.prepare(`INSERT INTO salles_horaire_etat (simulation_id, etat, valide_par, valide_le) VALUES (?, 'valide', ?, datetime('now'))
    ON CONFLICT(simulation_id) DO UPDATE SET etat = 'valide', valide_par = excluded.valide_par, valide_le = excluded.valide_le`).run(simId, par);
  journal(simId, 'validation', `${changementsActifs(simId).length} changements`, par);
}
export function rouvrirHoraire(simId, { par, motif }) {
  const m = String(motif || '').trim();
  if (m.length < 3) throw refus('Rouvrir demande un motif.');
  if (etatHoraire(simId).etat !== 'valide') throw refus('L’horaire n’est pas validé.');
  db.prepare("UPDATE salles_horaire_etat SET etat = 'brouillon' WHERE simulation_id = ?").run(simId);
  journal(simId, 'reouverture', m.slice(0, 500), par);
}

/** Ce que l'écran lit : les morceaux (compacts), les salles, les changements, l'état et le journal. */
export function horaireServi(simId, pieces, { salles, physiques }) {
  const lignes = pieces.map((p, k) => {
    const s = physiques(String(p.sal || ''));
    if (!s.length || !p.ws?.length || p.h1 == null || p.h2 == null) return null;
    const j = JOURS_NOMS.indexOf(String(p.jour).toLowerCase());
    if (j < 0) return null;
    return { k, ri: p.ri, chg: p.chg || null, p: p.ponctuelle ? 1 : 0, j, h1: p.h1, h2: p.h2, mat: p.mat, dip: p.dip, sal: s, ws: p.ws };
  }).filter(Boolean);
  const ch = db.prepare('SELECT * FROM salles_changement WHERE simulation_id = ? ORDER BY id DESC').all(simId)
    .map(c => ({ ...c, semaines: lireJ(c.semaines), avant: lireJ(c.avant), apres: lireJ(c.apres, {}) }));
  const nomsSalles = [...new Set(lignes.flatMap(l => l.sal))];
  return {
    lignes,
    salles: nomsSalles.map(n => ({ nom: n, places: salles(n) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true })),
    changements: ch,
    etat: etatHoraire(simId),
    journal: db.prepare('SELECT geste, detail, par, le FROM salles_horaire_journal WHERE simulation_id = ? ORDER BY id DESC LIMIT 40').all(simId),
  };
}

/** Le fichier pour Hyperplanning : une ligne par changement actif, avec ce qu'il y avait avant. */
export async function classeurChangements(simId, nom) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(etatHoraire(simId).etat === 'valide' ? 'Changements validés' : 'Changements (brouillon)');
  ws.columns = [['Nature', 22], ['PERIODE', 16], ['JOUR', 11], ['HDEBUT', 9], ['HFIN', 9], ['LIBELLE_MAT', 44], ['NOM_DIP', 28], ['NOM_SAL', 26],
    ['Avant : jour', 11], ['Avant : heures', 14], ['Avant : salle', 26], ['Motif', 40], ['Posé par', 24]].map(([h, w]) => ({ header: h, width: w }));
  const maj = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
  for (const c of changementsActifs(simId)) {
    const a = c.avant || {}, b = { ...a, ...c.apres };
    const nat = c.nature === 'ponctuelle' ? 'Réservation à créer' : c.nature === 'supprimer' ? 'Séance à retirer'
      : [c.apres.sal && 'salle', (c.apres.jour || c.apres.h1 != null || c.apres.h2 != null) && 'horaire'].filter(Boolean).join(' et ') + ' à changer';
    ws.addRow([maj(nat), c.semaines?.length ? periode(c.semaines) : 'toutes ses semaines', maj(b.jour), b.h1 != null ? hm(b.h1) : '', b.h2 != null ? hm(b.h2) : '',
      b.mat || '', b.dip || '', c.nature === 'supprimer' ? '' : (b.sal || ''),
      c.nature === 'ponctuelle' ? '' : maj(a.jour), c.nature === 'ponctuelle' ? '' : `${hm(a.h1)}-${hm(a.h2)}`, c.nature === 'ponctuelle' ? '' : a.sal, c.motif || '', c.par || '']);
  }
  ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
  if (nom) wb.title = nom;
  return wb.xlsx.writeBuffer();
}
