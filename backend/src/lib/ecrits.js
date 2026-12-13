// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) MES ÉCRITS — les courriers, notes, circulaires et procédures que le personnel administratif rédige lui-même dans
   Lucie (Documentation → Mes écrits). Un écrit est un brouillon qu'on reprend ; chaque fois qu'il SORT (PDF, Word, envoi,
   publication), la sortie se garde en ajout seul (`ecrit_sortie`) avec le texte tel qu'il est parti. La mise en page est
   celle de Campus (bandeau pâle à équerre, logo de l'établissement), dans l'enveloppe commune : pied officiel, « produit par ». */
import db from '../db/index.js';
import { parse } from 'node-html-parser';
import { STYLES_CAMPUS } from './correctionsTextes.js';
import { envelopperDocument } from './document.js';
import { logoCourant, signatureCourante, cachetCourant } from './identite.js';
import { identiteEtablissement } from '../routes/config.js';
import { MENTION_IA } from './mentionIa.js';
import { createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { nomPropreDepuisChaine } from './nom.js';

export const MODELES = {
  courrier: { libelle: 'Courrier', champs: ['destinataire', 'lieu', 'date', 'reference', 'objet', 'appel', 'salutation', 'signataire', 'qualite'] },
  note: { libelle: 'Note', champs: ['destinataire', 'de', 'date', 'reference', 'objet'] },
  circulaire: { libelle: 'Circulaire', champs: ['numero', 'public', 'date', 'reference', 'objet'] },
  procedure: { libelle: 'Procédure', champs: ['public', 'date', 'reference', 'objet'] },
};
const SORTIES = ['pdf', 'docx', 'envoi', 'publie', 'imprime'];

export function migrerEcrits(dbx = db) {
  dbx.exec(`CREATE TABLE IF NOT EXISTS ecrit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      modele TEXT NOT NULL,
      titre TEXT NOT NULL DEFAULT '',
      champs TEXT NOT NULL DEFAULT '{}',
      contenu TEXT NOT NULL DEFAULT '',
      auteur_id INTEGER,
      auteur_nom TEXT,
      statut TEXT NOT NULL DEFAULT 'brouillon',
      corpus_cle TEXT,
      cree_le TEXT DEFAULT (datetime('now')),
      modifie_le TEXT DEFAULT (datetime('now')),
      retire_le TEXT)`);
  dbx.exec(`CREATE TABLE IF NOT EXISTS ecrit_sortie (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ecrit_id INTEGER NOT NULL,
      sortie TEXT NOT NULL,
      reference TEXT,
      html TEXT,
      par_id INTEGER,
      par_nom TEXT,
      le TEXT DEFAULT (datetime('now')))`);
  /* LA VALIDATION DU DIRECTEUR : qui, quand, et l'empreinte du texte validé. Un mot changé après, et la validation tombe. */
  for (const c of ['valide_par_id INTEGER', 'valide_par_nom TEXT', 'valide_le TEXT', 'valide_empreinte TEXT']) {
    try { dbx.exec(`ALTER TABLE ecrit ADD COLUMN ${c}`); } catch { /* déjà là */ }
  }
  /* LA SIGNATURE DE CHAQUE SIGNATAIRE (directeur, direction adjointe) : importée ou tracée à la main dans « Mon compte ». */
  dbx.exec(`CREATE TABLE IF NOT EXISTS utilisateur_signature (
      utilisateur_id INTEGER PRIMARY KEY,
      image TEXT NOT NULL,
      source TEXT,
      qualite TEXT,
      modifie_le TEXT DEFAULT (datetime('now')))`);
  /* La trace d'une sortie ne se modifie ni ne s'efface : c'est ce qui est parti. */
  dbx.exec(`CREATE TRIGGER IF NOT EXISTS ecrit_sortie_fige_maj BEFORE UPDATE ON ecrit_sortie
      BEGIN SELECT RAISE(ABORT, 'Une sortie d''écrit ne se modifie pas.'); END`);
  dbx.exec(`CREATE TRIGGER IF NOT EXISTS ecrit_sortie_fige_sup BEFORE DELETE ON ecrit_sortie
      BEGIN SELECT RAISE(ABORT, 'Une sortie d''écrit ne s''efface pas.'); END`);
}

/* QUI RÉDIGE : le personnel administratif, et lui seul pour l'instant (pas les coordinations). La direction voit tous les
   écrits ; les autres, les leurs. */
export const ROLES_ECRITS = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur', 'conseiller_qualite'];
export const DIRECTION = ['admin', 'directeur', 'directeur_adjoint'];
export const peutEcrire = u => ROLES_ECRITS.includes(u?.role);
export const estDirection = u => DIRECTION.includes(u?.role);

/* ── QUI SIGNE ───────────────────────────────────────────────────────────────────────────────────────────────────
   « Le courrier ne porte jamais ma signature ou mon nom, sauf si je l'ai validé ou écrit moi. Sinon, c'est : le service
   administratif. » Deux signataires : le directeur — le compte de direction dont le nom est celui du directeur de
   l'établissement (Configuration → Identité) — et la direction adjointe (« Directeur adjoint »). Chacun signe ce qu'il a
   écrit ou validé, avec SA signature (Mon compte). Les autres écrits : « Le service administratif ». */
export const SERVICE_ADMINISTRATIF = 'Le service administratif';

/* LE TYPE DE COURRIER dit qui l'envoie. Un courrier « direction » engage la direction : il ne sort (PDF, Word, envoi,
   publication) qu'écrit ou validé par le directeur ou la direction adjointe. Les autres sont la gestion courante du service
   administratif — qui reste libre d'écrire à une administration ou de répondre à une demande courante. */
export const TYPES_COURRIER = {
  convocation:          { libelle: 'Convocation', emetteur: 'direction', aide: 'Audition, entretien, procédure disciplinaire.' },
  reponse_officielle:   { libelle: 'Réponse officielle', emetteur: 'direction', aide: 'À une plainte, un recours, une demande formelle.' },
  decision:             { libelle: 'Décision', emetteur: 'direction', aide: 'Octroi, refus, sanction, exclusion.' },
  autorites_direction:  { libelle: 'Courrier aux autorités engageant la direction', emetteur: 'direction', aide: 'FWB, FeLSI, HELB, partenaires, CA — quand la direction s’engage.' },
  information:          { libelle: 'Information', emetteur: 'service', aide: 'Communiquer une information pratique.' },
  reponse_courante:     { libelle: 'Réponse courante', emetteur: 'service', aide: 'Renseignement, suite à une demande ordinaire.' },
  demande_pieces:       { libelle: 'Demande de pièces ou relance', emetteur: 'service', aide: 'Documents manquants, rappel d’échéance.' },
  accuse_reception:     { libelle: 'Accusé de réception', emetteur: 'service', aide: 'Confirmer qu’une demande ou un dossier est arrivé.' },
  transmission:         { libelle: 'Transmission de documents', emetteur: 'service', aide: 'Attestation, copie, pièce demandée.' },
  administration:       { libelle: 'Échange courant avec une administration', emetteur: 'service', aide: 'FWB, FeLSI, HELB… pour la gestion courante.' },
};
/** Ce qui empêche un écrit de sortir, ou null. */
export function blocageSortie(e, eff) {
  if (e.modele !== 'courrier') return null;
  const c = typeof e.champs === 'string' ? JSON.parse(e.champs || '{}') : (e.champs || {});
  const t = TYPES_COURRIER[c.type_courrier];
  if (!t) return { code: 'type', message: 'Indiquez le type de courrier (« Pour qui, de qui, quoi ») : il dit si le courrier part du service administratif ou de la direction.' };
  if (t.emetteur === 'direction' && !eff.direction) return { code: 'validation', message: `« ${t.libelle} » est un courrier de direction : il ne sort qu’après validation par le directeur ou la direction adjointe (« Valider à mon nom »).` };
  return null;
}
const nomNormalise = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z]+/).filter(Boolean).sort().join(' ');
/** Le signataire que ce compte peut être, ou null. */
export function signataireDe(user, dbx = db) {
  if (!user?.id) return null;
  const u = dbx.prepare('SELECT id, role, nom_complet, email FROM utilisateur WHERE id = ?').get(user.id);
  if (!u) return null;
  const reglage = (() => { try { return dbx.prepare('SELECT qualite FROM utilisateur_signature WHERE utilisateur_id = ?').get(u.id) || {}; } catch { return {}; } })();
  const dir = identiteEtablissement().directeur;
  if (['directeur', 'admin'].includes(u.role) && dir && nomNormalise(u.nom_complet) === nomNormalise(dir)) {
    return { id: u.id, nom: dir, qualite: reglage.qualite || 'Directeur', email: u.email || null, directeur: true };
  }
  if (u.role === 'directeur_adjoint') {
    return { id: u.id, nom: nomPropreDepuisChaine(u.nom_complet || '') || u.nom_complet || '', qualite: reglage.qualite || 'Directeur adjoint', email: u.email || null, directeur: false };
  }
  return null;
}
export const estSignataire = (user, dbx = db) => !!signataireDe(user, dbx);
export const estLeDirecteur = (user, dbx = db) => !!signataireDe(user, dbx)?.directeur;
/** L'image de signature d'un signataire : la sienne (Mon compte) ; pour le directeur, à défaut, celle de l'établissement. */
export function imageSignature(sig, dbx = db) {
  if (!sig?.id) return null;
  const propre = (() => { try { return dbx.prepare('SELECT image FROM utilisateur_signature WHERE utilisateur_id = ?').get(sig.id)?.image || null; } catch { return null; } })();
  return propre || (sig.directeur ? signatureCourante() : null);
}
/* L'empreinte du texte et des champs tels que le directeur les a validés. */
export function empreinteEcrit(e) {
  const champs = typeof e.champs === 'string' ? e.champs : JSON.stringify(e.champs || {});
  return createHash('sha256').update(`${e.contenu || ''}\u0000${champs}`).digest('hex');
}
/** Qui signe cet écrit, décidé par Lucie et non par l'auteur. `e` : la ligne telle qu'enregistrée. */
export function signatureEffective(e, dbx = db) {
  const parAuteur = e.auteur_id ? signataireDe({ id: e.auteur_id }, dbx) : null;
  const valide = !!(e.valide_le && e.valide_empreinte && e.valide_empreinte === empreinteEcrit(e));
  const parValidation = !parAuteur && valide && e.valide_par_id ? signataireDe({ id: e.valide_par_id }, dbx) : null;
  const etab = (() => { try { return dbx.prepare('SELECT email_contact FROM etablissement WHERE id = 1').get()?.email_contact || null; } catch { return null; } })();
  const sig = parAuteur || parValidation;
  if (sig) {
    return { direction: true, signataire: sig.nom, qualite: sig.qualite, signataire_id: sig.id, directeur: sig.directeur,
      ecrit_par_directeur: !!parAuteur, valide: parValidation ? { par: e.valide_par_nom, le: e.valide_le } : null, perimee: false,
      a_une_image: !!imageSignature(sig, dbx), repondre_a: sig.email || etab || 'secretariat@institut-prigogine.be' };
  }
  return { direction: false, signataire: SERVICE_ADMINISTRATIF, qualite: '', signataire_id: null, directeur: false, ecrit_par_directeur: false, valide: null,
    perimee: !!e.valide_le, a_une_image: false, repondre_a: etab || 'secretariat@institut-prigogine.be' };
}
/* Le « De » d'une note : le nom d'un signataire n'y figure que s'il l'a écrite ou validée. */
function deEffectif(de, eff, dbx = db) {
  if (eff.direction) return de;
  const noms = [identiteEtablissement().directeur];
  try { dbx.prepare("SELECT nom_complet FROM utilisateur WHERE role = 'directeur_adjoint'").all().forEach(x => noms.push(x.nom_complet)); } catch { /* */ }
  const mots = new Set(nomNormalise(de).split(' '));
  return noms.some(n => { const m = nomNormalise(n).split(' ').filter(Boolean); return m.length && m.every(x => mots.has(x)); }) ? SERVICE_ADMINISTRATIF : de;
}

/* ── LE QR DE RÉPONSE, EN HAUT DU COURRIER ───────────────────────────────────────────────────────────────────────
   Scanné, il ouvre l'application de courriel : la bonne adresse, l'objet avec la référence, et dans le message qui a écrit,
   quand et de quelle adresse. Le destinataire n'a rien à recopier. */
export function lienReponse(e, eff) {
  const c = typeof e.champs === 'string' ? JSON.parse(e.champs || '{}') : (e.champs || {});
  /* Court, pour un QR petit (18 mm) et lisible sur papier : la référence en objet ; la date et qui a écrit dans le message.
     L'adresse est déjà le destinataire du courriel. */
  const jma = /^\d{4}-\d{2}-\d{2}$/.test(String(c.date || '')) ? c.date.split('-').reverse().join('/') : String(c.date || '');
  const sujet = `Réf. ${c.reference || ''}`;
  const corps = `Courrier du ${jma} — ${eff.signataire}${eff.qualite ? `, ${eff.qualite}` : ''}\n\n`;
  return `mailto:${eff.repondre_a}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
}
/* LE QR DE RÉPONSE : 2 cm de côté au plus — assez pour un téléphone, sans manger la page. */
export const QR_MAX_MM = 20;
export function qrSvg(texte) {
  const q = QRCode.create(texte, { errorCorrectionLevel: 'L' });
  const n = q.modules.size, d = q.modules.data, m = 2;
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[y * n + x]) path += `M${x + m} ${y + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#16406A"/></svg>`;
}
const qrDataUrl = t => `data:image/svg+xml;base64,${Buffer.from(qrSvg(t)).toString('base64')}`;

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lignes = s => String(s ?? '').split(/\n/).map(esc).join('<br>');
export const aujourdhui = () => new Date().toISOString().slice(0, 10);
export function dateLongue(iso) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) ? new Date(`${iso}T12:00:00`) : null;
  return d ? d.toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' }) : String(iso || '');
}

/* LA RÉFÉRENCE SE PROPOSE : IIP/<année>-<rang dans l'année>. Elle reste modifiable dans l'écrit. */
/* LA RÉFÉRENCE SE DONNE, ELLE NE SE TAPE PAS : une suite par sorte d'écrit et par année — COUR/2026-001, NOTE/2026-001,
   CIRC/2026-001, PROC/2026-001. Le numéro suit le plus haut déjà donné, retirés compris : une référence ne resert jamais. */
export const PREFIXES = { courrier: 'COUR', note: 'NOTE', circulaire: 'CIRC', procedure: 'PROC' };
export function referenceProposee(modele = 'courrier', dbx = db) {
  const an = new Date().getFullYear(), pre = `${PREFIXES[modele] || 'IIP'}/${an}-`;
  const max = dbx.prepare(`SELECT MAX(CAST(substr(json_extract(champs, '$.reference'), ?) AS INTEGER)) m FROM ecrit
    WHERE json_extract(champs, '$.reference') LIKE ?`).get(pre.length + 1, `${pre}%`).m || 0;
  return `${pre}${String(max + 1).padStart(3, '0')}`;
}

/* CE QUE CHAQUE MODÈLE PROPOSE À LA CRÉATION. Le signataire d'un courrier : la personne connectée. */
export function champsInitiaux(modele, user, dbx = db) {
  const id = identiteEtablissement();
  /* Le signataire se donne : le directeur s'il écrit lui-même, sinon le service administratif (voir signatureEffective). */
  const lui = signataireDe(user, dbx);
  const moi = lui ? lui.nom : SERVICE_ADMINISTRATIF;
  const qualite = lui ? lui.qualite : '';
  const reference = referenceProposee(modele, dbx);
  const base = { date: aujourdhui(), reference, objet: '' };
  if (modele === 'courrier') return { ...base, destinataire: '', lieu: id.ville || 'Bruxelles', appel: 'Madame, Monsieur,',
    salutation: 'Nous vous prions d’agréer, Madame, Monsieur, l’expression de nos salutations distinguées.',
    signataire: moi, qualite, signature: !!lui, cachet: false, mention_ia: false };
  if (modele === 'note') return { ...base, destinataire: '', de: [moi, qualite.toLowerCase()].filter(Boolean).join(', '), mention_ia: false };
  if (modele === 'circulaire') return { ...base, numero: reference.split('/')[1], public: 'Tout le personnel', mention_ia: false };
  return { ...base, public: '', mention_ia: false };
}
export function contenuInitial(modele) {
  if (modele === 'circulaire') return '<h2>Contexte</h2><p></p><h2>Ce qui change</h2><p></p><h2>Ce qui est attendu de chacun</h2><p></p>';
  if (modele === 'procedure') return '<h2>Objet et champ d’application</h2><p></p><h2>Qui fait quoi</h2><ul><li><p></p></li></ul><h2>Étapes</h2><ol><li><p></p></li></ol><h2>Délais et références</h2><p></p>';
  return '<p></p>';
}

const STYLES_ECRIT = `
.cp-entete .lieu img{display:block;height:15mm;width:auto;margin:0 0 2mm auto;mix-blend-mode:multiply}
.ec-fiche{width:100%;border-collapse:collapse;margin:0 0 6mm;font-size:9pt}
.ec-fiche td{padding:1.6mm 2.5mm;border-bottom:.6pt solid #E4EFF8;vertical-align:top}
.cp-corps hr.ec-saut{break-after:page;page-break-after:always;border:0;margin:0;height:0}
.cp-corps table.ec-fiche tr:first-child td{background:none;color:inherit;font-size:9pt;letter-spacing:0;text-transform:none;border-bottom:.6pt solid #E4EFF8}
.cp-corps table.ec-fiche tr td.c,.ec-fiche td.c{width:30mm;color:#5B7FA6;font-size:7.2pt;letter-spacing:.1em;text-transform:uppercase}
.ec-dest{margin:0 0 7mm 95mm;font-size:9.8pt;line-height:1.45}
.ec-bande{display:flex;align-items:center;gap:4mm;margin:0 0 10mm;break-inside:avoid}
.ec-bande img{height:12mm;width:auto;display:block}
.ec-bande b{display:block;color:#002855;font-size:9.5pt}
.ec-bande span{color:#5E6B7A;font-size:8pt}
.ec-date{text-align:right;margin:0 0 4mm}
.ec-ref{margin:0 0 1mm;color:#5E6B7A}
.ec-objet{margin:0 0 5mm;font-weight:700;color:#002855}
.ec-signe{margin-top:9mm;break-inside:avoid;display:flex;justify-content:flex-end;gap:6mm;align-items:flex-end}
.ec-signe .bloc{text-align:center;min-width:55mm}
.ec-signe img.sig{height:20mm;width:auto;display:block;margin:0 auto 1mm;mix-blend-mode:multiply}
.ec-signe img.cachet{height:26mm;width:auto}
.cp-corps table.ec-chiffres{border-collapse:separate;border-spacing:3mm 0;margin:4mm -3mm;width:calc(100% + 6mm);break-inside:avoid}
.cp-corps table.ec-chiffres td,.cp-corps table.ec-chiffres tr:first-child td{background:none;border:0;border-left:1.2pt solid #002855;padding:1mm 0 1mm 3mm;text-transform:none;letter-spacing:0;color:#1E2D3D;font-size:9pt;vertical-align:top}
.cp-corps table.ec-chiffres td p{margin:0;text-align:left}
.cp-corps table.ec-chiffres td p:first-child{font-size:18pt;font-weight:700;color:#002855;line-height:1.15}
.cp-corps table.ec-chiffres td p+p{color:#5E6B7A;font-size:8.4pt}
.cp-corps ol.ec-etapes{list-style:none;padding-left:0;counter-reset:etape}
.cp-corps ol.ec-etapes>li{position:relative;padding-left:10mm;margin-bottom:3mm;counter-increment:etape;break-inside:avoid}
.cp-corps ol.ec-etapes>li::before{content:counter(etape);position:absolute;left:0;top:0;width:6.5mm;height:6.5mm;border-radius:50%;background:#002855;color:#fff;font-weight:700;font-size:8.5pt;display:flex;align-items:center;justify-content:center}
.cp-corps ol.ec-etapes>li::marker{content:""}
.ec-ia{margin-top:8mm;text-align:right;font-size:8pt;color:#8A94A3;break-inside:avoid}
/* Le bloc a la largeur du logo, et lui seul : le texte ne l'élargit pas (largeur 0, minimum le reste du logo). */
.ec-logo-dir{flex:none;display:inline-block}
.ec-logo-dir .doc-tete-logo{display:block;height:15mm;width:auto}
.ec-direction{display:flex;align-items:center;gap:1.2mm;width:0;min-width:81%;margin:1.4mm 0 0 19%;font-size:7.8pt;font-weight:500;letter-spacing:.02em;color:#16406A;white-space:nowrap}
.ec-direction::after{content:"";flex:1;min-width:2mm;border-top:.6pt solid #16406A}
.ec-tete-dest{display:flex;align-items:flex-start;margin:0 0 7mm;break-inside:avoid}
.ec-tete-dest .ec-dest{margin:0 0 0 auto;width:calc(100% - 95mm)}
.ec-qr{flex:none;font-size:7.8pt;font-weight:500;letter-spacing:.02em;color:#16406A;line-height:1.2}
.ec-qr img{display:block;margin-bottom:1.2mm}
.ec-qr .rep{display:flex;align-items:center;gap:1.2mm;white-space:nowrap}
.ec-qr .rep::after{content:"";flex:1;min-width:2mm;border-top:.6pt solid #16406A}
`;

/** Le HTML de l'écrit, dans l'enveloppe commune. `user` décide de la signature : seule la direction appose la sienne. */
/* LA FEUILLE À L'ÉCRAN PORTE LE STYLE DU PDF : les mêmes règles Campus, réécrites pour le texte de l'éditeur. Écartées : ce qui ne
   vaut que sur papier (le saut de page invisible, le premier titre masqué des textes de la Documentation). */
export function stylesFeuille(portee = '.feuille-ecrit .ProseMirror') {
  return (STYLES_CAMPUS + STYLES_ECRIT).split('\n')
    .filter(l => l.includes('{') && !/hr\.ec-saut|h1:first-child|cp-entete|ec-dest|ec-bande|ec-date|ec-ref|ec-objet|ec-signe|ec-fiche|ec-direction|ec-qr|ec-ia/.test(l))
    .map(l => l.replace(/\.cp-corps/g, portee).replace(/^\.cp\{/, `${portee}{`))
    .filter(l => l.startsWith(portee))
    .join('\n');
}

export function composerEcrit(e, user) {
  const c = typeof e.champs === 'string' ? JSON.parse(e.champs || '{}') : (e.champs || {});
  /* Qui signe se lit sur la ligne enregistrée (`e._eff`, posé par la route avant le calcul des blocs), jamais sur les champs. */
  const eff = e._eff || signatureEffective(e);
  const m = MODELES[e.modele] || MODELES.note;
  const id = identiteEtablissement();
  const titre = e.titre || c.objet || m.libelle;
  const kicker = e.modele === 'circulaire' && c.numero ? `Circulaire n° ${c.numero}` : m.libelle;
  const sous = ['Institut Ilya Prigogine', c.reference ? `réf. ${c.reference}` : null, c.date ? dateLongue(c.date) : null].filter(Boolean).join(' · ');
  const logo = logoCourant();
  /* EN TÊTE, COMME TOUTE PIÈCE DE L'INSTITUT : le logo seul à gauche, « Communauté française de Belgique — Enseignement pour
     adultes » à droite (les classes de l'enveloppe commune). L'adresse de l'établissement est dans le pied de page. Un courrier
     n'a pas de grand titre ; les autres modèles posent ensuite leur bandeau Campus (nature, titre, référence et date). */
  const tete = `<div class="doc-tete">${logo ? `<img class="doc-tete-logo" src="${logo}" alt="${esc(id.nom || 'Institut Ilya Prigogine')}">` : '<span></span>'}
<div class="doc-tete-cf">Communauté française de Belgique<br>Enseignement pour adultes</div></div>`;
  /* « LA DIRECTION » SOUS LE LOGO : seulement sur un courrier que le directeur ou la direction adjointe a écrit ou validé.
     Elle dit au destinataire que le courrier engage la direction. Alignée sur le I de « Ilya », un filet fin jusqu'au bout du
     logo ; jamais tapée à la main : elle suit la signature, et tombe avec la validation. */
  const teteDirection = logo && eff.direction ? `<div class="doc-tete"><div class="ec-logo-dir"><img class="doc-tete-logo" src="${logo}" alt="${esc(id.nom || 'Institut Ilya Prigogine')}">
<div class="ec-direction"><span>La Direction</span></div></div>
<div class="doc-tete-cf">Communauté française de Belgique<br>Enseignement pour adultes</div></div>` : tete;
  const entete = e.modele === 'courrier' ? teteDirection
    : `${tete}<div class="cp-entete"><div style="flex:1"><div class="k">${esc(kicker)}</div><div class="t">${esc(titre)}</div><div class="s">${esc(sous)}</div></div></div>`;
  const fiche = l => `<table class="ec-fiche">${l.filter(x => x[1]).map(([k, v]) => `<tr><td class="c">${esc(k)}</td><td>${lignes(v)}</td></tr>`).join('')}</table>`;

  let avant = '', apres = '';
  if (e.modele === 'courrier') {
    /* LE QR À GAUCHE, À LA HAUTEUR DU DESTINATAIRE : il prend la place vide de la colonne de gauche. */
    /* LE QR DANS LA COLONNE DU LOGO : il couvre « Ilya Prigogine », du I au e final, et « Répondre » porte le même filet que
       « La Direction ». Les mesures suivent les proportions du logo en place (15 mm de haut). */
    const { decalage, largeur } = colonneLogo(logo);
    const cote = Math.min(largeur, QR_MAX_MM);   // un QR ne dépasse jamais 2 cm, quel que soit le logo
    const qr = `<div class="ec-qr" style="margin-left:${decalage}mm;width:${largeur}mm"><img src="${qrDataUrl(lienReponse(e, eff))}" alt="QR de réponse" style="width:${cote}mm;height:${cote}mm"><span class="rep">Répondre</span></div>`;
    avant = `<div class="ec-tete-dest">${qr}${c.destinataire ? `<div class="ec-dest">${lignes(c.destinataire)}</div>` : ''}</div>`
      + `
<div class="ec-date">${esc(c.lieu || '')}${c.lieu && c.date ? ', le ' : ''}${esc(dateLongue(c.date))}</div>
${c.reference ? `<div class="ec-ref">Réf. : ${esc(c.reference)}</div>` : ''}${c.objet ? `<div class="ec-objet">Objet : ${esc(c.objet)}</div>` : ''}${c.appel ? `<p>${esc(c.appel)}</p>` : ''}`;
    const sig = eff.direction && c.signature !== false ? imageSignature({ id: eff.signataire_id, directeur: eff.directeur }) : null;
    const cachet = eff.direction && c.cachet ? cachetCourant() : null;
    apres = `${c.salutation ? `<p>${esc(c.salutation)}</p>` : ''}<div class="ec-signe">${cachet ? `<img class="cachet" src="${cachet}" alt="">` : ''}
<div class="bloc">${sig ? `<img class="sig" src="${sig}" alt="">` : '<div style="height:16mm"></div>'}<b>${esc(eff.signataire)}</b>${eff.qualite ? `<br>${esc(eff.qualite)}` : ''}</div></div>`;
  } else if (e.modele === 'note') {
    avant = fiche([['Destinataire', c.destinataire], ['De', deEffectif(c.de, eff)]]);   // objet, référence et date sont dans le bandeau
  } else if (e.modele === 'circulaire') {
    avant = fiche([['Public', c.public]]);
  } else {
    avant = fiche([['Public', c.public]]);
  }
  const ia = c.mention_ia ? `<div class="ec-ia">${esc(MENTION_IA)}</div>` : '';
  const html = `<div class="cp">${entete}<div class="cp-corps">${avant}${e.contenu || ''}${apres}${ia}</div></div>`;
  return { html: envelopperDocument({ titre, styles: STYLES_CAMPUS + STYLES_ECRIT, entete: false, html }), titre,
    nom: `${m.libelle}_${titre}`.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 90) };
}

export function noterSortie(e, sortie, html, user, dbx = db) {
  if (!SORTIES.includes(sortie)) return null;
  const c = JSON.parse(e.champs || '{}');
  const par = dbx.prepare('SELECT nom_complet FROM utilisateur WHERE id = ?').get(user?.id)?.nom_complet || user?.email || null;
  dbx.prepare('INSERT INTO ecrit_sortie (ecrit_id, sortie, reference, html, par_id, par_nom) VALUES (?,?,?,?,?,?)')
    .run(e.id, sortie, c.reference || null, html, user?.id || null, par);
  if (e.statut === 'brouillon') dbx.prepare(`UPDATE ecrit SET statut = 'produit' WHERE id = ?`).run(e.id);
  return true;
}

/* ── WORD ────────────────────────────────────────────────────────────────────────────────────────────────────
   Le même texte en .docx, à retravailler ailleurs : en-tête (logo, titre), la fiche, le corps (titres, listes, gras,
   tableaux, encadrés), la signature. Pas la mise en page exacte du PDF : Word reste un brouillon de travail. */
/* La colonne « Ilya Prigogine » sous le logo : 19 % à 100 % de sa largeur, pour un logo de 15 mm de haut. */
function colonneLogo(logo) {
  const d = dimensions(logo);
  const l = d && d.h ? 15 * d.w / d.h : 26.2;
  const arr = x => Math.round(x * 10) / 10;
  return { decalage: arr(l * 0.19), largeur: arr(l * 0.81) };
}
function dimensions(dataUrl) {
  const m = /^data:image\/(png|jpe?g);base64,(.*)$/i.exec(String(dataUrl || ''));
  if (!m) return null;
  const b = Buffer.from(m[2], 'base64');
  if (/png/i.test(m[1])) return { type: 'png', data: b, w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  for (let i = 2; i < b.length - 9;) {
    if (b[i] !== 0xFF) { i++; continue; }
    const mk = b[i + 1], len = b.readUInt16BE(i + 2);
    if (mk >= 0xC0 && mk <= 0xC3) return { type: 'jpg', data: b, h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

export async function ecritEnWord(e, user) {
  const D = await import('docx');
  const { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, HeadingLevel, AlignmentType, WidthType, BorderStyle, ShadingType, Footer, PageBreak } = D;
  const c = JSON.parse(e.champs || '{}');
  const m = MODELES[e.modele] || MODELES.note;
  const titre = e.titre || c.objet || m.libelle;
  const id = identiteEtablissement();
  const MARINE = '002855', BLEU = '0E7EC8';
  const image = (url, hauteurPx) => {
    const d = dimensions(url); if (!d || !d.w) return null;
    return new ImageRun({ type: d.type, data: d.data, transformation: { height: hauteurPx, width: Math.round(hauteurPx * d.w / d.h) } });
  };
  const blocs = [];
  const logo = image(logoCourant(), 56);
  const sansBord = { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } };
  blocs.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: { ...sansBord, insideHorizontal: sansBord.top, insideVertical: sansBord.top }, rows: [new TableRow({ children: [
    new TableCell({ borders: sansBord, children: [new Paragraph({ children: [...(logo ? [logo] : [])] }),
      /* « La Direction » sous le logo : courrier écrit ou validé par la direction (même règle que le PDF). */
      ...(e.modele === 'courrier' && (e._eff || signatureEffective(e)).direction ? [new Paragraph({ indent: { left: 200 }, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: MARINE } },
        children: [new TextRun({ text: 'LA DIRECTION', color: MARINE, size: 15, characterSpacing: 30 })] })] : [])] }),
    new TableCell({ borders: sansBord, verticalAlign: 'center', children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [
      new TextRun({ text: 'COMMUNAUTÉ FRANÇAISE DE BELGIQUE', bold: true, color: '5B6B82', size: 13 }),
      new TextRun({ text: 'ENSEIGNEMENT POUR ADULTES', bold: true, color: '5B6B82', size: 13, break: 1 })] })] })] })] }));
  blocs.push(new Paragraph({ spacing: { after: 200 } }));
  const kicker = e.modele === 'circulaire' && c.numero ? `Circulaire n° ${c.numero}` : m.libelle;
  if (e.modele !== 'courrier') blocs.push(new Paragraph({ spacing: { before: 240 }, shading: { type: ShadingType.CLEAR, fill: 'EEF4FA' }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: MARINE } },
    children: [new TextRun({ text: kicker.toUpperCase(), bold: true, color: BLEU, size: 14 })] }));
  if (e.modele !== 'courrier') blocs.push(new Paragraph({ shading: { type: ShadingType.CLEAR, fill: 'EEF4FA' }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: MARINE } },
    children: [new TextRun({ text: titre, bold: true, color: MARINE, size: 36 })] }));
  if (e.modele !== 'courrier') blocs.push(new Paragraph({ spacing: { after: 240 }, shading: { type: ShadingType.CLEAR, fill: 'EEF4FA' }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: MARINE } },
    children: [new TextRun({ text: ['Institut Ilya Prigogine', c.reference && `réf. ${c.reference}`, c.date && dateLongue(c.date)].filter(Boolean).join(' · '), color: '5E6B7A', size: 18 })] }));

  const texte = (t, o = {}) => String(t || '').split('\n').map((l, i) => new TextRun({ text: l, break: i ? 1 : 0, ...o }));
  const fiche = l => new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: l.filter(x => x[1]).map(([k, v]) => new TableRow({ children: [
    new TableCell({ width: { size: 22, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [new TextRun({ text: k.toUpperCase(), color: '5B7FA6', size: 14 })] })] }),
    new TableCell({ children: [new Paragraph({ children: texte(v, { size: 18 }) })] })] })) });
  const effW = e._eff || signatureEffective(e);
  if (e.modele === 'courrier') {
    /* Le même QR de réponse qu'au PDF, en haut. */
    try {
      const png = await QRCode.toBuffer(lienReponse(e, effW), { errorCorrectionLevel: 'L', margin: 2, width: 180, color: { dark: '#16406A' } });
      const qr = image(`data:image/png;base64,${png.toString("base64")}`, 80);
      if (qr) blocs.push(new Paragraph({ spacing: { after: 120 }, children: [qr, new TextRun({ text: 'Répondre', break: 1, color: '5E6B7A', size: 12 })] }));
    } catch { /* sans QR, le courrier reste lisible */ }
    if (c.destinataire) blocs.push(new Paragraph({ indent: { left: 5300 }, spacing: { after: 240 }, children: texte(c.destinataire) }));
    blocs.push(new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 200 }, children: [new TextRun(`${c.lieu || ''}${c.lieu && c.date ? ', le ' : ''}${dateLongue(c.date)}`)] }));
    if (c.reference) blocs.push(new Paragraph({ children: [new TextRun({ text: `Réf. : ${c.reference}`, color: '5E6B7A' })] }));
    if (c.objet) blocs.push(new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: `Objet : ${c.objet}`, bold: true, color: MARINE })] }));
    if (c.appel) blocs.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun(c.appel)] }));
  } else if (e.modele === 'note') {
    blocs.push(fiche([['Destinataire', c.destinataire], ['De', deEffectif(c.de, effW)], ['Date', dateLongue(c.date)], ['Référence', c.reference], ['Objet', c.objet]]));
    blocs.push(new Paragraph(''));
  } else {
    blocs.push(fiche([['Public', c.public], ['Date', dateLongue(c.date)], ['Référence', c.reference]]));
    blocs.push(new Paragraph(''));
  }

  // Le corps : la structure HTML de l'éditeur, élément par élément.
  const runs = (n, st = {}) => {
    const out = [];
    for (const k of n.childNodes || []) {
      if (k.nodeType === 3) { const t = k.text.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'); if (t) out.push(new TextRun({ text: t, ...st })); continue; }
      const tag = (k.rawTagName || '').toLowerCase();
      if (tag === 'br') { out.push(new TextRun({ text: '', break: 1 })); continue; }
      const s2 = { ...st };
      if (tag === 'strong' || tag === 'b') s2.bold = true;
      if (tag === 'em' || tag === 'i') s2.italics = true;
      if (tag === 'u') s2.underline = {};
      if (tag === 's') s2.strike = true;
      if (tag === 'sub') s2.subScript = true;
      if (tag === 'sup') s2.superScript = true;
      if (tag === 'a') { s2.color = BLEU; s2.underline = {}; }
      out.push(...runs(k, s2));
    }
    return out;
  };
  const NIV = { h1: HeadingLevel.HEADING_1, h2: HeadingLevel.HEADING_2, h3: HeadingLevel.HEADING_3, h4: HeadingLevel.HEADING_4 };
  const corps = (n, ctx = {}) => {
    const out = [];
    for (const k of n.childNodes || []) {
      if (k.nodeType === 3) { if (k.text.trim()) out.push(new Paragraph({ children: [new TextRun(k.text)] })); continue; }
      const tag = (k.rawTagName || '').toLowerCase();
      if (NIV[tag]) out.push(new Paragraph({ heading: NIV[tag], children: runs(k, { color: MARINE, bold: true }) }));
      else if (tag === 'p') out.push(new Paragraph({ alignment: ctx.align, spacing: { after: 120 }, ...(ctx.liste ? ctx.liste : {}), ...(ctx.encadre ? { shading: { type: ShadingType.CLEAR, fill: 'EEF4FA' } } : {}), children: runs(k) }));
      else if (tag === 'ul' || tag === 'ol') {
        for (const li of k.childNodes.filter(x => (x.rawTagName || '').toLowerCase() === 'li')) {
          const liste = tag === 'ul' ? { bullet: { level: 0 } } : { numbering: { reference: 'num', level: 0 } };
          const ps = corps(li, { ...ctx, liste });
          out.push(...(ps.length ? ps : [new Paragraph({ ...liste, children: runs(li) })]));
        }
      } else if (tag === 'blockquote') out.push(...corps(k, { ...ctx, encadre: true }));
      else if (tag === 'table') {
        const rows = k.querySelectorAll('tr').map(tr => new TableRow({ children: tr.childNodes.filter(x => /^t[dh]$/i.test(x.rawTagName || ''))
          .map(td => new TableCell({ children: corps(td).length ? corps(td) : [new Paragraph({ children: runs(td) })] })) }));
        if (rows.length) out.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }), new Paragraph(''));
      } else if (tag === 'hr' && /ec-saut/.test(k.getAttribute?.('class') || '')) out.push(new Paragraph({ children: [new PageBreak()] }));
      else if (tag === 'hr') out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D9E3EC' } } }));
      else out.push(...corps(k, ctx));
    }
    return out;
  };
  blocs.push(...corps(parse(e.contenu || '')));

  if (e.modele === 'courrier') {
    if (c.salutation) blocs.push(new Paragraph({ spacing: { before: 120, after: 240 }, children: [new TextRun(c.salutation)] }));
    const eff = effW;
    const sig = eff.direction && c.signature !== false ? image(imageSignature({ id: eff.signataire_id, directeur: eff.directeur }), 70) : null;
    const cachet = eff.direction && c.cachet ? image(cachetCourant(), 90) : null;
    blocs.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [...(cachet ? [cachet] : []), ...(sig ? [sig] : [])] }));
    blocs.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: eff.signataire, bold: true }), ...(eff.qualite ? [new TextRun({ text: eff.qualite, break: 1 })] : [])] }));
  }
  if (c.mention_ia) blocs.push(new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 400 }, children: [new TextRun({ text: MENTION_IA, size: 16, color: '8A94A3' })] }));

  const doc = new Document({
    creator: 'Lucie', title: titre,
    styles: { default: { document: { run: { font: 'Arial', size: 20, color: '1E2D3D' } } } },
    numbering: { config: [{ reference: 'num', levels: [{ level: 0, format: 'decimal', text: '%1.', alignment: AlignmentType.LEFT }] }] },
    sections: [{ properties: { page: { margin: { top: 1020, right: 1020, bottom: 1020, left: 1020 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new TextRun({ text: id.nom || 'Institut Ilya Prigogine', size: 14, color: '5E6B7A' }),
        ...(id.adresse ? [new TextRun({ text: String(id.adresse).replace(/\n/g, ', '), size: 14, color: '5E6B7A', break: 1 })] : [])] })] }) },
      children: blocs }],
  });
  return Packer.toBuffer(doc);
}
