/* (CS) UN CHANGEMENT SE LIT EN IMAGE (Charles, 12 décembre 2026 : « la note en orange n'est pas claire sur le changement ; il faut une
   interprétation graphique pour chaque changement »). Une semaine, jour par jour, sur l'axe des heures (6 h → 22 h) : l'horaire
   d'avant en contour gris, l'horaire d'après en plein — orange s'il s'allonge, bleu s'il raccourcit, discret s'il ne change pas ;
   la pause est un creux ; à droite, la durée avant → après. */
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const min = h => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const duree = j => (j && !j.recup && min(j.debut) != null && min(j.fin) != null
  ? min(j.fin) - min(j.debut) - (j.pause_debut && j.pause_fin ? min(j.pause_fin) - min(j.pause_debut) : 0) : 0);
const hm = m => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
const court = l => { const [, mo, j] = String(l).split('-'); return `${Number(j)}/${Number(mo)}`; };
const A = 6 * 60, B = 22 * 60;

function Bande({ j, plein, couleur, w, y, h }) {
  if (!j || j.recup || min(j.debut) == null) return null;
  const x = m => ((Math.max(A, Math.min(B, m)) - A) / (B - A)) * w;
  const parts = j.pause_debut && j.pause_fin
    ? [[min(j.debut), min(j.pause_debut)], [min(j.pause_fin), min(j.fin)]] : [[min(j.debut), min(j.fin)]];
  return parts.map(([a, b], k) => (
    <rect key={k} x={x(a)} y={y} width={Math.max(1, x(b) - x(a))} height={h} rx={2}
      style={plein ? { fill: couleur } : { fill: 'none', stroke: 'rgb(var(--gris-400))', strokeWidth: 1.2, strokeDasharray: '3 2' }} />));
}

export default function SemaineAvantApres({ lundi, avant = [], apres = [], titre = null }) {
  const W = 420, RH = 18, L = 34, R = 96;
  const lignes = JOURS.map((n, i) => ({ n, a: avant[i] || null, p: apres[i] || null }))
    .filter(x => x.a || x.p);
  if (!lignes.length) return null;
  return (
    <div className="mt-1">
      {titre !== false && <div className="text-mention text-slate-500 mb-0.5">{titre || `Semaine du ${court(lundi)}`}</div>}
      <svg width={L + W + R} height={lignes.length * RH + 14} role="img" aria-label={`Semaine du ${court(lundi)}, avant et après`}>
        {[8, 10, 12, 14, 16, 18, 20].map(h => (
          <g key={h}>
            <line x1={L + ((h * 60 - A) / (B - A)) * W} x2={L + ((h * 60 - A) / (B - A)) * W} y1={0} y2={lignes.length * RH} style={{ stroke: 'rgb(var(--gris-200))' }} />
            <text x={L + ((h * 60 - A) / (B - A)) * W} y={lignes.length * RH + 11} textAnchor="middle" style={{ fontSize: 9, fill: 'rgb(var(--gris-500))' }}>{h} h</text>
          </g>))}
        {lignes.map((x, k) => {
          const da = duree(x.a), dp = duree(x.p);
          const change = JSON.stringify(x.a || null) !== JSON.stringify(x.p || null);
          const couleur = !change ? 'color-mix(in srgb, var(--c-principal, #16406A) 30%, white)' : dp > da ? 'var(--c-attente)' : dp < da ? 'var(--c-disponible)' : 'var(--c-principal, #16406A)';
          const y = k * RH;
          return (
            <g key={x.n} transform={`translate(0, ${y})`}>
              <text x={0} y={12} style={{ fontSize: 10, fill: change ? 'rgb(var(--gris-800))' : 'rgb(var(--gris-500))', fontWeight: change ? 600 : 400 }}>{x.n}</text>
              <g transform={`translate(${L}, 0)`}>
                <Bande j={x.p} plein couleur={couleur} w={W} y={3} h={RH - 7} />
                {change && <Bande j={x.a} w={W} y={2} h={RH - 5} />}
              </g>
              <text x={L + W + 6} y={12} style={{ fontSize: 10, fill: change ? 'rgb(var(--gris-800))' : 'rgb(var(--gris-500))' }}>
                {change ? `${da ? hm(da) : 'repos'} → ${dp ? hm(dp) : 'repos'}` : hm(dp)}</text>
            </g>);
        })}
      </svg>
    </div>
  );
}
