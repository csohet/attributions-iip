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
import { MODELES, migrerEcrits, peutEcrire, estDirection, champsInitiaux, contenuInitial, composerEcrit, noterSortie, ecritEnWord } from '../lib/ecrits.js';

migrerEcrits(db);
const r = Router();

const garde = (req, res, next) => (peutEcrire(req.user) ? next()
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
for (const c of ['civilite TEXT', 'nom_famille TEXT']) { try { db.exec(`ALTER TABLE ecrit_contact ADD COLUMN ${c}`); } catch { /* déjà là */ } }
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
  essayer(() => db.prepare(`SELECT * FROM ecrit_contact WHERE proprietaire_id = ? AND (nom LIKE ? OR COALESCE(organisation, '') LIKE ? OR COALESCE(email, '') LIKE ?)
      ORDER BY nom LIMIT 12`).all(req.user.id, like, like, like))
    .forEach(c => out.push({ source: 'Mon carnet', id: c.id, nom: lignesAdresse(c.civilite ? `${c.civilite} ${c.nom}` : c.nom, c.organisation), adresse: c.adresse || '', email: c.email || '',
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

r.get('/carnet', (req, res) => res.json(db.prepare('SELECT id, nom, organisation, adresse, email, source, civilite, nom_famille FROM ecrit_contact WHERE proprietaire_id = ? ORDER BY nom').all(req.user.id)));
r.post('/carnet', (req, res) => {
  const nom = String(req.body?.nom || '').trim().slice(0, 200);
  if (!nom) return res.status(400).json({ error: 'Le nom est obligatoire.' });
  const t = k => String(req.body?.[k] || '').trim().slice(0, 1000) || null;
  const civ = ['Madame', 'Monsieur'].includes(req.body?.civilite) ? req.body.civilite : null;
  const famille = t('nom_famille') || nom.split(/\s+/).slice(-1)[0];
  const info = db.prepare('INSERT INTO ecrit_contact (proprietaire_id, nom, organisation, adresse, email, source, civilite, nom_famille) VALUES (?,?,?,?,?,?,?,?)')
    .run(req.user.id, nom, t('organisation'), t('adresse'), t('email'), 'main', civ, famille);
  res.status(201).json({ id: info.lastInsertRowid });
});
r.delete('/carnet/:cid', (req, res) => {
  db.prepare('DELETE FROM ecrit_contact WHERE id = ? AND proprietaire_id = ?').run(req.params.cid, req.user.id);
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
  const existants = new Set(db.prepare('SELECT lower(nom) || \'|\' || lower(COALESCE(email, \'\')) k FROM ecrit_contact WHERE proprietaire_id = ?').all(req.user.id).map(x => x.k));
  const nouveaux = []; let doublons = 0;
  for (const l of lignes.slice(1)) {
    const nom = [v(l, 'prenom'), v(l, 'nom')].filter(Boolean).join(' ') || v(l, 'complet') || v(l, 'email');
    if (!nom) continue;
    const email = v(l, 'email');
    const k = `${nom.toLowerCase()}|${email.toLowerCase()}`;
    if (existants.has(k)) { doublons++; continue; }
    existants.add(k);
    const rue = v(l, 'rue') || v(l, 'rueP'), cp = v(l, 'cp') || v(l, 'cpP'), ville = v(l, 'ville') || v(l, 'villeP');
    nouveaux.push({ nom: nom.slice(0, 200), organisation: v(l, 'societe') || null, email: email || null,
      civilite: civiliteLue(v(l, 'titre')) || civiliteLue(v(l, 'sexe')) || null, nom_famille: v(l, 'nom') || nom.split(/\s+/).slice(-1)[0],
      adresse: lignesAdresse(rue, [cp, ville].filter(Boolean).join(' '), v(l, 'pays') && !/belgi/i.test(v(l, 'pays')) ? v(l, 'pays') : '') || null });
  }
  if (req.body?.ecrire) {
    const ins = db.prepare('INSERT INTO ecrit_contact (proprietaire_id, nom, organisation, adresse, email, source, civilite, nom_famille) VALUES (?,?,?,?,?,?,?,?)');
    db.transaction(() => { for (const c of nouveaux) ins.run(req.user.id, c.nom, c.organisation, c.adresse, c.email, 'outlook', c.civilite, c.nom_famille); })();
  }
  res.json({ nouveaux: nouveaux.length, doublons, apercu: nouveaux.slice(0, 5), ecrit: !!req.body?.ecrire });
});

/* TOUT ÉCRIT RESTE DANS LUCIE ET SE RETROUVE : par sa référence, son objet, son destinataire, son auteur ou un mot du texte. */
r.get('/', (req, res) => {
  const tous = estDirection(req.user);
  const mot = String(req.query.q || '').trim().replace(/[%_]/g, '');
  const q = mot.length >= 2 ? `%${mot}%` : null;
  const l = db.prepare(`SELECT e.id, e.modele, e.titre, e.champs, e.statut, e.corpus_cle, e.auteur_id, e.auteur_nom, e.cree_le, e.modifie_le,
      (SELECT COUNT(*) FROM ecrit_sortie s WHERE s.ecrit_id = e.id) sorties,
      (SELECT MAX(le) FROM ecrit_sortie s WHERE s.ecrit_id = e.id) derniere_sortie
    FROM ecrit e WHERE e.retire_le IS NULL ${tous ? '' : 'AND e.auteur_id = ?'}
      ${q ? `AND (e.titre LIKE ? OR e.champs LIKE ? OR e.contenu LIKE ? OR e.auteur_nom LIKE ?)` : ''}
    ORDER BY e.modifie_le DESC LIMIT 2000`).all(...(tous ? [] : [req.user.id]), ...(q ? [q, q, q, q] : []));
  res.json(l.map(x => { const c = JSON.parse(x.champs || '{}'); delete x.champs;
    return { ...x, destinataire: c.destinataire || c.public || '', reference: c.reference || '', mien: x.auteur_id === req.user.id }; }));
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

r.get('/:id', (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  const sorties = db.prepare('SELECT id, sortie, reference, par_nom, le FROM ecrit_sortie WHERE ecrit_id = ? ORDER BY id DESC').all(e.id);
  const id = identiteEtablissement();
  res.json({ ...e, champs: JSON.parse(e.champs || '{}'), sorties, direction: estDirection(req.user),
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
      if (!/^[a-z_]{1,30}$/.test(k) || k === 'reference' || k === 'numero') continue;   // la référence se donne, elle ne se change pas
      champs[k] = typeof v === 'boolean' ? v : String(v ?? '').slice(0, 4000);
    }
  }
  /* Signature et cachet de la direction : seule la direction les pose. */
  if (!estDirection(req.user)) { champs.signature = false; champs.cachet = false; }
  const contenu = req.body?.contenu !== undefined ? assainir(String(req.body.contenu)) : e.contenu;
  db.prepare(`UPDATE ecrit SET titre = ?, champs = ?, contenu = ?, modifie_le = datetime('now') WHERE id = ?`)
    .run(titre, JSON.stringify(champs), contenu, e.id);
  res.json({ ok: true, modifie_le: db.prepare('SELECT modifie_le FROM ecrit WHERE id = ?').get(e.id).modifie_le });
});

/* UN BLOC DE DONNÉES DE LUCIE, calculé pour l'écran (la feuille montre ce que la sortie portera). */
r.post('/bloc', async (req, res) => {
  const b = req.body?.bloc;
  if (!b || typeof b !== 'object') return res.status(400).json({ error: 'Bloc manquant.' });
  res.json({ html: await calculerBloc(req.user, b) });
});

/* À CHAQUE SORTIE, les blocs de Lucie se recalculent : l'écrit porte les données du jour. */
const avecDonnees = async (e, user) => ({ ...e, contenu: await remplirBlocs(e.contenu, user) });

/* Le document composé. `sortie` (pdf, imprime, envoi, publie) garde la trace de ce qui part ; l'aperçu n'en laisse pas. */

r.post('/:id/document', async (req, res) => {
  const e0 = ecritDe(req);
  if (!e0) return res.status(404).json({ error: 'Écrit introuvable.' });
  const e = await avecDonnees(e0, req.user);
  const d = composerEcrit(e, req.user);
  if (req.body?.sortie) noterSortie(e, String(req.body.sortie), d.html, req.user);
  res.json(d);
});

r.get('/:id/word', async (req, res) => {
  const e0 = ecritDe(req);
  if (!e0) return res.status(404).json({ error: 'Écrit introuvable.' });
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
  const cle = String(req.body?.cle || '').trim();
  if (!db.prepare('SELECT 1 FROM corpus_document WHERE cle = ?').get(cle)) return res.status(400).json({ error: 'Texte de la Documentation introuvable.' });
  db.prepare(`UPDATE ecrit SET statut = 'publie', corpus_cle = ? WHERE id = ?`).run(cle, e.id);
  noterSortie({ ...e, statut: 'publie' }, 'publie', composerEcrit(e, req.user).html, req.user);
  res.json({ ok: true });
});

r.delete('/:id', (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  db.prepare(`UPDATE ecrit SET retire_le = datetime('now') WHERE id = ?`).run(e.id);
  res.json({ ok: true });
});

export default r;
