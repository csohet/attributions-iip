// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'OFFRE CONVERTIBLE (projet D) — combien d'UE de l'offre modulaire pourraient devenir une microcertification, et où.
 * Un chiffrage pour éclairer le choix du périmètre (groupe de travail du 10 décembre 2026), pas une décision : le coefficient de
 * l'annexe C se choisit, le plafond est celui des réglages de l'instance. Une UE se retient d'un clic dans une microcertification.
 */
import { useEffect, useMemo, useState } from 'react';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { appelMicro } from '../lib/microAppel.js';
import { informer, demander } from '../lib/dialogue.jsx';

const CLASSES = {
  convertible: ['Convertibles', 'De 2 ECTS au plafond : une compétence qui peut tenir seule', 'v'],
  a_regrouper: ['À regrouper', 'Moins de 2 ECTS : à associer à une autre UE de sa section', ''],
  trop_longue: ['Trop longues', 'Au-delà du plafond', 'o'],
  exclue: ['Exclues', 'Épreuve intégrée, stage, activités professionnelles de formation', 'g'],
  inconnue: ['Périodes inconnues', 'Le dossier ne dit pas ses périodes', 'g'],
};
const v = x => (x == null ? '—' : String(x).replace('.', ','));
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)} %` : '—');

export default function Convertisseur({ onCreee }) {
  const [coef, setCoef] = useState(1);
  const [perimetre, setPerimetre] = useState('fwb');
  const [r, setR] = useState(null);
  const [classe, setClasse] = useState('convertible');
  const [q, setQ] = useState('');
  const [section, setSection] = useState('');
  const [n, setN] = useState(50);
  useEffect(() => {
    setR(null);
    appelMicro(`/api/dossiers-fwb/micro/convertisseur?coef=${coef}&perimetre=${perimetre}`).then(setR).catch(e => informer(`❌ ${e.message}`));
  }, [coef, perimetre]);
  const liste = useMemo(() => {
    if (!r) return [];
    const t = q.trim().toLowerCase();
    return r.lignes.filter(l => (!classe || l.classe === classe) && (!section || l.sections.some(s => s.code === section) || (section === '—' && !l.sections.length))
      && (!t || `${l.code} ${l.libelle} ${l.metiers.join(' ')}`.toLowerCase().includes(t)));
  }, [r, classe, q, section]);
  const creer = async l => {
    if (!(await demander(`Créer une microcertification à partir de l’UE « ${l.libelle} » ? Elle s’ouvre à l’étape 1, l’UE déjà retenue.`))) return;
    try {
      const p = await appelMicro('/api/dossiers-fwb/projets', { method: 'POST', body: JSON.stringify({ nom: l.libelle, nature: 'micro', refs: [l.ref] }) });
      onCreee?.(p.id);
    } catch (e) { informer(`❌ ${e.message}`); }
  };
  const T = r?.totaux;

  return <div className="space-y-5">
    <div className="f-condition"><span><b>Un chiffrage pour éclairer le choix du périmètre, pas une décision.</b> Une version par UE (la plus récente) ; les ECTS viennent
      du dossier, ou s’estiment par l’annexe C du kit (périodes × 50/60 × (1 + coefficient) ÷ 30). Le plafond est celui des réglages de l’instance.</span></div>

    <div className="flex flex-wrap items-center gap-3">
      <div className="f-seg">{[['fwb', 'Toute la base des dossiers'], ['iip', 'Les UE de l’IIP']].map(([k, l]) =>
        <button key={k} type="button" className={perimetre === k ? 'on' : ''} onClick={() => { setPerimetre(k); setSection(''); }}>{l}</button>)}</div>
      <span className="text-sm text-slate-600">Coefficient de travail autonome</span>
      <div className="f-seg">{[[0.5, '0,5 pratique'], [1, '1 mixte'], [1.5, '1,5 autonome']].map(([k, l]) =>
        <button key={k} type="button" className={coef === k ? 'on' : ''} onClick={() => setCoef(k)}>{l}</button>)}</div>
      {r && <span className="text-sm text-slate-500">Plafond : {r.parametres.plafond} ECTS</span>}
    </div>

    {!r ? <p className="text-sm text-slate-400">Calcul…</p> : <>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">{Object.entries(CLASSES).map(([k, [lib, aide, c]]) => (
        <button key={k} type="button" onClick={() => setClasse(classe === k ? '' : k)}
          className={`f-bloc text-left p-3 ${classe === k ? 'angle' : ''}`} title={aide}>
          <div className="text-2xl font-extrabold" style={{ color: 'var(--f-nuit)' }}>{T[k]}</div>
          <div className="text-sm font-bold">{lib} <span className="text-slate-400 font-normal">· {pct(T[k], T.total)}</span></div>
          <div className="text-xs text-slate-500">{aide}</div>
          {c && <span className={`f-pastille ${c} mt-1`}>{k === 'convertible' ? 'peut basculer' : k === 'trop_longue' ? 'à découper' : 'hors calcul'}</span>}
        </button>))}</div>
      <p className="text-xs text-slate-500">{T.total} UE dans le périmètre · {T.archive} marquées « archivé » par la source (dont {T.convertible_archive} convertibles), comptées quand même :
        « archivé » n’est qu’une mention · ECTS estimés pour {T.ects_estimes} UE · {T.analysees} UE déjà analysées (synthèse, métiers ESCO).</p>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <div className="f-bloc"><div className="f-tete"><div className="flex-1"><div className="tt">Par section</div>
          <div className="ss">Une UE commune à plusieurs sections compte dans chacune · un clic filtre la liste</div></div></div>
          <div className="f-corps" style={{ maxHeight: 420, overflow: 'auto' }}><table className="f-table"><thead><tr><th>Section</th>
            <th style={{ textAlign: 'right' }}>UE</th><th style={{ textAlign: 'right' }}>Convertibles</th><th style={{ textAlign: 'right' }}>À regrouper</th><th style={{ textAlign: 'right' }}>Part</th></tr></thead>
            <tbody>{r.sections.map(s => <tr key={s.code} className={section === s.code ? 'tot' : ''} style={{ cursor: 'pointer' }} onClick={() => setSection(section === s.code ? '' : s.code)}>
              <td>{s.libelle}</td><td style={{ textAlign: 'right' }}>{s.total}</td><td style={{ textAlign: 'right' }}><b>{s.convertible}</b></td>
              <td style={{ textAlign: 'right' }}>{s.a_regrouper}</td><td style={{ textAlign: 'right' }}>{pct(s.convertible, s.total)}</td></tr>)}</tbody></table></div></div>
        <div className="f-bloc"><div className="f-tete"><div className="flex-1"><div className="tt">Les métiers visés</div>
          <div className="ss">ESCO, pour les UE convertibles déjà analysées</div></div></div>
          <div className="f-corps text-sm space-y-1">{r.metiers.length ? r.metiers.map(m => <div key={m.libelle} className="flex gap-2">
            <span className="flex-1">{m.libelle}</span><b>{m.n}</b></div>) : <p className="text-slate-500">Aucune UE convertible n’est encore analysée.</p>}</div></div>
      </div>

      <div className="f-bloc"><div className="f-tete"><div className="flex-1"><div className="tt">{classe ? CLASSES[classe][0] : 'Toutes les UE'}{section && ` · ${r.sections.find(s => s.code === section)?.libelle || ''}`}</div>
        <div className="ss">{liste.length} UE{(classe || section) && <> · <button type="button" className="underline" onClick={() => { setClasse(''); setSection(''); }}>tout montrer</button></>}</div></div>
        <label className="relative"><IconSearch size={15} className="absolute left-2 top-2.5 text-slate-400" />
          <input className="border pl-7 pr-2 py-1.5 text-sm" placeholder="Intitulé, code, métier…" value={q} onChange={e => { setQ(e.target.value); setN(50); }} /></label></div>
        <div className="f-corps"><table className="f-table"><thead><tr><th>Code</th><th>Unité</th><th>Sections</th><th style={{ textAlign: 'right' }}>Périodes</th>
          <th style={{ textAlign: 'right' }}>ECTS</th><th /></tr></thead>
          <tbody>{liste.slice(0, n).map(l => <tr key={l.ref}>
            <td className="whitespace-nowrap">{l.code}{l.iip && <div><span className="f-pastille">IIP</span></div>}</td>
            <td>{l.libelle}{l.archive && <span className="text-xs text-slate-400"> · archivé</span>}
              {l.synthese && <div className="text-xs text-slate-500">{l.synthese.slice(0, 180)}{l.synthese.length > 180 ? '…' : ''}</div>}
              {l.metiers.length > 0 && <div className="text-xs text-slate-500">Métiers : {l.metiers.join(' · ')}</div>}</td>
            <td className="text-xs">{l.sections.slice(0, 2).map(s => s.libelle).join(' · ')}{l.sections.length > 2 ? ` +${l.sections.length - 2}` : ''}</td>
            <td style={{ textAlign: 'right' }}>{l.periodes ?? '—'}</td>
            <td style={{ textAlign: 'right' }} title={l.ects_estime ? 'Estimé par l’annexe C' : 'Donné par le dossier'}>{v(l.ects)}{l.ects_estime && l.ects != null ? '*' : ''}</td>
            <td>{['convertible', 'a_regrouper'].includes(l.classe) && <button className="f-btn" onClick={() => creer(l)}><IconPlus size={14} /> Microcertification</button>}</td>
          </tr>)}
            {!liste.length && <tr><td colSpan={6} className="text-slate-500">Aucune UE.</td></tr>}</tbody></table>
          {liste.length > n && <button className="f-btn mt-2" onClick={() => setN(n + 100)}>Voir 100 de plus ({liste.length - n} restantes)</button>}
          <p className="text-xs text-slate-500 mt-2">* ECTS estimés par l’annexe C du kit avec le coefficient choisi.</p></div></div>
    </>}
  </div>;
}
