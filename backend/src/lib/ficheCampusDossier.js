// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA FICHE CAMPUS D'UN DOSSIER PÉDAGOGIQUE : le dossier du CPEONS mis en page au modèle Campus, aux logos de l'Institut et de
 * l'Enseignement pour adultes, avec ce que nous en savons — la synthèse, les mots-clés, les métiers et compétences ESCO, les
 * dossiers proches, nos unités qui le portent — puis le texte du dossier. Le Word d'origine reste téléchargeable tel quel.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ficheDossier } from './dossiersFwb.js';
import { envelopperDocument, piedGabaritPdf, BANDE_PIED_MM } from './document.js';
import { STYLES_CAMPUS } from './correctionsTextes.js';
import { logoCourant } from './identite.js';
import db from '../db/index.js';
import { piedDocument } from '../routes/parametres.js';
import { rendrePdf } from '../services/pdf.js';

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const demonstration = () => { try { return !!db.prepare("SELECT 1 FROM lucie_config WHERE cle = 'base_demonstration' AND valeur = '1'").get(); } catch { return false; } };
const imageEA = (() => { const f = path.join(RACINE, 'assets', 'microcertification', 'enseignement-adultes.png');
  return existsSync(f) ? `data:image/png;base64,${readFileSync(f).toString('base64')}` : null; })();
const esc = x => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const date = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const nombre = n => (n == null || n === '' ? '—' : String(n));

const STYLES = `
.cp-entete{background:#fff;border-top:.6pt solid #D9E3EC;border-bottom:.6pt solid #D9E3EC;border-right:.6pt solid #D9E3EC}
.cp-entete .logos{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:3mm;padding-top:1mm}
.cp-entete .logos img{display:block;height:11mm;width:auto;max-width:38mm;object-fit:contain}
.fc-id{width:100%;border-collapse:collapse;margin:0 0 5mm;font-size:8.8pt}
.fc-id td{padding:1.6mm 2.5mm;border-bottom:.6pt solid #E4EFF8;vertical-align:top}
.cp-corps .fc-id tr:first-child td{background:none;font-size:8.8pt;letter-spacing:0;text-transform:none;color:#1E2D3D;border-bottom:.6pt solid #E4EFF8}
.cp-corps .fc-id tr td:first-child,.fc-id td:first-child{width:42mm;color:#5B7FA6;font-size:7.4pt;letter-spacing:.08em;text-transform:uppercase}
.fc-bref{position:relative;background:#EEF4FA;padding:5mm 5.5mm 4mm;margin:0 0 5mm;break-inside:avoid}
.fc-bref::before{content:"";position:absolute;left:0;top:0;width:26mm;height:10mm;border-top:1.4pt solid #3AA3E6;border-left:1.4pt solid #3AA3E6}
.fc-bref .k{font-size:6.8pt;font-weight:700;letter-spacing:.22em;text-transform:uppercase;color:#0E7EC8;margin-bottom:1.5mm}
.fc-bref p{margin:0;font-size:10pt;line-height:1.55;text-align:justify}
.fc-lignes{margin:0 0 5mm;break-inside:avoid}
.fc-ligne{display:flex;gap:4mm;padding:2mm 0;border-bottom:.6pt solid #E4EFF8}
.fc-ligne .l{flex:none;width:40mm;color:#5B7FA6;font-size:7.4pt;letter-spacing:.08em;text-transform:uppercase;padding-top:.6mm}
.fc-pastilles{display:flex;flex-wrap:wrap;gap:1.4mm}
.fc-pastilles span{border:.6pt solid #B8CCE0;color:#1E2D3D;padding:.5mm 2mm;font-size:8.2pt}
.fc-pastilles span.esco{border-color:#0E7EC8}
.fc-liste{margin:0;padding-left:4mm;font-size:8.8pt}.fc-liste li{margin-bottom:.8mm}
.fc-note{font-size:7.4pt;color:#5E6B7A;margin:1mm 0 6mm}
.cp-corps .fc-dossier h4{color:#1E2D3D;font-weight:600;font-size:9pt;margin:1mm 0;letter-spacing:0}
.fc-texte{white-space:pre-wrap;font-size:9pt}
`;

// Le dossier est-il commun à tous les réseaux, ou propre à l'un d'eux ? Le texte le dit en tête (« document de référence inter-réseaux »).
const porteeReseau = d => (/inter[\s-]*r[ée]seaux/i.test(String(d.texte || '').slice(0, 3000)) ? 'Dossier inter-réseaux' : `Dossier réseau « ${d.reseau || 'CPEONS'} »`);

export function htmlFicheCampus(id) {
  const d = ficheDossier(Number(id));
  if (!d) return null;
  const F = d.fond || {};
  const ligne = (l, contenu) => (contenu ? `<div class="fc-ligne"><div class="l">${esc(l)}</div><div style="flex:1">${contenu}</div></div>` : '');
  const pastilles = (liste, classe = '') => (liste?.length ? `<div class="fc-pastilles">${liste.map(x => `<span class="${classe}">${esc(x)}</span>`).join('')}</div>` : '');
  // Le logo de l'établissement, puis celui de l'Enseignement pour adultes — une seule fois : la base de démonstration (la dev)
  // remplace le logo de l'établissement par celui de l'Enseignement pour adultes, et la fiche le montrait deux fois.
  const logos = [...new Set([demonstration() ? null : logoCourant(), imageEA].filter(Boolean))].map(src => `<img src="${src}" alt="">`).join('');
  const entete = `<div class="cp-entete"><div style="flex:1"><div class="k">Dossier pédagogique · ${d.type === 'section' ? 'section' : 'unité d’enseignement'} · fiche d’analyse</div>
<div class="t">${esc(d.libelle)}</div><div class="s">${esc(d.code)}</div></div>
<div class="logos">${logos}</div></div>`;
  const identite = `<table class="fc-id">
<tr><td>Code</td><td>${esc(d.code)}</td></tr>
<tr><td>Dossier</td><td>${esc(porteeReseau(d))}</td></tr>
<tr><td>Niveau</td><td>${esc(d.niveau || '—')}</td></tr>
<tr><td>Périodes</td><td>${nombre(d.per_eleves)} périodes élèves · ${nombre(d.per_prof)} périodes professeur</td></tr>
<tr><td>Approbation</td><td>approuvé le ${date(d.date_approbation)}${d.date_cloture ? ` · clôturé le ${date(d.date_cloture)}` : ''}${d.archive_source ? ' · marqué « archivé » par la source' : ''}</td></tr>
${(d.chez_nous || []).length ? `<tr><td>À l’Institut</td><td>${d.chez_nous.map(c => esc(c.type === 'section' ? `Section ${c.section}` : `UE ${c.ue_num} — ${c.libelle || ''} (${c.section || '—'})`)).join('<br>')}</td></tr>` : ''}
</table>`;
  const bref = F.synthese ? `<div class="fc-bref"><div class="k">En bref — ce que l’on sait faire au terme de ce dossier</div><p>${esc(F.synthese)}</p></div>` : '';
  const analyse = `<div class="fc-lignes">
${ligne('Mots-clés', pastilles(d.mots_cles))}
${ligne('Métiers (ESCO)', pastilles((F.metiers || []).map(x => x.libelle), 'esco'))}
${ligne('Compétences (ESCO)', pastilles((F.competences || []).map(x => x.libelle), 'esco'))}
${ligne('Dossiers proches', (F.proches || []).length ? `<ul class="fc-liste">${F.proches.map(x => `<li>${esc(x.code)} — ${esc(x.libelle)}</li>`).join('')}</ul>` : '')}
${ligne('Unités de la section', d.type === 'section' && (d.liens || []).length ? `<ul class="fc-liste">${d.liens.map(x => `<li>${esc(x.code)} — ${esc(x.libelle || '')}</li>`).join('')}</ul>` : '')}
</div>
${F.synthese || (F.metiers || []).length ? '<p class="fc-note">Synthèse, mots-clés et correspondances ESCO : analyse de l’Institut Ilya Prigogine à partir du texte public du dossier ; les métiers et compétences sont ceux de la classification européenne ESCO, sous leur intitulé officiel. Le dossier approuvé fait seul foi.</p>' : ''}`;
  const texte = d.html ? `<h1>Le dossier</h1><div class="fc-dossier">${d.html}</div>`
    : d.texte ? `<h1>Le dossier</h1><div class="fc-texte">${esc(d.texte)}</div>`
    : '<p class="fc-note">Le texte du dossier n’a pas encore été relevé sur le site du CPEONS.</p>';
  const corps = `<div class="cp">${entete}<div class="cp-corps">${identite}${bref}${analyse}${texte}</div></div>`;
  return { html: envelopperDocument({ titre: `${d.code} — ${d.libelle}`, styles: STYLES_CAMPUS + STYLES, entete: false, html: corps }), nom: `Fiche ${d.code}` };
}

export async function pdfFicheCampus(id) {
  const f = htmlFicheCampus(id);
  if (!f) return null;
  const pdf = await rendrePdf(f.html, { pagination: 'si-plusieurs', pied: avecNum => piedGabaritPdf(logoCourant(), piedDocument(), avecNum),
    marges: { top: '12mm', right: '15mm', bottom: `${BANDE_PIED_MM}mm`, left: '15mm' } });
  return { pdf, nom: f.nom };
}
