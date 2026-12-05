// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { Router } from 'express';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import db from '../db/index.js';
import { authRequired, roleRequired } from '../middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const r = Router();

/**
 * Réimporter depuis Excel (Attributions.xlsm + BD_UE_COURS.xlsx).
 * ATTENTION : remplace UE/cours/AA/professeurs et ré-ajoute les attributions.
 * Stratégie : on lance le script import-from-excel.js en sous-processus.
 */
r.post('/reimport-excel', authRequired, roleRequired('admin'), (req, res) => {
  const scriptPath = path.join(__dirname, '../../scripts/import-from-excel.js');
  const proc = spawn('node', [scriptPath], {
    cwd: path.join(__dirname, '../..'),
    env: process.env
  });

  let stdout = '';
  let stderr = '';
  proc.stdout.on('data', d => { stdout += d.toString(); });
  proc.stderr.on('data', d => { stderr += d.toString(); });

  proc.on('close', code => {
    if (code === 0) {
      res.json({ ok: true, log: stdout });
    } else {
      res.status(500).json({ ok: false, code, log: stdout, error: stderr });
    }
  });
});

/**
 * Statistiques globales (utile en plus du dashboard).
 */
r.get('/stats', authRequired, roleRequired('admin'), (req, res) => {
  const stats = {
    attributions: db.prepare('SELECT COUNT(*) AS n FROM attribution').get().n,
    professeurs:  db.prepare('SELECT COUNT(*) AS n FROM professeur').get().n,
    ue:           db.prepare('SELECT COUNT(*) AS n FROM ue').get().n,
    cours:        db.prepare('SELECT COUNT(*) AS n FROM cours').get().n,
    planning:     db.prepare('SELECT COUNT(*) AS n FROM planning_hebdo').get().n
  };
  res.json(stats);
});

/**
 * Purger toutes les données d'une année scolaire.
 * Supprime : attributions, organisations, UE, cours, ue_section, EA12.
 * Nécessite confirmation explicite.
 */
r.delete('/purge-annee/:annee', authRequired, roleRequired('admin'), (req, res) => {
  const annee = req.params.annee;
  const { confirmation } = req.body || {};
  if (confirmation !== `PURGER-${annee}`) {
    return res.status(400).json({ error: `Confirmation invalide. Envoyez { "confirmation": "PURGER-${annee}" }` });
  }
  const purge = db.transaction(() => {
    const tables = ['attribution', 'organisation', 'ue_section', 'cours', 'ue', 'ea12'];
    const counts = {};
    for (const t of tables) {
      try {
        const r = db.prepare(`DELETE FROM ${t} WHERE annee_scolaire = ?`).run(annee);
        counts[t] = r.changes;
      } catch(e) { counts[t] = `erreur: ${e.message}`; }
    }
    return counts;
  });
  const result = purge();
  console.log(`[admin] Purge année ${annee} :`, result);
  res.json({ ok: true, annee, supprime: result });
});

/**
 * Régénérer les données fictives des professeurs (DEV UNIQUEMENT).
 * Sécurité : refuse de s'exécuter si NODE_ENV !== 'development'.
 * Anonymise tous les profs en base (noms, adresses, diplômes, etc.)
 * tout en conservant les attributions.
 */
r.post('/regenerate-fake-data', authRequired, roleRequired('admin'), async (req, res) => {
  if (process.env.NODE_ENV !== 'development') {
    return res.status(403).json({
      error: "Cette opération est réservée à l'environnement de développement."
    });
  }
  try {
    const { regenerateFakeProfs, regenerateFakeEtudiants } = await import('../services/fake-data.js');
    const stats = { ...regenerateFakeProfs(db), ...regenerateFakeEtudiants(db) };
    console.log('[admin] Données fictives régénérées :', stats);
    res.json({ ok: true, stats });
  } catch (e) {
    console.error('[admin] Erreur régénération données fictives :', e);
    res.status(500).json({ error: e.message });
  }
});

/**
 * La section de démonstration (DEV UNIQUEMENT) : section DEMO, quatre UE fictives (9001-9004), leur conception complète de 2027-2028
 * et des effectifs attendus, sans aucune personne. Simulation par défaut ({ ecrire: false }), écriture sur { ecrire: true }.
 * Idempotente : relancer remet la section à neuf. Détail : lib/sectionDemo.js.
 */
r.post('/section-demo', authRequired, roleRequired('admin'), async (req, res) => {
  if (process.env.NODE_ENV !== 'development') {
    return res.status(403).json({ error: "Cette opération est réservée à l'environnement de développement." });
  }
  try {
    const { sectionDemo, ANNEE_DEMO } = await import('../lib/sectionDemo.js');
    const b = req.body || {};
    const annee = /^\d{4}-\d{4}$/.test(String(b.annee || '')) ? String(b.annee) : ANNEE_DEMO;
    const qui = req.user?.nom_complet || req.user?.email || 'Démonstration';
    const out = sectionDemo({ ecrire: b.ecrire === true, annee, qui });
    if (out.ecrit) console.log(`[admin] Section de démonstration écrite pour ${annee} par ${qui}`);
    if (out.refus.length) return res.status(409).json({ error: out.refus.join(' '), ...out });
    res.json(out);
  } catch (e) {
    console.error('[admin] Section de démonstration :', e);
    res.status(500).json({ error: e.message });
  }
});

export default r;
