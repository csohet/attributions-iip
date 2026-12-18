// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * CE QUE LE MOTEUR D'HORAIRE DU CAMPUS REÇOIT (Horaires et logistique, étape 3). Charles, 18/12/2026 : « le mode de construction des UE
 * est celui du Labo ». Les demandes de l'IIP sont donc celles du laboratoire (`demandesDuLabo`, sur `cohorte` : verre, activités,
 * groupes, demi-groupes, organisations, fenêtres), pour TOUTES les sections et TOUS leurs blocs, traduites pour le moteur
 * (`frontend/src/lib/moteurHoraire.js`) :
 *  - les GROUPES ATOMIQUES : « section|bloc|o<org>|b<brique> » — une théorie de tout le bloc touche toutes les briques de toutes les
 *    organisations ; un TP, ses briques ; une demande d'une organisation, celles de son organisation ;
 *  - la SEMAINE TYPE : n séances par semaine = périodes ÷ (durée de la plage × semaines de sa fenêtre), au moins une ;
 *  - les PLAGES PERMISES : la base de l'école (l'horaire du campus) moins le rouge « toute l'année » de la section, bornées par son
 *    PROFIL (jour dès 8 h, décalé dès 15 h 30 ou l'heure choisie) ; `prefere` = son heure de début, que le moteur serre au plus près ;
 *  - les DISPONIBILITÉS : planning_contrainte « prof » (IIP) et « campus » (HELB, ASBL), toute l'année.
 * Les cours de la HELB n'entrent pas encore : ils viendront de son horaire.
 */
import db from '../db/index.js';
import { baseEcole, plagesDe, reglesDe, demandesDuLabo, MINUTES_PERIODE } from './simulationHoraire.js';
import { cohorte } from './groupesCommuns.js';
import { placementsSection } from './placement.js';
import { listeLocaux } from './locauxCampus.js';

const min = h => { const [a, b] = String(h).split(':').map(Number); return a * 60 + (b || 0); };

export function entreeMoteur(annee, { sections = null } = {}) {
  const base = baseEcole();
  const plages = base.map(c => ({ jour: c.jour, debut: min(c.debut), fin: min(c.fin) }));
  const iPlage = new Map(base.map((c, i) => [`${c.jour}|${c.debut}`, i]));
  const nbSemaines = db.prepare(`SELECT COUNT(*) n FROM annee_calendrier WHERE annee_scolaire = ? AND type = 'cours'`).get(annee)?.n || 30;
  const toutes = sections || db.prepare('SELECT code FROM section ORDER BY code').all().map(x => x.code);
  const demandes = [], classes = [], vides = [];
  for (const section of toutes) {
    // Le PROFIL de la section (jour ou décalé) borne ses plages ; le moteur place au plus près de son heure de début.
    const rg = reglesDe(section), deb = rg.regle ? min(rg.debut) : 0, fin = rg.regle ? min(rg.fin) : 24 * 60;   // sans profil réglé : rien ne borne
    const permises = plagesDe(section).map(c => iPlage.get(`${c.jour}|${c.debut}`)).filter(i => i != null && plages[i].debut >= deb && plages[i].fin <= fin);
    if (!permises.length) { vides.push({ section, raison: `aucune plage de cours entre ${rg.debut} et ${rg.fin}` }); continue; }
    const longueur = Math.min(...permises.map(i => plages[i].fin - plages[i].debut).filter(x => x >= 60)) || 120;
    const blocs = [...new Set(Object.values(placementsSection(section, annee)).map(p => p.bloc).filter(Boolean))].sort();
    for (const bloc of blocs) {
      let c, dem;
      try { c = cohorte(section, bloc, annee); dem = demandesDuLabo(c, annee); } catch (e) { vides.push({ section, bloc, raison: e.message }); continue; }
      if (!dem.length) continue;
      const B = Math.max(1, c.nb_briques || 1);
      const orgs = [...new Set([1, ...dem.filter(d => d.orgs).map(d => d.org)])];
      const nbEtu = (c.etudiants || []).length;
      classes.push({ section, bloc, etudiants: nbEtu, briques: B, demandes: dem.length, profil: rg.regle ? rg.profil : null, debut: rg.debut, fin: rg.fin });
      for (const d of dem) {
        const os = d.orgs ? [d.org] : orgs;
        const unites = os.flatMap(o => d.briques.map(b => `${section}|${bloc}|o${o}|b${b}`));
        const sem = d.quadri === 'AN' ? nbSemaines : Math.max(1, Math.round(nbSemaines / 2));
        const fen = d.fenetre ? Math.max(1, Math.round((new Date(d.fenetre.fin) - new Date(d.fenetre.de)) / 6048e5) + 1) : sem;
        const n = Math.max(1, Math.round((d.minutes || 0) / longueur / Math.min(sem, fen)));
        demandes.push({ id: `${section}|${bloc}|${d.cle}`, section, bloc, ue: d.ue_num, cours: d.cours_code, libelle: `${d.cours_nom || d.cours_code}${d.activite ? ` · ${d.activite}` : ''}`,
          groupe: d.groupe, professeur: d.professeur, unites, profs: d.professeur_id ? [String(d.professeur_id)] : [], duree: longueur, n: Math.min(n, 5),
          effectif: Math.max(1, Math.round(nbEtu * d.briques.length / B)), type: null, plages: permises,
          quadri: d.quadri, periodes: d.periodes, prefere: rg.regle ? deb : null, profil: rg.regle ? rg.profil : null });
      }
    }
  }
  const locaux = listeLocaux().filter(l => l.actif && (l.places || 0) > 0)
    .map(l => ({ nom: l.nom, places: l.places, type: l.type || null, lieu: l.hors_campus ? 'hors' : 'campus' }));
  const dispos = {};
  for (const r of db.prepare(`SELECT type, cible, jour, debut, valeur FROM planning_contrainte WHERE type IN ('prof', 'campus') AND quadrimestre = 'AN'`).all()) {
    (dispos[r.cible] || (dispos[r.cible] = {}))[`${r.jour}|${min(r.debut)}`] = r.valeur;
  }
  return { annee, plages, locaux, trajets: { 'campus|hors': 30 }, dispos, demandes, classes, vides, minutesPeriode: MINUTES_PERIODE };
}
