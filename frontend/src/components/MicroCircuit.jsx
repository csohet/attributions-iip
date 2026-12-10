// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE CIRCUIT DE VALIDATION D'UNE MICROCERTIFICATION (logigramme validé le 10 décembre 2026) et LES RÉGLAGES DE L'INSTANCE :
 * proposition → contrôle des règles → avis pédagogique → validation → publication → délivrance. L'état se lit du serveur ;
 * chaque décision garde qui, quand et son motif. Les règles « bloquent », « signalent » ou sont éteintes, au choix de l'instance.
 */
import { useEffect, useState } from 'react';
import { appelMicro } from '../lib/microAppel.js';
import { informer, saisir } from '../lib/dialogue.jsx';
import { Fenetre } from './ui.jsx';

const date = d => (d ? new Date(d.replace(' ', 'T') + 'Z').toLocaleDateString('fr-BE') : '');
const PAS = [['brouillon', 'Proposition'], ['soumise', 'Avis'], ['avis', 'Validation'], ['validee', 'Publiée']];
const RANG = { brouillon: 0, renvoyee: 0, soumise: 1, avis: 2, validee: 3, refusee: 3 };
const GESTE = { soumettre: 'Proposée', avis: 'Avis', valider: 'Validée', renvoyer: 'Renvoyée', refuser: 'Refusée', nouvelle_version: 'Nouvelle version' };
const SENS = { favorable: 'favorable', reserve: 'réservé', defavorable: 'défavorable' };

export function CircuitValidation({ base, m, setM, lecture, reglages }) {
  const c = m.circuit, k = m.controle;
  if (!c) return null;
  const poser = async (geste, extra = {}) => {
    try { setM(await appelMicro(`${base}/circuit`, { method: 'POST', body: JSON.stringify({ geste, ...extra }) })); }
    catch (e) { informer(`❌ ${e.message}`); }
  };
  const motiver = async (geste, question, confirmer) => { const t = await saisir({ message: question, obligatoire: true, multiligne: true, confirmer }); if (t?.trim()) poser(geste, { texte: t }); };
  const avis = async sens => {
    const t = await saisir({ titre: `Avis ${SENS[sens]}`, message: sens === 'favorable' ? 'Un commentaire (facultatif) :' : 'Le motif (obligatoire) :',
      obligatoire: sens !== 'favorable', multiligne: true, confirmer: 'Rendre l’avis' });
    if (t == null || (sens !== 'favorable' && !t.trim())) return;
    poser('avis', { sens, texte: t });
  };
  const rang = RANG[c.etat] ?? 0, couleur = c.etat === 'validee' ? 'v' : ['refusee', 'renvoyee'].includes(c.etat) ? 'o' : '';
  return <div className="f-bloc">
    <div className="f-tete"><div className="flex-1"><div className="tt">Le circuit de validation</div>
      <div className="ss">Version {c.version}{reglages ? ` · validée par : ${reglages.instance}` : ''}</div></div>
      <span className={`f-pastille ${couleur}`}>{c.libelle.toLowerCase()}</span></div>
    <div className="f-corps space-y-3 text-sm">
      <div className="f-barre" style={{ gridTemplateColumns: "repeat(4, 1fr)" }} title="Proposition · avis · validation · publiée">{PAS.map(([cle], i) => <i key={cle} className={i <= rang && c.etat !== 'refusee' ? 'p2' : ''} />)}</div>
      {c.modele && <p className="text-slate-500">Le modèle est réputé validé : il montre la délivrance de bout en bout.</p>}

      {k && <div className="space-y-1">
        <div className="f-kicker">Le contrôle des règles</div>
        {k.regles.map(r => <div key={r.cle} className="flex gap-2" title={r.fondement}>
          <span style={{ color: r.ok ? 'var(--f-vert)' : r.mode === 'bloque' ? 'var(--c-refuse)' : 'var(--f-ocre)' }}>{r.ok ? '✓' : r.mode === 'bloque' ? '✕' : '!'}</span>
          <span className="flex-1">{r.titre}{!r.ok && <span className="text-slate-500"> — {r.detail} {r.mode === 'bloque' ? '(empêche la validation)' : '(avertissement)'}</span>}</span></div>)}
      </div>}

      {!lecture && !c.modele && <div className="flex flex-wrap gap-2">
        {['brouillon', 'renvoyee'].includes(c.etat) && <button className="f-btn fort" disabled={!!k?.bloquants.length}
          title={k?.bloquants.length ? 'Une règle empêche encore la validation' : ''} onClick={() => poser('soumettre')}>Proposer à la validation</button>}
        {c.etat === 'soumise' && <>
          <button className="f-btn fort" onClick={() => avis('favorable')}>Avis favorable</button>
          <button className="f-btn" onClick={() => avis('reserve')}>Avis réservé</button>
          <button className="f-btn" onClick={() => avis('defavorable')}>Avis défavorable</button></>}
        {c.etat === 'avis' && <button className="f-btn fort" onClick={() => poser('valider')}>Valider et publier</button>}
        {['soumise', 'avis'].includes(c.etat) && <>
          <button className="f-btn" onClick={() => motiver('renvoyer', 'Renvoyer à l’établissement — ce qu’il faut revoir :', 'Renvoyer')}>Renvoyer</button>
          <button className="f-btn" onClick={() => motiver('refuser', 'Refuser — le motif :', 'Refuser')}>Refuser</button></>}
      </div>}
      {c.etat === 'validee' && !c.modele && <p className="text-xs text-slate-500">Toute modification du cahier des charges ou des UE crée une version nouvelle, qui repasse le contrôle, l’avis et la validation.</p>}
      {c.etat !== 'validee' && !c.modele && <p className="text-xs text-slate-500">Tant qu’elle n’est pas validée, seuls les apprenants d’essai reçoivent une attestation (spécimen).</p>}

      {c.decisions.length > 0 && <div className="space-y-1 border-t pt-2">
        <div className="f-kicker">Les décisions</div>
        {c.decisions.map(x => <div key={x.id} className="text-xs">
          <b>{GESTE[x.geste] || x.geste}{x.sens ? ` ${SENS[x.sens]}` : ''}</b> · v{x.version} · {x.par || '—'} · {date(x.le)}
          {x.texte && <div className="text-slate-600 whitespace-pre-line">{x.texte}</div>}</div>)}
      </div>}
    </div>
  </div>;
}

/* LES RÉGLAGES DE L'INSTANCE : qui valide, qui rend l'avis, chaque règle, la conservation des données des apprenants. */
export function ReglagesInstance({ onFermer, lecture }) {
  const [r, setR] = useState(null);
  useEffect(() => { appelMicro('/api/dossiers-fwb/micro/reglages').then(setR).catch(e => informer(`❌ ${e.message}`)); }, []);
  const ecrire = async x => { try { setR(await appelMicro('/api/dossiers-fwb/micro/reglages', { method: 'PUT', body: JSON.stringify(x) })); } catch (e) { informer(`❌ ${e.message}`); } };
  return <Fenetre titre="Les réglages de l’instance" large onFermer={onFermer}>
    {!r ? <p className="text-sm text-slate-400">Chargement…</p> : <div className="felsi space-y-4 text-sm">
      <p className="text-slate-600">Ces réglages appartiennent à l’instance qui valide les microcertifications. En attendant sa décision, la direction les tient. Chaque changement est consigné.</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="f-champ"><span>Qui valide</span><input disabled={lecture} defaultValue={r.instance} onBlur={e => e.target.value !== r.instance && ecrire({ instance: e.target.value })} /></label>
        <label className="f-champ"><span>Qui rend l’avis pédagogique</span><input disabled={lecture} defaultValue={r.avis} onBlur={e => e.target.value !== r.avis && ecrire({ avis: e.target.value })} /></label>
      </div>
      <div>
        <div className="f-kicker mb-1">Les règles de configuration</div>
        <table className="f-table"><thead><tr><th>Règle</th><th>Valeur</th><th>Si la règle n’est pas respectée</th></tr></thead><tbody>
          {r.catalogue.map(x => { const v = r.regles[x.cle]; return <tr key={x.cle}>
            <td>{x.titre.replace('{valeur}', v.valeur ?? '')}<div className="text-xs text-slate-500">{x.fondement}</div></td>
            <td style={{ width: 90 }}>{x.a_valeur && <input type="number" min="1" disabled={lecture} className="w-20 border px-1" defaultValue={v.valeur}
              onBlur={e => Number(e.target.value) !== v.valeur && ecrire({ regles: { [x.cle]: { valeur: Number(e.target.value) } } })} />}</td>
            <td style={{ width: 380 }}><div className="f-seg">{[['bloque', 'Empêche la validation'], ['signale', 'Avertit seulement'], ['eteinte', 'Pas vérifiée']].map(([m, l]) => (
              <button key={m} type="button" disabled={lecture} className={v.mode === m ? 'on' : ''} onClick={() => ecrire({ regles: { [x.cle]: { mode: m } } })}>{l}</button>))}</div></td>
          </tr>; })}
        </tbody></table>
      </div>
      <div>
        <div className="f-kicker mb-1">La conservation des données des apprenants</div>
        <label className="flex items-center gap-2">Effacer nom, naissance et adresse
          <input type="number" min="1" max="50" disabled={lecture} className="w-16 border px-1" defaultValue={r.conservation_ans}
            onBlur={e => Number(e.target.value) !== r.conservation_ans && ecrire({ conservation_ans: Number(e.target.value) })} />
          ans après la délivrance.</label>
        <p className="text-xs text-slate-500 mt-1">La preuve reste : numéro, référence, intitulé et date de l’attestation. Le QR continue de répondre « authentique » — il ne montre de toute façon aucun nom.</p>
      </div>
    </div>}
  </Fenetre>;
}
