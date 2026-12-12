// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * Les services web eProm de l'ETNIC : lire le document 2 (périodes) et le document 3 (enseignants) d'une
 * organisation d'UE. Lecture seule : Lucie n'appelle jamais ModifierDocument2/3.
 *
 * Manuels : « EPROM – Formation Périodes » (FormationDocument2 v1, rev 1.4), « EPROM – Formation Document 3 »
 * (v1, rev 1.3), « Plateforme Services Web ETNIC – Spécifications techniques » (rev 1.8). SOAP 1.1, endpoint
 * spécifique EPROM (sans WS-Addressing), WS-Security UsernameToken en PasswordText.
 *
 * Réglages (environnement du serveur, jamais en base ni dans le dépôt) :
 *   ETNIC_WS_LOGIN, ETNIC_WS_MOTDEPASSE  — le compte « Artefact » donné par le support de l'ETNIC ;
 *   ETNIC_WS_ENV = tq | prod (défaut tq) ;  ETNIC_WS_BASE pour une autre adresse ;
 *   ETNIC_WS_CA  = chemin d'un certificat de l'ETNIC à approuver (ses certificats peuvent être auto-signés).
 */
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';

const BASES = { tq: 'https://ws-tq.etnic.be', prod: 'https://ws.etnic.be' };
const CHEMINS = { 2: '/eprom/formation/document2/v1', 3: '/eprom/formation/document3/v1' };
const NS_MSG = n => `http://services-web.etnic.be/eprom/formation/document${n}/messages/v1`;
const NS_TYPE = n => `http://enseignement.cfwb.be/types/formation/document${n}/v1`;
const NS_ORG = 'http://enseignement.cfwb.be/types/organisation/v1';
const WSSE = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd';
const PWTEXT = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText';

/** Ce que l'écran peut savoir du réglage — jamais le login ni le mot de passe. */
export function etatAcces() {
  const env = process.env.ETNIC_WS_ENV === 'prod' ? 'prod' : 'tq';
  return {
    configure: !!(process.env.ETNIC_WS_LOGIN && process.env.ETNIC_WS_MOTDEPASSE),
    environnement: env,
    adresse: process.env.ETNIC_WS_BASE || BASES[env],
    fase: faseEtablissement(),
  };
}

function faseEtablissement() {
  return Number(process.env.ETNIC_FASE) || 292;
}

const echapper = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** L'enveloppe SOAP d'une lecture (LireDocument2 ou LireDocument3). */
export function enveloppe(n, { annee, ue, org, login, motDePasse, requestId = randomUUID() }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:v1="${NS_MSG(n)}" xmlns:v11="${NS_TYPE(n)}" xmlns:v12="${NS_ORG}">
  <soapenv:Header xmlns:req="http://etnic.be/types/technical/requestId/v1">
    <wsse:Security soapenv:mustUnderstand="1" xmlns:wsse="${WSSE}">
      <wsse:UsernameToken><wsse:Username>${echapper(login)}</wsse:Username><wsse:Password Type="${PWTEXT}">${echapper(motDePasse)}</wsse:Password></wsse:UsernameToken>
    </wsse:Security>
    <req:requestId>${requestId}</req:requestId>
  </soapenv:Header>
  <soapenv:Body>
    <v1:LireDocument${n}>
      <v11:id>
        <v12:anneeScolaire>${echapper(annee)}</v12:anneeScolaire>
        <v12:etabId>${faseEtablissement()}</v12:etabId>
        <v12:numAdmFormation>${Number(ue)}</v12:numAdmFormation>
        <v12:numOrganisation>${Number(org) || 1}</v12:numOrganisation>
      </v11:id>
    </v1:LireDocument${n}>
  </soapenv:Body>
</soapenv:Envelope>`;
}

/* ---------- Un lecteur XML réduit : les réponses de l'ETNIC sont des éléments simples. Les préfixes sont
   ignorés (ils changent d'une réponse à l'autre : p575, p784…), seul le nom local compte. ---------- */
const entites = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, '&');

export function lireXml(xml) {
  const racine = { nom: '#', enfants: [], texte: '' };
  const pile = [racine];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([^>\s]+)\s*>|<([^>\s/]+)((?:\s+[^>]*?)?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const haut = pile[pile.length - 1];
    if (m[1] != null) haut.texte += m[1];
    else if (m[2]) { if (pile.length > 1) pile.pop(); }
    else if (m[3]) {
      const el = { nom: m[3].split(':').pop(), enfants: [], texte: '' };
      haut.enfants.push(el);
      if (!m[5]) pile.push(el);
    } else if (m[6]) haut.texte += entites(m[6]);
  }
  return racine;
}

const enfant = (el, nom) => el?.enfants.find(e => e.nom === nom) || null;
const enfants = (el, nom) => (el?.enfants || []).filter(e => e.nom === nom);
function chercher(el, nom) {
  if (!el) return null;
  if (el.nom === nom) return el;
  for (const e of el.enfants) { const t = chercher(e, nom); if (t) return t; }
  return null;
}
const txt = (el, nom) => { const e = enfant(el, nom); return e ? e.texte.trim() : null; };
const num = (el, nom) => { const v = txt(el, nom); return v == null || v === '' ? null : Number(v); };

/** Le bloc retour commun : réussite et messages (erreurs, avertissements, informations). */
function blocRetour(rep) {
  const succes = chercher(rep, 'success')?.texte.trim() === 'true';
  const messages = [];
  const ms = chercher(rep, 'messages');
  for (const sorte of ['error', 'warning', 'info'])
    for (const e of enfants(ms, sorte)) messages.push({ sorte, code: txt(e, 'code'), texte: txt(e, 'description'), zone: txt(e, 'zone') });
  const faute = chercher(rep, 'Fault');
  if (faute) messages.push({ sorte: 'error', code: txt(faute, 'faultcode'), texte: txt(faute, 'faultstring') });
  return { succes: succes && !faute, messages };
}

export function lireReponseDocument2(xml) {
  const rep = lireXml(xml);
  const retour = blocRetour(rep);
  const d = chercher(rep, 'document2');
  if (!d) return { ...retour, trouve: false };
  const det = enfant(d, 'activiteEnseignementDetail');
  const activites = enfants(enfant(det, 'activiteEnseignementListe'), 'activiteEnseignement').map(a => ({
    num: num(a, 'coNumBranche'), categorie: txt(a, 'coCategorie'), nom: txt(a, 'teNomBranche'),
    annee_etude: txt(a, 'coAnnEtude'), eleves: num(a, 'nbEleveC1'), periodes: num(a, 'nbPeriodeBranche'),
    prevu: (num(a, 'nbPeriodePrevueAn1') || 0) + (num(a, 'nbPeriodePrevueAn2') || 0),
    reel: (num(a, 'nbPeriodeReelleAn1') || 0) + (num(a, 'nbPeriodeReelleAn2') || 0),
    reel_an1: num(a, 'nbPeriodeReelleAn1'), reel_an2: num(a, 'nbPeriodeReelleAn2'),
  }));
  return {
    ...retour, trouve: true, activites,
    approuve: txt(d, 'swAppD2') === 'true', maj_le: txt(d, 'tsMaj'), maj_par: txt(d, 'teUserMaj'),
    total_prevu: (num(det, 'nbTotPeriodePrevueAn1') || 0) + (num(det, 'nbTotPeriodePrevueAn2') || 0),
    total_reel: (num(det, 'nbTotPeriodeReelleAn1') || 0) + (num(det, 'nbTotPeriodeReelleAn2') || 0),
  };
}

export function lireReponseDocument3(xml) {
  const rep = lireXml(xml);
  const retour = blocRetour(rep);
  const d = chercher(rep, 'document3');
  if (!d) return { ...retour, trouve: false };
  const activites = enfants(enfant(d, 'activiteListe'), 'activite').map(a => ({
    num: num(a, 'coNumBranche'), categorie: txt(a, 'coCategorie'), nom: txt(a, 'teNomBranche'),
    annee_etude: txt(a, 'noAnneeEtude'), prevu: num(a, 'nbPeriodesPrevuesDoc2'), reel: num(a, 'nbPeriodesReellesDoc2'),
    enseignants: enfants(enfant(a, 'enseignantListe'), 'enseignant').map(e => ({
      matricule: txt(e, 'noMatEns'), nom: txt(e, 'teNomEns'), prenom: txt(e, 'tePrenomEns'),
      statut: txt(e, 'teStatut') || null, dispo: txt(e, 'coDispo') || null, periodes: num(e, 'nbPeriodesAttribuees') || 0,
      maj_le: txt(e, 'tsMaj'), maj_par: txt(e, 'teUserMaj'),
    })),
  }));
  return { ...retour, trouve: true, activites };
}

function poster(url, corps, { delaiMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === 'http:' ? http : https;
    const ca = process.env.ETNIC_WS_CA ? fs.readFileSync(process.env.ETNIC_WS_CA) : undefined;
    const req = mod.request(u, {
      method: 'POST', ...(ca ? { ca } : {}),
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: '""', 'Content-Length': Buffer.byteLength(corps) },
    }, res => {
      const morceaux = [];
      res.on('data', c => morceaux.push(c));
      res.on('end', () => resolve({ statut: res.statusCode, corps: Buffer.concat(morceaux).toString('utf8') }));
    });
    req.setTimeout(delaiMs, () => req.destroy(new Error('L’ETNIC n’a pas répondu à temps.')));
    req.on('error', reject);
    req.end(corps);
  });
}

/** Lire le document n (2 ou 3) d'une organisation d'UE dans eProm. */
export async function lireDocument(n, { annee, ue, org }) {
  const a = etatAcces();
  if (!a.configure) throw Object.assign(new Error('L’accès aux services web de l’ETNIC n’est pas encore réglé sur le serveur.'), { status: 409 });
  const corps = enveloppe(n, { annee, ue, org, login: process.env.ETNIC_WS_LOGIN, motDePasse: process.env.ETNIC_WS_MOTDEPASSE });
  let r;
  try { r = await poster(a.adresse.replace(/\/$/, '') + CHEMINS[n], corps); }
  catch (e) { throw Object.assign(new Error(`ETNIC injoignable : ${e.message}`), { status: 502 }); }
  const lu = n === 2 ? lireReponseDocument2(r.corps) : lireReponseDocument3(r.corps);
  if (!lu.succes && !lu.messages.length)
    lu.messages.push({ sorte: 'error', code: `HTTP ${r.statut}`, texte: 'Réponse de l’ETNIC illisible.' });
  return lu;
}
