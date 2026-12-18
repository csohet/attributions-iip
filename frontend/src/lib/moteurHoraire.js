// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE MOTEUR D'HORAIRE DU CAMPUS (Horaires et logistique, étape 3 ; Charles, 18/12/2026 : « le moteur le plus performant possible » ;
 * « tout le campus d'un coup » ; « faciliter la vie des étudiants, éviter les journées de plus de 8 h ; des journées compactes pour les MDP »).
 *
 * Il travaille sur la SEMAINE TYPE (la régularité : une séance garde son créneau chaque semaine). Les demandes arrivent construites
 * comme dans le laboratoire (verre, activités, groupes, organisations) pour l'IIP, et sous la même forme pour la HELB.
 *
 *   entrée = {
 *     plages:  [{ jour: 1..7, debut: minutes, fin: minutes }]            la base de l'école (blocs sans chevauchement)
 *     locaux:  [{ nom, places, type, lieu }]                              lieu : 'campus' par défaut, sinon « hopital »…
 *     trajets: { 'campus|hopital': 30 }                                   minutes entre deux lieux (les deux sens)
 *     dispos:  { prof: { 'jour|debut': 0 | 2 } }                          0 impossible, 2 à éviter (le vert ne s'écrit pas)
 *     demandes: [{ id, libelle, unites: ['TIM|BA1|A', …], profs: [..], duree, n, effectif, type, lieu,
 *                  plages: [indices permis] ?, verrou: [indices] ? }]
 *   }
 * `unites` = les groupes ATOMIQUES d'étudiants touchés : une théorie de tout le bloc porte tous ses demi-groupes, un TP le sien.
 *
 * RÈGLES DURES : un groupe, un enseignant à la fois ; pas de rouge ; des locaux qui tiennent l'effectif (type compris) à chaque
 * créneau ; le temps de trajet entre deux lieux le même jour ; les séances d'une même demande sur des jours différents.
 * PRÉFÉRENCES (poids, dans l'ordre de Charles) : une journée d'étudiant au-delà de 8 h · des enseignants en journées compactes
 * (jours de présence, trous) · les trous des étudiants · l'orange.
 * MÉTHODE : une construction (le plus contraint d'abord), puis une recherche locale en temps limité — défaire et refaire une séance
 * au meilleur endroit, éjecter une séance qui bloque, accepter parfois un peu pire pour sortir d'un creux (recuit). Déterministe
 * (graine fixe) : deux lancements donnent le même horaire.
 */

export const POIDS = { huitFixe: 60, huitHeure: 25, jourProf: 8, trouProf: 3, trouEtu: 4, orange: 6, tard: 1, nonPlace: 400 };
const HUIT = 8 * 60;

function graine(s = 12345) { return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); }

export const PASSES = [['simples', 'Premier passage : les cas simples'], ['soucis', 'Les soucis : déplacer ce qui bloque'], ['optimisation', 'L’optimisation : déplacements et permutations']];

export function resoudre(entree, { tempsMs = 4000, poids = POIDS, avant = null, passes = ['simples', 'soucis', 'optimisation'], surPasse = null } = {}) {
  const t0 = Date.now(), alea = graine();
  const P = entree.plages, D = entree.demandes, L = entree.locaux || [];
  const W = { ...POIDS, ...poids };
  const trajet = (a, b) => (!a || !b || a === b ? 0 : entree.trajets?.[`${a}|${b}`] ?? entree.trajets?.[`${b}|${a}`] ?? 0);
  const dispo = (prof, p) => { const v = entree.dispos?.[prof]?.[`${P[p].jour}|${P[p].debut}`]; return v == null ? 1 : v; };

  // État : pour chaque séance (demande, rang), sa plage ou -1.
  const seances = [];
  D.forEach((d, i) => { for (let k = 0; k < (d.n || 1); k++) seances.push({ d: i, k, p: -1 }); });
  const parDemande = D.map(() => []);
  seances.forEach((s, j) => parDemande[s.d].push(j));
  const occU = P.map(() => new Map()), occP = P.map(() => new Map()), surP = P.map(() => []);   // plage → unité/prof → nb ; séances posées
  const jourU = new Map(), jourP = new Map();   // « unité|jour » → [séances] ; « prof » → [séances]
  const ajoute = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  const retire = (m, k, v) => { const l = m.get(k); if (l) { const i = l.indexOf(v); if (i >= 0) l.splice(i, 1); } };
  const inc = (m, k, n) => m.set(k, (m.get(k) || 0) + n);

  // Les locaux : à une plage, chaque séance posée doit recevoir un local libre qui la tient (le plus petit qui convient, les plus
  // grands effectifs d'abord). Un contrôle exact suffisant à l'échelle d'une plage (quelques dizaines de séances).
  const candidats = D.map(d => (L.length ? L.filter(l => (!d.type || l.type === d.type) && (l.places || 0) >= (d.effectif || 0) && (l.lieu || 'campus') === (d.lieu || 'campus'))
    .sort((a, b) => a.places - b.places).map(l => l.nom) : null));
  const affecter = (p, ajout = null) => {
    if (!L.length) return new Map();
    const l = [...surP[p].map(j => seances[j].d), ...(ajout != null ? [ajout] : [])].sort((a, b) => (D[b].effectif || 0) - (D[a].effectif || 0) || candidats[a].length - candidats[b].length);
    const pris = new Set(), res = new Map();
    for (const i of l) {
      if (D[i].sansLocal) continue;
      const nom = candidats[i].find(x => !pris.has(x));
      if (!nom) return null;
      pris.add(nom); res.set(i, nom);
    }
    return res;
  };

  const finDe = (d, p) => P[p].debut + D[d].duree;
  /** Peut-on poser la séance j à la plage p (règles dures) ? */
  const peut = (j, p) => {
    const s = seances[j], d = D[s.d];
    if (d.plages && !d.plages.includes(p)) return false;
    if (P[p].fin - P[p].debut < d.duree) return false;
    if (parDemande[s.d].some(x => x !== j && seances[x].p >= 0 && P[seances[x].p].jour === P[p].jour)) return false;
    for (const u of d.unites) if (occU[p].get(u)) return false;
    for (const pr of d.profs) { if (occP[p].get(pr)) return false; if (dispo(pr, p) === 0 && !d.ignorerRouge) return false; }
    // Le trajet : une autre séance du même jour, pour les mêmes étudiants ou le même enseignant, ailleurs, trop proche.
    const lieu = d.lieu || 'campus', jr = P[p].jour, deb = P[p].debut, fin = finDe(s.d, p);
    const voisins = [...d.unites.flatMap(u => jourU.get(`${u}|${jr}`) || []), ...d.profs.flatMap(pr => (jourP.get(pr) || []).filter(x => P[seances[x].p].jour === jr))];
    for (const x of voisins) {
      const dx = D[seances[x].d], lx = dx.lieu || 'campus'; if (lx === lieu) continue;
      const px = seances[x].p, t = trajet(lieu, lx);
      if (P[px].debut >= fin && P[px].debut - fin < t) return false;
      if (deb >= finDe(seances[x].d, px) && deb - finDe(seances[x].d, px) < t) return false;
    }
    if (L.length && !D[s.d].sansLocal && !affecter(p, s.d)) return false;
    return true;
  };

  // LE COÛT, par morceaux : la journée d'une unité, la semaine d'un enseignant, l'orange d'une séance.
  const coutUJ = (u, jr) => {
    const l = jourU.get(`${u}|${jr}`); if (!l || !l.length) return 0;
    let a = Infinity, b = 0, occ = 0;
    for (const j of l) { const p = seances[j].p, f = finDe(seances[j].d, p); a = Math.min(a, P[p].debut); b = Math.max(b, f); occ += f - P[p].debut; }
    const span = b - a;
    return (span > HUIT ? W.huitFixe + W.huitHeure * (span - HUIT) / 60 : 0) + W.trouEtu * Math.max(0, span - occ) / 60;
  };
  const coutP = pr => {
    const l = jourP.get(pr); if (!l || !l.length) return 0;
    const jours = new Map();
    for (const j of l) { const p = seances[j].p; ajoute(jours, P[p].jour, j); }
    let c = W.jourProf * jours.size;
    for (const js of jours.values()) {
      let a = Infinity, b = 0, occ = 0;
      for (const j of js) { const p = seances[j].p, f = finDe(seances[j].d, p); a = Math.min(a, P[p].debut); b = Math.max(b, f); occ += f - P[p].debut; }
      c += W.trouProf * Math.max(0, b - a - occ) / 60;
    }
    return c;
  };
  // L'orange d'une séance, et son retard sur l'heure de début de sa section (« les cours collent le plus à 8 h », ou à 15 h 30 en décalé).
  const coutOrange = (j, p) => { const d = D[seances[j].d];
    return d.profs.reduce((t, pr) => t + (dispo(pr, p) === 2 ? W.orange : 0), 0) + (d.prefere != null ? W.tard * Math.max(0, P[p].debut - d.prefere) / 60 : 0); };
  const touche = j => { const d = D[seances[j].d]; return { u: d.unites, pr: d.profs }; };
  const coutLocal = (j, p) => {   // ce que la séance j change au coût si elle est posée en p (le reste ne bouge pas)
    const { u, pr } = touche(j), jr = P[p].jour;
    return u.reduce((t, x) => t + coutUJ(x, jr), 0) + pr.reduce((t, x) => t + coutP(x), 0);
  };
  const poser = (j, p) => {
    const s = seances[j], d = D[s.d]; s.p = p; surP[p].push(j);
    for (const u of d.unites) { inc(occU[p], u, 1); ajoute(jourU, `${u}|${P[p].jour}`, j); }
    for (const pr of d.profs) { inc(occP[p], pr, 1); ajoute(jourP, pr, j); }
  };
  const oter = j => {
    const s = seances[j], d = D[s.d], p = s.p; if (p < 0) return;
    surP[p].splice(surP[p].indexOf(j), 1);
    for (const u of d.unites) { inc(occU[p], u, -1); retire(jourU, `${u}|${P[p].jour}`, j); }
    for (const pr of d.profs) { inc(occP[p], pr, -1); retire(jourP, pr, j); }
    s.p = -1;
  };
  /** Le surcoût de poser j en p (j ôtée). */
  const delta = (j, p) => {
    const { u, pr } = touche(j), jr = P[p].jour;
    const avant = u.reduce((t, x) => t + coutUJ(x, jr), 0) + pr.reduce((t, x) => t + coutP(x), 0);
    poser(j, p);
    const apres = coutLocal(j, p) + coutOrange(j, p);
    oter(j);
    return apres - avant;
  };
  const meilleure = j => {
    let best = -1, bc = Infinity;
    for (let p = 0; p < P.length; p++) if (peut(j, p)) { const c = delta(j, p); if (c < bc) { bc = c; best = p; } }
    return [best, bc];
  };

  // 0. Ce qui est verrouillé (ou repris de l'horaire d'avant) se pose d'abord, tel quel.
  for (const [i, d] of D.entries()) (d.verrou || []).forEach((p, k) => { const j = parDemande[i][k]; if (j != null && p >= 0) poser(j, p); });
  // Un passage précédent (même entrée) : chaque séance reprend sa plage si elle le peut encore.
  if (Array.isArray(avant)) avant.forEach((p, j) => { if (seances[j] && seances[j].p < 0 && p >= 0 && peut(j, p)) poser(j, p); });

  // 1. LA CONSTRUCTION : le plus contraint d'abord (le moins de plages possibles, les plus longues, les plus gros groupes).
  const libres = j => { let n = 0; for (let p = 0; p < P.length; p++) if (peut(j, p)) n++; return n; };
  const ordre = seances.map((s, j) => j).filter(j => seances[j].p < 0)
    .map(j => [j, libres(j), D[seances[j].d].duree * (D[seances[j].d].unites.length)]).sort((a, b) => a[1] - b[1] || b[2] - a[2]).map(x => x[0]);
  if (passes.includes('simples')) for (const j of ordre) { const [p] = meilleure(j); if (p >= 0) poser(j, p); }
  const instantanes = [];

  // 2. L'AMÉLIORATION, en temps limité.
  const coutTotal = () => {
    let c = 0; const vusU = new Set(), vusP = new Set();
    for (const [j, s] of seances.entries()) {
      if (s.p < 0) { c += W.nonPlace; continue; }
      const d = D[s.d], jr = P[s.p].jour;
      for (const u of d.unites) { const k = `${u}|${jr}`; if (!vusU.has(k)) { vusU.add(k); c += coutUJ(u, jr); } }
      for (const pr of d.profs) if (!vusP.has(pr)) { vusP.add(pr); c += coutP(pr); }
      c += coutOrange(j, s.p);
    }
    return c;
  };
  const verrouillee = j => !!(D[seances[j].d].verrou || [])[seances[j].k] && D[seances[j].d].verrou[seances[j].k] >= 0;
  const mobiles = seances.map((s, j) => j).filter(j => !verrouillee(j));
  let temp = 6, iter = 0, ameliorations = 0, permutations = 0;
  const debutCout = coutTotal();
  const photo = nom => {
    const huit = [...jourU].filter(([k, l]) => l.length && coutUJ(k.slice(0, k.lastIndexOf('|')), Number(k.slice(k.lastIndexOf('|') + 1))) >= W.huitFixe).length;
    const x = { nom, placees: seances.filter(q => q.p >= 0).length, nonPlacees: seances.filter(q => q.p < 0).length, huit, cout: Math.round(coutTotal()), ms: Date.now() - t0 };
    instantanes.push(x); surPasse?.(x);
  };
  if (passes.includes('simples')) photo('simples');
  // Le temps se partage : un tiers pour les soucis (s'il y en a), le reste pour l'optimisation.
  const finSoucis = passes.includes('soucis') ? t0 + (passes.includes('optimisation') ? tempsMs / 3 : tempsMs) : t0;
  const finOpti = passes.includes('optimisation') ? t0 + tempsMs : finSoucis;
  while (Date.now() < finOpti && mobiles.length) {
    iter++;
    const enSoucis = Date.now() < finSoucis;
    if (!enSoucis && instantanes.every(x => x.nom !== 'soucis') && passes.includes('soucis')) photo('soucis');
    if (enSoucis && !mobiles.some(j => seances[j].p < 0)) { if (!passes.includes('optimisation')) break; continue; }
    // a) Une séance non placée : sa meilleure plage ; sinon ÉJECTER une ou deux séances qui la bloquent (mêmes étudiants, même
    //    enseignant, ou un local qu'elle prendrait) et les reloger ailleurs — tout ou rien.
    const nonPlacees = mobiles.filter(j => seances[j].p < 0);
    if (nonPlacees.length && (enSoucis || iter % 4 === 0)) {
      const j = nonPlacees[Math.floor(alea() * nonPlacees.length)];
      const [p] = meilleure(j);
      if (p >= 0) { poser(j, p); ameliorations++; continue; }
      const d = D[seances[j].d];
      const qs = d.plages ? [...d.plages] : P.map((_, i) => i);
      for (let n = qs.length - 1; n > 0; n--) { const m = Math.floor(alea() * (n + 1)); [qs[n], qs[m]] = [qs[m], qs[n]]; }
      let fait = false;
      for (const q of qs) {
        if (P[q].fin - P[q].debut < d.duree) continue;
        if (parDemande[seances[j].d].some(x => x !== j && seances[x].p >= 0 && P[seances[x].p].jour === P[q].jour)) continue;
        if (!d.ignorerRouge && d.profs.some(pr => dispo(pr, q) === 0)) continue;
        let bl = surP[q].filter(x => D[seances[x].d].unites.some(u => d.unites.includes(u)) || D[seances[x].d].profs.some(pr => d.profs.includes(pr)));
        if (!bl.length) bl = surP[q].filter(x => candidats[seances[x].d] && candidats[seances[j].d] && candidats[seances[x].d].some(nm => candidats[seances[j].d].includes(nm)))
          .sort((x, y) => (D[seances[x].d].effectif || 0) - (D[seances[y].d].effectif || 0)).slice(0, 1);
        if (!bl.length || bl.length > 2 || bl.some(verrouillee)) continue;
        const anciens = bl.map(x => [x, seances[x].p]);
        bl.forEach(oter);
        if (peut(j, q)) {
          poser(j, q);
          const reloges = [];
          for (const x of bl) { const [px] = meilleure(x); if (px < 0) break; poser(x, px); reloges.push(x); }
          if (reloges.length === bl.length) { fait = true; ameliorations++; break; }
          reloges.forEach(oter); oter(j);
        }
        for (const [x, px] of anciens) poser(x, px);
      }
      if (fait) continue;
      continue;
    }
    if (enSoucis) continue;
    // c) UNE PERMUTATION (Charles : « penser aux permutations ») : deux séances qui partagent des étudiants ou un enseignant échangent
    //    leurs plages, si l'échange tient les règles et allège la gêne — le geste qui compacte une journée sans en ouvrir une autre.
    if (iter % 3 === 0) {
      const j = mobiles[Math.floor(alea() * mobiles.length)], pj = seances[j].p;
      if (pj < 0) continue;
      const d = D[seances[j].d];
      const voisins = [...d.unites.flatMap(u => [...jourU].filter(([k]) => k.startsWith(`${u}|`)).flatMap(([, l]) => l)), ...d.profs.flatMap(pr => jourP.get(pr) || [])]
        .filter(x => x !== j && !verrouillee(x) && seances[x].p >= 0 && seances[x].p !== pj && seances[x].d !== seances[j].d);
      if (!voisins.length) continue;
      const x = voisins[Math.floor(alea() * voisins.length)], px = seances[x].p;
      const ent = () => { const jrs = new Set([P[pj].jour, P[px].jour]); let c = 0;
        for (const y of [j, x]) { const dy = D[seances[y].d]; for (const u of dy.unites) for (const jr of jrs) c += coutUJ(u, jr); for (const pr of dy.profs) c += coutP(pr); }
        return c + coutOrange(j, seances[j].p) + coutOrange(x, seances[x].p); };
      const avantC = ent();
      oter(j); oter(x);
      let ok = false;
      if (peut(j, px)) { poser(j, px); if (peut(x, pj)) { poser(x, pj); ok = true; } else oter(j); }
      if (ok && ent() < avantC - 1e-9) { permutations++; ameliorations++; continue; }
      if (ok) { oter(j); oter(x); }
      poser(j, pj); poser(x, px);
      continue;
    }
    // b) Une séance posée : la défaire et la refaire au meilleur endroit (parfois un peu pire, pour sortir d'un creux).
    const j = mobiles[Math.floor(alea() * mobiles.length)];
    if (seances[j].p < 0) continue;
    const ancien = seances[j].p;
    oter(j);
    const cAncien = delta(j, ancien);
    let choix = ancien, cChoix = cAncien;
    for (let p = 0; p < P.length; p++) {
      if (p === ancien || !peut(j, p)) continue;
      const c = delta(j, p);
      if (c < cChoix - 1e-9 || (temp > 0.05 && alea() < Math.exp((cChoix - c) / temp) * 0.02)) { choix = p; cChoix = c; }
    }
    poser(j, choix);
    if (choix !== ancien && cChoix < cAncien) ameliorations++;
    if (iter % 500 === 0) temp *= 0.9;
  }

  if (passes.includes('soucis') && instantanes.every(x => x.nom !== 'soucis')) photo('soucis');
  if (passes.includes('optimisation')) photo('optimisation');
  // 3. LE RÉSULTAT : chaque séance, son créneau et son local ; ce qui reste ; le coût et son détail.
  const locauxDe = new Map();
  for (let p = 0; p < P.length; p++) { const a = affecter(p); if (a) for (const j of surP[p]) locauxDe.set(j, a.get(seances[j].d) || null); }
  const huit = [];
  for (const [k, l] of jourU) if (l.length) { const [u, jr] = k.split('|').length > 2 ? [k.slice(0, k.lastIndexOf('|')), Number(k.slice(k.lastIndexOf('|') + 1))] : k.split('|'); const c = coutUJ(u, Number(jr)); if (c >= W.huitFixe) huit.push({ unite: u, jour: Number(jr) }); }
  return {
    seances: seances.map((s, j) => ({ demande: D[s.d].id, rang: s.k, plage: s.p, jour: s.p >= 0 ? P[s.p].jour : null, debut: s.p >= 0 ? P[s.p].debut : null,
      fin: s.p >= 0 ? finDe(s.d, s.p) : null, local: locauxDe.get(j) ?? null })),
    nonPlacees: seances.filter(s => s.p < 0).map(s => ({ demande: D[s.d].id, rang: s.k })),
    cout: coutTotal(), coutDepart: debutCout, iterations: iter, ameliorations, permutations, ms: Date.now() - t0, passes: instantanes,
    etat: seances.map(q => q.p),
    journeesDeHuit: huit.length,
    // Ce que vit chacun : jours de présence des enseignants, heures de trou des étudiants et des enseignants (semaine type).
    mesures: (() => {
      let jp = 0, np = 0, trouP = 0;
      for (const [, l] of jourP) { if (!l.length) continue; np++; const js = new Map(); for (const j of l) ajoute(js, P[seances[j].p].jour, j); jp += js.size;
        for (const x of js.values()) { let a = Infinity, b = 0, o = 0; for (const j of x) { const q = seances[j].p, f = finDe(seances[j].d, q); a = Math.min(a, P[q].debut); b = Math.max(b, f); o += f - P[q].debut; } trouP += Math.max(0, b - a - o); } }
      let trouE = 0, ju = 0;
      for (const [, l] of jourU) { if (!l.length) continue; ju++; let a = Infinity, b = 0, o = 0; for (const j of l) { const q = seances[j].p, f = finDe(seances[j].d, q); a = Math.min(a, P[q].debut); b = Math.max(b, f); o += f - P[q].debut; } trouE += Math.max(0, b - a - o); }
      return { joursParEnseignant: np ? +(jp / np).toFixed(2) : 0, trouEnseignantHeures: Math.round(trouP / 60), trouEtudiantParJour: ju ? +(trouE / ju / 60).toFixed(2) : 0 };
    })(),
  };
}
