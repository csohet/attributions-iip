// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useState } from 'react';
import { authHeaders } from '../lib/api.js';

/** Les formes choisies entrent dans la DUE, là où elle est encore vide. Rend { rempli, raison }. */
export async function reprendreDansDUE(ueNum, annee, code, r) {
  const s1 = [...r.formes, ...(r.mode !== 'examen' ? ['continue'] : [])];
  const s2 = r.s2_meme ? r.formes : r.formes_s2;
  const res = await fetch(`/api/due/${ueNum}/evaluation-cours?annee=${encodeURIComponent(annee)}`, {
    method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ cours_code: code, s1, s2 }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `Erreur ${res.status}`);
  return j;
}
/** La phrase qui dit ce qui a été fait. */
export const ditReprise = (code, x) => (x.rempli?.length
  ? `${code} : évaluation réglée, et reprise dans la DUE (${x.rempli.map(k => (k === 's1' ? '1re session' : '2e session')).join(' et ')}). La DUE reste à relire.`
  : `${code} : évaluation réglée. ${x.raison || ''}`);

/* LE PETIT ÉCRAN DE L'ÉVALUATION D'UN COURS : quatre questions, posées quand on ajoute une évaluation (ou par « Régler »). */
export const MODES_EVAL = [['examen', 'Examen de fin d’UE'], ['continue', 'Évaluation continue'], ['controles', 'Les deux : contrôles en cours et examen']];
const FORMES = [['ecrit', 'Écrit'], ['oral', 'Oral'], ['oral_jury', 'Oral devant jury'], ['pratique', 'Pratique'],
  ['travail', 'Travail individuel'], ['travail_groupe', 'Travail de groupe']];
export default function EvaluationCours({ code, cours, aRemediation, occupe, onFermer, onValider }) {
  const [mode, setMode] = useState(cours?.evaluation_mode || 'examen');
  const [formes, setFormes] = useState([]);
  const [remediation, setRemediation] = useState(aRemediation ? 'oui' : '');
  const [periodes, setPeriodes] = useState(2);
  const [s2Meme, setS2Meme] = useState('');
  const [formesS2, setFormesS2] = useState([]);
  const [dit, setDit] = useState(null);      // ce qui a été fait, dit sur place (pas de fenêtre)
  const [enCours, setEnCours] = useState(false);
  const bascule = (l, set, k) => set(l.includes(k) ? l.filter(x => x !== k) : [...l, k]);
  const manque = !formes.length ? 'Choisissez au moins une forme d’épreuve.' : !remediation ? 'Dites s’il y a une remédiation.'
    : !s2Meme ? 'Dites comment se passe la seconde session.' : s2Meme === 'autre' && !formesS2.length ? 'Choisissez la forme de la seconde session.' : null;
  const cases = (l, set) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">{FORMES.map(([k, lib]) => (
      <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={l.includes(k)} onChange={() => bascule(l, set, k)} />{lib}</label>))}</div>);
  const q = (n, titre, contenu) => (
    <div className="space-y-1.5"><div className="intertitre">{n}. {titre}</div>{contenu}</div>);
  const valider = async () => {
    setEnCours(true); setDit(null);
    try { setDit(await onValider({ mode, formes, remediation: remediation === 'oui', periodes_remediation: periodes, s2_meme: s2Meme === 'meme', formes_s2: formesS2 })); }
    catch (e) { setDit(`❌ ${e.message}`); } finally { setEnCours(false); }
  };
  /* SOUS LE SCHÉMA, PAS EN FENÊTRE : les quatre questions se posent dans le détail de l'activité, comme le détail des cours. */
  return (
    <section className="border-t pt-3 space-y-3" style={{ borderColor: 'var(--c-filet)' }}>
      <div className="flex items-baseline gap-2 flex-wrap">
        <b className="text-sm text-iip-texte">L’évaluation du cours {code}</b>
        {cours?.nom && <span className="text-second text-slate-500">{cours.nom}</span>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {q(1, 'Comment le cours est-il évalué ?', (
          <div className="flex flex-col gap-1.5 text-sm">{MODES_EVAL.map(([k, l]) => (
            <label key={k} className="flex items-center gap-1.5"><input type="radio" checked={mode === k} onChange={() => setMode(k)} />{l}</label>))}</div>))}
        {q(2, 'Sous quelle forme ?', cases(formes, setFormes))}
        {q(3, 'Une remédiation est-elle prévue ?', (
          <div className="flex items-center gap-4 flex-wrap text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" checked={remediation === 'oui'} onChange={() => setRemediation('oui')} />Oui</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={remediation === 'non'} onChange={() => setRemediation('non')} />Non</label>
            {remediation === 'oui' && !aRemediation && <label className="flex items-center gap-1.5">périodes
              <input type="number" min={1} step={1} className="controle w-20" value={periodes} onChange={e => setPeriodes(e.target.value)} /></label>}
            {remediation === 'oui' && aRemediation && <span className="text-second text-slate-500">déjà prévue dans les activités du cours</span>}
          </div>))}
        {q(4, 'La seconde session', (<>
          <div className="flex items-center gap-4 flex-wrap text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" checked={s2Meme === 'meme'} onChange={() => setS2Meme('meme')} />Même forme qu’en première session</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={s2Meme === 'autre'} onChange={() => setS2Meme('autre')} />Une autre forme</label>
          </div>
          {s2Meme === 'autre' && cases(formesS2, setFormesS2)}</>))}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-second text-slate-500 mr-auto min-w-0">{dit || manque || 'Les formes entrent dans la DUE seulement là où elle est encore vide.'}</span>
        {onFermer && <button type="button" className="bouton" onClick={onFermer}>Plus tard</button>}
        <button type="button" className="bouton bouton-fort" disabled={!!manque || occupe || enCours} onClick={valider}>Appliquer l’évaluation</button>
      </div>
    </section>);
}
