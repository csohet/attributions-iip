// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LA RÉGULARISATION DES SECTIONS (3.5.924, Charles : « une régularisation générale, j'en ai marre que ce ne soit pas encodé »).
 * Les dossiers sans section posée : la section que Lucie déduit de leurs unités, posée en une fois. Rien ne s'écrit avant le clic ;
 * une égalité entre deux sections reste à trancher sur la fiche. */
import { useEffect, useState } from 'react';
import { Tableau, TableauEntete, Th, Td, Tr, Encadre } from './ui.jsx';
import { authHeaders, getAnnee } from '../lib/api.js';
import { demander } from '../lib/dialogue.jsx';

const lireJson = async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; };
const nom = x => `${String(x.nom || '').toUpperCase()} ${x.prenom || ''}`.trim();
const comptes = c => Object.entries(c || {}).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(' · ');

export default function SectionsAPoser() {
  const annee = getAnnee();
  const [plan, setPlan] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [fait, setFait] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [section, setSection] = useState('');
  const charger = () => fetch(`/api/etudiants/sections-a-poser?annee=${encodeURIComponent(annee)}`, { headers: authHeaders() })
    .then(lireJson).then(setPlan).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, [annee]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!plan) return <p className="text-sm text-slate-400">{erreur || 'Lucie relit les unités de chaque dossier…'}</p>;
  const sections = [...new Set(plan.poser.map(x => x.section))].sort();
  const liste = plan.poser.filter(x => !section || x.section === section);

  async function poser() {
    if (!(await demander(`Poser la section déduite pour ${liste.length} dossier(s) ? Une section déjà posée n'est jamais remplacée.`))) return;
    setOccupe(true); setErreur(null);
    try {
      const j = await fetch('/api/etudiants/sections-a-poser', { method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ annee, ids: liste.map(x => x.id) }) }).then(lireJson);
      setFait(j); setSection(''); await charger();
    } catch (e) { setErreur(e.message); } finally { setOccupe(false); }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">Les dossiers dont la section n'a jamais été posée : Lucie la déduit de leurs unités (les unités hors cursus
        ne comptent pas). Rien ne change avant « Poser ». Une section déjà posée n'est jamais remplacée.</p>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {fait && <Encadre etat="reussi">{fait.poses} section(s) posée(s){Object.keys(fait.par_section || {}).length
        ? ` — ${Object.entries(fait.par_section).map(([s, n]) => `${s} ${n}`).join(', ')}` : ''}.</Encadre>}
      <div className="flex flex-nowrap items-center gap-2">
        {sections.length > 1 && (
          <select className="controle" value={section} onChange={e => setSection(e.target.value)}>
            <option value="">Toutes les sections ({plan.poser.length})</option>
            {sections.map(s => <option key={s} value={s}>{s} ({plan.poser.filter(x => x.section === s).length})</option>)}
          </select>)}
        <button className="bouton bouton-fort" disabled={occupe || !liste.length} onClick={poser}>
          {occupe ? 'Écriture…' : `Poser ${liste.length} section(s)`}</button>
      </div>
      {liste.length ? (
        <Tableau dense>
          <TableauEntete><Th>Étudiant</Th><Th>Matricule</Th><Th>Section à poser</Th><Th>Ses unités par section</Th><Th>Statut</Th></TableauEntete>
          <tbody>{liste.map(x => (
            <Tr key={x.id}><Td>{nom(x)}</Td><Td className="tabular-nums">{x.matricule || '—'}</Td>
              <Td className="font-semibold">{x.section}</Td><Td className="text-slate-500">{comptes(x.comptes)}</Td>
              <Td className="text-slate-500">{x.statut || 'actif'}</Td></Tr>))}</tbody>
        </Tableau>) : <p className="text-slate-500">Aucun dossier à régulariser.</p>}
      {plan.trancher.length > 0 && (<>
        <p className="intertitre">À trancher sur la fiche — deux sections à égalité ({plan.trancher.length})</p>
        <Tableau dense>
          <TableauEntete><Th>Étudiant</Th><Th>Matricule</Th><Th>Ses unités par section</Th></TableauEntete>
          <tbody>{plan.trancher.map(x => (
            <Tr key={x.id} className="cursor-pointer" onClick={() => window.open(`/etudiants?id=${x.id}`, '_blank')}>
              <Td>{nom(x)}</Td><Td className="tabular-nums">{x.matricule || '—'}</Td><Td>{comptes(x.comptes)}</Td></Tr>))}</tbody>
        </Tableau></>)}
      {plan.sans > 0 && <p className="text-mention text-slate-500">{plan.sans} dossier(s) sans aucune unité : Lucie ne peut rien déduire.</p>}
    </div>
  );
}
