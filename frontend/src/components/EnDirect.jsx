// (CS) Lucie — Charles Sohet
/**
 * EN DIRECT (3.5.972, Charles, 3 décembre 2026 : « un genre de timeline en temps réel, comme le "en live à l'instant" des télés :
 * ce qui se donne actuellement, les 2 h avant et les 2 h après, avec en vraies couleurs ce qui est actuel » ; maquette validée telle
 * quelle). Onglet de « Qui est là ? » : un trait rouge à maintenant, l'échelle de −2 h à +2 h ; ce qui se donne en vraies couleurs,
 * ce qui est fini pâli, ce qui vient en pointillé ; les lignes se rangent au choix par local, section, année ou professeur ; l'équipe
 * (la frise de Qui est là) en dernières lignes. Un clic ouvre le détail en bulle. Données : GET /api/equipe/direct, relu chaque minute.
 */
import { useEffect, useMemo, useState } from 'react';
import { IconX } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';

const AVANT = 120, APRES = 120;
const COULEUR = { cours: 'var(--c-serie_1, #2F6FB0)', examen: 'var(--c-serie_2, #B45309)', deliberation: 'var(--c-serie_3, #16406A)',
  reunion: 'var(--c-serie_4, #3E7D5E)', moment: 'var(--c-serie_5, #05B7E6)', equipe: 'rgb(var(--gris-500, 100 116 139))' };
const NATURE = { cours: 'cours', examen: 'examen', deliberation: 'délibération', reunion: 'réunion', moment: 'moment de l’école', equipe: 'équipe' };
const RANGER = [['local', 'Local'], ['section', 'Section'], ['annee', 'Année'], ['prof', 'Professeur']];
const min = h => { const m = /^(\d{1,2}):(\d{2})/.exec(h || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hh = t => { const v = ((Math.round(t) % 1440) + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };
const cleDe = (e, r) => (r === 'local' ? e.local || 'Local non précisé' : r === 'section' ? e.section || 'Sans section'
  : r === 'annee' ? [e.section, e.bloc].filter(Boolean).join(' ') || e.section || 'Sans année' : e.prof || 'Sans enseignant');

/** Range les blocs d'une ligne en sous-rangées qui ne se chevauchent pas. */
function empiler(l) {
  const rangs = [];
  for (const e of [...l].sort((a, b) => a.d - b.d)) {
    let r = rangs.findIndex(fin => fin <= e.d);
    if (r < 0) { r = rangs.length; rangs.push(0); }
    rangs[r] = e.f; e.rang = r;
  }
  return Math.max(1, rangs.length);
}

export default function EnDirect({ journee = [] }) {
  const [D, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [recu, setRecu] = useState(Date.now());
  const [tic, setTic] = useState(Date.now());
  const [ranger, setRanger] = useState(() => { try { return localStorage.getItem('lucie.direct.ranger') || 'local'; } catch { return 'local'; } });
  const [bulle, setBulle] = useState(null);
  useEffect(() => {
    const charger = () => fetch('/api/equipe/direct', { headers: authHeaders() })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); setD(j); setRecu(Date.now()); setErreur(null); })
      .catch(e => setErreur(e.message));
    charger();
    const t = setInterval(charger, 60000), u = setInterval(() => setTic(Date.now()), 15000);
    return () => { clearInterval(t); clearInterval(u); };
  }, []);
  const choisir = r => { setRanger(r); setBulle(null); try { localStorage.setItem('lucie.direct.ranger', r); } catch { /* */ } };

  // Maintenant = l'heure du serveur (Bruxelles) + le temps écoulé depuis la réponse.
  const now = D ? min(D.heure) + (tic - recu) / 60000 : null;
  const t0 = now - AVANT, t1 = now + APRES;
  const x = t => `${Math.max(0, Math.min(100, ((t - t0) / (t1 - t0)) * 100))}%`;

  const lignes = useMemo(() => {
    if (!D) return [];
    const g = new Map();
    for (const e of D.evenements) {
      const d = min(e.debut), f = min(e.fin);
      if (d == null || f == null || f <= t0 || d >= t1) continue;
      const k = cleDe(e, ranger);
      (g.get(k) || g.set(k, []).get(k)).push({ ...e, d, f });
    }
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true }))
      .map(([nom, l]) => ({ nom, l, n: empiler(l) }));
  }, [D, ranger, Math.floor(now || 0)]); // eslint-disable-line react-hooks/exhaustive-deps

  const equipe = useMemo(() => journee.map(p => {
    const l = (p.plages || []).map((h, i) => ({ id: `eq${p.id}-${i}`, nature: 'equipe', titre: p.nom, debut: h.debut, fin: h.fin, d: min(h.debut), f: min(h.fin),
      local: h.lieu || '', commentaire: h.pause_debut ? `pause ${h.pause_debut}–${h.pause_fin}` : '', telephone: p.telephone, etat: p.etat }))
      .filter(e => e.d != null && e.f > t0 && e.d < t1);
    return { nom: p.nom, l, n: empiler(l), etat: p.etat };
  }).filter(p => p.l.length), [journee, Math.floor(now || 0)]); // eslint-disable-line react-hooks/exhaustive-deps

  if (erreur) return <p className="text-second m-0" style={{ color: 'var(--c-refuse)' }}>{erreur}</p>;
  if (!D) return <p className="text-second text-slate-500 m-0">Lucie regarde ce qui se donne…</p>;

  const enCours = D.evenements.filter(e => !e.annule && min(e.debut) <= now && now < min(e.fin)).length;
  const H = 26;
  const Bloc = ({ e, top }) => {
    const etat = e.f <= now ? 'fini' : e.d <= now ? 'direct' : 'avenir';
    const coul = COULEUR[e.nature] || COULEUR.cours;
    const style = { left: x(e.d), width: `calc(${x(e.f)} - ${x(e.d)})`, top: top + 3, height: H - 6 };
    if (etat === 'direct' && !e.annule) Object.assign(style, { background: coul, color: 'white', fontWeight: 600 });
    else if (etat === 'fini') Object.assign(style, { background: `color-mix(in srgb, ${coul} 14%, var(--blanc))`, color: 'rgb(var(--gris-500))' });
    else Object.assign(style, { border: `1.5px dashed color-mix(in srgb, ${coul} 70%, transparent)`, background: 'var(--blanc)', color: 'var(--c-texte, #16263D)' });
    return (
      <button type="button" className="absolute rounded-[6px] px-1.5 text-mention text-left whitespace-nowrap overflow-hidden flex items-center gap-1"
        style={{ ...style, textDecoration: e.annule ? 'line-through' : undefined }} title={`${e.debut}–${e.fin} · ${e.titre}`}
        onClick={ev => { ev.stopPropagation(); setBulle(b => (b?.id === e.id ? null : { ...e, etat, gauche: Math.min(70, Math.max(0, parseFloat(x(e.d)))) })); }}>
        {etat === 'direct' && !e.annule && <span className="inline-block w-1.5 h-1.5 rounded-full bg-white flex-none animate-pulse" />}
        <span className="truncate">{e.nature === 'equipe' ? `${e.debut}–${e.fin}` : `${e.titre}${ranger !== 'prof' && e.prof ? ` · ${e.prof}` : ''}${ranger !== 'local' && e.local ? ` · ${e.local}` : ''}`}</span>
      </button>);
  };
  const Ligne = ({ nom, l, n, fort }) => (
    <div className="grid border-t border-slate-200" style={{ gridTemplateColumns: '150px minmax(0,1fr)' }}>
      <div className={`text-second pr-2 py-1 truncate ${fort ? 'font-semibold' : 'text-slate-600'}`} title={nom}>{nom}</div>
      <div className="relative" style={{ height: n * H }}>{l.map(e => <Bloc key={e.id} e={e} top={e.rang * H} />)}</div>
    </div>);
  const graduations = [-120, -60, 0, 60, 120].map(k => now + k);

  return (
    <div className="space-y-3" onClick={() => setBulle(null)}>
      <div className="flex flex-nowrap items-center gap-3 overflow-x-auto">
        <span className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-0.5 text-mention font-bold text-white flex-none" style={{ background: 'var(--c-refuse)' }}>
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-white animate-pulse" />EN DIRECT · {hh(now)}</span>
        <span className="text-second text-slate-500 flex-none">Ranger par</span>
        <div className="segments flex-none">{RANGER.map(([k, l]) => (
          <button key={k} type="button" onClick={() => choisir(k)} className={ranger === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{l}</button>))}</div>
        <span className="text-mention text-slate-500 flex-none">{enCours} en cours · {hh(t0)} → {hh(t1)}, relu chaque minute</span>
      </div>
      {D.journee?.length > 0 && <div className="text-second text-slate-600">Aujourd’hui : {D.journee.join(' · ')}</div>}
      <div className="relative">
        <div className="grid text-mention text-slate-500" style={{ gridTemplateColumns: '150px minmax(0,1fr)' }}>
          <span />
          <div className="relative h-4">{graduations.map((t, i) => (
            <span key={i} className="absolute -translate-x-1/2 tabular-nums" style={{ left: x(t), color: i === 2 ? 'var(--c-refuse)' : undefined, fontWeight: i === 2 ? 700 : undefined }}>{hh(t)}</span>))}</div>
        </div>
        {lignes.length ? lignes.map(g => <Ligne key={g.nom} {...g} />)
          : <p className="text-second text-slate-500 m-0 py-3 border-t border-slate-200">Rien à l’horaire, en examen ou en réunion entre {hh(t0)} et {hh(t1)}.</p>}
        {equipe.length > 0 && <>
          <div className="intertitre !mt-3 !mb-0">L’équipe</div>
          {equipe.map(p => <Ligne key={p.nom} nom={p.nom} l={p.l} n={p.n} />)}
        </>}
        {/* Le trait du direct, sur toute la hauteur. */}
        <div className="absolute top-4 bottom-0 pointer-events-none" style={{ left: 'calc(150px + (100% - 150px) / 2)', width: 2, background: 'var(--c-refuse)' }} />
        {bulle && (
          <div className="absolute z-20 bg-white rounded-r-fenetre border-l-4 shadow-flottant p-3 text-second w-[300px]" onClick={ev => ev.stopPropagation()}
            style={{ borderLeftColor: COULEUR[bulle.nature], left: `calc(150px + (100% - 150px) * ${bulle.gauche / 100})`, top: 24 }}>
            <div className="flex items-start gap-2">
              <b className="flex-1 leading-tight">{bulle.titre}</b>
              <button type="button" className="text-slate-400 hover:text-slate-700" onClick={() => setBulle(null)} aria-label="Fermer"><IconX size={14} /></button>
            </div>
            <div className="text-mention uppercase tracking-wide text-slate-500 mt-0.5">{NATURE[bulle.nature]} · {bulle.etat === 'direct' ? 'en cours' : bulle.etat === 'fini' ? 'terminé' : 'à venir'}{bulle.annule ? ' · annulé' : ''}</div>
            <dl className="grid gap-x-3 gap-y-0.5 mt-2 m-0" style={{ gridTemplateColumns: 'auto 1fr' }}>
              <dt className="text-slate-500">Heures</dt><dd className="m-0 tabular-nums">{bulle.debut} – {bulle.fin}</dd>
              {bulle.prof && <><dt className="text-slate-500">{bulle.nature === 'deliberation' ? 'Présidence' : 'Enseignant'}</dt><dd className="m-0">{bulle.prof}</dd></>}
              <dt className="text-slate-500">Local</dt><dd className="m-0">{bulle.local || 'non précisé'}</dd>
              {(bulle.section || bulle.bloc) && <><dt className="text-slate-500">Section</dt><dd className="m-0">{[bulle.section, bulle.bloc].filter(Boolean).join(' · ')}</dd></>}
              {bulle.groupe && <><dt className="text-slate-500">Groupe</dt><dd className="m-0">{bulle.groupe}</dd></>}
              {bulle.commentaire && <><dt className="text-slate-500">Note</dt><dd className="m-0">{bulle.commentaire}</dd></>}
              {bulle.telephone && <><dt className="text-slate-500">Téléphone</dt><dd className="m-0"><a className="text-iip-blue underline" href={`tel:${bulle.telephone.replace(/[^\d+]/g, '')}`}>{bulle.telephone}</a></dd></>}
            </dl>
          </div>)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-mention text-slate-600">
        {['cours', 'examen', 'deliberation', 'reunion', 'moment'].map(k => (
          <span key={k}><span className="inline-block w-2.5 h-2.5 mr-1 align-middle rounded-[2px]" style={{ background: COULEUR[k] }} />{NATURE[k]}</span>))}
        <span>· en couleurs : en cours · pâli : terminé · pointillé : à venir</span>
      </div>
    </div>);
}
