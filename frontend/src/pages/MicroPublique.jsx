// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA PAGE PUBLIQUE DU MODÈLE DE MICROCERTIFICATION : `/microcertification/<jeton>`, pour le réseau FeLSI, sans compte Lucie.
 * Le jeton et le code font foi ; les écrans sont ceux du guide de Lucie, en lecture, et ne lisent que la porte publique.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { poserCodeAcces } from '../lib/api.js';
import { useParams } from 'react-router-dom';
import Microcertification from '../components/Microcertification.jsx';
import { poserLienPublic } from '../lib/microAppel.js';
import { Hero, LeKit, PHASE } from './Microcertifications.jsx';
import { IconArrowLeft } from '@tabler/icons-react';
import '../components/campus.css';
import '../components/felsi.css';

/* LA PAGE /microcertification : le code d'accès ouvre Microcertifications tel quel — les trois onglets, le modèle en lecture,
   et ses propres microcertifications d'essai. */
const MicrocertificationsPage = lazy(() => import('./Microcertifications.jsx'));
function MicroParCode() {
  const [code, setCode] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const [message, setMessage] = useState(null);
  const essayer = c => fetch('/api/dossiers-fwb/micro', { headers: { 'X-Code-Acces': c } }).then(async r => {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { try { sessionStorage.removeItem('micro.code'); } catch { /* */ } setMessage(j.error || 'Ce code n’est pas le bon.'); return; }
    try { sessionStorage.setItem('micro.code', c); } catch { /* */ }
    poserCodeAcces(c); setOuvert(true);
  }).catch(() => setMessage('Le serveur ne répond pas.'));
  useEffect(() => { let c = ''; try { c = sessionStorage.getItem('micro.code') || ''; } catch { /* */ } if (c) essayer(c); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="min-h-screen" style={{ background: '#F4F7FB' }}>
    <div className="max-w-[1500px] mx-auto px-4 py-6 space-y-5">
      {ouvert ? <Suspense fallback={<p className="text-sm text-slate-500">Chargement…</p>}><MicrocertificationsPage felsi /></Suspense>
        : <div className="felsi space-y-5">
          <Hero titre="Microcertifications" sous="Du besoin du terrain à l’attestation : la démarche, les documents et les repères pour créer une microcertification dans un établissement d’enseignement pour adultes." />
          <form className="f-bloc max-w-md mx-auto" onSubmit={e => { e.preventDefault(); setMessage(null); essayer(code.trim()); }}>
            <div className="f-tete"><div className="flex-1"><div className="tt">Code d’accès</div><div className="ss">Il vous a été communiqué par l’Institut Ilya Prigogine.</div></div></div>
            <div className="f-corps space-y-3">
              <label className="f-champ"><span>Code</span><input autoFocus autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>
              {message && <p className="text-sm" style={{ color: '#9D4A38' }}>{message}</p>}
              <button type="submit" className="f-btn fort" disabled={!code.trim()}>Entrer</button>
            </div>
          </form>
        </div>}
      <p className="text-xs text-slate-400 text-center pt-4">Lucie © Charles Sohet — tous droits réservés · version adaptée à l’Institut Ilya Prigogine</p>
    </div>
  </div>;
}

export default function MicroPublique() {
  const { jeton: j0 } = useParams();
  return j0 ? <MicroParLien /> : <MicroParCode />;
}

function MicroParLien() {
  const { jeton: j } = useParams();
  const jeton = j || 'code';   // /microcertification : le code seul ouvre le modèle
  const cle = `micro.code.${jeton}`;
  const [projet, setProjet] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [demande, setDemande] = useState(null);
  const [code, setCode] = useState('');
  const [accueil, setAccueil] = useState(null);
  const [face, setFace] = useState('mc');
  const [ouvert, setOuvert] = useState(false);
  const charger = c => {
    fetch(`/api/dossiers-fwb/public/${encodeURIComponent(jeton || '')}`, { headers: c ? { 'X-Code-Acces': c } : {} })
      .then(async r => {
        const j = await r.json().catch(() => ({}));
        if (j.code_requis) { try { sessionStorage.removeItem(cle); } catch { /* */ } setDemande({ message: c ? j.error : null }); return; }
        if (!r.ok) { setErreur(j.error || 'Ce lien n’est pas valable.'); return; }
        try { sessionStorage.setItem(cle, c); } catch { /* */ }
        poserLienPublic({ jeton, code: c }); setDemande(null); setProjet(j);
        fetch(`/api/dossiers-fwb/public/${encodeURIComponent(jeton)}/accueil`, { headers: { 'X-Code-Acces': c } }).then(r => r.json()).then(setAccueil).catch(() => setAccueil({ liste: [], etapes: [] }));
      }).catch(() => setErreur('Le serveur ne répond pas.'));
  };
  useEffect(() => { let c = ''; try { c = sessionStorage.getItem(cle) || ''; } catch { /* */ } charger(c); }, [jeton]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="felsi min-h-screen" style={{ background: '#F4F7FB' }}>
      <div className="max-w-[1400px] mx-auto px-4 py-6 space-y-5">
        {!(projet && ouvert) && <Hero titre="Microcertifications" sous="Du besoin du terrain à l’attestation : la démarche, les documents et les repères pour créer une microcertification dans un établissement d’enseignement pour adultes." />}
        {erreur && <div className="f-condition"><span>{erreur}</span></div>}
        {demande && <form className="f-bloc max-w-md mx-auto" onSubmit={e => { e.preventDefault(); charger(code.trim()); }}>
          <div className="f-tete"><div className="flex-1"><div className="tt">Code d’accès</div><div className="ss">Il vous a été communiqué par l’Institut Ilya Prigogine.</div></div></div>
          <div className="f-corps space-y-3">
            <label className="f-champ"><span>Code</span><input autoFocus autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>
            {demande.message && <p className="text-sm" style={{ color: '#9D4A38' }}>{demande.message}</p>}
            <button type="submit" className="f-btn fort" disabled={!code.trim()}>Entrer</button>
          </div>
        </form>}
        {!erreur && !demande && !projet && <p className="text-sm text-slate-500">Chargement…</p>}
        {projet && !ouvert && <>
          <div className="f-onglets">
            {[['mc', 'Les microcertifications'], ['kit', 'Le kit : la démarche']].map(([k, l]) => (
              <button key={k} type="button" className={face === k ? 'on' : ''} onClick={() => setFace(k)}>{l}</button>))}
          </div>
          {face === 'mc' && <div className="space-y-4">
            <div className="text-sm text-slate-600">Chaque microcertification se conduit pas à pas : le besoin du partenaire, la recherche des UE, la convention, la validation, jusqu’à l’attestation. Le modèle ci-dessous les montre toutes, de bout en bout.</div>
            <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3">{(accueil?.liste?.length ? accueil.liste : [{ id: projet.id, nom: projet.nom, modele: 1, franchies: [] }]).map(x => (
              <button key={x.id} type="button" className="f-carte-mc modele" onClick={() => setOuvert(true)}>
                <div className="f-kicker">Le modèle · à voir de bout en bout</div>
                <div className="text-lg font-extrabold" style={{ color: 'var(--f-nuit)' }}>{x.nom}</div>
                <div className="text-sm text-slate-500">De la demande du partenaire aux attestations et au Supplément Europass</div>
                <div className="f-barre">{Array.from({ length: 9 }, (_, i) => <i key={i} className={(x.franchies || []).includes(i + 1) ? `p${PHASE(i + 1)}` : ''} />)}</div>
              </button>))}</div>
          </div>}
          {face === 'kit' && (accueil ? <LeKit etapes={accueil.etapes || []} /> : <p className="text-sm text-slate-500">Chargement…</p>)}
        </>}
        {projet && ouvert && <>
          <div className="f-hero" style={{ padding: '18px 26px' }}>
            <img src="/felsi/logo-blanc.png" alt="FeLSI" style={{ height: 48 }} />
            <div className="relative flex-1 min-w-0"><div className="k">Le modèle · une microcertification de bout en bout</div>
              <div className="t" style={{ fontSize: 24 }}>{projet.nom}</div>
              <div className="s">Les neuf étapes du kit franchies, des apprenants fictifs évalués, leurs attestations et Suppléments Europass en spécimen</div></div>
            <div className="relative"><button className="f-btn" onClick={() => setOuvert(false)}><IconArrowLeft size={15} /> Microcertifications</button></div>
          </div>
          <div className="f-condition"><span><b>À parcourir étape par étape</b> : la frise en tête mène à chacune des neuf étapes du kit ; chacune montre ce qui a été écrit, vérifié et produit. Les apprenants sont fictifs ; les attestations sont des spécimens.</span></div>
          <Microcertification projet={projet} onProjet={() => {}} lecture onOuvrir={() => {}} />
        </>}
        <p className="text-xs text-slate-400 text-center pt-4">Lucie © Charles Sohet — tous droits réservés · version adaptée à l’Institut Ilya Prigogine</p>
      </div>
    </div>
  );
}
