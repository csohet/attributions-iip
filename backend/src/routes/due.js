// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// ─────────────────────────────────────────────────────────────────────────────
// Lucie — Description d'unité d'enseignement (DUE)
//
// La DUE était un document Word recopié d'année en année. Le volume horaire y
// divergeait du référentiel, les acquis d'apprentissage n'étaient plus ceux du
// dossier pédagogique, et personne ne savait quelle version faisait foi.
//
// Ici, la DUE se scinde en deux :
//
//   — ce que Lucie SAIT déjà : numéro et nom de l'unité, section, ECTS,
//     périodes, quadrimestre, prérequis, niveau, la liste des cours et celle
//     des acquis avec leur libellé, les titulaires tirés des attributions.
//     Ces champs ne se stockent jamais : ils sont relus à chaque ouverture, de
//     sorte qu'une correction du référentiel se propage d'elle-même ;
//
//   — ce que l'enseignant RÉDIGE : finalités particulières, programme,
//     méthodes, supports, modalités d'évaluation, critères, degré de maîtrise.
//     Cela seul est conservé, dans `contenu`.
//
// Qui écrit : les titulaires d'un cours de l'unité, tant que la DUE est en
// préparation. La direction valide ; la DUE passe alors en lecture seule et
// devient la version officielle. Elle peut la rouvrir.
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from 'express';
import db from '../db/index.js';
import { authRequired, getUserSections } from '../middleware/auth.js';
import { anneeDeTravail } from '../helpers/annee.js';
import { envelopperDocument } from '../lib/document.js';
import { identiteEtablissement } from './config.js';
import { getParam } from './parametres.js';
import { introductionAcquis } from './aa.js';
import { construireGraphe } from './capitalisation.js';
import { teintesSchema } from '../lib/schemaSvg.js';
import sanitizeHtml from 'sanitize-html';
import { assainir } from '../lib/texteCorpus.js';
import { gesteAutorise } from '../lib/gestes.js';
import { texteVersHtml, rubriquesDuDossier, texteDesRubriques, rubriquesDuTexte } from '../lib/texteDossier.js';
import { deposerDemande } from './demandes.js';
import { appliquerNomCours } from '../lib/nomsCours.js';
import { synchroniserGrille, bilanGrille } from '../lib/grilleDuCroisement.js';
import { lireDUEWord } from '../lib/importDUE.js';

const r = Router();

const NIVEAU_DIRECTION = ['admin', 'directeur', 'directeur_adjoint'];

export function migrerDUE(dbx) {
  try {
    dbx.exec(`
      CREATE TABLE IF NOT EXISTS due (
        ue_num         INTEGER NOT NULL,
        annee_scolaire TEXT    NOT NULL,
        contenu        TEXT    NOT NULL DEFAULT '{}',
        statut         TEXT    NOT NULL DEFAULT 'preparation',
        maj_le         TEXT,
        maj_par        TEXT,
        valide_le      TEXT,
        valide_par     TEXT,
        PRIMARY KEY (ue_num, annee_scolaire)
      );
    `);
    /* LE CIRCUIT DE LA DUE EN TROIS ÉTAPES : RÉDACTION (le rédacteur la
       soumet à la direction), PONDÉRATIONS (la coordination les propose par le croisement, la
       direction les fixe), VALIDATION (la direction, qui gèle la DUE et ses pondérations). Chaque
       étape garde qui et quand ; l'avancement se lit de ces traces. */
    const cols = dbx.prepare('PRAGMA table_info(due)').all().map(c => c.name);
    for (const c of ['soumis_le', 'soumis_par', 'ponderation_fixee_le', 'ponderation_fixee_par']) {
      if (!cols.includes(c)) dbx.exec(`ALTER TABLE due ADD COLUMN ${c} TEXT`);
    }
    console.log('[migration] due créée');
    seedParametresDUE(dbx);
  } catch (e) { console.error('[migration] due :', e.message); }
}

// ── Qui peut quoi ────────────────────────────────────────────────────────────

// Un professeur accède à la DUE des unités où il a une attribution. La
// coordination et le secrétariat lisent tout ; seule la direction valide.
/* POURQUOI EN LECTURE SEULE :
   l'écran le dit, au lieu d'une case grise muette. */
function pourquoiLecture({ peutRediger, titulaire, coordination, section }) {
  if (!peutRediger) return 'Votre rôle n’a pas le geste « Rédiger et mettre en page la DUE » (Configuration → Accès → Les gestes).';
  if (!titulaire && !coordination) return `Vous ne donnez pas cours dans cette unité et vous n’en êtes pas la coordination${section ? ` (section ${section} : vérifiez les sections de votre compte)` : ''}.`;
  return null;
}
/* CE QUE LES ENSEIGNANTS RÉDIGENT, SECTION PAR SECTION. Deux modes : « tout » et « etape3 » — l'enseignant
 * ne pose que les champs de CHAMPS_ETAPE3 ; croisement, pondération, chapeaux, dossier, identité et critères restent à la
 * coordination. lucie_config « due_redaction » = { section: mode } ; sans réglage, l'AeSI est en « tout », les autres en « etape3 ». */
export const CHAMPS_ETAPE3 = ['methodes', 'methode_autre', 'criteres', 'supports', 'evaluation', 'note_ue', 'degre_maitrise'];
function reglagesRedaction() {
  try { return JSON.parse(db.prepare(`SELECT valeur FROM lucie_config WHERE cle = 'due_redaction'`).get()?.valeur || '{}') || {}; }
  catch { return {}; }
}
export function modeRedaction(section) {
  const r = reglagesRedaction();
  if (r[section] === 'tout' || r[section] === 'etape3') return r[section];
  return String(section || '').toLowerCase() === 'aesi' ? 'tout' : 'etape3';
}
function sectionDeLUE(ueNum, annee) {
  return db.prepare('SELECT section FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(ueNum, annee)?.section || null;
}

export function droitsSurLUE(user, ueNum, annee) {
  const direction = NIVEAU_DIRECTION.includes(user?.role);
  // LES GESTES DE LA DUE se règlent dans Configuration → Accès (lib/gestes.js).
  const peutRediger = gesteAutorise(user, 'due.rediger') === 'oui';
  const peutValider = gesteAutorise(user, 'due.valider') === 'oui';
  if (direction) return { lire: true, ecrire: peutRediger, valider: peutValider, titulaire: false };

  let titulaire = false;
  const u = db.prepare('SELECT professeur_id FROM utilisateur WHERE id = ?').get(user.id);
  if (u?.professeur_id) {
    titulaire = !!db.prepare(`
      SELECT 1 FROM attribution
      WHERE professeur_id = ? AND ue_num = ? AND annee_scolaire = ? LIMIT 1
    `).get(u.professeur_id, ueNum, annee);
  }
  if (user?.role === 'professeur') {
    const coord = estCoordinationDe(user, ueNum, annee);
    /* LE RÉFÉRENT DE L'UNITÉ ÉCRIT, LES AUTRES LISENT. Le
       référent est le « responsable de l'unité » choisi dans la DUE ; tant qu'il n'est pas choisi, celui que Lucie propose
       (l'enseignant qui porte le plus de périodes). Un titulaire qui n'est ni l'un ni l'autre lit. */
    const referent = titulaire && u?.professeur_id && referentDe(ueNum, annee) === Number(u.professeur_id);
    /* TOUS LES TITULAIRES DE L'UNITÉ ÉCRIVENT : la règle de 3.5.144 (le
       référent seul) est levée. Le référent reste celui qui signe la DUE ; la direction valide et fixe. */
    const mode = coord ? 'tout' : modeRedaction(sectionDeLUE(ueNum, annee));
    const ecrireP = peutRediger && (coord || (titulaire && mode === 'tout'));
    const etape3 = !ecrireP && peutRediger && titulaire && mode === 'etape3';
    return { lire: titulaire || coord, ecrire: ecrireP, etape3, valider: peutValider, titulaire, coordination: coord, referent: !!referent,
      pourquoi: ecrireP ? null : etape3 ? 'la coordination de la section rédige les étapes 0 à 2 ; vous complétez l’étape 3.'
        : pourquoiLecture({ peutRediger, titulaire, coordination: coord }) };
  }

  /* Les autres lisent selon leur périmètre : la gestion de la section OU une
   * attribution dans l'unité — la même règle que la liste, sans quoi une URL
   * connue montrerait ce que la liste cache. */
  const perim = getUserSections(user);              // null = toutes
  const ueRow = db.prepare('SELECT section FROM ue WHERE ue_num = ? AND annee_scolaire = ?')
    .get(ueNum, annee);
  const lire = titulaire || perim === null
    || (ueRow?.section ? perim.includes(ueRow.section) : false);
  /* LA COORDINATION ÉCRIT LA DUE —
   * la coordination de la section, et les fonctions de coordination de la fiche
   * du personnel (cursus pour sa section, pédagogique et qualité partout) :
   * la même règle que le mode d'évaluation. */
  const coordination = estCoordinationDe(user, ueNum, annee);
  const ecrire = peutRediger && (titulaire || coordination);
  return { lire: lire || coordination, ecrire, valider: peutValider, titulaire, coordination,
    pourquoi: ecrire ? null : pourquoiLecture({ peutRediger, titulaire, coordination, section: ueRow?.section }) };
}

// ── L'évaluation de l'unité : globale ou par activité ────────────────────────
//
// Le tableau des critères d'évaluation prend
// l'une de deux formes : GLOBAL, si l'unité est évaluée d'une seule épreuve
// — un tableau pour l'unité —, ou PAR ACTIVITÉ, un tableau par cours. Ce fait
// existait déjà : c'est le réglage « évaluation unique » (ue_evaluation_unique),
// que la délibération lit pour étendre la note d'un acquis à tous les cours qui
// le portent. La case du DUE l'écrit ; il n'y a pas de seconde source.
// NB : ce n'est PAS l'épreuve intégrée du décret (ue_epreuve_integree).
function evaluationUnique(ueNum, annee) {
  try {
    return !!db.prepare('SELECT actif FROM ue_evaluation_unique WHERE ue_num = ? AND annee_scolaire = ?').get(ueNum, annee)?.actif;
  } catch { return false; }
}
// Qui coche : la direction, une coordination de la section, et les fonctions
// de coordination de la fiche du personnel (cursus pour sa section ;
// pédagogique et qualité partout).
const FONCTIONS_MODE = ['Coordinateur de cursus', 'Coordinateur pédagogique', 'Conseiller qualité'];
function peutReglerMode(user, ueNum, annee) {
  if (NIVEAU_DIRECTION.includes(user?.role)) return true;
  if (user?.role === 'coordination' && gesteAutorise(user, 'due.mode_evaluation') !== 'oui') return false;
  return estCoordinationDe(user, ueNum, annee);
}
/** La coordination de l'unité : rôle coordination dans le périmètre, ou fonction
 *  de coordination sur la fiche (cursus pour sa section, pédagogique, qualité). */
function estCoordinationDe(user, ueNum, annee) {
  if (NIVEAU_DIRECTION.includes(user?.role)) return true;
  /* LA CONSEILLÈRE QUALITÉ ÉCRIT PARTOUT, QUELLE QUE SOIT L'ANNÉE. Sa fonction « Conseiller qualité » n'était lue que dans les missions de l'année de
     travail (personnel_mission) : sur une autre année, ou sans mission encodée, elle retombait en lecture. Le rôle suffit. */
  if (user?.role === 'conseiller_qualite') return true;
  const section = db.prepare('SELECT section FROM ue WHERE ue_num = ? AND annee_scolaire = ?').get(ueNum, annee)?.section || null;
  if (user?.role === 'coordination') {
    const perim = getUserSections(user);
    if (perim === null || (section && perim.includes(section))) return true;
    /* LE TRONC COMMUN : une UE vit dans sa section et se rattache aux autres par ue_section ; la coordination d'une
       section rattachée (Orthoptie pour le tronc commun d'Optométrie) en est aussi la coordination. */
    try {
      const rattachees = db.prepare('SELECT section_code FROM ue_section WHERE ue_num = ? AND annee_scolaire = ?').all(ueNum, annee).map(x => x.section_code);
      if (rattachees.some(x => perim.includes(x))) return true;
    } catch { /* table absente */ }
  }
  const profId = db.prepare('SELECT professeur_id FROM utilisateur WHERE id = ?').get(user?.id)?.professeur_id;
  if (!profId) return false;
  try {
    const f = db.prepare(`SELECT fonction, section_code FROM personnel_mission
      WHERE professeur_id = ? AND annee_scolaire = ?`).all(profId, annee);
    return f.some(x => FONCTIONS_MODE.includes(x.fonction)
      && (x.fonction !== 'Coordinateur de cursus' || !x.section_code || x.section_code === '__ETAB__' || x.section_code === section));
  } catch { return false; }
}

/** Les points du programme du dossier pédagogique, un par ligne : ce qu'on
 *  propose dans la colonne « Point du programme ». */
function pointsDuProgramme(programme) {
  return String(programme || '').split('\n').filter(l => !/^###\s/.test(l)).map(l => l.replace(/^[\s•\-–*]+/, '').trim())
    .filter(l => l.length > 3).slice(0, 200);
}

/** Les points d'un programme rédigé par bloc de cours : ses puces, à défaut
 *  ses paragraphes — ce que propose le tableau des critères. */
function pointsDesBlocs(blocs) {
  if (!blocs || typeof blocs !== 'object') return [];
  const txt = h => h.replace(/<\/(p|li|div)>|<br ?\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const out = [];
  for (const [k, h] of Object.entries(blocs)) {
    if (k === '_intro') continue;
    // Les puces de PREMIER niveau, avec le texte de leurs sous-puces : une
    // expression « <li>…</li> » s'arrêtait au premier « </li> » d'une sous-puce.
    const lis = [];
    { const src = String(h || ''); let prof = 0, debut = -1;
      for (const m of src.matchAll(/<(\/?)li\b[^>]*>/gi)) {
        if (!m[1]) { if (prof === 0) debut = m.index + m[0].length; prof++; }
        else if (prof > 0) { prof--; if (prof === 0 && debut >= 0) { lis.push(txt(src.slice(debut, m.index))); debut = -1; } }
      } }
    const items = lis.length ? lis : [...String(h || '').matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m => txt(m[1]));
    out.push(...items.filter(t => t.length > 3));
  }
  return out.slice(0, 300);
}

// ── La part automatique ──────────────────────────────────────────────────────

// Le référentiel exprime le volume en périodes ; la DUE l'annonce aussi en
// heures. Une période vaut 50 minutes : les heures s'en déduisent à 1,2 près,
// la même constante que partout ailleurs dans Lucie.
const enHeures = per => (per == null ? null : Math.round(Number(per) / 1.2));

/**
 * LE DOSSIER PÉDAGOGIQUE, DÉCOUPÉ.
 *
 * Le modèle Word disait, à trois endroits, « copier le contenu du DP » — et
 * c'est exactement ce que chacun faisait, à la main, en recopiant un texte
 * officiel qui figure déjà dans Lucie. L'import du dossier pédagogique dépose
 * ses sections dans `ue.ue_dp`, sous des titres « ## ». On les redonne ici
 * telles quelles, à charge pour l'écran de les proposer d'un clic.
 *
 * Le degré de maîtrise n'est pas une section à lui seul : le dossier le loge à
 * la fin des acquis, après la phrase « Pour la détermination du degré de
 * maîtrise… ». On coupe donc là.
 */
function sectionsDuDP(ueDetBrut, intitulesCours = []) {
  if (!ueDetBrut) return null;
  /* LE LIEN AVEC LA FICHE D'UE : le dossier est d'abord structuré comme la fiche le montre — puces et
     intertitres retrouvés dans un dossier importé à plat, degré de maîtrise rendu à sa rubrique. Un
     dossier corrigé dans la fiche passe tel quel. */
  const ueDet = /^##\s/m.test(String(ueDetBrut)) ? texteDesRubriques(rubriquesDuDossier(ueDetBrut, intitulesCours)) : ueDetBrut;
  const parts = {};
  let titre = null, corps = [];
  const poser = () => { if (titre) parts[titre] = corps.join('\n').trim(); };
  for (const l of String(ueDet).split('\n')) {
    const m = l.match(/^##\s+(.*)$/);
    if (m) { poser(); titre = m[1].trim().toLowerCase(); corps = []; }
    else if (titre) corps.push(l);
  }
  poser();

  const acquisBrut = parts["acquis d'apprentissage"] || '';
  // Les dossiers en PDF isolent déjà le degré de maîtrise ; les anciens
  // imports .docx le laissaient à la queue des acquis, après « Pour la
  // détermination / Pour déterminer le degré de maîtrise ». On coupe alors là.
  const coupe = parts['degré de maîtrise'] ? -1
    : acquisBrut.search(/pour (la d[ée]termination du|d[ée]terminer le) degr[ée] de ma[îi]trise/i);
  const fin = couperFinalites(parts['finalités']);
  /* LES RUBRIQUES ARRIVENT MISES EN PAGE : les puces et intertitres lus du dossier
     deviennent du HTML — la DUE les reprend tels quels, au lieu d'un texte à plat. Le programme
     reste en lignes marquées : la DUE le range elle-même par cours. */
  const mis = t => (t && /^( *)- |^###\s/m.test(t) ? texteVersHtml(t) : t);
  const dp = {
    finalites: mis(fin.particulieres),
    finalites_generales: mis(fin.generales),
    capacites: mis(parts['capacités préalables'] || null),
    acquis: mis((coupe > 0 ? acquisBrut.slice(0, coupe) : acquisBrut).trim() || null),
    degre_maitrise: mis(parts['degré de maîtrise']
      || (coupe > 0 ? acquisBrut.slice(coupe).trim() : null)),
    programme: parts['programme'] || null,
  };
  return Object.values(dp).some(Boolean) ? dp : null;
}

/**
 * L'UNITÉ DANS SA SECTION. Les prérequis du référentiel
 * (ue_prerequis), et le schéma de la section — le même dessin que la fiche de
 * l'étudiant (construireGraphe, schemaSvg) — où l'unité est en bleu plein, ses
 * prérequis et ses suites en bleu clair, le reste en gris.
 */
function situationDansLaSection(ue, annee) {
  try {
    const nom = db.prepare('SELECT MIN(ue_nom) n FROM ue WHERE ue_num = ? AND annee_scolaire = ?');
    const lien = l => ({ ue_num: l.n, ue_nom: nom.get(l.n, annee)?.n || null, type: l.type || 'legal' });
    const prerequis = db.prepare("SELECT DISTINCT prerequis_num n, COALESCE(type,'legal') type FROM ue_prerequis WHERE ue_num = ? AND (annee_scolaire IS NULL OR annee_scolaire = ?)")
      .all(ue.ue_num, annee).map(lien).sort((a, b) => a.ue_num - b.ue_num);
    const suites = db.prepare("SELECT DISTINCT ue_num n, COALESCE(type,'legal') type FROM ue_prerequis WHERE prerequis_num = ? AND (annee_scolaire IS NULL OR annee_scolaire = ?)")
      .all(ue.ue_num, annee).map(lien).sort((a, b) => a.ue_num - b.ue_num);
    const proches = new Set([...prerequis, ...suites].map(x => x.ue_num));
    let schema = null;
    if (ue.section) {
      const g = construireGraphe({ sections: [ue.section], annee,
        // construireGraphe passe le NUMÉRO de l'unité, pas le nœud.
        etat: num => (num === ue.ue_num ? { statut: 'accessible', inscrite: true }
          : proches.has(num) ? { statut: 'accessible' } : { statut: 'bloquee' }) });
      if (g.nodes?.length) schema = miniSchema(g, ue.ue_num, proches);
    }
    return { prerequis, suites, schema };
  } catch (e) { console.error('[due] situation :', e.message); return { prerequis: [], suites: [], schema: null }; }
}

/* LE MINI SCHÉMA. Les colonnes et l'ordre du schéma de capitalisation
   (construireGraphe), en petites pastilles : l'unité en bleu IIP plein, ses
   prérequis et ses suites cerclés de bleu, le reste en gris ; les flèches du
   référentiel. Titres de colonne : le bloc (BA1, BE1…). */
/* LE MINI SCHÉMA SUIT LE DESSIN DU PARCOURS. Mêmes repères que la fiche de l'étudiant : une bande de couleur
   par bloc au-dessus des colonnes, une tuile à liseré gauche, la pastille des
   déterminantes, l'épreuve intégrée dans sa colonne dorée — mais le numéro seul
   dans la tuile, la DUE n'a besoin que de situer l'unité. Cette unité est en
   bleu plein ; ses prérequis et ses suites, cerclés de bleu ; les flèches qui la
   touchent sont bleues et pleines, les autres grises. Les teintes viennent des
   réglages (teintesSchema). */
function miniSchema(g, num, proches) {
  const T = teintesSchema();
  const W = 44, H = 22, GX = 30, GY = 7, PAD = 4, TETE = 20;
  const blocDe = niv => { const m = /^\s*B[AE]\s*(\d+)/i.exec(String(niv || '')); return m ? `BA${m[1]}` : null; };
  const cols = [...new Set(g.nodes.map(n => n.couche))].sort((a, b) => a - b);
  const ix = Object.fromEntries(cols.map((c, i) => [c, i]));
  const pos = {}; const rang = {};
  for (const n of [...g.nodes].sort((a, b) => a.couche - b.couche || a.ordre - b.ordre || a.ue_num - b.ue_num)) {
    const r = rang[n.couche] = (rang[n.couche] ?? -1) + 1;
    pos[n.ue_num] = { x: PAD + ix[n.couche] * (W + GX), y: PAD + TETE + r * (H + GY) };
  }
  const largeur = PAD * 2 + cols.length * W + (cols.length - 1) * GX + 6;
  const hauteur = PAD * 2 + TETE + Math.max(...Object.values(rang)) * (H + GY) + H + 4;
  const bleu = T.programme.fond;
  // Les en-têtes : le libellé du bloc, et sous lui une bande de sa couleur.
  const entetes = (g.groupes || []).filter(gr => ix[gr.debut] != null).map(gr => {
    const xd = PAD + ix[gr.debut] * (W + GX), xf = PAD + (ix[gr.fin] ?? ix[gr.debut]) * (W + GX) + W;
    const c = gr.sous_titre ? T.or : (T.blocs[blocDe(gr.label)] || '#94A3B8');
    const lib = gr.sous_titre ? 'ÉPREUVE' : gr.label;
    return `<text x="${(xd + xf) / 2}" y="${PAD + 8}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#7A879E" letter-spacing=".4">${esc(lib)}</text>
      <rect x="${xd}" y="${PAD + 11.5}" width="${xf - xd}" height="2.2" rx="1.1" fill="${c}"/>`;
  }).join('');
  const marqueur = (id, c) => `<marker id="${id}" markerWidth="7" markerHeight="7" refX="6" refY="2.5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L0,5 L6,2.5 z" fill="${c}"/></marker>`;
  const fleches = (g.edges || []).filter(e => pos[e.from] && pos[e.to]).map(e => {
    const a = pos[e.from], b = pos[e.to];
    const fort = e.from === num || e.to === num;
    const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 6, y2 = b.y + H / 2;
    const dx = Math.max(12, (x2 - x1) / 2);
    return `<path d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" fill="none" stroke="${fort ? bleu : '#9AA6B8'}" stroke-width="${fort ? 1.4 : 1}"${e.type === 'interne' ? ' stroke-dasharray="3 2"' : ''} marker-end="url(#${fort ? 'mf' : 'mg'})"/>`;
  }).join('');
  const boite = (x, y, w, h, r) => `M${x},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x} Z`;
  const tuiles = g.nodes.map(n => {
    const p = pos[n.ue_num]; const moi = n.ue_num === num; const proche = proches.has(n.ue_num);
    const co = moi ? { fond: bleu, bord: bleu, rail: T.programme.rail, texte: '#FFFFFF' }
      : proche ? { fond: T.accessible.fond, bord: bleu, rail: bleu, texte: '#1B2B4B' }
        : { fond: '#FFFFFF', bord: '#D8DCE4', rail: n.epreuve_integree ? T.or : '#C3CAD6', texte: '#7A879E' };
    return `<path d="${boite(p.x, p.y, W, H, 5)}" fill="${co.fond}" stroke="${co.bord}" stroke-width="${moi || proche ? 1.2 : 0.8}"/>
      <rect x="${p.x}" y="${p.y}" width="3" height="${H}" fill="${co.rail}"/>
      <text x="${p.x + W / 2 + 1.5}" y="${p.y + 14.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${co.texte}">${n.ue_num}</text>
      ${n.determinante ? `<circle cx="${p.x + W}" cy="${p.y}" r="3.2" fill="#1B2B4B" stroke="#fff" stroke-width="0.9"/>` : ''}`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largeur} ${hauteur}" width="${largeur}" height="${hauteur}" font-family="Inter, Arial, sans-serif">
    <defs>${marqueur('mf', bleu)}${marqueur('mg', '#9AA6B8')}</defs>${entetes}${fleches}${tuiles}</svg>`;
}

/* LE NIVEAU DU CADRE EUROPÉEN, DÉDUIT DE LA SECTION : bachelier 6, BES 5, secondaire supérieur 4 ;
   une formation continue n'en porte pas. Une valeur saisie l'emporte. */
function cecDe(section) {
  const n = String(db.prepare('SELECT niveau FROM section WHERE code = ?').get(section)?.niveau || '').toLowerCase();
  if (/^fc|formation continue/.test(n)) return null;
  if (/bachelier/.test(n)) return 'Niveau 6';
  if (/\bbes\b|brevet/.test(n)) return 'Niveau 5';
  if (/\bds\b|secondaire/.test(n)) return 'Niveau 4';
  return null;
}

/** LES FINALITÉS EN DEUX : le dossier pédagogique les
 *  écrit d'un tenant — générales, puis particulières. On coupe au titre
 *  « particulières » ; sans lui, tout reste aux particulières. */
function couperFinalites(t) {
  // Les intertitres « ### » de l'import ne sont qu'une marque : la coupe se fait sur le texte.
  const txt = String(t || '').replace(/^###\s+/gm, '').trim();
  if (!txt) return { generales: null, particulieres: null };
  const i = txt.search(/finalit[ée]s?\s+particuli[èe]res?/i);
  if (i < 0) return { generales: null, particulieres: txt };
  const avant = txt.slice(0, i).replace(/^\s*\d*[.)]?\s*finalit[ée]s?\s+g[ée]n[ée]rales?\s*:?\s*/i, '').replace(/\s*\d+(\.\d+)*[.)]?\s*$/, '').trim();
  const apres = txt.slice(i).replace(/^finalit[ée]s?\s+particuli[èe]res?\s*:?\s*/i, '').trim();
  return { generales: avant || null, particulieres: apres || null };
}

function partieAutomatique(ueNum, annee) {
  const ue = db.prepare('SELECT * FROM ue WHERE ue_num = ? AND annee_scolaire = ?')
    .get(ueNum, annee);
  if (!ue) return null;

  const cours = db.prepare(`
    SELECT cours_code, cours_nom, cours_per, heures, ct_pp, quadrimestre_cours
    FROM cours WHERE ue_num = ? AND annee_scolaire = ?
    ORDER BY cours_num, cours_code
  `).all(ueNum, annee);

  const acquis = db.prepare(
    'SELECT aa_code, aa_num, description, chapeau FROM aa WHERE ue_num = ? ORDER BY aa_num, aa_code')
    .all(ueNum);
  const introduction_acquis = introductionAcquis(ueNum).texte;

  // Le rattachement acquis ↔ cours vient de la pondération : c'est la somme
  // des acquis qui fait le cours, et cette table seule en tient le compte.
  const liens = db.prepare(
    'SELECT cours_code, aa_code, poids FROM aa_ponderation WHERE ue_num = ? AND annee_scolaire = ?').all(ueNum, annee);
  const parCours = {};
  for (const l of liens) (parCours[l.cours_code] = parCours[l.cours_code] || []).push(l.aa_code);

  const periodes = ue.ue_per_etudiants ?? cours.reduce((n, c) => n + (c.cours_per || 0), 0);

  // LE RESPONSABLE DE L'UNITÉ.
  //
  // Le champ était libre : chacun y écrivait ce qu'il voulait, et rien ne
  // garantissait que la personne citée enseignât seulement dans l'unité. Il se
  // choisit désormais parmi les titulaires, et Lucie propose d'office celui
  // qui y porte le plus de périodes — c'est en général lui qui répond de
  // l'unité. La proposition n'est qu'un défaut : le choix reste ouvert.
  const enseignants = db.prepare(`
    SELECT p.id, p.nom, p.prenom,
           SUM(COALESCE(a.periodes_attribuees, 0)) AS periodes,
           COUNT(DISTINCT a.code_cours)            AS nb_cours,
           GROUP_CONCAT(DISTINCT a.code_cours)     AS cours
    FROM attribution a JOIN professeur p ON p.id = a.professeur_id
    WHERE a.ue_num = ? AND a.annee_scolaire = ? AND a.professeur_id IS NOT NULL
    GROUP BY p.id, p.nom, p.prenom
    ORDER BY periodes DESC, nb_cours DESC, p.nom
  `).all(ueNum, annee);

  /* LA COORDINATION PEUT RÉPONDRE DE L'UNITÉ (une coordination de stage, par exemple) : les personnes qui ont une fonction de
     coordination dans la section de l'unité cette année, en plus de ses titulaires. */
  let coordinations = [];
  try {
    coordinations = db.prepare(`
      SELECT p.id, p.nom, p.prenom, GROUP_CONCAT(DISTINCT m.fonction) AS fonction
      FROM personnel_mission m JOIN professeur p ON p.id = m.professeur_id
      WHERE m.annee_scolaire = ? AND m.fonction LIKE 'Coord%'
        AND (m.section_code = ? OR m.section_code IN (SELECT section_code FROM ue_section WHERE ue_num = ? AND annee_scolaire = m.annee_scolaire))
      GROUP BY p.id ORDER BY p.nom, p.prenom`).all(annee, ue.section, ueNum)
      .filter(x => !enseignants.some(e => e.id === x.id));
  } catch { coordinations = []; }

  /* DANS L'ORDRE DES NUMÉROS : 333.2 avant 333.10, AA333.2
     avant AA333.10 — le tri alphabétique les mélangeait. */
  const naturel = (a, b) => String(a).localeCompare(String(b), 'fr', { numeric: true });
  cours.sort((a, b) => naturel(a.cours_code, b.cours_code));
  acquis.sort((a, b) => naturel(a.aa_code, b.aa_code));
  // LE CONTEXTE D'UN ACQUIS : le chapeau sous lequel il se range (le dernier posé).
  { let ch = null; for (const a of acquis) { if (a.chapeau) ch = a.chapeau; a.contexte = ch; } }

  return {
    responsable_propose: enseignants[0]?.id ?? null,
    situation: situationDansLaSection(ue, annee),
    // Le dossier de l'année ; à défaut, le plus récent importé pour cette unité :
    // un dossier pédagogique ne change pas d'une année à l'autre.
    dp: sectionsDuDP(ue.ue_dp || (String(ue.ue_det || '').length > 5 ? ue.ue_det : null)
      || db.prepare(`SELECT ue_dp FROM ue WHERE ue_num = ? AND length(ue_dp) > 5
           ORDER BY annee_scolaire DESC LIMIT 1`).get(ueNum)?.ue_dp || null, cours.map(c => c.cours_nom).filter(Boolean)),
    ue: {
      ue_num: ue.ue_num, ue_nom: ue.ue_nom, ue_code_fwb: ue.ue_code_fwb,
      section: ue.section, ects: ue.ects, niveau: ue.ue_niveau, niv: ue.ue_niv,
      tc: String(ue.ue_tc || '').trim().toLowerCase() === 'x',
      quadrimestre: ue.ue_quad, prerequise: ue.ue_prerequise,
      et_ref: ue.et_ref, periodes, heures: enHeures(periodes),
    },
    cours: cours.map(c => ({
      ...c, heures: c.heures ?? enHeures(c.cours_per),
      acquis: parCours[c.cours_code] || [],
    })),
    acquis,
    introduction_acquis,
    enseignants,
    coordinations,
    etablissement: identiteEtablissement(),
  };
}

/** Le référent de l'unité : le responsable choisi dans la DUE, sinon l'enseignant qui porte le plus de périodes. */
export function referentDe(ueNum, annee) {
  try {
    const r = lireDUE(ueNum, annee).contenu?.responsable;
    if (r != null && /^\d+$/.test(String(r))) return Number(r);
    return db.prepare(`SELECT a.professeur_id id FROM attribution a WHERE a.ue_num = ? AND a.annee_scolaire = ? AND a.professeur_id IS NOT NULL
      GROUP BY a.professeur_id ORDER BY SUM(COALESCE(a.periodes_attribuees, 0)) DESC, COUNT(DISTINCT a.code_cours) DESC LIMIT 1`).get(ueNum, annee)?.id ?? null;
  } catch { return null; }
}

function lireDUE(ueNum, annee) {
  const l = db.prepare('SELECT * FROM due WHERE ue_num = ? AND annee_scolaire = ?')
    .get(ueNum, annee);
  let contenu = {};
  if (l?.contenu) { try { contenu = JSON.parse(l.contenu); } catch { /* illisible */ } }
  return {
    contenu,
    statut: l?.statut || 'preparation',
    maj_le: l?.maj_le || null, maj_par: l?.maj_par || null,
    valide_le: l?.valide_le || null, valide_par: l?.valide_par || null,
    soumis_le: l?.soumis_le || null, soumis_par: l?.soumis_par || null,
    ponderation_fixee_le: l?.ponderation_fixee_le || null, ponderation_fixee_par: l?.ponderation_fixee_par || null,
  };
}

/** LE CROISEMENT EST-IL RÉALISÉ ? Au moins une croix dans l'UE. Lu par les étapes, l'écran de la DUE et la DUE imprimée. */
export function croisementFait(c) {
  return !!(c?.croisement && Object.values(c.croisement).some(pts => Object.values(pts || {}).some(aa => Array.isArray(aa) && aa.length)));
}

/** Les trois étapes, lues des traces : fait, courant, à venir. */
export function etapesDUE(d) {
  const valide = d.statut === 'validee';
  const croise = croisementFait(d.contenu);
  const redac = !!d.soumis_le || valide;
  const pond = !!d.ponderation_fixee_le;
  const date = v => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
  return [
    { cle: 'redaction', libelle: 'Rédaction', etat: redac ? 'fait' : 'courant',
      detail: d.soumis_le ? `soumise le ${date(d.soumis_le)}${d.soumis_par ? ` par ${d.soumis_par}` : ''}` : 'en cours de rédaction' },
    { cle: 'ponderations', libelle: 'Pondérations', etat: pond ? 'fait' : (croise || redac) ? 'courant' : 'avenir',
      detail: pond ? `fixées le ${date(d.ponderation_fixee_le)}${d.ponderation_fixee_par ? ` par ${d.ponderation_fixee_par}` : ''}`
        : croise ? 'proposées par le croisement — à fixer par la direction' : 'à proposer par le croisement' },
    { cle: 'validation', libelle: 'Validation', etat: valide ? 'fait' : (redac && pond) ? 'courant' : 'avenir',
      detail: valide ? `validée le ${date(d.valide_le)}${d.valide_par ? ` par ${d.valide_par}` : ''}` : 'par la direction' },
  ];
}

// ── Les unités auxquelles j'ai accès ─────────────────────────────────────────

r.get('/', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const direction = NIVEAU_DIRECTION.includes(req.user.role);
  const filtreSection = String(req.query.section || '').trim() || null;

  /* CHACUN VOIT LES DUE QUI LE REGARDENT : celles
   * des sections dont il a la GESTION (le périmètre de sa fiche), et celles
   * des unités où il porte une ATTRIBUTION — quel que soit son rôle : une
   * coordination qui enseigne hors de sa section voit aussi cette DUE-là.
   * La direction voit tout. */
  const parSection = new Map();
  if (direction) {
    for (const u of db.prepare(`
      SELECT ue_num, ue_nom, section, ects, ue_quad, ue_tc FROM ue
      WHERE annee_scolaire = ? ORDER BY ue_num`).all(annee)) {
      parSection.set(u.ue_num, u);
    }
  } else {
    /* UN PROFESSEUR NE VOIT QUE SES UNITÉS. Les sections de sa fiche
     * ne lui ouvrent rien : seules ses attributions comptent. */
    const perim = req.user.role === 'professeur' ? [] : getUserSections(req.user);   // null = toutes
    if (perim === null) {
      for (const u of db.prepare(`
        SELECT ue_num, ue_nom, section, ects, ue_quad, ue_tc FROM ue
        WHERE annee_scolaire = ? ORDER BY ue_num`).all(annee)) {
        parSection.set(u.ue_num, u);
      }
    } else if (perim.length) {
      const marks = perim.map(() => '?').join(',');
      for (const u of db.prepare(`
        SELECT ue_num, ue_nom, section, ects, ue_quad, ue_tc FROM ue
        WHERE annee_scolaire = ? AND section IN (${marks}) ORDER BY ue_num`)
        .all(annee, ...perim)) {
        parSection.set(u.ue_num, u);
      }
    }
    const profId = db.prepare('SELECT professeur_id FROM utilisateur WHERE id = ?')
      .get(req.user.id)?.professeur_id || null;
    if (profId) {
      for (const u of db.prepare(`
        SELECT DISTINCT u.ue_num, u.ue_nom, u.section, u.ects, u.ue_quad, u.ue_tc
        FROM ue u JOIN attribution a
          ON a.ue_num = u.ue_num AND a.annee_scolaire = u.annee_scolaire
        WHERE a.professeur_id = ? AND u.annee_scolaire = ?`).all(profId, annee)) {
        parSection.set(u.ue_num, u);
      }
    }
  }
  let ues = [...parSection.values()].sort((a, b) => a.ue_num - b.ue_num);
  if (filtreSection) ues = ues.filter(u => u.section === filtreSection);

  const etats = {};
  for (const d of db.prepare(
    'SELECT * FROM due WHERE annee_scolaire = ?').all(annee)) {
    let contenu = {}; try { contenu = JSON.parse(d.contenu || '{}'); } catch { /* */ }
    etats[d.ue_num] = { ...d, etapes: etapesDUE({ ...d, contenu }) };
  }

  res.json({
    annee, peut_valider: direction,
    sections: [...new Set([...parSection.values()].map(u => u.section).filter(Boolean))].sort(),
    ues: ues.map(u => ({
      ...u,
      statut: etats[u.ue_num]?.statut || 'preparation',
      maj_le: etats[u.ue_num]?.maj_le || null,
      valide_le: etats[u.ue_num]?.valide_le || null,
      etapes: etats[u.ue_num]?.etapes || etapesDUE({ statut: 'preparation', contenu: {} }),
    })),
  });
});

/* LES DUE À VALIDER. Les DUE soumises par leur rédacteur, pas encore validées, de l'année de travail. */
r.get('/a-valider', authRequired, (req, res) => {
  if (!NIVEAU_DIRECTION.includes(req.user.role)) return res.status(403).json({ error: 'Réservé à la direction.' });
  const annee = anneeDeTravail(req);
  const lignes = db.prepare(`SELECT d.*, (SELECT ue_nom FROM ue u WHERE u.ue_num = d.ue_num AND u.annee_scolaire = d.annee_scolaire LIMIT 1) AS ue_nom,
      (SELECT section FROM ue u WHERE u.ue_num = d.ue_num AND u.annee_scolaire = d.annee_scolaire LIMIT 1) AS section
    FROM due d WHERE d.annee_scolaire = ? AND d.soumis_le IS NOT NULL AND d.statut <> 'validee' ORDER BY section, d.ue_num`).all(annee);
  res.json({ annee, dues: lignes.map(d => {
    let contenu = {}; try { contenu = JSON.parse(d.contenu || '{}'); } catch { /* */ }
    return { ue_num: d.ue_num, ue_nom: d.ue_nom, section: d.section, soumis_le: d.soumis_le, soumis_par: d.soumis_par,
      ponderation_fixee_le: d.ponderation_fixee_le, ponderation_fixee_par: d.ponderation_fixee_par, maj_le: d.maj_le, maj_par: d.maj_par,
      etapes: etapesDUE({ ...d, contenu }) };
  }) });
});

// ── Une DUE ──────────────────────────────────────────────────────────────────

r.get('/:ueNum', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  const droits = droitsSurLUE(req.user, ueNum, annee);
  if (!droits.lire) {
    return res.status(403).json({ error: "Cette unité d'enseignement ne figure pas dans vos attributions." });
  }
  const auto = partieAutomatique(ueNum, annee);
  if (!auto) return res.status(404).json({ error: `L'unité ${ueNum} n'existe pas en ${annee}` });

  const d = lireDUE(ueNum, annee);
  /* LE CROISEMENT REMPLIT LES CRITÈRES : toujours à jour — à la lecture aussi, pour les croix posées avant et après un
     changement de mode d'évaluation. Une DUE validée ne bouge plus. */
  if (d.statut !== 'validee' && d.contenu?.croisement) {
    const s = synchroniserGrille(d.contenu, { cours: (auto.cours || []).map(x => x.cours_code), unique: evaluationUnique(ueNum, annee),
      ordreAcquis: (auto.acquis || []).map(a => a.aa_code) });
    if (s.change) {
      d.contenu = { ...d.contenu, grille_criteres: s.grille };
      try { db.prepare('UPDATE due SET contenu = ? WHERE ue_num = ? AND annee_scolaire = ?').run(JSON.stringify(d.contenu), ueNum, annee); }
      catch (e) { console.error('[due] critères du croisement', e.message); }
    }
  }
  // Le tableau de l'an dernier, proposé tant que celui de l'année est vide.
  let grille_precedente = null;
  if (!d.contenu?.grille_criteres) {
    const m = /^(\d{4})-(\d{4})$/.exec(annee);
    if (m) {
      const prec = lireDUE(ueNum, `${+m[1] - 1}-${+m[2] - 1}`);
      if (prec.contenu?.grille_criteres) grille_precedente = { annee: `${+m[1] - 1}-${+m[2] - 1}`, grille: prec.contenu.grille_criteres };
    }
  }
  res.json({
    annee, ...auto, ...d,
    evaluation_unique: evaluationUnique(ueNum, annee),
    finalites_generales_defaut: getParam('due_finalites_generales', FINALITES_GENERALES_DEFAUT),
    cec_defaut: cecDe(auto.ue.section),
    note_supports: getParam('due_note_supports', NOTE_SUPPORTS_DEFAUT),
    points_programme: pointsDesBlocs(d.contenu?.programme_blocs).length ? pointsDesBlocs(d.contenu.programme_blocs)
      : (Array.isArray(d.contenu?.points) && d.contenu.points.length)
      ? d.contenu.points.filter(p => (p.type || 'point') === 'point').map(p => p.texte).filter(Boolean)
      : pointsDuProgramme(String(d.contenu?.programme || auto.dp?.programme || '').replace(/<[^>]+>/g, '\n')),
    grille_precedente,
    bilan_criteres: bilanGrille(d.contenu?.grille_criteres),
    croise: croisementFait(d.contenu),
    redaction: { section: auto.ue.section, mode: modeRedaction(auto.ue.section),
      peut_regler: estCoordinationDe(req.user, ueNum, annee) },
    etapes: etapesDUE(d),
    droits: { ...droits, soumettre: droits.ecrire && d.statut !== 'validee',
      fixer_ponderations: NIVEAU_DIRECTION.includes(req.user?.role) && d.statut !== 'validee',
      ecrire: droits.ecrire && d.statut !== 'validee',
      etape3: !!droits.etape3 && d.statut !== 'validee',
      pourquoi: droits.ecrire && d.statut === 'validee' ? 'La DUE est validée : elle est gelée (la direction peut la rouvrir).' : droits.pourquoi || null,
      regler_mode: peutReglerMode(req.user, ueNum, annee) && (d.statut !== 'validee' || droits.valider) },
  });
});

/* LES CHAPEAUX DES ACQUIS DEPUIS L'ÉTAPE 1. La phrase de l'unité (`ue_acquis_intro`) et le chapeau qui ouvre un groupe d'acquis (`aa.chapeau`)
   existaient — réglés par la direction dans la fiche de l'UE (PUT /api/aa/ue/:n/presentation), et la DUE imprimée les lit déjà.
   Ceux qui rédigent l'unité (droitsSurLUE.ecrire) les écrivent aussi d'ici ; l'ordre et les codes des acquis ne changent pas. */
/* PAS D'IA DANS LUCIE : la route de l'aide au croisement est retirée. */
r.put('/:ueNum/chapeaux-acquis', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  if (!droitsSurLUE(req.user, ueNum, annee).ecrire) return res.status(403).json({ error: 'Les chapeaux s’écrivent par ceux qui rédigent l’unité.' });
  const qui = req.user?.nom || req.user?.email || null;
  const { introduction, chapeaux } = req.body || {};
  const codes = new Set(db.prepare('SELECT aa_code FROM aa WHERE ue_num = ?').all(ueNum).map(a => a.aa_code));
  db.transaction(() => {
    if (typeof introduction === 'string') {
      const t = introduction.trim();
      if (t) db.prepare(`INSERT INTO ue_acquis_intro (ue_num, texte, maj_le, maj_par) VALUES (?,?,datetime('now'),?)
        ON CONFLICT(ue_num) DO UPDATE SET texte = excluded.texte, maj_le = excluded.maj_le, maj_par = excluded.maj_par`).run(ueNum, t.slice(0, 600), qui);
      else db.prepare('DELETE FROM ue_acquis_intro WHERE ue_num = ?').run(ueNum);
    }
    if (chapeaux && typeof chapeaux === 'object') {
      const maj = db.prepare('UPDATE aa SET chapeau = ? WHERE aa_code = ? AND ue_num = ?');
      for (const [code, t] of Object.entries(chapeaux)) if (codes.has(code)) maj.run(String(t ?? '').trim().slice(0, 600) || null, code, ueNum);
    }
  })();
  res.json({ ok: true, introduction: introductionAcquis(ueNum),
    acquis: db.prepare('SELECT aa_code, aa_num, description, chapeau FROM aa WHERE ue_num = ? ORDER BY aa_num, aa_code').all(ueNum) });
});

r.put('/redaction-section', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.body?.ue_num);
  const mode = req.body?.mode;
  if (!['tout', 'etape3'].includes(mode)) return res.status(400).json({ error: 'mode : tout ou etape3' });
  const section = sectionDeLUE(ueNum, annee);
  if (!section) return res.status(404).json({ error: 'Unité inconnue cette année.' });
  if (!estCoordinationDe(req.user, ueNum, annee)) {
    return res.status(403).json({ error: 'Ce réglage appartient à la direction et à la coordination de la section.' });
  }
  const r2 = { ...reglagesRedaction(), [section]: mode };
  db.prepare(`INSERT INTO lucie_config (cle, valeur) VALUES ('due_redaction', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur`)
    .run(JSON.stringify(r2));
  console.log(`[due] rédaction des enseignants en ${section} : ${mode} (${req.user?.email || '?'})`);
  res.json({ ok: true, section, mode });
});

r.put('/:ueNum', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  const droits = droitsSurLUE(req.user, ueNum, annee);
  if (!droits.ecrire && !droits.etape3) {
    return res.status(403).json({ error: "Vous n'êtes pas titulaire d'un cours de cette unité." });
  }
  const actuel = lireDUE(ueNum, annee);
  // ÉTAPE 3 SEULEMENT : l'enseignant ne pose que ses champs ; le reste du contenu enregistré ne bouge pas.
  if (!droits.ecrire && req.body?.contenu && typeof req.body.contenu === 'object') {
    const garde = { ...(actuel.contenu || {}) };
    for (const k of CHAMPS_ETAPE3) if (k in req.body.contenu) garde[k] = req.body.contenu[k];
    req.body.contenu = garde;
  }
  if (actuel.statut === 'validee' && !droits.valider) {
    return res.status(409).json({
      error: 'Cette DUE a été validée par la direction : elle est en lecture seule. '
           + 'Demandez sa réouverture pour la modifier.',
    });
  }

  const contenu = req.body?.contenu;
  if (!contenu || typeof contenu !== 'object') {
    return res.status(400).json({ error: 'contenu requis' });
  }
  // LA MISE EN PAGE SE FILTRE À L'ÉCRITURE (liste fermée, lib/texteCorpus.js) :
  // la base ne garde que du texte sûr, le document peut l'afficher tel quel.
  for (const k of CHAMPS_RICHES) if (typeof contenu[k] === 'string' && estHtml(contenu[k])) contenu[k] = assainirDUE(contenu[k]);
  // Le programme par bloc de cours : une clé par cours (et _intro), chacune filtrée.
  if (contenu.programme_blocs && typeof contenu.programme_blocs === 'object') {
    contenu.programme_blocs = Object.fromEntries(Object.entries(contenu.programme_blocs).slice(0, 60)
      .map(([k, v]) => [String(k).slice(0, 30), assainirDUE(String(v || '').slice(0, 60000))]));
  } else delete contenu.programme_blocs;
  // Le croisement acquis × programme : cours → point → acquis cochés.
  if (contenu.croisement && typeof contenu.croisement === 'object') {
    contenu.croisement = Object.fromEntries(Object.entries(contenu.croisement).slice(0, 60).map(([co, pts]) => [
      String(co).slice(0, 30),
      Object.fromEntries(Object.entries(pts && typeof pts === 'object' ? pts : {}).slice(0, 300)
        .map(([pt, aa]) => [String(pt).slice(0, 2000), (Array.isArray(aa) ? aa : []).map(String).filter(Boolean).slice(0, 60)])
        .filter(([, aa]) => aa.length)),
    ]));
  } else delete contenu.croisement;
  // Les points de l'étape 1 retouchés (modifiés, supprimés, ajoutés) : une liste par cours, dans l'ordre.
  if (contenu.points_croisement && typeof contenu.points_croisement === 'object') {
    contenu.points_croisement = Object.fromEntries(Object.entries(contenu.points_croisement).slice(0, 60)
      .filter(([, l]) => Array.isArray(l))
      .map(([co, l]) => [String(co).slice(0, 30), l.map(t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 2000)).filter(Boolean).slice(0, 300)]));
  } else delete contenu.points_croisement;
  if (Array.isArray(contenu.points)) {
    contenu.points = contenu.points.filter(p => p && typeof p === 'object').slice(0, 300)
      .map(p => ({ type: ['intro', 'chapeau', 'point'].includes(p.type) ? p.type : 'point',
        texte: String(p.texte || '').slice(0, 2000), cours: (Array.isArray(p.cours) ? p.cours : []).map(String).slice(0, 20) }));
  }

  // Les critères suivent le croisement, quelle que soit l'étape qui enregistre.
  if (contenu.croisement) {
    const auto = partieAutomatique(ueNum, annee);
    const s = synchroniserGrille(contenu, { cours: (auto?.cours || []).map(x => x.cours_code), unique: evaluationUnique(ueNum, annee),
      ordreAcquis: (auto?.acquis || []).map(a => a.aa_code) });
    if (s.change) contenu.grille_criteres = s.grille;
  }
  db.prepare(`
    INSERT INTO due (ue_num, annee_scolaire, contenu, statut, maj_le, maj_par)
    VALUES (?,?,?,?,datetime('now'),?)
    ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET
      contenu = excluded.contenu, maj_le = excluded.maj_le, maj_par = excluded.maj_par
  `).run(ueNum, annee, JSON.stringify(contenu), actuel.statut, req.user.nom || req.user.email);

  res.json({ ok: true, ...lireDUE(ueNum, annee) });
});

/* LIRE UNE DUE WORD DE LA SECTION (modèle IIP/HELB) : ne fait que PROPOSER, champ par champ ; l'écran reprend ce qu'on coche
   et enregistre par la porte habituelle (PUT /:ueNum), qui garde les droits et la DUE validée. */
r.post('/:ueNum/importer-word', authRequired, async (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  const droits = droitsSurLUE(req.user, ueNum, annee);
  if (!droits.ecrire) return res.status(403).json({ error: "Vous n'écrivez pas la DUE de cette unité." });
  const b64 = String(req.body?.fichier || '').replace(/^data:[^,]*,/, '');
  if (!b64) return res.status(400).json({ error: 'fichier requis (Word .docx)' });
  const auto = partieAutomatique(ueNum, annee);
  if (!auto) return res.status(404).json({ error: `UE ${ueNum} absente de l'année ${annee}` });
  try {
    const r2 = await lireDUEWord(Buffer.from(b64, 'base64'), { cours: auto.cours, enseignants: [...auto.enseignants, ...(auto.coordinations || [])] });
    const actuel = lireDUE(ueNum, annee).contenu || {};
    const plein = v => v != null && v !== '' && !(typeof v === 'object' && !Object.keys(v).length);
    for (const ch of r2.champs) ch.existe = plein(actuel[ch.cle]);
    res.json(r2);
  } catch (e) {
    res.status(400).json({ error: e.message || 'Le Word ne se lit pas.' });
  }
});

r.put('/:ueNum/mode-evaluation', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  if (!peutReglerMode(req.user, ueNum, annee)) {
    return res.status(403).json({ error: "Le mode d'évaluation se règle par la coordination (de cursus, pédagogique, qualité) ou la direction." });
  }
  const d = lireDUE(ueNum, annee);
  if (d.statut === 'validee' && !NIVEAU_DIRECTION.includes(req.user.role)) {
    return res.status(409).json({ error: 'Cette DUE est validée : demandez sa réouverture à la direction.' });
  }
  const unique = !!req.body?.unique;
  db.exec(`CREATE TABLE IF NOT EXISTS ue_evaluation_unique (
    ue_num INTEGER NOT NULL, annee_scolaire TEXT NOT NULL, actif INTEGER NOT NULL DEFAULT 1,
    maj_le TEXT DEFAULT CURRENT_TIMESTAMP, maj_par TEXT, PRIMARY KEY (ue_num, annee_scolaire))`);
  db.prepare(`INSERT INTO ue_evaluation_unique (ue_num, annee_scolaire, actif, maj_le, maj_par)
    VALUES (?,?,?, datetime('now'), ?)
    ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET actif = excluded.actif, maj_le = excluded.maj_le, maj_par = excluded.maj_par`)
    .run(ueNum, annee, unique ? 1 : 0, req.user?.email || req.user?.nom || null);
  console.log(`[due] UE ${ueNum} ${annee} : évaluation ${unique ? 'globale' : 'par activité'} (${req.user?.email || '?'})`);
  res.json({ ok: true, evaluation_unique: unique });
});

/* L'ÉVALUATION D'UN COURS, RÉGLÉE DEPUIS LA CONCEPTION DE L'UE : les formes de la 1re et de la 2e session entrent dans la DUE, mais SEULEMENT
   là où elle est encore vide (une DUE écrite à la main n'est jamais écrasée) ; une DUE validée ne bouge pas. Remédiation et mode vivent
   dans la grille (PUT /api/grille/cours) ; ici, la remédiation n'est qu'une phrase proposée si le champ est vide. */
r.put('/:ueNum/evaluation-cours', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  const droits = droitsSurLUE(req.user, ueNum, annee);
  if (!droits.ecrire) return res.status(403).json({ error: "Seuls ceux qui rédigent l'unité règlent son évaluation." });
  const cours = String(req.body?.cours_code || '').slice(0, 30);
  if (!cours) return res.status(400).json({ error: 'cours_code requis' });
  const actuel = lireDUE(ueNum, annee);
  if (actuel.statut === 'validee') return res.json({ ok: true, rempli: [], raison: 'DUE validée : rien n’a été changé.' });
  const connues = new Set(EPREUVES.map(([k]) => k));
  const formes = l => Object.fromEntries((Array.isArray(l) ? l : []).map(String).filter(k => connues.has(k)).map(k => [k, true]));
  const contenu = { ...(actuel.contenu || {}) };
  const ev = { ...(contenu.evaluation || {}) };
  const parCours = { ...(ev[cours] || {}) };
  const rempli = [];
  for (const sess of ['s1', 's2']) {
    const vide = !Object.values(parCours[sess] || {}).some(Boolean);
    const voulu = formes(req.body?.[sess]);
    if (vide && Object.keys(voulu).length) { parCours[sess] = voulu; rempli.push(sess); }
  }
  ev[cours] = parCours; contenu.evaluation = ev;
  if (!rempli.length) return res.json({ ok: true, rempli, raison: 'La DUE portait déjà l’évaluation de ce cours : elle n’a pas été changée.' });
  db.prepare(`INSERT INTO due (ue_num, annee_scolaire, contenu, statut, maj_le, maj_par) VALUES (?,?,?,?,datetime('now'),?)
    ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET contenu = excluded.contenu, maj_le = excluded.maj_le, maj_par = excluded.maj_par`)
    .run(ueNum, annee, JSON.stringify(contenu), actuel.statut, req.user.nom || req.user.email);
  res.json({ ok: true, rempli });
});

/* LE DOSSIER PÉDAGOGIQUE SE CORRIGE DEPUIS L'UNITÉ, LA DIRECTION ACCEPTE. La proposition est une demande
   `dossier_pedagogique` (routes/demandes.js) : avant et après, rubrique par rubrique ; la direction la valide (le texte entre au
   référentiel, ue_dp) ou la refuse avec un motif. La direction, elle, corrige directement (PUT /api/ref/ue/:num/dossier). */
const ACTEURS_DP = ['admin', 'directeur', 'directeur_adjoint'];
/** Proposer une correction du dossier (rubriques, noms des cours) : qui peut rédiger l'unité. */
function peutProposerDP(user, ueNum, annee) {
  try { return !!droitsSurLUE(user, ueNum, annee)?.ecrire; } catch { return false; }
}
r.get('/:ueNum/dossier/proposition', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  const direction = ACTEURS_DP.includes(req.user?.role);
  /* QUI PROPOSE : quiconque rédige l'unité — ses enseignants, sa
     coordination, la conseillère qualité (droitsSurLUE) ; la direction corrige directement. */
  const peut = direction ? 'direct' : (peutProposerDP(req.user, ueNum, annee) ? 'proposer' : null);
  let en_attente = [];
  try {
    en_attente = db.prepare(`SELECT id, auteur_id, auteur_nom, cree_le, apres FROM demande_modification
      WHERE type = 'dossier_pedagogique' AND statut = 'en_attente' AND cible_id = ? ORDER BY cree_le DESC`).all(`${ueNum}|${annee}`)
      .map(d => { const a = JSON.parse(d.apres || '{}'); return { id: d.id, auteur_nom: d.auteur_nom, cree_le: d.cree_le, a_moi: d.auteur_id === req.user?.id,
        rubriques: Object.keys(a).filter(k => k !== 'Motif de la correction'), motif: a['Motif de la correction'] || '' }; });
  } catch { /* table absente */ }
  res.json({ peut, en_attente });
});
r.post('/:ueNum/dossier/proposer', authRequired, (req, res) => {
  const annee = req.body?.annee || anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  if (ACTEURS_DP.includes(req.user?.role)) return res.status(400).json({ error: 'La direction corrige directement le dossier (fiche de l’UE).' });
  if (!peutProposerDP(req.user, ueNum, annee)) return res.status(403).json({ error: 'La correction du dossier pédagogique se propose par les enseignants de l’unité ou sa coordination.' });
  const ue = db.prepare('SELECT ue_dp, section, ue_nom FROM ue WHERE ue_num = ? AND annee_scolaire = ?').get(ueNum, annee);
  if (!ue) return res.status(404).json({ error: 'UE introuvable pour cette année.' });
  const recues = req.body?.rubriques;
  if (!recues || typeof recues !== 'object') return res.status(400).json({ error: 'Rubriques attendues.' });
  const motif = String(req.body?.motif || '').trim();
  if (!motif) return res.status(400).json({ error: 'Dites en une phrase ce que corrige la proposition.' });
  const actuelles = rubriquesDuTexte(ue.ue_dp || '');
  const avant = {}, apres = {};
  for (const [k, v] of Object.entries(recues)) {
    if (!/^[\p{L}' ’-]{3,60}$/u.test(k)) continue;
    const t = String(v ?? '').slice(0, 60000).trim();
    if (t !== String(actuelles[k] || '').trim()) { avant[k] = actuelles[k] || ''; apres[k] = t; }
  }
  if (!Object.keys(apres).length) return res.status(400).json({ error: 'Rien n’a changé par rapport au dossier en place.' });
  // Une nouvelle proposition du même auteur remplace la précédente, tant qu'elle n'est pas tranchée.
  db.prepare(`DELETE FROM demande_modification WHERE type = 'dossier_pedagogique' AND statut = 'en_attente' AND cible_id = ? AND auteur_id = ?`)
    .run(`${ueNum}|${annee}`, req.user.id);
  apres['Motif de la correction'] = motif.slice(0, 2000);
  const rep = deposerDemande({ type: 'dossier_pedagogique', operation: 'modifier', cible_id: `${ueNum}|${annee}`, section: ue.section,
    annee_scolaire: annee, libelle: `Dossier pédagogique de l’UE ${ueNum} — ${ue.ue_nom || ''} : ${Object.keys(avant).join(', ')}`,
    avant, apres, user: req.user });
  res.json(rep);
});

/* LE NOM DES COURS (lib/nomsCours.js). { annee, noms: { code: nom }, motif } — la direction écrit au référentiel (année et
   suivantes) ; la coordination de la section (la conseillère qualité comprise) renomme pour l'année et propose à la direction. */
r.post('/:ueNum/cours-noms', authRequired, (req, res) => {
  const annee = req.body?.annee || anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  const direction = ACTEURS_DP.includes(req.user?.role);
  if (!direction && !peutProposerDP(req.user, ueNum, annee)) return res.status(403).json({ error: 'Le nom d’un cours se propose par les enseignants de l’unité ou sa coordination.' });
  const recus = req.body?.noms && typeof req.body.noms === 'object' ? req.body.noms : {};
  const motif = String(req.body?.motif || '').trim();
  const ue = db.prepare('SELECT section, ue_nom FROM ue WHERE ue_num = ? AND annee_scolaire = ?').get(ueNum, annee);
  if (!ue) return res.status(404).json({ error: 'UE introuvable pour cette année.' });
  const lire = db.prepare('SELECT cours_code, cours_nom FROM cours WHERE cours_code = ? AND ue_num = ? AND annee_scolaire = ?');
  const changes = [];
  for (const [code, v] of Object.entries(recus)) {
    const nom = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const c = lire.get(String(code), ueNum, annee);
    if (!c || nom.length < 3 || nom === c.cours_nom) continue;
    changes.push({ code: c.cours_code, avant: c.cours_nom || '', apres: nom });
  }
  if (!changes.length) return res.status(400).json({ error: 'Aucun nom de cours n’a changé.' });
  if (!direction && !motif) return res.status(400).json({ error: 'Dites en une phrase ce que corrige la proposition.' });
  for (const c of changes) {
    appliquerNomCours(c.code, c.apres, annee, { suivantes: direction });
    if (!direction) {
      db.prepare(`DELETE FROM demande_modification WHERE type = 'cours_nom' AND statut = 'en_attente' AND cible_id = ?`).run(`${c.code}|${annee}`);
      deposerDemande({ type: 'cours_nom', operation: 'modifier', cible_id: `${c.code}|${annee}`, section: ue.section, annee_scolaire: annee,
        libelle: `Nom du cours ${c.code} (UE ${ueNum}) : « ${c.avant} » → « ${c.apres} »`,
        avant: { nom: c.avant }, apres: { nom: c.apres, 'Motif de la correction': motif.slice(0, 2000) }, user: req.user });
    }
  }
  res.json({ ok: true, n: changes.length, direct: direction });
});

// SOUMETTRE À LA DIRECTION : le rédacteur — titulaire ou coordination — dit que
// la DUE est rédigée. Elle reste modifiable jusqu'à la validation ; la soumission garde qui et quand.
r.post('/:ueNum/soumettre', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  const droits = droitsSurLUE(req.user, ueNum, annee);
  if (!droits.ecrire) return res.status(403).json({ error: 'Seul un rédacteur de cette unité soumet sa DUE.' });
  const d = lireDUE(ueNum, annee);
  if (d.statut === 'validee') return res.status(409).json({ error: 'Cette DUE est déjà validée.' });
  const retirer = !!req.body?.retirer;
  const qui = req.user.nom || req.user.email;
  db.prepare(`INSERT INTO due (ue_num, annee_scolaire, contenu, statut, soumis_le, soumis_par)
    VALUES (?, ?, '{}', 'preparation', ?, ?)
    ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET soumis_le = excluded.soumis_le, soumis_par = excluded.soumis_par`)
    .run(ueNum, annee, retirer ? null : new Date().toISOString().slice(0, 19).replace('T', ' '), retirer ? null : qui);
  const n = lireDUE(ueNum, annee);
  res.json({ ok: true, ...n, etapes: etapesDUE(n) });
});

/** Les pondérations de l'unité viennent d'être fixées par la direction (routes/acquis.js). */
export function marquerPonderationFixee(ueNum, annee, qui) {
  try {
    db.prepare(`INSERT INTO due (ue_num, annee_scolaire, contenu, statut, ponderation_fixee_le, ponderation_fixee_par)
      VALUES (?, ?, '{}', 'preparation', datetime('now'), ?)
      ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET ponderation_fixee_le = excluded.ponderation_fixee_le,
        ponderation_fixee_par = excluded.ponderation_fixee_par`).run(Number(ueNum), annee, qui);
  } catch (e) { console.error('[due] pondération fixée :', e.message); }
}
// L'état de la DUE, léger — pour l'avertissement de la délibération.
r.get('/:ueNum/etat', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req);
  const d = lireDUE(Number(req.params.ueNum), annee);
  res.json({ annee, statut: d.statut, etapes: etapesDUE(d),
    bloquant_des: String(getParam('due_validee_avant_cloture_des', '') || '').trim() || null });
});

// La direction confirme des pondérations déjà conformes au croisement : l'étape est franchie.
r.post('/:ueNum/ponderations-fixees', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  if (!NIVEAU_DIRECTION.includes(req.user?.role)) return res.status(403).json({ error: 'Les pondérations se fixent par la direction.' });
  if (dueValidee(ueNum, annee)) return res.status(409).json({ error: 'DUE validée : pondérations gelées.' });
  marquerPonderationFixee(ueNum, annee, req.user.nom || req.user.email);
  res.json({ ok: true });
});

/** Une DUE validée gèle ses pondérations. */
export function dueValidee(ueNum, annee) {
  try { return db.prepare('SELECT statut FROM due WHERE ue_num = ? AND annee_scolaire = ?').get(Number(ueNum), annee)?.statut === 'validee'; }
  catch { return false; }
}

/* ROUVRIR TOUTES LES DUE D'UNE SECTION, d'un geste : la direction seule. Les DUE validées des unités nommées repassent en
   préparation — comme « Rouvrir la DUE validée », unité par unité. Rien d'autre ne change : contenu, soumission, pondérations. */
r.post('/rouvrir-lot', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ues = [...new Set((Array.isArray(req.body?.ues) ? req.body.ues : []).map(Number).filter(n => n > 0))];
  if (!ues.length) return res.status(400).json({ error: 'Aucune unité.' });
  const refusees = ues.filter(n => !droitsSurLUE(req.user, n, annee).valider);
  if (refusees.length) return res.status(403).json({ error: 'Seule la direction rouvre une DUE.' });
  const maj = db.prepare(`UPDATE due SET statut = 'preparation', valide_le = NULL, valide_par = NULL
    WHERE ue_num = ? AND annee_scolaire = ? AND statut = 'validee'`);
  let rouvertes = 0;
  db.transaction(() => { for (const n of ues) rouvertes += maj.run(n, annee).changes; })();
  res.json({ ok: true, rouvertes });
});

// La validation fige. La réouverture la défait — les deux sont réservées à la
// direction, et l'une comme l'autre laissent la trace de qui a agi.
r.post('/:ueNum/valider', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  if (!droitsSurLUE(req.user, ueNum, annee).valider) {
    return res.status(403).json({ error: 'Seule la direction valide une DUE.' });
  }
  const rouvrir = !!req.body?.rouvrir;
  const qui = req.user.nom || req.user.email;
  /* ON NE VALIDE PAS CE QUI N'EST PAS FAIT : la DUE soumise par son rédacteur, et les pondérations
     fixées. La validation gèle les deux. */
  if (!rouvrir) {
    const d = lireDUE(ueNum, annee);
    const manque = [!d.soumis_le && 'la DUE n’a pas été soumise par son rédacteur',
      !d.ponderation_fixee_le && 'les pondérations n’ont pas été fixées'].filter(Boolean);
    if (manque.length) return res.status(409).json({ error: `Pas encore : ${manque.join(' ; ')}.` });
  }

  db.prepare(`
    INSERT INTO due (ue_num, annee_scolaire, contenu, statut, valide_le, valide_par)
    VALUES (?,?,'{}',?,?,?)
    ON CONFLICT(ue_num, annee_scolaire) DO UPDATE SET
      statut = excluded.statut, valide_le = excluded.valide_le, valide_par = excluded.valide_par
  `).run(ueNum, annee, rouvrir ? 'preparation' : 'validee',
    rouvrir ? null : new Date().toISOString().slice(0, 10), rouvrir ? null : qui);

  res.json({ ok: true, ...lireDUE(ueNum, annee) });
});

// ── Le document ──────────────────────────────────────────────────────────────

const esc = s => String(s ?? '').replace(/[&<>"]/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const METHODES = [
  ['ex_cathedra', 'Cours ex cathedra'], ['exercices', "Réalisation d'exercices"],
  ['etude_cas', 'Étude de cas'], ['problemes', 'Apprentissage par problèmes'],
  ['classe_inversee', 'Classe inversée'], ['groupe', 'Collaboration en groupe'],
  ['pairs', 'Apprentissage par les pairs'], ['situation', 'Mise en situation'],
  ['pratique', 'Pratique'], ['debats', 'Débats'], ['jeux_roles', 'Jeux de rôles'],
  ['simulation', 'Simulation'], ['hybridation', 'Hybridation'],
];
// Travail individuel et travail de groupe ; « travail » garde sa clé.
// « ORAL DEVANT JURY » (réunion du 12/11 : préciser la présence d'un jury à l'oral).
export const EPREUVES = [['ecrit', 'Écrit'], ['oral', 'Oral'], ['oral_jury', 'Oral devant jury'], ['pratique', 'Pratique'],
  ['travail', 'Travail individuel'], ['travail_groupe', 'Travail de groupe'], ['continue', 'Évaluation continue']];

const NOTE_UE_DEFAUT =
  "Les notes de chaque activité d'apprentissage de l'UE s'additionnent en une moyenne "
  + "pondérée, mais uniquement si chaque activité et chaque acquis atteint 10/20. "
  + "Si une seule note est inférieure à 10/20, l'unité est considérée comme non acquise (NA) "
  + "et ne génère aucune moyenne, sauf décision de délibération du Conseil des études.";

/* LA FEUILLE DUE SE PARAMÈTRE, ELLE NE SE RECOMPILE PLUS. Les trois textes fixes du document vivent dans
 * la table parametre (Configuration → Paramètres, groupe « due ») ; les
 * valeurs ci-dessous ne servent qu'à AMORCER et de repli. */
const FINALITES_GENERALES_DEFAUT =
  "Conformément à l'article 7 du décret de la Communauté française du 16 avril 1991 "
  + "organisant l'enseignement pour adultes, cette unité d'enseignement doit concourir à "
  + "l'épanouissement individuel en promouvant une meilleure insertion professionnelle, "
  + "sociale, culturelle et scolaire, et répondre aux besoins et demandes en formation "
  + "émanant des entreprises, des administrations, de l'enseignement et, d'une manière "
  + "générale, des milieux socio-économiques et culturels.";
/* La phrase sous les supports de cours. */
const NOTE_SUPPORTS_ANCIENNE =
  "L'existence d'un support de cours obligatoire ne dispense pas l'étudiant de la prise "
  + "de notes.";
const NOTE_SUPPORTS_DEFAUT =
  "L'existence d'un support de cours obligatoire ne dispense pas de la prise de note de "
  + "l'étudiant. Toute matière vue aux cours est matière d'évaluation.";

export function seedParametresDUE(dbx) {
  try {
    const ins = dbx.prepare(
      'INSERT OR IGNORE INTO parametre (cle, valeur, label, groupe) VALUES (?,?,?,?)');
    ins.run('due_finalites_generales', FINALITES_GENERALES_DEFAUT,
      'DUE — texte des finalités générales', 'due');
    ins.run('due_note_supports', NOTE_SUPPORTS_DEFAUT,
      'DUE — mention sous les supports de cours', 'due');
    // La nouvelle phrase remplace l'ancienne — jamais un texte qu'on a déjà retouché.
    dbx.prepare("UPDATE parametre SET valeur = ? WHERE cle = 'due_note_supports' AND valeur = ?")
      .run(NOTE_SUPPORTS_DEFAUT, NOTE_SUPPORTS_ANCIENNE);
    ins.run('due_note_evaluation', NOTE_UE_DEFAUT,
      "DUE — règle d'évaluation par défaut (modifiable par UE)", 'due');
    ins.run('due_validee_avant_cloture_des', '',
      "DUE — à partir de cette date (AAAA-MM-JJ), une délibération (2026-2027 et après) ne se clôt que sur une UE dont la DUE est validée ; vide : on avertit seulement", 'due');
  } catch (e) { console.error('[migration] parametres DUE :', e.message); }
}

function bloc(titre, corps) {
  return `<div class="bloc"><div class="bloc-t">${esc(titre)}</div>
    <div class="bloc-c">${corps}</div></div>`;
}
const para = t => String(t || '').split(/\n+/).filter(Boolean)
  .map(l => `<p>${esc(l)}</p>`).join('') || '<p class="vide">à compléter</p>';
/* LE FILTRE DE LA DUE : gras,
   italique, souligné, puces, cadre, ligne, et cinq couleurs — rien d'autre. */
const COULEURS_DUE = ['#19537E', '#05B7E6', '#F9B619', '#3E7D5E', '#D2335C'];
export function assainirDUE(html) {
  return sanitizeHtml(String(html || ''), {
    allowedTags: ['p', 'br', 'hr', 'blockquote', 'strong', 'b', 'em', 'i', 'u', 'span', 'ul', 'li'],
    allowedAttributes: { span: ['style'] },
    allowedStyles: { span: { color: [new RegExp(`^(${COULEURS_DUE.join('|')})$`, 'i'), /^rgb\(\s*(25,\s*83,\s*126|5,\s*183,\s*230|249,\s*182,\s*25|62,\s*125,\s*94|210,\s*51,\s*92)\s*\)$/] } },
    transformTags: { ol: 'ul', h1: 'p', h2: 'p', h3: 'p', h4: 'p' },
  }).trim();
}
// Les champs que la coordination met en page.
const CHAMPS_RICHES = ['finalites_generales', 'finalites', 'programme', 'criteres', 'degre_maitrise', 'note_ue'];
const estHtml = t => /<\/?(p|br|b|strong|i|em|u|ul|ol|li|span|h[1-4]|table|mark|sub|sup|a)\b/i.test(String(t || ''));
/** Un texte riche (HTML filtré) tel quel ; un texte simple, en paragraphes. */
const riche = t => (estHtml(t) ? `<div class="riche">${assainirDUE(t)}</div>` : para(t));

/**
 * LE TABLEAU DES CRITÈRES. Pour chaque acquis, les points du
 * programme qui le composent, et pour chacun : l'indicateur (seuil = 50 %),
 * le signe de non-réussite, un exemple de question — la chaîne du Guide pour
 * l'évaluation par acquis d'apprentissage. Un tableau pour l'unité si elle est
 * évaluée d'une seule épreuve, un par activité sinon. La case de l'acquis
 * couvre les lignes de ses points.
 */
/* L'énoncé d'un acquis, ses sous-points en liste (la règle de ligneAA). */
function aaEnListe(texte) {
  const d = String(texte || '');
  let l = d.split(/\n+/).map(x => x.trim()).filter(Boolean);
  if (l.length === 1 && /:\s*–\s/.test(d)) l = d.split(/\s+–\s+/).map(x => x.trim()).filter(Boolean);
  if (l.length < 2) return esc(d);
  const tete = l.shift().replace(/^[–—-]\s*/, '');
  let html = '', sous = false;
  for (const x0 of l) {
    const x = x0.replace(/^[–—-]\s*/, '');
    html += `<li>${esc(x)}`;
    if (/:$/.test(x) && !sous) { html += '<ul class="serre">'; sous = true; continue; }
    html += '</li>';
  }
  if (sous) html += '</ul></li>';
  return `${esc(tete)}<ul class="serre sous-aa">${html}</ul>`;
}

/* LES POINTS DU PROGRAMME SONT NUMÉROTÉS (1, 2, 3…), dans l'ordre du programme imprimé, sous-points compris ; les critères y renvoient. */
const textePlat = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
const cleePoint = t => textePlat(t).toLowerCase().replace(/[\s;.,:]+$/, '');
function numeroterProgramme(html) {
  // Les points de premier niveau seulement : un sous-point (« d'assister… : observations…, positionnement… ») fait partie de son point.
  const h = String(html || ''); const nums = new Map(); let n = 0;
  const re = /<(\/?)(ul|ol|li)\b[^>]*>/gi;
  const ouverts = []; const insert = []; let m;
  let prof = 0;
  while ((m = re.exec(h))) {
    const fin = m[1] === '/'; const tag = m[2].toLowerCase();
    if (tag === 'ul' || tag === 'ol') { prof += fin ? -1 : 1; continue; }
    if (!fin) { if (prof === 1) ouverts.push({ debut: m.index + m[0].length }); else ouverts.push(null); }
    else {
      const o = ouverts.pop();
      if (!o) continue;
      const t = textePlat(h.slice(o.debut, m.index));
      if (!t) continue;
      n += 1; const k = cleePoint(t);
      if (!nums.has(k)) nums.set(k, n);
      insert.push([o.debut, n]);
    }
  }
  let out = h;
  for (const [pos, k] of insert.sort((a, b) => b[0] - a[0])) out = `${out.slice(0, pos)}<span class="num-pt">${k}</span>${out.slice(pos)}`;
  return { html: out, nums, total: n };
}

function grillesCriteres(auto, c, unique, prog = { nums: new Map(), total: 0 }) {
  const g = c.grille_criteres || {};
  const aaDe = Object.fromEntries((auto.acquis || []).map(a => [a.aa_code, a]));
  // **gras** dans une case : le seul balisage admis, comme sur le modèle de la direction.
  const cellule = t => esc(t || '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  /* LE MODÈLE DU 8 OCTOBRE 2026 : Contexte = chapeau · AA · Critère (l'AA
     contextualisée par le point du programme) · Indicateurs (l'échelle, seuil 50 %,
     composée des degrés de maîtrise du DP) · Signe de non-réussite · Exemples. */
  const tableau = lignes => {
    const ls = (lignes || []).filter(l => l && (l.aa_code || l.point));
    if (!ls.length) return '<p class="vide">à compléter</p>';
    /* UNE COLONNE : l'acquis en bande (ses sous-points en puces), puis le chapeau — « Pour atteindre le seuil de réussite, l'étudiant sera
       capable… » — qui ouvre ses critères, en italique, et les critères dessous. */
    let html = '<table class="doc crit"><tr><th>Critères<div class="def">l’AA contextualisée par le point du programme : l’étudiant est capable concrètement de…</div></th></tr>';
    /* UN CRITÈRE QUI EST LE POINT DU PROGRAMME TEL QUEL NE SE RECOPIE PAS : on renvoie à son numéro (ses numéros en pastilles). Un critère reformulé s'écrit en entier, avec le numéro du point dont il vient. */
    for (let i = 0; i < ls.length;) {
      const aa = ls[i].aa_code; const groupe = [];
      while (i < ls.length && ls[i].aa_code === aa) groupe.push(ls[i++]);
      const a = aaDe[aa] || {};
      // Le chapeau (« Pour atteindre le seuil… ») introduit l'ACQUIS : il est imprimé avec les acquis, pas répété ici.
      html += `<tr class="crit-aa"><td><b>${esc(aa || '')}</b>${a.description ? ` ${aaEnListe(a.description)}` : ''}</td></tr>`;
      const renvois = []; const ecrits = [];
      for (const l of groupe) {
        if (!String(l.point || '').trim()) continue;
        const nSrc = l.src_point ? prog.nums.get(cleePoint(l.src_point)) : null;
        const nPt = prog.nums.get(cleePoint(l.point));
        if (nPt) renvois.push(nPt);
        else ecrits.push({ l, n: nSrc });
      }
      if (renvois.length) {
        const tous = prog.total && new Set(renvois).size === prog.total;
        const pastilles = [...new Set(renvois)].sort((x, y) => x - y).map(k => `<span class="num-pt">${k}</span>`).join('');
        html += `<tr><td class="crit-renvoi"><span class="fleche">→</span> Observé dans les situations du programme ${pastilles}${tous ? ' <span class="tous">(tous)</span>' : ''}</td></tr>`;
      }
      for (const { l, n } of ecrits) html += `<tr><td>${n ? `<span class="num-pt">${n}</span>` : ''}${cellule(l.point)}</td></tr>`;
    }
    return html + '</table>';
  };
  if (unique) {
    if (!(g.__ue__ || []).length) return '';
    return '<div class="crit-t">Épreuve de l’unité — évaluation globale</div>' + tableau(g.__ue__);
  }
  const avec = (auto.cours || []).filter(co => (g[co.cours_code] || []).length);
  return avec.map(co => `<div class="crit-t">${esc(co.cours_code)} — ${esc(co.cours_nom || '')}</div>${tableau(g[co.cours_code])}`).join('');
}

/** La situation : prérequis, suites, et le mini schéma de la section. */
function situationHtml(auto) {
  const S = auto.situation || {};
  const n = auto.ue.ue_num;
  const liste = l => l.map(x => `UE ${x.ue_num}${x.ue_nom ? ` (${esc(x.ue_nom)})` : ''}${x.type === 'interne' ? ' — prérequis interne' : ''}`).join(', ');
  const phrases = [
    S.prerequis?.length ? `<p>L'UE ${n} fait suite à ${liste(S.prerequis)} : ${S.prerequis.length > 1 ? 'elles en sont' : 'elle en est'} le prérequis.</p>`
      : `<p>L'UE ${n} n'a pas de prérequis dans la section.</p>`,
    S.suites?.length ? `<p>L'UE ${n} est prérequise à ${liste(S.suites)}.</p>` : `<p>L'UE ${n} n'est prérequise à aucune autre unité.</p>`,
  ].join('');
  return phrases + (S.schema ? `<div class="schema-due">${S.schema}</div>
    <p class="fin">En bleu plein, cette unité ; cerclées de bleu, ses prérequis et ses suites ; en bleu, les flèches qui la touchent ; pastille marine : unité déterminante.</p>` : '');
}

/** LE PROGRAMME, POINT PAR POINT, AVEC LES CODES DE COURS. */
function programmeHtml(c, texte, auto) {
  // UN BLOC PAR COURS : l'introduction, puis chaque cours
  // sous son intitulé, mis en page comme à l'écran.
  const B = c.programme_blocs;
  const plein = h => String(h || '').replace(/<[^>]+>/g, '').trim();
  /* LES CHAPEAUX DU PROGRAMME : posés à l'étape 1 (`contenu.chapeaux`) — l'introduction commune, une phrase au-dessus
     d'un cours, une phrase avant un point. Un chapeau de point s'insère avant le point qu'il introduit ; s'il ne le trouve plus
     (point reformulé), il se pose en tête du cours plutôt que de disparaître. */
  const CH = c.chapeaux && typeof c.chapeaux === 'object' ? c.chapeaux : {};
  const chap = t => (String(t || '').trim() ? `<p class="chapeau">${esc(String(t).trim()).replace(/\n/g, '<br>')}</p>` : '');
  const avecChapeauxDePoints = (html, code) => {
    let h = String(html || ''); let perdus = '';
    for (const [pt, t] of Object.entries(CH.points?.[code] || {})) {
      if (!String(t || '').trim()) continue;
      const cle = esc(String(pt).slice(0, 60)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = new RegExp(cle).exec(h);
      const li = m ? h.lastIndexOf('<li', m.index) : -1;
      if (li < 0) { perdus += chap(t); continue; }
      h = `${h.slice(0, li)}</ul>${chap(t)}<ul class="serre">${h.slice(li)}`;
    }
    return perdus + h.replace(/<ul class="serre"><\/ul>/g, '').replace(/<ul[^>]*>\s*<\/ul>/g, '');
  };
  const introProg = CH.intro != null && String(CH.intro).trim() ? chap(CH.intro) : null;
  if (B && typeof B === 'object' && Object.values(B).some(plein)) {
    return (introProg ?? (plein(B._intro) ? riche(B._intro) : ''))
      + (auto.cours || []).filter(x => plein(B[x.cours_code]))
        .map(x => `<div class="sous-t">${esc(`${x.cours_code} — ${x.cours_nom || ''}`)}</div>${chap(CH.cours?.[x.cours_code])}${avecChapeauxDePoints(riche(B[x.cours_code]), x.cours_code)}`).join('');
  }
  const pts = (Array.isArray(c.points) ? c.points : []).filter(p => String(p.texte || '').trim());
  if (!pts.length) return riche(texte);
  // RANGÉ PAR ACTIVITÉ, comme à l'écran : l'introduction, puis chaque cours avec ses
  // chapeaux (contexte, en italique) et ses points ; un point vu aussi ailleurs le dit.
  const premier = p => (p.cours || [])[0] || '';
  const groupes = [...(auto.cours || []).map(x => ({ cle: x.cours_code, titre: `${x.cours_code} — ${x.cours_nom || ''}` })), { cle: '', titre: '' }];
  const intro = pts.filter(p => p.type === 'intro').map(p => `<p class="intro-prog">${esc(p.texte)}</p>`).join('');
  const corps = groupes.map(g => {
    const items = pts.filter(p => p.type !== 'intro' && (g.cle ? premier(p) === g.cle : !(auto.cours || []).some(x => x.cours_code === premier(p))));
    if (!items.length) return '';
    let html = (g.titre ? `<div class="sous-t">${esc(g.titre)}</div>` : '') + chap(CH.cours?.[g.cle]);
    let liste = [];
    const vider = () => { if (liste.length) { html += `<ul class="serre">${liste.join('')}</ul>`; liste = []; } };
    for (const p of items) {
      if (p.type === 'chapeau') { vider(); html += `<p class="chapeau">${esc(p.texte)}</p>`; }
      else if (String(CH.points?.[g.cle]?.[p.texte] || '').trim()) { vider(); html += chap(CH.points[g.cle][p.texte]); liste.push(`<li>${esc(p.texte)}</li>`); }
      else liste.push(`<li>${esc(p.texte)}${(p.cours || []).slice(1).map(k => ` <span class="puce">${esc(k)}</span>`).join('')}</li>`);
    }
    vider();
    return html;
  }).join('');
  return `${texte && estHtml(texte) ? riche(texte) : ''}${introProg ?? intro}${corps}`;
}

export function pieceDUE(ueNum, annee) {
  const auto = partieAutomatique(ueNum, annee);
  if (!auto) return null;
  const { contenu, statut, valide_le } = lireDUE(ueNum, annee);
  const u = auto.ue;
  const c = contenu || {};

  // Le responsable est enregistré par son identifiant : le document doit donc
  // le renommer. Un ancien texte libre est conservé tel quel.
  // Ce que l'enseignant n'a pas encore rédigé est repris du dossier
  // pédagogique : c'est le texte officiel, et une DUE qui l'affiche vaut
  // mieux qu'une DUE vide. Dès qu'il écrit, c'est son texte qui vaut.
  const dp = auto.dp || {};
  const rediges = {
    finalites_generales: c.finalites_generales || dp.finalites_generales,
    finalites:      c.finalites      || dp.finalites,
    programme:      c.programme      || dp.programme,
    degre_maitrise: c.degre_maitrise || dp.degre_maitrise,
    criteres:       c.criteres,
  };
  const prog = numeroterProgramme(programmeHtml(c, rediges.programme, auto));

  const idResp = c.responsable ?? auto.responsable_propose;
  const resp = [...auto.enseignants, ...(auto.coordinations || [])].find(e => String(e.id) === String(idResp));
  const nomResp = resp ? `${resp.prenom} ${resp.nom}`
    : (typeof c.responsable === 'string' && !/^\d+$/.test(c.responsable) ? c.responsable : null);

  const ident = [
    ['Section', u.section],
    ["Bloc d'études", c.bloc ? `Bloc ${c.bloc}` : null],
    // Le niveau ET le quadrimestre.
    ['Situation dans la formation', [u.niv, u.quadrimestre].filter(Boolean).join(' · ') || null],
    ['Unité prérequise', u.prerequise || 'Aucune'],
    ['Tronc commun', u.tc ? 'Oui' : null],
    ['Volume horaire / an', u.periodes ? `${u.periodes} périodes — soit ${u.heures} h` : null],
    ['Crédits ECTS', u.ects],
    ["Langue d'enseignement", c.langue_ens || 'Français'],
    ["Langue d'évaluation", c.langue_eval || 'Français'],
    ['Niveau du cadre européen des certifications', c.niveau_cec || cecDe(u.section)],
    ["Responsable de l'unité", nomResp],
    // Rien à dire quand il n'y en a pas.
    ['Co-diplomation HELB', c.codiplomation ? 'Oui' : null],
  ].filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `<div class="id-c"><div class="id-l">${esc(k)}</div><div class="id-v">${esc(v)}</div></div>`).join('');

  const titulaires = auto.enseignants.length
    ? auto.enseignants.map(e =>
      `<li>${esc(e.prenom)} ${esc(e.nom)}${e.cours ? ` — ${esc(e.cours)}` : ''}</li>`).join('')
    : '<li class="vide">aucune attribution encodée pour cette unité</li>';

  const listeCours = auto.cours.length ? auto.cours.map(x => `
    <tr><td>${esc(x.cours_code)}</td><td>${esc(x.cours_nom)}</td>
        <td class="n">${x.cours_per ?? ''}</td><td class="n">${x.heures ?? ''}</td>
        <td>${esc((x.acquis || []).join(', '))}</td></tr>`).join('')
    : '<tr><td colspan="5" class="vide">aucun cours rattaché</td></tr>';

  /* LES SOUS-POINTS D'UN ACQUIS EN LISTE À PUCES : ils vivent dans sa description, une ligne « – … » chacun (à défaut de
     retours à la ligne, coupés aux « – »). Un sous-point qui finit par « : » ouvre un second niveau. */
  const ligneAA = a => {
    const d = String(a.description || 'libellé à encoder dans le référentiel');
    let l = d.split(/\n+/).map(x => x.trim()).filter(Boolean);
    if (l.length === 1 && /:\s*–\s/.test(d)) l = d.split(/\s+–\s+/).map(x => x.trim()).filter(Boolean);
    const tete = l.shift().replace(/^[–—-]\s*/, '');
    if (!l.length) return `<li><b>${esc(a.aa_code)}</b> — ${esc(tete)}</li>`;
    let html = '', sous = false;
    for (const x0 of l) {
      const x = x0.replace(/^[–—-]\s*/, '');
      html += `<li>${esc(x)}`;
      if (/:$/.test(x)) { html += '<ul class="serre">'; sous = true; continue; }
      html += '</li>';
    }
    if (sous) html += '</ul></li>';
    return `<li><b>${esc(a.aa_code)}</b> — ${esc(tete)}<ul class="serre sous-aa">${html}</ul></li>`;
  };
  // LES CHAPEAUX DU DOSSIER, quand il y en a : chacun ouvre sa liste.
  // TROIS NIVEAUX, COMME LE DOSSIER : la phrase de l'unité une fois, puis
  // chaque groupe sous son chapeau (routes/aa.js, introductionAcquis).
  // Un chapeau qui redit la phrase de l'unité (« Pour atteindre le seuil de réussite… ») ne la répète pas.
  const debutIntro = String(auto.introduction_acquis || '').toLowerCase().replace(/[’']/g, "'").slice(0, 35);
  const chapeauSansIntro = ch => String(ch || '').split(/\n/).filter(x => !(debutIntro && x.toLowerCase().replace(/[’']/g, "'").trim().startsWith(debutIntro))).join('\n').trim();
  const groupesAA = [];
  for (const a of auto.acquis) {
    if (a.chapeau || !groupesAA.length) groupesAA.push({ chapeau: a.chapeau || null, aa: [] });
    groupesAA[groupesAA.length - 1].aa.push(a);
  }
  const blocAA = auto.acquis.length
    ? `<p>${esc(auto.introduction_acquis)}</p>` + groupesAA.map(g => `${chapeauSansIntro(g.chapeau)
        ? `<p class="chapeau">${esc(chapeauSansIntro(g.chapeau)).replace(/\n/g, '<br>')}</p>` : ''}
      <ul class="serre">${g.aa.map(ligneAA).join('')}</ul>`).join('')
    : `<p>${esc(auto.introduction_acquis)}</p><ul class="serre">
      <li class="vide">aucun acquis encodé pour cette unité</li></ul>`;

  const methodes = METHODES
    .filter(([k]) => c.methodes?.[k])
    .map(([, l]) => `<span class="puce">${esc(l)}</span>`).join(' ')
    + (c.methode_autre ? ` <span class="puce">${esc(c.methode_autre)}</span>` : '');

  const supports = auto.cours.map(x => {
    const s = c.supports?.[x.cours_code] || {};
    return `<tr><td><b>${esc(x.cours_code)}</b> — ${esc(x.cours_nom)}</td><td>${esc(s.type || '')}</td>
      <td class="n">${s.obligatoire ? 'Obligatoire' : '—'}</td></tr>`;
  }).join('');

  /* DES CASES COCHÉES, PAS UN TABLEAU : par session, une
     ligne par activité, ses six modes d'évaluation en cases ☑ / ☐. */
  const evaluation = ['s1', 's2'].map(sess => `
    <div class="sous-t">${sess === 's1' ? 'Première session' : 'Seconde session'}</div>
    ${auto.cours.map(x => {
    const e = c.evaluation?.[x.cours_code]?.[sess] || {};
    return `<div class="eval-l"><span class="eval-c"><b>${esc(x.cours_code)}</b> — ${esc(x.cours_nom)}</span><span class="eval-cases">${EPREUVES
      .map(([k, l]) => `<span class="case${e[k] ? ' on' : ''}"><i class="boite"></i>${esc(l)}</span>`).join('')}</span></div>`;
  }).join('')}`).join('');

  const corps = `
  <div class="attestation">
    <div class="ident"><span class="etat ${statut === 'validee' ? 'ok' : 'brouillon'}">${statut === 'validee'
    ? 'Validée' : 'En préparation — non validée'}</span>${ident}</div>

    ${bloc("Titulaires des activités d'apprentissage", `<ul class="serre">${titulaires}</ul>`)}

    ${bloc("Situation dans la section", situationHtml(auto))}

    ${bloc('Finalités générales',
      rediges.finalites_generales ? riche(rediges.finalites_generales)
        : para(getParam('due_finalites_generales', FINALITES_GENERALES_DEFAUT)))}

    ${bloc('Finalités particulières', riche(rediges.finalites))}

    ${bloc("Acquis d'apprentissage", blocAA)}

    ${bloc("Activités d'apprentissage de l'unité", `<table class="doc">
      <tr><th>Code</th><th>Intitulé</th><th class="n">Périodes</th><th class="n">Heures</th>
          <th>Acquis évalués</th></tr>${listeCours}</table>`)}

    ${bloc('Programme', prog.html)}

    ${bloc("Méthodes d'apprentissage", (methodes || '<p class="vide">à compléter</p>')
      + (rediges.criteres ? `<div class="sous-t">Contrat pédagogique</div>${riche(rediges.criteres)}` : ''))}

    ${bloc('Supports de cours', `<table class="doc">
      <tr><th>Activité</th><th>Type de support</th><th class="n">Statut</th></tr>${supports}</table>
      <p class="fin">${esc(getParam('due_note_supports', NOTE_SUPPORTS_DEFAUT))}</p>`)}

    ${bloc("Modalités d'évaluation", `${evaluation}
      <div class="fin">${c.note_ue ? riche(c.note_ue) : esc(getParam('due_note_evaluation', NOTE_UE_DEFAUT))}</div>`)}

    ${croisementFait(c) ? bloc("Critères d'évaluation", grillesCriteres(auto, c, evaluationUnique(ueNum, annee), prog) || '<p class="vide">à compléter</p>') : ''}

    ${bloc('Degré de maîtrise', riche(rediges.degre_maitrise))}
  </div>`;

  // LA FEUILLE DANS LE <head>, PAS APRÈS </html> : ajoutée à la fin, elle
  // cassait le saut de page (catalogue des erreurs, CLAUDE.md). Elle vient
  // après celle de l'enveloppe, donc ses règles l'emportent toujours.
  /* L'ENVELOPPE COMMUNE : en-tête de la Fédération, identité de
     l'établissement, cadre de titre, pied sur chaque feuille — lib/document.js. */
  return { corps, u };
}

export const STYLES_DUE = () => STYLE_DUE.replace(/<\/?style>/g, '');

export function documentDUE(ueNum, annee) {
  const p = pieceDUE(ueNum, annee);
  if (!p) return null;
  const { corps, u } = p;
  return envelopperDocument({
    html: corps, titre: `DUE ${ueNum} — ${annee}`,
    styles: STYLES_DUE(),
    entete: { titre: "Description d'unité d'enseignement", sous: `UE ${u.ue_num} — ${u.ue_nom}`, ligne: `${u.section || ''} · ${annee}` },
  });
}

// Le gabarit commun porte l'en-tête, les filets dorés et le pied ; la DUE y
// ajoute ses propres blocs. La feuille est concaténée après coup pour que ces
// règles l'emportent sur celles de l'enveloppe.
const STYLE_DUE = `<style>
  /* UNE MISE EN PAGE D'AUJOURD'HUI : la
     hiérarchie par la graisse et par l'air — titres marine soulignés d'un filet or,
     plus de bandeaux pleins ni de cadres autour des blocs, tableaux légers. */
  /* LE TEXTE JUSTIFIÉ, avec coupure des mots : paragraphes, listes, cellules des critères. */
  .attestation p, .attestation li, .attestation .riche, .attestation table.doc.crit td { text-align: justify; hyphens: auto; -webkit-hyphens: auto; }
  /* DEUX TAILLES DE TEXTE, ET PAS UNE DE PLUS : 10 pt pour tout le texte, 11 pt pour les titres de bloc (le titre de l'UE
     à part). Un texte collé depuis Word ou l'éditeur garde sinon ses propres tailles. */
  .attestation .riche, .attestation .riche *, .attestation .bloc-c, .attestation .bloc-c *:not(.bloc-t):not(.titre-ue) { font-size: 10pt !important; }
  .attestation .riche h1, .attestation .riche h2, .attestation .riche h3, .attestation .riche h4 { font-size: 11pt !important; }
  .tete-due { margin: 0 0 4mm; }
  .tete-due .nature { font-size: 10pt; letter-spacing: .08em; text-transform: uppercase; color: #7a8699; }
  .titre-ue { font-size: 16pt; font-weight: 700; color:#16406A; margin: 1.5mm 0 1.5mm; line-height: 1.2; }
  .titre-ue .num { color: #19537E; margin-right: 1.5mm; }
  .reperes { font-size: 10pt; color: #334155; display: flex; flex-wrap: wrap; align-items: center; gap: 1.5mm; }
  .reperes .pt { color: #0A8FBF; }
  /* L'ÉTAT, une mention discrète en haut à droite du bloc d'identification : un point de couleur et des mots gris. */
  .etat { position: absolute; top: 3mm; right: 6mm; font-size: 10pt; color: #64748B; font-style: italic; }
  .etat::before { content: ""; display: inline-block; width: 2.2mm; height: 2.2mm; border-radius: 50%; margin-right: 1.5mm; vertical-align: 0.2mm; }
  .etat.ok::before { background: #3E7D5E; }
  .etat.brouillon::before { background: #E39A3F; }
  /* LA MISE EN PAGE CAMPUS : l'identification de l'unité dans un bloc gris clair à équerre marine, comme la bande du
     contrat de travail ; les titres de bloc soulignés d'un filet gris qu'ouvre un trait bleu. */
  .ident { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm 6mm; margin: 0 0 6mm;
           background: #F4F6F9; padding: 5.5mm 6mm 5mm; break-inside: avoid; }
  /* UNE SEULE CASE : le bloc du titre (en-tête commun) et l'identification se suivent sans blanc, dans le même gris ; l'équerre
     reste celle du titre. */
  html .doc-entete { margin-bottom: 0 !important; }
  html .doc-entete .doc-cadre { padding-bottom: 3mm; }
  .ident { padding-top: 7mm; }
  .id-l { font-size: 10pt; color: #64748B; }
  .id-v { font-size: 10pt; color: #16406A; font-weight: 700; }
  .bloc { margin: 0 0 5mm; break-inside: avoid; }
  .bloc-t { position: relative; color:#16406A; font-size:11pt; font-weight:700; padding: 0 0 1.2mm; margin-bottom: 2mm;
            border-bottom: 0.3mm solid #E2E8F0; }
  .bloc-t::after { content: ""; position: absolute; left: 0; bottom: -0.3mm; width: 18mm; border-bottom: 0.6mm solid #0A8FBF; }
  .attestation li::marker { color: #0A8FBF; }
  .bloc-c { font-size:10pt; line-height: 1.45; color: #1f2937; }
  .bloc-c p { margin: 0 0 1.5mm; }
  .attestation table.doc { border-collapse: collapse; width: 100%; font-size: 10pt; }
  .attestation table.doc td { font-size: 10pt; }
  .attestation table.doc th { background: #F4F6F9; color: #16406A; font-weight: 600; text-transform: none; font-size: 10pt;
            border: 0; border-bottom: 0.3mm solid #C9D3E1; padding: 1.5mm 2mm; text-align: left; }
  .attestation table.doc td { border: 0; border-bottom: 0.2mm solid #E4E8EF; padding: 1.5mm 2mm; background: #fff; }
  .serre { margin:0; padding-left:5mm; }
  .chapeau { font-style: italic; margin: 1.5mm 0 0.8mm; }
  .serre li { margin-bottom:0.8mm; }
  .attestation table.doc.crit tr.crit-aa td { background: #F4F6F9; break-after: avoid; }
  .crit .crit-ch { font-style: italic; color: #475569; margin-bottom: 1mm; }
  .num-pt { display: inline-block; min-width: 4.2mm; margin-right: 1.5mm; padding: 0 0.8mm; border-radius: 1mm; background: #EEF2F7; color: #16406A; font-weight: 700; font-size: 10pt; text-align: center; }
  /* UN POINT NUMÉROTÉ : le numéro remplace la puce, sur la ligne du texte. */
  li:has(> .num-pt) { list-style: none; position: relative; padding-left: 7mm; margin-left: -4mm; }
  li > .num-pt { position: absolute; left: 0; top: 0.3mm; margin: 0; }
  li:has(> .num-pt) > p:first-of-type { margin-top: 0; }
  .crit-renvoi { font-weight: 600; color: #16406A; }
  .crit-renvoi .fleche { color: #05B7E6; font-weight: 700; margin-right: 1mm; }
  .crit-renvoi .num-pt { margin: 0 0.8mm 0 0; }
  .crit-renvoi .tous { font-weight: 400; color: #64748B; }
  .sous-aa { margin-top: 0.8mm; list-style: '– '; }
  .sous-aa .serre { list-style: '· '; }
  .puce { display:inline-block; border:0.25mm solid #C9A227; border-radius:2mm;
          padding:0.5mm 2mm; margin:0.5mm 0.5mm 0 0; font-size:10pt; }
  .vide { color:#9aa3b2; font-style:italic; }
  .fin { font-size:10pt; color:#4b5563; margin-top:1.5mm; }
  tr.sess td { background:#f1f4f9; font-weight:700; font-size:10pt; }
  .crit-t { font-weight:700; color:#1B2B4B; font-size:10pt; margin: 2.5mm 0 1mm; }
  table.doc.crit td, table.doc.crit th { vertical-align: top; font-size: 10pt; }
  table.doc.crit tr { break-inside: avoid; }
  table.doc.crit th .def { font-weight: 400; font-style: italic; font-size: 10pt; color: #4b5563; margin-top: 0.5mm; }
  .riche p { margin: 0 0 1.5mm; } .riche ul, .riche ol { margin: 0 0 1.5mm; padding-left: 5mm; list-style: disc; } .riche ul ul { margin: 0.5mm 0; list-style: circle; } .riche ul ul ul { list-style: square; }
  .riche blockquote { border: 0.25mm solid #C9D3E1; border-radius: 1.5mm; padding: 1.5mm 2.5mm; margin: 1.5mm 0; }
  .riche hr { border: 0; border-top: 0.3mm solid #E2E8F0; margin: 2mm 0; }
  /* PAS DE TABLEAU DANS UN TABLEAU : un bloc qui porte un
     tableau perd son propre cadre ; le tableau s'aligne sous le titre. */

  .riche table { border-collapse: collapse; width: 100%; } .riche td, .riche th { border: 0.25mm solid #d8dde6; padding: 1mm 1.5mm; }
  .eval-l { display: block; padding: 1.2mm 0; border-bottom: 0.2mm solid #eef1f5; break-inside: avoid; }
  .eval-c { display: block; font-size: 10pt; margin-bottom: 0.8mm; }
  .eval-cases { display: flex; flex-wrap: wrap; gap: 1mm 4mm; padding-top: 0.6mm; }
  .case { font-size: 10pt; color: #94a3b8; white-space: nowrap; display: inline-flex; align-items: center; gap: 1.2mm; }
  .case.on { color: #1B2B4B; font-weight: 700; }
  /* LA CASE SE DESSINE, ELLE NE S'ÉCRIT PAS : deux glyphes (☐, ■) n'ont jamais la même taille ; un carré de 2,6 mm, vide ou plein. */
  .boite { display: inline-block; width: 3.4mm; height: 3.4mm; border: 0.25mm solid currentColor; box-sizing: border-box; flex: none; }
  .case.on .boite { background: #1B2B4B; border-color: #1B2B4B; }
  .intro-prog { font-style: italic; color: #4b5563; margin: 0 0 1mm; }
  .sous-t { font-weight: 700; color:#1B2B4B; font-size: 10pt; margin: 2.5mm 0 1mm; }
  .schema-due { margin: 2mm 0 0; } .schema-due svg { max-width: 90mm; height: auto; }
</style>`;

r.get('/:ueNum/document', authRequired, (req, res) => {
  const annee = anneeDeTravail(req);
  const ueNum = Number(req.params.ueNum);
  if (!droitsSurLUE(req.user, ueNum, annee).lire) {
    return res.status(403).json({ error: "Cette unité ne figure pas dans vos attributions." });
  }
  const html = documentDUE(ueNum, annee);
  if (!html) return res.status(404).json({ error: `L'unité ${ueNum} n'existe pas en ${annee}` });
  res.json({ html });
});

export default r;
