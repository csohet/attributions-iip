// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * 3 LES EXAMENS → SIMULER (Charles, 17/12/2026, maquette validée « Examens — simuler des scénarios ») : trois scénarios côte à côte —
 * moins de surveillants, moins de jours, équilibré — comparés à aujourd'hui ; un scénario s'ouvre (la session demi-journée par
 * demi-journée, avant et après ; ce qui change, ligne par ligne) et s'adopte, tout ou les lignes cochées. Le calcul :
 * `lib/simulationExamens.js` ; l'adoption : `POST /:id/examens/simulation/adopter` (l'IIP accepte ses déplacements d'emblée, ceux de la
 * HELB partent en proposition sur son lien ; les locaux se fixent sous la clé de l'écrit après son déplacement).
 */
import { useMemo, useState } from 'react';
import { IconArrowLeft, IconPlayerPlay } from '@tabler/icons-react';
import { simulerTout, NIVEAUX, PORTEES, demiJournee } from '../lib/simulationExamens.js';
import { proposerSessionJanvier, surveillanceSession } from '../lib/sessionJanvier.js';
import { proposerSurveillants } from '../lib/horaireSurMesure.js';
import { authHeaders } from '../lib/api.js';
import { demander } from '../lib/dialogue.jsx';
import SessionEnImages from './SessionEnImages.jsx';
import { EnteteCarte, Encadre, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat } from './ui.jsx';

const J = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const dateC = iso => { const d = new Date(`${iso}T12:00:00Z`); return `${J[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const fmt = n => (n == null ? '—' : Number(n).toLocaleString('fr-BE', { maximumFractionDigits: 1 }));
const hh = min => `${fmt(Math.round((min || 0) / 60))} h`;
const S = n => (n > 1 ? 's' : '');
const locauxTxt = L => (L || []).map(([a, n]) => `${a}${n ? ` (${n})` : ''}`).join(', ') || '—';
const GENRES = { jour: 'Le jour', heure: 'L’heure', local: 'Le local', groupes: 'Groupes réunis', sections: 'Sections réunies', redecoupe: 'Groupes redécoupés', partage: 'Auditoires partagés' };
const REGROUPEMENTS = new Set(['groupes', 'sections', 'redecoupe', 'partage']);

/** Les lignes du tableau comparé : [titre, clé, sens (−1 = moins vaut mieux), mise en forme]. */
const LIGNES = [
  ['Le temps'],
  ['Jours d’écrits', 'jours', -1, fmt],
  ['Demi-journées d’écrits ouvertes', 'demi', -1, fmt],
  ['Demi-journées par étudiant (moyenne)', 'etuDemi', -1, x => fmt(Math.round(x * 10) / 10)],
  ['Les surveillants'],
  ['Surveillants nécessaires (local × créneau)', 'surv', -1, fmt],
  ['Heures de surveillance', 'heures', -1, hh],
  ['Au plus fort d’un créneau', 'pic', -1, fmt],
  ['Surveillances encore à trouver, après proposition', 'aTrouver', -1, fmt],
  ['L’espace'],
  ['Locaux ouverts (local × créneau)', 'locaux', -1, fmt],
];

export default function SimulerSession({ donnees: D, simulationId, onDonnees = null }) {
  const [niveau, setNiveau] = useState(3);
  const [avecSurv, setAvecSurv] = useState(true);
  const leviers = new Set(NIVEAUX.find(x => x.n === niveau).leviers);
  const [portee, setPortee] = useState('tous');
  const [res, setRes] = useState(null);
  const [avance, setAvance] = useState(null);
  const [ouvert, setOuvert] = useState(null);   // la clé du scénario ouvert
  const [genre, setGenre] = useState('tous');
  const [coches, setCoches] = useState(new Set());
  const [err, setErr] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [fait, setFait] = useState(null);
  const ex = D?.examens;
  const valide = ex?.statut === 'valide';

  const lancer = async () => {
    setErr(null); setFait(null); setOuvert(null); setAvance(0);
    try {
      const R = await simulerTout(D, { niveau, portee, limite: niveau >= 4 ? 6000 : niveau >= 2 ? 10000 : 5000, auPas: x => setAvance(avecSurv ? x * 0.9 : x) });
      // LE DERNIER NIVEAU : les surveillants. Lucie propose qui surveille (disponibilités, charge) sur chaque horaire, et compte ce qui reste à trouver.
      if (avecSurv && simulationId) {
        const jours = [...new Set(D.examens.lignes.map(l => l.date).filter(Boolean))].sort();
        const dispo = await fetch(`/api/simulateur-salles/${simulationId}/examens/disponibilites?du=${jours[0]}&au=${jours[jours.length - 1]}`, { headers: authHeaders() }).then(r => (r.ok ? r.json() : null)).catch(() => null);
        if (dispo) {
          const aTrouver = Dx => { const P = proposerSessionJanvier(Dx); const S0 = surveillanceSession(Dx, P); return { besoin: S0.reduce((t, g) => t + g.manque, 0), reste: proposerSurveillants(S0, dispo, { D: Dx }).restent }; };
          const a0 = aTrouver(D);
          for (const r of R) { r.avant.aTrouver = a0.reste; r.avant.manque = a0.besoin; const x = aTrouver({ ...D, examens: { ...D.examens, lignes: r.lignes } }); r.apres.aTrouver = x.reste; r.apres.manque = x.besoin; await new Promise(z => setTimeout(z, 0)); }
        }
      }
      setAvance(1); setRes(R);
    } catch (e) { setErr(e.message); } finally { setAvance(null); }
  };
  const sc = res?.find(r => r.scenario.cle === ouvert);
  const ouvrir = r => { setOuvert(r.scenario.cle); setGenre('tous'); setCoches(new Set(r.changements.filter(c => !c.proposition).map(c => c.ri))); };

  const adopter = async lignes => {
    if (!lignes.length) return;
    const dep = lignes.filter(c => c.bouge), loc = lignes.filter(c => c.locauxApres.length && leviers.has('locaux'));
    const helb = dep.filter(c => c.ecole !== 'IIP').length;
    if (!(await demander(`Adopter ${lignes.length} changement${S(lignes.length)} ? ${dep.length} écrit${S(dep.length)} change${dep.length > 1 ? 'nt' : ''} de jour ou d’heure${helb ? ` (dont ${helb} de la HELB, proposé${S(helb)} à la HELB)` : ''}, ${loc.length} reçoi${loc.length > 1 ? 'vent' : 't'} ses locaux. Tout reste au journal.`))) return;
    setErr(null); setEnvoi(true);
    try {
      const corps = {
        deplacements: dep.map(c => ({ cle: c.cle, date: c.a.date, h1: c.a.h1, h2: c.a.h2, raison: `Simulation « ${sc.scenario.nom} »${c.proposition ? ` : ${GENRES[c.genre].toLowerCase()}` : ''}` })),
        // Un écrit de la HELB dont le déplacement n'est que proposé garde sa clé d'avant : ses locaux ne se fixent pas tant qu'elle n'a pas accepté.
        locaux: loc.filter(c => !c.bouge || c.ecole === 'IIP').map(c => ({ cle: c.bouge ? c.cleApres : c.cle, locaux: c.locauxApres.slice(0, 5) })),
      };
      const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/simulation/adopter`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setFait(j);
      // Relire la simulation : les écrits déplacés, les locaux fixés.
      const s = await fetch(`/api/simulateur-salles/${simulationId}`, { headers: authHeaders() }).then(x => (x.ok ? x.json() : null)).catch(() => null);
      if (s?.donnees) onDonnees?.(s.donnees);
      setRes(null); setOuvert(null);
    } catch (e) { setErr(e.message); } finally { setEnvoi(false); }
  };

  if (!ex) return <Encadre etat="neutre">L’horaire des examens n’est pas encore déposé pour cette période.</Encadre>;
  if (sc) return <Scenario sc={sc} D={D} genre={genre} setGenre={setGenre} coches={coches} setCoches={setCoches} retour={() => setOuvert(null)}
    adopter={adopter} envoi={envoi} err={err} peut={!valide && !!simulationId} simulationId={simulationId} />;

  const meilleur = k => { const v = res?.map(r => r.apres[k]); return v?.length ? Math.min(...v, res[0].avant[k]) : null; };
  return (
    <div className="space-y-3">
      <div className="carte">
        <EnteteCarte titre="Simuler la session" sous="Lucie cherche d’autres façons de tenir la même session, compare, et vous adoptez celle qui convient — tout ou ligne par ligne. Rien ne s’écrit avant l’adoption." />
        <div className="grid gap-5 md:grid-cols-3 px-4 py-3 text-sm">
          <div>
            <div className="intertitre mt-0">Jusqu’où Lucie peut aller</div>
            <div className="segments" role="group" aria-label="Niveau">
              {NIVEAUX.map(x => <button key={x.n} type="button" aria-pressed={niveau === x.n} disabled={avance != null} onClick={() => setNiveau(x.n)} title={`${x.nom} — ${x.sous}`}>{x.n} · {x.court}</button>)}
            </div>
            <p className="m-0 mt-1.5 text-second"><b>{NIVEAUX.find(x => x.n === niveau).nom}</b> — {NIVEAUX.find(x => x.n === niveau).sous}</p>
            <label className="flex items-center gap-2 mt-2 cursor-pointer"><input type="checkbox" checked={avecSurv} disabled={avance != null} onChange={e => setAvecSurv(e.target.checked)} />
              Et les surveillants : Lucie propose qui surveille (disponibilités, charge) et compte ce qui reste à trouver</label>
          </div>
          <div>
            <div className="intertitre mt-0">Ce qui ne bouge jamais</div>
            <p className="m-0 leading-relaxed">Une même année n’a jamais deux écrits différents le même jour ; un titulaire n’est jamais à deux écrits à la fois ; un écrit reste dans les jours de la session ; le local des étudiants à besoins spécifiques (ordinateurs, tiers temps) suit son écrit et ne sert jamais deux écrits à la fois.</p>
            <p className="m-0 mt-1 text-second text-slate-500">Un écrit aux locaux fixés à la main, ou dont le déplacement a été décidé, ne bouge pas. Un déplacement d’un examen de la HELB part en proposition sur son lien.</p>
          </div>
          <div>
            <div className="intertitre mt-0">Pour qui</div>
            {/* La ligne de progression a la largeur des boutons « Pour qui » (Charles, 17/12/2026). */}
            <div className="inline-flex flex-col gap-1.5 align-top">
              <div className="segments" role="group" aria-label="Pour qui">
                {PORTEES.map(([k, t]) => <button key={k} type="button" aria-pressed={portee === k} disabled={avance != null} onClick={() => setPortee(k)}>{t}</button>)}
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgb(var(--gris-200, 226 232 240))', visibility: avance != null ? 'visible' : 'hidden' }}
                role="progressbar" aria-label="Avancement du calcul" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((avance || 0) * 100)}>
                <div className="h-full rounded-full" style={{ width: `${Math.round((avance || 0) * 100)}%`, background: 'var(--c-principal, #16406A)', transition: 'width .3s ease' }} />
              </div>
            </div>
            {/* Pendant le calcul, le bouton s'efface : seule reste la ligne de progression (Charles, 17/12/2026). */}
            {avance == null && <button type="button" className="bouton-fort controle mt-3 inline-flex items-center gap-1.5" onClick={lancer}>
              <IconPlayerPlay size={16} aria-hidden="true" />{res ? 'Relancer la simulation' : 'Lancer la simulation'}</button>}
          </div>
        </div>
      </div>
      {err && <Encadre etat="corriger">{err}</Encadre>}
      {fait && <Encadre etat="reussi">Adopté : {fait.acceptes} déplacement{S(fait.acceptes)} accepté{S(fait.acceptes)}{fait.proposes ? `, ${fait.proposes} proposé${S(fait.proposes)} à la HELB` : ''}, {fait.locaux} écrit{S(fait.locaux)} aux locaux fixés.{fait.ignores?.length ? ` ${fait.ignores.length} déjà décidé${S(fait.ignores.length)} par ailleurs : laissé${S(fait.ignores.length)} tel${fait.ignores.length > 1 ? 's' : ''} quel${fait.ignores.length > 1 ? 's' : ''}.` : ''}</Encadre>}
      {valide && <Encadre etat="surveiller">La session est validée : on peut simuler, pas adopter. Rouvrez-la d’abord (3 Les examens → Valider).</Encadre>}
      {res && (
        <div className="carte overflow-x-auto">
          <Tableau className="!border-0 !rounded-none" dense>
            <TableauEntete>
              <Th>Toute la session</Th><Th align="droite">Aujourd’hui</Th>
              {res.map(r => <Th key={r.scenario.cle} align="droite"><span style={{ color: r.scenario.teinte }}>Scénario {r.scenario.cle} · niveau {r.niveau}</span><span className="block normal-case">{r.scenario.nom}</span></Th>)}
            </TableauEntete>
            <tbody>
              {LIGNES.filter(([, k]) => !k || res[0].avant[k] != null).map(([t, k, , f], i) => !k
                ? <tr key={i} className="tab-repere"><Td colSpan={2 + res.length} className="font-semibold">{t}</Td></tr>
                : <Tr key={k}><Td>{t}</Td><Td align="droite" className="tabular-nums">{f(res[0].avant[k])}</Td>
                  {res.map(r => { const v = r.apres[k], e = v - r.avant[k], best = Math.abs(v - meilleur(k)) < 1e-9 && e < 0;
                    return <Td key={r.scenario.cle} align="droite" className="tabular-nums" style={best ? { color: 'var(--c-reussi)', fontWeight: 700 } : undefined}>
                      {f(v)}{Math.abs(e) > 0.05 ? <span className="text-mention text-slate-500 font-normal"> · {e > 0 ? '+' : '−'}{k === 'heures' ? hh(Math.abs(e)) : fmt(Math.abs(Math.round(e * 10) / 10))}</span> : null}</Td>; })}
                </Tr>)}
              <tr className="tab-repere"><Td colSpan={2 + res.length} className="font-semibold">Ce qui change</Td></tr>
              {Object.entries(GENRES).map(([g, t]) => <Tr key={g}><Td>{REGROUPEMENTS.has(g) ? `${t} (à confirmer)` : `Écrits changés : ${t.toLowerCase()}`}</Td><Td align="droite">—</Td>
                {res.map(r => <Td key={r.scenario.cle} align="droite" className="tabular-nums">{fmt(r.changements.filter(c => c.genre === g).length)}</Td>)}</Tr>)}
              <Tr><Td /><Td />{res.map(r => <Td key={r.scenario.cle} align="droite">
                <button type="button" className="bouton-sortir controle" disabled={!r.changements.length} onClick={() => ouvrir(r)}>{r.changements.length ? 'Ouvrir le scénario' : 'Rien à changer'}</button></Td>)}</Tr>
            </tbody>
          </Tableau>
          <p className="text-mention text-slate-500 m-0 px-4 py-2">En vert : le meilleur chiffre de la ligne. « Aujourd’hui » = la session avec les locaux que Lucie propose aujourd’hui. Les surveillants suivent la règle des locaux (2 d’office, un de plus par 40 au-delà de 50).</p>
        </div>)}
    </div>);
}

function Scenario({ sc, D, genre, setGenre, coches, setCoches, retour, adopter, envoi, err, peut, simulationId }) {
  const C = sc.changements;
  const [face, setFace] = useState('liste');
  const vus = genre === 'tous' ? C : C.filter(c => c.genre === genre);
  // La session demi-journée par demi-journée : avant (les lignes d'origine) et après (les lignes du scénario).
  const grille = useMemo(() => {
    const avant = new Map(), apres = new Map(), cle = (d, h) => `${d}|${demiJournee(h)}`;
    const ecrits = D.examens.lignes.filter(l => l.nature === 'ecrit' && l.date);
    const bouge = new Map(C.filter(c => c.bouge).map(c => [c.ri, c.a]));
    for (const l of ecrits) {
      avant.set(cle(l.date, l.h1), (avant.get(cle(l.date, l.h1)) || 0) + (Number(l.eff) || 0));
      const a = bouge.get(l.ri) || l; apres.set(cle(a.date, a.h1), (apres.get(cle(a.date, a.h1)) || 0) + (Number(l.eff) || 0));
    }
    const jours = [...new Set([...avant.keys(), ...apres.keys()].map(k => k.split('|')[0]))].sort();
    const max = Math.max(1, ...apres.values());
    return { jours, avant, apres, max };
  }, [D, C]);
  const choisis = C.filter(c => coches.has(c.ri));
  const bascule = ri => setCoches(s => { const n = new Set(s); n.has(ri) ? n.delete(ri) : n.add(ri); return n; });
  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2 flex-wrap">
        <div className="flex-1 min-w-[16rem]">
          <button type="button" className="text-second font-semibold inline-flex items-center gap-1" onClick={retour}><IconArrowLeft size={14} aria-hidden="true" />Les trois scénarios</button>
          <div className="titre-carte mt-1" style={{ color: sc.scenario.teinte }}>Scénario {sc.scenario.cle} — {sc.scenario.nom}</div>
          <div className="text-second text-slate-500">{sc.avant.jours} → {sc.apres.jours} jours · {sc.avant.surv} → {sc.apres.surv} surveillants · {C.length} écrit{S(C.length)} change{C.length > 1 ? 'nt' : ''}</div>
        </div>
        {peut && <>
          <button type="button" className="bouton-fort controle" disabled={envoi || !choisis.length} onClick={() => adopter(choisis)}>{envoi ? 'Adoption…' : `Adopter les lignes cochées (${choisis.length})`}</button></>}
      </div>
      {err && <Encadre etat="corriger">{err}</Encadre>}
      <div className="segments" role="group" aria-label="Regarder le scénario">
        {[['liste', 'Ce qui change'], ['images', 'La session en images']].map(([k, t]) => <button key={k} type="button" aria-pressed={face === k} onClick={() => setFace(k)}>{t}</button>)}
      </div>
      {face === 'images' && <SessionEnImages D={D} sc={sc} simulationId={simulationId} />}
      {face === 'liste' && <>
      <div className="carte overflow-x-auto">
        <EnteteCarte titre="La session, demi-journée par demi-journée" sous="Plein : un créneau occupé dans le scénario (plus foncé = plus d’étudiants). Pointillé : un créneau qui se libère." />
        <div className="px-4 py-3">
          <div className="grid gap-1 text-mention items-center" style={{ gridTemplateColumns: `5.5rem repeat(${grille.jours.length}, minmax(2.6rem, 1fr))` }}>
            <span />{grille.jours.map(d => <span key={d} className="text-center text-slate-500 whitespace-nowrap">{dateC(d)}</span>)}
            {[['m', 'Matin'], ['a', 'Après-midi']].map(([m, t]) => [
              <span key={t} className="text-slate-500">{t}</span>,
              ...grille.jours.map(d => { const k = `${d}|${m}`, n = grille.apres.get(k) || 0, av = grille.avant.get(k) || 0;
                return <span key={k} title={`${dateC(d)} ${t.toLowerCase()} : ${n} étudiant${S(n)}${av !== n ? ` (avant : ${av})` : ''}`} className="h-7 block"
                  style={n ? { background: 'var(--c-principal, #16406A)', opacity: 0.3 + 0.7 * (n / grille.max) } : av ? { border: '1px dashed #9AA6B5' } : { background: '#F4F6F9' }} />; })])}
          </div>
        </div>
      </div>
      <div className="carte overflow-x-auto">
        <div className="flex items-center gap-2 flex-nowrap px-4 py-2 border-b" style={{ borderColor: 'rgb(var(--gris-200))' }}>
          <b className="titre-carte mr-2">Ce qui change</b>
          <div className="segments" role="group" aria-label="Filtrer">
            {[['tous', 'Tout'], ...Object.entries(GENRES)].map(([g, t]) => { const n = g === 'tous' ? C.length : C.filter(c => c.genre === g).length;
              return n || g === 'tous' ? <button key={g} type="button" aria-pressed={genre === g} onClick={() => setGenre(g)}>{t} · {n}</button> : null; })}
          </div>
          <span className="ml-auto text-second text-slate-500 whitespace-nowrap">{C.filter(c => c.bouge && c.ecole !== 'IIP').length} de la HELB : proposés à la HELB</span>
        </div>
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th /><Th>Écrit</Th><Th>Avant</Th><Th>Après</Th><Th>École</Th></TableauEntete>
          <tbody>
            {vus.map(c => <Tr key={c.ri}>
              <Td><input type="checkbox" aria-label="Adopter cette ligne" checked={coches.has(c.ri)} onChange={() => bascule(c.ri)} /></Td>
              <Td><b>{c.section}{c.annee ? ` ${c.annee}` : ''}</b> — {c.intitule}{c.gr && !/^tous$/i.test(c.gr) ? ` · gr. ${c.gr}` : ''}{c.eff ? <span className="text-slate-500"> · {c.eff} étud.</span> : null}
                {c.proposition ? <span className="text-mention" style={{ color: 'var(--c-attente)' }}> · {GENRES[c.genre].toLowerCase()} — à confirmer</span> : null}
                {c.inclusif ? <span className="block text-mention text-slate-500">besoins spécifiques : {c.inclusif}{c.bouge ? ', qui suit l’écrit' : ''}</span> : null}</Td>
              <Td className="text-second text-slate-500 whitespace-nowrap">{dateC(c.de.date)} · {heure(c.de.h1)}<span className="block">{locauxTxt(c.locauxAvant)}</span></Td>
              <Td className="text-second whitespace-nowrap font-semibold">{dateC(c.a.date)} · {heure(c.a.h1)}<span className="block font-normal">{locauxTxt(c.locauxApres)}</span></Td>
              <Td>{c.ecole === 'IIP' ? 'IIP' : <PastilleEtat etat="surveiller">{c.ecole}</PastilleEtat>}</Td>
            </Tr>)}
          </tbody>
        </Tableau>
        <p className="text-mention text-slate-500 m-0 px-4 py-2 border-t" style={{ borderColor: 'rgb(var(--gris-200))' }}>Adopter écrit chaque ligne cochée dans la session : le déplacement (accepté pour l’IIP, proposé à la HELB), puis les locaux. Rien ne s’écrit tant qu’on n’a pas adopté.</p>
      </div>
      </>}
    </div>);
}
