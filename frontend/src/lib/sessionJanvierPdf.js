/**
 * LA SESSION DE JANVIER EN PDF À PRÉSENTER (3.5.937, Charles : « je veux un export de cela en PDF joli à présenter »). Au dessin du campus
 * (ni IIP ni HELB : le filet aux couleurs des deux logos, « Ilya Prigogine » dans l'orange commun). A4 paysage : une couverture (chiffres de
 * la session, profil jour par jour), puis un jour par page — la journée des locaux heure par heure, puis les activités et leurs locaux.
 * Composé ici, rendu par `POST /api/impression/pdf` (page_css, couverture_html).
 */
import { chiffresSession } from './sessionJanvier.js';

const C = { marine: '#23406B', orange: '#EEA83B', ciel: '#4AA8DE', vert: '#6AA843', bleu: '#3C93CE', rouge: '#D2334A', violet: '#8E3A8F', encre: '#1E2A3B', gris: '#667385', filet: '#DDE3EC', pale: '#F2F5F9' };
const FILET = [C.marine, C.orange, C.ciel, C.vert, C.bleu, C.rouge, C.violet];
const TEINTE = { ecrit: C.marine, cours: C.bleu, oral: C.orange };
const NATURE = { ecrit: 'Écrit', cours: 'Cours, TP', oral: 'Oral' };
const H0 = 8 * 60, H1 = 21 * 60;
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = n => Number(n || 0).toLocaleString('fr-BE');
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const J = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const M = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const d = iso => new Date(iso + 'T12:00:00Z');
const dateLongue = iso => { const x = d(iso); return `${J[x.getUTCDay()]} ${x.getUTCDate()} ${M[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const majuscule = t => t.charAt(0).toUpperCase() + t.slice(1);
const dateCourte = iso => { const x = d(iso); return `${J[x.getUTCDay()].slice(0, 3)}. ${x.getUTCDate()}/${x.getUTCMonth() + 1}`; };
const filet = (h = 5) => `<div style="display:flex;height:${h}px">${FILET.map(c => `<span style="flex:1;background:${c}"></span>`).join('')}</div>`;

const STYLE = `
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{margin:0;font-family:Inter,'Segoe UI',Arial,sans-serif;color:${C.encre};font-size:9pt}
  .jour{page-break-before:always}
  .jour:first-of-type{page-break-before:auto}
  .tete{display:flex;justify-content:space-between;align-items:flex-end;gap:12mm;margin-bottom:4mm}
  .surtitre{font-size:7.5pt;font-weight:800;letter-spacing:.18em;text-transform:uppercase;color:${C.orange}}
  h2{margin:1mm 0 0;font-size:19pt;font-weight:800;color:${C.marine}}
  .chiffres{display:flex;gap:2.5mm}
  .ch{padding:2.2mm 3.5mm;color:#fff;min-width:24mm}
  .ch b{display:block;font-size:15pt;line-height:1.1}
  .ch span{font-size:7pt;white-space:nowrap}
  .gantt{border-top:0.4mm solid ${C.marine};padding-top:2mm}
  .axe{position:relative;height:4mm;margin-left:30mm;color:${C.gris};font-size:6.5pt}
  .axe span{position:absolute;transform:translateX(-50%);white-space:nowrap}
  .ligne{display:flex;align-items:center;height:5.4mm}
  .nom{width:30mm;font-size:7pt;font-weight:700;color:${C.marine};white-space:nowrap}
  .nom i{font-style:normal;font-weight:400;color:${C.gris}}
  .piste{position:relative;flex:1;height:4.6mm;background:${C.pale}}
  .heures{position:absolute;top:0;bottom:0;width:0;border-left:0.2mm dotted #C9D2DE}
  .bloc{position:absolute;top:0.3mm;bottom:0.3mm;color:#fff;font-size:6.3pt;font-weight:600;padding:0.5mm 1mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-right:0.4mm solid #fff}
  .bloc.manque{outline:0.6mm solid ${C.rouge};outline-offset:-0.6mm}
  .legende{margin-top:2mm;font-size:7pt;color:${C.gris}}
  .legende b{display:inline-block;width:3mm;height:3mm;vertical-align:-0.5mm;margin:0 1mm 0 3mm}
  table{width:100%;border-collapse:collapse;font-size:7.8pt}
  .liste{page-break-before:always}
  .liste .surtitre{margin-bottom:2mm}
  th{text-align:left;padding:1.4mm 1.2mm;border-bottom:0.4mm solid ${C.marine};color:${C.marine};font-size:6.5pt;letter-spacing:.1em;text-transform:uppercase}
  td{padding:1.3mm 1.2mm;border-bottom:0.2mm solid ${C.filet};vertical-align:top}
  tr{page-break-inside:avoid}
  .pastille{display:inline-block;width:2.4mm;height:2.4mm;margin-right:1.2mm;vertical-align:-0.2mm}
  .num{text-align:right;white-space:nowrap}
  .gris{color:${C.gris}}
  .rouge{color:${C.rouge};font-weight:700}
`;

/** La journée des locaux : une ligne par local de la liste, du plus grand au plus petit. */
function gantt(D, P, date) {
  const L = D.examens.lignes.filter(l => l.date === date);
  const occ = new Map(P.locaux.map(l => [l.nom, []]));
  for (const l of L) for (const [nom, n] of P.parLigne.get(l.ri)?.locaux || []) occ.get(nom)?.push({ l, n });
  const pc = m => ((Math.min(H1, Math.max(H0, m)) - H0) / (H1 - H0)) * 100;
  const heures = Array.from({ length: (H1 - H0) / 60 + 1 }, (_, k) => k);
  const lignes = P.locaux.slice().reverse().map(lc => {
    const blocs = occ.get(lc.nom).map(({ l, n }) => {
      const r = P.parLigne.get(l.ri);
      return `<div class="bloc${r?.manque ? ' manque' : ''}" style="left:${pc(l.h1)}%;width:${pc(l.h2) - pc(l.h1)}%;background:${TEINTE[l.nature]};${r?.deux ? 'opacity:.82;' : ''}">${esc(l.section)}${l.annee ? ` ${esc(l.annee)}` : ''}${l.gr && !/^tous$/i.test(l.gr) ? ` gr. ${esc(l.gr)}` : ''}${n != null ? ` · ${n}` : ''}</div>`;
    }).join('');
    return `<div class="ligne"><div class="nom">${esc(lc.nom)} <i>${lc.p1 ?? '?'} pl.</i></div><div class="piste">${heures.map(k => `<span class="heures" style="left:${(k * 60 / (H1 - H0)) * 100}%"></span>`).join('')}${blocs}</div></div>`;
  }).join('');
  return `<div class="gantt"><div class="axe">${heures.map(k => `<span style="left:${(k * 60 / (H1 - H0)) * 100}%">${8 + k} h</span>`).join('')}</div>${lignes}
    <div class="legende"><b style="background:${C.marine}"></b>écrit<b style="background:${C.bleu}"></b>cours, TP<b style="background:${C.orange}"></b>oral
    <b style="background:#fff;outline:0.6mm solid ${C.rouge};outline-offset:-0.6mm"></b>pas assez de place · le chiffre = étudiants dans le local</div></div>`;
}

function tableJour(D, P, date) {
  const L = D.examens.lignes.filter(l => l.date === date && l.nature !== 'aucune').sort((a, b) => a.h1 - b.h1 || a.section.localeCompare(b.section));
  const rows = L.map(l => {
    const r = P.parLigne.get(l.ri);
    const loc = !r ? '—' : (r.locaux.map(([nom, n]) => `${esc(nom)}${n != null && r.locaux.length > 1 ? ` <span class="gris">(${n})</span>` : ''}`).join(', ')
      || (r.hors ? '<span class="gris">à loger hors de la liste</span>' : '<span class="rouge">aucun local libre</span>'))
      + (r?.deux ? ' <span class="gris">· à deux classes</span>' : '') + (r?.manque > 0 && r.locaux.length ? ` <span class="rouge">· ${r.manque} sans place</span>` : '');
    return `<tr><td style="white-space:nowrap">${heure(l.h1)}–${heure(l.h2)}</td>
      <td style="white-space:nowrap">${esc(l.section)} ${esc(l.annee)}${l.gr && !/^tous$/i.test(l.gr) ? ` <span class="gris">· gr. ${esc(l.gr)}</span>` : ''}</td>
      <td>${esc(l.intitule)}</td>
      <td style="white-space:nowrap"><span class="pastille" style="background:${TEINTE[l.nature]}"></span>${NATURE[l.nature]}</td>
      <td class="num">${l.eff != null ? fmt(l.eff) : '<span class="gris">inconnu</span>'}</td>
      <td>${loc}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Heure</th><th>Section</th><th>Épreuve, cours</th><th>Nature</th><th style="text-align:right">Étudiants</th><th>Locaux proposés</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function tuiles(c) {
  return [[C.marine, fmt(c.ecrits), `écrits · ${fmt(c.etudiants)} étudiants`], [C.bleu, fmt(c.cours), 'cours et TP'], [C.orange, fmt(c.oraux), 'oraux'],
    [C.violet, fmt(c.partages), 'écrits partagés'], [c.sansPlace ? C.rouge : C.vert, fmt(c.sansPlace), 'sans assez de place']]
    .map(([f, b, s]) => `<div class="ch" style="background:${f}"><b>${b}</b><span>${s}</span></div>`).join('');
}

export function documentSessionJanvier(D, P, { nom = '' } = {}) {
  const jours = P.jours.filter(j => D.examens.lignes.some(l => l.date === j && l.nature !== 'aucune'));
  const tout = chiffresSession(D, P);
  const periode = `du ${dateLongue(jours[0])} au ${dateLongue(jours[jours.length - 1])}`;
  const produit = new Date().toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' });
  const pages = jours.map(j => {
    const c = chiffresSession(D, P, j);
    return `<section class="jour"><div class="tete"><div><div class="surtitre">Campus Erasme · session de janvier</div><h2>${majuscule(dateLongue(j))}</h2></div>
      <div class="chiffres">${tuiles(c)}</div></div>${gantt(D, P, j)}<div class="liste"><div class="surtitre">${majuscule(dateLongue(j))} · les activités et leurs locaux</div>${tableJour(D, P, j)}</div></section>`;
  }).join('');
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:11mm 12mm 13mm}${STYLE}</style></head><body>${pages}</body></html>`;

  // La couverture : la session d'un coup d'œil, et son profil jour par jour (écrits et étudiants à asseoir).
  const max = Math.max(1, ...jours.map(j => chiffresSession(D, P, j).etudiants));
  const barres = jours.map(j => {
    const c = chiffresSession(D, P, j);
    const h = Math.round((c.etudiants / max) * 100);
    return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:1mm;min-width:0">
      <span style="font-size:6.5pt;color:${C.marine};font-weight:700">${c.etudiants ? fmt(c.etudiants) : ''}</span>
      <div style="width:100%;height:${Math.max(1, h) * 0.42}mm;background:${c.sansPlace ? C.rouge : C.marine}"></div>
      <span style="font-size:6pt;color:${C.gris};white-space:nowrap">${dateCourte(j)}</span></div>`;
  }).join('');
  const couverture = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:0}${STYLE}
    .couv{width:297mm;height:210mm;display:flex;flex-direction:column;background:#fff}</style></head><body><div class="couv">
    ${filet(7)}
    <div style="padding:16mm 20mm 0;display:flex;flex-direction:column;gap:2mm">
      <div style="font-size:10pt;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:${C.marine}">Campus Erasme</div>
      <div style="font-size:24pt;font-weight:800;color:${C.orange}">Ilya Prigogine</div>
      <div style="font-size:9pt;color:${C.gris}">Institut Ilya Prigogine · HELB Ilya Prigogine${nom ? ` — ${esc(nom)}` : ''}</div>
      <h1 style="margin:10mm 0 0;font-size:34pt;line-height:1.05;font-weight:800;color:${C.marine}">La session de janvier ${d(jours[0]).getUTCFullYear()}</h1>
      <div style="font-size:13pt;color:${C.encre}">Les locaux proposés, jour par jour — ${periode}</div>
    </div>
    <div style="padding:9mm 20mm 0" class="chiffres">${tuiles(tout)}<div class="ch" style="background:${C.gris}"><b>${fmt(tout.inconnus)}</b><span>écrits sans effectif connu</span></div></div>
    <div style="padding:9mm 20mm 0;flex:1;display:flex;flex-direction:column">
      <div class="surtitre" style="color:${C.marine}">Étudiants à asseoir en écrit, jour par jour</div>
      <div style="flex:1;display:flex;gap:1.2mm;align-items:flex-end;border-bottom:0.4mm solid ${C.marine};padding-top:3mm;max-height:58mm">${barres}</div>
    </div>
    <div style="padding:6mm 20mm 9mm;font-size:7.5pt;color:${C.gris};line-height:1.5">
      Effectifs calculés par Lucie : inscrits de l’Institut (dispensés retirés) et fichier des inscrits par UE de la HELB ; une épreuve passée par groupes partage
      l’effectif de l’unité. Écrits : le plus petit local où l’épreuve tient en places d’examen, à une ou deux classes par local, sinon partagée entre
      plusieurs locaux ; puis les cours et les oraux. Proposition du ${produit} : rien n’est encore réservé.</div>
    ${filet(3)}
  </div></body></html>`;
  return { html, couverture };
}
