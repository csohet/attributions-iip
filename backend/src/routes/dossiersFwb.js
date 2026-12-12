// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * Configuration → Échanges → Dossiers pédagogiques (FWB) : la base relevée sur le site du CPEONS.
 * Lire : la direction et les rôles qui lisent la Configuration ; relever à la demande : la direction.
 */
import { Router } from 'express';
import { authRequired, roleRequired } from '../middleware/auth.js';
import { exporterNosDossiers, relireSiBesoin, bilanDossiers, chercherDossiers, ficheDossier, ficheLucie, fichierDossier, releverDossiers, releveEnCours } from '../lib/dossiersFwb.js';

import { chercherProjet, listeProjets, lireProjet, creerProjet, modifierProjet, supprimerProjet, garderDossiers, noterDossier,
  retirerDossier, documentProjet } from '../lib/moteurDossiers.js';

import { lireMicro, enregistrerMicro, cocher, changerNature, acquisDesUE, documentCahier, listeMicro, ETAPES_KIT,
  listeApprenants, ajouterApprenant, apprenantsDeLucie, modifierApprenant, retirerApprenant, evaluer, manquesDelivrance, delivrer, documentDelivrance,
  envoyerAttestations, TRANSVERSALES, estModele, nouveauLienMicro, revoquerLienMicro, lienActifMicro, projetDuLien, accesParCode, FELSI, estFelsi, chercherEsco, enregistrerEsco, edcDeLAttestation, ajouterEssais, retirerEssais } from '../lib/microcertification.js';

import { lireReglages, ecrireReglages, poserGeste, nouvelleVersionSiValidee, listeQuestions, ecrireQuestion, BLOCS } from '../lib/microCircuit.js';
import { convertisseur } from '../lib/convertisseurMicro.js';
import db from '../db/index.js';

const r = Router();
const garde = [authRequired, roleRequired('admin')];
/* LA FeLSI PAR LE CODE (page /microcertification) : sans session, l'en-tête X-Code-Acces ouvre Microcertifications. `portee(req)`
   rend [statut, message] pour refuser. Avec une session, c'est la garde de la direction. */
const ipCode = req => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
const gardeMC = portee => [(req, res, next) => {
  if (req.headers.authorization || !req.get('X-Code-Acces')) return authRequired(req, res, () => roleRequired('admin')(req, res, next));
  const v = accesParCode(req.get('X-Code-Acces'), ipCode(req));
  if (!v.ok) return res.status(v.refus === 'trop' ? 429 : 401).json({ code_requis: true, error: v.refus === 'trop' ? 'Trop d’essais. Réessayez dans un quart d’heure.' : 'Ce code n’est pas le bon.' });
  req.user = { nom_complet: FELSI }; req.felsi = true;
  const refus = portee && portee(req);
  if (refus) return res.status(refus[0]).json({ error: refus[1] });
  res.setHeader('Cache-Control', 'private, no-store');
  next();
}];
const surProjet = id => (estModele(id) ? 'modele' : estFelsi(id) ? 'felsi' : null);
const porteeProjet = req => {
  const q = surProjet(Number(req.params.id));
  if (!q) return [404, 'Projet inconnu.'];
  if (q === 'modele' && req.method !== 'GET') return [409, 'Le modèle se consulte ; créez votre propre microcertification pour essayer.'];
  return null;
};
const porteeApprenant = req => {
  const a = db.prepare(`SELECT projet_id FROM micro_apprenant WHERE id = ?`).get(Number(req.params.aid));
  if (!a) return [404, 'Apprenant inconnu.'];
  return porteeProjet({ method: req.method, params: { id: a.projet_id } });
};
const P = gardeMC(porteeProjet), A = gardeMC(porteeApprenant), LIRE = gardeMC(null);
const FERME = gardeMC(() => [403, 'Réservé à l’Institut Ilya Prigogine.']);
const erreur = (res, e) => res.status(e.status || 500).json({ error: e.message });

/* LE MOTEUR POUR UN PROJET DE CERTIFICATION, ET LES PROJETS (le panier). Lire : comme la base ; écrire : la direction. */
const qui = req => req.user?.nom_complet || req.user?.email || null;
const nombreOuNul = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
r.post('/moteur', ...LIRE, (req, res) => {
  try {
    const b = req.body || {};
    res.json(chercherProjet({ description: String(b.description || '').slice(0, 5000), motsCles: String(b.mots_cles || '').slice(0, 500),
      type: ['ue', 'section'].includes(b.type) ? b.type : '', perMin: nombreOuNul(b.per_min), perMax: nombreOuNul(b.per_max),
      depuis: /^\d{4}-\d{2}-\d{2}$/.test(b.depuis || '') ? b.depuis : '', archives: b.archives !== false, nonLus: !!b.non_lus,
      plafond: nombreOuNul(b.plafond) }));
  } catch (e) { erreur(res, e); }
});
r.get('/projets', ...LIRE, (req, res) => { try { res.json(listeProjets().filter(x => !req.felsi || x.cree_par === FELSI)); } catch (e) { erreur(res, e); } });
r.post('/projets', ...LIRE, (req, res) => {
  try {
    const id = creerProjet({ ...(req.body || {}), ...(req.felsi ? { nature: 'micro' } : {}) }, qui(req));
    if (Array.isArray(req.body?.refs) && req.body.refs.length) garderDossiers(id, req.body.refs.slice(0, 200), qui(req));
    res.json(lireProjet(id));
  } catch (e) { erreur(res, e); }
});
r.get('/projets/:id/document', ...P, async (req, res) => {
  try { const html = await documentProjet(Number(req.params.id)); if (!html) return res.status(404).json({ error: 'Projet inconnu.' }); res.json({ html }); }
  catch (e) { erreur(res, e); }
});
/* LA MICROCERTIFICATION D'UN PROJET (kit de la FeLSI) : étapes, cahier des charges, charge de travail, pièces. */
const pasLeModele = (req, res, next) => (estModele(Number(req.params.id)) ? res.status(409).json({ error: 'Le modèle ne se supprime pas.' }) : next());
const micro = (req, res, fn) => {
  try {
    const id = Number(req.params.id), p = lireProjet(id);
    if (!p) return res.status(404).json({ error: 'Projet inconnu.' });
    return fn(id, p);
  } catch (e) { erreur(res, e); }
};
r.get('/micro', ...LIRE, (req, res) => { try { res.json({ liste: listeMicro().filter(x => !req.felsi || x.modele || x.cree_par === FELSI), etapes: ETAPES_KIT() }); } catch (e) { erreur(res, e); } });
r.get('/projets/:id/micro', ...P, (req, res) => micro(req, res, (id, p) => res.json(lireMicro(id, p))));
r.put('/projets/:id/micro', ...P, (req, res) => micro(req, res, (id, p) => { enregistrerMicro(id, req.body || {}, qui(req)); res.json(lireMicro(id, p)); }));
r.post('/projets/:id/micro/coche', ...P, (req, res) => micro(req, res, (id, p) => { cocher(id, String(req.body?.cle || ''), !!req.body?.fait, qui(req)); res.json(lireMicro(id, p)); }));
r.put('/projets/:id/nature', ...P, pasLeModele, (req, res) => micro(req, res, (id) => { changerNature(id, String(req.body?.nature || ''), qui(req)); res.json(lireProjet(id)); }));
/* LE CIRCUIT DE VALIDATION (proposition → règles → avis → validation → publication) ET LES RÉGLAGES DE L'INSTANCE. */
r.post('/projets/:id/circuit', ...P, (req, res) => micro(req, res, (id, p) => {
  poserGeste(id, { geste: String(req.body?.geste || ''), sens: req.body?.sens, texte: req.body?.texte }, qui(req), { projet: p, m: lireMicro(id, p) });
  res.json(lireMicro(id, p));
}));
r.get('/micro/reglages', ...LIRE, (req, res) => { try { res.json(lireReglages()); } catch (e) { erreur(res, e); } });
/* LE REGISTRE DES QUESTIONS À ARBITRER : lu et tenu par la direction et par l'accès de la FeLSI (le groupe de travail). */
/* LE CONVERTISSEUR DE L'OFFRE MODULAIRE : ce qui pourrait basculer en microcertification (chiffrage, rien n'est écrit). */
r.get('/micro/convertisseur', ...LIRE, (req, res) => { try { res.json(convertisseur({ coef: req.query.coef, perimetre: req.query.perimetre })); } catch (e) { erreur(res, e); } });
r.get('/micro/questions', ...LIRE, (req, res) => { try { res.json({ questions: listeQuestions(), blocs: BLOCS }); } catch (e) { erreur(res, e); } });
r.post('/micro/questions', ...LIRE, (req, res) => { try { res.json({ questions: ecrireQuestion(null, req.body || {}, qui(req)), blocs: BLOCS }); } catch (e) { erreur(res, e); } });
r.put('/micro/questions/:qid', ...LIRE, (req, res) => { try { res.json({ questions: ecrireQuestion(Number(req.params.qid), req.body || {}, qui(req)), blocs: BLOCS }); } catch (e) { erreur(res, e); } });
r.put('/micro/reglages', ...FERME, (req, res) => { try { res.json(ecrireReglages(req.body || {}, qui(req))); } catch (e) { erreur(res, e); } });
r.get('/projets/:id/micro/acquis', ...P, (req, res) => micro(req, res, (id, p) => res.json(acquisDesUE(p))));
r.get('/projets/:id/micro/cahier', ...P, (req, res) => micro(req, res, async (id, p) => res.json({ html: await documentCahier(id, p) })));
/* LA DÉLIVRANCE : apprenants, grille du jury, attestations, Supplément Europass, envoi. */
const etatDelivrance = id => ({ apprenants: listeApprenants(id), manques: manquesDelivrance(id), transversales: TRANSVERSALES });
r.get('/projets/:id/apprenants', ...P, (req, res) => micro(req, res, id => res.json(etatDelivrance(id))));
r.post('/projets/:id/apprenants/essai', ...P, (req, res) => micro(req, res, id => { ajouterEssais(id, req.user?.email || '', qui(req)); res.json(etatDelivrance(id)); }));
r.delete('/projets/:id/apprenants/essai', ...P, (req, res) => micro(req, res, id => { retirerEssais(id, qui(req)); res.json(etatDelivrance(id)); }));
r.post('/projets/:id/apprenants', ...P, (req, res) => micro(req, res, id => {
  if (req.felsi && Array.isArray(req.body?.etudiants)) return res.status(403).json({ error: 'Les étudiants de l’IIP ne sont pas accessibles.' });
  if (Array.isArray(req.body?.etudiants)) apprenantsDeLucie(id, req.body.etudiants.slice(0, 500)); else ajouterApprenant(id, req.body || {});
  res.json(etatDelivrance(id));
}));
const parApprenant = (req, res, fn) => { try { const pid = fn(Number(req.params.aid)); if (!pid) return res.status(404).json({ error: 'Apprenant inconnu.' }); res.json(etatDelivrance(pid)); } catch (e) { erreur(res, e); } };
r.put('/apprenants/:aid', ...A, (req, res) => parApprenant(req, res, aid => modifierApprenant(aid, req.body || {})));
r.delete('/apprenants/:aid', ...A, (req, res) => parApprenant(req, res, aid => retirerApprenant(aid)));
r.put('/apprenants/:aid/eval/:rang', ...A, (req, res) => parApprenant(req, res, aid =>
  evaluer(aid, Number(req.params.rang), req.body?.atteint === null ? null : !!req.body?.atteint, qui(req))));
r.post('/projets/:id/delivrer', ...P, (req, res) => micro(req, res, async (id, p) => { const n = await delivrer(id, qui(req), p); res.json({ delivrees: n, ...etatDelivrance(id) }); }));
r.get('/projets/:id/attestations', ...P, (req, res) => micro(req, res, async (id, p) => {
  const ids = String(req.query.apprenants || '').split(',').map(Number).filter(Boolean);
  const liste = ids.length ? listeApprenants(id).filter(a => ids.includes(a.id) && a.attestation) : null;
  const pdf = await documentDelivrance(id, p, { apprenants: liste, supplement: req.query.supplement !== '0', specimen: req.query.specimen === '1' });
  res.setHeader('Content-Disposition', 'inline; filename="Microcertification.pdf"'); res.type('application/pdf').send(pdf);
}));
r.post('/projets/:id/envoyer', ...gardeMC(req => (req.felsi ? [403, 'Une microcertification d’essai n’envoie rien.'] : null)), (req, res) => micro(req, res, async (id, p) => res.json({ ...(await envoyerAttestations(id, p, qui(req))), ...etatDelivrance(id) })));

/* LE LIEN SECRET DU MODÈLE — la porte publique (sans compte), AVANT tout le reste : jeton + code, lecture seule. */
const ipDe = req => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
function parLeLien(req, res) {
  const v = projetDuLien(req.params.jeton, { code: req.get('X-Code-Acces') || '', ip: ipDe(req) });
  if (v.refus === 'code') { res.status(401).json({ code_requis: true }); return null; }
  if (v.refus === 'code_faux') { res.status(401).json({ code_requis: true, error: 'Ce code n’est pas le bon.' }); return null; }
  if (v.refus === 'trop') { res.status(429).json({ code_requis: true, error: 'Trop d’essais. Réessayez dans un quart d’heure.' }); return null; }
  if (!v.id) { res.status(404).json({ error: 'Ce lien n’existe pas ou a été remplacé. Demandez le nouveau lien à l’Institut Ilya Prigogine.' }); return null; }
  res.setHeader('Cache-Control', 'private, no-store');
  return v.id;
}
const publique = fn => async (req, res) => { const id = parLeLien(req, res); if (id == null) return; try { await fn(id, lireProjet(id), req, res); } catch (e) { erreur(res, e); } };
r.get('/public/:jeton', publique((id, p, req, res) => res.json(p)));
r.get('/public/:jeton/accueil', publique((id, p, req, res) => res.json({ liste: listeMicro().filter(x => x.id === id), etapes: ETAPES_KIT() })));
r.get('/public/:jeton/micro', publique((id, p, req, res) => res.json(lireMicro(id, p))));
r.get('/public/:jeton/apprenants', publique((id, p, req, res) => res.json(etatDelivrance(id))));
r.get('/public/:jeton/micro/cahier', publique(async (id, p, req, res) => res.json({ html: await documentCahier(id, p) })));
r.get('/public/:jeton/attestations', publique(async (id, p, req, res) => {
  const ids = String(req.query.apprenants || '').split(',').map(Number).filter(Boolean);
  const liste = ids.length ? listeApprenants(id).filter(a => ids.includes(a.id) && a.attestation) : null;
  const pdf = await documentDelivrance(id, p, { apprenants: liste });
  res.setHeader('Content-Disposition', 'inline; filename="Microcertification.pdf"'); res.type('application/pdf').send(pdf);
}));
r.get('/projets/:id/micro/esco', ...P, (req, res) => micro(req, res, async () => res.json(await chercherEsco(req.query.q, req.query.type))));
r.put('/projets/:id/micro/esco', ...P, (req, res) => micro(req, res, (id, p) => { enregistrerEsco(id, req.body || {}, qui(req)); res.json(lireMicro(id, p)); }));
r.get('/projets/:id/edc/:aid', ...P, (req, res) => micro(req, res, async (id, p) => {
  const edc = await edcDeLAttestation(id, req.params.aid, p);
  res.setHeader('Content-Disposition', `attachment; filename="EDC_${edc.credentialSubject.familyName.fr.replace(/[^\w-]+/g, '_')}.jsonld"`);
  res.type('application/ld+json').send(JSON.stringify(edc, null, 2));
}));
r.get('/public/:jeton/edc/:aid', publique(async (id, p, req, res) => res.type('application/ld+json').send(JSON.stringify(await edcDeLAttestation(id, req.params.aid, p), null, 2))));
r.get('/projets/:id/lien', ...FERME, (req, res) => res.json(lienActifMicro(Number(req.params.id))));
r.post('/projets/:id/lien', ...FERME, (req, res) => { try { res.json({ jeton: nouveauLienMicro(Number(req.params.id), String(req.body?.code || ''), qui(req)), ...lienActifMicro(Number(req.params.id)) }); } catch (e) { erreur(res, e); } });
r.delete('/projets/:id/lien', ...FERME, (req, res) => res.json({ revoques: revoquerLienMicro(Number(req.params.id)) }));
r.get('/projets/:id', ...P, (req, res) => {
  try { const p = lireProjet(Number(req.params.id)); if (!p) return res.status(404).json({ error: 'Projet inconnu.' }); res.json(p); }
  catch (e) { erreur(res, e); }
});
r.put('/projets/:id', ...P, (req, res) => {
  try { if (!modifierProjet(Number(req.params.id), req.body || {})) return res.status(404).json({ error: 'Projet inconnu.' }); res.json(lireProjet(Number(req.params.id))); }
  catch (e) { erreur(res, e); }
});
r.delete('/projets/:id', ...P, pasLeModele, (req, res) => {
  try { if (!supprimerProjet(Number(req.params.id))) return res.status(404).json({ error: 'Projet inconnu.' }); res.json({ ok: true }); }
  catch (e) { erreur(res, e); }
});
r.post('/projets/:id/dossiers', ...P, (req, res) => {
  try {
    const refs = Array.isArray(req.body?.refs) ? req.body.refs.slice(0, 200) : [];
    if (!garderDossiers(Number(req.params.id), refs, qui(req))) return res.status(404).json({ error: 'Projet inconnu.' });
    nouvelleVersionSiValidee(Number(req.params.id), qui(req), 'UE ajoutées');
    res.json(lireProjet(Number(req.params.id)));
  } catch (e) { erreur(res, e); }
});
r.put('/projets/:id/dossiers/:ref', ...P, (req, res) => {
  try { noterDossier(Number(req.params.id), req.params.ref, String(req.body?.note || '').slice(0, 2000)); res.json(lireProjet(Number(req.params.id))); }
  catch (e) { erreur(res, e); }
});
r.delete('/projets/:id/dossiers/:ref', ...P, (req, res) => {
  try { retirerDossier(Number(req.params.id), req.params.ref); nouvelleVersionSiValidee(Number(req.params.id), qui(req), 'UE retirée'); res.json(lireProjet(Number(req.params.id))); }
  catch (e) { erreur(res, e); }
});

// Nos dossiers en un fichier (texte des dossiers, sans donnée personnelle), pour en écrire les mots-clés hors de Lucie.
r.get('/export-lucie', ...FERME, (req, res) => {
  try {
    res.setHeader('Content-Disposition', `attachment; filename="dossiers-pedagogiques-iip-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json(exporterNosDossiers());
  } catch (e) { erreur(res, e); }
});

r.get('/bilan', ...LIRE, (req, res) => { try { res.json(bilanDossiers()); } catch (e) { erreur(res, e); } });

r.get('/', ...LIRE, (req, res) => {
  try {
    const { q, type, archive, nos, plein, cle, page } = req.query;
    res.json(chercherDossiers({ q, type, archive, nos: nos === '1', plein: plein === '1', cle: String(cle || '').slice(0, 120), page: Math.max(0, Number(page) || 0) }));
  } catch (e) { erreur(res, e); }
});

/* OpenUe : nos codes vérifiés sur open-ue.be (route publique), en arrière-plan. */
r.post('/openue/relever', ...FERME, async (req, res) => {
  const { releverOpenUe, releveOpenUeEnCours } = await import('../lib/openUe.js');
  const { nosCodes } = await import('../lib/dossiersFwb.js');
  if (releveOpenUeEnCours()) return res.json({ ok: true, deja: true });
  releverOpenUe(nosCodes()).catch(e => console.error('[OpenUe] relevé demandé :', e.message));
  res.json({ ok: true });
});

/* Relever maintenant : la liste entière, puis toutes les fiches à relire et leurs Word. Le relevé tourne en arrière-plan ; l'écran relit le bilan. */
r.post('/relever', ...FERME, (req, res) => {
  if (releveEnCours()) return res.json({ ok: true, deja: true });
  releverDossiers({ par: req.user?.nom_complet || req.user?.email, liste: true, tout: true })
    .catch(e => console.error('[dossiers FWB] relevé demandé :', e.message));
  res.json({ ok: true });
});

// Un dossier déjà dans Lucie (seconde source), lu en direct.
r.get('/lucie/:ue/:annee', ...LIRE, (req, res) => {
  const d = ficheLucie(Number(req.params.ue), req.params.annee);
  if (!d) return res.status(404).json({ error: 'Unité inconnue.' });
  res.json(d);
});

// LA FICHE CAMPUS : le dossier au modèle Campus, logos IIP et Enseignement pour adultes, avec notre analyse (PDF).
r.get('/:id/fiche', ...LIRE, async (req, res) => {
  try {
    const { pdfFicheCampus } = await import('../lib/ficheCampusDossier.js');
    const f = await pdfFicheCampus(Number(req.params.id));
    if (!f) return res.status(404).json({ error: 'Dossier inconnu.' });
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.nom)}.pdf`);
    res.type('application/pdf').send(f.pdf);
  } catch (e) { erreur(res, e); }
});
r.get('/:id/fichier', ...LIRE, (req, res) => {
  const f = fichierDossier(Number(req.params.id));
  if (!f) return res.status(404).json({ error: 'Le fichier de ce dossier n’a pas encore été relevé.' });
  const ext = f.nom.split('.').pop().toLowerCase();
  res.type(ext === 'pdf' ? 'application/pdf' : ext === 'doc' ? 'application/msword'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.nom)}`);
  res.send(f.contenu);
});

r.get('/:id', ...LIRE, async (req, res) => {
  await relireSiBesoin(Number(req.params.id));
  const d = ficheDossier(Number(req.params.id));
  if (!d) return res.status(404).json({ error: 'Dossier inconnu.' });
  res.json(d);
});

export default r;
