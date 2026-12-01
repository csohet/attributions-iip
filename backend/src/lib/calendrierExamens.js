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
