// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA PROPOSITION D'ATTRIBUTION DES LOCAUX (3.5.928) — calculée à l'écran avec le moteur du simulateur (`optimisationSalles.js`),
 * gardée ensuite par le serveur (`backend/src/lib/attributionSalles.js`).
 *
 * Une LIGNE = un cours récurrent (nom + formation) à un créneau (jour, bloc) dont la salle change au moins une semaine. Elle porte,
 * semaine par semaine, l'ancienne salle, la nouvelle et le rang de la ligne d'export (`ri`) : c'est de là que sort le fichier pour
 * Hyperplanning. Les réservations sans cours précis restent où elles sont (la proposition ne supprime rien d'Hyperplanning).
 */
import { optimiser, optimiserAnnee, occupants, estSalleDeCours } from './optimisationSalles.js';

export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
export const JOURS_COURTS = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
export const BLOCS = ['8 h', '10 h 15', '13 h 15', '15 h 30', '17 h 45'];
export const TENDUS = [1, 2];

const nomSalle = (D, i) => (i == null ? '' : D.salles[i][0]);
export const libelleSalle = (D, nom) => { const x = D.salles.find(s => s[0] === nom); return x ? `${nom}${x[1] != null ? ` (${x[1]})` : ''}` : nom; };
const plusFrequent = l => { const c = new Map(); l.forEach(x => c.set(x, (c.get(x) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; };

/** La proposition entière : { lignes, mesure: { avant, apres } } (places manquantes aux heures de tension). */
/** LE STRICT NÉCESSAIRE (Charles, 2 décembre 2026) : un déplacement coûte cher (400 contre 1 000 par étudiant debout) ; la
 *  proposition ne bouge que les cours dont des étudiants sont debout et ceux qu'il faut déplacer pour leur faire de la place.
 *  Sur le Q1 2026-2027 : 79 cours au lieu de 464, pour le même nombre de places manquantes. */
export const CHANGEMENT_STRICT = 400;

export function calculerProposition(D, { regle = 'creneau', presents = 80, changement = CHANGEMENT_STRICT } = {}) {
  const p = presents / 100, W = D.semaines.map(s => s.w);
  const cap = i => D.salles[i]?.[1];
  const lignes = [];
  let manqueAvant = 0, manqueApres = 0;
  const manque = (place) => { let t = 0; place.forEach((o, i) => { const c = cap(i); if (o.eff != null && c != null && estSalleDeCours(D.salles[i])) t += Math.max(0, Math.round(o.eff * p) - c); }); return t; };
  for (let j = 0; j < 6; j++) for (let b = 0; b < 5; b++) {
    const avantW = new Map(W.map(w => [w, occupants(D, w, j, b)]));
    if (![...avantW.values()].some(m => m.size)) continue;
    const apresW = regle === 'fixe'
      ? optimiserAnnee(D, j, b, p, false, occupants, { changement })
      : new Map(W.map(w => [w, optimiser(D, avantW.get(w), p, false, { changement })]));
    const cours = new Map();
    for (const w of W) {
      const av = avantW.get(w), ap = apresW.get(w) || av;
      if (TENDUS.includes(b) && j < 5) { manqueAvant += manque(av); manqueApres += manque(ap); }
      // L'occupant se reconnaît à son cours et à sa ligne d'export : le mode « même salle » rend des copies, pas les mêmes objets.
      // Un même cours peut occuper deux salles au même moment (une ligne d'export à deux salles) : la clé garde une liste.
      const id = o => `${o.nom}|${o.form}|${o.ri}`;
      const parObjet = new Map(), parCle = new Map();
      av.forEach((o, i) => { parObjet.set(o, i); (parCle.get(id(o)) || parCle.set(id(o), []).get(id(o))).push(i); });
      const prises = new Set();
      const origineDe = (o, i) => {
        if (parObjet.has(o)) return parObjet.get(o);
        const l = parCle.get(id(o)) || [];
        const k = l.includes(i) && !prises.has(i) ? i : l.find(x => !prises.has(x));
        if (k != null) prises.add(k);
        return k;
      };
      ap.forEach((o, i) => {
        if (o.sans || o.eff == null) return;
        const k = `${o.nom}|${o.form}`;
        const c = cours.get(k) || cours.set(k, { o, sem: [] }).get(k);
        c.sem.push([w, nomSalle(D, origineDe(o, i)), nomSalle(D, i), o.ri ?? null]);
      });
    }
    for (const [k, c] of cours) {
      if (!c.sem.some(x => x[1] !== x[2])) continue;
      const avant = plusFrequent(c.sem.map(x => x[1])), apres = plusFrequent(c.sem.map(x => x[2]));
      const n = Math.round(c.o.eff * p);
      const ca = D.salles.find(s => s[0] === avant)?.[1], cp = D.salles.find(s => s[0] === apres)?.[1];
      const pourquoi = ca != null && n > ca ? `${n - ca} étudiant${n - ca > 1 ? 's' : ''} debout`
        : ca != null && cp != null && cp < ca ? `${ca - cp} chaises vides libérées`
        : regle === 'fixe' ? 'une seule salle tout le quadrimestre'
        : 'libère sa salle pour un plus grand groupe';
      lignes.push({ cle: `${j}-${b}-${k}`, j, b, cours: c.o.nom, form: c.o.form, eff: c.o.eff, avant, apres, pourquoi, sem: c.sem });
    }
  }
  lignes.sort((a, b) => a.j - b.j || a.b - b.b || a.cours.localeCompare(b.cours));
  return { lignes, mesure: { avant: manqueAvant, apres: manqueApres } };
}

/* ─── CE QUE CELA AURAIT CHANGÉ (3.5.930, Charles, 2 décembre 2026 : « une simulation qui montrerait ce que cela aurait changé au Q1 ;
 *  montrer les auditoires rendus disponibles » ; tranché : les deux répartitions côte à côte — le strict nécessaire et « libérer les
 *  auditoires » —, dans l'outil, sur le lien de la HELB et dans le bilan). ─── */
export const MODES_IMPACT = [
  { cle: 'horaire', nom: 'Aujourd’hui', changement: null },
  { cle: 'strict', nom: 'Strict nécessaire', changement: CHANGEMENT_STRICT },
  { cle: 'liberer', nom: 'Libérer les auditoires', changement: 8 },
];
export const SEUIL_AUDITOIRE = 100;

/** Pour chaque mode : auditoires libres aux heures de tension, places manquantes, cours déplacés, et le détail par créneau et
 *  par auditoire. `places[mode]` = Map(`w-j-b` → Map(salle → cours)) pour les créneaux de tension (lundi → vendredi). */
export function impactQuadrimestre(D, { presents = 80 } = {}) {
  const p = presents / 100, W = D.semaines.map(s => s.w);
  const grands = D.salles.map((x, i) => [x, i]).filter(([x]) => estSalleDeCours(x) && x[1] >= SEUIL_AUDITOIRE).map(([, i]) => i)
    .sort((a, b) => D.salles[b][1] - D.salles[a][1]);
  const res = {}, places = {};
  for (const m of MODES_IMPACT) {
    let libres = 0, manque = 0, deplacements = 0; const cours = new Set();
    const parCreneau = {}, parSalle = Object.fromEntries(grands.map(i => [i, 0])); const P = new Map();
    for (const w of W) for (let j = 0; j < 5; j++) for (const b of TENDUS) {
      const av = occupants(D, w, j, b);
      const ap = m.changement == null ? av : optimiser(D, av, p, false, { changement: m.changement });
      P.set(`${w}-${j}-${b}`, ap);
      const lib = grands.filter(i => !ap.has(i));
      libres += lib.length; (parCreneau[`${j}-${b}`] ||= []).push(lib.length);
      lib.forEach(i => { if (av.has(i)) parSalle[i]++; });
      ap.forEach((o, i) => { const c = D.salles[i][1]; if (o.eff != null && c != null) manque += Math.max(0, Math.round(o.eff * p) - c); });
      if (m.changement != null) { const orig = new Map(); av.forEach((o, i) => orig.set(o, i)); ap.forEach((o, i) => { if (orig.get(o) !== i) { deplacements++; cours.add(`${j}-${b}-${o.nom}|${o.form}`); } }); }
    }
    const med = l => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 0; };
    res[m.cle] = { libres, manque, deplacements, cours: cours.size, creneaux: W.length * 10,
      parCreneau: Object.fromEntries(Object.entries(parCreneau).map(([k, l]) => [k, med(l)])), parSalle };
    places[m.cle] = P;
  }
  return { res, places, grands, semaines: W };
}
