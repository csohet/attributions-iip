// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE CONVERTISSEUR DE L'OFFRE MODULAIRE (projet D, groupe de travail du 10 décembre 2026 : « nouvelles microcertifications,
 * ou conversion d'une partie de l'offre existante ? ») — un chiffrage pour éclairer la décision, jamais une décision.
 * Sur la base des dossiers (CPEONS + Lucie), une version par UE (la plus récente), chaque UE est rangée :
 *   exclue      — épreuve intégrée, stage, activités professionnelles de formation (elles n'ont de sens que dans leur section) ;
 *   à regrouper — moins de 2 ECTS : trop courte seule, à associer à une autre UE de sa section ;
 *   convertible — de 2 ECTS au plafond réglé par l'instance (9 par défaut) : une compétence qui peut tenir seule ;
 *   trop longue — au-delà du plafond.
 * Les ECTS viennent du dossier quand il les donne ; sinon ils s'ESTIMENT par l'annexe C du kit : périodes × 50/60 × (1 + coefficient)
 * ÷ 30. Le coefficient se choisit à l'écran. « Archivé » reste une mention de la source : compté à part, jamais retiré.
 */
import db from '../db/index.js';
import { analyseDe } from './motsClesDossiers.js';
import { lireReglages } from './microCircuit.js';

const EXCLUE = /[ée]preuve\s+int[ée]gr[ée]e|\bstage\b|activit[ée]s?\s+professionnelles?\s+de\s+formation/i;
const MINI = 2;
const norm = c => String(c || '').replace(/\s+/g, '').toUpperCase();
const arrondi1 = x => Math.round(x * 10) / 10;

let CACHE = null;
export const viderConvertisseur = () => { CACHE = null; };

function lireBase() {
  const sig = db.prepare(`SELECT COUNT(*) n, MAX(COALESCE(modifie_le, vu_le)) d FROM fwb_dossier`).get();
  const cle = `${sig.n}|${sig.d}`;
  if (CACHE?.cle === cle) return CACHE;
  // Une version par UE : la plus récente (date d'approbation, puis identifiant).
  const ues = new Map();
  for (const d of db.prepare(`SELECT id, code, code_norm, code_base, libelle, per_eleves, date_approbation, archive_source, analyse_json
      FROM fwb_dossier WHERE source = 'cpeons' AND type = 'ue' AND disparu_le IS NULL ORDER BY code_base, date_approbation, id`).all()) {
    let ects = null; try { ects = d.analyse_json ? JSON.parse(d.analyse_json)?.ue?.ects ?? null : null; } catch { /* illisible */ }
    ues.set(d.code_base, { ref: String(d.id), code: d.code, code_norm: d.code_norm, libelle: d.libelle, periodes: d.per_eleves, ects_dossier: Number(ects) || null,
      archive: !!d.archive_source });
  }
  // Les sections de chaque UE (liens relevés sur les fiches de section), avec leur intitulé.
  const libSection = new Map(db.prepare(`SELECT code_norm, libelle FROM fwb_dossier WHERE type = 'section'`).all().map(s => [s.code_norm, s.libelle]));
  const sections = new Map();
  for (const l of db.prepare(`SELECT section_code, ue_code FROM fwb_dossier_lien`).all()) {
    const u = norm(l.ue_code), s = norm(l.section_code);
    if (!sections.has(u)) sections.set(u, new Set());
    sections.get(u).add(s);
  }
  // Les UE de l'IIP : celles que Lucie organise (un code FWB dans le référentiel, toutes années).
  let iip = new Set();
  try { iip = new Set(db.prepare(`SELECT DISTINCT ue_code_fwb c FROM ue WHERE TRIM(COALESCE(ue_code_fwb, '')) <> ''`).all().map(r => norm(r.c).replace(/D\d+$/, ''))); } catch { /* sans référentiel */ }
  CACHE = { cle, ues: [...ues.values()], sections, libSection, iip };
  return CACHE;
}

/** Le chiffrage. `coef` 0,5 · 1 · 1,5 ; `perimetre` 'fwb' (toute la base) ou 'iip' (les UE que l'IIP organise). */
export function convertisseur({ coef = 1, perimetre = 'fwb' } = {}) {
  const c = [0.5, 1, 1.5].includes(Number(coef)) ? Number(coef) : 1;
  const plafond = lireReglages().regles.ects_max?.valeur || 9;
  const B = lireBase();
  const lignes = [];
  for (const u of B.ues) {
    const base = u.code_norm.replace(/D\d+$/, '');
    const deLIIP = B.iip.has(base);
    if (perimetre === 'iip' && !deLIIP) continue;
    const estime = u.ects_dossier == null;
    const ects = estime ? (u.periodes ? arrondi1(u.periodes * 50 / 60 * (1 + c) / 30) : null) : u.ects_dossier;
    const classe = EXCLUE.test(u.libelle || '') ? 'exclue' : ects == null ? 'inconnue' : ects < MINI ? 'a_regrouper' : ects <= plafond ? 'convertible' : 'trop_longue';
    const secs = [...(B.sections.get(u.code_norm) || [])];
    const an = analyseDe(u.code);
    lignes.push({ ref: u.ref, code: u.code, libelle: u.libelle, periodes: u.periodes, ects, ects_estime: estime, classe, archive: u.archive, iip: deLIIP,
      sections: secs.map(s => ({ code: s, libelle: B.libSection.get(s) || s })), metiers: (an?.metiers || []).slice(0, 3).map(m => m.libelle),
      synthese: an?.synthese || '' });
  }
  const compter = l => ({ total: l.length, convertible: l.filter(x => x.classe === 'convertible').length, a_regrouper: l.filter(x => x.classe === 'a_regrouper').length,
    trop_longue: l.filter(x => x.classe === 'trop_longue').length, exclue: l.filter(x => x.classe === 'exclue').length, inconnue: l.filter(x => x.classe === 'inconnue').length });
  // Par section : ce qui pourrait basculer dans chacune (une UE commune à plusieurs sections compte dans chacune).
  const parSection = new Map();
  for (const l of lignes) for (const s of (l.sections.length ? l.sections : [{ code: '—', libelle: 'Sans section relevée (UE non rattachée sur le site du CPEONS)' }])) {
    if (!parSection.has(s.code)) parSection.set(s.code, { code: s.code, libelle: s.libelle, ues: [] });
    parSection.get(s.code).ues.push(l);
  }
  const sections = [...parSection.values()].map(s => ({ code: s.code, libelle: s.libelle, ...compter(s.ues) }))
    .sort((a, b) => (a.code === '—') - (b.code === '—') || b.convertible - a.convertible || b.total - a.total);
  // Les métiers (ESCO) les plus souvent visés par les UE convertibles — quand l'analyse du dossier existe.
  const metiers = new Map();
  for (const l of lignes) if (l.classe === 'convertible') for (const m of l.metiers) metiers.set(m, (metiers.get(m) || 0) + 1);
  const conv = lignes.filter(l => l.classe === 'convertible');
  return {
    parametres: { coef: c, plafond, mini: MINI, perimetre },
    totaux: { ...compter(lignes), archive: lignes.filter(l => l.archive).length, convertible_archive: conv.filter(l => l.archive).length,
      ects_estimes: lignes.filter(l => l.ects_estime).length, analysees: lignes.filter(l => l.metiers.length || l.synthese).length },
    sections,
    metiers: [...metiers].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([libelle, n]) => ({ libelle, n })),
    lignes: lignes.sort((a, b) => (a.classe === b.classe ? (a.libelle || '').localeCompare(b.libelle || '', 'fr') : a.classe.localeCompare(b.classe))),
  };
}
