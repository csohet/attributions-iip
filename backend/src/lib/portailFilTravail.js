// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LE SECOND FIL DU PORTAIL (3.5.704) — voir lib/portailFil.js. Il ouvre sa propre connexion à la base (db/index.js), planifie le
   relevé et les dépôts (planifierPortail) et répond aux gestes que Lucie lui transmet. */
import { parentPort } from 'node:worker_threads';
import { planifierPortail, deposerBientot, ouvrirApercu, ouvrirApercuEnseignant, etatEspaceEnseignant } from './portailSync.js';
import { etatCharge, lancerSonde } from './charge.js';

const GESTES = {
  bientot: () => { deposerBientot(); return true; },
  ouvrirApercu: (id, par) => ouvrirApercu(id, par),
  ouvrirApercuEnseignant: (...a) => ouvrirApercuEnseignant(...a),
  etatEspaceEnseignant: (...a) => etatEspaceEnseignant(...a),
  etatCharge: () => etatCharge(),
};

parentPort.on('message', async m => {
  const g = GESTES[m?.nom];
  try {
    if (!g) throw new Error(`Geste inconnu : ${m?.nom}`);
    parentPort.postMessage({ id: m.id, valeur: await g(...(m.args || [])) });
  } catch (e) { parentPort.postMessage({ id: m.id, erreur: e.message }); }
});

lancerSonde();
planifierPortail();
