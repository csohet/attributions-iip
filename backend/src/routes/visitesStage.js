// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES VISITES DE STAGE ET LA FICHE DE TRANSPORT — routes (`/api/visites-stage`). Métier : `lib/visitesStage.js`.
 * Le professeur de stage voit et pose ses visites ; le secrétariat, la coordination (ses sections) et la direction
 * celles de tous ; la règle de départ remboursé et le taux se règlent par la direction et le secrétariat (le taux :
 * la direction).
 */
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired, NIVEAU_DIRECTION } from '../middleware/auth.js';
import { envelopperDocument } from '../lib/document.js';
import { enregistrerPiece, blocAuthenticite, STYLE_AUTHENTICITE } from '../lib/authentique.js';
import { nouvelleReference } from '../services/filigrane.js';
import { mentionProduction } from '../lib/contexteRequete.js';
import { nomEcranDuCompte } from '../lib/nom.js';
import { anneeDeTravail } from '../helpers/annee.js';
import {
  migrerVisites, profDuCompte, gere, REGLENT, DEPARTS, REGLES, STATUTS, stageAccessible, stagesASuivre, visites,
  regleDe, taux, ecrireTaux, ecrireRegle, personnesDeStage, adresseDepart, kmPropose, ecrireVisite, supprimerVisite,
  fiche, signer, moisAvecVisites, kmCalcules, calculerVisite,
} from '../lib/visitesStage.js';

try { migrerVisites(); } catch (e) { console.error('[migration] visites de stage :', e.message); }

const r = Router();
const MOIS = /^\d{4}-\d{2}$/;

/** La personne dont on lit la fiche : soi, ou — pour la gestion — celle qu'on désigne. */
function cible(req, res) {
  const demande = Number(req.params.profId || req.query.prof) || null;
  const moi = profDuCompte(req.user.id);
  if (demande && demande !== moi) {
    if (!gere(req.user)) { res.status(403).json({ error: 'Vous ne lisez que votre propre fiche.' }); return null; }
    // La coordination : une personne qui suit au moins un stage de ses sections.
    if (!stagesASuivre(req.user, anneeDeTravail(req), demande).length && !NIVEAU_DIRECTION.includes(req.user.role)
        && !REGLENT.includes(req.user.role)) { res.status(404).json({ error: 'Personne introuvable dans vos sections.' }); return null; }
    return demande;
  }
  if (!moi && !demande) { res.status(409).json({ error: 'Ce compte n’est relié à aucune fiche de professeur.' }); return null; }
  return demande || moi;
}

r.get('/moi', authRequired, (req, res) => {
  const pid = profDuCompte(req.user.id);
  res.json({ professeur_id: pid, relie: !!pid, gestion: gere(req.user), regle_modifiable: REGLENT.includes(req.user.role),
    taux_modifiable: NIVEAU_DIRECTION.includes(req.user.role), direction: NIVEAU_DIRECTION.includes(req.user.role),
    regle: pid ? regleDe(pid) : null, taux: taux(), departs: DEPARTS, regles: REGLES, statuts: STATUTS,
    ecole: db.prepare('SELECT adresse FROM etablissement WHERE id = 1').get()?.adresse || '',
    domicile: pid ? adresseDepart(pid, 'domicile') : '' });
});

r.get('/stages', authRequired, (req, res) => {
  const annee = req.query.annee || anneeDeTravail(req);
  res.json({ annee, stages: stagesASuivre(req.user, annee, req.query.prof) });
});

r.get('/', authRequired, (req, res) => {
  res.json({ visites: visites(req.user, { du: req.query.du, au: req.query.au, profId: req.query.prof }) });
});

r.get('/km', authRequired, async (req, res) => {
  const s = stageAccessible(req.user, req.query.stage);
  if (!s) return res.status(404).json({ error: 'Stage introuvable.' });
  const pid = s.professeur_id || profDuCompte(req.user.id);
  const depart = String(req.query.depart || 'ecole');
  // La distance calculée par la carte, et la dernière tapée pour ce lieu depuis ce départ.
  const c = await kmCalcules(pid, s, depart, req.query.texte).catch(e => ({ km_ar: null, raison: e.message }));
  res.json({ km_ar: kmPropose(pid, s.lieu_id, depart), km_calcule: c.km_ar, raison: c.raison || null });
});

r.post('/', authRequired, async (req, res) => {
  const x = ecrireVisite(req.user, null, req.body || {});
  if (x.error) return res.status(x.code).json({ error: x.error });
  const c = await calculerVisite(x.id).catch(() => null);
  res.json({ ...x, km_calcule: c?.km_ar ?? null });
});
r.put('/taux', authRequired, (req, res) => {
  if (!NIVEAU_DIRECTION.includes(req.user.role)) return res.status(403).json({ error: 'La direction règle le taux.' });
r.put('/:id', authRequired, async (req, res) => {
  const x = ecrireVisite(req.user, req.params.id, req.body || {});
  if (x.error) return res.status(x.code).json({ error: x.error });
  const c = await calculerVisite(x.id).catch(() => null);
  res.json({ ...x, km_calcule: c?.km_ar ?? null });
});
r.delete('/:id', authRequired, (req, res) => {
  const x = supprimerVisite(req.user, req.params.id);
  if (x.error) return res.status(x.code).json({ error: x.error });
  res.json(x);
});

// ── Règles de départ et taux ────────────────────────────────────────────────
r.get('/regles', authRequired, (req, res) => {
  if (!gere(req.user)) return res.status(403).json({ error: 'Réservé au secrétariat, à la coordination et à la direction.' });
  const annee = req.query.annee || anneeDeTravail(req);
  res.json({ annee, personnes: personnesDeStage(req.user, annee), taux: taux(), regles: REGLES });
});
r.put('/regles/:profId', authRequired, (req, res) => {
  if (!REGLENT.includes(req.user.role)) return res.status(403).json({ error: 'La direction ou le secrétariat règle le remboursement.' });
  try {
    const u = db.prepare('SELECT nom_complet, email FROM utilisateur WHERE id = ?').get(req.user.id);
    ecrireRegle(Number(req.params.profId), String(req.body?.regle || ''), req.body?.remarque, nomEcranDuCompte(u?.nom_complet, u?.email));
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
  res.json({ ok: true, taux: ecrireTaux(req.body?.taux) });
});

// ── La fiche de transport ───────────────────────────────────────────────────
r.get('/fiche/:profId/mois', authRequired, (req, res) => {
  const pid = cible(req, res); if (pid == null) return;
  res.json({ mois: moisAvecVisites(pid) });
});
r.get('/fiche/:profId/:mois', authRequired, (req, res) => {
  if (!MOIS.test(req.params.mois)) return res.status(400).json({ error: 'Mois attendu : AAAA-MM.' });
  const pid = cible(req, res); if (pid == null) return;
  res.json(fiche(pid, req.params.mois));
});
r.post('/fiche/:profId/:mois/signer', authRequired, (req, res) => {
  if (!MOIS.test(req.params.mois)) return res.status(400).json({ error: 'Mois attendu : AAAA-MM.' });
  const pid = cible(req, res); if (pid == null) return;
  const x = signer(req.user, pid, req.params.mois, String(req.body?.etape || ''));
  if (x.error) return res.status(x.code).json({ error: x.error });
  res.json(x);
});

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const eur = n => n == null ? '' : n.toLocaleString('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const km = n => n == null ? '—' : n.toLocaleString('fr-BE', { maximumFractionDigits: 1 });
const jma = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const STYLES = `
.asbl{font-family:Calibri,Carlito,Arial,sans-serif;font-size:8.2pt;color:#111;line-height:1.25}
.asbl .tete{border:.3mm solid #111;padding:1mm 2mm;font-size:7.6pt}.asbl .tete b{font-size:10pt;letter-spacing:.08em;margin-right:2mm}
.asbl .tete .bleu{color:#1F5FA8}
.asbl h1{text-align:center;font-size:12pt;margin:1.5mm 0 2mm;letter-spacing:.04em}.asbl h1 small{font-size:9pt;font-weight:400}
.asbl .lb{color:#1F5FA8;font-weight:700}.asbl .ligne{margin:1mm 0}
.asbl .case{display:inline-block;width:2.6mm;height:2.6mm;border:.2mm solid #111;margin:0 .8mm 0 2mm;vertical-align:-.4mm;text-align:center;line-height:2.4mm;font-size:7pt;font-weight:700}
.asbl .concerne{margin:1.5mm 0 0 0;display:flex;gap:2mm}.asbl .concerne .pt{margin:.2mm 0 0 12mm;color:#1F5FA8}.asbl .concerne .pt:before{content:'⇒ ';}
.asbl table.rel{width:100%;border-collapse:collapse;margin-top:2mm}
.asbl table.rel th{border:.25mm solid #111;padding:.8mm;font-size:8pt;text-align:center;vertical-align:middle;background:#fff!important;color:#111!important;text-transform:none!important;letter-spacing:0!important;font-weight:700}
.asbl table.rel td{border:.25mm solid #111;padding:.5mm 1mm;vertical-align:top;font-size:7.8pt}
.asbl table.rel td.n{text-align:right;white-space:nowrap}
.asbl .sous{display:flex;justify-content:flex-end;align-items:center;gap:3mm;margin-top:0}.asbl .sous .tk{border:.25mm solid #111;border-top:0;padding:.8mm 2mm;min-width:40mm}
.asbl .sous .note{color:#1F5FA8;font-size:7.6pt}
.asbl .bas{display:flex;gap:4mm;margin-top:1.5mm}.asbl .cadre{flex:1;border:.3mm solid #111;padding:1.5mm 2mm}
.asbl .cadre .t{text-align:center;font-style:italic;font-weight:700;margin-bottom:1.5mm}
.asbl .sig{width:62mm;display:flex;gap:2mm}.asbl .sig div{flex:1;text-align:center}.asbl .sig .m{font-size:7pt;color:#475569}
.asbl .iban{margin-top:1.2mm;display:flex;align-items:center;gap:2mm}.asbl .iban span.v{border:.25mm solid #111;padding:.8mm 2mm;letter-spacing:.12em;font-family:monospace}
.asbl .fin{margin-top:1.2mm;font-weight:700;font-size:8pt}.asbl .fin u{color:#B91C1C}
.asbl .lucie{margin-top:1mm;font-size:7pt;color:#475569}.asbl .ref{text-align:right;font-size:6.5pt;color:#475569}
.asbl .pied-rel{display:flex;justify-content:space-between;align-items:flex-end;gap:4mm;margin-top:1mm;padding-right:16mm}.asbl .pied-rel .authenticite{margin:0}
${STYLE_AUTHENTICITE}`;

/** LE RELEVÉ DE FRAIS DE PARCOURS DE L'ASBL, rempli des visites faites du mois. */
r.get('/fiche/:profId/:mois/document', authRequired, (req, res) => {
  if (!MOIS.test(req.params.mois)) return res.status(400).json({ error: 'Mois attendu : AAAA-MM.' });
  const pid = cible(req, res); if (pid == null) return;
  const f = fiche(pid, req.params.mois);
  const p = db.prepare('SELECT nom, prenom, iban, compte_titulaire FROM professeur WHERE id = ?').get(pid) || {};
  const sig = e => { const s = f.signatures.find(x => x.etape === e && x.valable);
    return s ? `${esc(s.par_nom)}<br><span class="m">signé dans Lucie le ${esc(String(s.le).slice(0, 10).split('-').reverse().join('/'))}</span>` : '<br><br>'; };
  const raison = l => ['Visite de stage', l.ue_num ? `UE ${l.ue_num}` : '', l.intitule || ''].filter(Boolean).join(' — ');
  const lignes = f.lignes.map(l => `<tr><td>${jma(l.date)}</td><td>${esc(l.depart_adresse)}</td><td>${esc(l.adresse)}</td>
    <td>${esc(l.lieu)}</td><td>${esc(raison(l))}<br><span style="color:#475569">aller-retour</span></td><td>${esc(l.section)}</td><td class="n">${km(l.km_ar)}</td></tr>`);
  while (lignes.length < 4) lignes.push('<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>');
  const fonctions = ['Directeur(rice)', 'Directeur(rice) adjoint(e)', 'Responsable', 'Administratif(ve)', 'Enseignant(e)', 'Etudiant(e)', 'Logisticien(ne)', 'Ouvrier(ère)', 'Externe']
    .map(x => `<span class="case">${x === 'Enseignant(e)' ? '×' : ''}</span>${x}`).join(' ');
  const iban = String(p.iban || '').replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();
  const titulaire = p.compte_titulaire && p.compte_titulaire.trim() ? esc(p.compte_titulaire) : '';
  const mois = new Date(`${f.mois}-15T12:00:00Z`).toLocaleDateString('fr-BE', { month: 'long', year: 'numeric' });
  // LA RÉFÉRENCE ET LE NOM DE CELUI QUI PRODUIT : la pièce part à l'ASBL, hors de Lucie.
  const ref = nouvelleReference();
  enregistrerPiece({ reference: ref, nature: 'Relevé de frais de parcours', objet: `Visites de stage — ${mois}`, personne: f.professeur });
  const corps = `<div class="asbl">
    <div class="tete"><b>ILYA PRIGOGINE ASBL</b> NE 0458 339 252 - <span class="bleu">compta.asbl@helb-prigogine.be</span> - +32 2 349 68 11 / Campus de la Plaine – Bât. HA - bd du Triomphe Accès 2 - CP 220/01 - 1050 BXL</div>
    <h1>Relevé de FRAIS DE PARCOURS - HELB et de l'IIP <small>(PO Ilya Prigogine ASBL)</small></h1>
    <div class="ligne"><span class="lb">Le demandeur : Prénom</span> ${esc(p.prenom || '')} &nbsp; <span class="lb">Nom</span> ${esc(String(p.nom || '').toUpperCase())} &nbsp; <span class="lb">Fonction :</span>${fonctions}</div>
    <div class="concerne"><b>Concerne&nbsp;:</b><div>Indemnité kilométrique couvrant les frais de parcours résultant de déplacements dans le cadre de missions effectués pour les besoins du service. Tout déplacement est préalablement subordonné à l'autorisation de l'Autorité dudit service. Cette autorisation peut être générale notamment dans les cas où le demandeur est appelé à se déplacer régulièrement.<br>L'intervention patronale est limitée :
      <div class="pt">Pour les déplacements aller/retour du lieu de travail vers un lieu de mission et/ou d'un lieu de mission vers un lieu de mission (par ex. : entre 2 lieux de stages ou suite à une prestation au sein de la HE vers un lieu de mission).</div>
      <div class="pt">Pour les déplacements hors de la région bruxelloise le départ/retour peut se faire du domicile.</div>
      <div class="pt">Pour les missions qui sont réalisées en plus de la journée de travail et sur un autre site que ceux de la HELB.</div></div></div>
    <div class="ligne"><b>Moyen de transport :</b> Véhicule motorisé personnel ou bicyclette (est assimilé à la bicyclette un fauteuil roulant ou tout autre moyen de transport léger ou non motorisé). (Site de référence : Via Michelin.be, trajet le plus court)</div>
    <table class="rel"><thead><tr><th style="width:15mm">Date</th><th>Adresse du lieu de départ</th><th>Adresse du lieu d'arrivée</th><th style="width:38mm">Nom de l'entreprise ou autre</th><th style="width:44mm">Raison du déplacement</th><th style="width:30mm">A charge de :<br><span style="font-weight:400;font-size:7pt">le département, le cursus ou l'entité</span></th><th style="width:14mm">Km</th></tr></thead>
    <tbody>${lignes.join('')}</tbody></table>
    <div class="sous"><span class="note">Le montant de l'indemnité kilométrique est revu régulièrement.</span><span class="tk">Total Km &nbsp; <b>${km(f.km)}</b></span></div>
    <div class="bas"><div class="cadre"><div class="t">Cadre réservé au Service Finances &amp; Comptabilité</div>
      Calcul de l'intervention patronale : ................................ Km à ........................ EUR/Km = ................................ EUR</div>
      <div class="sig"><div><span class="lb">Pour accord de l'Autorité,</span><br><span class="m">Date et signature</span><br>${sig('direction')}</div>
        <div><span class="lb">Le demandeur,</span><br><span class="m">Date et signature</span><br>${sig('personne')}</div></div></div>
    <div class="iban"><b>Coordonnées bancaires du <span class="lb">demandeur</span> :</b> <span class="v">${esc(iban) || 'BE'}</span></div>
    <div class="ligne">Nom du titulaire du compte si différent du demandeur : ${titulaire || '....................................................................'}</div>
    ${f.problemes.length ? `<div class="lucie"><b>À compléter :</b> ${esc(f.problemes.join(' ; '))}.</div>` : ''}
    <div class="fin">Relevé recevable si dûment complété, daté et conjointement signé par l'Autorité et le demandeur. Celui-ci porte sur l'année civile et doit être introduit pour le 31 janvier de l'année n+1 <u>au plus tard</u>.</div>
    <div class="pied-rel"><div class="lucie">Relevé ${/^[aeiouo]/i.test(mois) ? "d'" : 'de '}${esc(mois)} — visites de stage marquées « faites » dans Lucie ; kilomètres de l'aller-retour.<br>
      ${esc(mentionProduction())} · réf. ${esc(ref)} · <b>P-30</b> · modèle SFC_na_2026-11-27</div>${blocAuthenticite(ref)}</div></div>`;
  res.json({ html: envelopperDocument({ html: corps, titre: `Relevé de frais de parcours — ${f.professeur} — ${f.mois}`, styles: STYLES,
    orientation: 'paysage', avecPied: false, entete: false }),
    titre: `Relevé de frais de parcours — ${f.professeur}`, nom_fichier: `P-30_Releve_frais_parcours_${f.professeur.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\W+/g, '_')}_${f.mois}.pdf` });
});

export default r;
