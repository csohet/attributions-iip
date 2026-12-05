// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LES QUESTIONNAIRES DE FIN D'UE, CÔTÉ QUALITÉ (3.5.830, maquette validée par Charles le 30 novembre 2026). Gestion → Qualité →
   Questionnaires de fin d'UE : les résultats de l'année par UE (réponses / inscrits, moyenne, chaque question, les textes libres ;
   moins de 5 réponses, rien n'est montré) et le modèle des questions (direction et conseillère qualité). Métier :
   backend/src/lib/questionnaireUE.js ; l'étudiant répond dans son espace (fonction « Le questionnaire de fin d'UE », Mise en service). */
import { useEffect, useState } from 'react';
import { IconPlus, IconTrash, IconChevronDown, IconChevronRight, IconDeviceFloppy } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { informer } from '../lib/dialogue.jsx';
import { EnteteCarte, TuileEtat, Tableau, TableauEntete, Th, Td, Tr, TableauVide, MenuPoints, BulleAide } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';

async function appel(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}
const nf = v => (v == null ? '—' : Number(v).toLocaleString('fr-BE', { maximumFractionDigits: 1 }));
const etatDe = m => (m == null ? 'neutre' : m < 3 ? 'corriger' : m < 3.5 ? 'surveiller' : 'reussi');

export default function QuestionnairesQualite({ annee }) {
  const [d, setD] = useState(null);
  const [m, setM] = useState(null);
  const [ouverte, setOuverte] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [modeleOuvert, setModeleOuvert] = useState(false);
  const charger = () => {
    appel(`/api/questionnaires/resultats?annee=${encodeURIComponent(annee)}`).then(setD).catch(e => setErreur(e.message));
    appel('/api/questionnaires/modele').then(setM).catch(() => {});
  };
  useEffect(charger, [annee]); // eslint-disable-line
  if (erreur) return <div className="bloc-etat px-3 py-2" data-etat="corriger">{erreur}</div>;
  if (!d) return <ChargementLucie texte="Lucie relit les questionnaires…" />;
  const visibles = d.ues.filter(u => !u.masque);
  const rep = d.ues.reduce((t, u) => t + u.reponses, 0), ins = d.ues.reduce((t, u) => t + u.inscrits, 0);
  const moy = visibles.filter(u => u.moyenne != null);
  const moyenne = moy.length ? Math.round(moy.reduce((t, u) => t + u.moyenne, 0) / moy.length * 10) / 10 : null;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <TuileEtat taille="grande" etat="neutre" valeur={d.ues.length} libelle="UE interrogées" precision={`${d.annee} · ouvert ${d.duree} jours après la fermeture`} />
        <TuileEtat taille="grande" etat="neutre" valeur={ins ? `${Math.round(rep / ins * 100)} %` : '—'} libelle="taux de réponse" precision={`${rep} réponse(s) pour ${ins} inscrit(s)`} />
        <TuileEtat taille="grande" etat={etatDe(moyenne)} valeur={moyenne != null ? `${nf(moyenne)} / 5` : '—'} libelle="satisfaction moyenne" aide="Moyenne des moyennes des UE dont les résultats sont lisibles (5 réponses au moins)." />
        <TuileEtat taille="grande" etat={moy.some(u => u.moyenne < 3) ? 'corriger' : 'reussi'} valeur={moy.filter(u => u.moyenne < 3).length} libelle="UE sous 3 / 5" precision="à porter au plan d’action" />
      </div>

      <section className="carte">
        {/* 3.5.986 — la phrase dans le « ? » ; « Le modèle des questions » dans Plus (Charles, 4 décembre 2026). */}
        <EnteteCarte titre="Les UE">
          <BulleAide titre="Les UE" droite>{`Moins de ${d.seuil} réponses : seul le nombre se lit, pour garder l’anonymat. Un clic ouvre le détail.`}</BulleAide>
          {m && <MenuPoints libelle="Plus" items={[{ label: modeleOuvert ? 'Fermer le modèle des questions' : 'Le modèle des questions', onClick: () => setModeleOuvert(x => !x) }]} />}
        </EnteteCarte>
        <Tableau dense className="!border-0 !rounded-none">
          <TableauEntete><Th>UE</Th><Th>Section</Th><Th align="droite">Réponses</Th><Th align="droite">Moyenne</Th><Th>État</Th></TableauEntete>
          <tbody>
            {!d.ues.length && <TableauVide colonnes={5}>Aucun questionnaire cette année : ils s’ouvrent à la fermeture de chaque UE, quand la fonction est ouverte aux étudiants (Configuration → Accès → Mise en service).</TableauVide>}
            {d.ues.flatMap(u => [
              <Tr key={u.ue_num} className={u.masque ? '' : 'cursor-pointer'} onClick={() => !u.masque && setOuverte(o => (o === u.ue_num ? null : u.ue_num))}>
                <Td><span className="inline-flex items-center gap-1.5">{!u.masque && (ouverte === u.ue_num ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />)}<b>UE {u.ue_num}</b> {u.ue_nom}</span></Td>
                <Td>{u.section}</Td>
                <Td align="droite" className="tabular-nums">{u.reponses} / {u.inscrits}</Td>
                <Td align="droite" className="tabular-nums">{u.masque ? '—' : <span className="pastille-etat" data-etat={etatDe(u.moyenne)}>{nf(u.moyenne)}</span>}</Td>
                <Td className="text-second text-slate-500">{u.ouvert_jusqu_au ? `ouvert jusqu’au ${u.ouvert_jusqu_au.split('-').reverse().join('/')}` : 'clos'}{u.masque ? ` · moins de ${d.seuil} réponses` : ''}</Td>
              </Tr>,
              ouverte === u.ue_num && !u.masque && (
                <tr key={`d${u.ue_num}`}><td colSpan={5} className="px-6 py-3 space-y-3">
                  {u.questions.map(q => q.type === 'echelle' ? (
                    <div key={q.id} className="grid grid-cols-[minmax(0,1fr)_14rem_4rem] items-center gap-3">
                      <span>{q.texte}</span>
                      <span className="flex h-4 rounded-sm overflow-hidden" title={q.distribution.map((n, i) => `${i + 1} : ${n}`).join(' · ')}>
                        {q.distribution.map((n, i) => n > 0 && <span key={i} style={{ flex: n, background: `color-mix(in srgb, var(--c-principal) ${20 + i * 20}%, white)` }} />)}
                      </span>
                      <span className="text-right tabular-nums font-semibold">{nf(q.moyenne)}</span>
                    </div>) : (
                    <div key={q.id}><div className="text-slate-500 mb-1">{q.texte} ({q.n})</div>
                      <ul className="space-y-1">{q.textes.map((t, i) => <li key={i} className="border-l-2 pl-2" style={{ borderColor: 'var(--c-filet)' }}>« {t} »</li>)}</ul></div>))}
                </td></tr>),
            ].filter(Boolean))}
          </tbody>
        </Tableau>
      </section>

      {m && modeleOuvert && (
        <section className="carte">
          <EnteteCarte titre="Le modèle des questions"
            sous={`${m.questions.length} question(s)${m.defaut ? ' · le modèle de départ' : m.maj_par ? ` · réglé par ${m.maj_par}` : ''}`}>
            <button type="button" className="bouton" onClick={() => setModeleOuvert(false)}>Fermer</button>
          </EnteteCarte>
          <Modele m={m} onEnregistre={charger} />
        </section>)}
    </div>
  );
}

function Modele({ m, onEnregistre }) {
  const [titre, setTitre] = useState(m.titre);
  const [qs, setQs] = useState(m.questions);
  const [occupe, setOccupe] = useState(false);
  const enregistrer = async () => {
    setOccupe(true);
    try { await appel('/api/questionnaires/modele', { method: 'PUT', body: JSON.stringify({ titre, questions: qs }) }); await informer('Modèle enregistré : il vaut pour les questionnaires qui s’ouvrent désormais.'); onEnregistre(); }
    catch (e) { informer(`❌ ${e.message}`); } finally { setOccupe(false); }
  };
  return (
    <fieldset disabled={!m.ecrire} className="p-4 space-y-3">
      <label className="block"><span className="text-second text-slate-500">Titre</span>
        <input className="controle w-full" value={titre} onChange={e => setTitre(e.target.value)} /></label>
      {qs.map((q, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="text-slate-400 w-6 text-right">{i + 1}</span>
          <input className="controle flex-1" value={q.texte} onChange={e => setQs(l => l.map((x, j) => (j === i ? { ...x, texte: e.target.value } : x)))} />
          <select className="controle w-44" value={q.type} onChange={e => setQs(l => l.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)))}>
            <option value="echelle">Échelle de 1 à 5</option><option value="libre">Réponse libre</option></select>
          <button type="button" className="text-slate-400 hover:text-red-700" title="Retirer" onClick={() => setQs(l => l.filter((_, j) => j !== i))}><IconTrash size={14} /></button>
        </div>))}
      <div className="flex items-center gap-2">
        <button type="button" className="bouton bouton-compact" disabled={qs.length >= 12} onClick={() => setQs(l => [...l, { id: `q${Date.now() % 100000}`, type: 'echelle', texte: '' }])}><IconPlus size={14} /> Une question</button>
        <span className="text-second text-slate-500 flex-1">Douze questions au plus : un questionnaire long n’est pas rempli.</span>
        {m.ecrire && <button type="button" className="bouton bouton-fort" disabled={occupe} onClick={enregistrer}><IconDeviceFloppy size={14} /> Enregistrer</button>}
      </div>
    </fieldset>
  );
}
