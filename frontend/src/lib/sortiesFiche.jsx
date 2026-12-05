// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES PIÈCES D'UN ONGLET, AU BANDEAU DE LA FICHE (3.5.986, Charles, 4 décembre 2026 : « si on a un bouton IMPRIMER, ENVOYER ou
   APERÇU, il doit être dans le bandeau supérieur » ; « une chose, une seule place »). Un onglet de la fiche de l'étudiant (CEP,
   SLE, Finances, Identité, Aménagements…) ne pose plus ses boutons de pièce dans son contenu : il les DÉCLARE ici, et la fiche
   les dessine dans son bandeau bleu — une icône pour une pièce, un menu pour plusieurs. Hors de la fiche (un écran seul), rien
   n'est déclaré : les `children` (les anciens boutons) restent à leur place, rien ne se perd. */
import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { IconFileText } from '@tabler/icons-react';
import { OutilFenetre, MenuPoints } from '../components/ui.jsx';

export const NoeudSortiesFiche = createContext(null);

/** items : [{ label, onClick, cache?, disabled? }] ; Icone : l'icône d'une pièce seule. */
export function SortiesFiche({ items = [], Icone = IconFileText, titre = 'Les pièces de cet onglet', children = null }) {
  const noeud = useContext(NoeudSortiesFiche);
  if (!noeud) return children;
  const visibles = items.filter(i => i && !i.cache);
  if (!visibles.length) return null;
  return createPortal(
    visibles.length === 1
      ? <OutilFenetre Icone={Icone} titre={visibles[0].label} disabled={visibles[0].disabled} onClick={visibles[0].onClick} />
      : <MenuPoints items={visibles} titre={titre} className="!text-white hover:!bg-white/15" />,
    noeud);
}
