// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE TUTORIEL EN BULLES (Charles, 18/12/2026 : « un vrai éditeur avec tutoriel ; les étapes sont expliquées ; on accompagne »).
 * Une suite de bulles ancrées chacune sur un élément de l'écran (sélecteur CSS), pas à pas. Elle s'ouvre seule à la première visite
 * d'une étape (mémoire de l'appareil, par clé), et se relance par `relancer` (un compteur). Une bulle dont l'élément manque s'affiche
 * au centre haut de l'écran. Échap, « Passer » ou un clic sur le voile la referment.
 */
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const vu = cle => { try { return localStorage.getItem(`lucie.tuto.${cle}`) === '1'; } catch { return true; } };
const marquer = cle => { try { localStorage.setItem(`lucie.tuto.${cle}`, '1'); } catch { /* sans stockage */ } };

export default function TutorielEtape({ cle, bulles = [], relancer = 0 }) {
  const [i, setI] = useState(-1);
  const [pos, setPos] = useState(null);
  useEffect(() => { if (bulles.length && !vu(cle)) { const t = setTimeout(() => setI(0), 600); return () => clearTimeout(t); } setI(-1); }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (relancer) setI(0); }, [relancer]);
  const fermer = () => { marquer(cle); setI(-1); };
  useEffect(() => {
    if (i < 0) return undefined;
    const k = e => { if (e.key === 'Escape') fermer(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (i < 0 || !bulles[i]) { setPos(null); return undefined; }
    const el = document.querySelector(bulles[i].cible);
    const placer = () => {
      const r = el?.getBoundingClientRect();
      if (!r || !r.width) { setPos({ r: null, top: 90, left: Math.max(12, innerWidth / 2 - 180) }); return; }
      // Un élément haut et étroit (le rail) : la bulle se pose à sa droite.
      if (r.height > innerHeight * 0.5 && r.right + 380 < innerWidth) { setPos({ r, top: Math.max(12, Math.min(r.top + 120, innerHeight - 220)), left: r.right + 14 }); return; }
      const bas = r.bottom + 14 + 190 < innerHeight;
      setPos({ r, top: bas ? r.bottom + 12 : Math.max(12, r.top - 200), left: Math.min(Math.max(12, r.left), innerWidth - 372) });
    };
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const t = setTimeout(placer, 250); placer();
    addEventListener('resize', placer); addEventListener('scroll', placer, true);
    return () => { clearTimeout(t); removeEventListener('resize', placer); removeEventListener('scroll', placer, true); };
  }, [i, cle]); // eslint-disable-line react-hooks/exhaustive-deps
  if (i < 0 || !bulles[i] || !pos) return null;
  const b = bulles[i], dernier = i === bulles.length - 1;
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 80 }}>
      <div onClick={fermer} style={{ position: 'absolute', inset: 0, background: 'rgba(22,64,106,.28)' }} />
      {pos.r && <div aria-hidden style={{ position: 'fixed', left: pos.r.left - 5, top: pos.r.top - 5, width: pos.r.width + 10, height: pos.r.height + 10,
        borderRadius: 8, boxShadow: '0 0 0 4px var(--c-accent, #0A8FBF), 0 0 0 9999px rgba(22,64,106,.12)', pointerEvents: 'none' }} />}
      <div role="dialog" aria-label={b.titre} className="bg-white" style={{ position: 'fixed', top: pos.top, left: pos.left, width: 'min(360px, calc(100vw - 24px))',
        borderLeft: '4px solid var(--c-accent, #0A8FBF)', borderRadius: '0 14px 14px 0', padding: '14px 16px', boxShadow: '0 10px 30px rgba(0,0,0,.2)' }}>
        <div className="font-semibold" style={{ color: 'var(--c-principal, #16406A)' }}>{b.titre}</div>
        <p className="text-second mt-1 mb-3" style={{ color: 'var(--c-texte, #16406A)' }}>{b.texte}</p>
        <div className="flex items-center gap-2">
          <span className="text-mention flex-1" style={{ color: 'var(--cp-gris, #64748B)' }}>{i + 1} / {bulles.length}</span>
          {!dernier && <button type="button" className="bouton" onClick={fermer}>Passer</button>}
          <button type="button" className="bouton bouton-fort" onClick={() => (dernier ? fermer() : setI(i + 1))}>{dernier ? 'C’est parti' : 'Suivant'}</button>
        </div>
      </div>
    </div>, document.body);
}
