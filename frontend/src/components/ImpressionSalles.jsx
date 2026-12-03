/**
 * LES SALLES DU CAMPUS DANS ÉDITIONS (3.5.942, Charles : « que l'impression se gère dans Éditions, et pouvoir choisir ce que j'imprime :
 * juste le visuel, ou les listes, le jour, les jours ; et des statistiques d'utilisation des locaux »). Éditions → Organisation → « Les
 * salles du campus » : la simulation, puis les parties à cocher — couverture, journée des locaux, liste des activités, liste par local —,
 * les jours de janvier, les statistiques (Q1, janvier, Q2 projeté) ; l'aperçu, puis le PDF (A4 paysage, rendu par le serveur). Le calcul
 * est celui de l'écran : `proposerSessionJanvier` (retouches comprises), `statsSalles`, `documentSalles`.
 */
import { useEffect, useMemo, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { proposerSessionJanvier } from '../lib/sessionJanvier.js';
import { documentSalles } from '../lib/sessionJanvierPdf.js';
import { PERIODES } from '../lib/statsSalles.js';

const PARTIES = [
  ['couverture', 'La couverture et les chiffres', 'page de garde : les chiffres de la session, les étudiants à asseoir jour par jour'],
  ['journee', 'La journée des locaux (le visuel)', 'un local par ligne, les activités dans le temps — une page par jour'],
  ['liste', 'La liste des activités', 'heure, section, épreuve, étudiants, locaux — par jour'],
  ['parLocal', 'La liste par local', 'pour chaque local, ce qui s’y passe jour par jour — à afficher sur la porte'],
];
const J = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const jourCourt = iso => { const d = new Date(iso + 'T12:00:00Z'); return `${J[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const ZONE = { background: 'rgba(var(--c-principal-rgb, 22 64 106) / 0.04)' };

export default function ImpressionSalles({ simulationInitiale = null }) {
  const [liste, setListe] = useState(null);
  const [id, setId] = useState(simulationInitiale);
  const [D, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [parties, setParties] = useState({ couverture: true, journee: true, liste: true, parLocal: false });
  const [jours, setJours] = useState(null);           // null = tous
  const [stats, setStats] = useState([]);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    fetch('/api/simulateur-salles', { headers: authHeaders() }).then(r => r.json()).then(l => {
      const t = Array.isArray(l) ? l : []; setListe(t); if (id == null && t[0]) setId(t[0].id);
    }).catch(() => setListe([]));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (id == null) return; setD(null); setErreur(null); setJours(null);
    fetch(`/api/simulateur-salles/${id}`, { headers: authHeaders() }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); setD(j.donnees); })
      .catch(x => setErreur(x.message));
  }, [id]);

  const P = useMemo(() => (D?.examens ? proposerSessionJanvier(D) : null), [D]);
  const tousJours = useMemo(() => (!P ? [] : P.jours.filter(j => D.examens.lignes.some(l => l.date === j && l.nature !== 'aucune'))), [P, D]);
  const periodes = PERIODES.filter(([k]) => k === 'q1' || (k === 'janvier' ? !!D?.examens : !!D?.stages));
  const janvierCoche = !!P && Object.values(parties).some(Boolean);
  const rien = !janvierCoche && !stats.length;
  const nomSim = liste?.find(s => s.id === id)?.nom || '';
  const doc = useMemo(() => (!D || rien ? null : documentSalles(D, P, { nom: nomSim, parties: { ...(P ? parties : {}), stats }, jours })), [D, P, parties, stats, jours, rien, nomSim]);

  const pdf = async () => {
    setErreur(null); setEnCours(true);
    try {
      const r = await fetch('/api/impression/pdf', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ html: doc.html, couverture_html: doc.couverture, nom: 'Salles_du_campus', pied: false, page_css: true, orientation: 'paysage' }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = 'Salles_du_campus.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (x) { setErreur(x.message); } finally { setEnCours(false); }
  };

  const basculeJour = j => {
    const cur = jours || tousJours;
    const n = cur.includes(j) ? cur.filter(x => x !== j) : [...cur, j].sort();
    setJours(n.length === tousJours.length ? null : n);
  };
  const Case = ({ coche, onChange, titre, sous, desactive }) => (
    <label className={`flex items-start gap-2 py-1 text-sm ${desactive ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" className="mt-1 flex-none" checked={coche} disabled={desactive} onChange={onChange} />
      <span className="min-w-0">{titre}{sous && <span className="block text-mention text-slate-500">{sous}</span>}</span>
    </label>);

  return (
    <div className="space-y-3">
      <div className="rounded-carte p-3 space-y-2" style={ZONE}>
        <div className="intertitre mt-0">La simulation</div>
        {!liste ? <p className="text-second text-slate-400 m-0">Chargement…</p>
          : !liste.length ? <p className="text-second text-slate-500 m-0">Aucune simulation : déposez l’export Hyperplanning dans Organisation → Le temps de l’école → Les salles du campus.</p>
            : <select className="controle" value={id ?? ''} onChange={e => setId(Number(e.target.value))}>
              {liste.map(s => <option key={s.id} value={s.id}>{s.nom}{s.annee_scolaire ? ` · ${s.annee_scolaire}` : ''}</option>)}</select>}
        {erreur && <p className="text-second m-0" style={{ color: 'var(--c-refuse)' }}>{erreur}</p>}
      </div>
      {D && (
        <div className="grid gap-3 lg:grid-cols-2 items-start">
          <div className="rounded-carte p-3" style={ZONE}>
            <div className="intertitre mt-0">La session de janvier</div>
            {!P ? <p className="text-second text-slate-500 m-0">Aucun horaire des examens déposé sur cette simulation.</p> : (
              <>
                {PARTIES.map(([k, t, s]) => <Case key={k} titre={t} sous={s} coche={!!parties[k]} onChange={() => setParties({ ...parties, [k]: !parties[k] })} />)}
                <div className="text-second font-semibold mt-2 mb-1">Les jours
                  <button type="button" className="ml-2 text-iip-blue underline font-normal" onClick={() => setJours(null)}>tous</button>
                  <button type="button" className="ml-2 text-iip-blue underline font-normal" onClick={() => setJours([])}>aucun</button></div>
                <div className="flex flex-wrap gap-1">
                  {tousJours.map(j => { const on = !jours || jours.includes(j); return (
                    <button key={j} type="button" onClick={() => basculeJour(j)}
                      className={`px-2 py-1 text-mention rounded-champ border ${on ? 'bg-iip-blue text-white border-iip-blue' : 'bg-white text-slate-500 border-slate-200'}`}>{jourCourt(j)}</button>); })}
                </div>
                {D.examens.statut === 'valide' ? <p className="text-mention text-slate-500 mt-2 mb-0">Répartition validée : la pièce le dit.</p>
                  : <p className="text-mention text-slate-500 mt-2 mb-0">Proposition de Lucie, retouches comprises : rien n’est encore validé.</p>}
              </>)}
          </div>
          <div className="rounded-carte p-3" style={ZONE}>
            <div className="intertitre mt-0">L’utilisation des locaux</div>
            <p className="text-mention text-slate-500 mt-0">Par qui, pour quoi, par section et bloc, et chaque local (occupation, remplissage).</p>
            {PERIODES.map(([k, n]) => { const ok = periodes.some(([x]) => x === k); return (
              <Case key={k} titre={n} desactive={!ok} sous={ok ? null : (k === 'janvier' ? 'aucun horaire des examens déposé' : 'aucun calendrier des stages déposé')}
                coche={stats.includes(k)} onChange={() => setStats(stats.includes(k) ? stats.filter(x => x !== k) : PERIODES.map(([x]) => x).filter(x => x === k || stats.includes(x)))} />); })}
          </div>
        </div>)}
      {D && (
        <div className="rounded-carte p-3 space-y-2" style={ZONE}>
          <div className="flex items-center gap-2 flex-nowrap">
            <div className="intertitre m-0 flex-1">Aperçu</div>
            <button type="button" className="bouton bouton-fort" disabled={!doc || enCours} onClick={pdf}>{enCours ? 'Composition du PDF…' : 'Produire le PDF'}</button>
          </div>
          {!doc ? <p className="text-second text-slate-500 m-0">Cochez au moins une partie.</p> : (
            <div className="bg-white rounded-carte overflow-hidden" style={{ height: '70vh' }}>
              {doc.couverture && <p className="text-mention text-slate-500 px-3 pt-2 m-0">La couverture s’ajoute en tête du PDF.</p>}
              <iframe title="Aperçu des salles du campus" srcDoc={doc.html} style={{ width: '100%', height: '100%', border: 0 }} />
            </div>)}
        </div>)}
    </div>);
}
