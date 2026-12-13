// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useRef, useState } from 'react';
import { EnteteCarte, ListeEtats, LigneEtat, Encadre, PastilleEtat, Fenetre } from './ui.jsx';
import { informer, saisir } from '../lib/dialogue.jsx';
import SemaineTemps from './SemaineTemps.jsx';
import { nomDuCompte } from '../lib/nom.js';
import FicheBienEtre from './FicheBienEtre.jsx';
import SemaineTypeTemps from './SemaineTypeTemps.jsx';

/* L'ÉQUIPE — L'ÉCRAN DE LA DIRECTION. En tête, ce qui attend la direction (demandes, relevés à approuver,
   années à préparer) ; puis l'équipe et l'année de chacun sur une même grille, où l'on coche des personnes et glisse sur des semaines pour leur donner
   plus ou moins d'heures — Lucie propose la compensation (POST /plan, lib/monTemps.js `planHeures`), la direction corrige, puis
   enregistre. La direction ou la direction adjointe approuve seule. */
const hm = m => { if (m == null) return ''; const s = m < 0 ? '−' : ''; m = Math.abs(Math.round(m)); return `${s}${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };
const court = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');
const moisFr = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('fr-BE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const moisPrecedent = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const HEBDO = 36 * 60;
const VIOLET = 'var(--c-faveur, #6B46C1)';
const FOND = {
  travail: 'color-mix(in srgb, var(--c-principal) 20%, white)', forte: 'color-mix(in srgb, var(--c-attente) 60%, white)',
  legere: 'color-mix(in srgb, var(--c-disponible) 35%, white)', conge: 'color-mix(in srgb, var(--c-reussi) 40%, white)', vide: 'rgb(var(--gris-300))',
};

const joursEnMots = j => { const n = Number(j) || 0; const e = Math.floor(n), d = n - e >= 0.5;
  if (!e) return d ? 'une demi-journée' : '0 jour'; return `${e} jour${e > 1 ? 's' : ''}${d ? ' et demi' : ''}`; };
/* L'HORAIRE NORMAL EN UNE LIGNE : « lun.–ven. 8 h 30 – 16 h 12 », ou jour par jour quand ils diffèrent. */
const JC = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const hcourt = h => { const [a, b] = String(h || '').split(':'); return `${Number(a)} h${b && b !== '00' ? ` ${b}` : ''}`; };
function resumeHoraire(jours) {
  const js = (jours || []).map((j, i) => (j && j.debut ? { i, t: `${hcourt(j.debut)}–${hcourt(j.fin)}` } : null)).filter(Boolean);
  if (!js.length) return 'horaire normal à régler';
  if (js.every(x => x.t === js[0].t)) {
    const suite = js.every((x, k) => k === 0 || x.i === js[k - 1].i + 1);
    return `${suite && js.length > 1 ? `${JC[js[0].i]}–${JC[js[js.length - 1].i]}` : js.map(x => JC[x.i]).join(' ')} ${js[0].t}`;
  }
  return js.map(x => `${JC[x.i]} ${x.t}`).join(' · ');
}
export default function EquipeTemps({ api, onReleve, onPreparer, onBesoins }) {
  const [eq, setEq] = useState(null);
  const [poser, setPoser] = useState(null);       // la simulation des jours de récupération
  const [poseEnCours, setPoseEnCours] = useState(false);
  const simulerRecup = async retirer => {
    setPoseEnCours(true);
    try { setPoser({ ...(await api('/recuperation/poser', { method: 'POST', body: JSON.stringify({ retirer }) })), retirer }); }
    catch (e) { informer({ message: e.message }); } finally { setPoseEnCours(false); }
  };
  const appliquerRecup = async () => {
    setPoseEnCours(true);
    try { await api('/recuperation/poser', { method: 'POST', body: JSON.stringify({ retirer: poser.retirer, ecrire: true }) }); setPoser(null); await charger(); }
    catch (e) { informer({ message: e.message }); } finally { setPoseEnCours(false); }
  };
  const [mods, setMods] = useState([]);
  const [suivi, setSuivi] = useState([]);
  const [aCouvrir, setACouvrir] = useState([]);    // les jours d'examen à venir sans personne à un moment
  const [erreur, setErreur] = useState(null);
  const [choisis, setChoisis] = useState(new Set());
  const [zone, setZone] = useState(null);        // [i0, i1] des semaines glissées
  const [menu, setMenu] = useState(false);
  const [delta, setDelta] = useState(240);
  const [prop, setProp] = useState(null);        // la proposition de Lucie
  const [exclure, setExclure] = useState({});    // { uid: [lundis] } retirés de la compensation
  const [enCours, setEnCours] = useState(false);
  const glisse = useRef(false);
  const depart = useRef(null);                  // { k, i } : la case où le geste a commencé ; un clic sans glisser ouvre la semaine
  const [semaine, setSemaine] = useState(null); // { k, i } : la fenêtre de la semaine
  const [detail, setDetail] = useState(null);
  const [horaireDe, setHoraireDe] = useState(null);   // la personne dont on règle l'horaire normal   // l'identifiant de la personne dont le détail est ouvert
  const eqRef = useRef(null);
  const mois = moisPrecedent();

  const charger = () => Promise.all([
    api('/equipe-annee').then(setEq),
    api('/modulations').then(l => setMods((l || []).filter(m => ['proposee', 'controlee'].includes(m.statut)))).catch(() => setMods([])),
    api(`/suivi?mois=${mois}`).then(setSuivi).catch(() => setSuivi([])),
    api('/besoins').then(b => setACouvrir((b.jours_examen || []).filter(j => !j.couvert && !j.passe))).catch(() => setACouvrir([])),
  ]).then(() => setErreur(null)).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const fin = () => {
      if (!glisse.current) return;
      glisse.current = false;
      const d = depart.current;
      // UN CLIC, PAS UN GLISSÉ : la semaine de la personne s'ouvre, heures en vertical.
      if (d && !d.bouge) {
        setZone(null); setMenu(false);
        if (eqRef.current?.personnes[d.k]?.semaines[d.i]?.statut === 'travail') setSemaine({ k: d.k, i: d.i });
        else informer({ message: 'Cette semaine est un congé, une fermeture de l’école, ou n’est pas encore préparée : elle ne porte pas d’heures.' });
        return;
      }
      setMenu(true);
    };
    window.addEventListener('pointerup', fin); return () => window.removeEventListener('pointerup', fin);
  }, []);

  eqRef.current = eq;
  if (erreur && !eq) return <Encadre etat="corriger" titre="L’équipe">{erreur}</Encadre>;
  if (!eq) return <p className="text-sm text-slate-500">Chargement…</p>;

  const accepter = async m => { try { await api(`/modulations/${m.id}/valider`, { method: 'POST', body: JSON.stringify({ etape: 'direction' }) }); charger(); } catch (e) { informer({ message: e.message }); } };
  const refuser = async m => {
    const motif = await saisir({ message: `Pourquoi refuser la demande de ${m.nom} ?`, multiligne: true, obligatoire: true });
    if (!motif) return;
    try { await api(`/modulations/${m.id}/refuser`, { method: 'POST', body: JSON.stringify({ motif }) }); charger(); } catch (e) { informer({ message: e.message }); }
  };
  const aApprouver = suivi.filter(p => p.releve.includes('personne') && !p.releve.includes('direction'));
  const sansAnnee = eq.personnes.filter(p => !p.genere);
  const nbAttente = mods.length + (aApprouver.length ? 1 : 0) + (sansAnnee.length ? 1 : 0) + (aCouvrir.length ? 1 : 0);

  const bornes = zone ? [Math.min(...zone), Math.max(...zone)] : null;
  const dansZone = (k, i) => bornes && choisis.has(eq.personnes[k].id) && i >= bornes[0] && i <= bornes[1];
  const commencer = (k, i) => { depart.current = { k, i, bouge: false }; glisse.current = true; setZone([i, i]); setMenu(false); setProp(null); };
  const etendre = i => {
    if (!glisse.current) return;
    if (depart.current && i !== depart.current.i && !depart.current.bouge) {
      depart.current.bouge = true;
      const id = eq.personnes[depart.current.k].id;
      if (!choisis.has(id)) setChoisis(c => new Set([...c, id]));   // glisser sur sa ligne coche la personne
    }
    setZone(z => (z ? [z[0], i] : z));
  };
  const cocher = id => setChoisis(c => { const n = new Set(c); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const proposer = async (excl = exclure) => {
    if (!bornes) return;
    setEnCours(true);
    try {
      const j = await api('/plan', { method: 'POST', body: JSON.stringify({ uids: [...choisis], lundis: eq.semaines.slice(bornes[0], bornes[1] + 1), delta, exclure: excl }) });
      setProp(j); setMenu(false);
    } catch (e) { informer({ message: e.message }); } finally { setEnCours(false); }
  };
  const basculerExclu = (uid, l) => {
    const n = { ...exclure, [uid]: (exclure[uid] || []).includes(l) ? exclure[uid].filter(x => x !== l) : [...(exclure[uid] || []), l] };
    setExclure(n); proposer(n);
  };
  const enregistrer = async () => {
    setEnCours(true);
    try {
      await api('/plan', { method: 'POST', body: JSON.stringify({ uids: [...choisis], lundis: eq.semaines.slice(bornes[0], bornes[1] + 1), delta, exclure, ecrire: true }) });
      setProp(null); setZone(null); setExclure({}); await charger();
      informer({ message: 'Le plan est enregistré : les années sont modifiées.' });
    } catch (e) { informer({ message: e.message }); } finally { setEnCours(false); }
  };
  // Les semaines de la proposition, pour les montrer sur la grille avant d'enregistrer.
  const apercu = new Map();
  for (const r of prop?.resultats || []) for (const c of [...(r.chargees || []), ...(r.compensees || [])]) apercu.set(`${r.uid}|${c.lundi}`, c.apres);

  return (
    <div className="space-y-4">
      <section className="carte overflow-hidden">
        <EnteteCarte titre="Ce qui vous attend" sous={nbAttente ? `${nbAttente} chose(s)` : 'rien pour l’instant'} />
        {nbAttente ? (
          <ListeEtats className="!border-0 !rounded-none">
            {mods.map(m => (
              <LigneEtat key={m.id} etat="surveiller" titre={`${m.simple ? 'Demande' : 'Modulation'} de ${m.nom}`}
                sous={`${m.resume}${m.mot ? ` · « ${m.mot} »` : ''} · Lucie a vérifié : l’année garde ses heures et ses 13 semaines de congé`}
                droite={<div className="flex gap-2"><button type="button" className="bouton" onClick={() => refuser(m)}>Refuser</button>
                  <button type="button" className="bouton bouton-fort" onClick={() => accepter(m)}>Accepter</button></div>} />))}
            {aCouvrir.length > 0 && (
              <LigneEtat etat="corriger" titre={`Jours d’examen sans personne du secrétariat à un moment : ${aCouvrir.length}`}
                sous={aCouvrir.slice(0, 4).map(j => `${new Date(`${j.date}T12:00:00Z`).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} (${j.trous.map(t => `${t.de}–${t.a}`).join(', ')})`).join(' · ')}
                droite={<button type="button" className="bouton bouton-fort" onClick={onBesoins}>Voir et couvrir</button>} />)}
            {aApprouver.length > 0 && (
              <LigneEtat etat="disponible" titre={`Relevés de ${moisFr(mois)} à approuver : ${aApprouver.length}`}
                sous={aApprouver.map(p => `${p.nom} (${p.solde >= 0 ? '+ ' : ''}${hm(p.solde)})`).join(' · ')}
                droite={<button type="button" className="bouton bouton-fort" onClick={() => onReleve(aApprouver[0].id)}>Voir et approuver</button>} />)}
            {sansAnnee.length > 0 && (
              <LigneEtat etat="surveiller" titre={`Année à préparer : ${sansAnnee.map(p => p.nom).join(', ')}`}
                sous="Leurs 52 semaines ne sont pas encore générées." droite={<button type="button" className="bouton" onClick={onPreparer}>Préparer l’année</button>} />)}
          </ListeEtats>
        ) : <p className="text-sm text-slate-500 m-0 px-4 py-3">Aucune demande, aucun relevé à approuver.</p>}
      </section>

      <HoraireDeLaSemaine api={api} onOuvrir={(uid, lundi) => {
        const k = (eq?.personnes || []).findIndex(p => p.id === uid);
        const i = k < 0 ? -1 : (eq.personnes[k].semaines || []).findIndex(x => x.lundi === lundi);
        if (k >= 0 && i >= 0 && eq.personnes[k].semaines[i]?.statut === 'travail') setSemaine({ k, i });
      }} />

      <section className="carte overflow-hidden">
        <EnteteCarte titre="L’équipe et l’année de chacun" sous="Une case = une semaine : touchez-la pour ouvrir la semaine de la personne ; glissez sur des semaines pour donner plus ou moins d’heures. Le nom ouvre le détail de la personne.">
          <button type="button" className="bouton" onClick={() => simulerRecup(false)}>Poser les jours de récupération</button>
        </EnteteCarte>
        <div className="px-4 py-3 select-none">
          {/* LES 52 SEMAINES TIENNENT EN LARGEUR : chaque case prend sa part de la ligne, quelle que soit la largeur de l'écran. */}
          <div className="grid items-center gap-x-3 gap-y-1.5" style={{ gridTemplateColumns: '1.1rem minmax(9rem, 13rem) minmax(0, 1fr) auto' }}>
            <span /><span />
            <div className="flex gap-[2px] h-4">
              {eq.semaines.map((l, i) => <span key={l} className="flex-1 min-w-0 relative">{i % 4 === 0 && <span className="absolute left-0 bottom-0 text-mention text-slate-400 whitespace-nowrap">{court(l)}</span>}</span>)}
            </div>
            <span className="text-mention text-slate-500 font-semibold text-right leading-tight">Bilan de l’année<br /><span className="font-normal">comptées / dues</span></span>
            {eq.personnes.map((p, k) => {
              const modele = Math.round(HEBDO * (p.fraction || 1));
              const recup = p.recup;
              return [
                <input key={`c${p.id}`} type="checkbox" checked={choisis.has(p.id)} onChange={() => cocher(p.id)} aria-label={`Choisir ${p.nom}`} />,
                <div key={`n${p.id}`} className="min-w-0 leading-tight">
                  <button type="button" onClick={() => setDetail(d => (d === p.id ? null : p.id))} disabled={!p.genere}
                    className="text-left text-sm truncate hover:text-iip-blue max-w-full" title={p.genere ? 'Le détail de la personne' : 'Année non préparée'}>
                    {p.nom}{p.fraction && Number(p.fraction) !== 1 ? <span className="text-slate-400 text-second"> · {Math.round(Number(p.fraction) * 100)} %</span> : null}
                  </button>
                  <button type="button" onClick={() => setHoraireDe({ utilisateur_id: p.id, nom: p.nom, fraction: p.fraction, formule: p.formule })}
                    className="block text-left text-mention text-iip-blue hover:underline truncate max-w-full" title="Régler l’horaire normal de la personne">
                    {resumeHoraire(p.horaire)}{p.horaire_propre ? '' : ' (modèle)'} ✎
                  </button>
                </div>,
                <div key={`f${p.id}`} className="flex gap-[2px] h-5">
                  {p.semaines.map((s, i) => {
                    const vaut = apercu.get(`${p.id}|${s.lundi}`) ?? s.reel ?? s.prevu;
                    const fond = s.recup ? VIOLET : s.statut === 'travail' ? (vaut > modele ? FOND.forte : vaut < modele ? FOND.legere : FOND.travail) : s.statut ? FOND.conge : FOND.vide;
                    const change = apercu.has(`${p.id}|${s.lundi}`);
                    return (
                      <span key={s.lundi} title={`Semaine du ${court(s.lundi)} — ${s.statut === 'travail' ? hm(vaut) : s.statut ? 'congé' : '—'}${s.reel != null && s.prevu != null && s.reel !== s.prevu ? ` (prévu ${hm(s.prevu)})` : ''}`}
                        onPointerDown={e => { e.preventDefault(); commencer(k, i); }} onPointerEnter={() => etendre(i)}
                        className="flex-1 min-w-0 rounded-[3px] cursor-crosshair" style={{ background: fond,
                          boxShadow: dansZone(k, i) ? '0 0 0 2px var(--c-attente)' : change ? '0 0 0 2px var(--c-principal)' : undefined }} />);
                  })}
                </div>,
                <span key={`r${p.id}`} className="text-second tabular-nums text-right whitespace-nowrap leading-tight">
                  {!p.genere || !recup ? <span className="text-slate-500">année non préparée</span> : <>
                    {recup.a_recuperer >= 60
                      ? <b style={{ color: VIOLET }}>{hm(recup.a_recuperer)} à récupérer · {recup.pris > 0 ? (recup.reste > 0 ? `reste ${joursEnMots(recup.jours_reste)}` : 'posé') : joursEnMots(recup.jours)}</b>
                      : recup.manque >= 60 ? <b style={{ color: 'var(--c-attente)' }}>{hm(recup.manque)} à replacer</b>
                      : <b className="text-slate-700">juste</b>}
                    <br /><span className="text-mention text-slate-500">{hm(recup.comptees)} comptées sur {hm(recup.du)}{recup.bonus_soir + recup.bonus_samedi > 0 ? ` (dont + ${hm(recup.bonus_soir + recup.bonus_samedi)} soir et samedi)` : ''}</span>
                  </>}
                </span>,
                detail === p.id && p.genere ? (
                  <div key={`d${p.id}`} className="col-span-4 my-1">
                    <FicheBienEtre nom={p.nom} fraction={p.fraction} recup={p.recup} detailSeul
                      semaines={p.semaines.map(x => ({ lundi: x.lundi, statut: x.statut, apres: x.reel ?? x.prevu }))} />
                  </div>) : null,
              ];
            })}
            <span /><span className="text-mention text-slate-500">présents</span>
            <div className="flex gap-[2px]">
              {eq.presents.map((n, i) => <span key={i} className="flex-1 min-w-0 text-center text-mention tabular-nums" style={{ color: n && n < (eq.presents_min || 1) ? 'var(--c-refuse)' : 'rgb(var(--gris-500))' }}>{n || ''}</span>)}
            </div>
            <span />
          </div>
        </div>
        <div className="flex flex-wrap gap-4 px-4 pb-2 text-mention text-slate-500">
          {[['travail', 'horaire classique'], ['forte', 'plus d’heures'], ['legere', 'moins d’heures'], ['conge', 'congé'], ['vide', 'école fermée / non préparé']].map(([k, l]) => (
            <span key={k}><i className="inline-block w-3.5 h-3 rounded-sm align-[-1px] mr-1" style={{ background: FOND[k] }} />{l}</span>))}
          <span><i className="inline-block w-3.5 h-3 rounded-sm align-[-1px] mr-1" style={{ background: VIOLET }} />à récupérer (avant la semaine 1 suivante)</span>
        </div>

        {horaireDe && <SemaineTypeTemps api={api} personne={horaireDe} onFermer={() => setHoraireDe(null)} onFait={() => { setHoraireDe(null); charger(); }} />}
        {poser && (
          <Fenetre large="grande" titre={poser.retirer ? 'Retirer les jours de récupération posés' : 'Poser les jours de récupération avant la semaine 1'}
            sous={`Simulation : rien n’est encore écrit. La semaine 1 de l’année suivante commence le ${poser.avant.split('-').reverse().join('/')} ; les jours se posent dans les dernières semaines de travail, en partant de la fin, jamais un jour d’examen ni un mois signé.`}
            onFermer={() => setPoser(null)}
            pied={<>
              {!poser.retirer && <button type="button" className="bouton" disabled={poseEnCours} onClick={() => simulerRecup(true)}>Retirer les jours déjà posés…</button>}
              <span className="flex-1" />
              <button type="button" className="bouton" onClick={() => setPoser(null)}>Annuler</button>
              <button type="button" className="bouton bouton-fort" disabled={poseEnCours || !poser.personnes.some(p => p.changes.length)} onClick={appliquerRecup}>
                {poser.retirer ? 'Retirer' : 'Poser'} {poser.personnes.reduce((t, p) => t + p.changes.length, 0)} jour(s)</button>
            </>}>
            <table className="w-full text-second">
              <thead><tr className="tab-entete"><th className="text-left px-2 py-1.5">Personne</th><th className="text-right px-2 py-1.5">À récupérer</th><th className="text-left px-2 py-1.5">{poser.retirer ? 'Jours rendus' : 'Jours posés'}</th></tr></thead>
              <tbody>
                {poser.personnes.map(p => (
                  <tr key={p.uid} className="ligne-maison align-top">
                    <td className="px-2 py-1.5 whitespace-nowrap">{p.nom}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap" style={{ color: VIOLET }}>{p.a_recuperer != null ? hm(p.a_recuperer) : ''}{p.deja > 0 && <div className="text-mention text-slate-500">déjà posé : {hm(p.deja)}</div>}</td>
                    <td className="px-2 py-1.5">
                      {!p.changes.length ? <span className="text-slate-400">{poser.retirer ? 'rien de posé' : p.a_recuperer > 0 ? 'déjà posé' : 'rien à récupérer'}</span>
                        : p.changes.map(c => {
                          const jj = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][new Date(`${c.jour}T00:00:00Z`).getUTCDay()];
                          return <div key={c.jour}>{jj} {court(c.jour)} — {poser.retirer ? 'la journée revient' : c.entier ? <>journée de récupération <span className="text-slate-500">({hm(c.minutes)})</span></> : <>demi-journée : travail de {c.de} à {c.a} <span className="text-slate-500">({hm(c.minutes)} récupérées)</span></>}</div>;
                        })}
                    </td>
                  </tr>))}
              </tbody>
            </table>
          </Fenetre>)}

        {menu && bornes && (
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-t" style={{ borderColor: 'var(--c-filet, rgb(var(--gris-200)))', background: 'color-mix(in srgb, var(--c-attente) 7%, white)' }}>
            <b className="text-sm">{eq.personnes.filter(p => choisis.has(p.id)).map(p => p.nom).join(', ') || 'Cochez une personne'} · du {court(eq.semaines[bornes[0]])} au {court(eq.semaines[bornes[1]])}</b>
            <label className="text-second text-slate-600 inline-flex items-center gap-2">par semaine
              <select className="controle" value={delta} onChange={e => setDelta(Number(e.target.value))}>
                {[120, 240, 360, 480, -120, -240, -360].map(m => <option key={m} value={m}>{m > 0 ? '+ ' : '− '}{Math.abs(m) / 60} h</option>)}
              </select></label>
            <button type="button" className="bouton bouton-fort" disabled={!choisis.size || enCours} onClick={() => { setExclure({}); proposer({}); }}>Proposer</button>
            <button type="button" className="bouton" onClick={() => { setMenu(false); setZone(null); }}>Annuler</button>
          </div>)}

        {prop && (
          <div className="px-4 py-3 border-t space-y-2" style={{ borderColor: 'var(--c-filet, rgb(var(--gris-200)))' }}>
            <div className="text-sm font-semibold">Proposition de Lucie — rien n’est encore enregistré</div>
            {prop.resultats.map(r => (
              <div key={r.uid} className="text-second">
                <b>{r.nom}</b>{' · '}
                {r.erreurs?.length ? <span style={{ color: 'var(--c-refuse)' }}>{r.erreurs.join(' ')}</span> : <>
                  {r.chargees.length} semaine(s) à {hm(r.chargees[0]?.apres)} · compensé sur :{' '}
                  {r.compensees.map(c => (
                    <button key={c.lundi} type="button" className="underline decoration-dotted mx-0.5" title="Retirer cette semaine de la compensation"
                      onClick={() => basculerExclu(r.uid, c.lundi)}>{court(c.lundi)} ({hm(c.apres)})</button>))}
                  {(exclure[r.uid] || []).length > 0 && <span className="text-slate-500"> · écartées : {(exclure[r.uid] || []).map(court).join(', ')}</span>}
                  {' · '}<PastilleEtat etat={r.apres === r.du ? 'reussi' : 'corriger'}>{r.apres === r.du ? `année : ${hm(r.du)} ✓` : `année : ${hm(r.apres)} pour ${hm(r.du)}`}</PastilleEtat>
                  {r.avertissements?.length ? <div className="text-slate-500">{r.avertissements.join(' ')}</div> : null}
                </>}
              </div>))}
            <p className="text-mention text-slate-500 m-0">Lucie compense dans les semaines calmes de chacun, en évitant les grands moments, dans les bornes (45 h au plus, 8 h par jour). Touchez une semaine compensée pour l’écarter : Lucie en prend une autre.</p>
            <div className="flex gap-2">
              <button type="button" className="bouton bouton-fort" disabled={enCours || prop.bloque} onClick={enregistrer}>Enregistrer</button>
              <button type="button" className="bouton" onClick={() => { setProp(null); setZone(null); setExclure({}); }}>Annuler</button>
            </div>
          </div>)}
      </section>
      {semaine && eq.personnes[semaine.k]?.semaines[semaine.i]?.statut === 'travail' && (
        <SemaineTemps api={api} equipe={eq.personnes} personneInitiale={eq.personnes[semaine.k]} lundiInitial={eq.semaines[semaine.i]}
          semaines={eq.semaines} onFermer={() => setSemaine(null)} onFait={() => charger()} />)}
    </div>
  );
}

/* L'HORAIRE DE L'ÉQUIPE, CETTE SEMAINE. Qui est là, quel jour, à quelles heures — prévu, ou réel quand un écart est encodé ; congé, absence, férié en clair.
   Une case de travail ouvre la semaine de la personne. Serveur : GET /equipe-semaine/:lundi (lib/tempsTravail.js `semaineEquipe`). */
const lundiDe = d => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const plusJours = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function HoraireDeLaSemaine({ api, onOuvrir }) {
  const auj = new Date().toISOString().slice(0, 10);
  const [lundi, setLundi] = useState(() => lundiDe(auj));
  const [d, setD] = useState(null);
  useEffect(() => { setD(null); api(`/equipe-semaine/${lundi}`).then(setD).catch(() => setD({ personnes: [], jours: [] })); }, [lundi]); // eslint-disable-line react-hooks/exhaustive-deps
  const jours = (d?.jours || []).map((j, i) => ({ ...j, i }))
    .filter(j => j.i < 5 || (d.personnes || []).some(p => p.jours[j.i]?.present));
  const nomJour = j => new Date(`${j}T12:00:00Z`).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');
  const caseDe = (p, j) => {
    const c = p.jours[j.i] || {};
    if (j.ferie) return { texte: j.ferie, etat: 'neutre' };
    if (c.statut && c.statut !== 'travail') return { texte: 'congé', etat: 'reussi' };
    if (c.absence) return { texte: c.absence, etat: 'surveiller' };
    if (c.reel) return { texte: `${c.reel} *`, etat: 'disponible', note: 'réel (écart encodé)' };
    if (c.plan) return { texte: c.plan, etat: 'disponible' };
    if (c.present) return { texte: 'présent', etat: 'disponible' };
    return null;
  };
  return (
    <section className="carte overflow-hidden">
      <EnteteCarte titre="L’horaire de l’équipe" sous={d ? `semaine du ${court(lundi)}` : 'chargement…'}>
        <div className="flex items-center gap-1">
          <button type="button" className="bouton bouton-compact" onClick={() => setLundi(plusJours(lundi, -7))} aria-label="Semaine précédente">‹</button>
          <button type="button" className="bouton bouton-compact" onClick={() => setLundi(lundiDe(auj))} disabled={lundi === lundiDe(auj)}>Cette semaine</button>
          <button type="button" className="bouton bouton-compact" onClick={() => setLundi(plusJours(lundi, 7))} aria-label="Semaine suivante">›</button>
        </div>
      </EnteteCarte>
      {d && (d.personnes || []).length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left px-4 py-2 font-normal text-second text-slate-500" />
              {jours.map(j => <th key={j.jour} className={`px-2 py-2 text-left font-semibold text-second whitespace-nowrap ${j.jour === auj ? 'text-iip-blue' : 'text-slate-600'}`}
                style={j.jour === auj ? { boxShadow: 'inset 0 -2px 0 var(--c-principal)' } : undefined}>{nomJour(j.jour)}</th>)}
              <th className="px-4 py-2 text-right font-normal text-second text-slate-500">semaine</th>
            </tr></thead>
            <tbody>
              {d.personnes.map(p => (
                <tr key={p.id} className="border-t border-slate-100">
                  <td className="px-4 py-1.5 whitespace-nowrap">{nomDuCompte(p.nom, p.email)}</td>
                  {jours.map(j => { const c = caseDe(p, j); return (
                    <td key={j.jour} className="px-2 py-1.5 whitespace-nowrap">
                      {c ? <button type="button" disabled={c.etat !== 'disponible'}
                        onClick={() => onOuvrir?.(p.id, lundi)} title={c.note ? `horaire ${c.note}` : undefined}
                        className="pastille-etat tabular-nums" data-etat={c.etat}>{c.texte}</button>
                        : <span className="text-slate-300">—</span>}
                    </td>); })}
                  <td className="px-4 py-1.5 text-right tabular-nums text-slate-600 whitespace-nowrap">{p.preste != null ? hm(p.preste) : ''}</td>
                </tr>))}
              <tr className="border-t border-slate-200">
                <td className="px-4 py-1.5 text-second text-slate-500">présents</td>
                {jours.map(j => <td key={j.jour} className="px-2 py-1.5 text-second text-slate-600 tabular-nums">{d.personnes.filter(p => p.jours[j.i]?.present).length}</td>)}
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      ) : d ? <p className="text-sm text-slate-500 m-0 px-4 py-3">Personne n’est désigné dans le temps de travail.</p> : null}
    </section>
  );
}
