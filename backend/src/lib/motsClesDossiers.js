// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES MOTS-CLÉS DES DOSSIERS PÉDAGOGIQUES. Écrits hors de Lucie, d'après le texte public de chaque dossier du CPEONS, et livrés
 * dans `donnees/mots-cles-dp.json` : { "<code sans espaces>": ["mot-clé", …] }. Lucie n'appelle aucun service pour les produire ;
 * elle les lit, les montre (fiche, liste, moteur), les fait peser dans le moteur, et cherche les dossiers qui portent un mot-clé.
 * Un dossier sans mots-clés (nouveau, pas encore traité) reste cherchable comme avant.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const FICHIER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'donnees', 'mots-cles-dp.json');
/* L'ANALYSE DES DOSSIERS (décembre 2026) : écrite hors de Lucie, comme les mots-clés, dans `donnees/analyse-dp.json` :
   { "<code>": { synthese, mots_cles: [], metiers: [{ uri, libelle }], competences: [{ uri, libelle }], proches: ["<code>"] } }.
   Ses mots-clés, quand il y en a, remplacent ceux de `mots-cles-dp.json` ; un métier ou une compétence ESCO se cherche comme un mot-clé. */
const FICHIER_ANALYSE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'donnees', 'analyse-dp.json');
let ANALYSE = null;   // code → { synthese, metiers, competences, proches }
let CARTE = null;      // code → [mots-clés]
let INVERSE = null;    // mot-clé normalisé → Set(codes)

export const normMotCle = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

function charger() {
  if (CARTE) return;
  CARTE = new Map(); INVERSE = new Map(); ANALYSE = new Map();
  const indexer = (c, mots) => { for (const m of mots) { const k = normMotCle(m); (INVERSE.get(k) || INVERSE.set(k, new Set()).get(k)).add(c); } };
  if (existsSync(FICHIER_ANALYSE)) {
    try {
      for (const [code, a] of Object.entries(JSON.parse(readFileSync(FICHIER_ANALYSE, 'utf8')))) {
        const c = String(code).replace(/\s+/g, '').toUpperCase();
        const liste = x => (Array.isArray(x) ? x : []).filter(e => e && (e.libelle || typeof e === 'string')).map(e => (typeof e === 'string' ? { libelle: e } : { uri: e.uri || null, libelle: String(e.libelle) })).slice(0, 8);
        const fiche = { synthese: String(a?.synthese || '').trim(), metiers: liste(a?.metiers), competences: liste(a?.competences),
          proches: (Array.isArray(a?.proches) ? a.proches : []).map(x => String(x).replace(/\s+/g, '').toUpperCase()).slice(0, 6) };
        ANALYSE.set(c, fiche);
        const mots = [...new Set((Array.isArray(a?.mots_cles) ? a.mots_cles : []).map(m => String(m).trim()).filter(Boolean))].slice(0, 15);
        if (mots.length) CARTE.set(c, mots);
        indexer(c, [...mots, ...fiche.metiers.map(x => x.libelle), ...fiche.competences.map(x => x.libelle)]);
      }
    } catch (e) { console.error('[analyse des dossiers]', e.message); }
  }
  if (!existsSync(FICHIER)) return;
  try {
    for (const [code, liste] of Object.entries(JSON.parse(readFileSync(FICHIER, 'utf8')))) {
      const mots = [...new Set((Array.isArray(liste) ? liste : []).map(m => String(m).trim()).filter(Boolean))].slice(0, 15);
      if (!mots.length) continue;
      const c = String(code).replace(/\s+/g, '').toUpperCase();
      if (CARTE.has(c)) continue;   // l'analyse l'emporte
      CARTE.set(c, mots);
      for (const m of mots) { const k = normMotCle(m); (INVERSE.get(k) || INVERSE.set(k, new Set()).get(k)).add(c); }
    }
  } catch (e) { console.error('[mots-clés des dossiers]', e.message); }
}

export function motsClesDe(code) { charger(); return CARTE.get(String(code || '').replace(/\s+/g, '').toUpperCase()) || []; }
export function codesDuMotCle(mot) { charger(); return [...(INVERSE.get(normMotCle(mot)) || [])]; }
export function nombreMotsCles() { charger(); return CARTE.size; }
export function analyseDe(code) { charger(); return ANALYSE.get(String(code || '').replace(/\s+/g, '').toUpperCase()) || null; }
export function nombreAnalyses() { charger(); return ANALYSE.size; }
