// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE CONFIGURATEUR D'EXAMENS ET LA COMPOSITION DE LA SESSION (Charles, 17/12/2026 : « un configurateur d'examen : choisir les cours qui sont
 * examinés, encoder le nombre d'étudiants, le nombre d'heures, d'aménagements raisonnables ; les attributions des titulaires, les
 * désiderata » ; tranché : de Lucie pour l'IIP, complété par le fichier pour la HELB ; cours examinés, étudiants et durée, aménagements,
 * titulaires et désiderata ; la coordination pose les désiderata de sa section ; Lucie compose ensuite l'horaire de la session).
 *
 *  · `salles_examens_config` : une ligne par épreuve configurée (`cle` = « UE|250 » pour l'IIP, « L|<ri> » pour une ligne du fichier) ;
 *    `donnees` ne garde QUE ce qu'on a posé à la main (cours, nature, étudiants, durée, aménagements, titulaires, désiderata) : le reste se
 *    relit de Lucie à chaque fois (inscrits, dispenses, décisions d'aménagement, attributions).
 *  · `salles_examens_compose` : l'horaire composé et adopté. Comme les déplacements, il s'applique aux lignes lues du fichier à chaque
 *    lecture (`appliquerComposition`) : le fichier se relit chaque jour, la composition reste.
 */
import db from '../db/index.js';
import { cleExamen } from './examensJanvier.js';
import { ecoleDe } from './horaireSurMesure.js';

const erreur = (s, m) => Object.assign(new Error(m), { status: s });
const essai = (f, d) => { try { return f(); } catch { return d; } };
const gelee = id => essai(() => db.prepare('SELECT statut FROM salles_examens_etat WHERE simulation_id = ?').get(id)?.statut === 'valide', false);
const journal = (id, qui, quoi) => essai(() => db.prepare('INSERT INTO salles_examens_journal (simulation_id, qui, quoi) VALUES (?,?,?)').run(id, qui, quoi));

export function migrerConfigExamens() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salles_examens_config (
      simulation_id INTEGER NOT NULL, cle TEXT NOT NULL, donnees TEXT NOT NULL,
      par TEXT, le TEXT DEFAULT (datetime('now')), PRIMARY KEY (simulation_id, cle));
    CREATE TABLE IF NOT EXISTS salles_examens_compose (
      simulation_id INTEGER PRIMARY KEY, lignes TEXT NOT NULL, ues TEXT NOT NULL, helb TEXT NOT NULL,
      par TEXT, le TEXT DEFAULT (datetime('now')));
  `);
}

const NATURES = new Set(['ecrit', 'oral', 'aucune']);
const MESURES = { tiers: 'TEMPS_SUP', ordi: 'ORDINATEUR', apart: 'LOCAL_ISOLE' };

/** Ce que Lucie sait d'une année, UE par UE : cours, inscrits, dispensés, aménagements, titulaires. Des nombres et des noms d'enseignants. */
function lucieParUE(annee) {
  const ues = essai(() => db.prepare(`SELECT u.ue_num, u.ue_nom, u.section, u.ue_niv, u.ue_tc, COUNT(DISTINCT i.etudiant_id) inscrits
    FROM ue u JOIN etudiant_inscription i ON i.ue_num = u.ue_num AND i.annee_scolaire = u.annee_scolaire AND COALESCE(i.statut,'inscrit') = 'inscrit'
    WHERE u.annee_scolaire = ? GROUP BY u.ue_num ORDER BY u.section, u.ue_niv, u.ue_num`).all(annee), []);
  const cours = new Map();
  for (const c of essai(() => db.prepare(`SELECT cours_code, cours_nom, ue_num, COALESCE(is_stage, 0) stage FROM cours WHERE annee_scolaire = ? ORDER BY ue_num, cours_num, cours_code`).all(annee),
    essai(() => db.prepare('SELECT cours_code, cours_nom, ue_num, 0 stage FROM cours WHERE annee_scolaire = ? ORDER BY ue_num, cours_code').all(annee), [])))
    (cours.get(c.ue_num) || cours.set(c.ue_num, []).get(c.ue_num)).push({ code: c.cours_code, nom: c.cours_nom, stage: !!c.stage });
  // Dispensés : valorisation complète de l'UE, ou du cours ; report de notes.
  const dispUE = new Map(), dispC = new Map(); const add = (m, k, e) => (m.get(k) || m.set(k, new Set()).get(k)).add(e);
  essai(() => db.prepare(`SELECT etudiant_id e, ue_num ue, type, cible, cible_detail det FROM etudiant_valorisation
    WHERE annee_scolaire = ? AND COALESCE(decision,'accordee') = 'accordee' AND decision_le IS NOT NULL`).all(annee), [])
    .forEach(v => { if (v.type === 'complete') add(dispUE, v.ue, v.e); else if (v.cible === 'cours') String(v.det || '').split(/[,;\s]+/).filter(Boolean).forEach(c => add(dispC, c, v.e)); });
  essai(() => db.prepare(`SELECT etudiant_id e, cours_code c FROM etudiant_report_note WHERE annee_scolaire = ? AND statut = 'accorde' AND cours_code IS NOT NULL`).all(annee), [])
    .forEach(r => add(dispC, r.c, r.e));
  // Aménagements raisonnables accordés pour les épreuves : par UE (une mesure sans UE, ou un dossier sans UE cochée, vaut pour toutes).
  const ar = new Map();
  for (const m of essai(() => db.prepare(`SELECT d.id dossier, d.etudiant_id e, m.code, m.ue_num mue, (SELECT GROUP_CONCAT(ue_num) FROM amenagement_ue x WHERE x.dossier_id = d.id) ues
      FROM amenagement_dossier d JOIN amenagement_mesure m ON m.dossier_id = d.id
      WHERE d.annee_scolaire = ? AND d.statut IN ('accepte','partiel') AND m.accorde = 1 AND COALESCE(m.portee,'toutes') IN ('toutes','epreuves')
        AND m.code IN ('TEMPS_SUP','ORDINATEUR','LOCAL_ISOLE')`).all(annee), [])) {
    const cibles = m.mue ? [m.mue] : m.ues ? String(m.ues).split(',').map(Number) : null;
    const k = Object.entries(MESURES).find(([, c]) => c === m.code)?.[0];
    (ar.get(k) || ar.set(k, []).get(k)).push({ e: m.e, ues: cibles });
  }
  const inscritsUE = new Map();
  essai(() => db.prepare(`SELECT ue_num, etudiant_id FROM etudiant_inscription WHERE annee_scolaire = ? AND COALESCE(statut,'inscrit') = 'inscrit'`).all(annee), [])
    .forEach(x => (inscritsUE.get(x.ue_num) || inscritsUE.set(x.ue_num, new Set()).get(x.ue_num)).add(x.etudiant_id));
  const arDe = ue => Object.fromEntries(Object.keys(MESURES).map(k => [k, new Set((ar.get(k) || []).filter(x => inscritsUE.get(ue)?.has(x.e) && (!x.ues || x.ues.includes(ue))).map(x => x.e)).size]));
  // Titulaires : les attributions de l'année (IIP et HELB), par cours.
  const tit = new Map();
  essai(() => db.prepare(`SELECT DISTINCT a.ue_num, a.code_cours, p.nom, p.prenom FROM attribution a JOIN professeur p ON p.id = a.professeur_id
    WHERE a.annee_scolaire = ? AND a.professeur_id IS NOT NULL`).all(annee), [])
    .forEach(a => { const n = `${String(a.nom || '').toUpperCase()} ${a.prenom || ''}`.trim(); const k = `${a.ue_num}|${a.code_cours || ''}`; (tit.get(k) || tit.set(k, new Set()).get(k)).add(n); });
  return ues.map(u => ({
    ue: u.ue_num, nom: u.ue_nom, section: u.section || '', bloc: u.ue_niv || '', tc: !!u.ue_tc, inscrits: u.inscrits,
    dispenses: dispUE.get(u.ue_num)?.size || 0,
    cours: (cours.get(u.ue_num) || []).map(c => ({ ...c, dispenses: dispC.get(c.code)?.size || 0, titulaires: [...(tit.get(`${u.ue_num}|${c.code}`) || [])] })),
    ar: arDe(u.ue_num),
    titulaires: [...new Set([...tit.entries()].filter(([k]) => k.startsWith(`${u.ue_num}|`)).flatMap(([, s]) => [...s]))],
  }));
}

/** LA CONFIGURATION D'UNE SESSION : l'IIP (de Lucie, avec ce que le fichier dit déjà), la HELB (le fichier), et ce qu'on a posé. */
export function configurationExamens(id) {
  const s = db.prepare('SELECT annee_scolaire, examens FROM salles_simulation WHERE id = ?').get(id);
  if (!s) throw erreur(404, 'Simulation introuvable.');
  const ex = s.examens ? JSON.parse(s.examens) : null;
  const lignes = ex?.lignes || [];
  const poses = new Map(essai(() => db.prepare('SELECT cle, donnees, par, le FROM salles_examens_config WHERE simulation_id = ?').all(id), [])
    .map(r => [r.cle, { ...JSON.parse(r.donnees), _par: r.par, _le: r.le }]));
  // Les lignes du fichier, par UE de l'IIP.
  const parUE = new Map();
  for (const l of lignes) { const c = cleExamen(l.intitule || ''); if (c?.ue && ecoleDe(l) === 'IIP') (parUE.get(c.ue) || parUE.set(c.ue, []).get(c.ue)).push({ l, cours: c.cours }); }
  const iip = lucieParUE(s.annee_scolaire).map(u => {
    const f = parUE.get(u.ue) || [];
    const fichier = f.length ? {
      nature: f.some(x => x.l.nature === 'ecrit') ? 'ecrit' : f[0].l.nature,
      duree: Math.max(...f.map(x => x.l.h2 - x.l.h1)),
      cours: [...new Set(f.map(x => x.cours).filter(Boolean))],
      dates: [...new Set(f.map(x => x.l.date))].sort(),
      inclusif: f.find(x => x.l.inclusif)?.l.inclusif?.[0] || null,
    } : null;
    return { cle: `UE|${u.ue}`, ecole: 'IIP', ...u, fichier, pose: poses.get(`UE|${u.ue}`) || null };
  });
  // La HELB : chaque ligne d'examen du fichier qui n'est pas de l'IIP.
  const helb = lignes.filter(l => ecoleDe(l) !== 'IIP' && l.nature !== 'aucune').map(l => ({
    cle: `L|${l.ri}`, ecole: 'HELB', ri: l.ri, section: l.section, annee: l.annee, intitule: l.intitule, gr: l.gr || '', nature: l.nature,
    date: l.date, h1: l.h1, h2: l.h2, eff: l.eff ?? null, titulaire: l.titulaire || '', inclusif: l.inclusif || null, pose: poses.get(`L|${l.ri}`) || null,
  }));
  const dates = [...new Set(lignes.map(l => l.date).filter(Boolean))].sort();
  return { iip, helb, session: { du: dates[0] || null, au: dates[dates.length - 1] || null }, places: ex?.places || {}, compose: compositionDe(id) };
}

/** Poser la configuration d'une épreuve : ne garde que ce qui est fourni ; `null` efface la saisie (on revient à Lucie). */
export function poserConfig(id, { cle, donnees }, qui) {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  const k = String(cle || '');
  if (!/^(UE\|\d{1,4}|L\|\d{1,6})$/.test(k)) throw erreur(400, 'Épreuve inconnue.');
  if (donnees == null) { db.prepare('DELETE FROM salles_examens_config WHERE simulation_id = ? AND cle = ?').run(id, k); journal(id, qui, `Configuration ${k} : rendue à Lucie`); return configurationExamens(id); }
  const d = {}, x = donnees || {};
  const ent = (v, max) => { const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < 0 || n > max) throw erreur(400, 'Nombre invalide.'); return n; };
  if (x.nature != null) { if (!NATURES.has(x.nature)) throw erreur(400, 'Nature inconnue.'); d.nature = x.nature; }
  if (Array.isArray(x.cours)) d.cours = x.cours.map(String).filter(c => /^[\w.-]{1,20}$/.test(c)).slice(0, 40);
  if (x.eff != null && x.eff !== '') d.eff = ent(x.eff, 2000);
  if (x.duree != null && x.duree !== '') d.duree = ent(x.duree, 600);
  if (x.oral_min != null && x.oral_min !== '') d.oral_min = ent(x.oral_min, 240);
  if (x.ar && typeof x.ar === 'object') { d.ar = {}; for (const m of Object.keys(MESURES)) if (x.ar[m] != null && x.ar[m] !== '') d.ar[m] = ent(x.ar[m], 500); }
  if (Array.isArray(x.titulaires)) d.titulaires = x.titulaires.map(t => String(t).replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean).slice(0, 8);
  if (Array.isArray(x.desiderata)) d.desiderata = x.desiderata.slice(0, 40).map(v => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.date || ''))) throw erreur(400, 'Date de désiderata invalide.');
    if (!['souhaite', 'impossible'].includes(v.sens)) throw erreur(400, 'Désiderata : « souhaité » ou « impossible ».');
    return { date: v.date, moment: ['m', 'a'].includes(v.moment) ? v.moment : '', sens: v.sens };
  });
  if (x.note != null) d.note = String(x.note).slice(0, 300);
  db.prepare(`INSERT INTO salles_examens_config (simulation_id, cle, donnees, par, le) VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(simulation_id, cle) DO UPDATE SET donnees = excluded.donnees, par = excluded.par, le = excluded.le`).run(id, k, JSON.stringify(d), qui);
  journal(id, qui, `Configuration ${k} posée`);
  return configurationExamens(id);
}

export function compositionDe(id) {
  const r = essai(() => db.prepare('SELECT lignes, ues, helb, par, le FROM salles_examens_compose WHERE simulation_id = ?').get(id), null);
  return r ? { lignes: JSON.parse(r.lignes), ues: JSON.parse(r.ues), helb: JSON.parse(r.helb), par: r.par, le: r.le } : null;
}

/** Adopter l'horaire composé : les épreuves de l'IIP configurées remplacent leurs lignes du fichier ; la HELB garde les siennes, déplacées. */
export function adopterComposition(id, { lignes, ues, helb } = {}, qui) {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  if (!Array.isArray(lignes) || !Array.isArray(ues) || !helb || typeof helb !== 'object') throw erreur(400, 'Composition attendue.');
  const propre = lignes.slice(0, 2000).map((l, i) => {
    const date = String(l.date || ''), h1 = Math.round(+l.h1), h2 = Math.round(+l.h2);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(h1 >= 0 && h2 > h1 && h2 <= 24 * 60)) throw erreur(400, 'Ligne composée invalide.');
    const inc = Array.isArray(l.inclusif) && l.inclusif[0] ? [String(l.inclusif[0]).slice(0, 40), Math.round(+l.inclusif[1]) || 1] : null;
    return { ri: 900000 + i, section: String(l.section || '').slice(0, 40), annee: String(l.annee || '').slice(0, 20), date, h1, h2,
      tiers: l.tiers ? String(l.tiers).slice(0, 10) : '', intitule: String(l.intitule || '').slice(0, 200), titulaire: String(l.titulaire || '').slice(0, 200),
      type: l.nature === 'oral' ? 'ORAL' : 'ECRIT', nature: l.nature === 'oral' ? 'oral' : 'ecrit', gr: String(l.gr || '').slice(0, 30),
      eff: Number.isFinite(+l.eff) ? Math.round(+l.eff) : null, source: 'config', ...(inc ? { inclusif: inc } : {}) };
  });
  const H = {}; for (const [ri, v] of Object.entries(helb).slice(0, 2000)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.date || ''))) continue;
    H[ri] = { date: v.date, h1: Math.round(+v.h1), h2: Math.round(+v.h2), ...(Number.isFinite(+v.eff) && v.eff !== null ? { eff: Math.round(+v.eff) } : {}) };
  }
  db.prepare(`INSERT INTO salles_examens_compose (simulation_id, lignes, ues, helb, par, le) VALUES (?,?,?,?,?,datetime('now'))
    ON CONFLICT(simulation_id) DO UPDATE SET lignes = excluded.lignes, ues = excluded.ues, helb = excluded.helb, par = excluded.par, le = excluded.le`)
    .run(id, JSON.stringify(propre), JSON.stringify(ues.map(Number).filter(Number.isFinite)), JSON.stringify(H), qui);
  journal(id, qui, `Horaire de la session composé et adopté : ${propre.length} épreuve${propre.length > 1 ? 's' : ''} de l’IIP, ${Object.keys(H).length} de la HELB replacée${Object.keys(H).length > 1 ? 's' : ''}`);
  return compositionDe(id);
}

export function retirerComposition(id, qui) {
  if (gelee(id)) throw erreur(409, 'La session de janvier est validée : rouvrez-la d’abord.');
  db.prepare('DELETE FROM salles_examens_compose WHERE simulation_id = ?').run(id);
  journal(id, qui, 'Horaire composé retiré : retour à l’horaire du fichier');
  return null;
}

/** À chaque lecture : l'horaire composé remplace les lignes de ses UE de l'IIP et replace celles de la HELB. */
export function appliquerComposition(id, ex) {
  const c = compositionDe(id); if (!c) return false;
  const ues = new Set(c.ues);
  ex.lignes = ex.lignes.filter(l => { const k = cleExamen(l.intitule || ''); return !(k?.ue && ues.has(k.ue) && ecoleDe(l) === 'IIP'); });
  for (const l of ex.lignes) { const h = c.helb[l.ri]; if (h) Object.assign(l, h); }
  ex.lignes.push(...c.lignes);
  ex.compose = { par: c.par, le: c.le, n: c.lignes.length };
  return true;
}
