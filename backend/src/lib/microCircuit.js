// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE CIRCUIT D'UNE MICROCERTIFICATION, SES RÈGLES ET LA CONSERVATION DES DONNÉES (groupe de travail du 10 décembre 2026,
 * logigramme validé par Charles) :
 *   proposition (établissement) → contrôle des règles (automatique) → avis pédagogique (conseil des études)
 *   → validation (instance désignée) → publication au registre → délivrance → vérification par QR ;
 *   renvoi avec motif → retour à la proposition ; refus motivé → fin ; une modification du cahier des charges après validation
 *   crée une nouvelle version, qui repasse le contrôle, l'avis et la validation.
 * Les RÉGLAGES appartiennent à l'instance (aujourd'hui la direction) : qui valide, chaque règle « bloque », « signale » ou est
 * éteinte, et la durée de conservation des données civiles. Rien n'est en dur.
 * L'état se DÉDUIT du journal des décisions (`micro_decision`, en ajout seul) ; on ne le déclare pas.
 */
import db from '../db/index.js';

/* ── LES RÉGLAGES DE L'INSTANCE ─────────────────────────────────────────────────────────────────────────────── */
export const REGLES = [
  { cle: 'une_ue', titre: 'Au moins une unité d’enseignement capitalisable', fondement: 'Kit opérationnel : la microcertification s’appuie sur des UE du cadre réglementaire.', mode: 'bloque' },
  { cle: 'acquis', titre: 'Des acquis d’apprentissage rédigés', fondement: 'Recommandation du Conseil de l’UE (2022/C 243/02) : les acquis figurent sur l’attestation.', mode: 'bloque' },
  { cle: 'ects_max', titre: 'Au plus {valeur} ECTS (supérieur)', fondement: 'Kit opérationnel : au plus 9 crédits, le plus souvent 2 à 4.', mode: 'bloque', valeur: 9 },
  { cle: 'periodes_max', titre: 'Au plus {valeur} périodes élèves (secondaire)', fondement: 'À fixer par l’instance : le secondaire n’a pas d’ECTS.', mode: 'eteinte', valeur: 240 },
  { cle: 'niveaux', titre: 'Des UE d’un même niveau (pas de supérieur et de secondaire mêlés)', fondement: 'Question ouverte du groupe de travail : la combinaison d’UE de niveaux différents.', mode: 'signale' },
  { cle: 'archive', titre: 'Aucune UE dont le dossier est marqué « archivé »', fondement: 'Le dossier doit être en vigueur ; « archivé » n’est qu’une mention de la source, à vérifier.', mode: 'signale' },
  { cle: 'partenaire', titre: 'Un partenaire de formation identifié', fondement: 'Kit opérationnel, volet A : la demande du partenaire.', mode: 'signale' },
];
const MODES = ['bloque', 'signale', 'eteinte'];
const DEFAUT = { instance: 'La direction de l’établissement', avis: 'Le conseil des études', conservation_ans: 5,
  regles: Object.fromEntries(REGLES.map(r => [r.cle, { mode: r.mode, ...(r.valeur != null ? { valeur: r.valeur } : {}) }])) };

export function lireReglages() {
  let v = {};
  try { v = JSON.parse(db.prepare(`SELECT valeur FROM lucie_config WHERE cle = 'micro_reglages'`).get()?.valeur || '{}'); } catch { /* défaut */ }
  const regles = {};
  for (const r of REGLES) {
    const x = v.regles?.[r.cle] || {};
    regles[r.cle] = { mode: MODES.includes(x.mode) ? x.mode : DEFAUT.regles[r.cle].mode,
      ...(r.valeur != null ? { valeur: Number(x.valeur) > 0 ? Number(x.valeur) : r.valeur } : {}) };
  }
  const ans = Number(v.conservation_ans);
  return { instance: String(v.instance || DEFAUT.instance).slice(0, 120), avis: String(v.avis || DEFAUT.avis).slice(0, 120),
    conservation_ans: Number.isFinite(ans) && ans >= 1 && ans <= 50 ? Math.round(ans) : DEFAUT.conservation_ans, regles,
    catalogue: REGLES.map(({ cle, titre, fondement, valeur }) => ({ cle, titre, fondement, a_valeur: valeur != null })) };
}
export function ecrireReglages(entree, par) {
  const a = lireReglages(), e = entree || {};
  const regles = { ...a.regles };
  for (const r of REGLES) {
    const x = e.regles?.[r.cle]; if (!x) continue;
    if (x.mode != null && !MODES.includes(x.mode)) throw Object.assign(new Error('Mode inconnu.'), { status: 400 });
    regles[r.cle] = { mode: x.mode ?? regles[r.cle].mode, ...(r.valeur != null ? { valeur: Number(x.valeur) > 0 ? Number(x.valeur) : regles[r.cle].valeur } : {}) };
  }
  const n = { instance: e.instance != null ? String(e.instance).trim().slice(0, 120) || DEFAUT.instance : a.instance,
    avis: e.avis != null ? String(e.avis).trim().slice(0, 120) || DEFAUT.avis : a.avis,
    conservation_ans: e.conservation_ans != null ? Math.min(50, Math.max(1, Math.round(Number(e.conservation_ans) || DEFAUT.conservation_ans))) : a.conservation_ans,
    regles };
  db.prepare(`INSERT INTO lucie_config (cle, valeur) VALUES ('micro_reglages', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur`).run(JSON.stringify(n));
  db.prepare(`INSERT INTO micro_reglage_journal (detail, par) VALUES (?, ?)`).run(JSON.stringify(n), par || null);
  return lireReglages();
}

/* ── LE CONTRÔLE DES RÈGLES ─────────────────────────────────────────────────────────────────────────────────── */
const NIVEAU = n => (!n ? null : /^SU|sup/i.test(String(n)) ? 'supérieur' : 'secondaire');
/** Pour un projet : chaque règle active, respectée ou non, et ce qu'elle fait (bloque / signale). */
export function controlerRegles(projet, m) {
  const R = lireReglages().regles, d = m?.donnees || {};
  const ues = (projet?.dossiers || []).filter(x => x.type === 'ue');
  const niveaux = [...new Set(ues.map(x => NIVEAU(x.niveau)).filter(Boolean))];
  const sup = (d.charge?.niveau || 'sup') !== 'sec';
  const acquis = String(d.volet_c?.acquis_texte || '').trim() || (Array.isArray(d.volet_c?.acquis) && d.volet_c.acquis.some(a => String(a || '').trim()));
  const ects = m?.charge?.ects, per = projet?.totaux?.periodes;
  const out = [];
  const ajouter = (cle, ok, detail) => {
    const r = R[cle]; if (!r || r.mode === 'eteinte') return;
    const def = REGLES.find(x => x.cle === cle);
    out.push({ cle, titre: def.titre.replace('{valeur}', r.valeur ?? ''), fondement: def.fondement, mode: r.mode, ok, detail: ok ? '' : detail });
  };
  ajouter('une_ue', ues.length > 0, 'Aucune UE n’est retenue (étape 2).');
  ajouter('acquis', !!acquis, 'Les acquis d’apprentissage ne sont pas rédigés (volet C).');
  if (sup) ajouter('ects_max', ects == null || ects <= R.ects_max.valeur, `${ects} ECTS pour ${R.ects_max.valeur} au plus.`);
  else ajouter('periodes_max', per == null || per <= R.periodes_max.valeur, `${per} périodes pour ${R.periodes_max.valeur} au plus.`);
  ajouter('niveaux', niveaux.length <= 1, `Les UE retenues mêlent ${niveaux.join(' et ')}.`);
  const arch = ues.filter(x => x.archive);
  ajouter('archive', !arch.length, `Marqué « archivé » : ${arch.map(x => x.code).join(', ')}.`);
  ajouter('partenaire', !!String(d.volet_a?.partenaire || '').trim(), 'Le partenaire n’est pas nommé (volet A).');
  return { regles: out, bloquants: out.filter(r => !r.ok && r.mode === 'bloque'), signales: out.filter(r => !r.ok && r.mode === 'signale') };
}

/* ── LE CIRCUIT : DES DÉCISIONS EN AJOUT SEUL, UN ÉTAT DÉDUIT ──────────────────────────────────────────────── */
export function migrerCircuit() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS micro_decision (id INTEGER PRIMARY KEY AUTOINCREMENT, projet_id INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1,
      geste TEXT NOT NULL, sens TEXT, texte TEXT, par TEXT, le TEXT DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS micro_decision_p ON micro_decision(projet_id, id);
    CREATE TRIGGER IF NOT EXISTS micro_decision_fige_u BEFORE UPDATE ON micro_decision BEGIN SELECT RAISE(ABORT, 'Une décision ne se modifie pas.'); END;
    CREATE TRIGGER IF NOT EXISTS micro_decision_fige_d BEFORE DELETE ON micro_decision
      WHEN EXISTS (SELECT 1 FROM fwb_projet WHERE id = OLD.projet_id) BEGIN SELECT RAISE(ABORT, 'Une décision ne s’efface pas.'); END;
    CREATE TABLE IF NOT EXISTS micro_reglage_journal (id INTEGER PRIMARY KEY AUTOINCREMENT, detail TEXT, par TEXT, le TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS micro_effacement (id INTEGER PRIMARY KEY AUTOINCREMENT, apprenant_id INTEGER, projet_id INTEGER, reference TEXT,
      delivree_le TEXT, efface_le TEXT DEFAULT (datetime('now')), regle_ans INTEGER);`);
}
export const ETATS = {
  brouillon: 'Proposition en cours', soumise: 'En attente de l’avis pédagogique', avis: 'En attente de la validation',
  validee: 'Validée et publiée', renvoyee: 'Renvoyée avec un motif', refusee: 'Refusée',
};
/** L'état du projet, sa version et la frise des décisions de la version courante. */
export function etatCircuit(id, { modele = false } = {}) {
  if (modele) return { etat: 'validee', libelle: ETATS.validee, version: 1, decisions: [], modele: true };
  const toutes = db.prepare(`SELECT id, version, geste, sens, texte, par, le FROM micro_decision WHERE projet_id = ? ORDER BY id`).all(id);
  let etat = 'brouillon', version = 1;
  for (const x of toutes) {
    version = x.version;
    if (x.geste === 'soumettre') etat = 'soumise';
    else if (x.geste === 'avis') etat = 'avis';
    else if (x.geste === 'valider') etat = 'validee';
    else if (x.geste === 'renvoyer') etat = 'renvoyee';
    else if (x.geste === 'refuser') etat = 'refusee';
    else if (x.geste === 'nouvelle_version') etat = 'brouillon';
  }
  return { etat, libelle: ETATS[etat], version, decisions: toutes.reverse() };
}
const erreur = (m, s = 409) => Object.assign(new Error(m), { status: s });
/** Un geste du circuit. `sens` pour l'avis (favorable · réservé · défavorable). Renvoyer et refuser exigent un motif. */
export function poserGeste(id, { geste, sens, texte }, par, { projet, m } = {}) {
  const c = etatCircuit(id);
  const t = String(texte || '').trim().slice(0, 4000);
  const attendu = { soumettre: ['brouillon', 'renvoyee'], avis: ['soumise'], valider: ['avis'], renvoyer: ['soumise', 'avis'], refuser: ['soumise', 'avis'] }[geste];
  if (!attendu) throw erreur('Geste inconnu.', 400);
  if (!attendu.includes(c.etat)) throw erreur(`Ce geste n’est pas possible quand la microcertification est « ${c.libelle.toLowerCase()} ».`);
  if (geste === 'soumettre') {
    const k = controlerRegles(projet, m);
    if (k.bloquants.length) throw erreur(`Une règle empêche encore la validation : ${k.bloquants.map(r => r.titre).join(' ; ')}.`);
  }
  if (geste === 'avis' && !['favorable', 'reserve', 'defavorable'].includes(sens)) throw erreur('Dites si l’avis est favorable, réservé ou défavorable.', 400);
  if (geste === 'avis' && sens !== 'favorable' && !t) throw erreur('Un avis réservé ou défavorable se motive.', 400);
  if (['renvoyer', 'refuser'].includes(geste) && !t) throw erreur('Un renvoi ou un refus se motive.', 400);
  db.prepare(`INSERT INTO micro_decision (projet_id, version, geste, sens, texte, par) VALUES (?,?,?,?,?,?)`).run(id, c.version, geste, sens || null, t || null, par || null);
  return etatCircuit(id);
}
/** Le cahier des charges change après la validation : une nouvelle version, qui repasse le contrôle, l'avis et la validation. */
export function nouvelleVersionSiValidee(id, par, quoi) {
  const c = etatCircuit(id);
  if (c.etat !== 'validee') return false;
  db.prepare(`INSERT INTO micro_decision (projet_id, version, geste, texte, par) VALUES (?,?,?,?,?)`).run(id, c.version + 1, 'nouvelle_version', quoi || 'Cahier des charges modifié', par || null);
  return true;
}
export const estValidee = id => etatCircuit(id).etat === 'validee';

/* ── LA CONSERVATION DES DONNÉES CIVILES (réglée par l'instance) ─────────────────────────────────────────────
   Au terme, l'identité de l'apprenant s'efface ; la preuve de délivrance (numéro, référence, intitulé, date) reste, et le QR
   continue de répondre « authentique » — il ne montre de toute façon aucun nom. Une ligne par effacement, pour l'audit. */
export function effacerDonneesEchues() {
  const ans = lireReglages().conservation_ans;
  const cibles = db.prepare(`SELECT a.id, a.projet_id, t.reference, t.delivree_le FROM micro_apprenant a JOIN micro_attestation t ON t.apprenant_id = a.id
    WHERE t.delivree_le <= date('now', ?) AND (a.nom IS NOT NULL AND a.nom <> '[effacé]')`).all(`-${ans} years`);
  const civ = ['prenom', 'sexe', 'naissance', 'lieu_naissance', 'pays_naissance', 'email', 'identifiant'];
  const cols = db.prepare(`PRAGMA table_info(micro_apprenant)`).all().map(c => c.name);
  const vider = civ.filter(c => cols.includes(c)).map(c => `${c} = NULL`).join(', ');
  db.transaction(() => {
    for (const x of cibles) {
      db.prepare(`UPDATE micro_apprenant SET nom = '[effacé]'${vider ? `, ${vider}` : ''}${cols.includes('etudiant_id') ? ', etudiant_id = NULL' : ''} WHERE id = ?`).run(x.id);
      db.prepare(`INSERT INTO micro_effacement (apprenant_id, projet_id, reference, delivree_le, regle_ans) VALUES (?,?,?,?,?)`).run(x.id, x.projet_id, x.reference, x.delivree_le, ans);
    }
  })();
  return cibles.length;
}

/* ── LE REGISTRE DES QUESTIONS À ARBITRER (groupe de travail du 10 décembre 2026, proposition d'Arnaud) ─────────────────────
   Le dispositif n'est pas arrêté : trois blocs — la base de données, la configuration, l'émission et la vérification — et deux
   scénarios (centralisation complète ou outil commun). Chaque question garde son bloc, son responsable, sa priorité, l'instance
   qui décide et, une fois tranchée, la décision, qui et quand. Une question ne s'efface pas : elle se tranche ou s'abandonne. */
export const BLOCS = { 0: 'Le dispositif', 1: 'La base de données', 2: 'La configuration', 3: 'L’émission et la vérification' };
const QUESTIONS_DEPART = [
  [0, 'Centralisation complète à l’échelle de la Fédération Wallonie-Bruxelles, ou outil commun partagé par les établissements ?', 'Arnaud, avec l’administration', 'haute', 'Conseil général'],
  [2, 'Périmètre : de nouvelles microcertifications seulement, ou la conversion d’une partie de l’offre modulaire existante ?', 'Arnaud, avec l’administration', 'haute', 'Conseil général'],
  [1, 'Quels dossiers pédagogiques entrent dans la base (supérieur, secondaire, dossiers archivés) ?', 'Groupe de travail à constituer', 'haute', 'Conseil général'],
  [1, 'Quelles informations encoder pour chaque dossier ?', 'Groupe de travail à constituer', 'moyenne', 'Instance désignée'],
  [1, 'Qui encode la base et la tient à jour (établissement, réseau, administration) ?', 'Groupe de travail à constituer', 'haute', 'Conseil général'],
  [2, 'Quelles règles de configuration : crédits, périodes, combinaison d’unités de niveaux différents ? Lesquelles bloquent, lesquelles signalent ?', 'Groupe de travail à constituer', 'haute', 'Instance désignée'],
  [2, 'Qui valide une microcertification avant sa délivrance ?', 'Arnaud, avec l’administration', 'haute', 'Conseil général'],
  [3, 'Qui émet et signe le certificat ; un sceau électronique propre à chaque établissement ou commun ?', 'Administration', 'moyenne', 'Conseil général'],
  [3, 'Quels champs et référentiels européens (Europass, EDC, ESCO) anticiper pour l’interopérabilité ?', 'Groupe de travail à constituer', 'haute', 'Instance désignée'],
  [3, 'Comment un tiers vérifie-t-il un certificat (QR, registre public) ?', 'Groupe de travail à constituer', 'moyenne', 'Instance désignée'],
  [0, 'Protection des données : quelles consultations des délégués à la protection des données et quelles vérifications juridiques ? Quelle durée de conservation ?', 'Administration et délégués à la protection des données', 'haute', 'Administration'],
  [0, 'Démarrage progressif : quels dossiers ou projets pilotes, avec quels critères d’évaluation ?', 'Décideurs et équipe de travail', 'moyenne', 'Conseil général'],
  [0, 'Faut-il un groupe de travail spécifique ? Sa composition et son mandat ?', 'Instance décisionnelle, à confirmer', 'moyenne', 'Conseil général'],
];
export function migrerRegistre() {
  db.exec(`CREATE TABLE IF NOT EXISTS micro_question (id INTEGER PRIMARY KEY AUTOINCREMENT, bloc INTEGER NOT NULL DEFAULT 0, question TEXT NOT NULL,
      responsable TEXT, priorite TEXT DEFAULT 'moyenne', instance TEXT, etat TEXT DEFAULT 'ouverte', decision TEXT, decide_par TEXT, decide_le TEXT,
      source TEXT, cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS micro_question_journal (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER, detail TEXT, par TEXT, le TEXT DEFAULT (datetime('now')));`);
  if (!db.prepare(`SELECT 1 FROM micro_question LIMIT 1`).get()) {
    const ins = db.prepare(`INSERT INTO micro_question (bloc, question, responsable, priorite, instance, source, cree_par) VALUES (?,?,?,?,?,?,?)`);
    for (const q of QUESTIONS_DEPART) ins.run(...q, 'Groupe de travail du 10 décembre 2026', 'Lucie (reprise du compte rendu)');
  }
}
const PRIORITES = ['haute', 'moyenne', 'basse'], ETATS_Q = ['ouverte', 'tranchee', 'abandonnee'];
export function listeQuestions() {
  return db.prepare(`SELECT * FROM micro_question ORDER BY etat = 'ouverte' DESC, CASE priorite WHEN 'haute' THEN 0 WHEN 'moyenne' THEN 1 ELSE 2 END, bloc, id`).all();
}
export function ecrireQuestion(id, x, par) {
  const t = (v, n = 1000) => (v == null ? undefined : String(v).trim().slice(0, n));
  if (x.priorite != null && !PRIORITES.includes(x.priorite)) throw erreur('Priorité inconnue.', 400);
  if (x.etat != null && !ETATS_Q.includes(x.etat)) throw erreur('État inconnu.', 400);
  if (x.bloc != null && !(Number(x.bloc) in BLOCS)) throw erreur('Bloc inconnu.', 400);
  if (!id) {
    const q = t(x.question); if (!q) throw erreur('Écrivez la question.', 400);
    id = db.prepare(`INSERT INTO micro_question (bloc, question, responsable, priorite, instance, source, cree_par) VALUES (?,?,?,?,?,?,?)`)
      .run(Number(x.bloc) || 0, q, t(x.responsable) || null, x.priorite || 'moyenne', t(x.instance) || null, t(x.source) || null, par || null).lastInsertRowid;
    db.prepare(`INSERT INTO micro_question_journal (question_id, detail, par) VALUES (?,?,?)`).run(id, 'Question posée', par || null);
    return listeQuestions();
  }
  const a = db.prepare(`SELECT * FROM micro_question WHERE id = ?`).get(id);
  if (!a) throw erreur('Question inconnue.', 404);
  if ((x.etat === 'tranchee' || x.etat === 'abandonnee') && !t(x.decision ?? a.decision)) throw erreur('Dites ce qui a été décidé (ou pourquoi on l’abandonne).', 400);
  const n = { bloc: x.bloc != null ? Number(x.bloc) : a.bloc, question: t(x.question) || a.question, responsable: t(x.responsable) ?? a.responsable,
    priorite: x.priorite || a.priorite, instance: t(x.instance) ?? a.instance, etat: x.etat || a.etat, decision: t(x.decision, 4000) ?? a.decision };
  const tranche = n.etat !== 'ouverte' && a.etat === 'ouverte';
  db.prepare(`UPDATE micro_question SET bloc=?, question=?, responsable=?, priorite=?, instance=?, etat=?, decision=?, decide_par=?, decide_le=? WHERE id=?`)
    .run(n.bloc, n.question, n.responsable, n.priorite, n.instance, n.etat, n.decision, tranche ? par : n.etat === 'ouverte' ? null : a.decide_par,
      tranche ? new Date().toISOString().slice(0, 19).replace('T', ' ') : n.etat === 'ouverte' ? null : a.decide_le, id);
  const ch = Object.keys(n).filter(k => String(n[k] ?? '') !== String(a[k] ?? ''));
  if (ch.length) db.prepare(`INSERT INTO micro_question_journal (question_id, detail, par) VALUES (?,?,?)`).run(id, `${ch.join(', ')}${tranche ? ` → ${n.etat}` : ''}`, par || null);
  return listeQuestions();
}
