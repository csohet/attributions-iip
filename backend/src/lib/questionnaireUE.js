// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) LE QUESTIONNAIRE DE SATISFACTION DE FIN D'UE (3.5.830, idée tirée d'Hyperplanning, maquette validée par Charles le
// 30 novembre 2026 : « l'étudiant répond dans son espace, la Qualité lit » ; preuve directe pour l'AEQES 2028-2029 — ce qui n'est pas
// recueilli en 2026-2027 ne se rattrape pas).
//   · UN MODÈLE de questions pour l'école (Gestion → Qualité → Questionnaires) : échelles de 1 à 5 et réponses libres.
//   · OUVERT à la fermeture de l'UE : pendant 21 jours après `organisation_ue.date_fin` (la dernière organisation qui ferme).
//   · ANONYME : le portail garde QUI a répondu (pour ne pas répondre deux fois) et n'envoie à Lucie que les réponses, sans nom.
//     Lucie ne sait jamais qui a répondu quoi.
//   · LU par la Qualité (toutes les UE), la coordination (ses sections), l'enseignant (ses UE) ; moins de 5 réponses : rien n'est
//     montré, pour garder l'anonymat.
import db from '../db/index.js';

export const DUREE_OUVERTURE = 21;
export const SEUIL_ANONYMAT = 5;
export const MODELE_DEFAUT = {
  titre: 'Votre avis sur l’unité',
  questions: [
    { id: 'q1', type: 'echelle', texte: 'Les objectifs de l’unité étaient clairs.' },
    { id: 'q2', type: 'echelle', texte: 'Les cours m’ont aidé à atteindre ces objectifs.' },
    { id: 'q3', type: 'echelle', texte: 'L’évaluation correspondait à ce qui a été enseigné.' },
    { id: 'q4', type: 'echelle', texte: 'L’organisation (horaire, locaux, supports) était satisfaisante.' },
    { id: 'q5', type: 'libre', texte: 'Ce que je garderais, ce que je changerais :' },
  ],
};

export function migrerQuestionnaires(base = db) {
  base.exec(`CREATE TABLE IF NOT EXISTS questionnaire_modele (id INTEGER PRIMARY KEY CHECK (id = 1), titre TEXT NOT NULL,
      questions TEXT NOT NULL, maj_le TEXT DEFAULT (datetime('now')), maj_par TEXT);
    CREATE TABLE IF NOT EXISTS questionnaire_reponse (id INTEGER PRIMARY KEY AUTOINCREMENT, cle TEXT NOT NULL, ue_num INTEGER NOT NULL,
      annee_scolaire TEXT NOT NULL, reponses TEXT NOT NULL, ref_portail INTEGER UNIQUE, recu_le TEXT DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS idx_qr_ue ON questionnaire_reponse(annee_scolaire, ue_num);`);
}

export function modele() {
  migrerQuestionnaires();
  const m = db.prepare('SELECT titre, questions, maj_le, maj_par FROM questionnaire_modele WHERE id = 1').get();
  if (!m) return { ...MODELE_DEFAUT, defaut: true };
  let questions = []; try { questions = JSON.parse(m.questions); } catch { /* */ }
  return { titre: m.titre, questions, maj_le: m.maj_le, maj_par: m.maj_par };
}

export function ecrireModele({ titre, questions }, par) {
  migrerQuestionnaires();
  const t = String(titre || '').trim().slice(0, 200) || MODELE_DEFAUT.titre;
  const qs = (Array.isArray(questions) ? questions : []).map((q, i) => ({
    id: /^[a-z0-9_]{1,20}$/i.test(q.id || '') ? q.id : `q${i + 1}`,
    type: q.type === 'libre' ? 'libre' : 'echelle',
    texte: String(q.texte || '').trim().slice(0, 300),
  })).filter(q => q.texte);
  if (!qs.length) throw Object.assign(new Error('Au moins une question.'), { statut: 400 });
  if (qs.length > 12) throw Object.assign(new Error('Douze questions au plus : un questionnaire long n’est pas rempli.'), { statut: 400 });
  if (new Set(qs.map(q => q.id)).size !== qs.length) throw Object.assign(new Error('Deux questions ont le même identifiant.'), { statut: 400 });
  db.prepare(`INSERT INTO questionnaire_modele (id, titre, questions, maj_le, maj_par) VALUES (1, ?, ?, datetime('now'), ?)
    ON CONFLICT(id) DO UPDATE SET titre = excluded.titre, questions = excluded.questions, maj_le = excluded.maj_le, maj_par = excluded.maj_par`)
    .run(t, JSON.stringify(qs), par || null);
  return modele();
}

const iso = d => d.toISOString().slice(0, 10);
const plus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return iso(x); };

/** Les UE dont le questionnaire est ouvert aujourd'hui : fermées depuis 0 à 21 jours (la dernière organisation qui ferme). */
export function uesOuvertes(annee, jour = iso(new Date())) {
  let l = [];
  try {
    l = db.prepare(`SELECT ue_num, MAX(date_fin) fin FROM organisation_ue WHERE annee_scolaire = ? AND date_fin IS NOT NULL GROUP BY ue_num`).all(annee);
  } catch { return []; }
  return l.filter(x => x.fin <= jour && plus(x.fin, DUREE_OUVERTURE) >= jour)
    .map(x => ({ ue_num: x.ue_num, ferme_le: plus(x.fin, DUREE_OUVERTURE), cle: `${annee}|${x.ue_num}` }));
}

/** Ce que l'espace de l'étudiant reçoit : les questionnaires ouverts des UE où il est inscrit (sans ses réponses, que Lucie n'a pas). */
export function questionnairesPortail(e, annee) {
  const ouvertes = uesOuvertes(annee);
  if (!ouvertes.length) return [];
  const siennes = new Set(db.prepare('SELECT ue_num FROM etudiant_inscription WHERE etudiant_id = ? AND annee_scolaire = ?').all(e.id, annee).map(x => x.ue_num));
  const m = modele();
  const nom = db.prepare('SELECT ue_nom FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1');
  return ouvertes.filter(o => siennes.has(o.ue_num)).map(o => ({ ...o, annee, ue_nom: nom.get(o.ue_num, annee)?.ue_nom || '', titre: m.titre, questions: m.questions }));
}

/** Les réponses relevées au portail (anonymes). Une réponse ne s'écrit qu'une fois (ref_portail). */
export function recevoirReponses(liste) {
  migrerQuestionnaires();
  const ok = [];
  const ins = db.prepare(`INSERT OR IGNORE INTO questionnaire_reponse (cle, ue_num, annee_scolaire, reponses, ref_portail) VALUES (?,?,?,?,?)`);
  const qs = new Map(modele().questions.map(q => [q.id, q]));
  db.transaction(() => {
    for (const r of liste || []) {
      let rep = {}; try { rep = JSON.parse(r.reponses || '{}'); } catch { /* */ }
      const propre = {};
      for (const [k, v] of Object.entries(rep)) {
        const q = qs.get(k); if (!q) continue;
        if (q.type === 'echelle') { const n = Number(v); if (n >= 1 && n <= 5) propre[k] = Math.round(n); }
        else { const t = String(v || '').trim().slice(0, 2000); if (t) propre[k] = t; }
      }
      const [annee, ue] = String(r.cle || '').split('|');
      if (annee && Number(ue)) ins.run(r.cle, Number(ue), annee, JSON.stringify(propre), Number(r.id) || null);
      ok.push(Number(r.id));
    }
  })();
  return ok;
}

/** Les résultats d'une année : par UE, le nombre de réponses, les inscrits, la moyenne de chaque échelle et les textes libres.
 *  `ues` borne la lecture (coordination : ses sections ; enseignant : ses UE). Moins de 5 réponses : seulement le nombre. */
export function resultats(annee, ues = null) {
  migrerQuestionnaires();
  const m = modele();
  const rows = db.prepare('SELECT ue_num, reponses FROM questionnaire_reponse WHERE annee_scolaire = ?').all(annee)
    .filter(r => !ues || ues.has(r.ue_num));
  const parUE = new Map();
  for (const r of rows) { if (!parUE.has(r.ue_num)) parUE.set(r.ue_num, []); try { parUE.get(r.ue_num).push(JSON.parse(r.reponses)); } catch { /* */ } }
  const ouvertes = new Map(uesOuvertes(annee).map(o => [o.ue_num, o]));
  for (const u of ouvertes.keys()) if ((!ues || ues.has(u)) && !parUE.has(u)) parUE.set(u, []);
  const nom = db.prepare('SELECT ue_nom, section FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1');
  const inscrits = db.prepare('SELECT COUNT(DISTINCT etudiant_id) n FROM etudiant_inscription WHERE ue_num = ? AND annee_scolaire = ?');
  const out = [...parUE.entries()].map(([ue, reps]) => {
    const u = nom.get(ue, annee) || {};
    const base = { ue_num: ue, ue_nom: u.ue_nom || '', section: u.section || '', reponses: reps.length, inscrits: inscrits.get(ue, annee).n,
      ouvert_jusqu_au: ouvertes.get(ue)?.ferme_le || null };
    if (reps.length < SEUIL_ANONYMAT) return { ...base, masque: true };
    const questions = m.questions.map(q => {
      const vals = reps.map(r => r[q.id]).filter(v => v !== undefined && v !== null && v !== '');
      if (q.type === 'echelle') {
        const n = vals.map(Number).filter(Boolean);
        const dist = [1, 2, 3, 4, 5].map(k => n.filter(v => v === k).length);
        return { id: q.id, texte: q.texte, type: q.type, n: n.length, moyenne: n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length * 10) / 10 : null, distribution: dist };
      }
      return { id: q.id, texte: q.texte, type: q.type, n: vals.length, textes: vals.map(String) };
    });
    const ech = questions.filter(q => q.type === 'echelle' && q.moyenne != null);
    return { ...base, masque: false, questions, moyenne: ech.length ? Math.round(ech.reduce((a, q) => a + q.moyenne, 0) / ech.length * 10) / 10 : null };
  }).sort((a, b) => a.ue_num - b.ue_num);
  return { annee, seuil: SEUIL_ANONYMAT, duree: DUREE_OUVERTURE, modele: m, ues: out };
}
