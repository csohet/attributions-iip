// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA PAGE PUBLIQUE DU MODÈLE DE MICROCERTIFICATION : `/microcertification/<jeton>`, pour le réseau FeLSI, sans compte Lucie.
 * Le jeton et le code font foi ; les écrans sont ceux du guide de Lucie, en lecture, et ne lisent que la porte publique.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Microcertification from '../components/Microcertification.jsx';
import { poserLienPublic } from '../lib/microAppel.js';
import '../components/campus.css';
import '../components/felsi.css';

export default function MicroPublique() {
  const { jeton: j } = useParams();
  const jeton = j || 'code';   // /microcertification : le code seul ouvre le modèle
  const cle = `micro.code.${jeton}`;
  const [projet, setProjet] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [demande, setDemande] = useState(null);
  const [code, setCode] = useState('');
  const charger = c => {
    fetch(`/api/dossiers-fwb/public/${encodeURIComponent(jeton || '')}`, { headers: c ? { 'X-Code-Acces': c } : {} })
      .then(async r => {
        const j = await r.json().catch(() => ({}));
        if (j.code_requis) { try { sessionStorage.removeItem(cle); } catch { /* */ } setDemande({ message: c ? j.error : null }); return; }
        if (!r.ok) { setErreur(j.error || 'Ce lien n’est pas valable.'); return; }
        try { sessionStorage.setItem(cle, c); } catch { /* */ }
        poserLienPublic({ jeton, code: c }); setDemande(null); setProjet(j);
      }).catch(() => setErreur('Le serveur ne répond pas.'));
  };
  useEffect(() => { let c = ''; try { c = sessionStorage.getItem(cle) || ''; } catch { /* */ } charger(c); }, [jeton]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="felsi min-h-screen" style={{ background: '#F4F7FB' }}>
      <div className="max-w-[1400px] mx-auto px-4 py-6 space-y-5">
        <div className="f-hero" style={{ padding: '22px 28px' }}>
          <img src="/felsi/logo-blanc.png" alt="FeLSI" style={{ height: 54 }} />
          <div className="relative flex-1 min-w-0">
            <div className="k">Réseau FeLSI · Microcertifications</div>
            <div className="t" style={{ fontSize: 26 }}>{projet ? `Le modèle : ${projet.nom}` : 'Le modèle'}</div>
            <div className="s">Une microcertification parcourue de bout en bout, selon le kit opérationnel : de la demande du partenaire à l’attestation et au Supplément Europass. Construite dans Lucie, l’outil de l’Institut Ilya Prigogine.</div>
          </div>
        </div>
        {erreur && <div className="f-condition"><span>{erreur}</span></div>}
        {demande && <form className="f-bloc max-w-md mx-auto" onSubmit={e => { e.preventDefault(); charger(code.trim()); }}>
          <div className="f-tete"><div className="flex-1"><div className="tt">Code d’accès</div><div className="ss">Il vous a été communiqué par l’Institut Ilya Prigogine.</div></div></div>
          <div className="f-corps space-y-3">
            <label className="f-champ"><span>Code</span><input autoFocus autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>
            {demande.message && <p className="text-sm" style={{ color: '#9D4A38' }}>{demande.message}</p>}
            <button type="submit" className="f-btn fort" disabled={!code.trim()}>Ouvrir le modèle</button>
          </div>
        </form>}
        {!erreur && !demande && !projet && <p className="text-sm text-slate-500">Chargement…</p>}
        {projet && <>
          <div className="f-condition"><span><b>À parcourir étape par étape</b> : la frise en tête mène à chacune des neuf étapes du kit ; chacune montre ce qui a été écrit, vérifié et produit. Les apprenants sont fictifs ; les attestations sont des spécimens.</span></div>
          <Microcertification projet={projet} onProjet={() => {}} lecture onOuvrir={() => {}} />
        </>}
        <p className="text-xs text-slate-400 text-center pt-4">Lucie © Charles Sohet — tous droits réservés · version adaptée à l’Institut Ilya Prigogine</p>
      </div>
    </div>
  );
}
