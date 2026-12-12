/* (CS) LES HEURES DE L'ANNÉE, SEMAINE PAR SEMAINE, AVANT ET APRÈS UN CHANGEMENT (relais, semaine retouchée) : un bâton par semaine,
   gris pour ce qui ne bouge pas, en couleur pour ce que le changement modifie (le trait marque l'ancienne hauteur). Les semaines de
   congé restent vides. Données : `semaines_annee` de la simulation (lib/monTemps.js, retoucherSemaine). */
const hm = m => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
const court = l => { const [, mo, j] = String(l).split('-'); return `${Number(j)}/${Number(mo)}`; };

export default function BarresAnnee({ semaines = [], hauteur = 70 }) {
  if (!semaines.length) return null;
  const max = Math.max(60, ...semaines.map(s => Math.max(s.avant || 0, s.apres || 0)));
  const W = 8, G = 2, H = hauteur;
  const larg = semaines.length * (W + G);
  const y = v => H - (v / max) * H;
  return (
    <div className="overflow-x-auto">
      <svg width={larg} height={H + 14} role="img" aria-label="Heures par semaine sur l'année, avant et après">
        {semaines.map((s, k) => {
          const x = k * (W + G);
          const change = (s.apres || 0) !== (s.avant || 0);
          if (s.statut !== 'travail' && !s.apres) return <rect key={s.lundi} x={x} y={H - 1} width={W} height={1} style={{ fill: 'rgb(var(--gris-200))' }} />;
          return (
            <g key={s.lundi}>
              <title>{`Semaine du ${court(s.lundi)} : ${hm(s.avant || 0)}${change ? ` → ${hm(s.apres || 0)}` : ''}`}</title>
              <rect x={x} y={y(s.apres || 0)} width={W} height={Math.max(0, H - y(s.apres || 0))}
                style={{ fill: change ? ((s.apres || 0) > (s.avant || 0) ? 'var(--c-attente)' : 'var(--c-disponible)') : 'rgb(var(--gris-300))' }} />
              {change && <line x1={x - 1} x2={x + W + 1} y1={y(s.avant || 0)} y2={y(s.avant || 0)} style={{ stroke: 'var(--c-principal, #16406A)', strokeWidth: 1.2 }} />}
              {k % 4 === 0 && <text x={x} y={H + 11} style={{ fontSize: 8, fill: 'rgb(var(--gris-500))' }}>{court(s.lundi)}</text>}
            </g>);
        })}
      </svg>
      <div className="text-mention text-slate-500 mt-0.5">Gris : inchangé · orange : plus d'heures · bleu : moins d'heures · trait : l'horaire d'avant.</div>
    </div>
  );
}
