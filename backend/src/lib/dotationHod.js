// Les écrans « Dotation et usage des périodes par année civile » (HOD, menu 55D), recopiés ligne par ligne.
import db from '../db/index.js';

// [civile, initiale, prêtées, dépassement, gelées, corrections, utilisable, janv.-juin, sept.-déc., solde, relevé le]
const RELEVE = [
  [2019, 13255, 166, 0,   150, 0,      12939.0,  7147.50, 5898.00, -107, '2026-12-12'],
  [2020, 13359, 148, 160, 150, 0,      12901.0,  5758.50, 6947.25,  195, '2026-12-12'],
  [2021, 13359, 148, 0,   590, 0,      12621.0,  6944.75, 5442.48,  234, '2026-12-12'],
  [2022, 13359, 154, 0,   710, -82.5,  12412.5,  7299.02, 3933.00, 1180, '2026-12-12'],
  [2023, 13359, 157, 0,   240, -82.5,  12879.5,  7507.50, 5370.90,    1, '2026-12-12'],
  [2024, 13359, 160, 0,   0,   -72.6,  13126.4,  7911.35, 5286.25,  -71, '2026-12-12'],
  [2025, 13480, 174, 106, 0,   -317.4, 12882.6,  7246.50, 5631.60,    5, '2026-12-12'],
  [2026, 13552, 0,   0,   0,   0,      13552.0,  8076.90, 0,       5475, '2026-12-12'],
];

export function migrerDotationHod() {
  db.exec(`CREATE TABLE IF NOT EXISTS dotation_hod (
    annee_civile INTEGER PRIMARY KEY,
    initiale REAL, pretees REAL, depassement REAL, gelees REAL, corrections REAL,
    utilisable REAL, util_jan_juin REAL, util_sep_dec REAL, solde REAL, releve_le TEXT
  )`);
  let demo = false;
  try { demo = !!db.prepare("SELECT 1 FROM lucie_config WHERE cle = 'base_demonstration' AND valeur = '1'").get(); } catch { /* */ }
  if (demo) return;
  const ins = db.prepare(`INSERT INTO dotation_hod (annee_civile, initiale, pretees, depassement, gelees, corrections, utilisable,
      util_jan_juin, util_sep_dec, solde, releve_le) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(annee_civile) DO UPDATE SET initiale=excluded.initiale, pretees=excluded.pretees, depassement=excluded.depassement,
      gelees=excluded.gelees, corrections=excluded.corrections, utilisable=excluded.utilisable, util_jan_juin=excluded.util_jan_juin,
      util_sep_dec=excluded.util_sep_dec, solde=excluded.solde, releve_le=excluded.releve_le
    WHERE excluded.releve_le >= COALESCE(dotation_hod.releve_le, '')`);
  for (const r of RELEVE) ins.run(...r);
  nommerPotsHod();
  /* LES ANNÉES D'AVANT LUCIE COLLENT À HOD. Une année sans attributions dans Lucie garde un usage historique : il prend la somme
     exacte des deux moitiés de HOD, et la dotation utilisable ses décimales. */
  db.prepare(`UPDATE dotation_civile SET
      usage_historique_organique = (SELECT ROUND(h.util_jan_juin + h.util_sep_dec, 2) FROM dotation_hod h WHERE h.annee_civile = dotation_civile.annee_civile),
      dotation_utilisable = (SELECT h.utilisable FROM dotation_hod h WHERE h.annee_civile = dotation_civile.annee_civile)
    WHERE usage_historique_organique IS NOT NULL
      AND annee_civile IN (SELECT annee_civile FROM dotation_hod)`).run();
}

/* LES POTS DE LUCIE PORTENT LES NOMS DES POTS IE DE HOD (écran 59A, 2026 et 2027) : G BES, I publics infra-scolarisés, K cabinet.
   L'inclusion n'a pas de pot à la Fédération : son pot vaut 0, tout ce qui y est attribué retombe sur l'organique. Une fois. */
export function nommerPotsHod() {
  if (db.prepare("SELECT 1 FROM lucie_config WHERE cle = 'pots_hod_2026'").get()) return;
  const nommer = db.prepare('UPDATE enveloppe_externe SET label = ? WHERE code = ? AND annee_civile >= 2026');
  nommer.run('G — BES (AeSI)', 'AESI');
  nommer.run('I — Formation des publics infra-scolarisés', 'QUAL');
  nommer.run('K — Octroi périodes cabinet, projets transversaux', 'CF');
  db.prepare(`UPDATE enveloppe_externe SET label = 'Inclusion — pas de pot à la Fédération (imputé à l''organique)', periodes_b = 0, illimite = 0
    WHERE code = 'INCL' AND annee_civile >= 2026`).run();
  db.prepare("INSERT OR IGNORE INTO lucie_config (cle, valeur) VALUES ('pots_hod_2026', date('now'))").run();
}

export function lireDotationHod() {
  const m = {};
  try { for (const r of db.prepare('SELECT * FROM dotation_hod').all()) m[r.annee_civile] = r; } catch { /* */ }
  return m;
}
