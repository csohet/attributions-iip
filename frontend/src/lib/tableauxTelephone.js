// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES TABLEAUX SUR TÉLÉPHONE : UNE CARTE PAR LIGNE. Écrit une fois, pour tous les écrans. Sur un téléphone tenu droit,
 * un tableau ordinaire se lit en cartes — chaque ligne est une carte, chaque valeur porte l'intitulé de sa colonne
 * (`data-label`, lu par `index.css`). Une vraie grille (plus de huit colonnes, deux rangées d'en-têtes, ou classe
 * `grille` / `feuille`) garde son dessin et défile de côté. `data-telephone="defiler"` force le défilement,
 * `data-telephone="cartes"` force les cartes.
 */
import { REQUETE_TELEPHONE } from './telephone.js';

function intitules(t) {
  const rangs = t.tHead ? [...t.tHead.rows] : [];
  if (rangs.length !== 1) return null;
  const libs = [];
  for (const th of rangs[0].cells) {
    const txt = (th.textContent || '').replace(/[▲▼↑↓⇅]/g, '').replace(/\s+/g, ' ').trim();
    for (let k = 0; k < (th.colSpan || 1); k++) libs.push(txt);
  }
  return libs;
}

function preparer(t) {
  if (t.closest('.hors-maison, .texte-corpus, .texte-due, .texte-dossier, [data-telephone-ignore]')) return;
  const voulu = t.getAttribute('data-telephone');
  const libs = intitules(t);
  // Une cellule fusionnée sur plusieurs lignes (rowspan) ne se range pas en cartes : le tableau défile de côté.
  const grille = t.classList.contains('grille') || t.classList.contains('feuille')
    || !!t.querySelector('td[rowspan]:not([rowspan="1"]), th[rowspan]:not([rowspan="1"])');
  const cartes = voulu === 'cartes' || (voulu !== 'defiler' && !grille && libs && libs.length >= 2 && libs.length <= 8);
  if (!cartes) { if (!voulu) t.setAttribute('data-telephone', 'defiler'); return; }
  t.setAttribute('data-telephone', 'cartes');
  for (const tb of t.tBodies) {
    for (const tr of tb.rows) {
      // Une ligne de regroupement ou de total se lit comme un titre de section, sans intitulés.
      if (tr.cells.length === 1 || /\b(tab-repere|groupe|repere|ligne-total)\b/.test(tr.className)
        || [...tr.cells].some(c => (c.colSpan || 1) >= libs.length - 1)) { tr.setAttribute('data-telephone-titre', '1'); continue; }
      let col = 0;
      for (const td of tr.cells) {
        const lib = libs[col] || '';
        if (lib && !td.hasAttribute('data-label')) td.setAttribute('data-label', lib);
        col += td.colSpan || 1;
      }
    }
  }
}

export function installerTableauxTelephone() {
  if (typeof document === 'undefined' || !window.MutationObserver || !window.matchMedia) return;
  const m = window.matchMedia(REQUETE_TELEPHONE);
  const tout = () => { if (m.matches) document.querySelectorAll('main table, .fenetre-lucie table').forEach(preparer); };
  let attente = null;
  new MutationObserver(() => { if (attente) return; attente = requestAnimationFrame(() => { attente = null; tout(); }); })
    .observe(document.body, { childList: true, subtree: true });
  m.addEventListener?.('change', tout);
  tout();
}
