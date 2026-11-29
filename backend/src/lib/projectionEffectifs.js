// (CS) Lucie — Charles Sohet
// ─────────────────────────────────────────────────────────────────────────────
// ESTIMER LA POPULATION DE CHAQUE UE D'UNE ANNÉE À PRÉPARER (3.5.791, Charles, 29 novembre 2026 : « un outil qui calcule le
// taux de réussite moyen par UE pour déterminer la population dans les UE dépendantes, sur base des données actuelles et du
// doublement » ; tranché : moyenne des 3 dernières années ; doublement mesuré dans les données ; l'outil propose, on accepte).
//
//   taux de réussite d'une UE   = réussis ÷ décidés (réussi, refusé, ajourné, absent), sur les 3 dernières années COMPLÈTES
//                                  (avant l'année en cours, qui n'est délibérée qu'en partie), seconde session comprise ;
//   taux de doublement          = parmi les non-réussis d'une année, ceux qui se réinscrivent à cette UE l'année suivante ;
//   effectif estimé (année N)   = entrants + doubleurs
//     entrants : UE sans prérequis dans la section → l'effectif du bloc saisi (les nouveaux) ;
//                UE dont le prérequis est d'un bloc antérieur → inscrits actuels (N−1) du prérequis × son taux ;
//                UE dont le prérequis est du même bloc → effectif estimé du prérequis × son taux ;
//                plusieurs prérequis → le plus petit (il faut les avoir tous) ;
//     doubleurs : inscrits actuels (N−1) × (1 − taux) × taux de doublement.
// Rien ne s'écrit ici : la route propose, l'écran reprend sur demande.
// ─────────────────────────────────────────────────────────────────────────────

import db from '../db/index.js';
import { placementsSection } from './placement.js';
import { sectionPropre } from '../routes/etudiants.js';

const DECIDES = ['reussi', 'refuse', 'ajourne', 'absent'];
const decale = (annee, k) => { const a = Number(String(annee).slice(0, 4)) + k; return `${a}-${a + 1}`; };
const ordreBloc = b => { const m = /(\d+)/.exec(b || ''); return (b || '').startsWith('BE') ? 10 + Number(m?.[1] || 0) : Number(m?.[1] || 99); };

const memoSection = new Map();
let memoLe = 0;
export function deLaSection(etudId, section) {
  if (Date.now() - memoLe > 60000) { memoSection.clear(); memoLe = Date.now(); }
  if (!memoSection.has(etudId)) memoSection.set(etudId, sectionPropre(etudId));
  return memoSection.get(etudId) === section;
}

/** Les étudiants distincts de la section inscrits à ces UE, une année. */
export function inscritsDeLaSection(section, annee, ues) {
  if (!ues.length) return 0;
  const ids = db.prepare(`SELECT DISTINCT etudiant_id FROM etudiant_inscription WHERE annee_scolaire = ? AND ue_num IN (${ues.map(() => '?').join(',')})`)
    .all(annee, ...ues).map(x => x.etudiant_id);
  return ids.filter(id => deLaSection(id, section)).length;
}

export function projeterEffectifs(section, cible) {
  const plac = placementsSection(section, cible);
  const nums = Object.keys(plac).map(Number);
  const actuelle = decale(cible, -1);
  const annees = [decale(cible, -4), decale(cible, -3), decale(cible, -2)];   // les 3 dernières complètes

  // Une UE partagée entre sections se compte avec les étudiants de la section seulement.
  const partagees = new Set(db.prepare(`SELECT ue_num FROM ue_section WHERE annee_scolaire = ? GROUP BY ue_num HAVING COUNT(*) > 1`).all(cible).map(x => x.ue_num));
  const horsCursus = new Set(db.prepare(`SELECT ue_num FROM ue WHERE annee_scolaire = ? AND COALESCE(hors_cursus, 0) = 1`).all(cible).map(x => x.ue_num));
  // La section d'un étudiant : posée, ou déduite (la règle commune, `sectionPropre`).
  const ins = (ue, annee) => {
    const l = db.prepare('SELECT i.etudiant_id, i.resultat FROM etudiant_inscription i WHERE i.ue_num = ? AND i.annee_scolaire = ?').all(ue, annee);
    return (partagees.has(ue) || horsCursus.has(ue)) ? l.filter(x => deLaSection(x.etudiant_id, section)) : l;
  };
  const eff = Object.fromEntries(db.prepare('SELECT cle, n FROM simu_effectif WHERE annee_scolaire = ? AND section = ?').all(cible, section).map(x => [x.cle, x.n]));

  const stats = new Map();
  for (const ue of nums) {
    const parAnnee = [];
    let reussis = 0, decides = 0, echecs = 0, revenus = 0;
    for (const a of annees) {
      const l = ins(ue, a);
      const d = l.filter(x => DECIDES.includes(x.resultat));
      const r = d.filter(x => x.resultat === 'reussi').length;
      const ech = d.filter(x => x.resultat !== 'reussi').map(x => x.etudiant_id);
      let rev = 0;
      if (ech.length) {
        const suivants = new Set(ins(ue, decale(a, 1)).map(x => x.etudiant_id));
        rev = ech.filter(id => suivants.has(id)).length;
      }
      parAnnee.push({ annee: a, decides: d.length, reussis: r, echecs: ech.length, revenus: rev });
      reussis += r; decides += d.length; echecs += ech.length; revenus += rev;
    }
    stats.set(ue, {
      taux: decides ? reussis / decides : null,
      doublement: echecs ? revenus / echecs : null,
      par_annee: parAnnee,
      inscrits_actuels: ins(ue, actuelle).length,
    });
  }

  const prerequis = new Map();
  for (const p of db.prepare(`SELECT ue_num, prerequis_num FROM ue_prerequis WHERE (section = ? OR section IS NULL)
      AND (annee_scolaire = ? OR annee_scolaire IS NULL)`).all(section, cible)) {
    if (!plac[p.ue_num] || !plac[p.prerequis_num]) continue;
    (prerequis.get(p.ue_num) || prerequis.set(p.ue_num, []).get(p.ue_num)).push(p.prerequis_num);
  }

  const memo = new Map(), enCours = new Set();
  const estimer = ue => {
    if (memo.has(ue)) return memo.get(ue);
    if (enCours.has(ue)) return null;   // boucle de prérequis : on s'arrête
    enCours.add(ue);
    const s = stats.get(ue), bloc = plac[ue]?.bloc || '';
    const taux = s.taux ?? 1;
    const doubleurs = Math.round(s.inscrits_actuels * (1 - taux) * (s.doublement ?? 0));
    const pres = prerequis.get(ue) || [];
    let entrants = null; const detail = [];
    if (!pres.length) {
      entrants = eff[bloc] ?? null;
      detail.push(entrants == null ? `entrants : effectif ${bloc || 'du bloc'} à poser` : `entrants : ${entrants} (effectif ${bloc})`);
    } else {
      const sources = pres.map(p => {
        const sp = stats.get(p), memeBloc = (plac[p]?.bloc || '') === bloc, tp = sp.taux ?? 1;
        const base = memeBloc ? estimer(p)?.estimation : sp.inscrits_actuels;
        const n = base == null ? null : Math.round(base * tp);
        detail.push(`UE ${p} : ${base ?? '?'} ${memeBloc ? 'estimés' : `inscrits ${actuelle}`} × ${Math.round(tp * 100)} % = ${n ?? '?'}`);
        return n;
      }).filter(n => n != null);
      entrants = sources.length ? Math.min(...sources) : null;
      if (pres.length > 1) detail.push(`entrants : le plus petit, ${entrants ?? '?'}`);
    }
    detail.push(`doubleurs : ${s.inscrits_actuels} × ${Math.round((1 - taux) * 100)} % d’échec × ${Math.round((s.doublement ?? 0) * 100)} % qui reviennent = ${doubleurs}`);
    const r = { estimation: entrants == null ? null : entrants + doubleurs, entrants, doubleurs, detail };
    enCours.delete(ue); memo.set(ue, r);
    return r;
  };

  const ues = nums.sort((a, b) => ordreBloc(plac[a].bloc) - ordreBloc(plac[b].bloc) || a - b).map(ue => {
    const s = stats.get(ue), e = estimer(ue);
    return { ue_num: ue, bloc: plac[ue].bloc, taux: s.taux, doublement: s.doublement, par_annee: s.par_annee,
      inscrits_actuels: s.inscrits_actuels, prerequis: prerequis.get(ue) || [], ...e, saisi: eff[`ue:${ue}`] ?? null };
  });
  return { section, cible, actuelle, annees, ues };
}
