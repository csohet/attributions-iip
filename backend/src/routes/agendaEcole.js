// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// Lucie — L'AGENDA DE L'ÉCOLE. Moteur : lib/agendaEcole.js.
// Lire : tout compte. Peindre l'établissement (cours, fermeture, jours fermés) : direction et direction adjointe.
// Forcer une section : la direction, et la coordination pour ses sections.
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired } from '../middleware/auth.js';
import { nomEcranDuCompte } from '../lib/nom.js';
import { anneeDeTravail } from '../helpers/annee.js';
import {
  migrerAgenda, agenda, peindreFermeture, peindreCours, poserJourFerme, retirerJourFerme, forcerSection, journalAgenda,
  reprendreCongesModule, PEINT_ETABLISSEMENT, plus, aligner,
  avecGeste, gestesRecents, defaireGeste,
} from '../lib/agendaEcole.js';
import { reglage, feriesDe, anneeDe } from '../lib/tempsTravail.js';
import { besoins } from '../lib/besoinsEcole.js';
import { moments, chaleur, TYPES_MOMENT, NATURES, NATURE_DU_TYPE, DOMAINES, POUR, ecrireMoment, retirerMoment, ecrireSerie, retirerSerie, exceptionSerie } from '../lib/ligneTemps.js';

import * as PERIM from '../lib/perimetreSection.js';

try { migrerAgenda(); } catch (e) { console.error('[agenda] migration', e.message); }

const r = Router();
// Une année lisible, sinon celle de travail.
const annee = req => { const a = String(req.query.annee || req.body?.annee || ''); return /^\d{4}-\d{4}$/.test(a) ? a : anneeDeTravail(req); };
const nomDe = u => { const x = db.prepare('SELECT nom_complet, email FROM utilisateur WHERE id = ?').get(u.id); return nomEcranDuCompte(x?.nom_complet, x?.email) || u.email; };
const faute = (res, e) => res.status(e.status || 500).json({ error: e.message });
const direction = (req, res) => { if (PEINT_ETABLISSEMENT.includes(req.user.role)) return true; res.status(403).json({ error: 'Réservé à la direction et à la direction adjointe.' }); return false; };

/* TOUT CE QUI EST ORGANISÉ, LU DANS LUCIE (Charles, 13 décembre 2026 : « il faut lire dans Lucie tout ce qui est organisé ») :
   par semaine, les réunions (suivi d'équipe), les échéances de l'échéancier et l'équipe du secrétariat (présents, tension).
   Qui voit tout (direction, secrétariat) voit tout ; les autres, les réunions où ils sont et les échéances de leurs sections. */
const VOIT_TOUT = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur'];
const essai = (f, d) => { try { return f(); } catch { return d; } };
function organise(an, semaines, user, sessions = []) {
  const lundi = d => { const x = new Date(`${String(d).slice(0, 10)}T00:00:00Z`); const w = (x.getUTCDay() + 6) % 7; return plus(String(d).slice(0, 10), -w); };
  const idx = new Map(semaines.map((l, i) => [l, i]));
  const reunions = semaines.map(() => []), echeances = semaines.map(() => []);
  const tout = VOIT_TOUT.includes(user?.role);
  const rs = essai(() => db.prepare(`SELECT r.id, r.titre, r.genre, r.date_seance d, r.heure_seance h, r.section FROM reunion r WHERE r.annee_scolaire = ?
    ${tout ? '' : `AND (r.organisateur_user_id = ? OR EXISTS (SELECT 1 FROM reunion_participant rp WHERE rp.reunion_id = r.id AND rp.user_id = ?))`}`)
    .all(...(tout ? [an] : [an, user.id, user.id])), []);
  for (const x of rs) { const i = idx.get(lundi(x.d)); if (i != null) reunions[i].push({ id: x.id, titre: x.titre, genre: x.genre, date: String(x.d).slice(0, 10), heure: x.h || '', section: x.section || '' }); }
  let es = essai(() => db.prepare(`SELECT e.id, e.date_due d, e.statut, COALESCE(e.libelle_override, t.libelle) libelle FROM echeance e LEFT JOIN echeance_type t ON t.id = e.type_id
    WHERE e.annee_scolaire = ? AND e.statut NOT IN ('annule', 'sans_objet')`).all(an), []);
  if (!tout) { const v = new Set(essai(() => { const { clauseEcheance } = PERIM; const c = clauseEcheance(user, 'e'); return db.prepare(`SELECT e.id FROM echeance e WHERE e.annee_scolaire = ? ${c.sql}`).all(an, ...c.p).map(x => x.id); }, [])); es = es.filter(e => v.has(e.id)); }
  for (const x of es) { const i = idx.get(lundi(x.d)); if (i != null) echeances[i].push({ id: x.id, libelle: x.libelle, date: String(x.d).slice(0, 10), statut: x.statut }); }
  let equipe = null;
  if (tout) {
    const b = essai(() => besoins(an), null);
    if (b) { const m = new Map(b.semaines.map(x => [x.lundi, x])); equipe = semaines.map(l => { const x = m.get(l); return x ? { presents: x.presents, niveau: x.niveau, conge: x.conge, examens: x.examens } : null; });
      equipe.presents_min = reglage(an).presents_min; }
  }
  return { reunions, echeances, equipe, presents_min: tout ? reglage(an).presents_min : null, tranches: tout ? tranches(an, semaines, sessions) : null };
}

/* LES BESOINS DU MATIN, DE L'APRÈS-MIDI ET DU SOIR (Charles, 13 décembre 2026 : « trois lignes de tendance »). Par semaine et par
   tranche : l'activité de l'école (séances de l'horaire et épreuves qui touchent la tranche), les jours où il y en a, et ceux où
   personne du secrétariat n'est prévu dans la tranche (découverts). */
const TRANCHES = [['matin', 7 * 60, 12 * 60], ['aprem', 12 * 60, 17 * 60], ['soir', 17 * 60, 21 * 60 + 30]];
const mn = h => { const m = /^(\d{1,2}):(\d{2})/.exec(String(h || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function tranches(an, semaines, sessions) {
  const fin = plus(semaines[semaines.length - 1], 6);
  const cols = essai(() => db.prepare('PRAGMA table_info(horaire_seance)').all().map(c => c.name), []);
  const annule = cols.includes('annule') ? 'AND COALESCE(annule, 0) = 0' : '';
  const seances = essai(() => db.prepare(`SELECT date, heure_debut a, heure_fin b FROM horaire_seance WHERE date >= ? AND date <= ? ${annule}`).all(semaines[0], fin), []);
  // date → tranche → activité
  const act = new Map();
  const ajoute = (d, a, b) => { if (a == null) return; if (b == null || b <= a) b = a + 120;
    for (const [k, x, y] of TRANCHES) if (a < y && b > x) { const m = act.get(d) || {}; m[k] = (m[k] || 0) + 1; act.set(d, m); } };
  for (const x of seances) ajoute(String(x.date).slice(0, 10), mn(x.a), mn(x.b));
  for (const w of sessions || []) for (const it of w.items || []) if (it.quoi === 'epreuve') ajoute(it.date, mn(it.heure) ?? 8 * 60, (mn(it.heure) ?? 8 * 60) + 180);
  // date → tranche → présents du secrétariat
  const gens = essai(() => db.prepare('SELECT utilisateur_id id FROM tt_personne WHERE actif = 1').all(), []);
  const pres = new Map();
  for (const g of gens) for (const s of essai(() => anneeDe(g.id, an), [])) {
    if (s.statut !== 'travail') continue;
    (s.jours || []).forEach((j, i) => {
      if (!j || j.recup || mn(j.debut) == null) return;
      const a = mn(j.debut), b = mn(j.fin), d = plus(s.lundi, i);
      for (const [k, x, y] of TRANCHES) if (a < y && b > x) { const m = pres.get(d) || {}; m[k] = (m[k] || 0) + 1; pres.set(d, m); }
    });
  }
  return semaines.map(l => {
    const o = {};
    for (const [k] of TRANCHES) {
      let activite = 0, jours = 0, decouverts = 0, presents = 0;
      for (let i = 0; i < 6; i++) { const d = plus(l, i), n = act.get(d)?.[k] || 0, p = pres.get(d)?.[k] || 0;
        presents += p; if (n) { activite += n; jours += 1; if (!p) decouverts += 1; } }
      o[k] = { activite, jours, decouverts, presents };
    }
    return o;
  });
}

r.get('/', authRequired, (req, res) => {
  const an = annee(req);
  try { reprendreCongesModule(an); } catch (e) { console.error('[agenda] reprise', e.message); }
  const ag = agenda(an, { user: req.user, presentsMin: reglage(an).presents_min });
  const f = feriesDe(an);
  res.json({ ...ag, ...organise(an, ag.semaines, req.user, ag.sessions), moments: moments(an, { user: req.user }), chaleur: chaleur(an), types_moment: TYPES_MOMENT, natures: NATURES, nature_du_type: NATURE_DU_TYPE, domaines: DOMAINES, pour: POUR,
    feries: Object.fromEntries([...f].filter(([d]) => d >= ag.semaines[0] && d <= plus(ag.semaines[51], 6))) });
});
r.put('/fermeture', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { avecGeste(() => peindreFermeture(annee(req), req.body?.lundis, req.body?.fermeture || null, req.body?.libelle, nomDe(req.user))); res.json({ ok: true }); } catch (e) { faute(res, e); }
});
r.put('/cours', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { res.json(avecGeste(() => peindreCours(annee(req), req.body?.lundis, req.body?.type, req.body?.label, nomDe(req.user)))); } catch (e) { faute(res, e); }
});
// ALIGNER LES COURS SUR LA FERMETURE : simulation d'abord (`ecrire: false`), la direction confirme.
r.post('/aligner', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { res.json(avecGeste(() => aligner(annee(req), nomDe(req.user), req.body?.ecrire === true, req.body?.ids ?? null))); } catch (e) { faute(res, e); }
});
r.put('/jour-ferme/:date', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { poserJourFerme(annee(req), req.params.date, req.body?.libelle, nomDe(req.user)); res.json({ ok: true }); } catch (e) { faute(res, e); }
});
r.delete('/jour-ferme/:date', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { retirerJourFerme(annee(req), req.params.date, nomDe(req.user)); res.json({ ok: true }); } catch (e) { faute(res, e); }
});
r.put('/section', authRequired, (req, res) => {
  try { avecGeste(() => forcerSection(annee(req), String(req.body?.section || ''), req.body?.lundis, req.body?.etat || null, req.user, nomDe(req.user))); res.json({ ok: true }); } catch (e) { faute(res, e); }
});
// LES ÉLÉMENTS : un moment daté, ou une série qui revient ; la direction les pose.
r.post('/moments', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { res.json({ id: ecrireMoment(annee(req), req.body || {}, nomDe(req.user)) }); } catch (e) { faute(res, e); }
});
r.delete('/moments/:id', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { retirerMoment(req.params.id); res.json({ ok: true }); } catch (e) { faute(res, e); }
});
r.post('/series', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { res.json({ id: ecrireSerie(annee(req), req.body || {}, nomDe(req.user)) }); } catch (e) { faute(res, e); }
});
r.delete('/series/:id', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { retirerSerie(req.params.id); res.json({ ok: true }); } catch (e) { faute(res, e); }
});
r.put('/series/:id/exception', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { exceptionSerie(req.params.id, String(req.body?.date || ''), req.body?.nouvelle || null, nomDe(req.user)); res.json({ ok: true }); } catch (e) { faute(res, e); }
});
// DÉFAIRE UN GESTE : les derniers gestes de l'agenda, et le retour de l'un d'eux. La direction (qui peint l'école).
r.get('/gestes', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  res.json(gestesRecents(annee(req)));
});
r.post('/gestes/:geste/defaire', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  try { res.json(defaireGeste(annee(req), String(req.params.geste), nomDe(req.user))); } catch (e) { faute(res, e); }
});
r.get('/journal', authRequired, (req, res) => {
  if (!direction(req, res)) return;
  res.json(journalAgenda(annee(req)));
});

export default r;
