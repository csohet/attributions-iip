// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableView } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TextAlign } from '@tiptap/extension-text-align';
import { Underline } from '@tiptap/extension-underline';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { Link } from '@tiptap/extension-link';
import { Subscript } from '@tiptap/extension-subscript';
import { Superscript } from '@tiptap/extension-superscript';
import { OrderedList } from '@tiptap/extension-list';
import { Node } from '@tiptap/core';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import { IconFileImport, IconAlertTriangle } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { Toolbar, CustomTableCell, CustomTableHeader } from '../pages/Editeur.jsx';
import { demander } from '../lib/dialogue.jsx';

/**
 * ÉCRIRE UN TEXTE DU CORPUS — dans Lucie, et non dans Word.
 *
 * Demandé : « je dépose, tu analyses et tu
 * intègres à Lucie avec mise en page, mais DANS Lucie. Après, je peux corriger
 * année après année dans Lucie. » Le fichier Word ou PDF n'est qu'un point
 * d'entrée : une fois analysé, c'est ce texte-ci qu'on corrige.
 *
 * CE N'EST PAS UN SECOND ÉDITEUR. La barre d'outils et les cellules de tableau
 * sont celles de Configuration → Éditeur, en mode `sobre` : un dixième éditeur
 * aurait été la dixième enveloppe du catalogue des erreurs.
 *
 * L'IMPORT REMPLACE, IL N'AJOUTE PAS — et le demande quand il y a déjà un
 * texte. Coller une circulaire au bout d'une autre ferait un document qu'aucun
 * des deux auteurs n'a écrit.
 */
/* LES ÉLÉMENTS CAMPUS (Mes écrits) : un tableau ou une liste numérotée peut porter une classe de la liste fermée — chiffres
   clés, étapes numérotées. La classe survit à l'éditeur et à l'assainissement du serveur. */
const CLASSES_TABLEAU = ['ec-chiffres'];
const CLASSES_LISTE = ['ec-etapes'];
const avecClasse = (Base, permises) => Base.extend({
  addAttributes() {
    return { ...this.parent?.(), class: { default: null,
      parseHTML: el => (permises.includes(el.getAttribute('class')) ? el.getAttribute('class') : null),
      renderHTML: a => (a.class ? { class: a.class } : {}) } };
  },
});
/* L'éditeur dessine le tableau lui-même (TableView) : la classe y est reportée, pour qu'on voie les chiffres clés en écrivant. */
class VueTableauCampus extends TableView {
  constructor(node, ...r) { super(node, ...r); this.table.className = node.attrs.class || ''; }
  update(node) { const ok = super.update(node); if (ok) this.table.className = node.attrs.class || ''; return ok; }
}
const TableauCampus = avecClasse(Table, CLASSES_TABLEAU);
const ListeCampus = avecClasse(OrderedList, CLASSES_LISTE);
/* LE SAUT DE PAGE : un filet qui porte la classe ec-saut, suivi d'un paragraphe où l'on continue d'écrire. ⌘ Entrée (Ctrl Entrée)
   le pose au curseur, comme dans Word ; « Saut de page » des menus aussi. */
const FiletCampus = avecClasse(HorizontalRule, ['ec-saut']).extend({
  addCommands() {
    return { ...this.parent?.(),
      setPageBreak: () => ({ chain }) => chain().focus().insertContent([{ type: this.name, attrs: { class: 'ec-saut' } }, { type: 'paragraph' }]).run() };
  },
  addKeyboardShortcuts() { return { 'Mod-Enter': () => this.editor.commands.setPageBreak() }; },
});

/* UN BLOC DE DONNÉES DE LUCIE (Mes écrits). Le texte ne garde que la question (data-lucie) ; la feuille montre la réponse du
   moment, demandée au serveur, et chaque sortie la recalcule. */
const BlocLucie = Node.create({
  name: 'blocLucie', group: 'block', atom: true, selectable: true, draggable: true,
  addAttributes() {
    return { bloc: { default: null, parseHTML: el => el.getAttribute('data-lucie'), renderHTML: a => ({ 'data-lucie': a.bloc, class: 'ec-lucie' }) } };
  },
  parseHTML() { return [{ tag: 'div[data-lucie]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', HTMLAttributes]; },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('div');
      dom.className = 'bloc-lucie';
      dom.contentEditable = 'false';
      let b = {}; try { b = JSON.parse(node.attrs.bloc || '{}'); } catch { /* bloc abîmé */ }
      const tete = document.createElement('div');
      tete.className = 'bloc-lucie-tete';
      tete.innerHTML = `<span>Données de Lucie · ${String(b.libelle || b.type || '').replace(/</g, '&lt;')} · ${b.annee || ''} — recalculées à chaque sortie</span>`;
      const retirer = document.createElement('button');
      retirer.type = 'button'; retirer.textContent = 'Retirer'; retirer.className = 'bloc-lucie-retirer';
      retirer.onclick = () => { const p = getPos(); if (typeof p === 'number') editor.chain().focus().deleteRange({ from: p, to: p + node.nodeSize }).run(); };
      tete.appendChild(retirer);
      const corps = document.createElement('div');
      corps.className = 'bloc-lucie-corps';
      corps.textContent = 'Calcul des données…';
      dom.append(tete, corps);
      fetch('/api/ecrits/bloc', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ bloc: b }) })
        .then(r => r.json()).then(j => { corps.innerHTML = j.html || j.error || ''; }).catch(() => { corps.textContent = 'Données indisponibles.'; });
      return { dom, ignoreMutation: () => true, stopEvent: e => e.target === retirer };
    };
  },
});

export default function EditeurTexte({ valeur, onChange, importer = true, onEditeur = null, barre = true, extensions: ajouts = [] }) {
  const [analyse, setAnalyse] = useState(null);   // { avertissements, origine, nom }
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const fichier = useRef(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, link: false,
                             underline: false, codeBlock: false, orderedList: false, horizontalRule: false }),
      ListeCampus, FiletCampus, BlocLucie,
      Underline, TextStyle, Color, Highlight.configure({ multicolor: true }),
      Link.configure({ openOnClick: false, autolink: true }),
      Subscript, Superscript,
      TextAlign.configure({ types: ['heading', 'paragraph', 'tableCell', 'tableHeader'] }),
      TableauCampus.configure({ resizable: false, View: VueTableauCampus }), TableRow, CustomTableHeader, CustomTableCell,
      ...ajouts,
    ],
    content: valeur || '',
    editorProps: { attributes: { class: 'texte-corpus px-4 py-3' } },
    onUpdate: ({ editor: e }) => onChange?.(e.getHTML()),
  });

  // Un contenu posé de l'extérieur (une version qu'on reprend) remplace celui
  // de l'éditeur ; celui qu'on vient de taper, non — sans quoi chaque frappe
  // ferait sauter le curseur au début.
  useEffect(() => { if (editor) onEditeur?.(editor); }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (editor && valeur !== undefined && valeur !== editor.getHTML()) {
      editor.commands.setContent(valeur || '', { emitUpdate: false });
    }
  }, [valeur, editor]);

  async function analyser(f) {
    if (!f) return;
    if (editor && !editor.isEmpty && !(await demander(
      `Remplacer le texte actuel par celui de « ${f.name} » ?\n\n`
      + 'Ce que vous avez écrit ou corrigé ici sera perdu.'))) return;
    setEnCours(true); setErreur(null);
    try {
      const fd = new FormData();
      fd.append('fichier', f);
      /* SANS `Content-Type` : c'est le navigateur qui doit l'écrire, avec la
       * frontière du multipart. authHeaders() impose `application/json` à
       * toutes les requêtes — le serveur lisait donc le fichier comme du JSON
       * et répondait « Unexpected token ». Invisible en essayant la route à
       * la main : vu en passant par l'écran. */
      const { 'Content-Type': _json, ...entetes } = authHeaders();
      const r = await fetch('/api/documentation/importer',
        { method: 'POST', headers: entetes, body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Analyse impossible.');
      editor?.commands.setContent(j.html || '', { emitUpdate: false });
      onChange?.(editor?.getHTML() || '');
      setAnalyse({ avertissements: j.avertissements || [], origine: j.origine, nom: f.name });
    } catch (e) { setErreur(e.message); }
    finally { setEnCours(false); }
  }

  return (
    <div className="space-y-2">
      {importer && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="bouton" disabled={enCours}
            onClick={() => fichier.current?.click()}>
            <IconFileImport size={15} className="inline -mt-0.5 mr-1" />
            {enCours ? 'Analyse…' : 'Importer un Word ou un PDF'}
          </button>
          <input ref={fichier} type="file" className="hidden"
            accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={e => { analyser(e.target.files?.[0]); e.target.value = ''; }} />
          <span className="text-second text-slate-500">
            {analyse
              ? `« ${analyse.nom} » analysé — relisez et corrigez ci-dessous. Le fichier n’est pas conservé.`
              : 'Lucie en reprend le texte et la mise en forme ; vous corrigez ensuite ici.'}
          </span>
        </div>
      )}

      {erreur && (
        <div className="carte p-2.5 text-second text-rose-700 flex items-start gap-1.5">
          <IconAlertTriangle size={14} className="mt-0.5 flex-none" />{erreur}
        </div>
      )}
      {analyse?.avertissements?.map((a, i) => (
        <div key={i} className="carte p-2.5 text-second text-slate-700 flex items-start gap-1.5"
          style={{ borderLeftWidth: 3, borderLeftColor: 'var(--c-attente)' }}>
          <IconAlertTriangle size={14} className="mt-0.5 flex-none text-iip-texte" />{a}
        </div>
      ))}

      <div className="cadre-editeur rounded-champ border border-slate-300 bg-white overflow-hidden">
        {barre && <Toolbar editor={editor} sobre />}
        <div className="max-h-[55vh] overflow-auto">
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
