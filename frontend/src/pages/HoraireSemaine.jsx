// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'HORAIRE DE LA SEMAINE (Charles, 28 septembre 2026 : « copier le
 * fonctionnement d'Hyperplanning, mais en plus simple — une grille qui montre
 * la semaine, des tuiles déplaçables pour les blocs de 2 h ou 1 h, sur base
 * des attributions et des groupes »).
 *
 * Trois lectures d'une même grille : la classe (une section et un bloc), le
 * professeur, le local. Dans la lecture par classe, le BAC dit ce qui reste à
 * poser, groupe par groupe ; on y prend une carte et on la pose sur la grille.
 * Une tuile se déplace au quart d'heure, se rallonge par le bas, s'ouvre d'un
 * clic (local, durée, annulation). Un conflit — même professeur, même local,
 * même classe au même moment — se voit sur la tuile, il n'est pas interdit.
 *
 * Rien ne se devine : une séance déplacée l'est par la personne connectée, et
 * le serveur le garde.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconArrowsLeftRight, IconChevronLeft, IconChevronRight, IconPlus, IconTrash } from '@tabler/icons-react';
import { authHeaders, getAnnee, getUser } from '../lib/api.js';
import { Fenetre, Tableau, TableauEntete, Th, Td, Tr, TableauVide, MenuPoints, BulleAide, useEditionsEcran, useImportsEcran, ChiffreEtat, RangeeChiffres } from '../components/ui.jsx';
import { passeRole, useDroits } from '../lib/droits.js';
import { informer, choisir, saisir, demander } from '../lib/dialogue.jsx';
import { ouvrirApercu } from '../lib/apercu.js';
import ChangerCoursSeances from '../components/ChangerCoursSeances.jsx';
import JourneeHoraire from '../components/JourneeHoraire.jsx';
import NouvelleSeance from '../components/NouvelleSeance.jsx';
import BarreSemaines, { semainesDeLAnnee } from '../components/BarreSemaines.jsx';
import PrevenirSeances, { HeuresDonnees } from '../components/PrevenirSeances.jsx';
import { teinteCours, styleTuileCours } from '../lib/teinteCours.js';

const H0 = 8, H1 = 21, PX = 12;                     // 12 px par quart d'heure
const NOMS_JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const teinte = teinteCours;
const hm = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const deHm = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const lisible = t => { const n = hm(t); return `${Math.floor(n / 60)}h${String(n % 60).padStart(2, '0')}`; };
const iso = d => d.toISOString().slice(0, 10);
const MODULE = 120;
const MODULES_DEFAUT = [480, 600, 720, 840, 960, 1080].map(m => [m, m + MODULE]);
const etiquette = m => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const ajouter = (dIso, n) => { const d = new Date(dIso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const lundiDe = dIso => { const d = new Date(dIso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return iso(d); };
const court = dIso => dIso.slice(8, 10) + '-' + dIso.slice(5, 7);
const RAISONS = { professeur: 'le professeur est déjà pris', local: 'le local est déjà occupé', classe: 'la classe a déjà cours' };
// L'ACTIVITÉ D'UNE SÉANCE (3.5.735, Charles : « il faut aussi afficher les activités ») : celle de l'attribution reliée, sinon la
// matière de l'import ; sans « (TP) » répété quand le libellé le porte déjà.
const gnet = g => String(g || '').replace(/\s/g, '').toUpperCase().replace(/^\d+(?=[A-Z])/, '');
const activiteDe = s => {
  if (s.attribution?.activite) return s.attribution.activite;
  // Pas encore reliée : l'attribution du même groupe et du même professeur, si elle est seule à convenir.
  const g = gnet(s.sous_groupe);
  const c = (s.attributions || []).filter(a => (g ? gnet(a.code) === g : String(a.code || '').toUpperCase() === 'TS') && (!s.professeur_id || a.professeur_id === s.professeur_id));
  if (c.length === 1 && c[0].activite) return c[0].activite;
  return (s.matiere && s.matiere !== s.cours_nom ? s.matiere : '').trim();
};
export const MOTIFS_ANNULATION = { absence: 'Absence de l’enseignant', fermeture: 'Fermeture de l’école ou férié', greve: 'Grève, intempéries',
  deplacee: 'Déplacée (une autre séance la remplace)', sans_objet: 'Plus d’objet (programme terminé, examen)', autre: 'Autre' };
const nomProf = s => [s.prof_nom, s.prof_prenom].filter(Boolean).join(' ') || s.professeur_texte || '';

async function appel(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: authHeaders() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}

/* LA CONSULTATION (3.1.465, Charles : « l'horaire doit être visible dans Organisation sans passer par le labo,
   qui est l'outil de création ») : `consultation` montre la semaine sans bac ni geste d'écriture. */
export default function HoraireSemaine({ consultation = false }) {
  const [annee] = useState(getAnnee());
  /* LE GESTE, PAS UNE LISTE DE RÔLES (3.5.997, Charles : « le secrétariat doit avoir tous les accès pour l'horaire ; ce n'est
     ni prévu dans les gestes ni rien ») : Configuration → Accès → Les gestes → « Composer l'horaire », secrétariat compris. */
  const droits = useDroits();
  const roleEcrit = droits.peut('planification.horaire_ecrire');
  const peutImporter = !consultation && droits.peut('planification.horaire_importer');
  const peutEcrire = !consultation && roleEcrit;
  /* LA FENÊTRE D'UNE SÉANCE SE MODIFIE LÀ OÙ L'ON EST (3.5.725, Charles : « pas moyen de changer les noms » ; « je suis
     directeur, si j'ai accès… il ne faut pas démultiplier les écrans »). En consultation, ni bac ni glisser, mais la fenêtre d'une
     séance (professeur, local, durée, annulation, remarque) s'écrit pour qui en a le droit (`roleEcrit`). */

  /* L'HORAIRE D'UN PROFESSEUR EN UN CLIC (3.5.716, Charles : « un bouton calendrier qui va directement sur l'horaire du prof ») :
     `?prof=<id>` ouvre la vue « professeur » sur lui (liste du personnel). */
  const profDeLAdresse = (() => { try { const v = Number(new URLSearchParams(window.location.search).get('prof')); return v > 0 ? String(v) : ''; } catch { return ''; } })();
  const [vue, setVue] = useState(profDeLAdresse ? 'professeur' : 'classe');
  const [cle, setCle] = useState(profDeLAdresse);
  const [classes, setClasses] = useState([]);
  const [ref, setRef] = useState({ profs: [], locaux: [] });
  const [lundi, setLundi] = useState(() => lundiDe(iso(new Date())));
  /* LA BARRE DES SEMAINES (3.5.825) : les semaines ALLUMÉES. Une seule : l'horaire de toujours (glisser, rallonger). Plusieurs :
     les séances qui reviennent au même jour et aux mêmes heures se lisent en une tuile « n / N semaines », et se modifient
     ensemble — seulement leurs séances des semaines allumées. */
  const [calendrier, setCalendrier] = useState([]);
  const [allumees, setAllumees] = useState(() => new Set([lundiDe(iso(new Date()))]));
  const [autres, setAutres] = useState({});         // lundi → séances des autres semaines allumées
  const [multi, setMulti] = useState(null);         // la tuile de plusieurs semaines ouverte
  const [prevenir, setPrevenir] = useState(null);   // ids des séances à annoncer (3.5.826)
  /* LA FICHE À DROITE, PAS EN FENÊTRE (3.5.831, Charles : « je ne veux pas un pop up, mais que la fenêtre se coupe en deux, et que
     le contenu soit dans la partie droite ») ; et LES SEMAINES DU COURS dans la barre (« même si l'heure est différente ; mêmes
     heures : cellules bleues ; heures qui divergent : entourées de bleu »). */
  const [voletEl, setVoletEl] = useState(null);
  const [occur, setOccur] = useState(null);         // { id, items, map: lundi → 'meme' | 'diff' }
  const [portee, setPortee] = useState('une');
  const [coursListe, setCoursListe] = useState(null);   // les cours de l'année, pour changer le cours d'une séance (3.5.832)
  const [aPrevenir, setAPrevenir] = useState(null); // séances que l'on vient de déplacer : le bandeau propose de prévenir
  const [heures, setHeures] = useState(false);       // les heures données (3.5.826)
  /* OÙ L'ON PEUT POSER (3.5.827) : la carte du bac dont on montre les places possibles, sur les semaines allumées. */
  const [diag, setDiag] = useState(null);           // { carte, cases }
  /* L'HORAIRE EN PIÈCE (3.5.829) : la vue ouverte (classe, enseignant, local), les semaines allumées, la forme au choix ; l'aperçu
     commun l'imprime ou l'envoie. */
  const imprimer = async () => {
    const forme = await choisir({ titre: 'Imprimer l’horaire', message: `${allumees.size} semaine(s) allumée(s). Quelle forme ?`,
      choix: [{ valeur: 'type', libelle: 'La semaine type', aide: 'Une grille ; chaque séance dit ses semaines ou ses exceptions (« sauf le 2/11 »).' },
        { valeur: 'semaines', libelle: 'Semaine par semaine', aide: 'Une page par semaine allumée.' },
        { valeur: 'liste', libelle: 'La liste des séances', aide: 'Date, heures, cours, enseignant, local ; les annulées barrées avec leur motif.' }] });
    if (!forme) return;
    const ls = [...allumees].sort();
    try {
      const q = new URLSearchParams({ annee, vue, cle, forme, du: ls[0], au: ajouter(ls[ls.length - 1], 6) });
      const j = await appel(`/api/horaire/document?${q}`);
      ouvrirApercu({ html: j.html, titre: j.titre, nomFichier: j.nom_fichier, sujetMail: j.titre, envoiPossible: true, pdf: { page_css: true } });
    } catch (e) { setErreur(e.message); }
  };
  const montrerPlaces = async g => {
    if (!g) { setDiag(null); return; }
    try {
      const j = await appel('/api/horaire/diagnostic', { method: 'POST', body: JSON.stringify({ annee, lundis: [...allumees], vue, cle,
        ...(g.attribution_id ? { attribution_id: g.attribution_id } : { groupe_id: g.id }), duree }) });
      setDiag({ carte: g.id, cases: j.cases || [], raison: j.raison || null });
    } catch (e) { setErreur(e.message); }
  };
  const allerA = l => setAllumees(new Set([l]));
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState(null);
  /* CHEZ NOUS, UN MODULE FAIT 120 MINUTES (Charles, 9 octobre 2026 : « ça DOIT
     être 120 min »). La grille montre les PLAGES de la section (Groupes communs
     → plages horaires), une tuile se pose et se déplace sur le début d'un
     module, et une séance se rallonge de 2 h en 2 h. Sans plages réglées, des
     modules de 2 h à partir de 8 h. */
  const duree = MODULE;
  const [plages, setPlages] = useState([]);
  const [sel, setSel] = useState(null);             // séance ouverte dans la bulle
  const [jourDetail, setJourDetail] = useState(null);
  const [nouvelle, setNouvelle] = useState(null);   // le « + » (3.5.750) : { date }
  const [relier, setRelier] = useState(false);   // relier les séances aux attributions (3.5.727)   // la journée en détail (3.5.725) : sa date
  const [placer, setPlacer] = useState(null);       // « Placer » sans glisser (3.5.718) : { carte, date, debut, fin, local }
  const [recopie, setRecopie] = useState(null);     // fenêtre de recopie
  const [importer, setImporter] = useState(false);  // import Hyperplanning (CSV)
  const [importLocaux, setImportLocaux] = useState(false);   // les locaux d'Hyperplanning (3.5.834)
  const [changerCours, setChangerCours] = useState(false);  // changer le cours de plusieurs séances (24/11/2026)
  // Ouverte à la coordination dans ses sections depuis 3.5.749.
  const peutChangerCours = !consultation && roleEcrit;
  const [glisse, setGlisse] = useState(null);       // { id | groupe, d, debut, fin } pendant un geste
  const [menuSeance, setMenuSeance] = useState(null);   // le clic droit sur une séance (3.5.997) : { x, y, s }
  const grille = useRef(null);

  useEffect(() => {
    appel(`/api/horaire/classes?annee=${annee}`).then(l => { setClasses(l); if (!cle && l[0]) setCle(l[0].cle); }).catch(e => setErreur(e.message));
    appel(`/api/horaire/referentiel?annee=${annee}`).then(setRef).catch(() => {});
    // eslint-disable-next-line
  }, [annee]);

  const charger = () => {
    if (!cle) { setData(null); return; }
    appel(`/api/horaire/semaine?annee=${annee}&lundi=${lundi}&vue=${vue}&cle=${encodeURIComponent(cle)}`)
      .then(j => { setData(j); setErreur(null); }).catch(e => setErreur(e.message));
  };
  const chargerAttendu = () => (!cle ? Promise.resolve()
    : appel(`/api/horaire/semaine?annee=${annee}&lundi=${lundi}&vue=${vue}&cle=${encodeURIComponent(cle)}`)
      .then(j => { setData(j); setErreur(null); }).catch(e => setErreur(e.message)));
  useEffect(charger, [annee, lundi, vue, cle]);   // eslint-disable-line
  useEffect(() => { appel(`/api/horaire/semaines?annee=${annee}`).then(setCalendrier).catch(() => {}); }, [annee]);
  const semaines52 = useMemo(() => semainesDeLAnnee(calendrier), [calendrier]);
  useEffect(() => { const l = [...allumees].sort()[0]; if (l && l !== lundi) setLundi(l); }, [allumees]);   // eslint-disable-line
  const chargerAutres = () => {
    const l = [...allumees].sort().slice(1);
    if (!cle || !l.length) { setAutres({}); return; }
    Promise.all(l.map(x => appel(`/api/horaire/semaine?annee=${annee}&lundi=${x}&vue=${vue}&cle=${encodeURIComponent(cle)}`).then(j => [x, j.seances || []]).catch(() => [x, []])))
      .then(r => setAutres(Object.fromEntries(r)));
  };
  useEffect(chargerAutres, [allumees, annee, vue, cle]);   // eslint-disable-line
  useEffect(() => {
    setPortee('une');
    if (sel && !coursListe) appel(`/api/horaire/changer-cours/choix?annee=${annee}`).then(j => setCoursListe(j.cours || [])).catch(() => setCoursListe([]));
    if (!sel || String(sel.id).startsWith('m:')) { setOccur(null); return; }
    appel(`/api/horaire/occurrences/${sel.id}`).then(j => {
      const map = new Map();
      for (const x of j.occurrences) { const l = lundiDe(x.date); if (map.get(l) !== 'meme') map.set(l, x.meme ? 'meme' : 'diff'); }
      setOccur({ id: sel.id, items: j.occurrences, map });
    }).catch(() => setOccur(null));
  }, [sel?.id]);   // eslint-disable-line
  const sectionVue = vue === 'classe' ? classes.find(c => c.cle === cle)?.section : null;
  useEffect(() => {
    if (!sectionVue) { setPlages([]); return; }
    appel(`/api/etudiants/horaire-plages?section=${encodeURIComponent(sectionVue)}`).then(j => setPlages(j.plages || [])).catch(() => setPlages([]));
  }, [sectionVue]);
  // Les modules d'un jour (0 = lundi), en minutes.
  const modulesDu = d => {
    const l = plages.filter(p => p.jour === d + 1).map(p => [hm(p.debut), hm(p.fin)]);
    return l.length ? l : plages.length ? [] : MODULES_DEFAUT;
  };
  // Le début de module le plus proche ; un jour sans plage garde le pas de 2 h depuis 8 h.
  const caler = (d, m) => {
    const l = modulesDu(d);
    if (!l.length) return H0 * 60 + Math.round((m - H0 * 60) / MODULE) * MODULE;
    return l.reduce((best, [a]) => (Math.abs(a - m) < Math.abs(best - m) ? a : best), l[0][0]);
  };

  const choisirVue = v => {
    setVue(v); setSel(null);
    setCle(v === 'classe' ? (classes[0]?.cle || '') : v === 'professeur' ? String(ref.profs[0]?.id || '') : (ref.locaux[0]?.nom || ''));
  };

  const nbAllumees = allumees.size;
  const seancesSemaine = data?.seances || [];
  // Plusieurs semaines : une tuile par séance qui revient (même jour, mêmes heures, même cours, même groupe, même professeur).
  const seances = useMemo(() => {
    if (nbAllumees < 2) return seancesSemaine;
    const jourDe = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
    const groupes = new Map();
    const toutes = [...seancesSemaine.map(x => [lundi, x]), ...Object.entries(autres).flatMap(([l, xs]) => xs.map(x => [l, x]))];
    for (const [l, x] of toutes) {
      const k = [jourDe(x.date), x.heure_debut, x.heure_fin, x.cours_code, x.sous_groupe || '', x.professeur_id || x.professeur_texte || '', x.annule ? 1 : 0].join('|');
      if (!groupes.has(k)) groupes.set(k, { ...x, id: `m:${k}`, date: ajouter(lundi, jourDe(x.date)), _ids: [], _sem: new Set(), conflits: [] });
      const g = groupes.get(k); g._ids.push(x.id); g._sem.add(l);
    }
    return [...groupes.values()].map(g => ({ ...g, _n: g._sem.size }));
  }, [seancesSemaine, autres, nbAllumees, lundi]);   // eslint-disable-line

  // Du lundi au samedi ; le dimanche paraît s'il porte une séance (distanciel).
  const indexJour = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const nbJours = seances.some(s => indexJour(s.date) === 6) ? 7 : 6;
  const jours = (data?.jours || []).slice(0, nbJours);
  /* 3.5.1001 — LA TUILE SUIT LA SOURIS (Charles : « quand je fais drag drop, on ne voit pas le changement ») : pendant le geste, et
     jusqu'à ce que l'horaire soit relu, la séance déplacée est dessinée à sa nouvelle place — autre jour compris. */
  const seancesVues = useMemo(() => {
    if (!glisse?.id || glisse.d == null || !jours[glisse.d]) return seances;
    return seances.map(x => x.id === glisse.id
      ? { ...x, date: jours[glisse.d].date, heure_debut: deHm(glisse.debut), heure_fin: deHm(glisse.fin), _glisse: true } : x);
  }, [seances, glisse, jours]);   // eslint-disable-line
  const hauteur = (H1 - H0) * 4 * PX;

  // ── Les gestes : poser, déplacer, rallonger ──────────────────────────────
  const posDe = (x, y) => {
    const cols = [...(grille.current?.querySelectorAll('[data-jour]') || [])];
    for (const c of cols) {
      const r = c.getBoundingClientRect();
      if (x >= r.left && x <= r.right) return { d: Number(c.dataset.jour), m: H0 * 60 + Math.round((y - r.top) / PX) * 15 };
    }
    return null;
  };
  const borne = (debut, long) => Math.max(H0 * 60, Math.min(H1 * 60 - long, debut));

  function commencer(ev, geste) {
    if (nbAllumees > 1) { if (geste.seance) setMulti(geste.seance); return; }
    if (!peutEcrire) { if (geste.seance) setSel(geste.seance); return; }
    if (geste.groupe && diag?.carte !== geste.groupe.id) montrerPlaces(geste.groupe);
    ev.preventDefault();
    const x0 = ev.clientX, y0 = ev.clientY;
    let bouge = false, courant = null;
    const mv = e => {
      if (!bouge && Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) < 4) return;
      bouge = true;
      if (geste.type === 'rallonger') {
        const p = posDe(e.clientX, e.clientY);
        if (!p) return;
        const d0 = hm(geste.seance.heure_debut);
        const fin = Math.min(H1 * 60, d0 + Math.max(1, Math.round((p.m - d0) / MODULE)) * MODULE);
        courant = { id: geste.seance.id, d: geste.d, debut: hm(geste.seance.heure_debut), fin };
      } else {
        const p = posDe(e.clientX, e.clientY - geste.decalY);
        if (!p) return;
        const debut = borne(caler(p.d, p.m), geste.long);
        courant = { id: geste.seance?.id, groupe: geste.groupe, d: p.d, debut, fin: debut + geste.long };
      }
      setGlisse(courant);
    };
    const up = async () => {
      document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up);
      if (!bouge || !courant) { setGlisse(null); if (geste.seance) setSel(geste.seance); return; }
      if (!geste.seance) setGlisse(null);   // une carte du bac : la nouvelle séance vient de la relecture
      const corps = { date: jours[courant.d]?.date, heure_debut: deHm(courant.debut), heure_fin: deHm(courant.fin) };
      try {
        if (geste.groupe) await appel('/api/horaire/seance', { method: 'POST', body: JSON.stringify({ ...corps,
          ...(geste.groupe.attribution_id ? { attribution_id: geste.groupe.attribution_id } : { groupe_id: geste.groupe.id }) }) });
        else {
          /* LA SÉRIE (3.5.828) : la séance a des sœurs (même cours, groupe, enseignant, jour et heures) — on choisit jusqu'où le
             geste porte. Les séances qui ont déjà des présences gardent leur place. */
          let serie = 'une';
          try {
            const n = await appel(`/api/horaire/serie/${courant.id}`);
            if (n.toutes > 0) {
              serie = await choisir({ titre: 'Déplacer la série ?', message: `${geste.seance.cours_code} : ${n.toutes} autre(s) séance(s) de la même série sur l’année.`,
                choix: [{ valeur: 'une', libelle: 'Cette séance seulement' },
                  ...(n.suivantes ? [{ valeur: 'suivantes', libelle: `Celle-ci et les suivantes (${n.suivantes + 1})` }] : []),
                  { valeur: 'toutes', libelle: `Toute la série (${n.toutes + 1})` }] });
              if (!serie) { setGlisse(null); charger(); return; }
            }
          } catch { /* sans série connue : la séance seule */ }
          const r = await appel(`/api/horaire/seance/${courant.id}`, { method: 'PUT', body: JSON.stringify({ ...corps, serie }) });
          if (r.serie?.gardees?.length) await informer(`${r.serie.deplacees} séance(s) de la série déplacée(s). ${r.serie.gardees.length} séance(s) qui portent déjà des présences gardent leur place : ${r.serie.gardees.map(d => court(d)).join(', ')}.`);
          // Prévenir se PROPOSE (un bandeau, pas une fenêtre) : pendant la construction d'un horaire, on déplace sans prévenir.
          if (peutChangerCours && corps.date >= iso(new Date())) setAPrevenir([courant.id, ...(r.serie?.ids || [])]);
        }
        await chargerAttendu();
        setGlisse(null);
        if (geste.groupe) montrerPlaces(geste.groupe);
      } catch (e) { setGlisse(null); setErreur(e.message); }
    };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
  }

  const enregistrerSel = async modif => {
    try {
      // LE COURS (3.5.832) : changé par la porte des lots, sur cette séance et sa portée ; le reste suit le chemin habituel.
      if (sel._cours && sel._cours !== sel.cours_code) {
        const ids = [sel.id, ...(portee === 'une' || !occur ? [] : occur.items.filter(x => x.id !== sel.id && (portee === 'tous' || x.meme)).map(x => x.id))];
        await appel('/api/horaire/modifier-seances', { method: 'POST', body: JSON.stringify({ annee, ids, changer: { cours_code: sel._cours }, simulation: false }) });
      }
      // LA PORTÉE (3.5.831) : la même modification sur les autres semaines du cours — mêmes heures (bleu plein) ou toutes.
      const autres = portee === 'une' || !occur ? [] : occur.items.filter(x => x.id !== sel.id && (portee === 'tous' || x.meme)).map(x => x.id);
      if (autres.length) {
        const ch = {};
        if ((modif.local_texte || '') !== (sel.local_texte || '') && modif.local_texte) ch.local_texte = modif.local_texte;
        if ('professeur_id' in modif && modif.professeur_id && modif.professeur_id !== sel.professeur_id) ch.professeur_id = modif.professeur_id;
        if (!!modif.annule !== !!sel.annule) { ch.annule = !!modif.annule; if (modif.annule) ch.annule_motif = modif.annule_motif; }
        if (portee === 'meme' && modif.heure_fin && modif.heure_fin !== sel.heure_fin) ch.heure_fin = modif.heure_fin;
        if (Object.keys(ch).length) {
          await appel(`/api/horaire/seance/${sel.id}`, { method: 'PUT', body: JSON.stringify(modif) });
          await appel('/api/horaire/modifier-seances', { method: 'POST', body: JSON.stringify({ annee, ids: autres, changer: ch, simulation: false }) });
          setSel(null); charger(); chargerAutres();
          await informer(`Modifié sur ${autres.length + 1} séance(s) du cours.`);
          return;
        }
      }
      const r = await appel(`/api/horaire/seance/${sel.id}`, { method: 'PUT', body: JSON.stringify(modif) });
      setSel(null); charger();
      if (r?.suivantes) await informer(`Changement fait sur cette séance et sur ${r.suivantes} séance(s) suivante(s) du même cours et du même groupe.`);
    }
    catch (e) { setErreur(e.message); }
  };
  const supprimerSel = async () => {
    try { await appel(`/api/horaire/seance/${sel.id}`, { method: 'DELETE' }); setSel(null); charger(); }
    catch (e) { setErreur(e.message); }
  };

  /* DUPLIQUER EN UN CLIC DROIT (3.5.997, Charles : « on ne sait pas dupliquer facilement un cours ; j'aimerais que cela soit
     possible avec un clic droit »). La copie garde cours, groupe, enseignant et local ; ensuite, on la glisse où l'on veut. */
  const dupliquer = async (s, ou) => {
    setMenuSeance(null);
    const long = hm(s.heure_fin) - hm(s.heure_debut);
    let corps = {};
    if (ou === 'suite') corps = { heure_debut: s.heure_fin, heure_fin: deHm(Math.min(H1 * 60, hm(s.heure_fin) + long)) };
    else if (ou === 'semaine') corps = { date: ajouter(s.date, 7) };
    else if (ou === 'date') {
      const d = await saisir({ message: `Dupliquer ${s.cours_code} — à quelle date ? (jj/mm/aaaa)`, valeur: court(ajouter(s.date, 1)), obligatoire: true });
      if (!d) return;
      const m = String(d).trim().match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
      if (!m) { setErreur('Date non comprise : écrivez-la jj/mm/aaaa.'); return; }
      const an = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : s.date.slice(0, 4);
      corps = { date: `${an}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` };
    }
    try { await appel(`/api/horaire/seance/${s.id}/dupliquer`, { method: 'POST', body: JSON.stringify(corps) }); charger(); }
    catch (e) { setErreur(e.message); }
  };
  const supprimerSeance = async s => {
    setMenuSeance(null);
    if (!(await demander(`Supprimer la séance ${s.cours_code} du ${court(s.date)} à ${lisible(s.heure_debut)} ?`))) return;
    try { await appel(`/api/horaire/seance/${s.id}`, { method: 'DELETE' }); charger(); } catch (e) { setErreur(e.message); }
  };

  const conflits = seances.filter(s => s.conflits?.length);
  const libelleCle = vue === 'classe' ? classes.find(c => c.cle === cle)?.libelle
    : vue === 'professeur' ? ref.profs.find(p => String(p.id) === cle)?.nom : cle;
  /* 3.5.986 — Entrer → Importer, Sortir → Éditions (Charles, 4 décembre 2026). */
  const enRailImp = useImportsEcran(!consultation ? [
    vue === 'classe' && peutImporter && { cle: 'horaire-hyperplanning', titre: 'Horaire d’Hyperplanning', quoi: 'Les séances de la classe affichée, sur la période choisie.', attend: 'CSV exporté d’Hyperplanning', onClick: () => setImporter(true) },
    peutImporter && { cle: 'horaire-locaux', titre: 'Mettre l’horaire à jour depuis Hyperplanning', quoi: 'Séances ajoutées, déplacées, annulées ; locaux posés.', attend: 'Export « liste » d’Hyperplanning avec les salles (Excel ou CSV)', onClick: () => setImportLocaux(true) },
  ] : []);
  const enRailEd = useEditionsEcran([
    cle && { cle: 'horaire-imprimer', label: `L’horaire${libelleCle ? ` — ${libelleCle}` : ''}`, description: 'La semaine type, semaine par semaine ou la liste des séances, sur les semaines allumées', onClick: () => imprimer() },
    !consultation && peutChangerCours && { cle: 'horaire-heures', label: 'Heures données', description: 'Par enseignant et par cours, sur les semaines allumées : prévues, données, annulées et pourquoi', onClick: () => setHeures(true) },
  ]);

  return (
    <div className="space-y-3 text-sm">
      {menuSeance && createPortal(<>
        <div className="fixed inset-0 z-[90]" onClick={() => setMenuSeance(null)} onContextMenu={e => { e.preventDefault(); setMenuSeance(null); }} />
        <div role="menu" className="fixed z-[91] min-w-[15rem] rounded-champ border border-slate-200 bg-white shadow-flottant py-1 text-sm"
          style={{ left: Math.min(menuSeance.x, window.innerWidth - 260), top: Math.min(menuSeance.y, window.innerHeight - 220) }}>
          <div className="px-3 py-1.5 text-mention text-slate-500 truncate">{menuSeance.s.cours_code} · {court(menuSeance.s.date)} · {lisible(menuSeance.s.heure_debut)}</div>
          {[['Ouvrir la séance', () => { setSel(menuSeance.s); setMenuSeance(null); }],
            ['Dupliquer juste après', () => dupliquer(menuSeance.s, 'suite')],
            ['Dupliquer la semaine suivante', () => dupliquer(menuSeance.s, 'semaine')],
            ['Dupliquer à une autre date…', () => dupliquer(menuSeance.s, 'date')],
          ].map(([l, f]) => <button key={l} role="menuitem" type="button" className="block w-full text-left px-3 py-1.5 hover:bg-slate-50" onClick={f}>{l}</button>)}
          <button role="menuitem" type="button" className="block w-full text-left px-3 py-1.5 border-t border-slate-100 text-[color:var(--c-refuse)] hover:bg-slate-50" onClick={() => supprimerSeance(menuSeance.s)}>Supprimer…</button>
        </div></>, document.body)}
      {/* LA BARRE : quelle lecture, laquelle, quelle semaine */}
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        {/* 3.5.991 — LA BARRE DE LA PROPOSITION A (Charles : « j'adorais tes propositions ») : la vue en segments, la cible, puis LA
            SEMAINE en une seule pastille ‹ Semaine n · du – au › ; un clic sur la date ouvre le calendrier. */}
        <div className="segments flex-none">
          {[['classe', 'Classe'], ['professeur', 'Professeur'], ['local', 'Local']].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={vue === k} onClick={() => choisirVue(k)}>{l}</button>))}
        </div>
        <select className="controle min-w-[12rem]" value={cle} onChange={e => { setCle(e.target.value); setSel(null); }} aria-label="Laquelle">
          {vue === 'classe' && classes.map(c => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}
          {vue === 'professeur' && ref.profs.map(p => <option key={p.id} value={String(p.id)}>{p.nom} {p.prenom}</option>)}
          {vue === 'local' && ref.locaux.map(l => <option key={l.nom} value={l.nom}>{l.nom}{l.type ? ` — ${l.type}` : ''}{l.places ? ` (${l.places})` : ''}</option>)}
        </select>
        <div className="pastille-semaine flex-none">
          <button type="button" aria-label="Semaine précédente" onClick={() => allerA(ajouter(lundi, -7))}><IconChevronLeft size={15} /></button>
          <label className="relative cursor-pointer whitespace-nowrap px-1" title="Choisir une date">
            {data?.semaine && data.semaine.type !== 'cours' ? (data.semaine.label || data.semaine.type) : data?.semaine ? `Semaine ${data.semaine.semaine_num}` : 'Semaine'}
            <span className="text-slate-500 font-normal"> · {court(lundi)} – {court(ajouter(lundi, nbJours - 1))}</span>
            {nbAllumees > 1 && <span className="text-slate-500 font-normal"> · +{nbAllumees - 1}</span>}
            <input type="date" className="absolute inset-0 opacity-0 cursor-pointer" value={lundi} onChange={e => e.target.value && allerA(lundiDe(e.target.value))} aria-label="Aller à la semaine du" />
          </label>
          <button type="button" aria-label="Semaine suivante" onClick={() => allerA(ajouter(lundi, 7))}><IconChevronRight size={15} /></button>
        </div>
        {/* 3.5.986 — Une barre, une ligne (Charles, 4 décembre 2026) : « + Séance » est l'action forte ; recopier, relier, modifier
            plusieurs passent dans « Plus » ; les imports vont à « Importer », l'horaire imprimé et les heures données à « Éditions ».
            En consultation, aucun geste d'écriture. */}
        <span className="flex-1" />
        {!consultation && roleEcrit && cle && (
          <button type="button" className="bouton bouton-fort inline-flex items-center gap-1.5"
            title="Ajouter une séance : une attribution, un jour, des heures" onClick={() => setNouvelle({ date: jours.find(j => !j.ferie)?.date || lundi })}>
            <IconPlus size={15} /> Séance
          </button>
        )}
        {!consultation && <MenuPoints libelle="Plus" items={[
          { label: 'Recopier cette semaine…', cache: !(vue === 'classe' && peutEcrire), disabled: !seances.length, onClick: () => setRecopie({ cibles: new Set(), rapport: null, enCours: false }) },
          { label: 'Relier automatiquement aux attributions…', cache: !roleEcrit, onClick: () => setRelier(true) },
          { label: 'Modifier plusieurs séances…', cache: !peutChangerCours, onClick: () => setChangerCours(true) },
          ...(!enRailImp ? [
            { label: 'Importer d’Hyperplanning…', cache: !(vue === 'classe' && peutImporter), onClick: () => setImporter(true) },
            { label: 'Mettre à jour depuis Hyperplanning…', cache: !peutImporter, onClick: () => setImportLocaux(true) }] : []),
          ...(!enRailEd ? [
            { label: 'Imprimer l’horaire…', cache: !cle, onClick: imprimer },
            { label: 'Heures données…', cache: !peutChangerCours, onClick: () => setHeures(true) }] : []),
        ]} />}
        {consultation && !enRailEd && cle && <button type="button" className="bouton" onClick={imprimer}>Imprimer l’horaire…</button>}
      </div>

      {semaines52.length > 0 && <BarreSemaines semaines={semaines52} allumees={allumees} onAllumer={n => { setMulti(null); setSel(null); setDiag(null); setAllumees(n); }}
        marquees={multi?._sem} nomMarquees={multi ? `${multi.cours_code} a lieu` : ''}
        selection={occur?.map || (multi ? new Map([...multi._sem].map(l => [l, 'meme'])) : null)}
        nomSelection={sel ? `${sel.cours_code}${sel.sous_groupe ? ` gr. ${sel.sous_groupe}` : ''}` : multi ? multi.cours_code : ''} />}
      {aPrevenir && <div className="bloc-etat px-3 py-2 flex items-center gap-3" data-etat="disponible">
        <span className="flex-1 min-w-0">{aPrevenir.length} séance(s) déplacée(s). Faut-il prévenir les étudiants et l’enseignant ?</span>
        <button type="button" className="bouton bouton-compact" onClick={() => setAPrevenir(null)}>Non</button>
        <button type="button" className="bouton bouton-fort bouton-compact" onClick={() => { setPrevenir(aPrevenir); setAPrevenir(null); }}>Prévenir…</button>
      </div>}
      {diag && <div className="flex items-center gap-3 text-second flex-wrap">
        <b>Où poser {(data?.bac || []).find(g => g.id === diag.carte)?.code_cours || 'la carte'} :</b>
        <span style={{ color: 'var(--c-reussi)' }}>■ libre sur toutes les semaines allumées</span>
        <span style={{ color: 'var(--c-attente)' }}>■ à éviter (contrainte orange) ou libre en partie</span>
        <span style={{ color: 'var(--c-refuse)' }}>■ impossible</span>
        {diag.raison && <span className="text-slate-500">{diag.raison}</span>}
        <button type="button" className="bouton bouton-compact ml-auto" onClick={() => setDiag(null)}>Masquer</button>
      </div>}
      {nbAllumees > 1 && <div className="text-second text-slate-500 flex items-center gap-2">{nbAllumees} semaines allumées
        <BulleAide titre="Plusieurs semaines allumées">Une tuile = une séance qui revient ; le chiffre dit sur combien de ces semaines. Un clic sur une tuile la modifie sur toutes ses semaines allumées. Pour glisser une séance, n’allumez qu’une semaine.</BulleAide></div>}
      {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2">{erreur}</div>}
      {!classes.length && !erreur && <p className="text-slate-500">Aucune classe : l'horaire se construit sur les groupes des attributions, et aucun groupe n'existe encore cette année.</p>}

      {/* UNE SEULE TUILE (3.5.833, maquette B validée) : la fiche ouverte, l'horaire et elle ne font qu'un cadre, séparés d'un filet marine. */}
      <div className={(sel || multi) ? 'grid grid-cols-[minmax(0,1fr)_24rem] border border-slate-200 rounded-carte overflow-hidden bg-white'
        : `grid gap-3 ${vue === 'classe' && !consultation ? 'grid-cols-[minmax(0,1fr)_15rem]' : 'grid-cols-1'}`}>
        {/* LA GRILLE */}
        <div ref={grille} className={`${(sel || multi) ? '' : 'border border-slate-200 rounded-carte'} overflow-hidden bg-white select-none min-w-0`}>
          <div className="grid" style={{ gridTemplateColumns: `3rem repeat(${nbJours}, minmax(0,1fr))` }}>
            <div className="tab-entete h-9" />
            {jours.map((j, i) => (
              <div key={j.date} role="button" tabIndex={0} title="Voir la journée en détail"
                onClick={() => setJourDetail(j.date)} onKeyDown={e => { if (e.key === 'Enter') setJourDetail(j.date); }}
                className="tab-entete h-9 flex flex-col items-center justify-center border-l border-slate-200 text-xs text-slate-600 cursor-pointer hover:text-iip-blue hover:underline">
                <span>{NOMS_JOURS[i]} {court(j.date)}</span>
                {j.ferie && <span className="text-mention text-slate-400">{j.ferie}</span>}
              </div>
            ))}
            <div className="relative" style={{ height: hauteur }}>
              {[...new Set(jours.flatMap((_, d) => modulesDu(d).flat()))].sort((a, b) => a - b).map(m => (
                <div key={m} className="absolute right-1 text-mention text-slate-400" style={{ top: (m - H0 * 60) / 15 * PX - 6 }}>{etiquette(m)}</div>
              ))}
            </div>
            {jours.map((j, d) => (
              <div key={j.date} data-jour={d} className="relative border-l border-slate-200" style={{ height: hauteur }}>
                {modulesDu(d).map(([a, b]) => (
                  <div key={a} className="absolute left-0 right-0 border-t border-b border-slate-200 bg-slate-50/60"
                    style={{ top: (a - H0 * 60) / 15 * PX, height: (b - a) / 15 * PX }} />
                ))}
                {diag && diag.cases.filter(c => c.jour === d + 1).map(c => {
                  const t = c.etat === 'libre' ? 'reussi' : c.etat === 'eviter' ? 'attente' : 'refuse';
                  return (
                    <div key={`dg${c.debut}`} className="absolute left-[2px] right-[2px] z-[5] pointer-events-none rounded-r-champ px-1.5 py-1 text-mention leading-tight overflow-hidden"
                      style={{ top: (hm(c.debut) - H0 * 60) / 15 * PX, height: (hm(c.fin) - hm(c.debut)) / 15 * PX - 2,
                        background: `color-mix(in srgb, var(--c-${t}) 14%, transparent)`, border: `1.5px dashed var(--c-${t})`, color: `var(--c-${t})` }}
                      title={c.raison || ''}>
                      <b>{c.etat === 'libre' ? 'libre' : c.etat === 'eviter' ? (c.possibles < c.sur ? 'en partie' : 'à éviter') : 'impossible'}</b>
                      {' · '}{c.possibles}/{c.sur}{c.raison && c.etat !== 'libre' ? <div className="truncate">{c.raison}</div> : null}
                    </div>);
                })}
                {j.ferie && (
                  <div className="absolute inset-0 flex items-center justify-center text-slate-300 text-sm pointer-events-none"
                    style={{ background: 'repeating-linear-gradient(45deg, transparent 0 8px, rgba(27,43,75,.05) 8px 16px)' }}>Férié</div>
                )}
                {(() => {
                  /* LES SÉANCES EN PARALLÈLE SE PARTAGENT LA LARGEUR (Charles, 9 octobre
                     2026 : « des blocs de hauteur fixe, quitte à en avoir trois côte à
                     côte » — comme dans la simulation). Les séances qui se chevauchent
                     forment un paquet : trois par ligne au plus, les suivantes dessous,
                     dans la hauteur du paquet. Seule, une séance garde tout son détail ;
                     en paquet, le numéro du cours et la pastille du groupe, le reste au survol. */
                  const duJour = seancesVues.filter(x => x.date === j.date).sort((x, y) => hm(x.heure_debut) - hm(y.heure_debut) || String(x.cours_code).localeCompare(String(y.cours_code)));
                  const place = new Map();
                  for (let i = 0; i < duJour.length;) {
                    let fin = hm(duJour[i].heure_fin), k = i + 1;
                    while (k < duJour.length && hm(duJour[k].heure_debut) < fin) { fin = Math.max(fin, hm(duJour[k].heure_fin)); k++; }
                    /* LA HAUTEUR DIT LA DURÉE (3.5.735, Charles : « c'est des blocs de 3 h ! tu en affiches 2 ») : chaque séance garde
                       ses vraies heures ; celles qui se chevauchent prennent chacune une COLONNE (la première libre), et se partagent la
                       largeur. */
                    const paquet = duJour.slice(i, k);
                    const finsCol = [];
                    const colDe = new Map();
                    for (const x of paquet) {
                      let c = finsCol.findIndex(f => f <= hm(x.heure_debut));
                      if (c < 0) { c = finsCol.length; finsCol.push(0); }
                      finsCol[c] = hm(x.heure_fin); colDe.set(x.id, c);
                    }
                    const cols = finsCol.length;
                    paquet.forEach(x => place.set(x.id, { col: colDe.get(x.id), cols, seul: paquet.length === 1 }));
                    i = k;
                  }
                  return duJour.map(s => {
                  const g = glisse && glisse.id === s.id ? glisse : null;
                  if (g && g.d !== d) return null;
                  const pl = place.get(s.id);
                  const seul = g || pl.seul;
                  const debut = g ? g.debut : hm(s.heure_debut), fin = g ? g.fin : hm(s.heure_fin);
                  const pos = seul ? { top: (debut - H0 * 60) / 15 * PX, height: (fin - debut) / 15 * PX - 2, left: 3, width: 'calc(100% - 6px)' }
                    : { top: (debut - H0 * 60) / 15 * PX, height: (fin - debut) / 15 * PX - 2,
                      left: `calc(${pl.col * 100 / pl.cols}% + 1px)`, width: `calc(${100 / pl.cols}% - 2px)` };
                  const c = s.annule ? '#9AA3B2' : teinte(s.cours_code);
                  const gr = s.sous_groupe || (s.groupe_nom && s.groupe_nom !== 'A' ? s.groupe_nom : null);
                  const pastille = gr && <span className="flex-none inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-pastille bg-white text-mention font-bold text-[color:var(--c-principal,_#1B2B4B)]"
                    style={{ border: `1.5px solid ${c}` }}>{gr}</span>;
                  const act = activiteDe(s);
                  const detail = `${s.cours_code} ${s.cours_nom || s.matiere || ''}${act ? `\n${act}` : ''}\n${s.annule ? 'Annulée' : nomProf(s)}${gr ? ` · groupe ${gr}` : ''}\n${s.local_texte || 'local à préciser'} · ${lisible(deHm(debut))}–${lisible(deHm(fin))}`;
                  return (
                    <div key={s.id} onPointerDown={ev => ev.button === 0 && commencer(ev, { seance: s, decalY: ev.clientY - ev.currentTarget.getBoundingClientRect().top, long: hm(s.heure_fin) - hm(s.heure_debut) })}
                      onContextMenu={ev => { if (!roleEcrit || nbAllumees > 1) return; ev.preventDefault(); setMenuSeance({ x: ev.clientX, y: ev.clientY, s }); }}
                      title={s.conflits?.length ? `${detail}\nConflit : ${s.conflits.map(x => RAISONS[x]).join(', ')}` : detail}
                      className={`absolute overflow-hidden rounded-r-champ px-1.5 py-1 text-xs leading-tight ${peutEcrire ? 'cursor-grab' : 'cursor-pointer'} ${g ? 'opacity-80 z-10' : ''}`}
                      style={{ ...pos,
                        ...(s.annule ? { borderLeft: `4px solid ${c}`, background: 'repeating-linear-gradient(45deg,#F4F5F7 0 6px,#fff 6px 12px)' } : styleTuileCours(s.cours_code)),
                        outline: s.conflits?.length ? '2px solid var(--c-refuse)' : 'none', outlineOffset: -2 }}>
                      {seul ? <>
                        <div className={`font-semibold truncate flex items-center gap-1.5 ${s.annule ? 'line-through text-slate-400' : 'text-[color:var(--c-principal,_#1B2B4B)]'}`}>
                          <span className="truncate">{s.cours_code} {s.cours_nom || s.matiere || ''}</span>{pastille}</div>
                        {s._n && <div><span className="pastille-etat" data-etat={s._n === nbAllumees ? 'disponible' : 'neutre'}>{s._n} / {nbAllumees} semaines</span></div>}
                        {act && <div className="truncate text-slate-500 italic">{act}</div>}
                        {s.examen ? <div className="truncate text-mention font-bold uppercase" style={{ color: 'var(--c-refuse)' }}>Examen · {s.examen === 2 ? '2e' : '1re'} session</div> : null}
                        <div className="truncate text-slate-600">{s.annule ? 'Annulée' : nomProf(s)}</div>
                        <div className="truncate text-slate-500">{s.local_texte || 'local à préciser'} · {lisible(deHm(debut))}–{lisible(deHm(fin))}</div>
                      </> : pl.cols <= 2 ? <div className="flex flex-col justify-center gap-0.5 h-full min-w-0">
                        {/* Deux de front : la place du nom du cours. */}
                        <span className={`flex items-center gap-1.5 min-w-0 ${s.annule ? 'line-through text-slate-400' : 'text-[color:var(--c-principal,_#1B2B4B)]'}`}>
                          <span className="font-bold text-second truncate">{s.cours_code}</span>{pastille}{s._n && <span className="text-mention text-slate-500">{s._n}/{nbAllumees}</span>}</span>
                        <span className="truncate text-slate-600">{act || s.cours_nom || s.matiere || ''}</span></div>
                      : <div className="flex flex-col items-start justify-center gap-0.5 h-full">
                        <span className={`font-bold text-second truncate max-w-full ${s.annule ? 'line-through text-slate-400' : 'text-[color:var(--c-principal,_#1B2B4B)]'}`}>{s.cours_code}</span>{pastille}
                        {act && <span className="text-mention text-slate-500 truncate max-w-full">{act.replace(/\s*\((TP|TH|TD)\)\s*$/i, ' $1').slice(0, 18)}</span>}</div>}
                      {peutEcrire && <div onPointerDown={ev => { ev.stopPropagation(); commencer(ev, { type: 'rallonger', seance: s, d }); }}
                        className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize" />}
                    </div>
                  );
                  });
                })()}
                {glisse?.groupe && glisse.d === d && (
                  <div className="absolute left-[3px] right-[3px] rounded-r-champ px-1.5 py-1 text-xs opacity-80 z-10"
                    style={{ top: (glisse.debut - H0 * 60) / 15 * PX, height: (glisse.fin - glisse.debut) / 15 * PX - 2,
                      ...styleTuileCours(glisse.groupe.code_cours) }}>
                    <b>{glisse.groupe.code_cours}</b> {lisible(deHm(glisse.debut))}–{lisible(deHm(glisse.fin))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {(sel || multi) && <div ref={setVoletEl} className="self-stretch border-l-2 min-w-0" style={{ borderColor: 'var(--c-principal)' }} />}
        {/* LE BAC */}
        {!(sel || multi) && (vue === 'classe' || vue === 'professeur') && !consultation && (
          <div className="border border-slate-200 rounded-carte p-2.5 space-y-2 self-start">
            <div className="flex items-center justify-between gap-2">
              <b className="text-second text-iip-blue">À placer</b>
              {peutEcrire && (data?.bac || []).length > 0 && (
                <button className="bouton" onClick={() => setPlacer({ carte: (data.bac.find(g => g.reste == null || g.reste > 0) || data.bac[0]).id,
                  date: jours.find(j => !j.ferie)?.date || jours[0]?.date, debut: '08:00', fin: '10:00', local: '' })}>
                  <IconPlus size={14} /> Placer</button>
              )}
              {/* CHEZ NOUS, UN BLOC FAIT 120 MINUTES (Charles, 9 octobre 2026). Une
                  séance plus longue se rallonge sur la grille, par quart d'heure. */}
              <span className="text-xs text-slate-500">blocs de 2 h</span>
            </div>
            <p className="text-xs text-slate-500">{vue === 'professeur'
              ? 'Ses attributions de l’année : glissez une carte sur la grille pour poser le cours à son nom, avec la lettre du groupe.'
              : 'Glissez une carte sur la grille. Le reste se calcule sur les heures attribuées au groupe.'}</p>
            <div className="space-y-1.5 max-h-[60vh] overflow-auto pr-0.5">
              {(data?.bac || []).map(g => {
                const fini = g.reste != null && g.reste <= 0;
                return (
                  <div key={g.id} onPointerDown={ev => !fini && commencer(ev, { groupe: g, decalY: 0, long: duree })}
                    className={`rounded-r-champ px-2 py-1 text-xs ${fini ? 'opacity-50' : peutEcrire ? 'cursor-grab' : ''}`}
                    style={styleTuileCours(g.code_cours, { fond: 12 })}>
                    <div className="flex items-start gap-1">
                      <div className="font-semibold text-[color:var(--c-principal,_#1B2B4B)] truncate flex-1 min-w-0">{g.code_cours} {g.cours_nom}{g.activite ? ` · ${g.activite}` : ''}{g.nom !== 'A' || g.attribution_id ? ` · gr. ${g.nom}` : ''}</div>
                      <button type="button" className="flex-none text-mention underline text-slate-600" title="Montrer sur la grille où cette carte peut aller"
                        onPointerDown={ev => ev.stopPropagation()} onClick={() => montrerPlaces(diag?.carte === g.id ? null : g)}>{diag?.carte === g.id ? 'masquer' : 'où ?'}</button>
                    </div>
                    <div className="text-slate-500 truncate">{[g.prof_nom, g.prof_prenom].filter(Boolean).join(' ') || 'professeur à attribuer'}</div>
                    <div className="text-slate-500 tabular-nums">
                      {g.reste == null ? <>{g.heures_posees} h posées</> : <>{g.heures_posees} h posées sur {g.heures_attribuees} · <b className={fini ? 'text-[color:var(--c-reussi,_#3E7D5E)]' : 'text-[color:var(--c-principal,_#1B2B4B)]'}>{fini ? 'complet' : `reste ${g.reste} h`}</b></>}
                      {g.prevu_semaine != null && <span> · prévu cette semaine {g.prevu_semaine} h, posé {g.pose_semaine} h</span>}
                    </div>
                    {peutEcrire && !fini && (
                      <button className="mt-1 text-xs font-semibold text-iip-blue underline" onPointerDown={ev => ev.stopPropagation()}
                        onClick={() => setPlacer({ carte: g.id, date: jours.find(j => !j.ferie)?.date || jours[0]?.date, debut: '08:00', fin: '10:00', local: '' })}>
                        Placer…</button>
                    )}
                  </div>
                );
              })}
              {data && !(data.bac || []).length && <p className="text-slate-400 text-second">{vue === 'professeur' ? 'Aucune attribution cette année.' : 'Aucun groupe pour cette classe.'}</p>}
            </div>
          </div>
        )}
      </div>

      {conflits.length > 0 && (
        <div data-etat="corriger" className="bloc-etat px-3 py-2 text-second">
          <b>{conflits.length} séance(s) en conflit cette semaine</b> (cerclées de brique) :{' '}
          {conflits.slice(0, 6).map(s => `${s.cours_code} le ${court(s.date)} à ${lisible(s.heure_debut)} — ${s.conflits.map(x => RAISONS[x]).join(', ')}`).join(' · ')}
        </div>
      )}
      {!peutEcrire && !consultation && <p className="text-xs text-slate-400">Lecture seule : l'horaire se compose par la coordination, le secrétariat et la direction.</p>}

      {/* PLACER SANS GLISSER (3.5.718, Charles : « un bouton Placer, qui renvoie les heures encore à placer des attributions du prof ») */}
      {placer && (() => {
        const carte = (data?.bac || []).find(g => g.id === placer.carte);
        const ok = carte && placer.date && hm(placer.fin) > hm(placer.debut);
        const poser = async () => {
          try {
            await appel('/api/horaire/seance', { method: 'POST', body: JSON.stringify({ date: placer.date, heure_debut: placer.debut,
              heure_fin: placer.fin, local_texte: placer.local,
              ...(carte.attribution_id ? { attribution_id: carte.attribution_id } : { groupe_id: carte.id }) }) });
            setPlacer(null); charger();
          } catch (e) { setErreur(e.message); setPlacer(null); }
        };
        const heures = [];
        for (let m = 7 * 60; m <= 22 * 60; m += 15) heures.push(deHm(m));
        return (
          <Fenetre titre="Placer un cours" large="petite" onFermer={() => setPlacer(null)}
            pied={<><span className="flex-1" /><button className="bouton" onClick={() => setPlacer(null)}>Annuler</button>
              <button className="bouton bouton-fort" disabled={!ok} onClick={poser}>Placer</button></>}>
            <div className="space-y-3 text-sm">
              <label className="block">
                <span className="text-xs text-slate-500">{vue === 'professeur' ? 'Ses attributions' : 'Groupe'} — heures encore à placer</span>
                <select className="controle w-full" value={placer.carte} onChange={e => setPlacer({ ...placer, carte: e.target.value })}>
                  {(data?.bac || []).map(g => (
                    <option key={g.id} value={g.id}>
                      {g.code_cours} {g.cours_nom || ''}{g.activite ? ` · ${g.activite}` : ''} · gr. {g.nom} — {g.reste == null ? `${g.heures_posees} h posées` : g.reste <= 0 ? 'complet' : `reste ${g.reste} h sur ${g.heures_attribuees}`}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="block col-span-3 sm:col-span-1">
                  <span className="text-xs text-slate-500">Jour</span>
                  <select className="controle w-full" value={placer.date} onChange={e => setPlacer({ ...placer, date: e.target.value })}>
                    {jours.map((j, i) => <option key={j.date} value={j.date} disabled={!!j.ferie}>{NOMS_JOURS[i]} {court(j.date)}{j.ferie ? ' (férié)' : ''}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-slate-500">De</span>
                  <select className="controle w-full" value={placer.debut} onChange={e => {
                    const d = e.target.value; setPlacer({ ...placer, debut: d, fin: deHm(Math.min(22 * 60, hm(d) + (hm(placer.fin) - hm(placer.debut) || MODULE))) });
                  }}>{heures.slice(0, -1).map(h => <option key={h} value={h}>{lisible(h)}</option>)}</select>
                </label>
                <label className="block">
                  <span className="text-xs text-slate-500">À</span>
                  <select className="controle w-full" value={placer.fin} onChange={e => setPlacer({ ...placer, fin: e.target.value })}>
                    {heures.filter(h => hm(h) > hm(placer.debut)).map(h => <option key={h} value={h}>{lisible(h)}</option>)}
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="text-xs text-slate-500">Local</span>
                <input className="controle w-full" list="locaux-horaire-placer" value={placer.local}
                  onChange={e => setPlacer({ ...placer, local: e.target.value })} placeholder="P2 523, Nile, Distanciel asynchrone…" />
                <datalist id="locaux-horaire-placer">{ref.locaux.map(l => <option key={l.nom} value={l.nom} />)}<option value="Distanciel asynchrone" /></datalist>
              </label>
              <p className="text-xs text-slate-500">Pour les semaines suivantes : « Recopier la semaine », depuis la vue classe. Un cours qui n’est pas dans la liste n’est pas attribué à ce professeur : il s’ajoute d’abord dans Attributions.</p>
            </div>
          </Fenetre>
        );
      })()}


      {/* LA JOURNÉE EN DÉTAIL (3.5.725, Charles : « si je clique sur le jour, j'aimerais avoir le détail pour avoir une bonne vue »).
          Les séances du jour de la vue ouverte, dans l'ordre des heures ; une ligne ouvre la séance. */}
      {jourDetail && (() => {
        const i = jours.findIndex(j => j.date === jourDetail);
        const l = (data?.seances || []).filter(x => x.date === jourDetail);
        const ferie = jours[i]?.ferie;
        return (
          <JourneeHoraire titre={`${NOMS_JOURS[i] ? NOMS_JOURS[i][0].toUpperCase() + NOMS_JOURS[i].slice(1) : ''} ${court(jourDetail)}`}
            sous={`${libelleCle || ''}${ferie ? ` · ${ferie}` : ''}`} seances={l} roleEcrit={roleEcrit} vue={vue}
            onFermer={() => setJourDetail(null)} onOuvrir={x => setSel(x)} onRelierTout={roleEcrit ? () => setRelier(true) : null}
            onAjouter={roleEcrit && cle ? () => setNouvelle({ date: jourDetail }) : null}
            onAligner={async (x, a) => {
              try { await appel(`/api/horaire/seance/${x.id}`, { method: 'PUT', body: JSON.stringify({ attribution_id: a.id, ...(a.professeur_id ? { professeur_id: a.professeur_id } : {}) }) }); charger(); }
              catch (e) { setErreur(e.message); await informer(e.message); }
            }} />
        );
      })()}

      {/* LA BULLE D'UNE SÉANCE */}
      {sel && (
        <Volet cible={voletEl} titre={`${sel.cours_code} ${sel.cours_nom || ''}`} onFermer={() => setSel(null)}
          sous={`${NOMS_JOURS[(new Date(sel.date + 'T12:00:00Z').getUTCDay() + 6) % 7]} ${court(sel.date)} · ${lisible(sel.heure_debut)}–${lisible(sel.heure_fin)} · ${nomProf(sel) || 'professeur à attribuer'}`}
          pied={roleEcrit ? <>
            <button className="bouton bouton-detruire" onClick={supprimerSel}><IconTrash size={14} /> Supprimer</button>
            <span className="flex-1" />
            <button className="bouton" onClick={() => setSel(null)}>Fermer</button>
            <button className="bouton bouton-fort" onClick={() => enregistrerSel({ local_texte: sel._local ?? sel.local_texte,
              ...(sel._prof !== undefined ? { professeur_id: sel._prof || null } : {}),
              ...(sel._attr !== undefined ? { attribution_id: sel._attr || 0 } : {}),
              ...(sel._groupe !== undefined ? { sous_groupe: sel._groupe } : {}),
              ...(sel._prof !== undefined || sel._attr !== undefined || sel._groupe !== undefined ? { suivantes: !!sel._suivantes } : {}),
              ...(sel._date && sel._date !== sel.date ? { date: sel._date } : {}),
              ...(sel._debut && sel._debut !== sel.heure_debut ? { heure_debut: sel._debut } : {}),
              heure_fin: deHm(hm(sel._debut || sel.heure_debut) + (sel._duree ?? (hm(sel.heure_fin) - hm(sel.heure_debut)))),
              ...(sel._examen !== undefined ? { examen: sel._examen } : {}),
              annule: sel._annule ?? !!sel.annule, ...((sel._annule ?? !!sel.annule) ? { annule_motif: sel._motif ?? sel.annule_motif ?? '' } : {}),
              commentaire: sel._commentaire ?? sel.commentaire })}>Enregistrer</button>
          </> : null}>
          <div className="space-y-3 text-sm">
            {occur && occur.items.length > 1 && (
              <div className="space-y-1">
                <div className="text-second text-slate-500">S’applique à · {occur.items.length} séances dans l’année, {occur.items.filter(x => x.meme).length} aux mêmes jour et heures</div>
                <div className="flex gap-1 rounded-champ p-[3px]" style={{ background: 'rgb(var(--gris-100, 241 243 246))' }}>
                  {[['une', 'Cette séance'], ['meme', `Mêmes heures · ${occur.items.filter(x => x.meme).length}`], ['tous', `Toutes · ${occur.items.length}`]].map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setPortee(k)}
                      className={`flex-1 rounded-[6px] px-2 py-1.5 text-second ${portee === k ? 'bg-white font-semibold shadow-sm text-[color:var(--c-principal,_#1B2B4B)]' : 'text-slate-600'}`}>{l}</button>))}
                </div>
                {portee !== 'une' && <div className="text-mention text-slate-500">Valent pour toutes : le cours, le local, l’enseignant, l’annulation{portee === 'meme' ? ', la durée' : ''}. Le reste ne touche que cette séance.</div>}
              </div>)}
            {/* LE COURS D'UNE SÉANCE (3.5.832, Charles : « je ne sais pas changer le nom du cours ; 66.4 doit être psychologie générale ») :
                on choisit le bon cours ; il vaut pour cette séance, ou pour toutes celles de la portée choisie. */}
            {roleEcrit && <label className="block"><span className="text-second text-slate-500">Cours</span>
              <select className="controle w-full" value={sel._cours ?? sel.cours_code ?? ''} onChange={e => setSel({ ...sel, _cours: e.target.value })}>
                {!(coursListe || []).some(c => c.cours_code === sel.cours_code) && <option value={sel.cours_code || ''}>{sel.cours_code} {sel.cours_nom || ''}</option>}
                {[...(coursListe || [])].sort((a, b) => (String(b.cours_code).split('.')[0] === String(sel.cours_code).split('.')[0]) - (String(a.cours_code).split('.')[0] === String(sel.cours_code).split('.')[0]))
                  .map(c => <option key={c.cours_code} value={c.cours_code}>{c.cours_code} {c.cours_nom || ''}{c.section ? ` · ${c.section}` : ''}</option>)}
              </select>
              {sel._cours && sel._cours !== sel.cours_code && <span className="text-mention" style={{ color: 'var(--c-attente)' }}>
                {sel.cours_code} → {sel._cours} sur {portee === 'une' || !occur ? 1 : occur.items.filter(x => portee === 'tous' || x.meme).length} séance(s) à l’enregistrement.</span>}
            </label>}
            <label className="block">
              <span className="text-xs text-slate-500">Local</span>
              <input className="controle w-full" list="locaux-horaire" disabled={!roleEcrit}
                value={sel._local ?? sel.local_texte ?? ''} onChange={e => setSel({ ...sel, _local: e.target.value })}
                placeholder="P2 523, Nile, Distanciel asynchrone…" />
              <datalist id="locaux-horaire">{ref.locaux.map(l => <option key={l.nom} value={l.nom} />)}<option value="Distanciel asynchrone" /></datalist>
            </label>
            {/* LE LIEN RÉEL À L'ATTRIBUTION (3.5.727) : les heures et le CEP se calculent sur lui. */}
            {(() => {
              const at = (sel.attributions || []).find(a => a.id === Number(sel._attr ?? sel.attribution_id));
              return (
                <div className="bloc-etat px-3 py-2 space-y-1.5" data-etat={at ? 'neutre' : 'surveiller'}>
                  <div className="text-second">{sel.sous_groupe ? <>Groupe <b>{sel.sous_groupe}</b> · </> : null}
                    {at ? <>reliée à l’attribution <b>{at.code || 'tous'}</b> · {at.prof}{at.activite ? ` · ${at.activite}` : ''}</>
                      : <b>pas reliée à une attribution</b>}{!at && sel.prof_attribution?.length ? <> — selon les attributions : {sel.prof_attribution.map(p => p.nom).join(', ')}</> : null}</div>
                  {/* ⇄ ALIGNER SUR UNE ATTRIBUTION (3.5.729, Charles : « un bouton double flèche pour faire coller attributions et
                      horaires ») : les attributions du groupe de la séance ; un clic relie la séance ET prend leur professeur. */}
                  {roleEcrit && (() => {
                    const gn = x => String(x || '').replace(/\s/g, '').toUpperCase().replace(/^\d+(?=[A-Z])/, '');
                    const g = gn(sel._groupe ?? sel.sous_groupe);
                    const duGroupe = (sel.attributions || []).filter(a => (g ? gn(a.code) === g : String(a.code || '').toUpperCase() === 'TS'));
                    if (!duGroupe.length) return null;
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {duGroupe.map(a => {
                          const choisi = Number(sel._attr ?? sel.attribution_id) === a.id && Number(sel._prof ?? sel.professeur_id) === Number(a.professeur_id || 0);
                          return (
                            <button key={a.id} type="button" disabled={choisi}
                              className={`bouton !h-8 text-second inline-flex items-center gap-1.5 ${choisi ? 'opacity-60' : ''}`}
                              title="Relier la séance à cette attribution et prendre son professeur"
                              onClick={() => setSel({ ...sel, _attr: a.id, ...(a.professeur_id ? { _prof: a.professeur_id } : {}) })}>
                              <IconArrowsLeftRight size={15} /> {a.prof}{a.activite ? ` · ${a.activite}` : ''}{choisi ? ' ✓' : ''}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                  {roleEcrit && !(sel._attr ?? sel.attribution_id) && (
                    <button type="button" className="text-second underline text-slate-600" onClick={() => { setSel(null); setRelier(true); }}>
                      Relier toutes les séances d’un coup…</button>
                  )}
                  {roleEcrit && (sel.attributions || []).length > 0 && (
                    <select className="controle w-full" value={String(sel._attr ?? sel.attribution_id ?? '')}
                      onChange={e => setSel({ ...sel, _attr: Number(e.target.value) || 0 })}>
                      <option value="">— pas reliée —</option>
                      {sel.attributions.map(a => <option key={a.id} value={String(a.id)}>Groupe {a.code || 'tous'} · {a.prof}{a.activite ? ` · ${a.activite}` : ''}{a.periodes != null ? ` · ${a.periodes} p.` : ''}</option>)}
                    </select>
                  )}
                </div>
              );
            })()}
            {/* LE GROUPE (3.5.750, Charles : « changer le Ts en groupe ») : toute la classe, ou un groupe des attributions du cours.
                Changer le groupe recalcule le lien à l'attribution. */}
            <label className="block">
              <span className="text-xs text-slate-500">Groupe</span>
              {(() => {
                const net = x => (String(x || '').trim().toUpperCase() === 'TS' ? '' : String(x || '').trim());
                const codes = [...new Set((sel.attributions || []).map(a => net(a.code)).filter(Boolean))]
                  .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
                const v = sel._groupe ?? net(sel.sous_groupe);
                if (v && !codes.includes(v)) codes.unshift(v);
                return (
                  <select className="controle w-full" disabled={!roleEcrit} value={v}
                    onChange={e => setSel({ ...sel, _groupe: e.target.value, _attr: undefined })}>
                    <option value="">Toute la classe (Ts)</option>
                    {codes.map(c => <option key={c} value={c}>Groupe {c}</option>)}
                  </select>
                );
              })()}
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Professeur</span>
              <select className="controle w-full" disabled={!roleEcrit} value={String(sel._prof ?? sel.professeur_id ?? '')}
                onChange={e => setSel({ ...sel, _prof: Number(e.target.value) || 0 })}>
                <option value="">— professeur à attribuer —</option>
                {ref.profs.map(p => <option key={p.id} value={String(p.id)}>{p.nom} {p.prenom}</option>)}
              </select>
            </label>
            {((sel._groupe !== undefined && sel._groupe !== (String(sel.sous_groupe || '').trim().toUpperCase() === 'TS' ? '' : String(sel.sous_groupe || '').trim()))
              || (sel._prof !== undefined && Number(sel._prof || 0) !== Number(sel.professeur_id || 0))
              || (sel._attr !== undefined && Number(sel._attr || 0) !== Number(sel.attribution_id || 0))) && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!sel._suivantes} onChange={e => setSel({ ...sel, _suivantes: e.target.checked })} />
                Aussi les séances suivantes de ce cours{sel.sous_groupe ? ` (groupe ${sel.sous_groupe})` : ''} au nom de {nomProf(sel) || 'personne'} (groupe, professeur et attribution)
              </label>
            )}
            {/* LA DATE ET L'HEURE SE CHANGENT ICI (3.5.997, Charles : « pouvoir changer la date ») — glisser la séance sur un autre
                jour de la semaine fait de même. */}
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="text-xs text-slate-500">Date</span>
                <input type="date" className="controle w-full" disabled={!roleEcrit} value={sel._date ?? sel.date}
                  onChange={e => e.target.value && setSel({ ...sel, _date: e.target.value })} /></label>
              <label className="block"><span className="text-xs text-slate-500">Début</span>
                <input type="time" step="900" className="controle w-full" disabled={!roleEcrit} value={deHm(hm(sel._debut ?? sel.heure_debut))}
                  onChange={e => e.target.value && setSel({ ...sel, _debut: e.target.value })} /></label>
            </div>
            <label className="block">
              <span className="text-xs text-slate-500">Durée</span>
              <select className="controle w-full" disabled={!roleEcrit}
                value={sel._duree ?? (hm(sel.heure_fin) - hm(sel.heure_debut))} onChange={e => setSel({ ...sel, _duree: Number(e.target.value) })}>
                {[...new Set([MODULE, 2 * MODULE, 3 * MODULE, hm(sel.heure_fin) - hm(sel.heure_debut)])].sort((a, b) => a - b)
                  .map(m => <option key={m} value={m}>{Math.floor(m / 60)} h{m % 60 ? String(m % 60).padStart(2, '0') : ''}{m % MODULE ? ' (hors module)' : ` — ${m / MODULE} module${m > MODULE ? 's' : ''}`}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!roleEcrit} checked={sel._annule ?? !!sel.annule} onChange={e => setSel({ ...sel, _annule: e.target.checked })} />
              Séance annulée <span className="text-slate-400 text-xs">— elle reste visible, barrée, et ne compte plus dans les heures posées</span>
            </label>
            {(sel._annule ?? !!sel.annule) && (
              <label className="block"><span className="text-second text-slate-500">Motif de l’annulation (obligatoire)</span>
                <select className="controle w-full" disabled={!roleEcrit} value={sel._motif ?? sel.annule_motif ?? ''} onChange={e => setSel({ ...sel, _motif: e.target.value })}>
                  <option value="">— choisir —</option>
                  {Object.entries(MOTIFS_ANNULATION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select></label>)}
            {roleEcrit && !String(sel.id).startsWith('m:') && (
              <button type="button" className="bouton bouton-compact" onClick={() => { setPrevenir([sel.id]); }}>
                Prévenir de cette séance…{sel.prevenus_le ? ` (déjà le ${court(String(sel.prevenus_le).slice(0, 10))})` : ''}</button>)}
            {/* L'EXAMEN (3.5.778, idée 67 de Marie Lambert) : la séance porte l'examen du cours ; sa date, son heure et son local vont
                au calendrier des sessions, et suivent la séance quand elle bouge. */}
            {sel.cours_code && (
              <label className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-500">Examen</span>
                <select className="controle" disabled={!roleEcrit} value={String(sel._examen ?? sel.examen ?? '')}
                  onChange={e => setSel({ ...sel, _examen: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Non — séance de cours</option>
                  <option value="1">Examen de 1re session</option>
                  <option value="2">Examen de 2e session</option>
                </select>
                <span className="text-slate-400 text-xs">— la date, l’heure et le local vont au calendrier des sessions, et suivent la séance</span>
              </label>)}
            <label className="block">
              <span className="text-xs text-slate-500">Remarque</span>
              <input className="controle w-full" disabled={!roleEcrit} value={sel._commentaire ?? sel.commentaire ?? ''}
                onChange={e => setSel({ ...sel, _commentaire: e.target.value })} placeholder="Grand auditoire svp, sous-groupe…" />
            </label>
            {sel.conflits?.length > 0 && <div data-etat="corriger" className="bloc-etat px-2.5 py-1.5 text-second">Conflit : {sel.conflits.map(x => RAISONS[x]).join(', ')}.</div>}
            <p className="text-xs text-slate-400">
              {sel.source === 'import' && !sel.modifie_lucie ? 'Séance reprise d’un import.' : ''}
              {sel.cree_par ? ` Posée par ${sel.cree_par}.` : ''}{sel.modifie_par ? ` Modifiée par ${sel.modifie_par}.` : ''}
            </p>
          </div>
        </Volet>
      )}

      {nouvelle && <NouvelleSeance annee={annee} vue={vue} cle={cle} date={nouvelle.date} locaux={ref.locaux}
        onFermer={() => setNouvelle(null)} onFini={() => { setNouvelle(null); charger(); }} />}

      {relier && <RelierAttributions annee={annee} section={vue === 'classe' && cle ? String(cle).split('|')[0] : null} onFermer={() => setRelier(false)} onFini={() => { setRelier(false); charger(); }} />}

      {importer && <ImportHyper annee={annee} cle={cle} libelle={libelleCle} classes={classes} vueClasse={vue === 'classe'}
        onFermer={() => setImporter(false)} onFini={() => { setImporter(false); charger(); }} />}

      {changerCours && <ChangerCoursSeances annee={annee} onFermer={() => setChangerCours(false)}
        onFini={() => { setChangerCours(false); charger(); }} />}

      {/* LA RECOPIE */}
      {prevenir && <PrevenirSeances annee={annee} ids={prevenir} onFermer={() => { setPrevenir(null); charger(); }} />}
      {heures && <HeuresDonnees annee={annee} du={[...allumees].sort()[0]} au={ajouter([...allumees].sort().slice(-1)[0], 6)}
        professeur={vue === 'professeur' ? cle : ''} section={vue === 'classe' ? sectionVue : ''} onFermer={() => setHeures(false)} />}
      {importLocaux && <ImportLocaux annee={annee} onFermer={() => setImportLocaux(false)} onFini={() => { setImportLocaux(false); charger(); chargerAutres(); }} />}
      {multi && <SeancesSurSemaines cible={voletEl} lecture={!peutChangerCours} annee={annee} t={multi} nb={nbAllumees} profs={ref.profs} locaux={ref.locaux}
        onFermer={() => setMulti(null)} onFini={ids => { setMulti(null); charger(); chargerAutres(); if (ids?.length) setPrevenir(ids); }} />}
      {recopie && <Recopie annee={annee} cle={cle} lundi={lundi} libelle={libelleCle} etat={recopie} setEtat={setRecopie}
        onFini={() => { setRecopie(null); charger(); }} />}
    </div>
  );
}

function Recopie({ annee, cle, lundi, libelle, etat, setEtat, onFini }) {
  const [semaines, setSemaines] = useState([]);
  useEffect(() => { appel(`/api/horaire/semaines?annee=${annee}`).then(setSemaines).catch(() => {}); }, [annee]);
  const futures = useMemo(() => semaines.filter(s => s.date_debut > lundi), [semaines, lundi]);
  const bascule = d => setEtat(e => { const c = new Set(e.cibles); c.has(d) ? c.delete(d) : c.add(d); return { ...e, cibles: c, rapport: null }; });
  const toutesCours = () => setEtat(e => ({ ...e, cibles: new Set(futures.filter(s => s.type === 'cours').map(s => s.date_debut)), rapport: null }));
  const lancer = async simulation => {
    setEtat(e => ({ ...e, enCours: true, erreur: null }));
    try {
      const j = await appel('/api/horaire/recopier', { method: 'POST',
        body: JSON.stringify({ annee, cle, lundi, cibles: [...etat.cibles], simulation }) });
      if (!simulation) { onFini(); return; }
      setEtat(e => ({ ...e, rapport: j, enCours: false }));
    } catch (err) { setEtat(e => ({ ...e, enCours: false, erreur: err.message })); }
  };
  return (
    <Fenetre titre="Recopier la semaine" large="moyenne" onFermer={() => setEtat(null)}
      sous={`${libelle || ''} · semaine du ${court(lundi)} — ses séances sont recopiées, jour pour jour, sur les semaines cochées`}
      pied={<>
        <span className="flex-1 min-w-0 text-second text-slate-500">
          {etat.rapport ? `${etat.rapport.total} séance(s) seront créées.` : 'Vérifiez d’abord : rien n’est écrit avant de confirmer.'}
        </span>
        <button className="bouton" onClick={() => setEtat(null)}>Annuler</button>
        {!etat.rapport
          ? <button className="bouton bouton-fort" disabled={!etat.cibles.size || etat.enCours} onClick={() => lancer(true)}>Vérifier</button>
          : <button className="bouton bouton-fort" disabled={!etat.rapport.total || etat.enCours} onClick={() => lancer(false)}>Recopier {etat.rapport.total} séance(s)</button>}
      </>}>
      <div className="space-y-2 text-sm">
        <button type="button" className="bouton bouton-compact" onClick={toutesCours}>Cocher toutes les semaines de cours suivantes</button>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-1">
          {futures.map(s => {
            const r0 = etat.rapport?.rapport?.find(x => x.lundi === s.date_debut);
            return (
              <label key={s.id} className={`flex items-start gap-1.5 px-2 py-1 rounded-champ border ${s.type === 'cours' ? 'border-slate-200' : 'border-dashed border-slate-300 text-slate-400'}`}>
                <input type="checkbox" checked={etat.cibles.has(s.date_debut)} onChange={() => bascule(s.date_debut)} />
                <span className="text-second">S{s.semaine_num} · {court(s.date_debut)}{s.type !== 'cours' ? ` · ${s.label || s.type}` : ''}
                  {r0 && <span className="block text-xs text-slate-500">{r0.creees} créée(s){r0.ignorees ? `, ${r0.ignorees} non posée(s) : ${r0.raison}` : ''}</span>}
                </span>
              </label>
            );
          })}
        </div>
        {etat.erreur && <div data-etat="corriger" className="bloc-etat px-2.5 py-1.5">{etat.erreur}</div>}
      </div>
    </Fenetre>
  );
}

/* L'IMPORT DE L'EXPORT « LISTE » D'HYPERPLANNING (29 septembre 2026). Le
   fichier CSV du service informatique ; la simulation dit ce qui entrera, ce
   qui est écarté, ce qui ne se rattache à aucun cours ni à aucun professeur —
   rien n'est écrit avant de confirmer. */
function ImportHyper({ annee, cle, libelle, classes = [], vueClasse = true, onFermer, onFini }) {
  const [fichier, setFichier] = useState(null);
  const [rapport, setRapport] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  /* TOUT LE FICHIER PAR DÉFAUT (5 octobre 2026 : « tu ne parviens pas à tout
     importer ») : l'export de l'Institut porte toutes les classes, et chacune
     va dans la sienne. « Cette classe seulement » reste pour l'export d'une
     classe. */
  const [tout, setTout] = useState(true);
  const [choix, setChoix] = useState({});      // classe du fichier → « section|bloc » ('' = ne pas importer)
  const envoyer = async (simulation, corr = choix) => {
    setEnCours(true); setErreur(null);
    try {
      const f = new FormData();
      f.append('fichier', fichier); f.append('annee', annee); f.append('simulation', String(simulation));
      f.append('cle', tout ? '*' : cle);
      if (tout) f.append('correspondances', JSON.stringify(corr));
      const h = { ...authHeaders() }; delete h['Content-Type'];     // le navigateur écrit la frontière du multipart
      const r = await fetch('/api/horaire/import-csv', { method: 'POST', headers: h, body: f });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      if (simulation) setRapport(j); else onFini();
    } catch (e) { setErreur(e.message); } finally { setEnCours(false); }
  };
  const changerClasse = (source, v) => {
    const corr = { ...Object.fromEntries((rapport?.classes || []).map(x => [x.classe_source, x.cle || ''])), ...choix, [source]: v };
    setChoix(corr); envoyer(true, corr);
  };
  const R = rapport;
  const date = d => d?.split('-').reverse().join('/');
  const options = cleCourante => {
    const l = [...classes];
    if (cleCourante && !l.some(c => c.cle === cleCourante)) l.push({ cle: cleCourante, libelle: cleCourante.replace('|', ' ') });
    return l;
  };
  return (
    <Fenetre titre="Importer un horaire d'Hyperplanning" large={tout ? 'grande' : 'moyenne'} onFermer={onFermer}
      sous={tout ? 'Tout le fichier — chaque classe dans la sienne ; rien n’est écrit avant de confirmer'
        : `Dans la classe ${libelle || ''} — l'export « liste » en CSV ; rien n'est écrit avant de confirmer`}
      pied={<>
        <span className="flex-1 min-w-0 text-second text-slate-500">
          {R ? `${R.seances} séance(s) à importer${R.tout ? ` dans ${R.classes.filter(x => !x.ecartee).length} classe(s)` : (R.remplacees ? `, ${R.remplacees} séance(s) d'un import précédent remplacée(s)` : '')}.` : 'Choisissez le fichier, puis vérifiez.'}
        </span>
        <button className="bouton" onClick={onFermer}>Annuler</button>
        {!R ? <button className="bouton bouton-fort" disabled={!fichier || enCours || (!tout && !(vueClasse && cle))} onClick={() => envoyer(true)}>{enCours ? '…' : 'Vérifier'}</button>
          : <button className="bouton bouton-fort" disabled={!R.seances || enCours} onClick={() => envoyer(false)}>{enCours ? '…' : `Importer ${R.seances} séance(s)`}</button>}
      </>}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <input type="file" accept=".csv,text/csv" onChange={e => { setFichier(e.target.files?.[0] || null); setRapport(null); setChoix({}); }} />
          <span className="segments">
            <button type="button" className={`px-3 py-1 text-second ${tout ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}
              onClick={() => { setTout(true); setRapport(null); }}>Tout le fichier</button>
            <button type="button" className={`px-3 py-1 text-second ${!tout ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}
              disabled={!vueClasse} title={vueClasse ? '' : 'Choisissez d’abord une classe dans la vue « classe »'}
              onClick={() => { setTout(false); setRapport(null); }}>Cette classe seulement{libelle && vueClasse ? ` (${libelle})` : ''}</button>
          </span>
        </div>
        {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2">{erreur}</div>}
        {R && R.tout && (
          <div className="space-y-2">
            <div data-etat="neutre" className="bloc-etat px-3 py-2">
              <b>{R.seances}</b> séance(s), soit {R.heures} h, lues dans {R.lignes} ligne(s) ; semaine 1 au {date(R.semaine_1)}.
              Une séance commune à plusieurs classes entre dans l'horaire de chacune.
            </div>
            <div className="border border-slate-200 rounded-carte overflow-hidden">
              <table className="w-full text-second">
                <thead><tr className="tab-entete text-left text-mention uppercase tracking-[.08em] text-slate-500">
                  <th className="px-3 py-1.5">Classe du fichier</th><th className="px-3 py-1.5">Classe de Lucie</th>
                  <th className="px-3 py-1.5 text-right">Séances</th><th className="px-3 py-1.5">Période</th><th className="px-3 py-1.5">À regarder</th></tr></thead>
                <tbody>
                  {R.classes.map(x => (
                    <tr key={x.classe_source} className="border-t border-slate-100 align-top">
                      <td className="px-3 py-1.5 font-semibold">{x.classe_source}</td>
                      <td className="px-3 py-1.5">
                        <select className="controle text-second" value={x.cle || ''} disabled={enCours}
                          onChange={e => changerClasse(x.classe_source, e.target.value)}>
                          <option value="">— ne pas importer —</option>
                          {options(x.cle).map(c => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}
                        </select>
                        {x.ecartee && <div className="text-xs text-[color:var(--c-refuse)] mt-0.5">{x.ecartee}</div>}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{x.ecartee ? '—' : x.seances}</td>
                      <td className="px-3 py-1.5 text-slate-500">{x.du ? `${date(x.du)} → ${date(x.au)}` : ''}</td>
                      <td className="px-3 py-1.5 text-second text-slate-600">
                        {!x.ecartee && [
                          x.remplacees ? `${x.remplacees} séance(s) d'un import précédent remplacée(s)` : null,
                          x.conservees_retouchees ? `${x.conservees_retouchees} retouchée(s) dans Lucie, gardée(s)` : null,
                          x.deja_posees_dans_lucie ? `${x.deja_posees_dans_lucie} posée(s) à la main : vérifiez les doublons` : null,
                          x.sans_cours?.length ? `sans cours reconnu : ${x.sans_cours.map(c => `${c.libelle} (${c.seances})`).join(', ')}` : null,
                          x.profs_inconnus?.length ? `professeur non reconnu : ${x.profs_inconnus.map(c => c.nom).join(', ')}` : null,
                          x.ignorees?.length ? `${x.ignorees.length} ligne(s) écartée(s) : ${[...new Set(x.ignorees.map(g => g.raison))].join(' ; ')}` : null,
                          x.incoherentes?.length ? `${x.incoherentes.length} ligne(s) incohérente(s) : ${x.incoherentes.map(g => g.ligne).join(', ')}` : null,
                        ].filter(Boolean).map((t, i) => <div key={i}>{t}</div>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {R.perdues?.length > 0 && <details className="text-second"><summary className="cursor-pointer"><b>{R.perdues.length} ligne(s) qu'aucune classe retenue ne prend</b></summary>
              <ul className="mt-1 text-slate-600">{R.perdues.map((x, i) => <li key={i}>ligne {x.ligne} — {x.libelle} ({x.classes})</li>)}</ul></details>}
          </div>
        )}
        {R && !R.tout && (
          <div className="space-y-2">
            <div data-etat="neutre" className="bloc-etat px-3 py-2">
              Classe du fichier : <b>{R.classe_source}</b> → classe de Lucie : <b>{R.classe_lucie}</b>.
              {' '}<b>{R.seances}</b> séance(s) du {date(R.du)} au {date(R.au)}, soit {R.heures} h, lues dans {R.lignes} ligne(s).
            </div>
            {R.conservees_retouchees > 0 && <div data-etat="surveiller" className="bloc-etat px-3 py-2">{R.conservees_retouchees} séance(s) d'un import précédent ont été retouchées dans Lucie : elles sont gardées telles quelles.</div>}
            {R.deja_posees_dans_lucie > 0 && <div data-etat="surveiller" className="bloc-etat px-3 py-2">{R.deja_posees_dans_lucie} séance(s) ont déjà été posées à la main dans Lucie pour cette classe : l'import s'y ajoute, vérifiez les doublons.</div>}
            {R.sans_cours.length > 0 && <div className="text-second"><b>Sans cours reconnu</b> — importées avec leur libellé : {R.sans_cours.map(x => `${x.libelle} (${x.seances})`).join(' · ')}</div>}
            {R.profs_inconnus.length > 0 && <div className="text-second"><b>Professeur non reconnu</b> — nom gardé en texte ; corrigez son orthographe dans sa fiche : {R.profs_inconnus.map(x => `${x.nom} (${x.seances})`).join(' · ')}</div>}
            {R.ignorees.length > 0 && <details className="text-second"><summary className="cursor-pointer"><b>{R.ignorees.length} ligne(s) écartée(s)</b></summary>
              <ul className="mt-1 text-slate-600">{R.ignorees.map((x, i) => <li key={i}>ligne {x.ligne} — {x.libelle} : {x.raison}</li>)}</ul></details>}
            {R.incoherentes.length > 0 && <div data-etat="corriger" className="bloc-etat px-3 py-2 text-second"><b>{R.incoherentes.length} ligne(s) incohérente(s)</b> — leurs semaines ne retombent pas sur leurs dates ; elles ne sont pas importées : {R.incoherentes.map(x => `ligne ${x.ligne}`).join(', ')}</div>}
          </div>
        )}
      </div>
    </Fenetre>
  );
}

/* RELIER LES SÉANCES AUX ATTRIBUTIONS (3.5.727) : ce que Lucie relie d'office (même cours, même professeur, sans doute), puis les cas
   à trancher, un cours, un groupe et un professeur à la fois, la proposition en tête. Rien ne s'écrit avant « Relier ». */
function RelierAttributions({ annee, section: sectionVue = null, onFermer, onFini }) {
  // BORNÉE À LA SECTION AFFICHÉE (3.5.742, Charles : « la possibilité de lier de manière automatique avec une fenêtre ») ; « toute l'école » au choix.
  const [section, setSection] = useState(sectionVue);
  const [plan, setPlan] = useState(null);
  const [choix, setChoix] = useState({});
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => {
    setPlan(null);
    appel(`/api/horaire/liaison?annee=${annee}${section ? `&section=${encodeURIComponent(section)}` : ''}`).then(p => {
      setPlan(p);
      setChoix(Object.fromEntries(p.cas.filter(c => c.propose).map(c => [c.cle, String(c.propose)])));
    }).catch(e => setErreur(e.message));
  }, [annee, section]);
  const nChoix = plan ? plan.cas.filter(c => choix[c.cle]).reduce((t, c) => t + c.n, 0) : 0;
  const relierTout = async () => {
    setEnCours(true);
    try {
      const r = await appel('/api/horaire/liaison', { method: 'POST', body: JSON.stringify({ annee, auto: true, choix, ...(section ? { section } : {}) }) });
      await informer(`✓ ${r.reliees} séance(s) reliée(s) à leur attribution.`);
      onFini();
    } catch (e) { setErreur(e.message); setEnCours(false); }
  };
  return (
    <Fenetre titre={`Relier les séances aux attributions${section ? ` — ${section}` : ' — toute l’école'}`} large="grande" onFermer={onFermer}
      sous={plan ? `${plan.deja} déjà reliée(s) · ${plan.auto.length} d’office · ${plan.cas.reduce((t, c) => t + c.n, 0)} à trancher en ${plan.cas.length} cas` : 'Calcul…'}
      pied={<><span className="flex-1 text-second text-slate-500">{plan ? `${plan.auto.length + nChoix} séance(s) seront reliées` : ''}</span>
        <button className="bouton" onClick={onFermer}>Annuler</button>
        <button className="bouton bouton-fort" disabled={!plan || enCours || !(plan.auto.length + nChoix)} onClick={relierTout}>{enCours ? 'Liaison…' : 'Relier'}</button></>}>
      {erreur && <div className="bloc-etat px-3 py-2 mb-2" data-etat="corriger">{erreur}</div>}
      {sectionVue && <div className="segments mb-3">
        <button type="button" className={section ? 'actif' : ''} aria-pressed={!!section} onClick={() => setSection(sectionVue)}>{sectionVue}</button>
        <button type="button" className={!section ? 'actif' : ''} aria-pressed={!section} onClick={() => setSection(null)}>Toute l’école</button>
      </div>}
      {!plan ? <p className="text-slate-400">Calcul…</p> : <div className="space-y-3 text-sm">
        <p className="text-second text-slate-600">Une séance reliée compte dans les heures de SON attribution (heures posées, reste à placer) et, ensuite, dans le congé-éducation. D’office : le professeur de la séance n’a qu’une attribution pour ce cours, ou une seule pour ce cours et ce groupe ({plan.auto.length} séances). Ci-dessous, les cas où il faut choisir ; la proposition est présélectionnée, « — ne pas relier — » les laisse de côté.</p>
        {plan.sans_attribution > 0 && <p className="text-second text-slate-500">{plan.sans_attribution} séance(s) d’un cours sans aucune attribution cette année : rien à relier.</p>}
        <Tableau>
          <TableauEntete><Th largeur="6rem">Cours</Th><Th largeur="5rem">Groupe</Th><Th>Professeur de la séance</Th><Th largeur="7rem" align="droite">Séances</Th><Th>Relier à l’attribution</Th></TableauEntete>
          <tbody>
            {!plan.cas.length && <TableauVide colonnes={5}>Aucun cas à trancher.</TableauVide>}
            {plan.cas.map(c => (
              <Tr key={c.cle}>
                <Td><b>{c.cours_code}</b><div className="text-mention text-slate-400">{c.section || ''}</div></Td>
                <Td>{c.groupe || 'tous'}</Td>
                <Td>{c.professeur || <span className="text-slate-400">aucun</span>}</Td>
                <Td align="droite">{c.n} · {c.heures} h<div className="text-mention text-slate-400">dès le {court(c.premiere || '')}</div></Td>
                <Td><select className="controle w-full" value={choix[c.cle] || ''} onChange={e => setChoix(x => ({ ...x, [c.cle]: e.target.value }))}>
                  <option value="">— ne pas relier —</option>
                  {c.candidats.map(a => <option key={a.id} value={String(a.id)}>Groupe {a.code || 'tous'} · {a.prof}{a.activite ? ` · ${a.activite}` : ''}{a.periodes != null ? ` · ${a.periodes} p.` : ''}</option>)}
                </select></Td>
              </Tr>
            ))}
          </tbody>
        </Tableau>
      </div>}
    </Fenetre>
  );
}

/* UNE SÉANCE QUI REVIENT, SUR LES SEMAINES ALLUMÉES (3.5.825) : ce qu'on change ici vaut pour chacune de ses séances des semaines
   allumées, et pour elles seules (rien ne se crée sur les semaines où elle n'a pas lieu). Par POST /api/horaire/modifier-seances. */
function SeancesSurSemaines({ cible, annee, t, nb, profs = [], locaux = [], onFermer, onFini, lecture = false }) {
  const [cours, setCours] = useState([]);
  const [v, setV] = useState({ cours_code: '', professeur_id: '', local_texte: '', heure_debut: '', heure_fin: '', motif: '' });
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => { appel(`/api/horaire/changer-cours/choix?annee=${annee}`).then(j => setCours(j.cours || [])).catch(() => {}); }, [annee]);
  const hh = x => /^\d{2}:\d{2}$/.test(x || '');
  const changer = {
    ...(v.cours_code ? { cours_code: v.cours_code } : {}), ...(v.professeur_id ? { professeur_id: Number(v.professeur_id) } : {}),
    ...(v.local_texte ? { local_texte: v.local_texte } : {}), ...(hh(v.heure_debut) ? { heure_debut: v.heure_debut } : {}), ...(hh(v.heure_fin) ? { heure_fin: v.heure_fin } : {}),
  };
  const ecrire = async ch => {
    setEnCours(true); setErreur(null);
    try {
      await appel('/api/horaire/modifier-seances', { method: 'POST', body: JSON.stringify({ annee, ids: t._ids, changer: ch, simulation: true }) });
      await appel('/api/horaire/modifier-seances', { method: 'POST', body: JSON.stringify({ annee, ids: t._ids, changer: ch, simulation: false }) });
      onFini(t._ids);
    } catch (e) { setErreur(e.message); setEnCours(false); }
  };
  const n = t._ids.length;
  return (
    <Volet cible={cible} titre={`${t.cours_code} ${t.cours_nom || ''}`} onFermer={onFermer}
      sous={`${NOMS_JOURS[(new Date(t.date + 'T12:00:00Z').getUTCDay() + 6) % 7]} ${lisible(t.heure_debut)}–${lisible(t.heure_fin)} · ${nomProf(t) || 'professeur à attribuer'} · ${t.local_texte || 'local à préciser'} · ${t._n} semaine(s) sur ${nb} allumée(s)`}
      pied={<>
        <span className="flex-1 min-w-0 text-second text-slate-500">{Object.keys(changer).length ? `${n} séance(s) seront modifiées.` : 'Ce qu’on laisse vide ne bouge pas.'}</span>
        {!lecture && <button className="bouton bouton-detruire" disabled={enCours || !!t.annule || !v.motif} title={v.motif ? '' : 'Choisissez d’abord le motif'} onClick={() => ecrire({ annule: true, annule_motif: v.motif })}>Annuler ces {n} séances</button>}
        <button className="bouton" onClick={onFermer}>Fermer</button>
        {!lecture && <button className="bouton bouton-fort" disabled={enCours || !Object.keys(changer).length} onClick={() => ecrire(changer)}>Appliquer aux {n} séances</button>}
      </>}>
      <fieldset disabled={lecture} className="space-y-3 text-sm">
        {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2">{erreur}</div>}
        <label className="block"><span className="text-second text-slate-500">Cours</span>
          <select className="controle w-full" value={v.cours_code} onChange={e => setV({ ...v, cours_code: e.target.value })}>
            <option value="">— inchangé ({t.cours_code}) —</option>
            {cours.filter(c => c.cours_code !== t.cours_code).map(c => <option key={c.cours_code} value={c.cours_code}>{c.cours_code} {c.cours_nom || ''}{c.section ? ` · ${c.section}` : ''}</option>)}
          </select></label>
        <label className="block"><span className="text-second text-slate-500">Enseignant</span>
          <select className="controle w-full" value={v.professeur_id} onChange={e => setV({ ...v, professeur_id: e.target.value })}>
            <option value="">— inchangé{nomProf(t) ? ` (${nomProf(t)})` : ''} —</option>
            {profs.map(p => <option key={p.id} value={String(p.id)}>{p.nom} {p.prenom}</option>)}
          </select></label>
        <label className="block"><span className="text-second text-slate-500">Local</span>
          <select className="controle w-full" value={v.local_texte} onChange={e => setV({ ...v, local_texte: e.target.value })}>
            <option value="">— inchangé{t.local_texte ? ` (${t.local_texte})` : ''} —</option>
            {locaux.map(l => <option key={l.nom} value={l.nom}>{l.nom}{l.type ? ` — ${l.type}` : ''}{l.places ? ` (${l.places})` : ''}</option>)}
          </select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="text-second text-slate-500">Début (hh:mm)</span>
            <input className="controle w-full" placeholder={lisible(t.heure_debut)} value={v.heure_debut} onChange={e => setV({ ...v, heure_debut: e.target.value.trim() })} /></label>
          <label className="block"><span className="text-second text-slate-500">Fin (hh:mm)</span>
            <input className="controle w-full" placeholder={lisible(t.heure_fin)} value={v.heure_fin} onChange={e => setV({ ...v, heure_fin: e.target.value.trim() })} /></label>
        </div>
        {!t.annule && <label className="block"><span className="text-second text-slate-500">Pour annuler : le motif</span>
          <select className="controle w-full" value={v.motif} onChange={e => setV({ ...v, motif: e.target.value })}>
            <option value="">— choisir —</option>
            {Object.entries(MOTIFS_ANNULATION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>}
        <p className="text-mention text-slate-500">Seules les séances des semaines allumées changent ; une séance modifiée ici n’est plus remplacée par un import d’Hyperplanning. Après le changement, Lucie propose de prévenir.</p>
      </fieldset>
    </Volet>
  );
}

/* LA FICHE À DROITE (3.5.831) : l'écran se coupe en deux ; l'horaire à gauche, la séance à droite, collée sous la barre. */
function Volet({ cible, titre, sous, onFermer, pied, children }) {
  if (!cible) return null;
  return createPortal(
    <div className="flex flex-col sticky" style={{ top: 'calc(var(--barre-h, 64px) + 8px)', maxHeight: 'calc(100vh - var(--barre-h, 64px) - 24px)' }}>
      <div className="tab-entete h-9 px-3 flex items-center gap-2 flex-none">
        <b className="flex-1 min-w-0 truncate text-[color:var(--c-principal,_#1B2B4B)]" title={titre}>{titre}</b>
        <button type="button" aria-label="Fermer" className="text-slate-500 hover:text-slate-800 text-lg leading-none px-1" onClick={onFermer}>×</button>
      </div>
      <div className="flex-1 min-h-0 overflow-auto px-3 py-3 space-y-3">
        {sous && <div className="text-second text-slate-500">{sous}</div>}
        {children}
      </div>
      {pied && <div className="border-t px-3 py-2.5 flex items-center gap-2 flex-wrap flex-none" style={{ borderColor: 'var(--c-filet)' }}>{pied}</div>}
    </div>, cible);
}

/* LES LOCAUX D'HYPERPLANNING (3.5.834) : on dépose l'export « liste » avec les salles ; la simulation dit combien de séances
   reçoivent leur local, ce qui est gardé (un local saisi à la main) et ce qui ne se rattache pas ; puis on applique. */
function ImportLocaux({ annee, onFermer, onFini }) {
  const [mode, setMode] = useState('corriger');
  const [fichier, setFichier] = useState(null);
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const envoyer = async simulation => {
    setEnCours(true); setErreur(null);
    try {
      const f = new FormData();
      f.append('fichier', fichier); f.append('annee', annee); f.append('simulation', String(simulation));
      const h = { ...authHeaders() }; delete h['Content-Type'];
      const rep = await fetch(mode === 'corriger' ? '/api/horaire/import-synchro' : '/api/horaire/import-locaux', { method: 'POST', headers: h, body: f });
      const j = await rep.json().catch(() => ({}));
      if (!rep.ok) throw new Error(j.error || `Erreur ${rep.status}`);
      if (simulation) setR(j);
      else { await informer(mode === 'corriger' ? `L’horaire est corrigé : ${j.ajouts} séance(s) ajoutée(s), ${j.deplacements} déplacée(s), ${j.annulations} annulée(s), ${j.locaux} local(aux) posé(s).` : `${j.ecrit} séance(s) ont reçu leur local.`); onFini(); }
    } catch (e) { setErreur(e.message); }
    setEnCours(false);
  };
  if (mode === 'corriger') return (
    <Fenetre titre="Mettre l’horaire à jour depuis Hyperplanning" large="grande" onFermer={onFermer}
      sous="L’export « liste » d’Hyperplanning (DDEBUT, PERIODE, JOUR, HDEBUT, HFIN, LIBELLE_MAT, NOM_DIP, NOM_SAL), en Excel ou en CSV."
      pied={<>
        <span className="flex-1 min-w-0 text-second text-slate-500">{r ? `${r.ajouts + r.deplacements + r.annulations} changement(s) d’horaire, ${r.locaux} local(aux).` : 'Choisissez le fichier, puis « Simuler ». Rien ne s’écrit avant « Appliquer ».'}</span>
        <button className="bouton" onClick={onFermer}>Fermer</button>
        {!r ? <button className="bouton bouton-fort" disabled={!fichier || enCours} onClick={() => envoyer(true)}>Simuler</button>
          : <button className="bouton bouton-fort" disabled={!(r.ajouts + r.deplacements + r.annulations + r.locaux) || enCours} onClick={() => envoyer(false)}>Appliquer</button>}
      </>}>
      <div className="space-y-3 text-sm">
        <div className="segments"><button type="button" aria-pressed="true">Mettre l’horaire à jour</button><button type="button" aria-pressed="false" onClick={() => { setMode('locaux'); setR(null); }}>Les locaux seulement</button></div>
        <p className="text-second text-slate-500">Pour chaque classe du fichier, entre sa première et sa dernière date : une séance absente de Lucie s’ajoute (professeur repris des autres séances du cours), une séance à une autre heure se déplace, le local se pose ; une séance d’un cours que le fichier porte, mais pas ce jour-là, s’annule — elle n’est jamais effacée. Une séance retouchée dans Lucie ou qui porte des présences n’est pas touchée.</p>
        <input type="file" accept=".xlsx,.csv" onChange={e => { setFichier(e.target.files?.[0] || null); setR(null); }} />
        {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2">{erreur}</div>}
        {r && (<>
          <RangeeChiffres>
            <ChiffreEtat valeur={r.ajouts} libelle={`à ajouter${r.ajouts_passes ? ` (dont ${r.ajouts_passes} passées)` : ''}`} etat="disponible" />
            <ChiffreEtat valeur={r.deplacements} libelle="à une autre heure" etat="surveiller" />
            <ChiffreEtat valeur={r.annulations} libelle="à annuler" etat="corriger" />
            <ChiffreEtat valeur={r.identiques} libelle="déjà justes" etat="reussi" />
            <ChiffreEtat valeur={r.locaux} libelle="locaux posés" />
          </RangeeChiffres>
          <p className="text-second text-slate-500">Semaine 1 du fichier : lundi {court(r.semaine_1)} · classes : {r.classes.join(' · ') || 'aucune'}.{r.classes_inconnues.length ? ` Non reconnues : ${r.classes_inconnues.map(c => `${c.classe} (${c.n})`).join(', ')}.` : ''}</p>
          {r.exemples_ajouts.length > 0 && <details open><summary className="intertitre cursor-pointer">Séances à ajouter ({r.ajouts})</summary>
            <Tableau dense><TableauEntete><Th>Classe</Th><Th>Date</Th><Th>Heure</Th><Th>Cours</Th><Th>Local</Th></TableauEntete>
              <tbody>{r.exemples_ajouts.map((c, i) => <Tr key={i}><Td>{c.classe}{c.sous_groupe ? ` · ${c.sous_groupe}` : ''}</Td><Td>{court(c.date)}</Td><Td>{c.heure}</Td><Td>{c.cours}</Td><Td>{c.local || '—'}</Td></Tr>)}</tbody></Tableau></details>}
          {r.exemples_deplacements.length > 0 && <details><summary className="intertitre cursor-pointer">Séances à une autre heure ({r.deplacements})</summary>
            <Tableau dense><TableauEntete><Th>Classe</Th><Th>Date</Th><Th>Cours</Th><Th>Lucie</Th><Th>Hyperplanning</Th></TableauEntete>
              <tbody>{r.exemples_deplacements.map(c => <Tr key={c.id}><Td>{c.classe}</Td><Td>{court(c.date)}</Td><Td>{c.cours}</Td><Td><span className="line-through text-slate-400">{c.avant}</span></Td><Td>{c.debut}-{c.fin}</Td></Tr>)}</tbody></Tableau></details>}
          {r.exemples_annulations.length > 0 && <details><summary className="intertitre cursor-pointer">Séances à annuler ({r.annulations})</summary>
            <Tableau dense><TableauEntete><Th>Classe</Th><Th>Date</Th><Th>Heure</Th><Th>Cours</Th></TableauEntete>
              <tbody>{r.exemples_annulations.map(c => <Tr key={c.id}><Td>{c.classe}{c.sous_groupe ? ` · ${c.sous_groupe}` : ''}</Td><Td>{court(c.date)}</Td><Td>{c.heure}</Td><Td>{c.cours}</Td></Tr>)}</tbody></Tableau></details>}
          {r.gardees.length > 0 && <details><summary className="intertitre cursor-pointer">Non touchées, à vérifier à la main ({r.gardees.length})</summary>
            <Tableau dense><TableauEntete><Th>Classe</Th><Th>Date</Th><Th>Heure</Th><Th>Cours</Th><Th>Pourquoi</Th></TableauEntete>
              <tbody>{r.gardees.map(c => <Tr key={c.id}><Td>{c.classe}</Td><Td>{court(c.date)}</Td><Td>{String(c.heure).slice(0, 5)}</Td><Td>{c.cours}</Td><Td>{c.raison}</Td></Tr>)}</tbody></Tableau></details>}
        </>)}
      </div>
    </Fenetre>
  );
  return (
    <Fenetre titre="Importer les locaux d’Hyperplanning" large="grande" onFermer={onFermer}
      sous="L’export « liste » avec les salles (DDEBUT, PERIODE, JOUR, HDEBUT, LIBELLE_MAT, NOM_DIP, NOM_SAL), en Excel ou en CSV. Seul le local change."
      pied={<>
        <span className="flex-1 min-w-0 text-second text-slate-500">{r ? `${r.changements} séance(s) recevront leur local.` : 'Choisissez le fichier, puis « Simuler ».'}</span>
        <button className="bouton" onClick={onFermer}>Fermer</button>
        {!r ? <button className="bouton bouton-fort" disabled={!fichier || enCours} onClick={() => envoyer(true)}>Simuler</button>
          : <button className="bouton bouton-fort" disabled={!r.changements || enCours} onClick={() => envoyer(false)}>Appliquer à {r.changements} séance(s)</button>}
      </>}>
      <div className="space-y-3 text-sm">
        <div className="segments"><button type="button" aria-pressed="false" onClick={() => { setMode('corriger'); setR(null); }}>Mettre l’horaire à jour</button><button type="button" aria-pressed="true">Les locaux seulement</button></div>
        <input type="file" accept=".xlsx,.csv" onChange={e => { setFichier(e.target.files?.[0] || null); setR(null); }} />
        {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2">{erreur}</div>}
        {r && (<>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <div className="carte px-3 py-2"><div className="text-xl font-bold">{r.trouvees}</div><div className="text-second text-slate-500">séances retrouvées</div></div>
            <div className="carte px-3 py-2"><div className="text-xl font-bold">{r.changements}</div><div className="text-second text-slate-500">recevront leur local{r.retouchees ? ` (dont ${r.retouchees} retouchées)` : ''}</div></div>
            <div className="carte px-3 py-2"><div className="text-xl font-bold">{r.deja}</div><div className="text-second text-slate-500">ont déjà ce local</div></div>
            <div className="carte px-3 py-2"><div className="text-xl font-bold">{r.gardes.length}</div><div className="text-second text-slate-500">gardent un local saisi à la main</div></div>
          </div>
          <p className="text-second text-slate-500">Semaine 1 du fichier : lundi {court(r.semaine_1)} · {r.lignes} lignes · nos classes reconnues : {r.classes.map(c => `${c.source} → ${c.cle.replace('|', ' ')}`).join(' · ') || 'aucune'}.</p>
          {r.exemples.length > 0 && <Tableau dense>
            <TableauEntete><Th>Classe</Th><Th>Date</Th><Th>Heure</Th><Th>Cours</Th><Th>Local</Th></TableauEntete>
            <tbody>{r.exemples.map(c => <Tr key={c.id}><Td>{c.classe}</Td><Td>{court(c.date)}</Td><Td>{c.heure}</Td><Td>{c.cours || '—'}</Td>
              <Td>{c.avant ? <span className="text-slate-400 line-through mr-1">{c.avant}</span> : null}{c.apres}</Td></Tr>)}</tbody>
          </Tableau>}
          {r.non_rattachees.length > 0 && <div className="space-y-1">
            <b>Lignes de nos classes sans séance correspondante</b> <span className="text-second text-slate-500">(autres heures, ou cours sans code dans Hyperplanning)</span>
            {r.non_rattachees.map(g => <div key={g.classe} className="text-second"><b>{g.classe}</b> · {g.n} : {g.exemples.map(x => `${court(x.date)} ${x.heure} ${x.libelle} (${x.local})`).join(' ; ')}{g.n > g.exemples.length ? ' ; …' : ''}</div>)}
          </div>}
        </>)}
      </div>
    </Fenetre>
  );
}
