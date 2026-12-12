// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// ─────────────────────────────────────────────────────────────────────────────
// LE RAPPORT DE LA SEMAINE : QUI DOIT FAIRE QUOI. Chaque dimanche soir (heure de Bruxelles), un courriel à la direction adjointe :
// les grands chiffres dans le corps, le rapport mis en page en PDF joint, à imprimer.
//
// Contenu, rangé PAR PERSONNE puis PAR TYPE : les tâches ouvertes du suivi d'équipe ; les échéances de l'échéancier qui tombent dans
// les sept jours qui viennent et celles qui sont en retard (une ligne par type d'échéance, avec ce qu'elle vise). Une échéance sans
// responsable nommé est rangée sous son RÔLE (« Secrétariat », « Direction »…) : c'est ce qui montre ce qui n'est confié à personne.
// Puis « Ce qui attend dans les dossiers » : VA, présences non prises, séances de délibération passées non closes, PAE non revus —
// la lecture de Gestion → Qui fait quoi, écrite une fois (`attenteDossiers` de routes/quiFaitQuoi.js).
//
// Une fois par semaine : `lucie_config` « rapport_hebdo_semaine » garde le dimanche envoyé. Production seulement (la dev redirige
// tous les courriels vers une boîte). Le destinataire : `lucie_config` « rapport_hebdo_destinataires » (identifiants de comptes,
// séparés par des virgules), à défaut les comptes actifs de la direction adjointe. Un essai part vers qui le demande, partout.
// ─────────────────────────────────────────────────────────────────────────────
import db from '../db/index.js';
import { envelopperDocument, optionsPdfPiece } from './document.js';
import { rendrePdf } from '../services/pdf.js';
import { envoyerEmail, templateNotif } from '../services/mailer.js';
import { sectionEcheanceSql } from './perimetreSection.js';
import { anneeActiveEnBase } from '../helpers/annee.js';
import { attenteDossiers } from '../routes/quiFaitQuoi.js';

const essai = (f, d) => { try { return f(); } catch { return d; } };
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fr = d => (d ? `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}/${String(d).slice(0, 4)}` : '—');
const CLE_SEMAINE = 'rapport_hebdo_semaine';

const ROLES = {
  admin: 'Direction', directeur: 'Direction', directeur_adjoint: 'Direction adjointe', secretariat: 'Secrétariat',
  editeur: 'Secrétariat', coordination: 'Coordination', professeur: 'Enseignants', conseiller_qualite: 'Conseil qualité',
};
const nomRole = r => ROLES[r] || (r ? r.charAt(0).toUpperCase() + r.slice(1) : 'Personne');

// Les types de travail, dans l'ordre où ils se lisent.
const TYPES = [
  ['taches', 'Tâches confiées'],
  ['paie', 'Administratif — paie et documents'],
  ['statutaire', 'Administratif — personnel et statuts'],
  ['pedagogique', 'Pédagogique — unités et délibérations'],
  ['qualite', 'Qualité'],
  ['securite', 'Sécurité'],
  ['autre', 'Autres échéances'],
];
const NOM_TYPE = new Map(TYPES);

/** Bruxelles : le jour (AAAA-MM-JJ), l'heure et le jour de la semaine (0 = dimanche). */
function bruxelles(instant = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false, weekday: 'short' })
    .formatToParts(instant).map(x => [x.type, x.value]));
  const jour = `${p.year}-${p.month}-${p.day}`;
  return { jour, heure: Number(p.hour), dow: new Date(`${jour}T12:00:00Z`).getUTCDay() };
}
const plus = (jour, n) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Tout ce que le rapport porte, au jour `jour` (la semaine qui vient = jour+1 → jour+7). */
export function donneesRapport({ jour = bruxelles().jour, annee = null } = {}) {
  annee = annee || essai(() => anneeActiveEnBase(), null);
  const fin = plus(jour, 7);
  const personnes = new Map();   // clé → { nom, ordre, types: Map(type → lignes) }
  const ranger = (cle, nom, ordre, type, ligne) => {
    const p = personnes.get(cle) || { cle, nom, ordre, types: new Map() };
    (p.types.get(type) || p.types.set(type, []).get(type)).push(ligne);
    personnes.set(cle, p);
  };

  // ── Les tâches ouvertes : chaque personne de l'équipage, sinon le responsable, sinon le rôle ──
  const taches = essai(() => db.prepare(`SELECT t.id, t.titre, t.echeance, t.priorite, t.statut, t.responsable_user_id, t.responsable_professeur_id, t.responsable_role,
      (SELECT r.titre FROM reunion r WHERE r.id = t.reunion_id) AS reunion
    FROM tache t WHERE t.statut NOT IN ('fait', 'abandonne', 'abandonnee')`).all(), []);
  const equipage = essai(() => db.prepare('SELECT user_id, professeur_id, role FROM tache_personne WHERE tache_id = ? ORDER BY rang'), null);
  const nomCompte = essai(() => db.prepare('SELECT lucie_nom_compte(nom_complet, email) AS n FROM utilisateur WHERE id = ?'), null);
  const nomProf = essai(() => db.prepare("SELECT UPPER(nom) || ' ' || COALESCE(prenom, '') AS n FROM professeur WHERE id = ?"), null);
  const qui = (uid, pid, role) => uid ? { cle: `u${uid}`, nom: essai(() => nomCompte.get(uid)?.n, null) || `Compte ${uid}`, ordre: 0 }
    : pid ? { cle: `p${pid}`, nom: essai(() => nomProf.get(pid)?.n?.trim(), null) || `Fiche ${pid}`, ordre: 0 }
    : { cle: `r${role || ''}`, nom: role ? `${nomRole(role)} (sans personne nommée)` : 'Sans responsable', ordre: 1 };
  for (const t of taches) {
    const eq = essai(() => equipage.all(t.id), []);
    const gens = eq.length ? eq.map(x => qui(x.user_id, x.professeur_id, x.role)) : [qui(t.responsable_user_id, t.responsable_professeur_id, t.responsable_role)];
    const retard = t.echeance && t.echeance < jour;
    for (const g of gens) ranger(g.cle, g.nom, g.ordre, 'taches', {
      quoi: t.titre, detail: t.reunion ? `Réunion : ${t.reunion}` : null, date: t.echeance, retard,
      etat: retard ? 'en retard' : t.echeance && t.echeance <= fin ? 'cette semaine' : t.echeance ? 'plus tard' : 'sans date',
      priorite: t.priorite === 2 ? 'haute' : t.priorite === 0 ? 'basse' : null,
    });
  }

  // ── Les échéances : en retard, et celles des sept jours qui viennent — une ligne par type d'échéance ──
  const ech = essai(() => db.prepare(`SELECT e.id, e.date_due, e.statut, e.libelle_override, e.responsable_user_id, e.responsable_role,
      ty.libelle, ty.categorie, ${sectionEcheanceSql('e')} AS section
    FROM echeance e JOIN echeance_type ty ON ty.id = e.type_id
    WHERE e.statut IN ('a_faire', 'en_retard') AND (e.date_due < ? OR e.date_due <= ?)
      ${annee ? 'AND (e.annee_scolaire = ? OR e.annee_scolaire IS NULL)' : ''}
    ORDER BY e.date_due`).all(jour, fin, ...(annee ? [annee] : [])), []);
  const groupes = new Map();
  for (const e of ech) {
    const g = qui(e.responsable_user_id, null, e.responsable_user_id ? null : (e.responsable_role || 'admin'));
    const type = NOM_TYPE.has(e.categorie) ? e.categorie : 'autre';
    const k = `${g.cle}|${type}|${e.libelle}`;
    const x = groupes.get(k) || { g, type, libelle: e.libelle, retard: 0, semaine: 0, premiere: e.date_due, sections: new Set(), objets: [] };
    if (e.date_due < jour) x.retard++; else x.semaine++;
    if (e.section) x.sections.add(e.section);
    if (e.libelle_override) x.objets.push(e.libelle_override);
    groupes.set(k, x);
  }
  for (const x of groupes.values()) {
    const n = x.retard + x.semaine;
    const objets = [...new Set(x.objets)];
    ranger(x.g.cle, x.g.nom, x.g.ordre, x.type, {
      quoi: n > 1 ? `${x.libelle} (${n})` : x.libelle,
      detail: [x.sections.size && !objets.length ? [...x.sections].sort().join(', ') : null,
        objets.length ? objets.slice(0, 6).join(' · ') + (objets.length > 6 ? ` · et ${objets.length - 6} autre(s)` : '') : null].filter(Boolean).join(' — ') || null,
      date: x.premiere, retard: x.retard > 0,
      etat: x.retard && x.semaine ? `${x.retard} en retard, ${x.semaine} cette semaine` : x.retard ? (x.retard > 1 ? `${x.retard} en retard` : 'en retard') : 'cette semaine',
    });
  }

  // Les personnes nommées d'abord (par nom), puis les rôles sans personne ; dans chaque personne, les types dans l'ordre.
  const liste = [...personnes.values()].sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, 'fr'))
    .map(p => ({ nom: p.nom, nomme: p.ordre === 0,
      types: TYPES.filter(([t]) => p.types.has(t)).map(([t, libelle]) => ({ type: t, libelle,
        lignes: p.types.get(t).sort((a, b) => (b.retard - a.retard) || String(a.date || '9').localeCompare(String(b.date || '9'))) })) }));

  const attente = annee ? essai(() => attenteDossiers(annee), null) : null;
  const totaux = {
    taches: taches.length, taches_retard: taches.filter(t => t.echeance && t.echeance < jour).length,
    echeances_retard: ech.filter(e => e.date_due < jour).length, echeances_semaine: ech.filter(e => e.date_due >= jour).length,
    sans_personne: ech.filter(e => !e.responsable_user_id).length,
  };
  return { jour, fin, annee, personnes: liste, attente, totaux };
}

const STYLES = `
  .resume { display: flex; gap: 3mm; margin: 2mm 0 5mm; }
  .resume div { flex: 1; border-left: 1mm solid #16406A; padding: 1.5mm 3mm; border-top: .3mm solid #D8DCE4; border-right: .3mm solid #D8DCE4; border-bottom: .3mm solid #D8DCE4; border-radius: 0 2.6mm 2.6mm 0; }
  .resume div.alerte { border-left-color: #9D4A38; }
  .resume b.chiffre-titre { display: block; font-size: 16pt; line-height: 1.1; color: #16406A; }
  .resume span { font-size: 8pt; color: #555; }
  h2.personne-titre { font-size: 13pt; color: #16406A; margin: 6mm 0 1mm; padding-bottom: .8mm; border-bottom: .3mm solid #C9A84C; break-after: avoid; }
  h2.personne-titre small { font-weight: normal; font-size: 8.5pt; color: #666; }
  h3.type { font-weight: bold; color: #333; margin: 2.5mm 0 1mm; text-transform: uppercase; letter-spacing: .03em; break-after: avoid; }
  table.lignes { width: 100%; border-collapse: collapse; margin-bottom: 1mm; }
  table.lignes th { text-align: left; font-weight: bold; font-size: 8pt; color: #555; border-bottom: .3mm solid #999; padding: .8mm 1.5mm; }
  table.lignes td { border-bottom: .2mm solid #E3E6EC; padding: 1mm 1.5mm; vertical-align: top; }
  table.lignes tr { break-inside: avoid; }
  td.case { width: 5mm; } td.case span { display: inline-block; width: 3mm; height: 3mm; border: .3mm solid #555; }
  td.date { width: 20mm; white-space: nowrap; } td.etat { width: 40mm; }
  .retard { color: #9D4A38; font-weight: bold; }
  .detail { color: #666; font-size: 8pt; }
  .prio { color: #B45309; font-size: 8pt; font-weight: bold; }
  .vide { color: #666; font-style: italic; }
  .partie { break-before: page; }
`;

function tableLignes(lignes) {
  return `<table class="lignes"><thead><tr><th></th><th>Quoi</th><th>Pour le</th><th>État</th></tr></thead><tbody>${lignes.map(l => `<tr>
    <td class="case"><span></span></td>
    <td>${esc(l.quoi)}${l.priorite ? ` <span class="prio">priorité ${esc(l.priorite)}</span>` : ''}${l.detail ? `<div class="detail">${esc(l.detail)}</div>` : ''}</td>
    <td class="date">${l.date ? fr(l.date) : '—'}</td>
    <td class="etat${l.retard ? ' retard' : ''}">${esc(l.etat)}</td></tr>`).join('')}</tbody></table>`;
}

function partieAttente(a) {
  if (!a) return '';
  const t = (titre, entetes, lignes) => lignes.length ? `<h3 class="type">${esc(titre)}</h3><table class="lignes"><thead><tr><th></th>${entetes.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    lignes.map(l => `<tr><td class="case"><span></span></td>${l.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
  const va = a.va.filter(v => v.a_valider || v.a_notifier || v.a_eprom || v.en_instruction);
  const blocs = [
    t('Valorisation des acquis', ['Section', 'À valider (direction)', 'À notifier', 'À encoder dans eProm', 'En instruction'],
      va.map(v => [esc(v.section), v.a_valider || '—', v.a_notifier || '—', v.a_eprom || '—', v.en_instruction || '—'])),
    t('Séances de délibération passées, non closes', ['Unité', 'Section', 'Session', 'Date'],
      a.seances.map(s => [`UE ${esc(s.ue_num)}${s.org ? ` · org. ${esc(s.org)}` : ''}`, esc(s.section || '—'), `S${esc(s.session)}`, fr(s.date_seance)])),
    t('Présences non prises (séances passées)', ['Enseignant', 'Section', 'Séances', 'Depuis le'],
      a.presences.slice(0, 40).map(p => [esc(p.enseignant), esc(p.section || '—'), p.n, fr(p.premiere)])),
    t('PAE pas encore revus', ['Section', 'Étudiants'], a.pae.map(p => [esc(p.section), p.n])),
  ].filter(Boolean);
  const reste = a.presences.length > 40 ? `<p class="detail">… et ${a.presences.length - 40} autre(s) enseignant(s) : voir Gestion → Qui fait quoi.</p>` : '';
  return `<div class="partie"><h2 class="personne-titre">Ce qui attend dans les dossiers</h2>${blocs.length ? blocs.join('') + reste : '<p class="vide">Rien n\'attend.</p>'}</div>`;
}

/** Le rapport en HTML, dans l'enveloppe commune des pièces. */
export function documentRapport(d) {
  const T = d.totaux;
  const resume = `<div class="resume">
    <div${T.taches_retard ? ' class="alerte"' : ''}><b class="chiffre-titre">${T.taches}</b><span>tâches ouvertes${T.taches_retard ? ` · ${T.taches_retard} en retard` : ''}</span></div>
    <div><b class="chiffre-titre">${T.echeances_semaine}</b><span>échéances du ${fr(plus(d.jour, 1))} au ${fr(d.fin)}</span></div>
    <div${T.echeances_retard ? ' class="alerte"' : ''}><b class="chiffre-titre">${T.echeances_retard}</b><span>échéances en retard</span></div>
    <div${T.sans_personne ? ' class="alerte"' : ''}><b class="chiffre-titre">${T.sans_personne}</b><span>échéances sans personne nommée</span></div></div>`;
  const corps = d.personnes.length ? d.personnes.map(p => `<h2 class="personne-titre">${esc(p.nom)}${p.nomme ? '' : ' <small>— à confier à une personne</small>'}</h2>${
    p.types.map(t => `<h3 class="type">${esc(t.libelle)}</h3>${tableLignes(t.lignes)}`).join('')}`).join('')
    : '<p class="vide">Aucune tâche ouverte ni échéance cette semaine.</p>';
  const html = `${resume}${corps}${partieAttente(d.attente)}`;
  return envelopperDocument({ html, styles: STYLES, titre: 'Qui doit faire quoi — la semaine',
    entete: { titre: 'Qui doit faire quoi', sous: `Semaine du ${fr(plus(d.jour, 1))} au ${fr(d.fin)}${d.annee ? ` · année ${d.annee}` : ''}` } });
}

export async function pdfRapport(d) {
  const html = documentRapport(d);
  return rendrePdf(html, optionsPdfPiece(html, { pagination: 'toujours' }));
}

function corpsCourriel(d) {
  const T = d.totaux;
  const li = s => `<li style="margin:2px 0">${s}</li>`;
  const corps = `<p>Voici le rapport de la semaine du ${fr(plus(d.jour, 1))} au ${fr(d.fin)}, rangé par personne puis par type de travail. Le rapport complet, à imprimer, est joint en PDF.</p>
    <ul style="padding-left:18px">${[
      li(`<b class="chiffre-titre">${T.taches}</b> tâche(s) ouverte(s) au suivi d'équipe${T.taches_retard ? `, dont <b class="chiffre-titre">${T.taches_retard}</b> en retard` : ''}`),
      li(`<b class="chiffre-titre">${T.echeances_semaine}</b> échéance(s) dans les sept jours qui viennent`),
      li(`<b class="chiffre-titre">${T.echeances_retard}</b> échéance(s) en retard`),
      li(`<b class="chiffre-titre">${T.sans_personne}</b> échéance(s) sans personne nommée : elles sont rangées sous leur rôle, à confier`),
    ].join('')}</ul>`;
  return templateNotif({ titre: 'Qui doit faire quoi cette semaine', corps, lien: '/gestion', lienTexte: 'Ouvrir Qui fait quoi dans Lucie' });
}

/** Les comptes qui reçoivent le rapport. */
export function destinataires() {
  const reglage = essai(() => db.prepare("SELECT valeur FROM lucie_config WHERE cle = 'rapport_hebdo_destinataires'").get()?.valeur, null);
  const ids = String(reglage || '').split(',').map(x => Number(x.trim())).filter(Boolean);
  return essai(() => ids.length
    ? db.prepare(`SELECT id, email FROM utilisateur WHERE COALESCE(actif, 1) = 1 AND email LIKE '%@%' AND id IN (${ids.map(() => '?').join(',')})`).all(...ids)
    : db.prepare("SELECT id, email FROM utilisateur WHERE COALESCE(actif, 1) = 1 AND email LIKE '%@%' AND role = 'directeur_adjoint'").all(), []);
}

/** Envoie le rapport. `a` : liste d'adresses (essai) ; sinon les destinataires réglés. */
export async function envoyerRapport({ a = null } = {}) {
  const d = donneesRapport();
  const pdf = await pdfRapport(d);
  const to = a || destinataires().map(x => x.email);
  if (!to.length) return { ok: false, erreur: 'Aucun destinataire : aucun compte actif de direction adjointe.' };
  const r = await envoyerEmail({ to, subject: `Lucie — qui doit faire quoi, semaine du ${fr(plus(d.jour, 1))}`, html: corpsCourriel(d),
    attachments: [{ filename: `Qui_fait_quoi_semaine_${plus(d.jour, 1)}.pdf`, content: pdf, contentType: 'application/pdf' }] });
  return { ...r, a: to, totaux: d.totaux };
}

/** Le dimanche, à partir de 18 h à Bruxelles : une fois. */
export async function passerRapport() {
  const { jour, heure, dow } = bruxelles();
  if (dow !== 0 || heure < 18) return null;
  const deja = essai(() => db.prepare('SELECT valeur FROM lucie_config WHERE cle = ?').get(CLE_SEMAINE)?.valeur, null);
  if (deja === jour) return null;
  // Marqué AVANT l'envoi : un échec ne se répète pas toutes les demi-heures.
  db.prepare('INSERT INTO lucie_config (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(CLE_SEMAINE, jour);
  const r = await envoyerRapport();
  if (!r.ok) console.error('[rapport de la semaine]', r.erreur || 'échec de l\'envoi');
  return r;
}

export function planifierRapportHebdo() {
  if (process.env.NODE_ENV !== 'production') return;
  const tour = () => passerRapport().catch(e => console.error('[rapport de la semaine]', e.message));
  setTimeout(tour, 90_000).unref?.();
  setInterval(tour, 30 * 60 * 1000).unref?.();
}
