// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA PAGE PUBLIQUE DU SIMULATEUR DES SALLES : `/salles/<jeton>`, pour les collègues de la HELB, sans compte Lucie.
 * Le jeton fait foi. Un lien en lecture (la HELB) lit et commente ; un lien en écriture (l'ASBL, avec code) modifie l'horaire du campus
 * (`components/HoraireCampus.jsx`) — rien n'est jamais écrit dans Hyperplanning.
 *
 * UN DESSIN À ELLE, CELUI DU CAMPUS.
 * Ni l'IIP ni la HELB : les couleurs des deux logos réunies dans un filet — orange, bleu clair et marine de l'Institut ; vert, bleu,
 * rouge et violet de la HELB — et « Ilya Prigogine » dans l'orange commun. Les couleurs de Lucie sont redéfinies pour cette page seulement
 * (variables posées sur l'enveloppe), si bien que le simulateur, partagé avec Lucie, prend ces teintes sans rien savoir.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SimulateurSalles from '../components/SimulateurSalles.jsx';
import { PropositionHelb, ImpactQ1 } from '../components/AttributionSalles.jsx';
import SessionJanvier from '../components/SessionJanvier.jsx';
import HoraireSurMesure from '../components/HoraireSurMesure.jsx';
import StatsSalles from '../components/StatsSalles.jsx';
import HoraireCampus from '../components/HoraireCampus.jsx';
import OutilLocaux from '../components/OutilLocaux.jsx';
import PlansCampus from '../components/PlansCampus.jsx';
import { poserCorrections } from '../lib/plansCampus.js';
import { installerLienComplet } from '../lib/lienComplet.js';
import { saisir } from '../lib/dialogue.jsx';
import '../components/campus.css';
import { poser as poserCouleurs, COULEURS_CAMPUS } from '../lib/couleurs.js';

const C = { marine: '#23406B', orange: '#EEA83B', ciel: '#4AA8DE', vert: '#6AA843', bleu: '#3C93CE', rouge: '#D2334A', violet: '#8E3A8F' };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(' ');
// Les couleurs de Lucie, pour cette page : le marine commun aux deux logos, l'orange pour ce qui attend, le rouge de la HELB pour
// ce qui déborde, le vert de la HELB pour ce qui va bien.
const THEME = {
  '--c-principal': C.marine, '--c-principal-rgb': hex(C.marine), '--e-principal-700': hex('#1A3152'), '--e-principal-400': hex('#5E7BA3'), '--e-principal-50': hex('#EEF2F8'),
  '--c-attente': C.orange, '--c-refuse': C.rouge, '--c-reussi': C.vert, '--c-disponible': C.bleu, '--c-titre': C.marine,
  '--page-fond': COULEURS_CAMPUS.fond_page, background: COULEURS_CAMPUS.fond_page,
};

/** LA TÊTE (Charles, 15/12/2026 : « le modèle Campus gris ; réduire la bande, juste la ligne multicolore ; en taille normale ») :
 *  une seule ligne sur le gris de la page, puis le filet aux couleurs des deux logos. */
function Tete({ nom }) {
  return (
    <header style={{ background: COULEURS_CAMPUS.fond_page }}>
      <div className="max-w-7xl mx-auto px-4 py-2 flex items-baseline gap-3 text-[14px] leading-snug">
        <span className="min-w-0 truncate font-semibold" style={{ color: C.marine }}>Campus Erasme — Gestion des bâtiments — Ilya Prigogine</span>
        {nom ? <span className="ml-auto shrink-0 text-[13px]" style={{ color: '#667385' }}>{nom}</span> : null}
      </div>
      <div className="flex h-1" aria-hidden="true">{Object.values(C).map(c => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
    </header>
  );
}

export default function SallesPubliques() {
  const { jeton } = useParams();
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  // LE CODE D'ACCÈS : demandé quand le lien en porte un ; gardé pour la session de l'onglet.
  const cle = `salles.code.${jeton}`;
  const [demandeCode, setDemandeCode] = useState(null);   // null, ou { message }
  // L'ACCÈS PERSONNEL : un appareil inconnu reçoit un code à l'adresse de la personne.
  const [appareil, setAppareil] = useState(null);   // null, ou { nom, email, envoye, message }
  const [codeApp, setCodeApp] = useState('');
  const [code, setCode] = useState('');
  const [codeOk, setCodeOk] = useState('');
  // LA PROPOSITION DE SALLES : quand l'IIP en a calculé une, elle s'ouvre d'abord ; le simulateur reste à côté.
  const [vue, setVue] = useState('plans');
  // Les fiches des locaux (rapprochements avec les plans), pour que le lien de la HELB voie les plans comme Lucie.
  const [fichesLocaux, setFichesLocaux] = useState([]);
  useEffect(() => {
    if (!d || d.droit === 'ecriture' || d.droit === 'complet') return;
    fetch(`/api/simulateur-salles/public/${encodeURIComponent(jeton || '')}/locaux`, { headers: codeOk ? { 'X-Code-Acces': codeOk } : {} })
      .then(r => (r.ok ? r.json() : null)).then(j => { if (j?.locaux) { poserCorrections(j.plan_locaux); setFichesLocaux(j.locaux); } }).catch(() => {});
  }, [d?.droit, jeton, codeOk]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [etape, setEtape] = useState('accueil');   // le lien de l'ASBL : le module, sans ce qui se règle dans Lucie
  // LE RAIL DU MODULE se pose sous l'en-tête de cette page (pas de barre de Lucie ici) ; il est rendu dans le corps du document.
  useEffect(() => {
    if (d?.droit !== 'ecriture' && d?.droit !== 'complet') return undefined;
    const r = document.documentElement; r.style.setProperty('--barre-h', '6.75rem');
    return () => r.style.removeProperty('--barre-h');
  }, [d?.droit]);
  // LE LIEN « ACCÈS COMPLET » : les écrans de Lucie passent par la porte du lien (lib/lienComplet.js) ; le nom signe chaque changement.
  if (d?.droit === 'complet') installerLienComplet({ jeton, code: codeOk });
  useEffect(() => {
    if (d?.droit !== 'complet' || d?.personnel) return;
    let n = ''; try { n = sessionStorage.getItem('salles.auteur') || ''; } catch { /* */ }
    if (n) return;
    saisir({ message: 'Votre nom : il signe chaque changement que vous posez.', indice: 'Prénom Nom', obligatoire: true })
      .then(v => { if (v?.trim()) try { sessionStorage.setItem('salles.auteur', v.trim()); } catch { /* */ } });
  }, [d?.droit]);
  const appelApp = async (q, corps) => {
    const r = await fetch(`/api/simulateur-salles/public/${encodeURIComponent(jeton || '')}/appareil/${q}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Une erreur est survenue.'); return j;
  };
  const recevoirCode = () => appelApp('code').then(j => setAppareil(a => ({ ...a, envoye: true, email: j.email || a.email, message: null }))).catch(e => setAppareil(a => ({ ...a, message: e.message })));
  const verifierCode = () => appelApp('verifier', { code: codeApp }).then(() => { setCodeApp(''); charger(''); }).catch(e => setAppareil(a => ({ ...a, message: e.message })));
  const envoyer = async corps => {
    const r = await fetch(`/api/simulateur-salles/public/${encodeURIComponent(jeton || '')}/commentaire`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(codeOk ? { 'X-Code-Acces': codeOk } : {}) }, body: JSON.stringify(corps) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Le commentaire n’est pas parti.');
    setD(x => ({ ...x, attribution: j.attribution }));
  };
  const charger = c => {
    setErreur(null);
    fetch(`/api/simulateur-salles/public/${encodeURIComponent(jeton || '')}`, { headers: c ? { 'X-Code-Acces': c } : {} })
      .then(async r => {
        const j = await r.json().catch(() => ({}));
        if (j.appareil_requis) { setAppareil(a => ({ nom: j.nom, email: j.email, envoye: a?.envoye || false, message: null })); return; }
        if (j.code_requis) { try { sessionStorage.removeItem(cle); } catch { /* sans stockage */ } setDemandeCode({ message: c ? j.error : null }); return; }
        if (!r.ok) throw new Error(j.error || 'Ce lien ne s’ouvre pas.');
        if (c) { try { sessionStorage.setItem(cle, c); } catch { /* sans stockage */ } }
        setDemandeCode(null); setAppareil(null); setCodeOk(c || ''); setD(j);
        if (j.personnel?.nom) try { sessionStorage.setItem('salles.auteur', j.personnel.nom); } catch { /* sans stockage */ }
      })
      .catch(e => setErreur(e.message));
  };
  /* TOUT CAMPUS (Charles, 15/12/2026 : « le modèle Campus gris » ; « c'est pas tout Campus ») : la page pose le style Campus de Lucie
   * (data-theme="campus", fond gris, dominante jaune) sur tout le document — tuiles, tableaux, boutons, onglets prennent son dessin,
   * quel que soit le thème gardé dans ce navigateur. */
  useEffect(() => {
    const r = document.documentElement, avant = { theme: r.dataset.theme, mode: r.dataset.mode };
    r.dataset.theme = 'campus'; r.dataset.mode = 'clair'; poserCouleurs(COULEURS_CAMPUS);
    return () => { r.dataset.theme = avant.theme || ''; r.dataset.mode = avant.mode || 'clair'; };
  }, []);
  useEffect(() => {
    document.title = 'Les salles du campus Erasme';
    let c = ''; try { c = sessionStorage.getItem(cle) || ''; } catch { /* sans stockage */ }
    charger(c);
  }, [jeton]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="min-h-screen campus-police" style={THEME}>
      <Tete nom={d?.nom} />
      <main className="max-w-7xl mx-auto px-4 py-6 space-y-5">
        {erreur && <div className="carte px-4 py-4 text-sm">{erreur}</div>}
        {demandeCode && (
          <form className="campus" onSubmit={e => { e.preventDefault(); charger(code); }}>
            <div className="campus-angle max-w-md p-6 space-y-3" style={{ background: '#fff' }}>
              <div className="campus-etq">Accès réservé</div>
              <p className="text-sm text-slate-600">Ce lien est protégé par un code. Il vous a été communiqué avec le lien.</p>
              <label className="block text-sm" htmlFor="salles-code">Code d’accès
                <input id="salles-code" autoFocus autoComplete="off" className="mt-1 block w-full border border-slate-300 px-3 py-2" value={code} onChange={e => setCode(e.target.value)} /></label>
              {demandeCode.message && <p className="text-sm" style={{ color: C.rouge }}>{demandeCode.message}</p>}
              <button type="submit" className="bouton bouton-fort" disabled={!code.trim()}>Ouvrir</button>
            </div>
          </form>)}
        {appareil && (
          <form className="campus" onSubmit={e => { e.preventDefault(); if (appareil.envoye) verifierCode(); else recevoirCode(); }}>
            <div className="campus-angle max-w-md p-6 space-y-3" style={{ background: '#fff' }}>
              <div className="campus-etq">Accès personnel</div>
              <p className="text-sm text-slate-600">Bonjour {appareil.nom}. Cet appareil n’est pas encore reconnu : un code à six chiffres va être envoyé à votre adresse <b>{appareil.email}</b>. Il vaut dix minutes ; l’appareil sera ensuite reconnu pendant 90 jours.</p>
              {appareil.envoye && <label className="block text-sm" htmlFor="salles-code-app">Le code reçu
                <input id="salles-code-app" autoFocus inputMode="numeric" autoComplete="one-time-code" className="mt-1 block w-full border border-slate-300 px-3 py-2 tracking-[.3em]" value={codeApp} onChange={e => setCodeApp(e.target.value.replace(/\D/g, '').slice(0, 6))} /></label>}
              {appareil.message && <p className="text-sm" style={{ color: C.rouge }}>{appareil.message}</p>}
              <div className="flex gap-2">
                {!appareil.envoye ? <button type="submit" className="bouton bouton-fort">Recevoir le code</button>
                  : <><button type="submit" className="bouton bouton-fort" disabled={codeApp.length !== 6}>Ouvrir</button>
                    <button type="button" className="bouton" onClick={recevoirCode}>Renvoyer un code</button></>}
              </div>
            </div>
          </form>)}
        {!erreur && !d && !demandeCode && !appareil && <div className="text-second text-slate-500">Chargement…</div>}
        {d && (d.droit === 'ecriture' || d.droit === 'complet') && (<div className="gouttiere-rail space-y-4">
          <div id="rail-telephone" className="rail-telephone-place" />
          <div className="space-y-1">
            <h1 className="text-[22px] font-bold" style={{ color: C.marine }}>L’horaire des locaux du campus</h1>
            {d.personnel && <p className="text-sm m-0" style={{ color: C.marine }}>Accès personnel de <b>{d.personnel.nom}</b> : chaque changement porte votre nom. La validation et le fichier pour Hyperplanning restent à l’IIP.</p>}
            <p className="text-sm text-slate-600 max-w-3xl">{d.droit === 'complet'
              ? 'Accès complet : où en est la période, les salles et les besoins des cours, l’horaire des cours, les examens (session, locaux et bancs, surveillants, impression, validation) et Regarder. Rien n’est écrit dans Hyperplanning ; chaque changement porte votre nom.'
              : 'Le rail à gauche : où en est la période, les salles et les besoins des cours, l’horaire des cours (contrôle, proposition, retouches, validation et fichier pour Hyperplanning) et Regarder. Rien n’est écrit dans Hyperplanning ; chaque changement porte votre nom.'}</p>
          </div>
          <OutilLocaux jeton={jeton} code={codeOk} complet={d.droit === 'complet'} personnel={!!d.personnel} donnees={d.donnees} onDonnees={x => setD(y => ({ ...y, donnees: x }))} etape={etape} setEtape={setEtape} />
        </div>)}
        {d && d.droit !== 'ecriture' && d.droit !== 'complet' && (() => { const vueVue = vue === 'proposition' && !(d.attribution?.lignes?.length > 0) ? 'impact' : vue; return (<>
          <div className="space-y-1">
            <h1 className="text-[22px] font-bold" style={{ color: C.marine }}>Les salles du campus : qui occupe quoi, et comment mieux répartir</h1>
            <p className="text-sm text-slate-600 max-w-3xl">Choisissez un créneau : chaque salle de cours montre le cours qui l’occupe et son remplissage. Cliquez un cours, puis une
              autre salle, pour l’y déplacer ou échanger les deux ; ou laissez proposer une meilleure répartition. C’est une simulation : rien n’est modifié dans Hyperplanning.</p>
          </div>
          <div className="flex gap-5" role="tablist" aria-label="Proposition, impact ou simulateur">
            {[['plans', 'Les plans et ce qui est libre'], ['horaire', 'L’horaire du campus'], ...(d.attribution?.lignes?.length > 0 ? [['proposition', 'La proposition de salles']] : []), ['impact', 'Ce que cela aurait changé'], ...(d.donnees?.examens ? [['janvier', 'La session de janvier']] : []), ...(d.donnees?.examens?.deplacements?.length ? [['deplacements', 'Les déplacements d’examens']] : []), ['stats', 'Les statistiques'], ['simuler', 'Le simulateur']].map(([v, l]) => (
              <button key={v} type="button" role="tab" aria-selected={vueVue === v} onClick={() => setVue(v)} className={vueVue === v ? 'onglet-page onglet-page-actif' : 'onglet-page'}>{l}</button>))}
          </div>
          {vueVue === 'plans' ? <PlansCampus D={d.donnees} locaux={fichesLocaux} />
            : vueVue === 'horaire' ? <HoraireCampus jeton={jeton} code={codeOk} donnees={d.donnees} onDonnees={x => setD(y => ({ ...y, donnees: x }))} />
            : vueVue === 'proposition' ? <PropositionHelb attribution={d.attribution} donnees={d.donnees} envoyer={envoyer} />
            : vueVue === 'impact' ? <ImpactQ1 donnees={d.donnees} />
            : vueVue === 'janvier' ? <SessionJanvier donnees={d.donnees} />
            : vueVue === 'deplacements' ? <HoraireSurMesure donnees={d.donnees} jeton={jeton} code={codeOk} onDonnees={x => setD(y => ({ ...y, donnees: x }))} />
            : vueVue === 'stats' ? <StatsSalles donnees={d.donnees} />
            : <SimulateurSalles donnees={d.donnees} />}
        </>); })()}
      </main>
      <footer className="max-w-7xl mx-auto px-4 pb-8 pt-2 text-mention text-slate-400">
        Un outil commun de l’Institut Ilya Prigogine et de la HELB Ilya Prigogine, calculé par Lucie. Lien personnel : ne le transférez pas.
      </footer>
    </div>
  );
}
