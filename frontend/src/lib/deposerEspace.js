// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE NUAGE : déposer une pièce Word de la circulaire (EA12, annexes) dans l'espace enseignant d'un membre du personnel.
 * Le serveur la rend en PDF, la garde au registre des envois et l'espace la reprend dans « Documents ».
 */
import { authHeaders } from './api.js';
import { demander, informer } from './dialogue.jsx';

async function deposer(route, corps, quoi, qui) {
  if (!(await demander({ titre: `Déposer ${quoi} dans l’espace enseignant`,
    message: `Le PDF paraîtra dans l’espace de ${qui || 'ce membre du personnel'}, rubrique « Documents » ; il pourra l’ouvrir et en accuser réception.`,
    confirmer: 'Déposer' }))) return false;
  const r = await fetch(route, { method: 'POST', headers: authHeaders(), body: corps ? JSON.stringify(corps) : undefined });
  const j = await r.json().catch(() => ({}));
  informer(r.ok ? `✓ ${j.message}` : `❌ ${j.error || 'Dépôt refusé.'}`);
  return r.ok;
}
export const deposerEa12 = (id, qui) => deposer(`/api/ea12/${id}/espace`, null, 'l’EA12', qui);
export const deposerAnnexe = (annexe, { professeur_id, annee, mois }, qui) =>
  deposer(`/api/formulaires/${annexe.cle}/espace`, { professeur_id, annee, ...(annexe.mois ? { mois } : {}) }, `« ${annexe.titre} »`, qui);
