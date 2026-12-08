// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, authHeaders, getAnnee } from '../lib/api.js';
import { choisir, demander, informer, saisir } from '../lib/dialogue.jsx';
import { passeRole } from '../lib/droits.js';
import { teinteCours, styleTuileCours } from '../lib/teinteCours.js';
import { groupesPour } from '../lib/groupes.js';
import { IconeLaboratoire } from '../components/IconeLaboratoire.jsx';
import { MenuPoints, BulleAide } from '../components/ui.jsx';
import { FriseEtapes } from '../components/graphiques.jsx';
import EvaluationCours from '../components/EvaluationCours.jsx';
import { menuContextuel } from '../lib/menuContextuel.jsx';
import { IconSitemap, IconHierarchy2, IconCalendarTime, IconCalendarCheck, IconPuzzle, IconCalendarWeek, IconTimeline, IconTrash, IconHistory, IconUserCheck, IconCalendarCog, IconWand, IconEye, IconArrowLeft, IconArrowRight, IconTool, IconChevronDown, IconChevronLeft, IconChevronRight, IconGlass, IconX } from '@tabler/icons-react';

/* LE LABORATOIRE SE FAIT PAR ÉTAPES. L'ordre est celui du travail : ce qu'on organise
   (le schéma), quand (le temps), en combien de groupes, dans quelles plages, avec quels enseignants, puis la
   semaine se calcule et se verse ; l'horaire se regarde à la fin. Chaque étape dit ce qu'on y fait. */
export const ETAPES_LABO = [
  { k: 'schema', titre: 'Le schéma', Icone: IconHierarchy2,
    dit: 'Quelles UE s’organisent cette année, dans quel bloc et quel quadrimestre, et ce qui dépend de quoi.' },
  { k: 'temps', titre: 'Le temps', Icone: IconTimeline,
    dit: 'Quand chaque UE se donne : ses dates dans l’année (« Organisation de base » les propose), ses activités dans l’année, sa structure.' },
  { k: 'groupes', titre: 'Les groupes', Icone: IconPuzzle,
    dit: 'En combien de groupes chaque cours se donne, bloc par bloc, et quels étudiants y vont.' },
  { k: 'planning', titre: 'Le planning', Icone: IconCalendarCog,
    dit: 'Les blocs de cours de l’école sur la semaine, et ce qu’on évite ou interdit (section, bloc, local, UE).' },
  { k: 'disponibilites', titre: 'Les disponibilités', Icone: IconUserCheck,
    dit: 'Quand chaque enseignant peut donner cours — commun à toutes ses sections.' },
  { k: 'semaine', titre: 'La semaine', Icone: IconCalendarTime,
    dit: 'Lucie calcule la semaine type à partir de tout ce qui précède ; on l’adopte, on la retouche, puis on la verse dans l’horaire.' },
  { k: 'horaire', titre: 'L’horaire', Icone: IconCalendarCheck,
    dit: 'Le résultat : l’horaire tel que le voient les classes, les professeurs et les locaux.' },
];
const GroupesCommuns = lazy(() => import('./GroupesCommuns.jsx'));
const DisponibilitesSection = lazy(() => import('./DisponibilitesSection.jsx'));
const PlanningEcole = lazy(() => import('./PlanningEcole.jsx'));
const CohortesBloc = lazy(() => import('../components/CohortesBloc.jsx'));
const SimulationAnnee = lazy(() => import('./GroupesCommuns.jsx').then(m => ({ default: m.SimulationAnnee })));

/**
 * LE LABORATOIRE TEMPOREL DE LUCIE.
 *
 * Trois niveaux, une seule source — la grille d'organisation (`/api/grille`) :
 *   · L'ANNÉE : chaque UE est une tuile posée sur ses semaines ; on la glisse
 *     pour la déplacer, on tire ses bords pour l'allonger. Ses dates sont celles
 *     de Dates des UE (organisation_ue) : rien n'est doublé.
 *   · LES COUCHES : la tuile s'ouvre sur ses cours et leurs activités.
 *   · UNE UE : le VERRE. Chaque cours y occupe la hauteur de ses périodes du
 *     dossier ; on le remplit d'activités par glisser-déposer, une activité en
 *     groupes se coupe en autant de blocs. Ce qui manque se hachure.
 * Les UE qui ont lieu en même temps se rangent l'une sous l'autre.
 *
 * Dans la grille, les périodes d'une activité sont celles de l'ENSEIGNANT, tous
 * groupes confondus ; le verre montre ce que vit l'ÉTUDIANT : periodes / groupes.
 */

const NOMS_MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const parEtudiant = a => (Number(a.periodes) || 0) / Math.max(1, Number(a.groupes) || 1);
/* HORS DU DOSSIER : une activité d'un type marqué « hors du dossier » (réglage par type,
   Référentiels → Activités ; International — ME d'office) reste dans la charge du professeur, mais ne remplit pas le cours et ne puise
   pas dans l'autonomie de l'UE. Elle se montre à part, sous le verre. */
const estHors = a => a?.activite_role === 'hors';
// DANS LA CONCEPTION EN ÉTAPES, L'ÉVALUATION EST TOUJOURS EN BAS DU COURS (la première couche du verre) : agrandir par le haut agrandit l'enseignement.
const estEvalM = a => a?.nature === 'evaluation' || a?.activite_role === 'evaluation';
const evalEnHaut = acts => [...acts.filter(estEvalM), ...acts.filter(a => !estEvalM(a))];
const sommeEtudiant = c => (c.activites || []).reduce((t, a) => t + (estHors(a) ? 0 : parEtudiant(a)), 0);
const arrondi = n => Math.round(n * 10) / 10;
const lettre = i => String.fromCharCode(65 + (i % 26));
const estGroupes = lib => /\bTP\b|travaux pratiques|labo|séminaire|seminaire/i.test(lib || '');

/* UN SEUL TRAIN DE CINQ ÉTAPES.
   Le schéma et l'horaire ont leur écran unique (Organisation → Schéma de capitalisation, → L'horaire des cours) : le labo y
   renvoie par un lien (« Plus »), il ne les redessine plus. Les étapes ne sont plus dans le rail. */
const TRAIN_LABO = ETAPES_LABO.filter(e => e.k !== 'schema' && e.k !== 'horaire');
const versEcran = onglet => { window.location.href = `/organisation?onglet=${onglet}`; };
export default function LaboratoireTemporel() {
  const [annee] = useState(getAnnee());
  const peutEcrire = passeRole(['admin', 'editeur', 'coordination']);
  const [sections, setSections] = useState([]);
  const [section, setSection] = useState(() => { try { return localStorage.getItem('lucie.labo.section') || ''; } catch { return ''; } });
  // Les cohortes de la section : chaque organisation en sert une.
  const [listeCohortes, setListeCohortes] = useState([]);
  useEffect(() => {
    if (!section) return;
    fetch(`/api/capitalisation/cohortes?section=${encodeURIComponent(section)}`, { headers: authHeaders() })
      .then(r => r.json()).then(l => setListeCohortes(Array.isArray(l) ? l : [])).catch(() => setListeCohortes([]));
  }, [section]);
  const [bloc, setBloc] = useState('');
  const [data, setData] = useState(null);
  const [types, setTypes] = useState([]);
  const [erreur, setErreur] = useState(null);
  const [zoom, setZoom] = useState('annee');
  const [outils, setOutils] = useState(false);   // le menu « Outils » de la barre
  /* UN SEUL LABORATOIRE :
     quatre faces sur la même section et le même bloc — le temps (l'année, les
     couches, le verre), les groupes (briques, plan des groupes), la semaine
     (simulation, plan enregistré) et le schéma de capitalisation. */
  /* LES FACES SONT DANS LE RAIL,
     comme les étapes de l'unité : un clic sur l'une d'elles depuis un autre écran
     est noté par l'axe (`lucie.outil`) et ouvre la bonne face. */
  const [face, setFace] = useState(() => {
    try {
      const o = sessionStorage.getItem('lucie.outil');
      if (o?.startsWith('labo-')) { sessionStorage.removeItem('lucie.outil'); const f = o.slice(5); if (TRAIN_LABO.some(e => e.k === f)) return f; }
      const q = new URLSearchParams(window.location.search); const f = q.get('face') || (q.get('onglet') === 'groupes-communs' ? 'groupes' : 'temps');
      return TRAIN_LABO.some(e => e.k === f) ? f : 'temps';
    } catch { return 'temps'; }
  });
  const [choix, setChoix] = useState(null);           // n° de l'UE choisie
  const [glisse, setGlisse] = useState(null);         // { ue, de, a } pendant un geste
  const [rev, setRev] = useState(0);                  // chaque relecture renouvelle le verre ouvert
  /* LES VERRES CÔTE À CÔTE. */
  const [rangee, setRangee] = useState([]);           // n° d'UE, dans l'ordre choisi
  const [debutRangee, setDebutRangee] = useState(0);
  const [cohortes, setCohortes] = useState(false);

  /* REMPLIR LES VERRES DEPUIS LES ATTRIBUTIONS : le
     travail dans l'autre sens — ce qui est déjà attribué remplit les verres.
     Compte rendu d'abord ; un cours déjà découpé n'est remplacé que sur demande. */
  /* LE GRAND NETTOYAGE : sauvegarder, vider, puis
     proposer de réimporter depuis les attributions. Une sauvegarde se restaure. */
  async function grandNettoyage() {
    const corps = { annee_scolaire: annee, section };
    const r0 = await fetch('/api/grille/nettoyer', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...corps, simulation: true }) });
    const a = await r0.json().catch(() => ({}));
    if (!r0.ok) { setErreur(a.error || `Erreur ${r0.status}`); return; }
    const k = a.compte || {};
    const v = await choisir({ titre: `Grand nettoyage du laboratoire — ${section}`, ton: 'alerte',
      message: `Tout le laboratoire de la section ${section} est d’abord SAUVEGARDÉ, puis vidé : ${k.verres} structure(s) de cours, ${k.couches} activité(s) placée(s), ${k.plan} créneau(x) du plan, ${k.briques} étudiant(s) rangés en briques, les locaux des activités et les cases (stage bloquant, congés, autonomie de côté). Restent : les UE, les cours, les plages, les attributions.`,
      choix: [{ valeur: 'garder', libelle: 'Nettoyer, en gardant les dates des UE', aide: `${k.ues_datees} UE ont des dates — Dates des UE et l’échéancier les lisent aussi.` },
        { valeur: 'dates', libelle: 'Nettoyer aussi les dates des UE', aide: 'Toutes les UE repartent « dates à poser ».' }] });
    if (!v) return;
    const r = await fetch('/api/grille/nettoyer', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...corps, dates: v === 'dates', simulation: false }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    setChoix(null); setRangee([]); setZoom('annee');
    await charger();
    if (await demander({ titre: 'Laboratoire nettoyé', message: `✓ Le laboratoire est vide, et sauvegardé avant (sauvegarde n° ${j.sauvegarde_id}, restaurable). Réimporter maintenant les structures depuis les attributions ?`, confirmer: 'Réimporter', annuler: 'Plus tard' })) {
      await remplirDepuisAttributions([...new Set((data?.ues || []).filter(u => !u.stage).map(u => u.ue_num))]);
    }
  }
  async function restaurerSauvegarde() {
    const r0 = await fetch(`/api/grille/sauvegardes?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`, { headers: authHeaders() });
    const l = await r0.json().catch(() => []);
    if (!Array.isArray(l) || !l.length) { await informer('Aucune sauvegarde du laboratoire pour cette section et cette année.'); return; }
    const id = await choisir({ titre: `Restaurer le laboratoire — ${section}`, message: 'L’état actuel est sauvegardé avant la restauration : elle se défait.',
      choix: l.map(x => ({ valeur: x.id, libelle: `n° ${x.id} — ${String(x.cree_le).slice(0, 16).replace('T', ' ')}`, aide: `${x.motif || ''}${x.cree_par ? ` · ${x.cree_par}` : ''}` })) });
    if (!id) return;
    const r = await fetch(`/api/grille/sauvegardes/${id}/restaurer`, { method: 'POST', headers: authHeaders() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    setChoix(null); setRangee([]); await charger();
    await informer(`✓ Laboratoire restauré depuis la sauvegarde n° ${id}.`);
  }
  async function remplirDepuisAttributions(ueNums) {
    const corps = { annee_scolaire: annee, section, ue_nums: ueNums };
    const r0 = await fetch('/api/grille/depuis-attributions', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...corps, simulation: true }) });
    const a = await r0.json().catch(() => ({}));
    if (!r0.ok) { setErreur(a.error || `Erreur ${r0.status}`); return; }
    if (!a.a_ecrire.length && !a.deja.length) { await informer(`Aucune attribution à reprendre${a.sans_attribution.length ? ` (UE ${a.sans_attribution.join(', ')} sans attribution)` : ''}.`); return; }
    const resume = c => `${c.cours_code} : ${c.activites.map(x => `${x.activite_nom} ${x.par_etudiant} p.${x.groupes > 1 ? ` ×${x.groupes}` : ''}`).join(', ')}`;
    let remplacer = false;
    if (a.deja.length) {
      const v = await choisir({ titre: 'Remplir les structures depuis les attributions',
        message: `${a.a_ecrire.length} cours vide(s) à remplir. ${a.deja.length} cours sont déjà découpés dans une structure (${a.deja.map(c => c.cours_code).join(', ')}).`,
        choix: [{ valeur: 'vides', libelle: 'Remplir seulement les cours vides', aide: 'Les structures déjà découpées restent telles quelles.' },
          { valeur: 'tout', libelle: 'Remplacer aussi les cours déjà découpés', aide: 'Leur découpage est remplacé par celui des attributions.' }] });
      if (!v) return;
      remplacer = v === 'tout';
      if (!remplacer && !a.a_ecrire.length) return;
    } else if (!(await demander({ titre: 'Remplir les structures depuis les attributions',
      message: `${a.a_ecrire.length} cours à remplir :\n${a.a_ecrire.slice(0, 12).map(resume).join('\n')}${a.a_ecrire.length > 12 ? '\n…' : ''}`, confirmer: 'Remplir' }))) return;
    const r = await fetch('/api/grille/depuis-attributions', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...corps, remplacer, simulation: false }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger();
    await informer(`✓ ${j.ecrit} cours rempli(s) depuis les attributions.`);
  }

  useEffect(() => { api.sections().then(l => { const ls = Array.isArray(l) ? l : []; setSections(ls); if (!section && ls[0]) setSection(ls[0].code); }).catch(() => {}); }, []); // eslint-disable-line
  const charger = async () => {
    if (!section) return;
    try { localStorage.setItem('lucie.labo.section', section); } catch { /* préférence seulement */ }
    try {
      const r = await fetch(`/api/grille?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`, { headers: authHeaders() });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setData(j); setErreur(null); setRev(r => r + 1);
    } catch (e) { setErreur(e.message); }
    fetch(`/api/grille/activites?section=${encodeURIComponent(section)}`, { headers: authHeaders() }).then(r => r.json()).then(l => setTypes(Array.isArray(l) ? l : [])).catch(() => setTypes([]));
  };
  useEffect(() => { setData(null); setChoix(null); charger(); }, [section, annee]); // eslint-disable-line

  const semaines = data?.semaines || [];
  const NB = semaines.length;
  const indexDe = num => semaines.findIndex(s => s.semaine_num === num);
  const blocs = useMemo(() => [...new Set((data?.ues || []).map(u => String(u.ue_niv || '').toUpperCase()).filter(Boolean))].sort(), [data]);
  // Passer d'une étape à l'autre ; les groupes et la semaine se font bloc par bloc.
  const allerEtape = k => { setFace(k); if ((k === 'groupes' || k === 'semaine') && !bloc && blocs[0]) setBloc(blocs.includes('BA2') ? 'BA2' : blocs[0]); };
  const ues = useMemo(() => (data?.ues || []).filter(u => !bloc || String(u.ue_niv || '').toUpperCase() === bloc), [data, bloc]);
  // L'étendue d'une UE en colonnes : ses dates, sinon toute l'année de cours (à poser).
  const premiereCours = semaines.findIndex(s => s.type === 'cours'), derniereCours = semaines.map(s => s.type).lastIndexOf('cours');
  const etendue = u => {
    if (glisse && glisse.ue === u.cle) return { de: glisse.de, a: glisse.a, posee: true };
    const de = indexDe(u.sem_debut), a = indexDe(u.sem_fin);
    return de >= 0 && a >= 0 ? { de, a, posee: true } : { de: Math.max(0, premiereCours), a: Math.max(0, derniereCours), posee: false };
  };
  /* LES PISTES NE BOUGENT PAS SOUS LA MAIN. Elles
     se rangeaient dans l'ordre des DATES : raccourcir une UE changeait son rang, et
     la tuile sautait de piste. Elles se rangent désormais dans l'ordre du NUMÉRO
     d'UE — chaque UE prend la première piste où elle ne chevauche personne —, et
     elles se calculent sur les dates ENREGISTRÉES : pendant le geste, rien ne bouge. */
  const etendueEnregistree = u => {
    const de = indexDe(u.sem_debut), a = indexDe(u.sem_fin);
    return de >= 0 && a >= 0 ? { de, a } : { de: Math.max(0, premiereCours), a: Math.max(0, derniereCours) };
  };
  const pistes = useMemo(() => {
    const occupe = [], out = new Map();
    for (const u of [...ues].sort((x, y) => x.ue_num - y.ue_num || (x.num_organisation || 1) - (y.num_organisation || 1))) {
      const e = etendueEnregistree(u);
      let i = occupe.findIndex(l => l.every(x => x.a < e.de || x.de > e.a));
      if (i < 0) { i = occupe.length; occupe.push([]); }
      occupe[i].push(e); out.set(u.cle, i);
    }
    return { n: occupe.length, de: out };
  }, [ues, semaines]); // eslint-disable-line

  async function poserDates(u, de, a) {
    const r = await fetch('/api/grille/ue', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({
      annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation || 1, date_debut: semaines[de].date_debut, date_fin: semaines[a].date_fin || semaines[a].date_debut }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger();
    // La coordination propose : la tuile reste où elle était tant que la direction n'a pas validé.
    if (j.en_attente) await informer(j.message);
  }
  async function basculerConges(u) {
    const r = await fetch('/api/grille/ue', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation || 1, cours_pendant_conges: !u.cours_pendant_conges }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger();
  }
  /* DÉDOUBLER UNE UE. L'organisation suivante paraît comme une tuile à part. */
  /* L'ORGANISATION DE BASE. Lucie propose, on lit le compte rendu, on retouche. */
  async function organisationDeBase() {
    const corps = { annee_scolaire: annee, section };
    const r0 = await fetch('/api/grille/organisation-de-base', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...corps, simulation: true }) });
    const a = await r0.json().catch(() => ({}));
    if (!r0.ok) { setErreur(a.error || `Erreur ${r0.status}`); return; }
    if (!a.propositions?.length) { await informer('Aucune UE à organiser dans cette section.'); return; }
    const dt = d => d.split('-').reverse().slice(0, 2).join('/');
    const texte = a.propositions.slice(0, 18).map(p => `${p.bloc} · UE ${p.ue_num} : ${dt(p.date_debut)} → ${dt(p.date_fin)} (${p.raison})${p.actuel ? ' — déjà posée' : ''}`).join('\n')
      + (a.propositions.length > 18 ? `\n… et ${a.propositions.length - 18} autre(s)` : '')
      + (a.alertes.length ? `\n\nÀ regarder :\n${a.alertes.join('\n')}` : '')
      + '\n\nSeule l’organisation 1 est proposée : celle d’une UE dédoublée se pose à la main.';
    const choix = [];
    if (a.a_ecrire && a.deja_posees) choix.push({ valeur: 'vides', libelle: `Poser seulement les ${a.a_ecrire} UE sans dates`, aide: 'Les dates déjà posées restent telles quelles.' });
    if (!a.deja_posees) choix.push({ valeur: 'vides', libelle: `Poser les ${a.a_ecrire} UE`, aide: 'Vous les retoucherez ensuite en glissant les tuiles.' });
    if (a.deja_posees) choix.push({ valeur: 'tout', libelle: `Tout remplacer (${a.propositions.length} UE)`, aide: 'Le laboratoire est sauvegardé d’abord : « Sauvegardes » le rétablit.' });
    const v = await choisir({ titre: 'Organisation de base proposée par Lucie', message: texte, choix });
    if (!v) return;
    const r = await fetch('/api/grille/organisation-de-base', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...corps, remplacer: v === 'tout', simulation: false }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger();
    await informer(j.en_attente ? j.message
      : `✓ ${j.ecrit} UE posée(s) dans l’année.${j.sauvegarde ? ' Le laboratoire avait été sauvegardé avant.' : ''}`);
  }
  async function dedoubler(u) {
    if (!(await demander({ titre: `Dédoubler l’UE ${u.ue_num}`, message: `Une organisation de plus pour l’UE ${u.ue_num}, avec ses propres dates. Sa structure reprend celui de l’organisation 1 tant qu’on ne le découpe pas autrement.

Les étudiants se répartissent ensuite entre les organisations (répartition de l’UE, ou cohortes).`, confirmer: 'Dédoubler' }))) return;
    const r = await fetch('/api/grille/organisation', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ annee_scolaire: annee, section, ue_num: u.ue_num }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger(); setChoix(`${u.ue_num}#${j.num_organisation}`);
  }
  async function retirerOrganisation(u) {
    if (!(await demander({ titre: `Retirer l’organisation ${u.num_organisation} de l’UE ${u.ue_num}`, message: 'Ses dates et sa structure propre disparaissent. Refusé si une attribution ou un étudiant y est rattaché.', confirmer: 'Retirer' }))) return;
    const r = await fetch('/api/grille/organisation', { method: 'DELETE', headers: authHeaders(), body: JSON.stringify({ annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { await informer(`❌ ${j.error || `Erreur ${r.status}`}`); return; }
    setChoix(null); await charger();
  }
  async function changerCohorte(u, cohorte) {
    const r = await fetch('/api/grille/organisation/cohorte', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation || 1, cohorte }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger();
  }
  async function changerClasse(u, bloc) {
    const r = await fetch('/api/grille/organisation/bloc', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation || 1, bloc }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger();
  }
  async function basculerStage(u) {
    const r = await fetch('/api/grille/ue', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation || 1, stage_bloquant: !u.stage_bloquant }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger();
  }

  const zone = useRef(null);
  function geste(ev, u, quoi) {
    if (!peutEcrire) { setChoix(u.cle); return; }
    ev.preventDefault(); ev.stopPropagation();
    const larg = (zone.current?.getBoundingClientRect().width || 1) / Math.max(1, NB);
    const e0 = etendue(u), x0 = ev.clientX;
    let courant = null;
    const mv = e => {
      const dc = Math.round((e.clientX - x0) / larg);
      if (!dc && !courant) return;
      let de = e0.de, a = e0.a;
      if (quoi === 'deplacer') { const d = Math.max(-e0.de, Math.min(NB - 1 - e0.a, dc)); de += d; a += d; }
      if (quoi === 'debut') de = Math.max(0, Math.min(e0.a, e0.de + dc));
      if (quoi === 'fin') a = Math.min(NB - 1, Math.max(e0.de, e0.a + dc));
      courant = { ue: u.cle, de, a }; setGlisse(courant);
    };
    const up = async () => {
      document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up);
      if (!courant) { setChoix(u.cle); return; }
      setChoix(u.cle);
      await poserDates(u, courant.de, courant.a);
      setGlisse(null);
    };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
  }

  const ueChoisie = (data?.ues || []).find(u => u.cle === choix) || null;
  const stagesBloquants = ues.filter(u => u.stage && u.stage_bloquant && etendue(u).posee).map(u => ({ ...etendue(u), org: u.nb_organisations > 1 ? u.num_organisation : null }));
  // Seule une UE POSÉE peut tomber pendant le stage : sans dates, on ne sait pas.
  // Un stage d'une organisation ne gêne que la même organisation des UE dédoublées ; une UE commune est gênée par tous.
  const pendantStage = u => !u.stage && etendue(u).posee && stagesBloquants.some(s => (!s.org || u.nb_organisations < 2 || s.org === u.num_organisation) && etendue(u).de <= s.a && etendue(u).a >= s.de);

  /* LES COUCHES DANS LE TEMPS. Chaque cours est une petite ligne
     du temps de ses activités ; deux activités qui se chevauchent passent l'une
     sous l'autre. Une activité sans dates court sur toute l'unité — l'évaluation,
     elle, se place d'office sur sa dernière semaine de cours. */
  const evalId = data?.evaluation?.activite_id ?? null;
  const [glisseAct, setGlisseAct] = useState(null);       // { ue, cours, k, de, a }
  const idxDate = d => { if (!d) return -1; const i = semaines.findIndex(x => d >= x.date_debut && d <= (x.date_fin || x.date_debut)); if (i >= 0) return i;
    let j = -1; semaines.forEach((x, n) => { if (x.date_debut <= d) j = n; }); return j; };
  const spanAct = (u, c, a, k) => {
    if (glisseAct && glisseAct.ue === u.cle && glisseAct.cours === c.cours_code && glisseAct.k === k) return { de: glisseAct.de, a: glisseAct.a };
    const e = etendue(u);
    const d = idxDate(a.date_debut), f = idxDate(a.date_fin);
    if (d >= 0 && f >= 0) return { de: Math.max(e.de, Math.min(d, e.a)), a: Math.max(e.de, Math.min(f, e.a)) };
    if (evalId != null && Number(a.activite_id) === Number(evalId)) {
      let i = e.a; while (i > e.de && semaines[i]?.type !== 'cours') i--;
      return { de: i, a: i };
    }
    return { de: e.de, a: e.a };
  };
  const couchesDe = u => (u.cours || []).map(c => {
    const lignes = [];
    (c.activites || []).map((act, k) => { const sp = spanAct(u, c, act, k); return { act, k, de: sp.de, fin: sp.a }; })
      .sort((x, y) => x.de - y.de || y.fin - x.fin).forEach(x => {
      let i = lignes.findIndex(l => l.every(y => y.fin < x.de || y.de > x.fin));
      if (i < 0) { i = lignes.length; lignes.push([]); }
      lignes[i].push(x);
    });
    return { c, lignes };
  });
  const hauteurUE = u => (zoom === 'annee' ? 54 : 40 + couchesDe(u).reduce((t, x) => t + 15 + 19 * Math.max(1, x.lignes.length), 0));
  // Une piste fait la hauteur de sa plus haute tuile ; les suivantes s'empilent dessous.
  const hauteursPistes = Array.from({ length: pistes.n }, (_, i) => Math.max(54, ...ues.filter(u => pistes.de.get(u.cle) === i).map(hauteurUE)));
  const hautDePiste = i => hauteursPistes.slice(0, i).reduce((t, h) => t + h + 8, 0);

  async function ecrireActivites(u, c, activites) {
    const r = await fetch('/api/grille/cours', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({
      annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation || 1, cours_code: c.cours_code,
      date_debut: c.date_debut || null, date_fin: c.date_fin || null, autonomie_placee: c.autonomie_placee || 0, evaluation_mode: c.evaluation_mode || 'examen',
      activites: activites.map(a => ({ activite_id: a.activite_id, periodes: a.periodes, groupes: a.groupes || 1, vu_etudiant: a.vu_etudiant !== 0,
        date_debut: a.date_debut || null, date_fin: a.date_fin || null, nature: a.nature || null, type_local_id: a.type_local_id || null, max_groupe: a.max_groupe || null })) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error || `Erreur ${r.status}`); return; }
    await charger();
  }
  /* À LA SUITE OU EN PARALLÈLE, D'UN CLIC. À la suite : les activités
     s'enchaînent dans l'ordre du verre, chacune sur une durée proportionnelle à ses
     périodes, l'évaluation sur la dernière semaine. En parallèle : toutes sur toute
     l'unité. On ajuste ensuite barre par barre. */
  /* LES MÉLANGES : les activités cochées d'un cours
     forment UN bloc en parallèle ; « à la suite » enchaîne les autres avant et
     après, ce bloc prenant la place de la première activité cochée. */
  const [coches, setCoches] = useState({});              // `${ue}#${cours}` → [k…]
  const basculerCoche = (u, c, k) => setCoches(x => { const cle = `${u.cle}#${c.cours_code}`, l = new Set(x[cle] || []); l.has(k) ? l.delete(k) : l.add(k); return { ...x, [cle]: [...l] }; });
  async function arranger(u, c, facon) {
    const e = etendue(u);
    const sem = semaines.map((x, i) => ({ x, i })).filter(({ x, i }) => i >= e.de && i <= e.a && (x.type === 'cours' || (u.cours_pendant_conges && x.type === 'vacances'))).map(({ i }) => i);
    if (!sem.length) return;
    const date = (i, fin) => (fin ? semaines[i].date_fin || semaines[i].date_debut : semaines[i].date_debut);
    let acts;
    if (facon === 'parallele') acts = c.activites.map(a => ({ ...a, date_debut: date(sem[0]), date_fin: date(sem[sem.length - 1], true) }));
    else {
      const estEval = a => evalId != null && Number(a.activite_id) === Number(evalId);
      const evals = c.activites.filter(estEval);
      const dispo = evals.length ? sem.slice(0, -1) : sem;
      // Les étapes : une activité seule, ou le bloc des activités cochées (en parallèle).
      const cochees = new Set(coches[`${u.cle}#${c.cours_code}`] || []);
      const etapes = [];
      c.activites.forEach((a, k) => {
        if (estEval(a)) return;
        if (cochees.has(k)) {
          const bloc = etapes.find(e => e.parallele);
          if (bloc) bloc.membres.push(a); else etapes.push({ parallele: true, membres: [a] });
        } else etapes.push({ membres: [a] });
      });
      // La durée d'une étape suit ses périodes ; un bloc parallèle, celles de sa plus longue activité.
      const poids = e => Math.max(...e.membres.map(parEtudiant));
      const tot = etapes.reduce((t, e) => t + poids(e), 0) || 1;
      let curseur = 0;
      const places = new Map();
      etapes.forEach((e, n) => {
        const part = n === etapes.length - 1 ? dispo.length - curseur : Math.max(1, Math.round(dispo.length * poids(e) / tot));
        const de = Math.min(curseur, dispo.length - 1), fin = Math.min(dispo.length - 1, curseur + part - 1);
        e.membres.forEach(a => places.set(a, { de: dispo[de], fin: dispo[Math.max(de, fin)] })); curseur = fin + 1;
      });
      acts = c.activites.map(a => {
        if (estEval(a)) return { ...a, date_debut: date(sem[sem.length - 1]), date_fin: date(sem[sem.length - 1], true) };
        const p = places.get(a);
        return { ...a, date_debut: date(p.de), date_fin: date(p.fin, true) };
      });
    }
    await ecrireActivites(u, c, acts);
  }
  function gesteAct(ev, u, c, k, quoi) {
    if (!peutEcrire) return;
    ev.preventDefault(); ev.stopPropagation();
    const e = etendue(u), larg = (zone.current?.getBoundingClientRect().width || 1) / Math.max(1, NB);
    const s0 = spanAct(u, c, c.activites[k], k), x0 = ev.clientX;
    let courant = null;
    const mv = m => {
      const dc = Math.round((m.clientX - x0) / larg);
      if (!dc && !courant) return;
      let de = s0.de, a = s0.a;
      if (quoi === 'deplacer') { const d = Math.max(e.de - s0.de, Math.min(e.a - s0.a, dc)); de += d; a += d; }
      if (quoi === 'debut') de = Math.max(e.de, Math.min(s0.a, s0.de + dc));
      if (quoi === 'fin') a = Math.min(e.a, Math.max(s0.de, s0.a + dc));
      courant = { ue: u.cle, cours: c.cours_code, k, de, a }; setGlisseAct(courant);
    };
    const up = async () => {
      document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up);
      if (!courant) return;
      const acts = c.activites.map((a, i) => (i === k ? { ...a, date_debut: semaines[courant.de].date_debut, date_fin: semaines[courant.a].date_fin || semaines[courant.a].date_debut } : a));
      await ecrireActivites(u, c, acts);
      setGlisseAct(null);
    };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
  }

  const molette = e => { if (!e.ctrlKey) return; e.preventDefault(); const z = ['annee', 'couches', 'ue'], i = z.indexOf(zoom) + (e.deltaY < 0 ? 1 : -1); if (z[i] === 'ue' && !ueChoisie) return; if (z[i]) setZoom(z[i]); };

  return (
    <div className="space-y-3">
      {/* LA BARRE TIENT SUR UNE LIGNE. Section, bloc, zoom ; les gestes vont dans « Outils » ; l'aide passe sous l'étape. */}
      <div className="flex flex-nowrap items-center gap-2 min-w-0">
        <IconeLaboratoire size={26} className="text-iip-blue flex-none" />
        <h1 className="titre-ecran m-0 mr-2 whitespace-nowrap">Le laboratoire temporel</h1>
        <select className="controle min-w-0" value={section} onChange={e => setSection(e.target.value)}>
          {sections.map(s => <option key={s.code} value={s.code}>{s.libelle || s.code}</option>)}
        </select>
        <select className="controle min-w-0" value={bloc} onChange={e => setBloc(e.target.value)}>
          <option value="">Tous les blocs</option>
          {blocs.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
        {face === 'temps' && <div className="segments flex-none">
          {[['annee', 'L’année'], ['couches', 'Activités dans l’année'], ['ue', 'Structure de l’UE']].map(([k, l]) => (
            <button key={k} disabled={k === 'ue' && !ueChoisie} onClick={() => setZoom(k)}
              className={`whitespace-nowrap ${zoom === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} disabled:opacity-40`}>{l}</button>))}
        </div>}
        {/* « Outils » devient « Plus » (MenuPoints) ; il porte aussi les liens vers le schéma et l'horaire. */}
        <div className="flex-1" />
        {(() => {
          const items = [];
          if (face === 'temps' && data) {
            const bl = [...new Set((data.ues || []).filter(u => u.nb_organisations > 1).map(u => String(u.ue_niv || '').toUpperCase()).filter(Boolean))];
            const avecCohortes = bl.length || listeCohortes.length >= 2;
            const b = bloc || (bl.length === 1 ? bl[0] : '');
            if (peutEcrire) items.push({ label: zoom === 'ue' && ueChoisie ? `Remplir la structure de l’UE ${ueChoisie.ue_num} depuis les attributions` : 'Remplir les structures depuis les attributions',
              onClick: () => remplirDepuisAttributions(zoom === 'ue' && ueChoisie ? [ueChoisie.ue_num] : [...new Set(ues.filter(u => !u.stage).map(u => u.ue_num))]) });
            if (avecCohortes) items.push({ label: `Cohortes${b ? ` ${b}` : ' (choisissez un bloc)'}`, disabled: !b, onClick: () => setCohortes(b) });
            if (peutEcrire) items.push({ label: 'Organisation de base (dates proposées)', onClick: organisationDeBase },
              { label: 'Sauvegardes du laboratoire', onClick: restaurerSauvegarde });
          }
          items.push({ label: 'Ouvrir le schéma de capitalisation', onClick: () => versEcran('structure') },
            { label: 'Consulter l’horaire des cours', onClick: () => versEcran('horaire-semaine') });
          if (face === 'temps' && data && peutEcrire) items.push({ label: 'Grand nettoyage du labo', destructif: true, onClick: grandNettoyage });
          return <MenuPoints libelle="Plus" items={items} className="flex-none" />;
        })()}
      </div>
      {(() => {
        /* LE PETIT TRAIN : cinq étapes cliquables ; ce qu'on fait ici et l'aide du zoom passent dans « ? ». */
        const i = Math.max(0, TRAIN_LABO.findIndex(e => e.k === face));
        const e = TRAIN_LABO[i];
        return (
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <FriseEtapes choisie={face} onChoisir={allerEtape}
                etapes={TRAIN_LABO.map((x, j) => ({ cle: x.k, libelle: x.titre, etat: j < i ? 'fait' : j === i ? 'courant' : 'avenir' }))} />
            </div>
            <BulleAide titre={`Étape ${i + 1} sur ${TRAIN_LABO.length} — ${e.titre}`} droite>{e.dit}{face === 'temps' ? `\n\n${zoom === 'ue' ? 'Glisser une activité dans un cours ; tirer le haut d’une couche ; double-clic : revenir à l’année.' : (zoom === 'couches' ? 'Glisser une barre la déplace, ses bords l’allongent ; « à la suite » ou « en parallèle » arrangent un cours d’un clic · double-clic : le verre.' : 'Ctrl + molette ou double-clic pour zoomer · glisser une tuile la déplace dans l’année, ses bords l’allongent.')}` : ''}{face === 'temps' ? <LegendeTemps /> : null}</BulleAide>
          </div>
        );
      })()}
      {erreur && <div className="text-second" style={{ color: 'var(--c-refuse)' }}>{erreur}</div>}
      {!data && !erreur && <div className="text-sm text-slate-400">Chargement…</div>}

      {face === 'groupes' && (bloc ? (
        <Suspense fallback={<div className="text-sm text-slate-400">Chargement…</div>}>
          <GroupesCommuns key={`${section}-${bloc}`} sectionImposee={section} blocImpose={bloc} dansLeLabo />
        </Suspense>) : <p className="text-sm text-slate-500">Choisissez un bloc : les groupes se font bloc par bloc.</p>)}
      {face === 'semaine' && (bloc ? (
        <Suspense fallback={<div className="text-sm text-slate-400">Chargement…</div>}>
          <SimulationAnnee key={`${section}-${bloc}`} section={section} bloc={bloc} annee={annee} peutEcrire={peutEcrire} versPlanning={() => setFace('planning')} />
        </Suspense>) : <p className="text-sm text-slate-500">Choisissez un bloc : la semaine se compose bloc par bloc.</p>)}

      {cohortes && (
        <Suspense fallback={null}>
          <CohortesBloc section={section} bloc={cohortes} annee={annee} peutEcrire={peutEcrire} onFermer={() => setCohortes(false)} />
        </Suspense>)}
      {face === 'planning' && (
        <Suspense fallback={<div className="text-sm text-slate-400">Chargement…</div>}>
          <PlanningEcole key={section} section={section} annee={annee} peutEcrire={peutEcrire} />
        </Suspense>)}
      {face === 'disponibilites' && (
        <Suspense fallback={<div className="text-sm text-slate-400">Chargement…</div>}>
          <DisponibilitesSection key={section} section={section} annee={annee} peutEcrire={peutEcrire} />
        </Suspense>)}

      {face === 'temps' && data && zoom !== 'ue' && (
        <div className="carte p-3 overflow-x-auto" onWheel={molette}>
          <div className="min-w-[980px] relative">
            {/* Les mois, puis les semaines : cours numérotées, évaluations « É ». */}
            <Entete semaines={semaines} />
            <div ref={zone} className="relative" style={{ height: hautDePiste(pistes.n) + 4 }}>
              <div className="absolute inset-0 grid pointer-events-none" style={{ gridTemplateColumns: `repeat(${NB}, minmax(0,1fr))` }}>
                {semaines.map((s, i) => <div key={i} style={{ background: fondSemaine(s.type), boxShadow: stagesBloquants.some(x => i >= x.de && i <= x.a) ? 'inset 0 0 0 999px rgb(var(--gris-600) / .08)' : undefined }} />)}
              </div>
              {ues.map(u => {
                const e = etendue(u), p = pistes.de.get(u.cle) || 0, h = hauteursPistes[p];
                return (
                  <TuileUE key={u.cle} u={u} zoom={zoom} choisie={choix === u.cle} posee={e.posee} pendantStage={pendantStage(u)}
                    style={{ left: `calc(${e.de / NB * 100}% + 1px)`, width: `calc(${(e.a - e.de + 1) / NB * 100}% - 2px)`, top: hautDePiste(p), height: h }}
                    couches={zoom === 'couches' ? couchesDe(u) : null} span={e} semaines={semaines} peutEcrire={peutEcrire}
                    onActivite={(ev, c, k, quoi) => gesteAct(ev, u, c, k, quoi)} onArranger={(c, f) => arranger(u, c, f)}
                    coches={coches} onCocher={(c, k) => basculerCoche(u, c, k)}
                    onDeplacer={ev => geste(ev, u, 'deplacer')} onDebut={ev => geste(ev, u, 'debut')} onFin={ev => geste(ev, u, 'fin')}
                    onOuvrir={() => {
                      /* LE DOUBLE-CLIC ZOOME : l'année → les
                         couches → le verre ; dans le verre, il ramène à l'année. */
                      setChoix(u.cle);
                      setZoom(z => (z === 'annee' ? 'couches' : u.stage ? 'annee' : 'ue'));
                    }} />);
              })}
            </div>
          </div>
        </div>)}

      {/* L'AUTONOMIE DE LA SECTION, POUR L'ANNÉE : ce qui n'est pas encore dépensé, UE
          par UE, et ce qui a été mis de côté (avec son motif). Toute l'autonomie doit
          être dépensée dans la section et dans l'année. */}
      {face === 'temps' && data && zoom !== 'ue' && (() => {
        const lignes = ues.filter(u => !u.stage).map(u => {
          const aut = Number((u.cours || []).find(c => c.ue_autonomie != null)?.ue_autonomie) || 0;
          const prise = (u.cours || []).reduce((t, c) => t + (Number(c.autonomie_placee) || 0), 0);
          return { u, reste: arrondi(aut - prise), reservee: Number(u.autonomie_reservee) || 0 };
        }).filter(x => x.reste > 0);
        if (!lignes.length) return null;
        const total = arrondi(lignes.reduce((t, x) => t + x.reste, 0)), cote = arrondi(lignes.reduce((t, x) => t + Math.min(x.reste, x.reservee), 0));
        return (
          <div className="bloc-etat px-3 py-2 text-second" data-etat="surveiller">
            <b>Autonomie de la section non dépensée : {total} p.</b>{cote > 0 ? ` — dont ${cote} mises de côté volontairement` : ''}. Toute l’autonomie doit être dépensée dans la section et dans l’année.
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-slate-600">
              {lignes.map(x => <span key={x.u.cle} title={x.reservee ? `Mise de côté : ${x.u.autonomie_motif || ''}` : 'Pas encore décidée'}>{nomUE(x.u)} : {x.reste} p.{x.reservee ? ' (de côté)' : ''}</span>)}
            </div>
          </div>);
      })()}
      {face === 'temps' && data && zoom !== 'ue' && ueChoisie && (
        <ResumeUE u={ueChoisie} semaines={semaines} peutEcrire={peutEcrire} pendantStage={pendantStage(ueChoisie)}
          onStage={() => basculerStage(ueChoisie)} onConges={() => basculerConges(ueChoisie)} onOuvrir={() => setZoom('ue')}
          onDedoubler={() => dedoubler(ueChoisie)} onRetirerOrg={() => retirerOrganisation(ueChoisie)}
          cohortes={listeCohortes} onCohorte={c => changerCohorte(ueChoisie, c)} />)}

      {face === 'temps' && data && zoom === 'ue' && ueChoisie && (
        <Rangee ues={ues.filter(u => !u.stage)} rangee={rangee.includes(ueChoisie.cle) ? rangee : [...rangee, ueChoisie.cle]}
          setRangee={setRangee} actif={ueChoisie.cle} onChoisir={n => setChoix(n)} debut={debutRangee} setDebut={setDebutRangee} />)}
      {face === 'temps' && data && zoom === 'ue' && ueChoisie && (
        <Verre key={`${ueChoisie.cle}-${rev}`} u={ueChoisie} types={types} annee={annee} section={section}
          peutEcrire={peutEcrire} onRetour={() => setZoom('couches')} onAnnee={() => setZoom('annee')} onEnregistre={charger} />)}

      {/* UN SEUL « ÉTAPE SUIVANTE », EN BAS ; à la dernière étape, le lien vers l'horaire des cours. */}
      {(() => {
        const i = Math.max(0, TRAIN_LABO.findIndex(e => e.k === face)), ap = TRAIN_LABO[i + 1];
        /* « Étape suivante » est au bout du train, en haut ; ici, à la dernière étape seulement, le lien vers l'horaire. */
        return ap ? null : <div className="pt-1">{<button type="button" className="bouton inline-flex items-center gap-1.5" onClick={() => versEcran('horaire-semaine')}>Consulter l’horaire des cours <IconArrowRight size={15} /></button>}</div>;
      })()}
    </div>
  );
}

/* La légende de l'année. */
function LegendeTemps() {
  return (
    <span className="mt-2 flex flex-col gap-1 text-second text-slate-500">
      <span className="flex items-center gap-1.5"><i className="inline-block w-4 h-3 rounded-pastille" style={{ background: fondSemaine('ev1') }} />évaluations</span>
      <span className="flex items-center gap-1.5"><i className="inline-block w-4 h-3 rounded-pastille border border-slate-200" style={{ background: fondSemaine('vacances') }} />vacances</span>
      <span className="flex items-center gap-1.5"><i className="inline-block w-4 h-3 rounded-pastille border border-dashed border-slate-400" />dates à poser</span>
      <span className="flex items-center gap-1.5"><i className="inline-block w-4 h-3 rounded-pastille border border-slate-300" style={{ background: HACHURE }} />périodes encore à remplir (le blanc du verre)</span>
    </span>);
}

/* DE L'UNI COLORÉ, PAS DE HACHURES. */
// Ce qui reste à remplir est VIDE : pas de couleur.
const HACHURE = 'var(--blanc)';
const FOND_STAGE = 'color-mix(in srgb, rgb(var(--gris-500)) 16%, var(--blanc))';
const fondSemaine = t => (t === 'ev1' || t === 'ev2' ? 'color-mix(in srgb, var(--c-attente) 13%, transparent)'
  : t === 'cours' ? 'transparent' : 'color-mix(in srgb, rgb(var(--gris-500)) 9%, transparent)');

function Entete({ semaines }) {
  const NB = semaines.length;
  const mois = [];
  semaines.forEach((s, i) => { const m = String(s.date_debut).slice(0, 7); if (!mois.length || mois[mois.length - 1].m !== m) mois.push({ m, de: i }); });
  let n = 0;
  return (<>
    <div className="grid text-mention text-slate-500" style={{ gridTemplateColumns: `repeat(${NB}, minmax(0,1fr))` }}>
      {mois.map((m, i) => <div key={m.m} className="border-l border-slate-200 pl-1 truncate" style={{ gridColumn: `${m.de + 1} / ${(mois[i + 1]?.de ?? NB) + 1}` }}>{NOMS_MOIS[Number(m.m.slice(5, 7)) - 1]}</div>)}
    </div>
    <div className="grid text-mention text-slate-400 mb-1" style={{ gridTemplateColumns: `repeat(${NB}, minmax(0,1fr))` }}>
      {semaines.map((s, i) => <div key={i} className="text-center tabular-nums" title={s.label || s.type}>{s.type === 'cours' ? ++n : String(s.type).startsWith('ev') ? 'É' : ''}</div>)}
    </div>
  </>);
}

/* UNE TUILE PAR UE — la tuile de Lucie : blanche, liseré de la couleur de l'UE,
   texte à l'encre. Le stage est hachuré ; une UE sans dates, en pointillé. */
function TuileUE({ u, zoom, choisie, posee, pendantStage, style, onDeplacer, onDebut, onFin, onOuvrir, couches, span, semaines = [], peutEcrire, onActivite, onArranger, coches = {}, onCocher }) {
  /* LA TUILE SE COUPE AUX VACANCES : pas de cours ces
     semaines-là, sauf si l'UE a décidé d'en donner (« faites sauter les congés »). */
  const n = span ? span.a - span.de + 1 : 1;
  const coupures = span && !u.cours_pendant_conges && !u.stage
    ? semaines.map((x, i) => ({ x, i })).filter(({ x, i }) => i >= span.de && i <= span.a && x.type !== 'cours' && !String(x.type).startsWith('ev')) : [];
  const teinte = teinteCours(`${u.ue_num}.1`);
  const dossier = (u.cours || []).reduce((t, c) => t + (Number(c.cours_per) || 0), 0);
  const remplies = arrondi((u.cours || []).reduce((t, c) => t + Math.min(Number(c.cours_per) || 0, sommeEtudiant(c)), 0));
  return (
    <div className="absolute rounded-r-tuile overflow-hidden select-none cursor-grab"
      style={{ ...style, borderLeft: `4px solid ${u.stage ? 'rgb(var(--gris-500))' : teinte}`, border: `1px ${posee ? 'solid' : 'dashed'} ${choisie ? 'var(--c-principal)' : 'rgb(var(--gris-200))'}`,
        borderLeftWidth: 4, borderLeftStyle: 'solid', borderLeftColor: u.stage ? 'rgb(var(--gris-500))' : teinte,
        // La tuile est COLORÉE de son UE, pour se lire.
        background: u.stage ? FOND_STAGE : `color-mix(in srgb, ${teinte} 16%, var(--blanc))`,
        boxShadow: choisie ? '0 0 0 2px color-mix(in srgb, var(--c-principal) 25%, transparent)' : undefined }}
      onPointerDown={onDeplacer} onDoubleClick={onOuvrir}
      title={`UE ${u.ue_num} — ${u.ue_nom}\n${u.nb_etudiants ?? '—'} étudiant(s)\n${dossier} périodes au dossier · ${remplies} posées dans la grille${posee ? '' : '\nDates à poser'}`}>
      {coupures.map(({ i }) => (
        <div key={`v${i}`} className="absolute top-0 bottom-0 z-0 pointer-events-none" title="Vacances : pas de cours"
          style={{ left: `calc(${(i - span.de) / n * 100}% - 4px)`, width: `calc(${100 / n}%)`, background: 'color-mix(in srgb, rgb(var(--gris-500)) 22%, var(--blanc))', borderLeft: '1px solid var(--blanc)', borderRight: '1px solid var(--blanc)' }} />))}
      <div className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize z-10 hover:bg-[color:var(--c-principal)]/20" onPointerDown={onDebut} />
      <div className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize z-10 hover:bg-[color:var(--c-principal)]/20" onPointerDown={onFin} />
      <div className="relative z-[1] px-2 py-1 text-second leading-tight text-[color:var(--c-principal)]">
        <div className="flex items-center gap-1.5 min-w-0">
          <b className="flex-none">{nomUE(u)}</b>
          <span className="truncate text-slate-600">{u.ue_nom}</span>
          {u.stage && u.stage_bloquant && <span className="flex-none px-1.5 rounded-pastille text-mention font-semibold text-white" style={{ background: 'rgb(var(--gris-600))' }}>bloquant</span>}
          {pendantStage && <span className="flex-none px-1.5 rounded-pastille text-mention font-semibold text-white" style={{ background: 'var(--c-refuse)' }} title="Cette UE a cours pendant un stage bloquant">pendant le stage</span>}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
          <span>{u.ue_niv} · {dossier} p. · {(u.cours || []).length} cours · <b title={u.etudiants_selon === 'groupes' ? 'Compté dans la répartition des groupes' : 'Compté dans les inscriptions'}>{u.nb_etudiants ?? '—'} étudiant{u.nb_etudiants === 1 ? '' : 's'}</b></span>
          {!posee && <span className="px-1.5 rounded-pastille text-mention font-semibold text-white" style={{ background: 'var(--c-attente)' }}>dates à poser</span>}
          {!u.stage && <span className="px-1.5 rounded-pastille text-mention font-semibold text-white" style={{ background: remplies >= dossier && dossier ? 'var(--c-reussi)' : 'var(--c-attente)' }}>
            {remplies >= dossier && dossier ? 'grille complète' : `grille : ${remplies}/${dossier}`}</span>}
        </div>
        {/* LES COUCHES, DANS LE TEMPS : une ligne par cours, ses activités en barres
            posées sur leurs semaines — on les glisse, on tire leurs bords. */}
        {couches && (
          <div className="mt-1">
            {couches.map(({ c, lignes }) => {
              const s = arrondi(sommeEtudiant(c)), dp = Number(c.cours_per) || 0, n = span.a - span.de + 1;
              return (
                <div key={c.cours_code}>
                  <div className="h-[15px] text-mention leading-[15px] flex gap-1.5">
                    <b>{c.cours_code}</b><span className="tabular-nums" style={{ color: s >= dp ? 'var(--c-reussi)' : 'var(--c-attente)' }}>{s}/{dp} p.</span>
                    {!(c.activites || []).length && <span className="text-slate-400">à découper — dans la structure de l’UE</span>}
                    {peutEcrire && (c.activites || []).length > 1 && <>
                      <button className="ml-1 px-1.5 rounded-pastille border border-slate-300 bg-white text-mention leading-[13px] hover:border-[color:var(--c-principal)]"
                        onPointerDown={ev => ev.stopPropagation()} onDoubleClick={ev => ev.stopPropagation()} onClick={() => onArranger(c, 'suite')}
                        title="Enchaîner les activités dans l’ordre de la structure, l’évaluation en dernier ; les activités cochées forment un bloc en parallèle">⇢ à la suite{(coches[`${u.cle}#${c.cours_code}`] || []).length > 1 ? ` (${(coches[`${u.cle}#${c.cours_code}`] || []).length} en parallèle)` : ''}</button>
                      <button className="px-1.5 rounded-pastille border border-slate-300 bg-white text-mention leading-[13px] hover:border-[color:var(--c-principal)]"
                        onPointerDown={ev => ev.stopPropagation()} onDoubleClick={ev => ev.stopPropagation()} onClick={() => onArranger(c, 'parallele')}
                        title="Toutes les activités sur toute la période de l’UE">⇉ en parallèle</button></>}
                  </div>
                  {(lignes.length ? lignes : [[]]).map((l, li) => (
                    <div key={li} className="relative h-[19px] -mx-2">
                      {l.map(x => (
                        <div key={x.k} onPointerDown={ev => onActivite(ev, c, x.k, 'deplacer')} onDoubleClick={ev => ev.stopPropagation()}
                          className={`absolute top-[2px] h-[15px] rounded-pastille px-1.5 text-mention leading-[15px] text-white truncate ${peutEcrire ? 'cursor-grab' : ''}`}
                          style={{ left: `calc(${(x.de - span.de) / n * 100}% + 1px)`, width: `calc(${(x.fin - x.de + 1) / n * 100}% - 2px)`,
                            background: x.act.activite_id && /valuation/i.test(x.act.activite_nom || '') ? 'var(--c-attente)' : teinteCours(c.cours_code) }}
                          title={`${c.cours_code} — ${x.act.activite_nom || 'activité'} · ${arrondi(parEtudiant(x.act))} p. par étudiant${x.act.groupes > 1 ? `, ${x.act.groupes} groupes` : ''}\nGlisser : le déplacer ; tirer ses bords : l’allonger`}>
                          {peutEcrire && <span className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize" onPointerDown={ev => onActivite(ev, c, x.k, 'debut')} />}
                          {peutEcrire && (c.activites || []).length > 1 && (
                            <input type="checkbox" className="align-[-2px] mr-1 w-[11px] h-[11px] accent-white cursor-pointer" title="En parallèle : « à la suite » met les activités cochées ensemble"
                              checked={(coches[`${u.cle}#${c.cours_code}`] || []).includes(x.k)}
                              onPointerDown={ev => ev.stopPropagation()} onDoubleClick={ev => ev.stopPropagation()} onChange={() => onCocher(c, x.k)} />)}
                          {x.act.activite_nom || 'activité'} · {arrondi(parEtudiant(x.act))} p.{x.act.groupes > 1 ? ` ×${x.act.groupes}` : ''}
                          {peutEcrire && <span className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize" onPointerDown={ev => onActivite(ev, c, x.k, 'fin')} />}
                        </div>))}
                    </div>))}
                </div>);
            })}
          </div>)}
      </div>
    </div>
  );
}

/** Le nom d'une UE à l'écran : « UE 336 », « UE 336 · org 2 » quand elle est dédoublée. */
function nomUE(u) { return `${u.stage ? 'Stage' : 'UE'} ${u.ue_num}${u.nb_organisations > 1 ? ` · org ${u.num_organisation}` : ''}`; }

function ResumeUE({ u, semaines, peutEcrire, pendantStage, onStage, onConges, onOuvrir, onDedoubler, onRetirerOrg, cohortes = [], onCohorte }) {
  const dt = d => (d ? d.split('-').reverse().slice(0, 2).join('/') : '—');
  return (
    <div className="carte p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <b className="titre-carte">{nomUE(u)} — {u.ue_nom}</b>
        <span className="flex-1" />
        {/* LA COHORTE QU'ELLE SERT : sa classe se déduit du schéma de cette cohorte. */}
        {(u.nb_organisations > 1 || cohortes.length > 1) && (peutEcrire
          ? <label className="text-second text-slate-600 flex items-center gap-1" title="La cohorte que cette organisation sert. Sa classe (bloc) se lit dans le schéma de capitalisation de cette cohorte.">
              Cohorte
              <select className="controle" value={u.cohorte || 1} onChange={e => onCohorte(Number(e.target.value))}>
                {cohortes.map(c => <option key={c.numero} value={c.numero}>{c.nom}</option>)}
              </select>
            </label>
          : <span className="text-second text-slate-600">{cohortes.find(c => c.numero === (u.cohorte || 1))?.nom || `Cohorte ${u.cohorte || 1}`}</span>)}
        {u.hors_schema && <span className="text-second" style={{ color: 'var(--c-attente)' }} title="Ajoutez l'UE au schéma de cette cohorte (Schéma de capitalisation).">UE absente du schéma de cette cohorte</span>}
        {peutEcrire && <button className="bouton" onClick={onDedoubler} title="Une organisation de plus, avec ses propres dates (deux demi-promotions)">Dédoubler</button>}
        {peutEcrire && u.nb_organisations > 1 && u.num_organisation === u.nb_organisations && <button className="bouton" onClick={onRetirerOrg}>Retirer l’org {u.num_organisation}</button>}
        {!u.stage && <button className="bouton bouton-fort" onClick={onOuvrir}>Ouvrir la structure de l’{nomUE(u)}</button>}
      </div>
      <div className="text-second text-slate-600">
        {u.planifiee ? `Du ${dt(u.date_debut)} au ${dt(u.date_fin)}` : 'Dates à poser : glissez la tuile, ou tirez ses bords'} · {u.ue_niv} · <b>{u.nb_etudiants ?? '—'} étudiant{u.nb_etudiants === 1 ? '' : 's'}</b> ({u.etudiants_selon === 'groupes' ? 'selon les groupes' : 'selon les inscriptions'}) ·{' '}
        {(u.cours || []).map(c => `${c.cours_code} : ${arrondi(sommeEtudiant(c))}/${c.cours_per}`).join(' · ')}
      </div>
      {u.stage && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!u.stage_bloquant} disabled={!peutEcrire} onChange={onStage} />
          Stage bloquant : aucun cours du bloc pendant ses semaines
        </label>)}
      {!u.stage && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!u.cours_pendant_conges} disabled={!peutEcrire} onChange={onConges} />
          Donner cours pendant les congés — la tuile n’est plus coupée aux vacances, et la simulation peut y placer des séances
        </label>)}
      {pendantStage && <div className="text-second" style={{ color: 'var(--c-refuse)' }}>Cette UE a cours pendant un stage bloquant : la simulation n’y placera rien ces semaines-là.</div>}
    </div>
  );
}

/* LA RANGÉE DE VERRES : de petits verres à la MÊME échelle, pour comparer ; on en
   ajoute, on en retire, on les glisse pour changer leur ordre, les flèches les
   font défiler ; un clic ouvre le verre en grand, dessous. */
const PAR_ECRAN = 5;
function Rangee({ ues, rangee, setRangee, actif, onChoisir, debut, setDebut }) {
  const [prise, setPrise] = useState(null);
  const liste = rangee.map(n => ues.find(u => u.cle === n)).filter(Boolean);
  const plein = u => (u.cours || []).reduce((t, c) => t + Math.max((Number(c.cours_per) || 0) + (Number(c.autonomie_placee) || 0), sommeEtudiant(c)), 0);
  const max = Math.max(1, ...liste.map(plein));
  const px = 150 / max;
  const d = Math.max(0, Math.min(debut, Math.max(0, liste.length - PAR_ECRAN)));
  const vus = liste.slice(d, d + PAR_ECRAN);
  const deplacer = (de, vers) => { const l = [...rangee]; const [x] = l.splice(de, 1); l.splice(vers, 0, x); setRangee(l); };
  return (
    <div className="carte p-3">
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <b className="titre-carte">Structures côte à côte</b>
        <span className="text-second text-slate-500">même échelle pour comparer · glisser une structure change l’ordre · clic : l’ouvrir dessous</span>
        <span className="flex-1" />
        <select className="controle !h-8 text-second" value="" onChange={e => { const n = e.target.value; if (n) setRangee([...rangee, n]); }}>
          <option value="">+ Ajouter une UE…</option>
          {ues.filter(u => !rangee.includes(u.cle)).map(u => <option key={u.cle} value={u.cle}>{nomUE(u)} — {String(u.ue_nom || '').slice(0, 40)}</option>)}
        </select>
        <button className="bouton !h-8" onClick={() => setRangee(ues.map(u => u.cle))}>Toutes les UE du bloc</button>
      </div>
      <div className="flex items-end gap-2">
        <button className="bouton !h-8 !px-2 self-center" disabled={d <= 0} onClick={() => setDebut(d - 1)} aria-label="Précédents"><IconChevronLeft size={14} /></button>
        <div className="flex-1 grid gap-3" style={{ gridTemplateColumns: `repeat(${PAR_ECRAN}, minmax(0,1fr))` }}>
          {vus.map((u, i) => {
            const idx = d + i;
            return (
              <div key={u.cle} draggable onDragStart={() => setPrise(idx)} onDragOver={e => e.preventDefault()}
                onDrop={() => { if (prise != null && prise !== idx) deplacer(prise, idx); setPrise(null); }}
                onClick={() => onChoisir(u.cle)}
                className={`relative flex flex-col items-center gap-1 rounded-tuile p-1.5 cursor-pointer ${u.cle === actif ? 'bg-[color:var(--c-principal)]/10 ring-2 ring-[color:var(--c-principal)]/40' : 'hover:bg-slate-50'}`}>
                <button className="absolute right-1 top-0.5 text-slate-400 hover:text-slate-700 text-sm" title="Retirer de la rangée"
                  onClick={ev => { ev.stopPropagation(); setRangee(rangee.filter(n => n !== u.cle)); }} aria-label="Retirer"><IconX size={13} /></button>
                {/* Les fonds alignés : le verre se pose au bas d'une hauteur commune. */}
                <div className="h-[156px] flex items-end justify-center"><VerreMini u={u} px={px} /></div>
                <b className="text-second">{nomUE(u)}</b>
                <span className="text-mention text-slate-600 tabular-nums">{u.nb_etudiants ?? '—'} étudiant{u.nb_etudiants === 1 ? '' : 's'}</span>
                <span className="text-mention text-slate-500 text-center leading-tight line-clamp-2">{u.ue_nom}</span>
              </div>);
          })}
        </div>
        <button className="bouton !h-8 !px-2 self-center" disabled={d + PAR_ECRAN >= liste.length} onClick={() => setDebut(d + 1)} aria-label="Suivants"><IconChevronRight size={14} /></button>
      </div>
    </div>
  );
}
function VerreMini({ u, px }) {
  return (
    <div className="w-[96px] flex flex-col-reverse p-[2px] rounded-carte border-2" style={{ borderColor: 'var(--c-principal)', background: 'color-mix(in srgb, var(--c-principal) 6%, var(--blanc))' }}>
      {(u.cours || []).map(c => {
        const dp = Number(c.cours_per) || 0, aut = Number(c.autonomie_placee) || 0, s = sommeEtudiant(c), manque = dp + aut - s;
        return (
          <div key={c.cours_code} className="flex flex-col-reverse border-t border-dashed border-slate-400" style={{ height: Math.max(dp + aut, s) * px }} title={`${c.cours_code} : ${arrondi(s)}/${dp} p.`}>
            {(c.activites || []).map((a, k) => estHors(a) ? null : (
              <div key={k} className="flex gap-px flex-none border-t border-white" style={{ height: parEtudiant(a) * px }}>
                {Array.from({ length: Math.min(12, a.groupes || 1) }, (_, g) => (
                  <div key={g} className="flex-1" style={{ background: k % 2 ? `color-mix(in srgb, ${teinteCours(c.cours_code)} 72%, var(--blanc))` : teinteCours(c.cours_code) }} />))}
              </div>))}
            {manque > 0 && <div className="flex-none" style={{ height: manque * px, background: HACHURE }} />}
          </div>);
      })}
    </div>
  );
}

/* LE VERRE — au dernier zoom seulement. On le remplit par glisser-déposer. */
export function Verre({ u, types, annee, section, peutEcrire, onRetour, onAnnee, onEnregistre, sansRetour = false, etape = null }) {
  const [cours, setCours] = useState(() => (u.cours || []).map(c => { const acts = (c.activites || []).map(a => ({ ...a, groupes: Math.max(1, Number(a.groupes) || 1) })); return { ...c, activites: etape != null ? evalEnHaut(acts) : acts }; }));
  const [choix, setChoix] = useState(null);           // { c, k }
  const [bulle, setBulle] = useState(null);           // { ci, k, x, y, mode } — la bulle des groupes
  const [modifies, setModifies] = useState(() => new Set());
  const [enCours, setEnCours] = useState(false);
  const [cible, setCible] = useState(null);
  /* LES DEUX VERRES. Le verre de gauche = ce que vit UN étudiant ; celui de droite = les groupes,
     effectif ÷ la plus petite capacité (local, taille max de l'activité, plafond du cours), règle `groupesPour`. */
  const [simu, setSimu] = useState(null);           // { locaux: [{id, libelle, capacite}], effectif, selon }
  const [effSaisi, setEffSaisi] = useState('');
  useEffect(() => {
    let vivant = true;
    const q = `section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`;
    const lire = url => fetch(url, { headers: authHeaders() }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    /* L'EFFECTIF DU VERRE EST CELUI DE LA SIMULATION (étape 3) : un nombre posé pour l'UE, sinon l'estimé de la projection
       — nouveaux prévus (ou venus du bloc d'avant) + reprises et doubleurs —, sinon les nouveaux du bloc, sinon les inscrits. */
    Promise.all([lire(`/api/grille/simulateur?${q}`), lire(`/api/grille/projection?${q}`)]).then(([j, pj]) => {
        if (!vivant) return;
        const eff = j?.effectifs || {};
        const pu = (pj?.ues || []).find(x => Number(x.ue_num) === Number(u.ue_num));
        const pose = eff[`ue:${u.ue_num}`], estime = pu?.estimation ?? null, blocN = eff[u.ue_niv];
        const prevu = pose ?? estime ?? blocN;
        const parts = pu && pu.estimation != null ? { entrants: pu.entrants, doubleurs: pu.doubleurs, entree: pu.bloc === pj?.bloc_entree } : null;
        setSimu({ locaux: Array.isArray(j?.types) ? j.types : [], salles: Array.isArray(j?.salles) ? j.salles : [], effectif: prevu ?? u.nb_etudiants ?? 0,
          selon: pose != null && Number(pose) !== Number(estime) ? 'posé pour l’UE' : estime != null ? 'estimé' : blocN != null ? 'nouveaux du bloc' : u.etudiants_selon === 'groupes' ? 'répartis dans les groupes' : 'inscrits',
          parts: pose == null || Number(pose) === Number(estime) ? parts : null, estime });
      });
    return () => { vivant = false; };
  }, [section, annee, u.ue_num]); // eslint-disable-line react-hooks/exhaustive-deps
  const effectif = Number(simu?.effectif) || 0;
  const capLocal = id => Number((simu?.locaux || []).find(t => Number(t.id) === Number(id))?.capacite) || 0;
  // Un local précis : ses places font la capacité ; sinon celle du type.
  const salleDe = a => (a.local_nom ? (simu?.salles || []).find(x => x.nom === a.local_nom) : null);
  const capDe = a => (a.local_nom ? Number(salleDe(a)?.places) || 0 : capLocal(a.type_local_id));
  const aCritere = (a, c) => capDe(a) > 0 || Number(a.max_groupe) > 0 || Number(c?.plafond_groupe) > 0;
  const calculGroupes = (a, c) => groupesPour(effectif, capDe(a), a.max_groupe, c?.plafond_groupe);
  // Le nombre retenu : forcé, sinon le calcul ; sans taille ni local, ce qui était posé (rien n'est inventé).
  const groupesVoulus = (a, c) => Number(a.groupes_force) > 0 ? Number(a.groupes_force) : aCritere(a, c) ? calculGroupes(a, c) : Math.max(1, Number(a.groupes) || 1);
  const poserGroupes = (a, c) => { const g = groupesVoulus(a, c); return g === a.groupes ? a : { ...a, periodes: parEtudiant(a) * g, groupes: g }; };
  // Les groupes suivent le calcul dès que l'effectif est connu : ce qui change se dit, et s'enregistre.
  const [recalcules, setRecalcules] = useState(0);
  useEffect(() => {
    if (!simu) return;
    let n = 0; const touches = new Set();
    setCours(cs => cs.map((c, ci) => ({ ...c, activites: c.activites.map(a => { const b = poserGroupes(a, c); if (b !== a) { n++; touches.add(ci); } return b; }) })));
    if (touches.size) { setModifies(m => new Set([...m, ...touches])); setRecalcules(n); }
  }, [simu]); // eslint-disable-line react-hooks/exhaustive-deps
  async function poserEffectif() {
    const v = String(effSaisi).trim();
    if (v === '' || !(Number(v) >= 0)) return;
    try {
      const r = await fetch('/api/grille/simulateur/effectifs', { method: 'PUT', headers: authHeaders(),
        body: JSON.stringify({ annee, section, effectifs: { [`ue:${u.ue_num}`]: Math.round(Number(v)) } }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setSimu(x => ({ ...x, effectif: Math.round(Number(v)), selon: 'posé pour l’UE', parts: null })); setEffSaisi('');
    } catch (e) { await informer(`❌ ${e.message}`); }
  }
  /* LA BARRE NE PORTE QUE LES ACTIVITÉS COURANTES : la liste de la maison en
     compte soixante-dix, rôles administratifs compris. Les autres se tirent
     d'un menu et rejoignent la barre le temps du travail. */
  const COURANTES = /^(théorie|exercices|travaux pratiques|laboratoire|stage|séminaire|clinique|atelier)\b/i;
  const [ajoutees, setAjoutees] = useState([]);
  const barre = types.filter(t => (COURANTES.test(t.libelle || '') && !t.section) || ajoutees.includes(String(t.id)))
    .concat(types.filter(t => t.role === 'evaluation').slice(0, 1))
    .filter((t, i, l) => l.findIndex(x => x.id === t.id) === i);
  /* LA BURETTE DE L'UE : l'autonomie que le dossier
     donne à l'unité, pleine au départ, qui se vide quand un cours en prend pour
     contenir ce qui déborde. La capacité d'un cours, c'est ses périodes du
     dossier plus l'autonomie qu'il a prise (grille_cours.autonomie_placee). */
  const autonomieUE = Number((u.cours || []).find(c => c.ue_autonomie != null)?.ue_autonomie) || 0;
  const autonomiePrise = cours.reduce((t, c) => t + (Number(c.autonomie_placee) || 0), 0);
  const autonomieReste = arrondi(autonomieUE - autonomiePrise);
  const capacite = c => (Number(c.cours_per) || 0) + (Number(c.autonomie_placee) || 0);
  const total = cours.reduce((t, c) => t + Math.max(capacite(c), sommeEtudiant(c)), 0);
  // Plus bas : 380 px pour toute l'UE, entre 2,4 et 4 px par période.
  const PX = Math.max(2.4, Math.min(4, 380 / Math.max(1, total)));
  /* LA BURETTE SE VIDE TOUTE SEULE. Après chaque geste, ce qui
     dépasse le dossier se prend dans l'autonomie de l'UE, autant qu'il en reste ;
     quand le cours redescend, la burette se remplit d'autant. */
  const [avis, setAvis] = useState(null);
  // Le suivi pédagogique (encadrement 96) déjà posé pour l'UE : il comble ce que le plafond de l'autonomie retire.
  const [suivi, setSuivi] = useState({ periodes: 0, organisation: null });
  const lireSuivi = () => fetch(`/api/grille/suivi-pedagogique?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}&ue_num=${u.ue_num}`, { headers: authHeaders() })
    .then(r => (r.ok ? r.json() : null)).then(j => j && setSuivi(j)).catch(() => {});
  useEffect(() => { lireSuivi(); }, [u.ue_num, section, annee]); // eslint-disable-line react-hooks/exhaustive-deps
  // À l'ouverture, un cours qui déborde déjà puise aussitôt dans la burette (et le dit).
  useEffect(() => {
    cours.forEach((c, ci) => {
      const besoin = Math.max(0, arrondi(sommeEtudiant(c) - (Number(c.cours_per) || 0)));
      if (besoin > (Number(c.autonomie_placee) || 0)) changer(ci, x => x);
      // Une activité hors du dossier ne puise plus dans l'autonomie : ce qu'elle avait pris revient à l'UE.
      else if (c.activites.some(estHors) && besoin < (Number(c.autonomie_placee) || 0)) changer(ci, x => x);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* LA RÈGLE DE L'AUTONOMIE DES PROFESSEURS (Charles), écrite une fois — jauge, calcul affiché, refus.
     Le dossier : des cours A, B, C (leurs périodes) et l'autonomie X. Le multiple d'un cours = ses périodes organisées (professeurs,
     tous groupes, hors autonomie) ÷ ses périodes du dossier, un entier.
     — maximum = X + pour chaque cours multiplié, 20 % de ce qu'il ajoute, autonomie comprise (un quart de ses périodes) × (multiple − 1) ;
       au-delà, le manque se comble par du suivi pédagogique (encadrement 96, dans l'organisation d'encadrement) ;
     — minimum = X × le plus petit multiple : tant qu'un cours reste simple, on peut rester à X ; dès que TOUS les cours sont
       multipliés, l'autonomie DOIT l'être ;
     — placée = l'autonomie de chaque cours × les groupes de l'activité qui la porte (la couche du haut). */
  const regleAutProf = liste => {
    const actsTemps = c => c.activites.filter(a => !estHors(a) && parEtudiant(a) > 0);
    const porteuse = c => { const l = c.activites.filter(a => !estHors(a)); return l[l.length - 1]; };
    const autProf = c => (Number(c.autonomie_placee) || 0) * Math.max(1, Number(porteuse(c)?.groupes) || 1);
    /* L'ÉVALUATION ET LA REMÉDIATION NE SE DÉDOUBLENT PAS FORCÉMENT : le multiple se lit sur la part enseignée du cours. */
    const fixe = a => estEvalM(a) || a.nature === 'remediation' || /rem[ée]diation/i.test(a.activite_nom || '');
    const coursProf = c => actsTemps(c).filter(a => !fixe(a)).reduce((x, a) => x + (Number(a.periodes) || 0), 0) - autProf(c);
    const baseEnseignee = c => Math.max(1, Number(c.cours_per) - actsTemps(c).filter(fixe).reduce((x, a) => x + parEtudiant(a), 0));
    const avecDp = liste.filter(c => Number(c.cours_per) > 0);
    const dossier = avecDp.reduce((t, c) => t + Number(c.cours_per), 0) || 1;
    const parCours = avecDp.map(c => { const dp = Number(c.cours_per), r = coursProf(c) / baseEnseignee(c);
      const m = Math.max(1, Math.floor(r + 0.001));
      /* LA PART D'UN COURS : 20 % de ce qu'on ajoute, autonomie comprise — un quart des périodes du cours, par multiple en plus.
         Ce que l'autonomie posée dépasse se comble par du suivi pédagogique (encadrement 96). */
      return { code: c.cours_code, dp, m, entier: Math.abs(r - Math.round(r)) < 0.01, part: arrondi(dp / 4) }; });
    const mMin = parCours.length ? Math.min(...parCours.map(x => x.m)) : 1;
    const v = arrondi(liste.reduce((t, c) => t + autProf(c), 0));
    const min = arrondi(autonomieUE * mMin);
    const max = arrondi(autonomieUE + parCours.reduce((t, x) => t + x.part * (x.m - 1), 0));
    return { mMin, v, min, max, porteuse, parCours };
  };
  const changer = (ci, f, opts = {}) => {
    setCours(cs => {
      const next = cs.map((c, i) => { if (i !== ci) return c; const x = f(c); return etape != null && x !== c ? { ...x, activites: evalEnHaut(x.activites) } : x; });
      const c = next[ci], avant = Number(cs[ci]?.autonomie_placee) || 0;
      const autres = next.reduce((t, x, i) => t + (i === ci ? 0 : Number(x.autonomie_placee) || 0), 0);
      const besoin = Math.max(0, arrondi(sommeEtudiant(c) - (Number(c.cours_per) || 0)));
      const prise = arrondi(Math.min(besoin, Math.max(0, autonomieUE - autres)));
      /* QUAND IL N'Y EN A PLUS, IL N'Y EN A PLUS : un
         geste qui ferait déborder le cours au-delà de la burette est refusé. Seul un
         cours qui déborde déjà (enregistré ainsi) reste tel quel, signalé. */
      const avantBesoin = Math.max(0, arrondi(sommeEtudiant(cs[ci]) - (Number(cs[ci].cours_per) || 0)));
      if (besoin > prise && besoin > avantBesoin) {
        const dispo = arrondi(Math.max(0, autonomieUE - autres));
        setAvis(dispo > 0 ? `L’autonomie de l’UE n’a plus que ${dispo} p. : ${c.cours_code} ne peut pas dépasser ${arrondi((Number(c.cours_per) || 0) + prise)} p.`
          : `L’autonomie de l’UE est épuisée : ${c.cours_code} ne peut pas dépasser ${arrondi((Number(c.cours_per) || 0) + prise)} p.`);
        return cs;
      }
      next[ci] = { ...c, autonomie_placee: prise };
      /* L'AUTONOMIE DES PROFESSEURS NE DÉPASSE PAS SON MAXIMUM : un geste qui la ferait passer au-delà (plus de groupes sur l'activité
         qui porte l'autonomie, plus d'autonomie) est refusé ; une situation déjà au-delà se corrige en descendant. */
      /* Multiplier les groupes multiplie les heures, autonomie comprise : ce geste-là n'est jamais refusé. */
      /* Placer l'autonomie de l'UE n'est jamais refusé : un dépassement du maximum des professeurs se signale (jauge en rouge). */
      let alerteMax = null;
      if (autonomieUE > 0 && !opts.groupes) {
        const r0 = regleAutProf(cs), r1 = regleAutProf(next);
        if (r1.v > r1.max + 0.25 && r1.v > r0.v + 0.01)
          alerteMax = `Attention : l’autonomie des professeurs passe à ${r1.v} p., au-delà de son maximum de ${r1.max} p. (l’autonomie du dossier, plus la part de chaque cours multiplié). Réduisez les groupes de l’activité qui porte l’autonomie si ce n’est pas voulu.`;
      }
      if (alerteMax) { setAvis(alerteMax); return next; }
      if (prise > avant) setAvis(`Attention : ${c.cours_code} dépasse son dossier — je prends ${prise} p. dans l’autonomie de l’UE.${besoin > prise ? ` Il en manque encore ${arrondi(besoin - prise)} : l’autonomie de l’UE est épuisée.` : ''}`);
      else if (prise < avant) setAvis(`${c.cours_code} redescend : ${arrondi(avant - prise)} p. d’autonomie reviennent à l’UE.`);
      else if (besoin > prise) setAvis(`Attention : ${c.cours_code} dépasse son dossier de ${arrondi(besoin - prise)} p. et l’autonomie de l’UE est épuisée.`);
      return next;
    });
    setModifies(m => new Set(m).add(ci));
  };
  const teinteCouche = (c, k) => { const base = teinteCours(c.cours_code); return k % 2 ? `color-mix(in srgb, ${base} 72%, var(--blanc))` : base; };

  /* L'AUTONOMIE NE SE PERD PAS EN SILENCE. À
     l'enregistrement, s'il en reste dans la burette, on décide — dans l'UE, à qui
     elle appartient : la répartir sur ses activités, en faire une activité, ou la
     mettre de côté volontairement, avec un motif. Le laboratoire montre ce qui est
     mis de côté au niveau de la section. */
  const recalerAutonomie = liste => {
    let dispo = autonomieUE;
    return liste.map(c => {
      const besoin = Math.max(0, arrondi(sommeEtudiant(c) - (Number(c.cours_per) || 0)));
      const prise = arrondi(Math.min(besoin, Math.max(0, dispo))); dispo -= prise;
      return { ...c, autonomie_placee: prise };
    });
  };
  /** Le corps envoyé à PUT /api/grille/cours pour un cours du verre. */
  const corpsCours = c0 => { const c = modeDeduit(c0); return ({
          annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation || 1, cours_code: c.cours_code,
          date_debut: c.date_debut || null, date_fin: c.date_fin || null, autonomie_placee: c.autonomie_placee || 0, evaluation_mode: c.evaluation_mode || 'examen',
          activites: c.activites.map(a => ({ id: a.id || undefined, activite_id: a.activite_id, periodes: a.periodes, groupes: a.groupes, vu_etudiant: a.vu_etudiant !== 0,
            date_debut: a.date_debut || null, date_fin: a.date_fin || null, nature: a.nature || null, type_local_id: a.type_local_id || null, local_nom: a.local_nom || null, max_groupe: a.max_groupe || null,
            groupes_force: Number(a.groupes_force) > 0 ? Number(a.groupes_force) : null, local_choisi: !!a.local_choisi,
            ...(a.autonomie !== undefined && a.autonomie !== null ? { autonomie: !!Number(a.autonomie) } : {}) })) }); };
  /* UNE ÉVALUATION À 0 PÉRIODE EST CONTINUE, dans le temps du cours ; avec des périodes, elle ne l'est plus seule. */
  const modeDeduit = c => { const ev = c.activites.find(estEvalA); if (!ev) return c;
    return !(parEtudiant(ev) > 0) ? { ...c, evaluation_mode: 'continue' } : c; };
  async function enregistrer() {
    let liste = cours, aEcrire = new Set(modifies), reserve = null;
    if (autonomieReste > 0) {
      const v = await choisir({ titre: `${nomUE(u)} — autonomie non utilisée`,
        message: `Vous n’avez pas utilisé toute l’autonomie de cette UE : il reste ${autonomieReste} p. d’autonomie à placer. Toute l’autonomie doit être dépensée. Que fait-on de ce reste ?`,
        choix: [
          { valeur: 'repartir', libelle: 'La répartir sur les activités de l’UE', aide: 'Chaque activité grandit au prorata de ses périodes.' },
          { valeur: 'activite', libelle: 'En faire une activité de l’UE', aide: 'Une remédiation, par exemple, dans le cours de votre choix.' },
          { valeur: 'reserver', libelle: 'La mettre de côté, volontairement', aide: 'Elle reste rattachée à l’UE ; le laboratoire la montre au niveau de la section. Un motif est demandé.' },
        ] });
      if (!v) return;
      if (v === 'repartir') {
        const tot = cours.reduce((t, c) => t + sommeEtudiant(c), 0) || 1;
        let donne = 0, plusGrande = null;
        liste = cours.map((c, ci) => ({ ...c, activites: c.activites.map((a, k) => { if (estHors(a)) return a;
          const p = parEtudiant(a), plus = Math.floor(autonomieReste * p / tot * 2) / 2;
          donne += plus;
          if (!plusGrande || p > plusGrande.p) plusGrande = { ci, k, p };
          return { ...a, periodes: (p + plus) * (a.groupes || 1) };
        }) }));
        // Ce que les arrondis laissent va à la plus grande activité : la burette se vide exactement.
        const solde = arrondi(autonomieReste - donne);
        if (solde > 0 && plusGrande) {
          const a = liste[plusGrande.ci].activites[plusGrande.k];
          liste[plusGrande.ci].activites[plusGrande.k] = { ...a, periodes: (parEtudiant(a) + solde) * (a.groupes || 1) };
        }
        liste = recalerAutonomie(liste);
        cours.forEach((_, i) => aEcrire.add(i));
      } else if (v === 'activite') {
        const ci = cours.length === 1 ? 0 : await choisir({ titre: 'Dans quel cours ?', message: `L’activité prendra ${autonomieReste} p.`,
          choix: cours.map((c, i) => ({ valeur: i, libelle: `${c.cours_code} — ${String(c.cours_nom || '').slice(0, 50)}` })) });
        if (ci == null) return;
        const t = types.find(x => /remédiation|remediation/i.test(x.libelle || '')) || types[0];
        liste = recalerAutonomie(cours.map((c, i) => (i !== Number(ci) ? c : { ...c,
          activites: [...c.activites, { activite_id: t?.id, activite_nom: t?.libelle || 'Remédiation', periodes: autonomieReste, groupes: 1, vu_etudiant: 1 }] })));
        aEcrire.add(Number(ci));
      } else {
        const motif = await saisir({ titre: 'Mettre l’autonomie de côté', message: `Pourquoi met-on ${autonomieReste} p. d’autonomie de côté ?`, obligatoire: true, multiligne: true });
        if (!motif) return;
        reserve = { autonomie_reservee: autonomieReste, autonomie_motif: motif };
      }
      setCours(liste);
    } else if (Number(u.autonomie_reservee) > 0) reserve = { autonomie_reservee: 0 };
    setEnCours(true);
    try {
      if (reserve) {
        const r = await fetch('/api/grille/ue', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ annee_scolaire: annee, section, ue_num: u.ue_num, num_organisation: u.num_organisation || 1, ...reserve }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      }
      for (const ci of aEcrire) {
        const c = liste[ci];
        const r = await fetch('/api/grille/cours', { method: 'PUT', headers: authHeaders(), body: JSON.stringify(corpsCours(c)) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
        if (j.repli?.applique) await informer(`${c.cours_code} : un cours ne s’enregistre pas vide — il revient à son contenu du dossier, ${j.repli.periodes} périodes de matière.`);
      }
      setModifies(new Set());
      await onEnregistre();
    } catch (e) { await informer(`❌ ${e.message}`); } finally { setEnCours(false); }
  }

  /* GLISSER UNE ACTIVITÉ POSE LES QUESTIONS DANS L'ORDRE : réduit-elle la précédente ? de combien ? sinon, quelle place prend-
     elle ? et si le verre déborde, prend-on de l'autonomie dans l'UE ? combien ? */
  async function deposer(ci, typeId) {
    const t = types.find(x => String(x.id) === String(typeId));
    if (!t) return;
    const c = cours[ci], g = estGroupes(t.libelle) ? 4 : 1;
    const cap = capacite(c), s = sommeEtudiant(c), libre = arrondi(cap - s);
    const prev = c.activites[c.activites.length - 1], pPrev = prev ? arrondi(parEtudiant(prev)) : 0;
    const titre = `${t.libelle} dans ${c.cours_code}`;
    // ÉTAPE 1, LES ACTIVITÉS SANS TEMPS : rien n'est demandé, le temps se règle à l'étape 2.
    if (etape === 1) {
      changer(ci, cc => ({ ...cc, activites: [...cc.activites, { activite_id: t.id, activite_nom: t.libelle, activite_role: t.role || null, periodes: 0, groupes: g, vu_etudiant: 1,
        ...((t.role === 'evaluation' || /valuation/i.test(t.libelle || '')) ? { nature: 'evaluation' } : /rem[ée]diation/i.test(t.libelle || '') ? { nature: 'remediation' } : {}) }] }));
      setChoix({ c: ci, k: c.activites.length });
      return;
    }
    /* L'ÉVALUATION NE POSE AUCUNE QUESTION AU DÉPÔT : elle entre à 4 périodes, prises sur l'activité la plus longue du cours,
       et tout le reste se règle dessous, dans le cadre de l'évaluation. */
    if (t.role === 'evaluation' || /valuation/i.test(t.libelle || '')) {
      const nv = { activite_id: t.id, activite_nom: t.libelle, activite_role: t.role || null, periodes: 0, groupes: 1, vu_etudiant: 1, nature: 'evaluation' };
      changer(ci, cc => ({ ...cc, activites: compenser([...cc.activites, nv], cc.activites.length, 4) }));
      setChoix({ c: ci, k: c.activites.length });
      return;
    }
    let reduire = false;
    if (prev && t.role !== 'hors') {
      reduire = await demander({ titre, message: `Cette activité réduit-elle la place de la précédente (« ${prev.activite_nom || 'activité'} », ${pPrev} p.) ?`,
        confirmer: 'Oui, elle la réduit', annuler: 'Non, elle s’ajoute' });
    }
    // L'ÉVALUATION VAUT 4 PÉRIODES PAR DÉFAUT.
    const estEval = t.role === 'evaluation' || /valuation/i.test(t.libelle || '');
    const brut = await saisir({ titre, valeur: String(estEval ? 4 : reduire ? Math.max(1, Math.round(pPrev / 2)) : Math.max(1, libre > 0 ? libre : 4)),
      message: t.role === 'hors' ? 'Hors du dossier : elle compte pour le professeur, pas dans le cours ni dans l’autonomie de l’UE. Combien de périodes par étudiant ?'
        : (estEval ? 'Par défaut : 4 périodes. ' : '') + (reduire ? `Quelle place prend-elle, en périodes par étudiant ? « ${prev.activite_nom || 'activité'} » en a ${pPrev}.`
        : `Combien de périodes par étudiant prend-elle ? ${libre > 0 ? `Il reste ${libre} p. dans le cours.` : 'Le cours est déjà plein.'}`) });
    if (brut == null) return;
    const x = arrondi(Number(String(brut).replace(',', '.')));
    if (!(x > 0)) { await informer('Il faut un nombre de périodes plus grand que zéro.'); return; }
    /* L'ÉVALUATION ENTRE DANS CHAQUE COURS :
       quand la précédente est trop petite pour céder la place, on ne refuse plus — on propose de la remplacer, ou d'ajouter sans
       réduire (le cours dépasse, et le dépassement se lit comme d'habitude). */
    let remplacer = false;
    if (reduire && x >= pPrev) {
      remplacer = await demander({ titre, message: `« ${prev.activite_nom || 'activité'} » n’a que ${pPrev} p. et la nouvelle en prend ${x}. Remplacer « ${prev.activite_nom || 'activité'} » par « ${t.libelle} », ou ajouter « ${t.libelle} » sans réduire ?`,
        confirmer: 'Remplacer', annuler: 'Ajouter sans réduire' });
      reduire = false;
    }
    changer(ci, cc => ({ ...cc,
      activites: [...cc.activites.filter((a, i) => !(remplacer && i === cc.activites.length - 1)).map((a, i) => (reduire && i === cc.activites.length - 1 ? { ...a, periodes: (parEtudiant(a) - x) * (a.groupes || 1) } : a)),
        poserGroupes({ activite_id: t.id, activite_nom: t.libelle, activite_role: t.role || null, periodes: x * g, groupes: g, vu_etudiant: 1, ...(estEval ? { nature: 'evaluation' } : {}) }, cc)] }));
    setChoix({ c: ci, k: remplacer ? c.activites.length - 1 : c.activites.length });
  }
  /* LES PÉRIODES DE L'ÉVALUATION se prennent sur l'activité d'enseignement la plus longue du cours (qui
     garde au moins une période) : le total du cours ne bouge pas. Sans place, le cours dépasse, et cela se lit comme d'habitude. */
  const estEvalA = a => a.nature === 'evaluation' || a.activite_role === 'evaluation';
  const estRemA = a => a.nature === 'remediation' || /rem[ée]diation/i.test(a.activite_nom || '');
  function compenser(acts, k, n) {
    const avant = parEtudiant(acts[k]), delta = arrondi(n - avant);
    let l = acts.map((a, i) => (i === k ? { ...a, periodes: n * (a.groupes || 1) } : a));
    if (delta > 0 || delta < 0) {
      let src = -1;
      l.forEach((a, i) => { if (i !== k && !estHors(a) && !estEvalA(a) && !estRemA(a) && (src < 0 || parEtudiant(a) > parEtudiant(l[src]))) src = i; });
      /* L'ÉVALUATION EST UNE PART DU COURS, JAMAIS DE L'AUTONOMIE : sans place sur l'activité la plus longue (qui garde une période),
         elle prend ce qu'il y a, au besoin 0 (continue). */
      if (src < 0) return delta > 0 ? acts.map((a, i) => (i === k ? { ...a, periodes: avant * (a.groupes || 1) } : a)) : l;
      const d = delta > 0 ? Math.min(delta, Math.max(0, parEtudiant(l[src]) - 1)) : delta;
      l = l.map((a, i) => (i === k ? { ...a, periodes: (avant + d) * (a.groupes || 1) } : i === src ? { ...a, periodes: (parEtudiant(a) - d) * (a.groupes || 1) } : a));
    }
    return l;
  }
  /* LE MODE ET LE TEMPS DE L'ÉVALUATION VONT ENSEMBLE : « continue » rend ses périodes à l'activité la plus longue (elle a lieu
     dans le temps du cours) ; revenir à un examen lui redonne 4 périodes, prises sur cette même activité. */
  function reglerMode(ci, m) {
    changer(ci, cc => {
      const k = cc.activites.findIndex(estEvalA);
      if (k < 0) return { ...cc, evaluation_mode: m };
      const src = sourceDe(cc.activites, k), p0 = parEtudiant(cc.activites[k]);
      if (src < 0) return { ...cc, evaluation_mode: m };
      const q0 = parEtudiant(cc.activites[src]);
      const d = m === 'continue' ? -p0 : p0 > 0 ? 0 : Math.max(0, Math.min(4, q0 - 1));
      if (!d) return { ...cc, evaluation_mode: m };
      return { ...cc, evaluation_mode: m, activites: cc.activites.map((a, i) => (i === k ? { ...a, periodes: (p0 + d) * (a.groupes || 1) } : i === src ? { ...a, periodes: (q0 - d) * (a.groupes || 1) } : a)) };
    });
  }
  /* DANS LA CONCEPTION EN ÉTAPES, TOUT S'ENREGISTRE SEUL, cours par cours, une seconde après le dernier geste.
     L'autonomie restante se décide à la synthèse. */
  const [etatAuto, setEtatAuto] = useState('');
  const aSauver = useRef(null);
  /* LUCIE 4 — LA PRÉPARATION MODIFIE LES ATTRIBUTIONS (2027-2028 et après) : après chaque enregistrement, les lignes de l'UE
     suivent le verre — un groupe nouveau reçoit sa ligne « à désigner », un groupe en trop encore « à désigner » est retiré.
     Seules la direction et le secrétariat écrivent les attributions. */
  const suivreAttributions = async () => {
    if (!(Number(String(annee).slice(0, 4)) >= 2027) || !passeRole(['admin', 'editeur'])) return '';
    try {
      const r = await fetch('/api/grille/vers-attributions', { method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ section, annee_scolaire: annee, ue_num: u.ue_num, simulation: false }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return '';
      const morceaux = [];
      if (j.ecrit) morceaux.push(`${j.ecrit} ligne${j.ecrit > 1 ? 's' : ''} « à désigner » ajoutée${j.ecrit > 1 ? 's' : ''}`);
      if (j.retire) morceaux.push(`${j.retire} groupe${j.retire > 1 ? 's' : ''} « à désigner » retiré${j.retire > 1 ? 's' : ''}`);
      const nommes = (j.a_retirer || []).reduce((t, l) => t + (l.nommes || 0), 0);
      if (nommes) morceaux.push(`${nommes} groupe${nommes > 1 ? 's' : ''} en trop déjà nommé${nommes > 1 ? 's' : ''} : à revoir dans Attributions`);
      return morceaux.length ? ` · attributions : ${morceaux.join(', ')}` : '';
    } catch { return ''; }
  };
  const ecrireModifies = async (liste, ids) => {
    for (const ci of ids) {
      const r = await fetch('/api/grille/cours', { method: 'PUT', headers: authHeaders(), body: JSON.stringify(corpsCours(liste[ci])) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    }
  };
  useEffect(() => {
    if (etape == null || !peutEcrire || !modifies.size) return;
    setEtatAuto('à enregistrer…');
    const ids = [...modifies], liste = cours;
    aSauver.current = { ids, liste };
    const t = setTimeout(async () => {
      aSauver.current = null;
      setEtatAuto('enregistrement…');
      try {
        await ecrireModifies(liste, ids);
        setModifies(m => { const s2 = new Set(m); ids.forEach(x => s2.delete(x)); return s2; });
        setEtatAuto(`✓ enregistré${await suivreAttributions()}`);
      } catch (e) { setEtatAuto(`❌ ${e.message}`); }
    }, 1000);
    return () => clearTimeout(t);
  }, [cours, modifies]); // eslint-disable-line react-hooks/exhaustive-deps
  // On quitte l'écran avant la seconde : ce qui attend part quand même.
  useEffect(() => () => { const x = aSauver.current; if (x) ecrireModifies(x.liste, x.ids).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* L'ÉVALUATION EST OBLIGATOIRE DANS CHAQUE COURS : il en manque une, une fenêtre la place (sans temps). */
  const demandeEval = useRef(false);
  useEffect(() => {
    if (etape == null || etape > 2 || !peutEcrire || demandeEval.current) return;
    const sans = cours.map((c, ci) => (c.activites.some(estEvalA) ? null : ci)).filter(x => x != null);
    const tEv = types.find(x => x.role === 'evaluation') || types.find(x => /valuation/i.test(x.libelle || ''));
    if (!sans.length || !tEv) return;
    demandeEval.current = true;
    (async () => {
      const noms = sans.map(ci => cours[ci].cours_code).join(', ');
      if (!(await demander({ titre: 'Chaque cours a son évaluation', message: `${sans.length > 1 ? 'Ces cours n’ont' : 'Ce cours n’a'} pas encore d’évaluation : ${noms}. Lucie la place${etape === 2 ? ' à 0 période (évaluation continue) ; donnez-lui son temps si c’est un examen' : ' ; son temps se règle à l’étape 2'}.`,
        confirmer: 'Placer l’évaluation', annuler: 'Plus tard' }))) return;
      sans.forEach(ci => changer(ci, cc => ({ ...cc, activites: [...cc.activites, { activite_id: tEv.id, activite_nom: tEv.libelle, activite_role: tEv.role || null, periodes: 0, groupes: 1, vu_etudiant: 1, nature: 'evaluation' }] })));
    })();
  }, [etape]); // eslint-disable-line react-hooks/exhaustive-deps
  /* ÉTAPE 2 : LA LIMITE ENTRE DEUX MODULES SE TIRE. Ce que l'activité du dessous gagne, celle du dessus le perd ;
     le total du cours ne bouge pas (une évaluation peut descendre à 0, elle devient continue). */
  function tirerLimite(ev, ci, k, k2) {
    if (!peutEcrire) return;
    ev.preventDefault(); ev.stopPropagation();
    const a0 = cours[ci].activites[k], b0 = cours[ci].activites[k2], y0 = ev.clientY, p0 = parEtudiant(a0), q0 = parEtudiant(b0);
    const bas = a => (estEvalA(a) ? 0 : 1);
    const mv = e => {
      let d = Math.round((y0 - e.clientY) / PX);
      d = Math.max(bas(a0) - p0, Math.min(q0 - bas(b0), d));
      changer(ci, c => ({ ...c, activites: c.activites.map((a, i) => (i === k ? { ...a, periodes: (p0 + d) * a.groupes } : i === k2 ? { ...a, periodes: (q0 - d) * a.groupes } : a)) }));
    };
    const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    setChoix({ c: ci, k });
  }
  /* UN NOMBRE TAPÉ NE VA PAS AU-DELÀ DE CE QUI EST PERMIS : les périodes du cours, plus l'autonomie que l'UE a encore.
     Au-delà, il est ramené au plafond et l'écran le dit ; le champ montre toujours ce qui est réellement posé. */
  /* Le plus que peut porter une activité : l'évaluation et la remédiation prennent sur l'activité la plus longue (qui garde une
     période) ; les autres, sur ce que le cours et l'autonomie restante de l'UE laissent. */
  const plafondDe = (ci, k) => {
    const c = cours[ci], a0 = c.activites[k], p0 = parEtudiant(a0);
    if (estEvalA(a0) || estRemA(a0)) { const src = sourceDe(c.activites, k); if (src >= 0) return arrondi(p0 + parEtudiant(c.activites[src]) - 1); }
    const autres = cours.reduce((t, x, i) => t + (i === ci ? 0 : Number(x.autonomie_placee) || 0), 0);
    return arrondi(p0 + Math.max(0, (Number(c.cours_per) || 0) + Math.max(0, autonomieUE - autres) - sommeEtudiant(c)));
  };
  const poserNombre = (ci, k, v, champ) => {
    const c = cours[ci], a0 = c.activites[k], p0 = parEtudiant(a0);
    let n = Math.max(0, Math.round(Number(String(v).replace(',', '.')) * 2) / 2);
    if (!Number.isFinite(n)) { if (champ) champ.value = arrondi(p0); return; }
    const autres = cours.reduce((t, x, i) => t + (i === ci ? 0 : Number(x.autonomie_placee) || 0), 0);
    const plafond = arrondi(p0 + Math.max(0, (Number(c.cours_per) || 0) + Math.max(0, autonomieUE - autres) - sommeEtudiant(c)));
    // L'évaluation et la remédiation prennent sur l'activité la plus longue, qui garde au moins une période.
    if (estEvalA(a0) || estRemA(a0)) {
      const src = sourceDe(c.activites, k);
      if (src >= 0) {
        const q0 = parEtudiant(c.activites[src]), d = Math.min(n - p0, q0 - 1);
        if (n - p0 > q0 - 1) setAvis(`${c.cours_code} : ${a0.activite_nom || 'l’activité'} ne peut pas dépasser ${arrondi(p0 + q0 - 1)} p. — « ${c.activites[src].activite_nom || 'l’autre activité'} » garde au moins une période.`);
        if (champ) champ.value = arrondi(p0 + d);
        if (d === 0) return;
        changer(ci, cc => ({ ...cc, activites: cc.activites.map((a, i) => (i === k ? { ...a, periodes: (p0 + d) * (a.groupes || 1) } : i === src ? { ...a, periodes: (q0 - d) * (a.groupes || 1) } : a)) }));
        return;
      }
    }
    if (!estHors(a0) && n > plafond) {
      setAvis(`${c.cours_code} : ${a0.activite_nom || 'cette activité'} ne peut pas dépasser ${plafond} p. — le cours a ${Number(c.cours_per) || 0} p. au dossier et l’autonomie de l’UE n’a plus que ${arrondi(Math.max(0, autonomieUE - autres))} p. Diminuez d’abord une autre activité.`);
      n = plafond;
    }
    // Plus bas : le cours ne descend pas sous son dossier — ce qui manquerait va à l'autre activité de cours la plus longue.
    const dp = Number(c.cours_per) || 0, manque = !estHors(a0) && n < p0 ? Math.max(0, dp - (sommeEtudiant(c) - (p0 - n))) : 0;
    const src = manque > 0 ? sourceDe(c.activites, k) : -1;
    if (manque > 0 && src < 0) { n = arrondi(p0 - Math.max(0, sommeEtudiant(c) - dp)); setAvis(`${c.cours_code} : le cours garde au moins ses ${dp} p. du dossier.`); }
    if (champ) champ.value = arrondi(n);
    if (n === p0) return;
    changer(ci, cc => ({ ...cc, activites: cc.activites.map((a, i) => (i === k ? { ...a, periodes: n * (a.groupes || 1) } : i === src ? { ...a, periodes: (parEtudiant(a) + manque) * (a.groupes || 1) } : a)) }));
  };
  /* ÉTAPE 2 : L'ÉVALUATION (ou la remédiation) GRANDIT EN PRENANT SUR L'ACTIVITÉ D'ENSEIGNEMENT LA PLUS LONGUE ; le total du
     cours ne bouge pas. Rend l'indice de cette activité, ou -1. */
  const sourceDe = (acts, k) => { let src = -1;
    acts.forEach((a, i) => { if (i !== k && !estHors(a) && !estEvalA(a) && !estRemA(a) && (src < 0 || parEtudiant(a) > parEtudiant(acts[src]))) src = i; });
    return src; };
  function tirerCompense(ev, ci, k) {
    if (!peutEcrire) return;
    ev.preventDefault(); ev.stopPropagation();
    const acts = cours[ci].activites, src = sourceDe(acts, k);
    if (src < 0) return tirer(ev, ci, k);
    const p0 = parEtudiant(acts[k]), q0 = parEtudiant(acts[src]), y0 = ev.clientY;
    const mv = e => {
      const d = Math.max(-p0, Math.min(q0 - 1, Math.round((y0 - e.clientY) / PX)));
      changer(ci, c => ({ ...c, activites: c.activites.map((a, i) => (i === k ? { ...a, periodes: (p0 + d) * a.groupes } : i === src ? { ...a, periodes: (q0 - d) * a.groupes } : a)) }));
    };
    const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    setChoix({ c: ci, k });
  }
  /* LE CLIC DROIT SUR UNE COUCHE : la régler, lui donner l'autonomie restante, la supprimer. */
  async function supprimerCouche(ci, k) {
    const c = cours[ci], a = c?.activites[k];
    if (!peutEcrire || !a) return;
    /* LE COURS GARDE AU MOINS SES PÉRIODES DU DOSSIER : les périodes de l'activité supprimée vont à l'activité de cours la plus
       longue ; la dernière activité de cours ne se supprime pas. */
    const src = sourceDe(c.activites, k), p = parEtudiant(a);
    // L'ÉVALUATION NE SE SUPPRIME PAS : elle passe à 0 (continue), ses périodes reviennent au cours.
    if (estEvalA(a)) {
      if (!(p > 0)) { setAvis(`${c.cours_code} : l’évaluation est déjà à 0 (continue). Elle ne se supprime pas.`); return; }
      if (!(await demander({ titre: `${c.cours_code} — l’évaluation`, message: `L’évaluation ne se supprime pas : elle passe à 0 (continue, dans le temps du cours) et ses ${arrondi(p)} p. reviennent à « ${src >= 0 ? c.activites[src].activite_nom || 'l’activité de cours' : 'l’activité de cours'} ».`, confirmer: 'Mettre à 0' }))) return;
      reglerMode(ci, 'continue');
      return;
    }
    if (!estHors(a) && src < 0 && !estEvalA(a) && !estRemA(a)) { setAvis(`${c.cours_code} : c’est la dernière activité de cours — un cours garde au moins ses ${Number(c.cours_per) || 0} p. du dossier.`); return; }
    if (!(await demander({ titre: `${c.cours_code} — supprimer une activité`,
      message: `Supprimer « ${a.activite_nom || 'l’activité'} » (${arrondi(p)} p.) du cours ${c.cours_code} ?${!estHors(a) && src >= 0 && p > 0 ? ` Ses ${arrondi(p)} p. vont à « ${c.activites[src].activite_nom || 'l’activité de cours'} ».` : ''}`, confirmer: 'Supprimer' }))) return;
    changer(ci, cc => ({ ...cc, activites: cc.activites.map((x, i) => (!estHors(a) && i === src ? { ...x, periodes: (parEtudiant(x) + p) * (x.groupes || 1) } : x)).filter((_, i) => i !== k) }));
    setChoix(null);
  }
  useEffect(() => {
    if (!bulle) return undefined;
    const fermer = () => setBulle(null);
    const touche = e => { if (e.key === 'Escape') fermer(); };
    window.addEventListener('pointerdown', fermer); window.addEventListener('keydown', touche);
    return () => { window.removeEventListener('pointerdown', fermer); window.removeEventListener('keydown', touche); };
  }, [!!bulle]); // eslint-disable-line react-hooks/exhaustive-deps
  /* AU CLAVIER : une couche choisie se supprime avec Suppr (ou ⌫) ; Échap la quitte. Pas pendant qu'on écrit dans un champ. */
  useEffect(() => {
    if (!choix) return undefined;
    const touche = e => {
      const t = e.target, champ = t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
      if (champ || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (e.key === 'Escape') { setChoix(null); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); supprimerCouche(choix.c, choix.k); }
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [choix, cours]); // eslint-disable-line react-hooks/exhaustive-deps
  function menuCouche(e, ci, k) {
    const c = cours[ci], a = c.activites[k];
    if (!peutEcrire || !a) return;
    const derniereEval = !estHors(a) && !estEvalA(a) && !estRemA(a) && sourceDe(c.activites, k) < 0;
    menuContextuel(e, [
      { libelle: `Régler « ${a.activite_nom || 'l’activité'} »`, onClick: () => setChoix({ c: ci, k }) },
      null,
      { libelle: estEvalA(a) ? 'Mettre l’évaluation à 0 (continue)' : derniereEval ? 'Supprimer — c’est la dernière activité de cours' : `Supprimer « ${a.activite_nom || 'l’activité'} »`, destructif: !estEvalA(a), desactive: derniereEval || (estEvalA(a) && !(parEtudiant(a) > 0)),
        onClick: () => supprimerCouche(ci, k) },
    ]);
  }
  function tirer(ev, ci, k) {
    if (!peutEcrire) return;
    ev.preventDefault(); ev.stopPropagation();
    const a0 = cours[ci].activites[k], y0 = ev.clientY, p0 = parEtudiant(a0);
    // Le cours ne descend pas sous ses périodes du dossier.
    const plancher = estHors(a0) ? 1 : Math.max(1, p0 - Math.max(0, sommeEtudiant(cours[ci]) - (Number(cours[ci].cours_per) || 0)));
    const mv = e => { const p = Math.max(plancher, Math.round(p0 + (y0 - e.clientY) / PX)); changer(ci, c => ({ ...c, activites: c.activites.map((a, i) => (i === k ? { ...a, periodes: p * a.groupes } : a)) })); };
    const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    setChoix({ c: ci, k });
  }
  /* Les deux verres du projet A : des couches posées l'une sur l'autre, séparées par de l'air (GAP), sans trait. */
  /* UN COURS, UN BLOC : les couches d'un cours se touchent (GAP 0) dans un bloc aux coins arrondis ; l'autonomie
     prise est la part haute du bloc, hachurée et nommée — plus de trait qui coupe le cours. Les groupes, eux, restent séparés. */
  const GAP = 0, GAP_COURS = 10, GAP_GROUPES = 3;
  // UNE ACTIVITÉ SANS TEMPS (étape 1, ou évaluation continue à 0) reste visible : une bande mince.
  const BANDE0 = 28;
  // ÉTAPE 1 : des bandes de même hauteur, le temps n'y est pas encore.
  const BANDE1 = 30;
  const hA = a => (etape === 1 ? BANDE1 : parEtudiant(a) > 0 ? parEtudiant(a) * PX : BANDE0);
  const hauteurCours = c => etape === 1 ? Math.max(1, c.activites.filter(a => !estHors(a)).length) * BANDE1 : Math.max(capacite(c), sommeEtudiant(c)) * PX + Math.max(0, c.activites.length - 1) * GAP + c.activites.filter(a => !estHors(a) && !(parEtudiant(a) > 0)).length * BANDE0;
  const colonne = cote => (
    <div className="flex flex-col-reverse w-full" style={{ gap: GAP_COURS }}>
      {cours.map((c, ci) => {
        const s = sommeEtudiant(c), manque = arrondi(capacite(c) - s);
        // L'AUTONOMIE NE SE POSE PLUS SUR LE CHIFFRE DE L'ACTIVITÉ :
        // son nom va en haut à gauche, celui de l'activité du haut descend au pied du bloc ; trop mince pour les deux, l'autonomie se lit au survol.
        const autC = Number(c.autonomie_placee) || 0;
        const iHaut = c.activites.reduce((m, a, k) => (estHors(a) ? m : k), -1);
        const hHaut = iHaut >= 0 ? parEtudiant(c.activites[iHaut]) * PX : 0;
        const autNomme = autC > 0 && hHaut >= 34;
        return (
          <div key={c.cours_code} className="relative flex flex-col-reverse rounded-[8px] overflow-hidden" style={{ gap: GAP, height: hauteurCours(c), outline: cible === ci ? '2px dashed var(--c-principal)' : undefined, outlineOffset: 3 }}
            onDragOver={e => { if (peutEcrire && cote === 'g') { e.preventDefault(); setCible(ci); } }} onDragLeave={() => setCible(null)}
            onDrop={e => { e.preventDefault(); setCible(null); deposer(ci, e.dataTransfer.getData('text/plain')); }}>
            {c.activites.map((a, k) => { if (estHors(a)) return null;
              const p = parEtudiant(a), col = teinteCouche(c, k), on = choix && choix.c === ci && choix.k === k, h = hA(a);
              const ombre = on ? '0 0 0 2px var(--blanc), 0 0 0 4px var(--c-principal)' : undefined;
              return cote === 'g' ? (
                <div key={k} className={`relative flex-none flex ${autC > 0 && k === iHaut ? 'items-end pb-1' : 'items-center'} gap-2 px-3 cursor-pointer text-white text-xs font-semibold whitespace-nowrap overflow-hidden`}
                  style={{ height: h, background: col, boxShadow: ombre }} onClick={() => setChoix({ c: ci, k })} onContextMenu={e => menuCouche(e, ci, k)} title={`${a.activite_nom || 'activité'} — ${arrondi(p)} p. par étudiant`}>
                  {h > 15 && <><span className="truncate">{a.activite_nom || 'activité'}</span><span className="flex-1" />
                    {etape === 1 || etape === 2 ? null
                      : <span className="tabular-nums">{p > 0 ? `${arrondi(p)} p.` : (estEvalA(a) ? '0 p. · continue' : 'sans temps')}</span>}</>}
                  {peutEcrire && etape !== 1 && (() => {
                    // La limite avec l'activité du dessus se tire ; la plus haute garde sa poignée qui change le total.
                    const k2 = c.activites.findIndex((x, i) => i > k && !estHors(x));
                    return etape === 2 && k2 >= 0
                      ? <div className="absolute left-0 right-0 -top-[4px] h-[9px] cursor-row-resize z-20 flex items-center justify-center group" onPointerDown={e => tirerLimite(e, ci, k, k2)} title="Tirer la limite : ce que l’une gagne, l’autre le perd">
                          <span className="w-10 h-[3px] rounded-full bg-white/70 group-hover:bg-white" /></div>
                      : <div className="absolute left-0 right-0 top-0 h-[6px] cursor-ns-resize z-10 hover:bg-white/30" onPointerDown={e => (etape === 2 && (estEvalA(a) || estRemA(a)) ? tirerCompense(e, ci, k) : tirer(e, ci, k))} title={etape === 2 && (estEvalA(a) || estRemA(a)) ? 'Tirer : elle prend sur l’activité la plus longue du cours' : 'Tirer : les périodes'} />;
                  })()}
                </div>) : (
                <div key={k} className="flex-none flex cursor-pointer" style={{ height: h, gap: GAP_GROUPES, boxShadow: ombre }} onClick={e => { setChoix({ c: ci, k }); if (peutEcrire) { setAvis(null); setBulle({ ci, k, x: e.clientX, y: e.clientY }); } }} onContextMenu={e => menuCouche(e, ci, k)}>
                  {Array.from({ length: Math.min(30, a.groupes || 1) }, (_, g) => (
                    <div key={g} className="flex-1 min-w-0 flex items-center justify-center rounded-[6px] text-white text-mention font-semibold overflow-hidden"
                      style={{ background: col }} title={`${a.activite_nom || 'activité'} — groupe ${lettre(g)} · ${arrondi(p)} p.`}>
                      {a.groupes > 1 && h > 13 && a.groupes <= 20 ? lettre(g) : ''}
                    </div>))}
                </div>);
            })}
            {etape !== 1 && Number(c.autonomie_placee) > 0 && (() => {
              const aut = Number(c.autonomie_placee) || 0, hAut = Math.min(hauteurCours(c), aut * PX);
              return <div className="absolute inset-x-0 top-0 pointer-events-none z-10 flex items-start justify-start px-3 pt-0.5 text-white text-mention font-semibold"
                style={{ height: hAut, background: 'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.28) 0 4px, transparent 4px 9px)' }}
                title={`dont ${arrondi(aut)} p. d’autonomie`}>{cote === 'g' && hAut > 14 && autNomme ? `dont autonomie · ${arrondi(aut)} p.` : ''}</div>;
            })()}
            {etape !== 1 && manque > 0 && <div className="flex-none flex items-center justify-center border-2 border-dashed text-xs font-semibold"
              style={{ height: Math.max(0, manque * PX - GAP), borderColor: 'var(--c-attente)', color: 'var(--c-attente)' }}>{cote === 'g' && manque * PX > 16 ? `à remplir · ${manque} p.` : ''}</div>}
          </div>);
      })}
    </div>);
  /* ÉTAPE 2 : LES NOMBRES À CÔTÉ DU VERRE. Une étiquette par activité (son nom, son champ), reliée à son module par un fil
     fin coudé ; les étiquettes s'écartent pour ne jamais se toucher, même pour une activité à 0. */
  const L_ETIQ = 30;
  const colonneNombres = () => (
    <div className="flex flex-col-reverse w-full" style={{ gap: GAP_COURS }}>
      {cours.map((c, ci) => {
        const H = hauteurCours(c);
        let bas = 0;
        const items = c.activites.map((a, k) => { if (estHors(a)) return null; const h = hA(a); const y = H - (bas + h / 2); bas += h + GAP; return { a, k, y }; }).filter(Boolean)
          .sort((x, z) => x.y - z.y);
        // Les étiquettes tiennent dans la hauteur de leur cours : elles se resserrent plutôt que de déborder sur le cours voisin.
        const L = Math.max(22, Math.min(L_ETIQ, H / Math.max(1, items.length)));
        let prec = -Infinity;
        items.forEach(it => { it.ly = Math.max(it.y, prec + L, L / 2); prec = it.ly; });
        let suiv = H - L / 2;
        for (let i = items.length - 1; i >= 0; i--) { items[i].ly = Math.min(items[i].ly, suiv); suiv = items[i].ly - L; }
        return (
          <div key={c.cours_code} className="relative" style={{ height: H }}>
            <svg className="absolute left-0 top-0 overflow-visible pointer-events-none" width="40" height={H} aria-hidden>
              {items.map(it => <path key={it.k} d={`M0 ${it.y} H12 L28 ${it.ly} H40`} fill="none" stroke="rgb(var(--gris-400, 148 163 184))" strokeWidth="1" />)}
            </svg>
            {items.map(it => { const p = parEtudiant(it.a);
              return (
                <div key={it.k} className="absolute left-[44px] right-0 flex items-center gap-2 text-second" style={{ top: it.ly - L / 2 + 1, height: L - 2 }} onContextMenu={e => menuCouche(e, ci, it.k)}>
                  <span className="truncate flex-1 min-w-0 text-slate-600" title={it.a.activite_nom}>{it.a.activite_nom || 'activité'}{!(p > 0) && estEvalA(it.a) ? ' · continue' : ''}</span>
                  {peutEcrire ? <input key={`${ci}-${it.k}-${p}`} type="number" min={0} step={0.5} defaultValue={arrondi(p)} aria-label={`Périodes de ${it.a.activite_nom || 'l’activité'}`}
                    max={plafondDe(ci, it.k)} title={`Au plus ${plafondDe(ci, it.k)} p.`}
                    onInput={e => { const m = plafondDe(ci, it.k), v = Number(String(e.target.value).replace(',', '.')); if (v > m) e.target.value = m; }}
                    className={`controle ${L < 28 ? '!h-5 text-xs' : '!h-7'} !w-16 !px-1.5 text-right tabular-nums`} onFocus={() => setChoix({ c: ci, k: it.k })}
                    onBlur={e => poserNombre(ci, it.k, e.target.value, e.target)} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
                    : <b className="tabular-nums">{arrondi(p)}</b>}
                  <span className="text-slate-400 w-14 whitespace-nowrap">p. <span className="tabular-nums">{heures(p)}</span></span>
                </div>);
            })}
          </div>);
      })}
    </div>);
  // Les colonnes d'étiquettes portent un en-tête invisible de la hauteur de « UN ÉTUDIANT » : tout se cale en haut.
  const etiquettes = cote => (
    <div className={`flex flex-col gap-2 ${cote === 'g' ? 'w-[150px]' : 'w-[130px]'} flex-none`}><span className="text-mention uppercase tracking-wide font-semibold invisible" aria-hidden="true">·</span>
    <div className="flex flex-col-reverse" style={{ gap: GAP_COURS }}>
      {cours.map(c => {
        const manque = arrondi(capacite(c) - sommeEtudiant(c));
        return (
          <div key={c.cours_code} className="flex flex-col-reverse" style={{ gap: GAP, height: hauteurCours(c) }}>
            {c.activites.map((a, k) => { if (estHors(a)) return null;
              const h = hA(a), loc = (simu?.locaux || []).find(t => Number(t.id) === Number(a.type_local_id));
              const force = Number(a.groupes_force) > 0, calc = calculGroupes(a, c), crit = aCritere(a, c);
              const taille = [Number(a.max_groupe) > 0 ? `${a.max_groupe} max` : null, a.local_nom || (loc ? loc.libelle : null)].filter(Boolean).join(' · ');
              return (
                <div key={k} className="flex-none flex items-center text-mention whitespace-nowrap overflow-hidden text-slate-500" style={{ height: h }}>
                  {h > 10 && (cote === 'g'
                    ? (taille ? <span className="truncate">{taille}</span> : <span style={{ color: 'var(--c-attente)' }}>taille à choisir</span>)
                    : <span><b style={{ color: force ? 'var(--c-attente)' : undefined }}>{a.groupes} gr.</b>
                        {force && crit && calc !== a.groupes && <s className="ml-1">{calc}</s>}
                        {!force && !crit && <span className="ml-1" style={{ color: 'var(--c-attente)' }}>taille ?</span>}
                        {' · '}<span className="tabular-nums">{arrondi(Number(a.periodes) || 0)}</span> p.</span>)}
                </div>);
            })}
            {manque > 0 && <div className="flex-none" style={{ height: Math.max(0, manque * PX - GAP) }} />}
          </div>);
      })}
    </div>
    </div>);
  const act = choix ? cours[choix.c]?.activites[choix.k] : null;
  /* Un réglage qui ne touche que le local ou les groupes n'est jamais refusé pour l'autonomie : il multiplie les heures, autonomie comprise. */
  const CHAMPS_GROUPES = ['type_local_id', 'local_nom', 'local_choisi', 'max_groupe', 'groupes_force', 'groupes', 'periodes'];
  const regler = f => {
    const a0 = cours[choix.c]?.activites[choix.k], a1 = a0 && f(a0);
    const seulGroupes = a0 && a1 && Object.keys({ ...a0, ...a1 }).every(k => a0[k] === a1[k] || CHAMPS_GROUPES.includes(k))
      && parEtudiant(a1) === parEtudiant(a0);
    changer(choix.c, c => ({ ...c, activites: c.activites.map((a, i) => (i === choix.k ? poserGroupes(f(a), c) : a)) }), { groupes: !!seulGroupes });
  };
  const heures = p => { const m = Math.round((Number(p) || 0) * 50); return `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
  /* LA BULLE DES GROUPES : un clic sur un bloc du verre des groupes ouvre une bulle accrochée à lui — les groupes se font par
     le local (ses places), par une taille maximale, ou par un nombre ; Lucie calcule et le verre se redessine aussitôt. */
  const reglerAct = (ci, k, f) => changer(ci, c => ({ ...c, activites: c.activites.map((a, i) => (i === k ? poserGroupes(f(a), c) : a)) }), { groupes: true });
  const bulleGroupes = () => {
    if (!bulle) return null;
    const c = cours[bulle.ci], a = c?.activites[bulle.k];
    if (!a) return null;
    const mode = bulle.mode || (Number(a.groupes_force) > 0 ? 'nombre' : Number(a.max_groupe) > 0 && !a.type_local_id ? 'taille' : 'local');
    const p = parEtudiant(a), cap = capDe(a), calc = calculGroupes(a, c);
    const W = 320, x = Math.min(bulle.x + 12, window.innerWidth - W - 12), y = Math.min(bulle.y - 20, window.innerHeight - 330);
    const segment = (m, l) => (
      <button type="button" className={`px-3 h-8 text-second ${mode === m ? 'text-white' : ''}`} style={mode === m ? { background: 'var(--c-principal)' } : undefined}
        onClick={() => setBulle(b => ({ ...b, mode: m }))}>{l}</button>);
    return createPortal(
      <div className="fixed z-[900] bg-white rounded-carte border shadow-flottant p-3 space-y-2 text-sm" style={{ left: x, top: Math.max(12, y), width: W, borderColor: 'var(--c-filet)' }}
        onPointerDown={e => e.stopPropagation()}>
        <div className="flex items-start gap-2"><b className="flex-1 min-w-0">{c.cours_code} · {a.activite_nom || 'activité'}<span className="block text-mention font-normal text-slate-500">{arrondi(p)} p. ({heures(p)}) par étudiant · {effectif} étudiant{effectif === 1 ? '' : 's'}</span></b>
          <button type="button" className="text-slate-400 hover:text-slate-700" aria-label="Fermer" onClick={() => setBulle(null)}><IconX size={15} /></button></div>
        <div className="text-mention text-slate-500">Comment fait-on les groupes ?</div>
        <div className="inline-flex border rounded-champ overflow-hidden" style={{ borderColor: 'var(--c-filet)' }}>{segment('local', 'Par le local')}{segment('taille', 'Par une taille')}{segment('nombre', 'Un nombre')}</div>
        {mode === 'local' && (
          <div className="flex flex-wrap gap-1.5">
            {(simu?.locaux || []).filter(t => Number(t.capacite) > 0).map(t => {
              const on = Number(a.type_local_id) === Number(t.id) && !a.local_nom;
              return <button key={t.id} type="button" className="px-2 h-7 rounded-full border text-second" style={on ? { borderColor: 'var(--c-principal)', color: 'var(--c-principal)', fontWeight: 600 } : { borderColor: 'var(--c-filet)' }}
                onClick={() => reglerAct(bulle.ci, bulle.k, x0 => ({ ...x0, type_local_id: t.id, local_nom: null, local_choisi: true, max_groupe: null, groupes_force: null }))}>{t.libelle} · {t.capacite} pl.</button>;
            })}
            {!(simu?.locaux || []).some(t => Number(t.capacite) > 0) && <span className="text-mention text-slate-500">Aucun type de local avec des places : réglez-les dans Organisation → Locaux.</span>}
            {/* UNE SALLE PRÉCISE : tous les locaux, rangés par type, avec leurs places. */}
            {(simu?.salles || []).length > 0 && (
              <select className="controle !h-8 w-full mt-1" value={a.local_nom ? a.local_nom : ''}
                onChange={e => { const nomS = e.target.value; if (!nomS) return;
                  const sal = simu.salles.find(x => x.nom === nomS);
                  const t = (simu?.locaux || []).find(x => String(x.libelle || '').toLowerCase() === String(sal?.type || '').toLowerCase());
                  reglerAct(bulle.ci, bulle.k, x0 => ({ ...x0, local_nom: nomS, type_local_id: t ? t.id : x0.type_local_id, local_choisi: true, max_groupe: null, groupes_force: null })); }}>
                <option value="">Une salle précise…</option>
                {[...new Set(simu.salles.map(x => x.type))].map(ty => (
                  <optgroup key={ty} label={ty || 'Autres'}>
                    {simu.salles.filter(x => x.type === ty).map(x => <option key={x.nom} value={x.nom}>{x.nom}{Number(x.places) > 0 ? ` · ${x.places} places` : ''}</option>)}
                  </optgroup>))}
              </select>)}
          </div>)}
        {mode === 'taille' && (
          <label className="flex items-center gap-2">Au plus
            <input type="number" min="1" className="controle !h-8 !w-20 text-right" defaultValue={a.max_groupe || ''} key={`t${bulle.k}`}
              onBlur={e => { const n = Math.round(Number(e.target.value)); reglerAct(bulle.ci, bulle.k, x0 => ({ ...x0, max_groupe: n > 0 ? n : null, groupes_force: null })); }}
              onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} /> étudiants par groupe</label>)}
        {mode === 'nombre' && (
          <div className="flex items-center gap-2">
            <button type="button" className="bouton !h-8 !px-3" onClick={() => reglerAct(bulle.ci, bulle.k, x0 => ({ ...x0, groupes_force: Math.max(1, (Number(x0.groupes_force) || x0.groupes || 1) - 1) }))}>−</button>
            <b className="tabular-nums w-8 text-center">{a.groupes}</b>
            <button type="button" className="bouton !h-8 !px-3" onClick={() => reglerAct(bulle.ci, bulle.k, x0 => ({ ...x0, groupes_force: Math.min(30, (Number(x0.groupes_force) || x0.groupes || 1) + 1) }))}>+</button>
            <span className="text-second text-slate-500">groupe{a.groupes > 1 ? 's' : ''}</span>
            {Number(a.groupes_force) > 0 && <button type="button" className="text-second underline text-slate-500 ml-auto" onClick={() => reglerAct(bulle.ci, bulle.k, x0 => ({ ...x0, groupes_force: null }))}>revenir au calcul</button>}
          </div>)}
        {avis && <div className="text-second" style={{ color: 'var(--c-refuse)' }}>{avis}</div>}
        <div className="pt-2 border-t text-second" style={{ borderColor: 'var(--c-filet)' }}>
          {Number(a.groupes_force) > 0 ? <>Nombre choisi : <b>{a.groupes} groupe{a.groupes > 1 ? 's' : ''}</b>{aCritere(a, c) && calc !== a.groupes ? <span className="text-slate-500"> (le calcul donne {calc})</span> : null}</>
            : aCritere(a, c) ? <>{effectif} ÷ {Math.min(...[cap, Number(a.max_groupe), Number(c.plafond_groupe)].filter(v => v > 0))} = <b>{calc} groupe{calc > 1 ? 's' : ''}</b></>
            : <span style={{ color: 'var(--c-attente)' }}>Choisissez un local ou une taille : sans eux, Lucie ne calcule rien.</span>}
          <span className="block text-slate-500">Professeurs : {arrondi(Number(a.periodes) || 0)} p. ({heures(Number(a.periodes) || 0)}), tous groupes.</span>
        </div>
      </div>, document.body);
  };
  const etatSauve = etatAuto && <span className="text-second text-slate-500">{etatAuto}</span>;

  /* ÉTAPE 3 — LES MODALITÉS D'ÉVALUATION, À PART : un cadre par cours. Le mode s'enregistre seul ; la DUE, après confirmation. */
  if (etape === 3) return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><span className="text-second text-slate-500 flex-1">Pour chaque cours : comment il est évalué, sous quelle forme, et la seconde session.</span>{etatSauve}</div>
      {cours.map((c, ci) => {
        const ev = c.activites.find(estEvalA), continue0 = ev && !(parEtudiant(ev) > 0);
        return <EvaluationCours key={c.cours_code} code={c.cours_code} cours={{ ...modeDeduit(c), nom: c.cours_nom || c.nom }} ueNum={u.ue_num} annee={annee}
          peutEcrire={peutEcrire} etat={ev ? `évaluation ${continue0 ? 'continue, dans le temps du cours' : `${arrondi(parEtudiant(ev))} p. · ${heures(parEtudiant(ev))}`}` : 'pas d’évaluation : étape 1'}
          onMode={m => reglerMode(ci, m)} />;
      })}
    </div>);

  /* ÉTAPE 4 — LA SYNTHÈSE : ce que vit l'étudiant, activité par activité, dont l'évaluation ; le total de la grille par cours
     et pour l'UE ; le contrôle du dossier et de l'autonomie. */
  if (etape === 5) {
    const lignes = cours.map(c => {
      const acts = c.activites.filter(a => !estHors(a));
      const total = sommeEtudiant(c), dp = Number(c.cours_per) || 0, aut = Number(c.autonomie_placee) || 0;
      const ev = acts.filter(estEvalA).reduce((t, a) => t + parEtudiant(a), 0);
      const sansTemps = acts.filter(a => !(parEtudiant(a) > 0) && !estEvalA(a));
      const pb = [!acts.some(estEvalA) && 'pas d’évaluation', sansTemps.length && `${sansTemps.length} activité(s) sans temps`,
        arrondi(total - dp - aut) < 0 && `il manque ${arrondi(dp + aut - total)} p.`, arrondi(total - dp - aut) > 0 && `${arrondi(total - dp - aut)} p. de trop`].filter(Boolean);
      return { c, acts, total, dp, aut, ev, pb };
    });
    const tot = lignes.reduce((t, l) => ({ total: t.total + l.total, dp: t.dp + l.dp, ev: t.ev + l.ev }), { total: 0, dp: 0, ev: 0 });
    const okUE = lignes.every(l => !l.pb.length) && !(autonomieReste > 0);
    return (
      <div className="space-y-3">
        <div className="carte overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr><th className="text-left px-3 py-2">Cours et activités</th><th className="text-right px-3 py-2">Périodes</th><th className="text-right px-3 py-2">Heures de l’étudiant</th><th className="text-left px-3 py-2">Contrôle</th></tr></thead>
            <tbody>
              <tr className="ligne-total"><td className="px-3 py-2"><b>UE {u.ue_num}</b> — l’étudiant a <b>{heures(tot.total)}</b> de cours, dont <b>{heures(tot.ev)}</b> d’évaluation</td>
                <td className="px-3 py-2 text-right tabular-nums"><b>{arrondi(tot.total)}</b> / {arrondi(tot.dp)}{autonomieUE ? ` + ${arrondi(autonomiePrise)} aut.` : ''}</td>
                <td className="px-3 py-2 text-right tabular-nums"><b>{heures(tot.total)}</b></td>
                <td className="px-3 py-2" style={{ color: okUE ? 'var(--c-reussi)' : 'var(--c-refuse)' }}>{okUE ? '✓ cours et autonomie en règle'
                  : autonomieReste > 0 ? `${autonomieReste} p. d’autonomie à placer` : 'à revoir, voir les cours'}</td></tr>
              {lignes.map(l => [
                <tr key={l.c.cours_code} className="tab-repere"><td className="px-3 py-2"><b>{l.c.cours_code}</b> {l.c.cours_nom} — l’étudiant a <b>{heures(l.total)}</b>, dont <b>{l.ev > 0 ? heures(l.ev) : '0 h (continue)'}</b> d’évaluation</td>
                  <td className="px-3 py-2 text-right tabular-nums"><b>{arrondi(l.total)}</b> / {l.dp}{l.aut ? ` + ${l.aut} aut.` : ''}</td>
                  <td className="px-3 py-2 text-right tabular-nums"><b>{heures(l.total)}</b></td>
                  <td className="px-3 py-2" style={{ color: l.pb.length ? 'var(--c-refuse)' : 'var(--c-reussi)' }}>{l.pb.length ? l.pb.join(' · ') : '✓'}</td></tr>,
                ...l.acts.map((a, k) => (
                  <tr key={`${l.c.cours_code}-${k}`}><td className="px-3 py-1.5 pl-8">{a.activite_nom || 'activité'}{estEvalA(a) ? ' · évaluation' : ''}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{arrondi(parEtudiant(a))}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{parEtudiant(a) > 0 ? heures(parEtudiant(a)) : estEvalA(a) ? 'dans le temps du cours' : 'sans temps'}</td><td /></tr>))])}
            </tbody>
          </table>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-second text-slate-500 flex-1">Une période vaut 50 minutes. Autonomie de l’UE : {arrondi(autonomiePrise)} prise(s) sur {autonomieUE}.</span>
          {etatSauve}
          {peutEcrire && autonomieReste > 0 && <button className="bouton bouton-fort" disabled={enCours} onClick={enregistrer}>Décider de l’autonomie restante</button>}
        </div>
      </div>);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!sansRetour && <button className="bouton" onClick={onRetour}><IconArrowLeft size={15} /> Activités dans l’année</button>}
        {(etape == null || etape === 4) && <>
        <b className="text-sm text-iip-blue">{nomUE(u)}</b><span className="text-second text-slate-500 truncate">{u.ue_nom}</span>
        <span className="text-second text-slate-600 flex-none" title="L’effectif qui fait le calcul des groupes : l’effectif prévu de l’UE (Préparer l’année), sinon les inscrits">
          <b>{simu ? effectif : (u.nb_etudiants ?? '—')}</b> étudiant{effectif === 1 ? '' : 's'}{simu ? ` (${simu.selon})` : ''}
          {simu?.parts && <> : {simu.parts.entrants ?? 0} {simu.parts.entree ? 'nouveaux prévus' : 'venus du bloc d’avant'} + {simu.parts.doubleurs ?? 0} reprises et doubleurs</>}
          {simu && simu.selon === 'posé pour l’UE' && simu.estime != null && simu.estime !== effectif && <span className="text-slate-400"> · estimé {simu.estime}</span>}</span>
        {peutEcrire && simu && (
          <span className="flex items-center gap-1 flex-none">
            <input type="number" min="0" className="controle !h-8 !w-20" value={effSaisi} placeholder={String(effectif)} aria-label="Effectif prévu de l’UE"
              onChange={e => setEffSaisi(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') poserEffectif(); }} />
            <button className="bouton !h-8" disabled={String(effSaisi).trim() === ''} onClick={poserEffectif} title="Poser l’effectif prévu de cette UE : les groupes se recalculent">Poser l’effectif</button>
          </span>)}
        {etape === 4 && (() => {
          // LES LOCAUX, D'UN COUP D'ŒIL : chaque activité, son local et ses places (un clic sur son bloc les règle).
          const locs = cours.flatMap(c => c.activites.filter(a => !estHors(a) && parEtudiant(a) > 0).map(a => {
            const t = (simu?.locaux || []).find(x => Number(x.id) === Number(a.type_local_id));
            const lib = a.local_nom || t?.libelle, pl = capDe(a);
            return { cle: `${c.cours_code}-${a.activite_nom}`, txt: `${a.activite_nom || 'activité'} → ${lib ? `${lib}${pl ? ` · ${pl} pl.` : ''}` : Number(a.max_groupe) > 0 ? `groupes de ${a.max_groupe}` : 'à choisir'}`, manque: !lib && !(Number(a.max_groupe) > 0) };
          }));
          return <span className="flex flex-wrap items-center gap-1.5 basis-full text-second"><span className="text-slate-500">Locaux :</span>
            {locs.map(l => <span key={l.cle} className="px-2 py-0.5 rounded-full border" style={{ borderColor: 'var(--c-filet)', color: l.manque ? 'var(--c-attente)' : undefined }}>{l.txt}</span>)}</span>;
        })()}
        </>}
        <span className="flex-1" />
        {etape != null && etatSauve}
        {bulleGroupes()}
        {peutEcrire && etape == null && <button className="bouton bouton-fort" disabled={(!modifies.size && !(autonomieReste > 0 && !(Number(u.autonomie_reservee) >= autonomieReste))) || enCours} onClick={enregistrer}>
          {enCours ? 'Enregistrement…' : modifies.size ? `Enregistrer (${modifies.size} cours)` : autonomieReste > 0 && !(Number(u.autonomie_reservee) >= autonomieReste) ? 'Décider de l’autonomie restante' : 'Enregistré'}</button>}
      </div>
      {peutEcrire && (etape == null || etape === 1) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-second text-slate-500 font-semibold">Glisser dans un cours :</span>
          {barre.map(t => (
            <span key={t.id} draggable onDragStart={e => e.dataTransfer.setData('text/plain', String(t.id))}
              className="controle !h-8 inline-flex items-center gap-1.5 cursor-grab text-second">
              <i className="inline-block w-2.5 h-2.5 rounded-pastille" style={{ background: t.role === 'evaluation' ? 'var(--c-attente)' : estGroupes(t.libelle) ? 'var(--c-disponible)' : 'var(--c-principal)' }} />{t.libelle}</span>))}
          <select className="controle !h-8 text-second max-w-[16rem]" value="" onChange={e => e.target.value && setAjoutees(a => [...a, e.target.value])}>
            <option value="">Autre activité…</option>
            {types.filter(t => !barre.some(x => x.id === t.id)).map(t => <option key={t.id} value={t.id}>{t.libelle}</option>)}
          </select>
        </div>)}
      {/* TOUTE L'AUTONOMIE DOIT ÊTRE DÉPENSÉE DANS L'UE. */}
      {autonomieReste > 0 && (
        <div className="bloc-etat px-3 py-2 text-sm" data-etat="surveiller">
          Il reste <b>{autonomieReste} p.</b> d’autonomie à placer : toute l’autonomie de l’UE doit être dépensée — agrandissez une activité, ajoutez-en une, ou « Donner l’autonomie restante à cette activité ».
        </div>)}
      {recalcules > 0 && (
        <div className="bloc-etat px-3 py-2 text-sm flex items-center gap-2" data-etat="surveiller">
          <span className="flex-1">Les groupes de <b>{recalcules}</b> activité{recalcules > 1 ? 's' : ''} suivent maintenant le calcul ({effectif} étudiants ÷ la taille choisie) : à enregistrer.</span>
          <button className="text-slate-400 hover:text-slate-700" onClick={() => setRecalcules(0)} title="Fermer" aria-label="Fermer"><IconX size={14} /></button>
        </div>)}
      {avis && (
        <div className="bloc-etat px-3 py-2 text-sm flex items-center gap-2" data-etat={/^Attention/.test(avis) ? 'surveiller' : 'neutre'}>
          <span className="flex-1">{avis}</span><button className="text-slate-400 hover:text-slate-700" onClick={() => setAvis(null)} title="Fermer" aria-label="Fermer"><IconX size={14} /></button>
        </div>)}
      {/* LE PROJET A : les deux verres prennent toute la largeur, les couches sont séparées par de l'air (un peu plus entre deux cours),
          aucun trait dedans ; cliquer une couche ouvre son réglage dans une fenêtre. */}
      <div className="carte p-4 overflow-x-auto" onDoubleClick={onAnnee} title="Double-clic : revenir à l’année">
        <div className="flex gap-3 items-start min-w-[1100px]">
            {/* LES JAUGES DE L'UE ET DE L'AUTONOMIE, DEBOUT ; pas à l'étape 1, où le temps n'est pas encore posé. */}
          {etape !== 1 && (() => {
            /* LA RÈGLE DE L'AUTONOMIE (Charles) : une UE de 100 p. dont 20 d'autonomie — dédoubler le cours de 80 p. (A/B), c'est
               DOUBLER l'autonomie (40 p. sur 200, toujours 20 %).
               — dédoublement d'un cours = le plus petit nombre de groupes de ses activités (qui ont du temps) ; de l'UE = le plus petit de ses cours ;
               — minimum = autonomie du dossier × ce dédoublement ;
               — maximum = 20 % du total organisé, autonomie comprise (= un quart des périodes de cours organisées) ;
               — placée = l'autonomie de chaque cours × les groupes de l'activité qui la porte (la couche du haut). */
            const { mMin, v, min, max, porteuse, parCours } = regleAutProf(cours);
            const H = Math.max(140, Math.min(260, autonomieUE * PX * 1.4));
            /* LA DOUBLE JAUGE : l'autonomie des professeurs (minimum → maximum) et le total de l'UE pour un étudiant (le dossier,
               plus toute l'autonomie à dépenser). Verte quand c'est juste, orange quand il en manque, brique au-delà. */
            const dossier = arrondi(cours.reduce((t, c) => t + (Number(c.cours_per) || 0), 0));
            const recu = arrondi(cours.reduce((t, c) => t + sommeEtudiant(c), 0)), cible = arrondi(dossier + autonomieUE);
            const etatDe = (x, a, b) => (x < a - 0.25 ? 'var(--c-attente)' : x > b + 0.25 ? 'var(--c-refuse)' : 'var(--c-reussi)');
            const jauge = (val, a, b, libelle, note, titre) => {
              const fin = Math.max(b * 1.12, val * 1.05, 1), y = x => `${Math.max(0, Math.min(100, (x / fin) * 100))}%`, et = etatDe(val, a, b);
              return (
                <div className="flex flex-col items-center gap-1 w-[76px]" title={titre}>
                  <span className="text-mention text-slate-500 text-center leading-tight">{libelle}</span>
                  <div className="relative flex gap-1" style={{ height: H }}>
                    <span className="relative w-2.5 h-full rounded-full" style={{ background: 'rgb(var(--gris-200, 226 232 240))' }}>
                      <span className="absolute left-0 right-0 rounded-full" style={{ bottom: y(a), height: `calc(${y(b)} - ${y(a)})`, minHeight: 3, background: 'color-mix(in srgb, var(--c-reussi) 30%, transparent)' }} />
                      <span className="absolute left-0 right-0 bottom-0 rounded-full" style={{ height: y(val), background: `color-mix(in srgb, ${et} 55%, transparent)` }} />
                      {val > b + 0.25 && <span className="absolute -left-[4px] -right-[4px] rounded-[3px]" title={`${arrondi(val - b)} p. de trop`}
                        style={{ bottom: y(b), height: `calc(${y(val)} - ${y(b)})`, background: 'repeating-linear-gradient(135deg, var(--c-refuse) 0 4px, color-mix(in srgb, var(--c-refuse) 45%, white) 4px 8px)' }} />}
                      {val < a - 0.25 && <span className="absolute -left-[3px] -right-[3px] rounded-[3px] border-2 border-dashed" title={`il manque ${arrondi(a - val)} p.`}
                        style={{ bottom: y(val), height: `calc(${y(a)} - ${y(val)})`, borderColor: 'var(--c-attente)' }} />}
                      <span className="absolute -left-1 -right-1 h-[3px] rounded-full" style={{ bottom: `calc(${y(val)} - 1.5px)`, background: et }} />
                    </span>
                    <span className="relative w-10 h-full text-mention tabular-nums text-slate-500">
                      <span className="absolute left-0 leading-none" style={{ bottom: `calc(${y(b)} - 5px)` }}>{b > a ? 'max' : ''} {b}</span>
                      {b > a && <span className="absolute left-0 leading-none" style={{ bottom: `calc(${y(a)} - 5px)` }}>min {a}</span>}
                    </span>
                  </div>
                  <b className="text-second tabular-nums" style={{ color: et }}>{val} p.</b>
                  <span className="text-mention tabular-nums text-slate-500">{heures(val)}</span>
                  <span className="text-mention text-center leading-tight" style={{ color: et }}>{note}</span>
                </div>);
            };
            const suiviP = Number(suivi.periodes) || 0, maxSuivi = arrondi(max + suiviP);
            const manqueSuivi = arrondi(v - maxSuivi);
            const marge = arrondi(maxSuivi - v);
            const poserSuivi = async total => {
              const corps = { section, annee, ue_num: u.ue_num, periodes: total };
              const sim = await fetch('/api/grille/suivi-pedagogique', { method: 'POST', headers: authHeaders(), body: JSON.stringify(corps) }).then(r => r.json());
              if (sim.error) { informer(`❌ ${sim.error}`); return; }
              const ok = await demander({ titre: 'Suivi pédagogique (encadrement 96)', message: sim.geste === 'creer'
                ? `Lucie pose une ligne 96 de ${total} p., « À DÉSIGNER », dans l’organisation ${sim.organisation} de l’UE ${u.ue_num}. Le professeur se choisit ensuite dans Attributions.`
                : `La ligne 96 de l’organisation ${sim.organisation} passe de ${sim.avant} à ${total} p.`, confirmer: 'Poser', annuler: 'Annuler' });
              if (!ok) return;
              const r = await fetch('/api/grille/suivi-pedagogique', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...corps, simulation: false }) }).then(x => x.json());
              if (r.error) informer(`❌ ${r.error}`); else { setAvis(`Suivi pédagogique : ${total} p. en ligne 96, organisation ${r.organisation}.`); lireSuivi(); }
            };
            const blocSuivi = autonomieUE > 0 && (etape == null || etape === 4) && (manqueSuivi > 0.25 || suiviP > 0) && (
              <div className="w-[176px] text-mention leading-snug pt-2 space-y-1" style={{ color: manqueSuivi > 0.25 ? 'var(--c-attente)' : 'var(--c-reussi)' }}>
                {suiviP > 0 && <div>Suivi pédagogique (96, org. {suivi.organisation}) : <b>{suiviP} p.</b></div>}
                {manqueSuivi > 0.25 && <>
                  <div>Le plafond (20 % de ce qu’on ajoute) laisse <b>{manqueSuivi} p.</b> aux professeurs sans autonomie.</div>
                  {peutEcrire && <button type="button" className="bouton !h-7 !text-mention" onClick={() => poserSuivi(arrondi(suiviP + manqueSuivi))}>
                    Combler par du suivi pédagogique (ligne 96)</button>}
                </>}
              </div>);
            // LE CALCUL EN CLAIR, sous les jauges : ce que vaut l'autonomie, et pourquoi.
            const porteurs = cours.filter(c => Number(c.autonomie_placee) > 0).map(c => `${arrondi(Number(c.autonomie_placee))} p. × ${Math.max(1, Number(porteuse(c)?.groupes) || 1)} gr. (${porteuse(c)?.activite_nom || c.cours_code})`);
            // Le calcul ne se lit qu'à l'étape du temps (et dans le laboratoire) : ailleurs, il surchargerait.
            const calcul = autonomieUE > 0 && (etape == null || etape === 4) && (
              <div className="w-[176px] text-mention leading-snug text-slate-600 space-y-1 pt-1">
                <div className="text-slate-500">Dossier : {parCours.map(x => `${x.code} ${x.dp} p.`).join(' · ')} · autonomie {autonomieUE} p.</div>
                <div>Multiples : {parCours.map(x => `${x.code} ×${x.m}${x.entier ? '' : ' (pas entier)'}`).join(' · ')}</div>
                <div>Minimum : {mMin > 1 ? <>tous les cours sont au moins ×{mMin}, l’autonomie aussi — </> : <>un cours au moins reste simple — </>}<b>{autonomieUE} × {mMin} = {min} p.</b></div>
                <div>Maximum : {autonomieUE} p.{parCours.filter(x => x.m > 1).map(x => ` + ${x.part} × ${x.m - 1} (${x.code})`).join('')}{suiviP > 0 ? ` + ${suiviP} suivi 96` : ''} = <b>{maxSuivi} p.</b></div>
                <div>Placée : {porteurs.length ? porteurs.join(' + ') : 'rien'} = <b>{v} p.</b></div>
              </div>);
            return (
              <div className="flex-none flex flex-col mr-2">
              <div className="flex gap-1">
                {(etape == null || etape === 2) && (() => {
                  /* LA JAUGE DE BASE DE L'UE, EMPILÉE : en bas les cours du dossier, au-dessus l'autonomie du dossier ; ce qu'un étudiant
                     reçoit la remplit, le manque se voit en pointillés. */
                  const fin = Math.max(cible * 1.12, recu * 1.05, 1), y = x => `${Math.max(0, Math.min(100, (x / fin) * 100))}%`;
                  const et = etatDe(recu, cible, cible), cRecu = Math.min(recu, dossier), aRecu = Math.max(0, Math.min(recu, cible) - dossier);
                  return (
                    <div className="flex flex-col items-center gap-1 w-[84px]" title={`Le dossier : ${dossier} p. de cours + ${autonomieUE} p. d’autonomie = ${cible} p. Un étudiant en reçoit ${recu}.`}>
                      <span className="text-mention text-slate-500 text-center leading-tight">l’UE<br />(un étudiant)</span>
                      <div className="relative flex gap-1" style={{ height: H }}>
                        <span className="relative w-3 h-full rounded-full overflow-visible" style={{ background: 'rgb(var(--gris-200, 226 232 240))' }}>
                          <span className="absolute left-0 right-0 bottom-0 rounded-b-full" style={{ height: y(dossier), background: 'color-mix(in srgb, var(--c-principal) 18%, transparent)' }} />
                          {autonomieUE > 0 && <span className="absolute left-0 right-0" style={{ bottom: y(dossier), height: `calc(${y(cible)} - ${y(dossier)})`, background: 'color-mix(in srgb, var(--c-reussi) 22%, transparent)' }} />}
                          <span className="absolute left-0 right-0 bottom-0 rounded-b-full" style={{ height: y(cRecu), background: 'var(--c-principal)' }} />
                          {aRecu > 0 && <span className="absolute left-0 right-0" style={{ bottom: y(dossier), height: `calc(${y(dossier + aRecu)} - ${y(dossier)})`, background: 'var(--c-reussi)' }} />}
                          {recu > cible + 0.25 && <span className="absolute left-0 right-0" style={{ bottom: y(cible), height: `calc(${y(recu)} - ${y(cible)})`, background: 'var(--c-refuse)' }} />}
                          {recu < cible - 0.25 && <span className="absolute -left-[3px] -right-[3px] rounded-[3px] border-2 border-dashed" title={`il manque ${arrondi(cible - recu)} p.`}
                            style={{ bottom: y(recu), height: `calc(${y(cible)} - ${y(recu)})`, borderColor: 'var(--c-attente)' }} />}
                        </span>
                        <span className="relative w-14 h-full text-mention tabular-nums text-slate-500">
                          <span className="absolute left-0 leading-tight" style={{ bottom: `calc(${y(dossier / 2)} - 7px)` }}>cours<br />{dossier}</span>
                          {autonomieUE > 0 && <span className="absolute left-0 leading-tight" style={{ bottom: `calc(${y(dossier + autonomieUE / 2)} - 7px)`, color: 'var(--c-reussi)' }}>aut. {autonomieUE}</span>}
                        </span>
                      </div>
                      <b className="text-second tabular-nums" style={{ color: et }}>{recu} / {cible} p.</b>
                      <span className="text-mention tabular-nums text-slate-500">{heures(recu)}</span>
                      <span className="text-mention text-center leading-tight" style={{ color: et }}>{recu < cible - 0.25 ? `il manque ${arrondi(cible - recu)} p.` : recu > cible + 0.25 ? `${arrondi(recu - cible)} p. de trop` : 'complète'}</span>
                    </div>);
                })()}
                {(etape == null || etape === 4) && (autonomieUE > 0 ? jauge(v, min, maxSuivi, <>autonomie<br />(professeurs)</>,
                  v < min - 0.5 ? `${arrondi(min - v)} p. pour le minimum` : marge > 0 ? `marge : ${marge} p.` : marge < 0 ? `${-marge} p. de trop` : 'maximum atteint',
                  `Autonomie des professeurs : ${v} p. placées · minimum ${min} · maximum ${max}. Un étudiant : ${arrondi(autonomiePrise)} sur ${autonomieUE} p.`)
                  : <div className="w-[76px] text-mention text-slate-400 text-center pt-6">pas d’autonomie au dossier</div>)}
              </div>
              {calcul}
              {blocSuivi}
              </div>);
          })()}
            {/* Les cours : code, nom, ce qui est posé face au dossier, l'autonomie prise. */}
            <div className="flex flex-col gap-2 w-[150px] flex-none"><span className="text-mention uppercase tracking-wide font-semibold invisible" aria-hidden="true">·</span>
            <div className="flex flex-col-reverse" style={{ gap: GAP_COURS }}>
              {cours.map(c => {
                const s = sommeEtudiant(c), dp = Number(c.cours_per) || 0, aut = Number(c.autonomie_placee) || 0, manque = arrondi(dp + aut - s);
                return (
                  <div key={c.cours_code} className="relative flex flex-col justify-center gap-0.5 pr-2 border-r-[4px] text-second leading-tight"
                    title={etape === 1 ? String(c.cours_nom || c.cours_code) : `${c.cours_code} : ${arrondi(s)} p. pour ${dp} p. au dossier${aut ? ` + ${aut} p. d’autonomie` : ''}`}
                    style={{ height: hauteurCours(c), borderRightColor: etape === 1 ? 'rgb(var(--gris-200))' : manque === 0 ? 'var(--c-reussi)' : manque > 0 ? 'var(--c-attente)' : 'var(--c-refuse)' }}>
                    {/* LA PART D'AUTONOMIE EN VERT : le haut du filet, sur la hauteur des périodes d'autonomie prises. */}
                    {etape !== 1 && aut > 0 && <span className="absolute -right-[3px] w-[3px] rounded-full" title={`${aut} p. d’autonomie`}
                      style={{ top: Math.max(0, hauteurCours(c) - (dp + aut) * PX), height: aut * PX, background: 'var(--c-reussi)' }} />}
                    <span className="flex items-baseline gap-2"><b className="text-sm">{c.cours_code}</b>{etape !== 1 && <b className="text-sm tabular-nums" style={{ color: 'var(--c-principal)' }}>{dp} p.</b>}</span>
                    {hauteurCours(c) > 34 && <span className="text-slate-600 line-clamp-2">{String(c.cours_nom || '')}</span>}
                    {etape !== 1 && hauteurCours(c) > 50 && <span className="font-semibold" style={{ color: manque === 0 ? 'var(--c-reussi)' : manque > 0 ? 'var(--c-attente)' : 'var(--c-refuse)' }}>
                      {arrondi(s)} / {dp} p.{aut ? ` + ${aut} aut.` : ''}{manque > 0 ? ` · manque ${manque}` : manque < 0 ? ` · ${-manque} de trop` : ''}</span>}
                    {etape !== 1 && etape !== 4 && hauteurCours(c) > 64 && <span className="text-mention text-slate-500 tabular-nums">{heures(s)} pour un étudiant</span>}
                  </div>);
              })}
            </div>
            </div>
            <div className="flex flex-col gap-2 min-w-[220px]" style={{ flex: '1 1 0' }}>
              <span className="text-mention text-slate-500 uppercase tracking-wide font-semibold">Un étudiant</span>
              {colonne('g')}
            </div>
            {etape === 2 && (
              <div className="flex flex-col gap-2 w-[280px] flex-none">
                <span className="text-mention text-slate-500 uppercase tracking-wide font-semibold">Périodes par étudiant · heures</span>
                {colonneNombres()}
              </div>)}
            {/* ENTRE LES DEUX VERRES, UNE FLÈCHE. */}
            {(etape == null || etape === 4) && <>
            <div className="w-[36px] flex-none flex justify-center pt-10"><IconArrowRight size={22} style={{ color: 'var(--c-principal)' }} /></div>
            <div className="flex flex-col gap-2 min-w-[260px]" style={{ flex: '1.35 1 0' }}>
              <span className="text-mention text-slate-500 uppercase tracking-wide font-semibold">Les groupes · {effectif} étudiant{effectif === 1 ? '' : 's'}</span>
              {colonne('d')}
            </div>
            {etiquettes('d')}</>}
          </div>
          {/* HORS DU DOSSIER : à part, sous les verres — comptées pour le professeur, ni dans le cours ni dans l'autonomie. */}
          {cours.some(c => c.activites.some(estHors)) && (
            <div className="flex flex-wrap items-center gap-2 text-second">
              <span className="text-mention text-slate-500 uppercase tracking-wide font-semibold">Hors du dossier</span>
              {cours.flatMap((c, ci) => c.activites.map((a, k) => (estHors(a) ? (
                <button key={`${ci}-${k}`} type="button" onClick={() => setChoix({ c: ci, k })}
                  className="controle !h-8 inline-flex items-center gap-1.5 border-dashed"
                  style={choix && choix.c === ci && choix.k === k ? { borderColor: 'var(--c-principal)', color: 'var(--c-principal)' } : undefined}
                  title="Compte dans la charge du professeur ; n’entre ni dans les périodes du cours ni dans l’autonomie de l’UE">
                  <b>{c.cours_code}</b> {a.activite_nom || 'activité'}{etape !== 1 && <> · <span className="tabular-nums">{arrondi(parEtudiant(a))} p.</span></>}{(etape == null || etape === 4) && a.groupes > 1 ? ` ×${a.groupes}` : ''}
                </button>) : null)))}
              {etape !== 1 && <span className="text-mention text-slate-500">comptées pour le professeur, pas dans le cours ni dans l’autonomie de l’UE</span>}
            </div>)}
          {/* LE RÉGLAGE DE LA COUCHE, EN BANDEAU SOUS LES VERRES : une ligne de champs, jamais coupé, jamais de défilement. */}
          {!act ? (
            <p className="mt-3 text-second text-slate-500">{etape === 1 ? 'Cliquez une couche pour changer son activité ou la retirer.'
              : etape === 2 ? 'Cliquez une couche pour régler ses périodes, ou tirez ses limites dans le verre.'
              : etape === 4 ? 'Cliquez une couche pour choisir son local et la taille de ses groupes.'
              : 'Cliquez une couche pour régler son activité, ses périodes, son local et la taille de ses groupes.'}
              {peutEcrire && (etape == null || etape === 1) && <span className="text-slate-400"> Glissez une activité de la barre dans un cours pour en ajouter une.</span>}</p>
          ) : (
                <div className="mt-3 border-t pt-3 space-y-2 text-sm" style={{ borderColor: 'rgb(var(--gris-200))' }} onDoubleClick={e => e.stopPropagation()}>
                  <div className="flex items-start gap-2">
                    <b className="flex-1 text-iip-blue leading-tight">{cours[choix.c].cours_code} — {act.activite_nom || 'activité'}</b>
                    <button className="text-slate-400 hover:text-slate-700" onClick={() => setChoix(null)} title="Fermer" aria-label="Fermer"><IconX size={15} /></button>
                  </div>
                  <div className="grid gap-3 items-start" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                  {(etape == null || etape === 1) && <label className="grid gap-1 text-second text-slate-500">Activité
                    <select className="controle w-full min-w-0" disabled={!peutEcrire} value={act.activite_id || ''} onChange={e => { const t = types.find(x => String(x.id) === e.target.value); regler(a => ({ ...a, activite_id: t?.id, activite_nom: t?.libelle, activite_role: t?.role || null })); }}>
                      {types.map(t => <option key={t.id} value={t.id}>{t.libelle}</option>)}
                    </select></label>}
                  {(etape == null || etape === 2) && <label className="grid gap-1 text-second text-slate-500">Périodes par étudiant
                    <input type="number" min="1" className="controle" disabled={!peutEcrire} value={arrondi(parEtudiant(act))}
                      onChange={e => { const p = Math.max(1, Number(e.target.value) || 1); regler(a => ({ ...a, periodes: p * a.groupes })); }} /></label>}
                  {/* 3 · LA TAILLE DES GROUPES ET LE LOCAL : la plus petite capacité fait la taille ; le nombre de groupes se calcule. */}
                  {(etape == null || etape === 4) && (() => {
                    const c = cours[choix.c], calc = calculGroupes(act, c), crit = aCritere(act, c), force = Number(act.groupes_force) > 0;
                    const caps = [capDe(act), Number(act.max_groupe) || 0, Number(c.plafond_groupe) || 0].filter(x => x > 0);
                    return (<>
                      <label className="grid gap-1 text-second text-slate-500">Local
                        {/* TOUS LES LOCAUX, RANGÉS PAR TYPE : un type (n'importe quel local de ce type) ou une salle précise. */}
                        <select className="controle w-full min-w-0" disabled={!peutEcrire}
                          value={act.local_nom ? `s:${act.local_nom}` : act.type_local_id ? `t:${act.type_local_id}` : ''}
                          onChange={e => { const v = e.target.value;
                            if (!v) return regler(a => ({ ...a, type_local_id: null, local_nom: null, local_choisi: true }));
                            if (v.startsWith('t:')) return regler(a => ({ ...a, type_local_id: Number(v.slice(2)), local_nom: null, local_choisi: true }));
                            const nomS = v.slice(2), sal = (simu?.salles || []).find(x => x.nom === nomS);
                            const t = (simu?.locaux || []).find(x => String(x.libelle || '').toLowerCase() === String(sal?.type || '').toLowerCase());
                            regler(a => ({ ...a, local_nom: nomS, type_local_id: t ? t.id : a.type_local_id, local_choisi: true })); }}>
                          <option value="">— aucun —</option>
                          {(simu?.locaux || []).length > 0 && <optgroup label="Un type de local (n’importe lequel)">
                            {simu.locaux.map(t => <option key={t.id} value={`t:${t.id}`}>{t.libelle}{Number(t.capacite) > 0 ? ` · ${t.capacite} places` : ''}</option>)}
                          </optgroup>}
                          {[...new Set((simu?.salles || []).map(x => x.type))].map(ty => (
                            <optgroup key={ty} label={ty}>
                              {simu.salles.filter(x => x.type === ty).map(x => <option key={x.nom} value={`s:${x.nom}`}>{x.nom}{Number(x.places) > 0 ? ` · ${x.places} places` : ''}</option>)}
                            </optgroup>))}
                        </select></label>
                      <label className="grid gap-1 text-second text-slate-500">Taille maximale d’un groupe
                        <input type="number" min="1" className="controle" disabled={!peutEcrire} value={act.max_groupe || ''} placeholder={caps.length ? String(Math.min(...caps)) : 'classe entière'}
                          onChange={e => regler(a => ({ ...a, max_groupe: e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : null }))} /></label>
                      {Number(c.plafond_groupe) > 0 && <div className="text-mention text-slate-500">Plafond du cours {c.cours_code} : {c.plafond_groupe} étudiants.</div>}
                      <div className="grid gap-1">
                        <span className="text-second text-slate-500">Groupes (verre de droite)</span>
                        <div className="text-second">{crit
                          ? <>Calcul : {effectif} ÷ {Math.min(...caps)} = <b>{calc}</b> groupe{calc > 1 ? 's' : ''} <span className="text-slate-400">({simu?.selon || 'effectif'})</span></>
                          : <span style={{ color: 'var(--c-attente)' }}>Choisissez un local ou une taille : sans eux, Lucie ne calcule rien (aujourd’hui {act.groupes} groupe{act.groupes > 1 ? 's' : ''}).</span>}</div>
                        <label className="flex items-center gap-2 text-second text-slate-500">Forcer à
                          <input type="number" min="1" max="30" className="controle !w-20" disabled={!peutEcrire} value={act.groupes_force || ''} placeholder={String(crit ? calc : act.groupes)}
                            style={force ? { borderColor: 'var(--c-attente)', color: 'var(--c-attente)' } : undefined}
                            onChange={e => regler(a => ({ ...a, groupes_force: e.target.value ? Math.max(1, Math.min(30, Math.round(Number(e.target.value)))) : null }))} />
                          {force && <button type="button" className="bouton !h-8" onClick={() => regler(a => ({ ...a, groupes_force: null }))}>Revenir au calcul</button>}
                        </label>
                        {force && crit && calc !== Number(act.groupes_force) && <span className="text-mention" style={{ color: 'var(--c-attente)' }}>Forcé à {act.groupes_force} ; le calcul donne {calc}.</span>}
                      </div>
                    </>);
                  })()}
                  </div>
                  {/* L'ÉVALUATION SE RÈGLE ICI, SOUS LE SCHÉMA : continue ou examen, sa forme, la remédiation, la seconde session. */}
                  <div className="flex flex-wrap items-center gap-2">
                  <span className="text-second text-slate-500 mr-auto">{(etape == null || etape === 4) && <>Côté enseignant : {arrondi(Number(act.periodes) || 0)} période(s), tous groupes confondus.</>}</span>
                  {(() => {
                    const c = cours[choix.c], reste = arrondi(capacite(c) - sommeEtudiant(c));
                    return peutEcrire && (etape == null || etape === 2) && (<>
                      <button className="bouton" disabled={reste <= 0} title="L’activité prend toute la place restante du cours"
                        onClick={() => regler(a => ({ ...a, periodes: (parEtudiant(a) + reste) * (a.groupes || 1) }))}>Tout remplir{reste > 0 ? ` (+${reste} p.)` : ''}</button>
                      <button className="bouton" disabled={autonomieReste <= 0} title="L’activité prend toute l’autonomie de l’UE qui reste à placer"
                        onClick={() => regler(a => ({ ...a, periodes: (parEtudiant(a) + Math.max(0, reste) + autonomieReste) * (a.groupes || 1) }))}>
                        Donner l’autonomie restante à cette activité{autonomieReste > 0 ? ` (+${autonomieReste} p.)` : ''}</button>
                    </>);
                  })()}
                  {peutEcrire && (etape == null || etape === 1) && <button className="bouton bouton-detruire" onClick={() => supprimerCouche(choix.c, choix.k)}>Retirer cette couche</button>}
                  </div>
                </div>)}
      </div>
    </div>
  );
}
