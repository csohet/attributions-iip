// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LE RAPPEL DES IMPAYÉS (3.5.923, Charles : « envoyer depuis Finances un rappel aux étudiants en dette » ; tranché : en lot et fiche
 * par fiche ; courriel à l'adresse d'institut avec le montant et le QR ; texte proposé, modifiable). En lot (Étudiants → rail) : tous les
 * redevables, filtrables par section, cochés d'office. Depuis la fiche : `ids` = l'étudiant. Le serveur compose chaque courriel. */
import { useEffect, useState } from 'react';
import { IconMailDollar } from '@tabler/icons-react';
import { Fenetre, Tableau, TableauEntete, Th, Td, Tr, Encadre, BulleAide } from './ui.jsx';
import { authHeaders, getAnnee } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';

const eur = n => (Number(n) || 0).toFixed(2).replace('.', ',') + ' €';
const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');

export default function RappelImpayes({ onFermer, ids = null, onFait }) {
  const annee = getAnnee();
  const [d, setD] = useState(null);
  const [texte, setTexte] = useState('');
  const [coches, setCoches] = useState(new Set());
  const [section, setSection] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);

  useEffect(() => {
    fetch(`/api/frais-scolarite/rappels?annee=${encodeURIComponent(annee)}${ids?.length ? `&ids=${ids.join(',')}` : ''}`, { headers: authHeaders() })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; })
      .then(j => { setD(j); setTexte(j.texte || ''); setCoches(new Set((j.redevables || []).filter(x => x.email).map(x => x.etudiant_id))); })
      .catch(e => setErreur(e.message));
  }, [annee, ids?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const liste = (d?.redevables || []).filter(x => !section || x.section === section);
  const sections = [...new Set((d?.redevables || []).map(x => x.section).filter(Boolean))].sort();
  const choisis = liste.filter(x => coches.has(x.etudiant_id) && x.email);
  const basculer = id => setCoches(c => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function envoyer() {
    if (!choisis.length) return;
    if (!(await demander(`Envoyer le rappel à ${choisis.length} étudiant(s), à leur adresse d’institut ? Chacun reçoit son montant et son QR de paiement.`))) return;
    setEnvoi(true);
    const r = await fetch('/api/frais-scolarite/rappels', { method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ annee, ids: choisis.map(x => x.etudiant_id), texte }) });
    const j = await r.json().catch(() => ({}));
    setEnvoi(false);
    if (!r.ok) { informer(`❌ ${j.error || 'Refusé.'}`); return; }
    await informer(`✓ ${j.envoyes} rappel(s) envoyé(s).${j.echecs?.length ? ` ${j.echecs.length} en échec.` : ''}${j.ecartes?.length ? ` ${j.ecartes.length} écarté(s) : ${[...new Set(j.ecartes.map(x => x.raison))].join(', ')}.` : ''}`);
    onFait?.(); onFermer?.();
  }

  const pied = (
    <div className="flex items-center justify-between gap-3 w-full">
      <span className="text-second text-slate-500 min-w-0">{choisis.length} rappel(s) prêt(s) · {eur(choisis.reduce((t, x) => t + x.restant, 0))}</span>
      <span className="flex gap-2"><button className="bouton" onClick={onFermer}>Fermer</button>
        <button className="bouton bouton-fort" disabled={envoi || !choisis.length || !String(texte).trim()} onClick={envoyer}>{envoi ? 'Envoi…' : `Envoyer (${choisis.length})`}</button></span>
    </div>);

  return (
    <Fenetre icone={IconMailDollar} titre="Rappel des impayés" sous={`Courriel à l’adresse d’institut · ${annee}`} large="grande" onFermer={onFermer} pied={pied}>
      <div className="space-y-3 text-sm">
        {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
        {!d && !erreur && <p className="text-slate-500">Lucie calcule ce que chacun doit encore…</p>}
        {d && (<>
          <label className="grid gap-1">
            <span className="intertitre flex items-center gap-2">Le texte (modifiable)
              {/* 3.5.986 — L'explication passe dans « ? » (Charles, 4 décembre 2026 : « expliquer → ? »). */}
              <BulleAide titre="Ce qui se remplace">{'{prenom}'}, {'{montant}'} et {'{annee}'} se remplacent pour chacun. Sous le texte viennent, pour chacun, le compte, le montant, la communication structurée, le QR de paiement et, s’il en a un, son plan d’étalement ; puis votre signature.</BulleAide></span>
            <textarea className="champ min-h-[11rem]" data-reponses="rappel_impayes" value={texte} onChange={e => setTexte(e.target.value)} />
          </label>
          {!ids?.length && sections.length > 1 && (
            <select className="controle" value={section} onChange={e => setSection(e.target.value)}>
              <option value="">Toutes les sections ({(d.redevables || []).length})</option>
              {sections.map(s => <option key={s} value={s}>{s} ({d.redevables.filter(x => x.section === s).length})</option>)}
            </select>)}
          {liste.length ? (
            <Tableau dense>
              <TableauEntete><Th><input type="checkbox" checked={liste.filter(x => x.email).every(x => coches.has(x.etudiant_id))}
                onChange={e => setCoches(c => { const n = new Set(c); liste.filter(x => x.email).forEach(x => (e.target.checked ? n.add(x.etudiant_id) : n.delete(x.etudiant_id))); return n; })} /></Th>
                <Th>Étudiant</Th><Th>Section</Th><Th align="droite">Reste à payer</Th><Th>Prochaine échéance</Th><Th>Dernier rappel</Th></TableauEntete>
              <tbody>{liste.map(x => (
                <Tr key={x.etudiant_id}>
                  <Td><input type="checkbox" disabled={!x.email} checked={coches.has(x.etudiant_id)} onChange={() => basculer(x.etudiant_id)} /></Td>
                  <Td>{String(x.nom || '').toUpperCase()} {x.prenom}{!x.email && <span className="text-mention" style={{ color: 'var(--c-attente)' }}> · pas d’adresse d’institut</span>}</Td>
                  <Td>{x.section}</Td>
                  <Td align="droite" className="tabular-nums">{eur(x.restant)}</Td>
                  <Td>{x.prochaine ? `${fr(x.prochaine.date)} · ${eur(x.prochaine.reste)}` : '—'}</Td>
                  <Td className="text-slate-500">{x.dernier_rappel ? fr(x.dernier_rappel) : '—'}</Td>
                </Tr>))}</tbody>
            </Tableau>) : <p className="text-slate-500">Personne ne doit rien pour cette sélection.</p>}
        </>)}
      </div>
    </Fenetre>
  );
}
