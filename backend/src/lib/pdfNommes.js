// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* UN PDF A UN NOM. Ouvert depuis l'adresse temporaire du navigateur (« blob: »), un PDF n'en a pas : Safari l'enregistre
   « Unknown.pdf ». Chaque PDF que Lucie rend est donc gardé un quart d'heure en mémoire, sous une adresse qui porte son nom
   (`/api/pdf/<jeton>/<nom>.pdf`) ; l'en-tête `X-Lucie-Fichier` la donne à l'écran, qui ouvre cette adresse au lieu de la « blob: ».
   Le jeton (24 octets aléatoires) fait foi, comme le lien de l'agenda : l'adresse s'ouvre sans session, et s'éteint seule. */
import crypto from 'node:crypto';

const DUREE = 15 * 60 * 1000, PLAFOND = 150 * 1024 * 1024;
const gardes = new Map();   // jeton → { buf, nom, fin }
let total = 0;

function menage() {
  const t = Date.now();
  for (const [k, v] of gardes) if (v.fin < t || total > PLAFOND) { gardes.delete(k); total -= v.buf.length; }
}
const nomDe = (req, res) => {
  const cd = String(res.getHeader('Content-Disposition') || '');
  const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
  let n = m ? decodeURIComponent(m[1]) : (req.body?.nom_fichier || req.body?.nom || req.body?.titre || 'document');
  n = String(n).replace(/\.pdf$/i, '').replace(/[\/\\?#%"<>|:*\u0000-\u001f]+/g, '_').replace(/\s+/g, '_').slice(0, 140) || 'document';
  return `${n}.pdf`;
};
function garder(req, res, corps) {
  if (res.headersSent || !/application\/pdf/i.test(String(res.getHeader('Content-Type') || ''))) return;
  const buf = Buffer.isBuffer(corps) ? corps : corps instanceof Uint8Array ? Buffer.from(corps) : null;
  if (!buf || buf.length < 5 || buf.length > 80 * 1024 * 1024) return;
  menage();
  const jeton = crypto.randomBytes(24).toString('base64url'), nom = nomDe(req, res);
  gardes.set(jeton, { buf, nom, fin: Date.now() + DUREE }); total += buf.length;
  res.setHeader('X-Lucie-Fichier', `/api/pdf/${jeton}/${encodeURIComponent(nom)}`);
  res.setHeader('Access-Control-Expose-Headers', 'X-Lucie-Fichier');
}

/** Le middleware : tout PDF rendu par une route reçoit son adresse nommée. */
export function pdfNommes(req, res, next) {
  if (!req.path.startsWith('/api/') || req.path.startsWith('/api/pdf/')) return next();
  const send = res.send.bind(res), end = res.end.bind(res);
  res.send = corps => { try { garder(req, res, corps); } catch { /* */ } return send(corps); };
  res.end = (corps, ...r) => { try { if (corps) garder(req, res, corps); } catch { /* */ } return end(corps, ...r); };
  next();
}

/** L'adresse nommée : le PDF, à afficher, sous son nom. */
export function servirPdfNomme(req, res) {
  menage();
  const g = gardes.get(req.params.jeton);
  if (!g) return res.status(404).type('text/plain; charset=utf-8').send('Ce document n’est plus disponible : rouvrez-le depuis Lucie.');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${g.nom.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(g.nom)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(g.buf);
}
