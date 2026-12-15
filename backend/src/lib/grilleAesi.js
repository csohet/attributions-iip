// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES GRILLES DE L'ENSEIGNEMENT CLINIQUE AeSI — calcul pur, sans base. Ce fichier est RECOPIÉ TEL QUEL dans
   frontend/src/lib/grilleAesi.js : qui change une règle change les deux copies (cp suffit).

   Règles :
   - un indicateur reçoit un STATUT, jamais une note : NO (hors calcul), NA, EA, RA, AA ; ★ = prépondérant ;
   - le statut d'une compétence se DÉDUIT, sans moyenne : un ★ en NA → NA ; sinon acquise si au moins la moitié des indicateurs
     observés sont en RA ou AA (un ★ compte double) — AA si la moitié au moins est en AA, sinon RA ; non acquise : NA si plus de la
     moitié est en NA, sinon EA ;
   - superviseur : un % par compétence, dans la fourchette de son statut (NA 0 · EA 50-64 · RA 65-79 · AA 80-100 ; sans % :
     EA 50, RA 75, AA 100) ;
   - équipe soignante (grille papier) : une appréciation globale Fragile · Conforme · Solide place chaque statut dans sa fourchette ;
   - rapport : chaque indicateur NA (0) · VA (50-79) · A (80-100), un % par indicateur ; un ★ en NA met le rapport à 0 ;
   - ECOS : des stations notées, chacune sur son maximum ;
   - la cote d'une grille = moyenne des % de ses compétences évaluées (rapport : de ses indicateurs, ★ double ; ECOS : de ses
     stations) ;
   - une compétence non acquise se justifie par un commentaire sur au moins un de ses indicateurs.
   La cote du stage (équipe, superviseur, rapport pondérés par le poids de leurs fiches ; sous 50 % = 0) et celle de l'UE
   (stages puis ECOS) sont dans coteStageAesi / coteUEAesi. */

export const TYPES_AESI = ['aesi', 'aesi_rapport', 'stations'];
export const STATUTS = ['NO', 'NA', 'EA', 'RA', 'AA'];
export const LIBELLE_STATUT = { NO: 'Non observé', NA: 'Non acquis', EA: 'En voie d’acquisition', RA: 'Réussite accompagnée', AA: 'Acquis en autonomie' };
export const FOURCHETTES = { NA: [0, 0], EA: [50, 64], RA: [65, 79], AA: [80, 100] };
export const DEFAUTS = { NA: 0, EA: 50, RA: 75, AA: 100 };
export const APPRECIATIONS = { fragile: 'Fragile', conforme: 'Conforme', solide: 'Solide' };
export const VALEURS_EQUIPE = { NA: { fragile: 0, conforme: 0, solide: 0 }, EA: { fragile: 52, conforme: 57, solide: 62 },
  RA: { fragile: 67, conforme: 72, solide: 77 }, AA: { fragile: 83, conforme: 90, solide: 97 } };
export const STATUTS_RAPPORT = ['NO', 'NA', 'VA', 'A'];
export const LIBELLE_RAPPORT = { NO: 'Non observé', NA: 'Non acquis', VA: 'Voie d’acquisition', A: 'Acquis' };
export const FOURCHETTES_RAPPORT = { NA: [0, 0], VA: [50, 79], A: [80, 100] };
export const DEFAUTS_RAPPORT = { NA: 0, VA: 65, A: 90 };
export const SEUIL_STAGE = 50;

const arr1 = n => Math.round(n * 10) / 10;
const num = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));
const moyenne = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);

/** La mention d'une cote en % : A (80-100), VA (50-79), NA (sous 50). */
export const mentionDe = p => (p == null ? null : p >= 80 ? 'A' : p >= SEUIL_STAGE ? 'VA' : 'NA');

/** Le statut d'une compétence à partir des statuts de ses indicateurs. */
export function statutCompetence(indicateurs, statuts) {
  let obs = 0, acq = 0, aa = 0, na = 0, etoileNA = false;
  indicateurs.forEach((ind, j) => {
    const s = statuts[j];
    if (!s || s === 'NO') return;
    const w = ind.etoile ? 2 : 1;
    obs += w;
    if (s === 'RA' || s === 'AA') acq += w;
    if (s === 'AA') aa += w;
    if (s === 'NA') { na += w; if (ind.etoile) etoileNA = true; }
  });
  if (!obs) return { statut: null, acquise: null, etoileNA: false };
  if (etoileNA) return { statut: 'NA', acquise: false, etoileNA: true };
  if (acq * 2 >= obs) return { statut: aa * 2 >= obs ? 'AA' : 'RA', acquise: true, etoileNA: false };
  return { statut: na * 2 > obs ? 'NA' : 'EA', acquise: false, etoileNA: false };
}

/** Une grille AeSI remplie → { pct, cote (sur 20), mention, competences, bloque, manque }. `manque` = ce qui empêche d'enregistrer. */
export function calculerAesi(m, d = {}, rep = {}) {
  const manque = [];
  if (m.type === 'stations') {
    const st = d.stations || [];
    const vals = [];
    st.forEach((s, i) => {
      const v = num(rep[`s:${i}`]);
      if (v == null) return;
      if (!(v >= 0 && v <= s.sur)) { manque.push(`${s.titre} : entre 0 et ${s.sur}`); return; }
      vals.push((v / s.sur) * 100);
    });
    const pct = vals.length === st.length && st.length ? arr1(moyenne(vals)) : null;
    return { pct, cote: pct == null ? null : arr1(pct / 5), mention: mentionDe(pct), competences: [], manque,
      bloque: !st.length ? 'aucune station définie' : pct == null ? `${st.length - vals.length} station(s) sans note` : null };
  }
  const comps = d.competences || [];
  if (m.type === 'aesi_rapport') {
    const vals = []; let etoileNA = false;
    const detail = comps.map((c, i) => {
      const l = [];
      c.indicateurs.forEach((ind, j) => {
        const s = rep[`${i}.${j}`];
        if (!s || s === 'NO') return;
        const [lo, hi] = FOURCHETTES_RAPPORT[s] || [0, 0];
        let p = num(rep[`p:${i}.${j}`]);
        if (p == null) p = DEFAUTS_RAPPORT[s] ?? 0;
        else if (!(p >= lo && p <= hi)) manque.push(`${c.titre}, indicateur ${j + 1} : le % d’un ${s} est entre ${lo} et ${hi}`);
        if (s === 'NA' && ind.etoile) etoileNA = true;
        if (s === 'NA' && !String(rep[`c:${i}.${j}`] || '').trim()) manque.push(`${c.titre}, indicateur ${j + 1} en NA : un commentaire`);
        const w = ind.etoile ? 2 : 1;
        for (let k = 0; k < w; k++) { vals.push(p); l.push(p); }
      });
      return { titre: c.titre, aa_code: c.aa_code, pct: l.length ? arr1(moyenne(l)) : null };
    });
    let pct = vals.length ? arr1(moyenne(vals)) : null;
    if (etoileNA && pct != null) pct = 0;
    return { pct, cote: pct == null ? null : arr1(pct / 5), mention: mentionDe(pct), competences: detail, manque, etoileNA,
      bloque: !comps.length ? 'aucun indicateur défini' : pct == null ? 'aucun indicateur évalué' : null };
  }
  // type 'aesi' : équipe soignante (mode appreciation) ou superviseur (mode fourchette)
  const app = rep.app;
  if (m.mode === 'appreciation' && !APPRECIATIONS[app]) manque.push('l’appréciation globale de l’équipe (Fragile, Conforme ou Solide)');
  const detail = comps.map((c, i) => {
    const statuts = c.indicateurs.map((_, j) => rep[`${i}.${j}`]);
    const sc = statutCompetence(c.indicateurs, statuts);
    let pct = null;
    if (sc.statut) {
      if (m.mode === 'appreciation') pct = APPRECIATIONS[app] ? VALEURS_EQUIPE[sc.statut][app] : null;
      else {
        const [lo, hi] = FOURCHETTES[sc.statut];
        const p = num(rep[`p:${i}`]);
        if (p == null) pct = DEFAUTS[sc.statut];
        else if (p >= lo && p <= hi) pct = p;
        else { pct = DEFAUTS[sc.statut]; manque.push(`${c.titre} (${sc.statut}) : le % est entre ${lo} et ${hi}`); }
      }
      if (sc.acquise === false) {
        const justifiee = c.indicateurs.some((_, j) => ['NA', 'EA'].includes(statuts[j]) && String(rep[`c:${i}.${j}`] || '').trim());
        if (!justifiee) manque.push(`${c.titre} non acquise : un commentaire sur l’indicateur qui a manqué`);
      }
    }
    return { titre: c.titre, aa_code: c.aa_code, ...sc, pct };
  });
  const evaluees = detail.filter(x => x.pct != null);
  const pct = evaluees.length ? arr1(moyenne(evaluees.map(x => x.pct))) : null;
  return { pct, cote: pct == null ? null : arr1(pct / 5), mention: mentionDe(pct), competences: detail, manque,
    bloque: !comps.length ? 'aucune compétence définie' : !evaluees.length ? 'aucune compétence évaluée' : null };
}

/** La cote d'un stage à partir de ses grilles : [{ role: equipe|superviseur|rapport, poids, pct }]. Sous 50 % = 0. */
export function coteStageAesi(parts) {
  const l = parts.filter(x => x.pct != null);
  const manque = parts.filter(x => x.pct == null).map(x => x.intitule || x.role);
  if (!l.length || manque.length) return { pct: null, mention: null, manque };
  const w = l.reduce((a, x) => a + (Number(x.poids) || 0), 0);
  if (!w) return { pct: null, mention: null, manque: ['poids des fiches'] };
  const brut = arr1(l.reduce((a, x) => a + x.pct * (Number(x.poids) || 0), 0) / w);
  const pct = brut < SEUIL_STAGE ? 0 : brut;
  return { pct, brut, mention: mentionDe(pct), echec: brut < SEUIL_STAGE, manque: [] };
}

/** La cote de l'UE : moyenne des stages × (100 − part ECOS) + ECOS × part ECOS. `ecos` = { pct, part } ou null. */
export function coteUEAesi(stages, ecos = null) {
  const cotes = stages.map(s => s.pct);
  const manque = [];
  if (!cotes.length) manque.push('aucun stage');
  if (cotes.some(p => p == null)) manque.push(`${cotes.filter(p => p == null).length} stage(s) sans cote`);
  if (ecos && ecos.pct == null) manque.push('l’ECOS');
  if (manque.length) return { pct: null, manque };
  const ms = moyenne(cotes);
  const part = ecos ? Math.min(100, Math.max(0, Number(ecos.part) || 0)) : 0;
  const pct = arr1(ms * (100 - part) / 100 + (ecos ? ecos.pct * part / 100 : 0));
  return { pct, cote: arr1(pct / 5), stages: arr1(ms), manque: [] };
}

/** Lire et contrôler le détail d'une grille (ce que la coordination définit). Rend { detail } ou { erreur }. */
export function lireDetail(type, d) {
  if (type === 'stations') {
    const st = (Array.isArray(d?.stations) ? d.stations : []).map(s => ({ titre: String(s?.titre || '').trim().slice(0, 120), sur: num(s?.sur) }))
      .filter(s => s.titre);
    if (!st.length) return { erreur: 'L’ECOS a au moins une station.' };
    if (st.some(s => !(s.sur > 0 && s.sur <= 1000))) return { erreur: 'Chaque station a un maximum positif.' };
    return { detail: { stations: st } };
  }
  const comps = (Array.isArray(d?.competences) ? d.competences : []).map(c => ({
    aa_code: String(c?.aa_code || '').slice(0, 40) || null, titre: String(c?.titre || '').trim().slice(0, 300),
    indicateurs: (Array.isArray(c?.indicateurs) ? c.indicateurs : []).map(i => ({ texte: String(i?.texte || '').trim().slice(0, 500), etoile: !!i?.etoile }))
      .filter(i => i.texte),
  })).filter(c => c.titre && c.indicateurs.length);
  if (!comps.length) return { erreur: 'La grille a au moins une compétence et un indicateur.' };
  return { detail: { competences: comps } };
}

/** La forme d'un détail (nombre de compétences, d'indicateurs, de stations) : elle ne change plus une fois des grilles remplies. */
export const formeDetail = d => JSON.stringify(d?.stations ? d.stations.length : (d?.competences || []).map(c => c.indicateurs.length));
