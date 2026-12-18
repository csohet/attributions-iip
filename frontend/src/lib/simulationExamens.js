// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * SIMULER LA SESSION (Charles, 17/12/2026 : « que Lucie fasse des simulations pour gagner en temps, en espace ou en surveillants, avec des
 * possibilités diverses ; revoir aussi l'horaire si nécessaire » ; tranché : trois scénarios côte à côte, on en adopte un, tout ou ligne
 * par ligne ; leviers : les locaux, l'heure le même jour, le jour, réunir les groupes d'un même écrit ; seule règle fixe : une même année
 * n'a jamais deux écrits le même jour). Calcul à l'écran, rien n'est écrit : l'adoption passe par le serveur.
 *
 * Un scénario part de la session telle qu'elle est (déplacements acceptés compris), bouge les écrits un à un — vers une heure de départ
 * déjà employée ce jour-là, ou un autre jour de la session — et garde un geste s'il fait baisser SON coût : A pèse les surveillants, B les
 * jours et les demi-journées, C un peu des deux. Un écrit dont les locaux ont été fixés à la main, ou dont le déplacement a été décidé,
 * ne bouge pas. Les locaux viennent de la répartition optimisée (levier « locaux ») ou de la proposition de Lucie.
 */
import { optimiserEcrits, proposerSessionJanvier, surveillantsNecessaires, regleSurveillance, cleActivite, titulairesDe } from './sessionJanvier.js';

const chevauche = (a, b) => a.h1 < b.h2 && b.h1 < a.h2;
export const demiJournee = h1 => (h1 < 12 * 60 + 30 ? 'm' : 'a');
const cohorte = l => `${String(l.section || '').trim().toUpperCase()}|${String(l.annee || '').trim().toUpperCase()}`;
const memeEcrit = (a, b) => cohorte(a) === cohorte(b) && String(a.intitule || '').trim().toUpperCase() === String(b.intitule || '').trim().toUpperCase();
// Le même cours, quelle que soit la section ou l'année (cours commun, tronc commun) : réuni seulement en proposition.
const memeCours = (a, b) => String(a.intitule || '').trim().toUpperCase().replace(/\s+/g, ' ') === String(b.intitule || '').trim().toUpperCase().replace(/\s+/g, ' ');
const lundi = d => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const nrm = x => String(x).replace(/\*/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

/** LES NIVEAUX (Charles, 17/12/2026 : « plusieurs niveaux… revoir juste les locaux, revoir… ») : jusqu'où Lucie peut aller. */
export const NIVEAUX = [
  { n: 1, nom: 'Les locaux', court: 'Locaux', sous: 'L’horaire ne bouge pas : les locaux, les damiers, les écrits réunis en A/B.', leviers: ['locaux'] },
  { n: 2, nom: 'Les heures', court: 'Heures', sous: 'Plus l’heure, le même jour : aucun étudiant ne change de jour d’examen. Les groupes d’un même écrit peuvent se réunir ce jour-là.', leviers: ['locaux', 'heure', 'groupes'] },
  { n: 3, nom: 'Les jours de la semaine', court: 'Jours', sous: 'Plus le jour, dans la même semaine : les semaines annoncées restent.', leviers: ['locaux', 'heure', 'jour', 'groupes'] },
  { n: 4, nom: 'Repartir de zéro', court: 'Tout', sous: 'Toute la session recomposée : chaque écrit reprend sa place, n’importe quel jour, en calculant pour de vrai les locaux et les surveillants de chaque jour essayé ; l’horaire d’aujourd’hui, amélioré, concourt aussi, et le meilleur est gardé. Les oraux restent. Environ une minute et demie.', leviers: ['locaux', 'heure', 'jour', 'groupes'] },
];
export const LEVIERS = NIVEAUX[3].leviers;
export const PORTEES = [['tous', 'Tout le campus'], ['IIP', 'IIP seul'], ['HELB', 'HELB seule']];

/** Les trois scénarios : ce qu'ils pèsent. `changement` freine les gestes qui ne rapportent presque rien. */
export const SCENARIOS = [
  { cle: 'A', nom: 'Moins de surveillants', teinte: '#0A8FBF', poids: { surv: 10, heures: 2, pic: 1, jours: 8, demi: 2, etu: 1, changement: 0.6 } },
  { cle: 'B', nom: 'Moins de jours', teinte: '#B45309', poids: { surv: 1, heures: 0.3, pic: 0, jours: 40, demi: 6, etu: 3, changement: 0.6 } },
  { cle: 'C', nom: 'Équilibré', teinte: '#3E7D5E', poids: { surv: 5, heures: 1, pic: 1, jours: 12, demi: 3, etu: 6, changement: 1 } },
];

/* LES ÉTUDIANTS À BESOINS SPÉCIFIQUES (Charles, 17/12/2026 : « prendre en compte les locaux pour les étudiants à besoins spécifiques,
 * avec ordinateur ou autres ») : le local inclusif de l'écrit (colonne « local inclusif » du fichier : son nom, ses étudiants) le suit
 * quand il bouge — c'est lui qui a l'équipement —, compte ses surveillants jusqu'à la fin du tiers temps, n'entre jamais dans la
 * répartition des autres écrits, et ne sert pas deux écrits à la fois. */
const minutesDe = t => { const m = /(\d{1,2})\s*[hH:.]\s*(\d{0,2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2] || 0) : null; };
// Le tiers temps est une heure de fin dans le fichier : quand l'écrit bouge, elle bouge d'autant (`h2Origine`, posé par la simulation).
const finInclusif = l => Math.max(l.h2, l.tiers ? (minutesDe(l.tiers) ?? l.h2) + (l.h2 - (l.h2Origine ?? l.h2)) : l.h2);
const inclusifDe = l => (l.nature === 'ecrit' && Array.isArray(l.inclusif) && l.inclusif[0] ? { local: String(l.inclusif[0]), n: Number(l.inclusif[1]) || 1 } : null);

/** Les locaux d'une journée (les lignes d'un jour), selon le levier : rend [{ local, l, n, inclusif }]. */
// Une journée se recalcule souvent à l'identique (on essaie un créneau puis on revient) : on garde ses répartitions, par simulation.
const memoJours = new WeakMap();
function placerJour(D, L, locaux) {
  let M = memoJours.get(D); if (!M) { M = new Map(); memoJours.set(D, M); }
  const cle = `${locaux ? 1 : 0}|${L.map(l => `${l.ri}@${l.date}@${l.h1}@${l.h2}`).sort().join(',')}`;
  if (M.has(cle)) return M.get(cle).map(a => ({ ...a, l: L.find(x => x.ri === a.ri) ? { ...L.find(x => x.ri === a.ri), ...(a.h2 != null ? { h2: a.h2 } : {}) } : a.l }));
  const r = placerJourCalcul(D, L, locaux);
  if (M.size > 20000) M.clear();
  M.set(cle, r.map(a => ({ ...a, ri: a.l.ri, h2: a.inclusif ? a.l.h2 : null })));
  return r;
}
function placerJourCalcul(D, L, locaux) {
  const inc = L.map(l => [l, inclusifDe(l)]).filter(([, x]) => x);
  const reserves = new Set(inc.map(([, x]) => nrm(x.local)));
  const places = Object.fromEntries(Object.entries(D.examens.places || {}).filter(([nom]) => !reserves.has(nrm(nom))));
  const Dj = { ...D, examens: { ...D.examens, lignes: L, places } };
  const ecrits = L.filter(l => l.nature === 'ecrit');
  const P = proposerSessionJanvier({ ...Dj, examens: { ...Dj.examens, places: D.examens.places } });
  const avecInc = a => [...a, ...inc.map(([l, x]) => ({ local: nrm(x.local), l: { ...l, h2: finInclusif(l) }, n: x.n, inclusif: true }))];
  let aff = avecInc(P ? ecrits.flatMap(l => (P.parLigne.get(l.ri)?.locaux || []).map(([local, n]) => ({ local: nrm(local), l, n: n || 0 }))) : []);
  if (locaux) {
    // Revoir les locaux ne rend jamais une journée plus chère : la répartition optimisée n'est gardée que si elle demande moins de surveillants
    // (comparées toutes deux avec les locaux des étudiants à besoins spécifiques).
    const O = optimiserEcrits(Dj, { regrouper: true });
    const autre = O ? avecInc(ecrits.flatMap(l => (O.parLigne.get(l.ri) || []).map(([local, n]) => ({ local, l, n: n || 0 })))) : null;
    if (autre) { const a = bilanJour(D, aff), b = bilanJour(D, autre); if (!P || b.surv < a.surv || (b.surv === a.surv && b.heures <= a.heures)) aff = autre; }
  }
  return aff;
}

/** Le bilan d'une journée : surveillants, heures de surveillance, pic (au même moment), locaux, places, étudiants assis. */
function bilanJour(D, aff) {
  const blocs = [];
  for (const a of [...aff].sort((x, y) => x.l.h1 - y.l.h1)) {
    const b = blocs.find(x => x.local === a.local && x.h1 < a.l.h2 && a.l.h1 < x.h2);
    if (b) { b.n += a.n; b.h2 = Math.max(b.h2, a.l.h2); b.h1 = Math.min(b.h1, a.l.h1); } else blocs.push({ local: a.local, h1: a.l.h1, h2: a.l.h2, n: a.n });
  }
  for (const b of blocs) b.s = surveillantsNecessaires(b.n || 1, regleSurveillance(D, b.local));
  let pic = 0;
  for (const b of blocs) pic = Math.max(pic, blocs.filter(x => chevauche(x, b)).reduce((t, x) => t + x.s, 0));
  return {
    surv: blocs.reduce((t, b) => t + b.s, 0), heures: blocs.reduce((t, b) => t + b.s * (b.h2 - b.h1), 0), pic,
    locaux: blocs.length, etu: blocs.reduce((t, b) => t + b.n, 0),
  };
}

/** Les chiffres de toute la session pour des lignes données (`jourMemo` garde le bilan des jours déjà calculés). */
function mesurer(D, lignes, locaux, jourMemo) {
  const dates = [...new Set(lignes.filter(l => l.date).map(l => l.date))].sort();
  const m = { jours: new Set(lignes.filter(l => l.date && l.nature === 'ecrit').map(l => l.date)).size, surv: 0, heures: 0, pic: 0, locaux: 0, etu: 0, places: 0 };
  for (const d of dates) {
    let b = jourMemo?.get(d);
    if (!b) { b = bilanJour(D, placerJour(D, lignes.filter(l => l.date === d), locaux)); jourMemo?.set(d, b); }
    m.surv += b.surv; m.heures += b.heures; m.locaux += b.locaux; m.etu += b.etu; m.pic = Math.max(m.pic, b.pic);
  }
  const ecrits = lignes.filter(l => l.nature === 'ecrit' && l.date);
  m.demi = new Set(ecrits.map(l => `${l.date}|${demiJournee(l.h1)}`)).size;
  // Les demi-journées de chaque année (section × année), pondérées par ses étudiants.
  const par = new Map();
  for (const l of lignes.filter(x => x.date && x.nature !== 'aucune')) {
    const c = cohorte(l); const x = par.get(c) || { s: new Set(), n: 0 };
    x.s.add(`${l.date}|${demiJournee(l.h1)}`); x.n = Math.max(x.n, Number(l.eff) || 0); par.set(c, x);
  }
  const tot = [...par.values()].reduce((t, x) => t + (x.n || 1), 0);
  m.etuDemi = tot ? [...par.values()].reduce((t, x) => t + x.s.size * (x.n || 1), 0) / tot : 0;
  return m;
}

const cout = (m, p, changements) => p.surv * m.surv + p.heures * (m.heures / 60) + p.pic * m.pic + p.jours * m.jours + p.demi * m.demi + p.etu * m.etuDemi * 10 + p.changement * changements;

/** La règle fixe : une même année (section × année) n'a jamais deux écrits différents le même jour ; un titulaire n'est pas à deux écrits. */
function permis(l, c, lignes) {
  const xl = inclusifDe(l), finL = xl ? c.h2 + (finInclusif(l) - l.h2) : c.h2;
  for (const o of lignes) {
    // Le local inclusif ne sert pas deux écrits à la fois (tiers temps compris).
    const xo = xl && o !== l && o.date === c.date ? inclusifDe(o) : null;
    if (xo && nrm(xo.local) === nrm(xl.local) && o.h1 < finL && c.h1 < finInclusif(o)) return false;
    if (o === l || !o.date || o.date !== c.date || o.nature === 'aucune') continue;
    if (cohorte(o) === cohorte(l) && !memeEcrit(o, l)) return false;
    if (chevauche(o, c) && o.nature === 'ecrit' && !memeEcrit(o, l)) {
      const t = new Set(titulairesDe(l).map(x => x.toUpperCase()));
      if (titulairesDe(o).some(x => t.has(x.toUpperCase()))) return false;
    }
  }
  return true;
}

/**
 * Simuler un scénario. `options` : { leviers: Set, portee: 'tous'|'IIP'|'HELB', limite: ms, auPas }. Rend { scenario, avant, apres,
 * changements: [{ ri, cle, ecole, section, annee, intitule, eff, gr, de: {date,h1,h2}, a: {date,h1,h2}, locauxAvant, locauxApres, raison,
 * groupes }] }.
 */
export async function simulerScenario(D, scenario, options = {}) {
  // Niveau 4 : deux chemins concourent jusqu'au bout — l'horaire recomposé de zéro puis amélioré, et l'horaire d'aujourd'hui amélioré
  // sur toute la session ; on garde le moins coûteux pour l'objectif du scénario.
  if ((options.niveau ?? 3) >= 4 && options.recomposer !== false) {
    const auPas = options.auPas;
    const a = await simulerScenarioSeul(D, scenario, { ...options, auPas: x => auPas?.(x * 0.75) });
    const b = await simulerScenarioSeul(D, scenario, { ...options, recomposer: false, auPas: x => auPas?.(0.75 + x * 0.25) });
    return a.cout <= b.cout ? a : b;
  }
  return simulerScenarioSeul(D, scenario, options);
}

async function simulerScenarioSeul(D, scenario, options = {}) {
  const { niveau = 3, portee = 'tous', limite = 6000, auPas = null, recomposer = true } = options;
  const leviers = new Set(NIVEAUX.find(n => n.n === niveau)?.leviers || ['locaux']);
  let t0 = Date.now(); const avecLocaux = leviers.has('locaux');
  // Repartir de zéro : tout change, un « changement » ne coûte presque rien.
  const p = niveau >= 4 ? { ...scenario.poids, changement: 0.02 } : scenario.poids;
  const lignes = D.examens.lignes.map(l => ({ ...l, h2Origine: l.h2 }));
  const origine = new Map(lignes.map(l => [l, { date: l.date, h1: l.h1, h2: l.h2 }]));
  const retouches = D.examens.retouches || {};
  const decides = new Set((D.examens.deplacements || []).filter(d => d.statut !== 'propose').map(d => d.cle));
  const memo = new Map();
  const mesure = () => mesurer(D, lignes, avecLocaux, memo);
  const bouges = () => lignes.filter(l => { const o = origine.get(l); return o.date !== l.date || o.h1 !== l.h1; }).length;
  const avant = mesurer(D, D.examens.lignes, false, null);
  let courant = mesure(), coutCourant = cout(courant, p, 0);
  const mobiles = lignes.filter(l => l.nature === 'ecrit' && l.date && (niveau >= 4 || !retouches[cleActivite(l)]) && !l.deplace && !decides.has(cleActivite(l))
    && (portee === 'tous' || (l.ecole || 'IIP') === portee));
  const dates = [...new Set(lignes.filter(l => l.date).map(l => l.date))].sort();
  const departs = d => [...new Set(lignes.filter(o => o.date === d && o.nature === 'ecrit').map(o => o.h1))];

  // Les créneaux qu'un écrit peut prendre : une heure de départ déjà employée (ce jour, ou un autre jour), ou celle d'un groupe frère.
  const candidats = l => {
    const dur = l.h2 - l.h1, C = new Map();
    const ajoute = (date, h1, frere = false) => { if (date === l.date && h1 === l.h1) return; if (h1 + dur > 21 * 60 + 30) return; C.set(`${date}|${h1}`, { date, h1, h2: h1 + dur, frere }); };
    if (leviers.has('heure')) for (const h of departs(l.date)) ajoute(l.date, h);
    // Un autre jour : la même semaine (B : toute la session, pour vider des jours).
    if (leviers.has('jour')) for (const d of dates) if (d !== l.date && (niveau >= 4 || lundi(d) === lundi(l.date))) for (const h of departs(d)) ajoute(d, h);
    if (leviers.has('groupes')) for (const o of lignes) if (o !== l && o.date && memeCours(o, l) && (o.date !== l.date || o.h1 !== l.h1) && (niveau >= 4 || (niveau >= 3 ? lundi(o.date) === lundi(l.date) : o.date === l.date))) ajoute(o.date, o.h1, true);
    return [...C.values()];
  };

  // Essayer un créneau : rend le coût après, en ne recalculant que les deux jours touchés.
  const essayer = (l, c) => {
    const o = { date: l.date, h1: l.h1, h2: l.h2 };
    const jours = new Set([o.date, c.date]); const sauve = new Map([...jours].map(d => [d, memo.get(d)]));
    for (const d of jours) memo.delete(d);
    Object.assign(l, { date: c.date, h1: c.h1, h2: c.h2 });
    const m = mesure(), k = cout(m, p, bouges());
    Object.assign(l, o);
    for (const [d, v] of sauve) { if (v) memo.set(d, v); else memo.delete(d); }
    return { m, k };
  };
  const poser = (l, c, m, k) => {
    for (const d of new Set([l.date, c.date])) memo.delete(d);
    Object.assign(l, { date: c.date, h1: c.h1, h2: c.h2 }); courant = m; coutCourant = k;
    memo.clear(); courant = mesure(); coutCourant = cout(courant, p, bouges());
  };

  const ordre = scenario.cle === 'B'
    // Vider les jours les moins chargés : leurs écrits d'abord.
    ? (() => { const charge = d => lignes.filter(o => o.date === d).reduce((t, o) => t + (Number(o.eff) || 30), 0); return [...mobiles].sort((a, b) => charge(a.date) - charge(b.date) || (a.eff ?? 30) - (b.eff ?? 30)); })()
    : [...mobiles].sort((a, b) => (a.eff ?? 30) - (b.eff ?? 30));
  // NIVEAU 4 — REPARTIR DE ZÉRO : tous les écrits mobiles sont retirés puis replacés un à un, selon trois ordres ; on garde le meilleur.
  if (niveau >= 4 && recomposer && mobiles.length) {
    const starts = (() => { const n = new Map(); for (const l of lignes) if (l.nature === 'ecrit' && l.date) n.set(l.h1, (n.get(l.h1) || 0) + 1); return [...new Set([480, 780, ...[...n].filter(([, k]) => k >= 3).map(([h]) => h)])].sort((a, b) => a - b); })();
    const capacite = Object.values(D.examens.places || {}).reduce((t, x) => t + (Number(x?.[1]) || 0), 0) || 1e9;
    const effDe = l => Number(l.eff) || 30;
    const ordres = [
      [...mobiles].sort((a, b) => effDe(b) - effDe(a)),
      [...mobiles].sort((a, b) => cohorte(a).localeCompare(cohorte(b)) || effDe(b) - effDe(a)),
    ];
    const garde0 = mobiles.map(l => [l, l.date, l.h1, l.h2]);
    // L'horaire d'aujourd'hui concourt aussi : repartir de zéro ne rend jamais pire que ce qu'on a.
    let meilleur = { k: coutCourant, m: courant, pos: garde0 };
    // LE COÛT EXACT D'UNE JOURNÉE : ses locaux posés pour de vrai (la répartition), ses surveillants, leurs heures, le pic.
    const valJour = new Map();
    const valeurJour = d => {
      if (!valJour.has(d)) { const b = bilanJour(D, placerJour(D, lignes.filter(o => o.date === d), avecLocaux)); valJour.set(d, p.surv * b.surv + p.heures * (b.heures / 60) + p.pic * b.pic); }
      return valJour.get(d);
    };
    const tEtape = Math.max(1, limite * 3 / ordres.length);
    for (const [io, ordre] of ordres.entries()) {
      const t1 = Date.now();
      for (const l of mobiles) l.date = null;   // retirés de la session
      valJour.clear();
      for (const [il, l] of ordre.entries()) {
        const dur = l.h2Origine - (origine.get(l).h1) || 120;
        // 1. Un premier tri, rapide : tous les créneaux permis, notés à l'estime.
        const cands = [];
        for (const [di, d] of dates.entries()) for (const h1 of starts) {
          const c = { date: d, h1, h2: h1 + dur };
          if (c.h2 > 21 * 60 + 30 || !permis(l, c, lignes)) continue;
          const meme = lignes.filter(o => o !== l && o.date === d && o.nature === 'ecrit' && chevauche(o, c));
          const assis = meme.reduce((t, o) => t + effDe(o), 0);
          if (assis + effDe(l) > capacite * 0.9) continue;
          const jourPris = lignes.some(o => o !== l && o.date === d && o.nature === 'ecrit');
          const demiPrise = lignes.some(o => o !== l && o.date === d && o.nature === 'ecrit' && demiJournee(o.h1) === demiJournee(h1));
          const partenaire = meme.some(o => o.h1 === h1) ? 1 : 0;
          const proche = lignes.some(o => o !== l && o.date && cohorte(o) === cohorte(l) && Math.abs(dates.indexOf(o.date) - di) <= 1);
          const fixe = p.jours * (jourPris ? 0 : 1) + p.demi * (demiPrise ? 0 : 1) + (proche ? p.etu * 3 : 0) + di * 0.01;
          cands.push({ ...c, di, fixe, estime: fixe - 6 * partenaire * (p.surv / 5) + assis / 60 });
        }
        if (!cands.length) { const g = garde0.find(x => x[0] === l); Object.assign(l, { date: g[1], h1: g[2], h2: g[3] }); valJour.delete(g[1]); continue; }
        // 2. Les meilleurs, calculés pour de vrai : le meilleur créneau de chaque jour, sur les huit meilleurs jours, plus les deux meilleurs créneaux.
        cands.sort((x, y) => x.estime - y.estime);
        const parJour = new Map(); for (const c of cands) if (!parJour.has(c.date)) parJour.set(c.date, c);
        const essais = [...new Set([...[...parJour.values()].slice(0, 8), ...cands.slice(0, 2)])];
        const exact = Date.now() - t1 < tEtape;
        let best = null;
        for (const c of exact ? essais : essais.slice(0, 1)) {
          let k = c.estime;
          if (exact) { const avant = valeurJour(c.date); Object.assign(l, { date: c.date, h1: c.h1, h2: c.h2 }); valJour.delete(c.date); const apres = valeurJour(c.date); l.date = null; valJour.delete(c.date); valJour.set(c.date, avant); k = (apres - avant) + c.fixe; }
          if (!best || k < best.k) best = { ...c, k };
        }
        Object.assign(l, { date: best.date, h1: best.h1, h2: best.h2 }); valJour.delete(best.date);
        if (auPas && il % 10 === 0) { auPas((io + il / ordre.length) / (ordres.length * 2)); await new Promise(r => setTimeout(r, 0)); }
      }
      memo.clear(); const m = mesure(), k = cout(m, p, bouges());
      if (k < meilleur.k) meilleur = { k, m, pos: mobiles.map(l => [l, l.date, l.h1, l.h2]) };
    }
    for (const [l, d, h1, h2] of meilleur.pos) Object.assign(l, { date: d, h1, h2 });
    memo.clear(); courant = mesure(); coutCourant = cout(courant, p, bouges());
    t0 = Date.now();   // l'amélioration écrit par écrit garde tout son temps après la recomposition
  }
  // B : un jour qui ne garde qu'un ou deux écrits, on tente de le vider d'un coup (le gain d'un jour ne se voit qu'au dernier écrit).
  if (scenario.cle === 'B' && leviers.has('jour')) {
    for (const d of [...dates].sort((a, b) => lignes.filter(o => o.date === a && o.nature === 'ecrit').length - lignes.filter(o => o.date === b && o.nature === 'ecrit').length)) {
      if (Date.now() - t0 > limite * 0.6) break;
      const ici = lignes.filter(o => o.date === d && o.nature === 'ecrit');
      if (!ici.length || ici.some(o => !mobiles.includes(o)) || ici.length > 6) continue;
      const garde = ici.map(o => ({ o, date: o.date, h1: o.h1, h2: o.h2 }));
      let ok = true;
      for (const o of ici) {
        const C = candidats(o).filter(c => c.date !== d && permis(o, c, lignes));
        if (!C.length) { ok = false; break; }
        let best = null; for (const c of C) { const r = essayer(o, c); if (!best || r.k < best.k) best = { c, ...r }; }
        Object.assign(o, { date: best.c.date, h1: best.c.h1, h2: best.c.h2 }); memo.clear();
      }
      memo.clear();
      const m = mesure(), k = cout(m, p, bouges());
      if (ok && k < coutCourant - 0.01) { courant = m; coutCourant = k; } else { for (const g of garde) Object.assign(g.o, { date: g.date, h1: g.h1, h2: g.h2 }); memo.clear(); courant = mesure(); coutCourant = cout(courant, p, bouges()); }
    }
  }
  for (let passe = 0; passe < 2; passe++) {
    let gagne = false;
    for (const [i, l] of ordre.entries()) {
      if (Date.now() - t0 > limite) break;
      if (auPas && i % 6 === 0) { auPas((passe + i / ordre.length) / 2); await new Promise(r => setTimeout(r, 0)); }
      let mieux = null;
      for (const c of candidats(l)) {
        if (!permis(l, c, lignes)) continue;
        const r = essayer(l, c);
        if (r.k < coutCourant - 0.01 && (!mieux || r.k < mieux.k)) mieux = { c, ...r };
      }
      if (mieux) { poser(l, mieux.c, mieux.m, mieux.k); gagne = true; }
    }
    if (!gagne || Date.now() - t0 > limite) break;
  }
  auPas?.(1);

  // Ce qui change : les écrits déplacés, et (levier « locaux ») ceux dont les locaux changent.
  const locauxDe = (L, locaux) => { const M = new Map(); for (const d of new Set(L.filter(l => l.date).map(l => l.date))) for (const a of placerJour(D, L.filter(l => l.date === d), locaux)) { if (a.inclusif) continue; const x = M.get(a.l.ri) || []; x.push([a.local, a.n]); M.set(a.l.ri, x); } return M; };
  const avantLoc = locauxDe(D.examens.lignes, false), apresLoc = locauxDe(lignes, avecLocaux);
  const sig = x => (x || []).map(([a, n]) => `${nrm(a)}:${n}`).sort().join(' ');
  const changements = [];
  for (const l of lignes) {
    if (l.nature !== 'ecrit' || !l.date) continue;
    const o = origine.get(l), bouge = o.date !== l.date || o.h1 !== l.h1;
    const la = avantLoc.get(l.ri) || [], lp = apresLoc.get(l.ri) || [];
    if (!bouge && sig(la) === sig(lp)) continue;
    const ensemble = lignes.filter(x => x !== l && memeCours(x, l) && x.date === l.date && x.h1 === l.h1);
    const frere = bouge && ensemble.some(x => memeEcrit(x, l));
    const autreSection = bouge && !frere && ensemble.length > 0;
    // Redécoupé : il partage un local avec un autre groupe du même cours (ils s'assoient ensemble).
    const redecoupe = !bouge && lp.some(([loc]) => ensemble.some(x => (apresLoc.get(x.ri) || []).some(([y]) => y === loc)));
    // Un auditoire à trois écrits ou plus.
    const partage = lp.some(([loc]) => new Set(lignes.filter(x => x.date === l.date && x.nature === 'ecrit' && chevauche(x, l) && (apresLoc.get(x.ri) || []).some(([y]) => y === loc)).map(x => String(x.intitule || '').toUpperCase())).size >= 3);
    changements.push({
      ri: l.ri, cle: cleActivite({ ...l, ...o }), cleApres: cleActivite(l), ecole: l.ecole || 'IIP', section: l.section, annee: l.annee,
      intitule: l.intitule, eff: l.eff ?? null, gr: l.gr || '', de: o, a: { date: l.date, h1: l.h1, h2: l.h2 }, bouge, groupes: frere,
      locauxAvant: la, locauxApres: lp, inclusif: inclusifDe(l)?.local || null,
      genre: frere ? 'groupes' : autreSection ? 'sections' : bouge ? (o.date !== l.date ? 'jour' : 'heure') : redecoupe ? 'redecoupe' : partage ? 'partage' : 'local',
      // Réunir, redécouper, partager à plusieurs : une proposition que la coordination confirme ligne par ligne (Charles, 18/12/2026).
      proposition: frere || autreSection || redecoupe || partage,
    });
  }
  return { scenario, niveau, cout: coutCourant, avant, apres: courant, lignes: lignes.map(({ h2Origine, ...l }) => l), changements: changements.sort((a, b) => a.a.date.localeCompare(b.a.date) || a.a.h1 - b.a.h1) };
}

/** Les trois scénarios, l'un après l'autre (le temps de calcul est partagé). */
export async function simulerTout(D, options = {}) {
  const R = [];
  for (const [k, s] of SCENARIOS.entries()) R.push(await simulerScenario(D, s, { ...options, auPas: x => options.auPas?.((k + x) / SCENARIOS.length) }));
  return R;
}

/** Les locaux d'un scénario, ligne par ligne (ri → [[local, étudiants]]), tels que la simulation les a comptés : pour les montrer
 *  (« la session en images ») et les faire reprendre par la répartition de la session (ses `posees`). */
export function locauxDuScenario(D, lignes) {
  const R = new Map();
  for (const d of [...new Set(lignes.filter(l => l.date && l.nature === 'ecrit').map(l => l.date))]) {
    for (const a of placerJour(D, lignes.filter(l => l.date === d), true)) {
      if (a.inclusif) continue;
      const ri = a.l.ri, L = R.get(ri) || R.set(ri, []).get(ri);
      const x = L.find(([nom]) => nom === a.local); if (x) x[1] += a.n || 0; else L.push([a.local, a.n || 0]);
    }
  }
  return R;
}
