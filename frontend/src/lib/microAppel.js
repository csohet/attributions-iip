// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES APPELS DU GUIDE DES MICROCERTIFICATIONS. Dans Lucie, avec la session. Sur la page publique du modèle (lien secret + code),
 * les mêmes écrans lisent la porte publique : `/api/dossiers-fwb/projets/<id>/…` devient `/api/dossiers-fwb/public/<jeton>/…`,
 * le code part dans l'en-tête, et rien d'autre n'est appelé (aucune écriture).
 */
import { authHeaders } from './api.js';

let lien = null;
export const poserLienPublic = l => { lien = l; };
export const estPublic = () => !!lien;

export async function appelMicro(url, opts = {}) {
  let u = url, headers = { ...authHeaders(), ...(opts.headers || {}) };
  if (lien) {
    const m = /^\/api\/dossiers-fwb\/projets\/\d+(\/.*)?$/.exec(url.split('?')[0]);
    if (!m || (opts.method && opts.method !== 'GET')) throw new Error('Le modèle se consulte, il ne se modifie pas.');
    u = `/api/dossiers-fwb/public/${encodeURIComponent(lien.jeton)}${m[1] || ''}${url.includes('?') ? url.slice(url.indexOf('?')) : ''}`;
    headers = { 'X-Code-Acces': lien.code };
  }
  const r = await fetch(u, { ...opts, headers });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}

/** La même porte, pour une pièce PDF : rend l'adresse locale (objet) du fichier. */
export async function pdfMicro(url) {
  let u = url, headers = { ...authHeaders() };
  delete headers['Content-Type'];
  if (lien) {
    const m = /^\/api\/dossiers-fwb\/projets\/\d+(\/.*)?$/.exec(url.split('?')[0]);
    u = `/api/dossiers-fwb/public/${encodeURIComponent(lien.jeton)}${m?.[1] || ''}${url.includes('?') ? url.slice(url.indexOf('?')) : ''}`;
    headers = { 'X-Code-Acces': lien.code };
  }
  const r = await fetch(u, { headers });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || `Erreur ${r.status}`); }
  return URL.createObjectURL(await r.blob());
}
