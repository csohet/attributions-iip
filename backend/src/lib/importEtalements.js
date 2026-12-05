// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES ÉTALEMENTS ACCORDÉS AVEC L'ANCIEN LOGICIEL (3.5.918, Charles, 2 décembre 2026 : « attention, nouvelle info » — le fichier
 * « Étalements 26-27 » du secrétariat ; tranché : un écran d'import, simulation d'abord ; l'acompte est l'échéance 1, à la date du
 * document ; ce qui est déjà payé vient de l'ancien logiciel (total du plan − ce que la liste des impayés dit encore dû) ; Lucie
 * corrige l'évident et signale le reste).
 *
 * Une ligne par étudiant : NOM, Prénom, Matricule, Section, Date du doc, Acompte, puis (Date versement n, Montant n), TOTAL.
 * L'étudiant se retrouve par son matricule. Le plan s'écrit dans les tables de l'étalement (lib/etalement.js) ; son « déjà versé »
 * est posé de sorte que les échéances déjà payées selon l'ancien logiciel se lisent versées, dans l'ordre.
 */
import ExcelJS from 'exceljs';
import db from '../db/index.js';

const arrondi = n => Math.round((Number(n) || 0) * 100) / 100;
const iso = (a, m, j) => {
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? d.toISOString().slice(0, 10) : null;
};

/** Un montant : « 450€ », « 140,80€ », 184 → nombre ; « / » ou vide → null ; deux montants dans une case → douteux. */
export function lireMontant(v) {
  if (v === null || v === undefined) return { valeur: null };
  if (typeof v === 'number') return { valeur: arrondi(v) };
  const t = String(v).trim();
  if (!t || t === '/' || t === '-') return { valeur: null };
  const nombres = t.replace(/€/g, '').match(/\d+(?:[.,]\d+)?/g) || [];
  if (nombres.length !== 1 || /[+]/.test(t)) return { valeur: nombres.length ? arrondi(nombres[0].replace(',', '.')) : null, doute: `« ${t} » : à vérifier` };
  return { valeur: arrondi(nombres[0].replace(',', '.')) };
}

/** Une date : Date, « 2026-11-01 », « 20/12/2026 », « 16-11-26 » → AAAA-MM-JJ ; « ??? » ou impossible → douteux. */
export function lireDate(v) {
  if (v === null || v === undefined || String(v).trim() === '' || String(v).trim() === '/') return { valeur: null };
  if (v instanceof Date) return { valeur: v.toISOString().slice(0, 10) };
  const t = String(v).trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) { const d = iso(+m[1], +m[2], +m[3]); return d ? { valeur: d } : { valeur: null, doute: `« ${t} » : date impossible` }; }
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const a = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const d = iso(a, +m[2], +m[1]);
    return d ? { valeur: d } : { valeur: null, doute: `« ${t} » : date impossible` };
  }
  return { valeur: null, doute: `« ${t} » : date illisible` };
}

/**
 * LES DATES DE L'ANNÉE : une date avant la rentrée (1er août) est une faute de saisie. Le jour et le mois inversés d'abord
 * (« 2026-04-11 » pour le 4 novembre), sinon l'année suivante (« 20/01/2026 » pour janvier 2027). Puis LES VERSEMENTS QUI RECULENT
 * (l'acompte n'entre pas dans cette comparaison : un document est parfois daté après le premier versement) : jour et mois inversés,
 * sinon l'année suivante. Chaque correction est notée ; ce qui ne se corrige pas est signalé.
 */
function remettreEnOrdre(echeances, debut, fin) {
  const note = (e, d) => { e.note = `${e.date.split('-').reverse().join('/')} lu ${d.split('-').reverse().join('/')}`; e.date = d; };
  for (const e of echeances) {
    if (!e.date || e.date >= debut) continue;
    const [a, m, j] = e.date.split('-').map(Number);
    const inverse = j <= 12 ? iso(a, j, m) : null;
    const plusUn = iso(a + 1, m, j);
    if (inverse && inverse >= debut && inverse <= fin) note(e, inverse);
    else if (plusUn && plusUn >= debut && plusUn <= fin) note(e, plusUn);
    else e.doute = e.doute || 'date hors de l’année';
  }
  let avant = null;
  for (const e of echeances.filter(x => x.libelle !== 'acompte')) {
    if (!e.date) continue;
    if (avant && e.date <= avant) {
      const [a, m, j] = e.date.split('-').map(Number);
      const inverse = j <= 12 ? iso(a, j, m) : null;
      const plusUn = iso(a + 1, m, j);
      if (inverse && inverse > avant && inverse <= fin) note(e, inverse);
      else if (plusUn && plusUn > avant && plusUn <= fin) note(e, plusUn);
      else e.doute = e.doute || 'date avant le versement précédent';
    }
    avant = e.date;
  }
}

export async function lireFichierEtalements(buffer, annee = '2026-2027') {
  const a1 = Number(String(annee).slice(0, 4)) || 2026, debut = `${a1}-08-01`, fin = `${a1 + 1}-08-31`;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return { erreur: 'Le classeur est vide.' };
  const val = c => { const v = c?.value; return v && typeof v === 'object' && 'result' in v ? v.result : v && typeof v === 'object' && 'text' in v ? v.text : v; };
  let col = null;
  const lignes = [];
  ws.eachRow(row => {
    const cells = [];
    row.eachCell({ includeEmpty: true }, (c, i) => { cells[i] = val(c); });
    const txt = Array.from(cells, x => (x instanceof Date ? '' : String(x ?? '').trim().toLowerCase()));
    if (!col) {
      if (txt.includes('matricule') && txt.some(x => x.startsWith('acompte'))) {
        const ix = f => txt.findIndex(f);
        col = { nom: ix(x => x === 'nom'), prenom: ix(x => x.startsWith('prénom') || x.startsWith('prenom')), matricule: ix(x => x === 'matricule'),
          section: ix(x => x === 'section'), date_doc: ix(x => x.startsWith('date du doc')), acompte: ix(x => x.startsWith('acompte')),
          total: ix(x => x === 'total'), versements: [] };
        txt.forEach((x, i) => { const m = x.match(/^date versement (\d+)/); if (m) col.versements.push({ date: i, montant: txt.findIndex((y, k) => k > i && y === `montant ${m[1]}`) }); });
      }
      return;
    }
    const matricule = String(cells[col.matricule] ?? '').trim();
    const nom = String(cells[col.nom] ?? '').trim();
    if (!matricule && !nom) return;
    const ech = [];
    const poser = (dv, mv, libelle) => {
      const d = lireDate(dv), m = lireMontant(mv);
      if (d.valeur === null && m.valeur === null && !d.doute && !m.doute) return;
      ech.push({ libelle, date: d.valeur, montant: m.valeur, doute: [d.doute, m.doute].filter(Boolean).join(' · ') || null,
        brut: { date: dv instanceof Date ? dv.toISOString().slice(0, 10) : dv ?? null, montant: mv ?? null } });
    };
    poser(cells[col.date_doc], cells[col.acompte], 'acompte');
    col.versements.forEach((v, k) => poser(cells[v.date], cells[v.montant], `versement ${k + 1}`));
    for (const e of ech) { if (!e.date && !e.doute) e.doute = 'date manquante'; if (e.montant === null && !e.doute) e.doute = 'montant manquant'; }
    remettreEnOrdre(ech, debut, fin);
    const total = lireMontant(cells[col.total]).valeur;
    lignes.push({ nom, prenom: String(cells[col.prenom] ?? '').trim(), matricule, section: String(cells[col.section] ?? '').trim(),
      echeances: ech, total_fichier: total, somme: arrondi(ech.reduce((t, e) => t + (Number(e.montant) || 0), 0)) });
    const l = lignes[lignes.length - 1];
    l.ecart_total = l.total_fichier != null && Math.abs(l.total_fichier - l.somme) > 1 ? arrondi(l.total_fichier - l.somme) : 0;
  });
  if (!col) return { erreur: 'Colonnes « Matricule », « Acompte » et « Date versement » introuvables : est-ce bien le fichier des étalements ?' };
  return { lignes };
}

/** L'étudiant de chaque ligne, par son matricule (de l'année ou d'un parcours antérieur). */
export function rattacher(lignes) {
  const parMat = db.prepare(`SELECT id, nom, prenom FROM etudiant WHERE id_ecampus = ?
    UNION SELECT e.id, e.nom, e.prenom FROM etudiant_matricule m JOIN etudiant e ON e.id = m.etudiant_id WHERE m.id_ecampus = ? LIMIT 2`);
  return lignes.map((l, rang) => {
    let t = []; try { t = parMat.all(l.matricule, l.matricule); } catch { t = []; }
    return { rang, ...l, etudiant_id: t.length === 1 ? t[0].id : null, etudiant: t.length === 1 ? `${String(t[0].nom || '').toUpperCase()} ${t[0].prenom || ''}`.trim() : null,
      introuvable: !t.length };
  });
}

/**
 * Écrit un plan repris. `restantAncien` = ce que l'ancien logiciel dit encore dû (0 si l'étudiant n'est pas dans sa liste),
 * `verse` = ce que Lucie a encodé pour l'année : le « déjà versé » du plan est posé pour que (total − restant) soit lu payé.
 */
export function ecrirePlanRepris({ etudId, annee, echeances, restantAncien, verse, par, fichier }) {
  // Deux échéances le même jour (l'acompte et un premier versement, par ex.) n'en font qu'une.
  const parDate = new Map();
  for (const e of echeances) if (e.date && Number(e.montant) > 0) parDate.set(e.date, arrondi((parDate.get(e.date) || 0) + Number(e.montant)));
  const ech = [...parDate].map(([date, montant]) => ({ date, montant })).sort((a, b) => a.date.localeCompare(b.date));
  if (ech.length < 1) return { erreur: 'aucune échéance lisible' };
  const montant = arrondi(ech.reduce((t, e) => t + e.montant, 0));
  const payeSurPlan = Math.min(montant, Math.max(0, arrondi(montant - (Number(restantAncien) || 0))));
  const dejaVerse = arrondi((Number(verse) || 0) - payeSurPlan);
  let id;
  db.transaction(() => {
    db.prepare(`UPDATE frais_etalement SET annule_le = datetime('now'), annule_par = ?, annule_motif = 'remplacé par le plan repris de l’ancien logiciel'
      WHERE etudiant_id = ? AND annee_scolaire = ? AND annule_le IS NULL`).run(par, etudId, annee);
    id = Number(db.prepare(`INSERT INTO frais_etalement (etudiant_id, annee_scolaire, montant, deja_verse, motif, accorde_par) VALUES (?,?,?,?,?,?)`)
      .run(etudId, annee, montant, dejaVerse, `Repris de l’ancien logiciel${fichier ? ` (${fichier})` : ''}`, par).lastInsertRowid);
    const ins = db.prepare('INSERT INTO frais_echeance (etalement_id, rang, date_echeance, montant) VALUES (?,?,?,?)');
    ech.forEach((e, i) => ins.run(id, i + 1, e.date, e.montant));
  })();
  return { ok: true, id, montant, paye: payeSurPlan };
}
