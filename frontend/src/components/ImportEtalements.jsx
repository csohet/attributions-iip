// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES ÉTALEMENTS ACCORDÉS AVEC L'ANCIEN LOGICIEL (3.5.918, Charles, 2 décembre 2026). On dépose le fichier du secrétariat ; Lucie
 * retrouve chaque étudiant par son matricule, lit l'acompte et les versements, corrige l'évident (noté en gris) et signale le douteux
 * (en orange) : on le corrige sur place, ou on décoche la ligne. Rien ne s'écrit avant « Enregistrer les plans ». Ce qui est déjà payé
 * se lit de l'ancien logiciel (lib/importEtalements.js du serveur). */
import { useState } from 'react';
import { IconCalendarDollar, IconUpload } from '@tabler/icons-react';
import { Fenetre, PastilleEtat, Encadre } from './ui.jsx';
import { authHeaders, getAnnee } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';

const entetesFichier = () => { const { 'Content-Type': _ct, ...h } = authHeaders(); return h; };
const eur = n => (n == null || n === '' ? '—' : (Number(n) || 0).toFixed(2).replace('.', ',') + ' €');

export default function ImportEtalements({ onFermer }) {
  const annee = getAnnee();
  const [lu, setLu] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [filtre, setFiltre] = useState('tous');

  async function lire(fichier) {
    if (!fichier) return;
    const fd = new FormData(); fd.append('fichier', fichier); fd.append('annee', annee);
    setEnvoi(true);
    const r = await fetch('/api/frais-scolarite/etalements/lire', { method: 'POST', headers: entetesFichier(), body: fd });
    const j = await r.json().catch(() => ({}));
    setEnvoi(false);
    if (!r.ok) { informer(`❌ ${j.error || 'Lecture refusée.'}`); return; }
    setLu({ ...j, lignes: j.lignes.map(l => ({ ...l, garder: !!l.etudiant_id })) });
  }
  const changer = (rang, f) => setLu(x => ({ ...x, lignes: x.lignes.map(l => (l.rang === rang ? f(l) : l)) }));
  const changerEch = (rang, k, champ, v) => changer(rang, l => ({ ...l, echeances: l.echeances.map((e, i) => (i === k
    ? { ...e, [champ]: champ === 'montant' ? (v === '' ? null : Number(String(v).replace(',', '.'))) : (v || null), doute: null, note: e.note } : e)) }));

  const lignes = lu?.lignes || [];
  const douteuse = l => l.echeances.some(e => e.doute || !e.date || !(Number(e.montant) > 0));
  const pretes = lignes.filter(l => l.garder && l.etudiant_id && !douteuse(l));
  const bloquees = lignes.filter(l => l.garder && (!l.etudiant_id || douteuse(l)));
  const visibles = lignes.filter(l => filtre === 'tous' || (filtre === 'douteux' ? douteuse(l) || !l.etudiant_id || l.ecart_total : filtre === 'prets' ? l.garder && !douteuse(l) && l.etudiant_id : true));

  async function ecrire() {
    const msg = `Enregistrer ${pretes.length} plan(s) de paiement pour ${annee} ? Un plan déjà posé pour ces étudiants est remplacé. `
      + `Ce qui est déjà payé se lit de l’ancien logiciel.${bloquees.length ? ` ${bloquees.length} ligne(s) cochée(s) restent à corriger et ne partent pas.` : ''}`;
    if (!(await demander(msg))) return;
    setEnvoi(true);
    const r = await fetch('/api/frais-scolarite/etalements/ecrire', { method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ annee, fichier: lu.fichier, lignes: pretes.map(l => ({ etudiant_id: l.etudiant_id, echeances: l.echeances })) }) });
    const j = await r.json().catch(() => ({}));
    setEnvoi(false);
    if (!r.ok) { informer(`❌ ${j.error || 'Refusé.'}`); return; }
    await informer(`✓ ${j.ecrits} plan(s) enregistré(s).${j.refus?.length ? ` ${j.refus.length} refusé(s) : ${j.refus.map(x => x.erreur).join(', ')}.` : ''}`);
    setLu(null);
  }

  const pied = lu ? (
    <div className="flex items-center justify-between gap-3 w-full">
      <span className="text-second text-slate-500 min-w-0">{pretes.length} prêt(s) · {bloquees.length} à corriger · {lignes.filter(l => !l.garder).length} écarté(s)</span>
      <span className="flex gap-2"><button className="bouton" onClick={() => setLu(null)}>Recommencer</button>
        <button className="bouton bouton-fort" disabled={envoi || !pretes.length} onClick={ecrire}>Enregistrer les plans ({pretes.length})</button></span>
    </div>) : <button className="bouton" onClick={onFermer}>Fermer</button>;

  return (
    <Fenetre icone={IconCalendarDollar} titre="Étalements accordés avec l’ancien logiciel" sous={`Import des plans de paiement · ${annee}`} large="grande" onFermer={onFermer} pied={pied}>
      <div className="space-y-3 text-sm">
        <p className="m-0">Déposez le fichier des étalements (NOM, Prénom, Matricule, Section, Date du doc, Acompte, puis Date versement / Montant).
          L’acompte devient l’échéance 1, à la date du document. Ce qui est déjà payé se lit de l’ancien logiciel : le total du plan moins ce que sa liste des impayés dit encore dû.</p>
        {lu && !lu.reprise && <Encadre etat="surveiller">La liste des impayés de l’ancien logiciel n’est pas reprise pour {annee} : faites-la d’abord, sinon les plans se liront comme non payés.</Encadre>}
        {!lu && (
          <label className="bouton bouton-fort inline-flex items-center gap-2 cursor-pointer">
            <IconUpload size={16} /> {envoi ? 'Lecture…' : 'Déposer le fichier des étalements (Excel)'}
            <input type="file" accept=".xlsx" className="hidden" onChange={e => lire(e.target.files?.[0])} />
          </label>)}
        {lu && (<>
          <div className="segments">
            {[['tous', `Tous (${lignes.length})`], ['prets', `Prêts (${pretes.length})`], ['douteux', 'À vérifier']].map(([k, l]) => (
              <button key={k} type="button" className={filtre === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => setFiltre(k)}>{l}</button>))}
          </div>
          <div className="space-y-2">
            {visibles.map(l => (
              <div key={l.rang} className="carte p-3 space-y-2" style={!l.garder ? { opacity: .55 } : undefined}>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="checkbox" checked={l.garder} disabled={!l.etudiant_id} onChange={e => changer(l.rang, x => ({ ...x, garder: e.target.checked }))} />
                  <b>{l.nom} {l.prenom}</b><span className="text-slate-500">{l.matricule} · {l.section}</span>
                  {l.etudiant_id ? <PastilleEtat etat="reussi">{l.etudiant}</PastilleEtat> : <PastilleEtat etat="corriger">matricule inconnu dans Lucie</PastilleEtat>}
                  {l.plan_existant && <PastilleEtat etat="neutre">un plan existe : il sera remplacé</PastilleEtat>}
                  <span className="flex-1" />
                  <span className="text-second text-slate-500">plan {eur(l.echeances.reduce((t, e) => t + (Number(e.montant) || 0), 0))}
                    {l.ecart_total ? <span style={{ color: 'var(--c-attente)' }}> · TOTAL du fichier {eur(l.total_fichier)}</span> : null}
                    {l.reste_ancien != null && <> · encore dû selon l’ancien logiciel {eur(l.reste_ancien)}</>}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {l.echeances.map((e, k) => (
                    <span key={k} className="flex items-center gap-1 border rounded-champ px-2 py-1"
                      style={{ borderColor: e.doute || !e.date || !(Number(e.montant) > 0) ? 'var(--c-attente)' : 'rgb(var(--gris-200))' }}
                      title={e.doute || e.note || ''}>
                      <span className="text-mention text-slate-500">{e.libelle}</span>
                      <input type="date" className="controle !h-8" value={e.date || ''} onChange={ev => changerEch(l.rang, k, 'date', ev.target.value)} />
                      <input className="controle !h-8 w-20 text-right" inputMode="decimal" value={e.montant ?? ''} onChange={ev => changerEch(l.rang, k, 'montant', ev.target.value)} /> €
                      {(e.doute || e.note) && <span className="text-mention" style={{ color: e.doute ? 'var(--c-attente)' : undefined }}>{e.doute || e.note}</span>}
                    </span>))}
                </div>
              </div>))}
          </div>
        </>)}
      </div>
    </Fenetre>
  );
}
