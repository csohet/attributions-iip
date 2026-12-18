// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LA RÉPARTITION JUSTE DES TFE D'UNE SECTION ENTRE SES PROFESSEURS. Calcul pur, sans base : routes/tfe.js lui passe
 * les professeurs, les étudiants et les règles, et reçoit la proposition.
 *
 *   1. LA PART JUSTE. N TFE à encadrer. Chaque professeur retenu reçoit N × sa charge ÷ la charge totale (ou N ÷ nombre de
 *      professeurs en parts égales). Avec « compenser », on calcule sur deux ans (N + les TFE de l'an dernier) puis on retire
 *      ce que chacun a déjà eu ; qui en a eu beaucoup trop sort du partage de l'année.
 *   2. LES PROMOTEURS DÉJÀ POSÉS sont gardés et comptent dans la part du professeur (½ chacun pour une co-promotion).
 *   3. LES PLACES LIBRES, dans les bornes de chacun : d'abord de quoi atteindre son MINIMUM (1 par défaut : personne à 0),
 *      puis une place à la fois à qui est le plus loin sous sa part juste, sans passer son MAXIMUM (égalité : qui en a eu
 *      le moins l'an dernier, puis la plus forte charge). Des minimums intenables ou des maximums trop courts sont signalés.
 *   4. LES ÉTUDIANTS sans promoteur occupent ces places au moindre coût total (algorithme hongrois) : 1er vœu 0, 2e 2, 3e 5,
 *      sans vœu 12. Même donnée, même résultat : la répartition se justifie en réunion de section. */

export const COUT_VOEU = [0, 2, 5];
export const COUT_SANS = 12;

/** L'algorithme hongrois : a, matrice n × m (n ≤ m) de coûts ; rend pour chaque ligne la colonne choisie. */
export function hongrois(a) {
  const n = a.length; if (!n) return [];
  const m = a[0].length;
  const u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0;
    const minv = Array(m + 1).fill(Infinity), used = Array(m + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let d = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) if (!used[j]) {
        const c = a[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < minv[j]) { minv[j] = c; way[j] = j0; }
        if (minv[j] < d) { d = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else minv[j] -= d;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const r = Array(n);
  for (let j = 1; j <= m; j++) if (p[j]) r[p[j] - 1] = j - 1;
  return r;
}

/**
 * @param profs     [{ id, charge, prev, inclus, min, max }]   charge : périodes (ou toute unité commune) ; prev : TFE de
 *                  l'an dernier ; min / max : bornes du nombre de TFE (null = sans borne)
 * @param etudiants [{ id, promoteur_id, copromoteur_id, voeux: [id, id, id] }]
 * @param regles    { mode: 'charge' | 'egal', compenser: bool, voeux: bool }
 * @returns { ideal, compte, attribution, rang, ecart_max, voeux_obtenus, premiers, avec_voeux, places_manquantes,
 *            min_non_tenus: [id], max_depasses: [id] }
 */
export function calculerRepartition({ profs = [], etudiants = [], regles = {} }) {
  const mode = regles.mode === 'egal' ? 'egal' : 'charge';
  const compenser = regles.compenser !== false, avecVoeux = regles.voeux !== false;
  const act = profs.filter(p => p.inclus !== false && (mode === 'egal' || Number(p.charge) > 0 || Number(p.min) > 0));
  const w = p => (mode === 'egal' ? 1 : Number(p.charge) || 0);
  const prev = p => (compenser ? Number(p.prev) || 0 : 0);
  const N = etudiants.length;

  // 1. La part juste.
  const ideal = {}; for (const p of profs) ideal[p.id] = 0;
  let S = act.slice();
  for (let garde = 0; garde < 100 && S.length; garde++) {
    const W = S.reduce((t, p) => t + w(p), 0), T = N + S.reduce((t, p) => t + prev(p), 0);
    if (!W) break;
    const trop = S.filter(p => T * w(p) / W - prev(p) < 0);
    if (!trop.length) { for (const p of S) ideal[p.id] = T * w(p) / W - prev(p); break; }
    S = S.filter(p => !trop.includes(p));
  }

  // 2. Les promoteurs déjà posés.
  const compte = {}; for (const p of profs) compte[p.id] = 0;
  const ajoute = (id, x) => { compte[id] = (compte[id] || 0) + x; };
  const attribution = {}, rang = {};
  const libres = [];
  for (const e of etudiants) {
    if (e.promoteur_id) {
      attribution[e.id] = e.promoteur_id;
      if (e.copromoteur_id && e.copromoteur_id !== e.promoteur_id) { ajoute(e.promoteur_id, 0.5); ajoute(e.copromoteur_id, 0.5); }
      else ajoute(e.promoteur_id, 1);
      const k = (e.voeux || []).indexOf(e.promoteur_id); rang[e.id] = k >= 0 ? k + 1 : null;
    } else libres.push(e);
  }

  // 3. Les places libres, dans les bornes de chacun.
  const F = libres.length, places = {};
  const borne = (v, defaut) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? defaut : Number(v));
  const mini = p => Math.max(0, borne(p.min, 0)), maxi = p => borne(p.max, Infinity);
  const tient = p => (compte[p.id] || 0) + places[p.id];
  for (const p of act) places[p.id] = Math.max(0, Math.ceil(mini(p) - (compte[p.id] || 0) - 1e-9));
  let somme = act.reduce((t, p) => t + places[p.id], 0);
  const min_non_tenus = new Set();
  // Trop de minimums pour les TFE à placer : on retire à qui dépasse le plus sa part juste.
  while (somme > F) {
    const p = act.filter(x => places[x.id] > 0).sort((a, b) => (tient(b) - ideal[b.id]) - (tient(a) - ideal[a.id]) || prev(b) - prev(a))[0];
    places[p.id]--; somme--; min_non_tenus.add(p.id);
  }
  const devant = (a, b) => (ideal[b.id] - tient(b)) - (ideal[a.id] - tient(a)) || prev(a) - prev(b) || w(b) - w(a);
  const max_depasses = new Set();
  while (somme < F && act.length) {
    let p = act.filter(x => tient(x) + 1 <= maxi(x) + 1e-9).sort(devant)[0];
    if (!p) { p = act.slice().sort(devant)[0]; max_depasses.add(p.id); }
    places[p.id]++; somme++;
  }

  // 4. Les étudiants sans promoteur, au moindre coût.
  const colonnes = [];
  for (const p of act) for (let k = 0; k < places[p.id]; k++) colonnes.push(p.id);
  const cout = (e, pid) => { if (avecVoeux) { const k = (e.voeux || []).indexOf(pid); if (k >= 0 && k < 3) return COUT_VOEU[k]; } return COUT_SANS; };
  if (F && colonnes.length >= F) {
    hongrois(libres.map(e => colonnes.map(pid => cout(e, pid)))).forEach((j, i) => {
      const e = libres[i], pid = colonnes[j];
      attribution[e.id] = pid; ajoute(pid, 1);
      const k = (e.voeux || []).indexOf(pid); rang[e.id] = k >= 0 ? k + 1 : null;
    });
  }

  const avec = etudiants.filter(e => (e.voeux || []).some(Boolean));
  return {
    ideal, compte, attribution, rang,
    ecart_max: act.length ? Math.max(...act.map(p => Math.abs((compte[p.id] || 0) - ideal[p.id]))) : 0,
    avec_voeux: avec.length,
    voeux_obtenus: avec.filter(e => rang[e.id]).length,
    premiers: avec.filter(e => rang[e.id] === 1).length,
    places_manquantes: Math.max(0, F - colonnes.length),
    min_non_tenus: [...min_non_tenus], max_depasses: [...max_depasses],
  };
}
