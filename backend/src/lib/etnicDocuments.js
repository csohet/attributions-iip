// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * Les documents 2 et 3 d'eProm, lus par les services web de l'ETNIC, comparés à ce que Lucie sait d'une
 * organisation d'UE : les cours et leurs périodes (dossier), les attributions (périodes réelles, enseignants,
 * statut), l'autonomie et les lignes d'encadrement (91 à 99). Les lignes en congé et celles payées par la HELB ne
 * sont pas dans eProm et restent hors du compte. Rien ne s'écrit, ni dans Lucie ni dans eProm.
 */
import db from '../db/index.js';
import { lireDocument } from './etnicWs.js';
import { ressemblance } from './etnicEprom.js';
import { traduire } from './etnic.js';

const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const chiffres = s => String(s || '').replace(/\D/g, '');
const egal = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.01;
const EPT = ['91', '92', '93', '94', '95', '96', '97', '98', '99'];

/** Les organisations d'UE de l'année, pour la liste de l'écran. */
export function organisationsAnnee(annee) {
  return db.prepare(`SELECT o.ue_num AS ue, COALESCE(NULLIF(o.num_organisation,0),1) AS org, o.section, o.date_debut, o.date_fin,
      COALESCE((SELECT u.ue_nom FROM ue u WHERE u.ue_num = o.ue_num AND u.annee_scolaire = o.annee_scolaire AND u.section = o.section LIMIT 1),
               (SELECT u.ue_nom FROM ue u WHERE u.ue_num = o.ue_num AND u.annee_scolaire = o.annee_scolaire LIMIT 1)) AS nom
    FROM organisation_ue o WHERE o.annee_scolaire = ?
    ORDER BY o.section, o.ue_num, org`).all(annee);
}

/** Ce que Lucie sait d'une organisation : activités (cours, autonomie, encadrement) et enseignants. */
export function coteLucie(annee, ue, org) {
  const o = db.prepare(`SELECT section FROM organisation_ue WHERE annee_scolaire = ? AND ue_num = ?
      AND COALESCE(NULLIF(num_organisation,0),1) = ?`).get(annee, ue, org);
  const section = o?.section || db.prepare('SELECT section FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(ue, annee)?.section || null;
  const cours = db.prepare(`SELECT cours_code, cours_nom, ct_pp, cours_per, ue_autonomie FROM cours
      WHERE ue_num = ? AND annee_scolaire = ? AND section = ? AND (ct_pp IS NULL OR ct_pp != 'Z') ORDER BY cours_code`)
    .all(ue, annee, section);
  const attrs = db.prepare(`SELECT a.code_cours, a.coordination_encadrement AS ept, a.periodes_attribuees AS periodes,
        a.autonomie_attribuee AS autonomie, a.professeur_id, p.nom, p.prenom, p.matricule, p.statut_ea12
      FROM attribution a LEFT JOIN professeur p ON p.id = a.professeur_id
      WHERE a.ue_num = ? AND a.annee_scolaire = ? AND COALESCE(NULLIF(a.num_organisation,0),1) = ?
        AND (a.type_cours IS NULL OR a.type_cours != 'Z')
        AND COALESCE(a.en_conge, 0) = 0 AND COALESCE(a.contrat_mdp, '') <> 'HELB'`).all(ue, annee, org);

  const ensDe = lignes => {
    const parProf = new Map();
    for (const a of lignes) {
      if (!a.professeur_id) continue;
      const e = parProf.get(a.professeur_id) || { matricule: chiffres(a.matricule) || null, nom: a.nom, prenom: a.prenom,
        statut: a.statut_ea12 ? (traduire('statut_enseignant', a.statut_ea12) || a.statut_ea12) : null, periodes: 0 };
      e.periodes += Number(a.periodes) || 0;
      parProf.set(a.professeur_id, e);
    }
    return [...parProf.values()];
  };

  const activites = cours.map((c, i) => {
    const lignes = attrs.filter(a => a.code_cours === c.cours_code && !EPT.includes(String(a.ept || '')));
    return { cle: c.cours_code, num: i + 1, nom: c.cours_nom, categorie: c.ct_pp, prevu: Number(c.cours_per) || 0,
      reel: lignes.reduce((s, a) => s + (Number(a.periodes) || 0), 0), enseignants: ensDe(lignes) };
  });
  const autPrevu = cours.find(c => Number(c.ue_autonomie) > 0)?.ue_autonomie || 0;
  const autReel = attrs.reduce((s, a) => s + (Number(a.autonomie) || 0), 0);
  if (autPrevu || autReel) activites.push({ cle: 'auto', nom: 'Autonomie', categorie: 'Auto', prevu: Number(autPrevu) || 0, reel: autReel, enseignants: [] });
  for (const code of EPT) {
    const lignes = attrs.filter(a => String(a.ept || '') === code);
    if (!lignes.length) continue;
    activites.push({ cle: `ept${code}`, num: Number(code), nom: `Encadrement ${code}`, categorie: null, prevu: null,
      reel: lignes.reduce((s, a) => s + (Number(a.periodes) || 0), 0), enseignants: ensDe(lignes) });
  }
  return { section, activites };
}

/** Associer chaque activité d'eProm à celle de Lucie : encadrement et autonomie par leur nature, les cours par leur
    intitulé, et à défaut par leur rang. */
function apparier(eprom, lucie) {
  const libres = new Set(lucie.map((_, i) => i));
  const paires = [];
  const prendre = (e, i) => { libres.delete(i); paires.push({ e, l: lucie[i] }); };
  for (const e of eprom) {
    let i = -1;
    if (e.num >= 91) i = lucie.findIndex((l, k) => libres.has(k) && l.cle === `ept${e.num}`);
    else if (e.categorie === 'Auto') i = lucie.findIndex((l, k) => libres.has(k) && l.cle === 'auto');
    else {
      let mieux = 0.5;
      lucie.forEach((l, k) => {
        if (!libres.has(k) || l.cle === 'auto' || String(l.cle).startsWith('ept')) return;
        const s = ressemblance(l.nom, e.nom);
        if (s > mieux) { mieux = s; i = k; }
      });
      if (i < 0) i = lucie.findIndex((l, k) => libres.has(k) && l.num === e.num && !String(l.cle).startsWith('ept') && l.cle !== 'auto');
    }
    if (i >= 0) prendre(e, i); else paires.push({ e, l: null });
  }
  for (const i of libres) paires.push({ e: null, l: lucie[i] });
  return paires;
}

function comparerEnseignants(eprom = [], lucie = []) {
  const reste = [...lucie];
  const lignes = [];
  for (const e of eprom) {
    let k = reste.findIndex(l => l.matricule && chiffres(e.matricule) === l.matricule);
    if (k < 0) k = reste.findIndex(l => sansAccent(`${l.nom} ${l.prenom}`) === sansAccent(`${e.nom} ${e.prenom}`));
    const l = k >= 0 ? reste.splice(k, 1)[0] : null;
    const ecarts = [];
    if (!l) ecarts.push('absent_lucie');
    else {
      if (!egal(e.periodes, l.periodes)) ecarts.push('periodes');
      if (l.statut && e.statut && l.statut !== e.statut) ecarts.push('statut');
      if (!l.matricule) ecarts.push('matricule_lucie');
    }
    lignes.push({ nom: `${String(e.nom || '').toUpperCase()} ${e.prenom || ''}`.trim(), matricule: chiffres(e.matricule) || null,
      eprom: { periodes: e.periodes, statut: e.statut, dispo: e.dispo }, lucie: l ? { periodes: l.periodes, statut: l.statut } : null, ecarts });
  }
  for (const l of reste)
    lignes.push({ nom: `${String(l.nom || '').toUpperCase()} ${l.prenom || ''}`.trim(), matricule: l.matricule, eprom: null,
      lucie: { periodes: l.periodes, statut: l.statut }, ecarts: ['absent_eprom'] });
  return lignes;
}

/** Comparer une organisation : lit les documents 2 et 3 dans eProm, puis les rapproche de Lucie. */
export async function comparerDocuments({ annee, ue, org }) {
  ue = Number(ue); org = Number(org) || 1;
  const [d2, d3] = await Promise.all([lireDocument(2, { annee, ue, org }), lireDocument(3, { annee, ue, org })]);
  const lucie = coteLucie(annee, ue, org);
  const messages = [...d2.messages, ...d3.messages];
  if (!d2.trouve && !d3.trouve) return { annee, ue, org, section: lucie.section, trouve: false, messages, activites: [], nb_ecarts: 0 };

  // Le document 3 porte les enseignants ; le document 2, les périodes réelles par année civile et l'approbation.
  const parNum = new Map((d3.activites || []).map(a => [a.num, a]));
  const eprom = (d2.trouve ? d2.activites : d3.activites).map(a => ({ ...a, enseignants: parNum.get(a.num)?.enseignants || [] }));
  for (const a of d3.activites || []) if (!eprom.some(x => x.num === a.num)) eprom.push(a);

  let nb = 0;
  const activites = apparier(eprom, lucie.activites).map(({ e, l }) => {
    const ecarts = [];
    if (!e) ecarts.push('absent_eprom');
    else if (!l) { if ((e.reel || 0) > 0 || (e.enseignants || []).length) ecarts.push('absent_lucie'); }
    else {
      if (l.prevu != null && e.periodes != null && !egal(e.periodes, l.prevu) && !egal(e.prevu, l.prevu)) ecarts.push('prevu');
      if (!egal(e.reel, l.reel)) ecarts.push('reel');
      if (l.nom && e.nom && e.num < 91 && e.categorie !== 'Auto' && ressemblance(l.nom, e.nom) < 0.5) ecarts.push('intitule');
    }
    const enseignants = comparerEnseignants(e?.enseignants, l?.enseignants);
    nb += ecarts.length + enseignants.filter(x => x.ecarts.some(k => k !== 'matricule_lucie')).length;
    return {
      num: e?.num ?? l?.num ?? null, categorie: e?.categorie || null,
      nom_eprom: e?.nom || null, nom_lucie: l?.nom || null,
      prevu_eprom: e ? (e.periodes ?? e.prevu) : null, prevu_lucie: l?.prevu ?? null,
      reel_eprom: e?.reel ?? null, reel_lucie: l?.reel ?? null,
      ecarts, enseignants,
    };
  });
  return {
    annee, ue, org, section: lucie.section, trouve: true, messages,
    approuve: d2.trouve ? d2.approuve : null, maj_le: d2.maj_le || null,
    activites, nb_ecarts: nb,
  };
}
