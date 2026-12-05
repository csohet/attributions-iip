// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/* LA SECTION D'OUVERTURE (3.5.846, Charles : « dans Gestion, tu mets tout sur TIM de base ; les coordinations sont bloquées »).
   Une personne restreinte à ses sections ouvre sur la première d'entre elles ; une section retenue sur l'appareil n'est gardée
   que si elle est dans son périmètre. Sans restriction (direction), la section retenue, sinon `defaut`. */
export function sectionsDuCompte() {
  try { const u = JSON.parse(localStorage.getItem('user') || '{}'); return Array.isArray(u.sections) ? u.sections : null; } catch { return null; }
}
export function sectionOuverture(retenue, defaut = 'TIM') {
  const s = sectionsDuCompte();
  if (s && s.length) return retenue && s.includes(retenue) ? retenue : s[0];
  // Seulement une section qui existe (3.6.046) : la liste est gardée sur l'appareil par lib/droits.js.
  let connues = [];
  try { connues = JSON.parse(localStorage.getItem('lucie.sectionsConnues') || '[]'); } catch { /* */ }
  if (Array.isArray(connues) && connues.length) {
    if (retenue && connues.includes(retenue)) return retenue;
    return connues.includes(defaut) ? defaut : connues[0];
  }
  return retenue || defaut;
}
