// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/* LA VISITE DES COPIES SUR CRÉNEAUX (3.5.861) — le professeur du cours et l'administration (accesCours : attributions, coordination
   de la section, direction, secrétariat). Métier : lib/visitesCopies.js. */
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired } from '../middleware/auth.js';
import { anneeDeTravail } from '../helpers/annee.js';
import { accesCours } from './mesCours.js';
import { plagesDuCours, etudiantsDuCoursVisite, poserPlage, retirerPlage, reserver, annulerReservation } from '../lib/visitesCopies.js';
import { envoyer } from '../lib/messagesEtudiants.js';

const r = Router();
// Les plages changent : l'espace des étudiants se redépose au prochain passage (3.5.862).
const redeposer = () => import('../lib/portailSync.js').then(m => m.deposerBientot?.()).catch(() => {});
const qui = req => req.user?.nom_complet || req.user?.nom || req.user?.email || null;
const fr = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const plageDe = id => db.prepare('SELECT * FROM visite_plage WHERE id = ? AND retire_le IS NULL').get(Number(id));
function permis(req, res, cours, annee) {
  const d = accesCours(req, cours, annee);
  if (!d) { res.status(403).json({ error: 'Ce cours n’est ni dans vos attributions, ni dans votre périmètre.' }); return null; }
  return d;
}

r.get('/cours/:cours', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req), session = Number(req.query.session) === 2 ? 2 : 1;
  const d = permis(req, res, req.params.cours, annee); if (!d) return;
  res.json({ ue_num: d.ueNum, plages: plagesDuCours(annee, req.params.cours, session),
    etudiants: etudiantsDuCoursVisite(annee, d.ueNum, req.params.cours, session) });
});
r.post('/cours/:cours/plage', authRequired, (req, res) => {
  const annee = req.body?.annee || anneeDeTravail(req), session = Number(req.body?.session) === 2 ? 2 : 1;
  const d = permis(req, res, req.params.cours, annee); if (!d) return;
  const t = poserPlage({ annee, session, ueNum: d.ueNum, coursCode: req.params.cours, b: req.body || {}, par: qui(req) });
  if (t.erreur) return res.status(400).json({ error: t.erreur });
  redeposer(); res.json(t);
});
r.put('/plage/:id', authRequired, (req, res) => {
  const p = plageDe(req.params.id); if (!p) return res.status(404).json({ error: 'Plage introuvable.' });
  if (!permis(req, res, p.cours_code, p.annee_scolaire)) return;
  const t = poserPlage({ id: p.id, annee: p.annee_scolaire, session: p.session, ueNum: p.ue_num, coursCode: p.cours_code, b: req.body || {}, par: qui(req) });
  if (t.erreur) return res.status(400).json({ error: t.erreur });
  res.json(t);
});
r.delete('/plage/:id', authRequired, (req, res) => {
  const p = plageDe(req.params.id); if (!p) return res.status(404).json({ error: 'Plage introuvable.' });
  if (!permis(req, res, p.cours_code, p.annee_scolaire)) return;
  const t = retirerPlage(p.id, qui(req));
  if (t.erreur) return res.status(409).json({ error: t.erreur });
  res.json(t);
});
/* OUVRIR LES INSCRIPTIONS ET PRÉVENIR : `qui` = 'echec' (les étudiants en échec du cours, prioritaires) ou 'tous'. */
r.post('/plage/:id/ouvrir', authRequired, (req, res) => {
  const p = plageDe(req.params.id); if (!p) return res.status(404).json({ error: 'Plage introuvable.' });
  const d = permis(req, res, p.cours_code, p.annee_scolaire); if (!d) return;
  db.prepare("UPDATE visite_plage SET ouverte_le = COALESCE(ouverte_le, datetime('now')), ouverte_par = COALESCE(ouverte_par, ?) WHERE id = ?").run(qui(req), p.id);
  const tous = etudiantsDuCoursVisite(p.annee_scolaire, p.ue_num, p.cours_code, p.session);
  const cible = (req.body?.qui === 'tous' ? tous : tous.filter(e => e.echec)).map(e => e.id);
  if (!cible.length) { redeposer(); return res.json({ ok: true, prevenus: 0 }); }
  const cours = db.prepare('SELECT cours_nom FROM cours WHERE cours_code = ? AND annee_scolaire = ? LIMIT 1').get(p.cours_code, p.annee_scolaire)?.cours_nom || '';
  const corps = [`La visite des copies du cours ${p.cours_code} ${cours} a lieu le ${fr(p.date)}, de ${p.debut} à ${p.fin}${p.lieu ? `, ${p.lieu}` : ''}.`,
    p.message || null,
    `Réservez votre créneau (${p.duree_min} minutes) dans votre espace : Mes démarches → Visite des copies.`].filter(Boolean).join('\n\n');
  // L'envoi au nom de la direction ou du secrétariat ; un professeur écrit à ses étudiants (règle des messages).
  const t = envoyer({ objet: `Visite des copies — ${p.cours_code}`, corps, critere: { etudiants: cible }, importance: 'info', icone: 'calendrier' },
    req.user, qui(req), p.annee_scolaire);
  if (t.erreur) return res.status(400).json({ error: t.erreur });
  redeposer(); res.json({ ok: true, prevenus: t.n });
});
r.post('/plage/:id/reservation', authRequired, (req, res) => {
  const p = plageDe(req.params.id); if (!p) return res.status(404).json({ error: 'Plage introuvable.' });
  if (!permis(req, res, p.cours_code, p.annee_scolaire)) return;
  const t = reserver({ plageId: p.id, etudId: req.body?.etudiant_id, heure: String(req.body?.heure || ''), par: qui(req) });
  if (t.erreur) return res.status(400).json({ error: t.erreur });
  res.json(t);
});
r.delete('/reservation/:id', authRequired, (req, res) => {
  const x = db.prepare('SELECT r.id, p.cours_code, p.annee_scolaire FROM visite_reservation r JOIN visite_plage p ON p.id = r.plage_id WHERE r.id = ?').get(Number(req.params.id));
  if (!x) return res.status(404).json({ error: 'Réservation introuvable.' });
  if (!permis(req, res, x.cours_code, x.annee_scolaire)) return;
  res.json(annulerReservation(x.id, qui(req)));
});
export default r;
