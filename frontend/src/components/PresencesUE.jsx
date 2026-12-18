// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES PRÉSENCES PAR UE — le module de l'administration. On choisit une UE ; ses inscrits en lignes, UNE COLONNE PAR DATE
 * : une séance d'activité, tous ses groupes réunis. LA GRILLE : des cases carrées de même taille, le FOND dit l'état (vert présent,
 * rouge absent, vert pâle justifié, gris non concerné) ; un clic ouvre le détail (cours, groupe, enseignant), où l'on encode.
 * Deux lectures, jamais mélangées : « Présence – vérification » (les nombres) et « Présence – assiduité réelle » (en plus,
 * une colonne par activité et l'alerte « activité en défaut »). Une SPLIT ne compte qu'une fois.
 * Serveur : `routes/presencesUE.js`, calcul `lib/presencesParJour.js`.
 */
import { useEffect, useMemo, useState } from 'react';
import { IconSearch, IconDoorExit } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { Encadre, BulleAide, MenuPoints } from './ui.jsx';
import { demander, informer, saisir } from '../lib/dialogue.jsx';
import { ouvrirApercu } from '../lib/apercu.js';

const API = '/api/presences-ue';
const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().slice(0, 2).join('/') : '');
const frl = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const nb = v => String(v ?? '').replace('.', ',');
// Les codes de la circulaire 9764 : M à distance, CM certificat de l'étudiant, NC non concerné (« — » voudrait dire absent).
const CODE = c => (!c?.statut ? '' : c.statut === 'present' ? (c.mobilite ? 'P+' : (c.distance ? 'M' : 'P') + (c.retard ? '*' : '')) : c.statut === 'justifie' ? (c.motif === 'medical' ? 'CM' : 'J')
  : { absent: 'A', non_concerne: 'NC', dispense: 'D', sortie: '', non_encode: 'NE' }[c.statut] || '');
const TEINTE = { present: 'var(--c-reussi)', absent: 'var(--c-refuse)', justifie: 'var(--c-attente)' };
const LIBELLE = { present: 'Présent', absent: 'Absent', justifie: 'Justifié', non_encode: 'Non encodé', dispense: 'Dispensé', non_concerne: 'Non concerné' };
// Les heures : « 4 », « 1,5 », « 1h40 » (une période de 50 minutes ne tombe pas sur la demi-heure).
const hh = m => { const x = Math.round(m || 0); return x % 30 === 0 ? nb(x / 60) : `${Math.floor(x / 60)}h${String(x % 60).padStart(2, '0')}`; };
// LES PÉRIODES (Charles, 16/12/2026) : une période = 50 minutes, à côté des heures ; le total de l'UE vient du dossier pédagogique.
const pp = m => nb(Math.round((m || 0) / 50 * 10) / 10);
const hp = (a, b) => `${hh(a)}/${hh(b)} h · ${pp(a)}/${pp(b)} p.`;
const pct = t => (t == null ? '—' : `${nb(Math.round(t * 1000) / 10)} %`);
// LE CODE D'UN MOMENT : UNE lettre, celle de la séance qui fait foi (P, P*, M, A, J, CM, NE) ; D ou NC si rien n'est dû.
const RANG = { present: 0, justifie: 1, absent: 2, non_encode: 3, dispense: 4, non_concerne: 5 };
const foiDe = c => [...c.detail].sort((a, b) => (RANG[a.statut] ?? 9) - (RANG[b.statut] ?? 9))[0];
const codeMoment = c => {
  const x = foiDe(c);
  if (!x) return '';
  if (x.statut === 'dispense') return 'D';
  if (x.statut === 'non_encode') return 'NE';
  const s0 = x.seances.find(y => y.case?.statut === x.statut);
  return s0 ? CODE(s0.case) : '';
};
// LE FOND D'UNE CASE dit l'état de la séance qui fait foi ; la lettre la précise (P*, M, CM…).
// EN MOBILITÉ (Erasmus) : un P sur le bleu de l'Europe, avec un + jaune.
const FOND_MOBILITE = { background: '#003399', color: '#fff' };
export const CodeMobilite = () => <span>P<span style={{ color: '#FFCC00' }}>+</span></span>;
const FOND = {
  present: { background: 'var(--c-reussi)', color: '#fff' },
  absent: { background: 'var(--c-refuse)', color: '#fff' },
  justifie: { background: 'color-mix(in srgb, var(--c-reussi) 28%, white)', color: 'rgb(var(--gris-800))' },
  non_concerne: { background: 'rgb(var(--gris-200))', color: 'rgb(var(--gris-600))' },
  dispense: { background: 'rgb(var(--gris-100))', color: 'rgb(var(--gris-600))' },
  non_encode: { background: 'color-mix(in srgb, var(--c-attente) 22%, white)', color: 'rgb(var(--gris-700))' },
};
const CASE = '1.625rem';
const CHOIX = [['present', 'P', 'Présent'], ['retard', 'P*', 'Présent, en retard'], ['distance', 'M', 'Présent, à distance'], ['absent', 'A', 'Absent'],
  ['justifie', 'J', 'Absence justifiée (CM si certificat de l’étudiant)'], ['non_concerne', 'NC', 'Non concerné'], ['', '×', 'Effacer']];

async function appel(chemin, options = {}) {
  const r = await fetch(API + chemin, { ...options, headers: { 'Content-Type': 'application/json', ...authHeaders() } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}

export default function PresencesUE({ ueInitiale = null }) {
  const annee = getAnnee();
  const [ues, setUes] = useState(null);
  const [ue, setUe] = useState(ueInitiale);
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [filtre, setFiltre] = useState('');
  const [menu, setMenu] = useState(null);       // { etudiant, jour, x, y } : le détail d'une case
  const [choixSeance, setChoixSeance] = useState(null);   // la séance dont on change la présence, dans le détail
  // LES DEUX LECTURES : « vérification » (les nombres) et « interne » (assiduité réelle, par activité). Gardée sur l'appareil.
  const [lecture, setLecture] = useState(() => { try { return localStorage.getItem('lucie.presencesLecture') || 'verification'; } catch { return 'verification'; } });
  const choisirLecture = v => { setLecture(v); try { localStorage.setItem('lucie.presencesLecture', v); } catch { /* */ } };
  const [motif, setMotif] = useState('');
  // LA SECTION D'ABORD : la liste des unités se réduit à la section choisie.
  const [section, setSection] = useState('');
  const sectionsDe = u => String(u.sections || '').split(',').map(x => x.trim()).filter(Boolean);
  const sections = useMemo(() => [...new Set((ues || []).flatMap(sectionsDe))].sort((a, b) => a.localeCompare(b, 'fr')), [ues]);
  const uesVues = useMemo(() => (ues || []).filter(u => !section || sectionsDe(u).includes(section)), [ues, section]);

  useEffect(() => { appel(`/ues?annee=${encodeURIComponent(annee)}`).then(j => setUes(j.ues)).catch(e => setErreur(e.message)); }, [annee]);
  // PLUS DE R / IR DANS LA GRILLE (3.5.318) : aucun jalon n'est demandé.
  const charger = (u = ue) => u && appel(`/ue/${u}?annee=${encodeURIComponent(annee)}&jalons=0`).then(j => { setD(j); setErreur(null); }).catch(e => setErreur(e.message));
  useEffect(() => { setD(null); setMenu(null); charger(ue); }, [ue]);   // eslint-disable-line react-hooks/exhaustive-deps

  const pj = d?.par_jour;
  const perDP = d?.periodes || null;   // { ue, cours: { code: périodes } } du dossier pédagogique
  const dp = v => (v ? `${nb(v)} p. au DP` : 'périodes du DP inconnues');
  // LE 1ER ET LE 5E DIXIÈME (méthode de la vérificatrice : 1/10 et 5/10 entre la première et la dernière séance de l'UE,
  // la séance la plus proche) : la colonne qui porte cette séance est marquée.
  const jalonsCol = useMemo(() => {
    const m = {};
    if (!pj || !d?.jalons) return m;
    for (const [k, date] of Object.entries(d.jalons)) {
      if (!date) continue;
      let i = pj.jours.findIndex(j => j.creneaux.some(c => c.date === date));
      if (i < 0) { let best = Infinity; pj.jours.forEach((j, ji) => { const e = Math.abs(new Date(j.date) - new Date(date)); if (e < best) { best = e; i = ji; } }); }
      if (i >= 0) m[i] = [...(m[i] || []), { k: Number(k), date, nom: Number(k) === 10 ? '1/10' : `${Number(k) / 10}/10` }];
    }
    return m;
  }, [pj, d]);
  const lignes = useMemo(() => (pj?.lignes || []).filter(l => !filtre || `${l.etudiant.nom} ${l.etudiant.prenom} ${l.etudiant.id_ecampus || ''}`.toLowerCase().includes(filtre.toLowerCase())), [pj, filtre]);
  const enDefaut = useMemo(() => (pj?.lignes || []).filter(l => l.en_defaut.length).length, [pj]);
  const interne = lecture === 'interne';

  // Une seule porte d'écriture : la séance elle-même (une SPLIT s'écrit sur sa première séance).
  async function poser(etudiantId, seanceId, choix, mot = null) {
    const statut = (choix === 'retard' || choix === 'distance') ? 'present' : choix || null;
    if (statut === 'justifie' && !mot) return;
    try {
      await appel(`/ue/${ue}/presences`, { method: 'PUT', body: JSON.stringify({ annee,
        lignes: [{ seance_id: seanceId, etudiant_id: etudiantId, statut, motif: mot, retard: choix === 'retard', distance: choix === 'distance' }] }) });
      setChoixSeance(null);
      await charger();
    } catch (e) { setErreur(e.message); }
  }

  // LE REGISTRE : la même pièce qu'Éditions → Listes et rapports → Grille de présence (la grille, signatures, motifs).
  async function imprimer() {
    try {
      const r = await fetch('/api/rapports/grille-presences/document', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ annee, portee: { niveau: 'ue', ue_num: Number(ue) } }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Le registre ne s’est pas composé.');
      ouvrirApercu({ html: j.html, titre: j.titre, sousTitre: `UE ${ue}`, nomFichier: j.nom, orientation: 'paysage' });
    } catch (e) { setErreur(e.message); }
  }

  // L'EXPORT suit la lecture choisie : les nombres, ou en plus le compte par activité.
  async function exporter() {
    const XLSX = await import('xlsx');
    const tete = ['Étudiant', 'Matricule', ...pj.jours.map(j => `${fr(j.date)}${j.date_fin !== j.date ? `–${fr(j.date_fin)}` : ` ${j.heure_debut}`} · ${j.combinaison}`), 'Total UE (suivies/dues, heures)', 'Total UE (suivies/dues, périodes)', 'Périodes au DP (UE)', 'Total UE %', 'Justifiées (h)', 'Justifiées (p.)',
      ...(interne ? [...pj.activites.flatMap(a => [`${a.code} (suivies/dues, heures)`, `${a.code} (suivies/dues, périodes)`, `${a.code} (au DP, p.)`]), 'Activité en défaut'] : [])];
    const rangs = (pj.lignes || []).map(l => [`${String(l.etudiant.nom || '').toUpperCase()} ${l.etudiant.prenom || ''}`, l.etudiant.id_ecampus || '',
      ...l.cases.map(c => (!c.concerne && !c.detail.length ? '—' : codeMoment(c))),
      l.total.du ? `${hh(l.total.present)}/${hh(l.total.du)}` : '—', l.total.du ? `${pp(l.total.present)}/${pp(l.total.du)}` : '—', perDP?.ue || '',
      l.total.du ? Math.round((l.total.taux || 0) * 1000) / 10 : '', l.total.justifie ? hh(l.total.justifie) : '', l.total.justifie ? pp(l.total.justifie) : '',
      ...(interne ? [...pj.activites.flatMap(a => { const x = l.activites[a.code]; return x?.du ? [`${hh(x.present)}/${hh(x.du)}`, `${pp(x.present)}/${pp(x.du)}`, perDP?.cours?.[a.code] || ''] : ['—', '—', perDP?.cours?.[a.code] || '']; }), l.en_defaut.join(', ')] : [])]);
    const ws = XLSX.utils.aoa_to_sheet([[`UE ${d.ue_num} — ${interne ? 'Présence – assiduité réelle' : 'Présence – vérification'} — ${d.annee}`], [], tete, ...rangs]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, interne ? 'Assiduité réelle' : 'Vérification');
    XLSX.writeFile(wb, `Presences_UE${d.ue_num}_${interne ? 'assiduite' : 'verification'}_${d.annee}.xlsx`);
  }
  // LES GESTES RAPIDES : une séance « tous présents », ou toute l'UE jusqu'à une date — les cases vides seules.
  const [jusquau, setJusquau] = useState(new Date().toISOString().slice(0, 10));
  /* UN GESTE QUI CALCULE LE DIT : le compte des cases vides
     peut prendre de longues secondes (toutes les UE d'une section ou de l'école). Pendant ce temps, les boutons se grisent
     et une ligne dit ce que Lucie fait ; une réponse vide ou une erreur se dit aussi. */
  const [occupe, setOccupe] = useState(null);
  async function remplir(portee, libelle) {
    if (occupe) return;
    setOccupe(`Lucie compte les cases vides ${libelle}…`); setErreur(null);
    try {
      const sim = await appel(`/ue/${ue}/remplir`, { method: 'POST', body: JSON.stringify({ annee, ...portee, simuler: true }) });
      if (!sim.cases) {
        await informer(`Rien à remplir ${libelle} : toutes les cases sont déjà encodées.${sim.sous_groupes ? `\n${sim.sous_groupes} séance(s) en sous-groupes restent à encoder case par case.` : ''}`);
        return;
      }
      const ok = await demander({ message: `Marquer « présent » ${sim.cases} case(s) vide(s) sur ${sim.seances} séance(s) ${libelle} ?\n\n`
        + 'Les cases déjà encodées, les dispenses et les séances d’avant l’inscription ne sont pas touchées. '
        + 'Vous marquerez ensuite les absents un par un.'
        + (sim.sous_groupes ? `\n\n${sim.sous_groupes} séance(s) en sous-groupes ne sont pas remplies : elles s’encodent case par case.` : ''),
        confirmer: `Marquer ${sim.cases} présence(s)` });
      if (!ok) return;
      setOccupe(`Lucie marque ${sim.cases} présence(s)…`);
      const j = await appel(`/ue/${ue}/remplir`, { method: 'POST', body: JSON.stringify({ annee, ...portee }) });
      await charger();
      await informer(`${j?.ecrites ?? sim.cases} présence(s) marquée(s) ${libelle}.`);
    } catch (e) { setErreur(e.message || 'Le serveur n’a pas répondu.'); } finally { setOccupe(null); }
  }
  /* TOUT LE MONDE PRÉSENT :
     toutes les UE de la section choisie, ou de l'école ; même règle que « Remplir » ; simulation d'abord. */
  async function remplirTout() {
    const portee = section ? `de la section ${section}` : 'de toute l’école';
    if (occupe) return;
    setOccupe(`Lucie compte les cases vides dans toutes les UE ${portee} — cela peut prendre une minute…`); setErreur(null);
    try {
      const sim = await appel('/remplir-tout', { method: 'POST', body: JSON.stringify({ annee, section: section || null, jusquau, simuler: true }) });
      const main = sim.a_la_main?.length ? `\n\nÀ encoder à la main (plusieurs organisations) : ${sim.a_la_main.map(u => `UE ${u.ue_num}`).join(', ')}.` : '';
      const sg = sim.sous_groupes ? `\n${sim.sous_groupes} séance(s) en sous-groupes sans répartition des étudiants restent vides.` : '';
      if (!sim.cases) { await informer(`Rien à remplir dans les UE ${portee} jusqu’au ${frl(jusquau)} : toutes les cases sont encodées.${sg}${main}`); return; }
      const ok = await demander({ titre: 'Tout le monde présent',
        message: `Marquer « présent » ${sim.cases} case(s) vide(s) dans ${sim.ues} UE ${portee}, jusqu’au ${frl(jusquau)} ?\n\n`
          + 'Les cases déjà encodées (absent, justifié), les dispenses, les séances d’un autre groupe et celles d’avant l’inscription ne sont pas touchées.'
          + sg + main,
        confirmer: `Marquer ${sim.cases} présence(s)` });
      if (!ok) return;
      setOccupe(`Lucie marque ${sim.cases} présence(s) dans ${sim.ues} UE…`);
      const j = await appel('/remplir-tout', { method: 'POST', body: JSON.stringify({ annee, section: section || null, jusquau }) });
      await informer(`${j.ecrites} présence(s) marquée(s) dans ${j.ues} UE.`);
      if (ue) await charger();
    } catch (e) { setErreur(e.message || 'Le serveur n’a pas répondu.'); } finally { setOccupe(null); }
  }
  return (
    <div className="space-y-2">
      {/* UNE BARRE, UNE LIGNE : « toutes les UE » passe dans « Plus », la légende dans « ? ». */}
      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto">
        <select className="controle border border-slate-300 rounded-champ bg-white" value={section} aria-label="Section"
          onChange={e => { setSection(e.target.value); if (e.target.value && ue && !(ues || []).some(u => u.ue_num === ue && sectionsDe(u).includes(e.target.value))) setUe(null); }}>
          <option value="">Toutes les sections</option>
          {sections.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="controle border border-slate-300 rounded-champ bg-white min-w-[22rem]" value={ue || ''} onChange={e => setUe(e.target.value ? Number(e.target.value) : null)}>
          <option value="">— Choisir une unité —</option>
          {uesVues.map(u => <option key={u.ue_num} value={u.ue_num}>UE {u.ue_num}{u.ue_nom ? ` — ${u.ue_nom}` : ''}{u.sections ? ` (${u.sections})` : ''} · {u.inscrits} inscrits · {u.seances} séances</option>)}
        </select>
        {d && (
          <div className="relative">
            <IconSearch size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={filtre} onChange={e => setFiltre(e.target.value)} placeholder="Nom ou matricule"
              className="controle controle-icone border border-slate-300 rounded-champ bg-white w-56" />
          </div>)}
        <span className="inline-flex items-center gap-1.5">
          <span className="text-second text-slate-600 whitespace-nowrap" title="Les cases vides des séances tenues jusqu’à cette date passent en « présent »">Présents jusqu’au</span>
          <input type="date" className="controle border border-slate-300 rounded-champ bg-white" value={jusquau} max={new Date().toISOString().slice(0, 10)}
            onChange={e => setJusquau(e.target.value)} />
          {d && d.seances.length > 0 && <button type="button" className="bouton" disabled={!!occupe} onClick={() => remplir({ jusquau }, `jusqu’au ${frl(jusquau)}`)}>Remplir l’UE</button>}
        </span>
        {d && d.seances.length > 0 && (
          <BulleAide titre="La légende des cases">
            P présent · P* en retard · P+ en mobilité (Erasmus), compté présent · M à distance · A absent · CM certificat médical de l’étudiant · J autre absence justifiée · NC
            non concerné · D dispense partielle · NE non encodé · case vide : séance d’avant l’inscription de l’étudiant (rien n’est
            dû) · CH codiplômation (Orthoptie, TIM) : réputé assidu, prise de présences non obligatoire. Chaque changement s’écrit
            au journal des présences, à votre nom.
          </BulleAide>)}
        <span className="ml-auto"><MenuPoints libelle="Plus" items={[
          { label: `${section ? `Toutes les UE ${section}` : 'Toutes les UE de l’école'} : présents jusqu’au ${frl(jusquau)}`,
            onClick: remplirTout, disabled: !!occupe },
        ]} /></span>
      </div>
      {occupe && <Encadre etat="neutre">{occupe}</Encadre>}
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {!ue && <p className="text-sm text-slate-500">Choisissez une unité.</p>}
      {ue && !d && !erreur && <p className="text-sm text-slate-400">Chargement…</p>}
      {d && !d.seances.length && <Encadre etat="neutre">Cette unité n’a pas de séance à l’horaire.</Encadre>}
      {/* LES DATES DE L'UE SUIVENT L'HORAIRE PUBLIÉ. Les « NE » d'avant l'ouverture viennent souvent de là. */}
      {d && (d.dates_horaire || []).map(l => (
        <Encadre key={l.id} etat="surveiller" titre={`Les dates de l’UE ${l.ue_num}${l.nb_orgs > 1 ? ` (org ${l.num_organisation})` : ''} ne suivent pas l’horaire publié`}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex-1 min-w-0">
              Dates de l’UE : <b>{frl(l.date_debut)} → {frl(l.date_fin)}</b> · horaire : <b>{frl(l.premiere)} → {frl(l.derniere)}</b>
              {l.hors > 0 && <> · {l.hors} séance(s) hors des dates</>}.
              {!l.alignable && ' L’UE a plusieurs organisations : l’alignement se fait dans Organisation → Dates des UE → Comparer à l’horaire réel.'}
            </span>
            {l.alignable && (
              <button type="button" className="bouton bouton-fort" onClick={async () => {
                if (!(await demander({ titre: 'Aligner les dates de l’UE sur l’horaire',
                  message: `UE ${l.ue_num} : ouverture ${frl(l.date_debut)} → ${frl(l.premiere)}, fermeture ${frl(l.date_fin)} → ${frl(l.derniere)}.\n\nLe premier dixième et l’échéancier suivront. Continuer ?` }))) return;
                try {
                  const r = await fetch('/api/annuel/dates-ue', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeaders() },
                    body: JSON.stringify({ lignes: [{ id: l.id, date_debut: l.premiere, date_fin: l.derniere }] }) });
                  const j = await r.json().catch(() => ({}));
                  if (!r.ok) throw new Error(j.error || 'Enregistrement refusé.');
                  if (!j.en_attente) await fetch('/api/annuel/echeancier/instancier', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ annee }) });
                  await informer({ message: j.en_attente ? (j.message || 'Demande transmise pour validation.') : 'Dates de l’UE alignées sur l’horaire.' });
                  charger();
                } catch (e) { informer({ message: e.message }); }
              }}>Aligner sur l’horaire</button>)}
          </div>
        </Encadre>))}
      {pj && pj.jours.length > 0 && (
        <div className="flex flex-nowrap items-center gap-3">
          <div className="segments" role="group" aria-label="Lecture des présences">
            {[['verification', 'Présence – vérification'], ['interne', 'Présence – assiduité réelle']].map(([k, t]) => (
              <button key={k} type="button" onClick={() => choisirLecture(k)}
                className={lecture === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{t}</button>))}
          </div>
          <span className="text-second text-slate-500 min-w-0 truncate">
            {interne
              ? `Par activité : une activité est « en défaut » au-delà de ${Math.round(pj.seuil * 100)} % d’absences injustifiées.`
              : `Heures et périodes suivies (présences) sur les dues à ce jour, toutes activités ; les absences justifiées à part.${perDP?.ue ? ` L’UE compte ${nb(perDP.ue)} périodes au dossier pédagogique.` : ''}`}
          </span>
          <button type="button" className="bouton ml-auto" onClick={imprimer} title="Le registre de l’UE : cette grille en PDF, signatures et motifs compris">Imprimer</button>
          <button type="button" className="bouton" onClick={() => exporter()}>Excel</button>
        </div>)}
      {pj && interne && enDefaut > 0 && (
        <Encadre etat="corriger" titre={`${enDefaut} étudiant(s) en défaut sur une activité`}>
          En ordre ou non sur l’UE, ils dépassent {Math.round(pj.seuil * 100)} % d’absences injustifiées dans au moins une activité. Les décisions
          qui les touchent (alerte, avis de délibération) s’appuient sur cette lecture.
        </Encadre>)}
      {pj && pj.jours.length > 0 && (
        <div className="carte overflow-auto max-h-[62vh]">
          <table className="tableau-quadrille grille-cases text-[11px] leading-tight border-collapse" data-numeros="non">
            <thead className="sticky top-0 z-20">
              <tr className="tab-entete">
                <th className="px-1.5 py-1 text-left sticky left-0 z-30 bg-inherit min-w-[150px]">Étudiant</th>
                {pj.jours.map((j, ji) => (
                  <th key={j.cle} className={`p-0 align-bottom font-normal normal-case tracking-normal ${j.annule ? 'opacity-40' : ''} ${jalonsCol[ji] ? 'jalon' : ''}`} style={{ width: CASE, minWidth: CASE, maxWidth: CASE }}
                    title={j.creneaux.map(c => `${frl(c.date)} ${String(c.heure_debut || '').slice(0, 5)} ${c.cours_code}${c.cours ? ` ${c.cours}` : ''}${c.groupe ? ` · gr. ${c.groupe}` : ''}${c.profs.length ? ` · ${c.profs.join(', ')}` : ''}${c.double ? ' · SPLIT, comptée une fois' : ''}${c.annule ? ' · annulée' : ''}`).join('\n')}>
                    {jalonsCol[ji] && jalonsCol[ji].map(x => (
                      <div key={x.k} className="text-[9px] font-bold text-center text-white leading-4" style={{ background: 'var(--c-epreuve)' }}
                        title={`${x.k === 10 ? 'Premier' : 'Cinquième'} dixième de l’UE : séance du ${frl(x.date)} (1/10 et 5/10 entre la première et la dernière séance, la séance la plus proche)`}>{x.nom}</div>))}
                    <div className="mx-auto py-1 whitespace-nowrap overflow-hidden text-ellipsis text-left leading-none text-[10px]"
                      style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', maxHeight: '7rem' }}>
                      <b className="text-slate-800">{fr(j.date)}</b> <span className="text-slate-600">{j.annule ? 'annulée' : j.cours_code}</span>
                    </div>
                    {!j.annule && j.tenu && (
                      <button type="button" className="block w-full h-5 border-t border-slate-200 text-[9px] font-bold text-iip-blue hover:bg-slate-100" disabled={!!occupe}
                        title="Tous P : les cases vides de cette séance en « présent »" onClick={() => remplir({ seances: j.creneaux.filter(c => c.tenu).flatMap(c => c.seances) }, `en ${j.combinaison} (séances tenues)`)}>P</button>)}
                  </th>))}
                <th className="sep px-1.5 py-1 text-right whitespace-nowrap" title={`Heures et périodes suivies (présences) sur les dues à ce jour, toutes activités : le chiffre de vérification. Une période = 50 minutes. ${dp(perDP?.ue)}`}>
                  Total UE{perDP?.ue ? <div className="font-normal normal-case tracking-normal text-slate-500">{nb(perDP.ue)} p. au DP</div> : null}
                  {perDP?.ue && pj.horaire_minutes != null && (() => {
                    const hp0 = Math.round(pj.horaire_minutes / 50 * 10) / 10, manque = Math.round((perDP.ue - hp0) * 10) / 10;
                    return <div className="font-normal normal-case tracking-normal" style={manque >= 1 ? { color: 'var(--c-attente)', fontWeight: 600 } : { color: 'rgb(var(--gris-500))' }}
                      title="Ce que l’horaire donne à un étudiant sur l’année (séances passées et à venir), face aux périodes étudiant du dossier — l’autonomie comprise, elle doit être donnée aussi.">
                      horaire {nb(hp0)} p.{manque >= 1 ? ` · ${nb(manque)} à placer` : ''}</div>;
                  })()}</th>
                <th className="px-1.5 py-1 text-right" title="Absences justifiées (heures · périodes), comptées à part">J</th>
                {interne && pj.activites.map((a, ai) => (
                  <th key={a.code} className={`${ai === 0 ? 'sep ' : ''}px-1.5 py-1 text-right whitespace-nowrap normal-case tracking-normal`} title={a.nom}>
                    <div className="font-semibold text-slate-800">{a.code}</div><div className="font-normal max-w-[7rem] truncate">{a.nom}</div>
                    {perDP?.cours?.[a.code] ? <div className="font-normal text-slate-500">{nb(perDP.cours[a.code])} p. au DP</div> : null}</th>))}
              </tr>
            </thead>
            <tbody>
              {lignes.map(l => (
                <tr key={l.etudiant.id} className="border-t border-slate-100 bg-white">
                  <td className="px-1.5 py-0 sticky left-0 bg-white z-10 whitespace-nowrap" style={{ height: CASE }}>
                    <b>{String(l.etudiant.nom || '').toUpperCase()}</b> {l.etudiant.prenom}
                    {l.ch && <b className="ml-1" title="Programme menant à une codiplômation : réputé assidu, prise de présences non obligatoire (circulaire 9764)">CH</b>}
                    {interne && l.en_defaut.length > 0 && <span className="ml-1 px-1.5 rounded-champ text-[10px] font-bold text-white" style={{ background: 'var(--c-refuse)' }}
                      title={`Activité en défaut : ${l.en_defaut.join(', ')}`}>en défaut</span>}
                    {l.etudiant.id_ecampus && <span className="ml-1.5 text-xs text-slate-400">{l.etudiant.id_ecampus}</span>}
                    {/* L'ABANDON (circulaire 9764) : sa date, au registre. */}
                    <button type="button" className={`ml-1.5 align-middle text-xs ${l.sortie_le ? 'underline text-slate-600' : 'text-slate-300 hover:text-slate-600'}`}
                      title={l.sortie_le ? 'Abandon : modifier ou retirer' : 'Encoder un abandon'} onClick={async () => {
                      const v = await saisir({ titre: `Abandon — ${String(l.etudiant.nom || '').toUpperCase()} ${l.etudiant.prenom || ''}`, message: 'Date de l’abandon (aaaa-mm-jj). Vide : l’étudiant n’est plus en abandon.', valeur: l.sortie_le || new Date().toLocaleDateString('sv-SE'), confirmer: 'Enregistrer' });
                      if (v == null) return;
                      const r = await fetch(`/api/presences-ue/ue/${ue}/abandon`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ annee, etudiant_id: l.etudiant.id, date: v || null }) });
                      if (r.ok) charger();
                    }}>{l.sortie_le ? `abandon le ${frl(l.sortie_le)}` : <IconDoorExit size={14} />}</button>
                  </td>
                  {pj.jours.map((j, ji) => {
                    const c = l.cases[ji];
                    const ouvrir = e => { const r = e.currentTarget.getBoundingClientRect(); setChoixSeance(null); setMotif(''); setMenu({ etudiant: l.etudiant.id, jour: ji, x: r.left, y: r.bottom }); };
                    const jal = jalonsCol[ji] ? 'jalon' : '';
                    if (!c.concerne && !c.detail.length) return <td key={j.cle} className={`p-0 ${jal}`} style={{ width: CASE, height: CASE, background: 'rgb(var(--gris-100))' }} title="Cette séance ne concerne pas son groupe : ce n’est pas une absence" />;
                    const st = foiDe(c)?.statut;
                    const cm = codeMoment(c);
                    return (
                      <td key={j.cle} className={`p-0 text-center ${jal}`} style={{ width: CASE, height: CASE, ...(cm === 'P+' ? FOND_MOBILITE : FOND[st] || {}) }}>
                        <button type="button" onClick={ouvrir} className="w-full h-full text-[10px] font-semibold hover:opacity-80"
                          title={`${c.detail.map(x => `${x.cours_code}${x.groupe ? ` gr. ${x.groupe}` : ''}${x.profs.length ? ` · ${x.profs.join(', ')}` : ''}`).join('\n')}\nCliquer pour le détail`}>
                          {cm === 'P+' ? <CodeMobilite /> : cm}
                        </button>
                      </td>);
                  })}
                  <td className="sep px-1.5 text-right tabular-nums whitespace-nowrap" title={l.total.du ? `${nb(Math.round((l.total.taux || 0) * 1000) / 10)} % de présence sur ce qui est dû à ce jour · ${hp(l.total.present, l.total.du)}${perDP?.ue ? ` · ${nb(perDP.ue)} périodes au DP` : ''}` : ''}>
                    {l.total.du ? <>{hh(l.total.present)}/{hh(l.total.du)} h <span className="text-slate-500">· {pp(l.total.present)}/{pp(l.total.du)} p. · {pct(l.total.taux)}</span></> : '—'}
                  </td>
                  <td className="px-1.5 text-right tabular-nums text-slate-500">{l.total.justifie ? `${hh(l.total.justifie)} h · ${pp(l.total.justifie)} p.` : ''}</td>
                  {interne && pj.activites.map((a, ai) => {
                    const x = l.activites[a.code];
                    return (
                      <td key={a.code} className={`${ai === 0 ? 'sep ' : ''}px-1.5 text-right tabular-nums whitespace-nowrap`}
                        style={x?.en_defaut ? { color: 'var(--c-refuse)', fontWeight: 600 } : undefined}
                        title={x?.du ? `${a.code} ${a.nom} : ${hh(x.present)} h suivies sur ${hh(x.du)} h (${pp(x.present)} sur ${pp(x.du)} périodes${perDP?.cours?.[a.code] ? ` ; ${nb(perDP.cours[a.code])} au DP` : ''}) · absences injustifiées ${pct(x.taux_injustifie)}${x.en_defaut ? ' — en défaut' : ''}` : 'Rien de dû dans cette activité'}>
                        {x?.du ? <>{hh(x.present)}/{hh(x.du)} h <span className="text-slate-500">· {pp(x.present)}/{pp(x.du)} p.</span>{x.en_defaut ? ' !' : ''}</> : '—'}
                      </td>);
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {menu && (() => {
        const l = pj.lignes.find(x => x.etudiant.id === menu.etudiant); const j = pj.jours[menu.jour]; const c = l?.cases[menu.jour];
        if (!l || !c) return null;
        return (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} />
            <div className="fixed z-50 rounded-carte border border-slate-200 shadow-flottant p-3 space-y-2" style={{ background: '#fff', left: Math.min(menu.x, window.innerWidth - 400), top: Math.min(menu.y + 4, window.innerHeight - 320), width: 390 }}>
              <div className="font-semibold">{String(l.etudiant.nom || '').toUpperCase()} {l.etudiant.prenom} · {j.combinaison}</div>
              <div className="text-second text-slate-500">{c.du ? `${hh(c.present)} h suivies sur ${hh(c.du)} h dues cette séance (${pp(c.present)} sur ${pp(c.du)} périodes).` : c.prevu ? `${hh(c.prevu)} h prévues (${pp(c.prevu)} périodes).` : 'Rien de dû pour cette séance.'}</div>
              {c.detail.map(x => (
                <div key={x.seance_id} className="border-t border-slate-100 pt-1.5">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 min-w-0">
                      <b>{x.cours_code}</b>{x.cours ? ` ${x.cours}` : ''}{x.groupe ? ` · gr. ${x.groupe}` : ''}
                      <span className="block text-xs text-slate-500">{frl(x.date)} à {String(x.heure_debut || '').slice(0, 5)} · {hh(x.minutes)} h ({pp(x.minutes)} p.){x.profs.length ? ` · ${x.profs.join(', ')}` : ''}{x.seances.length > 1 ? ` · SPLIT (${x.seances.length} séances), comptée une fois` : ''}</span>
                    </span>
                    <span className="font-semibold" style={{ color: TEINTE[x.statut] || 'rgb(var(--gris-500))' }}>{LIBELLE[x.statut] || (x.tenu ? '' : 'à venir')}</span>
                    {x.tenu && x.statut !== 'dispense' && <button type="button" className="bouton h-7 px-2" onClick={() => { setMotif(''); setChoixSeance(choixSeance === x.seance_id ? null : x.seance_id); }}>Changer</button>}
                  </div>
                  {x.seances.length > 1 && <div className="text-xs text-slate-500">{x.seances.map(s0 => CODE(s0.case) || '·').join(' / ')} (une séance par enseignant)</div>}
                  {choixSeance === x.seance_id && (
                    <div className="mt-1.5 space-y-1.5">
                      <div className="flex gap-1">
                        {CHOIX.filter(([k]) => k !== 'justifie').map(([k, t0, t]) => (
                          <button key={k || 'x'} type="button" title={t} onClick={() => poser(l.etudiant.id, x.seance_id, k)}
                            className="h-8 flex-1 rounded-champ border text-second font-semibold"
                            style={{ borderColor: 'rgb(var(--gris-300))', color: TEINTE[(k === 'retard' || k === 'distance') ? 'present' : k] || 'var(--c-texte)' }}>{t0}</button>))}
                      </div>
                      <div className="flex gap-1 items-center">
                        <select className="controle h-8 flex-1 min-w-0 border border-slate-300 rounded-champ text-second" value={motif} onChange={e => setMotif(e.target.value)}>
                          <option value="">J — motif de la justification…</option>
                          {Object.entries(d.motifs || {}).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                        </select>
                        <button type="button" className="bouton h-8" disabled={!motif} onClick={() => poser(l.etudiant.id, x.seance_id, 'justifie', motif)}>J</button>
                      </div>
                    </div>)}
                </div>))}
            </div>
          </>);
      })()}
    </div>
  );
}
