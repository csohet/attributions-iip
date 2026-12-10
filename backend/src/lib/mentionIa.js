/* LA MENTION DE L'USAGE DE L'IA : sur la dernière page des textes que l'Institut rédige avec une IA, en 8 pt gris,
 * collée en bas à droite, juste au-dessus du pied de page. Les textes externes (décrets, circulaires, règlements)
 * et les pièces individuelles ne la portent pas. */
export const MENTION_IA = 'Document préparé avec l’aide d’une intelligence artificielle (rédaction et mise en page), relu et validé par son auteur.';

/* La place qu'elle réserve en fin de texte : si la dernière page n'a plus ces quelques millimètres, le
 * moteur ouvre une page, et la mention ne recouvre jamais le contenu. */
export const RESERVE_MENTION_IA = '<div aria-hidden="true" style="height:6mm;break-inside:avoid"></div>';

export function reserverMentionIa(html) {
  const s = String(html);
  const i = s.lastIndexOf('</body>');
  return i === -1 ? s + RESERVE_MENTION_IA : s.slice(0, i) + RESERVE_MENTION_IA + s.slice(i);
}

/** Pose la mention sur une page du PDF (la dernière par défaut). `basMm` : hauteur du haut du pied depuis le bas
 *  de la feuille ; `droiteMm` : marge droite du texte. */
export async function apposerMentionIa(octets, { basMm, droiteMm, page = null } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.load(octets);
  const n = doc.getPageCount();
  const pg = doc.getPage(page == null ? n - 1 : Math.min(n - 1, Math.max(0, page)));
  const police = await doc.embedFont(StandardFonts.Helvetica);
  const mm = x => x * 72 / 25.4;
  const taille = 8;
  const { width } = pg.getSize();
  pg.drawText(MENTION_IA, {
    x: width - mm(droiteMm) - police.widthOfTextAtSize(MENTION_IA, taille),
    y: mm(basMm) + mm(1.8), size: taille, font: police, color: rgb(0.42, 0.48, 0.56),
  });
  return Buffer.from(await doc.save());
}
