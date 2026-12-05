// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA RÉPARTITION OPTIMALE DES SALLES (3.5.888, Charles, 1er décembre 2026 : « c'est un problème de maths de rhéto, de la
 * combinatoire : on dispose de groupes que l'on doit répartir de manière optimale »).
 *
 * C'est un PROBLÈME D'AFFECTATION : des groupes, des salles, un coût pour chaque couple. Essayer toutes les permutations est
 * impossible (34 salles : 34! ≈ 3 × 10³⁸ répartitions) ; l'ALGORITHME HONGROIS trouve la répartition de coût minimal exactement,
 * en temps polynomial (n³). Ce qui est « optimal » est dit par le COÛT, et c'est une décision de l'école, dans cet ordre
 * (tranché par Charles) :
 *   1. un étudiant sans place coûte très cher ;
 *   2. une chaise vide coûte, d'autant plus que la salle est grande (garder les grands auditoires aux grands groupes) ;
 *   3. un cours qui quitte sa salle de l'horaire coûte un peu (on ne bouscule que ce qui rapporte) ;
 *   4. au choix, chaque cours qui revient chaque semaine reçoit UNE salle pour tout le quadrimestre.
 * Un cours dont l'effectif est inconnu, un labo, une salle sans capacité connue : rien ne bouge.
 */
export const POIDS = { sansPlace: 1000, chaise: 1, grandeSalle: 1 / 100, changement: 8, changementAnnee: 120 };
const INTERDIT = 1e9;

/** L'algorithme hongrois (potentiels, version de Kuhn-Munkres en O(n³)) : `cout` carrée n × n ; rend `ligne → colonne`. */
export function hongrois(cout) {
  const n = cout.length, u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0), p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const minv = new Array(n + 1).fill(Infinity), used = new Array(n + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) if (!used[j]) {
        const c = cout[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < minv[j]) { minv[j] = c; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const res = new Array(n).fill(-1);
  for (let j = 1; j <= n; j++) if (p[j]) res[p[j] - 1] = j - 1;
  return res;
}

/** Les labos et salles de pratique paraissent sur le plan, pas dans le simulateur (3.5.880) : troisième valeur de la salle. */
export const estSalleDeCours = x => x[2] !== 0;

/** Qui occupe quoi à un créneau : Map(salle → { nom, form, eff, sans, ri }). `ri` = la ligne de l'export (3.5.928). */
export function occupants(D, w, j, b) {
  const m = new Map();
  (D.slots[`${w}-${j}-${b}`] || []).forEach(x => m.set(x[0], { nom: D.noms[x[1]], form: D.noms[x[2]], eff: x[3], sans: !!x[4], ri: x[5] ?? null }));
  return m;
}


/** Le coût d'un groupe de `n` étudiants dans une salle de `c` places, venu de la salle `orig`. */
export function cout(n, c, salle, orig, changement = POIDS.changement) {
  const sansPlace = Math.max(0, n - c), chaises = Math.max(0, c - n);
  return POIDS.sansPlace * sansPlace + POIDS.chaise * chaises * (1 + c * POIDS.grandeSalle) + (salle !== orig ? changement : 0);
}

/** Qui bouge et où, à un créneau : mobiles (effectif et salle de cours connus), salles fixes, salles candidates. */
function partage(D, place, libSans) {
  const mobiles = [], fixes = new Map();
  place.forEach((o, i) => {
    const x = D.salles[i];
    if (!estSalleDeCours(x)) { fixes.set(i, o); return; }
    if (o.sans && libSans) return;                       // la réservation sans cours rend sa salle
    if (o.eff == null || x[1] == null) fixes.set(i, o); else mobiles.push({ o, orig: i });
  });
  const salles = D.salles.map((_, i) => i).filter(i => estSalleDeCours(D.salles[i]) && D.salles[i][1] != null && !fixes.has(i));
  return { mobiles, fixes, salles };
}

/** La répartition optimale d'UN créneau : `place` (salle → cours) en entrée, la meilleure en sortie. */
export function optimiser(D, place, p, libSans, { cible = null, changement = POIDS.changement } = {}) {
  const { mobiles, fixes, salles } = partage(D, place, libSans);
  // `cible` : la salle voulue de chaque cours (même salle tout le quadrimestre) ; à défaut, sa salle de l'horaire.
  if (cible) mobiles.forEach(m => { const i = cible.get(`${m.o.nom}|${m.o.form}`); if (i != null) m.orig = i; });
  const res = new Map(fixes);
  if (!mobiles.length) return res;
  const n = Math.max(mobiles.length, salles.length);
  const M = Array.from({ length: n }, (_, g) => Array.from({ length: n }, (_, s) => {
    if (g >= mobiles.length) return 0;                   // groupe fictif : une salle reste libre
    if (s >= salles.length) return INTERDIT;             // pas de salle : ne doit pas arriver
    const m = mobiles[g], i = salles[s];
    return cout(Math.round(m.o.eff * p), D.salles[i][1], i, m.orig, changement);
  }));
  hongrois(M).forEach((s, g) => { if (g < mobiles.length && s < salles.length) res.set(salles[s], mobiles[g].o); });
  return res;
}

/**
 * MÊME SALLE TOUT LE QUADRIMESTRE, pour un jour et un créneau : chaque cours qui revient reçoit une seule salle pour toutes ses
 * semaines (son coût = la somme des coûts de ses semaines ; une salle prise par un cours fixe une de ces semaines lui est
 * interdite). Un cours qui ne trouve pas de salle stable garde la sienne, ou la meilleure libre, semaine par semaine.
 * Rend `Map(semaine → Map(salle → cours))`.
 */
export function optimiserAnnee(D, j, b, p, libSans, occupants, { changement = POIDS.changement } = {}) {
  const W = D.semaines.map(s => s.w);
  const parSemaine = new Map(W.map(w => [w, partage(D, occupants(D, w, j, b), libSans)]));
  const cours = new Map();                               // clé du cours → { semaines: Map(w → { o, orig }) }
  parSemaine.forEach((x, w) => x.mobiles.forEach(m => {
    const k = `${m.o.nom}|${m.o.form}`;
    (cours.get(k) || cours.set(k, { k, sem: new Map() }).get(k)).sem.set(w, m);
  }));
  const C = [...cours.values()];
  const salles = D.salles.map((_, i) => i).filter(i => estSalleDeCours(D.salles[i]) && D.salles[i][1] != null);
  // Par TOURS : deux cours qui ne tombent pas les mêmes semaines peuvent partager une salle. À chaque tour, l'algorithme hongrois
  // place les cours restants dans les salles libres TOUTES leurs semaines ; on recommence tant qu'il en place.
  const prise = new Map(salles.map(i => [i, new Set()]));   // salle → semaines déjà données à un cours stable
  W.forEach(w => parSemaine.get(w).fixes.forEach((_, i) => prise.get(i)?.add(w)));
  const salleDe = new Map();
  let restants = C;
  for (let tour = 0; tour < 6 && restants.length; tour++) {
    const n = Math.max(restants.length, salles.length);
    const M = Array.from({ length: n }, (_, g) => Array.from({ length: n }, (_, s) => {
      if (g >= restants.length) return 0;
      if (s >= salles.length) return INTERDIT;
      const i = salles[s]; let t = 0;
      for (const [w, m] of restants[g].sem) {
        if (prise.get(i).has(w)) return INTERDIT;
        t += cout(Math.round(m.o.eff * p), D.salles[i][1], i, m.orig, changement);
      }
      return t;
    }));
    const place = [];
    hongrois(M).forEach((s, g) => {
      if (g < restants.length && s < salles.length && M[g][s] < INTERDIT) {
        salleDe.set(restants[g].k, salles[s]); [...restants[g].sem.keys()].forEach(w => prise.get(salles[s]).add(w)); place.push(g);
      }
    });
    if (!place.length) break;
    restants = restants.filter((_, g) => !place.includes(g));
  }
  // Dernière passe, semaine par semaine : la salle stable devient la salle « à garder », avec un poids fort ; un étudiant sans place
  // pèse toujours davantage, si bien qu'on ne quitte la salle stable que pour éviter de laisser des étudiants debout.
  const res = new Map();
  for (const w of W) res.set(w, optimiser(D, occupants(D, w, j, b), p, libSans, { cible: salleDe, changement: POIDS.changementAnnee }));
  return res;
}

/** Combien de cours changent de salle d'une semaine à l'autre, pour un jour et un créneau (cours qui reviennent). */
export function changementsDeSalle(D, places) {
  const vu = new Map(); let n = 0, total = 0;
  places.forEach(place => place.forEach((o, i) => { if (o.eff == null) return; const k = `${o.nom}|${o.form}`; (vu.get(k) || vu.set(k, new Set()).get(k)).add(i); }));
  vu.forEach(s => { total++; if (s.size > 1) n++; });
  return { changent: n, cours: total };
}
