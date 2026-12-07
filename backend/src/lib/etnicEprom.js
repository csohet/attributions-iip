// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'EXPORT D'eProm « FORMATIONS ORGANISABLES », COMPARÉ À LUCIE.
 *
 * eProm exporte (bouton Excel de la liste des formations et organisations) un tableau : numeroAdministratif,
 * libelleFormation, codeFormation, codeInterventionExt, organisation, statutsDocuments. Une ligne de formation,
 * puis une ligne par organisation (« 1 du 07/09/2026 au 29/01/2027 », statut « (O - - - - ) »). Les dernières
 * lignes sont la légende des statuts.
 *
 * Le numéro administratif d'eProm EST le numéro d'UE de Lucie, et le numéro d'organisation est le nôtre :
 * lire l'export remplit les numéros de l'ETNIC (etnic_identifiant) et complète les codes FWB vides du référentiel
 * de l'année. Tout le reste — dates différentes, organisations d'un seul côté, codes qui ne concordent pas — se
 * NOMME et ne s'écrit pas : c'est à la direction de dire lequel des deux a raison.
 */
import db from '../db/index.js';

const LETTRES = {
  org: { E: 'encodée par l’école', P: 'encodée par le PO', O: 'approuvée', N: 'refusée' },
  doc2: { E: 'encodé par l’école', P: 'encodé par le PO', O: 'approuvé', N: 'refusé' },
  doc1d: { E: 'encodé par l’école', P: 'encodé par le PO', O: 'approuvé' },
  doc3: { E: 'encodé' },
};

/** Le statut « (O - - - - ) » en mots : l'organisation, puis les documents 2, 1D et 3. */
export function lireStatut(brut) {
  const l = String(brut || '').replace(/[()]/g, '').trim().split(/\s+/);
  if (!l.length || !l[0]) return null;
  const mot = (cle, c) => (c && c !== '-' ? (LETTRES[cle][c] || c) : null);
  return {
    brut: String(brut).trim(),
    organisation: mot('org', l[0]),
    doc2: mot('doc2', l[1]) || 'non encodé',
    doc1d: mot('doc1d', l[2]) || 'non encodé',
    doc3: mot('doc3', l[3]) || 'non encodé',
  };
}

const norme = t => String(t ?? '').replace(/\s+/g, '').toUpperCase();

/* Deux intitulés désignent-ils la même unité ? eProm abrège (« ACT PROF DE FORMATION », « BACH ») : un mot de trois lettres
   ou plus en vaut un autre quand l'un commence par l'autre. La part des mots de l'intitulé le plus court retrouvés dans
   l'autre ; sous la moitié, les deux ne parlent pas de la même chose. */
const VIDES = new Set(['les', 'des', 'aux', 'une', 'pour', 'dans', 'sur', 'avec', 'par', 'est']);
const mots = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .split(/[^a-z0-9]+/).filter(m => m.length >= 3 && !VIDES.has(m));
export function ressemblance(a, b) {
  const A = mots(a), B = mots(b);
  if (!A.length || !B.length) return 1;
  const [court, long] = A.length <= B.length ? [A, B] : [B, A];
  const retrouves = court.filter(m => long.some(n => n.startsWith(m) || m.startsWith(n))).length;
  return retrouves / court.length;
}
const SEUIL_INTITULE = 0.5;
/* Une unité est douteuse quand son intitulé n'a rien de commun avec celui d'eProm, ou quand l'intitulé d'eProm
   ressemble nettement mieux à celui d'une AUTRE unité de Lucie (deux numéros inversés). Les abréviations d'eProm
   (« FIO DIR-MOD ADM… ») donnent des ressemblances faibles mais jamais nulles, et ne désignent pas une autre unité. */
function douteuse(num, nomLucie, nomEprom, ues) {
  const score = ressemblance(nomLucie, nomEprom);
  if (score >= SEUIL_INTITULE) return null;
  let autre = null;
  for (const [n, u] of ues) {
    if (n === num) continue;
    const s = ressemblance(u.nom, nomEprom);
    if (s >= 0.75 && s > score) { autre = n; break; }
  }
  return score === 0 || autre ? { score, autre } : null;
}
const iso = (j, m, a) => `${a}-${m}-${j}`;

/** Les lignes brutes du classeur (tableau de tableaux) → les formations et leurs organisations. */
export function lireExport(lignes) {
  if (!Array.isArray(lignes) || !lignes.length) throw Object.assign(new Error('Le fichier est vide.'), { status: 400 });
  const entete = (lignes[0] || []).map(c => String(c).trim());
  const col = nom => entete.findIndex(c => c.toLowerCase() === nom.toLowerCase());
  const c = { num: col('numeroAdministratif'), nom: col('libelleFormation'), code: col('codeFormation'),
    org: col('organisation'), statut: col('statutsDocuments') };
  if (c.num < 0 || c.org < 0)
    throw Object.assign(new Error('Ce n’est pas l’export « formations organisables » d’eProm : les colonnes numeroAdministratif et organisation manquent.'), { status: 400 });
  const formations = [];
  const illisibles = [];
  let cur = null;
  for (const l of lignes.slice(1)) {
    const num = String(l[c.num] ?? '').trim();
    if (num) {
      if (!/^\d+$/.test(num)) { cur = null; continue; }   // la légende des statuts, en fin de fichier
      cur = { num: Number(num), nom: String(l[c.nom] ?? '').trim(), code: norme(l[c.code]), organisations: [] };
      formations.push(cur);
    }
    const org = String(l[c.org] ?? '').trim();
    if (!org || !cur) continue;
    const m = org.match(/^(\d+)\s+du\s+(\d\d)\/(\d\d)\/(\d{4})\s+au\s+(\d\d)\/(\d\d)\/(\d{4})/);
    if (!m) { illisibles.push(`UE ${cur.num} : ${org}`); continue; }
    cur.organisations.push({ n: Number(m[1]), debut: iso(m[2], m[3], m[4]), fin: iso(m[5], m[6], m[7]),
      statut: lireStatut(c.statut >= 0 ? l[c.statut] : '') });
  }
  if (!formations.length) throw Object.assign(new Error('Aucune formation lue dans le fichier.'), { status: 400 });
  return { formations, illisibles };
}

/** Une année scolaire « 2026-2027 » couvre du 1er août 2026 au 31 août 2027. */
const dansLAnnee = (annee, d) => {
  const [a] = String(annee).split('-').map(Number);
  return d >= `${a}-08-01` && d <= `${a + 1}-08-31`;
};

/**
 * Compare l'export à Lucie pour une année. Avec `ecrire`, pose les numéros (UE et organisations présentes des
 * deux côtés) et les codes FWB que Lucie n'a pas ; rien d'autre.
 */
export function comparerEprom(lignes, { annee, ecrire = false, par = null, fichier = null } = {}) {
  if (!/^\d{4}-\d{4}$/.test(String(annee || ''))) throw Object.assign(new Error('Année manquante.'), { status: 400 });
  const { formations, illisibles } = lireExport(lignes);

  const ues = new Map(db.prepare(`SELECT ue_num, MAX(ue_nom) nom, MAX(COALESCE(ue_code_fwb, '')) code,
      GROUP_CONCAT(DISTINCT section) sections FROM ue WHERE annee_scolaire = ? GROUP BY ue_num`).all(annee)
    .map(u => [Number(u.ue_num), u]));
  const orgs = new Map(db.prepare(`SELECT ue_num, num_organisation n, section, date_debut, date_fin
      FROM organisation_ue WHERE annee_scolaire = ?`).all(annee).map(o => [`${o.ue_num}#${o.n}`, o]));
  const dejaUE = new Map(db.prepare(`SELECT cle, valeur FROM etnic_identifiant WHERE objet = 'ue' AND annee_scolaire = ''`).all()
    .map(r => [r.cle, r.valeur]));
  const dejaOrg = new Map(db.prepare(`SELECT cle, valeur FROM etnic_identifiant WHERE objet = 'organisation' AND annee_scolaire = ?`).all(annee)
    .map(r => [r.cle, r.valeur]));

  const ecarts = { intitules: [], ue_absentes_lucie: [], ue_absentes_eprom: [], codes: [], dates: [], orgs_absentes_lucie: [], orgs_absentes_eprom: [] };
  const aPoser = { ue: [], organisation: [], codes: [] };
  const organisations = [];
  let organisablesSansOrg = 0;
  const horsAnnee = [];
  const vuesEprom = new Set();

  for (const f of formations) {
    const u = ues.get(f.num);
    if (!u) {
      if (f.organisations.length) ecarts.ue_absentes_lucie.push({ num: f.num, nom: f.nom, code: f.code, organisations: f.organisations });
      else organisablesSansOrg++;
      continue;
    }
    /* Un intitulé qui ne ressemble pas à celui d'eProm : le même numéro ne désigne peut-être pas la même unité.
       Rien ne se pose sur cette UE ; ses organisations ne se comparent pas. */
    const doute = f.nom ? douteuse(f.num, u.nom, f.nom, ues) : null;
    if (doute) {
      ecarts.intitules.push({ num: f.num, lucie: u.nom, eprom: f.nom, code_eprom: f.code, code_lucie: u.code || null, autre: doute.autre,
        organisations: f.organisations.map(o => ({ n: o.n, debut: o.debut, fin: o.fin })) });
      for (const o of f.organisations) vuesEprom.add(`${f.num}#${o.n}`);
      continue;
    }
    if (dejaUE.get(String(f.num)) !== String(f.num)) aPoser.ue.push(f.num);
    const codeLucie = norme(u.code);
    if (f.code && !codeLucie) aPoser.codes.push({ num: f.num, code: f.code });
    else if (f.code && codeLucie !== f.code) ecarts.codes.push({ num: f.num, nom: u.nom, lucie: u.code, eprom: f.code });
    for (const o of f.organisations) {
      const cle = `${f.num}#${o.n}`;
      vuesEprom.add(cle);
      if (!dansLAnnee(annee, o.debut)) horsAnnee.push(cle);
      const lo = orgs.get(cle);
      organisations.push({ cle, ue: f.num, n: o.n, nom: u.nom, section: lo?.section || null, debut: o.debut, fin: o.fin,
        lucie_debut: lo?.date_debut || null, lucie_fin: lo?.date_fin || null, statut: o.statut, dans_lucie: !!lo });
      if (!lo) { ecarts.orgs_absentes_lucie.push({ cle, ue: f.num, n: o.n, nom: u.nom, debut: o.debut, fin: o.fin }); continue; }
      if (dejaOrg.get(cle) !== String(o.n)) aPoser.organisation.push({ cle, n: o.n });
      if (lo.date_debut !== o.debut || lo.date_fin !== o.fin)
        ecarts.dates.push({ cle, ue: f.num, n: o.n, nom: u.nom, section: lo.section, eprom: [o.debut, o.fin], lucie: [lo.date_debut, lo.date_fin] });
    }
  }
  const numsEprom = new Set(formations.map(f => f.num));
  const douteuses = new Set(ecarts.intitules.map(i => i.num));
  for (const [num, u] of ues) if (!numsEprom.has(num)) ecarts.ue_absentes_eprom.push({ num, nom: u.nom, sections: u.sections });
  for (const [cle, o] of orgs) {
    if (vuesEprom.has(cle) || !numsEprom.has(Number(o.ue_num)) || douteuses.has(Number(o.ue_num))) continue;
    ecarts.orgs_absentes_eprom.push({ cle, ue: Number(o.ue_num), n: o.n, nom: ues.get(Number(o.ue_num))?.nom || '',
      section: o.section, debut: o.date_debut, fin: o.date_fin });
  }
  const parCle = (a, b) => (a.ue - b.ue) || (a.n - b.n);
  ecarts.dates.sort(parCle); ecarts.orgs_absentes_eprom.sort(parCle);

  let ecrit = null;
  if (ecrire) {
    const insId = db.prepare(`INSERT INTO etnic_identifiant (objet, cle, annee_scolaire, valeur, maj_par, maj_le) VALUES (?,?,?,?,?,datetime('now'))
      ON CONFLICT(objet, cle, annee_scolaire) DO UPDATE SET valeur = excluded.valeur, maj_par = excluded.maj_par, maj_le = excluded.maj_le`);
    const majCode = db.prepare(`UPDATE ue SET ue_code_fwb = ? WHERE ue_num = ? AND annee_scolaire = ? AND COALESCE(TRIM(ue_code_fwb), '') = ''`);
    const qui = par ? `${par} (export eProm)` : 'export eProm';
    db.transaction(() => {
      for (const n of aPoser.ue) insId.run('ue', String(n), '', String(n), qui);
      for (const o of aPoser.organisation) insId.run('organisation', o.cle, annee, String(o.n), qui);
      for (const c of aPoser.codes) majCode.run(c.code, c.num, annee);
      db.prepare(`INSERT INTO lucie_config (cle, valeur) VALUES ('etnic_eprom_import', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur`)
        .run(JSON.stringify({ le: new Date().toISOString(), par, fichier, annee, formations: formations.length,
          organisations: organisations.length + ecarts.orgs_absentes_lucie.length }));
    })();
    ecrit = { ue: aPoser.ue.length, organisation: aPoser.organisation.length, codes: aPoser.codes.length };
  }

  return {
    annee,
    formations: formations.length,
    organisables_sans_organisation: organisablesSansOrg,
    organisations_eprom: formations.reduce((s, f) => s + f.organisations.length, 0),
    hors_annee: horsAnnee,
    illisibles,
    a_poser: { ue: aPoser.ue.length, organisation: aPoser.organisation.length, codes: aPoser.codes },
    ecarts,
    organisations,
    ecrit,
  };
}

/** Le dernier export déposé (qui, quand, quel fichier). */
export function dernierImport() {
  try { return JSON.parse(db.prepare(`SELECT valeur FROM lucie_config WHERE cle = 'etnic_eprom_import'`).get()?.valeur || 'null'); }
  catch { return null; }
}
