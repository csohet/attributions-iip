// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LA TAILLE DE L'ÉCRAN. Toute la page de Lucie grandit et se remet en page à cette taille, comme le zoom du navigateur : `zoom` posé
 * sur la racine du document. Gardée sur cet appareil (`localStorage`), relue au démarrage avant le premier rendu. */
export const TAILLES = [100, 115, 125, 150, 175, 200];
const CLE = 'lucie.tailleEcran';

export function tailleGardee() {
  try { const t = Number(localStorage.getItem(CLE)); return TAILLES.includes(t) ? t : 100; } catch { return 100; }
}

export function poserTaille(t) {
  const v = TAILLES.includes(t) ? t : 100;
  document.documentElement.style.zoom = v === 100 ? '' : String(v / 100);
  document.documentElement.style.setProperty('--zoom-ecran', String(v / 100));
  try { if (v === 100) localStorage.removeItem(CLE); else localStorage.setItem(CLE, String(v)); } catch { /* sans stockage, pour cette fois */ }
  window.dispatchEvent(new CustomEvent('lucie:taille', { detail: v }));
  window.dispatchEvent(new Event('resize'));   // rail, titre et graphiques se remesurent
  return v;
}

/* `--zoom-ecran` : sous un zoom, « 88vh » vaut 88 % de l'écran × le zoom. Ce qui doit tenir dans l'écran (une fenêtre) divise par lui. */
export function installerTaille() { const t = tailleGardee(); document.documentElement.style.setProperty('--zoom-ecran', String(t / 100)); if (t !== 100) document.documentElement.style.zoom = String(t / 100); }
