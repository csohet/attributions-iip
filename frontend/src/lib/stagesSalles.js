// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES STAGES DANS LE SIMULATEUR DES SALLES (3.5.934). Le calendrier déposé (`D.stages`, lu par `lib/stagesCalendrier.js` du serveur) dit,
 * jour par jour, quelles classes sont en stage : `jours[date] = [[classe, part]]`, `classes[i] = [entête, formation de l'export]`.
 *
 * Au Q1, l'export Hyperplanning fait foi : on ne fait que dire qui est en stage (`enStageLe`). Au Q2, projeté sur l'horaire du Q1, la
 * k-ième semaine de cours du Q2 répond à la k-ième semaine du Q1 (`semainesQ2`) ; une classe en stage quitte ses salles ce jour-là,
 * une demi-classe (« Groupe 1 ») y laisse la moitié de son effectif (`sansLesStages`).
 */
const plus = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Une formation de l'export (« TIM bloc 3 · groupe A », « Soins infirmiers bloc 1 + Sage-femme bloc 1 ») et la formation d'une classe. */
const correspond = (composante, cible) => composante.startsWith(cible) && !/^\d/.test(composante.slice(cible.length));

/** Les classes en stage à cette date : Map formation → part (1 : toute la classe ; 0,5 : une partie). */
export function enStageLe(stages, date) {
  const m = new Map();
  for (const [i, part] of stages?.jours?.[date] || []) {
    const f = stages.classes[i]?.[1]; if (!f) continue;
    m.set(f, Math.max(m.get(f) || 0, part));
  }
  return m;
}

/** Les entêtes des classes en stage ce jour (« TIM B3 », « Ergo B2 »…), pour le dire au Q1. */
export function classesEnStage(stages, date) {
  return (stages?.jours?.[date] || []).map(([i, part]) => (stages.classes[i]?.[0] || '?') + (part < 1 ? ' (une partie)' : ''));
}

/** Semaine du Q1 → lundi de la semaine du Q2 qui lui répond : les semaines de cours du calendrier après le Q1 et les examens de janvier. */
export function semainesQ2(D, stages) {
  if (!stages?.semaines?.length) return {};
  const dernier = D.semaines[D.semaines.length - 1]?.lundi; if (!dernier) return {};
  const q2 = stages.semaines.filter(s => s.cours && s.lundi > plus(dernier, 28)).map(s => s.lundi);
  return Object.fromEntries(D.semaines.map((s, k) => [s.w, q2[k] ?? null]).filter(([, l]) => l));
}

/** Copie des données où, aux semaines du Q2, les classes en stage ont quitté leurs salles ; `liberees` = réservations retirées. */
export function sansLesStages(D, stages) {
  const corr = semainesQ2(D, stages);
  if (!Object.keys(corr).length) return { D, liberees: 0, reduites: 0, semaines: 0 };
  const slots = {}; let liberees = 0, reduites = 0;
  const memo = new Map();
  for (const [cle, liste] of Object.entries(D.slots)) {
    const [w, j] = cle.split('-');
    const lundi = corr[w];
    if (!lundi) { slots[cle] = liste; continue; }
    const date = plus(lundi, Number(j));
    let m = memo.get(date); if (!m) { m = enStageLe(stages, date); memo.set(date, m); }
    if (!m.size) { slots[cle] = liste; continue; }
    slots[cle] = liste.flatMap(x => {
      const comps = (D.noms[x[2]] || '').split(' + ').map(c => c.trim());
      let reste = 0, touche = false;
      for (const c of comps) {
        let part = 0;
        for (const [f, p] of m) if (correspond(c, f)) part = Math.max(part, p);
        if (part) touche = true;
        reste += 1 - part;
      }
      if (!touche) return [x];
      const f = reste / comps.length;
      if (f <= 0) { liberees++; return []; }
      reduites++;
      const y = x.slice(); if (y[3] != null) y[3] = y[3] * f; return [y];
    });
  }
  return { D: { ...D, slots }, liberees, reduites, semaines: Object.keys(corr).length };
}
