// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// ─────────────────────────────────────────────────────────────────────────────
// Lucie — L'HORAIRE, ET CE QU'IL DÉPENSE
//
// L'horaire n'est pas fait ici. Les coordinations le bâtissent dans
// Hyperplanning, à partir des attributions — et personne ne vérifie ensuite
// que l'horaire dépense bien ce que les attributions ont accordé. Un cours à
// qui l'on a donné vingt périodes peut en recevoir seize à l'horaire, ou
// vingt-quatre ; un cours peut être donné par un autre que son titulaire.
// Cela se découvre en fin d'année, quand la charge ne tombe pas juste.
//
// LUCIE COMPARE, ELLE NE CRÉE PAS ENCORE. C'est délibéré : avant de prétendre
// remplacer un logiciel d'horaire, il faut savoir lire le sien et dire où il
// s'écarte. Le comparateur est la première marche ; la table qu'il remplit —
// une séance datée, avec son heure, son cours, son professeur et son local —
// est exactement celle qu'un créateur d'horaire écrirait. Rien ne sera à
// jeter le jour où Lucie posera les séances elle-même.
//
// TROIS RAPPROCHEMENTS, ET AUCUN N'EST DEVINÉ :
//   — le COURS par son code (246.1, 249…) : c'est la clé de Lucie, elle est
//     exacte ou elle n'est pas ;
//   — le PROFESSEUR par son nom normalisé, en comparant le nom ET le prénom
//     concaténés — « DIAZ VILLAMIL Esteban » ne se coupe pas sur l'espace ;
//   — le LOCAL par son nom, à défaut rien : un local non reconnu reste écrit
//     en clair plutôt que d'être rattaché au hasard.
// ─────────────────────────────────────────────────────────────────────────────

import { joursFermesCivils } from '../lib/agendaEcole.js';
import { Router } from 'express';
import { envelopperDocument } from '../lib/document.js';
import multer from 'multer';
import db from '../db/index.js';
import { authRequired, roleRequired, getUserSections } from '../middleware/auth.js';
import { gesteRequis } from '../lib/gestes.js';
import { controleHoraire, prendreAttribution, minimumDossier } from '../lib/controleHoraire.js';
import { niveauxEffectifs } from './capitalisation.js';
import { anneeDeTravail } from '../helpers/annee.js';
import { planLiaison, appliquerLiaison, attributionPour } from '../lib/lienAttribution.js';
import { motsDuPdf } from '../lib/motsDuPdf.js';
import { lireHoraire, dureeMinutes } from '../lib/lireHoraireEDT.js';

const r = Router();
// Une séance qui porte des présences ne se supprime pas (3.1.428) : clause des suppressions en lot.
const SP = 'NOT EXISTS (SELECT 1 FROM presence pr WHERE pr.seance_id = horaire_seance.id)';
const upload = multer({ storage: multer.memoryStorage(),
                        limits: { fileSize: 20 * 1024 * 1024 } });

const clean = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

export function migrerHoraire(base = db) {
  base.exec(`
    CREATE TABLE IF NOT EXISTS horaire_lot (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      annee_scolaire TEXT NOT NULL,
      classe TEXT, section TEXT, fichier TEXT,
      periode_debut TEXT, periode_fin TEXT,
      nb_seances INTEGER DEFAULT 0,
      importe_le TEXT DEFAULT CURRENT_TIMESTAMP, importe_par TEXT);
    CREATE TABLE IF NOT EXISTS horaire_seance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lot_id INTEGER REFERENCES horaire_lot(id) ON DELETE CASCADE,
      annee_scolaire TEXT NOT NULL, classe TEXT, section TEXT,
      date TEXT NOT NULL, heure_debut TEXT, heure_fin TEXT, minutes INTEGER,
      cours_code TEXT, ue_num INTEGER, matiere TEXT,
      professeur_texte TEXT, professeur_id INTEGER,
      local_texte TEXT,
      source TEXT DEFAULT 'import');
    CREATE INDEX IF NOT EXISTS idx_hs_annee ON horaire_seance(annee_scolaire, classe);
    CREATE INDEX IF NOT EXISTS idx_hs_cours ON horaire_seance(cours_code);
    CREATE INDEX IF NOT EXISTS idx_hs_prof ON horaire_seance(professeur_id);
    CREATE INDEX IF NOT EXISTS idx_hs_date ON horaire_seance(date);
  `);
  /* L'ÉDITEUR D'HORAIRE (28 septembre 2026) : la table avait été pensée pour
     qu'un créateur d'horaire l'écrive un jour — « rien ne sera à jeter ». Il
     lui manquait le groupe, la trace de qui a posé ou déplacé, l'annulation,
     et la marque qui protège une séance retouchée dans Lucie d'un import. */
  const cols = base.prepare('PRAGMA table_info(horaire_seance)').all().map(c => c.name);
  for (const [nom, type] of [['groupe_id', 'INTEGER'], ['annule', 'INTEGER NOT NULL DEFAULT 0'],
    ['commentaire', 'TEXT'], ['modifie_lucie', 'INTEGER NOT NULL DEFAULT 0'], ['cree_par', 'TEXT'],
    ['cree_le', 'TEXT'], ['modifie_par', 'TEXT'], ['modifie_le', 'TEXT'], ['bloc', 'TEXT'], ['sous_groupe', 'TEXT'], ['attribution_id', 'INTEGER'], ['examen', 'INTEGER'], ['annule_motif', 'TEXT'], ['prevenus_le', 'TEXT'], ['prevenus_par', 'TEXT'], ['local_import', 'INTEGER NOT NULL DEFAULT 0']]) {
    if (!cols.includes(nom)) base.exec(`ALTER TABLE horaire_seance ADD COLUMN ${nom} ${type}`);
  }
  base.exec('CREATE INDEX IF NOT EXISTS idx_hs_groupe ON horaire_seance(groupe_id)');
  /* LE NOM D'HYPERPLANNING N'EST PAS TOUJOURS CELUI DE LUCIE (Charles, 29
     septembre 2026 : « ELJASZUK » dans l'export, « ELJASUK » dans Lucie, et
     c'est Lucie qui a raison). On ne corrige pas une donnée juste pour
     satisfaire un fichier : on dit une fois pour toutes que ce texte-là
     désigne cette personne-là, et chaque import le relit. */
  base.exec(`CREATE TABLE IF NOT EXISTS horaire_alias_prof (
    texte TEXT PRIMARY KEY, texte_brut TEXT,
    professeur_id INTEGER NOT NULL REFERENCES professeur(id) ON DELETE CASCADE,
    pose_par TEXT, pose_le TEXT DEFAULT (datetime('now')))`);
}

/** L'index des professeurs, par nom+prénom normalisés — et par nom seul. */
function indexProfs() {
  const complet = new Map(), parNom = new Map();
  for (const p of db.prepare('SELECT id, nom, prenom FROM professeur').all()) {
    complet.set(clean(`${p.nom}${p.prenom}`), p);
    (parNom.get(clean(p.nom)) || parNom.set(clean(p.nom), []).get(clean(p.nom))).push(p);
  }
  const alias = new Map();
  try {
    const parId = new Map(db.prepare('SELECT id, nom, prenom FROM professeur').all().map(p => [p.id, p]));
    for (const a of db.prepare('SELECT texte, professeur_id FROM horaire_alias_prof').all()) {
      if (parId.has(a.professeur_id)) alias.set(a.texte, parId.get(a.professeur_id));
    }
  } catch { /* table absente */ }
  return (texte) => {
    const k = clean(texte);
    if (!k) return null;
    if (alias.has(k)) return { ...alias.get(k), methode: 'correspondance enregistrée' };
    const exact = complet.get(k);
    if (exact) return { ...exact, methode: 'nom et prénom' };
    // « DIAZ VILLAMIL Esteban » : le nom peut compter plusieurs mots. On essaie
    // chaque coupure possible plutôt que de supposer que le prénom est le
    // dernier mot — l'export écrit le nom en capitales, mais pas toujours.
    const mots = String(texte).trim().split(/\s+/);
    for (let i = 1; i < mots.length; i++) {
      const c = complet.get(clean(mots.slice(0, i).join('') + mots.slice(i).join('')));
      if (c) return { ...c, methode: 'nom et prénom' };
    }
    for (let i = mots.length - 1; i >= 1; i--) {
      const l = parNom.get(clean(mots.slice(0, i).join(' ')));
      if (l?.length === 1) return { ...l[0], methode: 'nom seul' };
      if (l?.length > 1) return { ambigu: true };
    }
    return null;
  };
}

// ── L'IMPORT ────────────────────────────────────────────────────────────────
//
// Deux temps, comme partout : une simulation dit ce qui sera écrit, l'envoi
// l'écrit. Un import remplace le lot précédent de la même classe et de la même
// année — un horaire se corrige, et deux versions superposées ne comparent
// plus rien.
r.post('/import', authRequired, gesteRequis('planification.horaire_importer'), upload.single('fichier'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'aucun fichier reçu' });
    const an = req.body?.annee || anneeDeTravail(req);
    const simulation = String(req.body?.simulation ?? 'true') !== 'false';

    const lu = lireHoraire(await motsDuPdf(req.file.buffer), an);
    if (!lu.seances.length) {
      return res.status(400).json({
        error: 'aucune séance lue — ce PDF n’a pas la forme d’un emploi du temps '
             + 'Index Éducation (une ligne par séance, colonnes jour / classe / '
             + 'cours / professeur / local)' });
    }

    const trouverProf = indexProfs();
    const coursConnu = new Map(db.prepare(
      'SELECT cours_code, ue_num, cours_nom, section FROM cours WHERE annee_scolaire = ?'
    ).all(an).map(c => [c.cours_code, c]));

    const rapport = { simulation, annee: an, classe: lu.classe,
      seances: lu.seances.length, ecartees: lu.ecartees.length,
      cours_inconnus: [], profs_inconnus: [], sans_code: 0,
      minutes: 0, section: null };

    const prets = lu.seances.map(s => {
      const min = dureeMinutes(s);
      rapport.minutes += min;
      const c = s.cours_code ? coursConnu.get(s.cours_code) : null;
      if (s.cours_code && !c && !rapport.cours_inconnus.includes(s.cours_code)) {
        rapport.cours_inconnus.push(s.cours_code);
      }
      if (!s.cours_code) rapport.sans_code++;
      const p = s.professeur ? trouverProf(s.professeur) : null;
      if (s.professeur && (!p || p.ambigu) && !rapport.profs_inconnus.includes(s.professeur)) {
        rapport.profs_inconnus.push(s.professeur + (p?.ambigu ? ' (homonymes)' : ''));
      }
      if (c?.section && !rapport.section) rapport.section = c.section;
      return { ...s, minutes: min, ue_num: c?.ue_num ?? null,
               professeur_id: p && !p.ambigu ? p.id : null };
    });

    const dates = prets.map(s => s.date).sort();
    rapport.periode = { debut: dates[0], fin: dates[dates.length - 1] };
    rapport.heures = Math.round(rapport.minutes / 6) / 10;
    rapport.rapproches = prets.filter(s => s.professeur_id).length;

    if (simulation) return res.json({ ...rapport, apercu: prets.slice(0, 12) });

    db.transaction(() => {
      const anciens = db.prepare(
        'SELECT id FROM horaire_lot WHERE annee_scolaire = ? AND classe IS ?'
      ).all(an, lu.classe || null);
      /* Le réimport remplace l'ancien lot SAUF ce qui ne lui appartient plus :
         une séance retouchée dans Lucie, une séance qui porte des présences
         (3.1.428). Elles passent au nouveau lot, et le fichier ne les double pas. */
      const gardees = [];
      for (const a of anciens) {
        gardees.push(...db.prepare(`SELECT id, date, heure_debut, COALESCE(cours_code, matiere, '') AS quoi FROM horaire_seance
          WHERE lot_id = ? AND (COALESCE(modifie_lucie, 0) = 1 OR NOT (${SP}))`).all(a.id));
        db.prepare(`DELETE FROM horaire_seance WHERE lot_id = ? AND COALESCE(modifie_lucie, 0) = 0 AND ${SP}`).run(a.id);
      }
      rapport.remplaces = anciens.length;
      rapport.gardees = gardees.length;
      const dejaLa = new Set(gardees.map(g => `${g.date}|${g.heure_debut}|${g.quoi}`));

      const lot = db.prepare(`INSERT INTO horaire_lot
        (annee_scolaire, classe, section, fichier, periode_debut, periode_fin,
         nb_seances, importe_par) VALUES (?,?,?,?,?,?,?,?) RETURNING id`)
        .get(an, lu.classe || null, rapport.section, req.file.originalname || null,
             rapport.periode.debut, rapport.periode.fin, prets.length,
             req.user?.email || null);

      const ins = db.prepare(`INSERT INTO horaire_seance
        (lot_id, annee_scolaire, classe, section, date, heure_debut, heure_fin,
         minutes, cours_code, ue_num, matiere, professeur_texte, professeur_id,
         local_texte, source)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'import')`);
      for (const g of gardees) db.prepare('UPDATE horaire_seance SET lot_id = ? WHERE id = ?').run(lot.id, g.id);
      for (const a of anciens) db.prepare('DELETE FROM horaire_lot WHERE id = ?').run(a.id);
      for (const s of prets) {
        if (dejaLa.has(`${s.date}|${s.heure_debut}|${s.cours_code || s.matiere || ''}`)) continue;
        ins.run(lot.id, an, s.classe || lu.classe || null, rapport.section, s.date,
                s.heure_debut, s.heure_fin, s.minutes, s.cours_code, s.ue_num,
                s.matiere, s.professeur, s.professeur_id, s.local);
      }
      rapport.lot_id = lot.id;
    })();

    res.json(rapport);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── LES LOTS IMPORTÉS ───────────────────────────────────────────────────────
r.get('/lots', authRequired, (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  res.json(db.prepare(`SELECT * FROM horaire_lot WHERE annee_scolaire = ?
    ORDER BY classe, importe_le DESC`).all(an));
});

r.delete('/lot/:id', authRequired, roleRequired('admin', 'directeur',
         'directeur_adjoint'), (req, res) => {
  // Les séances qui portent des présences restent, et leur lot avec elles (3.1.428).
  db.prepare(`DELETE FROM horaire_seance WHERE lot_id = ? AND ${SP}`).run(req.params.id);
  const restent = db.prepare('SELECT COUNT(*) n FROM horaire_seance WHERE lot_id = ?').get(req.params.id).n;
  if (!restent) db.prepare('DELETE FROM horaire_lot WHERE id = ?').run(req.params.id);
  res.json({ ok: true, gardees: restent });
});

r.get('/seances', authRequired, (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  const classe = req.query.classe || null;
  const sql = `SELECT s.*, p.nom AS prof_nom, p.prenom AS prof_prenom, c.cours_nom
    FROM horaire_seance s
    LEFT JOIN professeur p ON p.id = s.professeur_id
    LEFT JOIN cours c ON c.cours_code = s.cours_code AND c.annee_scolaire = s.annee_scolaire
    WHERE s.annee_scolaire = ?${classe ? ' AND s.classe = ?' : ''}
    ORDER BY s.date, s.heure_debut`;
  res.json(db.prepare(sql).all(...(classe ? [an, classe] : [an])));
});

/**
 * LE COMPARATEUR — l'horaire face aux attributions.
 *
 * Cours par cours : ce que l'horaire pose (séances, heures, qui le donne)
 * contre ce que l'attribution a accordé (le titulaire, sa charge). Quatre
 * verdicts, et chacun se lit sans explication :
 *
 *   concordant       le bon professeur, la charge à peu près dépensée ;
 *   professeur       l'horaire fait donner le cours à un autre ;
 *   heures           le bon professeur, mais la charge n'est pas dépensée ;
 *   hors attribution le cours est à l'horaire sans avoir été attribué.
 *
 * Et l'inverse, qu'on oublie toujours : les cours ATTRIBUÉS QUI N'ONT AUCUNE
 * SÉANCE. Un cours qu'on a payé et que l'horaire ne pose pas ne se voit nulle
 * part — sauf ici.
 *
 * L'ÉCART D'HEURES SE COMPTE EN HEURES DE 60 MINUTES des deux côtés. Une
 * période de Lucie vaut cinquante minutes ; la charge en heures que porte
 * l'attribution fait déjà la conversion, c'est elle qu'on oppose aux minutes
 * réellement posées à l'horaire.
 */
r.get('/comparaison', authRequired, (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  const classe = req.query.classe || null;
  const tol = Number(req.query.tolerance ?? 2);      // heures d'écart admises

  const seances = db.prepare(`SELECT * FROM horaire_seance
    WHERE annee_scolaire = ?${classe ? ' AND classe = ?' : ''}`)
    .all(...(classe ? [an, classe] : [an]));

  const attributions = db.prepare(`
    SELECT a.code_cours, a.ue_num, a.professeur_id, p.nom, p.prenom,
           SUM(a.periodes_attribuees + a.autonomie_attribuee) AS periodes,
           SUM(a.charge_en_heures) AS heures
    FROM attribution a LEFT JOIN professeur p ON p.id = a.professeur_id
    WHERE a.annee_scolaire = ? AND a.code_cours IS NOT NULL
    GROUP BY a.code_cours, a.professeur_id
  `).all(an);

  const parCoursAttr = new Map();
  for (const a of attributions) {
    (parCoursAttr.get(a.code_cours) || parCoursAttr.set(a.code_cours, []).get(a.code_cours))
      .push(a);
  }

  const parCoursHor = new Map();
  for (const s of seances) {
    if (!s.cours_code) continue;
    const e = parCoursHor.get(s.cours_code)
      || parCoursHor.set(s.cours_code, { n: 0, minutes: 0, profs: new Map(),
                                         ue_num: s.ue_num, matiere: s.matiere })
        .get(s.cours_code);
    e.n++; e.minutes += s.minutes || 0;
    const k = s.professeur_id || `?${s.professeur_texte || ''}`;
    const q = e.profs.get(k)
      || e.profs.set(k, { id: s.professeur_id, texte: s.professeur_texte, n: 0, minutes: 0 })
        .get(k);
    q.n++; q.minutes += s.minutes || 0;
  }

  const nomsCours = new Map(db.prepare(
    'SELECT cours_code, cours_nom FROM cours WHERE annee_scolaire = ?').all(an)
    .map(c => [c.cours_code, c.cours_nom]));

  const lignes = [];
  for (const [code, h] of parCoursHor) {
    const attr = parCoursAttr.get(code) || [];
    const heuresHoraire = Math.round(h.minutes / 6) / 10;
    const heuresAttr = Math.round((attr.reduce((n, a) => n + (a.heures || 0), 0)) * 10) / 10;
    const profsHoraire = [...h.profs.values()];
    const idsAttr = new Set(attr.map(a => a.professeur_id).filter(Boolean));
    const memeProf = profsHoraire.every(p => p.id && idsAttr.has(p.id));

    let verdict = 'concordant';
    if (!attr.length) verdict = 'hors_attribution';
    else if (!memeProf) verdict = 'professeur';
    else if (Math.abs(heuresHoraire - heuresAttr) > tol) verdict = 'heures';

    lignes.push({
      cours_code: code, ue_num: h.ue_num, cours_nom: nomsCours.get(code) || h.matiere,
      seances: h.n, heures_horaire: heuresHoraire, heures_attribuees: heuresAttr,
      periodes_attribuees: Math.round(attr.reduce((n, a) => n + (a.periodes || 0), 0) * 10) / 10,
      ecart: Math.round((heuresHoraire - heuresAttr) * 10) / 10,
      profs_horaire: profsHoraire.map(p => ({
        id: p.id, nom: p.texte, seances: p.n,
        heures: Math.round(p.minutes / 6) / 10,
        attribue: !!(p.id && idsAttr.has(p.id)) })),
      profs_attribues: attr.map(a => ({
        id: a.professeur_id, nom: a.nom ? `${a.nom} ${a.prenom || ''}`.trim() : null,
        heures: Math.round((a.heures || 0) * 10) / 10 })),
      verdict,
    });
  }

  // LES ATTRIBUTIONS SANS UNE SEULE SÉANCE : la moitié qu'on ne regarde jamais.
  const sansSeance = [];
  for (const [code, attr] of parCoursAttr) {
    if (parCoursHor.has(code)) continue;
    sansSeance.push({
      cours_code: code, ue_num: attr[0].ue_num, cours_nom: nomsCours.get(code) || null,
      heures_attribuees: Math.round(attr.reduce((n, a) => n + (a.heures || 0), 0) * 10) / 10,
      profs: attr.map(a => (a.nom ? `${a.nom} ${a.prenom || ''}`.trim() : 'À désigner')),
    });
  }

  // ── LES COLLISIONS ────────────────────────────────────────────────────────
  //
  // Un professeur ne peut pas être en deux endroits à la même heure, ni deux
  // groupes occuper le même local. Cela ne se voit qu'en comparant TOUTES les
  // classes entre elles — d'où une lecture qui ignore le filtre de classe.
  const toutes = db.prepare(`SELECT * FROM horaire_seance WHERE annee_scolaire = ?`).all(an);
  const chevauche = (a, b) => a.heure_debut < b.heure_fin && b.heure_debut < a.heure_fin;
  const parJour = new Map();
  for (const s of toutes) {
    (parJour.get(s.date) || parJour.set(s.date, []).get(s.date)).push(s);
  }
  const collisions = { professeur: [], local: [] };
  for (const [date, l] of parJour) {
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length; j++) {
        if (!chevauche(l[i], l[j])) continue;
        const dire = quoi => `${date} ${l[i].heure_debut}–${l[i].heure_fin} · ${quoi}`
          + ` · ${l[i].classe || '?'} (${l[i].cours_code || '—'})`
          + ` et ${l[j].classe || '?'} (${l[j].cours_code || '—'})`;
        if (l[i].professeur_id && l[i].professeur_id === l[j].professeur_id
            && collisions.professeur.length < 40) {
          collisions.professeur.push(dire(l[i].professeur_texte));
        }
        if (l[i].local_texte && l[i].local_texte === l[j].local_texte
            && collisions.local.length < 40) {
          collisions.local.push(dire(l[i].local_texte));
        }
      }
    }
  }

  const ordre = { hors_attribution: 0, professeur: 1, heures: 2, concordant: 3 };
  lignes.sort((a, b) => ordre[a.verdict] - ordre[b.verdict]
    || String(a.cours_code).localeCompare(String(b.cours_code)));

  res.json({
    annee: an, classe, tolerance: tol,
    lignes, sans_seance: sansSeance, collisions,
    sans_code: seances.filter(s => !s.cours_code).map(s => ({
      date: s.date, heure: s.heure_debut, matiere: s.matiere,
      professeur: s.professeur_texte })),
    profs_non_rapproches: [...new Set(seances
      .filter(s => s.professeur_texte && !s.professeur_id)
      .map(s => s.professeur_texte))],
    total: {
      seances: seances.length,
      heures_horaire: Math.round(seances.reduce((n, s) => n + (s.minutes || 0), 0) / 6) / 10,
      concordants: lignes.filter(l => l.verdict === 'concordant').length,
      ecarts: lignes.filter(l => l.verdict !== 'concordant').length,
      sans_seance: sansSeance.length,
    },
  });
});

/* ══ L'ÉDITEUR D'HORAIRE — LA SEMAINE, LES TUILES, LE BAC ════════════════════
 *
 * Demandé par Charles le 28 septembre 2026 : « copier le fonctionnement
 * d'Hyperplanning, mais en plus simple ; une grille qui montre la semaine, des
 * tuiles déplaçables pour les blocs de 2 h ou 1 h, sur base des attributions
 * et des groupes ». Deux usages sont à prévoir, sans savoir encore lequel
 * l'emportera : Lucie comme outil d'horaire, ou Lucie à côté d'Hyperplanning.
 * D'où la marque `modifie_lucie` : une séance posée ou retouchée ici n'est
 * jamais écrasée par un import, qui signalera l'écart.
 *
 * LA CLASSE, c'est une section et un bloc (« Optométrie BA1 ») — ce que
 * l'horaire d'Hyperplanning appelle « OPTO B1 ». Ses unités sont celles dont
 * le niveau effectif, dans la section, est ce bloc.
 *
 * LE BAC dit ce qui reste à poser, groupe par groupe : les heures attribuées au
 * groupe, moins celles déjà posées sur l'année. Quand la planification porte
 * les heures prévues pour la semaine, il le dit aussi — c'est elle qui
 * répartit l'année en semaines.
 *
 * UN CONFLIT SE NOMME, IL NE S'EMPÊCHE PAS : le même professeur, le même
 * local, ou la même classe au même moment. Deux sous-groupes d'un même cours
 * peuvent avoir cours ensemble — c'est ainsi qu'un labo se dédouble.
 */
const EDITEURS = ['admin', 'directeur', 'directeur_adjoint', 'editeur'];
/* LA COORDINATION MODIFIE LES SÉANCES DE SES SECTIONS (3.5.724, Charles, 26 novembre 2026 — idées 56 et 58 : l'écran lui montrait les
   gestes, le serveur les refusait). Poser, déplacer, changer le professeur, annuler, recopier : bornés par `sectionPermise`.
   L'import, les alias et le changement de cours en série restent à la direction et au secrétariat. */
const EDITEURS_SEANCE = [...EDITEURS, 'coordination'];
const qui = req => req.user?.email || req.user?.nom || null;
/* LE MOTIF D'UNE ANNULATION (3.5.826, idée tirée d'Hyperplanning, Charles : « motif d'annulation et heures données ») : une liste
   fermée, obligatoire dès qu'on annule. Il dit, un an après, pourquoi une séance n'a pas eu lieu ; et « déplacée » ne retire rien
   aux heures données (une autre séance la remplace). */
export const MOTIFS_ANNULATION = { absence: 'Absence de l’enseignant', fermeture: 'Fermeture de l’école ou férié', greve: 'Grève, intempéries',
  deplacee: 'Déplacée (une autre séance la remplace)', sans_objet: 'Plus d’objet (programme terminé, examen)', autre: 'Autre' };
const hm = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const deHm = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const iso = d => d.toISOString().slice(0, 10);
const ajouterJours = (dateIso, n) => { const d = new Date(dateIso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const lundiDe = dateIso => { const d = new Date(dateIso + 'T12:00:00Z'); const j = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - j); return iso(d); };

/* LES JOURS FÉRIÉS se calculent : dates fixes, et celles qui suivent Pâques.
   Le 27 septembre est la fête de la Fédération Wallonie-Bruxelles. */
function paques(an) {
  const a = an % 19, b = Math.floor(an / 100), c = an % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${an}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}
/* LES JOURS FERMÉS DE L'ÉCOLE S'AJOUTENT AUX FÉRIÉS LÉGAUX (3.5.058, agenda de l'école : mardi gras, 2 novembre…) — ici,
   une fois : l'horaire, la simulation, le congé-éducation et le temps de travail les lisent tous par cette fonction. */
export function joursFeries(an) {
  const m = joursFeriesLegaux(an);
  for (const j of joursFermesCivils(an)) if (!m.has(j.date)) m.set(j.date, `${j.libelle} (fermeture de l’école)`);
  return m;
}
export function joursFeriesLegaux(an) {
  const p = paques(an);
  return new Map([
    [`${an}-01-01`, 'Nouvel an'], [ajouterJours(p, 1), 'Lundi de Pâques'], [`${an}-05-01`, 'Fête du travail'],
    [ajouterJours(p, 39), 'Ascension'], [ajouterJours(p, 50), 'Lundi de Pentecôte'], [`${an}-07-21`, 'Fête nationale'],
    [`${an}-08-15`, 'Assomption'], [`${an}-09-27`, 'Fête de la Fédération Wallonie-Bruxelles'],
    [`${an}-11-01`, 'Toussaint'], [`${an}-11-11`, 'Armistice'], [`${an}-12-25`, 'Noël'],
  ]);
}

/** Les unités d'une classe (section + bloc), l'année donnée. */
function unitesDeClasse(section, bloc, annee) {
  const niv = niveauxEffectifs([section], annee);
  return new Set(Object.entries(niv).filter(([, v]) => String(v).toUpperCase() === String(bloc).toUpperCase()).map(([k]) => Number(k)));
}

// Les classes : chaque section et chaque bloc où des groupes existent.
r.get('/classes', authRequired, (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  const perim = getUserSections(req.user);
  const out = new Map();
  const secs = db.prepare('SELECT DISTINCT section FROM groupe WHERE annee_scolaire = ? AND section IS NOT NULL').all(an).map(x => x.section);
  for (const sec of secs) {
    if (perim && !perim.includes(sec)) continue;
    const niv = niveauxEffectifs([sec], an);
    for (const g of db.prepare('SELECT DISTINCT ue_num FROM groupe WHERE annee_scolaire = ? AND section = ?').all(an, sec)) {
      const b = String(niv[g.ue_num] || '').toUpperCase();
      if (!b) continue;
      out.set(`${sec}|${b}`, { cle: `${sec}|${b}`, section: sec, bloc: b, libelle: `${sec} ${b}` });
    }
  }
  res.json([...out.values()].sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr')));
});

// Les professeurs qui ont un groupe cette année, et les locaux.
r.get('/referentiel', authRequired, (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  /* TOUS LES PROFESSEURS DE L'ANNÉE (3.5.715, Charles : « Sara VIEIRA n'est pas dans la liste ») : la liste ne venait que des
     groupes de planification (table `groupe`) ; un professeur attribué sans groupe planifié ne pouvait pas être nommé sur une séance.
     Les attributions de l'année s'y ajoutent ; « À DÉSIGNER » n'est pas un professeur. */
  const profs = db.prepare(`SELECT DISTINCT p.id, p.nom, p.prenom FROM professeur p
    WHERE p.id IN (SELECT professeur_id FROM groupe WHERE annee_scolaire = ? AND professeur_id IS NOT NULL
                   UNION SELECT professeur_id FROM attribution WHERE annee_scolaire = ? AND professeur_id IS NOT NULL)
      AND UPPER(COALESCE(p.nom, '')) NOT LIKE '%DÉSIGNER%' AND UPPER(COALESCE(p.nom, '')) NOT LIKE '%DESIGNER%'
    ORDER BY p.nom, p.prenom`).all(an, an);
  let locaux = [];
  try { locaux = db.prepare('SELECT nom, type, places FROM local ORDER BY nom').all(); } catch { /* table absente */ }
  res.json({ profs, locaux });
});

/* Le nom du cours : celui de l'année de la séance, sinon le plus récent. PAS DE
   COLONNE EXTÉRIEURE DANS UN ORDER BY de sous-requête : le SQLite du serveur
   la refuse (« no such column »), celui du poste de développement l'accepte. */
const SEANCE_SQL = `SELECT s.*, p.nom AS prof_nom, p.prenom AS prof_prenom, g.nom AS groupe_nom,
    COALESCE((SELECT cours_nom FROM cours c WHERE c.cours_code = s.cours_code AND c.annee_scolaire = s.annee_scolaire LIMIT 1),
      (SELECT cours_nom FROM cours c WHERE c.cours_code = s.cours_code ORDER BY c.annee_scolaire DESC LIMIT 1)) AS cours_nom
  FROM horaire_seance s LEFT JOIN professeur p ON p.id = s.professeur_id LEFT JOIN groupe g ON g.id = s.groupe_id`;

/** Les conflits d'un ensemble de séances d'un même jour. */
function conflitsDe(seances) {
  const sansLocal = l => !l || /distanciel|à distance|en ligne/i.test(l);
  const out = new Map();
  const ajouter = (s, raison) => { if (!out.has(s.id)) out.set(s.id, new Set()); out.get(s.id).add(raison); };
  const actives = seances.filter(s => !s.annule);
  for (let i = 0; i < actives.length; i++) for (let j = i + 1; j < actives.length; j++) {
    const a = actives[i], b = actives[j];
    if (a.date !== b.date || !(hm(a.heure_debut) < hm(b.heure_fin) && hm(b.heure_debut) < hm(a.heure_fin))) continue;
    // UN COURS DONNÉ À DEUX CLASSES N'EST PAS UN CONFLIT (5 octobre 2026) : le
    // tronc commun d'Optométrie et d'Orthoptie entre dans l'horaire de chacune,
    // même professeur, même heure, même cours — c'est une seule séance.
    const commune = a.section !== b.section || a.bloc !== b.bloc
      ? (a.heure_debut === b.heure_debut && a.heure_fin === b.heure_fin
         && (a.cours_code || a.matiere || '') === (b.cours_code || b.matiere || '') && (a.cours_code || a.matiere))
      : false;
    if (a.professeur_id && a.professeur_id === b.professeur_id && !commune) { ajouter(a, 'professeur'); ajouter(b, 'professeur'); }
    if (!sansLocal(a.local_texte) && a.local_texte === b.local_texte) { ajouter(a, 'local'); ajouter(b, 'local'); }
    const memeClasse = a.section && a.section === b.section && a.bloc && a.bloc === b.bloc;
    // Deux sous-groupes de la classe travaillent en parallèle : ce n'est pas un conflit.
    // LES BRIQUES DES GROUPES COMMUNS (« B4-6 ») : deux TP ne se gênent que si
    // leurs briques se recouvrent (lib/simulationHoraire.js).
    const br = x => /^B(\d+)-(\d+)$/.exec(x || '');
    const ba = br(a.sous_groupe), bb = br(b.sous_groupe);
    const sousGroupes = ba && bb ? (Number(ba[2]) < Number(bb[1]) || Number(bb[2]) < Number(ba[1]))
      : (a.cours_code === b.cours_code && a.groupe_id !== b.groupe_id)
        || (a.sous_groupe && b.sous_groupe && a.sous_groupe !== b.sous_groupe);
    if (memeClasse && !sousGroupes) { ajouter(a, 'classe'); ajouter(b, 'classe'); }
  }
  return out;
}

// LA SEMAINE — une vue par classe, par professeur ou par local.
r.get('/semaine', authRequired, (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  const lundi = lundiDe(String(req.query.lundi || iso(new Date())));
  const dimanche = ajouterJours(lundi, 6);
  const vue = ['classe', 'professeur', 'local'].includes(req.query.vue) ? req.query.vue : 'classe';
  const cle = String(req.query.cle || '');
  let where = '', args = [];
  if (vue === 'classe') { const [sec, bloc] = cle.split('|'); where = 's.section = ? AND s.bloc = ?'; args = [sec, bloc]; }
  if (vue === 'professeur') { where = 's.professeur_id = ?'; args = [Number(cle)]; }
  if (vue === 'local') { where = 's.local_texte = ?'; args = [cle]; }
  const seances = cle ? db.prepare(`${SEANCE_SQL} WHERE s.annee_scolaire = ? AND s.date BETWEEN ? AND ? AND ${where}
    ORDER BY s.date, s.heure_debut`).all(an, lundi, dimanche, ...args) : [];
  // Les conflits se cherchent contre TOUTES les séances de la semaine, pas
  // seulement celles de la vue : le professeur est peut-être pris ailleurs.
  const toutes = db.prepare(`SELECT * FROM horaire_seance WHERE annee_scolaire = ? AND date BETWEEN ? AND ?`).all(an, lundi, dimanche);
  const conf = conflitsDe(toutes);
  for (const s of seances) s.conflits = [...(conf.get(s.id) || [])];
  /* LE PARALLÈLE AVEC LES ATTRIBUTIONS (3.5.726, Charles : « je vois bien les groupes… où est le parallèle dans l'horaire ? ») :
     le ou les professeurs que les attributions de l'année mettent sur le cours et le groupe de la séance. */
  try {
    const attr = db.prepare(`SELECT a.id attribution_id, a.professeur_id id, p.nom, p.prenom, a.code,
        (SELECT libelle FROM activite_type t WHERE t.id = a.activite_id) activite, a.periodes_attribuees periodes
      FROM attribution a LEFT JOIN professeur p ON p.id = a.professeur_id
      WHERE a.annee_scolaire = ? AND a.code_cours = ? AND COALESCE(a.en_conge, 0) = 0`);
    const memo = new Map();
    for (const x of seances) {
      if (!x.cours_code) continue;
      if (!memo.has(x.cours_code)) memo.set(x.cours_code, attr.all(an, x.cours_code));
      const l = memo.get(x.cours_code);
      const g = String(x.sous_groupe || '').replace(/\s/g, '').toUpperCase();
      const sien = g ? l.filter(a => String(a.code || '').replace(/\s/g, '').toUpperCase() === g) : [];
      const tous = !g ? l.filter(a => String(a.code || '').toUpperCase() === 'TS') : [];
      const r = (sien.length ? sien : tous).filter(a => a.id).map(a => ({ id: a.id, nom: `${String(a.nom || '').toUpperCase()} ${a.prenom || ''}`.trim() }));
      x.prof_attribution = [...new Map(r.map(a => [a.id, a])).values()];
      // LE LIEN RÉEL (3.5.727) : les attributions du cours, pour relier la séance ; et celle qui la porte.
      x.attributions = l.map(a => ({ id: a.attribution_id, code: a.code, professeur_id: a.id || null, prof: a.nom ? `${String(a.nom).toUpperCase()} ${a.prenom || ''}`.trim() : 'à désigner',
        activite: a.activite || null, periodes: a.periodes }));
      x.attribution = x.attribution_id ? x.attributions.find(a => a.id === x.attribution_id) || null : null;
    }
  } catch { /* base sans attributions */ }
  const feries = new Map([...joursFeries(Number(lundi.slice(0, 4))), ...joursFeries(Number(dimanche.slice(0, 4)))]);
  const jours = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = ajouterJours(lundi, i); return { date: d, ferie: feries.get(d) || null }; });
  const semaine = db.prepare(`SELECT id, semaine_num, type, label FROM annee_calendrier WHERE annee_scolaire = ? AND date_debut <= ? AND date_fin >= ?`)
    .get(an, ajouterJours(lundi, 4), lundi) || null;

  let bac = [];
  if (vue === 'classe' && cle) {
    const [sec, bloc] = cle.split('|');
    const ues = unitesDeClasse(sec, bloc, an);
    const groupes = db.prepare(`SELECT g.id, g.ue_num, g.code_cours, g.nom, g.heures_attribuees, g.ue_quad, g.professeur_id,
        p.nom AS prof_nom, p.prenom AS prof_prenom,
        COALESCE((SELECT cours_nom FROM cours c WHERE c.cours_code = g.code_cours AND c.annee_scolaire = g.annee_scolaire LIMIT 1),
          (SELECT cours_nom FROM cours c WHERE c.cours_code = g.code_cours ORDER BY c.annee_scolaire DESC LIMIT 1)) AS cours_nom
      FROM groupe g LEFT JOIN professeur p ON p.id = g.professeur_id
      WHERE g.annee_scolaire = ? AND g.section = ? ORDER BY g.code_cours, g.nom`).all(an, sec).filter(g => ues.has(g.ue_num));
    const pose = db.prepare(`SELECT COALESCE(SUM(minutes), 0) AS m FROM horaire_seance WHERE annee_scolaire = ? AND groupe_id = ? AND annule = 0`);
    const poseSem = db.prepare(`SELECT COALESCE(SUM(minutes), 0) AS m FROM horaire_seance WHERE annee_scolaire = ? AND groupe_id = ? AND annule = 0 AND date BETWEEN ? AND ?`);
    const prevu = semaine ? db.prepare('SELECT valeur FROM planification WHERE groupe_id = ? AND semaine_id = ?') : null;
    bac = groupes.map(g => {
      const posees = pose.get(an, g.id).m / 60;
      const p = prevu ? parseFloat(prevu.get(g.id, semaine.id)?.valeur) : NaN;
      return { ...g, heures_posees: Math.round(posees * 100) / 100,
        reste: Math.round(((g.heures_attribuees || 0) - posees) * 100) / 100,
        prevu_semaine: Number.isFinite(p) ? p : null,
        pose_semaine: Math.round(poseSem.get(an, g.id, lundi, dimanche).m / 6) / 10 };
    });
  }
  /* LA VUE D'UN PROFESSEUR A AUSSI SON BAC (3.5.718, Charles : « je ne sais pas ajouter un cours depuis l'horaire de Sara ») :
     ses attributions de l'année, une carte par cours, activité et groupe. Poser une carte écrit la séance à son nom, avec la
     lettre du groupe (sous_groupe) que lisent les présences. Les heures se comptent sur les séances déjà posées à son nom. */
  if (vue === 'professeur' && cle) {
    const profId = Number(cle);
    const attrs = db.prepare(`SELECT a.id, a.section, a.ue_num, a.code_cours, a.code, a.num_organisation, a.periodes_attribuees,
        t.libelle AS activite, p.nom AS prof_nom, p.prenom AS prof_prenom,
        COALESCE((SELECT cours_nom FROM cours c WHERE c.cours_code = a.code_cours AND c.annee_scolaire = a.annee_scolaire LIMIT 1),
          (SELECT cours_nom FROM cours c WHERE c.cours_code = a.code_cours ORDER BY c.annee_scolaire DESC LIMIT 1)) AS cours_nom
      FROM attribution a LEFT JOIN activite_type t ON t.id = a.activite_id LEFT JOIN professeur p ON p.id = a.professeur_id
      WHERE a.annee_scolaire = ? AND a.professeur_id = ? AND a.code_cours IS NOT NULL AND COALESCE(a.en_conge, 0) = 0
      ORDER BY a.code_cours, a.code`).all(an, profId);
    // Les heures se lisent sur le LIEN réel (3.5.727) : les séances reliées à cette attribution.
    const pose = db.prepare(`SELECT COALESCE(SUM(minutes), 0) AS m FROM horaire_seance WHERE annee_scolaire = ? AND attribution_id = ? AND annule = 0`);
    const poseSem = db.prepare(`SELECT COALESCE(SUM(minutes), 0) AS m FROM horaire_seance WHERE annee_scolaire = ? AND attribution_id = ? AND annule = 0 AND date BETWEEN ? AND ?`);
    bac = attrs.map(a => {
      const sg = String(a.code || '').trim();
      const heures = Math.round((Number(a.periodes_attribuees) || 0) * 50 / 60 * 100) / 100;
      const posees = pose.get(an, a.id).m / 60;
      return { id: `a${a.id}`, attribution_id: a.id, ue_num: a.ue_num, code_cours: a.code_cours, cours_nom: a.cours_nom,
        nom: sg || 'A', activite: a.activite || null, section: a.section, prof_nom: a.prof_nom, prof_prenom: a.prof_prenom,
        heures_attribuees: heures, heures_posees: Math.round(posees * 100) / 100,
        reste: heures ? Math.round((heures - posees) * 100) / 100 : null, prevu_semaine: null,
        pose_semaine: Math.round(poseSem.get(an, a.id, lundi, dimanche).m / 6) / 10 };
    });
  }
  res.json({ annee: an, lundi, jours, semaine, seances, bac });
});

/* LE « + » DE L'HORAIRE (3.5.750, Charles : « bouton + pour horaire ») : les attributions qu'on peut poser, quelle que soit la vue
   (classe : les unités de la classe ; professeur : ses attributions ; local : toutes celles du périmètre), avec les heures déjà
   posées sur le lien réel. La séance se pose ensuite par POST /seance avec `attribution_id` (cours, professeur, groupe, lien). */
r.get('/a-placer', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  const vue = String(req.query.vue || ''), cle = String(req.query.cle || '');
  const perim = getUserSections(req.user);
  let attrs = db.prepare(`SELECT a.id, a.section, a.ue_num, a.code_cours, a.code, a.periodes_attribuees, a.professeur_id,
      t.libelle AS activite, p.nom AS prof_nom, p.prenom AS prof_prenom,
      (SELECT ue_nom FROM ue u WHERE u.ue_num = a.ue_num AND u.annee_scolaire = a.annee_scolaire LIMIT 1) AS ue_nom,
      COALESCE((SELECT cours_nom FROM cours c WHERE c.cours_code = a.code_cours AND c.annee_scolaire = a.annee_scolaire LIMIT 1),
        (SELECT cours_nom FROM cours c WHERE c.cours_code = a.code_cours ORDER BY c.annee_scolaire DESC LIMIT 1)) AS cours_nom
    FROM attribution a LEFT JOIN activite_type t ON t.id = a.activite_id LEFT JOIN professeur p ON p.id = a.professeur_id
    WHERE a.annee_scolaire = ? AND a.code_cours IS NOT NULL AND COALESCE(a.en_conge, 0) = 0
    ORDER BY a.code_cours, a.code`).all(an).filter(a => !perim || perim.includes(a.section));
  if (vue === 'classe' && cle) {
    const [sec, bloc] = cle.split('|');
    const ues = unitesDeClasse(sec, bloc, an);
    attrs = attrs.filter(a => a.section === sec && ues.has(a.ue_num));
  } else if (vue === 'professeur' && cle) {
    attrs = attrs.filter(a => a.professeur_id === Number(cle));
  }
  const pose = db.prepare(`SELECT COALESCE(SUM(minutes), 0) AS m FROM horaire_seance WHERE annee_scolaire = ? AND attribution_id = ? AND annule = 0`);
  res.json(attrs.map(a => {
    const heures = Math.round((Number(a.periodes_attribuees) || 0) * 50 / 60 * 100) / 100;
    const posees = Math.round(pose.get(an, a.id).m / 60 * 100) / 100;
    return { id: a.id, section: a.section, ue_num: a.ue_num, ue_nom: a.ue_nom, professeur_id: a.professeur_id, code_cours: a.code_cours, cours_nom: a.cours_nom, groupe: a.code || null,
      activite: a.activite || null, prof: a.prof_nom ? `${String(a.prof_nom).toUpperCase()} ${a.prof_prenom || ''}`.trim() : null,
      heures, posees, reste: heures ? Math.round((heures - posees) * 100) / 100 : null };
  }));
});

/** Ce que dit une séance posée : ses conflits, calculés contre sa journée. */
function conflitsDeLaSeance(id) {
  const s = db.prepare('SELECT * FROM horaire_seance WHERE id = ?').get(id);
  if (!s) return [];
  const jour = db.prepare('SELECT * FROM horaire_seance WHERE annee_scolaire = ? AND date = ?').all(s.annee_scolaire, s.date);
  return [...(conflitsDe(jour).get(id) || [])];
}
function horaireValide(b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) return 'date attendue (AAAA-MM-JJ)';
  const d = hm(b.heure_debut), f = hm(b.heure_fin);
  if (!(f > d)) return "l'heure de fin doit suivre l'heure de début";
  if (d % 15 || f % 15) return 'les heures se posent au quart d’heure';
  if (d < 7 * 60 || f > 22 * 60) return 'entre 7 h et 22 h';
  return null;
}
function sectionPermise(req, section) {
  const perim = getUserSections(req.user);
  return !perim || perim.includes(section);
}

// POSER une séance, depuis le bac : un groupe, un jour, une heure.
/* « C'EST LA MÊME PERSONNE » : le texte de l'export désigne ce professeur.
   Enregistré pour les imports suivants, et appliqué tout de suite aux séances
   déjà importées sous ce texte sans professeur reconnu — sans ré-import. */
/* LA COORDINATION AUSSI (3.5.749, Charles : « que chaque coordination puisse avoir accès à ses corrections ») : elle dit qui est
   qui, mais seules les séances de SES sections prennent le professeur tout de suite. */
r.post('/alias', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const texte = String(req.body?.texte || '').trim();
  const profId = Number(req.body?.professeur_id);
  if (!texte || !profId) return res.status(400).json({ error: 'Le nom de l’export et le professeur sont requis.' });
  const p = db.prepare('SELECT id, nom, prenom FROM professeur WHERE id = ?').get(profId);
  if (!p) return res.status(404).json({ error: 'professeur introuvable' });
  const k = clean(texte);
  db.prepare(`INSERT INTO horaire_alias_prof (texte, texte_brut, professeur_id, pose_par) VALUES (?, ?, ?, ?)
    ON CONFLICT (texte) DO UPDATE SET professeur_id = excluded.professeur_id, texte_brut = excluded.texte_brut,
      pose_par = excluded.pose_par, pose_le = datetime('now')`).run(k, texte, p.id, qui(req));
  const ids = db.prepare('SELECT id, section, professeur_texte FROM horaire_seance WHERE professeur_id IS NULL AND professeur_texte IS NOT NULL')
    .all().filter(x => clean(x.professeur_texte) === k && sectionPermise(req, x.section)).map(x => x.id);
  const maj = db.prepare('UPDATE horaire_seance SET professeur_id = ? WHERE id = ?');
  db.transaction(() => { for (const id of ids) maj.run(p.id, id); })();
  res.json({ ok: true, seances: ids.length, professeur: `${p.nom} ${p.prenom || ''}`.trim() });
});

r.post('/seance', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const b = req.body || {};
  if (b.attribution_id) {   // depuis le bac d'un professeur (3.5.718)
    const at = db.prepare('SELECT * FROM attribution WHERE id = ?').get(Number(b.attribution_id));
    if (!at || !at.code_cours) return res.status(404).json({ error: 'Attribution inconnue.' });
    if (!sectionPermise(req, at.section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
    const errA = horaireValide(b);
    if (errA) return res.status(400).json({ error: errA });
    const nivA = niveauxEffectifs([at.section], at.annee_scolaire);
    const blocA = String(nivA[at.ue_num] || '').toUpperCase() || null;
    const sg = String(at.code || '').trim() || null;
    const infoA = db.prepare(`INSERT INTO horaire_seance (annee_scolaire, classe, section, bloc, date, heure_debut, heure_fin, minutes,
        cours_code, ue_num, matiere, professeur_id, local_texte, groupe_id, sous_groupe, attribution_id, source, modifie_lucie, cree_par, cree_le)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,?, 'lucie', 1, ?, datetime('now'))`).run(
      at.annee_scolaire, `${at.section} ${blocA || ''}`.trim(), at.section, blocA, b.date, b.heure_debut, b.heure_fin,
      hm(b.heure_fin) - hm(b.heure_debut), at.code_cours, at.ue_num, null, at.professeur_id || null,
      String(b.local_texte || '').trim() || null, sg, at.id, qui(req));
    return res.json({ ok: true, id: infoA.lastInsertRowid, conflits: conflitsDeLaSeance(infoA.lastInsertRowid) });
  }
  const g = db.prepare('SELECT * FROM groupe WHERE id = ?').get(Number(b.groupe_id));
  if (!g) return res.status(404).json({ error: 'Groupe inconnu.' });
  if (!sectionPermise(req, g.section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const err = horaireValide(b);
  if (err) return res.status(400).json({ error: err });
  const niv = niveauxEffectifs([g.section], g.annee_scolaire);
  const bloc = String(niv[g.ue_num] || '').toUpperCase() || null;
  const info = db.prepare(`INSERT INTO horaire_seance (annee_scolaire, classe, section, bloc, date, heure_debut, heure_fin, minutes,
      cours_code, ue_num, matiere, professeur_id, local_texte, groupe_id, source, modifie_lucie, cree_par, cree_le)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'lucie', 1, ?, datetime('now'))`).run(
    g.annee_scolaire, `${g.section} ${bloc || ''}`.trim(), g.section, bloc, b.date, b.heure_debut, b.heure_fin,
    hm(b.heure_fin) - hm(b.heure_debut), g.code_cours, g.ue_num, null, g.professeur_id || null,
    String(b.local_texte || '').trim() || null, g.id, qui(req));
  res.json({ ok: true, id: info.lastInsertRowid, conflits: conflitsDeLaSeance(info.lastInsertRowid) });
});

/* LA SÉRIE D'UNE SÉANCE (3.5.828, idée tirée d'Hyperplanning, maquette validée : « une séance appartient à sa série ; on choisit ce
   que le geste touche »). La série = les séances du même cours, même groupe, même enseignant, même classe, même jour de la semaine et
   mêmes heures, sur l'année, non annulées. Une séance déjà retouchée seule (autre jour ou autres heures) n'en est plus. */
const jourSem = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
function serieDe(s, apres = false) {
  return db.prepare(`SELECT id, date, (SELECT COUNT(*) FROM presence p WHERE p.seance_id = horaire_seance.id) presences FROM horaire_seance
    WHERE annee_scolaire = ? AND id <> ? AND COALESCE(annule, 0) = 0 AND COALESCE(cours_code, '') = ? AND COALESCE(sous_groupe, '') = ?
      AND COALESCE(professeur_id, 0) = ? AND COALESCE(section, '') = ? AND COALESCE(bloc, '') = ? AND heure_debut = ? AND heure_fin = ?
      ${apres ? 'AND date > ?' : ''} ORDER BY date`).all(s.annee_scolaire, s.id, s.cours_code || '', s.sous_groupe || '', s.professeur_id || 0,
    s.section || '', s.bloc || '', s.heure_debut, s.heure_fin, ...(apres ? [s.date] : [])).filter(x => jourSem(x.date) === jourSem(s.date));
}
/* LES SEMAINES D'UN COURS (3.5.831, Charles : « quand je clique sur un cours positionné, j'attends qu'il sélectionne dans la barre
   toutes les semaines où ce cours est positionné, même si l'heure est différente ; mêmes heures : cellules bleues ; heures qui
   divergent : entourées de bleu »). Le cours = même code, même groupe, même classe (section et bloc) ; non annulées. `meme` : même
   jour de la semaine et mêmes heures que la séance cliquée. */
r.get('/occurrences/:id', authRequired, (req, res) => {
  const s = db.prepare('SELECT * FROM horaire_seance WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Séance introuvable.' });
  const l = db.prepare(`SELECT id, date, heure_debut, heure_fin, local_texte, professeur_id,
      (SELECT COUNT(*) FROM presence p WHERE p.seance_id = horaire_seance.id) presences FROM horaire_seance
    WHERE annee_scolaire = ? AND COALESCE(annule, 0) = 0 AND COALESCE(cours_code, '') = ? AND COALESCE(sous_groupe, '') = ?
      AND COALESCE(section, '') = ? AND COALESCE(bloc, '') = ? ORDER BY date, heure_debut`)
    .all(s.annee_scolaire, s.cours_code || '', s.sous_groupe || '', s.section || '', s.bloc || '');
  res.json({ seance: s.id, occurrences: l.map(x => ({ ...x, meme: jourSem(x.date) === jourSem(s.date) && x.heure_debut === s.heure_debut && x.heure_fin === s.heure_fin })) });
});

r.get('/serie/:id', authRequired, (req, res) => {
  const s = db.prepare('SELECT * FROM horaire_seance WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Séance introuvable.' });
  res.json({ suivantes: serieDe(s, true).length, toutes: serieDe(s).length });
});

/* DUPLIQUER UNE SÉANCE (3.5.997, Charles, 4 décembre 2026 : « on ne sait pas dupliquer facilement un cours ; avec un clic
   droit »). La copie garde cours, groupe, enseignant, local et attribution ; elle prend la date et les heures demandées (à défaut,
   les mêmes). Ni présences ni annulation ne la suivent. */
r.post('/seance/:id/dupliquer', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const s = db.prepare('SELECT * FROM horaire_seance WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Séance introuvable.' });
  if (!sectionPermise(req, s.section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const b = { date: req.body?.date || s.date, heure_debut: req.body?.heure_debut || s.heure_debut, heure_fin: req.body?.heure_fin || s.heure_fin };
  const err = horaireValide(b);
  if (err) return res.status(400).json({ error: err });
  const exclues = new Set(['id', 'date', 'heure_debut', 'heure_fin', 'minutes', 'annule', 'annule_motif', 'source', 'modifie_lucie',
    'cree_par', 'cree_le', 'lot_id', 'modifie_par', 'modifie_le', 'prevenus_le', 'prevenus_par', 'local_import']);
  const cols = db.prepare('PRAGMA table_info(horaire_seance)').all().map(c => c.name).filter(c => !exclues.has(c));
  const info = db.prepare(`INSERT INTO horaire_seance (${cols.join(', ')}, date, heure_debut, heure_fin, minutes, source, modifie_lucie, cree_par, cree_le)
    VALUES (${cols.map(() => '?').join(', ')}, ?, ?, ?, ?, 'lucie', 1, ?, datetime('now'))`)
    .run(...cols.map(c => s[c]), b.date, b.heure_debut, b.heure_fin, hm(b.heure_fin) - hm(b.heure_debut), qui(req));
  res.json({ ok: true, id: info.lastInsertRowid, conflits: conflitsDeLaSeance(info.lastInsertRowid) });
});

// DÉPLACER, RALLONGER, CHANGER DE LOCAL, ANNULER.
r.put('/seance/:id', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const s = db.prepare('SELECT * FROM horaire_seance WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Séance introuvable.' });
  if (!sectionPermise(req, s.section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const b = { date: s.date, heure_debut: s.heure_debut, heure_fin: s.heure_fin, ...req.body };
  const err = horaireValide(b);
  if (err) return res.status(400).json({ error: err });
  /* LE PROFESSEUR D'UNE SÉANCE (3.5.724, idée 56 : séances importées au nom de Mme Warnimont au lieu de Mme Van Bogaert). Avec
     `suivantes`, aussi les séances suivantes du même cours, du même groupe et du même professeur (d'origine), dans la même section. */
  let profNouveau = s.professeur_id, suivantes = 0;
  if ('professeur_id' in req.body) {
    profNouveau = Number(req.body.professeur_id) || null;
    if (profNouveau && !db.prepare('SELECT 1 FROM professeur WHERE id = ?').get(profNouveau)) return res.status(404).json({ error: 'Professeur inconnu.' });
  }
  /* LE LIEN À L'ATTRIBUTION (3.5.727) : donné explicitement (`attribution_id`, 0 = délier), sinon recalculé quand le professeur change
     (l'attribution de ce professeur pour le même cours et le même groupe). Une attribution désignée fixe aussi le professeur s'il
     n'est pas donné. */
  /* LE GROUPE D'UNE SÉANCE (3.5.750, Charles : « possibilité de changer le Ts en groupe ») : vide = toute la classe. Sans attribution
     donnée, le lien se recalcule pour le nouveau groupe (l'attribution du professeur pour ce cours et ce groupe). */
  const groupeChange = 'sous_groupe' in req.body && (String(req.body.sous_groupe || '').trim() || null) !== (s.sous_groupe || null);
  const sgNouveau = groupeChange ? (String(req.body.sous_groupe || '').trim() || null) : s.sous_groupe;
  let attrNouvelle = s.attribution_id ?? null;
  if ('attribution_id' in req.body) {
    attrNouvelle = Number(req.body.attribution_id) || null;
    if (attrNouvelle) {
      const at = db.prepare('SELECT id, code_cours, professeur_id, annee_scolaire FROM attribution WHERE id = ?').get(attrNouvelle);
      if (!at || at.code_cours !== s.cours_code || at.annee_scolaire !== s.annee_scolaire) return res.status(400).json({ error: 'Cette attribution n’est pas celle du cours de la séance.' });
      if (!('professeur_id' in req.body) && at.professeur_id) profNouveau = at.professeur_id;
    }
  } else if (('professeur_id' in req.body && profNouveau !== s.professeur_id) || groupeChange) {
    attrNouvelle = profNouveau ? attributionPour(s.annee_scolaire, { ...s, sous_groupe: sgNouveau }, profNouveau) : null;
  }
  /* L'EXAMEN DANS L'HORAIRE (3.5.778, Marie Lambert, idée 67 : « une case à cocher sur le cours dans l'horaire pour stipuler que
     c'est l'examen, et que la date aille dans le calendrier ; en cas de changement d'horaire, la date suit »). `examen` = 1 (première
     session) ou 2 (seconde), vide sinon. Marquée, la séance écrit sa date, son heure et son local dans le calendrier des sessions
     (epreuve_session1 / deliberation_session2, la ligne de SON cours), et les réécrit à chaque déplacement. Retirer la marque ne
     touche pas au calendrier. */
  const annuleNouveau = 'annule' in req.body ? (req.body.annule ? 1 : 0) : (s.annule ? 1 : 0);
  let motifNouveau = annuleNouveau ? (req.body.annule_motif !== undefined ? String(req.body.annule_motif || '') : (s.annule_motif || '')) : null;
  if (annuleNouveau && !MOTIFS_ANNULATION[motifNouveau]) {
    if (s.annule && !('annule' in req.body && req.body.annule_motif !== undefined)) motifNouveau = s.annule_motif || 'autre';   // une ancienne annulation garde son état
    else return res.status(400).json({ error: 'Choisissez le motif de l’annulation.' });
  }
  const examenNouveau = 'examen' in req.body ? ([1, 2].includes(Number(req.body.examen)) ? Number(req.body.examen) : null) : (s.examen ?? null);
  if (examenNouveau && (!s.ue_num || !s.cours_code)) return res.status(400).json({ error: 'Cette séance n’a pas de cours rattaché : elle ne peut pas porter l’examen.' });
  db.transaction(() => {
    db.prepare('UPDATE horaire_seance SET examen = ? WHERE id = ?').run(examenNouveau, s.id);
    db.prepare('UPDATE horaire_seance SET annule_motif = ? WHERE id = ?').run(motifNouveau, s.id);
    if ('local_texte' in req.body && (String(req.body.local_texte || '').trim() || null) !== (s.local_texte || null)) db.prepare('UPDATE horaire_seance SET local_import = 0 WHERE id = ?').run(s.id);
    db.prepare(`UPDATE horaire_seance SET date = ?, heure_debut = ?, heure_fin = ?, minutes = ?,
        local_texte = ?, annule = ?, commentaire = ?, professeur_id = ?, attribution_id = ?, sous_groupe = ?, modifie_lucie = 1, modifie_par = ?, modifie_le = datetime('now')
      WHERE id = ?`).run(b.date, b.heure_debut, b.heure_fin, hm(b.heure_fin) - hm(b.heure_debut),
      'local_texte' in req.body ? (String(req.body.local_texte || '').trim() || null) : s.local_texte,
      'annule' in req.body ? (req.body.annule ? 1 : 0) : s.annule,
      'commentaire' in req.body ? (String(req.body.commentaire || '').trim() || null) : s.commentaire,
      profNouveau, attrNouvelle, sgNouveau, qui(req), s.id);
    if (('professeur_id' in req.body || 'attribution_id' in req.body || groupeChange) && req.body.suivantes
      && (profNouveau !== s.professeur_id || attrNouvelle !== (s.attribution_id ?? null) || groupeChange)) {
      suivantes = db.prepare(`UPDATE horaire_seance SET professeur_id = ?, attribution_id = ?, sous_groupe = ?, modifie_lucie = 1, modifie_par = ?, modifie_le = datetime('now')
        WHERE annee_scolaire = ? AND id <> ? AND date > ? AND COALESCE(cours_code, '') = ? AND COALESCE(sous_groupe, '') = ?
          AND COALESCE(professeur_id, 0) = ? AND COALESCE(section, '') = ?`)
        .run(profNouveau, attrNouvelle, sgNouveau, qui(req), s.annee_scolaire, s.id, s.date, s.cours_code || '', s.sous_groupe || '', s.professeur_id || 0, s.section || '').changes;
    }
  })();
  // LA SÉRIE SUIT LE DÉPLACEMENT (3.5.828) : même décalage de jour, mêmes nouvelles heures ; une séance qui porte des présences garde sa place.
  let serie = null;
  if (['suivantes', 'toutes'].includes(req.body.serie) && (b.date !== s.date || b.heure_debut !== s.heure_debut || b.heure_fin !== s.heure_fin)) {
    const decal = Math.round((Date.parse(b.date + 'T12:00:00Z') - Date.parse(s.date + 'T12:00:00Z')) / 86400000);
    const membres = serieDe(s, req.body.serie === 'suivantes');
    const gardees = membres.filter(x => x.presences > 0), bougees = membres.filter(x => !x.presences);
    const maj = db.prepare(`UPDATE horaire_seance SET date = ?, heure_debut = ?, heure_fin = ?, minutes = ?, modifie_lucie = 1, modifie_par = ?, modifie_le = datetime('now') WHERE id = ?`);
    db.transaction(() => { for (const x of bougees) maj.run(ajouterJours(x.date, decal), b.heure_debut, b.heure_fin, hm(b.heure_fin) - hm(b.heure_debut), qui(req), x.id); })();
    serie = { deplacees: bougees.length, gardees: gardees.map(x => x.date), ids: bougees.map(x => x.id) };
  }
  const calendrier = examenNouveau ? poserExamenAuCalendrier(s.id) : null;
  res.json({ ok: true, suivantes, serie, conflits: conflitsDeLaSeance(s.id), calendrier });
});

/* La date d'examen d'une séance marquée, recopiée au calendrier des sessions (ligne du cours). */
function poserExamenAuCalendrier(id) {
  const x = db.prepare('SELECT * FROM horaire_seance WHERE id = ?').get(id);
  if (!x?.examen || !x.ue_num || !x.cours_code) return null;
  const ses = x.examen === 2 ? 2 : 1;
  const table = ses === 2 ? 'deliberation_session2' : 'epreuve_session1';
  const p = ses === 2 ? 's2' : 's1';
  try {
    db.prepare(`INSERT INTO ${table} (ue_num, annee_scolaire, cours_code, ${p}_date, ${p}_heure, ${p}_local)
      VALUES (?,?,?,?,?,?)
      ON CONFLICT(ue_num, annee_scolaire, cours_code) DO UPDATE SET ${p}_date = excluded.${p}_date, ${p}_heure = excluded.${p}_heure,
        ${p}_local = COALESCE(excluded.${p}_local, ${p}_local)`)
      .run(Number(x.ue_num), x.annee_scolaire, String(x.cours_code), x.date, x.heure_debut || null, x.local_texte || null);
    return { session: ses, cours_code: x.cours_code, date: x.date, heure: x.heure_debut };
  } catch (e) { console.error('[examen → calendrier]', e.message); return { erreur: e.message }; }
}

/* RELIER LES SÉANCES AUX ATTRIBUTIONS (3.5.727, lib/lienAttribution.js) : le plan (d'office, et les cas à trancher), puis l'écriture. */
r.get('/liaison', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  res.json(planLiaison(an, { sections: getUserSections(req.user), section: req.query.section || null }));
});
r.post('/liaison', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const an = req.body?.annee || anneeDeTravail(req);
  const choix = req.body?.choix && typeof req.body.choix === 'object' ? req.body.choix : {};
  res.json(appliquerLiaison(an, { auto: req.body?.auto !== false, choix, sections: getUserSections(req.user), section: req.body?.section || null, par: qui(req) }));
});

// LE CONTRÔLE DE L'HORAIRE (3.5.746) : ce que l'horaire et les attributions ne racontent pas de la même façon.
r.get('/controle', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  try { res.json(controleHoraire(req.query.annee || anneeDeTravail(req), { sections: getUserSections(req.user), section: req.query.section || null })); }
  catch (e) { console.error('[contrôle horaire]', e); res.status(500).json({ error: e.message }); }
});
// AU MOINS LE DOSSIER, POUR CHAQUE ÉTUDIANT (3.5.780) : lib/controleHoraire.js, minimumDossier().
r.get('/controle/minimum', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  try { res.json(minimumDossier(req.query.annee || anneeDeTravail(req), { sections: getUserSections(req.user), section: req.query.section || null })); }
  catch (e) { console.error('[minimum du dossier]', e); res.status(500).json({ error: e.message }); }
});
r.post('/controle/prendre', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  try { res.json(prendreAttribution(Array.isArray(req.body?.ids) ? req.body.ids : [], req.body?.attribution_id, { sections: getUserSections(req.user), par: qui(req) })); }
  catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

r.delete('/seance/:id', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const s = db.prepare('SELECT * FROM horaire_seance WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Séance introuvable.' });
  if (!sectionPermise(req, s.section)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  if (db.prepare('SELECT 1 FROM presence WHERE seance_id = ? LIMIT 1').get(s.id)) {
    return res.status(409).json({ error: 'Cette séance porte des présences encodées : elle ne se supprime pas. '
      + 'Si elle n’a pas eu lieu, annulez-la.' });
  }
  db.prepare('DELETE FROM horaire_seance WHERE id = ?').run(s.id);
  res.json({ ok: true });
});

/* RECOPIER UNE SEMAINE — l'essentiel d'un horaire est une semaine type répétée.
   Simulation d'abord. On ne pose rien un jour férié ni dans une semaine qui
   n'est pas de cours ; une séance identique déjà là n'est pas doublée. */
r.post('/recopier', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const an = req.body?.annee || anneeDeTravail(req);
  const [sec, bloc] = String(req.body?.cle || '').split('|');
  if (!sec || !bloc) return res.status(400).json({ error: 'classe requise' });
  if (!sectionPermise(req, sec)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
  const source = lundiDe(String(req.body?.lundi || ''));
  const cibles = [...new Set((Array.isArray(req.body?.cibles) ? req.body.cibles : []).map(x => lundiDe(String(x))))].filter(x => x !== source);
  const simulation = req.body?.simulation !== false;
  const modele = db.prepare(`SELECT * FROM horaire_seance WHERE annee_scolaire = ? AND section = ? AND bloc = ? AND annule = 0
    AND date BETWEEN ? AND ?`).all(an, sec, bloc, source, ajouterJours(source, 6));
  if (!modele.length) return res.status(409).json({ error: 'La semaine modèle est vide.' });
  const existe = db.prepare(`SELECT 1 FROM horaire_seance WHERE annee_scolaire = ? AND date = ? AND heure_debut = ?
    AND COALESCE(groupe_id, 0) = COALESCE(?, 0) AND COALESCE(cours_code, '') = COALESCE(?, '') LIMIT 1`);
  const semaineDe = db.prepare(`SELECT type, label FROM annee_calendrier WHERE annee_scolaire = ? AND date_debut <= ? AND date_fin >= ?`);
  const ins = db.prepare(`INSERT INTO horaire_seance (annee_scolaire, classe, section, bloc, date, heure_debut, heure_fin, minutes,
      cours_code, ue_num, matiere, professeur_id, local_texte, groupe_id, source, modifie_lucie, cree_par, cree_le)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'lucie', 1, ?, datetime('now'))`);
  const rapport = [];
  const aEcrire = [];
  for (const lundi of cibles) {
    const sem = semaineDe.get(an, ajouterJours(lundi, 4), lundi);
    if (sem && sem.type !== 'cours') { rapport.push({ lundi, creees: 0, ignorees: modele.length, raison: sem.label || sem.type }); continue; }
    const feries = joursFeries(Number(lundi.slice(0, 4)));
    let n = 0, ign = 0; const motifs = new Set();
    for (const m of modele) {
      const decal = Math.round((new Date(m.date + 'T12:00:00Z') - new Date(source + 'T12:00:00Z')) / 86400000);
      const d = ajouterJours(lundi, decal);
      if (feries.has(d)) { ign++; motifs.add(`${feries.get(d)} (${d})`); continue; }
      if (existe.get(an, d, m.heure_debut, m.groupe_id, m.cours_code)) { ign++; motifs.add('déjà posée'); continue; }
      aEcrire.push([m, d]); n++;
    }
    rapport.push({ lundi, creees: n, ignorees: ign, raison: [...motifs].join(', ') || null });
  }
  if (!simulation) {
    db.transaction(() => {
      for (const [m, d] of aEcrire) ins.run(an, m.classe, m.section, m.bloc, d, m.heure_debut, m.heure_fin, m.minutes,
        m.cours_code, m.ue_num, m.matiere, m.professeur_id, m.local_texte, m.groupe_id, qui(req));
    })();
  }
  res.json({ ok: true, simulation, modele: modele.length, rapport, total: aEcrire.length });
});

/* CHANGER LE COURS DE PLUSIEURS SÉANCES (Charles, 24 novembre 2026 : « dans l'horaire importé
   d'Hyperplanning, du 19/09 au 4/12, Perez donne psychologie générale et non pédagogie générale ;
   un moyen de changer en un coup tous les cours »). Un cours d'origine, une période, et au moins
   un filtre de plus (professeur, classe ou section) : jamais tout l'horaire d'un cours d'un seul
   geste. Simulation d'abord. La séance garde son id : ses présences la suivent, c'est voulu. Elle
   devient `modifie_lucie` — un réimport ne la remet pas sur l'ancien cours. Son groupe n'est
   gardé que s'il porte le nouveau cours (le bac compterait les heures au mauvais cours). */
const filtreChangement = (b, req) => {
  const an = String(b.annee || anneeDeTravail(req));
  const de = String(b.cours_code_de || '').trim();
  const du = String(b.du || ''), au = String(b.au || '');
  const prof = Number(b.professeur_id) || null;
  const classe = String(b.classe || '').trim() || null;
  const section = String(b.section || '').trim() || null;
  if (!de) return { erreur: 'Le cours actuel est requis.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(du) || !/^\d{4}-\d{2}-\d{2}$/.test(au) || au < du)
    return { erreur: 'La période (du / au) est requise, la fin après le début.' };
  if (!prof && !classe && !section) return { erreur: 'Précisez le professeur, la classe ou la section : on ne change pas tout l’horaire d’un cours d’un seul geste.' };
  const cond = ['s.annee_scolaire = ?', 's.cours_code = ?', 's.date BETWEEN ? AND ?'];
  const args = [an, de, du, au];
  if (prof) { cond.push('s.professeur_id = ?'); args.push(prof); }
  if (classe) { cond.push('s.classe = ?'); args.push(classe); }
  if (section) { cond.push('s.section = ?'); args.push(section); }
  return { an, de, cond: cond.join(' AND '), args };
};

// Les choix de la fenêtre : professeurs présents dans l'horaire de l'année, cours qu'un professeur
// y porte sur la période, cours de l'année.
r.get('/changer-cours/choix', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const an = String(req.query.annee || anneeDeTravail(req));
  const profs = db.prepare(`SELECT DISTINCT p.id, p.nom, p.prenom FROM horaire_seance s JOIN professeur p ON p.id = s.professeur_id
    WHERE s.annee_scolaire = ? ORDER BY p.nom, p.prenom`).all(an);
  const prof = Number(req.query.professeur_id) || null;
  const du = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.du || '')) ? String(req.query.du) : '0000-00-00';
  const au = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.au || '')) ? String(req.query.au) : '9999-12-31';
  const actuels = prof ? db.prepare(`SELECT s.cours_code, COUNT(*) AS seances, MIN(s.date) AS premiere, MAX(s.date) AS derniere,
      COALESCE((SELECT cours_nom FROM cours c WHERE c.cours_code = s.cours_code AND c.annee_scolaire = s.annee_scolaire LIMIT 1),
        MAX(s.matiere)) AS cours_nom
    FROM horaire_seance s WHERE s.annee_scolaire = ? AND s.professeur_id = ? AND s.date BETWEEN ? AND ? AND s.cours_code IS NOT NULL
    GROUP BY s.cours_code ORDER BY s.cours_code`).all(an, prof, du, au) : [];
  const cours = db.prepare(`SELECT cours_code, MIN(cours_nom) AS cours_nom, MIN(ue_num) AS ue_num, MIN(section) AS section
    FROM cours WHERE annee_scolaire = ? AND cours_code IS NOT NULL GROUP BY cours_code`).all(an)
    .sort((a, b) => String(a.cours_code).localeCompare(String(b.cours_code), 'fr', { numeric: true }));
  // Pour « Modifier plusieurs séances » (3.5.822) : tous les professeurs et les locaux de l'école.
  const tousProfs = db.prepare(`SELECT id, nom, prenom FROM professeur WHERE COALESCE(est_a_designer, 0) = 0 ORDER BY nom, prenom`).all();
  let locaux = [];
  try { locaux = db.prepare(`SELECT nom, type, places, COALESCE(externe, 0) externe FROM local WHERE COALESCE(actif, 1) = 1 ORDER BY COALESCE(externe, 0), nom`).all(); } catch { /* */ }
  res.json({ annee: an, profs, actuels, cours, tous_profs: tousProfs, locaux });
});

r.post('/changer-cours', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const b = req.body || {};
  const f = filtreChangement(b, req);
  if (f.erreur) return res.status(400).json({ error: f.erreur });
  const vers = String(b.cours_code_vers || '').trim();
  const simulation = b.simulation !== false;
  // LA LISTE SEULE (3.5.822) : « Modifier plusieurs séances » lit d'abord les séances du filtre, sans nouveau cours.
  if (!vers && !(simulation && b.liste_seule)) return res.status(400).json({ error: 'Le nouveau cours est requis.' });
  if (vers && vers === f.de) return res.status(400).json({ error: 'Le nouveau cours est le cours actuel.' });
  const cible = vers ? db.prepare('SELECT cours_code, ue_num, cours_nom FROM cours WHERE annee_scolaire = ? AND cours_code = ? LIMIT 1').get(f.an, vers) : { cours_code: null };
  if (!cible) return res.status(404).json({ error: `Le cours ${vers} n’existe pas en ${f.an}.` });
  const seances = db.prepare(`SELECT s.id, s.date, s.heure_debut, s.heure_fin, s.classe, s.section, s.annule, s.groupe_id, s.local_texte,
      p.nom AS prof_nom, p.prenom AS prof_prenom, s.professeur_texte,
      (SELECT COUNT(*) FROM presence pr WHERE pr.seance_id = s.id) AS presences
    FROM horaire_seance s LEFT JOIN professeur p ON p.id = s.professeur_id
    WHERE ${f.cond} ORDER BY s.date, s.heure_debut`).all(...f.args);
  const hors = seances.filter(s => !sectionPermise(req, s.section));
  if (hors.length) return res.status(403).json({ error: `${hors.length} séance(s) d’une section hors de votre périmètre : précisez la classe ou la section.` });
  const liste = seances.map(s => ({ id: s.id, date: s.date, heure_debut: s.heure_debut, heure_fin: s.heure_fin,
    classe: s.classe, annule: !!s.annule, presences: s.presences, local: s.local_texte || '',
    professeur: [s.prof_nom, s.prof_prenom].filter(Boolean).join(' ') || s.professeur_texte || '' }));
  const resume = { simulation, de: f.de, vers: { cours_code: cible.cours_code, cours_nom: cible.cours_nom, ue_num: cible.ue_num },
    seances: liste, total: liste.length, presences: liste.reduce((t, s) => t + s.presences, 0) };
  if (simulation || !liste.length) return res.json(resume);
  if (!vers) return res.status(400).json({ error: 'Le nouveau cours est requis.' });
  const groupeDe = db.prepare('SELECT code_cours FROM groupe WHERE id = ?');
  const maj = db.prepare(`UPDATE horaire_seance SET cours_code = ?, ue_num = ?, matiere = NULL, groupe_id = ?,
      modifie_lucie = 1, modifie_par = ?, modifie_le = datetime('now') WHERE id = ?`);
  const par = qui(req);
  db.transaction(() => {
    for (const s of seances) {
      const g = s.groupe_id ? groupeDe.get(s.groupe_id) : null;
      maj.run(cible.cours_code, cible.ue_num ?? null, g && g.code_cours === cible.cours_code ? s.groupe_id : null, par, s.id);
    }
  })();
  res.json({ ...resume, simulation: false, ecrit: liste.length });
});

/* MODIFIER PLUSIEURS SÉANCES D'UN COUP (3.5.822, Charles, 30 novembre 2026 : « sélectionner un cours ou toutes les occurrences de
   ce cours et le changer — le cours, le local, le prof… tous les paramètres d'un ou de plusieurs cours d'un coup »). Les séances
   cochées (ids), et ce qui change : cours, professeur, local, heures. Ce qui n'est pas donné ne bouge pas. Simulation d'abord ; une
   séance modifiée ici n'est plus écrasée par un réimport (modifie_lucie). */
r.post('/modifier-seances', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const b = req.body || {};
  const an = String(b.annee || anneeDeTravail(req));
  const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Boolean);
  if (!ids.length) return res.status(400).json({ error: 'Cochez au moins une séance.' });
  const ch = b.changer || {};
  const set = [], vals = [];
  let cible = null;
  if (ch.cours_code) {
    cible = db.prepare('SELECT cours_code, ue_num, cours_nom FROM cours WHERE annee_scolaire = ? AND cours_code = ? LIMIT 1').get(an, String(ch.cours_code));
    if (!cible) return res.status(404).json({ error: `Le cours ${ch.cours_code} n’existe pas en ${an}.` });
    set.push('cours_code = ?', 'ue_num = ?', 'matiere = NULL'); vals.push(cible.cours_code, cible.ue_num ?? null);
  }
  if (ch.professeur_id) {
    const p = db.prepare('SELECT id, nom, prenom FROM professeur WHERE id = ?').get(Number(ch.professeur_id));
    if (!p) return res.status(404).json({ error: 'Professeur introuvable.' });
    set.push('professeur_id = ?', 'professeur_texte = ?'); vals.push(p.id, `${String(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim());
  }
  if (ch.local_texte !== undefined && ch.local_texte !== null && String(ch.local_texte).trim() !== '') { set.push('local_texte = ?', 'local_import = 0'); vals.push(String(ch.local_texte).trim()); }
  const hh = v => /^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : null;
  if (ch.heure_debut && !hh(ch.heure_debut)) return res.status(400).json({ error: 'Heure de début invalide (hh:mm).' });
  if (ch.heure_fin && !hh(ch.heure_fin)) return res.status(400).json({ error: 'Heure de fin invalide (hh:mm).' });
  if (ch.heure_debut && ch.heure_fin && ch.heure_fin <= ch.heure_debut) return res.status(400).json({ error: 'L’heure de fin doit suivre l’heure de début.' });
  if (ch.heure_debut) { set.push('heure_debut = ?'); vals.push(ch.heure_debut); }
  if (ch.heure_fin) { set.push('heure_fin = ?'); vals.push(ch.heure_fin); }
  // Annuler (ou rétablir) toutes les séances choisies, depuis la barre des semaines (3.5.825).
  if (ch.annule !== undefined && ch.annule !== null) {
    if (ch.annule && !MOTIFS_ANNULATION[ch.annule_motif]) return res.status(400).json({ error: 'Choisissez le motif de l’annulation.' });
    set.push('annule = ?', 'annule_motif = ?'); vals.push(ch.annule ? 1 : 0, ch.annule ? ch.annule_motif : null);
  }
  if (!set.length) return res.status(400).json({ error: 'Rien à changer : choisissez au moins un paramètre.' });
  const seances = db.prepare(`SELECT * FROM horaire_seance WHERE annee_scolaire = ? AND id IN (${ids.map(() => '?').join(',')})`).all(an, ...ids);
  if (seances.length !== ids.length) return res.status(404).json({ error: 'Une séance cochée n’existe plus : relisez la liste.' });
  const hors = seances.filter(x => !sectionPermise(req, x.section));
  if (hors.length) return res.status(403).json({ error: `${hors.length} séance(s) d’une section hors de votre périmètre.` });
  const incoherentes = seances.filter(x => (ch.heure_debut || x.heure_debut) >= (ch.heure_fin || x.heure_fin));
  if (incoherentes.length) return res.status(400).json({ error: `${incoherentes.length} séance(s) finiraient avant de commencer : donnez aussi l’autre heure.` });
  if (b.simulation !== false) return res.json({ simulation: true, total: seances.length });
  const par = qui(req);
  const groupeDe = db.prepare('SELECT code_cours FROM groupe WHERE id = ?');
  db.transaction(() => {
    for (const x of seances) {
      const extra = [], ev = [];
      if (cible) {
        const g = x.groupe_id ? groupeDe.get(x.groupe_id) : null; extra.push('groupe_id = ?'); ev.push(g && g.code_cours === cible.cours_code ? x.groupe_id : null);
        // Le lien à l'attribution suit le nouveau cours (3.5.832) : l'ancienne attribution compterait ces heures au mauvais cours.
        let at = null; try { const p0 = ch.professeur_id ? Number(ch.professeur_id) : x.professeur_id; at = p0 ? attributionPour(an, { ...x, cours_code: cible.cours_code, ue_num: cible.ue_num }, p0) : null; } catch { /* */ }
        extra.push('attribution_id = ?'); ev.push(at || null);
      }
      if (ch.heure_debut || ch.heure_fin) {
        const d = ch.heure_debut || x.heure_debut, f = ch.heure_fin || x.heure_fin;
        const m = (Number(f.slice(0, 2)) * 60 + Number(f.slice(3, 5))) - (Number(d.slice(0, 2)) * 60 + Number(d.slice(3, 5)));
        extra.push('minutes = ?'); ev.push(m);
      }
      db.prepare(`UPDATE horaire_seance SET ${[...set, ...extra].join(', ')}, modifie_lucie = 1, modifie_par = ?, modifie_le = datetime('now') WHERE id = ?`)
        .run(...vals, ...ev, par, x.id);
    }
  })();
  res.json({ ok: true, ecrit: seances.length });
});

r.get('/motifs-annulation', authRequired, (req, res) => res.json(MOTIFS_ANNULATION));

/* L'HORAIRE DEVIENT UNE PIÈCE (3.5.829, idée tirée d'Hyperplanning, maquette validée : « imprimer, ou envoyer à chacun le sien »).
   Pour une classe, un enseignant ou un local ; sur une période (les semaines allumées) ; trois formes : la semaine type (une grille,
   chaque séance avec ses semaines et ses exceptions), semaine par semaine (une page chacune), la liste des séances. L'enveloppe
   commune et le pied de Lucie ; l'aperçu l'imprime ou l'envoie. */
r.get('/document', authRequired, (req, res) => {
  const an = String(req.query.annee || anneeDeTravail(req));
  const vue = ['classe', 'professeur', 'local'].includes(req.query.vue) ? req.query.vue : 'classe';
  const cle = String(req.query.cle || '');
  const forme = ['type', 'semaines', 'liste'].includes(req.query.forme) ? req.query.forme : 'type';
  const du = /^\d{4}-\d{2}-\d{2}$/.test(req.query.du || '') ? req.query.du : null;
  const au = /^\d{4}-\d{2}-\d{2}$/.test(req.query.au || '') ? req.query.au : null;
  if (!cle || !du || !au) return res.status(400).json({ error: 'Choisissez la classe, l’enseignant ou le local, et la période.' });
  let where = '', args = [], titre = '';
  if (vue === 'classe') { const [sec, bloc] = cle.split('|'); where = 's.section = ? AND s.bloc = ?'; args = [sec, bloc]; titre = `${sec} · ${bloc}`; }
  if (vue === 'professeur') { where = 's.professeur_id = ?'; args = [Number(cle)]; const p = db.prepare('SELECT nom, prenom FROM professeur WHERE id = ?').get(Number(cle)); titre = p ? `${p.prenom || ''} ${String(p.nom || '').toUpperCase()}`.trim() : 'Enseignant'; }
  if (vue === 'local') { where = 's.local_texte = ?'; args = [cle]; titre = `Local ${cle}`; }
  const ss = db.prepare(`${SEANCE_SQL} WHERE s.annee_scolaire = ? AND s.date BETWEEN ? AND ? AND ${where} ORDER BY s.date, s.heure_debut`).all(an, du, au, ...args)
    .filter(x => sectionPermise(req, x.section) || vue !== 'classe');
  const esc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const fr = d => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
  const prof = x => [x.prof_prenom, x.prof_nom ? String(x.prof_nom).toUpperCase() : ''].filter(Boolean).join(' ') || x.professeur_texte || '';
  const quoi = x => `<b>${esc(x.cours_code || '')}</b> ${esc(x.cours_nom || x.matiere || '')}${x.sous_groupe ? ` · gr. ${esc(x.sous_groupe)}` : ''}`;
  const qui = x => [vue !== 'professeur' ? prof(x) : '', vue !== 'local' ? (x.local_texte || '') : ''].filter(Boolean).map(esc).join(' · ');
  const lundiDe = d => ajouterJours(d, -jourSem(d));
  const semaines = [...new Set(ss.map(x => lundiDe(x.date)))].sort();
  const nbSem = (() => { let n = 0; for (let l = lundiDe(du); l <= au; l = ajouterJours(l, 7)) n++; return n; })();
  const grille = (items, note) => {
    const jours = [...new Set(items.map(x => x.j))].sort((a, b2) => a - b2);
    const jj = jours.length ? [0, 1, 2, 3, 4, ...(jours.some(j => j >= 5) ? [5] : [])] : [0, 1, 2, 3, 4];
    const creneaux = [...new Set(items.map(x => `${x.heure_debut}|${x.heure_fin}`))].sort();
    return `<table class="hz"><thead><tr><th></th>${jj.map(j => `<th>${JOURS[j]}</th>`).join('')}</tr></thead><tbody>
      ${creneaux.map(c => { const [d, f] = c.split('|'); return `<tr><td class="h">${d}<br>${f}</td>${jj.map(j => `<td>${items.filter(x => x.j === j && x.heure_debut === d && x.heure_fin === f)
        .map(x => `<div class="t${x.annule ? ' ann' : ''}">${quoi(x)}<div class="q">${qui(x)}</div>${note ? note(x) : ''}</div>`).join('')}</td>`).join('')}</tr>`; }).join('')}
      </tbody></table>`;
  };
  let corps = '';
  if (forme === 'type') {
    const g = new Map();
    for (const x of ss.filter(y => !y.annule)) {
      const k = [jourSem(x.date), x.heure_debut, x.heure_fin, x.cours_code, x.sous_groupe || '', x.professeur_id || '', x.local_texte || ''].join('|');
      if (!g.has(k)) g.set(k, { ...x, j: jourSem(x.date), dates: [] });
      g.get(k).dates.push(x.date);
    }
    const note = x => {
      const sem = new Set(x.dates.map(lundiDe));
      const manque = semaines.filter(l => !sem.has(l));
      return `<div class="n">${sem.size === semaines.length ? `${sem.size} semaine(s)` : manque.length <= 4 ? `sauf ${manque.map(l => fr(ajouterJours(l, x.j))).join(', ')}` : `${sem.size} semaine(s) sur ${semaines.length}`}</div>`;
    };
    corps = grille([...g.values()], note);
    const annulees = ss.filter(y => y.annule);
    if (annulees.length) corps += `<p class="m">Séances annulées sur la période : ${annulees.map(y => `${fr(y.date)} ${esc(y.cours_code || '')}`).join(', ')}.</p>`;
  } else if (forme === 'semaines') {
    corps = semaines.map((l, i) => `<section class="${i ? 'saut' : ''}"><h3>Semaine du ${fr(l)} au ${fr(ajouterJours(l, 6))}</h3>
      ${grille(ss.filter(x => lundiDe(x.date) === l).map(x => ({ ...x, j: jourSem(x.date) })), x => x.annule ? '<div class="n">annulée</div>' : '')}</section>`).join('');
  } else {
    corps = `<table class="ls"><thead><tr><th>Date</th><th>Heures</th><th>Cours</th>${vue !== 'professeur' ? '<th>Enseignant</th>' : ''}${vue !== 'local' ? '<th>Local</th>' : ''}<th></th></tr></thead><tbody>
      ${ss.map(x => `<tr${x.annule ? ' class="ann"' : ''}><td>${JOURS[jourSem(x.date)].slice(0, 3).toLowerCase()}. ${fr(x.date)}</td><td>${x.heure_debut}–${x.heure_fin}</td><td>${quoi(x)}</td>
        ${vue !== 'professeur' ? `<td>${esc(prof(x))}</td>` : ''}${vue !== 'local' ? `<td>${esc(x.local_texte || '')}</td>` : ''}<td>${x.annule ? `annulée${x.annule_motif && MOTIFS_ANNULATION[x.annule_motif] ? ` (${esc(MOTIFS_ANNULATION[x.annule_motif].toLowerCase())})` : ''}` : ''}</td></tr>`).join('')}
      </tbody></table>`;
  }
  if (!ss.length) corps = '<p class="m">Aucune séance sur la période.</p>';
  const sous = `Du ${fr(du)}/${du.slice(0, 4)} au ${fr(au)}/${au.slice(0, 4)} · ${nbSem} semaine(s) · ${an}`;
  const html = envelopperDocument({
    html: corps, titre: `Horaire — ${titre}`, orientation: forme === 'liste' ? 'portrait' : 'paysage',
    entete: { titre: `Horaire — ${titre}`, sous },
    styles: `
.hz{width:100%;border-collapse:collapse;font-size:8.5pt;table-layout:fixed}
.hz th{background:#EEF2F7;padding:1.5mm;text-align:left;font-weight:600}
.hz td{border-top:0.3mm solid #D8DCE4;padding:1mm;vertical-align:top}
.hz td.h{width:14mm;color:#5B6B80;font-size:8pt}
.hz .t{background:#EEF4FA;border-left:0.8mm solid #19537E;padding:1mm 1.5mm;margin-bottom:1mm;break-inside:avoid}
.hz .t.ann{text-decoration:line-through;opacity:.6}
.hz .q{color:#5B6B80;font-size:7.5pt}.hz .n{font-size:7pt;color:#8A4006}
.ls{width:100%;border-collapse:collapse;font-size:9pt}.ls th{background:#EEF2F7;text-align:left;padding:1.5mm}
.ls td{border-top:0.3mm solid #D8DCE4;padding:1.2mm 1.5mm;vertical-align:top}.ls tr.ann td{color:#8A97A8;text-decoration:line-through}
h3{font-size:11pt;margin:0 0 2mm}.saut{break-before:page}.m{font-size:9pt;color:#5B6B80;margin-top:3mm}` });
  res.json({ html, titre: `Horaire — ${titre}`, nom_fichier: `Horaire_${titre.replace(/[^A-Za-z0-9]+/g, '_')}_${du}_${au}.pdf` });
});

/* OÙ L'ON PEUT POSER (3.5.827, idée tirée d'Hyperplanning, maquette validée : « on prend une carte du bac : la grille dit où elle peut
   aller »). Pour chaque case de la base de l'école (planning_base) et chaque semaine allumée : impossible si férié, contrainte rouge
   (enseignant, section, bloc, UE, cours), enseignant déjà pris ou classe déjà en cours ; à éviter si une contrainte orange ;
   sinon libre. La case dit combien de semaines restent possibles, et la première raison qui bloque. Lu seulement. */
r.post('/diagnostic', authRequired, (req, res) => {
  const b = req.body || {};
  const an = String(b.annee || anneeDeTravail(req));
  const lundis = (Array.isArray(b.lundis) ? b.lundis : []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(0, 53);
  if (!lundis.length) return res.status(400).json({ error: 'Aucune semaine allumée.' });
  let carte = null;
  if (b.attribution_id) carte = db.prepare(`SELECT a.professeur_id, a.code_cours, a.ue_num, a.section, a.activite_id, NULL bloc FROM attribution a WHERE a.id = ?`).get(Number(b.attribution_id));
  else if (b.groupe_id) carte = db.prepare(`SELECT g.professeur_id, g.code_cours, g.ue_num, g.section, NULL activite_id, NULL bloc FROM groupe g WHERE g.id = ?`).get(Number(b.groupe_id));
  if (!carte) return res.status(404).json({ error: 'Carte introuvable.' });
  let bloc = null;
  if (b.vue === 'classe' && b.cle) { const [sec, bl] = String(b.cle).split('|'); if (sec === carte.section) bloc = bl; }
  const duree = Math.max(15, Number(b.duree) || 120);
  let base = [], idx = new Map(), niveau = () => 2;
  try {
    base = db.prepare('SELECT jour, debut, fin FROM planning_base WHERE jour BETWEEN 1 AND 6 ORDER BY jour, debut').all();
    const m = new Map();
    for (const r0 of db.prepare('SELECT type, cible, quadrimestre, jour, debut, valeur FROM planning_contrainte').all()) {
      const k = `${r0.type}|${r0.cible}`; if (!m.has(k)) m.set(k, new Map());
      const q = m.get(k); if (!q.has(r0.quadrimestre)) q.set(r0.quadrimestre, new Map());
      q.get(r0.quadrimestre).set(`${r0.jour}|${r0.debut}`, r0.valeur);
    }
    idx = m;
    niveau = (type, cible, c) => { const q = idx.get(`${type}|${cible}`); if (!q) return 2; let n = 2;
      for (const qd of ['AN', c.quadri]) { const v = q.get(qd)?.get(`${c.jour}|${c.debut}`); if (v === 0) return 0; if (v === 2) n = 1; } return n; };
  } catch { /* planning absent */ }
  if (!base.length) return res.json({ cases: [], raison: 'La base de l’école n’est pas réglée (Organisation → le laboratoire → Le planning).' });
  const finQ1 = `${Number(an.slice(0, 4)) + 1}-01-31`;
  const du = lundis.slice().sort()[0], au = ajouterJours(lundis.slice().sort().slice(-1)[0], 6);
  const toutes = db.prepare(`SELECT date, heure_debut, heure_fin, professeur_id, section, bloc, cours_code, sous_groupe FROM horaire_seance
    WHERE annee_scolaire = ? AND date BETWEEN ? AND ? AND COALESCE(annule, 0) = 0`).all(an, du, au);
  const parDate = new Map(); for (const x of toutes) { if (!parDate.has(x.date)) parDate.set(x.date, []); parDate.get(x.date).push(x); }
  const feries = new Map(); for (const y of new Set([du.slice(0, 4), au.slice(0, 4)])) for (const [d, n] of joursFeries(Number(y))) feries.set(d, n);
  const hmn = h => { const [x, y] = String(h).split(':').map(Number); return x * 60 + (y || 0); };
  const nomP = id => { const p = db.prepare('SELECT nom FROM professeur WHERE id = ?').get(id); return p ? String(p.nom).toUpperCase() : 'l’enseignant'; };
  const cases = base.map(c0 => {
    const debut = c0.debut, fin = (() => { const m = hmn(debut) + duree; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; })();
    let ok = 0, eviter = 0; const raisons = new Map();
    const note = r0 => raisons.set(r0, (raisons.get(r0) || 0) + 1);
    for (const l of lundis) {
      const date = ajouterJours(l, c0.jour - 1);
      const c = { jour: c0.jour, debut, quadri: date <= finQ1 ? 'Q1' : 'Q2' };
      if (feries.has(date)) { note(`férié (${feries.get(date)})`); continue; }
      const nv = Math.min(carte.professeur_id ? niveau('prof', String(carte.professeur_id), c) : 2, niveau('section', carte.section, c),
        bloc ? niveau('bloc', `${carte.section}|${bloc}`, c) : 2, carte.ue_num ? niveau('ue', String(carte.ue_num), c) : 2,
        carte.code_cours ? niveau('cours', String(carte.code_cours), c) : 2, carte.activite_id ? niveau('activite', `${carte.code_cours}#${carte.activite_id}`, c) : 2);
      if (nv === 0) { note('contrainte rouge du planning'); continue; }
      const ch = (parDate.get(date) || []).filter(x => hmn(x.heure_debut) < hmn(fin) && hmn(debut) < hmn(x.heure_fin));
      const prof = carte.professeur_id && ch.find(x => x.professeur_id === carte.professeur_id);
      if (prof) { note(`${nomP(carte.professeur_id)} a déjà cours (${prof.cours_code || '?'})`); continue; }
      const classe = bloc && ch.find(x => x.section === carte.section && x.bloc === bloc && !x.sous_groupe);
      if (classe) { note(`la classe a cours (${classe.cours_code || '?'})`); continue; }
      ok++; if (nv === 1) eviter++;
    }
    const raison = [...raisons.entries()].sort((a, b2) => b2[1] - a[1])[0]?.[0] || null;
    return { jour: c0.jour, debut, fin: c0.fin, possibles: ok, sur: lundis.length, eviter, raison,
      etat: ok === 0 ? 'impossible' : (eviter || ok < lundis.length) ? 'eviter' : 'libre' };
  });
  res.json({ cases });
});

/* PRÉVENIR APRÈS UN CHANGEMENT (3.5.826, idée tirée d'Hyperplanning : « dans HP, toute séance déplacée ou annulée peut être annoncée
   d'un clic » ; maquette validée). Les séances choisies (ids) : les inscrits de leurs UE, l'enseignant de chacune. Simulation d'abord :
   qui, et le message proposé ; puis l'envoi — dans l'espace de l'étudiant quand il l'a, sinon (et en copie si demandé) par courriel à
   l'adresse d'école ; l'enseignant au fil de son tableau de bord et par courriel. La séance garde qui a prévenu et quand. */
const jourLong = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
function avisDesSeances(ids) {
  const ss = db.prepare(`SELECT s.*, c.cours_nom FROM horaire_seance s LEFT JOIN cours c ON c.cours_code = s.cours_code AND c.annee_scolaire = s.annee_scolaire
    WHERE s.id IN (${ids.map(() => '?').join(',')}) ORDER BY s.date, s.heure_debut`).all(...ids);
  const parCours = new Map();
  for (const x of ss) { const k = x.cours_code || x.matiere || '?'; if (!parCours.has(k)) parCours.set(k, []); parCours.get(k).push(x); }
  const lignes = [];
  for (const [k, xs] of parCours) {
    const nom = `${k}${xs[0].cours_nom ? ` ${xs[0].cours_nom}` : ''}`;
    const ann = xs.filter(x => x.annule), act = xs.filter(x => !x.annule);
    if (ann.length) lignes.push(`Le cours ${nom} est annulé ${ann.length > 1 ? 'les' : 'le'} ${ann.map(x => jourLong(x.date)).join(', ')}.`);
    if (act.length) lignes.push(`Le cours ${nom} a lieu ${act.map(x => `le ${jourLong(x.date)} de ${x.heure_debut} à ${x.heure_fin}${x.local_texte ? `, local ${x.local_texte}` : ''}`).join(' ; ')}.`);
  }
  return { seances: ss, objet: `Changement d’horaire — ${[...parCours.keys()].join(', ')}`, texte: lignes.join('\n') };
}
r.post('/prevenir', authRequired, gesteRequis('planification.horaire_ecrire'), async (req, res) => {
  const b = req.body || {};
  const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Boolean).slice(0, 500);
  if (!ids.length) return res.status(400).json({ error: 'Aucune séance à annoncer.' });
  const av = avisDesSeances(ids);
  if (av.seances.length !== ids.length) return res.status(404).json({ error: 'Une séance n’existe plus : relisez l’horaire.' });
  const hors = av.seances.filter(x => !sectionPermise(req, x.section));
  if (hors.length) return res.status(403).json({ error: `${hors.length} séance(s) d’une section hors de votre périmètre.` });
  const annee = av.seances[0].annee_scolaire;
  const ues = [...new Set(av.seances.map(x => x.ue_num).filter(Boolean))];
  const etudiants = ues.length ? db.prepare(`SELECT DISTINCT e.id, e.nom, e.prenom, e.email_ecole FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
    WHERE i.annee_scolaire = ? AND i.ue_num IN (${ues.map(() => '?').join(',')}) AND COALESCE(e.actif, 1) = 1`).all(annee, ...ues) : [];
  const profs = [...new Set(av.seances.map(x => x.professeur_id).filter(Boolean))].map(id => db.prepare(`SELECT p.id, p.nom, p.prenom, p.adresse_mail,
    (SELECT u.id FROM utilisateur u WHERE u.professeur_id = p.id AND COALESCE(u.actif, 1) = 1 LIMIT 1) user_id FROM professeur p WHERE p.id = ?`).get(id)).filter(Boolean);
  const nomP = p => `${String(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim();
  if (b.simulation !== false) return res.json({ simulation: true, objet: av.objet, texte: av.texte, etudiants: etudiants.length,
    professeurs: profs.map(nomP), deja: av.seances.filter(x => x.prevenus_le).length });
  const objet = String(b.objet || av.objet).trim().slice(0, 200), texte = String(b.texte || av.texte).trim().slice(0, 4000);
  if (!texte) return res.status(400).json({ error: 'Le message est vide.' });
  const { envoyer, resoudre } = await import('../lib/messagesEtudiants.js');
  const { envoyerEmail, templateNotif } = await import('../services/mailer.js');
  const bilan = { espace: 0, courriel: 0, professeurs: 0, sans_adresse: [] };
  if (b.etudiants !== false && etudiants.length) {
    const joints = new Set(resoudre({ etudiants: etudiants.map(e => e.id) }, req.user, annee).filter(d => d.espace).map(d => d.id));
    if (joints.size) { const m = envoyer({ objet, corps: texte, critere: { etudiants: [...joints] }, canal_email: !!b.courriel }, req.user, req.user?.nom || req.user?.email || 'Lucie', annee); if (m.ok) bilan.espace += m.n; }
    for (const e of etudiants.filter(x => !joints.has(x.id))) {
      if (!e.email_ecole) { bilan.sans_adresse.push(nomP(e)); continue; }
      try { await envoyerEmail({ to: e.email_ecole, subject: objet, html: templateNotif({ titre: objet, corps: texte }), text: texte }); bilan.courriel++; }
      catch (x) { bilan.sans_adresse.push(`${nomP(e)} (courriel refusé)`); }
    }
  }
  if (b.professeur !== false) for (const p of profs) {
    try {
      if (p.user_id) db.prepare(`INSERT INTO lucie_notification (type, titre, corps, lien, cible_user_id) VALUES ('horaire_change', ?, ?, '/mes-cours', ?)`).run(objet, texte, p.user_id);
    } catch { /* le fil reste facultatif */ }
    if (p.adresse_mail) { try { await envoyerEmail({ to: p.adresse_mail, subject: objet, html: templateNotif({ titre: objet, corps: texte }), text: texte }); } catch { /* */ } }
    bilan.professeurs++;
  }
  db.prepare(`UPDATE horaire_seance SET prevenus_le = datetime('now'), prevenus_par = ? WHERE id IN (${ids.map(() => '?').join(',')})`).run(qui(req), ...ids);
  res.json({ ok: true, ...bilan });
});

/* LES HEURES DONNÉES (3.5.826, idée tirée d'Hyperplanning) : par enseignant et par cours, sur une période — prévues (toutes les
   séances), données (non annulées, passées), annulées par motif (« déplacée » mise à part : une autre séance la remplace) et les
   périodes attribuées de l'année. Lu de l'horaire, rien n'est écrit. */
r.get('/heures-donnees', authRequired, gesteRequis('planification.horaire_ecrire'), (req, res) => {
  const an = String(req.query.annee || anneeDeTravail(req));
  const du = /^\d{4}-\d{2}-\d{2}$/.test(req.query.du || '') ? req.query.du : '0000-00-00';
  const au = /^\d{4}-\d{2}-\d{2}$/.test(req.query.au || '') ? req.query.au : '9999-12-31';
  const conds = ['s.annee_scolaire = ?', 's.date >= ?', 's.date <= ?'], args = [an, du, au];
  if (req.query.professeur_id) { conds.push('s.professeur_id = ?'); args.push(Number(req.query.professeur_id)); }
  if (req.query.section) { conds.push('s.section = ?'); args.push(String(req.query.section)); }
  const lignes = db.prepare(`SELECT s.professeur_id, p.nom, p.prenom, s.cours_code, c.cours_nom, s.section, s.date, s.minutes, s.annule, s.annule_motif
    FROM horaire_seance s LEFT JOIN professeur p ON p.id = s.professeur_id
    LEFT JOIN cours c ON c.cours_code = s.cours_code AND c.annee_scolaire = s.annee_scolaire
    WHERE ${conds.join(' AND ')}`).all(...args).filter(x => sectionPermise(req, x.section));
  const auj = new Date().toISOString().slice(0, 10);
  const parProf = new Map();
  for (const x of lignes) {
    const kp = x.professeur_id || 0;
    if (!parProf.has(kp)) parProf.set(kp, { professeur_id: x.professeur_id, nom: x.professeur_id ? `${String(x.nom || '').toUpperCase()} ${x.prenom || ''}`.trim() : 'Sans enseignant', cours: new Map() });
    const P = parProf.get(kp);
    const kc = x.cours_code || '?';
    if (!P.cours.has(kc)) P.cours.set(kc, { cours_code: x.cours_code, cours_nom: x.cours_nom, prevues: 0, donnees: 0, a_venir: 0, annulees: 0, deplacees: 0, motifs: {} });
    const C = P.cours.get(kc), h = (Number(x.minutes) || 0) / 60;
    C.prevues += h;
    if (x.annule) { if (x.annule_motif === 'deplacee') C.deplacees += h; else { C.annulees += h; const m = x.annule_motif || 'sans_motif'; C.motifs[m] = (C.motifs[m] || 0) + h; } }
    else if (x.date <= auj) C.donnees += h; else C.a_venir += h;
  }
  const attr = db.prepare(`SELECT COALESCE(SUM(periodes_attribuees), 0) p FROM attribution WHERE annee_scolaire = ? AND professeur_id = ? AND code_cours = ? AND COALESCE(en_conge, 0) = 0`);
  const r2 = v => Math.round(v * 100) / 100;
  const out = [...parProf.values()].map(P => ({ professeur_id: P.professeur_id, nom: P.nom, cours: [...P.cours.values()].map(C => {
    let periodes = null; try { periodes = P.professeur_id ? Number(attr.get(an, P.professeur_id, C.cours_code).p) || null : null; } catch { /* colonne absente */ }
    return { ...C, prevues: r2(C.prevues), donnees: r2(C.donnees), a_venir: r2(C.a_venir), annulees: r2(C.annulees), deplacees: r2(C.deplacees),
      motifs: Object.fromEntries(Object.entries(C.motifs).map(([k, v]) => [k, r2(v)])), periodes_attribuees: periodes, heures_attribuees: periodes != null ? r2(periodes * 50 / 60) : null };
  }).sort((a, b) => String(a.cours_code).localeCompare(String(b.cours_code))) })).sort((a, b) => a.nom.localeCompare(b.nom));
  res.json({ annee: an, du, au, motifs: MOTIFS_ANNULATION, professeurs: out });
});

// Les semaines de l'année, pour choisir où recopier.
r.get('/semaines', authRequired, (req, res) => {
  const an = req.query.annee || anneeDeTravail(req);
  res.json(db.prepare('SELECT id, semaine_num, date_debut, date_fin, type, label FROM annee_calendrier WHERE annee_scolaire = ? ORDER BY date_debut').all(an));
});

/* ══ L'IMPORT DE L'EXPORT « LISTE » D'HYPERPLANNING (CSV) ════════════════════
 *
 * Reçu du service informatique le 29 septembre 2026 (« Horaires OPTO B1
 * 2026-27.csv ») : une ligne par séance RÉCURRENTE, séparée par des
 * points-virgules — DDEBUT;DFIN;PERIODE;NBSEANCES;JOUR;HDEBUT;HFIN;
 * LIBELLE_MAT;NOM_ENS;PRENOM_ENS;NOMPERSO_DIP.
 *
 * LA PÉRIODE DIT LES SEMAINES, et c'est elle qui fait foi : « [1..6,9..14] »,
 * semaines numérotées depuis le lundi de la semaine 1. Ce lundi se déduit du
 * fichier même (première ligne datée), et chaque ligne est contrôlée : le
 * nombre de séances et les dates de début et de fin doivent retomber juste,
 * sans quoi la ligne est nommée plutôt qu'importée à l'aveugle.
 *
 * Le COURS par son code (« 292.1 … ») ; à défaut, par son intitulé, contre les
 * cours de la section (« Labo de réfraction » → 291.1) — et si rien ne tient
 * nettement, la séance entre avec son libellé, SANS cours, et elle est
 * signalée. Le SOUS-GROUPE (« <OPTO B1> 2 ») se garde : deux sous-groupes en
 * parallèle ne sont pas un conflit. Le local n'est pas dans le fichier.
 *
 * RÉ-IMPORTER REMPLACE ce qu'un import précédent avait posé pour la classe,
 * SAUF ce qui a été retouché dans Lucie (modifie_lucie) : cela ne s'écrase
 * jamais, et la simulation le dit.
 */
const JOURS_IDX = { lundi: 0, mardi: 1, mercredi: 2, jeudi: 3, vendredi: 4, samedi: 5, dimanche: 6 };
function lireCsvHyper(texte) {
  const lignes = String(texte).replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lignes.length) return { entete: [], rows: [] };
  const entete = lignes[0].split(';').map(x => x.trim());
  const rows = lignes.slice(1).map(l => { const v = l.split(';'); return Object.fromEntries(entete.map((k, i) => [k, (v[i] ?? '').trim()])); });
  return { entete, rows };
}
const dateFr = t => { const m = /^(\d{2})-(\d{2})-(\d{2,4})$/.exec(String(t || '').trim()); if (!m) return null; const a = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${a}-${m[2]}-${m[1]}`; };
function semainesDe(p) {
  const out = [];
  for (const part of String(p || '').replace(/[[\]\s]/g, '').split(',')) {
    if (!part) continue;
    const r = /^(\d+)\.\.(\d+)$/.exec(part);
    if (r) { for (let n = +r[1]; n <= +r[2]; n++) out.push(n); } else if (/^\d+$/.test(part)) out.push(+part);
  }
  return out;
}
const sansAccent = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const SYNONYMES = { labo: 'laboratoire', physio: 'physiologie', neurophysio: 'neurophysiologie', sv: 'systeme visuel' };
const VIDES = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'l', 'd', 'a', 'en', 'au', 'aux', 'e']);
const motsDe = t => sansAccent(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !VIDES.has(w))
  .flatMap(w => (SYNONYMES[w] || w).split(' '));

/* UNE CLASSE DU FICHIER → SA CLASSE DE LUCIE. « OPTO B2 » → Optométrie BA2,
   « TIM 1 » → TIM BA1, « PSYCHOMOT B3 », « OPTI 2 », « ORTHO B1 », « AeSI »
   (sous-groupes « <AeSI> 1A »), « ATNUP ». La section se reconnaît au début de
   son code ou de son libellé ; le bloc, au chiffre final (BA1 sans chiffre).
   Ce n'est qu'une proposition : la simulation la montre, et l'écran la corrige. */
function devinerClasse(source, sections) {
  const m = /^(.*?)[\s_-]*(?:B|BA)?\s*(\d)?$/i.exec(String(source || '').trim());
  const racine = sansAccent(m?.[1] || source).replace(/[^a-z0-9]/g, '');
  const bloc = `BA${m?.[2] || 1}`;
  if (!racine) return null;
  const tient = t => { const x = sansAccent(t).replace(/[^a-z0-9]/g, ''); return x && (x.startsWith(racine) || racine.startsWith(x)); };
  const trouvees = sections.filter(sx => tient(sx.code) || tient(sx.libelle || ''));
  // Le code d'abord : « OPTI » tient « Optique » et non « Optométrie ».
  const parCode = trouvees.filter(sx => tient(sx.code));
  const ret = (parCode.length === 1 ? parCode : trouvees.length === 1 ? trouvees : [])[0];
  return ret ? `${ret.code}|${bloc}` : null;
}

/* LES CLASSES QUE LE FICHIER PORTE : les entrées simples (« OPTO B1 ») et les
   classes dont seuls des sous-groupes paraissent (« <AeSI> 1A » → « AeSI »). */
function classesDuFichier(rows) {
  const compte = new Map();
  for (const x of rows) for (const e of String(x.NOMPERSO_DIP || '').split(',').map(t => t.trim()).filter(Boolean)) {
    const base = e.startsWith('<') ? (/^<([^>]+)>/.exec(e) || [])[1] : e;
    if (base) compte.set(base, (compte.get(base) || 0) + 1);
  }
  return [...compte].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** L'analyse d'UNE classe du fichier : les séances qu'elle reçoit, et ce qui est écarté. */
function analyserClasse(rows, { an, sec, bloc, classeSource, lundi1 }) {
  // Les cours : par code, sinon par intitulé contre ceux de la section.
  const cours = db.prepare(`SELECT cours_code, MIN(cours_nom) AS cours_nom, MIN(ue_num) AS ue_num FROM cours GROUP BY cours_code`).all();
  const parCode = new Map(cours.map(c => [c.cours_code, c]));
  const uesSection = new Set(db.prepare('SELECT DISTINCT ue_num FROM ue WHERE section = ?').all(sec).map(x => x.ue_num));
  const candidats = cours.filter(c => uesSection.has(c.ue_num)).map(c => ({ ...c, mots: motsDe(c.cours_nom) }));
  const memo = new Map();
  // Une UE qui n'a qu'un cours : son numéro seul le désigne (« 247 - Pharmaco »).
  const seulCours = new Map();
  for (const c of cours) { const k = c.ue_num; seulCours.set(k, seulCours.has(k) ? null : c); }
  const coursDe = brut => {
    // « 335. 5 Nutrition » → « 335.5 Nutrition » : une espace égarée dans le code.
    const lib = String(brut || '').replace(/^(\d+)\.\s+(\d+)/, '$1.$2');
    if (memo.has(lib)) return memo.get(lib);
    let v = null;
    const m = /^(\d+\.\d+)\s/.exec(lib);
    const u = /^(\d+)\s*[-–]\s/.exec(lib);
    if (m && parCode.has(m[1])) v = { ...parCode.get(m[1]), methode: 'code' };
    else if (u && seulCours.get(Number(u[1]))) v = { ...seulCours.get(Number(u[1])), methode: 'unité' };
    else {
      const t = motsDe(lib);
      const notes = candidats.map(c => ({ c, s: t.length ? t.filter(w => c.mots.some(x => x.startsWith(w) || w.startsWith(x))).length / t.length : 0 }))
        .sort((a, b) => b.s - a.s);
      if (notes[0] && notes[0].s >= 0.7 && (notes[0].s - (notes[1]?.s || 0)) >= 0.2) v = { ...notes[0].c, methode: 'intitulé' };
    }
    memo.set(lib, v); return v;
  };
  const prof = indexProfs();
  const groupesDe = db.prepare('SELECT id, nom, professeur_id FROM groupe WHERE annee_scolaire = ? AND code_cours = ?');

  const seances = [], ignorees = [], incoherentes = [], sansCours = new Map(), profsInconnus = new Map();
  rows.forEach((x, i) => {
    const n = i + 2;                                    // numéro de ligne du fichier
    const lib = String(x.LIBELLE_MAT || '').split(',')[0].trim();
    // Le sous-groupe : « <OPTO B1> 2 », quand la séance ne vise pas la classe entière.
    const entrees = String(x.NOMPERSO_DIP || '').split(',').map(t => t.trim()).filter(Boolean);
    const entiere = entrees.includes(classeSource);
    const sg = entiere ? null : entrees.map(e => (/^<([^>]+)>\s*(?:Gr\s*)?(\S+)$/i.exec(e) || [])).filter(m => m[1] === classeSource).map(m => m[2]).join('+') || null;
    // Une ligne qui ne vise ni la classe ni un de ses sous-groupes est d'une
    // autre classe : en mode « tout le fichier », elle n'est pas un écart.
    if (!entiere && !sg) { ignorees.push({ ligne: n, libelle: lib, raison: `ne concerne pas ${classeSource} : ${entrees.join(', ')}`, autre_classe: true }); return; }
    if (!x.JOUR || !x.HDEBUT || !x.HFIN) { ignorees.push({ ligne: n, libelle: lib, raison: 'sans jour ni heure (semaine entière)' }); return; }
    const j = JOURS_IDX[sansAccent(x.JOUR)];
    const sem = semainesDe(x.PERIODE);
    const d0 = dateFr(x.DDEBUT), d1 = dateFr(x.DFIN);
    if (j == null || !sem.length) { ignorees.push({ ligne: n, libelle: lib, raison: `jour ou période illisible (${x.JOUR} ${x.PERIODE})` }); return; }
    const dates = sem.map(k => ajouterJours(lundi1, 7 * (k - 1) + j));
    const nb = Number(x.NBSEANCES);
    if ((nb && nb !== dates.length) || (d0 && dates[0] !== d0) || (d1 && dates[dates.length - 1] !== d1)) {
      incoherentes.push({ ligne: n, libelle: lib, periode: x.PERIODE, du: d0, au: d1 }); return;
    }
    const c = coursDe(lib);
    if (!c) sansCours.set(lib, (sansCours.get(lib) || 0) + dates.length);
    const noms = String(x.NOM_ENS || '').split(',').map(t => t.trim()).filter(Boolean);
    const prenoms = String(x.PRENOM_ENS || '').split(',').map(t => t.trim());
    const texteProf = noms.map((nm, k) => `${nm} ${prenoms[k] || ''}`.trim()).join(', ') || null;
    const p0 = noms[0] ? prof(`${noms[0]} ${prenoms[0] || ''}`) : null;
    const pid = p0 && !p0.ambigu ? p0.id : null;
    if (noms[0] && !pid) profsInconnus.set(texteProf, (profsInconnus.get(texteProf) || 0) + dates.length);
    let groupeId = null;
    if (c) {
      const gs = groupesDe.all(an, c.cours_code);
      groupeId = (gs.find(g => pid && g.professeur_id === pid) || gs[0] || {}).id || null;
    }
    for (const d of dates) seances.push({ date: d, heure_debut: x.HDEBUT, heure_fin: x.HFIN, minutes: hm(x.HFIN) - hm(x.HDEBUT),
      cours_code: c?.cours_code || null, ue_num: c?.ue_num ?? null, matiere: c ? null : lib, professeur_texte: texteProf,
      professeur_id: pid, groupe_id: groupeId, sous_groupe: sg, bloc });   // l'export est l'horaire DE LA CLASSE
  });

  const libelleLucie = `${sec} ${bloc}`;
  const precedentes = db.prepare(`SELECT COUNT(*) AS n, SUM(modifie_lucie) AS m FROM horaire_seance
    WHERE annee_scolaire = ? AND section = ? AND classe = ? AND source = 'import'`).get(an, sec, libelleLucie);
  const lucie = db.prepare(`SELECT COUNT(*) AS n FROM horaire_seance WHERE annee_scolaire = ? AND section = ? AND bloc = ? AND source = 'lucie'`).get(an, sec, bloc).n;
  return {
    classe_source: classeSource, classe_lucie: libelleLucie, cle: `${sec}|${bloc}`, section: sec, bloc,
    seances: seances.length, liste: seances,
    du: seances.map(s => s.date).sort()[0] || null, au: seances.map(s => s.date).sort().pop() || null,
    heures: Math.round(seances.reduce((t, s) => t + s.minutes, 0) / 6) / 10,
    ignorees, incoherentes,
    sans_cours: [...sansCours].map(([libelle, n]) => ({ libelle, seances: n })),
    profs_inconnus: [...profsInconnus].map(([nom, n]) => ({ nom, seances: n })),
    remplacees: (precedentes.n || 0) - (precedentes.m || 0), conservees_retouchees: precedentes.m || 0,
    deja_posees_dans_lucie: lucie,
  };
}

/** Écrit l'analyse d'une classe : remplace l'import précédent, jamais ce qui a été retouché. */
function ecrireClasse(a, { an, fichier, par }) {
  db.prepare(`DELETE FROM horaire_seance WHERE annee_scolaire = ? AND section = ? AND classe = ? AND source = 'import' AND modifie_lucie = 0 AND NOT EXISTS (SELECT 1 FROM presence pr WHERE pr.seance_id = horaire_seance.id)`)
    .run(an, a.section, a.classe_lucie);
  const lot = db.prepare(`INSERT INTO horaire_lot (annee_scolaire, classe, section, fichier, periode_debut, periode_fin, nb_seances, importe_par)
    VALUES (?,?,?,?,?,?,?,?)`).run(an, a.classe_lucie, a.section, fichier, a.du, a.au, a.liste.length, par);
  const ins = db.prepare(`INSERT INTO horaire_seance (lot_id, annee_scolaire, classe, section, bloc, date, heure_debut, heure_fin, minutes,
      cours_code, ue_num, matiere, professeur_texte, professeur_id, groupe_id, sous_groupe, source, modifie_lucie, cree_par, cree_le)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'import', 0, ?, datetime('now'))`);
  // Ce qui est resté (retouché, ou porteur de présences) n'est pas posé une seconde fois.
  const dejaLa = new Set(db.prepare(`SELECT date, heure_debut, COALESCE(cours_code, matiere, '') AS quoi FROM horaire_seance
    WHERE annee_scolaire = ? AND section = ? AND classe = ? AND source = 'import'`).all(an, a.section, a.classe_lucie)
    .map(g => `${g.date}|${g.heure_debut}|${g.quoi}`));
  for (const s of a.liste) if (!dejaLa.has(`${s.date}|${s.heure_debut}|${s.cours_code || s.matiere || ''}`)) ins.run(lot.lastInsertRowid, an, a.classe_lucie, a.section, s.bloc, s.date, s.heure_debut, s.heure_fin, s.minutes,
    s.cours_code, s.ue_num, s.matiere, s.professeur_texte, s.professeur_id, s.groupe_id, s.sous_groupe, par);
}

/* LES LOCAUX D'HYPERPLANNING (3.5.834, Charles, 30 novembre 2026 : « peux-tu corriger les horaires sur base de ceci ? » — l'export
   « liste » d'Hyperplanning par bâtiment, Excel ou CSV : DDEBUT, DFIN, PERIODE, JOUR, HDEBUT, HFIN, LIBELLE_MAT, NOM_DIP, NOM_SAL ;
   tranché : un import réutilisable, le local seulement, même sur une séance retouchée ; « <Distanciel synchrone> » repris sans
   chevrons). Chaque ligne de NOS classes retrouve sa séance : même classe, même date, même heure de début, même cours (code, sinon
   l'UE) ; plusieurs locaux pour une séance se joignent par « + ». Un local saisi à la main (local_import = 0 et non vide) n'est
   jamais remplacé. Simulation d'abord ; rien d'autre que le local ne change. */
async function lignesHyper(fichier) {
  const nom = String(fichier.originalname || '').toLowerCase();
  if (!nom.endsWith('.xlsx')) {
    const { entete, rows } = lireCsvHyper(fichier.buffer.toString('utf8'));
    return { entete, rows: rows.map(x => ({ ...x, DDEBUT: dateFr(x.DDEBUT) || x.DDEBUT, DFIN: dateFr(x.DFIN) || x.DFIN })) };
  }
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(fichier.buffer);
  const ws = wb.worksheets[0];
  const val = v => (v && typeof v === 'object' && !(v instanceof Date) ? (v.result ?? v.text ?? (v.richText || []).map(t => t.text).join('')) : v);
  const heure = v => (v instanceof Date ? `${String(v.getUTCHours()).padStart(2, '0')}:${String(v.getUTCMinutes()).padStart(2, '0')}`
    : typeof v === 'number' ? `${String(Math.floor(v * 24)).padStart(2, '0')}:${String(Math.round(v * 1440) % 60).padStart(2, '0')}` : String(v || '').trim().slice(0, 5).replace('h', ':'));
  const jour = v => (v instanceof Date ? iso(v) : dateFr(v) || String(v || '').slice(0, 10));
  let entete = [];
  const rows = [];
  ws.eachRow((r, i) => {
    const v = r.values.slice(1).map(val);
    if (i === 1) { entete = v.map(x => String(x || '').trim().toUpperCase()); return; }
    const o = Object.fromEntries(entete.map((k, j) => [k, v[j]]));
    rows.push({ ...o, DDEBUT: jour(o.DDEBUT), DFIN: jour(o.DFIN), HDEBUT: heure(o.HDEBUT), HFIN: heure(o.HFIN) });
  });
  return { entete, rows };
}
r.post('/import-locaux', authRequired, gesteRequis('planification.horaire_importer'), upload.single('fichier'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
    const an = req.body?.annee || anneeDeTravail(req);
    const simulation = String(req.body?.simulation ?? 'true') !== 'false';
    const { entete, rows } = await lignesHyper(req.file);
    const absents = ['DDEBUT', 'PERIODE', 'JOUR', 'HDEBUT', 'LIBELLE_MAT', 'NOM_SAL'].filter(k => !entete.includes(k));
    if (absents.length) return res.status(400).json({ error: `Ce fichier n’est pas l’export « liste » d’Hyperplanning avec les salles : colonnes absentes — ${absents.join(', ')}.` });
    const colClasse = entete.includes('NOM_DIP') ? 'NOM_DIP' : 'NOMPERSO_DIP';
    let lundi1 = null;
    for (const x of rows) { const sem = semainesDe(x.PERIODE); if (sem.length && /^\d{4}-\d{2}-\d{2}$/.test(x.DDEBUT || '')) { lundi1 = ajouterJours(lundiDe(x.DDEBUT), -7 * (sem[0] - 1)); break; } }
    if (!lundi1) return res.status(400).json({ error: 'Aucune ligne datée : impossible de situer la semaine 1.' });
    const sections = db.prepare('SELECT code, libelle FROM section').all();
    const memoClasse = new Map();
    // Une entrée trop courte (« A », « Gr 2 », « BB1 ») est un groupe d'une autre filière, pas une de nos classes.
    const classeDe = base => {
      if (memoClasse.has(base)) return memoClasse.get(base);
      const ok = String(base).replace(/[^A-Za-zÀ-ÿ]/g, '').length >= 3 && !/^[A-Z]{2}\d$/.test(base);
      const c = ok ? devinerClasse(base, sections) : null;
      memoClasse.set(base, c); return c;
    };
    const lucie = db.prepare(`SELECT id, section, bloc, date, heure_debut, cours_code, sous_groupe, local_texte, local_import, modifie_lucie
      FROM horaire_seance WHERE annee_scolaire = ? AND COALESCE(annule, 0) = 0`).all(an);
    const idx = new Map();
    for (const x of lucie) { const k = `${x.section}|${x.bloc}|${x.date}|${String(x.heure_debut).slice(0, 5)}`; if (!idx.has(k)) idx.set(k, []); idx.get(k).push(x); }
    const parSeance = new Map(), nonRattachees = new Map(), classesVues = new Map();
    for (const x of rows) {
      const sal = String(x.NOM_SAL || '').trim().replace(/^<(.*)>$/, '$1').trim();
      if (!sal) continue;
      const j = JOURS_IDX[sansAccent(x.JOUR)];
      const sem = semainesDe(x.PERIODE);
      if (j == null || !sem.length || !x.HDEBUT) continue;
      const lib = String(x.LIBELLE_MAT || '').split(',')[0].trim().replace(/^(\d+)\.\s+(\d+)/, '$1.$2');
      const code = (/^(\d+\.\d+)/.exec(lib) || [])[1] || null, ue = (/^(\d+)/.exec(lib) || [])[1] || null;
      for (const e of String(x[colClasse] || '').split(',').map(t => t.trim()).filter(Boolean)) {
        const base = e.startsWith('<') ? (/^<([^>]+)>/.exec(e) || [])[1] : e;
        const sg = e.startsWith('<') ? (/^<[^>]+>\s*(?:Gr\s*)?(\S+)$/i.exec(e) || [])[1] : null;
        const cle = classeDe(base);
        if (!cle) continue;
        const [sec] = cle.split('|');
        if (!sectionPermise(req, sec)) continue;
        classesVues.set(base, cle);
        for (const k of sem) {
          const date = ajouterJours(lundi1, 7 * (k - 1) + j);
          const l = idx.get(`${cle}|${date}|${x.HDEBUT}`) || [];
          let m = code ? l.filter(s => s.cours_code === code) : l;
          if (code && !m.length && ue) m = l.filter(s => String(s.cours_code || '').startsWith(`${ue}.`));
          if (m.length > 1 && sg) { const m2 = m.filter(s => String(s.sous_groupe || '').toUpperCase() === sg.toUpperCase()); if (m2.length) m = m2; }
          if (!m.length) { const kk = `${base}`; if (!nonRattachees.has(kk)) nonRattachees.set(kk, []); nonRattachees.get(kk).push({ date, heure: x.HDEBUT, libelle: lib, local: sal }); continue; }
          for (const s0 of m) { if (!parSeance.has(s0.id)) parSeance.set(s0.id, { s: s0, sal: new Set() }); parSeance.get(s0.id).sal.add(sal); }
        }
      }
    }
    const changes = [], gardes = [];
    let deja = 0;
    for (const { s: s0, sal } of parSeance.values()) {
      const nv = [...sal].join(' + ');
      if ((s0.local_texte || '') === nv) { deja++; continue; }
      if (s0.local_texte && !s0.local_import) { gardes.push({ id: s0.id, date: s0.date, heure: s0.heure_debut, cours: s0.cours_code, classe: `${s0.section} ${s0.bloc}`, actuel: s0.local_texte, fichier: nv }); continue; }
      changes.push({ id: s0.id, date: s0.date, heure: s0.heure_debut, cours: s0.cours_code, classe: `${s0.section} ${s0.bloc}`, avant: s0.local_texte || '', apres: nv, retouchee: !!s0.modifie_lucie });
    }
    const rapport = { simulation, semaine_1: lundi1, lignes: rows.length, classes: [...classesVues].map(([source, cle]) => ({ source, cle })),
      trouvees: parSeance.size, deja, changements: changes.length, retouchees: changes.filter(c => c.retouchee).length, gardes,
      exemples: changes.slice(0, 30),
      non_rattachees: [...nonRattachees].map(([classe, l]) => ({ classe, n: l.length, exemples: l.slice(0, 5) })).sort((a, b) => b.n - a.n) };
    if (simulation) return res.json(rapport);
    const maj = db.prepare(`UPDATE horaire_seance SET local_texte = ?, local_import = 1 WHERE id = ?`);
    db.transaction(() => { for (const c of changes) maj.run(c.apres, c.id); })();
    res.json({ ...rapport, simulation: false, ecrit: changes.length });
  } catch (e) { console.error('[horaire] import des locaux :', e); res.status(500).json({ error: e.message }); }
});

/* CORRIGER L'HORAIRE DEPUIS L'EXPORT DES LOCAUX (3.5.998, Charles, 4 décembre 2026 : « nos horaires dans Lucie ne sont pas à
   jour » — l'horaire datait de l'import du 5 octobre ; tranché : corriger depuis le fichier « Locaux Q1 bât P-R »). Pour chaque
   classe que le fichier porte, entre sa première et sa dernière date : une séance du fichier absente de Lucie s'AJOUTE (professeur
   et groupe repris des autres séances du même cours), une séance à une autre heure se DÉPLACE, le local se pose ; une séance de
   Lucie d'un cours que le fichier porte pour cette classe, mais pas ce jour-là, s'ANNULE (motif écrit, jamais effacée). Jamais
   touchées : une séance retouchée dans Lucie, posée dans Lucie, ou qui porte des présences — elles sont nommées. Un cours absent
   du fichier pour une classe (autre bâtiment ?) n'est pas touché. Simulation d'abord, tout ou rien. */
r.post('/import-synchro', authRequired, gesteRequis('planification.horaire_importer'), upload.single('fichier'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
    const an = req.body?.annee || anneeDeTravail(req);
    const simulation = String(req.body?.simulation ?? 'true') !== 'false';
    const { entete, rows } = await lignesHyper(req.file);
    const absents = ['DDEBUT', 'PERIODE', 'JOUR', 'HDEBUT', 'HFIN', 'LIBELLE_MAT'].filter(k => !entete.includes(k));
    const colClasse = entete.includes('NOM_DIP') ? 'NOM_DIP' : entete.includes('NOMPERSO_DIP') ? 'NOMPERSO_DIP' : null;
    if (absents.length || !colClasse) return res.status(400).json({ error: `Ce fichier n’est pas l’export « liste » d’Hyperplanning : colonnes absentes — ${[...absents, ...(colClasse ? [] : ['NOM_DIP'])].join(', ')}.` });
    let lundi1 = null;
    for (const x of rows) { const sem = semainesDe(x.PERIODE); if (sem.length && /^\d{4}-\d{2}-\d{2}$/.test(x.DDEBUT || '')) { lundi1 = ajouterJours(lundiDe(x.DDEBUT), -7 * (sem[0] - 1)); break; } }
    if (!lundi1) return res.status(400).json({ error: 'Aucune ligne datée : impossible de situer la semaine 1.' });

    const sections = db.prepare('SELECT code, libelle FROM section').all();
    const memoClasse = new Map();
    const classeDe = base => {
      if (memoClasse.has(base)) return memoClasse.get(base);
      const ok = String(base).replace(/[^A-Za-zÀ-ÿ]/g, '').length >= 3 && !/^[A-Z]{2}\d$/.test(base);
      const c = ok ? devinerClasse(base, sections) : null;
      memoClasse.set(base, c); return c;
    };
    const cours = db.prepare('SELECT cours_code, MIN(ue_num) AS ue_num FROM cours GROUP BY cours_code').all();
    const parCode = new Map(cours.map(c => [c.cours_code, c]));
    const seulCours = new Map();
    for (const c of cours) seulCours.set(c.ue_num, seulCours.has(c.ue_num) ? null : c);
    const coursDe = lib => {
      const m = /^(\d+\.\d+)/.exec(lib); if (m && parCode.has(m[1])) return parCode.get(m[1]);
      const u = /^(\d+)\s*[-–]/.exec(lib); if (u && seulCours.get(Number(u[1]))) return seulCours.get(Number(u[1]));
      return null;
    };

    // 1. Le fichier, séance par séance et classe par classe.
    const fichier = new Map();          // cle classe → [{ date, debut, fin, quoi, cours, ue, matiere, sg, local }]
    const inconnues = new Map();
    for (const x of rows) {
      const j = JOURS_IDX[sansAccent(String(x.JOUR || '').trim())];
      const sem = semainesDe(x.PERIODE);
      if (j == null || !sem.length || !x.HDEBUT || !x.HFIN) continue;
      const lib = String(x.LIBELLE_MAT || '').split(',')[0].trim().replace(/^(\d+)\.\s+(\d+)/, '$1.$2');
      const c = coursDe(lib);
      const sal = String(x.NOM_SAL || '').trim().replace(/^<(.*)>$/, '$1').trim();
      for (const e of String(x[colClasse] || '').split(',').map(t => t.trim()).filter(Boolean)) {
        const base = e.startsWith('<') ? (/^<([^>]+)>/.exec(e) || [])[1] : e;
        const sg = e.startsWith('<') ? ((/^<[^>]+>\s*(?:Gr\s*)?(\S+)$/i.exec(e) || [])[1] || null) : null;
        const cle = classeDe(base);
        if (!cle) { if (/^\d+\.\d+/.test(lib)) inconnues.set(base, (inconnues.get(base) || 0) + sem.length); continue; }
        if (!sectionPermise(req, cle.split('|')[0])) continue;
        if (!fichier.has(cle)) fichier.set(cle, []);
        for (const k of sem) fichier.get(cle).push({ date: ajouterJours(lundi1, 7 * (k - 1) + j), debut: x.HDEBUT, fin: x.HFIN,
          quoi: c?.cours_code || lib, cours: c?.cours_code || null, ue: c?.ue_num ?? null, matiere: c ? null : lib, sg, local: sal, libelle: lib });
      }
    }
    // Le bloc deviné (« ATNUP » → BA1, « OPTI 2 » → BA2) quand Lucie range la section sous un seul autre bloc (FC, DS) : celui de Lucie.
    const blocsLucie = new Map();
    for (const x of db.prepare('SELECT DISTINCT section, bloc FROM horaire_seance WHERE annee_scolaire = ?').all(an)) {
      if (!blocsLucie.has(x.section)) blocsLucie.set(x.section, new Set()); blocsLucie.get(x.section).add(x.bloc);
    }
    for (const cle of [...fichier.keys()]) {
      const [sec, bloc] = cle.split('|'); const b = blocsLucie.get(sec);
      if (b && !b.has(bloc) && b.size === 1) {
        const n = `${sec}|${[...b][0]}`;
        fichier.set(n, [...(fichier.get(n) || []), ...fichier.get(cle)]); fichier.delete(cle);
      }
    }
    // Une même séance citée deux fois (deux salles, deux lignes) : une seule, les locaux joints.
    for (const [cle, l] of fichier) {
      const u = new Map();
      for (const s of l) { const k = `${s.date}|${s.debut}|${s.quoi}|${s.sg || ''}`; if (!u.has(k)) u.set(k, { ...s, locaux: new Set() }); if (s.local) u.get(k).locaux.add(s.local); }
      fichier.set(cle, [...u.values()].map(s => ({ ...s, local: [...s.locaux].join(' + ') })));
    }

    // 2. Lucie, classe par classe, dans la fenêtre du fichier.
    const lucieDe = db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM presence p WHERE p.seance_id = s.id) AS presences
      FROM horaire_seance s WHERE s.annee_scolaire = ? AND s.section = ? AND s.bloc = ? AND s.date BETWEEN ? AND ?`);
    const ajouts = [], deplacements = [], annulations = [], gardees = [], locaux = [];
    let identiques = 0;
    const intouchable = s => s.modifie_lucie ? 'retouchée dans Lucie' : s.source === 'lucie' ? 'posée dans Lucie' : s.presences ? `${s.presences} présence(s) encodée(s)` : null;
    for (const [cle, hp] of fichier) {
      const [sec, bloc] = cle.split('|');
      const dates = hp.map(s => s.date).sort();
      const lucie = lucieDe.all(an, sec, bloc, dates[0], dates[dates.length - 1]);
      const quoiL = s => s.cours_code || s.matiere || '';
      const coursDuFichier = new Set(hp.map(s => s.quoi));
      const parCle = new Map();
      for (const s of lucie) { const k = `${s.date}|${quoiL(s)}`; if (!parCle.has(k)) parCle.set(k, []); parCle.get(k).push(s); }
      const pris = new Set();
      const parCleHp = new Map();
      for (const s of hp) { const k = `${s.date}|${s.quoi}`; if (!parCleHp.has(k)) parCleHp.set(k, []); parCleHp.get(k).push(s); }
      for (const [k, h] of parCleHp) {
        const l = (parCle.get(k) || []).filter(s => !pris.has(s.id));
        const restants = [];
        h.sort((a, b) => a.debut.localeCompare(b.debut));
        // Même heure d'abord (et même sous-groupe si possible), puis ce qui reste, dans l'ordre des heures.
        for (const s of h) {
          const m = l.find(x => !pris.has(x.id) && String(x.heure_debut).slice(0, 5) === s.debut && (x.sous_groupe || null) === (s.sg || null))
            || l.find(x => !pris.has(x.id) && String(x.heure_debut).slice(0, 5) === s.debut);
          if (m) { pris.add(m.id); s.lucie = m; } else restants.push(s);
        }
        for (const s of restants) {
          const m = l.filter(x => !pris.has(x.id)).sort((a, b) => String(a.heure_debut).localeCompare(String(b.heure_debut)))[0];
          if (m) { pris.add(m.id); s.lucie = m; s.deplacer = true; }
        }
        for (const s of h) {
          const classe = `${sec} ${bloc}`;
          if (!s.lucie) { ajouts.push({ classe, cle, ...s }); continue; }
          const m = s.lucie;
          if (m.annule) { gardees.push({ id: m.id, classe, date: m.date, heure: m.heure_debut, cours: quoiL(m), raison: 'annulée dans Lucie, prévue par Hyperplanning' }); continue; }
          if (s.deplacer || String(m.heure_fin).slice(0, 5) !== s.fin) {
            const why = intouchable(m);
            if (why) gardees.push({ id: m.id, classe, date: m.date, heure: m.heure_debut, cours: quoiL(m), raison: `${why} — Hyperplanning dit ${s.debut}-${s.fin}` });
            else deplacements.push({ id: m.id, classe, date: m.date, cours: quoiL(m), avant: `${String(m.heure_debut).slice(0, 5)}-${String(m.heure_fin).slice(0, 5)}`, debut: s.debut, fin: s.fin });
          } else identiques++;
          if (s.local && (m.local_texte || '') !== s.local && !(m.local_texte && !m.local_import)) locaux.push({ id: m.id, local: s.local });
        }
      }
      for (const s of lucie) {
        if (pris.has(s.id) || s.annule || !coursDuFichier.has(quoiL(s))) continue;
        const why = intouchable(s);
        const l = { id: s.id, classe: `${sec} ${bloc}`, date: s.date, heure: String(s.heure_debut).slice(0, 5), cours: quoiL(s), sous_groupe: s.sous_groupe };
        if (why) gardees.push({ ...l, raison: `${why} — absente d’Hyperplanning` }); else annulations.push(l);
      }
    }
    // Les cours de Lucie que le fichier ne porte pas du tout pour une classe : non touchés, comptés.
    const rapport = {
      simulation, semaine_1: lundi1, lignes: rows.length,
      classes: [...fichier.keys()].map(c => c.replace('|', ' ')),
      identiques, ajouts: ajouts.length, deplacements: deplacements.length, annulations: annulations.length, locaux: locaux.length,
      ajouts_passes: ajouts.filter(a => a.date < iso(new Date())).length,
      exemples_ajouts: ajouts.slice(0, 200).map(a => ({ classe: a.classe, date: a.date, heure: `${a.debut}-${a.fin}`, cours: a.quoi, sous_groupe: a.sg, local: a.local })),
      exemples_deplacements: deplacements.slice(0, 200),
      exemples_annulations: annulations.slice(0, 200),
      gardees, classes_inconnues: [...inconnues].map(([classe, n]) => ({ classe, n })).sort((a, b) => b.n - a.n),
    };
    if (simulation) return res.json(rapport);

    const par = req.user?.nom_complet || req.user?.email || null;
    const nomFichier = req.file.originalname || 'export Hyperplanning';
    const modele = db.prepare(`SELECT professeur_id, professeur_texte, groupe_id, COUNT(*) n FROM horaire_seance
      WHERE annee_scolaire = ? AND section = ? AND bloc = ? AND COALESCE(cours_code, matiere) = ? AND (? IS NULL OR sous_groupe IS ?)
      GROUP BY professeur_id, professeur_texte, groupe_id ORDER BY n DESC LIMIT 1`);
    const ins = db.prepare(`INSERT INTO horaire_seance (lot_id, annee_scolaire, classe, section, bloc, date, heure_debut, heure_fin, minutes,
        cours_code, ue_num, matiere, professeur_texte, professeur_id, groupe_id, sous_groupe, local_texte, local_import, source, modifie_lucie, cree_par, cree_le)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'import',0,?,datetime('now'))`);
    const dep = db.prepare(`UPDATE horaire_seance SET heure_debut = ?, heure_fin = ?, minutes = ?, modifie_par = ?, modifie_le = datetime('now') WHERE id = ?`);
    const ann = db.prepare(`UPDATE horaire_seance SET annule = 1, annule_motif = ?, modifie_par = ?, modifie_le = datetime('now') WHERE id = ?`);
    const loc = db.prepare('UPDATE horaire_seance SET local_texte = ?, local_import = 1 WHERE id = ?');
    db.transaction(() => {
      const lots = new Map();
      for (const a of ajouts) {
        const [sec, bloc] = a.cle.split('|');
        if (!lots.has(a.cle)) lots.set(a.cle, db.prepare(`INSERT INTO horaire_lot (annee_scolaire, classe, section, fichier, periode_debut, periode_fin, nb_seances, importe_par)
          VALUES (?,?,?,?,?,?,?,?)`).run(an, a.classe, sec, `${nomFichier} (correction)`, ...(d => [d[0], d[d.length - 1]])(ajouts.filter(x => x.cle === a.cle).map(x => x.date).sort()), ajouts.filter(x => x.cle === a.cle).length, par).lastInsertRowid);
        const p = modele.get(an, sec, bloc, a.quoi, a.sg || null, a.sg || null) || modele.get(an, sec, bloc, a.quoi, null, null) || {};
        ins.run(lots.get(a.cle), an, a.classe, sec, bloc, a.date, a.debut, a.fin, hm(a.fin) - hm(a.debut), a.cours, a.ue, a.matiere,
          p.professeur_texte || null, p.professeur_id || null, p.groupe_id || null, a.sg || null, a.local || null, par);
      }
      for (const d of deplacements) dep.run(d.debut, d.fin, hm(d.fin) - hm(d.debut), par, d.id);
      for (const a of annulations) ann.run(`Absente de l’export Hyperplanning « ${nomFichier} » (correction du ${iso(new Date())})`, par, a.id);
      for (const l of locaux) loc.run(l.local, l.id);
    })();
    res.json({ ...rapport, simulation: false, ecrit: ajouts.length + deplacements.length + annulations.length });
  } catch (e) { console.error('[horaire] correction depuis Hyperplanning :', e); res.status(500).json({ error: e.message }); }
});

r.post('/import-csv', authRequired, gesteRequis('planification.horaire_importer'), upload.single('fichier'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
    const an = req.body?.annee || anneeDeTravail(req);
    const simulation = String(req.body?.simulation ?? 'true') !== 'false';
    const { entete, rows } = lireCsvHyper(req.file.buffer.toString('utf8'));
    const requis = ['DDEBUT', 'DFIN', 'PERIODE', 'JOUR', 'HDEBUT', 'HFIN', 'LIBELLE_MAT'];
    const absents = requis.filter(k => !entete.includes(k));
    if (absents.length) return res.status(400).json({ error: `Ce fichier n'est pas l'export « liste » d'Hyperplanning attendu : colonnes absentes — ${absents.join(', ')}.` });

    // Le lundi de la semaine 1, déduit de la première ligne datée.
    let lundi1 = null;
    for (const x of rows) {
      const sem = semainesDe(x.PERIODE); const d0 = dateFr(x.DDEBUT);
      if (x.JOUR && sem.length && d0) { lundi1 = ajouterJours(lundiDe(d0), -7 * (sem[0] - 1)); break; }
    }
    if (!lundi1) return res.status(400).json({ error: 'Aucune ligne datée : impossible de situer la semaine 1.' });
    const classes = classesDuFichier(rows);
    const fichier = req.file.originalname || 'horaire.csv';

    /* TOUT LE FICHIER (5 octobre 2026 : « tu ne parviens pas à tout importer »).
       L'export de l'Institut porte TOUTES les classes ; l'import n'en prenait
       qu'une — la plus fréquente —, et écartait le reste comme « ne concerne
       pas ». Chaque classe du fichier va désormais dans SA classe de Lucie,
       proposée d'office et corrigeable (`correspondances`), tout ou rien. */
    if (String(req.body?.cle || '') === '*') {
      let choix = {};
      try { choix = JSON.parse(req.body?.correspondances || '{}') || {}; } catch { /* */ }
      const sections = db.prepare('SELECT code, libelle FROM section').all();
      const resultats = [];
      for (const source of classes) {
        const cle = Object.prototype.hasOwnProperty.call(choix, source) ? choix[source] : devinerClasse(source, sections);
        const ligne = { classe_source: source, cle: cle || '' };
        if (!cle) { resultats.push({ ...ligne, ecartee: 'aucune classe de Lucie choisie' }); continue; }
        const [sec, bloc] = String(cle).split('|');
        if (!sec || !bloc) { resultats.push({ ...ligne, ecartee: 'classe illisible' }); continue; }
        if (!sectionPermise(req, sec)) { resultats.push({ ...ligne, ecartee: 'section hors de votre périmètre' }); continue; }
        resultats.push({ ...ligne, ...analyserClasse(rows, { an, sec, bloc, classeSource: source, lundi1 }) });
      }
      // Deux classes du fichier vers une même classe de Lucie : la seconde
      // effacerait la première au ré-import. On le refuse plutôt que de deviner.
      const vues = new Map();
      for (const x of resultats) if (x.classe_lucie) {
        if (vues.has(x.classe_lucie)) x.ecartee = `même classe de Lucie que ${vues.get(x.classe_lucie)}`;
        else vues.set(x.classe_lucie, x.classe_source);
      }
      const retenues = resultats.filter(x => !x.ecartee && x.liste);
      // Une ligne n'est vraiment perdue que si AUCUNE classe retenue ne la prend.
      const prises = new Set();
      for (const x of retenues) {
        const ecartees = new Set(x.ignorees.filter(g => g.autre_classe).map(g => g.ligne));
        rows.forEach((_, i) => { if (!ecartees.has(i + 2)) prises.add(i + 2); });
      }
      const perdues = rows.map((x, i) => ({ ligne: i + 2, libelle: String(x.LIBELLE_MAT || '').split(',')[0].trim(), classes: x.NOMPERSO_DIP }))
        .filter(x => !prises.has(x.ligne));
      const rapport = {
        ok: true, simulation, tout: true, semaine_1: lundi1, lignes: rows.length,
        seances: retenues.reduce((t, x) => t + x.seances, 0),
        heures: Math.round(retenues.reduce((t, x) => t + x.heures, 0) * 10) / 10,
        classes: resultats.map(({ liste, ...x }) => ({ ...x, ignorees: (x.ignorees || []).filter(g => !g.autre_classe) })),
        perdues,
      };
      if (simulation) return res.json(rapport);
      db.transaction(() => { for (const a of retenues) ecrireClasse(a, { an, fichier, par: qui(req) }); })();
      return res.json(rapport);
    }

    const [sec, bloc] = String(req.body?.cle || '').split('|');
    if (!sec || !bloc) return res.status(400).json({ error: 'Choisissez la classe de Lucie à laquelle cet horaire se rapporte.' });
    if (!sectionPermise(req, sec)) return res.status(403).json({ error: 'Section hors de votre périmètre.' });
    // La classe principale : l'entrée simple la plus fréquente (« OPTO B1 »).
    const compte = {};
    for (const x of rows) for (const c of String(x.NOMPERSO_DIP || '').split(',').map(t => t.trim()).filter(Boolean)) if (!c.startsWith('<')) compte[c] = (compte[c] || 0) + 1;
    const classeSource = Object.entries(compte).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const a = analyserClasse(rows, { an, sec, bloc, classeSource, lundi1 });
    const { liste, ...rapport } = a;
    Object.assign(rapport, { ok: true, simulation, semaine_1: lundi1, lignes: rows.length });
    if (simulation) return res.json(rapport);
    db.transaction(() => ecrireClasse(a, { an, fichier, par: qui(req) }))();
    res.json(rapport);
  } catch (e) {
    console.error('[horaire/import-csv]', e);
    res.status(500).json({ error: e.message });
  }
});

export default r;
