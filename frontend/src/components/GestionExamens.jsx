// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE GESTIONNAIRE DES EXAMENS (Charles, 15/12/2026 : « qui a examen où, dans quel local ; le plan du local, un carré est un banc ;
 * placer des étudiants ; jouer sur deux cursus ; en cliquant sur le local, qui y est, à quelle heure, combien de surveillants ; un calcul
 * approximatif des surveillants nécessaires, des projections, les manques — un vrai simulateur puis outil de gestion »).
 * Quatre lectures (par jour, par cursus, par local, par personne) de la même chose : `surveillanceSession` (lib/sessionJanvier.js).
 * Un local se choisit, sa fiche s'ouvre : ses épreuves (le nombre d'étudiants se change : c'est une retouche de la session), le plan
 * de ses bancs (encodé une fois par local, sinon approché), ses surveillants (ajouter, retirer). Une session validée se lit seulement.
 */
import { useMemo, useState } from 'react';
import { proposerSessionJanvier, surveillanceSession, planDesBancs, placerDansLesBancs, dispositionsPour, DISPOSITIONS_AUDITOIRE, locauxExamen, cleActivite, surveillantsNecessaires, regleSurveillance, regleEnMots, DISPOSITIONS, DISPOSITION_AUTO, nomDisposition } from '../lib/sessionJanvier.js';
import { couleurCursus } from '../lib/teinteCours.js';
import { documentSurveillance, documentExamensCursus, documentExamensLocaux, documentExamensPersonnes, documentConvocations } from '../lib/sessionJanvierPdf.js';
import { authHeaders } from '../lib/api.js';
import { TuileEtat, EnteteCarte, Encadre, Tableau, TableauEntete, Th, Td, Tr, OuvrirEditions } from './ui.jsx';

const fmt = n => Number(n || 0).toLocaleString('fr-BE');
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const JOUR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const dateC = iso => { const d = new Date(iso + 'T12:00:00Z'); return `${JOUR[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const cle = x => `${x.date}|${x.local}|${x.h1}`;
const cursusDe = e => `${e.l.section || ''}${e.l.annee ? ` ${e.l.annee}` : ''}`.trim();
const capacite = (x, places) => { const p = places.get(x.local); if (!p) return null; return x.epreuves.length > 1 ? (p.p2 || p.p1) * x.epreuves.length : p.p1; };

export default function GestionExamens({ donnees: D0, simulationId }) {
  const [etat, setEtat] = useState({});   // ce que le serveur a rendu depuis : retouches, surveillances, bancs
  const [vue, setVue] = useState('jour');
  const [jour, setJour] = useState(null);
  const [choisi, setChoisi] = useState(null);
  const [cursusOuvert, setCursusOuvert] = useState(null);
  const [localVu, setLocalVu] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [impression, setImpression] = useState(false);
  const [menuImpr, setMenuImpr] = useState(null);   // la position du bouton quand le menu est ouvert
  const D = useMemo(() => (!D0?.examens ? D0 : { ...D0, examens: { ...D0.examens, ...etat } }), [D0, etat]);
  const P = useMemo(() => (D?.examens ? proposerSessionJanvier(D) : null), [D]);
  const S = useMemo(() => (P ? surveillanceSession(D, P) : []), [D, P]);
  const places = useMemo(() => new Map((D?.examens ? locauxExamen(D) : []).map(l => [l.nom, l])), [D]);
  if (!D?.examens || !P) return <Encadre etat="neutre">Aucun horaire des examens n’a été déposé sur cette période.</Encadre>;

  const valide = D.examens.statut === 'valide';
  const peut = !!simulationId && !valide;
  const api = async (url, methode, corps) => {
    setErreur(null);
    const r = await fetch(`/api/simulateur-salles/${url}`, { method: methode, headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    return j;
  };
  const essayer = f => async (...a) => { try { await f(...a); } catch (x) { setErreur(x.message); } };
  const poser = essayer(async corps => { const s = await api(`${simulationId}/examens/surveillants`, 'POST', corps); setEtat(e => ({ ...e, surveillances: s })); });
  const defaire = essayer(async id => { const s = await api(`${simulationId}/examens/surveillants/${id}`, 'DELETE'); setEtat(e => ({ ...e, surveillances: s })); });
  const bancs = essayer(async corps => { const b = await api('campus/examens-bancs', 'PUT', corps); setEtat(e => ({ ...e, bancs: b })); });
  const damier = essayer(async corps => { const b = await api('campus/examens-damier', 'PUT', corps); setEtat(e => ({ ...e, bancs: b })); });
  const regle = essayer(async corps => { const b = await api('campus/examens-surveillance', 'PUT', corps); setEtat(e => ({ ...e, bancs: b })); });
  const damierSession = D.examens?.bancs?.['*']?.disposition || 'auto';
  const retoucher = essayer(async (l, locaux) => { const r = await api(`${simulationId}/examens/retouche`, 'PUT', { cle: cleActivite(l), locaux }); setEtat(e => ({ ...e, retouches: r.retouches })); });

  const j = jour && P.jours.includes(jour) ? jour : P.jours[0];
  /* IMPRIMER : chaque lecture a sa pièce — par jour (le jour ou la session), par cursus, par local (avec le plan des bancs),
   * par personne (la liste, ou une convocation par surveillant). */
  const imprimer = async quoi => {
    setErreur(null); setImpression(true); setMenuImpr(null);
    const locs = [...new Set(S.map(x => x.local))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    const localCourant = localVu && locs.includes(localVu) ? localVu : locs[0];
    const PIECES = {
      jour: () => [documentSurveillance(D, P, S, places, { jours: [j] }), `Examens_et_surveillances_${j}`, 'paysage'],
      session: () => [documentSurveillance(D, P, S, places, {}), 'Examens_et_surveillances', 'paysage'],
      cursus: () => [documentExamensCursus(D, P, S, places), 'Examens_par_cursus', 'paysage'],
      local: () => [documentExamensLocaux(D, P, S, places, { locaux: [localCourant] }), `Examens_local_${localCourant}`, 'paysage'],
      locaux: () => [documentExamensLocaux(D, P, S, places), 'Examens_par_local', 'paysage'],
      personnes: () => [documentExamensPersonnes(D, P, S), 'Surveillances_par_personne', 'portrait'],
      convocations: () => [documentConvocations(D, P, S), 'Convocations_surveillance', 'portrait'],
    };
    try {
      const [html, nom, orientation] = PIECES[quoi]();
      const r = await fetch('/api/impression/pdf', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ html, nom, pied: false, page_css: true, orientation }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `${nom.replace(/[^\w.-]+/g, '_')}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (x) { setErreur(x.message); } finally { setImpression(false); }
  };
  const portee = vue === 'jour' ? S.filter(x => x.date === j) : S;
  const somme = (L, f) => L.reduce((t, x) => t + (f(x) || 0), 0);
  const chiffres = L => ({ faut: somme(L, x => x.faut), noms: somme(L, x => Math.min(x.personnes.length, x.faut)), manque: somme(L, x => x.manque),
    libres: somme(L, x => { const c = capacite(x, places); return c == null ? 0 : Math.max(0, c - x.etudiants); }) });
  const C = chiffres(portee), T = chiffres(S);
  const fiche = S.find(x => cle(x) === choisi);
  // Les noms connus, pour ajouter quelqu'un : toutes les personnes de la session (fichier et ajouts).
  const noms = [...new Set(S.flatMap(x => x.personnes.map(p => p.nom)))].sort((a, b) => a.localeCompare(b, 'fr'));

  const ligneLocal = x => (
    <Tr key={cle(x)} onClick={() => setChoisi(cle(x))} className="cursor-pointer" style={cle(x) === choisi ? { background: 'var(--cp-pale)' } : undefined}>
      {vue !== 'jour' && <Td className="whitespace-nowrap">{dateC(x.date)}</Td>}
      <Td className="whitespace-nowrap tabular-nums">{heure(x.h1)}–{heure(x.h2)}</Td>
      <Td className="whitespace-nowrap font-semibold">{x.local}</Td>
      <Td>{x.epreuves.map((e, k) => <span key={k} className="inline-flex items-center gap-1 mr-2"><i className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: couleurCursus(e.l.section) }} />{cursusDe(e)}{e.n ? ` · ${e.n}` : ''}</span>)}</Td>
      <Td align="droite" className="tabular-nums">{x.etudiants || '—'}</Td>
      <Td align="droite" className="tabular-nums whitespace-nowrap">{Math.min(x.personnes.length, x.faut)} / {x.faut}{x.manque ? <b style={{ color: 'var(--c-refuse)' }}> · −{x.manque}</b> : null}</Td>
    </Tr>);
  const tableauLocaux = (L, avecDate = false) => (
    <Tableau className="!border-0 !rounded-none" dense>
      <TableauEntete>{avecDate && <Th>Jour</Th>}<Th>Heure</Th><Th>Local</Th><Th>Épreuves</Th><Th align="droite">Étudiants</Th><Th align="droite">Surveillants</Th></TableauEntete>
      <tbody>{L.map(ligneLocal)}</tbody>
    </Tableau>);

  return (
    <div className="campus space-y-3">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        {/* Dans Lucie, les pièces sortent d'Éditions (Charles, 16/12/2026) ; le lien de l'ASBL, qui n'a pas Éditions, garde son menu. */}
        {simulationId && <span className="inline-flex items-center gap-1 text-second shrink-0">
          <OuvrirEditions titre="Imprimer ou envoyer les pièces des examens (Éditions)" ongletInitial="organisation" perimetre={{ salles: { simulation: simulationId, famille: 'examens', piece: 'examens', jours: vue === 'jour' ? [j] : undefined } }} /> Imprimer</span>}
        <div className="segments" role="group" aria-label="Lecture">
          {[['jour', 'Par jour'], ['cursus', 'Par cursus'], ['local', 'Par local'], ['personne', 'Par personne']].map(([v, t]) => <button key={v} type="button" aria-pressed={vue === v} onClick={() => setVue(v)}>{t}</button>)}
        </div>
        {vue === 'jour' && <select className="controle" aria-label="Jour" value={j} onChange={e => { setJour(e.target.value); setChoisi(null); }}>
          {P.jours.map(d => { const c = chiffres(S.filter(x => x.date === d)); return <option key={d} value={d}>{dateC(d)}{c.manque ? ` — ${c.manque} à trouver` : ''}</option>; })}
        </select>}
        <label className="flex items-center gap-1.5 shrink-0 text-second" title="Le damier vaut pour tous les locaux qui n’ont pas le leur">
          <span>Damier</span>
          <select className="controle" value={damierSession} disabled={!peut} onChange={e => damier({ nom: '*', disposition: e.target.value === 'auto' ? null : e.target.value })} aria-label="Damier de la session">
            <option value={DISPOSITION_AUTO.cle}>{DISPOSITION_AUTO.nom}</option>
            <optgroup label="Salles de classe">{DISPOSITIONS.map(d => <option key={d.cle} value={d.cle}>{d.nom}</option>)}</optgroup>
            <optgroup label="Auditoires (rangs libres)">{DISPOSITIONS_AUDITOIRE.map(d => <option key={d.cle} value={d.cle}>{d.nom}</option>)}</optgroup>
          </select>
        </label>
        <span className="shrink-0"><RegleSurveillants D={D} local="*" peut={peut} onRegle={regle} compacte /></span>
        {!simulationId && <span className="ml-auto flex gap-2 shrink-0">
          <span className="relative">
            <button type="button" className="bouton controle" data-menu-bouton disabled={impression} aria-expanded={!!menuImpr} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenuImpr(m => (m ? null : { haut: r.bottom + 4, droite: window.innerWidth - r.right })); }}>{impression ? 'Composition…' : 'Imprimer ▾'}</button>
            {menuImpr && <>
              {/* Posé en « fixed » : la barre défile en largeur (overflow), elle couperait un menu en « absolute ». Un clic à côté le ferme. */}
              <div className="fixed inset-0 z-30" onClick={() => setMenuImpr(null)} />
              <div data-menu className="fixed z-40 bg-white border rounded-champ shadow-flottant py-1 w-80 max-h-[70vh] overflow-y-auto" style={{ borderColor: 'var(--cp-filet)', top: menuImpr.haut, right: menuImpr.droite }}>
              {[['jour', `Le jour — ${dateC(j)}`, 'les locaux, les épreuves et les surveillants'], ['session', 'Toute la session, jour par jour', 'une page par jour'],
                ['cursus', 'Par cursus', 'une page par cursus : ses écrits et leurs locaux'],
                ['local', `Ce local — ${localVu || [...new Set(S.map(x => x.local))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))[0] || ''}`, 'ses créneaux et le plan des bancs'],
                ['locaux', 'Tous les locaux', 'une page par local, avec le plan des bancs'],
                ['personnes', 'Par personne : la liste', 'toutes les surveillances, personne par personne'],
                ['convocations', 'Par personne : les convocations', 'une convocation par surveillant']].map(([v, t, sous]) =>
                <button key={v} type="button" onClick={() => imprimer(v)} className="block w-full text-left px-3 py-1.5 hover:bg-slate-50">
                  <span className="block font-semibold">{t}</span><span className="block text-mention" style={{ color: 'var(--cp-gris)' }}>{sous}</span>
                </button>)}
              </div>
            </>}
          </span>
        </span>}
        {valide && <span className="text-second shrink-0" style={{ color: 'var(--cp-gris)' }}>Session validée : lecture seule.</span>}
      </div>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <TuileEtat etat="fort" valeur={fmt(C.faut)} libelle="surveillants nécessaires" precision={vue === 'jour' ? `${dateC(j)} · session : ${fmt(T.faut)}` : `règle de la session : ${regleEnMots(regleSurveillance(D, null))}`} />
        <TuileEtat etat="reussi" valeur={fmt(C.noms)} libelle="nommés" precision={vue === 'jour' ? `session : ${fmt(T.noms)}` : 'titulaires, colonnes SURVEILLANCE, ajouts'} />
        <TuileEtat etat={C.manque ? 'corriger' : 'reussi'} valeur={fmt(C.manque)} libelle="à trouver" precision={vue === 'jour' ? `session : ${fmt(T.manque)}` : `${fmt(S.filter(x => x.manque).length)} locaux incomplets`} />
        <TuileEtat etat="neutre" valeur={fmt(C.libres)} libelle="places libres dans les locaux pris" precision="selon la grille des places" />
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: fiche ? 'minmax(0, 1fr) minmax(0, 24rem)' : 'minmax(0, 1fr)' }}>
        <div className="carte min-w-0">
          {vue === 'jour' && <>
            <EnteteCarte titre={`Les locaux d’écrit — ${dateC(j)}`} sous="Un clic sur un local ouvre sa fiche : épreuves, plan des bancs, surveillants." />
            {tableauLocaux(portee)}
          </>}
          {vue === 'cursus' && <>
            <EnteteCarte titre="Par cursus" sous="Chaque cursus se déplie : ses écrits, jour par jour, et les locaux qu’ils occupent." />
            {[...new Set(S.flatMap(x => x.epreuves.map(e => e.l.section || '—')))].sort((a, b) => a.localeCompare(b, 'fr')).map(c => {
              const L = S.filter(x => x.epreuves.some(e => (e.l.section || '—') === c)), k = chiffres(L), ouvert = cursusOuvert === c;
              return <div key={c} className="border-t" style={{ borderColor: 'var(--cp-filet)' }}>
                <button type="button" onClick={() => setCursusOuvert(ouvert ? null : c)} className="w-full flex items-center gap-2 px-4 py-2 text-left">
                  <i className="inline-block w-3 h-3 rounded-sm" style={{ background: couleurCursus(c) }} /><b>{c}</b>
                  <span className="text-second" style={{ color: 'var(--cp-gris)' }}>{new Set(L.flatMap(x => x.epreuves.filter(e => (e.l.section || '—') === c).map(e => e.l.ri))).size} écrits · {L.length} locaux · {k.faut} surveillants</span>
                  {k.manque ? <b className="ml-auto" style={{ color: 'var(--c-refuse)' }}>{k.manque} à trouver</b> : <span className="ml-auto" style={{ color: 'var(--c-reussi)' }}>complet</span>}
                  <span aria-hidden="true">{ouvert ? '▾' : '▸'}</span>
                </button>
                {ouvert && tableauLocaux(L, true)}
              </div>;
            })}
          </>}
          {vue === 'local' && (() => {
            const locs = [...new Set(S.map(x => x.local))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
            const l = localVu && locs.includes(localVu) ? localVu : locs[0];
            const L = S.filter(x => x.local === l);
            return <>
              <EnteteCarte titre="Par local" sous={`${L.length} créneaux d’écrit dans la session`}>
                <select className="controle" aria-label="Local" value={l || ''} onChange={e => { setLocalVu(e.target.value); setChoisi(null); }}>
                  {locs.map(x => <option key={x} value={x}>{x} — {S.filter(y => y.local === x).length} créneaux</option>)}
                </select>
              </EnteteCarte>
              {tableauLocaux(L, true)}
            </>;
          })()}
          {vue === 'personne' && (() => {
            const par = new Map();
            for (const x of S) for (const p of x.personnes) (par.get(p.nom) || par.set(p.nom, []).get(p.nom)).push({ x, p });
            const liste = [...par.entries()].map(([nom, L]) => {
              L.sort((a, b) => a.x.date.localeCompare(b.x.date) || a.x.h1 - b.x.h1);
              const conflits = L.filter((a, i) => L.some((b, k) => k !== i && b.x.date === a.x.date && b.x.local !== a.x.local && a.x.h1 < b.x.h2 && b.x.h1 < a.x.h2)).length;
              return { nom, L, conflits };
            }).sort((a, b) => b.L.length - a.L.length || a.nom.localeCompare(b.nom, 'fr'));
            return <>
              <EnteteCarte titre="Par personne" sous={`${liste.length} personnes · ${liste.filter(x => x.conflits).length} dans deux locaux à la même heure`} />
              <Tableau className="!border-0 !rounded-none" dense>
                <TableauEntete><Th>Personne</Th><Th align="droite">Créneaux</Th><Th>Où et quand</Th></TableauEntete>
                <tbody>{liste.map(({ nom, L, conflits }) => <Tr key={nom}>
                  <Td className="whitespace-nowrap font-semibold">{nom}{conflits ? <span className="block text-mention" style={{ color: 'var(--c-refuse)' }}>deux locaux à la même heure</span> : null}</Td>
                  <Td align="droite" className="tabular-nums">{L.length}</Td>
                  <Td className="text-second">{L.map(({ x, p }, k) => <button key={k} type="button" onClick={() => setChoisi(cle(x))} className="mr-2 underline decoration-dotted">{dateC(x.date)} {heure(x.h1)} · {x.local}{p.titulaire ? ' (tit.)' : ''}</button>)}</Td>
                </Tr>)}</tbody>
              </Tableau>
            </>;
          })()}
        </div>

        {fiche && <FicheLocal x={fiche} D={D} P={P} places={places} peut={peut} noms={noms} simulationId={simulationId} onFermer={() => setChoisi(null)}
          onPoser={poser} onDefaire={defaire} onBancs={bancs} onDamier={damier} onRegle={regle} onRetoucher={retoucher} />}
      </div>
    </div>);
}

/** La vignette d'un damier : cinq rangs de sept bancs, ce qui s'occupe en plein ; « auto » porte un A. */
function Vignette({ d }) {
  const cases = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) {
    const plein = d.seul ? d.seul(r, c) : false;
    cases.push(<rect key={`${r}-${c}`} x={c * 5} y={r * 5} width="4" height="4" rx="0.8"
      style={{ fill: plein ? 'var(--c-principal, #16406A)' : '#fff', stroke: '#C9D0D9', strokeWidth: 0.4, strokeDasharray: plein || !d.seul ? undefined : '1 0.8' }} />);
  }
  if (!d.seul) cases.push(<text key="a" x="17.5" y="15.5" textAnchor="middle" style={{ fontSize: 9, fontWeight: 800, fill: 'var(--c-principal, #16406A)' }}>A</text>);
  return <svg viewBox="-0.5 -0.5 35 25" className="w-12 h-9 shrink-0" aria-hidden="true">{cases}</svg>;
}

function FicheLocal({ x, D, P, places, peut, noms, simulationId, onFermer, onPoser, onDefaire, onBancs, onDamier, onRegle, onRetoucher }) {
  const [nouveau, setNouveau] = useState('');
  const [role, setRole] = useState('surveillant');
  const [plan, setPlan] = useState(null);   // la saisie du plan des bancs en cours
  const [essai, setEssai] = useState(null); // un damier regardé sans l'enregistrer (lecture seule)
  const pl0 = planDesBancs(D, x.local), p = places.get(x.local);
  const pl = essai ? { ...pl0, disposition: essai } : pl0;
  const effectifs = x.epreuves.map(e => e.n || 0);
  const place = placerDansLesBancs(pl, effectifs);
  const { bancs, sansBanc } = place;
  const propre = D.examens?.bancs?.[x.local]?.disposition || null;   // le damier propre au local, s'il en a un
  const choisir = cle => { if (peut) { setEssai(null); onDamier({ nom: x.local, disposition: cle }); } else setEssai(cle); };
  const cap = capacite(x, places);
  const T = 14, G = 3, A = 8;   // taille d'un banc, écart, allée
  const allees = new Set(pl.allees || []);
  const yDe = r => r * (T + G) + [...allees].filter(a => a <= r).length * A;
  const largeur = pl.par_rangee * (T + G), hauteur = yDe(pl.rangees - 1) + T;
  const changerN = (e, v) => {
    const actuel = P.parLigne.get(e.l.ri)?.locaux || [];
    onRetoucher(e.l, actuel.map(([nom, n]) => [nom, nom === x.local ? (v === '' ? null : Number(v)) : n]));
  };
  return (
    <div className="carte min-w-0 self-start">
      <EnteteCarte titre={`${x.local} — ${dateC(x.date)} · ${heure(x.h1)}–${heure(x.h2)}`} sous={`${fmt(x.etudiants)} étudiants · ${x.epreuves.length > 1 ? `${x.epreuves.length} épreuves en A/B` : 'une épreuve, une place entre'}${cap != null ? ` · ${fmt(cap)} places` : ''}`}>
        {simulationId && <span className="inline-flex items-center gap-1 text-second mr-2"><OuvrirEditions titre="Imprimer le plan ou l’affiche de cet examen (Éditions)" ongletInitial="organisation" perimetre={{ salles: { simulation: simulationId, famille: 'examens', piece: 'affiches', jours: [x.date], locaux: [x.local] } }} /> Plan / affiche</span>}
        <button type="button" className="bouton controle" onClick={onFermer} aria-label="Fermer la fiche">Fermer</button>
      </EnteteCarte>
      <div className="px-4 py-3 space-y-3">
        <div className="space-y-1">
          {x.epreuves.map((e, k) => <div key={k} className="flex items-center gap-2 text-second">
            <i className="inline-block w-3 h-3 rounded-sm shrink-0" style={{ background: couleurCursus(e.l.section) }} />
            <span className="min-w-0 truncate" title={e.l.intitule}><b>{String.fromCharCode(65 + k)}</b> · {cursusDe(e)} · {e.l.intitule}{e.inclusif ? ' · inclusif' : ''}</span>
            {peut && !e.inclusif ? <input type="number" min="0" defaultValue={e.n ?? ''} key={`${e.l.ri}|${e.n}`} onBlur={ev => { if (String(ev.target.value) !== String(e.n ?? '')) changerN(e, ev.target.value); }}
              className="controle w-16 ml-auto text-right" aria-label="Étudiants dans ce local" title="Étudiants de cette épreuve dans ce local (retouche de la session)" />
              : <span className="ml-auto tabular-nums">{e.n ?? '—'}</span>}
          </div>)}
        </div>

        <div>
          <div className="flex items-center gap-2 mb-1">
            <b className="text-second">Le plan des bancs</b>
            <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{pl.approx ? 'approché depuis les places — à encoder' : `${pl.rangees} rangées × ${pl.par_rangee} bancs`}</span>
            {peut && <button type="button" className="bouton controle ml-auto" onClick={() => setPlan(plan ? null : { rangees: pl.approx ? '' : pl.rangees, par_rangee: pl.approx ? '' : pl.par_rangee, allees: (pl.allees || []).join(', ') })}>{plan ? 'Annuler' : 'Encoder le plan'}</button>}
          </div>
          {plan && <div className="flex items-end gap-2 mb-2 flex-wrap">
            <label className="text-mention">Rangées<input className="controle w-16 block" type="number" min="1" max="60" value={plan.rangees} onChange={e => setPlan({ ...plan, rangees: e.target.value })} /></label>
            <label className="text-mention">Bancs par rangée<input className="controle w-16 block" type="number" min="1" max="60" value={plan.par_rangee} onChange={e => setPlan({ ...plan, par_rangee: e.target.value })} /></label>
            <label className="text-mention">Allée après les rangées<input className="controle w-28 block" value={plan.allees} placeholder="6, 12" onChange={e => setPlan({ ...plan, allees: e.target.value })} /></label>
            <button type="button" className="bouton-fort controle" onClick={() => { onBancs({ nom: x.local, ...plan }); setPlan(null); }}>Enregistrer</button>
          </div>}
          <div className="mb-2"><RegleSurveillants key={x.local} D={D} local={x.local} peut={peut} onRegle={onRegle} etudiants={x.etudiants} /></div>
          <div className="mb-2">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-mention font-semibold">Le damier</span>
              <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{propre ? 'propre à ce local' : `celui de la session (${nomDisposition(D.examens?.bancs?.['*']?.disposition || 'auto')})`}{place.auto ? ` → ${nomDisposition(place.disposition)}` : ''}</span>
              {peut && propre && <button type="button" className="ml-auto text-mention underline" onClick={() => onDamier({ nom: x.local, disposition: null })}>suivre la session</button>}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {[DISPOSITION_AUTO, ...dispositionsPour(pl0)].map(d => {
                const r = placerDansLesBancs(pl0, effectifs, d.cle), actif = pl.disposition === d.cle;
                return <button key={d.cle} type="button" onClick={() => choisir(d.cle)} title={d.sous} aria-pressed={actif}
                  className="flex items-center gap-1.5 text-left rounded-champ px-1.5 py-1 border min-w-0"
                  style={{ borderColor: actif ? 'var(--c-principal, #16406A)' : 'var(--cp-filet, #E4E7EC)', background: actif ? 'var(--cp-pale, #F4F6F9)' : '#fff' }}>
                  <Vignette d={d} />
                  <span className="min-w-0 leading-tight">
                    <span className="block text-mention font-semibold truncate">{d.nom}</span>
                    <span className="block text-mention tabular-nums" style={{ color: r.sansBanc ? 'var(--c-refuse)' : 'var(--cp-gris)' }}>{r.capacite} bancs{r.sansBanc ? ` · ${r.sansBanc} sans banc` : ''}</span>
                  </span>
                </button>;
              })}
            </div>
            {!peut && essai && <div className="text-mention mt-1" style={{ color: 'var(--cp-gris)' }}>Aperçu seulement : la session est en lecture.</div>}
          </div>
          <svg viewBox={`-2 -2 ${largeur + 4} ${hauteur + 14}`} className="w-full" style={{ maxHeight: '20rem' }} role="img" aria-label={`Plan des bancs de ${x.local}`}>
            {bancs.map(([r, c, e, libre, v]) => <g key={`${r}-${c}`}><rect x={c * (T + G)} y={yDe(r)} width={T} height={T} rx="2"
              style={{ fill: e == null ? (libre ? '#fff' : '#EEF1F5') : couleurCursus(x.epreuves[e].l.section), opacity: e == null ? 1 : (e % 2 ? 0.7 : 1), stroke: libre ? '#B4BECB' : '#D5DAE1', strokeWidth: 0.5, strokeDasharray: libre ? '2 1.5' : undefined }} />
              {v && <text x={c * (T + G) + T / 2} y={yDe(r) + T * 0.72} textAnchor="middle" style={{ fill: '#fff', fontSize: T * 0.62, fontWeight: 700 }}>{v}</text>}</g>)}
            <rect x="0" y={hauteur + 6} width={largeur - G} height="5" rx="1" style={{ fill: '#C9D0D9' }} />
            <text x={largeur / 2} y={hauteur + 13.5} textAnchor="middle" style={{ fill: '#64748B', fontSize: 4 }}>tableau</text>
          </svg>
          {sansBanc > 0 && <div className="text-mention font-semibold" style={{ color: 'var(--c-refuse)' }}>{sansBanc} étudiant{sansBanc > 1 ? 's' : ''} sans banc sur ce plan</div>}
          {place.versions?.length > 0 && <div className="text-mention font-semibold" style={{ color: 'var(--c-attente)' }}>
            Deux questionnaires (a et b) à préparer pour : {place.versions.map(k => `${String.fromCharCode(65 + k)} · ${x.epreuves[k]?.l?.intitule || ''}`).join(' ; ')} — des étudiants de cette épreuve sont voisins ; a et b alternent, deux voisins n’ont jamais le même.</div>}
          {p && <div className="text-mention" style={{ color: 'var(--cp-gris)' }}>{nomDisposition(place.disposition)} : les bancs en pointillé restent vides. Grille des places : {p.p1} seul (une place entre){p.p2 ? `, ${p.p2} par épreuve à deux (A/B)` : ''}.</div>}
        </div>

        <div>
          <div className="flex items-center gap-2 mb-1">
            <b className="text-second">Surveillants</b>
            <span className="text-mention" style={{ color: x.manque ? 'var(--c-refuse)' : 'var(--c-reussi)' }}>{Math.min(x.personnes.length, x.faut)} / {x.faut} nécessaires{x.coteACote ? ' (côte à côte : un de plus)' : ''}{x.manque ? ` · ${x.manque} à trouver` : ''}</span>
          </div>
          {x.personnes.map(pp => <div key={pp.nom} className="flex items-center gap-2 text-second py-0.5">
            <span className="font-semibold">{pp.nom}</span><span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{pp.titulaire ? 'titulaire' : 'surveillant'}{pp.pose ? ' · ajouté' : ' · du fichier'}</span>
            {peut && <button type="button" className="ml-auto text-mention underline" onClick={() => (pp.pose ? onDefaire(pp.pose) : onPoser({ date: x.date, local: x.local, h1: x.h1, h2: x.h2, nom: pp.nom, sens: 'retrait' }))}>retirer</button>}
          </div>)}
          {(x.retires || []).map(r => <div key={r.id} className="flex items-center gap-2 text-mention py-0.5" style={{ color: 'var(--cp-gris)' }}>
            <s>{r.nom}</s> retiré{peut && <button type="button" className="ml-auto underline" onClick={() => onDefaire(r.id)}>remettre</button>}
          </div>)}
          {Array.from({ length: x.manque }, (_, k) => <div key={`m${k}`} className="text-mention py-0.5" style={{ color: 'var(--c-attente)' }}>— à trouver</div>)}
          {peut && <div className="flex items-center gap-2 mt-2">
            <input className="controle flex-1 min-w-0" list="noms-surveillants" placeholder="Nom de la personne" value={nouveau} onChange={e => setNouveau(e.target.value)} />
            <datalist id="noms-surveillants">{noms.map(n => <option key={n} value={n} />)}</datalist>
            <select className="controle" value={role} onChange={e => setRole(e.target.value)} aria-label="Rôle"><option value="surveillant">surveillant</option><option value="titulaire">titulaire</option></select>
            <button type="button" className="bouton-fort controle" disabled={!nouveau.trim()} onClick={() => { onPoser({ date: x.date, local: x.local, h1: x.h1, h2: x.h2, nom: nouveau.trim(), role }); setNouveau(''); }}>Ajouter</button>
          </div>}
        </div>
      </div>
    </div>);
}

/** LES SURVEILLANTS NÉCESSAIRES, RÉGLÉS PAR LOCAL (Charles, 16/12/2026) : tant d'office, plus un par tranche d'étudiants. `local` « * » =
 *  la règle de la session, que suivent les locaux sans règle propre. */
function RegleSurveillants({ D, local, peut, onRegle, etudiants = null, compacte = false }) {
  const r = regleSurveillance(D, local === '*' ? null : local), session = regleSurveillance(D, null);
  const propre = local === '*' ? D.examens?.bancs?.['*']?.surv_base != null : r.propre;
  const [brouillon, setBrouillon] = useState(null);
  const b = brouillon || { base: r.base, par: r.par ?? '', petit: r.petit ?? '' };
  const enregistrer = () => { onRegle({ nom: local, base: b.base, par: b.par, petit: b.petit }); setBrouillon(null); };
  const champs = (
    <span className="inline-flex items-center gap-1 text-second">
      <input className="controle w-14" type="number" min="1" max="10" value={b.base} disabled={!peut} aria-label="Surveillants d’office" onChange={e => setBrouillon({ ...b, base: e.target.value })} />
      <span>d’office, au-delà de 50 étudiants +1 par</span>
      <input className="controle w-16" type="number" min="5" max="300" value={b.par} placeholder="—" disabled={!peut} aria-label="Étudiants par surveillant en plus" onChange={e => setBrouillon({ ...b, par: e.target.value })} />
      <span>étudiants ; un seul jusqu’à</span>
      <input className="controle w-14" type="number" min="1" max="60" value={b.petit} placeholder="—" disabled={!peut} aria-label="Petit groupe : un seul surveillant jusqu’à" onChange={e => setBrouillon({ ...b, petit: e.target.value })} />
      <span>étudiants</span>
      {brouillon && <button type="button" className="bouton-fort controle" onClick={enregistrer}>OK</button>}
    </span>);
  if (compacte) return (
    <span className="inline-flex items-center gap-1 text-second" title="Surveillants par local : tant d’office, puis au-delà de 50 étudiants un de plus par tranche ; un de plus quand les étudiants sont côte à côte ; un seul pour un petit groupe (jusqu’au nombre indiqué). La règle de la session vaut pour tous les locaux qui n’ont pas la leur.">
      <span>Surveillants</span>
      <input className="controle w-12" type="number" min="1" max="10" value={b.base} disabled={!peut} aria-label="Surveillants d’office" onChange={e => setBrouillon({ ...b, base: e.target.value })} />
      <span>+1 / </span>
      <input className="controle w-14" type="number" min="5" max="300" value={b.par} placeholder="—" disabled={!peut} aria-label="Étudiants par surveillant en plus" onChange={e => setBrouillon({ ...b, par: e.target.value })} />
      <span title="Un petit groupe n’a qu’un surveillant : jusqu’à combien d’étudiants ?">· 1 seul ≤</span>
      <input className="controle w-12" type="number" min="1" max="60" value={b.petit} placeholder="—" disabled={!peut} aria-label="Petit groupe : un seul surveillant jusqu’à" onChange={e => setBrouillon({ ...b, petit: e.target.value })} />
      {brouillon && <button type="button" className="bouton-fort controle" onClick={enregistrer}>OK</button>}
    </span>);
  return (
    <div>
      <div className="flex items-center gap-x-2 gap-y-0.5 mb-1 flex-wrap">
        <span className="text-mention font-semibold">Les surveillants nécessaires</span>
        <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{propre ? 'propres à ce local' : `la règle de la session (${regleEnMots(session)})`}{etudiants ? ` · pour ${etudiants} étudiants : ${surveillantsNecessaires(etudiants, r)}` : ''}</span>
        {peut && propre && <button type="button" className="ml-auto text-mention underline" onClick={() => onRegle({ nom: local, base: '' })}>suivre la session</button>}
      </div>
      {champs}
    </div>);
}
