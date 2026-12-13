// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LA FEUILLE SE COUPE EN PAGES À L'ÉCRAN (Mes écrits).
   Chaque bloc de la feuille — paragraphe, tableau, encadré, bloc de Lucie, salutation, signature — qui atteindrait la bande du pied
   est poussé au haut de la page suivante, comme le fera le PDF ; un saut de page pousse ce qui le suit. Une liste se coupe entre
   deux puces : chacune se pousse seule. Dans l'éditeur, la poussée
   est un espace posé AVANT le bloc (une décoration : rien ne s'écrit dans le texte) ; hors de l'éditeur, une marge haute. */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const CLE_PAGES = new PluginKey('pagesEcrit');
const PAGE_MM = 297, PIED_MM = 26, HAUT_MM = 18;   // zone du pied (pied + écart), marge haute d'une page suivante

/* Les poussées sont rangées par POSITION dans le texte : celle d'un bloc, ou d'une puce dans sa liste. */
function decorations(doc, sauts) {
  const d = [];
  for (const [k, h] of Object.entries(sauts)) {
    const pos = Number(k);
    if (!(h > 0) || pos < 0 || pos > doc.content.size) continue;
    d.push(Decoration.widget(pos, () => { const el = document.createElement('div'); el.className = 'saut-auto'; el.style.height = `${h}px`; el.contentEditable = 'false'; return el; },
      { side: -1, key: `saut-${pos}-${Math.round(h)}`, ignoreSelection: true }));
  }
  return DecorationSet.create(doc, d);
}
const LISTES = ['bulletList', 'orderedList'];
/* Les morceaux qui se poussent : les blocs du texte, et les puces d'une liste. */
function morceaux(doc) {
  const m = [];
  doc.forEach((node, offset) => {
    if (LISTES.includes(node.type.name)) node.forEach((li, o) => m.push({ pos: offset + 1 + o, node: li }));
    else m.push({ pos: offset, node });
  });
  return m;
}

export const PaginationEcrit = Extension.create({
  name: 'paginationEcrit',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: CLE_PAGES,
      state: {
        init: (_, st) => ({ sauts: {}, deco: DecorationSet.empty }),
        apply(tr, v) {
          const m = tr.getMeta(CLE_PAGES);
          if (m) return { sauts: m, deco: decorations(tr.doc, m) };
          if (tr.docChanged) {
            const sauts = {};
            for (const [k, h] of Object.entries(v.sauts)) sauts[tr.mapping.map(Number(k), -1)] = h;
            return { sauts, deco: decorations(tr.doc, sauts) };
          }
          return v;
        },
      },
      props: { decorations: st => CLE_PAGES.getState(st).deco },
    })];
  },
});

/* Le calcul. `feuille` : l'élément de la feuille ; `repere` : un élément de 297 mm de haut posé dans la feuille ; `editeur` : Tiptap.
   Rend le nombre de pages. Tout se mesure à l'écran (zoom compris) puis se reconvertit en pixels de la feuille. */
export function paginer(feuille, repere, editeur) {
  if (!feuille || !repere) return 1;
  const P = repere.getBoundingClientRect().height;
  if (!P) return 1;
  const echelle = P / (PAGE_MM * 96 / 25.4);
  const mm = P / PAGE_MM;
  const haut0 = feuille.getBoundingClientRect().top;
  const blocs = [];
  const sautsActuels = editeur ? (CLE_PAGES.getState(editeur.state)?.sauts || {}) : {};
  /* La position « sans poussée » d'un morceau : on retire TOUTES les poussées posées avant lui, la sienne comprise. */
  let deja = 0;
  for (const enfant of feuille.children) {
    if (enfant.hasAttribute('aria-hidden')) continue;
    if (enfant.classList.contains('feuille-texte') && editeur) {
      for (const { pos, node } of morceaux(editeur.state.doc)) {
        const el = editeur.view.nodeDOM(pos);
        if (!(el instanceof HTMLElement)) continue;
        const r = el.getBoundingClientRect();
        deja += (sautsActuels[pos] || 0) * echelle;
        blocs.push({ sorte: 'ed', i: pos, haut: r.top - haut0 - deja, h: r.height, saut: node.type.name === 'horizontalRule' && node.attrs.class === 'ec-saut', titre: node.type.name === 'heading' });
      }
      continue;
    }
    const r = enfant.getBoundingClientRect();
    if (!r.height) continue;
    deja += (Number(enfant.dataset.pousse) || 0) * echelle;
    blocs.push({ sorte: 'el', el: enfant, haut: r.top - haut0 - deja, h: r.height });
  }
  /* Les blocs se suivent : on pose les poussées dans l'ordre, chacune décalant les suivants. */
  let decal = 0, force = false, fin = 0, prec = null;
  const sauts = {}, marges = new Map();
  const pousser = (b, v) => { if (b.sorte === 'ed') sauts[b.i] = v / echelle; else marges.set(b.el, v / echelle); };
  for (const b of blocs) {
    let top = b.haut + decal, page = Math.floor(top / P), dansPage = top - page * P;
    const limite = (page + 1) * P - PIED_MM * mm, suivante = (page + 1) * P + HAUT_MM * mm;
    let besoin = 0;
    if (force && dansPage > (HAUT_MM + 4) * mm) besoin = suivante - top;
    else if (top + b.h > limite && b.h < P - (PIED_MM + HAUT_MM) * mm) besoin = suivante - top;
    else if (top > limite) besoin = suivante - top;
    force = !!b.saut;
    /* UN TITRE NE RESTE PAS SEUL AU BAS D'UNE PAGE : il part avec ce qui le suit. */
    if (besoin > 0 && prec?.b.titre && !prec.pousse && Math.floor(prec.top / P) === page) {
      const v = suivante - prec.top;
      pousser(prec.b, v); decal += v; prec.pousse = true;
      fin = Math.max(fin, prec.b.haut + decal + prec.b.h);
      top = b.haut + decal; besoin = 0;
    }
    if (besoin > 0) { decal += besoin; pousser(b, besoin); }
    prec = { b, top: b.haut + decal, pousse: besoin > 0 };
    fin = Math.max(fin, b.haut + decal + b.h);
  }
  /* On n'applique que ce qui change, sans quoi la mesure suivante relancerait le calcul. */
  for (const b of blocs) if (b.sorte === 'el') {
    const v = marges.get(b.el) || 0, avant = Number(b.el.dataset.pousse) || 0;
    if (Math.abs(v - avant) > 1) {
      if (b.el.dataset.mt0 === undefined) b.el.dataset.mt0 = String(parseFloat(getComputedStyle(b.el).marginTop) || 0);
      b.el.style.marginTop = v ? `${Number(b.el.dataset.mt0) + v}px` : '';
      b.el.dataset.pousse = String(v);
    }
  }
  if (editeur) {
    const differe = Object.keys({ ...sauts, ...sautsActuels }).some(k => Math.abs((sauts[k] || 0) - (sautsActuels[k] || 0)) > 1);
    if (differe) editeur.view.dispatch(editeur.state.tr.setMeta(CLE_PAGES, sauts).setMeta('addToHistory', false));
  }
  return Math.max(1, Math.ceil((fin + PIED_MM * mm) / P));
}
