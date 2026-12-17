// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA SESSION DE JANVIER EN PDF À PRÉSENTER. Au dessin du campus
 * (ni IIP ni HELB : le filet aux couleurs des deux logos, « Ilya Prigogine » dans l'orange commun). A4 paysage : une couverture (chiffres de
 * la session, profil jour par jour), puis un jour par page — la journée des locaux heure par heure, puis les activités et leurs locaux.
 * Composé ici, rendu par `POST /api/impression/pdf` (page_css, couverture_html).
 */
import { chiffresSession, planDesBancs, placerDansLesBancs, nomDisposition, travauxExamens, CORRECTION_PAR_ECRIT } from './sessionJanvier.js';
import { couleurCursus } from './teinteCours.js';
import { statsSalles, PERIODES, ETABLISSEMENTS, PLAGES, niveauOccupation } from './statsSalles.js';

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
  .page{page-break-before:always}
  .page:first-child{page-break-before:auto}
  .page.suite{page-break-before:auto;margin-top:6mm}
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
function gantt(D, P, date, g = null) {
  const L = D.examens.lignes.filter(l => l.date === date);
  const occ = new Map(P.locaux.map(l => [l.nom, []]));
  // « Pour qui ? » : seules les activités des sections choisies paraissent, les autres ne se dessinent pas.
  for (const l of L) if (!g || g.tout || g.ligne(l)) for (const [nom, n] of P.parLigne.get(l.ri)?.locaux || []) occ.get(nom)?.push({ l, n });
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

/** Ce qui se passe dans un local, jour par jour (à afficher sur sa porte). */
function pageLocal(D, P, lc, jours) {
  const rows = jours.flatMap(j => D.examens.lignes.filter(l => l.date === j && (P.parLigne.get(l.ri)?.locaux || []).some(([n]) => n === lc.nom))
    .sort((a, b) => a.h1 - b.h1).map((l, k) => {
      const n = P.parLigne.get(l.ri).locaux.find(([x]) => x === lc.nom)[1];
      return `<tr><td style="white-space:nowrap">${k ? '' : `<b>${majuscule(dateCourte(j))}</b>`}</td><td style="white-space:nowrap">${heure(l.h1)}–${heure(l.h2)}</td>
        <td style="white-space:nowrap">${esc(l.section)} ${esc(l.annee)}${l.gr && !/^tous$/i.test(l.gr) ? ` <span class="gris">· gr. ${esc(l.gr)}</span>` : ''}</td>
        <td>${esc(l.intitule)}</td><td style="white-space:nowrap"><span class="pastille" style="background:${TEINTE[l.nature]}"></span>${NATURE[l.nature]}</td>
        <td class="num">${n != null ? fmt(n) : '<span class="gris">—</span>'}</td></tr>`;
    }));
  if (!rows.length) return '';
  return `<section class="page"><div class="tete"><div><div class="surtitre">Campus Erasme · session de janvier · liste par local</div><h2>${esc(lc.nom)}</h2></div>
    <div class="chiffres"><div class="ch" style="background:${C.marine}"><b>${lc.p1 ?? '?'}</b><span>places en examen (une classe)</span></div>
    <div class="ch" style="background:${C.bleu}"><b>${rows.length}</b><span>activités</span></div></div></div>
    <table><thead><tr><th>Jour</th><th>Heure</th><th>Section</th><th>Épreuve, cours</th><th>Nature</th><th style="text-align:right">Étudiants ici</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
}

const pc = x => (x == null ? '—' : `${Math.round(x * 100)} %`);
const TEINTE_ETAB = { iip: C.orange, helb: C.bleu, sans: C.gris, inconnu: '#B8C2D0' };
// Les niveaux d'occupation (l'étude des locaux) : orange sous 50 %, bleu de 50 à 70 %, vert au-delà.
const NIVEAU = { bas: C.orange, moyen: C.bleu, haut: C.vert };
const JOURS5 = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];
/** Les carrés jours × plages, puis le soir bâtiment par bâtiment. */
function carresPlages(S) {
  if (!S.parPlage) return '';
  const carre = t => { const h = Math.round((t || 0) * 100);
    return `<div style="position:relative;width:13mm;height:13mm;margin:0 auto;border:0.3mm solid #B8C2D0;background:#fff"><div style="position:absolute;left:0;right:0;bottom:0;height:${Math.min(100, h)}%;background:${NIVEAU[niveauOccupation(t)]}"></div><span style="position:absolute;left:0;right:0;text-align:center;font-weight:800;font-size:8pt;${h > 66 ? `bottom:calc(${h}% - 4.2mm);color:#fff` : `bottom:calc(${h}% + 0.6mm);color:${C.encre}`}">${h} %</span></div>`; };
  const grille = lignes => `<table style="border-collapse:separate;border-spacing:1mm;width:auto"><thead><tr><th></th>${JOURS5.map(j => `<th style="text-align:center">${j}</th>`).join('')}</tr></thead><tbody>${lignes.map(([n, tx]) => `<tr><th style="text-align:right;white-space:nowrap">${esc(n)}</th>${tx.map(t => `<td style="border:0;padding:0">${carre(t)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const leg = `<div class="legende"><b style="background:${C.orange}"></b>moins de 50 % <b style="background:${C.bleu}"></b>50 à 70 % <b style="background:${C.vert}"></b>plus de 70 %</div>`;
  return `<div class="surtitre" style="color:${C.marine};margin:4mm 0 1.5mm">L’occupation des salles de cours, jour par jour</div>${grille(PLAGES.map((p, b) => [p, S.parPlage.map(l => l[b])]))}
    ${S.soirBat?.length ? `<div class="surtitre" style="color:${C.marine};margin:4mm 0 1.5mm">Le soir (17 h 45 – 21 h 30), bâtiment par bâtiment</div>${grille(S.soirBat.map(x => [`${x.nom} (${x.salles} salles)`, x.taux]))}` : ''}${leg}`;
}
/** Les statistiques d'utilisation d'une période (`lib/statsSalles.js`), en deux pages : qui et quoi, puis chaque local. */
function pagesStats(D, periode, g, portee = '') {
  const S = g ? statsSalles(D, periode, g) : statsSalles(D, periode); if (!S) return '';
  const nom = PERIODES.find(([k]) => k === periode)[1];
  const tot = S.heures || 1;
  const t = (titre, entetes, lignes) => `<div>${titre ? `<div class="surtitre" style="color:${C.marine};margin:4mm 0 1.5mm">${titre}</div>` : ''}<table><thead><tr>${entetes.map(([h, d]) => `<th${d ? ' style="text-align:right"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${lignes.join('')}</tbody></table></div>`;
  const etab = t('Par qui', [['Établissement'], ['Heures', 1], ['Part', 1], ['Étudiants × heures', 1]], S.parEtab.map(o => `<tr><td><span class="pastille" style="background:${TEINTE_ETAB[o.cle]}"></span>${esc(o.nom)}</td><td class="num">${fmt(o.heures)}</td><td class="num">${pc(o.heures / tot)}</td><td class="num">${fmt(o.etuHeures)}</td></tr>`));
  const nat = t('Pour quoi', [['Nature'], ['Heures', 1], ['Part', 1], ['Étudiants × heures', 1]], S.parNature.map(o => `<tr><td>${esc(o.nom)}</td><td class="num">${fmt(o.heures)}</td><td class="num">${pc(o.heures / tot)}</td><td class="num">${fmt(o.etuHeures)}</td></tr>`));
  const sect = t('Par section et bloc', [['Établ.'], ['Section'], ['Bloc'], ['Heures', 1], ['Étudiants × heures', 1], ['Locaux', 1]], S.parSection.map(o => `<tr><td class="gris">${o.etab === 'iip' ? 'IIP' : 'HELB'}</td><td>${esc(o.section)}</td><td>${esc(o.bloc || '—')}</td><td class="num">${fmt(o.heures)}</td><td class="num">${fmt(o.etuHeures)}</td><td class="num">${o.locaux}</td></tr>`));
  const barre = l => { const s = l.iip + l.helb + l.sans + l.inconnu; return s ? `<div style="display:flex;height:2.4mm;width:30mm;background:${C.pale}">${['iip', 'helb', 'sans', 'inconnu'].map(k => (l[k] ? `<span style="width:${(l[k] / s) * 100}%;background:${TEINTE_ETAB[k]}"></span>` : '')).join('')}</div>` : ''; };
  const loc = t('', [['Local'], ['Places', 1], ['Heures', 1], ['Occupation', 1], ['Remplissage', 1], ['Qui']], S.parLocal.filter(l => l.heures || l.cours).map(l => `<tr><td>${esc(l.nom)}${l.cours ? '' : ' <span class="gris">· spécialisé</span>'}</td><td class="num">${l.cap ?? '?'}</td><td class="num">${fmt(l.heures)}</td><td class="num"${l.occupation != null ? ` style="color:${NIVEAU[niveauOccupation(l.occupation)]};font-weight:700"` : ''}>${pc(l.occupation)}</td><td class="num">${pc(l.remplissage)}</td><td>${barre(l)}</td></tr>`));
  const presents = new Set(S.parEtab.filter(o => o.heures > 0).map(o => o.cle));
  const leg = `<div class="legende">${['iip', 'helb', 'sans', 'inconnu'].filter(k => presents.has(k)).map(k => `<b style="background:${TEINTE_ETAB[k]}"></b>${ETABLISSEMENTS[k]}`).join('')} · occupation : part des heures ouvrables en semaine ; remplissage : étudiants ÷ places</div>`;
  return `<section class="page"><div class="tete"><div><div class="surtitre">Campus Erasme · l’utilisation des locaux${portee ? ` · ${esc(portee)}` : ''}</div><h2>${esc(nom)}</h2></div>
    <div class="chiffres"><div class="ch" style="background:${C.marine}"><b>${fmt(S.heures)}</b><span>heures sur ${S.duree} ${S.unite}</span></div>
    <div class="ch" style="background:${C.bleu}"><b>${fmt(S.etuHeures)}</b><span>étudiants × heures</span></div>
    <div class="ch" style="background:${C.vert}"><b>${S.parLocal.filter(l => l.heures).length}</b><span>locaux utilisés</span></div></div></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8mm">${etab}${nat}</div>${sect}</section>
    ${S.parPlage ? `<section class="page"><div class="surtitre" style="margin-bottom:2mm">${esc(nom)} · jour par jour</div>${carresPlages(S)}</section>` : ''}
    <section class="page"><div class="surtitre" style="margin-bottom:2mm">${esc(nom)} · chaque local</div>${loc}${leg}</section>`;
}

/**
 * La pièce des salles du campus, au choix. `parties` : { couverture, journee, liste, parLocal, stats: ['q1', 'janvier', 'q2'] } ;
 * `jours` : les dates de janvier retenues (toutes par défaut). Rend { html, couverture } (couverture null si non demandée).
 */
export function documentSalles(D0, P, { nom = '', parties = { couverture: true, journee: true, liste: true }, jours: choix = null, garde: g = null, portee = '' } = {}) {
  // « Pour qui ? » : les listes, la couverture et les chiffres ne portent que les sections retenues ; le visuel aussi.
  const filtre = g && !g.tout;
  const D = filtre && D0.examens ? { ...D0, examens: { ...D0.examens, lignes: D0.examens.lignes.filter(l => g.ligne(l)) } } : D0;
  const janv = !!(D.examens && P);
  const jours = !janv ? [] : P.jours.filter(j => D.examens.lignes.some(l => l.date === j && l.nature !== 'aucune') && (!choix || choix.includes(j)));
  const sur = `Campus Erasme · session de janvier${portee ? ` · ${esc(portee)}` : ''}`;
  const blocs = [];
  if (janv && (parties.journee || parties.liste)) for (const j of jours) {
    const c = chiffresSession(D, P, j);
    const tete = `<div class="tete"><div><div class="surtitre">${sur}</div><h2>${majuscule(dateLongue(j))}</h2></div><div class="chiffres">${tuiles(c)}</div></div>`;
    if (parties.journee) blocs.push(`<section class="page">${tete}${gantt(D0, P, j, g)}</section>`);
    if (parties.liste) blocs.push(`<section class="page">${parties.journee ? `<div class="surtitre" style="margin-bottom:2mm">${majuscule(dateLongue(j))} · les activités et leurs locaux</div>` : tete}${tableJour(D, P, j)}</section>`);
  }
  if (janv && parties.parLocal) for (const lc of P.locaux.slice().reverse()) blocs.push(pageLocal(D, P, lc, jours));
  for (const p of parties.stats || []) blocs.push(pagesStats(D0, p, g, portee));
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:11mm 12mm 13mm}${STYLE}</style></head><body>${blocs.filter(Boolean).join('') || '<p>Rien à imprimer.</p>'}</body></html>`;
  if (!parties.couverture || !janv || !jours.length) return { html, couverture: null };
  return { html, couverture: couvertureJanvier(D, P, jours, nom, portee) };
}

export function documentSessionJanvier(D, P, { nom = '' } = {}) {
  return documentSalles(D, P, { nom, parties: { couverture: true, journee: true, liste: true } });
}

function couvertureJanvier(D, P, jours, nom, portee = '') {
  const tout = chiffresSession(D, P);
  const periode = `du ${dateLongue(jours[0])} au ${dateLongue(jours[jours.length - 1])}`;
  const produit = new Date().toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' });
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
      <div style="font-size:13pt;color:${C.encre}">Les locaux proposés, jour par jour — ${periode}</div>${portee ? `<div style="font-size:11pt;color:${C.marine};font-weight:700">${esc(portee)}</div>` : ''}
    </div>
    <div style="padding:9mm 20mm 0" class="chiffres">${tuiles(tout)}<div class="ch" style="background:${C.gris}"><b>${fmt(tout.inconnus)}</b><span>écrits sans effectif connu</span></div></div>
    <div style="padding:9mm 20mm 0;flex:1;display:flex;flex-direction:column">
      <div class="surtitre" style="color:${C.marine}">Étudiants à asseoir en écrit, jour par jour</div>
      <div style="flex:1;display:flex;gap:1.2mm;align-items:flex-end;border-bottom:0.4mm solid ${C.marine};padding-top:3mm;max-height:58mm">${barres}</div>
    </div>
    <div style="padding:6mm 20mm 9mm;font-size:7.5pt;color:${C.gris};line-height:1.5">
      Effectifs calculés par Lucie : inscrits de l’Institut (dispensés retirés) et fichier des inscrits par UE de la HELB ; une épreuve passée par groupes partage
      l’effectif de l’unité. Écrits : le plus petit local où l’épreuve tient en places d’examen, à une ou deux classes par local, sinon partagée entre
      plusieurs locaux ; puis les cours et les oraux. ${D.examens.statut === 'valide' ? `Répartition validée par ${esc(D.examens.valide_par)}${D.examens.valide_le ? ` le ${new Date(String(D.examens.valide_le).replace(' ', 'T') + 'Z').toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''} ; pièce produite le ${produit}.` : `Proposition du ${produit} : rien n’est encore réservé.`}</div>
    ${filet(3)}
  </div></body></html>`;
  return couverture;
}

/** LA LISTE DES EXAMENS ET DE LEURS SURVEILLANTS (Charles, 15/12/2026 : « une liste très structurée, par jour, classée par heure, des
 *  examens ; avec le local ; le nombre d'étudiants / le nombre de places disponibles en configuration d'examen ; le nombre de surveillants,
 *  titulaire compris »). Un jour par page (A4 paysage) : les écrits local par local, regroupés par heure de début ; puis les oraux et les
 *  cours du jour avec leurs locaux. `S` = surveillanceSession, `places` = Map local → { p1, p2 } (grille des places en examen). */
export function documentSurveillance(D, P, S, places, { jours: choix = null } = {}) {
  const jours = P.jours.filter(j => !choix || choix.includes(j));
  const cap = x => { const p = places.get(x.local); if (!p) return null; return x.epreuves.length > 1 ? (p.p2 || p.p1) * x.epreuves.length : p.p1; };
  const pages = jours.map(j => {
    const L = S.filter(x => x.date === j).sort((a, b) => a.h1 - b.h1 || a.local.localeCompare(b.local, 'fr', { numeric: true }));
    const faut = L.reduce((t, x) => t + x.faut, 0), manque = L.reduce((t, x) => t + x.manque, 0), etu = L.reduce((t, x) => t + x.etudiants, 0);
    const ecrits = new Set(L.flatMap(x => x.epreuves.map(e => e.l.ri))).size;
    const tete = `<div class="tete"><div><div class="surtitre">Campus Erasme · session de janvier · examens et surveillances</div><h2>${majuscule(dateLongue(j))}</h2></div>
      <div class="chiffres">${[[C.marine, fmt(ecrits), 'écrits'], [C.bleu, fmt(etu), 'étudiants assis'], [C.violet, fmt(faut), 'surveillants nécessaires'], [manque ? C.rouge : C.vert, fmt(manque), 'à trouver']]
        .map(([f, b, s]) => `<div class="ch" style="background:${f}"><b>${b}</b><span>${s}</span></div>`).join('')}</div></div>`;
    let debut = null; const rows = [];
    for (const x of L) {
      if (x.h1 !== debut) { debut = x.h1; rows.push(`<tr><td colspan="6" style="background:${C.pale};font-weight:800;color:${C.marine}">${heure(x.h1)}</td></tr>`); }
      const c = cap(x);
      const ep = x.epreuves.map((e, k) => `<div>${x.epreuves.length > 1 ? `<b>${String.fromCharCode(65 + k)}</b> · ` : ''}${esc(e.l.section)} ${esc(e.l.annee)}${e.l.gr && !/^tous$/i.test(e.l.gr) ? ` <span class="gris">gr. ${esc(e.l.gr)}</span>` : ''} — ${esc(e.l.intitule)}${e.n ? ` <span class="gris">(${e.n})</span>` : ''}${e.inclusif ? ' <span class="gris">· inclusif</span>' : ''}</div>`).join('');
      const qui = x.personnes.map(p => `${esc(p.nom)}${p.titulaire ? ' <span class="gris">(tit.)</span>' : ''}`).join(', ') || '<span class="gris">—</span>';
      rows.push(`<tr><td style="white-space:nowrap">${heure(x.h1)}–${heure(x.h2)}</td><td style="white-space:nowrap;font-weight:700">${esc(x.local)}</td><td>${ep}</td>
        <td class="num">${fmt(x.etudiants)} / ${c != null ? fmt(c) : '?'}${c != null && x.etudiants > c ? ' <span class="rouge">trop</span>' : ''}</td>
        <td class="num">${Math.min(x.personnes.length, x.faut)} / ${x.faut}${x.manque ? ` <span class="rouge">−${x.manque}</span>` : ''}</td><td>${qui}</td></tr>`);
    }
    const autres = D.examens.lignes.filter(l => l.date === j && (l.nature === 'oral' || l.nature === 'cours')).sort((a, b) => a.h1 - b.h1);
    const tAutres = !autres.length ? '' : `<div class="surtitre" style="margin:5mm 0 2mm">Oraux, cours et TP du jour</div><table><thead><tr><th>Heure</th><th>Section</th><th>Activité</th><th>Nature</th><th style="text-align:right">Étudiants</th><th>Local</th><th>Titulaire</th></tr></thead><tbody>${autres.map(l => {
      const r = P.parLigne.get(l.ri);
      return `<tr><td style="white-space:nowrap">${heure(l.h1)}–${heure(l.h2)}</td><td style="white-space:nowrap">${esc(l.section)} ${esc(l.annee)}</td><td>${esc(l.intitule)}</td><td>${NATURE[l.nature]}</td>
        <td class="num">${l.eff != null ? fmt(l.eff) : '—'}</td><td>${(r?.locaux || []).map(([n]) => esc(n)).join(', ') || '<span class="gris">—</span>'}</td><td>${esc(l.titulaire || '—')}</td></tr>`; }).join('')}</tbody></table>`;
    return `<section class="page">${tete}<table><thead><tr><th>Heure</th><th>Local</th><th>Épreuve(s)</th><th style="text-align:right">Étudiants / places</th><th style="text-align:right">Surveillants</th><th>Qui (titulaire compris)</th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="6" class="gris">Aucun écrit ce jour-là.</td></tr>'}</tbody></table>
      <div class="legende">Places : la grille des places en examen — une épreuve seule, une place entre ; à deux épreuves ou plus, A/B. Surveillants nécessaires : selon la règle de chaque local (par défaut 2 d’office, un de plus par tranche de 40 étudiants) ; le titulaire compte.</div>${tAutres}</section>`;
  });
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:11mm 12mm 13mm}${STYLE}</style></head><body>${pages.join('') || '<p>Rien à imprimer.</p>'}</body></html>`;
}

/* LES IMPRESSIONS DU GESTIONNAIRE DES EXAMENS : par cursus, par local (avec le plan des bancs), par personne (la liste, puis une
 * convocation par surveillant). Mêmes données que l'écran : `surveillanceSession`. */
const capDe = (x, places) => { const p = places.get(x.local); if (!p) return null; return x.epreuves.length > 1 ? (p.p2 || p.p1) * x.epreuves.length : p.p1; };
const triS = (a, b) => a.date.localeCompare(b.date) || a.h1 - b.h1 || a.local.localeCompare(b.local, 'fr', { numeric: true });
const cursusE = e => `${e.l.section || ''}${e.l.annee ? ` ${e.l.annee}` : ''}`.trim() || '—';
const qui = x => x.personnes.map(p => `${esc(p.nom)}${p.titulaire ? ' <span class="gris">(tit.)</span>' : ''}`).join(', ') || '<span class="gris">—</span>';
const surv = x => `${Math.min(x.personnes.length, x.faut)} / ${x.faut}${x.manque ? ` <span class="rouge">−${x.manque}</span>` : ''}`;
const enveloppe = (pages, orient = 'landscape') => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>@page{size:A4 ${orient};margin:11mm 12mm 13mm}${STYLE}
  .plans{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm;margin-top:4mm}
  .plan{border:0.2mm solid ${C.filet};padding:2mm;page-break-inside:avoid}
  .plan h4{margin:0 0 1mm;font-size:8pt;color:${C.marine}}
  .conv{border:0.3mm solid ${C.filet};border-left:1.2mm solid ${C.marine};padding:4mm 5mm;margin-bottom:5mm;page-break-inside:avoid}
  .conv h3{margin:0 0 1mm;font-size:13pt;color:${C.marine}}
</style></head><body>${pages.join('') || '<p>Rien à imprimer.</p>'}</body></html>`;
const tete = (sur, titre, ch) => `<div class="tete"><div><div class="surtitre">${sur}</div><h2>${titre}</h2></div>
  <div class="chiffres">${ch.map(([f, b, s]) => `<div class="ch" style="background:${f}"><b>${b}</b><span>${s}</span></div>`).join('')}</div></div>`;
const chiffresDe = L => { const faut = L.reduce((t, x) => t + x.faut, 0), manque = L.reduce((t, x) => t + x.manque, 0);
  return [[C.marine, fmt(L.length), 'locaux-créneaux'], [C.bleu, fmt(L.reduce((t, x) => t + x.etudiants, 0)), 'étudiants assis'], [C.violet, fmt(faut), 'surveillants nécessaires'], [manque ? C.rouge : C.vert, fmt(manque), 'à trouver']]; };

/** Par cursus : une page par cursus (section et année), ses écrits jour par jour, les locaux, les étudiants et les surveillants. */
export function documentExamensCursus(D, P, S, places, { cursus: choix = null } = {}) {
  const tous = [...new Set(S.flatMap(x => x.epreuves.map(cursusE)))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  const pages = tous.filter(c => !choix || choix.includes(c)).map(c => {
    const L = S.filter(x => x.epreuves.some(e => cursusE(e) === c)).sort(triS);
    let jour = null; const rows = [];
    for (const x of L) {
      if (x.date !== jour) { jour = x.date; rows.push(`<tr><td colspan="6" style="background:${C.pale};font-weight:800;color:${C.marine}">${majuscule(dateLongue(x.date))}</td></tr>`); }
      const ep = x.epreuves.filter(e => cursusE(e) === c).map(e => `<div>${esc(e.l.intitule)}${e.l.gr && !/^tous$/i.test(e.l.gr) ? ` <span class="gris">gr. ${esc(e.l.gr)}</span>` : ''}${e.n ? ` <span class="gris">(${e.n})</span>` : ''}</div>`).join('');
      const avec = x.epreuves.filter(e => cursusE(e) !== c).map(cursusE);
      rows.push(`<tr><td style="white-space:nowrap">${heure(x.h1)}–${heure(x.h2)}</td><td style="white-space:nowrap;font-weight:700">${esc(x.local)}</td><td>${ep}${avec.length ? `<div class="gris">avec ${esc(avec.join(', '))} (A/B)</div>` : ''}</td>
        <td class="num">${fmt(x.etudiants)}</td><td class="num">${surv(x)}</td><td>${qui(x)}</td></tr>`);
    }
    return `<section class="page">${tete('Campus Erasme · session de janvier · par cursus', `<span class="pastille" style="background:${couleurCursus(c)};width:4mm;height:4mm"></span>${esc(c)}`, chiffresDe(L))}
      <table><thead><tr><th>Heure</th><th>Local</th><th>Épreuve(s)</th><th style="text-align:right">Étudiants</th><th style="text-align:right">Surveillants</th><th>Qui</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
  });
  return enveloppe(pages);
}

function svgPlan(D, x) {
  const pl = planDesBancs(D, x.local);
  const { bancs, sansBanc, disposition, versions = [] } = placerDansLesBancs(pl, x.epreuves.map(e => e.n || 0));
  const T = 14, G = 3, A = 8, allees = new Set(pl.allees || []);
  const yDe = r => r * (T + G) + [...allees].filter(a => a <= r).length * A;
  const l = pl.par_rangee * (T + G), h = yDe(pl.rangees - 1) + T;
  const r = bancs.map(([rg, c, e, libre, v]) => `<rect x="${c * (T + G)}" y="${yDe(rg)}" width="${T}" height="${T}" rx="2" fill="${e == null ? (libre ? '#fff' : '#EEF1F5') : couleurCursus(x.epreuves[e].l.section)}" fill-opacity="${e == null ? 1 : (e % 2 ? 0.65 : 1)}" stroke="${libre ? '#B4BECB' : '#D5DAE1'}" stroke-width="0.5"${libre ? ' stroke-dasharray="2 1.5"' : ''}/>${v ? `<text x="${c * (T + G) + T / 2}" y="${yDe(rg) + T * 0.72}" text-anchor="middle" fill="#fff" font-size="${T * 0.62}" font-weight="700">${v}</text>` : ''}`).join('');
  return `<svg viewBox="-2 -2 ${l + 4} ${h + 14}" style="width:100%;max-height:52mm">${r}<rect x="0" y="${h + 6}" width="${l - G}" height="5" rx="1" fill="#C9D0D9"/><text x="${l / 2}" y="${h + 13.5}" text-anchor="middle" fill="#64748B" font-size="4">tableau</text></svg>
    <div class="gris" style="font-size:6.5pt">${esc(nomDisposition(disposition))} · ${pl.approx ? 'plan approché depuis les places' : `${pl.rangees} rangées × ${pl.par_rangee} bancs`}${sansBanc ? ` · <span class="rouge">${sansBanc} sans banc</span>` : ''}${versions.length ? ` · <b>questionnaires a/b</b> pour ${versions.map(k => x.epreuves.length > 1 ? String.fromCharCode(65 + k) : 'l’épreuve').join(', ')} (deux voisins n’ont jamais le même)` : ''}</div>`;
}

/** Par local : une page par local, ses créneaux d'écrit, puis le plan des bancs de chaque créneau. */
export function documentExamensLocaux(D, P, S, places, { locaux: choix = null } = {}) {
  const locs = [...new Set(S.map(x => x.local))].filter(l => !choix || choix.includes(l)).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  const pages = locs.map(lc => {
    const L = S.filter(x => x.local === lc).sort(triS), p = places.get(lc);
    const rows = L.map(x => { const c = capDe(x, places);
      return `<tr><td style="white-space:nowrap">${dateCourte(x.date)}</td><td style="white-space:nowrap">${heure(x.h1)}–${heure(x.h2)}</td>
      <td>${x.epreuves.map((e, k) => `<div><span class="pastille" style="background:${couleurCursus(e.l.section)}"></span>${x.epreuves.length > 1 ? `<b>${String.fromCharCode(65 + k)}</b> · ` : ''}${esc(cursusE(e))} — ${esc(e.l.intitule)}${e.n ? ` <span class="gris">(${e.n})</span>` : ''}</div>`).join('')}</td>
      <td class="num">${fmt(x.etudiants)} / ${c != null ? fmt(c) : '?'}</td><td class="num">${surv(x)}</td><td>${qui(x)}</td></tr>`; }).join('');
    const plans = L.map(x => `<div class="plan"><h4>${dateCourte(x.date)} · ${heure(x.h1)}–${heure(x.h2)}</h4>
      <div style="font-size:6.5pt;margin-bottom:1mm">${x.epreuves.map((e, k) => `<span class="pastille" style="background:${couleurCursus(e.l.section)};opacity:${k % 2 ? 0.65 : 1}"></span>${x.epreuves.length > 1 ? `${String.fromCharCode(65 + k)} · ` : ''}${esc(cursusE(e))}${e.n ? ` (${e.n})` : ''}`).join(' &nbsp; ')}</div>${svgPlan(D, x)}</div>`).join('');
    return `<section class="page">${tete('Campus Erasme · session de janvier · par local', esc(lc), chiffresDe(L))}
      <table><thead><tr><th>Jour</th><th>Heure</th><th>Épreuve(s)</th><th style="text-align:right">Étudiants / places</th><th style="text-align:right">Surveillants</th><th>Qui</th></tr></thead><tbody>${rows}</tbody></table>
      ${p ? `<div class="legende">Grille des places : ${p.p1} seul (une place entre)${p.p2 ? `, ${p.p2} par épreuve à deux (A/B)` : ''}. Les bancs en pointillé restent vides (le damier est indiqué sous chaque plan).</div>` : ''}
      <div class="surtitre" style="margin-top:5mm">Le plan des bancs, créneau par créneau</div><div class="plans">${plans}</div></section>`;
  });
  return enveloppe(pages);
}

const parPersonne = S => {
  const par = new Map();
  for (const x of S) for (const p of x.personnes) (par.get(p.nom) || par.set(p.nom, []).get(p.nom)).push({ x, p });
  return [...par.entries()].map(([nom, L]) => {
    L.sort((a, b) => triS(a.x, b.x));
    const conflits = L.filter((a, i) => L.some((b, k) => k !== i && b.x.date === a.x.date && b.x.local !== a.x.local && a.x.h1 < b.x.h2 && b.x.h1 < a.x.h2));
    return { nom, L, conflits };
  }).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
};

/** Par personne : la liste de toutes les surveillances (une ligne par créneau, regroupées par personne). */
export function documentExamensPersonnes(D, P, S) {
  const liste = parPersonne(S);
  const rows = liste.map(({ nom, L, conflits }) => `<tr><td colspan="5" style="background:${C.pale};font-weight:800;color:${C.marine}">${esc(nom)} <span class="gris" style="font-weight:400">· ${L.length} créneau${L.length > 1 ? 'x' : ''}</span>${conflits.length ? ' <span class="rouge">· deux locaux à la même heure</span>' : ''}</td></tr>`
    + L.map(({ x, p }) => `<tr><td style="white-space:nowrap">${dateCourte(x.date)}</td><td style="white-space:nowrap">${heure(x.h1)}–${heure(x.h2)}</td><td style="white-space:nowrap;font-weight:700">${esc(x.local)}${conflits.some(c => c.x === x) ? ' <span class="rouge">!</span>' : ''}</td>
      <td>${x.epreuves.map(e => `${esc(cursusE(e))} — ${esc(e.l.intitule)}`).join('<br>')}</td><td>${p.titulaire ? 'titulaire' : 'surveillant'}</td></tr>`).join('')).join('');
  const page = `<section class="page">${tete('Campus Erasme · session de janvier · par personne', 'Les surveillances, personne par personne',
    [[C.marine, fmt(liste.length), 'personnes'], [C.bleu, fmt(liste.reduce((t, x) => t + x.L.length, 0)), 'surveillances'], [liste.some(x => x.conflits.length) ? C.rouge : C.vert, fmt(liste.filter(x => x.conflits.length).length), 'dans deux locaux à la fois']])}
    <table><thead><tr><th>Jour</th><th>Heure</th><th>Local</th><th>Épreuve(s)</th><th>Rôle</th></tr></thead><tbody>${rows}</tbody></table></section>`;
  return enveloppe([page], 'portrait');
}

/** Une convocation par personne : ses surveillances, à remettre ou à envoyer. */
export function documentConvocations(D, P, S) {
  const blocs = parPersonne(S).map(({ nom, L, conflits }) => `<div class="conv"><div class="surtitre">Campus Erasme · session de janvier · surveillance des examens</div><h3>${esc(nom)}</h3>
    <p style="margin:0 0 2mm">Vous êtes attendu·e aux examens suivants, un quart d'heure avant le début.${conflits.length ? ' <span class="rouge">Deux locaux à la même heure : à régler avec le secrétariat.</span>' : ''}</p>
    <table><thead><tr><th>Jour</th><th>Heure</th><th>Local</th><th>Épreuve(s)</th><th style="text-align:right">Étudiants</th><th>Avec</th></tr></thead><tbody>${L.map(({ x, p }) =>
      `<tr><td style="white-space:nowrap">${majuscule(dateLongue(x.date))}</td><td style="white-space:nowrap">${heure(x.h1)}–${heure(x.h2)}</td><td style="white-space:nowrap;font-weight:700">${esc(x.local)}</td>
      <td>${x.epreuves.map(e => `${esc(cursusE(e))} — ${esc(e.l.intitule)}`).join('<br>')}${p.titulaire ? ' <span class="gris">(titulaire)</span>' : ''}</td><td class="num">${fmt(x.etudiants)}</td>
      <td>${x.personnes.filter(q => q.nom !== nom).map(q => esc(q.nom)).join(', ') || '<span class="gris">—</span>'}</td></tr>`).join('')}</tbody></table></div>`);
  return enveloppe([`<section class="page">${blocs.join('')}</section>`], 'portrait');
}

/* LES EXAMENS, UNE LIGNE PAR EXAMEN (Charles, 16/12/2026 : « la liste des examens d'une journée, avec le professeur titulaire, qui
 * surveille d'office, et les surveillants » ; tranché : par examen ET par local, au choix). Un examen = une ligne d'écrit du fichier ;
 * ses locaux et, pour chacun, ses étudiants et ses surveillants. Une page par jour ; la session = tous les jours choisis. */
const examensDuJour = (S, j) => {
  const parRi = new Map();
  for (const x of S.filter(y => y.date === j)) for (const e of x.epreuves) {
    const k = e.l.ri; if (!parRi.has(k)) parRi.set(k, { l: e.l, locaux: [] });
    parRi.get(k).locaux.push({ x, n: e.n, partage: x.epreuves.filter(f => f.l.ri !== k).map(cursusE) });
  }
  return [...parRi.values()].sort((a, b) => a.l.h1 - b.l.h1 || cursusE({ l: a.l }).localeCompare(cursusE({ l: b.l }), 'fr', { numeric: true }));
};
const titulaireDe = ex => {
  const noms = new Set(); if (ex.l.titulaire) String(ex.l.titulaire).split(/\s*[,;/]\s*|\s+et\s+/).filter(Boolean).forEach(n => noms.add(n.trim()));
  for (const { x } of ex.locaux) x.personnes.filter(p => p.titulaire).forEach(p => noms.add(p.nom));
  return [...noms];
};
export function documentListeExamens(D, P, S, places, { jours: choix = null } = {}) {
  const jours = [...new Set(S.map(x => x.date))].filter(j => !choix || choix.includes(j)).sort();
  const pages = jours.map(j => {
    const E = examensDuJour(S, j), L = S.filter(x => x.date === j);
    let debut = null; const rows = [];
    for (const ex of E) {
      if (ex.l.h1 !== debut) { debut = ex.l.h1; rows.push(`<tr><td colspan="6" style="background:${C.pale};font-weight:800;color:${C.marine}">${heure(ex.l.h1)}</td></tr>`); }
      const tit = titulaireDe(ex);
      const locs = ex.locaux.map(({ x, n, partage }) => {
        const s = x.personnes.map(p => `${esc(p.nom)}${p.titulaire ? ' <span class="gris">(tit.)</span>' : ''}`);
        return `<div style="margin-bottom:0.8mm"><b>${esc(x.local)}</b> <span class="gris">· ${n != null ? `${fmt(n)} étud.` : '—'}${partage.length ? ` · avec ${esc(partage.join(', '))}` : ''}</span><br>${s.length ? s.join(', ') : '<span class="gris">aucun surveillant nommé</span>'}${x.manque ? ` <span class="rouge">· ${x.manque} à trouver</span>` : ''}</div>`;
      }).join('');
      rows.push(`<tr><td style="white-space:nowrap">${heure(ex.l.h1)}–${heure(ex.l.h2)}</td><td style="white-space:nowrap"><span class="pastille" style="background:${couleurCursus(ex.l.section)}"></span>${esc(cursusE({ l: ex.l }))}${ex.l.gr && !/^tous$/i.test(ex.l.gr) ? ` <span class="gris">gr. ${esc(ex.l.gr)}</span>` : ''}</td>
        <td>${esc(ex.l.intitule)}</td><td class="num">${ex.l.eff != null ? fmt(ex.l.eff) : fmt(ex.locaux.reduce((t, y) => t + (y.n || 0), 0))}</td>
        <td>${tit.length ? tit.map(esc).join(', ') : '<span class="gris">—</span>'}</td><td>${locs}</td></tr>`);
    }
    return `<section class="page">${tete('Campus Erasme · session de janvier · les examens du jour', majuscule(dateLongue(j)), [
      [C.marine, fmt(E.length), 'examens'], [C.bleu, fmt(L.reduce((t, x) => t + x.etudiants, 0)), 'étudiants assis'], [C.violet, fmt(L.reduce((t, x) => t + x.faut, 0)), 'surveillants nécessaires'],
      [L.some(x => x.manque) ? C.rouge : C.vert, fmt(L.reduce((t, x) => t + x.manque, 0)), 'à trouver']])}
      <table><colgroup><col style="width:9%"><col style="width:11%"><col style="width:25%"><col style="width:7%"><col style="width:14%"><col style="width:34%"></colgroup><thead><tr><th>Heure</th><th>Cursus</th><th>Examen</th><th style="text-align:right">Étudiants</th><th>Titulaire (surveille d’office)</th><th>Locaux et surveillants</th></tr></thead><tbody>${rows.join('')}</tbody></table>
      <div class="legende">Le titulaire surveille d’office dans le premier local de son examen ; les surveillants sont nommés local par local. Surveillants nécessaires : selon la règle de chaque local (par défaut 2 d’office, un de plus par tranche de 40 étudiants) ; le titulaire compte.</div></section>`;
  });
  return enveloppe(pages);
}

/* LE PLAN ET L'AFFICHE DE CHAQUE EXAMEN, selon un modèle de la Configuration (`examens.modeles`) : une page par local et par créneau
 * d'écrit — ce qu'on affiche sur la porte, ou le plan des bancs seul. */
export function documentAffichesExamens(D, P, S, places, { modele = null, locaux: choix = null } = {}) {
  const M = modele || D.examens?.modeles?.modeles?.[0] || { nom: 'Affiche', orientation: 'portrait', titre: 'grand', blocs: ['epreuves', 'surveillants', 'plan', 'consignes'], consignes: '' };
  const a = b => (M.blocs || []).includes(b);
  const L = S.filter(x => !choix || choix.includes(x.local)).sort(triS);
  const grand = M.titre !== 'normal', paysage = M.orientation === 'paysage';
  const pages = L.map(x => {
    const ep = x.epreuves.map((e, k) => `<div style="font-size:${grand ? 13 : 10}pt;margin-bottom:1.5mm"><span class="pastille" style="background:${couleurCursus(e.l.section)};width:3.4mm;height:3.4mm;opacity:${k % 2 ? 0.65 : 1}"></span>${x.epreuves.length > 1 ? `<b>${String.fromCharCode(65 + k)}</b> · ` : ''}<b>${esc(cursusE(e))}</b> — ${esc(e.l.intitule)}${e.n ? ` <span class="gris">(${fmt(e.n)} étudiants)</span>` : ''}</div>`).join('');
    const sv = x.personnes.map(p => `${esc(p.nom)}${p.titulaire ? ' <span class="gris">(titulaire)</span>' : ''}`).join(' · ') || '<span class="gris">à désigner</span>';
    return `<section class="page">
      <div class="surtitre">Campus Erasme · session de janvier · examen</div>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:8mm;border-bottom:0.5mm solid ${C.marine};padding-bottom:2mm;margin-bottom:4mm">
        <h2 style="font-size:${grand ? 40 : 22}pt;margin:1mm 0 0">${esc(x.local)}</h2>
        <div style="text-align:right;color:${C.marine}"><div style="font-size:${grand ? 15 : 11}pt;font-weight:800">${majuscule(dateLongue(x.date))}</div><div style="font-size:${grand ? 22 : 14}pt;font-weight:800">${heure(x.h1)} – ${heure(x.h2)}</div></div>
      </div>
      ${a('epreuves') ? `<div style="margin-bottom:4mm">${ep}</div>` : ''}
      ${a('surveillants') ? `<div style="margin-bottom:4mm;font-size:${grand ? 11 : 9}pt"><span class="surtitre" style="letter-spacing:.1em">Surveillance</span><br>${sv}</div>` : ''}
      ${a('plan') ? `<div style="max-width:${paysage ? '100%' : '170mm'}">${svgPlan(D, x).replace('max-height:52mm', `max-height:${paysage ? 135 : 150}mm`)}</div>` : ''}
      ${a('consignes') && M.consignes ? `<div style="margin-top:5mm;border-left:1.2mm solid ${C.orange};padding:2mm 4mm;background:${C.pale};font-size:${grand ? 11 : 9}pt">${esc(M.consignes)}</div>` : ''}
    </section>`;
  });
  return enveloppe(pages, paysage ? 'landscape' : 'portrait');
}

/* LES SURVEILLANTS : LEURS HEURES ET LEUR CHARGE (Charles, 16/12/2026 : « une liste détaillée des surveillants, du nombre d'heures
 * qu'ils font et d'un calcul au prorata de leurs horaires si on les connaît »). Par personne : surveillances, heures, demi-journées
 * (matin avant 12 h 30, après-midi ensuite), dont comme titulaire. La règle (Charles) : un dixième de charge = une demi-journée de
 * surveillance, et une demi-journée = 4 h de travail (deux examens de 2 h) — le dû = ETP × 40 h. À côté, la part équitable des heures : toutes les heures de surveillance des personnes dont la
 * charge est connue, partagées au prorata de leur ETP. Le nom du fichier se rapproche de la fiche d'enseignant (nom de famille,
 * initiale du prénom s'il en faut une) ; sinon « charge inconnue ». */
const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z' -]/g, ' ').replace(/\s+/g, ' ').trim();
const TITRES = new Set(['MME', 'MMES', 'M', 'MR', 'MM', 'DR', 'PR', 'MLLE', 'MADAME', 'MONSIEUR']);
export function rapprocherEnseignant(nomFichier, enseignants) {
  // Un nom complet « NOM Prénom » (nom en capitales, prénom en minuscules) : le nom de famille est la partie en capitales, et le prénom
  // doit concorder — « BALDO Laurent » n'est pas « LAURENT Lisa » (Charles, 17/12/2026).
  const bruts = String(nomFichier || '').replace(/\./g, ' ').split(/\s+/).filter(Boolean);
  const caps = bruts.filter(m => /\p{L}{3}/u.test(m) && m === m.toUpperCase()), prenoms = bruts.filter(m => /\p{Ll}/u.test(m) && m.length > 2);
  if (caps.length && prenoms.length) {
    const nf = sansAccent(caps.join(' ')), pr = sansAccent(prenoms.join(' '));
    const c = enseignants.filter(e => sansAccent(e.nom) === nf
      && (sansAccent(e.prenom).startsWith(pr.split(' ')[0]) || pr.startsWith(sansAccent(e.prenom).split(' ')[0] || '§')));
    if (c.length === 1) return c[0];
    if (c.length > 1) return null;
    // Le prénom ne concorde avec aucune fiche du même nom : ce n'est pas elle.
    if (enseignants.some(e => sansAccent(e.nom) === nf)) return null;
    if (enseignants.some(e => sansAccent(e.nom).split(' ').some(x => sansAccent(pr).split(' ').includes(x)))) return null;
  }
  const mots = sansAccent(nomFichier).split(' ').filter(m => m && !TITRES.has(m.replace(/\.$/, '')));
  const initiales = mots.filter(m => m.replace(/[.-]/g, '').length <= 2).map(m => m[0]);
  const nomF = mots.filter(m => m.replace(/[.-]/g, '').length > 2).join(' ');
  if (!nomF) return null;
  const memes = enseignants.filter(e => { const n = sansAccent(e.nom); return n === nomF || n.split(' ').includes(nomF) || nomF.split(' ').includes(n); });
  if (memes.length <= 1) return memes[0] || null;
  const parInit = memes.filter(e => initiales.some(i => sansAccent(e.prenom).startsWith(i)));
  return parInit.length === 1 ? parInit[0] : null;
}
const demiJour = x => `${x.date}|${x.h1 < 12 * 60 + 30 ? 'm' : 'a'}`;
const hhmm = min => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;
/** Une même personne écrite de plusieurs façons (« A. NOM », « A.Nom », « Mme Nom A. ») : une seule ligne, au nom le plus long. Un
 *  « al. » (et al.) ou une initiale seule ne sont pas des personnes. */
const clePersonne = nom => sansAccent(String(nom).replace(/\./g, ' ')).split(' ').filter(m => m && !TITRES.has(m)).sort().join(' ');
const reunir = S => {
  const par = new Map();
  for (const g of parPersonne(S)) {
    const k = clePersonne(g.nom); if (k.replace(/[^A-Z]/g, '').length < 3) continue;
    const cur = par.get(k);
    if (!cur) { par.set(k, { ...g, L: [...g.L] }); continue; }
    if (g.nom.length > cur.nom.length) cur.nom = g.nom;
    for (const e of g.L) if (!cur.L.some(y => y.x === e.x)) cur.L.push(e);
    cur.conflits = [...cur.conflits, ...g.conflits];
  }
  return [...par.values()].map(g => ({ ...g, L: g.L.sort((a, b) => triS(a.x, b.x)) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
};
export function heuresSurveillants(S, enseignants = [], D = null, { correction = CORRECTION_PAR_ECRIT } = {}) {
  const P = reunir(S).map(({ nom, L, conflits }) => ({ nom, L, conflits }));
  // Interroger et corriger comptent aussi (Charles, 17/12/2026) : ceux qui ne font qu'interroger ou corriger entrent dans le tableau.
  const T = D ? travauxExamens(D) : new Map();
  const parCle = new Map(P.map(p => [clePersonne(p.nom), p]));
  for (const [nom, t] of T) {
    const k = clePersonne(nom); if (k.replace(/[^A-Z]/g, '').length < 3) continue;
    const p = parCle.get(k) || (() => { const q = { nom, L: [], conflits: [] }; P.push(q); parCle.set(k, q); return q; })();
    p.oral = (p.oral || 0) + t.oral; p.ecrits = [...(p.ecrits || []), ...t.ecrits]; p.oraux = [...(p.oraux || []), ...t.oraux];
  }
  for (const p of P) {
    p.minutes = p.L.reduce((t, { x }) => t + (x.h2 - x.h1), 0);
    p.oral = p.oral || 0; p.ecrits = p.ecrits || []; p.oraux = p.oraux || [];
    p.correction = p.ecrits.length * correction;
    p.totalMin = p.minutes + p.oral + p.correction;
    p.demi = new Set(p.L.map(({ x }) => demiJour(x))).size;
    p.tit = p.L.filter(({ p: q }) => q.titulaire).length;
    p.ens = rapprocherEnseignant(p.nom, enseignants); p.etp = p.ens?.etp ?? null;
  }
  P.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const connus = P.filter(p => p.etp != null), sEtp = connus.reduce((t, p) => t + p.etp, 0), sMin = connus.reduce((t, p) => t + p.totalMin, 0);
  for (const p of P) if (p.etp != null) { p.du = Math.round(p.etp * 40 * 60); p.ecart = p.totalMin - p.du; p.partMin = sEtp ? sMin * p.etp / sEtp : null; }
  return { P, sEtp, sMin, total: P.reduce((t, p) => t + p.minutes, 0), oral: P.reduce((t, p) => t + p.oral, 0), corr: P.reduce((t, p) => t + p.correction, 0) };
}
/** Les demi-journées de surveillance de chacun, semaine par semaine (lundi → nombre). */
export function semainesDe(p) {
  const m = new Map();
  for (const { x } of p.L) { const k = lundiSem(x.date); (m.get(k) || m.set(k, new Set()).get(k)).add(demiJour(x)); }
  return new Map([...m].map(([k, v]) => [k, v.size]));
}
const lundiSem = date => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
export const PLAFOND_SEMAINE = 3;   // demi-journées de surveillance par semaine pour qui a des copies à corriger
export function documentHeuresSurveillants(D, P0, S, { enseignants = [], detail = true, fiches: unePage = false, plafond = PLAFOND_SEMAINE } = {}) {
  const { P, sEtp, total, oral, corr } = heuresSurveillants(S, enseignants, D);
  const nb = v => (v == null ? '<span class="gris">—</span>' : String(v).replace('.', ','));
  const tiret = '<span class="gris">—</span>';
  const ecart = p => (p.ecart == null ? '<span class="gris">charge inconnue</span>' : Math.abs(p.ecart) < 15 ? 'juste' : p.ecart > 0 ? `<b class="rouge">+${hhmm(p.ecart)}</b>` : `<b style="color:${C.bleu}">−${hhmm(-p.ecart)}</b>`);
  for (const p of P) { p.sem = semainesDe(p); p.trop = p.ecrits.length > 0 && [...p.sem.values()].some(n => n > plafond); }
  const rows = P.map(p => `<tr><td style="font-weight:700;color:${C.marine}">${esc(p.nom)}${p.conflits.length ? ' <span class="rouge" style="font-weight:400">· deux locaux à la fois</span>' : ''}${p.trop ? ` <span class="rouge" style="font-weight:400">· plus de ${plafond} demi-journées de surveillance une semaine où il corrige</span>` : ''}</td>
    <td class="num">${p.minutes ? hhmm(p.minutes) : tiret}</td><td class="num">${p.demi || tiret}</td><td class="num">${p.oral ? hhmm(p.oral) : tiret}</td><td class="num">${p.ecrits.length || tiret}</td><td class="num">${p.correction ? hhmm(p.correction) : tiret}</td>
    <td class="num" style="font-weight:800">${hhmm(p.totalMin)}</td><td class="num">${p.etp == null ? tiret : nb(p.etp.toFixed(2))}</td><td class="num">${p.du == null ? tiret : hhmm(p.du)}</td><td class="num">${ecart(p)}</td></tr>`).join('');
  const st = `background:${C.pale}`;
  const tot = `<tr><td style="font-weight:800;${st}">Ensemble · ${P.length} personnes</td><td class="num" style="${st}">${hhmm(total)}</td><td class="num" style="${st}">${P.reduce((t, p) => t + p.demi, 0)}</td><td class="num" style="${st}">${hhmm(oral)}</td><td class="num" style="${st}">${P.reduce((t, p) => t + p.ecrits.length, 0)}</td><td class="num" style="${st}">${hhmm(corr)}</td><td class="num" style="${st};font-weight:800">${hhmm(total + oral + corr)}</td><td class="num" style="${st}">${nb(sEtp.toFixed(2))}</td><td class="num" style="${st}">${hhmm(sEtp * 40 * 60)}</td><td style="${st}"></td></tr>`;
  const synthese = `<section class="page">${tete('Campus Erasme · session de janvier · la charge d’examen', 'Surveiller, interroger, corriger : la charge de chacun', [
      [C.marine, fmt(P.length), 'personnes'], [C.bleu, hhmm(total), 'de surveillance'], [C.vert, hhmm(oral + corr), 'd’oraux et de correction'], [C.violet, fmt(P.filter(p => p.ecart > 0).length), 'au-delà de leur dû'], [C.rouge, fmt(P.filter(p => p.trop).length), 'semaine trop chargée pour corriger']])}
    <table><colgroup><col style="width:31%"><col style="width:7%"><col style="width:6%"><col style="width:7%"><col style="width:6%"><col style="width:8%"><col style="width:8%"><col style="width:6%"><col style="width:8%"><col style="width:13%"></colgroup>
    <thead><tr><th>Personne</th><th style="text-align:right">Surveillance</th><th style="text-align:right">Demi-j.</th><th style="text-align:right">Oraux</th><th style="text-align:right">Écrits à corriger</th><th style="text-align:right">Correction</th><th style="text-align:right">Total</th><th style="text-align:right">ETP</th><th style="text-align:right">Dû</th><th style="text-align:right">Écart</th></tr></thead>
    <tbody>${tot}${rows}</tbody></table>
    <div class="legende">Surveillance : la durée de chaque créneau surveillé, l'écrit dont on est titulaire compris. Oraux : le temps passé à interroger (oraux dont on est titulaire). Correction : une demi-journée (4 h) par écrit dont on est titulaire, quel que soit l'effectif. Total = surveillance + oraux + correction. Dû : 4 h par dixième de charge, donc la charge ETP de l'année × 40 h ; interroger et corriger en font partie. Écart : total − dû (+ : au-delà ; − : en deçà). Un professeur qui a des copies ne surveille pas plus de ${plafond} demi-journées dans une même semaine : au-delà, la ligne est signalée. Charge : celle des attributions de l'année dans Lucie, ou celle saisie dans « Les personnes » ; sinon « charge inconnue ».</div></section>`;
  const fichePersonne = p => {
    const ligne = (d, h1, h2, quoi, role) => `<tr><td style="width:14%;white-space:nowrap">${dateCourte(d)}</td><td style="width:13%;white-space:nowrap">${heure(h1)}${h2 != null ? `–${heure(h2)}` : ''}</td><td>${quoi}</td><td style="width:16%">${role}</td></tr>`;
    const lignes = [
      ...p.L.map(({ x, p: q }) => ({ d: x.date, h: x.h1, html: ligne(x.date, x.h1, x.h2, `<b>${esc(x.local)}</b> · ${x.epreuves.map(e => `${esc(cursusE(e))} — ${esc(e.l.intitule)}`).join('<br>')}`, q.titulaire ? 'surveille (titulaire)' : 'surveille') })),
      ...p.oraux.map(o => ({ d: o.date, h: o.h1, html: ligne(o.date, o.h1, o.h2, `${esc(o.section || '')} — ${esc(o.intitule || '')}`, 'interroge') })),
      ...p.ecrits.map(e => ({ d: e.date, h: e.h1 + 0.5, html: ligne(e.date, e.h1, e.h2, `${esc(e.section || '')} — ${esc(e.intitule || '')} <span class="gris">· copies à corriger : 4 h</span>`, 'corrige') })),
    ].sort((a, b) => a.d.localeCompare(b.d) || a.h - b.h);
    const sems = [...p.sem].sort().map(([k, n]) => `semaine du ${dateCourte(k)} : ${n} demi-journée${n > 1 ? 's' : ''}${p.ecrits.length && n > plafond ? ' <span class="rouge">(plus que le plafond)</span>' : ''}`).join(' · ');
    return `<div style="font-weight:800;color:${C.marine};font-size:11pt;border-bottom:0.3mm solid ${C.marine};padding-bottom:1mm;margin-bottom:1.5mm">${esc(p.nom)}</div>
    <div style="font-size:8.5pt;margin-bottom:2mm">Surveillance ${hhmm(p.minutes)} · oraux ${hhmm(p.oral)} · correction ${hhmm(p.correction)} (${p.ecrits.length} écrit${p.ecrits.length > 1 ? 's' : ''}) · <b>total ${hhmm(p.totalMin)}</b>${p.du != null ? ` · dû ${hhmm(p.du)} (${nb(p.etp.toFixed(2))} ETP) · écart ${ecart(p)}` : ' · charge inconnue'}</div>
    <table><thead><tr><th>Jour</th><th>Heure</th><th>Quoi</th><th>Rôle</th></tr></thead><tbody>${lignes.map(x => x.html).join('') || '<tr><td colspan="4" class="gris">Rien cette session.</td></tr>'}</tbody></table>
    ${sems ? `<div class="legende">Demi-journées de surveillance par semaine : ${sems}.</div>` : ''}`;
  };
  if (unePage) return enveloppe(P.map(p => `<section class="page">${tete('Campus Erasme · session de janvier · ma charge d’examen', esc(p.nom), [])}${fichePersonne(p)}</section>`), 'portrait');
  const detailHtml = !detail ? '' : `<section class="page"><div class="surtitre" style="margin-bottom:2mm">Le détail, personne par personne</div>${P.map(p => `<div style="page-break-inside:avoid;margin-bottom:5mm">${fichePersonne(p)}</div>`).join('')}</section>`;
  return enveloppe([synthese, detailHtml].filter(Boolean));
}

/* ─── LES STATISTIQUES DE LA CHARGE D'EXAMEN (Charles, 17/12/2026 : « un document statistique complet pour mes collègues : nombre moyen
 * d'étudiants par titulaire, de surveillance, ceux qui dépassent, ceux qui n'ont pas ; ce que chacun devrait avoir au regard de sa charge »).
 * Même calcul que « La charge de chacun » (`heuresSurveillants`) ; « ce qu'il devrait avoir » = le dû (4 h par dixième de charge) et la
 * part équitable (toutes les heures d'examen des personnes à charge connue, partagées au prorata de leur ETP). ─── */
export function documentStatsCharge(D, P0, S, { enseignants = [], plafond = PLAFOND_SEMAINE } = {}) {
  const { P, sEtp } = heuresSurveillants(S, enseignants, D);
  for (const p of P) { p.sem = semainesDe(p); p.trop = p.ecrits.length > 0 && [...p.sem.values()].some(n => n > plafond); p.etudiants = p.ecrits.reduce((t, e) => t + e.eff, 0) + p.oraux.reduce((t, o) => t + o.eff, 0); }
  const moy = (L, f) => (L.length ? L.reduce((t, x) => t + f(x), 0) / L.length : 0);
  const med = (L, f) => { const v = L.map(f).sort((a, b) => a - b); if (!v.length) return 0; const m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
  const un = v => String(Math.round(v * 10) / 10).replace('.', ',');
  const titulaires = P.filter(p => p.ecrits.length || p.oraux.length);
  const tE = titulaires.filter(p => p.ecrits.length);
  const surv = P.filter(p => p.minutes > 0);
  const connus = P.filter(p => p.etp != null);
  const auDela = connus.filter(p => p.ecart > 15), enDeca = connus.filter(p => p.ecart < -15), juste = connus.filter(p => Math.abs(p.ecart) <= 15);
  const sans = connus.filter(p => !p.minutes), inconnus = P.filter(p => p.etp == null);
  const ecoleDe = p => (p.ens ? (p.ens.ecole || 'IIP') : (p.ecrits[0]?.ecole || p.oraux[0]?.ecole || 'non connue'));
  const ecoles = [...new Set(P.map(ecoleDe))].sort();
  const totEcrits = P.reduce((t, p) => t + p.ecrits.length, 0), totEtu = P.reduce((t, p) => t + p.ecrits.reduce((u, e) => u + e.eff, 0), 0);
  const sMinConnus = connus.reduce((t, p) => t + p.totalMin, 0);
  const bloc = (titre, lignes) => `<div class="surtitre" style="margin:4mm 0 1.5mm">${titre}</div><table><tbody>${lignes.map(([a, b, c]) => `<tr><td style="width:55%">${a}</td><td class="num" style="font-weight:700">${b}</td><td class="gris">${c || ''}</td></tr>`).join('')}</tbody></table>`;
  const p1 = `<section class="page">${tete('Campus Erasme · session de janvier · statistiques', 'La charge d’examen : les chiffres', [
      [C.marine, fmt(P.length), 'personnes'], [C.bleu, fmt(totEcrits), 'écrits'], [C.vert, un(moy(tE, p => p.etudiants)), 'étudiants par titulaire (moyenne)'], [C.violet, fmt(auDela.length), 'au-delà de leur dû'], [C.orange, fmt(enDeca.length), 'en deçà de leur dû']])}
    ${bloc('Les titulaires', [
      ['Titulaires d’au moins un examen (écrit ou oral)', fmt(titulaires.length)],
      ['Titulaires d’au moins un écrit', fmt(tE.length)],
      ['Écrits par titulaire', `${un(moy(tE, p => p.ecrits.length))}`, `médiane ${un(med(tE, p => p.ecrits.length))} · au plus ${fmt(Math.max(0, ...tE.map(p => p.ecrits.length)))}`],
      ['Étudiants par titulaire (écrits et oraux)', un(moy(titulaires, p => p.etudiants)), `médiane ${un(med(titulaires, p => p.etudiants))} · au plus ${fmt(Math.max(0, ...titulaires.map(p => p.etudiants)))}`],
      ['Étudiants par écrit', un(totEcrits ? totEtu / totEcrits : 0)],
      ['Correction (4 h par écrit)', hhmm(P.reduce((t, p) => t + p.correction, 0)), `${un(moy(tE, p => p.correction / 60))} h par titulaire d’écrit`],
      ['Oraux (temps d’interrogation)', hhmm(P.reduce((t, p) => t + p.oral, 0)), `${fmt(P.filter(p => p.oral).length)} personnes interrogent`],
    ])}
    ${bloc('Les surveillances', [
      ['Personnes qui surveillent', fmt(surv.length)],
      ['Heures de surveillance par surveillant', un(moy(surv, p => p.minutes / 60)), `médiane ${un(med(surv, p => p.minutes / 60))} h · au plus ${un(Math.max(0, ...surv.map(p => p.minutes / 60)))} h`],
      ['Demi-journées par surveillant', un(moy(surv, p => p.demi)), `médiane ${un(med(surv, p => p.demi))}`],
      [`Plus de ${plafond} demi-journées une semaine où l’on corrige`, fmt(P.filter(p => p.trop).length)],
    ])}
    ${bloc('Face à la charge (personnes dont la charge est connue)', [
      ['Charge connue', fmt(connus.length), `${un(sEtp)} ETP`],
      ['Dû total (4 h par dixième de charge)', hhmm(sEtp * 40 * 60), `fait : ${hhmm(sMinConnus)} (${sEtp ? Math.round(sMinConnus / (sEtp * 2400) * 100) : 0} % du dû)`],
      ['Au-delà de leur dû', fmt(auDela.length), auDela.length ? `en tout +${hhmm(auDela.reduce((t, p) => t + p.ecart, 0))}` : ''],
      ['Juste (à un quart d’heure près)', fmt(juste.length)],
      ['En deçà de leur dû', fmt(enDeca.length), enDeca.length ? `en tout −${hhmm(-enDeca.reduce((t, p) => t + p.ecart, 0))}` : ''],
      ['Charge connue mais aucune surveillance', fmt(sans.length)],
      ['Charge inconnue (à saisir dans « Les personnes »)', fmt(inconnus.length)],
    ])}
    ${bloc('Par école', ecoles.map(e => { const L = P.filter(p => ecoleDe(p) === e); return [e, fmt(L.length), `surveillance ${hhmm(L.reduce((t, p) => t + p.minutes, 0))} · oraux ${hhmm(L.reduce((t, p) => t + p.oral, 0))} · correction ${hhmm(L.reduce((t, p) => t + p.correction, 0))} · ${fmt(L.filter(p => p.ecart > 15).length)} au-delà, ${fmt(L.filter(p => p.ecart < -15).length)} en deçà`]; }))}
    <div class="legende">Total d’une personne = surveillance + oraux + correction (une demi-journée, 4 h, par écrit dont elle est titulaire). Dû = 4 h par dixième de charge (ETP × 40 h). Part équitable = toutes les heures d’examen des personnes à charge connue, partagées au prorata de leur ETP. Étudiants par titulaire : la somme des effectifs de ses écrits et oraux. Charge : celle des attributions de l’année dans Lucie, ou saisie dans « Les personnes ».</div></section>`;
  const ligne = p => `<tr><td style="font-weight:700;color:${C.marine}">${esc(p.nom)}</td><td>${esc(ecoleDe(p))}</td><td class="num">${p.etp == null ? '—' : un(p.etp)}</td>
    <td class="num">${p.du == null ? '—' : hhmm(p.du)}</td><td class="num">${p.partMin == null ? '—' : hhmm(p.partMin)}</td><td class="num">${hhmm(p.minutes)}</td><td class="num">${p.oral ? hhmm(p.oral) : '—'}</td><td class="num">${p.correction ? hhmm(p.correction) : '—'}</td>
    <td class="num" style="font-weight:800">${hhmm(p.totalMin)}</td><td class="num">${p.ecart == null ? '<span class="gris">inconnue</span>' : Math.abs(p.ecart) <= 15 ? 'juste' : p.ecart > 0 ? `<b class="rouge">+${hhmm(p.ecart)}</b>` : `<b style="color:${C.bleu}">−${hhmm(-p.ecart)}</b>`}</td><td class="num">${p.etudiants || '—'}</td></tr>`;
  const tete2 = `<thead><tr><th>Personne</th><th>École</th><th style="text-align:right">ETP</th><th style="text-align:right">Dû</th><th style="text-align:right">Part équitable</th><th style="text-align:right">Surveillance</th><th style="text-align:right">Oraux</th><th style="text-align:right">Correction</th><th style="text-align:right">Total</th><th style="text-align:right">Écart au dû</th><th style="text-align:right">Étudiants</th></tr></thead>`;
  const groupe = (titre, L) => (L.length ? `<tr><td colspan="11" style="background:${C.pale};font-weight:800;color:${C.marine}">${titre} · ${L.length}</td></tr>${L.map(ligne).join('')}` : '');
  const p2 = `<section class="page">${tete('Campus Erasme · session de janvier · statistiques', 'Ce que chacun fait, et ce qu’il devrait faire', [])}
    <table>${tete2}<tbody>
    ${groupe('Au-delà de leur dû', [...auDela].sort((a, b) => b.ecart - a.ecart))}
    ${groupe('Justes', juste)}
    ${groupe('En deçà de leur dû', [...enDeca].sort((a, b) => a.ecart - b.ecart))}
    ${groupe('Charge inconnue', inconnus)}
    </tbody></table>
    <div class="legende">« Dû » : ce que la règle demande (4 h par dixième de charge). « Part équitable » : ce que chacun ferait si toutes les heures d’examen étaient partagées au prorata de la charge. Écart = total − dû.</div></section>`;
  return enveloppe([p1, p2], 'portrait');
}
