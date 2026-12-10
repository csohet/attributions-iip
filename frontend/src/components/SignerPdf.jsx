// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * SIGNER ET AUTHENTIFIER UN PDF fait hors de Lucie : la signature du directeur sous fac-similé, un QR de
 * vérification et l'inscription au registre des pièces. Réservé à la direction.
 */
import { useState } from 'react';
import { IconSignature } from '@tabler/icons-react';
import { authHeaders, getUser } from '../lib/api.js';
import { EnteteCarte, Btn } from './ui.jsx';

const enBase64 = fichier => new Promise((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] || '');
  r.onerror = () => ko(new Error('Lecture du fichier impossible.'));
  r.readAsDataURL(fichier);
});

export default function SignerPdf() {
  const [fichiers, setFichiers] = useState([]);
  const [nature, setNature] = useState('');
  const [objet, setObjet] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [faits, setFaits] = useState([]);
  if (!['admin', 'directeur'].includes(getUser()?.role)) return null;

  const signerUn = async fichier => {
      const pdf = await enBase64(fichier);
      const r = await fetch('/api/envois/authentifier-pdf', {
        method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdf, nom: fichier.name, nature: nature.trim(), objet: objet.trim() }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const reference = r.headers.get('X-Reference');
      const nom = (r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || `signe_${reference}.pdf`;
      return { reference, nom, blob: await r.blob() };
  };
  const telecharger = (blob, nom) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const signer = async () => {
    setEnCours(true); setErreur(null); setFaits([]);
    const signes = [];
    for (const f of fichiers) {
      try {
        const r = await signerUn(f);
        signes.push(r);
        setFaits(l => [...l, { reference: r.reference, nom: r.nom }]);
      } catch (e) {
        setFaits(l => [...l, { echec: e.message, nom: f.name }]);
      }
    }
    try {
      if (signes.length === 1) telecharger(signes[0].blob, signes[0].nom);
      else if (signes.length > 1) {
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        signes.forEach(x => zip.file(x.nom, x.blob));
        telecharger(await zip.generateAsync({ type: 'blob' }), `PDF_signes_${new Date().toISOString().slice(0, 10)}.zip`);
      }
    } catch (e) { setErreur(e.message); } finally { setEnCours(false); }
  };

  return (
    <div className="carte p-4 space-y-3">
      <EnteteCarte icone={IconSignature} titre="Signer et authentifier un PDF"
        sous="Pour un document fait hors de Lucie : votre signature sous fac-similé, un QR qui mène à la vérification publique, et l’inscription au registre des pièces. La signature se pose sur le mot LUCIE-SIGNATURE s’il figure dans le PDF, sinon sous le dernier texte, ou sur une page ajoutée." />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-second text-slate-500 sm:col-span-2">PDF à signer (un ou plusieurs)
          <input type="file" multiple accept="application/pdf,.pdf" className="controle block w-full mt-1" onChange={e => { setFichiers([...(e.target.files || [])]); setFaits([]); }} /></label>
        <label className="text-second text-slate-500">Nature (vide : le titre de chaque PDF)
          <input className="controle block w-full mt-1" value={nature} onChange={e => setNature(e.target.value)} placeholder="Demande d’avis au délégué à la protection des données" /></label>
        <label className="text-second text-slate-500">Objet (facultatif)
          <input className="controle block w-full mt-1" value={objet} onChange={e => setObjet(e.target.value)} placeholder="Fiches de traitement et durées de conservation" /></label>
      </div>
      <div className="flex items-center gap-3">
        <Btn variant="primary" icon={IconSignature} disabled={!fichiers.length || enCours} onClick={signer}>
          {enCours ? `Signature… ${faits.length}/${fichiers.length}` : fichiers.length > 1 ? `Signer les ${fichiers.length} PDF (un seul zip)` : 'Signer et télécharger'}</Btn>
      </div>
      {faits.length > 0 && <ul className="text-second text-slate-600 space-y-0.5">{faits.map(f => f.echec
        ? <li key={f.nom} data-etat="corriger" className="bloc-etat px-2 py-1">Non signé — {f.nom} : {f.echec}</li>
        : <li key={f.reference}>Réf. <b>{f.reference}</b> — {f.nom}</li>)}</ul>}
      {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2">{erreur}</div>}
    </div>
  );
}
