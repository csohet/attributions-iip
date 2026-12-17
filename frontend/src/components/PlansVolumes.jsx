// Lucie © 2026 Charles Sohet — tous droits réservés. Protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
//
// LES BÂTIMENTS EN VOLUME (Charles, 13 décembre 2026 : « une vue verticale du bâtiment en élévation, et une modélisation 3D avec des
// locaux sous forme de cubes ou parallélépipèdes remplis comme avec de l'eau »). Deux vues d'un même bâtiment, sans bibliothèque :
//  - L'ÉLÉVATION : les étages empilés, du plus haut au plus bas ; chaque salle de cours est une cuve dont l'eau monte au remplissage ;
//  - LA 3D : une perspective isométrique ; chaque étage est posé sur sa dalle, chaque salle est un parallélépipède de verre rempli
//    d'eau, les autres locaux restent des dalles pâles. Les étages s'écartent pour voir à l'intérieur.
// Le remplissage (étudiants ÷ places) vient de lib/remplissage.js ; l'eau monte et descend en douceur quand le créneau change.
import { useEffect, useMemo, useRef, useState } from 'react';
import { IconRotate, IconRotateClockwise, IconChevronUp, IconChevronDown } from '@tabler/icons-react';
import { COULEURS_REMPLISSAGE, couleurRemplissage, niveauRemplissage, pctRemplissage, surcharge } from '../lib/remplissage';

const COURS = ['salle', 'aud', 'labo'];
const TRAIT = '#5b6c86';

/** Des valeurs qui glissent vers leur cible (≈ 0,6 s) : l'eau qui monte. */
export function useLisse(cibles, duree = 600) {
  const [vals, setVals] = useState(cibles);
  const depart = useRef(cibles); const courant = useRef(cibles);
  const cle = JSON.stringify(cibles);
  useEffect(() => {
    depart.current = courant.current; const t0 = performance.now(); let id;
    const pas = t => {
      const a = Math.min(1, (t - t0) / duree), e = 1 - (1 - a) ** 3, v = {};
      for (const k of Object.keys(cibles)) { const d = depart.current[k] ?? 0; v[k] = d + (cibles[k] - d) * e; }
      courant.current = v; setVals(v); if (a < 1) id = requestAnimationFrame(pas);
    };
    id = requestAnimationFrame(pas); return () => cancelAnimationFrame(id);
  }, [cle]);   // eslint-disable-line react-hooks/exhaustive-deps
  return vals;
}

/** Une couleur plus claire (f > 0) ou plus sombre (f < 0). */
function nuance(hex, f) {
  const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255];
  const m = c.map(x => Math.round(f >= 0 ? x + (255 - x) * f : x * (1 + f)));
  return `rgb(${m.join(',')})`;
}

/** Les salles de cours d'un étage, avec leur remplissage. */
function sallesDe(etage, indexDe) {
  return (etage?.locaux || []).filter(l => indexDe(l[0]) != null || COURS.includes(l[3]));
}

// Le Wybran (Tc) est à l'hôpital, loin de l'esplanade : le dessiner écraserait le campus. Il s'ouvre par « Un bâtiment ».
const LOIN = ['Tc'];
const COUL_NIV = ['#6B7A90', '#EEA83B', '#4AA8DE', '#23406B', '#3C93CE', '#8E3A8F', '#6AA843', '#D2334A'];

/* ───────────────────────── L'ÉLÉVATION ─────────────────────────
   En HTML, plus en dessin (Charles, 14/12 : « trop grand ; on doit rester sur une page ; les polices toutes identiques ») :
   la hauteur d'un étage se calcule pour que tout le bâtiment tienne dans la fenêtre, et les textes gardent les tailles de Lucie. */
export function Elevation({ plan, indexDe, remplir, choisi, onChoisir }) {
  const niveaux = [...plan.niveaux].sort((a, b) => b - a);
  const lignes = niveaux.map(n => {
    const e = plan.etages[n]; const s = sallesDe(e, indexDe).sort((a, b) => a[4] - b[4] || a[5] - b[5]);
    const cuves = s.map(l => ({ l, poids: Math.max(l[6], 40), r: remplir(l) }));
    const occ = cuves.filter(c => c.r.occupe), connus = occ.filter(c => c.r.taux != null);
    const etu = connus.reduce((t, c) => t + c.r.etudiants, 0), pl = connus.reduce((t, c) => t + (c.r.places || 0) * (c.r.creneaux || 1), 0);
    return { n, e, cuves, resume: { occupees: occ.length, salles: cuves.length, etu: occ.reduce((t, c) => t + (c.r.etudiants || 0), 0), taux: pl ? etu / pl : null } };
  });
  const cibles = {}; lignes.forEach(li => li.cuves.forEach(c => { cibles[`${li.n}|${c.l[0]}`] = c.r.occupe ? (c.r.taux == null ? 1 : Math.min(c.r.taux, 1)) : 0; }));
  const eau = useLisse(cibles);
  // Tout le bâtiment dans la fenêtre : la hauteur d'un étage = place disponible ÷ nombre d'étages (entre 44 et 96 px).
  // La place se MESURE : du haut du dessin au bas de la fenêtre, moins la légende ; un étage sans salle de cours n'est qu'une bande.
  const ref = useRef(null);
  const [dispo, setDispo] = useState(560);
  useEffect(() => { const f = () => { const r = ref.current?.getBoundingClientRect(); if (r) setDispo(window.innerHeight - (r.top + window.scrollY) - 56); };
    f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const pleins = lignes.filter(li => li.e && li.cuves.length).length, vides = lignes.length - pleins;
  const H = Math.max(40, Math.min(92, Math.floor((dispo - 16 - vides * 30) / Math.max(1, pleins)) - 6));
  const etat = r => (!r.occupe ? 'libre' : r.taux == null ? 'occupée' : `${pctRemplissage(r)}${surcharge(r) ? ' ⚠' : ''}`);
  return (
    <div ref={ref} className="text-second select-none" role="img" aria-label={`${plan.nom} en élévation : le remplissage des salles, étage par étage`}>
      <div className="ml-12 mr-28 h-2 rounded-t-sm" style={{ background: '#C9D2DE', border: `1px solid ${TRAIT}` }} title="Le toit, plat" />
      {lignes.map(li => (
        <div key={li.n} className="flex items-stretch gap-2" style={{ height: li.e && li.cuves.length ? H + 6 : 30 }}>
          <div className="w-10 flex-none flex items-center justify-center">
            <span className={`${li.e && li.cuves.length ? 'w-8 h-8' : 'w-6 h-6'} flex items-center justify-center text-white font-black`} style={{ background: COUL_NIV[li.n] || '#6B7A90' }}>{li.n}</span>
          </div>
          <div className="flex-1 min-w-0 flex gap-1 px-1.5 py-[3px]" style={{ background: 'var(--cp-pale)', borderLeft: `1px solid ${TRAIT}`, borderRight: `1px solid ${TRAIT}`, borderBottom: `1px solid ${TRAIT}` }}>
            {!li.e ? <span className="m-auto" style={{ color: 'var(--cp-gris)' }}>Niveau {li.n} — plan pas encore redessiné</span>
              : !li.cuves.length ? <span className="m-auto" style={{ color: 'var(--cp-gris)' }}>Pas de salle de cours à cet étage</span>
              : li.cuves.map(c => {
                const k = `${li.n}|${c.l[0]}`, ici = choisi === c.l[0], coul = couleurRemplissage(c.r);
                const court = c.l[0].replace(/^[A-Za-z]+\.\d\./, '');
                return (
                  <button key={c.l[0]} type="button" onClick={() => onChoisir(li.n, c.l[0])}
                    title={`${c.l[0]} · ${c.l[1]} — ${c.r.occupe ? `${c.r.etudiants} étudiants / ${c.r.places ?? '?'} places · ${pctRemplissage(c.r)}` : 'libre'}`}
                    className="relative min-w-0 overflow-hidden flex flex-col justify-between items-center py-1 px-1 text-center"
                    style={{ flex: `${c.poids} 1 0`, background: c.r.occupe ? '#fff' : COULEURS_REMPLISSAGE.libre, border: `1px solid ${TRAIT}`, outline: ici ? '3px solid var(--cp-orange)' : undefined, outlineOffset: -3 }}>
                    <span className="absolute inset-x-0 bottom-0" style={{ height: `${(eau[k] || 0) * 100}%`, background: coul, opacity: 0.9 }} />
                    <span className="relative font-bold truncate max-w-full">{court}</span>
                    {H >= 52 && <span className="relative font-semibold truncate max-w-full" style={{ color: 'var(--cp-encre)' }}>{etat(c.r)}</span>}
                  </button>);
              })}
          </div>
          <div className="w-24 flex-none flex flex-col justify-center leading-tight">
            {li.e && li.cuves.length > 0 && (li.resume.occupees
              ? <><span className="font-bold" style={{ color: 'var(--cp-encre)' }}>{li.resume.taux != null ? pctRemplissage(li.resume) : `${li.resume.occupees} occupée${li.resume.occupees > 1 ? 's' : ''}`}</span>
                  <span style={{ color: 'var(--cp-gris)' }}>{li.resume.occupees}/{li.resume.salles} salles{li.resume.etu ? ` · ${li.resume.etu} ét.` : ''}</span></>
              : <span className="font-bold" style={{ color: 'var(--cp-encre)' }}>tout libre</span>)}
          </div>
        </div>))}
      <div className="ml-10 mr-24 h-1" style={{ background: 'var(--cp-encre)' }} />
    </div>);
}

/* ───────────────────────── LA 3D ───────────────────────── */
/* LA CAMÉRA (Charles : « tourner autour du modèle 3D et changer les angles ») : un angle autour du modèle (azimut) et une hauteur
   de vue (élévation). La vue de départ est l'isométrie d'avant (45°, 35,26°). Chaque vue règle la caméra avant de dessiner. */
const K3 = Math.SQRT2 * Math.cos(Math.PI / 6);
const VUE_DEPART = { t: Math.PI / 4, p: Math.asin(1 / Math.sqrt(3)) };
let cT = 1, sT = 0, sP = 0.5, cP = 0.8;
function regler(cam) { cT = Math.cos(cam.t); sT = Math.sin(cam.t); sP = Math.sin(cam.p); cP = Math.cos(cam.p); }
regler(VUE_DEPART);
const iso = (x, y, z) => { const rx = x * cT - y * sT, ry = x * sT + y * cT; return [K3 * rx, K3 * (ry * sP - z * cP)]; };
/** Plus c'est grand, plus c'est près de nous : on dessine du plus loin au plus près. */
const profondeur = (x, y) => x * sT + y * cT;
/** Les faces latérales d'une boîte, vues ou cachées selon l'angle : [[coin a], [coin b], ombre]. */
function cotes(x0, y0, x1, y1, vus = true) {
  const f = [[[x0, y1], [x1, y1], -0.15, cT], [[x1, y0], [x1, y1], -0.3, sT], [[x0, y0], [x1, y0], -0.15, -cT], [[x0, y0], [x0, y1], -0.3, -sT]];
  return f.filter(c => (vus ? c[3] > 1e-6 : c[3] <= 1e-6));
}
/** Tourner autour : glisser (souris ou doigt), ou les boutons. */
export function useOrbite() {
  const [cam, setCam] = useState(VUE_DEPART);
  const glisse = useRef(null);
  const borne = p => Math.max(0.12, Math.min(1.45, p));
  const surface = {
    onPointerDown: ev => { glisse.current = { x: ev.clientX, y: ev.clientY, cam, bouge: false }; },
    onPointerMove: ev => { const g = glisse.current; if (!g) return; const dx = ev.clientX - g.x, dy = ev.clientY - g.y;
      if (!g.bouge && Math.abs(dx) + Math.abs(dy) < 4) return; if (!g.bouge) { g.bouge = true; ev.currentTarget.setPointerCapture?.(ev.pointerId); }
      setCam({ t: g.cam.t - dx * 0.008, p: borne(g.cam.p + dy * 0.006) }); },
    onPointerUp: ev => { const g = glisse.current; glisse.current = null; if (g?.bouge) { ev.currentTarget.releasePointerCapture?.(ev.pointerId); ev.currentTarget.dataset.glisse = '1'; } },
    onClickCapture: ev => { if (ev.currentTarget.dataset.glisse === '1') { ev.stopPropagation(); ev.currentTarget.dataset.glisse = '0'; } },
    style: { touchAction: 'none', cursor: 'grab' },
  };
  const boutons = (
    <div className="inline-flex items-center gap-1" role="group" aria-label="Tourner le modèle">
      <button type="button" className="bouton controle h-8 px-2" title="Tourner vers la gauche" aria-label="Tourner vers la gauche" onClick={() => setCam(c => ({ ...c, t: c.t + Math.PI / 6 }))}><IconRotate size={16} /></button>
      <button type="button" className="bouton controle h-8 px-2" title="Tourner vers la droite" aria-label="Tourner vers la droite" onClick={() => setCam(c => ({ ...c, t: c.t - Math.PI / 6 }))}><IconRotateClockwise size={16} /></button>
      <button type="button" className="bouton controle h-8 px-2" title="Voir de plus haut" aria-label="Voir de plus haut" onClick={() => setCam(c => ({ ...c, p: borne(c.p + 0.17) }))}><IconChevronUp size={16} /></button>
      <button type="button" className="bouton controle h-8 px-2" title="Voir de plus bas" aria-label="Voir de plus bas" onClick={() => setCam(c => ({ ...c, p: borne(c.p - 0.17) }))}><IconChevronDown size={16} /></button>
      <button type="button" className="bouton controle h-8" onClick={() => setCam(VUE_DEPART)}>Vue de départ</button>
      <span className="text-mention ml-1" style={{ color: 'var(--cp-gris)' }}>ou glissez sur le dessin</span>
    </div>);
  /* En colonne (Charles, 17/12 : « gagner en hauteur, en vertical, dont le zoom ») : les quatre flèches en carré, la vue de départ dessous. */
  const tourner = [
    ['Tourner vers la gauche', IconRotate, c => ({ ...c, t: c.t + Math.PI / 6 })],
    ['Tourner vers la droite', IconRotateClockwise, c => ({ ...c, t: c.t - Math.PI / 6 })],
    ['Voir de plus haut', IconChevronUp, c => ({ ...c, p: borne(c.p + 0.17) })],
    ['Voir de plus bas', IconChevronDown, c => ({ ...c, p: borne(c.p - 0.17) })],
  ];
  const boutonsColonne = (
    <div className="flex flex-col gap-1" role="group" aria-label="Tourner le modèle">
      <div className="grid grid-cols-4 gap-1">
        {tourner.map(([t, I, f]) => <button key={t} type="button" className="bouton controle h-8 px-0 justify-center" title={t} aria-label={t} onClick={() => setCam(f)}><I size={16} /></button>)}
      </div>
      <button type="button" className="bouton controle h-8 justify-center" onClick={() => setCam(VUE_DEPART)}>Vue de départ</button>
      <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>ou glissez sur le dessin</span>
    </div>);
  return { cam, surface, boutons, boutonsColonne };
}
const pts = a => a.map(p => p.join(',')).join(' ');
/** Les unités du dessin par pixel affiché : un texte de 12 * k fait 12 px à l'écran, quelle que soit la taille du dessin (les polices de Lucie). */
function useEchelle(vb) {
  const ref = useRef(null); const [k, setK] = useState(1);
  useEffect(() => { const el = ref.current; if (!el) return undefined;
    const f = () => { const r = el.getBoundingClientRect(); if (r.width && r.height) setK(Math.max(vb[2] / r.width, vb[3] / r.height)); };
    f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect(); }, [vb[2], vb[3]]);   // eslint-disable-line react-hooks/exhaustive-deps
  return [ref, k];
}
/** La place qui reste sous un élément, jusqu'au bas de la fenêtre (Charles : « on doit rester sur une page »). */
export function useResteFenetre(ref, marge = 70, min = 260, cle = null) {
  const [h, setH] = useState(560);
  useEffect(() => { const f = () => { const el = ref.current; if (!el) return; const t = el.getBoundingClientRect().top + window.scrollY; setH(Math.max(min, window.innerHeight - t - marge)); };
    f(); const t = setTimeout(f, 300); window.addEventListener('resize', f); return () => { clearTimeout(t); window.removeEventListener('resize', f); }; }, [ref, marge, min, cle]);
  return h;
}

export function Vue3D({ plan, indexDe, remplir, choisi, niv, onChoisir, decalage = null, emprise = null, gauche = null, legende = null }) {
  const orbite = useOrbite(); regler(orbite.cam);
  const [ecartCible, setEcart] = useState(0);
  useEffect(() => { const t = setTimeout(() => setEcart(34), 120); return () => clearTimeout(t); }, [plan]);   // à l'ouverture, les étages s'écartent comme des couches
  const ecart = useLisse({ e: ecartCible }, 900).e;
  const [seul, setSeul] = useState(false);
  const S = 100, HS = 16;   // la plus grande face d'un étage mesure S ; une salle mesure HS de haut
  const niveaux = plan.niveaux.filter(n => plan.etages[n] && (!seul || n === niv)).sort((a, b) => a - b);
  // Chaque étage dans un même repère : son contour ramené à S, coin contre coin.
  // Une seule échelle pour le bâtiment : un étage plus étroit (P3, P6…) le reste ; chaque étage est centré sur le plus grand.
  const etages = useMemo(() => { const tous = plan.niveaux.map(n => plan.etages[n]).filter(e => e?.contour);
    const f = S / Math.max(1, ...tous.map(e => Math.max(e.contour[2], e.contour[3])));
    const W = Math.max(...tous.map(e => e.contour[2] * f)), P = Math.max(...tous.map(e => e.contour[3] * f));
    return niveaux.map((n, r) => {
    const e = plan.etages[n]; const [cx0, cy0, cw, ch] = e.contour;
    // Les volumes réels (IMPLANTATION.decalages) : chaque étage à sa place sur le socle ; sinon, centré sur le plus grand.
    const dd = decalage?.[n];
    const cx = dd ? cx0 - dd[0] : cx0 - (W - cw * f) / 2 / f, cy = dd ? cy0 - dd[1] : cy0 - (P - ch * f) / 2 / f;
    const z = r * (HS + 2 + ecart);
    const boite = l => [(l[4] - cx) * f, (l[5] - cy) * f, (l[4] + l[6] - cx) * f, (l[5] + l[7] - cy) * f];
    const loc = e.locaux.map(l => ({ l, b: boite(l), cours: indexDe(l[0]) != null || COURS.includes(l[3]) }))
      .sort((a, b) => (a.b[0] + a.b[2] + a.b[1] + a.b[3]) - (b.b[0] + b.b[2] + b.b[1] + b.b[3]));
    const d0 = dd ? dd[0] * f : (W - cw * f) / 2, d1 = dd ? dd[1] * f : (P - ch * f) / 2;
    const ref = emprise?.[n] && plan.etages[emprise[n]] ? emprise[n] : null;   // toit plat : la dalle prend l'emprise de l'étage de référence
    const dalle = ref ? (() => { const [, , rw, rh] = plan.etages[ref].contour, rd = decalage?.[ref] || [0, 0]; return [rd[0] * f, rd[1] * f, rd[0] * f + rw * f, rd[1] * f + rh * f]; })() : [d0, d1, d0 + cw * f, d1 + ch * f];
    // Le Nile sur le P3 (nileSurLeP) : sa dalle et la passerelle, dans le même repère que l'étage.
    const r4 = ([x, y, w, h]) => [(x - cx) * f, (y - cy) * f, (x + w - cx) * f, (y + h - cy) * f];
    const annexes = (e.annexes || []).map(a => ({ nom: a.nom, dalle: r4(a.contour), passerelle: r4(a.passerelle) }));
    return { n, z, dalle, loc, annexes };
  }); }, [plan, niveaux.join(','), ecart, indexDe, decalage, emprise]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cibles = {}; const rs = {};
  etages.forEach(e => e.loc.forEach(o => { if (!o.cours) return; const k = `${e.n}|${o.l[0]}`; const r = remplir(o.l); rs[k] = r; cibles[k] = r.occupe ? (r.taux == null ? 1 : Math.min(r.taux, 1)) : 0; }));
  const eau = useLisse(cibles);
  // Le cadre : tous les coins projetés.
  const tous = etages.flatMap(e => [e.dalle, ...e.annexes.map(a => a.dalle)].flatMap(d => [[d[0], d[1]], [d[2], d[1]], [d[0], d[3]], [d[2], d[3]]]).flatMap(([x, y]) => [iso(x, y, e.z - 2), iso(x, y, e.z + HS + 2)]));
  const xs = tous.map(p => p[0]), ys = tous.map(p => p[1]);
  const vb = tous.length ? [Math.min(...xs) - 6, Math.min(...ys) - 6, Math.max(...xs) - Math.min(...xs) + 12, Math.max(...ys) - Math.min(...ys) + 12] : [0, 0, 100, 100];
  const [refE, kE] = useEchelle(vb);
  const resteE = useResteFenetre(refE);

  const prisme = (b, z0, z1, coul, opac = 1, trait = null) => {
    const [x0, y0, x1, y1] = b;
    return <>
      {cotes(x0, y0, x1, y1).map(([[ax, ay], [bx, by], o], i) => <polygon key={i} points={pts([iso(ax, ay, z0), iso(bx, by, z0), iso(bx, by, z1), iso(ax, ay, z1)])} style={{ fill: nuance(coul, o - 0.03), opacity: opac, stroke: trait || 'none', strokeWidth: 0.25 }} />)}
      <polygon points={pts([iso(x0, y0, z1), iso(x1, y0, z1), iso(x1, y1, z1), iso(x0, y1, z1)])} style={{ fill: nuance(coul, 0.12), opacity: opac, stroke: trait || 'none', strokeWidth: 0.25 }} />
    </>;
  };

  return (
    <div className={gauche ? 'grid gap-4 md:grid-cols-[12.5rem_minmax(0,1fr)] items-start' : ''}>
      {/* À gauche (Charles, 14/12) : le bâtiment, ses étages, puis la façon de regarder ; la 3D prend le reste. */}
      <div className={gauche ? 'flex flex-col gap-3 text-second' : 'flex flex-wrap items-center gap-3 mb-2 text-second'} style={{ color: 'var(--cp-gris)' }}>
        {gauche}
        {gauche ? orbite.boutonsColonne : <div className="contents">{orbite.boutons}</div>}
        <label className={gauche ? 'flex flex-col gap-1' : 'inline-flex items-center gap-2'}>Écarter les étages
          <input type="range" min="0" max="60" step="1" value={ecartCible} onChange={ev => setEcart(Number(ev.target.value))} aria-label="Écart entre les étages" /></label>
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={seul} onChange={ev => setSeul(ev.target.checked)} /> Seulement le niveau {niv}</label>
        {plan.niveaux.some(n => !plan.etages[n]) && <span>Les niveaux {plan.niveaux.filter(n => !plan.etages[n]).join(', ')} ne sont pas encore redessinés.</span>}
        {legende}
      </div>
      <div className="min-w-0">
      {!etages.length ? <p className="p-8 text-center" style={{ color: 'var(--cp-gris)' }}>Aucun étage de ce bâtiment n’est encore redessiné.</p> :
      <svg ref={refE} {...orbite.surface} viewBox={vb.join(' ')} style={{ maxHeight: resteE }} className="w-full h-auto block mx-auto select-none" role="img" aria-label={`${plan.nom} en 3D : les salles se remplissent comme de l'eau`}>
        {etages.map(e => <g key={e.n}>
          {/* la dalle, en verre : on voit les étages du dessous à travers */}
          {prisme(e.dalle, e.z - 1.2, e.z, '#C9D2DE', 0.35, TRAIT)}
          {e.annexes.map(a => <g key={a.nom}>{prisme(a.passerelle, e.z - 1.2, e.z, '#9FB0C4', 0.8, TRAIT)}{prisme(a.dalle, e.z - 1.2, e.z, '#1B2430', 0.3, TRAIT)}
            {(() => { const [x, y] = iso((a.dalle[0] + a.dalle[2]) / 2, a.dalle[3], e.z); return <text x={x} y={y + 22 * kE} textAnchor="middle" style={{ fill: 'var(--cp-encre)', fontSize: 12 * kE, fontWeight: 800, paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3 * kE }}>{a.nom}</text>; })()}</g>)}
          {/* le plan de l'étage, au sol : tous les locaux, pour s'y retrouver */}
          {e.loc.filter(o => !o.cours).map(o => { const [x0, y0, x1, y1] = o.b; return <polygon key={`p${o.l[0]}`} points={pts([iso(x0, y0, e.z), iso(x1, y0, e.z), iso(x1, y1, e.z), iso(x0, y1, e.z)])}
            style={{ fill: '#EEF1F5', opacity: 0.85, stroke: '#9AA7B8', strokeWidth: 0.25 }}><title>{`${o.l[0]} · ${o.l[1]}`}</title></polygon>; })}
          {(() => { const [x, y] = iso(e.dalle[0], e.dalle[3], e.z - 1); return <g><rect x={x - 9} y={y - 4} width={7} height={7} style={{ fill: COUL_NIV[e.n] || '#6B7A90' }} />
            <text x={x - 5.5} y={y + 1.6} textAnchor="middle" style={{ fill: '#fff', fontSize: 5, fontWeight: 700 }}>{e.n}</text></g>; })()}
          {[...e.loc].sort((a, c) => profondeur((a.b[0] + a.b[2]) / 2, (a.b[1] + a.b[3]) / 2) - profondeur((c.b[0] + c.b[2]) / 2, (c.b[1] + c.b[3]) / 2)).map(o => {
            if (!o.cours) return null;   // vue simplifiée : la dalle, et les seules salles de cours
            const k = `${e.n}|${o.l[0]}`, r = rs[k], zw = e.z + HS * (eau[k] || 0), coul = couleurRemplissage(r), ici = choisi === o.l[0] && e.n === niv;
            const [x0, y0, x1, y1] = o.b; const haut = e.z + HS;
            const [tx, ty] = iso((x0 + x1) / 2, (y0 + y1) / 2, haut);
            return (
              <g key={o.l[0]} role="button" tabIndex={0} className="cursor-pointer" onClick={() => onChoisir(e.n, o.l[0])}
                onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onChoisir(e.n, o.l[0]); } }}>
                <title>{`${o.l[0]} · ${o.l[1]} — ${r.occupe ? `${r.etudiants} étudiants / ${r.places ?? '?'} places · ${pctRemplissage(r)}${surcharge(r) ? ' (surcharge)' : ''}` : 'libre'}`}</title>
                {/* le fond de la cuve */}
                <polygon points={pts([iso(x0, y0, e.z), iso(x1, y0, e.z), iso(x1, y1, e.z), iso(x0, y1, e.z)])} style={{ fill: r.occupe ? '#F7F9FC' : COULEURS_REMPLISSAGE.libre, stroke: TRAIT, strokeWidth: 0.3 }} />
                {/* les parois du fond (celles qu'on voit de l'intérieur, selon l'angle) */}
                {cotes(x0, y0, x1, y1, false).map(([[ax, ay], [bx, by]], i) => <polygon key={`f${i}`} points={pts([iso(ax, ay, e.z), iso(bx, by, e.z), iso(bx, by, haut), iso(ax, ay, haut)])} style={{ fill: '#EAEFF5', opacity: 0.7, stroke: TRAIT, strokeWidth: 0.25 }} />)}
                {/* l'eau */}
                {zw > e.z + 0.05 && prisme(o.b, e.z, zw, niveauRemplissage(r) === 'libre' ? '#FFFFFF' : coul, 0.88)}
                {/* le verre devant */}
                {cotes(x0, y0, x1, y1).map(([[ax, ay], [bx, by]], i) => <polygon key={`v${i}`} points={pts([iso(ax, ay, e.z), iso(bx, by, e.z), iso(bx, by, haut), iso(ax, ay, haut)])} style={{ fill: '#DCEBFA', opacity: 0.14, stroke: TRAIT, strokeWidth: 0.35 }} />)}
                <polygon points={pts([iso(x0, y0, haut), iso(x1, y0, haut), iso(x1, y1, haut), iso(x0, y1, haut)])} style={{ fill: 'none', stroke: ici ? 'var(--cp-orange)' : TRAIT, strokeWidth: ici ? 1.4 : 0.4 }} />
                {((x1 - x0) + (y1 - y0)) / kE > 70 && <text x={tx} y={ty + 1} textAnchor="middle" style={{ fill: 'var(--cp-encre)', fontSize: 12 * kE, fontWeight: 700, paintOrder: 'stroke', strokeLinejoin: 'round', stroke: '#fff', strokeWidth: 3 * kE }}>
                  {`${o.l[0].replace(/^[A-Za-z]+\.\d\./, '')} · ${r.occupe ? (r.taux == null ? 'occupée' : pctRemplissage(r) + (surcharge(r) ? ' ⚠' : '')) : 'libre'}`}</text>}
              </g>);
          })}
        </g>)}
      </svg>}
      </div>
    </div>);
}

/** Le remplissage d'un étage : Σ étudiants ÷ Σ (places × créneaux) des salles occupées à effectif connu. */
export function remplissageEtage(etage, indexDe, remplir) {
  const r = sallesDe(etage, indexDe).map(l => remplir(l));
  const occ = r.filter(x => x.occupe), connus = occ.filter(x => x.taux != null);
  const etu = connus.reduce((t, x) => t + x.etudiants, 0), pl = connus.reduce((t, x) => t + (x.places || 0) * (x.creneaux || 1), 0);
  return { occupe: occ.length > 0, etudiants: occ.reduce((t, x) => t + (x.etudiants || 0), 0), taux: pl ? etu / pl : null, salles: r.length };
}

/* ─────────────── LE CAMPUS : un parallélépipède par bâtiment, découpé en étages ───────────────
   Chaque bâtiment est à sa place, relevée sur le plan du campus de l'ULB (IMPLANTATION, plansCampus.js), vu depuis le sud-est : le
   Nile, carré au milieu de l'esplanade entre le P et le N (deux barres parallèles, nord-sud), est posé à la hauteur du niveau 3 (on y entre en sortant du niveau 3 du P).
   Chaque étage garde sa forme, centrée dans l'emprise du bâtiment. Les hauteurs sont un peu exagérées pour lire les étages. */
/* LA FAÇADE DE CHAQUE BÂTIMENT (Charles, 14/12 : « l'argenté est le P, le Nile est celui en verre sombre, le R est en briques
   brunes ») : [teinte, opacité] du parement, posé sur chaque étage ; assez léger pour qu'on voie le remplissage à travers. */
const FACADE = { P: ['#C9D0D9', 0.28], R: ['#8A5A3E', 0.42], Tc: ['#9AA3AE', 0.3] };

export function Campus3D({ plans, implantation, indexDe, remplir, bat, onChoisirBat }) {
  const orbite = useOrbite(); regler(orbite.cam);
  const HS = 10, m = implantation.metresParPixel;
  const rects = Object.entries(implantation.batiments).filter(([k]) => !LOIN.includes(k)).map(([, r]) => r).concat(Object.values(implantation.contexte || {}).map(c => c.rect));
  const ox = Math.min(...rects.map(r => r[0])), oy = Math.min(...rects.map(r => r[1]));
  // Plan du campus (x vers l'est, y vers le sud) → repère 3D (u vers le sud, v vers l'est) : on regarde depuis le sud-est.
  const emprise = r => ({ u: (r[1] - oy) * m, v: (r[0] - ox) * m, du: r[3] * m, dv: r[2] * m });
  const bats = Object.entries(implantation.batiments).filter(([k]) => plans[k] && !LOIN.includes(k)).map(([k, r]) => {
    const p = plans[k], e = emprise(r); const et = Object.values(p.etages || {}).filter(x => x?.contour);
    const ns = !!implantation.nordSud?.[k];   // la longueur des plans court du nord au sud : on tourne l'étage d'un quart de tour
    const maxL = Math.max(1, ...et.map(x => x.contour[2])), maxH = Math.max(1, ...et.map(x => x.contour[3]));
    const dec = implantation.decalages?.[k];
    // Avec des décalages relevés, l'échelle suit la LONGUEUR du bâtiment (la barre garde ses vraies proportions) ; le socle est borné à l'emprise.
    const f = dec ? (ns ? e.du / maxL : e.dv / maxL) : ns ? Math.min(e.du / maxL, e.dv / maxH) : Math.min(e.dv / maxL, e.du / maxH);
    const boiteDe = (x, n) => {
      if (p.niveaux.length === 1 || !x?.contour) return [e.du, e.dv, 0, 0];
      const ref = implantation.emprises?.[k]?.[n]; if (ref && p.etages[ref]) { x = p.etages[ref]; n = ref; }   // même emprise que l'étage de référence (toit plat)
      let a = x.contour[2] * f, b = x.contour[3] * f; const [da, db] = dec?.[n] ? dec[n].map(d => d * f) : [null, null];
      if (ns) { b = Math.min(b, e.dv); a = Math.min(a, e.du); return da == null ? [a, b, (e.du - a) / 2, (e.dv - b) / 2] : [a, b, Math.min(da, e.du - a), Math.min(db, e.dv - b)]; }
      a = Math.min(a, e.dv); b = Math.min(b, e.du); return da == null ? [b, a, (e.du - b) / 2, (e.dv - a) / 2] : [b, a, Math.min(db, e.du - b), Math.min(da, e.dv - a)];
    };
    return { k, p, ...e, boiteDe };
  });
  const ctx = Object.entries(implantation.contexte || {}).map(([k, c]) => ({ k, nom: c.nom, niveaux: c.niveaux, ...emprise(c.rect) }));
  const cibles = {}; const rs = {};
  bats.forEach(b => b.p.niveaux.forEach(n => { const e = b.p.etages[n]; if (!e) return; const r = remplissageEtage(e, indexDe, remplir); rs[`${b.k}|${n}`] = r; cibles[`${b.k}|${n}`] = r.occupe ? (r.taux == null ? 1 : Math.min(r.taux, 1)) : 0; }));
  const eau = useLisse(cibles);
  const min = Math.min(...bats.flatMap(b => b.p.niveaux));
  const zDe = n => (n - min) * HS;
  const tout = [...bats.map(b => ({ ...b, haut: zDe(Math.max(...b.p.niveaux)) + HS })), ...ctx.map(c => ({ ...c, haut: c.niveaux * HS }))];
  const coins = tout.flatMap(b => [[b.u, b.v], [b.u + b.du, b.v], [b.u, b.v + b.dv], [b.u + b.du, b.v + b.dv]].flatMap(([u, v]) => [iso(u, v, -3), iso(u, v, b.haut + 18)]));
  const xs = coins.map(p => p[0]), ys = coins.map(p => p[1]);
  const vb = [Math.min(...xs) - 30, Math.min(...ys) - 12, Math.max(...xs) - Math.min(...xs) + 60, Math.max(...ys) - Math.min(...ys) + 24];
  const [refE, kE] = useEchelle(vb);
  const resteE = useResteFenetre(refE);
  const face = (x0, y0, x1, y1, z0, z1, coul, opac, trait) => <>
    {cotes(x0, y0, x1, y1).map(([[ax, ay], [bx, by], o], i) => <polygon key={i} points={pts([iso(ax, ay, z0), iso(bx, by, z0), iso(bx, by, z1), iso(ax, ay, z1)])} style={{ fill: nuance(coul, o), opacity: opac, stroke: trait || 'none', strokeWidth: 0.6 }} />)}
    <polygon points={pts([iso(x0, y0, z1), iso(x1, y0, z1), iso(x1, y1, z1), iso(x0, y1, z1)])} style={{ fill: nuance(coul, 0.12), opacity: opac, stroke: trait || 'none', strokeWidth: 0.6 }} /></>;
  /* LE NILE TEL QU'IL EST (Charles, 14/12 : « que le look du bâtiment soit plus réel ; le Nile a une belle forme ») : un socle de
     verre en retrait, posé sur l'esplanade, et au-dessus un volume de verre noir qui S'ÉVASE (plus large en haut qu'en bas) et
     déborde du socle ; trois caissons de verre dépoli devant lui. Le remplissage de la salle monte dans le socle vitré. */
  const evase = (x0, y0, x1, y1, z0, z1, k0, k1, coul, opac, trait, cle) => {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, at = (q, k) => [cx + (q[0] - cx) * k, cy + (q[1] - cy) * k];
    const h = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(q => at(q, k1));
    return <g key={cle}>
      {cotes(x0, y0, x1, y1).map(([a2, b2, o], i) => { const [ba, bb, ha, hb] = [at(a2, k0), at(b2, k0), at(a2, k1), at(b2, k1)];
        return <polygon key={i} points={pts([iso(...ba, z0), iso(...bb, z0), iso(...hb, z1), iso(...ha, z1)])} style={{ fill: nuance(coul, o * 0.6), opacity: opac, stroke: trait || 'none', strokeWidth: 0.5 }} />; })}
      <polygon points={pts(h.map(q => iso(...q, z1)))} style={{ fill: nuance(coul, 0.18), opacity: opac, stroke: trait || 'none', strokeWidth: 0.5 }} />
    </g>;
  };
  /** Un volume dont le bas et le haut sont deux rectangles différents (un trapèze vu de côté). */
  const tronc = (bo, ho, z0, z1, coul, opac, trait, cle) => {
    const C = r2 => [[r2[0], r2[1]], [r2[2], r2[1]], [r2[2], r2[3]], [r2[0], r2[3]]];
    const B = C(bo), Hh = C(ho), ix = q => (q[0] === ho[0] ? 0 : 1) + (q[1] === ho[1] ? 0 : 2);   // coin du haut → même coin du bas
    const coin = q => { const i = ix(q); return [i & 1 ? bo[2] : bo[0], i & 2 ? bo[3] : bo[1]]; };
    return <g key={cle}>
      {cotes(ho[0], ho[1], ho[2], ho[3]).map(([a2, b2, o], i) =>
        <polygon key={i} points={pts([iso(...coin(a2), z0), iso(...coin(b2), z0), iso(...b2, z1), iso(...a2, z1)])} style={{ fill: nuance(coul, o * 0.6), opacity: opac, stroke: trait || 'none', strokeWidth: 0.5 }} />)}
      <polygon points={pts(Hh.map(q => iso(...q, z1)))} style={{ fill: nuance(coul, 0.18), opacity: opac, stroke: trait || 'none', strokeWidth: 0.5 }} />
      {void B}
    </g>;
  };
  /* LE NILE (Charles, 14/12 : « il est sur l'esplanade, qui est le toit de la large partie du P1-P2 » ; « haut vers le P, bas vers le
     N ») : le P1-P2 est plus profond que la barre des niveaux 3 à 7 ; ce qui dépasse forme l'esplanade, et le Nile y est posé. Un volume
     de verre noir, HAUT contre la barre du P (jusqu'au toit du P5), BAS vers le N : un trapèze vu de la rue, deux rectangles l'un dans
     l'autre vu face au P. Sa taille vient de son plan relevé (environ 28 m sur 24) ; il s'étire sur l'esplanade vers le N. */
  const nile = (b, bas, r, k) => {
    const P = bats.find(x => x.k === 'P'); if (!P) return null;
    const boite = n => { const [du, dv, ou, ov] = P.boiteDe(P.p.etages[n], n); return [P.u + ou, P.v + ov, P.u + ou + du, P.v + ov + dv]; };
    const b2 = boite(2), b3 = boite(3), zw = eau[k] || 0;
    // L'esplanade : la part du P2 que la barre ne couvre pas, du côté le plus large.
    const avant = b3[1] - b2[1], apres = b2[3] - b3[3];
    const versPlus = apres >= avant, e0 = versPlus ? b3[3] : b3[1], e1 = versPlus ? b2[3] : b2[1], prof = Math.abs(e1 - e0), sens = versPlus ? 1 : -1;
    const zBloc = zDe(3) - 0.8, zHaut = P.p.niveaux.includes(5) ? zDe(5) + HS : zBloc + 2 * HS, socle = 0.35 * HS;
    const L = b2[2] - b2[0], uc = b2[0] + L * 0.5, demi = Math.max(L * 0.17, 22 / 2);   // ~1/3 de la longueur du P
    const gap = Math.max(5, prof * 0.16), vA = e0 + sens * gap, vB = e0 + sens * prof * 0.82;   // un pas de côté : la passerelle du P3 y mène
    const bout0 = [uc - demi, uc + demi, zBloc + socle * 0.6, zHaut];                    // contre la barre du P : haut et large
    const bout1 = [uc - demi * 0.82, uc + demi * 0.82, zBloc + socle, zBloc + socle + (zHaut - zBloc - socle) * 0.4];   // vers le N : bas
    const c0 = [[bout0[0], vA, bout0[2]], [bout0[1], vA, bout0[2]], [bout0[1], vA, bout0[3]], [bout0[0], vA, bout0[3]]];
    const c1 = [[bout1[0], vB, bout1[2]], [bout1[1], vB, bout1[2]], [bout1[1], vB, bout1[3]], [bout1[0], vB, bout1[3]]];
    const facesN = [
      { p: c0, o: -0.1 }, { p: c1, o: -0.05 },
      { p: [c0[0], c0[1], c1[1], c1[0]], o: -0.35 }, { p: [c0[3], c0[2], c1[2], c1[3]], o: 0.15 },
      { p: [c0[0], c0[3], c1[3], c1[0]], o: -0.2 }, { p: [c0[1], c0[2], c1[2], c1[1]], o: -0.28 },
    ].map(f => ({ ...f, d: profondeur(f.p.reduce((t, q) => t + q[0], 0) / 4, f.p.reduce((t, q) => t + q[1], 0) / 4) }))
      .sort((a, c) => a.d - c.d);
    const sv0 = Math.min(vA, vB), sv1 = Math.max(vA, vB);
    const sx0 = uc - demi * 0.7, sx1 = uc + demi * 0.7, sy0 = sv0 + (sv1 - sv0) * 0.2, sy1 = sv1 - (sv1 - sv0) * 0.15;
    const [lx, ly] = iso(uc, (vA + vB) / 2, zHaut + 4);
    return <>
      {/* la passerelle couverte : on entre au Nile en sortant du hall du niveau 3 du P (Charles, 17/12) */}
      {face(uc - demi * 0.22, Math.min(e0, vA), uc + demi * 0.22, Math.max(e0, vA), zBloc, zBloc + 0.55 * HS, '#7E93A8', 1, '#3A4656')}
      {/* les caissons de verre dépoli sur l'esplanade */}
      {[[uc + demi * 1.4, sy0, 4, (sy1 - sy0) * 0.35], [uc - demi * 1.4 - 4, sy0, 4, (sy1 - sy0) * 0.35], [uc + demi * 1.4, sy1 - (sy1 - sy0) * 0.3, 4, (sy1 - sy0) * 0.3]].map(([a2, b2_, da, db], i) =>
        <g key={`c${i}`}>{face(a2, b2_, a2 + da, b2_ + db, zBloc, zBloc + 0.3 * HS, '#CDE7E4', 0.9, '#9DBDB9')}</g>)}
      {/* le socle vitré, où monte l'eau du remplissage */}
      {zw > 0.01 && face(sx0, sy0, sx1, sy1, zBloc, zBloc + socle * zw, r?.salles ? couleurRemplissage(r) : '#E9EDF2', 0.9)}
      {face(sx0, sy0, sx1, sy1, zBloc, zBloc + socle, '#9FB8C9', 0.3, '#5B6C86')}
      {/* le verre noir, haut contre le P, bas vers le N */}
      {facesN.map((f, i) => <polygon key={`n${i}`} points={pts(f.p.map(q => iso(...q)))} style={{ fill: nuance('#1B2430', f.o), opacity: 0.97, stroke: '#3A4656', strokeWidth: 0.5 }} />)}
      <text x={lx} y={ly} textAnchor="middle" style={{ fill: bat === b.k ? 'var(--cp-orange)' : 'var(--cp-encre)', fontSize: 15 * kE, fontWeight: 700, paintOrder: 'stroke', strokeLinejoin: 'round', stroke: '#fff', strokeWidth: 3 * kE }}>Nile</text>
    </>;
  };
  // Les façades : un bandeau de fenêtres sombre par étage, sur le verre de l'étage — le bâtiment se lit comme un immeuble.
  const bandeau = (x0, y0, x1, y1, z0, z1) => cotes(x0, y0, x1, y1).map(([[ax, ay], [bx, by]], i) => {
    const za = z0 + (z1 - z0) * 0.38, zb = z0 + (z1 - z0) * 0.78;
    return <polygon key={`b${i}`} points={pts([iso(ax, ay, za), iso(bx, by, za), iso(bx, by, zb), iso(ax, ay, zb)])} style={{ fill: '#2B3A4D', opacity: 0.16, pointerEvents: 'none' }} />;
  });
  const nileOrdre = {};
  const dessin = [...tout].sort((a, c) => profondeur(a.u + a.du / 2, a.v + a.dv / 2) - profondeur(c.u + c.du / 2, c.v + c.dv / 2));   // du plus loin au plus près
  return (<div>
    <div className="mb-2">{orbite.boutons}</div>
    <svg ref={refE} {...orbite.surface} viewBox={vb.join(' ')} style={{ maxHeight: resteE }} className="w-full h-auto block mx-auto select-none" role="img" aria-label="Le campus en 3D, à l'implantation réelle : chaque bâtiment, étage par étage, rempli selon ses salles">
      {dessin.map(b => {
        if (b.k === 'Nile' && bats.some(x => x.k === 'P')) return null;   // le Nile se dessine avec le P, sur son esplanade
        if (!b.p) { const [tx, ty] = iso(b.u + b.du / 2, b.v + b.dv / 2, b.haut + 6);
          return <g key={b.k} style={{ pointerEvents: 'none' }}>{face(b.u, b.v, b.u + b.du, b.v + b.dv, 0, b.haut, '#E4E7EC', 0.12, '#B4BECB')}
            <text x={tx} y={ty} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 12 * kE, fontWeight: 700 }}>{b.nom}</text></g>; }
        const niv = [...b.p.niveaux].sort((a, c) => a - c), bas = zDe(niv[0]);
        const [tx, ty] = iso(b.u + b.du / 2, b.v + b.dv / 2, b.haut + 7);
        return (
          <g key={b.k} role="button" tabIndex={0} className="cursor-pointer" onClick={() => onChoisirBat(b.k)}
            onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onChoisirBat(b.k); } }}>
            <title>{`${b.p.nom} — ouvrir ses étages en 3D`}</title>
            {/* le socle : les murs de granit sombre de l'esplanade (photo de Charles, 14/12) */}
            {b.k !== 'Nile' && bas > 0 && face(b.u, b.v, b.u + b.du, b.v + b.dv, 0, bas - 0.4, '#4A505A', 1, '#2E333A')}
            {b.k !== 'Nile' && face(b.u - 1.5, b.v - 1.5, b.u + b.du + 1.5, b.v + b.dv + 1.5, bas - 2, bas, '#C9D2DE', 1, TRAIT)}
            {(() => {
              // LE NILE AVEC LE P (Charles, 14/12 : en tournant, la barre le coupait) : il est sur l'esplanade du P2 ; dessiné après
              // les niveaux 1-2, puis avant ou après la barre selon que l'esplanade est derrière ou devant elle, vue d'où l'on regarde.
              const NB = b.k === 'P' && bats.find(x => x.k === 'Nile'); if (!NB) return null;
              const kN = `Nile|${NB.p.niveaux[0]}`, el = nile(NB, zDe(NB.p.niveaux[0]), rs[kN], kN);
              const bt = n => { const [du, dv, ou, ov] = b.boiteDe(b.p.etages[n], n); return [b.u + ou, b.v + ov, b.u + ou + du, b.v + ov + dv]; };
              const b2 = bt(2), b3 = bt(3), devantBarre = (b2[3] - b3[3] >= b3[1] - b2[1] ? b3[3] + 5 : b3[1] - 5);
              nileOrdre.devant = profondeur((b3[0] + b3[2]) / 2, devantBarre) > profondeur((b3[0] + b3[2]) / 2, (b3[1] + b3[3]) / 2);
              nileOrdre.el = <g key="nile" role="button" tabIndex={0} onClick={ev => { ev.stopPropagation(); onChoisirBat('Nile'); }}><title>Auditoire J. Nile — ouvrir en 3D</title>{el}</g>;
              return null; })()}
            {b.k === 'Nile' ? nile(b, bas, rs[`${b.k}|${niv[0]}`], `${b.k}|${niv[0]}`) : niv.flatMap(n => [b.k === 'P' && n === 3 && nileOrdre.el && !nileOrdre.devant ? nileOrdre.el : null, (() => {
              const [du, dv, ou, ov] = b.boiteDe(b.p.etages[n], n); const x0 = b.u + ou, y0 = b.v + ov, x1 = x0 + du, y1 = y0 + dv;
              const z0 = zDe(n), z1 = z0 + HS - 0.8, k = `${b.k}|${n}`, r = rs[k];
              if (!b.p.etages[n]) return <g key={n}>{face(x0, y0, x1, y1, z0, z1, '#E9EDF2', 0.95, '#B4BECB')}</g>;
              const zw = z0 + (z1 - z0) * (eau[k] || 0);
              return <g key={n}>
                <polygon points={pts([iso(x0, y0, z0), iso(x1, y0, z0), iso(x1, y1, z0), iso(x0, y1, z0)])} style={{ fill: '#F7F9FC', stroke: TRAIT, strokeWidth: 0.5 }} />
                {zw > z0 + 0.05 && face(x0, y0, x1, y1, z0, zw, r.salles ? couleurRemplissage(r) : '#E9EDF2', 0.9)}
                {face(x0, y0, x1, y1, z0, z1, FACADE[b.k]?.[0] || '#C9D0D9', FACADE[b.k]?.[1] ?? 0.26, TRAIT)}
                {bandeau(x0, y0, x1, y1, z0, z1)}
                {bat === b.k && (() => { const [lx, ly] = iso(x1, y1, (z0 + z1) / 2); return <text x={lx + 4} y={ly + 3} style={{ fill: 'var(--cp-encre)', fontSize: 11 * kE, fontWeight: 600, paintOrder: 'stroke', strokeLinejoin: 'round', stroke: '#fff', strokeWidth: 3 * kE }}>{`${n} · ${r.salles ? (r.occupe ? (r.taux == null ? 'occupé' : pctRemplissage(r)) : 'libre') : '—'}`}</text>; })()}
              </g>;
            })()])}
            {b.k === 'P' && nileOrdre.el && nileOrdre.devant ? nileOrdre.el : null}
            {/* le P : la boîte rouge des machines sur le toit, à son extrémité (photos de Charles, 14/12) */}
            {b.k === 'P' && (() => { const nh = Math.max(...b.p.niveaux), [du, dv, ou, ov] = b.boiteDe(b.p.etages[nh], nh), x0 = b.u + ou, y0 = b.v + ov;
              return face(x0 + du * 0.03, y0 + dv * 0.08, x0 + du * 0.17, y0 + dv * 0.92, b.haut + 0.5, b.haut + 0.5 + HS * 0.85, '#C4472C', 1, '#8E2F1B'); })()}
            {b.k !== 'Nile' && <text x={tx} y={ty} textAnchor="middle" style={{ fill: bat === b.k ? 'var(--cp-orange)' : 'var(--cp-encre)', fontSize: 15 * kE, fontWeight: 700, paintOrder: 'stroke', strokeLinejoin: 'round', stroke: '#fff', strokeWidth: 3 * kE }}>{b.k}</text>}
          </g>);
      })}
      {(() => { const [x, y] = iso(-6, (tout.reduce((a, b) => Math.max(a, b.v + b.dv), 0)) + 10, 0); return <g transform={`translate(${x} ${y})`}>
        <text x={0} y={0} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 11 * kE, fontWeight: 600 }}>↑ N</text></g>; })()}
    </svg></div>);
}

/* ─────────────── LE PLAN DU CAMPUS, vu du ciel : on touche un bâtiment, il s'ouvre en couches ─────────────── */
export function PlanCampus({ plans, implantation, indexDe, remplir, bat, onChoisirBat }) {
  const rects = Object.entries(implantation.batiments).filter(([k]) => !LOIN.includes(k)).map(([, r]) => r).concat(Object.values(implantation.contexte || {}).map(c => c.rect));
  const x0 = Math.min(...rects.map(r => r[0])) - 30, y0 = Math.min(...rects.map(r => r[1])) - 30;
  const x1 = Math.max(...rects.map(r => r[0] + r[2])) + 30, y1 = Math.max(...rects.map(r => r[1] + r[3])) + 30;
  const etat = Object.fromEntries(Object.keys(implantation.batiments).filter(k => plans[k] && !LOIN.includes(k)).map(k => {
    const p = plans[k]; const r = p.niveaux.map(n => p.etages[n]).filter(Boolean).map(e => remplissageEtage(e, indexDe, remplir));
    const occ = r.filter(x => x.occupe && x.taux != null);
    const salles = r.reduce((t, x) => t + x.salles, 0), etu = r.reduce((t, x) => t + (x.etudiants || 0), 0);
    const taux = occ.length ? occ.reduce((t, x) => t + x.taux * x.etudiants, 0) / Math.max(1, occ.reduce((t, x) => t + x.etudiants, 0)) : null;
    return [k, { occupe: r.some(x => x.occupe), taux, etudiants: etu, salles }];
  }));
  const px = 100 / implantation.metresParPixel;   // 100 m
  const [refE, kE] = useEchelle([x0, y0, x1 - x0, y1 - y0]);
  const resteE = useResteFenetre(refE);
  return (
    <svg ref={refE} viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} style={{ maxHeight: resteE }} className="w-full h-auto block mx-auto" role="img" aria-label="Le plan du campus : touchez un bâtiment pour l'ouvrir en 3D">
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} style={{ fill: '#EEF1F5' }} />
      {Object.entries(implantation.contexte || {}).map(([k, c]) => { const [x, y, w, h] = c.rect;
        return <g key={k}><rect x={x} y={y} width={w} height={h} style={{ fill: 'none', stroke: '#B4BECB', strokeWidth: 1, strokeDasharray: '4 3' }} />
          <text x={x + w / 2} y={y + h / 2 + 4} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 11 * kE, fontWeight: 600 }}>{c.nom}</text></g>; })}
      {Object.entries(implantation.batiments).filter(([k]) => plans[k] && !LOIN.includes(k)).map(([k, [x, y, w, h]]) => {
        const r = etat[k]; const coul = r.salles ? couleurRemplissage(r) : '#FFFFFF';
        return (
          <g key={k} role="button" tabIndex={0} className="cursor-pointer" onClick={() => onChoisirBat(k)}
            onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onChoisirBat(k); } }}>
            <title>{`${plans[k].nom} — ${r.occupe ? `${r.etudiants} étudiants · ${pctRemplissage(r)}` : 'libre'} — ouvrir en 3D`}</title>
            <rect x={x} y={y} width={w} height={h} style={{ fill: coul, stroke: bat === k ? 'var(--cp-orange)' : 'var(--cp-marine)', strokeWidth: bat === k ? 3.5 : 2, transition: 'fill .5s' }} />
            <text x={x + w / 2} y={y + h / 2 - 2} textAnchor="middle" style={{ fill: 'var(--cp-encre)', fontSize: (w < 35 ? 12 : 15) * kE, fontWeight: 700 }}>{k}</text>
            <text x={x + w / 2} y={y + h / 2 + 12} textAnchor="middle" style={{ fill: 'var(--cp-encre)', fontSize: 11 * kE, fontWeight: 600 }}>{r.salles ? (r.occupe ? (r.taux == null ? 'occupé' : pctRemplissage(r)) : 'libre') : '—'}</text>
          </g>);
      })}
      <g transform={`translate(${x0 + 14} ${y1 - 14})`}>
        <line x1={0} x2={px} y1={0} y2={0} style={{ stroke: 'var(--cp-encre)', strokeWidth: 2 }} />
        <text x={px / 2} y={-5} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 11 * kE, fontWeight: 600 }}>100 m</text>
        <text x={px + 16} y={4} style={{ fill: 'var(--cp-gris)', fontSize: 11 * kE, fontWeight: 600 }}>↑ N</text>
      </g>
    </svg>);
}
