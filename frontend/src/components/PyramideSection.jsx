// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/**
 * LA PYRAMIDE D'UNE SECTION (3.5.958, Charles, 3 décembre 2026 : « façon pyramide des âges, mais par UE et bloc — qu'on puisse voir
 * le taux de déperdition » ; tranché : les blocs, les UE et les cohortes ; les trois années passées, l'année en cours et la projetée ;
 * Préparer l'année, Gestion → Une section, la présentation et le dossier du COPIL). Données : GET /api/grille/pyramide.
 *
 * À L'ÉCRAN, LES PIÈCES DE GESTION (3.5.961, Charles : « tu DOIS appliquer nos règles de mise en page comme dans Gestion ; tu démultiplies
 * les types de mise en forme ») : `Partie` (carte et en-tête), des lignes en `text-second` comme « Unité par unité » de la réussite, des
 * barres en HTML aux couleurs d'état, la légende en carrés `text-mention`, les choix en `.segments`. Le SVG (lib/pyramideSvg.js) ne sert
 * qu'à ce qui sort de Lucie : la pièce d'Éditions et la diapositive.
 */
import { useEffect, useMemo, useState } from 'react';
import { BulleAide, Tableau, TableauEntete, Th, Td, Tr, TrTotal } from './ui.jsx';
import { couleurBloc } from '../lib/blocs.js';
import { authHeaders } from '../lib/api.js';
import ChargementLucie from './ChargementLucie.jsx';
import { Partie } from './Disques.jsx';

/** L'année qui se prépare : celle qui suit l'année de travail. */
export const anneeSuivante = a => { const n = Number(String(a || '').slice(0, 4)); return n ? `${n + 1}-${n + 2}` : a; };

const VERT = 'var(--c-reussi)', OCRE = 'var(--c-attente)', ROUGE = 'var(--c-refuse)', GRIS = '#CBD2DC';
const FACES = [['blocs', 'Les blocs'], ['ues', 'Les UE'], ['population', 'La population'], ['cohortes', 'Les cohortes']];
const ordre = b => { const m = /(\d+)/.exec(b || ''); return (b || '').startsWith('BE') ? 10 + Number(m?.[1] || 0) : Number(m?.[1] || 99); };
const pc = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '—');
const memo = new Map();

export function usePyramide(section, annee, rev = 0) {
  const [P, setP] = useState(null);
  const [erreur, setErreur] = useState(null);
  useEffect(() => {
    if (!section || !annee) return;
    const cle = `${section}|${annee}|${rev}`;
    if (memo.has(cle)) { setP(memo.get(cle)); return; }
    setP(null); setErreur(null);
    fetch(`/api/grille/pyramide?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`, { headers: authHeaders() })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); memo.set(cle, j); setP(j); })
      .catch(e => setErreur(e.message));
  }, [section, annee, rev]);
  return { P, erreur };
}

const nomAnnee = A => (A.statut === 'projetee' ? `${A.annee} · projetée` : A.statut === 'en_cours' ? `${A.annee} · en cours` : A.annee);

/** Une barre de la pyramide : à gauche (alignée à droite) ce qui n'a pas réussi, à droite les réussis ; `max` = le demi-côté commun. */
function Barres({ gauche, droite, max, haut = 12, estime = false }) {
  const w = n => `${max ? (n / max) * 100 : 0}%`;
  const st = estime ? { opacity: 0.5 } : null;
  return (<>
    <div className="flex justify-end" style={{ height: haut }}>
      {[...gauche].reverse().map(([n, c], i) => n > 0 && <div key={i} style={{ width: w(n), background: c, ...st }} />)}
    </div>
    <div className="flex border-l-2" style={{ height: haut, borderColor: 'var(--c-texte, #16263D)' }}>
      {droite.map(([n, c], i) => n > 0 && <div key={i} style={{ width: w(n), background: c, ...st }} />)}
    </div>
  </>);
}

function Legende({ estime }) {
  return (
    <div className="flex flex-wrap gap-3 text-mention text-slate-600 pt-1">
      <span><span className="inline-block w-2.5 h-2.5 mr-1 align-middle" style={{ background: VERT }} />réussi</span>
      <span><span className="inline-block w-2.5 h-2.5 mr-1 align-middle" style={{ background: OCRE }} />ajourné</span>
      <span><span className="inline-block w-2.5 h-2.5 mr-1 align-middle" style={{ background: ROUGE }} />refusé ou absent</span>
      <span><span className="inline-block w-2.5 h-2.5 mr-1 align-middle" style={{ background: GRIS }} />{estime ? 'n’auront pas réussi (estimé)' : 'pas encore délibéré'}</span>
    </div>);
}

function FaceBlocs({ A, max }) {
  const blocs = [...(A.blocs || [])].sort((a, b) => ordre(b.bloc) - ordre(a.bloc));
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[44px_1fr_1fr_150px] gap-2.5 text-mention text-slate-500"><span /><span className="text-right">n’ont pas réussi</span><span>ont réussi</span><span /></div>
      {blocs.map(b => (
        <div key={b.bloc}>
          <div className="grid grid-cols-[44px_1fr_1fr_150px] items-center gap-x-2.5 text-second">
            <b>{b.bloc}</b>
            <Barres max={max} haut={16} estime={b.estime} gauche={[[b.attente, OCRE], [b.echec, ROUGE], [b.sans, GRIS]]} droite={[[b.tout_reussi, VERT]]} />
            <span className="text-right tabular-nums" title={b.taux_de ? `taux du ${b.bloc} en ${b.taux_de}` : undefined}>{b.etudiants}{b.estime ? ' estimés' : ''} · {pc(b.tout_reussi, b.etudiants)}</span>
          </div>
          {b.passage && <div className="text-mention text-slate-500 pl-[54px] pb-1">↑ {b.passage.arrives} des {b.passage.de} du {b.passage.depuis} de l’an dernier y sont ({pc(b.passage.arrives, b.passage.de)}) — déperdition {pc(b.passage.de - b.passage.arrives, b.passage.de)}</div>}
        </div>))}
    </div>);
}

function FaceUE({ A, max }) {
  const estime = A.statut === 'projetee';
  const ues = [...(A.ues || [])].sort((a, b) => ordre(b.bloc) - ordre(a.bloc) || a.ue_num - b.ue_num);
  const r = u => (estime ? u.reussis_attendus : u.reussi);
  const out = []; let prec = null;
  for (const u of ues) {
    if (u.bloc !== prec) { prec = u.bloc; out.push(<div key={`t${u.bloc}`} className="intertitre !mt-2">{u.bloc || 'Sans bloc'}</div>); }
    out.push(
      <div key={u.ue_num} className="grid grid-cols-[minmax(0,240px)_1fr_1fr_90px] items-center gap-x-2.5 text-second">
        <span className="truncate" title={`UE ${u.ue_num} — ${u.nom}`}>UE {u.ue_num} — {u.nom}</span>
        <Barres max={max} estime={estime} droite={[[r(u), VERT]]}
          gauche={estime ? [[u.inscrits - r(u), GRIS]] : [[u.ajourne, OCRE], [u.refuse + u.absent, ROUGE], [u.sans, GRIS]]} />
        <span className="text-right tabular-nums">{u.inscrits} · {pc(r(u), u.inscrits)}</span>
      </div>);
  }
  return <div className="space-y-1.5">{out}</div>;
}

function FaceCohortes({ cohortes, imprime = false }) {
  const cs = (cohortes || []).filter(c => c.primo);
  if (!cs.length) return <p className="text-second text-slate-500 m-0">Aucun primo-inscrit retrouvé sur ces années.</p>;
  const max = Math.max(...cs.map(c => c.primo));
  const cellule = (n, de) => (
    <div className="min-w-0">
      <div className="rounded" style={{ height: 12, width: `${(n / max) * 100}%`, background: 'var(--c-principal)', opacity: 0.35 + 0.65 * (n / max) }} />
      <span className="tabular-nums">{n}</span>{de ? <span className="text-slate-500"> · {pc(n, de)}</span> : null}
    </div>);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[88px_repeat(4,minmax(0,1fr))] gap-3 text-mention text-slate-500"><span>Cohorte</span><span>Primo-inscrits</span><span>Arrivés en BA2</span><span>Arrivés en BA3</span><span>Diplômés</span></div>
      {cs.map(c => { const d = c.suivi[c.suivi.length - 1] || {};
        return (
          <div key={c.annee} className="grid grid-cols-[88px_repeat(4,minmax(0,1fr))] items-end gap-3 text-second">
            <b>{c.annee}</b>{cellule(c.primo)}{cellule(d.ba2 ?? 0, c.primo)}{cellule(d.ba3 ?? 0, c.primo)}{cellule(d.diplomes ?? 0, c.primo)}
          </div>); })}
      {/* 3.5.986 — à l'écran, l'explication passe dans le « ? » ; la pièce imprimée la garde (Charles, 4 décembre 2026) */}
      {imprime
        ? <p className="text-mention text-slate-500 m-0 pt-1">Les primo-inscrits de chaque année (aucune inscription ni valorisation avant), suivis jusqu’à l’année en cours ; diplômé = réussite de l’épreuve intégrée.</p>
        : <div className="flex justify-end"><BulleAide titre="Les cohortes" droite>Les primo-inscrits de chaque année (aucune inscription ni valorisation avant), suivis jusqu’à l’année en cours ; diplômé = réussite de l’épreuve intégrée.</BulleAide></div>}
    </div>);
}

/**
 * LA POPULATION DE LA SECTION, ANNÉE APRÈS ANNÉE (3.6.012, Charles, 4 décembre 2026 : « montrer TOUS les chiffres… c'est l'ensemble qui
 * fait la cohorte » ; « noter : on compte ici un étudiant qui a au moins une UE dans l'année »). Chaque bloc : les nouveaux, ceux venus
 * d'ailleurs (le bloc d'avant), ceux qui recommencent ; l'année projetée en pâle ; puis le taux d'abandon moyen des trois années passées.
 */
function FacePopulation({ P, imprime = false }) {
  const annees = P.annees || [];
  const blocs = [...new Set(annees.flatMap(A => (A.blocs || []).map(b => b.bloc)))].sort((a, b) => ordre(a) - ordre(b));
  const max = Math.max(1, ...annees.flatMap(A => (A.blocs || []).map(b => b.etudiants)));
  const ab = P.abandons?.par_bloc || [];
  const tot = ab.reduce((t, b) => ({ etudiants: t.etudiants + b.etudiants, partis: t.partis + b.partis }), { etudiants: 0, partis: 0 });
  const cellule = (A, bloc) => {
    const b = (A.blocs || []).find(x => x.bloc === bloc);
    if (!b) return <span className="text-slate-400">—</span>;
    const seg = (n, c) => n > 0 && <div style={{ width: `${(n / max) * 100}%`, background: c }} />;
    const mots = [b.nouveaux ? `${b.nouveaux} nouv.` : null, b.venus ? `${b.venus} du bloc d’avant` : null, b.recommencent ? `${b.recommencent} recommencent` : null].filter(Boolean);
    return (
      <div className="min-w-0" style={A.statut === 'projetee' ? { opacity: 0.55 } : null}>
        <div className="flex items-center gap-1.5">
          <div className="flex flex-1 rounded overflow-hidden" style={{ height: 12 }}>
            {seg(b.nouveaux, 'var(--c-principal)')}{seg(b.venus, couleurBloc(bloc) || 'var(--c-disponible)')}{seg(b.recommencent, GRIS)}
          </div>
          <b className="tabular-nums">{b.etudiants}</b>
        </div>
        <div className="text-mention text-slate-500">{mots.join(' · ')}</div>
      </div>);
  };
  return (
    <div className="space-y-3">
      <Tableau dense>
        <TableauEntete><Th>Année</Th>{blocs.map(b => <Th key={b}>{b}</Th>)}<Th align="droite">Diplômés</Th></TableauEntete>
        <tbody>{annees.map(A => (
          <Tr key={A.annee}>
            <Td ton="fort">{A.annee}{A.statut !== 'passee' && <div className="text-mention text-slate-500 font-normal">{A.statut === 'projetee' ? 'projetée' : 'en cours'}</div>}</Td>
            {blocs.map(b => <Td key={b}>{cellule(A, b)}</Td>)}
            <Td align="droite" ton={A.statut === 'passee' ? 'fort' : 'secondaire'}>{A.statut === 'passee' ? (A.diplomes || '—') : A.statut === 'en_cours' ? 'en cours' : ''}</Td>
          </Tr>))}</tbody>
      </Tableau>
      <div className="flex flex-wrap gap-3 text-mention text-slate-600">
        <span><span className="inline-block w-2.5 h-2.5 mr-1 align-middle" style={{ background: 'var(--c-principal)' }} />nouveaux dans la section</span>
        <span><span className="inline-block w-2.5 h-2.5 mr-1 align-middle" style={{ background: couleurBloc('BA2') || 'var(--c-disponible)' }} />venus du bloc d’avant</span>
        <span><span className="inline-block w-2.5 h-2.5 mr-1 align-middle" style={{ background: GRIS }} />recommencent des UE du bloc</span>
      </div>
      <p className="text-second m-0"><b>Attention : on compte ici un étudiant qui a au moins une UE du bloc dans l’année.</b> Un étudiant qui suit des UE de deux blocs compte dans les deux. Les années réelles ne comptent que les inscrits : ceux qui ont abandonné n’y figurent déjà plus. L’année projetée (pâle) est l’UE la plus suivie du bloc ; elle tient compte des départs — le doublement et la poursuite mesurés.</p>
      {ab.length > 0 && (<>
        <div className="intertitre !mt-3">Le taux d’abandon moyen, sur les trois années précédentes</div>
        <Tableau dense>
          <TableauEntete><Th>Bloc</Th><Th align="droite">Étudiants (3 ans)</Th><Th align="droite">Partis sans diplôme</Th><Th align="droite">Taux d’abandon moyen</Th></TableauEntete>
          <tbody>
            <TrTotal><Td>Ensemble</Td><Td align="droite">{tot.etudiants}</Td><Td align="droite">{tot.partis}</Td><Td align="droite">{pc(tot.partis, tot.etudiants)}</Td></TrTotal>
            {ab.map(b => <Tr key={b.bloc}><Td>{b.bloc}</Td><Td align="droite">{b.etudiants}</Td><Td align="droite">{b.partis}</Td><Td align="droite" ton="fort">{pc(b.partis, b.etudiants)}</Td></Tr>)}
          </tbody>
        </Tableau>
        {(() => { const t = `Un étudiant d’un bloc est parti quand il n’est inscrit à aucune UE de la section l’année suivante sans avoir été diplômé (${(P.abandons.par_annee || []).map(x => x.annee).join(', ')}, chacune suivie de la suivante). Les abandons en cours d’année ne se mesurent pas ici. La projection ne lit pas ce taux tel quel : elle déduit les départs par le doublement (ceux qui échouent et reviennent) et la poursuite (ceux qui réussissent et continuent), mesurés UE par UE.`;
          return imprime ? <p className="text-mention text-slate-500 m-0">{t}</p> : <div className="flex justify-end"><BulleAide titre="Le taux d’abandon" droite>{t}</BulleAide></div>; })()}
      </>)}
    </div>);
}

/** `face` fixée (dossier imprimé) : sans les choix, l'année en cours puis la projetée. */
export default function PyramideSection({ section, annee, face: faceFixe = null, rev = 0 }) {
  const { P, erreur } = usePyramide(section, annee, rev);
  const [face, setFace] = useState(faceFixe || 'blocs');
  const [an, setAn] = useState(null);
  const A = useMemo(() => P?.annees.find(x => x.annee === (an || P?.actuelle)), [P, an]);
  const maxB = useMemo(() => Math.max(1, ...(P?.annees || []).flatMap(x => (x.blocs || []).map(b => Math.max(b.tout_reussi, b.echec + b.attente + b.sans)))), [P]);
  const maxU = useMemo(() => Math.max(1, ...(P?.annees || []).flatMap(x => (x.ues || []).map(u => {
    const r = x.statut === 'projetee' ? u.reussis_attendus : u.reussi; return Math.max(r, u.inscrits - r);
  }))), [P]);
  const annees = faceFixe ? (P?.annees || []).filter(x => x.statut !== 'passee') : A ? [A] : [];
  return (
    <Partie titre={face === 'cohortes' ? 'Les cohortes de la section' : face === 'population' ? 'La population de la section' : 'La pyramide de la section'}
      sous={face === 'cohortes' ? 'Ce que deviennent les primo-inscrits' : face === 'population' ? 'Année après année : les nouveaux, ceux du bloc d’avant, ceux qui recommencent' : 'Qui réussit, qui reste en route — même échelle pour toutes les années'}>
      <div className="px-4 py-3 space-y-3">
        {!faceFixe && (
          <div className="flex flex-nowrap items-center gap-3 overflow-x-auto">
            <div className="flex gap-1 border-b border-slate-200 flex-none">{FACES.map(([k, l]) => (
              <button key={k} type="button" onClick={() => setFace(k)} className={`onglet-page ${face === k ? 'onglet-page-actif' : ''}`}>{l}</button>))}</div>
            {face !== 'cohortes' && face !== 'population' && P && (
              <div className="segments flex-none">{P.annees.map(x => (
                <button key={x.annee} type="button" onClick={() => setAn(x.annee)} className={A?.annee === x.annee ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{nomAnnee(x)}</button>))}</div>)}
          </div>)}
        {erreur ? <p className="text-second text-rose-700 m-0">{erreur}</p> : !P ? <ChargementLucie texte="Lucie compte les étudiants…" />
          : face === 'cohortes' ? <FaceCohortes cohortes={P.cohortes} imprime={!!faceFixe} />
          : face === 'population' ? <FacePopulation P={P} imprime={!!faceFixe} />
          : annees.map(X => (
            <div key={X.annee} className="space-y-1">
              {faceFixe && <div className="intertitre !mt-1">{nomAnnee(X)}</div>}
              {face === 'ues' ? <FaceUE A={X} max={maxU} /> : <FaceBlocs A={X} max={maxB} />}
              <Legende estime={X.statut === 'projetee'} />
              {face === 'blocs' && !faceFixe && <div className="flex justify-end"><BulleAide titre="Ce que compte un bloc" droite>Un bloc compte les étudiants distincts qui y suivent au moins une UE{X.statut === 'projetee' ? ' ; l’année projetée (pâle) est une estimation : l’effectif estimé du bloc, et la part qui a tout réussi dans ce bloc la dernière année délibérée (au survol)' : ''}.</BulleAide></div>}
              {face === 'blocs' && faceFixe && <p className="text-mention text-slate-500 m-0">Un bloc compte les étudiants distincts qui y suivent au moins une UE{X.statut === 'projetee' ? ' ; l’année projetée (pâle) est une estimation : l’effectif estimé du bloc, et la part qui a tout réussi dans ce bloc la dernière année délibérée (au survol)' : ''}.</p>}
            </div>))}
      </div>
    </Partie>);
}
