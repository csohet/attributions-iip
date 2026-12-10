// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES DEUX PIÈCES D'UNE MICROCERTIFICATION, AU MODÈLE WORD DU KIT (« Modèles — Attestation et Supplément Europass ») :
 *  - l'ATTESTATION, A4 PAYSAGE, sans cadre : logo de l'établissement à gauche, logo « Enseignement pour Adultes » et
 *    « Communauté française de Belgique · Attestation de microcertification » à droite ; le texte du modèle ; l'intitulé en
 *    grand, souligné d'un trait marine court ; les quatre signatures, nom sous un filet ; au pied, l'identité de
 *    l'établissement et la case « Identifiant du document » qui porte le QR de vérification ;
 *  - le SUPPLÉMENT EUROPASS, A4 PORTRAIT : logo Europass, « Belgique · FWB · Enseignement pour adultes », puis les sept
 *    rubriques sur bandeaux bleu pâle, les modes d'obtention en tableau, « Pour de plus amples informations », la signature
 *    et la note (*).
 * Chaque pièce se rend à part (deux formats de page), puis tout se réunit en un PDF (pdf-lib).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const image = nom => { try { return `data:image/png;base64,${fs.readFileSync(path.join(ICI, '../../assets/microcertification', nom)).toString('base64')}`; } catch { return ''; } };
const LOGO_EA = image('enseignement-adultes.png');
const LOGO_EUROPASS = image('europass.png');

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fr = x => (x ? String(x).slice(0, 10).split('-').reverse().join('/') : '……');
const virgule = n => String(n).replace('.', ',');

const COMMUN = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #2B3440; }
  img { display: block; }
  table.cadre { width: 100%; border-collapse: collapse; } table.cadre > tbody > tr > td, table.cadre > tfoot > tr > td { padding: 0; }
  .pied { position: fixed; left: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 4mm;
          border-top: .3mm solid #9FB3C6; padding-top: 2.2mm; font-size: 7pt; color: #5B6B7C; line-height: 1.45; }
  .pied .pl { height: 8mm; } .pied .pid { flex: 1; } .pied b { color: #001A70; }
  .pied .ident { display: flex; align-items: center; gap: 2.5mm; border: .3mm solid #D9E3EC; padding: 1.5mm 2mm; }
  .pied .ident .t { font-size: 6.5pt; text-transform: uppercase; letter-spacing: .06em; color: #5B7FA6; font-weight: 700; }
  .pied .ident .n { font-size: 8pt; color: #001A70; font-weight: 700; }
  .pied .qr svg { width: 15mm; height: 15mm; display: block; }
  .pied .spec { width: 15mm; height: 15mm; border: .3mm dashed #9FB3C6; font-size: 5.5pt; color: #8A9AAB; display: flex; align-items: center; justify-content: center; text-align: center; }`;

function pied(etab, logo, numero, reference, qr) {
  const l1 = [`<b>${esc(etab.nom || '')}</b>`, etab.matricule && `Matricule ${esc(etab.matricule)}`, etab.fase && `FASE ${esc(etab.fase)}`].filter(Boolean).join(' • ');
  const l2 = [etab.adresse && esc(etab.adresse), etab.tel && `T. ${esc(etab.tel)}`, etab.site && esc(etab.site)].filter(Boolean).join(' • ');
  return `<div class="pied">${logo ? `<img class="pl" src="${logo}" alt="">` : ''}<div class="pid">${l1}<br>${l2}</div>
    <div class="ident"><div><div class="t">Identifiant du document</div><div class="n">N° ${esc(numero)}</div>
      <div style="font-size:6.5pt;color:#8A9AAB">${qr ? `réf. ${esc(reference)} — scannez pour vérifier` : 'spécimen — sans valeur'}</div></div>
      ${qr ? `<div class="qr">${qr}</div>` : '<div class="spec">SPÉCIMEN</div>'}</div></div>`;
}

/** L'attestation d'un apprenant : un document HTML complet, A4 paysage. */
export function htmlAttestation(c, a) {
  const { etab, logo, signature, cachet, annee, codes, domaine, intitule, superieur, president, qr } = c;
  const ne = a.sexe === 'F' ? 'née' : a.sexe === 'M' ? 'né' : 'né·e';
  const att = a.attestation;
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Attestation de microcertification</title><style>${COMMUN}
  @page { size: A4 landscape; margin: 12mm 18.5mm 8mm 18.5mm; }
  .tete { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6mm; }
  .tete .le { height: 18mm; max-width: 60mm; object-fit: contain; }
  .tete .dr { text-align: right; }
  .tete .ea { height: 9.5mm; margin-left: auto; margin-bottom: 2.5mm; }
  .tete .cf { font-size: 10pt; color: #2B3440; }
  .tete .ti { font-size: 19pt; font-weight: 700; color: #001A70; margin: .6mm 0; }
  .tete .ni { font-size: 9.5pt; color: #5B6B7C; }
  p { font-size: 10.5pt; line-height: 1.42; margin: 0 0 2.4mm; }
  .vu { font-size: 9.5pt; color: #3A4553; }
  .b { font-weight: 700; }
  .intitule { font-size: 17pt; font-weight: 700; color: #001A70; text-transform: uppercase; margin: 3.5mm 0 1.6mm; }
  .barre { width: 26mm; height: 1.2mm; background: #001A70; margin-bottom: 3.5mm; }
  .sig { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0 8mm; margin-top: 4mm; text-align: center; font-size: 9.5pt; }
  .sig .z { height: 19mm; display: flex; align-items: center; justify-content: center; }
  .sig .z img { max-height: 18mm; max-width: 100%; }
  .sig .nm { border-top: .35mm solid #9FB3C6; padding-top: 1.4mm; font-weight: 700; color: #001A70; }
  </style></head><body><table class="cadre"><tfoot><tr><td><div style="height:24mm"></div></td></tr></tfoot><tbody><tr><td>
  <div class="tete">${logo ? `<img class="le" src="${logo}" alt="">` : '<div></div>'}
    <div class="dr">${LOGO_EA ? `<img class="ea" src="${LOGO_EA}" alt="Enseignement pour Adultes">` : ''}
      <div class="cf">Communauté française de Belgique</div><div class="ti">Attestation de microcertification</div>
      <div class="ni">Enseignement ${superieur ? 'supérieur' : 'secondaire'} pour adultes</div></div></div>
  <p class="vu">Vu le décret du 16 avril 1991 organisant l’Enseignement pour Adultes ;<br>Vu la Recommandation du Conseil de l’Union européenne du 16 juin 2022 relative à une approche européenne des microcertifications (2022/C 243/02) ;</p>
  <p>Nous, Président·e et Membres du jury chargé de l’évaluation, déclarons que</p>
  <p class="b">${esc(String(a.nom || '').toUpperCase())} ${esc(a.prenom || '')}${a.sexe ? ` (${esc(a.sexe)})` : ''}, ${ne} à ${esc(a.lieu_naissance || '……')}${a.pays_naissance ? ` (${esc(a.pays_naissance)})` : ''}, le ${fr(a.naissance)},</p>
  <p class="b">a suivi les activités d’apprentissage du ou des dossiers pédagogiques ${esc(codes)}, domaine « ${esc(domaine)} », organisées par ${esc(etab.nom || '')}, a satisfait à l’évaluation de l’ensemble des acquis d’apprentissage et obtient, en l’année ${esc(annee)}, la microcertification ${esc(att.numero)} :</p>
  <div class="intitule">${esc(intitule)}</div><div class="barre"></div>
  <p>Épreuve réussie.</p>
  <p class="b">En foi de quoi, nous lui avons délivré la présente attestation. Les acquis d’apprentissage, le niveau, la charge de travail, la forme de participation, le type d’évaluation et l’assurance qualité sont détaillés dans le Supplément Europass qui l’accompagne. Cette attestation n’atteste d’aucun grade académique.</p>
  <p>Fait à ${esc(etab.ville || '')}, le ${fr(att.delivree_le)}.</p>
  <div class="sig">
    <div>Le / La Président·e<br>du jury,</div><div>Le Directeur / La Directrice<br>de ${esc(etab.nom || '')},</div><div>Cachet<br>de l’établissement</div><div>Le / La titulaire,</div>
    <div class="z"></div><div class="z">${signature ? `<img src="${signature}" alt="">` : ''}</div><div class="z">${cachet ? `<img src="${cachet}" alt="">` : ''}</div><div class="z"></div>
    <div class="nm">${esc(president || '')}</div><div class="nm">${esc(etab.directeur || '')}</div><div></div><div class="nm">${esc(a.prenom || '')} ${esc(String(a.nom || '').toUpperCase())}</div>
  </div>
  </td></tr></tbody></table>
  ${pied(etab, logo, att.numero, att.reference, qr)}
  </body></html>`;
}

/** Le Supplément Europass d'un apprenant : un document HTML complet, A4 portrait. */
export function htmlSupplement(c, a) {
  const { etab, logo, signature, cachet, codes, intitule, d, ch, ues, qr } = c;
  const C = d.volet_c || {}, E = d.europe || {}, A = d.volet_a || {};
  const att = a.attestation;
  const MODE = { presentiel: 'Présentiel', distanciel: 'À distance', hybride: 'Hybride (présentiel et à distance)' }[C.mode] || '—';
  const rub = (n, t) => `<div class="rub">${n}.&nbsp;&nbsp;${esc(t)}</div>`;
  const champ = (l, v) => `<div class="lb">${esc(l)}</div><div class="vl">${v}</div>`;
  const acquisParUE = ues.length ? ues.map(u => `<div class="ue">${esc(/^UE\b/.test(u.code || '') ? u.code : `UE ${u.code || ''}`)} — ${esc(u.libelle || '')}</div><ul>${u.acquis.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')
    : `<ul>${(C.acquis || []).filter(x => String(x).trim()).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const pct = (h, t) => (h != null && t ? `${Math.round((h / t) * 100)} %` : '—');
  const heures = h => (h != null ? `${virgule(h)} h` : '—');
  const trans = (a.transversales || []).length ? `<div class="lb" style="margin-top:2mm">Compétences transversales attestées</div><div class="vl">${a.transversales.map(esc).join(' · ')}</div>` : '';
  const esco = (d.esco?.competences || []).length ? `<div class="lb" style="margin-top:2mm">Correspondance avec la classification européenne ESCO</div><div class="vl">${d.esco.competences.map(x => esc(x.titre)).join(' · ')}</div>` : '';
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Supplément Europass</title><style>${COMMUN}
  @page { size: A4 portrait; margin: 14mm 17.6mm 8mm 17.6mm; }
  .tete { display: flex; justify-content: space-between; align-items: center; border-bottom: .55mm solid #001A70; padding-bottom: 2.5mm; margin-bottom: 4mm; }
  .tete img { height: 9.5mm; }
  .tete .dr { text-align: right; font-size: 7.5pt; color: #5B6B7C; line-height: 1.35; } .tete .dr b { color: #001A70; font-size: 8.5pt; }
  h1 { font-size: 17pt; color: #001A70; margin: 0 0 1mm; }
  .sous { font-size: 9pt; color: #5B6B7C; margin-bottom: 4mm; }
  .rub { background: #EEF4FA; border: .3mm solid #D9E3EC; color: #2A7DB8; font-weight: 700; font-size: 9pt; text-transform: uppercase; padding: 1.6mm 2.5mm; margin: 4mm 0 2mm; break-after: avoid; }
  .vl { font-size: 9.5pt; line-height: 1.45; margin-bottom: 1.5mm; }
  .lb { font-size: 8pt; font-weight: 700; color: #5B7FA6; margin-top: 1.2mm; }
  .note { font-size: 7.5pt; color: #8A9AAB; }
  .ue { font-size: 9pt; font-weight: 700; color: #001A70; margin-top: 1.5mm; }
  ul { margin: 1mm 0 1.5mm; padding-left: 5mm; font-size: 9.5pt; line-height: 1.42; } li::marker { color: #3A97C9; }
  table { width: 100%; border-collapse: collapse; font-size: 9pt; margin: 1mm 0 2mm; }
  th { background: #001A70; color: #fff; font-size: 8pt; text-align: left; padding: 1.6mm 2mm; }
  td { border-bottom: .3mm solid #D9E3EC; padding: 1.5mm 2mm; } td.r, th.r { text-align: right; }
  tr.t td { font-weight: 700; color: #001A70; border-bottom: .5mm solid #001A70; }
  .info { background: #EEF4FA; color: #001A70; font-weight: 700; font-size: 9pt; padding: 1.6mm 2.5mm; margin-top: 5mm; }
  .sig { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 4mm; font-size: 9.5pt; color: #5B6B7C; break-inside: avoid; }
  .sig img { max-height: 17mm; }
  .fin { font-size: 7pt; color: #001A70; font-weight: 700; margin-top: 4mm; line-height: 1.4; break-inside: avoid; }
  </style></head><body><table class="cadre"><tfoot><tr><td><div style="height:24mm"></div></td></tr></tfoot><tbody><tr><td>
  <div class="tete">${LOGO_EUROPASS ? `<img src="${LOGO_EUROPASS}" alt="Europass">` : '<b>Europass</b>'}
    <div class="dr"><b>BELGIQUE</b><br>FÉDÉRATION WALLONIE-BRUXELLES<br>ENSEIGNEMENT POUR ADULTES</div></div>
  <h1>SUPPLÉMENT DESCRIPTIF DE LA MICROCERTIFICATION (*)</h1>
  <div class="sous">Microcertification ${esc(att.numero)} — accompagne l’attestation n° ${esc(att.numero)}</div>
  ${rub(1, 'Intitulé de la microcertification (1)')}<div class="vl">${esc(intitule)}</div>
  ${rub(2, 'Traduction de l’intitulé de la microcertification (2)')}<div class="vl">${esc(E.intitule_en || '—')}</div><div class="note">Cette traduction n’a pas de valeur légale.</div>
  ${rub(3, 'Profil des aptitudes et compétences')}<div class="vl" style="color:#5B6B7C">Acquis d’apprentissage, par unité d’enseignement constitutive : à l’issue de la microcertification, le ou la titulaire est capable de :</div>
  ${acquisParUE}${trans}${esco}
  ${rub(4, 'Éventail des professions accessibles au détenteur de la microcertification (3)')}<div class="vl">${esc(E.professions || '—')}</div>
  ${(d.esco?.metiers || []).length ? `<div class="lb">Métiers ESCO</div><div class="vl">${d.esco.metiers.map(x => esc(x.titre)).join(' · ')}</div>` : ''}
  ${rub(5, 'Base officielle de la microcertification')}
  ${champ('Nom et statut de l’organisme délivrant la microcertification', `${esc(etab.nom || '')}, établissement d’enseignement pour adultes subventionné par la Fédération Wallonie-Bruxelles${etab.matricule ? ` — matricule ${esc(etab.matricule)}` : ''}`)}
  ${champ('Nom et statut de l’autorité nationale / régionale chargée de la reconnaissance', 'Fédération Wallonie-Bruxelles — Direction de l’Enseignement pour adultes')}
  ${champ('Niveau de la microcertification (national ou international)', esc([E.niveau_cfc && `CFC niveau ${E.niveau_cfc}`, E.niveau_cec && `CEC niveau ${E.niveau_cec}`].filter(Boolean).join(' · ') || 'non positionné'))}
  ${champ('Barème de notation / conditions d’octroi', esc(C.conditions_reussite || 'Réussite de l’épreuve finale portant sur tous les acquis d’apprentissage.'))}
  ${champ('Accès au niveau suivant d’enseignement / de formation', esc(E.empilabilite || '—'))}
  ${champ('Accords internationaux', esc(E.accords || 'néant'))}
  ${champ('Base légale', `Décret du 16 avril 1991 organisant l’Enseignement pour Adultes ; Recommandation du Conseil de l’UE du 16 juin 2022 (2022/C 243/02) ; dossiers pédagogiques des unités d’enseignement ${esc(codes)}.`)}
  ${rub(6, 'Modes d’obtention du certificat officiellement reconnus')}
  <table><thead><tr><th>Description de l’enseignement et de la formation reçus</th><th class="r">Part du programme (%)</th><th class="r">Durée (heures · périodes)</th></tr></thead><tbody>
    <tr><td>Enseignement et formation dispensés dans l’établissement</td><td class="r">${pct(ch.contact, ch.total)}</td><td class="r">${ch.contact != null ? `${heures(ch.contact)} · ${ch.periodes} périodes` : '—'}</td></tr>
    <tr><td>Formation sur le lieu de travail (stage, activités professionnelles)</td><td class="r">—</td><td class="r">—</td></tr>
    <tr><td>Travail personnel, étude comprise</td><td class="r">${pct(ch.autonome, ch.total)}</td><td class="r">${heures(ch.autonome)}</td></tr>
    <tr><td>Validation des acquis non formels ou informels</td><td class="r">—</td><td class="r">—</td></tr>
    <tr class="t"><td>Durée totale de l’enseignement et de la formation conduisant à la microcertification</td><td class="r">100 %</td><td class="r">${heures(ch.total)}</td></tr>
  </tbody></table>
  ${champ('Crédits ECTS', ch.superieur && ch.ects != null ? virgule(ch.ects) : 'non applicable (enseignement secondaire)')}
  ${champ('Forme de participation', esc(MODE))}
  ${champ('Type d’évaluation', esc(C.type_evaluation || '—'))}
  ${champ('Assurance qualité', esc(C.assurance_qualite || '—'))}
  ${champ('Conditions d’admission requises', esc(C.prerequis || '—'))}
  ${rub(7, 'Informations complémentaires')}
  <div class="vl">${A.partenaire ? `Formation organisée en partenariat avec ${esc(A.partenaire)}. ` : ''}Langue d’enseignement : ${esc(E.langue || 'français')}.${E.informations ? ` ${esc(E.informations)}` : ''}</div>
  <div class="vl" style="color:#001A70;font-weight:700">Dossiers pédagogiques de référence : ${esc(codes)} — disponibles sur demande auprès de l’établissement.</div>
  <div class="info">POUR DE PLUS AMPLES INFORMATIONS</div>
  <div class="vl" style="margin-top:1.5mm">Description du système de certification de la Fédération Wallonie-Bruxelles et cadre européen des certifications : europass.europa.eu</div>
  <div class="sig"><div>Fait à ${esc(etab.ville || '')}, le ${fr(att.delivree_le)}<br><br>${cachet ? `<img src="${cachet}" alt="">` : ''}Cachet de l’établissement</div>
    <div style="text-align:center">${signature ? `<img src="${signature}" alt="" style="margin:0 auto">` : ''}<b style="color:#001A70">${esc(etab.directeur || '')}</b><br>Directeur / Directrice — signature</div></div>
  <div class="fin">(*) Note explicative : ce document est conçu pour fournir des informations complémentaires sur le certificat ; il n’a en lui-même aucune valeur légale. Le format de la description est basé sur la Résolution du Conseil 93/C 49/01 du 3 décembre 1992 relative à la transparence des qualifications et sur la Décision (UE) 2018/646 relative à Europass.<br>(1) Dans la langue d’origine.&nbsp;&nbsp;&nbsp;(2) Le cas échéant.&nbsp;&nbsp;&nbsp;(3) Le cas échéant.<br><span style="color:#71777F;font-weight:400">Pour plus d’informations sur Europass : europass.europa.eu</span></div>
  </td></tr></tbody></table>
  ${pied(etab, logo, att.numero, att.reference, qr)}
  </body></html>`;
}

/* POUR UN SPÉCIMEN (le modèle, un apprenant d'essai), NI LA VRAIE SIGNATURE NI LE VRAI CACHET : une signature et un cachet
   inventés, et des noms d'exemple. Une pièce d'essai ne doit jamais pouvoir passer pour une vraie. */
const svgUrl = svg => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
export const SIGNATURE_FICTIVE = svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="220" height="90" viewBox="0 0 220 90">
  <path d="M12 62 C 30 20, 44 18, 40 52 S 58 78, 70 40 S 92 14, 96 50 S 110 70, 124 38 C 132 22, 140 30, 136 50 C 133 64, 150 62, 162 44 S 186 30, 206 36"
    fill="none" stroke="#1F3A8A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M60 72 C 100 66, 150 64, 196 58" fill="none" stroke="#1F3A8A" stroke-width="1.6" stroke-linecap="round"/></svg>`);
export const CACHET_FICTIF = svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
  <defs><path id="h" d="M 80 80 m -58 0 a 58 58 0 1 1 116 0"/><path id="b" d="M 80 80 m -50 0 a 50 50 0 1 0 100 0"/></defs>
  <g fill="none" stroke="#7A3EA8" opacity=".85"><circle cx="80" cy="80" r="72" stroke-width="3"/><circle cx="80" cy="80" r="44" stroke-width="1.5"/></g>
  <g fill="#7A3EA8" opacity=".85" font-family="Arial, sans-serif" font-weight="700">
    <text font-size="12.5" letter-spacing="2"><textPath href="#h" startOffset="50%" text-anchor="middle">ÉTABLISSEMENT D’EXEMPLE</textPath></text>
    <text font-size="11" letter-spacing="2"><textPath href="#b" startOffset="50%" text-anchor="middle">ESSAI · SANS VALEUR</textPath></text>
    <text x="80" y="76" font-size="15" text-anchor="middle">SPÉCIMEN</text><text x="80" y="94" font-size="10" text-anchor="middle">CACHET FICTIF</text></g></svg>`);
export const NOMS_FICTIFS = { directeur: 'Claude EXEMPLE', president: 'Dominique EXEMPLE' };
