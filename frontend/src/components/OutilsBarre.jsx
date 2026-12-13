// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* IMPORTER ET PROPOSER UNE AMÉLIORATION, DANS LA BARRE DU HAUT. Ils étaient sur
 * chaque rail ; « Importer » ne paraît que sur un axe qui en a une porte (`lib/barreOutils.js`), « Proposer une amélioration »
 * partout. */
import { lazy, Suspense, useState } from 'react';
import { IconBulb } from '@tabler/icons-react';
import Loupe from './Loupe.jsx';
import LoupeProjection from './LoupeProjection.jsx';

const Ameliorations = lazy(() => import('./Ameliorations.jsx'));

/** Une idée : le bouton seul (le menu ⋯ de la barre le pose sur sa propre ligne). */
export function BoutonIdee() {
  const [idees, setIdees] = useState(false);
  return (<>
    <button type="button" onClick={() => setIdees(true)} aria-label="Proposer une amélioration" title="Proposer une amélioration"
      className="objet-barre objet-barre-icone"><IconBulb size={16} /></button>
    {idees && (
      <Suspense fallback={null}>
        <Ameliorations ecran={document.title || window.location.pathname} onClose={() => setIdees(false)} />
      </Suspense>)}
  </>);
}

export default function OutilsBarre() {
  const [idees, setIdees] = useState(false);
  return (<>
    <LoupeProjection />
    <Loupe />
    <button type="button" onClick={() => setIdees(true)} aria-label="Proposer une amélioration" title="Proposer une amélioration"
      className="objet-barre objet-barre-icone"><IconBulb size={16} /></button>
    {idees && (
      <Suspense fallback={null}>
        <Ameliorations ecran={document.title || window.location.pathname} onClose={() => setIdees(false)} />
      </Suspense>)}
  </>);
}
