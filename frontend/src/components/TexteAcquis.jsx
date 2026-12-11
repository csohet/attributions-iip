// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LE TEXTE D'UN ACQUIS, SES SOUS-POINTS EN LISTE À PUCES — la règle de la DUE imprimée (routes/due.js, ligneAA) : une ligne
   « – … » par sous-point (à défaut de retours à la ligne, coupés aux « – » après un « : ») ; un sous-point qui finit par « : »
   ouvre un second niveau. */
export function decouperAcquis(texte) {
  const d = String(texte || '');
  let l = d.split(/\n+/).map(x => x.trim()).filter(Boolean);
  if (l.length === 1 && /:\s*–\s/.test(d)) l = d.split(/\s+–\s+/).map(x => x.trim()).filter(Boolean);
  if (!l.length) return { tete: '', points: [] };
  const tete = l.shift().replace(/^[–—-]\s*/, '');
  const points = []; let parent = null;
  for (const x0 of l) {
    const x = x0.replace(/^[–—-]\s*/, '');
    if (parent) { parent.sous.push(x); continue; }
    const p = { texte: x, sous: [] }; points.push(p);
    if (/:$/.test(x)) parent = p;
  }
  return { tete, points };
}

export default function TexteAcquis({ texte, className = '' }) {
  const { tete, points } = decouperAcquis(texte);
  if (!points.length) return <span className={className}>{tete}</span>;
  return (
    <span className={className}>
      {tete}
      <ul className="list-none pl-4 mt-0.5 space-y-0.5 font-normal">
        {points.map((p, i) => (
          <li key={i} className="relative pl-3 before:content-['–'] before:absolute before:left-0">{p.texte}
            {!!p.sous.length && (
              <ul className="list-none pl-4 mt-0.5 space-y-0.5">
                {p.sous.map((s, j) => <li key={j} className="relative pl-3 before:content-['·'] before:absolute before:left-0">{s}</li>)}
              </ul>)}
          </li>))}
      </ul>
    </span>);
}
