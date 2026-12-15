// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES GRILLES D'ÉVALUATION À NIVEAUX (stage). Une fiche d'évaluation peut porter une grille (`fiche_modele.grille`, clé d'un
   modèle de donnees/grilles-stage.json) au lieu de critères notés acquis par acquis. Chaque évaluateur coche un niveau par ligne ;
   Lucie calcule la note suggérée, l'évaluateur fixe sa note (0 à 20). La note va dans le carnet du cours (moyenne des stages de
   l'étudiant pour cette fiche). Règles de calcul (tranchées par la direction) :
   - capacités : moyenne par compétence (chaque compétence pèse le même poids), M 20 · A 14 · I 8 · NA 0, NO hors calcul ; plus
     d'un tiers de NO → pas de note suggérée ; NA sur une capacité essentielle → EG (0) ; I ou NA dans une compétence « cœur de
     métier » → F (9 au plus) ; un écart de plus de 2 points avec la suggestion, ou une note sous 10, se justifie ;
   - domaines (jury) : part de chaque niveau (100 · 80 · 50 · 0 %, « non applicable » hors calcul), moyenne par domaine, somme
     pondérée des domaines, sur 20.
   Le calcul est recopié à l'écran (frontend/src/lib/grillesStage.js) : qui change une règle change les deux. */
import fs from 'fs';
import path from 'path';
import db from '../db/index.js';
import { TYPES_AESI, STATUTS, STATUTS_RAPPORT, APPRECIATIONS, calculerAesi, coteStageAesi, coteUEAesi } from './grilleAesi.js';

export const MODELES = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'donnees', 'grilles-stage.json'), 'utf8'));
export const ECART_JUSTIFIE = 2;

export function migrerGrilles(dbx = db) {
  const cols = dbx.prepare('PRAGMA table_info(fiche_modele)').all().map(c => c.name);
  if (cols.length && !cols.includes('grille')) dbx.exec('ALTER TABLE fiche_modele ADD COLUMN grille TEXT');
  if (cols.length && !cols.includes('grille_json')) dbx.exec('ALTER TABLE fiche_modele ADD COLUMN grille_json TEXT');
  dbx.exec(`CREATE TABLE IF NOT EXISTS aesi_synthese (annee_scolaire TEXT NOT NULL, ue_num INTEGER NOT NULL, cours_code TEXT NOT NULL,
    evaluation_id INTEGER NOT NULL, PRIMARY KEY (annee_scolaire, ue_num))`);
  dbx.exec(`CREATE TABLE IF NOT EXISTS fiche_grille_reponse (fiche_id INTEGER NOT NULL, etudiant_id INTEGER NOT NULL, stage_id INTEGER NOT NULL DEFAULT 0,
    evaluateur TEXT NOT NULL, reponses TEXT NOT NULL, suggeree REAL, attribuee REAL, mention TEXT, justification TEXT,
    saisi_par TEXT, saisi_le TEXT DEFAULT (datetime('now')), PRIMARY KEY (fiche_id, etudiant_id, stage_id, evaluateur))`);
}

const arr = n => Math.round(n * 10) / 10;

/** Le modèle d'une fiche : celui du catalogue, avec le détail que la coordination a défini (grilles AeSI : compétences,
 *  indicateurs et ★, ou stations de l'ECOS). */
export function modeleDe(f) {
  const base = f?.grille ? MODELES[f.grille] : null;
  if (!base) return null;
  if (!base.detail) return base;
  let d = {}; try { d = JSON.parse(f.grille_json || '{}') || {}; } catch { d = {}; }
  return { ...base, d };
}
export const estAesi = m => !!m && TYPES_AESI.includes(m.type);

/** La note suggérée d'une grille remplie : { suggeree, mention, bloque, detail }. */
export function calculer(modele, reponses = {}) {
  const m = typeof modele === 'string' ? MODELES[modele] : modele;
  if (!m) return { suggeree: null, mention: null, bloque: 'modèle inconnu', detail: [] };
  if (estAesi(m)) {
    const c = calculerAesi(m, m.d || {}, reponses);
    return { suggeree: c.cote, pct: c.pct, mention: c.mention, bloque: c.bloque, detail: c.competences, manque: c.manque };
  }
  if (m.type === 'capacites') {
    const pts = Object.fromEntries(m.niveaux.map(n => [n.code, n.points]));
    let total = 0, no = 0, eg = false, f = false; const detail = [];
    m.competences.forEach((c, i) => {
      const vals = [];
      c.capacites.forEach((cap, j) => {
        const v = reponses[`${i}.${j}`]; total++;
        if (!v || v === 'NO') { no++; return; }
        if (cap.essentielle && v === 'NA') eg = true;
        if (c.coeur && (v === 'I' || v === 'NA')) f = true;
        vals.push(pts[v] ?? 0);
      });
      detail.push({ competence: c.titre, note: vals.length ? arr(vals.reduce((a, b) => a + b, 0) / vals.length) : null });
    });
    const notees = detail.filter(x => x.note != null);
    if (!notees.length) return { suggeree: null, mention: null, bloque: 'aucune capacité évaluée', detail };
    if (no > total / 3) return { suggeree: null, mention: eg ? 'EG' : null, bloque: `${no} capacités non observées sur ${total} (plus d'un tiers)`, detail };
    let s = arr(notees.reduce((a, x) => a + x.note, 0) / notees.length);
    if (eg) return { suggeree: 0, mention: 'EG', bloque: null, detail };
    if (f) s = Math.min(s, 9);
    return { suggeree: s, mention: f ? 'F' : null, bloque: null, detail };
  }
  if (m.type === 'domaines') {
    const part = Object.fromEntries(m.niveaux.map(n => [n.code, n.part]));
    let somme = 0, poids = 0; const detail = [];
    m.domaines.forEach((d, i) => {
      const vals = [];
      d.items.forEach((_, j) => d.criteres.forEach((__, k) => {
        const v = reponses[`${i}.${j}.${k}`];
        if (v && part[v] != null) vals.push(part[v]);
      }));
      const p = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      detail.push({ domaine: d.titre, poids: d.poids, note: p == null ? null : arr(p * 20) });
      if (p != null) { somme += p * d.poids; poids += d.poids; }
    });
    if (!poids) return { suggeree: null, mention: null, bloque: 'aucun critère évalué', detail };
    return { suggeree: arr((somme / poids) * 20), mention: null, bloque: null, detail };
  }
  return { suggeree: null, mention: null, bloque: 'type de grille inconnu', detail: [] };
}

/** Les réponses d'une fiche à grille pour un étudiant (un stage, ou tous). */
export function reponsesDe(ficheId, etudiantId, stageId = null) {
  migrerGrilles();
  const l = db.prepare(`SELECT * FROM fiche_grille_reponse WHERE fiche_id = ? AND etudiant_id = ? ${stageId == null ? '' : 'AND stage_id = ?'} ORDER BY saisi_le`)
    .all(...(stageId == null ? [ficheId, etudiantId] : [ficheId, etudiantId, stageId]));
  return l.map(x => ({ ...x, reponses: JSON.parse(x.reponses || '{}') }));
}

/** Écrire la grille d'un évaluateur, puis la note de la fiche dans le carnet (moyenne des stages de l'étudiant). */
export function ecrireGrille(f, etudiantId, stageId, evaluateur, body, auteur) {
  migrerGrilles();
  const m = modeleDe(f);
  if (!m) return { status: 400, error: 'Cette fiche n’a pas de grille.' };
  if (estAesi(m)) return ecrireGrilleAesi(f, m, etudiantId, stageId, evaluateur, body, auteur);
  const reponses = body?.reponses && typeof body.reponses === 'object' ? body.reponses : {};
  const codes = new Set(m.niveaux.map(n => n.code));
  for (const [k, v] of Object.entries(reponses)) if (v && !codes.has(v)) return { status: 400, error: `Niveau inconnu « ${v} » (${k}).` };
  const c = calculer(m, reponses);
  let note = body?.attribuee === '' || body?.attribuee == null ? null : Number(String(body.attribuee).replace(',', '.'));
  if (note != null && !(note >= 0 && note <= 20)) return { status: 400, error: 'La note attribuée est entre 0 et 20.' };
  if (note == null) note = c.suggeree;
  if (c.mention === 'EG') note = 0;
  if (c.mention === 'F' && note != null && note > 9) return { status: 400, error: 'Mention F (cœur de métier ou sécurité non validé) : 9 au plus.' };
  const just = String(body?.justification || '').trim().slice(0, 4000);
  if (note != null && !just && (note < 10 || (c.suggeree != null && Math.abs(note - c.suggeree) > ECART_JUSTIFIE))) {
    return { status: 400, error: note < 10 ? 'Une note sous 10 se justifie.' : `Un écart de plus de ${ECART_JUSTIFIE} points avec la note suggérée (${c.suggeree}) se justifie.` };
  }
  db.prepare(`INSERT INTO fiche_grille_reponse (fiche_id, etudiant_id, stage_id, evaluateur, reponses, suggeree, attribuee, mention, justification, saisi_par, saisi_le)
    VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(fiche_id, etudiant_id, stage_id, evaluateur) DO UPDATE SET reponses = excluded.reponses, suggeree = excluded.suggeree,
      attribuee = excluded.attribuee, mention = excluded.mention, justification = excluded.justification, saisi_par = excluded.saisi_par, saisi_le = excluded.saisi_le`)
    .run(f.id, etudiantId, stageId || 0, evaluateur, JSON.stringify(reponses), c.suggeree, note, c.mention, just || null, auteur);
  versCarnet(f, etudiantId, auteur);
  return { ok: true, ...c, attribuee: note };
}

/** Une grille AeSI : des statuts, des % dans leur fourchette, des commentaires ; la cote se calcule, elle ne se tape pas. */
function ecrireGrilleAesi(f, m, etudiantId, stageId, evaluateur, body, auteur) {
  const brut = body?.reponses && typeof body.reponses === 'object' ? body.reponses : {};
  const reponses = {};
  const codes = new Set(m.type === 'aesi_rapport' ? STATUTS_RAPPORT : STATUTS);
  for (const [k, v] of Object.entries(brut)) {
    if (v == null || v === '') continue;
    if (k === 'app') { if (!APPRECIATIONS[v]) return { status: 400, error: `Appréciation inconnue « ${v} ».` }; reponses.app = v; continue; }
    if (/^c:/.test(k)) { reponses[k] = String(v).trim().slice(0, 2000); continue; }
    if (/^[ps]:/.test(k)) { reponses[k] = String(v).replace(',', '.').trim().slice(0, 12); continue; }
    if (/^\d+\.\d+\.\d+$/.test(k)) { if (!codes.has(v)) return { status: 400, error: `Statut inconnu « ${v} » (${k}).` }; reponses[k] = v; continue; }
  }
  const c = calculerAesi(m, m.d || {}, reponses);
  if (c.manque.length) return { status: 400, error: `À compléter : ${c.manque.join(' · ')}.`, erreurs: c.manque };
  const sid = m.type === 'stations' ? 0 : (stageId || 0);
  db.prepare(`INSERT INTO fiche_grille_reponse (fiche_id, etudiant_id, stage_id, evaluateur, reponses, suggeree, attribuee, mention, justification, saisi_par, saisi_le)
    VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(fiche_id, etudiant_id, stage_id, evaluateur) DO UPDATE SET reponses = excluded.reponses, suggeree = excluded.suggeree,
      attribuee = excluded.attribuee, mention = excluded.mention, justification = excluded.justification, saisi_par = excluded.saisi_par, saisi_le = excluded.saisi_le`)
    .run(f.id, etudiantId, sid, evaluateur, JSON.stringify(reponses), c.cote, c.cote, c.mention, null, auteur);
  versCarnet(f, etudiantId, auteur);
  ecrireSyntheseAesi(f.annee_scolaire, f.ue_num, etudiantId, auteur);
  return { ok: true, suggeree: c.cote, attribuee: c.cote, pct: c.pct, mention: c.mention, detail: c.competences };
}

/** Les fiches AeSI d'une UE pour une année. */
function fichesAesi(annee, ueNum) {
  return db.prepare(`SELECT * FROM fiche_modele WHERE annee_scolaire = ? AND domaine = 'stage' AND ue_num = ? ORDER BY ordre, id`).all(annee, ueNum)
    .map(f => ({ ...f, m: modeleDe(f) })).filter(f => estAesi(f.m));
}
const pctDe = (f, etudiantId, stageId) => {
  const r = db.prepare('SELECT attribuee FROM fiche_grille_reponse WHERE fiche_id = ? AND etudiant_id = ? AND stage_id = ? AND attribuee IS NOT NULL ORDER BY saisi_le DESC LIMIT 1')
    .get(f.id, etudiantId, stageId);
  return r ? arr(r.attribuee * 5) : null;
};

/** La cote AeSI d'un stage (équipe, superviseur, rapport pondérés par le poids de leurs fiches ; sous 50 % = 0), ou null. */
export function coteStage(stageId) {
  migrerGrilles();
  const s = db.prepare('SELECT id, etudiant_id, ue_num, annee_scolaire FROM stage WHERE id = ?').get(stageId);
  if (!s?.ue_num) return null;
  const fs = fichesAesi(s.annee_scolaire, s.ue_num).filter(f => f.m.type !== 'stations');
  if (!fs.length) return null;
  const c = coteStageAesi(fs.map(f => ({ intitule: f.intitule, poids: f.poids, pct: pctDe(f, s.etudiant_id, s.id) })));
  return { aesi: true, ...c, par: fs.map(f => ({ intitule: f.intitule, poids: f.poids, pct: pctDe(f, s.etudiant_id, s.id) })) };
}

/** La cote AeSI de l'UE pour un étudiant : la moyenne de ses stages de l'année, puis l'ECOS à sa part (poids de sa fiche, en %). */
export function coteUE(annee, ueNum, etudiantId) {
  migrerGrilles();
  const fs = fichesAesi(annee, ueNum);
  if (!fs.length) return null;
  const stages = db.prepare(`SELECT id FROM stage WHERE etudiant_id = ? AND ue_num = ? AND annee_scolaire = ?
    AND COALESCE(statut, '') NOT IN ('annule', 'rompu') ORDER BY date_debut, id`).all(etudiantId, ueNum, annee)
    .map(x => ({ id: x.id, ...(coteStage(x.id) || { pct: null }) }));
  const ecosF = fs.find(f => f.m.type === 'stations');
  const ecos = ecosF ? { pct: pctDe(ecosF, etudiantId, 0), part: ecosF.poids } : null;
  return { ...coteUEAesi(stages, ecos), stages: stages.map(x => ({ id: x.id, pct: x.pct, mention: x.mention })), ecos };
}

/** La cote de l'UE dans le carnet du cours : une évaluation « Enseignement clinique — cote », rattachée à tous les acquis du
 *  cours, que Lucie tient à jour (les fiches AeSI, elles, restent des repères). Rien ne s'écrit tant que la cote n'est pas complète. */
export function ecrireSyntheseAesi(annee, ueNum, etudiantId, auteur) {
  const fs = fichesAesi(annee, ueNum);
  if (!fs.length) return;
  const cours = fs[0].cours_code;
  let ev = db.prepare('SELECT evaluation_id FROM aesi_synthese WHERE annee_scolaire = ? AND ue_num = ?').get(annee, ueNum)?.evaluation_id;
  if (!ev || !db.prepare('SELECT 1 FROM carnet_evaluation WHERE id = ?').get(ev)) {
    const ordre = (db.prepare('SELECT MAX(ordre) m FROM carnet_evaluation WHERE annee_scolaire = ? AND cours_code = ?').get(annee, cours)?.m ?? 0) + 1;
    ev = db.prepare(`INSERT INTO carnet_evaluation (annee_scolaire, cours_code, ue_num, intitule, sur, poids, session, ordre, cree_par, par_acquis)
      VALUES (?,?,?,?,20,1,1,?,?,0)`).run(annee, cours, ueNum, 'Enseignement clinique — cote (stages et ECOS)', ordre, 'Lucie (grilles AeSI)').lastInsertRowid;
    db.prepare(`INSERT INTO aesi_synthese (annee_scolaire, ue_num, cours_code, evaluation_id) VALUES (?,?,?,?)
      ON CONFLICT(annee_scolaire, ue_num) DO UPDATE SET cours_code = excluded.cours_code, evaluation_id = excluded.evaluation_id`).run(annee, ueNum, cours, ev);
    const lien = db.prepare('INSERT OR IGNORE INTO carnet_evaluation_aa (evaluation_id, aa_code, poids) VALUES (?,?,1)');
    let acquis = db.prepare(`SELECT DISTINCT aa_code FROM aa_ponderation WHERE annee_scolaire = ? AND cours_code = ?`).all(annee, cours);
    if (!acquis.length) acquis = db.prepare('SELECT aa_code FROM aa WHERE ue_num = ? AND (cours_code = ? OR cours_code IS NULL)').all(ueNum, cours);
    for (const a of acquis) lien.run(ev, a.aa_code);
  }
  const c = coteUE(annee, ueNum, etudiantId);
  if (!c || c.pct == null) { db.prepare('DELETE FROM carnet_note WHERE evaluation_id = ? AND etudiant_id = ?').run(ev, etudiantId); return; }
  db.prepare(`INSERT INTO carnet_note (evaluation_id, etudiant_id, points, mention, saisi_par, saisi_le) VALUES (?,?,?,NULL,?,datetime('now'))
    ON CONFLICT(evaluation_id, etudiant_id) DO UPDATE SET points = excluded.points, mention = NULL, saisi_par = excluded.saisi_par, saisi_le = excluded.saisi_le`)
    .run(ev, etudiantId, c.cote, auteur);
}

/** La note de la fiche dans le carnet : moyenne des notes attribuées (tous stages, tous évaluateurs de cette fiche). */
export function versCarnet(f, etudiantId, auteur) {
  if (!f.evaluation_id) return;
  const l = reponsesDe(f.id, etudiantId).filter(x => x.attribuee != null);
  if (!l.length) { db.prepare('DELETE FROM carnet_note WHERE evaluation_id = ? AND etudiant_id = ?').run(f.evaluation_id, etudiantId); return; }
  const sur = Number(f.sur) || 20;
  const moy = l.reduce((a, x) => a + x.attribuee, 0) / l.length;
  db.prepare(`INSERT INTO carnet_note (evaluation_id, etudiant_id, points, mention, saisi_par, saisi_le) VALUES (?,?,?,NULL,?,datetime('now'))
    ON CONFLICT(evaluation_id, etudiant_id) DO UPDATE SET points = excluded.points, mention = NULL, saisi_par = excluded.saisi_par, saisi_le = excluded.saisi_le`)
    .run(f.evaluation_id, etudiantId, Math.round((moy * sur / 20) * 100) / 100, auteur);
}

/** La note d'un stage : moyenne maître de stage + superviseur (stage long), maître de stage seul (stage court) — les grilles
    « capacités » de ce stage. Validé à 10, sans erreur grave. */
export function noteDuStage(stageId) {
  migrerGrilles();
  const a = coteStage(stageId);
  if (a) return a;
  const l = db.prepare(`SELECT r.*, f.rempli_par, f.grille FROM fiche_grille_reponse r JOIN fiche_modele f ON f.id = r.fiche_id
    WHERE r.stage_id = ? AND r.attribuee IS NOT NULL`).all(stageId).filter(x => MODELES[x.grille]?.type === 'capacites');
  if (!l.length) return null;
  const eg = l.some(x => x.mention === 'EG');
  const note = arr(l.reduce((a, x) => a + x.attribuee, 0) / l.length);
  return { note: eg ? 0 : note, mention: eg ? 'EG' : (l.some(x => x.mention === 'F') ? 'F' : null), valide: !eg && note >= 10,
    par: l.map(x => ({ rempli_par: x.rempli_par, note: x.attribuee })) };
}
