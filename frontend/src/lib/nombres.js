// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/** UN NOMBRE À L'ÉCRAN S'ÉCRIT À LA BELGE (3.5.954, Charles : « cela ne respecte pas nos guidelines ») : virgule décimale, espace des
 *  milliers, le nombre de décimales demandé. `dec(2.5333, 2)` → « 2,53 » ; `dec(1240.5, 1)` → « 1 240,5 ». Jamais `toFixed` à l'écran. */
export const dec = (v, n = 2) => (v == null || !Number.isFinite(Number(v)) ? '—'
  : Number(v).toLocaleString('fr-BE', { minimumFractionDigits: n, maximumFractionDigits: n }));
