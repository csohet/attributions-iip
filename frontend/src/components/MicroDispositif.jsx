// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE DISPOSITIF — la conceptualisation de travail présentée par Arnaud au groupe de travail du 10 décembre 2026 : trois blocs
 * (la base de données, la configuration, l'émission et la vérification), deux scénarios (centralisation complète ou outil
 * commun), et le registre des questions à arbitrer avant tout cahier des charges technique. Rien n'y est présenté comme arrêté :
 * pour chaque bloc, ce que l'outil montre déjà et ce qui reste à décider.
 */
import { useEffect, useState } from 'react';
import { IconPlus } from '@tabler/icons-react';
import { appelMicro } from '../lib/microAppel.js';
import { informer, saisir } from '../lib/dialogue.jsx';

const date = d => (d ? new Date(d.replace(' ', 'T') + 'Z').toLocaleDateString('fr-BE') : '');
const TROIS = [
  { n: 1, titre: 'La base de données', face: 'catalogue', lien: 'Les dossiers pédagogiques',
    montre: ['Les 5 444 dossiers du supérieur publiés par le CPEONS, relus chaque semaine, et ceux déjà importés dans Lucie.',
      'Pour chaque dossier : sa fiche, son Word d’origine, une synthèse, des mots-clés et les métiers et compétences ESCO correspondants.',
      'Un moteur de recherche qui trouve les unités capitalisables à partir d’une description du besoin.'],
    decider: 'Quels dossiers entrent dans la base, quelles informations s’encodent, et qui les tient à jour.' },
  { n: 2, titre: 'La configuration', face: 'mc', lien: 'Mes microcertifications',
    montre: ['Les neuf étapes du kit, du besoin du partenaire à l’évaluation, chacune avec sa condition de passage et qui l’a cochée.',
      'Le cahier des charges en trois volets et la charge de travail (périodes, heures, ECTS).',
      'Des règles de configuration réglables une à une (bloque, signale, éteinte) et un circuit de validation : proposition, avis, validation, publication.'],
    decider: 'Le périmètre (nouvelles microcertifications ou conversion de l’offre — l’onglet « L’offre convertible » le chiffre), les règles qui bloquent, l’instance qui valide.' },
  { n: 3, titre: 'L’émission et la vérification', face: 'mc', lien: 'Mes microcertifications → délivrance',
    montre: ['La grille du jury, acquis par acquis, et l’attestation signée, avec les éléments européens exigés.',
      'Le Supplément Europass et le fichier au format européen (EDC) de chaque attestation.',
      'Un QR qui renvoie au registre des pièces authentiques : un tiers vérifie sans voir aucun nom.'],
    decider: 'Qui émet et signe, quel sceau électronique, quels champs européens retenir d’emblée.' },
];
const SCENARIOS = [
  ['Où vit la base des dossiers', 'Une base unique pour la Fédération', 'Une base partagée, alimentée par chaque établissement'],
  ['Qui configure une microcertification', 'L’établissement, dans l’outil central', 'L’établissement, dans l’outil commun'],
  ['Qui valide', 'Une instance centrale', 'L’instance désignée ; possiblement l’établissement'],
  ['Qui émet et signe', 'L’établissement, ou une autorité centrale', 'L’établissement, avec son sceau'],
  ['Données personnelles', 'Un responsable de traitement central', 'Chaque établissement, avec un accord entre eux'],
  ['Ce qu’il faut avant de démarrer', 'Une décision de la Fédération et un cahier des charges', 'Un accord entre établissements et un pilote'],
];
const PRIO = { haute: 'o', moyenne: '', basse: 'g' };

export default function Dispositif({ onFace }) {
  const [r, setR] = useState(null);
  const [voir, setVoir] = useState('ouvertes');
  useEffect(() => { appelMicro('/api/dossiers-fwb/micro/questions').then(setR).catch(e => informer(`❌ ${e.message}`)); }, []);
  const ecrire = async (id, x) => {
    try { setR(await appelMicro(`/api/dossiers-fwb/micro/questions${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(x) })); }
    catch (e) { informer(`❌ ${e.message}`); }
  };
  const nouvelle = async () => {
    const q = await saisir({ titre: 'Une question à arbitrer', message: 'La question :', obligatoire: true, multiligne: true, confirmer: 'Ajouter' });
    if (q?.trim()) ecrire(null, { question: q, bloc: 0 });
  };
  const trancher = async (q, etat) => {
    const t = await saisir({ titre: etat === 'tranchee' ? 'Trancher la question' : 'Abandonner la question',
      message: etat === 'tranchee' ? 'Ce qui a été décidé, et par quelle instance :' : 'Pourquoi on l’abandonne :', obligatoire: true, multiligne: true, valeur: q.decision || '' });
    if (t?.trim()) ecrire(q.id, { etat, decision: t });
  };
  const champ = async (q, cle, libelle) => {
    const t = await saisir({ titre: libelle, message: `${libelle} :`, valeur: q[cle] || '' });
    if (t != null) ecrire(q.id, { [cle]: t });
  };
  const liste = (r?.questions || []).filter(q => (voir === 'ouvertes' ? q.etat === 'ouverte' : true));
  const ouvertes = (r?.questions || []).filter(q => q.etat === 'ouverte').length;

  return <div className="space-y-5">
    <div className="f-condition"><span><b>Une conceptualisation de travail, pas une solution arrêtée</b> (groupe de travail du 10 décembre 2026). Trois blocs, deux scénarios et les
      questions à trancher avant d’établir un cahier des charges technique. Pour chaque bloc : ce que cet outil montre déjà, et ce qui reste à décider.</span></div>

    {/* Les trois blocs se rangent sur une grille commune (subgrid) : la partie orange et le bouton tombent à la même hauteur partout. */}
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-x-4 gap-y-4 xl:gap-y-0">{TROIS.map(b => (
      <div key={b.n} className="f-bloc angle grid" style={{ gridRow: 'span 4', gridTemplateRows: 'subgrid' }}>
        <div className="f-tete"><div className="flex-1"><div className="f-kicker">Bloc {b.n}</div><div className="tt">{b.titre}</div></div></div>
        <div className="text-sm px-4 pt-3"><div className="f-kicker" style={{ color: 'var(--f-gris)' }}>Ce que l’outil montre déjà</div>
          <ul className="list-disc pl-5 space-y-1 mt-1">{b.montre.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        <div className="text-sm px-4 pt-3"><div className="f-kicker" style={{ color: 'var(--f-ocre)' }}>Ce qui reste à décider</div><p className="mt-1">{b.decider}</p></div>
        <div className="px-4 pt-3 pb-4 self-end">{onFace && <button className="f-btn" onClick={() => onFace(b.face)}>Voir : {b.lien}</button>}</div>
      </div>))}</div>

    <div className="f-bloc"><div className="f-tete"><div className="flex-1"><div className="tt">Deux scénarios de centralisation</div>
      <div className="ss">À comparer avant la décision ; dans les deux cas, les trois blocs restent les mêmes</div></div></div>
      <div className="f-corps"><table className="f-table"><thead><tr><th /><th>Centralisation complète (Fédération)</th><th>Outil commun aux établissements</th></tr></thead>
        <tbody>{SCENARIOS.map(([q, a, b]) => <tr key={q}><td><b>{q}</b></td><td>{a}</td><td>{b}</td></tr>)}</tbody></table></div></div>

    <div className="f-bloc"><div className="f-tete"><div className="flex-1"><div className="tt">Le registre des questions à arbitrer</div>
      <div className="ss">{ouvertes} question{ouvertes > 1 ? 's' : ''} ouverte{ouvertes > 1 ? 's' : ''} · chaque question a un responsable, une priorité et l’instance qui décide ; une question se tranche, elle ne s’efface pas</div></div>
      <div className="f-seg">{[['ouvertes', 'Ouvertes'], ['toutes', 'Toutes']].map(([k, l]) => <button key={k} type="button" className={voir === k ? 'on' : ''} onClick={() => setVoir(k)}>{l}</button>)}</div>
      <button className="f-btn" onClick={nouvelle}><IconPlus size={15} /> Question</button></div>
      <div className="f-corps">{!r ? <p className="text-sm text-slate-400">Chargement…</p> : <table className="f-table"><thead><tr>
        <th>Bloc</th><th>Question</th><th>Responsable</th><th>Priorité</th><th>Instance</th><th>Décision</th></tr></thead>
        <tbody>{liste.map(q => <tr key={q.id}>
          <td className="whitespace-nowrap text-xs"><select value={q.bloc} onChange={e => ecrire(q.id, { bloc: Number(e.target.value) })}>
            {Object.entries(r.blocs).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
          <td>{q.question}{q.source && <div className="text-xs text-slate-400">{q.source}</div>}</td>
          <td><button type="button" className="text-left hover:underline" onClick={() => champ(q, 'responsable', 'Responsable')}>{q.responsable || 'à désigner'}</button></td>
          <td><select value={q.priorite} onChange={e => ecrire(q.id, { priorite: e.target.value })}>{['haute', 'moyenne', 'basse'].map(p => <option key={p}>{p}</option>)}</select>
            {q.priorite === 'haute' && <span className={`f-pastille ${PRIO.haute} ml-1`}>!</span>}</td>
          <td><button type="button" className="text-left hover:underline" onClick={() => champ(q, 'instance', 'Instance qui décide')}>{q.instance || 'à préciser'}</button></td>
          <td style={{ minWidth: 200 }}>{q.etat === 'ouverte'
            ? <div className="flex gap-1 flex-wrap"><button className="f-btn" onClick={() => trancher(q, 'tranchee')}>Trancher</button>
              <button className="f-btn" onClick={() => trancher(q, 'abandonnee')}>Abandonner</button></div>
            : <div><span className={`f-pastille ${q.etat === 'tranchee' ? 'v' : 'g'}`}>{q.etat === 'tranchee' ? 'tranchée' : 'abandonnée'}</span>
              <div className="text-xs mt-1 whitespace-pre-line">{q.decision}</div>
              <div className="text-xs text-slate-400">{q.decide_par} · {date(q.decide_le)}</div>
              <button type="button" className="text-xs underline text-slate-500" onClick={() => ecrire(q.id, { etat: 'ouverte' })}>rouvrir</button></div>}</td>
        </tr>)}
          {!liste.length && <tr><td colSpan={6} className="text-slate-500">Aucune question ouverte.</td></tr>}</tbody></table>}</div></div>
  </div>;
}
