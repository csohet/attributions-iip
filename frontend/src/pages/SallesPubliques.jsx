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
import StatsSalles from '../components/StatsSalles.jsx';
import HoraireCampus from '../components/HoraireCampus.jsx';
import OutilLocaux from '../components/OutilLocaux.jsx';
import PlansCampus from '../components/PlansCampus.jsx';
import { poserCorrections } from '../lib/plansCampus.js';
import '../components/campus.css';

const C = { marine: '#23406B', orange: '#EEA83B', ciel: '#4AA8DE', vert: '#6AA843', bleu: '#3C93CE', rouge: '#D2334A', violet: '#8E3A8F' };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(' ');
// Les couleurs de Lucie, pour cette page : le marine commun aux deux logos, l'orange pour ce qui attend, le rouge de la HELB pour
// ce qui déborde, le vert de la HELB pour ce qui va bien.
const THEME = {
  '--c-principal': C.marine, '--c-principal-rgb': hex(C.marine), '--e-principal-700': hex('#1A3152'), '--e-principal-400': hex('#5E7BA3'), '--e-principal-50': hex('#EEF2F8'),
  '--c-attente': C.orange, '--c-refuse': C.rouge, '--c-reussi': C.vert, '--c-disponible': C.bleu, '--c-titre': C.marine,
  '--page-fond': '#F6F8FB', background: '#F6F8FB',
};

function Tete({ nom }) {
  return (
    <header className="relative overflow-hidden bg-white border-b" style={{ borderColor: '#E3E8F0' }}>
      <div className="relative max-w-7xl mx-auto px-4 py-5 flex items-center gap-4">
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] font-semibold uppercase tracking-[.14em]" style={{ color: C.marine }}>Campus Erasme</div>
          <div className="text-[26px] font-extrabold" style={{ color: C.orange }}>Ilya Prigogine</div>
          <div className="text-[13px] text-slate-500 mt-0.5">Institut Ilya Prigogine · HELB Ilya Prigogine{nom ? ` — ${nom}` : ''}</div>
        </div>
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
  const [code, setCode] = useState('');
  const [codeOk, setCodeOk] = useState('');
  // LA PROPOSITION DE SALLES : quand l'IIP en a calculé une, elle s'ouvre d'abord ; le simulateur reste à côté.
  const [vue, setVue] = useState('plans');
  // Les fiches des locaux (rapprochements avec les plans), pour que le lien de la HELB voie les plans comme Lucie.
  const [fichesLocaux, setFichesLocaux] = useState([]);
  useEffect(() => {
    if (!d || d.droit === 'ecriture') return;
    fetch(`/api/simulateur-salles/public/${encodeURIComponent(jeton || '')}/locaux`, { headers: codeOk ? { 'X-Code-Acces': codeOk } : {} })
      .then(r => (r.ok ? r.json() : null)).then(j => { if (j?.locaux) { poserCorrections(j.plan_locaux); setFichesLocaux(j.locaux); } }).catch(() => {});
  }, [d?.droit, jeton, codeOk]);   // eslint-disable-line react-hooks/exhaustive-deps
<<<<<<< Updated upstream
  const [etape, setEtape] = useState('libre');   // le lien de l'ASBL : le module, sans sa Configuration (réservée à Lucie)
  // LE RAIL DU MODULE se pose sous l'en-tête de cette page (pas de barre de Lucie ici) ; il est rendu dans le corps du document.
  useEffect(() => {
    if (d?.droit !== 'ecriture') return undefined;
    const r = document.documentElement; r.style.setProperty('--barre-h', '6.75rem');
    return () => r.style.removeProperty('--barre-h');
  }, [d?.droit]);
=======
  const [modeOutil, setModeOutil] = useState('consulter');
  const [etape, setEtape] = useState('locaux');   // le lien de l'ASBL : l'outil en étapes
>>>>>>> Stashed changes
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
        if (j.code_requis) { try { sessionStorage.removeItem(cle); } catch { /* sans stockage */ } setDemandeCode({ message: c ? j.error : null }); return; }
        if (!r.ok) throw new Error(j.error || 'Ce lien ne s’ouvre pas.');
        if (c) { try { sessionStorage.setItem(cle, c); } catch { /* sans stockage */ } }
        setDemandeCode(null); setCodeOk(c || ''); setD(j);
      })
      .catch(e => setErreur(e.message));
  };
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
        {!erreur && !d && !demandeCode && <div className="text-second text-slate-500">Chargement…</div>}
        {d && d.droit === 'ecriture' && (<div className="gouttiere-rail space-y-4">
          <div id="rail-telephone" className="rail-telephone-place" />
          <div className="space-y-1">
            <h1 className="text-[22px] font-bold" style={{ color: C.marine }}>L’horaire des locaux du campus</h1>
<<<<<<< Updated upstream
            <p className="text-sm text-slate-600 max-w-3xl">Le rail à gauche : l’Horaire (besoins des cours, contrôle, proposition, retouches, validation et fichier pour Hyperplanning), les Locaux et les Statistiques. Rien n’est écrit dans Hyperplanning ; chaque changement porte votre nom.</p>
          </div>
          <OutilLocaux jeton={jeton} code={codeOk} donnees={d.donnees} onDonnees={x => setD(y => ({ ...y, donnees: x }))} etape={etape} setEtape={setEtape} />
        </div>)}
=======
            <p className="text-sm text-slate-600 max-w-3xl">« Consulter » : ce qui est libre, l’horaire d’une classe, l’agenda d’une salle, les bâtiments. « Préparer l’horaire » : les étapes, de la liste des locaux au fichier pour Hyperplanning. Rien n’est écrit dans Hyperplanning ; chaque changement porte votre nom.</p>
          </div>
          <OutilLocaux jeton={jeton} code={codeOk} donnees={d.donnees} onDonnees={x => setD(y => ({ ...y, donnees: x }))} etape={etape} setEtape={setEtape} mode={modeOutil} setMode={setModeOutil} />
        </>)}
>>>>>>> Stashed changes
        {d && d.droit !== 'ecriture' && (() => { const vueVue = vue === 'proposition' && !(d.attribution?.lignes?.length > 0) ? 'impact' : vue; return (<>
          <div className="space-y-1">
            <h1 className="text-[22px] font-bold" style={{ color: C.marine }}>Les salles du campus : qui occupe quoi, et comment mieux répartir</h1>
            <p className="text-sm text-slate-600 max-w-3xl">Choisissez un créneau : chaque salle de cours montre le cours qui l’occupe et son remplissage. Cliquez un cours, puis une
              autre salle, pour l’y déplacer ou échanger les deux ; ou laissez proposer une meilleure répartition. C’est une simulation : rien n’est modifié dans Hyperplanning.</p>
          </div>
          <div className="flex gap-5" role="tablist" aria-label="Proposition, impact ou simulateur">
            {[['plans', 'Les plans et ce qui est libre'], ['horaire', 'L’horaire du campus'], ...(d.attribution?.lignes?.length > 0 ? [['proposition', 'La proposition de salles']] : []), ['impact', 'Ce que cela aurait changé'], ...(d.donnees?.examens ? [['janvier', 'La session de janvier']] : []), ['stats', 'Les statistiques'], ['simuler', 'Le simulateur']].map(([v, l]) => (
              <button key={v} type="button" role="tab" aria-selected={vueVue === v} onClick={() => setVue(v)} className={vueVue === v ? 'onglet-page onglet-page-actif' : 'onglet-page'}>{l}</button>))}
          </div>
          {vueVue === 'plans' ? <PlansCampus D={d.donnees} locaux={fichesLocaux} />
            : vueVue === 'horaire' ? <HoraireCampus jeton={jeton} code={codeOk} donnees={d.donnees} onDonnees={x => setD(y => ({ ...y, donnees: x }))} />
            : vueVue === 'proposition' ? <PropositionHelb attribution={d.attribution} donnees={d.donnees} envoyer={envoyer} />
            : vueVue === 'impact' ? <ImpactQ1 donnees={d.donnees} />
            : vueVue === 'janvier' ? <SessionJanvier donnees={d.donnees} />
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
