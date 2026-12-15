// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES HORAIRES DU PERSONNEL, EN TROIS MODULES.
 *
 *   1. LA GESTION : ce que chacun peut donner — ses desiderata (une grille type et des variantes par période, lundi → dimanche, de
 *      demi-heure en demi-heure, 1 vert « volontiers », 2 orange « si nécessaire », 0 rouge « impossible »), et ses charges (plages
 *      fixes, missions, congés imposés personnels). L'horaire de base, la fraction et la formule restent ceux de lib/tempsTravail.js.
 *   2. LES BESOINS : combien de personnes il faut, par demi-heure, chaque jour de l'année — des RÈGLES DE COUVERTURE réglées par la
 *      direction, appliquées à ce que Lucie sait déjà (agenda : fermetures, jours fermés, grands moments ; horaire des cours ; épreuves
 *      et passages ; séances de délibération). Rien n'est retapé.
 *   3. L'AJUSTEMENT : une proposition qui fait coller l'équipe aux besoins — décaler une journée (même durée), venir un jour non
 *      travaillé et récupérer la même semaine —, jamais dans le rouge, l'orange seulement s'il le faut, en tenant les plages fixes, les
 *      congés personnels et les 11 h de repos. Elle s'écrit par la seule porte d'une semaine, `retoucherSemaine` (lib/monTemps.js),
 *      dans une transaction : simulation d'abord ; acceptée par la direction ou la direction adjointe, chaque personne est prévenue.
 *
 * Règles : grille type et périodes peintes par chacun (la direction voit et corrige) ; charges en plages fixes, missions et congés
 * personnels ; une règle de couverture réglable par type de moment ; Lucie propose, la direction accepte, chacun est prévenu.
 */
import db from '../db/index.js';
import { anneeDe, semainesDeLAnnee, plusJours, dureeJour, reglage, feriesDe } from './tempsTravail.js';
import { fermetures, joursFermes } from './agendaEcole.js';
import { moments } from './ligneTemps.js';
import { tousLesPassages } from './passages.js';
import { retoucherSemaine } from './monTemps.js';

export const DEBUT = 7 * 60;          // 07:00
export const FIN = 21 * 60 + 30;      // 21:30
export const PAS = 30;
export const CASES = (FIN - DEBUT) / PAS;   // 29 demi-heures par jour
export const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const MISSIONS = {
  accueil: 'Accueil et guichet', inscriptions: 'Inscriptions', examens: 'Examens', deliberations: 'Délibérations',
  ecampus: 'eCampus et encodage', va: 'Valorisation des acquis', courrier: 'Courrier et envois', finances: 'Frais et paiements',
};
export const TYPES_CHARGE = { plage: 'Plage fixe', mission: 'Mission', conge: 'Congé imposé personnel' };

const essai = (f, d) => { try { return f(); } catch { return d; } };
const err = (m, s = 400) => Object.assign(new Error(m), { status: s });
const min = h => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hh = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const lundiDe = s => { const d = new Date(`${s}T00:00:00Z`); const w = (d.getUTCDay() + 6) % 7; return plusJours(s, -w); };
const indexJour = s => (new Date(`${s}T00:00:00Z`).getUTCDay() + 6) % 7;
const caseDe = m => Math.floor((m - DEBUT) / PAS);
const heureCase = k => hh(DEBUT + k * PAS);

export function migrerHorairesEquipe(base = db) {
  base.exec(`
    CREATE TABLE IF NOT EXISTS tt_desiderata (
      id INTEGER PRIMARY KEY AUTOINCREMENT, utilisateur_id INTEGER NOT NULL,
      libelle TEXT, du TEXT, au TEXT,               -- du / au vides = la grille type
      grille TEXT NOT NULL,                         -- 7 × 29 chiffres : 1 vert, 2 orange, 0 rouge
      maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS idx_tt_desiderata ON tt_desiderata(utilisateur_id);
    CREATE TABLE IF NOT EXISTS tt_charge (
      id INTEGER PRIMARY KEY AUTOINCREMENT, utilisateur_id INTEGER NOT NULL,
      type TEXT NOT NULL,                           -- plage | mission | conge
      libelle TEXT, mission TEXT, jour INTEGER,     -- jour 0 = lundi … 6 = dimanche (plage, congé)
      debut TEXT, fin TEXT, du TEXT, au TEXT,       -- heures (plage, congé partiel), période (vide = toute l'année)
      maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS idx_tt_charge ON tt_charge(utilisateur_id);
  `);
}

// ───────────────────────── 1. LA GESTION ─────────────────────────

/* LA GRILLE PAR DÉFAUT d'une personne qui n'a rien peint : son horaire de base en vert, le reste du lundi au samedi en orange, le
   dimanche en rouge. L'ajustement sait ainsi travailler avant que chacun ait peint — et l'écran dit « à peindre ». */
export function grilleParDefaut(semaineType) {
  const g = [];
  for (let d = 0; d < 7; d++) for (let k = 0; k < CASES; k++) {
    const m = DEBUT + k * PAS;
    const j = semaineType?.[d];
    const dans = j && min(j.debut) != null && m >= min(j.debut) && m + PAS <= Math.max(min(j.fin), min(j.debut) + PAS);
    g.push(d === 6 ? '0' : dans ? '1' : '2');
  }
  return g.join('');
}
const propreGrille = s => {
  const x = String(s || '').replace(/[^012]/g, '');
  if (x.length !== 7 * CASES) throw err(`Une grille compte ${7 * CASES} demi-heures (7 jours × ${CASES}).`);
  return x;
};
/* L'HORAIRE DE BASE : la semaine type posée par la direction ; à défaut, la semaine de travail la plus fréquente de l'année générée. */
const semaineTypeDe = uid => {
  const t = essai(() => JSON.parse(db.prepare('SELECT semaine_type FROM tt_personne WHERE utilisateur_id = ?').get(uid)?.semaine_type || 'null'), null);
  if (t) return t;
  const r = essai(() => db.prepare("SELECT jours_json j, COUNT(*) n FROM tt_semaine WHERE utilisateur_id = ? AND statut = 'travail' GROUP BY jours_json ORDER BY n DESC LIMIT 1").get(uid), null);
  return essai(() => JSON.parse(r?.j || 'null'), null);
};

/** Les grilles d'une personne : la grille type (peinte ou par défaut) et ses variantes par période. */
export function desiderata(uid) {
  migrerHorairesEquipe();
  const lignes = db.prepare('SELECT * FROM tt_desiderata WHERE utilisateur_id = ? ORDER BY du IS NOT NULL, du').all(uid);
  const type = lignes.find(l => !l.du);
  return {
    type: type ? { id: type.id, grille: type.grille, peinte: true, maj_par: type.maj_par, maj_le: type.maj_le }
      : { id: null, grille: grilleParDefaut(semaineTypeDe(uid)), peinte: false },
    periodes: lignes.filter(l => l.du).map(l => ({ id: l.id, libelle: l.libelle, du: l.du, au: l.au, grille: l.grille, maj_par: l.maj_par, maj_le: l.maj_le })),
    cases: CASES, debut: hh(DEBUT), fin: hh(FIN), base: semaineTypeDe(uid),
  };
}
export function ecrireDesiderata(uid, v, par) {
  migrerHorairesEquipe();
  const grille = propreGrille(v.grille);
  const du = v.du ? String(v.du).slice(0, 10) : null, au = v.au ? String(v.au).slice(0, 10) : du;
  if (du && !/^\d{4}-\d{2}-\d{2}$/.test(du)) throw err('Date de début à écrire.');
  if (du && (!/^\d{4}-\d{2}-\d{2}$/.test(au) || au < du)) throw err('La fin de la période précède son début.');
  if (v.id) {
    const r = db.prepare('UPDATE tt_desiderata SET grille = ?, libelle = COALESCE(?, libelle), du = ?, au = ?, maj_par = ?, maj_le = datetime(\'now\') WHERE id = ? AND utilisateur_id = ?')
      .run(grille, v.libelle ?? null, du, du ? au : null, par, Number(v.id), uid);
    if (!r.changes) throw err('Grille introuvable.', 404);
    return desiderata(uid);
  }
  if (!du) {
    const t = db.prepare('SELECT id FROM tt_desiderata WHERE utilisateur_id = ? AND du IS NULL').get(uid);
    if (t) { db.prepare("UPDATE tt_desiderata SET grille = ?, maj_par = ?, maj_le = datetime('now') WHERE id = ?").run(grille, par, t.id); return desiderata(uid); }
  }
  db.prepare('INSERT INTO tt_desiderata (utilisateur_id, libelle, du, au, grille, maj_par) VALUES (?,?,?,?,?,?)')
    .run(uid, du ? (String(v.libelle || '').trim() || 'Période') : null, du, du ? au : null, grille, par);
  return desiderata(uid);
}
export function retirerDesiderata(uid, id) {
  const r = db.prepare('DELETE FROM tt_desiderata WHERE id = ? AND utilisateur_id = ? AND du IS NOT NULL').run(Number(id), uid);
  if (!r.changes) throw err('Seule une période se retire ; la grille type se repeint.', 404);
  return desiderata(uid);
}
/** La grille qui vaut un jour donné : la période qui le couvre (la plus courte), sinon la grille type. */
function grilleDuJour(d, date) {
  const p = d.periodes.filter(x => x.du <= date && x.au >= date).sort((a, b) => (a.au.localeCompare(a.du)) - (b.au.localeCompare(b.du)))[0];
  const g = (p || d.type).grille;
  const i = indexJour(date);
  return g.slice(i * CASES, (i + 1) * CASES);
}

export function charges(uid) {
  migrerHorairesEquipe();
  return db.prepare('SELECT * FROM tt_charge WHERE utilisateur_id = ? ORDER BY type, jour, debut').all(uid)
    .map(c => ({ ...c, libelle_type: TYPES_CHARGE[c.type], libelle_mission: c.mission ? MISSIONS[c.mission] || c.mission : null }));
}
export function ecrireCharge(uid, v, par) {
  migrerHorairesEquipe();
  const type = TYPES_CHARGE[v.type] ? v.type : null;
  if (!type) throw err('Type de charge inconnu.');
  const h = x => (x == null || x === '' ? null : /^\d{1,2}:\d{2}$/.test(String(x)) ? String(x).padStart(5, '0') : (() => { throw err('Heure à écrire en HH:MM.'); })());
  const d = x => (x == null || x === '' ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(x)) ? String(x) : (() => { throw err('Date à écrire.'); })());
  const jour = v.jour === '' || v.jour == null ? null : Number(v.jour);
  if (jour != null && !(jour >= 0 && jour <= 6)) throw err('Jour inconnu.');
  const c = { libelle: String(v.libelle || '').trim() || null, mission: type === 'mission' ? (MISSIONS[v.mission] ? v.mission : null) : null,
    jour, debut: h(v.debut), fin: h(v.fin), du: d(v.du), au: d(v.au) || d(v.du) };
  if (type === 'mission' && !c.mission) throw err('Choisir la mission.');
  if (type === 'plage' && (jour == null || !c.debut || !c.fin)) throw err('Une plage fixe a un jour, un début et une fin.');
  if (c.debut && c.fin && min(c.fin) <= min(c.debut)) throw err('La fin précède le début.');
  if (type === 'conge' && jour == null && !c.du) throw err('Un congé personnel a un jour de la semaine, ou une période.');
  if (c.du && c.au < c.du) throw err('La fin de la période précède son début.');
  if (v.id) {
    const r = db.prepare('UPDATE tt_charge SET type=?, libelle=?, mission=?, jour=?, debut=?, fin=?, du=?, au=?, maj_par=?, maj_le=datetime(\'now\') WHERE id=? AND utilisateur_id=?')
      .run(type, c.libelle, c.mission, c.jour, c.debut, c.fin, c.du, c.au, par, Number(v.id), uid);
    if (!r.changes) throw err('Charge introuvable.', 404);
  } else {
    db.prepare('INSERT INTO tt_charge (utilisateur_id, type, libelle, mission, jour, debut, fin, du, au, maj_par) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(uid, type, c.libelle, c.mission, c.jour, c.debut, c.fin, c.du, c.au, par);
  }
  return charges(uid);
}
export function retirerCharge(uid, id) {
  if (!db.prepare('DELETE FROM tt_charge WHERE id = ? AND utilisateur_id = ?').run(Number(id), uid).changes) throw err('Charge introuvable.', 404);
  return charges(uid);
}
const dansPeriode = (c, date) => (!c.du || (c.du <= date && (c.au || c.du) >= date));

// ───────────────────────── 2. LES BESOINS ─────────────────────────

/* LES RÈGLES DE COUVERTURE. Lucie les propose ; la direction règle chaque ligne (lucie_config « couverture_regles ») : actif, de, à,
   nombre de présents. « ½ h avant / après » se lit des heures de l'épreuve quand elles existent. Quand deux règles se croisent, la plus
   exigeante l'emporte. Un jour où l'école est fermée (fermeture totale, jour fermé, férié) ne demande personne. */
export const REGLES_DEFAUT = [
  { cle: 'ordinaire', libelle: 'Jour ordinaire', source: 'calendrier de l’école', quand: 'lundi → vendredi, école ouverte', de: '08:30', a: '16:00', n: 2 },
  { cle: 'soir', libelle: 'Soir de cours ordinaire', source: 'horaire des cours', quand: 'lundi → vendredi, des cours après 16 h 30', de: '16:30', a: '21:30', n: 0 },
  { cle: 'samedi_cours', libelle: 'Samedi de cours', source: 'horaire des cours', quand: 'samedi avec des cours', de: '08:00', a: '13:00', n: 0 },
  { cle: 'inscriptions', libelle: 'Période d’inscriptions', source: 'agenda · grands moments', quand: 'lundi → vendredi de la période', de: '08:00', a: '19:00', n: 2, mission: 'inscriptions' },
  { cle: 'rentree', libelle: 'Rentrée', source: 'agenda · grands moments', quand: 'les jours de rentrée', de: '08:00', a: '19:00', n: 2 },
  { cle: 'examen_jour', libelle: 'Examens des cours du jour', source: 'épreuves et passages', quand: 'lundi → vendredi, épreuve avant 16 h 30', de: '07:30', a: '17:30', n: 1, mission: 'examens' },
  { cle: 'examen_soir', libelle: 'Examens des cours du soir', source: 'épreuves et passages', quand: 'lundi → vendredi, épreuve dès 16 h 30', de: '16:30', a: '21:30', n: 1, mission: 'examens' },
  { cle: 'samedi_examen', libelle: 'Samedi d’examen', source: 'épreuves et passages', quand: 'samedi ou dimanche avec une épreuve', de: '07:30', a: '13:00', n: 1, mission: 'examens' },
  { cle: 'deliberation', libelle: 'Délibération du soir', source: 'séances de délibération', quand: 'séance à 16 h ou plus tard', de: '16:30', a: '21:30', n: 1, mission: 'deliberations' },
];
export function reglesCouverture() {
  let r = {};
  try { r = JSON.parse(db.prepare("SELECT valeur FROM lucie_config WHERE cle = 'couverture_regles'").get()?.valeur || '{}'); } catch { /* vide */ }
  return REGLES_DEFAUT.map(x => {
    // L'ancienne règle unique « Jour d'examen » garde son nombre de personnes pour les deux nouvelles.
    const v = r[x.cle] || (x.cle.startsWith('examen_') && r.examen ? { n: r.examen.n, actif: r.examen.actif } : {});
    return { ...x, de: v.de || x.de, a: v.a || x.a, n: v.n != null ? Number(v.n) : x.n, actif: v.actif !== false, regle: !!r[x.cle] };
  });
}
export function ecrireReglesCouverture(lignes) {
  const r = {};
  for (const l of lignes || []) {
    const d = REGLES_DEFAUT.find(x => x.cle === l.cle); if (!d) continue;
    const de = min(l.de) != null ? hh(min(l.de)) : d.de, a = min(l.a) != null ? hh(min(l.a)) : d.a;
    if (min(a) <= min(de)) throw err(`${d.libelle} : la fin précède le début.`);
    if (min(de) < DEBUT || min(a) > FIN) throw err(`${d.libelle} : entre ${hh(DEBUT)} et ${hh(FIN)}.`);
    const n = Math.max(0, Math.min(6, Math.round(Number(l.n) || 0)));
    r[d.cle] = { de, a, n, actif: l.actif !== false };
  }
  db.prepare(`INSERT INTO lucie_config (cle, valeur) VALUES ('couverture_regles', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur`).run(JSON.stringify(r));
  return reglesCouverture();
}

/* Ce que Lucie sait de l'année, lu une fois : jours fermés, examens (avec leurs heures), séances du soir, délibérations, périodes. */
function faitsAnnee(annee) {
  const semaines = semainesDeLAnnee(annee);
  const du = semaines[0], au = plusJours(semaines[51], 6);
  const fermeesTot = new Set(essai(() => [...fermetures(annee)].filter(([, f]) => f === 'totale' || f?.fermeture === 'totale').map(([l]) => l), []));
  const fermesJour = new Set(essai(() => joursFermes(annee).map(x => x.date || x.jour || x), []));
  const feries = essai(() => feriesDe(annee), new Map());
  const ferme = date => fermeesTot.has(lundiDe(date)) || fermesJour.has(date) || (feries.has ? feries.has(date) : false);
  /* LES EXAMENS, RANGÉS EN COURS DU JOUR OU COURS DU SOIR selon l'heure où l'épreuve commence (avant 16 h 30 : du jour) ; une épreuve
     sans heure prend l'heure habituelle de son cours dans l'horaire, et à défaut compte comme du jour. Une épreuve dure 3 h à défaut. */
  const SOIR = 16 * 60 + 30;
  const existe = new Set(essai(() => db.prepare('SELECT DISTINCT ue_num FROM ue WHERE annee_scolaire = ?').all(annee).map(x => x.ue_num), []));
  const heureCours = new Map(essai(() => db.prepare(`SELECT cours_code c, heure_debut h, COUNT(*) n FROM horaire_seance WHERE annee_scolaire = ? AND cours_code IS NOT NULL
    AND heure_debut IS NOT NULL GROUP BY cours_code, heure_debut ORDER BY n`).all(annee), []).map(x => [x.c, min(x.h)]));   // la plus fréquente l'emporte (dernière écrite)
  const examens = new Map();
  const ajouter = (d, ue, cours, h, s2) => {
    if (!d) return;
    if (existe.size && ue != null && !existe.has(ue)) return;
    d = String(d).slice(0, 10);
    const m = min(h) ?? (cours ? heureCours.get(cours) : null) ?? null;
    const type = m != null && m >= SOIR ? 'soir' : 'jour';
    const e = examens.get(d) || { jour: null, soir: null };
    const x = e[type] || { libelles: [], debut: null, fin: null };
    x.libelles.push(`UE ${ue}${cours ? ` · ${cours}` : ''}${s2 ? ' (2e session)' : ''}`);
    if (min(h) != null) { x.debut = x.debut == null ? m : Math.min(x.debut, m); x.fin = Math.max(x.fin || 0, m + 180); }
    e[type] = x; examens.set(d, e);
  };
  for (const [t, k] of [['epreuve_session1', 's1'], ['deliberation_session2', 's2']])
    for (const x of essai(() => db.prepare(`SELECT ue_num u, COALESCE(cours_code, '') c, ${k}_date d, ${k}_heure h FROM ${t} WHERE annee_scolaire = ? AND ${k}_date IS NOT NULL AND ${k}_date <> ''`).all(annee), []))
      ajouter(x.d, x.u, x.c, x.h, k === 's2');
  for (const p of essai(() => tousLesPassages(annee), [])) ajouter(p.date, p.ue_num, p.cours_code, p.heure, p.session === 2 || p.session === '2');
  // Les cours : la première et la dernière heure de chaque jour (séances non annulées).
  const cours = new Map(essai(() => db.prepare(`SELECT date d, MIN(heure_debut) a, MAX(heure_fin) b FROM horaire_seance
    WHERE date BETWEEN ? AND ? AND COALESCE(annule, 0) = 0 GROUP BY date`).all(du, au), []).map(x => [x.d, { a: min(x.a), b: min(x.b) }]));
  // Les délibérations : la séance et son heure.
  const delib = new Map();
  for (const x of essai(() => db.prepare('SELECT date_seance d, heure_seance h FROM deliberation_seance WHERE date_seance BETWEEN ? AND ?').all(du, au), [])) {
    const d = String(x.d).slice(0, 10), m = min(x.h);
    if (m == null) continue;
    delib.set(d, Math.max(delib.get(d) || 0, m));
  }
  // Les grands moments : inscriptions, rentrée.
  const periodes = { inscriptions: [], rentree: [] };
  for (const m of essai(() => moments(annee), [])) if (periodes[m.type]) periodes[m.type].push({ du: m.du, au: m.au, titre: m.titre });
  return { semaines, ferme, examens, cours, delib, periodes };
}

/** Les besoins d'un jour : par demi-heure, le nombre demandé, la règle qui l'impose, la mission éventuelle. */
function besoinsDuJour(date, F, regles) {
  const n = Array(CASES).fill(0), motif = Array(CASES).fill(null), mission = Array(CASES).fill(null);
  const evenements = [];
  if (F.ferme(date)) return { date, ferme: true, n, motif, mission, evenements: ['École fermée'] };
  const i = indexJour(date);
  const R = Object.fromEntries(regles.filter(r => r.actif).map(r => [r.cle, r]));
  const poser = (r, de, a) => {
    if (!r || r.n <= 0) return;
    for (let k = Math.max(0, caseDe(de)); k < CASES && DEBUT + k * PAS < a; k++) {
      if (r.n > n[k]) { n[k] = r.n; motif[k] = r.libelle; }
      if (r.mission && !mission[k]) mission[k] = r.mission;
    }
  };
  const ex = F.examens.get(date), co = F.cours.get(date);
  const dans = p => p.some(x => x.du <= date && x.au >= date);
  if (i < 5) {
    poser(R.ordinaire, min(R.ordinaire?.de), min(R.ordinaire?.a));
    if (co && co.b > 16 * 60 + 30) poser(R.soir, min(R.soir?.de), Math.min(min(R.soir?.a), co.b + PAS));
    if (dans(F.periodes.inscriptions)) { poser(R.inscriptions, min(R.inscriptions?.de), min(R.inscriptions?.a)); evenements.push('Inscriptions'); }
    if (dans(F.periodes.rentree)) { poser(R.rentree, min(R.rentree?.de), min(R.rentree?.a)); evenements.push('Rentrée'); }
    const liste = x => `${x.libelles.slice(0, 4).join(', ')}${x.libelles.length > 4 ? '…' : ''}`;
    if (ex?.jour) { poser(R.examen_jour, min(R.examen_jour?.de), min(R.examen_jour?.a)); evenements.push(`Examens des cours du jour : ${liste(ex.jour)}`); }
    if (ex?.soir) { poser(R.examen_soir, min(R.examen_soir?.de), min(R.examen_soir?.a)); evenements.push(`Examens des cours du soir : ${liste(ex.soir)}`); }
  } else {
    if (i === 5 && co) { poser(R.samedi_cours, Math.max(min(R.samedi_cours?.de), co.a - PAS), Math.min(min(R.samedi_cours?.a), co.b + PAS)); }
    if (ex) {
      const r = R.samedi_examen, tout = [ex.jour, ex.soir].filter(Boolean);
      const debs = tout.map(x => x.debut).filter(x => x != null), fins = tout.map(x => x.fin).filter(Boolean);
      const de = debs.length ? Math.max(DEBUT, Math.min(...debs) - PAS) : min(r?.de), a = fins.length ? Math.min(FIN, Math.max(...fins) + PAS) : min(r?.a);
      poser(r, de, a); evenements.push(`Examens : ${tout.flatMap(x => x.libelles).slice(0, 4).join(', ')}`);
    }
  }
  const dl = F.delib.get(date);
  if (dl != null && dl >= 16 * 60) { poser(R.deliberation, Math.min(min(R.deliberation?.de), dl), Math.min(FIN, dl + 180)); evenements.push(`Délibération à ${hh(dl)}`); }
  return { date, ferme: false, n, motif, mission, evenements };
}

/* Qui est là, un jour donné, demi-heure par demi-heure : l'horaire prévu de chacun, coupé par sa pause. */
function plagesDe(j) {
  if (!j || j.recup || min(j.debut) == null || min(j.fin) == null) return [];
  if (min(j.pause_debut) != null && min(j.pause_fin) != null) return [[min(j.debut), min(j.pause_debut)], [min(j.pause_fin), min(j.fin)]];
  return [[min(j.debut), min(j.fin)]];
}
function casesDe(j) {
  const c = Array(CASES).fill(0);
  for (const [a, b] of plagesDe(j)) for (let k = 0; k < CASES; k++) { const m = DEBUT + k * PAS; if (m >= a && m + PAS <= b + 5) c[k] = 1; }
  return c;
}

function equipe() {
  return db.prepare(`SELECT p.utilisateur_id id, p.fraction, lucie_nom_compte(u.nom_complet, u.email) AS nom, u.email, u.role FROM tt_personne p
    JOIN utilisateur u ON u.id = p.utilisateur_id WHERE p.actif = 1 ORDER BY nom`).all();
}

/** Les besoins de l'année : une ligne par semaine (le plus fort de la semaine, ce qui le cause) — pour la frise du module 2. */
export function besoinsAnnee(annee) {
  const F = faitsAnnee(annee), regles = reglesCouverture();
  const semaines = F.semaines.map(l => {
    let max = 0, nature = 'ordinaire', fermee = true, evenements = new Set();
    for (let d = 0; d < 7; d++) {
      const b = besoinsDuJour(plusJours(l, d), F, regles);
      if (!b.ferme && d < 5) fermee = false;
      const m = Math.max(...b.n);
      for (const e of b.evenements) evenements.add(e.split(' :')[0]);
      if (m > max) max = m;
      if (b.evenements.some(e => /Examens|Délibération/.test(e))) nature = 'examens';
      else if (nature !== 'examens' && b.evenements.some(e => /Inscriptions|Rentrée/.test(e))) nature = 'inscriptions';
    }
    return { lundi: l, max, nature: fermee ? 'fermee' : nature, evenements: [...evenements] };
  });
  return { semaines, regles, debut: hh(DEBUT), fin: hh(FIN), cases: CASES };
}

/** Une semaine : par jour, les besoins par demi-heure, la présence prévue et les trous. */
export function semaineCouverture(annee, lundi, { etat = null } = {}) {
  const F = faitsAnnee(annee), regles = reglesCouverture();
  lundi = lundiDe(lundi);
  const gens = equipe();
  const sem = etat || new Map(gens.map(g => [g.id, anneeDe(g.id, annee).find(s => s.lundi === lundi)]));
  const jours = [];
  for (let d = 0; d < 7; d++) {
    const date = plusJours(lundi, d);
    const b = besoinsDuJour(date, F, regles);
    const presents = gens.map(g => {
      const s = sem.get(g.id); const j = s?.statut === 'travail' ? s.jours?.[d] : null;
      return { id: g.id, nom: g.nom || g.email, jour: j && !j.recup ? j : null, cases: casesDe(j && !j.recup ? j : null), statut: s?.statut || null };
    });
    const couverture = Array.from({ length: CASES }, (_, k) => presents.reduce((t, p) => t + p.cases[k], 0));
    jours.push({ ...b, couverture, presents, trous: trousDe(b.n, couverture) });
  }
  return { lundi, jours, debut: hh(DEBUT), fin: hh(FIN), cases: CASES };
}
function trousDe(n, c) {
  const out = []; let k = 0;
  while (k < CASES) {
    if (c[k] < n[k]) { const a = k; while (k < CASES && c[k] < n[k]) k++; out.push({ de: heureCase(a), a: heureCase(k), manque: Math.max(...n.slice(a, k).map((x, i) => x - c[a + i])) }); }
    else k++;
  }
  return out;
}

// ───────────────────────── 3. L'AJUSTEMENT ─────────────────────────

/* POUR UNE PERSONNE ET UN JOUR, les journées possibles : sa journée décalée (même durée, même place de pause), ou — un jour qu'elle
   ne travaille pas — une journée neuve sur le trou, contre la récupération d'un jour de la même semaine. Jamais une demi-heure rouge,
   jamais hors d'une plage fixe du jour, jamais un jour de congé personnel. */
function journeesPossibles(p, d, date, ctx) {
  const s = ctx.etat.get(p.id); if (!s || s.statut !== 'travail') return [];
  const ch = ctx.charges.get(p.id) || [];
  if (ch.some(c => c.type === 'conge' && dansPeriode(c, date) && (c.jour == null || c.jour === d) && !c.debut)) return [];
  const plages = ch.filter(c => c.type === 'plage' && c.jour === d && dansPeriode(c, date)).map(c => [min(c.debut), min(c.fin)]);
  const conges = ch.filter(c => c.type === 'conge' && c.debut && dansPeriode(c, date) && (c.jour == null || c.jour === d)).map(c => [min(c.debut), min(c.fin)]);
  const g = ctx.grilles.get(p.id) ? grilleDuJour(ctx.grilles.get(p.id), date) : null;
  const actuel = s.jours?.[d] && !s.jours[d].recup ? s.jours[d] : null;
  const out = [];
  const valide = j => {
    const cs = casesDe(j);
    let orange = 0;
    const orangeCases = Array(CASES).fill(0);
    for (let k = 0; k < CASES; k++) if (cs[k]) { const v = g ? g[k] : '2'; if (v === '0') return null; if (v === '2') { orange++; orangeCases[k] = 1; } }
    if (min(j.debut) < DEBUT || min(j.fin) > FIN) return null;
    if (plages.some(([a, b]) => a < min(j.debut) || b > min(j.fin))) return null;
    if (conges.some(([a, b]) => a < min(j.fin) && min(j.debut) < b)) return null;
    // Les 11 h de repos avec la veille et le lendemain de la semaine.
    const veille = d > 0 ? s.jours?.[d - 1] : null, lend = d < 6 ? s.jours?.[d + 1] : null;
    if (veille && !veille.recup && min(veille.fin) != null && 24 * 60 - min(veille.fin) + min(j.debut) < 11 * 60) return null;
    if (lend && !lend.recup && min(lend.debut) != null && 24 * 60 - min(j.fin) + min(lend.debut) < 11 * 60) return null;
    return { jour: j, orange, orangeCases, cases: cs };
  };
  const decaler = (j, delta) => {
    const x = { debut: hh(min(j.debut) + delta), fin: hh(min(j.fin) + delta) };
    if (min(j.pause_debut) != null && min(j.pause_fin) != null) { x.pause_debut = hh(min(j.pause_debut) + delta); x.pause_fin = hh(min(j.pause_fin) + delta); }
    return x;
  };
  if (actuel && min(actuel.debut) != null) {
    // La pause déplacée dans la même journée (personne seule plus de 6 h d'affilée : jamais) — le moins coûteux des gestes.
    const p1 = min(actuel.pause_debut), p2 = min(actuel.pause_fin);
    if (p1 != null && p2 != null) for (let q = min(actuel.debut) + 2 * 60; q + (p2 - p1) <= min(actuel.fin) - 60; q += PAS) {
      if (q === p1) continue;
      if (q - min(actuel.debut) > 6 * 60 || min(actuel.fin) - (q + p2 - p1) > 6 * 60) continue;
      const v = valide({ ...actuel, pause_debut: hh(q), pause_fin: hh(q + p2 - p1) }); if (v) out.push({ ...v, nature: 'pause', avant: actuel });
    }
    // Les décalages : par demi-heure, plus ceux qui posent la journée pile à l'ouverture (7 h) ou à la fermeture (21 h 30).
    const deltas = new Set([DEBUT - min(actuel.debut), FIN - min(actuel.fin)]);
    for (let x = -6 * 60; x <= 6 * 60; x += PAS) deltas.add(x);
    for (const delta of deltas) {
      if (!delta || Math.abs(delta) > 7 * 60) continue;
      const x = decaler(actuel, delta);
      const v = valide(x); if (v) out.push({ ...v, nature: 'decaler', avant: actuel });
      // Décalée, la journée peut aussi poser sa pause ailleurs (sur la demi-heure), pour ne pas laisser un trou derrière elle.
      const q1 = min(x.pause_debut), q2 = min(x.pause_fin);
      if (q1 != null && q2 != null) for (let q = Math.ceil((min(x.debut) + 2 * 60) / PAS) * PAS; q + (q2 - q1) <= min(x.fin) - 60; q += PAS) {
        if (q === q1 || q - min(x.debut) > 6 * 60 || min(x.fin) - (q + q2 - q1) > 6 * 60) continue;
        const w = valide({ ...x, pause_debut: hh(q), pause_fin: hh(q + q2 - q1) }); if (w) out.push({ ...w, nature: 'decaler', avant: actuel });
      }
    }
  } else if (!actuel) {
    // Une journée neuve : 4 h, 6 h ou 8 h (pause de 30 min au milieu au-delà de 6 h), placée à chaque demi-heure.
    for (const duree of [4 * 60, 6 * 60, 8 * 60]) for (let a = DEBUT; a + duree <= FIN; a += PAS) {
      const j = duree > 6 * 60 ? { debut: hh(a), fin: hh(a + duree + 30), pause_debut: hh(a + 4 * 60), pause_fin: hh(a + 4 * 60 + 30) } : { debut: hh(a), fin: hh(a + duree) };
      if (min(j.fin) > FIN) continue;
      const v = valide(j); if (v) out.push({ ...v, nature: 'venir', avant: null });
    }
  }
  return out;
}

const DERNIER_RECOURS = ['directeur', 'admin'];
const recupMots = r => (r.jour ? `${JOURS[r.r]} raccourci (${r.jour.debut}–${r.jour.fin})` : `${JOURS[r.r]} rendu`);
/** Une journée raccourcie reste dans les règles : plus de 6 h sans pause, jamais. */
const controleJourSimple = j => { const d = dureeJour(j); return d > 6 * 60 && !(j.pause_debut && j.pause_fin); };

/** Propose l'ajustement d'UNE semaine dans `ctx.etat` (Map uid → semaine), en mémoire. Rend les changements. */
function ajusterSemaine(annee, lundi, ctx) {
  const changes = [];
  const sc = () => semaineCouverture(annee, lundi, { etat: ctx.etat });
  for (let tour = 0; tour < 40; tour++) {
    const S = sc();
    let meilleur = null;
    for (let d = 0; d < 7; d++) {
      const J = S.jours[d];
      if (!J.trous.length || J.date < ctx.depuis) continue;
      for (const p of ctx.gens) {
        if (ctx.verrous.has(`${p.id}|${lundi}`)) continue;
        const missionsP = new Set((ctx.charges.get(p.id) || []).filter(c => c.type === 'mission').map(c => c.mission));
        const opts = journeesPossibles(p, d, J.date, ctx);
        for (const o of opts) {
          // Le gain : demi-heures manquantes comblées, moins celles qu'on découvre en partant d'ailleurs.
          const anc = casesDe(o.avant);
          let gain = 0, perte = 0, mission = 0, orangeNeuf = 0;
          for (let k = 0; k < CASES; k++) {
            const c = J.couverture[k] - anc[k] + o.cases[k];
            if (J.couverture[k] < J.n[k] && c > J.couverture[k]) gain += Math.min(c, J.n[k]) - J.couverture[k];
            if (J.couverture[k] >= J.n[k] && c < J.n[k]) perte += J.n[k] - c;
            if (o.cases[k] && J.mission[k] && missionsP.has(J.mission[k])) mission++;
            if (o.cases[k] && !anc[k] && o.orangeCases[k]) orangeNeuf++;
          }
          if (gain <= perte) continue;
          // Un jour neuf se paie : on récupère un jour de la même semaine qui reste couvert sans la personne.
          /* UN JOUR NEUF SE PAIE LA MÊME SEMAINE, À HEURES ÉGALES : un jour de semaine de même durée est rendu, ou un jour est
             raccourci d'autant (par la fin ou par le début, au moins 3 h restantes) — jamais un jour d'examen, jamais en découvrant
             une demi-heure couverte. La semaine garde ainsi ses heures : rien à compenser ailleurs. */
          let recup = null;
          if (o.nature === 'venir') {
            const s = ctx.etat.get(p.id), duree = dureeJour(o.jour);
            let best = null;
            for (let r = 0; r < 5; r++) {
              const jr = s.jours?.[r]; if (r === d || !jr || jr.recup || ctx.examens.has(plusJours(lundi, r)) || plusJours(lundi, r) < ctx.depuis) continue;
              const Jr = S.jours[r], cr = casesDe(jr);
              const tient = nouv => { const cn = casesDe(nouv); return !Jr.n.some((x, k) => Jr.couverture[k] >= x && Jr.couverture[k] - cr[k] + cn[k] < x); };
              if (Math.abs(dureeJour(jr) - duree) <= 30 && tient(null)) { const e = Math.abs(dureeJour(jr) - duree); if (!best || e < best.e) best = { r, e, jour: null }; continue; }
              if (dureeJour(jr) - duree < 3 * 60) continue;
              const coupe = [];
              const a = min(jr.debut), b = min(jr.fin), p1 = min(jr.pause_debut), p2 = min(jr.pause_fin), T = dureeJour(jr) - duree;
              const P = p1 != null && p2 != null ? p2 - p1 : 0;
              // Par la fin, puis par le début, à la minute près : la semaine garde exactement ses heures.
              if (T <= 6 * 60) { coupe.push({ debut: jr.debut, fin: hh(a + T) }, { debut: hh(b - T), fin: jr.fin }); }
              else if (P) {
                if (a + T + P > p2) coupe.push({ debut: jr.debut, fin: hh(a + T + P), pause_debut: jr.pause_debut, pause_fin: jr.pause_fin });
                if (b - T - P < p1) coupe.push({ debut: hh(b - T - P), fin: jr.fin, pause_debut: jr.pause_debut, pause_fin: jr.pause_fin });
              }
              for (const reste of coupe) {
                if (dureeJour(reste) !== T || controleJourSimple(reste) || !tient(reste)) continue;
                const e = 1;   // un jour rendu entier passe avant un jour raccourci
                if (!best || e < best.e) best = { r, e, jour: reste };
              }
            }
            if (!best) continue;
            recup = best;
          }
          /* L'ÉQUITÉ : celui qui a déjà changé cette semaine, ou qui a déjà fait des soirs et des samedis dans l'année, passe après. */
          const deja = changes.filter(c => c.uid === p.id && c.date !== J.date).length;
          const tard = (ctx.compteurs.get(p.id) || 0) + changes.filter(c => c.uid === p.id && (c.tard)).length;
          const estTard = d >= 5 || /2[01]:\d\d$|19:\d\d$/.test(o.jour.fin);
          const score = (gain - perte) * 10 + mission * 2 - orangeNeuf - deja * 6 - (estTard ? tard * 4 : 0) - (o.nature === 'venir' ? 6 : o.nature === 'pause' ? -3 : 0) - (DERNIER_RECOURS.includes(p.role) ? 30 : 0);
          if (!meilleur || score > meilleur.score) meilleur = { score, p, d, o, recup, orangeNeuf, estTard };
        }
      }
    }
    if (!meilleur) break;
    const { p, d, o, recup } = meilleur;
    const s = ctx.etat.get(p.id);
    const jours = (s.jours || Array(7).fill(null)).map(x => (x ? { ...x } : null));
    jours[d] = o.jour;
    if (recup) jours[recup.r] = recup.jour;
    ctx.etat.set(p.id, { ...s, jours });
    // Un même jour retouché deux fois pour la même personne ne fait qu'un changement (l'avant d'origine, l'après final).
    const date = plusJours(lundi, d);
    const prec = changes.find(c => c.uid === p.id && c.date === date);
    const pause = o.jour.pause_debut ? ` (pause ${o.jour.pause_debut})` : '';
    if (prec) { prec.apres = `${o.jour.debut}–${o.jour.fin}`; prec.pause = pause; prec.orange += meilleur.orangeNeuf; prec.tard = prec.tard || meilleur.estTard; if (recup) prec.recupere = recupMots(recup); }
    else changes.push({ uid: p.id, nom: p.nom, date, jour: JOURS[d], avant: o.avant ? `${o.avant.debut}–${o.avant.fin}` : null,
      apres: `${o.jour.debut}–${o.jour.fin}`, pause, orange: meilleur.orangeNeuf, tard: meilleur.estTard, recupere: recup ? recupMots(recup) : null });
  }
  return changes;
}

/* L'AJUSTEMENT DE L'ANNÉE (ou de quelques semaines) : simulation, puis écriture. Chaque semaine changée passe par `retoucherSemaine`
   (avec compensation : une semaine qui change de durée se compense ailleurs, l'écart restant va au solde) ; tout se joue dans une
   transaction défaite en simulation. Les semaines d'un mois approuvé, passées ou de congé ne bougent pas. Écrit : une notification à
   chaque personne dont l'horaire change. */
const ANNULER = Symbol('simulation');
export function ajuster(annee, { lundis = null, ecrire = false, user = null, nomUser = '', depuis = null } = {}) {
  migrerHorairesEquipe();
  if (ecrire && !user) throw err('Accepter demande la personne connectée.', 401);
  const gens = equipe();
  const auj = depuis || new Date().toISOString().slice(0, 10);
  const toutes = semainesDeLAnnee(annee).filter(l => plusJours(l, 6) >= auj);
  const cibles = lundis?.length ? toutes.filter(l => lundis.includes(l)) : toutes;
  const annees = new Map(gens.map(g => [g.id, anneeDe(g.id, annee)]));
  const etat = new Map();
  const grilles = new Map(gens.map(g => [g.id, desiderata(g.id)]));
  const chs = new Map(gens.map(g => [g.id, charges(g.id)]));
  const verrous = new Set();
  for (const g of gens) for (const s of annees.get(g.id)) {
    const v = essai(() => db.prepare("SELECT 1 FROM tt_signature WHERE utilisateur_id = ? AND objet = 'releve' AND etape = 'direction' AND periode IN (?, ?) LIMIT 1")
      .get(g.id, s.lundi.slice(0, 7), plusJours(s.lundi, 6).slice(0, 7)), null);
    if (v) verrous.add(`${g.id}|${s.lundi}`);
  }
  const examens = new Set(essai(() => faitsAnnee(annee).examens.keys(), []));
  const semaines = [];
  const compteurs = new Map();   // uid → soirs et samedis déjà donnés dans l'année simulée
  let sortie = null;
  const tout = db.transaction(() => {
    for (const l of cibles) {
      for (const g of gens) etat.set(g.id, annees.get(g.id).find(s => s.lundi === l));
      const avant = semaineCouverture(annee, l, { etat: new Map(etat) });
      const trousAvant = avant.jours.reduce((t, j) => t + j.trous.length, 0);
      if (!trousAvant) continue;
      const ctx = { etat, gens, grilles, charges: chs, verrous, examens, depuis: auj, compteurs };
      const changes = ajusterSemaine(annee, l, ctx);
      for (const c of changes) if (c.tard) compteurs.set(c.uid, (compteurs.get(c.uid) || 0) + 1);
      const personnes = [], signale = [], echecs = new Set();
      for (const uid of [...new Set(changes.map(c => c.uid))]) {
        const s = etat.get(uid), g = gens.find(x => x.id === uid);
        try {
          const sim = retoucherSemaine(uid, annee, l, s.jours, { compenser: true });
          for (const e of [...(sim.controles || []), ...(sim.erreurs || [])]) signale.push(`${g.nom} : ${e}`);
          if (sim.bloquants?.length) { signale.push(`${g.nom} : ${sim.bloquants.join(' ; ')}`); echecs.add(uid); continue; }
          // En simulation, l'écriture se joue (puis se défait) au nom d'une direction : on voit ce qui passerait.
          retoucherSemaine(uid, annee, l, s.jours, { ecrire: true, compenser: true, user: ecrire ? user : (user || { id: 0, role: 'directeur' }), nomUser });
          personnes.push({ uid, nom: g.nom, compensees: (sim.compensees || []).map(c => c.lundi), au_solde: sim.au_solde, avant: sim.avant, apres: sim.apres });
        } catch (e) { echecs.add(uid); signale.push(`${g.nom} : ${e.status === 403 ? 'sa propre semaine s’accepte par la direction (rien n’est écrit pour elle)' : e.message}`); }
      }
      // Ce qui n'a pas pu s'écrire ne couvre rien : la semaine se relit sans ces changements.
      for (const uid of echecs) etat.set(uid, annees.get(uid).find(x => x.lundi === l));
      const apres = semaineCouverture(annee, l, { etat });
      const retenus = changes.filter(c => !echecs.has(c.uid));
      semaines.push({ lundi: l, trous_avant: avant.jours.flatMap(j => j.trous.map(t => ({ date: j.date, ...t }))),
        trous_apres: apres.jours.flatMap(j => j.trous.map(t => ({ date: j.date, ...t }))), changes: retenus, ecartes: changes.filter(c => echecs.has(c.uid)), personnes, signale });
    }
    const orange = semaines.reduce((t, s) => t + s.changes.reduce((u, c) => u + c.orange, 0), 0);
    sortie = { ecrit: ecrire, semaines, resume: {
      semaines_vues: cibles.length, a_ajuster: semaines.length,
      couvertes: semaines.filter(s => !s.trous_apres.length).length, restent: semaines.filter(s => s.trous_apres.length).length,
      demi_heures_orange: orange, changements: semaines.reduce((t, s) => t + s.changes.length, 0), signales: semaines.reduce((t, s) => t + s.signale.length, 0),
    } };
    if (!ecrire) throw ANNULER;
    // Direction, puis avis : chacun est prévenu de son horaire changé.
    const parPersonne = new Map();
    for (const s of semaines) for (const c of s.changes) { const x = parPersonne.get(c.uid) || []; x.push(`${c.jour} ${c.date.split('-').reverse().join('/')} : ${c.apres}${c.recupere ? ` (en échange : ${c.recupere})` : ''}`); parPersonne.set(c.uid, x); }
    for (const [uid, lignes] of parPersonne) essai(() => db.prepare(`INSERT INTO lucie_notification (type, titre, corps, lien, cible_user_id, cree_par) VALUES ('temps_demande', ?, ?, ?, ?, ?)`)
      .run('Votre horaire a été ajusté', `${lignes.slice(0, 8).join(' · ')}${lignes.length > 8 ? ` · et ${lignes.length - 8} autre(s)` : ''}. Accepté par ${nomUser}.`, '/professeurs?vue=temps', uid, nomUser), null);
  });
  try { tout(); } catch (e) { if (e !== ANNULER) throw e; }
  return sortie;
}

/** Le tableau de l'équipe pour la gestion : chacun, sa grille peinte ou non, ses charges, sa semaine de base. */
export function gestionEquipe() {
  migrerHorairesEquipe();
  return equipe().map(g => {
    const d = desiderata(g.id);
    const p = db.prepare('SELECT fraction, formule, semaine_type FROM tt_personne WHERE utilisateur_id = ?').get(g.id) || {};
    return { id: g.id, nom: g.nom || g.email, role: g.role, fraction: Number(p.fraction) || 1, formule: p.formule,
      semaine_type: semaineTypeDe(g.id), peinte: d.type.peinte, periodes: d.periodes.length, charges: charges(g.id).length };
  });
}
export const _interne = { besoinsDuJour, faitsAnnee, casesDe, grilleDuJour, reglage };
