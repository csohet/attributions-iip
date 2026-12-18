// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA SESSION DE JANVIER : LES LOCAUX PROPOSÉS. `D.examens` (serveur, `lib/examensJanvier.js`) porte une ligne par épreuve ou
 * activité de l'horaire du campus — date, heures, intitulé, nature (écrit, oral, cours, aucune), effectif calculé — et les places de
 * chaque local EN EXAMEN (`places[nom] = { 1: une classe, 2: deux classes }`).
 *
 * La règle, jour par jour : d'abord les écrits, du plus grand au plus petit — le plus petit local d'examen où l'épreuve tient seule
 * (places « 1 classe ») ; sinon un local où une autre épreuve écrite est déjà, si les deux tiennent en « 2 classes » ; sinon l'épreuve se
 * partage entre plusieurs locaux libres (cinq au plus, comme le fichier) ; ce qui ne tient nulle part est signalé. Puis les cours et TP
 * (capacité ordinaire du local), puis les oraux (le plus petit local libre : l'examinateur reçoit les étudiants un à un). Un effectif
 * inconnu compte pour 30 et se signale. Un cours ou un oral qui ne trouve aucun local de la liste libre est « à loger hors de la liste » :
 * le campus a d'autres locaux (laboratoires, salles de pratique) que la feuille des places en examen ne nomme pas. Deux activités se chevauchent dès qu'elles partagent une minute.
 */
import { codeLocal } from './plansCampus.js';
export const EFFECTIF_INCONNU = 30;
const norm = s => String(s || '').replace(/\*/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Les locaux utilisables : ceux de la feuille des places, rapprochés des salles de la simulation (« P2 524 » → « P2 524 Aud. … »). */
export function locauxExamen(D) {
  const ex = D.examens; if (!ex) return [];
  const salles = D.salles.map(s => ({ nom: s[0], cap: s[1] }));
  return Object.entries(ex.places || {}).map(([nom, p]) => {
    const s = salles.find(x => norm(x.nom) === norm(nom) || norm(x.nom).startsWith(norm(nom) + ' ')) || null;
    return { nom, salle: s?.nom || nom, cap: s?.cap ?? p[1] ?? null, p1: p[1] ?? null, p2: p[2] ?? null };
  }).sort((a, b) => (a.p1 || 0) - (b.p1 || 0));
}

const chevauche = (a, b) => a.h1 < b.h2 && b.h1 < a.h2;
/** La clé d'une activité, la même que celle du serveur (`lib/retouchesJanvier.js`) : date, heure de début, intitulé. */
export const cleActivite = l => `${l.date}|${l.h1}|${String(l.intitule || '').trim()}`;

/** Rend { parLigne: Map ri → { locaux: [[nom, n]], tot, manque, inconnu, partage }, jours: [date], locaux }. */
export function proposerSessionJanvier(D) {
  const ex = D.examens; if (!ex) return null;
  const locaux = locauxExamen(D);
  const parLigne = new Map();
  const jours = [...new Set(ex.lignes.map(l => l.date))].sort();
  const RANG = { ecrit: 0, cours: 1, oral: 2 };
  for (const date of jours) {
    const occ = new Map(locaux.map(l => [l.nom, []]));   // nom → [{ h1, h2, nature, n }]
    const libre = (l, it) => occ.get(l.nom).filter(o => chevauche(o, it));
    const poser = (l, it, n) => occ.get(l.nom).push({ h1: it.h1, h2: it.h2, nature: it.nature, n });
    // LES RETOUCHES D’ABORD : ce que l'IIP a fixé occupe ses locaux ; Lucie place le reste autour. Puis LES LOCAUX DU FICHIER
    // (Charles, 14/12 : « ses locaux font foi ») : une ligne où la gestion des locaux a déjà posé ses locaux les garde ; le simulateur contrôle.
    // Une retouche vaut pour sa clé ; les locaux du fichier, pour SA ligne (plusieurs groupes d'un TP partagent date, heure et intitulé).
    const fixes = ex.retouches || {};
    const fixeDe = l => fixes[cleActivite(l)] || (l.posees?.length ? { locaux: l.posees, fichier: true } : null);
    for (const it of ex.lignes.filter(l => l.date === date && fixeDe(l))) {
      const f = fixeDe(it);
      const r = { locaux: [], tot: it.eff, manque: 0, inconnu: it.eff == null, partage: f.locaux.length > 1, deux: false, conflit: false,
        ...(f.fichier ? { fichier: true } : { retouche: { par: f.par, le: f.le } }) };
      let assis = 0;
      for (const [nom, k] of f.locaux) {
        const l = locaux.find(x => x.nom === nom || norm(x.nom) === norm(nom) || norm(x.salle).startsWith(norm(nom)));
        if (!l) { r.locaux.push([nom, k ?? null]); assis += k || 0; continue; }   // un local hors de la feuille des places : gardé tel quel
        const v = k ?? (f.locaux.length === 1 ? it.eff : null);
        const deja = libre(l, it);
        if (it.nature === 'ecrit' && deja.length) { r.deux = true; if (deja.some(o => o.nature !== 'ecrit') || deja.length > 1) r.conflit = true; }
        else if (deja.length) r.conflit = true;
        poser(l, it, v); r.locaux.push([l.nom, v]); assis += v || 0;
        // La place qui compte : en écrit, les places d'examen (une ou deux classes) ; en cours, la capacité du local ; un oral reçoit un à un.
        const tient = it.nature === 'ecrit' ? (r.deux ? l.p2 ?? l.p1 : l.p1) : it.nature === 'cours' ? l.cap ?? l.p1 : null;
        if (v != null && tient != null && v > tient) r.manque += v - tient;
      }
      if (it.nature === 'ecrit' && it.eff != null && f.locaux.every(([, k]) => k != null)) r.manque += Math.max(0, it.eff - assis);
      parLigne.set(it.ri, r);
    }
    const items = ex.lignes.filter(l => l.date === date && l.nature !== 'aucune' && !fixeDe(l))
      .sort((a, b) => (RANG[a.nature] - RANG[b.nature]) || ((b.eff ?? EFFECTIF_INCONNU) - (a.eff ?? EFFECTIF_INCONNU)) || a.h1 - b.h1);
    for (const it of items) {
      const n = it.eff ?? EFFECTIF_INCONNU;
      const r = { locaux: [], tot: it.eff, manque: 0, inconnu: it.eff == null, partage: false, deux: false };
      if (it.nature === 'ecrit') {
        let l = locaux.find(x => x.p1 != null && n <= x.p1 && !libre(x, it).length);
        if (!l) {
          l = locaux.find(x => { const o = libre(x, it); return x.p2 != null && o.length === 1 && o[0].nature === 'ecrit' && o[0].n <= x.p2 && n <= x.p2; });
          if (l) r.deux = true;
        }
        if (l) { poser(l, it, n); r.locaux.push([l.nom, n]); }
        else {
          // Partager l'épreuve entre les plus grands locaux libres.
          let reste = n;
          // À chaque pas : le plus petit local libre qui prend tout le reste, sinon le plus grand libre.
          while (reste > 0 && r.locaux.length < 5) {
            const libres = locaux.filter(x => x.p1 != null && !libre(x, it).length);
            const x = libres.find(y => y.p1 >= reste) || libres[libres.length - 1];
            if (!x) break;
            const k = Math.min(reste, x.p1); poser(x, it, k); r.locaux.push([x.nom, k]); reste -= k;
          }
          r.partage = r.locaux.length > 1; r.manque = Math.max(0, reste);
        }
      } else if (it.nature === 'cours') {
        const l = locaux.find(x => (x.cap ?? 0) >= n && !libre(x, it).length) || [...locaux].reverse().find(x => !libre(x, it).length);
        if (l) { poser(l, it, n); r.locaux.push([l.nom, it.eff ?? null]); r.manque = it.eff == null ? 0 : Math.max(0, n - (l.cap ?? n)); } else r.hors = true;
      } else {
        const l = locaux.find(x => !libre(x, it).length);
        if (l) { poser(l, it, null); r.locaux.push([l.nom, it.eff ?? null]); } else r.hors = true;
      }
      parLigne.set(it.ri, r);
    }
  }
  return { parLigne, jours, locaux };
}

/** Les chiffres d'un jour (ou de toute la session) : épreuves, étudiants assis en écrit, pic d'occupation, ce qui ne tient pas. */
export function chiffresSession(D, P, date = null) {
  const L = D.examens.lignes.filter(l => (!date || l.date === date) && l.nature !== 'aucune');
  const ecrits = L.filter(l => l.nature === 'ecrit');
  const res = { ecrits: ecrits.length, oraux: L.filter(l => l.nature === 'oral').length, cours: L.filter(l => l.nature === 'cours').length,
    etudiants: ecrits.reduce((t, l) => t + (l.eff || 0), 0), inconnus: ecrits.filter(l => l.eff == null).length,
    sansPlace: 0, partages: 0, deux: 0, hors: 0, conflits: 0, fichier: 0 };
  for (const l of L) { const r = P.parLigne.get(l.ri); if (!r) continue; if (r.manque) res.sansPlace++; if (r.hors) res.hors++; if (r.partage) res.partages++; if (r.deux) res.deux++; if (r.conflit) res.conflits++; if (r.fichier) res.fichier++; }
  return res;
}

/** Ce qui part dans le fichier rempli : { ri: { tot, locaux } }. */
export function affectationPourLeFichier(P) {
  const a = {};
  for (const [ri, r] of P.parLigne) a[ri] = { tot: r.tot ?? null, locaux: r.locaux };
  return a;
}

/** LES SURVEILLANTS (Charles, 14/12) : chaque personne, ses surveillances, et celles qui se chevauchent (deux salles à la même heure).
 *  Rend [{ nom, n, titulaire (surveillances comme titulaire), lignes: [ri], conflits: [[ri, ri]] }], du plus chargé au moins chargé. */
/** Un nombre dans les colonnes SURVEILLANCE (« 2 », « 1 surveillant supplémentaire ») est un nombre de surveillants demandés, pas une
 *  personne (Charles, 14/12 : « c'est quoi ces nombres ? »). Pour les horaires lus avant que le serveur ne les sépare. */
export const estNombreSurv = x => /^\d+(\s+surveillants?\b.*)?$/i.test(String(x).trim());
/** Deux personnes dans une même case, séparées par un tiret (« A.Dupont - B.Martin », « A.Dupont-B.Martin ») ; un nom composé
 *  (« Van-Damme ») reste entier : le tiret ne sépare que devant une initiale suivie d'un point, ou entouré d'espaces. */
export const SEP_PERSONNES = /\s*[+&]\s*|\s+-\s+|-(?=[A-Za-zÀ-ÿ]\.)/;
const couperNoms = x => String(x).split(SEP_PERSONNES).map(y => y.trim()).filter(Boolean);
export const nomsSurveillants = l => (l.surveillants || []).filter(x => !estNombreSurv(x)).flatMap(couperNoms);
export const besoinSurveillants = l => (l.surv_besoin || 0) + (l.surveillants || []).filter(estNombreSurv).reduce((t, x) => t + Number(/^\d+/.exec(String(x).trim())[0]), 0);

/** Les titulaires d'une épreuve (la colonne TITULAIRE(S) peut en nommer plusieurs). */
export const titulairesDe = l => String(l.titulaire || '').split(/[,;\/\n]|\s+et\s+/).flatMap(couperNoms);
/** QUI SURVEILLE UNE ÉPREUVE (Charles, 14/12 : « tous surveillent ») : à un écrit, chaque titulaire nommé est présent et surveille,
 *  avec les personnes des colonnes SURVEILLANCE ; ailleurs, seules ces colonnes. Rend [{ nom, titulaire }], sans doublon. */
export function surveillantsDe(l) {
  const vus = new Set(), out = [];
  const ajouter = (nom, titulaire) => { const k = nom.toUpperCase(); if (!vus.has(k)) { vus.add(k); out.push({ nom, titulaire }); } };
  if (l.nature === 'ecrit') for (const t of titulairesDe(l)) ajouter(t, true);
  for (const n of nomsSurveillants(l)) ajouter(n, false);
  return out;
}

export function surveillantsSession(D) {
  const ex = D.examens; if (!ex) return [];
  const par = new Map();
  const tit = new Map();
  for (const l of ex.lignes) for (const { nom, titulaire } of surveillantsDe(l)) {
    (par.get(nom) || par.set(nom, []).get(nom)).push(l); if (titulaire) tit.set(nom, (tit.get(nom) || 0) + 1);
  }
  return [...par.entries()].map(([nom, L]) => {
    L.sort((a, b) => a.date.localeCompare(b.date) || a.h1 - b.h1);
    const conflits = [];
    for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length && L[k].date === L[i].date; k++) if (chevauche(L[i], L[k])) conflits.push([L[i].ri, L[k].ri]);
    return { nom, n: L.length, titulaire: tit.get(nom) || 0, lignes: L.map(l => l.ri), conflits };
  }).sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'fr'));
}


/** QUI SURVEILLE OÙ (Charles, 14-15/12 : « je ne comprends pas qui surveille quel examen ; les liens entre organisation des examens et
 *  locaux » ; « le titulaire est dans le local de la colonne U ; parfois deux groupes dans un local, donc deux profs »).
 *  Pour chaque écrit : ses locaux dans l'ordre du fichier (LOCAL 1 = colonne U, puis 2…5, puis le local inclusif), les titulaires dans
 *  LOCAL 1, les surveillants nommés dans les locaux suivants, dans l'ordre des colonnes SURVEILLANCE ; un surveillant de plus que de
 *  locaux va au local qui a le plus d'étudiants par personne. Un local sans personne est « à trouver ».
 *  Puis, local par local, les écrits qui s'y chevauchent se réunissent : deux groupes dans un local, deux professeurs.
 *  Rend, pour un jour : [{ local, h1, h2, epreuves: [{ l, n, inclusif }], personnes: [{ nom, titulaire, ri }], etudiants, manque }]. */
export function surveillanceDuJour(D, P, date) {
  const places = [];   // { local, l, n, inclusif, personnes }
  for (const l of D.examens.lignes.filter(x => x.date === date && x.nature === 'ecrit')) {
    const r = P.parLigne.get(l.ri);
    const salles = (r?.locaux || []).map(([nom, n]) => ({ local: nom, l, n: n ?? null, inclusif: false, personnes: [] }));
    if (l.inclusif) salles.push({ local: l.inclusif[0], l, n: l.inclusif[1], inclusif: true, personnes: [] });
    if (!salles.length) continue;
    const gens = surveillantsDe(l);
    gens.filter(g => g.titulaire).forEach(g => salles[0].personnes.push({ ...g, ri: l.ri }));
    let k = salles[0].personnes.length ? 1 : 0;
    for (const g of gens.filter(x => !x.titulaire)) {
      if (k < salles.length) { salles[k++].personnes.push({ ...g, ri: l.ri }); continue; }
      const cible = [...salles].sort((a, b) => (b.n || 0) / (b.personnes.length || 0.5) - (a.n || 0) / (a.personnes.length || 0.5))[0];
      cible.personnes.push({ ...g, ri: l.ri });
    }
    places.push(...salles);
  }
  const groupes = [];
  for (const p of places.sort((a, b) => a.local.localeCompare(b.local) || a.l.h1 - b.l.h1)) {
    const fin = Math.max(p.l.h2, p.inclusif && p.l.tiers ? (minutesDe(p.l.tiers) ?? p.l.h2) : p.l.h2);
    const g = groupes.find(x => x.local === p.local && x.h1 < fin && p.l.h1 < x.h2);
    if (g) { g.epreuves.push(p); g.h2 = Math.max(g.h2, fin); g.h1 = Math.min(g.h1, p.l.h1); }
    else groupes.push({ local: p.local, h1: p.l.h1, h2: fin, epreuves: [p] });
  }
  const poses = (D.examens.surveillances || []).filter(x => x.date === date);
  return groupes.map(g => {
    let personnes = []; for (const e of g.epreuves) for (const x of e.personnes) if (!personnes.some(y => y.nom.toUpperCase() === x.nom.toUpperCase())) personnes.push(x);
    // Les gestes posés à la main sur ce local et ce créneau : un retrait ôte une personne du fichier, un ajout en met une.
    const ici = poses.filter(x => x.local === g.local && x.h1 < g.h2 && g.h1 < x.h2);
    const retires = ici.filter(x => x.sens === 'retrait');
    personnes = personnes.filter(x => !retires.some(r => r.nom.toUpperCase() === x.nom.toUpperCase())).map(x => ({ ...x, retrait: retires.find(r => r.nom.toUpperCase() === x.nom.toUpperCase())?.id }));
    for (const a of ici.filter(x => x.sens === 'ajout')) if (!personnes.some(y => y.nom.toUpperCase() === a.nom.toUpperCase())) personnes.push({ nom: a.nom, titulaire: a.role === 'titulaire', ri: null, pose: a.id });
    g.retires = retires;
    const etudiants = g.epreuves.reduce((t, e) => t + (e.n || 0), 0);
    // Côte à côte : des étudiants assis l'un à côté de l'autre (le damier du local) demandent un surveillant de plus.
    const coteACote = !!placerDansLesBancs(planDesBancs(D, g.local), g.epreuves.map(e => e.n || 0)).coteACote;
    const faut = surveillantsNecessaires(etudiants || 1, regleSurveillance(D, g.local), { coteACote });
    return { ...g, personnes, etudiants, faut, coteACote, manque: Math.max(0, faut - personnes.length) };
  }).sort((a, b) => a.h1 - b.h1 || a.local.localeCompare(b.local, 'fr', { numeric: true }));
}
const minutesDe = t => { const m = /(\d{1,2})\s*[hH:.]\s*(\d{0,2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2] || 0) : null; };

/** COMBIEN DE SURVEILLANTS DANS UN LOCAL D'ÉCRIT (Charles, 15/12 puis 17/12 — voir SEUIL_SURVEILLANCE) :
 *  2 jusqu'à 50 étudiants, 3 de 51 à 90, 4 de 91 à 130… ; un de plus côte à côte. Le titulaire compte parmi eux. */
/** LA RÈGLE DU 17/12/2026 (Charles : « 2 surveillants de base ; au-delà de 50 étudiants, un en plus tous les 40 ; si les étudiants sont
 *  l'un à côté de l'autre, 3 de base ») : 2 jusqu'à 50, 3 de 51 à 90, 4 de 91 à 130… ; côte à côte, un de plus d'office. */
export const SEUIL_SURVEILLANCE = 50;
export const REGLE_SURVEILLANCE = { base: 2, par: 40 };
/** LA RÈGLE PAR LOCAL (Charles, 16/12/2026 : « paramétrer, par local, combien de surveillants en fonction du nombre d'étudiants ») :
 *  celle du local, sinon celle de la session (« * »), sinon 2 + 1 par 40. `par` vide = jamais de surveillant en plus. */
export function regleSurveillance(D, local) {
  const b = D?.examens?.bancs || {};
  const r = (local != null && b[local]?.surv_base != null ? b[local] : null) || (b['*']?.surv_base != null ? b['*'] : null);
  return r ? { base: r.surv_base, par: r.surv_par || null, petit: r.surv_petit || null, propre: local != null && b[local]?.surv_base != null } : { ...REGLE_SURVEILLANCE, propre: false };
}
export const surveillantsNecessaires = (n, regle = REGLE_SURVEILLANCE, { coteACote = false } = {}) =>
  regle.petit && n <= regle.petit && !coteACote ? 1
    : regle.base + (coteACote ? 1 : 0) + (regle.par && n > SEUIL_SURVEILLANCE ? Math.floor((n - SEUIL_SURVEILLANCE - 1) / regle.par) + 1 : 0);
export const regleEnMots = r => `${r.petit ? `1 seul jusqu’à ${r.petit} étudiants, sinon ` : ''}${r.base} d’office${r.par ? `, +1 au-delà de ${SEUIL_SURVEILLANCE} étudiants puis par ${r.par}` : ''} ; un de plus si les étudiants sont côte à côte`;

/** LA RÉPARTITION OPTIMISÉE DES ÉCRITS (Charles, 15/12 : « maximiser les places, réduire les surveillants, respecter la grille de
 *  répartition ; deux groupes ensemble questionnaire A/B ») : jour par jour, les écrits du plus grand au plus petit ; chacun prend le
 *  choix qui ajoute le moins de surveillants — rejoindre en A/B un local où un seul écrit est déjà (les deux tiennent dans « 2 classes »,
 *  chacun pour soi, et commencent à 30 minutes au plus l'un de l'autre), ou le plus petit local libre où il tient seul (« 1 classe »),
 *  sinon les plus grands locaux libres. Seuls les locaux de la grille. Les écrits sans effectif comptent pour 30.
 *  Rend { parLigne: Map ri → [[local, n]], fichier: bilan, propose: bilan, nonLoges: [ri] } ; bilan = { locaux, surveillants, places, etudiants }. */
/** L'étage d'un local (« P2 », « R4 », « Tc1 ») ; le Nile est au P3. */
export const etageDuLocal = nom => { if (/nile/i.test(String(nom))) return 'P3'; const c = codeLocal(nom); return c ? c.split('.')[0] : null; };

export function optimiserEcrits(D, { regrouper = false } = {}) {
  const ex = D.examens; if (!ex) return null;
  const R = locauxExamen(D).filter(r => r.p1 > 0);
  const ecrits = ex.lignes.filter(l => l.nature === 'ecrit' && l.date);
  const effDe = l => l.eff ?? (l.posees?.reduce((t, [, n]) => t + (n || 0), 0) || EFFECTIF_INCONNU);
  const parLigne = new Map(), nonLoges = [];
  // REGROUPER (Charles, 18/12/2026 : « changer les groupes, mettre d'autres groupes ensemble », en proposition) : les groupes d'un même
  // examen au même moment — de la même section ou d'une autre — s'assoient ensemble, redécoupés selon les locaux ; et un auditoire peut
  // recevoir jusqu'à quatre écrits différents (questionnaires distincts). Sans `regrouper`, chaque ligne est placée pour elle-même.
  const nomEx = l => String(l.intitule || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const auditoire = new Map(R.map(r => [r.nom, regrouper && estAuditoire(D, r.nom)]));
  for (const date of [...new Set(ecrits.map(l => l.date))].sort()) {
    const occ = new Map(R.map(r => [r.nom, []]));   // nom → [{ l, n }] (l = la première ligne de l'unité)
    const unites = new Map();
    for (const l of ecrits.filter(x => x.date === date)) {
      const k = regrouper ? `${nomEx(l)}|${l.h1}|${l.h2}` : l.ri;
      (unites.get(k) || unites.set(k, []).get(k)).push(l);
    }
    const U = [...unites.values()].map(L => ({ L, l: L[0], n: L.reduce((t, x) => t + effDe(x), 0) }));
    for (const u of U.sort((a, b) => b.n - a.n || a.l.h1 - b.l.h1)) {
      const l = u.l; let n = u.n; const pris = [];
      // Un écrit qui a un partenaire possible (un autre écrit du jour qui commence à 30 minutes au plus) ne prend que la moitié A/B d'un
      // local libre : l'autre moitié reste pour son partenaire, et deux écrits dans un local coûtent moins que deux locaux.
      const partenaire = U.some(x => x !== u && Math.abs(x.l.h1 - l.h1) <= 30 && chevauche(x.l, l));
      // Les places possibles : un local libre (« 1 classe »), ou une part d'un local où d'autres écrits sont déjà : deux en salle (« 2 classes »),
      // jusqu'à quatre dans un auditoire quand on regroupe — chacun sa part des places « 2 classes ».
      const options = () => R.flatMap(r => {
        if (pris.some(([x]) => x === r.nom)) return [];
        const O = occ.get(r.nom).filter(o => chevauche(o.l, l));
        const rg = regleSurveillance(D, r.nom);
        if (!O.length) return [{ r, cap: partenaire && r.p2 ? r.p2 : r.p1, cout: k => surveillantsNecessaires(k, rg) }];
        const max = auditoire.get(r.nom) ? 4 : 2, k = O.length + 1;
        if (!r.p2 || k > max || O.some(o => Math.abs(o.l.h1 - l.h1) > 30)) return [];
        const part = k === 2 ? r.p2 : Math.floor(r.p2 * 2 / k);
        if (O.some(o => o.n > part)) return [];
        const deja = O.reduce((t, o) => t + o.n, 0);
        return [{ r, cap: part, cout: x => surveillantsNecessaires(deja + x, rg) - surveillantsNecessaires(deja, rg) }];
      });
      // D'abord : tout l'écrit en un seul endroit, au moindre coût, puis le moins de places perdues.
      const seul = options().filter(o => o.cap >= n).sort((a, b) => a.cout(n) - b.cout(n) || (a.cap - n) - (b.cap - n))[0];
      if (seul) { occ.get(seul.r.nom).push({ l, n }); pris.push([seul.r.nom, n]); n = 0; }
      // Sinon, le découper : à chaque pas, l'endroit qui assied le plus d'étudiants par surveillant ajouté.
      // Les groupes d'un même écrit restent proches (Charles, 18/12/2026) : à prix voisin, un local du même étage que le premier passe devant.
      while (n > 0) {
        const e0 = regrouper && pris.length ? etageDuLocal(pris[0][0]) : null;
        const o = options().map(o => { const k = Math.min(n, o.cap); return { ...o, k, prix: o.cout(k) / k + (e0 && etageDuLocal(o.r.nom) !== e0 ? 0.02 : 0) }; }).sort((a, b) => a.prix - b.prix || b.k - a.k)[0];
        if (!o) break;
        occ.get(o.r.nom).push({ l, n: o.k }); pris.push([o.r.nom, o.k]); n -= o.k;
      }
      // Un reste de quelques étudiants ne mérite pas un local de plus (deux surveillants) : il rejoint un local déjà pris pour cet écrit,
      // seul dans ce local, jusqu'à sa capacité « 1 classe ».
      for (let i = pris.length - 1; i > 0; i--) {
        const [nom, k] = pris[i]; if (k > 10) continue;
        const hote = pris.slice(0, i).find(([h, kh]) => { const r = R.find(x => x.nom === h); return occ.get(h).filter(o => chevauche(o.l, l)).length === 1 && kh + k <= r.p1; });
        if (!hote) continue;
        hote[1] += k; pris.splice(i, 1);
        occ.set(nom, occ.get(nom).filter(o => o.l !== l));
        occ.get(hote[0]).find(o => o.l === l).n = hote[1];
      }
      if (n > 0) for (const x of u.L) nonLoges.push(x.ri);
      // Rendre à chaque groupe sa part des locaux de l'unité.
      if (u.L.length === 1) parLigne.set(l.ri, pris);
      else {
        const reste = pris.map(([nom, k]) => [nom, k]);
        for (const x of u.L) {
          let besoin = effDe(x); const a = [];
          for (const r of reste) { if (besoin <= 0) break; const k = Math.min(besoin, r[1]); if (k > 0) { a.push([r[0], k]); r[1] -= k; besoin -= k; } }
          parLigne.set(x.ri, a);
        }
      }
    }
  }
  const cap = new Map(R.map(r => [r.nom, r]));
  const bilan = aff => {   // aff : [{ local, l, n }]
    const blocs = [];
    for (const a of aff.sort((x, y) => x.l.date.localeCompare(y.l.date) || x.l.h1 - y.l.h1)) {
      const b = blocs.find(x => x.local === a.local && x.date === a.l.date && x.h1 < a.l.h2 && a.l.h1 < x.h2);
      if (b) { b.n += a.n; b.k++; b.h2 = Math.max(b.h2, a.l.h2); } else blocs.push({ local: a.local, date: a.l.date, h1: a.l.h1, h2: a.l.h2, n: a.n, k: 1 });
    }
    return { locaux: blocs.length, surveillants: blocs.reduce((t, b) => t + surveillantsNecessaires(b.n || 1, regleSurveillance(D, b.local)), 0),
      etudiants: blocs.reduce((t, b) => t + b.n, 0),
      places: blocs.reduce((t, b) => { const r = cap.get(b.local); return t + (r ? (b.k > 1 ? (r.p2 || r.p1) * b.k : r.p1) : 0); }, 0) };
  };
  const norm2 = x => String(x).replace(/\*/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const nomGrille = new Map(R.map(r => [norm2(r.nom), r.nom]));
  const fichier = bilan(ecrits.flatMap(l => (l.posees || []).map(([nom, n]) => ({ local: nomGrille.get(norm2(nom)) || norm2(nom), l, n: n || 0 }))));
  const propose = bilan(ecrits.flatMap(l => (parLigne.get(l.ri) || []).map(([nom, n]) => ({ local: nom, l, n }))));
  return { parLigne, fichier, propose, nonLoges };
}

/** TOUTE LA SESSION, LOCAL PAR LOCAL : surveillanceDuJour pour chaque jour, avec sa date. */
export function surveillanceSession(D, P) {
  return P.jours.flatMap(d => surveillanceDuJour(D, P, d).map(x => ({ ...x, date: d })));
}

/** UN RANG LIBRE TOUS LES DEUX RANGS (Charles, 15/12/2026) : les rangs 3, 6, 9… restent vides, pour circuler et surveiller. */
export const rangLibre = r => r % 3 === 2;

const md = (a, n) => ((a % n) + n) % n;
/** LES DAMIERS (Charles, 15/12/2026 : « choisir le type de damier : étudiants alignés, un rang sur deux, un banc sur deux ou trois… »).
 *  Rangés du plus aéré au plus serré. `seul(r, c)` dit si le banc r × c peut recevoir un étudiant ; ce qu'on choisit est ce qu'on voit,
 *  qu'il y ait une épreuve ou plusieurs (A, B… alternent alors banc après banc, décalées d'un rang à l'autre). `part` = la part des bancs
 *  occupables. « auto » prend le plus aéré où tout le monde tient. */
export const DISPOSITIONS = [
  { cle: 'aere', nom: 'Très aéré', sous: 'un rang sur deux, un banc sur deux en quinconce', part: 1 / 4,
    seul: (r, c) => r % 2 === 0 && md(c + r / 2, 2) === 0 },
  { cle: 'diagonale', nom: 'Un sur trois en diagonale', sous: 'un banc sur trois, décalé d’un cran à chaque rang', part: 1 / 3,
    seul: (r, c) => md(c - r, 3) === 0 },
  { cle: 'deux_rangs', nom: 'Deux rangs, un libre', sous: 'un banc sur deux, un rang libre tous les deux rangs pour circuler', part: 1 / 3,
    seul: (r, c) => !rangLibre(r) && md(c + (r - Math.floor(r / 3)), 2) === 0 },
  { cle: 'tiers_aligne', nom: 'Un banc sur trois', sous: 'un banc sur trois, en colonnes alignées', part: 1 / 3,
    seul: (r, c) => c % 3 === 0 },
  { cle: 'quinconce', nom: 'Damier', sous: 'un banc sur deux, décalé à chaque rang : personne devant, personne à côté', part: 1 / 2,
    seul: (r, c) => md(r + c, 2) === 0 },
  { cle: 'rang_sur_deux', nom: 'Un rang sur deux', sous: 'des rangs complets, un rang libre entre deux', part: 1 / 2,
    seul: r => r % 2 === 0 },
  { cle: 'banc_sur_deux', nom: 'Un banc sur deux', sous: 'un banc sur deux, en colonnes alignées', part: 1 / 2,
    seul: (r, c) => c % 2 === 0 },
  { cle: 'serre', nom: 'Étudiants alignés', sous: 'tous les bancs occupés, côte à côte', part: 1,
    seul: () => true },
];
/** LES DAMIERS D'UN AUDITOIRE (Charles, 17/12/2026 : « on doit pouvoir passer entre les bancs : des lignes horizontales dans les
 *  auditoires ; pas dans les salles de classe ») : des rangs entiers restent libres — un sur deux ou un sur trois, au choix — et, sur les
 *  rangs occupés (u = leur rang parmi les occupés), quatre dessins. Un local est un auditoire par son type au registre (1.3 Les salles). */
const RANGS_AUDITOIRE = [
  [2, 'un rang plein, un vide', r => r % 2 === 1, r => r / 2],
  // Vide / plein / plein / vide : chaque rang occupé touche un rang vide, d'où l'on répond aux questions (Charles, 17/12 : « on ne sait
  // pas répondre aux questions de la rangée centrale » — jamais trois rangs pleins d'affilée, jamais un rang plein contre le mur du fond).
  [3, 'deux rangs pleins, un vide', r => r % 3 === 0, r => r - Math.floor(r / 3) - 1],
];
const DESSINS_AUDITOIRE = [
  ['q3', 'Un banc sur trois, en quinconce', 'un banc sur trois, décalé d’un rang occupé à l’autre', 1 / 3, (u, c) => md(c - u, 3) === 0],
  ['q2', 'Un banc sur deux, en quinconce', 'un banc sur deux, décalé d’un rang occupé à l’autre', 1 / 2, (u, c) => md(c + u, 2) === 0],
  ['col2', 'Un banc sur deux, en colonnes', 'les mêmes bancs à chaque rang occupé', 1 / 2, (u, c) => c % 2 === 0],
  ['cote', 'Côte à côte', 'tous les bancs des rangs occupés, l’un à côté de l’autre : voisins d’un autre cours, ou questionnaires a/b', 1, () => true],
  ['paires', 'Deux bancs, deux libres', 'par paires, séparées de deux bancs vides, décalées d’un rang occupé à l’autre', 1 / 2, (u, c) => md(c + 2 * u, 4) < 2],
];
export const DISPOSITIONS_AUDITOIRE = RANGS_AUDITOIRE.flatMap(([n, rangs, libre, rangOccupe]) => DESSINS_AUDITOIRE.map(([k, nom, sous, part, dessin]) => ({
  cle: `aud${n}_${k}`, nom: `${nom} · ${rangs}`, sous: `${sous} ; ${rangs} pour passer`, part: part * (n - 1) / n, auditoire: true, rangsLibres: n,
  seul: (r, c) => !libre(r) && dessin(rangOccupe(r), c),
}))).sort((a, b) => a.part - b.part);
/** Les damiers proposés pour un plan : ceux des auditoires, ou ceux des salles de classe. */
export const dispositionsPour = plan => (plan?.auditoire ? DISPOSITIONS_AUDITOIRE : DISPOSITIONS);
export const DISPOSITION_AUTO = { cle: 'auto', nom: 'Le plus aéré qui tient', sous: 'Lucie prend le damier le plus aéré où tout le monde a un banc' };
export const nomDisposition = cle => ([...DISPOSITIONS, ...DISPOSITIONS_AUDITOIRE].find(d => d.cle === cle) || DISPOSITION_AUTO).nom;

/** Le damier choisi pour un local : le sien, sinon celui de la session (« * »), sinon « auto ». */
export function dispositionDe(D, local) {
  const b = D.examens?.bancs || {};
  return b[local]?.disposition || b['*']?.disposition || 'auto';
}

/** LE PLAN DES BANCS d'un local : encodé (rangées × bancs, allées), sinon une grille approchée tirée de ses places « 1 classe »
 *  (trois bancs par place). Le damier choisi part avec lui. */
/** Un auditoire, d'après le registre des salles (servi dans `examens.auditoires`) ; sans fiche au registre, son nom (« Aud. »). */
export function estAuditoire(D, local) {
  const l = locauxExamen(D).find(x => x.nom === local), noms = [local, l?.salle].filter(Boolean).map(norm);
  const aud = D.examens?.auditoires, connus = D.examens?.locaux_connus;
  if (Array.isArray(aud) && noms.some(n => aud.some(a => norm(a) === n || norm(a).startsWith(n + ' ') || n.startsWith(norm(a) + ' ')))) return true;
  if (Array.isArray(connus) && noms.some(n => connus.some(a => norm(a) === n || norm(a).startsWith(n + ' ') || n.startsWith(norm(a) + ' ')))) return false;
  // Hors du registre : un auditoire par son nom (« Aud. », le Nile) ou par sa taille — 60 places « 1 classe » ou plus, des gradins.
  return noms.some(n => /\baud(\.|itoire)?\b|\bnile\b/.test(n)) || (l?.p1 || 0) >= 60;
}
export function planDesBancs(D, local) {
  const b = D.examens?.bancs?.[local], disposition = dispositionDe(D, local), auditoire = estAuditoire(D, local);
  if (b?.rangees > 0 && b?.par_rangee > 0) return { ...b, disposition, auditoire, approx: false };
  const p1 = locauxExamen(D).find(l => l.nom === local)?.p1 || 30;
  const par = Math.max(4, Math.round(Math.sqrt(3 * p1 * 1.6))), rangees = Math.max(3, Math.ceil((3 * p1) / par));
  return { rangees, par_rangee: par, allees: [], disposition, auditoire, approx: true };
}

function placerAvec(plan, effectifs, d) {
  const k = effectifs.length, reste = effectifs.map(n => n || 0), bancs = [];
  const ouvert = d.seul;
  let capacite = 0;
  for (let r = 0; r < plan.rangees; r++) {
    let i = 0, gauche = null;
    for (let c = 0; c < plan.par_rangee; c++) {
      const ok = ouvert(r, c);
      let e = null;
      if (ok) {
        capacite++;
        if (k === 1) { if (reste[0] > 0) { e = 0; reste[0]--; } }
        else if (k > 1) {
          // A, B, A, B… décalé d'un rang à l'autre (pas de A derrière A) ; une épreuve épuisée cède sa place à une autre que le voisin de gauche.
          let v = (i + r) % k;
          if (!(reste[v] > 0)) { const autres = reste.map((n, x) => [n, x]).filter(([n, x]) => n > 0 && x !== gauche).sort((a, b) => b[0] - a[0]); v = autres.length ? autres[0][1] : -1; }
          if (v >= 0 && reste[v] > 0) { e = v; reste[v]--; }
        }
        i++;
      }
      gauche = ok ? e : null;
      bancs.push([r, c, e, !ok]);
    }
  }
  // LES QUESTIONNAIRES a/b (Charles, 17/12/2026 : « si les étudiants sont côte à côte, alors questionnaires A/B ou des cours
  // différents ») : un étudiant qui a, à gauche, à droite, devant ou derrière, un voisin de la MÊME épreuve fait passer cette épreuve en
  // deux questionnaires ; ils alternent en damier (r + c), si bien que deux voisins n'ont jamais le même.
  const occ = new Map(bancs.filter(b => b[2] != null).map(b => [`${b[0]},${b[1]}`, b[2]]));
  const versions = new Set();
  for (const [r, c, e] of bancs) if (e != null && [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dr, dc]) => occ.get(`${r + dr},${c + dc}`) === e)) versions.add(e);
  for (const b of bancs) b[4] = b[2] != null && versions.has(b[2]) ? ((b[0] + b[1]) % 2 ? 'b' : 'a') : null;
  const coteACote = bancs.some(([r, c, e]) => e != null && occ.has(`${r},${c + 1}`));
  return { bancs, sansBanc: reste.reduce((t, n) => t + n, 0), capacite, disposition: d.cle, versions: [...versions].sort(), coteACote };
}

/** LES ÉTUDIANTS DANS LES BANCS selon le damier (`plan.disposition`, ou celui passé) : rend { bancs: [[r, c, k|null, libre]], sansBanc,
 *  capacite, disposition, auto }. « libre » = banc que le damier laisse vide. En « auto », le plus aéré où personne n'est sans banc. */
export function placerDansLesBancs(plan, effectifs, disposition = plan.disposition || 'deux_rangs') {
  // Un auditoire ne prend que ses damiers (rangs libres) ; une salle de classe, les siens : un choix d'ailleurs (celui de la session)
  // devient « le plus aéré qui tient » parmi les bons.
  const liste = dispositionsPour(plan);
  const d = liste.find(x => x.cle === disposition);
  if (d) return { ...placerAvec(plan, effectifs, d), auto: false };
  let mieux = null;
  for (const x of liste) {
    const p = placerAvec(plan, effectifs, x);
    if (!p.sansBanc) return { ...p, auto: true };
    if (!mieux || p.sansBanc < mieux.sansBanc) mieux = p;
  }
  return { ...mieux, auto: true };
}

/* ─── LE TRAVAIL D'EXAMEN DE CHACUN, HORS SURVEILLANCE (Charles, 17/12/2026 : « un prof qui interroge doit aussi corriger ; s'il surveille
 * toute la semaine, quand corrige-t-il ? » ; tranché : une demi-journée de correction par écrit dont il est titulaire ; interroger et
 * corriger diminuent le dû de surveillance ; plafond de demi-journées de surveillance par semaine pour qui a des copies). ─── */
export const CORRECTION_PAR_ECRIT = 240;   // minutes : une demi-journée (4 h) par écrit
/** Par nom (tel qu'écrit, noms gardés) : { oral (minutes à interroger), ecrits [{ date, h1, intitule }] }. Un écrit en plusieurs locaux
 *  ou plusieurs groupes à la même heure ne compte qu'une fois ; un oral, une fois par créneau. */
export function travauxExamens(D) {
  const par = new Map();
  const de = n => par.get(n) || par.set(n, { oral: 0, ecrits: [], oraux: [] }).get(n);
  const vu = new Set();
  for (const l of D?.examens?.lignes || []) {
    if (!l.date || l.h1 == null || l.h2 == null) continue;
    if (l.nature === 'ecrit') for (const t of titulairesDe(l)) {
      const k = `e|${t}|${l.date}|${l.h1}|${String(l.intitule || '').trim()}`; if (vu.has(k)) continue; vu.add(k);
      de(t).ecrits.push({ date: l.date, h1: l.h1, h2: l.h2, intitule: l.intitule, section: l.section, eff: Number(l.eff) || 0, ecole: l.ecole || null });
    } else if (l.nature === 'oral') for (const t of titulairesDe(l)) {
      const k = `o|${t}|${l.date}|${l.h1}|${l.h2}`; if (vu.has(k)) continue; vu.add(k);
      const p = de(t); p.oral += l.h2 - l.h1; p.oraux.push({ date: l.date, h1: l.h1, h2: l.h2, intitule: l.intitule, section: l.section, eff: Number(l.eff) || 0, ecole: l.ecole || null });
    }
  }
  return par;
}
/** La semaine (lundi) d'une date « AAAA-MM-JJ ». */
export function lundiDe(date) {
  const d = new Date(`${date}T12:00:00`); const j = (d.getDay() + 6) % 7; d.setDate(d.getDate() - j);
  return d.toISOString().slice(0, 10);
}
