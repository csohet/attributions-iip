// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) LE QUESTIONNAIRE DE FIN D'UE (3.5.830) — Gestion → Qualité → Questionnaires. Le métier : lib/questionnaireUE.js.
//   · le modèle : lu par tous ceux qui lisent les résultats ; écrit par la direction et la conseillère qualité ;
//   · les résultats : direction et qualité (toutes les UE), coordination (ses sections), enseignant (les UE où il a une attribution).
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired, getUserSections } from '../middleware/auth.js';
import { anneeDeTravail } from '../helpers/annee.js';
import { modele, ecrireModele, resultats } from '../lib/questionnaireUE.js';

const r = Router();
const TOUT = ['admin', 'directeur', 'directeur_adjoint', 'conseiller_qualite', 'editeur'];
const ECRIT = ['admin', 'directeur', 'directeur_adjoint', 'conseiller_qualite'];

/** Les UE que le compte peut lire (null = toutes). */
function uesPermises(user, annee) {
  if (TOUT.includes(user?.role)) return null;
  const ues = new Set();
  if (user?.role === 'coordination') {
    const secs = getUserSections(user);
    if (!secs) return null;
    for (const s of secs) for (const u of db.prepare('SELECT ue_num FROM ue WHERE annee_scolaire = ? AND section = ?').all(annee, s)) ues.add(u.ue_num);
  }
  if (user?.professeur_id) for (const a of db.prepare('SELECT DISTINCT ue_num FROM attribution WHERE annee_scolaire = ? AND professeur_id = ?').all(annee, user.professeur_id)) ues.add(a.ue_num);
  return ues;
}

r.get('/modele', authRequired, (req, res) => res.json({ ...modele(), ecrire: ECRIT.includes(req.user?.role) }));
r.put('/modele', authRequired, (req, res) => {
  if (!ECRIT.includes(req.user?.role)) return res.status(403).json({ error: 'Le modèle se règle par la direction et la conseillère qualité.' });
  try { res.json(ecrireModele(req.body || {}, req.user?.nom || req.user?.email)); }
  catch (e) { res.status(e.statut || 500).json({ error: e.message }); }
});
r.get('/resultats', authRequired, (req, res) => {
  const annee = String(req.query.annee || anneeDeTravail(req));
  const ues = uesPermises(req.user, annee);
  if (ues && !ues.size) return res.json({ ...resultats(annee, new Set()), ues: [] });
  res.json(resultats(annee, ues));
});

export default r;
