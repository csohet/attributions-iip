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
let CARTE = null;      // code → [mots-clés]
let INVERSE = null;    // mot-clé normalisé → Set(codes)

export const normMotCle = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

function charger() {
  if (CARTE) return;
  CARTE = new Map(); INVERSE = new Map();
  if (!existsSync(FICHIER)) return;
  try {
    for (const [code, liste] of Object.entries(JSON.parse(readFileSync(FICHIER, 'utf8')))) {
      const mots = [...new Set((Array.isArray(liste) ? liste : []).map(m => String(m).trim()).filter(Boolean))].slice(0, 15);
      if (!mots.length) continue;
      const c = String(code).replace(/\s+/g, '').toUpperCase();
      CARTE.set(c, mots);
      for (const m of mots) { const k = normMotCle(m); (INVERSE.get(k) || INVERSE.set(k, new Set()).get(k)).add(c); }
    }
  } catch (e) { console.error('[mots-clés des dossiers]', e.message); }
}

export function motsClesDe(code) { charger(); return CARTE.get(String(code || '').replace(/\s+/g, '').toUpperCase()) || []; }
export function codesDuMotCle(mot) { charger(); return [...(INVERSE.get(normMotCle(mot)) || [])]; }
export function nombreMotsCles() { charger(); return CARTE.size; }
