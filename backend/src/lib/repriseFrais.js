// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES FRAIS FACTURÉS PAR L'ANCIEN LOGICIEL (3.5.907, Charles, 2 décembre 2026 : « Lucie a été prévue pour calculer les frais. MAIS
 * cette année, c'est l'ancien logiciel qui a émis les factures. Les montants ne sont pas corrects. Comme ce sont ces montants qui
 * ont été demandés, il faut s'y coller. Tous les étudiants sont en ordre SAUF la liste suivante » ; tranché : la colonne « Champ33 »
 * de l'export des impayés est ce qui reste dû ; un « ZoneDû » négatif est un trop-perçu à rembourser ; un écran de reprise,
 * simulation d'abord).
 *
 * Une année REPRISE ne suit plus le calcul de Lucie pour ce qui reste à payer : ce que l'ancien logiciel a facturé fait foi.
 * L'étudiant de la liste doit son montant, le trop-perçu se rembourse, et tout autre étudiant de l'année est en ordre. Les
 * versements encodés APRÈS la reprise (au guichet, par les extraits de compte, un remboursement négatif) s'en déduisent.
 * Le calcul de Lucie reste affiché à côté, pour mémoire.
 */
import ExcelJS from 'exceljs';
import db from '../db/index.js';

const arrondi = n => Math.round((Number(n) || 0) * 100) / 100;
const norme = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();

export function migrerRepriseFrais(dbx = db) {
  dbx.exec(`
    CREATE TABLE IF NOT EXISTS frais_reprise_annee (
      annee_scolaire TEXT PRIMARY KEY,
      importe_le     TEXT DEFAULT (datetime('now')),
      importe_par    TEXT,
      fichier        TEXT,
      lignes         INTEGER
    );
    CREATE TABLE IF NOT EXISTS frais_reprise (
      etudiant_id    INTEGER NOT NULL,
      annee_scolaire TEXT NOT NULL,
      du             REAL NOT NULL DEFAULT 0,   -- ce que l'ancien logiciel demande encore
      a_rembourser   REAL NOT NULL DEFAULT 0,   -- un trop-perçu selon l'ancien logiciel
      nom_source     TEXT,
      classe_source  TEXT,
      PRIMARY KEY (etudiant_id, annee_scolaire)
    );
  `);
}

/** La reprise de l'année, si elle existe : { importe_le, ... }. */
export function repriseAnnee(annee) {
  try { return db.prepare('SELECT * FROM frais_reprise_annee WHERE annee_scolaire = ?').get(annee) || null; } catch { return null; }
}

/**
 * Pour un étudiant d'une année reprise : ce qui reste dû et ce qui reste à rembourser, versements encodés depuis la reprise
 * déduits. `paiements` = les versements non annulés de l'année (frais_paiement).
 */
export function repriseEtudiant(etudId, annee, paiements) {
  const ra = repriseAnnee(annee);
  if (!ra) return null;
  let r = null;
  try { r = db.prepare('SELECT du, a_rembourser, nom_source, classe_source FROM frais_reprise WHERE etudiant_id = ? AND annee_scolaire = ?').get(etudId, annee); } catch { /* */ }
  const depuis = String(ra.importe_le || '');
  const apres = (paiements || []).filter(p => String(p.cree_le || '') >= depuis);
  const verseApres = arrondi(apres.reduce((t, p) => t + Number(p.montant || 0), 0));
  const du = arrondi(r?.du), rembourser = arrondi(r?.a_rembourser);
  const solde = arrondi(du - rembourser - verseApres);   // positif : dû ; négatif : à rembourser
  return { importe_le: ra.importe_le, dans_la_liste: !!r, du, a_rembourser: rembourser, verse_apres: verseApres,
    restant: Math.max(0, solde), rembourser_reste: Math.max(0, arrondi(-solde)), nom_source: r?.nom_source || null, classe_source: r?.classe_source || null };
}

/** Lit l'export « impayés » de l'ancien logiciel : une ligne par étudiant, colonnes Nom, Texte77 (classe), ZoneDû, Champ33. */
export async function lireExport(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return { erreur: 'Le classeur est vide.' };
  const val = c => { const v = c?.value; return v && typeof v === 'object' && 'result' in v ? v.result : v; };
  let col = null;
  const lignes = [];
  ws.eachRow(row => {
    const cells = [];
    row.eachCell({ includeEmpty: true }, (c, i) => { cells[i] = val(c); });
    const txt = cells.map(x => String(x ?? '').trim());
    // L'en-tête se répète à chaque page de l'export : on le reconnaît, on le saute.
    if (txt.includes('Nom') && txt.some(x => /^zoned/i.test(x))) {
      col = { nom: txt.indexOf('Nom'), classe: txt.indexOf('Texte77'), zone: txt.findIndex(x => /^zoned/i.test(x)), du: txt.indexOf('Champ33') };
      return;
    }
    if (!col || col.du < 0) return;
    const nom = String(cells[col.nom] ?? '').split(/[\r\n]/)[0].trim();
    if (!nom) return;
    const num = x => (x === null || x === undefined || String(x).trim() === '' ? null : Number(String(x).replace(',', '.')));
    const zone = num(cells[col.zone]), du = num(cells[col.du]);
    if (zone === null && du === null) return;
    lignes.push({ nom_source: nom, classe: col.classe >= 0 ? String(cells[col.classe] ?? '').trim() : '',
      du: Math.max(0, arrondi(du ?? 0)), a_rembourser: zone !== null && zone < 0 ? arrondi(-zone) : 0 });
  });
  if (!col) return { erreur: 'Colonnes « Nom », « ZoneDû » et « Champ33 » introuvables : est-ce bien l’export des impayés de l’ancien logiciel ?' };
  return { lignes };
}

/** Rapproche chaque nom de la liste d'un étudiant inscrit pour l'année : NOM (capitales) puis le début du prénom. */
export function rapprocher(lignes, annee) {
  // Les inscrits de l'année d'abord ; à défaut, tout dossier (l'ancien logiciel facture aussi des dossiers sans inscription dans Lucie).
  const tous = db.prepare(`SELECT e.id, e.nom, e.prenom, e.id_ecampus matricule, e.section_rattachement section,
      EXISTS (SELECT 1 FROM etudiant_inscription i WHERE i.etudiant_id = e.id AND i.annee_scolaire = ?) inscrit
    FROM etudiant e`).all(annee).map(e => ({ ...e, n: norme(e.nom), p: norme(e.prenom) }));
  // Rend { c: candidats, sur } : `sur` seulement quand le nom ET le prénom concordent — sinon on propose, on ne choisit pas.
  const chercher = (pool, nomSrc, prenomSrc, entier) => {
    let c = pool.filter(e => e.n === nomSrc && (!prenomSrc || e.p.startsWith(prenomSrc) || prenomSrc.startsWith(e.p.split(' ')[0] || '~')));
    if (c.length) return { c, sur: true };
    if (entier) { c = pool.filter(e => e.p === entier); if (c.length) return { c, sur: true }; }   // « - Jeanne Laetitia Privat »
    c = pool.filter(e => e.n === nomSrc);
    if (!c.length && prenomSrc) c = pool.filter(e => e.p.startsWith(prenomSrc) && (e.n.startsWith(nomSrc.split(' ')[0]) || nomSrc.startsWith(e.n.split(' ')[0])));
    return { c, sur: false };
  };
  return lignes.map((l, rang) => {
    const brut = String(l.nom_source).replace(/^[-\s]+/, '');
    const mots = brut.split(/\s+/);
    // Le nom de famille = les premiers mots en capitales ; le prénom suit (parfois abrégé : « Ana M », « Antoine M, C. »).
    let k = 0; while (k < mots.length - 1 && mots[k] === mots[k].toUpperCase() && /[A-Z]/i.test(mots[k])) k++;
    const nomSrc = norme(mots.slice(0, Math.max(1, k)).join(' ')), prenomSrc = norme(mots.slice(Math.max(1, k)).join(' ')).split(' ')[0] || '';
    const entier = k === 0 ? norme(brut) : '';
    let t = chercher(tous.filter(e => e.inscrit), nomSrc, prenomSrc, entier);
    if (!t.sur) { const t2 = chercher(tous, nomSrc, prenomSrc, entier); if (t2.sur || !t.c.length) t = t2; }
    const cands = t.c;
    return { rang, ...l, candidats: cands.slice(0, 6).map(({ n, p, ...e }) => ({ ...e, inscrit: !!e.inscrit })),
      etudiant_id: t.sur && cands.length === 1 ? cands[0].id : null, a_confirmer: !t.sur && cands.length > 0 };
  });
}

/** Écrit la reprise de l'année (remplace la précédente). `lignes` : { etudiant_id, du, a_rembourser, nom_source, classe }. */
export function ecrireReprise({ annee, lignes, par, fichier }) {
  const garder = (lignes || []).filter(l => Number(l.etudiant_id) > 0);
  const vus = new Set();
  for (const l of garder) { if (vus.has(Number(l.etudiant_id))) return { erreur: `Un même étudiant est rattaché à deux lignes (${l.nom_source}).` }; vus.add(Number(l.etudiant_id)); }
  db.transaction(() => {
    db.prepare('DELETE FROM frais_reprise WHERE annee_scolaire = ?').run(annee);
    const ins = db.prepare('INSERT INTO frais_reprise (etudiant_id, annee_scolaire, du, a_rembourser, nom_source, classe_source) VALUES (?,?,?,?,?,?)');
    for (const l of garder) ins.run(Number(l.etudiant_id), annee, arrondi(Math.max(0, Number(l.du) || 0)), arrondi(Math.max(0, Number(l.a_rembourser) || 0)), l.nom_source || null, l.classe || null);
    db.prepare(`INSERT INTO frais_reprise_annee (annee_scolaire, importe_le, importe_par, fichier, lignes) VALUES (?, datetime('now'), ?, ?, ?)
      ON CONFLICT(annee_scolaire) DO UPDATE SET importe_le = excluded.importe_le, importe_par = excluded.importe_par, fichier = excluded.fichier, lignes = excluded.lignes`)
      .run(annee, par, fichier || null, garder.length);
  })();
  return { ok: true, ecrites: garder.length };
}
