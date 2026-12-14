// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES PERTES DANS LES LOCAUX DU CAMPUS — des effectifs qui baissent au fil du quadrimestre.
 *
 * L'outil réduisait les inscrits par un seul taux de présents, le même en septembre et en décembre. Le simulateur des salles faisait
 * mieux : il faisait baisser chaque groupe semaine après semaine, au taux de son bloc (`abandonsSalles.js`). Le module reprend ce calcul :
 *
 *     places attendues = inscrits × (1 − perte mensuelle)^mois écoulés × taux de présents
 *
 * Les inscrits sont ceux que compose la simulation (Lucie pour l'IIP, dispensés retirés ; le fichier de la HELB pour la HELB). Le mois
 * écoulé se compte depuis la première semaine de cours de la période jusqu'à la PREMIÈRE semaine de la séance : une séance qui court sur
 * plusieurs semaines garde le plus grand de ses effectifs, celui qui décide si elle tient dans sa salle. Le réglage (taux par bloc,
 * exceptions par UE, taux de présents) est gardé par période dans Lucie (`salles_pertes`) : l'ASBL et Lucie voient les mêmes nombres.
 * Fonctions pures.
 */
import { TAUX_DEFAUT, BLOCS_ABANDON, tauxDe, blocDe, cleUE } from './abandonsSalles.js';

export { TAUX_DEFAUT, BLOCS_ABANDON, blocDe, cleUE };
export const PRESENTS_DEFAUT = 0.8;
/** Le milieu du deuxième quadrimestre tombe environ cinq mois après le début du premier. */
export const MOIS_Q2 = 5;

/** Le réglage complet, valeurs par défaut pour ce qui manque. */
export function reglageComplet(r) {
  const bloc = { ...TAUX_DEFAUT };
  for (const [k] of BLOCS_ABANDON) { const v = Number(r?.bloc?.[k]); if (Number.isFinite(v) && v >= 0 && v <= 0.5) bloc[k] = v; }
  const ue = {};
  for (const [k, v] of Object.entries(r?.ue || {})) { const n = Number(v); if (k && Number.isFinite(n) && n >= 0 && n <= 0.5) ue[k] = n; }
  const p = Number(r?.presents);
  return { bloc, ue, presents: Number.isFinite(p) && p >= 0.3 && p <= 1 ? p : PRESENTS_DEFAUT };
}

/** Le cours et la formation de chaque ligne d'export (ri), lus dans la simulation. */
function nomsParLigne(donnees) {
  const m = new Map(), noms = donnees?.noms || [];
  Object.values(donnees?.slots || {}).forEach(l => l.forEach(x => { if (x[5] != null && !m.has(x[5])) m.set(x[5], { cours: noms[x[1]] || '', form: noms[x[2]] || '' }); }));
  return m;
}

/** Le taux mensuel de chaque ligne d'export : l'exception de son UE, sinon le taux de son bloc. */
export function tauxParLigne(donnees, reglage) {
  const r = reglageComplet(reglage), out = new Map();
  for (const [ri, n] of nomsParLigne(donnees)) out.set(ri, tauxDe(r, n.cours, n.form));
  return out;
}

/** Les mois écoulés pour chaque ligne d'export : depuis la première semaine de cours jusqu'à la première semaine de la ligne. */
export function moisParLigne(h, donnees) {
  const sem = (donnees?.semaines || []).map(s => Number(s.w)).filter(Number.isFinite).sort((a, b) => a - b);
  const premiere = new Map();
  for (const l of h?.lignes || []) {
    if (l.ri == null || !l.ws?.length) continue;
    const w = Math.min(...l.ws);
    premiere.set(l.ri, Math.min(premiere.get(l.ri) ?? Infinity, w));
  }
  const out = new Map();
  for (const [ri, w] of premiere) {
    const rang = sem.length ? Math.max(0, sem.filter(x => x < w).length) : 0;
    out.set(ri, (rang * 7) / 30.4);
  }
  return out;
}

/**
 * Les effectifs après pertes, par ligne d'export : la même forme que `effectifsParLigne` (Map ri → effectif), si bien que le contrôle et
 * la proposition les lisent sans rien savoir des pertes. `mois` fixe la date (la projection du Q2) ; sinon chaque ligne prend la sienne.
 */
export function effectifsAvecPertes(effectifs, h, donnees, reglage, { mois = null } = {}) {
  const taux = tauxParLigne(donnees, reglage);
  const quand = mois == null ? moisParLigne(h, donnees) : null;
  const out = new Map();
  for (const [ri, e] of effectifs) {
    const r = taux.get(ri) ?? reglageComplet(reglage).bloc.autre;
    const m = mois ?? quand?.get(ri) ?? 0;
    out.set(ri, e * Math.pow(1 - r, m));
  }
  return out;
}

/** Ce qui reste d'un groupe après `mois` au taux `r`. */
export const reste = (r, mois) => Math.pow(1 - r, mois);

/** Les UE (ou cours sans numéro) de l'horaire qui ont un effectif, pour poser une exception. */
export function uesPourExceptions(donnees) {
  const vu = new Map();
  for (const n of nomsParLigne(donnees).values()) {
    const k = cleUE(n.cours);
    if (k && !vu.has(k)) vu.set(k, { cle: k, nom: n.cours, form: n.form });
  }
  return [...vu.values()].sort((a, b) => a.cle.localeCompare(b.cle, 'fr', { numeric: true }));
}

/**
 * Le bilan des pertes : inscrits au départ, attendus à la date de chaque séance et au milieu du Q2, par bloc. Les effectifs d'une ligne
 * comptent une fois (le plus grand de ses créneaux), comme dans le contrôle.
 */
export function bilanPertes(effectifs, h, donnees, reglage) {
  const r = reglageComplet(reglage);
  const noms = nomsParLigne(donnees);
  const auj = effectifsAvecPertes(effectifs, h, donnees, r);
  const q2 = effectifsAvecPertes(effectifs, h, donnees, r, { mois: MOIS_Q2 });
  const parBloc = new Map(BLOCS_ABANDON.map(([k, l]) => [k, { cle: k, libelle: l, taux: r.bloc[k], lignes: 0, inscrits: 0, attendus: 0, q2: 0 }]));
  let tot = { inscrits: 0, attendus: 0, q2: 0 };
  for (const [ri, e] of effectifs) {
    const b = parBloc.get(blocDe(noms.get(ri)?.form || '')) || parBloc.get('autre');
    b.lignes++; b.inscrits += e; b.attendus += auj.get(ri) ?? e; b.q2 += q2.get(ri) ?? e;
    tot = { inscrits: tot.inscrits + e, attendus: tot.attendus + (auj.get(ri) ?? e), q2: tot.q2 + (q2.get(ri) ?? e) };
  }
  return { parBloc: [...parBloc.values()].filter(b => b.lignes), total: tot, presents: r.presents };
}

/**
 * LES PLACES PERDUES : séance par séance et semaine par semaine, ce qu'une salle offre au-delà des présents attendus (places vides), et ce
 * qui manque quand elle est trop petite. Rend le total et le détail par local, du plus gaspillé au moins gaspillé.
 */
export function placesPerdues(h, locaux, besoins, effectifs, presents, besoinDe) {
  const L = new Map((locaux || []).map(x => [x.nom, x]));
  const parLocal = new Map();
  let vides = 0, manquants = 0, offertes = 0, occupees = 0;
  for (const l of h?.lignes || []) {
    if (l.p) continue;
    const { places } = besoinDe(l, besoins, effectifs, presents);
    if (places == null) continue;
    const n = l.ws?.length || 1;
    for (const s of l.sal) {
      const loc = L.get(s); if (!loc?.places) continue;
      const v = Math.max(0, loc.places - places) * n, m = Math.max(0, places - loc.places) * n;
      vides += v; manquants += m; offertes += loc.places * n; occupees += Math.min(places, loc.places) * n;
      const x = parLocal.get(s) || parLocal.set(s, { nom: s, places: loc.places, type: loc.type, seances: 0, vides: 0, manquants: 0, remplissage: 0 }).get(s);
      x.seances += n; x.vides += v; x.manquants += m; x.remplissage += Math.min(1, places / loc.places) * n;
    }
  }
  const liste = [...parLocal.values()].map(x => ({ ...x, remplissage: x.seances ? x.remplissage / x.seances : null, videsMoy: x.seances ? x.vides / x.seances : 0 }))
    .sort((a, b) => b.vides - a.vides);
  return { vides, manquants, offertes, remplissage: offertes ? occupees / offertes : null, liste };
}
