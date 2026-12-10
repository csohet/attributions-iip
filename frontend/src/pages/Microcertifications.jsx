// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE MODULE DES MICROCERTIFICATIONS — du besoin du terrain à l'attestation, sur la démarche du kit de la FeLSI.
 * Trois faces : mes microcertifications (chacune se conduit pas à pas, en neuf étapes), le catalogue des dossiers
 * pédagogiques (et son moteur), le kit (le guide de la démarche). Design Campus aux bleus de la FeLSI.
 */
import { useCallback, useEffect, useState, lazy, Suspense } from 'react';
import { IconPlus, IconArrowLeft, IconTrash, IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { passeRole } from '../lib/droits.js';
import { informer, demander, saisir } from '../lib/dialogue.jsx';
import { FicheDossier, MotsCles } from '../components/DossiersFwb.jsx';
import Microcertification from '../components/Microcertification.jsx';
import { ReglagesInstance } from '../components/MicroCircuit.jsx';
import Dispositif from '../components/MicroDispositif.jsx';
import Convertisseur from '../components/MicroConvertisseur.jsx';

/** LE LIEN POUR LA FeLSI : un lien secret et un code ouvrent le modèle en lecture, sans compte Lucie. Le lien ne se montre qu'à sa
 *  création (la base n'en garde que l'empreinte) ; un nouveau lien remplace l'ancien. */
function LienFelsi({ projetId }) {
  const [etat, setEtat] = useState(undefined);
  const [cree, setCree] = useState(null);
  const base = `/api/dossiers-fwb/projets/${projetId}/lien`;
  const lire = () => fetch(base, { headers: authHeaders() }).then(r => r.json()).then(setEtat).catch(() => setEtat(null));
  useEffect(() => { lire(); }, [projetId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const creer = async () => {
    const code = await saisir({ titre: 'Le code d’accès', message: `Choisissez le code qui ouvrira le modèle sur la page ${window.location.origin}/microcertification (six caractères au moins). Communiquez-le à part, par téléphone ou dans un autre message. Un nouveau code remplace l’ancien.`, obligatoire: true, confirmer: 'Poser le code' });
    if (!code) return;
    const r = await fetch(base, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return informer(`❌ ${j.error || 'Le code n’a pas été posé.'}`);
    setCree(code); lire();
  };
  const revoquer = async () => {
    if (!(await demander('Révoquer le code ? Il cessera aussitôt d’ouvrir le modèle.'))) return;
    await fetch(base, { method: 'DELETE', headers: authHeaders() }); setCree(null); lire();
  };
  if (etat === undefined) return null;
  return <div className="f-bloc angle">
    <div className="f-tete"><div className="flex-1"><div className="tt">L’accès pour la FeLSI</div>
      <div className="ss">La page <b>{window.location.origin}/microcertification</b> et un code ouvrent ce modèle en lecture, sans compte Lucie — pour le Président et l’équipe de la FeLSI.</div></div>
      <button className="f-btn fort" onClick={creer}>{etat ? 'Nouveau code' : 'Poser le code'}</button>
      {etat && <button className="f-btn" onClick={revoquer}>Révoquer</button>}</div>
    <div className="f-corps text-sm space-y-2">
      {cree && <div className="f-condition"><span><b>À communiquer</b> : la page <code className="select-all">{window.location.origin}/microcertification</code> et le code <code className="select-all">{cree}</code> (il ne s’affichera plus).</span></div>}
      {etat ? <p>Code actif, posé le {String(etat.cree_le || '').slice(0, 10).split('-').reverse().join('/')} par {etat.cree_par || '—'} · ouvert {etat.acces} fois{etat.dernier_acces ? `, la dernière le ${String(etat.dernier_acces).slice(0, 10).split('-').reverse().join('/')}` : ''}.</p>
        : <p className="text-slate-500">Aucun code actif : la page ne s’ouvre pas.</p>}
    </div>
  </div>;
}
import '../components/felsi.css';
import '../components/campus.css';

const DossiersFwb = lazy(() => import('../components/DossiersFwb.jsx'));

async function appel(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}
const date = d => (d ? new Date(d.replace(' ', 'T') + (d.length <= 19 ? 'Z' : '')).toLocaleDateString('fr-BE') : '');
export const PHASE = n => (n <= 4 ? 1 : n <= 6 ? 2 : 3);

export function Hero({ titre, sous, kicker = 'Réseau FeLSI · kit opérationnel' }) {
  return <div className="f-hero">
    <img src="/felsi/logo-blanc.png" alt="FeLSI" />
    <div className="relative"><div className="k">{kicker}</div><div className="t">{titre}</div><div className="trait" /><div className="s">{sous}</div></div>
  </div>;
}

const PHASE_NOM = { 1: 'Conception', 2: 'Validation', 3: 'Mise en œuvre et délivrance' };
function CarteEtape({ e }) {
  return <div className="f-bloc flex flex-col h-full" style={e.optionnelle ? { borderStyle: 'dashed' } : null}>
    <div className="f-tete"><span className="f-pastille" style={{ background: e.phase === 1 ? 'var(--f-ciel)' : e.phase === 2 ? 'var(--f-bleu)' : 'var(--f-nuit)' }}>{e.n}</span>
      <div className="tt">{e.titre}{e.optionnelle && <span className="ss"> — seulement si aucun dossier n’existe</span>}</div></div>
    <div className="f-corps text-sm flex-1"><div><b>Qui ?</b> {e.qui}</div><ul className="list-disc pl-5 my-1">{e.quoi.map((q, i) => <li key={i}>{q}</li>)}</ul></div>
    <div className="f-condition" style={{ padding: '10px 16px' }}><span><b>Condition</b> — {e.condition}</span></div>
  </div>;
}

export function LeKit({ etapes }) {
  return <div className="space-y-5">
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {[['L’établissement certifie', 'L’établissement d’enseignement pour adultes est l’organisme certificateur. Le partenaire de formation co-organise : il n’est pas certificateur.'],
        ['Des UE capitalisables', 'La microcertification s’appuie sur des unités d’enseignement du cadre réglementaire, construites en acquis d’apprentissage évaluables.'],
        ['Les ECTS mesurent', 'La charge de travail globale : 1 ECTS ≈ 30 heures. Au plus 9 crédits, le plus souvent 2 à 4. En secondaire : le volume horaire.']]
        .map(([t, x]) => <div key={t} className="f-bloc angle"><div className="f-corps"><div className="font-extrabold mb-1" style={{ color: 'var(--f-nuit)' }}>{t}</div><div className="text-sm text-slate-600">{x}</div></div></div>)}
    </div>
    <div className="f-h">La démarche en neuf étapes</div>
    {/* Les cartes se rangent en grille, ligne par ligne : toutes de la même taille ; la condition fait une bande au bas de chacune. */}
    <div className="hidden lg:grid grid-cols-3 gap-x-4 gap-y-3" style={{ gridAutoRows: 'auto' }}>
      {[1, 2, 3].map(ph => <div key={ph} className="f-kicker self-end">Phase {ph} · {PHASE_NOM[ph]}</div>)}
    </div>
    <div className="hidden lg:grid grid-cols-3 gap-4" style={{ gridAutoRows: '1fr' }}>
      {Array.from({ length: Math.max(...[1, 2, 3].map(ph => etapes.filter(e => e.phase === ph).length)) }, (_, r) => [1, 2, 3].map(ph => {
        const e = etapes.filter(x => x.phase === ph)[r];
        return e ? <CarteEtape key={e.n} e={e} /> : <div key={`v${ph}-${r}`} />;
      }))}
    </div>
    <div className="lg:hidden space-y-3">
      {[1, 2, 3].map(ph => <div key={ph} className="space-y-3"><div className="f-kicker">Phase {ph} · {PHASE_NOM[ph]}</div>
        {etapes.filter(e => e.phase === ph).map(e => <CarteEtape key={e.n} e={e} />)}</div>)}
    </div>
    <div className="f-h">Trois réflexes</div>
    <div className="f-kit text-sm">1. L’établissement certifie, le partenaire co-organise. &nbsp; 2. La convention est signée avant tout engagement. &nbsp; 3. Chaque attestation porte les onze éléments européens.</div>
  </div>;
}

export default function Microcertifications({ felsi = false } = {}) {
  const [face, setFace] = useState(() => new URLSearchParams(window.location.search).get('face') || 'mc');
  const [donnees, setDonnees] = useState(null);
  const [choisi, setChoisi] = useState(null);
  const [projet, setProjet] = useState(null);
  const [ouvert, setOuvert] = useState(null);
  const direction = passeRole('admin') || felsi;
  const instance = passeRole('admin') && !felsi;   // les réglages de l'instance : la direction de l'IIP, pas l'accès par code
  const [reglages, setReglages] = useState(null);
  const [voirReglages, setVoirReglages] = useState(false);
  useEffect(() => { appel('/api/dossiers-fwb/micro/reglages').then(setReglages).catch(() => {}); }, [voirReglages]);
  const lire = useCallback(() => appel('/api/dossiers-fwb/micro').then(setDonnees).catch(e => informer(`❌ ${e.message}`)), []);
  useEffect(() => { lire(); }, [lire]);
  useEffect(() => {
    if (!choisi) { setProjet(null); return; }
    appel(`/api/dossiers-fwb/projets/${choisi}`).then(setProjet).catch(e => informer(`❌ ${e.message}`));
  }, [choisi]);

  const nouvelle = async () => {
    const nom = await saisir({ titre: 'Nouvelle microcertification', message: 'Son intitulé (il se précise ensuite) :', obligatoire: true, confirmer: 'Créer' });
    if (!nom?.trim()) return;
    try { const p = await appel('/api/dossiers-fwb/projets', { method: 'POST', body: JSON.stringify({ nom: nom.trim(), nature: 'micro' }) }); await lire(); setChoisi(p.id); }
    catch (e) { informer(`❌ ${e.message}`); }
  };
  const supprimer = async () => {
    if (!(await demander(`Supprimer la microcertification « ${projet.nom} » ? Ses saisies et ses coches disparaissent ; le journal reste.`))) return;
    try { await appel(`/api/dossiers-fwb/projets/${projet.id}`, { method: 'DELETE' }); setChoisi(null); lire(); } catch (e) { informer(`❌ ${e.message}`); }
  };
  const renommer = async () => {
    const nom = await saisir({ titre: 'Renommer', message: 'Nouvel intitulé :', valeur: projet.nom, obligatoire: true });
    if (!nom?.trim() || nom.trim() === projet.nom) return;
    try { setProjet(await appel(`/api/dossiers-fwb/projets/${projet.id}`, { method: 'PUT', body: JSON.stringify({ nom: nom.trim() }) })); lire(); } catch (e) { informer(`❌ ${e.message}`); }
  };

  const fiche = ouvert && <FicheDossier id={ouvert} onOuvrir={setOuvert} onFermer={() => setOuvert(null)} onImporter={() => {}} onCle={() => {}} />;

  const estModele = !!donnees?.liste?.find(x => x.id === choisi)?.modele;
  if (choisi && projet) return (
    <div className="felsi space-y-5">
      <div className="f-hero" style={{ padding: '18px 26px' }}>
        <img src="/felsi/logo-blanc.png" alt="FeLSI" style={{ height: 48 }} />
        <div className="relative flex-1 min-w-0"><div className="k">{estModele ? 'Le modèle · une microcertification de bout en bout' : 'Microcertification · Réseau FeLSI'}</div>
          <div className="t" style={{ fontSize: 24 }}>{projet.nom}</div>
          <div className="s">{estModele ? 'Les neuf étapes du kit franchies, des apprenants fictifs évalués, leurs attestations et Suppléments Europass en spécimen' : `créée par ${projet.cree_par || '—'} le ${date(projet.cree_le)}`}</div></div>
        <div className="relative flex gap-2">
          <button className="f-btn" onClick={() => { setChoisi(null); lire(); }}><IconArrowLeft size={15} /> Mes microcertifications</button>
          {direction && !(felsi && estModele) && <button className="f-btn" onClick={renommer}>Renommer</button>}
          {direction && !estModele && <button className="f-btn" onClick={supprimer} aria-label="Supprimer"><IconTrash size={15} /></button>}
        </div>
      </div>
      {estModele && direction && !felsi && <LienFelsi projetId={projet.id} />}
      {estModele && <div className="f-condition"><span><b>Le modèle se parcourt de bout en bout</b> : chaque étape montre ce qui a été écrit, coché et produit. {felsi ? 'Il se consulte en lecture ; « Nouvelle microcertification » permet d’en créer une à vous, pour essayer.' : 'La direction le corrige ici, comme toute microcertification ; la FeLSI le lit par la page /microcertification et son code, en lecture.'} Les apprenants sont fictifs ; leurs attestations restent des spécimens, sans valeur et absentes du registre des pièces authentiques.</span></div>}
      {felsi && !estModele && <div className="f-condition"><span><b>Votre microcertification d’essai</b> : tout s’y enregistre comme dans un établissement ; ses attestations restent des spécimens, avec une signature et un cachet inventés, et rien n’est envoyé.</span></div>}
      <Microcertification reglages={reglages} projet={projet} onProjet={p => { setProjet(p); lire(); }} lecture={!direction || (felsi && estModele)} onOuvrir={setOuvert} MotsCles={MotsCles} />
      {fiche}
    </div>);

  return (
    <div className="felsi">
      <Hero titre="Microcertifications" sous="Du besoin du terrain à l’attestation : la démarche, les documents et les repères pour créer une microcertification dans un établissement d’enseignement pour adultes." />
      <div className="f-onglets">
        {[['mc', 'Mes microcertifications'], ['catalogue', 'Les dossiers pédagogiques'], ['kit', 'Le kit : la démarche'], ['offre', 'L’offre convertible'], ['dispositif', 'Le dispositif : trois blocs et les questions']].map(([k, l]) => (
          <button key={k} type="button" className={face === k ? 'on' : ''} onClick={() => setFace(k)}>{l}</button>))}
      </div>

      {face === 'mc' && <div className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex-1 text-sm text-slate-600">Chaque microcertification se conduit pas à pas : le besoin du partenaire, la recherche des UE, la convention, la validation, jusqu’à l’attestation.</div>
          <button className="f-btn" onClick={() => setVoirReglages(true)}><IconAdjustmentsHorizontal size={15} /> Réglages de l’instance</button>
          {direction && <button className="f-btn fort" onClick={nouvelle}><IconPlus size={15} /> Nouvelle microcertification</button>}
        </div>
        {!donnees ? <p className="text-sm text-slate-400">Chargement…</p>
          : !donnees.liste.length ? <div className="f-kit">Aucune microcertification encore. « Nouvelle microcertification » ouvre l’étape 1 : la demande du partenaire.</div>
          : <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3">{donnees.liste.map(x => (
            <button key={x.id} type="button" className={`f-carte-mc${x.modele ? ' modele' : ''}`} onClick={() => setChoisi(x.id)}>
              <div className="f-kicker">{x.modele ? 'Le modèle · à voir de bout en bout' : x.courante ? `Étape ${x.courante} · phase ${PHASE(x.courante)}` : 'Toutes les étapes franchies'}</div>
              <div className="text-lg font-extrabold" style={{ color: 'var(--f-nuit)' }}>{x.nom}</div>
              <div className="text-sm text-slate-500">{x.modele ? 'De la demande du partenaire aux attestations et au Supplément Europass' : `${x.partenaire || 'partenaire à préciser'} · ${x.dossiers} UE · modifiée le ${date(x.maj_le)}`}</div>
              {!x.modele && x.circuit && <div className="mt-1"><span className={`f-pastille ${x.etat === 'validee' ? 'v' : ['refusee', 'renvoyee'].includes(x.etat) ? 'o' : 'g'}`}>{x.circuit.toLowerCase()}</span></div>}
              <div className="f-barre">{Array.from({ length: 9 }, (_, i) => <i key={i} className={x.franchies.includes(i + 1) ? `p${PHASE(i + 1)}` : ''} />)}</div>
            </button>))}</div>}
      </div>}

      {face === 'catalogue' && <Suspense fallback={<p className="text-sm text-slate-400">Chargement…</p>}><DossiersFwb /></Suspense>}
      {face === 'kit' && donnees && <LeKit etapes={donnees.etapes} />}
      {face === 'dispositif' && <Dispositif onFace={setFace} />}
      {face === 'offre' && <Convertisseur onCreee={async id => { await lire(); setFace('mc'); setChoisi(id); }} />}
      {fiche}
      {voirReglages && <ReglagesInstance lecture={!instance} onFermer={() => setVoirReglages(false)} />}
    </div>
  );
}
