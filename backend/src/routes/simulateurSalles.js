/**
 * LE SIMULATEUR DES SALLES DU CAMPUS — routes (`/api/simulateur-salles`). Métier : `lib/simulateurSalles.js`.
 *
 * `GET /public/:jeton` est PUBLIC : c'est la porte des collègues de la HELB, qui n'ont pas de compte Lucie. Le jeton fait foi,
 * il ne rend que la simulation (des cours, des salles, des effectifs : aucune donnée personnelle). « Nouveau lien » coupe l'ancien.
 * Le reste (déposer l'export, lister, créer ou couper le lien, retirer) : direction et secrétariat.
 */
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired, roleRequired } from '../middleware/auth.js';
import { migrerSimulateurSalles, composerSimulation, nouveauLienSalles, revoquerLienSalles, lienActifSalles, simulationDuJeton, simulationAJour, MOTEUR } from '../lib/simulateurSalles.js';

try { migrerSimulateurSalles(); } catch (e) { console.error('[migration] simulateur des salles :', e.message); }

const r = Router();
const base = () => (process.env.LUCIE_URL || 'https://www.lucie-iip.be').replace(/\/+$/, '');
const qui = req => req.user?.nom || req.user?.email || 'Lucie';
const gerer = [authRequired, roleRequired('admin', 'editeur')];
const anneeActive = () => db.prepare('SELECT code FROM annee_scolaire WHERE active = 1').get()?.code;

const classeur = (b64, quoi) => {
  const s = String(b64 || '').replace(/^data:[^,]*,/, '');
  if (!s) return null;
  let buf; try { buf = Buffer.from(s, 'base64'); } catch { buf = null; }
  if (!buf || buf.length < 100 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error(`${quoi} n’est pas un classeur Excel (.xlsx).`);
  return buf;
};

// La porte publique, AVANT les routes paramétriques. Même réponse pour un jeton faux ou coupé : rien ne se devine.
r.get('/public/:jeton', async (req, res) => {
  const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  const v = simulationDuJeton(req.params.jeton, { code: req.get('X-Code-Acces') || '', ip });
  if (v.refus === 'code') return res.status(401).json({ code_requis: true });
  if (v.refus === 'code_faux') return res.status(401).json({ code_requis: true, error: 'Ce code n’est pas le bon.' });
  if (v.refus === 'trop') return res.status(429).json({ code_requis: true, error: 'Trop d’essais. Réessayez dans un quart d’heure.' });
  const s = v.simulation && await simulationAJour(v.simulation.id);
  if (!s) return res.status(404).json({ error: 'Ce lien n’existe pas ou a été remplacé. Demandez le nouveau lien à l’Institut Ilya Prigogine.' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ nom: s.nom, cree_le: s.cree_le, donnees: JSON.parse(s.donnees) });
});

r.get('/', ...gerer, (req, res) => {
  const l = db.prepare('SELECT id, nom, annee_scolaire, resume, cree_par, cree_le, compose_le, fichier_export IS NOT NULL AS garde FROM salles_simulation ORDER BY id DESC').all();
  res.json(l.map(x => ({ ...x, resume: x.resume ? JSON.parse(x.resume) : null, lien: lienActifSalles(x.id) })));
});

r.post('/import', ...gerer, async (req, res) => {
  const nom = String(req.body?.nom || '').trim();
  if (!nom) return res.status(400).json({ error: 'Donnez un nom à la simulation (par exemple « Erasme, Q1 2026-2027 »).' });
  let exportBuf, helbBuf;
  try { exportBuf = classeur(req.body?.export, 'L’export Hyperplanning'); helbBuf = classeur(req.body?.helb, 'Le fichier des inscrits de la HELB'); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  if (!exportBuf) return res.status(400).json({ error: 'Déposez l’export Hyperplanning des locaux.' });
  const annee = req.body?.annee || anneeActive();
  try {
    const { resume, donnees } = await composerSimulation({ exportBuf, helbBuf, annee });
    if (req.body?.simulation) return res.json({ simulation: true, resume });
    const id = db.prepare(`INSERT INTO salles_simulation (nom, annee_scolaire, resume, donnees, cree_par, fichier_export, fichier_helb, moteur, compose_le)
      VALUES (?,?,?,?,?,?,?,?,datetime('now'))`).run(nom, annee, JSON.stringify(resume), JSON.stringify(donnees), qui(req), exportBuf, helbBuf || null, MOTEUR).lastInsertRowid;
    res.json({ ok: true, id, resume });
  } catch (e) { res.status(400).json({ error: `${e.quoi || 'Le fichier'} ne se lit pas : ${e.message}` }); }
});

r.get('/:id', ...gerer, async (req, res) => {
  const s = await simulationAJour(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Simulation introuvable.' });
  res.json({ nom: s.nom, cree_le: s.cree_le, donnees: JSON.parse(s.donnees) });
});

r.post('/:id/lien', ...gerer, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM salles_simulation WHERE id = ?').get(id)) return res.status(404).json({ error: 'Simulation introuvable.' });
  const code = String(req.body?.code || '').trim();
  if (code && code.replace(/[\s./\-_]/g, '').length < 4) return res.status(400).json({ error: 'Le code d’accès doit compter au moins 4 caractères.' });
  const jeton = nouveauLienSalles(id, qui(req), code);
  res.json({ ok: true, url: `${base()}/salles/${jeton}`, code: !!code });
});

r.delete('/:id/lien', ...gerer, (req, res) => res.json({ ok: true, coupes: revoquerLienSalles(Number(req.params.id)) }));

r.delete('/:id', ...gerer, (req, res) => {
  const id = Number(req.params.id);
  revoquerLienSalles(id);
  res.json({ ok: true, retirees: db.prepare('DELETE FROM salles_simulation WHERE id = ?').run(id).changes });
});

export default r;
