// Lucie © 2026 Charles Sohet — tous droits réservés. Protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
//
// LES PLANS DU CAMPUS, redessinés d'après les plans des bâtiments (bâtiment R : mise à jour du 05/11/2016).
// Un étage = son contour, son cœur (escaliers, ascenseurs, sanitaires, techniques) et ses locaux, dans le repère du plan d'origine.
// Un local : [code, usage, m², type, x, y, largeur, hauteur, places (auditoires et classes), porte [côté b|h|g|d, position 0..1]].
// Les autres étages se dessinent de la même façon, au fur et à mesure.

import { ETAGES_RELEVES } from './plansEtages.js';

export const TYPES_LOCAL = { salle: 'Classe', aud: 'Auditoire', bur: 'Bureau', arch: 'Archives, réserve', labo: 'Labo, informatique', autre: 'Autre (technique, circulation…)' };
export const COULEUR_TYPE = { salle: 'var(--cp-ciel)', aud: 'var(--cp-marine)', bur: '#D3DBE6', arch: '#EADFCB', labo: 'var(--cp-bleu)', autre: '#ECEFF3' };
export const TYPE_FONCE = { salle: 1, aud: 1, labo: 1 };

export const PLANS = {
  R: {
    nom: 'Bâtiment R', niveaux: [1, 2, 3, 4, 5],
    etages: {
      ...(ETAGES_RELEVES.R || {}),
      1: {
        vue: '70 120 570 690', contour: [97, 145, 511, 635],
        coeur: [
          { x: 222, y: 283, l: 233, h: 337, t: ['Escaliers', 'ascenseur', 'sanitaires'] },
          { x: 268, y: 620, l: 167, h: 160, t: ['Techniques'] }],
        locaux: [
          ['R.1.127', 'Archives', 29, 'arch', 97, 145, 125, 138, 0, ['d', .5]], ['R.1.101', 'Archives', 92, 'arch', 222, 145, 386, 125, 0, ['b', .1]],
          ['R.1.126', 'Archives', 15, 'arch', 97, 283, 125, 75, 0, ['d', .5]], ['R.1.125', 'Archives', 15, 'arch', 97, 358, 125, 102, 0, ['d', .5]],
          ['R.1.105', 'Réserve', 3, 'arch', 455, 270, 65, 48], ['R.1.106', 'Archives', 28, 'arch', 455, 318, 153, 82, 0, ['g', .6]],
          ['R.1.123', 'Auditoire', 95, 'aud', 97, 460, 171, 320, 120, ['h', .8]], ['R.1.109', 'Auditoire', 74, 'aud', 435, 525, 173, 255, 86, ['h', .1]]],
      },
      3: {
        vue: '60 125 580 745', contour: [90, 192, 522, 648], terrasse: [222, 140, 252, 52],
        coeur: [{ x: 265, y: 370, l: 205, h: 320, t: [] }],
        escaliers: [[295, 378, 95, 58], [305, 600, 90, 62]], ascenseur: [405, 540, 52, 50], sanitaires: [270, 445, 125, 62],
        locaux: [
          ['R.3.130', 'Classe', 64, 'salle', 90, 192, 195, 198, 40, ['b', .75]], ['R.3.101a', 'Cyber — 24 PC', 55, 'labo', 285, 192, 190, 140, 25, ['b', .3]],
          ['R.3.101b', 'Conseil Étudiants', 42, 'bur', 475, 192, 137, 198, 0, ['b', .25]],
          ['R.3.125', 'Bureau', 13, 'bur', 90, 390, 130, 65, 0, ['d', .5]], ['R.3.124', 'Bureau', 13, 'bur', 90, 455, 130, 62, 0, ['d', .5]],
          ['R.3.123', 'Bureau', 13, 'bur', 90, 517, 130, 63, 0, ['d', .5]], ['R.3.122', 'Bureau', 13, 'bur', 90, 580, 130, 65, 0, ['d', .5]],
          ['R.3.107', 'Salle des Profs', 42, 'bur', 475, 390, 137, 190, 0, ['g', .5]], ['R.3.109', 'Bureau', 13, 'bur', 475, 580, 137, 65, 0, ['g', .5]],
          ['R.3.121', 'Classe', 42, 'salle', 90, 645, 130, 195, 26, ['d', .25]], ['R.3.117', 'Bureau', 13, 'bur', 220, 710, 65, 130, 0, ['h', .5]],
          ['R.3.116', 'Bureau', 13, 'bur', 285, 710, 63, 130, 0, ['h', .5]], ['R.3.115', 'Bureau', 13, 'bur', 348, 710, 64, 130, 0, ['h', .5]],
          ['R.3.114', 'Bureau', 13, 'bur', 412, 710, 63, 130, 0, ['h', .5]], ['R.3.110', 'Classe', 42, 'salle', 475, 645, 137, 195, 26, ['g', .25]]],
      },
    },
  },
  P: { nom: 'Bâtiment P', niveaux: [1, 2, 3, 4, 5, 6, 7], etages: { ...(ETAGES_RELEVES.P || {}) } },
  // LE TC (Wybran, av. Wybran 45 C) : les locaux d'après le plan « Travaux OPTO » de l'ASBL (P. Mes, 1/100, 18/03/2026), posés dans le repère
  // du relevé (1 unité ≈ 3,4 cm). Charles, 14/12 : trois salles de cours, de haut en bas Tc. 103 (annexe), 107 (salle obscure), 108 (classe à écran) ; le grand labo n’en est pas une.
  Tc: { nom: 'Bâtiment Tc (Wybran)', niveaux: [1], etages: { ...(ETAGES_RELEVES.Tc || {}), 1: { ...(ETAGES_RELEVES.Tc?.[1] || {}),
    locaux: [
      ['Tc.1.103', 'Annexe', 33, 'salle', 380, 29, 223, 129, 0, ['g', .85]],
      ['Tc.1.107', 'Salle obscure', 42, 'labo', 80, 194, 207, 174, 0, ['d', .9]],
      ['Tc.1.108', 'Classe à écran', 36, 'salle', 80, 368, 169, 179, 0, ['d', .2]],
      ['Tc.1.lab', 'Labo ortho-opto — 8 postes (pas une salle de cours)', 75, 'autre', 422, 194, 185, 353, 0, ['g', .15]],
      ['Tc.1.hall', 'Hall d’entrée', 16, 'autre', 249, 453, 173, 94, 0, ['b', .5]]] } } },
  Nile: { nom: 'Auditoire J. Nile', niveaux: [3], etages: { ...(ETAGES_RELEVES.Nile || {}) } },
};

/** Le code d'un local, quelle que soit son écriture : « R.3.110 », « R3.110 Classe », « R3 110 Classe » (Hyperplanning) → « R3.110 ». */
export function codeLocal(nom) {
  // Le Wybran s'écrit « Tc. 104 » : le chiffre des centaines est le niveau (Tc. 104 = Tc1.104).
  const w = /^\s*Tc\s*\.?\s*([1-9])(\d{2}[a-z]?)\b/i.exec(String(nom || ''));
  if (w) return `Tc${w[1]}.${w[1]}${w[2].toLowerCase()}`;
  const m = /^\s*(P|R|Tc|N|A)\s*\.?\s*(\d)\s*[.\s]\s*(\d{1,3}[a-z]?)\b/i.exec(String(nom || ''));   // « P2 210 » (Hyperplanning) comme « P.2.210 » (plans)
  if (!m) return null;
  const b = m[1].toLowerCase() === 'tc' ? 'Tc' : m[1].toUpperCase();
  return `${b}${m[2]}.${m[3].toLowerCase().replace(/^0+(?=\d)/, '')}`;
}

/** Tous les locaux dessinés sur les plans : { code (« R3.110 »), affiche (« R.3.110 »), bat, niv, usage, type, places }. */
export function locauxDesPlans() {
  const l = [];
  for (const [bat, pl] of Object.entries(PLANS)) for (const [niv, e] of Object.entries(pl.etages || {})) for (const x of e?.locaux || []) {
    const code = codeLocal(x[0]); if (!code) continue;
    l.push({ code, affiche: x[0], bat, batNom: pl.nom, niv: Number(niv), usage: x[1], type: x[3], places: x[8] || 0 });
  }
  return l.sort((a, b) => a.code.localeCompare(b.code, 'fr', { numeric: true }));
}
/** Le code du plan d'une salle d'Hyperplanning : le rapprochement posé à l'écran d'abord, sinon la lecture du nom ; null hors du campus. */
export function codeDeLaSalle(nom, fiche) {
  if (fiche?.hors_campus) return null;
  return fiche?.code_plan || propositionDuPlan(nom);
}
/** CE QU'HYPERPLANNING NOMME AUTREMENT QUE LES PLANS, relevé le 13/12/2026 (numéros et places, en production) : les auditoires y sont
   des « 3xx » (porte côté rue intérieure ?), les plans les numérotent « 2xx » ; R4 126 est la classe R.4.125/126. Ce sont des
   PROPOSITIONS : elles colorent les plans, et « Rapprocher les salles » les fait valider ou corriger. */
const CORRESPONDANCES = { 'P2.303': 'P2.201', 'P2.306': 'P2.206', 'P3.303': 'P3.201', 'P3.317': 'P3.217', 'P4.306': 'P4.206', 'P4.309': 'P4.209', 'R4.126': 'R4.125', 'P1.520': 'P1.520a', 'P5.206a': 'P5.206' };
/** La proposition de Lucie pour une salle d'Hyperplanning : la lecture du nom, puis les correspondances connues. */
export function propositionDuPlan(nom) {
  if (/nile/i.test(String(nom || ''))) return 'A0.6';   // l'auditoire J. Nile : « A 0.06 » sur son plan
  const c = codeLocal(nom);
  return c ? (CORRESPONDANCES[c] || c) : null;
}

/** L'IMPLANTATION DES BÂTIMENTS sur le campus, relevée sur le plan « Campus Erasme » de l'ULB (2025) : [x, y, largeur, hauteur] en
   pixels du plan (nord en haut ; 100 m ≈ 72 px). Le plan dessine le P et le N accolés ; entre eux s'étend l'esplanade, au milieu de
   laquelle l'auditoire J. Nile (MA², 2018, 325 places) est un carré, auquel on accède depuis le niveau 3 du P (Charles, 13/12/2026).
   L'esplanade et le carré du Nile sont donc approchés : le P et le N sont un peu resserrés pour leur faire place. Le N n'est pas à
   l'Institut : il est dessiné en transparence, sans étages, pour situer l'esplanade ; les bâtiments de l'Institut sont le P, le Nile,
   le R et le Tc. Le P et le N sont deux barres parallèles, orientées nord-sud, face à face
   de part et d'autre de l'esplanade (Charles, 13/12/2026) : la longueur des plans du P (leur axe x) court donc du nord au sud. */
export const IMPLANTATION = {
  source: 'Plan du campus Erasme (ULB, 2025)', metresParPixel: 100 / 72,
  batiments: { P: [408, 503, 59, 81], Nile: [467, 533, 20, 20], R: [361, 525, 27, 33], Tc: [184, 394, 43, 31] },
  nordSud: { P: true },
  // LES VOLUMES RÉELS (relevés sur les plans, même échelle pour tous les étages ; MA² : « deux volumes sertis dans une base de béton
  // sombre ») : le P est un SOCLE large aux niveaux 1-2, puis une BARRE aux niveaux 3-5, le long du côté ouest (la rue intérieure
  // P.x.309 tombe au même endroit du niveau 2 au niveau 3), puis un petit volume aux niveaux 6-7 sur la rangée sud de la barre.
  // Décalage de chaque étage dans le repère du socle, en pixels des plans [le long de l'axe x des plans, en travers] ; 0 = bord ouest.
  decalages: { P: { 1: [0, 0], 2: [0, 0], 3: [0, 0], 4: [0, 0], 5: [0, 0], 6: [0, 430], 7: [0, 430] } },
  // Les niveaux 6 et 7 du P sont MOINS PROFONDS que les niveaux 3 à 5 (Charles, 14/12/2026, qui revient sur le « toit plat » du 13/12) :
  // chacun garde sa propre emprise, posée sur la rangée sud de la barre. (L'axe x des plans de ce bâtiment court du nord au sud.)
  emprises: {},
  contexte: { N: { rect: [487, 503, 28, 81], nom: 'N', niveaux: 4 } },   // le N, en transparence : seulement pour situer l'esplanade
};

/** LES LOCAUX RENOMMÉS OU CORRIGÉS À L'ÉCRAN (campus_plan_local) : posés sur les plans, ils l'emportent sur le relevé — le nom, le type,
   les places. Le relevé d'origine est gardé : retirer la correction le rend. */
const ORIGINAUX = new Map();
export function poserCorrections(liste = []) {
  const par = new Map((liste || []).map(c => [c.code, c]));
  for (const pl of Object.values(PLANS)) for (const e of Object.values(pl.etages || {})) for (const l of e?.locaux || []) {
    const code = codeLocal(l[0]); if (!code) continue;
    if (!ORIGINAUX.has(l)) ORIGINAUX.set(l, [l[1], l[3], l[8]]);
    const [u, t, p] = ORIGINAUX.get(l), c = par.get(code);
    l[1] = c?.nom || u; l[3] = c?.type || t; l[8] = c?.places ?? p;
  }
}
/** Le relevé d'origine d'un local des plans, avant correction. */
export function releveDOrigine(l) { const o = ORIGINAUX.get(l); return o ? { usage: o[0], type: o[1], places: o[2] } : { usage: l[1], type: l[3], places: l[8] }; }

/** LE NILE RELIÉ AU P (Charles, 17/12/2026 : « le Nile doit être lié au P car on y accède ») : on entre au Nile en sortant du hall du
   niveau 3 du P, par l'esplanade. Son étage est donc posé SUR LE PLAN DU P3, au-delà de la barre, du côté de l'esplanade, à l'échelle du
   P (l'implantation donne la taille relative), le foyer face au P, relié par une passerelle. Un seul calcul, lu par les plans, l'élévation
   et la 3D d'un bâtiment. Le plan du Nile n'est pas modifié : les locaux sont des copies placées. */
const PORTE_TOURNEE = { g: 'h', d: 'b', h: 'g', b: 'd' };
export function nileSurLeP() {
  const P = PLANS.P, N = PLANS.Nile; const e3 = P?.etages?.[3], en = N?.etages?.[3];
  if (!e3 || !en) return null;
  const Lmax = Math.max(...Object.values(P.etages).filter(x => x?.contour).map(x => x.contour[2]));
  const [nx0, ny0, nw, nh] = en.contour;
  const r = (IMPLANTATION.batiments.Nile[2] / IMPLANTATION.batiments.P[3]) * Lmax / Math.max(nw, nh);
  const [px, py, pw, ph] = e3.contour;
  const ecart = 70, Y0 = py + ph + ecart, cX = px + pw / 2, nyc = ny0 + nh / 2;
  // Le plan du Nile est tourné d'un quart de tour : sa largeur (le foyer à gauche) court du P vers le N.
  const rect = (x, y, w, h) => [cX + (y - nyc) * r, Y0 + (x - nx0) * r, h * r, w * r];
  const locaux = en.locaux.map(l => { const [x, y, w, h] = rect(l[4], l[5], l[6], l[7]);
    return [l[0], l[1], l[2], l[3], x, y, w, h, l[8], l[9] ? [PORTE_TOURNEE[l[9][0]] || l[9][0], l[9][1]] : null]; });
  const coeur = en.coeur.map(c => { const [x, y, l, h] = rect(c.x, c.y, c.l, c.h); return { ...c, x, y, l, h }; });
  const passerelle = { x: cX - 75, y: py + ph, l: 150, h: ecart, t: ['Passerelle'] };
  const contour = rect(nx0, ny0, nw, nh);
  const [vx, vy, vw] = String(e3.vue).split(' ').map(Number);
  return {
    ...e3,
    vue: `${vx} ${vy} ${vw} ${Math.round(contour[1] + contour[3] + 55 - vy)}`,
    coeur: [...e3.coeur, passerelle, ...coeur],
    escaliers: [...(e3.escaliers || []), ...(en.escaliers || []).map(([x, y, w, h]) => rect(x, y, w, h))],
    locaux: [...e3.locaux, ...locaux],
    annexes: [{ nom: N.nom, contour, passerelle: [passerelle.x, passerelle.y, passerelle.l, passerelle.h] }],
  };
}
/** Le P tel qu'on le montre : son niveau 3 porte le Nile. */
export function pAvecLeNile() {
  const e = nileSurLeP(); return e ? { ...PLANS.P, etages: { ...PLANS.P.etages, 3: e } } : PLANS.P;
}
