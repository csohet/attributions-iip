// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE LIEN « ACCÈS COMPLET » DES LOCAUX DU CAMPUS (Charles, 17/12/2026 : « je veux un lien qui donne accès à tout » — pour Catherine, de la
 * HELB). Un lien `salles_lien.droit = 'complet'` (code obligatoire) ouvre tout le module d'une simulation, examens compris, sans compte
 * Lucie. Les écrans de Lucie appellent `/api/simulateur-salles/public/<jeton>/lucie/<reste>` ; cette porte vérifie le jeton et le code,
 * puis fait passer la requête par les routes de Lucie elles-mêmes, sous une identité de service « secrétariat » d'une minute signée au nom
 * donné à l'entrée (`X-Auteur`). Ce qu'elle laisse passer est une liste FERMÉE : la simulation de ce lien, ses examens (`<id>/examens…`),
 * les réglages d'examens du campus (`campus/examens-…`), et le rendu PDF. Rien d'autre de Lucie.
 */
import jwt from 'jsonwebtoken';
import { simulationDuJeton } from './simulateurSalles.js';
import { masquer } from './accesPersonnelSalles.js';

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-prod';
const ipDe = req => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
const MOTIF = /^\/api\/simulateur-salles\/public\/([^/?]+)\/lucie(\/[^?]*)?(\?.*)?$/;

export function porteCompleteSalles(req, res, next) {
  const m = MOTIF.exec(req.originalUrl || req.url);
  if (!m) return next();
  const [, jeton, chemin = '', requete = ''] = m;
  const reste = chemin.replace(/^\//, '');
  const v = simulationDuJeton(decodeURIComponent(jeton), { code: req.get('X-Code-Acces') || '', ip: ipDe(req), req });
  if (v.refus === 'appareil') return res.status(401).json({ appareil_requis: true, nom: v.acces.nom, email: masquer(v.acces.email) });
  if (v.refus === 'code' || v.refus === 'code_faux') return res.status(401).json({ code_requis: true, ...(v.refus === 'code_faux' ? { error: 'Ce code n’est pas le bon.' } : {}) });
  if (v.refus === 'trop') return res.status(429).json({ code_requis: true, error: 'Trop d’essais. Réessayez dans un quart d’heure.' });
  if (!v.simulation) return res.status(404).json({ error: 'Ce lien n’existe pas ou a été remplacé.' });
  if (v.droit !== 'complet') return res.status(403).json({ error: 'Ce lien ne donne pas accès à tout le module.' });
  const id = v.simulation.id;
  let cible = null;
  if (reste === '' && req.method === 'GET') cible = `/api/simulateur-salles/${id}`;
  else if (/^examens(\/|\.|$)/.test(reste)) cible = `/api/simulateur-salles/${id}/${reste}`;
  else if (/^campus\/examens-[a-z-]+(\/[a-z-]+)?$/.test(reste)) cible = `/api/simulateur-salles/${reste}`;
  else if (reste === 'pdf' && req.method === 'POST') cible = '/api/impression/pdf';
  if (!cible) return res.status(403).json({ error: 'Ce lien n’ouvre pas cette partie de Lucie.' });
  // L'accès personnel ne valide pas : valider ou rouvrir la session reste à la direction et au secrétariat de l'IIP.
  if (v.personnel && /^examens\/(valider|rouvrir|fichier)/.test(reste)) return res.status(403).json({ error: 'Valider, rouvrir ou sortir le fichier de la session reste à la direction et au secrétariat de l’IIP.' });
  let auteur = ''; try { auteur = decodeURIComponent(req.get('X-Auteur') || '').trim().slice(0, 80); } catch { auteur = ''; }
  if (!v.personnel && req.method !== 'GET' && auteur.length < 2) return res.status(400).json({ error: 'Donnez votre nom : il signe ce que vous changez.' });
  const nom = v.personnel ? `${v.personnel.nom} (accès personnel)` : `${auteur || 'Lien complet'} (lien complet)`;
  req.headers.authorization = `Bearer ${jwt.sign({ id: null, email: null, role: 'secretariat', nom, service: true, lien_salles: id }, JWT_SECRET, { expiresIn: '1m' })}`;
  req.url = cible + requete;
  return next();
}
