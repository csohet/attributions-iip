// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LES PLAGES D'EXAMEN (3.5.936, Charles : « choisir des jours différents, prévoir des heures (de XX à XX), calibrer le temps de
 * passage, prévoir des pauses, et que Lucie fixe les plages » ; maquette A validée : réglages à gauche, agenda calculé à droite).
 * Chaque changement est recalculé par le serveur (POST /api/calendrier/plages/calcul, réglages gardés) ; « Fixer les plages »
 * remplace les passages de l'épreuve (lib/plagesExamen.js). Dans l'agenda : un clic sur un étudiant puis sur un autre les échange ;
 * un clic sur une plage vide la bloque ou la rouvre. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { IconPlus, IconTrash, IconLock, IconDice5, IconCalendarCheck, IconArrowsExchange } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { demander } from '../lib/dialogue.jsx';
import { Fenetre, Encadre } from './ui.jsx';

const lire = async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; };
const frJour = d => new Date(`${d}T12:00:00`).toLocaleDateString('fr-BE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const lendemain = d => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); };
// Une date SQLite (« 2026-12-03 10:00:00 », UTC) lue partout, Safari compris.
const dateSql = v => { const d = new Date(String(v || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v || '')) ? '' : 'Z')); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-BE'); };
const ORDRES = [['alpha', 'A-Z'], ['groupes', 'Par groupe'], ['hasard', 'Au hasard'], ['choix', 'L’étudiant choisit']];

function Segments({ valeur, choix, onChoix }) {
  return (
    <div className="segments">{choix.map(([k, t]) => (
      <button key={k} type="button" aria-pressed={valeur === k} onClick={() => onChoix(k)}
        className={`px-2.5 py-1 text-second ${valeur === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{t}</button>))}</div>);
}
const Champ = ({ label, children }) => <label className="block"><span className="block text-mention text-slate-500">{label}</span>{children}</label>;

// « 202 par 4 = 48 × 4 et 2 × 5 » : jamais un groupe plus petit que la taille, le reste réparti.
function repartitionGroupes(n, t) {
  if (!n || !t) return 'un reste se répartit dans les groupes';
  let G = Math.floor(n / t); if (n % t > G) G = Math.ceil(n / t); G = Math.max(1, G);
  const base = Math.floor(n / G), extra = n % G;
  return `${n} par ${t} = ${extra ? `${G - extra} × ${base} et ${extra} × ${base + 1}` : `${G} × ${base}`}`;
}

export default function PlagesExamen({ annee, ue, cours, session, onAutre, onFermer }) {
  const cleEp = { annee, ue_num: ue.ue_num, cours_code: cours.cours_code || '', session };
  const [locaux, setLocaux] = useState([]);
  const [r, setR] = useState(null);
  const [plan, setPlan] = useState(null);
  const [res, setRes] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [message, setMessage] = useState(null);
  const [choisi, setChoisi] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const minuteur = useRef(null);

  useEffect(() => {
    fetch(`/api/calendrier/plages?annee=${encodeURIComponent(annee)}&ue=${ue.ue_num}&cours=${encodeURIComponent(cours.cours_code || '')}&session=${session}`, { headers: authHeaders() })
      .then(lire).then(j => {
        setLocaux(j.locaux || []); setPlan(j.plan);
        const s = session === 2 ? cours.s2 : cours.s1, k = session === 2 ? 's2' : 's1';
        const local = s?.[`${k}_local`] || '';
        setR(j.plan?.reglages || { forme: 'oral', partie: '', jours: [{ date: s?.[`${k}_date`] || new Date().toISOString().slice(0, 10), de: String(s?.[`${k}_heure`] || '09:00').slice(0, 5), a: '16:00' }],
          duree: 20, battement: 5, midi: { de: '12:00', a: '13:00' }, pause: { tous: 0, duree: 10 },
          jurys: [{ local, places: (j.locaux || []).find(l => l.nom === local)?.places || 0 }], ordre: 'alpha', echanges: [], bloquees: [] });
      }).catch(e => setErreur(e.message));
  }, [annee, ue.ue_num, cours, session]);

  // Chaque changement : recalcul (300 ms après le dernier geste), réglages gardés.
  useEffect(() => {
    if (!r) return undefined;
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => {
      fetch('/api/calendrier/plages/calcul', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...cleEp, reglages: r, garder: true }) })
        .then(lire).then(j => { setRes(j); setErreur(null); if (!r.graine && j.reglages?.graine) setR(x => ({ ...x, graine: j.reglages.graine })); })
        .catch(e => setErreur(e.message));
    }, 300);
    return () => clearTimeout(minuteur.current);
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps

  const noms = useMemo(() => new Map((res?.etudiants || []).map(e => [e.id, e.nom])), [res]);
  const maj = champs => { setMessage(null); setR(x => ({ ...x, ...champs })); };
  const majJour = (i, c) => maj({ jours: r.jours.map((j, k) => (k === i ? { ...j, ...c } : j)) });
  const majJury = (i, c) => maj({ jurys: r.jurys.map((j, k) => (k === i ? { ...j, ...c } : j)) });
  const vagues = r?.forme === 'vagues', groupes = r?.forme === 'groupes', liste = vagues || groupes;
  const ouvrable = r && (r.ordre === 'choix' || (groupes && r.partenaires));

  function cliquer(p, id) {
    if (id == null) { maj({ bloquees: p.bloquee ? r.bloquees.filter(c => c !== p.cle) : [...r.bloquees, p.cle] }); return; }
    if (choisi == null) { setChoisi(id); return; }
    if (choisi !== id) maj({ echanges: [...(r.echanges || []), [choisi, id]] });
    setChoisi(null);
  }
  async function ouvrir() {
    if (!(await demander(`Ouvrir les choix aux ${res?.besoin ?? ''} étudiant(s) de l’examen ? Chacun reçoit un message dans son espace et classe ses moments jusqu’au ${r.choix_jusqu_au.split('-').reverse().join('/')}. Les jours et les heures ne devraient plus changer ensuite.`))) return;
    setEnvoi(true); setErreur(null);
    try {
      const j = await fetch('/api/calendrier/plages/ouvrir', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...cleEp, reglages: r }) }).then(lire);
      setMessage(`Ouvert aux ${j.etudiants} étudiant(s) ; ${j.prevenus} prévenu(s) dans leur espace (les autres n’ont pas encore d’espace).`);
      setPlan(x => ({ ...(x || {}), choix_ouvert_le: new Date().toISOString().slice(0, 19).replace('T', ' '), choix_recus: x?.choix_recus || 0, choix_invites: j.etudiants }));
    } catch (e) { setErreur(e.message); } finally { setEnvoi(false); }
  }
  async function fixer() {
    if (plan?.fixe_le && !(await demander('Les passages de cet examen seront remplacés par ces plages. Continuer ?'))) return;
    if (r.ordre === 'choix' && r.choix_jusqu_au && r.choix_jusqu_au >= new Date().toISOString().slice(0, 10)
      && !(await demander('La date limite des choix n’est pas passée : les étudiants qui n’ont pas encore choisi seront placés de A à Z. Fixer quand même ?'))) return;
    setEnvoi(true); setErreur(null);
    try {
      const j = await fetch('/api/calendrier/plages/fixer', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ...cleEp, reglages: r }) }).then(lire);
      setMessage(`Plages fixées : ${j.etudiants} étudiant(s) en ${j.passages} passage(s). Listes à émarger, agendas et espace de l'étudiant portent l'heure de chacun.`);
      setPlan(x => ({ ...(x || {}), fixe_le: new Date().toISOString() }));
    } catch (e) { setErreur(e.message); } finally { setEnvoi(false); }
  }

  // L'agenda : par jour, une colonne par jury (oral) ou par local (vagues) ; plages et pauses rangées par heure.
  const jours = useMemo(() => {
    if (!res) return [];
    const m = new Map();
    for (const x of [...res.plages.map(p => ({ ...p, t: 'plage' })), ...res.pauses.map(p => ({ ...p, t: 'pause' }))]) {
      if (!m.has(x.date)) m.set(x.date, new Map());
      const col = m.get(x.date);
      if (!col.has(x.jury)) col.set(x.jury, []);
      col.get(x.jury).push(x);
    }
    return [...m.entries()].map(([date, col]) => ({ date, cols: [...col.entries()].sort((a, b) => a[0] - b[0])
      .map(([k, l]) => [k, l.sort((a, b) => a.de.localeCompare(b.de) || (a.t === 'pause' ? -1 : 1))]) }));
  }, [res]);

  const assez = res && !res.non_places.length && !res.trop_grands;
  return (
    <Fenetre titre={`Plages de l’examen — ${cours.cours_code || `UE ${ue.ue_num}`} ${cours.cours_nom || ''}`.trim()}
      sous={`${session === 2 ? 'Seconde' : 'Première'} session · UE ${ue.ue_num} ${ue.ue_nom || ''} · ${res?.besoin ?? '…'} étudiant(s)`}
      large="grande" onFermer={onFermer}
      pied={<>
        <button type="button" className="bouton mr-auto" onClick={onAutre}>Passages à la main</button>
        {plan?.fixe_le && <span className="text-mention text-slate-500">Fixées le {dateSql(plan.fixe_le)}</span>}
        <button type="button" className="bouton bouton-fort inline-flex items-center gap-1.5" disabled={envoi || !assez || !r?.jours?.length} onClick={fixer}>
          <IconCalendarCheck size={15} /> Fixer les plages</button>
      </>}>
      {!r ? (erreur ? <Encadre etat="corriger">{erreur}</Encadre> : <p className="text-sm text-slate-400">Chargement…</p>) : (
        <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)] text-sm">
          <div className="space-y-3">
            <Champ label="Forme"><Segments valeur={r.forme} choix={[['oral', 'Oral individuel'], ['groupes', 'Par groupes'], ['vagues', 'Écrit par vagues']]}
              onChoix={f => maj({ forme: f, duree: { vagues: 120, groupes: 40 }[f] || 20, battement: { vagues: 15, groupes: 10 }[f] || 5, echanges: [], bloquees: [] })} /></Champ>
            {groupes && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">Groupes de <input type="number" min="2" max="20" className="controle !px-1 w-[52px] text-center" value={r.taille || 4}
                  onChange={e => maj({ taille: Number(e.target.value) })} /> étudiants <span className="text-mention text-slate-400">({repartitionGroupes(res?.besoin, r.taille)})</span></div>
                <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={!!r.partenaires} onChange={e => maj({ partenaires: e.target.checked })} />
                  Les étudiants se choisissent des partenaires dans leur espace</label>
              </div>)}
            <Champ label="Partie (facultatif)"><input className="controle w-full" data-reponses="non" placeholder="oral, écrit…" value={r.partie || ''} onChange={e => maj({ partie: e.target.value })} /></Champ>
            <div>
              <span className="block text-mention text-slate-500">Jours et heures</span>
              {r.jours.map((j, i) => (
                <div key={i} className="flex items-center gap-1 mb-1">
                  <input type="date" className="controle !px-1.5 w-[132px]" value={j.date} onChange={e => majJour(i, { date: e.target.value })} />
                  <input className="controle !px-1 w-[54px] text-center" value={j.de} onChange={e => majJour(i, { de: e.target.value })} aria-label="De" />
                  <span className="text-slate-400">→</span>
                  <input className="controle !px-1 w-[54px] text-center" value={j.a} onChange={e => majJour(i, { a: e.target.value })} aria-label="À" />
                  <button type="button" className="text-slate-400 hover:text-slate-700" title="Retirer ce jour" onClick={() => maj({ jours: r.jours.filter((_, k) => k !== i) })}><IconTrash size={15} /></button>
                </div>))}
              <button type="button" className="text-iip-blue inline-flex items-center gap-1" onClick={() => {
                const d = r.jours[r.jours.length - 1];
                maj({ jours: [...r.jours, d ? { ...d, date: lendemain(d.date) } : { date: new Date().toISOString().slice(0, 10), de: '09:00', a: '16:00' }] });
              }}><IconPlus size={14} /> Un jour</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Champ label={vagues ? 'Durée de l’épreuve (min)' : 'Durée d’un passage (min)'}><input type="number" min="5" className="controle w-full" value={r.duree} onChange={e => maj({ duree: Number(e.target.value) })} /></Champ>
              <Champ label={vagues ? 'Entre deux vagues (min)' : 'Battement entre deux (min)'}><input type="number" min="0" className="controle w-full" value={r.battement} onChange={e => maj({ battement: Number(e.target.value) })} /></Champ>
            </div>
            <div>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={!!r.midi} onChange={e => maj({ midi: e.target.checked ? { de: '12:00', a: '13:00' } : null })} /> Pause de midi</label>
              {r.midi && <span className="ml-2 inline-flex items-center gap-1">
                <input className="controle !px-1 w-[54px] text-center" value={r.midi.de} onChange={e => maj({ midi: { ...r.midi, de: e.target.value } })} aria-label="Midi de" /> →
                <input className="controle !px-1 w-[54px] text-center" value={r.midi.a} onChange={e => maj({ midi: { ...r.midi, a: e.target.value } })} aria-label="Midi à" /></span>}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              Pause de <input type="number" min="0" className="controle !px-1 w-[52px] text-center" value={r.pause?.duree ?? 10} onChange={e => maj({ pause: { ...r.pause, duree: Number(e.target.value) } })} /> min
              toutes les <input type="number" min="0" className="controle !px-1 w-[52px] text-center" value={r.pause?.tous ?? 0} onChange={e => maj({ pause: { ...r.pause, tous: Number(e.target.value) } })} /> {vagues ? 'vagues' : 'passages'}
              <span className="text-mention text-slate-400">(0 = jamais)</span>
            </div>
            <div>
              <span className="block text-mention text-slate-500">{vagues ? 'Locaux (les places font la vague)' : 'Jurys en parallèle, chacun son local'}</span>
              {r.jurys.map((j, i) => (
                <div key={i} className="flex items-center gap-1 mb-1">
                  <span className="text-slate-500 w-[52px] shrink-0">{vagues ? `Local ${i + 1}` : `Jury ${i + 1}`}</span>
                  <select className="controle flex-1 min-w-0" value={j.local} onChange={e => majJury(i, { local: e.target.value, places: locaux.find(l => l.nom === e.target.value)?.places || j.places })}>
                    <option value="">— local —</option>
                    {[...new Set(locaux.map(l => l.type))].map(t => (
                      <optgroup key={t} label={t}>{locaux.filter(l => l.type === t).map(l => <option key={l.nom} value={l.nom}>{l.nom}{l.places ? ` (${l.places})` : ''}</option>)}</optgroup>))}
                    {j.local && !locaux.some(l => l.nom === j.local) && <option value={j.local}>{j.local}</option>}
                  </select>
                  {vagues && <input type="number" min="0" className="controle !px-1 w-[54px] text-center" title="Places" value={j.places || 0} onChange={e => majJury(i, { places: Number(e.target.value) })} />}
                  {r.jurys.length > 1 && <button type="button" className="text-slate-400 hover:text-slate-700" title="Retirer" onClick={() => maj({ jurys: r.jurys.filter((_, k) => k !== i) })}><IconTrash size={15} /></button>}
                </div>))}
              {r.jurys.length < 8 && <button type="button" className="text-iip-blue inline-flex items-center gap-1" onClick={() => maj({ jurys: [...r.jurys, { local: '', places: 0 }] })}>
                <IconPlus size={14} /> {vagues ? 'Un local' : 'Un jury'}</button>}
            </div>
            <Champ label="Ordre de passage">
              <div className="flex items-center gap-2">
                <Segments valeur={r.ordre} choix={ORDRES} onChoix={o => maj({ ordre: o, echanges: [] })} />
                {r.ordre === 'hasard' && <button type="button" className="text-slate-500 hover:text-slate-800" title="Nouveau tirage"
                  onClick={() => maj({ graine: 1 + Math.floor(Math.random() * 2147483000), echanges: [] })}><IconDice5 size={18} /></button>}
              </div></Champ>
            {ouvrable && (
              <div className="space-y-2 border-l-2 border-iip-blue pl-2">
                {r.ordre === 'choix' && <p className="m-0 text-mention text-slate-500">Chaque étudiant classe jusqu’à trois moments (matin ou après-midi d’un jour) dans son espace. À « Fixer », Lucie répartit :
                  les premiers choix d’abord, un tirage au sort départage un moment trop demandé, puis les deuxièmes et troisièmes choix ; ceux qui n’ont pas choisi passent de A à Z.</p>}
                {groupes && r.partenaires && <p className="m-0 text-mention text-slate-500">Chaque étudiant choisit jusqu’à {(r.taille || 4) - 1} camarade(s). Deux étudiants qui se sont choisis
                  l’un l’autre passent dans le même groupe ; Lucie complète les groupes avec les autres.</p>}
                <Champ label="Date limite des choix"><input type="date" className="controle" value={r.choix_jusqu_au || ''} onChange={e => maj({ choix_jusqu_au: e.target.value })} /></Champ>
                {plan?.choix_ouvert_le
                  ? <Encadre etat="disponible">Ouvert aux étudiants le {dateSql(plan.choix_ouvert_le)} : {plan.choix_recus ?? 0} choix reçu(s) sur {plan.choix_invites ?? '…'}.</Encadre>
                  : null}
                <button type="button" className="bouton inline-flex items-center gap-1.5" disabled={envoi || !assez || !r.choix_jusqu_au} onClick={ouvrir}>
                  {plan?.choix_ouvert_le ? 'Rouvrir et prévenir à nouveau' : 'Ouvrir aux étudiants'}</button>
              </div>)}
            {res?.satisfaction && (plan?.choix_recus > 0) && <p className="m-0 text-mention text-slate-600">Avec les choix reçus : {res.satisfaction[1]} au 1er choix, {res.satisfaction[2]} au 2e, {res.satisfaction[3]} au 3e
              {res.satisfaction.autre ? `, ${res.satisfaction.autre} hors de leurs choix` : ''}{res.satisfaction.sans_choix ? `, ${res.satisfaction.sans_choix} sans choix (A-Z)` : ''}.</p>}
            {res?.trop_grands > 0 && <Encadre etat="surveiller">Pas assez de plages : des groupes de {res.trop_grands} étudiants. Ajoutez un jour, des heures ou un jury.</Encadre>}
            {res && !(res.trop_grands > 0) && (assez
              ? <Encadre etat="reussi">{r.forme === 'groupes' ? `${(res.plages || []).filter(p => (p.etudiants || []).length).length} groupes` : `${res.places} ${vagues ? 'places' : 'plages'}`} pour {res.besoin} étudiant(s){res.fin ? ` · fin le ${frJour(res.fin.date)} à ${res.fin.a}` : ''}.</Encadre>
              : <Encadre etat="surveiller">{res.places} {vagues ? 'places' : 'plages'} pour {res.besoin} étudiant(s) : {res.non_places.length} sans plage. Ajoutez un jour, allongez les heures{vagues ? ', un local' : ' ou un jury'}.</Encadre>)}
            {res?.manque_local && <Encadre etat="surveiller">Indiquez les places de chaque local : une vague remplit le local.</Encadre>}
          </div>

          <div className="min-w-0 space-y-3">
            {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
            {message && <Encadre etat="reussi">{message}</Encadre>}
            <p className="m-0 text-mention text-slate-500 inline-flex items-center gap-1"><IconArrowsExchange size={14} />
              Un clic sur un étudiant puis sur un autre les échange ; un clic sur une plage vide la bloque ou la rouvre.</p>
            {choisi != null && <p className="m-0 text-second text-iip-blue">{noms.get(choisi)} choisi : cliquez l’étudiant avec qui l’échanger (ou le même pour annuler).</p>}
            {!jours.length && <p className="text-slate-500">Ajoutez un jour avec ses heures : les plages apparaissent ici.</p>}
            {jours.map(j => (
              <section key={j.date}>
                <p className="intertitre capitalize">{frJour(j.date)}</p>
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${j.cols.length}, minmax(0, 1fr))` }}>
                  {j.cols.map(([k, l]) => (
                    <div key={k} className="min-w-0">
                      <p className="m-0 mb-1 text-mention text-slate-500 truncate">{vagues ? 'Local' : 'Jury'} {k + 1}{r.jurys[k]?.local ? ` · ${r.jurys[k].local}` : ''}</p>
                      {l.map((x, n) => (x.t === 'pause'
                        ? <div key={`p${n}`} className="text-mention text-slate-500 border border-dashed border-slate-300 rounded px-1.5 py-0.5 mb-1">{x.de} {x.quoi === 'midi' ? 'midi' : 'pause'} → {x.a}</div>
                        : liste
                          ? <div key={x.cle} className={`border rounded px-1.5 py-1 mb-1 ${x.bloquee ? 'border-slate-200 bg-slate-100 text-slate-400' : 'border-slate-200'}`}>
                              <button type="button" className="text-second font-semibold" title={x.bloquee ? 'Rouvrir cette plage' : 'Bloquer cette plage'}
                                onClick={() => (x.etudiants.length && !x.bloquee ? null : cliquer(x, null))}>
                                {x.de} → {x.a} · {x.bloquee ? <IconLock size={12} className="inline" /> : groupes ? `${x.etudiants.length} étudiant(s)` : `${x.etudiants.length}/${x.places}`}</button>
                              <div className="text-mention text-slate-600 leading-snug">{x.etudiants.map(id => (
                                <button key={id} type="button" onClick={() => cliquer(x, id)}
                                  className={`mr-1 ${choisi === id ? 'bg-iip-blue text-white rounded px-0.5' : 'hover:underline'}`}>{noms.get(id)}</button>))}</div>
                            </div>
                          : <button key={x.cle} type="button" onClick={() => cliquer(x, x.etudiants[0] ?? null)}
                              className={`w-full text-left truncate rounded px-1.5 py-0.5 mb-1 text-second ${x.bloquee ? 'bg-slate-100 text-slate-400'
                                : choisi != null && choisi === x.etudiants[0] ? 'bg-iip-blue text-white' : x.etudiants.length ? 'bg-sky-50 text-sky-900 hover:bg-sky-100' : 'border border-slate-200 text-slate-400'}`}>
                              <span className="tabular-nums">{x.de}</span> {x.bloquee ? <IconLock size={12} className="inline" /> : (noms.get(x.etudiants[0]) || 'libre')}
                            </button>))}
                    </div>))}
                </div>
              </section>))}
          </div>
        </div>)}
    </Fenetre>);
}
