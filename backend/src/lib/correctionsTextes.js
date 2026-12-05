// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LES CORRECTIONS PRÉPARÉES DES TEXTES DE LA DOCUMENTATION (5 décembre 2026, Charles : « corrige les textes » — la relecture
   des 13 textes publiés face à Lucie 3.6 ; tranché : présences, on reste vague cette année (60 %) ; le recours en ligne permet
   d'instruire, une copie doit être envoyée dans les formes ; « portail » peut désigner Lucie ; DUE et dossiers pédagogiques sont
   dans Lucie, sans détail).

   Une correction ne publie RIEN : Documentation → « Corrections préparées » montre, texte par texte, chaque passage avant et
   après ; la direction coche et publie la version suivante (résumé du changement, reconfirmation choisie ici). Une correction se
   repère par un extrait du TEXTE (sans balises) : elle remplace le plus petit paragraphe, élément de liste, cellule ou titre qui le
   contient (mode « remplacer »), ou ajoute un paragraphe après lui (mode « apres »). Un extrait introuvable se dit, il ne
   s'invente pas : la version publiée a pu changer entre-temps. Une fois publiée, la correction n'est plus proposée. */
import { parse } from 'node-html-parser';

const CIBLES = 'p,li,td,th,h1,h2,h3,h4';
const norm = s => String(s || '').replace(/ /g, ' ').replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();

export const CORRECTIONS = {
  'circulaire-de-rentree-2026-2027': {
    resume: 'Mise à jour de Lucie (décembre 2026) : DUE et dossiers pédagogiques dans Lucie, présences et notes dans l’espace enseignant.',
    reconfirmer: false,
    edits: [
      { trouver: 'Compléter et déposer votre Fiche DUE sur eCampus',
        html: '<p><strong>Compléter votre DUE</strong> (items en jaune, notamment modalités et critères d’évaluation) : les DUE et les dossiers pédagogiques sont dans Lucie, dans votre espace enseignant (Mes cours → Mes unités) ;</p>' },
      { trouver: 'Exporter le fichier Excel des présences',
        html: '<p>Encoder les présences de chaque séance dans votre espace enseignant (Mes cours → Mes présences, ou la séance dans « Aujourd’hui ») ; le QR de présence peut aussi être projeté. Plus aucun export n’est à envoyer.</p>' },
      { trouver: 'désormais dans le logiciel Lucie. Toutes les notes',
        html: '<p>⚠ NOUVEAUTÉ 2026-2027 : l’encodage des notes se fait dans Lucie, dans votre espace enseignant (enseignants.lucie-iip.be → Mes cours → Mes notes). Toutes les notes doivent y être encodées au minimum 24 h avant la date de délibération ; elles passent d’office dans la feuille de délibération. En cas de problème technique ou d’absence de notes dans les délais, le secrétariat contactera les enseignants concernés.</p>' },
      { trouver: 'Pour chaque AA échoué, une justification écrite est obligatoire',
        html: '<p>Pour chaque AA échoué, une justification écrite est obligatoire : une note sous 10 ne s’enregistre pas sans elle. En cas de problème technique : contacter immédiatement le secrétariat.</p>' },
      { trouver: 'Export Excel eCampus à envoyer en fin de mois',
        html: '<p><em>Présences : encodées dans l’espace enseignant de Lucie (plus d’export).</em></p>' },
      { trouver: 'Envoi par mail à la coordination (voir les modalités par section)',
        html: '<p>Formulaire IIP complété + annexes probantes numérotées (diplômes, relevés de notes, descriptions de fonction, attestations d’employeur). Envoi par mail à la coordination (voir les modalités par section), ou demande en ligne depuis l’espace de l’étudiant.</p>' },
    ],
  },

  'procedure-et-modalite-de-preparation-et-de-deroulement-du-co': {
    resume: 'Mise à jour de Lucie (décembre 2026) : les notes des enseignants passent d’office dans la feuille de délibération ; visite des copies et seconde session posées à la clôture.',
    reconfirmer: false,
    edits: [
      { trouver: 'encodent leurs propositions de notes',
        html: '<p>§3. Les professeurs encodent leurs notes dans Lucie, depuis leur espace enseignant (Mes cours → Mes notes) ; elles passent d’office dans la feuille de délibération. Seule une note qui diffère d’une note déjà encodée par le secrétariat attend la coordination (« Reprendre les propositions »).</p>' },
      { trouver: 'admins de plein droit',
        html: '<p>§2. Le Conseil parcourt la feuille de délibération de Lucie, étudiant par étudiant, et statue selon les critères des sections 4 et 5. Les étudiants admis de plein droit sont visés en début de séance (« Prévisualiser », puis « Valider les réussites d’office ») et écartés.</p>' },
      { trouver: 'La séance est clôturée dans Lucie', mode: 'apres',
        html: '<p>À la clôture, Lucie demande, cours par cours, la date de la visite des copies (ou « sur rendez-vous ») et celle de la seconde session ; elles figurent sur les motivations envoyées aux étudiants.</p>' },
    ],
  },

  'procedure-pour-l-organisation-des-examens-2026-2027': {
    resume: 'Mise à jour de Lucie (décembre 2026) : notes dans l’espace enseignant ; mesures d’aménagement tirées de Lucie.',
    reconfirmer: false,
    edits: [
      { trouver: "L'encodage des notes s'effectue désormais dans le logiciel Lucie.",
        html: '<p>L’encodage des notes se fait dans Lucie, depuis l’espace enseignant (Mes cours → Mes notes) ; les notes passent d’office dans la feuille de délibération.</p>' },
      { trouver: 'Pour chaque AA échoué : justification',
        html: '<p>Pour chaque AA échoué : justification écrite obligatoire — une note sous 10 ne s’enregistre pas sans elle.</p>' },
      { trouver: 'Liste disponible auprès de la coordination',
        html: '<p>Liste tirée de Lucie (les mesures accordées aux étudiants de l’épreuve) et insérée dans l’enveloppe examens par le secrétariat ; l’enseignant voit aussi ces mesures dans son espace enseignant (À rendre → Aménagements)</p>' },
    ],
  },

  'procedure-portant-sur-la-possibilite-de-faire-un-recours-con': {
    resume: 'Mise à jour de Lucie (décembre 2026) : la plainte introduite en ligne ouvre l’instruction ; une copie dans les formes reste requise.',
    reconfirmer: false,
    edits: [
      { trouver: 'remise en main propre contre accusé de réception, ou envoyée par pli recommandé',
        html: '<p>La plainte est ÉCRITE et remise en main propre contre accusé de réception, ou envoyée par pli recommandé — une plainte orale n’est pas valide. Introduite en ligne depuis l’espace de l’étudiant, elle permet d’ouvrir l’instruction ; une copie doit néanmoins être envoyée dans ces formes.</p>' },
      { trouver: 'Courrier recommandé : Direction IIP', mode: 'apres',
        html: '<p>• En ligne, depuis l’espace de l’étudiant (sous l’unité refusée) : la plainte et ses pièces arrivent à la direction, avec copie à la coordination, ce qui permet d’instruire sans attendre. <strong>Une copie doit être envoyée dans les formes ci-dessus</strong> (remise contre accusé de réception ou pli recommandé).</p>' },
      { trouver: 'par proclamation et/ou voie d',
        html: '<p>Les résultats de délibération sont rendus publics dans les deux jours ouvrables suivant la délibération, par proclamation et/ou voie d’affichage ou par publication électronique (l’espace de l’étudiant dans Lucie, dès la clôture de la séance).</p>' },
    ],
  },

  'procedure-pour-la-mise-en-place-des-amenagements-raisonnable': {
    resume: 'Mise à jour de Lucie (décembre 2026) : quatre étapes (avis des chargés de cours et de la coordination), demande en ligne, accusé de réception.',
    reconfirmer: false,
    edits: [
      { trouver: 'Le dossier se tient sur la fiche',
        html: '<p>2. Le dossier se tient sur la <strong>fiche de l’étudiant, onglet Aménagements</strong>, en quatre étapes : <strong>Demande</strong> (cadre A), <strong>Rapport</strong> (cadre B, par la personne de référence), <strong>Avis</strong> des chargés de cours et de la coordination, <strong>Décision</strong>.</p>' },
      { trouver: 'On peut aussi partir de la fiche', mode: 'apres',
        html: '<p>L’étudiant peut aussi introduire sa demande <strong>en ligne</strong>, depuis son espace : le dossier se crée, et le secrétariat comme la coordination de sa section en sont prévenus. Le bouton <strong>Accusé de réception à l’étudiant</strong> lui envoie, avant la décision, l’accusé et le formulaire (cadres A et B), chacun dans son PDF ; le dossier en garde la date.</p>' },
      { trouver: 'Trois boutons en tête du dossier',
        html: '<p>Quatre étapes en tête du dossier : <strong>Demande</strong>, <strong>Rapport</strong>, <strong>Avis</strong>, <strong>Décision</strong>. Chacune affiche une coche quand elle est faite, sinon ce qui reste à compléter. Le rapport s’ouvre une fois la demande validée ; sa validation, par la personne de référence ou la direction, appelle les chargés de cours des unités concernées, qui rendent leur avis mesure par mesure dans leur espace enseignant — la coordination de la section aussi. Le Conseil peut décider sans tous les avis.</p>' },
      { trouver: 'Lucie retient les chargés de cours', mode: 'apres',
        html: '<li><p>La coordination voit les dossiers de ses sections à son tableau de bord : ce qui est à faire et les mesures accordées, jamais la pièce ni la motivation ;</p></li>' },
    ],
  },

  'procedure-valorisation-des-acquis-2026-2027': {
    resume: 'Mise à jour de Lucie (décembre 2026) : demande en ligne, forfait, outils renommés, notification consignée par Lucie.',
    reconfirmer: false,
    edits: [
      { trouver: 'À terme, l’étudiant introduira',
        html: '<p>L’étudiant peut aussi introduire sa demande <strong>en ligne</strong>, depuis son espace : il choisit les unités de sa section, voit le forfait et l’échéance, dépose ses pièces ; la demande arrive dans Lucie, datée par le serveur. L’admission (AD) reste au secrétariat.</p>' },
      { trouver: 'Formulaire complété et pièces transmis par courriel',
        html: '<p>Formulaire complété et pièces transmis par courriel à la coordination de cursus, ou demande en ligne depuis l’espace de l’étudiant.</p>' },
      { trouver: 'peut aussi introduire sa demande en ligne, depuis son espace : il choisit', mode: 'apres',
        html: '<p><strong>Forfait de valorisation</strong>, dû dès la demande : 30 € par unité pour un candidat non inscrit ; pour un inscrit, 15 € par unité, ou, si les frais d’inscription de l’unité sont inférieurs à 30 €, la différence qui les porte à 30 € ; 50 € pour l’admission. Une dispense de forfait se motive (Frais de l’étudiant).</p>' },
      { trouver: 'Analyser les demandes en série → Recevabilité',
        html: '<li><p><strong><em>Instruire en série → Recevabilité</em></strong> : recevable, ou irrecevable avec son motif. Le contrôle peut porter sur <strong>plusieurs dossiers et plusieurs UE à la fois</strong> (même motif pour tout le lot) ;</p></li>' },
      { trouver: 'Analyser les demandes en série → Décision',
        html: '<li><p><strong><em>Instruire en série → Décision</em></strong> : une même décision pour un lot. <em>Instruire et décider</em> (par étudiant) : <strong>toutes les UE d’un étudiant</strong>, une décision par UE (totale, partielle avec ses cours ou ses acquis, refusée avec son motif), enregistrées ensemble. <strong>« Tout accorder en totale »</strong> pose la dispense totale sur toutes les UE encore sans décision ;</p></li>' },
      { trouver: 'Décider par étudiant → Valider',
        html: '<li><p><em>Instruire et décider → Valider</em> ou <em>Instruire en série → Validation</em>. Une validation en lot écrit <strong>une ligne de journal par dossier</strong>, au nom de celui qui a validé.</p></li>' },
      { trouver: 'Lucie n’envoie pas elle-même',
        html: '<li><p>Lucie <strong>compose</strong> la notification ; l’envoi depuis Éditions la consigne (date, auteur) et ne propose plus que les décisions non encore notifiées. La décision notifiée est aussi disponible dans l’espace de l’étudiant. La mise à jour du PAE reste un geste du secrétariat.</p></li>' },
    ],
  },
};

// Le plus petit élément ciblé dont le texte contient l'extrait.
function trouverElement(racine, extrait) {
  const e = norm(extrait);
  const els = racine.querySelectorAll(CIBLES).filter(x => norm(x.textContent).includes(e));
  if (!els.length) return null;
  return els.sort((a, b) => norm(a.textContent).length - norm(b.textContent).length)[0];
}

/* Applique les corrections d'un texte à son HTML. Rend { html, edits: [{ trouver, mode, avant, apres, ok }] }. Un « apres » ne se
   pose qu'une fois (le paragraphe ajouté déjà présent → ignoré). */
export function appliquerCorrections(cle, html) {
  const c = CORRECTIONS[cle];
  if (!c) return null;
  const racine = parse(`<div id="__racine">${html}</div>`, { comment: false });
  const edits = [];
  for (const ed of c.edits) {
    const mode = ed.mode || 'remplacer';
    const neuf = parse(ed.html);
    const texteNeuf = norm(neuf.textContent);
    // Déjà fait : le texte proposé est déjà là.
    if (norm(racine.textContent).includes(texteNeuf)) { edits.push({ trouver: ed.trouver, mode, avant: null, apres: texteNeuf, ok: true, deja: true }); continue; }
    let el = trouverElement(racine, ed.trouver);
    // Un « remplacer » sur une cellule vise le paragraphe qu'elle contient, s'il est seul.
    if (el && /^t[dh]$/i.test(el.tagName) && el.querySelectorAll('p').length === 1 && /^<p/i.test(ed.html)) el = el.querySelector('p');
    if (!el) { edits.push({ trouver: ed.trouver, mode, avant: null, apres: texteNeuf, ok: false }); continue; }
    // Un élément de liste ajouté après un paragraphe d'élément de liste : on remonte au <li>.
    if (mode === 'apres' && /^<li/i.test(ed.html) && el.parentNode && /^li$/i.test(el.parentNode.tagName)) el = el.parentNode;
    if (mode === 'remplacer' && /^<li/i.test(ed.html) && el.parentNode && /^li$/i.test(el.parentNode.tagName)) el = el.parentNode;
    const avant = norm(el.textContent);
    if (mode === 'apres') el.insertAdjacentHTML('afterend', ed.html);
    else el.replaceWith(ed.html);
    edits.push({ trouver: ed.trouver, mode, avant: mode === 'apres' ? null : avant, apres: texteNeuf, ok: true });
  }
  return { html: racine.querySelector('#__racine').innerHTML, edits };
}

/* Une version corrigée : le même format que la version d'origine (HTML, ou par parties — chaque point est corrigé à son tour). */
export function corrigerVersion(cle, v) {
  if (!CORRECTIONS[cle] || !v) return null;
  if (v.format === 'parties') {
    const doc = JSON.parse(v.contenu);
    const tous = CORRECTIONS[cle].edits.map(ed => ({ trouver: ed.trouver, mode: ed.mode || 'remplacer', ok: false }));
    for (const p of doc.parties || []) for (const pt of p.points || []) {
      const r = appliquerCorrections(cle, pt.contenu || '');
      if (!r) continue;
      r.edits.forEach((e, i) => { if (e.ok && !tous[i].ok) tous[i] = e; });
      pt.contenu = r.html;
    }
    return { format: 'parties', contenu: JSON.stringify(doc), edits: tous };
  }
  const html = v.format === 'html' ? v.contenu
    : String(v.contenu).split(/\n{2,}/).map(par => `<p>${par.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`).join('');
  const r = appliquerCorrections(cle, html);
  return { format: 'html', contenu: r.html, edits: r.edits };
}

/* LA MISE EN PAGE CAMPUS D'UN TEXTE DE LA DOCUMENTATION (5 décembre 2026, Charles : « de beaux PDF avec la mise en page campus »).
   Elle vit DANS l'enveloppe commune (pied, marges, code) : seuls l'en-tête et le corps changent — un bloc de titre pâle à angle,
   encadrés à angle, tableaux à bande d'en-tête. Le premier titre du texte, qui répète son intitulé, est retiré. */
export const STYLES_CAMPUS = `
.cp{font-family:Inter,Arial,sans-serif;color:#1E2D3D;font-size:9.6pt;line-height:1.5}
.cp-entete{position:relative;display:flex;gap:8mm;align-items:flex-start;background:#EEF4FA;border-left:1.2pt solid #002855;padding:7mm 7mm 6mm 8mm;margin:0 0 7mm;break-inside:avoid}
.cp-entete::before{content:"";position:absolute;left:-1.2pt;top:0;width:30mm;border-top:1.2pt solid #002855}
.cp-entete .k{font-size:6.8pt;font-weight:700;letter-spacing:.25em;text-transform:uppercase;color:#0E7EC8;margin-bottom:1.5mm}
.cp-entete .t{font-size:20pt;font-weight:700;color:#002855;line-height:1.15;margin-bottom:2.5mm}
.cp-entete .s{font-size:10pt;color:#5E6B7A}
.cp-entete .lieu{flex:none;text-align:right;font-size:6.6pt;color:#5E6B7A;line-height:1.45;padding-top:4mm}
.cp-entete .lieu b{display:block;color:#002855;font-size:8pt}
.cp-corps > h1:first-child{display:none}
.cp-corps p{margin:0 0 2.2mm;text-align:justify;hyphens:auto}
.cp-corps h1{font-size:15pt;color:#002855;margin:8mm 0 3mm;border-bottom:.6pt solid #D9E3EC;padding-bottom:2mm;break-after:avoid}
.cp-corps h2{font-size:12.5pt;color:#002855;margin:7mm 0 2.5mm;border-bottom:.6pt solid #D9E3EC;padding-bottom:1.6mm;break-after:avoid}
.cp-corps h3{font-size:11pt;color:#002855;margin:5mm 0 2mm;break-after:avoid}
.cp-corps h4{font-size:9.8pt;color:#0E7EC8;margin:4mm 0 1.5mm;break-after:avoid}
.cp-corps h2 strong,.cp-corps h3 strong{font-weight:700}
.cp-corps h1,.cp-corps h2,.cp-corps h3{break-before:auto;page-break-before:auto;border-left:0}
.cp-corps ul,.cp-corps ol{margin:0 0 2.4mm;padding-left:5mm}.cp-corps li{margin-bottom:1mm}.cp-corps li::marker{color:#3AA3E6}
.cp-corps li p{margin:0}
.cp-corps blockquote{position:relative;background:#EEF4FA;margin:4mm 0;padding:4.5mm 5mm 3.5mm;break-inside:avoid}
.cp-corps blockquote::before{content:"";position:absolute;left:0;top:0;width:24mm;height:9mm;border-top:1.4pt solid #3AA3E6;border-left:1.4pt solid #3AA3E6}
.cp-corps blockquote p:last-child{margin-bottom:0}
.cp-corps table{width:100%;border-collapse:collapse;margin:3mm 0;font-size:8.8pt}
.cp-corps td,.cp-corps th{padding:2mm 2.5mm;border-bottom:.6pt solid #E4EFF8;vertical-align:top;text-align:left}
.cp-corps td p{margin:0;text-align:left}
.cp-corps tr:first-child td,.cp-corps th{background:#EEF4FA;color:#5B7FA6;font-size:7.4pt;letter-spacing:.08em;text-transform:uppercase;border-bottom:1.4pt solid #002855}
.cp-corps tr{break-inside:avoid}
.cp-corps table table tr:first-child td{background:none;color:inherit;font-size:inherit;letter-spacing:0;text-transform:none;border-bottom:.6pt solid #E4EFF8}
.cp-corps a{color:#0E7EC8}
`;
export function corpsCampus({ titre, nature, numero, date, corps, lieu = null }) {
  const esc = x => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<div class="cp"><div class="cp-entete"><div style="flex:1"><div class="k">${esc(nature || 'Documentation')}</div>
<div class="t">${esc(titre)}</div><div class="s">Institut Ilya Prigogine · version ${esc(numero)}${date ? ` · ${esc(date)}` : ''}</div></div>
${lieu ? `<div class="lieu"><b>${esc(lieu[0])}</b>${lieu.slice(1).map(esc).join('<br>')}</div>` : ''}</div>
<div class="cp-corps">${corps}</div></div>`;
}
