// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA SESSION DE JANVIER SE RETOUCHE ET SE VALIDE. Lucie propose ; une retouche FIXE les locaux d'une activité (un ou
 * plusieurs, avec le nombre d'étudiants dans chacun) et Lucie replace les autres autour d'elle. Validée, la session est gelée ; la
 * rouvrir demande un motif. Chaque geste entre au journal, en ajout seul.
 *
 * Une retouche se reconnaît à l'activité (date, heure de début, intitulé), pas au rang de sa ligne : un horaire redéposé garde ses
 * retouches pour les activités qui n'ont pas bougé.
 */
import db from '../db/index.js';

export function migrerRetouchesJanvier() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_examens_retouche (
      simulation_id INTEGER NOT NULL,
      cle TEXT NOT NULL,
      locaux TEXT NOT NULL,
      par TEXT, le TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (simulation_id, cle));
    CREATE TABLE IF NOT EXISTS salles_examens_etat (
      simulation_id INTEGER PRIMARY KEY,
      statut TEXT NOT NULL DEFAULT 'brouillon',
      valide_par TEXT, valide_le TEXT);
    CREATE TABLE IF NOT EXISTS salles_examens_journal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      simulation_id INTEGER NOT NULL,
      le TEXT DEFAULT (datetime('now')), qui TEXT, quoi TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS salles_examens_journal_fige BEFORE UPDATE ON salles_examens_journal
      BEGIN SELECT RAISE(ABORT, 'Le journal de la session de janvier ne se modifie pas.'); END;
    CREATE TRIGGER IF NOT EXISTS salles_examens_journal_garde BEFORE DELETE ON salles_examens_journal
      BEGIN SELECT RAISE(ABORT, 'Le journal de la session de janvier ne s’efface pas.'); END;
  `);
}

export const cleActivite = l => `${l.date}|${l.h1}|${String(l.intitule || '').trim()}`;
const erreur = (status, m) => { const e = new Error(m); e.status = status; return e; };
const journal = (id, qui, quoi) => db.prepare('INSERT INTO salles_examens_journal (simulation_id, qui, quoi) VALUES (?,?,?)').run(id, qui, quoi);
const etat = id => db.prepare('SELECT statut, valide_par, valide_le FROM salles_examens_etat WHERE simulation_id = ?').get(id) || { statut: 'brouillon' };
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;

/** Ce que l'écran lit : retouches (par clé), statut, journal. */
export function retouchesJanvier(id) {
  return {
    retouches: Object.fromEntries(db.prepare('SELECT cle, locaux, par, le FROM salles_examens_retouche WHERE simulation_id = ?').all(id)
      .map(r => [r.cle, { locaux: JSON.parse(r.locaux), par: r.par, le: r.le }])),
    ...etat(id),
    journal: db.prepare('SELECT le, qui, quoi FROM salles_examens_journal WHERE simulation_id = ? ORDER BY id DESC LIMIT 200').all(id),
  };
}

/** Fixer (ou rendre à Lucie, `locaux` vide) les locaux d'une activité. */
export function retoucher(id, { cle, locaux }, qui) {
  if (etat(id).statut === 'valide') throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  const s = db.prepare('SELECT examens FROM salles_simulation WHERE id = ?').get(id);
  if (!s?.examens) throw erreur(404, 'Aucun horaire des examens déposé sur cette simulation.');
  const x = JSON.parse(s.examens);
  // Les écrits déplacés (déplacement accepté) portent leur nouvelle date et heure à l'écran : leur clé se lit après le déplacement.
  try {
    const acc = new Map(db.prepare("SELECT cle, date, h1, h2 FROM salles_examens_deplacement WHERE simulation_id = ? AND statut = 'accepte'").all(id).map(d => [d.cle, d]));
    for (const y of x.lignes) { const d = acc.get(cleActivite(y)); if (d) Object.assign(y, { date: d.date, h1: d.h1, h2: d.h2 }); }
  } catch { /* table pas encore là */ }
  const l = x.lignes.find(y => cleActivite(y) === cle);
  if (!l) throw erreur(404, 'Activité introuvable dans l’horaire déposé.');
  const quoi = `${l.date} ${heure(l.h1)} · ${l.section} ${l.annee || ''} · ${String(l.intitule).slice(0, 80)}`;
  if (!locaux || !locaux.length) {
    const n = db.prepare('DELETE FROM salles_examens_retouche WHERE simulation_id = ? AND cle = ?').run(id, cle).changes;
    if (n) journal(id, qui, `${quoi} : rendu à la proposition de Lucie`);
    return retouchesJanvier(id);
  }
  const connus = new Set(Object.keys(x.places || {}));
  const net = [];
  for (const [nom, n] of locaux.slice(0, 5)) {
    const local = String(nom || '').trim();
    if (!local) continue;
    if (!connus.has(local)) throw erreur(400, `« ${local} » n’est pas dans la feuille des places de l’horaire.`);
    if (net.some(([y]) => y === local)) throw erreur(400, `« ${local} » est nommé deux fois.`);
    const v = n === '' || n == null ? null : Math.round(Number(n));
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 2000)) throw erreur(400, 'Nombre d’étudiants invalide.');
    net.push([local, v]);
  }
  if (!net.length) throw erreur(400, 'Choisissez au moins un local.');
  db.prepare(`INSERT INTO salles_examens_retouche (simulation_id, cle, locaux, par, le) VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(simulation_id, cle) DO UPDATE SET locaux = excluded.locaux, par = excluded.par, le = excluded.le`).run(id, cle, JSON.stringify(net), qui);
  journal(id, qui, `${quoi} : ${net.map(([a, b]) => (b != null ? `${a} (${b})` : a)).join(', ')}`);
  return retouchesJanvier(id);
}

export function validerJanvier(id, qui) {
  if (etat(id).statut === 'valide') throw erreur(409, 'Elle est déjà validée.');
  db.prepare(`INSERT INTO salles_examens_etat (simulation_id, statut, valide_par, valide_le) VALUES (?, 'valide', ?, datetime('now'))
    ON CONFLICT(simulation_id) DO UPDATE SET statut = 'valide', valide_par = excluded.valide_par, valide_le = excluded.valide_le`).run(id, qui);
  journal(id, qui, 'session de janvier validée');
  return retouchesJanvier(id);
}

export function rouvrirJanvier(id, motif, qui) {
  if (etat(id).statut !== 'valide') throw erreur(409, 'Elle n’est pas validée.');
  if (!String(motif || '').trim()) throw erreur(400, 'Dites pourquoi vous la rouvrez : le motif reste au journal.');
  db.prepare("UPDATE salles_examens_etat SET statut = 'brouillon', valide_par = NULL, valide_le = NULL WHERE simulation_id = ?").run(id);
  journal(id, qui, `validation retirée — « ${String(motif).slice(0, 300)} »`);
  return retouchesJanvier(id);
}

/** VIDER L'HORAIRE DES EXAMENS (Charles, 14/12/2026 : « un bouton pour vider l'horaire des examens ») : le fichier, ses lignes et les
 *  retouches qui s'y rapportaient s'en vont ; le journal le garde. Refusé sur une session validée : la rouvrir d'abord. */
export function viderJanvier(id, qui) {
  if (etat(id).statut === 'valide') throw erreur(409, 'La session de janvier est validée : rouvrez-la avant de vider son horaire.');
  const n = db.transaction(() => {
    const r = db.prepare('DELETE FROM salles_examens_retouche WHERE simulation_id = ?').run(id).changes;
    db.prepare('UPDATE salles_simulation SET fichier_examens = NULL, examens = NULL WHERE id = ?').run(id);
    journal(id, qui, `Horaire des examens vidé${r ? ` (${r} retouche${r > 1 ? 's' : ''} retirée${r > 1 ? 's' : ''})` : ''}`);
    return r;
  })();
  return { ok: true, retouches_retirees: n };
}

