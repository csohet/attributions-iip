// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * SIGNER ET AUTHENTIFIER UN PDF FAIT HORS DE LUCIE.
 *
 * La pièce reçoit la signature du directeur, toujours sous son fac-similé filigrané, et un QR qui mène à la
 * vérification publique du portail. Elle s'inscrit au registre des pièces authentiques : nature, objet, signataire,
 * date. Sans fac-similé, rien n'est signé.
 *
 * OÙ SIGNER. Si le PDF porte le mot LUCIE-SIGNATURE (en blanc, invisible), la signature se pose à cet endroit et le
 * QR en face, contre la marge droite. Sinon, sous le dernier texte de la dernière page ; à défaut de place, sur une
 * page ajoutée.
 */
import { chargerPdfjs } from './pdfjs.js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { nouvelleReference, signatureFiligranee } from '../services/filigrane.js';
import { signatureCourante } from './identite.js';
import { enregistrerPiece, urlVerification } from './authentique.js';

export const MARQUE_SIGNATURE = 'LUCIE-SIGNATURE';
const MM = 72 / 25.4;
const MARGE = 18 * MM;
const PIED = 30 * MM;
const SIG_L = 50 * MM, SIG_H = SIG_L * 280 / 600;
const QR = 18 * MM;
const BLOC_H = Math.max(SIG_H, QR + 8 * MM);

async function lirePositions(buffer) {
  const pdfjs = await chargerPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false, disableFontFace: true }).promise;
  const pages = [];
  let marque = null;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const contenu = await page.getTextContent();
    let plusBas = null;
    for (const it of contenu.items) {
      const t = String(it.str || '').trim();
      if (!t) continue;
      const x = it.transform[4], y = it.transform[5];
      if (t.includes(MARQUE_SIGNATURE)) { marque = { page: p - 1, x, y }; continue; }
      if (y > PIED && (plusBas === null || y < plusBas)) plusBas = y;
    }
    pages.push({ plusBas });
    page.cleanup();
  }
  try { await doc.cleanup(); } catch { /* rien à libérer */ }
  return { pages, marque };
}

const jourFr = d => d.toLocaleDateString('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Brussels' });
const jourIso = d => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });

/**
 * @param {Buffer} buffer  le PDF d'origine
 * @param {{ nature: string, objet?: string, signataire: string }} m
 * @returns {Promise<{ pdf: Buffer, reference: string }>}
 */
export async function signerPdf(buffer, { nature, objet = null, signataire }) {
  if (!buffer || buffer.slice(0, 4).toString('latin1') !== '%PDF') throw new Error('Le fichier n’est pas un PDF.');
  const reference = nouvelleReference();
  const maintenant = new Date();
  const date = jourFr(maintenant);

  const signature = await signatureFiligranee(signatureCourante(), { piece: nature, destinataire: objet, date, reference });
  if (!signature) throw new Error('Le fac-similé de la signature n’a pas pu être dessiné : la pièce n’est pas signée.');
  const url = urlVerification(reference);
  const qr = await QRCode.toBuffer(url, { errorCorrectionLevel: 'M', margin: 1, width: 360, color: { dark: '#1B2B4B', light: '#FFFFFF' } });

  const { pages: positions, marque } = await lirePositions(buffer);
  const pdf = await PDFDocument.load(buffer);
  const imgSig = await pdf.embedPng(signature);
  const imgQr = await pdf.embedPng(qr);
  const police = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page, sigX, basBloc, ajoutee = false;
  if (marque) {
    page = pdf.getPage(marque.page);
    sigX = marque.x;
    basBloc = marque.y + 2 - BLOC_H;
  } else {
    const n = pdf.getPageCount() - 1;
    const plusBas = positions[n]?.plusBas;
    const place = plusBas === null || plusBas === undefined ? Infinity : plusBas - 6 * MM - PIED;
    if (place >= BLOC_H) {
      page = pdf.getPage(n);
      basBloc = Math.min(plusBas - 6 * MM - BLOC_H, page.getHeight() - MARGE - BLOC_H);
    } else {
      const { width, height } = pdf.getPage(n).getSize();
      page = pdf.addPage([width, height]);
      ajoutee = true;
      basBloc = height - MARGE - 12 * MM - BLOC_H;
    }
    sigX = page.getWidth() - MARGE - SIG_L;
  }

  const encre = rgb(0.106, 0.169, 0.294);
  if (ajoutee) page.drawText(`Signature et authenticité · ${nature}`.slice(0, 110), { x: MARGE, y: page.getHeight() - MARGE - 4 * MM, size: 10, font: gras, color: encre });
  page.drawImage(imgSig, { x: sigX, y: basBloc + BLOC_H - SIG_H, width: SIG_L, height: SIG_H });

  const qrX = marque ? sigX - 4 * MM - QR : MARGE;
  const qrY = basBloc + BLOC_H - QR;
  page.drawImage(imgQr, { x: qrX, y: qrY, width: QR, height: QR });
  const lignes = [
    [gras, `Pièce authentifiable · réf. ${reference}`],
    [police, `Signée par ${signataire} le ${date}`],
    [police, `Vérifier : ${url.replace(/^https?:\/\//, '')}`],
  ];
  const corps = 6.2, interligne = 8;
  lignes.forEach(([f, t], i) => {
    const w = f.widthOfTextAtSize(t, corps);
    const x = marque ? qrX - 2.5 * MM - w : MARGE;
    const y = marque ? qrY + QR / 2 + interligne - i * interligne : qrY - 3 * MM - i * interligne;
    page.drawText(t, { x, y, size: corps, font: f, color: encre });
  });

  pdf.setProducer('Lucie — Institut Ilya Prigogine');
  pdf.setSubject(`${nature} · réf. ${reference}`);
  const sortie = Buffer.from(await pdf.save());

  enregistrerPiece({ reference, nature, objet, personne: null, date: jourIso(maintenant), signataire });
  return { pdf: sortie, reference };
}
