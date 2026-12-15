// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES PÉRIODES DE STAGE, LA RÈGLE DE PARCOURS, ET LE CONTRÔLE (places, parcours, charge des superviseures) d'une section.
   Serveur : lib/placesStages.js, routes /api/stages/periodes, /parcours-regle, /controle. */
import { useEffect, useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat, Encadre } from './ui.jsx';
import { authHeaders } from '../lib/api.js';
import { informer } from '../lib/dialogue.jsx';

const appel = (url, o = {}) => fetch(url, { ...o, headers: { ...authHeaders(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; });
const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const CATS = ['hopital', 'mr', 'revalidation'];

/** Les périodes (Stage 1, 2, 3 par classe) et la règle de parcours de chaque année d'études. */
export function PeriodesParcours({ annee, section }) {
  const [d, setD] = useState(null);
  const [lignes, setLignes] = useState([]);
  const [modifie, setModifie] = useState(false);
  const charger = () => appel(`/api/stages/periodes?annee=${encodeURIComponent(annee)}&section=${encodeURIComponent(section)}`)
    .then(x => { setD(x); setLignes(x.periodes); setModifie(false); }).catch(e => setD({ erreur: e.message }));
  useEffect(() => { if (section) charger(); }, [annee, section]);
  if (!section) return <p className="px-4 py-3 text-sm text-slate-500 m-0">Choisissez une section pour régler ses périodes de stage et sa règle de parcours.</p>;
  if (!d) return <p className="px-4 py-3 text-sm text-slate-500 m-0">Chargement…</p>;
  if (d.erreur) return <p className="px-4 py-3 text-sm text-red-700 m-0">{d.erreur}</p>;
  const maj = (i, k, v) => { setLignes(l => l.map((x, j) => (j === i ? { ...x, [k]: v } : x))); setModifie(true); };
  const ajouter = () => {
    const ue = d.ues[0];
    const der = lignes[lignes.length - 1];
    setLignes(l => [...l, { ue_num: der?.ue_num || ue?.ue_num || null, bloc: der?.bloc || 1, numero: (der?.numero || 0) + (der && der.org === 1 && d.ues.some(u => u.org === 2) ? 0 : 1),
      org: der && der.org === 1 && d.ues.some(u => u.org === 2) ? 2 : 1, classe: '', date_debut: '', date_fin: '' }]);
    setModifie(true);
  };
  const enregistrer = async () => {
    try { await appel('/api/stages/periodes', { method: 'PUT', body: JSON.stringify({ annee, section, periodes: lignes }) }); charger(); }
    catch (e) { informer({ message: e.message }); }
  };
  const blocs = [...new Set([...lignes.map(p => Number(p.bloc) || 1), ...d.regles.map(r => r.bloc)])].sort();
  const champ = 'controle border border-slate-300 rounded-champ text-sm';
  return (
    <div className="space-y-4 p-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="intertitre m-0">Les périodes de stage de {section}</span>
          <button className="bouton inline-flex items-center gap-1" onClick={ajouter}><IconPlus size={14} /> Une période</button>
          <button className="bouton bouton-fort ml-auto" disabled={!modifie} onClick={enregistrer}>Enregistrer les périodes</button>
        </div>
        <p className="text-second text-slate-500 my-1">Pour chaque année d’études : Stage 1, 2, 3, avec les dates de chaque classe (l’organisation de l’UE de stage : org 1 = GR1, org 2 = B/C…). Les places d’un service se comptent par période ; changer les dates d’une période change celles de ses stages.</p>
        {!lignes.length ? <p className="text-sm text-slate-500 m-0">Aucune période. « Une période » en ajoute une.</p> : (
          <Tableau dense>
            <TableauEntete><Th>UE de stage</Th><Th>Année d’études</Th><Th>Stage n°</Th><Th>Org.</Th><Th>Classe</Th><Th>Du</Th><Th>Au</Th><Th /></TableauEntete>
            <tbody>{lignes.map((p, i) => (
              <Tr key={p.id || `n${i}`}>
                <Td><select className={champ} value={p.ue_num || ''} onChange={e => maj(i, 'ue_num', Number(e.target.value) || null)}>
                  <option value="">—</option>{[...new Map(d.ues.map(u => [u.ue_num, u])).values()].map(u => <option key={u.ue_num} value={u.ue_num}>UE {u.ue_num} · {u.ue_nom}</option>)}</select></Td>
                <Td><input className={`${champ} w-14 text-right`} inputMode="numeric" value={p.bloc} onChange={e => maj(i, 'bloc', e.target.value)} /></Td>
                <Td><input className={`${champ} w-14 text-right`} inputMode="numeric" value={p.numero} onChange={e => maj(i, 'numero', e.target.value)} /></Td>
                <Td><input className={`${champ} w-12 text-right`} inputMode="numeric" value={p.org} onChange={e => maj(i, 'org', e.target.value)} /></Td>
                <Td><input className={`${champ} w-24`} value={p.classe || ''} placeholder="GR1" onChange={e => maj(i, 'classe', e.target.value)} /></Td>
                <Td><input type="date" className={champ} value={p.date_debut || ''} onChange={e => maj(i, 'date_debut', e.target.value)} /></Td>
                <Td><input type="date" className={champ} value={p.date_fin || ''} onChange={e => maj(i, 'date_fin', e.target.value)} /></Td>
                <Td><button className="bouton" title="Retirer" onClick={() => { setLignes(l => l.filter((_, j) => j !== i)); setModifie(true); }}><IconTrash size={14} /></button></Td>
              </Tr>))}</tbody>
          </Tableau>)}
      </div>
      <div>
        <span className="intertitre m-0">La règle de parcours</span>
        <p className="text-second text-slate-500 my-1">Par année d’études. Lucie la vérifie à l’affectation et dans le contrôle, et SIGNALE ce qui manque : on peut passer outre.</p>
        {!blocs.length && <p className="text-sm text-slate-500 m-0">Posez d’abord des périodes.</p>}
        {blocs.map(b => <RegleBloc key={b} annee={annee} section={section} bloc={b} regle={d.regles.find(r => r.bloc === b)?.regle || null}
          categories={d.categories} nbStages={new Set(lignes.filter(p => Number(p.bloc) === b).map(p => Number(p.numero))).size} onFait={charger} />)}
      </div>
    </div>
  );
}

function RegleBloc({ annee, section, bloc, regle, categories, nbStages, onFait }) {
  const [type, setType] = useState(regle?.type || 'aucune');
  const [min, setMin] = useState(regle?.type === 'minimum' ? regle.min : { hopital: 1, mr: 1 });
  const [etapes, setEtapes] = useState(regle?.type === 'sequence' ? regle.etapes : Array.from({ length: Math.max(1, nbStages) }, () => []));
  const enregistrer = async () => {
    const r = type === 'aucune' ? null : type === 'minimum' ? { type, min } : { type, etapes };
    try { await appel('/api/stages/parcours-regle', { method: 'PUT', body: JSON.stringify({ annee, section, bloc, regle: r }) }); onFait(); informer({ message: '✓ Règle enregistrée.' }); }
    catch (e) { informer({ message: e.message }); }
  };
  const basculer = (k, c) => setEtapes(l => l.map((e, j) => (j === k ? (e.includes(c) ? e.filter(x => x !== c) : [...e, c]) : e)));
  return (
    <div className="border-t border-slate-100 py-2 space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <b>{bloc}{bloc === 1 ? 're' : 'e'} année</b>
        <div className="segments">
          {[['aucune', 'Aucune'], ['minimum', 'Au moins…'], ['sequence', 'Stage par stage']].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)}>{l}</button>))}
        </div>
        <button className="bouton ml-auto" onClick={enregistrer}>Enregistrer</button>
      </div>
      {type === 'minimum' && (
        <div className="flex flex-wrap gap-4">{CATS.map(c => (
          <label key={c} className="inline-flex items-center gap-1.5">au moins
            <input className="controle w-12 text-right" inputMode="numeric" value={min[c] ?? 0} onChange={e => setMin(m => ({ ...m, [c]: Number(e.target.value) || 0 }))} />
            stage(s) en {categories[c].toLowerCase()}</label>))}</div>)}
      {type === 'sequence' && (
        <div className="space-y-1">
          {etapes.map((e, k) => (
            <div key={k} className="flex flex-wrap items-center gap-3"><span className="w-16">Stage {k + 1}</span>
              {CATS.map(c => <label key={c} className="inline-flex items-center gap-1"><input type="checkbox" checked={e.includes(c)} onChange={() => basculer(k, c)} />{categories[c]}</label>)}
            </div>))}
          <div className="flex gap-2">
            <button className="bouton" onClick={() => setEtapes(l => [...l, []])}>+ un stage</button>
            {etapes.length > 1 && <button className="bouton" onClick={() => setEtapes(l => l.slice(0, -1))}>− le dernier</button>}
          </div>
        </div>)}
    </div>
  );
}

/** Le contrôle d'une section : charge des superviseures, places dépassées, parcours en défaut. */
export function ControleStages({ annee, section, version = 0 }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    setD(null);
    if (section) appel(`/api/stages/controle?annee=${encodeURIComponent(annee)}&section=${encodeURIComponent(section)}`).then(setD).catch(e => setD({ erreur: e.message }));
  }, [annee, section, version]);
  if (!section) return null;
  return (
    <div className="carte overflow-hidden">
      <EnteteCarte titre={`Places, parcours et charge — ${section}`} sous="60 périodes = 4 étudiants par an (15 par étudiant) ; au plus 2 étudiants en même temps par tranche de 60 périodes. Lucie signale, elle ne bloque pas." />
      {!d ? <p className="px-4 py-3 text-sm text-slate-500 m-0">Chargement…</p> : d.erreur ? <p className="px-4 py-3 text-sm text-red-700 m-0">{d.erreur}</p> : <>
        <Tableau dense>
          <TableauEntete><Th>Superviseure</Th><Th align="droite">Périodes</Th><Th align="droite">Étudiants / an</Th><Th align="droite">Max. en même temps</Th><Th align="droite">Pic</Th><Th align="droite">Stages</Th><Th align="droite">Périodes utilisées</Th><Th align="droite">Utilisation</Th></TableauEntete>
          <tbody>
            {d.charge.length > 0 && (() => { const t = d.charge.reduce((a, c) => ({ p: a.p + c.periodes, m: a.m + c.max_simultane, s: a.s + c.stages, u: a.u + c.utilisees }), { p: 0, m: 0, s: 0, u: 0 }); return (
              <Tr className="ligne-total"><Td>Total</Td><Td align="droite">{t.p}</Td><Td align="droite">{Math.floor(t.p / 15)}</Td><Td align="droite">{t.m}</Td><Td /><Td align="droite">{t.s}</Td><Td align="droite">{t.u}</Td><Td align="droite">{t.p ? `${Math.round(t.u / t.p * 100)} %` : '—'}</Td></Tr>); })()}
            {d.charge.map(c => (
              <Tr key={c.professeur_id}>
                <Td>{c.nom}</Td><Td align="droite">{c.periodes}</Td><Td align="droite">{c.etudiants_an}</Td><Td align="droite">{c.max_simultane}</Td>
                <Td align="droite">{c.depassements.length ? <PastilleEtat etat="corriger" title={c.depassements.map(x => `semaine du ${fr(x.semaine)} : ${x.n}`).join('\n')}>{c.pic}</PastilleEtat> : c.pic}</Td>
                <Td align="droite">{c.stages}</Td><Td align="droite">{c.utilisees}</Td>
                <Td align="droite">{c.utilisation == null ? <span className="text-slate-400">aucune période</span> : c.utilisation > 100 ? <PastilleEtat etat="corriger">{c.utilisation} %</PastilleEtat> : `${c.utilisation} %`}</Td>
              </Tr>))}
          </tbody>
        </Tableau>
        {!d.charge.length && <p className="px-4 py-2 text-sm text-slate-500 m-0">Aucune période attribuée sur les cours de stage de {section}, aucun stage supervisé.</p>}
        <div className="px-4 py-3 space-y-2">
          {d.places.length ? <Encadre etat="corriger">Places dépassées : {d.places.map(p => `${p.lieu} (${p.periode}) : ${p.n} pour ${p.places}`).join(' · ')}.</Encadre>
            : <div className="text-second text-slate-500">Aucun service au-delà de ses places.</div>}
          {d.parcours.length ? <Encadre etat="surveiller">Parcours à revoir : {d.parcours.map(p => `${p.nom} — ${p.ecarts.join(', ')}`).join(' · ')}.</Encadre>
            : <div className="text-second text-slate-500">Aucun parcours en défaut face à la règle.</div>}
        </div>
      </>}
    </div>
  );
}
