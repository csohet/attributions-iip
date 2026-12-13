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
  /* La trace d'une sortie ne se modifie ni ne s'efface : c'est ce qui est parti. */
  dbx.exec(`CREATE TRIGGER IF NOT EXISTS ecrit_sortie_fige_maj BEFORE UPDATE ON ecrit_sortie
      BEGIN SELECT RAISE(ABORT, 'Une sortie d''écrit ne se modifie pas.'); END`);
  dbx.exec(`CREATE TRIGGER IF NOT EXISTS ecrit_sortie_fige_sup BEFORE DELETE ON ecrit_sortie
      BEGIN SELECT RAISE(ABORT, 'Une sortie d''écrit ne s''efface pas.'); END`);
}

/* QUI RÉDIGE : le personnel administratif. La direction voit tous les écrits ; les autres, les leurs. */
export const ROLES_ECRITS = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur', 'coordination', 'conseiller_qualite'];
export const DIRECTION = ['admin', 'directeur', 'directeur_adjoint'];
export const peutEcrire = u => ROLES_ECRITS.includes(u?.role);
export const estDirection = u => DIRECTION.includes(u?.role);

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
  const moi = dbx.prepare('SELECT nom_complet FROM utilisateur WHERE id = ?').get(user?.id)?.nom_complet || '';
  const qualite = estDirection(user) ? (user.role === 'directeur_adjoint' ? 'Directrice adjointe' : 'Directeur')
    : user?.role === 'coordination' ? 'Coordination' : user?.role === 'conseiller_qualite' ? 'Conseillère qualité' : 'Secrétariat';
  const reference = referenceProposee(modele, dbx);
  const base = { date: aujourdhui(), reference, objet: '' };
  if (modele === 'courrier') return { ...base, destinataire: '', lieu: id.ville || 'Bruxelles', appel: 'Madame, Monsieur,',
    salutation: 'Nous vous prions d’agréer, Madame, Monsieur, l’expression de nos salutations distinguées.',
    signataire: moi, qualite, signature: estDirection(user), cachet: false, mention_ia: false };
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
.ec-signe img.sig{height:20mm;width:auto;display:block;margin:0 auto 1mm}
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
`;

/** Le HTML de l'écrit, dans l'enveloppe commune. `user` décide de la signature : seule la direction appose la sienne. */
export function composerEcrit(e, user) {
  const c = typeof e.champs === 'string' ? JSON.parse(e.champs || '{}') : (e.champs || {});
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
  const entete = e.modele === 'courrier' ? tete
    : `${tete}<div class="cp-entete"><div style="flex:1"><div class="k">${esc(kicker)}</div><div class="t">${esc(titre)}</div><div class="s">${esc(sous)}</div></div></div>`;
  const fiche = l => `<table class="ec-fiche">${l.filter(x => x[1]).map(([k, v]) => `<tr><td class="c">${esc(k)}</td><td>${lignes(v)}</td></tr>`).join('')}</table>`;

  let avant = '', apres = '';
  if (e.modele === 'courrier') {
    avant = `${c.destinataire ? `<div class="ec-dest">${lignes(c.destinataire)}</div>` : ''}
<div class="ec-date">${esc(c.lieu || '')}${c.lieu && c.date ? ', le ' : ''}${esc(dateLongue(c.date))}</div>
${c.reference ? `<div class="ec-ref">Réf. : ${esc(c.reference)}</div>` : ''}${c.objet ? `<div class="ec-objet">Objet : ${esc(c.objet)}</div>` : ''}${c.appel ? `<p>${esc(c.appel)}</p>` : ''}`;
    const sig = c.signature && estDirection(user) ? signatureCourante() : null;
    const cachet = c.cachet && estDirection(user) ? cachetCourant() : null;
    apres = `${c.salutation ? `<p>${esc(c.salutation)}</p>` : ''}<div class="ec-signe">${cachet ? `<img class="cachet" src="${cachet}" alt="">` : ''}
<div class="bloc">${sig ? `<img class="sig" src="${sig}" alt="">` : '<div style="height:16mm"></div>'}<b>${esc(c.signataire || '')}</b>${c.qualite ? `<br>${esc(c.qualite)}` : ''}</div></div>`;
  } else if (e.modele === 'note') {
    avant = fiche([['Destinataire', c.destinataire], ['De', c.de]]);   // objet, référence et date sont dans le bandeau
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
    new TableCell({ borders: sansBord, children: [new Paragraph({ children: [...(logo ? [logo] : [])] })] }),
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
  if (e.modele === 'courrier') {
    if (c.destinataire) blocs.push(new Paragraph({ indent: { left: 5300 }, spacing: { after: 240 }, children: texte(c.destinataire) }));
    blocs.push(new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 200 }, children: [new TextRun(`${c.lieu || ''}${c.lieu && c.date ? ', le ' : ''}${dateLongue(c.date)}`)] }));
    if (c.reference) blocs.push(new Paragraph({ children: [new TextRun({ text: `Réf. : ${c.reference}`, color: '5E6B7A' })] }));
    if (c.objet) blocs.push(new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: `Objet : ${c.objet}`, bold: true, color: MARINE })] }));
    if (c.appel) blocs.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun(c.appel)] }));
  } else if (e.modele === 'note') {
    blocs.push(fiche([['Destinataire', c.destinataire], ['De', c.de], ['Date', dateLongue(c.date)], ['Référence', c.reference], ['Objet', c.objet]]));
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
    const sig = c.signature && estDirection(user) ? image(signatureCourante(), 70) : null;
    const cachet = c.cachet && estDirection(user) ? image(cachetCourant(), 90) : null;
    blocs.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [...(cachet ? [cachet] : []), ...(sig ? [sig] : [])] }));
    blocs.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: c.signataire || '', bold: true }), ...(c.qualite ? [new TextRun({ text: c.qualite, break: 1 })] : [])] }));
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
