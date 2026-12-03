// (CS) Lucie — Charles Sohet
/**
 * LA PYRAMIDE D'UNE SECTION (3.5.958, Charles, 3 décembre 2026 : « façon pyramide des âges, mais par UE et bloc — qu'on puisse voir
 * le taux de déperdition » ; tranché : les blocs, les UE et les cohortes ; les trois années passées, l'année en cours et la projetée ;
 * Préparer l'année, Gestion → Une section, la présentation et le dossier du COPIL). Données : GET /api/grille/pyramide ; dessin :
 * lib/pyramideSvg.js (le même pour la présentation).
 */
import { useEffect, useMemo, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { EnteteCarte } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';
import { svgPyramideBlocs, svgPyramideUE, svgCohortes, maxBlocs, maxUE, COULEURS_ECRAN } from '../lib/pyramideSvg.js';

/** L'année qui se prépare : celle qui suit l'année de travail. */
export const anneeSuivante = a => { const n = Number(String(a || '').slice(0, 4)); return n ? `${n + 1}-${n + 2}` : a; };

const FACES = [['blocs', 'Les blocs'], ['ues', 'Les UE'], ['cohortes', 'Les cohortes']];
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

/** `face` et `anneeChoisie` fixés : sans les boutons (impression, dossier). */
export default function PyramideSection({ section, annee, face: faceFixe = null, anneeChoisie = null, sansCarte = false, rev = 0 }) {
  const { P, erreur } = usePyramide(section, annee, rev);
  const [face, setFace] = useState(faceFixe || 'blocs');
  const [an, setAn] = useState(anneeChoisie);
  const A = useMemo(() => P?.annees.find(x => x.annee === (an || P?.actuelle)) || P?.annees[P.annees.length - 2], [P, an]);
  const dessin = useMemo(() => {
    if (!P || !A) return null;
    if (face === 'cohortes') return svgCohortes(P.cohortes, COULEURS_ECRAN);
    const un = X => (face === 'ues' ? svgPyramideUE(X, COULEURS_ECRAN, { max: maxUE(P) }) : svgPyramideBlocs(X, COULEURS_ECRAN, { max: maxBlocs(P) }));
    // Face fixée (dossier imprimé) : l'année en cours et l'année projetée, l'une sous l'autre.
    if (faceFixe && !anneeChoisie) {
      const deux = P.annees.filter(x => x.statut !== 'passee');
      return { svg: deux.map(X => `<div style="font-weight:700;margin:8px 0 4px">${nomAnnee(X)}</div>${un(X).svg}`).join('') };
    }
    return un(A);
  }, [P, A, face, faceFixe, anneeChoisie]);

  const corps = (
    <div className="p-4 space-y-3">
      {!faceFixe && (
        <div className="flex flex-nowrap items-center gap-3 overflow-x-auto">
          <div className="segments flex-none">{FACES.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFace(k)} className={face === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{l}</button>))}</div>
          {face !== 'cohortes' && P && (
            <div className="segments flex-none">{P.annees.map(x => (
              <button key={x.annee} type="button" onClick={() => setAn(x.annee)}
                className={(A?.annee === x.annee) ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{nomAnnee(x)}</button>))}</div>)}
        </div>)}
      {erreur ? <p className="text-second text-rose-700 m-0">{erreur}</p> : !dessin ? <ChargementLucie texte="Lucie compte les étudiants…" /> : (
        <div className="min-w-0 overflow-x-auto"><div style={{ minWidth: 620 }} dangerouslySetInnerHTML={{ __html: dessin.svg }} /></div>)}
      <p className="text-mention text-slate-500 m-0 flex flex-wrap gap-x-4 gap-y-1">
        {face === 'cohortes' ? (
          <span>Les primo-inscrits de chaque année (aucune inscription ni valorisation avant), suivis jusqu’à l’année en cours : arrivés en BA2, en BA3, diplômés (réussite de l’épreuve intégrée).</span>
        ) : (<>
          <Pastille c="var(--c-reussi)" t={face === 'blocs' ? 'tout réussi' : 'réussi'} />
          <Pastille c="var(--c-attente)" t="ajourné (en attente)" />
          <Pastille c="var(--c-refuse)" t="refusé ou absent" />
          <Pastille c="#CBD2DC" t="pas encore délibéré" />
          <span>Même échelle pour toutes les années. L’année projetée (pâle, en pointillés) est une estimation : estimé × taux de réussite.</span>
          {face === 'blocs' && <span>Un bloc compte les étudiants distincts qui y suivent au moins une UE.</span>}
        </>)}
      </p>
    </div>);
  if (sansCarte) return corps;
  return (
    <section className="carte">
      <EnteteCarte titre={faceFixe === 'cohortes' ? 'Les cohortes de la section' : 'La pyramide de la section'} sous="Qui réussit, qui reste en route — bloc par bloc, UE par UE, cohorte par cohorte." />
      {corps}
    </section>);
}

function Pastille({ c, t }) {
  return <span className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm" style={{ background: c }} />{t}</span>;
}
