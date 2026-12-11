// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * contrat_preview.js — Génère un aperçu HTML du contrat
 * Le template HTML est stocké dans lucie_config (clé contrat_template).
 * Si absent, utilise le template par défaut intégré.
 */

import { piedDocument } from '../routes/parametres.js';
import { logoCourant, signatureCourante } from '../lib/identite.js';

const JOURS_FR = ['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
const MOIS_FR  = ['janvier','février','mars','avril','mai','juin',
                  'juillet','août','septembre','octobre','novembre','décembre'];

function dateLongue(s) {
  if (!s) return '__________';
  const d = new Date(s + 'T12:00:00');
  return `${JOURS_FR[d.getDay()]} ${d.getDate()} ${MOIS_FR[d.getMonth()]} ${d.getFullYear()}`;
}

/** Retourne le template HTML par défaut (avec placeholders {{variable}}) */
export function genererTemplate() {
  return `<!DOCTYPE html>
<html lang="fr"><head>
<meta charset="utf-8">
<title>Contrat de travail</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: Inter, Arial, sans-serif; font-size: 9pt; color: #1E2D3D; background: white; }
  .page-table { width: 100%; border-collapse: collapse; }
  .page-table > tfoot { display: table-footer-group; }
  .page-table > tbody { display: table-row-group; }
  .page { max-width: 178mm; margin: 0 auto; padding: 0; }
  /* UNE SEULE BANDE CAMPUS : bloc pâle, filet marine à gauche et en angle en haut ; elle porte le titre et les deux parties. */
  .bande { position: relative; background: #EEF4FA; border-left: 1.2pt solid #002855; padding: 6mm 7mm 5mm 8mm; margin: 0 0 5mm; }
  .bande::before { content: ""; position: absolute; left: -1.2pt; top: 0; width: 30mm; border-top: 1.2pt solid #002855; }
  .bande .haut { display: flex; justify-content: space-between; align-items: flex-start; gap: 8mm; margin-bottom: 5mm; }
  .bande .k { font-size: 6.8pt; font-weight: 700; letter-spacing: .25em; text-transform: uppercase; color: #0E7EC8; margin-bottom: 1.5mm; }
  .bande .t { font-size: 17pt; font-weight: 700; color: #002855; line-height: 1.15; margin-bottom: 2mm; }
  .bande .s { font-size: 9pt; color: #5E6B7A; }
  .bande .haut img { height: 13mm; width: auto; flex: none; mix-blend-mode: multiply; }   /* un logo à fond blanc prend la couleur de la bande */
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; border-top: 0.6pt solid #C9D6E3; padding-top: 4mm; }
  .partie-label { font-size: 6.8pt; font-weight: 700; color: #0E7EC8; text-transform: uppercase; letter-spacing: .18em; margin-bottom: 1.2mm; }
  .partie-nom { font-weight: 700; font-size: 10pt; color: #002855; }
  .partie-detail { font-size: 8pt; color: #3F4652; margin-top: 0.5mm; line-height: 1.5; }
  /* LA CHARGE : un cours par ligne, son dénominateur, son ETP sur l'année et sur sa période ; le total ; la charge de chaque période. */
  table.charge { width: 100%; border-collapse: collapse; margin: 2mm 0 3mm; font-size: 8.4pt; }
  table.charge th { text-align: left; font-size: 6.8pt; letter-spacing: .08em; text-transform: uppercase; color: #5B7FA6; padding: 1.5mm 2mm; border-bottom: 1.2pt solid #002855; }
  table.charge td { padding: 1.6mm 2mm; border-bottom: 0.6pt solid #E4EFF8; vertical-align: top; text-align: left; }
  table.charge td.n, table.charge th.n { text-align: right; white-space: nowrap; }
  table.charge tr.tot td { font-weight: 700; color: #002855; border-top: 1pt solid #002855; border-bottom: 0; }
  table.charge tr { break-inside: avoid; }
  .calc { font-size: 7.8pt; color: #5E6B7A; line-height: 1.5; }
  .article { margin-bottom: 4mm; break-inside: avoid; }
  .article-titre { font-weight: 700; font-size: 10pt; color: #002855; margin-bottom: 1.8mm; padding-bottom: 1.2mm; border-bottom: 0.6pt solid #D9E3EC; }
  .article-corps { padding-left: 0; text-align: justify; }
  .article-corps p { margin-bottom: 1.5mm; line-height: 1.45; }
  ul.refs { padding-left: 5mm; margin: 1mm 0; }
  ul.refs li { margin-bottom: 1mm; line-height: 1.4; }
  .cours-ligne { display: grid; grid-template-columns: 44mm 1fr auto; column-gap: 3mm; align-items: start; margin-bottom: 1mm; font-size: 9pt; text-align: left; }
  .cours-sc { font-weight: bold; color: #002855; text-align: left; }
  .cours-sc .code { font-weight: normal; color: #555; font-family: monospace; font-size: 8.5pt; }
  .cours-nom { text-align: left; }
  .cours-periode { display: block; color: #3F4652; font-size: 8.5pt; }
  .cours-per { color: #666; font-style: italic; white-space: nowrap; text-align: right; }
  .cours-total { font-weight: bold; margin-top: 1.5mm; padding-top: 1.5mm; border-top: 1pt solid #002855; font-size: 9.5pt; color: #002855; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; margin-top: 8mm; padding-top: 4mm; border-top: 0.6pt solid #D9E3EC; break-inside: avoid; }
  .sig-bloc .sig-titre { font-weight: bold; font-size: 9pt; margin-bottom: 3mm; }
  .sig-bloc .sig-zone { height: 18mm; display: flex; align-items: flex-end; }
  .sig-bloc .sig-mention { font-style: italic; font-size: 8pt; color: #666; }
  .sig-bloc .sig-img img { max-height: 18mm; max-width: 55mm; }
  .sig-bloc .sig-nom { font-size: 9pt; border-top: 0.5pt solid #888; padding-top: 1mm; margin-top: 1mm; }
  .mention-date { font-size: 9pt; margin: 3mm 0; }
  .annexes-titre { font-weight: 700; font-size: 10pt; color: #002855; margin-bottom: 3mm; padding-bottom: 1.2mm; border-bottom: 0.6pt solid #D9E3EC; }
  ol.annexes { padding-left: 5mm; margin: 1mm 0; }
  ol.annexes li::marker, ul.refs li::marker { color: #3AA3E6; }
  ol.annexes li { margin-bottom: 1.5mm; line-height: 1.4; font-size: 8.5pt; }
  .footer-iip { margin-top: 8mm; flex-shrink: 0; }
  .footer-iip .logo { height: 10mm; width: auto; opacity: 0.9; display: block; margin-bottom: 2.5mm; }
  .footer-iip .txt { border-top: 0.5pt solid #C9A84C; padding-top: 2.5mm; font-size: 6pt; color: #3F4652; text-align: center; line-height: 1.4; }

  /* Impression : le tfoot (voir HTML plus bas) se répète nativement sur chaque page dans tous les navigateurs */
  @media print {
    @page { size: A4 portrait; margin: 12mm 16mm; }
    body { margin: 0; }
    .page-break { page-break-before: always; }
  }
</style>
</head><body><table class="page-table"><tbody><tr><td><div class="page">

  <div class="bande">
    <div class="haut">
      <div>
        <div class="k">Contrat de travail · Enseignement pour adultes</div>
        <div class="t">Contrat de travail à durée déterminée</div>
        <div class="s">Personnel enseignant · Année académique {{annee}} · établi le {{date_contrat}}</div>
      </div>
      <img src="{{logo_iip}}" alt="">
    </div>
    <div class="parties">
      <div>
        <div class="partie-label">Le Pouvoir organisateur</div>
        <div class="partie-nom">{{po_nom}}</div>
        <div class="partie-detail">
          pour l'{{nom_etab}} (en abrégé {{etab_abrev}})<br>
          Siège social : {{adresse_etab}}<br>
          Matricule FASE : {{num_fase}} · Matricule ETNIC : {{num_ecot}}<br>
          Représenté par <b>{{representant}}</b>
        </div>
      </div>
      <div>
        <div class="partie-label">Le membre du personnel</div>
        <div class="partie-nom">{{nom_prof}}</div>
        <div class="partie-detail">
          {{date_naissance}}<br>
          Nationalité : {{nationalite}}<br>
          {{niss}}<br>
          {{matricule}}<br>
          Domicilié{{e}} : {{adresse_prof}}
        </div>
      </div>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 1 — Emploi(s)</div>
    <div class="article-corps">
      <p>{{texte_art1}}</p>
      {{tableau_charge}}
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 2 — Dispositions applicables</div>
    <div class="article-corps">
      <p>Le présent contrat d'engagement est conclu conformément :</p>
      <ul class="refs">
        <li>au Décret du 1er février 1993 fixant le statut des membres du personnel subsidiés de l'enseignement libre subventionné,</li>
        <li>à la législation en vigueur dans l'enseignement subventionné par la Communauté française.</li>
      </ul>
      <p>Le Pouvoir organisateur, d'une part, et le membre du personnel, d'autre part, déclarent expressément que le présent contrat, les règles complémentaires éventuellement établies par les Commissions Paritaires compétentes et le règlement de travail constituent un tout indivisible.</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 3 — Caractère du réseau</div>
    <div class="article-corps">
      <p>Conformément à l'article 3 § 5 du Décret du 1er février 1993, le Pouvoir organisateur déclare avoir opté pour le réseau libre non confessionnel et conformément à l'article 3 § 6 se déclare de caractère non confessionnel.</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 4 — Projet éducatif et pédagogique</div>
    <div class="article-corps">
      <p>Conformément à l'article 21 du Décret du 1er février 1993, le membre du personnel s'engage à respecter les obligations qui découlent du caractère spécifique du projet éducatif et du projet pédagogique du pouvoir organisateur (voir annexe).</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 5 — Incompatibilités</div>
    <div class="article-corps">
      <p>Conformément aux articles 24 et 25 du 1er février 1993 est déclarée incompatible avec le caractère spécifique du projet éducatif et du projet pédagogique toute occupation qui serait de nature à leur nuire (voir annexe).</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 6 — Situation professionnelle</div>
    <div class="article-corps">
      <p>Le membre du personnel certifie que sa situation professionnelle correspond à celle décrite dans le document « fonctions actuelles » ci-annexé. Il s'engage à avertir le Pouvoir organisateur de toute modification affectant sa situation professionnelle, par écrit dans les trois jours ouvrables. Le Pouvoir organisateur ne peut en aucun cas être tenu responsable d'éventuelles nouvelles modalités de rémunération entraînées par la/les dite(s) modification(s), conformément au statut pécuniaire.</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 7 — Horaire et lieu de travail</div>
    <div class="article-corps">
      <p>Les prestations de travail sont fournies selon l'horaire ci-annexé. Le Pouvoir organisateur se réserve le droit de fixer et/ou de modifier l'horaire d'enseignement ou de travail en fonction des besoins et conformément au règlement de travail. De même, les lieux de cours ou de travail pourront être transférés si nécessaire. Le Pouvoir organisateur veillera à se concerter avec les intéressés préalablement à toute modification. Les mesures à prendre seront appliquées en fonction de l'intérêt tant de l'institution et des étudiants (élèves) que des membres du personnel.</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 8 — Rémunération</div>
    <div class="article-corps">
      <p>Sans préjudice de la responsabilité contractuelle du Pouvoir organisateur et des dispositions légales relatives au paiement de la rémunération, le montant de celle-ci est égal à la subvention-traitement afférente à l'emploi ou aux emplois exercé(s) par le membre du personnel, dont le(s) barème(s) est/sont déterminé(s) par la Communauté française.</p>
      <p>Cette rémunération sera versée directement au membre du personnel par la Communauté française.</p>
      <p>Toute modification de la subvention-traitement décidée par l'autorité publique à la hausse ou à la baisse lie les parties sans que le membre du personnel puisse faire valoir quelque droit que ce soit à l'égard du Pouvoir organisateur.</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 9 — Fin du contrat</div>
    <div class="article-corps">
      <p>Le présent contrat prend fin dans les conditions et selon les modalités définies par les articles 71 à 71nonies du Décret du 1er février 1993 fixant le statut des membres du personnel subsidiés de l'enseignement libre subventionné et/ou selon la législation en vigueur dans l'enseignement subventionné par la Communauté française.</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 10 — Charge de travail</div>
    <div class="article-corps">
      <p>Est annexé à ce contrat le document « contenu des prestations » qui décrit les attendus de l'établissement en termes de charge de travail pour les enseignants. Le membre du personnel accepte la charge de travail qui lui est confiée dans et en dehors de la classe, dans le respect du décret du 1er février 1993.</p>
    </div>
  </div>

  <div class="article">
    <div class="article-titre">Article 11 — Litiges</div>
    <div class="article-corps">
      <p>En cas de litige, seuls les tribunaux du lieu où s'exécute le présent contrat sont compétents.</p>
    </div>
  </div>

  <div class="mention-date">Ainsi établi en double exemplaire, à Bruxelles, le {{date_contrat}}. Chaque partie reconnaissant avoir reçu le sien.</div>
  <div class="signatures">
    <div class="sig-bloc">
      <div class="sig-titre">{{le_travailleur}},</div>
      <div class="sig-zone"><span class="sig-mention">précédé de la mention « lu et approuvé »</span></div>
      <div class="sig-nom">{{nom_prof}}</div>
    </div>
    <div class="sig-bloc">
      <div class="sig-titre">Le représentant du Pouvoir organisateur,</div>
      <div class="sig-zone sig-img">{{signature_representant}}</div>
      <div class="sig-nom">{{representant}}</div>
    </div>
  </div>

  <div class="page-break"></div>
  <div class="annexes-titre">Annexes : 12</div>
  <p style="font-size:8.5pt;margin-bottom:2mm">Ces documents sont disponibles sur le portail, à la disposition des membres du personnel.</p>
  <ol class="annexes">
    <li>un exemplaire du Statut (Décret du 1er février 1993)</li>
    <li>un exemplaire du règlement de travail tel qu'approuvé conformément à la loi du 08-04-65</li>
    <li>un exemplaire du projet éducatif du pouvoir organisateur</li>
    <li>un exemplaire du projet pédagogique et du projet d'établissement</li>
    <li>le document administratif précisant les fonctions actuelles du membre du personnel signataire du contrat de travail (document EA12)</li>
    <li>l'horaire de travail applicable au membre du personnel</li>
    <li>un règlement d'ordre intérieur</li>
    <li>un règlement des études</li>
    <li>un exemplaire des programmes et/ou des référentiels à utiliser</li>
    <li>un document précisant l'endroit où le membre du personnel peut consulter les textes importants régissant l'enseignement en Communauté française (p. ex. décret « mission »)</li>
    <li>un exemplaire des décisions éventuelles de la ou des commissions paritaires compétentes</li>
    <li>Le document intitulé « contenu des prestations ».</li>
  </ol>

  </div></td></tr></tbody>
  <tfoot><tr><td>
  <div class="page">
  <div class="footer-iip pied-lucie">
    <img class="logo" src="{{logo_iip}}" alt="Institut Ilya Prigogine">
    <div class="txt">{{pied_page}}</div>
  </div>
  </div>
  </td></tr></tfoot>
</table></body></html>`;
}

/** Remplace les {{variables}} dans le template avec les données réelles */
/** Les semaines de référence (sur 40) d'une période d'organisation : septembre-décembre = 16, janvier-juin (ou août) = 24, à cheval = 40. */
export function semainesDeReference(debut, fin, annee) {
  if (!debut || !fin) return null;
  const a1 = Number(String(annee || '').slice(0, 4)) || Number(String(debut).slice(0, 4));
  const d = String(debut).slice(0, 10), f = String(fin).slice(0, 10);
  const q1Debut = `${a1}-08-01`, q1Fin = `${a1}-12-31`, q2Debut = `${a1 + 1}-01-01`, q2Fin = `${a1 + 1}-08-31`;
  if (d >= q1Debut && f <= q1Fin) return 16;
  if (d >= q2Debut && f <= q2Fin) return 24;
  return 40;
}

export function genererApercu({ etab, prof, attributions, annee, date_contrat, representant, templateHtml }) {
  let totalCT = 0, totalPP = 0;
  for (const a of attributions) {
    const per = (a.periodes_attribuees||0) + (a.autonomie_attribuee||0);
    if ((a.ct_pp || a.type_cours || '') === 'PP') totalPP += per;
    else totalCT += per;
  }
  const total = totalCT + totalPP;
  const etp   = Math.round((totalCT / 800 + totalPP / 1000) * 100) / 100;
  const estETP = etp >= 1;

  const rep = representant
    || (etab.gest_prenom || etab.gest_nom ? `${etab.gest_prenom||''} ${etab.gest_nom||''}`.trim() + (etab.gest_qualite ? `, ${etab.gest_qualite}` : '') : null)
    || 'Charles Sohet, Directeur';

  const nomProf    = `${prof.prenom||''} ${prof.nom||''}`.trim();
  const adresseProf = [prof.adresse_rue, prof.code_postal, prof.commune].filter(Boolean).join(', ') || '—';
  const adresseEtab = [etab.adresse, etab.cp, etab.ville].filter(Boolean).join(' ') || 'Bruxelles';

  // Emploi vacant = le prof est titulaire du poste (pas un remplacement)
  // Emploi non vacant = il remplace un titulaire en congé (titulaire_en_conge != null)
  const estRemplacement = attributions.some(a => a.titulaire_en_conge);

  /* LA CHARGE, CALCULÉE : chaque cours avec son dénominateur (800e pour un cours, 1 000e pour la pratique professionnelle),
     son ETP sur l'année et, s'il ne couvre qu'une partie de l'année, sur sa période (année de référence de 40 semaines). */
  const f2 = x => (Math.round(x * 100) / 100).toFixed(2).replace('.', ',');
  const court = d => { const x = new Date(String(d).slice(0, 10) + 'T12:00:00'); return `${x.getDate()} ${MOIS_FR[x.getMonth()]} ${x.getFullYear()}`; };
  const lignesCharge = attributions.map(a => {
    const per = (a.periodes_attribuees||0) + (a.autonomie_attribuee||0);
    const denom = (a.ct_pp || a.type_cours || '') === 'PP' ? 1000 : 800;
    const sem = semainesDeReference(a.org_debut, a.org_fin, annee) || 40;
    const etpAn = per / denom;
    return { a, per, denom, sem, etpAn, etpPer: etpAn * 40 / sem };
  });
  const partielles = lignesCharge.filter(l => l.sem < 40);
  const coursListeHtml = lignesCharge.map(({ a, per, denom, sem, etpAn, etpPer }) => {
    const vacant = a.titulaire_en_conge ? `<br><span class="calc">titulaire en congé : ${a.titulaire_en_conge.trim()}</span>` : '';
    const periode = a.org_debut && a.org_fin ? `du ${court(a.org_debut)} au ${court(a.org_fin)}` : `année ${annee || ''}`;
    const semaines = sem < 40 ? `${sem} semaines sur 40` : '';
    return `<tr><td><b>${a.section||''} ${a.code_cours||''}</b><br>${a.cours_nom||a.ue_nom||''}${vacant}</td>
      <td>${periode}${semaines ? `<br><span class="calc">${semaines}</span>` : ''}</td>
      <td class="n">${per}</td>
      <td class="n">${sem < 40 ? `<b>${f2(etpPer)} ETP</b> sur la période<br><span class="calc">${per}/${denom === 1000 ? '1000' : '800'} × 40 ÷ ${sem}</span>` : `<b>${f2(etpAn)} ETP</b><br><span class="calc">${per}/${denom === 1000 ? '1000' : '800'}</span>`}</td></tr>`;
  }).join('');
  // La charge de chaque période : une ligne de l'année y compte pour son ETP, une ligne d'une seule période pour son ETP de période.
  const chargeDe = q => lignesCharge.filter(l => l.sem === 40 || l.sem === q).map(l => l.sem === 40 ? l.etpAn : l.etpPer);
  const dire = parts => !parts.length || parts.every(x => !(x > 0.0049)) ? 'aucune charge' : parts.length > 1 ? `${parts.map(f2).join(' + ')} = <b>${f2(parts.reduce((x, y) => x + y, 0))} ETP</b>` : `<b>${f2(parts[0] || 0)} ETP</b>`;
  const parPeriode = partielles.length && lignesCharge.length > 1 && new Set(lignesCharge.map(l => l.sem)).size > 1
    ? `<p><b>Charge par période :</b> septembre à décembre ${dire(chargeDe(16))} · janvier à juin ${dire(chargeDe(24))}.</p>` : '';
  const denoms = [...new Set(lignesCharge.map(l => l.denom))];
  const calcul = `<p class="calc">Calcul : ${denoms.includes(800) ? 'une période de cours = 1/800e' : ''}${denoms.length > 1 ? ', ' : ''}${denoms.includes(1000) ? 'une période de pratique professionnelle = 1/1000e' : ''} d’une charge complète (circulaire de rentrée 2026-2027, p. 128)${partielles.length ? ' ; année de référence de 40 semaines selon la législation EA (document 12, p. 180) : septembre à décembre 16 semaines, janvier à juin 24' : ''}.</p>`;

  // Pied de page identique à celui de l'attestation (logo + filet doré + coordonnées)
  const piedPage = piedDocument();
  const signatureRep = /sohet/i.test(rep) ? `<img src="${signatureCourante()}" alt="signature">` : '';

  const phraseETP0 = estETP
    ? `Ces emplois constituent un <strong>temps plein</strong> pour l'année académique <strong>${annee||''}</strong>.`
    : `Ces emplois constituent des <strong>prestations incomplètes</strong>.`;

  /* L'ACCORD SE FAIT SUR LE SEXE DE LA FICHE : la travailleuse, née, domiciliée ; l'écriture inclusive ne reste que si la fiche ne le dit pas. */
  const accord = /^f/i.test(prof.sexe || '') ? { e: 'e', le_travailleur: 'La travailleuse' }
    : /^(m|h)/i.test(prof.sexe || '') ? { e: '', le_travailleur: 'Le travailleur' } : { e: '·e', le_travailleur: 'Le travailleur·se' };
  const vars = {
    '{{e}}':              accord.e,
    '{{le_travailleur}}': accord.le_travailleur,
    '{{nom_prof}}':       nomProf,
    '{{prenom_prof}}':    prof.prenom || '',
    '{{nom_etab}}':       etab.etab_nom || 'Institut Ilya Prigogine',
    '{{po_nom}}':         etab.po_nom || 'ASBL Ilya Prigogine',
    '{{etab_abrev}}':     etab.etab_abrev || 'IIP',
    '{{num_fase}}':       etab.num_fase || '',
    '{{num_ecot}}':       etab.num_ecot || '',
    '{{representant}}':   rep,
    '{{annee}}':          annee || '',
    '{{date_contrat}}':   dateLongue(date_contrat),
    '{{adresse_prof}}':   adresseProf,
    '{{adresse_etab}}':   adresseEtab,
    '{{nationalite}}':    prof.nationalite || '—',
    '{{niss}}':           prof.niss ? `NISS : ${prof.niss}` : '',
    '{{date_naissance}}': prof.date_naissance
      ? `Né${accord.e} le ${dateLongue(prof.date_naissance)}${[prof.lieu_naissance_ville, prof.lieu_naissance_pays].filter(Boolean).length ? ' à ' + [prof.lieu_naissance_ville, prof.lieu_naissance_pays].filter(Boolean).join(', ') : ''}`
      : '',
    '{{matricule}}':      prof.matricule ? `Matricule : ${prof.matricule}` : '',
    '{{cours_liste}}':    coursListeHtml,
    '{{logo_iip}}':       logoCourant(),
    '{{signature_representant}}': signatureRep,
    '{{pied_page}}':      piedPage,
    '{{total_periodes}}': String(total),
    '{{etp}}':            String(etp),
    '{{phrase_etp}}':     phraseETP0,
    '{{tableau_charge}}': `<table class="charge"><tr><th>Cours</th><th>Période</th><th class="n">Périodes</th><th class="n">Charge</th></tr>${coursListeHtml}
      <tr class="tot"><td colspan="2">Total pour l'année académique ${annee || ''}</td><td class="n">${total}</td><td class="n">${f2(totalCT / 800 + totalPP / 1000)} ETP sur l'année</td></tr></table>
      ${parPeriode}<p>${phraseETP0}</p>${calcul}`,
    '{{texte_art1}}':     estRemplacement
      ? "Le membre du personnel est engagé dans un emploi / des emplois <strong>non vacant(s)</strong> au sens de l'article 3 §1er bis et §1er ter du Décret du 1er février 1993, en remplacement d'un titulaire en congé, comportant :"
      : "Le membre du personnel est engagé dans un emploi / des emplois <strong>vacant(s)</strong> au sens de l'article 3 §1er du Décret du 1er février 1993 comportant :",
  };

  // Utiliser le template custom ou le défaut
  let html = templateHtml || genererTemplate();

  // Remplacer toutes les variables
  for (const [k, v] of Object.entries(vars)) {
    html = html.split(k).join(v);
  }

  return html;
}
