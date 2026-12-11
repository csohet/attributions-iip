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

export const MODELES = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'donnees', 'grilles-stage.json'), 'utf8'));
export const ECART_JUSTIFIE = 2;

export function migrerGrilles(dbx = db) {
  const cols = dbx.prepare('PRAGMA table_info(fiche_modele)').all().map(c => c.name);
  if (cols.length && !cols.includes('grille')) dbx.exec('ALTER TABLE fiche_modele ADD COLUMN grille TEXT');
  dbx.exec(`CREATE TABLE IF NOT EXISTS fiche_grille_reponse (fiche_id INTEGER NOT NULL, etudiant_id INTEGER NOT NULL, stage_id INTEGER NOT NULL DEFAULT 0,
    evaluateur TEXT NOT NULL, reponses TEXT NOT NULL, suggeree REAL, attribuee REAL, mention TEXT, justification TEXT,
    saisi_par TEXT, saisi_le TEXT DEFAULT (datetime('now')), PRIMARY KEY (fiche_id, etudiant_id, stage_id, evaluateur))`);
}

const arr = n => Math.round(n * 10) / 10;

/** La note suggérée d'une grille remplie : { suggeree, mention, bloque, detail }. */
export function calculer(modele, reponses = {}) {
  const m = typeof modele === 'string' ? MODELES[modele] : modele;
  if (!m) return { suggeree: null, mention: null, bloque: 'modèle inconnu', detail: [] };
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
  const m = MODELES[f.grille];
  if (!m) return { status: 400, error: 'Cette fiche n’a pas de grille.' };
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
  const l = db.prepare(`SELECT r.*, f.rempli_par, f.grille FROM fiche_grille_reponse r JOIN fiche_modele f ON f.id = r.fiche_id
    WHERE r.stage_id = ? AND r.attribuee IS NOT NULL`).all(stageId).filter(x => MODELES[x.grille]?.type === 'capacites');
  if (!l.length) return null;
  const eg = l.some(x => x.mention === 'EG');
  const note = arr(l.reduce((a, x) => a + x.attribuee, 0) / l.length);
  return { note: eg ? 0 : note, mention: eg ? 'EG' : (l.some(x => x.mention === 'F') ? 'F' : null), valide: !eg && note >= 10,
    par: l.map(x => ({ rempli_par: x.rempli_par, note: x.attribuee })) };
}
