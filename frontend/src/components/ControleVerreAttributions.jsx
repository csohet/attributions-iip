// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LE VERRE FACE AUX ATTRIBUTIONS : pour chaque UE de la section et chaque cours, ce que porte le verre de Préparer l'année
   (périodes des professeurs, autonomie des professeurs, groupes) face à ce que donnent les attributions. Ce qui diffère se
   nomme ; « Reprendre » réécrit le verre depuis les attributions (POST /api/grille/depuis-attributions, remplacer). */
import { useEffect, useState } from 'react';
import { IconScale } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { Fenetre, Tableau, Th, Td, Tr, PastilleEtat, Encadre } from './ui.jsx';

const nf = x => (x == null ? '—' : String(Math.round(Number(x) * 100) / 100).replace('.', ','));
const triple = v => (v ? `${nf(v.per)} + ${nf(v.aut)} aut. · ${v.groupes} gr.` : '—');

export default function ControleVerreAttributions({ section, annee, onFermer, onRepris }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [tout, setTout] = useState(false);
  const charger = () => {
    setErreur(null);
    fetch(`/api/grille/controle-attributions?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`, { headers: authHeaders() })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Lecture impossible.'); setD(j); })
      .catch(x => setErreur(x.message));
  };
  useEffect(charger, [section, annee]); // eslint-disable-line

  const reprendre = async ues => {
    if (!ues.length) return;
    if (!(await demander(`Réécrire le verre de ${ues.length > 1 ? `${ues.length} UE` : `l’UE ${ues[0]}`} depuis les attributions de ${annee} ? Les activités du verre sont remplacées par celles des attributions (périodes, autonomie, groupes).`))) return;
    setEnCours(true);
    try {
      const r = await fetch('/api/grille/depuis-attributions', { method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ section, annee_scolaire: annee, ue_nums: ues, remplacer: true, simulation: false }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Reprise refusée.');
      if ((j.avertissements || []).length) await informer(`Repris, avec à vérifier :\n${j.avertissements.join('\n')}`);
      charger(); onRepris?.();
    } catch (x) { informer(`❌ ${x.message}`); } finally { setEnCours(false); }
  };

  const enEcart = (d?.ues || []).filter(u => u.ecart && !u.sans_attribution);
  const visibles = (d?.ues || []).filter(u => tout || u.ecart);
  return (
    <Fenetre icone={IconScale} titre="Le verre face aux attributions" sous={`${section} · ${annee}`} large="grande" onFermer={onFermer}
      pied={<>
        <label className="text-second text-slate-500 inline-flex items-center gap-2 mr-auto"><input type="checkbox" checked={tout} onChange={() => setTout(v => !v)} /> Montrer aussi les UE qui collent</label>
        <button className="bouton bouton-fort" disabled={enCours || !enEcart.length} onClick={() => reprendre([...new Set(enEcart.map(u => u.ue_num))])}>
          Reprendre les attributions ({new Set(enEcart.map(u => u.ue_num)).size} UE)</button>
      </>}>
      {erreur && <Encadre etat="corriger" titre="Refusé">{erreur}</Encadre>}
      {!d && !erreur && <p className="text-second text-slate-500">Lecture…</p>}
      {d && (
        <div className="space-y-3">
          <p className="text-second text-slate-500 m-0">Périodes des professeurs, tous groupes : cours + autonomie · nombre de groupes. Le verre est ce que lit Préparer l’année ; les attributions font foi.</p>
          {!visibles.length && <Encadre etat="reussi" titre="Tout colle">Le verre de chaque UE de {section} porte ce que donnent ses attributions.</Encadre>}
          {visibles.length > 0 && (
            <Tableau>
              <thead><tr><Th>UE · cours</Th><Th>Verre</Th><Th>Attributions</Th><Th>État</Th><Th /></tr></thead>
              <tbody>
                {visibles.map(u => [
                  <Tr key={`${u.ue_num}-${u.num_organisation}`}>
                    <Td><b>UE {u.ue_num}</b>{u.num_organisation > 1 ? ` · org ${u.num_organisation}` : ''} <span className="text-slate-500">{u.nom}</span></Td>
                    <Td /><Td />
                    <Td>{u.sans_attribution ? <PastilleEtat etat="neutre">sans attribution</PastilleEtat>
                      : u.ecart ? <PastilleEtat etat="surveiller">ne colle pas</PastilleEtat> : <PastilleEtat etat="reussi">colle</PastilleEtat>}</Td>
                    <Td>{u.ecart && !u.sans_attribution && <button className="bouton !h-8" disabled={enCours} onClick={() => reprendre([u.ue_num])}>Reprendre</button>}</Td>
                  </Tr>,
                  ...u.cours.map(c => (
                    <Tr key={`${u.ue_num}-${u.num_organisation}-${c.cours_code}`}>
                      <Td className="pl-6">{c.cours_code}</Td>
                      <Td className="tabular-nums">{triple(c.verre)}</Td>
                      <Td className="tabular-nums">{triple(c.attributions)}</Td>
                      <Td>{c.ecart ? <span style={{ color: 'var(--c-attente)' }}>{!c.attributions ? 'pas dans les attributions' : !c.verre ? 'verre vide' : 'diffère'}</span> : <span className="text-slate-400">=</span>}</Td>
                      <Td />
                    </Tr>)),
                ])}
              </tbody>
            </Tableau>)}
        </div>)}
    </Fenetre>);
}
