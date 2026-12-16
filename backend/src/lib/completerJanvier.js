// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * COMPLÉTER LA SESSION DE JANVIER AVEC UN FICHIER DE SECTION (Charles, 16/12/2026 : « sais-tu compléter avec ces nouvelles données ?
 * on tente, avec ma collègue de la Haute École, d'avoir une vue générale »). L'horaire du campus reste la base ; un fichier d'une
 * section (son canevas, avec LOCAL n, NOMBRE ETUDIANTS, Profs, Surveillance n) ou un horaire des surveillances (Date, Examen(s),
 * Début, Fin, Local, Surveillants) le COMPLÈTE : pour chaque examen retrouvé, ses locaux deviennent une retouche (ils font foi) et
 * ses surveillants s'ajoutent dans leur local. Rien ne s'écrit sans la simulation ; ce qui ne se retrouve pas est nommé.
 *
 * Les colonnes se reconnaissent à leur INTITULÉ, jamais à leur place. Une date ou un examen laissés vides (cellules fusionnées) valent
 * ceux de la ligne d'au-dessus. Un examen se retrouve par le jour, l'heure (à trois quarts d'heure près) et les mots de son intitulé.
 */
import ExcelJS from 'exceljs';
import db from '../db/index.js';
import { natureDe, minutes } from './examensJanvier.js';
import { retoucher, cleActivite } from './retouchesJanvier.js';
import { poserSurveillant } from './surveillancesJanvier.js';

const erreur = (status, m) => { const e = new Error(m); e.status = status; return e; };
const texte = v => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') { if (v.richText) return v.richText.map(t => t.text).join(''); if ('result' in v) return texte(v.result); if (v.text) return String(v.text); }
  return String(v);
};
const n0 = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const jourIso = v => {
  if (v instanceof Date) return new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10);
  const s = String(v || '');
  const m = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(s); return iso ? iso[0] : null;
};
const VIDES = new Set('de du des la le les et en a au aux d l un une pour par sur dans avec examen exam epreuve ecrit oral cours tp'.split(' '));
const mots = t => n0(t).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(m => m.length > 1 && !VIDES.has(m) && !/^\d+e$/.test(m) && !/^(b|ma|q)\d$/.test(m));
/** Deux mots se valent s'ils sont égaux ou si l'un abrège l'autre (« neurophysio » / « neurophysiologie », cinq lettres au moins). */
const pareil = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));
const codes = t => (String(t || '').toUpperCase().match(/\b[A-Z]{4}\d{4}\b/g) || []);
const cleLocal = t => n0(t).replace(/[^a-z0-9]/g, '');
const decouper = t => String(t || '').split(/\s*(?:[\n;\/+,]|\bet\b)\s*/i).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && x !== '-' && x.length > 1 && !/^\d+(\s+surveillants?\b.*)?$/i.test(x));

/** Lit un fichier de section ou un horaire des surveillances : une entrée par ligne d'examen. */
export async function lireFichierSection(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const entrees = [], feuilles = [];
  for (const f of wb.worksheets) {
    let ent = null, ligne = 0;
    for (let r = 1; r <= Math.min(12, f.rowCount) && !ent; r++) {
      const e = { locaux: [], surv: [] };
      f.getRow(r).eachCell((c, i) => {
        const t = n0(texte(c.value));
        if (t === 'section') e.section = i; else if (t === 'annee' || t === 'bloc') e.annee = i; else if (t === 'date' || t === 'jour') e.date = i;
        else if (/^debut|^heure( de)? debut|^h debut/.test(t)) e.h1 ??= i; else if (/^fin examen|^fin$|^heure( de)? fin/.test(t)) e.h2 ??= i;
        else if (/^examen|^epreuve|^cours/.test(t)) e.intitule ??= i; else if (/^titulaire/.test(t)) e.titulaire = i;
        else if (/^type\b/.test(t)) e.type = i;
        else if (/^local( inclusif)?( \d)?$/.test(t)) e.locaux.push({ col: i, inclusif: /inclusif/.test(t) });
        else if (/^nombre etudiants$|^nbre etudiants$|^effectif$/.test(t)) { const der = e.locaux[e.locaux.length - 1]; if (der && der.n == null && i > der.col) der.n = i; }
        else if (/^profs?$|^surveillants? du local/.test(t)) { const der = e.locaux[e.locaux.length - 1]; if (der && der.profs == null && i > der.col) der.profs = i; }
        else if (/^surveillan/.test(t)) e.surv.push(i);
      });
      if (e.date && e.h1 && e.intitule) { ent = e; ligne = r; }
    }
    if (!ent) continue;
    feuilles.push(f.name);
    let date = null, intitule = '', h1 = null, h2 = null, derniers = [];
    f.eachRow((r, i) => {
      if (i <= ligne) return;
      const v = k => (k ? texte(r.getCell(k).value).replace(/\s+/g, ' ').trim() : '');
      const d = jourIso(r.getCell(ent.date).value); if (d) date = d;
      const it = v(ent.intitule), a = minutes(v(ent.h1)), b = minutes(v(ent.h2));
      const locaux = ent.locaux.map(L => ({ nom: v(L.col), n: L.n ? Number(v(L.n)) || null : null, profs: L.profs ? decouper(v(L.profs)) : [], inclusif: L.inclusif })).filter(L => L.nom && L.nom !== '-');
      const surv = ent.surv.flatMap(k => decouper(v(k)));
      // Une ligne sans intitulé ni heure qui porte un local ou des surveillants continue l'examen d'au-dessus (cellules fusionnées).
      // Une ligne qui ne porte que des surveillants reste dans le dernier local nommé de cet examen.
      if (!it && a == null) { if ((locaux.length || surv.length) && intitule && date) { if (locaux.length) derniers = locaux; entrees.push({ feuille: f.name, ligne: i, date, h1, h2, intitule, section: '', annee: '', titulaire: '', nature: 'ecrit', locaux: locaux.length ? locaux : derniers.map(L => ({ ...L, profs: [] })), surv, suite: true }); } return; }
      if (it) intitule = it; if (a != null) { h1 = a; h2 = b != null && b > a ? b : a + 120; }
      derniers = locaux;
      if (!date || h1 == null || !intitule) return;
      entrees.push({ feuille: f.name, ligne: i, date, h1, h2, intitule, section: v(ent.section), annee: v(ent.annee), titulaire: v(ent.titulaire),
        nature: ent.type ? natureDe(v(ent.type)) : 'ecrit', locaux, surv });
    });
  }
  if (!feuilles.length) throw erreur(400, 'Aucune feuille ne porte les colonnes « Date », « Début » et « Examen » : ce fichier ne se lit pas comme un horaire.');
  return { feuilles, entrees };
}

/** Le rapprochement : les lignes de l'horaire du campus qui correspondent à une entrée du fichier. */
function retrouver(e, lignes) {
  const me = mots(e.intitule), ce = codes(e.intitule);
  const cand = lignes.filter(l => l.date === e.date && Math.abs(l.h1 - e.h1) <= 45 && l.nature !== 'aucune').map(l => {
    const ml = mots(l.intitule), commun = me.filter(m => ml.some(y => pareil(m, y))).length;
    const code = ce.some(c => codes(l.intitule).includes(c));
    const sec = e.section && l.section && (n0(l.section).includes(n0(e.section)) || n0(e.section).includes(n0(l.section)));
    const score = (code ? 2 : 0) + (me.length && ml.length ? commun / Math.min(me.length, ml.length) : 0) + (sec ? 0.3 : 0) - Math.abs(l.h1 - e.h1) / 600;
    return { l, score, commun, code };
  }).filter(c => c.code || c.commun >= 1).sort((a, b) => b.score - a.score);
  if (!cand.length) return [];
  // Plusieurs examens d'un même créneau nommés ensemble (« Examen(s) ») : on les garde tous s'ils sont aussi bien nommés.
  return cand.filter(c => c.score >= Math.max(0.5, cand[0].score - 0.25)).map(c => c.l);
}

/**
 * La simulation, puis l'écriture (`ecrire`). Rend, par entrée du fichier, l'examen retrouvé, les locaux posés, les surveillants ajoutés,
 * et ce qui reste de côté : examens absents de l'horaire, locaux absents de la feuille des places, surveillants déjà présents.
 */
export async function completerJanvier(id, buf, { ecrire = false } = {}, qui) {
  const s = db.prepare('SELECT examens FROM salles_simulation WHERE id = ?').get(id);
  if (!s?.examens) throw erreur(404, 'Déposez d’abord l’horaire des examens du campus : le fichier de section le complète.');
  const x = JSON.parse(s.examens), lignes = x.lignes || [];
  const connus = new Map(Object.keys(x.places || {}).map(n => [cleLocal(n), n]));
  const { feuilles, entrees } = await lireFichierSection(buf);
  const deja = new Set(db.prepare("SELECT date, local, h1, upper(nom) AS nom FROM salles_examens_surveillant WHERE simulation_id = ? AND sens = 'ajout'").all(id).map(r => `${r.date}|${cleLocal(r.local)}|${r.h1}|${r.nom}`));
  const surBase = l => new Set([...String(l.titulaire || '').split(/\s*[,;/+]\s*|\s+et\s+/i), ...(l.surveillants || [])].map(n => n0(n).replace(/[^a-z]/g, '')).filter(Boolean));

  const rapport = [], retouches = new Map(), ajouts = [];
  for (const e of entrees.filter(y => y.nature === 'ecrit')) {
    const trouves = retrouver(e, lignes);
    const r = { feuille: e.feuille, ligne: e.ligne, date: e.date, h1: e.h1, intitule: e.intitule, section: e.section, trouves: trouves.map(l => ({ date: l.date, h1: l.h1, intitule: l.intitule, section: l.section, annee: l.annee })),
      locaux: [], inconnus: [], ajoutes: 0, presents: 0 };
    rapport.push(r);
    if (!trouves.length) continue;
    // Un local hors de la feuille des places (souvent le local inclusif) ne se retouche pas, mais ses surveillants y vont.
    const locs = e.locaux.map(L => { const k = connus.get(cleLocal(L.nom)); if (!k) r.inconnus.push(L.nom); return { ...L, local: k || L.nom, connu: !!k }; });
    r.locaux = locs.map(L => [L.local, L.n]);
    // Les locaux font foi sur l'examen retrouvé, s'il est seul de son créneau dans le fichier.
    const nonInclusifs = locs.filter(L => !L.inclusif && L.connu);
    if (nonInclusifs.length && trouves.length === 1) {
      const k = cleActivite(trouves[0]), cur = retouches.get(k) || [];
      for (const L of nonInclusifs) if (!cur.some(([y]) => y === L.local)) cur.push([L.local, L.n]);
      retouches.set(k, cur);
    }
    // Les surveillants : ceux d'un local (« Profs ») dans ce local ; les autres répartis sur les locaux de l'examen, dans l'ordre.
    const base = surBase(trouves[0]);
    const cible = locs.length ? locs : [];
    const poser = (nom, local) => {
      const k = n0(nom).replace(/[^a-z]/g, '');
      if (!k || base.has(k)) { r.presents++; return; }
      const t = trouves[0], cle = `${t.date}|${cleLocal(local)}|${t.h1}|${nom.toUpperCase()}`;
      if (deja.has(cle)) { r.presents++; return; }
      deja.add(cle); r.ajoutes++;
      ajouts.push({ date: t.date, local, h1: t.h1, h2: t.h2, nom, role: 'surveillant' });
    };
    for (const L of locs) for (const p of L.profs) poser(p, L.local);
    if (cible.length) e.surv.forEach((nom, k) => poser(nom, cible[k % cible.length].local));
    else if (e.surv.length || e.locaux.some(L => L.profs.length)) r.sans_local = true;
  }
  const resume = {
    feuilles, entrees: rapport.length, retrouves: rapport.filter(r => r.trouves.length).length, absents: rapport.filter(r => !r.trouves.length).length,
    retouches: retouches.size, surveillants: ajouts.length, locaux_inconnus: [...new Set(rapport.flatMap(r => r.inconnus))].sort(),
  };
  if (ecrire) {
    const faire = db.transaction(() => {
      for (const [cle, locaux] of retouches) retoucher(id, { cle, locaux }, qui);
      for (const a of ajouts) { try { poserSurveillant(id, a, qui); } catch (err) { if (err.status !== 409) throw err; } }
    });
    faire();
  }
  return { ...resume, ecrit: !!ecrire, rapport };
}
