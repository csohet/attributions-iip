// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LA CONSERVATION DES DONNÉES — l'aperçu (3.6.073, Charles : « préparer la purge, l'allumer après le DPO »).
   Configuration → Accès → Conservation des données. Une durée par catégorie (vide = non fixée) ; Lucie dit combien de lignes la
   dépassent aujourd'hui. RIEN NE S'EFFACE : la purge s'allumera quand le DPO aura validé les durées. */
import { useEffect, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, Encadre } from './ui.jsx';
import { passeRole } from '../lib/droits.js';

export default function ConservationDonnees() {
  const [d, setD] = useState(null);
  const [brouillon, setBrouillon] = useState({});
  const [msg, setMsg] = useState(null);
  const ecrit = passeRole(['admin', 'directeur', 'directeur_adjoint']);
  const charger = () => fetch('/api/conservation', { headers: authHeaders() }).then(r => r.json())
    .then(j => { setD(j); setBrouillon(Object.fromEntries((j.categories || []).map(c => [c.cle, c.duree ?? '']))); })
    .catch(e => setMsg(e.message));
  useEffect(() => { charger(); }, []);
  const enregistrer = async () => {
    setMsg(null);
    const r = await fetch('/api/conservation', { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ durees: brouillon }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error || 'Enregistrement refusé.'); return; }
    setD(j); setMsg('Durées enregistrées. Rien n’a été effacé.');
  };
  if (!d) return <div className="p-6 text-slate-400 text-sm">{msg || 'Chargement…'}</div>;
  const change = (d.categories || []).some(c => String(c.duree ?? '') !== String(brouillon[c.cle] ?? ''));
  return (
    <div className="space-y-4">
      <Encadre etat="disponible" titre="Un aperçu, rien ne s’efface">
        Chaque catégorie reçoit sa durée de conservation ; Lucie compte ce qui la dépasse aujourd’hui. La suppression s’allumera,
        catégorie par catégorie, une fois les durées validées par le DPO. Diplômes, attestations et procès-verbaux ne sont pas concernés.
      </Encadre>
      <section className="carte overflow-hidden">
        <EnteteCarte titre="Les durées de conservation" sous={d.regle_le ? `Réglées le ${new Date(d.regle_le).toLocaleDateString('fr-BE')}${d.regle_par ? ` par ${d.regle_par}` : ''}` : 'Aucune durée fixée'} />
        <Tableau className="!border-0 !rounded-none">
          <TableauEntete><Th>Catégorie</Th><Th>Durée</Th><Th align="droite">Dépassent aujourd’hui</Th><Th>Ce qui se passerait</Th></TableauEntete>
          <tbody>{d.categories.map(c => (
            <Tr key={c.cle}>
              <Td><div className="font-semibold">{c.titre}</div>{c.limite && <div className="text-second text-slate-500">{c.limite}</div>}</Td>
              <Td><span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <input type="number" min="1" max="100" className="controle w-20" disabled={!ecrit} value={brouillon[c.cle] ?? ''}
                  placeholder={c.proposee ? String(c.proposee) : '—'} onChange={e => setBrouillon(b => ({ ...b, [c.cle]: e.target.value }))} />
                {c.unite}</span></Td>
              <Td align="droite">{c.erreur ? <span className="text-second" style={{ color: 'var(--c-refuse)' }}>{c.erreur}</span>
                : c.duree ? <b className="tabular-nums">{c.concernes}</b> : <span className="text-slate-400">durée à fixer</span>}</Td>
              <Td><span className="text-second text-slate-600">{c.effet}</span></Td>
            </Tr>))}</tbody>
        </Tableau>
        {ecrit && <div className="px-4 py-3 flex items-center gap-3">
          <button type="button" className="bouton bouton-fort" disabled={!change} onClick={enregistrer}>Enregistrer les durées</button>
          {msg && <span className="text-second text-slate-600">{msg}</span>}</div>}
      </section>
    </div>);
}
