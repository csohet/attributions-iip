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
import { migrerAttributionSalles, attributionDe, enregistrerProposition, decider, valider, rouvrir, repondre, pourLaHelb, commenterDepuisLeLien, lignesHyperplanning, classeurHyperplanning } from '../lib/attributionSalles.js';
import { lireCalendrierStages } from '../lib/stagesCalendrier.js';
import { migrerSimulateurSalles, composerSimulation, nouveauLienSalles, revoquerLienSalles, lienActifSalles, simulationDuJeton, simulationAJour, donneesServies, MOTEUR } from '../lib/simulateurSalles.js';

try { migrerSimulateurSalles(); } catch (e) { console.error('[migration] simulateur des salles :', e.message); }
try { migrerAttributionSalles(); } catch (e) { console.error('[migration] attribution des salles :', e.message); }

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
const ipDe = req => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
/** La porte du lien : le jeton et, s'il en porte un, le code. Rend l'identifiant de la simulation, ou répond le refus. */
function parLeLien(req, res) {
  const v = simulationDuJeton(req.params.jeton, { code: req.get('X-Code-Acces') || '', ip: ipDe(req) });
  if (v.refus === 'code') { res.status(401).json({ code_requis: true }); return null; }
  if (v.refus === 'code_faux') { res.status(401).json({ code_requis: true, error: 'Ce code n’est pas le bon.' }); return null; }
  if (v.refus === 'trop') { res.status(429).json({ code_requis: true, error: 'Trop d’essais. Réessayez dans un quart d’heure.' }); return null; }
  if (!v.simulation) { res.status(404).json({ error: 'Ce lien n’existe pas ou a été remplacé. Demandez le nouveau lien à l’Institut Ilya Prigogine.' }); return null; }
  return v.simulation.id;
}
r.get('/public/:jeton', async (req, res) => {
  const id = parLeLien(req, res); if (id == null) return;
  const s = await simulationAJour(id);
  if (!s) return res.status(404).json({ error: 'Ce lien n’existe pas ou a été remplacé. Demandez le nouveau lien à l’Institut Ilya Prigogine.' });
  res.setHeader('Cache-Control', 'private, no-store');
  // LA PROPOSITION DE SALLES (3.5.928) : la HELB la lit et la commente par le même lien.
  res.json({ nom: s.nom, cree_le: s.cree_le, donnees: donneesServies(s), attribution: pourLaHelb(id) });
});
r.post('/public/:jeton/commentaire', (req, res) => {
  const id = parLeLien(req, res); if (id == null) return;
  try { res.json({ attribution: commenterDepuisLeLien(id, req.body || {}, ipDe(req)) }); }
  catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});

r.get('/', ...gerer, (req, res) => {
  const l = db.prepare(`SELECT id, nom, annee_scolaire, resume, cree_par, cree_le, compose_le, fichier_export IS NOT NULL AS garde, json_extract(stages, '$.nJours') AS stages_jours FROM salles_simulation ORDER BY id DESC`).all();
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
  // UN FICHIER DE LA HELB REFUSÉ N'EMPÊCHE PAS D'ENREGISTRER (3.5.899, Charles : « je dois importer à chaque fois, ce n'est pas
  // possible » — chaque essai échouait sur le fichier de la HELB, et rien n'était gardé, pas même l'export). La simulation se compose
  // avec l'export seul, l'avertissement dit pourquoi, et le fichier de la HELB s'ajoute ensuite à la simulation (PUT /:id/helb).
  try {
    let composee, avertissement = null;
    try { composee = await composerSimulation({ exportBuf, helbBuf, annee }); }
    catch (e) {
      if (!helbBuf || !/HELB/.test(e.quoi || '')) throw e;
      avertissement = `${e.quoi} ne se lit pas : ${e.message}. La simulation est enregistrée sans lui ; déposez le bon fichier sur la simulation (« Déposer le fichier de la HELB »).`;
      helbBuf = null; composee = await composerSimulation({ exportBuf, helbBuf: null, annee });
    }
    const { resume, donnees } = composee;
    if (req.body?.simulation) return res.json({ simulation: true, resume, avertissement });
    const id = db.prepare(`INSERT INTO salles_simulation (nom, annee_scolaire, resume, donnees, cree_par, fichier_export, fichier_helb, moteur, compose_le)
      VALUES (?,?,?,?,?,?,?,?,datetime('now'))`).run(nom, annee, JSON.stringify(resume), JSON.stringify(donnees), qui(req), exportBuf, helbBuf || null, MOTEUR).lastInsertRowid;
    res.json({ ok: true, id, resume, avertissement });
  } catch (e) { res.status(400).json({ error: `${e.quoi || 'Le fichier'} ne se lit pas : ${e.message}` }); }
});

/** Ajouter ou remplacer le fichier de la HELB d'une simulation gardée : l'export reste celui déposé. */
r.put('/:id/helb', ...gerer, async (req, res) => {
  const s = db.prepare('SELECT id, annee_scolaire, fichier_export FROM salles_simulation WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Simulation introuvable.' });
  if (!s.fichier_export) return res.status(409).json({ error: 'Cette simulation a été composée avant que Lucie garde les fichiers : composez-en une nouvelle.' });
  let helbBuf;
  try { helbBuf = classeur(req.body?.helb, 'Le fichier des inscrits de la HELB'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!helbBuf) return res.status(400).json({ error: 'Choisissez le fichier des inscrits par UE de la HELB.' });
  try {
    const { resume, donnees } = await composerSimulation({ exportBuf: s.fichier_export, helbBuf, annee: s.annee_scolaire });
    db.prepare(`UPDATE salles_simulation SET fichier_helb = ?, resume = ?, donnees = ?, moteur = ?, compose_le = datetime('now') WHERE id = ?`)
      .run(helbBuf, JSON.stringify(resume), JSON.stringify(donnees), MOTEUR, s.id);
    res.json({ ok: true, resume });
  } catch (e) { res.status(400).json({ error: `${e.quoi || 'Le fichier'} ne se lit pas : ${e.message}` }); }
});

/** LE CALENDRIER DES STAGES (3.5.934) : déposé une fois sur la simulation, lu et gardé ; la composition n'en dépend pas. */
r.put('/:id/stages', ...gerer, async (req, res) => {
  const s = db.prepare('SELECT id FROM salles_simulation WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Simulation introuvable.' });
  let buf;
  try { buf = classeur(req.body?.stages, 'Le calendrier des stages'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!buf) return res.status(400).json({ error: 'Choisissez le calendrier des stages (.xlsx).' });
  try {
    const c = await lireCalendrierStages(buf);
    db.prepare('UPDATE salles_simulation SET fichier_stages = ?, stages = ? WHERE id = ?').run(buf, JSON.stringify(c), s.id);
    res.json({ ok: true, jours: c.nJours, classes: c.classes.length, sansFormation: c.classes.filter(x => !x[1]).map(x => x[0]) });
  } catch (e) { res.status(400).json({ error: `Le calendrier des stages ne se lit pas : ${e.message}` }); }
});
r.delete('/:id/stages', ...gerer, (req, res) => {
  res.json({ ok: true, retire: db.prepare('UPDATE salles_simulation SET fichier_stages = NULL, stages = NULL WHERE id = ?').run(Number(req.params.id)).changes });
});

/* ─── L'attribution des locaux (3.5.928) ─── */
const essaye = f => (req, res) => { try { res.json(f(Number(req.params.id), req)); } catch (e) { res.status(e.status || 400).json({ error: e.message }); } };
r.get('/:id/attribution', ...gerer, essaye(id => attributionDe(id)));
r.post('/:id/attribution', ...gerer, essaye((id, req) => enregistrerProposition(id, req.body || {}, qui(req))));
r.put('/:id/attribution/decisions', ...gerer, essaye((id, req) => decider(id, req.body?.decisions, qui(req))));
r.post('/:id/attribution/valider', ...gerer, essaye((id, req) => valider(id, req.body?.mot, qui(req))));
r.post('/:id/attribution/rouvrir', ...gerer, essaye((id, req) => rouvrir(id, req.body?.motif, qui(req))));
r.post('/:id/attribution/commentaires/:cid/repondre', ...gerer, essaye((id, req) => repondre(id, Number(req.params.cid), req.body?.texte, qui(req))));
r.get('/:id/attribution/hyperplanning', ...gerer, async (req, res) => {
  try { res.json(await lignesHyperplanning(Number(req.params.id))); } catch (e) { res.status(400).json({ error: e.message }); }
});
r.get('/:id/attribution/hyperplanning.xlsx', ...gerer, async (req, res) => {
  const id = Number(req.params.id);
  const a = attributionDe(id).attribution;
  if (a?.statut !== 'valide') return res.status(409).json({ error: 'Validez d’abord la répartition : le fichier ne sort qu’après.' });
  try {
    const buf = await classeurHyperplanning(id);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Salles_a_changer_Hyperplanning_${id}.xlsx"`);
    res.send(Buffer.from(buf));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

r.get('/:id', ...gerer, async (req, res) => {
  const s = await simulationAJour(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Simulation introuvable.' });
  res.json({ nom: s.nom, cree_le: s.cree_le, donnees: donneesServies(s) });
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
