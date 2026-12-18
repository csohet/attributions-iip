// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE SIMULATEUR DES SALLES DU CAMPUS — routes (`/api/simulateur-salles`). Métier : `lib/simulateurSalles.js`.
 *
 * `GET /public/:jeton` est PUBLIC : c'est la porte des collègues de la HELB, qui n'ont pas de compte Lucie. Le jeton fait foi,
 * il ne rend que la simulation (des cours, des salles, des effectifs : aucune donnée personnelle). « Nouveau lien » coupe l'ancien.
 * Le reste (déposer l'export, lister, créer ou couper le lien, retirer) : direction et secrétariat.
 */
import { Router } from 'express';
import db from '../db/index.js';
import { authRequired, roleRequired } from '../middleware/auth.js';
import { migrerAttributionSalles, attributionDe, enregistrerProposition, decider, valider, rouvrir, repondre, pourLaHelb, commenterDepuisLeLien, lignesHyperplanning, classeurHyperplanning } from '../lib/attributionSalles.js';
import { lireCalendrierStages } from '../lib/stagesCalendrier.js';
import { classeurRempli } from '../lib/examensJanvier.js';
import { completerJanvier } from '../lib/completerJanvier.js';
import { migrerSurveillancesJanvier, bancsExamens, poserBancs, poserDamier, modelesExamens, poserModelesExamens, poserRegleSurveillants, modelesDeDepart, chargesEnseignants, poserSurveillant, defaireSurveillant, surveillancesPosees } from '../lib/surveillancesJanvier.js';
import { migrerConfigExamens, configurationExamens, poserConfig, adopterComposition, retirerComposition } from '../lib/configExamens.js';
import { migrerHoraireSurMesure, migrerPersonnesExamens, personnesExamens, reunirNoms, separerNom, poserPersonne, chargesSaisies, proposerDeplacements, deciderDeplacement, adopterSimulation, poserRenfort, disponibilitesExamens, poserSurveillances, deplacementsDe } from '../lib/horaireSurMesure.js';
import { migrerRetouchesJanvier, retouchesJanvier, retoucher, validerJanvier, rouvrirJanvier, viderJanvier } from '../lib/retouchesJanvier.js';
import { migrerSimulateurSalles, composerSimulation, nouveauLienSalles, revoquerLienSalles, lienActifSalles, simulationDuJeton, simulationAJour, donneesServies, composerExamens, MOTEUR, lireExport, capacites, physiques } from '../lib/simulateurSalles.js';
import { migrerLocauxCampus, listeLocaux, poserLocal, poserRapprochement, poserLocalPlan, locauxDesPlansCorriges, besoinsPoses, uesDeLucie, rattachements, etatRattachements, gesteRattachement, poserBesoin, importerLocaux, importerBesoins, TYPES } from '../lib/locauxCampus.js';
import { reglagePertes, poserReglagePertes } from '../lib/pertesSalles.js';
import { vueDisponibilites, agendaDe, poserAgenda } from '../lib/disposCampus.js';
import { entreeMoteur } from '../lib/entreeMoteur.js';
import { accesDuJeton, preparerCode, verifierCode, creerAcces, listeAcces, retirerAcces, oublierAppareils, masquer, COOKIE, DUREE_COOKIE_MS } from '../lib/accesPersonnelSalles.js';
import { envoyerEmail } from '../services/mailer.js';
import { anneeDeTravail } from '../helpers/annee.js';
import { migrerHoraireCampus, changementsActifs, appliquerChangements, horaireServi, poserChangement, retirerChangement, validerHoraire, rouvrirHoraire, classeurChangements } from '../lib/horaireCampus.js';

try { migrerSimulateurSalles(); } catch (e) { console.error('[migration] simulateur des salles :', e.message); }
try { migrerRetouchesJanvier(); } catch (e) { console.error('[migration] session de janvier :', e.message); }
try { migrerHoraireSurMesure(); migrerPersonnesExamens(); } catch (e) { console.error('[migration] horaire sur mesure :', e.message); }
try { migrerConfigExamens(); } catch (e) { console.error("[migration] configurateur d’examens :", e.message); }
try { migrerSurveillancesJanvier(); } catch (e) { console.error('[migration] surveillances de janvier :', e.message); }
try { migrerAttributionSalles(); } catch (e) { console.error('[migration] attribution des salles :', e.message); }
try { migrerHoraireCampus(); } catch (e) { console.error('[migration] horaire du campus :', e.message); }
try { migrerLocauxCampus(); } catch (e) { console.error('[migration] locaux du campus :', e.message); }

const r = Router();
const base = () => (process.env.LUCIE_URL || 'https://www.lucie-iip.be').replace(/\/+$/, '');
const qui = req => req.user?.nom || req.user?.email || 'Lucie';
const gerer = [authRequired, roleRequired('admin', 'editeur')];
const essaye = f => (req, res) => { try { res.json(f(Number(req.params.id), req)); } catch (e) { res.status(e.status || 400).json({ error: e.message }); } };
const anneeActive = () => db.prepare('SELECT code FROM annee_scolaire WHERE active = 1').get()?.code;

const classeur = (b64, quoi) => {
  const s = String(b64 || '').replace(/^data:[^,]*,/, '');
  if (!s) return null;
  let buf; try { buf = Buffer.from(s, 'base64'); } catch { buf = null; }
  if (!buf || buf.length < 100 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error(`${quoi} n’est pas un classeur Excel (.xlsx).`);
  return buf;
};

// La porte publique, AVANT les routes paramétriques. Même réponse pour un jeton faux ou coupé : rien ne se devine.
const ipDe = req => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
/** La porte du lien : le jeton et, s'il en porte un, le code. Rend l'identifiant de la simulation, ou répond le refus. */
function parLeLien(req, res) {
  const v = simulationDuJeton(req.params.jeton, { code: req.get('X-Code-Acces') || '', ip: ipDe(req), req });
  if (v.refus === 'appareil') { res.status(401).json({ appareil_requis: true, nom: v.acces.nom, email: masquer(v.acces.email) }); return null; }
  if (v.refus === 'code') { res.status(401).json({ code_requis: true }); return null; }
  if (v.refus === 'code_faux') { res.status(401).json({ code_requis: true, error: 'Ce code n’est pas le bon.' }); return null; }
  if (v.refus === 'trop') { res.status(429).json({ code_requis: true, error: 'Trop d’essais. Réessayez dans un quart d’heure.' }); return null; }
  if (!v.simulation) { res.status(404).json({ error: 'Ce lien n’existe pas ou a été remplacé. Demandez le nouveau lien à l’Institut Ilya Prigogine.' }); return null; }
  req.droitLien = v.droit; req.personnel = v.personnel || null;
  return v.simulation.id;
}

/* ─── L'horaire des locaux du campus : les changements posés sur l'export (`lib/horaireCampus.js`) ─── */
async function horaireDe(id) {
  const s = db.prepare('SELECT id, fichier_export FROM salles_simulation WHERE id = ?').get(id);
  if (!s) { const e = new Error('Simulation introuvable.'); e.status = 404; throw e; }
  if (!s.fichier_export) { const e = new Error('Cette simulation a été composée avant que Lucie garde l’export : composez-en une nouvelle.'); e.status = 409; throw e; }
  const rows = await lireExport(s.fichier_export);
  const pieces = appliquerChangements(rows, changementsActifs(id));
  return { rows, pieces, servi: horaireServi(id, pieces, { salles: capacites(), physiques }) };
}
/** Après un changement : la simulation se recompose sur l'horaire modifié ; l'écran reçoit l'horaire et les données à jour. */
async function recomposer(id) {
  const s = db.prepare('SELECT * FROM salles_simulation WHERE id = ?').get(id);
  const { resume, donnees } = await composerSimulation({ exportBuf: s.fichier_export, helbBuf: s.fichier_helb || null, annee: s.annee_scolaire, changements: changementsActifs(id) });
  db.prepare("UPDATE salles_simulation SET resume = ?, donnees = ?, moteur = ?, compose_le = datetime('now') WHERE id = ?").run(JSON.stringify(resume), JSON.stringify(donnees), MOTEUR, id);
  return { horaire: (await horaireDe(id)).servi, donnees: donneesServies(db.prepare('SELECT * FROM salles_simulation WHERE id = ?').get(id)) };
}
/** Un geste sur l'horaire : `f(id, pieces, req)` écrit, puis la simulation se recompose. */
const gesteHoraire = (f, auteur) => async (req, res, id) => {
  try { const { pieces, rows } = await horaireDe(id); f(id, pieces, req, auteur(req), rows); res.json(await recomposer(id)); }
  catch (e) { res.status(e.status || 400).json({ error: e.message }); }
};
const GESTES = {
  poser: (id, pieces, req, a) => poserChangement(id, req.body || {}, pieces, a),
  // Un lot (la proposition de l'étape « Placer ») : tout ou rien, chaque changement posé sur l'horaire laissé par le précédent.
  lot: (id, pieces, req, a, rows) => {
    const l = Array.isArray(req.body?.changements) ? req.body.changements.slice(0, 500) : [];
    if (!l.length) { const e = new Error('Aucun changement à poser.'); e.status = 400; throw e; }
    db.transaction(() => { let p = pieces; for (const c of l) { poserChangement(id, c, p, a); p = appliquerChangements(rows, changementsActifs(id)); } })();
  },
  retirer: (id, _p, req, a) => retirerChangement(id, Number(req.params.cid), { ...a, motif: req.body?.motif }),
  valider: (id, _p, _req, a) => validerHoraire(id, a),
  rouvrir: (id, _p, req, a) => rouvrirHoraire(id, { ...a, motif: req.body?.motif }),
};
const envoyerClasseur = async (res, id) => {
  const buf = await classeurChangements(id);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Horaire_campus_changements_${id}.xlsx"`);
  res.send(Buffer.from(buf));
};
// Par le lien en écriture : le nom se donne une fois (en-tête X-Auteur) ; il signe chaque geste, « (lien de l'ASBL) ».
const auteurLien = req => {
  if (req.personnel) return { par: `${req.personnel.nom} (accès personnel)`, lien: true };
  let n = ''; try { n = decodeURIComponent(req.get('X-Auteur') || ''); } catch { n = ''; }
  n = n.trim().slice(0, 60);
  if (n.length < 2) { const e = new Error('Donnez votre nom : il signe chaque changement.'); e.status = 400; throw e; }
  return { par: `${n} (lien de l’ASBL)`, lien: true };
};
const ecritureParLien = (req, res) => {
  const id = parLeLien(req, res); if (id == null) return null;
  if (req.droitLien !== 'ecriture' && req.droitLien !== 'complet') { res.status(403).json({ error: 'Ce lien permet de lire, pas de modifier.' }); return null; }
  return id;
};
/* L'ACCÈS PERSONNEL : reconnaître un nouvel appareil par un code envoyé à l'adresse de la personne (lib/accesPersonnelSalles.js). */
r.post('/public/:jeton/appareil/code', async (req, res) => {
  const a = accesDuJeton(req.params.jeton);
  if (!a) return res.status(404).json({ error: 'Ce lien n’existe pas ou a été retiré. Demandez-en un à l’Institut Ilya Prigogine.' });
  try {
    const code = preparerCode(a);
    await envoyerEmail({ to: a.email, subject: `Votre code d’accès : ${code} — Horaires et logistique`,
      text: `Bonjour ${a.nom},\n\nVotre code pour ouvrir Horaires et logistique (campus Erasme) sur cet appareil : ${code}\n\nIl vaut dix minutes. Si vous n’avez rien demandé, ignorez ce message.\n\nInstitut Ilya Prigogine`,
      html: `<p>Bonjour ${a.nom.replace(/[<>&]/g, '')},</p><p>Votre code pour ouvrir <b>Horaires et logistique</b> (campus Erasme) sur cet appareil :</p><p style="font-size:24px;letter-spacing:4px"><b>${code}</b></p><p>Il vaut dix minutes. Si vous n’avez rien demandé, ignorez ce message.</p><p>Institut Ilya Prigogine</p>` });
    res.json({ ok: true, email: masquer(a.email) });
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Le code n’a pas pu partir. Réessayez dans un moment.' }); }
});
r.post('/public/:jeton/appareil/verifier', (req, res) => {
  const a = accesDuJeton(req.params.jeton);
  if (!a) return res.status(404).json({ error: 'Ce lien n’existe pas ou a été retiré.' });
  try {
    const jeton = verifierCode(a, req.body?.code, req.get('user-agent') || '');
    res.cookie(COOKIE(a.id), jeton, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/simulateur-salles', maxAge: DUREE_COOKIE_MS });
    res.json({ ok: true });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
r.get('/public/:jeton/horaire', async (req, res) => {
  const id = parLeLien(req, res); if (id == null) return;
  try { res.setHeader('Cache-Control', 'private, no-store'); res.json({ ...(await horaireDe(id)).servi, ecriture: req.droitLien === 'ecriture' || req.droitLien === 'complet' }); }
  catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
const auteurSur = req => { try { return auteurLien(req); } catch (e) { req.erreurAuteur = e; return null; } };
for (const [chemin, geste, verbe] of [['/horaire/changement', 'poser', 'post'], ['/horaire/changements', 'lot', 'post'], ['/horaire/changement/:cid', 'retirer', 'delete'], ['/horaire/valider', 'valider', 'post'], ['/horaire/rouvrir', 'rouvrir', 'post']]) {
  r[verbe](`/public/:jeton${chemin}`, (req, res) => {
    const id = ecritureParLien(req, res); if (id == null) return;
    if (req.personnel && (geste === 'valider' || geste === 'rouvrir')) return res.status(403).json({ error: 'Valider ou rouvrir l’horaire reste à la direction et au secrétariat de l’IIP.' });
    const a = auteurSur(req); if (!a) return res.status(400).json({ error: req.erreurAuteur.message });
    return gesteHoraire(GESTES[geste], () => a)(req, res, id);
  });
}
r.get('/public/:jeton/horaire.xlsx', async (req, res) => {
  const id = ecritureParLien(req, res); if (id == null) return;
  if (req.personnel) return res.status(403).json({ error: 'Le fichier pour Hyperplanning se sort dans Lucie, par la direction ou le secrétariat.' });
  try { await envoyerClasseur(res, id); } catch (e) { res.status(400).json({ error: e.message }); }
});
r.get('/public/:jeton', async (req, res) => {
  const id = parLeLien(req, res); if (id == null) return;
  const s = await simulationAJour(id);
  if (!s) return res.status(404).json({ error: 'Ce lien n’existe pas ou a été remplacé. Demandez le nouveau lien à l’Institut Ilya Prigogine.' });
  res.setHeader('Cache-Control', 'private, no-store');
  // LA PROPOSITION DE SALLES : la HELB la lit et la commente par le même lien.
  res.json({ nom: s.nom, cree_le: s.cree_le, donnees: donneesServies(s), attribution: pourLaHelb(id), droit: req.droitLien || 'lecture', personnel: req.personnel ? { nom: req.personnel.nom } : null });
});
/* La HELB accepte ou refuse les déplacements de SES examens par son lien (avec son code) ; son nom signe la décision. */
r.get('/public/:jeton/examens/deplacements', (req, res) => { const id = parLeLien(req, res); if (id == null) return; res.json(deplacementsDe(id)); });
r.put('/public/:jeton/examens/deplacement', (req, res) => {
  const id = parLeLien(req, res); if (id == null) return;
  const brut = req.get('X-Auteur') || req.body?.auteur || ''; let dec = brut; try { dec = decodeURIComponent(brut); } catch { /* tel quel */ }
  const n = String(dec).replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!req.personnel && n.length < 2) return res.status(400).json({ error: 'Donnez votre nom : il signe la décision.' });
  try { res.json(deciderDeplacement(id, req.body || {}, req.personnel ? `${req.personnel.nom} (accès personnel)` : `${n} (lien de la HELB)`, 'HELB')); }
  catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
r.post('/public/:jeton/commentaire', (req, res) => {
  const id = parLeLien(req, res); if (id == null) return;
  try { res.json({ attribution: commenterDepuisLeLien(id, req.body || {}, ipDe(req)) }); }
  catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});

r.get('/', ...gerer, (req, res) => {
  const l = db.prepare(`SELECT id, nom, annee_scolaire, resume, cree_par, cree_le, compose_le, fichier_export IS NOT NULL AS garde, json_extract(stages, '$.nJours') AS stages_jours, json_array_length(json_extract(examens, '$.lignes')) AS examens_lignes FROM salles_simulation ORDER BY id DESC`).all();
  res.json(l.map(x => ({ ...x, resume: x.resume ? JSON.parse(x.resume) : null, lien: lienActifSalles(x.id), lien_ecriture: lienActifSalles(x.id, 'ecriture'), lien_complet: lienActifSalles(x.id, 'complet') })));
});

r.post('/import', ...gerer, async (req, res) => {
  const nom = String(req.body?.nom || '').trim();
  if (!nom) return res.status(400).json({ error: 'Donnez un nom à la simulation (par exemple « Erasme, Q1 2026-2027 »).' });
  let exportBuf, helbBuf;
  try { exportBuf = classeur(req.body?.export, 'L’export Hyperplanning'); helbBuf = classeur(req.body?.helb, 'Le fichier des inscrits de la HELB'); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  if (!exportBuf) return res.status(400).json({ error: 'Déposez l’export Hyperplanning des locaux.' });
  const annee = req.body?.annee || anneeActive();
  // UN FICHIER DE LA HELB REFUSÉ N'EMPÊCHE PAS D'ENREGISTRER (« je dois importer à chaque fois, ce n'est pas
  // possible » — chaque essai échouait sur le fichier de la HELB, et rien n'était gardé, pas même l'export). La simulation se compose
  // avec l'export seul, l'avertissement dit pourquoi, et le fichier de la HELB s'ajoute ensuite à la simulation (PUT /:id/helb).
  try {
    let composee, avertissement = null;
    try { composee = await composerSimulation({ exportBuf, helbBuf, annee }); }
    catch (e) {
      if (!helbBuf || !/HELB/.test(e.quoi || '')) throw e;
      avertissement = `${e.quoi} ne se lit pas : ${e.message}. La simulation est enregistrée sans lui ; déposez le bon fichier sur la simulation (« Déposer le fichier de la HELB »).`;
      helbBuf = null; composee = await composerSimulation({ exportBuf, helbBuf: null, annee });
    }
    const { resume, donnees } = composee;
    if (req.body?.simulation) return res.json({ simulation: true, resume, avertissement });
    const id = db.prepare(`INSERT INTO salles_simulation (nom, annee_scolaire, resume, donnees, cree_par, fichier_export, fichier_helb, moteur, compose_le)
      VALUES (?,?,?,?,?,?,?,?,datetime('now'))`).run(nom, annee, JSON.stringify(resume), JSON.stringify(donnees), qui(req), exportBuf, helbBuf || null, MOTEUR).lastInsertRowid;
    res.json({ ok: true, id, resume, avertissement });
  } catch (e) { res.status(400).json({ error: `${e.quoi || 'Le fichier'} ne se lit pas : ${e.message}` }); }
});

/** Ajouter ou remplacer le fichier de la HELB d'une simulation gardée : l'export reste celui déposé. */
r.put('/:id/helb', ...gerer, async (req, res) => {
  const s = db.prepare('SELECT id, annee_scolaire, fichier_export FROM salles_simulation WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Simulation introuvable.' });
  if (!s.fichier_export) return res.status(409).json({ error: 'Cette simulation a été composée avant que Lucie garde les fichiers : composez-en une nouvelle.' });
  let helbBuf;
  try { helbBuf = classeur(req.body?.helb, 'Le fichier des inscrits de la HELB'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!helbBuf) return res.status(400).json({ error: 'Choisissez le fichier des inscrits par UE de la HELB.' });
  try {
    const { resume, donnees } = await composerSimulation({ exportBuf: s.fichier_export, helbBuf, annee: s.annee_scolaire });
    db.prepare(`UPDATE salles_simulation SET fichier_helb = ?, resume = ?, donnees = ?, moteur = ?, compose_le = datetime('now') WHERE id = ?`)
      .run(helbBuf, JSON.stringify(resume), JSON.stringify(donnees), MOTEUR, s.id);
    const ex = db.prepare('SELECT fichier_examens FROM salles_simulation WHERE id = ?').get(s.id)?.fichier_examens;
    if (ex) db.prepare('UPDATE salles_simulation SET examens = ? WHERE id = ?').run(JSON.stringify(await composerExamens(ex, { helbBuf, annee: s.annee_scolaire })), s.id);
    res.json({ ok: true, resume });
  } catch (e) { res.status(400).json({ error: `${e.quoi || 'Le fichier'} ne se lit pas : ${e.message}` }); }
});

/** LE CALENDRIER DES STAGES : déposé une fois sur la simulation, lu et gardé ; la composition n'en dépend pas. */
r.put('/:id/stages', ...gerer, async (req, res) => {
  const s = db.prepare('SELECT id FROM salles_simulation WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Simulation introuvable.' });
  let buf;
  try { buf = classeur(req.body?.stages, 'Le calendrier des stages'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!buf) return res.status(400).json({ error: 'Choisissez le calendrier des stages (.xlsx).' });
  try {
    const c = await lireCalendrierStages(buf);
    db.prepare('UPDATE salles_simulation SET fichier_stages = ?, stages = ? WHERE id = ?').run(buf, JSON.stringify(c), s.id);
    res.json({ ok: true, jours: c.nJours, classes: c.classes.length, sansFormation: c.classes.filter(x => !x[1]).map(x => x[0]) });
  } catch (e) { res.status(400).json({ error: `Le calendrier des stages ne se lit pas : ${e.message}` }); }
});
r.delete('/:id/stages', ...gerer, (req, res) => {
  res.json({ ok: true, retire: db.prepare('UPDATE salles_simulation SET fichier_stages = NULL, stages = NULL WHERE id = ?').run(Number(req.params.id)).changes });
});

/** LA SESSION DE JANVIER : l'horaire des examens du campus, déposé une fois ; Lucie y met les effectifs et propose les locaux. */
r.put('/:id/examens', ...gerer, async (req, res) => {
  const s = db.prepare('SELECT id, annee_scolaire, fichier_helb FROM salles_simulation WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Simulation introuvable.' });
  let buf;
  try { buf = classeur(req.body?.examens, 'L’horaire des examens'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!buf) return res.status(400).json({ error: 'Choisissez l’horaire des examens (.xlsx).' });
  try {
    const x = await composerExamens(buf, { helbBuf: s.fichier_helb, annee: s.annee_scolaire });
    db.prepare('UPDATE salles_simulation SET fichier_examens = ?, examens = ? WHERE id = ?').run(buf, JSON.stringify(x), s.id);
    res.json({ ok: true, lignes: x.lignes.length, connus: x.lignes.filter(l => l.eff != null).length, helb: x.helb });
  } catch (e) { res.status(400).json({ error: `L’horaire des examens ne se lit pas : ${e.message}` }); }
});
/** Compléter la session avec un fichier de section ou un horaire des surveillances : simulation d'abord (`ecrire` absent). */
r.post('/:id/examens/completer', ...gerer, async (req, res) => {
  let buf;
  try { buf = classeur(req.body?.fichier, 'Le fichier de section'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!buf) return res.status(400).json({ error: 'Choisissez le fichier (.xlsx).' });
  try { res.json(await completerJanvier(Number(req.params.id), buf, { ecrire: req.body?.ecrire === true }, qui(req))); }
  catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
r.delete('/:id/examens', ...gerer, essaye((id, req) => viderJanvier(id, qui(req))));
/** Retoucher, valider, rouvrir la session de janvier. Rouvrir : la direction. */
r.get('/:id/examens/retouches', ...gerer, essaye(id => retouchesJanvier(id)));
r.put('/:id/examens/retouche', ...gerer, essaye((id, req) => retoucher(id, req.body || {}, qui(req))));
/* LE GESTIONNAIRE DES EXAMENS : le plan des bancs des locaux, et les surveillants posés à la main (`lib/surveillancesJanvier.js`). */
r.get('/:id/examens/charges', ...gerer, repondre2(req => { const c = chargesEnseignants(Number(req.params.id)); return { ...c, enseignants: [...c.enseignants, ...chargesSaisies()] }; }));
/* LES PERSONNES DE LA SESSION : noms réunis (pour tout le campus) et charge saisie des personnes sans fiche (la HELB). */
// LES DISPONIBILITÉS DE TOUT LE CAMPUS (étape 2) : IIP par l'agenda de l'enseignant, HELB et ASBL par le même mécanisme.
const peindre = [authRequired, roleRequired('admin', 'editeur', 'coordination')];
// CE QUE LE MOTEUR D'HORAIRE DU CAMPUS REÇOIT : les demandes du laboratoire pour toutes les sections, les locaux, les disponibilités.
r.get('/campus/moteur/entree', ...gerer, repondre2(req => entreeMoteur(String(req.query.annee || anneeDeTravail(req)), { sections: req.query.sections ? String(req.query.sections).split(',') : null })));
r.get('/campus/disponibilites', ...peindre, repondre2(req => vueDisponibilites(String(req.query.annee || anneeDeTravail(req)))));
r.get('/campus/disponibilites/agenda', ...peindre, repondre2(req => agendaDe(String(req.query.type || ''), String(req.query.cible || ''))));
r.put('/campus/disponibilites/agenda', ...peindre, repondre2(req => poserAgenda(req.body || {}, qui(req))));
r.get('/campus/examens-personnes', ...gerer, repondre2(() => personnesExamens()));
r.put('/campus/examens-personnes/reunir', ...gerer, repondre2(req => reunirNoms(req.body || {}, qui(req))));
r.put('/campus/examens-personnes/separer', ...gerer, repondre2(req => separerNom(req.body || {})));
r.put('/campus/examens-personnes/personne', ...gerer, repondre2(req => poserPersonne(req.body || {}, qui(req))));
r.get('/campus/examens-modeles', ...gerer, repondre2(() => ({ ...modelesExamens(), depart: modelesDeDepart() })));
r.put('/campus/examens-modeles', authRequired, roleRequired('admin'), repondre2(req => poserModelesExamens(req.body || {})));
r.get('/campus/examens-bancs', ...gerer, repondre2(() => bancsExamens()));
r.put('/campus/examens-bancs', ...gerer, repondre2(req => poserBancs(req.body || {}, qui(req))));
r.put('/campus/examens-surveillance', ...gerer, repondre2(req => poserRegleSurveillants(req.body || {}, qui(req))));
r.put('/campus/examens-damier', ...gerer, repondre2(req => poserDamier(req.body || {}, qui(req))));
r.get('/:id/examens/surveillants', ...gerer, essaye(id => surveillancesPosees(id)));
r.post('/:id/examens/surveillants', ...gerer, essaye((id, req) => poserSurveillant(id, req.body || {}, qui(req))));
r.delete('/:id/examens/surveillants/:sid', ...gerer, essaye((id, req) => defaireSurveillant(id, req.params.sid, qui(req))));
/* L'HORAIRE SUR MESURE (`lib/horaireSurMesure.js`) : disponibilités, déplacements proposés et décidés, renforts, surveillances en lot.
 * L'IIP décide ses déplacements ici ; la HELB décide les siens par son lien (plus bas). */
r.get('/:id/examens/disponibilites', ...gerer, essaye((id, req) => disponibilitesExamens(id, { du: req.query.du, au: req.query.au })));
r.put('/:id/examens/deplacements', ...gerer, essaye((id, req) => proposerDeplacements(id, req.body?.deplacements, qui(req))));
r.put('/:id/examens/deplacement', ...gerer, essaye((id, req) => deciderDeplacement(id, req.body || {}, qui(req), req.user?.lien_salles ? null : 'IIP')));   // le lien « accès complet » décide pour les deux écoles
/* LE CONFIGURATEUR D'EXAMENS ET LA COMPOSITION DE LA SESSION (`lib/configExamens.js`). */
r.get('/:id/examens/config', ...gerer, essaye(id => configurationExamens(id)));
r.put('/:id/examens/config', ...gerer, essaye((id, req) => poserConfig(id, req.body || {}, qui(req))));
r.post('/:id/examens/composition', ...gerer, essaye((id, req) => adopterComposition(id, req.body || {}, qui(req))));
r.delete('/:id/examens/composition', ...gerer, essaye((id, req) => retirerComposition(id, qui(req))));
r.post('/:id/examens/simulation/adopter', ...gerer, essaye((id, req) => adopterSimulation(id, req.body || {}, qui(req), retoucher, req.user?.lien_salles ? '*' : 'IIP')));
r.put('/:id/examens/renfort', ...gerer, essaye((id, req) => poserRenfort(id, req.body || {}, qui(req))));
r.post('/:id/examens/surveillants/lot', ...gerer, essaye((id, req) => poserSurveillances(id, req.body?.surveillances, qui(req), poserSurveillant)));
r.post('/:id/examens/valider', ...gerer, essaye((id, req) => validerJanvier(id, qui(req))));
r.post('/:id/examens/rouvrir', authRequired, roleRequired('admin'), essaye((id, req) => rouvrirJanvier(id, req.body?.motif, qui(req))));
/** Le même classeur, rempli des effectifs et des locaux proposés à l'écran. */
r.post('/:id/examens/fichier', ...gerer, async (req, res) => {
  const s = db.prepare('SELECT id, fichier_examens FROM salles_simulation WHERE id = ?').get(Number(req.params.id));
  if (!s?.fichier_examens) return res.status(404).json({ error: 'Aucun horaire des examens déposé sur cette simulation.' });
  try {
    const buf = await classeurRempli(s.fichier_examens, req.body?.affect || {});
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Examens_janvier_locaux_${s.id}.xlsx"`);
    res.send(Buffer.from(buf));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

/* ─── L'attribution des locaux ─── */
r.get('/:id/attribution', ...gerer, essaye(id => attributionDe(id)));
r.post('/:id/attribution', ...gerer, essaye((id, req) => enregistrerProposition(id, req.body || {}, qui(req))));
r.put('/:id/attribution/decisions', ...gerer, essaye((id, req) => decider(id, req.body?.decisions, qui(req))));
r.post('/:id/attribution/valider', ...gerer, essaye((id, req) => valider(id, req.body?.mot, qui(req))));
r.post('/:id/attribution/rouvrir', ...gerer, essaye((id, req) => rouvrir(id, req.body?.motif, qui(req))));
r.post('/:id/attribution/commentaires/:cid/repondre', ...gerer, essaye((id, req) => repondre(id, Number(req.params.cid), req.body?.texte, qui(req))));
r.get('/:id/attribution/hyperplanning', ...gerer, async (req, res) => {
  try { res.json(await lignesHyperplanning(Number(req.params.id))); } catch (e) { res.status(400).json({ error: e.message }); }
});
r.get('/:id/attribution/hyperplanning.xlsx', ...gerer, async (req, res) => {
  const id = Number(req.params.id);
  const a = attributionDe(id).attribution;
  if (a?.statut !== 'valide') return res.status(409).json({ error: 'Validez d’abord la répartition : le fichier ne sort qu’après.' });
  try {
    const buf = await classeurHyperplanning(id);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Salles_a_changer_Hyperplanning_${id}.xlsx"`);
    res.send(Buffer.from(buf));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

/* ─── Les locaux du campus et les besoins des cours (`lib/locauxCampus.js`) ─── */
const enBuffer = b64 => { const s = String(b64 || '').replace(/^data:[^,]*,/, ''); const b = Buffer.from(s, 'base64'); if (b.length < 10) { const e = new Error('Choisissez un fichier.'); e.status = 400; throw e; } return b; };
const derniereSimulation = () => { try { return db.prepare('SELECT max(id) m FROM salles_simulation').get()?.m || null; } catch { return null; } };
const nomsDeLHoraire = async id => { if (!id) return []; try { return (await horaireDe(id)).servi.salles.map(x => x.nom); } catch { return []; } };
const LOCAUX = {
  lire: async id => ({ types: TYPES, locaux: listeLocaux(await nomsDeLHoraire(id)), plan_locaux: locauxDesPlansCorriges() }),
  renommer: (req, a) => { poserLocalPlan(req.body || {}, a.par); return { ok: true }; },
  poser: (req, a) => { poserLocal(req.body?.nom, req.body || {}, a.par); return { ok: true }; },
  rapprocher: (req, a) => { for (const x of [].concat(req.body?.salles || req.body || [])) poserRapprochement(x.nom, x, a.par); return { ok: true }; },
  importer: async (req, a) => importerLocaux(enBuffer(req.body?.fichier), { ecrire: req.body?.ecrire !== false, par: a.par,
    noms: await nomsDeLHoraire(a.id ?? (Number(req.body?.simulation) || derniereSimulation())) }),
  besoins: () => ({ types: TYPES, besoins: [...besoinsPoses().values()], ues: uesDeLucie(), ...etatRattachements() }),
  rattacher: (req, a) => ({ ok: true, ...gesteRattachement(req.body || {}, a.par) }),
  poserBesoin: (req, a) => { poserBesoin(req.body || {}, a.par); return { ok: true }; },
  importerBesoins: (req, a) => importerBesoins(enBuffer(req.body?.fichier), { ecrire: req.body?.ecrire !== false, par: a.par }),
};
const repondreF = f => async (req, res) => { try { res.json(await f()); } catch (e) { res.status(e.status || 400).json({ error: e.message }); } };
r.get('/public/:jeton/locaux', (req, res) => { const id = parLeLien(req, res); if (id == null) return; return repondreF(() => LOCAUX.lire(id))(req, res); });
/* LES PERTES : le réglage de la période, lu par le lien (ASBL, HELB) ; seule Lucie le modifie (Configuration → Effectifs et pertes). */
r.get('/public/:jeton/pertes', (req, res) => { const id = parLeLien(req, res); if (id == null) return; return repondreF(() => reglagePertes(id))(req, res); });
r.get('/public/:jeton/besoins', (req, res) => { const id = parLeLien(req, res); if (id == null) return; return repondreF(() => LOCAUX.besoins())(req, res); });
for (const [chemin, f, verbe] of [['/locaux/plan', 'renommer', 'put'], ['/locaux/rapprocher', 'rapprocher', 'put'], ['/locaux', 'poser', 'put'], ['/locaux/import', 'importer', 'post'], ['/besoins', 'poserBesoin', 'put'], ['/besoins/import', 'importerBesoins', 'post'], ['/formations', 'rattacher', 'put']]) {
  r[verbe](`/public/:jeton${chemin}`, (req, res) => {
    const id = ecritureParLien(req, res); if (id == null) return;
    const a = auteurSur(req); if (!a) return res.status(400).json({ error: req.erreurAuteur.message });
    return repondreF(() => LOCAUX[f](req, { ...a, id }))(req, res);
  });
}
r.get('/campus/locaux', ...gerer, repondre2(req => LOCAUX.lire(Number(req.query.sim) || null)));
r.get('/campus/besoins', ...gerer, repondre2(() => LOCAUX.besoins()));
r.put('/campus/locaux/plan', ...gerer, repondre2(req => LOCAUX.renommer(req, { par: qui(req) })));
r.put('/campus/locaux/rapprocher', ...gerer, repondre2(req => LOCAUX.rapprocher(req, { par: qui(req) })));
r.put('/campus/locaux', ...gerer, repondre2(req => LOCAUX.poser(req, { par: qui(req) })));
r.post('/campus/locaux/import', ...gerer, repondre2(req => LOCAUX.importer(req, { par: qui(req) })));
r.put('/campus/besoins', ...gerer, repondre2(req => LOCAUX.poserBesoin(req, { par: qui(req) })));
r.put('/campus/formations', ...gerer, repondre2(req => LOCAUX.rattacher(req, { par: qui(req) })));
r.post('/campus/besoins/import', ...gerer, repondre2(req => LOCAUX.importerBesoins(req, { par: qui(req) })));
function repondre2(f) { return async (req, res) => { try { res.json(await f(req)); } catch (e) { res.status(e.status || 400).json({ error: e.message }); } }; }

/* ─── L'horaire du campus, dans Lucie : direction et secrétariat ─── */
const auteurLucie = req => ({ par: qui(req), lien: false });
r.get('/:id/horaire', ...gerer, async (req, res) => {
  try { res.json({ ...(await horaireDe(Number(req.params.id))).servi, ecriture: true }); } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
r.get('/:id/pertes', ...gerer, essaye(id => reglagePertes(id)));
r.put('/:id/pertes', ...gerer, essaye((id, req) => poserReglagePertes(id, req.body || {}, qui(req))));
r.post('/:id/horaire/changements', ...gerer, (req, res) => gesteHoraire(GESTES.lot, auteurLucie)(req, res, Number(req.params.id)));
r.post('/:id/horaire/changement', ...gerer, (req, res) => gesteHoraire(GESTES.poser, auteurLucie)(req, res, Number(req.params.id)));
r.delete('/:id/horaire/changement/:cid', ...gerer, (req, res) => gesteHoraire(GESTES.retirer, auteurLucie)(req, res, Number(req.params.id)));
r.post('/:id/horaire/valider', ...gerer, (req, res) => gesteHoraire(GESTES.valider, auteurLucie)(req, res, Number(req.params.id)));
r.post('/:id/horaire/rouvrir', ...gerer, (req, res) => gesteHoraire(GESTES.rouvrir, auteurLucie)(req, res, Number(req.params.id)));
r.get('/:id/horaire.xlsx', ...gerer, async (req, res) => {
  try { await envoyerClasseur(res, Number(req.params.id)); } catch (e) { res.status(400).json({ error: e.message }); }
});

r.get('/:id', ...gerer, async (req, res) => {
  const s = await simulationAJour(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Simulation introuvable.' });
  res.json({ nom: s.nom, cree_le: s.cree_le, donnees: donneesServies(s) });
});

r.post('/:id/lien', ...gerer, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM salles_simulation WHERE id = ?').get(id)) return res.status(404).json({ error: 'Simulation introuvable.' });
  const code = String(req.body?.code || '').trim();
  const droit = ['ecriture', 'complet'].includes(req.body?.droit) ? req.body.droit : 'lecture';
  if (code && code.replace(/[\s./\-_]/g, '').length < 4) return res.status(400).json({ error: 'Le code d’accès doit compter au moins 4 caractères.' });
  // Le lien qui MODIFIE l'horaire (l'ASBL) porte toujours un code.
  if (droit !== 'lecture' && !code) return res.status(400).json({ error: 'Un lien qui permet de modifier l’horaire demande un code d’accès.' });
  const jeton = nouveauLienSalles(id, qui(req), code, droit);
  res.json({ ok: true, url: `${base()}/salles/${jeton}`, code: !!code });
});

r.get('/:id/acces', ...gerer, (req, res) => res.json(listeAcces(Number(req.params.id))));
r.post('/:id/acces', ...gerer, async (req, res) => {
  try {
    const jeton = creerAcces(Number(req.params.id), req.body || {}, qui(req));
    const url = `${base()}/salles/${jeton}`;
    let envoye = false;
    if (req.body?.envoyer !== false) {
      const nom = String(req.body.nom).trim(), mot = String(req.body?.mot || '').trim();
      try {
        await envoyerEmail({ to: String(req.body.email).trim(), subject: 'Votre accès à Horaires et logistique — campus Erasme',
          text: `Bonjour ${nom},\n\n${mot ? mot + '\n\n' : ''}Voici votre accès personnel à Horaires et logistique, l’outil commun du campus Erasme pour l’horaire des cours, les locaux et les examens :\n${url}\n\nÀ la première ouverture sur un appareil, un code vous sera envoyé à cette adresse. Ce lien est à votre nom : chacune de vos modifications sera signée de votre nom. Merci de ne pas le transférer.\n\n${qui(req)}\nInstitut Ilya Prigogine`,
          html: `<p>Bonjour ${nom.replace(/[<>&]/g, '')},</p>${mot ? `<p>${mot.replace(/[<>&]/g, '').replace(/\n/g, '<br>')}</p>` : ''}<p>Voici votre accès personnel à <b>Horaires et logistique</b>, l’outil commun du campus Erasme pour l’horaire des cours, les locaux et les examens :</p><p><a href="${url}">Ouvrir Horaires et logistique</a></p><p>À la première ouverture sur un appareil, un code vous sera envoyé à cette adresse. Ce lien est à votre nom : chacune de vos modifications sera signée de votre nom. Merci de ne pas le transférer.</p><p>${String(qui(req)).replace(/[<>&]/g, '')}<br>Institut Ilya Prigogine</p>` });
        envoye = true;
      } catch { envoye = false; }
    }
    res.json({ ok: true, url, envoye });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
r.delete('/:id/acces/:aid', ...gerer, (req, res) => res.json({ ok: true, retires: retirerAcces(Number(req.params.id), Number(req.params.aid), qui(req)) }));
r.delete('/:id/acces/:aid/appareils', ...gerer, (req, res) => res.json({ ok: true, oublies: oublierAppareils(Number(req.params.id), Number(req.params.aid)) }));
r.delete('/:id/lien', ...gerer, (req, res) => res.json({ ok: true, coupes: revoquerLienSalles(Number(req.params.id), ['ecriture', 'complet'].includes(req.query.droit) ? req.query.droit : 'lecture') }));

r.delete('/:id', ...gerer, (req, res) => {
  const id = Number(req.params.id);
  revoquerLienSalles(id);
  res.json({ ok: true, retirees: db.prepare('DELETE FROM salles_simulation WHERE id = ?').run(id).changes });
});

export default r;
