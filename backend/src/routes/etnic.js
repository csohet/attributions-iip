// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * Configuration → ETNIC : les traductions de codes et les numéros de l'ETNIC.
 * Lecture : la direction et les rôles qui lisent la Configuration ; écriture : la direction.
 */
import { Router } from 'express';
import { authRequired, roleRequired } from '../middleware/auth.js';
import { anneeActive } from '../lib/portailValorisation.js';
import { lireTraductions, ecrireTraduction, confirmerPropositions, lireIdentifiants, ecrireIdentifiant, bilanEtnic, OBJETS } from '../lib/etnic.js';

const r = Router();
const garde = [authRequired, roleRequired('admin')];
const auteur = req => req.user?.nom_complet || req.user?.email || null;
const erreur = (res, e) => res.status(e.status || 500).json({ error: e.message });

r.get('/bilan', ...garde, (req, res) => {
  try { res.json(bilanEtnic(req.query.annee || anneeActive())); } catch (e) { erreur(res, e); }
});

r.get('/traductions', ...garde, (req, res) => {
  try { res.json(lireTraductions()); } catch (e) { erreur(res, e); }
});

r.put('/traductions/:famille', ...garde, (req, res) => {
  try {
    const { valeur, code } = req.body || {};
    ecrireTraduction(req.params.famille, String(valeur ?? ''), code, auteur(req));
    res.json({ ok: true });
  } catch (e) { erreur(res, e); }
});

r.post('/traductions/:famille/confirmer', ...garde, (req, res) => {
  try { res.json({ ok: true, confirmees: confirmerPropositions(req.params.famille, auteur(req)) }); } catch (e) { erreur(res, e); }
});

r.get('/objets', ...garde, (req, res) => res.json(OBJETS));

r.get('/numeros/:objet', ...garde, (req, res) => {
  try {
    res.json(lireIdentifiants(req.params.objet, { annee: req.query.annee || anneeActive(),
      section: req.query.section || null, q: String(req.query.q || '').trim() }));
  } catch (e) { erreur(res, e); }
});

r.put('/numeros/:objet', ...garde, (req, res) => {
  try {
    const { cle, valeur, annee } = req.body || {};
    ecrireIdentifiant(req.params.objet, String(cle ?? ''), valeur, { annee: annee || anneeActive(), par: auteur(req) });
    res.json({ ok: true });
  } catch (e) { erreur(res, e); }
});

export default r;
