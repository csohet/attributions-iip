// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES PLACES, LES PÉRIODES, LE PARCOURS ET LA CHARGE DES STAGES.
   - Une PÉRIODE DE STAGE (stage_periode) : pour une section et une année, « Stage n » d'une année d'études (bloc), avec ses dates
     PAR CLASSE, rattachée à l'UE de stage qui la porte (l'organisation de l'UE : org 1 = GR1, org 2 = B/C…). Un stage peut la porter (stage.periode_id).
   - Un SERVICE est un lieu (stage_lieu, un service par ligne) : sa catégorie (secteur : hôpital, maison de repos, revalidation),
     les années d'études qu'il accueille (annees_accueil « 1,2,3 »), ses places par période (places_periode), les numéros de
     stage où il accueille (stages_admis, vide = tous), et la superviseure qui le suit (superviseur_id).
   - Les places se comptent par dates : les stages d'un service qui chevauchent la période, toutes classes confondues (les classes
     se partagent les places).
   - La RÈGLE DE PARCOURS (stage_regle_parcours), par section, année et bloc : « minimum » (au moins n stages par catégorie) ou
     « séquence » (pour le stage k, les catégories admises). Lucie SIGNALE, elle ne refuse pas.
   - La CHARGE d'une superviseure : ses périodes attribuées sur les cours de stage de la section ; 60 périodes = 4 étudiants par
     an (15 par étudiant, soit 15/11 par semaine de stage) ; au plus 2 étudiants EN MÊME TEMPS par tranche de 60 périodes. */
import db from '../db/index.js';

export const PERIODES_PAR_ETUDIANT = 15;
export const SEMAINES_STAGE = 11;
export const TRANCHE = 60;
export const MAX_PAR_TRANCHE = 2;
export const CATEGORIES = { hopital: 'Hôpital', mr: 'Maison de repos', revalidation: 'Revalidation', autre: 'Autre' };

export function migrerPlaces(dbx = db) {
  for (const col of ['annees_accueil TEXT', 'places_periode INTEGER', 'stages_admis TEXT', 'superviseur_id INTEGER']) {
    try { dbx.exec(`ALTER TABLE stage_lieu ADD COLUMN ${col}`); } catch { /* déjà là */ }
  }
  try { dbx.exec('ALTER TABLE stage ADD COLUMN periode_id INTEGER'); } catch { /* déjà là */ }
  dbx.exec(`CREATE TABLE IF NOT EXISTS stage_periode (id INTEGER PRIMARY KEY AUTOINCREMENT, annee_scolaire TEXT NOT NULL, section TEXT NOT NULL,
      ue_num INTEGER, bloc INTEGER NOT NULL DEFAULT 1, numero INTEGER NOT NULL, org INTEGER NOT NULL DEFAULT 1, classe TEXT, date_debut TEXT, date_fin TEXT,
      maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')), UNIQUE (annee_scolaire, section, bloc, numero, org));
    CREATE TABLE IF NOT EXISTS stage_regle_parcours (annee_scolaire TEXT NOT NULL, section TEXT NOT NULL, bloc INTEGER NOT NULL,
      regle TEXT NOT NULL, maj_par TEXT, maj_le TEXT DEFAULT (datetime('now')), PRIMARY KEY (annee_scolaire, section, bloc));`);
}

/** La catégorie d'un service, lue de son secteur. */
export function categorieDe(secteur) {
  const s = String(secteur || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/hopital|hospital|clinique|chu\b/.test(s)) return 'hopital';
  if (/maison de repos|\bmrs?\b|repos et de soins|residence/.test(s)) return 'mr';
  if (/revalid|readapt|\bcrg\b|\breva\b/.test(s)) return 'revalidation';
  return 'autre';
}
const liste = t => String(t || '').split(/[,;\s]+/).map(x => Number(x)).filter(n => n > 0);
const chevauche = (a1, a2, b1, b2) => !!(a1 && a2 && b1 && b2 && a1 <= b2 && b1 <= a2);
const actif = "COALESCE(s.statut, '') NOT IN ('annule', 'rompu')";

/* ── Périodes ─────────────────────────────────────────────────────────────────────────────────── */
export function periodes(annee, section) {
  migrerPlaces();
  return db.prepare(`SELECT * FROM stage_periode WHERE annee_scolaire = ? AND section = ? ORDER BY bloc, numero, org`).all(annee, section);
}
/** Remplacer les périodes d'une section pour l'année. Une période qui porte des stages ne disparaît pas (elle est nommée). */
export function ecrirePeriodes(annee, section, lignes, auteur) {
  migrerPlaces();
  const lues = [];
  for (const l of Array.isArray(lignes) ? lignes : []) {
    const p = { id: Number(l.id) || null, ue_num: Number(l.ue_num) || null, bloc: Number(l.bloc) || 1, numero: Number(l.numero), org: Number(l.org) || 1,
      classe: String(l.classe || '').trim().slice(0, 40) || null, date_debut: l.date_debut || null, date_fin: l.date_fin || null };
    if (!(p.numero > 0)) return { erreur: 'Chaque période a un numéro (Stage 1, 2, 3…).' };
    if (p.date_debut && p.date_fin && p.date_fin < p.date_debut) return { erreur: `Stage ${p.numero} (${p.classe || `org ${p.org}`}) : la fin précède le début.` };
    lues.push(p);
  }
  const cles = new Set();
  for (const p of lues) { const k = `${p.bloc}|${p.numero}|${p.org}`; if (cles.has(k)) return { erreur: `Deux périodes « bloc ${p.bloc}, stage ${p.numero}, org ${p.org} ».` }; cles.add(k); }
  const gardees = new Set(lues.filter(p => p.id).map(p => p.id));
  const avant = periodes(annee, section);
  const portees = avant.filter(p => !gardees.has(p.id) && db.prepare('SELECT 1 FROM stage WHERE periode_id = ?').get(p.id));
  if (portees.length) return { erreur: `Des stages portent ${portees.map(p => `le stage ${p.numero} (${p.classe || `org ${p.org}`})`).join(', ')} : ces périodes ne se retirent pas.` };
  db.transaction(() => {
    for (const p of avant) if (!gardees.has(p.id)) db.prepare('DELETE FROM stage_periode WHERE id = ?').run(p.id);
    for (const p of lues) {
      if (p.id && avant.some(x => x.id === p.id)) {
        db.prepare(`UPDATE stage_periode SET ue_num = ?, bloc = ?, numero = ?, org = ?, classe = ?, date_debut = ?, date_fin = ?, maj_par = ?, maj_le = datetime('now') WHERE id = ?`)
          .run(p.ue_num, p.bloc, p.numero, p.org, p.classe, p.date_debut, p.date_fin, auteur, p.id);
        db.prepare('UPDATE stage SET date_debut = COALESCE(?, date_debut), date_fin = COALESCE(?, date_fin) WHERE periode_id = ?').run(p.date_debut, p.date_fin, p.id);
      } else {
        db.prepare(`INSERT INTO stage_periode (annee_scolaire, section, ue_num, bloc, numero, org, classe, date_debut, date_fin, maj_par) VALUES (?,?,?,?,?,?,?,?,?,?)`)
          .run(annee, section, p.ue_num, p.bloc, p.numero, p.org, p.classe, p.date_debut, p.date_fin, auteur);
      }
    }
  })();
  return { ok: true, periodes: periodes(annee, section) };
}

/* ── Règle de parcours ─────────────────────────────────────────────────────────────────────────── */
export function regles(annee, section) {
  migrerPlaces();
  return db.prepare('SELECT bloc, regle FROM stage_regle_parcours WHERE annee_scolaire = ? AND section = ? ORDER BY bloc').all(annee, section)
    .map(x => { let r = null; try { r = JSON.parse(x.regle); } catch { r = null; } return { bloc: x.bloc, regle: r }; }).filter(x => x.regle);
}
/** Lire une règle : { type: 'minimum', min: { hopital: 1, mr: 1 } } ou { type: 'sequence', etapes: [['mr'], ['mr'], ['hopital','revalidation']] }. */
export function lireRegle(r) {
  if (r?.type === 'minimum') {
    const min = {};
    for (const [k, v] of Object.entries(r.min || {})) if (CATEGORIES[k] && Number(v) > 0) min[k] = Math.min(10, Math.floor(Number(v)));
    if (!Object.keys(min).length) return { erreur: 'Un minimum porte sur au moins une catégorie.' };
    return { regle: { type: 'minimum', min } };
  }
  if (r?.type === 'sequence') {
    const etapes = (Array.isArray(r.etapes) ? r.etapes : []).map(e => (Array.isArray(e) ? e : []).filter(c => CATEGORIES[c]));
    if (!etapes.length || etapes.some(e => !e.length)) return { erreur: 'Chaque stage de la séquence admet au moins une catégorie.' };
    return { regle: { type: 'sequence', etapes } };
  }
  return { erreur: 'Règle inconnue : « au moins » ou « stage par stage ».' };
}
export function ecrireRegle(annee, section, bloc, r, auteur) {
  migrerPlaces();
  if (r == null) { db.prepare('DELETE FROM stage_regle_parcours WHERE annee_scolaire = ? AND section = ? AND bloc = ?').run(annee, section, bloc); return { ok: true }; }
  const x = lireRegle(r);
  if (x.erreur) return x;
  db.prepare(`INSERT INTO stage_regle_parcours (annee_scolaire, section, bloc, regle, maj_par) VALUES (?,?,?,?,?)
    ON CONFLICT(annee_scolaire, section, bloc) DO UPDATE SET regle = excluded.regle, maj_par = excluded.maj_par, maj_le = datetime('now')`)
    .run(annee, section, bloc, JSON.stringify(x.regle), auteur);
  return { ok: true };
}
/** Ce qu'une suite de stages [{ numero, categorie }] laisse en défaut face à la règle, sachant le nombre de périodes du parcours. */
export function ecartsParcours(regle, stages, total) {
  if (!regle) return [];
  const out = [];
  if (regle.type === 'sequence') {
    for (const s of stages) {
      const admis = regle.etapes[s.numero - 1];
      if (admis && !admis.includes(s.categorie)) out.push(`stage ${s.numero} : ${CATEGORIES[s.categorie] || s.categorie} au lieu de ${admis.map(c => CATEGORIES[c]).join(' ou ')}`);
    }
    return out;
  }
  const reste = Math.max(0, total - stages.length);
  let manque = 0;
  for (const [cat, n] of Object.entries(regle.min)) {
    const a = stages.filter(s => s.categorie === cat).length;
    if (a < n) { manque += n - a; if (!reste || manque > reste) out.push(`${n - a} stage(s) en ${CATEGORIES[cat].toLowerCase()} manquent`); }
  }
  if (out.length && reste && manque > reste) out.unshift(`plus assez de stages pour la règle (${reste} restant${reste > 1 ? 's' : ''})`);
  return out;
}

/* ── La charge des superviseures ───────────────────────────────────────────────────────────────── */
const lundi = d => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const plusJours = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function semainesDe(du, au) {
  if (!du || !au || au < du) return [];
  const out = [];
  for (let w = lundi(du); w <= au; w = plusJours(w, 7)) out.push(w);
  return out;
}
/** Les stages d'une section pour l'année, avec leur service et leur période. */
export function stagesDeSection(annee, section) {
  migrerPlaces();
  return db.prepare(`SELECT s.id, s.etudiant_id, s.lieu_id, s.professeur_id, s.date_debut, s.date_fin, s.periode_id, s.ue_num,
      l.secteur, l.superviseur_id, p.numero, p.bloc, p.org
    FROM stage s LEFT JOIN stage_lieu l ON l.id = s.lieu_id LEFT JOIN stage_periode p ON p.id = s.periode_id
    WHERE s.annee_scolaire = ? AND (s.section = ? OR (s.section IS NULL AND l.section = ?)) AND ${actif}`).all(annee, section, section);
}
/** La charge de chaque superviseure de la section : périodes attribuées sur ses cours de stage, capacité, simultanéité, usage. */
export function charge(annee, section, extra = []) {
  const cours = db.prepare(`SELECT DISTINCT c.cours_code FROM cours c JOIN ue u ON u.ue_num = c.ue_num AND u.annee_scolaire = c.annee_scolaire
    WHERE c.annee_scolaire = ? AND COALESCE(c.is_stage, 0) = 1 AND lower(u.section) = lower(?)`).all(annee, section).map(x => x.cours_code);
  const per = new Map();
  if (cours.length) {
    for (const a of db.prepare(`SELECT professeur_id, SUM(periodes_attribuees) p FROM attribution WHERE annee_scolaire = ? AND professeur_id IS NOT NULL
      AND code_cours IN (${cours.map(() => '?').join(',')}) GROUP BY professeur_id`).all(annee, ...cours)) per.set(a.professeur_id, a.p || 0);
  }
  const stages = [...stagesDeSection(annee, section), ...extra];
  const ids = new Set([...per.keys(), ...stages.map(s => s.professeur_id).filter(Boolean)]);
  const noms = db.prepare("SELECT TRIM(UPPER(nom) || ' ' || COALESCE(prenom, '')) n FROM professeur WHERE id = ?");
  return [...ids].map(pid => {
    const siens = stages.filter(s => s.professeur_id === pid && s.date_debut && s.date_fin);
    const parSemaine = new Map();
    let semainesEtu = 0;
    for (const s of siens) { const w = semainesDe(s.date_debut, s.date_fin); semainesEtu += w.length; for (const x of w) parSemaine.set(x, (parSemaine.get(x) || 0) + 1); }
    const periodesP = per.get(pid) || 0;
    const max = Math.floor(periodesP / TRANCHE) * MAX_PAR_TRANCHE;
    const utilisees = Math.round(semainesEtu * PERIODES_PAR_ETUDIANT / SEMAINES_STAGE);
    const pic = Math.max(0, ...parSemaine.values());
    const depassements = [...parSemaine.entries()].filter(([, n]) => n > max).map(([w, n]) => ({ semaine: w, n })).sort((a, b) => a.semaine.localeCompare(b.semaine));
    return { professeur_id: pid, nom: noms.get(pid)?.n || `#${pid}`, periodes: periodesP, etudiants_an: Math.floor(periodesP / PERIODES_PAR_ETUDIANT),
      max_simultane: max, stages: siens.length, pic, utilisees, utilisation: periodesP ? Math.round(utilisees / periodesP * 100) : null, depassements };
  }).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

/* ── Les signaux d'une affectation ─────────────────────────────────────────────────────────────── */
/** Les avertissements d'une affectation (étudiant, service, période, superviseure), compte tenu des stages déjà posés et de ceux du
 *  même lot (`autres`). Jamais bloquant. */
export function avertir({ annee, section, etudiantId, lieu, periode, professeurId, du, au, autres = [], stageId = null }) {
  const out = [];
  const tous = stagesDeSection(annee, section).filter(s => s.id !== stageId);
  const d1 = periode?.date_debut || du, d2 = periode?.date_fin || au;
  if (lieu) {
    if (periode && lieu.annees_accueil && !liste(lieu.annees_accueil).includes(periode.bloc)) out.push(`${nomLieu(lieu)} n'accueille pas la ${periode.bloc}${periode.bloc === 1 ? 're' : 'e'} année`);
    if (periode && lieu.stages_admis && !liste(lieu.stages_admis).includes(periode.numero)) out.push(`${nomLieu(lieu)} : seulement au stage ${liste(lieu.stages_admis).join(' ou ')}`);
    if (lieu.places_periode != null && d1 && d2) {
      const occ = [...tous, ...autres].filter(s => s.lieu_id === lieu.id && s.etudiant_id !== etudiantId && chevauche(s.date_debut, s.date_fin, d1, d2)).length + 1;
      if (occ > lieu.places_periode) out.push(`${nomLieu(lieu)} : ${occ} étudiants pour ${lieu.places_periode} place${lieu.places_periode > 1 ? 's' : ''}`);
    }
  }
  if (periode) {
    const r = regles(annee, section).find(x => x.bloc === periode.bloc)?.regle;
    if (r) {
      const siens = [...tous, ...autres].filter(s => s.etudiant_id === etudiantId && s.bloc === periode.bloc && s.numero && s.numero !== periode.numero)
        .map(s => ({ numero: s.numero, categorie: categorieDe(s.secteur) }));
      if (lieu) siens.push({ numero: periode.numero, categorie: categorieDe(lieu.secteur) });
      const total = new Set(periodes(annee, section).filter(p => p.bloc === periode.bloc && p.org === periode.org).map(p => p.numero)).size;
      for (const e of ecartsParcours(r, siens.sort((a, b) => a.numero - b.numero), total)) out.push(`parcours : ${e}`);
    }
  }
  if (professeurId && d1 && d2) {
    const ch = charge(annee, section, [...autres, { id: -1, etudiant_id: etudiantId, professeur_id: professeurId, date_debut: d1, date_fin: d2 }]
      .filter(s => s.id !== stageId)).find(c => c.professeur_id === professeurId);
    if (ch && ch.depassements.length) out.push(`${ch.nom} : ${ch.depassements[0].n} étudiants en même temps (au plus ${ch.max_simultane}) la semaine du ${ch.depassements[0].semaine.split('-').reverse().join('/')}`);
  }
  return out;
}
const nomLieu = l => [l.nom, l.service].filter(Boolean).join(' — ');

/** Le contrôle d'ensemble : places dépassées par service et par période, parcours en défaut par étudiant, charge. */
export function controle(annee, section) {
  const st = stagesDeSection(annee, section);
  const pers = periodes(annee, section);
  const lieux = db.prepare('SELECT * FROM stage_lieu WHERE COALESCE(section, ?) = ? AND actif = 1').all(section, section);
  const places = [];
  for (const l of lieux.filter(x => x.places_periode != null)) {
    for (const p of pers) {
      const n = st.filter(s => s.lieu_id === l.id && chevauche(s.date_debut, s.date_fin, p.date_debut, p.date_fin)).length;
      if (n > l.places_periode) places.push({ lieu: nomLieu(l), periode: `Stage ${p.numero}${p.classe ? ` · ${p.classe}` : ''}`, n, places: l.places_periode });
    }
  }
  const rs = regles(annee, section);
  const parcours = [];
  const noms = db.prepare("SELECT TRIM(UPPER(nom) || ' ' || COALESCE(prenom, '')) n FROM etudiant WHERE id = ?");
  for (const { bloc, regle } of rs) {
    const parEtu = new Map();
    for (const s of st.filter(x => x.bloc === bloc && x.numero)) { if (!parEtu.has(s.etudiant_id)) parEtu.set(s.etudiant_id, []); parEtu.get(s.etudiant_id).push(s); }
    for (const [eid, l] of parEtu) {
      const total = new Set(pers.filter(p => p.bloc === bloc && p.org === l[0].org).map(p => p.numero)).size;
      const e = ecartsParcours(regle, l.map(s => ({ numero: s.numero, categorie: categorieDe(s.secteur) })).sort((a, b) => a.numero - b.numero), total);
      if (e.length) parcours.push({ etudiant_id: eid, nom: noms.get(eid)?.n || `#${eid}`, bloc, ecarts: e });
    }
  }
  return { places, parcours: parcours.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), charge: charge(annee, section) };
}
