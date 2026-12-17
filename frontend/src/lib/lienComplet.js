// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE LIEN « ACCÈS COMPLET » DES LOCAUX DU CAMPUS, CÔTÉ ÉCRAN (Charles, 17/12/2026). Sur la page du lien, les écrans de Lucie (examens,
 * personnes, charge, impressions) tournent tels quels avec `simulationId = 'lien'` : leurs appels à `/api/simulateur-salles/lien/…`,
 * `/api/simulateur-salles/campus/examens-…` et `/api/impression/pdf` sont redirigés vers la porte du lien
 * (`/api/simulateur-salles/public/<jeton>/lucie/…`, serveur : `lib/porteCompleteSalles.js`), avec le code et le nom de la personne.
 */
let actif = null;   // { jeton, code }
export const ID_LIEN = 'lien';
export const estLienComplet = () => !!actif;
const nomSigne = () => { try { return sessionStorage.getItem('salles.auteur') || ''; } catch { return ''; } };

export function installerLienComplet({ jeton, code }) {
  if (actif) { actif = { jeton, code }; return () => {}; }
  actif = { jeton, code };
  const original = window.fetch.bind(window);
  window.fetch = async (entree, init = {}) => {
    const url = typeof entree === 'string' ? entree : entree?.url || '';
    if (!actif || !/^\/api\/(simulateur-salles|impression\/pdf)/.test(url) || url.includes('/public/')) return original(entree, init);
    const base = `/api/simulateur-salles/public/${encodeURIComponent(actif.jeton)}/lucie`;
    let cible = null;
    if (/^\/api\/simulateur-salles\/?(\?.*)?$/.test(url)) {   // la liste des simulations : seulement celle du lien
      return new Response(JSON.stringify([{ id: ID_LIEN, nom: 'La simulation du lien' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const m = /^\/api\/simulateur-salles\/lien(\/.*)?$/.exec(url);
    if (m) cible = base + (m[1] || '');
    else if (/^\/api\/simulateur-salles\/campus\/examens-/.test(url)) cible = base + url.replace('/api/simulateur-salles', '');
    else if (/^\/api\/impression\/pdf/.test(url)) cible = `${base}/pdf`;
    if (!cible) return original(entree, init);
    const h = new Headers(init.headers || {});
    h.delete('Authorization');
    if (actif.code) h.set('X-Code-Acces', actif.code);
    const n = nomSigne(); if (n) h.set('X-Auteur', encodeURIComponent(n));
    return original(cible, { ...init, headers: h });
  };
  return () => { actif = null; window.fetch = original; };
}
