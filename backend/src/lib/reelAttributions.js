// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES PAPIERS ET LE RÉEL (3.5.898, Charles, 1er décembre 2026, UE 282 et 286 : « il y a une différence entre ce qui est attribué
 * dans les papiers et la réalité » ; « ce qu'il faut, c'est que TOUS les étudiants aient la grille » ; tranché : deux couches, l'écart
 * montré ; « avoir la grille » = les périodes du dossier cours par cours, plus l'autonomie de l'UE).
 *
 * Les PAPIERS sont les attributions telles qu'écrites : un groupe peut y porter 0 p. de TP et 7 d'autonomie pour que les multiples
 * tombent juste. Le RÉEL est ce que vit chaque étudiant : dans une activité à plusieurs groupes, chaque groupe suit ce que suit le
 * groupe le mieux servi (le plus de périodes de cours, puis le plus d'autonomie) ; une activité à un seul groupe se lit telle quelle.
 * Un groupe = une lettre (`code`) ; plusieurs lignes d'une même lettre (un cours partagé entre professeurs) s'additionnent.
 *
 * Fonction pure : elle reçoit les lignes ({ code_cours, activite_id, code, p, au, libelle? }) et rend, par cours, les deux couches.
 */
const r2 = x => Math.round((Number(x) || 0) * 100) / 100;

export function reelParCours(lignes) {
  const cours = new Map();
  for (const l of lignes) {
    if (!l.code_cours) continue;
    if (!cours.has(l.code_cours)) cours.set(l.code_cours, new Map());
    const acts = cours.get(l.code_cours);
    const act = l.activite_id ?? 0;
    if (!acts.has(act)) acts.set(act, { activite_id: l.activite_id ?? null, nom: l.libelle || null, codes: new Map() });
    const a = acts.get(act);
    const code = String(l.code || '');
    const g = a.codes.get(code) || { p: 0, au: 0 };
    g.p += Number(l.p) || 0; g.au += Number(l.au) || 0;
    a.codes.set(code, g);
  }
  const out = {};
  for (const [code_cours, acts] of cours) {
    const activites = [];
    for (const a of acts.values()) {
      const groupes = [...a.codes.values()].filter(g => g.p > 0 || g.au > 0);
      if (!groupes.length) continue;
      const meilleur = groupes.reduce((m, g) => (g.p > m.p || (g.p === m.p && g.au > m.au) ? g : m), groupes[0]);
      const n = groupes.length;
      activites.push({ activite_id: a.activite_id, nom: a.nom, groupes: n, per: r2(meilleur.p), aut: r2(meilleur.au),
        papier_per: r2(groupes.reduce((t, g) => t + g.p, 0)), papier_aut: r2(groupes.reduce((t, g) => t + g.au, 0)),
        reel_per: r2(meilleur.p * n), reel_aut: r2(meilleur.au * n) });
    }
    const s = k => r2(activites.reduce((t, a) => t + a[k], 0));
    out[code_cours] = { activites, etu_per: s('per'), etu_aut: s('aut'), papier_per: s('papier_per'), papier_aut: s('papier_aut'),
      reel_per: s('reel_per'), reel_aut: s('reel_aut') };
  }
  return out;
}
