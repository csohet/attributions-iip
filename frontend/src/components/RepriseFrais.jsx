// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LA REPRISE DES FRAIS FACTURÉS PAR L'ANCIEN LOGICIEL (3.5.907, Charles, 2 décembre 2026 : « cette année, c'est l'ancien logiciel qui
 * a émis les factures… ce sont ces montants qui ont été demandés ; tous les étudiants sont en ordre SAUF la liste »). On dépose l'export
 * des impayés ; Lucie rapproche chaque nom d'un étudiant inscrit, montre ce qu'elle a trouvé, puis écrit. Pour l'année, ce que l'ancien
 * logiciel a facturé fait foi (lib/repriseFrais.js du serveur). */
import { useEffect, useState } from 'react';
import { IconFileInvoice, IconUpload } from '@tabler/icons-react';
import { Fenetre, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat, Encadre } from './ui.jsx';
import { authHeaders, getAnnee } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';

const entetesFichier = () => { const { 'Content-Type': _ct, ...h } = authHeaders(); return h; };
const eur = n => (Number(n) || 0).toFixed(2).replace('.', ',') + ' €';
const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');

export default function RepriseFrais({ onFermer }) {
  const annee = getAnnee();
  const [etat, setEtat] = useState(null);
  const [lu, setLu] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [filtre, setFiltre] = useState('tous');

  const relire = () => fetch(`/api/frais-scolarite/reprise?annee=${encodeURIComponent(annee)}`, { headers: authHeaders() })
    .then(r => r.json()).then(setEtat).catch(() => setEtat({}));
  useEffect(() => { relire(); }, [annee]); // eslint-disable-line

  async function lire(fichier) {
    if (!fichier) return;
    const fd = new FormData(); fd.append('fichier', fichier); fd.append('annee', annee);
    setEnvoi(true);
    const r = await fetch('/api/frais-scolarite/reprise/lire', { method: 'POST', headers: entetesFichier(), body: fd });
    const j = await r.json().catch(() => ({}));
    setEnvoi(false);
    if (!r.ok) { informer(`❌ ${j.error || 'Lecture refusée.'}`); return; }
    setLu(j);
  }
  const choisir = (rang, id) => setLu(x => ({ ...x, lignes: x.lignes.map(l => (l.rang === rang ? { ...l, etudiant_id: id ? Number(id) : null } : l)) }));

  const lignes = lu?.lignes || [];
  const trouves = lignes.filter(l => l.etudiant_id), sans = lignes.filter(l => !l.etudiant_id);
  const doublons = (() => { const c = {}; trouves.forEach(l => { c[l.etudiant_id] = (c[l.etudiant_id] || 0) + 1; }); return new Set(Object.keys(c).filter(k => c[k] > 1).map(Number)); })();
  const somme = k => trouves.reduce((t, l) => t + (Number(l[k]) || 0), 0);
  const visibles = lignes.filter(l => filtre === 'tous' || (filtre === 'sans' ? !l.etudiant_id : filtre === 'rembourser' ? l.a_rembourser > 0 : l.etudiant_id));

  async function ecrire() {
    if (doublons.size) { informer('Un même étudiant est rattaché à deux lignes : corrigez d’abord.'); return; }
    const msg = `Pour ${annee}, ce que l’ancien logiciel a facturé fera foi : ${trouves.length} étudiant(s) doivent ${eur(somme('du'))}`
      + `${somme('a_rembourser') ? `, ${eur(somme('a_rembourser'))} sont à rembourser` : ''} ; tous les autres inscrits de l’année seront en ordre.`
      + `${sans.length ? ` ${sans.length} ligne(s) sans étudiant ne seront pas reprises.` : ''}${etat?.reprise ? ' La reprise précédente est remplacée.' : ''}`;
    if (!(await demander(msg))) return;
    setEnvoi(true);
    const r = await fetch('/api/frais-scolarite/reprise/ecrire', { method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ annee, fichier: lu.fichier, lignes: trouves.map(l => ({ etudiant_id: l.etudiant_id, du: l.du, a_rembourser: l.a_rembourser, nom_source: l.nom_source, classe: l.classe })) }) });
    const j = await r.json().catch(() => ({}));
    setEnvoi(false);
    if (!r.ok) { informer(`❌ ${j.error || 'Refusé.'}`); return; }
    await informer(`✓ Reprise enregistrée : ${j.ecrites} étudiant(s).`);
    setLu(null); relire();
  }

  const pied = lu ? (
    <div className="flex items-center justify-between gap-3 w-full">
      <span className="text-second text-slate-500 min-w-0">{trouves.length} rattaché(s) · {sans.length} sans étudiant · {eur(somme('du'))} dus · {eur(somme('a_rembourser'))} à rembourser</span>
      <span className="flex gap-2"><button className="bouton" onClick={() => setLu(null)}>Recommencer</button>
        <button className="bouton bouton-fort" disabled={envoi || !trouves.length || doublons.size > 0} onClick={ecrire}>Enregistrer la reprise</button></span>
    </div>) : <button className="bouton" onClick={onFermer}>Fermer</button>;

  return (
    <Fenetre icone={IconFileInvoice} titre="Frais facturés par l’ancien logiciel" sous={`Reprise des impayés · ${annee}`} large="grande" onFermer={onFermer} pied={pied}>
      <div className="space-y-3 text-sm">
        <p className="m-0">Pour {annee}, les factures sont parties de l’ancien logiciel : ce sont ses montants qui ont été demandés. Déposez son export
          des impayés (colonnes Nom, ZoneDû, Champ33). <b>Champ33</b> est ce qui reste dû ; un <b>ZoneDû négatif</b> est un trop-perçu, à rembourser.
          Une fois la reprise enregistrée, les étudiants de la liste doivent ce montant, tous les autres sont en ordre, et ce qui s’encode ensuite s’en déduit.</p>
        {etat?.reprise && !lu && (
          <Encadre etat="reussi">Reprise enregistrée le {fr(etat.reprise.importe_le)}{etat.reprise.importe_par ? ` par ${etat.reprise.importe_par}` : ''}
            {etat.reprise.fichier ? ` (${etat.reprise.fichier})` : ''} : {etat.totaux?.n || 0} étudiant(s), {eur(etat.totaux?.du)} dus, {eur(etat.totaux?.r)} à rembourser.
            Une nouvelle reprise la remplace.</Encadre>)}
        {!lu && (
          <label className="bouton bouton-fort inline-flex items-center gap-2 cursor-pointer">
            <IconUpload size={16} /> {envoi ? 'Lecture…' : 'Déposer l’export des impayés (Excel)'}
            <input type="file" accept=".xlsx" className="hidden" onChange={e => lire(e.target.files?.[0])} />
          </label>)}
        {lu && (<>
          <div className="segments">
            {[['tous', `Toutes (${lignes.length})`], ['trouves', `Rattachées (${trouves.length})`], ['sans', `Sans étudiant (${sans.length})`],
              ['rembourser', `À rembourser (${lignes.filter(l => l.a_rembourser > 0).length})`]].map(([k, l]) => (
              <button key={k} type="button" className={filtre === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => setFiltre(k)}>{l}</button>))}
          </div>
          <Tableau dense>
            <TableauEntete><Th>Dans la liste</Th><Th>Classe</Th><Th align="droite">Dû</Th><Th align="droite">À rembourser</Th><Th>Étudiant dans Lucie</Th></TableauEntete>
            <tbody>
              {visibles.map(l => (
                <Tr key={l.rang}>
                  <Td>{l.nom_source}</Td>
                  <Td className="text-slate-500">{l.classe}</Td>
                  <Td align="droite" className="tabular-nums">{l.du ? eur(l.du) : '—'}</Td>
                  <Td align="droite" className="tabular-nums">{l.a_rembourser ? eur(l.a_rembourser) : '—'}</Td>
                  <Td>
                    {l.candidats.length ? (
                      <select className="controle !h-8 w-full" value={l.etudiant_id || ''} onChange={e => choisir(l.rang, e.target.value)}
                        style={doublons.has(l.etudiant_id) ? { borderColor: 'var(--c-refuse)' } : undefined}>
                        <option value="">— ne pas reprendre —</option>
                        {l.candidats.map(c => <option key={c.id} value={c.id}>{String(c.nom || '').toUpperCase()} {c.prenom}{c.matricule ? ` · ${c.matricule}` : ''}{c.section ? ` · ${c.section}` : ''}{c.inscrit ? '' : ' · pas inscrit cette année'}</option>)}
                      </select>)
                      : <PastilleEtat etat="corriger">aucun dossier de ce nom dans Lucie</PastilleEtat>}
                    {!l.etudiant_id && l.candidats.length > 0 && <span className="text-mention" style={{ color: 'var(--c-attente)' }}>{l.a_confirmer ? 'même nom, prénom différent : vérifiez avant de choisir' : 'plusieurs possibles : choisissez'}</span>}
                  </Td>
                </Tr>))}
            </tbody>
          </Tableau>
        </>)}
      </div>
    </Fenetre>
  );
}
