# Lucie

Application de gestion académique pour l'enseignement pour adultes (Fédération Wallonie-Bruxelles) : attributions du
personnel, programmes des étudiants, encodage des notes, délibérations, procédures, espaces des étudiants et des
enseignants, et production des pièces réglementaires.

**Lucie © 2025-2026 Charles Sohet — tous droits réservés.** Programme protégé par le droit d'auteur (Code de droit
économique, livre XI). Aucune reproduction, adaptation ou diffusion sans l'autorisation écrite de l'auteur : voir
[`COPYRIGHT`](COPYRIGHT).

## Organisation du code

| Dossier | Contenu |
|---|---|
| `backend/` | Serveur Node/Express et base SQLite (`better-sqlite3`) |
| `frontend/` | Écrans React/Vite et sites des espaces étudiant et enseignant |
| `portail/` | Serveur des espaces, séparé de Lucie |
| `scripts/vps/` | Installation et gestes d'exploitation sur le serveur |

## Installation

Voir [`GUIDE-INSTALLATION-VPS.md`](GUIDE-INSTALLATION-VPS.md) et `scripts/vps/INSTALLATION.md`.
