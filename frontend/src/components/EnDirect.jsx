// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/**
 * EN DIRECT. Onglet de « Qui est là ? » : un trait rouge à maintenant, l'échelle de −2 h à +2 h ; ce qui se donne en vraies couleurs,
 * ce qui est fini pâli, ce qui vient en pointillé ; les lignes se rangent au choix par local, section, année ou professeur ; l'équipe
 * (la frise de Qui est là) en dernières lignes. Un clic ouvre le détail en bulle. Données : GET /api/equipe/direct, relu chaque minute.
 */
import { useEffect, useMemo, useState } from 'react';
import { IconX } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';

const AVANT = 120, APRES = 120;
const COULEUR = { cours: 'var(--c-serie_1, #2F6FB0)', examen: 'var(--c-serie_2, #B45309)', deliberation: 'var(--c-serie_3, #16406A)',
  reunion: 'var(--c-serie_4, #3E7D5E)', moment: 'var(--c-serie_5, #05B7E6)', campus: 'rgb(var(--gris-500))', equipe: 'var(--c-reussi, #3E7D5E)', permanence: 'var(--c-iip_or, #F9B619)' };
const NATURE = { cours: 'cours', examen: 'examen', deliberation: 'délibération', reunion: 'réunion', moment: 'moment de l’école', campus: 'réservation hors IIP', equipe: 'équipe', permanence: 'permanence' };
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

/* QUI EST LÀ, PISTE B. `date` : le jour lu (aujourd'hui par défaut) ; un autre
   jour se lit en entier, sans trait du direct. `journee` et `permanences` viennent de /api/equipe/maintenant ; `onNom` ouvre l'horaire
   d'une personne (direction). */
export default function EnDirect({ journee = [], permanences = [], date = null, aujourdhui = null, onNom = null }) {
  const autreJour = !!(date && aujourdhui && date !== aujourdhui);
  const [fenetre, setFenetre] = useState(() => { try { return localStorage.getItem('lucie.direct.fenetre') || 'direct'; } catch { return 'direct'; } });
  const journeeEntiere = autreJour || fenetre === 'journee';
  const [D, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [recu, setRecu] = useState(Date.now());
  const [tic, setTic] = useState(Date.now());
  const [ranger, setRanger] = useState(() => { try { return localStorage.getItem('lucie.direct.ranger') || 'local'; } catch { return 'local'; } });
  const [bulle, setBulle] = useState(null);
  const [campus, setCampus] = useState(() => { try { return localStorage.getItem('lucie.direct.campus') === '1'; } catch { return false; } });
  const choisirCampus = v => { setCampus(v); setBulle(null); try { localStorage.setItem('lucie.direct.campus', v ? '1' : '0'); } catch { /* */ } };
  useEffect(() => {
    setD(null);
    const q = new URLSearchParams({ ...(date ? { date } : {}), ...(campus ? { campus: '1' } : {}) });
    const charger = () => fetch(`/api/equipe/direct?${q}`, { headers: authHeaders() })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); setD(j); setRecu(Date.now()); setErreur(null); })
      .catch(e => setErreur(e.message));
    charger();
    const t = setInterval(charger, 60000), u = setInterval(() => setTic(Date.now()), 15000);
    return () => { clearInterval(t); clearInterval(u); };
  }, [date, campus]);
  const choisir = r => { setRanger(r); setBulle(null); try { localStorage.setItem('lucie.direct.ranger', r); } catch { /* */ } };

  // Maintenant = l'heure du serveur (Bruxelles) + le temps écoulé depuis la réponse.
  const now = D ? min(D.heure) + (tic - recu) / 60000 : null;
  // La journée entière : de 7 h (ou plus tôt) à 21 h (ou plus tard), selon ce qu'elle porte.
  const bornes = useMemo(() => {
    const ts = [...(D?.evenements || []).flatMap(e => [min(e.debut), min(e.fin)]), ...journee.flatMap(p => (p.plages || []).flatMap(h => [min(h.debut), min(h.fin)])),
      ...permanences.flatMap(p => [min(p.debut), min(p.fin)])].filter(v => v != null);
    return [Math.min(7 * 60, ...ts), Math.max(21 * 60, ...ts)];
  }, [D, journee, permanences]);
  const t0 = journeeEntiere ? bornes[0] : now - AVANT, t1 = journeeEntiere ? bornes[1] : now + APRES;
  // Un autre jour n'a pas de maintenant : un jour passé est fini, un jour à venir attendu.
  const nowEtat = autreJour ? (date < aujourdhui ? 1e6 : -1e6) : now;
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

  // L'équipe : la pause est un trou entre deux blocs ; après « Je pars », la journée est finie.
  const equipe = useMemo(() => journee.map(p => {
    const morceaux = (p.plages || []).flatMap(h => (h.pause_debut && h.pause_fin ? [[h.debut, h.pause_debut, h], [h.pause_fin, h.fin, h]] : [[h.debut, h.fin, h]]));
    const l = morceaux.map(([a, b, h], i) => ({ id: `eq${p.id}-${i}`, nature: 'equipe', titre: p.nom, debut: a, fin: b, d: min(a), f: min(b), parti: p.etat === 'parti',
      local: h.lieu || '', commentaire: h.pause_debut ? `pause ${h.pause_debut}–${h.pause_fin}` : '', telephone: p.telephone, prof: p.role || '' }))
      .filter(e => e.d != null && e.f > t0 && e.d < t1);
    return { id: p.id, nom: p.nom, l, n: empiler(l), etat: p.etat };
  }).filter(p => p.l.length), [journee, t0, t1]);
  const perm = useMemo(() => {
    const l = permanences.map((p, i) => { const qui = p.absent && p.reprise_par ? p.reprise_par : p;
      return { id: `pm${i}`, nature: 'permanence', titre: `${qui.nom}${p.absent && p.reprise_par ? ` (reprend ${p.nom})` : ''}`, debut: p.debut, fin: p.fin, d: min(p.debut), f: min(p.fin),
        telephone: qui.telephone, commentaire: [p.note, (p.secours || []).length ? `secours : ${p.secours.map(x => x.nom + (x.absent ? ' (absent·e)' : '')).join(', ')}` : ''].filter(Boolean).join(' · ') }; })
      .filter(e => e.d != null && e.f > t0 && e.d < t1);
    return l.length ? { nom: 'Permanence', l, n: empiler(l) } : null;
  }, [permanences, t0, t1]);

  if (erreur) return <p className="text-second m-0" style={{ color: 'var(--c-refuse)' }}>{erreur}</p>;
  if (!D) return <p className="text-second text-slate-500 m-0">Lucie regarde ce qui se donne…</p>;

  const enCours = D.evenements.filter(e => !e.annule && min(e.debut) <= nowEtat && nowEtat < min(e.fin)).length;
  const H = 26;
  const Bloc = ({ e, top }) => {
    const etat = e.parti || e.f <= nowEtat ? 'fini' : e.d <= nowEtat ? 'direct' : 'avenir';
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
  const Ligne = ({ nom, l, n, fort, onNom: ouvrir }) => (
    <div className="grid border-t border-slate-200" style={{ gridTemplateColumns: '150px minmax(0,1fr)' }}>
      {ouvrir ? <button type="button" className="text-second pr-2 py-1 truncate text-left text-slate-700 hover:text-iip-blue hover:underline" title={`${nom} — son horaire`} onClick={ev => { ev.stopPropagation(); ouvrir(); }}>{nom}</button>
        : <div className={`text-second pr-2 py-1 truncate ${fort ? 'font-semibold' : 'text-slate-600'}`} title={nom}>{nom}</div>}
      <div className="relative" style={{ height: n * H }}>{l.map(e => <Bloc key={e.id} e={e} top={e.rang * H} />)}</div>
    </div>);
  const graduations = journeeEntiere
    ? Array.from({ length: Math.floor(t1 / 60) - Math.ceil(t0 / 60) + 1 }, (_, k) => (Math.ceil(t0 / 60) + k) * 60)
    : [-120, -60, 0, 60, 120].map(k => now + k);
  const voirNow = !autreJour && now >= t0 && now <= t1;
  const changerFenetre = f => { setFenetre(f); setBulle(null); try { localStorage.setItem('lucie.direct.fenetre', f); } catch { /* */ } };

  return (
    <div className="space-y-3" onClick={() => setBulle(null)}>
      <div className="flex flex-nowrap items-center gap-3 overflow-x-auto">
        {!autreJour && <span className="inline-flex items-center gap-1.5 text-mention font-bold flex-none tracking-wide" style={{ color: 'var(--c-refuse)' }}>
          <span className="inline-block w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--c-refuse)' }} />EN DIRECT <span className="tabular-nums font-semibold">{hh(now)}</span></span>}
        {!autreJour && <div className="segments flex-none">{[['direct', '−2 h / +2 h'], ['journee', 'Toute la journée']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => changerFenetre(k)} className={fenetre === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{l}</button>))}</div>}
        <div className="segments flex-none">{[[false, 'L’IIP'], [true, 'Tout le campus']].map(([k, l]) => (
          <button key={l} type="button" onClick={() => choisirCampus(k)} title={k ? 'Ajoute les autres réservations des locaux du campus (export d’Hyperplanning du simulateur des salles)' : 'Nos sections et la vie de l’école'}
            className={campus === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{l}</button>))}</div>
        <span className="text-second text-slate-500 flex-none">Les cours par</span>
        <div className="segments flex-none">{RANGER.map(([k, l]) => (
          <button key={k} type="button" onClick={() => choisir(k)} className={ranger === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>{l}</button>))}</div>
        <span className="text-mention text-slate-500 flex-none">{autreJour ? `${D.evenements.length} à l’horaire ce jour-là` : `${enCours} en cours · relu chaque minute`}</span>
      </div>
      {D.journee?.length > 0 && <div className="text-second text-slate-600">{autreJour ? 'Ce jour-là' : 'Aujourd’hui'} : {D.journee.join(' · ')}</div>}
      <div className="relative">
        <div className="grid text-mention text-slate-500" style={{ gridTemplateColumns: '150px minmax(0,1fr)' }}>
          <span />
          <div className="relative h-4">{graduations.map((t, i) => {
            const ici = !journeeEntiere && i === 2;
            return <span key={i} className="absolute -translate-x-1/2 tabular-nums" style={{ left: x(t), color: ici ? 'var(--c-refuse)' : undefined, fontWeight: ici ? 700 : undefined }}>{journeeEntiere ? `${Math.round(t / 60)}h` : hh(t)}</span>; })}</div>
        </div>
        {(equipe.length > 0 || perm) && <>
          <div className="intertitre !mt-1 !mb-0">L’équipe</div>
          {equipe.map(p => <Ligne key={p.id} nom={p.nom} l={p.l} n={p.n} onNom={onNom ? () => onNom(p.id) : null} />)}
          {perm && <Ligne {...perm} fort />}
        </>}
        <div className="intertitre !mt-3 !mb-0">Les cours, examens et réunions{campus ? ' — tout le campus' : ' de l’IIP'}</div>
        {campus && D.campus === false && <p className="text-mention text-slate-500 m-0">Le campus n’a pas d’horaire pour ce jour : l’export d’Hyperplanning déposé dans le simulateur des salles ne couvre pas cette semaine.</p>}
        {lignes.length ? lignes.map(g => <Ligne key={g.nom} {...g} />)
          : <p className="text-second text-slate-500 m-0 py-3 border-t border-slate-200">Rien à l’horaire, en examen ou en réunion entre {hh(t0)} et {hh(t1)}.</p>}
        {/* Le trait du direct, sur toute la hauteur. */}
        {voirNow && <div className="absolute top-4 bottom-0 pointer-events-none" style={{ left: `calc(150px + (100% - 150px) * ${(now - t0) / (t1 - t0)})`, width: 2, background: 'var(--c-refuse)' }} />}
        {bulle && (
          <div className="absolute z-20 bg-white rounded-r-fenetre border-l-4 shadow-flottant p-3 text-second w-[300px]" onClick={ev => ev.stopPropagation()}
            style={{ borderLeftColor: COULEUR[bulle.nature], left: `calc(150px + (100% - 150px) * ${bulle.gauche / 100})`, top: 24 }}>
            <div className="flex items-start gap-2">
              <b className="flex-1 leading-tight">{bulle.titre}</b>
              <button type="button" className="text-slate-400 hover:text-slate-700" onClick={() => setBulle(null)} aria-label="Fermer"><IconX size={14} /></button>
            </div>
            <div className="text-mention uppercase tracking-wide text-slate-500 mt-0.5">{NATURE[bulle.nature]} · {bulle.etat === 'direct' ? (bulle.nature === 'equipe' ? 'là maintenant' : 'en cours') : bulle.etat === 'fini' ? 'terminé' : 'à venir'}{bulle.annule ? ' · annulé' : ''}</div>
            <dl className="grid gap-x-3 gap-y-0.5 mt-2 m-0" style={{ gridTemplateColumns: 'auto 1fr' }}>
              <dt className="text-slate-500">Heures</dt><dd className="m-0 tabular-nums">{bulle.debut} – {bulle.fin}</dd>
              {bulle.prof && <><dt className="text-slate-500">{bulle.nature === 'deliberation' ? 'Présidence' : bulle.nature === 'equipe' ? 'Rôle' : 'Enseignant'}</dt><dd className="m-0">{bulle.prof}</dd></>}
              {(bulle.local || !['equipe', 'permanence'].includes(bulle.nature)) && <><dt className="text-slate-500">{['equipe', 'permanence'].includes(bulle.nature) ? 'Lieu' : 'Local'}</dt><dd className="m-0">{bulle.local || 'non précisé'}</dd></>}
              {(bulle.section || bulle.bloc) && <><dt className="text-slate-500">Section</dt><dd className="m-0">{[bulle.section, bulle.bloc].filter(Boolean).join(' · ')}</dd></>}
              {bulle.groupe && <><dt className="text-slate-500">Groupe</dt><dd className="m-0">{bulle.groupe}</dd></>}
              {bulle.commentaire && <><dt className="text-slate-500">Note</dt><dd className="m-0">{bulle.commentaire}</dd></>}
              {bulle.telephone && <><dt className="text-slate-500">Téléphone</dt><dd className="m-0"><a className="text-iip-blue underline" href={`tel:${bulle.telephone.replace(/[^\d+]/g, '')}`}>{bulle.telephone}</a></dd></>}
            </dl>
          </div>)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-mention text-slate-600">
        {['equipe', 'permanence', 'cours', 'examen', 'deliberation', 'reunion', 'moment'].map(k => (
          <span key={k}><span className="inline-block w-2.5 h-2.5 mr-1 align-middle rounded-[2px]" style={{ background: COULEUR[k] }} />{NATURE[k]}</span>))}
        <span>· en couleurs : en cours · pâli : terminé · pointillé : à venir</span>
      </div>
    </div>);
}
