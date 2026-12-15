// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useMemo, useState } from 'react';
import { IconInfoCircle } from '@tabler/icons-react';
import { Encadre, PastilleEtat } from './ui.jsx';
import { calculer, ECART_JUSTIFIE } from '../lib/grillesStage.js';
import { TYPES_AESI, STATUTS, LIBELLE_STATUT, STATUTS_RAPPORT, LIBELLE_RAPPORT, FOURCHETTES, DEFAUTS, FOURCHETTES_RAPPORT,
  DEFAUTS_RAPPORT, APPRECIATIONS, VALEURS_EQUIPE, criteresDe } from '../lib/grilleAesi.js';

/* UNE GRILLE À NIVEAUX (stage) : une ligne par capacité (ou par item × critère pour le jury), un niveau par ligne ; la note
   suggérée se calcule en direct (même règle que le serveur), l'évaluateur fixe sa note de 0 à 20, justifiée sous 10 ou si elle
   s'écarte de plus de 2 points. `envoyer(body)` enregistre ({ reponses, attribuee, justification }) et rend une promesse. */
const virgule = v => (v == null ? '—' : String(v).replace('.', ','));

function Niveaux({ niveaux, valeur, onChange, lecture }) {
  return (
    <div className="flex flex-wrap gap-1 justify-end">
      {niveaux.map(n => {
        const actif = valeur === n.code;
        return (
          <button key={n.code} type="button" disabled={lecture} title={n.libelle} aria-pressed={actif}
            onClick={() => onChange(actif ? null : n.code)}
            className={`controle px-2 min-w-[2.6rem] justify-center text-second ${actif ? 'controle-fort' : ''}`}
            style={actif ? { background: 'var(--c-principal)', color: '#fff', borderColor: 'var(--c-principal)' } : undefined}>
            {n.code === 'complete' ? 'Complète' : n.code === 'partielle' ? 'Partielle' : n.code === 'faible' ? 'Faible' : n.code === 'absente' ? 'Absente' : n.code === 'na' ? 'N.A.' : n.code}
          </button>);
      })}
    </div>);
}

const ETAT_STATUT = { AA: 'reussi', RA: 'reussi', A: 'reussi', EA: 'surveiller', VA: 'surveiller', NA: 'corriger' };

/* UNE GRILLE AeSI : un statut par indicateur (jamais de note), le statut de la compétence déduit ; le superviseur pose un % dans
   la fourchette de ce statut, l'équipe coche une appréciation globale ; le rapport, un % par indicateur ; l'ECOS, des stations
   notées. Une compétence non acquise se justifie sur l'indicateur qui a manqué. Même calcul que le serveur. */
function GrilleAesi({ grille, lecture, envoyer, apres }) {
  const m = grille.modele, d = m.d || {};
  const r0 = grille.reponse || {};
  const [rep, setRep] = useState(() => ({ ...(r0.reponses || {}) }));
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const c = useMemo(() => calculer(m, rep), [m, rep]);
  const poser = (k, v) => setRep(x => { const n = { ...x }; if (v === null || v === undefined || v === '') delete n[k]; else n[k] = v; return n; });
  const rapport = m.type === 'aesi_rapport';
  const niveaux = (rapport ? STATUTS_RAPPORT : STATUTS).map(code => ({ code, libelle: (rapport ? LIBELLE_RAPPORT : LIBELLE_STATUT)[code] }));
  const enregistrer = async () => {
    setEnvoi(true); setErreur(null);
    try { await envoyer({ reponses: rep }); } catch (e) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  const champPct = (k, s, fourch, defauts) => {
    const [lo, hi] = fourch[s] || [0, 0];
    if (!s || s === 'NO' || s === 'NA') return null;
    return (
      <label className="inline-flex items-center gap-1.5 text-second text-slate-600 whitespace-nowrap">
        <input className="controle w-16 text-right tabular-nums" inputMode="decimal" disabled={lecture} value={rep[k] ?? ''}
          placeholder={String(defauts[s])} onChange={e => poser(k, e.target.value)} /> % <span className="text-slate-400">({lo} à {hi})</span>
      </label>);
  };

  return (
    <div className="space-y-4">
      {m.type === 'stations' && (d.stations || []).map((st, i) => (
        <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-center py-1.5 border-b border-slate-100">
          <div className="text-sm">{st.titre}</div>
          <label className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap">
            <input className="controle w-20 text-right tabular-nums" inputMode="decimal" disabled={lecture} value={rep[`s:${i}`] ?? ''}
              onChange={e => poser(`s:${i}`, e.target.value)} /> / {st.sur}
          </label>
        </div>))}

      {m.type !== 'stations' && (d.competences || []).map((comp, i) => {
        const dc = c.detail?.[i] || {};
        return (
          <div key={i}>
            <div className="intertitre flex flex-wrap items-center gap-2">{comp.titre}
              {!rapport && dc.statut && <PastilleEtat etat={ETAT_STATUT[dc.statut]}>{dc.statut}</PastilleEtat>}
              {dc.pct != null && <span className="text-second text-slate-500 font-normal tabular-nums">{virgule(dc.pct)} %</span>}
            </div>
            {criteresDe(comp).map((cr, k) => {
              const dk = dc.criteres?.[k] || {};
              return (
                <div key={k} className="pl-2 border-l-2 border-slate-100 mb-2">
                  {cr.titre && <div className="text-sm font-medium pt-1 flex flex-wrap items-center gap-2">{cr.titre}
                    {dk.statut && <PastilleEtat etat={ETAT_STATUT[dk.statut]}>{dk.acquis ? 'critère acquis' : 'critère non acquis'}{dk.etoileNA ? ' — ★ non acquis' : ''}</PastilleEtat>}</div>}
                  {cr.indicateurs.map((ind, j) => {
                    const cle = `${i}.${k}.${j}`, s = rep[cle];
                    const commenter = ['NA', 'EA', 'VA'].includes(s) || rep[`c:${cle}`];
                    return (
                      <div key={cle} className="py-1.5 border-b border-slate-100 space-y-1">
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-center">
                          <div className="min-w-0 text-sm">
                            <span className="text-slate-400 mr-1 tabular-nums">{k + 1}.{j + 1}</span>
                            {ind.etoile && <span className="mr-1 font-semibold" style={{ color: 'var(--c-refuse)' }} title="Indicateur prépondérant : non acquis, le critère est non acquis">★</span>}
                            {ind.texte}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 justify-end">
                            {rapport && champPct(`p:${cle}`, s, FOURCHETTES_RAPPORT, DEFAUTS_RAPPORT)}
                            <Niveaux niveaux={niveaux} valeur={s} lecture={lecture} onChange={v => poser(cle, v)} />
                          </div>
                        </div>
                        {commenter && (
                          <textarea className="controle w-full min-h-[2.5rem] text-second" disabled={lecture} value={rep[`c:${cle}`] || ''} data-reponses="justification-indicateur-stage"
                            placeholder="Commentaires et objectifs (ex. : hygiène des mains non réalisée aux moments requis)" onChange={e => poser(`c:${cle}`, e.target.value)} />)}
                      </div>);
                  })}
                </div>);
            })}
            {m.mode === 'fourchette' && dc.statut && dc.statut !== 'NA' && (
              <div className="flex justify-end items-center gap-2 pt-1.5 text-sm">
                <span className="text-slate-600">Pourcentage de la compétence</span>{champPct(`p:${i}`, dc.statut, FOURCHETTES, DEFAUTS)}
              </div>)}
          </div>);
      })}

      {m.mode === 'appreciation' && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">Appréciation globale de l’équipe</span>
          <div className="segments">
            {Object.entries(APPRECIATIONS).map(([k, l]) => (
              <button key={k} type="button" disabled={lecture} className={rep.app === k ? 'actif' : ''} aria-pressed={rep.app === k}
                onClick={() => poser('app', rep.app === k ? null : k)}>{l}</button>))}
          </div>
          <span className="text-second text-slate-500">EA {VALEURS_EQUIPE.EA.fragile}/{VALEURS_EQUIPE.EA.conforme}/{VALEURS_EQUIPE.EA.solide} · RA {VALEURS_EQUIPE.RA.fragile}/{VALEURS_EQUIPE.RA.conforme}/{VALEURS_EQUIPE.RA.solide} · AA {VALEURS_EQUIPE.AA.fragile}/{VALEURS_EQUIPE.AA.conforme}/{VALEURS_EQUIPE.AA.solide}</span>
        </div>)}

      <div className="carte px-4 py-3 space-y-2">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <span>Cote de la grille : <b className="tabular-nums">{c.pct == null ? '—' : `${virgule(c.pct)} %`}</b></span>
          {c.mention && <PastilleEtat etat={ETAT_STATUT[c.mention]}>{c.mention === 'A' ? 'A — acquis' : c.mention === 'VA' ? 'VA — voie d’acquisition' : 'NA — sous 50 %'}</PastilleEtat>}
          <span className="text-second text-slate-500">
            {m.type === 'stations' ? 'Moyenne des stations, chacune sur son maximum.'
              : rapport ? 'NA 0 · VA 50 à 79 · A 80 à 100 ; ★ compte double ; ★ en NA : son critère compte 0.'
                : 'Critère acquis si la moitié de ses indicateurs le sont (★ double ; ★ non acquis : critère NA) ; compétence acquise si tous ses critères le sont ; cote = moyenne des compétences.'}
          </span>
        </div>
        {c.bloque && <Encadre etat="surveiller">Pas encore de cote : {c.bloque}.</Encadre>}
        {!lecture && !!c.manque?.length && <Encadre etat="surveiller">À compléter avant d’enregistrer : {c.manque.join(' · ')}.</Encadre>}
        {apres}
        {!lecture && (
          <div className="flex items-center gap-3 justify-end">
            {erreur && <span className="text-second min-w-0" style={{ color: 'var(--c-refuse)' }}>{erreur}</span>}
            {r0.saisi_le && <span className="text-mention text-slate-400">Enregistrée le {String(r0.saisi_le).slice(0, 10).split('-').reverse().join('/')}{r0.saisi_par ? ` par ${r0.saisi_par}` : ''}</span>}
            <button type="button" className="bouton bouton-fort" disabled={envoi || !!c.manque?.length} onClick={enregistrer}>{envoi ? 'Enregistrement…' : 'Enregistrer la grille'}</button>
          </div>)}
      </div>
    </div>);
}

export default function GrilleStage({ grille, lecture = false, envoyer, apres = null }) {
  if (TYPES_AESI.includes(grille?.modele?.type)) return <GrilleAesi grille={grille} lecture={lecture} envoyer={envoyer} apres={apres} />;
  const m = grille.modele;
  const r0 = grille.reponse || {};
  const [rep, setRep] = useState(() => ({ ...(r0.reponses || {}) }));
  const [note, setNote] = useState(r0.attribuee == null ? '' : String(r0.attribuee).replace('.', ','));
  const [just, setJust] = useState(r0.justification || '');
  const [infos, setInfos] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const c = useMemo(() => calculer(m, rep), [m, rep]);
  const poser = (k, v) => setRep(x => { const n = { ...x }; if (v) n[k] = v; else delete n[k]; return n; });
  const noteNum = note === '' ? c.suggeree : Number(String(note).replace(',', '.'));
  const besoinJust = noteNum != null && (noteNum < 10 || (c.suggeree != null && Math.abs(noteNum - c.suggeree) > ECART_JUSTIFIE));
  const enregistrer = async () => {
    setEnvoi(true); setErreur(null);
    try { await envoyer({ reponses: rep, attribuee: note === '' ? null : note, justification: just }); }
    catch (e) { setErreur(e.message); } finally { setEnvoi(false); }
  };

  return (
    <div className="space-y-4">
      {m.type === 'capacites' && m.competences.map((comp, i) => (
        <div key={i}>
          <div className="intertitre flex items-center gap-2">{i + 1}. {comp.titre}
            {comp.coeur && <PastilleEtat etat="surveiller">cœur de métier</PastilleEtat>}</div>
          {comp.capacites.map((cap, j) => {
            const k = `${i}.${j}`;
            return (
              <div key={k} className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-center py-1.5 border-b border-slate-100">
                <div className="min-w-0 text-sm">
                  {cap.texte}
                  {cap.essentielle && <span className="ml-1.5 text-mention font-semibold" style={{ color: 'var(--c-refuse)' }} title="Capacité essentielle : non acquise, c'est une erreur grave (stage invalidé)">essentielle</span>}
                  {cap.indicateur && <button type="button" className="ml-1 align-middle text-slate-400" title="Indicateur" onClick={() => setInfos(infos === k ? null : k)}><IconInfoCircle size={15} /></button>}
                  {infos === k && <div className="text-second text-slate-500 mt-1">{cap.indicateur}</div>}
                </div>
                <Niveaux niveaux={m.niveaux} valeur={rep[k]} lecture={lecture} onChange={v => poser(k, v)} />
              </div>);
          })}
        </div>))}

      {m.type === 'domaines' && m.domaines.map((d, i) => (
        <div key={i}>
          <div className="intertitre">{i + 1}. {d.titre} <span className="text-second text-slate-500 font-normal">· {d.poids} %</span></div>
          {d.items.map((it, j) => (
            <div key={j} className="py-1.5 border-b border-slate-100">
              <div className="text-sm font-medium">{it}</div>
              {d.criteres.map((cr, k) => (
                <div key={k} className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-center pl-3 py-0.5">
                  <div className="text-second text-slate-600">{cr}</div>
                  <Niveaux niveaux={m.niveaux} valeur={rep[`${i}.${j}.${k}`]} lecture={lecture} onChange={v => poser(`${i}.${j}.${k}`, v)} />
                </div>))}
            </div>))}
        </div>))}

      <div className="carte px-4 py-3 space-y-2">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <span>Note suggérée : <b className="tabular-nums">{c.suggeree == null ? '—' : `${virgule(c.suggeree)} / 20`}</b></span>
          {c.mention === 'EG' && <PastilleEtat etat="corriger">EG — erreur grave : stage invalidé, 0</PastilleEtat>}
          {c.mention === 'F' && <PastilleEtat etat="surveiller">F — cœur de métier ou sécurité : 9 au plus</PastilleEtat>}
          {m.type === 'capacites' && <span className="text-second text-slate-500">M 20 · A 14 · I 8 · NA 0 · NO hors calcul ; chaque compétence pèse le même poids.</span>}
          {m.type === 'domaines' && <span className="text-second text-slate-500">Complète 100 % · partielle 80 % · faible 50 % · absente 0 % · N.A. hors calcul.</span>}
        </div>
        {c.bloque && <Encadre etat="surveiller">Pas de note suggérée : {c.bloque}.</Encadre>}
        {!!c.detail?.length && (
          <div className="text-second text-slate-500">{c.detail.map((x, i) => <span key={i} className="mr-3 whitespace-nowrap">{i + 1}. {virgule(x.note)}</span>)}</div>)}
        {!lecture && (
          <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-3 items-start">
            <label className="text-sm">Note attribuée (0 à 20)
              <input className="controle w-28 text-right tabular-nums block mt-1" value={c.mention === 'EG' ? '0' : note} disabled={c.mention === 'EG'}
                placeholder={c.suggeree == null ? '' : virgule(c.suggeree)} onChange={e => setNote(e.target.value)} />
            </label>
            <label className="text-sm">Justification{besoinJust ? ' (obligatoire : note sous 10 ou écart de plus de 2 points)' : ' (facultative)'}
              <textarea className="controle w-full mt-1 min-h-[4rem]" value={just} onChange={e => setJust(e.target.value)} data-reponses="justification-stage" />
            </label>
          </div>)}
        {lecture && r0.attribuee != null && <div>Note attribuée : <b>{virgule(r0.attribuee)} / 20</b>{r0.justification ? ` — ${r0.justification}` : ''}</div>}
        {apres}
        {!lecture && (
          <div className="flex items-center gap-3 justify-end">
            {erreur && <span className="text-second min-w-0" style={{ color: 'var(--c-refuse)' }}>{erreur}</span>}
            {r0.saisi_le && <span className="text-mention text-slate-400">Enregistrée le {String(r0.saisi_le).slice(0, 10).split('-').reverse().join('/')}{r0.saisi_par ? ` par ${r0.saisi_par}` : ''}</span>}
            <button type="button" className="bouton bouton-fort" disabled={envoi || (besoinJust && !just.trim())} onClick={enregistrer}>{envoi ? 'Enregistrement…' : 'Enregistrer la grille'}</button>
          </div>)}
      </div>
    </div>);
}
