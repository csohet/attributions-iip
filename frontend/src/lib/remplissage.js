// Lucie © 2026 Charles Sohet — tous droits réservés. Protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
//
// LE REMPLISSAGE DES LOCAUX (Charles, 13 décembre 2026 : « en regard des salles, une jauge de niveau »). Le remplissage d'un local à un
// créneau = étudiants ÷ places (même définition que `remplissage` dans statsSalles.js). Tous les cours durent deux heures : la jauge
// d'un jour ou d'une semaine = Σ étudiants ÷ (places × créneaux occupés dont l'effectif est connu) — une moyenne simple des créneaux.
// Les heures où le local est vide ne comptent pas : la jauge dit si le local est bien rempli quand il sert, pas s'il sert souvent
// (ça, c'est l'occupation : créneaux pris ÷ 25, déjà dans la fiche du local).
//
// Couleurs (décision de Charles) : ≥ 100 % vert (au-delà : vert et ⚠ surcharge) · 75–99 % jaune · 50–74 % orange · < 50 % rouge ;
// un local libre a un sol mauve (Charles, 14/12 : « si un local est libre, son sol est mauve »), un local occupé dont l'effectif est inconnu est bleu pâle.

export const SEUILS_REMPLISSAGE = [0.5, 0.75, 1];

export const COULEURS_REMPLISSAGE = {
  plein: '#6AA843',      // vert du campus
  presque: '#F2C230',    // jaune
  moitie: '#EE8A2F',     // orange
  faible: '#D2334A',     // rouge du campus
  libre: '#D7C2E8',      // mauve pâle : le sol d'un local libre
  inconnu: '#9DBFE3',   // bleu pâle : occupé, mais le nombre d'étudiants n'est pas connu (Charles : « gris, je ne comprends pas »)
};
export const LIBELLES_REMPLISSAGE = {
  plein: '100 % et plus', presque: '75 à 99 %', moitie: '50 à 74 %', faible: 'moins de 50 %', libre: 'libre', inconnu: 'occupé, nombre d’étudiants inconnu',
};

/** Le niveau d'un taux : 'plein' | 'presque' | 'moitie' | 'faible' ; 'libre' si rien ; 'inconnu' si occupé sans effectif. */
export function niveauRemplissage(r) {
  if (!r || !r.occupe) return 'libre';
  if (r.taux == null) return 'inconnu';
  const t = r.taux;
  return t >= SEUILS_REMPLISSAGE[2] ? 'plein' : t >= SEUILS_REMPLISSAGE[1] ? 'presque' : t >= SEUILS_REMPLISSAGE[0] ? 'moitie' : 'faible';
}
export const couleurRemplissage = r => COULEURS_REMPLISSAGE[niveauRemplissage(r)];
/** Un taux pour l'écran : « 83 % », « — » s'il n'y en a pas. */
export const pctRemplissage = r => (r?.taux == null ? '—' : `${Math.round(r.taux * 100)} %`);
export const surcharge = r => r?.taux != null && r.taux > 1.0001;

/** Les réservations d'un local à un créneau (plusieurs groupes peuvent partager une salle : une UE commune à deux sections). */
export function reservations(D, i, w, j, b) {
  if (i == null) return [];
  return (D?.slots?.[`${w}-${j}-${b}`] || []).filter(x => x[0] === i);
}

/**
 * Le remplissage d'un local à un créneau : { occupe, etudiants, places, taux }.
 * Les effectifs des groupes présents ensemble s'additionnent ; un groupe sans effectif connu rend le taux inconnu (null).
 */
export function remplissageCreneau(D, i, places, w, j, b) {
  const r = reservations(D, i, w, j, b);
  if (!r.length) return { occupe: false, etudiants: 0, places, taux: null };
  if (r.some(x => !(x[3] > 0)) || !(places > 0)) return { occupe: true, etudiants: r.reduce((t, x) => t + (x[3] || 0), 0), places, taux: null };
  const etudiants = r.reduce((t, x) => t + x[3], 0);
  return { occupe: true, etudiants, places, taux: etudiants / places };
}

/** Le remplissage agrégé de plusieurs créneaux : Σ étudiants ÷ (places × créneaux occupés à effectif connu). */
export function remplissageCumule(liste, places) {
  const occupes = liste.filter(r => r.occupe);
  const connus = occupes.filter(r => r.taux != null);
  if (!occupes.length) return { occupe: false, etudiants: 0, places, taux: null, creneaux: 0, inconnus: 0 };
  const etudiants = connus.reduce((t, r) => t + r.etudiants, 0);
  return {
    occupe: true, etudiants, places, creneaux: occupes.length, inconnus: occupes.length - connus.length,
    taux: connus.length && places > 0 ? etudiants / (places * connus.length) : null,
  };
}

/** La semaine d'un local : la grille [jour][créneau], chaque jour et toute la semaine. */
export function remplissageSemaine(D, i, places, w, jours = 5, plages = 5) {
  const grille = Array.from({ length: jours }, (_, j) => Array.from({ length: plages }, (__, b) => remplissageCreneau(D, i, places, w, j, b)));
  const parJour = grille.map(r => remplissageCumule(r, places));
  return { grille, parJour, semaine: remplissageCumule(grille.flat(), places) };
}
