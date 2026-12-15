// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LE CALCUL DES GRILLES À NIVEAUX, RECOPIÉ DU SERVEUR (backend/src/lib/grillesStage.js) pour la note suggérée en direct.
   Qui change une règle change les deux copies. */
import { TYPES_AESI, calculerAesi } from './grilleAesi.js';

export const ECART_JUSTIFIE = 2;
const arr = n => Math.round(n * 10) / 10;

/** La note suggérée d'une grille remplie : { suggeree, mention, bloque, detail }. */
export function calculer(m, reponses = {}) {
  if (!m) return { suggeree: null, mention: null, bloque: 'modèle inconnu', detail: [] };
  if (TYPES_AESI.includes(m.type)) {
    const c = calculerAesi(m, m.d || {}, reponses);
    return { suggeree: c.cote, pct: c.pct, mention: c.mention, bloque: c.bloque, detail: c.competences, manque: c.manque };
  }
  if (m.type === 'capacites') {
    const pts = Object.fromEntries(m.niveaux.map(n => [n.code, n.points]));
    let total = 0, no = 0, eg = false, f = false; const detail = [];
    m.competences.forEach((c, i) => {
      const vals = [];
      c.capacites.forEach((cap, j) => {
        const v = reponses[`${i}.${j}`]; total++;
        if (!v || v === 'NO') { no++; return; }
        if (cap.essentielle && v === 'NA') eg = true;
        if (c.coeur && (v === 'I' || v === 'NA')) f = true;
        vals.push(pts[v] ?? 0);
      });
      detail.push({ competence: c.titre, note: vals.length ? arr(vals.reduce((a, b) => a + b, 0) / vals.length) : null });
    });
    const notees = detail.filter(x => x.note != null);
    if (!notees.length) return { suggeree: null, mention: null, bloque: 'aucune capacité évaluée', detail };
    if (no > total / 3) return { suggeree: null, mention: eg ? 'EG' : null, bloque: `${no} capacités non observées sur ${total} (plus d'un tiers)`, detail };
    let s = arr(notees.reduce((a, x) => a + x.note, 0) / notees.length);
    if (eg) return { suggeree: 0, mention: 'EG', bloque: null, detail };
    if (f) s = Math.min(s, 9);
    return { suggeree: s, mention: f ? 'F' : null, bloque: null, detail };
  }
  if (m.type === 'domaines') {
    const part = Object.fromEntries(m.niveaux.map(n => [n.code, n.part]));
    let somme = 0, poids = 0; const detail = [];
    m.domaines.forEach((d, i) => {
      const vals = [];
      d.items.forEach((_, j) => d.criteres.forEach((__, k) => {
        const v = reponses[`${i}.${j}.${k}`];
        if (v && part[v] != null) vals.push(part[v]);
      }));
      const p = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      detail.push({ domaine: d.titre, poids: d.poids, note: p == null ? null : arr(p * 20) });
      if (p != null) { somme += p * d.poids; poids += d.poids; }
    });
    if (!poids) return { suggeree: null, mention: null, bloque: 'aucun critère évalué', detail };
    return { suggeree: arr((somme / poids) * 20), mention: null, bloque: null, detail };
  }
  return { suggeree: null, mention: null, bloque: 'type de grille inconnu', detail: [] };
}

