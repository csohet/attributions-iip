// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/* LES PROCÉDURES ET LES DÉCISIONS DE LA FWB DANS LE DOSSIER DE L'ÉTUDIANT (3.5.857, Charles, 1er décembre 2026 : « un lien entre
   les procédures et le dossier des étudiants ; dans son dossier, les procédures apparaissent avec les documents, et on doit pouvoir
   déposer les décisions reçues de la FWB » ; tranché : dans l'onglet Dossier ; une décision se rattache à une procédure, sinon au
   dossier ; direction et secrétariat déposent et ouvrent, la coordination de la section voit la liste et l'état sans ouvrir).
   Une pièce rattachée à une procédure va dans `proc_piece` (la procédure la montre aussi) ; sans procédure, dans
   `etudiant_document_externe`. Une pièce se retire (motif), elle ne s'efface pas. */
import { Router } from 'express';
import { mkdirSync, writeFileSync, existsSync } from 'fs';
import { join, resolve } from 'path';
import db from '../db/index.js';
import { authRequired, getUserSections } from '../middleware/auth.js';
import { lireDossier, migrerProcedures } from '../lib/procedures.js';
import { sectionPropre } from './etudiants.js';

const r = Router();
const DATA_DIR = process.env.DATA_DIR || '/app/data';
const PLEIN = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur'];
export const NATURES_EXTERNES = {
  decision_fwb: 'Décision de la FWB', commission_recours: 'Décision de la Commission de recours', courrier_fwb: 'Courrier de la FWB',
  inspection: 'Courrier de l’inspection / de la vérification', autre: 'Autre pièce reçue',
};

db.exec(`CREATE TABLE IF NOT EXISTS etudiant_document_externe (
  id INTEGER PRIMARY KEY AUTOINCREMENT, etudiant_id INTEGER NOT NULL, nature TEXT NOT NULL, titre TEXT, date_piece TEXT,
  nom TEXT NOT NULL, chemin TEXT NOT NULL, taille INTEGER, depose_le TEXT DEFAULT (datetime('now')), depose_par TEXT,
  retire_le TEXT, retire_par TEXT, retire_motif TEXT)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_doc_ext_etud ON etudiant_document_externe(etudiant_id)');
try { migrerProcedures(db); } catch { /* */ }
try { const c = db.prepare('PRAGMA table_info(proc_piece)').all().map(x => x.name);
  if (!c.includes('titre')) db.exec('ALTER TABLE proc_piece ADD COLUMN titre TEXT');
  if (!c.includes('date_piece')) db.exec('ALTER TABLE proc_piece ADD COLUMN date_piece TEXT');
  if (!c.includes('retire_le')) db.exec('ALTER TABLE proc_piece ADD COLUMN retire_le TEXT');
  if (!c.includes('retire_par')) db.exec('ALTER TABLE proc_piece ADD COLUMN retire_par TEXT');
  if (!c.includes('retire_motif')) db.exec('ALTER TABLE proc_piece ADD COLUMN retire_motif TEXT');
} catch { /* */ }

const qui = req => req.user?.nom_complet || req.user?.nom || req.user?.email || null;
const plein = req => PLEIN.includes(req.user?.role);
/** Qui voit : direction et secrétariat tout ; la coordination, les étudiants de ses sections (sans ouvrir les pièces). */
function acces(req, res, etudId) {
  if (plein(req)) return 'plein';
  if (req.user?.role === 'coordination') {
    const perim = getUserSections(req.user);
    const sec = sectionPropre(etudId);
    if (!perim || (sec && perim.includes(sec))) return 'liste';
  }
  res.status(403).json({ error: 'Réservé à la direction, au secrétariat et à la coordination de la section.' });
  return null;
}

r.get('/:etudId', authRequired, (req, res) => {
  const id = Number(req.params.etudId);
  const a = acces(req, res, id); if (!a) return;
  const procedures = db.prepare('SELECT id FROM proc_dossier WHERE etudiant_id = ? AND supprime_le IS NULL ORDER BY id DESC').all(id)
    .map(x => lireDossier(x.id)).filter(Boolean).map(d => ({
      id: d.id, type: d.type, nature: d.nature, annee_scolaire: d.annee_scolaire, ue_num: d.ue_num, ue_nom: d.ue_nom, session: d.session,
      objet: d.objet, clos: d.circuit?.clos, courante: d.circuit?.etapes?.find(e => e.cle === d.circuit.courante)?.label || null,
      issue: d.etapes?.decision?.issue || d.etapes?.decision?.sanction || (d.etapes?.recevabilite?.recevable === false ? 'irrecevable' : null),
      cree_le: d.cree_le || null,
      pieces: db.prepare(`SELECT id, categorie, nom, titre, date_piece, le, par_nom FROM proc_piece WHERE dossier_id = ? AND retire_le IS NULL ORDER BY id`).all(d.id),
    }));
  const documents = db.prepare(`SELECT id, nature, titre, date_piece, nom, taille, depose_le, depose_par FROM etudiant_document_externe
    WHERE etudiant_id = ? AND retire_le IS NULL ORDER BY COALESCE(date_piece, depose_le) DESC`).all(id);
  res.json({ procedures, documents, natures: NATURES_EXTERNES, ouvrir: a === 'plein', deposer: a === 'plein' });
});

r.post('/:etudId/document', authRequired, (req, res) => {
  const id = Number(req.params.etudId);
  if (!plein(req)) return res.status(403).json({ error: 'La direction et le secrétariat déposent.' });
  const b = req.body || {};
  const nature = NATURES_EXTERNES[b.nature] ? b.nature : null;
  if (!nature) return res.status(400).json({ error: 'Nature de la pièce inconnue.' });
  const m = /^data:([^;]+);base64,(.+)$/.exec(String(b.fichier || ''));
  if (!m) return res.status(400).json({ error: 'Aucun fichier reçu.' });
  const octets = Buffer.from(m[2], 'base64');
  if (octets.length > 20 * 1024 * 1024) return res.status(400).json({ error: 'Fichier trop lourd (20 Mo au plus).' });
  const pdf = octets.slice(0, 4).toString() === '%PDF', jpg = octets[0] === 0xFF && octets[1] === 0xD8, png = octets.slice(1, 4).toString() === 'PNG';
  if (!pdf && !jpg && !png) return res.status(400).json({ error: 'PDF, JPEG ou PNG seulement.' });
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : null;
  const titre = String(b.titre || '').trim().slice(0, 200) || NATURES_EXTERNES[nature];
  const propre = String(b.nom || `piece.${pdf ? 'pdf' : jpg ? 'jpg' : 'png'}`).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80);
  const dossierId = Number(b.dossier_id) || null;
  if (dossierId) {
    const d = db.prepare('SELECT id FROM proc_dossier WHERE id = ? AND etudiant_id = ? AND supprime_le IS NULL').get(dossierId, id);
    if (!d) return res.status(404).json({ error: 'Procédure introuvable pour cet étudiant.' });
    const dir = join(DATA_DIR, 'procedures', String(dossierId)); mkdirSync(dir, { recursive: true });
    const chemin = join(dir, `${Date.now()}_${propre}`); writeFileSync(chemin, octets);
    db.prepare('INSERT INTO proc_piece (dossier_id, categorie, nom, chemin, taille, par_nom, titre, date_piece) VALUES (?,?,?,?,?,?,?,?)')
      .run(dossierId, nature, propre, chemin, octets.length, qui(req), titre, date);
  } else {
    const dir = join(DATA_DIR, 'documents-etudiant', String(id)); mkdirSync(dir, { recursive: true });
    const chemin = join(dir, `${Date.now()}_${propre}`); writeFileSync(chemin, octets);
    db.prepare(`INSERT INTO etudiant_document_externe (etudiant_id, nature, titre, date_piece, nom, chemin, taille, depose_par)
      VALUES (?,?,?,?,?,?,?,?)`).run(id, nature, titre, date, propre, chemin, octets.length, qui(req));
  }
  res.json({ ok: true });
});

const ligneDe = (genre, pid) => (genre === 'procedure'
  ? db.prepare('SELECT p.*, d.etudiant_id FROM proc_piece p JOIN proc_dossier d ON d.id = p.dossier_id WHERE p.id = ?').get(Number(pid))
  : db.prepare('SELECT * FROM etudiant_document_externe WHERE id = ?').get(Number(pid)));

r.get('/piece/:genre/:id', authRequired, (req, res) => {
  if (!plein(req)) return res.status(403).json({ error: 'Seuls la direction et le secrétariat ouvrent les pièces.' });
  const l = ligneDe(req.params.genre, req.params.id);
  if (!l || l.retire_le || !existsSync(l.chemin)) return res.status(404).json({ error: 'Pièce introuvable.' });
  res.download(resolve(l.chemin), l.nom);
});

r.delete('/piece/:genre/:id', authRequired, (req, res) => {
  if (!plein(req)) return res.status(403).json({ error: 'La direction et le secrétariat retirent une pièce.' });
  const motif = String(req.body?.motif || '').trim();
  if (!motif) return res.status(400).json({ error: 'Un motif, pour la trace.' });
  const t = req.params.genre === 'procedure' ? 'proc_piece' : 'etudiant_document_externe';
  const n = db.prepare(`UPDATE ${t} SET retire_le = datetime('now'), retire_par = ?, retire_motif = ? WHERE id = ? AND retire_le IS NULL`)
    .run(qui(req), motif, Number(req.params.id)).changes;
  res.json({ ok: !!n });
});

export default r;
