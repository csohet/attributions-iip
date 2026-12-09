// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * Configuration → Échanges → Dossiers pédagogiques (FWB) : la base relevée sur le site du CPEONS.
 * Lire : la direction et les rôles qui lisent la Configuration ; relever à la demande : la direction.
 */
import { Router } from 'express';
import { authRequired, roleRequired } from '../middleware/auth.js';
import { relireSiBesoin, bilanDossiers, chercherDossiers, ficheDossier, ficheLucie, fichierDossier, releverDossiers, releveEnCours } from '../lib/dossiersFwb.js';

const r = Router();
const garde = [authRequired, roleRequired('admin')];
const erreur = (res, e) => res.status(e.status || 500).json({ error: e.message });

r.get('/bilan', ...garde, (req, res) => { try { res.json(bilanDossiers()); } catch (e) { erreur(res, e); } });

r.get('/', ...garde, (req, res) => {
  try {
    const { q, type, archive, nos, plein, page } = req.query;
    res.json(chercherDossiers({ q, type, archive, nos: nos === '1', plein: plein === '1', page: Math.max(0, Number(page) || 0) }));
  } catch (e) { erreur(res, e); }
});

/* Relever maintenant : la liste entière, puis toutes les fiches à relire et leurs Word. Le relevé tourne en arrière-plan ; l'écran relit le bilan. */
r.post('/relever', ...garde, (req, res) => {
  if (releveEnCours()) return res.json({ ok: true, deja: true });
  releverDossiers({ par: req.user?.nom_complet || req.user?.email, liste: true, tout: true })
    .catch(e => console.error('[dossiers FWB] relevé demandé :', e.message));
  res.json({ ok: true });
});

// Un dossier déjà dans Lucie (seconde source), lu en direct.
r.get('/lucie/:ue/:annee', ...garde, (req, res) => {
  const d = ficheLucie(Number(req.params.ue), req.params.annee);
  if (!d) return res.status(404).json({ error: 'Unité inconnue.' });
  res.json(d);
});

r.get('/:id/fichier', ...garde, (req, res) => {
  const f = fichierDossier(Number(req.params.id));
  if (!f) return res.status(404).json({ error: 'Le fichier de ce dossier n’a pas encore été relevé.' });
  const ext = f.nom.split('.').pop().toLowerCase();
  res.type(ext === 'pdf' ? 'application/pdf' : ext === 'doc' ? 'application/msword'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.nom)}`);
  res.send(f.contenu);
});

r.get('/:id', ...garde, async (req, res) => {
  await relireSiBesoin(Number(req.params.id));
  const d = ficheDossier(Number(req.params.id));
  if (!d) return res.status(404).json({ error: 'Dossier inconnu.' });
  res.json(d);
});

export default r;
