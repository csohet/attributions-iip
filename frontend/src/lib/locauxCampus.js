// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES LOCAUX DU CAMPUS — le contrôle et la proposition, calculés à l'écran sur l'horaire (`HoraireCampus`), les locaux et les
 * besoins des cours (`backend/src/lib/locauxCampus.js`). Fonctions pures.
 *
 * Le contrôle : pour chaque séance d'un cours, dans chacune de ses salles — places, type de local, équipements, PMR, bâtiment,
 * salle prise deux fois. La proposition : le strict nécessaire ; seules les séances en défaut bougent, les plus grands groupes
 * d'abord, vers le plus petit local libre qui convient à toutes leurs semaines.
 */

/** La clé d'un cours : la même règle que le serveur (`cleCours`). */
export const cleCours = (mat, dip) => `${String(mat || '').trim().toLowerCase().replace(/\s+/g, ' ')}|${String(dip || '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
export const listeEquip = v => String(v || '').split(/[,;\n]/).map(x => x.trim().toLowerCase()).filter(Boolean);
const recouvre = (a, b) => a.j === b.j && a.h1 < b.h2 && b.h1 < a.h2;
const communes = (a, b) => a.some(w => b.includes(w));

/** L'effectif calculé par ligne d'export, lu dans la simulation (le plus grand des créneaux). */
export function effectifsParLigne(donnees) {
  const m = new Map();
  Object.values(donnees?.slots || {}).forEach(l => l.forEach(x => { if (x[5] != null && x[3] != null) m.set(x[5], Math.max(m.get(x[5]) || 0, x[3])); }));
  return m;
}

/** Le nom en clair de la formation de chaque ligne de l'export (celui que compose la simulation : sigles « SI 1, SF 1 » → « Soins
 *  infirmiers bloc 1 + Sage-femme bloc 1 », sous-groupes de la HELB rendus à leur formation). */
export function formationsParLigne(donnees) {
  const m = new Map(), noms = donnees?.noms || [];
  Object.values(donnees?.slots || {}).forEach(l => l.forEach(x => { if (x[5] != null && !m.has(x[5]) && noms[x[2]]) m.set(x[5], noms[x[2]]); }));
  return m;
}
/** Les places qu'une séance demande : celles posées pour le cours, sinon l'effectif calculé × le taux de présents. */
export function besoinDe(l, besoins, effectifs, presents) {
  const b = besoins.get(cleCours(l.mat, l.dip)) || null;
  const pose = b?.places != null;
  const eff = effectifs.get(l.ri);
  return { b, places: pose ? b.places : eff != null ? Math.round(eff * presents) : null, pose };
}

/** Ce qu'un local ne remplit pas pour ce besoin (sans les places). */
export function inadapte(loc, b) {
  const p = [];
  if (!b || !loc) return p;
  if (b.type && loc.type && b.type !== loc.type) p.push('type');
  const eq = listeEquip(loc.equipements);
  const manque = listeEquip(b.equipements).filter(x => !eq.some(y => y.includes(x) || x.includes(y)));
  if (manque.length) p.push('equipement');
  if (b.pmr && !loc.pmr) p.push('pmr');
  if (b.batiment && loc.batiment && String(loc.batiment).toUpperCase() !== String(b.batiment).toUpperCase()) p.push('batiment');
  return p;
}

export const NATURES = {
  places: { etat: 'corriger', libelle: 'Places manquantes' },
  conflit: { etat: 'corriger', libelle: 'Salle prise deux fois' },
  type: { etat: 'surveiller', libelle: 'Type de local' },
  equipement: { etat: 'surveiller', libelle: 'Équipement' },
  pmr: { etat: 'surveiller', libelle: 'Accès PMR' },
  batiment: { etat: 'surveiller', libelle: 'Bâtiment' },
  inconnu: { etat: 'neutre', libelle: 'Places du local inconnues' },
};

/** Le contrôle de tout l'horaire. Rend une ligne par séance en défaut : { l, local, besoin, problemes: [{ code, texte }] }. */
export function controler(h, locaux, besoins, effectifs, presents) {
  const L = new Map(locaux.map(x => [x.nom, x]));
  const parSalle = new Map();
  h.lignes.forEach(l => l.sal.forEach(s => { const k = `${s}|${l.j}`; (parSalle.get(k) || parSalle.set(k, []).get(k)).push(l); }));
  const out = [];
  for (const l of h.lignes) {
    const { b, places } = besoinDe(l, besoins, effectifs, presents);
    for (const s of l.sal) {
      const loc = L.get(s), pb = [];
      if (places != null && loc?.places != null && places > loc.places) pb.push({ code: 'places', texte: `${places} attendus pour ${loc.places} places (${places - loc.places} sans place)` });
      if (places != null && loc && loc.places == null) pb.push({ code: 'inconnu', texte: `${places} attendus ; les places de ${s} ne sont pas connues` });
      const autres = (parSalle.get(`${s}|${l.j}`) || []).filter(x => x.k !== l.k && recouvre(x, l) && communes(x.ws, l.ws));
      if (autres.length) pb.push({ code: 'conflit', texte: `aussi occupée par ${autres.slice(0, 2).map(x => (x.dip || x.mat).split(',')[0]).join(', ')}` });
      if (!l.p) for (const c of inadapte(loc, b)) pb.push({ code: c, texte: c === 'type' ? `demande « ${b.type} », local « ${loc.type} »` : c === 'equipement' ? `demande ${b.equipements}` : c === 'pmr' ? 'demande un accès PMR' : `demande le bâtiment ${b.batiment}` });
      if (pb.length) out.push({ l, salle: s, local: loc, besoin: places, problemes: pb });
    }
  }
  return out;
}

/**
 * La proposition : pour chaque séance d'un cours en défaut (places, conflit, local inadapté), le plus petit local libre qui convient
 * à toutes ses semaines. Les plus grands groupes d'abord ; chaque proposition occupe son local pour les suivantes.
 * Rend { propositions: [{ l, de, vers, raison }], sansSolution: [{ l, raison }] }.
 */
export function proposer(h, locaux, besoins, effectifs, presents, defauts) {
  const actifs = locaux.filter(x => x.actif !== false && x.places != null && x.places > 0);
  const occ = new Map();   // salle|jour → séances
  const poser = (s, l) => { const k = `${s}|${l.j}`; (occ.get(k) || occ.set(k, []).get(k)).push(l); };
  h.lignes.forEach(l => l.sal.forEach(s => poser(s, l)));
  const libre = (s, l) => !(occ.get(`${s}|${l.j}`) || []).some(x => x.k !== l.k && recouvre(x, l) && communes(x.ws, l.ws));
  const aBouger = new Map();
  for (const d of defauts) {
    if (d.l.ri == null || d.l.p) continue;
    if (!d.problemes.some(p => ['places', 'conflit', 'type', 'equipement', 'pmr', 'batiment'].includes(p.code))) continue;
    if (!aBouger.has(d.l.k)) aBouger.set(d.l.k, d);
  }
  const ordre = [...aBouger.values()].sort((a, b) => (b.besoin || 0) - (a.besoin || 0));
  const propositions = [], sansSolution = [];
  for (const d of ordre) {
    const { l } = d;
    const { b, places } = besoinDe(l, besoins, effectifs, presents);
    const de = d.salle, locDe = locaux.find(x => x.nom === de);
    // Un conflit déjà levé par une proposition précédente (l'autre séance a bougé) ne fait plus bouger celle-ci.
    if (d.problemes.every(p => p.code === 'conflit' || p.code === 'inconnu') && libre(de, l)) continue;
    const cands = actifs.filter(x => x.nom !== de && (places == null || x.places >= places) && !inadapte(x, b).length && libre(x.nom, l))
      .sort((x, y) => x.places - y.places || (x.batiment === locDe?.batiment ? -1 : 0) - (y.batiment === locDe?.batiment ? -1 : 0));
    const raison = d.problemes.filter(p => p.code !== 'inconnu').map(p => NATURES[p.code].libelle.toLowerCase()).join(', ');
    if (!cands.length) { sansSolution.push({ l, de, raison: `${raison} — aucun local libre ne convient` }); continue; }
    const vers = cands[0].nom;
    // Ce local est désormais pris par cette séance, et celui qu'elle quitte se libère.
    const ko = occ.get(`${de}|${l.j}`); if (ko) occ.set(`${de}|${l.j}`, ko.filter(x => x.k !== l.k));
    poser(vers, l);
    propositions.push({ l, de, vers, places, placesVers: cands[0].places, raison });
  }
  return { propositions, sansSolution };
}
