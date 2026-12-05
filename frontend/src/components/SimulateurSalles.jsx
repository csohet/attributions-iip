// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE SIMULATEUR DES SALLES DU CAMPUS (3.5.877, Charles : « intégrer ce simulateur à Lucie, accessible pour les gens de la HELB »).
 *
 * Un créneau (semaine, jour, bloc) : chaque salle de cours, rangée par taille, montre le cours qui l'occupe et son remplissage.
 * Un clic sur un cours, puis sur une autre salle : il y passe, ou les deux échangent. « Proposer une meilleure répartition » place
 * les grands groupes d'abord, chacun dans la plus petite salle où il tient. Rien ne s'écrit : c'est une simulation.
 * Les données viennent de `lib/simulateurSalles.js` (serveur) ; le même écran sert Lucie et la page publique (`/salles/:jeton`).
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Tableau, Th, Td, Tr, PastilleEtat } from './ui.jsx';
import { Coupe, Silhouette, Semaine, CarresCreneau, LEGENDE_PLAN, couleur } from './PlanSalles.jsx';
import { optimiser, optimiserAnnee, changementsDeSalle, occupants, estSalleDeCours } from '../lib/optimisationSalles.js';
import { sansLesStages, classesEnStage } from '../lib/stagesSalles.js';
import { avecAbandons, BLOCS_ABANDON, TAUX_DEFAUT, uesDeLExport, reste, blocDe as blocLu } from '../lib/abandonsSalles.js';
import './campus.css';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const BLOCS = ['8 h', '10 h 15', '13 h 15', '15 h 30', '17 h 45'];
const TENDUS = [1, 2];
const fmt = n => Number(n || 0).toLocaleString('fr-BE');
/** UN DÉGRADÉ DE BLEU (3.5.929, Charles : « un dégradé de bleu sera plus parlant ») : du bleu très pâle (aucune salle prise) au marine du
 *  campus (toutes prises), en continu ; remplace les quatre teintes calme · occupé · chargé · tension. */
const BLEU_PALE = [234, 244, 251], BLEU_CIEL = [74, 168, 222], MARINE = [35, 64, 107];
export function bleuDe(t) {
  const x = Math.max(0, Math.min(1, t || 0));
  const [a, b, u] = x < 0.5 ? [BLEU_PALE, BLEU_CIEL, x / 0.5] : [BLEU_CIEL, MARINE, (x - 0.5) / 0.5];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',')})`;
}
const bande = c => c == null ? 'Capacité inconnue (bâtiment R, auditoires R1)' : c >= 198 ? '198 places et plus' : c >= 100 ? '100 à 197 places' : c >= 50 ? '50 à 99 places' : 'Moins de 50 places';
const ORDRE = ['198 places et plus', '100 à 197 places', '50 à 99 places', 'Moins de 50 places', 'Capacité inconnue (bâtiment R, auditoires R1)'];
const dateCourte = iso => { if (!iso) return ''; const [, m, d] = iso.split('-'); return `${+d}/${+m}`; };

/** Les labos et salles de pratique paraissent sur le plan, pas dans le simulateur (3.5.880) : troisième valeur de la salle. */
export { estSalleDeCours, occupants } from '../lib/optimisationSalles.js';
const besoin = (o, p) => (o.eff == null ? null : Math.round(o.eff * p));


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

/** LE REMPLISSAGE DES AUDITOIRES, SEMAINE PAR SEMAINE (3.5.932, Charles : « par semaine, le pourcentage de remplissage des
 *  auditoires à la façon d'un carré rempli ou pas en hauteur, en fonction de l'heure » ; tranché : les PLACES occupées, une grille
 *  jours × créneaux). Auditoire = salle de cours de 100 places et plus, capacité connue. Chaque carré se remplit de bas en haut :
 *  étudiants assis (au plus la capacité de chaque auditoire) ÷ places de tous les auditoires, avec les présents et les abandons des
 *  curseurs. Un cours d'effectif inconnu ou une réservation sans cours occupe l'auditoire sans y compter d'étudiants : il se dit au
 *  survol. Un clic choisit le jour et le créneau. */
const SEUIL_AUD = 100;
export function remplissageAuditoires(D, w, j, b, pe) {
  let places = 0, assis = 0, pris = 0, inconnus = 0, sansPlace = 0, n = 0;
  const occ = occupants(D, w, j, b);
  D.salles.forEach((x, i) => {
    if (!estSalleDeCours(x) || x[1] == null || x[1] < SEUIL_AUD) return;
    n++; places += x[1];
    const o = occ.get(i); if (!o) return;
    pris++;
    const k = besoin(o, pe);
    if (k == null) { inconnus++; return; }
    assis += Math.min(k, x[1]); sansPlace += Math.max(0, k - x[1]);
  });
  return { n, places, assis, pris, inconnus, sansPlace, t: places ? assis / places : 0 };
}
function RemplissageAuditoires({ D, w, pe, j, b, onChoisir, semaine }) {
  const R = JOURS.map((_, jj) => BLOCS.map((_, bb) => remplissageAuditoires(D, w, jj, bb, pe)));
  const nAud = R[0][0].n, places = R[0][0].places;
  const tension = []; JOURS.slice(0, 5).forEach((_, jj) => TENDUS.forEach(bb => tension.push(R[jj][bb].t)));
  const moy = tension.length ? tension.reduce((a, v) => a + v, 0) / tension.length : 0;
  const pct = t => `${Math.round(t * 100)} %`;
  return (
    <div className="space-y-2">
      <p className="text-second text-slate-500">La semaine du {semaine} : un carré par jour et par créneau, qui se remplit de bas en haut comme un verre — la hauteur
        colorée, c’est la part des {fmt(places)} places des {nAud} auditoires (100 places et plus) réellement occupée par des étudiants, avec les présents et
        les abandons réglés plus haut. Aux heures de tension cette semaine : {pct(moy)} en moyenne. Un clic choisit le créneau.</p>
      <div className="grid gap-2 items-end" style={{ gridTemplateColumns: `4.2rem repeat(${JOURS.length}, minmax(0, 5.5rem))` }}>
        <div />{JOURS.map(jn => <div key={jn} className="campus-etq text-center">{jn.slice(0, 3)}.</div>)}
        {BLOCS.map((bl, bb) => (<Fragment key={bl}>
          <div className="text-second text-slate-500 tabular-nums self-center">{bl}</div>
          {JOURS.map((jn, jj) => { const r = R[jj][bb]; const actif = jj === j && bb === b;
            const titre = `${jn} ${bl} : ${fmt(r.assis)} étudiants sur ${fmt(r.places)} places (${pct(r.t)}) · ${r.pris} auditoire${r.pris > 1 ? 's' : ''} sur ${r.n} pris`
              + (r.inconnus ? ` · ${r.inconnus} sans effectif connu (réservation sans cours ou effectif inconnu)` : '')
              + (r.sansPlace ? ` · ${fmt(r.sansPlace)} étudiants sans place` : '');
            return (
              <button key={jn} type="button" aria-pressed={actif} onClick={() => onChoisir(jj, bb)} title={titre}
                className="relative w-full aspect-square overflow-hidden"
                style={{ background: 'var(--cp-pale)', outline: actif ? '2px solid var(--cp-orange)' : '1px solid var(--cp-filet)', outlineOffset: actif ? 1 : -1 }}>
                <span aria-hidden="true" className="absolute left-0 right-0 bottom-0" style={{ height: `${Math.min(100, r.t * 100)}%`, background: bleuDe(0.25 + r.t * 0.75), transition: 'height .3s' }} />
                <span className="absolute left-1.5 top-1 text-second font-semibold tabular-nums" style={{ color: r.t > 0.85 ? '#fff' : 'var(--cp-marine)' }}>{r.pris ? pct(r.t) : '—'}</span>
                {r.sansPlace > 0 && <span className="absolute top-0.5 right-1 text-mention font-bold" style={{ color: 'var(--cp-rouge)' }} aria-hidden="true">!</span>}
              </button>); })}
        </Fragment>))}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-mention text-slate-500">
        <span>— : aucun auditoire réservé</span>
        <span><b style={{ color: 'var(--cp-rouge)' }}>!</b> des étudiants sans place dans leur auditoire</span>
        <span>Au survol : étudiants, places, auditoires pris, réservations sans effectif connu.</span>
      </div>
    </div>
  );
}

const pc = r => `${(r * 100).toLocaleString('fr-BE', { maximumFractionDigits: 1 })} %`;
/** Le réglage des abandons (3.5.933) : un curseur par bloc, puis les UE qui ont leur propre taux (il l'emporte sur celui du bloc). */
function ReglageAbandons({ D, reglage, onChange, mois, mesuree }) {
  const ues = useMemo(() => uesDeLExport(D), [D]);
  const [choix, setChoix] = useState('');
  const poserBloc = (k, v) => onChange({ ...reglage, bloc: { ...reglage.bloc, [k]: v } });
  const poserUE = (k, v) => { const ue = { ...reglage.ue }; if (v == null) delete ue[k]; else ue[k] = v; onChange({ ...reglage, ue }); };
  const ligne = (id, libelle, v, poser, retirer) => (
    <label key={id} htmlFor={id} className="grid items-center gap-2" style={{ gridTemplateColumns: 'minmax(7rem, 11rem) minmax(6rem, 1fr) 3.5rem 4.5rem auto' }}>
      <span className="text-second truncate" title={libelle}>{libelle}</span>
      <input id={id} type="range" min="0" max="15" step="0.5" value={Math.round(v * 200) / 2} onChange={e => poser(Number(e.target.value) / 100)} />
      <b className="text-second tabular-nums text-right">{pc(v)}</b>
      <span className="text-mention text-slate-500 tabular-nums" title="ce qui reste du groupe à la semaine choisie">reste {Math.round(reste(v, mois) * 100)} %</span>
      {retirer ? <button type="button" className="campus-lien" onClick={retirer}>retirer</button> : <span />}
    </label>);
  return (
    <div className="space-y-1.5 py-2">
      {BLOCS_ABANDON.map(([k, l]) => ligne(`ab-${k}`, l, reglage.bloc[k] ?? 0, v => poserBloc(k, v)))}
      {mesuree != null && <p className="campus-note">Mesuré sur les présences de l’IIP, tous blocs confondus : {pc(mesuree)} par mois. <button type="button" className="campus-lien" onClick={() => onChange({ ...reglage, bloc: Object.fromEntries(BLOCS_ABANDON.map(([k]) => [k, mesuree])) })}>le mettre partout</button></p>}
      <div className="campus-etq pt-1">UE à part</div>
      {Object.entries(reglage.ue).map(([k, v]) => { const u = ues.find(x => x.cle === k); return ligne(`ab-ue-${k}`, `${k}${u ? ` · ${u.form}` : ''}`, v, x => poserUE(k, x), () => poserUE(k, null)); })}
      <div className="flex flex-wrap items-center gap-2">
        <select className="controle text-second max-w-[22rem]" value={choix} onChange={e => setChoix(e.target.value)} aria-label="UE à régler à part">
          <option value="">Choisir une UE ou un cours…</option>
          {ues.filter(u => reglage.ue[u.cle] == null).map(u => <option key={u.cle} value={u.cle}>{u.cle === u.nom ? u.nom : `${u.cle} — ${u.nom}`} ({u.form})</option>)}
        </select>
        <button type="button" className="bouton" disabled={!choix} onClick={() => { const u = ues.find(x => x.cle === choix); poserUE(choix, reglage.bloc[u ? blocLu(u.form) : 'autre'] ?? 0); setChoix(''); }}>Régler à part</button>
      </div>
    </div>);
}

const plusJours = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default function SimulateurSalles({ donnees: D0 }) {
  const W = useMemo(() => D0.semaines.map(s => s.w), [D0]);
  const lundi = useMemo(() => Object.fromEntries(D0.semaines.map(s => [s.w, s.lundi])), [D0]);
  // On s'ouvre sur le créneau de tension où le plus de groupes sont à l'étroit : un exemple parlant d'emblée.
  const depart = useMemo(() => {
    let best = { w: W[0], j: 0, b: 1, n: -1 };
    for (const w of W) for (let j = 0; j < 5; j++) for (const b of TENDUS) { const m = mesure(D0, occupants(D0, w, j, b), 1); if (m.etroit > best.n) best = { w, j, b, n: m.etroit }; }
    return best;
  }, [D0, W]);
  const [w, setW] = useState(depart.w), [j, setJ] = useState(depart.j), [b, setB] = useState(depart.b);
  const [p, setP] = useState(1), [libSans, setLibSans] = useState(false);
  const [place, setPlace] = useState(null), [choix, setChoix] = useState(null);
  const [global, setGlobal] = useState(null);
  const [vue, setVue] = useState('coupe');
  // LA RÉPARTITION OPTIMALE (3.5.888) : par semaine, ou une même salle pour un cours tout le quadrimestre (`propAnnee` garde la
  // proposition du jour et du créneau pour toutes les semaines : on passe d'une semaine à l'autre sans la perdre).
  const [mode, setMode] = useState('semaine');
  const [vu, setVu] = useState(null);
  // LES ABANDONS (3.5.893) : perte par mois, mesurée sur les présences de l'IIP (`D.abandons`), ajustable au curseur. Les effectifs
  // baissent semaine après semaine depuis la première semaine du quadrimestre ; `pe` = présents × ce qui reste à la semaine choisie.
  const mesuree = D0.abandons?.perteParMois;
  /* PAR BLOC, ET PAR UE EN EXCEPTION (3.5.933) : `reglage` = { bloc: { ba1… }, ue: { 'UE 250': taux } } ; les données `D` portent des
     effectifs déjà réduits à leur semaine (`avecAbandons`), si bien que `pe` n'est plus que la part des présents. */
  const [reglage, setReglage] = useState(() => ({ bloc: { ...TAUX_DEFAUT, ...(mesuree != null ? { autre: mesuree } : {}) }, ue: {} }));
  const [voirAbandons, setVoirAbandons] = useState(false);
  const D = useMemo(() => avecAbandons(D0, reglage), [D0, reglage]);
  const moisDe = ww => (Math.max(0, W.indexOf(ww)) * 7) / 30.4;
  const pe = p;
  const nCours = useMemo(() => D.salles.filter(estSalleDeCours).length, [D]);
  const heuresSem = useMemo(() => W.map(ww => Object.keys(D.slots).filter(k => k.startsWith(ww + '-')).reduce((t, k) => t + D.slots[k].length, 0)), [D, W]);
  const maxSem = Math.max(1, ...heuresSem);
  /* LE DEUXIÈME QUADRIMESTRE (3.5.893, tranché : projection sur l'horaire du Q1 en attendant son export). Le milieu du Q2 tombe
     environ cinq mois après le début du Q1 : les effectifs y valent (1 − perte)^5 de ceux du début. Calculé une fois par réglage. */
  const q2 = useMemo(() => {
    const Dab = avecAbandons(D0, reglage, { mois: 5 }), pQ2 = p;
    let i0 = 0, i5 = 0; for (const l of Object.values(D0.slots)) l.forEach(x => { if (x[3] != null) i0 += x[3]; }); for (const l of Object.values(Dab.slots)) l.forEach(x => { if (x[3] != null) i5 += x[3]; });
    // LES STAGES (3.5.934) : la k-ième semaine de cours du Q2 répond à la k-ième du Q1 ; les classes en stage quittent leurs salles.
    const st = sansLesStages(Dab, D0.stages), Dq2 = st.D;
    const fQ2 = i0 ? i5 / i0 : 1;
    const a = { e: 0, v: 0, g: 0 }, z = { e: 0, v: 0, g: 0 };
    for (const ww of W) for (let jj = 0; jj < 5; jj++) for (const bb of TENDUS) {
      const o = occupants(D, ww, jj, bb); if (!o.size) continue;
      const oq = occupants(Dq2, ww, jj, bb);
      const x = mesure(D, o, p), y = mesure(Dq2, oq, pQ2), r = mesure(Dq2, optimiser(Dq2, oq, pQ2, libSans), pQ2);
      a.e += x.etroit; a.v += x.vide; a.g += x.grandesLibres; z.e += y.etroit; z.v += y.vide; z.g += r.grandesLibres;
    }
    return { fQ2, a, z, st };
  }, [D, D0, W, p, reglage, libSans]);
  const prises = (jj, bb) => (D.slots[`${w}-${jj}-${bb}`] || []).filter(x => estSalleDeCours(D.salles[x[0]])).length;   // QUI OCCUPE QUOI (3.5.892) : le dernier local cliqué
  const [propAnnee, setPropAnnee] = useState(null);

  const orig = useMemo(() => occupants(D, w, j, b), [D, w, j, b]);
  useEffect(() => { setPlace(null); setChoix(null); }, [w, j, b, libSans]);
  useEffect(() => { setPropAnnee(null); }, [j, b, p, reglage, libSans, mode]);
  const courante = useMemo(() => {
    if (place) return place;
    if (propAnnee) return propAnnee.get(w);
    const m = new Map(orig); if (libSans) [...m].forEach(([i, o]) => { if (o.sans) m.delete(i); }); return m;
  }, [place, orig, libSans, propAnnee, w]);
  const m = mesure(D, courante, pe), m0 = mesure(D, orig, pe);

  const clic = i => {
    setVu(i);                                      // « qui occupe quoi » : tout local cliqué s'ouvre dans le panneau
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
    const annee = mode === 'annee' ? new Map() : null;
    if (annee) for (let jj = 0; jj < 6; jj++) for (let bb = 0; bb < 5; bb++) annee.set(`${jj}-${bb}`, optimiserAnnee(D, jj, bb, p, libSans, occupants));
    for (const ww of W) for (let jj = 0; jj < 6; jj++) for (let bb = 0; bb < 5; bb++) {
      const o = occupants(D, ww, jj, bb); if (!o.size) continue;
      const pw = p; const a = mesure(D, o, pw), r = mesure(D, annee ? annee.get(`${jj}-${bb}`).get(ww) : optimiser(D, o, pw, libSans), pw);
      const add = T => { T.a.etroit += a.etroit; T.a.vide += a.vide; T.a.grandes += a.grandesLibres; T.b.etroit += r.etroit; T.b.vide += r.vide; T.b.grandes += r.grandesLibres; };
      add(tot); if (jj < 5 && TENDUS.includes(bb)) add(tens);
    }
    // Les cours qui changent de salle d'une semaine à l'autre, avant et après.
    let c0 = 0, c1 = 0, nc = 0;
    for (let jj = 0; jj < 6; jj++) for (let bb = 0; bb < 5; bb++) {
      const avantP = new Map(W.map(ww => [ww, occupants(D, ww, jj, bb)]));
      const apresP = annee ? annee.get(`${jj}-${bb}`) : new Map(W.map(ww => [ww, optimiser(D, avantP.get(ww), p, libSans)]));
      const x = changementsDeSalle(D, avantP), y = changementsDeSalle(D, apresP); c0 += x.changent; c1 += y.changent; nc += x.cours;
    }
    setGlobal({ tot, tens, chg: { avant: c0, apres: c1, cours: nc }, mode });
  };

  const groupes = {}; D.salles.forEach((x, i) => { if (estSalleDeCours(x)) (groupes[bande(x[1])] ??= []).push(i); });
  const avant = (v, v0) => (v0 !== v ? `au lieu de ${v0}` : undefined);

  return (
    <div className="campus space-y-4">
      {/* LA BARRE « CALENDRIER » (3.5.893, projet A retenu par Charles ; « jour en horizontal ») : à gauche les semaines en colonnes,
          hautes comme les cours de la semaine ; à droite la semaine choisie en grille créneaux × jours, colorée par le nombre de salles
          de cours prises ; un clic choisit jour et créneau. Dessous, les deux curseurs : présents et abandons. */}
      <div className="campus-barre">
        <div className="campus-sems">
          <div className="campus-etq">Semaine du {dateCourte(lundi[w])}</div>
          <div className="campus-colonnes">
            {W.map((ww, k) => (
              <button key={ww} type="button" aria-pressed={ww === w} onClick={() => setW(ww)} title={`semaine du ${dateCourte(lundi[ww])} : ${heuresSem[k]} réservations`}
                style={{ height: `${Math.max(12, heuresSem[k] / maxSem * 100)}%` }}><span>{k % 2 ? '' : dateCourte(lundi[ww])}</span></button>))}
          </div>
          <div className="campus-curseurs">
            <label htmlFor="salles-presents"><span className="campus-etq">Présents</span>
              <b>{Math.round(p * 100) === 100 ? 'tous les inscrits' : `${Math.round(p * 100)} % des inscrits`}</b>
              <input id="salles-presents" type="range" min="50" max="100" step="5" value={Math.round(p * 100)} onChange={e => setP(Number(e.target.value) / 100)} /></label>
            <div><span className="campus-etq">Abandons par mois</span>
              <b className="block text-[13px] font-semibold whitespace-nowrap">{BLOCS_ABANDON.slice(0, 3).map(([k, l]) => `${l} ${pc(reglage.bloc[k])}`).join(' · ')}{Object.keys(reglage.ue).length ? ` · ${Object.keys(reglage.ue).length} UE à part` : ''}</b>
              <button type="button" className="campus-lien" onClick={() => setVoirAbandons(v => !v)}>{voirAbandons ? 'fermer' : 'régler par bloc et par UE'}</button></div>
          </div>
          {voirAbandons && <ReglageAbandons D={D0} reglage={reglage} onChange={setReglage} mois={moisDe(w)} mesuree={mesuree} />}
          <p className="campus-note">Semaine du {dateCourte(lundi[w])} : il reste {BLOCS_ABANDON.slice(0, 3).map(([k, l]) => `${pc(reste(reglage.bloc[k], moisDe(w)))} des ${l}`).join(', ')} du début ; {Math.round(pe * 100)} % des restants sont comptés en salle.
            {mesuree != null && <> Abandons mesurés sur les présences de l’IIP, tous blocs confondus : {pc(mesuree)} par mois.</>}</p>
          {D0.stages && (() => { const l = classesEnStage(D0.stages, plusJours(lundi[w], j)); return <p className="campus-note">{JOURS[j]} {dateCourte(plusJours(lundi[w], j))} : {l.length ? <>en stage — {l.join(', ')} (l’export en tient déjà compte).</> : 'aucune classe en stage.'}</p>; })()}
          <label className="campus-case"><input type="checkbox" checked={libSans} onChange={e => setLibSans(e.target.checked)} /> Rendre les salles réservées sans cours</label>
        </div>
        <div className="campus-grille">
          <div className="campus-etq">Jour et créneau — salles de cours prises sur {nCours}</div>
          <div className="campus-table" style={{ gridTemplateColumns: `4.2rem repeat(${JOURS.length}, minmax(0, 1fr))` }}>
            <div />{JOURS.map(jn => <div key={jn} className="campus-h">{jn.slice(0, 3)}.</div>)}
            {BLOCS.map((bl, bb) => (<Fragment key={bl}>
              <div className="campus-bloc">{bl}</div>
              {JOURS.map((jn, jj) => { const n = prises(jj, bb); return (
                <button key={jn} type="button" aria-pressed={jj === j && bb === b} onClick={() => { setJ(jj); setB(bb); }} title={`${jn} ${bl} : ${n} salles de cours prises sur ${nCours}`}
                  style={{ background: bleuDe(n / nCours), color: n / nCours > 0.5 ? '#fff' : 'var(--cp-marine)' }}>{n}</button>); })}
            </Fragment>))}
          </div>
          <div className="campus-leg" style={{ alignItems: 'center' }}>peu de salles prises
            <span aria-hidden="true" style={{ display: 'inline-block', width: 160, height: 10, background: `linear-gradient(90deg, ${bleuDe(0)}, ${bleuDe(0.5)}, ${bleuDe(1)})` }} />toutes prises</div>
        </div>
      </div>

      <CarresCreneau D={D} place={courante} p={pe} titre={`${JOURS[j]} ${BLOCS[b]}`} />
      {(place || propAnnee) && <p className="text-second text-slate-600">Avec ces changements : {m.etroit} groupe{m.etroit > 1 ? 's' : ''} à l’étroit au lieu de {m0.etroit},
        {' '}{m.vide} salle{m.vide > 1 ? 's' : ''} à moitié vide{m.vide > 1 ? 's' : ''} au lieu de {m0.vide}, {m.grandesLibres} auditoire{m.grandesLibres > 1 ? 's' : ''} de 100 places et plus libre{m.grandesLibres > 1 ? 's' : ''} au lieu de {m0.grandesLibres}.</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Segments valeurs={[['semaine', 'Optimiser cette semaine'], ['annee', 'Même salle tout le quadrimestre']]} valeur={mode} onChange={setMode} />
        <button type="button" className="bouton bouton-fort" onClick={() => {
          setChoix(null);
          if (mode === 'annee') { setPlace(null); setPropAnnee(optimiserAnnee(D, j, b, pe, libSans, occupants)); }
          else setPlace(optimiser(D, orig, pe, libSans));
        }}>Proposer la répartition optimale</button>
        <button type="button" className="bouton" onClick={() => { setPlace(null); setPropAnnee(null); setChoix(null); }}>Revenir à l’horaire</button>
        <span className="text-second text-slate-500">{choix == null ? 'Clique un cours pour le choisir.' : 'Clique la salle où le mettre : si elle est prise, les deux cours échangent.'}</span>
      </div>

      <details className="text-second text-slate-600">
        <summary className="cursor-pointer text-slate-500">Comment Lucie cherche la meilleure répartition</summary>
        <p className="mt-1 max-w-4xl">C’est un problème d’affectation : à chaque créneau, des groupes et des salles. Essayer toutes les permutations est impossible
          (34 salles, c’est environ 3 × 10³⁸ répartitions) ; Lucie emploie l’algorithme hongrois, qui trouve la répartition la meilleure, exactement, en une fraction de seconde.
          « La meilleure » se mesure par un coût, dans cet ordre : un étudiant sans place coûte très cher ; une chaise vide coûte, d’autant plus que la salle est grande ;
          un cours qui quitte sa salle coûte un peu. « Même salle tout le quadrimestre » donne en plus à chaque cours qui revient une seule salle pour toutes ses semaines,
          et ne l’en fait sortir que pour éviter de laisser des étudiants sans place. Les cours dont l’effectif est inconnu, les labos et les salles sans capacité connue ne bougent pas.</p>
      </details>

      <div className="flex flex-wrap gap-x-5 border-b border-slate-200">
        {[['coupe', 'La coupe des bâtiments'], ['silhouette', 'La silhouette'], ['auditoires', 'Les auditoires, la semaine'], ['semaine', 'La semaine'], ['liste', 'La liste des salles']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setVue(k)} className={vue === k ? 'onglet-page onglet-page-actif' : 'onglet-page'}>{l}</button>))}
      </div>
      {vue !== 'semaine' && vue !== 'auditoires' && <div className="flex flex-wrap gap-x-4 gap-y-1 text-mention text-slate-500">
        {LEGENDE_PLAN.map(([k, l]) => <span key={k} className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3 rounded-[3px]" style={{ background: couleur(k), border: k === 'hors' ? '1px dashed #A7B2C1' : undefined }} />{l}</span>)}
        {vue !== 'liste' && <span>Hachuré ou pointillé : capacité inconnue (labos, bâtiment R).</span>}</div>}
      {vue === 'coupe' && <>
        <p className="text-second text-slate-500">Les bâtiments vus de face : un étage par ligne, du niveau 1 en bas. Chaque local est un rectangle dont la largeur suit ses places, du plus petit au plus grand. Un clic sur une salle de cours la choisit ; un second clic sur une autre y déplace le cours, ou échange les deux.</p>
        <Coupe D={D} place={courante} p={pe} choix={choix} onClic={clic} /></>}
      {vue === 'silhouette' && <>
        <p className="text-second text-slate-500">Chaque local est un carré dont la surface suit ses places ; il se remplit comme un verre : la hauteur colorée, c’est la part des places occupées. Les grands auditoires à moitié vides sautent aux yeux.</p>
        <Silhouette D={D} place={courante} p={pe} choix={choix} onClic={clic} /></>}
      {vue === 'auditoires' && <RemplissageAuditoires D={D} w={w} pe={pe} j={j} b={b} semaine={dateCourte(lundi[w])} onChoisir={(jj, bb) => { setJ(jj); setB(bb); }} />}
      {vue === 'semaine' && <>
        <p className="text-second text-slate-500">Le plan en petit, un par créneau du {JOURS[j].toLowerCase()} : plus un local est foncé, plus il est réservé ce créneau-là au fil des {W.length} semaines. On voit où et quand c’est plein, et où il reste de la place tout le quadrimestre.</p>
        <Semaine D={D} j={j} blocs={BLOCS} jour={JOURS[j]} /></>}
      {vue === 'liste' && ORDRE.filter(g => groupes[g]).map(g => (
        <div key={g} className="space-y-1.5">
          <h3 className="intertitre">{g}</h3>
          {groupes[g].map(i => {
            const [s, c] = D.salles[i]; const o = courante.get(i), o0 = orig.get(i);
            const n = o ? besoin(o, pe) : null; const r = n != null && c ? n / c : null;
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

      {vu != null && D.salles[vu] && (() => {
        const [nomS, cap] = D.salles[vu], o = courante.get(vu), o0 = orig.get(vu), n = o && o.eff != null ? Math.round(o.eff * pe) : null;
        const fil = W.map(ww => ({ ww, o: occupants(D, ww, j, b).get(vu) }));
        return (
          <div className="carte">
            <div className="entete-carte px-4 py-2.5 flex flex-wrap items-baseline gap-x-3">
              <h3 className="titre-carte">Qui occupe {nomS}</h3>
              <span className="text-second text-slate-500">{cap ? `${cap} places` : 'capacité inconnue'} · {JOURS[j]} {BLOCS[b]}</span>
              <button type="button" className="ml-auto text-second text-slate-500 underline" onClick={() => setVu(null)}>Fermer</button>
            </div>
            <div className="px-4 py-3 grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
              <div className="space-y-1 text-sm">
                <div className="text-mention uppercase tracking-wide text-slate-500">Semaine du {dateCourte(lundi[w])}</div>
                {!o ? <div className="text-slate-500">Libre{D.salles[vu][3] ? ' — pas dans l’export Hyperplanning : occupation inconnue' : ''}.</div> : <>
                  <div><b>{o.nom}</b></div>
                  <div className="text-slate-600">{o.form}</div>
                  <div className="text-slate-600">{o.sans ? 'Réservée sans cours précis.' : n == null ? 'Effectif inconnu.' : `${n} étudiant${n > 1 ? 's' : ''}${cap ? ` pour ${cap} places — salle remplie à ${Math.round(n / cap * 100)} %` : ''}.`}</div>
                </>}
                {o !== o0 && <div className="text-second" style={{ color: 'var(--c-attente)' }}>Dans l’horaire actuel : {o0 ? `${o0.nom} (${o0.form})` : 'libre'}.</div>}
              </div>
              <div className="space-y-1">
                <div className="text-mention uppercase tracking-wide text-slate-500">Le {JOURS[j].toLowerCase()} à {BLOCS[b]}, semaine par semaine (horaire actuel)</div>
                <div className="grid gap-x-3 text-second" style={{ gridTemplateColumns: 'auto minmax(0, 1fr)' }}>
                  {fil.map(({ ww, o: x }) => (<Fragment key={ww}>
                    <span className={`tabular-nums ${ww === w ? 'font-bold' : 'text-slate-500'}`}>{dateCourte(lundi[ww])}</span>
                    <span className={`truncate ${ww === w ? 'font-bold' : ''}`} title={x ? `${x.nom} (${x.form})` : 'libre'}>{x ? `${x.nom}${x.eff != null ? ` · ${Math.round(x.eff * p)} ét.` : ''}` : <span className="text-slate-400">libre</span>}</span>
                  </Fragment>))}
                </div>
              </div>
            </div>
          </div>);
      })()}

      {q2 && (() => {
        const { fQ2, a, z, st } = q2;
        return (
          <div className="campus-q2">
            <div className="campus-etq">Et au deuxième quadrimestre ?</div>
            <p>Avec les abandons réglés par bloc, il resterait environ <b>{Math.round(fQ2 * 100)} %</b> des inscrits du début au milieu du Q2.
              Projection sur l’horaire du Q1, aux heures de tension (en attendant l’export du Q2) :</p>
            {D0.stages ? <p>{st.semaines ? <>Le calendrier des stages est appliqué sur {st.semaines} semaines du Q2 : les classes en stage quittent leurs salles
              (<b>{fmt(st.liberees)}</b> réservations libérées, {fmt(st.reduites)} réduites de moitié ou en partie).</> : 'Le calendrier des stages déposé ne couvre pas les semaines du Q2.'}</p>
              : <p className="campus-note">Sans calendrier des stages : les classes en stage au Q2 gardent ici leurs salles.</p>}
            <div className="campus-q2-chiffres">
              <div><b>{fmt(a.e)} → {fmt(z.e)}</b><span>groupes à l’étroit</span></div>
              <div><b>{fmt(a.v)} → {fmt(z.v)}</b><span>salles remplies à moins de la moitié</span></div>
              <div><b>{fmt(a.g)} → {fmt(z.g)}</b><span>grands auditoires libres, avec la répartition optimale</span></div>
            </div>
            <p className="campus-note">Comptés en salle × créneau sur {W.length} semaines. À remplacer par le vrai horaire du Q2 dès qu’il est déposé.</p>
          </div>);
      })()}

      <div className="space-y-2 pt-2">
        <h3 className="titre-carte">Sur tout le quadrimestre</h3>
        <p className="text-second text-slate-500">La même proposition appliquée à chaque créneau, avec le taux de présents et le mode choisis. Un cours dont l’effectif n’est pas connu garde sa salle ; les salles sans capacité connue ne reçoivent personne.</p>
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
        {global?.chg && <p className="text-second text-slate-600">Cours qui changent de salle d’une semaine à l’autre : <b>{fmt(global.chg.avant)}</b> dans l’horaire actuel,
          <b> {fmt(global.chg.apres)}</b> avec la répartition proposée ({global.mode === 'annee' ? 'même salle tout le quadrimestre' : 'optimisée semaine par semaine'}).</p>}
        {global && <p className="text-mention text-slate-400">Comptés en salle × créneau : « 40 → 5 », c’est 40 fois un groupe à l’étroit dans l’horaire actuel, 5 fois avec la répartition proposée.</p>}
      </div>

      <p className="text-mention text-slate-400">Effectifs : à l’IIP, ceux de Lucie (inscrits de l’UE ou du groupe, dispensés retirés) ; à la HELB, les inscrits par UE, partagés entre les groupes. Ce sont des inscrits ; le curseur « Présents » les réduit. La salle des cours qui en changent chaque semaine est estimée. Rien de ce qui se fait ici n’est écrit dans Hyperplanning.</p>
    </div>
  );
}
