// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LA FICHE DE CONCEPTION D'UNE UE.
   3.5.824. Trois onglets : la structure (le verre du laboratoire), les activités, l'évaluation — lue de la DUE, modifiable dans
   la DUE. `integre` : le contenu du volet de l'étape 2, sans fenêtre. L'écriture passe par PUT /api/grille/cours. */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { IconTrash, IconDeviceFloppy, IconCheck, IconAlertTriangle, IconArrowRight } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { informer } from '../lib/dialogue.jsx';
import { Fenetre, EnteteCarte } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';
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

export default function FicheConceptionUE({ section, ueNum, onFermer, vueInitiale = 'verre', integre = false, onChange, annee: anneeImposee }) {
  const [vue, setVue] = useState(vueInitiale);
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
    const nature = quoi === 'autonomie' ? 'enseignement' : quoi;
    const t = nature === 'evaluation' ? types.find(x => x.role === 'evaluation') : nature === 'remediation' ? types.find(x => /^rem[ée]diation$/i.test(x.libelle)) : auditoire;
    changer(code, c => ({ ...c, activites: [...c.activites, { id: null, activite_id: t?.id || null, libelle: t?.libelle || '', nature,
      periodes_groupe: quoi === 'evaluation' ? 4 : quoi === 'enseignement' ? 0 : 2, groupes: 1, vu_etudiant: true, type_local_id: null, max_groupe: null,
      autonomie: quoi === 'autonomie' }] }));
    // UNE ÉVALUATION AJOUTÉE POSE SES QUESTIONS : continue ou examen, sa forme, la remédiation, la seconde session.
    if (quoi === 'evaluation') setEvalPour(code);
  };
  /** Le corps envoyé à PUT /api/grille/cours pour un cours. */
  const corpsCours = c => ({ annee_scolaire: annee, section, ue_num: ueNum, num_organisation: 1,
    cours_code: c.cours_code, autonomie_placee: autonomieMarquee(c) || Number(c.autonomie_placee) || 0, evaluation_mode: c.evaluation_mode,
    activites: c.activites.filter(a => a.activite_id).map(a => ({ id: a.id, activite_id: a.activite_id, periodes: Math.round((Number(a.periodes_groupe) || 0) * Math.max(1, Number(a.groupes) || 1) * 100) / 100,
      groupes: Math.max(1, Number(a.groupes) || 1), vu_etudiant: a.vu_etudiant !== false, nature: a.nature, type_local_id: a.type_local_id, max_groupe: a.max_groupe,
      autonomie: !!a.autonomie, date_debut: a.date_debut || null, date_fin: a.date_fin || null })) });
  /** Les réponses du petit écran : le mode et la remédiation vont à la grille, les formes à la DUE (là où elle est vide). */
  async function reglerEvaluation(code, r) {
    const types = d.types_activite;
    const tRem = types.find(x => /^rem[ée]diation$/i.test(x.libelle));
    const c0 = cours.find(x => x.cours_code === code);
    if (!c0) return;
    let activites = c0.activites;
    const aRem = activites.some(a => natureDe(a, types) === 'remediation');
    if (r.remediation && !aRem) activites = [...activites, { id: null, activite_id: tRem?.id || null, libelle: tRem?.libelle || 'Remédiation', nature: 'remediation',
      periodes_groupe: Number(r.periodes_remediation) || 2, groupes: 1, vu_etudiant: true, type_local_id: null, max_groupe: null, autonomie: false }];
    const c1 = { ...c0, evaluation_mode: r.mode, activites };
    setOccupe(true);
    try {
      await appel('/api/grille/cours', { method: 'PUT', body: JSON.stringify(corpsCours(c1)) });
      const s1 = [...r.formes, ...(r.mode !== 'examen' ? ['continue'] : [])];
      const s2 = r.s2_meme ? r.formes : r.formes_s2;
      const x = await appel(`/api/due/${ueNum}/evaluation-cours?annee=${encodeURIComponent(annee)}`, { method: 'PUT', body: JSON.stringify({ cours_code: code, s1, s2 }) });
      setEvalPour(null);
      await charger(); onChange?.();
      await informer(x.rempli?.length ? `${code} : évaluation réglée, et reprise dans la DUE (${x.rempli.map(k => (k === 's1' ? '1re session' : '2e session')).join(' et ')}). La DUE reste à relire.`
        : `${code} : évaluation réglée. ${x.raison || ''}`);
    } catch (e) { informer(`❌ ${e.message}`); } finally { setOccupe(false); }
  }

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
  useEffect(() => { if (vue === 'verre') chargerLabo(); }, [section, ueNum, annee, vue]); // eslint-disable-line

  const ONGLETS = [['verre', 'La structure'], ['detail', 'Les activités'], ['evaluation', 'L’évaluation']];
  const onglets = integre ? (
    <div className="flex items-center gap-1 border-b border-slate-200">
      {ONGLETS.map(([k, l]) => (
        <button key={k} type="button" onClick={() => { setVue(k); if (k !== 'verre') charger(); }}
          className={`onglet-page ${vue === k ? 'onglet-page-actif' : ''}`}>{l.replace(/^(La |Les |L’)/, '')}</button>))}
    </div>) : (
    <div className="flex items-center gap-4 border-b" style={{ borderColor: 'var(--c-filet)' }}>
      {ONGLETS.map(([k, l]) => (
        <button key={k} type="button" onClick={() => { setVue(k); if (k !== 'verre') charger(); }}
          className={vue === k ? 'onglet-page onglet-page-actif' : 'onglet-page'}>{l}</button>))}
      {d && <span className="ml-auto pb-1"><BadgeAutonomie placee={autoPlacee} porte={d.autonomie_ue} regle={regleAutonomie(cours, d.autonomie_ue)} /></span>}
    </div>);

  const STATUT_DUE = { validee: ['reussi', 'DUE validée'], soumise: ['disponible', 'DUE soumise'], redaction: ['surveiller', 'DUE en rédaction'], absente: ['corriger', 'DUE à faire'] };
  const corps = erreur ? <div className="text-sm text-red-700">{erreur}</div> : !d ? <ChargementLucie texte="Lucie ouvre l’UE…" /> : (
    <div className="space-y-4">
      {onglets}
      {vue === 'verre' && (!labo ? <ChargementLucie texte="Lucie ouvre la structure de l’UE…" />
        : !labo.u ? <div className="text-sm text-slate-500">{labo.erreur || `L’UE ${ueNum} n’a pas encore de structure en ${annee} pour ${section}.`}</div>
        : <Suspense fallback={<ChargementLucie />}>
            <p className="text-second text-slate-500">Glisser une activité dans un cours ; tirer le haut d’une activité pour ses périodes.</p>
            <Verre sansRetour key={`${labo.u.cle}-${revVerre}`} u={labo.u} types={labo.types} annee={annee} section={section} peutEcrire={peutEcrire}
              onRetour={() => { setVue('detail'); charger(); }} onAnnee={() => {}} onEnregistre={() => { chargerLabo(); charger(); onChange?.(); }} />
          </Suspense>)}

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
                </div>);
            })}
            <div className="flex items-center gap-3 pt-2">
              <span className="text-second text-slate-500 min-w-0">{modifies.size ? `${modifies.size} cours modifié(s), pas encore enregistré(s).` : 'Tout est enregistré.'}</span>
              {modifies.size > 0 && <button className="bouton bouton-fort ml-auto" disabled={occupe} onClick={enregistrer}><IconDeviceFloppy size={14} /> Enregistrer</button>}
            </div>
          </div>);
      })()}
    </div>);

  const petitEcran = evalPour && d && (
    <EvaluationCours code={evalPour} cours={cours.find(x => x.cours_code === evalPour)} occupe={occupe}
      aRemediation={(cours.find(x => x.cours_code === evalPour)?.activites || []).some(a => natureDe(a, d.types_activite) === 'remediation')}
      onFermer={() => setEvalPour(null)} onValider={r => reglerEvaluation(evalPour, r)} />);
  if (integre) return <>{corps}{petitEcran}</>;
  return (<>
    {petitEcran}
    <Fenetre large="pleine" titre={`Concevoir l’UE ${ueNum}${d ? ` — ${d.nom}` : ''}`}
      sous={d ? `${section} · ${d.bloc || 'sans bloc'}${d.quad ? ` · Q${String(d.quad).replace(/^Q/i, '')}` : ''} · ${annee}${d.ects ? ` · ${d.ects} ECTS` : ''}` : ''}
      onFermer={onFermer} pied={<><span className="flex-1" /><button className="bouton" onClick={onFermer}>Fermer</button></>}>
      {corps}
    </Fenetre>
  </>);
}

/* LE PETIT ÉCRAN DE L'ÉVALUATION D'UN COURS : quatre questions, posées quand on ajoute une évaluation (ou par « Régler »). */
const MODES_EVAL = [['examen', 'Examen de fin d’UE'], ['continue', 'Évaluation continue'], ['controles', 'Les deux : contrôles en cours et examen']];
const FORMES = [['ecrit', 'Écrit'], ['oral', 'Oral'], ['oral_jury', 'Oral devant jury'], ['pratique', 'Pratique'],
  ['travail', 'Travail individuel'], ['travail_groupe', 'Travail de groupe']];
function EvaluationCours({ code, cours, aRemediation, occupe, onFermer, onValider }) {
  const [mode, setMode] = useState(cours?.evaluation_mode || 'examen');
  const [formes, setFormes] = useState([]);
  const [remediation, setRemediation] = useState(aRemediation ? 'oui' : '');
  const [periodes, setPeriodes] = useState(2);
  const [s2Meme, setS2Meme] = useState('');
  const [formesS2, setFormesS2] = useState([]);
  const bascule = (l, set, k) => set(l.includes(k) ? l.filter(x => x !== k) : [...l, k]);
  const manque = !formes.length ? 'Choisissez au moins une forme d’épreuve.' : !remediation ? 'Dites s’il y a une remédiation.'
    : !s2Meme ? 'Dites comment se passe la seconde session.' : s2Meme === 'autre' && !formesS2.length ? 'Choisissez la forme de la seconde session.' : null;
  const Cases = ({ l, set }) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">{FORMES.map(([k, lib]) => (
      <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={l.includes(k)} onChange={() => bascule(l, set, k)} />{lib}</label>))}</div>);
  const Q = ({ n, titre, children }) => (
    <div className="space-y-1.5"><div className="intertitre">{n}. {titre}</div>{children}</div>);
  return (
    <Fenetre titre={`L’évaluation du cours ${code}`} sous={cours?.nom || ''} onFermer={onFermer}
      pied={<>{manque && <span className="text-second text-slate-500 flex-1 min-w-0">{manque}</span>}{!manque && <span className="flex-1" />}
        <button className="bouton" onClick={onFermer}>Plus tard</button>
        <button className="bouton bouton-fort" disabled={!!manque || occupe}
          onClick={() => onValider({ mode, formes, remediation: remediation === 'oui', periodes_remediation: periodes, s2_meme: s2Meme === 'meme', formes_s2: formesS2 })}>
          Enregistrer</button></>}>
      <div className="space-y-4">
        <Q n={1} titre="Comment le cours est-il évalué ?">
          <div className="segments flex-wrap">{MODES_EVAL.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setMode(k)} className={mode === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{l}</button>))}</div>
        </Q>
        <Q n={2} titre="Sous quelle forme ?"><Cases l={formes} set={setFormes} /></Q>
        <Q n={3} titre="Une remédiation est-elle prévue ?">
          <div className="flex items-center gap-4 flex-wrap text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" checked={remediation === 'oui'} onChange={() => setRemediation('oui')} />Oui</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={remediation === 'non'} onChange={() => setRemediation('non')} />Non</label>
            {remediation === 'oui' && !aRemediation && <label className="flex items-center gap-1.5">périodes
              <input type="number" min={1} step={1} className="controle w-20" value={periodes} onChange={e => setPeriodes(e.target.value)} /></label>}
            {remediation === 'oui' && aRemediation && <span className="text-second text-slate-500">déjà prévue dans les activités du cours</span>}
          </div>
        </Q>
        <Q n={4} titre="La seconde session">
          <div className="flex items-center gap-4 flex-wrap text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" checked={s2Meme === 'meme'} onChange={() => setS2Meme('meme')} />Même forme qu’en première session</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={s2Meme === 'autre'} onChange={() => setS2Meme('autre')} />Une autre forme</label>
          </div>
          {s2Meme === 'autre' && <Cases l={formesS2} set={setFormesS2} />}
        </Q>
        <p className="text-second text-slate-500">Le mode et la remédiation vont à l’organisation du cours. Les formes entrent dans la DUE seulement là où elle est encore vide : ce qui y est déjà écrit ne change pas.</p>
      </div>
    </Fenetre>);
}
