// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// ─────────────────────────────────────────────────────────────────────────────
// Lucie — QUI EST LÀ ? (3.1.287)
//
// Charles, 11 octobre 2026, d'après l'idée de Jérôme à l'EPFC : « une tuile, facile à trouver
// dans le tableau de bord ; en cas de souci, on clique et on sait de suite qui est là ou qui
// est de permanence ; si on clique, ça appelle ». Tranché le même jour :
//   · PRÉSENT = le réel s'il existe, sinon le prévu. Chacun a son horaire de la semaine
//     (`equipe_horaire`) ; « J'arrive / Je pars » (`equipe_pointage`) le corrige en direct
//     — maladie, retard, réunion. Un pointage ne vaut que pour le jour même.
//   · LES PERMANENCES sont un tour de rôle daté (`equipe_permanence`) : tel soir, tel samedi,
//     telle personne. La direction et le secrétariat le tiennent.
//   · LE NUMÉRO est celui que chacun choisit d'afficher (`utilisateur.telephone_affiche`) :
//     rien de privé n'apparaît sans son accord.
//   · TOUT LE PERSONNEL voit la tuile — ce sont surtout les enseignants qui, en classe, ont
//     besoin de savoir qui appeler.
// Heures et jours se comptent à BRUXELLES, pas à l'heure du serveur.
// ─────────────────────────────────────────────────────────────────────────────
import { nomEcranDuCompte } from '../lib/nom.js';
import { Router } from 'express';
import db from '../db/index.js';
import { joursFeries } from './horaire.js';
import { authRequired } from '../middleware/auth.js';

const r = Router();
// LA DIRECTION ET LA DIRECTION ADJOINTE SEULES (Charles, 14 octobre 2026 : « seules la direction et la
// direction adjointe peuvent avoir les autres parties de cette fenêtre ; tout le monde voit juste
// Maintenant »). Horaires, numéros et permanences — y compris les siens — se règlent par elles.
const GERER = ['admin', 'directeur', 'directeur_adjoint'];
const reserve = (req, res) => (GERER.includes(req.user.role) ? false
  : (res.status(403).json({ error: 'Réservé à la direction et à la direction adjointe.' }), true));
const ROLES = { admin: 'Direction', directeur: 'Direction', directeur_adjoint: 'Direction adjointe', secretariat: 'Secrétariat',
  editeur: 'Secrétariat', coordination: 'Coordination', professeur: 'Enseignant', consultation: 'Consultation' };

try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS equipe_horaire (
      id INTEGER PRIMARY KEY AUTOINCREMENT, utilisateur_id INTEGER NOT NULL, jour INTEGER NOT NULL,   -- 1 lundi … 7 dimanche
      debut TEXT NOT NULL, fin TEXT NOT NULL, lieu TEXT);
    CREATE INDEX IF NOT EXISTS idx_equipe_horaire ON equipe_horaire(utilisateur_id, jour);
    CREATE TABLE IF NOT EXISTS equipe_pointage (
      id INTEGER PRIMARY KEY AUTOINCREMENT, utilisateur_id INTEGER NOT NULL, etat TEXT NOT NULL,      -- la | parti
      jour TEXT NOT NULL, heure TEXT NOT NULL, le TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS idx_equipe_pointage ON equipe_pointage(jour, utilisateur_id);
    CREATE TABLE IF NOT EXISTS equipe_permanence (
      id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, debut TEXT NOT NULL, fin TEXT NOT NULL,
      utilisateur_id INTEGER NOT NULL, note TEXT, cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS idx_equipe_permanence ON equipe_permanence(date);
  `);
  // LA PERMANENCE HABITUELLE (12 octobre 2026, Charles : « je suis de permanence tous les jours de
  // 9 h à 19 h 30 ; au cas où je ne réponds pas, un backup 1 et 2 ») : sans date, des jours de la
  // semaine, jusqu'à ce qu'on la retire. Une permanence datée, ce jour-là, l'emporte sur elle.
  db.exec(`CREATE TABLE IF NOT EXISTS equipe_permanence_habituelle (
      id INTEGER PRIMARY KEY AUTOINCREMENT, jours TEXT NOT NULL, debut TEXT NOT NULL, fin TEXT NOT NULL,   -- jours : « 1,2,3,4,5 »
      utilisateur_id INTEGER NOT NULL, secours1_id INTEGER, secours2_id INTEGER, note TEXT,
      cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')))`);
  // LA PAUSE DE MIDI (12 octobre 2026, Charles : « de 12 h 00 à 12 h 30 ») : dans la plage, pas à côté.
  const ch = db.prepare('PRAGMA table_info(equipe_horaire)').all().map(c => c.name);
  if (!ch.includes('pause_debut')) db.exec('ALTER TABLE equipe_horaire ADD COLUMN pause_debut TEXT');
  if (!ch.includes('pause_fin')) db.exec('ALTER TABLE equipe_horaire ADD COLUMN pause_fin TEXT');
  // « Il faut le faire pour tous » (Charles, 12 octobre 2026) : une fois, les plages déjà saisies qui
  // passent midi sans pause reçoivent 12 h 00 – 12 h 30. Une pause posée n'est jamais touchée ; la
  // marque empêche de la remettre à qui l'aurait retirée ensuite.
  db.exec('CREATE TABLE IF NOT EXISTS equipe_migration (cle TEXT PRIMARY KEY, le TEXT DEFAULT (datetime(\'now\')))');
  if (!db.prepare("SELECT 1 FROM equipe_migration WHERE cle = 'pause_midi_pour_tous'").get()) {
    db.transaction(() => {
      db.prepare("UPDATE equipe_horaire SET pause_debut = '12:00', pause_fin = '12:30' WHERE pause_debut IS NULL AND debut <= '12:00' AND fin >= '12:30'").run();
      db.prepare("INSERT INTO equipe_migration (cle) VALUES ('pause_midi_pour_tous')").run();
    })();
  }
  const cp = db.prepare('PRAGMA table_info(equipe_permanence)').all().map(c => c.name);
  if (!cp.includes('secours1_id')) db.exec('ALTER TABLE equipe_permanence ADD COLUMN secours1_id INTEGER');
  if (!cp.includes('secours2_id')) db.exec('ALTER TABLE equipe_permanence ADD COLUMN secours2_id INTEGER');
  const cols = db.prepare('PRAGMA table_info(utilisateur)').all().map(c => c.name);
  if (!cols.includes('telephone_affiche')) db.exec('ALTER TABLE utilisateur ADD COLUMN telephone_affiche TEXT');
} catch (e) { console.error('[migration] équipe :', e.message); }

/** Maintenant, à Bruxelles : { date: 'AAAA-MM-JJ', heure: 'HH:MM', jour: 1…7 }. */
function maintenant() {
  const t = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' });   // « 2026-10-11 14:05:33 »
  const [date, h] = t.split(' ');
  const j = new Date(`${date}T12:00:00Z`).getUTCDay();
  return { date, heure: h.slice(0, 5), jour: j === 0 ? 7 : j };
}
const hhmm = v => (/^\d{2}:\d{2}$/.test(String(v || '')) ? v : null);
// « NOM Prénom » partout, quelle que soit la façon dont le compte a été saisi (lib/nom.js).
const nomDe = u => nomEcranDuCompte(u.nom_complet, u.email);
const personne = u => ({ id: u.id, nom: nomDe(u), role: ROLES[u.role] || u.role, telephone: u.telephone_affiche || null });

/* LE TEMPS DE TRAVAIL FAIT FOI (3.5.953, Charles, 3 décembre 2026 : « es-tu sûr de faire le lien avec l'horaire de l'équipe et le
   contact now ? » — il n'existait pas ; tranché : le Temps de travail d'abord). Pour une personne du module dont la semaine est
   générée : semaine de congé ou d'été = absente ; sinon la journée prévue de sa semaine (modulations comprises), ou l'écart encodé ce
   jour-là (absence, ou horaire réel) ; un jour de repos compensatoire = absente. Le lieu reste celui de l'horaire habituel. Pour les
   autres, l'horaire habituel. Les pointages « je suis là / je pars » gardent le dernier mot. */
function horaireDuTempsDeTravail(date, prevuDe, absents = new Set()) {
  try {
    const d = new Date(`${date}T12:00:00Z`), i = (d.getUTCDay() + 6) % 7;
    const lun = new Date(d); lun.setUTCDate(d.getUTCDate() - i);
    const lundi = lun.toISOString().slice(0, 10);
    const personnes = db.prepare('SELECT utilisateur_id FROM tt_personne WHERE COALESCE(actif, 1) = 1').all().map(x => x.utilisateur_id);
    const sem = db.prepare('SELECT statut, jours_json FROM tt_semaine WHERE utilisateur_id = ? AND lundi = ?');
    const ecart = db.prepare('SELECT type, debut, fin, pause_debut, pause_fin FROM tt_ecart WHERE utilisateur_id = ? AND jour = ?');
    for (const uid of personnes) {
      const s = sem.get(uid, lundi);
      if (!s) continue;                                   // semaine non générée : l'horaire habituel
      // Le lieu : celui du jour dans l'horaire habituel, sinon le lieu habituel de la personne (3.5.970).
      const lieu = prevuDe.get(uid)?.[0]?.lieu || db.prepare('SELECT lieu FROM equipe_horaire WHERE utilisateur_id = ? AND lieu IS NOT NULL LIMIT 1').get(uid)?.lieu || null;
      const e = ecart.get(uid, date);
      let j = null;
      if (e) j = e.type === 'absence' ? null : e;
      else if (s.statut === 'travail') { let js = []; try { js = JSON.parse(s.jours_json || '[]'); } catch { js = []; } j = js[i] || null; }
      if (!j || j.recup || !hhmm(j.debut) || !hhmm(j.fin)) { prevuDe.delete(uid); if (s.statut !== 'travail' || e || j?.recup) absents.add(uid); continue; }
      prevuDe.set(uid, [{ utilisateur_id: uid, debut: j.debut, fin: j.fin, lieu, pause_debut: hhmm(j.pause_debut), pause_fin: hhmm(j.pause_fin) }]);
    }
  } catch { /* le module n'est pas installé : l'horaire habituel */ }
}

/* LA SEMAINE DU TEMPS DE TRAVAIL, DANS « HORAIRES DE L'ÉQUIPE » (3.5.960, Charles : « je ne vois toujours pas le lien avec ce qu'on
   a fait tantôt » ; tranché : le Temps de travail fait foi). Pour une personne du module dont la semaine est générée : ses sept jours
   tels qu'ils seront vécus (congé, journée prévue — modulations comprises —, écart encodé, récupération), en lecture ; sinon null. */
export function semaineTempsDeTravail(uid, lundi) {
  try {
    if (!db.prepare('SELECT 1 FROM tt_personne WHERE utilisateur_id = ? AND COALESCE(actif, 1) = 1').get(uid)) return null;
    const s = db.prepare('SELECT statut, jours_json FROM tt_semaine WHERE utilisateur_id = ? AND lundi = ?').get(uid, lundi);
    if (!s) return { lundi, statut: 'non_generee', jours: [] };
    let js = []; try { js = JSON.parse(s.jours_json || '[]'); } catch { js = []; }
    const ecart = db.prepare('SELECT type, debut, fin, pause_debut, pause_fin FROM tt_ecart WHERE utilisateur_id = ? AND jour = ?');
    const jours = [0, 1, 2, 3, 4, 5, 6].map(i => {
      const d = new Date(`${lundi}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i);
      const date = d.toISOString().slice(0, 10), e = ecart.get(uid, date);
      if (e) return e.type === 'absence' ? { jour: i + 1, date, etat: 'absent' } : { jour: i + 1, date, etat: 'ecart', debut: e.debut, fin: e.fin, pause_debut: e.pause_debut, pause_fin: e.pause_fin };
      if (s.statut !== 'travail') return { jour: i + 1, date, etat: s.statut === 'ete' ? 'ete' : 'conge' };
      const j = js[i];
      if (!j || !hhmm(j.debut) || !hhmm(j.fin)) return { jour: i + 1, date, etat: 'libre' };
      if (j.recup) return { jour: i + 1, date, etat: 'recup' };
      return { jour: i + 1, date, etat: 'travail', debut: j.debut, fin: j.fin, pause_debut: hhmm(j.pause_debut), pause_fin: hhmm(j.pause_fin) };
    });
    return { lundi, statut: s.statut, jours };
  } catch { return null; }
}
const lundiDe = date => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

/** Ce que la tuile montre : qui est là maintenant, et la permanence du jour. */
/** Qui est là, maintenant (ou un autre jour) : la route, et l'espace enseignant (3.5.089, bouton Contacter / Urgence). */
export function etatMaintenant(req) {
  /* UN AUTRE JOUR DE LA SEMAINE (Charles, 14 octobre 2026 : « la même vue, mais pour chaque jour de
   * la semaine ») : `?date=AAAA-MM-JJ` lit la frise de ce jour-là. Hors aujourd'hui, il n'y a pas de
   * « maintenant » : un jour à venir se lit tout entier « attendu », un jour passé « fini ». */
  const auj = maintenant();
  let m = auj, autreJour = false;
  const dq = String(req.query.date || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(dq) && dq !== auj.date) {
    const j = new Date(`${dq}T12:00:00Z`).getUTCDay();
    m = { date: dq, heure: dq > auj.date ? '00:00' : '23:59', jour: j === 0 ? 7 : j };
    autreJour = true;
  }
  const comptes = new Map(db.prepare('SELECT id, nom_complet, email, role, telephone_affiche FROM utilisateur WHERE COALESCE(actif, 1) = 1').all().map(u => [u.id, u]));
  // Le dernier pointage du jour, par personne.
  const pointes = new Map();
  for (const p of db.prepare('SELECT utilisateur_id, etat, heure FROM equipe_pointage WHERE jour = ? ORDER BY id').all(m.date)) pointes.set(p.utilisateur_id, p);
  const horaires = db.prepare('SELECT utilisateur_id, debut, fin, lieu, pause_debut, pause_fin FROM equipe_horaire WHERE jour = ? ORDER BY debut').all(m.jour);
  const enPause = h => h.pause_debut && h.pause_fin && h.pause_debut <= m.heure && m.heure < h.pause_fin;
  const prevuDe = new Map();
  for (const h of horaires) { if (!prevuDe.has(h.utilisateur_id)) prevuDe.set(h.utilisateur_id, []); prevuDe.get(h.utilisateur_id).push(h); }
  const absents = new Set();
  horaireDuTempsDeTravail(m.date, prevuDe, absents);
  /* JOURS FÉRIÉS, JOURS FERMÉS, ÉCOLE FERMÉE (3.5.970, Charles : « revoir toute la gestion de l'équipe admin — les présences, le
     contact now » ; tranché : la frise et Contact now respectent les fériés, les jours fermés et les fermetures de l'agenda). Ces
     jours-là, personne n'est attendu ; seul un pointage « J'arrive » montre quelqu'un. */
  let ferme = null;
  try {
    const an = Number(m.date.slice(0, 4));
    ferme = joursFeries(an).get(m.date) || null;
    if (!ferme) {
      const d = new Date(`${m.date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      const f = db.prepare("SELECT libelle FROM agenda_semaine WHERE lundi = ? AND fermeture = 'totale' LIMIT 1").get(d.toISOString().slice(0, 10));
      if (f) ferme = f.libelle || 'École fermée';
    }
  } catch { /* agenda absent */ }
  if (ferme) { for (const id of prevuDe.keys()) absents.add(id); prevuDe.clear(); }
  const ids = new Set([...pointes.keys(), ...prevuDe.keys()]);
  const presents = [], attendus = [], journee = [];
  for (const id of ids) {
    const u = comptes.get(id); if (!u) continue;
    const p = pointes.get(id), plages = prevuDe.get(id) || [];
    const dansPlage = plages.find(h => h.debut <= m.heure && m.heure < h.fin);
    const ensuite = plages.find(h => h.debut > m.heure);
    // La journée de chacun, pour la frise : ses plages, sa pause, son pointage.
    const tousPointages = db.prepare('SELECT etat, heure FROM equipe_pointage WHERE jour = ? AND utilisateur_id = ? ORDER BY id').all(m.date, id);
    journee.push({ ...personne(u), plages: plages.map(h => ({ debut: h.debut, fin: h.fin, lieu: h.lieu, pause_debut: h.pause_debut, pause_fin: h.pause_fin })),
      pointages: tousPointages, en_pause: !!(dansPlage && enPause(dansPlage) && p?.etat !== 'parti'),
      etat: p?.etat === 'parti' ? 'parti' : (p?.etat === 'la' || dansPlage) ? (dansPlage && enPause(dansPlage) ? 'pause' : 'la') : ensuite ? 'attendu' : 'fini' });
    if (p) {
      if (p.etat === 'la') presents.push({ ...personne(u), source: 'pointage', depuis: p.heure, jusqu: dansPlage?.fin || null, lieu: dansPlage?.lieu || null });
      // « Je pars » : absent pour le reste du jour, quoi que dise l'horaire.
    } else if (dansPlage) {
      presents.push({ ...personne(u), source: 'horaire', depuis: dansPlage.debut, jusqu: dansPlage.fin, lieu: dansPlage.lieu || null, en_pause: !!enPause(dansPlage) });
    } else if (ensuite) {
      attendus.push({ ...personne(u), a: ensuite.debut });
    }
  }
  presents.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  attendus.sort((a, b) => a.a.localeCompare(b.a));
  // Les permanences du jour : les datées, puis les habituelles du jour de la semaine qu'aucune datée ne recouvre.
  const datees = db.prepare('SELECT * FROM equipe_permanence WHERE date = ? ORDER BY debut').all(m.date);
  const habituelles = db.prepare('SELECT * FROM equipe_permanence_habituelle ORDER BY debut').all()
    .filter(h => String(h.jours).split(',').map(Number).includes(m.jour))
    .filter(h => !datees.some(p => p.debut < h.fin && h.debut < p.fin));
  const qui = id => (comptes.get(id) ? personne(comptes.get(id)) : null);
  const perm = [...datees.map(p => ({ ...p, habituelle: false })), ...habituelles.map(h => ({ ...h, habituelle: true }))]
    .sort((a, b) => a.debut.localeCompare(b.debut))
    /* LA PERMANENCE SUIT LES ABSENCES (3.5.970) : un titulaire absent ce jour-là (congé, maladie, récupération, école fermée) est
       marqué, et son premier secours présent reprend la permanence ; un secours absent l'est aussi. */
    .map(p => {
      const sec = [p.secours1_id, p.secours2_id].map(id => (qui(id) ? { ...qui(id), absent: absents.has(id) } : null)).filter(Boolean);
      const titulaireAbsent = absents.has(p.utilisateur_id);
      return { ...(qui(p.utilisateur_id) || { nom: '—', telephone: null }), absent: titulaireAbsent,
        reprise_par: titulaireAbsent ? (sec.find(x => !x.absent) || null) : null,
        id: `${p.habituelle ? 'h' : 'd'}${p.id}`, debut: p.debut, fin: p.fin, note: p.note, habituelle: p.habituelle,
        en_cours: p.debut <= m.heure && m.heure < p.fin, secours: sec };
    });
  const moiP = pointes.get(req.user.id);
  const rang = { la: 0, pause: 1, attendu: 2, fini: 3, parti: 4 };
  journee.sort((a, b) => rang[a.etat] - rang[b.etat] || a.nom.localeCompare(b.nom, 'fr'));
  /* LE SECRÉTARIAT EST-IL OUVERT ? (12 octobre 2026, Charles : « Contact now pendant les heures
   * d'ouverture du secrétariat, Urgence pendant la permanence ») — il l'est quand quelqu'un du
   * secrétariat est là, selon la frise, et pas en pause : les heures ne s'écrivent pas en dur. */
  const SECRETARIAT = new Set(['secretariat', 'editeur']);
  const secretariatOuvert = !autreJour && journee.some(p => p.etat === 'la' && SECRETARIAT.has(comptes.get(p.id)?.role));
  return ({ ...m, autre_jour: autreJour, aujourdhui: auj.date, ferme, presents, attendus, journee, permanences: perm, secretariat_ouvert: secretariatOuvert,
    moi: { etat: moiP?.etat || null, depuis: moiP?.heure || null, a_un_horaire: db.prepare('SELECT 1 FROM equipe_horaire WHERE utilisateur_id = ? LIMIT 1').get(req.user.id) ? true : false,
      telephone: comptes.get(req.user.id)?.telephone_affiche || '',
      tt: semaineTempsDeTravail(req.user.id, lundiDe(m.date)), equipe: req.user.role !== 'professeur' },
    peut_gerer: GERER.includes(req.user.role) });
}
r.get('/maintenant', authRequired, (req, res) => res.json(etatMaintenant(req)));

/* EN DIRECT (3.5.972, Charles, 3 décembre 2026 : « une timeline en temps réel, comme le "en live" des télés : ce qui se donne
   maintenant, deux heures avant et deux heures après, l'actuel en vraies couleurs » ; tranché : cours, examens et délibérations,
   réunions et moments, et le secrétariat ; rangée au choix par local, section, année ou professeur ; onglet de Qui est là ; tout le
   personnel ; un clic ouvre le détail). Rien que des cours, des heures, des locaux et des noms d'enseignants : aucune donnée d'étudiant.
   La journée entière est rendue ; l'écran ne montre que sa fenêtre. Une épreuve, une délibération ou une réunion sans heure de fin
   dure par défaut 2 h, 1 h 30 et 1 h 30. */
const plus = (h, min) => { if (!hhmm(h)) return null; const [a, b] = h.split(':').map(Number); const t = Math.min(24 * 60 - 1, a * 60 + b + min);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const hNet = v => { const m = /^(\d{1,2})[:hH.](\d{2})/.exec(String(v || '').trim()); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null; };
export function enDirect(date) {
  const ev = [];
  const sur = (sql, ...p) => { try { return db.prepare(sql).all(...p); } catch { return []; } };
  const nomProf = new Map(sur('SELECT id, nom, prenom FROM professeur').map(x => [x.id, `${String(x.nom || '').toUpperCase()} ${x.prenom || ''}`.trim()]));
  const nomCours = db.prepare('SELECT cours_nom FROM cours WHERE cours_code = ? ORDER BY annee_scolaire DESC LIMIT 1');
  const ueDe = db.prepare('SELECT ue_nom, section FROM ue WHERE ue_num = ? ORDER BY annee_scolaire DESC LIMIT 1');
  const cn = c => { try { return nomCours.get(c)?.cours_nom || ''; } catch { return ''; } };
  const ue = n => { try { return ueDe.get(n) || {}; } catch { return {}; } };
  for (const x of sur(`SELECT * FROM horaire_seance WHERE date = ? AND heure_debut IS NOT NULL ORDER BY heure_debut`, date)) {
    const d = hNet(x.heure_debut); if (!d) continue;
    const f = hNet(x.heure_fin) || plus(d, Number(x.minutes) || 120);
    const prof = x.professeur_texte || nomProf.get(x.professeur_id) || '';
    ev.push({ id: `s${x.id}`, nature: x.examen ? 'examen' : 'cours', debut: d, fin: f, annule: !!x.annule,
      titre: [x.ue_num ? `UE ${x.ue_num}` : null, x.cours_code, cn(x.cours_code) || x.matiere].filter(Boolean).join(' · ') || x.matiere || 'Cours',
      prof, local: x.local_texte || '', section: x.section || ue(x.ue_num).section || '', bloc: x.bloc || '',
      groupe: x.sous_groupe || '', classe: x.classe || '', commentaire: x.annule ? (x.annule_motif || 'annulée') : (x.commentaire || '') });
  }
  const epreuve = (cle, x, d, local, sess) => {
    const u = ue(x.ue_num);
    ev.push({ id: cle, nature: 'examen', debut: d, fin: plus(d, 120), titre: `Examen ${sess} · UE ${x.ue_num}${x.cours_code ? ` · ${x.cours_code} ${cn(x.cours_code)}` : ` · ${u.ue_nom || ''}`}`,
      prof: '', local: local || '', section: u.section || '', bloc: '', groupe: x.partie || '' });
  };
  for (const x of sur('SELECT * FROM epreuve_passage WHERE date = ?', date)) { const d = hNet(x.heure); if (d) epreuve(`p${x.id}`, x, d, x.local, `S${x.session}`); }
  const passes = new Set(sur('SELECT annee_scolaire, session, ue_num, cours_code FROM epreuve_passage WHERE date = ?', date).map(x => `${x.session}|${x.ue_num}|${x.cours_code}`));
  for (const x of sur('SELECT * FROM epreuve_session1 WHERE s1_date = ?', date)) { const d = hNet(x.s1_heure); if (d && !passes.has(`1|${x.ue_num}|${x.cours_code}`)) epreuve(`e1-${x.ue_num}-${x.cours_code}`, x, d, x.s1_local, 'S1'); }
  for (const x of sur('SELECT * FROM deliberation_session2 WHERE s2_date = ? AND COALESCE(s2_aucune, 0) = 0', date)) { const d = hNet(x.s2_heure); if (d && !passes.has(`2|${x.ue_num}|${x.cours_code}`)) epreuve(`e2-${x.ue_num}-${x.cours_code}`, x, d, x.s2_local, 'S2'); }
  for (const x of sur('SELECT * FROM deliberation_seance WHERE date_seance = ?', date)) {
    const d = hNet(x.heure_seance); if (!d) continue; const u = ue(x.ue_num);
    ev.push({ id: `d${x.id}`, nature: 'deliberation', debut: d, fin: plus(d, 90), titre: `Délibération UE ${x.ue_num} · S${x.session}${x.num_organisation ? ` · org ${x.num_organisation}` : ''}`,
      prof: x.president_nom || '', local: '', section: u.section || '', bloc: '', commentaire: u.ue_nom || '' });
  }
  for (const x of sur('SELECT * FROM reunion WHERE date_seance = ?', date)) {
    const d = hNet(x.heure_seance); if (!d) continue;
    ev.push({ id: `r${x.id}`, nature: 'reunion', debut: d, fin: plus(d, 90), titre: x.titre, prof: '', local: x.lieu || '', section: x.section || 'École', bloc: '' });
  }
  const journee = [];
  for (const x of sur('SELECT * FROM evenement_etablissement WHERE date_debut <= ? AND COALESCE(date_fin, date_debut) >= ?', date, date)) {
    const d = hNet(x.heure_debut);
    if (!d) { journee.push(x.titre); continue; }
    ev.push({ id: `m${x.id}`, nature: 'moment', debut: d, fin: hNet(x.heure_fin) || plus(d, 120), titre: x.titre, prof: '', local: x.lieu || '', section: 'École', bloc: '', commentaire: x.description || '' });
  }
  return { evenements: ev.filter(e => e.fin > e.debut), journee };
}
r.get('/direct', authRequired, (req, res) => {
  const m = maintenant();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? req.query.date : m.date;
  res.json({ date, heure: m.heure, ...enDirect(date) });
});

/** J'arrive / Je pars — pour le jour même. */
r.post('/pointer', authRequired, (req, res) => {
  // L'ÉQUIPE POINTE, PAS LES ENSEIGNANTS (3.5.970) : un professeur n'entre dans la frise que s'il a un horaire d'équipe ou un temps de travail.
  if (req.user.role === 'professeur' && !db.prepare('SELECT 1 FROM equipe_horaire WHERE utilisateur_id = ? UNION SELECT 1 FROM tt_personne WHERE utilisateur_id = ? AND COALESCE(actif, 1) = 1 LIMIT 1').get(req.user.id, req.user.id))
    return res.status(403).json({ error: 'Le pointage est réservé à l’équipe administrative.' });
  const etat = req.body?.etat === 'parti' ? 'parti' : 'la';
  const m = maintenant();
  db.prepare('INSERT INTO equipe_pointage (utilisateur_id, etat, jour, heure) VALUES (?,?,?,?)').run(req.user.id, etat, m.date, m.heure);
  res.json({ ok: true, etat, heure: m.heure });
});

/** Mon horaire de la semaine (ou celui d'un autre, pour la direction et le secrétariat). */
r.get('/horaire', authRequired, (req, res) => {
  if (reserve(req, res)) return;
  const uid = req.query.utilisateur && GERER.includes(req.user.role) ? Number(req.query.utilisateur) : req.user.id;
  res.json(db.prepare('SELECT jour, debut, fin, lieu, pause_debut, pause_fin FROM equipe_horaire WHERE utilisateur_id = ? ORDER BY jour, debut').all(uid));
});
// Les plages reçues, nettoyées : jour 1-7, heures valides, une pause seulement dans sa plage.
function nettoyerPlages(liste) {
  return (Array.isArray(liste) ? liste : [])
    .map(p => ({ jour: Number(p.jour), debut: hhmm(p.debut), fin: hhmm(p.fin), lieu: String(p.lieu || '').trim().slice(0, 60) || null,
      pause_debut: hhmm(p.pause_debut), pause_fin: hhmm(p.pause_fin) }))
    .filter(p => p.jour >= 1 && p.jour <= 7 && p.debut && p.fin && p.debut < p.fin)
    // Une pause ne vaut que dans sa plage, et dans le bon sens ; sinon, pas de pause.
    .map(p => (p.pause_debut && p.pause_fin && p.debut <= p.pause_debut && p.pause_debut < p.pause_fin && p.pause_fin <= p.fin ? p : { ...p, pause_debut: null, pause_fin: null }));
}
function ecrireHoraire(uid, plages) {
  db.prepare('DELETE FROM equipe_horaire WHERE utilisateur_id = ?').run(uid);
  const ins = db.prepare('INSERT INTO equipe_horaire (utilisateur_id, jour, debut, fin, lieu, pause_debut, pause_fin) VALUES (?,?,?,?,?,?,?)');
  for (const p of plages) ins.run(uid, p.jour, p.debut, p.fin, p.lieu, p.pause_debut, p.pause_fin);
}
r.put('/horaire', authRequired, (req, res) => {
  if (reserve(req, res)) return;
  const uid = req.body?.utilisateur && GERER.includes(req.user.role) ? Number(req.body.utilisateur) : req.user.id;
  const plages = nettoyerPlages(req.body?.plages);
  db.transaction(() => ecrireHoraire(uid, plages))();
  res.json({ ok: true, plages: plages.length });
});

/* LA SEMAINE DE L'ÉQUIPE (12 octobre 2026, Charles : « une fenêtre de paramètre pour la semaine,
 * car c'est mon équipe ») : tous les horaires d'un coup, lus et écrits ensemble. On écrit les
 * seules personnes envoyées (celles qu'on a modifiées), en une transaction. */
r.get('/horaires', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Réservé à la direction et à la direction adjointe.' });
  const comptes = db.prepare(`SELECT id, nom_complet, email, role FROM utilisateur WHERE COALESCE(actif, 1) = 1
    AND (role <> 'professeur' OR id IN (SELECT utilisateur_id FROM equipe_horaire))`).all();
  const plages = db.prepare('SELECT utilisateur_id, jour, debut, fin, lieu, pause_debut, pause_fin FROM equipe_horaire ORDER BY jour, debut').all();
  const lundi = lundiDe(/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : maintenant().date);
  res.json(comptes.map(u => ({ id: u.id, nom: nomDe(u), role: ROLES[u.role] || u.role, tt: semaineTempsDeTravail(u.id, lundi),
    plages: plages.filter(p => p.utilisateur_id === u.id).map(({ utilisateur_id, ...p }) => p) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));
});
r.put('/horaires', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Réservé à la direction et à la direction adjointe.' });
  const lot = (Array.isArray(req.body?.personnes) ? req.body.personnes : []).filter(x => Number(x.utilisateur));
  let n = 0;
  db.transaction(() => { for (const x of lot) { const pl = nettoyerPlages(x.plages); ecrireHoraire(Number(x.utilisateur), pl); n += pl.length; } })();
  res.json({ ok: true, personnes: lot.length, plages: n });
});

/* LA PAUSE DE MIDI POUR TOUTE L'ÉQUIPE (12 octobre 2026, Charles : « et… les autres ? ») : les
 * horaires saisis avant la pause n'en portent pas. Les plages qui passent midi SANS pause reçoivent
 * 12 h 00 – 12 h 30 ; une pause déjà posée n'est jamais touchée. ?simuler=1 compte sans écrire. */
r.post('/horaire/pause-midi', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Réservé à la direction et à la direction adjointe.' });
  const cibles = db.prepare(`SELECT h.id, h.utilisateur_id, u.nom_complet, u.email FROM equipe_horaire h JOIN utilisateur u ON u.id = h.utilisateur_id
    WHERE h.pause_debut IS NULL AND h.debut <= '12:00' AND h.fin >= '12:30'`).all();
  const personnes = [...new Set(cibles.map(c => nomDe(c)))].sort((a, b) => a.localeCompare(b, 'fr'));
  if (req.query.simuler !== '1') {
    const maj = db.prepare("UPDATE equipe_horaire SET pause_debut = '12:00', pause_fin = '12:30' WHERE id = ?");
    db.transaction(() => { for (const c of cibles) maj.run(c.id); })();
  }
  res.json({ ok: true, plages: cibles.length, personnes, simule: req.query.simuler === '1' });
});

/** Le numéro que j'accepte d'afficher (vide : aucun). */
/* LE NUMÉRO D'UN AUTRE (12 octobre 2026, Charles : « je ne sais pas modifier ») : la direction et le
 * secrétariat le saisissent aussi, depuis Horaires de l'équipe — attendre que chacun le fasse
 * laissait la frise pleine de « pas de numéro affiché », secours compris. */
r.get('/telephone', authRequired, (req, res) => {
  if (req.query.utilisateur && Number(req.query.utilisateur) !== req.user.id && reserve(req, res)) return;
  const uid = req.query.utilisateur && GERER.includes(req.user.role) ? Number(req.query.utilisateur) : req.user.id;
  res.json({ telephone: db.prepare('SELECT telephone_affiche t FROM utilisateur WHERE id = ?').get(uid)?.t || '' });
});
r.put('/telephone', authRequired, (req, res) => {
  // CHACUN RÈGLE SON NUMÉRO (3.5.970, Charles) ; la direction règle aussi celui des autres.
  const autre = req.body?.utilisateur && Number(req.body.utilisateur) !== req.user.id;
  if (autre && reserve(req, res)) return;
  const uid = autre ? Number(req.body.utilisateur) : req.user.id;
  const t = String(req.body?.telephone || '').replace(/[^\d+ ./()-]/g, '').trim().slice(0, 30);
  db.prepare('UPDATE utilisateur SET telephone_affiche = ? WHERE id = ?').run(t || null, uid);
  res.json({ ok: true, telephone: t || null });
});

/** Le tour de rôle des permanences. */
r.get('/permanences', authRequired, (req, res) => {
  const m = maintenant();
  const l = db.prepare(`SELECT p.*, u.nom_complet, u.email FROM equipe_permanence p LEFT JOIN utilisateur u ON u.id = p.utilisateur_id
    WHERE p.date >= ? ORDER BY p.date, p.debut LIMIT 200`).all(m.date);
  res.json(l.map(p => ({ id: p.id, date: p.date, debut: p.debut, fin: p.fin, note: p.note, utilisateur_id: p.utilisateur_id, nom: (p.nom_complet || p.email) ? nomDe(p) : '—',
    secours1_id: p.secours1_id, secours2_id: p.secours2_id,
    secours1: nomCompte(p.secours1_id), secours2: nomCompte(p.secours2_id) })));
});
r.post('/permanences', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Le tour de rôle se tient par la direction et la direction adjointe.' });
  const b = req.body || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : null;
  if (!date || !hhmm(b.debut) || !hhmm(b.fin) || !(b.debut < b.fin) || !Number(b.utilisateur_id)) return res.status(400).json({ error: 'Date, heures et personne requises.' });
  // Une même permanence sur plusieurs semaines : « répéter » n fois, de semaine en semaine.
  const fois = Math.min(52, Math.max(1, Number(b.repeter) || 1));
  const ins = db.prepare('INSERT INTO equipe_permanence (date, debut, fin, utilisateur_id, note, cree_par, secours1_id, secours2_id) VALUES (?,?,?,?,?,?,?,?)');
  db.transaction(() => {
    for (let k = 0; k < fois; k++) {
      const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 7 * k);
      ins.run(d.toISOString().slice(0, 10), b.debut, b.fin, Number(b.utilisateur_id), String(b.note || '').trim().slice(0, 120) || null, req.user?.nom || req.user?.email || null,
        Number(b.secours1_id) || null, Number(b.secours2_id) || null);
    }
  })();
  res.json({ ok: true, ajoutees: fois });
});
/** Les permanences habituelles, sans date. */
const nomCompte = id => { const u = id ? db.prepare('SELECT nom_complet, email FROM utilisateur WHERE id = ?').get(id) : null; return u ? nomDe(u) : null; };
r.get('/permanences/habituelles', authRequired, (req, res) => {
  res.json(db.prepare('SELECT * FROM equipe_permanence_habituelle ORDER BY debut, id').all().map(h => ({
    id: h.id, jours: String(h.jours).split(',').map(Number), debut: h.debut, fin: h.fin, note: h.note,
    utilisateur_id: h.utilisateur_id, secours1_id: h.secours1_id, secours2_id: h.secours2_id, nom: nomCompte(h.utilisateur_id) || '—',
    secours1: nomCompte(h.secours1_id), secours2: nomCompte(h.secours2_id) })));
});
r.post('/permanences/habituelles', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Les permanences se tiennent par la direction et le secrétariat.' });
  const b = req.body || {};
  const jours = [...new Set((Array.isArray(b.jours) ? b.jours : []).map(Number).filter(j => j >= 1 && j <= 7))].sort();
  if (!jours.length || !hhmm(b.debut) || !hhmm(b.fin) || !(b.debut < b.fin) || !Number(b.utilisateur_id)) return res.status(400).json({ error: 'Jours, heures et personne requis.' });
  const s1 = Number(b.secours1_id) || null, s2 = Number(b.secours2_id) || null;
  db.prepare('INSERT INTO equipe_permanence_habituelle (jours, debut, fin, utilisateur_id, secours1_id, secours2_id, note, cree_par) VALUES (?,?,?,?,?,?,?,?)')
    .run(jours.join(','), b.debut, b.fin, Number(b.utilisateur_id), s1, s2, String(b.note || '').trim().slice(0, 120) || null, req.user?.nom || req.user?.email || null);
  res.json({ ok: true });
});
/* MODIFIER UNE PERMANENCE (12 octobre 2026, Charles : « je ne sais toujours pas changer les
 * horaires ») : il fallait la supprimer et la recréer. Mêmes contrôles qu'à l'ajout. */
r.put('/permanences/habituelles/:id', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Les permanences se tiennent par la direction et le secrétariat.' });
  const b = req.body || {};
  const jours = [...new Set((Array.isArray(b.jours) ? b.jours : []).map(Number).filter(j => j >= 1 && j <= 7))].sort();
  if (!jours.length || !hhmm(b.debut) || !hhmm(b.fin) || !(b.debut < b.fin) || !Number(b.utilisateur_id)) return res.status(400).json({ error: 'Jours, heures et personne requis.' });
  const n = db.prepare('UPDATE equipe_permanence_habituelle SET jours = ?, debut = ?, fin = ?, utilisateur_id = ?, secours1_id = ?, secours2_id = ?, note = ? WHERE id = ?')
    .run(jours.join(','), b.debut, b.fin, Number(b.utilisateur_id), Number(b.secours1_id) || null, Number(b.secours2_id) || null,
      String(b.note || '').trim().slice(0, 120) || null, Number(req.params.id)).changes;
  if (!n) return res.status(404).json({ error: 'Permanence introuvable.' });
  res.json({ ok: true });
});
r.put('/permanences/:id', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Réservé.' });
  const b = req.body || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : null;
  if (!date || !hhmm(b.debut) || !hhmm(b.fin) || !(b.debut < b.fin) || !Number(b.utilisateur_id)) return res.status(400).json({ error: 'Date, heures et personne requises.' });
  const n = db.prepare('UPDATE equipe_permanence SET date = ?, debut = ?, fin = ?, utilisateur_id = ?, secours1_id = ?, secours2_id = ?, note = ? WHERE id = ?')
    .run(date, b.debut, b.fin, Number(b.utilisateur_id), Number(b.secours1_id) || null, Number(b.secours2_id) || null,
      String(b.note || '').trim().slice(0, 120) || null, Number(req.params.id)).changes;
  if (!n) return res.status(404).json({ error: 'Permanence introuvable.' });
  res.json({ ok: true });
});
r.delete('/permanences/habituelles/:id', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Réservé.' });
  db.prepare('DELETE FROM equipe_permanence_habituelle WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});
r.delete('/permanences/:id', authRequired, (req, res) => {
  if (!GERER.includes(req.user.role)) return res.status(403).json({ error: 'Réservé.' });
  db.prepare('DELETE FROM equipe_permanence WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});
/** Les personnes qu'on peut mettre de permanence : les comptes actifs hors enseignants. */
r.get('/personnes', authRequired, (req, res) => {
  res.json(db.prepare(`SELECT id, nom_complet, email, role, telephone_affiche FROM utilisateur WHERE COALESCE(actif, 1) = 1 AND role <> 'professeur' ORDER BY nom_complet`).all()
    .map(u => ({ id: u.id, nom: nomDe(u), role: ROLES[u.role] || u.role, a_telephone: !!u.telephone_affiche })));
});

export default r;
