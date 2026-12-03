/**
 * (CS) LES PLAGES D'EXAMEN (3.5.936, Charles, 3 décembre 2026 : « pour les plages d'examens, je dois pouvoir choisir des jours
 * différents et prévoir des heures (de XX à XX), calibrer le temps de passage, prévoir des pauses et que Lucie fixe les plages » ;
 * tranché : l'oral individuel ET l'écrit par vagues ; un ou plusieurs jurys en parallèle ; pauses à heure fixe, toutes les N
 * passages, et un battement entre deux ; l'ordre se choisit — A-Z, par groupe, au hasard, ou l'étudiant classe ses préférences
 * (étape suivante) ; une vague remplit les places du local ; maquette A : réglages à gauche, agenda calculé à droite).
 *
 * Le PLAN d'une épreuve (année, session, UE, cours) se garde dans `epreuve_plan` (les réglages). Le calcul est pur (`calculer`) ;
 * « Fixer les plages » écrit des PASSAGES (lib/passages.js, mode « à la main ») — un par jour et par jury pour un oral, un par vague
 * et par local pour un écrit — et l'heure de chacun dans `epreuve_passage_heure`. Tous les lecteurs des passages (listes à émarger,
 * agendas, espace de l'étudiant) les lisent donc sans rien savoir du plan.
 */
import db from '../db/index.js';
import { migrerPassages, etudiantsDeLEpreuve, enregistrer } from './passages.js';

let pret = false;
export function migrerPlages() {
  if (pret) return;
  migrerPassages();
  db.exec(`CREATE TABLE IF NOT EXISTS epreuve_plan (
    annee_scolaire TEXT NOT NULL, session INTEGER NOT NULL, ue_num INTEGER NOT NULL, cours_code TEXT NOT NULL DEFAULT '',
    reglages TEXT NOT NULL, fixe_le TEXT, fixe_par TEXT, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (annee_scolaire, session, ue_num, cours_code))`);
  pret = true;
}

const min = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const hhmm = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const borne = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const ORDRES = ['alpha', 'groupes', 'hasard'];

/** Les réglages, nettoyés et bornés : ce qui entre en base et dans le calcul. */
export function normaliser(r = {}) {
  const jours = (Array.isArray(r.jours) ? r.jours : [])
    .filter(j => /^\d{4}-\d{2}-\d{2}$/.test(String(j?.date || '')) && min(j.de) != null && min(j.a) != null && min(j.a) > min(j.de))
    .map(j => ({ date: j.date, de: hhmm(min(j.de)), a: hhmm(min(j.a)) }))
    .slice(0, 30).sort((x, y) => `${x.date}${x.de}`.localeCompare(`${y.date}${y.de}`));
  const midi = r.midi && min(r.midi.de) != null && min(r.midi.a) > min(r.midi.de) ? { de: hhmm(min(r.midi.de)), a: hhmm(min(r.midi.a)) } : null;
  const jurys = (Array.isArray(r.jurys) && r.jurys.length ? r.jurys : [{}]).slice(0, 8)
    .map(j => ({ local: String(j?.local || '').trim().slice(0, 80), places: borne(j?.places, 0, 999, 0) }));
  return {
    forme: r.forme === 'vagues' ? 'vagues' : 'oral',
    partie: String(r.partie || '').trim().slice(0, 60),
    jours,
    duree: borne(r.duree, 5, 600, r.forme === 'vagues' ? 120 : 20),
    battement: borne(r.battement, 0, 120, r.forme === 'vagues' ? 15 : 5),
    midi,
    pause: { tous: borne(r.pause?.tous, 0, 60, 0), duree: borne(r.pause?.duree, 0, 120, 10) },
    jurys,
    ordre: ORDRES.includes(r.ordre) ? r.ordre : 'alpha',
    graine: borne(r.graine, 1, 2147483646, 1 + Math.floor(Math.random() * 2147483000)),
    echanges: (Array.isArray(r.echanges) ? r.echanges : []).filter(x => Array.isArray(x) && x.length === 2).slice(0, 500).map(x => x.map(Number)),
    bloquees: (Array.isArray(r.bloquees) ? r.bloquees : []).map(String).slice(0, 500),
  };
}

/** Les créneaux et les pauses, jury par jury (un oral) ou vague par vague (un écrit). Pur. */
export function creneaux(r) {
  const plages = [], pauses = [];
  for (const j of r.jours) {
    const debut = min(j.de), fin = min(j.a);
    const md = r.midi ? min(r.midi.de) : null, ma = r.midi ? min(r.midi.a) : null;
    const pistes = r.forme === 'oral' ? r.jurys.map((x, k) => [k]) : [r.jurys.map((x, k) => k)];
    for (const ks of pistes) {
      let t = debut, n = 0, midiPose = false;
      while (t + r.duree <= fin) {
        // La pause de midi : un passage qui la toucherait commence après elle.
        if (md != null && t < ma && t + r.duree > md) {
          if (!midiPose) { for (const k of ks) pauses.push({ date: j.date, de: hhmm(Math.max(md, debut)), a: hhmm(Math.min(ma, fin)), jury: k, quoi: 'midi' }); midiPose = true; }
          t = Math.max(t, ma); continue;
        }
        for (const k of ks) {
          const cle = `${j.date}|${hhmm(t)}|${k}`;
          plages.push({ cle, date: j.date, de: hhmm(t), a: hhmm(t + r.duree), jury: k, local: r.jurys[k].local || '',
            places: r.forme === 'vagues' ? r.jurys[k].places : 1, bloquee: r.bloquees.includes(cle) });
        }
        n += 1; t += r.duree + r.battement;
        if (r.pause.tous > 0 && r.pause.duree > 0 && n % r.pause.tous === 0 && t + r.pause.duree + r.duree <= fin) {
          for (const k of ks) pauses.push({ date: j.date, de: hhmm(t), a: hhmm(t + r.pause.duree), jury: k, quoi: 'pause' });
          t += r.pause.duree;
        }
      }
    }
  }
  plages.sort((a, b) => `${a.date}${a.de}`.localeCompare(`${b.date}${b.de}`) || a.jury - b.jury);
  return { plages, pauses };
}

/** Un tirage qui se refait à l'identique : la même graine donne le même ordre (on le garde une fois tiré). */
function melange(l, graine) {
  let s = graine >>> 0;
  const alea = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const x = [...l];
  for (let i = x.length - 1; i > 0; i--) { const k = Math.floor(alea() * (i + 1)); [x[i], x[k]] = [x[k], x[i]]; }
  return x;
}
const parNom = (a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr', { sensitivity: 'base' });

/** Le calcul : les créneaux, l'ordre des étudiants, chacun à sa plage, puis les échanges faits à la main. Pur. */
export function calculer(reglages, etudiants, groupeDe = new Map()) {
  const r = normaliser(reglages);
  const { plages, pauses } = creneaux(r);
  let ordre = [...etudiants].sort(parNom);
  if (r.ordre === 'hasard') ordre = melange(ordre, r.graine);
  if (r.ordre === 'groupes') ordre.sort((a, b) => String(groupeDe.get(a.id) || '~').localeCompare(String(groupeDe.get(b.id) || '~'), 'fr', { numeric: true }) || parNom(a, b));
  const libres = plages.filter(p => !p.bloquee);
  for (const p of plages) p.etudiants = [];
  let i = 0;
  for (const p of libres) {
    while (p.etudiants.length < (r.forme === 'vagues' ? Math.max(0, p.places) : 1) && i < ordre.length) p.etudiants.push(ordre[i++].id);
  }
  // Les échanges faits à la main : deux étudiants changent de plage.
  const ou = new Map();
  plages.forEach((p, k) => p.etudiants.forEach(id => ou.set(id, k)));
  for (const [a, b] of r.echanges) {
    if (!ou.has(a) || !ou.has(b) || a === b) continue;
    const pa = plages[ou.get(a)], pb = plages[ou.get(b)];
    pa.etudiants = pa.etudiants.map(x => (x === a ? b : x)); pb.etudiants = pb.etudiants.map(x => (x === b ? a : x));
    ou.set(a, plages.indexOf(pb)); ou.set(b, plages.indexOf(pa));
  }
  const places = libres.reduce((s, p) => s + (r.forme === 'vagues' ? Math.max(0, p.places) : 1), 0);
  const non_places = ordre.slice(i).map(e => e.id);
  const derniere = [...plages].reverse().find(p => p.etudiants.length);
  return { reglages: r, plages, pauses, places, besoin: etudiants.length, non_places,
    fin: derniere ? { date: derniere.date, a: derniere.a } : null,
    manque_local: r.forme === 'vagues' && r.jurys.some(j => !j.places) };
}

/** Les groupes de la répartition pour le cours (l'ordre « par groupe »). */
export function groupesDesEtudiants(annee, ue, cours) {
  const m = new Map();
  try {
    for (const g of db.prepare(`SELECT etudiant_id, MIN(groupe_code) g FROM etudiant_cours_groupe WHERE annee_scolaire = ? AND
        ${cours ? 'cours_code = ?' : "cours_code IN (SELECT cours_code FROM cours WHERE ue_num = ? AND annee_scolaire = ?)"} AND COALESCE(groupe_code, '') <> ''
        GROUP BY etudiant_id`).all(...(cours ? [annee, cours] : [annee, Number(ue), annee]))) m.set(g.etudiant_id, g.g);
  } catch { /* pas de répartition */ }
  return m;
}

export function lirePlan(annee, session, ue, cours) {
  migrerPlages();
  const l = db.prepare('SELECT * FROM epreuve_plan WHERE annee_scolaire = ? AND session = ? AND ue_num = ? AND cours_code = ?')
    .get(annee, Number(session) === 2 ? 2 : 1, Number(ue), String(cours || ''));
  if (!l) return null;
  let reglages = {}; try { reglages = JSON.parse(l.reglages); } catch { reglages = {}; }
  return { reglages: normaliser(reglages), fixe_le: l.fixe_le, fixe_par: l.fixe_par, maj_le: l.maj_le, maj_par: l.maj_par };
}

export function garderPlan(annee, session, ue, cours, reglages, par, fixe = false) {
  migrerPlages();
  const r = normaliser(reglages);
  db.prepare(`INSERT INTO epreuve_plan (annee_scolaire, session, ue_num, cours_code, reglages, maj_par, maj_le${fixe ? ', fixe_le, fixe_par' : ''})
    VALUES (?,?,?,?,?,?,datetime('now')${fixe ? ", datetime('now'), ?" : ''})
    ON CONFLICT(annee_scolaire, session, ue_num, cours_code) DO UPDATE SET reglages = excluded.reglages, maj_par = excluded.maj_par, maj_le = excluded.maj_le
    ${fixe ? ', fixe_le = excluded.fixe_le, fixe_par = excluded.fixe_par' : ''}`)
    .run(annee, Number(session) === 2 ? 2 : 1, Number(ue), String(cours || ''), JSON.stringify(r), par || null, ...(fixe ? [par || null] : []));
  return r;
}

/** Le calcul pour une épreuve réelle (les étudiants de l'épreuve, leurs groupes). */
export async function calculerEpreuve(annee, session, ue, cours, reglages) {
  const etudiants = await etudiantsDeLEpreuve(annee, session, ue, cours);
  return { etudiants, ...calculer(reglages, etudiants, groupesDesEtudiants(annee, ue, cours)) };
}

/** « Fixer les plages » : les passages de l'épreuve sont REMPLACÉS par ceux du plan, chacun avec l'heure de ses étudiants. */
export async function fixer(annee, session, ue, cours, reglages, par) {
  const x = await calculerEpreuve(annee, session, ue, cours, reglages);
  const r = x.reglages;
  if (!r.jours.length) return { erreur: 'Ajoutez au moins un jour, avec ses heures.' };
  if (x.non_places.length) return { erreur: `${x.non_places.length} étudiant(s) sans plage : ajoutez un jour, allongez les heures ou un jury.` };
  if (r.forme === 'vagues' && x.manque_local) return { erreur: 'Un écrit par vagues demande les places de chaque local.' };
  // Un passage par jour et par jury (oral), par vague et par local (écrit).
  const groupes = new Map();
  for (const p of x.plages) {
    if (!p.etudiants.length) continue;
    const k = r.forme === 'oral' ? `${p.date}|${p.jury}` : `${p.date}|${p.de}|${p.jury}`;
    if (!groupes.has(k)) groupes.set(k, []);
    groupes.get(k).push(p);
  }
  const passages = [], heures = [];
  for (const l of groupes.values()) {
    const p0 = l[0];
    // Même partie pour tous : jurys et vagues ne sont pas des parties (sinon chaque étudiant manquerait à « jury 2 »).
    passages.push({ partie: r.partie, date: p0.date, heure: p0.de, local: p0.local, mode: 'main',
      etudiants: l.flatMap(p => p.etudiants) });
    heures.push(l.flatMap(p => p.etudiants.map(id => ({ etudiant_id: id, de: p.de, a: p.a }))));
  }
  const res = enregistrer(annee, session, ue, cours, passages, par, heures);
  if (res.erreur) return res;
  garderPlan(annee, session, ue, cours, r, par, true);
  return { passages: passages.length, etudiants: x.besoin };
}
