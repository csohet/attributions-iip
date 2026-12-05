// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/* LES PROCÉDURES ET LES DÉCISIONS DE LA FWB DANS LE DOSSIER DE L'ÉTUDIANT (3.5.857, Charles : « un lien entre les procédures et le
   dossier des étudiants ; on doit pouvoir déposer les décisions reçues de la FWB »). Fiche → Dossier. Direction et secrétariat
   déposent et ouvrent ; la coordination de la section voit la liste et l'état. Serveur : routes/dossierEtudiant.js. */
import { useEffect, useState } from 'react';
import { IconGavel, IconFileUpload, IconExternalLink, IconFileText, IconTrash } from '@tabler/icons-react';
import { EnteteCarte, PastilleEtat, Fenetre } from './ui.jsx';
import { authHeaders } from '../lib/api.js';
import { saisir, demander } from '../lib/dialogue.jsx';

const jour = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const TYPE = { recours: 'Recours', disciplinaire: 'Procédure disciplinaire' };
const lireFichier = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(f); });

function Depot({ etudId, d, onFermer, onFait }) {
  const [nature, setNature] = useState('decision_fwb');
  const [titre, setTitre] = useState('');
  const [date, setDate] = useState(new Date().toLocaleDateString('sv-SE'));
  const [dossier, setDossier] = useState('');
  const [fichier, setFichier] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [encours, setEncours] = useState(false);
  async function deposer() {
    if (!fichier) { setErreur('Choisissez le fichier (PDF, JPEG ou PNG).'); return; }
    setEncours(true); setErreur(null);
    try {
      const r = await fetch(`/api/dossier-etudiant/${etudId}/document`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ nature, titre, date, dossier_id: dossier || null, nom: fichier.name, fichier: await lireFichier(fichier) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      onFait();
    } catch (e) { setErreur(e.message); } finally { setEncours(false); }
  }
  return (
    <Fenetre icone={IconFileUpload} titre="Déposer une pièce reçue" sous="Une décision ou un courrier de la FWB, de la Commission de recours, de l’inspection…" onFermer={onFermer}
      pied={<><span className="text-second" style={{ color: 'var(--c-refuse)' }}>{erreur}</span>
        <button type="button" className="bouton bouton-fort" disabled={encours} onClick={deposer}>{encours ? 'Dépôt…' : 'Déposer'}</button></>}>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label className="col-span-2">Nature
          <select className="controle w-full" value={nature} onChange={e => setNature(e.target.value)}>
            {Object.entries(d.natures).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
        <label className="col-span-2">Intitulé (facultatif)
          <input className="controle w-full" value={titre} onChange={e => setTitre(e.target.value)} placeholder={d.natures[nature]} /></label>
        <label>Date de la pièce
          <input type="date" className="controle w-full" value={date} onChange={e => setDate(e.target.value)} /></label>
        <label>Rattacher à
          <select className="controle w-full" value={dossier} onChange={e => setDossier(e.target.value)}>
            <option value="">Le dossier de l’étudiant</option>
            {d.procedures.map(p => <option key={p.id} value={p.id}>{TYPE[p.type] || p.type}{p.ue_num ? ` — UE ${p.ue_num}` : ''} ({p.annee_scolaire})</option>)}
          </select></label>
        <label className="col-span-2">Fichier (PDF, JPEG ou PNG, 20 Mo au plus)
          <input type="file" accept="application/pdf,image/jpeg,image/png" className="block mt-1" onChange={e => setFichier(e.target.files?.[0] || null)} /></label>
      </div>
    </Fenetre>
  );
}

export default function ProceduresDossier({ etudId }) {
  const [d, setD] = useState(null);
  const [depot, setDepot] = useState(false);
  const [erreur, setErreur] = useState(null);
  const charger = () => fetch(`/api/dossier-etudiant/${etudId}`, { headers: authHeaders() })
    .then(r => (r.ok ? r.json() : r.status === 403 ? null : Promise.reject(new Error(`Erreur ${r.status}`)))).then(setD).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, [etudId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (erreur) return <p className="text-second" style={{ color: 'var(--c-refuse)' }}>{erreur}</p>;
  if (!d) return null;
  async function ouvrir(genre, id) {
    const r = await fetch(`/api/dossier-etudiant/piece/${genre}/${id}`, { headers: authHeaders() });
    if (!r.ok) { setErreur('Pièce introuvable.'); return; }
    const url = URL.createObjectURL(await r.blob()); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function retirer(genre, id, nom) {
    const motif = await saisir({ titre: `Retirer « ${nom} »`, message: 'La pièce sort du dossier ; la trace reste (qui, quand, pourquoi). Motif :', obligatoire: true });
    if (!motif) return;
    await fetch(`/api/dossier-etudiant/piece/${genre}/${id}`, { method: 'DELETE', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ motif }) });
    charger();
  }
  const piece = (genre, p, libelle) => (
    <li key={`${genre}${p.id}`} className="flex items-center gap-2 py-1 border-t border-slate-100 text-second">
      <IconFileText size={15} className="text-slate-400 flex-none" />
      <span className="flex-1 min-w-0 truncate">{p.titre || libelle || p.nom}{p.date_piece ? ` · ${jour(p.date_piece)}` : ''}
        <span className="text-slate-400"> · déposé {jour(p.depose_le || p.le)}{(p.depose_par || p.par_nom) ? ` par ${p.depose_par || p.par_nom}` : ''}</span></span>
      {d.ouvrir && <button type="button" className="bouton bouton-compact" onClick={() => ouvrir(genre, p.id)}>Ouvrir</button>}
      {d.deposer && <button type="button" className="bouton bouton-compact !px-1.5" title="Retirer" onClick={() => retirer(genre, p.id, p.titre || p.nom)}><IconTrash size={14} /></button>}
    </li>);
  return (
    <section className="carte overflow-hidden mt-4">
      <EnteteCarte icone={IconGavel} titre="Procédures et décisions reçues"
        sous="Recours, procédures disciplinaires et pièces reçues de la FWB, de la Commission de recours ou de l’inspection.">
        {d.deposer && <button type="button" className="bouton" onClick={() => setDepot(true)}><IconFileUpload size={15} /> Déposer une pièce reçue</button>}
      </EnteteCarte>
      <div className="p-3 space-y-4">
        <div>
          <div className="intertitre">Procédures ({d.procedures.length})</div>
          {!d.procedures.length ? <p className="text-second text-slate-500 m-0">Aucune procédure.</p> : d.procedures.map(p => (
            <div key={p.id} className="bloc-etat px-3 py-2 mt-2" data-etat={p.clos ? 'neutre' : 'surveiller'}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b>{TYPE[p.type] || p.type}{p.nature ? ` — ${p.nature}` : ''}</b>
                <span className="text-slate-500">{p.ue_num ? `UE ${p.ue_num} ${p.ue_nom || ''}` : ''}{p.session ? ` · session ${p.session}` : ''} · {p.annee_scolaire}</span>
                <PastilleEtat etat={p.clos ? 'neutre' : 'surveiller'}>{p.clos ? (p.issue || 'clos') : (p.courante || 'en cours')}</PastilleEtat>
                <a className="ml-auto text-second underline inline-flex items-center gap-1" href={`/procedures?dossier=${p.id}`}>Ouvrir la procédure <IconExternalLink size={13} /></a>
              </div>
              {p.objet && <div className="text-second text-slate-500 mt-0.5">{p.objet}</div>}
              {p.pieces.length > 0 && <ul className="m-0 mt-1 p-0 list-none">{p.pieces.map(x => piece('procedure', x, d.natures[x.categorie]))}</ul>}
            </div>))}
        </div>
        <div>
          <div className="intertitre">Pièces reçues, hors procédure ({d.documents.length})</div>
          {!d.documents.length ? <p className="text-second text-slate-500 m-0">Aucune pièce.</p>
            : <ul className="m-0 p-0 list-none">{d.documents.map(x => piece('dossier', x, d.natures[x.nature]))}</ul>}
        </div>
        {!d.ouvrir && <p className="text-mention text-slate-500 m-0">Les pièces s’ouvrent par la direction et le secrétariat.</p>}
      </div>
      {depot && <Depot etudId={etudId} d={d} onFermer={() => setDepot(false)} onFait={() => { setDepot(false); charger(); }} />}
    </section>
  );
}
