// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * RÉÉQUILIBRER COURS ET AUTONOMIE D'UNE UE (3.5.875, Charles, UE 255 : « une aide qui va proposer de mettre XX en autonomie »).
 * La fenêtre ne calcule rien : elle montre la proposition du serveur (`POST /api/attributions/reequilibrer`, lib/reequilibrerUE.js),
 * laisse choisir cours par cours « basculer en autonomie » ou « compléter », puis renvoie la même requête avec `simulation: false`.
 */
import { useEffect, useState } from 'react';
import { IconScale } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { demander } from '../lib/dialogue.jsx';
import { Fenetre, Tableau, TableauEntete, Th, Td, Tr, Encadre } from './ui.jsx';

const nb = v => Number(v || 0).toLocaleString('fr-BE', { maximumFractionDigits: 2 });

export default function ReequilibrerUE({ ueNum, section, onFermer, onFait }) {
  const annee = getAnnee();
  const [d, setD] = useState(null);
  const [choix, setChoix] = useState({});
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);

  const appeler = async (simulation, ch = choix) => {
    const r = await fetch('/api/attributions/reequilibrer', { method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ annee, ue_num: ueNum, section, simulation, choix: ch }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    return j;
  };
  const recalculer = ch => { setErreur(null); appeler(true, ch).then(setD).catch(e => setErreur(e.message)); };
  useEffect(() => { recalculer({}); }, [ueNum, section, annee]); // eslint-disable-line

  const poser = (code, mode) => { const ch = { ...choix, [code]: mode }; setChoix(ch); recalculer(ch); };
  const n = d?.a_changer || 0;
  const appliquer = async () => {
    if (!n) return;
    if (!(await demander(`Modifier ${n} ligne${n > 1 ? 's' : ''} d'attribution de l'UE ${ueNum} ?`))) return;
    setEnCours(true); setErreur(null);
    try { await appeler(false); onFait?.(); onFermer?.(); }
    catch (e) { setErreur(e.message); }
    finally { setEnCours(false); }
  };

  const pied = (
    <div className="flex items-center justify-between gap-3 w-full">
      <span className="text-second text-slate-500 min-w-0">
        {d ? (n ? `${n} ligne${n > 1 ? 's' : ''} à modifier.` : 'Chaque cours tombe déjà sur un multiple du dossier : rien à rééquilibrer.') : ''}
      </span>
      <span className="flex gap-2">
        <button className="bouton" onClick={onFermer}>Fermer</button>
        <button className="bouton bouton-fort" disabled={!n || enCours} onClick={appliquer}>
          {enCours ? 'Écriture…' : `Appliquer (${n} ligne${n > 1 ? 's' : ''})`}
        </button>
      </span>
    </div>
  );

  return (
    <Fenetre icone={IconScale} titre={`Rééquilibrer cours et autonomie — UE ${ueNum}`} sous={section ? `${section} · ${annee}` : annee}
      large="grande" onFermer={onFermer} pied={pied}>
      {erreur && <Encadre etat="corriger" className="mb-3">{erreur}</Encadre>}
      {!d && !erreur && <p className="text-second text-slate-500">Calcul de la proposition…</p>}
      {d && (
        <div className="space-y-4">
          <p className="text-sm">
            Pour chaque cours dont les périodes ne tombent pas sur un multiple du dossier, Lucie propose soit de <b>basculer le surplus
            en autonomie</b> (sur les mêmes lignes : la charge de chaque professeur ne change pas), soit de <b>compléter</b> jusqu’au
            multiple supérieur. Elle choisit ce qui garde l’autonomie de l’UE dans la règle du contrôle ; vous pouvez changer le choix
            cours par cours.
          </p>
          {d.organisations.map(o => (
            <div key={`${o.section}-${o.organisation}`} className="space-y-2">
              <div className="intertitre">{o.section} · organisation {o.organisation}</div>
              <p className="text-second">
                Autonomie : {nb(o.autonomie_avant)} → <b>{nb(o.autonomie_apres)}</b> p.
                {o.minimum != null && <> · règle : entre {nb(o.minimum)} et {nb(o.maximum)}</>}
                {' '}{o.dans_la_regle ? <span style={{ color: 'var(--c-reussi)' }}>✓ dans la règle</span>
                  : <span style={{ color: 'var(--c-attente)' }}>hors de la règle : à vérifier</span>}
              </p>
              {o.cours.length === 0 && <p className="text-second text-slate-500">Tous les cours tombent sur un multiple du dossier.</p>}
              {o.cours.map(c => (
                <div key={c.code} className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="min-w-0"><b>{c.code}</b> {c.nom} · {nb(c.avant)} p. pour {nb(c.dp)} au dossier (× {nb(c.multiple_avant)})</span>
                  <span className="segments">
                    <button type="button" disabled={!c.basculable} className={c.mode === 'A' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => poser(c.code, 'A')}
                      title={c.basculable ? '' : 'Le cours est sous son dossier : il ne peut que se compléter'}>
                      {nb(c.bascule)} p. en autonomie</button>
                    <button type="button" className={c.mode === 'B' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => poser(c.code, 'B')}>
                      + {nb(c.complete)} p. de cours</button>
                  </span>
                  <span className="text-second text-slate-500">→ {nb(c.apres)} p. (× {c.multiple_apres})</span>
                </div>))}
            </div>))}
          {n > 0 && (
            <Tableau dense>
              <TableauEntete>
                <Th>Cours</Th><Th>Activité</Th><Th>Groupe</Th><Th>Professeur</Th>
                <Th align="droite">Périodes</Th><Th align="droite">Autonomie</Th>
              </TableauEntete>
              <tbody>
                {d.lignes.map(l => (
                  <Tr key={l.id}>
                    <Td>{l.code_cours}</Td>
                    <Td>{l.activite || '—'}</Td>
                    <Td>{l.groupe || '—'}</Td>
                    <Td>{l.professeur || <span className="text-slate-400">— à désigner —</span>}</Td>
                    <Td align="droite">{l.per_avant === l.per_apres ? nb(l.per_avant) : <>{nb(l.per_avant)} → <b>{nb(l.per_apres)}</b></>}</Td>
                    <Td align="droite">{l.aut_avant === l.aut_apres ? nb(l.aut_avant) : <>{nb(l.aut_avant)} → <b>{nb(l.aut_apres)}</b></>}</Td>
                  </Tr>))}
              </tbody>
            </Tableau>)}
        </div>
      )}
    </Fenetre>
  );
}
