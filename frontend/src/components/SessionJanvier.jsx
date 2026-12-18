// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA SESSION DE JANVIER.
 * Onglet de la simulation (Lucie et lien de la HELB). La règle : `lib/sessionJanvier.js`.
 */
import { useMemo, useRef, useState } from 'react';
import { estLienComplet } from '../lib/lienComplet.js';
import { proposerSessionJanvier, chiffresSession, affectationPourLeFichier, EFFECTIF_INCONNU, cleActivite, surveillantsSession, nomsSurveillants, besoinSurveillants, surveillantsDe, surveillanceDuJour, optimiserEcrits } from '../lib/sessionJanvier.js';
import { saisir, demander, informer } from '../lib/dialogue.jsx';
import { COUL } from './AttributionSalles.jsx';
import { authHeaders } from '../lib/api.js';
import { OuvrirEditions, useEditionsEcran, ChiffreEtat, RangeeChiffres, TuileEtat, EnteteCarte, Encadre, PastilleEtat, Tableau, TableauEntete, Th, Td, Tr, Fenetre } from './ui.jsx';

const fmt = n => Number(n || 0).toLocaleString('fr-BE');
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const JOUR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const dateC = iso => { const d = new Date(iso + 'T12:00:00Z'); return `${JOUR[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const TEINTE = { ecrit: COUL.marine, cours: COUL.bleu, oral: COUL.orange };
const NATURE = { ecrit: 'écrit', cours: 'cours, TP', oral: 'oral', aucune: 'sans local' };
const H0 = 8 * 60, H1 = 21 * 60;

/* LA RETOUCHE D'UNE ACTIVITÉ : un à cinq locaux de la feuille des places, avec le nombre d'étudiants dans chacun ;
   « occupé » dit ce qui est déjà posé à la même heure (on peut le prendre quand même : deux écrits à deux classes). */
function Retouche({ l, r, P, L, onFixer, onRendre, onFermer }) {
  const [lignes, setLignes] = useState(() => (r?.locaux?.length ? r.locaux.map(([a, b]) => [a, b ?? '']) : [['', l.eff ?? '']]));
  const pris = nom => L.some(x => x.ri !== l.ri && x.date === l.date && x.h1 < l.h2 && l.h1 < x.h2 && (P.parLigne.get(x.ri)?.locaux || []).some(([y]) => y === nom));
  const poser = (k, i, v) => setLignes(ls => ls.map((x, n) => (n === k ? (i ? [x[0], v] : [v, x[1]]) : x)));
  const total = lignes.reduce((t, [, n]) => t + (Number(n) || 0), 0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 0' }}>
      {lignes.map(([nom, n], k) => (
        <div key={k} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={nom} onChange={e => poser(k, 0, e.target.value)} aria-label="Local" className="controle min-w-52">
            <option value="">Choisir un local…</option>
            {P.locaux.slice().reverse().map(x => <option key={x.nom} value={x.nom}>{x.nom} — {x.p1 ?? '?'} pl.{x.p2 ? ` (${x.p2} à deux)` : ''}{pris(x.nom) ? ' · occupé' : ''}</option>)}
          </select>
          <input type="number" min="0" value={n} onChange={e => poser(k, 1, e.target.value)} aria-label="Étudiants dans ce local" placeholder="étud." style={{ width: 70, padding: '5px 6px', border: `1px solid ${COUL.filet}`, fontSize: 13 }} />
          {lignes.length > 1 && <button type="button" onClick={() => setLignes(ls => ls.filter((_, x) => x !== k))} className="bouton controle">Retirer</button>}
        </div>))}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {lignes.length < 5 && <button type="button" onClick={() => setLignes(ls => [...ls, ['', '']])} className="bouton controle">+ un local</button>}
        <button type="button" onClick={() => onFixer(lignes.filter(([a]) => a).map(([a, b]) => [a, b === '' ? null : Number(b)]))} disabled={!lignes.some(([a]) => a)} className="bouton-fort controle">Fixer ces locaux</button>
        {r?.retouche && <button type="button" onClick={onRendre} className="bouton controle">Rendre à la proposition de Lucie</button>}
        <button type="button" onClick={onFermer} className="bouton controle">Annuler</button>
        {l.eff != null && total > 0 && total !== l.eff && <span className="text-second" style={{ color: 'var(--c-refuse)' }}>{total} étudiants placés sur {l.eff}</span>}
      </div>
    </div>);
}

/** Une date de la base (UTC, « AAAA-MM-JJ HH:MM:SS ») à l'heure de Bruxelles. */
const heureBxl = s => { if (!s) return ''; const d = new Date(String(s).replace(' ', 'T') + 'Z'); return isNaN(d) ? String(s) : d.toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };

/** DÉPOSER OU VIDER L'HORAIRE DES EXAMENS, depuis l'écran même (Charles, 14/12 : « je ne comprends pas comment mettre le nouveau
 *  fichier » ; « un bouton pour vider l'horaire des examens »). Le dépôt remplace l'horaire ; vider retire aussi les retouches. */
export function DepotExamens({ simulationId, present = false }) {
  const ref = useRef(null);
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState(null);
  const appel = async (method, body) => {
    const r = await fetch(`/api/simulateur-salles/${simulationId}/examens`, { method, headers: { ...authHeaders(), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j;
  };
  const deposer = async f => {
    if (!f) return; setErr(null); setEnvoi(true);
    try {
      const b64 = await new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = ko; fr.readAsDataURL(f); });
      const j = await appel('PUT', { examens: b64 });
      await informer(`✓ Horaire des examens déposé : ${j.lignes} lignes, dont ${j.connus} avec un effectif connu.`);
      window.location.reload();
    } catch (x) { setErr(x.message); } finally { setEnvoi(false); }
  };
  const vider = async () => {
    if (!(await demander('Vider l’horaire des examens de cette période ? Le fichier et les retouches de janvier s’en vont (le journal le garde). Vous pourrez déposer le nouveau fichier ensuite.'))) return;
    try { await appel('DELETE'); window.location.reload(); } catch (x) { setErr(x.message); }
  };
  return (
    <span className="inline-flex items-center gap-2 flex-wrap">
      <input ref={ref} type="file" accept=".xlsx" className="hidden" onChange={e => { deposer(e.target.files?.[0]); e.target.value = ''; }} />
      {/* Remplacer ou vider l'horaire de toute la session reste à Lucie : le lien « accès complet » complète, il ne remplace pas. */}
      {!estLienComplet() && <button type="button" className={`${present ? 'bouton' : 'bouton-fort'} controle`} disabled={envoi} onClick={() => ref.current?.click()}>
        {envoi ? 'Lecture du fichier…' : present ? 'Déposer un nouvel horaire' : 'Déposer l’horaire des examens (.xlsx)'}</button>}
      {present && <Completer simulationId={simulationId} />}
      {present && !estLienComplet() && <button type="button" className="bouton bouton-detruire controle" disabled={envoi} onClick={vider}>Vider l’horaire</button>}
      {err && <span className="text-second" style={{ color: 'var(--c-refuse)' }}>{err}</span>}
    </span>);
}

/** COMPLÉTER AVEC UN FICHIER DE SECTION (Charles, 16/12/2026 : « sais-tu compléter avec ces nouvelles données ? … avoir une vue
 *  générale avec ma collègue de la Haute École »). Le canevas d'une section ou l'horaire des surveillances : Lucie retrouve chaque
 *  examen dans l'horaire du campus, montre ce qu'elle va poser (locaux, surveillants), puis l'écrit. Un fichier à la fois. */
function Completer({ simulationId }) {
  const ref = useRef(null);
  const [etat, setEtat] = useState(null);   // { nom, b64, r }
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState(null);
  const [voir, setVoir] = useState('absents');
  const appel = async (b64, ecrire) => {
    const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/completer`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ fichier: b64, ecrire }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j;
  };
  const lire = async f => {
    if (!f) return; setErr(null); setEnvoi(true);
    try {
      const b64 = await new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = ko; fr.readAsDataURL(f); });
      setEtat({ nom: f.name, b64, r: await appel(b64, false) }); setVoir('absents');
    } catch (x) { setErr(x.message); } finally { setEnvoi(false); }
  };
  const ecrire = async () => {
    setErr(null); setEnvoi(true);
    try { const r = await appel(etat.b64, true); await informer(`✓ Session complétée : ${r.retouches} examen${r.retouches > 1 ? 's' : ''} aux locaux du fichier, ${r.surveillants} surveillant${r.surveillants > 1 ? 's' : ''} ajouté${r.surveillants > 1 ? 's' : ''}.`); window.location.reload(); }
    catch (x) { setErr(x.message); } finally { setEnvoi(false); }
  };
  const R = etat?.r;
  const L = !R ? [] : voir === 'absents' ? R.rapport.filter(x => !x.trouves.length) : R.rapport.filter(x => x.trouves.length);
  const hh = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
  const jj = iso => { const d = new Date(iso + 'T12:00:00Z'); return `${['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
  return (<>
    <input ref={ref} type="file" accept=".xlsx" className="hidden" onChange={e => { lire(e.target.files?.[0]); e.target.value = ''; }} />
    <button type="button" className="bouton controle" disabled={envoi} onClick={() => ref.current?.click()} title="Le canevas d’une section ou l’horaire des surveillances : ses locaux et ses surveillants s’ajoutent à l’horaire du campus">{envoi && !etat ? 'Lecture…' : 'Compléter avec un fichier de section'}</button>
    {err && !etat && <span className="text-second" style={{ color: 'var(--c-refuse)' }}>{err}</span>}
    {R && (
      <Fenetre titre="Compléter la session de janvier" sous={etat.nom} large="grande" onFermer={() => setEtat(null)}
        pied={<><span className="text-second min-w-0 flex-1" style={{ color: err ? 'var(--c-refuse)' : undefined }}>{err || 'Rien n’est encore écrit : vérifiez, puis complétez.'}</span>
          <button type="button" className="bouton controle" onClick={() => setEtat(null)}>Annuler</button>
          <button type="button" className="bouton-fort controle" disabled={envoi || (!R.retouches && !R.surveillants)} onClick={ecrire}>{envoi ? 'Écriture…' : 'Compléter'}</button></>}>
        <div className="space-y-3">
          <p className="text-second m-0">Feuille lue : {R.feuilles.join(', ')}. Chaque examen écrit du fichier est cherché dans l’horaire du campus (même jour, même heure à trois quarts d’heure près, mêmes mots dans l’intitulé). Retrouvé, ses locaux font foi et ses surveillants s’ajoutent dans leur local ; ceux qui y sont déjà ne sont pas doublés.</p>
          <div className="grid gap-2 sm:grid-cols-4">
            <TuileEtat taille="compacte" etat="neutre" valeur={R.retrouves} libelle={`examens retrouvés sur ${R.entrees}`} />
            <TuileEtat taille="compacte" etat="disponible" valeur={R.retouches} libelle="examens aux locaux du fichier" />
            <TuileEtat taille="compacte" etat="reussi" valeur={R.surveillants} libelle="surveillants ajoutés" />
            <TuileEtat taille="compacte" etat={R.absents ? 'surveiller' : 'neutre'} valeur={R.absents} libelle="absents de l’horaire du campus" />
          </div>
          {R.locaux_inconnus.length > 0 && <Encadre etat="neutre">Hors de la feuille des places (leurs locaux ne se fixent pas, leurs surveillants y vont quand même) : {R.locaux_inconnus.join(', ')}.</Encadre>}
          <div className="segments">
            <button type="button" aria-pressed={voir === 'absents'} onClick={() => setVoir('absents')}>Absents ({R.absents})</button>
            <button type="button" aria-pressed={voir === 'trouves'} onClick={() => setVoir('trouves')}>Retrouvés ({R.retrouves})</button>
          </div>
          <Tableau dense>
            <TableauEntete><Th>Jour</Th><Th>Heure</Th><Th>Dans le fichier</Th><Th>Dans l’horaire du campus</Th><Th>Locaux</Th><Th align="droite">Surv. ajoutés</Th></TableauEntete>
            <tbody>{L.map(x => (
              <Tr key={`${x.feuille}-${x.ligne}`}>
                <Td className="whitespace-nowrap">{jj(x.date)}</Td><Td className="whitespace-nowrap">{hh(x.h1)}</Td>
                <Td>{x.section ? <b>{x.section} </b> : null}{x.intitule}</Td>
                <Td>{x.trouves.length ? x.trouves.map((t, k) => <div key={k}>{t.section} {t.annee} — {t.intitule}{t.h1 !== x.h1 ? <span className="text-slate-500"> ({hh(t.h1)})</span> : null}</div>) : <span style={{ color: 'var(--c-attente)' }}>{x.date ? 'pas retrouvé' : ''}</span>}</Td>
                <Td className="whitespace-nowrap">{x.locaux.map(([a, n]) => (n ? `${a} (${n})` : a)).join(', ') || '—'}</Td>
                <Td align="droite">{x.ajoutes || '—'}{x.presents ? <span className="text-slate-500"> · {x.presents} déjà là</span> : null}</Td>
              </Tr>))}</tbody>
          </Tableau>
          {voir === 'absents' && R.absents > 0 && <p className="text-mention text-slate-500 m-0">Un examen absent de l’horaire du campus ne s’ajoute pas : il faut qu’il figure dans l’horaire déposé (redéposez-le à jour), ou que son intitulé, son jour et son heure y correspondent.</p>}
        </div>
      </Fenetre>)}
  </>);
}

/** L'ÉCRAN EN SOUS-ONGLETS (Charles, 18/12/2026 : « cet écran est trop long, il faut des sous-menus »). */
const FACES_SESSION = [['ensemble', 'Vue d’ensemble'], ['jour', 'Jour par jour'], ['activites', 'Les activités et qui surveille'], ['optimiser', 'La répartition optimisée'], ['tableau', 'Le tableau des examens'], ['surveillants', 'Les surveillants du fichier']];

export default function SessionJanvier({ donnees: D0, simulationId = null }) {
  const [face, setFace] = useState('ensemble');
  // Les retouches et la validation vivent ici après le premier geste : l'écran suit sans recharger la simulation.
  const [suivi, setSuivi] = useState(null);
  const D = useMemo(() => (!D0.examens || !suivi ? D0 : { ...D0, examens: { ...D0.examens, retouches: suivi.retouches, statut: suivi.statut, valide_par: suivi.valide_par, valide_le: suivi.valide_le } }), [D0, suivi]);
  const P = useMemo(() => (D.examens ? proposerSessionJanvier(D) : null), [D]);
  const [ouverte, setOuverte] = useState(null);
  const [journal, setJournal] = useState(null);
  const [jour, setJour] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [tabCursus, setTabCursus] = useState(null);   // le tableau des examens : un cursus (null = le premier), '*' = tous
  /* Sortir → Éditions : l'horaire de janvier rempli (Excel) se déclare à Éditions. */
  const enRailEd = useEditionsEcran(simulationId && D.examens ? [{ cle: 'salles-janvier-xlsx', label: 'L’horaire des examens de janvier, rempli (.xlsx)', description: 'Le classeur du campus, LOCAL et NBRE ETUDIANTS remplis', onClick: () => fichierRef.current?.() }] : []);
  const fichierRef = useRef(null);
  if (!D.examens) return <Encadre etat="neutre">Aucun horaire des examens n’a été déposé sur cette période.</Encadre>;
  const L = D.examens.lignes;
  const j = jour && P.jours.includes(jour) ? jour : P.jours[0];
  const tout = chiffresSession(D, P), cj = chiffresSession(D, P, j);
  const duJour = L.filter(l => l.date === j).sort((a, b) => a.h1 - b.h1 || a.section.localeCompare(b.section));
  const occ = new Map(P.locaux.map(l => [l.nom, []]));
  for (const l of duJour) for (const [nom, n] of P.parLigne.get(l.ri)?.locaux || []) occ.get(nom)?.push({ l, n });

  const valide = D.examens.statut === 'valide';
  const surv = surveillantsSession(D);
  // SURVEILLANT ET ENSEIGNANT ? (Charles, 14/12) : un surveillant dont le nom revient comme titulaire d'une épreuve du fichier est aussi
  // enseignant ; on compte ses épreuves. Rapprochement par le nom (mots de plus de deux lettres, sans accents ni casse).
  const enseignants = surv.filter(x => x.titulaire > 0).length;
  const parRi = new Map(D.examens.lignes.map(l => [l.ri, l]));
  const SV = new Set(surv.flatMap(x => x.conflits.flatMap(([a, b2]) => [`${a}|${x.nom}`, `${b2}|${x.nom}`])));
  const peutRetoucher = !!simulationId && !valide;
  const api = async (url, corps) => {
    setErreur(null);
    const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/${url}`, { method: corps === undefined ? 'GET' : (url === 'retouche' ? 'PUT' : 'POST'), headers: { ...authHeaders(), 'Content-Type': 'application/json' }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    setSuivi(j); setJournal(j.journal); return j;
  };
  const fixer = async (l, locaux) => { try { await api('retouche', { cle: cleActivite(l), locaux }); setOuverte(null); } catch (x) { setErreur(x.message); } };
  const valider = async () => { try { await api('valider', {}); } catch (x) { setErreur(x.message); } };
  const rouvrir = async () => {
    const motif = await saisir({ message: 'Pourquoi rouvrir la session de janvier ? Le motif reste au journal.', indice: 'par exemple : une épreuve a changé de jour' });
    if (!motif) return;
    try { await api('rouvrir', { motif }); } catch (x) { setErreur(x.message); }
  };
  const voirJournal = async () => { if (journal) { setJournal(null); return; } try { await api('retouches'); } catch (x) { setErreur(x.message); } };
  const nbRetouches = Object.keys(D.examens.retouches || {}).length;

  const fichier = async () => {
    setErreur(null);
    try {
      const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/fichier`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ affect: affectationPourLeFichier(P) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `Examens_janvier_locaux.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (x) { setErreur(x.message); }
  };

  fichierRef.current = fichier;
  // LE DESSIN DU MODULE (Charles, 14/12 : « que les examens soient dans le même design ») : cartes à en-tête, tuiles d'état, tableau de
  // Lucie, jours en segments, boutons standard. Les couleurs de nature (écrit, cours, oral) restent des repères, jamais un état.
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-nowrap overflow-x-auto">
        <p className="text-mention text-slate-600 flex-1 min-w-[14rem] m-0">{fmt(L.length)} lignes de l’horaire des examens du campus, du {dateC(P.jours[0])} au {dateC(P.jours[P.jours.length - 1])} — hors Hyperplanning. Effectifs calculés par Lucie, places en examen de la feuille des locaux.</p>
        {simulationId && <>
          <span className="inline-flex items-center gap-1.5 text-second"><OuvrirEditions titre="Imprimer — Éditions → Organisation → Les salles du campus" ongletInitial="organisation" perimetre={{ salles: { simulation: simulationId } }} /> Imprimer</span>
          {!enRailEd && <button type="button" className="bouton bouton-sortir controle" onClick={fichier}>Télécharger l’horaire rempli</button>}
          <DepotExamens simulationId={simulationId} present />
        </>}
      </div>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      <div className="flex items-center gap-1 border-b overflow-x-auto" style={{ borderColor: 'var(--cp-filet, #DCE2EA)' }} role="tablist">
        {FACES_SESSION.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={face === k} className={face === k ? 'onglet-page onglet-page-actif' : 'onglet-page'} onClick={() => setFace(k)}>{t}</button>)}
      </div>

      {face === 'ensemble' && <>
      <div className="carte">
        <EnteteCarte titre="La répartition" sous={valide ? 'Gelée : rouvrir demande un motif.' : simulationId ? '« Changer » sur une activité fixe ses locaux ; Lucie replace les autres autour.' : 'Proposée par Lucie.'}>
          <div className="flex items-center gap-2">
            {valide ? <PastilleEtat etat="reussi">Validée</PastilleEtat> : <PastilleEtat etat="neutre">Brouillon</PastilleEtat>}
            {simulationId && (valide ? <button type="button" className="bouton controle" onClick={rouvrir}>Rouvrir (direction)</button>
              : <button type="button" className="bouton-fort controle" onClick={valider}>Valider la session</button>)}
            {simulationId && <button type="button" className="bouton controle" onClick={voirJournal}>{journal ? 'Fermer le journal' : 'Journal'}</button>}
          </div>
        </EnteteCarte>
        <div className="px-4 py-3 text-second">
          {valide ? <>Validée par <b>{D.examens.valide_par}</b> le {heureBxl(D.examens.valide_le)}.</>
            : <>Proposition de Lucie{nbRetouches ? <>, <b>{nbRetouches}</b> activité{nbRetouches > 1 ? 's' : ''} retouchée{nbRetouches > 1 ? 's' : ''} à la main</> : ''}.{!simulationId ? ' Les retouches se font depuis Lucie.' : ''}</>}
          {journal && <div className="mt-2 pt-2 border-t border-slate-200 max-h-56 overflow-y-auto">
            {journal.length ? journal.map((x, k) => <div key={k} className="py-0.5"><span className="text-slate-500">{heureBxl(x.le)} · {x.qui}</span> — {x.quoi}</div>) : <span className="text-slate-500">Aucun geste encore.</span>}
          </div>}
        </div>
      </div>

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
        <TuileEtat etat="fort" valeur={fmt(tout.ecrits)} libelle="écrits" precision={`${fmt(tout.etudiants)} étudiants à asseoir`} />
        <TuileEtat etat={tout.sansPlace ? 'corriger' : 'reussi'} valeur={fmt(tout.sansPlace)} libelle="activités sans assez de place" />
        {tout.fichier
          ? <TuileEtat etat={tout.conflits ? 'corriger' : 'reussi'} valeur={fmt(tout.conflits)} libelle="locaux pris deux fois à la même heure" precision={`${fmt(tout.fichier)} activités gardent les locaux du fichier`} />
          : <TuileEtat etat={tout.hors ? 'surveiller' : 'reussi'} valeur={fmt(tout.hors)} libelle="cours ou oraux à loger hors de la liste" />}
      </div>
      <RangeeChiffres>
        <ChiffreEtat etat="neutre" valeur={fmt(tout.cours)} libelle="cours et TP" />
        <ChiffreEtat etat="neutre" valeur={fmt(tout.oraux)} libelle="oraux" />
        <ChiffreEtat etat={tout.partages ? 'disponible' : 'neutre'} valeur={fmt(tout.partages)} libelle="écrits partagés entre plusieurs locaux" />
        <ChiffreEtat etat={tout.inconnus ? 'surveiller' : 'neutre'} valeur={fmt(tout.inconnus)} libelle={`écrits sans effectif connu (comptés ${EFFECTIF_INCONNU})`} />
      </RangeeChiffres>

      </>}
      {face === 'jour' && <>
      <div className="carte">
        <EnteteCarte titre="Jour par jour" sous={`${dateC(j)} : ${cj.ecrits} écrits (${fmt(cj.etudiants)} étudiants), ${cj.cours} cours ou TP, ${cj.oraux} oraux${cj.deux ? ` ; ${cj.deux} écrits à deux classes par local` : ''}${cj.partages ? ` ; ${cj.partages} écrits partagés` : ''}`} />
        <div className="px-4 pt-3 overflow-x-auto">
          <div className="segments" role="group" aria-label="Jour">
            {P.jours.map(d => { const c = chiffresSession(D, P, d); return (
              <button key={d} type="button" aria-pressed={d === j} onClick={() => setJour(d)} className="!h-auto py-1 flex flex-col items-start leading-tight">
                <span className="font-semibold">{dateC(d)}</span>
                <span className="text-mention" style={c.sansPlace ? { color: 'var(--c-refuse)' } : undefined}>{c.ecrits ? `${c.ecrits} écrit${c.ecrits > 1 ? 's' : ''}` : `${c.cours + c.oraux} autres`}{c.sansPlace ? ` · ${c.sansPlace} sans assez de place` : ''}</span>
              </button>); })}
          </div>
        </div>
        {/* La journée des locaux : une ligne par local, à l'échelle du temps. */}
        <div className="px-4 py-3 overflow-x-auto">
          <div className="grid gap-y-[3px] text-mention" style={{ minWidth: 760, gridTemplateColumns: '12rem 1fr' }}>
            <div />
            <div className="relative h-4 text-slate-500">
              {Array.from({ length: (H1 - H0) / 60 + 1 }, (_, k) => <span key={k} className="absolute -translate-x-1/2" style={{ left: `${(k * 60 / (H1 - H0)) * 100}%` }}>{8 + k} h</span>)}
            </div>
            {P.locaux.slice().reverse().map(lc => (
              <div key={lc.nom} className="contents">
                <div className="self-center font-semibold truncate" title={`${lc.nom} : ${lc.p1 ?? '?'} places en examen (un étudiant sur deux), ${lc.cap ?? '?'} places en cours`}>{lc.nom} <span className="font-normal text-slate-500">{lc.p1 ?? '?'} exam · {lc.cap ?? '?'} cours</span></div>
                <div className="relative h-6 rounded-sm" style={{ background: 'rgb(var(--gris-100, 241 245 249))', backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent calc(100% / ${(H1 - H0) / 60} - 1px), rgb(226 232 240) calc(100% / ${(H1 - H0) / 60} - 1px), rgb(226 232 240) calc(100% / ${(H1 - H0) / 60}))` }}>
                  {occ.get(lc.nom).map(({ l, n }, k) => { const r = P.parLigne.get(l.ri); return (
                    <div key={k} title={`${heure(l.h1)}–${heure(l.h2)} · ${l.section} ${l.annee} · ${l.intitule}${n != null ? ` · ${n} étudiants` : ''}${r?.manque ? ` — ${r.manque} de trop : ${l.nature === 'ecrit' ? `${lc.p1 ?? '?'} places en examen` : `${lc.cap ?? '?'} places en cours`}` : ''}${l.titulaire ? `\nTitulaire : ${l.titulaire}` : ''}${nomsSurveillants(l).length ? `\nSurveillance : ${nomsSurveillants(l).join(', ')}` : ''}`}
                      className="absolute top-px bottom-px rounded-sm px-1 overflow-hidden whitespace-nowrap text-ellipsis text-white font-semibold flex items-center"
                      style={{ left: `${((Math.max(H0, l.h1) - H0) / (H1 - H0)) * 100}%`, width: `${((Math.min(H1, l.h2) - Math.max(H0, l.h1)) / (H1 - H0)) * 100}%`,
                        background: TEINTE[l.nature], outline: r?.manque ? '2px solid var(--c-refuse)' : '1px solid #fff', opacity: r?.deux ? 0.8 : 1 }}>
                      {l.section}{l.annee ? ` ${l.annee}` : ''}{l.gr && !/^tous$/i.test(l.gr) ? ` gr. ${l.gr}` : ''} {n != null ? `· ${n}` : ''}{surveillantsDe(l).length ? ` · ${surveillantsDe(l).length} surv.` : ''}
                    </div>); })}
                </div>
              </div>))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-mention text-slate-500">
            {['ecrit', 'cours', 'oral'].map(k => <span key={k} className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3 rounded-sm" style={{ background: TEINTE[k] }} />{NATURE[k]}</span>)}
            <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3" style={{ outline: '2px solid var(--c-refuse)', outlineOffset: -2 }} />pas assez de place</span>
          </div>
        </div>
      </div>

      </>}
      {face === 'activites' && <>
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <span className="text-second shrink-0" style={{ color: 'var(--cp-gris)' }}>Le jour</span>
        <select className="controle shrink-0" value={j} onChange={e => setJour(e.target.value)} aria-label="Jour">{P.jours.map(d => <option key={d} value={d}>{dateC(d)}</option>)}</select>
      </div>
      <div className="carte">
        <EnteteCarte titre={`Les activités du ${dateC(j)}`} sous={`${duJour.length} activité${duJour.length > 1 ? 's' : ''}`} />
        <Tableau className="!border-0 !rounded-none">
          <TableauEntete><Th>Heure</Th><Th>Cursus</Th><Th>Niveau</Th><Th>Épreuve, cours</Th><Th>Nature</Th><Th align="droite">Étudiants</Th><Th>Locaux proposés</Th>{peutRetoucher ? <Th /> : null}</TableauEntete>
          <tbody>
            {duJour.map(l => { const r = P.parLigne.get(l.ri); return (
              <Tr key={l.ri}>
                <Td className="whitespace-nowrap tabular-nums">{heure(l.h1)}–{heure(l.h2)}</Td>
                <Td className="whitespace-nowrap">{l.section}</Td>
                <Td className="whitespace-nowrap">{l.annee || '—'}{l.gr && !/^tous$/i.test(l.gr) ? <span className="text-slate-500"> · gr. {l.gr}</span> : null}</Td>
                <Td>{l.intitule}
                  {(l.titulaire || nomsSurveillants(l).length || besoinSurveillants(l)) ? <span className="block text-mention text-slate-500">
                    {l.titulaire ? <>Titulaire : {l.titulaire}</> : null}{l.titulaire && nomsSurveillants(l).length ? ' · ' : ''}
                    {nomsSurveillants(l).length ? <>Surveillance : {nomsSurveillants(l).map((n, k) => <span key={n}>{k ? ', ' : ''}<span style={SV.has(`${l.ri}|${n}`) ? { color: 'var(--c-refuse)', fontWeight: 700 } : undefined}>{n}</span></span>)}</> : null}
                    {besoinSurveillants(l) ? <span style={{ color: 'var(--c-attente)' }}>{(l.titulaire || nomsSurveillants(l).length) ? ' · ' : ''}{besoinSurveillants(l)} surveillant{besoinSurveillants(l) > 1 ? 's' : ''} demandé{besoinSurveillants(l) > 1 ? 's' : ''}</span> : null}</span> : null}</Td>
                <Td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><i className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: TEINTE[l.nature] || '#94A3B8' }} />{NATURE[l.nature]}</span></Td>
                <Td align="droite" className="whitespace-nowrap tabular-nums">{l.eff != null ? fmt(l.eff) : <span className="text-slate-500">inconnu</span>}{l.eff != null && l.source ? <span className="text-mention text-slate-500"> {l.source === 'iip' ? 'IIP' : 'HELB'}</span> : null}</Td>
                <Td>{!r ? <span className="text-slate-500">—</span> : <>
                  {r.locaux.map(([nom, n]) => `${nom}${n != null && r.locaux.length > 1 ? ` (${n})` : ''}`).join(', ') || (r.hors ? <span className="text-slate-500">à loger hors de la liste</span> : <b style={{ color: 'var(--c-refuse)' }}>aucun local libre</b>)}
                  {r.deux ? <span className="text-slate-500"> · à deux classes</span> : null}
                  {r.manque > 0 && r.locaux.length ? <b style={{ color: 'var(--c-refuse)' }}> · pas assez de place ({r.manque} de trop)</b> : null}
                  {r.conflit ? <b style={{ color: 'var(--c-refuse)' }}> · local déjà pris à cette heure</b> : null}
                  {r.retouche ? <span className="text-mention font-semibold"> · fixé par {r.retouche.par}</span> : r.fichier ? <span className="text-mention text-slate-500"> · du fichier</span> : null}
                  {ouverte === l.ri && <Retouche l={l} r={r} P={P} L={L} onFixer={loc => fixer(l, loc)} onRendre={() => fixer(l, [])} onFermer={() => setOuverte(null)} />}
                </>}</Td>
                {peutRetoucher ? <Td>{r && ouverte !== l.ri ? <button type="button" onClick={() => setOuverte(l.ri)} className="bouton controle">Changer</button> : null}</Td> : null}
              </Tr>); })}
          </tbody>
        </Tableau>
      </div>

      {/* QUI SURVEILLE OÙ (Charles, 15/12) : le jour choisi, local par local — les écrits qui s'y tiennent, leurs étudiants, qui est là. */}
      {(() => {
        const S = surveillanceDuJour(D, P, j), aTrouver = S.filter(x => x.manque).length, deux = S.filter(x => x.epreuves.length > 1).length;
        return (
          <div className="carte">
            <EnteteCarte titre={`Qui surveille où — ${dateC(j)}`} sous={S.length ? `${S.length} local${S.length > 1 ? 'aux' : ''} d'écrit occupé${S.length > 1 ? 's' : ''}${deux ? ` · ${deux} avec deux épreuves ou plus` : ''}${aTrouver ? ` · ${aTrouver} sans personne` : ' · chacun a quelqu’un'}. Le titulaire est dans LOCAL 1 (colonne U), les surveillants dans les locaux suivants, dans l'ordre des colonnes SURVEILLANCE.` : 'Aucun écrit ce jour-là.'} />
            {S.length > 0 && <Tableau className="!border-0 !rounded-none" dense>
              <TableauEntete><Th>Heure</Th><Th>Local</Th><Th>Épreuve(s)</Th><Th align="droite">Étudiants</Th><Th>Qui est là</Th></TableauEntete>
              <tbody>
                {S.map((x, i) => <Tr key={i}>
                  <Td className="whitespace-nowrap tabular-nums">{heure(x.h1)}–{heure(x.h2)}</Td>
                  <Td className="whitespace-nowrap font-semibold">{x.local}{x.epreuves.some(e => e.inclusif) ? <span className="text-mention text-slate-500 font-normal"> · inclusif</span> : null}</Td>
                  <Td>{x.epreuves.map((e, k) => <span key={k} className="block">{e.l.section}{e.l.annee ? ` ${e.l.annee}` : ''} · {e.l.intitule}{e.l.gr && !/^tous$/i.test(e.l.gr) ? ` · gr. ${e.l.gr}` : ''}{e.n ? <span className="text-slate-500"> · {e.n}</span> : null}</span>)}</Td>
                  <Td align="droite" className="tabular-nums">{x.etudiants || '—'}</Td>
                  <Td>{x.personnes.length ? x.personnes.map((pp, k) => <span key={k} className="block"><span style={SV.has(`${pp.ri}|${pp.nom}`) ? { color: 'var(--c-refuse)', fontWeight: 700 } : undefined}>{pp.nom}</span> <span className="text-mention text-slate-500">{pp.titulaire ? 'titulaire' : 'surveillant'}</span></span>)
                    : <span style={{ color: 'var(--c-attente)', fontWeight: 600 }}>personne — à trouver</span>}</Td>
                </Tr>)}
              </tbody>
            </Tableau>}
          </div>);
      })()}

      {/* LA RÉPARTITION OPTIMISÉE (Charles, 15/12 : « maximiser les places, réduire les surveillants, respecter la grille ; proposer,
          comparer, puis on choisit ») : le bilan de la session, puis, pour le jour choisi, les écrits dont Lucie propose d'autres locaux. */}
      </>}
      {face === 'optimiser' && <>
      {(() => {
        const O = optimiserEcrits(D); if (!O) return null;
        const nrm = x => String(x).replace(/\*/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
        const sig = loc => (loc || []).map(([n, k]) => `${nrm(n)}:${k ?? ''}`).sort().join(' ');
        const actuel = l => P.parLigne.get(l.ri)?.locaux || l.posees || [];
        const diff = L.filter(l => l.date === j && l.nature === 'ecrit' && O.parLigne.get(l.ri)?.length && sig(O.parLigne.get(l.ri)) !== sig(actuel(l))).sort((a, b) => a.h1 - b.h1);
        const reprendre = async ls => { try { for (const l of ls) await api('retouche', { cle: cleActivite(l), locaux: O.parLigne.get(l.ri).slice(0, 5) }); } catch (x) { setErreur(x.message); } };
        const ligneBilan = (t, k, sens) => { const f = O.fichier[k], p = O.propose[k], e = p - f; return (
          <Tr><Td>{t}</Td><Td align="droite" className="tabular-nums">{fmt(f)}</Td><Td align="droite" className="tabular-nums font-semibold">{fmt(p)}</Td>
            <Td align="droite" className="tabular-nums" style={{ color: e === 0 ? undefined : (e < 0) === (sens < 0) ? 'var(--c-reussi)' : 'var(--c-refuse)' }}>{e > 0 ? '+' : ''}{fmt(e)}</Td></Tr>); };
        return (
          <div className="carte">
            <EnteteCarte titre="La répartition optimisée des écrits" sous="Lucie regroupe les écrits qui commencent à 30 minutes au plus l'un de l'autre en A/B (« 2 classes » de la grille, chacun pour soi), place seul ce qui n'a pas de partenaire (« 1 classe »), et ne prend que les locaux de la grille. 2 surveillants par local, un de plus par tranche de 40 étudiants." />
            <Tableau className="!border-0 !rounded-none" dense>
              <TableauEntete><Th>Toute la session</Th><Th align="droite">Le fichier</Th><Th align="droite">Proposé</Th><Th align="droite">Écart</Th></TableauEntete>
              <tbody>
                {ligneBilan('Locaux à surveiller (local × créneau)', 'locaux', -1)}
                {ligneBilan('Surveillants nécessaires', 'surveillants', -1)}
                {ligneBilan('Places d’examen ouvertes', 'places', 1)}
              </tbody>
            </Tableau>
            <div className="px-4 py-2 flex items-center gap-3 border-t" style={{ borderColor: 'rgb(var(--gris-200))' }}>
              <b className="text-second">{dateC(j)} : {diff.length ? `${diff.length} écrit${diff.length > 1 ? 's' : ''} à placer autrement` : 'la proposition est celle d’aujourd’hui'}</b>
              {peutRetoucher && diff.length > 1 && <button type="button" className="bouton controle ml-auto" onClick={() => reprendre(diff)}>Reprendre tout le jour</button>}
            </div>
            {diff.length > 0 && <Tableau className="!border-0 !rounded-none" dense>
              <TableauEntete><Th>Heure</Th><Th>Épreuve</Th><Th align="droite">Étudiants</Th><Th>Aujourd’hui</Th><Th>Proposé</Th>{peutRetoucher ? <Th /> : null}</TableauEntete>
              <tbody>
                {diff.map(l => <Tr key={l.ri}>
                  <Td className="whitespace-nowrap tabular-nums">{heure(l.h1)}–{heure(l.h2)}</Td>
                  <Td>{l.section}{l.annee ? ` ${l.annee}` : ''} · {l.intitule}</Td>
                  <Td align="droite" className="tabular-nums">{l.eff ?? '—'}</Td>
                  <Td className="text-second">{actuel(l).map(([n, k]) => `${n}${k ? ` (${k})` : ''}`).join(', ') || '—'}</Td>
                  <Td className="font-semibold">{O.parLigne.get(l.ri).map(([n, k]) => `${n} (${k})`).join(', ')}</Td>
                  {peutRetoucher ? <Td><button type="button" className="bouton controle" onClick={() => reprendre([l])}>Reprendre</button></Td> : null}
                </Tr>)}
              </tbody>
            </Tableau>}
          </div>);
      })()}

      {/* LE TABLEAU DES EXAMENS (Charles, 14/12 : « ce tableau dans Lucie, mais en plus beau, avec sections, années ») : toute la session,
          rangée par cursus puis par année, une ligne par épreuve — date, heure, nature, étudiants, locaux, titulaire, surveillants. */}
      </>}
      {face === 'tableau' && <>
      {(() => {
        const cursus = [...new Set(L.map(l => l.section).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
        const c = tabCursus === '*' ? null : (tabCursus && cursus.includes(tabCursus) ? tabCursus : cursus[0]);
        const lignes = L.filter(l => !c || l.section === c).sort((a, b) => a.section.localeCompare(b.section, 'fr') || String(a.annee).localeCompare(String(b.annee), 'fr', { numeric: true }) || a.date.localeCompare(b.date) || a.h1 - b.h1);
        const groupes = []; for (const l of lignes) { const k = `${l.section}|${l.annee || ''}`; const g = groupes[groupes.length - 1]; if (g && g.k === k) g.l.push(l); else groupes.push({ k, section: l.section, annee: l.annee, l: [l] }); }
        return (
          <div className="carte">
            <EnteteCarte titre="Le tableau des examens" sous={`${lignes.length} activité${lignes.length > 1 ? 's' : ''}, par cursus et par année`}>
              <select className="controle" aria-label="Cursus" value={c || '*'} onChange={e => setTabCursus(e.target.value)}>
                <option value="*">Tous les cursus</option>
                {cursus.map(x => <option key={x} value={x}>{x}</option>)}
              </select>
            </EnteteCarte>
            <Tableau className="!border-0 !rounded-none" dense>
              <TableauEntete><Th>Date</Th><Th>Heure</Th><Th>Épreuve, cours</Th><Th>Nature</Th><Th align="droite">Étudiants</Th><Th>Locaux</Th><Th>Titulaire</Th><Th>Surveillants</Th></TableauEntete>
              <tbody>
                {groupes.map(g => [
                  <tr key={g.k} className="tab-repere"><td colSpan={8} className="px-3 py-1.5 font-semibold">{g.section}{g.annee ? ` · année ${g.annee}` : ''} <span className="font-normal text-slate-500">· {g.l.length} activité{g.l.length > 1 ? 's' : ''}</span></td></tr>,
                  ...g.l.map(l => { const r = P.parLigne.get(l.ri); return (
                    <Tr key={l.ri}>
                      <Td className="whitespace-nowrap">{dateC(l.date)}</Td>
                      <Td className="whitespace-nowrap tabular-nums">{heure(l.h1)}–{heure(l.h2)}</Td>
                      <Td>{l.intitule}{l.gr && !/^tous$/i.test(l.gr) ? <span className="text-slate-500"> · gr. {l.gr}</span> : null}</Td>
                      <Td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><i className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: TEINTE[l.nature] || '#94A3B8' }} />{NATURE[l.nature]}</span></Td>
                      <Td align="droite" className="tabular-nums">{l.eff != null ? fmt(l.eff) : <span className="text-slate-500">—</span>}</Td>
                      <Td>{r?.locaux?.length ? r.locaux.map(([nom]) => nom).join(', ') : <span className="text-slate-500">—</span>}{r?.manque > 0 ? <b style={{ color: 'var(--c-refuse)' }}> · {r.manque} de trop</b> : null}</Td>
                      <Td>{l.titulaire || <span className="text-slate-500">—</span>}</Td>
                      <Td>{surveillantsDe(l).length ? <>{surveillantsDe(l).map(({ nom: n, titulaire }, k) => <span key={n}>{k ? ', ' : ''}<span style={SV.has(`${l.ri}|${n}`) ? { color: 'var(--c-refuse)', fontWeight: 700 } : undefined}>{n}</span>{titulaire ? <span className="text-slate-500"> (tit.)</span> : null}</span>)}{besoinSurveillants(l) ? <span style={{ color: 'var(--c-attente)' }}> · + {besoinSurveillants(l)} à désigner</span> : null}</>
                        : besoinSurveillants(l) ? <span style={{ color: 'var(--c-attente)' }}>{besoinSurveillants(l)} à désigner</span>
                        : l.nature === 'ecrit' ? <span style={{ color: 'var(--c-attente)' }}>à désigner</span> : <span className="text-slate-500">—</span>}</Td>
                    </Tr>); })])}
              </tbody>
            </Tableau>
          </div>);
      })()}

      </>}
      {face === 'surveillants' && <>
      {/* LES SURVEILLANTS DE LA SESSION (Charles, 14/12 : « toute la partie gestion dont on a besoin ») : qui surveille combien de fois, quand,
          et qui est pris à deux endroits à la même heure. Lus des colonnes SURVEILLANCE 1 à 6 du fichier. */}
      <div className="carte">
        <EnteteCarte titre="Les surveillants" sous={surv.length ? `${surv.length} personnes (${enseignants} titulaires qui surveillent leur écrit, ${surv.length - enseignants} surveillants seulement) · ${surv.reduce((t, x) => t + x.n, 0)} surveillances · ${L.filter(l => l.nature === 'ecrit' && !surveillantsDe(l).length).length} écrits sans surveillant${L.some(l => besoinSurveillants(l)) ? ` · ${L.reduce((t, l) => t + besoinSurveillants(l), 0)} surveillants demandés sans nom` : ''}` : 'Le fichier ne nomme aucun surveillant (titulaires d\'un écrit, colonnes SURVEILLANCE 1 à 6).'} />
        {surv.length > 0 && <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th>Surveillant</Th><Th>Rôle</Th><Th align="droite">Surveillances</Th><Th>Quand</Th></TableauEntete>
          <tbody>
            {surv.map(x => <Tr key={x.nom}>
              <Td className="whitespace-nowrap font-semibold">{x.nom}{x.conflits.length ? <span className="ml-2 text-mention font-bold" style={{ color: 'var(--c-refuse)' }}>pris deux fois à la même heure</span> : null}</Td>
              <Td className="whitespace-nowrap">{x.titulaire ? <PastilleEtat etat="disponible">{x.titulaire === x.n ? 'titulaire, surveille son écrit' : `titulaire de ${x.titulaire} · surveillant de ${x.n - x.titulaire}`}</PastilleEtat> : <PastilleEtat etat="neutre">surveillant</PastilleEtat>}</Td>
              <Td align="droite" className="tabular-nums">{x.n}</Td>
              <Td className="text-second">{x.lignes.map(ri => { const l = parRi.get(ri); return l ? `${dateC(l.date)} ${heure(l.h1)}` : ''; }).join(' · ')}</Td>
            </Tr>)}
          </tbody>
        </Tableau>}
      </div>
      </>}
    </div>);
}
