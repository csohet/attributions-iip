// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA DISTANCE ROUTIÈRE ENTRE DEUX ADRESSES (3.5.059 ; revue en 3.6.072, Charles, 5 décembre 2026 : « que Lucie soit en ordre à
 * partir de maintenant » ; tranché : « plus d'envoi d'adresse »).
 *
 * AUCUNE ADRESSE NE QUITTE LUCIE. L'adresse (domicile d'un professeur compris) ne sert qu'à lire son CODE POSTAL belge ; Lucie
 * en tire elle-même le centre de la commune (`donnees/cp-coord.json`, calculé une fois depuis les communes de Statbel de la carte
 * de Gestion, projection Lambert 72 inversée, ±250 m). Seuls ces deux points de commune partent vers OSRM (OpenStreetMap), pour
 * l'itinéraire en voiture : aucune adresse, aucun nom. Le calcul est donc approché (de commune à commune) : la distance tapée
 * par le professeur reste possible, l'écart notable est signalé comme avant. Une adresse sans code postal belge ne se calcule pas.
 *
 * Tout se garde (`distance_route`) : un même trajet ne se calcule qu'une fois. Un échec rend `null` avec la raison.
 */
import db from '../db/index.js';
import { readFileSync } from 'fs';

export function migrerDistances(base = db) {
  base.exec(`
    CREATE TABLE IF NOT EXISTS geo_adresse (
      adresse  TEXT PRIMARY KEY,
      lat      REAL, lon REAL,
      source   TEXT,
      trouve_le TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS distance_route (
      depart   TEXT NOT NULL,
      arrivee  TEXT NOT NULL,
      km_aller REAL NOT NULL,
      calcule_le TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (depart, arrivee)
    );
    CREATE TABLE IF NOT EXISTS geo_version (v INTEGER PRIMARY KEY);
  `);
  /* LA BELGIQUE D'ABORD (3.5.077, Charles : « waterloo » donnait 4 042 km — un Waterloo à l'étranger). Les points trouvés
     avant cette règle ne valent plus : on les oublie une fois, ils se recalculent. */
  if (!base.prepare('SELECT 1 FROM geo_version WHERE v = 1').get()) {
    base.exec('DELETE FROM geo_adresse; DELETE FROM distance_route; INSERT INTO geo_version (v) VALUES (1);');
  }
  /* (3.6.072) PLUS D'ADRESSE ENVOYÉE NI GARDÉE : les points trouvés par Nominatim (adresses de domicile comprises) s'effacent,
     les trajets se recalculent de commune à commune. */
  if (!base.prepare('SELECT 1 FROM geo_version WHERE v = 2').get()) {
    base.exec('DELETE FROM geo_adresse; DELETE FROM distance_route; INSERT INTO geo_version (v) VALUES (2);');
  }
}

/** Au-delà, une distance de visite de stage est une adresse mal comprise, pas un trajet. */
const KM_ALLER_MAX = 400;

const UA = 'Lucie-IIP/1.0 (gestion academique, Institut Ilya Prigogine)';
const norm = a => String(a || '').replace(/\s+/g, ' ').trim().toLowerCase();
async function json(url, opts = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal, headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

let CP = null;
const points = () => (CP ||= JSON.parse(readFileSync(new URL('../donnees/cp-coord.json', import.meta.url), 'utf-8')));
/** Le code postal belge d'une adresse : le dernier nombre de quatre chiffres suivi d'un nom de localité. */
export function codePostal(adresse) {
  const m = [...String(adresse || '').matchAll(/(?:^|[\s,])(?:B-?\s?)?(\d{4})\s+[A-Za-zÀ-ÿ]/g)];
  const cp = m.length ? m[m.length - 1][1] : null;
  return cp && points()[cp] ? cp : null;
}
/** Le centre de la commune de l'adresse ({ lat, lon } ou null) — calculé dans Lucie, rien n'est envoyé. */
export async function geocoder(adresse) {
  const cp = codePostal(adresse);
  if (!cp) return null;
  const [lat, lon] = points()[cp];
  return { lat, lon };
}

/** Les kilomètres ALLER-RETOUR par la route, arrondis au kilomètre ({ km_ar } ou { km_ar: null, raison }). */
export async function kmAllerRetour(depart, arrivee) {
  const a = norm(depart), b = norm(arrivee);
  if (!a || !b) return { km_ar: null, raison: 'adresse manquante' };
  const vu = db.prepare('SELECT km_aller FROM distance_route WHERE depart = ? AND arrivee = ?').get(a, b);
  if (vu) return { km_ar: Math.round(vu.km_aller * 2) };
  const p1 = await geocoder(depart);
  if (!p1) return { km_ar: null, raison: `pas de code postal belge reconnu dans l'adresse de départ : tapez les kilomètres` };
  const p2 = await geocoder(arrivee);
  if (!p2) return { km_ar: null, raison: `pas de code postal belge reconnu dans l'adresse du lieu de stage : tapez les kilomètres` };
  if (p1.lat === p2.lat && p1.lon === p2.lon) {
    db.prepare(`INSERT INTO distance_route (depart, arrivee, km_aller) VALUES (?, ?, 0)
      ON CONFLICT(depart, arrivee) DO UPDATE SET km_aller = 0, calcule_le = datetime('now')`).run(a, b);
    return { km_ar: 0, approche: true };
  }
  try {
    const j = await json(`https://router.project-osrm.org/route/v1/driving/${p1.lon},${p1.lat};${p2.lon},${p2.lat}?overview=false`);
    const m = j?.routes?.[0]?.distance;
    if (!(m >= 0)) return { km_ar: null, raison: 'itinéraire introuvable' };
    const aller = Math.round(m / 100) / 10;
    if (aller > KM_ALLER_MAX) return { km_ar: null, raison: `itinéraire de ${Math.round(aller * 2)} km aller-retour : l'adresse a sans doute été mal comprise — précisez le code postal et la rue` };
    db.prepare(`INSERT INTO distance_route (depart, arrivee, km_aller) VALUES (?, ?, ?)
      ON CONFLICT(depart, arrivee) DO UPDATE SET km_aller = excluded.km_aller, calcule_le = datetime('now')`).run(a, b, aller);
    return { km_ar: Math.round(aller * 2), approche: true };
  } catch (e) {
    return { km_ar: null, raison: `service d'itinéraire injoignable (${e.message})` };
  }
}

/** Un écart qui mérite d'être vu : plus de 3 km ET plus de 10 % de la distance calculée. */
export const ecartNotable = (tape, calcule) => tape != null && calcule != null
  && Math.abs(tape - calcule) > 3 && Math.abs(tape - calcule) > 0.1 * calcule;
