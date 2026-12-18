/**
 * LA MOBILITÉ (Erasmus) d'un étudiant : une période « du … au … ». Chacune de ses séances de la période compte comme une
 * présence, marquée « P+ » au registre (lib/mobilite.js du serveur). Le secrétariat et la direction la posent ; la coordination lit.
 */
import { useEffect, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { saisir } from '../lib/dialogue.jsx';
import { EnteteCarte } from './ui.jsx';

const fr = d => String(d || '').slice(0, 10).split('-').reverse().join('/');

export default function MobiliteEtudiant({ etudId }) {
  const [x, setX] = useState(null);
  const [f, setF] = useState({ du: '', au: '', programme: 'Erasmus+', remarque: '' });
  const [msg, setMsg] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const charger = () => fetch(`/api/mobilite/etudiant/${etudId}`, { headers: authHeaders() })
    .then(r => (r.ok ? r.json() : null)).then(setX).catch(() => setX(null));
  useEffect(() => { charger(); }, [etudId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!x) return null;
  const actives = x.periodes.filter(p => !p.retire_le);
  async function poser() {
    setEnvoi(true); setMsg(null);
    const r = await fetch(`/api/mobilite/etudiant/${etudId}`, { method: 'POST', headers: authHeaders(), body: JSON.stringify(f) });
    const j = await r.json().catch(() => ({}));
    setEnvoi(false);
    if (!r.ok) { setMsg(j.error || 'Refusé.'); return; }
    setMsg(`Période enregistrée${j.ecrites ? ` — ${j.ecrites} séance(s) passée(s) marquée(s) P+` : ''}.`);
    setF({ du: '', au: '', programme: 'Erasmus+', remarque: '' });
    charger();
  }
  async function retirer(p) {
    const motif = await saisir({ titre: 'Retirer la mobilité', message: `Retirer la mobilité du ${fr(p.du)} au ${fr(p.au)} ? Ses séances « P+ » redeviendront à encoder. Pourquoi ?`, obligatoire: true, confirmer: 'Retirer' });
    if (!motif) return;
    const r = await fetch(`/api/mobilite/${p.id}`, { method: 'DELETE', headers: authHeaders(), body: JSON.stringify({ motif }) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? `Période retirée — ${j.effacees || 0} séance(s) à encoder à nouveau.` : (j.error || 'Refusé.'));
    charger();
  }
  if (!actives.length && !x.peut_ecrire) return null;
  return (
    <div className="carte overflow-hidden mt-4">
      <EnteteCarte titre="Mobilité (Erasmus)" />
      <div className="p-4 space-y-3 text-sm">
        <p className="text-second text-slate-500">
          Pendant la période, chacune de ses séances compte comme une présence, marquée{' '}
          <span className="inline-block px-1.5 rounded font-semibold" style={{ background: '#003399', color: '#fff' }}>P<span style={{ color: '#FFCC00' }}>+</span></span>{' '}
          au registre — les professeurs n'ont rien à encoder.
        </p>
        {actives.length > 0 && (
          <ul className="space-y-1">
            {actives.map(p => (
              <li key={p.id} className="flex items-center gap-3">
                <span className="font-semibold">{p.programme}</span>
                <span>du {fr(p.du)} au {fr(p.au)}</span>
                {p.remarque && <span className="text-slate-500 truncate">{p.remarque}</span>}
                <span className="text-mention text-slate-400">posée par {p.cree_par || '—'}</span>
                {x.peut_ecrire && <button type="button" className="bouton ml-auto" onClick={() => retirer(p)}>Retirer</button>}
              </li>))}
          </ul>)}
        {x.peut_ecrire && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs">Du<input type="date" value={f.du} onChange={e => setF({ ...f, du: e.target.value })} className="controle block" /></label>
            <label className="text-xs">Au<input type="date" value={f.au} onChange={e => setF({ ...f, au: e.target.value })} className="controle block" /></label>
            <label className="text-xs">Programme<input value={f.programme} onChange={e => setF({ ...f, programme: e.target.value })} className="controle block w-32" /></label>
            <label className="text-xs flex-1 min-w-[12rem]">Remarque (université d'accueil…)<input value={f.remarque} onChange={e => setF({ ...f, remarque: e.target.value })} className="controle block w-full" /></label>
            <button type="button" className="bouton bouton-fort" disabled={!f.du || !f.au || envoi} onClick={poser}>Poser la période</button>
          </div>)}
        {msg && <p className="text-second text-slate-600">{msg}</p>}
      </div>
    </div>);
}
