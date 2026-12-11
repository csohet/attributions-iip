// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useMemo, useState } from 'react';
import { IconInfoCircle } from '@tabler/icons-react';
import { Encadre, PastilleEtat } from './ui.jsx';
import { calculer, ECART_JUSTIFIE } from '../lib/grillesStage.js';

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

export default function GrilleStage({ grille, lecture = false, envoyer, apres = null }) {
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
