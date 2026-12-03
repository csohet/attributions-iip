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
  // LES PRÉFÉRENCES DE L'ÉTUDIANT (3.5.939) : le plan s'ouvre aux choix (date limite dans les réglages) ; chacun classe trois moments.
  for (const c of ['choix_ouvert_le TEXT', 'choix_ouvert_par TEXT', 'choix_etudiants TEXT']) { try { db.exec(`ALTER TABLE epreuve_plan ADD COLUMN ${c}`); } catch { /* déjà là */ } }
  db.exec(`CREATE TABLE IF NOT EXISTS epreuve_choix (
    annee_scolaire TEXT NOT NULL, session INTEGER NOT NULL, ue_num INTEGER NOT NULL, cours_code TEXT NOT NULL DEFAULT '',
    etudiant_id INTEGER NOT NULL, choix TEXT NOT NULL, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (annee_scolaire, session, ue_num, cours_code, etudiant_id))`);
  pret = true;
}

const min = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const hhmm = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const borne = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const ORDRES = ['alpha', 'groupes', 'hasard', 'choix'];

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
    choix_jusqu_au: /^\d{4}-\d{2}-\d{2}$/.test(String(r.choix_jusqu_au || '')) ? r.choix_jusqu_au : null,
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
/** Les MOMENTS qu'un étudiant peut classer : une demi-journée (matin, après-midi) d'un jour. Pur. */
export const demi = de => (min(de) < 12 * 60 ? 'matin' : 'après-midi');
export function moments(plages, forme) {
  const m = new Map();
  for (const p of plages) {
    if (p.bloquee) continue;
    const cle = `${p.date}|${demi(p.de) === 'matin' ? 'am' : 'pm'}`;
    if (!m.has(cle)) m.set(cle, { cle, date: p.date, demi: demi(p.de), places: 0, de: p.de, a: p.a });
    const x = m.get(cle);
    x.places += forme === 'vagues' ? Math.max(0, p.places) : 1;
    if (p.de < x.de) x.de = p.de; if (p.a > x.a) x.a = p.a;
  }
  return [...m.values()].sort((a, b) => a.cle.localeCompare(b.cle));
}

const parNom = (a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr', { sensitivity: 'base' });

/** Le calcul : les créneaux, l'ordre des étudiants, chacun à sa plage, puis les échanges faits à la main. Pur. */
export function calculer(reglages, etudiants, groupeDe = new Map(), choix = new Map()) {
  const r = normaliser(reglages);
  const { plages, pauses } = creneaux(r);
  let ordre = [...etudiants].sort(parNom);
  if (r.ordre === 'hasard') ordre = melange(ordre, r.graine);
  if (r.ordre === 'groupes') ordre.sort((a, b) => String(groupeDe.get(a.id) || '~').localeCompare(String(groupeDe.get(b.id) || '~'), 'fr', { numeric: true }) || parNom(a, b));
  const libres = plages.filter(p => !p.bloquee);
  for (const p of plages) p.etudiants = [];
  const cap = p => (r.forme === 'vagues' ? Math.max(0, p.places) : 1);
  let i = 0, satisfaction = null;
  if (r.ordre === 'choix') {
    /* LES PRÉFÉRENCES (3.5.939) : tour 1, les premiers choix ; un moment trop demandé se départage au tirage (la graine) ; les
       perdants passent à leur deuxième choix, puis au troisième ; enfin ceux qui n'ont pas choisi, ou rien obtenu, de A à Z dans
       les places qui restent. Dans un moment, les plages se remplissent de A à Z. */
    const ms = moments(plages, r.forme), reste = new Map(ms.map(x => [x.cle, x.places]));
    const tirage = melange([...etudiants].sort(parNom), r.graine), place = new Map();
    satisfaction = { 1: 0, 2: 0, 3: 0, sans_choix: 0, autre: 0 };
    for (let rang = 0; rang < 3; rang++) {
      for (const e of tirage) {
        if (place.has(e.id)) continue;
        const k = (choix.get(e.id) || [])[rang];
        if (k && (reste.get(k) || 0) > 0) { place.set(e.id, k); reste.set(k, reste.get(k) - 1); satisfaction[rang + 1] += 1; }
      }
    }
    for (const e of [...etudiants].sort(parNom)) {
      if (place.has(e.id)) continue;
      const k = ms.find(x => reste.get(x.cle) > 0)?.cle;
      if (!k) continue;
      place.set(e.id, k); reste.set(k, reste.get(k) - 1);
      if ((choix.get(e.id) || []).length) satisfaction.autre += 1; else satisfaction.sans_choix += 1;
    }
    const files = new Map(ms.map(x => [x.cle, [...etudiants].filter(e => place.get(e.id) === x.cle).sort(parNom)]));
    for (const p of libres) {
      const f = files.get(`${p.date}|${demi(p.de) === 'matin' ? 'am' : 'pm'}`) || [];
      while (p.etudiants.length < cap(p) && f.length) p.etudiants.push(f.shift().id);
    }
    ordre = [...etudiants.filter(e => !place.has(e.id))].sort(parNom);
  } else {
    for (const p of libres) {
      while (p.etudiants.length < cap(p) && i < ordre.length) p.etudiants.push(ordre[i++].id);
    }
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
  const non_places = (r.ordre === 'choix' ? ordre : ordre.slice(i)).map(e => e.id);
  const derniere = [...plages].reverse().find(p => p.etudiants.length);
  return { reglages: r, plages, pauses, places, besoin: etudiants.length, non_places,
    fin: derniere ? { date: derniere.date, a: derniere.a } : null,
    manque_local: r.forme === 'vagues' && r.jurys.some(j => !j.places), satisfaction,
    moments: moments(plages, r.forme).map(x => ({ ...x, libelle: libelleMoment(x) })) };
}

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export function libelleMoment(x) {
  const d = new Date(`${x.date}T12:00:00`);
  return `${JOURS[d.getDay()]} ${x.date.slice(8, 10)}/${x.date.slice(5, 7)}, ${x.demi} (${x.de} – ${x.a})`;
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
  const n = db.prepare('SELECT COUNT(*) n FROM epreuve_choix WHERE annee_scolaire = ? AND session = ? AND ue_num = ? AND cours_code = ?')
    .get(l.annee_scolaire, l.session, l.ue_num, l.cours_code).n;
  let inv = []; try { inv = JSON.parse(l.choix_etudiants || '[]'); } catch { inv = []; }
  return { reglages: normaliser(reglages), fixe_le: l.fixe_le, fixe_par: l.fixe_par, maj_le: l.maj_le, maj_par: l.maj_par,
    choix_ouvert_le: l.choix_ouvert_le, choix_ouvert_par: l.choix_ouvert_par, choix_recus: n, choix_invites: inv.length };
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
  return { etudiants, ...calculer(reglages, etudiants, groupesDesEtudiants(annee, ue, cours), choixDe(annee, session, ue, cours)) };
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

/* ── LES PRÉFÉRENCES DE L'ÉTUDIANT (3.5.939, Charles : « l'étudiant choisit dans son espace » ; tranché : il classe ses
   préférences et Lucie répartit). Le plan s'ouvre aux choix (« Ouvrir aux étudiants », date limite) : chaque étudiant de l'épreuve
   reçoit un message et classe jusqu'à trois moments (demi-journées) dans Mes démarches → Mes examens, jusqu'à la date limite.
   « Fixer les plages » répartit alors (calculer, ordre « choix »). ── */
export function choixDe(annee, session, ue, cours) {
  migrerPlages();
  const m = new Map();
  for (const c of db.prepare('SELECT etudiant_id, choix FROM epreuve_choix WHERE annee_scolaire = ? AND session = ? AND ue_num = ? AND cours_code = ?')
    .all(annee, Number(session) === 2 ? 2 : 1, Number(ue), String(cours || ''))) { try { m.set(c.etudiant_id, JSON.parse(c.choix)); } catch { /* */ } }
  return m;
}
const aujourdHui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
const intituleEpreuve = (annee, ue, cours) => (cours
  ? `${cours} ${db.prepare('SELECT cours_nom FROM cours WHERE cours_code = ? AND annee_scolaire = ? LIMIT 1').get(cours, annee)?.cours_nom || ''}`
  : `UE ${ue} ${db.prepare('SELECT ue_nom FROM ue WHERE ue_num = ? ORDER BY (annee_scolaire = ?) DESC LIMIT 1').get(Number(ue), annee)?.ue_nom || ''}`).trim();

/** Ouvrir aux étudiants : les réglages gardés, la liste des étudiants figée, un message à chacun. */
export async function ouvrirChoix(annee, session, ue, cours, reglages, user, par) {
  const x = await calculerEpreuve(annee, session, ue, cours, { ...reglages, ordre: 'choix' });
  const r = x.reglages;
  if (!r.jours.length) return { erreur: 'Ajoutez au moins un jour, avec ses heures.' };
  if (!r.choix_jusqu_au || r.choix_jusqu_au < aujourdHui()) return { erreur: 'Indiquez une date limite des choix, aujourd’hui ou plus tard.' };
  if (r.choix_jusqu_au >= r.jours[0].date) return { erreur: 'La date limite des choix doit précéder le premier jour d’examen.' };
  if (x.non_places.length) return { erreur: `${x.non_places.length} étudiant(s) n’auraient pas de plage : ajoutez un jour, allongez les heures ou un jury.` };
  if (!x.etudiants.length) return { erreur: 'Aucun étudiant à cet examen.' };
  garderPlan(annee, session, ue, cours, r, par);
  db.prepare(`UPDATE epreuve_plan SET choix_ouvert_le = datetime('now'), choix_ouvert_par = ?, choix_etudiants = ?
    WHERE annee_scolaire = ? AND session = ? AND ue_num = ? AND cours_code = ?`)
    .run(par || null, JSON.stringify(x.etudiants.map(e => e.id)), annee, Number(session) === 2 ? 2 : 1, Number(ue), String(cours || ''));
  const fr = d => d.split('-').reverse().join('/');
  const corps = [`L’examen ${intituleEpreuve(annee, ue, cours)}${r.partie ? ` (${r.partie})` : ''} se passe ${r.forme === 'oral' ? 'à l’oral, un étudiant à la fois' : 'par vagues'}, sur plusieurs moments.`,
    `Classez jusqu’à trois moments qui vous conviennent, avant le ${fr(r.choix_jusqu_au)} : Mes démarches → Mes examens.`,
    'Lucie répartit ensuite les étudiants selon leurs préférences ; quand un moment est trop demandé, un tirage au sort départage. Votre heure de passage paraîtra dans « Mes prochains examens ».'].join('\n\n');
  let prevenus = 0;
  try {
    const { envoyer } = await import('./messagesEtudiants.js');
    const t = envoyer({ objet: `Examen — choisissez votre moment (${cours || `UE ${ue}`})`, corps, critere: { etudiants: x.etudiants.map(e => e.id) },
      importance: 'important', icone: 'calendrier' }, user, par, annee);
    prevenus = t.n || 0;
  } catch (e) { console.error('[plages] message :', e.message); }
  import('./portailSync.js').then(m => m.deposerBientot?.()).catch(() => {});
  return { ok: true, etudiants: x.etudiants.length, prevenus };
}

/** Pour l'espace de l'étudiant : les examens ouverts aux choix qui le concernent, leurs moments, ses choix. */
export function choixPourEtudiant(etudId) {
  migrerPlages();
  const auj = aujourdHui(), out = [];
  for (const l of db.prepare("SELECT * FROM epreuve_plan WHERE choix_ouvert_le IS NOT NULL AND (fixe_le IS NULL OR fixe_le < choix_ouvert_le)").all()) {
    let inv = []; try { inv = JSON.parse(l.choix_etudiants || '[]'); } catch { inv = []; }
    if (!inv.includes(Number(etudId))) continue;
    let r; try { r = normaliser(JSON.parse(l.reglages)); } catch { continue; }
    if (r.ordre !== 'choix' || !r.choix_jusqu_au || r.choix_jusqu_au < auj) continue;
    const mien = db.prepare('SELECT choix FROM epreuve_choix WHERE annee_scolaire = ? AND session = ? AND ue_num = ? AND cours_code = ? AND etudiant_id = ?')
      .get(l.annee_scolaire, l.session, l.ue_num, l.cours_code, Number(etudId));
    out.push({ cle: `${l.annee_scolaire}|${l.session}|${l.ue_num}|${l.cours_code}`, session: l.session, ue_num: l.ue_num, cours_code: l.cours_code,
      intitule: intituleEpreuve(l.annee_scolaire, l.ue_num, l.cours_code), partie: r.partie || null, forme: r.forme, jusqu_au: r.choix_jusqu_au,
      moments: moments(creneaux(r).plages, r.forme).map(x => ({ cle: x.cle, libelle: libelleMoment(x) })),
      mes_choix: mien ? JSON.parse(mien.choix) : [] });
  }
  return out;
}

/** Un choix venu de l'espace (relevé par Lucie) : jugé ici — examen ouvert, étudiant invité, date limite, moments connus. */
export function recevoirChoix(etudId, cle, choix, par) {
  const offre = choixPourEtudiant(etudId).find(x => x.cle === String(cle));
  if (!offre) return { erreur: 'Ce choix n’est plus ouvert (date limite passée, ou plages déjà fixées).' };
  const connus = new Set(offre.moments.map(m => m.cle));
  const l = [...new Set((Array.isArray(choix) ? choix : []).map(String))].filter(c => connus.has(c)).slice(0, 3);
  if (!l.length) return { erreur: 'Choisissez au moins un moment.' };
  const [annee, session, ue, cours] = String(cle).split('|');
  db.prepare(`INSERT INTO epreuve_choix (annee_scolaire, session, ue_num, cours_code, etudiant_id, choix, maj_par, maj_le) VALUES (?,?,?,?,?,?,?, datetime('now'))
    ON CONFLICT(annee_scolaire, session, ue_num, cours_code, etudiant_id) DO UPDATE SET choix = excluded.choix, maj_par = excluded.maj_par, maj_le = excluded.maj_le`)
    .run(annee, Number(session), Number(ue), cours || '', Number(etudId), JSON.stringify(l), par || null);
  return { ok: true, resultat: `Choix enregistré : ${l.map(c => offre.moments.find(m => m.cle === c)?.libelle).join(' ; ')}.` };
}
