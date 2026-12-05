// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES REFUS EN SECONDE SESSION ET LE PAE (3.5.029, Charles, 1er novembre 2026). À la clôture d'une séance de seconde
 * session, Lucie signale chaque refusé dont le PAE porte des unités qui ont l'unité refusée en prérequis (en cascade).
 * Ici, le secrétariat ouvre l'aperçu — unités à retirer, frais, dette, remboursement, texte qui partira — puis
 * « Retirer et prévenir » : retrait par la porte du PAE, remboursement noté dans Finances, message dans l'espace de
 * l'étudiant s'il lui est ouvert, sinon courriel. La coordination lit les dossiers de ses sections. Serveur :
 * lib/refusSeconde.js, routes/refusSeconde.js.
 */
import { useCallback, useEffect, useState } from 'react';
import { IconPlaylistX, IconCheck, IconX } from '@tabler/icons-react';
import { Fenetre, PastilleEtat, BulleAide, MenuPoints } from './ui.jsx';
import { FriseEtapes } from './graphiques.jsx';
import { authHeaders } from '../lib/api.js';
import { useDroits } from '../lib/droits.js';
import { saisir, demander } from '../lib/dialogue.jsx';

const jour = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const euros = n => `${Number(n || 0).toFixed(2).replace('.', ',')} €`;
const STATUT = { a_traiter: ['surveiller', 'à traiter'], traite: ['reussi', 'traité'], sans_suite: ['indisponible', 'sans suite'],
  non_admis: ['indisponible', 'inscrit, non admis'], sans_objet: ['indisponible', 'sans objet'] };

async function appel(methode, chemin, corps) {
  const r = await fetch(`/api/refus-seconde${chemin}`, { method: methode, headers: { ...authHeaders(), ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}

function Apercu({ d, peutAgir, onFait }) {
  const [a, setA] = useState(null);
  const [ues, setUes] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [encours, setEncours] = useState(false);
  const [etape, setEtape] = useState('unites');   // 3.5.986 — le dossier se lit en train : Unités → Frais → Message
  useEffect(() => {
    setErreur(null);
    appel('POST', `/${d.id}/apercu`, ues ? { ues } : {}).then(x => { setA(x); if (!ues) setUes(x.suites.map(s => s.ue_num)); })
      .catch(e => setErreur(e.message));
  }, [d.id, ues]);
  if (erreur) return <div className="bloc-etat px-3 py-2 text-sm" data-etat="corriger">{erreur}</div>;
  if (!a) return <p className="text-sm text-slate-500">Calcul…</p>;
  const basculer = u => setUes(l => (l.includes(u) ? l.filter(x => x !== u) : [...l, u]));
  const retirer = async () => {
    if (!(await demander(`Retirer ${a.retirees.length} unité(s) du PAE de ${a.etudiant.nom.toUpperCase()} ${a.etudiant.prenom} et le prévenir (${a.canal === 'espace' ? 'message dans son espace' : 'courriel'}) ?`))) return;
    setEncours(true);
    try { await appel('POST', `/${d.id}/traiter`, { ues }); onFait(); } catch (e) { setErreur(e.message); } finally { setEncours(false); }
  };
  const sansSuite = async () => {
    const motif = await saisir({ message: 'Pourquoi ce dossier reste-t-il sans suite ? (trace interne)', multiligne: true, obligatoire: true });
    if (!motif) return;
    try { await appel('POST', `/${d.id}/sans-suite`, { motif }); onFait(); } catch (e) { setErreur(e.message); }
  };
  /* INSCRIT, NON ADMIS (3.5.845, Charles : un SLE ne se désinscrit pas, mais ne suit ni les cours ni les examens). */
  const nonAdmis = async () => {
    const motif = await saisir({ titre: 'Garder inscrit, non admis',
      message: `${a.etudiant.nom.toUpperCase()} ${a.etudiant.prenom} reste inscrit(e) à ${a.retirees.map(x => `l’UE ${x.ue_num}`).join(', ')}, mais n’en suit ni les cours ni les examens tant que l’UE ${a.refusee.ue_num} n’est pas acquise : hors des groupes, des listes d’examen, des feuilles de notes, des présences et des stages. Les frais ne changent pas ; rien n’est envoyé à l’étudiant.\n\nPourquoi ?`,
      valeur: 'Étudiant SLE : la désinscription lui ferait perdre son titre de séjour.', multiligne: true, obligatoire: true, confirmer: 'Garder inscrit, non admis' });
    if (!motif) return;
    setEncours(true);
    try { await appel('POST', `/${d.id}/non-admis`, { ues, motif }); onFait(); } catch (e) { setErreur(e.message); } finally { setEncours(false); }
  };
  /* 3.5.986 — LE DOSSIER SE LIT EN PETIT TRAIN (Charles, 4 décembre 2026) : Unités → Frais → Message, un « Étape suivante » en
     bas ; « Retirer et prévenir » à la dernière étape, « Sans suite » et « Garder inscrit, non admis » dans « Plus ». */
  const ordre = a.retirees.length ? ['unites', 'frais', 'message'] : ['unites', 'message'];
  const rang = ordre.indexOf(etape) < 0 ? 0 : ordre.indexOf(etape);
  const LIB = { unites: 'Unités', frais: 'Frais', message: 'Message' };
  return (
    <div className="space-y-3 text-second">
      <div className="flex items-center gap-3">
        <div className="flex-1 max-w-sm">
          <FriseEtapes compacte choisie={ordre[rang]} onChoisir={setEtape}
            etapes={ordre.map((k, i) => ({ cle: k, libelle: LIB[k], etat: i < rang ? 'fait' : i === rang ? 'courant' : 'avenir' }))} />
        </div>
        <span className="ml-auto" />
        {peutAgir && <MenuPoints libelle="Plus" items={[
          { label: 'Garder inscrit, non admis…', disabled: encours || !a.retirees.length, onClick: nonAdmis },
          { label: 'Sans suite…', disabled: encours, onClick: sansSuite },
        ]} />}
      </div>
      {ordre[rang] === 'unites' && (
      <div>
        <div className="intertitre">Unités qui ont l’UE {a.refusee.ue_num} en prérequis</div>
        {a.suites.length ? a.suites.map(s => (
          <label key={`${s.annee}-${s.ue_num}`} className="flex items-center gap-2 py-0.5">
            <input type="checkbox" disabled={!peutAgir} checked={ues?.includes(s.ue_num)} onChange={() => basculer(s.ue_num)} />
            <span className="tabular-nums text-slate-500">UE {s.ue_num}</span> {s.ue_nom} <span className="text-slate-400">· {s.annee}</span>
          </label>)) : <p className="text-slate-500 m-0">Plus aucune au programme : le dossier peut se fermer « sans suite ».</p>}
      </div>)}
      {ordre[rang] === 'frais' && (
        <div>
          <div className="intertitre">Les frais (hors forfait de VA et hors partie fixe)</div>
          <p className="m-0">Ces unités valent <b>{euros(a.frais.baisse)}</b>
            {a.frais.deduit > 0 && <> — <b>{euros(a.frais.deduit)}</b> déduits de ce que l’étudiant doit encore</>}
            {a.frais.rembourse > 0 && <> — <b>{euros(a.frais.rembourse)}</b> à lui rembourser (noté dans sa fiche → Finances)</>}
            {a.frais.baisse === 0 && <> : rien à rembourser</>}.</p>
        </div>)}
      {ordre[rang] === 'message' && (
      <div>
        <div className="intertitre">Ce qu’il recevra — {a.canal === 'espace' ? 'message dans son espace' : a.canal === 'courriel' ? `courriel à ${a.adresse}` : 'aucune adresse : à prévenir à la main'}</div>
        <div className="font-semibold text-iip-texte">{a.texte.objet}</div>
        <pre className="whitespace-pre-wrap font-sans text-second text-slate-700 m-0 mt-1 border-l-2 border-slate-200 pl-3">{a.texte.corps}</pre>
      </div>)}
      <div className="flex flex-wrap gap-2">
        {rang < ordre.length - 1
          ? null
          : peutAgir && (
            <button type="button" className="bouton bouton-fort inline-flex items-center gap-1.5" disabled={encours || !a.retirees.length} onClick={retirer}>
              <IconCheck size={15} /> {encours ? 'En cours…' : 'Retirer et prévenir'}</button>)}
      </div>
    </div>
  );
}

export default function RefusSeconde({ onFermer }) {
  const { passe } = useDroits();
  const peutAgir = passe('admin', 'editeur');
  const [l, setL] = useState(null);
  const [voir, setVoir] = useState('a_traiter');
  const [ouvert, setOuvert] = useState(null);
  const [erreur, setErreur] = useState(null);
  const charger = useCallback(() => appel('GET', '').then(setL).catch(e => setErreur(e.message)), []);
  useEffect(() => { charger(); }, [charger]);
  const liste = (l || []).filter(d => voir === 'tout' || d.statut === voir);
  const n = (l || []).filter(d => d.statut === 'a_traiter').length;
  return (
    <Fenetre icone={IconPlaylistX} titre="Refus en 2e session — unités à retirer du PAE" large="grande" onFermer={onFermer}>
      <div className="space-y-4">
        {erreur && <div className="bloc-etat px-3 py-2 text-sm" data-etat="corriger">{erreur}</div>}
        {/* 3.5.986 — Une barre, une ligne : les dossiers à regarder, le sens de l'écran dans « ? », le geste SLE en lot dans « Plus ». */}
        <div className="flex flex-nowrap items-center gap-2">
          <div className="segments">
            {[['a_traiter', `À traiter (${n})`], ['tout', 'Tous']].map(([k, t]) => (
              <button key={k} type="button" onClick={() => setVoir(k)}
                className={`px-2.5 py-1 text-second ${voir === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{t}</button>))}
          </div>
          <BulleAide titre="Les refus en 2e session">Une unité refusée en seconde session bloque celles qui l’ont en prérequis : on les retire, l’étudiant est prévenu, le remboursement se note.</BulleAide>
          <span className="ml-auto" />
          <MenuPoints libelle="Plus" items={[
            { label: 'Garder inscrits, non admis — tous les SLE…', cache: !(peutAgir && n > 0), onClick: async () => {
            try {
              const sim = await appel('POST', '/sle-non-admis', { simulation: true });
              if (!sim.dossiers.length) { setErreur('Aucun étudiant SLE parmi les dossiers à traiter.'); return; }
              const motif = await saisir({ titre: `Garder inscrits, non admis — ${sim.dossiers.length} étudiant(s) SLE`,
                message: sim.dossiers.map(x => `${x.nom} — UE ${x.ue_num} refusée → ${x.suites.map(u => `UE ${u}`).join(', ')}`).join('\n')
                  + '\n\nIls restent inscrits à ces unités, sans accès aux cours ni aux examens. Les frais ne changent pas ; rien ne leur est envoyé. Motif :',
                valeur: 'Étudiant SLE : la désinscription lui ferait perdre son titre de séjour.', multiligne: true, obligatoire: true, confirmer: 'Garder inscrits, non admis' });
              if (!motif) return;
              const r = await appel('POST', '/sle-non-admis', { simulation: false, motif });
              setErreur(r.refus?.length ? `${r.faits} fait(s) ; ${r.refus.length} refusé(s) : ${r.refus.map(x => x.erreur).join(' · ')}` : null);
              charger();
            } catch (e) { setErreur(e.message); } } },
          ]} />
        </div>
        {!l ? <p className="text-sm text-slate-500">Chargement…</p> : !liste.length
          ? <p className="text-sm text-slate-500">{voir === 'a_traiter' ? 'Aucun dossier à traiter.' : 'Aucun dossier.'}</p>
          : liste.map(d => (
            <section key={d.id} className="bloc-etat px-4 py-3 space-y-2" data-etat={STATUT[d.statut]?.[0] || 'neutre'}>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="text-left text-sm font-semibold text-iip-texte flex-1 min-w-0" onClick={() => setOuvert(o => (o === d.id ? null : d.id))}>
                  {d.nom.toUpperCase()} {d.prenom}
                  <span className="font-normal text-slate-500"> · {d.section || '—'} · refusé(e) en 2e session à l’UE {d.ue_num} {d.ue_nom} ({d.annee_scolaire}) · signalé le {jour(d.cree_le)}</span></button>
                <PastilleEtat etat={STATUT[d.statut]?.[0]}>{STATUT[d.statut]?.[1]}</PastilleEtat>
              </div>
              {d.statut === 'a_traiter' && ouvert === d.id && <Apercu d={d} peutAgir={peutAgir} onFait={() => { setOuvert(null); charger(); }} />}
              {d.statut === 'a_traiter' && ouvert !== d.id && (
                <div className="text-second text-slate-600">À retirer : {d.suites.map(s => `UE ${s.ue_num}`).join(', ')} —{' '}
                  <button type="button" className="underline" onClick={() => setOuvert(d.id)}>voir l’aperçu</button></div>)}
              {d.statut === 'traite' && (
                <div className="text-second text-slate-600">Retirées : {(d.retirees || []).map(s => `UE ${s.ue_num}`).join(', ') || '—'} · par {d.traite_par} le {jour(d.traite_le)}
                  {d.remboursement > 0 ? ` · remboursement ${euros(d.remboursement)}` : ''}{d.dette_deduite > 0 ? ` · déduit de la dette ${euros(d.dette_deduite)}` : ''}
                  {d.avis ? ` · prévenu par ${d.avis === 'espace' ? 'son espace' : 'courriel'}` : ' · non prévenu (aucune adresse)'}</div>)}
              {d.statut === 'non_admis' && <div className="text-second text-slate-600">Inscrit, non admis : {(d.conservees || []).map(s => `UE ${s.ue_num}`).join(', ') || '—'} · {d.traite_par}, {jour(d.traite_le)} : « {d.motif_sans_suite} »</div>}
              {d.statut === 'sans_objet' && <div className="text-second text-slate-600">Sans objet — {jour(d.traite_le)} : « {d.motif_sans_suite} »</div>}
              {d.statut === 'traite' && d.reussie_depuis ? <div className="text-second" style={{ color: 'var(--c-attente)' }}>L’unité a été réussie depuis : les unités retirées du PAE sont peut-être à remettre.</div> : null}
              {d.statut === 'sans_suite' && <div className="text-second text-slate-600">Sans suite — {d.traite_par}, {jour(d.traite_le)} : « {d.motif_sans_suite} »</div>}
            </section>))}
      </div>
    </Fenetre>
  );
}
