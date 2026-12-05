// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/**
 * LA PYRAMIDE D'UNE SECTION, DESSINÉE (3.5.958, Charles : « façon pyramide des âges, mais par UE et bloc — qu'on voie la
 * déperdition » ; tranché : les blocs, les UE et les cohortes). Trois dessins en SVG, écrits UNE fois : l'écran, la présentation et le
 * dossier du COPIL les lisent. Les couleurs viennent de `K` (variables CSS à l'écran, la palette de la présentation ailleurs) et
 * s'écrivent toujours dans `style` — `var()` ne s'évalue pas dans un attribut `fill=`.
 *
 *   à droite de l'axe : les réussis ; à gauche : ce qui n'a pas réussi — ajournés (ocre), refusés et absents (brique), pas encore
 *   délibérés (gris). L'année projetée est pâlie, bordée de pointillés : ce sont des estimations.
 */
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '—');
const ordre = b => { const m = /(\d+)/.exec(b || ''); return (b || '').startsWith('BE') ? 10 + Number(m?.[1] || 0) : Number(m?.[1] || 99); };
const blocCle = b => { const m = /^\s*B[AE]\s*(\d+)/i.exec(b || ''); return m ? `ba${m[1]}` : null; };

export const COULEURS_ECRAN = {
  vert: 'var(--c-reussi)', ocre: 'var(--c-attente)', brique: 'var(--c-refuse)', gris: '#CBD2DC', encre: 'var(--c-texte, #1B2B4B)',
  doux: '#5B6B7C', filet: '#D8DCE4', ba1: 'var(--c-ba1, var(--c-attente))', ba2: 'var(--c-ba2, var(--c-disponible))',
  ba3: 'var(--c-ba3, var(--c-principal))', police: 'inherit',
};

function barre(o, K, { cx, y, h, gauche, droite, max, demi, estime }) {
  // gauche : [[n, couleur], …] du centre vers l'extérieur ; droite : [[n, couleur]]
  const u = n => (max ? (n / max) * demi : 0);
  const st = estime ? 'opacity:.5;' : '';
  let x = cx;
  for (const [n, c] of gauche) { const w = u(n); if (w > 0) { x -= w; o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" style="fill:${c};${st}"/>`); } }
  const xg = x; x = cx;
  for (const [n, c] of droite) { const w = u(n); if (w > 0) { o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" style="fill:${c};${st}"/>`); x += w; } }
  if (estime && x > xg) o.push(`<rect x="${xg}" y="${y}" width="${x - xg}" height="${h}" style="fill:none;stroke:${K.encre};stroke-dasharray:4 3;stroke-width:1"/>`);
  o.push(`<line x1="${cx}" y1="${y - 2}" x2="${cx}" y2="${y + h + 2}" style="stroke:${K.encre};stroke-width:1.5"/>`);
}

const tete = (o, K, w, cx, y) => {
  o.push(`<text x="${cx - 8}" y="${y}" text-anchor="end" style="font-size:12px;fill:${K.doux}">◀ n’ont pas réussi</text>`);
  o.push(`<text x="${cx + 8}" y="${y}" style="font-size:12px;fill:${K.doux}">ont réussi ▶</text>`);
};

/** Les blocs d'une année : une barre par bloc, le premier en bas ; le passage d'un bloc au suivant entre les deux. `max` commun aux années. */
export function svgPyramideBlocs(A, K = COULEURS_ECRAN, { w = 860, max = null } = {}) {
  const blocs = [...(A?.blocs || [])].sort((a, b) => ordre(b.bloc) - ordre(a.bloc));
  const lib = 70, stats = 200, cx = lib + (w - lib - stats) / 2, demi = (w - lib - stats) / 2 - 6, h = 34, pas = 62;
  const m = max || Math.max(1, ...blocs.map(b => Math.max(b.tout_reussi, b.echec + b.attente + b.sans)));
  const o = []; tete(o, K, w, cx, 14);
  blocs.forEach((b, k) => {
    const y = 28 + k * pas, estime = !!b.estime;
    o.push(`<text x="0" y="${y + h / 2 + 5}" style="font-size:16px;font-weight:700;fill:${K.encre}">${esc(b.bloc)}</text>`);
    const cb = K[blocCle(b.bloc)]; if (cb) o.push(`<rect x="44" y="${y + 6}" width="5" height="${h - 12}" rx="2" style="fill:${cb}"/>`);
    barre(o, K, { cx, y, h, max: m, demi, estime, gauche: [[b.attente, K.ocre], [b.echec, K.brique], [b.sans, K.gris]], droite: [[b.tout_reussi, K.vert]] });
    o.push(`<text x="${w}" y="${y + 14}" text-anchor="end" style="font-size:15px;font-weight:700;fill:${K.encre}">${b.etudiants} étudiant${b.etudiants > 1 ? 's' : ''}${estime ? ' (estimé)' : ''}</text>`);
    o.push(`<text x="${w}" y="${y + 31}" text-anchor="end" style="font-size:12px;fill:${K.doux}">${estime ? 'réussite attendue ' : 'tout réussi '}${pct(b.tout_reussi, b.etudiants)}${b.attente ? ` · ${b.attente} en attente` : ''}</text>`);
    if (b.passage) {
      const yp = y + h + 17;
      o.push(`<text x="${cx}" y="${yp}" text-anchor="middle" style="font-size:12px;font-weight:600;fill:${K.encre}">▲ ${b.passage.arrives} des ${b.passage.de} du ${esc(b.passage.depuis)} de l’an dernier y sont (${pct(b.passage.arrives, b.passage.de)}) — déperdition ${pct(b.passage.de - b.passage.arrives, b.passage.de)}</text>`);
    }
  });
  const H = 28 + blocs.length * pas;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -2 ${w} ${H}" width="100%" style="font-family:${K.police}">${o.join('')}</svg>`, h: H };
}

/** Les UE d'une année, rangées par bloc (le premier en bas). */
export function svgPyramideUE(A, K = COULEURS_ECRAN, { w = 860, max = null } = {}) {
  const ues = [...(A?.ues || [])].sort((a, b) => ordre(b.bloc) - ordre(a.bloc) || b.ue_num - a.ue_num);
  const estime = A?.statut === 'projetee';
  const lib = 290, stats = 150, cx = lib + (w - lib - stats) / 2, demi = (w - lib - stats) / 2 - 6, h = 18, pas = 26;
  const reussis = u => (estime ? u.reussis_attendus : u.reussi);
  const m = max || Math.max(1, ...ues.map(u => Math.max(reussis(u), u.inscrits - reussis(u))));
  const o = []; tete(o, K, w, cx, 14);
  let y = 26, blocPrec = null;
  for (const u of ues) {
    if (u.bloc !== blocPrec) {
      if (blocPrec != null) y += 8;
      o.push(`<text x="0" y="${y + 12}" style="font-size:13px;font-weight:700;fill:${K.encre}">${esc(u.bloc || 'sans bloc')}</text>`);
      y += 20; blocPrec = u.bloc;
    }
    const cb = K[blocCle(u.bloc)] || K.doux;
    o.push(`<rect x="0" y="${y}" width="34" height="${h}" rx="9" style="fill:${cb}"/><text x="17" y="${y + 13}" text-anchor="middle" style="font-size:11px;font-weight:700;fill:#fff">${u.ue_num}</text>`);
    const nom = String(u.nom || ''); o.push(`<text x="40" y="${y + 13}" style="font-size:12px;fill:${K.encre}">${esc(nom.length > 36 ? `${nom.slice(0, 35)}…` : nom)}</text>`);
    const r = reussis(u);
    barre(o, K, { cx, y, h, max: m, demi, estime,
      gauche: estime ? [[u.inscrits - r, K.gris]] : [[u.ajourne, K.ocre], [u.refuse + u.absent, K.brique], [u.sans, K.gris]], droite: [[r, K.vert]] });
    o.push(`<text x="${w}" y="${y + 13}" text-anchor="end" style="font-size:12px;fill:${K.encre}"><tspan style="font-weight:700">${u.inscrits}</tspan> · ${pct(r, u.inscrits)}</text>`);
    y += pas;
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -2 ${w} ${y + 4}" width="100%" style="font-family:${K.police}">${o.join('')}</svg>`, h: y + 4 };
}

/** Les cohortes : les primo-inscrits de chaque année, ce qu'ils sont devenus à l'année en cours (BA2, BA3, diplômés). */
export function svgCohortes(cohortes, K = COULEURS_ECRAN, { w = 860 } = {}) {
  const cs = (cohortes || []).filter(c => c.primo);
  const etapes = [['primo', 'Primo-inscrits', K.ba1], ['ba2', 'Arrivés en BA2', K.ba2], ['ba3', 'Arrivés en BA3', K.ba3], ['diplomes', 'Diplômés', K.vert]];
  const lib = 110, col = (w - lib) / etapes.length, h = 26, pas = 50;
  const max = Math.max(1, ...cs.map(c => c.primo));
  const o = [];
  etapes.forEach(([, t], i) => o.push(`<text x="${lib + i * col + col / 2}" y="14" text-anchor="middle" style="font-size:12px;font-weight:600;fill:${K.doux}">${t}</text>`));
  cs.forEach((c, k) => {
    const y = 26 + k * pas, der = c.suivi[c.suivi.length - 1] || {};
    o.push(`<text x="0" y="${y + 18}" style="font-size:14px;font-weight:700;fill:${K.encre}">${esc(c.annee)}</text>`);
    const val = { primo: c.primo, ba2: der.ba2 ?? 0, ba3: der.ba3 ?? 0, diplomes: der.diplomes ?? 0 };
    etapes.forEach(([cle, , coul], i) => {
      const n = val[cle], ww = Math.max(2, (n / max) * (col - 20)), x0 = lib + i * col + (col - ww) / 2;
      o.push(`<rect x="${x0}" y="${y}" width="${ww}" height="${h}" rx="4" style="fill:${coul};opacity:${i ? 0.85 : 1}"/>`);
      o.push(`<text x="${lib + i * col + col / 2}" y="${y + h + 14}" text-anchor="middle" style="font-size:12px;fill:${K.encre}"><tspan style="font-weight:700">${n}</tspan>${i ? ` · ${pct(n, c.primo)}` : ''}</text>`);
    });
  });
  const H = 26 + cs.length * pas;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -2 ${w} ${H}" width="100%" style="font-family:${K.police}">${o.join('')}</svg>`, h: H };
}

/** Le plus grand demi-côté sur toutes les années : les années se comparent à la même échelle. */
export function maxBlocs(P) {
  return Math.max(1, ...(P?.annees || []).flatMap(A => (A.blocs || []).map(b => Math.max(b.tout_reussi, b.echec + b.attente + b.sans))));
}
export function maxUE(P) {
  return Math.max(1, ...(P?.annees || []).flatMap(A => (A.ues || []).map(u => {
    const r = A.statut === 'projetee' ? u.reussis_attendus : u.reussi; return Math.max(r, u.inscrits - r);
  })));
}
