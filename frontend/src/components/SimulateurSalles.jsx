/**
 * LE SIMULATEUR DES SALLES DU CAMPUS (3.5.877, Charles : « intégrer ce simulateur à Lucie, accessible pour les gens de la HELB »).
 *
 * Un créneau (semaine, jour, bloc) : chaque salle de cours, rangée par taille, montre le cours qui l'occupe et son remplissage.
 * Un clic sur un cours, puis sur une autre salle : il y passe, ou les deux échangent. « Proposer une meilleure répartition » place
 * les grands groupes d'abord, chacun dans la plus petite salle où il tient. Rien ne s'écrit : c'est une simulation.
 * Les données viennent de `lib/simulateurSalles.js` (serveur) ; le même écran sert Lucie et la page publique (`/salles/:jeton`).
 */
import { useEffect, useMemo, useState } from 'react';
import { Tableau, Th, Td, Tr, PastilleEtat } from './ui.jsx';
import { Coupe, Silhouette, Semaine, CarresCreneau, LEGENDE_PLAN, couleur } from './PlanSalles.jsx';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const BLOCS = ['8 h', '10 h 15', '13 h 15', '15 h 30', '17 h 45'];
const TENDUS = [1, 2];
const PRESENCES = [[1, 'Inscrits'], [0.8, '80 %'], [0.7, '70 %']];
const fmt = n => Number(n || 0).toLocaleString('fr-BE');
const bande = c => c == null ? 'Capacité inconnue (bâtiment R, auditoires R1)' : c >= 198 ? '198 places et plus' : c >= 100 ? '100 à 197 places' : c >= 50 ? '50 à 99 places' : 'Moins de 50 places';
const ORDRE = ['198 places et plus', '100 à 197 places', '50 à 99 places', 'Moins de 50 places', 'Capacité inconnue (bâtiment R, auditoires R1)'];
const dateCourte = iso => { if (!iso) return ''; const [, m, d] = iso.split('-'); return `${+d}/${+m}`; };

/** Les labos et salles de pratique paraissent sur le plan, pas dans le simulateur (3.5.880) : troisième valeur de la salle. */
export const estSalleDeCours = x => x[2] !== 0;
const besoin = (o, p) => (o.eff == null ? null : Math.round(o.eff * p));

export function occupants(D, w, j, b) {
  const m = new Map();
  (D.slots[`${w}-${j}-${b}`] || []).forEach(x => m.set(x[0], { nom: D.noms[x[1]], form: D.noms[x[2]], eff: x[3], sans: !!x[4] }));
  return m;
}

export function mesure(D, place, p) {
  let etroit = 0, vide = 0, grandesLibres = 0, placesLibres = 0, prises = 0;
  D.salles.forEach((x, i) => {
    if (!estSalleDeCours(x)) return;
    const c = x[1];
    const o = place.get(i);
    if (!o) { if (c != null) { placesLibres += c; if (c >= 100) grandesLibres++; } return; }
    prises++;
    const n = besoin(o, p); if (n == null || c == null) return;
    if (n > c * 1.05) etroit++; else if (n < c * 0.5) vide++;
  });
  return { etroit, vide, grandesLibres, placesLibres, prises };
}

/** La proposition : les grands groupes d'abord, chacun dans la plus petite salle où il tient. Un cours sans effectif connu,
 *  ou dans une salle sans capacité connue, garde sa place ; une salle réservée sans cours se libère si on le demande. */
export function proposer(D, place, p, libSans) {
  const mobiles = [], fixes = new Map();
  place.forEach((o, i) => {
    const c = D.salles[i][1];
    if (!estSalleDeCours(D.salles[i])) { fixes.set(i, o); return; }
    if (o.sans && libSans) return;
    if (o.eff == null || c == null) fixes.set(i, o); else mobiles.push(o);
  });
  const libres = D.salles.map((_, i) => i).filter(i => estSalleDeCours(D.salles[i]) && D.salles[i][1] != null && !fixes.has(i));
  mobiles.sort((a, b) => b.eff - a.eff);
  const res = new Map(fixes), pris = new Set();
  for (const o of mobiles) {
    const n = besoin(o, p);
    const ok = libres.filter(i => !pris.has(i) && D.salles[i][1] >= n).sort((a, b) => D.salles[a][1] - D.salles[b][1]);
    const i = ok.length ? ok[0] : libres.filter(i => !pris.has(i)).sort((a, b) => D.salles[b][1] - D.salles[a][1])[0];
    if (i == null) continue;
    pris.add(i); res.set(i, o);
  }
  return res;
}

function Segments({ valeurs, valeur, onChange, marques = [] }) {
  return (
    <div className="segments">
      {valeurs.map(([v, l], i) => (
        <button key={l} type="button" onClick={() => onChange(v)} title={marques.includes(i) ? 'Heure de tension en semaine' : undefined}
          className={`px-2.5 py-1 text-second ${valeur === v ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>
          {l}{marques.includes(i) && <span style={{ color: 'var(--c-attente)' }}> •</span>}</button>))}
    </div>
  );
}

export default function SimulateurSalles({ donnees: D }) {
  const W = useMemo(() => D.semaines.map(s => s.w), [D]);
  const lundi = useMemo(() => Object.fromEntries(D.semaines.map(s => [s.w, s.lundi])), [D]);
  // On s'ouvre sur le créneau de tension où le plus de groupes sont à l'étroit : un exemple parlant d'emblée.
  const depart = useMemo(() => {
    let best = { w: W[0], j: 0, b: 1, n: -1 };
    for (const w of W) for (let j = 0; j < 5; j++) for (const b of TENDUS) { const m = mesure(D, occupants(D, w, j, b), 1); if (m.etroit > best.n) best = { w, j, b, n: m.etroit }; }
    return best;
  }, [D, W]);
  const [w, setW] = useState(depart.w), [j, setJ] = useState(depart.j), [b, setB] = useState(depart.b);
  const [p, setP] = useState(1), [libSans, setLibSans] = useState(false);
  const [place, setPlace] = useState(null), [choix, setChoix] = useState(null);
  const [global, setGlobal] = useState(null);
  const [vue, setVue] = useState('coupe');

  const orig = useMemo(() => occupants(D, w, j, b), [D, w, j, b]);
  useEffect(() => { setPlace(null); setChoix(null); }, [w, j, b, libSans]);
  const courante = useMemo(() => {
    if (place) return place;
    const m = new Map(orig); if (libSans) [...m].forEach(([i, o]) => { if (o.sans) m.delete(i); }); return m;
  }, [place, orig, libSans]);
  const m = mesure(D, courante, p), m0 = mesure(D, orig, p);

  const clic = i => {
    if (!estSalleDeCours(D.salles[i])) return;   // un labo ne reçoit pas un cours théorique ici
    if (choix == null) { if (courante.get(i)) setChoix(i); return; }
    if (choix === i) { setChoix(null); return; }
    const n = new Map(courante); const a = n.get(choix), x = n.get(i);
    n.set(i, a); if (x) n.set(choix, x); else n.delete(choix);
    setPlace(n); setChoix(null);
  };

  const calculerTout = () => {
    const z = () => ({ a: { etroit: 0, vide: 0, grandes: 0 }, b: { etroit: 0, vide: 0, grandes: 0 } });
    const tot = z(), tens = z();
    for (const ww of W) for (let jj = 0; jj < 6; jj++) for (let bb = 0; bb < 5; bb++) {
      const o = occupants(D, ww, jj, bb); if (!o.size) continue;
      const a = mesure(D, o, p), r = mesure(D, proposer(D, o, p, libSans), p);
      const add = T => { T.a.etroit += a.etroit; T.a.vide += a.vide; T.a.grandes += a.grandesLibres; T.b.etroit += r.etroit; T.b.vide += r.vide; T.b.grandes += r.grandesLibres; };
      add(tot); if (jj < 5 && TENDUS.includes(bb)) add(tens);
    }
    setGlobal({ tot, tens });
  };

  const groupes = {}; D.salles.forEach((x, i) => { if (estSalleDeCours(x)) (groupes[bande(x[1])] ??= []).push(i); });
  const avant = (v, v0) => (v0 !== v ? `au lieu de ${v0}` : undefined);

  return (
    <div className="space-y-4">
      <div className="carte px-4 py-3 flex flex-wrap gap-x-5 gap-y-3 items-end">
        <label className="text-sm flex flex-col gap-1">
          <span className="text-mention uppercase tracking-wide text-slate-500">Semaine</span>
          <select className="controle" value={w} onChange={e => setW(+e.target.value)}>
            {W.map(x => <option key={x} value={x}>{lundi[x] ? `semaine du ${dateCourte(lundi[x])}` : `semaine ${x}`}</option>)}
          </select>
        </label>
        <div className="flex flex-col gap-1"><span className="text-mention uppercase tracking-wide text-slate-500">Jour</span>
          <Segments valeurs={JOURS.map((l, i) => [i, l])} valeur={j} onChange={setJ} /></div>
        <div className="flex flex-col gap-1"><span className="text-mention uppercase tracking-wide text-slate-500">Créneau</span>
          <Segments valeurs={BLOCS.map((l, i) => [i, l])} valeur={b} onChange={setB} marques={j < 5 ? TENDUS : []} /></div>
        <div className="flex flex-col gap-1"><span className="text-mention uppercase tracking-wide text-slate-500">Présents</span>
          <Segments valeurs={PRESENCES} valeur={p} onChange={setP} /></div>
        <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={libSans} onChange={e => setLibSans(e.target.checked)} />
          Rendre les salles réservées sans cours</label>
      </div>

      <CarresCreneau D={D} place={courante} p={p} titre={`${JOURS[j]} ${BLOCS[b]}`} />
      {place && <p className="text-second text-slate-600">Avec ces changements : {m.etroit} groupe{m.etroit > 1 ? 's' : ''} à l’étroit au lieu de {m0.etroit},
        {' '}{m.vide} salle{m.vide > 1 ? 's' : ''} à moitié vide{m.vide > 1 ? 's' : ''} au lieu de {m0.vide}, {m.grandesLibres} auditoire{m.grandesLibres > 1 ? 's' : ''} de 100 places et plus libre{m.grandesLibres > 1 ? 's' : ''} au lieu de {m0.grandesLibres}.</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="bouton bouton-fort" onClick={() => { setPlace(proposer(D, orig, p, libSans)); setChoix(null); }}>Proposer une meilleure répartition</button>
        <button type="button" className="bouton" onClick={() => { setPlace(null); setChoix(null); }}>Revenir à l’horaire</button>
        <span className="text-second text-slate-500">{choix == null ? 'Clique un cours pour le choisir.' : 'Clique la salle où le mettre : si elle est prise, les deux cours échangent.'}</span>
      </div>

      <div className="flex flex-wrap gap-x-5 border-b border-slate-200">
        {[['coupe', 'La coupe des bâtiments'], ['silhouette', 'La silhouette'], ['semaine', 'La semaine'], ['liste', 'La liste des salles']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setVue(k)} className={vue === k ? 'onglet-page onglet-page-actif' : 'onglet-page'}>{l}</button>))}
      </div>
      {vue !== 'semaine' && <div className="flex flex-wrap gap-x-4 gap-y-1 text-mention text-slate-500">
        {LEGENDE_PLAN.map(([k, l]) => <span key={k} className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3 rounded-[3px]" style={{ background: couleur(k), border: k === 'hors' ? '1px dashed #A7B2C1' : undefined }} />{l}</span>)}
        {vue !== 'liste' && <span>Hachuré ou pointillé : capacité inconnue (labos, bâtiment R).</span>}</div>}
      {vue === 'coupe' && <>
        <p className="text-second text-slate-500">Les bâtiments vus de face : un étage par ligne, du niveau 1 en bas. Chaque local est un rectangle dont la largeur suit ses places, du plus petit au plus grand. Un clic sur une salle de cours la choisit ; un second clic sur une autre y déplace le cours, ou échange les deux.</p>
        <Coupe D={D} place={courante} p={p} choix={choix} onClic={clic} /></>}
      {vue === 'silhouette' && <>
        <p className="text-second text-slate-500">Chaque local est un carré dont la surface suit ses places ; il se remplit comme un verre : la hauteur colorée, c’est la part des places occupées. Les grands auditoires à moitié vides sautent aux yeux.</p>
        <Silhouette D={D} place={courante} p={p} choix={choix} onClic={clic} /></>}
      {vue === 'semaine' && <>
        <p className="text-second text-slate-500">Le plan en petit, un par créneau du {JOURS[j].toLowerCase()} : plus un local est foncé, plus il est réservé ce créneau-là au fil des {W.length} semaines. On voit où et quand c’est plein, et où il reste de la place tout le quadrimestre.</p>
        <Semaine D={D} j={j} blocs={BLOCS} jour={JOURS[j]} /></>}
      {vue === 'liste' && ORDRE.filter(g => groupes[g]).map(g => (
        <div key={g} className="space-y-1.5">
          <h3 className="intertitre">{g}</h3>
          {groupes[g].map(i => {
            const [s, c] = D.salles[i]; const o = courante.get(i), o0 = orig.get(i);
            const n = o ? besoin(o, p) : null; const r = n != null && c ? n / c : null;
            return (
              <div key={i} role="button" tabIndex={0} onClick={() => clic(i)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clic(i); } }}
                className="carte px-3 py-2 grid gap-3 items-center cursor-pointer"
                style={{ gridTemplateColumns: 'minmax(7rem, 12rem) 3rem minmax(0, 1fr)',
                  outline: choix === i ? '2px solid var(--c-attente)' : undefined,
                  borderLeft: o !== o0 ? '4px solid var(--c-attente)' : undefined }}>
                <span className="font-semibold text-sm min-w-0">{s}</span>
                <span className="text-second text-slate-500 text-right tabular-nums">{c ?? '—'}</span>
                <div className="min-w-0">
                  {!o ? <span className="text-second text-slate-400 italic">libre</span> : (
                    <div className="space-y-1">
                      <div className="flex flex-wrap gap-x-2 items-baseline"><span className="text-sm">{o.nom}</span><span className="text-second text-slate-500">{o.form}</span></div>
                      {o.sans ? <PastilleEtat etat="neutre">sans cours précis</PastilleEtat>
                        : n == null ? <span className="text-second text-slate-400">effectif inconnu</span>
                        : c == null ? <span className="text-second text-slate-500">{n} étudiants · capacité inconnue</span>
                        : <div className="flex items-center gap-2 text-second tabular-nums">
                            <div className="flex-1 max-w-64 h-2 rounded bg-slate-100 overflow-hidden">
                              <div className="h-full" style={{ width: `${Math.min(100, r * 100)}%`, background: r > 1.05 ? 'var(--c-refuse)' : r < 0.5 ? 'var(--c-attente)' : 'var(--c-principal)' }} /></div>
                            <span><b>{n}</b> / {c}</span>
                            {r > 1.05 ? <PastilleEtat etat="corriger">à l’étroit</PastilleEtat> : r < 0.5 ? <PastilleEtat etat="surveiller">à moitié vide</PastilleEtat> : null}
                          </div>}
                    </div>)}
                </div>
              </div>);
          })}
        </div>))}

      <div className="space-y-2 pt-2">
        <h3 className="titre-carte">Sur tout le quadrimestre</h3>
        <p className="text-second text-slate-500">La même proposition appliquée à chaque créneau, avec le taux de présents choisi. Un cours dont l’effectif n’est pas connu garde sa salle ; les salles sans capacité connue ne reçoivent personne.</p>
        <button type="button" className="bouton" onClick={calculerTout}>Calculer pour toutes les semaines</button>
        {global && (
          <Tableau>
            <thead><tr><Th>Créneaux</Th><Th align="droite">Groupes à l’étroit</Th><Th align="droite">Salles à moitié vides</Th><Th align="droite">Grands auditoires libres</Th></tr></thead>
            <tbody>
              {[['Heures de tension (10 h 15 et 13 h 15, en semaine)', global.tens], ['Tous les créneaux', global.tot]].map(([l, T]) => (
                <Tr key={l}><Td>{l}</Td>
                  <Td align="droite">{fmt(T.a.etroit)} → <b>{fmt(T.b.etroit)}</b></Td>
                  <Td align="droite">{fmt(T.a.vide)} → <b>{fmt(T.b.vide)}</b></Td>
                  <Td align="droite">{fmt(T.a.grandes)} → <b>{fmt(T.b.grandes)}</b></Td></Tr>))}
            </tbody>
          </Tableau>)}
        {global && <p className="text-mention text-slate-400">Comptés en salle × créneau : « 40 → 5 », c’est 40 fois un groupe à l’étroit dans l’horaire actuel, 5 fois avec la répartition proposée.</p>}
      </div>

      <p className="text-mention text-slate-400">Effectifs : à l’IIP, ceux de Lucie (inscrits de l’UE ou du groupe, dispensés retirés) ; à la HELB, les inscrits par UE, partagés entre les groupes. Ce sont des inscrits ; le choix « Présents » les réduit. La salle des cours qui en changent chaque semaine est estimée. Rien de ce qui se fait ici n’est écrit dans Hyperplanning.</p>
    </div>
  );
}
