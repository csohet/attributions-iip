// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useState } from 'react';
import { IconDots, IconLogout, IconX } from '@tabler/icons-react';
import { PastilleEtat } from './ui.jsx';
/* LE RAIL DES ESPACES (3.5.173 → 3.5.184, Charles : « dans l'espace étudiant, tu n'as pas utilisé le même design que dans
   l'espace prof ; TOUT doit être semblable, sinon les gens se perdent »). Un seul bouton pour l'espace enseignant et l'espace
   étudiant, aux mesures du rail de Lucie : case carrée de 36 px, icône 19 trait 1,8, grise ; l'entrée ouverte en pastille pâle
   cernée d'un filet, icône à l'accent ; au survol, la bulle marine du nom. Sur téléphone, une bande d'onglets nommés. */
export function BoutonRail({ f, actif, onClick, etroit = false }) {   // data-visite = f.k : la visite guidée de l'espace pointe l'entrée
  /* LES MESURES DU RAIL DE LUCIE (3.5.178, Charles : « taille des icônes un peu grande, fais comme dans Lucie, tout ») : rail
     étroit = cases carrées de 36 px, icône 19 trait 1,8, grise ; l'entrée ouverte = pastille pâle cernée d'un filet, icône à
     l'accent ; survol = ombre légère. Déplié : la même icône, le libellé à côté. */
  const style = actif
    ? { background: 'var(--menu-survol)', color: 'var(--menu-texte)', boxShadow: 'inset 0 0 0 1px var(--menu-actif-bord)' }
    : { color: 'var(--menu-texte-doux)' };
  return (
    <button type="button" onClick={onClick} aria-current={actif ? 'page' : undefined} aria-label={f.l} data-visite={f.k}
      className={`group relative shrink-0 inline-flex items-center text-sm text-left transition-colors duration-150 ${actif ? 'font-semibold' : 'hover:shadow-pose'}
        ${etroit ? 'min-h-11 px-3 gap-2.5 rounded-carte md:min-h-0 md:w-9 md:h-9 md:mx-auto md:px-0 md:justify-center' : 'min-h-11 md:min-h-10 px-2.5 gap-3 rounded-carte'}`}
      style={style}>
      <f.I size={19} stroke={1.8} className="flex-shrink-0" style={{ color: actif ? 'var(--menu-accent)' : 'var(--menu-icone)' }} />
      <span className={etroit ? 'md:hidden' : ''}>{f.l}</span>
      {/* « BIENTÔT » (3.5.282) : une entrée annoncée mais pas encore ouverte porte une pastille orange — à côté du libellé, et en
          point sur l'icône quand le rail est étroit. */}
      {f.bientot && <PastilleEtat etat="surveiller" className={`text-mention ${etroit ? 'md:hidden' : ''}`}>bientôt</PastilleEtat>}
      {f.bientot && etroit && <span aria-hidden="true" className="hidden md:block absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white" style={{ background: 'var(--c-attente)' }} />}
      {etroit && <span role="tooltip" className="hidden md:group-hover:block md:group-focus-visible:block pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-2.5 z-50 px-2 py-0.5 rounded-champ shadow-flottant text-white font-medium text-second whitespace-nowrap"
        style={{ background: 'var(--c-principal)' }}>{f.l}{f.bientot ? ' — bientôt disponible' : ''}</span>}
    </button>);
}

/* LA BARRE DU BAS SUR TÉLÉPHONE (3.6.082, Charles, 5 décembre 2026 : « le mode iPhone est toujours peu optimal : écran coupé, peu
   de visibilité » ; tranché : « une barre en bas »). Sous 768 px, le rail des deux espaces devient une barre fixée en bas : cinq
   cases au plus, icône au-dessus d'un nom court, à portée du pouce ; une entrée qui a des faces (ou « Plus ») ouvre une feuille qui
   monte du bas. Une entrée : { k, l, I, actif, onClick } ou { k, l, I, actif, feuille: [{ k, l, I, actif, onClick } | { titre }] }.
   data-visite = k : la visite guidée pointe la case visible. */
export function BarreBasEspace({ entrees, plus = [], onQuitter, label = 'Menu' }) {
  const [feuille, setFeuille] = useState(null);   // { titre, items }
  const max = 5;
  const vues = entrees.length > max ? entrees.slice(0, max - 1) : entrees;
  const reste = [...(entrees.length > max ? entrees.slice(max - 1) : []), ...plus];
  const restePlat = reste.flatMap(e => (e.feuille ? [{ titre: e.l }, ...e.feuille] : [e]));
  const cases = reste.length || onQuitter
    ? [...vues, { k: 'plus', l: 'Plus', I: IconDots, actif: reste.some(e => e.actif), feuille: restePlat, quitter: true }]
    : vues;
  const choisir = it => { setFeuille(null); it.onClick?.(); };
  return (
    <>
      <nav aria-label={label} className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 flex"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)', boxShadow: '0 -4px 16px rgb(15 23 42 / 0.06)' }}>
        {cases.map(e => (
          <button key={e.k} type="button" data-visite={e.k} data-visite-contient={e.feuille ? e.feuille.filter(x => x.k).map(x => x.k).join(' ') : undefined} aria-current={e.actif ? 'page' : undefined}
            onClick={() => (e.feuille ? setFeuille({ titre: e.l, items: e.feuille, quitter: e.quitter }) : choisir(e))}
            className="relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 pt-2 pb-1.5 min-h-14"
            style={{ color: e.actif ? 'var(--menu-accent, var(--c-principal))' : 'var(--menu-texte-doux, rgb(var(--gris-500)))' }}>
            {e.actif && <span aria-hidden="true" className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-b-full" style={{ background: 'var(--c-principal)' }} />}
            <span className="relative">
              <e.I size={22} stroke={1.8} />
              {e.badge ? <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-semibold grid place-items-center" style={{ background: 'var(--c-refuse)' }}>{e.badge}</span> : null}
            </span>
            <span className={`text-[11px] leading-tight max-w-full truncate px-0.5 ${e.actif ? 'font-semibold' : ''}`}>{e.l}</span>
          </button>))}
      </nav>
      {feuille && (
        <div className="md:hidden fixed inset-0 z-50" role="dialog" aria-label={feuille.titre}>
          <button type="button" aria-label="Fermer" className="absolute inset-0 w-full h-full" style={{ background: 'rgb(15 23 42 / 0.35)' }} onClick={() => setFeuille(null)} />
          <div className="hors-plein-ecran absolute bottom-0 inset-x-0 bg-white rounded-t-fenetre max-h-[80vh] overflow-y-auto"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 8px)', boxShadow: '0 -8px 30px rgb(15 23 42 / 0.18)' }}>
            <div className="flex justify-center pt-2 pb-1"><span className="w-10 h-1 rounded-full bg-slate-300" /></div>
            <div className="px-5 pb-2 flex items-center">
              <span className="font-semibold text-iip-texte">{feuille.titre}</span>
              <button type="button" className="ml-auto p-2 -mr-2 text-slate-500" aria-label="Fermer" onClick={() => setFeuille(null)}><IconX size={20} /></button>
            </div>
            <div className="px-2">
              {feuille.items.map((it, i) => (it.titre
                ? <div key={`t${i}`} className="px-3 pt-3 pb-1 text-mention uppercase tracking-wide text-slate-500">{it.titre}</div>
                : (
                  <button key={it.k} type="button" onClick={() => choisir(it)} aria-current={it.actif ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 min-h-12 rounded-carte text-left ${it.actif ? 'font-semibold' : ''}`}
                    style={it.actif ? { background: 'var(--menu-survol, rgb(var(--gris-100)))' } : undefined}>
                    <it.I size={20} stroke={1.8} style={{ color: it.actif ? 'var(--c-principal)' : 'rgb(var(--gris-500))' }} />
                    <span className="flex-1 min-w-0 truncate">{it.l}</span>
                    {it.bientot && <PastilleEtat etat="surveiller" className="text-mention">bientôt</PastilleEtat>}
                  </button>)))}
              {feuille.quitter && onQuitter && (
                <button type="button" onClick={() => { setFeuille(null); onQuitter(); }}
                  className="w-full flex items-center gap-3 px-3 min-h-12 rounded-carte text-left text-iip-blue border-t border-slate-100 mt-2">
                  <IconLogout size={20} stroke={1.8} /> Se déconnecter
                </button>)}
            </div>
          </div>
        </div>)}
    </>);
}
