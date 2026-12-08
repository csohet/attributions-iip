// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* UN PDF A UN NOM (le pendant de backend/src/lib/pdfNommes.js). Un PDF ouvert par son adresse « blob: » n'a pas de nom : Safari
   l'enregistre « Unknown.pdf ». Le serveur donne à chaque PDF une adresse nommée (en-tête X-Lucie-Fichier) ; ici on la retient
   pour le blob lu de cette réponse, puis pour l'adresse « blob: » qu'on en tire, et c'est elle qu'on ouvre dans un onglet.
   Posé une fois au démarrage : aucun écran n'a rien à faire, sauf celui qui verse le PDF dans un onglet déjà ouvert
   (`onglet.location.href = urlNommee(url)`). */
const parBlob = new WeakMap(), parUrl = new Map();

export const urlNommee = url => parUrl.get(String(url)) || url;

export function installerPdfNommes() {
  if (window.__pdfNommes) return; window.__pdfNommes = true;
  const fetch0 = window.fetch.bind(window);
  window.fetch = async (...a) => {
    const r = await fetch0(...a);
    const chemin = r.headers?.get?.('X-Lucie-Fichier');
    if (chemin) {
      const blob0 = r.blob.bind(r);
      r.blob = async () => { const b = await blob0(); parBlob.set(b, chemin); return b; };
    }
    return r;
  };
  const creer0 = URL.createObjectURL.bind(URL);
  URL.createObjectURL = obj => {
    const u = creer0(obj);
    const chemin = obj && typeof obj === 'object' ? parBlob.get(obj) : null;
    if (chemin) parUrl.set(u, chemin);
    return u;
  };
  const revoquer0 = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = u => { parUrl.delete(String(u)); return revoquer0(u); };
  const ouvrir0 = window.open.bind(window);
  window.open = (url, ...r) => ouvrir0(url ? urlNommee(url) : url, ...r);
}
