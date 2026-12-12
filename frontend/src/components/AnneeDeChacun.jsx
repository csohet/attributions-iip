/* (CS) L'ANNÉE DE CHACUN (Charles, 12 décembre 2026 : « voir l'horaire de chacun avec les fluctuations ; je suis très attaché au
   bien-être au travail ; les semaines de vacances »). Une carte par personne : un bâton par semaine (heures réelles, écarts encodés
   compris), les semaines de congé en vert, le trait des heures de référence ; puis des repères de bien-être : semaines de congé,
   la plus longue série de semaines travaillées sans congé, les semaines chargées, la semaine la plus lourde, l'année face au dû.
   Lu de GET /api/temps-travail/equipe-annee (anneeEquipe, lib/tempsTravail.js). Rien ne s'écrit ici. */
import { useEffect, useState } from 'react';
import { Encadre } from './ui.jsx';
import FicheBienEtre from './FicheBienEtre.jsx';

const hm = m => { m = Math.round(m || 0); return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };
const court = l => { const [, mo, j] = String(l).split('-'); return `${Number(j)}/${Number(mo)}`; };
const CHARGEE = 120;      // au-delà de 2 h de plus que la référence, la semaine est chargée
const SERIE_ATTENTION = 10, SERIE_ALERTE = 14;   // semaines d'affilée sans congé

function reperes(p) {
  const ref = Math.round(36 * 60 * (Number(p.fraction) || 1));
  const s = p.semaines;
  let serie = 0, plusLongue = 0, debutSerie = null, debutLongue = null;
  s.forEach(x => {
    if (x.statut === 'travail') { if (!serie) debutSerie = x.lundi; serie += 1; if (serie > plusLongue) { plusLongue = serie; debutLongue = debutSerie; } }
    else serie = 0;
  });
  const travail = s.filter(x => x.statut === 'travail');
  const chargees = travail.filter(x => (x.reel ?? x.prevu) > ref + CHARGEE);
  const lourde = travail.reduce((m, x) => ((x.reel ?? x.prevu) > (m?.reel ?? m?.prevu ?? -1) ? x : m), null);
  return { ref, conges: s.length - travail.length, plusLongue, debutLongue, chargees: chargees.length, lourde,
    etat: plusLongue > SERIE_ALERTE || chargees.length > 8 ? 'corriger' : plusLongue > SERIE_ATTENTION || chargees.length > 4 ? 'surveiller' : 'reussi' };
}

function Barres({ p, r }) {
  const W = 11, G = 3, H = 90;
  const max = Math.max(r.ref + 6 * 60, ...p.semaines.map(x => x.reel ?? x.prevu ?? 0));
  const y = v => H - (v / max) * H;
  return (
    <div className="overflow-x-auto">
      <svg width={p.semaines.length * (W + G)} height={H + 14} role="img" aria-label={`Heures de ${p.nom} par semaine`}>
        {p.semaines.map((x, k) => {
          const X = k * (W + G); const v = x.reel ?? x.prevu ?? 0;
          if (x.statut !== 'travail') return (
            <g key={x.lundi}><title>{`Semaine du ${court(x.lundi)} : congé`}</title>
              <rect x={X} y={0} width={W} height={H} style={{ fill: 'color-mix(in srgb, var(--c-reussi) 22%, white)' }} /></g>);
          const fill = v > r.ref + CHARGEE ? 'var(--c-attente)' : v < r.ref - 4 * 60 ? 'var(--c-disponible)' : 'color-mix(in srgb, var(--c-principal, #16406A) 55%, white)';
          return (
            <g key={x.lundi}><title>{`Semaine du ${court(x.lundi)} : ${hm(v)}${x.reel != null && x.reel !== x.prevu ? ` (prévu ${hm(x.prevu)})` : ''}`}</title>
              <rect x={X} y={y(v)} width={W} height={Math.max(1, H - y(v))} rx={1.5} style={{ fill }} />
              {k % 4 === 0 && <text x={X} y={H + 11} style={{ fontSize: 9, fill: 'rgb(var(--gris-500))' }}>{court(x.lundi)}</text>}
            </g>);
        })}
        <line x1={0} x2={p.semaines.length * (W + G)} y1={y(r.ref)} y2={y(r.ref)} style={{ stroke: 'rgb(var(--gris-500))', strokeDasharray: '3 3', strokeWidth: 1 }} />
      </svg>
    </div>
  );
}

export default function AnneeDeChacun({ api }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  useEffect(() => { api('/equipe-annee').then(setD).catch(e => setErreur(e.message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (erreur) return <Encadre etat="corriger" titre="L’année de chacun">{erreur}</Encadre>;
  if (!d) return <p className="text-sm text-slate-500">Chargement…</p>;
  const gens = d.personnes.filter(p => p.genere).map(p => ({ p, r: reperes(p) }))
    .sort((a, b) => b.r.plusLongue - a.r.plusLongue || a.p.nom.localeCompare(b.p.nom));
  return (
    <div className="space-y-4">
      <div className="carte overflow-hidden">
        {gens.map(({ p }) => (
          <FicheBienEtre key={p.id} nom={p.nom} fraction={p.fraction} recup={p.recup} sous={`${Math.round((Number(p.fraction) || 1) * 100)} %`}
            semaines={p.semaines.map(x => ({ lundi: x.lundi, statut: x.statut, apres: x.reel ?? x.prevu }))} />))}
      </div>
      {!gens.length && <p className="text-sm text-slate-500">Aucune année préparée pour cette période.</p>}
    </div>
  );
}
