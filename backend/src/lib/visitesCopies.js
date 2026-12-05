// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/* LA VISITE DES COPIES, SUR CRÉNEAUX (3.5.861, Charles, 1er décembre 2026 : « pouvoir mettre une plage horaire pour la visite des
   copies, un message ; demander aux étudiants de s'inscrire ; des créneaux dans leur espace et celui du prof » ; tranché : créneaux
   réguliers (plage + durée + places) ; priorité aux étudiants en échec, mais tout étudiant du cours y a droit ; posés par le
   professeur et l'administration ; l'étudiant est prévenu par un message dans son espace).
   Une PLAGE (cours, session, date, de, à, durée, places, lieu, message) se découpe en créneaux ; une RÉSERVATION = un étudiant, une
   heure. Un étudiant, une réservation par plage. La première plage d'un cours écrit aussi la visite du calendrier des sessions
   (s1_visite_* / s2_visite_*), pour que les pièces et le calendrier la disent. */
import db from '../db/index.js';

export function migrerVisites() {
  db.exec(`CREATE TABLE IF NOT EXISTS visite_plage (
    id INTEGER PRIMARY KEY AUTOINCREMENT, annee_scolaire TEXT NOT NULL, session INTEGER NOT NULL DEFAULT 1, ue_num INTEGER NOT NULL,
    cours_code TEXT NOT NULL, date TEXT NOT NULL, debut TEXT NOT NULL, fin TEXT NOT NULL, duree_min INTEGER NOT NULL DEFAULT 10,
    places INTEGER NOT NULL DEFAULT 1, lieu TEXT, message TEXT, ouverte_le TEXT, ouverte_par TEXT,
    cree_le TEXT DEFAULT (datetime('now')), cree_par TEXT, retire_le TEXT, retire_par TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS visite_reservation (
    id INTEGER PRIMARY KEY AUTOINCREMENT, plage_id INTEGER NOT NULL, etudiant_id INTEGER NOT NULL, heure TEXT NOT NULL,
    cree_le TEXT DEFAULT (datetime('now')), cree_par TEXT, annule_le TEXT, annule_par TEXT)`);
  db.exec('CREATE INDEX IF NOT EXISTS idx_visite_res ON visite_reservation(plage_id, annule_le)');
}
migrerVisites();

const min = h => { const [a, b] = String(h || '').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
const hh = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Les créneaux d'une plage : [{ heure, pris, places }]. */
export function creneaux(p) {
  const out = [];
  const prises = new Map();
  for (const r of db.prepare('SELECT heure FROM visite_reservation WHERE plage_id = ? AND annule_le IS NULL').all(p.id)) prises.set(r.heure, (prises.get(r.heure) || 0) + 1);
  for (let t = min(p.debut); t + p.duree_min <= min(p.fin); t += p.duree_min) out.push({ heure: hh(t), pris: prises.get(hh(t)) || 0, places: p.places });
  return out;
}

/** Les étudiants du cours (inscrits à l'UE, actifs, ni non admis, ni dispensés de l'UE entière) et qui est en échec dans ce cours. */
export function etudiantsDuCoursVisite(annee, ueNum, coursCode, session = 1) {
  const l = db.prepare(`SELECT e.id, e.nom, e.prenom, e.id_ecampus, i.resultat FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
    WHERE i.annee_scolaire = ? AND i.ue_num = ? AND COALESCE(e.actif, 1) = 1
      AND NOT EXISTS (SELECT 1 FROM inscription_non_admise na WHERE na.etudiant_id = i.etudiant_id AND na.annee_scolaire = i.annee_scolaire AND na.ue_num = i.ue_num AND na.retire_le IS NULL)
    ORDER BY e.nom, e.prenom`).all(annee, Number(ueNum));
  const sous = new Set(db.prepare(`SELECT DISTINCT etudiant_id FROM etudiant_note_detail WHERE annee_scolaire = ? AND ue_num = ? AND type = 'aa'
    AND points IS NOT NULL AND points < 9.5 AND (code LIKE ? OR code LIKE ?)`).all(annee, Number(ueNum), `s${session}|${coursCode}|%`, `${coursCode}|%`).map(x => x.etudiant_id));
  return l.map(e => ({ id: e.id, nom: `${String(e.nom || '').toUpperCase()} ${e.prenom || ''}`.trim(), matricule: e.id_ecampus || '',
    echec: sous.has(e.id) || ['ajourne', 'refuse'].includes(e.resultat) }));
}

export function plagesDuCours(annee, coursCode, session = null) {
  return db.prepare(`SELECT * FROM visite_plage WHERE annee_scolaire = ? AND cours_code = ? AND retire_le IS NULL AND (? IS NULL OR session = ?)
    ORDER BY date, debut`).all(annee, coursCode, session, session).map(p => ({ ...p, creneaux: creneaux(p),
      reservations: db.prepare(`SELECT r.id, r.heure, r.etudiant_id, r.cree_par, r.cree_le, e.nom, e.prenom FROM visite_reservation r JOIN etudiant e ON e.id = r.etudiant_id
        WHERE r.plage_id = ? AND r.annule_le IS NULL ORDER BY r.heure, e.nom`).all(p.id) }));
}

function verifierPlage(b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) return 'Une date.';
  if (!/^\d{2}:\d{2}$/.test(String(b.debut || '')) || !/^\d{2}:\d{2}$/.test(String(b.fin || ''))) return 'Une heure de début et de fin.';
  const d = Math.round(Number(b.duree_min) || 0);
  if (d < 5 || d > 120) return 'Une durée par étudiant entre 5 et 120 minutes.';
  if (min(b.fin) - min(b.debut) < d) return 'La plage est plus courte qu’un créneau.';
  return null;
}

/** Créer ou modifier une plage ; la première plage du cours pose aussi la visite du calendrier des sessions. */
export function poserPlage({ id = null, annee, session = 1, ueNum, coursCode, b, par }) {
  const e = verifierPlage(b); if (e) return { erreur: e };
  const v = [b.date, b.debut, b.fin, Math.round(Number(b.duree_min)), Math.max(1, Math.min(20, Math.round(Number(b.places) || 1))),
    String(b.lieu || '').trim().slice(0, 120) || null, String(b.message || '').trim().slice(0, 2000) || null];
  let pid = id;
  if (id) {
    const p = db.prepare('SELECT * FROM visite_plage WHERE id = ? AND retire_le IS NULL').get(Number(id));
    if (!p) return { erreur: 'Plage introuvable.' };
    // Les créneaux déjà pris doivent rester dans la plage.
    const hors = db.prepare('SELECT heure FROM visite_reservation WHERE plage_id = ? AND annule_le IS NULL').all(p.id)
      .filter(r => min(r.heure) < min(b.debut) || min(r.heure) + Number(b.duree_min) > min(b.fin));
    if (hors.length) return { erreur: `${hors.length} réservation(s) tomberaient hors de la plage : annulez-les d’abord.` };
    db.prepare('UPDATE visite_plage SET date = ?, debut = ?, fin = ?, duree_min = ?, places = ?, lieu = ?, message = ? WHERE id = ?').run(...v, p.id);
  } else {
    pid = db.prepare(`INSERT INTO visite_plage (date, debut, fin, duree_min, places, lieu, message, annee_scolaire, session, ue_num, cours_code, cree_par)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(...v, annee, session === 2 ? 2 : 1, Number(ueNum), coursCode, par || null).lastInsertRowid;
  }
  // Le calendrier des sessions : la visite du cours = la première plage.
  try {
    const p0 = db.prepare('SELECT date, debut, lieu FROM visite_plage WHERE annee_scolaire = ? AND session = ? AND cours_code = ? AND retire_le IS NULL ORDER BY date, debut LIMIT 1')
      .get(annee, session === 2 ? 2 : 1, coursCode);
    if (p0) {
      const t = session === 2 ? 'deliberation_session2' : 'epreuve_session1', k = session === 2 ? 's2' : 's1';
      const ex = db.prepare(`SELECT 1 FROM ${t} WHERE annee_scolaire = ? AND ue_num = ? AND cours_code = ?`).get(annee, Number(ueNum), coursCode);
      if (ex) db.prepare(`UPDATE ${t} SET ${k}_visite_date = ?, ${k}_visite_heure = ?, ${k}_visite_rdv = 0 WHERE annee_scolaire = ? AND ue_num = ? AND cours_code = ?`)
        .run(p0.date, p0.debut, annee, Number(ueNum), coursCode);
    }
  } catch { /* colonnes absentes : le calendrier se règle à la main */ }
  return { ok: true, id: pid };
}

export function retirerPlage(id, par) {
  const n = db.prepare('SELECT COUNT(*) n FROM visite_reservation WHERE plage_id = ? AND annule_le IS NULL').get(Number(id)).n;
  if (n) return { erreur: `${n} étudiant(s) y sont inscrits : annulez leurs réservations d’abord.` };
  db.prepare("UPDATE visite_plage SET retire_le = datetime('now'), retire_par = ? WHERE id = ?").run(par || null, Number(id));
  return { ok: true };
}

/** Réserver un créneau (l'étudiant depuis son espace, ou l'école pour lui). */
export function reserver({ plageId, etudId, heure, par }) {
  const p = db.prepare('SELECT * FROM visite_plage WHERE id = ? AND retire_le IS NULL').get(Number(plageId));
  if (!p) return { erreur: 'Plage introuvable.' };
  if (!etudiantsDuCoursVisite(p.annee_scolaire, p.ue_num, p.cours_code, p.session).some(e => e.id === Number(etudId))) return { erreur: 'Cet étudiant ne suit pas ce cours.' };
  const c = creneaux(p).find(x => x.heure === heure);
  if (!c) return { erreur: 'Ce créneau n’existe pas.' };
  if (c.pris >= c.places) return { erreur: 'Ce créneau est complet : choisissez-en un autre.' };
  const deja = db.prepare('SELECT id FROM visite_reservation WHERE plage_id = ? AND etudiant_id = ? AND annule_le IS NULL').get(p.id, Number(etudId));
  if (deja) db.prepare("UPDATE visite_reservation SET annule_le = datetime('now'), annule_par = ? WHERE id = ?").run(par || null, deja.id);
  db.prepare('INSERT INTO visite_reservation (plage_id, etudiant_id, heure, cree_par) VALUES (?,?,?,?)').run(p.id, Number(etudId), heure, par || null);
  return { ok: true };
}
export function annulerReservation(id, par) {
  const n = db.prepare("UPDATE visite_reservation SET annule_le = datetime('now'), annule_par = ? WHERE id = ? AND annule_le IS NULL").run(par || null, Number(id)).changes;
  return n ? { ok: true } : { erreur: 'Réservation introuvable.' };
}

/** Pour l'espace de l'étudiant : les plages des cours qu'il suit, avec ses réservations. */
export function visitesPourEtudiant(etudId, annee) {
  const ues = db.prepare('SELECT ue_num FROM etudiant_inscription WHERE etudiant_id = ? AND annee_scolaire = ?').all(Number(etudId), annee).map(x => x.ue_num);
  if (!ues.length) return [];
  const aujourd = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
  return db.prepare(`SELECT p.*, (SELECT cours_nom FROM cours c WHERE c.cours_code = p.cours_code AND c.annee_scolaire = p.annee_scolaire LIMIT 1) cours_nom
      FROM visite_plage p WHERE p.annee_scolaire = ? AND p.retire_le IS NULL AND p.ouverte_le IS NOT NULL AND p.date >= ?
      AND p.ue_num IN (${ues.map(() => '?').join(',')}) ORDER BY p.date, p.debut`).all(annee, aujourd, ...ues)
    .filter(p => etudiantsDuCoursVisite(annee, p.ue_num, p.cours_code, p.session).some(e => e.id === Number(etudId)))
    .map(p => ({ id: p.id, cours_code: p.cours_code, cours_nom: p.cours_nom, ue_num: p.ue_num, session: p.session, date: p.date,
      debut: p.debut, fin: p.fin, lieu: p.lieu, message: p.message,
      creneaux: creneaux(p).map(c => ({ heure: c.heure, libre: c.pris < c.places })),
      ma_reservation: db.prepare('SELECT heure FROM visite_reservation WHERE plage_id = ? AND etudiant_id = ? AND annule_le IS NULL').get(p.id, Number(etudId))?.heure || null }));
}
