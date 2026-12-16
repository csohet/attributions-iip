// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES PRÉSENCES DE L'UE, MOMENT PAR MOMENT (spécification `docs/contexte/presences-ue.md`).
 *
 * Une colonne par MOMENT de cours (date + heure de début : une séance de 2 h) — deux cours de 2 h un jour, deux colonnes.
 * Les groupes A, B, C d'un même moment tiennent dans UNE colonne (l'en-tête dit la combinaison) ; chacun y lit le code de
 * SA séance (P, A, J…), et le détail (groupe, enseignant, SPLIT) s'ouvre au clic.
 *
 * Une seule saisie, séance par séance (`ecrirePresences`) ; deux lectures calculées ici, jamais mélangées :
 *  - VÉRIFICATION : périodes suivies (présences seules, les justifiées à part) sur les périodes dues de l'UE ;
 *  - INTERNE : les mêmes totaux, plus le compte par ACTIVITÉ (un cours de l'UE) et l'alerte « activité en défaut »
 *    — absences injustifiées au-delà du seuil global (40 % par défaut, RGE art. 6).
 *
 * Ce qui est dû à un étudiant un jour donné : les séances tenues de ce jour qui le concernent — son groupe (`hors_groupe`
 * de la grille), pas de dispense, après son inscription, avant son abandon. Un CRÉNEAU en double (même cours, même date,
 * même heure, même groupe : une SPLIT à deux enseignants, ou une ligne d'horaire doublée) ne compte QU'UNE FOIS : présent si
 * présent à l'une des séances, sinon justifié si justifié à l'une, sinon absent si noté absent.
 *
 * Fonction pure sur la grille déjà calculée (`donneesGrille`) : aucun accès à la base.
 */
import { minutesDe } from './cep.js';

const RANG = { present: 0, justifie: 1, absent: 2, non_encode: 3 };
const RANG_CASE = { ...RANG, dispense: 4, non_concerne: 5 };
const NON_DU = new Set(['hors_groupe', 'avant_inscription', 'sortie', 'codiplomation', 'non_concerne']);

/** Le statut d'un créneau, lu sur les cases de ses séances. */
function statutCreneau(cases) {
  const st = cases.map(c => c?.statut || null);
  if (st.includes('present')) return 'present';
  if (st.includes('justifie')) return 'justifie';
  if (st.includes('absent')) return 'absent';
  if (st.includes('non_encode')) return 'non_encode';
  if (st.includes('dispense')) return 'dispense';
  return null;   // non concerné, ou rien d'exigible
}

/**
 * @param g          la grille de l'UE (`donneesGrille`) : seances, lignes (cases alignées sur seances)
 * @param opts.cours  { code: nom } ; opts.profs { id: nom } ; opts.seuil (0-1) ; opts.aujourdhui
 */
export function presencesParJour(g, { cours = {}, profs = {}, seuil = 0.4, aujourdhui = new Date().toISOString().slice(0, 10) } = {}) {
  // 1. Les créneaux : une ou plusieurs séances, rangés par date.
  const creneaux = new Map();
  g.seances.forEach((s, i) => {
    const k = `${s.date}|${s.cours_code || ''}|${String(s.heure_debut || '').slice(0, 5)}|${String(s.sous_groupe || '').trim().toUpperCase()}`;
    if (!creneaux.has(k)) creneaux.set(k, { date: s.date, cours_code: s.cours_code || '', heure_debut: s.heure_debut, heure_fin: s.heure_fin,
      groupe: s.sous_groupe || null, indices: [], profs: new Set() });
    const c = creneaux.get(k);
    c.indices.push(i);
    const nom = s.professeur_id ? profs[s.professeur_id] : s.professeur_texte;
    if (nom) c.profs.add(nom);
  });
  const liste = [...creneaux.values()].map(c => {
    const vivantes = c.indices.filter(i => !g.seances[i].annule);
    const ref = g.seances[vivantes[0] ?? c.indices[0]];
    return { ...c, profs: [...c.profs], vivantes, annule: !vivantes.length, minutes: minutesDe(ref),
      tenu: !!vivantes.length && c.date <= aujourdhui, double: vivantes.length > 1 };
  }).sort((a, b) => `${a.date} ${a.heure_debut || ''}`.localeCompare(`${b.date} ${b.heure_debut || ''}`));

  // UNE COLONNE = UNE SÉANCE DE L'ACTIVITÉ, pour TOUS ses étudiants. Une activité donnée en groupes (A, B, C…)
  // réunit dans une seule colonne la n-ième séance de chaque groupe, quels que soient le jour et l'heure ;
  // chacun y lit le code de la séance de SON groupe. Une séance sans groupe est une colonne à elle seule.
  // Deux activités différentes ne partagent jamais une colonne. Une séance annulée ne compte pas.
  const cols = new Map();
  const vivants = liste.filter(c => !c.annule);
  for (const code of [...new Set(vivants.map(c => c.cours_code))]) {
    const duCours = vivants.filter(c => c.cours_code === code);
    // Une séance « 1A+1B+1C » (des groupes ensemble) vaut pour tous ses groupes : elle a sa colonne, comme une séance sans groupe.
    const commun = c => !c.groupe || String(c.groupe).includes('+');
    for (const c of duCours.filter(commun)) cols.set(`${c.date}|${String(c.heure_debut || '').slice(0, 5)}|${code}|${c.groupe || ''}`, [c]);
    const groupes = [...new Set(duCours.filter(c => !commun(c)).map(c => String(c.groupe).trim().toUpperCase()))];
    const rangs = groupes.map(gr => duCours.filter(c => !commun(c) && String(c.groupe).trim().toUpperCase() === gr));
    const n = Math.max(0, ...rangs.map(r => r.length));
    for (let r = 0; r < n; r++) {
      const cs = rangs.map(x => x[r]).filter(Boolean);
      const premier = cs.reduce((a, b) => (`${a.date} ${a.heure_debut || ''}` <= `${b.date} ${b.heure_debut || ''}` ? a : b));
      cols.set(`${premier.date}|${String(premier.heure_debut || '').slice(0, 5)}|${code}|${r + 1}`, cs);
    }
  }
  const moments = [...cols.keys()].sort((x, y) => x.localeCompare(y, 'fr', { numeric: true }));
  const parDate = cols;
  const jours = moments.map(m => {
    const cs = parDate.get(m);
    const [d, hd, cc] = m.split('|');
    const dates = [...new Set(cs.map(c => c.date))].sort();
    const gr = [...new Set(cs.map(c => c.groupe && String(c.groupe).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    return { cle: m, date: d, date_fin: dates[dates.length - 1], heure_debut: hd, cours_code: cc, groupes: gr,
      combinaison: `${cc}${gr.length ? ` ${gr.join('·')}` : ''}`, minutes: Math.max(0, ...cs.map(c => c.minutes)),
      tenu: cs.some(c => c.tenu), annule: false,
      creneaux: cs.map(c => ({ cours_code: c.cours_code, cours: cours[c.cours_code] || '', groupe: c.groupe, profs: c.profs, date: c.date,
        heure_debut: c.heure_debut, heure_fin: c.heure_fin, minutes: c.minutes, annule: c.annule, double: c.double, tenu: c.tenu,
        seances: c.vivantes.map(i => g.seances[i].id) })) };
  });
  const activites = [...new Set(liste.map(c => c.cours_code))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
    .map(code => ({ code, nom: cours[code] || '' }));

  // 2. Par étudiant : chaque jour, chaque activité, l'UE.
  const lignes = g.lignes.map(l => {
    const tot = { du: 0, present: 0, justifie: 0, absent: 0, non_encodes: 0, prevu: 0 };
    const act = Object.fromEntries(activites.map(a => [a.code, { du: 0, present: 0, justifie: 0, absent: 0, non_encodes: 0 }]));
    const cases = jours.map(j => {
      const jour = { du: 0, present: 0, justifie: 0, absent: 0, non_encodes: 0, prevu: 0, concerne: false, foi: null, detail: [] };
      const dus = [];
      parDate.get(j.cle).forEach((c, ci) => {
        if (c.annule) return;
        const cs = c.vivantes.map(i => l.cases[i]);
        const statut = statutCreneau(cs);
        // Pas concerné : une séance d'un autre groupe, d'avant l'inscription, d'après l'abandon, codiplômation, « NC » encodé.
        const horsSujet = cs.every(x => NON_DU.has(x?.statut));
        const nonDu = horsSujet || statut === 'dispense';
        const d0 = j.creneaux[ci];
        // Le détail ne montre que ce qui le regarde (un « NC » encodé reste visible, pour pouvoir l'effacer).
        if (horsSujet && !cs.some(x => x?.statut === 'non_concerne')) return;
        jour.detail.push({ cours_code: c.cours_code, cours: d0.cours, groupe: c.groupe, profs: c.profs, minutes: c.minutes, date: c.date, heure_debut: c.heure_debut,
          statut: statut === 'dispense' ? 'dispense' : horsSujet ? 'non_concerne' : statut, tenu: c.tenu,
          // La séance à écrire : la première du créneau ; et ce que chacune porte (une SPLIT se lit en entier).
          seance_id: g.seances[c.vivantes[0]].id, seances: c.vivantes.map(i => ({ id: g.seances[i].id, case: l.cases[i] })) });
        if (nonDu) return;
        dus.push({ c, statut });
      });
      // UNE COLONNE, UNE SÉANCE DUE : si plusieurs groupes le concernent (pas de répartition), une seule compte,
      // celle qui fait foi (présent, sinon justifié, sinon absent, sinon non encodé) — comme une SPLIT.
      // LA LETTRE DE LA CASE : celle de la séance qui fait foi (P, P*, M, CM, J, A, NE ; D ou NC si rien n'est dû).
      const foi = [...jour.detail].sort((x, y) => (RANG_CASE[x.statut] ?? 9) - (RANG_CASE[y.statut] ?? 9))[0];
      jour.statut = foi?.statut || null;
      jour.code = !foi ? '' : foi.statut === 'dispense' ? 'D' : foi.statut === 'non_encode' ? 'NE' : foi.statut === 'non_concerne' ? 'NC'
        : (foi.seances.find(y => y.case?.statut === foi.statut)?.case?.code || '');
      if (dus.length) {
        const { c, statut } = dus.sort((x, y) => RANG[x.statut] - RANG[y.statut])[0];
        jour.foi = c.cours_code;
        jour.concerne = true;
        jour.prevu += c.minutes; tot.prevu += c.minutes;
        if (c.tenu) {
          const a = act[c.cours_code];
          jour.du += c.minutes; a.du += c.minutes; tot.du += c.minutes;
          if (statut === 'non_encode') { jour.non_encodes++; a.non_encodes++; tot.non_encodes++; }
          else { jour[statut] += c.minutes; a[statut] += c.minutes; tot[statut] += c.minutes; }
        }
      }
      return jour;
    });
    const parActivite = Object.fromEntries(Object.entries(act).map(([k, a]) => [k, { ...a,
      taux: a.du ? a.present / a.du : null, taux_injustifie: a.du ? a.absent / a.du : 0,
      en_defaut: a.du > 0 && a.absent / a.du > seuil }]));
    return { etudiant: l.etudiant, ch: !!l.ch, sortie_le: l.sortie_le || null, cases, total: { ...tot, taux: tot.du ? tot.present / tot.du : null,
      taux_injustifie: tot.du ? tot.absent / tot.du : 0 }, activites: parActivite,
      en_defaut: Object.entries(parActivite).filter(([, a]) => a.en_defaut).map(([k]) => k) };
  });
  // CE QUE L'HORAIRE DONNE à un étudiant de l'UE sur l'année (passé et à venir) : le plus complet des parcours,
  // à comparer aux périodes du dossier pédagogique (l'autonomie comprise : elle doit être donnée aussi).
  const horaire_minutes = Math.max(0, ...lignes.map(l => l.total.prevu || 0));
  return { jours, activites, lignes, seuil, horaire_minutes, doubles: liste.filter(c => c.double).length };
}
