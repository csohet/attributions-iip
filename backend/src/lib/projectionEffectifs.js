// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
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
//   taux de poursuite           = parmi les réussis d'une UE une année, ceux qui sont inscrits à une UE de la section l'année suivante
//                                  (3.6.012, Charles, 4 décembre 2026 : « tenir compte du taux d'abandon dans la population à venir » ;
//                                  tranché : le doublement compte déjà les départs de ceux qui échouent, seuls les passants supposaient
//                                  que tous continuent) — les entrants venus d'un prérequis d'un bloc antérieur en sont multipliés.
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
    const l = db.prepare('SELECT i.etudiant_id, i.resultat, i.points FROM etudiant_inscription i WHERE i.ue_num = ? AND i.annee_scolaire = ?').all(ue, annee);
    return (partagees.has(ue) || horsCursus.has(ue)) ? l.filter(x => deLaSection(x.etudiant_id, section)) : l;
  };
  const eff = Object.fromEntries(db.prepare('SELECT cle, n FROM simu_effectif WHERE annee_scolaire = ? AND section = ?').all(cible, section).map(x => [x.cle, x.n]));

  // Les étudiants inscrits à au moins une UE de la section une année (pour la poursuite).
  const memoIns = new Map();
  const inscritsSection = a => {
    if (!memoIns.has(a)) {
      const pl = placementsSection(section, a); const us = Object.keys(Object.keys(pl).length ? pl : plac).map(Number);
      const ids = us.length ? db.prepare(`SELECT DISTINCT etudiant_id FROM etudiant_inscription WHERE annee_scolaire = ? AND ue_num IN (${us.map(() => '?').join(',')})`).all(a, ...us).map(x => x.etudiant_id) : [];
      memoIns.set(a, new Set(ids));
    }
    return memoIns.get(a);
  };
  const stats = new Map();
  for (const ue of nums) {
    const parAnnee = [];
    let reussis = 0, decides = 0, echecs = 0, revenus = 0, passes = 0, poursuivis = 0;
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
      // La poursuite : les réussis de cette année encore inscrits à une UE de la section l'année suivante (l'année en cours comprise).
      const reu = d.filter(x => x.resultat === 'reussi').map(x => x.etudiant_id);
      let pour = 0;
      if (reu.length) { const la = inscritsSection(decale(a, 1)); pour = reu.filter(id => la.has(id)).length; }
      parAnnee.push({ annee: a, decides: d.length, reussis: r, echecs: ech.length, revenus: rev, poursuivis: pour });
      reussis += r; decides += d.length; echecs += ech.length; revenus += rev; passes += reu.length; poursuivis += pour;
    }
    /* LA MOYENNE ET L'ANNÉE EN COURS (3.5.945, Charles, 3 décembre 2026 : « statistiques de réussite par UE, moyenne, nombre moyen
       cette année d'étudiants dans les UE, nombre projeté d'échecs dans l'année ») : la note moyenne d'unité des décidés sur les trois
       ans (en lecture : elle ne change pas le calcul) ; une UE dont tous les décidés de cette année ont une décision FINALE (aucun
       ajourné qui attend la seconde session) prend son résultat réel de l'année à la place de la moyenne des trois ans. */
    const notes = annees.flatMap(a => ins(ue, a).filter(x => DECIDES.includes(x.resultat) && x.points != null && x.points !== '').map(x => Number(x.points)))
      .filter(v => Number.isFinite(v));
    const cette = ins(ue, actuelle);
    const dCette = cette.filter(x => DECIDES.includes(x.resultat));
    const ajournes = dCette.filter(x => x.resultat === 'ajourne').length;
    const final = dCette.length > 0 && !ajournes;
    const rCette = dCette.filter(x => x.resultat === 'reussi').length;
    /* L'AN DERNIER FAIT FOI (3.5.964, Charles, 3 décembre 2026 : « 77 % me paraît énorme en TIM… le taux de réussite de l'an dernier
       est plus fiable ») : les années reprises d'avant Lucie ne gardent surtout que ceux qui ont continué (TIM 2023-2024 : 728
       décisions, 88 % ; 2025-2026 : 1 758, 69 %). Le taux est celui de la dernière année complète ; à défaut, la moyenne des trois. */
    const der = parAnnee[parAnnee.length - 1];
    stats.set(ue, {
      taux_3ans: decides ? reussis / decides : null,
      taux_dernier: der?.decides ? der.reussis / der.decides : null,
      taux: final ? rCette / dCette.length : der?.decides ? der.reussis / der.decides : (decides ? reussis / decides : null),
      source_taux: final ? 'annee' : der?.decides ? 'dernier' : (decides ? '3ans' : null),
      moyenne: notes.length ? Math.round(notes.reduce((a, b) => a + b, 0) / notes.length * 10) / 10 : null,
      doublement: echecs ? revenus / echecs : null,
      poursuite: passes ? poursuivis / passes : null,
      par_annee: parAnnee,
      inscrits_actuels: cette.length,
      cette_annee: { decides: dCette.length, reussis: rCette, echecs: dCette.length - rCette, ajournes, final },
    });
  }

  const prerequis = new Map();
  for (const p of db.prepare(`SELECT ue_num, prerequis_num FROM ue_prerequis WHERE (section = ? OR section IS NULL)
      AND (annee_scolaire = ? OR annee_scolaire IS NULL)`).all(section, cible)) {
    if (!plac[p.ue_num] || !plac[p.prerequis_num]) continue;
    (prerequis.get(p.ue_num) || prerequis.set(p.ue_num, []).get(p.ue_num)).push(p.prerequis_num);
  }

  /* LES NOUVEAUX DU PREMIER BLOC (3.5.945) : les primo-inscrits de la section (aucune inscription ni valorisation avant), sur les
     trois années complètes et l'année en cours ; la proposition est leur moyenne. Un effectif de bloc saisi l'emporte. */
  const blocEntree = [...new Set(nums.map(u => plac[u].bloc).filter(Boolean))].sort((a, b) => ordreBloc(a) - ordreBloc(b))[0] || null;
  const primoParAnnee = [...annees, actuelle].map(a => {
    const ids = db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_inscription WHERE annee_scolaire = ?').all(a).map(x => x.etudiant_id)
      .filter(id => deLaSection(id, section));
    if (!ids.length) return { annee: a, n: 0 };
    const avant = new Set([
      ...db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_inscription WHERE annee_scolaire < ?').all(a).map(x => x.etudiant_id),
      ...(() => { try { return db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_valorisation WHERE annee_scolaire < ?').all(a).map(x => x.etudiant_id); } catch { return []; } })(),
    ]);
    return { annee: a, n: ids.filter(id => !avant.has(id)).length };
  });
  // Une année creuse (moins du quart de la plus haute : des inscriptions incomplètes dans la base) sort de la moyenne (3.5.951).
  const maxPrimo = Math.max(0, ...primoParAnnee.map(x => x.n));
  for (const x of primoParAnnee) x.ecartee = x.n > 0 && x.n < maxPrimo / 4;
  const avecPrimo = primoParAnnee.filter(x => x.n > 0 && !x.ecartee);
  const nouveaux = { par_annee: primoParAnnee, propose: avecPrimo.length ? Math.round(avecPrimo.reduce((t, x) => t + x.n, 0) / avecPrimo.length) : null,
    saisi: blocEntree ? eff[blocEntree] ?? null : null };

  const memo = new Map(), enCours = new Set();
  const estimer = ue => {
    if (memo.has(ue)) return memo.get(ue);
    if (enCours.has(ue)) return null;   // boucle de prérequis : on s'arrête
    enCours.add(ue);
    const s = stats.get(ue), bloc = plac[ue]?.bloc || '';
    const taux = s.taux ?? 1;
    const ca = s.cette_annee;
    const echecsProjetes = ca.final ? ca.echecs : Math.round(s.inscrits_actuels * (1 - taux));
    const doubleurs = Math.round(echecsProjetes * (s.doublement ?? 0));
    const pres = prerequis.get(ue) || [];
    let entrants = null, moyenneBloc = null; const detail = [];
    if (!pres.length) {
      if (bloc === blocEntree || !bloc) {
        entrants = eff[bloc] ?? (bloc === blocEntree ? nouveaux.propose : null);
        detail.push(entrants == null ? `entrants : nouveaux à poser`
          : eff[bloc] != null ? `entrants : ${entrants} nouveaux (saisis)` : `entrants : ${entrants} nouveaux proposés (moyenne des primo-inscrits)`);
      } else {
        /* 3.5.958 (Charles : « la 252 n'a pas de précédent : il y a autant d'inscrits en 252 qu'il y a en moyenne d'étudiants sur toutes
           les UE de BA2 ») : au-delà du premier bloc, une UE sans prérequis reçoit la MOYENNE des estimés des UE du même bloc qui en ont un
           (doubleurs compris) — ses entrants sont ce qui reste une fois ses propres doubleurs retirés. */
        /* 3.5.966 (Charles, UE 253 : « pourquoi ne parviens-tu pas à calculer ? ») : une voisine qui DÉPEND de cette UE (253 après 252)
           ne peut pas entrer dans sa moyenne — l'estimer d'abord bouclait, et la boucle gardait « ? » pour la 253. */
        const depend = (v, vu = new Set()) => (prerequis.get(v) || []).some(p => p === ue || (!vu.has(p) && (vu.add(p), depend(p, vu))));
        const voisins = nums.filter(v => v !== ue && (plac[v]?.bloc || '') === bloc && (prerequis.get(v) || []).length && !depend(v))
          .map(v => estimer(v)?.estimation).filter(n => n != null);
        moyenneBloc = voisins.length ? Math.round(voisins.reduce((t, n) => t + n, 0) / voisins.length) : null;
        entrants = moyenneBloc == null ? null : Math.max(0, moyenneBloc - doubleurs);
        detail.push(moyenneBloc == null ? `entrants : aucune UE du ${bloc} n'a de prérequis pour les estimer`
          : `inscrits : ${moyenneBloc}, la moyenne des estimés des ${voisins.length} UE du ${bloc} qui ont un prérequis (dont ${Math.min(doubleurs, moyenneBloc)} doubleurs)`);
      }
    } else {
      const sources = pres.map(p => {
        const sp = stats.get(p), memeBloc = (plac[p]?.bloc || '') === bloc, tp = sp.taux ?? 1;
        // Le prérequis d'un bloc antérieur déjà délibéré cette année : ses réussites RÉELLES, pas une estimation.
        // Un passant d'un bloc antérieur ne continue pas toujours : × le taux de poursuite mesuré (3.6.012).
        const po = memeBloc ? 1 : (sp.poursuite ?? 1);
        const mPo = po < 1 ? ` × ${Math.round(po * 100)} % qui poursuivent` : '';
        if (!memeBloc && sp.cette_annee.final) {
          const n = Math.round(sp.cette_annee.reussis * po);
          detail.push(`UE ${p} : ${sp.cette_annee.reussis} réussites réelles en ${actuelle}${mPo}${mPo ? ` = ${n}` : ''}`);
          return n;
        }
        const base = memeBloc ? estimer(p)?.estimation : sp.inscrits_actuels;
        const n = base == null ? null : Math.round(base * tp * po);
        detail.push(`UE ${p} : ${base ?? '?'} ${memeBloc ? 'estimés' : `inscrits ${actuelle}`} × ${Math.round(tp * 100)} %${mPo} = ${n ?? '?'}`);
        return n;
      }).filter(n => n != null);
      entrants = sources.length ? Math.min(...sources) : null;
      if (pres.length > 1) detail.push(`entrants : le plus petit, ${entrants ?? '?'}`);
    }
    detail.push(ca.final
      ? `doubleurs : ${ca.echecs} échecs réels en ${actuelle} × ${Math.round((s.doublement ?? 0) * 100)} % qui reviennent = ${doubleurs}`
      : `doubleurs : ${s.inscrits_actuels} × ${Math.round((1 - taux) * 100)} % d’échec × ${Math.round((s.doublement ?? 0) * 100)} % qui reviennent = ${doubleurs}`);
    const r = { estimation: moyenneBloc != null ? moyenneBloc : entrants == null ? null : entrants + doubleurs, entrants, doubleurs, echecs_projetes: echecsProjetes, detail };
    enCours.delete(ue); memo.set(ue, r);
    return r;
  };

  const ues = nums.sort((a, b) => ordreBloc(plac[a].bloc) - ordreBloc(plac[b].bloc) || a - b).map(ue => {
    const s = stats.get(ue), e = estimer(ue);
    return { ue_num: ue, bloc: plac[ue].bloc, taux: s.taux, taux_3ans: s.taux_3ans, taux_dernier: s.taux_dernier, source_taux: s.source_taux, moyenne: s.moyenne,
      cette_annee: s.cette_annee, doublement: s.doublement, poursuite: s.poursuite, par_annee: s.par_annee,
      inscrits_actuels: s.inscrits_actuels, prerequis: prerequis.get(ue) || [], ...e, saisi: eff[`ue:${ue}`] ?? null };
  });
  return { section, cible, actuelle, annees, ues, bloc_entree: blocEntree, nouveaux };
}
