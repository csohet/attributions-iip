// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * ÉTAPE 2 D'HORAIRES ET LOGISTIQUE — LES DISPONIBILITÉS (Charles, 18/12/2026 : « le choix des desiderata des professeurs à encoder, vert,
 * orange, rouge » ; l'enseignant les peint dans son espace, la coordination ou l'administration peut encoder pour lui).
 * L'agenda de l'enseignant de l'IIP existe déjà (planning_contrainte, type « prof », commun à toutes ses sections) : on le reprend ici,
 * section par section, sans le recopier. Les enseignants de la HELB suivront avec leur propre accès.
 */
import { useEffect, useState } from 'react';
import { api, getAnnee } from '../lib/api.js';
import { passeRole } from '../lib/droits.js';
import DisponibilitesSection from '../pages/DisponibilitesSection.jsx';

export default function DisponibilitesCampus() {
  const [annee] = useState(getAnnee());
  const [sections, setSections] = useState(null);
  const [section, setSection] = useState(() => { try { return localStorage.getItem('lucie.labo.section') || ''; } catch { return ''; } });
  const peutEcrire = passeRole(['admin', 'editeur', 'coordination']);
  useEffect(() => {
    api.sections().then(l => { const ls = Array.isArray(l) ? l : []; setSections(ls); if (!section && ls[0]) setSection(ls[0].code); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const choisir = s => { setSection(s); try { localStorage.setItem('lucie.labo.section', s); } catch { /* sans stockage */ } };
  if (sections && !sections.length) return <p className="text-second" style={{ color: 'var(--cp-gris)' }}>Aucune section n’est encore décrite dans Lucie.</p>;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <span className="text-second shrink-0" style={{ color: 'var(--cp-gris)' }}>Section</span>
        <select className="controle shrink-0" value={section} onChange={e => choisir(e.target.value)} aria-label="Section">
          {(sections || []).map(s => <option key={s.code} value={s.code}>{s.libelle || s.code}</option>)}
        </select>
        <span className="text-mention shrink-0" style={{ color: 'var(--cp-gris)' }}>
          Vert possible · orange à éviter · rouge impossible — commun à toutes les sections de l’enseignant, qui le peint aussi dans son espace.
        </span>
      </div>
      {section && <DisponibilitesSection key={section} section={section} annee={annee} peutEcrire={peutEcrire} />}
    </div>);
}
