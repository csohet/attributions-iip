// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useState } from 'react';
import { demander } from '../lib/dialogue.jsx';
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

/* L'ÉVALUATION D'UN COURS, DANS UN CADRE SOUS LE SCHÉMA : les périodes d'évaluation et de remédiation, le mode, la forme,
   la seconde session. Périodes et mode s'enregistrent seuls dans la structure ; la DUE ne change qu'après confirmation. */
export const MODES_EVAL = [['examen', 'Examen de fin d’UE'], ['continue', 'Évaluation continue'], ['controles', 'Les deux : contrôles en cours et examen']];
const FORMES = [['ecrit', 'Écrit'], ['oral', 'Oral'], ['oral_jury', 'Oral devant jury'], ['pratique', 'Pratique'],
  ['travail', 'Travail individuel'], ['travail_groupe', 'Travail de groupe']];
const LIB_FORME = Object.fromEntries(FORMES);
export default function EvaluationCours({ code, cours, ueNum, annee, perEval, perRem, etat, peutEcrire = true, onPeriodes, onMode, onDUE, modeFixe = null }) {
  const [formes, setFormes] = useState([]);
  const [s2Meme, setS2Meme] = useState('meme');
  const [formesS2, setFormesS2] = useState([]);
  const [dit, setDit] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [pe, setPe] = useState(String(perEval ?? ''));
  const [pr, setPr] = useState(String(perRem ?? 0));
  useEffect(() => setPe(String(perEval ?? '')), [perEval]);
  useEffect(() => setPr(String(perRem ?? 0)), [perRem]);
  const mode = modeFixe || cours?.evaluation_mode || 'examen';
  const bascule = (l, set, k) => set(l.includes(k) ? l.filter(x => x !== k) : [...l, k]);
  const nombre = v => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 2) / 2 : null; };
  const poser = (k, v, min) => { const n = nombre(v); if (n == null || n < min) return; if (n !== (k === 'evaluation' ? perEval : perRem)) onPeriodes?.(k, n); };
  const manque = !formes.length ? 'Choisissez au moins une forme d’épreuve pour mettre la DUE à jour.'
    : s2Meme === 'autre' && !formesS2.length ? 'Choisissez la forme de la seconde session.' : null;
  const cases = (l, set) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">{FORMES.map(([k, lib]) => (
      <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" disabled={!peutEcrire} checked={l.includes(k)} onChange={() => bascule(l, set, k)} />{lib}</label>))}</div>);
  const q = (n, titre, contenu) => (<div className="space-y-1.5 min-w-0"><div className="intertitre">{n}. {titre}</div>{contenu}</div>);
  async function majDUE() {
    const s1 = [...formes.map(k => LIB_FORME[k]), ...(mode !== 'examen' ? ['évaluation continue'] : [])];
    const s2 = (s2Meme === 'meme' ? formes : formesS2).map(k => LIB_FORME[k]);
    if (!(await demander({ titre: `Mettre la DUE à jour — ${code}`,
      message: `1re session : ${s1.join(', ')}. 2e session : ${s2.join(', ')}. Seules les cases encore vides de la DUE ${annee || ''} sont remplies ; ce qui est déjà écrit ne change pas.`,
      confirmer: 'Mettre la DUE à jour', annuler: 'Pas maintenant' }))) return;
    setEnCours(true); setDit(null);
    try {
      const x = await reprendreDansDUE(ueNum, annee, code, { mode, formes, s2_meme: s2Meme === 'meme', formes_s2: formesS2 });
      setDit(ditReprise(code, x)); onDUE?.();
    } catch (e) { setDit(`❌ ${e.message}`); } finally { setEnCours(false); }
  }
  return (
    <section className="carte overflow-hidden" data-eval-cours={code}>
      <div className="entete-carte flex items-baseline gap-2 flex-wrap px-4 py-2">
        <b className="text-sm text-iip-texte">L’évaluation du cours {code}</b>
        {cours?.nom && <span className="text-second text-slate-500 min-w-0 truncate">{cours.nom}</span>}
        <span className="ml-auto text-second text-slate-500">{etat}</span>
      </div>
      <div className="p-4 space-y-4">
        {onPeriodes && <div className="flex flex-wrap gap-6">
          <label className="flex flex-col gap-1 text-sm"><span className="intertitre">Périodes d’évaluation</span>
            <input type="number" min={0.5} step={0.5} className="controle !w-28" disabled={!peutEcrire} value={pe}
              onChange={e => setPe(e.target.value)} onBlur={e => poser('evaluation', e.target.value, 0.5)} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
            <span className="text-mention text-slate-500">par étudiant</span></label>
          <label className="flex flex-col gap-1 text-sm"><span className="intertitre">Périodes de remédiation</span>
            <input type="number" min={0} step={0.5} className="controle !w-28" disabled={!peutEcrire} value={pr}
              onChange={e => setPr(e.target.value)} onBlur={e => poser('remediation', e.target.value, 0)} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
            <span className="text-mention text-slate-500">0 = pas de remédiation</span></label>
          <p className="text-second text-slate-500 self-center min-w-0 flex-1">Les périodes se prennent sur l’activité la plus longue du cours, qui garde son total.</p>
        </div>}
        <div className="grid gap-4 md:grid-cols-3">
          {q(1, 'Comment le cours est-il évalué ?', (
            <div className="flex flex-col gap-1.5 text-sm">{MODES_EVAL.map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5"><input type="radio" disabled={!peutEcrire || !!modeFixe} checked={mode === k} onChange={() => onMode?.(k)} />{l}</label>))}
            {modeFixe && <span className="text-mention text-slate-500">Évaluation à 0 période : continue. Donnez-lui du temps à l’étape 2 pour un examen.</span>}</div>))}
          {q(2, 'Sous quelle forme ?', cases(formes, setFormes))}
          {q(3, 'La seconde session', (<>
            <div className="flex flex-col gap-1.5 text-sm">
              <label className="flex items-center gap-1.5"><input type="radio" disabled={!peutEcrire} checked={s2Meme === 'meme'} onChange={() => setS2Meme('meme')} />Même forme qu’en première session</label>
              <label className="flex items-center gap-1.5"><input type="radio" disabled={!peutEcrire} checked={s2Meme === 'autre'} onChange={() => setS2Meme('autre')} />Une autre forme</label>
            </div>
            {s2Meme === 'autre' && cases(formesS2, setFormesS2)}</>))}
        </div>
        {peutEcrire && <div className="flex items-center gap-2 flex-wrap border-t pt-3" style={{ borderColor: 'var(--c-filet)' }}>
          <span className="text-second text-slate-500 mr-auto min-w-0">{dit || manque || 'La forme entre dans la DUE après confirmation, seulement là où elle est encore vide.'}</span>
          <button type="button" className="bouton bouton-fort" disabled={!!manque || enCours} onClick={majDUE}>{enCours ? 'Mise à jour…' : 'Mettre la DUE à jour…'}</button>
        </div>}
      </div>
    </section>);
}
