// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { Suspense, useState } from 'react';
import { Fenetre, MenuPoints } from './ui.jsx';

/**
 * DES OUTILS QUI ONT QUITTÉ CONFIGURATION (lot 4 du plan du 26 septembre,
 * Charles, 2 octobre 2026). Ce ne sont pas des réglages : ils vivent là où
 * l'on s'en sert, dans une seule fenêtre à faces — une entrée de rail, pas
 * quatre icônes de plus.
 *
 * faces : [{ cle, label, rendu, plus? }] ; rendu est un élément (souvent paresseux).
 * 3.5.986 — UNE FACE SECONDAIRE PASSE DANS « PLUS » (Charles, 4 décembre 2026 : « Journal, Téléphones, Réglages → Plus ») :
 * `plus: true` la retire de la rangée d'onglets ; elle s'ouvre depuis le menu, et son nom s'ajoute à la rangée tant qu'elle
 * est ouverte.
 */
export default function OutilsAFaces({ icone, titre, sous, faces, faceInitiale, onFermer }) {
  const [face, setFace] = useState(faces.some(f => f.cle === faceInitiale) ? faceInitiale : faces[0].cle);
  const courante = faces.find(f => f.cle === face) || faces[0];
  const principales = faces.filter(f => !f.plus || f.cle === face);
  const secondaires = faces.filter(f => f.plus);
  return (
    <Fenetre icone={icone} titre={titre} sous={sous} large="pleine" hauteurFixe onFermer={onFermer}>
      <div className="flex flex-nowrap items-center gap-1 border-b border-slate-200 mb-3 -mt-1">
        {principales.map(f => (
          <button key={f.cle} type="button" onClick={() => setFace(f.cle)}
            className={`onglet-page whitespace-nowrap ${f.cle === face ? 'onglet-page-actif' : ''}`}>{f.label}</button>
        ))}
        {secondaires.length > 0 && (
          <span className="ml-auto"><MenuPoints libelle="Plus" items={secondaires.map(f => ({ label: f.label, onClick: () => setFace(f.cle) }))} /></span>)}
      </div>
      <Suspense fallback={<p className="text-sm text-slate-400">Chargement…</p>}>
        <div key={courante.cle}>{courante.rendu}</div>
      </Suspense>
    </Fenetre>
  );
}
