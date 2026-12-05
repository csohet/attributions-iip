// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE SITE DES ÉTUDIANTS — UNE ENTRÉE À PART (3.1.477, le mur). Construit seul (`vite.portail.config.js`), il
 * n'importe que ce dossier et la feuille de style : aucune ligne de l'application du personnel n'y entre, et
 * il ne parle qu'au portail (/api/portail), jamais à Lucie.
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import '../index.css';
import { poserCampus } from '../lib/campusEspace.js';
poserCampus();
import EspaceEtudiant from './EspaceEtudiant.jsx';
import FiletErreur from '../components/FiletErreur.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><FiletErreur><EspaceEtudiant /></FiletErreur></React.StrictMode>);
