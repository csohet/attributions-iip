// Lucie © 2026 Charles Sohet — tous droits réservés. Protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
//
// LA SESSION EN IMAGES (Charles, 18/12/2026 : « un scénario qui montre par diagramme la session — tout, puis par section, par groupe ; un
// graphe des surveillants ; les locaux avec des personnes et des surveillants, petits personnages placés dans l'auditoire » ; puis « sur le
// plan 2D, le vrai plan, coloré avec les cours » ; maquette validée). Pour un scénario ouvert : la frise du jour local par local, trois
// graphiques des surveillants (le besoin avant/après, trouvés et à trouver, la charge de chacun), les locaux d'un créneau en petits plans
// avec leurs personnages, ce qui reste à rapprocher (même titulaire, besoins spécifiques), et les vrais plans des étages.
import { useEffect, useMemo, useRef, useState } from 'react';
import { authHeaders } from '../lib/api';
import { proposerSessionJanvier, surveillanceSession, planDesBancs, placerDansLesBancs } from '../lib/sessionJanvier.js';
import { proposerSurveillants, dateC, heure } from '../lib/horaireSurMesure.js';
import { locauxDuScenario, demiJournee } from '../lib/simulationExamens.js';
import { couleurCursus } from '../lib/teinteCours.js';
import { codeLocal } from '../lib/plansCampus.js';
import PlansCampus from './PlansCampus.jsx';

const DEBUT = 8 * 60, FIN = 21 * 60 + 30;
const C_IIP = 'var(--c-principal, #16406A)', C_HELB = 'var(--cp-ciel, #0A8FBF)', C_RENF = '#7FB3D5', C_MANQUE = 'var(--c-attente, #E39A3F)';
const cohorteDe = l => `${String(l.section || '').trim()}${l.annee ? ` ${l.annee}` : ''}`.trim() || '—';
/** L'étage d'un local (« P2 », « R4 », « Tc1 ») ; le Nile est au P3. */
const etageDe = nom => { if (/nile/i.test(nom)) return 'P3'; const c = codeLocal(nom); return c ? c.split('.')[0] : null; };

function Personnage({ c, t, taille = 12, titre }) {
  return (
    <span className="inline-flex flex-col items-center leading-none" title={titre}>
      <svg width={taille * 0.75} height={taille} viewBox="0 0 9 12" aria-hidden="true"><circle cx="4.5" cy="2.5" r="2.2" style={{ fill: c }} /><path d="M0.5 12V8.5a4 3.5 0 0 1 8 0V12z" style={{ fill: c }} /></svg>
      {t && <span style={{ fontSize: Math.max(8, taille * 0.55), fontWeight: 700, color: c }}>{t}</span>}
    </span>);
}

/** Les personnes d'un local : du fichier (titulaire T), proposées (IIP, HELB, renfort), puis à trouver. */
function gensDe(g, props, ecoleDe) {
  const L = g.personnes.map(p => ({ c: C_IIP, t: p.titulaire ? 'T' : '', titre: `${p.nom}${p.titulaire ? ' — titulaire' : ''}` }));
  for (const p of props) L.push({ c: p.renfort ? C_RENF : (ecoleDe(p) === 'IIP' ? C_IIP : C_HELB), t: '', titre: `${p.nom} — proposé${p.renfort ? ' (renfort)' : ''}` });
  const reste = Math.max(0, g.faut - L.length);
  for (let k = 0; k < reste; k++) L.push({ c: C_MANQUE, t: '?', titre: 'à trouver' });
  return L.slice(0, Math.max(g.faut, L.length));
}

function PetitPlan({ D, g, gens, grand = false }) {
  const pl = planDesBancs(D, g.local);
  const place = placerDansLesBancs(pl, g.epreuves.map(e => e.n || 0));
  const T = grand ? 14 : 6, G = grand ? 3 : 1.5;
  const largeur = pl.par_rangee * (T + G), hauteur = pl.rangees * (T + G);
  return (
    <div className="space-y-1.5">
      <svg viewBox={`-1 -1 ${largeur + 2} ${hauteur + (grand ? 14 : 7)}`} className="w-full" style={{ maxHeight: grand ? '26rem' : '7.5rem' }} role="img" aria-label={`Plan des bancs de ${g.local}`}>
        <rect x="0" y="0" width={largeur - G} height={grand ? 5 : 2.5} rx="1" style={{ fill: '#C9D0D9' }} />
        {place.bancs.map(([r, c, e, libre, v]) => <g key={`${r}-${c}`}>
          <rect x={c * (T + G)} y={(grand ? 9 : 4.5) + r * (T + G)} width={T} height={T} rx={grand ? 2 : 1}
            style={{ fill: e == null ? (libre ? '#fff' : '#EEF1F5') : couleurCursus(g.epreuves[e].l.section), opacity: e == null ? 1 : (e % 2 ? 0.72 : 1), stroke: '#D5DAE1', strokeWidth: 0.4 }} />
          {grand && v && <text x={c * (T + G) + T / 2} y={9 + r * (T + G) + T * 0.72} textAnchor="middle" style={{ fill: '#fff', fontSize: T * 0.6, fontWeight: 700 }}>{v}</text>}
        </g>)}
      </svg>
      <div className="flex flex-wrap justify-center gap-1">{gens.map((p, k) => <Personnage key={k} {...p} taille={grand ? 22 : 13} />)}</div>
      {place.sansBanc > 0 && <div className="text-mention font-semibold text-center" style={{ color: 'var(--c-refuse)' }}>{place.sansBanc} sans banc sur ce plan</div>}
    </div>);
}

/** Des barres côte à côte ou empilées, une colonne par demi-journée. */
function Barres({ colonnes, max, empile = false }) {
  return (
    <div>
      <div className="flex items-end gap-1" style={{ height: 160, borderBottom: '1px solid rgb(var(--gris-300))' }}>
        {colonnes.map(c => <div key={c.cle} className="flex-1 h-full flex" title={c.titre}
          style={{ flexDirection: empile ? 'column' : 'row', justifyContent: 'flex-end', alignItems: empile ? 'stretch' : 'flex-end', gap: empile ? 0 : 2 }}>
          {(empile ? [...c.parts].reverse() : c.parts).map((p, k) => <div key={k} style={{ [empile ? 'height' : 'height']: `${(p.v / max) * 100}%`, flex: empile ? 'none' : 1, background: p.c }} />)}
        </div>)}
      </div>
      <div className="flex gap-1 mt-1">{colonnes.map(c => <span key={c.cle} className="flex-1 text-center text-mention truncate" style={{ color: 'var(--cp-gris)' }}>{c.nom}</span>)}</div>
    </div>);
}

export default function SessionEnImages({ D, sc, simulationId }) {
  // Le scénario comme une session : ses lignes, et ses locaux posés sur chaque ligne (la répartition de la session les reprend).
  const { D2, S2, S0 } = useMemo(() => {
    const loc = locauxDuScenario(D, sc.lignes);
    const lignes = sc.lignes.map(l => (l.nature === 'ecrit' && loc.has(l.ri) ? { ...l, posees: loc.get(l.ri) } : l));
    const D2 = { ...D, examens: { ...D.examens, lignes, retouches: {} } };
    const P2 = proposerSessionJanvier(D2), P0 = proposerSessionJanvier(D);
    return { D2, S2: P2 ? surveillanceSession(D2, P2) : [], S0: P0 ? surveillanceSession(D, P0) : [] };
  }, [D, sc]);

  const [dispo, setDispo] = useState(null);
  useEffect(() => {
    if (!simulationId || !S2.length) return;
    const jours = [...new Set(S2.map(g => g.date))].sort();
    fetch(`/api/simulateur-salles/${simulationId}/examens/disponibilites?du=${jours[0]}&au=${jours[jours.length - 1]}`, { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : null)).then(setDispo).catch(() => setDispo(null));
  }, [simulationId, S2]);
  const R = useMemo(() => (dispo ? proposerSurveillants(S2, dispo, { D: D2 }) : null), [dispo, S2, D2]);
  const ecoleParId = useMemo(() => new Map((R?.enseignants || []).map(e => [String(e.id), e.ecole || 'IIP'])), [R]);
  const ecoleDe = p => ecoleParId.get(String(p.prof_id)) || 'IIP';
  const propsDe = g => (R?.propositions || []).filter(p => p.date === g.date && p.local === g.local && p.h1 < g.h2 && g.h1 < p.h2);

  const jours = useMemo(() => [...new Set(S2.map(g => g.date))].sort(), [S2]);
  const [jour, setJour] = useState(null);
  const [demi, setDemi] = useState('m');
  const [vue, setVue] = useState('tout');
  const [section, setSection] = useState(null);
  const [groupe, setGroupe] = useState('');
  const [ouvert, setOuvert] = useState(null);
  const j = jour && jours.includes(jour) ? jour : jours[0];
  const sections = useMemo(() => [...new Set(sc.lignes.filter(l => l.nature === 'ecrit' && l.date).map(cohorteDe))].sort((a, b) => a.localeCompare(b, 'fr')), [sc]);
  const ecrits = useMemo(() => sc.lignes.filter(l => l.nature === 'ecrit' && l.date).sort((a, b) => cohorteDe(a).localeCompare(cohorteDe(b), 'fr') || String(a.intitule).localeCompare(String(b.intitule), 'fr')), [sc]);
  const voit = e => vue === 'tout' || (vue === 'section' ? cohorteDe(e.l) === (section || sections[0]) : String(e.l.ri) === String(groupe || ecrits[0]?.ri));
  // En « par groupe », la frise se place d'office sur le jour de l'écrit choisi.
  useEffect(() => { if (vue === 'groupe') { const l = ecrits.find(x => String(x.ri) === String(groupe || ecrits[0]?.ri)); if (l) { setJour(l.date); setDemi(demiJournee(l.h1)); } } }, [vue, groupe, ecrits]);

  // 1 · LA FRISE DU JOUR
  const duJour = S2.filter(g => g.date === j);
  const locauxJour = [...new Set(duJour.map(g => g.local))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  const pct = m => ((Math.min(Math.max(m, DEBUT), FIN) - DEBUT) / (FIN - DEBUT)) * 100;

  // 2-3 · PAR DEMI-JOURNÉE
  const demis = useMemo(() => {
    const cles = [...new Set([...S0, ...S2].map(g => `${g.date}|${demiJournee(g.h1)}`))].sort();
    return cles.map(k => {
      const [d, m] = k.split('|'), ici = S2.filter(g => g.date === d && demiJournee(g.h1) === m), avant = S0.filter(g => g.date === d && demiJournee(g.h1) === m);
      let fichier = 0, iip = 0, helb = 0, renf = 0, manque = 0;
      for (const g of ici) {
        const pr = propsDe(g); fichier += Math.min(g.personnes.length, g.faut);
        for (const p of pr) { if (p.renfort) renf++; else if (ecoleDe(p) === 'IIP') iip++; else helb++; }
        manque += Math.max(0, g.faut - g.personnes.length - pr.length);
      }
      return { cle: k, d, m, nom: `${Number(d.slice(8, 10))}${m}`, avant: avant.reduce((t, g) => t + g.faut, 0), apres: ici.reduce((t, g) => t + g.faut, 0), fichier, iip, helb, renf, manque };
    });
  }, [S0, S2, R]);   // eslint-disable-line react-hooks/exhaustive-deps
  const maxBesoin = Math.max(1, ...demis.map(x => Math.max(x.avant, x.apres)));
  const maxTrouve = Math.max(1, ...demis.map(x => x.fichier + x.iip + x.helb + x.renf + x.manque));
  const charge = useMemo(() => {
    if (!R) return null;
    const n = [0, 0, 0, 0, 0, 0, 0];
    for (const e of R.enseignants) n[Math.min(6, e.nb || 0)]++;
    return { n, sous: R.enseignants.filter(e => (e.nb || 0) < 2).length, max: Math.max(1, ...n) };
  }, [R]);

  // 5 · LE CRÉNEAU
  const creneau = S2.filter(g => g.date === j && demiJournee(g.h1) === demi);
  const grand = creneau.find(g => `${g.local}|${g.h1}` === ouvert) || null;
  const refGrand = useRef(null);
  useEffect(() => { if (grand) refGrand.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [ouvert]);   // eslint-disable-line react-hooks/exhaustive-deps
  const demisDuJour = [...new Set(duJour.map(g => demiJournee(g.h1)))].sort();

  // 6 · CE QUI RESTE À RAPPROCHER : le même titulaire dans deux locaux d'étages différents ; un local à besoins spécifiques loin de son écrit.
  const rapprocher = useMemo(() => {
    const A = [];
    const parDemi = new Map(); for (const g of S2) { const k = `${g.date}|${demiJournee(g.h1)}`; (parDemi.get(k) || parDemi.set(k, []).get(k)).push(g); }
    for (const [k, G] of parDemi) {
      const tit = new Map();
      for (const g of G) for (const p of g.personnes.filter(x => x.titulaire)) { const s = tit.get(p.nom.toUpperCase()) || tit.set(p.nom.toUpperCase(), { nom: p.nom, locaux: new Set() }).get(p.nom.toUpperCase()); s.locaux.add(g.local); }
      for (const t of tit.values()) {
        const ls = [...t.locaux]; if (ls.length < 2) continue;
        const etages = new Set(ls.map(etageDe).filter(Boolean));
        A.push({ k: `t|${k}|${t.nom}`, quand: k, genre: 'titulaire', bon: etages.size <= 1, texte: `${t.nom} : ${ls.join(', ')}`, detail: etages.size <= 1 ? 'même étage' : `étages ${[...etages].join(' et ')}` });
      }
      for (const g of G) for (const e of g.epreuves.filter(x => x.inclusif)) {
        const princ = G.find(x => x !== g && x.epreuves.some(y => y.l.ri === e.l.ri && !y.inclusif));
        if (!princ) continue;
        const a = etageDe(princ.local), b = etageDe(g.local);
        A.push({ k: `b|${k}|${e.l.ri}`, quand: k, genre: 'besoins', bon: !!a && a === b, texte: `${cohorteDe(e.l)} — ${e.l.intitule}`, detail: `${princ.local} → ${g.local}${a && b && a !== b ? ` (étages ${a} et ${b})` : ''}` });
      }
    }
    return A.sort((x, y) => Number(x.bon) - Number(y.bon) || x.quand.localeCompare(y.quand));
  }, [S2]);

  if (!S2.length) return <div className="text-second" style={{ color: 'var(--cp-gris)' }}>Aucun écrit dans ce scénario.</div>;
  const quandEnMots = k => { const [d, m] = k.split('|'); return `${dateC(d)} ${m === 'm' ? 'matin' : 'après-midi'}`; };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <span className="text-second shrink-0" style={{ color: 'var(--cp-gris)' }}>Voir</span>
        <div className="segments shrink-0" role="group" aria-label="Voir">
          {[['tout', 'Tout'], ['section', 'Par section'], ['groupe', 'Par groupe']].map(([k, t]) => <button key={k} type="button" aria-pressed={vue === k} onClick={() => setVue(k)}>{t}</button>)}
        </div>
        {vue === 'section' && <select className="controle shrink-0" value={section || sections[0]} onChange={e => setSection(e.target.value)} aria-label="Section">
          {sections.map(s => <option key={s} value={s}>{s}</option>)}</select>}
        {vue === 'groupe' && <select className="controle min-w-0 max-w-[28rem]" value={groupe || ecrits[0]?.ri} onChange={e => setGroupe(e.target.value)} aria-label="Groupe">
          {ecrits.map(l => <option key={l.ri} value={l.ri}>{cohorteDe(l)}{l.gr ? ` ${l.gr}` : ''} — {l.intitule}</option>)}</select>}
      </div>

      <div className="carte">
        <div className="px-4 py-3 flex items-baseline gap-2 flex-wrap border-b" style={{ borderColor: 'rgb(var(--gris-200))' }}>
          <b className="titre-carte">La frise du jour, local par local</b>
          <span className="text-mention ml-auto" style={{ color: 'var(--cp-gris)' }}>Couleur = la section · chiffre = étudiants · personnages = surveillants (orange : à trouver) · clic = le local</span>
        </div>
        <div className="px-4 pt-3 flex gap-1 flex-wrap">
          {jours.map(d => <button key={d} type="button" className="bouton controle" aria-pressed={d === j} style={d === j ? { background: 'var(--c-principal, #16406A)', color: '#fff' } : undefined} onClick={() => { setJour(d); setOuvert(null); }}>{dateC(d)}</button>)}
        </div>
        <div className="px-4 py-3 overflow-x-auto">
          <div style={{ minWidth: 900 }}>
            <div className="grid text-mention" style={{ gridTemplateColumns: '110px 1fr', color: 'var(--cp-gris)' }}>
              <span />
              <div className="relative h-4">{[8, 10, 12, 14, 16, 18, 20].map(h => <span key={h} className="absolute" style={{ left: `${pct(h * 60)}%` }}>{h} h</span>)}</div>
            </div>
            {locauxJour.map(loc => <div key={loc} className="grid items-center border-t" style={{ gridTemplateColumns: '110px 1fr', height: 40, borderColor: 'rgb(var(--gris-100))' }}>
              <span className="text-second font-semibold truncate" title={loc}>{loc}</span>
              <div className="relative h-8" style={{ background: 'rgb(var(--gris-50))' }}>
                {duJour.filter(g => g.local === loc).map(g => {
                  const gens = gensDe(g, propsDe(g), ecoleDe), on = g.epreuves.some(voit);
                  return <button key={`${g.h1}`} type="button" onClick={() => { setDemi(demiJournee(g.h1)); setOuvert(`${g.local}|${g.h1}`); }}
                    title={`${g.local} · ${heure(g.h1)}–${heure(g.h2)} · ${g.epreuves.map(e => `${cohorteDe(e.l)} ${e.l.intitule} (${e.n ?? '?'})`).join(' + ')} · ${g.faut} surveillant(s)`}
                    className="absolute top-0.5 bottom-0.5 flex items-center gap-1 overflow-hidden text-left px-1"
                    style={{ left: `${pct(g.h1)}%`, width: `${Math.max(1.5, pct(g.h2) - pct(g.h1))}%`, opacity: on ? 1 : 0.2, border: 0, color: '#fff',
                      background: g.epreuves.length > 1 ? `linear-gradient(90deg, ${g.epreuves.map((e, k) => `${couleurCursus(e.l.section)} ${(k / g.epreuves.length) * 100}% ${((k + 1) / g.epreuves.length) * 100}%`).join(', ')})` : couleurCursus(g.epreuves[0].l.section) }}>
                    <b className="text-mention whitespace-nowrap">{cohorteDe(g.epreuves[0].l)}{g.epreuves.length > 1 ? ` +${g.epreuves.length - 1}` : ''}</b>
                    <span className="text-mention">{g.etudiants}</span>
                    <span className="ml-auto inline-flex gap-px">{gens.map((p, k) => <svg key={k} width="7" height="10" viewBox="0 0 9 12" aria-hidden="true"><circle cx="4.5" cy="2.5" r="2.2" style={{ fill: p.c === C_MANQUE ? C_MANQUE : '#fff' }} /><path d="M0.5 12V8.5a4 3.5 0 0 1 8 0V12z" style={{ fill: p.c === C_MANQUE ? C_MANQUE : '#fff' }} /></svg>)}</span>
                  </button>; })}
              </div>
            </div>)}
          </div>
        </div>
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
        <div className="carte px-4 py-3">
          <b className="titre-carte">Le besoin, demi-journée par demi-journée</b>
          <div className="text-mention mb-2" style={{ color: 'var(--cp-gris)' }}>Surveillants nécessaires · <span style={{ color: '#CBD5E1' }}>■</span> aujourd’hui <span style={{ color: C_IIP }}>■</span> scénario</div>
          <Barres max={maxBesoin} colonnes={demis.map(x => ({ cle: x.cle, nom: x.nom, titre: `${quandEnMots(x.cle)} : ${x.avant} → ${x.apres}`, parts: [{ v: x.avant, c: '#CBD5E1' }, { v: x.apres, c: C_IIP }] }))} />
        </div>
        <div className="carte px-4 py-3">
          <b className="titre-carte">Trouvés et à trouver</b>
          <div className="text-mention mb-2" style={{ color: 'var(--cp-gris)' }}>{R ? <><span style={{ color: '#94A3B8' }}>■</span> du fichier <span style={{ color: C_IIP }}>■</span> IIP <span style={{ color: C_HELB }}>■</span> HELB <span style={{ color: C_RENF }}>■</span> renforts <span style={{ color: C_MANQUE }}>■</span> à trouver</> : 'Les propositions de surveillants se calculent…'}</div>
          <Barres empile max={maxTrouve} colonnes={demis.map(x => ({ cle: x.cle, nom: x.nom, titre: `${quandEnMots(x.cle)} : fichier ${x.fichier}, IIP ${x.iip}, HELB ${x.helb}, renforts ${x.renf}, à trouver ${x.manque}`,
            parts: [{ v: x.fichier, c: '#94A3B8' }, { v: x.iip, c: C_IIP }, { v: x.helb, c: C_HELB }, { v: x.renf, c: C_RENF }, { v: x.manque, c: C_MANQUE }] }))} />
        </div>
        <div className="carte px-4 py-3">
          <b className="titre-carte">La charge de chacun</b>
          <div className="text-mention mb-2" style={{ color: 'var(--cp-gris)' }}>Personnes selon leurs surveillances · orange : sous le minimum de 2</div>
          {charge ? <>
            <div className="flex items-end gap-2" style={{ height: 160, borderBottom: '1px solid rgb(var(--gris-300))' }}>
              {charge.n.map((v, k) => <div key={k} className="flex-1 h-full flex flex-col justify-end items-center gap-0.5">
                <span className="text-mention font-semibold">{v}</span>
                <div className="w-full" style={{ height: `${(v / charge.max) * 100}%`, background: k < 2 ? C_MANQUE : C_IIP }} /></div>)}
            </div>
            <div className="flex gap-2 mt-1">{charge.n.map((_, k) => <span key={k} className="flex-1 text-center text-mention" style={{ color: 'var(--cp-gris)' }}>{k === 6 ? '6 +' : k}</span>)}</div>
            <div className="text-mention mt-1" style={{ color: 'var(--cp-gris)' }}>{charge.sous} personne{charge.sous > 1 ? 's' : ''} sous le minimum · {R.restent} surveillance{R.restent > 1 ? 's' : ''} encore à trouver</div>
          </> : <div className="text-second" style={{ color: 'var(--cp-gris)' }}>{simulationId ? 'Calcul…' : 'Les disponibilités ne sont pas lues ici.'}</div>}
        </div>
      </div>

      <div className="carte">
        <div className="px-4 py-3 flex items-center gap-2 flex-wrap border-b" style={{ borderColor: 'rgb(var(--gris-200))' }}>
          <b className="titre-carte">Le créneau : {dateC(j)} {demi === 'm' ? 'matin' : 'après-midi'}, tous les locaux pris</b>
          <div className="segments" role="group" aria-label="Demi-journée">
            {['m', 'a'].map(m => <button key={m} type="button" aria-pressed={demi === m} disabled={!demisDuJour.includes(m)} onClick={() => { setDemi(m); setOuvert(null); }}>{m === 'm' ? 'Matin' : 'Après-midi'}</button>)}
          </div>
          <span className="text-mention ml-auto" style={{ color: 'var(--cp-gris)' }}>Un carré = un banc (couleur de l’écrit, A/B) · T = titulaire · ? = à trouver · clic = agrandir</span>
        </div>
        <div className="p-4 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
          {creneau.map(g => { const k = `${g.local}|${g.h1}`, gens = gensDe(g, propsDe(g), ecoleDe), on = g.epreuves.some(voit);
            return <button key={k} type="button" onClick={() => setOuvert(ouvert === k ? null : k)} className="text-left p-2.5 flex flex-col gap-1.5"
              style={{ border: `1px solid ${ouvert === k ? 'var(--cp-ciel, #0A8FBF)' : 'rgb(var(--gris-200))'}`, background: ouvert === k ? 'var(--cp-pale, #F4F6F9)' : '#fff', opacity: on ? 1 : 0.35 }}>
              <span className="flex justify-between text-second"><b>{g.local}</b><span style={{ color: 'var(--cp-gris)' }}>{heure(g.h1)} · {g.etudiants} étud. · {g.faut} surv.</span></span>
              <PetitPlan D={D2} g={g} gens={gens} />
              <span className="flex flex-wrap gap-x-2 text-mention">{g.epreuves.map((e, n) => <span key={n} className="inline-flex items-center gap-1 min-w-0"><i className="inline-block w-2 h-2 shrink-0" style={{ background: couleurCursus(e.l.section) }} /><span className="truncate">{cohorteDe(e.l)}{e.inclusif ? ' · besoins spécifiques' : ''}</span></span>)}</span>
            </button>; })}
        </div>
        {grand && <div ref={refGrand} className="px-4 pb-4 border-t pt-4 flex flex-wrap gap-6" style={{ borderColor: 'rgb(var(--gris-200))' }}>
          <div className="min-w-0" style={{ flex: '2 1 520px' }}>
            <div className="flex items-baseline gap-2 mb-2"><b className="titre-carte">{grand.local} — {grand.etudiants} étudiants, {grand.faut} surveillants</b>
              <button type="button" className="ml-auto text-second underline" onClick={() => setOuvert(null)}>Fermer</button></div>
            <PetitPlan D={D2} g={grand} gens={gensDe(grand, propsDe(grand), ecoleDe)} grand />
          </div>
          <div className="text-second space-y-2" style={{ flex: '1 1 240px' }}>
            {grand.epreuves.map((e, n) => <div key={n} className="flex gap-2"><i className="inline-block w-3 h-3 mt-1 shrink-0" style={{ background: couleurCursus(e.l.section) }} />
              <span><b>{String.fromCharCode(65 + n)} · {cohorteDe(e.l)}{e.l.gr ? ` ${e.l.gr}` : ''}</b> — {e.l.intitule}<br /><span style={{ color: 'var(--cp-gris)' }}>{e.n ?? '?'} étudiants{e.inclusif ? ' · local à besoins spécifiques' : ''}</span></span></div>)}
            <div className="border-t pt-2 space-y-1" style={{ borderColor: 'rgb(var(--gris-200))' }}>
              {gensDe(grand, propsDe(grand), ecoleDe).map((p, k) => <div key={k} className="flex items-center gap-2"><Personnage c={p.c} taille={14} /><span>{p.titre}</span></div>)}
            </div>
            {grand.coteACote && <div className="text-mention" style={{ color: 'var(--cp-gris)' }}>Côte à côte : un surveillant de plus.</div>}
          </div>
        </div>}
      </div>

      <div className="carte">
        <div className="px-4 py-3 flex items-baseline gap-2 flex-wrap border-b" style={{ borderColor: 'rgb(var(--gris-200))' }}>
          <b className="titre-carte">Ce qui reste à rapprocher</b>
          <span className="text-second" style={{ color: 'var(--cp-gris)' }}>{rapprocher.filter(a => !a.bon).length} à rapprocher sur {rapprocher.length}</span>
          <span className="text-mention ml-auto" style={{ color: 'var(--cp-gris)' }}>Deux groupes d’un même titulaire, et un local à besoins spécifiques avec son écrit : au même étage de préférence</span>
        </div>
        <div className="px-4 py-2">
          {!rapprocher.length && <div className="text-second py-1" style={{ color: 'var(--cp-gris)' }}>Rien à rapprocher dans ce scénario.</div>}
          {rapprocher.slice(0, 40).map(a => <div key={a.k} className="flex items-center gap-2 py-1 text-second border-b last:border-0" style={{ borderColor: 'rgb(var(--gris-100))' }}>
            <i className="inline-block w-2.5 h-2.5 shrink-0" style={{ background: a.bon ? 'var(--c-reussi)' : 'var(--c-refuse)' }} />
            <span className="shrink-0" style={{ color: 'var(--cp-gris)', minWidth: '9rem' }}>{quandEnMots(a.quand)}</span>
            <span className="shrink-0">{a.genre === 'titulaire' ? 'Même titulaire' : 'Besoins spécifiques'}</span>
            <span className="min-w-0 truncate font-semibold">{a.texte}</span>
            <span className="ml-auto shrink-0" style={{ color: a.bon ? 'var(--cp-gris)' : 'var(--c-refuse)' }}>{a.detail}</span>
          </div>)}
          {rapprocher.length > 40 && <div className="text-mention py-1" style={{ color: 'var(--cp-gris)' }}>… et {rapprocher.length - 40} autres.</div>}
        </div>
      </div>

      <div>
        <div className="intertitre">Les vrais plans des étages, avec les écrits du scénario</div>
        <div className="text-mention mb-2" style={{ color: 'var(--cp-gris)' }}>Le plan s’ouvre sur le créneau et le local choisis plus haut ; chaque local se colore des écrits du scénario.</div>
        <PlansCampus D={D2} vue="plans" modeInitial="cours" aller={grand ? { date: grand.date, h1: grand.h1, local: grand.local } : (creneau[0] ? { date: j, h1: creneau[0].h1, local: creneau[0].local } : null)} />
      </div>
    </div>);
}
