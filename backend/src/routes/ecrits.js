// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) /api/ecrits — Documentation → Mes écrits. Le personnel administratif rédige ses courriers, notes, circulaires et
   procédures ; chacun voit les siens, la direction tous. Rien ne s'efface de ce qui est sorti : un écrit se RETIRE de la
   liste, ses sorties restent (`ecrit_sortie`, en ajout seul). */
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired } from '../middleware/auth.js';
import { assainir } from '../lib/texteCorpus.js';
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

r.get('/', (req, res) => {
  const tous = estDirection(req.user);
  const l = db.prepare(`SELECT e.id, e.modele, e.titre, e.champs, e.statut, e.corpus_cle, e.auteur_id, e.auteur_nom, e.cree_le, e.modifie_le,
      (SELECT COUNT(*) FROM ecrit_sortie s WHERE s.ecrit_id = e.id) sorties,
      (SELECT MAX(le) FROM ecrit_sortie s WHERE s.ecrit_id = e.id) derniere_sortie
    FROM ecrit e WHERE e.retire_le IS NULL ${tous ? '' : 'AND e.auteur_id = ?'} ORDER BY e.modifie_le DESC LIMIT 500`).all(...(tous ? [] : [req.user.id]));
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
  res.json({ ...e, champs: JSON.parse(e.champs || '{}'), sorties, direction: estDirection(req.user) });
});

/* L'ENREGISTREMENT AU CLIC : titre, champs, texte. Le texte passe la même liste fermée que la Documentation. */
r.put('/:id', (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  const titre = req.body?.titre !== undefined ? String(req.body.titre).slice(0, 300) : e.titre;
  let champs = JSON.parse(e.champs || '{}');
  if (req.body?.champs && typeof req.body.champs === 'object') {
    for (const [k, v] of Object.entries(req.body.champs)) {
      if (!/^[a-z_]{1,30}$/.test(k)) continue;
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

/* Le document composé. `sortie` (pdf, imprime, envoi, publie) garde la trace de ce qui part ; l'aperçu n'en laisse pas. */
r.post('/:id/document', (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
  const d = composerEcrit(e, req.user);
  if (req.body?.sortie) noterSortie(e, String(req.body.sortie), d.html, req.user);
  res.json(d);
});

r.get('/:id/word', async (req, res) => {
  const e = ecritDe(req);
  if (!e) return res.status(404).json({ error: 'Écrit introuvable.' });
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
