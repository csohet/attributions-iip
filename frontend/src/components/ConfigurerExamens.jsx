// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * 3 LES EXAMENS → CONFIGURER (Charles, 17/12/2026, maquette validée « Examens — simuler des scénarios », écrans 3 et 4). Deux faces :
 *  · LES ÉPREUVES : une ligne par UE de l'IIP (et par examen de la HELB) — cours examinés, nature, étudiants, durée, aménagements
 *    raisonnables, titulaires, désiderata ; ce qui vient de Lucie est gris, une saisie se marque et s'enregistre aussitôt ;
 *  · COMPOSER L'HORAIRE : Lucie place les épreuves (`lib/composerExamens.js`), dit ce qu'elle n'a pas pu placer, et l'on adopte.
 * Serveur : `lib/configExamens.js` (`GET|PUT /:id/examens/config`, `POST|DELETE /:id/examens/composition`).
 */
import { useEffect, useMemo, useState } from 'react';
import { IconPlus, IconX, IconPlayerPlay } from '@tabler/icons-react';
import { epreuvesDe, composer, joursSession, CRENEAUX } from '../lib/composerExamens.js';
import { authHeaders } from '../lib/api.js';
import { demander } from '../lib/dialogue.jsx';
import { EnteteCarte, Encadre, Tableau, TableauEntete, Th, Td, Tr, TuileEtat, PastilleEtat } from './ui.jsx';

const J = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const dateC = iso => { const d = new Date(`${iso}T12:00:00Z`); return `${J[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const S = n => (n > 1 ? 's' : '');
const gris = { color: 'var(--cp-gris, #64748B)' };
const NATURE = [['ecrit', 'Écrit'], ['oral', 'Oral'], ['aucune', 'Pas d’épreuve']];

export default function ConfigurerExamens({ donnees: D, simulationId, onDonnees = null, face = 'epreuves' }) {
  const [config, setConfig] = useState(null);
  const [err, setErr] = useState(null);
  const [section, setSection] = useState(null);
  const url = `/api/simulateur-salles/${simulationId}/examens/config`;
  useEffect(() => {
    let vivant = true;
    fetch(url, { headers: authHeaders() }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); if (vivant) setConfig(j); })
      .catch(e => vivant && setErr(e.message));
    return () => { vivant = false; };
  }, [url]);
  const poser = async (cle, donnees) => {
    setErr(null);
    try {
      const r = await fetch(url, { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ cle, donnees }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); setConfig(j);
    } catch (e) { setErr(e.message); }
  };
  const E = useMemo(() => (config ? epreuvesDe(config) : null), [config]);
  if (err && !config) return <Encadre etat="corriger">{err}</Encadre>;
  if (!config) return <p className="text-second" style={gris}>Chargement de la configuration…</p>;
  if (!config.session.du) return <Encadre etat="neutre">Déposez d’abord l’horaire des examens de la période (3 Les examens → La session) : il donne les jours de la session et les locaux d’examen.</Encadre>;
  const valide = D?.examens?.statut === 'valide';
  const sections = [...new Set([...E.iip.map(e => e.section), ...E.helb.map(e => `HELB · ${e.section}`)])].filter(Boolean).sort((a, b) => a.startsWith('HELB') - b.startsWith('HELB') || a.localeCompare(b, 'fr'));
  const sec = section && sections.includes(section) ? section : sections[0];
  return (
    <div className="space-y-3">
      {err && <Encadre etat="corriger">{err}</Encadre>}
      {valide && <Encadre etat="surveiller">La session est validée : la configuration se lit, elle ne se modifie plus. Rouvrez-la d’abord (Valider).</Encadre>}
      {face === 'epreuves'
        ? <Epreuves E={E} config={config} sections={sections} sec={sec} setSection={setSection} poser={poser} lecture={valide} />
        : <Composer E={E} config={config} D={D} simulationId={simulationId} onDonnees={onDonnees} setConfig={setConfig} lecture={valide} />}
    </div>);
}

/* ─── Les épreuves ─── */
function Epreuves({ E, config, sections, sec, setSection, poser, lecture }) {
  const jours = joursSession(config.session.du, config.session.au);
  const iip = E.iip.filter(e => e.section === sec), helb = E.helb.filter(e => `HELB · ${e.section}` === sec);
  const tout = [...E.iip, ...E.helb];
  const blocs = [...new Set(iip.map(e => e.bloc || '—'))].sort((a, b) => String(a).localeCompare(String(b), 'fr', { numeric: true }));
  return (<>
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
      <TuileEtat etat="fort" valeur={tout.filter(e => e.nature !== 'aucune').length} libelle="épreuves configurées" />
      <TuileEtat etat="surveiller" valeur={E.iip.filter(e => e.aDecider).length} libelle="UE de l’IIP à décider" precision="ni dans le fichier, ni configurées" />
      <TuileEtat etat="disponible" valeur={E.iip.reduce((t, e) => t + (e.ar.tiers || 0) + (e.ar.ordi || 0) + (e.ar.apart || 0), 0)} libelle="aménagements aux épreuves" precision="tiers temps, ordinateur, local à part" />
      <TuileEtat etat="reussi" valeur={tout.reduce((t, e) => t + e.desiderata.length, 0)} libelle="désiderata posés" />
    </div>
    <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
      <div className="segments" role="group" aria-label="Section">
        {sections.map(s => <button key={s} type="button" aria-pressed={s === sec} onClick={() => setSection(s)}>{s}</button>)}
      </div>
      <span className="ml-auto text-second whitespace-nowrap" style={gris}>Session : {dateC(config.session.du)} → {dateC(config.session.au)} · {jours.length} jours ouvrables</span>
    </div>
    <div className="carte overflow-x-auto">
      <Tableau className="!border-0 !rounded-none" dense>
        <TableauEntete><Th>UE · cours examinés</Th><Th>Nature</Th><Th align="droite">Étudiants</Th><Th align="droite">Durée</Th><Th>Aménagements raisonnables</Th><Th>Titulaires</Th><Th>Désiderata</Th></TableauEntete>
        <tbody>
          {blocs.map(b => [
            <tr key={`b${b}`} className="tab-repere"><Td colSpan={7} className="font-semibold">Bloc {b}</Td></tr>,
            ...iip.filter(e => (e.bloc || '—') === b).map(e => <LigneIIP key={e.cle} e={e} jours={jours} poser={poser} lecture={lecture} />)])}
          {helb.map(e => <LigneHELB key={e.cle} e={e} jours={jours} poser={poser} lecture={lecture} />)}
        </tbody>
      </Tableau>
      <p className="text-mention m-0 px-4 py-2" style={gris}>En gris : ce que Lucie sait (inscrits moins dispensés, décisions d’aménagement, attributions) ; une valeur saisie se marque en gras et s’enregistre aussitôt. « Rendre à Lucie » efface la saisie de l’épreuve. Les désiderata se posent par la coordination de la section.</p>
    </div>
  </>);
}

const champNombre = (v, onPose, lecture, suffixe, l = 'w-16') => (
  <input type="number" min="0" className={`controle ${l} text-right`} disabled={lecture} defaultValue={v ?? ''} key={v ?? ''}
    onBlur={ev => { const x = ev.target.value; if (String(x) !== String(v ?? '')) onPose(x === '' ? null : Number(x)); }} aria-label={suffixe} />);

function LigneIIP({ e, jours, poser, lecture }) {
  const pose = (k, v) => poser(e.cle, { cours: e.cours, nature: e.nature === 'aucune' && k === 'cours' && v.length ? 'ecrit' : e.nature, eff: e.eff !== e.effLucie ? e.eff : undefined,
    duree: e.duree, oral_min: e.oral_min, ar: e.ar, titulaires: e.titulaires, desiderata: e.desiderata, [k]: v });
  const marque = x => (x ? { fontWeight: 700 } : gris);
  return (
    <Tr>
      <Td>
        <b>UE {e.ue}</b> · {e.nom}{e.aDecider && <PastilleEtat etat="surveiller" className="ml-1">à décider</PastilleEtat>}
        <span className="block mt-1">{e.coursTous.map(c => <label key={c.code} className="flex items-center gap-1.5 text-second" style={c.stage ? gris : undefined}>
          <input type="checkbox" disabled={lecture} checked={e.cours.includes(c.code)} onChange={() => pose('cours', e.cours.includes(c.code) ? e.cours.filter(x => x !== c.code) : [...e.cours, c.code])} />
          {c.code} {c.nom}{c.stage ? ' — stage' : ''}{c.dispenses ? <span style={gris}> · {c.dispenses} dispensé{S(c.dispenses)}</span> : null}</label>)}</span>
        {e.pose && !lecture && <button type="button" className="text-mention underline mt-1" onClick={() => poser(e.cle, null)}>Rendre à Lucie</button>}
      </Td>
      <Td><select className="controle" disabled={lecture || !e.cours.length} value={e.nature} onChange={ev => pose('nature', ev.target.value)} aria-label="Nature">
        {NATURE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        {e.nature === 'oral' && <span className="flex items-center gap-1 mt-1 text-mention">{champNombre(e.oral_min, v => pose('oral_min', v), lecture, 'minutes par étudiant', 'w-14')} min / étud.</span>}</Td>
      <Td align="droite">{champNombre(e.eff !== e.effLucie ? e.eff : null, v => pose('eff', v), lecture, 'Étudiants')}
        <span className="block text-mention" style={marque(false)}>Lucie : {e.effLucie}{e.dispenses ? ` (${e.inscrits} − ${e.dispenses})` : ''}</span></Td>
      <Td align="droite">{champNombre(e.duree, v => pose('duree', v), lecture, 'Durée en minutes')}<span className="block text-mention" style={gris}>minutes</span></Td>
      <Td>{[['tiers', 'tiers temps'], ['ordi', 'ordinateur'], ['apart', 'local à part']].map(([k, t]) => <span key={k} className="flex items-center gap-1 text-mention">
        {champNombre(e.ar[k] !== e.arLucie?.[k] ? e.ar[k] : null, v => pose('ar', { ...e.ar, [k]: v ?? e.arLucie?.[k] ?? 0 }), lecture, t, 'w-12')}
        <span style={e.ar[k] !== e.arLucie?.[k] ? { fontWeight: 700 } : undefined}>{t}</span><span style={gris}>· Lucie {e.arLucie?.[k] || 0}</span></span>)}</Td>
      <Td><Titulaires e={e} pose={v => pose('titulaires', v)} lecture={lecture} /></Td>
      <Td><Desiderata e={e} jours={jours} pose={v => pose('desiderata', v)} lecture={lecture} /></Td>
    </Tr>);
}

function LigneHELB({ e, jours, poser, lecture }) {
  const pose = (k, v) => poser(e.cle, { nature: e.nature, eff: e.eff !== e.effLucie ? e.eff : undefined, duree: e.duree, titulaires: e.titulaires, desiderata: e.desiderata, [k]: v });
  return (
    <Tr>
      <Td><b>{e.section} {e.bloc}</b> · {e.nom}{e.gr && !/^tous$/i.test(e.gr) ? ` · gr. ${e.gr}` : ''}<span className="block text-mention" style={gris}>HELB · {dateC(e.date)} {heure(e.h1)} dans le fichier</span>
        {e.pose && !lecture && <button type="button" className="text-mention underline" onClick={() => poser(e.cle, null)}>Rendre au fichier</button>}</Td>
      <Td><select className="controle" disabled={lecture} value={e.nature} onChange={ev => pose('nature', ev.target.value)} aria-label="Nature">{NATURE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Td>
      <Td align="droite">{champNombre(e.eff !== e.effLucie ? e.eff : null, v => pose('eff', v), lecture, 'Étudiants')}<span className="block text-mention" style={gris}>fichier : {e.effLucie ?? '—'}</span></Td>
      <Td align="droite">{champNombre(e.duree, v => pose('duree', v), lecture, 'Durée en minutes')}<span className="block text-mention" style={gris}>minutes</span></Td>
      <Td className="text-mention" style={gris}>{e.inclusif ? `local ${e.inclusif[0]}${e.inclusif[1] ? ` (${e.inclusif[1]})` : ''}` : '—'}</Td>
      <Td><Titulaires e={e} pose={v => pose('titulaires', v)} lecture={lecture} /></Td>
      <Td><Desiderata e={e} jours={jours} pose={v => pose('desiderata', v)} lecture={lecture} /></Td>
    </Tr>);
}

function Titulaires({ e, pose, lecture }) {
  return (<span className="flex flex-col gap-0.5 text-second">
    {e.titulaires.map(t => <span key={t} className="inline-flex items-center gap-1">{t}{!lecture && <button type="button" aria-label={`Retirer ${t}`} onClick={() => pose(e.titulaires.filter(x => x !== t))}><IconX size={12} /></button>}</span>)}
    {!e.titulaires.length && <span style={gris}>—</span>}
    {!lecture && <input className="controle w-40 text-mention" placeholder="+ NOM Prénom" aria-label="Ajouter un titulaire"
      onKeyDown={ev => { if (ev.key === 'Enter' && ev.target.value.trim()) { pose([...e.titulaires, ev.target.value.trim()]); ev.target.value = ''; } }} />}
  </span>);
}

function Desiderata({ e, jours, pose, lecture }) {
  const [d, setD] = useState({ date: '', moment: '', sens: 'impossible' });
  return (<span className="flex flex-col gap-1 text-mention">
    {e.desiderata.map((x, i) => <span key={i} className="inline-flex items-center gap-1">
      <PastilleEtat etat={x.sens === 'impossible' ? 'corriger' : 'reussi'}>{x.sens === 'impossible' ? 'impossible' : 'souhaité'}</PastilleEtat>
      {dateC(x.date)}{x.moment ? (x.moment === 'm' ? ' matin' : ' après-midi') : ''}
      {!lecture && <button type="button" aria-label="Retirer" onClick={() => pose(e.desiderata.filter((_, k) => k !== i))}><IconX size={12} /></button>}</span>)}
    {!lecture && <span className="inline-flex items-center gap-1 flex-nowrap">
      <select className="controle text-mention" value={d.sens} onChange={ev => setD({ ...d, sens: ev.target.value })} aria-label="Sens"><option value="impossible">Impossible</option><option value="souhaite">Souhaité</option></select>
      <select className="controle text-mention" value={d.date} onChange={ev => setD({ ...d, date: ev.target.value })} aria-label="Jour"><option value="">jour…</option>{jours.map(j => <option key={j} value={j}>{dateC(j)}</option>)}</select>
      <select className="controle text-mention" value={d.moment} onChange={ev => setD({ ...d, moment: ev.target.value })} aria-label="Moment"><option value="">journée</option><option value="m">matin</option><option value="a">après-midi</option></select>
      <button type="button" className="bouton controle" aria-label="Ajouter le désiderata" disabled={!d.date} onClick={() => { pose([...e.desiderata, d]); setD({ ...d, date: '' }); }}><IconPlus size={14} /></button>
    </span>}
  </span>);
}

/* ─── Composer l'horaire ─── */
function Composer({ E, config, D, simulationId, onDonnees, setConfig, lecture }) {
  const [regles, setRegles] = useState({ ecart: 1, helbBouge: false, creneaux: CRENEAUX });
  const [res, setRes] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState(null);
  const lancer = () => setRes(composer(config, D, regles));
  const adopter = async () => {
    if (!(await demander(`Adopter cet horaire ? ${res.lignes.length} épreuve${S(res.lignes.length)} de l’IIP remplacent leurs lignes du fichier${Object.keys(res.helb).length ? `, ${Object.keys(res.helb).length} de la HELB changent` : ''}. Le fichier reste ; on peut revenir à son horaire.`))) return;
    setEnvoi(true); setErr(null);
    try {
      const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/composition`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ lignes: res.lignes, ues: res.ues, helb: res.helb }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      const s = await fetch(`/api/simulateur-salles/${simulationId}`, { headers: authHeaders() }).then(x => (x.ok ? x.json() : null)).catch(() => null);
      if (s?.donnees) onDonnees?.(s.donnees);
      setConfig(c => ({ ...c, compose: j })); setRes(null);
    } catch (e) { setErr(e.message); } finally { setEnvoi(false); }
  };
  const retirer = async () => {
    if (!(await demander('Revenir à l’horaire du fichier ? L’horaire composé est retiré ; la configuration reste.'))) return;
    const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/composition`, { method: 'DELETE', headers: authHeaders() });
    if (r.ok) { setConfig(c => ({ ...c, compose: null })); const s = await fetch(`/api/simulateur-salles/${simulationId}`, { headers: authHeaders() }).then(x => (x.ok ? x.json() : null)).catch(() => null); if (s?.donnees) onDonnees?.(s.donnees); }
  };
  const grille = useMemo(() => {
    if (!res) return null;
    const m = new Map(); for (const p of res.poses) { const k = `${p.date}|${p.h1}`; (m.get(k) || m.set(k, []).get(k)).push(p); }
    return m;
  }, [res]);
  return (<>
    {config.compose && <Encadre etat="reussi"><span className="flex items-center gap-3 flex-wrap"><span className="flex-1">Un horaire composé est en service : {config.compose.lignes.length} épreuve{S(config.compose.lignes.length)} de l’IIP, adopté le {String(config.compose.le || '').slice(0, 10)}{config.compose.par ? ` par ${config.compose.par}` : ''}. Le simulateur, les locaux et les surveillants le lisent.</span>
      {!lecture && <button type="button" className="bouton controle" onClick={retirer}>Revenir à l’horaire du fichier</button>}</span></Encadre>}
    <div className="carte">
      <EnteteCarte titre="Composer l’horaire de la session" sous="Lucie place chaque épreuve configurée : jour, heure, local des besoins spécifiques. Les locaux des écrits se posent ensuite (La session), et le simulateur peut encore améliorer." />
      <div className="grid gap-5 md:grid-cols-2 px-4 py-3 text-sm">
        <div className="space-y-1">
          <div className="intertitre mt-0">Les règles</div>
          <div>Une année : jamais deux épreuves le même jour · un titulaire : jamais deux épreuves à la fois · « impossible » : jamais · « souhaité » : d’abord · places du campus jamais dépassées.</div>
          <label className="flex items-center gap-2">Jours libres entre deux épreuves d’une année (si possible) :
            <select className="controle" value={regles.ecart} onChange={ev => setRegles({ ...regles, ecart: Number(ev.target.value) })}>{[0, 1, 2].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={regles.helbBouge} onChange={ev => setRegles({ ...regles, helbBouge: ev.target.checked })} />Replacer aussi les examens de la HELB (sinon ils gardent leur jour)</label>
          <div style={gris}>Créneaux : {regles.creneaux.map(heure).join(' · ')}</div>
        </div>
        <div className="flex flex-col items-start gap-2">
          <button type="button" className="bouton-fort controle inline-flex items-center gap-1.5" onClick={lancer}><IconPlayerPlay size={16} aria-hidden="true" />{res ? 'Recomposer' : 'Composer l’horaire'}</button>
          {res && <div className="grid grid-cols-2 gap-2 w-full">
            <TuileEtat etat="reussi" taille="compacte" valeur={res.poses.length} libelle="épreuves placées" />
            <TuileEtat etat={res.nonPlaces.length ? 'corriger' : 'neutre'} taille="compacte" valeur={res.nonPlaces.length} libelle="impossibles à placer" />
            <TuileEtat etat="fort" taille="compacte" valeur={new Set(res.poses.map(p => p.date)).size} libelle="jours d’épreuves" />
            <TuileEtat etat="neutre" taille="compacte" valeur={res.poses.filter(p => p.inclusif).length} libelle="locaux à besoins spécifiques" />
          </div>}
          {res && !lecture && <button type="button" className="bouton-fort controle" disabled={envoi || !res.poses.length} onClick={adopter}>{envoi ? 'Adoption…' : 'Adopter cet horaire'}</button>}
        </div>
      </div>
    </div>
    {err && <Encadre etat="corriger">{err}</Encadre>}
    {res?.nonPlaces.length > 0 && <Encadre etat="corriger"><b>Impossibles à placer — à régler dans « Les épreuves »</b>
      <ul className="m-0 mt-1 pl-5">{res.nonPlaces.map((x, i) => <li key={i}>{x.e.ecole === 'IIP' ? `UE ${x.e.ue}` : x.e.section} · {x.e.nom}{x.passage ? ` (passage ${x.passage})` : ''} — {x.raison}</li>)}</ul></Encadre>}
    {res && <div className="carte overflow-x-auto">
      <EnteteCarte titre="La session proposée" sous="Une case par jour et par créneau ; « + » = le local des besoins spécifiques." />
      <Tableau className="!border-0 !rounded-none" dense>
        <TableauEntete><Th>Créneau</Th>{res.jours.map(j => <Th key={j}>{dateC(j)}</Th>)}</TableauEntete>
        <tbody>{regles.creneaux.map(h => <Tr key={h}><Td className="whitespace-nowrap font-semibold">{heure(h)}</Td>
          {res.jours.map(j => <Td key={j} className="align-top text-mention min-w-[8rem]">{(grille.get(`${j}|${h}`) || []).map((p, i) =>
            <span key={i} className="block mb-1 px-1 py-0.5" style={{ background: p.e.nature === 'oral' ? '#FFF4E5' : '#EEF3F8' }}>
              {p.e.section} {p.e.bloc} · {p.e.ecole === 'IIP' ? `UE ${p.e.ue}` : p.e.nom.slice(0, 24)}{p.e.nature === 'oral' ? ' (oral)' : ''}{p.passage ? ` ${p.passage}` : ''}{p.inclusif ? ' +' : ''}</span>)}</Td>)}
        </Tr>)}</tbody>
      </Tableau>
    </div>}
  </>);
}
