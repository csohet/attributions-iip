// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'ICÔNE DE CHAQUE RUBRIQUE, ÉCRITE UNE FOIS. La barre du haut et le rail de chaque écran lisent ici : changer
 * un dessin le change partout, et deux dessins pour un même territoire ne
 * peuvent plus exister.
 */
import { IconBuildingCommunity, IconHome, IconChalkboard, IconChalkboardTeacher, IconBooks, IconReportAnalytics,
  IconLibrary, IconSettings, IconCertificate, IconSignature } from '@tabler/icons-react';
import { IconEtudiant, IconCommunication } from '../components/IconesLucie.jsx';

export const ICONE_AXE = {
  accueil: IconHome,
  mesCours: IconChalkboard,
  etudiants: IconEtudiant,
  personnel: IconChalkboardTeacher,
  organisation: IconBooks,
  gestion: IconReportAnalytics,
  documentation: IconLibrary,
  configuration: IconSettings,
  microcertifications: IconCertificate,
  locauxCampus: IconBuildingCommunity,
  signer: IconSignature,
  communiquer: IconCommunication,
};
