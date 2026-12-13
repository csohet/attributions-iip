// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES ICÔNES DESSINÉES POUR LUCIE — quand la bibliothèque n'a pas le dessin.
 * Même grammaire que Tabler (24 × 24, trait arrondi), mêmes props (size, stroke).
 */
export function IconEtudiant({ size = 24, stroke = 2, className = '', ...rest }) {
  // Un bonhomme coiffé du chapeau de diplômé.
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} {...rest}>
      <path d="M4 5.5l8 -3l8 3l-8 3z" />
      <path d="M19 6v3.5" />
      <path d="M8.5 7v1.5a3.5 2 0 0 0 7 0v-1.5" />
      <circle cx="12" cy="13" r="2.6" />
      <path d="M6.5 21v-.5a4 4 0 0 1 4 -4h3a4 4 0 0 1 4 4v.5" />
    </svg>
  );
}

/* LA COMMUNICATION : une enveloppe devant, une bulle de dialogue derrière (choix C). */
export function IconCommunication({ size = 24, stroke = 2, className = '', ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} {...rest}>
      <path d="M3 9.5h10.5a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1 -1.5 1.5h-10.5a1.5 1.5 0 0 1 -1.5 -1.5v-7a1.5 1.5 0 0 1 1.5 -1.5z" />
      <path d="M1.8 10.4l6.45 4.4l6.45 -4.4" />
      <path d="M8 7v-1.5a1.5 1.5 0 0 1 1.5 -1.5h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1 -1.5 1.5h-.5v2.5l-2.5 -2.5h-.5" />
    </svg>
  );
}
