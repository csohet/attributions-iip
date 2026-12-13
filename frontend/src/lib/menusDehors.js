// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * UN MENU OUVERT SE FERME QUAND ON CLIQUE AILLEURS (ou sur Échap). Un menu déroulant porte `data-menu` ; son bouton, qui
 * l'ouvre et le ferme, porte `data-menu-bouton`, dans la même enveloppe. Un clic hors de l'enveloppe actionne le bouton : le
 * menu se referme par son propre état, sans que l'écran ait rien à écrire.
 */
function fermer(menu) {
  const env = menu.parentElement;
  const b = env && [...env.querySelectorAll('[data-menu-bouton]')].find(x => !menu.contains(x));
  if (b) b.click();
}

export function installerMenusDehors() {
  if (typeof document === 'undefined' || window.__menusDehors) return;
  window.__menusDehors = true;
  document.addEventListener('pointerdown', ev => {
    for (const m of document.querySelectorAll('[data-menu]')) {
      const env = m.parentElement;
      if (env && !env.contains(ev.target)) fermer(m);
    }
  }, true);
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    const ouverts = document.querySelectorAll('[data-menu]');
    if (ouverts.length) { ouverts.forEach(fermer); ev.stopPropagation(); }
  }, true);
}
