// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'ÉTALEMENT DES FRAIS D'UN ÉTUDIANT.
 *
 * Un plan porte un MONTANT étalé (ce qui restait dû quand on l'a posé) et ses échéances (date, montant ; leur somme = le
 * montant). Il garde ce qui était DÉJÀ VERSÉ à sa pose : tout versement encodé ensuite — au guichet ou rattaché par les
 * extraits de compte — s'impute sur les échéances, dans l'ordre. Une échéance est donc payée quand le cumul versé depuis
 * la pose atteint le cumul des échéances jusqu'à elle : rien n'est coché à la main, rien ne se déclare.
 * Un plan ne s'efface pas : il s'annule avec un motif (ou se remplace, ce qui annule l'ancien). Un seul plan actif par
 * étudiant et par année.
 */
import db from '../db/index.js';

const arrondi = n => Math.round((Number(n) || 0) * 100) / 100;
const jourDe = d => (/^\d{4}-\d{2}-\d{2}/.test(String(d || '')) ? String(d).slice(0, 10) : null);
const aujourdHui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });

export function migrerEtalement(dbx = db) {
  dbx.exec(`
    CREATE TABLE IF NOT EXISTS frais_etalement (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      etudiant_id    INTEGER NOT NULL,
      annee_scolaire TEXT NOT NULL,
      montant        REAL NOT NULL,          -- ce qui est étalé
      deja_verse     REAL NOT NULL DEFAULT 0, -- versé pour l'année au moment de la pose
      motif          TEXT,
      accorde_le     TEXT DEFAULT (datetime('now')),
      accorde_par    TEXT,
      annule_le      TEXT,
      annule_par     TEXT,
      annule_motif   TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_frais_etalement ON frais_etalement(etudiant_id, annee_scolaire);
    CREATE TABLE IF NOT EXISTS frais_echeance (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      etalement_id  INTEGER NOT NULL REFERENCES frais_etalement(id),
      rang          INTEGER NOT NULL,
      date_echeance TEXT NOT NULL,
      montant       REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_frais_echeance ON frais_echeance(etalement_id, rang);
  `);
}

/** Le plan actif d'un étudiant pour l'année, ses échéances et leur état, d'après ce qui est versé (`verse`, total de l'année). */
export function etalementDe(etudId, annee, verse) {
  let p;
  try {
    p = db.prepare(`SELECT * FROM frais_etalement WHERE etudiant_id = ? AND annee_scolaire = ? AND annule_le IS NULL
      ORDER BY id DESC LIMIT 1`).get(etudId, annee);
  } catch { return null; }
  if (!p) return null;
  const lignes = db.prepare('SELECT rang, date_echeance, montant FROM frais_echeance WHERE etalement_id = ? ORDER BY rang').all(p.id);
  const surLePlan = Math.max(0, arrondi((Number(verse) || 0) - (Number(p.deja_verse) || 0)));
  const auj = aujourdHui();
  let cumul = 0;
  const echeances = lignes.map(l => {
    const avant = cumul; cumul = arrondi(cumul + Number(l.montant));
    const paye = arrondi(Math.min(Number(l.montant), Math.max(0, surLePlan - avant)));
    const payee = paye >= Number(l.montant) - 0.005;
    return { rang: l.rang, date: l.date_echeance, montant: arrondi(l.montant), paye, reste: arrondi(Number(l.montant) - paye),
      payee, en_retard: !payee && l.date_echeance < auj };
  });
  const prochaine = echeances.find(e => !e.payee) || null;
  return { id: p.id, montant: arrondi(p.montant), deja_verse: arrondi(p.deja_verse), motif: p.motif,
    accorde_le: p.accorde_le, accorde_par: p.accorde_par, verse_sur_plan: surLePlan,
    echeances, prochaine, en_retard: echeances.filter(e => e.en_retard).length,
    solde_plan: arrondi(Math.max(0, Number(p.montant) - surLePlan)) };
}

/** Une proposition : `n` échéances égales (le reste des cents sur la dernière), la première à `premiere`, puis de mois en mois. */
export function proposerEcheances(montant, n, premiere) {
  const nb = Math.max(1, Math.min(12, Math.round(Number(n) || 1)));
  const total = Math.round((Number(montant) || 0) * 100);
  const part = Math.floor(total / nb);
  const d0 = jourDe(premiere) || aujourdHui();
  const [a, m, j] = d0.split('-').map(Number);
  return Array.from({ length: nb }, (_, i) => {
    const mois = m - 1 + i, an = a + Math.floor(mois / 12), mm = (mois % 12) + 1;
    const dernier = new Date(an, mm, 0).getDate();
    const date = `${an}-${String(mm).padStart(2, '0')}-${String(Math.min(j, dernier)).padStart(2, '0')}`;
    return { date, montant: (i === nb - 1 ? total - part * (nb - 1) : part) / 100 };
  });
}

/** Pose un plan (remplace l'actif). Contrôles : au moins deux échéances, dates croissantes, somme = montant, montant ≤ reste dû. */
export function poserEtalement({ etudId, annee, echeances, motif, par, verse, restant }) {
  const ech = (Array.isArray(echeances) ? echeances : []).map(e => ({ date: jourDe(e.date), montant: arrondi(String(e.montant ?? '').replace(',', '.')) }));
  if (ech.length < 2) return { erreur: 'Un étalement compte au moins deux échéances.' };
  if (ech.some(e => !e.date)) return { erreur: 'Chaque échéance demande une date.' };
  if (ech.some(e => !(e.montant > 0))) return { erreur: 'Chaque échéance demande un montant plus grand que zéro.' };
  for (let i = 1; i < ech.length; i++) if (ech[i].date <= ech[i - 1].date) return { erreur: 'Les dates des échéances doivent se suivre, sans doublon.' };
  const montant = arrondi(ech.reduce((t, e) => t + e.montant, 0));
  if (!(Number(restant) > 0)) return { erreur: 'Il ne reste rien à payer pour cette année : rien à étaler.' };
  if (montant > arrondi(restant) + 0.005) return { erreur: `Les échéances font ${montant.toFixed(2)} € pour ${arrondi(restant).toFixed(2)} € restant dus.` };
  const m = String(motif || '').trim();
  if (m.length < 3) return { erreur: 'Un étalement se motive (la demande de l’étudiant, sa situation).' };
  let id;
  db.transaction(() => {
    db.prepare(`UPDATE frais_etalement SET annule_le = datetime('now'), annule_par = ?, annule_motif = 'remplacé par un nouveau plan'
      WHERE etudiant_id = ? AND annee_scolaire = ? AND annule_le IS NULL`).run(par, etudId, annee);
    id = Number(db.prepare(`INSERT INTO frais_etalement (etudiant_id, annee_scolaire, montant, deja_verse, motif, accorde_par)
      VALUES (?,?,?,?,?,?)`).run(etudId, annee, montant, arrondi(verse), m, par).lastInsertRowid);
    const ins = db.prepare('INSERT INTO frais_echeance (etalement_id, rang, date_echeance, montant) VALUES (?,?,?,?)');
    ech.forEach((e, i) => ins.run(id, i + 1, e.date, e.montant));
  })();
  return { ok: true, id, montant };
}

export function annulerEtalement(id, motif, par) {
  const m = String(motif || '').trim();
  if (m.length < 3) return { erreur: 'Annuler un étalement se motive.' };
  const n = db.prepare(`UPDATE frais_etalement SET annule_le = datetime('now'), annule_par = ?, annule_motif = ?
    WHERE id = ? AND annule_le IS NULL`).run(par, m, Number(id)).changes;
  return n ? { ok: true } : { erreur: 'Plan introuvable ou déjà annulé.' };
}

/** CE QUI EST EXIGIBLE AUJOURD'HUI. Sans plan : tout le reste dû. Avec un plan de paiement accordé, l'étudiant est en ordre tant
    qu'il le suit : seules ses échéances en retard comptent, plus ce que le plan ne couvre pas. `f` : le résultat de calculerFrais. */
export function montantExigible(f) {
  const restant = Math.max(0, Number(f?.restant) || 0);
  const p = f?.etalement;
  if (!p) return arrondi(restant);
  const enRetard = (p.echeances || []).filter(e => e.en_retard).reduce((s, e) => s + (Number(e.reste) || 0), 0);
  const horsPlan = Math.max(0, restant - (Number(p.solde_plan) || 0));
  return arrondi(Math.min(restant, enRetard + horsPlan));
}
