// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'ACCÈS PERSONNEL À HORAIRES ET LOGISTIQUE (Charles, 18/12/2026 : « je devrais sans doute faire un accès sécurisé » ; tranché : un lien
 * par personne + un code envoyé à SA propre adresse à chaque nouvel appareil ; droit de modifier, la validation et le fichier pour
 * Hyperplanning restent à la direction et au secrétariat).
 *  - Un accès = une personne (nom, adresse), une simulation, un jeton dont la base ne garde que l'empreinte. Il ouvre tout le module
 *    (droit « complet »), sans valider.
 *  - Un appareil inconnu reçoit un code à six chiffres à l'adresse de la personne (10 min, 5 essais, 5 envois par heure) ; le code juste
 *    pose un cookie httpOnly (empreinte seule en base), valable 90 jours glissants.
 *  - Chaque geste est signé du nom de l'accès, jamais d'un nom tapé à l'entrée.
 *  - Retirer un accès le coupe sur tous ses appareils ; « oublier les appareils » redemande le code partout.
 */
import crypto from 'crypto';
import db from '../db/index.js';

export const COOKIE = id => `salles_app_${id}`;
const JOURS_APPAREIL = 90;
const empreinte = s => crypto.createHash('sha256').update(String(s)).digest('hex');

export function migrerAccesPersonnels() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_acces (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      simulation_id INTEGER NOT NULL,
      nom TEXT NOT NULL, email TEXT NOT NULL,
      empreinte TEXT NOT NULL UNIQUE,
      cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')),
      revoque_le TEXT, revoque_par TEXT,
      dernier_acces TEXT, acces INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS salles_acces_appareil (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      acces_id INTEGER NOT NULL,
      empreinte TEXT NOT NULL UNIQUE,
      cree_le TEXT DEFAULT (datetime('now')), vu_le TEXT DEFAULT (datetime('now')),
      navigateur TEXT, retire_le TEXT);
    CREATE TABLE IF NOT EXISTS salles_acces_code (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      acces_id INTEGER NOT NULL,
      empreinte TEXT NOT NULL,
      envoye_le TEXT DEFAULT (datetime('now')), expire_le TEXT NOT NULL,
      essais INTEGER NOT NULL DEFAULT 0, utilise_le TEXT);
  `);
}

const adresseValide = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
export const masquer = e => { const [a, d] = String(e).split('@'); return `${a.slice(0, 2)}${'•'.repeat(Math.max(1, a.length - 2))}@${d}`; };

/** Créer l'accès d'une personne : rend le jeton (à mettre dans le lien), qui ne se reverra plus. */
export function creerAcces(simId, { nom, email }, par) {
  const n = String(nom || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const m = String(email || '').trim().toLowerCase();
  if (n.length < 2) throw Object.assign(new Error('Le nom de la personne est requis.'), { status: 400 });
  if (!adresseValide(m)) throw Object.assign(new Error('Une adresse électronique valide est requise : le code de chaque nouvel appareil y est envoyé.'), { status: 400 });
  if (!db.prepare('SELECT 1 FROM salles_simulation WHERE id = ?').get(simId)) throw Object.assign(new Error('Simulation introuvable.'), { status: 404 });
  const jeton = crypto.randomBytes(24).toString('base64url');
  db.transaction(() => {
    // Une personne, un accès par période : l'ancien de la même adresse est coupé.
    db.prepare("UPDATE salles_acces SET revoque_le = datetime('now'), revoque_par = ? WHERE simulation_id = ? AND email = ? AND revoque_le IS NULL").run(par, simId, m);
    db.prepare('INSERT INTO salles_acces (simulation_id, nom, email, empreinte, cree_par) VALUES (?,?,?,?,?)').run(simId, n, m, empreinte(jeton), par);
  })();
  return jeton;
}

export function listeAcces(simId) {
  return db.prepare(`SELECT a.id, a.nom, a.email, a.cree_par, a.cree_le, a.revoque_le, a.revoque_par, a.dernier_acces, a.acces,
      (SELECT COUNT(*) FROM salles_acces_appareil p WHERE p.acces_id = a.id AND p.retire_le IS NULL AND p.vu_le > datetime('now', '-${JOURS_APPAREIL} days')) appareils
    FROM salles_acces a WHERE a.simulation_id = ? ORDER BY a.revoque_le IS NOT NULL, a.nom`).all(simId);
}
export function retirerAcces(simId, aid, par) {
  return db.prepare("UPDATE salles_acces SET revoque_le = datetime('now'), revoque_par = ? WHERE id = ? AND simulation_id = ? AND revoque_le IS NULL").run(par, aid, simId).changes;
}
export function oublierAppareils(simId, aid) {
  if (!db.prepare('SELECT 1 FROM salles_acces WHERE id = ? AND simulation_id = ?').get(aid, simId)) return 0;
  return db.prepare("UPDATE salles_acces_appareil SET retire_le = datetime('now') WHERE acces_id = ? AND retire_le IS NULL").run(aid).changes;
}

/** L'accès vivant d'un jeton, ou null. */
export const accesDuJeton = jeton => (jeton && String(jeton).length >= 20
  ? db.prepare('SELECT * FROM salles_acces WHERE empreinte = ? AND revoque_le IS NULL').get(empreinte(jeton)) || null : null);

/** Lire le cookie de l'appareil dans l'en-tête de la requête. */
export function cookieDe(req, id) {
  const brut = String(req.headers?.cookie || '');
  for (const p of brut.split(';')) { const i = p.indexOf('='); if (i > 0 && p.slice(0, i).trim() === COOKIE(id)) return decodeURIComponent(p.slice(i + 1).trim()); }
  return '';
}
/** L'appareil est-il reconnu pour cet accès ? Le reconnaît-on encore (90 jours glissants) ? */
export function appareilReconnu(acces, jetonAppareil) {
  if (!jetonAppareil) return false;
  const p = db.prepare(`SELECT id FROM salles_acces_appareil WHERE acces_id = ? AND empreinte = ? AND retire_le IS NULL AND vu_le > datetime('now', '-${JOURS_APPAREIL} days')`).get(acces.id, empreinte(jetonAppareil));
  if (!p) return false;
  db.prepare("UPDATE salles_acces_appareil SET vu_le = datetime('now') WHERE id = ?").run(p.id);
  db.prepare("UPDATE salles_acces SET dernier_acces = datetime('now'), acces = acces + 1 WHERE id = ?").run(acces.id);
  return true;
}

/** Préparer un code pour un nouvel appareil ; rend le code en clair (à envoyer) ou lève un refus. */
export function preparerCode(acces) {
  const n = db.prepare("SELECT COUNT(*) n FROM salles_acces_code WHERE acces_id = ? AND envoye_le > datetime('now', '-1 hour')").get(acces.id).n;
  if (n >= 5) throw Object.assign(new Error('Trop de codes demandés : réessayez dans une heure.'), { status: 429 });
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  db.prepare("INSERT INTO salles_acces_code (acces_id, empreinte, expire_le) VALUES (?, ?, datetime('now', '+10 minutes'))").run(acces.id, empreinte(`${acces.id}|${code}`));
  return code;
}
/** Vérifier le code ; s'il est juste, reconnaître l'appareil et rendre le jeton du cookie. */
export function verifierCode(acces, code, navigateur = '') {
  const c = db.prepare("SELECT * FROM salles_acces_code WHERE acces_id = ? AND utilise_le IS NULL AND expire_le > datetime('now') ORDER BY id DESC LIMIT 1").get(acces.id);
  if (!c) throw Object.assign(new Error('Aucun code en cours : demandez-en un nouveau.'), { status: 400 });
  if (c.essais >= 5) throw Object.assign(new Error('Trop d’essais : demandez un nouveau code.'), { status: 429 });
  if (empreinte(`${acces.id}|${String(code || '').replace(/\D/g, '')}`) !== c.empreinte) {
    db.prepare('UPDATE salles_acces_code SET essais = essais + 1 WHERE id = ?').run(c.id);
    throw Object.assign(new Error('Ce code n’est pas le bon.'), { status: 400 });
  }
  const jeton = crypto.randomBytes(32).toString('base64url');
  db.transaction(() => {
    db.prepare("UPDATE salles_acces_code SET utilise_le = datetime('now') WHERE id = ?").run(c.id);
    db.prepare('INSERT INTO salles_acces_appareil (acces_id, empreinte, navigateur) VALUES (?,?,?)').run(acces.id, empreinte(jeton), String(navigateur).slice(0, 200));
    db.prepare("UPDATE salles_acces SET dernier_acces = datetime('now'), acces = acces + 1 WHERE id = ?").run(acces.id);
  })();
  return jeton;
}
export const DUREE_COOKIE_MS = JOURS_APPAREIL * 864e5;
