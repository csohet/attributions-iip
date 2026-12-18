// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'HORAIRE DU CAMPUS ET LE PROFIL DE CHAQUE SECTION (Horaires et logistique, étape 3 — Charles, 18/12/2026 : « il manque l'horaire du
 * campus, on doit pouvoir le paramétrer ; de même, sur base de cela, les plages d'une section : cours du jour, tous les cours collent le
 * plus à 8 h 00 ; cours décalés, les horaires débutent soit à 15 h 30 soit à l'heure possible »).
 *  - Les heures du campus : la base de l'école (`planning_base`), la même que le laboratoire — `PlanningEcole seulBase`.
 *  - Les sections : leur profil (`horaire_regle` : profil, debut, fin, jours_max), enregistré au clic. Le moteur ne place une section
 *    qu'entre son début et sa fin, au plus près de son début.
 */
import { useEffect, useState } from 'react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { Encadre } from './ui.jsx';
import PlanningEcole from '../pages/PlanningEcole.jsx';

const PROFILS = { jour: { libelle: 'Cours du jour', debut: '08:00', fin: '18:00' }, decale: { libelle: 'Horaire décalé', debut: '15:30', fin: '21:30' } };
const HEURES = []; for (let h = 7; h <= 22; h++) for (const m of ['00', '15', '30', '45']) HEURES.push(`${String(h).padStart(2, '0')}:${m}`);
const min = h => { const [a, b] = String(h).split(':').map(Number); return a * 60 + (b || 0); };
const H0 = 7 * 60, H1 = 22 * 60;

export default function ReglagesHoraireCampus() {
  const [face, setFace] = useState('sections');
  const [D, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState('');
  const charger = () => fetch('/api/etudiants/horaire-plages/toutes', { headers: authHeaders() })
    .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); setD(j); }).catch(e => setErreur(e.message));
  useEffect(() => { if (face === 'sections') charger(); }, [face]);
  const poser = async (section, regles) => {
    setEnCours(section); setErreur(null);
    try {
      const r = await fetch('/api/etudiants/horaire-plages', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ section, regles }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setD(d => ({ ...d, sections: d.sections.map(s => (s.code === section ? { ...s, regles: j.regles } : s)) }));
    } catch (e) { setErreur(e.message); } finally { setEnCours(''); }
  };
  // Les blocs d'une journée type du campus (le lundi, sinon le premier jour qui en a), pour la petite réglette.
  const jourType = D?.base?.length ? (D.base.some(c => c.jour === 1) ? 1 : D.base[0].jour) : null;
  const blocs = (D?.base || []).filter(c => c.jour === jourType);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-nowrap">
        <div className="segments shrink-0">{[['sections', 'Le profil de chaque section'], ['campus', 'Les heures du campus']].map(([k, t]) =>
          <button key={k} type="button" aria-pressed={face === k} className={face === k ? 'bg-iip-blue text-white px-3' : 'px-3'} onClick={() => setFace(k)}>{t}</button>)}</div>
        <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{face === 'campus'
          ? 'Les blocs de cours du campus, jour par jour : toute section part de là.'
          : 'Cours du jour : collés au plus près de 8 h. Horaire décalé : dès 15 h 30, ou l’heure choisie. Enregistré au clic.'}</span>
      </div>
      {face === 'campus' && <PlanningEcole section="" annee={getAnnee()} peutEcrire={false} seulBase />}
      {face === 'sections' && <>
        {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
        {!D ? <p className="text-second" style={{ color: 'var(--cp-gris)' }}>Chargement…</p>
          : !D.base.length ? <Encadre etat="surveiller">L’horaire du campus est vide : posez d’abord ses blocs de cours dans « Les heures du campus ».</Encadre>
            : !D.sections.length ? <Encadre etat="neutre">Aucune section dans Lucie.</Encadre>
              : <div className="carte bg-white">
                {D.sections.map(s => { const r = s.regles, p = r.regle ? r.profil : null, deb = min(r.debut), fin = min(r.fin); return (
                  <div key={s.code} className="flex items-center gap-3 px-3 py-2 border-b last:border-b-0 flex-nowrap overflow-hidden" style={{ borderColor: 'var(--cp-filet, #E5E9F0)', opacity: enCours === s.code ? 0.6 : 1 }}>
                    <div className="w-44 shrink-0 min-w-0"><b className="text-second block truncate">{s.code}</b><span className="text-mention block truncate" style={{ color: 'var(--cp-gris)' }}>{s.libelle || ''}</span></div>
                    <div className="segments shrink-0">{Object.entries(PROFILS).map(([k, x]) =>
                      <button key={k} type="button" disabled={!s.ecrire} aria-pressed={p === k} className={p === k ? 'bg-iip-blue text-white px-3' : 'px-3'}
                        onClick={() => poser(s.code, { profil: k, debut: x.debut, fin: x.fin })}>{x.libelle}</button>)}</div>
                    {p ? <>
                      <label className="text-mention shrink-0 flex items-center gap-1" style={{ color: 'var(--cp-gris)' }}>de
                        <select className="controle !h-8" value={r.debut} disabled={!s.ecrire} onChange={e => poser(s.code, { debut: e.target.value })}>
                          {HEURES.filter(h => min(h) < fin).map(h => <option key={h} value={h}>{h.replace(':', ' h ')}</option>)}</select></label>
                      <label className="text-mention shrink-0 flex items-center gap-1" style={{ color: 'var(--cp-gris)' }}>à
                        <select className="controle !h-8" value={r.fin} disabled={!s.ecrire} onChange={e => poser(s.code, { fin: e.target.value })}>
                          {HEURES.filter(h => min(h) > deb).map(h => <option key={h} value={h}>{h.replace(':', ' h ')}</option>)}</select></label>
                      <label className="text-mention shrink-0 flex items-center gap-1" style={{ color: 'var(--cp-gris)' }}>au plus
                        <select className="controle !h-8" value={r.jours_max} disabled={!s.ecrire} onChange={e => poser(s.code, { jours_max: Number(e.target.value) })}>
                          {[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}</select> jours</label>
                    </> : <span className="text-mention shrink-0 w-[19rem]" style={{ color: 'var(--c-attente)' }}>Pas encore réglé : toute la journée du campus, sans préférence.</span>}
                    {/* La réglette : la journée du campus (ses blocs), la fenêtre de la section par-dessus. */}
                    <div className="relative flex-1 min-w-[140px] ml-2" style={{ height: 22 }} title={`Les blocs du campus ; en couleur ceux de ${s.code}`}>
                      {blocs.map(b => { const a = min(b.debut), z = min(b.fin), dedans = !p || (a >= deb && z <= fin); return (
                        <span key={b.debut} className="absolute top-1" style={{ left: `${(a - H0) / (H1 - H0) * 100}%`, width: `${(z - a) / (H1 - H0) * 100}%`, height: 10,
                          background: dedans ? 'var(--c-principal)' : '#E3E8EF', opacity: dedans && !p ? 0.35 : 1, borderRight: '2px solid #fff' }} />); })}
                      {p && <span className="absolute top-0 bottom-0" style={{ left: `${(deb - H0) / (H1 - H0) * 100}%`, borderLeft: '2px solid var(--c-attente)' }} title={`Au plus près de ${r.debut}`} />}
                      {[8, 12, 16, 20].map(h => <span key={h} className="absolute text-[9px]" style={{ left: `${(h * 60 - H0) / (H1 - H0) * 100}%`, top: 12, color: 'var(--cp-gris)' }}>{h}h</span>)}
                    </div>
                  </div>); })}
              </div>}
      </>}
    </div>);
}
