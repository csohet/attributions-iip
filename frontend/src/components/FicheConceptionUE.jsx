// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LA FICHE DE CONCEPTION D'UNE UE.
   3.5.824. Trois onglets : la structure (le verre du laboratoire), les activités, l'évaluation — lue de la DUE, modifiable dans
   la DUE. `integre` : le contenu du volet de l'étape 2, sans fenêtre. L'écriture passe par PUT /api/grille/cours. */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { IconTrash, IconDeviceFloppy, IconCheck, IconAlertTriangle, IconArrowRight, IconPrinter } from '@tabler/icons-react';
import { ouvrirApercu } from '../lib/apercu.js';
const Doc23Modal = lazy(() => import('./Doc23Modal.jsx'));
import { authHeaders, getAnnee } from '../lib/api.js';
import { informer } from '../lib/dialogue.jsx';
import { Fenetre, EnteteCarte } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';
import EvaluationCours, { MODES_EVAL } from './EvaluationCours.jsx';
import { TrainEtapes } from './graphiques.jsx';
import { useDroits } from '../lib/droits.js';
const Verre = lazy(() => import('../pages/LaboratoireTemporel.jsx').then(m => ({ default: m.Verre })));

const NATURES = [['enseignement', 'Enseignement'], ['remediation', 'Remédiation'], ['evaluation', 'Évaluation'], ['seconde_session', 'Seconde session']];
const nf = v => Number(v || 0).toLocaleString('fr-BE', { maximumFractionDigits: 2 });
// Une période = 50 minutes : « 36 p. » se lit « 30 h ».
const heures = p => { const m = Math.round((Number(p) || 0) * 50); return `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
const natureDe = (a, types) => a.nature || a.nature_base
  || (types.find(t => t.id === a.activite_id)?.role === 'evaluation' ? 'evaluation'
    : /rem[ée]diation/i.test(a.libelle || types.find(t => t.id === a.activite_id)?.libelle || '') ? 'remediation' : 'enseignement');
const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
// Ce que reçoit l'étudiant au titre du DOSSIER : ni la seconde session, ni ce qui est pris sur l'autonomie.
export const recuDossier = c => c.activites.filter(a => a.vu_etudiant !== false && a.nature !== 'seconde_session' && !a.autonomie)
  .reduce((t, a) => t + (Number(a.periodes_groupe) || 0), 0)
  // L'AUTONOMIE DU COURS COMPTE dans ce que reçoit l'étudiant.
  + c.activites.filter(a => a.autonomie).reduce((t, a) => t + (Number(a.periodes_groupe) || 0), 0)
  + Math.max(0, (Number(c.autonomie_placee) || 0) - c.activites.filter(a => a.autonomie).reduce((t, a) => t + (Number(a.periodes_groupe) || 0), 0));
// L'autonomie d'un cours : ses activités marquées « sur l'autonomie », ou ce que le verre a pris au-delà du dossier.
export const autonomieMarquee = c => c.activites.filter(a => a.autonomie).reduce((t, a) => t + (Number(a.periodes_groupe) || 0), 0);
/* L'UE ENTIÈRE FAIT FOI. Ce que reçoit un étudiant, cours et autonomie compris, face au dossier entier. */
/* CE QUI EST OBLIGATOIRE, CE SONT LES COURS : chaque cours reçoit ses périodes du dossier ; l'autonomie n'entre pas ici. */
export function bilanUE(cours) {
  const coursDe = c => recuDossier(c) - autonomieDe(c);
  const recu = Math.round(cours.reduce((t, c) => t + coursDe(c), 0) * 100) / 100;
  const dossier = Math.round(cours.reduce((t, c) => t + (Number(c.dp) || 0), 0) * 100) / 100;
  const courts = cours.filter(c => Number(c.dp) > 0 && coursDe(c) + 0.01 < Number(c.dp));
  return { recu, dossier, courts: courts.map(c => c.cours_code), ok: !courts.length };
}
export const autonomieDe = c => Math.max(autonomieMarquee(c), Number(c.autonomie_placee) || 0);

/** Le badge de l'autonomie : vert = tout est placé, orange = il en reste, brique = plus que l'UE n'en porte (refusé à l'écriture). */
/* LA RÈGLE DES ATTRIBUTIONS. Recopie d'`analyseAutonomieUE` : l'autonomie des PROFESSEURS (tous groupes) doit tenir entre l'autonomie du dossier × le
   multiple que tous les cours atteignent et × le multiple du cours le plus dédoublé. Par étudiant, on la montre à côté. */
const totalProf = (c, auto) => c.activites.filter(a => !!a.autonomie === auto && (auto || (a.vu_etudiant !== false && a.nature !== 'seconde_session')))
  .reduce((t, a) => t + (Number(a.periodes_groupe) || 0) * Math.max(1, Number(a.groupes) || 1), 0);
export function regleAutonomie(cours, porte) {
  const mults = cours.filter(c => Number(c.dp) > 0).map(c => {
    const ratio = totalProf(c, false) / Number(c.dp);
    return Math.abs(ratio - Math.round(ratio)) < 0.01 && Math.round(ratio) >= 1 ? Math.round(ratio) : Math.max(1, Math.floor(ratio));
  });
  const mMin = Math.max(1, mults.length ? Math.min(...mults) : 1), mMax = Math.max(mMin, mults.length ? Math.max(...mults) : 1);
  const prof = cours.reduce((t, c) => t + totalProf(c, true), 0);
  const min = (porte || 0) * mMin, max = (porte || 0) * mMax;
  return { prof, min, max, ok: prof >= min - 0.5 && prof <= max + 0.5, sous: prof < min - 0.5, trop: prof > max + 0.5 };
}
export function BadgeAutonomie({ placee, porte, regle = null }) {
  if (!porte && !placee) return <span className="pastille-etat" data-etat="neutre">pas d’autonomie</span>;
  if (regle && regle.prof > 0) {
    const etat = regle.trop ? 'corriger' : regle.sous ? 'surveiller' : 'reussi';
    return <span className="pastille-etat whitespace-nowrap" data-etat={etat}
      title={`Professeurs, tous groupes : ${nf(regle.prof)} p. — la règle des attributions demande entre ${nf(regle.min)} et ${nf(regle.max)} (autonomie du dossier × le multiple que tous les cours atteignent, × celui du cours le plus dédoublé). Un étudiant, qui n’est que dans un groupe par cours, en vit ${nf(placee)} sur les ${nf(porte)} du dossier.`}>
      autonomie {nf(regle.prof)} ({nf(regle.min)}{regle.max > regle.min ? `–${nf(regle.max)}` : ''}) · étudiant {nf(placee)} / {nf(porte)}</span>;
  }
  const etat = placee > porte + 0.01 ? 'corriger' : placee + 0.01 < porte ? 'surveiller' : 'reussi';
  return <span className="pastille-etat whitespace-nowrap" data-etat={etat}
    title={etat === 'surveiller' ? `${nf(porte - placee)} p. à placer, par une activité` : etat === 'corriger' ? 'Plus que le dossier de l’UE n’en porte : à vérifier' : 'Toute l’autonomie est placée'}>
    autonomie {nf(placee)} / {nf(porte)} p.</span>;
}

/** Un interrupteur : la nature d'un choix à deux positions (« dans le cours » / « sur l'autonomie »). */
function Interrupteur({ actif, onClick, titre, disabled }) {
  return (
    <button type="button" onClick={onClick} title={titre} disabled={disabled} role="switch" aria-checked={actif}
      className={`relative inline-flex h-6 w-11 flex-none items-center rounded-full transition disabled:opacity-40 ${actif ? 'bg-iip-turquoise' : 'bg-slate-300'}`}>
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${actif ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  );
}

/** Le chemin vers la DUE de l'UE : l'atelier de l'unité, face « Décrire ». */
function ouvrirDUE(section, ue) {
  try { localStorage.setItem('lucie.atelierUE', JSON.stringify({ ...JSON.parse(localStorage.getItem('lucie.atelierUE') || '{}'), section, ue })); } catch { /* */ }
  window.location.href = '/organisation?onglet=unite&face=descriptif';
}

/* LA FICHE DE CONCEPTION À IMPRIMER : une UE, ou toutes celles d'une section (une page chacune). */
export async function imprimerConception(section, ues, annee) {
  try {
    const r = await fetch(`/api/grille/conception/document?section=${encodeURIComponent(section)}&ue_num=${ues.join(',')}&annee=${encodeURIComponent(annee)}`, { headers: authHeaders() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'La fiche n’a pas pu être composée.');
    ouvrirApercu({ html: j.html, titre: j.titre, sousTitre: j.sous, nomFichier: j.nom, envoiPossible: false, astuceImpression: 'A4 portrait' });
  } catch (x) { informer(`❌ ${x.message}`); }
}
export default function FicheConceptionUE({ section, ueNum, onFermer, vueInitiale = 'verre', integre = false, onChange, annee: anneeImposee }) {
  const ETAPE_DE = { activites: 1, temps: 2, modalites: 3, groupes: 4, synthese: 5 };
  const [doc23, setDoc23] = useState(false);
  const [vue, setVue] = useState(({ verre: 'activites', evaluation: 'modalites' })[vueInitiale] || vueInitiale);
  const enVerre = !!ETAPE_DE[vue];
  const [labo, setLabo] = useState(null);
  const [revVerre, setRevVerre] = useState(0);
  const { passe } = useDroits();
  const peutEcrire = passe('admin', 'editeur') || passe('coordination');
  const annee = anneeImposee || getAnnee();
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [cours, setCours] = useState([]);
  const [modifies, setModifies] = useState(new Set());
  const [occupe, setOccupe] = useState(false);
  const [evalPour, setEvalPour] = useState(null);   // le cours dont on règle l'évaluation (petit écran)

  const charger = () => appel(`/api/grille/conception?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}&ue_num=${ueNum}`)
    .then(x => { setD(x); setModifies(new Set());
      setCours(x.cours.map(c => ({ ...c, activites: c.activites.map(a => ({ ...a, autonomie: !!a.autonomie, nature: natureDe(a, x.types_activite) })) }))); })
    .catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, [section, ueNum]); // eslint-disable-line

  const cap = useMemo(() => new Map((d?.types_local || []).map(t => [t.id, Number(t.capacite) || 0])), [d]);
  const autoPlacee = cours.reduce((t, c) => t + autonomieDe(c), 0);
  // Ce qui était placé au chargement : une UE déjà au-delà du dossier (attributions reprises telles quelles) se retouche.
  const autoInitiale = useMemo(() => (d ? d.cours.reduce((t, c) => t + autonomieDe({ ...c, activites: c.activites.map(a => ({ ...a, autonomie: !!a.autonomie })) }), 0) : 0), [d]);
  const sousDossier = cours.filter(c => c.dp && recuDossier(c) + 0.01 < c.dp);
  const bilan = bilanUE(cours, d?.autonomie_ue);

  const changer = (code, f) => { setCours(cs => cs.map(c => (c.cours_code === code ? f(c) : c))); setModifies(m => new Set(m).add(code)); };
  const changerAct = (code, i, champs) => changer(code, c => ({ ...c, activites: c.activites.map((a, j) => (j === i ? { ...a, ...champs } : a)) }));
  /* Les lignes à l'écran : chaque activité porte la ligne d'autonomie de même type (la première non encore prise). */
  const lignesDe = c => {
    const prises = new Set(), lignes = [];
    c.activites.forEach((a, i) => {
      if (a.autonomie) return;
      const j = c.activites.findIndex((b, k) => b.autonomie && !prises.has(k) && b.activite_id && b.activite_id === a.activite_id);
      if (j >= 0) prises.add(j);
      lignes.push({ i, j: j >= 0 ? j : null });
    });
    c.activites.forEach((a, i) => { if (a.autonomie && !prises.has(i)) lignes.push({ i, j: null }); });
    return lignes.sort((x, y) => x.i - y.i);
  };
  const poserAutonomie = (c, i, j, v) => {
    const n = Number(v) || 0;
    if (j != null) {
      if (n > 0) changerAct(c.cours_code, j, { periodes_groupe: v });
      else changer(c.cours_code, x => ({ ...x, activites: x.activites.filter((_, k) => k !== j) }));
      return;
    }
    if (n <= 0) return;
    const a = c.activites[i];
    changer(c.cours_code, x => ({ ...x, activites: [...x.activites, { ...a, id: null, materiels: [], periodes_groupe: v, autonomie: true }] }));
  };
  async function poserPlafond(c, v) {
    const plafond = v === '' ? null : Number(v);
    if ((plafond || null) === (c.plafond || null)) return;
    setCours(cs => cs.map(x => (x.cours_code === c.cours_code ? { ...x, plafond } : x)));
    try { await appel('/api/grille/simulateur/plafond', { method: 'PUT', body: JSON.stringify({ annee, section, cours_code: c.cours_code, plafond }) }); onChange?.(); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function basculerMateriel(c, i, mid) {
    const a = c.activites[i]; if (!a.id) return;
    const coche = !(a.materiels || []).includes(mid);
    setCours(cs => cs.map(x => (x.cours_code !== c.cours_code ? x : { ...x, activites: x.activites.map((aa, j) => (j !== i ? aa
      : { ...aa, materiels: coche ? [...(aa.materiels || []), mid] : (aa.materiels || []).filter(m => m !== mid) })) })));
    try { await appel('/api/grille/croisement-locaux', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: ueNum, cours_code: c.cours_code, id: a.id, materiel_id: mid, coche }) }); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function choisirLocal(code, i, v) {
    if (!String(v).startsWith('reg:')) { changerAct(code, i, { type_local_id: v ? Number(v) : null }); return; }
    try {
      const r0 = (d.registre || []).find(r => r.type === v.slice(4));
      const r = await appel('/api/grille/simulateur/types', { method: 'PUT', body: JSON.stringify({ section, types: [...d.types_local, { libelle: r0.type, capacite: Number(r0.max) || 0 }] }) });
      setD(x => ({ ...x, types_local: r.types }));
      changerAct(code, i, { type_local_id: r.types.find(t => t.libelle === r0.type)?.id || null });
    } catch (e) { informer(`❌ ${e.message}`); }
  }
  const registreLibre = () => (d?.registre || []).filter(r => !(d?.types_local || []).some(t => String(t.libelle).toLowerCase() === String(r.type).toLowerCase()));
  const ajouter = (code, quoi) => {
    const types = d.types_activite;
    const auditoire = types.find(x => /auditoire/i.test(x.libelle)) || types[0];
    // L'ÉVALUATION N'EST PAS UNE LIGNE DE PLUS : elle entre à 4 périodes, enregistrée, et son cadre s'ouvre sous le cours.
    if (quoi === 'evaluation') { setEvalPour(code); if (!cours.find(x => x.cours_code === code)?.activites.some(estEvalF)) periodesEval(code, 'evaluation', 4); return; }
    const nature = quoi === 'autonomie' ? 'enseignement' : quoi;
    const t = nature === 'evaluation' ? types.find(x => x.role === 'evaluation') : nature === 'remediation' ? types.find(x => /^rem[ée]diation$/i.test(x.libelle)) : auditoire;
    changer(code, c => ({ ...c, activites: [...c.activites, { id: null, activite_id: t?.id || null, libelle: t?.libelle || '', nature,
      periodes_groupe: quoi === 'evaluation' ? 4 : quoi === 'enseignement' ? 0 : 2, groupes: 1, vu_etudiant: true, type_local_id: null, max_groupe: null,
      autonomie: quoi === 'autonomie' }] }));
  };
  /** Le corps envoyé à PUT /api/grille/cours pour un cours. */
  const corpsCours = c => ({ annee_scolaire: annee, section, ue_num: ueNum, num_organisation: 1,
    cours_code: c.cours_code, autonomie_placee: autonomieMarquee(c) || Number(c.autonomie_placee) || 0, evaluation_mode: c.evaluation_mode,
    activites: c.activites.filter(a => a.activite_id).map(a => ({ id: a.id, activite_id: a.activite_id, periodes: Math.round((Number(a.periodes_groupe) || 0) * Math.max(1, Number(a.groupes) || 1) * 100) / 100,
      groupes: Math.max(1, Number(a.groupes) || 1), vu_etudiant: a.vu_etudiant !== false, nature: a.nature, type_local_id: a.type_local_id, max_groupe: a.max_groupe,
      autonomie: !!a.autonomie, date_debut: a.date_debut || null, date_fin: a.date_fin || null })) });
  /* LE CADRE DE L'ÉVALUATION : périodes d'évaluation et de remédiation, mode — enregistrés tout de suite dans la grille. Les
     périodes se prennent sur l'activité d'enseignement la plus longue du cours, qui garde au moins une période. */
  const [etatEval, setEtatEval] = useState('');
  const estEvalF = a => natureDe(a, d.types_activite) === 'evaluation';
  const estRemF = a => natureDe(a, d.types_activite) === 'remediation';
  async function sauverCours(c1) {
    setEtatEval('enregistrement…');
    try { await appel('/api/grille/cours', { method: 'PUT', body: JSON.stringify(corpsCours(c1)) }); await charger(); onChange?.(); setEtatEval('✓ enregistré'); }
    catch (e) { setEtatEval(`❌ ${e.message}`); }
  }
  function periodesEval(code, kind, n) {
    const c0 = cours.find(x => x.cours_code === code);
    if (!c0) return;
    const types = d.types_activite, est = kind === 'evaluation' ? estEvalF : estRemF;
    let acts = c0.activites.map(a => ({ ...a }));
    let k = acts.findIndex(est);
    if (k < 0) {
      if (!n) return;
      const t = types.find(x => (kind === 'evaluation' ? x.role === 'evaluation' || /valuation/i.test(x.libelle) : /^rem[ée]diation$/i.test(x.libelle)));
      if (!t) return;
      acts.push({ id: null, activite_id: t.id, libelle: t.libelle, nature: kind, periodes_groupe: 0, groupes: 1, vu_etudiant: true, type_local_id: null, max_groupe: null, autonomie: false });
      k = acts.length - 1;
    }
    const delta = n - (Number(acts[k].periodes_groupe) || 0);
    acts[k].periodes_groupe = n;
    let src = -1;
    acts.forEach((a, i) => { if (i !== k && !a.autonomie && !estEvalF(a) && !estRemF(a) && (src < 0 || Number(a.periodes_groupe) > Number(acts[src].periodes_groupe))) src = i; });
    if (src >= 0 && Number(acts[src].periodes_groupe) - delta >= 1) acts[src].periodes_groupe = Number(acts[src].periodes_groupe) - delta;
    if (!n) acts = acts.filter((_, i) => i !== k);
    sauverCours({ ...c0, activites: acts });
  }
  function modeEval(code, m) { const c0 = cours.find(x => x.cours_code === code); if (c0) sauverCours({ ...c0, evaluation_mode: m }); }

  async function enregistrer() {
    if (autoPlacee > (d.autonomie_ue || 0) + 0.01 && autoPlacee > autoInitiale + 0.01) { informer(`❌ L’UE porte ${nf(d.autonomie_ue)} p. d’autonomie : on ne peut pas en placer ${nf(autoPlacee)}.`); return; }
    setOccupe(true);
    try {
      for (const c of cours.filter(x => modifies.has(x.cours_code))) {
        const r = await appel('/api/grille/cours', { method: 'PUT', body: JSON.stringify(corpsCours(c)) });
        if (r.repli?.applique) await informer(`${c.cours_code} : plus aucune activité — le cours reprend son contenu du dossier (${r.repli.periodes} p.).`);
      }
      await charger(); onChange?.();
    } catch (e) { informer(`❌ ${e.message}`); } finally { setOccupe(false); }
  }

  const chargerLabo = async () => {
    try {
      const [g, t] = await Promise.all([
        appel(`/api/grille?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`),
        appel(`/api/grille/activites?section=${encodeURIComponent(section)}`)]);
      const u = (g.ues || []).find(x => Number(x.ue_num) === Number(ueNum) && !String(x.cle || '').includes('#')) || (g.ues || []).find(x => Number(x.ue_num) === Number(ueNum));
      setLabo({ u: u || null, types: Array.isArray(t) ? t : [] }); setRevVerre(r => r + 1);
    } catch (e) { setLabo({ u: null, types: [], erreur: e.message }); }
  };
  useEffect(() => { if (enVerre) chargerLabo(); }, [section, ueNum, annee, enVerre]); // eslint-disable-line

  /* L'UNITÉ SE CONÇOIT EN CINQ ÉTAPES, ET L'ON ENTRE PAR LE VERRE : 1 les types d'activités (sans calcul) · 2 la répartition du
     temps, évaluation comprise (0 = continue) · 3 l'évaluation · 4 les groupes et les prévisions · 5 la synthèse. */
  const ETAPES = [['activites', 'Les activités'], ['temps', 'Le temps'], ['modalites', 'L’évaluation'], ['groupes', 'Les groupes'], ['synthese', 'La synthèse']];
  const iVue = ETAPES.findIndex(([k]) => k === vue);
  const onglets = (
    <div className="flex items-center gap-3 flex-wrap">
      <TrainEtapes choisie={vue} onChoisir={k => setVue(k)}
        etapes={ETAPES.map(([k, l], i) => ({ cle: k, numero: i + 1, libelle: l, etat: iVue >= 0 && i < iVue ? 'fait' : 'avenir' }))} />
      <button type="button" className="bouton-sortir bouton !h-8 inline-flex items-center gap-1" title="La fiche de conception de l’UE : les cinq étapes, à imprimer"
        onClick={() => imprimerConception(section, [ueNum], annee)}><IconPrinter size={15} /> Imprimer</button>
      <button type="button" className="bouton-sortir bouton !h-8 inline-flex items-center gap-1" title="Document 2 (populations) et document 3 (attributions) de l’UE, pour la FWB"
        onClick={() => setDoc23(true)}><IconPrinter size={15} /> DOC2 / DOC3</button>
      {d && !integre && <span className="ml-auto"><BadgeAutonomie placee={autoPlacee} porte={d.autonomie_ue} regle={regleAutonomie(cours, d.autonomie_ue)} /></span>}
    </div>);

  const STATUT_DUE = { validee: ['reussi', 'DUE validée'], soumise: ['disponible', 'DUE soumise'], redaction: ['surveiller', 'DUE en rédaction'], absente: ['corriger', 'DUE à faire'] };
  /* LES QUATRE QUESTIONS, SOUS LE COURS (pas en fenêtre). */
  const panneauEval = c => {
    const ev = c.activites.find(estEvalF), rem = c.activites.find(estRemF);
    return (<div className="px-1 pb-2"><EvaluationCours key={c.cours_code} code={c.cours_code} cours={c} ueNum={ueNum} annee={annee} peutEcrire={peutEcrire}
      perEval={ev ? Number(ev.periodes_groupe) || 0 : 0} perRem={rem ? Number(rem.periodes_groupe) || 0 : 0} etat={etatEval}
      onPeriodes={(k, n) => periodesEval(c.cours_code, k, n)} onMode={m => modeEval(c.cours_code, m)} onDUE={() => charger()} /></div>);
  };
  const corps = erreur ? <div className="text-sm text-red-700">{erreur}</div> : !d ? <ChargementLucie texte="Lucie ouvre l’UE…" /> : (
    <div className="space-y-4">
      {onglets}
      {enVerre && (!labo ? <ChargementLucie texte="Lucie ouvre la structure de l’UE…" />
        : !labo.u ? <div className="text-sm text-slate-500">{labo.erreur || `L’UE ${ueNum} n’a pas encore de structure en ${annee} pour ${section}.`}</div>
        : <Suspense fallback={<ChargementLucie />}>
            {vue === 'activites' && <p className="text-second text-slate-500">Glissez dans chaque cours les types d’activités qu’il comprend — rien ne se calcule ici.</p>}
            {vue === 'temps' && <p className="text-second text-slate-500">Répartissez les périodes du dossier entre les activités ; une évaluation à 0 est continue.</p>}
            {vue === 'groupes' && <p className="text-second text-slate-500">Les étudiants prévus, les locaux et les groupes : cliquez un bloc du verre de droite pour le régler.</p>}
            <Verre sansRetour etape={ETAPE_DE[vue]} key={`${labo.u.cle}-${revVerre}`} u={labo.u} types={labo.types} annee={annee} section={section} peutEcrire={peutEcrire}
              onRetour={() => { setVue('detail'); charger(); }} onAnnee={() => {}} onEnregistre={() => { chargerLabo(); charger(); onChange?.(); }} />
            {vue === 'synthese' && <button type="button" className="bouton" onClick={() => { setVue('detail'); charger(); }}>Locaux et matériel des activités <IconArrowRight size={13} /></button>}
          </Suspense>)}
      {vue === 'detail' && <button type="button" className="bouton" onClick={() => setVue('synthese')}>← Retour à la synthèse</button>}

      {vue === 'evaluation' && (() => {
        const [etat, mot] = STATUT_DUE[d.due?.statut || 'absente'];
        return (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="pastille-etat" data-etat={etat}>{mot}</span>
              <span className="text-second text-slate-500">L’évaluation se lit de la DUE {annee} : elle ne se règle qu’à cet endroit.</span>
              <button type="button" className="bouton bouton-compact ml-auto" onClick={() => ouvrirDUE(section, ueNum)}>Ouvrir la DUE <IconArrowRight size={13} /></button>
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--c-filet)' }}>
              {cours.map(c => {
                const e = d.due?.evaluation?.[c.cours_code] || {};
                return (
                  <div key={c.cours_code} className="py-2 grid gap-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
                    <span><b>{c.cours_code}</b> {c.nom}
                      {peutEcrire && <button type="button" className="bouton bouton-compact ml-2" onClick={() => setEvalPour(c.cours_code)}>Régler</button>}
                      <span className="block text-second text-slate-500">{MODES_EVAL.find(m => m[0] === (c.evaluation_mode || 'examen'))?.[1]}</span></span>
                    <span><span className="text-slate-500">1re session : </span>{e.s1?.length ? e.s1.join(', ') : (() => {
                      // SANS DUE, CE QUI EST PRÉVU : les activités d'évaluation du cours, et leur durée en heures.
                      const ev = c.activites.filter(a => a.nature === 'evaluation');
                      const h = p => { const m = Math.round((Number(p) || 0) * 50); return `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
                      return ev.length ? <span>{ev.map(a => `${a.libelle || 'Évaluation'} · ${h(a.periodes_groupe)}`).join(', ')} <span className="text-slate-400">(prévu, DUE à préciser)</span></span>
                        : <span className="text-slate-400">à préciser dans la DUE</span>;
                    })()}</span>
                    <span><span className="text-slate-500">2e session : </span>{e.s2?.length ? e.s2.join(', ') : <span className="text-slate-400">à préciser dans la DUE</span>}</span>
                  {evalPour === c.cours_code && <div className="md:col-span-3">{panneauEval(c)}</div>}
                  </div>);
              })}
            </div>
          </div>);
      })()}

      {vue === 'detail' && (() => {
        /* UN TABLEAU SOBRE (maquette B validée) : un seul en-tête de colonnes pour toute l'UE, chaque cours en intertitre ;
           les cellules se lisent comme du texte et deviennent un champ au survol ou au clic (`.champ-discret`). */
        const COLS = `minmax(0,1.4fr) 7.5rem 3.5rem 6rem 6.5rem minmax(7rem,1fr) 3.5rem ${(d.materiels || []).length ? 'minmax(0,1fr) ' : ''}2rem`;
        return (
          <div className="text-sm">
            <div className="grid gap-2 px-1 py-1.5 text-mention uppercase tracking-wide text-slate-400 border-b" style={{ gridTemplateColumns: COLS, borderColor: 'var(--c-filet)' }}>
              <span>Activité</span><span>Nature</span><span className="text-right">Pér.</span><span>Autonomie</span><span className="text-right" title="Périodes + autonomie, et leur durée (une période = 50 minutes)">Total</span><span>Local</span><span className="text-right" title="Plafond de l’activité">Max.</span>
              {(d.materiels || []).length > 0 && <span>Matériel</span>}<span />
            </div>
            {cours.map(c => {
              /* LE COURS ET L'AUTONOMIE SE LISENT CHACUN CONTRE LE DOSSIER : les périodes du cours (hors autonomie) contre celles du dossier ; l'autonomie contre
                 celle de l'UE (celle du cours seul quand l'UE n'a qu'un cours, sinon celle de toute l'UE entre parenthèses). */
              const r = recuDossier(c) - autonomieDe(c), okCours = !c.dp || r + 0.01 >= c.dp, ok = okCours;
              const autUE = Number(d.autonomie_ue) || 0, autC = autonomieDe(c), autTout = cours.reduce((t, x) => t + autonomieDe(x), 0);
              const okAut = autTout + 0.01 >= autUE;
              return (
                <div key={c.cours_code} className="pt-2">
                  <div className="flex items-baseline gap-2 flex-wrap px-1 pb-1">
                    <b>{c.cours_code} {c.nom}</b>
                    <span className="text-second text-slate-400">{c.dp} p. du dossier{c.ct_pp ? ` · ${c.ct_pp}` : ''}{c.stage ? ' · stage' : ''}</span>
                    <span className="text-second" style={{ color: okCours ? 'var(--c-reussi)' : ok ? 'rgb(var(--gris-500))' : 'var(--c-refuse)' }}
                      title={`Périodes du cours, hors autonomie, contre celles du dossier : elles sont obligatoires pour chaque étudiant. L’autonomie peut servir à la remédiation et ne concerner que certains étudiants.`}>{okCours ? '✓' : ok ? '≈' : '⚠'} cours {nf(r)}/{c.dp}</span>
                    {(autC > 0 || autUE > 0) && <span className="text-second" style={{ color: okAut ? 'var(--c-reussi)' : 'rgb(var(--gris-500))' }}
                      title="L’autonomie prise par ce cours, contre celle que le dossier donne à l’UE">
                      + {okAut ? '✓ ' : ''}autonomie {nf(autC)}{cours.length === 1 ? `/${nf(autUE)}` : ` (UE : ${nf(autTout)}/${nf(autUE)})`}</span>}
                    {/* LES PAPIERS : quand les attributions disent autre chose que ce que vivent les étudiants, l'écart se lit ici. */}
                    {c.papiers && (Math.abs(c.papiers.periodes - c.papiers.reel_periodes) > 0.01 || Math.abs(c.papiers.autonomie - c.papiers.reel_autonomie) > 0.01) && (
                      <span className="text-second whitespace-nowrap" style={{ color: 'var(--c-attente)' }}
                        title={`Attributions (les papiers) : ${nf(c.papiers.periodes)} p. + ${nf(c.papiers.autonomie)} aut. · Ce que vivent les étudiants (chaque groupe suit le groupe le mieux servi) : ${nf(c.papiers.reel_periodes)} p. + ${nf(c.papiers.reel_autonomie)} aut.`}>
                        papiers {nf(c.papiers.periodes)} + {nf(c.papiers.autonomie)} aut. · réel {nf(c.papiers.reel_periodes)} + {nf(c.papiers.reel_autonomie)} aut.</span>)}
                    {(() => { const t = c.activites.reduce((x, a) => x + (Number(a.periodes_groupe) || 0), 0);
                      return <span className="text-second text-slate-500 ml-auto tabular-nums" title="Toutes les activités du cours, autonomie comprise ; une période = 50 minutes">total {nf(t)} p. · {heures(t)}</span>; })()}
                  </div>
                  {/* UNE LIGNE PAR ACTIVITÉ : la ligne d'autonomie d'une activité (même type) se lit dans la colonne Autonomie de cette activité ;
                      la base garde ses deux lignes. Une autonomie sans activité du même type reste une ligne à part. */}
                  {lignesDe(c).map(({ i, j }) => { const a = c.activites[i]; const aut = j != null ? c.activites[j] : null; return (
                    <div key={`${i}-${j ?? ''}`} className="grid gap-2 items-center px-1 py-0.5 border-b" style={{ gridTemplateColumns: COLS, borderColor: 'var(--c-filet-pale, #F0F2F5)' }}>
                      <select className="champ-discret" value={a.activite_id || ''} aria-label="Activité"
                        onChange={e => { const t = d.types_activite.find(x => x.id === Number(e.target.value)); changerAct(c.cours_code, i, { activite_id: t?.id || null, libelle: t?.libelle || '' }); }}>
                        <option value="">— choisir —</option>
                        {d.types_activite.map(t => <option key={t.id} value={t.id}>{t.libelle}</option>)}</select>
                      <select className="champ-discret text-slate-600" value={a.nature} aria-label="Nature" onChange={e => changerAct(c.cours_code, i, { nature: e.target.value })}>
                        {NATURES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                      <input className="champ-discret tabular-nums" type="number" min="0" step="any" value={a.periodes_groupe} aria-label="Périodes" title={`${Math.round((Number(a.periodes_groupe) || 0) * 50 / 6) / 10} h (périodes de 50 minutes)`}
                        onChange={e => changerAct(c.cours_code, i, { periodes_groupe: e.target.value })} />
                      {a.autonomie
                        ? <button type="button" className="text-left text-second px-1.5" style={{ color: 'var(--c-principal)', fontWeight: 600 }}
                            title="Toute l’activité est prise sur l’autonomie de l’UE : cliquer pour la remettre dans les périodes du cours"
                            onClick={() => changerAct(c.cours_code, i, { autonomie: false })}>tout sur l’autonomie</button>
                        : <span className="flex items-center gap-1">
                            <input className="champ-discret tabular-nums !w-14" type="number" min="0" step="any" value={aut ? aut.periodes_groupe : ''} placeholder="—"
                              aria-label="Périodes d’autonomie de l’activité" title={aut ? `${nf(aut.periodes_groupe)} p. prises sur l’autonomie de l’UE, en plus des ${nf(a.periodes_groupe)} p. du cours` : 'Ajouter des périodes prises sur l’autonomie de l’UE'}
                              onChange={e => poserAutonomie(c, i, j, e.target.value)} />
                            {aut && <span className="text-mention text-slate-400">aut.</span>}</span>}
                      {(() => { const t = (Number(a.periodes_groupe) || 0) + (aut ? Number(aut.periodes_groupe) || 0 : 0);
                        return <span className="text-right tabular-nums whitespace-nowrap" title="Périodes + autonomie ; une période = 50 minutes">{nf(t)} p. <span className="text-slate-400">· {heures(t)}</span></span>; })()}
                      {/* LE LOCAL SE LIT ICI, IL SE CHOISIT DANS LOCAUX : Organisation → Locaux. (Le verre de l'UE, plus bas, garde son propre réglage.) */}
                      {(() => { const t = d.types_local.find(x => x.id === a.type_local_id);
                        return <a href="/organisation?onglet=locaux" className="champ-discret truncate hover:underline"
                          style={!t ? { color: 'var(--c-attente)' } : undefined}
                          title="Le local d’une activité se règle dans Organisation → Locaux">
                          {t ? `${t.libelle}${t.capacite ? ` · ${t.capacite} pl.` : ''}` : 'à choisir'}</a>; })()}
                      <input className="champ-discret tabular-nums" type="number" min="1" value={a.max_groupe || ''} placeholder={c.plafond ? String(c.plafond) : '—'} aria-label="Plafond de l’activité"
                        onChange={e => changerAct(c.cours_code, i, { max_groupe: e.target.value ? Number(e.target.value) : null })} />
                      {(d.materiels || []).length > 0 && <div className="flex flex-wrap gap-x-2 text-second" title={a.id ? '' : 'Enregistrez d’abord cette activité'}>
                        {d.materiels.map(m => <label key={m.id} className="inline-flex items-center gap-1 whitespace-nowrap">
                          <input type="checkbox" disabled={!a.id} checked={(a.materiels || []).includes(m.id)} onChange={() => basculerMateriel(c, i, m.id)} />{m.libelle}</label>)}</div>}
                      <span className="text-right">{c.activites.length > 1 && <button className="text-slate-300 hover:text-red-700" title="Retirer cette activité"
                        onClick={() => changer(c.cours_code, x => ({ ...x, activites: x.activites.filter((_, k) => k !== i && k !== j) }))}><IconTrash size={13} /></button>}</span>
                    </div>); })}
                  <div className="flex items-center gap-3 px-1 py-1.5 text-second">
                    <select className="champ-discret !w-auto text-iip-blue" value="" aria-label="Ajouter une activité"
                      onChange={e => { if (e.target.value) ajouter(c.cours_code, e.target.value); }}>
                      <option value="">+ activité</option>
                      <option value="enseignement">Un module (couper le cours)</option>
                      <option value="autonomie">Une activité sur l’autonomie</option>
                      <option value="remediation">Une remédiation</option>
                      <option value="evaluation">Une évaluation (4 p.)</option>
                      <option value="seconde_session">La seconde session</option>
                    </select>
                    <span className="text-slate-400">· plafond du cours</span>
                    <input className="champ-discret !w-16 tabular-nums" type="number" min="1" key={`pl${c.plafond}`} defaultValue={c.plafond || ''} placeholder="—"
                      aria-label="Plafond du cours" onBlur={e => poserPlafond(c, e.target.value)} />
                  </div>
                  {evalPour === c.cours_code && panneauEval(c)}
                </div>);
            })}
            <div className="flex items-center gap-3 pt-2">
              <span className="text-second text-slate-500 min-w-0">{modifies.size ? `${modifies.size} cours modifié(s), pas encore enregistré(s).` : 'Tout est enregistré.'}</span>
              {modifies.size > 0 && <button className="bouton bouton-fort ml-auto" disabled={occupe} onClick={enregistrer}><IconDeviceFloppy size={14} /> Enregistrer</button>}
            </div>
          </div>);
      })()}
    </div>);

  const fenetreDoc23 = doc23 && <Suspense fallback={null}><Doc23Modal ue_num={ueNum} section={section} ue_nom={d?.nom || ''} annee={annee} onClose={() => setDoc23(false)} /></Suspense>;
  if (integre) return <>{fenetreDoc23}{corps}</>;
  return (<>
    {fenetreDoc23}
    <Fenetre large="pleine" titre={`Concevoir l’UE ${ueNum}${d ? ` — ${d.nom}` : ''}`}
      sous={d ? `${section} · ${d.bloc || 'sans bloc'}${d.quad ? ` · Q${String(d.quad).replace(/^Q/i, '')}` : ''} · ${annee}${d.ects ? ` · ${d.ects} ECTS` : ''}` : ''}
      onFermer={onFermer} pied={<><span className="flex-1" /><button className="bouton" onClick={onFermer}>Fermer</button></>}>
      {corps}
    </Fenetre>
  </>);
}
