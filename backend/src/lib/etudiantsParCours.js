// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
import db from '../db/index.js';
import { dispensesDeLUE } from './dispenses.js';
import { sansNonAdmis } from './nonAdmis.js';

/* LES ÉTUDIANTS PAR COURS ET PAR GROUPE (3.5.850, Charles, 1er décembre 2026 : « ajouter liste des étudiants par cours et par
   groupes », Éditions → Listes et rapports → Qui est inscrit ?). Unité par unité, chaque cours ; pour chaque cours, ses groupes
   (la répartition : organisation, activité, groupe), les inscrits sans groupe, puis les dispensés de CE cours à part ; un cours sans
   répartition donne tous ses inscrits. Sortis, archivés et « inscrits, non admis » n'y sont pas. */
export function donneesParCours(annee, sections = null, f = {}) {
  /* LA SÉLECTION (3.5.859, Charles : « choisir l'UE, ensuite éventuellement le cours, l'activité, et le groupe »). */
  const fUe = Number(f.ue) || null, fCours = f.cours ? String(f.cours) : null, fAct = f.activite != null && f.activite !== '' ? Number(f.activite) : null,
    fGrp = f.groupe ? String(f.groupe) : null;
  const ues = db.prepare(`SELECT DISTINCT i.ue_num, (SELECT u.ue_nom FROM ue u WHERE u.ue_num = i.ue_num AND u.annee_scolaire = i.annee_scolaire LIMIT 1) ue_nom,
      (SELECT u.section FROM ue u WHERE u.ue_num = i.ue_num AND u.annee_scolaire = i.annee_scolaire LIMIT 1) section
    FROM etudiant_inscription i WHERE i.annee_scolaire = ? ORDER BY i.ue_num`).all(annee)
    .filter(u => !sections || sections.includes(u.section)
      || db.prepare('SELECT 1 FROM ue_section WHERE annee_scolaire = ? AND ue_num = ? AND section_code IN (SELECT value FROM json_each(?))')
        .get(annee, u.ue_num, JSON.stringify(sections)));
  const inscrits = db.prepare(`SELECT e.id, e.nom, e.prenom, e.id_ecampus, i.num_organisation org FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
    WHERE i.annee_scolaire = ? AND i.ue_num = ? AND e.actif = 1 AND COALESCE(e.sortie_statut, '') NOT IN ('archive', 'sorti')
      AND COALESCE(i.statut, '') NOT IN ('abandon', 'desinscrit')${sansNonAdmis()}
    ORDER BY e.nom COLLATE NOCASE, e.prenom COLLATE NOCASE`);
  const coursDe = db.prepare('SELECT cours_code, cours_nom FROM cours WHERE ue_num = ? AND annee_scolaire = ? ORDER BY cours_code');
  const repart = db.prepare(`SELECT g.etudiant_id, COALESCE(g.num_organisation, 1) org, COALESCE(g.activite_id, 0) act, g.groupe_code, t.libelle
    FROM etudiant_cours_groupe g LEFT JOIN activite_type t ON t.id = g.activite_id WHERE g.annee_scolaire = ? AND g.cours_code = ?`);
  const profs = db.prepare(`SELECT DISTINCT COALESCE(a.num_organisation, 1) org, COALESCE(a.code, '') code, COALESCE(a.activite_id, 0) act, p.nom, p.prenom
    FROM attribution a JOIN professeur p ON p.id = a.professeur_id WHERE a.annee_scolaire = ? AND a.code_cours = ? AND COALESCE(a.en_conge, 0) = 0`);
  const nomE = e => `${String(e.nom || '').toUpperCase()} ${e.prenom || ''}`.trim();
  const out = [];
  for (const u of ues) {
    if (fUe && u.ue_num !== fUe) continue;
    const tous = inscrits.all(annee, u.ue_num);
    if (!tous.length) continue;
    const disp = dispensesDeLUE(u.ue_num, annee);
    const cours = [];
    for (const c of coursDe.all(u.ue_num, annee)) {
      if (fCours && c.cours_code !== fCours) continue;
      const dispenses = tous.filter(e => { const d = disp.get(e.id); return d && (d.ue || d.cours.has(c.cours_code)); })
        .map(e => ({ ...e, motif: disp.get(e.id).ue || disp.get(e.id).cours.get(c.cours_code) }));
      const idsDisp = new Set(dispenses.map(e => e.id));
      const suivent = tous.filter(e => !idsDisp.has(e.id));
      const lesProfs = profs.all(annee, c.cours_code);
      const nomProf = p => `${String(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim();
      const r = repart.all(annee, c.cours_code).filter(x => x.groupe_code && String(x.groupe_code).toUpperCase() !== 'TS'
        && (fAct == null || x.act === fAct));
      const groupes = [];
      if (r.length) {
        const par = new Map();
        for (const x of r) {
          const k = `${x.org}|${x.act}|${x.groupe_code}`;
          if (!par.has(k)) par.set(k, { org: x.org, act: x.act, activite: x.libelle || '', code: x.groupe_code, ids: new Set() });
          par.get(k).ids.add(x.etudiant_id);
        }
        const places = new Set();
        for (const g of [...par.values()].sort((a, b) => a.org - b.org || a.act - b.act || String(a.code).localeCompare(String(b.code), 'fr', { numeric: true }))) {
          if (fGrp && String(g.code) !== fGrp) continue;
          const etudiants = suivent.filter(e => g.ids.has(e.id));
          etudiants.forEach(e => places.add(e.id));
          const pr = lesProfs.filter(p => p.org === g.org && p.code === g.code && (!g.act || p.act === g.act)).map(nomProf);
          groupes.push({ titre: `Groupe ${g.code}${g.activite ? ` — ${g.activite}` : ''}${g.org > 1 ? ` · organisation ${g.org}` : ''}`,
            professeurs: [...new Set(pr)], etudiants });
        }
        // Sans groupe : ceux qu'aucun groupe de l'ACTIVITÉ PRINCIPALE n'a reçus (le premier bloc d'activités réparties).
        const premAct = [...par.values()].map(g => g.act).sort((a, b) => a - b)[0];
        const dansPrem = new Set(r.filter(x => x.act === premAct).map(x => x.etudiant_id));
        const sans = suivent.filter(e => !dansPrem.has(e.id));
        if (sans.length && !fGrp) groupes.push({ titre: 'Sans groupe', professeurs: [], etudiants: sans, sans: true });
      } else {
        groupes.push({ titre: 'Tous les inscrits (pas de répartition en groupes)', professeurs: [...new Set(lesProfs.map(nomProf))], etudiants: suivent });
      }
      cours.push({ ...c, groupes, dispenses: fGrp ? [] : dispenses, suivent: fGrp ? groupes.reduce((t, g) => t + g.etudiants.length, 0) : suivent.length });
    }
    out.push({ ...u, cours });
  }
  return out.map(u => ({ ...u, cours: u.cours.map(c => ({ ...c,
    groupes: c.groupes.map(g => ({ ...g, etudiants: g.etudiants.map(e => ({ id: e.id, nom: nomE(e), matricule: e.id_ecampus || '' })) })),
    dispenses: c.dispenses.map(e => ({ id: e.id, nom: nomE(e), matricule: e.id_ecampus || '', motif: e.motif })) })) }));
}

export function lignesParCours(annee, sections, f = {}) {
  const l = [];
  for (const u of donneesParCours(annee, sections, f)) for (const c of u.cours) {
    for (const g of c.groupes) for (const e of g.etudiants) l.push({ section: u.section || '', ue: `UE ${u.ue_num}`, cours: `${c.cours_code} ${c.cours_nom || ''}`.trim(), groupe: g.titre, etudiant: e.nom, matricule: e.matricule });
    for (const e of c.dispenses) l.push({ section: u.section || '', ue: `UE ${u.ue_num}`, cours: `${c.cours_code} ${c.cours_nom || ''}`.trim(), groupe: `Dispensé (${e.motif})`, etudiant: e.nom, matricule: e.matricule });
  }
  return l;
}

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Le corps : un cours par page. `presentation` : 'parties' (les groupes à la suite), 'lettre' (tous, avec la lettre du groupe),
    'colonnes' (tous, une colonne cochée par groupe), 'pages' (une page par groupe). Dispensés à part et total, toujours. */
const libGroupe = g => (g.sans ? '—' : g.titre.replace(/^Groupe /, '').replace(/^Tous les inscrits.*$/, 'tous'));
export function corpsParCours(annee, sections, presentation = 'parties', f = {}) {
  const d = donneesParCours(annee, sections, f);
  const table = (l, extra = null) => {
    const ex = extra || { th: [], td: () => [] };
    return `<table class="liste"><thead><tr><th class="n" style="width:7mm">#</th><th>Étudiant</th><th style="width:26mm">Matricule</th>${ex.th.map(t => `<th class="c">${esc(t)}</th>`).join('')}</tr></thead>
    <tbody>${l.map((e, i) => `<tr><td class="n" style="color:#64748b">${i + 1}</td><td>${esc(e.nom)}</td><td>${esc(e.matricule)}</td>${ex.td(e).map(v => `<td class="c">${esc(v)}</td>`).join('')}</tr>`).join('')
      || `<tr><td colspan="${3 + ex.th.length}" style="color:#94a3b8">Personne.</td></tr>`}</tbody></table>`;
  };
  const total = c => `<div class="total">Total : ${[[c.suivent, 'inscrit'], [c.dispenses.filter(e => /^VAE?$/.test(e.motif)).length, 'valorisé'],
    [c.dispenses.filter(e => !/^VAE?$/.test(e.motif)).length, 'dispensé']].filter(([n], i) => i === 0 || n > 0)
    .map(([n, m]) => `${n} ${m}${n > 1 ? 's' : ''}`).join(' + ')}</div>`;
  const entete = (u, c, extra = '') => `<div class="titre-cours">${esc(c.cours_code)} — ${esc(c.cours_nom || '')}${extra}</div>
      <div class="sous-cours">UE ${esc(u.ue_num)} ${esc(u.ue_nom || '')}${u.section ? ` · ${esc(u.section)}` : ''}</div>`;
  const dispenses = c => (c.dispenses.length ? `<div class="titre-groupe">Dispensés de ce cours <span>— ${c.dispenses.length}</span></div>${table(c.dispenses, { th: ['Dispense'], td: e => [e.motif] })}` : '');
  const pages = [];
  for (const u of d) for (const c of u.cours) {
    const profs = [...new Set(c.groupes.flatMap(g => g.professeurs))];
    if (presentation === 'pages') {
      c.groupes.forEach(g => pages.push(`<div class="page-cours">${entete(u, c, ` <span class="g">· ${esc(g.titre)}</span>`)}
        <div class="sous-cours">${g.etudiants.length} étudiant(s)${g.professeurs.length ? ` · ${esc(g.professeurs.join(', '))}` : ''}</div>
        ${table(g.etudiants)}<div class="total">Total : ${g.etudiants.length} inscrit${g.etudiants.length > 1 ? 's' : ''}</div></div>`));
      if (c.dispenses.length) pages.push(`<div class="page-cours">${entete(u, c)}${dispenses(c)}${total(c)}</div>`);
      continue;
    }
    if (presentation === 'lettre' || presentation === 'colonnes') {
      const tous = c.groupes.flatMap(g => g.etudiants.map(e => ({ ...e, g })));
      const parId = new Map();
      for (const x of tous) { if (!parId.has(x.id)) parId.set(x.id, { ...x, gs: [] }); parId.get(x.id).gs.push(x.g); }
      const l = [...parId.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
      const reels = c.groupes.filter(g => !g.sans && !/^Tous les inscrits/.test(g.titre));
      const ex = presentation === 'lettre'
        ? { th: ['Groupe'], td: e => [e.gs.map(libGroupe).join(' + ')] }
        : { th: reels.map(libGroupe), td: e => reels.map(g => (e.gs.includes(g) ? '✓' : '')) };
      pages.push(`<div class="page-cours">${entete(u, c)}
        ${profs.length ? `<div class="sous-cours">${esc(profs.join(', '))}</div>` : ''}
        ${table(l, ex)}${dispenses(c)}${total(c)}</div>`);
      continue;
    }
    pages.push(`<div class="page-cours">${entete(u, c)}
      ${c.groupes.map(g => `<div class="titre-groupe">${esc(g.titre)} <span>— ${g.etudiants.length} étudiant(s)${g.professeurs.length ? ` · ${esc(g.professeurs.join(', '))}` : ''}</span></div>${table(g.etudiants)}`).join('')}
      ${dispenses(c)}${total(c)}</div>`);
  }
  return pages.join('') || '<p>Aucun inscrit.</p>';
}
export const STYLES_PAR_COURS = `.page-cours + .page-cours{break-before:page;page-break-before:always}
  .titre-cours{font-size:12pt;font-weight:700;color:#1B2B4B;border-left:1.2mm solid #C9A84C;padding-left:2.5mm}
  .sous-cours{font-size:9pt;color:#475569;margin:0.8mm 0 3mm 3.7mm}
  .titre-groupe{font-size:10pt;font-weight:700;color:#1B2B4B;margin:4mm 0 1.5mm;break-after:avoid}
  .titre-groupe span{font-weight:400;font-size:9pt;color:#64748b}
  table.liste{width:100%;border-collapse:collapse;font-size:9pt}table.liste th,table.liste td{border-bottom:0.2mm solid #D8DCE4;padding:1mm 1.5mm;text-align:left}
  table.liste th{background:#EDF2F8}table.liste .c{text-align:center}.titre-cours .g{font-weight:600}table.liste tr{break-inside:avoid}
  .total{font-size:10pt;font-weight:700;color:#1B2B4B;margin-top:4mm}`;

/** Les choix de la sélection, en cascade : les UE (de la section), les cours de l'UE, les activités réparties du cours, ses groupes. */
export function choixParCours(annee, sections, { ue = null, cours = null, activite: act0 = null } = {}) {
  const activite = act0 === '' || act0 == null || !Number.isFinite(Number(act0)) ? null : Number(act0);
  const ues = donneesUes(annee, sections);
  const out = { ues, cours: [], activites: [], groupes: [] };
  if (!ue) return out;
  out.cours = db.prepare('SELECT cours_code, cours_nom FROM cours WHERE ue_num = ? AND annee_scolaire = ? ORDER BY cours_code').all(Number(ue), annee);
  if (!cours) return out;
  out.activites = db.prepare(`SELECT DISTINCT COALESCE(g.activite_id, 0) id, COALESCE(t.libelle, 'Toutes activités') libelle FROM etudiant_cours_groupe g
    LEFT JOIN activite_type t ON t.id = g.activite_id WHERE g.annee_scolaire = ? AND g.cours_code = ? AND g.groupe_code IS NOT NULL AND UPPER(g.groupe_code) <> 'TS'
    ORDER BY id`).all(annee, String(cours));
  out.groupes = db.prepare(`SELECT DISTINCT groupe_code g FROM etudiant_cours_groupe WHERE annee_scolaire = ? AND cours_code = ?
    AND (? IS NULL OR COALESCE(activite_id, 0) = ?) AND groupe_code IS NOT NULL AND UPPER(groupe_code) <> 'TS'`)
    .all(annee, String(cours), activite, activite).map(x => x.g)
    .sort((a, b) => String(a).localeCompare(String(b), 'fr', { numeric: true }));
  return out;
}
function donneesUes(annee, sections) {
  return db.prepare(`SELECT DISTINCT i.ue_num, (SELECT u.ue_nom FROM ue u WHERE u.ue_num = i.ue_num AND u.annee_scolaire = i.annee_scolaire LIMIT 1) ue_nom,
      (SELECT u.section FROM ue u WHERE u.ue_num = i.ue_num AND u.annee_scolaire = i.annee_scolaire LIMIT 1) section
    FROM etudiant_inscription i WHERE i.annee_scolaire = ? ORDER BY i.ue_num`).all(annee)
    .filter(u => !sections || sections.includes(u.section)
      || db.prepare('SELECT 1 FROM ue_section WHERE annee_scolaire = ? AND ue_num = ? AND section_code IN (SELECT value FROM json_each(?))')
        .get(annee, u.ue_num, JSON.stringify(sections)))
    .map(u => ({ ue_num: u.ue_num, ue_nom: u.ue_nom }));
}
