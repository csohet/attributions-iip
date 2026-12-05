// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE RAPPEL DES IMPAYÉS (3.5.923, Charles, 2 décembre 2026 : « envoyer depuis Finances un rappel aux étudiants en dette » ; tranché :
 * en lot et fiche par fiche ; un courriel à l'adresse d'institut avec le montant et le QR de paiement ; un texte proposé, modifiable
 * avant l'envoi). Le montant, le virement et le plan viennent de calculerFrais — en 2026-2027, de l'ancien logiciel. Chaque envoi
 * entre au registre des envois (type `rappel_impayes`).
 */
import db from '../db/index.js';
import { calculerFrais } from '../routes/fraisScolarite.js';
import { envoyerEmail, templateNotif } from '../services/mailer.js';
import { signataire } from './invitationEspace.js';

const eur = n => (Number(n) || 0).toFixed(2).replace('.', ',') + ' €';
const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

export const TEXTE_PROPOSE = `Bonjour {prenom},

Sauf erreur de notre part, il reste {montant} à payer pour vos frais d'inscription de l'année {annee}.

Nous vous remercions de bien vouloir régulariser ce montant par virement, avec la communication structurée ci-dessous (ou en scannant le QR code avec l'application de votre banque). Tant que ce n'est pas fait, vos attestations et documents restent fermés dans votre espace étudiant.

Si vous avez déjà payé ces derniers jours, merci de ne pas tenir compte de ce rappel. Pour toute question, ou pour demander un étalement, adressez-vous au secrétariat.`;

/** Les étudiants qui doivent encore quelque chose pour l'année (section facultative). */
export function redevables(annee, { section = null, ids = null } = {}) {
  let candidats;
  if (ids?.length) candidats = ids.map(Number);
  else {
    let reprise = false; try { reprise = !!db.prepare('SELECT 1 FROM frais_reprise_annee WHERE annee_scolaire = ?').get(annee); } catch { /* */ }
    const set = new Set();
    if (reprise) {
      // Une année reprise : seuls ceux de la liste de l'ancien logiciel, ceux qui ont un plan ou un versement peuvent devoir.
      for (const q of ['SELECT etudiant_id id FROM frais_reprise WHERE annee_scolaire = ? AND du > 0',
        'SELECT etudiant_id id FROM frais_etalement WHERE annee_scolaire = ? AND annule_le IS NULL']) {
        try { db.prepare(q).all(annee).forEach(x => set.add(x.id)); } catch { /* */ }
      }
    } else db.prepare('SELECT DISTINCT etudiant_id id FROM etudiant_inscription WHERE annee_scolaire = ?').all(annee).forEach(x => set.add(x.id));
    candidats = [...set];
  }
  const e = db.prepare("SELECT id, nom, prenom, email_ecole, COALESCE(id_ecampus, matricule_helb) matricule FROM etudiant WHERE id = ?");
  let dernier = null;
  try { dernier = db.prepare("SELECT MAX(envoye_le) d FROM envoi_mail WHERE type_doc = 'rappel_impayes' AND destinataire_id = ? AND statut <> 'echec'"); } catch { /* */ }
  const out = [];
  for (const id of candidats) {
    let f = null; try { f = calculerFrais(id, annee); } catch { f = null; }
    if (!f || !(f.restant > 0.004)) continue;
    if (section && f.section !== section) continue;
    const x = e.get(id) || {};
    out.push({ etudiant_id: id, nom: x.nom, prenom: x.prenom, matricule: x.matricule || '', email: x.email_ecole || null, section: f.section || '',
      restant: f.restant, prochaine: f.etalement?.prochaine ? { date: f.etalement.prochaine.date, reste: f.etalement.prochaine.reste } : null,
      dernier_rappel: dernier ? dernier.get(id)?.d || null : null });
  }
  return out.sort((a, b) => String(a.section).localeCompare(String(b.section)) || String(a.nom).localeCompare(String(b.nom), 'fr'));
}

/** Compose le courriel d'un étudiant (avec le QR en image incorporée). */
async function composer(id, annee, texte) {
  const f = calculerFrais(id, annee);
  if (!f || !(f.restant > 0.004)) return { erreur: 'plus rien à payer' };
  const e = db.prepare('SELECT nom, prenom, email_ecole FROM etudiant WHERE id = ?').get(id) || {};
  if (!e.email_ecole) return { erreur: 'pas d’adresse d’institut' };
  const v = f.virement || {};
  const montant = f.etalement?.prochaine ? f.etalement.prochaine.reste : f.restant;
  const corpsTexte = String(texte || TEXTE_PROPOSE).replace(/\{prenom\}/g, e.prenom || '').replace(/\{montant\}/g, eur(f.restant)).replace(/\{annee\}/g, String(annee).replace('-', '-'));
  let qrPng = null;
  if (v.epc) { try { const QR = (await import('qrcode')).default; qrPng = await QR.toBuffer(v.epc, { errorCorrectionLevel: 'M', margin: 2, width: 220 }); } catch { qrPng = null; } }
  const plan = f.etalement ? `<p><b>Votre plan de paiement :</b><br>${f.etalement.echeances.map(x => `${fr(x.date)} — ${eur(x.montant)} — ${x.payee ? 'versée' : x.en_retard ? `<b>en retard</b> (reste ${eur(x.reste)})` : 'à venir'}`).join('<br>')}</p>` : '';
  const virement = v.communication ? `<table style="margin:12px 0;border-collapse:collapse"><tr>
      ${qrPng ? '<td style="padding-right:14px;vertical-align:top"><img src="cid:qr-paiement" width="150" height="150" alt="QR de paiement"></td>' : ''}
      <td style="vertical-align:top;font:14px Arial,sans-serif">
        <b>Pour payer par virement</b><br>
        ${v.iban ? `Compte : <b>${esc(v.iban)}</b>${v.beneficiaire ? ` — ${esc(v.beneficiaire)}` : ''}<br>` : ''}
        Montant : <b>${eur(montant)}</b>${f.etalement?.prochaine ? ' (prochaine échéance)' : ''}<br>
        Communication : <b>${esc(v.communication)}</b></td></tr></table>` : '';
  const html = templateNotif({ titre: `Rappel : ${eur(f.restant)} à payer`,
    corps: corpsTexte.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') + virement + plan,
    lien: '/', lienTexte: 'Ouvrir mon espace étudiant' });
  return { e, f, html, sujet: `Frais d’inscription ${annee} : rappel de paiement`, attachments: qrPng ? [{ filename: 'qr-paiement.png', content: qrPng, contentType: 'image/png', cid: 'qr-paiement' }] : [] };
}

/** Envoie le rappel aux étudiants nommés. Rend { envoyes, echecs, ecartes }. */
export async function envoyerRappels({ annee, ids, texte, par }) {
  const lot = `rappel-impayes-${Date.now().toString(36)}`;
  const envoyes = [], echecs = [], ecartes = [];
  const sig = signataire(par);
  const texteSigne = `${String(texte || TEXTE_PROPOSE).trim()}\n\n${sig || 'Le secrétariat'}\nInstitut Ilya Prigogine`;
  for (const id of (ids || []).map(Number)) {
    let c; try { c = await composer(id, annee, texteSigne); } catch (x) { c = { erreur: x.message }; }
    if (c.erreur) { ecartes.push({ etudiant_id: id, raison: c.erreur }); continue; }
    const r = await envoyerEmail({ to: c.e.email_ecole, subject: c.sujet, html: c.html, attachments: c.attachments }).catch(x => ({ ok: false, erreur: x.message }));
    const statut = r?.ok === false ? 'echec' : (r?.simule ? 'simule' : 'envoye');
    try {
      db.prepare(`INSERT INTO envoi_mail (lot, type_doc, destinataire_type, destinataire_id, destinataire_nom, email, sujet, statut, erreur, envoye_par, envoye_le, mode)
        VALUES (?, 'rappel_impayes', 'etudiant', ?, ?, ?, ?, ?, ?, ?, datetime('now'), 'courriel')`)
        .run(lot, id, `${String(c.e.nom || '').toUpperCase()} ${c.e.prenom || ''}`.trim(), c.e.email_ecole, c.sujet, statut, r?.erreur || null, par);
    } catch { /* le registre a sa propre forme sur une vieille base */ }
    (statut === 'echec' ? echecs : envoyes).push({ etudiant_id: id, erreur: r?.erreur || null });
  }
  return { envoyes: envoyes.length, echecs, ecartes };
}
