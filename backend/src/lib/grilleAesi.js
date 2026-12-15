// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES GRILLES DE L'ENSEIGNEMENT CLINIQUE AeSI — calcul pur, sans base. Ce fichier est RECOPIÉ TEL QUEL dans
   frontend/src/lib/grilleAesi.js : qui change une règle change les deux copies (cp suffit).

   Une grille : des COMPÉTENCES (les acquis : AA1, AA2…), chacune faite de CRITÈRES (1, 2, 3), chacun fait d'INDICATEURS (1.1…).
   Règles :
   - un indicateur reçoit un STATUT, jamais une note : NO (hors calcul), NA, EA, RA, AA ; ★ = prépondérant ;
   - un CRITÈRE est acquis si au moins la moitié de ses indicateurs observés sont en RA ou AA (un ★ compte double) — AA si la
     moitié au moins est en AA, sinon RA ; un ★ en NA met le critère en NA ; non acquis : NA si plus de la moitié est en NA, sinon EA ;
   - une COMPÉTENCE est acquise si TOUS ses critères évalués le sont (pas de compensation) — AA si la moitié au moins des critères
     sont en AA, sinon RA ; sinon NA si un critère non acquis est en NA, sinon EA ;
   - superviseur : un % par compétence, dans la fourchette de son statut (NA 0 · EA 50-64 · RA 65-79 · AA 80-100 ; sans % :
     EA 50, RA 75, AA 100) ;
   - équipe soignante (grille papier) : une appréciation globale Fragile · Conforme · Solide place chaque statut dans sa fourchette ;
   - rapport : chaque indicateur NA (0) · VA (50-79) · A (80-100), un % par indicateur ; un critère est acquis si la moitié au moins
     de ses indicateurs sont en A (★ double) ; un ★ en NA met son critère en NA et ses indicateurs comptent alors 0 ;
   - ECOS : des stations notées, chacune sur son maximum ;
   - la cote d'une grille = moyenne des % de ses compétences évaluées (rapport : de ses indicateurs, ★ double ; ECOS : de ses
     stations) ;
   - une compétence non acquise se justifie par un commentaire sur au moins un indicateur d'un critère non acquis.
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

/** Les critères d'une compétence (une compétence écrite sans critère en a un seul). */
export const criteresDe = c => (Array.isArray(c?.criteres) && c.criteres.length ? c.criteres : [{ titre: '', indicateurs: c?.indicateurs || [] }]);

/** Le statut d'un critère à partir des statuts de ses indicateurs. `acquis` = les statuts qui valent acquis. */
export function statutCritere(indicateurs, statuts, acquis = ['RA', 'AA'], haut = 'AA') {
  let obs = 0, acq = 0, top = 0, na = 0, etoileNA = false;
  indicateurs.forEach((ind, j) => {
    const s = statuts[j];
    if (!s || s === 'NO') return;
    const w = ind.etoile ? 2 : 1;
    obs += w;
    if (acquis.includes(s)) acq += w;
    if (s === haut) top += w;
    if (s === 'NA') { na += w; if (ind.etoile) etoileNA = true; }
  });
  if (!obs) return { statut: null, acquis: null, etoileNA: false };
  if (etoileNA) return { statut: 'NA', acquis: false, etoileNA: true };
  if (acq * 2 >= obs) return { statut: top * 2 >= obs ? haut : acquis[0], acquis: true, etoileNA: false };
  return { statut: na * 2 > obs ? 'NA' : (acquis[0] === 'RA' ? 'EA' : 'VA'), acquis: false, etoileNA: false };
}

/** Le statut d'une compétence à partir de ses critères : acquise si TOUS les critères évalués le sont. */
export function statutCompetence(criteres) {
  const ev = criteres.filter(c => c.statut);
  if (!ev.length) return { statut: null, acquise: null };
  if (ev.every(c => c.acquis)) return { statut: ev.filter(c => c.statut === 'AA').length * 2 >= ev.length ? 'AA' : 'RA', acquise: true };
  return { statut: ev.some(c => !c.acquis && c.statut === 'NA') ? 'NA' : 'EA', acquise: false };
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
    const vals = [];
    const detail = comps.map((c, i) => {
      const l = [];
      const crits = criteresDe(c).map((cr, k) => {
        const statuts = cr.indicateurs.map((_, j) => rep[`${i}.${k}.${j}`]);
        const sc = statutCritere(cr.indicateurs, statuts, ['A'], 'A');
        cr.indicateurs.forEach((ind, j) => {
          const s = statuts[j];
          if (!s || s === 'NO') return;
          const cle = `${i}.${k}.${j}`;
          const [lo, hi] = FOURCHETTES_RAPPORT[s] || [0, 0];
          let p = num(rep[`p:${cle}`]);
          if (p == null) p = DEFAUTS_RAPPORT[s] ?? 0;
          else if (!(p >= lo && p <= hi)) manque.push(`${c.titre}, indicateur ${k + 1}.${j + 1} : le % d’un ${s} est entre ${lo} et ${hi}`);
          if (s === 'NA' && !String(rep[`c:${cle}`] || '').trim()) manque.push(`${c.titre}, indicateur ${k + 1}.${j + 1} en NA : un commentaire`);
          if (sc.etoileNA) p = 0;
          const w = ind.etoile ? 2 : 1;
          for (let x = 0; x < w; x++) { vals.push(p); l.push(p); }
        });
        return { titre: cr.titre, ...sc };
      });
      return { titre: c.titre, aa_code: c.aa_code, criteres: crits, pct: l.length ? arr1(moyenne(l)) : null };
    });
    const pct = vals.length ? arr1(moyenne(vals)) : null;
    return { pct, cote: pct == null ? null : arr1(pct / 5), mention: mentionDe(pct), competences: detail, manque,
      bloque: !comps.length ? 'aucun indicateur défini' : pct == null ? 'aucun indicateur évalué' : null };
  }
  // type 'aesi' : équipe soignante (mode appreciation) ou superviseur (mode fourchette)
  const app = rep.app;
  if (m.mode === 'appreciation' && !APPRECIATIONS[app]) manque.push('l’appréciation globale de l’équipe (Fragile, Conforme ou Solide)');
  const detail = comps.map((c, i) => {
    const crits = criteresDe(c).map((cr, k) => {
      const statuts = cr.indicateurs.map((_, j) => rep[`${i}.${k}.${j}`]);
      return { titre: cr.titre, statuts, ...statutCritere(cr.indicateurs, statuts) };
    });
    const sc = statutCompetence(crits);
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
        const justifiee = crits.some((cr, k) => cr.acquis === false
          && cr.statuts.some((s, j) => ['NA', 'EA'].includes(s) && String(rep[`c:${i}.${k}.${j}`] || '').trim()));
        if (!justifiee) manque.push(`${c.titre} non acquise : un commentaire sur l’indicateur qui a manqué`);
      }
    }
    return { titre: c.titre, aa_code: c.aa_code, criteres: crits.map(({ statuts, ...x }) => x), ...sc, pct };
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
  const inds = l => (Array.isArray(l) ? l : []).map(i => ({ texte: String(i?.texte || '').trim().slice(0, 500), etoile: !!i?.etoile })).filter(i => i.texte);
  const comps = (Array.isArray(d?.competences) ? d.competences : []).map(c => ({
    aa_code: String(c?.aa_code || '').slice(0, 40) || null, titre: String(c?.titre || '').trim().slice(0, 400),
    criteres: (Array.isArray(c?.criteres) && c.criteres.length ? c.criteres : [{ titre: '', indicateurs: c?.indicateurs }])
      .map(cr => ({ titre: String(cr?.titre || '').trim().slice(0, 400), indicateurs: inds(cr?.indicateurs) })).filter(cr => cr.indicateurs.length),
  })).filter(c => c.titre && c.criteres.length);
  if (!comps.length) return { erreur: 'La grille a au moins une compétence, un critère et un indicateur.' };
  return { detail: { competences: comps } };
}

/** Lire le texte d'une compétence tel qu'on le colle d'un Word : « 1. Critère… » ouvre un critère ; chaque autre ligne est un
 *  indicateur (son numéro « 1.1 » retiré) ; « ★ », « * » devant, ou « ★ prépondérant » dans la ligne, le rend prépondérant. */
export function lireTexteCompetence(t) {
  const criteres = [];
  for (const brut of String(t || '').split('\n')) {
    const l = brut.trim();
    if (!l) continue;
    if (/^\d+\.\s+\S/.test(l) && !/^\d+\.\d/.test(l)) { criteres.push({ titre: l, indicateurs: [] }); continue; }
    const etoile = /^[★*]/.test(l) || /★/.test(l);
    const texte = l.replace(/^[★*]\s*/, '').replace(/^\d+\.\d+\.?\s*/, '').replace(/\s*★\s*(prépondérant)?\s*$/i, '').trim();
    if (!criteres.length) criteres.push({ titre: '', indicateurs: [] });
    if (texte) criteres[criteres.length - 1].indicateurs.push({ texte, etoile });
  }
  return criteres.filter(c => c.indicateurs.length);
}
/** Et l'inverse, pour l'éditeur. */
export const texteCompetence = c => criteresDe(c).map(cr => [cr.titre, ...cr.indicateurs.map(i => `${i.etoile ? '★ ' : ''}${i.texte}`)].filter(Boolean).join('\n')).join('\n');

/** La forme d'un détail (nombre de compétences, d'indicateurs, de stations) : elle ne change plus une fois des grilles remplies. */
export const formeDetail = d => JSON.stringify(d?.stations ? d.stations.length : (d?.competences || []).map(c => criteresDe(c).map(cr => cr.indicateurs.length)));
