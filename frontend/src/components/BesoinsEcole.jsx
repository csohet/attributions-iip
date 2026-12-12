// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import BarresAnnee from './BarresAnnee.jsx';
import SemaineAvantApres from './SemaineAvantApres.jsx';
import FicheBienEtre from './FicheBienEtre.jsx';
import { useEffect, useState } from 'react';
import { EnteteCarte, Encadre, Fenetre, ListeEtats, LigneEtat, PastilleEtat } from './ui.jsx';
import { informer } from '../lib/dialogue.jsx';

/* LES BESOINS DE L'ÉCOLE. Le graphique : la charge de chaque semaine (cours, examens, inscriptions, grands
   moments — la chaleur de la ligne du temps) face aux présents de l'équipe, les semaines d'examen marquées. Puis chaque jour d'examen
   et sa couverture, en relais ; un trou se signale, Lucie propose un relais (GET /relais) qui s'applique semaine par semaine
   (POST /semaine/:uid/:lundi). Serveur : lib/besoinsEcole.js. */
const court = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');
const longJ = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const hm = m => { if (m == null) return ''; const s = m < 0 ? '−' : ''; m = Math.abs(Math.round(m)); return `${s}${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };

export default function BesoinsEcole({ api, onChange }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [relais, setRelais] = useState(null);       // { date, proposition, sims }
  const [enCours, setEnCours] = useState(false);
  const [plans, setPlans] = useState(null);          // { A, B } : les deux plans de relais de l'année, simulés
  const [choix, setChoix] = useState('A');
  const [exclus, setExclus] = useState([]);
  const annee = plans?.[choix] || null;
  const toutesLesAnnees = async (ex = exclus) => {
    setEnCours(true);
    try {
      const A = await api('/relais-annee', { method: 'POST', body: JSON.stringify({ exclus: ex, strategie: 'A' }) });
      const B = await api('/relais-annee', { method: 'POST', body: JSON.stringify({ exclus: ex, strategie: 'B' }) });
      setPlans({ A, B });
    } catch (e) { informer({ message: e.message }); } finally { setEnCours(false); }
  };
  const setAnnee = v => { if (!v) setPlans(null); };
  const appliquerAnnee = async () => {
    setEnCours(true);
    try {
      const r = await api('/relais-annee', { method: 'POST', body: JSON.stringify({ exclus, ecrire: true, strategie: choix }) });
      setAnnee(null); setExclus([]); await charger(); onChange?.();
      informer({ message: `${r.resume.couverts + r.resume.partiels} relais enregistrés.${r.resume.impossibles ? ` ${r.resume.impossibles} jour(s) sans relais possible.` : ''}` });
    } catch (e) { informer({ message: e.message }); } finally { setEnCours(false); }
  };
  const basculer = date => { const ex = exclus.includes(date) ? exclus.filter(x => x !== date) : [...exclus, date]; setExclus(ex); toutesLesAnnees(ex); };
  const charger = () => api('/besoins').then(j => { setD(j); setErreur(null); }).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const proposer = async date => {
    setEnCours(true);
    try {
      const p = await api(`/relais?date=${date}`);
      const sims = await Promise.all((p.semaines || []).map(s => api(`/semaine/${s.uid}/${s.lundi}`, { method: 'POST', body: JSON.stringify({ jours: s.jours, compenser: true }) }).catch(e => ({ erreurs: [e.message] }))));
      setRelais({ date, p, sims });
    } catch (e) { informer({ message: e.message }); } finally { setEnCours(false); }
  };
  const appliquer = async () => {
    setEnCours(true);
    try {
      for (const s of relais.p.semaines) await api(`/semaine/${s.uid}/${s.lundi}`, { method: 'POST', body: JSON.stringify({ jours: s.jours, ecrire: true, compenser: true }) });
      setRelais(null); await charger(); onChange?.();
      informer({ message: 'Le relais est enregistré.' });
    } catch (e) { informer({ message: e.message }); } finally { setEnCours(false); }
  };

  if (erreur && !d) return <Encadre etat="corriger" titre="Les besoins de l’école">{erreur}</Encadre>;
  if (!d) return <p className="text-sm text-slate-500">Chargement…</p>;
  const max = Math.max(1, ...d.semaines.map(s => s.score));
  const maxP = Math.max(1, ...d.semaines.map(s => s.presents));
  const H = 120;
  const avenir = d.jours_examen.filter(j => !j.passe);
  // Ce que Lucie relève se signale ; la direction décide d'appliquer (rien ne bloque, la trace le garde).
  const bloque = !relais || relais.sims.some(x => (x.bloquants || []).length);

  return (
    <div className="space-y-4">
      <section className="carte overflow-hidden">
        <EnteteCarte titre="La charge de l’école et l’équipe, semaine par semaine"
          sous="Barres : la charge de la semaine (cours, examens, inscriptions, grands moments). Trait : le nombre de personnes présentes. ◆ : une semaine d’examens." />
        <div className="overflow-x-auto px-4 pt-4 pb-2">
          <svg width={d.semaines.length * 18 + 10} height={H + 30} role="img" aria-label="Charge de l’école et présents, par semaine">
            {d.semaines.map((s, k) => {
              const h = (s.score / max) * H;
              const teinte = s.conge ? 'rgb(var(--gris-200))' : s.niveau === 'chaud' ? 'var(--c-attente)' : s.niveau === 'creux' ? 'var(--c-disponible)' : 'color-mix(in srgb, var(--c-principal) 45%, white)';
              return (
                <g key={s.lundi}>
                  <rect x={k * 18 + 4} y={H - h} width={13} height={Math.max(1, h)} rx={2} style={{ fill: teinte }}>
                    <title>{`Semaine du ${court(s.lundi)} : ${s.conge ? 'congé' : s.niveau === 'chaud' ? 'forte charge' : s.niveau === 'creux' ? 'semaine calme' : 'charge ordinaire'} · ${s.presents} présent(s)${s.examens ? ` · ${s.examens} jour(s) d’examen` : ''}`}</title>
                  </rect>
                  {s.examens > 0 && <text x={k * 18 + 10.5} y={H + 12} textAnchor="middle" style={{ fill: 'var(--c-refuse)', fontSize: 10 }}>◆</text>}
                  {k % 4 === 0 && <text x={k * 18 + 4} y={H + 26} style={{ fill: 'rgb(var(--gris-500))', fontSize: 10 }}>{court(s.lundi)}</text>}
                </g>);
            })}
            <polyline fill="none" style={{ stroke: 'var(--c-principal)', strokeWidth: 2 }}
              points={d.semaines.map((s, k) => `${k * 18 + 10.5},${H - (s.presents / maxP) * (H - 10)}`).join(' ')} />
          </svg>
        </div>
        <div className="flex flex-wrap gap-4 px-4 pb-3 text-mention text-slate-500">
          <span><i className="inline-block w-3.5 h-3 rounded-sm align-[-1px] mr-1" style={{ background: 'var(--c-attente)' }} />forte charge</span>
          <span><i className="inline-block w-3.5 h-3 rounded-sm align-[-1px] mr-1" style={{ background: 'color-mix(in srgb, var(--c-principal) 45%, white)' }} />charge ordinaire</span>
          <span><i className="inline-block w-3.5 h-3 rounded-sm align-[-1px] mr-1" style={{ background: 'var(--c-disponible)' }} />semaine calme</span>
          <span><i className="inline-block w-5 h-0.5 align-middle mr-1" style={{ background: 'var(--c-principal)' }} />présents</span>
          <span style={{ color: 'var(--c-refuse)' }}>◆ examens</span>
        </div>
      </section>

      <TardsExamens d={d} />

      <section className="carte overflow-hidden">
        <EnteteCarte titre="Les jours d’examen"
          sous={`Quelqu’un du secrétariat de ${d.ouverture} à ${d.fermeture}, même un samedi, en relais. ${d.a_couvrir ? `${d.a_couvrir} jour(s) à couvrir.` : 'Tout est couvert.'}`}>
          {d.a_couvrir > 0 && <button type="button" className="bouton bouton-fort" disabled={enCours} onClick={() => { setExclus([]); toutesLesAnnees([]); }}>{enCours && !relais ? 'Calcul…' : `Couvrir les ${d.a_couvrir} jours d’un coup`}</button>}
        </EnteteCarte>
        {avenir.length ? (
          <ListeEtats className="!border-0 !rounded-none">
            {avenir.map(j => (
              <LigneEtat key={j.date} etat={j.couvert ? 'reussi' : 'corriger'}
                titre={<span className="capitalize">{longJ(j.date)}</span>}
                sous={`${j.epreuves.slice(0, 4).join(' · ')}${j.epreuves.length > 4 ? ` · +${j.epreuves.length - 4}` : ''} — ${j.presents.length ? j.presents.map(p => `${p.nom} ${p.debut}–${p.fin}`).join(', ') : 'personne de l’équipe'}`}
                meta={j.couvert ? <PastilleEtat etat="reussi">couvert</PastilleEtat> : <PastilleEtat etat="corriger">{j.trous.map(t => `${t.de}–${t.a}`).join(', ')} sans personne</PastilleEtat>}
                droite={!j.couvert && <button type="button" className="bouton bouton-fort" disabled={enCours} onClick={() => proposer(j.date)}>{enCours ? 'Calcul…' : 'Proposer un relais'}</button>} />))}
          </ListeEtats>
        ) : <p className="text-sm text-slate-500 m-0 px-4 py-3">Aucun jour d’examen à venir dans le calendrier des sessions.</p>}

        {annee && (
          <Fenetre large="pleine" titre="Tous les relais de l’année : plan A ou plan B" sous="Simulation : rien n’est encore enregistré. Comparez, choisissez, décochez un jour pour l’écarter." onFermer={() => { setAnnee(null); setExclus([]); }}
            pied={<>
              <span className="text-second text-slate-600 min-w-0">{annee.resume.couverts} couverts · {annee.resume.partiels} en partie · {annee.resume.impossibles} impossibles · {annee.resume.ecartes} écartés{annee.resume.signales ? ` · ${annee.resume.signales} avec un point signalé` : ''}</span>
              <button type="button" className="bouton" onClick={() => { setAnnee(null); setExclus([]); }}>Annuler</button>
              <button type="button" className="bouton bouton-fort" disabled={enCours || !(annee.resume.couverts + annee.resume.partiels)} onClick={appliquerAnnee}>
                {enCours ? 'Calcul…' : `Appliquer le plan ${choix} (${annee.resume.couverts + annee.resume.partiels} relais)`}</button>
            </>}>
            <div className="space-y-4">
              <Comparaison plans={plans} choix={choix} setChoix={setChoix} milieu={<AnneeEquipe P={annee} />} />
              <div className="intertitre">Le détail du plan {choix}</div>
              <table className="w-full text-second">
                <thead><tr className="tab-entete"><th className="w-8"></th><th className="text-left px-2 py-1.5">Jour</th><th className="text-left px-2 py-1.5">Relais proposé</th><th className="text-left px-2 py-1.5">À savoir</th></tr></thead>
                <tbody>
                  {annee.jours.map(j => (
                    <tr key={j.date} className="ligne-maison align-top">
                      <td className="px-2 py-1.5"><input type="checkbox" checked={!j.ecarte} disabled={enCours || (!!j.impossible && !j.ecarte)} onChange={() => basculer(j.date)} aria-label={`Inclure le ${longJ(j.date)}`} /></td>
                      <td className="px-2 py-1.5 whitespace-nowrap capitalize">{longJ(j.date)}<div className="text-mention text-slate-500 normal-case">{j.trous.map(t => `${t.de}–${t.a}`).join(', ')} à couvrir</div></td>
                      <td className="px-2 py-1.5">
                        {j.ecarte ? <span className="text-slate-400">écarté</span>
                          : j.impossible ? <span style={{ color: 'var(--c-refuse)' }}>{j.impossible}</span>
                          : j.personnes.map(p => (
                            <div key={p.uid}><b>{p.nom}</b> : {p.avant} → <b>{p.apres}</b>
                              {p.recupere && <span className="text-slate-500"> (récupère le {p.recupere})</span>}
                              {p.au_solde ? <span className="text-slate-500"> · {p.au_solde < 0 ? `${hm(-p.au_solde)} à replacer` : `${hm(p.au_solde)} en plus sur l’année`}</span> : null}
                              {p.compensees.length > 0 && <span className="text-slate-500"> · compensé : {p.compensees.map(court).join(', ')}</span>}
                              <details className="mt-0.5"><summary className="cursor-pointer text-mention text-iip-blue">Voir le changement</summary>
                                {(p.semaines || []).map(w => <SemaineAvantApres key={w.lundi} lundi={w.lundi} avant={w.avant} apres={w.apres} />)}
                              </details>
                            </div>))}
                        {j.personnes && !j.couvert && <div style={{ color: 'var(--c-refuse)' }}>Il resterait : {j.reste.map(t => `${t.de}–${t.a}`).join(', ')}</div>}
                      </td>
                      <td className="px-2 py-1.5" style={{ color: 'var(--c-attente)' }}>{(j.signale || []).map((x, n) => <div key={n}>{x}</div>)}</td>
                    </tr>))}
                </tbody>
              </table>
              {annee.personnes.some(p => p.change) && (
                <div className="space-y-3">
                  <div className="intertitre">L’année de chaque personne, semaine par semaine</div>
                  {annee.personnes.filter(p => p.change).map(p => (
                    <div key={p.uid}>
                      <div className="text-second mb-1"><b>{p.nom}</b> · {hm(p.total_avant)} → {hm(p.total_apres)} sur l’année</div>
                      <BarresAnnee semaines={p.semaines} />
                    </div>))}
                </div>)}
            </div>
          </Fenetre>
        )}

        {relais && (
          <Fenetre titre={`Relais proposé pour le ${longJ(relais.date)}`} sous="Rien n’est encore enregistré." onFermer={() => setRelais(null)}
            pied={<>
              <button type="button" className="bouton" onClick={() => setRelais(null)}>Annuler</button>
              <button type="button" className="bouton bouton-fort" disabled={bloque || enCours || !!relais.p.impossible} onClick={appliquer}>Appliquer le relais</button>
            </>}>
          <div className="space-y-2">
            {relais.p.impossible ? <Encadre etat="corriger" titre="Pas de relais possible">{relais.p.impossible}</Encadre> : relais.p.semaines.map((s, k) => {
              const c = relais.p.changes[k]; const sim = relais.sims[k] || {};
              return (
                <div key={s.uid} className="text-second">
                  <b>{s.nom}</b> : {c.avant ? `${c.avant.debut}–${c.avant.fin} → ` : 'vient ce jour-là, '}<b>{c.apres.debut}–{c.apres.fin}</b> (pause {c.apres.pause_debut}–{c.apres.pause_fin})
                  {s.recupere && <> · récupère le {s.recupere} de la même semaine</>}
                  {sim.au_solde ? <> · <PastilleEtat etat="surveiller">{sim.au_solde < 0 ? `${hm(-sim.au_solde)} à replacer plus tard` : `${hm(sim.au_solde)} en plus sur l’année`}</PastilleEtat></> : null}
                  {(sim.compensees || []).length > 0 && <span className="text-slate-500"> · compensé la semaine du {sim.compensees.map(x => court(x.lundi)).join(', ')}</span>}
                  {[...(sim.controles || []), ...(sim.erreurs || [])].length > 0 && <><div className="text-second mt-1" style={{ color: 'var(--c-attente)' }}>Lucie signale (le relais s'applique quand même, la trace le garde) :</div><ul className="m-0 pl-4" style={{ color: 'var(--c-attente)' }}>{[...(sim.controles || []), ...(sim.erreurs || [])].map((x, n) => <li key={n}>{x}</li>)}</ul></>}
                  {sim.jours && <SemaineAvantApres lundi={s.lundi} avant={sim.jours_avant} apres={sim.jours} titre={`Semaine du relais`} />}
                  {(sim.compensees || []).map(w => <SemaineAvantApres key={w.lundi} lundi={w.lundi} avant={w.jours_avant} apres={w.jours} titre={`Compensation`} />)}
                  {(sim.semaines_annee || []).length > 0 && <div className="mt-2"><BarresAnnee semaines={sim.semaines_annee} /></div>}
                </div>);
            })}
            {!relais.p.couvert && !relais.p.impossible && <p className="m-0 text-second" style={{ color: 'var(--c-refuse)' }}>Même ainsi, il reste : {relais.p.reste.map(t => `${t.de}–${t.a}`).join(', ')}.</p>}
            <p className="m-0 text-mention text-slate-500">Pour retoucher, ouvrez la semaine de la personne dans « L’équipe » (toucher une case).</p>
          </div>
          </Fenetre>)}
      </section>
    </div>
  );
}

/* LA COMPARAISON DES DEUX PLANS : A = ceux qui travaillent déjà ce jour-là (le moins de changements) ; B = le roulement équitable
   (soirées et relais répartis). Les chiffres de l'année, puis, par personne : relais, soirées, samedis, semaines touchées. */
function Comparaison({ plans, choix, setChoix, milieu = null }) {
  const { A, B } = plans;
  const L = (k, f) => <tr className="ligne-maison"><td className="px-2 py-1">{k}</td><td className={`px-2 py-1 text-right tabular-nums ${choix === 'A' ? 'font-semibold' : ''}`}>{f(A)}</td><td className={`px-2 py-1 text-right tabular-nums ${choix === 'B' ? 'font-semibold' : ''}`}>{f(B)}</td></tr>;
  const gens = [...new Map([...A.personnes, ...B.personnes].map(p => [p.uid, p.nom])).entries()];
  const de = (P, uid) => P.personnes.find(p => p.uid === uid) || { relais: 0, soirs: 0, samedis: 0, semaines_touchees: 0 };
  const ecart = P => { const v = P.personnes.map(p => p.soirs || 0); return v.length ? Math.max(...v) - Math.min(...v) : 0; };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-second text-slate-600">Plan retenu :</span>
        {[['A', 'A — le moins de changements'], ['B', 'B — le roulement équitable']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setChoix(k)} className={`bouton ${choix === k ? 'bouton-fort' : ''}`}>{l}</button>))}
      </div>
      {milieu}
      <div className="intertitre">Les deux plans en chiffres</div>
      <table className="w-full text-second">
        <thead><tr className="tab-entete"><th className="text-left px-2 py-1.5"></th><th className="text-right px-2 py-1.5">Plan A</th><th className="text-right px-2 py-1.5">Plan B</th></tr></thead>
        <tbody>
          {L('Jours couverts', P => P.resume.couverts)}
          {L('Couverts en partie', P => P.resume.partiels)}
          {L('Sans relais possible', P => P.resume.impossibles)}
          {L('Avec un point signalé', P => P.resume.signales)}
          {L('Jours où le roulement a dû reprendre le plan A', P => P.resume.replis || 0)}
          {L('Semaines retouchées (toute l’équipe)', P => P.personnes.reduce((t, p) => t + (p.semaines_touchees || 0), 0))}
          {L('Écart de soirées entre le plus et le moins chargé', P => ecart(P))}
        </tbody>
      </table>
      <table className="w-full text-second">
        <thead><tr className="tab-entete"><th className="text-left px-2 py-1.5">Personne</th><th className="text-right px-2 py-1.5">Relais A</th><th className="text-right px-2 py-1.5">Soirées A</th><th className="text-right px-2 py-1.5">Samedis A</th><th className="text-right px-2 py-1.5 border-l border-slate-200">Relais B</th><th className="text-right px-2 py-1.5">Soirées B</th><th className="text-right px-2 py-1.5">Samedis B</th></tr></thead>
        <tbody>
          {gens.map(([uid, nom]) => { const a = de(A, uid), b = de(B, uid); return (
            <tr key={uid} className="ligne-maison"><td className="px-2 py-1">{nom}</td>
              <td className="px-2 py-1 text-right tabular-nums">{a.relais}</td><td className="px-2 py-1 text-right tabular-nums">{a.soirs}</td><td className="px-2 py-1 text-right tabular-nums">{a.samedis}</td>
              <td className="px-2 py-1 text-right tabular-nums border-l border-slate-200">{b.relais}</td><td className="px-2 py-1 text-right tabular-nums">{b.soirs}</td><td className="px-2 py-1 text-right tabular-nums">{b.samedis}</td></tr>); })}
        </tbody>
      </table>
    </div>
  );
}

/* L'ANNÉE DU PLAN, AVANT D'APPLIQUER (Charles, 12 décembre 2026 : « une ligne par membre du personnel, les semaines plus chargées et
   moins chargées, et les récupérations en violet »). Une ligne par personne, un bâton par semaine à la hauteur de ses heures après le
   plan : congé vert pâle, chargée (plus de 2 h au-dessus de la référence) orange, allégée (plus de 2 h en dessous) bleu, ordinaire
   gris bleu, semaine où l'on récupère un jour violet ; une semaine que le plan change est cerclée. À droite, les comptes. */
function AnneeEquipe({ P }) {
  if (!P.personnes.length) return null;
  return (
    <div className="space-y-1">
      <div className="intertitre">L’année du plan {P.strategie}, personne par personne</div>
      <div className="space-y-3">
        {P.personnes.map(p => (
          <FicheBienEtre key={p.uid} nom={p.nom} fraction={p.fraction} soirs={p.soirs} recup={p.recup}
            semaines={p.semaines.map(x => ({ lundi: x.lundi, statut: x.statut, apres: x.apres, avant: x.avant, recup: x.recup }))} />))}
      </div>
    </div>
  );
}

/* LES TARDS DES EXAMENS (Charles, 12 décembre 2026 : « je vais aussi faire des tards, plus juste pour l'équipe ; un module qui calcule
   le nombre de tards nécessaires » ; tranché : pour les examens seulement, compter seulement). Un tard = être là jusqu'à la fermeture
   (21 h 30) un jour d'examen. Lucie compte les jours d'examen à venir, ceux où quelqu'un est déjà prévu jusqu'à la fermeture, et ce qui
   reste ; mois par mois et session par session ; et, pour repère, la part de chacun si on les répartit. Rien ne s'écrit. */
function TardsExamens({ d }) {
  const ferme = d.fermeture;
  const jours = d.jours_examen.filter(j => !j.passe);
  if (!jours.length) return null;
  const couvertSoir = j => j.presents.some(p => String(p.fin) >= ferme);
  const restent = jours.filter(j => !couvertSoir(j));
  const NOMS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const parMois = new Map();
  for (const j of jours) {
    const k = j.date.slice(0, 7);
    const m = parMois.get(k) || { k, jours: 0, tards: 0, samedis: 0, dates: [] };
    m.jours += 1;
    if (!couvertSoir(j)) { m.tards += 1; m.dates.push(j.date); }
    if (new Date(`${j.date}T00:00:00Z`).getUTCDay() === 6) m.samedis += 1;
    parMois.set(k, m);
  }
  const equipe = Math.max(1, ...d.semaines.map(s => s.presents));
  const court = l => { const [, mo, jj] = l.split('-'); return `${Number(jj)}/${Number(mo)}`; };
  const jourSem = l => ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][new Date(`${l}T00:00:00Z`).getUTCDay()];
  return (
    <section className="carte overflow-hidden">
      <EnteteCarte titre="Les tards des examens"
        sous={`Un tard = quelqu’un jusqu’à ${ferme} un jour d’examen. Compte seulement : la répartition reste à vous.`} />
      <div className="px-4 py-3 flex flex-wrap gap-8">
        <div><div className="text-2xl font-semibold tabular-nums">{jours.length}</div><div className="text-mention text-slate-500">jours d’examen à venir</div></div>
        <div><div className="text-2xl font-semibold tabular-nums" style={{ color: 'var(--c-reussi)' }}>{jours.length - restent.length}</div><div className="text-mention text-slate-500">déjà tenus jusqu’à {ferme}</div></div>
        <div><div className="text-2xl font-semibold tabular-nums" style={{ color: restent.length ? 'var(--c-attente)' : undefined }}>{restent.length}</div><div className="text-mention text-slate-500">tards à prévoir</div></div>
        <div><div className="text-2xl font-semibold tabular-nums">{(restent.length / equipe).toFixed(1).replace('.', ',')}</div><div className="text-mention text-slate-500">par personne, si répartis entre {equipe}</div></div>
      </div>
      <table className="w-full text-second">
        <thead><tr className="tab-entete"><th className="text-left px-4 py-1.5">Mois</th><th className="text-right px-2 py-1.5">Jours d’examen</th><th className="text-right px-2 py-1.5">dont samedis</th><th className="text-right px-2 py-1.5">Tards à prévoir</th><th className="text-left px-4 py-1.5">Les dates</th></tr></thead>
        <tbody>
          {[...parMois.values()].sort((a, b) => a.k.localeCompare(b.k)).map(m => (
            <tr key={m.k} className="ligne-maison">
              <td className="px-4 py-1.5 whitespace-nowrap">{NOMS[Number(m.k.slice(5, 7)) - 1]} {m.k.slice(0, 4)}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{m.jours}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{m.samedis || '—'}</td>
              <td className="px-2 py-1.5 text-right tabular-nums font-semibold" style={{ color: m.tards ? 'var(--c-attente)' : undefined }}>{m.tards}</td>
              <td className="px-4 py-1.5 text-slate-600">{m.dates.map(x => `${jourSem(x)} ${court(x)}`).join(' · ') || 'tous tenus'}</td>
            </tr>))}
        </tbody>
      </table>
    </section>
  );
}
