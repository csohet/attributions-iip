// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * ÉTAPE 3 D'HORAIRES ET LOGISTIQUE — LUCIE PROPOSE L'HORAIRE (Charles, 18/12/2026 : « le moteur le plus performant possible » ;
 * « tout le campus d'un coup » ; « éviter les journées de plus de 8 h ; des journées compactes pour les MDP »).
 * Le serveur rend les demandes construites comme le laboratoire (`lib/entreeMoteur.js`) ; le moteur (`lib/moteurHoraire.js`) tourne
 * dans un travailleur. Trois faces : la semaine d'une classe, les choix à poser, les enseignants. Rien ne s'écrit encore : c'est une
 * proposition à regarder ; l'adopter viendra ensuite.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { Encadre, TuileEtat } from './ui.jsx';
import VoletsRanges from './VoletsRanges.jsx';

const hm = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const JOURS = ['', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const TEINTES = ['#2C7DB8', '#7C5CBF', '#2F8F6A', '#C9862F', '#C05A3C', '#3E9C9C', '#8A6BB8', '#5B8DB8', '#B8860B', '#4F7F3A'];

/** LES ISSUES D'UNE SÉANCE QUI NE SE PLACE PAS (« des questions pour la personne face à l'écran »), la recommandation en premier. */
const ISSUES = [['plages', 'Lui ouvrir toutes les plages de l’école'], ['rouge', 'Passer outre le rouge de l’enseignant'], ['main', 'La laisser : je la placerai à la main']];

export default function PropositionHoraire() {
  const [annee] = useState(getAnnee());
  const [E, setE] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [temps, setTemps] = useState(12000);
  const [R, setR] = useState(null);
  const [etape, setEtape] = useState('pret');          // pret → passe1 → questions → passe2 → fini
  const [passes, setPasses] = useState([]);
  const [calcul, setCalcul] = useState(null);
  const [reponses, setReponses] = useState({});
  const [face, setFace] = useState('global');
  const [classe, setClasse] = useState('');
  const w = useRef(null);
  useEffect(() => {
    fetch(`/api/simulateur-salles/campus/moteur/entree?annee=${encodeURIComponent(annee)}`, { headers: authHeaders() })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); setE(j); setClasse(j.classes[0] ? `${j.classes[0].section}|${j.classes[0].bloc}` : ''); })
      .catch(e => setErreur(e.message));
    return () => w.current?.terminate();
  }, [annee]);
  useEffect(() => { if (!calcul) return undefined; const t = setInterval(() => setCalcul(c => (c ? { ...c, ecoule: Date.now() - c.t0 } : c)), 250); return () => clearInterval(t); }, [calcul?.t0]); // eslint-disable-line react-hooks/exhaustive-deps
  const parId = useMemo(() => new Map((E?.demandes || []).map(d => [d.id, d])), [E]);
  const travailler = ({ entree, tempsMs, avant, passesVoulues, ensuite }) => {
    w.current?.terminate();
    const t = new Worker(new URL('../lib/moteurTravailleur.js', import.meta.url), { type: 'module' });
    w.current = t; setCalcul({ t0: Date.now(), ecoule: 0, duree: tempsMs });
    t.onmessage = e => {
      if (e.data.passe) { setPasses(l => [...l, e.data.passe]); return; }
      setCalcul(null); t.terminate();
      if (e.data.ok) { setR(e.data.resultat); setFace('global'); ensuite(e.data.resultat); } else setErreur(e.data.erreur);
    };
    t.postMessage({ entree, tempsMs, avant, passes: passesVoulues });
  };
  // PASSAGE 1 ET 2 : les cas simples, puis les soucis (un tiers du temps).
  const commencer = () => { setPasses([]); setReponses({}); setEtape('passe1');
    travailler({ entree: E, tempsMs: Math.round(temps / 3), passesVoulues: ['simples', 'soucis'], ensuite: r => setEtape(r.nonPlacees.length ? 'questions' : 'pret2') }); };
  // PASSAGE 3 : les réponses appliquées, puis l'optimisation (déplacements et permutations) à partir de l'horaire déjà posé.
  const optimiser = () => {
    const entree = { ...E, demandes: E.demandes.map(d => { const v = reponses[d.id]; return v === 'plages' ? { ...d, plages: null } : v === 'rouge' ? { ...d, ignorerRouge: true } : d; }) };
    setEtape('passe2');
    travailler({ entree, tempsMs: temps, avant: R.etat, passesVoulues: ['soucis', 'optimisation'], ensuite: () => setEtape('fini') });
  };
  if (erreur) return <Encadre etat="corriger">{erreur}</Encadre>;
  if (!E) return <p className="text-second" style={{ color: 'var(--cp-gris)' }}>Lucie rassemble les demandes de toutes les sections…</p>;
  const seances = E.demandes.reduce((t, d) => t + d.n, 0);
  const profs = new Set(E.demandes.flatMap(d => d.profs)).size;
  const nonPlacees = R ? [...new Map(R.nonPlacees.map(x => [x.demande, x])).values()] : [];
  const NOMS = { simples: 'Les cas simples', soucis: 'Les soucis', optimisation: 'L’optimisation' };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <span className="text-second shrink-0"><b>{E.classes.length}</b> classes · <b>{seances}</b> séances par semaine · <b>{profs}</b> enseignants · <b>{E.locaux.length}</b> locaux</span>
        <span className="flex-1" />
        <span className="text-mention shrink-0" style={{ color: 'var(--cp-gris)' }}>Temps de recherche</span>
        <div className="segments shrink-0">{[[6000, '6 s'], [12000, '12 s'], [30000, '30 s'], [60000, '1 min']].map(([v, t]) =>
          <button key={v} type="button" aria-pressed={temps === v} className={temps === v ? 'bg-iip-blue text-white px-3' : 'px-3'} onClick={() => setTemps(v)}>{t}</button>)}</div>
        <button type="button" className="bouton bouton-fort shrink-0" disabled={!!calcul || !E.demandes.length} onClick={commencer}>{R ? 'Tout recommencer' : 'Lucie propose l’horaire'}</button>
      </div>
      {/* LES PASSAGES, l'un après l'autre : ce que chacun a fait. */}
      {(passes.length > 0 || calcul) && <div className="flex items-center gap-2 flex-nowrap overflow-x-auto text-second">
        {passes.map((x, i) => <span key={i} className="shrink-0 inline-flex items-center gap-1.5 border px-2 py-1" style={{ borderColor: 'var(--cp-filet, #DCE2EA)', background: '#fff' }}>
          <b className="inline-grid place-items-center w-5 h-5 rounded-full text-white text-mention" style={{ background: 'var(--c-reussi)' }}>{i + 1}</b>{i >= 2 && x.nom === 'soucis' ? 'Vos réponses appliquées' : NOMS[x.nom] || x.nom}
          <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{x.placees} placées · {x.nonPlacees} en attente · {x.huit} journées &gt; 8 h</span></span>)}
        {calcul && <span className="shrink-0 text-mention" style={{ color: 'var(--cp-gris)' }}>Lucie travaille… {Math.round(calcul.ecoule / 1000)} s sur {Math.round(calcul.duree / 1000)}</span>}
      </div>}
      {calcul && <div className="h-1.5 bg-slate-100 overflow-hidden"><div className="h-full" style={{ width: `${Math.min(100, calcul.ecoule / calcul.duree * 100)}%`, background: 'var(--c-principal)', transition: 'width .25s' }} /></div>}
      {!!E.vides.length && etape === 'pret' && <p className="text-mention" style={{ color: 'var(--cp-gris)' }}>Sans demande : {E.vides.map(v => `${v.section}${v.bloc ? ` ${v.bloc}` : ''} (${v.raison})`).join(' · ')}.</p>}
      {!R && !calcul && <Encadre etat="neutre">Lucie part des attributions et du verre de chaque UE (comme le laboratoire), des disponibilités des enseignants et des locaux, et place tout le campus en plusieurs passages :
        les cas simples, puis les soucis, puis vos réponses aux questions, puis l’optimisation (déplacements et permutations). Après chaque passage, l’horaire global des étudiants. Rien ne s’écrit : on regarde, puis on adoptera.</Encadre>}
      {/* LES QUESTIONS : ce qui ne se place pas, une issue par séance, la recommandation de Lucie en premier. */}
      {etape === 'questions' && <div className="carte bg-white p-3 space-y-2">
        <div className="flex items-center gap-2 flex-nowrap"><b>{nonPlacees.length} question{nonPlacees.length > 1 ? 's' : ''} avant l’optimisation</b>
          <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>Une issue par séance ; sans réponse, Lucie la laisse pour la main.</span><span className="flex-1" />
          <button type="button" className="bouton shrink-0" onClick={() => setReponses(Object.fromEntries(nonPlacees.map(x => [x.demande, 'plages'])))}>Suivre Lucie partout</button>
          <button type="button" className="bouton bouton-fort shrink-0" onClick={optimiser}>Lancer l’optimisation</button></div>
        <VoletsRanges elements={nonPlacees.map(x => ({ ...x, d: parId.get(x.demande) }))} cle={x => x.demande} hauteur="18rem"
          rangements={[['Section', x => x.d?.section || '—'], ['Enseignant', x => x.d?.professeur || 'Sans enseignant']]}
          ligne={x => <div className="flex items-center gap-2 py-1 flex-wrap">
            <b className="text-second truncate">{x.d?.libelle}</b><span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{x.d?.section} {x.d?.bloc} · {x.d?.groupe} · {x.d?.professeur || 'sans enseignant'}</span>
            <span className="flex-1" />
            {ISSUES.map(([k, t], i) => <button key={k} type="button" className={`text-mention px-2 py-1 border rounded-champ ${reponses[x.demande] === k ? 'text-white' : ''}`}
              style={{ borderColor: i === 0 ? 'var(--c-principal)' : 'var(--cp-filet, #DCE2EA)', background: reponses[x.demande] === k ? 'var(--c-principal)' : '#fff' }}
              onClick={() => setReponses(r => ({ ...r, [x.demande]: k }))}>{t}</button>)}
          </div>} />
      </div>}
      {etape === 'pret2' && <div className="flex items-center gap-2"><span className="text-second">Tout est placé dès le premier passage.</span><button type="button" className="bouton bouton-fort" onClick={optimiser}>Lancer l’optimisation</button></div>}
      {R && <Resultat E={E} R={R} parId={parId} face={face} setFace={setFace} classe={classe} setClasse={setClasse} />}
    </div>);
}

function Resultat({ E, R, parId, face, setFace, classe, setClasse }) {
  const total = R.seances.length, nonP = R.nonPlacees.length;
  return <>
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
      <TuileEtat etat={nonP ? 'surveiller' : 'reussi'} valeur={`${total - nonP} / ${total}`} libelle="séances placées" precision={nonP ? `${nonP} choix à poser` : 'tout est placé'} />
      <TuileEtat etat={R.journeesDeHuit ? 'corriger' : 'reussi'} valeur={R.journeesDeHuit} libelle="journées d’étudiant > 8 h" />
      <TuileEtat etat="neutre" valeur={R.mesures.joursParEnseignant} libelle="jours de présence par enseignant" precision="en moyenne, semaine type" />
      <TuileEtat etat="neutre" valeur={`${R.mesures.trouEtudiantParJour} h`} libelle="de trou par journée d’étudiant" />
      <TuileEtat etat="neutre" valeur={`−${Math.max(0, Math.round((1 - R.cout / Math.max(1, R.coutDepart)) * 100))} %`} libelle="de gêne après la recherche" precision={`${R.ameliorations} améliorations`} />
    </div>
    <div className="flex items-center gap-1 border-b overflow-x-auto" style={{ borderColor: 'var(--cp-filet, #DCE2EA)' }} role="tablist">
      {[['global', 'L’horaire global des étudiants'], ['classe', 'La semaine d’une classe'], ['choix', `Les séances en attente${nonP ? ` (${nonP})` : ''}`], ['profs', 'Les enseignants']].map(([k, t]) =>
        <button key={k} type="button" role="tab" aria-selected={face === k} className={face === k ? 'onglet-page onglet-page-actif' : 'onglet-page'} onClick={() => setFace(k)}>{t}</button>)}
    </div>
    {face === 'global' && <VueGlobale E={E} R={R} parId={parId} ouvrir={c => { setClasse(c); setFace('classe'); }} />}
    {face === 'classe' && <SemaineClasse E={E} R={R} parId={parId} classe={classe} setClasse={setClasse} />}
    {face === 'choix' && (nonP
      ? <VoletsRanges elements={R.nonPlacees.map(s => ({ ...s, d: parId.get(s.demande) }))} cle={s => `${s.demande}#${s.rang}`}
          rangements={[['Section', s => s.d?.section || '—'], ['Enseignant', s => s.d?.professeur || 'Sans enseignant'], ['UE', s => (s.d ? `UE ${s.d.ue}` : '—')]]}
          ligne={s => <div className="flex items-center gap-2 text-second py-1">
            <b className="truncate">{s.d?.libelle}</b><span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{s.d?.section} {s.d?.bloc} · {s.d?.groupe} · {s.d?.professeur || 'sans enseignant'}</span>
            <span className="flex-1" /><span className="text-mention" style={{ color: 'var(--c-attente)' }}>pas de plage où groupe, enseignant et local sont libres ensemble</span></div>} />
      : <Encadre etat="reussi">Tout est placé : aucun choix à poser.</Encadre>)}
    {face === 'profs' && <Enseignants E={E} R={R} parId={parId} />}
  </>;
}

function SemaineClasse({ E, R, parId, classe, setClasse }) {
  const [section, bloc] = classe.split('|');
  const jours = [...new Set(E.plages.map(p => p.jour))].sort();
  const lignes = [...new Map(E.plages.map(p => [`${p.debut}-${p.fin}`, p])).values()].sort((a, b) => a.debut - b.debut);
  const ici = R.seances.filter(s => s.plage >= 0).map(s => ({ ...s, d: parId.get(s.demande) })).filter(s => s.d?.section === section && s.d?.bloc === bloc);
  const ues = [...new Set(ici.map(s => s.d.ue))];
  const sections = [...new Set(E.classes.map(c => c.section))];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <select className="controle shrink-0" value={classe} onChange={e => setClasse(e.target.value)} aria-label="Classe">
          {sections.map(s => <optgroup key={s} label={s}>{E.classes.filter(c => c.section === s).map(c => <option key={c.bloc} value={`${s}|${c.bloc}`}>{s} · {c.bloc} ({c.etudiants} étudiants)</option>)}</optgroup>)}
        </select>
        <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{ici.length} séances par semaine · une couleur par UE · les groupes côte à côte</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-mention" style={{ borderCollapse: 'separate', borderSpacing: 3, minWidth: 720 }}>
          <thead><tr><th style={{ width: 70 }} />{jours.map(j => <th key={j} className="text-center font-semibold" style={{ color: 'var(--cp-gris)' }}>{JOURS[j]}</th>)}</tr></thead>
          <tbody>{lignes.map(l => <tr key={l.debut}>
            <td className="align-top text-right pr-1" style={{ color: 'var(--cp-gris)' }}>{hm(l.debut)}<br />{hm(l.fin)}</td>
            {jours.map(j => { const l2 = ici.filter(s => s.jour === j && s.debut === l.debut); return (
              <td key={j} className="align-top" style={{ background: 'var(--fond-bande, #F4F6F9)', minHeight: 44, padding: 2 }}>
                <div className="flex gap-1">{l2.map(s => <div key={`${s.demande}#${s.rang}`} className="flex-1 min-w-0 rounded-champ px-1.5 py-1 text-white" title={`${s.d.libelle} · ${s.d.groupe} · ${s.d.professeur || ''} · ${s.local || 'local à trouver'}`}
                  style={{ background: TEINTES[ues.indexOf(s.d.ue) % TEINTES.length] }}>
                  <div className="font-semibold truncate">UE {s.d.ue} · {s.d.cours}</div><div className="truncate opacity-90">{s.d.groupe} · {s.local || '—'}</div></div>)}</div>
              </td>); })}
          </tr>)}</tbody>
        </table>
      </div>
    </div>);
}

function Enseignants({ E, R, parId }) {
  const parProf = useMemo(() => {
    const m = new Map();
    for (const s of R.seances) { if (s.plage < 0) continue; const d = parId.get(s.demande); if (!d?.profs.length) continue;
      const k = d.professeur || d.profs[0]; if (!m.has(k)) m.set(k, { nom: k, seances: 0, jours: new Set(), sections: new Set() });
      const x = m.get(k); x.seances++; x.jours.add(s.jour); x.sections.add(d.section); }
    return [...m.values()].map(x => ({ ...x, jours: [...x.jours].sort(), sections: [...x.sections] }));
  }, [R, parId]);
  return <VoletsRanges elements={parProf} cle={x => x.nom} vide="Aucun enseignant nommé."
    rangements={[['Jours de présence', x => `${x.jours.length} jour${x.jours.length > 1 ? 's' : ''}`], ['Section', x => x.sections], ['Nom', x => x.nom[0]]]}
    ligne={x => <div className="flex items-center gap-2 text-second py-1"><b className="truncate">{x.nom}</b>
      <span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{x.seances} séance{x.seances > 1 ? 's' : ''} · {x.jours.map(j => JOURS[j]).join(', ')}</span>
      <span className="flex-1" /><span className="text-mention" style={{ color: 'var(--cp-gris)' }}>{x.sections.join(', ')}</span></div>} />;
}

/** L'HORAIRE GLOBAL DES ÉTUDIANTS (Charles : « à chaque fois que des changements importants sont faits, montrer l'horaire global des
 * étudiants ») : une ligne par classe, une colonne par jour, chaque plage en petite case — pleine si la classe y a cours, orange au-delà
 * de 8 h dans la journée. Un clic ouvre la semaine de la classe. */
function VueGlobale({ E, R, parId, ouvrir }) {
  const jours = [...new Set(E.plages.map(p => p.jour))].sort();
  const lignesH = [...new Map(E.plages.map(p => [`${p.debut}`, p])).values()].sort((a, b) => a.debut - b.debut);
  const occ = useMemo(() => {
    const m = new Map();
    for (const s of R.seances) { if (s.plage < 0) continue; const d = parId.get(s.demande); if (!d) continue;
      const k = `${d.section}|${d.bloc}`; if (!m.has(k)) m.set(k, new Map()); const x = m.get(k), c = `${s.jour}|${s.debut}`; x.set(c, (x.get(c) || 0) + 1);
      // La journée de CHAQUE groupe d'étudiants (la règle des 8 h est celle de l'étudiant, pas de la classe entière).
      for (const u of d.unites) { const ku = `u${u}|${s.jour}`; const v = x.get(ku); x.set(ku, v ? [Math.min(v[0], s.debut), Math.max(v[1], s.fin)] : [s.debut, s.fin]); } }
    for (const x of m.values()) for (const [k, v] of x) if (k[0] === 'u' && v[1] - v[0] > 480) x.set(`long${k.slice(k.lastIndexOf('|') + 1)}`, true);
    return m;
  }, [R, parId]);
  const sections = [...new Set(E.classes.map(c => c.section))];
  return (
    <div className="overflow-auto" style={{ maxHeight: '32rem' }}>
      <table className="text-mention" style={{ borderCollapse: 'separate', borderSpacing: '6px 2px' }}>
        <thead><tr><th />{jours.map(j => <th key={j} className="font-semibold text-left" style={{ color: 'var(--cp-gris)' }}>{JOURS[j]}</th>)}</tr></thead>
        <tbody>{sections.map(sec => [
          <tr key={sec}><td colSpan={jours.length + 1} className="font-semibold pt-2" style={{ color: 'var(--c-principal)' }}>{sec}</td></tr>,
          ...E.classes.filter(c => c.section === sec).map(c => { const k = `${c.section}|${c.bloc}`, x = occ.get(k) || new Map(); return (
            <tr key={k} className="cursor-pointer" onClick={() => ouvrir(k)} title={`Ouvrir la semaine de ${c.section} ${c.bloc}`}>
              <td className="pr-2 whitespace-nowrap">{c.bloc} <span style={{ color: 'var(--cp-gris)' }}>· {c.etudiants}</span></td>
              {jours.map(j => { const long = !!x.get(`long${j}`); return (
                <td key={j}><div className="flex gap-px p-px" style={{ outline: long ? '2px solid var(--c-attente)' : 'none' }}>
                  {lignesH.map(l => { const n = x.get(`${j}|${l.debut}`) || 0; return <span key={l.debut} style={{ width: 9, height: 14, background: n ? 'var(--c-principal)' : '#E7ECF2', opacity: n ? Math.min(1, 0.45 + n * 0.2) : 1 }} />; })}
                </div></td>); })}
            </tr>); })])}
        </tbody>
      </table>
      <p className="text-mention mt-1" style={{ color: 'var(--cp-gris)' }}>Chaque petite case est une plage de la journée (de 8 h au soir) ; foncée quand la classe y a cours, plus foncée quand plusieurs groupes y sont ; cadre orange : un groupe d’étudiants y a une journée de plus de 8 h.</p>
    </div>);
}
