// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE PLAN DES BÂTIMENTS P ET R (3.5.880, Charles, 1er décembre 2026 : « un carré est un local ; P1 = niveau 1, P3 = niveau 3 ; des
 * rectangles du plus petit au plus grand par niveau, puis pour tout le bâtiment » ; retenus : les trois projets et les carrés en tête).
 *
 *  - La coupe : un étage par ligne (niveau 1 en bas), un rectangle par local, largeur selon les places, du plus petit au plus grand.
 *  - La silhouette : un carré par local, surface selon les places, qui se remplit comme un verre (part des places occupées).
 *  - La semaine : le plan en petit pour chaque créneau du jour ; plus un local est foncé, plus il est réservé au fil des semaines.
 * Les couleurs sont celles de Lucie (`--c-*`) : la page publique les redéfinit aux couleurs du campus.
 */
import { useEffect, useState } from 'react';

const COUL = {
  libre: 'var(--c-reussi)', ok: 'var(--c-principal)', vide: 'var(--c-disponible)', etroit: 'var(--c-refuse)',
  sans: 'var(--c-attente)', inconnu: '#A7B2C1', hors: '#FFFFFF',
};
export const LEGENDE_PLAN = [['libre', 'libre'], ['ok', 'occupée, bien remplie'], ['vide', 'occupée, à moitié vide ou moins'],
  ['etroit', 'plus d’inscrits que de places'], ['sans', 'réservée sans cours'], ['inconnu', 'occupée, effectif inconnu'], ['hors', 'hors de l’export (Wybran)']];

export function etatLocal(o, c, p) {
  if (!o) return { k: 'libre' };
  if (o.sans) return { k: 'sans' };
  if (o.eff == null || c == null) return { k: 'inconnu' };
  const r = Math.round(o.eff * p) / c;
  return { k: r > 1.05 ? 'etroit' : r < 0.5 ? 'vide' : 'ok', r };
}
export const couleur = k => COUL[k];

/** Les bâtiments : P1…P7 et R1…R4 sont des niveaux, le Nile est au P2 ; le Wybran (Tc) a ses salles « Tc. 1xx » et l'auditoire
 *  de l'hôpital (3.5.883) ; le reste (labos A et B) est posé à part. */
export function batiments(D) {
  const b = { P: {}, R: {}, Tc: {}, autres: {} };
  D.salles.forEach(([s, c, , hors], i) => {
    // Le Nile n'a pas de code d'étage dans Hyperplanning : il est au niveau 2 du bâtiment P (Charles, 1er décembre 2026).
    const m = /^([PR])(\d)\s/.exec(s) || (/^Nile/.test(s) ? [null, 'P', '2'] : null)
      || (/^Tc\.?\s*(\d)/.exec(s) ? [null, 'Tc', /^Tc\.?\s*(\d)/.exec(s)[1]] : null) || (/Wybran/i.test(s) ? [null, 'Tc', '1'] : null);
    (b[m ? m[1] : 'autres'][m ? +m[2] : 0] ??= []).push({ s, c, i, hors: !!hors });
  });
  // Le Wybran a toujours sa place, même quand l'export ne le couvre pas et que Lucie n'en connaît aucune salle.
  if (!Object.keys(b.Tc).length) b.Tc[1] = [{ s: 'Wybran (Tc) — pas dans l’export', c: null, i: -1, hors: true }];
  Object.values(b).forEach(n => Object.values(n).forEach(l => l.sort((x, y) => (x.c ?? 0) - (y.c ?? 0) || x.s.localeCompare(y.s))));
  return b;
}
const NOM_BAT = { P: 'Bâtiment P', R: 'Bâtiment R', Tc: 'Wybran (Tc)', autres: 'Hors P, R et Tc' };
const court = s => /^Wybran/.test(s) ? 'Tc' : /^Nile/.test(s) ? 'Nile' : /Hôpital.*Wybran/i.test(s) ? 'Aud. Wybran' : /^Tc/.test(s) ? s.replace(/^Tc\.?\s*/, '').replace(/\s*\(.*\)$/, '') : s.replace(/^[PR]\d\s+/, '').replace(/\s+(Aud\.|Cl\.).*$/, '').replace(/\s*\(.*\)$/, '').replace(/^(\d+[a-z]?)\s+.*$/, '$1');
const bulle = (r, o, p) => `${r.s}${r.c ? ` · ${r.c} places` : ''}\n${r.hors ? 'pas dans l’export Hyperplanning : occupation inconnue' : o ? `${o.nom} (${o.form})${o.eff != null ? ` · ${Math.round(o.eff * p)} étudiants` : ''}` : 'libre'}`;
const HACHURE = 'repeating-linear-gradient(45deg, rgba(255,255,255,.28) 0 4px, transparent 4px 8px)';

/* TOUT DOIT ÊTRE VISIBLE (3.5.891, Charles : « tout doit être visible ; prévoir un espace pour le Wybran ») : le bâtiment P sur une
   ligne, R, le Wybran et le reste côte à côte dessous ; les tailles se réduisent à la largeur de l'écran (même échelle pour tous,
   mesurée), jamais de défilement de côté. */
const ETIQ = 40, ECART = 3, ENTRE = 28;
function Batiments({ bats, largeur, rendu }) {
  const [boite, setBoite] = useState(null);
  const [w, setW] = useState(1000);
  useEffect(() => {
    if (!boite) return;
    const ro = new ResizeObserver(e => setW(e[0].contentRect.width)); ro.observe(boite); return () => ro.disconnect();
  }, [boite]);
  const larg = niv => Math.max(0, ...Object.values(niv).map(l => ETIQ + l.reduce((t, r) => t + largeur(r) + ECART, 0)));
  const autres = Object.entries(bats).filter(([nb, niv]) => nb !== 'P' && Object.keys(niv).length);
  const k = Math.min(1, (w - 4) / Math.max(1, larg(bats.P)), (w - 4 - ENTRE * (autres.length - 1)) / Math.max(1, autres.reduce((t, [, niv]) => t + larg(niv), 0)));
  const bat = (nb, niv) => {
    const ns = Object.keys(niv).map(Number).sort((a, b) => b - a);
    return (
      <div key={nb} className="flex flex-col min-w-0">
        <div className="text-sm font-extrabold mb-1.5" style={{ color: 'var(--c-principal)' }}>{NOM_BAT[nb]}</div>
        {ns.map(n => (
          <div key={n} className="flex items-end pt-1.5" style={{ gap: ECART, borderBottom: '3px solid #D6DEE8' }}>
            <span className="flex-none text-[11px] font-bold text-slate-500 self-center" style={{ width: ETIQ - ECART }}>{nb === 'autres' ? '' : `${nb}${n}`}</span>
            {niv[n].map(r => rendu(r, k))}
          </div>))}
      </div>);
  };
  return (
    <div ref={setBoite} className="space-y-6">
      {Object.keys(bats.P).length > 0 && bat('P', bats.P)}
      <div className="flex items-end flex-wrap" style={{ gap: ENTRE }}>{autres.map(([nb, niv]) => bat(nb, niv))}</div>
    </div>
  );
}

/** Projet A : la coupe. */
const largeurCoupe = r => (r.c ? Math.max(26, r.c * 0.95) : 46);
export function Coupe({ D, place, p, choix, onClic }) {
  return <Batiments bats={batiments(D)} largeur={largeurCoupe} rendu={(r, k) => {
    const o = place.get(r.i), e = r.hors ? { k: 'hors' } : etatLocal(o, r.c, p), w = largeurCoupe(r) * k;
    return (
      <div key={r.i} role="button" tabIndex={0} title={bulle(r, o, p)} onClick={() => r.i >= 0 && onClic?.(r.i)}
        onKeyDown={ev => { if ((ev.key === 'Enter' || ev.key === ' ') && r.i >= 0) { ev.preventDefault(); onClic?.(r.i); } }}
        className={`h-10 rounded-[5px] flex flex-col items-center justify-center text-[10px] leading-tight font-bold overflow-hidden flex-none cursor-pointer ${r.hors ? 'text-slate-500' : 'text-white'}`}
        style={{ width: w, backgroundColor: couleur(e.k), backgroundImage: r.c || r.hors ? undefined : HACHURE, border: r.hors ? '1.5px dashed #A7B2C1' : undefined,
          outline: choix === r.i ? '3px solid var(--c-attente)' : undefined, outlineOffset: 1 }}>
        {w > 22 && court(r.s)}{r.c && w > 40 && <span className="font-medium opacity-90">{r.c}</span>}
      </div>);
  }} />;
}

/** Projet B : la silhouette. */
const coteSilhouette = r => (r.c ? Math.sqrt(r.c) * 7.2 : 34);
export function Silhouette({ D, place, p, choix, onClic }) {
  return <Batiments bats={batiments(D)} largeur={coteSilhouette} rendu={(r, k) => {
    const o = place.get(r.i), e = r.hors ? { k: 'hors' } : etatLocal(o, r.c, p), cote = coteSilhouette(r) * k;
    const rempli = e.k === 'libre' || e.k === 'hors' ? 0 : e.r == null ? 1 : Math.min(1, e.r);
    return (
      <div key={r.i} role="button" tabIndex={0} title={bulle(r, o, p)} onClick={() => r.i >= 0 && onClic?.(r.i)}
        onKeyDown={ev => { if ((ev.key === 'Enter' || ev.key === ' ') && r.i >= 0) { ev.preventDefault(); onClic?.(r.i); } }}
        className="relative rounded overflow-hidden flex-none cursor-pointer bg-slate-50"
        style={{ width: cote, height: cote, border: `1px ${r.c && !r.hors ? 'solid' : 'dashed'} ${r.hors ? '#A7B2C1' : '#D6DEE8'}`,
          outline: choix === r.i ? '3px solid var(--c-attente)' : undefined, outlineOffset: 1 }}>
        <div className="absolute inset-x-0 bottom-0" style={{ height: `${rempli * 100}%`, background: couleur(e.k) }} />
        {e.k === 'etroit' && <div className="absolute inset-0 rounded" style={{ border: '3px solid var(--c-refuse)' }} />}
        {e.k === 'libre' && <div className="absolute inset-0 rounded" style={{ border: '2px solid var(--c-reussi)' }} />}
        {cote > 26 && <span className="absolute left-1 top-0.5 text-[9px] font-bold text-slate-700">{court(r.s)}</span>}
      </div>);
  }} />;
}

/** Projet C : la semaine — le plan en petit, un par créneau du jour choisi. */
const TEINTES = ['#EDF1F6', '#B9D9F1', '#4AA8DE', '#23406B'];
export function Semaine({ D, j, blocs, jour }) {
  const bats = batiments(D); const W = D.semaines.map(s => s.w);
  return (
    <div className="space-y-2">
      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {blocs.map((nomBloc, b) => {
          const n = new Map(); W.forEach(w => (D.slots[`${w}-${j}-${b}`] || []).forEach(x => n.set(x[0], (n.get(x[0]) || 0) + 1)));
          return (
            <div key={b} className="space-y-0.5">
              <div className="text-sm font-semibold mb-1">{jour} · {nomBloc}</div>
              {['P', 'R', 'Tc'].flatMap(nb => Object.keys(bats[nb]).map(Number).sort((a, c) => c - a).map(lv => (
                <div key={nb + lv} className="flex items-center gap-[2px]">
                  <b className="w-6 text-[9px] text-slate-500">{nb}{lv}</b>
                  {bats[nb][lv].map(r => { const t = (n.get(r.i) || 0) / W.length;
                    return <i key={r.i} className="block w-3 h-3 rounded-[2px]" title={r.hors ? `${r.s} : pas dans l’export` : `${r.s} : réservé ${Math.round(t * 100)} % des semaines`}
                      style={r.hors ? { border: '1px dashed #A7B2C1' } : { background: TEINTES[t === 0 ? 0 : t < 0.4 ? 1 : t < 0.8 ? 2 : 3] }} />; })}
                </div>)))}
            </div>);
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-mention text-slate-500">
        <span>Réservé :</span>{[['jamais', 0], ['parfois', 1], ['souvent', 2], ['chaque semaine', 3]].map(([l, k]) => (
          <span key={l} className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3 rounded-[2px]" style={{ background: TEINTES[k] }} />{l}</span>))}
      </div>
    </div>
  );
}

/** Les carrés de couleur en tête : le créneau choisi en chiffres. */
export function CarresCreneau({ D, place, p, titre }) {
  let lib = 0, vide = 0, etroit = 0, sans = 0, places = 0;
  D.salles.forEach(([, c, cours], i) => {
    if (cours === 0) return;
    const o = place.get(i), e = etatLocal(o, c, p);
    if (e.k === 'libre') { lib++; places += c || 0; }
    else if (e.k === 'vide') { vide++; places += c - Math.round(o.eff * p); }
    else if (e.k === 'etroit') etroit++;
    else if (e.k === 'sans') { sans++; places += c || 0; }
  });
  const carres = [['var(--c-principal)', titre, 'créneau affiché'], ['var(--c-reussi)', lib, 'salles de cours libres'],
    ['var(--c-disponible)', vide, 'salles à moitié vides ou moins'], ['var(--c-refuse)', etroit, 'groupes à l’étroit'],
    ['var(--c-attente)', sans, 'réservées sans cours'], ['#5E7BA3', places.toLocaleString('fr-BE'), 'places récupérables (capacité connue)']];
  return (
    <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
      {carres.map(([c, v, l]) => (
        <div key={l} className="rounded-xl px-3.5 py-3 text-white flex flex-col gap-0.5" style={{ background: c }}>
          {/* Le créneau (« Vendredi 10 h 15 ») tient sur une ligne : plus petit que les chiffres (3.5.901, Charles). */}
          {l === 'créneau affiché'
            ? <b className="text-[15px] leading-tight whitespace-nowrap overflow-hidden text-ellipsis" title={String(v)}>{v}</b>
            : <b className="text-[26px] leading-tight tabular-nums">{v}</b>}<span className="text-xs">{l}</span>
        </div>))}
    </div>
  );
}
