// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* CAMPUS D'OFFICE DANS LES ESPACES (3.6.087, Charles, 5 décembre 2026 : « le mode Campus existe ? » ; tranché : Campus d'office,
 * rien à choisir). Les espaces étudiant et enseignant ne lisent ni les couleurs de l'école ni le thème de chacun (ils sont derrière
 * le mur) : ils posaient le Classic de la maison. Ils prennent désormais le dessin de Campus (data-theme="campus") et ses couleurs
 * (gris neutre, dominante jaune), avant le premier rendu. */
import { poser, DEFAUT, COULEURS_CAMPUS } from './couleurs.js';

export function poserCampus() {
  try {
    window.__lucieThemeImpose = 'campus';   // chargerCouleurs (relais de l'espace enseignant) le respecte
    document.documentElement.dataset.mode = 'clair';
    document.documentElement.dataset.theme = 'campus';
    poser(DEFAUT);
    poser(COULEURS_CAMPUS);
  } catch { /* rendu serveur */ }
}
