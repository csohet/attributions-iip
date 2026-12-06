// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LE TÉLÉPHONE TENU DROIT : sous 640 px de large, Lucie change de navigation — barre du bas pour les métiers, rubriques
   en pastilles sous le titre, outils de l'écran derrière « ⋯ ». */
import { useEffect, useState } from 'react';

export const REQUETE_TELEPHONE = '(max-width: 639px)';

export function estTelephone() {
  return typeof window !== 'undefined' && !!window.matchMedia?.(REQUETE_TELEPHONE).matches;
}

export function useTelephone() {
  const [tel, setTel] = useState(estTelephone);
  useEffect(() => {
    const m = window.matchMedia?.(REQUETE_TELEPHONE);
    if (!m) return undefined;
    const f = () => setTel(m.matches);
    m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, []);
  return tel;
}
