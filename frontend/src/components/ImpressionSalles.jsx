// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES SALLES DU CAMPUS DANS ÉDITIONS. Éditions → Organisation → « Les
 * salles du campus » : la simulation, puis les parties à cocher — couverture, journée des locaux, liste des activités, liste par local —,
 * les jours de janvier, les statistiques (Q1, janvier, Q2 projeté) ; l'aperçu, puis le PDF (A4 paysage, rendu par le serveur). Le calcul
 * est celui de l'écran : `proposerSessionJanvier` (retouches comprises), `statsSalles`, `documentSalles`.
 *
 * UN SEUL MENU, EN TROIS ÉTAPES : 1 Pour qui ? (tout le campus, une entité — l'IIP, un département de la HELB —, puis ses sections) · 2 Quelle
 * période ? (Q1, session de janvier, Q2 projeté ; les jours pour janvier) · 3 Quoi ? (couverture, visuel, listes, statistiques). Le
 * filtre vaut pour tout le document ; le visuel aussi : les autres sections ne paraissent pas.
 */
import { useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconSend } from '@tabler/icons-react';
import { PlaceOutils, IconeBarre } from './CentreImpressionCentral.jsx';
import { authHeaders } from '../lib/api.js';
import { proposerSessionJanvier, surveillanceSession, locauxExamen } from '../lib/sessionJanvier.js';
import { documentSalles, documentHeuresSurveillants, documentStatsCharge, documentListeExamens, documentAffichesExamens, documentSurveillance, documentExamensCursus, documentExamensLocaux, documentExamensPersonnes, documentConvocations } from '../lib/sessionJanvierPdf.js';
import { PERIODES } from '../lib/statsSalles.js';
import { ENTITES, sectionsPresentes, garde } from '../lib/entitesSalles.js';

const PARTIES = [
  ['couverture', 'La couverture et les chiffres', 'page de garde : les chiffres de la session, les étudiants à asseoir jour par jour'],
  ['journee', 'La journée des locaux (le visuel)', 'un local par ligne, les activités dans le temps — une page par jour'],
  ['liste', 'La liste des activités', 'heure, section, épreuve, étudiants, locaux — par jour'],
  ['parLocal', 'La liste par local', 'pour chaque local, ce qui s’y passe jour par jour — à afficher sur la porte'],
  ['stats', 'Les statistiques', 'par qui, pour quoi, par section et bloc, et chaque local (occupation, remplissage)'],
];
/* LES EXAMENS ET LES SURVEILLANTS (Charles, 16/12/2026 : « ce doit être dans Éditions ») : les pièces du gestionnaire des examens,
 * une à la fois — chacune a sa mise en page (paysage, ou portrait pour les personnes). Elles suivent l'entité et les jours choisis. */
const PIECES_EXAMENS = [
  ['examens', 'La liste des examens', 'une page par jour, par heure : l’examen, son titulaire (qui surveille d’office), ses locaux et leurs surveillants — un jour ou toute la session', 'paysage'],
  ['jours', 'Les locaux et leurs surveillants', 'une page par jour : chaque local, ses épreuves, ses surveillants', 'paysage'],
  ['affiches', 'L’affiche de chaque examen', 'une page par local et par créneau, selon un modèle de la Configuration (Documents et envois → Plans et affiches d’examen)', null],
  ['cursus', 'Par cursus', 'une page par cursus : ses écrits et leurs locaux', 'paysage'],
  ['locaux', 'Par local, avec les bancs', 'une page par local : ses créneaux et le damier — à afficher sur la porte', 'paysage'],
  ['heures', 'La charge de chacun', 'par personne : surveillance, oraux, correction (4 h par écrit dont on est titulaire), total face au dû (4 h par dixième de charge) ; puis le détail de chacun', 'portrait'],
  ['statsCharge', 'Les statistiques de la charge', 'pour les collègues : étudiants par titulaire, surveillances par personne, qui dépasse son dû, qui est en deçà, qui n’a rien ; puis, personne par personne, ce qu’elle fait et ce qu’elle devrait faire au regard de sa charge', 'portrait'],
  ['fichesCharge', 'Une fiche par personne', 'une page par professeur — ses surveillances, ses oraux, ses écrits à corriger, jour par jour, et son total face au dû ; à lui remettre', 'portrait'],
  ['personnes', 'La liste des surveillances', 'toutes les surveillances, personne par personne', 'portrait'],
  ['convocations', 'Les convocations', 'une convocation par surveillant', 'portrait'],
];
const GROUPES_EXAMENS = [
  ['Le jour de l’examen', ['examens', 'jours', 'cursus']],
  ['Sur les portes', ['affiches', 'locaux']],
  ['Les personnes', ['convocations', 'personnes', 'fichesCharge', 'heures', 'statsCharge']],
];
const JANVIER_SEUL = new Set(['couverture', 'journee', 'liste', 'parLocal']);
const J = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const jourCourt = iso => { const d = new Date(iso + 'T12:00:00Z'); return `${J[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const Num = ({ n }) => <span className="w-[22px] h-[22px] mr-1 rounded-full inline-grid place-items-center text-xs font-bold text-white align-middle" style={{ background: 'var(--c-principal, #16406A)' }}>{n}</span>;
const ZONE = { background: 'rgba(var(--c-principal-rgb, 22 64 106) / 0.04)' };

export default function ImpressionSalles({ simulationInitiale = null, familleInitiale = 'salles', initial = null }) {
  const { place: placeOutils } = useContext(PlaceOutils) || {};   // la sortie dans la barre bleue d’Éditions
  const [liste, setListe] = useState(null);
  const [id, setId] = useState(simulationInitiale);
  const [D, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [parties, setParties] = useState({ couverture: true, journee: true, liste: true, parLocal: false, stats: false });
  const [jours, setJours] = useState(null);           // null = tous
  const [periode, setPeriode] = useState('janvier');
  const [entite, setEntite] = useState('tout');       // « tout » = tout le campus
  const [codes, setCodes] = useState(null);           // les sections retenues de l'entité (null = toutes)
  const [enCours, setEnCours] = useState(false);
  const [famille, setFamille] = useState(familleInitiale);   // 'salles' | 'examens'
  const [pieceEx, setPieceEx] = useState(initial?.piece || 'examens');
  const [locauxEx, setLocauxEx] = useState(initial?.locaux || null);   // null = tous les locaux
  const [modeleId, setModeleId] = useState(null);
  const [charges, setCharges] = useState(null);             // la charge ETP des enseignants de l'année (prorata des surveillances)           // null = le modèle par défaut de la Configuration

  useEffect(() => {
    fetch('/api/simulateur-salles', { headers: authHeaders() }).then(r => r.json()).then(l => {
      const t = Array.isArray(l) ? l : []; setListe(t); if (id == null && t[0]) setId(t[0].id);
    }).catch(() => setListe([]));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (id == null) return; setD(null); setErreur(null); setJours(id === simulationInitiale ? (initial?.jours || null) : null); setEntite('tout'); setCodes(null);
    fetch(`/api/simulateur-salles/${id}`, { headers: authHeaders() }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); setD(j.donnees); })
      .catch(x => setErreur(x.message));
  }, [id]);

  const P = useMemo(() => (D?.examens ? proposerSessionJanvier(D) : null), [D]);
  const presentes = useMemo(() => (D ? sectionsPresentes(D) : []), [D]);
  const entites = ENTITES.filter(([k]) => presentes.some(x => x.entite === k));
  const deLEntite = presentes.filter(x => x.entite === entite);
  const retenues = entite === 'tout' ? null : (codes || deLEntite.map(x => x.code));
  const g = useMemo(() => garde(retenues), [retenues?.join('|')]);   // eslint-disable-line react-hooks/exhaustive-deps
  const portee = entite === 'tout' ? '' : (() => {
    const e = ENTITES.find(([k]) => k === entite)?.[1] || '';
    return !codes || codes.length === deLEntite.length ? e : deLEntite.filter(x => codes.includes(x.code)).map(x => x.nom).join(', ');
  })();
  const tousJours = useMemo(() => (!P ? [] : P.jours.filter(j => D.examens.lignes.some(l => l.date === j && l.nature !== 'aucune' && g.ligne(l)))), [P, D, g]);
  const dispo = k => k === 'q1' || (k === 'janvier' ? !!P : !!D?.stages);
  useEffect(() => { if (D && !dispo(periode)) setPeriode('q1'); }, [D]);   // eslint-disable-line react-hooks/exhaustive-deps
  const janvier = periode === 'janvier' && !!P;
  const coche = k => !!parties[k] && (k === 'stats' || janvier);
  const rien = !PARTIES.some(([k]) => coche(k)) || (retenues && !retenues.length);
  const nomSim = liste?.find(s => s.id === id)?.nom || '';
  const doc = useMemo(() => (!D || rien ? null : documentSalles(D, janvier ? P : null, {
    nom: nomSim, garde: g, portee, jours: janvier ? jours : null,
    parties: { ...(janvier ? { couverture: parties.couverture, journee: parties.journee, liste: parties.liste, parLocal: parties.parLocal } : {}), stats: parties.stats ? [periode] : [] },
  })), [D, P, parties, jours, rien, nomSim, g, portee, periode, janvier]);   // eslint-disable-line react-hooks/exhaustive-deps

  const S = useMemo(() => (P ? surveillanceSession(D, P) : []), [D, P]);
  const places = useMemo(() => new Map((D?.examens ? locauxExamen(D) : []).map(l => [l.nom, l])), [D]);
  // Les créneaux retenus : les jours cochés, et les épreuves de l'entité (un local partagé garde ses deux cursus).
  const Sr = useMemo(() => S.filter(x => (!jours || jours.includes(x.date)) && x.epreuves.some(e => g.ligne(e.l))), [S, jours, g]);
  const locsEx = useMemo(() => [...new Set(Sr.map(x => x.local))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })), [Sr]);
  const examens = janvier && famille === 'examens';
  const modeles = D?.examens?.modeles?.modeles || [];
  const docEx = useMemo(() => {
    if (!examens || !Sr.length) return null;
    const M = modeles.find(m => m.id === modeleId) || modeles.find(m => m.id === D.examens?.modeles?.defaut) || modeles[0];
    const plafond = Number(localStorage.getItem('lucie.examens.plafond')) || 3;
    if (pieceEx === 'heures') return { html: documentHeuresSurveillants(D, P, Sr, { enseignants: charges || [], plafond }), orientation: 'portrait', nom: 'Charge_examens' };
    if (pieceEx === 'statsCharge') return { html: documentStatsCharge(D, P, Sr, { enseignants: charges || [], plafond }), orientation: 'portrait', nom: 'Charge_examens_statistiques' };
    if (pieceEx === 'fichesCharge') return { html: documentHeuresSurveillants(D, P, Sr, { enseignants: charges || [], plafond, fiches: true }), orientation: 'portrait', nom: 'Charge_examens_fiches' };
    if (pieceEx === 'affiches') return { html: documentAffichesExamens(D, P, Sr, places, { modele: M, locaux: locauxEx }), orientation: M?.orientation || 'portrait', nom: `Examens_${(M?.nom || 'affiches').replace(/\s+/g, '_')}` };
    const or = PIECES_EXAMENS.find(([k]) => k === pieceEx)?.[3] || 'paysage';
    const html = pieceEx === 'examens' ? documentListeExamens(D, P, Sr, places, { jours: [...new Set(Sr.map(x => x.date))] })
      : pieceEx === 'jours' ? documentSurveillance(D, P, Sr, places, { jours: [...new Set(Sr.map(x => x.date))] })
      : pieceEx === 'cursus' ? documentExamensCursus(D, P, Sr, places)
        : pieceEx === 'locaux' ? documentExamensLocaux(D, P, Sr, places, { locaux: locauxEx })
          : pieceEx === 'personnes' ? documentExamensPersonnes(D, P, Sr) : documentConvocations(D, P, Sr);
    return { html, orientation: or, nom: { examens: 'Liste_des_examens', jours: 'Examens_et_surveillances', cursus: 'Examens_par_cursus', locaux: 'Examens_par_local', personnes: 'Surveillances_par_personne', convocations: 'Convocations_surveillance' }[pieceEx] };
  }, [examens, Sr, pieceEx, locauxEx, D, P, places, modeleId, charges]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sortie = examens ? docEx : doc;
  useEffect(() => {
    if (!examens || !['heures', 'fichesCharge', 'statsCharge'].includes(pieceEx) || id == null || charges) return;
    fetch(`/api/simulateur-salles/${id}/examens/charges`, { headers: authHeaders() }).then(r => r.json()).then(j => setCharges(j.enseignants || [])).catch(() => setCharges([]));
  }, [examens, pieceEx, id, charges]);
  useEffect(() => { setCharges(null); }, [id]);
  const LOCAUX = (
                <div className="mt-1 flex flex-wrap gap-1 items-center">
                  <button type="button" className="text-mention text-iip-blue underline mr-1" onClick={() => setLocauxEx(null)}>tous</button>
                  {locsEx.map(l => { const on = !locauxEx || locauxEx.includes(l); return (
                    <button key={l} type="button" onClick={() => { const cur = locauxEx || locsEx; const n = on ? cur.filter(x => x !== l) : [...cur, l]; setLocauxEx(n.length === locsEx.length ? null : n); }}
                      className={`px-2 py-1 text-mention rounded-champ border ${on ? 'bg-iip-blue text-white border-iip-blue' : 'bg-white text-slate-500 border-slate-200'}`}>{l}</button>); })}
                </div>);

  const pdf = async () => {
    setErreur(null); setEnCours(true);
    try {
      const r = await fetch('/api/impression/pdf', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(examens ? { html: docEx.html, nom: docEx.nom, pied: false, page_css: true, orientation: docEx.orientation }
          : { html: doc.html, couverture_html: doc.couverture, nom: 'Salles_du_campus', pied: false, page_css: true, orientation: 'paysage' }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `${examens ? docEx.nom : 'Salles_du_campus'}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (x) { setErreur(x.message); } finally { setEnCours(false); }
  };

  const basculeJour = j => {
    const cur = jours || tousJours;
    const n = cur.includes(j) ? cur.filter(x => x !== j) : [...cur, j].sort();
    setJours(n.length === tousJours.length ? null : n);
  };
  const Case = ({ coche, onChange, titre, sous, desactive }) => (
    <label className={`flex items-start gap-2 py-1 text-sm ${desactive ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" className="mt-1 flex-none" checked={coche} disabled={desactive} onChange={onChange} />
      <span className="min-w-0">{titre}{sous && <span className="block text-mention text-slate-500">{sous}</span>}</span>
    </label>);

  return (
    <div className="space-y-3">
      <div className="rounded-carte p-3 space-y-2" style={ZONE}>
        <div className="intertitre mt-0">La simulation</div>
        {!liste ? <p className="text-second text-slate-400 m-0">Chargement…</p>
          : !liste.length ? <p className="text-second text-slate-500 m-0">Aucune simulation : déposez l’export Hyperplanning dans Organisation → Le temps de l’école → Les salles du campus.</p>
            : <select className="controle" value={id ?? ''} onChange={e => setId(Number(e.target.value))}>
              {liste.map(s => <option key={s.id} value={s.id}>{s.nom}{s.annee_scolaire ? ` · ${s.annee_scolaire}` : ''}</option>)}</select>}
        {erreur && <p className="text-second m-0" style={{ color: 'var(--c-refuse)' }}>{erreur}</p>}
      </div>
      {D && (<>
        <div className="rounded-carte p-3 space-y-2" style={ZONE}>
          <div className="intertitre mt-0"><Num n={1} /> Pour qui ?</div>
          <div className="segments flex-wrap">
            <button type="button" className={entite === 'tout' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => { setEntite('tout'); setCodes(null); setJours(null); }}>Tout le campus</button>
            {entites.map(([k, n]) => (
              <button key={k} type="button" className={entite === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => { setEntite(k); setCodes(null); setJours(null); }}>{n}</button>))}
          </div>
          {entite !== 'tout' && (
            <div className="flex flex-wrap gap-1 items-center">
              {deLEntite.map(x => { const on = !codes || codes.includes(x.code); return (
                <button key={x.code} type="button" title={x.code}
                  onClick={() => { const cur = codes || deLEntite.map(y => y.code); const n = on ? cur.filter(c => c !== x.code) : [...cur, x.code]; setCodes(n.length === deLEntite.length ? null : n); setJours(null); }}
                  className={`px-2 py-1 text-mention rounded-champ border ${on ? 'bg-iip-blue text-white border-iip-blue' : 'bg-white text-slate-500 border-slate-200'}`}>{x.nom}</button>); })}
              <span className="text-mention text-slate-500 ml-1">{codes ? `${codes.length} sur ${deLEntite.length}` : 'toutes les sections, cochées d’office'}</span>
            </div>)}
        </div>

        <div className="rounded-carte p-3 space-y-2" style={ZONE}>
          <div className="intertitre mt-0"><Num n={2} /> Quelle période ?</div>
          <div className="segments">
            {PERIODES.map(([k, n]) => (
              <button key={k} type="button" disabled={!dispo(k)} title={dispo(k) ? '' : (k === 'janvier' ? 'aucun horaire des examens déposé' : 'aucun calendrier des stages déposé')}
                className={periode === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => setPeriode(k)}>{n}</button>))}
          </div>
          {janvier && (<>
            <div className="text-second font-semibold mt-1">Les jours
              <button type="button" className="ml-2 text-iip-blue underline font-normal" onClick={() => setJours(null)}>tous</button>
              <button type="button" className="ml-2 text-iip-blue underline font-normal" onClick={() => setJours([])}>aucun</button></div>
            <div className="flex flex-wrap gap-1">
              {tousJours.map(j => { const on = !jours || jours.includes(j); return (
                <button key={j} type="button" onClick={() => basculeJour(j)}
                  className={`px-2 py-1 text-mention rounded-champ border ${on ? 'bg-iip-blue text-white border-iip-blue' : 'bg-white text-slate-500 border-slate-200'}`}>{jourCourt(j)}</button>); })}
              {!tousJours.length && <span className="text-mention text-slate-500">aucune activité de ces sections en janvier</span>}
            </div>
            <p className="text-mention text-slate-500 m-0">{D.examens.statut === 'valide' ? 'Répartition validée : la pièce le dit.' : 'Proposition de Lucie, retouches comprises : rien n’est encore validé.'}</p>
          </>)}
        </div>

        <div className="rounded-carte p-3" style={ZONE}>
          <div className="intertitre mt-0"><Num n={3} /> Quoi ?</div>
          {janvier && (
            <div className="segments mb-2">
              <button type="button" className={famille === 'salles' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => setFamille('salles')}>Les salles</button>
              <button type="button" className={famille === 'examens' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => setFamille('examens')}>Les examens et les surveillants</button>
            </div>)}
          {examens ? (
            <div className="space-y-3">
              {/* TROIS GROUPES COURTS (Charles, 17/12 : « ce menu est trop long ») : le titre seul, la description sous la pièce choisie. */}
              <div className="grid gap-3 md:grid-cols-3">
                {GROUPES_EXAMENS.map(([g, cles]) => (
                  <div key={g} className="bg-white border rounded-champ p-2" style={{ borderColor: 'var(--cp-filet, #DCE2EA)' }}>
                    <div className="text-mention font-semibold uppercase tracking-wide text-slate-500 px-1 pb-1">{g}</div>
                    {cles.map(k => { const [, t] = PIECES_EXAMENS.find(x => x[0] === k); return (
                      <label key={k} className={`flex items-center gap-2 px-1 py-1 text-sm cursor-pointer rounded ${pieceEx === k ? 'font-semibold' : ''}`}>
                        <input type="radio" name="piece-examens" className="flex-none" checked={pieceEx === k} onChange={() => setPieceEx(k)} />
                        <span className="min-w-0">{t}</span></label>); })}
                  </div>))}
              </div>
              {(() => { const x = PIECES_EXAMENS.find(([k]) => k === pieceEx); return x && (
                <div className="text-second">
                  <span className="text-slate-600">{x[2]}.</span> <span className="text-slate-500">Elle suit la section et les jours choisis plus haut.</span>
                  {pieceEx === 'affiches' && modeles.length > 0 && (
                    <select className="controle mt-1 block" aria-label="Modèle" value={modeleId || D.examens?.modeles?.defaut || modeles[0].id} onChange={e => setModeleId(e.target.value)}>
                      {modeles.map(m => <option key={m.id} value={m.id}>{m.nom}{m.id === D.examens?.modeles?.defaut ? ' (par défaut)' : ''}</option>)}
                    </select>)}
                  {(pieceEx === 'locaux' || pieceEx === 'affiches') && LOCAUX}
                </div>); })()}
            </div>
          ) : (
          <div className="grid gap-x-6 sm:grid-cols-2">
            {PARTIES.map(([k, t, sous]) => { const off = JANVIER_SEUL.has(k) && !janvier; return (
              <Case key={k} titre={t} sous={off ? 'pour la session de janvier' : sous} desactive={off} coche={coche(k)} onChange={() => setParties({ ...parties, [k]: !parties[k] })} />); })}
          </div>)}
        </div>
      </>)}
      {D && (
        <div className="rounded-carte p-3 space-y-2" style={ZONE}>
          <div className="flex items-center gap-2 flex-nowrap">
            <div className="intertitre m-0 flex-1">Aperçu</div>
            {placeOutils ? createPortal(<IconeBarre Icone={IconSend} titre={enCours ? 'Composition du PDF…' : 'Produire le PDF'} onClick={pdf} disabled={!sortie || enCours} />, placeOutils)
              : <button type="button" className="bouton bouton-sortir" disabled={!sortie || enCours} onClick={pdf}>{enCours ? 'Composition du PDF…' : 'Produire le PDF'}</button>}
            {placeOutils && enCours && <span className="text-second text-slate-500">Composition du PDF…</span>}
          </div>
          {!sortie ? <p className="text-second text-slate-500 m-0">{retenues && !retenues.length ? 'Choisissez au moins une section.' : examens ? 'Aucun examen pour ces sections et ces jours.' : 'Cochez au moins une pièce.'}</p> : (
            <div className="bg-white rounded-carte overflow-hidden" style={{ height: '70vh' }}>
              {!examens && doc.couverture && <p className="text-mention text-slate-500 px-3 pt-2 m-0">La couverture s’ajoute en tête du PDF.</p>}
              <iframe title="Aperçu des salles du campus" srcDoc={sortie.html} style={{ width: '100%', height: '100%', border: 0 }} />
            </div>)}
        </div>)}
    </div>);
}
