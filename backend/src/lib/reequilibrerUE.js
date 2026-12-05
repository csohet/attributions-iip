// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * RÉÉQUILIBRER LES COURS ET L'AUTONOMIE D'UNE UE (3.5.875, Charles, 1er décembre 2026, UE 255 : « un outil pour solutionner ce
 * problème de répartition ; une aide qui va proposer de mettre XX en autonomie » ; tranché : basculer le surplus vers l'autonomie
 * en restant dans la règle de l'autonomie, sinon compléter jusqu'au multiple supérieur ; appliqué ligne par ligne, simulation
 * d'abord).
 *
 * Organisation par organisation (et section), pour chaque cours dont les périodes attribuées (lignes IIP et HELB, hors congé, hors Z,
 * hors encadrement 91-99) ne tombent pas sur un multiple du dossier :
 *  - A, BASCULER : le surplus au-delà du multiple inférieur (k × dossier, k ≥ 1) quitte les périodes du cours et passe en
 *    autonomie, SUR LES MÊMES LIGNES, au prorata de leurs périodes (plus forts restes, à la période) : la charge de chaque
 *    professeur ne change pas ;
 *  - B, COMPLÉTER : ce qui manque jusqu'au multiple supérieur s'ajoute aux périodes des lignes, au même prorata.
 * Le choix se fait pour l'UE entière : parmi toutes les combinaisons, celles dont l'autonomie finale reste dans la règle du
 * contrôle (entre autonomie du dossier × le plus petit multiple et × le plus grand), la combinaison qui bascule le plus de
 * cours, puis qui ajoute le moins de périodes. Si aucune ne tient, on garde celle qui s'écarte le moins de la règle et on le dit.
 * La fonction ne décide d'aucun droit : la route lui passe le périmètre.
 */
import db from '../db/index.js';

const CODES_ENCADREMENT = ['91', '92', '93', '94', '95', '96', '97', '98', '99'];
const r2 = x => Math.round(x * 100) / 100;

/** Répartit `total` unités entières sur des poids (plus forts restes), sans dépasser `plafond[i]` quand il est donné. */
function repartir(total, poids, plafond = null) {
  const somme = poids.reduce((t, p) => t + p, 0) || 1;
  const parts = poids.map((p, i) => { const exact = (p / somme) * total; return { i, base: Math.floor(exact), reste: exact - Math.floor(exact) }; });
  let manque = total - parts.reduce((t, x) => t + x.base, 0);
  parts.sort((a, b) => b.reste - a.reste).forEach(x => { if (manque > 0) { x.base += 1; manque -= 1; } });
  const out = new Array(poids.length).fill(0);
  parts.forEach(x => { out[x.i] = x.base; });
  if (plafond) {   // une ligne ne rend jamais plus de périodes qu'elle n'en porte : le surplus va aux autres
    let exces = 0;
    out.forEach((v, i) => { if (v > plafond[i]) { exces += v - plafond[i]; out[i] = plafond[i]; } });
    for (let i = 0; exces > 0 && i < out.length; i++) { const libre = plafond[i] - out[i]; const pris = Math.min(libre, exces); out[i] += pris; exces -= pris; }
  }
  return out;
}

export function proposerReequilibre({ annee, ueNum, section = null, sections = null, choix: impose = null }) {
  const ue = db.prepare('SELECT MAX(ue_aut) aut FROM ue WHERE ue_num = ? AND annee_scolaire = ?').get(ueNum, annee) || {};
  const coursDP = db.prepare(`SELECT cours_code, cours_nom, cours_per, ct_pp, ue_autonomie FROM cours WHERE ue_num = ? AND annee_scolaire = ?`).all(ueNum, annee);
  const ueAut = Number(ue.aut) || coursDP.reduce((m, c) => Math.max(m, Number(c.ue_autonomie) || 0), 0);
  const dpDe = new Map(coursDP.filter(c => String(c.ct_pp || '').toUpperCase() !== 'Z').map(c => [c.cours_code, { dp: Number(c.cours_per) || 0, nom: c.cours_nom }]));
  if (!dpDe.size) return { erreur: `L'UE ${ueNum} n'a pas de cours au dossier pédagogique pour ${annee}.` };

  const conds = ['a.ue_num = ?', 'a.annee_scolaire = ?'], params = [ueNum, annee];
  if (section) { conds.push('a.section = ?'); params.push(section); }
  if (sections) {
    if (!sections.length) return { erreur: 'Aucune section dans votre périmètre.' };
    conds.push(`a.section IN (${sections.map(() => '?').join(',')})`); params.push(...sections);
  }
  const lignes = db.prepare(`SELECT a.id, a.section, a.code_cours, a.code, a.num_organisation, a.type_cours, a.contrat_mdp, a.coordination_encadrement,
      COALESCE(a.periodes_attribuees, 0) per, COALESCE(a.autonomie_attribuee, 0) aut, COALESCE(a.en_conge, 0) conge,
      CASE WHEN p.id IS NULL THEN NULL ELSE UPPER(p.nom) || ' ' || p.prenom END AS professeur, t.libelle activite
    FROM attribution a LEFT JOIN professeur p ON p.id = a.professeur_id LEFT JOIN activite_type t ON t.id = a.activite_id
    WHERE ${conds.join(' AND ')} ORDER BY a.code_cours, a.activite_id, a.id`).all(...params);

  // Toutes les lignes, IIP comme HELB (la codiplomation de TIM est en HELB) : c'est ce que la grille marque ✗.
  const eligible = l => !l.conge && String(l.type_cours || '').toUpperCase() !== 'Z'
    && !CODES_ENCADREMENT.includes(String(l.coordination_encadrement || '')) && dpDe.has(l.code_cours);
  const groupes = new Map();
  for (const l of lignes) { const k = `${l.section}|${Number(l.num_organisation) || 1}`; if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(l); }

  const organisations = [], changements = [];
  for (const [cle, ls] of groupes) {
    const [sec, org] = cle.split('|');
    const autAvant = ls.filter(l => !l.conge).reduce((t, l) => t + Number(l.aut), 0);
    const cours = [...dpDe.entries()].map(([code, { dp, nom }]) => {
      const lc = ls.filter(l => l.code_cours === code && eligible(l) && Number(l.per) > 0);
      const P = lc.reduce((t, l) => t + Number(l.per), 0);
      const k = dp ? Math.floor(P / dp + 1e-9) : 0;
      const reste = r2(P - k * dp);
      return { code, nom, dp, P, k, reste, lignes: lc, ok: !dp || !P || reste < 0.01 };
    }).filter(c => c.P > 0);
    const aReparer = cours.filter(c => !c.ok);
    // Toutes les combinaisons (A = basculer, B = compléter) ; un cours sous son dossier (k = 0) ne peut que compléter.
    const n = aReparer.length;
    let meilleur = null;
    for (let m = 0; m < (1 << n); m++) {
      const choix = aReparer.map((c, i) => ((m >> i) & 1) && c.k >= 1 ? 'A' : 'B');
      if (choix.some((x, i) => (((m >> i) & 1) === 1) !== (x === 'A'))) continue;   // combinaison impossible (k = 0)
      // Le choix posé à l'écran, cours par cours, l'emporte sur la recherche.
      if (impose && aReparer.some((c, i) => impose[c.code] && impose[c.code] !== choix[i])) continue;
      const ks = cours.map(c => { const i = aReparer.indexOf(c); return i < 0 ? c.k : choix[i] === 'A' ? c.k : c.k + 1; });
      const versAut = aReparer.reduce((t, c, i) => t + (choix[i] === 'A' ? c.reste : 0), 0);
      const ajout = aReparer.reduce((t, c, i) => t + (choix[i] === 'B' ? r2((c.k + 1) * c.dp - c.P) : 0), 0);
      const kMin = Math.max(1, Math.min(...ks)), kMax = Math.max(1, ...ks);
      const min = ueAut * kMin, max = ueAut * kMax, aut = autAvant + versAut;
      const ecart = aut < min ? min - aut : aut > max ? aut - max : 0;
      const nA = choix.filter(x => x === 'A').length;
      const score = [ecart, -nA, ajout];
      if (!meilleur || score[0] < meilleur.score[0] || (score[0] === meilleur.score[0] && (score[1] < meilleur.score[1]
        || (score[1] === meilleur.score[1] && score[2] < meilleur.score[2])))) meilleur = { choix, score, min, max, aut, ajout };
    }
    if (!meilleur && impose) return proposerReequilibre({ annee, ueNum, section, sections });
    const detail = [];
    aReparer.forEach((c, i) => {
      const mode = meilleur.choix[i];
      const quantite = mode === 'A' ? Math.round(c.reste) : Math.round((c.k + 1) * c.dp - c.P);
      const poids = c.lignes.map(l => Number(l.per));
      const parts = repartir(quantite, poids, mode === 'A' ? poids.map(p => Math.floor(p)) : null);
      c.lignes.forEach((l, j) => {
        if (!parts[j]) return;
        const ch = { id: l.id, section: l.section, organisation: Number(org), code_cours: c.code, activite: l.activite, groupe: l.code || null,
          professeur: l.professeur, per_avant: Number(l.per), aut_avant: Number(l.aut),
          per_apres: mode === 'A' ? r2(Number(l.per) - parts[j]) : r2(Number(l.per) + parts[j]),
          aut_apres: mode === 'A' ? r2(Number(l.aut) + parts[j]) : Number(l.aut) };
        changements.push(ch);
      });
      detail.push({ code: c.code, nom: c.nom, dp: c.dp, avant: c.P, multiple_avant: r2(c.P / c.dp), mode, quantite, basculable: c.k >= 1,
        bascule: Math.round(c.reste), complete: Math.round((c.k + 1) * c.dp - c.P),
        apres: mode === 'A' ? c.P - quantite : c.P + quantite, multiple_apres: mode === 'A' ? c.k : c.k + 1 });
    });
    organisations.push({ section: sec, organisation: Number(org), autonomie_dossier: ueAut, autonomie_avant: r2(autAvant),
      autonomie_apres: r2(meilleur?.aut ?? autAvant), minimum: meilleur?.min ?? null, maximum: meilleur?.max ?? null,
      dans_la_regle: !meilleur || meilleur.score[0] === 0, cours: detail,
      deja_juste: cours.filter(c => c.ok).map(c => ({ code: c.code, nom: c.nom, dp: c.dp, periodes: c.P, multiple: c.dp ? r2(c.P / c.dp) : null })) });
  }
  return { ue_num: Number(ueNum), annee, organisations, lignes: changements, a_changer: changements.length };
}
