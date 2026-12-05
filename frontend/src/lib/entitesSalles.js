// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/**
 * POUR QUI ? — LES ENTITÉS ET LES SECTIONS DU CAMPUS (3.5.946, Charles, 3 décembre 2026 : « je dois pouvoir choisir les sections, par
 * section, par entité (Santé, Social, IIP…) » ; tranché : l'IIP et les départements de la HELB, le filtre vaut pour tout le document,
 * le visuel garde les autres activités en gris).
 *
 * Une section se reconnaît à son code dans l'horaire des examens (« KINE », « BIRSG/BSF ») ou à son nom dans l'export Hyperplanning
 * (« Kinésithérapie bloc 1 ») : les deux mènent au même code. Ce qu'aucun motif ne reconnaît garde son propre nom, rangé à l'IIP ou à
 * « HELB · autre » selon l'établissement de la formation : rien ne disparaît du choix. Le rattachement des sections de la HELB à leurs
 * départements est celui de Lucie ; une section mal rangée se corrige ici.
 */
import { etablissementDe, sectionBlocDe } from './statsSalles.js';

export const ENTITES = [
  ['iip', 'Institut (IIP)'], ['sante', 'HELB · Santé'], ['social', 'HELB · Social'], ['comav', 'HELB · COMAV'],
  ['technoeco', 'HELB · Technoéco'], ['helb', 'HELB · autre'],
];

// [code, nom affiché, entité, motif] — l'ordre compte : le premier motif qui répond l'emporte.
const SECTIONS = [
  ['TIM', 'TIM (imagerie médicale)', 'iip', /^TIM\b|imagerie m[ée]dicale/i],
  ['PSYCHOMOT', 'Psychomotricité', 'iip', /psychom/i],
  ['OPTO', 'Optométrie', 'iip', /^OPTO\b|optom|tronc commun opto/i],
  ['ORTHO', 'Orthoptie', 'iip', /^ORTHO\b|orthopt/i],
  ['ATNUP', 'ATNUP (ambulancier)', 'iip', /ATNUP|ambulanc/i],
  ['BIRSG', 'Soins infirmiers', 'sante', /^BIRSG\b|infirmier respons|soins g[ée]n[ée]raux/i],
  ['BSF', 'Sage-femme', 'sante', /^BSF\b|sage.?femme/i],
  ['KINE', 'Kinésithérapie', 'sante', /^KINE\b|kin[ée]si/i],
  ['ERGO', 'Ergothérapie', 'sante', /^ERGO\b|ergoth/i],
  ['PODO', 'Podologie', 'sante', /^PODO\b|podo/i],
  ['HBD', 'Hygiène bucco-dentaire', 'sante', /^HBD\b|bucco/i],
  ['SIAMU', 'SIAMU', 'sante', /SIAMU|soins intensifs/i],
  ['PEDIA', 'Pédiatrie', 'sante', /^PEDIA?\b|^PED\b|p[ée]diatr/i],
  ['ONCO', 'Oncologie', 'sante', /^ONCO\b|oncolog/i],
  ['GERIA', 'Gériatrie', 'sante', /^GERIA\b|g[ée]riatr/i],
  ['MSI', 'Master en sciences infirmières', 'sante', /^MSI\b|sciences infirm/i],
  ['PARA', 'Paramédical (PARA)', 'sante', /^PARA\b|param[ée]dic/i],
  ['AS', 'Assistant social', 'social', /^AS\b|assistant.{0,3}social|service social/i],
  ['ARTHE', 'Art-thérapie', 'social', /^ARTHE\b|art.?th[ée]rap/i],
  ['CDS', 'CDS', 'social', /^CDS\b|[ée]cologie sociale/i],
  ['CREA', 'CREA', 'comav', /^CREA\b|cin[ée]ma/i],
  ['COMAV', 'COMAV', 'comav', /^COMAV\b|audiovis/i],
];
const PAR_CODE = new Map(SECTIONS.map(([c, n, e]) => [c, { code: c, nom: n, entite: e }]));

/** Une section à partir d'un code ou d'un nom ; `etab` (iip / helb) range ce qu'aucun motif ne reconnaît. */
export function sectionDe(texte, etab = 'helb') {
  const t = String(texte || '').trim();
  for (const [c, n, e, m] of SECTIONS) if (m.test(t)) return { code: c, nom: n, entite: e };
  const brut = t.replace(/\?$/, '') || '—';
  return { code: brut, nom: brut, entite: etab === 'iip' ? 'iip' : 'helb' };
}

const IIP_JANV = /^(TIM|PSYCHOM|OPTO|ORTHO|ATNUP)/i;
/** Les sections d'une ligne de l'horaire des examens (« GERIA/ONCO/PED » → trois). */
export function sectionsDeLigne(l) {
  return String(l.section || '').split('/').map(x => x.trim()).filter(Boolean)
    .map(x => sectionDe(x, IIP_JANV.test(x) ? 'iip' : 'helb'));
}
/** La section d'une formation de l'export (Q1, Q2) ; null pour une réservation sans cours ou un groupe seul. */
export function sectionDeFormation(form) {
  const e = etablissementDe(form);
  if (e !== 'iip' && e !== 'helb') return null;
  return sectionDe(sectionBlocDe(form).section, e);
}

/** Les sections présentes dans la simulation (examens de janvier et réservations de l'export), rangées par entité. */
export function sectionsPresentes(D) {
  const m = new Map();
  const add = s => { if (s && !m.has(s.code)) m.set(s.code, s); };
  for (const l of D?.examens?.lignes || []) if (l.nature !== 'aucune') sectionsDeLigne(l).forEach(add);
  for (const liste of Object.values(D?.slots || {})) for (const x of liste) if (!x[4]) add(sectionDeFormation(D.noms[x[2]] || ''));
  const ordre = Object.fromEntries(ENTITES.map(([k], i) => [k, i]));
  return [...m.values()].sort((a, b) => (ordre[a.entite] - ordre[b.entite]) || a.nom.localeCompare(b.nom, 'fr'));
}

/** La garde du filtre : `codes` = les sections retenues (null = tout le campus). */
export function garde(codes) {
  if (!codes) return { ligne: () => true, formation: () => true, tout: true };
  const s = new Set(codes);
  return {
    tout: false,
    ligne: l => sectionsDeLigne(l).some(x => s.has(x.code)),
    formation: form => { const x = sectionDeFormation(form); return !!x && s.has(x.code); },
  };
}
