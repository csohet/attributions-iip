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
  return retenue || defaut;
}
