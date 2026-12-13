// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) /api/ecrits — Documentation → Mes écrits. Le personnel administratif rédige ses courriers, notes, circulaires et
   procédures ; chacun voit les siens, la direction tous. Rien ne s'efface de ce qui est sorti : un écrit se RETIRE de la
   liste, ses sorties restent (`ecrit_sortie`, en ajout seul). */
import express, { Router } from 'express';
const express_json_large = express.json({ limit: '15mb' });
import db from '../db/index.js';
import { authRequired } from '../middleware/auth.js';
import { assainir } from '../lib/texteCorpus.js';
import { calculerBloc, remplirBlocs } from '../lib/blocsLucie.js';
import { identiteEtablissement } from './config.js';
import { piedBalisage } from '../lib/document.js';
import { logoCourant } from '../lib/identite.js';
import { stylesFeuille } from '../lib/ecrits.js';
import { nomEcranDuCompte } from '../lib/nom.js';
import { MODELES, migrerEcrits, peutEcrire, estDirection, champsInitiaux, contenuInitial, composerEcrit, noterSortie, ecritEnWord,
  estLeDirecteur, estSignataire, signataireDe, imageSignature, signatureEffective, empreinteEcrit, lienReponse, TYPES_COURRIER, blocageSortie } from '../lib/ecrits.js';

migrerEcrits(db);
const r = Router();

/* LE CARNET D'ADRESSES EST COMMUN : toute l'équipe administrative et les coordinations le lisent et l'enrichissent. Les
   écrits eux-mêmes restent au personnel administratif. */
const ROLES_CARNET = ['coordination'];
const garde = (req, res, next) => (peutEcrire(req.user) || (ROLES_CARNET.includes(req.user?.role) && req.path.startsWith('/carnet')) ? next()
  : res.status(403).json({ error: 'Mes écrits sont réservés au personnel administratif.' }));
r.use(authRequired, garde);

/* Un écrit se lit par son auteur, et par la direction. 404 pour les autres : « interdit » dirait qu'il existe. */
function ecritDe(req) {
  const e = db.prepare('SELECT * FROM ecrit WHERE id = ? AND retire_le IS NULL').get(req.params.id);
  if (!e) return null;
  if (e.auteur_id !== req.user.id && !estDirection(req.user)) return null;
  return e;
}
const nomDe = u => db.prepare('SELECT nom_complet FROM utilisateur WHERE id = ?').get(u?.id)?.nom_complet || u?.email || null;

r.get('/modeles', (req, res) => res.json(Object.entries(MODELES).map(([cle, m]) => ({ cle, libelle: m.libelle }))));
r.get('/types-courrier', (req, res) => res.json(Object.entries(TYPES_COURRIER).map(([cle, t]) => ({ cle, ...t }))));

/* ── LES DESTINATAIRES ────────────────────────────────────────────────────────────────────────────────────────────
   Quatre sources : les personnes de Lucie (personnel, étudiants, lieux de stage), le carnet d'adresses de chacun (à la main
   ou importé d'Outlook), et les publics des textes (pour une note ou une circulaire à plusieurs). L'adresse postale d'une
   personne de Lucie ne sort que pour la direction et le secrétariat ; les autres reçoivent le nom et l'adresse d'école. */
db.exec(`CREATE TABLE IF NOT EXISTS ecrit_contact (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    proprietaire_id INTEGER NOT NULL,
    nom TEXT NOT NULL,
    organisation TEXT,
    adresse TEXT,
    email TEXT,
    source TEXT NOT NULL DEFAULT 'main',
    cree_le TEXT DEFAULT (datetime('now')))`);
for (const c of ['civilite TEXT', 'nom_famille TEXT', 'prenom TEXT', 'cree_par_nom TEXT', 'modifie_le TEXT']) { try { db.exec(`ALTER TABLE ecrit_contact ADD COLUMN ${c}`); } catch { /* déjà là */ } }
/* La civilité et le nom de famille servent la formule d'appel (« Chère Madame Dupont, ») et la salutation. */
const civiliteDe = sexe => ({ F: 'Madame', M: 'Monsieur' })[String(sexe || '').trim().toUpperCase()] || '';
const capitale = n => String(n || '').trim().toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const civiliteLue = t => (/^(mme|madame|mlle|mademoiselle|female|femme|f)\b\.?$/i.test(String(t || '').trim()) ? 'Madame'
  : /^(m|mr|monsieur|male|homme)\b\.?$/i.test(String(t || '').trim()) ? 'Monsieur' : '');
const VOIT_ADRESSES = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur'];
const lignesAdresse = (...l) => l.map(x => String(x || '').trim()).filter(Boolean).join('\n');
const essayer = f => { try { return f(); } catch { return []; } };

r.get('/destinataires', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json([]);
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const adr = VOIT_ADRESSES.includes(req.user.role);
  const out = [];
  essayer(() => db.prepare(`SELECT id, nom, prenom, sexe, adresse_mail, adresse_rue, code_postal, commune FROM professeur
      WHERE (nom || ' ' || COALESCE(prenom, '')) LIKE ? OR (COALESCE(prenom, '') || ' ' || nom) LIKE ? ORDER BY nom LIMIT 8`).all(like, like))
    .forEach(p => out.push({ source: 'Personnel', type: 'professeur', id: p.id, nom: [p.prenom, String(p.nom || '').toUpperCase()].filter(Boolean).join(' '),
      adresse: adr ? lignesAdresse(p.adresse_rue, [p.code_postal, p.commune].filter(Boolean).join(' ')) : '', email: p.adresse_mail || '',
      civilite: civiliteDe(p.sexe), nom_famille: capitale(p.nom) }));
  /* LES COMPTES DE LUCIE (secrétariat, direction… sans fiche de professeur) : le nom et l'adresse du compte. */
  const dejaMail = new Set(out.map(x => String(x.email || '').toLowerCase()).filter(Boolean));
  essayer(() => db.prepare(`SELECT id, nom_complet, email FROM utilisateur WHERE COALESCE(actif, 1) = 1 AND (nom_complet LIKE ? OR email LIKE ?)
      ORDER BY nom_complet LIMIT 8`).all(like, like))
    .filter(u => u.email && !dejaMail.has(String(u.email).toLowerCase()))
    .forEach(u => out.push({ source: 'Compte Lucie', nom: u.nom_complet || u.email, adresse: '', email: u.email, civilite: '', nom_famille: '' }));
  essayer(() => db.prepare(`SELECT id, nom, prenom, sexe, email_ecole, adresse, cp, localite FROM etudiant
      WHERE COALESCE(actif, 1) = 1 AND ((nom || ' ' || COALESCE(prenom, '')) LIKE ? OR (COALESCE(prenom, '') || ' ' || nom) LIKE ?) ORDER BY nom LIMIT 8`).all(like, like))
    .forEach(e => out.push({ source: 'Étudiant', type: 'etudiant', id: e.id, nom: [e.prenom, String(e.nom || '').toUpperCase()].filter(Boolean).join(' '),
      adresse: adr ? lignesAdresse(e.adresse, [e.cp, e.localite].filter(Boolean).join(' ')) : '', email: e.email_ecole || '',
      civilite: civiliteDe(e.sexe), nom_famille: capitale(e.nom) }));
  essayer(() => db.prepare(`SELECT nom, service, adresse, cp, localite, contact_nom, contact_email FROM stage_lieu
      WHERE COALESCE(actif, 1) = 1 AND (nom LIKE ? OR COALESCE(contact_nom, '') LIKE ?) ORDER BY nom LIMIT 8`).all(like, like))
    .forEach(l => out.push({ source: 'Lieu de stage', nom: lignesAdresse(l.contact_nom, l.nom, l.service),
      adresse: lignesAdresse(l.adresse, [l.cp, l.localite].filter(Boolean).join(' ')), email: l.contact_email || '' }));
  essayer(() => db.prepare(`SELECT * FROM ecrit_contact WHERE (nom LIKE ? OR COALESCE(organisation, '') LIKE ? OR COALESCE(email, '') LIKE ?)
      ORDER BY nom LIMIT 12`).all(like, like, like))
    .forEach(c => out.push({ source: 'Carnet', id: c.id, nom: lignesAdresse(c.civilite ? `${c.civilite} ${c.nom}` : c.nom, c.organisation), adresse: c.adresse || '', email: c.email || '',
      civilite: c.civilite || '', nom_famille: c.nom_famille || '' }));
  res.json(out);
});

/* CE QUI EST PARTI : messages au personnel, messages aux étudiants, écrits sortis — un registre lu, rien de recopié. Chacun voit
   ce qu'il a envoyé ; la direction voit tout. */
r.get('/parti', (req, res) => {
  const tous = estDirection(req.user);
  const moi = req.user.id;
  const out = [];
  essayer(() => db.prepare(`SELECT c.id, c.titre, c.envoye_le le, c.cree_par auteur, c.resume_cible cible,
      (SELECT COUNT(*) FROM communication_destinataire d WHERE d.communication_id = c.id) n,
      (SELECT COUNT(*) FROM communication_destinataire d WHERE d.communication_id = c.id AND d.lu_le IS NOT NULL) lus
    FROM communication c WHERE c.envoye_le IS NOT NULL AND c.retire_le IS NULL ${tous ? '' : 'AND c.cree_par_id = ?'}
    ORDER BY c.envoye_le DESC LIMIT 200`).all(...(tous ? [] : [moi])))
    .forEach(x => out.push({ sorte: 'personnel', id: x.id, titre: x.titre, le: x.le, auteur: x.auteur, cible: x.cible || '', n: x.n, lus: x.lus }));
  essayer(() => db.prepare(`SELECT m.id, m.objet titre, m.envoye_le le, m.auteur_nom auteur, m.resume cible,
      (SELECT COUNT(*) FROM message_etudiant_dest d WHERE d.message_id = m.id) n,
      (SELECT COUNT(*) FROM message_etudiant_dest d WHERE d.message_id = m.id AND d.lu_le IS NOT NULL) lus
    FROM message_etudiant m WHERE m.retire_le IS NULL ${tous ? '' : 'AND m.auteur_id = ?'} ORDER BY m.envoye_le DESC LIMIT 200`).all(...(tous ? [] : [moi])))
    .forEach(x => out.push({ sorte: 'etudiants', id: x.id, titre: x.titre, le: x.le, auteur: x.auteur, cible: x.cible || '', n: x.n, lus: x.lus }));
  essayer(() => db.prepare(`SELECT s.ecrit_id id, e.titre, s.le, s.par_nom auteur, s.sortie, e.modele, e.champs
    FROM ecrit_sortie s JOIN ecrit e ON e.id = s.ecrit_id WHERE e.retire_le IS NULL ${tous ? '' : 'AND e.auteur_id = ?'}
    ORDER BY s.le DESC LIMIT 200`).all(...(tous ? [] : [moi])))
    .forEach(x => { const c = JSON.parse(x.champs || '{}');
      out.push({ sorte: 'ecrit', id: x.id, titre: x.titre || c.objet || '', le: x.le, auteur: x.auteur, modele: x.modele, sortie: x.sortie,
        reference: c.reference || '', cible: String(c.destinataire || c.public || '').split('\n')[0] }); });
  out.sort((a, b) => String(b.le || '').localeCompare(String(a.le || '')));
  res.json(out.slice(0, 300));
});

r.get('/publics', (req, res) => {
  const l = ['Tout le personnel', 'Les enseignants', 'Le secrétariat', 'Les coordinations', 'La direction', 'Tous les étudiants'];
  for (const s of essayer(() => db.prepare('SELECT code, libelle FROM section ORDER BY libelle').all())) {
    const nom = s.libelle || s.code;
    l.push(`Les enseignants de la section ${nom}`, `Les étudiants de la section ${nom}`);
  }
  res.json(l);
});

/* LES PERSONNES D'UN PUBLIC, pour l'envoi : chacune avec son adresse, cochée ou décochée ensuite à l'écran. Le personnel par
   son compte de Lucie ; les enseignants par leur fiche (attributions de l'année) ; les étudiants par leur adresse d'institut
   (inscrits de l'année, section de rattachement). */
r.get('/publics/membres', async (req, res) => {
  const pub = String(req.query.public || '').trim();
  const un = f => { try { return f(); } catch { return null; } };
  const annee = un(() => db.prepare("SELECT valeur FROM lucie_config WHERE cle = 'annee_active'").get()?.valeur)
    || un(() => db.prepare('SELECT code FROM annee_scolaire WHERE active = 1').get()?.code);
  const comptes = roles => essayer(() => db.prepare(`SELECT id, nom_complet, email FROM utilisateur WHERE COALESCE(actif, 1) = 1
      AND email IS NOT NULL AND email <> ''${roles ? ` AND role IN (${roles.map(() => '?').join(',')})` : " AND role <> 'professeur'"}`).all(...(roles || [])), [])
    .map(u => ({ nom: nomEcranDuCompte(u.nom_complet, u.email), email: u.email }));
  const section = nom => un(() => db.prepare('SELECT code FROM section WHERE libelle = ? OR code = ?').get(nom, nom)?.code);
  const profs = code => essayer(() => db.prepare(`SELECT DISTINCT p.id, p.nom, p.prenom, p.adresse_mail email FROM attribution a JOIN professeur p ON p.id = a.professeur_id
      WHERE a.annee_scolaire = ? AND COALESCE(a.en_conge, 0) = 0 ${code ? 'AND a.section = ?' : ''}`).all(...[annee, code].filter(x => x != null)), [])
    .map(p => ({ nom: `${String(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim(), email: p.email || '', type: 'professeur', id: p.id }));
  const etudiants = async code => {
    let ids;
    if (code) { const { etudiantsDeSection } = await import('../lib/invitationEspace.js'); ids = await etudiantsDeSection(code, annee); }
    else ids = essayer(() => db.prepare(`SELECT DISTINCT i.etudiant_id id FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
        WHERE i.annee_scolaire = ? AND COALESCE(e.actif, 1) = 1`).all(annee).map(x => x.id), []);
    const q = db.prepare('SELECT id, nom, prenom, email_ecole FROM etudiant WHERE id = ?');
    return ids.map(id => un(() => q.get(id))).filter(Boolean)
      .map(e => ({ nom: `${String(e.nom || '').toUpperCase()} ${e.prenom || ''}`.trim(), email: e.email_ecole || '', type: 'etudiant', id: e.id }));
  };
  let l = [];
  if (pub === 'Tout le personnel') l = comptes(null);
  else if (pub === 'Le secrétariat') l = comptes(['secretariat', 'editeur']);
  else if (pub === 'Les coordinations') l = comptes(['coordination']);
  else if (pub === 'La direction') l = comptes(['admin', 'directeur', 'directeur_adjoint']);
  else if (pub === 'Les enseignants') l = profs(null);
  else if (pub === 'Tous les étudiants') l = await etudiants(null);
  else if (pub.startsWith('Les enseignants de la section ')) { const c = section(pub.slice(30)); l = c ? profs(c) : []; }
  else if (pub.startsWith('Les étudiants de la section ')) { const c = section(pub.slice(28)); l = c ? await etudiants(c) : []; }
  else return res.json({ public: false, membres: [] });
  const vus = new Set();
  l = l.filter(x => { const k = (x.email || `${x.type}:${x.id}`).toLowerCase(); if (vus.has(k)) return false; vus.add(k); return true; })
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  res.json({ public: true, membres: l });
});

/* LE CARNET COMMUN. Un contact est complet ou n'entre pas : prénom, nom, institution et adresse électronique. L'adresse
   postale et la civilité sont facultatives. Les contacts d'avant (incomplets) restent visibles et se complètent. */
const COURRIEL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function contactValide(b) {
  const t = (k, n = 200) => String(b?.[k] || '').trim().slice(0, n);
  const c = { prenom: t('prenom'), nom_famille: t('nom_famille'), organisation: t('organisation'), email: t('email').toLowerCase(),
    adresse: t('adresse', 1000) || null, civilite: ['Madame', 'Monsieur'].includes(b?.civilite) ? b.civilite : null };
  const manque = [!c.prenom && 'le prénom', !c.nom_famille && 'le nom', !c.organisation && 'l’institution', !c.email && 'l’adresse électronique'].filter(Boolean);
  if (manque.length) return { erreur: `Contact incomplet : il manque ${manque.join(', ')}.` };
  if (!COURRIEL.test(c.email)) return { erreur: 'L’adresse électronique n’est pas valide.' };
  return { c: { ...c, nom: `${c.prenom} ${c.nom_famille}` } };
}
const peutRetirer = (req, contact) => contact && (contact.proprietaire_id === req.user.id || estDirection(req.user));
r.get('/carnet', (req, res) => res.json(db.prepare(`SELECT id, nom, prenom, nom_famille, organisation, adresse, email, source, civilite, cree_par_nom, proprietaire_id,
    (prenom IS NOT NULL AND prenom <> '' AND nom_famille IS NOT NULL AND nom_famille <> '' AND organisation IS NOT NULL AND organisation <> ''
     AND email IS NOT NULL AND email <> '') AS complet
  FROM ecrit_contact ORDER BY COALESCE(nom_famille, nom), prenom`).all()
  .map(x => ({ ...x, complet: !!x.complet, retirable: x.proprietaire_id === req.user.id || estDirection(req.user) }))));
r.post('/carnet', (req, res) => {
  const v = contactValide(req.body);
  if (v.erreur) return res.status(400).json({ error: v.erreur });
  const deja = db.prepare('SELECT id, nom FROM ecrit_contact WHERE lower(email) = ?').get(v.c.email);
  if (deja) return res.status(409).json({ error: `Cette adresse est déjà au carnet (${deja.nom}).`, id: deja.id });
  const info = db.prepare(`INSERT INTO ecrit_contact (proprietaire_id, nom, prenom, nom_famille, organisation, adresse, email, source, civilite, cree_par_nom)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(req.user.id, v.c.nom, v.c.prenom, v.c.nom_famille, v.c.organisation, v.c.adresse, v.c.email, 'main', v.c.civilite, nomDe(req.user));
  res.status(201).json({ id: info.lastInsertRowid });
});
/* Compléter ou corriger un contact : toute l'équipe le peut, le carnet est commun. */
r.put('/carnet/:cid', (req, res) => {
  const v = contactValide(req.body);
  if (v.erreur) return res.status(400).json({ error: v.erreur });
  if (!db.prepare('SELECT 1 FROM ecrit_contact WHERE id = ?').get(req.params.cid)) return res.status(404).json({ error: 'Contact introuvable.' });
  const deja = db.prepare('SELECT id, nom FROM ecrit_contact WHERE lower(email) = ? AND id <> ?').get(v.c.email, req.params.cid);
  if (deja) return res.status(409).json({ error: `Cette adresse est déjà au carnet (${deja.nom}).` });
  db.prepare(`UPDATE ecrit_contact SET nom = ?, prenom = ?, nom_famille = ?, organisation = ?, adresse = ?, email = ?, civilite = ?, modifie_le = datetime('now') WHERE id = ?`)
    .run(v.c.nom, v.c.prenom, v.c.nom_famille, v.c.organisation, v.c.adresse, v.c.email, v.c.civilite, req.params.cid);
  res.json({ ok: true });
});
/* Retirer : celui qui a ajouté le contact, ou la direction. */
r.delete('/carnet/:cid', (req, res) => {
  const c = db.prepare('SELECT id, proprietaire_id FROM ecrit_contact WHERE id = ?').get(req.params.cid);
  if (!peutRetirer(req, c)) return res.status(403).json({ error: 'Seule la personne qui a ajouté ce contact, ou la direction, peut le retirer.' });
  db.prepare('DELETE FROM ecrit_contact WHERE id = ?').run(c.id);
  res.json({ ok: true });
});

/* L'EXPORT DES CONTACTS D'OUTLOOK (CSV, français ou anglais) : les colonnes se reconnaissent à leur intitulé. Un contact déjà
   au carnet (même nom et même adresse électronique) n'entre pas deux fois. `ecrire` absent : on compte seulement. */
export function lireCsv(texte) {
  const t = String(texte || '').replace(/^﻿/, '');
  const premiere = t.split(/\r?\n/)[0] || '';
  const sep = (premiere.match(/;/g) || []).length > (premiere.match(/,/g) || []).length ? ';' : (premiere.includes('\t') ? '\t' : ',');
  const lignes = []; let ligne = [], champ = '', guil = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (guil) { if (ch === '"') { if (t[i + 1] === '"') { champ += '"'; i++; } else guil = false; } else champ += ch; continue; }
    if (ch === '"') guil = true;
    else if (ch === sep) { ligne.push(champ); champ = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; ligne.push(champ); lignes.push(ligne); ligne = []; champ = ''; }
    else champ += ch;
  }
  if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return lignes.filter(l => l.some(x => x.trim()));
}
const COLONNES = {
  prenom: /^(first name|prénom|prenom)$/i, nom: /^(last name|nom)$/i, complet: /^(name|nom complet|display name|nom complet affiché)$/i,
  societe: /^(company|société|societe|entreprise)$/i, email: /^(e-?mail( address)?|adresse de messagerie|adresse e-?mail|courrier électronique)$/i,
  rue: /^(business street|rue \(bureau\)|rue \(professionnelle\)|adresse \(bureau\))$/i, ville: /^(business city|ville \(bureau\)|ville \(professionnelle\))$/i,
  cp: /^(business postal code|code postal \(bureau\)|code postal \(professionnel\))$/i, pays: /^(business country\/region|pays\/région \(bureau\)|pays \(bureau\))$/i,
  titre: /^(title|titre|civilité|civilite)$/i, sexe: /^(gender|sexe)$/i,
  rueP: /^(home street|rue \(domicile\))$/i, villeP: /^(home city|ville \(domicile\))$/i, cpP: /^(home postal code|code postal \(domicile\))$/i,
};
r.post('/carnet/outlook', express_json_large, (req, res) => {
  const lignes = lireCsv(req.body?.csv);
  if (lignes.length < 2) return res.status(400).json({ error: 'Le fichier ne contient aucun contact : il faut l’export « valeurs séparées par des virgules » d’Outlook.' });
  const tete = lignes[0].map(x => x.trim());
  const col = {}; for (const [k, re] of Object.entries(COLONNES)) { const i = tete.findIndex(h => re.test(h)); if (i >= 0) col[k] = i; }
  if (col.nom == null && col.complet == null && col.email == null) return res.status(400).json({ error: 'Colonnes introuvables : ni nom, ni adresse électronique. Exportez les contacts d’Outlook au format CSV.' });
  const v = (l, k) => (col[k] != null ? String(l[col[k]] || '').trim() : '');
  /* Le carnet est commun : un doublon est une adresse électronique déjà connue, quel que soit qui l'a ajoutée. */
  const existants = new Set(db.prepare('SELECT lower(email) k FROM ecrit_contact WHERE email IS NOT NULL').all().map(x => x.k));
  const nouveaux = []; let doublons = 0, incomplets = 0;
  for (const l of lignes.slice(1)) {
    const nom = [v(l, 'prenom'), v(l, 'nom')].filter(Boolean).join(' ') || v(l, 'complet') || v(l, 'email');
    if (!nom) continue;
    const email = v(l, 'email').toLowerCase();
    /* Complet ou rien : prénom, nom, institution, adresse électronique valide. */
    if (!v(l, 'prenom') || !v(l, 'nom') || !v(l, 'societe') || !COURRIEL.test(email)) { incomplets++; continue; }
    const k = email;
    if (existants.has(k)) { doublons++; continue; }
    existants.add(k);
    const rue = v(l, 'rue') || v(l, 'rueP'), cp = v(l, 'cp') || v(l, 'cpP'), ville = v(l, 'ville') || v(l, 'villeP');
    nouveaux.push({ nom: nom.slice(0, 200), prenom: v(l, 'prenom').slice(0, 200), organisation: v(l, 'societe') || null, email: email || null,
      civilite: civiliteLue(v(l, 'titre')) || civiliteLue(v(l, 'sexe')) || null, nom_famille: v(l, 'nom') || nom.split(/\s+/).slice(-1)[0],
      adresse: lignesAdresse(rue, [cp, ville].filter(Boolean).join(' '), v(l, 'pays') && !/belgi/i.test(v(l, 'pays')) ? v(l, 'pays') : '') || null });
  }
  if (req.body?.ecrire) {
    const ins = db.prepare('INSERT INTO ecrit_contact (proprietaire_id, nom, prenom, organisation, adresse, email, source, civilite, nom_famille, cree_par_nom) VALUES (?,?,?,?,?,?,?,?,?,?)');
    const qui = nomDe(req.user);
    db.transaction(() => { for (const c of nouveaux) ins.run(req.user.id, c.nom, c.prenom, c.organisation, c.adresse, c.email, 'outlook', c.civilite, c.nom_famille, qui); })();
  }
  res.json({ nouveaux: nouveaux.length, doublons, incomplets, apercu: nouveaux.slice(0, 5), ecrit: !!req.body?.ecrire });
});

/* TOUT ÉCRIT RESTE DANS LUCIE ET SE RETROUVE : par sa référence, son objet, son destinataire, son auteur ou un mot du texte. */
r.get('/', (req, res) => {
  const tous = estDirection(req.user);
  const mot = String(req.query.q || '').trim().replace(/[%_]/g, '');
  const q = mot.length >= 2 ? `%${mot}%` : null;
  const l = db.prepare(`SELECT e.id, e.modele, e.titre, e.champs, e.contenu, e.valide_par_id, e.valide_par_nom, e.valide_le, e.valide_empreinte,
      e.statut, e.corpus_cle, e.auteur_id, e.auteur_nom, e.cree_le, e.modifie_le,
      (SELECT COUNT(*) FROM ecrit_sortie s WHERE s.ecrit_id = e.id) sorties,
      (SELECT MAX(le) FROM ecrit_sortie s WHERE s.ecrit_id = e.id) derniere_sortie
    FROM ecrit e WHERE e.retire_le IS NULL ${tous ? '' : 'AND e.auteur_id = ?'}
      ${q ? `AND (e.titre LIKE ? OR e.champs LIKE ? OR e.contenu LIKE ? OR e.auteur_nom LIKE ?)` : ''}
    ORDER BY e.modifie_le DESC LIMIT 2000`).all(...(tous ? [] : [req.user.id]), ...(q ? [q, q, q, q] : []));
  res.json(l.map(x => { const c = JSON.parse(x.champs || '{}');
    const t = TYPES_COURRIER[c.type_courrier];
    const aValider = x.modele === 'courrier' && t?.emetteur === 'direction' && !signatureEffective(x).direction;
    for (const k of ['champs', 'contenu', 'valide_empreinte']) delete x[k];
    return { ...x, destinataire: c.destinataire || c.public || '', reference: c.reference || '', mien: x.auteur_id === req.user.id,
      type_courrier: t?.libelle || null, emetteur: t?.emetteur || null, a_valider: aValider }; }));
});

r.post('/', (req, res) => {
  const modele = String(req.body?.modele || '');
  if (!MODELES[modele]) return res.status(400).json({ error: 'Modèle inconnu.' });
  let champs = champsInitiaux(modele, req.user);
  let contenu = contenuInitial(modele);
  let titre = '';
  /* Partir d'un écrit existant : on reprend son texte et ses champs, avec une référence et une date nouvelles. */
  if (req.body?.depuis) {
    req.params.id = req.body.depuis;
    const src = ecritDe(req);
    if (!src) return res.status(404).json({ error: 'Écrit introuvable.' });
    if (src.modele !== modele) return res.status(400).json({ error: 'L’écrit repris n’est pas du même modèle.' });
    champs = { ...JSON.parse(src.champs || '{}'), date: champs.date, reference: champs.reference };
    contenu = src.contenu; titre = `${src.titre} (copie)`;
  }
  const info = db.prepare('INSERT INTO ecrit (modele, titre, champs, contenu, auteur_id, auteur_nom) VALUES (?,?,?,?,?,?)')
    .run(modele, titre, JSON.stringify(champs), contenu, req.user.id, nomDe(req.user));
  res.status(201).json({ id: info.lastInsertRowid });
});

/* ── MA SIGNATURE (Mon compte) : importée (PNG, JPG) ou tracée à la main. Pour le directeur et la direction adjointe. ── */
r.get('/ma-signature', (req, res) => {
  const sig = signataireDe(req.user);
  if (!sig) return res.json({ peut: false });
  const row = db.prepare('SELECT image, source, qualite, modifie_le FROM utilisateur_signature WHERE utilisateur_id = ?').get(req.user.id) || {};
  res.json({ peut: true, nom: sig.nom, qualite: sig.qualite, image: row.image || null, source: row.source || null, modifie_le: row.modifie_le || null,
    defaut_etablissement: sig.directeur && !row.image });
});
r.put('/ma-signature', express_json_large, (req, res) => {
  if (!signataireDe(req.user)) return res.status(403).json({ error: 'Seuls le directeur et la direction adjointe déposent une signature.' });
  const image = String(req.body?.image || '');
  const ex = db.prepare('SELECT image FROM utilisateur_signature WHERE utilisateur_id = ?').get(req.user.id);
  const qualite = String(req.body?.qualite ?? '').trim().slice(0, 80) || null;
  if (!image && !ex) return res.status(400).json({ error: 'Aucune signature : importez une image ou tracez-la.' });
  if (image && !/^data:image\/(png|jpe?g);base64,[A-Za-z0-9+/=]+$/.test(image)) return res.status(400).json({ error: 'Image PNG ou JPG attendue.' });
  if (image.length > 1_500_000) return res.status(400).json({ error: 'Image trop lourde (1 Mo au plus).' });
  const source = ['import', 'manuscrit'].includes(req.body?.source) ? req.body.source : 'import';
  if (ex) db.prepare(`UPDATE utilisateur_signature SET image = COALESCE(?, image), source = CASE WHEN ? IS NULL THEN source ELSE ? END, qualite = ?, modifie_le = datetime('now') WHERE utilisateur_id = ?`)
    .run(image || null, image || null, source, qualite, req.user.id);
  else db.prepare('INSERT INTO utilisateur_signature (utilisateur_id, image, source, qualite) VALUES (?,?,?,?)').run(req.user.id, image, source, qualite);
  res.json({ ok: true });
});
r.delete('/ma-signature', (req, res) => {
  db.prepare('DELETE FROM utilisateur_signature WHERE utilisateur_id = ?').run(req.user.id);
  res.json({ ok: true });
});

r.get('/:id', (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  const sorties = db.prepare('SELECT id, sortie, reference, par_nom, le FROM ecrit_sortie WHERE ecrit_id = ? ORDER BY id DESC').all(e.id);
  const id = identiteEtablissement();
  const eff = signatureEffective(e);
  res.json({ ...e, champs: JSON.parse(e.champs || '{}'), sorties, direction: estDirection(req.user),
    signature: { ...eff, image: eff.direction ? imageSignature({ id: eff.signataire_id, directeur: eff.directeur }) : null }, peut_valider: estSignataire(req.user),
    blocage: blocageSortie(e, eff), lien_reponse: e.modele === 'courrier' ? lienReponse(e, eff) : null,
    pied: [id.nom || 'Institut Ilya Prigogine', String(id.adresse || '').replace(/\n/g, ', ')].filter(Boolean).join(' · '),
    pied_html: piedBalisage(logoCourant()) });
});

/* L'ENREGISTREMENT AU CLIC : titre, champs, texte. Le texte passe la même liste fermée que la Documentation. */
r.put('/:id', (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  const titre = req.body?.titre !== undefined ? String(req.body.titre).slice(0, 300) : e.titre;
  let champs = JSON.parse(e.champs || '{}');
  if (req.body?.champs && typeof req.body.champs === 'object') {
    for (const [k, v] of Object.entries(req.body.champs)) {
      if (!/^[a-z_]{1,30}$/.test(k) || ['reference', 'numero', 'signataire', 'qualite'].includes(k)) continue;   // la référence et le signataire se donnent
      /* LA LISTE DES DESTINATAIRES : des personnes (nom, adresse électronique, fiche), 2 000 au plus. */
      if (k === 'destinataires') {
        champs.destinataires = (Array.isArray(v) ? v : []).slice(0, 2000).map(p => ({
          nom: String(p?.nom || '').slice(0, 200), email: String(p?.email || '').slice(0, 200),
          ...(['professeur', 'etudiant'].includes(p?.type) && Number(p?.id) ? { type: p.type, id: Number(p.id) } : {}) })).filter(p => p.nom || p.email);
        continue;
      }
      champs[k] = typeof v === 'boolean' ? v : String(v ?? '').slice(0, 4000);
    }
  }
  /* Signature et cachet : seul le directeur les pose ou les retire. Pour les autres, ils restent ce qu'ils étaient. */
  if (!estSignataire(req.user)) { const avant = JSON.parse(e.champs || '{}'); champs.signature = !!avant.signature; champs.cachet = !!avant.cachet; }
  else if (!estLeDirecteur(req.user)) { champs.cachet = !!JSON.parse(e.champs || '{}').cachet; }   // le cachet reste au directeur
  const contenu = req.body?.contenu !== undefined ? assainir(String(req.body.contenu)) : e.contenu;
  db.prepare(`UPDATE ecrit SET titre = ?, champs = ?, contenu = ?, modifie_le = datetime('now') WHERE id = ?`)
    .run(titre, JSON.stringify(champs), contenu, e.id);
  const apres = db.prepare('SELECT * FROM ecrit WHERE id = ?').get(e.id);
  const eff = signatureEffective(apres);
  res.json({ ok: true, modifie_le: apres.modifie_le, blocage: blocageSortie(apres, eff), signature: { ...eff, image: eff.direction ? imageSignature({ id: eff.signataire_id, directeur: eff.directeur }) : null }, lien_reponse: apres.modele === 'courrier' ? lienReponse(apres, eff) : null });
});

/* UN BLOC DE DONNÉES DE LUCIE, calculé pour l'écran (la feuille montre ce que la sortie portera). */
/* LE DIRECTEUR VALIDE : son nom et sa signature passent sur l'écrit tel qu'il est maintenant. Un mot changé après, et
   l'écrit revient au service administratif jusqu'à une nouvelle validation. */
r.post('/:id/valider', (req, res) => {
  if (!estSignataire(req.user)) return res.status(403).json({ error: 'Seuls le directeur et la direction adjointe valident un écrit à leur nom.' });
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  const champs = JSON.parse(e.champs || '{}');
  if (e.modele === 'courrier' && req.body?.signature !== false) champs.signature = true;
  const ch = JSON.stringify(champs);
  const emp = empreinteEcrit({ contenu: e.contenu, champs: ch });
  db.prepare(`UPDATE ecrit SET champs = ?, valide_par_id = ?, valide_par_nom = ?, valide_le = datetime('now'), valide_empreinte = ? WHERE id = ?`)
    .run(ch, req.user.id, nomDe(req.user), emp, e.id);
  res.json({ ok: true, signature: signatureEffective(db.prepare('SELECT * FROM ecrit WHERE id = ?').get(e.id)) });
});
r.post('/:id/devalider', (req, res) => {
  if (!estSignataire(req.user)) return res.status(403).json({ error: 'Seuls le directeur et la direction adjointe retirent une validation.' });
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  /* On retire sa propre validation ; le directeur peut retirer celle de la direction adjointe. */
  if (e.valide_par_id && e.valide_par_id !== req.user.id && !estLeDirecteur(req.user)) return res.status(403).json({ error: 'Cette validation n’est pas la vôtre.' });
  db.prepare('UPDATE ecrit SET valide_par_id = NULL, valide_par_nom = NULL, valide_le = NULL, valide_empreinte = NULL WHERE id = ?').run(e.id);
  res.json({ ok: true, signature: signatureEffective({ ...e, valide_le: null }) });
});

r.post('/bloc', async (req, res) => {
  const b = req.body?.bloc;
  if (!b || typeof b !== 'object') return res.status(400).json({ error: 'Bloc manquant.' });
  res.json({ html: await calculerBloc(req.user, b) });
});

/* À CHAQUE SORTIE, les blocs de Lucie se recalculent : l'écrit porte les données du jour. */
/* Qui signe se décide AVANT le calcul des blocs, sur le texte enregistré (celui que l'empreinte couvre). */
const avecDonnees = async (e, user) => ({ ...e, _eff: signatureEffective(e), contenu: await remplirBlocs(e.contenu, user) });

/* Le document composé. `sortie` (pdf, imprime, envoi, publie) garde la trace de ce qui part ; l'aperçu n'en laisse pas. */

r.post('/:id/document', async (req, res) => {
  const e0 = ecritDe(req);
  if (!e0) return res.status(404).json({ error: 'Écrit introuvable.' });
  /* UN COURRIER DE DIRECTION NE SORT PAS SANS ELLE : l'aperçu reste libre, la sortie (et sa préparation : `controle`) non. */
  if (req.body?.sortie || req.body?.controle) {
    const b = blocageSortie(e0, signatureEffective(e0));
    if (b) return res.status(409).json({ error: b.message, blocage: b.code });
  }
  const e = await avecDonnees(e0, req.user);
  const d = composerEcrit(e, req.user);
  if (req.body?.sortie) noterSortie(e, String(req.body.sortie), d.html, req.user);
  res.json(d);
});

r.get('/:id/word', async (req, res) => {
  const e0 = ecritDe(req);
  if (!e0) return res.status(404).json({ error: 'Écrit introuvable.' });
  const b = blocageSortie(e0, signatureEffective(e0));
  if (b) return res.status(409).json({ error: b.message, blocage: b.code });
  const e = await avecDonnees(e0, req.user);
  try {
    const buf = await ecritEnWord(e, req.user);
    noterSortie(e, 'docx', composerEcrit(e, req.user).html, req.user);
    const nom = composerEcrit(e, req.user).nom;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(nom)}.docx"; filename*=UTF-8''${encodeURIComponent(nom)}.docx`);
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: `Le document Word n’a pas pu être composé : ${err.message}` });
  }
});

/* Après une publication dans la Documentation (faite par sa route, avec ses droits) : l'écrit dit où il vit. */
r.post('/:id/publie', (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  const bl = blocageSortie(e, signatureEffective(e));
  if (bl) return res.status(409).json({ error: bl.message, blocage: bl.code });
  const cle = String(req.body?.cle || '').trim();
  if (!db.prepare('SELECT 1 FROM corpus_document WHERE cle = ?').get(cle)) return res.status(400).json({ error: 'Texte de la Documentation introuvable.' });
  db.prepare(`UPDATE ecrit SET statut = 'publie', corpus_cle = ? WHERE id = ?`).run(cle, e.id);
  noterSortie({ ...e, statut: 'publie' }, 'publie', composerEcrit({ ...e, _eff: signatureEffective(e) }, req.user).html, req.user);
  res.json({ ok: true });
});

r.delete('/:id', (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  db.prepare(`UPDATE ecrit SET retire_le = datetime('now') WHERE id = ?`).run(e.id);
  res.json({ ok: true });
});

export default r;
