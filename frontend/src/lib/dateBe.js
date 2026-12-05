// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// 3.6.007 — LES DATES À LA BELGE (Charles, 4 décembre 2026 : « date américaine, pas mode Belgique ») : jj/mm/aaaa, jamais aaaa-mm-jj à l'écran.
export const dateBe = d => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (d || '');
};
