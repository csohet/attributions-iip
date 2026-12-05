// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { Fragment } from 'react';
import { IconChevronRight, IconCheck, IconX } from '@tabler/icons-react';
import { reglagesGraphique } from '../lib/design.js';

/**
 * LES GRAPHIQUES DE LA MAISON (3.1.261, Charles, 10 octobre 2026 : « il manque les
 * diagrammes ronds… vérifie »). Chaque forme de donnée a UN composant, réglable :
 * l'anneau (les parts d'un tout), les barres horizontales (des grandeurs à
 * comparer), la répartition empilée (un tout coupé en états), la jauge (une part
 * d'un objectif). Couleurs : séries et part vide (Thèmes et couleurs, --g-*) ;
 * formes : épaisseur de l'anneau, hauteur des barres et des jauges (Formes et
 * composants, --d-*). Un écran qui dessine une donnée à la main est à ramener ici.
 */
const pc = (v, t) => (t ? `${Math.round((v / t) * 100)} %` : '—');
export const SERIES = ['var(--g-1)', 'var(--g-2)', 'var(--g-3)', 'var(--g-4)', 'var(--g-5)', 'var(--g-6)'];
/* AU-DELÀ DE SIX SÉRIES, PAS DEUX FOIS LA MÊME COULEUR (Charles, 16 octobre 2026 : « attention, couleurs
   identiques » — TIM et Soins plaies, Orthoptie et ATNUP). Les six teintes du réglage, puis les mêmes
   assombries, puis éclaircies : dix-huit séries distinctes, toujours tirées de la palette. */
export function couleurSerie(i) {
  const base = SERIES[i % SERIES.length];
  const tour = Math.floor(i / SERIES.length) % 3;
  return tour === 0 ? base : tour === 1 ? `color-mix(in srgb, ${base} 58%, #0B1B2E)` : `color-mix(in srgb, ${base} 50%, #FFFFFF)`;
}

/** L'anneau : les parts d'un tout, la légende avec les pourcentages. */
export function Anneau({ parts, total, centre, taille = 144, legende = true }) {
  const t = total ?? parts.reduce((a, p) => a + p.valeur, 0);
  const ep = (reglagesGraphique().anneau || 40) / 100;
  const R = 56, r = Math.max(4, R * (1 - ep)), C = 70;
  let angle = -Math.PI / 2;
  const arc = p => {
    const a0 = angle, a1 = angle + (t ? (p.valeur / t) * Math.PI * 2 : 0); angle = a1;
    const grand = a1 - a0 > Math.PI ? 1 : 0;
    const pt = (rad, a) => `${C + rad * Math.cos(a)} ${C + rad * Math.sin(a)}`;
    if (a1 - a0 >= Math.PI * 2 - 1e-6) return `M ${pt(R, a0)} A ${R} ${R} 0 1 1 ${pt(R, a0 + Math.PI)} A ${R} ${R} 0 1 1 ${pt(R, a0)} M ${pt(r, a0)} A ${r} ${r} 0 1 0 ${pt(r, a0 + Math.PI)} A ${r} ${r} 0 1 0 ${pt(r, a0)} Z`;
    return `M ${pt(R, a0)} A ${R} ${R} 0 ${grand} 1 ${pt(R, a1)} L ${pt(r, a1)} A ${r} ${r} 0 ${grand} 0 ${pt(r, a0)} Z`;
  };
  const vis = parts.filter(p => p.valeur > 0).map((p, i) => ({ ...p, couleur: p.couleur || couleurSerie(i) }));
  return (
    <div className="flex items-center gap-5 flex-wrap">
      <svg viewBox="0 0 140 140" style={{ width: taille, height: taille }} className="flex-none" role="img" aria-label={vis.map(p => `${p.nom} ${pc(p.valeur, t)}`).join(', ')}>
        {!vis.length && <circle cx={C} cy={C} r={(R + r) / 2} style={{ fill: 'none', stroke: 'var(--g-vide)', strokeWidth: R - r }} />}
        {vis.map(p => <path key={p.nom} d={arc(p)} style={{ fill: p.couleur }} fillRule="evenodd" />)}
        {centre != null && <text x={C} y={C + 5} textAnchor="middle" fontSize="15" fontWeight="700" style={{ fill: 'var(--c-texte, #16406A)' }}>{centre}</text>}
      </svg>
      {legende && <ul className="m-0 p-0 list-none space-y-1 text-second min-w-0">
        {vis.map(p => (
          <li key={p.nom} className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-pastille flex-none" style={{ background: p.couleur }} />
            <span className="truncate">{p.nom}</span>
            <b className="tabular-nums ml-auto pl-2">{pc(p.valeur, t)}</b>
          </li>))}
      </ul>}
    </div>);
}

/** Des barres horizontales, à l'échelle de la plus grande. */
export function Barres({ lignes, couleur = 'var(--g-1)', format = v => v }) {
  const max = Math.max(1, ...lignes.map(l => l.valeur));
  return (
    <div className="space-y-1.5">
      {lignes.map(l => (
        <div key={l.nom} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-second">
          <span className="truncate">{l.nom}</span>
          <div className="barre-piste"><div className="barre-remplie" style={{ width: `${(l.valeur / max) * 100}%`, background: l.couleur || couleur }} /></div>
          <span className="tabular-nums text-right w-24">{format(l.valeur)}</span>
        </div>))}
    </div>);
}

/** Un tout coupé en parts (états, séries), sur une ligne. */
export function Repartition({ parts, className = 'w-28', title }) {
  const t = parts.reduce((a, p) => a + (p.valeur || 0), 0) || 1;
  return (
    <div className={`jauge ${className}`} title={title || parts.map(p => `${p.valeur} ${p.nom}`).join(' · ')}>
      {parts.map((p, i) => (p.valeur ? <div key={p.nom} style={{ width: `${(p.valeur / t) * 100}%`, background: p.couleur || couleurSerie(i) }} /> : null))}
    </div>);
}

/** Une part d'un objectif : 0 à 100 %, la couleur de l'état ou de la série. */
export function Jauge({ valeur = 0, max = 100, etat = null, couleur, className = 'w-full', title }) {
  const p = Math.max(0, Math.min(100, max ? (valeur / max) * 100 : 0));
  const c = couleur || (etat ? `var(--c-${{ reussi: 'reussi', surveiller: 'attente', corriger: 'refuse', faveur: 'faveur', disponible: 'disponible' }[etat] || 'principal'})` : 'var(--g-1)');
  return <div className={`jauge ${className}`} title={title ?? `${Math.round(p)} %`}><div style={{ width: `${p}%`, background: c }} /></div>;
}

/* LE TABLEAU À VOLETS (Charles : « les tableaux, et les tableaux à volets »). Dix-huit
   écrans dépliaient leurs lignes chacun à sa façon. Une ligne qui s'ouvre : le
   chevron dans la première cellule, le détail dessous sur toute la largeur, dans
   le fond des volets (réglable). */
export function TrVolet({ cellules, ouvert, onBascule, detail, colonnes }) {
  return (<>
    <tr className={`ligne-maison ligne-volet ${ouvert ? 'ligne-volet-ouverte' : ''}`} onClick={onBascule}>
      {cellules.map((c, i) => (
        <td key={i} className={`cellule px-3 ${i === 0 ? 'whitespace-nowrap' : ''}`}>
          {i === 0 && <IconChevronRight size={14} className="chevron-volet inline mr-1.5 align-[-2px]" />}{c}
        </td>))}
    </tr>
    {ouvert && <tr className="ligne-detail"><td colSpan={colonnes || cellules.length} className="cellule-detail">{detail}</td></tr>}
  </>);
}

/* LA PASTILLE D'ÉTAPE (3.1.264) : la pièce commune de toutes les frises d'étapes —
   procédures, atelier de l'UE, circuit de valorisation. Faite : vert et coche ;
   courante : principal ; à venir : blanche à bord gris ; refus : brique et croix.
   Taille réglable (Formes et composants), couleurs des états. */
export function PastilleEtape({ n, etat = 'avenir', choisie = false, title }) {
  return (
    <span className={`pastille-etape ${choisie ? 'pastille-etape-choisie' : ''}`} data-etat={etat} title={title}>
      {etat === 'fait' ? <IconCheck size={15} stroke={3} /> : etat === 'refus' ? <IconX size={15} stroke={3} /> : n}
    </span>);
}
/** Le trait qui relie deux étapes : plein quand l'étape d'avant est faite. */
export function LienEtape({ fait, className = '' }) {
  return <span aria-hidden="true" className={`lien-etape ${fait ? 'lien-etape-fait' : ''} ${className}`} />;
}

/** LA FRISE D'ÉTAPES, PRÊTE À POSER (14 octobre 2026) : `etapes` = [{ libelle, etat, detail }],
 *  etat ∈ fait | courant | avenir | refus. Le libellé sous la pastille, le détail au survol (ou
 *  dessous, hors mode compact). Le dessin est celui du catalogue des éléments. */
export function FriseEtapes({ etapes = [], compacte = false, choisie = null, onChoisir = null, suivant = true }) {
  /* LE PETIT TRAIN DE WAGONS (3.5.991, Charles, 4 décembre 2026 : « j'adorais tes propositions » — proposition A des barres) :
     dès qu'une suite d'étapes se parcourt (onChoisir), elle se dessine en wagons attelés — fait en vert, l'étape en cours en
     marine, chaque wagon cliquable —, sur la ligne de la barre. La frise à pastilles reste pour un simple constat. */
  if (onChoisir) return <TrainEtapes etapes={etapes} choisie={choisie} onChoisir={onChoisir} suivant={suivant} />;
  /* CLIQUABLE (3.5.810, Charles : « quand il y a des étapes, la ligne du temps avec les boules vertes ») : avec `onChoisir`, chaque
     étape s'ouvre d'un clic ; `choisie` (sa clé) porte la pastille entourée. */
  return (
    <ol className="flex items-start m-0 p-0 list-none w-full">
      {etapes.map((e, i) => {
        const k = e.cle || e.libelle, actif = choisie != null && choisie === k;
        const corps = <>
          <PastilleEtape n={i + 1} etat={e.etat} choisie={actif} />
          <span className={`mt-1 ${compacte ? 'text-mention' : 'text-second font-semibold'} ${actif ? 'text-iip-blue' : ''}`}>{e.libelle}</span>
          {!compacte && e.detail && <span className="text-mention text-slate-500 leading-tight">{e.detail}</span>}
        </>;
        return (
          <li key={k} className="flex-1 min-w-0 relative" title={e.detail || undefined}>
            {i > 0 && <LienEtape fait={etapes[i - 1].etat === 'fait'} className="absolute top-[13px] right-1/2 w-full" />}
            {onChoisir
              ? <button type="button" onClick={() => onChoisir(k)} aria-current={actif ? 'step' : undefined}
                  className="relative z-10 w-full flex flex-col items-center text-center px-1 bg-transparent cursor-pointer hover:[&>span]:text-iip-blue">{corps}</button>
              : <div className="relative z-10 flex flex-col items-center text-center px-1">{corps}</div>}
          </li>);
      })}
    </ol>);
}

/** Le petit train : etapes = [{ cle?, libelle, etat (fait|courant|avenir|refus), detail? }], choisie = clé, onChoisir(clé). */
export function TrainEtapes({ etapes = [], choisie = null, onChoisir = null, className = '', suivant = true }) {
  /* « ÉTAPE SUIVANTE » EN HAUT, AU BOUT DU TRAIN (3.6.009, Charles : « règle générale, les menus sont en haut… les boutons d'étape
     aussi ; si la liste est longue, on ne le voit pas »). Écrit une fois ici : aucun écran ne pose plus ce bouton au bas de sa page. */
  const cleDe = e => e.cle || e.libelle;
  const iCourant = etapes.findIndex(e => (choisie != null ? choisie === cleDe(e) : e.etat === 'courant'));
  const prochaine = onChoisir && suivant && iCourant >= 0 ? etapes.slice(iCourant + 1).find(e => !e.desactive) : null;
  return (
    <span className="inline-flex items-center gap-3 flex-nowrap max-w-full">
    <span className={`train-etapes ${className}`} role="list">
      {etapes.map((e, i) => {
        const k = e.cle || e.libelle;
        const on = choisie != null ? choisie === k : e.etat === 'courant';
        const fait = e.etat === 'fait' && !on;
        return (
          <Fragment key={k}>
            {i > 0 && <span className="attelage" aria-hidden />}
            <button type="button" role="listitem" title={e.detail || undefined} aria-current={on ? 'step' : undefined}
              disabled={!!e.desactive}
              className={`wagon ${on ? 'wagon-on' : ''} ${fait ? 'wagon-fait' : ''} ${e.etat === 'refus' ? 'wagon-refus' : ''} ${e.desactive ? 'opacity-50 cursor-not-allowed' : ''}`}
              onClick={() => onChoisir?.(k)}>
              <i>{fait ? '✓' : (e.numero ?? i + 1)}</i>{e.libelle}
              {e.compte != null && e.compte !== '' && <span className="wagon-compte" data-etat={e.etatCompte || 'neutre'}>{e.compte}</span>}
            </button>
          </Fragment>);
      })}
    </span>
    {prochaine && <button type="button" className="bouton bouton-compact whitespace-nowrap flex-none" title={`Étape suivante : ${prochaine.libelle}`}
      onClick={() => onChoisir(cleDe(prochaine))}>Étape suivante →</button>}
    </span>);
}
