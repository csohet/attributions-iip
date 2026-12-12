/* OPENUE, SECONDE SOURCE DES DOSSIERS PÉDAGOGIQUES.
 * open-ue.be référence les UE et les sections de l'enseignement pour adultes, y compris des versions que le site du CPEONS
 * n'a pas (figé depuis 2022). Sans clé, une seule route est publique : la dernière version connue d'un code. Lucie la
 * demande pour NOS codes seulement (une requête toutes les 0,7 s), puis cherche la fiche publique d'OpenUe pour en garder
 * le lien. Rien d'autre n'est recopié. Avec une clé (OPENUE_API_KEY), la lecture des fiches viendra ensuite.
 */
import db from '../db/index.js';

const BASE = 'https://open-ue.be';
const PAUSE = 700;
let enCours = null;

export function migrerOpenUe() {
  db.exec(`CREATE TABLE IF NOT EXISTS openue_statut (
    type TEXT NOT NULL, code TEXT NOT NULL, existe INTEGER, derniere TEXT, lien TEXT, verifie_le TEXT,
    PRIMARY KEY (type, code))`);
}

const attendre = ms => new Promise(r => setTimeout(r, ms));
const normCode = c => String(c || '').replace(/\s+/g, '').toUpperCase();

async function lienPublic(type, code) {
  const page = type === 'section' ? 'Sections' : 'TeachingUnits';
  const fiche = type === 'section' ? 'Section' : 'TeachingUnit';
  try {
    const html = await (await fetch(`${BASE}/Catalog/${page}?search=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(20000) })).text();
    const m = new RegExp(`href="(/Catalog/${fiche}/[0-9a-f-]{36})"`).exec(html);
    return m ? BASE + m[1] : null;
  } catch { return null; }
}

/* Relève l'état d'OpenUe pour la liste de codes donnée ({ type: 'ue' | 'section', code }). */
export function releverOpenUe(codes) {
  if (enCours) return enCours;
  enCours = (async () => {
    const ecr = db.prepare(`INSERT INTO openue_statut (type, code, existe, derniere, lien, verifie_le) VALUES (?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(type, code) DO UPDATE SET existe = excluded.existe, derniere = excluded.derniere, lien = excluded.lien, verifie_le = excluded.verifie_le`);
    let n = 0, trouves = 0;
    for (const c of codes) {
      const type = c.type === 'section' ? 'section' : 'teaching-unit';
      const code = normCode(c.code);
      try {
        const r = await (await fetch(`${BASE}/api/v1/catalog/status/latest-reference?type=${type}&pedagogicalReference=${encodeURIComponent(code)}`,
          { signal: AbortSignal.timeout(20000) })).json();
        await attendre(PAUSE);
        const derniere = r.latestReference || null;
        const lien = derniere ? await lienPublic(c.type, derniere) : null;
        if (derniere) await attendre(PAUSE);
        ecr.run(c.type === 'section' ? 'section' : 'ue', code, r.exists ? 1 : 0, derniere, lien);
        n++; if (r.exists) trouves++;
      } catch (e) { console.error('[OpenUe]', code, e.message); }
    }
    return { verifies: n, trouves };
  })().finally(() => { enCours = null; });
  return enCours;
}
export const releveOpenUeEnCours = () => !!enCours;

export function statutsOpenUe() {
  const m = new Map();
  try { for (const r of db.prepare('SELECT * FROM openue_statut').all()) m.set(`${r.type}|${r.code}`, r); } catch { /* table absente */ }
  return m;
}
export function dernierReleveOpenUe() {
  try { return db.prepare('SELECT MAX(verifie_le) d FROM openue_statut').get()?.d || null; } catch { return null; }
}

/* Une fois par semaine, en production : nos codes seulement. */
export function planifierOpenUe(travail, nosCodes) {
  if (process.env.NODE_ENV !== 'production') return;
  const tour = () => {
    const d = dernierReleveOpenUe();
    if (d && Date.now() - new Date(d.replace(' ', 'T') + 'Z').getTime() < 6.5 * 24 * 3600 * 1000) return Promise.resolve();
    return releverOpenUe(nosCodes()).then(r => console.log('[OpenUe]', JSON.stringify(r))).catch(e => console.error('[OpenUe]', e.message));
  };
  setTimeout(() => travail('openue', tour), 20 * 60 * 1000).unref?.();
  setInterval(() => travail('openue', tour), 12 * 60 * 60 * 1000).unref?.();
}
