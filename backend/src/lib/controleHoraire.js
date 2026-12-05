// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LE CONTRÔLE DE L'HORAIRE (3.5.746, Charles, 26 novembre 2026 : « peux-tu faire la liste des erreurs de ce type pour les
   détecter ? » puis « oui, un contrôle de l'horaire » dans Lucie). Les séances que l'horaire et les attributions ne racontent pas de la
   même façon, en quatre familles — chacune avec son geste :
   1. le professeur de la séance n'a aucune attribution pour ce cours (doublon de fiche, remplaçant, erreur de l'horaire) ;
   2. le cours est connu, mais la séance ne nomme personne ;
   3. la séance n'est rattachée à aucun cours de Lucie (« matière à préciser », points, stages, réservations) ;
   4. le nom de l'horaire ne correspond à aucune fiche (« c'est la même personne »).
   Les séances annulées n'entrent pas. Le périmètre de la coordination borne tout. */
import db from '../db/index.js';

const nomP = p => (p?.nom ? `${String(p.nom).toUpperCase()} ${p.prenom || ''}`.trim() : null);

function attributionsDuCours(annee) {
  const m = new Map();
  for (const a of db.prepare(`SELECT a.id, a.code_cours, a.code, a.professeur_id, p.nom, p.prenom,
      (SELECT libelle FROM activite_type t WHERE t.id = a.activite_id) activite
      FROM attribution a LEFT JOIN professeur p ON p.id = a.professeur_id
      WHERE a.annee_scolaire = ? AND a.code_cours IS NOT NULL AND COALESCE(a.en_conge, 0) = 0`).all(annee)) {
    if (!m.has(a.code_cours)) m.set(a.code_cours, []);
    m.get(a.code_cours).push({ id: a.id, code: a.code, professeur_id: a.professeur_id, prof: nomP(a) || 'à désigner', activite: a.activite });
  }
  return m;
}

export function controleHoraire(annee, { sections = null, section = null } = {}) {
  const seances = db.prepare(`SELECT s.id, s.date, s.heure_debut, s.heure_fin, s.section, s.cours_code, s.matiere, s.sous_groupe,
      s.professeur_id, s.professeur_texte, p.nom, p.prenom,
      (SELECT cours_nom FROM cours c WHERE c.cours_code = s.cours_code AND c.annee_scolaire = s.annee_scolaire LIMIT 1) cours_nom
    FROM horaire_seance s LEFT JOIN professeur p ON p.id = s.professeur_id
    WHERE s.annee_scolaire = ? AND COALESCE(s.annule, 0) = 0 ORDER BY s.date, s.heure_debut`).all(annee)
    .filter(s => (!sections || sections.includes(s.section)) && (!section || s.section === section));
  const parCours = attributionsDuCours(annee);
  const groupes = new Map();
  const ranger = (famille, cle, s, extra) => {
    const k = `${famille}|${cle}`;
    if (!groupes.has(k)) groupes.set(k, { famille, cle: k, section: s.section, cours_code: s.cours_code || null, cours_nom: s.cours_nom || null,
      matiere: s.matiere || null, groupe: s.sous_groupe || null, ids: [], dates: [], ...extra });
    const g = groupes.get(k); g.ids.push(s.id); g.dates.push(s.date);
  };
  for (const s of seances) {
    const att = s.cours_code ? parCours.get(s.cours_code) || [] : [];
    if (!s.professeur_id && String(s.professeur_texte || '').trim()) {
      ranger('nom', `${s.section}|${s.professeur_texte}`, s, { texte: s.professeur_texte }); continue;
    }
    if (!s.cours_code) { ranger('sans_cours', `${s.section}|${s.matiere || ''}`, s, { prof: nomP(s) }); continue; }
    if (!att.length) continue;   // un cours sans attribution (enseignement de la HELB, par ex.) : rien à comparer
    if (!s.professeur_id) { ranger('sans_prof', `${s.section}|${s.cours_code}|${s.sous_groupe || ''}`, s, { candidats: att }); continue; }
    if (!att.some(a => a.professeur_id === s.professeur_id)) {
      ranger('autre_prof', `${s.section}|${s.cours_code}|${s.sous_groupe || ''}|${s.professeur_id}`, s,
        { prof: nomP(s), professeur_id: s.professeur_id, candidats: att });
    }
  }
  const ORDRE = { autre_prof: 1, sans_prof: 2, sans_cours: 3, nom: 4 };
  const lignes = [...groupes.values()].map(g => ({ ...g, n: g.ids.length, premiere: g.dates[0], derniere: g.dates[g.dates.length - 1],
    dates: [...new Set(g.dates)].map(d => `${d.slice(8, 10)}/${d.slice(5, 7)}`) }))
    .sort((a, b) => ORDRE[a.famille] - ORDRE[b.famille] || String(a.section).localeCompare(String(b.section))
      || String(a.cours_code || a.matiere || '').localeCompare(String(b.cours_code || b.matiere || ''), 'fr', { numeric: true }));
  const compte = f => lignes.filter(l => l.famille === f).reduce((t, l) => t + l.n, 0);
  return { annee, lignes, totaux: { autre_prof: compte('autre_prof'), sans_prof: compte('sans_prof'), sans_cours: compte('sans_cours'), nom: compte('nom') },
    sections: [...new Set(seances.map(s => s.section).filter(Boolean))].sort() };
}

/** Donner aux séances le professeur d'une attribution du même cours, et les relier à elle. */
export function prendreAttribution(ids, attributionId, { sections = null, par = null } = {}) {
  const a = db.prepare('SELECT id, code_cours, professeur_id FROM attribution WHERE id = ?').get(Number(attributionId));
  if (!a) throw Object.assign(new Error('Attribution inconnue.'), { status: 404 });
  const lire = db.prepare('SELECT id, section, cours_code FROM horaire_seance WHERE id = ?');
  const maj = db.prepare(`UPDATE horaire_seance SET professeur_id = ?, attribution_id = ?, modifie_lucie = 1,
    modifie_par = ?, modifie_le = datetime('now') WHERE id = ?`);
  let n = 0;
  db.transaction(() => {
    for (const id of ids || []) {
      const s = lire.get(Number(id));
      if (!s || s.cours_code !== a.code_cours) continue;
      if (sections && !sections.includes(s.section)) continue;
      n += maj.run(a.professeur_id || null, a.id, par, s.id).changes;
    }
  })();
  return { modifiees: n };
}

/* AU MOINS LE DOSSIER, POUR CHAQUE ÉTUDIANT (3.5.780, Charles, 28 novembre 2026 : « l'étudiant DOIT avoir à la grille horaire, au
   minimum, le nombre de périodes par cours prévu au dossier pédagogique, toutes les activités comprises — remédiation, évaluations…
   — selon le choix de l'école »). Pour chaque cours de l'horaire, chaque inscrit : les séances qui le concernent — classe entière,
   ou SON groupe (répartition, `etudiant_cours_groupe`), ou une réunion de groupes (« 1+2 ») qui contient le sien —, une seule fois
   par moment (deux séances à la même heure = une), en périodes de 50 minutes, face aux périodes du cours au dossier. Hors stages et
   activités Z ; un dispensé (VA complète, VA ou report du cours) sort du compte. Deux familles : SOUS le dossier (avec la raison) et
   groupes INCOHÉRENTS (un groupe et une réunion qui ne le contient pas : l'horaire lui empile deux groupes). */
import { dispenses } from './cep.js';

const decoupe = g => String(g || '').toUpperCase().replace(/\s/g, '').split('+').filter(Boolean);
export function minimumDossier(annee, { sections = null, section = null } = {}) {
  const seances = db.prepare(`SELECT s.ue_num, s.cours_code, s.section, s.date, s.heure_debut, s.heure_fin, s.minutes, COALESCE(s.sous_groupe, '') g
    FROM horaire_seance s WHERE s.annee_scolaire = ? AND COALESCE(s.annule, 0) = 0 AND s.cours_code IS NOT NULL AND s.ue_num IS NOT NULL`).all(annee)
    .filter(s => (!sections || sections.includes(s.section)) && (!section || s.section === section));
  const dp = new Map(db.prepare(`SELECT cours_code, MAX(COALESCE(cours_per, 0)) per, MAX(COALESCE(is_stage, 0)) stage, MAX(cours_nom) nom
    FROM cours WHERE annee_scolaire = ? GROUP BY cours_code`).all(annee).map(c => [c.cours_code, c]));
  const minutes = s => Number(s.minutes) || (() => { const [a, b] = [s.heure_debut, s.heure_fin].map(h => { const [x, y] = String(h || '0:0').split(':').map(Number); return x * 60 + (y || 0); }); return Math.max(0, b - a); })();
  const parCours = new Map();
  for (const s of seances) {
    const c = dp.get(s.cours_code);
    if (!c || !c.per || c.stage) continue;
    if (!parCours.has(s.cours_code)) parCours.set(s.cours_code, { ue: s.ue_num, section: s.section, cours_code: s.cours_code, nom: c.nom, dp: c.per, seances: [] });
    parCours.get(s.cours_code).seances.push(s);
  }
  const groupesDe = db.prepare(`SELECT etudiant_id e, groupe_code g FROM etudiant_cours_groupe WHERE annee_scolaire = ? AND cours_code = ?`);
  const inscritsDe = db.prepare(`SELECT e.id, e.nom, e.prenom FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
    WHERE i.annee_scolaire = ? AND i.ue_num = ? AND COALESCE(e.sortie_statut, '') NOT IN ('archive', 'diplome', 'sorti')
    GROUP BY e.id ORDER BY e.nom, e.prenom`);
  const cours = [];
  for (const c of parCours.values()) {
    const grp = new Map();
    for (const x of groupesDe.all(annee, c.cours_code)) { if (!grp.has(x.e)) grp.set(x.e, new Set()); grp.get(x.e).add(String(x.g).toUpperCase().replace(/\s/g, '')); }
    const parGroupe = c.seances.some(s => s.g && s.g.toUpperCase() !== 'TS');
    const sous = [], incoherents = [];
    let mini = Infinity, maxi = 0, n = 0;
    for (const e of inscritsDe.all(annee, c.ue)) {
      const d = dispenses(e.id, c.ue, annee);
      if (d.complete || d.cours.has(c.cours_code)) continue;
      n++;
      const mes = grp.get(e.id) || new Set();
      const simples = new Set([...mes].flatMap(decoupe));
      const vus = new Set(); let min = 0;
      for (const s of c.seances) {
        const g = s.g.toUpperCase().replace(/\s/g, '');
        if (!(!g || g === 'TS' || mes.has(g) || decoupe(g).some(x => simples.has(x)))) continue;
        const k = `${s.date}|${s.heure_debut}`; if (vus.has(k)) continue; vus.add(k); min += minutes(s);
      }
      const per = Math.round(min / 50 * 10) / 10;
      mini = Math.min(mini, per); maxi = Math.max(maxi, per);
      if (per < c.dp) sous.push({ id: e.id, nom: e.nom, prenom: e.prenom, per,
        raison: parGroupe && !mes.size ? 'sans groupe' : 'séances manquantes' });
      const seuls = [...mes].filter(x => !x.includes('+')), reunions = [...mes].filter(x => x.includes('+'));
      if (seuls.length > 1 || reunions.some(r => seuls.length && !seuls.some(s => decoupe(r).includes(s))))
        incoherents.push({ id: e.id, nom: e.nom, prenom: e.prenom, groupes: [...mes].sort(), per });
    }
    if (!n) continue;
    cours.push({ ue: c.ue, section: c.section, cours_code: c.cours_code, nom: c.nom, dp: c.dp, inscrits: n,
      min: mini === Infinity ? 0 : mini, max: maxi, sous, incoherents });
  }
  cours.sort((a, b) => (b.sous.length - a.sous.length) || String(a.cours_code).localeCompare(String(b.cours_code), 'fr', { numeric: true }));
  return { annee, cours, totaux: { sous: cours.reduce((t, c) => t + c.sous.length, 0), cours_sous: cours.filter(c => c.sous.length).length,
    incoherents: cours.reduce((t, c) => t + c.incoherents.length, 0) } };
}
