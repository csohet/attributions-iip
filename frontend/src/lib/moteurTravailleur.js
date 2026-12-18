// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/** Le moteur d'horaire du campus dans un travailleur : l'écran reste vivant pendant le calcul. */
import { resoudre } from './moteurHoraire.js';

self.onmessage = e => {
  const { entree, tempsMs, poids, avant, passes } = e.data || {};
  try { self.postMessage({ ok: true, resultat: resoudre(entree, { tempsMs, poids, avant, passes, surPasse: x => self.postMessage({ passe: x }) }) }); }
  catch (x) { self.postMessage({ ok: false, erreur: x.message }); }
};
