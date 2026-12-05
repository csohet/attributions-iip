// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'UTILISATION DES LOCAUX DU CAMPUS (3.5.942, Charles : « des statistiques d'utilisation de locaux, par qui, pour quoi » ; tranché :
 * le Q1 de l'export, la session de janvier, le Q2 projeté ; par établissement, par section et bloc, par nature, par local).
 *
 * Trois périodes, une même forme de réponse :
 *  - Q1 : les réservations de l'export Hyperplanning (`D.slots`, un bloc de deux heures par réservation) ;
 *  - Q2 projeté : les mêmes semaines, abandons appliqués et classes en stage retirées (`avecAbandons`, `sansLesStages`) ;
 *  - janvier : les activités de l'horaire des examens, dans les locaux proposés par Lucie (retouches comprises).
 *
 * L'établissement se lit dans le nom de la formation : sections de l'Institut (TIM, psychomotricité, optométrie, orthoptie, tronc
 * commun, ATNUP), le reste est la HELB ; une réservation « sans cours précis » est à part ; un nom de groupe seul (« A », « Gr 2 ») ne
 * dit pas qui l'occupe : il reste « non identifié ». Le taux d'occupation se compte en semaine (lundi → vendredi, cinq blocs par jour) ;
 * les heures du samedi et du dimanche comptent dans les heures, pas dans le taux. Le taux de remplissage = étudiants ÷ places, sur les
 * seules réservations dont on connaît l'effectif et la capacité.
 */
import { avecAbandons, TAUX_DEFAUT } from './abandonsSalles.js';
import { sansLesStages } from './stagesSalles.js';
import { locauxExamen, proposerSessionJanvier } from './sessionJanvier.js';

// La durée de chaque plage de la simulation : quatre de deux heures (8 h → 10 h, 10 h 15 → 12 h 15…), puis le soir, 17 h 45 → 21 h 30.
const DUREE_BLOC = [2, 2, 2, 2, 3.75];
export const PLAGES = ['8 h – 10 h', '10 h 15 – 12 h 15', '13 h 15 – 15 h 15', '15 h 30 – 17 h 30', '17 h 45 – 21 h 30'];
/** La couleur d'un taux d'occupation (l'étude des locaux, Charles : « orange sous 50 %, bleu jusque 70, vert au-dessus »). */
export const SEUILS_OCCUPATION = [0.5, 0.7];
export const niveauOccupation = t => (t == null ? null : t < SEUILS_OCCUPATION[0] ? 'bas' : t <= SEUILS_OCCUPATION[1] ? 'moyen' : 'haut');
const IIP = /^(TIM|Psychomotricit|Optom|Orthopt|Tronc commun opto|ATNUP)/i;

export const PERIODES = [['q1', 'Le Q1 (export Hyperplanning)'], ['janvier', 'La session de janvier'], ['q2', 'Le Q2 projeté']];
export const ETABLISSEMENTS = { iip: 'Institut (IIP)', helb: 'HELB', sans: 'Réservations sans cours', inconnu: 'Non identifié (groupe seul)' };

/** À qui appartient une formation de l'export. */
export function etablissementDe(form = '') {
  const f = String(form).trim();
  if (/^sans cours/i.test(f)) return 'sans';
  if (!f || f === '—' || !/[a-zàâçéèêëîïôûù]{4,}/i.test(f) || /^(gr|groupe|labo)\b/i.test(f)) return 'inconnu';
  const premier = f.split(' + ')[0];
  return IIP.test(premier) ? 'iip' : 'helb';
}

/** Section et bloc d'une formation (« Kinésithérapie bloc 1 · groupe C » → Kinésithérapie, BA1). Plusieurs formations : la première. */
export function sectionBlocDe(form = '') {
  const premier = String(form).split(' + ')[0].split(' · ')[0].trim();
  const m = /^(.*?)\s+bloc\s*(\d+)/i.exec(premier);
  return m ? { section: m[1].trim(), bloc: `BA${m[2]}` } : { section: premier || '—', bloc: '' };
}

const ajouter = (m, cle, base) => (m.get(cle) || m.set(cle, { ...base, heures: 0, etuHeures: 0, n: 0 }).get(cle));
const tri = m => [...m.values()].sort((a, b) => b.heures - a.heures);
const arr = (x, k = 1) => Math.round(x * 10 ** k) / 10 ** k;

/** Q1 et Q2 : les réservations de la simulation. */
const TOUT = { tout: true, ligne: () => true, formation: () => true };
function statsReservations(D, g = TOUT) {
  const etab = new Map(), sect = new Map(), nat = new Map(), loc = new Map();
  const semaines = D.semaines.length;
  const dispo = semaines * 5 * 5;   // blocs ouvrables d'un local sur la période
  let heures = 0, etuHeures = 0;
  D.salles.forEach(([nom, cap, cours, hors]) => { if (!hors) ajouter(loc, nom, { nom, cap, cours: !!cours, ouvrables: 0, remplis: [] }); });
  for (const [cle, liste] of Object.entries(D.slots)) {
    const [, j, b] = cle.split('-').map(Number);
    for (const x of liste) {
      // Les heures réellement réservées dans la plage (septième valeur, MOTEUR 6) ; à défaut, la durée de la plage.
      const H_BLOC = x[6] != null ? x[6] / 60 : (DUREE_BLOC[b] ?? 2);
      const [si, , fi, eff, sans] = x;
      const s = D.salles[si]; if (!s || s[3]) continue;
      const form = D.noms[fi] || '';
      if (!g.tout && !g.formation(form)) continue;   // « Pour qui ? » (3.5.946)
      const e = sans ? 'sans' : etablissementDe(form);
      const nature = sans ? 'sans' : s[2] ? 'cours' : 'specialise';
      const eh = (eff || 0) * H_BLOC;
      heures += H_BLOC; etuHeures += eh;
      for (const [m, k, base] of [[etab, e, { cle: e, nom: ETABLISSEMENTS[e] }], [nat, nature, { cle: nature, nom: NATURES_Q[nature] }]]) {
        const o = ajouter(m, k, base); o.heures += H_BLOC; o.etuHeures += eh; o.n++;
      }
      if (e === 'iip' || e === 'helb') {
        const { section, bloc } = sectionBlocDe(form);
        const o = ajouter(sect, `${e}|${section}|${bloc}`, { etab: e, section, bloc, locaux: new Set() });
        o.heures += H_BLOC; o.etuHeures += eh; o.n++; o.locaux.add(s[0]);
      }
      const l = loc.get(s[0]);
      l.heures += H_BLOC; l.etuHeures += eh; l.n++;
      if (j < 5) l.ouvrables++;
      if (eff != null && s[1]) l.remplis.push(Math.min(1.5, eff / s[1]));
      l[e] = (l[e] || 0) + H_BLOC;
    }
  }
  /* LES CARRÉS JOURS × PLAGES (3.6.012, Charles, 4 décembre 2026, d'après l'étude des locaux : « jours en horizontal, heures en
     vertical ») : la part des salles de cours réservées dans chaque plage, en moyenne sur les semaines ; puis le soir, bâtiment par
     bâtiment (la première lettre du local : R, P ; le reste, le Nile). En semaine seulement, toutes formations confondues. */
  const cours = D.salles.map((x, i) => [x, i]).filter(([x]) => x[2] && !x[3]).map(([, i]) => i);
  const estCours = new Set(cours), bat = nom => (/^R/i.test(nom) ? 'R' : /^P/i.test(nom) ? 'P' : 'N');
  const parBat = {}; cours.forEach(i => { const b = bat(D.salles[i][0]); parBat[b] = (parBat[b] || 0) + 1; });
  const prises = Array.from({ length: 5 }, () => Array(5).fill(0)), soir = Array.from({ length: 5 }, () => ({}));
  for (const [cle, liste] of Object.entries(D.slots)) {
    const [, j, b] = cle.split('-').map(Number); if (j > 4) continue;
    const vues = new Set();
    for (const x of liste) {
      if (!estCours.has(x[0]) || vues.has(x[0])) continue;
      if (!g.tout && !g.formation(D.noms[x[2]] || '')) continue;
      vues.add(x[0]); prises[j][b]++;
      if (b === 4) { const k = bat(D.salles[x[0]][0]); soir[j][k] = (soir[j][k] || 0) + 1; }
    }
  }
  const occPlage = semaines && cours.length ? prises.map(l => l.map(n => n / (semaines * cours.length))) : null;
  const soirBat = Object.entries(parBat).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ cle: k, nom: k === 'N' ? 'Nile' : `Bâtiment ${k}`, salles: n,
    taux: soir.map(x => (semaines ? (x[k] || 0) / (semaines * n) : 0)) }));
  const locaux = tri(loc).map(l => ({
    nom: l.nom, cap: l.cap, cours: l.cours, heures: l.heures, etuHeures: Math.round(l.etuHeures),
    occupation: dispo ? l.ouvrables / dispo : null,
    remplissage: l.remplis.length ? l.remplis.reduce((a, b) => a + b, 0) / l.remplis.length : null,
    iip: l.iip || 0, helb: l.helb || 0, sans: l.sans || 0, inconnu: l.inconnu || 0,
  }));
  return {
    heures, etuHeures: Math.round(etuHeures), unite: 'semaines', duree: semaines,
    parEtab: tri(etab), parNature: tri(nat),
    parSection: tri(sect).map(o => ({ ...o, locaux: o.locaux.size, etuHeures: Math.round(o.etuHeures) })),
    parLocal: locaux,
    parPlage: occPlage, soirBat,
  };
}
const NATURES_Q = { cours: 'Cours en salle de cours', specialise: 'Salle spécialisée (laboratoire, pratique)', sans: 'Réservation sans cours' };
const NATURES_J = { ecrit: 'Examen écrit', oral: 'Examen oral', cours: 'Cours, TP' };

/** Les heures où un local est occupé : la réunion des plages [date, h1, h2] (en minutes, rendue en heures). */
function occupe(iv) {
  let t = 0, fin = null, jour = null;
  for (const [d, a, b] of iv.slice().sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]))) {
    if (d !== jour) { jour = d; fin = null; }
    if (fin == null || a >= fin) { t += b - a; fin = b; } else if (b > fin) { t += b - fin; fin = b; }
  }
  return t / 60;
}

/** Janvier : les activités, dans les locaux proposés (ou fixés). Les heures sont les heures réelles de l'horaire. */
function statsJanvier(D, g = TOUT) {
  const P = proposerSessionJanvier(D); if (!P) return null;
  const etab = new Map(), sect = new Map(), nat = new Map(), loc = new Map();
  const locaux = locauxExamen(D);
  locaux.forEach(l => ajouter(loc, l.nom, { nom: l.nom, cap: l.p1, cours: true, remplis: [], iv: [] }));
  const jours = P.jours.filter(j => D.examens.lignes.some(l => l.date === j && l.nature !== 'aucune'));
  let heures = 0, etuHeures = 0;
  for (const l of D.examens.lignes) {
    if (l.nature === 'aucune' || !g.ligne(l)) continue;
    const r = P.parLigne.get(l.ri); if (!r || !r.locaux.length) continue;
    const h = (l.h2 - l.h1) / 60;
    const e = /^(TIM|PSYCHOM|OPTO|ORTHO|ATNUP)/i.test(l.section) ? 'iip' : 'helb';
    for (const [nom, n] of r.locaux) {
      const lc = loc.get(nom); if (!lc) continue;
      const k = n ?? (r.locaux.length === 1 ? l.eff : null);
      const eh = (k || 0) * h;
      heures += h; etuHeures += eh;
      for (const [m, c, base] of [[etab, e, { cle: e, nom: ETABLISSEMENTS[e] }], [nat, l.nature, { cle: l.nature, nom: NATURES_J[l.nature] }]]) {
        const o = ajouter(m, c, base); o.heures += h; o.etuHeures += eh; o.n++;
      }
      const o = ajouter(sect, `${e}|${l.section}|${l.annee || ''}`, { etab: e, section: l.section, bloc: l.annee || '', locaux: new Set() });
      o.heures += h; o.etuHeures += eh; o.n++; o.locaux.add(nom);
      lc.heures += h; lc.etuHeures += eh; lc.n++; lc[e] = (lc[e] || 0) + h; lc.iv.push([l.date, l.h1, l.h2]);
      if (k != null && lc.cap) lc.remplis.push(Math.min(1.5, k / lc.cap));
    }
  }
  const ouvrables = jours.filter(j => new Date(j + 'T12:00:00Z').getUTCDay() % 6 !== 0).length * 13;   // 8 h → 21 h, en semaine (la journée des locaux)
  return {
    heures: arr(heures), etuHeures: Math.round(etuHeures), unite: 'jours', duree: jours.length,
    parEtab: tri(etab).map(o => ({ ...o, heures: arr(o.heures) })), parNature: tri(nat).map(o => ({ ...o, heures: arr(o.heures) })),
    parSection: tri(sect).map(o => ({ ...o, heures: arr(o.heures), locaux: o.locaux.size, etuHeures: Math.round(o.etuHeures) })),
    parLocal: tri(loc).map(l => ({
      nom: l.nom, cap: l.cap, cours: true, heures: arr(l.heures), etuHeures: Math.round(l.etuHeures),
      // Deux activités en même temps dans un local (oraux, écrits à deux classes) n'occupent pas deux fois le temps : la réunion des plages.
      occupation: ouvrables ? Math.min(1, occupe(l.iv) / ouvrables) : null,
      remplissage: l.remplis.length ? l.remplis.reduce((a, b) => a + b, 0) / l.remplis.length : null,
      iip: arr(l.iip || 0), helb: arr(l.helb || 0), sans: 0, inconnu: 0,
    })),
  };
}

/** Les statistiques d'une période ; `null` si la période n'a pas de données (pas d'horaire de janvier déposé). */
export function statsSalles(D, periode = 'q1', g = TOUT) {
  if (periode === 'janvier') return D.examens ? statsJanvier(D, g) : null;
  if (periode === 'q2') {
    if (!D.stages) return null;
    const Dab = avecAbandons(D, { bloc: { ...TAUX_DEFAUT }, ue: {} }, { mois: 5 });
    return statsReservations(sansLesStages(Dab, D.stages).D, g);
  }
  return statsReservations(D, g);
}
