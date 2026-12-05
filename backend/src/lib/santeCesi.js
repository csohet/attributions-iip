// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/**
 * LE PLANNING DU CESI DANS LE SUIVI DE SANTÉ (3.5.949, Charles, 3 décembre 2026 : « Export Planning des examens médicaux » ; tranché :
 * l'importer dans le suivi de santé, simulation d'abord, les noms non retrouvés listés, la HELB et le personnel écartés).
 *
 * Le fichier du CESI : une ligne par rendez-vous — Heure de début, Heure de fin, Nom Complet (« NOM Prénom »), Examen, Médecin,
 * Assistante / Infirmière, Lieu du rendez-vous, Contact ; colonnes reconnues à leur INTITULÉ. Il mêle nos étudiants, ceux de la HELB et
 * du personnel : seuls ceux que Lucie retrouve parmi ses étudiants (nom + premier prénom, accents et casse ignorés, un seul dossier)
 * entrent ; les autres sont nommés et laissés.
 *
 *  - chaque rendez-vous est gardé dans `etudiant_sante_cesi` (examen ou vaccination, passé ou à venir), une fois : la clé est
 *    l'étudiant, le début et l'examen ; un nouvel export met à jour ce qui a bougé ;
 *  - un EXAMEN dont la date est passée devient une VISITE de la fiche (`etudiant_visite_medicale`, organisme CESI, origine « cesi »),
 *    sauf si une visite non retirée existe déjà ce jour-là ; un examen à venir reste un RENDEZ-VOUS, que la fiche montre — le prochain
 *    export le fera visite une fois passé (le CESI peut annuler : Lucie ne devine pas) ;
 *  - une vaccination est notée, jamais comptée comme visite.
 */
import ExcelJS from 'exceljs';
import db from '../db/index.js';
import { migrerSante } from './suiviSante.js';

export function migrerSanteCesi() {
  migrerSante();
  db.exec(`CREATE TABLE IF NOT EXISTS etudiant_sante_cesi (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    etudiant_id INTEGER NOT NULL,
    debut TEXT NOT NULL, fin TEXT,
    examen TEXT NOT NULL, nature TEXT NOT NULL,
    medecin TEXT, assistante TEXT, lieu TEXT,
    importe_le TEXT DEFAULT (datetime('now')), importe_par TEXT,
    UNIQUE (etudiant_id, debut, examen))`);
}

const net = x => String(x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]+/g, ' ').trim();
const texte = v => (v == null ? '' : typeof v === 'object' ? (v.text ?? v.result ?? (v.richText ? v.richText.map(t => t.text).join('') : '')) : String(v)).trim();
const pad = n => String(n).padStart(2, '0');
/** « 08/12/2026 7:30 », une date Excel ou un nombre de série → « 2026-12-08 07:30 ». */
function quand(v) {
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof v === 'number') return quand(new Date(Math.round((v - 25569) * 86400000)));
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(texte(v));
  return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])} ${pad(m[4] || 0)}:${m[5] || '00'}` : null;
}
const natureDe = ex => (/vaccin/i.test(ex) ? 'vaccination' : 'examen');

/** Les étudiants par « NOM|premier prénom » ; une clé portée par deux dossiers est ambiguë. */
function index() {
  const m = new Map();
  for (const e of db.prepare('SELECT id, nom, prenom FROM etudiant').all()) {
    const k = `${net(e.nom)}|${net(e.prenom).split(' ')[0]}`;
    m.set(k, m.has(k) ? 'ambigu' : e.id);
  }
  return m;
}
/** « LE RIGOLEUR Juliette » : on essaie chaque coupure nom / prénom, de la plus courte à la plus longue. */
function retrouver(nomComplet, idx) {
  const mots = net(nomComplet).split(' ').filter(Boolean);
  for (let k = 1; k < mots.length; k++) {
    const r = idx.get(`${mots.slice(0, k).join(' ')}|${mots[k]}`);
    if (r) return r;
  }
  return null;
}

/** Lit le fichier et compare à la base ; avec `ecrire`, écrit. Rend le compte rendu. */
export async function importerPlanningCesi(buffer, { ecrire = false, par = null, aujourdhui = new Date().toISOString().slice(0, 10) } = {}) {
  migrerSanteCesi();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return { erreur: 'Le fichier ne contient aucune feuille.' };
  const tete = (ws.getRow(1).values || []).map(texte).map(net);
  const col = motif => tete.findIndex(h => motif.test(h));
  const C = { debut: col(/HEURE DE DEBUT|DEBUT/), fin: col(/HEURE DE FIN|FIN/), nom: col(/NOM/), examen: col(/EXAMEN/), medecin: col(/MEDECIN/),
    assistante: col(/ASSISTANTE|INFIRMIERE/), lieu: col(/LIEU/) };
  if (C.debut < 0 || C.nom < 0 || C.examen < 0) return { erreur: 'Colonnes attendues : « Heure de début », « Nom Complet », « Examen » (l’export du planning du CESI).' };

  const idx = index();
  const lignes = [], absents = new Map(), ambigus = new Map();
  ws.eachRow((row, i) => {
    if (i === 1) return;
    const v = row.values;
    const nom = texte(v[C.nom]), debut = quand(v[C.debut]), examen = texte(v[C.examen]);
    if (!nom || !debut || !examen) return;
    const id = retrouver(nom, idx);
    if (id === 'ambigu') { ambigus.set(nom, (ambigus.get(nom) || 0) + 1); return; }
    if (!id) { absents.set(nom, (absents.get(nom) || 0) + 1); return; }
    lignes.push({ etudiant_id: id, nom, debut, fin: C.fin >= 0 ? quand(v[C.fin]) : null, examen, nature: natureDe(examen),
      medecin: C.medecin >= 0 ? texte(v[C.medecin]) || null : null, assistante: C.assistante >= 0 ? texte(v[C.assistante]) || null : null,
      lieu: C.lieu >= 0 ? texte(v[C.lieu]) || null : null });
  });

  const dejaRdv = db.prepare('SELECT id FROM etudiant_sante_cesi WHERE etudiant_id = ? AND debut = ? AND examen = ?');
  const dejaVisite = db.prepare('SELECT 1 FROM etudiant_visite_medicale WHERE etudiant_id = ? AND date_examen = ? AND retire_le IS NULL');
  const res = { rendez_vous_nouveaux: 0, rendez_vous_connus: 0, visites: 0, visites_deja: 0, a_venir: 0, vaccinations: 0,
    etudiants: new Set(lignes.map(l => l.etudiant_id)).size, lignes: lignes.length,
    absents: [...absents].map(([nom, n]) => ({ nom, n })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    ambigus: [...ambigus].map(([nom, n]) => ({ nom, n })) };
  const visitesPrevues = new Set();
  const ecritures = [];
  for (const l of lignes) {
    if (dejaRdv.get(l.etudiant_id, l.debut, l.examen)) res.rendez_vous_connus++; else res.rendez_vous_nouveaux++;
    if (l.nature === 'vaccination') { res.vaccinations++; ecritures.push({ l }); continue; }
    const jour = l.debut.slice(0, 10);
    if (jour > aujourdhui) { res.a_venir++; ecritures.push({ l }); continue; }
    const cle = `${l.etudiant_id}|${jour}`;
    if (dejaVisite.get(l.etudiant_id, jour) || visitesPrevues.has(cle)) { res.visites_deja++; ecritures.push({ l }); continue; }
    visitesPrevues.add(cle); res.visites++; ecritures.push({ l, visite: jour });
  }
  if (!ecrire) return { simulation: true, ...res };

  const insRdv = db.prepare(`INSERT INTO etudiant_sante_cesi (etudiant_id, debut, fin, examen, nature, medecin, assistante, lieu, importe_par)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(etudiant_id, debut, examen) DO UPDATE SET fin = excluded.fin, medecin = excluded.medecin,
    assistante = excluded.assistante, lieu = excluded.lieu, importe_le = datetime('now'), importe_par = excluded.importe_par`);
  const insVisite = db.prepare(`INSERT INTO etudiant_visite_medicale (etudiant_id, organisme, date_examen, remarque, origine, cree_par)
    VALUES (?, 'CESI', ?, ?, 'cesi', ?)`);
  db.transaction(() => {
    for (const { l, visite } of ecritures) {
      insRdv.run(l.etudiant_id, l.debut, l.fin, l.examen, l.nature, l.medecin, l.assistante, l.lieu, par);
      if (visite) insVisite.run(l.etudiant_id, visite, `${l.examen} — planning du CESI${l.medecin || l.assistante ? ` (${[l.medecin, l.assistante].filter(Boolean).join(', ')})` : ''}`.slice(0, 1000), par);
    }
  })();
  return { ecrit: true, ...res };
}

/** Les rendez-vous du CESI d'un étudiant, à venir d'abord. */
export function rendezVousCesi(etudId) {
  migrerSanteCesi();
  return db.prepare('SELECT * FROM etudiant_sante_cesi WHERE etudiant_id = ? ORDER BY debut DESC').all(Number(etudId));
}
