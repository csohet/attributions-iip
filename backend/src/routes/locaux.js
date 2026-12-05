// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * locaux.js — Gestion des locaux (salles) et de leur liaison aux cours.
 */
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired, roleRequired } from '../middleware/auth.js';

const r = Router();

/* DEUX FORMES DE TABLE (3.5.302). La production porte l'ancienne `local` (schema.sql : nom en clé, type, places, micro,
   equipement, son, it, projection — ni `id` ni `actif`) ; server.js déclare la nouvelle. Cette route lisait `id` et `actif` :
   en production, la liste des locaux échouait (« no such column: actif »). On ajoute ce qui manque, sans rien effacer, et l'on
   désigne une ligne par son `rowid` (qui est l'`id` dans la nouvelle forme). */
try {
  const cols = db.prepare('PRAGMA table_info(local)').all().map(c => c.name);
  if (cols.length && !cols.includes('actif')) db.exec('ALTER TABLE local ADD COLUMN actif INTEGER NOT NULL DEFAULT 1');
  if (cols.length && !cols.includes('equipements')) {
    db.exec('ALTER TABLE local ADD COLUMN equipements TEXT');
    if (cols.includes('equipement')) db.exec('UPDATE local SET equipements = equipement WHERE equipements IS NULL');
  }
  /* LES LOCAUX EXTERNES (3.5.811, Charles : « on va aussi créer des locaux externes ») : un lieu hors du campus (hôpital, salle
     louée…), avec son adresse. */
  const cols2 = db.prepare('PRAGMA table_info(local)').all().map(c => c.name);
  if (cols2.length && !cols2.includes('externe')) db.exec('ALTER TABLE local ADD COLUMN externe INTEGER NOT NULL DEFAULT 0');
  if (cols2.length && !cols2.includes('adresse')) db.exec('ALTER TABLE local ADD COLUMN adresse TEXT');
  /* LE LIEN QUI BLOQUAIT TOUT (3.5.812, Charles en production : « foreign key mismatch — cours_local referencing local ») :
     `cours_local` déclare REFERENCES local(id), et l'ancienne table `local` de la production n'a pas d'`id` (son rowid tient lieu
     d'identifiant). SQLite refusait alors TOUTE modification d'un local. On recrée `cours_local` sans ce lien, en gardant ses
     lignes. */
  const sqlCL = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'cours_local'").get()?.sql || '';
  const colsLocal = db.prepare('PRAGMA table_info(local)').all().map(c => c.name);
  if (/REFERENCES\s+local\s*\(\s*id\s*\)/i.test(sqlCL) && !colsLocal.includes('id')) {
    db.exec(`BEGIN;
      CREATE TABLE cours_local_n (cours_code TEXT NOT NULL, annee_scolaire TEXT NOT NULL, section TEXT, local_id INTEGER NOT NULL,
        PRIMARY KEY (cours_code, annee_scolaire, section, local_id));
      INSERT INTO cours_local_n SELECT cours_code, annee_scolaire, section, local_id FROM cours_local;
      DROP TABLE cours_local;
      ALTER TABLE cours_local_n RENAME TO cours_local;
      COMMIT;`);
    console.log('[locaux] cours_local recréée sans lien vers local(id)');
  }
} catch (e) { console.error('[locaux] migration :', e.message); }

// GET /locaux — liste de tous les locaux
r.get('/', authRequired, (req, res) => {
  const rows = db.prepare('SELECT rowid AS id, * FROM local WHERE COALESCE(actif, 1) = 1 ORDER BY COALESCE(externe, 0), nom').all()
    .map(x => ({ ...x, id: x.id ?? x.rowid }));
  res.json(rows);
});

// POST /locaux — créer un local
r.post('/', authRequired, roleRequired('admin', 'editeur'), (req, res) => {
  const { nom, type, places, equipements, externe, adresse } = req.body;
  if (!nom) return res.status(400).json({ error: 'Nom requis' });
  try {
    const info = db.prepare('INSERT INTO local (nom, type, places, equipements, externe, adresse) VALUES (?,?,?,?,?,?)')
      .run(nom, type || null, places || null, equipements || null, externe ? 1 : 0, adresse || null);
    res.json({ id: info.lastInsertRowid });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ error: 'Ce local existe déjà' });
    res.status(500).json({ error: e.message });
  }
});

// PATCH /locaux/:id — modifier un local
r.patch('/:id', authRequired, roleRequired('admin', 'editeur'), (req, res) => {
  const allowed = ['nom', 'type', 'places', 'equipements', 'actif', 'externe', 'adresse'];
  const updates = [], params = { id: req.params.id };
  for (const k of allowed) if (k in req.body) { updates.push(`${k} = @${k}`); params[k] = req.body[k]; }
  if (!updates.length) return res.status(400).json({ error: 'Rien à modifier' });
  db.prepare(`UPDATE local SET ${updates.join(', ')} WHERE rowid = @id`).run(params);
  res.json({ ok: true });
});

// DELETE /locaux/:id — désactiver un local (soft delete)
r.delete('/:id', authRequired, roleRequired('admin'), (req, res) => {
  db.prepare('UPDATE local SET actif = 0 WHERE rowid = ?').run(req.params.id);
  res.json({ ok: true });
});

// ─── Liaison cours ↔ local ────────────────────────────────────────────────────

// GET /locaux/cours/:code?annee=&section= — locaux assignés à un cours
r.get('/cours/:code', authRequired, (req, res) => {
  const { annee, section } = req.query;
  const rows = db.prepare(`
    SELECT l.rowid AS id, l.* FROM cours_local cl
    JOIN local l ON l.rowid = cl.local_id
    WHERE cl.cours_code = ? AND cl.annee_scolaire = ? AND (cl.section = ? OR cl.section IS NULL)
    ORDER BY l.nom
  `).all(req.params.code, annee, section || null);
  res.json(rows);
});

// PUT /locaux/cours/:code — définir les locaux d'un cours (remplace)
r.put('/cours/:code', authRequired, roleRequired('admin', 'editeur'), (req, res) => {
  const { annee, section, local_ids } = req.body;
  if (!annee) return res.status(400).json({ error: 'annee requise' });
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM cours_local WHERE cours_code = ? AND annee_scolaire = ? AND (section = ? OR (section IS NULL AND ? IS NULL))')
      .run(req.params.code, annee, section || null, section || null);
    const ins = db.prepare('INSERT OR IGNORE INTO cours_local (cours_code, annee_scolaire, section, local_id) VALUES (?,?,?,?)');
    for (const lid of (local_ids || [])) ins.run(req.params.code, annee, section || null, lid);
  });
  tx();
  res.json({ ok: true });
});

// GET /locaux/effectif-ue/:ueNum?annee= — effectif inscrits d'une UE (max sur les organisations)
r.get('/effectif-ue/:ueNum', authRequired, (req, res) => {
  const { annee } = req.query;
  const row = db.prepare(`
    SELECT COALESCE(SUM(nb_etudiants_iip), 0) AS iip,
           COALESCE(SUM(nb_etudiants_helb), 0) AS helb
    FROM ue_inscription WHERE ue_num = ? AND annee_scolaire = ?
  `).get(req.params.ueNum, annee);
  const total = (row?.iip || 0) + (row?.helb || 0);
  res.json({ ue_num: Number(req.params.ueNum), iip: row?.iip || 0, helb: row?.helb || 0, total });
});

export default r;

