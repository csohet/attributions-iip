// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES ABANDONS PAR BLOC, ET PAR UE EN EXCEPTION (3.5.933, Charles : « cela doit pouvoir être réglable par bloc et/ou par UE ; il y a plus
 * d'abandons en BA1… en BA2 c'est rare » ; tranché : un taux par bloc, une UE ou un cours peut recevoir le sien, qui l'emporte).
 *
 * Le bloc se lit dans le nom de la formation de l'export (« Ergothérapie bloc 1 », « TIM bloc 2 ») ; « Spé. », « Master », « SIAMU » vont aux
 * spécialisations ; le reste (groupes à lettre, ATNUP…) prend le taux « sans bloc connu ». Une UE se reconnaît au numéro qui ouvre le nom du
 * cours (« 250.1 - Posit Rx… » → UE 250) ; un cours sans numéro (HELB) se désigne par son nom.
 *
 * `avecAbandons` rend une copie des données où chaque effectif est déjà réduit à la semaine de sa ligne : tout le reste du simulateur
 * (mesures, plans, répartition optimale) lit des effectifs justes sans rien savoir des abandons.
 */
export const BLOCS_ABANDON = [
  ['ba1', 'BA1'], ['ba2', 'BA2'], ['ba3', 'BA3'], ['spe', 'Spécialisations, masters'], ['autre', 'Sans bloc connu'],
];
export const TAUX_DEFAUT = { ba1: 0.05, ba2: 0.01, ba3: 0.01, spe: 0.02, autre: 0.03 };

export function blocDe(form = '') {
  const m = /bloc\s*(\d)/i.exec(form);
  if (m) return `ba${Math.min(3, Math.max(1, Number(m[1])))}`;
  if (/sp[ée]\.|sp[ée]cialisation|master|siamu/i.test(form)) return 'spe';
  return 'autre';
}

export function cleUE(nom = '') {
  const m = /^(\d{1,4})[.\s-]/.exec(nom.trim());
  return m ? `UE ${m[1]}` : nom.trim();
}

export function tauxDe(reglage, nom, form) {
  const e = reglage.ue?.[cleUE(nom)];
  if (e != null) return e;
  return reglage.bloc?.[blocDe(form)] ?? TAUX_DEFAUT.autre;
}

/** Copie des données, effectifs réduits : `mois` fixe (projection du Q2), sinon le temps écoulé depuis la première semaine. */
export function avecAbandons(D, reglage, { mois = null } = {}) {
  const rang = new Map(D.semaines.map((s, k) => [String(s.w), k]));
  const slots = {};
  const memo = new Map();
  for (const [cle, liste] of Object.entries(D.slots)) {
    const w = cle.slice(0, cle.indexOf('-'));
    const m = mois ?? ((rang.get(w) ?? 0) * 7) / 30.4;
    slots[cle] = liste.map(x => {
      if (x[3] == null) return x;
      const k = `${x[1]}|${x[2]}`;
      let r = memo.get(k);
      if (r == null) { r = tauxDe(reglage, D.noms[x[1]], D.noms[x[2]]); memo.set(k, r); }
      const y = x.slice(); y[3] = x[3] * Math.pow(1 - r, m); return y;
    });
  }
  return { ...D, slots };
}

/** Les UE (ou cours sans numéro) de l'export qui ont un effectif, avec leur formation, pour choisir une exception. */
export function uesDeLExport(D) {
  const vu = new Map();
  for (const liste of Object.values(D.slots)) for (const x of liste) {
    if (x[3] == null || x[4]) continue;
    const k = cleUE(D.noms[x[1]]);
    if (!vu.has(k)) vu.set(k, { cle: k, nom: D.noms[x[1]], form: D.noms[x[2]] });
  }
  return [...vu.values()].sort((a, b) => a.cle.localeCompare(b.cle, 'fr', { numeric: true }));
}

/** Ce qui reste d'un groupe après `mois` au taux `r`. */
export const reste = (r, mois) => Math.pow(1 - r, mois);
