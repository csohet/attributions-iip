// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA CHARGE D'EXAMEN DE CHACUN (Locaux du campus → 5. Examens). Charles, 17/12/2026 : « être très clair sur la charge prestée en
 * surveillance par chacun ; un prof qui interroge doit aussi corriger ; s'il surveille toute la semaine, quand corrige-t-il ? ».
 * Tranché : une demi-journée (4 h) de correction par écrit dont il est titulaire ; interroger et corriger diminuent le dû ; au plus N
 * demi-journées de surveillance par semaine pour qui a des copies. Le calcul : `heuresSurveillants` (lib/sessionJanvierPdf.js), le même
 * que la pièce d'Éditions.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { proposerSessionJanvier, surveillanceSession } from '../lib/sessionJanvier.js';
import { heuresSurveillants, semainesDe, PLAFOND_SEMAINE } from '../lib/sessionJanvierPdf.js';
import { dateC, heure } from '../lib/horaireSurMesure.js';
import { authHeaders } from '../lib/api.js';
import { TuileEtat, EnteteCarte, Encadre, Tableau, TableauEntete, Th, Td, Tr, TrTotal } from './ui.jsx';

const hm = min => { if (!min) return '—'; const m = Math.round(min); return `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };

export default function ChargeExamens({ donnees: D, simulationId }) {
  const [charges, setCharges] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [filtre, setFiltre] = useState('');
  const [quoi, setQuoi] = useState('tous');
  const [ouvert, setOuvert] = useState(null);
  const plafond = Number(typeof localStorage !== 'undefined' && localStorage.getItem('lucie.examens.plafond')) || PLAFOND_SEMAINE;
  useEffect(() => {
    if (!simulationId) return;
    fetch(`/api/simulateur-salles/${simulationId}/examens/charges`, { headers: authHeaders() }).then(r => r.json())
      .then(j => setCharges(j.enseignants || [])).catch(e => setErreur(e.message));
  }, [simulationId]);
  const ex = D?.examens;
  const P0 = useMemo(() => (ex ? proposerSessionJanvier(D) : null), [D, ex]);
  const S = useMemo(() => (P0 ? surveillanceSession(D, P0) : []), [D, P0]);
  const R = useMemo(() => {
    if (!P0) return null;
    const r = heuresSurveillants(S, charges || [], D);
    for (const p of r.P) { p.sem = semainesDe(p); p.trop = p.ecrits.length > 0 && [...p.sem.values()].some(n => n > plafond); }
    return r;
  }, [S, charges, D, P0, plafond]);
  if (!ex || !R) return <Encadre etat="neutre">Aucun horaire des examens n’a été déposé sur cette période.</Encadre>;

  const lignes = R.P.filter(p => (!filtre || p.nom.toLowerCase().includes(filtre.toLowerCase()))
    && (quoi === 'tous' || (quoi === 'au-dela' && p.ecart > 15) || (quoi === 'en-deca' && p.ecart < -15) || (quoi === 'inconnue' && p.etp == null) || (quoi === 'trop' && p.trop)));
  const ecartTxt = p => (p.ecart == null ? <span className="text-slate-500">charge inconnue</span> : Math.abs(p.ecart) < 15 ? 'juste'
    : p.ecart > 0 ? <b style={{ color: 'var(--c-refuse)' }}>+{hm(p.ecart)}</b> : <span style={{ color: 'var(--c-disponible)' }}>−{hm(-p.ecart)}</span>);
  const detail = p => [
    ...p.L.map(({ x, p: q }) => ({ d: x.date, h: x.h1, h2: x.h2, quoi: `${x.local} · ${x.epreuves.map(e => e.l.intitule).join(' / ')}`, role: q.titulaire ? 'surveille (titulaire)' : 'surveille' })),
    ...p.oraux.map(o => ({ d: o.date, h: o.h1, h2: o.h2, quoi: `${o.section || ''} — ${o.intitule || ''}`, role: 'interroge' })),
    ...p.ecrits.map(e => ({ d: e.date, h: e.h1 + 0.5, h2: null, quoi: `${e.section || ''} — ${e.intitule || ''} · copies : 4 h`, role: 'corrige' })),
  ].sort((a, b) => a.d.localeCompare(b.d) || a.h - b.h);

  return (
    <div className="campus space-y-4">
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <TuileEtat etat="neutre" valeur={R.P.length} libelle="personnes" precision="surveillent, interrogent ou corrigent" />
        <TuileEtat etat="disponible" valeur={hm(R.total)} libelle="de surveillance" />
        <TuileEtat etat="disponible" valeur={hm(R.oral + R.corr)} libelle="d’oraux et de correction" precision={`oraux ${hm(R.oral)} · correction ${hm(R.corr)}`} />
        <TuileEtat etat={R.P.some(p => p.ecart > 15) ? 'attente' : 'reussi'} valeur={R.P.filter(p => p.ecart > 15).length} libelle="au-delà de leur dû" />
        <TuileEtat etat={R.P.some(p => p.trop) ? 'refuse' : 'reussi'} valeur={R.P.filter(p => p.trop).length} libelle="semaine trop chargée pour corriger" precision={`plus de ${plafond} demi-journées de surveillance`} />
      </div>
      <Encadre etat="neutre">Total = surveillance + oraux (le temps d’interroger) + correction (une demi-journée, 4 h, par écrit dont il est titulaire). Dû = 4 h par dixième de charge (ETP × 40 h). Un professeur qui a des copies ne surveille pas plus de {plafond} demi-journées dans une semaine (réglage dans « L’horaire sur mesure »). Cliquez une ligne pour son détail ; la même chose s’imprime dans Éditions (tableau et une fiche par personne).</Encadre>
      <section className="carte">
        <EnteteCarte titre="La charge d’examen de chacun">
          <div className="flex items-center gap-2 flex-nowrap">
            <input className="controle w-56" value={filtre} onChange={e => setFiltre(e.target.value)} placeholder="Chercher un nom" aria-label="Chercher un nom" />
            <select className="controle" value={quoi} onChange={e => setQuoi(e.target.value)} aria-label="Filtrer">
              <option value="tous">Tout le monde</option><option value="au-dela">Au-delà du dû</option><option value="en-deca">En deçà du dû</option>
              <option value="trop">Semaine trop chargée</option><option value="inconnue">Charge inconnue</option>
            </select>
          </div>
        </EnteteCarte>
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th>Personne</Th><Th align="droite">Surveillance</Th><Th align="droite">Demi-j.</Th><Th align="droite">Oraux</Th><Th align="droite">Écrits</Th><Th align="droite">Correction</Th><Th align="droite">Total</Th><Th align="droite">ETP</Th><Th align="droite">Dû</Th><Th align="droite">Écart</Th></TableauEntete>
          <tbody>
            <TrTotal><Td>Ensemble · {lignes.length} personnes</Td><Td align="droite">{hm(lignes.reduce((t, p) => t + p.minutes, 0))}</Td><Td align="droite">{lignes.reduce((t, p) => t + p.demi, 0)}</Td>
              <Td align="droite">{hm(lignes.reduce((t, p) => t + p.oral, 0))}</Td><Td align="droite">{lignes.reduce((t, p) => t + p.ecrits.length, 0)}</Td><Td align="droite">{hm(lignes.reduce((t, p) => t + p.correction, 0))}</Td>
              <Td align="droite">{hm(lignes.reduce((t, p) => t + p.totalMin, 0))}</Td><Td /><Td /><Td /></TrTotal>
            {lignes.map(p => (
              <Fragment key={p.nom}>
                <Tr onClick={() => setOuvert(o => (o === p.nom ? null : p.nom))} style={{ cursor: 'pointer' }}>
                  <Td><span className="font-semibold">{p.nom}</span>
                    {p.trop && <div className="text-second" style={{ color: 'var(--c-refuse)' }}>plus de {plafond} demi-journées de surveillance une semaine où il corrige</div>}
                    {p.conflits.length > 0 && <div className="text-second" style={{ color: 'var(--c-refuse)' }}>deux locaux à la même heure</div>}</Td>
                  <Td align="droite" className="tabular-nums">{hm(p.minutes)}</Td><Td align="droite" className="tabular-nums">{p.demi || '—'}</Td>
                  <Td align="droite" className="tabular-nums">{hm(p.oral)}</Td><Td align="droite" className="tabular-nums">{p.ecrits.length || '—'}</Td><Td align="droite" className="tabular-nums">{hm(p.correction)}</Td>
                  <Td align="droite" className="tabular-nums font-semibold">{hm(p.totalMin)}</Td>
                  <Td align="droite" className="tabular-nums">{p.etp == null ? '—' : String(p.etp.toFixed(2)).replace('.', ',')}</Td>
                  <Td align="droite" className="tabular-nums">{p.du == null ? '—' : hm(p.du)}</Td><Td align="droite" className="tabular-nums">{ecartTxt(p)}</Td>
                </Tr>
                {ouvert === p.nom && <Tr><Td colSpan={10}>
                  <div className="space-y-1 text-sm">
                    {detail(p).map((x, i) => <div key={i} className="flex gap-3"><span className="w-24 shrink-0">{dateC(x.d)}</span><span className="w-28 shrink-0 tabular-nums">{heure(Math.floor(x.h))}{x.h2 != null ? `–${heure(x.h2)}` : ''}</span><span className="w-36 shrink-0 font-semibold">{x.role}</span><span className="truncate">{x.quoi}</span></div>)}
                    {p.sem.size > 0 && <div className="text-second text-slate-500">Demi-journées de surveillance par semaine : {[...p.sem].sort().map(([k, n]) => `semaine du ${dateC(k)} : ${n}`).join(' · ')}</div>}
                  </div></Td></Tr>}
              </Fragment>))}
          </tbody>
        </Tableau>
      </section>
    </div>
  );
}
