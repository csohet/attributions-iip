// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'HORAIRE D'EXAMENS SUR MESURE (Charles, 16/12/2026 : « proposer un horaire d'examens sur mesure selon les dispos des profs pour
 * réduire l'encadrement dans les locaux » ; tranché : tout le campus ; aussi déplacer des examens ; une demi-journée = 4 h de travail,
 * donc deux examens de 2 h ; le titulaire compte ; disponibilités = l'agenda habituel ; le secrétariat surveille aussi).
 *
 * Deux calculs, tous deux PROPOSÉS, jamais écrits d'office :
 *  1. LES DÉPLACEMENTS : un écrit qui, avancé ou reculé dans la même semaine, rejoint un autre écrit à la même heure, se partage un local
 *     en A/B et fait l'économie de surveillants. Il ne bouge pas si un étudiant de sa cohorte (section, année, groupe) a déjà un examen
 *     dans la même demi-journée, si un titulaire est en rouge dans son agenda, donne cours ou a un autre examen à ce moment-là. Une
 *     activité dont les locaux ont été fixés à la main ne bouge pas. Chaque école accepte ou refuse les siens (serveur).
 *  2. LES SURVEILLANTS : chaque enseignant doit 4 h de surveillance par dixième de charge (ETP × 40 h) ; ce qu'il fait déjà compte,
 *     titulaire compris. Chaque local qui manque de monde reçoit d'abord l'enseignant libre (pas en rouge, ni en cours, ni ailleurs) à qui
 *     il reste le plus à faire, de préférence déjà sur le campus ce jour-là ; puis les renforts du secrétariat ; sinon il reste « à trouver ».
 */
import { optimiserEcrits, titulairesDe, cleActivite, travauxExamens, lundiDe, CORRECTION_PAR_ECRIT } from './sessionJanvier.js';
import { rapprocherEnseignant } from './sessionJanvierPdf.js';

/** Une demi-journée de surveillance = 4 h ; un dixième de charge en doit une. */
export const MINUTES_PAR_DIXIEME = 240;
export const duEnMinutes = etp => Math.round((etp || 0) * 10 * MINUTES_PAR_DIXIEME);
/** Au moins deux surveillances par personne, quelle que soit sa charge (Charles, 17/12/2026 : « respect ; au moins 2 surveillances par personne »). */
export const SURVEILLANCES_MINIMUM = 2;

const chevauche = (a, b) => a.h1 < b.h2 && b.h1 < a.h2;
export const demiJournee = h1 => (h1 < 12 * 60 + 30 ? 'm' : 'a');
const jourSemaine = date => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return d === 0 ? 7 : d; };
const lundi = date => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - (jourSemaine(date) - 1)); return d.toISOString().slice(0, 10); };
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const JOUR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const dateC = iso => { const d = new Date(`${iso}T12:00:00Z`); return `${JOUR[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const court = t => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > 48 ? `${s.slice(0, 46)}…` : s; };

/** La clé d'origine d'une ligne (avant un déplacement accepté) : c'est sous elle que le serveur range le déplacement. */
export const cleOrigine = l => (l.deplace ? cleActivite({ ...l, ...l.deplace }) : cleActivite(l));

/** Une cohorte d'étudiants : section et année ; un groupe nommé n'empêche que son propre groupe. */
const cohorte = l => `${String(l.section || '').trim().toUpperCase()}|${String(l.annee || '').trim().toUpperCase()}`;
const memeCohorte = (a, b) => cohorte(a) === cohorte(b) && (!a.gr || !b.gr || String(a.gr).trim() === String(b.gr).trim());

/** L'agenda d'un enseignant sur un créneau : 0 rouge, 2 orange, 1 vert (sans case peinte). */
export function niveauAgenda(ens, date, h1, h2) {
  const j = jourSemaine(date);
  const cases = (ens?.agenda || []).filter(c => c.jour === j && c.h1 < h2 && h1 < c.h2);
  if (!cases.length) return 1;
  return cases.some(c => c.v === 0) ? 0 : cases.some(c => c.v === 2) ? 2 : 1;
}
const enCours = (ens, date, h1, h2) => (ens?.cours || []).some(c => c.date === date && c.h1 < h2 && h1 < c.h2);

/* ─── 1. LES DÉPLACEMENTS ─── */

const coutJour = (D, lignes, date) => {
  const L = lignes.filter(l => l.date === date);
  if (!L.some(l => l.nature === 'ecrit')) return 0;
  return optimiserEcrits({ ...D, examens: { ...D.examens, lignes: L } })?.propose?.surveillants || 0;
};

/**
 * Cherche les déplacements utiles. `dispo` = la réponse de `GET /examens/disponibilites`. Rend { deplacements, avant, apres, examines }.
 * `options.limite` (ms) borne le temps de calcul ; `options.auPas` est appelé de temps en temps (avancement, 0 → 1).
 */
export async function chercherDeplacements(D, dispo, options = {}) {
  const { limite = 12000, auPas = null } = options;
  const debut = Date.now();
  const ens = dispo?.enseignants || [];
  const retouches = D.examens.retouches || {};
  const decides = new Set((D.examens.deplacements || []).filter(d => d.statut !== 'propose').map(d => d.cle));
  const lignes = D.examens.lignes.map(l => ({ ...l }));
  const titulaires = new Map(lignes.map(l => [l, titulairesDe(l).map(n => rapprocherEnseignant(n, ens)).filter(Boolean)]));
  const cache = new Map();
  const cout = date => { if (!cache.has(date)) cache.set(date, coutJour(D, lignes, date)); return cache.get(date); };
  const dates = [...new Set(lignes.filter(l => l.date).map(l => l.date))].sort();
  const avant = dates.reduce((t, d) => t + cout(d), 0);

  // Les candidats : les écrits qui ne sont ni fixés à la main, ni déjà décidés, ni déjà déplacés ; les plus petits d'abord.
  const ecrits = () => lignes.filter(l => l.nature === 'ecrit' && l.date);
  const mobiles = ecrits().filter(l => !retouches[cleActivite(l)] && !decides.has(cleOrigine(l)) && !l.deplace)
    .sort((a, b) => (a.eff ?? 30) - (b.eff ?? 30) || a.date.localeCompare(b.date) || a.h1 - b.h1);
  const deplacements = [];
  let examines = 0;
  for (const [k, l] of mobiles.entries()) {
    if (Date.now() - debut > limite) break;
    if (auPas && k % 8 === 0) { auPas(k / mobiles.length); await new Promise(r => setTimeout(r, 0)); }
    const dur = l.h2 - l.h1;
    const sem = lundi(l.date);
    const weekEnd = jourSemaine(l.date) >= 6;
    // Les créneaux qui ont un sens : l'heure de début d'un autre écrit de la même semaine, de durée voisine.
    const creneaux = new Map();
    for (const p of ecrits()) {
      if (p === l || lundi(p.date) !== sem || (jourSemaine(p.date) >= 6 && !weekEnd)) continue;
      if (Math.abs((p.h2 - p.h1) - dur) > 60) continue;
      if (p.date === l.date && p.h1 === l.h1) continue;
      creneaux.set(`${p.date}|${p.h1}`, { date: p.date, h1: p.h1, h2: p.h1 + dur, avec: p });
    }
    const origine = { date: l.date, h1: l.h1, h2: l.h2 };
    const coutAvant = d => cout(d);
    let meilleur = null;
    for (const c of creneaux.values()) {
      // Une cohorte n'a jamais deux examens dans la même demi-journée.
      if (lignes.some(o => o !== l && o.date === c.date && o.nature !== 'aucune' && memeCohorte(o, l)
        && (demiJournee(o.h1) === demiJournee(c.h1) || chevauche(o, c)))) continue;
      // Ses titulaires : libres à ce moment-là.
      const tit = titulaires.get(l);
      if (tit.some(t => niveauAgenda(t, c.date, c.h1, c.h2) === 0 || enCours(t, c.date, c.h1, c.h2))) continue;
      if (tit.some(t => lignes.some(o => o !== l && o.date === c.date && chevauche(o, c) && titulaires.get(o)?.includes(t)))) continue;
      examines++;
      const jours = [...new Set([origine.date, c.date])];
      const v0 = jours.reduce((t, d) => t + coutAvant(d), 0);
      Object.assign(l, { date: c.date, h1: c.h1, h2: c.h2 });
      const v1 = jours.reduce((t, d) => t + coutJour(D, lignes, d), 0);
      Object.assign(l, origine);
      const gain = v0 - v1;
      const orange = tit.some(t => niveauAgenda(t, c.date, c.h1, c.h2) === 2);
      if (gain >= 1 && (!meilleur || gain > meilleur.gain || (gain === meilleur.gain && !orange && meilleur.orange))) meilleur = { ...c, gain, orange };
    }
    if (!meilleur) continue;
    Object.assign(l, { date: meilleur.date, h1: meilleur.h1, h2: meilleur.h2 });
    for (const d of new Set([origine.date, meilleur.date])) cache.delete(d);
    const tit = titulaires.get(l);
    deplacements.push({
      cle: cleOrigine({ ...l, date: origine.date, h1: origine.h1, h2: origine.h2 }),
      ri: l.ri, ecole: l.ecole || null, section: l.section, annee: l.annee, intitule: l.intitule, eff: l.eff ?? null,
      de: origine, date: meilleur.date, h1: meilleur.h1, h2: meilleur.h2, gain: meilleur.gain,
      raison: `${meilleur.date === origine.date ? `Même jour, ${heure(meilleur.h1)}` : `${dateC(meilleur.date)} ${heure(meilleur.h1)}`} : rejoint ${court(`${meilleur.avec.section || ''} ${meilleur.avec.annee || ''}`)} — ${meilleur.gain} surveillant${meilleur.gain > 1 ? 's' : ''} de moins.`
        + (tit.length ? (meilleur.orange ? ' Le titulaire est en orange dans son agenda.' : ' Le titulaire est libre.') : ' Titulaire inconnu de Lucie : à vérifier.'),
    });
  }
  const apres = dates.reduce((t, d) => t + cout(d), 0);
  auPas?.(1);
  return { deplacements, avant, apres, examines, complet: Date.now() - debut <= limite };
}

/* ─── 2. LES SURVEILLANTS ─── */

/**
 * Propose qui surveille où. `S` = surveillanceSession(D, P). Rend { propositions, enseignants, restent, renforts }.
 * Une proposition : { date, local, h1, h2, nom, prof_id, renfort, raison }. `maxRenfort` (minutes) : le temps au plus confié à chaque renfort.
 */
export function proposerSurveillants(S, dispo, { maxRenfort = 16 * 60, D = null, plafond = 3 } = {}) {
  const ens = (dispo?.enseignants || []).map(e => ({ ...e, du: duEnMinutes(e.etp), nb: 0, fait: 0, oral: 0, correction: 0, ecrits: 0, ajoute: 0, occupe: [...(e.cours || [])], jours: new Set(), sem: new Map() }));
  // Ce qu'il lui reste : les heures de son dû, ou à défaut les surveillances du minimum.
  const doit = e => e.fait + e.ajoute < e.du || e.nb < SURVEILLANCES_MINIMUM;
  // Interroger et corriger font partie du dû (Charles, 17/12/2026) ; un écrit à corriger donne une demi-journée.
  if (D) for (const [nom, t] of travauxExamens(D)) {
    const e = rapprocherEnseignant(nom, ens); if (!e) continue;
    e.oral += t.oral; e.ecrits += t.ecrits.length; e.correction += t.ecrits.length * CORRECTION_PAR_ECRIT; e.fait += t.oral + t.ecrits.length * CORRECTION_PAR_ECRIT;
    for (const o of t.oraux) e.occupe.push({ date: o.date, h1: o.h1, h2: o.h2 });
  }
  const demiDe = g => `${g.date}|${g.h1 < 750 ? 'm' : 'a'}`;
  const marquer = (e, g) => { const k = lundiDe(g.date); (e.sem.get(k) || e.sem.set(k, new Set()).get(k)).add(demiDe(g)); };
  // Qui a des copies ne surveille pas plus de `plafond` demi-journées dans une même semaine (une demi-journée déjà prise ne compte pas deux fois).
  const sousPlafond = (e, g) => !e.ecrits || (e.sem.get(lundiDe(g.date))?.has(demiDe(g))) || (e.sem.get(lundiDe(g.date))?.size || 0) < plafond;
  const renforts = (dispo?.renforts || []).map(r => ({ nom: r.nom, ajoute: 0, occupe: [] }));
  const parNom = new Map();
  // Ce que chacun fait déjà (titulaire compris), et où il est déjà.
  for (const g of S) for (const p of g.personnes) {
    const e = parNom.has(p.nom) ? parNom.get(p.nom) : parNom.set(p.nom, rapprocherEnseignant(p.nom, ens)).get(p.nom);
    if (e) { e.fait += g.h2 - g.h1; e.nb++; e.occupe.push({ date: g.date, h1: g.h1, h2: g.h2 }); e.jours.add(g.date); marquer(e, g); continue; }
    const r = renforts.find(x => x.nom.toUpperCase() === p.nom.toUpperCase());
    if (r) r.occupe.push({ date: g.date, h1: g.h1, h2: g.h2 });
  }
  const libre = (x, g) => !x.occupe.some(o => o.date === g.date && chevauche(o, g));
  const propositions = [];
  let restent = 0;
  const besoins = S.filter(g => g.manque > 0).sort((a, b) => a.date.localeCompare(b.date) || a.h1 - b.h1 || b.manque - a.manque);
  for (const g of besoins) {
    for (let k = 0; k < g.manque; k++) {
      const cand = ens.filter(e => doit(e) && libre(e, g) && sousPlafond(e, g) && niveauAgenda(e, g.date, g.h1, g.h2) !== 0)
        .map(e => ({ e, score: (e.nb < SURVEILLANCES_MINIMUM ? 1 : 0) + (e.du > 0 ? Math.max(0, e.du - e.fait - e.ajoute) / e.du : 0) + (e.jours.has(g.date) ? 0.3 : 0) - (niveauAgenda(e, g.date, g.h1, g.h2) === 2 ? 0.25 : 0) }))
        .sort((a, b) => b.score - a.score || a.e.nom.localeCompare(b.e.nom, 'fr'))[0]?.e;
      if (cand) {
        cand.ajoute += g.h2 - g.h1; cand.nb++; cand.occupe.push({ date: g.date, h1: g.h1, h2: g.h2 }); cand.jours.add(g.date); marquer(cand, g);
        const reste = Math.max(0, cand.du - cand.fait - cand.ajoute);
        propositions.push({ date: g.date, local: g.local, h1: g.h1, h2: g.h2, nom: `${String(cand.nom).toUpperCase()} ${cand.prenom || ''}`.trim(), prof_id: cand.id, renfort: false,
          raison: `${niveauAgenda(cand, g.date, g.h1, g.h2) === 2 ? 'orange dans son agenda ; ' : ''}${reste > 0 ? `il lui reste ${heure(reste)} à faire` : `minimum de ${SURVEILLANCES_MINIMUM} surveillances (${cand.nb}/${SURVEILLANCES_MINIMUM})`}${cand.ecole && cand.ecole !== 'IIP' ? ` · ${cand.ecole}` : ''}` });
        continue;
      }
      const r = renforts.filter(x => libre(x, g) && x.ajoute + (g.h2 - g.h1) <= maxRenfort).sort((a, b) => a.ajoute - b.ajoute)[0];
      if (r) {
        r.ajoute += g.h2 - g.h1; r.occupe.push({ date: g.date, h1: g.h1, h2: g.h2 });
        propositions.push({ date: g.date, local: g.local, h1: g.h1, h2: g.h2, nom: r.nom, prof_id: null, renfort: true, raison: 'renfort du secrétariat' });
        continue;
      }
      restent++;
    }
  }
  return {
    propositions, restent,
    enseignants: ens.map(e => ({ id: e.id, nom: e.nom, prenom: e.prenom, etp: e.etp, ecole: e.ecole || 'IIP', nb: e.nb, du: e.du, fait: e.fait, ajoute: e.ajoute, oral: e.oral, correction: e.correction, ecrits: e.ecrits,
      agenda: (e.agenda || []).length > 0, cours: (e.cours || []).length })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    renforts: renforts.map(r => ({ nom: r.nom, ajoute: r.ajoute })),
  };
}

export { dateC, heure };

/* ─── LES NOMS PROCHES (Charles, 16/12/2026 : « je dois faire les rapprochements entre noms et prénoms proches… car ils sont en HE ») ───
 * Lucie PROPOSE des groupes ; on confirme et on choisit le nom gardé (serveur : `salles_examens_alias`). Deux écritures sont proches
 * quand leurs noms de famille (mots de plus de deux lettres) sont les mêmes, l'un contenu dans l'autre (« DUPONT » / « Jean DUPONT »),
 * ou à une lettre près (« DUPOND » / « DUPONT », dès cinq lettres) — et que leurs initiales ne se contredisent pas. */
const TITRES_N = new Set(['MME', 'MMES', 'M', 'MR', 'MM', 'DR', 'PR', 'MLLE', 'MADAME', 'MONSIEUR', 'PROF']);
const sansAcc = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z' -]/g, ' ').replace(/\s+/g, ' ').trim();
export function analyserNom(n) {
  const mots = sansAcc(String(n).replace(/\./g, ' ')).split(' ').filter(m => m && !TITRES_N.has(m));
  return { longs: mots.filter(m => m.replace(/[-']/g, '').length > 2), inits: mots.filter(m => m.replace(/[-']/g, '').length <= 2).map(m => m[0]) };
}
const unePres = (a, b) => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
};
export function nomsProches(x, y) {
  const A = analyserNom(x), B = analyserNom(y);
  if (!A.longs.length || !B.longs.length) return false;
  // Le plus court (en mots longs) doit se retrouver dans l'autre, mot pour mot ou à une lettre près.
  const [P, G] = A.longs.length <= B.longs.length ? [A, B] : [B, A];
  const reste = [...G.longs];
  for (const m of P.longs) { const k = reste.findIndex(r => unePres(m, r)); if (k < 0) return false; reste.splice(k, 1); }
  // Le prénom : ce que l'un en dit (initiales, ou mots en plus du nom de famille) ne doit pas contredire l'autre. Qui n'en dit rien
  // ne contredit personne (« Mme MARTIN » ~ « MARTIN C. »).
  // Un prénom composé donne une initiale par partie : « Jean-Christophe » répond à « J. » comme à « C. ».
  const prenomDe = (Z, W) => [...Z.inits.flatMap(i => i.split(/[-']/).filter(Boolean).map(x => x[0])),
    ...Z.longs.filter(m => !W.longs.some(r => unePres(m, r))).flatMap(m => m.split('-').filter(Boolean).map(x => x[0]))];
  const pa = prenomDe(A, B), pb = prenomDe(B, A);
  return !pa.length || !pb.length || pa.some(i => pb.includes(i));
}
/** Un nom qui ne dit rien du prénom (« DUPONT », « Mme DUPONT ») : il ne se rattache qu'à un seul groupe, jamais il n'en réunit deux. */
const EQUIPE = /^\s*[ée]quipe\b/i;
const sansPrenom = n => { const a = analyserNom(n); return !a.inits.length && a.longs.length <= 1; };
/** Toutes les personnes que nomme la session (titulaires, surveillants du fichier, surveillances posées), avec leur nombre d'apparitions,
 *  et les groupes de noms proches encore à confirmer. `ecartes` : les groupes déjà jugés « pas les mêmes » (leurs signatures). */
export function personnesDeLaSession(D, nomsDe, ecartes = new Set()) {
  const compte = new Map();
  const ajouter = n => { const k = String(n || '').replace(/\s+/g, ' ').trim(); if (k.replace(/[^A-Za-z]/g, '').length < 3) return; compte.set(k, (compte.get(k) || 0) + 1); };
  for (const l of D.examens.lignes) for (const n of nomsDe(l)) ajouter(n);
  for (const s of D.examens.surveillances || []) if (s.sens !== 'retrait') ajouter(s.nom);
  const noms = [...compte.keys()];
  // Regrouper par proximité (union-find), en ne comparant que des noms qui partagent une lettre de tête de nom de famille.
  const pere = new Map(noms.map(n => [n, n]));
  const racine = n => { while (pere.get(n) !== n) n = pere.get(n); return n; };
  const parTete = new Map();
  for (const n of noms) for (const m of analyserNom(n).longs) { const t = m.slice(0, 2); (parTete.get(t) || parTete.set(t, []).get(t)).push(n); }
  const paires = [];
  for (const L of parTete.values()) for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) {
    // « Équipe SI », « Équipe sage-femme » : des équipes, pas des personnes — jamais réunies entre elles.
    if (L[i] !== L[k] && !EQUIPE.test(L[i]) && !EQUIPE.test(L[k]) && nomsProches(L[i], L[k])) paires.push([L[i], L[k]]);
  }
  for (const [a, b] of paires) if (!sansPrenom(a) && !sansPrenom(b)) pere.set(racine(a), racine(b));
  for (const n of noms.filter(sansPrenom)) {
    const cibles = new Set(paires.filter(([a, b]) => a === n || b === n).map(([a, b]) => (a === n ? b : a)).filter(m => !sansPrenom(m)).map(racine));
    const nus = paires.filter(([a, b]) => (a === n || b === n) && sansPrenom(a === n ? b : a)).map(([a, b]) => (a === n ? b : a));
    if (cibles.size === 1) pere.set(racine(n), [...cibles][0]);
    else if (!cibles.size) for (const m of nus) pere.set(racine(m), racine(n));
  }
  const groupes = new Map();
  for (const n of noms) { const r = racine(n); (groupes.get(r) || groupes.set(r, []).get(r)).push(n); }
  const aConfirmer = [...groupes.values()].filter(g => g.length > 1)
    .map(g => g.sort((a, b) => compte.get(b) - compte.get(a) || b.length - a.length))
    .map(g => ({ signature: [...g].sort().join(' | '), noms: g.map(n => ({ nom: n, n: compte.get(n) })) }))
    .filter(g => !ecartes.has(g.signature))
    .sort((a, b) => a.noms[0].nom.localeCompare(b.noms[0].nom, 'fr'));
  return { personnes: noms.map(n => ({ nom: n, n: compte.get(n) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), aConfirmer };
}

/* ───────────── L'annuaire : des noms complets pour les noms abrégés des examens ─────────────
 * Charles, 16/12/2026 : les listes de la HELB ne disent souvent que « A.Dufrasne ». On dépose un annuaire (liste de contacts en texte,
 * classeur des coordonnées) ; il ne quitte pas le navigateur — seuls les noms complets qu'on confirme s'écrivent, comme une réunion de noms. */
const DOMAINES = [[/helb-prigogine\.be$/i, 'HELB'], [/institut-prigogine\.be$/i, 'IIP']];
const estMaj = m => /[A-ZÀ-Ý]/.test(m) && m === m.toUpperCase();
const capitaliser = m => m.toLowerCase().replace(/(^|[-' ])(\p{L})/gu, (x, a, b) => a + b.toUpperCase());
/** « NOM Prénom » ou « Prénom NOM » → { nom, prenom, complet } ; null si l'on ne sait pas séparer. */
export function lireNomComplet(brut) {
  const mots = String(brut || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (mots.length < 2) return null;
  // « de », « van », « la »… collés devant le nom en capitales appartiennent au nom.
  const PART = /^(de|du|des|la|le|van|von|der|den|ter|ten|d'|el|al|ben)$/i;
  const dansNom = mots.map(estMaj);
  for (let i = mots.length - 2; i >= 0; i--) if (!dansNom[i] && dansNom[i + 1] && PART.test(mots[i])) dansNom[i] = true;
  const nom = mots.filter((m, i) => dansNom[i]).map(m => m.toUpperCase()), prenom = mots.filter((m, i) => !dansNom[i]);
  if (!nom.length || !prenom.length) return null;
  const n = nom.join(' '), p = prenom.map(capitaliser).join(' ');
  return { nom: n, prenom: p, complet: `${n} ${p}` };
}
/** Les sections d'une étiquette (« Kiné-SI-Ergo », « Enseignants ORTHO de Vinci », « OPTO / ORTHO »), écrites comme dans l'horaire des examens. */
const ALIAS_SECTION = { SF: 'BSF', SI: 'BIRSG', PED: 'PEDIA', SC: 'SCO', SCOM: 'SCO', GERIATRIE: 'GERIA', PSYCHOMOTRICITE: 'PSYCHOMOT' };
const SECTIONS_CONNUES = new Set(['BIRSG', 'PODO', 'SIAMU', 'BSF', 'OPTO', 'ORTHO', 'HBD', 'PEDIA', 'CDS', 'KINE', 'PSYCHOMOT', 'ONCO', 'ERGO', 'AS',
  'TIM', 'ARTHE', 'MSI', 'CREA', 'CAP', 'GERIA', 'COMAV', 'PARA', 'ATNUP', 'OPTI', 'SCO', 'AEJE', 'AESI']);
export function sectionsDe(t) {
  const r = new Set();
  for (const m of sansAcc(t).split(/[^A-Z]+/)) { const k = ALIAS_SECTION[m] || m; if (SECTIONS_CONNUES.has(k)) r.add(k); }
  return r;
}
/** Les lignes d'un annuaire → [{ complet, nom, prenom, courriel, ecole, sections, statut, source }]. `lignes` : tableaux de cellules
 *  (texte découpé aux tabulations, ou feuille d'un classeur). La colonne du nom se reconnaît à son intitulé (« Nom… »), sinon c'est la
 *  première ; le courriel, à son « @ » ; « Sections » et « Statut » à leur intitulé ; une liste de contacts donne ses sections par son nom. */
export function lireAnnuaire(lignes, fichier = '') {
  let col = 0, debut = 0, colSec = -1, colStat = -1;
  const tete = lignes.findIndex(l => (l || []).some(c => /^\s*nom\b/i.test(String(c || '')) && !/groupe/i.test(String(c || ''))));
  if (tete >= 0 && tete < 10) {
    const T = lignes[tete].map(c => String(c || ''));
    col = T.findIndex(c => /^\s*nom\b/i.test(c)); colSec = T.findIndex(c => /section/i.test(c)); colStat = T.findIndex(c => /statut/i.test(c));
    debut = tete + 1;
  }
  let source = fichier.replace(/\.[a-z]+$/i, ''), secSource = sectionsDe(source);
  const vus = new Map();
  for (const l of lignes.slice(debut)) {
    const cel = (l || []).map(c => String(c ?? '').trim());
    if (/^nom du groupe/i.test(cel[0] || '')) { source = cel[1] || source; secSource = sectionsDe(source); continue; }
    if (/^membres/i.test(cel[0] || '')) continue;
    const n = lireNomComplet(cel[col]);
    if (!n) continue;
    const courriel = cel.find(c => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c)) || '';
    const ecole = (DOMAINES.find(([re]) => re.test(courriel)) || [])[1] || null;
    const sections = new Set([...secSource, ...(colSec >= 0 ? sectionsDe(cel[colSec]) : [])]);
    const statut = colStat >= 0 ? cel[colStat] : '';
    const k = sansAcc(n.complet);
    const a = vus.get(k);
    if (!a) vus.set(k, { ...n, courriel, ecole, sections, statut, source });
    else { if (!a.ecole && ecole) a.ecole = ecole; for (const x of sections) a.sections.add(x); a.statut = a.statut || statut; }
  }
  return [...vus.values()];
}
/** Deux annuaires réunis : une personne une fois, ses sections et sa source mises ensemble. */
export function reunirAnnuaires(...listes) {
  const m = new Map();
  for (const a of listes.flat()) {
    const k = sansAcc(a.complet), b = m.get(k);
    if (!b) m.set(k, { ...a, sections: new Set(a.sections || []) });
    else { if (!b.ecole && a.ecole) b.ecole = a.ecole; for (const x of a.sections || []) b.sections.add(x); b.statut = b.statut || a.statut;
      if (a.source && !String(b.source).includes(a.source)) b.source = `${b.source} · ${a.source}`; }
  }
  return [...m.values()];
}
const memeNom = (a, b) => sansAcc(a).replace(/\s+/g, ' ') === sansAcc(b).replace(/\s+/g, ' ');
/** Pour chaque nom de la session, l'entrée de l'annuaire qui le complète. Rend { propositions: [{ complet, ecole, variantes: [{ nom, n, approx }], deja }],
 *  ambigus: [{ nom, candidats }] } — une proposition réunit tous les noms de la session qui mènent à la même entrée. */
export function proposerDepuisAnnuaire(personnes, annuaire, sectionsDuNom = new Map()) {
  const parEntree = new Map(), ambigus = [];
  for (const p of personnes) {
    if (annuaire.some(a => memeNom(a.complet, p.nom))) { const a = annuaire.find(x => memeNom(x.complet, p.nom)); (parEntree.get(a) || parEntree.set(a, { variantes: [], deja: true }).get(a)).deja = true; continue; }
    let cand = annuaire.filter(a => nomsProches(p.nom, a.complet));
    if (!cand.length) continue;
    // Le nom de famille écrit tel quel l'emporte sur celui à une lettre près.
    const A = analyserNom(p.nom);
    const exacts = cand.filter(a => A.longs.every(m => analyserNom(a.nom).longs.includes(m) || analyserNom(a.prenom).longs.includes(m)));
    if (exacts.length) cand = exacts;
    if (cand.length > 1) {
      // La section des examens où le nom paraît départage : un seul candidat qui y enseigne est proposé (toujours à confirmer).
      const S = sectionsDuNom.get(p.nom) || new Set();
      const dans = cand.filter(a => [...(a.sections || [])].some(x => S.has(x)));
      ambigus.push({ nom: p.nom, n: p.n, sections: [...S], candidats: cand, suggere: dans.length === 1 ? dans[0].complet : null });
      continue;
    }
    const a = cand[0];
    const e = parEntree.get(a) || parEntree.set(a, { variantes: [], deja: false }).get(a);
    e.variantes.push({ nom: p.nom, n: p.n, approx: !exacts.length });
  }
  const propositions = [...parEntree.entries()].filter(([, e]) => e.variantes.length)
    .map(([a, e]) => ({ complet: a.complet, ecole: a.ecole, variantes: e.variantes, deja: e.deja }))
    .sort((x, y) => x.complet.localeCompare(y.complet, 'fr'));
  return { propositions, ambigus: ambigus.sort((x, y) => x.nom.localeCompare(y.nom, 'fr')) };
}
