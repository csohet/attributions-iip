// Lucie © 2026 Charles Sohet — tous droits réservés. Protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
//
// LES PLANS DU CAMPUS, VIVANTS (Charles, 13 décembre 2026 : « redessiner les plans au format Campus, interactif — un produit magnifique
// pour Vanessa, le Collège et le CA » ; modèle « Campus » retenu). Un bâtiment, un étage, le plan fidèle (murs, portes, fenêtres,
// escaliers) ; chaque local se colore par type ou par occupation au créneau choisi, lue dans la simulation (l'horaire réel) ;
// la fiche du local dit ses places, sa semaine et ses cours. Les étages pas encore redessinés le disent.
import { useEffect, useMemo, useState } from 'react';
import { PLANS, TYPES_LOCAL, COULEUR_TYPE, TYPE_FONCE, codeLocal } from '../lib/plansCampus';
import './campus.css';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];
const PLAGES = ['8 h – 10 h', '10 h 15 – 12 h 15', '13 h 15 – 15 h 15', '15 h 30 – 17 h 30', '17 h 45 – 21 h 30'];
const COUL_NIV = ['#6B7A90', '#EEA83B', '#4AA8DE', '#23406B', '#3C93CE', '#8E3A8F', '#6AA843', '#D2334A'];

function Porte({ l }) {
  const [c, p] = l[9] || []; if (!c) return null;
  const [x, y, w, h] = [l[4], l[5], l[6], l[7]]; const L = Math.min(30, (c === 'b' || c === 'h' ? w : h) * 0.4);
  let px, py, d, v;
  if (c === 'b') { px = x + w * p; py = y + h; v = [px, py, px + L, py]; d = `M${px} ${py} L${px} ${py - L} A${L} ${L} 0 0 1 ${px + L} ${py}`; }
  else if (c === 'h') { px = x + w * p - L / 2; py = y; v = [px, py, px + L, py]; d = `M${px} ${py} L${px} ${py + L} A${L} ${L} 0 0 0 ${px + L} ${py}`; }
  else if (c === 'd') { px = x + w; py = y + h * p - L / 2; v = [px, py, px, py + L]; d = `M${px} ${py} L${px - L} ${py} A${L} ${L} 0 0 0 ${px} ${py + L}`; }
  else { px = x; py = y + h * p - L / 2; v = [px, py, px, py + L]; d = `M${px} ${py} L${px + L} ${py} A${L} ${L} 0 0 1 ${px} ${py + L}`; }
  return <><line x1={v[0]} y1={v[1]} x2={v[2]} y2={v[3]} style={{ stroke: 'var(--cp-pale)', strokeWidth: 5 }} /><path d={d} style={{ stroke: '#5b6c86', strokeWidth: 1.4, fill: 'none' }} /></>;
}

function Escalier({ e }) {
  const [x, y, w, h] = e, n = 7;
  return <g><rect x={x} y={y} width={w} height={h} style={{ fill: '#fff', stroke: '#5b6c86', strokeWidth: 2 }} />
    {Array.from({ length: n - 1 }, (_, i) => <line key={i} x1={x} x2={x + w} y1={y + h * (i + 1) / n} y2={y + h * (i + 1) / n} style={{ stroke: '#5b6c86', strokeWidth: 1 }} />)}
    <path d={`M${x + w / 2} ${y + h - 6} V${y + 10}`} style={{ stroke: '#5b6c86', strokeWidth: 1.5, fill: 'none' }} markerEnd="url(#plan-fleche)" /></g>;
}

export default function PlansCampus({ D }) {
  const [bat, setBat] = useState('R');
  const [niv, setNiv] = useState(3);
  const [mode, setMode] = useState('vie');
  const [choisi, setChoisi] = useState(null);
  const W = useMemo(() => (D?.semaines || []).map(s => s.w), [D]);
  const [w, setW] = useState(null);
  const [j, setJ] = useState(0);
  const [b, setB] = useState(1);
  const [jeu, setJeu] = useState(false);
  useEffect(() => { if (w == null && W.length) setW(W[Math.min(4, W.length - 1)]); }, [W, w]);
  // Le défilé : créneau après créneau, jour après jour.
  useEffect(() => {
    if (!jeu) return undefined;
    const t = setInterval(() => setB(x => { if (x < 4) return x + 1; setJ(y => (y + 1) % 5); return 0; }), 900);
    return () => clearInterval(t);
  }, [jeu]);

  // Le local de l'horaire qui porte le code d'un local du plan.
  const parCode = useMemo(() => { const m = new Map(); (D?.salles || []).forEach((s, i) => { const c = codeLocal(s[0]); if (c && !m.has(c)) m.set(c, i); }); return m; }, [D]);
  const indexDe = code => parCode.get(codeLocal(code));
  const occupant = (i, ww, jj, bb) => (i == null ? null : (D?.slots?.[`${ww}-${jj}-${bb}`] || []).find(x => x[0] === i) || null);

  const plan = PLANS[bat], etage = plan?.etages?.[niv];
  const locaux = etage?.locaux || [];
  const choix = locaux.find(l => l[0] === choisi) || locaux.find(l => indexDe(l[0]) != null) || locaux[0];
  const maintenant = locaux.map(l => occupant(indexDe(l[0]), w, j, b));
  const presents = maintenant.reduce((t, o) => t + (o?.[3] || 0), 0);
  const salles = locaux.filter(l => indexDe(l[0]) != null || ['salle', 'aud', 'labo'].includes(l[3]));
  const libres = salles.filter(l => !occupant(indexDe(l[0]), w, j, b)).length;
  const lundi = D?.semaines?.find(s => s.w === w)?.lundi;

  const couleur = (l, o) => {
    if (mode === 'type') return COULEUR_TYPE[l[3]];
    if (indexDe(l[0]) == null && !['salle', 'aud', 'labo'].includes(l[3])) return COULEUR_TYPE[l[3]];
    return o ? 'var(--cp-rouge)' : 'var(--cp-vert)';
  };

  return (
    <div className="campus space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex gap-1.5" role="group" aria-label="Bâtiment">
          {Object.keys(PLANS).map(k => <button key={k} type="button" aria-pressed={bat === k} onClick={() => { setBat(k); const n = Object.keys(PLANS[k].etages)[0]; setNiv(Number(n ?? PLANS[k].niveaux[0])); setChoisi(null); }}
            className="w-11 h-11 font-black text-lg border" style={bat === k ? { background: 'var(--cp-marine)', color: '#fff', borderColor: 'var(--cp-marine)' } : { background: '#fff', borderColor: 'var(--cp-filet)' }}>{k}</button>)}
        </div>
        <div className="flex gap-1" role="group" aria-label="Niveau">
          {plan.niveaux.map(n => <button key={n} type="button" aria-pressed={niv === n} onClick={() => { setNiv(n); setChoisi(null); }} title={plan.etages[n] ? `Niveau ${n}` : `Niveau ${n} — à redessiner`}
            className="w-9 h-9 font-black text-white" style={{ background: COUL_NIV[n], opacity: plan.etages[n] ? 1 : 0.35, outline: niv === n ? '3px solid var(--cp-encre)' : undefined, outlineOffset: 2 }}>{n}</button>)}
        </div>
        <div className="segments ml-auto" role="group" aria-label="Couleurs">
          <button type="button" aria-pressed={mode === 'vie'} onClick={() => setMode('vie')}>Occupé / libre</button>
          <button type="button" aria-pressed={mode === 'type'} onClick={() => setMode('type')}>Par type</button>
        </div>
      </div>

      {!etage ? (
        <div className="carte p-10 text-center" style={{ color: 'var(--cp-gris)' }}>
          <div className="text-xl font-black" style={{ color: 'var(--cp-encre)' }}>{plan.nom} · niveau {niv}</div>
          Le plan de cet étage est reçu ; il sera redessiné comme R1 et R3.
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem] items-start">
          <div className="carte p-3">
            <div className="flex flex-wrap items-baseline gap-x-3 mb-1">
              <b className="text-lg">{plan.nom} · niveau {niv}</b>
              <span className="text-second" style={{ color: 'var(--cp-gris)' }}>{locaux.length} locaux · {salles.length} salles de cours</span>
            </div>
            <svg viewBox={etage.vue} className="w-full h-auto max-h-[70vh] block mx-auto" role="img" aria-label={`Plan du ${plan.nom}, niveau ${niv}`}>
              <defs><marker id="plan-fleche" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" style={{ fill: '#5b6c86' }} /></marker>
                <pattern id="plan-hach" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" style={{ stroke: '#5b6c86', strokeWidth: 1, opacity: 0.35 }} /></pattern></defs>
              {etage.terrasse && <g><rect x={etage.terrasse[0]} y={etage.terrasse[1]} width={etage.terrasse[2]} height={etage.terrasse[3]} style={{ fill: 'var(--cp-pale)', stroke: '#5b6c86', strokeWidth: 2 }} />
                <text x={etage.terrasse[0] + etage.terrasse[2] / 2} y={etage.terrasse[1] + 31} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 11, fontWeight: 800, letterSpacing: '.14em' }}>TERRASSE</text></g>}
              <rect x={etage.contour[0]} y={etage.contour[1]} width={etage.contour[2]} height={etage.contour[3]} style={{ fill: 'var(--cp-pale)' }} />
              {etage.coeur.map((c, i) => <g key={i}><rect x={c.x} y={c.y} width={c.l} height={c.h} style={{ fill: '#E6EBF2', stroke: '#5b6c86', strokeWidth: 3 }} />
                {c.t.map((t, k) => <text key={k} x={c.x + c.l / 2} y={c.y + c.h / 2 + (k - (c.t.length - 1) / 2) * 15} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 11, fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase' }}>{t.toUpperCase()}</text>)}</g>)}
              {(etage.escaliers || []).map((e, i) => <Escalier key={i} e={e} />)}
              {etage.ascenseur && <g><rect x={etage.ascenseur[0]} y={etage.ascenseur[1]} width={etage.ascenseur[2]} height={etage.ascenseur[3]} style={{ fill: '#fff', stroke: '#5b6c86', strokeWidth: 2 }} />
                <path d={`M${etage.ascenseur[0]} ${etage.ascenseur[1]} l${etage.ascenseur[2]} ${etage.ascenseur[3]} m0 ${-etage.ascenseur[3]} l${-etage.ascenseur[2]} ${etage.ascenseur[3]}`} style={{ stroke: '#5b6c86', strokeWidth: 1.5 }} /></g>}
              {etage.sanitaires && <g><rect x={etage.sanitaires[0]} y={etage.sanitaires[1]} width={etage.sanitaires[2]} height={etage.sanitaires[3]} style={{ fill: 'url(#plan-hach)', stroke: '#5b6c86', strokeWidth: 2 }} />
                <text x={etage.sanitaires[0] + etage.sanitaires[2] / 2} y={etage.sanitaires[1] + etage.sanitaires[3] + 20} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 11, fontWeight: 800, letterSpacing: '.14em' }}>SANITAIRES</text></g>}
              {locaux.map((l, k) => {
                const o = maintenant[k], fonce = mode === 'vie' ? (o || indexDe(l[0]) != null || ['salle', 'aud', 'labo'].includes(l[3])) : TYPE_FONCE[l[3]];
                const petit = l[6] < 80 || l[7] < 70, ici = choix?.[0] === l[0];
                const encre = fonce ? '#fff' : 'var(--cp-encre)';
                return (
                  <g key={l[0]} role="button" tabIndex={0} aria-label={`${l[0]} ${l[1]}`} className="cursor-pointer" onClick={() => setChoisi(l[0])}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setChoisi(l[0]); } }}>
                    <title>{`${l[0]} · ${l[1]}${o ? ` — ${D.noms[o[1]]} (${D.noms[o[2]]})` : ''}`}</title>
                    <rect x={l[4]} y={l[5]} width={l[6]} height={l[7]} style={{ fill: couleur(l, o), stroke: '#5b6c86', strokeWidth: 3, transition: 'fill .5s' }} />
                    {ici && <rect x={l[4] + 5} y={l[5] + 5} width={l[6] - 10} height={l[7] - 10} style={{ fill: 'none', stroke: 'var(--cp-orange)', strokeWidth: 6 }} />}
                    {petit
                      ? <text x={l[4] + l[6] / 2} y={l[5] + l[7] / 2 + 5} textAnchor="middle" style={{ fill: encre, fontSize: 12, fontWeight: 900 }}>{l[0].slice(4)}</text>
                      : <>
                        <text x={l[4] + 12} y={l[5] + 28} style={{ fill: encre, fontSize: 16, fontWeight: 900 }}>{l[0]}</text>
                        <text x={l[4] + 12} y={l[5] + 47} style={{ fill: encre, fontSize: 13, fontWeight: 600 }}>{l[1]}</text>
                        <text x={l[4] + 12} y={l[5] + 64} style={{ fill: encre, fontSize: 12, opacity: 0.8 }}>{l[2]} m²{l[8] ? ` · ${l[8]} places` : ''}</text>
                        {mode === 'vie' && o && l[7] > 110 && <text x={l[4] + 12} y={l[5] + 84} style={{ fill: encre, fontSize: 12, fontWeight: 700 }}>{String(D.noms[o[2]] || '').slice(0, Math.floor(l[6] / 8))}</text>}
                      </>}
                    <Porte l={l} />
                  </g>);
              })}
              <rect x={etage.contour[0]} y={etage.contour[1]} width={etage.contour[2]} height={etage.contour[3]} style={{ fill: 'none', stroke: 'var(--cp-encre)', strokeWidth: 9 }} />
              {[etage.contour[1], etage.contour[1] + etage.contour[3]].flatMap(y => Array.from({ length: Math.floor((etage.contour[2] - 40) / 58) }, (_, i) =>
                <line key={`h${y}-${i}`} x1={etage.contour[0] + 20 + i * 58} x2={etage.contour[0] + 58 + i * 58} y1={y} y2={y} style={{ stroke: 'var(--cp-ciel)', strokeWidth: 4 }} />))}
              {[etage.contour[0], etage.contour[0] + etage.contour[2]].flatMap(x => Array.from({ length: Math.floor((etage.contour[3] - 40) / 58) }, (_, i) =>
                <line key={`v${x}-${i}`} y1={etage.contour[1] + 20 + i * 58} y2={etage.contour[1] + 58 + i * 58} x1={x} x2={x} style={{ stroke: 'var(--cp-ciel)', strokeWidth: 4 }} />))}
            </svg>
            <div className="flex flex-wrap items-center gap-3 mt-3 px-3 py-2" style={{ background: 'var(--cp-pale)' }}>
              <button type="button" onClick={() => { setMode('vie'); setJeu(x => !x); }} aria-label={jeu ? 'Arrêter le défilé' : 'Faire défiler la semaine'}
                className="w-10 h-10 text-white font-black" style={{ background: 'var(--cp-marine)' }}>{jeu ? '❚❚' : '▶'}</button>
              {W.length > 1 && <select className="controle h-9" value={w ?? ''} onChange={e => setW(Number(e.target.value))} aria-label="Semaine">
                {D.semaines.map((s, i) => <option key={s.w} value={s.w}>Semaine {i + 1}{s.lundi ? ` · ${new Date(s.lundi).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short' })}` : ''}</option>)}</select>}
              <div className="segments" role="group" aria-label="Jour">{JOURS.map((x, i) => <button key={x} type="button" aria-pressed={j === i} onClick={() => setJ(i)}>{x.slice(0, 3)}</button>)}</div>
              <div className="segments" role="group" aria-label="Créneau">{PLAGES.map((x, i) => <button key={x} type="button" aria-pressed={b === i} onClick={() => setB(i)}>{x.split(' – ')[0]}</button>)}</div>
              <span className="text-second ml-auto" style={{ color: 'var(--cp-gris)' }}><b className="text-base" style={{ color: 'var(--cp-encre)' }}>{presents}</b> étudiants à l’étage · {libres}/{salles.length} salles libres</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-mention" style={{ color: 'var(--cp-gris)' }}>
              {mode === 'type'
                ? Object.keys(TYPES_LOCAL).filter(t => locaux.some(l => l[3] === t)).map(t => <span key={t} className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: COULEUR_TYPE[t] }} />{TYPES_LOCAL[t]}</span>)
                : <><span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: 'var(--cp-vert)' }} />libre</span>
                  <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: 'var(--cp-rouge)' }} />occupé</span>
                  <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: COULEUR_TYPE.bur }} />pas une salle de cours</span>
                  <span>{JOURS[j]}{lundi ? ` (semaine du ${new Date(lundi).toLocaleDateString('fr-BE')})` : ''}, {PLAGES[b]}</span></>}
            </div>
          </div>
          {choix && <FicheLocal l={choix} i={indexDe(choix[0])} D={D} w={w} j={j} b={b} occupant={occupant} niv={niv} plan={plan} />}
        </div>)}
    </div>);
}

function FicheLocal({ l, i, D, w, j, b, occupant, niv, plan }) {
  const places = (i != null ? D.salles[i][1] : null) ?? (l[8] || null);
  const grille = JOURS.map((_, jj) => PLAGES.map((__, bb) => occupant(i, w, jj, bb)));
  const pris = grille.flat().filter(Boolean).length;
  const cours = new Map(); grille.forEach((r, jj) => r.forEach((o, bb) => { if (o) { const k = `${D.noms[o[1]]}|${D.noms[o[2]]}`; if (!cours.has(k)) cours.set(k, { nom: D.noms[o[1]], form: D.noms[o[2]], eff: o[3], quand: `${JOURS[jj].toLowerCase()} ${PLAGES[bb].split(' – ')[0]}` }); } }));
  const ici = occupant(i, w, j, b);
  return (
    <aside className="carte p-4 space-y-3 xl:sticky xl:top-3">
      <div><div className="text-2xl font-black">{l[0]}</div><div style={{ color: 'var(--cp-gris)' }}>{l[1]} · {plan.nom}, niveau {niv}</div></div>
      <div className="grid grid-cols-3 gap-2">
        {[[l[2], 'm²'], [places ?? '—', 'places'], [i != null ? `${Math.round(100 * pris / 25)} %` : '—', 'occupé cette semaine']].map(([v, t]) =>
          <div key={t} className="pt-1" style={{ borderTop: '3px solid var(--cp-marine)' }}><b className="block text-2xl leading-tight">{v}</b><span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{t}</span></div>)}
      </div>
      {i == null
        ? <p className="text-second" style={{ color: 'var(--cp-gris)' }}>{['salle', 'aud', 'labo'].includes(l[3]) ? 'Ce local n’est pas réservé dans l’horaire de la période.' : 'Pas une salle de cours : il n’entre pas dans la répartition.'}</p>
        : <>
          <p className="font-bold">{ici ? <><span style={{ color: 'var(--cp-rouge)' }}>● Occupé</span> — {D.noms[ici[1]]}{ici[3] ? ` · ${ici[3]} étudiants` : ''}</> : <><span style={{ color: 'var(--cp-vert)' }}>● Libre</span> à ce créneau</>}</p>
          <div className="grid gap-[3px] text-mention items-center" style={{ gridTemplateColumns: '3.2rem repeat(5, 1fr)', color: 'var(--cp-gris)' }}>
            <span />{JOURS.map(x => <span key={x} className="text-center">{x.slice(0, 2)}</span>)}
            {PLAGES.map((p, bb) => [<span key={p}>{p.split(' – ')[0]}</span>, ...JOURS.map((_, jj) => { const o = grille[jj][bb];
              return <span key={jj} title={o ? `${D.noms[o[1]]} — ${D.noms[o[2]]}` : 'libre'} className="h-4"
                style={{ background: o ? 'var(--cp-marine)' : 'var(--cp-pale)', outline: jj === j && bb === b ? '2px solid var(--cp-orange)' : undefined, outlineOffset: 1 }} />; })])}
          </div>
          {cours.size > 0 && <ul className="text-second divide-y" style={{ borderColor: 'var(--cp-filet)' }}>
            {[...cours.values()].slice(0, 6).map(c => <li key={c.nom + c.form} className="py-1.5"><b>{c.nom}</b><span className="block text-mention" style={{ color: 'var(--cp-gris)' }}>{c.form} · {c.quand}{c.eff ? ` · ${c.eff} étudiants` : ''}</span></li>)}
          </ul>}
        </>}
    </aside>);
}
