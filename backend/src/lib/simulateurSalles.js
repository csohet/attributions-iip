// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE SIMULATEUR DES SALLES DU CAMPUS.
 *
 * On dépose l'export Hyperplanning des locaux (une ligne par cours et par créneau, sur plusieurs semaines) et, si on l'a, le
 * fichier des inscrits par UE de la HELB. Lucie en fait, pour chaque semaine, jour et bloc, la liste des cours des salles de cours
 * avec leur effectif ; l'écran (`components/SimulateurSalles.jsx`) déplace et échange les cours, et propose une répartition.
 *
 * Les règles, établies sur le premier quadrimestre 2026-2027 (note « L'occupation des locaux d'Erasme ») :
 *  - Une ligne qui couvre plusieurs semaines et cite plusieurs salles ne réserve pas ces salles en même temps : le cours change
 *    de salle d'une semaine à l'autre. On lui donne, semaine par semaine, une des salles citées qui est libre.
 *  - Effectifs de l'IIP (Lucie) : inscrits de l'UE, ou du groupe quand la répartition existe ; dispensés du cours retirés
 *    (valorisation complète de l'UE, valorisation par cours, report de notes d'office).
 *  - Effectifs de la HELB (fichier) : inscrits de l'UE (« Nb Total sans D et R »), jamais additionnés entre deux séquences
 *    de formation d'une même UE ; un cours donné en groupes partage ses inscrits entre eux.
 *  - Ce sont des inscrits ; l'écran les réduit par un taux de présents.
 */
import { retouchesJanvier } from './retouchesJanvier.js';
import { bancsExamens, surveillancesPosees, modelesExamens } from './surveillancesJanvier.js';
import { appliquerDeplacements, deplacementsDe, ecoleDe, canoniserNoms, personnesExamens } from './horaireSurMesure.js';
import { changementsActifs, appliquerChangements } from './horaireCampus.js';
import { appliquerComposition } from './configExamens.js';
import { placesConnues, effectifsPoses, cleCours } from './locauxCampus.js';
import ExcelJS from 'exceljs';
import crypto from 'crypto';
import db from '../db/index.js';
import { migrerAccesPersonnels, accesDuJeton, appareilReconnu, cookieDe } from './accesPersonnelSalles.js';

const essai = (f, d) => { try { return f(); } catch { return d; } };

export function migrerSimulateurSalles() {
  migrerAccesPersonnels();
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_simulation (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nom TEXT NOT NULL,
      annee_scolaire TEXT,
      resume TEXT,
      donnees TEXT NOT NULL,
      cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS salles_lien (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      simulation_id INTEGER NOT NULL REFERENCES salles_simulation(id) ON DELETE CASCADE,
      empreinte TEXT NOT NULL UNIQUE,
      cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')),
      revoque_le TEXT, dernier_acces TEXT, acces INTEGER NOT NULL DEFAULT 0);
  `);
  // ON NE DÉPOSE QU'UNE FOIS : Lucie garde les
  // deux fichiers et recompose seule quand le calcul change (`MOTEUR`) ou que les effectifs ont plus d'un jour.
  const cols = db.prepare('PRAGMA table_info(salles_simulation)').all().map(c => c.name);
  for (const [c, t] of [['fichier_export', 'BLOB'], ['fichier_helb', 'BLOB'], ['fichier_stages', 'BLOB'], ['stages', 'TEXT'], ['fichier_examens', 'BLOB'], ['examens', 'TEXT'], ['moteur', 'INTEGER'], ['compose_le', 'TEXT']])
    if (!cols.includes(c)) db.exec(`ALTER TABLE salles_simulation ADD COLUMN ${c} ${t}`);
  if (!db.prepare('PRAGMA table_info(salles_lien)').all().some(c => c.name === 'code_empreinte')) db.exec('ALTER TABLE salles_lien ADD COLUMN code_empreinte TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS salles_essai (id INTEGER PRIMARY KEY AUTOINCREMENT, lien_id INTEGER NOT NULL, ip TEXT, le TEXT DEFAULT (datetime('now')))`);
}

/** La version du calcul : à augmenter quand une règle change, pour que les simulations gardées se recomposent seules. */
export const MOTEUR = 6;   // 6 : la plage du soir va jusqu'à 21 h 30 ; chaque réservation dit ses minutes dans la plage
//            5 : chaque réservation garde le rang de sa ligne d'export (`ri`), pour le fichier rendu à Hyperplanning

/** Recompose une simulation gardée si le calcul a changé ou si elle a plus d'un jour ; rend la ligne à jour. */
export async function simulationAJour(id) {
  const s = db.prepare('SELECT * FROM salles_simulation WHERE id = ?').get(id);
  if (!s || !s.fichier_export) return s;
  const vieille = !s.compose_le || Date.now() - Date.parse(s.compose_le.replace(' ', 'T') + 'Z') > 86400e3;
  if (s.moteur === MOTEUR && !vieille) return s;
  try {
    const { resume, donnees } = await composerSimulation({ exportBuf: s.fichier_export, helbBuf: s.fichier_helb || null, annee: s.annee_scolaire, changements: changementsActifs(id) });
    db.prepare("UPDATE salles_simulation SET resume = ?, donnees = ?, moteur = ?, compose_le = datetime('now') WHERE id = ?")
      .run(JSON.stringify(resume), JSON.stringify(donnees), MOTEUR, id);
    // La session de janvier suit les effectifs du jour.
    if (s.fichier_examens) db.prepare('UPDATE salles_simulation SET examens = ? WHERE id = ?')
      .run(JSON.stringify(await composerExamens(s.fichier_examens, { helbBuf: s.fichier_helb, annee: s.annee_scolaire })), id);
  } catch (e) { console.error('[simulateur des salles] recomposition :', e.message); }
  return db.prepare('SELECT * FROM salles_simulation WHERE id = ?').get(id);
}

/** Les données à servir : la composition, et le calendrier des stages s'il a été déposé. */
export function donneesServies(s) {
  const d = JSON.parse(s.donnees);
  if (s.stages) { try { d.stages = JSON.parse(s.stages); } catch { /* illisible : sans stages */ } }
  if (s.examens) {
    try {
      d.examens = JSON.parse(s.examens);
      // L'HORAIRE SUR MESURE : un déplacement accepté par son école change le jour et l'heure de l'examen ; chaque ligne dit son école.
      try { appliquerComposition(s.id, d.examens); } catch { /* table pas encore là */ }
      try { appliquerDeplacements(s.id, d.examens.lignes); d.examens.deplacements = deplacementsDe(s.id); } catch { /* table pas encore là */ }
      for (const l of d.examens.lignes) l.ecole = ecoleDe(l);
      // Les retouches et la validation : ce que l'IIP a fixé, lu aussi par le lien de la HELB.
      const r = retouchesJanvier(s.id);
      d.examens.retouches = Object.fromEntries(Object.entries(r.retouches).map(([k, v]) => [k, v]));
      d.examens.statut = r.statut; d.examens.valide_par = r.valide_par || null; d.examens.valide_le = r.valide_le || null;
      // LES AUDITOIRES DU REGISTRE (1.3 Les salles) : leurs damiers gardent des rangs libres pour passer (Charles, 17/12/2026).
      try { const l = db.prepare("SELECT nom, type FROM campus_local WHERE COALESCE(actif, 1) = 1").all();
        d.examens.auditoires = l.filter(x => x.type === 'auditoire').map(x => x.nom); d.examens.locaux_connus = l.filter(x => x.type).map(x => x.nom); } catch { /* registre absent */ }
      try { d.examens.bancs = bancsExamens(); d.examens.surveillances = surveillancesPosees(s.id); d.examens.modeles = modelesExamens(); } catch { /* tables pas encore là */ }
      // LES NOMS RÉUNIS : une personne écrite de plusieurs façons n'en fait plus qu'une, partout.
      try { canoniserNoms(d.examens); const p = personnesExamens(); d.examens.alias = p.alias; d.examens.personnes = p.personnes; } catch { /* tables pas encore là */ }
    } catch { /* illisible : sans la session de janvier */ }
  }
  return d;
}

/* ─── Le lien secret (même mécanique que « Mon horaire dans mon agenda ») : la base ne garde que l'empreinte. ─── */
const empreinte = j => crypto.createHash('sha256').update(String(j)).digest('hex');
/* LE CODE D'ACCÈS. Facultatif, choisi à la création du lien. La base n'en garde que l'empreinte (scrypt salé) ; les essais se comptent par
   lien et par adresse : 8 ratés en 15 minutes ferment la porte un quart d'heure. Le code se compare sans espaces ni points ni
   barres, en minuscules : « 1/9/1995 », « 01.09.1995 » et « 1 9 1995 » ne font qu'un si on l'a écrit ainsi. */
const normCode = c => String(c || '').toLowerCase().replace(/[\s./\-_]/g, '');
const empreinteCode = (code, sel = crypto.randomBytes(16).toString('hex')) => `${sel}:${crypto.scryptSync(normCode(code), sel, 32).toString('hex')}`;
const codeJuste = (code, stocke) => {
  const [sel, h] = String(stocke || '').split(':'); if (!sel || !h) return false;
  const x = crypto.scryptSync(normCode(code), sel, 32);
  return x.length === Buffer.from(h, 'hex').length && crypto.timingSafeEqual(x, Buffer.from(h, 'hex'));
};
/** Deux liens par simulation : « lecture » (la HELB) et « ecriture » (l'ASBL, toujours avec un code). Un nouveau coupe l'ancien du même droit. */
export function nouveauLienSalles(simId, qui, code = '', droit = 'lecture') {
  const jeton = crypto.randomBytes(24).toString('base64url');
  db.transaction(() => {
    db.prepare("UPDATE salles_lien SET revoque_le = datetime('now') WHERE simulation_id = ? AND revoque_le IS NULL AND droit = ?").run(simId, droit);
    db.prepare('INSERT INTO salles_lien (simulation_id, empreinte, cree_par, code_empreinte, droit) VALUES (?,?,?,?,?)')
      .run(simId, empreinte(jeton), qui, normCode(code) ? empreinteCode(code) : null, droit);
  })();
  return jeton;
}
/** Sans droit : coupe les deux liens (simulation retirée). */
export function revoquerLienSalles(simId, droit = null) {
  return db.prepare(`UPDATE salles_lien SET revoque_le = datetime('now') WHERE simulation_id = ? AND revoque_le IS NULL${droit ? ' AND droit = ?' : ''}`).run(...(droit ? [simId, droit] : [simId])).changes;
}
export function lienActifSalles(simId, droit = 'lecture') {
  const l = db.prepare('SELECT cree_le, cree_par, dernier_acces, acces, code_empreinte FROM salles_lien WHERE simulation_id = ? AND revoque_le IS NULL AND droit = ?').get(simId, droit);
  if (!l) return null;
  const { code_empreinte, ...x } = l; return { ...x, code: !!code_empreinte };
}
/** La porte publique : `{ simulation }`, ou `{ refus: 'inconnu' | 'code' | 'code_faux' | 'trop' }`. */
export function simulationDuJeton(jeton, { code = '', ip = '', req = null } = {}) {
  if (!jeton || String(jeton).length < 20) return { refus: 'inconnu' };
  const l = db.prepare('SELECT * FROM salles_lien WHERE empreinte = ? AND revoque_le IS NULL').get(empreinte(jeton));
  if (!l) {
    // L'ACCÈS PERSONNEL (lib/accesPersonnelSalles.js) : tout le module, sans valider ; l'appareil doit être reconnu (code reçu par courriel).
    const a = accesDuJeton(jeton);
    if (!a) return { refus: 'inconnu' };
    if (!req || !appareilReconnu(a, cookieDe(req, a.id))) return { refus: 'appareil', acces: a };
    return { simulation: db.prepare('SELECT id FROM salles_simulation WHERE id = ?').get(a.simulation_id) || null, droit: 'complet', personnel: { id: a.id, nom: a.nom } };
  }
  if (l.code_empreinte) {
    const rates = db.prepare("SELECT COUNT(*) n FROM salles_essai WHERE lien_id = ? AND ip = ? AND le > datetime('now', '-15 minutes')").get(l.id, ip).n;
    if (rates >= 8) return { refus: 'trop' };
    if (!normCode(code)) return { refus: 'code' };
    if (!codeJuste(code, l.code_empreinte)) { db.prepare('INSERT INTO salles_essai (lien_id, ip) VALUES (?,?)').run(l.id, ip); return { refus: 'code_faux' }; }
  }
  db.prepare("UPDATE salles_lien SET dernier_acces = datetime('now'), acces = acces + 1 WHERE id = ?").run(l.id);
  return { simulation: db.prepare('SELECT id FROM salles_simulation WHERE id = ?').get(l.simulation_id) || null, droit: l.droit || 'lecture' };
}

/* ─── Lecture de l'export Hyperplanning ─── */
const texte = v => {
  if (v == null) return '';
  if (typeof v === 'object' && v.richText) return v.richText.map(t => t.text).join('');
  if (typeof v === 'object' && 'result' in v) return String(v.result ?? '');
  return String(v);
};
const minutes = v => {
  if (v instanceof Date) return v.getUTCHours() * 60 + v.getUTCMinutes();
  if (typeof v === 'number') return Math.round((v % 1) * 1440);
  const m = /^(\d{1,2})[:h](\d{2})/.exec(String(v || '').trim());
  return m ? +m[1] * 60 + +m[2] : null;
};
const COLS = { debut: /^DDEBUT$/i, periode: /^PERIODE$/i, jour: /^JOUR$/i, h1: /^HDEBUT$/i, h2: /^HFIN$/i, mat: /^LIBELLE_MAT/i, dip: /^NOM_DIP/i, sal: /^NOM_SAL/i };

export async function lireExport(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('le classeur est vide');
  const ent = {};
  ws.getRow(1).eachCell((c, i) => { const t = texte(c.value).trim(); for (const [k, re] of Object.entries(COLS)) if (re.test(t)) ent[k] = i; });
  const manque = ['periode', 'jour', 'h1', 'h2', 'mat', 'dip', 'sal'].filter(k => !ent[k]);
  if (manque.length && ws.rowCount && wb.worksheets.some(f => /donn/i.test(f.name))) throw new Error('ce fichier ressemble à celui des inscrits de la HELB : déposez-le dans le dernier champ, et l’export des locaux dans celui-ci');
  if (manque.length) throw new Error(`colonnes absentes : ${manque.join(', ')} (export « Locaux » d’Hyperplanning attendu : PERIODE, JOUR, HDEBUT, HFIN, LIBELLE_MAT, NOM_DIP, NOM_SAL)`);
  const rows = [];
  ws.eachRow((r, i) => {
    if (i === 1) return;
    const v = k => r.getCell(ent[k]).value;
    const d = ent.debut ? v('debut') : null;
    rows.push({ debut: d instanceof Date ? d : null, per: texte(v('periode')), jour: texte(v('jour')).trim().toLowerCase(),
      h1: minutes(v('h1')), h2: minutes(v('h2')), mat: texte(v('mat')).trim(), dip: texte(v('dip')).trim(), sal: texte(v('sal')) });
  });
  return rows;
}

const JOURS = { lundi: 0, mardi: 1, mercredi: 2, jeudi: 3, vendredi: 4, samedi: 5, dimanche: 6 };
const semainesDe = p => { const o = []; String(p).replace(/[[\]]/g, '').split(',').forEach(t => { if (!t.trim()) return; const m = t.split('..').map(Number); for (let w = m[0]; w <= (m[1] || m[0]); w++) if (Number.isFinite(w)) o.push(w); }); return o; };
// L'auditoire Wybran de l'hôpital reste : il est au bâtiment Tc, sur le plan. Les autres lieux hors campus sortent.
export const physiques = s => s.split(',').map(x => x.trim()).filter(x => x && !x.startsWith('<') && (/Wybran/i.test(x) || !/ULB|Hôpital/i.test(x)));
export const salleDeCours = s => !/Hôpital/i.test(s) && /Auditoire|Classe|^R\d/.test(s);
export const sansCours = m => /Matière à préciser|Réservation|^\.+$|Réunion/i.test(m);

/** Les occurrences : une par salle, semaine, jour et horaire. Les cours qui changent de salle reçoivent une salle libre parmi celles citées. */
export function occurrences(rows) {
  // Les lignes de l'export, ou les morceaux d'`appliquerChangements` (qui gardent leur ligne d'origine et leurs semaines).
  const R = rows.map((r, i) => ({ ...r, ri: 'ri' in r ? r.ri : i })).filter(r => r.jour in JOURS && r.h1 != null && r.h2 != null)
    .map(r => ({ ...r, sal: physiques(r.sal), ws: r.ws || semainesDe(r.per) })).filter(r => r.sal.length && r.ws.length);
  const occ = [], idx = {};
  const add = o => { occ.push(o); (idx[o.s + '|' + o.w + '|' + o.j] ??= []).push(o); };
  const pris = (s, w, j, a, b) => (idx[s + '|' + w + '|' + j] || []).some(o => o.h1 < b && o.h2 > a);
  R.filter(r => r.sal.length === 1 || r.ws.length === 1).forEach(r => r.sal.forEach(s => r.ws.forEach(w =>
    add({ s, w, j: JOURS[r.jour], h1: r.h1, h2: r.h2, mat: r.mat, dip: r.dip, nsal: r.sal.length, change: false, ri: r.ri, ponctuelle: !!r.ponctuelle }))));
  R.filter(r => r.sal.length > 1 && r.ws.length > 1).sort((a, b) => a.sal.length - b.sal.length).forEach(r => {
    const j = JOURS[r.jour];
    r.ws.forEach((w, k) => {
      const libres = r.sal.filter(s => !pris(s, w, j, r.h1, r.h2));
      const s = libres.length ? libres[k % libres.length] : r.sal[k % r.sal.length];
      add({ s, w, j, h1: r.h1, h2: r.h2, mat: r.mat, dip: r.dip, nsal: 1, change: true, ri: r.ri });
    });
  });
  // Le lundi de chaque semaine, lu sur les lignes d'une seule date.
  const lundis = {};
  R.filter(r => r.ws.length === 1 && r.debut).forEach(r => {
    const d = new Date(r.debut); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    lundis[r.ws[0]] ??= d.toISOString().slice(0, 10);
  });
  // Les semaines de cours : celles qui portent au moins le quart des heures de la semaine la plus chargée. Un congé n'en porte
  // presque pas (74 h à la Toussaint pour 1 593 au plus fort), ni les quelques réservations de l'été ou du quadrimestre suivant.
  const h = {}; occ.forEach(o => { h[o.w] = (h[o.w] || 0) + (o.h2 - o.h1) / 60; });
  const max = Math.max(0, ...Object.values(h));
  const semaines = Object.keys(h).map(Number).filter(w => h[w] >= max * 0.25).sort((a, b) => a - b);
  return { occ: occ.filter(o => semaines.includes(o.w)), semaines, lundis };
}

/* ─── Les capacités et les effectifs de l'IIP (Lucie) ─── */
// Les places : celles de l'outil « Locaux du campus », puis la table des locaux de l'IIP (`lib/locauxCampus.js`).
export function capacites() { return placesConnues(); }
const IIP = /TIM|PSYCHOMOT|OPTO|ORTHO|ATNUP/;

export function effectifsIIP(annee) {
  const ue = {}; essai(() => db.prepare(`SELECT ue_num, COUNT(*) n FROM etudiant_inscription WHERE annee_scolaire = ? AND COALESCE(statut,'inscrit') = 'inscrit' GROUP BY ue_num`).all(annee), [])
    .forEach(x => { ue[x.ue_num] = x.n; });
  const gr = {}, grpDe = {};
  essai(() => db.prepare('SELECT etudiant_id, cours_code, groupe_code FROM etudiant_cours_groupe WHERE annee_scolaire = ?').all(annee), [])
    .forEach(x => { const k = x.cours_code + '|' + x.groupe_code; gr[k] = (gr[k] || 0) + 1; grpDe[x.etudiant_id + '|' + x.cours_code] = String(x.groupe_code); });
  const dispUE = {}, dispC = {}; const add = (m, k, e) => (m[k] ??= new Set()).add(e);
  essai(() => db.prepare(`SELECT v.etudiant_id e, v.ue_num ue, v.type, v.cible, v.cible_detail det FROM etudiant_valorisation v
      JOIN etudiant_inscription i ON i.etudiant_id = v.etudiant_id AND i.ue_num = v.ue_num AND i.annee_scolaire = v.annee_scolaire
      WHERE v.annee_scolaire = ? AND COALESCE(v.decision,'accordee') = 'accordee' AND v.decision_le IS NOT NULL AND COALESCE(i.statut,'inscrit') = 'inscrit'`).all(annee), [])
    .forEach(v => { if (v.type === 'complete') add(dispUE, v.ue, v.e); else if (v.cible === 'cours') String(v.det || '').split(/[,;\s]+/).filter(Boolean).forEach(c => add(dispC, c, v.e)); });
  essai(() => db.prepare(`SELECT r.etudiant_id e, r.cours_code c FROM etudiant_report_note r
      JOIN etudiant_inscription i ON i.etudiant_id = r.etudiant_id AND i.ue_num = r.ue_num AND i.annee_scolaire = r.annee_scolaire
      WHERE r.annee_scolaire = ? AND r.statut = 'accorde' AND r.cours_code IS NOT NULL AND COALESCE(i.statut,'inscrit') = 'inscrit'`).all(annee), [])
    .forEach(r => add(dispC, r.c, r.e));
  const nbDisp = Object.values(dispC).reduce((a, s) => a + s.size, 0);
  // Les optométristes de chaque bloc, pour les cours du tronc commun que l'horaire nomme sans numéro d'UE.
  const opto = {};
  essai(() => db.prepare(`SELECT i.ue_num, COUNT(*) n FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
      WHERE i.annee_scolaire = ? AND COALESCE(i.statut,'inscrit') = 'inscrit' AND e.section_rattachement = 'Optométrie' GROUP BY i.ue_num`).all(annee), [])
    .forEach(x => { opto[x.ue_num] = x.n; });
  return { ue, gr, grpDe, dispUE, dispC, nbDisp, nbDispUE: Object.values(dispUE).reduce((a, s) => a + s.size, 0), opto };
}

function effectifIIP(o, E) {
  const m = o.mat.match(/(\d{2,3})\.(\d+)/); if (!m) return null;
  const n = E.ue[+m[1]]; if (!n) return null;
  const D = new Set([...(E.dispUE[+m[1]] || []), ...(E.dispC[m[0]] || [])]);
  const g = o.dip.split(',').map(s => s.trim()).filter(t => !IIP.test(t) && t.length <= 4).map(x => x.replace(/^Gr /, ''));
  let eff = n, moins = D.size;
  if (g.length) {
    const s = g.map(x => E.gr[m[0] + '|' + x] || 0).reduce((a, b) => a + b, 0);
    if (s) { eff = s; moins = [...D].filter(e => g.includes(E.grpDe[e + '|' + m[0]])).length; }
    else { eff = Math.round(n / 2); moins = Math.round(D.size / 2); }
  }
  return Math.max(0, Math.round((eff - moins) / (o.nsal || 1)));
}

/* ─── Le fichier des inscrits par UE de la HELB ─── */
export async function lireHelb(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  // L'EN-TÊTE SE CHERCHE : dans chaque feuille, sur les dix premières lignes, sans tenir compte des accents ni de la casse.
  const n0 = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  let ws = null, ligne = 0, ent = {}, vu = [];
  for (const f of wb.worksheets) {
    for (let r = 1; r <= Math.min(10, f.rowCount) && !ws; r++) {
      const e = {}, noms = [];
      f.getRow(r).eachCell((c, i) => {
        const t = n0(texte(c.value)); if (t) noms.push(texte(c.value).trim());
        if (/^code seq/.test(t)) e.sf = i; else if (/^code cours/.test(t)) e.code = i; else if (/^libelle de cours/.test(t)) e.lib = i;
        else if (/^nb total sans d et r/.test(t)) e.n = i; else if (/^nb total$/.test(t)) e.n2 = i; else if (/^organisation/.test(t)) e.q = i;
      });
      if (noms.length > vu.length) vu = noms;
      if (e.sf && e.code && e.lib && (e.n || e.n2)) { ws = f; ligne = r; ent = e; }
    }
    if (ws) break;
  }
  if (!ws) {
    const locaux = vu.some(t => /^(PERIODE|NOM_SAL|LIBELLE_MAT)$/i.test(t));
    // Le fichier des dossiers PAR COHORTE : ses colonnes sont des cursus et des légendes « END = Diplômant ».
    const cohorte = vu.some(t => /dipl[oô]mant|d[ée]butant|interm[ée]diaire|^(STA|INT|END)\b/i.test(t));
    throw new Error(locaux
      ? 'ce fichier est l’export des locaux d’Hyperplanning ; ici, il faut le fichier des inscrits par UE de la HELB (« Nombre étudiants par UE »)'
      : cohorte
      ? 'ce fichier est celui des dossiers par cohorte de la HELB (inscrits par cursus, il se dépose dans Gestion → Les sources) ; ici, il faut le fichier des inscrits par UE (« … Nombre étudiants par UE … »)'
      : `colonnes « Code Seq. Form. », « Code cours », « Libellé de cours » et « Nb Total » introuvables (colonnes lues : ${vu.slice(0, 8).join(', ') || 'aucune'})`);
  }
  const out = [];
  ws.eachRow((r, i) => {
    if (i <= ligne) return;
    const v = k => texte(r.getCell(ent[k]).value);
    const n = Number(ent.n ? v('n') : v('n2'));
    if (!v('code')) return;
    out.push({ sf: v('sf'), code: v('code'), lib: v('lib'), n: Number.isFinite(n) ? n : 0, q: ent.q ? v('q') : '' });
  });
  return out;
}

const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, ' ').trim();
const VIDE = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'a', 'au', 'aux', 'd', 'l', 'un', 'une', 'pour', 'dans', 'sur', 'avec', 'partie', 'cours']);
const ROM = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' };
const tk = s => norm(s).split(' ').filter(t => t && !VIDE.has(t)).map(t => ROM[t] || t);
function score(a, b) {
  if (!a.length) return 0; let ok = 0, long = 0;
  for (const t of a) { if (b.some(x => x === t || (t.length >= 3 && x.startsWith(t)) || (x.length >= 4 && t.startsWith(x)))) { ok++; if (t.length >= 4) long++; } }
  const n1 = a.filter(t => /^\d$/.test(t)), n2 = b.filter(t => /^\d$/.test(t));
  if (n1.length && n2.length && !n1.some(n => n2.includes(n))) return 0;
  return long ? ok / a.length : 0;
}
const SF = [[/^AS J B(\d)/, ['HBASHJ']], [/^AS HD B(\d)/, ['HBASHD']], [/^ES B(\d)/, ['HBECOS']], [/^HBD B(\d)/, ['MBHBDE']], [/^KINE (\d)/, ['MBKINE', 'MBKINV']],
  [/^SI (\d)/, ['MBIRSG']], [/^SF (\d)/, ['MBSFEM']], [/^MSI M(\d)/, ['MMSCIN']], [/^ERGO B(\d)/, ['MBERGO']], [/^PODO B(\d)/, ['MBPODO']], [/^ORTHO B(\d)/, ['MBORTH']],
  [/^ARTHE/, ['MSARTH']], [/^PEDIA/, ['MSPEDI']], [/^ONCO/, ['MSONCO']], [/^SIAMU/, ['MSSIAM']], [/^SCOM/, ['MSSCOM']]];
const cibles = dip => { const r = []; for (const d of dip.split(',').map(s => s.trim())) for (const [re, sfs] of SF) { const m = d.match(re); if (m) sfs.forEach(s => r.push(s + '|' + (m[1] ? +m[1] : 1))); } return r; };
const heuresDe = p => { let t = 0; for (const m of String(p).matchAll(/(\d+)h (Th|Pr)/g)) t += +m[1]; return t; };
const estGroupe = d => /^(Gr )?[A-Z]{1,2}\d?$|^\d+$/.test(d);

function activitesHelb(H) {
  const parCible = {}, toutes = [];
  for (const u of H) {
    const bloc = +(u.code.match(/^[A-Z]+(\d\d)/)?.[1] || 0);
    const parts = u.lib.split('[BR]').map(p => p.replace(/^\s*-\s*/, ''));
    const L = parts.length > 1 ? parts.slice(1).map(p => ({ n: p.split(/,\s*\d+h /)[0], hh: heuresDe(p) })) : [{ n: u.lib.split(/,\s*/)[1] || u.lib, hh: heuresDe(u.lib) }];
    L.push({ n: parts[0].split(',')[0], hh: heuresDe(u.lib) });
    for (const x of L) { const a = { nom: x.n, t: tk(x.n), u, hh: x.hh, bloc }; (parCible[u.sf.slice(0, 6) + '|' + bloc] ??= []).push(a); toutes.push(a); }
  }
  return { parCible, toutes };
}

/** Les effectifs HELB des occurrences : renvoie une Map occurrence -> { eff, nom, sf, code }. */
function effectifsHelb(occ, H, E) {
  const res = new Map(); if (!H?.length) return res;
  const A = activitesHelb(H);
  // Optométristes par bloc, lus dans les cours numérotés du tronc commun (« 286.2 … » pour « ORTHO B1, OPTO B1 »).
  const optoBloc = {};
  occ.forEach(o => { const m = o.mat.match(/^(\d{2,3})\./); const b = o.dip.match(/OPTO B(\d)/); if (m && b && /ORTHO/.test(o.dip) && E.opto[+m[1]]) optoBloc[b[1]] = Math.max(optoBloc[b[1]] || 0, E.opto[+m[1]]); });
  const cache = {};
  const brut = [];
  for (const o of occ) {
    if ((IIP.test(o.dip) && !/ORTHO/.test(o.dip)) || (IIP.test(o.dip) && /(\d{2,3})\.(\d+)/.test(o.mat))) continue;
    const dips = o.dip.split(',').map(x => x.trim());
    const k = o.dip + '|' + o.mat;
    if (dips.length && dips.every(estGroupe)) {
      // Sous-groupes : l'horaire ne nomme pas le cursus ; on retrouve le cours par son nom, sans ambiguïté.
      if (!(k in cache)) {
        const t = tk(o.mat.split(',')[0]); let best = [];
        for (const a of A.toutes) { const sc = score(t, a.t); if (sc < 0.8) continue; if (!best.length || sc > best[0].sc) best = [{ sc, a }]; else if (sc === best[0].sc) best.push({ sc, a }); }
        cache[k] = best.length && new Set(best.map(b => b.a.u.n)).size === 1 ? { a: best[0].a, n: best[0].a.u.n, sg: true } : null;
      }
      const b = cache[k]; if (b) brut.push({ o, b, k, sg: true });
      continue;
    }
    if (dips.some(estGroupe)) continue;
    const c = cibles(o.dip); if (!c.length) continue;
    if (!(k in cache)) {
      const parts = []; const mats = o.mat.split(',').map(x => x.trim());
      for (const cb of c) { let best = null; for (const mt of mats) for (const a of A.parCible[cb] || []) { const sc = score(tk(mt), a.t); if (sc >= 0.6 && (!best || sc > best.sc)) best = { sc, a }; } if (best) parts.push(best); }
      if (!parts.length || parts.length < c.length) cache[k] = null;
      else { const codes = {}; parts.forEach(p => { codes[p.a.u.code] = p.a.u.n; }); cache[k] = { a: parts.sort((x, y) => y.sc - x.sc)[0].a, n: Object.values(codes).reduce((x, y) => x + y, 0) }; }
    }
    const b = cache[k]; if (b) brut.push({ o, b, k });
  }
  // Groupes : sous-groupes nommés, salles réservées à la même heure, heures réservées au-delà du programme.
  const nbGroupes = {}; brut.filter(x => x.sg).forEach(x => x.o.dip.split(',').forEach(g => (nbGroupes[x.o.mat.split(',')[0].trim()] ??= new Set()).add(g.trim())));
  const par = {}; brut.forEach(x => { const kk = x.k + '|' + x.o.w + '|' + x.o.j + '|' + x.o.h1; par[kk] = (par[kk] || 0) + 1; });
  const tot = {}; brut.forEach(x => { const v = (tot[x.k] ??= { s: {}, hh: x.b.a.hh, q: x.b.a.u.q }); v.s[x.o.w + '-' + x.o.j + '-' + x.o.h1] = (x.o.h2 - x.o.h1) / 60; });
  for (const x of brut) {
    let eff;
    if (x.sg) { const n = nbGroupes[x.o.mat.split(',')[0].trim()]?.size || 1; eff = Math.round(x.b.n * x.o.dip.split(',').length / n); }
    else {
      const v = tot[x.k]; const bk = Object.values(v.s).reduce((a, b) => a + b, 0); const plafond = /Q2/.test(v.q) ? 0 : v.hh;
      const rep = plafond ? Math.max(1, Math.round(bk / plafond)) : 1;
      const n = Math.max(par[x.k + '|' + x.o.w + '|' + x.o.j + '|' + x.o.h1], rep);
      const ob = x.o.dip.match(/OPTO B(\d)/);
      eff = Math.round((x.b.n + (ob ? optoBloc[ob[1]] || 0 : 0)) / n);
    }
    res.set(x.o, { eff, nom: x.b.a.nom.replace(/\s*\(.*$/, '').trim(), sf: x.b.a.u.sf, bloc: x.b.a.bloc, sg: !!x.sg });
  }
  return res;
}

/* ─── Le nom de la formation en clair ─── */
const NOMS = [[/^AS HD/, 'Assistant social (horaire décalé)'], [/^AS J/, 'Assistant social (jour)'], [/^ES\b/, 'Écologie sociale'], [/^HBD/, 'Hygiène bucco-dentaire'],
  [/^KINE/, 'Kinésithérapie'], [/^MSI/, 'Master sciences infirmières'], [/^SIAMU/, 'Spé. soins intensifs (SIAMU)'], [/^SI\b/, 'Soins infirmiers'], [/^SF\b/, 'Sage-femme'],
  [/^ERGO/, 'Ergothérapie'], [/^PODO/, 'Podologie'], [/^ORTHO/, 'Orthoptie'], [/^OPTO/, 'Optométrie'], [/^OPTI/, 'Opticien'], [/^PSYCHOMOT/, 'Psychomotricité'],
  [/^TIM/, 'TIM'], [/^ATNUP/, 'ATNUP'], [/^ARTHE/, 'Spé. art-thérapie'], [/^PEDIA/, 'Spé. pédiatrie'], [/^ONCO/, 'Spé. oncologie']];
const SFN = { HBASHJ: 'Assistant social (jour)', HBASHD: 'Assistant social (horaire décalé)', HBECOS: 'Écologie sociale', MBHBDE: 'Hygiène bucco-dentaire', MBKINE: 'Kinésithérapie',
  MBKINV: 'Kinésithérapie', MBIRSG: 'Soins infirmiers', MBSFEM: 'Sage-femme', MMSCIN: 'Master sciences infirmières', MBERGO: 'Ergothérapie', MBPODO: 'Podologie',
  MBORTH: 'Orthoptie', MSARTH: 'Spé. art-thérapie', MSPEDI: 'Spé. pédiatrie', MSONCO: 'Spé. oncologie', MSSIAM: 'Spé. soins intensifs (SIAMU)' };
const unNom = d => { for (const [re, n] of NOMS) if (re.test(d)) { const m = d.match(/(?:B|M|\s)(\d)(?:T\b|\b)/); return n + (m ? ' bloc ' + m[1] : ''); } return d; };
export function formation(dip, helb) {
  if (helb?.sg) return (SFN[helb.sf.slice(0, 6)] || helb.sf) + (helb.bloc ? ' bloc ' + helb.bloc : '') + ' · groupe' + (dip.includes(',') ? 's ' : ' ') + dip;
  const p = [...new Set(dip.split(',').map(s => s.trim()).filter(Boolean).map(unNom))];
  if (p.length === 2 && /Orthoptie/.test(p.join()) && /Optométrie/.test(p.join())) return 'Tronc commun opto-ortho' + (p[0].match(/ bloc \d/) || [''])[0];
  if (p.length === 2 && /Optométrie/.test(p[0]) && /Opticien/.test(p[1])) return p[0] + ' (avec opticien)';
  return p.join(' + ') || '—';
}

/* ─── LES ABANDONS : Lucie ne marque pas les abandons, mais les présences de l'IIP les montrent. Taux de présence par
   semaine (présences encodées une à une : les remplissages d'office — un encodeur qui met « présent » à plus de 99 % sur au moins
   300 cases — sont écartés), droite ajustée pondérée par le nombre de cases ; la pente rapportée au départ donne la perte par
   mois. Un repère, que l'écran laisse ajuster au curseur. ─── */
export function courbeAbandons(lundis) {
  if (!lundis.length) return null;
  const tri = [...lundis].sort(), debut = tri[0];
  const fin = new Date(Date.parse(tri[tri.length - 1]) + 6 * 864e5).toISOString().slice(0, 10);
  const lignes = essai(() => db.prepare(`SELECT h.date, p.statut, p.encode_par FROM presence p JOIN horaire_seance h ON h.id = p.seance_id
      WHERE h.date BETWEEN ? AND ? AND p.statut IN ('present','absent','justifie')`).all(debut, fin), []);
  const enc = {}; lignes.forEach(l => { const e = (enc[l.encode_par || ''] ??= { n: 0, p: 0 }); e.n++; if (l.statut === 'present') e.p++; });
  const office = new Set(Object.entries(enc).filter(([, e]) => e.n >= 300 && e.p / e.n > 0.99).map(([k]) => k));
  const sem = {}; const idx = d => Math.floor((Date.parse(d) - Date.parse(debut)) / (7 * 864e5));
  lignes.forEach(l => { if (office.has(l.encode_par || '')) return; const k = idx(l.date); const x = (sem[k] ??= { n: 0, p: 0 }); x.n++; if (l.statut === 'present') x.p++; });
  const points = Object.entries(sem).map(([k, x]) => ({ k: +k, taux: x.p / x.n, n: x.n })).filter(x => x.n >= 50).sort((a, b) => a.k - b.k);
  if (points.length < 3) return { points, perteParMois: null, depart: null };
  const N = points.reduce((t, x) => t + x.n, 0), mx = points.reduce((t, x) => t + x.k * x.n, 0) / N, my = points.reduce((t, x) => t + x.taux * x.n, 0) / N;
  const pente = points.reduce((t, x) => t + x.n * (x.k - mx) * (x.taux - my), 0) / Math.max(1e-9, points.reduce((t, x) => t + x.n * (x.k - mx) ** 2, 0));
  const depart = my - pente * mx;
  const parSemaine = depart > 0 ? Math.max(0, -pente / depart) : 0;
  const perteParMois = Math.min(0.2, 1 - (1 - Math.min(parSemaine, 0.5)) ** (30.4 / 7));
  return { points: points.map(x => ({ k: x.k, taux: Math.round(x.taux * 1000) / 1000, n: x.n })), perteParMois: Math.round(perteParMois * 1000) / 1000, depart: Math.round(depart * 1000) / 1000 };
}

/* ─── La simulation ─── */
// La dernière plage est celle des horaires décalés : 17 h 45 → 21 h 30 ; elle s'arrêtait à
// 19 h 45, et les cours du soir au bâtiment R après cette heure n'étaient pas comptés.
const BLOCS = [[480, 600], [615, 735], [795, 915], [930, 1050], [1065, 1290]];

export async function composerSimulation({ exportBuf, helbBuf, annee, changements = [] }) {
  const quoi = (q, f) => f().catch(e => { e.quoi = q; throw e; });
  // L'horaire du campus : les changements posés dans Lucie s'appliquent sur l'export avant tout calcul.
  const rows = appliquerChangements(await quoi('L’export Hyperplanning', () => lireExport(exportBuf)), changements);
  const { occ, semaines, lundis } = occurrences(rows);
  if (!occ.length) throw new Error('aucune réservation lisible dans l’export');
  const H = helbBuf ? await quoi('Le fichier des inscrits de la HELB', () => lireHelb(helbBuf)) : null;
  const cap = capacites();
  const poses = effectifsPoses();   // les places posées à la main par cours remplacent l'effectif calculé
  const E = effectifsIIP(annee);
  const helb = effectifsHelb(occ, H, E);
  // TOUS LES LOCAUX POUR LE PLAN : les salles de cours servent au
  // simulateur et aux chiffres ; les labos et salles de pratique paraissent sur le plan des bâtiments. Troisième valeur : salle de cours.
  const salles = [...new Set(occ.map(o => o.s))].map(s => ({ s, c: cap(s), cours: salleDeCours(s) }))
    .sort((a, b) => (b.cours - a.cours) || (b.c || 0) - (a.c || 0) || a.s.localeCompare(b.s));
  // LE WYBRAN : l'export « bât P-R » ne le couvre pas. Ses salles connues de Lucie
  // paraissent sur le plan, sans occupation, marquées « hors de l'export » ; ni le simulateur ni les chiffres ne les comptent.
  const connues = new Set(salles.map(x => x.s));
  essai(() => db.prepare("SELECT nom, places FROM local WHERE nom LIKE 'Tc%'").all(), []).forEach(l => {
    if (!connues.has(l.nom)) salles.push({ s: l.nom, c: l.places || null, cours: false, hors: true });
  });
  const idx = Object.fromEntries(salles.map((x, i) => [x.s, i]));
  const noms = [], nomI = {}; const N = n => (nomI[n] ??= noms.push(n) - 1);
  const slots = {};
  let hTot = 0, hIIP = 0, hHelb = 0, hSans = 0;
  for (const o of occ) {
    const h = (o.h2 - o.h1) / 60; const enCours = salleDeCours(o.s); if (enCours) hTot += h;
    const sans = sansCours(o.mat) || !!o.ponctuelle;
    const hb = helb.get(o);
    const effI = !hb && IIP.test(o.dip) ? effectifIIP(o, E) : null;
    const effP = poses.get(cleCours(o.mat, o.dip));
    const eff = effP != null ? effP : hb ? hb.eff : effI;
    if (enCours) { if (hb) hHelb += h; else if (effI != null) hIIP += h; else if (sans) hSans += h; }
    const nom = hb ? hb.nom : o.mat.split(',')[0].trim();
    const form = sans ? 'Sans cours précis' : formation(o.dip, hb);
    BLOCS.forEach(([a, z], b) => {
      if (Math.min(o.h2, z) - Math.max(o.h1, a) < 30) return;
      const l = (slots[o.w + '-' + o.j + '-' + b] ??= []);
      if (l.some(x => x[0] === idx[o.s])) return;   // une salle, un occupant par bloc
      // sixième valeur : la ligne de l'export ; septième : les minutes réellement réservées dans la plage
      l.push([idx[o.s], N(nom), N(form), eff ?? null, sans ? 1 : 0, o.ri, Math.min(o.h2, z) - Math.max(o.h1, a)]);
    });
  }
  const R = Math.round;
  const resume = {
    lignes: rows.length, semaines: semaines.length, salles: salles.filter(x => x.cours).length, locaux: salles.length, sallesSansCapacite: salles.filter(x => x.cours && x.c == null).map(x => x.s),
    heures: R(hTot), heuresIIP: R(hIIP), heuresHelb: R(hHelb), heuresSansCours: R(hSans),
    dispenses: E.nbDisp, dispensesUE: E.nbDispUE, helb: !!H, helbUE: H ? H.length : 0,
  };
  const donnees = {
    abandons: courbeAbandons(semaines.map(w => lundis[w]).filter(Boolean)),
    salles: salles.map(x => [x.s.replace(/ Auditoire/, ' Aud.').replace(/ Classe/, ' Cl.'), x.c, x.cours ? 1 : 0, x.hors ? 1 : 0]),
    semaines: semaines.map(w => ({ w, lundi: lundis[w] || null })),
    noms, slots, resume,
  };
  return { resume, donnees };
}

/** LE CAMPUS D'UN JOUR, pour « En direct » : les réservations de l'export d'Hyperplanning qui ne sont pas des cours de l'IIP
    (ceux-là viennent de l'horaire de Lucie). Lu dans la simulation la plus récente qui couvre la semaine ; gardé en mémoire. */
const memoCampus = new Map();
export async function campusDuJour(date) {
  const d = new Date(`${date}T00:00:00Z`); if (Number.isNaN(d.getTime())) return [];
  const j = (d.getUTCDay() + 6) % 7; const lundi = new Date(d); lundi.setUTCDate(d.getUTCDate() - j);
  const l = lundi.toISOString().slice(0, 10);
  const sims = essai(() => db.prepare('SELECT id, compose_le, cree_le FROM salles_simulation WHERE fichier_export IS NOT NULL ORDER BY id DESC LIMIT 4').all(), []);
  for (const sim of sims) {
    const cle = `${sim.id}|${sim.compose_le || sim.cree_le}`;
    let o = memoCampus.get(cle);
    if (!o) {
      const buf = essai(() => db.prepare('SELECT fichier_export FROM salles_simulation WHERE id = ?').get(sim.id)?.fichier_export, null);
      if (!buf) continue;
      try { o = occurrences(appliquerChangements(await lireExport(buf), changementsActifs(sim.id))); } catch { continue; }
      memoCampus.set(cle, o);
    }
    const w = Object.keys(o.lundis).find(k => o.lundis[k] === l);
    if (w == null) continue;
    const hh = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return o.occ.filter(x => String(x.w) === String(w) && x.j === j && !IIP.test(x.dip) && !sansCours(x.mat))
      .map(x => ({ local: x.s, debut: hh(x.h1), fin: hh(x.h2), titre: x.mat.split(',')[0].trim(), formation: formation(x.dip, null) || x.dip }));
  }
  return [];
}

/** LA SESSION DE JANVIER : lit l'horaire des examens et calcule les effectifs (HELB : fichier déposé ; IIP : Lucie). */
export async function composerExamens(buf, { helbBuf, annee }) {
  const { lireHoraireExamens, effectifsExamens } = await import('./examensJanvier.js');
  const x = await lireHoraireExamens(buf);
  const H = helbBuf ? await lireHelb(helbBuf).catch(() => null) : null;
  const lignes = effectifsExamens(x.lignes, H, effectifsIIP(annee));
  return { feuille: x.feuille, places: x.places, lignes, helb: !!H, compose_le: new Date().toISOString() };
}
