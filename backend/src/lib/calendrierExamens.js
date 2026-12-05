// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
// ─────────────────────────────────────────────────────────────────────────────
// LE CALENDRIER DES EXAMENS, UN SEUL (3.5.812, Charles, 30 novembre 2026 : « il y a deux documents différents et j'en veux un commun
// et identique ; le modèle avec S1, D1, VC1, S2, D2, VC2, nb étudiants, copies… » ; tranché : A4 paysage, par section, bloc et UE,
// une ligne par cours). Le calendrier des sessions (rapport « calendrier-sessions ») et Éditions → Examens (pièce « recap »)
// composent CETTE table, avec les mêmes lignes.
//   S1, S2 : l'épreuve du cours (date, heure, local) ; D1, D2 : la délibération de l'UE (séance « toute l'unité », sinon la
//   première organisation) ; VC1, VC2 : la visite des copies du cours (sinon celle de l'UE ; « sur RDV ») ;
//   étudiants : inscrits de l'UE (hors abandons) ; copies : étudiants + la réserve de l'épreuve de 1re session (3 par défaut) ;
//   AR : étudiants dont un aménagement accordé vaut pour cette UE.
// ─────────────────────────────────────────────────────────────────────────────

import db from '../db/index.js';
import { placementsSection } from './placement.js';
import { sectionRattachement } from '../routes/etudiants.js';

const essai = (f, d) => { try { return f(); } catch { return d; } };
/* Les mesures accordées par étudiant : la règle de mesuresParEtudiant (lib/examens.js), relue ici pour ne pas lier les deux modules
   en boucle (examens.js compose aussi ce calendrier). */
function mesuresParEtudiant(annee) {
  const out = new Map();
  essai(() => {
    let unites = () => null;
    try { const q = db.prepare('SELECT ue_num FROM amenagement_ue WHERE dossier_id = ?'); unites = id => { const r = q.all(id).map(x => Number(x.ue_num)); return r.length ? r : null; }; } catch { /* */ }
    for (const x of db.prepare(`SELECT d.id AS dossier_id, d.etudiant_id, m.ue_num FROM amenagement_dossier d
        JOIN amenagement_mesure m ON m.dossier_id = d.id WHERE d.annee_scolaire = ? AND d.statut IN ('accepte','partiel','recours') AND m.accorde = 1`).all(annee)) {
      (out.get(x.etudiant_id) || out.set(x.etudiant_id, []).get(x.etudiant_id)).push({ ue_num: x.ue_num || null, ues: unites(x.dossier_id) });
    }
  }, null);
  return out;
}
const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const hh = h => (h ? String(h).slice(0, 5) : '');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ordreBloc = b => { const m = /(\d+)/.exec(b || ''); return (b || '').startsWith('BE') ? 10 + Number(m?.[1] || 0) : Number(m?.[1] || 99); };

/** Les lignes : { section, bloc, ue_num, ue_nom, cours_code, cours_nom, profs, s1, d1, vc1, s2, d2, vc2, etudiants, copies, ar }.
 *  `cles` (facultatif) : « session|ue|cours » des épreuves choisies — on garde alors leurs cours. */
export function lignesCalendrier({ annee, section = null, cles = null }) {
  const garder = Array.isArray(cles) && cles.length ? new Set(cles.map(k => String(k).split('|').slice(1).join('|'))) : null;
  const ues = db.prepare(`SELECT ue_num, MAX(ue_nom) ue_nom, MAX(section) section FROM ue WHERE annee_scolaire = ?
    AND (? IS NULL OR section = ? OR ue_num IN (SELECT ue_num FROM ue_section WHERE annee_scolaire = ? AND section_code = ?))
    GROUP BY ue_num ORDER BY ue_num`).all(annee, section, section, annee, section);
  const places = new Map();
  const blocDe = (sec, ue) => {
    if (!sec) return '';
    if (!places.has(sec)) places.set(sec, essai(() => placementsSection(sec, annee), {}));
    return places.get(sec)[ue]?.bloc || '';
  };
  const seance = db.prepare(`SELECT date_seance, heure_seance, visite_date, visite_heure FROM deliberation_seance WHERE ue_num = ? AND annee_scolaire = ? AND session = ?
    ORDER BY num_organisation LIMIT 1`);
  const cours = db.prepare(`SELECT cours_code, cours_nom FROM cours WHERE annee_scolaire = ? AND ue_num = ? AND (ct_pp IS NULL OR ct_pp <> 'Z') ORDER BY cours_num, cours_code`);
  const s1 = db.prepare('SELECT * FROM epreuve_session1 WHERE annee_scolaire = ? AND ue_num = ? AND cours_code = ?');
  const s2 = db.prepare('SELECT * FROM deliberation_session2 WHERE annee_scolaire = ? AND ue_num = ? AND cours_code = ?');
  const det = db.prepare("SELECT copies_reserve FROM epreuve_detail WHERE annee_scolaire = ? AND session = 1 AND ue_num = ? AND cours_code = ?");
  const profs = db.prepare(`SELECT GROUP_CONCAT(DISTINCT UPPER(p.nom)) n FROM attribution a JOIN professeur p ON p.id = a.professeur_id
    WHERE a.annee_scolaire = ? AND a.code_cours = ? AND COALESCE(p.est_a_designer, 0) = 0`);
  const inscrits = db.prepare(`SELECT etudiant_id FROM etudiant_inscription WHERE annee_scolaire = ? AND ue_num = ?
    AND COALESCE(statut, '') NOT IN ('abandon', 'desinscrit')`);
  const mesures = essai(() => mesuresParEtudiant(annee), new Map());
  /* UNE UE PARTAGÉE SE LIT SECTION PAR SECTION (3.5.856, Charles : « tu mélanges optométrie et orthoptie ») : le tronc commun
     (ue_section) a une ligne par section, avec SES étudiants — la section de l'étudiant (rattachement, sinon la déduction de Lucie). */
  const autres = db.prepare('SELECT DISTINCT section_code s FROM ue_section WHERE annee_scolaire = ? AND ue_num = ?');
  const rat = db.prepare('SELECT section_rattachement s FROM etudiant WHERE id = ?');
  const secEtu = new Map();
  const sectionDe = id => { if (!secEtu.has(id)) secEtu.set(id, essai(() => rat.get(id)?.s, null) || essai(() => sectionRattachement(id, annee).section, null) || null); return secEtu.get(id); };
  const out = [];
  for (const u0 of ues) {
    const tous = essai(() => inscrits.all(annee, u0.ue_num).map(x => x.etudiant_id), []);
    const secs = [...new Set([u0.section, ...essai(() => autres.all(annee, u0.ue_num).map(x => x.s), [])].filter(Boolean))];
    const parSec = secs.length > 1
      ? secs.map(sec => ({ sec, ids: tous.filter(id => { const x = sectionDe(id); return x === sec || (sec === u0.section && !secs.includes(x)); }) }))
      : [{ sec: u0.section, ids: tous }];
    for (const { sec, ids } of parSec) {
    if (section && sec !== section) continue;
    if (secs.length > 1 && !ids.length) continue;
    const u = { ...u0, section: sec };
    const d1 = essai(() => seance.get(u.ue_num, annee, 1), null) || {}, d2 = essai(() => seance.get(u.ue_num, annee, 2), null) || {};
    const ar = ids.filter(id => (mesures.get(id) || []).some(m => (!m.ue_num || Number(m.ue_num) === Number(u.ue_num)) && (!m.ues || m.ues.includes(Number(u.ue_num))))).length;
    const listeCours = essai(() => cours.all(annee, u.ue_num), []);
    for (const c of listeCours.length ? listeCours : [{ cours_code: '', cours_nom: '' }]) {
      if (garder && !garder.has(`${u.ue_num}|${c.cours_code}`) && !garder.has(`${u.ue_num}|`)) continue;
      const a = essai(() => s1.get(annee, u.ue_num, c.cours_code), null) || essai(() => s1.get(annee, u.ue_num, ''), null) || {};
      const b = essai(() => s2.get(annee, u.ue_num, c.cours_code), null) || essai(() => s2.get(annee, u.ue_num, ''), null) || {};
      const reserve = Number(essai(() => det.get(annee, u.ue_num, c.cours_code)?.copies_reserve, null) ?? 3);
      out.push({
        section: u.section || '', bloc: blocDe(u.section, u.ue_num), ue_num: u.ue_num, ue_nom: u.ue_nom || '',
        cours_code: c.cours_code, cours_nom: c.cours_nom || '', profs: (essai(() => profs.get(annee, c.cours_code)?.n, '') || '').replace(/,/g, ', '),
        s1: { date: a.s1_date, heure: a.s1_heure, local: a.s1_local },
        d1: { date: d1.date_seance, heure: d1.heure_seance },
        vc1: { date: a.s1_visite_date || d1.visite_date, heure: a.s1_visite_heure || d1.visite_heure, rdv: !!a.s1_visite_rdv },
        s2: { date: b.s2_date, heure: b.s2_heure, local: b.s2_local, aucune: !!b.s2_aucune },
        d2: { date: d2.date_seance, heure: d2.heure_seance },
        vc2: { date: b.s2_visite_date || d2.visite_date, heure: b.s2_visite_heure || d2.visite_heure, rdv: !!b.s2_visite_rdv },
        etudiants: ids.length, copies: ids.length + reserve, ar,
      });
    }
    }
  }
  return out.sort((x, y) => String(x.section).localeCompare(String(y.section), 'fr') || ordreBloc(x.bloc) - ordreBloc(y.bloc)
    || x.ue_num - y.ue_num || String(x.cours_code).localeCompare(String(y.cours_code)));
}

const quand = (x, vide = 'à poser') => (x?.aucune ? 'aucune' : x?.rdv ? 'sur RDV' : x?.date
  ? `<span class="cx-d">${fr(x.date)}</span>${x.heure ? `<br>${hh(x.heure)}` : ''}${x.local ? `<br><span class="cx-local">${esc(x.local)}</span>` : ''}` : `<span class="cx-vide">${vide}</span>`);

/** Le texte d'une case, pour le tableur. */
export const texteCase = x => (x?.aucune ? 'aucune' : x?.rdv ? 'sur RDV' : x?.date ? `${fr(x.date)}${x.heure ? ` ${hh(x.heure)}` : ''}${x.local ? ` · ${x.local}` : ''}` : '');

/** La table, groupée par section puis bloc puis UE. */
export function tableCalendrier(lignes) {
  if (!lignes.length) return '<p class="cx-vide">Aucune épreuve ni délibération posée pour cette sélection.</p>';
  let rows = '', sec = null, bloc = null, ue = null;
  for (const l of lignes) {
    if (l.section !== sec) { sec = l.section; bloc = null; rows += `<tr class="cx-section"><td colspan="11">${esc(sec || 'Sans section')}</td></tr>`; }
    if (l.bloc !== bloc) { bloc = l.bloc; rows += `<tr class="cx-bloc"><td colspan="11">${esc(bloc || 'Sans bloc')}</td></tr>`; }
    // L'UE ET SON TITRE SUR UNE LIGNE (3.5.819, Charles) : une ligne qui traverse le tableau ; ses cours dessous.
    const nouvelleUE = l.ue_num !== ue; ue = l.ue_num;
    if (nouvelleUE) rows += `<tr class="cx-ue-titre"><td colspan="11"><b>UE ${l.ue_num}</b> ${esc(l.ue_nom)}</td></tr>`;
    rows += `<tr>
      <td><span class="cx-cours">${esc(l.cours_code)} ${esc(l.cours_nom)}</span>${l.profs ? `<br><span class="cx-local">${esc(l.profs)}</span>` : ''}</td>
      <td>${quand(l.s1)}</td><td>${nouvelleUE ? quand(l.d1) : '<span class="cx-idem">″</span>'}</td><td>${quand(l.vc1, '—')}</td>
      <td>${quand(l.s2)}</td><td>${nouvelleUE ? quand(l.d2) : '<span class="cx-idem">″</span>'}</td><td>${quand(l.vc2, '—')}</td>
      <td class="n">${l.etudiants}</td><td class="n">${l.copies}</td><td class="n">${l.ar || ''}</td></tr>`;
  }
  return `<table class="cx"><thead><tr><th style="width:30%">Cours · professeurs</th>
    <th>S1 · examen</th><th>D1 · délibération</th><th>VC1 · visite</th><th>S2 · examen</th><th>D2 · délibération</th><th>VC2 · visite</th>
    <th class="n">Étud.</th><th class="n">Copies</th><th class="n">AR</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="cx-note">Copies = étudiants inscrits + la réserve de l’épreuve. AR = étudiants dont un aménagement raisonnable accordé vaut pour l’UE. ″ = la même délibération que pour le cours au-dessus (une par UE).</p>`;
}

export const STYLES_CALENDRIER = `
  table.cx { width: 100%; border-collapse: collapse; font-size: 8pt; }
  table.cx th { background: #F2F5F9; color: #16406A; text-align: left; font-size: 7pt; text-transform: uppercase; letter-spacing: .03em;
    padding: 1.6mm 2mm; border-bottom: 0.3mm solid #C9D2DE; }
  table.cx td { padding: 1.4mm 2mm; border-bottom: 0.2mm solid #E6EBF2; vertical-align: top; }
  table.cx .n { text-align: right; }
  table.cx tr.cx-section td { background: #16406A; color: #fff; font-weight: 600; font-size: 9pt; padding: 1.6mm 2mm; }
  table.cx tr.cx-bloc td { background: #EDF2F8; color: #16406A; font-weight: 600; padding: 1.2mm 2mm; }
  table.cx tr.cx-ue-titre td { border-top: 0.3mm solid #C9D2DE; border-bottom: none; padding-top: 1.8mm; padding-bottom: 0.4mm; color: #16406A; font-size: 8.5pt; }
  table.cx tr { break-inside: avoid; }
  .cx-cours { color: #16406A; } .cx-local { color: #6B7686; font-size: 7pt; } .cx-vide { color: #B45309; font-style: italic; }
  .cx-d { white-space: nowrap; }
  table.cx th:last-child, table.cx td:last-child { padding-right: 3mm; }
  .cx-idem { color: #A0AAB8; } .cx-note { font-size: 7pt; color: #6B7686; margin-top: 2mm; }
`;

/* ── LE CALENDRIER EN GRAPHIQUES (3.6.010, Charles, 4 décembre 2026 : « le calendrier comme pour les locaux du campus, sous la
   forme de graphiques horizontaux ; ça parle beaucoup aux gens » ; tranché : les deux — la frise de la période, puis une page par
   jour). Mêmes lignes que la table (lignesCalendrier). La frise : une ligne par UE (par section et bloc), l'axe = les jours, et
   S1 · D1 · VC1 · S2 · D2 · VC2 posés à leur date. La journée : l'axe = 8 h → 21 h, une ligne par local ; l'épreuve n'a pas
   d'heure de fin dans Lucie : la barre dure DUREE_EPREUVE (2 h), et la pièce le dit. ───────────────────────────────────── */
export const DUREE_EPREUVE = 120;
const MARQUES = {
  s1: { l: 'S1', c: '#16406A' }, d1: { l: 'D1', c: '#3E7D5E' }, vc1: { l: 'VC1', c: '#6B7686' },
  s2: { l: 'S2', c: '#B45309' }, d2: { l: 'D2', c: '#9D4A38' }, vc2: { l: 'VC2', c: '#8A94A6' },
};
const jourN = d => Math.round(Date.parse(`${String(d).slice(0, 10)}T12:00:00Z`) / 864e5);
const isoN = n => new Date(n * 864e5).toISOString().slice(0, 10);
const minutes = h => { const [a, b] = String(h || '').split(':').map(Number); return Number.isFinite(a) ? a * 60 + (b || 0) : null; };
const JOURS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const dateLongue = d => { const x = new Date(`${d}T12:00:00Z`); return `${JOURS_FR[x.getUTCDay()]} ${x.getUTCDate()} ${MOIS_FR[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };

export function graphiqueCalendrier(lignes) {
  if (!lignes.length) return '<p class="cx-vide">Aucune épreuve ni délibération posée pour cette sélection.</p>';
  // Les UE, avec leurs marques.
  const ues = [];
  const parCle = new Map();
  for (const l of lignes) {
    const k = `${l.section}|${l.bloc}|${l.ue_num}`;
    if (!parCle.has(k)) { const u = { section: l.section, bloc: l.bloc, ue_num: l.ue_num, ue_nom: l.ue_nom, marques: [] }; parCle.set(k, u); ues.push(u); }
    const u = parCle.get(k);
    for (const t of Object.keys(MARQUES)) {
      const x = l[t];
      if (!x?.date || x.aucune) continue;
      if (!u.marques.some(m => m.t === t && m.date === x.date)) u.marques.push({ t, date: String(x.date).slice(0, 10), heure: x.heure, cours: l.cours_code });
    }
  }
  const dates = ues.flatMap(u => u.marques.map(m => jourN(m.date)));
  let html = '';
  if (dates.length) {
    const lundi0 = (n => n - ((new Date(n * 864e5).getUTCDay() + 6) % 7))(Math.min(...dates));
    const fin = Math.max(...dates) + 1;
    const total = Math.max(7, fin - lundi0);
    const pos = n => ((n - lundi0 + 0.5) / total * 100).toFixed(2);
    // Les mois et les semaines, en tête.
    let tete = '', grille = '';
    for (let n = lundi0; n < fin; n += 7) {
      const d = new Date(n * 864e5);
      grille += `<span class="cg-sem" style="left:${((n - lundi0) / total * 100).toFixed(2)}%"></span>`;
      tete += `<span class="cg-tic" style="left:${((n - lundi0) / total * 100).toFixed(2)}%">${d.getUTCDate()} ${MOIS_FR[d.getUTCMonth()]}</span>`;
    }
    let rows = '', sec = null, bloc = null;
    for (const u of ues) {
      if (u.section !== sec) { sec = u.section; bloc = null; rows += `<tr class="cx-section"><td colspan="2">${esc(sec || 'Sans section')}</td></tr>`; }
      if (u.bloc !== bloc) { bloc = u.bloc; rows += `<tr class="cx-bloc"><td colspan="2">${esc(bloc || 'Sans bloc')}</td></tr>`; }
      const marques = u.marques.sort((a, b) => a.date.localeCompare(b.date)).map(m =>
        `<span class="cg-m" style="left:${pos(jourN(m.date))}%;background:${MARQUES[m.t].c}" title="${MARQUES[m.t].l} ${fr(m.date)}">${MARQUES[m.t].l}</span>`).join('');
      rows += `<tr><td class="cg-ue"><b>UE ${u.ue_num}</b> ${esc(u.ue_nom)}</td><td class="cg-axe">${grille}${marques}</td></tr>`;
    }
    html += `<h2 class="cg-h">La période, unité par unité</h2>
      <table class="cg"><thead><tr><th class="cg-ue"></th><th class="cg-axe cg-tete">${tete}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="cx-note">${Object.values(MARQUES).map(m => `<span class="cg-m cg-leg" style="background:${m.c}">${m.l}</span>`).join(' ')}
      S = examen, D = délibération, VC = visite des copies ; 1 = première session, 2 = seconde. Une marque par date (plusieurs cours d’une UE le même jour : une marque).</p>`;
  }
  // Les journées d'examen.
  const parJour = new Map();
  for (const l of lignes) for (const t of ['s1', 's2']) {
    const x = l[t];
    if (!x?.date || x.aucune) continue;
    const j = String(x.date).slice(0, 10);
    if (!parJour.has(j)) parJour.set(j, []);
    const deb = minutes(x.heure);
    const local = x.local || 'Local à préciser';
    const deja = parJour.get(j).find(e => e.local === local && e.deb === deb && e.ue === l.ue_num && e.t === t);
    if (deja) { if (!deja.cours.includes(l.cours_code)) deja.cours.push(l.cours_code); deja.etudiants = Math.max(deja.etudiants, l.etudiants || 0); }
    else parJour.get(j).push({ t, local, deb, ue: l.ue_num, cours: [l.cours_code], section: l.section, bloc: l.bloc, etudiants: l.etudiants || 0 });
  }
  const H0 = 8 * 60, H1 = 21 * 60, pc = m => ((Math.min(H1, Math.max(H0, m)) - H0) / (H1 - H0) * 100).toFixed(2);
  let heures = '';
  for (let h = 8; h <= 21; h += 1) heures += `<span class="cg-tic" style="left:${pc(h * 60)}%">${h} h</span>`;
  let grilleH = '';
  for (let h = 8; h <= 21; h += 1) grilleH += `<span class="cg-sem" style="left:${pc(h * 60)}%"></span>`;
  for (const j of [...parJour.keys()].sort()) {
    const ex = parJour.get(j);
    const locaux = [...new Set(ex.map(e => e.local))].sort((a, b) => (a === 'Local à préciser') - (b === 'Local à préciser') || a.localeCompare(b, 'fr'));
    let rows = '';
    for (const loc of locaux) {
      const sien = ex.filter(e => e.local === loc).sort((a, b) => (a.deb ?? 0) - (b.deb ?? 0));
      // Des voies, pour que deux épreuves qui se chevauchent dans un même local restent lisibles (et se voient).
      const voies = [];
      for (const e of sien) { const d = e.deb ?? H0; let v = voies.findIndex(f => f <= d); if (v < 0) { v = voies.length; voies.push(0); } voies[v] = d + DUREE_EPREUVE; e.voie = v; }
      const barres = sien.map(e => { const d = e.deb ?? H0;
        return `<span class="cg-b" style="left:${pc(d)}%;width:${(pc(d + DUREE_EPREUVE) - pc(d)).toFixed(2)}%;top:${1 + e.voie * 7}mm;background:${MARQUES[e.t].c}">
          ${e.deb == null ? '? ' : ''}UE ${e.ue} · ${esc(e.cours.join(', '))} · ${esc(e.section)} ${esc(e.bloc)} · ${e.etudiants} ét.</span>`; }).join('');
      rows += `<tr><td class="cg-ue">${esc(loc)}</td><td class="cg-axe" style="height:${2 + Math.max(1, voies.length) * 7}mm">${grilleH}${barres}</td></tr>`;
    }
    html += `<section class="cg-jour"><h2 class="cg-h">${dateLongue(j)}</h2>
      <table class="cg"><thead><tr><th class="cg-ue">Local</th><th class="cg-axe cg-tete">${heures}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="cx-note">Bleu = première session, ocre = seconde. La barre dure ${DUREE_EPREUVE / 60} h : Lucie connaît l’heure de début de l’épreuve, pas sa fin. « ? » = heure à poser.</p></section>`;
  }
  return html;
}

export const STYLES_GRAPHIQUE_CALENDRIER = `
  h2.cg-h { font-size: 11pt; color: #16406A; margin: 2mm 0 2mm; }
  section.cg-jour { break-before: page; }
  table.cg { width: 100%; border-collapse: collapse; font-size: 7.5pt; table-layout: fixed; }
  table.cg td, table.cg th { border-bottom: 0.2mm solid #E6EBF2; padding: 0; vertical-align: middle; }
  table.cg .cg-ue { width: 55mm; padding: 1mm 2mm; color: #16406A; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  table.cg .cg-axe { position: relative; height: 6mm; }
  table.cg .cg-tete { height: 6mm; }
  table.cg tr.cx-section td { background: #16406A; color: #fff; font-weight: 600; font-size: 8.5pt; padding: 1.2mm 2mm; }
  table.cg tr.cx-bloc td { background: #EDF2F8; color: #16406A; font-weight: 600; padding: 1mm 2mm; }
  table.cg tr { break-inside: avoid; }
  .cg-tic { position: absolute; top: 1mm; font-size: 6pt; color: #6B7686; white-space: nowrap; transform: translateX(-2px); font-weight: 400; }
  .cg-sem { position: absolute; top: 0; bottom: 0; border-left: 0.15mm solid #E6EBF2; }
  .cg-m { position: absolute; top: 50%; transform: translate(-50%, -50%); color: #fff; font-size: 5.5pt; font-weight: 700; padding: 0.3mm 0.8mm;
    border-radius: 0.8mm; white-space: nowrap; }
  .cg-m.cg-leg { position: static; transform: none; display: inline-block; }
  .cg-b { position: absolute; height: 5.5mm; color: #fff; font-size: 6pt; line-height: 5.5mm; padding: 0 1mm; border-radius: 0.8mm;
    overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
`;
