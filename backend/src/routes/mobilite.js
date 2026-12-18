import { Router } from 'express';
import { authRequired, getUserSections } from '../middleware/auth.js';
import db from '../db/index.js';
import { mobilitesDe, poserMobilite, retirerMobilite } from '../lib/mobilite.js';

const r = Router();
const ECRIT = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur'];
const LIT = [...ECRIT, 'coordination'];
const qui = req => req.user?.nom || req.user?.email || null;
const permis = (req, etudId) => {
  if (!LIT.includes(req.user?.role)) return false;
  if (req.user.role !== 'coordination') return true;
  const secs = getUserSections(req.user);
  if (!secs) return true;
  const s = db.prepare('SELECT section_rattachement s FROM etudiant WHERE id = ?').get(Number(etudId))?.s;
  return !s || secs.includes(s);
};

r.get('/etudiant/:id', authRequired, (req, res) => {
  if (!permis(req, req.params.id)) return res.status(403).json({ error: 'Accès refusé.' });
  res.json({ periodes: mobilitesDe(req.params.id), peut_ecrire: ECRIT.includes(req.user.role) });
});

r.post('/etudiant/:id', authRequired, async (req, res) => {
  if (!ECRIT.includes(req.user?.role)) return res.status(403).json({ error: 'Réservé au secrétariat et à la direction.' });
  const b = req.body || {};
  const out = await poserMobilite({ etudId: req.params.id, du: b.du, au: b.au, programme: b.programme, remarque: b.remarque, par: qui(req) });
  if (out.erreur) return res.status(400).json({ error: out.erreur });
  res.json(out);
});

r.delete('/:id', authRequired, (req, res) => {
  if (!ECRIT.includes(req.user?.role)) return res.status(403).json({ error: 'Réservé au secrétariat et à la direction.' });
  const out = retirerMobilite({ id: req.params.id, motif: req.body?.motif || req.query.motif, par: qui(req) });
  if (out.erreur) return res.status(400).json({ error: out.erreur });
  res.json(out);
});

export default r;
