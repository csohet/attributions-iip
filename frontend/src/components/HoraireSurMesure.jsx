// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'HORAIRE D'EXAMENS SUR MESURE (Locaux du campus → 5. Examens → 5.3). Le calcul : `lib/horaireSurMesure.js` ; le serveur :
 * `lib/horaireSurMesure.js` (déplacements et décisions, renforts, disponibilités). Trois temps : les déplacements proposés (chaque école
 * décide les siens — l'IIP ici, la HELB par son lien), puis les surveillants placés selon les disponibilités et la charge, posés d'un geste.
 */
import { useEffect, useMemo, useState } from 'react';
import { proposerSessionJanvier, surveillanceSession } from '../lib/sessionJanvier.js';
import { chercherDeplacements, proposerSurveillants, duEnMinutes, SURVEILLANCES_MINIMUM, dateC, heure } from '../lib/horaireSurMesure.js';
import { authHeaders } from '../lib/api.js';
import { saisir } from '../lib/dialogue.jsx';
import { estLienComplet } from '../lib/lienComplet.js';
import { TuileEtat, EnteteCarte, Encadre, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat } from './ui.jsx';

const hm = min => { const m = Math.round(min || 0); return `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
const ETAT = { propose: ['attente', 'à décider'], accepte: ['reussi', 'accepté'], refuse: ['refuse', 'refusé'] };

export default function HoraireSurMesure({ donnees: D0, simulationId, jeton = null, code = null, onDonnees = null }) {
  const pub = !simulationId && !!jeton;
  const [D, setD] = useState(D0);
  useEffect(() => { setD(D0); }, [D0]);
  const [dispo, setDispo] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [calcul, setCalcul] = useState(null);         // { deplacements, avant, apres, examines, complet }
  const [avance, setAvance] = useState(null);
  const [gainMin, setGainMin] = useState(2);
  const [ecole, setEcole] = useState('tous');
  const [prop, setProp] = useState(null);             // la proposition de surveillants
  const [renfort, setRenfort] = useState('');
  const [maxRenfort, setMaxRenfort] = useState(16);
  const [plafond, setPlafond] = useState(() => Number(typeof localStorage !== 'undefined' && localStorage.getItem('lucie.examens.plafond')) || 3);
  const [auteur, setAuteur] = useState(() => (typeof localStorage !== 'undefined' && localStorage.getItem('lucie.salles.auteur')) || '');
  const [occupe, setOccupe] = useState(false);

  const ex = D?.examens;
  const jours = useMemo(() => (ex ? [...new Set(ex.lignes.map(l => l.date).filter(Boolean))].sort() : []), [ex]);
  const P = useMemo(() => (ex ? proposerSessionJanvier(D) : null), [D, ex]);
  const S = useMemo(() => (P ? surveillanceSession(D, P) : []), [D, P]);
  const valide = ex?.statut === 'valide';

  const api = async (url, methode = 'GET', corps) => {
    setErreur(null);
    const base = pub ? `/api/simulateur-salles/public/${jeton}` : `/api/simulateur-salles/${simulationId}`;
    const r = await fetch(`${base}/${url}`, { method: methode,
      headers: { 'Content-Type': 'application/json', ...(pub ? { ...(code ? { 'X-Code-Acces': code } : {}), ...(auteur ? { 'X-Auteur': encodeURIComponent(auteur) } : {}) } : authHeaders()) },
      body: corps ? JSON.stringify(corps) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    return j;
  };
  const recharger = async () => {
    if (pub) { const j = await api(''); setD(j.donnees); onDonnees?.(j.donnees); return; }
    const r = await fetch(`/api/simulateur-salles/${simulationId}`, { headers: authHeaders() });
    const j = await r.json(); if (r.ok) { setD(j.donnees); onDonnees?.(j.donnees); }
  };
  useEffect(() => {
    if (pub || !simulationId || !jours.length) return;
    api(`examens/disponibilites?du=${jours[0]}&au=${jours[jours.length - 1]}`).then(setDispo).catch(e => setErreur(e.message));
  }, [simulationId, jours.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ex || !P) return <Encadre etat="neutre">Aucun horaire des examens n’a été déposé sur cette période.</Encadre>;

  const enregistres = ex.deplacements || [];
  const parCle = new Map(ex.lignes.map(l => [`${(l.deplace || l).date}|${(l.deplace || l).h1}|${String(l.intitule || '').trim()}`, l]));
  const manque = S.reduce((t, g) => t + g.manque, 0), faut = S.reduce((t, g) => t + g.faut, 0);

  /* 1. Les déplacements */
  const chercher = async () => {
    setCalcul(null); setAvance(0);
    try { setCalcul(await chercherDeplacements(D, dispo, { auPas: setAvance })); } catch (e) { setErreur(e.message); } finally { setAvance(null); }
  };
  const retenus = (calcul?.deplacements || []).filter(d => d.gain >= gainMin);
  const enregistrer = async () => {
    setOccupe(true);
    try { await api('examens/deplacements', 'PUT', { deplacements: retenus.map(d => ({ cle: d.cle, date: d.date, h1: d.h1, h2: d.h2, gain: d.gain, raison: d.raison })) }); setCalcul(null); await recharger(); }
    catch (e) { setErreur(e.message); } finally { setOccupe(false); }
  };
  const decider = async (d, statut) => {
    let motif = null;
    if (statut === 'refuse') { motif = await saisir({ message: 'Pourquoi ce déplacement est-il refusé ?', obligatoire: true }); if (!motif) return; }
    if (pub && auteur.trim().length < 2) { setErreur('Donnez votre nom : il signe la décision.'); return; }
    setOccupe(true);
    try { await api('examens/deplacement', 'PUT', { cle: d.cle, statut, motif }); await recharger(); }
    catch (e) { setErreur(e.message); } finally { setOccupe(false); }
  };
  const visibles = enregistres.filter(d => ecole === 'tous' || d.ecole === ecole);
  const compte = st => enregistres.filter(d => d.statut === st && (ecole === 'tous' || d.ecole === ecole)).length;

  /* 2. Les surveillants */
  const proposer = () => setProp(proposerSurveillants(S, dispo, { maxRenfort: Math.max(0, Number(maxRenfort) || 0) * 60, D, plafond: Math.max(1, Number(plafond) || 3) }));
  const poser = async () => {
    setOccupe(true);
    try {
      const r = await api('examens/surveillants/lot', 'POST', { surveillances: prop.propositions.map(p => ({ date: p.date, local: p.local, h1: p.h1, h2: p.h2, nom: p.nom })) });
      setErreur(null); setProp(null); await recharger();
      setErreur(`${r.poses} surveillance${r.poses > 1 ? 's' : ''} posée${r.poses > 1 ? 's' : ''}${r.deja ? ` (${r.deja} déjà là)` : ''} : elles paraissent dans le gestionnaire.`);
    } catch (e) { setErreur(e.message); } finally { setOccupe(false); }
  };
  const gererRenfort = async (nom, retirer = false) => {
    try { const r = await api('examens/renfort', 'PUT', { nom, retirer }); setDispo(x => ({ ...x, renforts: r })); setRenfort(''); setProp(null); }
    catch (e) { setErreur(e.message); }
  };

  const ligneDepl = (d, calculee = false) => {
    const l = calculee ? null : parCle.get(d.cle);
    const [date0, h0] = d.cle.split('|');
    const de = calculee ? d.de : { date: date0, h1: Number(h0), h2: Number(h0) + ((l?.deplace ? l.h2 - l.h1 : (l?.h2 ?? 0) - (l?.h1 ?? 0)) || 120) };
    const quoi = calculee ? d : l || { section: '', annee: '', intitule: d.cle.split('|').slice(2).join('|') };
    const peutDecider = !valide && d.statut && (pub ? d.ecole === 'HELB' : estLienComplet() || d.ecole === 'IIP');
    return (
      <Tr key={d.cle}>
        <Td><PastilleEtat etat="neutre">{d.ecole || quoi.ecole || '—'}</PastilleEtat></Td>
        <Td><b>{`${quoi.section || ''} ${quoi.annee || ''}`.trim()}</b><div className="text-second text-slate-500 truncate max-w-[22rem]" title={quoi.intitule}>{quoi.intitule}{quoi.eff ? ` · ${quoi.eff} étudiants` : ''}</div></Td>
        <Td className="whitespace-nowrap">{dateC(de.date)} · {heure(de.h1)}</Td>
        <Td className="whitespace-nowrap font-semibold">{dateC(d.date)} · {heure(d.h1)}–{heure(d.h2)}</Td>
        <Td align="droite" className="tabular-nums">{d.gain ?? '—'}</Td>
        <Td className="text-second">{d.raison}</Td>
        {!calculee && <Td className="whitespace-nowrap">
          <PastilleEtat etat={ETAT[d.statut]?.[0]}>{ETAT[d.statut]?.[1]}</PastilleEtat>
          {d.statut === 'refuse' && d.motif && <div className="text-second text-slate-500">{d.motif}</div>}
          {d.decide_par && <div className="text-second text-slate-500">{d.decide_par}</div>}
          {peutDecider && <div className="flex gap-1 mt-1">
            {d.statut !== 'accepte' && <button type="button" className="bouton" disabled={occupe} onClick={() => decider(d, 'accepte')}>Accepter</button>}
            {d.statut !== 'refuse' && <button type="button" className="bouton" disabled={occupe} onClick={() => decider(d, 'refuse')}>Refuser</button>}
            {d.statut !== 'propose' && <button type="button" className="bouton" disabled={occupe} onClick={() => decider(d, 'propose')}>Remettre</button>}
          </div>}
          {!peutDecider && d.statut === 'propose' && <div className="text-second text-slate-500">{d.ecole === 'HELB' ? 'à décider par la HELB' : 'à décider par l’IIP'}</div>}
        </Td>}
      </Tr>);
  };

  const sansCharge = dispo && !dispo.enseignants.length;
  return (
    <div className="campus space-y-4">
      {erreur && <Encadre etat={/posée|déjà là/.test(erreur) ? 'reussi' : 'corriger'}>{erreur}</Encadre>}
      {valide && <Encadre etat="neutre">La session est validée : on lit, on ne modifie plus. La direction peut la rouvrir.</Encadre>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <TuileEtat etat="neutre" valeur={faut} libelle="surveillants nécessaires" precision="selon la règle de chaque local" />
        <TuileEtat etat={manque ? 'corriger' : 'reussi'} valeur={manque} libelle="encore à trouver" precision="locaux sans assez de surveillants" />
        <TuileEtat etat="disponible" valeur={enregistres.filter(d => d.statut === 'accepte').length} libelle="déplacements acceptés" precision={`${enregistres.filter(d => d.statut === 'propose').length} à décider`} />
        {!pub && <TuileEtat etat="neutre" valeur={dispo ? dispo.enseignants.length : '…'} libelle="personnes qui surveillent"
          precision={dispo ? `${dispo.enseignants.filter(e => (e.ecole || 'IIP') === 'IIP').length} IIP · ${dispo.enseignants.filter(e => (e.ecole || 'IIP') !== 'IIP').length} HELB et ASBL · ${dispo.avec_agenda} avec un agenda` : ''} />}
      </div>

      {!pub && <Encadre etat="neutre" titre="La règle">
        Tout le campus surveille, IIP et HELB. Chacun doit <b>4 h de surveillance par dixième de charge</b> (une demi-journée = deux examens de 2 h), et <b>au moins {SURVEILLANCES_MINIMUM} surveillances</b>,
        quelle que soit sa charge — c’est le dû de qui n’a pas de charge encodée (la HELB). Ce qu’il surveille déjà compte, titulaire compris ; interroger et corriger comptent dans les heures.
        Les renforts (secrétariat, personnel) ne viennent qu’après.
        Ses disponibilités viennent de son agenda (rouge = jamais, orange = en dernier) et de ses cours pendant la session.
        {dispo && !dispo.avec_agenda && <> Aucun enseignant n’a encore peint son agenda : tous sont tenus pour libres, sauf pendant leurs cours.</>}
      </Encadre>}

      {/* 1. LES DÉPLACEMENTS */}
      <section className="carte">
        <EnteteCarte titre="1 · Les déplacements" sous="Un écrit avancé ou reculé dans la même semaine rejoint un autre écrit à la même heure : un local partagé en A/B, des surveillants de moins.">
          {!pub && !valide && <div className="flex items-center gap-2 flex-nowrap">
            <span className="text-second text-slate-500">Gain minimum</span>
            <div className="segments">{[1, 2, 3].map(g => <button key={g} type="button" aria-pressed={gainMin === g} onClick={() => setGainMin(g)}>{g}</button>)}</div>
            <button type="button" className="bouton" disabled={!dispo || avance != null} onClick={chercher}>{avance != null ? `Calcul… ${Math.round(avance * 100)} %` : 'Chercher les déplacements'}</button>
          </div>}
        </EnteteCarte>
        <div className="p-4 space-y-3">
          {calcul && <>
            <p className="text-sm">Sur toute la session, <b>{calcul.avant}</b> surveillants nécessaires dans l’horaire actuel, <b>{calcul.apres}</b> avec tous les déplacements trouvés ;
              {' '}<b>{retenus.length}</b> déplacement{retenus.length > 1 ? 's' : ''} font gagner au moins {gainMin} surveillant{gainMin > 1 ? 's' : ''} chacun
              ({retenus.reduce((t, d) => t + d.gain, 0)} en tout).{!calcul.complet && ' Le calcul s’est arrêté avant la fin : relancez-le après avoir décidé.'}</p>
            {retenus.length > 0 && <Tableau className="!border-0 !rounded-none" dense>
              <TableauEntete><Th>École</Th><Th>Examen</Th><Th>Dans le fichier</Th><Th>Proposé</Th><Th align="droite">Gain</Th><Th>Pourquoi</Th></TableauEntete>
              <tbody>{retenus.map(d => ligneDepl(d, true))}</tbody>
            </Tableau>}
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" className="bouton bouton-fort" disabled={occupe || !retenus.length} onClick={enregistrer}>Proposer ces {retenus.length} déplacements aux écoles</button>
              <button type="button" className="bouton" onClick={() => setCalcul(null)}>Laisser</button>
              <span className="text-second text-slate-500">Les déplacements encore « à décider » sont remplacés ; ceux déjà acceptés ou refusés restent.</span>
            </div>
          </>}
          {pub && <label className="flex items-center gap-2 text-sm"><span>Votre nom</span>
            <input className="controle w-64" value={auteur} onChange={e => { setAuteur(e.target.value); try { localStorage.setItem('lucie.salles.auteur', e.target.value); } catch { /* */ } }} placeholder="il signe vos décisions" /></label>}
          {enregistres.length > 0 ? <>
            <div className="flex items-center gap-2 flex-nowrap">
              <div className="segments">{[['tous', 'Tous'], ['IIP', 'IIP'], ['HELB', 'HELB']].map(([v, t]) => <button key={v} type="button" aria-pressed={ecole === v} onClick={() => setEcole(v)}>{t}</button>)}</div>
              <span className="text-second text-slate-500">{compte('accepte')} acceptés · {compte('refuse')} refusés · {compte('propose')} à décider</span>
            </div>
            <Tableau className="!border-0 !rounded-none" dense>
              <TableauEntete><Th>École</Th><Th>Examen</Th><Th>Dans le fichier</Th><Th>Proposé</Th><Th align="droite">Gain</Th><Th>Pourquoi</Th><Th>Décision</Th></TableauEntete>
              <tbody>{visibles.map(d => ligneDepl(d))}</tbody>
            </Tableau>
            <p className="text-second text-slate-500">Un déplacement accepté change le jour et l’heure de l’examen dans tout le simulateur (gestionnaire, listes, affiches). {pub ? 'La HELB décide ici les déplacements de ses examens ; l’IIP décide les siens dans Lucie.' : 'La HELB décide les siens par son lien.'}</p>
          </> : !calcul && <p className="text-sm text-slate-500">{pub ? 'Aucun déplacement n’est proposé pour l’instant.' : 'Aucun déplacement proposé pour l’instant. « Chercher les déplacements » calcule ceux qui font gagner des surveillants ; rien n’est écrit avant que vous les proposiez.'}</p>}
        </div>
      </section>

      {/* 2. LES SURVEILLANTS */}
      {!pub && <section className="carte">
        <EnteteCarte titre="2 · Les surveillants" sous="Lucie place, dans chaque local qui manque de monde, l’enseignant libre à qui il reste le plus à faire ; puis les renforts du secrétariat.">
          {!valide && <button type="button" className="bouton" disabled={!dispo || !manque} onClick={proposer}>Proposer les surveillants</button>}
        </EnteteCarte>
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2 flex-wrap text-sm">
            <span className="font-semibold">Renforts du secrétariat</span>
            {(dispo?.renforts || []).map(r => <span key={r.nom} className="inline-flex items-center gap-1"><PastilleEtat etat="neutre">{r.nom}</PastilleEtat>
              {!valide && <button type="button" className="text-second underline" onClick={() => gererRenfort(r.nom, true)}>retirer</button>}</span>)}
            {!valide && <><input className="controle w-56" value={renfort} onChange={e => setRenfort(e.target.value)} placeholder="NOM Prénom" />
              <button type="button" className="bouton" disabled={renfort.trim().length < 3} onClick={() => gererRenfort(renfort)}>Ajouter</button></>}
            <span className="text-second text-slate-500 ml-2">au plus</span>
            <input className="controle w-16" type="number" min="0" max="200" value={maxRenfort} onChange={e => { setMaxRenfort(e.target.value); setProp(null); }} aria-label="Heures au plus par renfort" />
            <span className="text-second text-slate-500">h chacun</span>
            <span className="text-second text-slate-500 ml-4">qui corrige : au plus</span>
            <input className="controle w-16" type="number" min="1" max="10" value={plafond} onChange={e => { setPlafond(e.target.value); setProp(null); try { localStorage.setItem('lucie.examens.plafond', e.target.value); } catch { /* */ } }} aria-label="Demi-journées de surveillance par semaine pour qui corrige" />
            <span className="text-second text-slate-500">demi-journées de surveillance par semaine</span>
          </div>
          <p className="text-second text-slate-500">Interroger et corriger comptent dans le dû : une demi-journée (4 h) de correction par écrit dont il est titulaire, et le temps de ses oraux.</p>
          {sansCharge && <Encadre etat="surveiller">Lucie ne connaît la charge d’aucun enseignant pour l’année de cette période (aucune attribution) : seuls les renforts peuvent être proposés.</Encadre>}
          {prop && <>
            <p className="text-sm"><b>{prop.propositions.length}</b> surveillance{prop.propositions.length > 1 ? 's' : ''} proposée{prop.propositions.length > 1 ? 's' : ''}
              {' '}({prop.propositions.filter(p => p.renfort).length} par des renforts) ; <b>{prop.restent}</b> encore à trouver.</p>
            {(prop.enseignants.some(e => e.ajoute > 0 || e.fait > 0) || prop.renforts.some(r => r.ajoute > 0)) && <Tableau className="!border-0 !rounded-none" dense>
              <TableauEntete><Th>Enseignant</Th><Th align="droite">Charge</Th><Th align="droite">Dû</Th><Th align="droite">Oraux</Th><Th align="droite">Correction</Th><Th align="droite">Déjà (tout)</Th><Th align="droite">Proposé</Th><Th align="droite">Reste</Th></TableauEntete>
              <tbody>
                {prop.enseignants.filter(e => e.ajoute > 0 || e.fait > 0).map(e => {
                  const reste = e.du - e.fait - e.ajoute;
                  return (<Tr key={e.id}>
                    <Td>{String(e.nom).toUpperCase()} {e.prenom}</Td>
                    <Td align="droite" className="tabular-nums">{String(e.etp).replace('.', ',')} ETP</Td>
                    <Td align="droite" className="tabular-nums">{hm(e.du)}</Td>
                    <Td align="droite" className="tabular-nums">{e.oral ? hm(e.oral) : '—'}</Td>
                    <Td align="droite" className="tabular-nums">{e.correction ? `${hm(e.correction)} (${e.ecrits})` : '—'}</Td>
                    <Td align="droite" className="tabular-nums">{hm(e.fait)}</Td>
                    <Td align="droite" className="tabular-nums">{e.ajoute ? hm(e.ajoute) : '—'}</Td>
                    <Td align="droite" className="tabular-nums" style={reste < 0 ? { color: 'var(--c-attente)' } : undefined}>{reste < 0 ? `+${hm(-reste)}` : hm(reste)}</Td>
                  </Tr>);
                })}
                {prop.renforts.filter(r => r.ajoute > 0).map(r => <Tr key={`r${r.nom}`}><Td>{r.nom} <span className="text-second text-slate-500">· renfort</span></Td>
                  <Td align="droite">—</Td><Td align="droite">—</Td><Td align="droite">—</Td><Td align="droite">—</Td><Td align="droite">—</Td><Td align="droite" className="tabular-nums">{hm(r.ajoute)}</Td><Td align="droite">—</Td></Tr>)}
              </tbody>
            </Tableau>}
            <Tableau className="!border-0 !rounded-none" dense>
              <TableauEntete><Th>Jour</Th><Th>Heure</Th><Th>Local</Th><Th>Surveillant proposé</Th><Th>Pourquoi</Th></TableauEntete>
              <tbody>{prop.propositions.map((p, k) => <Tr key={k}><Td className="whitespace-nowrap">{dateC(p.date)}</Td><Td className="whitespace-nowrap tabular-nums">{heure(p.h1)}–{heure(p.h2)}</Td>
                <Td className="font-semibold whitespace-nowrap">{p.local}</Td><Td>{p.nom}</Td><Td className="text-second text-slate-500">{p.raison}</Td></Tr>)}</tbody>
            </Tableau>
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" className="bouton bouton-fort" disabled={occupe || !prop.propositions.length} onClick={poser}>Poser ces {prop.propositions.length} surveillances</button>
              <button type="button" className="bouton" onClick={() => setProp(null)}>Laisser</button>
              <span className="text-second text-slate-500">Posées, elles se retirent une à une dans le gestionnaire. Les heures de chacun : Éditions → « Les surveillants : heures et charge ».</span>
            </div>
          </>}
          {!prop && dispo && <p className="text-sm text-slate-500">Dû par personne : sa charge × 40 h (par exemple {hm(duEnMinutes(0.5))} pour un mi-temps), et au moins {SURVEILLANCES_MINIMUM} surveillances pour chacun, HELB comprise.</p>}
        </div>
      </section>}
    </div>
  );
}
