// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LA CONSERVATION DES DONNÉES — l'aperçu et les durées (3.6.073). Direction : lire et régler ; la lecture de la
   Configuration voit sans changer. Rien ne s'efface ici. */
import { Router } from 'express';
import { authRequired } from '../middleware/auth.js';
import { litLaConfiguration } from '../middleware/permissions.js';
import { apercu, reglerDurees } from '../lib/conservation.js';

const r = Router();
const DIRECTION = ['admin', 'directeur', 'directeur_adjoint'];
const direction = (req, res, next) => (DIRECTION.includes(req.user?.role) || (req.method === 'GET' && litLaConfiguration(req.user)) ? next()
  : res.status(403).json({ error: 'Réservé à la direction.' }));

r.get('/', authRequired, direction, (req, res) => res.json(apercu()));
r.put('/', authRequired, direction, (req, res) => {
  try { reglerDurees(req.body?.durees || {}, req.user?.nom || req.user?.email); res.json(apercu()); }
  catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
export default r;
