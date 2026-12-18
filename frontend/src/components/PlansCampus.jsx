// Lucie © 2026 Charles Sohet — tous droits réservés. Protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
//
// LES PLANS DU CAMPUS, VIVANTS (Charles, 13 décembre 2026 : « redessiner les plans au format Campus, interactif — un produit magnifique
// pour Vanessa, le Collège et le CA » ; modèle « Campus » retenu). Un bâtiment, un étage, le plan fidèle (murs, portes, fenêtres,
// escaliers) ; chaque local se colore par type ou par occupation au créneau choisi, lue dans la simulation (l'horaire réel) ;
// la fiche du local dit ses places, sa semaine et ses cours. Les étages pas encore redessinés le disent.
// LE REMPLISSAGE (13/12/2026) : un troisième mode colore chaque salle selon étudiants ÷ places, l'eau monte dans la salle comme une
// jauge (au créneau, sur la journée ou sur la semaine) ; deux vues de plus : le bâtiment en élévation, et en 3D (PlansVolumes.jsx).
import { useEffect, useMemo, useRef, useState } from 'react';
import { releveDOrigine, PLANS, TYPES_LOCAL, COULEUR_TYPE, TYPE_FONCE, IMPLANTATION, codeLocal, codeDeLaSalle, pAvecLeNile } from '../lib/plansCampus';
import { remplissageCreneau, remplissageCumule, remplissageSemaine, couleurRemplissage, pctRemplissage, surcharge, COULEURS_REMPLISSAGE, LIBELLES_REMPLISSAGE } from '../lib/remplissage';
import { Elevation, Vue3D, Campus3D, PlanCampus, useLisse, useResteFenetre } from './PlansVolumes.jsx';
import { sectionBlocDe } from '../lib/statsSalles.js';
import { couleurCursus } from '../lib/teinteCours.js';
import { proposerSessionJanvier, locauxExamen } from '../lib/sessionJanvier.js';
import './campus.css';

/** La formation d'Hyperplanning en badges (Charles, 14/12) : la section, le bloc (l'année), puis le nombre d'étudiants. */
function BadgesCours({ form, eff, petit = false }) {
  const parts = [...new Set(String(form || '').split(/\s*\+\s*|,\s*(?=[A-Za-zÀ-ÿ])/).map(x => x.trim()).filter(Boolean))];
  const vus = new Set();
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-middle">
      {parts.map(p0 => { const { section, bloc } = sectionBlocDe(p0); const k = `${section}|${bloc}`; if (vus.has(k)) return null; vus.add(k); return (
        <span key={k} className={`inline-flex items-center font-semibold leading-none ${petit ? 'text-[10px]' : 'text-mention'}`}>
          <span className={`${petit ? 'px-1 py-0.5' : 'px-1.5 py-1'} text-white`} style={{ background: couleurCursus(p0) }}>{section}</span>
          {bloc && <span className={`${petit ? 'px-1 py-0.5' : 'px-1.5 py-1'} border`} style={{ borderColor: couleurCursus(p0), color: 'var(--cp-encre)' }}>{bloc}</span>}
        </span>); })}
      {(!petit || eff) && <span className={`${petit ? 'px-1 py-0.5 text-[10px]' : 'px-1.5 py-1 text-mention'} font-semibold leading-none border`} style={{ borderColor: 'var(--cp-filet)', color: 'var(--cp-encre)' }}>{eff ? `${eff} étud.` : 'effectif inconnu'}</span>}
    </span>);
}

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];
const PLAGES = ['8 h – 10 h', '10 h 15 – 12 h 15', '13 h 15 – 15 h 15', '15 h 30 – 17 h 30', '17 h 45 – 21 h 30'];
const COUL_NIV = ['#6B7A90', '#EEA83B', '#4AA8DE', '#23406B', '#3C93CE', '#8E3A8F', '#6AA843', '#D2334A'];

function Porte({ l, k = 1 }) {
  const [c, p] = l[9] || []; if (!c) return null;
  const [x, y, w, h] = [l[4], l[5], l[6], l[7]]; const L = Math.min(22 * k, (c === 'b' || c === 'h' ? w : h) * 0.4);
  let px, py, d, v;
  if (c === 'b') { px = x + w * p; py = y + h; v = [px, py, px + L, py]; d = `M${px} ${py} L${px} ${py - L} A${L} ${L} 0 0 1 ${px + L} ${py}`; }
  else if (c === 'h') { px = x + w * p - L / 2; py = y; v = [px, py, px + L, py]; d = `M${px} ${py} L${px} ${py + L} A${L} ${L} 0 0 0 ${px + L} ${py}`; }
  else if (c === 'd') { px = x + w; py = y + h * p - L / 2; v = [px, py, px, py + L]; d = `M${px} ${py} L${px - L} ${py} A${L} ${L} 0 0 0 ${px} ${py + L}`; }
  else { px = x; py = y + h * p - L / 2; v = [px, py, px, py + L]; d = `M${px} ${py} L${px + L} ${py} A${L} ${L} 0 0 1 ${px} ${py + L}`; }
  return <><line x1={v[0]} y1={v[1]} x2={v[2]} y2={v[3]} style={{ stroke: 'var(--cp-pale)', strokeWidth: 3 * k }} /><path d={d} style={{ stroke: '#5b6c86', strokeWidth: 1 * k, fill: 'none' }} /></>;
}

function Escalier({ e }) {
  const [x, y, w, h] = e, n = 7;
  return <g><rect x={x} y={y} width={w} height={h} style={{ fill: '#fff', stroke: '#5b6c86', strokeWidth: 2 }} />
    {Array.from({ length: n - 1 }, (_, i) => <line key={i} x1={x} x2={x + w} y1={y + h * (i + 1) / n} y2={y + h * (i + 1) / n} style={{ stroke: '#5b6c86', strokeWidth: 1 }} />)}
    <path d={`M${x + w / 2} ${y + h - 6} V${y + 10}`} style={{ stroke: '#5b6c86', strokeWidth: 1.5, fill: 'none' }} markerEnd="url(#plan-fleche)" /></g>;
}

/** Un occupant porte des index dans `D.noms` (les cours) ou les textes eux-mêmes (les examens). */
const nomOcc = (D, v) => (typeof v === 'number' ? D?.noms?.[v] : v) || '';
const BLOCS = [[480, 600], [615, 735], [795, 915], [930, 1050], [1065, 1290]];
/** MAINTENANT, dans la simulation : la semaine qui contient aujourd'hui, le jour, le créneau en cours (ou le prochain). */
function maintenant(D, quand = new Date()) {
  const sem = (D?.semaines || []).find(s => { if (!s.lundi) return false; const l = new Date(`${s.lundi}T00:00:00`); const d = (quand - l) / 864e5; return d >= 0 && d < 7; });
  const j = (quand.getDay() + 6) % 7;
  const m = quand.getHours() * 60 + quand.getMinutes();
  const b = BLOCS.findIndex(([, z]) => m < z);
  return { w: sem?.w ?? null, j, b: b < 0 ? 4 : b, dansPeriode: !!sem && j < 5, apres: b < 0 };
}
/** Le bâtiment et le niveau d'un nom de salle : « P2.210 … » → P, 2 ; le Nile au P2 ; Wybran au Tc1. */
/** L'ordre des bâtiments, comme sur le terrain : P à gauche, le Nile au milieu, N à droite ; puis R et le Wybran. */
const ORDRE_BATIMENTS = ['P', 'Nile', 'N', 'R', 'Tc'];
function placeDe(nom, code = codeLocal(nom)) {
  const c = code;
  if (c && c.startsWith('A')) return { bat: 'Nile', niv: 3, code: c };   // les locaux du Nile : « A 0.06 »
  if (c) { const m = /^(P|R|Tc|N)(\d)/.exec(c); return { bat: m[1], niv: Number(m[2]), code: c }; }
  if (/nile/i.test(nom)) return { bat: 'Nile', niv: 3, code: null };   // collé au P, on y entre par le niveau 3
  if (/h[ôo]pital|auditoire\s+wybran/i.test(nom)) return { bat: 'HUB', niv: 0, code: null };   // l'auditoire Wybran est à l'hôpital (HUB), pas au Wybran (Charles, 14/12)
  if (/wybran/i.test(nom)) return { bat: 'Tc', niv: 1, code: null };
  if (/^hub/i.test(nom)) return { bat: 'HUB', niv: 0, code: null };
  return { bat: 'Autres', niv: 0, code: null };
}

function avecExamens(D) {
  if (!D?.examens?.lignes?.length || !D.salles) return D;
  const P = proposerSessionJanvier(D); if (!P) return D;
  const salleDe = new Map(locauxExamen(D).map(l => [l.nom, l.salle]));
  // Un local d'examen se retrouve dans les salles de l'horaire par son nom (« P2 524 » = « P2 524 Aud. ») ; un local que l'horaire des
  // cours ne connaît pas (le Nile, une salle sans cours) s'y ajoute : il se colore aussi sur le plan.
  const salles = [...D.salles];
  const idx = new Map(salles.map((x, i) => [x[0], i]));
  const norme = x => String(x || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const placesDe = new Map(locauxExamen(D).map(r => [norme(r.nom), r.p1 || 0]));
  const trouver = nom => {
    let i = idx.get(salleDe.get(nom) || nom); if (i != null) return i;
    const n = norme(nom); i = salles.findIndex(x => norme(x[0]) === n || norme(x[0]).startsWith(`${n} `));
    if (i < 0) { i = salles.length; salles.push([String(nom).replace(/\*/g, '').trim(), placesDe.get(n) || 0, 1, 0]); }
    idx.set(nom, i); return i;
  };
  const lundiDe = d => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const lundis = [...new Set(D.examens.lignes.map(l => l.date).filter(Boolean).map(lundiDe))].sort()
    .filter(lu => !(D.semaines || []).some(s => s.lundi === lu));
  if (!lundis.length) return D;
  const wDe = new Map(lundis.map((lu, k) => [lu, 1000 + k]));
  const slots = { ...D.slots };
  for (const l of D.examens.lignes) {
    const r = P.parLigne.get(l.ri); if (!r?.locaux?.length || !l.date) continue;
    const jj = (new Date(`${l.date}T12:00:00Z`).getUTCDay() + 6) % 7; if (jj > 4) continue;
    const w = wDe.get(lundiDe(l.date)); if (w == null) continue;
    BLOCS.forEach(([a, z], bb) => {
      const m = Math.min(l.h2, z) - Math.max(l.h1, a); if (m <= 0) return;
      for (const [nom, n] of r.locaux) {
        const i = trouver(nom);
        (slots[`${w}-${jj}-${bb}`] ??= []).push([i, l.intitule, `${l.section || ''}${l.annee ? ` ${l.annee}` : ''}`.trim(), n ?? null, 0, l.ri, m]);
      }
    });
  }
  return { ...D, salles, slots, semaines: [...(D.semaines || []), ...lundis.map(lu => ({ w: wDe.get(lu), lundi: lu, examens: true }))] };
}

export default function PlansCampus({ D: Dcours, locaux: locauxLucie = [], onAgenda = null, onRenommer = null, vue: vueImposee = null, onVue = null, devant = null, aller = null, modeInitial = 'vie' }) {
  // LES SEMAINES D'EXAMENS OCCUPENT LES LOCAUX (Charles, 14/12 : « pourquoi les examens n'occupent pas les locaux ? ») : chaque
  // semaine qui porte des épreuves de la session devient une semaine de la simulation (w = 1000 + rang), ses créneaux remplis par les
  // locaux que la session propose (retouches et locaux du fichier compris) ; un écrit compte ses étudiants, un oral ou un cours aussi.
  const D = useMemo(() => avecExamens(Dcours), [Dcours]);
  const [vueLibre, setVueLibre] = useState('plat');
  const vue = vueImposee || vueLibre; const setVue = v => (onVue ? onVue(v) : setVueLibre(v));   // « À plat » : tout le campus, ce qui est libre ; « Les plans » : un étage dessiné
  const [platChoisi, setPlatChoisi] = useState(null);
  const [bat, setBat] = useState('R');
  const [niv, setNiv] = useState(3);
  const [mode, setMode] = useState(modeInitial);
  // Un occupant porte des index dans `D.noms` (les cours) ou les textes eux-mêmes (les examens).
  const nomDe = v => nomOcc(D, v);
  const [portee, setPortee] = useState('creneau');   // le remplissage : au créneau, sur la journée, sur la semaine
  const [vue3d, setVue3d] = useState('plan');         // la 3D : le plan du campus (vu du ciel), le campus en volume, ou un bâtiment ouvert
  const [choisi, setChoisi] = useState(null);
  const [cible, setCible] = useState(null);
  const W = useMemo(() => (D?.semaines || []).map(s => s.w), [D]);
  const [w, setW] = useState(null);
  const [j, setJ] = useState(0);
  const [b, setB] = useState(1);
  const [jeu, setJeu] = useState(false);
  const allerMaintenant = () => { const n = maintenant(D); if (n.w != null) setW(n.w); setJ(Math.min(n.j, 4)); setB(n.b); };
  useEffect(() => { if (w == null && W.length) { const n = maintenant(D); if (n.w != null) { setW(n.w); setJ(Math.min(n.j, 4)); setB(n.b); } else setW(W[Math.min(4, W.length - 1)]); } }, [W, w]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ALLER À UN MOMENT D'EXAMEN (la session en images d'un scénario) : sa semaine, son jour, son créneau, et l'étage de son local.
  const cleAller = aller ? `${aller.date}|${aller.h1}|${aller.local || ''}` : '';
  useEffect(() => {
    if (!aller?.date || !D?.semaines) return;
    const x = new Date(`${aller.date}T12:00:00Z`), jj = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - jj);
    const lu = x.toISOString().slice(0, 10), s = D.semaines.find(z => z.lundi === lu);
    if (s) setW(s.w); if (jj <= 4) setJ(jj);
    const bb = BLOCS.findIndex(([a, z]) => aller.h1 >= a - 15 && aller.h1 < z); if (bb >= 0) setB(bb);
    const c = /nile/i.test(aller.local || '') ? 'P3.0' : codeLocal(aller.local || '');
    const m = c && /^([A-Za-z]+)(\d)/.exec(c); if (m) { setBat(m[1] === 'TC' ? 'Tc' : m[1]); setNiv(Number(m[2])); }
    setCible(aller.local || null);
  }, [cleAller, D]);   // eslint-disable-line react-hooks/exhaustive-deps
  const now = maintenant(D);
  const estMaintenant = now.dansPeriode && now.w === w && now.j === j && now.b === b;
  // Le défilé : créneau après créneau, jour après jour.
  useEffect(() => {
    if (!jeu) return undefined;
    const t = setInterval(() => setB(x => { if (x < 4) return x + 1; setJ(y => (y + 1) % 5); return 0; }), 900);
    return () => clearInterval(t);
  }, [jeu]);

  // Le local de l'horaire qui porte le code d'un local du plan.
  const fiches = useMemo(() => new Map((locauxLucie || []).map(x => [x.nom, x])), [locauxLucie]);
  const codeDe = useMemo(() => nom => codeDeLaSalle(nom, fiches.get(nom)), [fiches]);
  const parCode = useMemo(() => { const m = new Map(); (D?.salles || []).forEach((s, i) => { const c = codeDeLaSalle(s[0], fiches.get(s[0])); if (c && !m.has(c)) m.set(c, i); }); return m; }, [D, fiches]);
  const indexDe = code => parCode.get(codeLocal(code));
  const occupant = (i, ww, jj, bb) => (i == null ? null : (D?.slots?.[`${ww}-${jj}-${bb}`] || []).find(x => x[0] === i) || null);

  // Le Nile s'ouvre avec le P (on y entre par le niveau 3 du P) : choisir « Nile » ouvre le P3, où il est dessiné, relié par la passerelle.
  useEffect(() => { if (bat === 'Nile') { setBat('P'); setNiv(3); } }, [bat]);
  const cleNile = (PLANS.Nile?.etages?.[3]?.locaux || []).map(l => `${l[1]}|${l[3]}|${l[8]}`).join(';');
  const planP = useMemo(() => pAvecLeNile(), [cleNile]);   // eslint-disable-line react-hooks/exhaustive-deps
  const plan = bat === 'P' || bat === 'Nile' ? planP : PLANS[bat], etage = plan?.etages?.[niv];
  const locaux = etage?.locaux || [];
  // Le local demandé, choisi sur son étage dès que l'étage est dessiné.
  useEffect(() => {
    if (!cible) return;
    const code = /nile/i.test(cible) ? null : codeLocal(codeDeLaSalle(cible, null) || cible);
    const l = locaux.find(x => (code && codeLocal(x[0]) === code) || (/nile/i.test(cible) && /aud/i.test(x[1] || '') && /^A/.test(x[0])));
    if (l) setChoisi(l[0]);
  }, [cible, locaux]);   // eslint-disable-line react-hooks/exhaustive-deps
  // L'ÉCHELLE À L'ÉCRAN : k = unités du plan par pixel affiché ; un texte de 14 * k fait 14 px quelle que soit la forme de l'étage.
  const refSvg = useRef(null);
  // TOUT SUR UNE PAGE (Charles, 14/12) : le plan s'arrête assez haut pour que sa légende reste visible ; la fiche descend jusqu'au bas.
  const restePlan = useResteFenetre(refSvg, 125);
  const refFiche = useRef(null);
  const resteFiche = useResteFenetre(refFiche, 20, 200, choisi);
  const [taillePx, setTaillePx] = useState([900, 600]);
  useEffect(() => {
    const el = refSvg.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); if (r.width > 50 && r.height > 30) setTaillePx(t => (Math.abs(t[0] - r.width) > 2 || Math.abs(t[1] - r.height) > 2 ? [r.width, r.height] : t)); });
    ro.observe(el); return () => ro.disconnect();
  });
  const [vx, vy, vw, vh] = etage ? String(etage.vue).split(' ').map(Number) : [0, 0, 580, 580];
  const k = etage ? Math.max(vw / taillePx[0], vh / taillePx[1]) : 1;
  const allonge = etage && vw / vh > 1.7;   // un étage tout en longueur : la fiche passe dessous
  /** Un texte qui tient dans la largeur donnée (unités du plan), raccourci au besoin ; null s'il ne tient pas du tout. */
  const tient = (t, px, max) => {
    t = String(t || ''); if (!t) return null;
    const n = Math.floor(max / (px * k * 0.6));
    if (n >= t.length) return t;
    return n >= 4 ? `${t.slice(0, n - 1)}…` : null;
  };
  const choix = locaux.find(l => l[0] === choisi) || locaux.find(l => indexDe(l[0]) != null) || locaux[0];
  const occupantsIci = locaux.map(l => occupant(indexDe(l[0]), w, j, b));
  // Tous les groupes présents ensemble comptent (une salle partagée par deux groupes au même créneau).
  const presents = locaux.reduce((t, l) => { const i = indexDe(l[0]); return i == null ? t : t + (D?.slots?.[`${w}-${j}-${b}`] || []).filter(x => x[0] === i).reduce((u, x) => u + (x[3] || 0), 0); }, 0);
  const salles = locaux.filter(l => indexDe(l[0]) != null || ['salle', 'aud', 'labo'].includes(l[3]));
  const libres = salles.filter(l => !occupant(indexDe(l[0]), w, j, b)).length;
  const lundi = D?.semaines?.find(s => s.w === w)?.lundi;

  /** Le remplissage d'un local du plan, à la portée choisie. */
  const placesDe = (l, i) => (i != null ? D.salles[i][1] : null) ?? (l[8] || null);
  const remplir = l => {
    const i = indexDe(l[0]), places = placesDe(l, i);
    if (portee === 'creneau') return remplissageCreneau(D, i, places, w, j, b);
    if (portee === 'jour') return remplissageCumule(PLAGES.map((_, bb) => remplissageCreneau(D, i, places, w, j, bb)), places);
    return remplissageSemaine(D, i, places, w).semaine;
  };
  const remplisIci = locaux.map(l => (indexDe(l[0]) != null || ['salle', 'aud', 'labo'].includes(l[3]) ? remplir(l) : null));
  const eauPlan = useLisse(Object.fromEntries(locaux.map((l, n) => [l[0], remplisIci[n]?.occupe ? (remplisIci[n].taux == null ? 1 : Math.min(remplisIci[n].taux, 1)) : 0])));
  const auRemplissage = vue === 'elevation' || vue === '3d' || (vue === 'plans' && mode === 'remplissage');
  const choisirDansVolume = (n, code) => { setNiv(n); setChoisi(code); };
  const couleur = (l, o) => {
    if (mode === 'type') return COULEUR_TYPE[l[3]];
    if (mode === 'remplissage') return indexDe(l[0]) == null && !['salle', 'aud', 'labo'].includes(l[3]) ? COULEUR_TYPE[l[3]] : '#fff';
    if (indexDe(l[0]) == null && !['salle', 'aud', 'labo'].includes(l[3])) return COULEUR_TYPE[l[3]];
    if (mode === 'cours') return o ? couleurCursus(nomDe(o[2])) : '#fff';
    return o ? 'var(--cp-rouge)' : 'var(--cp-vert)';
  };

  /** Le choix du bâtiment et de l'étage : en ligne dans la barre, ou en colonne à gauche de la 3D (les étages empilés, le plus haut en haut). */
  const choixBatNiv = colonne => <>
    <div className={colonne ? 'grid grid-cols-2 gap-1' : 'flex gap-1.5'} role="group" aria-label="Bâtiment">
      {ORDRE_BATIMENTS.filter(k => PLANS[k] && k !== 'Nile').map(k => <button key={k} type="button" aria-pressed={bat === k} onClick={() => { setBat(k); const n = Object.keys(PLANS[k].etages)[0]; setNiv(Number(n ?? PLANS[k].niveaux[0])); setChoisi(null); }}
        className={`${colonne ? 'h-8 text-second' : 'min-w-9 px-2 h-9 text-sm font-semibold'} ${colonne ? 'font-black' : ''} border`} style={bat === k ? { background: 'var(--cp-marine)', color: '#fff', borderColor: 'var(--cp-marine)' } : { background: '#fff', borderColor: 'var(--cp-filet)', color: 'var(--cp-encre)' }}>{k}</button>)}
    </div>
    <div className={colonne ? 'flex flex-col-reverse gap-1 items-stretch' : 'flex gap-1'} role="group" aria-label="Niveau">
      {plan.niveaux.map(n => <button key={n} type="button" aria-pressed={niv === n} onClick={() => { setNiv(n); setChoisi(null); }} title={plan.etages[n] ? `Niveau ${n}` : `Niveau ${n} — à redessiner`}
        className={`${colonne ? 'h-7 w-full text-left px-2 text-mention' : 'w-9 h-9 text-sm font-semibold'} ${colonne ? 'font-black' : ''} text-white`} style={{ background: COUL_NIV[n], opacity: plan.etages[n] ? 1 : 0.35, outline: niv === n ? '3px solid var(--cp-encre)' : undefined, outlineOffset: 2 }}>{colonne ? `Niv. ${n}` : n}</button>)}
    </div>
  </>;
  /** La colonne de gauche des plans (Charles, 14/12 : « que tout tienne en une page… en mode vertical pour le choix ») :
   *  le bâtiment, ses étages empilés (le plus haut en haut), puis les couleurs. */
  const colonnePlans = (
    <div className="flex flex-col gap-3">
      {choixBatNiv(true)}
      <div className="flex flex-col gap-1 text-second" role="group" aria-label="Couleurs">
        <span className="text-mention font-semibold uppercase tracking-wide" style={{ color: 'var(--cp-gris)' }}>Couleurs</span>
        {[['vie', 'Libre', 'Occupé / libre'], ['cours', 'Cours', 'Par cours : la couleur de la section'], ['remplissage', 'Rempli', 'Remplissage : étudiants ÷ places'], ['type', 'Type', 'Par type de local']].map(([v, t, aide]) => (
          <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)} title={aide} className="h-7 px-2 text-left border text-mention"
            style={mode === v ? { background: '#fff', borderColor: 'var(--cp-marine)', color: 'var(--cp-encre)', fontWeight: 700 } : { background: 'transparent', borderColor: 'var(--cp-filet)', color: 'var(--cp-gris)' }}>{t}</button>))}
      </div>
    </div>);
  return (
    <div className="campus space-y-3">
      {/* UNE SEULE LIGNE (Charles, 14/12 : « tout sur une ligne pour gagner de l'espace ») : la vue, ses choix, puis le temps. */}
      <div className="flex flex-wrap items-center gap-2">
        {devant}
        {!vueImposee && <div className="segments" role="group" aria-label="À plat ou plans">
          <button type="button" aria-pressed={vue === 'plat'} onClick={() => setVue('plat')}>À plat : ce qui est libre</button>
          <button type="button" aria-pressed={vue === 'plans'} onClick={() => setVue('plans')}>Les plans</button>
          <button type="button" aria-pressed={vue === 'elevation'} onClick={() => setVue('elevation')}>En élévation</button>
          <button type="button" aria-pressed={vue === '3d'} onClick={() => setVue('3d')}>En 3D</button>
        </div>}
        {vue === '3d' && <div className="segments" role="group" aria-label="Le campus ou un bâtiment">
          <button type="button" aria-pressed={vue3d === 'plan'} onClick={() => setVue3d('plan')}>Plan du campus</button>
          <button type="button" aria-pressed={vue3d === 'campus'} onClick={() => setVue3d('campus')}>Campus en volume</button>
          <button type="button" aria-pressed={vue3d === 'batiment'} onClick={() => setVue3d('batiment')}>Un bâtiment</button>
        </div>}
        {vue === 'elevation' && choixBatNiv(false)}
        {auRemplissage && <div className="segments" role="group" aria-label="Remplissage : sur quelle durée">
          {[['creneau', 'Au créneau'], ['jour', 'La journée'], ['semaine', 'La semaine']].map(([v, t]) => <button key={v} type="button" aria-pressed={portee === v} onClick={() => setPortee(v)}>{t}</button>)}
        </div>}
        <button type="button" onClick={() => { if (mode === 'type') setMode('vie'); setJeu(x => !x); }} aria-label={jeu ? 'Arrêter le défilé' : 'Faire défiler la semaine'}
                className="w-9 h-9 text-white font-black" style={{ background: 'var(--cp-marine)' }}>{jeu ? '❚❚' : '▶'}</button>
              <div className="segments" role="group" aria-label="Jour">{JOURS.map((x, i) => <button key={x} type="button" aria-pressed={j === i} onClick={() => setJ(i)}>{x.slice(0, 3)}</button>)}</div>
              <div className="segments" role="group" aria-label="Créneau">{PLAGES.map((x, i) => <button key={x} type="button" aria-pressed={b === i} onClick={() => setB(i)}>{x.split(' – ')[0]}</button>)}</div>
              <button type="button" className="bouton controle" onClick={allerMaintenant} disabled={!now.dansPeriode} title={now.dansPeriode ? 'Le créneau en cours' : 'Aujourd’hui n’est pas dans la période de l’horaire'}
                style={estMaintenant ? { background: 'var(--cp-orange)', color: '#fff', borderColor: 'var(--cp-orange)', boxShadow: 'none' } : undefined}>● Maintenant</button>
              {vue === 'plans' && etage && <span className="text-second ml-auto" style={{ color: 'var(--cp-gris)' }}><b className="text-base" style={{ color: 'var(--cp-encre)' }}>{presents}</b> étudiants à l’étage · {libres}/{salles.length} salles libres</span>}
            </div>

      {W.length > 1 && <FriseSemaines D={D} w={w} onW={setW} />}

      {vue === 'plat' && <APlat D={D} locaux={locauxLucie} codeDe={codeDe} w={w} j={j} b={b} occupant={occupant} choisi={platChoisi} onChoisir={k => {
        const pl = placeDe(k, codeDe(k)); const e = PLANS[pl.bat]?.etages?.[pl.niv];
        const ici = e && pl.code ? e.locaux.find(l => codeLocal(l[0]) === pl.code) : null;
        if (ici) { setBat(pl.bat); setNiv(pl.niv); setChoisi(ici[0]); setVue('plans'); } else setPlatChoisi(k);
      }} onAgenda={onAgenda} />}

      {vue === 'plans' && (!etage ? (
        <div className="carte p-10 text-center" style={{ color: 'var(--cp-gris)' }}>
          <div className="text-xl font-black" style={{ color: 'var(--cp-encre)' }}>{plan.nom} · niveau {niv}</div>
          Le plan de cet étage est reçu ; il sera redessiné comme R1 et R3.
        </div>
      ) : (
        <div className={`grid gap-3 items-start lg:grid-cols-[5.5rem_minmax(0,1fr)] ${allonge || !choix ? '' : 'xl:grid-cols-[5.5rem_minmax(0,1fr)_18rem]'}`}>
          {colonnePlans}
          <div className="carte p-3 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 mb-1">
              <b className="text-lg">{plan.nom} · niveau {niv}</b>
              <span className="text-second" style={{ color: 'var(--cp-gris)' }}>{locaux.length} locaux · {salles.length} salles de cours</span>
            </div>
            <svg ref={refSvg} viewBox={etage.vue} style={{ maxHeight: restePlan }} className="w-full h-auto block mx-auto" role="img" aria-label={`Plan du ${plan.nom}, niveau ${niv}`}>
              <defs><marker id="plan-fleche" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" style={{ fill: '#5b6c86' }} /></marker>
                <pattern id="plan-hach" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" style={{ stroke: '#5b6c86', strokeWidth: 1, opacity: 0.35 }} /></pattern></defs>
              {etage.terrasse && <g><rect x={etage.terrasse[0]} y={etage.terrasse[1]} width={etage.terrasse[2]} height={etage.terrasse[3]} style={{ fill: 'var(--cp-pale)', stroke: '#5b6c86', strokeWidth: 2 }} />
                <text x={etage.terrasse[0] + etage.terrasse[2] / 2} y={etage.terrasse[1] + 31} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 10 * k, fontWeight: 800, letterSpacing: '.06em' }}>TERRASSE</text></g>}
              <rect x={etage.contour[0]} y={etage.contour[1]} width={etage.contour[2]} height={etage.contour[3]} style={{ fill: 'var(--cp-pale)' }} />
              {(etage.annexes || []).map(a => <rect key={a.nom} x={a.contour[0]} y={a.contour[1]} width={a.contour[2]} height={a.contour[3]} style={{ fill: 'var(--cp-pale)' }} />)}
              {etage.coeur.filter(c => !(etage.sanitaires && c.t.some(t => /^sanitaires$/i.test(t)) && Math.abs(c.x - etage.sanitaires[0]) < 5 && Math.abs(c.y - etage.sanitaires[1]) < 5)).map((c, i) => <g key={i}><rect x={c.x} y={c.y} width={c.l} height={c.h} style={{ fill: '#E6EBF2', stroke: '#5b6c86', strokeWidth: 1.5 * k }} />
                {c.t.filter(t => !/sans code|\?/i.test(t)).slice(0, Math.max(0, Math.floor(c.h / (15 * k)))).map((t, n, tt) => { const x = tient(t.toUpperCase(), 10, c.l - 8 * k); return x && <text key={n} x={c.x + c.l / 2} y={c.y + c.h / 2 + (n - (tt.length - 1) / 2) * 14 * k + 4 * k} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 10 * k, fontWeight: 800, letterSpacing: '.06em' }}>{x}</text>; })}</g>)}
              {(etage.escaliers || []).map((e, i) => <Escalier key={i} e={e} />)}
              {etage.ascenseur && <g><rect x={etage.ascenseur[0]} y={etage.ascenseur[1]} width={etage.ascenseur[2]} height={etage.ascenseur[3]} style={{ fill: '#fff', stroke: '#5b6c86', strokeWidth: 2 }} />
                <path d={`M${etage.ascenseur[0]} ${etage.ascenseur[1]} l${etage.ascenseur[2]} ${etage.ascenseur[3]} m0 ${-etage.ascenseur[3]} l${-etage.ascenseur[2]} ${etage.ascenseur[3]}`} style={{ stroke: '#5b6c86', strokeWidth: 1.5 }} /></g>}
              {etage.sanitaires && <g><rect x={etage.sanitaires[0]} y={etage.sanitaires[1]} width={etage.sanitaires[2]} height={etage.sanitaires[3]} style={{ fill: 'url(#plan-hach)', stroke: '#5b6c86', strokeWidth: 2 }} />
                <text x={etage.sanitaires[0] + etage.sanitaires[2] / 2} y={etage.sanitaires[1] + etage.sanitaires[3] / 2 + 4 * k} textAnchor="middle" style={{ fill: 'var(--cp-gris)', fontSize: 10 * k, fontWeight: 800 }}>{tient('SANITAIRES', 10, etage.sanitaires[2] - 6 * k)}</text></g>}
              {locaux.map((l, n) => {
                const o = occupantsIci[n], rp = remplisIci[n], fonce = mode === 'cours' ? !!o : mode === 'vie' ? (o || indexDe(l[0]) != null || ['salle', 'aud', 'labo'].includes(l[3])) : mode === 'remplissage' ? false : TYPE_FONCE[l[3]];
                const largeTexte = l[6] - 16 * k, petit = l[6] < 90 * k || l[7] < 58 * k, ici = choix?.[0] === l[0];
                const encre = fonce ? '#fff' : 'var(--cp-encre)';
                return (
                  <g key={l[0]} role="button" tabIndex={0} aria-label={`${l[0]} ${l[1]}`} className="cursor-pointer" onClick={() => setChoisi(l[0])}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setChoisi(l[0]); } }}>
                    <title>{`${l[0]} · ${l[1]}${o ? ` — ${nomDe(o[1])} (${nomDe(o[2])})` : ''}`}</title>
                    <rect x={l[4]} y={l[5]} width={l[6]} height={l[7]} style={{ fill: couleur(l, o), stroke: '#5b6c86', strokeWidth: 1.5 * k, transition: 'fill .5s' }} />
                    {mode === 'remplissage' && rp && (eauPlan[l[0]] || 0) > 0.002 && <rect x={l[4] + 0.75 * k} width={l[6] - 1.5 * k} y={l[5] + l[7] - 0.75 * k - (l[7] - 1.5 * k) * eauPlan[l[0]]} height={(l[7] - 1.5 * k) * eauPlan[l[0]]}
                      style={{ fill: couleurRemplissage(rp), opacity: 0.85 }} />}
                    {ici && <rect x={l[4] + 2.5 * k} y={l[5] + 2.5 * k} width={l[6] - 5 * k} height={l[7] - 5 * k} style={{ fill: 'none', stroke: 'var(--cp-orange)', strokeWidth: 3.5 * k }} />}
                    {petit
                      ? (() => { const c = tient(mode === 'remplissage' && rp?.occupe ? pctRemplissage(rp) : l[0].replace(/^[A-Za-z]+\.\d\./, ''), 11, l[6] - 4 * k); return c && l[7] > 13 * k && <text x={l[4] + l[6] / 2} y={l[5] + l[7] / 2 + 4 * k} textAnchor="middle" style={{ fill: encre, fontSize: 11 * k, fontWeight: 800 }}>{c}</text>; })()
                      : <>
                        <text x={l[4] + 8 * k} y={l[5] + 20 * k} style={{ fill: encre, fontSize: 14 * k, fontWeight: 900 }}>{tient(l[0], 14, largeTexte)}</text>
                        {l[7] > 40 * k && <text x={l[4] + 8 * k} y={l[5] + 36 * k} style={{ fill: encre, fontSize: 11 * k, fontWeight: 600 }}>{tient(l[1], 11, largeTexte)}</text>}
                        {l[7] > 56 * k && <text x={l[4] + 8 * k} y={l[5] + 51 * k} style={{ fill: encre, fontSize: 10.5 * k, opacity: 0.85 }}>{tient([l[2] ? `${l[2]} m²` : '', l[8] ? `${l[8]} places` : ''].filter(Boolean).join(' · '), 10.5, largeTexte)}</text>}
                        {mode === 'remplissage' && rp && l[7] > 74 * k && <text x={l[4] + 8 * k} y={l[5] + 67 * k} style={{ fill: encre, fontSize: 12 * k, fontWeight: 900 }}>{tient(rp.occupe ? `${pctRemplissage(rp)} · ${rp.etudiants}/${rp.places ?? '?'}${surcharge(rp) ? ' ⚠' : ''}` : 'libre', 12, largeTexte)}</text>}
                        {(mode === 'vie' || mode === 'cours') && o && l[7] > 74 * k && <text x={l[4] + 8 * k} y={l[5] + 67 * k} style={{ fill: encre, fontSize: 10.5 * k, fontWeight: 700 }}>{tient(nomDe(o[2]), 10.5, largeTexte)}</text>}
                      </>}
                    <Porte l={l} k={k} />
                  </g>);
              })}
              <rect x={etage.contour[0]} y={etage.contour[1]} width={etage.contour[2]} height={etage.contour[3]} style={{ fill: 'none', stroke: 'var(--cp-encre)', strokeWidth: 6 * k }} />
              {(etage.annexes || []).map(a => <g key={a.nom}>
                <rect x={a.contour[0]} y={a.contour[1]} width={a.contour[2]} height={a.contour[3]} style={{ fill: 'none', stroke: 'var(--cp-encre)', strokeWidth: 6 * k }} />
                <rect x={a.passerelle[0]} y={a.passerelle[1]} width={a.passerelle[2]} height={a.passerelle[3]} style={{ fill: 'none', stroke: 'var(--cp-encre)', strokeWidth: 3 * k }} />
                <text x={a.contour[0] + a.contour[2] / 2} y={a.contour[1] + a.contour[3] + 22 * k} textAnchor="middle" style={{ fill: 'var(--cp-encre)', fontSize: 13 * k, fontWeight: 900 }}>{a.nom}</text></g>)}
              {[etage.contour[1], etage.contour[1] + etage.contour[3]].flatMap(y => Array.from({ length: Math.floor((etage.contour[2] - 40 * k) / (58 * k)) }, (_, i) =>
                <line key={`h${y}-${i}`} x1={etage.contour[0] + (20 + i * 58) * k} x2={etage.contour[0] + (58 + i * 58) * k} y1={y} y2={y} style={{ stroke: 'var(--cp-ciel)', strokeWidth: 2.5 * k }} />))}
              {[etage.contour[0], etage.contour[0] + etage.contour[2]].flatMap(x => Array.from({ length: Math.floor((etage.contour[3] - 40 * k) / (58 * k)) }, (_, i) =>
                <line key={`v${x}-${i}`} y1={etage.contour[1] + (20 + i * 58) * k} y2={etage.contour[1] + (58 + i * 58) * k} x1={x} x2={x} style={{ stroke: 'var(--cp-ciel)', strokeWidth: 2.5 * k }} />))}
            </svg>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-mention" style={{ color: 'var(--cp-gris)' }}>
              {mode === 'remplissage'
                ? <>{Object.keys(COULEURS_REMPLISSAGE).map(t => <span key={t} className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: COULEURS_REMPLISSAGE[t], border: '1px solid #5b6c86' }} />{LIBELLES_REMPLISSAGE[t]}</span>)}
                  <span>⚠ plus d’étudiants que de places</span>
                  <span>{portee === 'semaine' ? `Semaine${lundi ? ` du ${new Date(lundi).toLocaleDateString('fr-BE')}` : ''}` : portee === 'jour' ? `${JOURS[j]}, toute la journée` : `${JOURS[j]}, ${PLAGES[b]}`}</span></>
                : mode === 'type'
                ? Object.keys(TYPES_LOCAL).filter(t => locaux.some(l => l[3] === t)).map(t => <span key={t} className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: COULEUR_TYPE[t] }} />{TYPES_LOCAL[t]}</span>)
                : mode === 'cours'
                ? <>{[...new Set(occupantsIci.filter(Boolean).map(o => nomDe(o[2])))].map(f => <span key={f} className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: couleurCursus(f) }} />{f}</span>)}
                  <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5 border" style={{ background: '#fff', borderColor: '#5b6c86' }} />libre</span>
                  <span>{JOURS[j]}{lundi ? ` (semaine du ${new Date(lundi).toLocaleDateString('fr-BE')})` : ''}, {PLAGES[b]}</span></>
                : <><span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: 'var(--cp-vert)' }} />libre</span>
                  <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: 'var(--cp-rouge)' }} />occupé</span>
                  <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: COULEUR_TYPE.bur }} />pas une salle de cours</span>
                  <span>{JOURS[j]}{lundi ? ` (semaine du ${new Date(lundi).toLocaleDateString('fr-BE')})` : ''}, {PLAGES[b]}</span></>}
            </div>
          </div>
          {/* Un étage en longueur : la fiche passe sous le plan, entière, sans ascenseur à elle (Charles, 14/12 : « mise en page ? » —
              bornée au reste de la fenêtre, elle ne montrait qu'une tranche qui défilait sous le plan). */}
          {choix && <div className={`min-w-0 lg:col-start-2 ${allonge ? '' : 'overflow-y-auto xl:col-start-auto'}`} ref={refFiche} style={allonge ? undefined : { maxHeight: resteFiche }}><FicheLocal key={choix[0]} onRenommer={onRenommer} l={choix} i={indexDe(choix[0])} D={D} w={w} j={j} b={b} occupant={occupant} lieu={`${plan.nom}, niveau ${niv}`} onAgenda={onAgenda} remplissage={mode === 'remplissage'} /></div>}
        </div>))}

      {(vue === 'elevation' || vue === '3d') && (
        <div className={`grid gap-4 items-start ${!(vue === '3d' && vue3d !== 'batiment') && choisi && etage && locaux.find(l => l[0] === choisi) ? 'xl:grid-cols-[minmax(0,1fr)_20rem]' : ''}`}>
          <div className="carte p-3 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 mb-2">
              <b className="text-lg">{vue === '3d' && vue3d === 'plan' ? 'Le plan du campus' : vue === '3d' && vue3d === 'campus' ? 'Le campus en volume' : `${plan.nom}${vue === 'elevation' ? ' en élévation' : ' en couches'}`}</b>
              <span className="text-second" style={{ color: 'var(--cp-gris)' }}>{vue === '3d' && vue3d !== 'batiment' ? 'Chaque bâtiment prend la couleur de son remplissage ; touchez-en un pour l’ouvrir en couches.' : 'Chaque salle se remplit comme une cuve : étudiants ÷ places.'}</span>
            </div>
            {vue === 'elevation' && <Elevation plan={plan} indexDe={indexDe} remplir={remplir} choisi={choisi} onChoisir={choisirDansVolume} />}
            {vue === '3d' && vue3d === 'batiment' && <Vue3D gauche={choixBatNiv(true)} legende={
              <div className="flex flex-col gap-1 text-mention" role="list" aria-label="Couleurs du remplissage">
                {Object.keys(COULEURS_REMPLISSAGE).map(t => <span key={t} role="listitem" className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5 flex-none" style={{ background: COULEURS_REMPLISSAGE[t], border: '1px solid #5b6c86' }} />{LIBELLES_REMPLISSAGE[t]}</span>)}
                <span className="mt-1">{portee === 'semaine' ? `Semaine${lundi ? ` du ${new Date(lundi).toLocaleDateString('fr-BE')}` : ''}` : portee === 'jour' ? `${JOURS[j]}, toute la journée` : `${JOURS[j]}, ${PLAGES[b]}`}</span>
              </div>} plan={plan} decalage={IMPLANTATION.decalages?.[bat]} emprise={IMPLANTATION.emprises?.[bat]} indexDe={indexDe} remplir={remplir} choisi={choisi} niv={niv} onChoisir={choisirDansVolume} />}
            {vue === '3d' && vue3d === 'plan' && <PlanCampus plans={PLANS} implantation={IMPLANTATION} indexDe={indexDe} remplir={remplir} bat={bat} onChoisirBat={k => { setBat(k); const n = Object.keys(PLANS[k].etages)[0]; setNiv(Number(n ?? PLANS[k].niveaux[0])); setChoisi(null); setVue3d('batiment'); }} />}
            {vue === '3d' && vue3d === 'campus' && <Campus3D plans={PLANS} implantation={IMPLANTATION} indexDe={indexDe} remplir={remplir} bat={bat} onChoisirBat={k => { setBat(k); const n = Object.keys(PLANS[k].etages)[0]; setNiv(Number(n ?? PLANS[k].niveaux[0])); setChoisi(null); setVue3d('batiment'); }} />}
            {!(vue === '3d' && vue3d === 'batiment') && <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-mention" style={{ color: 'var(--cp-gris)' }}>
              {Object.keys(COULEURS_REMPLISSAGE).map(t => <span key={t} className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: COULEURS_REMPLISSAGE[t], border: '1px solid #5b6c86' }} />{LIBELLES_REMPLISSAGE[t]}</span>)}
              <span>{portee === 'semaine' ? `Semaine${lundi ? ` du ${new Date(lundi).toLocaleDateString('fr-BE')}` : ''}` : portee === 'jour' ? `${JOURS[j]}, toute la journée` : `${JOURS[j]}, ${PLAGES[b]}`}</span>
            </div>}
          </div>
          {!(vue === '3d' && vue3d !== 'batiment') && choisi && etage && locaux.find(l => l[0] === choisi) &&
            <FicheLocal key={choisi} onRenommer={onRenommer} l={locaux.find(l => l[0] === choisi)} i={indexDe(choisi)} D={D} w={w} j={j} b={b} occupant={occupant} lieu={`${plan.nom}, niveau ${niv}`} onAgenda={onAgenda} remplissage />}
        </div>)}
    </div>);
}

/* TOUTES LES SEMAINES DE L'ANNÉE (Charles, 14/12 : « comme dans l'agenda ou l'horaire, toutes les semaines, avec congés ») : la frise
   de septembre à août, au dessin de la barre des semaines de l'Horaire. Les semaines de l'export (Hyperplanning les numérote à la
   suite, congés compris) se choisissent ; un trou entre deux d'entre elles est un congé (C) ; une semaine qui porte une date de
   l'horaire des examens est en examens (E) ; juillet et août sont l'été (É) ; le reste est hors de la période de l'export. */
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
function FriseSemaines({ D, w, onW }) {
  const sem = useMemo(() => {
    const S = (D?.semaines || []).filter(s => s.w != null);
    const ref = S.find(s => s.lundi && !s.examens); if (!ref) return [];
    const jour = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const lundiDe = x => jour(ref.lundi, 7 * (x - ref.w));
    const parLundi = new Map(S.map(s => [s.lundi || lundiDe(s.w), s.w])), estExamen = new Set(S.filter(s => s.examens).map(s => s.lundi));
    const C = S.filter(s => !s.examens), premier = lundiDe(Math.min(...C.map(s => s.w))), dernier = lundiDe(Math.max(...C.map(s => s.w)));
    // La rentrée : le lundi de la semaine du 1er septembre de l'année de la période.
    const an = Number(premier.slice(0, 4)) - (Number(premier.slice(5, 7)) < 9 ? 1 : 0);
    const sept = new Date(Date.UTC(an, 8, 1, 12)); sept.setUTCDate(sept.getUTCDate() - ((sept.getUTCDay() + 6) % 7));
    const debut = sept.toISOString().slice(0, 10);
    const exam = new Set((D?.examens?.lignes || []).map(l => l.date).filter(Boolean).map(d => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); }));
    return Array.from({ length: 52 }, (_, i) => {
      const lundi = jour(debut, 7 * i), wk = parLundi.get(lundi), m = Number(lundi.slice(5, 7));
      const type = estExamen.has(lundi) || (wk == null && exam.has(lundi)) ? 'examens' : wk != null ? 'cours' : lundi > premier && lundi < dernier ? 'conge' : m === 7 || m === 8 ? 'ete' : 'hors';
      return { n: i + 1, lundi, w: wk, type };
    });
  }, [D]);
  if (!sem.length) return null;
  const mois = []; sem.forEach(s => { const m = Number(s.lundi.slice(5, 7)) - 1; if (!mois.length || mois[mois.length - 1].m !== m) mois.push({ m, n: 0 }); mois[mois.length - 1].n++; });
  const auj = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
  return (
    <div className="carte px-3 py-1.5 select-none">
      <div className="overflow-x-auto">
        <div className="grid gap-[2px] min-w-[52rem]" style={{ gridTemplateColumns: `6rem repeat(${sem.length}, minmax(0, 1fr))` }}>
          <span className="text-mention self-center" style={{ color: 'var(--cp-gris)' }} title="C congé · E examens · É été · « · » hors de la période de l'export · cadre orange : cette semaine">Les semaines <b>?</b></span>
          {sem.map(s => {
            const on = s.w != null && s.w === w;
            const lib = s.type === 'ete' ? 'É' : s.type === 'conge' ? 'C' : s.type === 'examens' ? 'E' : s.type === 'hors' ? '·' : s.n;
            const style = on ? { background: 'var(--cp-marine)', color: '#fff', fontWeight: 700 }
              : s.type === 'cours' ? { background: '#fff', border: '1px solid var(--cp-filet)', color: 'var(--cp-encre)' }
              : s.type === 'examens' ? { background: 'color-mix(in srgb, var(--cp-orange) 12%, white)', color: 'var(--cp-orange)', border: '1px solid color-mix(in srgb, var(--cp-orange) 35%, white)' }
              : { background: 'var(--cp-pale)', color: 'var(--cp-gris)' };
            return <button key={s.lundi} type="button" disabled={s.w == null} onClick={() => onW(s.w)}
              title={`Semaine ${s.n} — lundi ${s.lundi.slice(8, 10)}/${s.lundi.slice(5, 7)} · ${s.type === 'cours' ? 'cours' : s.type === 'conge' ? 'congé' : s.type === 'examens' ? 'examens' : s.type === 'ete' ? 'été' : 'hors de la période de l’export'}`}
              className="h-6 text-[10px] leading-none flex items-center justify-center tabular-nums"
              style={{ ...style, cursor: s.w == null ? 'default' : 'pointer', outline: s.lundi === auj ? '2px solid var(--cp-orange)' : 'none', outlineOffset: -1 }}>{lib}</button>;
          })}
          <span />
          {mois.map((m, i) => <span key={i} className="text-mention border-t pt-0.5 truncate" style={{ gridColumn: `span ${m.n}`, borderColor: 'var(--cp-filet)', color: 'var(--cp-gris)' }}>{MOIS_COURTS[m.m]}</span>)}
        </div>
      </div>
    </div>);
}

/** Le sigle d'un cursus pour une case de 1 cm : « Écologie sociale » → ÉS, « BIRSG 1 » → BIR. */
function sigleCursus(f) {
  const m = String(f || '').replace(/\b(bloc|ba|ma)\s*\d.*$/i, '').trim().split(/[\s\-–]+/).filter(x => x.length > 2 || /^[A-Z]{2,}$/.test(x));
  if (!m.length) return '•';
  return m.length === 1 ? m[0].slice(0, 3).toUpperCase() : m.slice(0, 3).map(x => x[0]).join('').toUpperCase();
}

function FicheLocal({ l, i, D, w, j, b, occupant, lieu, onAgenda, remplissage = false, onRenommer = null }) {
  const nomDe = v => nomOcc(D, v);
  const [edite, setEdite] = useState(null);
  const [vu, setVu] = useState(null);          // la case de la grille touchée : [jour, plage]
  const [listeOuverte, setListeOuverte] = useState(false);
  const orig = releveDOrigine(l);
  const places = (i != null ? D.salles[i][1] : null) ?? (l[8] || null);
  const rs = i != null ? remplissageSemaine(D, i, places, w) : null;
  const grille = JOURS.map((_, jj) => PLAGES.map((__, bb) => occupant(i, w, jj, bb)));
  const pris = grille.flat().filter(Boolean).length;
  const cours = new Map(); grille.forEach((r, jj) => r.forEach((o, bb) => { if (o) { const k = `${nomDe(o[1])}|${nomDe(o[2])}`; if (!cours.has(k)) cours.set(k, { nom: nomDe(o[1]), form: nomDe(o[2]), eff: o[3], quand: `${JOURS[jj].toLowerCase()} ${PLAGES[bb].split(' – ')[0]}` }); } }));
  const ici = occupant(i, w, j, b);
  return (
    <aside className="carte p-3 space-y-2.5">
      {/* PLUS COMPACTE (Charles, 14/12 : « j'aime cette tuile, mais on peut un peu réduire ») : titre et bouton sur une ligne, chiffres plus petits. */}
      <div><div className="flex items-start gap-2"><div className="text-xl font-black leading-tight flex-1 min-w-0">{l[0]}</div>
        {onRenommer && !edite && <button type="button" className="bouton h-7 px-2 text-mention flex-none" onClick={() => setEdite({ nom: l[1] || '', type: l[3] || 'autre', places: l[8] || '' })}>Corriger</button>}</div>
        <div className="text-second" style={{ color: 'var(--cp-gris)' }}>{l[1]}{lieu ? ` · ${lieu}` : ''}</div>
        {edite && <form className="mt-2 space-y-2 p-2" style={{ background: 'var(--cp-pale)' }} onSubmit={async e => { e.preventDefault(); if (await onRenommer(l[0], edite)) setEdite(null); }}>
          <label className="block text-mention">Nom du local<input className="controle w-full mt-0.5" autoFocus value={edite.nom} placeholder={orig.usage} onChange={e => setEdite(x => ({ ...x, nom: e.target.value }))} /></label>
          <div className="flex gap-2">
            <label className="block text-mention flex-1">Type<select className="controle w-full mt-0.5" value={edite.type} onChange={e => setEdite(x => ({ ...x, type: e.target.value }))}>
              {Object.entries(TYPES_LOCAL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
            <label className="block text-mention w-24">Places<input className="controle w-full mt-0.5" inputMode="numeric" value={edite.places} onChange={e => setEdite(x => ({ ...x, places: e.target.value.replace(/[^0-9]/g, '') }))} /></label>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button type="submit" className="bouton-fort controle h-8">Enregistrer</button>
            <button type="button" className="bouton controle h-8" onClick={() => setEdite(null)}>Annuler</button>
            {(l[1] !== orig.usage || l[3] !== orig.type || l[8] !== orig.places) && <button type="button" className="bouton controle h-8" title={`Relevé des plans : ${orig.usage || '—'}`}
              onClick={async () => { if (await onRenommer(l[0], { nom: '', type: '', places: '' })) setEdite(null); }}>Revenir au plan</button>}
          </div>
        </form>}
      </div>
      {/* L'OCCUPATION À SA COULEUR (Charles, 14/12) : vert au-delà de 75 %, orange de 50 à 75 %, rouge sous 50 %.
          LA DENSITÉ : places ÷ m² (étudiants au m² quand la salle est pleine). */}
      {(() => {
        const occ = i != null ? Math.round(100 * pris / 25) : null;
        const ton = occ == null ? null : occ > 75 ? 'var(--c-reussi)' : occ >= 50 ? 'var(--c-attente)' : 'var(--c-refuse)';
        const m2 = Number(l[2]) || 0, pl = Number(places) || 0;
        const dens = m2 && pl ? (pl / m2).toLocaleString('fr-BE', { maximumFractionDigits: 2 }) : '—';
        const parEtu = m2 && pl ? (m2 / pl).toLocaleString('fr-BE', { maximumFractionDigits: 2 }) : null;
        return <div className="grid grid-cols-4 gap-2">
          {[[l[2], 'm²', null, null], [places ?? '—', 'places', null, null],
            [dens, 'étudiants au m²', null, parEtu ? `${parEtu} m² par étudiant quand la salle est pleine` : 'Il faut la surface et les places'],
            [occ != null ? `${occ} %` : '—', 'occupé la semaine', ton, 'Vert au-delà de 75 %, orange de 50 à 75 %, rouge sous 50 %']].map(([v, t, c, aide]) =>
            <div key={t} className="pt-1" title={aide || undefined} style={{ borderTop: `2px solid ${c || 'var(--cp-marine)'}` }}><b className="block text-lg leading-tight" style={c ? { color: c } : undefined}>{v}</b><span className="text-mention leading-tight block" style={{ color: 'var(--cp-gris)' }}>{t}</span></div>)}
        </div>;
      })()}
      {i == null
        ? <p className="text-second" style={{ color: 'var(--cp-gris)' }}>{['salle', 'aud', 'labo'].includes(l[3]) ? 'Ce local n’est pas réservé dans l’horaire de la période.' : 'Pas une salle de cours : il n’entre pas dans la répartition.'}</p>
        : <>
          {rs && <div className="space-y-1">
            <div className="flex items-baseline justify-between text-second"><span style={{ color: 'var(--cp-gris)' }}>Remplissage de la semaine</span>
              <b>{rs.semaine.occupe ? `${pctRemplissage(rs.semaine)}${surcharge(rs.semaine) ? ' ⚠' : ''}` : '—'}</b></div>
            {rs.semaine.taux != null && <div className="h-2.5" style={{ background: 'var(--cp-pale)' }}><div className="h-full" style={{ width: `${Math.min(100, Math.round((rs.semaine.taux || 0) * 100))}%`, background: couleurRemplissage(rs.semaine), transition: 'width .5s' }} /></div>}
            {rs.semaine.inconnus > 0 && <div className="text-mention" style={{ color: 'var(--cp-gris)' }}>{rs.semaine.inconnus} créneau{rs.semaine.inconnus > 1 ? 'x' : ''} sans effectif connu, hors calcul.</div>}
          </div>}
          {ici ? <div className="space-y-1"><p className="font-bold"><span style={{ color: 'var(--cp-rouge)' }}>● Occupé</span> — {nomDe(ici[1])}</p><BadgesCours form={nomDe(ici[2])} eff={ici[3]} /></div>
            : <p className="font-bold"><span style={{ color: 'var(--cp-vert)' }}>● Libre</span> à ce créneau</p>}
          <div className="grid gap-[3px] text-mention items-center" style={{ gridTemplateColumns: '3.2rem repeat(5, 1fr)', color: 'var(--cp-gris)' }}>
            <span />{JOURS.map(x => <span key={x} className="text-center">{x.slice(0, 2)}</span>)}
            {PLAGES.map((p, bb) => [<span key={p}>{p.split(' – ')[0]}</span>, ...JOURS.map((_, jj) => { const o = grille[jj][bb];
              const r = rs?.grille?.[jj]?.[bb];
              const touche = vu && vu[0] === jj && vu[1] === bb;
              return <button type="button" key={jj} disabled={!o} onClick={() => setVu(touche ? null : [jj, bb])}
                title={o ? `${nomDe(o[1])} — ${nomDe(o[2])}${r?.occupe ? ` · ${pctRemplissage(r)}` : ''}` : 'libre'}
                className="h-5 text-[9px] font-black leading-5 text-center overflow-hidden text-white"
                style={{ background: remplissage && o ? couleurRemplissage(r) : o ? couleurCursus(nomDe(o[2])) : 'var(--cp-pale)', border: remplissage ? '1px solid var(--cp-filet)' : undefined, cursor: o ? 'pointer' : 'default',
                  outline: touche ? '2px solid var(--cp-encre)' : jj === j && bb === b ? '2px solid var(--cp-orange)' : undefined, outlineOffset: 1 }}>{o ? sigleCursus(nomDe(o[2])) : ''}</button>; })])}
            {remplissage && rs && [<span key="jour" className="font-bold">jour</span>, ...rs.parJour.map((r, jj) => <span key={`j${jj}`} className="text-center font-bold leading-5"
              style={{ background: r.occupe ? couleurRemplissage(r) : 'var(--cp-pale)', color: r.occupe && r.taux != null ? '#fff' : 'var(--cp-encre)' }}>{r.occupe ? pctRemplissage(r).replace(' ', '') : '—'}</span>)]}
          </div>
          {/* LA CASE TOUCHÉE DIT SON COURS (Charles, 14/12 : la fiche doit tenir entière — la grille d'abord, le cours au toucher). */}
          {(() => { const o = vu && grille[vu[0]][vu[1]]; return o
            ? <div className="text-second flex items-center gap-1.5 min-w-0"><b className="truncate min-w-0 flex-1" title={nomDe(o[1])}>{nomDe(o[1])}</b><BadgesCours form={nomDe(o[2])} eff={o[3]} petit />
              <span className="text-mention whitespace-nowrap" style={{ color: 'var(--cp-gris)' }}>{JOURS[vu[0]].toLowerCase()} {PLAGES[vu[1]].split(' – ')[0]}</span></div>
            : pris > 0 && <p className="text-mention" style={{ color: 'var(--cp-gris)' }}>Touchez une case pour voir son cours.</p>; })()}
          {cours.size > 0 && <div>
            <button type="button" className="text-second font-bold flex items-center gap-1" aria-expanded={listeOuverte} onClick={() => setListeOuverte(x => !x)}>
              {cours.size} cours <span aria-hidden>{listeOuverte ? '▾' : '▸'}</span></button>
            {listeOuverte && <ul className="text-second divide-y mt-1" style={{ borderColor: 'var(--cp-filet)' }}>
              {[...cours.values()].map(c => <li key={c.nom + c.form} className="py-1 flex items-center gap-1.5 min-w-0" title={`${c.nom} — ${c.form} · ${c.quand}`}>
                <b className="truncate min-w-0 flex-1">{c.nom}</b><BadgesCours form={c.form} eff={c.eff} petit />
                <span className="text-mention whitespace-nowrap" style={{ color: 'var(--cp-gris)' }}>{c.quand}</span></li>)}
            </ul>}
          </div>}

          {onAgenda && <button type="button" className="bouton w-full justify-center" onClick={() => onAgenda(D.salles[i][0])}>L’agenda de cette salle — retoucher</button>}
        </>}
    </aside>);
}

/* À PLAT : tout le campus d'un regard, bâtiment par bâtiment et niveau par niveau ; chaque salle est une case libre (vert) ou occupée
   (rouge) au créneau choisi — « Maintenant » d'un clic. Une salle dessinée ouvre son plan ; les autres, leur fiche. */
function APlat({ D, locaux, codeDe, w, j, b, occupant, choisi, onChoisir, onAgenda }) {
  const nomDe = v => nomOcc(D, v);
  const salles = useMemo(() => {
    const l = D?.salles?.length ? D.salles.map((s, i) => ({ nom: s[0], places: s[1], cours: !!s[2], hors: !!s[3], i }))
      : locaux.filter(x => x.actif !== 0).map(x => ({ nom: x.nom, places: x.places, cours: true, hors: true, i: null }));
    // TOUS LES LOCAUX : ceux des plans qui reçoivent des cours (classes, auditoires, labos) et que l'horaire n'emploie pas s'ajoutent, pâles.
    const vus = new Set(l.map(s => codeDe(s.nom)).filter(Boolean));
    Object.values(PLANS).forEach(pl => Object.values(pl.etages || {}).forEach(e => (e?.locaux || []).forEach(x => {
      if (!['salle', 'aud', 'labo'].includes(x[3]) || vus.has(codeLocal(x[0]))) return;
      vus.add(codeLocal(x[0])); l.push({ nom: x[0], places: x[8] || null, cours: true, hors: true, i: null, usage: x[1] });
    })));
    const g = new Map();
    l.forEach(s => { const p = placeDe(s.nom, codeDe(s.nom)); const k = `${p.bat}|${p.niv}`; (g.get(k) || g.set(k, { bat: p.bat, niv: p.niv, l: [] }).get(k)).l.push(s); });
    const ordre = ['P', 'Nile', 'N', 'R', 'Tc', 'HUB', 'Autres'];   // comme sur le terrain : P à gauche, le Nile au milieu, N à droite
    return [...g.values()].sort((a, c) => ordre.indexOf(a.bat) - ordre.indexOf(c.bat) || c.niv - a.niv)
      .map(x => ({ ...x, l: x.l.sort((a, c) => a.nom.localeCompare(c.nom, 'fr', { numeric: true })) }));
  }, [D, locaux, codeDe]);
  const tous = salles.flatMap(x => x.l).filter(s => s.cours);
  const libres = tous.filter(s => s.i == null || !occupant(s.i, w, j, b));
  const sel = choisi != null ? salles.flatMap(x => x.l).find(s => s.nom === choisi) : null;
  return (
    <div className={`grid gap-4 items-start ${sel ? 'xl:grid-cols-[minmax(0,1fr)_20rem]' : ''}`}>
      <div className="carte p-3 space-y-1.5 min-w-0">
        {D?.salles?.length
          ? <div className="text-second mb-1" style={{ color: 'var(--cp-gris)' }}><b className="text-xl" style={{ color: 'var(--cp-vert)' }}>{libres.length}</b> salles de cours libres sur {tous.length}
            {' '}· les plus grandes libres : {libres.filter(s => s.places).sort((a, c) => c.places - a.places).slice(0, 4).map(s => `${s.nom} (${s.places})`).join(', ') || '—'}</div>
          : <p className="text-second" style={{ color: 'var(--cp-gris)' }}>L’horaire d’Hyperplanning n’est pas encore déposé : les locaux sont là, leur occupation viendra avec lui.</p>}
        {(() => {
          // COMME SUR LE TERRAIN : P à gauche, le Nile (un carré) au milieu, N à droite ; les étages du plus haut au plus bas.
          const niveau = g => (
          <div key={g.bat + g.niv} className="flex items-start gap-2">
            <span className="w-12 flex-none pt-1 text-mention font-black" style={{ color: 'var(--cp-gris)' }}>{g.bat === 'Autres' ? 'Autres' : g.bat === 'Nile' ? '↳ Nile' : `${g.bat}${g.niv}`}</span>
            <div className="flex flex-wrap gap-1">
              {g.l.map(s => {
                const o = s.i != null ? occupant(s.i, w, j, b) : null;
                const fond = !s.cours ? 'var(--cp-pale)' : o ? 'var(--cp-rouge)' : 'var(--cp-vert)';
                const encre = !s.cours ? 'var(--cp-encre)' : '#fff';
                const nom = s.nom.replace(/\s+(Aud\.|Cl\.|Auditoire|Classe)$/i, '');
                return <button key={s.nom} type="button" onClick={() => onChoisir(s.nom)} title={`${s.nom}${s.places ? ` · ${s.places} places` : ''}${o ? ` — ${nomDe(o[1])} (${nomDe(o[2])})` : s.cours ? ' — libre' : ''}`}
                  className="px-1.5 py-1 text-mention font-bold leading-tight text-left min-w-[4.5rem]"
                  style={{ background: fond, color: encre, outline: choisi === s.nom ? '3px solid var(--cp-orange)' : undefined, outlineOffset: 1 }}>
                  {nom}<span className="block font-normal opacity-90">{s.places ? `${s.places} pl.` : '— pl.'}</span></button>;
              })}
            </div>
          </div>);
          const NOMS = { P: 'Bâtiment P', Nile: 'Auditoire J. Nile', N: 'Bâtiment N', R: 'Bâtiment R', Tc: 'Wybran (Tc)', HUB: 'HUB', Autres: 'Autres' };
          // Le Nile se range sous le P, juste après le P3 : on y entre par le niveau 3 du P (Charles, 17/12).
          const groupes = bat => { const gs = salles.filter(g => g.bat === bat); if (bat !== 'P') return gs;
            const nile = salles.filter(g => g.bat === 'Nile'); const i = gs.findIndex(g => String(g.niv) === '3');
            return i < 0 ? [...gs, ...nile] : [...gs.slice(0, i + 1), ...nile, ...gs.slice(i + 1)]; };
          const colonne = (bat, cote = false) => { const gs = groupes(bat); return gs.length ? (
            <div key={bat} className={`p-2 space-y-1.5 border border-slate-200 bg-white ${bat === 'Nile' ? 'flex-none' : cote ? 'w-full' : 'flex-1 min-w-0'}`}>
              <div className="text-mention font-black uppercase tracking-wide" style={{ color: 'var(--cp-marine)' }}>{bat === 'P' && salles.some(g => g.bat === 'Nile') ? 'Bâtiment P et Auditoire J. Nile' : NOMS[bat] || bat}</div>
              {gs.map(niveau)}
            </div>) : null; };
          const centre = ['P', 'N'].map(b0 => colonne(b0)).filter(Boolean);
          const autres = [...new Set(salles.map(g => g.bat))].filter(b => !['P', 'Nile', 'N'].includes(b));
          // Sur le côté (Charles, 14/12) : R, le Wybran et les autres en une colonne à droite de l'esplanade, pour tenir sur une page.
          return <div className="flex flex-wrap items-start gap-3 pb-1">
            {centre.length > 0 && <div className="flex items-center gap-3 flex-1 min-w-[40rem]">{centre}</div>}
            {autres.length > 0 && <div className="flex flex-col gap-3 flex-none w-[19rem]">{autres.map(b0 => colonne(b0, true))}</div>}
          </div>;
        })()}
        <div className="flex flex-wrap gap-x-4 pt-2 text-mention" style={{ color: 'var(--cp-gris)' }}>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: 'var(--cp-vert)' }} />libre</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: 'var(--cp-rouge)' }} />occupé</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3.5 h-3.5" style={{ background: 'var(--cp-pale)' }} />pas une salle de cours</span>
          <span>Une salle dont le plan est dessiné ouvre son plan.</span>
        </div>
      </div>
      {sel && <FicheLocal l={[sel.nom, sel.cours ? 'Salle de cours' : 'Local', 0, sel.cours ? 'salle' : 'bur', 0, 0, 0, 0, sel.places || 0]} i={sel.i} D={D} w={w} j={j} b={b} occupant={occupant} lieu="" onAgenda={onAgenda} />}
    </div>);
}
