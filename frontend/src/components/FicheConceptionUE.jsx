/* (CS) LA FICHE DE CONCEPTION D'UNE UE (3.5.783, Charles, 28 novembre 2026 : « je pense d'abord au pédagogique… J'analyse chaque UE :
   est-ce un cours unique, un cours en plusieurs modules (activités différentes) ? L'évaluation : continue, des contrôles, un examen —
   en fin d'UE, pas forcément en session. Une remédiation ? Une seconde session ? C'est le fameux verre en étapes : cours = activités ;
   je répartis l'autonomie pour faire ce que je veux. Je respecte aussi les conditions : la taille des groupes »).
   Une carte par cours : le mode d'évaluation, ses activités (nature, périodes que reçoit l'étudiant, local, maximum, groupes),
   l'autonomie placée ; en direct, « au moins le dossier » et ce que coûte un groupe. L'écriture passe par PUT /api/grille/cours,
   la porte du verre ; la seconde session ne compte pas dans le minimum (seuls les ajournés la passent). */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { IconPlus, IconTrash, IconDeviceFloppy, IconCheck, IconAlertTriangle } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { informer } from '../lib/dialogue.jsx';
import { Fenetre, TuileEtat, EnteteCarte } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';
import { groupesPour } from '../lib/groupes.js';
import { useDroits } from '../lib/droits.js';
// LE VERRE DU LABORATOIRE (3.5.814, Charles : « plus visuel, du glisser-déposer pour ajouter des modules, comme dans le labo ») :
// le même composant que le laboratoire, pas une copie.
const Verre = lazy(() => import('../pages/LaboratoireTemporel.jsx').then(m => ({ default: m.Verre })));

const NATURES = [['enseignement', 'Enseignement'], ['remediation', 'Remédiation'], ['evaluation', 'Évaluation'], ['seconde_session', 'Seconde session']];
const MODES = [['examen', 'Examen en fin d’UE'], ['controles', 'Contrôles et examen'], ['continue', 'Évaluation continue']];
const nf = v => Number(v || 0).toLocaleString('fr-BE', { maximumFractionDigits: 2 });
const natureDe = (a, types) => a.nature
  || (types.find(t => t.id === a.activite_id)?.role === 'evaluation' ? 'evaluation'
    : /rem[ée]diation/i.test(a.libelle || types.find(t => t.id === a.activite_id)?.libelle || '') ? 'remediation' : 'enseignement');
const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};

export default function FicheConceptionUE({ section, ueNum, onFermer, vueInitiale = 'verre' }) {
  const [vue, setVue] = useState(vueInitiale);
  const [labo, setLabo] = useState(null);   // { u, types } pour le verre
  const [revVerre, setRevVerre] = useState(0);
  const { passe } = useDroits();
  const peutEcrireVerre = passe('admin', 'editeur') || passe('coordination');
  const annee = getAnnee();
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [cours, setCours] = useState([]);
  const [modifies, setModifies] = useState(new Set());
  const [occupe, setOccupe] = useState(false);

  const charger = () => appel(`/api/grille/conception?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}&ue_num=${ueNum}`)
    .then(x => { setD(x); setModifies(new Set());
      setCours(x.cours.map(c => ({ ...c, activites: c.activites.map(a => ({ ...a, nature: natureDe(a, x.types_activite) })) }))); })
    .catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, [section, ueNum]); // eslint-disable-line

  const cap = useMemo(() => new Map((d?.types_local || []).map(t => [t.id, Number(t.capacite) || 0])), [d]);
  const n = Number(d?.effectif) || 0;
  const recu = c => c.activites.filter(a => a.vu_etudiant !== false && a.nature !== 'seconde_session').reduce((t, a) => t + (Number(a.periodes_groupe) || 0), 0);
  const autoPlacee = cours.reduce((t, c) => t + (Number(c.autonomie_placee) || 0), 0);
  const unGroupe = cours.reduce((t, c) => t + c.activites.reduce((s, a) => s + (Number(a.periodes_groupe) || 0), 0), 0);
  const avecN = cours.reduce((t, c) => t + c.activites.reduce((s, a) => s + (Number(a.periodes_groupe) || 0) * groupesPour(n, cap.get(a.type_local_id), a.max_groupe, c.plafond), 0), 0);
  const sousDossier = cours.filter(c => c.dp && recu(c) + 0.01 < c.dp);

  const changer = (code, f) => { setCours(cs => cs.map(c => (c.cours_code === code ? f(c) : c))); setModifies(m => new Set(m).add(code)); };
  const changerAct = (code, i, champs) => changer(code, c => ({ ...c, activites: c.activites.map((a, j) => (j === i ? { ...a, ...champs } : a)) }));
  // ÉCRITS AUSSITÔT (3.5.823) : le plafond du cours et le matériel d'une activité, par les portes de « Concevoir la section ».
  async function poserPlafond(c, v) {
    const plafond = v === '' ? null : Number(v);
    if ((plafond || null) === (c.plafond || null)) return;
    setCours(cs => cs.map(x => (x.cours_code === c.cours_code ? { ...x, plafond } : x)));
    try { await appel('/api/grille/simulateur/plafond', { method: 'PUT', body: JSON.stringify({ annee, section, cours_code: c.cours_code, plafond }) }); }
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
  // Un local du registre de l'école choisi ici rejoint d'abord les locaux de la section.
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
  const ajouter = (code, nature) => {
    const types = d.types_activite;
    const t = nature === 'evaluation' ? types.find(x => x.role === 'evaluation') : nature === 'remediation' ? types.find(x => /^rem[ée]diation$/i.test(x.libelle)) : types[0];
    changer(code, c => ({ ...c, activites: [...c.activites, { id: null, activite_id: t?.id || null, libelle: t?.libelle || '', nature,
      periodes_groupe: nature === 'enseignement' ? 0 : 2, groupes: 1, vu_etudiant: true, type_local_id: null, max_groupe: null }] }));
  };

  async function enregistrer() {
    setOccupe(true);
    try {
      for (const c of cours.filter(x => modifies.has(x.cours_code))) {
        const r = await appel('/api/grille/cours', { method: 'PUT', body: JSON.stringify({ annee_scolaire: annee, section, ue_num: ueNum, num_organisation: 1,
          cours_code: c.cours_code, autonomie_placee: Number(c.autonomie_placee) || 0, evaluation_mode: c.evaluation_mode,
          activites: c.activites.filter(a => a.activite_id).map(a => ({ activite_id: a.activite_id, periodes: Math.round((Number(a.periodes_groupe) || 0) * Math.max(1, Number(a.groupes) || 1) * 100) / 100,
            groupes: Math.max(1, Number(a.groupes) || 1), vu_etudiant: a.vu_etudiant !== false, nature: a.nature, type_local_id: a.type_local_id, max_groupe: a.max_groupe,
            date_debut: a.date_debut || null, date_fin: a.date_fin || null })) }) });
        if (r.repli?.applique) await informer(`${c.cours_code} : plus aucune activité — le cours reprend son contenu du dossier (${r.repli.periodes} p.).`);
      }
      await charger();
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
  useEffect(() => { chargerLabo(); }, [section, ueNum, annee]); // eslint-disable-line

  if (vue === 'verre') return (
    <Fenetre large="pleine" titre={`Concevoir l’UE ${ueNum}${d ? ` — ${d.nom}` : ''}`}
      sous={`${section} · ${annee} · glisser une activité dans un cours ; tirer le haut d’une activité pour ses périodes`}
      onFermer={onFermer}
      pied={<><span className="flex-1" /><button className="bouton" onClick={() => { setVue('detail'); charger(); }}>Paramètres : nature, local, plafonds</button>
        <button className="bouton" onClick={onFermer}>Fermer</button></>}>
      <div className="mb-3 flex gap-1 segments w-fit">
        <button type="button" className="bg-iip-blue text-white font-semibold">Structure de l’UE</button>
        <button type="button" className="text-slate-600" onClick={() => { setVue('detail'); charger(); }}>Paramètres</button>
      </div>
      {!labo ? <ChargementLucie texte="Lucie ouvre la structure de l’UE…" />
        : !labo.u ? <div className="text-sm text-slate-500">{labo.erreur || `L’UE ${ueNum} n’a pas encore de structure en ${annee} pour ${section}.`}</div>
        : <Suspense fallback={<ChargementLucie />}>
            <Verre sansRetour key={`${labo.u.cle}-${revVerre}`} u={labo.u} types={labo.types} annee={annee} section={section} peutEcrire={peutEcrireVerre}
              onRetour={() => { setVue('detail'); charger(); }} onAnnee={() => {}} onEnregistre={() => { chargerLabo(); charger(); }} />
          </Suspense>}
    </Fenetre>
  );

  return (
    <Fenetre large="pleine" titre={`Concevoir l’UE ${ueNum}${d ? ` — ${d.nom}` : ''}`}
      sous={d ? `${section} · ${d.bloc || 'sans bloc'}${d.quad ? ` · Q${String(d.quad).replace(/^Q/i, '')}` : ''} · ${annee}${d.ects ? ` · ${d.ects} ECTS` : ''}` : ''}
      onFermer={onFermer}
      pied={<>
        <span className="text-second text-slate-500 min-w-0">{modifies.size ? `${modifies.size} cours modifié(s), pas encore enregistré(s).` : 'Tout est enregistré.'}</span>
        <span className="flex-1" />
        <button className="bouton" onClick={onFermer}>Fermer</button>
        <button className="bouton bouton-fort" disabled={!modifies.size || occupe} onClick={enregistrer}><IconDeviceFloppy size={14} /> Enregistrer</button>
      </>}>
      {erreur ? <div className="text-sm text-red-700">{erreur}</div> : !d ? <ChargementLucie texte="Lucie ouvre l’UE…" /> : (
        <div className="space-y-4">
          <div className="flex gap-1 segments w-fit">
            <button type="button" className="text-slate-600" onClick={() => { setVue('verre'); chargerLabo(); }}>Structure de l’UE</button>
            <button type="button" className="bg-iip-blue text-white font-semibold">Paramètres</button>
          </div>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <TuileEtat taille="grande" etat={sousDossier.length ? 'corriger' : 'reussi'} valeur={sousDossier.length ? `${sousDossier.length} cours` : 'Oui'}
              libelle="au moins le dossier" precision={sousDossier.length ? sousDossier.map(c => c.cours_code).join(', ') : 'chaque étudiant reçoit son dû'}
              aide="Pour chaque cours, l’étudiant reçoit au moins les périodes du dossier : enseignement, remédiation et évaluation comprises ; la seconde session n’y entre pas." />
            <TuileEtat taille="grande" etat={autoPlacee > d.autonomie_ue ? 'corriger' : 'neutre'} valeur={`${nf(autoPlacee)} / ${nf(d.autonomie_ue)}`} libelle="autonomie placée"
              precision={autoPlacee < d.autonomie_ue ? `${nf(d.autonomie_ue - autoPlacee)} à placer` : autoPlacee > d.autonomie_ue ? 'plus que l’UE n’en porte' : 'tout est placé'} />
            <TuileEtat taille="grande" etat="neutre" valeur={nf(unGroupe)} libelle="périodes pour un groupe" precision="ouverture sans dédoublement" />
            <TuileEtat taille="grande" etat="neutre" valeur={n ? nf(avecN) : '—'} libelle={n ? `périodes pour ${n} étudiants` : 'effectif à poser'}
              precision={n ? 'selon les locaux' : 'dans « Concevoir et chiffrer la section »'} />
          </div>

          {cours.map(c => {
            const r = recu(c), ok = !c.dp || r + 0.01 >= c.dp;
            return (
              <section key={c.cours_code} className="carte">
                <EnteteCarte titre={`${c.cours_code} — ${c.nom}`} sous={`Dossier : ${c.dp} p.${c.ct_pp ? ` · ${c.ct_pp}` : ''}${c.stage ? ' · stage' : ''}${c.plafond ? ` · plafond de groupe ${c.plafond}` : ''}`}>
                  <span className="pastille-etat" data-etat={ok ? 'reussi' : 'corriger'} title="Ce que reçoit un étudiant, seconde session exceptée">
                    {ok ? <IconCheck size={12} className="inline -mt-0.5" /> : <IconAlertTriangle size={12} className="inline -mt-0.5" />} l’étudiant reçoit {nf(r)} p.</span>
                </EnteteCarte>
                <div className="p-4 space-y-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    {/* PLUS SIMPLE (3.5.818, Charles : « pas besoin des gros boutons pour les évaluations ; un sélecteur ») */}
                    <label className="flex items-center gap-2 text-second text-slate-600">Évaluation
                      <select className="controle !h-8" value={c.evaluation_mode} onChange={e => changer(c.cours_code, x => ({ ...x, evaluation_mode: e.target.value }))}>
                        {MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                    <label className="flex items-center gap-2 text-second text-slate-600" title="Le plus grand groupe pour ce cours (vide : pas de plafond propre)">Plafond du cours
                      <input className="controle !h-8 w-20 text-right" type="number" min="1" key={`pl${c.plafond}`} defaultValue={c.plafond || ''} placeholder="—"
                        onBlur={e => poserPlafond(c, e.target.value)} /></label>
                    <label className="flex items-center gap-2 ml-auto text-second text-slate-600">Autonomie placée
                      <input className="controle !h-8 w-20 text-right" type="number" min="0" step="0.5" value={c.autonomie_placee}
                        onChange={e => changer(c.cours_code, x => ({ ...x, autonomie_placee: e.target.value }))} /> p.</label>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm" data-numeros="non">
                      <thead><tr className="tab-entete">
                        <th className="cellule px-2 text-left">Activité</th><th className="cellule px-2 text-left">Nature</th>
                        <th className="cellule px-2 text-right" title="Ce que reçoit un étudiant (un groupe)">Périodes</th>
                        <th className="cellule px-2 text-center" title="L’étudiant la vit (décocher : encadrement du professeur seulement)">Étudiant</th>
                        <th className="cellule px-2 text-left">Local</th><th className="cellule px-2 text-right" title="Plafond de l’activité">Max.</th>
                        {(d.materiels || []).length > 0 && <th className="cellule px-2 text-left">Matériel</th>}
                        <th className="cellule px-2 text-right" title="Groupes du verre aujourd'hui">Groupes</th>
                        <th className="cellule px-2 text-right" title={n ? `Pour ${n} étudiants, selon le local` : 'Effectif à poser'}>{n ? `Pour ${n}` : 'Simulé'}</th>
                        <th className="cellule px-2" /></tr></thead>
                      <tbody>
                        {c.activites.map((a, i) => {
                          const g = groupesPour(n, cap.get(a.type_local_id), a.max_groupe, c.plafond);
                          return (
                            <tr key={i} className="ligne-maison">
                              <td className="cellule px-2"><select className="controle !h-8 w-full min-w-[12rem]" value={a.activite_id || ''}
                                onChange={e => { const t = d.types_activite.find(x => x.id === Number(e.target.value)); changerAct(c.cours_code, i, { activite_id: t?.id || null, libelle: t?.libelle || '' }); }}>
                                <option value="">— choisir —</option>
                                {d.types_activite.map(t => <option key={t.id} value={t.id}>{t.libelle}</option>)}</select></td>
                              <td className="cellule px-2"><select className="controle !h-8" value={a.nature} onChange={e => changerAct(c.cours_code, i, { nature: e.target.value })}>
                                {NATURES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                              <td className="cellule px-2 text-right"><input className="controle !h-8 w-20 text-right" type="number" min="0" step="0.5" value={a.periodes_groupe}
                                onChange={e => changerAct(c.cours_code, i, { periodes_groupe: e.target.value })} /></td>
                              <td className="cellule px-2 text-center"><input type="checkbox" checked={a.vu_etudiant !== false} onChange={e => changerAct(c.cours_code, i, { vu_etudiant: e.target.checked })} /></td>
                              <td className="cellule px-2"><select className="controle !h-8 w-full min-w-[10rem]" value={a.type_local_id || ''}
                                onChange={e => choisirLocal(c.cours_code, i, e.target.value)}>
                                <option value="">— à choisir —</option>
                                {d.types_local.map(t => <option key={t.id} value={t.id}>{t.libelle}{t.capacite ? ` · ${t.capacite} pl.` : ''}</option>)}
                                {registreLibre().length > 0 && <optgroup label="Autres locaux de l’école">
                                  {registreLibre().map(r => <option key={r.type} value={`reg:${r.type}`}>{r.type}{r.max ? ` · ${r.max} pl.` : ''}</option>)}</optgroup>}</select></td>
                              <td className="cellule px-2 text-right"><input className="controle !h-8 w-16 text-right" type="number" min="1" value={a.max_groupe || ''} placeholder="—"
                                onChange={e => changerAct(c.cours_code, i, { max_groupe: e.target.value ? Number(e.target.value) : null })} /></td>
                              {(d.materiels || []).length > 0 && <td className="cellule px-2">
                                <div className="flex flex-wrap gap-x-3 gap-y-0.5" title={a.id ? '' : 'Enregistrez d’abord cette activité'}>
                                  {d.materiels.map(m => <label key={m.id} className="inline-flex items-center gap-1 text-second whitespace-nowrap">
                                    <input type="checkbox" disabled={!a.id} checked={(a.materiels || []).includes(m.id)} onChange={() => basculerMateriel(c, i, m.id)} />{m.libelle}</label>)}
                                </div></td>}
                              <td className="cellule px-2 text-right"><input className="controle !h-8 w-16 text-right" type="number" min="1" value={a.groupes}
                                onChange={e => changerAct(c.cours_code, i, { groupes: Math.max(1, Number(e.target.value) || 1) })} /></td>
                              <td className="cellule px-2 text-right tabular-nums" style={n && g !== a.groupes ? { color: 'var(--c-attente)', fontWeight: 600 } : undefined}>{n ? g : '—'}</td>
                              <td className="cellule px-2 text-right"><button className="text-slate-400 hover:text-red-700" title="Retirer cette activité"
                                onClick={() => changer(c.cours_code, x => ({ ...x, activites: x.activites.filter((_, j) => j !== i) }))}><IconTrash size={14} /></button></td>
                            </tr>);
                        })}
                      </tbody>
                    </table>
                  </div>
                  <select className="controle !h-8 text-second" value="" aria-label="Ajouter une activité"
                    onChange={e => { if (e.target.value) ajouter(c.cours_code, e.target.value); }}>
                    <option value="">+ Ajouter…</option>
                    <option value="enseignement">Un module</option>
                    <option value="remediation">Une remédiation</option>
                    <option value="evaluation">Une évaluation</option>
                    <option value="seconde_session">La seconde session</option>
                  </select>
                </div>
              </section>);
          })}
          <p className="text-mention text-slate-500">Les périodes d’une activité sont celles que reçoit un étudiant ; l’enseignant les donne autant de fois qu’il y a de groupes. « Pour N » : les groupes qu’il faudrait selon le local, que « Adopter dans le verre » écrit.</p>
        </div>)}
    </Fenetre>
  );
}
