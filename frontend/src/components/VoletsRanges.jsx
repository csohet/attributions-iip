// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * UNE LISTE RANGÉE EN VOLETS (Charles, 18/12/2026 : « des volets à déplier quand il y a des listes ; des tris par section, année, prof… »).
 * `rangements` = [[libellé, élément → groupe (ou liste de groupes)]] ; un élément peut paraître dans plusieurs groupes (un enseignant
 * de deux sections). Le premier volet est ouvert ; l'état de chaque volet se garde le temps de l'écran.
 */
import { useMemo, useState } from 'react';
import { IconChevronRight } from '@tabler/icons-react';

export default function VoletsRanges({ elements = [], rangements = [], ligne, cle = x => x.id, vide = 'Rien à montrer.', hauteur = '28rem', droite = null }) {
  const [par, setPar] = useState(0);
  const [ouverts, setOuverts] = useState({});
  const groupes = useMemo(() => {
    const fn = rangements[par]?.[1] || (() => 'Tous');
    const g = new Map();
    for (const x of elements) for (const k of [].concat(fn(x) || '—')) { if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
    return [...g.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'fr', { numeric: true }));
  }, [elements, rangements, par]);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        {rangements.length > 1 && <>
          <span className="text-mention shrink-0" style={{ color: 'var(--cp-gris, #64748B)' }}>Ranger par</span>
          <div className="segments shrink-0">{rangements.map(([t], i) => <button key={t} type="button" aria-pressed={par === i}
            className={par === i ? 'bg-iip-blue text-white px-3' : 'px-3'} onClick={() => setPar(i)}>{t}</button>)}</div>
        </>}
        <span className="flex-1" />{droite}
      </div>
      {!groupes.length && <p className="text-second" style={{ color: 'var(--cp-gris, #64748B)' }}>{vide}</p>}
      <div className="space-y-1.5 overflow-auto pr-1" style={{ maxHeight: hauteur }}>
        {groupes.map(([g, l], i) => {
          const ouvert = ouverts[`${par}|${g}`] ?? i === 0;
          return (
            <div key={g} className="border bg-white" style={{ borderColor: 'var(--cp-filet, #DCE2EA)' }}>
              <button type="button" className="w-full flex items-center gap-2 px-3 py-2 text-left font-semibold text-second" aria-expanded={ouvert}
                onClick={() => setOuverts(o => ({ ...o, [`${par}|${g}`]: !ouvert }))}>
                <IconChevronRight size={14} style={{ transform: ouvert ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
                <span className="flex-1 min-w-0 truncate">{g}</span><span className="text-mention font-normal" style={{ color: 'var(--cp-gris, #64748B)' }}>{l.length}</span>
              </button>
              {ouvert && <div className="px-3 pb-2 space-y-1">{l.map(x => <div key={cle(x)}>{ligne(x)}</div>)}</div>}
            </div>);
        })}
      </div>
    </div>);
}
