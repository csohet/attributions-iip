// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * ea12_fill_officiel.js — l'EA12 (Annexe 1 bis PS, SUPÉRIEUR) : LE MODÈLE
 * OFFICIEL DE LA FWB, REMPLI, ET RENDU EN WORD.
 *
 * Ni une imitation HTML, ni un Word reconstruit : le document
 * `A1_bis_EA12_SUP.docx` lui-même, dans lequel Lucie écrit ce qu'elle sait —
 * il est conforme parce que c'est lui, et éditable parce que c'est du Word.
 *
 * LE MODÈLE A ÉTÉ LU, PAS SUPPOSÉ :
 *   · 19 tableaux, repérés par leur rang dans le document (T0…T18) ;
 *   · 57 cases à cocher Word (FORMCHECKBOX) dont les NOMS SE RÉPÈTENT
 *     (CaseACocher77 sert neuf fois) : on ne peut les désigner que par leur
 *     RANG, relevé case par case (CASES ci-dessous) ;
 *   · aucun champ texte : les valeurs vont dans les cellules, à la place des
 *     pointillés « …… », des dates « _ _ /_ _ /20_ _ » et des grilles de
 *     chiffres (ECOT, FASE, matricule).
 * La version précédente cherchait les cellules par leur libellé et se
 * trompait de cible : le nom, le matricule, l'ECOT n'étaient jamais écrits.
 *
 * Tout se fait par ÉPISSURE DE TEXTE dans un paragraphe : les runs gardent
 * leur mise en forme, seul leur texte change — la page reste celle de la FWB.
 */
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { noircirWord } from '../lib/casesNoircies.js';

const MODELE = path.join(import.meta.dirname, 'ea12-assets', 'A1_bis_EA12_SUP.docx');

// ── Les cases, par RANG dans le document (0 = la première) ──────────────────
const CASES = {
  // Modèle « mise à jour 27/03/2026 » (circ. 9760) : la case « Transitoire
  // BAESI » s'insère au rang 5, tout ce qui suit glisse d'un cran.
  wbe: 0, subventionne: 1, officiel: 2, libre: 3,
  derogation: 4, baesi: 5,
  statut: { T: 6, TPr: 7, St: 8, D: 9, ACS: 10, APE: 11, PTP: 12 },
  pas_cumul: 13, transmission_tardive: 14,
  prest_sec: 15, prest_sup: 16, prest_exp: 17, prest_acs: 18, cumul_a2: 19,
  jours: { 4: 20, 5: 21, 6: 22 },
  mouvement: [23, 24, 25, 26, 27, 28, 29, 30, 31, 32], mouvement_autres: 33,
  justifs: [34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46],
  absence: [47, 48, 49],
  oe: [[50, 51], [52, 53], [54, 55], [56, 57]],   // [D, T] par remplaçant
};
const MOUVEMENTS = [
  'Entrée en fonction', 'Rentrée en fonction', 'Maintien d’attributions',
  'Augmentation d’attributions', 'Prolongation d’attributions',
  'Réduction d’attributions', 'Fin de fonctions (dernier jour presté)',
  'Nomination ou engagement à titre définitif',
  'Extension nomination/engagement à titre définitif',
  'Passerelle / Changement d’affectation / Mutation',
];
const JUSTIFICATIONS = [
  'Création d’emploi', 'Remplacement', 'Changement d’affectation',
  'Modification d’organisation interne', 'Congé / Absence / Disponibilité',
  'Perte partielle de charge', 'DPPR', 'Suppression d’emploi',
  'Fin de remplacement', 'Démission', 'Mise à la retraite', 'Décès', 'Autres',
];
const TYPE_ABSENCE = ['Absence d’un jour', 'Début absence de plus d’1 jour', 'Reprise après absence de plus d’1 jour'];
// L'apostrophe droite et la typographique se valent : l'éditeur a écrit les deux.
const norm = s => String(s ?? '').replace(/[’']/g, '’').trim();

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// ── Lecture de la structure ────────────────────────────────────────────────
/** Les tableaux dans l'ordre du document, avec la position de chaque cellule. */
function tableaux(x) {
  const tok = /<w:tbl>|<\/w:tbl>|<w:tr[ >]|<w:tc>|<\/w:tc>/g;
  const pile = [], tabs = [], cellules = [];
  let m;
  while ((m = tok.exec(x))) {
    const t = m[0];
    if (t === '<w:tbl>') { tabs.push({ rows: [] }); pile.push(tabs.length - 1); }
    else if (t === '</w:tbl>') pile.pop();
    else if (t.startsWith('<w:tr')) tabs[pile[pile.length - 1]].rows.push([]);
    else if (t === '<w:tc>') {
      const c = { s: m.index, e: -1 };
      tabs[pile[pile.length - 1]].rows.at(-1).push(c); cellules.push(c);
    } else {                                   // </w:tc> ferme la dernière ouverte
      for (let i = cellules.length - 1; i >= 0; i--) if (cellules[i].e < 0) { cellules[i].e = tok.lastIndex; break; }
    }
  }
  return tabs;
}
/** Le début de la ligne `<w:tr>` qui contient `pos` — et non `<w:trPr>` ni
 *  `<w:trHeight>`, qui commencent par les mêmes lettres : la ligne copiée
 *  partait du milieu, et le document ne s'ouvrait plus. */
function debutLigne(x, pos) {
  let i = pos;
  while (i > 0) {
    i = x.lastIndexOf('<w:tr', i - 1);
    if (i < 0) return -1;
    const c = x[i + 5];
    if (c === '>' || c === ' ') return i;
  }
  return -1;
}
const cellule = (x, t, r, c) => tableaux(x)[t]?.rows[r]?.[c] || null;

/** Les paragraphes d'une plage, avec leur texte et la position de chaque <w:t>. */
function paragraphes(x, s, e) {
  const out = [];
  const re = /<w:p[ >][\s\S]*?<\/w:p>/g;
  re.lastIndex = s;
  let m;
  while ((m = re.exec(x)) && m.index < e) {
    // Un paragraphe qui contient un tableau imbriqué n'est pas une feuille : on saute.
    const p = m[0];
    const ts = [];
    const rt = /<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g;
    let n, txt = '';
    while ((n = rt.exec(p))) {
      const brut = unesc(n[1]);
      ts.push({ s: m.index + n.index, e: m.index + n.index + n[0].length, deb: txt.length, texte: brut, ouv: n[0].slice(0, n[0].indexOf('>') + 1) });
      txt += brut;
    }
    out.push({ s: m.index, e: m.index + p.length, texte: txt, ts });
  }
  return out;
}

/** Remplace [a, b) du texte d'un paragraphe par `valeur`, en gardant les runs. */
function episser(x, para, a, b, valeur, run = null) {
  const touches = para.ts.filter(t => t.deb + t.texte.length > a && t.deb < b || (a === b && t.deb <= a && t.deb + t.texte.length >= a));
  if (!touches.length) {
    // Paragraphe sans texte : on pose un run avant la fin du paragraphe.
    const rpr = (/<w:pPr>[\s\S]*?(<w:rPr>[\s\S]*?<\/w:rPr>)[\s\S]*?<\/w:pPr>/.exec(x.slice(para.s, para.e)) || [])[1] || '';
    const fin = para.e - '</w:p>'.length;
    return x.slice(0, fin) + `<w:r>${rpr}<w:t xml:space="preserve">${esc(valeur)}</w:t></w:r>` + x.slice(fin);
  }
  let res = x;
  for (let i = touches.length - 1; i >= 0; i--) {
    const t = touches[i];
    const la = Math.max(0, a - t.deb), lb = Math.min(t.texte.length, b - t.deb);
    // `run` : la valeur prend sa propre mise en forme (un nom écrit à la taille
    // des pointillés qu'il remplace devient illisible).
    const neuf = (i === 0 ? t.texte.slice(0, la) + (run ? '' : valeur) : '') + (i === touches.length - 1 ? t.texte.slice(lb) : '');
    res = res.slice(0, t.s) + `<w:t xml:space="preserve">${esc(neuf)}</w:t>` + res.slice(t.e);
    if (run && i === 0) {
      const finRun = res.indexOf('</w:r>', t.s) + '</w:r>'.length;
      const rpr = `<w:rPr>${run.bold ? '<w:b/>' : ''}<w:sz w:val="${run.sz || 18}"/><w:szCs w:val="${run.sz || 18}"/></w:rPr>`;
      res = res.slice(0, finRun) + `<w:r>${rpr}<w:t xml:space="preserve">${esc(valeur)}</w:t></w:r>` + res.slice(finRun);
    }
  }
  return res;
}

/** Dans la plage, le premier paragraphe dont le texte répond à `motif` ; on
 *  remplace le groupe 1 (ou toute la correspondance) par `valeur`. */
function remplacer(x, plage, motif, valeur, { apres = null, run = null } = {}) {
  if (valeur == null || valeur === '') return x;
  let ps = paragraphes(x, plage.s, plage.e);
  if (apres) { const k = ps.findIndex(p => apres.test(p.texte)); if (k >= 0) ps = ps.slice(k); }
  for (const p of ps) {
    const m = motif.exec(p.texte);
    if (!m) continue;
    const g = m[1] != null ? m.index + m[0].indexOf(m[1]) : m.index;
    const lg = m[1] != null ? m[1].length : m[0].length;
    return episser(x, p, g, g + lg, String(valeur), run);
  }
  return x;
}
/** Ajoute `valeur` à la fin du premier paragraphe dont le texte répond à `motif`. */
function ajouter(x, plage, motif, valeur) {
  if (valeur == null || valeur === '') return x;
  for (const p of paragraphes(x, plage.s, plage.e)) {
    if (!motif.test(p.texte)) continue;
    return episser(x, p, p.texte.length, p.texte.length, ' ' + valeur);
  }
  return x;
}
/** Écrit `valeur` dans une cellule vide (premier paragraphe). */
function ecrireCellule(x, t, r, c, valeur) {
  if (valeur == null || valeur === '') return x;
  const cel = cellule(x, t, r, c);
  if (!cel) return x;
  const lignes = String(valeur).split('\n');
  const p = paragraphes(x, cel.s, cel.e)[0];
  if (!p) return x;
  if (lignes.length === 1) return episser(x, p, 0, p.texte.length, lignes[0]);
  // Plusieurs lignes : des sauts de ligne dans le même run.
  let y = episser(x, p, 0, p.texte.length, '\u0000');
  return y.replace(/<w:t xml:space="preserve">([^<]*)\u0000([^<]*)<\/w:t>/,
    (_, av, ap) => lignes.map((l, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${i === 0 ? av : ''}${esc(l)}${i === lignes.length - 1 ? ap : ''}</w:t>`).join(''));
}
/** Une grille de chiffres : un caractère par case. */
function grille(x, t, r, c0, valeur, n) {
  const chars = String(valeur ?? '').replace(/\s/g, '').split('').slice(0, n);
  let y = x;
  chars.forEach((ch, i) => { y = ecrireCellule(y, t, r, c0 + i, ch); });
  return y;
}

/** Coche la case de rang `k` (FORMCHECKBOX). */
function cocher(x, k) {
  let i = -1;
  return x.replace(/<w:checkBox>([\s\S]*?)<\/w:checkBox>/g, (tout, corps) => {
    i++;
    if (i !== k) return tout;
    const sans = corps.replace(/<w:checked[^>]*\/>/g, '').replace(/<w:default w:val="0"\/>/, '<w:default w:val="1"/>');
    const avecDefaut = /<w:default /.test(sans) ? sans : sans + '<w:default w:val="1"/>';
    return `<w:checkBox>${avecDefaut}<w:checked/></w:checkBox>`;
  });
}

const DATE = /(_\s*_\s*\/\s*_\s*_\s*\/\s*20\s*_\s*_)/;
const POINTS = /([….]{6,})/;


/* LA MISE EN PAGE DU DOCUMENT REMPLI.
 * 1. La première page tient en une page : le saut de page du modèle était un paragraphe vide portant un saut ; si la page 1
 *    débordait d'une ligne, ce paragraphe passait en tête de la page 2 et poussait la suite à la page 3 — une page blanche.
 *    Le saut devient « saut de page avant » sur ce paragraphe : déjà en tête de page, il n'en ajoute pas.
 * 2. Le tableau des attributions ne garde que les lignes remplies (une au moins).
 * 3. Ce qui suit le tableau (attributions actuelles, origine de l'événement, signatures) reste d'un seul tenant : il tient en
 *    entier sous le tableau, sinon il passe en entier à la page suivante.
 * 4. Les cellules des attributions actuelles perdent leurs paragraphes vides, qui allongeaient la ligne. */
function avecProp(par, balise) {
  if (par.includes(`<w:${balise}/>`)) return par;
  const ouv = /^<w:p(?:\s[^>]*)?>/.exec(par)?.[0];
  if (!ouv) return par;
  const reste = par.slice(ouv.length);
  if (reste.startsWith('<w:pPr>')) {
    const st = /^<w:pPr><w:pStyle [^>]*\/>/.exec(reste);
    const k = st ? st[0].length : '<w:pPr>'.length;
    return ouv + reste.slice(0, k) + `<w:${balise}/>` + reste.slice(k);
  }
  return ouv + `<w:pPr><w:${balise}/></w:pPr>` + reste;
}
function avecPPr(par, contenu) {
  const ouv = /^<w:p(?:\s[^>]*)?>/.exec(par)?.[0];
  if (!ouv) return par;
  const reste = par.slice(ouv.length);
  return reste.startsWith('<w:pPr>') ? ouv + '<w:pPr>' + contenu + reste.slice('<w:pPr>'.length) : ouv + `<w:pPr>${contenu}</w:pPr>` + reste;
}

/* LES CADRES ALIGNÉS : le modèle de la Fédération donne à ses tableaux des largeurs, des retraits et des rangées centrées
   différents ; tous les tableaux pleine largeur prennent les mêmes bords (largeur, retrait, colonnes mises à l'échelle :
   grille et cellules de premier niveau), et le bandeau « EA12 » aussi. Mesuré sur le rendu de LibreOffice. */
const LARGEUR = 10918;
const RETRAIT = -50;
const DECALAGE = 96;
function alignerCadres(x) {
  // Le bandeau « EA12 – … » (un paragraphe encadré) prend les mêmes bords que les tableaux.
  x = x.replace(/(<w:pBdr>(?:(?!<\/w:p>)[\s\S])*?w:fill="2E74B5"(?:(?!<\/w:p>)[\s\S])*?)<w:ind w:left="142" w:right="-141"\/>/, '$1<w:ind w:left="133" w:right="-155"/>');
  const re = /<w:tbl>|<\/w:tbl>/g; const piles = []; const tops = []; let m;
  while ((m = re.exec(x))) {
    if (m[0] === '<w:tbl>') piles.push(m.index);
    else { const d = piles.pop(); if (!piles.length) tops.push([d, m.index + m[0].length]); }
  }
  for (const [a, b] of tops.reverse()) {
    let t = x.slice(a, b);
    const grille = /<w:tblGrid>([\s\S]*?)<\/w:tblGrid>/.exec(t);
    if (!grille) continue;
    const somme = [...grille[1].matchAll(/<w:gridCol w:w="(\d+)"/g)].reduce((s, g) => s + Number(g[1]), 0);
    if (somme < 10800 || somme > 11400) continue;
    /* Le tableau de l'établissement porte ses bordures sur les cellules (aucune bordure de tableau) : LibreOffice et Word le
       dessinent alors ~1,7 mm plus à droite que les autres. Les autres sont donc posés au même bord que lui et que le bandeau. */
    const ref = t.includes('Identification de l’établissement');
    const L = ref ? LARGEUR : LARGEUR - DECALAGE; const I = ref ? RETRAIT : RETRAIT + DECALAGE;
    // Une rangée centrée (trPr/jc) ignore le retrait du tableau : elle reprend le bord commun.
    t = t.replace(/<w:trPr>((?:(?!<\/w:trPr>)[\s\S])*?)<w:jc w:val="center"\/>/g, '<w:trPr>$1');
    const f = L / somme;
    const sc = v => Math.round(Number(v) * f);
    // tblPr : largeur commune, pas de retrait ni de centrage.
    t = t.replace(/<w:tblPr>([\s\S]*?)<\/w:tblPr>/, (tp, c) => `<w:tblPr>${c.replace(/<w:tblInd [^>]*\/>/g, '').replace(/<w:jc [^>]*\/>/g, '')
      .replace(/<w:tblW [^>]*\/>/, `<w:tblW w:w="${L}" w:type="dxa"/><w:tblInd w:w="${I}" w:type="dxa"/>`)}</w:tblPr>`);
    if (f !== 1) {
      t = t.replace(grille[0], grille[0].replace(/<w:gridCol w:w="(\d+)"/g, (g, v) => `<w:gridCol w:w="${sc(v)}"`));
      // Les cellules de premier niveau seulement (une table imbriquée garde ses mesures).
      let prof = 0; let out = ''; let k = 0;
      const r2 = /<w:tbl>|<\/w:tbl>|<w:tcW w:w="(\d+)" w:type="dxa"\/>|<w:wAfter w:w="(\d+)" w:type="dxa"\/>|<w:wBefore w:w="(\d+)" w:type="dxa"\/>/g; let n;
      while ((n = r2.exec(t))) {
        if (n[0] === '<w:tbl>') { prof++; continue; }
        if (n[0] === '</w:tbl>') { prof--; continue; }
        if (prof !== 1) continue;
        const v = n[1] || n[2] || n[3];
        out += t.slice(k, n.index) + n[0].replace(/w:w="\d+"/, `w:w="${sc(v)}"`); k = n.index + n[0].length;
      }
      t = out + t.slice(k);
    }
    x = x.slice(0, a) + t + x.slice(b);
  }
  return x;
}

/* UNE SEULE POLICE : le modèle mêle Times et Calibri d'une ligne à l'autre ; tout passe en Calibri (Carlito sur le serveur,
   mêmes largeurs). Les cases noircies gardent la leur (posée ensuite par noircirWord). */
function unePolice(x) {
  const P = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>';
  return x.replace(/<w:rFonts\b[^>]*\/>/g, P)
    .replace(/<w:rPr>(?!<w:rFonts|<w:rStyle)/g, `<w:rPr>${P}`)
    .replace(/<w:rPr>(<w:rStyle [^>]*\/>)(?!<w:rFonts)/g, `<w:rPr>$1${P}`);
}

function mettreEnPage(x, nAttrs) {
  /* 0. LA PAGE 1 TIENT EN UNE PAGE : remplis, les tableaux s'allongent et l'encadré « Situation ancienne-nouvelle » passait seul en
     page 2 (LibreOffice compte un peu plus haut que Word). Les paragraphes vides posés entre les tableaux de la page 1 — de
     simples intervalles — sont ramenés à 3 points. */
  {
    const iSaut = x.indexOf('<w:br w:type="page"/>');
    if (iSaut > 0) {
      let prof = 0; let out = ''; let k = 0;
      const re = /<w:tbl>|<\/w:tbl>|<w:p(?:\s[^>]*)?>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g; let m;
      const tete = x.slice(0, iSaut);
      // L'en-tête (logos, année, n° de document) a ses cadres : on commence au premier tableau qui suit le titre « EA12 ».
      const depuis = Math.max(0, tete.indexOf('Identification de l'));
      re.lastIndex = tete.lastIndexOf('<w:tbl>', depuis) > 0 ? tete.lastIndexOf('<w:tbl>', depuis) : 0;
      while ((m = re.exec(tete))) {
        if (m[0] === '<w:tbl>') { prof++; continue; }
        if (m[0] === '</w:tbl>') { prof--; continue; }
        if (prof !== 0 || /<w:t[\s>]|<w:br|<w:drawing|<w:pict|<w:object|<w:framePr|<w:fldChar|<w:sym|<w:tab\/>/.test(m[0])) continue;
        const sp = '<w:spacing w:before="0" w:after="0" w:line="60" w:lineRule="exact"/>';
        const p2 = /<w:spacing [^>]*\/>/.test(m[0]) ? m[0].replace(/<w:spacing [^>]*\/>/, sp) : avecPPr(m[0], sp);
        out += tete.slice(k, m.index) + p2; k = m.index + m[0].length;
      }
      x = out + tete.slice(k) + x.slice(iSaut);
      // L'encadré « Situation ancienne-nouvelle » : une ligne vide pour écrire, pas deux.
      const iS = x.indexOf('Situation ancienne');
      const fS = iS > 0 ? x.indexOf('</w:tbl>', iS) : -1;
      if (fS > 0) {
        let vides = 0;
        const zone = x.slice(iS, fS).replace(/<w:p(?:\s[^>]*)?>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g, par => (/<w:t[\s>]/.test(par) || ++vides < 2 ? par : ''));
        x = x.slice(0, iS) + zone + x.slice(fS);
      }
    }
  }
  // 1. Le saut de page devient « saut de page avant ».
  const iBr = x.indexOf('<w:br w:type="page"/>');
  if (iBr > 0) {
    const debP = Math.max(x.lastIndexOf('<w:p>', iBr), x.lastIndexOf('<w:p ', iBr));
    const finP = x.indexOf('</w:p>', iBr) + '</w:p>'.length;
    if (debP >= 0 && finP > iBr) {
      const par = x.slice(debP, finP).replace('<w:br w:type="page"/>', '');
      x = x.slice(0, debP) + avecProp(par, 'pageBreakBefore') + x.slice(finP);
    }
  }
  // 2. Les lignes vides du tableau des attributions.
  let tb = tableaux(x)[16];
  if (tb && tb.rows.length > 1 + Math.max(nAttrs, 1)) {
    const premiere = tb.rows[1 + Math.max(nAttrs, 1)];
    const derniere = tb.rows.at(-1);
    const deb = debutLigne(x, premiere[0].s);
    const fin = x.indexOf('</w:tr>', derniere.at(-1).e) + '</w:tr>'.length;
    if (deb > 0 && fin > deb) x = x.slice(0, deb) + x.slice(fin);
  }
  // 4. Les paragraphes vides des cellules remplies des attributions actuelles.
  const lig = tableaux(x)[17]?.rows[2] || [];
  for (let c = lig.length - 1; c >= 0; c--) {
    const cel = tableaux(x)[17].rows[2][c];
    const ps = paragraphes(x, cel.s, cel.e);
    if (ps.length < 2 || !ps.some(p => p.texte.trim())) continue;
    for (const p of [...ps].reverse()) if (!p.texte.trim() && !/<w:br/.test(x.slice(p.s, p.e))) x = x.slice(0, p.s) + x.slice(p.e);
  }
  // 3. Le bloc qui suit le tableau, d'un seul tenant.
  tb = tableaux(x)[16];
  if (tb) {
    const finTab = x.indexOf('</w:tbl>', tb.rows.at(-1).at(-1).e) + '</w:tbl>'.length;
    const finCorps = x.lastIndexOf('<w:sectPr');
    let bloc = x.slice(finTab, finCorps);
    const pars = [...bloc.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)];
    // Le dernier paragraphe ne retient rien après lui.
    for (const m of pars.slice(0, -1).reverse()) bloc = bloc.slice(0, m.index) + avecProp(m[0], 'keepNext') + bloc.slice(m.index + m[0].length);
    bloc = bloc.replace(/<w:trPr>([\s\S]*?)<\/w:trPr>/g, (t, c) => (c.includes('<w:cantSplit') ? t : `<w:trPr><w:cantSplit/>${c}</w:trPr>`))
      .replace(/(<w:tr(?:\s[^>]*)?>)(?!<w:trPr>|<w:tblPrEx>)/g, '$1<w:trPr><w:cantSplit/></w:trPr>');
    x = x.slice(0, finTab) + bloc + x.slice(finCorps);
  }
  return x;
}

// ── Le remplissage ──────────────────────────────────────────────────────────
export async function remplirModeleOfficiel(d) {
  const zip = await JSZip.loadAsync(fs.readFileSync(MODELE));
  let x = await zip.file('word/document.xml').async('string');
  const etab = d.etab || {};
  const C = (t, r, c) => cellule(x, t, r, c);

  // En-tête : année, document n°, dernier Doc12
  const an = /(\d{4})\D+(\d{4})/.exec(String(d.annee || ''));
  if (an) {
    x = ecrireCellule(x, 0, 0, 3, an[1][2]); x = ecrireCellule(x, 0, 0, 4, an[1][3]);
    x = ecrireCellule(x, 0, 0, 8, an[2][2]); x = ecrireCellule(x, 0, 0, 9, an[2][3]);
  }
  if (d.doc_num) {
    const ch = String(d.doc_num).split('');
    ch.forEach((c, i) => { x = ecrireCellule(x, 0, 2, 1 + i, c); });
  }
  /* LES CASES DU N° DE DOCUMENT AU DESSIN DE CELLES DE L'ANNÉE : hauteur fixe, chiffre centré et en gras (le modèle les laissait
     plus hautes, le chiffre collé en haut à gauche). */
  {
    const i = x.indexOf('Document n'); const r0 = i < 0 ? -1 : x.lastIndexOf('<w:tr ', i); const r1 = i < 0 ? -1 : x.indexOf('</w:tr>', i);
    if (r0 >= 0 && r1 > r0) {
      let row = x.slice(r0, r1);
      row = row.replace(/<w:trHeight[^>]*\/>/, '<w:trHeight w:hRule="exact" w:val="380"/>');
      row = row.replace(/(<w:tc>(?:(?!<\/w:tc>)[\s\S])*?<w:top w:val="single"(?:(?!<\/w:tc>)[\s\S])*?<\/w:tc>)/g, tc => tc
        .replace(/<w:shd ([^>]*)\/><\/w:tcPr>/, '<w:shd $1/><w:vAlign w:val="center"/></w:tcPr>')
        .replace(/<w:spacing w:after="0" w:line="240" w:lineRule="auto"\/>/g, '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>')
        .replace(/<w:rFonts ([^>]*)\/><w:sz /g, '<w:rFonts $1/><w:b/><w:sz '));
      x = x.slice(0, r0) + row + x.slice(r1);
    }
  }
  x = remplacer(x, { s: 0, e: C(1, 0, 0)?.s || x.length }, /Dernier Doc12[^_]*(_\s*_\s*\/\s*_\s*_\s*\/\s*20\s*_\s*_)/, d.dernier_doc12);

  // Établissement
  const type = String(etab.type_po || '').toUpperCase();
  if (type === 'WBE') x = cocher(x, CASES.wbe);
  else if (type) {
    x = cocher(x, CASES.subventionne);
    x = cocher(x, String(etab.sous_type || '').toLowerCase() === 'officiel' ? CASES.officiel : CASES.libre);
  }
  x = grille(x, 3, 0, 0, etab.num_ecot, 10);
  x = grille(x, 4, 0, 0, etab.num_fase, 5);
  x = ecrireCellule(x, 2, 4, 1, etab.po_nom);
  x = ecrireCellule(x, 2, 5, 1, etab.etab_nom);
  x = ecrireCellule(x, 2, 6, 1, etab.adresse);
  const local = v => String(v || '').replace(/@.*$/, '');
  x = remplacer(x, C(2, 7, 1), /ec(\s+)@/, ` ${local(etab.email_ec)} `);
  x = remplacer(x, C(2, 8, 1), /po(\s+)@/, ` ${local(etab.email_po)} `);
  x = ajouter(x, C(2, 4, 3), /Nom\s*:/, etab.gest_nom);
  x = ajouter(x, C(2, 5, 3), /Prénom\s*:/, etab.gest_prenom);
  x = ajouter(x, C(2, 6, 3), /Qualité\s*:/, etab.gest_qualite);
  x = ajouter(x, C(2, 7, 3), /Tél/, etab.gest_tel);
  x = ajouter(x, C(2, 8, 3), /E-mail/, etab.gest_email);

  // Membre du personnel
  x = grille(x, 6, 0, 0, d.matricule, 11);
  x = remplacer(x, C(5, 1, 0), /NOM\s*:\s*([….]+)/, d.prof_nom ? ` ${d.prof_nom}` : null, { run: { sz: 20, bold: true } });
  x = remplacer(x, C(5, 1, 0), /Prénom\s*:\s*([….]+)/, d.prof_prenom ? ` ${d.prof_prenom}` : null, { run: { sz: 20 } });
  x = ajouter(x, C(5, 2, 1), /^\s*1\)\s*$/, d.titre1);
  x = ajouter(x, C(5, 2, 1), /^\s*2\)\s*$/, d.titre2);
  if (d.derogation_titre) x = cocher(x, CASES.derogation);
  if (d.transitoire_baesi) x = cocher(x, CASES.baesi);
  if (CASES.statut[d.statut] != null) x = cocher(x, CASES.statut[d.statut]);

  // Cumul, transmission tardive, jours
  for (const k of ['pas_cumul', 'transmission_tardive', 'prest_sec', 'prest_sup', 'prest_exp', 'prest_acs', 'cumul_a2']) {
    if (d[k]) x = cocher(x, CASES[k]);
  }
  if (CASES.jours[Number(d.jours)] != null) x = cocher(x, CASES.jours[Number(d.jours)]);

  // Événement
  x = remplacer(x, C(8, 1, 0), DATE, d.date_evenement, { run: { sz: 22 } });
  x = ecrireSemaines();
  function ecrireSemaines() {
    if (!d.semaines) return x;
    // La case des semaines est un cadre à droite du libellé : on écrit après.
    return ajouter(x, C(8, 1, 1), /Semaines de fonctionnement/, String(d.semaines));
  }
  const iMv = MOUVEMENTS.findIndex(m => norm(m) === norm(d.type_evenement));
  if (iMv >= 0) x = cocher(x, CASES.mouvement[iMv]);
  else if (norm(d.type_evenement) === 'Autres') {
    x = cocher(x, CASES.mouvement_autres);
    x = remplacer(x, C(9, 1, 2), POINTS, d.type_evenement_autres, { apres: /Autres/ });
  }
  const justifs = (d.justifs || (d.justif ? [d.justif] : [])).map(norm);
  JUSTIFICATIONS.forEach((j, i) => { if (justifs.includes(norm(j))) x = cocher(x, CASES.justifs[i]); });
  if (justifs.includes('Autres')) {
    const row = tableaux(x)[9]?.rows[1] || [];
    x = remplacer(x, row[row.length - 1], POINTS, d.justif_autres, { apres: /Autres/ });
  }
  const iAbs = TYPE_ABSENCE.findIndex(a => norm(a) === norm(d.type_absence));
  if (iAbs >= 0) {
    x = cocher(x, CASES.absence[iAbs]);
    const row = tableaux(x)[9]?.rows[2] || [];
    const celMotif = row.find(c => /Motif de l/.test(paragraphes(x, c.s, c.e).map(p => p.texte).join('')));
    if (celMotif) x = remplacer(x, celMotif, POINTS, d.motif_absence, { apres: /Motif de l/ });
    const celDates = () => (tableaux(x)[9]?.rows[2] || []).find(c => /Date de début/.test(paragraphes(x, c.s, c.e).map(p => p.texte).join('')));
    if (celDates()) x = remplacer(x, celDates(), /Date de début[^_]*(_\s*_\s*\/\s*_\s*_\s*\/\s*20\s*_\s*_)/, d.date_debut_absence);
    if (celDates()) x = remplacer(x, celDates(), /Date de fin[^_]*(_\s*_\s*\/\s*_\s*_\s*\/\s*20\s*_\s*_)/, d.date_fin_absence);
  }

  // Observations : dans le cadre qui porte le libellé (T10), sous celui-ci.
  // T11 est un cadre vide en tête de la page 2 — y écrire faisait passer
  // l'observation sur l'autre page.
  if (d.observations) {
    const cel = cellule(x, 10, 0, 0);
    const ps = cel ? paragraphes(x, cel.s, cel.e) : [];
    const k = ps.findIndex(p => /Situation ancienne/.test(p.texte));
    const cible = ps.slice(k + 1).find(p => !p.texte.trim());
    if (cible) {
      const lignes = String(d.observations).split('\n');
      x = episser(x, cible, 0, 0, '\u0000');
      x = x.replace(/<w:t xml:space="preserve">\u0000<\/w:t>/,
        lignes.map((l, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(l)}</w:t>`).join(''));
    }
  }

  // Page 2 (modèle du 27/03/2026) : matricule, NOM et prénom du membre du
  // personnel, puis ECOT et FASE — la page 2 se lit seule à l'Administration.
  x = grille(x, 13, 0, 0, d.matricule, 11);
  x = remplacer(x, C(12, 0, 0), /NOM\s*:\s*([….]+)/, d.prof_nom ? ` ${d.prof_nom}` : null, { run: { sz: 20, bold: true } });
  x = remplacer(x, C(12, 0, 0), /Prénom\s*:\s*([….]+)/, d.prof_prenom ? ` ${d.prof_prenom}` : null, { run: { sz: 20 } });
  x = grille(x, 14, 0, 0, etab.num_ecot, 10);
  x = grille(x, 15, 0, 0, etab.num_fase, 5);

  // Attributions : 18 lignes dans le modèle ; au-delà, on en ajoute sur le
  // même dessin — tronquer ferait partir un document faux sans le dire.
  const attrs = (d.attributions || []).filter(a => a && (a.ue || a.denomination || a.nb_periodes));
  if (attrs.length > 18) {
    const tb = tableaux(x)[16];
    const derniere = tb.rows[18];
    const debutLigne = debutLigne(x, derniere[0].s);
    const finLigne = x.indexOf('</w:tr>', derniere.at(-1).e) + '</w:tr>'.length;
    const gabarit = x.slice(debutLigne, finLigne);
    x = x.slice(0, finLigne) + gabarit.repeat(attrs.length - 18) + x.slice(finLigne);
  }
  const COL = ['ue', 'f', 'denomination', 'cla', 'periode_occ', 'tctl', 'nb_periodes', 'titre', 'sit_adm', 'di', 'oe'];
  attrs.forEach((a, i) => COL.forEach((k, c) => { x = ecrireCellule(x, 16, 1 + i, c, a[k]); }));

  // Attributions actuelles : le total par classification et TC/TL.
  const tot = {};
  for (const a of attrs) {
    const cle = `${a.cla || '—'}|${a.tctl || '—'}`;
    tot[cle] = (tot[cle] || 0) + (Number(a.nb_periodes) || 0);
  }
  const cles = Object.keys(tot);
  if (cles.length) {
    x = ecrireCellule(x, 17, 2, 0, cles.map(k => k.split('|')[0]).join('\n'));
    x = ecrireCellule(x, 17, 2, 1, cles.map(k => k.split('|')[1]).join('\n'));
    x = ecrireCellule(x, 17, 2, 2, cles.map(k => String(tot[k])).join('\n'));
  }

  // Attributions du Doc12 précédent : sa date et son total par classification et TC/TL.
  if (d.precedent) {
    x = remplacer(x, cellule(x, 17, 0, 1), DATE, d.precedent.date || d.dernier_doc12);
    const tp = {};
    for (const a of d.precedent.attributions || []) {
      const cle = `${a.cla || '—'}|${a.tctl || '—'}`;
      tp[cle] = (tp[cle] || 0) + (Number(a.nb_periodes) || 0);
    }
    const kp = Object.keys(tp);
    if (kp.length) {
      x = ecrireCellule(x, 17, 2, 3, kp.map(k => k.split('|')[0]).join('\n'));
      x = ecrireCellule(x, 17, 2, 4, kp.map(k => k.split('|')[1]).join('\n'));
      x = ecrireCellule(x, 17, 2, 5, kp.map(k => String(tp[k])).join('\n'));
    }
  }

  // Les signatures (optionnelles) : les noms du membre et du directeur, la date du jour pour le Pouvoir organisateur.
  x = remplacer(x, cellule(x, 19, 2, 1), /NOM\s*:\s*([….]+)/, d.prof_nom ? ` ${String(d.prof_nom).toUpperCase()} ` : null);
  x = remplacer(x, cellule(x, 19, 2, 1), /Prénom\s*:\s*([….]+)/, d.prof_prenom ? ` ${d.prof_prenom} ` : null);
  if (d.directeur) {
    x = remplacer(x, cellule(x, 19, 2, 2), /NOM\s*:\s*([….]+)/, ` ${d.directeur.nom} `);
    x = remplacer(x, cellule(x, 19, 2, 2), /Prénom\s*:\s*([….]+)/, ` ${d.directeur.prenom} `);
    x = remplacer(x, cellule(x, 19, 2, 2), /Qualité\s*:\s*([….]+)/, ` ${d.directeur.qualite} `);
  }
  // La date du Pouvoir organisateur : le jour où la pièce est produite (heure de Bruxelles).
  {
    const auj = new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
    x = remplacer(x, cellule(x, 19, 2, 2), DATE, auj);
  }

  // Origine de l'événement : les MDP remplacés
  (d.oe_slots || []).slice(0, 4).forEach((o, i) => {
    if (!o) return;
    const cel = () => cellule(x, 18, 1 + i, 1);
    x = remplacer(x, cel(), /N° Mat\s*:\s*((?:_\s*){11})/, o.num_mat ? `${o.num_mat} ` : null);
    x = remplacer(x, cel(), /Nom, prénom\s*:\s*([….]+)/, o.nom_prenom ? ` ${o.nom_prenom}` : null);
    x = remplacer(x, cel(), /Motif de remplacement\s*:\s*([….]+)/, o.motif ? ` ${o.motif}` : null);
    const dF = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : v; };
    x = remplacer(x, cel(), /du\s*(_\s*_\s*\/\s*_\s*_\s*\/\s*20\s*_\s*_)/, dF(o.date_debut));
    x = remplacer(x, cel(), /au\s*(_\s*_\s*\/\s*_\s*_\s*\/\s*20\s*_\s*_)/, dF(o.date_fin));
    if (o.type === 'D') x = cocher(x, CASES.oe[i][0]);
    if (o.type === 'T') x = cocher(x, CASES.oe[i][1]);
  });

  x = mettreEnPage(x, attrs.length);
  x = alignerCadres(x);
  x = unePolice(x);
  zip.file('word/document.xml', noircirWord(x));
  // La police par défaut du modèle (styles) passe aussi en Calibri : un texte sans police propre n'y échappe pas.
  const st = await zip.file('word/styles.xml')?.async('string');
  if (st) zip.file('word/styles.xml', unePolice(st));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export default remplirModeleOfficiel;

// Les outils d'écriture servent aussi aux autres formulaires de la circulaire
// 9760 (formulairesFWB.js) : une seule façon d'écrire dans un Word officiel.
export { debutLigne, tableaux, cellule, paragraphes, episser, remplacer, ajouter, ecrireCellule, grille, cocher, esc };
