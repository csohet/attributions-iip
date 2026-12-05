// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE CALENDRIER DES STAGES DANS LE SIMULATEUR DES SALLES (3.5.934, Charles, 3 décembre 2026 : « on doit pouvoir importer les moments de
 * stage qui libèrent les auditoires ; j'ai un tableau Excel » ; tranché : déposé une fois avec la simulation ; une demi-classe en stage
 * = la moitié de l'effectif ; au Q1 l'export Hyperplanning fait foi et le simulateur dit seulement qui est en stage, au Q2 les classes en
 * stage quittent leurs salles dans la projection).
 *
 * Le classeur : une ligne par jour (« Semaine », « Dates de la semaine » 14/09/2026 → 20/09/2026, « Jour » Lundi 14/9, « Période /
 * Congé »), puis une colonne par classe (« Kiné B1 », « TIM B3 », « opto 2 »…). Une case COLORIÉE est un jour de stage ; le blanc, le
 * gris des congés et les couleurs de la légende (examens, délibérations, été) n'en sont pas. Une case qui porte « Groupe n » ne met en
 * stage qu'une partie de la classe : la moitié.
 *
 * Chaque colonne se rapproche d'une formation de l'export (`RAPPROCHEMENT`) ; une colonne sans formation reste lue, et l'écran la nomme.
 */
import ExcelJS from 'exceljs';

/** Classe du calendrier → début du nom de formation de l'export (« … bloc N » ou nom seul). */
const RAPPROCHEMENT = [
  [/^kin[ée]\s*b(\d)/i, 'Kinésithérapie bloc $1'], [/^kin[ée]\s*m(\d)/i, 'MMKINE009901 bloc $1'],
  [/^ergo\s*b(\d)/i, 'Ergothérapie bloc $1'], [/^podo\s*b(\d)/i, 'Podologie bloc $1'], [/^ortho\s*b(\d)/i, 'Orthoptie bloc $1'],
  [/^hbd\s*b(\d)/i, 'Hygiène bucco-dentaire bloc $1'], [/^bsf\s*b(\d)/i, 'Sage-femme bloc $1'], [/^birsg\s*b(\d)/i, 'Soins infirmiers bloc $1'],
  [/^arth/i, 'Spé. art-thérapie'], [/^onco/i, 'Spé. oncologie'], [/^p[ée]dia/i, 'Spé. pédiatrie'], [/^siamu/i, 'Spé. soins intensifs (SIAMU)'],
  [/^s\.?\s*comm/i, 'SCOM'], [/^g[ée]ria/i, 'GERIA'], [/^msi\s*m(\d)/i, 'Master sciences infirmières bloc $1'],
  [/^tim\s*b(\d)/i, 'TIM bloc $1'], [/^psychom\w*\s*b(\d)/i, 'Psychomotricité bloc $1'], [/^opto\w*\s*(\d)/i, 'Optométrie bloc $1'],
];
export function formationDeLaClasse(entete) {
  const h = String(entete || '').replace(/\s+/g, ' ').trim();
  for (const [re, f] of RAPPROCHEMENT) { const m = re.exec(h); if (m) return f.replace('$1', m[1] || ''); }
  return null;
}

const NEUTRES = new Set(['', 'FFFFFFFF', 'FFD9D9D9', 'FFFFE699', 'FFF4B183', 'FFC6E0B4']);   // blanc, gris, examens, délibés, été
const teinte = c => {
  const f = c?.fill?.fgColor; if (!f || c.fill.pattern === 'none') return '';
  if (f.argb) return f.argb.toUpperCase();
  if (f.theme != null) return 't' + f.theme + (f.tint ? ':' + f.tint.toFixed(2) : '');
  return 'x';
};
const estStage = c => { const t = teinte(c); return !!t && !NEUTRES.has(t) && t !== 't0' && !/^t0:-/.test(t); };
const texte = c => { try { return String(c?.text ?? '').trim(); } catch { return ''; } };
const JOURS = { lun: 0, mar: 1, mer: 2, jeu: 3, ven: 4, sam: 5, dim: 6 };
const iso = d => d.toISOString().slice(0, 10);

/** Lit le classeur ; rend { classes: [[entête, formation|null]], semaines: [{ lundi, cours, note }], jours: { date: [[classe, part]] } }. */
export async function lireCalendrierStages(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  for (const ws of wb.worksheets) {
    let ligneTitres = 0, cJour = 0, cDates = 0, cPeriode = 0;
    for (let i = 1; i <= Math.min(10, ws.rowCount) && !ligneTitres; i++) {
      const r = ws.getRow(i);
      for (let k = 1; k <= Math.min(10, r.cellCount); k++) {
        const t = texte(r.getCell(k)).toLowerCase();
        if (t === 'jour') cJour = k;
        else if (t.startsWith('dates')) cDates = k;
        else if (t.startsWith('période') || t.startsWith('periode')) cPeriode = k;
      }
      if (cJour && cDates) ligneTitres = i; else { cJour = cDates = cPeriode = 0; }
    }
    if (!ligneTitres) continue;
    const titres = ws.getRow(ligneTitres);
    const premiere = Math.max(cJour, cDates, cPeriode) + 1;
    const classes = [];
    for (let k = premiere; k <= titres.cellCount; k++) {
      const h = texte(titres.getCell(k)).replace(/\s+/g, ' ');
      if (h) classes.push({ k, h, f: formationDeLaClasse(h) });
    }
    if (!classes.length) continue;
    const jours = {}, semaines = new Map();
    for (let i = ligneTitres + 1; i <= ws.rowCount; i++) {
      const r = ws.getRow(i);
      const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(texte(r.getCell(cDates)));
      const j = JOURS[texte(r.getCell(cJour)).slice(0, 3).toLowerCase()];
      if (!m || j == null) continue;
      const lundi = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
      const cle = iso(lundi);
      const note = cPeriode ? texte(r.getCell(cPeriode)) : '';
      const s = semaines.get(cle) || { lundi: cle, ouvres: 0, notes: new Set() };
      if (j < 5) { if (note) s.notes.add(note); else s.ouvres++; }
      semaines.set(cle, s);
      if (note) continue;   // congé, examens, délibérations : pas de cours à libérer
      const date = iso(new Date(lundi.getTime() + j * 86400e3));
      for (let n = 0; n < classes.length; n++) {
        const c = r.getCell(classes[n].k);
        if (!estStage(c)) continue;
        const part = /groupe\s*\d/i.test(texte(c)) ? 0.5 : 1;
        (jours[date] ??= []).push([n, part]);
      }
    }
    const nJours = Object.values(jours).reduce((a, l) => a + l.length, 0);
    if (!nJours) throw new Error('aucun jour de stage colorié dans le classeur');
    return {
      feuille: ws.name,
      classes: classes.map(c => [c.h, c.f]),
      semaines: [...semaines.values()].sort((a, b) => a.lundi.localeCompare(b.lundi))
        .map(s => ({ lundi: s.lundi, cours: s.ouvres >= 3, note: [...s.notes].join(' · ') })),
      jours,
      nJours,
    };
  }
  throw new Error('aucune feuille avec les colonnes « Dates de la semaine » et « Jour »');
}
