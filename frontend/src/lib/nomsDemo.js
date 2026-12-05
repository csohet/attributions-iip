// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/* LES NOMS DE LA DÉMONSTRATION (3.6.051, Charles, 4 décembre 2026 : « HELB devient HEAF, l'établissement c'est EACS »).
   Une base de démonstration (`base_demonstration`) porte `demo_noms` ({ "IIP": "EACS", "HELB": "HEAF" }), rendu par /api/version.
   Les mots sont écrits dans le code à plus de mille endroits : on les remplace À L'AFFICHAGE, dans les textes, les titres au
   survol et les textes d'invite — jamais dans ce que l'on tape (champs, zones de texte, éditeurs). Hors démonstration : rien. */
let regles = null;

function remplacer(t) {
  let s = t;
  for (const [re, par] of regles) s = s.replace(re, par);
  return s;
}
function saisissable(n) {
  const el = n.nodeType === 1 ? n : n.parentElement;
  return !!el?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]');
}
function traiter(racine) {
  if (!regles || !racine) return;
  if (racine.nodeType === 3) {
    if (!saisissable(racine)) { const v = remplacer(racine.nodeValue); if (v !== racine.nodeValue) racine.nodeValue = v; }
    return;
  }
  if (racine.nodeType !== 1 || saisissable(racine)) return;
  const w = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (saisissable(n)) continue;
    const v = remplacer(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v;
  }
  for (const el of [racine, ...racine.querySelectorAll('[title], [placeholder], [aria-label]')]) {
    for (const a of ['title', 'placeholder', 'aria-label']) {
      const v = el.getAttribute?.(a); if (v) { const r = remplacer(v); if (r !== v) el.setAttribute(a, r); }
    }
  }
}

export function installerNomsDemo() {
  fetch('/api/version').then(r => (r.ok ? r.json() : null)).then(d => {
    const noms = d?.noms_demo;
    if (!noms || typeof noms !== 'object') return;
    regles = Object.entries(noms).filter(([a, b]) => a && b).map(([a, b]) => [new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), b]);
    if (!regles.length) return;
    traiter(document.body);
    if (document.title) document.title = remplacer(document.title);
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === 'characterData') traiter(m.target);
        else if (m.type === 'attributes') traiter(m.target);
        else m.addedNodes.forEach(traiter);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder', 'aria-label'] });
  }).catch(() => {});
}
