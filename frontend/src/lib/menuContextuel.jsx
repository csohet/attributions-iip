// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/* LE CLIC DROIT, UN SEUL MENU POUR TOUT LUCIE. Un écran appelle `menuContextuel(evenement, actions)` dans son `onContextMenu` ;
   actions = [{ libelle, onClick, destructif?, desactive?, icone? }] (un `null` est un filet). Un seul hôte, monté dans main.jsx. */
let ouvrir = null;
export function menuContextuel(e, actions) {
  const liste = (actions || []).filter(a => a !== undefined && a !== false);
  if (!ouvrir || !liste.some(Boolean)) return;
  e.preventDefault(); e.stopPropagation();
  ouvrir({ x: e.clientX, y: e.clientY, actions: liste });
}

export function MenuContextuel() {
  const [m, setM] = useState(null);
  useEffect(() => { ouvrir = setM; return () => { ouvrir = null; }; }, []);
  useEffect(() => {
    if (!m) return undefined;
    const fermer = () => setM(null);
    const touche = e => { if (e.key === 'Escape') fermer(); };
    window.addEventListener('pointerdown', fermer); window.addEventListener('scroll', fermer, true);
    window.addEventListener('keydown', touche); window.addEventListener('blur', fermer);
    return () => { window.removeEventListener('pointerdown', fermer); window.removeEventListener('scroll', fermer, true);
      window.removeEventListener('keydown', touche); window.removeEventListener('blur', fermer); };
  }, [m]);
  if (!m) return null;
  const L = 240, H = m.actions.length * 34 + 12;
  const x = Math.min(m.x, window.innerWidth - L - 8), y = Math.min(m.y, window.innerHeight - H - 8);
  return createPortal(
    <div role="menu" className="fixed z-[1000] bg-white rounded-champ border py-1.5 shadow-flottant text-sm" style={{ left: x, top: y, minWidth: 200, maxWidth: L, borderColor: 'var(--c-filet)' }}
      onPointerDown={e => e.stopPropagation()} onContextMenu={e => e.preventDefault()}>
      {m.actions.map((a, i) => (a === null
        ? <div key={i} className="my-1 border-t" style={{ borderColor: 'var(--c-filet)' }} />
        : <button key={i} type="button" role="menuitem" disabled={a.desactive}
            className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-slate-50 disabled:opacity-40"
            style={a.destructif ? { color: 'var(--c-refuse)' } : undefined}
            onClick={() => { setM(null); a.onClick?.(); }}>{a.icone}{a.libelle}</button>))}
    </div>, document.body);
}
