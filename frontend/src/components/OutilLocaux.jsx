// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LE MODULE « LOCAUX DU CAMPUS » — quatre parties dans le rail (Configuration, Horaire, Locaux, Statistiques), voir PARTIES plus bas.
 * L'Horaire garde l'ordre du logigramme validé le 13 décembre 2026 : besoins des cours, contrôler, placer, retoucher, valider.
 * Les effectifs tiennent compte des pertes au fil du quadrimestre (`lib/pertesLocaux.js`).
 * Deux portes, un seul outil : l'axe « Locaux du campus » de Lucie (`pages/LocauxCampus.jsx`, `simulationId`) et la page du lien
 * (`pages/SallesPubliques.jsx`, `jeton` + `code`). Tout changement passe par le registre de l'horaire (`HoraireCampus`).
 */
import PropositionHoraire from './PropositionHoraire.jsx';
import ReglagesHoraireCampus from './ReglagesHoraireCampus.jsx';
import TutorielEtape from './TutorielEtape.jsx';
import { TrainEtapes } from './graphiques.jsx';
import DisponibilitesCampus from './DisponibilitesCampus.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { IconUpload, IconPlus, IconBuilding, IconGauge, IconSettings, IconCalendarTime, IconChartBar, IconShare, IconLock, IconLockOpen, IconFileSpreadsheet,
  IconCalendar, IconMapPin, IconTrendingDown, IconListDetails, IconAlertTriangle, IconArrowsExchange, IconPencil, IconList, IconMap, IconDoor, IconArmchair, IconArrowsDiff } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { demander, saisir } from '../lib/dialogue.jsx';
import { Fenetre, EnteteCarte, BulleAide, Encadre, PastilleEtat, TuileEtat, Tableau, TableauEntete, Th, Td, Tr, TrGroupe, TableauVide, RailLateral } from './ui.jsx';
import { ICONE_AXE } from '../lib/iconesAxes.js';
import { reglageComplet, effectifsAvecPertes, bilanPertes, placesPerdues, uesPourExceptions, BLOCS_ABANDON, TAUX_DEFAUT, MOIS_Q2, reste } from '../lib/pertesLocaux.js';
import { IconChevronRight, IconChevronDown, IconGripVertical, IconLink, IconSchool, IconCalendarWeek, IconUsers, IconArrowsShuffle, IconUserCheck, IconScale, IconPrinter, IconFlask, IconAdjustments } from '@tabler/icons-react';
import HoraireCampus, { JOURS } from './HoraireCampus.jsx';
import SimulateurSalles from './SimulateurSalles.jsx';
import StatsSalles from './StatsSalles.jsx';
import SessionJanvier, { DepotExamens } from './SessionJanvier.jsx';
import GestionExamens from './GestionExamens.jsx';
import SimulerSession from './SimulerSession.jsx';
import ConfigurerExamens from './ConfigurerExamens.jsx';
import HoraireSurMesure from './HoraireSurMesure.jsx';
import PersonnesExamens from './PersonnesExamens.jsx';
import ChargeExamens from './ChargeExamens.jsx';
import ImpressionSalles from './ImpressionSalles.jsx';
import { ID_LIEN } from '../lib/lienComplet.js';
import { ImpactQ1 } from './AttributionSalles.jsx';
import PlansCampus from './PlansCampus.jsx';
import { locauxDesPlans, propositionDuPlan, poserCorrections, codeLocal } from '../lib/plansCampus.js';
import { proposerSessionJanvier, chiffresSession, nomsSurveillants } from '../lib/sessionJanvier.js';
import { formationsParLigne, cleCours, effectifsParLigne, controler, proposer, besoinDe, NATURES } from '../lib/locauxCampus.js';

const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const periode = ws => { const s = [...new Set(ws)].sort((a, b) => a - b), o = []; for (let i = 0; i < s.length; i++) { let k = i; while (k + 1 < s.length && s[k + 1] === s[k] + 1) k++; o.push(k > i ? `${s[i]}-${s[k]}` : `${s[i]}`); i = k; } return o.join(', '); };
// Les lignes sans cours précis (« ..... », « Matière à préciser », réservations, réunions) n'ont pas de besoin à poser.
const SANS_COURS = /Matière à préciser|Réservation|^\s*\.+\s*$|Réunion/i;
/** Où ranger un cours. La formation en clair que compose la simulation (« Soins infirmiers bloc 1 + Sage-femme bloc 1 ») donne la
 *  section — un cours partagé va dans « En commun : … » — et le bloc ; un numéro d'UE de Lucie en tête de l'intitulé range le cours sous
 *  son UE (et donne la section si la formation ne la dit pas). Ce qui ne se lit d'aucune façon est « à rapprocher ». */
const normF = l => String(l || '').trim().toLowerCase().replace(/\s+/g, ' ');
const estGroupeSeul = l => /^(gr\.?\s*)?[a-z]{0,2}\d*$/i.test(l.trim()) && !/[a-z]{3,}/i.test(l);
/** Les formations brutes d'une ligne de l'export (« SI 1, SF 1 » → SI 1, SF 1), sans les simples numéros de groupe. */
const formationsBrutes = dip => String(dip || '').split(',').map(x => x.trim()).filter(x => x && !estGroupeSeul(x));
const blocDuLibelle = l => /(?:\bbloc\s*|\bb|\bba|\bm|\s)(\d)\s*$/i.exec(l)?.[1] || /^\D*(\d)\b/.exec(l)?.[1] || null;
function rangement(c, ues, ratt = {}, meta = {}) {
  const num = /^\s*(\d{2,4})(?:[.\s,_-]|$)/.exec(c.mat)?.[1];
  const u = num && ues[num];
  // Les rattachements posés à la main dans l'éditeur l'emportent ; ce qui n'en a pas se lit comme avant.
  const brutes = formationsBrutes(c.dip);
  const posees = brutes.filter(b => ratt[normF(b)]).map(b => ({ sec: ratt[normF(b)], bloc: +blocDuLibelle(b) || null }));
  const parts = String(c.form && c.form !== '—' ? c.form : c.dip || '').split(/ \+ |,\s*(?=[A-Za-zÀ-ÿ])/).map(x => x.split(' · ')[0].replace(/\s*\(avec opticien\)/, '').trim()).filter(x => x && x !== '—');
  let lues = parts.map(x => { const m = /^(.*?)\s+bloc\s*(\d)/i.exec(x); return { sec: (m ? m[1] : x).trim(), bloc: m ? +m[2] : null }; })
    .filter(x => /[a-zàâçéèêëîïôûù]{3,}/i.test(x.sec) && !/^(gr|groupe|labo)\b/i.test(x.sec));
  if (posees.length) {
    const reste = brutes.length > posees.length ? lues.filter(x => !posees.some(p0 => p0.sec === x.sec)) : [];
    lues.length = 0; lues.push(...posees, ...reste);
  }
  const secs = [...new Set(lues.map(x => x.sec))];
  const etab = s => meta[s]?.etab || (/^(TIM|Psychomotricit|Optom|Orthopt|Tronc commun|ATNUP|Opticien)/i.test(s) ? 'IIP' : 'HELB');
  // Chaque section a SON cours : un cours que l'export partage entre plusieurs sections paraît dans chacune, marqué comme le même.
  if (secs.length) return secs.map(s0 => {
    const blocs = [...new Set(lues.filter(x => x.sec === s0).map(x => x.bloc).filter(Boolean))].sort();
    return { sec: `${s0} · ${etab(s0)}`, kue: u ? `UE ${num} — ${u.n}` : blocs.length ? `Bloc ${blocs.join(' et ')}` : 'Sans bloc',
      avec: secs.filter(x => x !== s0) };
  });
  if (u) return [{ sec: `${u.s || 'Section à préciser'} · IIP`, kue: `UE ${num} — ${u.n}`, avec: [] }];
  return [{ sec: 'À rapprocher (formation illisible dans l’export)', kue: c.mat.split(/[\s(]/)[0] || '—', avec: [] }];
}
/** L'intitulé sans ses répétitions : l'export répète le nom du cours pour chaque formation (« Anatomie, Anatomie »). */
const intitule = m => [...new Set(String(m || '').split(/,\s*/).map(x => x.trim()).filter(Boolean))].join(', ');
/** La section d'une formation : son nom sans le bloc (« TIM bloc 2 » → TIM, « AS HD B1 » → AS HD). */
const sectionDe = dip => String(dip || 'Sans formation').replace(/[\s-]*\b(bloc|b|ba|bac)\s*\d+\b.*$/i, '').replace(/\s+\d+$/, '').trim() || 'Sans formation';
const enBase64 = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(new Error('Fichier illisible.')); r.readAsDataURL(f); });

/**
 * UNE ENTRÉE ET QUATRE ESPACES, rangés par moment de l'année (maquette validée le 17 décembre 2026) :
 *   0 Où en est la période — l'état de l'horaire et de la session, ce qui reste à faire, les alertes ;
 *   1 Préparer — une fois par période : la période, les sections, les salles, les besoins des cours, les accès ;
 *   2 L'horaire des cours — classe, contrôler, placer, retoucher, valider ;
 *   3 Les examens — la session, les locaux et les bancs, les surveillants, imprimer, valider ;
 *   4 Regarder — le campus maintenant (libre, plans, 3D), les statistiques.
 * Un lien ouvre des espaces entiers (`partiesDeLaPorte`). Le rail numérote tout seul (0, 1.1…).
 */
// HORAIRES ET LOGISTIQUE EN SIX ÉTAPES (logigramme validé par Charles le 18/12/2026) : tout l'existant y est rangé, rien ne disparaît.
const PARTIES = [
  { cle: 'donnees', libelle: 'Les données', icone: IconSettings, vues: [
    ['accueil', 'Où en est la période', IconGauge], ['periode', 'La période', IconCalendar, 'lucie'], ['sections', 'Les sections', IconLink, 'lucie'],
    ['salles', 'Les salles', IconBuilding], ['cours', 'Les besoins des cours', IconListDetails], ['acces', 'Les accès', IconShare, 'lucie']] },
  { cle: 'dispos', libelle: 'Les disponibilités', icone: IconUserCheck, vues: [['dispos', 'Les disponibilités', IconUserCheck, 'lucie']] },
  { cle: 'horaire', libelle: 'L’horaire', icone: IconCalendarTime, vues: [
    ['heures', 'L’horaire du campus', IconCalendarTime, 'lucie'], ['proposer', 'Lucie propose', IconFlask, 'lucie'], ['classe', 'L’horaire d’une classe', IconCalendarWeek], ['controler', 'Contrôler', IconAlertTriangle], ['retoucher', 'Retoucher', IconPencil]] },
  { cle: 'locaux', libelle: 'Les locaux', icone: IconMap, vues: [
    ['placer', 'Placer les locaux', IconArrowsExchange], ['maintenant', 'Plans et libre maintenant', IconDoor], ['stats', 'Les statistiques', IconChartBar]] },
  // LES EXAMENS (Charles, 14/12 : « un onglet spécial examens », avec Vanessa) : la session de janvier, que Hyperplanning ne gère pas.
  { cle: 'examens', libelle: 'Les examens', icone: IconSchool, examens: true, vues: [
    ['configurer', 'Configurer', IconAdjustments], ['janvier', 'La session', IconSchool], ['gestion', 'Les locaux et les bancs', IconUsers], ['surveillants', 'Les surveillants', IconUserCheck], ['simuler', 'Simuler', IconFlask],
    ['imprimer', 'Imprimer', IconPrinter, 'imprimer']] },
  { cle: 'valider', libelle: 'Valider et sortir', icone: IconLock, vues: [['valider', 'L’horaire des cours', IconLock], ['exvalider', 'Les examens', IconLock, 'examens']] },
];
/** LES ÉCRANS RÉUNIS EN ONGLETS (maquette validée le 17/12/2026) : chaque ancienne clé retrouve son espace et son onglet. */
const ONGLETS = {
  salles: [['registre', 'Le registre'], ['rapprocher', 'Rapprocher les salles', 'lucie']],
  maintenant: [['libre', 'Libre maintenant'], ['plans', 'Plans, élévation, 3D']],
  stats: [['occupation', 'L’occupation'], ['perdues', 'Les places perdues'], ['bilan', 'Les pertes d’effectifs'], ['impact', 'Ce que la proposition aurait changé'], ['pertes', 'Le réglage des pertes', 'lucie']],
  configurer: [['epreuves', 'Les épreuves'], ['composer', 'Composer l’horaire']],
  surveillants: [['mesure', 'Déplacer et répartir'], ['personnes', 'Les personnes'], ['charge', 'La charge de chacun']],
};
/** LE TUTORIEL DE CHAQUE ÉTAPE (Charles, 18/12/2026 : « des explications ; on accompagne »). Court : ce qu'on y fait, où cliquer. */
const TUTO = {
  donnees: [['.train-etapes', 'Le chemin', 'Six étapes, dans l’ordre du travail. On peut revenir à une étape à tout moment ; « Étape suivante » mène à la prochaine.'],
    ['.rail-lucie', 'Les écrans de l’étape', 'Le rail à gauche garde les écrans de l’étape ouverte : la période, les sections, les salles, les besoins des cours, les accès.'],
    ['[data-tuto="contenu"]', 'Ce que l’outil sait', 'Tout part d’ici : les cours, les groupes et les effectifs de Lucie (IIP) et des fichiers de la HELB, les locaux et leurs besoins.']],
  dispos: [['[data-tuto="contenu"]', 'Vert, orange, rouge', 'Chaque enseignant a sa semaine type : vert possible, orange à éviter, rouge impossible. Un clic sur une case la fait tourner.'],
    ['[data-tuto="contenu"]', 'Pour toutes ses sections', 'L’agenda appartient à l’enseignant : le même dans chaque section où il enseigne. Il le peint aussi dans son espace ; la coordination ou l’administration peut le faire à sa place.']],
  horaire: [['.rail-lucie', 'L’horaire du campus', 'D’abord les heures du campus (ses blocs de cours, jour par jour), puis le profil de chaque section : cours du jour collés à 8 h, ou horaire décalé dès 15 h 30.'],
    ['.rail-lucie', 'Lucie propose', 'Lucie place tout le campus d’un coup, sur la semaine type : pas de journée d’étudiant au-delà de 8 h, des journées compactes pour les enseignants, l’orange évité. Ce qui ne se place pas devient un choix à poser.'],
    ['.rail-lucie', 'Trois écrans', 'L’horaire d’une classe (la semaine), Contrôler (ce qui ne va pas), Retoucher (déplacer une séance, changer de salle, pour une semaine ou toutes).'],
    ['[data-tuto="contenu"]', 'La semaine d’une classe', 'Une section, un bloc : ses cours jour par jour, ses groupes côte à côte. Un clic sur une séance la retouche.']],
  locaux: [['.rail-lucie', 'Placer, regarder, compter', 'Placer les locaux selon les présents attendus et les besoins des cours ; les plans en 2D, élévation et 3D ; les statistiques d’occupation.'],
    ['[data-tuto="contenu"]', 'La bonne salle', 'Le plus petit local qui tient les présents attendus, avec ce que le cours demande. Ce qui change s’écrit au registre de l’horaire.']],
  examens: [['.rail-lucie', 'La session', 'Configurer les épreuves, composer la session, loger les écrits dans les locaux et les bancs, trouver les surveillants, simuler.'],
    ['[data-tuto="contenu"]', 'Même outil, mêmes plans', 'Les examens lisent les mêmes locaux, les mêmes disponibilités et les mêmes plans que l’horaire des cours.']],
  valider: [['[data-tuto="contenu"]', 'Valider', 'Valider gèle : l’horaire part dans les espaces, l’agenda du téléphone et Éditions. Rouvrir demande un motif, et tout reste au journal.']],
};
const ONGLET_DE = Object.fromEntries(Object.entries(ONGLETS).flatMap(([v, l]) => l.map(([o]) => [o, v])));
const PARTIE_DE = Object.fromEntries(PARTIES.flatMap(p => p.vues.map(([v]) => [v, p.cle])));
/** Les vues qui lisent l'horaire d'Hyperplanning : sans export déposé, elles l'attendent. */
const AVEC_HORAIRE = new Set(['classe', 'controler', 'placer', 'retoucher', 'valider', 'stats']);
/** Une ancienne étape (lien gardé, sessionStorage) retrouve sa vue. */
const ANCIENNES = { locaux: 'maintenant', horaire: 'retoucher' };
export const vueLocaux = v => (PARTIE_DE[v] ? v : ONGLET_DE[v] || ANCIENNES[v] || null);

export default function OutilLocaux({ simulationId, jeton, code, donnees, onDonnees, etapePeriode = null, etape, setEtape, onTitreVue = null, complet = false, personnel = false }) {
  const pub = !!jeton;
  const B = '/api/simulateur-salles';
  const url = q => (pub ? `${B}/public/${encodeURIComponent(jeton || '')}/${q}` : /^(horaire|pertes)/.test(q) ? `${B}/${simulationId}/${q}` : `${B}/campus/${q}${q === 'locaux' ? `?sim=${simulationId}` : ''}`);
  const appel = async (q, { method = 'GET', body } = {}) => {
    let auteur = ''; try { auteur = sessionStorage.getItem('salles.auteur') || ''; } catch { /* sans stockage */ }
    if (pub && method !== 'GET' && !auteur) {
      const n = await saisir({ message: 'Votre nom : il signe chaque changement que vous posez.', indice: 'Prénom Nom' });
      if (!n?.trim()) throw new Error('Il faut votre nom pour modifier.');
      auteur = n.trim(); try { sessionStorage.setItem('salles.auteur', auteur); } catch { /* sans stockage */ }
    }
    const r = await fetch(url(q), { method, body: body ? JSON.stringify(body) : undefined,
      headers: { ...(pub ? { ...(code ? { 'X-Code-Acces': code } : {}), ...(auteur ? { 'X-Auteur': encodeURIComponent(auteur) } : {}) } : authHeaders()), ...(body ? { 'Content-Type': 'application/json' } : {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    return j;
  };

  const [h, setH] = useState(null);
  const [loc, setLoc] = useState(null);         // { types, locaux }
  const [bes, setBes] = useState(new Map());
  const [ues, setUes] = useState({});
  const [rs, setRs] = useState({ rattachements: {}, sections: {}, types: [], lucie: [], annulables: 0 });
  const [erreur, setErreur] = useState(null);
  // LE RÉGLAGE DES PERTES, gardé par période dans Lucie (Configuration → Effectifs et pertes) ; le taux de présents en fait partie.
  const [pertes, setPertes] = useState({ reglage: null });
  const reglage = useMemo(() => reglageComplet(pertes.reglage), [pertes.reglage]);
  const presents = reglage.presents;
  const [faceH, setFaceH] = useState('grille');   // l'horaire d'une classe a sa vue (Horaire → L'horaire d'une classe)
  const [salleAgenda, setSalleAgenda] = useState(null);   // ouverte depuis un plan : l'agenda de cette salle
  // Les actions du rail qui ouvrent quelque chose DANS une vue (ajouter un local, importer) : un compteur que la vue écoute.
  const [demande, setDemande] = useState({ cle: null, n: 0 });
  const [tuto, setTuto] = useState(0);
  const demander2 = cle => setDemande(d => ({ cle, n: d.n + 1 }));
  const vue = vueLocaux(etape) || 'accueil';
  // L'onglet ouvert de chaque écran réuni ; une ancienne clé (« pertes », « plans »…) ouvre son écran sur le bon onglet.
  const [onglets, setOnglets] = useState(() => (ONGLET_DE[etape] ? { [ONGLET_DE[etape]]: etape } : {}));
  const aller = v => { if (ONGLET_DE[v]) setOnglets(o => ({ ...o, [ONGLET_DE[v]]: v })); setEtape(vueLocaux(v) || v); };
  const versAgenda = salle => { setSalleAgenda(salle); setFaceH('agenda'); aller('retoucher'); };
  const chargerLocaux = () => appel('locaux').then(x => { poserCorrections(x?.plan_locaux); setLoc(x); });
  useEffect(() => {
    setH(null); setErreur(null);
    // PAS DE SIMULATION OBLIGATOIRE (Charles : « on n'est plus en mode simulation ») : les locaux, les plans, les sections et les besoins
    // vivent sans elle ; seul ce qui lit l'horaire d'Hyperplanning (contrôler, placer, retoucher, valider, statistiques) l'attend.
    const lus = [chargerLocaux(), appel('besoins').then(r => { setBes(new Map(r.besoins.map(b => [b.cle, b]))); setUes(r.ues || {}); setRs(r); })];
    if (simulationId || jeton) {
      lus.push(appel('horaire').then(setH));
      appel('pertes').then(setPertes).catch(() => setPertes({ reglage: null }));
    }
    Promise.all(lus).catch(e => setErreur(e.message));
  }, [simulationId, jeton]);   // eslint-disable-line react-hooks/exhaustive-deps

  // LES EFFECTIFS : les inscrits que compose la simulation, puis ce qu'il en reste à la date de chaque séance.
  const inscrits = useMemo(() => effectifsParLigne(donnees), [donnees]);
  const effectifs = useMemo(() => (h ? effectifsAvecPertes(inscrits, h, donnees, reglage) : inscrits), [inscrits, h, donnees, reglage]);
  const formations = useMemo(() => formationsParLigne(donnees), [donnees]);
  const defauts = useMemo(() => (h && loc ? controler(h, loc.locaux, bes, effectifs, presents) : []), [h, loc, bes, effectifs, presents]);
  const avecHoraire = !!(simulationId || jeton);
  const ecriture = h ? !!h.ecriture : !pub && !!loc;   // sans horaire, lire les locaux suppose déjà le droit de les gérer
  const valide = h?.etat?.etat === 'valide';
  const incomplets = (loc?.locaux || []).filter(x => x.dans_horaire && x.places == null).length;
  const seancesEnDefaut = new Set(defauts.filter(d => d.problemes.some(p => p.code !== 'inconnu')).map(d => d.l.k)).size;
  const actifs = (h?.changements || []).filter(c => !c.retire_le).length;
  const aRanger = useMemo(() => {
    if (!h) return 0;
    const vus = new Set();
    for (const l of h.lignes) if (l.ri != null && !l.p) String(l.dip || '').split(',').map(x => x.trim()).filter(Boolean).forEach(x => vus.add(x));
    return [...vus].filter(x => !rs.rattachements?.[x.toLowerCase().replace(/\s+/g, ' ')] && /[a-z]{3,}/i.test(x) && !/^(gr|groupe)\b/i.test(x)).length;
  }, [h, rs.rattachements]);
  const sallesARapprocher = (loc?.locaux || []).filter(x => x.dans_horaire && !x.rapproche_le && !x.hors_campus).length;

  // LE RAIL : les parties visibles pour cette porte, leurs rubriques sous la partie ouverte, puis les actions de la vue.
  // Le lien « accès complet » : les examens comme dans Lucie, et une vue pour imprimer leurs pièces (pas d'Éditions hors de Lucie).
  // CE QUE CHAQUE PORTE OUVRE : Lucie tout ; le lien de l'ASBL l'entrée, les salles et les besoins, l'horaire, Regarder ; le lien
  // « accès complet » les examens en plus, avec leur impression (pas d'Éditions hors de Lucie).
  // L'ACCÈS PERSONNEL modifie tout le module mais ne valide pas : l'étape « Valider et sortir » reste à la direction et au secrétariat.
  const parties = PARTIES.filter(p => !pub || !p.examens || complet).filter(p => !(personnel && p.cle === 'valider'))
    .map(p => ({ ...p, vues: p.vues.filter(([, , , q]) => (q === 'lucie' ? !pub : q === 'imprimer' ? complet : q === 'examens' ? !pub || complet : true)) }))
    .filter(p => p.vues.length);
  const exSim = complet ? ID_LIEN : simulationId, exJeton = complet ? null : jeton;
  const partie = PARTIE_DE[vue] || parties[0].cle;
  const compte = { sections: aRanger, salles: incomplets + (pub ? 0 : sallesARapprocher), controler: seancesEnDefaut, valider: actifs };
  const libelle = (v, l) => (compte[v] ? `${l} · ${compte[v]}` : l);
  const sections = [{ items: parties.map((p, k) => ({
    key: `p-${p.cle}`, numero: k + 1, label: p.libelle, icon: p.icone, actif: partie === p.cle,
    onClick: () => aller(p.vues[0][0]),
    sous: partie === p.cle && p.vues.length > 1 ? p.vues.map(([v, l, ic]) => ({ key: `v-${v}`, label: libelle(v, l), icon: ic, actif: vue === v, onClick: () => aller(v) })) : undefined,
  })) }];
  const onglet = v => { const l = (ONGLETS[v] || []).filter(([, , q]) => q !== 'lucie' || !pub); return l.find(([o]) => o === onglets[v])?.[0] || l[0]?.[0]; };
  const barreOnglets = v => { const l = (ONGLETS[v] || []).filter(([, , q]) => q !== 'lucie' || !pub); return l.length > 1 && (
    <div className="flex items-center gap-1 border-b overflow-x-auto" style={{ borderColor: 'var(--cp-filet, #DCE2EA)' }} role="tablist">
      {l.map(([o, t]) => <button key={o} type="button" role="tab" aria-selected={onglet(v) === o} className={onglet(v) === o ? 'onglet-page onglet-page-actif' : 'onglet-page'}
        onClick={() => setOnglets(x => ({ ...x, [v]: o }))}>{t}</button>)}
    </div>); };
  const telecharger = async () => {
    setErreur(null);
    try {
      const r = await fetch(pub ? `${B}/public/${encodeURIComponent(jeton || '')}/horaire.xlsx` : `${B}/${simulationId}/horaire.xlsx`,
        { headers: pub ? (code ? { 'X-Code-Acces': code } : {}) : authHeaders() });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Le fichier n’est pas sorti.');
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'Horaire_campus_changements.xlsx'; a.click();
    } catch (e) { setErreur(e.message); }
  };
  const actions = [
    ...(!pub && simulationId ? [{ key: 'acces', label: 'Donner un accès', icon: IconShare, onClick: () => aller('acces') }] : []),
    ...(ecriture && vue === 'salles' ? [
      { key: 'ajouter-local', label: 'Ajouter un local', icon: IconPlus, onClick: () => { aller('registre'); demander2('ajouter-local'); } },
      { key: 'importer-locaux', label: 'Importer des locaux', icon: IconUpload, onClick: () => { aller('registre'); demander2('importer-locaux'); } }] : []),
    ...(ecriture && vue === 'cours' ? [{ key: 'importer-besoins', label: 'Importer des besoins', icon: IconUpload, onClick: () => demander2('importer-besoins') }] : []),
    ...(h && partie === 'horaire' && !personnel ? [
      { key: 'valider-lot', label: valide ? 'Rouvrir l’horaire' : `Valider l’horaire${actifs ? ` (${actifs})` : ''}`, icon: valide ? IconLockOpen : IconLock, onClick: () => aller('valider') },
      { key: 'fichier-hp', label: 'Fichier pour Hyperplanning', icon: IconFileSpreadsheet, couleur: 'var(--menu-accent)', onClick: telecharger }] : []),
  ];

  const majHoraire = j => { if (j.horaire) setH(x => ({ ...j.horaire, ecriture: x?.ecriture ?? j.horaire.ecriture })); if (j.donnees) onDonnees?.(j.donnees); };
  // Le titre de la vue reprend le numéro du rail (« 2.3 Placer ») ; une vue hors des parties de cette porte n'a pas de numéro.
  const titreVueCalc = parties.flatMap((p, k) => p.vues.map(([v, l], i) => [v, p.vues.length > 1 ? `${k + 1}.${i + 1} ${l}` : `${k + 1} ${l}`])).find(([v]) => v === vue)?.[1];
  const titreVue = titreVueCalc;
  /* LE NUMÉRO DE LA VUE À CÔTÉ DU TITRE DE LA PAGE (Charles, 14/12) quand la page le reçoit ; sinon il reste en intertitre. */
  useEffect(() => { onTitreVue?.(titreVue || null); }, [titreVue]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <RailLateral icon={ICONE_AXE.locauxCampus} titre="Horaires et logistique" sousTitre="IIP · HELB · ASBL" sections={sections}
        actions={actions} impression={pub ? null : 'etudiants'} />
      {/* LE CHEMIN EN SIX ÉTAPES, en tête : le rail garde les écrans de l'étape ouverte. */}
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto"><TrainEtapes etapes={parties.map((p, k) => ({ cle: p.cle, libelle: p.libelle, numero: k + 1 }))} choisie={partie}
        onChoisir={c => aller(parties.find(p => p.cle === c).vues[0][0])} />
        <button type="button" className="bouton bouton-compact flex-none" title="Revoir le tutoriel de cette étape" onClick={() => setTuto(n => n + 1)}>Tutoriel</button></div>
      <TutorielEtape cle={`logistique.${partie}`} relancer={tuto} bulles={(TUTO[partie] || []).map(([cible, titre, texte]) => ({ cible, titre, texte }))} />
      <div data-tuto="contenu" className="space-y-4">
      {titreVue && !onTitreVue && vue !== 'plans' && <div className="intertitre !m-0">{titreVue}</div>}
      {erreur && vue !== 'periode' && <Encadre etat="corriger">{erreur}</Encadre>}
      {vue === 'periode' && etapePeriode}
      {vue !== 'periode' && !erreur && (avecHoraire ? !h : !loc) && <p className="text-sm text-slate-500">Chargement…</p>}
      {!avecHoraire && loc && AVEC_HORAIRE.has(vue) && <Encadre etat="neutre">
        Cette partie lit l’horaire d’Hyperplanning (qui occupe quelle salle, quand). Il n’est pas encore déposé : déposez son export dans « La période » (étape 1). Les locaux, les plans, les sections et les besoins des cours se règlent sans lui.</Encadre>}
      {/* 0 OÙ EN EST LA PÉRIODE */}
      {vue === 'accueil' && <AccueilLocaux h={h} loc={loc} donnees={donnees} avecHoraire={avecHoraire} pub={pub} parties={parties} aller={aller}
        chiffres={{ seancesEnDefaut, actifs, valide, aRanger, incomplets, sallesARapprocher: pub ? 0 : sallesARapprocher }} />}
      {/* 1 PRÉPARER */}
      {loc && vue === 'sections' && <EtapeCours seulementEditeur h={h || { lignes: [] }} sansHoraire={!h} ues={ues} rs={rs} setRs={setRs} formations={formations} bes={bes} setBes={setBes} effectifs={inscrits} attendus={effectifs} presents={presents} ecriture={ecriture} appel={appel} setErreur={setErreur} types={loc.types} />}
      {vue === 'salles' && barreOnglets('salles')}
      {loc && vue === 'salles' && onglet('salles') === 'rapprocher' && <RapprocherSalles loc={loc} ecriture={ecriture} appel={appel} recharger={chargerLocaux} setErreur={setErreur} />}
      {vue === 'acces' && !pub && <EtapeAcces simulationId={simulationId} />}
      {loc && vue === 'cours' && <EtapeCours h={h || { lignes: [] }} sansHoraire={!h} ues={ues} rs={rs} setRs={setRs} formations={formations} bes={bes} setBes={setBes} effectifs={inscrits} attendus={effectifs} presents={presents} ecriture={ecriture} appel={appel} setErreur={setErreur} types={loc.types}
        demandeImport={demande.cle === 'importer-besoins' ? demande.n : 0} versSections={() => aller('sections')} />}
      {/* 2 LES DISPONIBILITÉS */}
      {vue === 'dispos' && !pub && <DisponibilitesCampus />}
      {/* 3 L'HORAIRE DES COURS */}
      {vue === 'heures' && !pub && <ReglagesHoraireCampus />}
      {vue === 'proposer' && !pub && <PropositionHoraire />}
      {h && vue === 'classe' && <HoraireCampus key={`c${simulationId || jeton}`} simulationId={simulationId} jeton={jeton} code={code} donnees={donnees} onDonnees={onDonnees}
        horaire={h} onHoraire={setH} face="section" sansChoix />}
      {h && loc && vue === 'controler' && <EtapeControler defauts={defauts} presents={presents} donnees={donnees} simulationId={simulationId} allerA={aller} />}
      {h && loc && vue === 'placer' && <EtapePlacer h={h} loc={loc} bes={bes} effectifs={effectifs} presents={presents} defauts={defauts} ecriture={ecriture && !valide} valide={valide}
        poser={async l => { setErreur(null); try { majHoraire(await appel('horaire/changements', { method: 'POST', body: { changements: l } })); aller('valider'); } catch (e) { setErreur(e.message); } }} />}
      {h && vue === 'retoucher' && <HoraireCampus key={`h${simulationId || jeton}-${salleAgenda || ''}`} salle={salleAgenda} simulationId={simulationId} jeton={jeton} code={code} donnees={donnees} onDonnees={onDonnees}
        horaire={h} onHoraire={setH} face={faceH} onFace={setFaceH} />}
      {h && vue === 'valider' && <HoraireCampus key={`v${simulationId || jeton}`} simulationId={simulationId} jeton={jeton} code={code} donnees={donnees} onDonnees={onDonnees}
        horaire={h} onHoraire={setH} face="changements" />}
      {/* 3 LES EXAMENS */}
      {vue === 'configurer' && barreOnglets('configurer')}
      {vue === 'configurer' && <ConfigurerExamens key={`k${simulationId || jeton}${onglet('configurer')}`} donnees={donnees} simulationId={exSim} onDonnees={onDonnees} face={onglet('configurer') === 'composer' ? 'composer' : 'epreuves'} />}
      {vue === 'janvier' && (donnees?.examens ? <SessionJanvier key={simulationId || jeton} donnees={donnees} simulationId={exSim} />
        : <Encadre etat="neutre"><div className="flex items-center gap-3 flex-wrap"><span className="flex-1 min-w-[16rem]">L’horaire des examens n’est pas encore déposé pour cette période.{pub ? ' Demandez-le à la direction de l’IIP.' : ''}</span>
            {!pub && simulationId && <DepotExamens simulationId={simulationId} />}</div></Encadre>)}
      {vue === 'gestion' && <GestionExamens key={simulationId || jeton} donnees={donnees} simulationId={exSim} />}
      {vue === 'surveillants' && barreOnglets('surveillants')}
      {vue === 'surveillants' && onglet('surveillants') === 'mesure' && <HoraireSurMesure key={`m${simulationId || jeton}`} donnees={donnees} simulationId={exSim} jeton={exJeton} code={code} onDonnees={onDonnees} />}
      {vue === 'surveillants' && onglet('surveillants') === 'personnes' && <PersonnesExamens key={`p${simulationId}`} donnees={donnees} simulationId={exSim} onDonnees={onDonnees} />}
      {vue === 'surveillants' && onglet('surveillants') === 'charge' && <ChargeExamens key={`c${simulationId}`} donnees={donnees} simulationId={exSim} />}
      {vue === 'simuler' && <SimulerSession key={`s${simulationId || jeton}`} donnees={donnees} simulationId={exSim} onDonnees={onDonnees} />}
      {vue === 'imprimer' && complet && <ImpressionSalles simulationInitiale={ID_LIEN} familleInitiale="examens" />}
      {vue === 'exvalider' && <ValiderExamens donnees={donnees} simulationId={exSim} onDonnees={onDonnees} aller={aller} />}
      {/* 4 REGARDER */}
      {['maintenant', 'stats'].includes(vue) && barreOnglets(vue)}
      {loc && (vue === 'salles' ? onglet('salles') === 'registre' : vue === 'maintenant') && <EtapeLocaux key={vue === 'salles' ? 'registre' : onglet('maintenant')} vueRail={vue === 'salles' ? 'registre' : onglet('maintenant')} titreVue={onTitreVue ? null : titreVue} versAgenda={h ? versAgenda : null} donnees={donnees} loc={loc} ecriture={ecriture} appel={appel} recharger={chargerLocaux} setErreur={setErreur}
        demande={['ajouter-local', 'importer-locaux'].includes(demande.cle) ? demande : null} />}
      {h && vue === 'stats' && onglet('stats') === 'occupation' && <StatsSalles donnees={donnees} />}
      {h && loc && vue === 'stats' && onglet('stats') === 'perdues' && <VuePlacesPerdues h={h} loc={loc} bes={bes} effectifs={effectifs} inscrits={inscrits} donnees={donnees} reglage={reglage} />}
      {h && vue === 'stats' && onglet('stats') === 'bilan' && <VueBilanPertes h={h} donnees={donnees} inscrits={inscrits} reglage={reglage} versReglage={pub ? null : () => aller('pertes')} />}
      {h && vue === 'stats' && onglet('stats') === 'impact' && <ImpactQ1 donnees={donnees} integre />}
      {vue === 'stats' && onglet('stats') === 'pertes' && <EtapePertes pertes={pertes} reglage={reglage} donnees={donnees} h={h} inscrits={inscrits} ecriture={!pub && ecriture}
        enregistrer={async r => { setErreur(null); try { setPertes(await appel('pertes', { method: 'PUT', body: r })); return true; } catch (e) { setErreur(e.message); return false; } }} />}
      </div>
    </div>
  );
}

/* ─── 0. Où en est la période ───
   L'ENTRÉE DU MODULE (maquette validée le 17/12/2026) : l'état de l'horaire des cours, de la session d'examens et des locaux, ce qui reste à
   faire (chaque ligne mène à son écran) et les alertes. Rien ne se calcule ici qui ne se calcule déjà ailleurs ; une ligne dont l'écran
   n'est pas ouvert à cette porte n'est pas proposée. */
const S = n => (n > 1 ? 's' : '');
function AccueilLocaux({ h, loc, donnees, avecHoraire, pub, parties, aller, chiffres }) {
  const { seancesEnDefaut, actifs, valide, aRanger, incomplets, sallesARapprocher } = chiffres;
  const ouvertes = new Set(parties.flatMap(p => p.vues.map(([v]) => v)));
  const ex = donnees?.examens;
  const sess = useMemo(() => { if (!ex) return null; try { const P = proposerSessionJanvier(donnees); return { c: chiffresSession(donnees, P) }; } catch { return null; } }, [donnees]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sansSurv = ex ? ex.lignes.filter(l => l.nature === 'ecrit' && !nomsSurveillants(l).length).length : 0;
  const exValide = ex?.statut === 'valide';
  const nbLocaux = (loc?.locaux || []).length, dansHoraire = (loc?.locaux || []).filter(x => x.dans_horaire).length;
  const afaire = [
    !avecHoraire && { v: 'periode', t: 'Déposer l’horaire d’Hyperplanning', d: 'sans lui, l’horaire des cours et les statistiques attendent' },
    aRanger > 0 && { v: 'sections', t: 'Rattacher les formations', d: `${aRanger} formation${S(aRanger)} de l’export sans section` },
    sallesARapprocher > 0 && { v: 'salles', o: 'rapprocher', t: 'Rapprocher les salles', d: `${sallesARapprocher} salle${S(sallesARapprocher)} de l’horaire à rapprocher du registre` },
    incomplets > 0 && { v: 'salles', o: 'registre', t: 'Compléter les places', d: `${incomplets} local${incomplets > 1 ? 'aux' : ''} de l’horaire sans nombre de places` },
    seancesEnDefaut > 0 && { v: 'controler', t: 'Corriger l’horaire des cours', d: `${seancesEnDefaut} séance${S(seancesEnDefaut)} en défaut (places, type, équipement)` },
    h && actifs > 0 && !valide && { v: 'valider', t: 'Valider l’horaire des cours', d: `${actifs} changement${S(actifs)} posé${S(actifs)}, pas encore validé${S(actifs)}` },
    !ex && { v: 'janvier', t: 'Déposer l’horaire des examens', d: 'la session de janvier n’est pas encore là' },
    sess?.c.sansPlace > 0 && { v: 'gestion', t: 'Loger les examens', d: `${sess.c.sansPlace} activité${S(sess.c.sansPlace)} sans local suffisant` },
    sansSurv > 0 && { v: 'surveillants', o: 'mesure', t: 'Couvrir les surveillances', d: `${sansSurv} écrit${S(sansSurv)} sans surveillant nommé` },
    ex && !exValide && { v: 'exvalider', t: 'Valider la session', d: 'une fois les locaux et les surveillants posés' },
  ].filter(x => x && ouvertes.has(x.v));
  const alertes = sess ? [
    sess.c.conflits > 0 && { etat: 'corriger', t: 'Deux examens dans un même local', d: `${sess.c.conflits} activité${S(sess.c.conflits)} en conflit` },
    sess.c.hors > 0 && { etat: 'surveiller', t: 'Hors de la liste des locaux', d: `${sess.c.hors} activité${S(sess.c.hors)} à loger ailleurs` },
    sess.c.inconnus > 0 && { etat: 'surveiller', t: 'Effectifs inconnus', d: `${sess.c.inconnus} écrit${S(sess.c.inconnus)} sans nombre d’étudiants` },
  ].filter(Boolean) : [];
  const ouvrir = x => aller(x.o || x.v);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <TuileEtat etat={!avecHoraire ? 'neutre' : valide ? 'reussi' : seancesEnDefaut ? 'surveiller' : 'disponible'} libelle="L’horaire des cours"
          valeur={!avecHoraire ? 'Pas déposé' : valide ? 'Validé' : 'En cours'} precision={avecHoraire ? `${seancesEnDefaut} séances en défaut · ${actifs} changements` : 'déposez l’export d’Hyperplanning'}
          onClick={ouvertes.has('controler') && avecHoraire ? () => aller('controler') : undefined} />
        {ouvertes.has('janvier') && <TuileEtat etat={!ex ? 'neutre' : exValide ? 'reussi' : 'surveiller'} libelle="Les examens"
          valeur={!ex ? 'Pas déposé' : exValide ? 'Validée' : 'En préparation'} precision={sess ? `${sess.c.ecrits} écrits · ${sess.c.etudiants} étudiants à asseoir` : ex ? `${ex.lignes.length} lignes` : 'pas d’horaire des examens'}
          onClick={() => aller(ex && !exValide ? 'exvalider' : 'janvier')} />}
        <TuileEtat etat="neutre" libelle="Les locaux" valeur={String(nbLocaux)} precision={`${dansHoraire} dans l’horaire · ${incomplets} sans places`}
          onClick={() => aller('maintenant')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <div className="carte">
          <EnteteCarte titre="À faire maintenant" sous={afaire.length ? 'Dans l’ordre du travail ; chaque ligne ouvre son écran.' : 'Rien n’attend.'} />
          {afaire.length > 0 && <ol className="divide-y">{afaire.map((x, i) => (
            <li key={x.t}><button type="button" className="w-full text-left px-4 py-2.5 flex items-start gap-3 hover:bg-slate-50" onClick={() => ouvrir(x)}>
              <span className="w-5 flex-none font-bold" style={{ color: 'var(--c-principal, #16406A)' }}>{i + 1}</span>
              <span className="flex-1 min-w-0"><b>{x.t}</b><span className="block text-second text-slate-500">{x.d}</span></span>
              <IconChevronRight size={16} className="flex-none mt-1 text-slate-400" aria-hidden="true" /></button></li>))}</ol>}
        </div>
        <div className="carte">
          <EnteteCarte titre="Alertes" sous={alertes.length ? 'De la session d’examens.' : 'Aucune.'} />
          {alertes.length > 0 && <ul className="px-4 py-2 space-y-2">{alertes.map(x => (
            <li key={x.t} className="flex items-start gap-2"><PastilleEtat etat={x.etat}>{x.etat === 'corriger' ? 'À corriger' : 'À surveiller'}</PastilleEtat>
              <span><b>{x.t}</b> — {x.d}</span></li>))}</ul>}
        </div>
      </div>
      {pub && <p className="text-second text-slate-500">Ce lien ouvre : {parties.filter(p => p.cle !== 'accueil').map(p => p.libelle).join(', ')}.</p>}
    </div>);
}

/* ─── 3.5 Valider la session d'examens ───
   La même validation que « La session » (gelée ensuite ; rouvrir demande un motif, direction), au bout du parcours des examens, avec ce
   qui reste ouvert juste au-dessus. */
function ValiderExamens({ donnees, simulationId, onDonnees, aller }) {
  const [err, setErr] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const ex = donnees?.examens;
  const c = useMemo(() => { if (!ex) return null; try { return chiffresSession(donnees, proposerSessionJanvier(donnees)); } catch { return null; } }, [donnees]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!ex) return <Encadre etat="neutre">L’horaire des examens n’est pas encore déposé pour cette période.</Encadre>;
  const sansSurv = ex.lignes.filter(l => l.nature === 'ecrit' && !nomsSurveillants(l).length).length;
  const valide = ex.statut === 'valide';
  const api = async (url, corps) => {
    setErr(null); setEnvoi(true);
    try {
      const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/${url}`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      onDonnees?.({ ...donnees, examens: { ...ex, statut: j.statut, valide_par: j.valide_par, valide_le: j.valide_le, retouches: j.retouches ?? ex.retouches } });
    } catch (e) { setErr(e.message); } finally { setEnvoi(false); }
  };
  const rouvrir = async () => {
    const motif = await saisir({ message: 'Pourquoi rouvrir la session ? Le motif reste au journal.', indice: 'par exemple : une épreuve a changé de jour' });
    if (motif) api('rouvrir', { motif });
  };
  const restes = [
    c?.sansPlace > 0 && [`${c.sansPlace} activité${S(c.sansPlace)} sans local suffisant`, 'gestion'],
    c?.conflits > 0 && [`${c.conflits} activité${S(c.conflits)} en conflit de local`, 'gestion'],
    sansSurv > 0 && [`${sansSurv} écrit${S(sansSurv)} sans surveillant nommé`, 'mesure'],
    c?.inconnus > 0 && [`${c.inconnus} écrit${S(c.inconnus)} sans nombre d’étudiants`, 'janvier'],
  ].filter(Boolean);
  return (
    <div className="carte max-w-3xl">
      <EnteteCarte titre="Valider la session" sous={valide ? 'Gelée : plus de retouche des locaux ni des surveillants.' : 'Une fois validée, la session est gelée ; la rouvrir demande un motif.'}>
        {valide ? <PastilleEtat etat="reussi">Validée</PastilleEtat> : <PastilleEtat etat="neutre">Brouillon</PastilleEtat>}
      </EnteteCarte>
      <div className="px-4 py-3 space-y-3">
        {valide ? <p>Validée par <b>{ex.valide_par}</b>{ex.valide_le ? ` le ${new Date(ex.valide_le).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels' })}` : ''}.</p>
          : restes.length ? <><p>Ce qui reste ouvert :</p><ul className="space-y-1">{restes.map(([t, v]) => <li key={t} className="flex items-center gap-2">
              <PastilleEtat etat="surveiller">À voir</PastilleEtat><span className="flex-1">{t}</span>
              <button type="button" className="bouton controle" onClick={() => aller(v)}>Ouvrir</button></li>)}</ul>
            <p className="text-second text-slate-500">On peut valider quand même : ce qui reste ouvert se voit ensuite sur la session.</p></>
            : <p>Tout est posé : locaux, effectifs et surveillants.</p>}
        <div className="flex gap-2">{valide
          ? <button type="button" className="bouton controle" disabled={envoi} onClick={rouvrir}>Rouvrir (direction)</button>
          : <button type="button" className="bouton bouton-fort controle" disabled={envoi} onClick={() => api('valider', {})}>Valider la session</button>}</div>
        {err && <Encadre etat="corriger">{err}</Encadre>}
      </div>
    </div>);
}

/* ─── 2. Les locaux du campus ─── */
/** UN LOCAL AJOUTÉ À LA MAIN : un local que ni Hyperplanning ni Lucie ne connaissent encore (une salle louée, un local rénové). Son nom
 *  doit être celui qu'Hyperplanning lui donnera, pour qu'on le retrouve dans l'horaire. */
function FenetreLocal({ types, existants, poser, onFermer }) {
  const [f, setF] = useState({ nom: '', batiment: '', etage: '', places: '', type: '', equipements: '', pmr: 0, note: '' });
  const [err, setErr] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const m = (k, v) => setF(x => ({ ...x, [k]: v }));
  const nom = f.nom.trim();
  const doublon = nom && existants.some(e => e.toLowerCase() === nom.toLowerCase());
  const pret = nom && !doublon && f.places !== '' && Number(f.places) > 0;
  const valider = async () => {
    setErr(null); setEnvoi(true);
    try { await poser({ ...f, nom, places: Number(f.places), actif: 1 }); } catch (e) { setErr(e.message); } finally { setEnvoi(false); }
  };
  const champ = 'controle w-full';
  return (
    <Fenetre icone={IconBuilding} titre="Ajouter un local" onFermer={onFermer}
      pied={<div className="flex items-center gap-3 w-full">
        <span className="min-w-0 text-second text-slate-500">{doublon ? 'Ce local existe déjà : corrigez-le dans la liste.' : !nom ? 'Le nom est demandé.' : !pret ? 'Le nombre de places est demandé.' : ''}</span>
        <button type="button" className="bouton ml-auto" onClick={onFermer}>Annuler</button>
        <button type="button" className="bouton bouton-fort" disabled={!pret || envoi} onClick={valider}>Ajouter</button></div>}>
      <div className="grid grid-cols-2 gap-3 text-second">
        <label className="col-span-2">Nom du local, tel qu’Hyperplanning l’écrit
          <input className={champ} autoFocus value={f.nom} onChange={e => m('nom', e.target.value)} placeholder="ex. P2 212a Classe" /></label>
        <label>Bâtiment<input className={champ} value={f.batiment} onChange={e => m('batiment', e.target.value)} placeholder="P, R, Tc…" /></label>
        <label>Étage<input className={champ} value={f.etage} onChange={e => m('etage', e.target.value)} /></label>
        <label>Places<input className={champ} inputMode="numeric" value={f.places} onChange={e => m('places', e.target.value.replace(/\D/g, ''))} /></label>
        <label>Type de local
          <select className={champ} value={f.type} onChange={e => m('type', e.target.value)}>
            <option value="">—</option>{(types || []).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="col-span-2">Équipements<input className={champ} value={f.equipements} onChange={e => m('equipements', e.target.value)} placeholder="projecteur, PC, lits…" /></label>
        <label className="col-span-2 flex items-center gap-2"><input type="checkbox" checked={!!f.pmr} onChange={e => m('pmr', e.target.checked ? 1 : 0)} /> Accessible aux personnes à mobilité réduite</label>
        <label className="col-span-2">Remarque<input className={champ} value={f.note} onChange={e => m('note', e.target.value)} /></label>
      </div>
      {err && <p className="mt-3 text-second" style={{ color: 'var(--c-refuse)' }}>{err}</p>}
    </Fenetre>);
}

const ORDRE_BAT = ['P', 'R', 'Tc', 'HUB'];
const NOM_BAT = { P: 'Bâtiment P', R: 'Bâtiment R', Tc: 'Wybran (Tc)', HUB: 'HUB' };
const BATIMENTS_CAMPUS = ['P', 'Nile', 'N', 'R', 'Tc'];
const COUL_NIV = ['#6B7A90', '#E8A20C', '#05B7E6', '#19537E', '#3E7D5E', '#B45309', '#9D4A38', '#6B46C1', '#0E7490', '#7A5C2E'];
const couleurNiveau = n => (n === '—' ? '#9AA5B5' : COUL_NIV[Number(n) % COUL_NIV.length]);
/** Le bâtiment et le niveau d'un local : la fiche d'abord (bâtiment, étage), sinon son nom (« P2 210 », « P2.210 », « Tc. 103 », le Nile au P2,
 *  l'auditoire Wybran de l'hôpital au HUB). */
function placeDuLocal(x) {
  const n = String(x.nom || '').trim();
  let bat = String(x.batiment || '').trim(), niv = String(x.etage ?? '').trim();
  const m = /^([PR])\s*(\d)[\s.]/i.exec(n) || /^([PR])(\d)$/i.exec(n);
  const tc = /^Tc\.?\s*(\d)/i.exec(n);
  const hub = /h[ôo]pital|auditoire\s+wybran/i.test(n);   // l'auditoire Wybran est à l'hôpital (HUB), pas au bâtiment Wybran
  if (!bat) bat = m ? m[1].toUpperCase() : hub ? 'HUB' : tc || /wybran/i.test(n) ? 'Tc' : /^nile/i.test(n) ? 'P' : /^hub/i.test(n) ? 'HUB' : '';
  if (!niv) niv = m ? m[2] : tc ? tc[1] : /^nile/i.test(n) ? '2' : !hub && /wybran/i.test(n) ? '1' : '';
  if (/^tc$/i.test(bat)) bat = 'Tc';
  return { bat: bat || 'Autres', niv: niv || '—' };
}

/* LA FACE QUE CHOISIT LE RAIL : 3.1 le registre (la liste en arbre), 3.2 les plans (plans, élévation, 3D), 3.3 ce qui est libre maintenant. */
const FACE_DU_RAIL = { registre: 'liste', plans: 'plans', libre: 'plat' };
function EtapeLocaux({ vueRail = 'libre', titreVue = null, demande = null, versAgenda, donnees, loc, ecriture, appel, recharger, setErreur }) {
  const [face, setFace] = useState(FACE_DU_RAIL[vueRail] || 'plat');
  useEffect(() => { setFace(FACE_DU_RAIL[vueRail] || 'plat'); }, [vueRail]);
  const [filtre, setFiltre] = useState(() => (loc.locaux.some(x => x.dans_horaire) ? 'horaire' : 'tous'));
  const [q, setQ] = useState('');
  const [cible, setCible] = useState(null);
  const fichier = useRef(null);
  const [nouveau, setNouveau] = useState(false);
  const liste = loc.locaux.filter(x => (filtre === 'tous' || (filtre === 'horaire' ? x.dans_horaire : (x.dans_horaire && x.places == null)))
    && (!q.trim() || `${x.nom} ${x.equipements}`.toLowerCase().includes(q.trim().toLowerCase())));
  // L'ARBRE (Charles : « comme dans Attributions ») : bâtiment → niveau (badge carré de couleur) → locaux. P2.210 = bâtiment P, niveau 2.
  const [fermes, setFermes] = useState(() => new Set());
  const plier = k => setFermes(f0 => { const n = new Set(f0); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const ferme = k => !q.trim() && fermes.has(k);
  const arbre = useMemo(() => {
    const g = new Map();
    for (const x of liste) {
      const { bat, niv } = placeDuLocal(x);
      const b = g.get(bat) || g.set(bat, new Map()).get(bat);
      (b.get(niv) || b.set(niv, []).get(niv)).push(x);
    }
    /* UN NIVEAU SANS LOCAL RESTE UN NIVEAU (Charles, 15/12/2026, bâtiment R : « il manque le 2 ») : entre le plus bas et le plus haut
       niveau d'un bâtiment, un niveau vide paraît quand même — on y glisse un local. */
    for (const m of g.values()) {
      const ns = [...m.keys()].filter(n => /^\d+$/.test(n)).map(Number);
      if (ns.length > 1) for (let n = Math.min(...ns) + 1; n < Math.max(...ns); n++) if (!m.has(String(n))) m.set(String(n), []);
    }
    const rangB = b => { const i = ORDRE_BAT.indexOf(b); return i < 0 ? (b === 'Autres' ? 99 : 50) : i; };
    return [...g.entries()].sort((a, b) => rangB(a[0]) - rangB(b[0]) || a[0].localeCompare(b[0], 'fr'))
      .map(([b, m]) => [b, [...m.entries()].sort((x, y) => (x[0] === '—') - (y[0] === '—') || Number(x[0]) - Number(y[0]))
        .map(([n, l]) => [n, l.sort((u, v) => u.nom.localeCompare(v.nom, 'fr', { numeric: true }))])]);
  }, [liste]);
  // LES ACTIONS DU RAIL (« Ajouter un local », « Importer des locaux ») arrivent ici par un compteur.
  useEffect(() => {
    if (!demande?.n || !ecriture) return;
    if (demande.cle === 'ajouter-local') setNouveau(true);
    if (demande.cle === 'importer-locaux') fichier.current?.click();
  }, [demande?.n]);   // eslint-disable-line react-hooks/exhaustive-deps
  const importer = async f => {
    if (!f) return; setErreur(null);
    try {
      const fichierB64 = await enBase64(f);
      const s = await appel('locaux/import', { method: 'POST', body: { fichier: fichierB64, ecrire: false } });
      if (!(await demander(`${s.lus} locaux lus (colonnes : ${s.colonnes.join(', ')}).${s.rapproches?.length ? ` ${s.rapproches.length} rangés sous leur nom d’Hyperplanning (${s.rapproches.slice(0, 4).map(x => `${x.fichier} → ${x.nom}`).join(' ; ')}${s.rapproches.length > 4 ? '…' : ''}).` : ''}${s.refuses.length ? ` Écartés : ${s.refuses.slice(0, 5).join(' ; ')}.` : ''} Les enregistrer ? Une colonne absente du fichier garde ce qui était là.`))) return;
      await appel('locaux/import', { method: 'POST', body: { fichier: fichierB64 } });
      await recharger();
    } catch (e) { setErreur(e.message); }
  };
  return (
    <div className="space-y-3">
      <div className={`flex items-center gap-2 flex-nowrap overflow-x-auto ${face === 'liste' || nouveau ? '' : 'hidden'}`}>
        {/* 3.2 : trois façons de dessiner les locaux. Le registre et ce qui est libre sont leurs propres rubriques du rail ;
            « Rapprocher les salles » est passé dans la Configuration (1.3). */}
        {face === 'liste' && <>
        <div className="segments flex-none" role="group" aria-label="Quels locaux">
          {[['horaire', 'Dans l’horaire'], ['completer', 'Sans places'], ['tous', 'Tous']].map(([v, l]) => <button key={v} type="button" aria-pressed={filtre === v} onClick={() => setFiltre(v)}>{l}</button>)}
        </div>
        <input className="controle w-64" placeholder="Chercher un local, un équipement…" value={q} onChange={e => setQ(e.target.value)} aria-label="Chercher un local" /></>}
        <span className="flex-1" />
        {/* « Ajouter un local » et « Importer des locaux » sont au rail ; le champ de fichier reste ici, caché. */}
        {ecriture && <input ref={fichier} type="file" accept=".xlsx,.csv" className="hidden" onChange={e => { importer(e.target.files?.[0]); e.target.value = ''; }} />}
        {nouveau && <FenetreLocal types={loc.types} existants={loc.locaux.map(x => x.nom)} onFermer={() => setNouveau(false)}
          poser={async c => { await appel('locaux', { method: 'PUT', body: c }); await recharger(); setFiltre('tous'); setQ(c.nom); setNouveau(false); }} />}
      </div>
      {['plat', 'plans', 'elevation', '3d'].includes(face) && <PlansCampus D={donnees} locaux={loc.locaux} onAgenda={versAgenda} vue={face} onVue={setFace}
        devant={vueRail === 'plans' ? <>{titreVue && <span className="intertitre !m-0 flex-none">{titreVue}</span>}<div className="segments flex-none" role="group" aria-label="Dessiner les locaux">
          {[['plans', 'Plans'], ['elevation', 'Élévation'], ['3d', '3D']].map(([v, t]) => <button key={v} type="button" aria-pressed={face === v} onClick={() => setFace(v)}>{t}</button>)}
        </div></> : null}
        onRenommer={ecriture ? async (code, c) => { try { await appel('locaux/plan', { method: 'PUT', body: { code: codeLocal(code), ...c } }); await recharger(); return true; } catch (e) { setErreur(e.message); return false; } } : null} />}
      {face === 'liste' && <div className="carte">
        <EnteteCarte titre={<>{`Les locaux (${liste.length})`} <BulleAide titre="Comment lire">Une ligne par local, au nom qu’Hyperplanning lui donne, avec ce que Lucie sait déjà (Organisation → Locaux : places, type, équipements). Une case vide ici est vide dans Lucie aussi : la remplir une fois suffit. Un local sans places ne reçoit personne dans la proposition. Chaque case s’enregistre en la quittant.</BulleAide></>} />
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th>Local</Th><Th>Bâtiment</Th><Th>Niveau</Th><Th align="droite">Places</Th><Th>Type</Th><Th>Équipements</Th><Th>PMR</Th><Th>Actif</Th></TableauEntete>
          <tbody>
            {!liste.length && <TableauVide colonnes={8}>Aucun local ici.</TableauVide>}
            {arbre.map(([bat, niveaux]) => {
              /* TIRER UN LOCAL (Charles, 14/12 : « un système de flèches à tirer pour déplacer ») : on saisit la poignée d'un local et on le
                 lâche sur un bâtiment (il garde son niveau) ou sur un niveau (bâtiment et niveau). */
              const deposer = (ev, b, n) => {
                ev.preventDefault(); setCible(null);
                let x; try { x = JSON.parse(ev.dataTransfer.getData('application/x-lucie-local')); } catch { return; }
                if (!x) return;
                const c = { ...x, batiment: b === 'Autres' ? '' : b, ...(n != null ? { etage: n === '—' ? '' : n } : {}) };
                appel('locaux', { method: 'PUT', body: c }).then(recharger).catch(e => setErreur(e.message));
              };
              const survol = (ev, k) => { if (!ecriture || !ev.dataTransfer.types.includes('application/x-lucie-local')) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; if (cible !== k) setCible(k); };
              const nb = niveaux.reduce((t2, [, l]) => t2 + l.length, 0), pl = niveaux.reduce((t2, [, l]) => t2 + l.reduce((u, x) => u + (Number(x.places) || 0), 0), 0);
              return [
                <TrGroupe key={`b-${bat}`} className="cursor-pointer" onClick={() => plier(bat)}
                  onDragOver={ev => survol(ev, bat)} onDragLeave={() => setCible(null)} onDrop={ev => deposer(ev, bat, null)}
                  style={cible === bat ? { outline: '2px dashed var(--c-principal)', outlineOffset: -2 } : undefined}>
                  <td colSpan={8} className="px-3 py-2">
                    <span className="inline-flex items-center gap-2.5">
                      {ferme(bat) ? <IconChevronRight size={15} /> : <IconChevronDown size={15} />}
                      <span className="inline-grid place-items-center min-w-[34px] h-[34px] px-1.5 rounded-champ text-white font-extrabold" style={{ background: 'var(--c-principal)' }}>{bat}</span>
                      <b>{NOM_BAT[bat] || (bat === 'Autres' ? 'À ranger (bâtiment inconnu)' : `Bâtiment ${bat}`)}</b>
                      <span className="text-slate-500 font-normal">· {niveaux.length} niveau{niveaux.length > 1 ? 'x' : ''} · {nb} {nb > 1 ? 'locaux' : 'local'} · {pl} places</span></span></td>
                </TrGroupe>,
                ...(ferme(bat) ? [] : niveaux.flatMap(([niv, l]) => {
                  const k = `${bat}|${niv}`;
                  return [
                    <tr key={`n-${k}`} className="cursor-pointer hover:bg-slate-50" onClick={() => plier(k)}
                      onDragOver={ev => survol(ev, k)} onDragLeave={() => setCible(null)} onDrop={ev => deposer(ev, bat, niv)}
                      style={cible === k ? { outline: '2px dashed var(--c-principal)', outlineOffset: -2, background: 'color-mix(in srgb, var(--c-principal) 6%, white)' } : undefined}>
                      <td colSpan={8} className="py-1.5 pr-3 relative" style={{ paddingLeft: 52 }}>
                        <span aria-hidden className="absolute" style={{ left: 28, top: 0, bottom: '50%', borderLeft: '2px solid rgb(var(--gris-200))', borderBottom: '2px solid rgb(var(--gris-200))', width: 16, borderBottomLeftRadius: 6 }} />
                        <span className="inline-flex items-center gap-2">
                          <span className="inline-grid place-items-center w-7 h-7 rounded text-white font-extrabold text-second" style={{ background: couleurNiveau(niv) }}>{niv === '—' ? '?' : niv}</span>
                          <b>{niv === '—' ? 'Niveau inconnu' : niv === '0' ? 'Rez-de-chaussée' : `Niveau ${niv}`}</b>
                          <span className="text-slate-500">{!l.length ? <>· aucun local ici{ecriture ? ' — glissez-y un local par sa poignée' : ''}</> : <>· {l.length} {l.length > 1 ? 'locaux' : 'local'} · {l.reduce((u, x) => u + (Number(x.places) || 0), 0)} places{l.some(x => x.places == null && x.dans_horaire) ? ` · ${l.filter(x => x.places == null && x.dans_horaire).length} sans places` : ''}</>}</span>
                          {ferme(k) ? <IconChevronRight size={14} className="text-slate-400" /> : <IconChevronDown size={14} className="text-slate-400" />}</span></td>
                    </tr>,
                    ...(ferme(k) ? [] : l.map((x, i) => <LigneLocal key={x.nom} x={x} arbre niv={niv} bat={bat} dernier={i === l.length - 1} types={loc.types} ecriture={ecriture}
                      poser={async c => { try { await appel('locaux', { method: 'PUT', body: c }); await recharger(); } catch (e) { setErreur(e.message); } }} />)),
                  ];
                })),
              ];
            })}
          </tbody>
        </Tableau>
      </div>}
      {face === 'liste' && <p className="text-mention text-slate-500">Importer : un classeur ou un CSV avec au moins une colonne « Nom » (ou Local, Salle) ; les autres sont reconnues à leur intitulé — Bâtiment, Étage, Places, Type, Équipements, PMR, Note.</p>}
    </div>
  );
}
function LigneLocal({ x, types, ecriture, poser, arbre = false, dernier = false, niv = null, bat = null }) {
  const [f, setF] = useState(x);
  useEffect(() => setF(x), [x]);
  const garder = (k, v) => { const n = { ...f, [k]: v }; setF(n); if (String(x[k] ?? '') !== String(v ?? '')) poser(n); };
  const champ = (k, w, attrs = {}) => <input className="controle h-7 text-second" style={{ width: w }} disabled={!ecriture} value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })} onBlur={e => garder(k, e.target.value)} aria-label={k} {...attrs} />;
  const manque = f.places == null || f.places === '';
  // Le niveau et le bâtiment lus, à défaut de valeur posée : ceux du groupe où l'arbre range le local.
  const etage = f.etage !== '' && f.etage != null ? String(f.etage) : niv && niv !== '—' ? String(niv) : '';
  const batiment = f.batiment || (bat && bat !== 'Autres' ? bat : '');
  return (
    <Tr>
      <Td className="whitespace-nowrap font-semibold relative" style={arbre ? { paddingLeft: 88 } : undefined}>
        {arbre && <>
          {/* Le même lien gris que du bâtiment au niveau : un coude arrondi, sans flèche ; le trait continue vers le local suivant. */}
          <span aria-hidden className="absolute" style={{ left: 66, top: 0, height: '50%', width: 16, borderLeft: '2px solid rgb(var(--gris-200))', borderBottom: '2px solid rgb(var(--gris-200))', borderBottomLeftRadius: 6 }} />
          {!dernier && <span aria-hidden className="absolute" style={{ left: 66, top: '50%', bottom: 0, borderLeft: '2px solid rgb(var(--gris-200))' }} />}</>}
        {ecriture && arbre && <span draggable title="Tirer ce local sur un bâtiment ou un niveau pour le déplacer" aria-label="Déplacer ce local"
          onDragStart={ev => { ev.dataTransfer.setData('application/x-lucie-local', JSON.stringify(f)); ev.dataTransfer.effectAllowed = 'move'; }}
          className="absolute inline-grid place-items-center text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing" style={{ left: 40, top: '50%', transform: 'translateY(-50%)' }}><IconGripVertical size={16} /></span>}
        <span title="Le nom d'Hyperplanning : il relie le local aux lignes de l'horaire et ne se change pas ici.">{x.nom}</span>{!x.fiche && <span className="ml-1 text-mention text-slate-400" title={x.lucie ? `Repris de la fiche « ${x.lucie} » de Lucie` : 'Ni fiche ici ni dans Organisation → Locaux'}>{x.lucie ? '(Lucie)' : '(inconnu de Lucie)'}</span>}</Td>
      {/* TOUT SE MODIFIE SUR LA LIGNE (Charles, 14/12) : bâtiment et niveau aussi. Le NOM reste celui d'Hyperplanning : c'est lui qui relie
          le local aux lignes de l'horaire. */}
      <Td><input className="controle h-7 text-second font-bold" style={{ width: 52 }} disabled={!ecriture} value={f.batiment || batiment} placeholder="?"
        onChange={e => setF({ ...f, batiment: e.target.value })} onBlur={e => { const v = e.target.value.trim(); if (v !== String(x.batiment || batiment)) garder('batiment', v); }} aria-label="bâtiment" /></Td>
      <Td><input className="controle h-7 text-second font-bold tabular-nums" style={{ width: 44 }} disabled={!ecriture} inputMode="numeric" value={f.etage === '' || f.etage == null ? etage : f.etage} placeholder="?"
        onChange={e => setF({ ...f, etage: e.target.value })} onBlur={e => { const v = e.target.value.trim(); if (v !== String(x.etage === '' || x.etage == null ? etage : x.etage)) garder('etage', v); }} aria-label="niveau" /></Td>
      <Td align="droite"><input className="controle h-7 text-second text-right" style={{ width: 72, borderColor: manque && x.dans_horaire ? 'var(--c-attente)' : undefined }} disabled={!ecriture} inputMode="numeric"
        value={f.places ?? ''} onChange={e => setF({ ...f, places: e.target.value })} onBlur={e => garder('places', e.target.value)} aria-label="places" /></Td>
      <Td><select className="controle h-7 text-second" disabled={!ecriture} value={f.type || ''} onChange={e => garder('type', e.target.value)} aria-label="type">
        <option value="">—</option>{types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Td>
      <Td>{champ('equipements', 200, { placeholder: 'projecteur, PC…' })}</Td>
      <Td><input type="checkbox" disabled={!ecriture} checked={!!f.pmr} onChange={e => garder('pmr', e.target.checked ? 1 : 0)} aria-label="PMR" /></Td>
      <Td><input type="checkbox" disabled={!ecriture} checked={f.actif !== false} onChange={e => garder('actif', e.target.checked)} aria-label="actif" /></Td>
    </Tr>);
}

/* ─── 3. Les cours : places et besoins pédagogiques ─── */
/** L'ÉDITEUR VISUEL DES RATTACHEMENTS (Charles, 13 décembre 2026 : « ERGO BA, ERGO B2, je dois les glisser dans Ergothérapie »). À
 *  gauche, chaque formation telle que l'export l'écrit ; à droite, les sections. On glisse une formation sur sa section (ou on la touche,
 *  puis on touche la section : au doigt, le glisser n'existe pas). Un rattachement l'emporte sur la lecture des sigles ; × le retire. */
// Le petit menu d'un type (en tête de sa colonne) : renommer, retirer.
function MenuType({ t, geste }) {
  return (<>
    <button type="button" className="text-mention text-slate-500 underline" onClick={async () => { const a = await saisir(`Nouveau nom du type « ${t} »`); if (a?.trim()) geste({ quoi: 'type', renommer: t, a: a.trim() }); }}>renommer</button>
    <button type="button" className="text-mention text-slate-500 underline" onClick={async () => { if (await demander(`Retirer le type « ${t} » ? Ses sections passent « sans type ».`)) geste({ quoi: 'type', retirer: t }); }}>retirer</button></>);
}

function EditeurRattachements({ cours, ues, rs, setRs, appel, setErreur, onFermer }) {
  const ratt = rs.rattachements || {}, meta = rs.sections || {};
  const [choisies, setChoisies] = useState(() => new Set());
  const [tuiles, setTuiles] = useState(() => new Set());   // sections cochées pour une fusion à plusieurs
  const [voir, setVoir] = useState('a_ranger');
  const [menu, setMenu] = useState(null);                    // la section dont le menu ⋯ est ouvert
  const [posMenu, setPosMenu] = useState({ x: 0, y: 0 });
  const [edition, setEdition] = useState(null);              // la section dont le nom se modifie (double-clic)
  const [ecartes, setEcartes] = useState(() => new Set());   // doublons proposés que l'on a écartés
  const sans = s => s.replace(/ · (IIP|HELB|ASBL)$/, '');
  const formations = useMemo(() => {
    const m = new Map();
    for (const c of cours) {
      const br = formationsBrutes(c.dip);
      for (const b of br) {
        const k = normF(b);
        const f = m.get(k) || m.set(k, { k, libelle: b, n: 0, auto: null }).get(k); f.n++;
        // La lecture automatique d'une formation : celle d'un cours qui n'a qu'elle (le nom en clair que compose la simulation).
        if (br.length === 1 && !f.auto) f.auto = sans(rangement(c, ues, {})[0].sec);
      }
    }
    for (const f of m.values()) {
      f.posee = ratt[f.k] || null;
      if (!f.auto) f.auto = sans(rangement({ mat: '', dip: f.libelle, form: '' }, {}, {})[0].sec);
      f.sec = f.posee || f.auto;
    }
    return [...m.values()].sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr', { numeric: true }));
  }, [cours, ratt, ues]);
  const officielles = rs.lucie || [];
  const deLucie = n => officielles.some(o => [o.code, o.libelle].some(x => x && x.toLowerCase() === n.toLowerCase()));
  const sections = useMemo(() => {
    const s0 = new Set();
    formations.forEach(f => { if (!/^À rapprocher/.test(f.sec)) s0.add(f.sec); });
    Object.keys(meta).forEach(n => s0.add(n));
    Object.values(ues).forEach(u => { if (u.s) s0.add(u.s); });
    return [...s0].sort((a, b) => a.localeCompare(b, 'fr'));
  }, [formations, ues, meta]);
  const deLaSection = sec => formations.filter(f => f.sec === sec);
  const aRanger = f => !f.posee && (/^À rapprocher/.test(f.auto) || f.auto.toLowerCase() === f.libelle.toLowerCase());
  const visibles = formations.filter(f => voir === 'toutes' || (voir === 'posees' ? !!f.posee : aRanger(f)));

  // UN GESTE, une requête ; la réponse est l'état complet (rattachements, sections, types, annulables).
  const geste = async corps => {
    try { const r = await appel('formations', { method: 'PUT', body: corps }); setRs(x => ({ ...x, ...r })); setChoisies(new Set()); setTuiles(new Set()); setMenu(null); setEdition(null); return true; }
    catch (e) { setErreur(e.message); return false; }
  };
  const rattacher = (libelles, section) => libelles.length && geste({ quoi: 'rattacher', libelles, section });
  const fusionner = (sources, dest) => {
    const src = sources.filter(x => x !== dest);
    if (!src.length || !dest) return;
    return geste({ quoi: 'fusionner', sources: src, dest, libelles: formations.filter(f => src.includes(f.sec)).map(f => f.libelle) });
  };
  const renommer = (ancien, nouveau) => {
    const n = String(nouveau || '').trim();
    if (!n || n === ancien) { setEdition(null); return; }
    if (sections.includes(n) && n !== ancien) return fusionner([ancien], n);
    return geste({ quoi: 'renommer', ancien, nouveau: n, libelles: deLaSection(ancien).map(f => f.libelle) });
  };
  const regler = (nom, v) => geste({ quoi: 'section', nom, ...v });
  const deposer = async section => {
    let sec = section;
    if (sec === '+') { sec = await saisir('Le nom de la section (ex. Ergothérapie)'); if (!sec?.trim()) return; }
    rattacher([...choisies].map(k => formations.find(f => f.k === k)?.libelle).filter(Boolean), sec.trim());
  };
  // Créer des sections dans un type : un nom, ou plusieurs séparés par « ; » (ex. les spécialisations de la HELB d'un coup).
  // Avec des formations choisies : une seule section, qui les reçoit.
  const creerSections = async type => {
    const t = type === '—' ? '' : type;
    if (choisies.size) {
      const sec = (await saisir(`Le nom de la section qui reçoit les ${choisies.size} formation(s)${t ? ` (type « ${t} »)` : ''}`))?.trim(); if (!sec) return;
      const libs = [...choisies].map(k => formations.find(f => f.k === k)?.libelle).filter(Boolean);
      if (await geste({ quoi: 'rattacher', libelles: libs, section: sec }) && t) await geste({ quoi: 'sections', noms: [sec], type: t });
      return;
    }
    const r = await saisir(`Le nom de la nouvelle section${t ? ` (type « ${t} »)` : ''} — plusieurs à la fois : séparez-les par « ; »`);
    const noms = [...new Set(String(r || '').split(/[;\n]/).map(x => x.trim()).filter(Boolean))];
    if (noms.length) geste({ quoi: 'sections', noms, type: t });
  };
  const basculer = k => setChoisies(x => { const n = new Set(x); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const cocher = sec => setTuiles(x => { const n = new Set(x); if (n.has(sec)) n.delete(sec); else n.add(sec); return n; });

  // LES DOUBLONS PROBABLES (« Soin de plaie » / « Soins de plaies », « Atnup » / « ATNUP ») : même nom sans casse, accents, pluriels ni
  // petits mots, ou à une ou deux lettres près. Proposés ; c'est la personne qui fusionne, en choisissant le nom qui reste.
  const doublons = useMemo(() => {
    const cle = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ')
      .filter(m => m && !['de', 'des', 'du', 'la', 'le', 'les', 'en', 'et', 'l', 'd'].includes(m)).map(m => m.replace(/(s|x)$/, '')).join(' ');
    const dist = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      return d[a.length][b.length]; };
    const r = [];
    for (let i = 0; i < sections.length; i++) for (let j = i + 1; j < sections.length; j++) {
      const a = sections[i], b = sections[j], ka = cle(a), kb = cle(b);
      if (!ka || !kb) continue;
      if (ka === kb || (Math.min(ka.length, kb.length) >= 6 && dist(ka, kb) <= 2)) if (!ecartes.has(`${a}|${b}`)) r.push([a, b]);
    }
    return r;
  }, [sections, ecartes]);

  // TIRER UN TRAIT À LA SOURIS : formation ↔ section = rattacher ; section → section = fusionner ; section → type = classer.
  const [trait, setTrait] = useState(null);
  const cible = (x, y) => { const el = document.elementFromPoint(x, y)?.closest('[data-lien-f],[data-lien-s],[data-lien-t]');
    return el ? (el.dataset.lienF ? { t: 'f', id: el.dataset.lienF } : el.dataset.lienS ? { t: 's', id: el.dataset.lienS } : { t: 't', id: el.dataset.lienT }) : null; };
  const lier = async (a, b) => {
    if (!a || !b || (a.t === b.t && a.id === b.id)) return;
    const groupe = id => (tuiles.has(id) ? [...tuiles].filter(x => sections.includes(x)) : [id]);
    if (a.t === 's' && b.t === 't') return a.id === '+' ? null : geste({ quoi: 'sections', noms: groupe(a.id), type: b.id === '—' ? '' : b.id });
    if (a.t === 'f' && b.t === 'f') { setErreur('Un trait relie une formation à une section, ou deux sections.'); return; }
    if (a.t === 't' || b.t === 't') { setErreur('Un type reçoit une section, pas une formation.'); return; }
    if (a.t === 's' && b.t === 's') {
      if (a.id === '+') return;
      let dest = b.id;
      if (dest === '+') { dest = await saisir(`Le nouveau nom de « ${a.id} »`); if (!dest?.trim()) return; return renommer(a.id, dest.trim()); }
      const src = groupe(a.id).filter(x => x !== dest);
      if (!(await demander(`Fusionner ${src.map(x => `« ${x} »`).join(', ')} dans « ${dest} » ?`))) return;
      return fusionner(src, dest);
    }
    const f = a.t === 'f' ? a.id : b.id, sec = a.t === 's' ? a.id : b.id;
    const l = choisies.has(f) ? [...choisies] : [f];
    let s2 = sec;
    if (s2 === '+') { s2 = await saisir('Le nom de la section (ex. Ergothérapie)'); if (!s2?.trim()) return; }
    rattacher(l.map(k => formations.find(x => x.k === k)?.libelle).filter(Boolean), s2.trim());
  };
  const appui = (src, e) => {
    if (e.button !== 0 || e.target.closest('[data-sans-trait]')) return;
    const x0 = e.clientX, y0 = e.clientY; let tire = false;
    const bouge = ev => {
      if (!tire && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      // Pendant le trait, le texte ne se sélectionne pas (il se surlignait au passage).
      if (!tire) { document.body.style.userSelect = 'none'; window.getSelection()?.removeAllRanges(); }
      tire = true; ev.preventDefault();
      setTrait({ x0, y0, x: ev.clientX, y: ev.clientY, sur: cible(ev.clientX, ev.clientY) });
    };
    const fin = ev => {
      window.removeEventListener('pointermove', bouge); window.removeEventListener('pointerup', fin);
      document.body.style.userSelect = '';
      if (!tire) return;
      setTrait(null); window.getSelection()?.removeAllRanges();
      const t = cible(ev.clientX, ev.clientY);
      const arret = c => { c.stopPropagation(); c.preventDefault(); window.removeEventListener('click', arret, true); };
      window.addEventListener('click', arret, true); setTimeout(() => window.removeEventListener('click', arret, true), 0);
      lier(src, t);
    };
    window.addEventListener('pointermove', bouge); window.addEventListener('pointerup', fin);
  };
  const vise = (t, id) => trait?.sur && trait.sur.t === t && trait.sur.id === id;
  const bord = actif => ({ borderColor: actif ? 'var(--c-principal)' : 'rgb(var(--gris-200))', background: actif ? 'color-mix(in srgb, var(--c-principal) 8%, white)' : 'white' });

  const listeNoms = <datalist id="noms-sections">{[...new Set([...officielles.map(o => o.libelle || o.code), ...sections])].filter(Boolean).map(n => <option key={n} value={n} />)}</datalist>;
  const tuile = sec => {
    const fs = formations.filter(f => f.posee === sec), m = meta[sec] || {}, nb = deLaSection(sec).length;
    return (
      <div key={sec} data-lien-s={sec} onPointerDown={e => appui({ t: 's', id: sec }, e)} onClick={() => choisies.size && deposer(sec)}
        className="relative rounded-carte border px-3 py-2 min-h-[3rem] cursor-pointer select-none touch-none" style={bord(vise('s', sec) || tuiles.has(sec))}>
        <div className="flex items-start gap-2">
          <input type="checkbox" data-sans-trait className="mt-1" checked={tuiles.has(sec)} onChange={() => cocher(sec)} onClick={e => e.stopPropagation()} aria-label={`Choisir ${sec} pour une fusion`} />
          {edition === sec
            ? <input data-sans-trait autoFocus list="noms-sections" className="controle h-8 flex-1" defaultValue={sec} onClick={e => e.stopPropagation()}
                onKeyDown={e => { if (e.key === 'Enter') renommer(sec, e.currentTarget.value); if (e.key === 'Escape') setEdition(null); }} onBlur={e => renommer(sec, e.currentTarget.value)} />
            : <span className="flex-1 font-semibold text-[rgb(var(--gris-900))]" onDoubleClick={e => { e.stopPropagation(); setEdition(sec); }} title="Double-clic pour renommer">{sec}</span>}
          {m.etab && <PastilleEtat etat="neutre">{m.etab}</PastilleEtat>}
          {deLucie(sec) && <span className="text-mention text-slate-400" title="Nom d’une section de Lucie">Lucie</span>}
          <button type="button" data-sans-trait aria-label={`Menu de ${sec}`} className="px-1 text-slate-500 hover:text-slate-800" onClick={e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setPosMenu({ x: Math.max(8, Math.min(r.right - 288, window.innerWidth - 296)), y: Math.min(r.bottom + 4, window.innerHeight - 380) }); setMenu(menu === sec ? null : sec); }}>⋯</button>
        </div>
        <div className="text-mention text-slate-500 mt-0.5">{nb} formation{nb > 1 ? 's' : ''}{fs.length ? ` · ${fs.length} rattachée${fs.length > 1 ? 's' : ''} à la main` : ''}</div>
        {fs.length > 0 && <div className="flex flex-wrap gap-1 mt-1">
          {fs.map(f => (
            <span key={f.k} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-champ text-mention" style={{ background: 'color-mix(in srgb, var(--c-principal) 10%, white)' }}>
              {f.libelle}<button type="button" data-sans-trait aria-label={`Retirer ${f.libelle}`} onClick={e => { e.stopPropagation(); rattacher([f.libelle], ''); }}>×</button></span>))}
        </div>}
        {menu === sec && (
          <div data-sans-trait onClick={e => e.stopPropagation()} className="fixed z-[70] w-72 bg-white border rounded-carte shadow-flottant p-3 space-y-2.5 text-second cursor-default" style={{ borderColor: 'rgb(var(--gris-200))', left: posMenu.x, top: posMenu.y }}>
            <label className="block">Renommer
              <input className="controle h-8 w-full" list="noms-sections" defaultValue={sec} onKeyDown={e => { if (e.key === 'Enter') renommer(sec, e.currentTarget.value); }} onBlur={e => e.currentTarget.value !== sec && renommer(sec, e.currentTarget.value)} /></label>
            <label className="block">Fusionner avec…
              <select className="controle h-8 w-full" value="" onChange={async e => { const d = e.target.value; if (d && (await demander(`Fusionner « ${sec} » dans « ${d} » ?`))) fusionner([sec], d); }}>
                <option value="">— choisir la section qui reste —</option>{sections.filter(x => x !== sec).map(x => <option key={x} value={x}>{x}</option>)}</select></label>
            <div>Établissement
              <div className="segments mt-1" role="group">{['IIP', 'HELB', 'ASBL', ''].map(v => <button key={v || 'aucun'} type="button" aria-pressed={(m.etab || '') === v} onClick={() => regler(sec, { etab: v })}>{v || 'Auto'}</button>)}</div></div>
            <label className="block">Type
              <select className="controle h-8 w-full" value={m.type || ''} onChange={async e => { let t = e.target.value; if (t === '+') { t = await saisir('Le nom du type (ex. Bacheliers)'); if (!t?.trim()) return; } regler(sec, { type: t }); }}>
                <option value="">— sans type —</option>{(rs.types || []).map(t => <option key={t} value={t}>{t}</option>)}<option value="+">+ Nouveau type…</option></select></label>
            <div className="flex gap-2 pt-1">
              <button type="button" className="bouton" disabled={!fs.length} onClick={() => rattacher(fs.map(f => f.libelle), '')}>Vider les rattachements</button>
              <button type="button" className="bouton ml-auto" onClick={() => setMenu(null)}>Fermer</button></div>
          </div>)}
      </div>);
  };
  // Les tuiles rangées par type (Bacheliers, BES…) ; un type reçoit une section par un trait tiré sur son titre.
  const parType = useMemo(() => {
    const g = new Map((rs.types || []).map(t => [t, []])); g.set('—', []);
    sections.forEach(sec => { const t = meta[sec]?.type; (g.get(t && g.has(t) ? t : '—')).push(sec); });
    return [...g.entries()];
  }, [sections, meta, rs.types]);
  const [nomFusion, setNomFusion] = useState('');
  const cochees = [...tuiles].filter(x => sections.includes(x));

  return (
    <div className="carte">
      {listeNoms}
      <EnteteCarte titre={<>Rattacher les formations de l’export à leur section <BulleAide titre="Comment faire">Cliquez plusieurs formations ou cochez plusieurs sections pour agir sur toutes d’un coup (une barre propose les actions ; un trait tiré de l’une vaut pour toutes). Tirez un trait à la souris : d’une formation vers sa section (ou l’inverse) ; d’une section vers une autre pour les fusionner ; d’une section vers le titre d’un type pour la classer. Double-clic sur un nom pour le renommer ; ⋯ pour renommer, fusionner, choisir l’établissement et le type. Cochez plusieurs sections pour les fusionner d’un coup. « Annuler » défait le dernier geste.</BulleAide></>}>
        <button type="button" className="bouton" disabled={!rs.annulables} title={rs.dernier ? `Annuler : ${rs.dernier}` : 'Rien à annuler'} onClick={() => geste({ quoi: 'annuler' })}>↶ Annuler{rs.annulables ? ` (${rs.annulables})` : ''}</button>
        {onFermer && <button type="button" className="bouton" onClick={onFermer}>Fermer</button>}
      </EnteteCarte>
      {doublons.length > 0 && (
        <div className="mx-4 mt-3 rounded-carte border px-3 py-2" style={{ borderColor: 'var(--c-attente)' }}>
          <div className="font-semibold mb-1">{doublons.length} doublon{doublons.length > 1 ? 's' : ''} probable{doublons.length > 1 ? 's' : ''} : lequel garder ?</div>
          <div className="space-y-1">
            {doublons.slice(0, 12).map(([a, b]) => (
              <div key={`${a}|${b}`} className="flex flex-wrap items-center gap-2 text-second">
                <span>« {a} » et « {b} »</span>
                <button type="button" className="bouton" onClick={() => fusionner([b], a)}>Garder « {a} »</button>
                <button type="button" className="bouton" onClick={() => fusionner([a], b)}>Garder « {b} »</button>
                <button type="button" className="text-slate-500 underline" onClick={() => setEcartes(x => new Set(x).add(`${a}|${b}`))}>Ce n’est pas un doublon</button>
              </div>))}
          </div>
        </div>)}
      {cochees.length >= 1 && (
        // PLUSIEURS SECTIONS COCHÉES : les classer, fixer leur établissement, les fusionner — ou tirer un trait de l'une d'elles, il vaut pour toutes.
        <div className="mx-4 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-carte border px-3 py-2" style={{ borderColor: 'var(--c-principal)' }}>
          <b>{cochees.length} section{cochees.length > 1 ? 's' : ''} cochée{cochees.length > 1 ? 's' : ''}</b>
          <label className="flex items-center gap-1.5">Classer dans
            <select className="controle h-8" value="" onChange={async e => { let t = e.target.value; if (!t) return; if (t === '+') { t = await saisir('Le nom du type (ex. Bacheliers)'); if (!t?.trim()) return; } geste({ quoi: 'sections', noms: cochees, type: t === '—' ? '' : t.trim() }); }}>
              <option value="">— un type —</option>{(rs.types || []).map(t => <option key={t} value={t}>{t}</option>)}<option value="—">Sans type</option><option value="+">+ Nouveau type…</option></select></label>
          <span className="flex items-center gap-1.5">Établissement
            <span className="segments" role="group">{['IIP', 'HELB', 'ASBL', ''].map(v => <button key={v || 'aucun'} type="button" onClick={() => geste({ quoi: 'sections', noms: cochees, etab: v })}>{v || 'Auto'}</button>)}</span></span>
          {cochees.length >= 2 && <span className="flex items-center gap-1.5">Fusionner en
            <input className="controle h-8 w-56" list="noms-sections" placeholder={cochees[0]} value={nomFusion} onChange={e => setNomFusion(e.target.value)} />
            <button type="button" className="bouton" onClick={async () => { const d = (nomFusion || cochees[0]).trim(); if (await demander(`Fusionner ${cochees.map(x => `« ${x} »`).join(', ')} en « ${d} » ?`)) { await fusionner(cochees, d); setNomFusion(''); } }}>Fusionner</button></span>}
          <button type="button" className="bouton ml-auto" onClick={() => setTuiles(new Set())}>Décocher</button>
        </div>)}
      {choisies.size >= 1 && (
        // PLUSIEURS FORMATIONS CHOISIES : les rattacher à une section, ou leur rendre la lecture automatique.
        <div className="mx-4 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-carte border px-3 py-2" style={{ borderColor: 'var(--c-principal)' }}>
          <b>{choisies.size} formation{choisies.size > 1 ? 's' : ''} choisie{choisies.size > 1 ? 's' : ''}</b>
          <label className="flex items-center gap-1.5">Rattacher à
            <select className="controle h-8" value="" onChange={e => { const v = e.target.value; if (v) deposer(v); }}>
              <option value="">— une section —</option>{sections.map(x => <option key={x} value={x}>{x}</option>)}<option value="+">+ Nouvelle section…</option></select></label>
          <button type="button" className="bouton" onClick={() => rattacher([...choisies].map(k => formations.find(f => f.k === k)?.libelle).filter(Boolean), '')}>Rendre à la lecture automatique</button>
          <button type="button" className="bouton ml-auto" onClick={() => setChoisies(new Set())}>Tout désélectionner</button>
        </div>)}
      {/* LES FORMATIONS : un bandeau en tête, qui ne montre que ce qui reste à ranger (ou, au choix, les rattachées, toutes). */}
      <div className="mx-4 mt-3 rounded-carte border border-dashed px-3 py-2" style={{ borderColor: visibles.length && voir === 'a_ranger' ? 'var(--c-attente)' : 'rgb(var(--gris-200))' }}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <b>{voir === 'a_ranger' ? (visibles.length ? `${visibles.length} formation${visibles.length > 1 ? 's' : ''} à ranger` : 'Toutes les formations ont leur section') : `${visibles.length} formation${visibles.length > 1 ? 's' : ''}`}</b>
          {visibles.length > 0 && <span className="text-second text-slate-500">touchez-les, puis une section (ou tirez un trait)</span>}
          <div className="segments ml-auto" role="group" aria-label="Quelles formations">
            {[['a_ranger', 'À ranger'], ['posees', 'Rattachées'], ['toutes', 'Toutes']].map(([v, l]) => <button key={v} type="button" aria-pressed={voir === v} onClick={() => setVoir(v)}>{l}</button>)}
          </div>
          {visibles.length > 1 && <button type="button" className="text-second text-slate-500 underline" onClick={() => setChoisies(new Set(visibles.map(f => f.k)))}>Tout choisir</button>}
        </div>
        {visibles.length > 0 && <div className="flex flex-wrap gap-1.5 mt-2 max-h-40 overflow-y-auto">
          {visibles.map(f => (
            <button key={f.k} type="button" data-lien-f={f.k} onPointerDown={e => appui({ t: 'f', id: f.k }, e)} onClick={() => basculer(f.k)}
              aria-pressed={choisies.has(f.k)} title={f.posee ? `Rattachée à ${f.posee}` : `Lue automatiquement : ${f.auto}`}
              className="px-2 py-1 rounded-champ border text-second cursor-crosshair select-none touch-none" style={bord(choisies.has(f.k) || vise('f', f.k))}>
              <b>{f.libelle}</b> <span className="text-slate-500">· {f.n} cours{f.posee ? ` · ${f.posee}` : ` · ${f.auto}`}</span>
            </button>))}
        </div>}
      </div>
      {/* UNE COLONNE PAR TYPE, côte à côte : rien à remonter. Une colonne reçoit les sections cochées d'un clic, ou un trait. */}
      <div className="flex gap-3 p-4 overflow-x-auto items-start">
        {parType.map(([t, secs]) => (
          <section key={t} data-lien-t={t} onClick={e => { if (cochees.length && !e.target.closest('[data-lien-s],button,input,select')) geste({ quoi: 'sections', noms: cochees, type: t === '—' ? '' : t }); }}
            className={`flex-1 min-w-[15rem] rounded-carte p-2 space-y-2 min-h-[8rem] select-none ${cochees.length ? 'cursor-copy' : ''}`}
            style={{ background: 'rgb(var(--gris-50))', outline: vise('t', t) || cochees.length ? '2px dashed var(--c-principal)' : undefined, outlineOffset: -2 }}>
            <div className="flex items-center gap-2 px-1">
              <span className="intertitre !m-0 flex-1 truncate" title={t === '—' ? 'Sans type' : t}>{t === '—' ? 'Sans type' : t}</span>
              <span className="text-mention text-slate-500">{secs.length}</span>
              {t !== '—' && <MenuType t={t} geste={geste} />}
            </div>
            {secs.map(tuile)}
            {/* NOUVELLES SECTIONS DANS CE TYPE : une ou plusieurs (séparées par « ; »), vides ou avec les formations choisies. */}
            <div data-lien-s={t === '—' ? '+' : undefined} onPointerDown={e => t === '—' && appui({ t: 's', id: '+' }, e)} onClick={e => { e.stopPropagation(); creerSections(t); }}
              className="rounded-carte border border-dashed px-3 py-2 cursor-pointer select-none touch-none text-slate-500 flex items-center gap-1" style={bord(t === '—' && vise('s', '+'))}>
              <IconPlus size={15} /> {choisies.size ? `Nouvelle section avec ${choisies.size} formation${choisies.size > 1 ? 's' : ''}` : 'Nouvelle section'}</div>
          </section>))}
        <button type="button" className="w-36 shrink-0 rounded-carte border border-dashed px-3 py-6 text-slate-500 flex items-center justify-center gap-1 self-stretch" style={{ borderColor: 'rgb(var(--gris-200))' }}
          onClick={async () => { const t = await saisir('Le nom du type (ex. Bacheliers, BES, Bacheliers de spécialisation, Formations CREA)'); if (t?.trim()) geste({ quoi: 'type', ajouter: t.trim() }); }}>
          <IconPlus size={15} /> Nouveau type</button>
      </div>
      {trait && <svg className="fixed inset-0 w-screen h-screen pointer-events-none z-[60]" aria-hidden>
        <defs><marker id="pointe-lien" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0L10,5L0,10z" style={{ fill: 'var(--c-principal)' }} /></marker></defs>
        <circle cx={trait.x0} cy={trait.y0} r="5" style={{ fill: 'var(--c-principal)' }} />
        <path d={`M${trait.x0},${trait.y0} C${(trait.x0 + trait.x) / 2},${trait.y0} ${(trait.x0 + trait.x) / 2},${trait.y} ${trait.x},${trait.y}`} fill="none"
          style={{ stroke: 'var(--c-principal)' }} strokeWidth="2.5" strokeDasharray={trait.sur ? undefined : '6 5'} markerEnd="url(#pointe-lien)" />
      </svg>}
    </div>);
}

/* 2.1 LES BESOINS DES COURS, et 1.2 LES SECTIONS (`seulementEditeur`) : le même calcul des cours, deux usages. `effectifs` = les inscrits,
   `attendus` = ce qu'il en reste à la date de la séance (pertes), qui fait la place proposée par défaut. */
function EtapeCours({ h, sansHoraire = false, seulementEditeur = false, ues, rs, setRs, formations, bes, setBes, effectifs, attendus = null, presents, ecriture, appel, setErreur, types, demandeImport = 0, versSections = null }) {
  const [q, setQ] = useState('');
  const [filtre, setFiltre] = useState('tous');
  const fichier = useRef(null);
  const cours = useMemo(() => {
    const m = new Map();
    for (const l of h.lignes) {
      if (l.ri == null || l.p || SANS_COURS.test(l.mat)) continue;
      const k = cleCours(l.mat, l.dip);
      const c = m.get(k) || m.set(k, { cle: k, mat: l.mat, dip: l.dip, form: formations.get(l.ri) || '', seances: 0, salles: new Set(), eff: null }).get(k);
      c.seances++; l.sal.forEach(s => c.salles.add(s));
      const e = effectifs.get(l.ri); if (e != null) c.eff = Math.max(c.eff || 0, e);
      const a = (attendus || effectifs).get(l.ri); if (a != null) c.att = Math.max(c.att || 0, a);
    }
    return [...m.values()].sort((a, b) => (a.dip || '').localeCompare(b.dip || '', 'fr') || a.mat.localeCompare(b.mat, 'fr'));
  }, [h, effectifs, attendus]);
  const t = q.trim().toLowerCase();
  const liste = cours.filter(c => (!t || `${c.mat} ${c.dip}`.toLowerCase().includes(t))
    && (filtre === 'tous' || (filtre === 'besoin' ? bes.has(c.cle) : c.eff == null && bes.get(c.cle)?.places == null)));
  // LES VOLETS : par section (la formation sans son bloc), puis par UE (le numéro qui ouvre l'intitulé) ou, sans numéro, par bloc.
  const [ouverts, setOuverts] = useState(() => new Set());
  const basculer = k => setOuverts(o => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const groupes = useMemo(() => {
    const g = new Map();
    for (const c of liste) {
      for (const { sec, kue, avec } of rangement(c, ues, rs.rattachements, rs.sections)) {
        const sg = g.get(sec) || g.set(sec, new Map()).get(sec);
        (sg.get(kue) || sg.set(kue, []).get(kue)).push({ ...c, avec });
      }
    }
    const rang = k => k.endsWith('IIP') ? 0 : k.endsWith('HELB') ? 1 : 2;
    return [...g.entries()].sort((a, b) => rang(a[0]) - rang(b[0]) || a[0].localeCompare(b[0], 'fr'))
      .map(([sec, m]) => [sec, [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true }))]);
  }, [liste, ues, rs]);
  const cherche = !!t;   // une recherche ouvre tout ce qu'elle trouve
  const ouvert = k => cherche || ouverts.has(k);
  const poser = async c => {
    try { await appel('besoins', { method: 'PUT', body: c }); setBes(m => new Map(m).set(cleCours(c.mat, c.dip), { ...c, cle: cleCours(c.mat, c.dip), places: c.places === '' ? null : c.places })); }
    catch (e) { setErreur(e.message); }
  };
  const importer = async f => {
    if (!f) return; setErreur(null);
    try {
      const fichierB64 = await enBase64(f);
      const s = await appel('besoins/import', { method: 'POST', body: { fichier: fichierB64, ecrire: false } });
      if (!(await demander(`${s.lus} cours lus (colonnes : ${s.colonnes.join(', ')}).${s.rapproches?.length ? ` ${s.rapproches.length} rangés sous leur nom d’Hyperplanning (${s.rapproches.slice(0, 4).map(x => `${x.fichier} → ${x.nom}`).join(' ; ')}${s.rapproches.length > 4 ? '…' : ''}).` : ''}${s.refuses.length ? ` Écartés : ${s.refuses.slice(0, 5).join(' ; ')}.` : ''} Les enregistrer ?`))) return;
      await appel('besoins/import', { method: 'POST', body: { fichier: fichierB64 } });
      const r = await appel('besoins'); setBes(new Map(r.besoins.map(b => [b.cle, b])));
    } catch (e) { setErreur(e.message); }
  };
  // « Importer des besoins » est au rail : la demande arrive par un compteur.
  useEffect(() => { if (demandeImport && ecriture) fichier.current?.click(); }, [demandeImport]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (seulementEditeur) return (
    <div className="space-y-3">
      {sansHoraire && <Encadre etat="neutre">L’horaire d’Hyperplanning n’est pas encore déposé : les formations à rattacher viennent de son export. Les sections et leurs types se préparent déjà.</Encadre>}
      <EditeurRattachements cours={cours} ues={ues} rs={rs} setRs={setRs} appel={appel} setErreur={setErreur} onFermer={null} />
    </div>);
  return (
    <div className="space-y-3">
      {sansHoraire && <Encadre etat="neutre">L’horaire d’Hyperplanning n’est pas encore déposé : les cours de l’horaire apparaîtront avec lui. Les sections, leurs rattachements et l’import des besoins fonctionnent déjà.</Encadre>}
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <div className="segments flex-none" role="group" aria-label="Quels cours">
          {[['tous', 'Tous'], ['besoin', 'Avec un besoin'], ['sans', 'Sans effectif']].map(([v, l]) => <button key={v} type="button" aria-pressed={filtre === v} onClick={() => setFiltre(v)}>{l}</button>)}
        </div>
        <input className="controle w-72" placeholder="Chercher un cours, une formation…" value={q} onChange={e => setQ(e.target.value)} aria-label="Chercher un cours" />
        <span className="flex-1" />
        {ecriture && <input ref={fichier} type="file" accept=".xlsx,.csv" className="hidden" onChange={e => { importer(e.target.files?.[0]); e.target.value = ''; }} />}
        {versSections && <button type="button" className="bouton controle flex-none" onClick={versSections} title="Rattacher les formations de l’export à leur section : Configuration, 1.2"><IconLink size={15} /> Les sections</button>}
      </div>
      <div className="carte">
        <EnteteCarte titre={<>{`Les cours de l’horaire (${liste.length})`} <BulleAide titre="Comment lire">{`Inscrits : ceux de l’IIP (Lucie, dispensés retirés) et de la HELB (fichier). « Places » remplace le calcul ; vide, Lucie propose les inscrits réduits des pertes à la date de la séance, puis ${Math.round(presents * 100)} % de présents (réglages : 1.4 Effectifs et pertes). Les besoins valent pour toutes les périodes ; chaque case s’enregistre en la quittant.`}</BulleAide></>} />
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th>Cours</Th><Th>Formation</Th><Th>Salle(s)</Th><Th align="droite">Inscrits</Th><Th align="droite">Places</Th><Th>Type de local</Th><Th>Équipements</Th><Th>Même salle</Th><Th>Bât.</Th><Th>PMR</Th></TableauEntete>
          <tbody>
            {!liste.length && <TableauVide colonnes={10}>Aucun cours ici.</TableauVide>}
            {groupes.map(([sec, ues2]) => {
              const n = ues2.reduce((t2, [, l]) => t2 + l.length, 0), nb = ues2.reduce((t2, [, l]) => t2 + l.filter(c => bes.has(c.cle)).length, 0);
              return [
                <TrGroupe key={`s-${sec}`} className="cursor-pointer" onClick={() => basculer(sec)}>
                  <td colSpan={10} className="px-3 py-2 font-semibold">{ouvert(sec) ? <IconChevronDown size={15} className="inline mr-1" /> : <IconChevronRight size={15} className="inline mr-1" />}{sec}
                    <span className="font-normal text-slate-500"> · {ues2.length} {(n => ues2.length > 1 ? n : n.replace(/s$/, ''))(ues2.every(([k]) => k.startsWith('UE')) ? 'UE' : ues2.every(([k]) => k.startsWith('Bloc')) ? 'blocs' : 'groupes')} · {n} cours{nb ? ` · ${nb} avec un besoin` : ''}</span></td>
                </TrGroupe>,
                ...(ouvert(sec) ? ues2.flatMap(([ue, l]) => {
                  const k = `${sec}|${ue}`;
                  return [
                    <tr key={`u-${k}`} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => basculer(k)}>
                      <td colSpan={10} className="pl-8 pr-3 py-1.5 text-sm">{ouvert(k) ? <IconChevronDown size={14} className="inline mr-1" /> : <IconChevronRight size={14} className="inline mr-1" />}<b>{ue}</b>
                        <span className="text-slate-500"> · {l.length} cours</span></td>
                    </tr>,
                    ...(ouvert(k) ? l.map(c => <LigneCours key={c.cle} c={c} b={bes.get(c.cle)} presents={presents} types={types} ecriture={ecriture} poser={poser} />) : []),
                  ];
                }) : []),
              ];
            })}
          </tbody>
        </Tableau>
      </div>
      <p className="text-mention text-slate-500">Importer : un classeur ou un CSV avec une colonne « Cours » (et Formation) ; puis, au choix, Places, Type, Équipements, Même salle, Bâtiment, PMR.</p>
    </div>
  );
}
function LigneCours({ c, b, presents, types, ecriture, poser }) {
  const vide = { places: '', type: '', equipements: '', meme_salle: 0, batiment: '', pmr: 0 };
  const [f, setF] = useState({ ...vide, ...(b || {}) });
  useEffect(() => setF({ ...vide, ...(b || {}) }), [b]);   // eslint-disable-line react-hooks/exhaustive-deps
  const garder = (k, v) => { const n = { ...f, [k]: v }; setF(n); if (String((b || vide)[k] ?? '') !== String(v ?? '')) poser({ ...n, mat: c.mat, dip: c.dip }); };
  return (
    <Tr>
      <Td className="max-w-[300px] truncate !pl-14" title={intitule(c.mat)}>
        {c.avec?.length > 0 && <span title={`Le même cours qu’en ${c.avec.join(', ')} : un besoin posé ici vaut aussi là-bas`} aria-label={`Cours commun avec ${c.avec.join(', ')}`}><IconLink size={14} className="inline mr-1.5 -mt-0.5" style={{ color: 'var(--c-disponible)' }} /></span>}
        {intitule(c.mat)}</Td>
      <Td className="whitespace-nowrap text-slate-500">{c.dip}</Td>
      <Td className="text-slate-500 max-w-[160px] truncate" title={[...c.salles].join(', ')}>{[...c.salles].join(', ')}</Td>
      <Td align="droite" className="tabular-nums">{c.eff ?? '—'}</Td>
      <Td align="droite"><input className="controle h-8 text-second text-right" style={{ width: 64 }} disabled={!ecriture} inputMode="numeric" placeholder={(c.att ?? c.eff) != null ? String(Math.round((c.att ?? c.eff) * presents)) : ''} title={c.eff != null ? `${c.eff} inscrits → ${Math.round(c.att ?? c.eff)} attendus à la date de la séance (pertes) × ${Math.round(presents * 100)} % de présents` : undefined}
        value={f.places ?? ''} onChange={e => setF({ ...f, places: e.target.value })} onBlur={e => garder('places', e.target.value)} aria-label="places" /></Td>
      <Td><select className="controle h-8 text-second" disabled={!ecriture} value={f.type || ''} onChange={e => garder('type', e.target.value)} aria-label="type de local">
        <option value="">indifférent</option>{types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Td>
      <Td><input className="controle h-8 text-second" style={{ width: 150 }} disabled={!ecriture} value={f.equipements || ''} placeholder="aucun" onChange={e => setF({ ...f, equipements: e.target.value })} onBlur={e => garder('equipements', e.target.value)} aria-label="équipements" /></Td>
      <Td><input type="checkbox" disabled={!ecriture} checked={!!f.meme_salle} onChange={e => garder('meme_salle', e.target.checked ? 1 : 0)} aria-label="même salle" /></Td>
      <Td><input className="controle h-8 text-second" style={{ width: 48 }} disabled={!ecriture} value={f.batiment || ''} onChange={e => setF({ ...f, batiment: e.target.value })} onBlur={e => garder('batiment', e.target.value)} aria-label="bâtiment" /></Td>
      <Td><input type="checkbox" disabled={!ecriture} checked={!!f.pmr} onChange={e => garder('pmr', e.target.checked ? 1 : 0)} aria-label="PMR" /></Td>
    </Tr>);
}

/* ─── 4. Contrôler ─── */
function EtapeControler({ defauts, presents, donnees, simulationId, allerA }) {
  const [vue, setVue] = useState('defauts');
  const [inconnus, setInconnus] = useState(false);
  const compte = code => new Set(defauts.filter(d => d.problemes.some(p => p.code === code)).map(d => d.l.k)).size;
  const liste = defauts.filter(d => inconnus || d.problemes.some(p => p.code !== 'inconnu'))
    .sort((a, b) => (b.problemes.some(p => NATURES[p.code].etat === 'corriger') - a.problemes.some(p => NATURES[p.code].etat === 'corriger')) || a.l.j - b.l.j || a.l.h1 - b.l.h1);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 flex-nowrap overflow-x-auto">
        <div className="segments flex-none" role="group" aria-label="Vue">
          {[['defauts', 'Ce qui ne va pas'], ['creneau', 'Un créneau']].map(([v, l]) =>
            <button key={v} type="button" aria-pressed={vue === v} onClick={() => setVue(v)}>{l}</button>)}
        </div>
        <span className="flex-1" />
        {vue === 'defauts' && <button type="button" className="text-second text-slate-500 flex-none underline" onClick={() => allerA('pertes')}
          title="Les inscrits baissent au fil du quadrimestre (pertes par bloc), puis seuls les présents comptent">Pertes et {Math.round(presents * 100)} % de présents comptés</button>}
      </div>
      {vue === 'creneau' && <SimulateurSalles donnees={donnees} />}
      {vue === 'defauts' && <>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          {['places', 'conflit', 'type', 'equipement', 'pmr', 'batiment'].map(c => <TuileEtat key={c} taille="compacte" etat={compte(c) ? NATURES[c].etat : 'reussi'} valeur={compte(c)} libelle={NATURES[c].libelle} />)}
        </div>
        <div className="carte">
          <EnteteCarte titre={<>{`Les séances en défaut (${new Set(liste.map(d => d.l.k)).size})`} <BulleAide titre="Comment lire">Toutes les semaines de la période. « Placer » propose un local pour chacune ; « Retoucher » ouvre la grille pour le faire à la main.</BulleAide></>}>
            <label className="text-second flex items-center gap-1.5"><input type="checkbox" checked={inconnus} onChange={e => setInconnus(e.target.checked)} /> Locaux sans places connues</label>
            <button type="button" className="bouton bouton-fort" onClick={() => allerA('placer')}>Placer →</button>
          </EnteteCarte>
          <Tableau className="!border-0 !rounded-none" dense>
            <TableauEntete><Th>Quand</Th><Th>Cours · formation</Th><Th>Local</Th><Th>Semaines</Th><Th>Ce qui ne va pas</Th></TableauEntete>
            <tbody>
              {!liste.length && <TableauVide colonnes={5}>Rien à signaler.</TableauVide>}
              {liste.slice(0, 400).map((d, i) => (
                <Tr key={`${d.l.k}-${d.salle}-${i}`}>
                  <Td className="whitespace-nowrap">{JOURS[d.l.j]} {hm(d.l.h1)}-{hm(d.l.h2)}</Td>
                  <Td>{d.l.mat}<span className="text-slate-500"> · {d.l.dip}</span>{d.l.chg ? <span className="ml-1 text-mention" style={{ color: 'var(--c-disponible)' }}>modifié</span> : null}</Td>
                  <Td className="whitespace-nowrap">{d.salle}{d.local?.places != null ? <span className="text-slate-500"> ({d.local.places})</span> : null}</Td>
                  <Td className="whitespace-nowrap">S{periode(d.l.ws)}</Td>
                  <Td><div className="flex flex-wrap gap-1">{d.problemes.map((p, j) => <PastilleEtat key={j} etat={NATURES[p.code].etat} title={p.texte}>{NATURES[p.code].libelle}</PastilleEtat>)}</div>
                    <div className="text-mention text-slate-500">{d.problemes.map(p => p.texte).join(' ; ')}</div></Td>
                </Tr>))}
            </tbody>
          </Tableau>
          {liste.length > 400 && <p className="px-4 py-2 text-second text-slate-500">Les 400 premières.</p>}
        </div>
      </>}
    </div>
  );
}

/* ─── 5. Placer : la proposition, écrite au registre ─── */
function EtapePlacer({ h, loc, bes, effectifs, presents, defauts, ecriture, valide, poser }) {
  const { propositions, sansSolution } = useMemo(() => proposer(h, loc.locaux, bes, effectifs, presents, defauts), [h, loc, bes, effectifs, presents, defauts]);
  const [coches, setCoches] = useState(() => new Set(propositions.map(p => p.l.k)));
  useEffect(() => setCoches(new Set(propositions.map(p => p.l.k))), [propositions]);
  const [occupe, setOccupe] = useState(false);
  const choisies = propositions.filter(p => coches.has(p.l.k));
  const appliquer = async () => {
    if (!(await demander(`Poser ces ${choisies.length} changements au registre ? Chacun se retire ensuite un à un s’il le faut.`))) return;
    setOccupe(true);
    try { await poser(choisies.map(p => ({ nature: 'modifier', ri: p.l.ri, semaines: p.l.ws, salle: p.vers, motif: `Proposition : ${p.raison}` }))); }
    finally { setOccupe(false); }
  };
  return (
    <div className="space-y-3">
      {valide && <Encadre etat="surveiller">L’horaire est validé : rouvrez-le (« Valider et sortir ») pour poser de nouveaux changements.</Encadre>}
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <TuileEtat etat={propositions.length ? 'disponible' : 'reussi'} valeur={propositions.length} libelle="séances à déplacer" precision="le strict nécessaire : les autres ne bougent pas" />
        <TuileEtat etat={sansSolution.length ? 'corriger' : 'reussi'} valeur={sansSolution.length} libelle="sans local qui convienne" precision="à régler à la main : un horaire, un groupe, un local de plus" />
      </div>
      <div className="carte">
        <EnteteCarte titre={<>La proposition <BulleAide titre="Comment lire">{`Les plus grands groupes d’abord, vers le plus petit local libre toutes leurs semaines, qui a les places (${Math.round(presents * 100)} % de présents ou les places posées), le type, les équipements, l’accès PMR et le bâtiment demandés.`}</BulleAide></>}>
          {ecriture && <button type="button" className="bouton bouton-fort" disabled={occupe || !choisies.length} onClick={appliquer}>{occupe ? 'Lucie recompose…' : `Poser les ${choisies.length} changements`}</button>}
        </EnteteCarte>
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th><input type="checkbox" aria-label="Tout cocher" checked={choisies.length === propositions.length && propositions.length > 0} onChange={e => setCoches(new Set(e.target.checked ? propositions.map(p => p.l.k) : []))} /></Th>
            <Th>Quand</Th><Th>Cours · formation</Th><Th>Semaines</Th><Th>De</Th><Th>Vers</Th><Th>Pourquoi</Th></TableauEntete>
          <tbody>
            {!propositions.length && <TableauVide colonnes={7}>Rien à déplacer.</TableauVide>}
            {propositions.map(p => (
              <Tr key={p.l.k}>
                <Td><input type="checkbox" checked={coches.has(p.l.k)} onChange={e => setCoches(s => { const n = new Set(s); if (e.target.checked) n.add(p.l.k); else n.delete(p.l.k); return n; })} aria-label="Retenir" /></Td>
                <Td className="whitespace-nowrap">{JOURS[p.l.j]} {hm(p.l.h1)}-{hm(p.l.h2)}</Td>
                <Td>{p.l.mat}<span className="text-slate-500"> · {p.l.dip}</span></Td>
                <Td className="whitespace-nowrap">S{periode(p.l.ws)}</Td>
                <Td className="whitespace-nowrap text-slate-500"><s>{p.de}</s></Td>
                <Td className="whitespace-nowrap font-semibold">{p.vers} <span className="font-normal text-slate-500">({p.placesVers} pl.{p.places != null ? ` pour ${p.places}` : ''})</span></Td>
                <Td className="text-slate-500">{p.raison}</Td>
              </Tr>))}
          </tbody>
        </Tableau>
      </div>
      {sansSolution.length > 0 && <div className="carte">
        <EnteteCarte titre={<>{`Sans solution (${sansSolution.length})`} <BulleAide titre="Comment lire">Aucun local libre ne remplit toutes les conditions sur toutes les semaines : à régler dans « Retoucher » (un autre jour, une autre heure, une partie des semaines).</BulleAide></>} />
        <div className="divide-y divide-slate-100 text-sm">
          {sansSolution.map(s => <div key={s.l.k} className="px-4 py-2"><b>{JOURS[s.l.j]} {hm(s.l.h1)}</b> — {s.l.mat} · {s.l.dip} en {s.de} : {s.raison}</div>)}
        </div>
      </div>}
    </div>
  );
}

/* RAPPROCHER LES SALLES (Charles : « réconcilier les choses, être le plus proche de la réalité ») : chaque salle que l'horaire
   d'Hyperplanning cite reçoit son local sur les plans — proposé d'après le nom, VALIDÉ ou corrigé par quelqu'un qui connaît le
   campus. Le lien vaut pour toutes les périodes ; sans lui, « À plat » et les plans ne disent pas la vérité. */
const ETATS_RAPPROCHEMENT = { manque: ['Pas trouvée', 'var(--c-refuse)'], propose: ['Proposée', 'var(--c-attente)'], verifie: ['Vérifiée', 'var(--c-reussi)'] };
function RapprocherSalles({ loc, ecriture, appel, recharger, setErreur }) {
  const plans = useMemo(() => locauxDesPlans(), [loc.plan_locaux]);   // eslint-disable-line react-hooks/exhaustive-deps
  const parCode = useMemo(() => new Map(plans.map(p => [p.code, p])), [plans]);
  const [filtre, setFiltre] = useState('a_faire');
  const [enCours, setEnCours] = useState(false);
  const lignes = useMemo(() => loc.locaux.filter(x => x.dans_horaire).map(x => {
    const auto = propositionDuPlan(x.nom), autoPlan = auto && parCode.has(auto) ? auto : null;
    const code = x.hors_campus ? null : (x.code_plan || autoPlan);
    const etat = x.rapproche_le ? 'verifie' : autoPlan ? 'propose' : 'manque';
    const p = code ? parCode.get(code) : null;
    return { ...x, auto: autoPlan, code, etat, plan: p, ecart: !!(p && p.places && x.places != null && p.places !== x.places) };
  }).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true })), [loc.locaux, parCode]);
  const n = { manque: lignes.filter(l => l.etat === 'manque').length, propose: lignes.filter(l => l.etat === 'propose').length, verifie: lignes.filter(l => l.etat === 'verifie').length, ecarts: lignes.filter(l => l.ecart).length };
  const vus = new Set(lignes.map(l => l.code).filter(Boolean));
  const oublies = plans.filter(p => ['salle', 'aud', 'labo'].includes(p.type) && !vus.has(p.code));
  const montrees = lignes.filter(l => filtre === 'tous' || (filtre === 'a_faire' && l.etat !== 'verifie') || (filtre === 'ecarts' && l.ecart) || l.etat === filtre);
  const poser = async salles => {
    setErreur(null); setEnCours(true);
    try { await appel('locaux/rapprocher', { method: 'PUT', body: { salles } }); await recharger(); }
    catch (e) { setErreur(e.message); } finally { setEnCours(false); }
  };
  const choisir = (l, v) => poser([v === 'hors' ? { nom: l.nom, hors_campus: true } : v ? { nom: l.nom, code_plan: v } : { nom: l.nom }]);
  const groupes = useMemo(() => { const g = new Map(); plans.forEach(p => { const k = `${p.batNom} · niveau ${p.niv}`; (g.get(k) || g.set(k, []).get(k)).push(p); }); return [...g.entries()]; }, [plans]);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <BulleAide titre="Rapprocher les salles">Chaque salle que cite l’horaire d’Hyperplanning doit être reliée à son local sur les plans : c’est ce lien qui la fait passer en vert ou en rouge. Lucie propose d’après le nom ; vérifiez, corrigez, ou marquez « hors du campus ». Le lien vaut pour toutes les périodes.</BulleAide>
        <div className="segments flex-none" role="group" aria-label="Filtre">
          {[['a_faire', `À vérifier (${n.manque + n.propose})`], ['manque', `Pas trouvées (${n.manque})`], ['propose', `Proposées (${n.propose})`], ['verifie', `Vérifiées (${n.verifie})`], ['ecarts', `Places différentes (${n.ecarts})`], ['tous', `Toutes (${lignes.length})`]]
            .filter(([k, t]) => k === filtre || k === 'tous' || !/\(0\)$/.test(t))   // un filtre vide ne s'affiche pas
            .map(([k, t]) => <button key={k} type="button" aria-pressed={filtre === k} onClick={() => setFiltre(k)}>{t}</button>)}
        </div>
        {ecriture && n.propose > 0 && <button type="button" className="bouton-fort controle flex-none ml-auto" disabled={enCours}
          onClick={async () => { if (await demander(`Valider les ${n.propose} propositions de Lucie telles quelles ?`)) poser(lignes.filter(l => l.etat === 'propose' && !l.hors_campus).map(l => ({ nom: l.nom, code_plan: l.auto }))); }}>Valider les {n.propose} propositions</button>}
      </div>
      {!lignes.length ? <div className="carte p-6 text-center text-slate-500">L’horaire d’Hyperplanning n’est pas encore déposé : aucune salle à rapprocher.</div> : (
        <div className="carte overflow-x-auto">
          <Tableau className="!border-0 !rounded-none">
            <thead><tr><Th>Salle dans Hyperplanning</Th><Th>État</Th><Th>Local sur les plans</Th><Th className="text-right">Places (Lucie)</Th><Th className="text-right">Places (plan)</Th><Th>Vérifiée par</Th>{ecriture && <Th />}</tr></thead>
            <tbody>{montrees.map(l => (
              <Tr key={l.nom}>
                <Td className="font-semibold whitespace-nowrap">{l.nom}</Td>
                <Td><span className="inline-flex items-center gap-1.5 whitespace-nowrap"><i className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: l.hors_campus ? '#9aa5b4' : ETATS_RAPPROCHEMENT[l.etat][1] }} />{l.hors_campus ? 'Hors du campus' : ETATS_RAPPROCHEMENT[l.etat][0]}</span></Td>
                <Td>{ecriture
                  ? <select className="controle h-8 min-w-[16rem]" value={l.hors_campus ? 'hors' : l.code || ''} disabled={enCours} onChange={e => choisir(l, e.target.value)} aria-label={`Local de ${l.nom}`}>
                      <option value="">— à choisir —</option>
                      <option value="hors">Hors du campus (hôpital, extérieur…)</option>
                      {groupes.map(([g, ps]) => <optgroup key={g} label={g}>{ps.map(p => <option key={p.code} value={p.code}>{p.affiche} · {p.usage || '—'}{p.places ? ` · ${p.places} pl.` : ''}</option>)}</optgroup>)}
                    </select>
                  : l.plan ? `${l.plan.affiche} · ${l.plan.usage || ''}` : l.hors_campus ? 'Hors du campus' : '—'}</Td>
                <Td className="text-right">{l.places ?? '—'}</Td>
                <Td className="text-right" style={l.ecart ? { color: 'var(--c-attente)', fontWeight: 700 } : undefined}>{l.plan?.places || '—'}</Td>
                <Td className="text-mention text-slate-500 whitespace-nowrap">{l.rapproche_le ? `${l.rapproche_par || ''} · ${new Date(`${String(l.rapproche_le).replace(' ', 'T')}Z`).toLocaleDateString('fr-BE')}` : ''}</Td>
                {ecriture && <Td className="whitespace-nowrap text-right">
                  {l.etat === 'propose' && !l.hors_campus && <button type="button" className="bouton controle h-8" disabled={enCours} onClick={() => poser([{ nom: l.nom, code_plan: l.code }])}>Valider</button>}
                  {l.ecart && <button type="button" className="bouton controle h-8 ml-1" disabled={enCours} title="Les places du plan deviennent celles de Lucie"
                    onClick={async () => { try { await appel('locaux', { method: 'PUT', body: { ...l, places: l.plan.places } }); await recharger(); } catch (e) { setErreur(e.message); } }}>Prendre {l.plan.places} pl.</button>}
                </Td>}
              </Tr>))}</tbody>
          </Tableau>
          {!montrees.length && <p className="p-4 text-center text-slate-500">Rien dans ce filtre.</p>}
        </div>)}
      {lignes.length > 0 && oublies.length > 0 && <div className="carte p-3">
        <div className="intertitre mb-1">Salles de cours des plans que l’horaire ne cite jamais ({oublies.length})</div>
        <p className="text-mention text-slate-500 mb-2">Elles paraissent libres. Si l’une d’elles est en réalité une salle d’Hyperplanning sous un autre nom, choisissez-la sur la ligne de cette salle, ci-dessus.</p>
        <div className="flex flex-wrap gap-1">{oublies.map(p => <span key={p.code} className="px-1.5 py-0.5 text-mention border border-slate-200 bg-white" title={`${p.batNom}, niveau ${p.niv}`}>{p.affiche} · {p.usage || '—'}{p.places ? ` · ${p.places} pl.` : ''}</span>)}</div>
      </div>}
    </div>);
}

/* ─── 1.4 EFFECTIFS ET PERTES ───
   Les inscrits baissent au fil du quadrimestre. Taux mensuel par bloc (les valeurs du simulateur des salles), exceptions par UE, puis le
   taux de présents. La perte mesurée sur nos présences encodées est rappelée, et se reprend d'un clic. Gardé par période dans Lucie :
   l'ASBL lit le même réglage. */
const pc = (x, d = 1) => `${(Math.round(x * 100 * 10 ** d) / 10 ** d).toLocaleString('fr-BE')} %`;
function EtapePertes({ pertes, reglage, donnees, h, inscrits, ecriture, enregistrer }) {
  const [r, setR] = useState(reglage);
  useEffect(() => setR(reglage), [reglage]);
  const [ueChoisie, setUeChoisie] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const sale = JSON.stringify(r) !== JSON.stringify(reglage);
  const mesuree = donnees?.abandons?.perteParMois;
  const ues = useMemo(() => uesPourExceptions(donnees), [donnees]);
  const bilan = useMemo(() => (h ? bilanPertes(inscrits, h, donnees, r) : null), [inscrits, h, donnees, r]);
  const poserBloc = (k, v) => setR(x => ({ ...x, bloc: { ...x.bloc, [k]: v } }));
  const champTaux = (valeur, changer, label) => (
    <span className="inline-flex items-center gap-1"><input className="controle h-8 w-20 text-right" inputMode="decimal" disabled={!ecriture} aria-label={label}
      value={String(Math.round(valeur * 1000) / 10).replace('.', ',')} onChange={e => { const n = Number(e.target.value.replace(',', '.')); if (Number.isFinite(n) && n >= 0 && n <= 50) changer(n / 100); }} />
      <span className="text-slate-500">% / mois</span></span>);
  const garder = async () => { setEnvoi(true); try { await enregistrer(r); } finally { setEnvoi(false); } };
  return (
    <div className="space-y-4">
      <Encadre etat="neutre" titre="Le calcul">Places attendues d’une séance = inscrits × (1 − perte mensuelle)<sup>mois écoulés</sup> × taux de présents. Le mois écoulé se compte depuis la
        première semaine de cours de la période jusqu’à la première semaine de la séance. Les places posées à la main pour un cours (Les besoins des cours) l’emportent toujours.</Encadre>
      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <div className="carte">
          <EnteteCarte titre={<>Perte mensuelle par bloc <BulleAide titre="D’où viennent ces taux">Les valeurs par défaut sont celles du simulateur des salles : 5 % par mois en BA1, 1 % en BA2 et BA3, 2 % en spécialisation, 3 % sans bloc connu. Le bloc se lit dans la formation de l’export (« bloc 1 », « Spé. », « Master »).</BulleAide></>} />
          <div className="px-4 py-3 space-y-2 text-second">
            {BLOCS_ABANDON.map(([k, l]) => (
              <div key={k} className="flex items-center gap-3"><span className="w-56">{l}</span>{champTaux(r.bloc[k], v => poserBloc(k, v), `perte ${l}`)}
                <span className="text-slate-500 tabular-nums">reste {pc(reste(r.bloc[k], 3), 0)} à 3 mois · {pc(reste(r.bloc[k], MOIS_Q2), 0)} au Q2</span></div>))}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {mesuree != null && <span className="text-slate-600">Mesurée sur nos présences : <b>{pc(mesuree)}</b> par mois</span>}
              {mesuree == null && <span className="text-slate-500">Pas encore assez de présences encodées pour mesurer la perte (trois semaines d’au moins 50 cases).</span>}
              {ecriture && mesuree != null && <button type="button" className="bouton" onClick={() => poserBloc('autre', Math.round(mesuree * 1000) / 1000)}>Reprendre la mesure pour « Sans bloc connu »</button>}
              {ecriture && <button type="button" className="bouton" onClick={() => setR(x => ({ ...x, bloc: { ...TAUX_DEFAUT } }))}>Valeurs par défaut</button>}
            </div>
          </div>
        </div>
        <div className="carte">
          <EnteteCarte titre={<>Présents et exceptions <BulleAide titre="Exceptions">Une UE qui perd plus ou moins que son bloc (une UE de stage, une UE à option) reçoit son propre taux. Un cours de la HELB sans numéro d’UE se désigne par son nom.</BulleAide></>} />
          <div className="px-4 py-3 space-y-3 text-second">
            <label className="flex items-center gap-3">Taux de présents
              <input type="range" min="50" max="100" step="5" disabled={!ecriture} value={Math.round(r.presents * 100)} onChange={e => setR(x => ({ ...x, presents: Number(e.target.value) / 100 }))} aria-label="Taux de présents" />
              <b className="tabular-nums w-12">{Math.round(r.presents * 100)} %</b></label>
            <div className="space-y-1.5">
              {Object.entries(r.ue).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2"><span className="flex-1 truncate" title={k}>{k}</span>{champTaux(v, n => setR(x => ({ ...x, ue: { ...x.ue, [k]: n } })), `perte ${k}`)}
                  {ecriture && <button type="button" className="bouton h-8" onClick={() => setR(x => { const ue = { ...x.ue }; delete ue[k]; return { ...x, ue }; })}>Retirer</button>}</div>))}
              {!Object.keys(r.ue).length && <p className="text-slate-500 m-0">Aucune exception : chaque cours suit son bloc.</p>}
            </div>
            {ecriture && ues.length > 0 && <div className="flex items-center gap-2">
              <select className="controle h-8 flex-1 min-w-0" value={ueChoisie} onChange={e => setUeChoisie(e.target.value)} aria-label="UE à mettre en exception">
                <option value="">— une UE ou un cours —</option>{ues.filter(u => r.ue[u.cle] == null).map(u => <option key={u.cle} value={u.cle}>{u.cle === u.nom ? u.nom : `${u.cle} — ${u.nom}`}</option>)}</select>
              <button type="button" className="bouton h-8" disabled={!ueChoisie} onClick={() => { setR(x => ({ ...x, ue: { ...x.ue, [ueChoisie]: x.bloc.autre } })); setUeChoisie(''); }}>Ajouter</button></div>}
          </div>
        </div>
      </div>
      {bilan && <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <TuileEtat etat="neutre" valeur={Math.round(bilan.total.inscrits)} libelle="inscrits au départ" precision="une fois par ligne de l’horaire" />
        <TuileEtat etat="disponible" valeur={Math.round(bilan.total.attendus * r.presents)} libelle="présents attendus à la date des séances" precision={`pertes puis ${Math.round(r.presents * 100)} % de présents`} />
        <TuileEtat etat="surveiller" valeur={Math.round(bilan.total.q2 * r.presents)} libelle="présents attendus au milieu du Q2" precision={`${MOIS_Q2} mois de pertes`} />
      </div>}
      <div className="flex items-center gap-3">
        {pertes?.maj_le && <span className="text-second text-slate-500">Réglage enregistré le {new Date(String(pertes.maj_le).replace(' ', 'T') + 'Z').toLocaleDateString('fr-BE')}{pertes.maj_par ? ` par ${pertes.maj_par}` : ''}.</span>}
        {!pertes?.reglage && <span className="text-second text-slate-500">Valeurs par défaut : rien n’est encore enregistré pour cette période.</span>}
        <span className="flex-1" />
        {ecriture && sale && <button type="button" className="bouton" onClick={() => setR(reglage)}>Annuler</button>}
        {ecriture && <button type="button" className="bouton bouton-fort" disabled={!sale || envoi} onClick={garder}>{envoi ? 'Enregistrement…' : 'Enregistrer le réglage'}</button>}
        {!ecriture && <span className="text-second text-slate-500">Ce réglage se modifie dans Lucie (direction, secrétariat).</span>}
      </div>
    </div>);
}

/* ─── 1.5 LES ACCÈS ─── deux liens par période : la HELB lit (code facultatif), l'ASBL modifie l'horaire (code obligatoire). */
function EtapeAcces({ simulationId }) {
  const api = (u, o = {}) => fetch(`/api/simulateur-salles${u}`, { ...o, headers: { ...authHeaders(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; });
  const [s, setS] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [lien, setLien] = useState(null);
  const charger = () => api('').then(l => setS((Array.isArray(l) ? l : []).find(x => x.id === simulationId) || null)).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, [simulationId]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!simulationId) return <Encadre etat="neutre">Un accès se donne sur une période : déposez d’abord l’export d’Hyperplanning (1.1).</Encadre>;
  const nomLien = d => (d === 'complet' ? 'd’accès complet' : d === 'ecriture' ? 'de l’ASBL' : 'de la HELB');
  const creer = async droit => {
    const ecr = droit !== 'lecture', actif = droit === 'complet' ? s.lien_complet : droit === 'ecriture' ? s.lien_ecriture : s.lien;
    if (actif && !(await demander(`Créer un nouveau lien ${nomLien(droit)} ? L’ancien cessera de fonctionner pour tous ceux qui l’ont reçu.`))) return;
    const c = await saisir({ message: droit === 'complet' ? 'Ce lien ouvre TOUT le module, examens compris, et permet de modifier. Code d’accès à demander en plus du lien (au moins 4 caractères, obligatoire).'
      : ecr ? 'Ce lien permet de MODIFIER l’horaire du campus. Code d’accès à demander en plus du lien (au moins 4 caractères, obligatoire).'
      : 'Code d’accès à demander en plus du lien (au moins 4 caractères ; vide = pas de code).', indice: 'par exemple 01/09/1995' });
    if (c === null || (ecr && !c.trim())) return;
    api(`/${simulationId}/lien`, { method: 'POST', body: JSON.stringify({ code: c, droit }) }).then(r => { setLien({ url: r.url, code: r.code ? c : '', droit }); charger(); }).catch(e => setErreur(e.message));
  };
  const couper = async droit => {
    if (!(await demander(`Couper le lien ${nomLien(droit)} ? Personne ne pourra plus l’ouvrir.`))) return;
    api(`/${simulationId}/lien?droit=${droit}`, { method: 'DELETE' }).then(() => { setLien(null); charger(); }).catch(e => setErreur(e.message));
  };
  const fr = d => (d ? new Date(String(d).replace(' ', 'T') + 'Z').toLocaleDateString('fr-BE') : '');
  const Carte = ({ droit, titre, quoi, actif }) => (
    <div className="carte">
      <EnteteCarte titre={titre}>{actif ? <PastilleEtat etat="reussi">actif</PastilleEtat> : <PastilleEtat etat="neutre">aucun</PastilleEtat>}</EnteteCarte>
      <div className="px-4 py-3 space-y-2 text-second">
        <p className="m-0 text-slate-600">{quoi}</p>
        {actif && <p className="m-0 text-slate-500">Actif depuis le {fr(actif.cree_le)}{actif.code ? ', protégé par un code' : ''} · ouvert {actif.acces || 0} fois{actif.dernier_acces ? `, la dernière le ${fr(actif.dernier_acces)}` : ''}.</p>}
        <div className="flex gap-2">
          <button type="button" className="bouton bouton-fort" onClick={() => creer(droit)}>{actif ? 'Nouveau lien' : 'Créer le lien'}</button>
          {actif && <button type="button" className="bouton" onClick={() => couper(droit)}>Couper le lien</button>}
        </div>
      </div>
    </div>);
  return (
    <div className="space-y-4">
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {!s && !erreur && <p className="text-sm text-slate-500">Chargement…</p>}
      <AccesPersonnels simulationId={simulationId} />
      {s && <h3 className="intertitre">Les liens communs</h3>}
      {s && <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <Carte droit="ecriture" titre="L’ASBL — modifier l’horaire" actif={s.lien_ecriture}
          quoi="Horaire, Locaux et Statistiques, sans la Configuration. Chaque changement porte le nom donné à l’entrée ; le code est obligatoire." />
        <Carte droit="lecture" titre="La HELB — lire" actif={s.lien}
          quoi="Les plans, ce qui est libre, les statistiques et la proposition de salles, en lecture ; on peut commenter." />
        <Carte droit="complet" titre="Accès complet — tout le module" actif={s.lien_complet}
          quoi="Horaire, Locaux, Statistiques et Examens (session, gestionnaire, horaire sur mesure, personnes, charge de chacun, impression des pièces), en écriture, sans la Configuration. Chaque changement porte le nom donné à l’entrée ; le code est obligatoire." />
      </div>}
      {lien && <Encadre etat="disponible" titre="Le lien à envoyer">
        <div className="flex gap-2 items-center">
          <input readOnly className="controle flex-1 min-w-0" value={lien.url} onFocus={e => e.target.select()} aria-label="Lien secret" />
          <button type="button" className="bouton" onClick={() => navigator.clipboard?.writeText(lien.url).catch(() => {})}>Copier</button>
          {typeof navigator !== 'undefined' && navigator.share && <button type="button" className="bouton" onClick={() => navigator.share({ title: 'Horaires et logistique — campus Erasme', url: lien.url }).catch(() => {})}>Partager</button>}
        </div>
        {lien.code && <p className="mt-1">Code d’accès : <b>{lien.code}</b> — à donner à part, de vive voix ou dans un autre message.</p>}
        <p className="mt-1">Il ne s’affiche qu’une fois.</p>
      </Encadre>}
      <p className="text-second text-slate-500">Aucune donnée personnelle d’étudiant ne passe par ces liens : seulement des effectifs par cours. Le lien d’accès complet montre en plus les noms des enseignants et des surveillants, leur charge et leurs examens : ne le donnez qu’à une personne qui organise la session.</p>
    </div>);
}

/* L'ACCÈS PERSONNEL (Charles, 18/12/2026) : un lien par personne, envoyé à son adresse ; un code à chaque nouvel appareil ; chaque geste
   signé de son nom ; ni validation ni fichier pour Hyperplanning. Serveur : lib/accesPersonnelSalles.js. */
function AccesPersonnels({ simulationId }) {
  const api = (u, o = {}) => fetch(`/api/simulateur-salles/${simulationId}/acces${u}`, { ...o, headers: { ...authHeaders(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; });
  const [l, setL] = useState(null);
  const [f, setF] = useState({ nom: '', email: '', mot: '' });
  const [erreur, setErreur] = useState(null);
  const [cree, setCree] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const charger = () => api('').then(setL).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, [simulationId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const creer = async () => {
    setEnCours(true); setErreur(null);
    try { const r = await api('', { method: 'POST', body: JSON.stringify({ ...f, envoyer: true }) }); setCree({ ...r, nom: f.nom }); setF({ nom: '', email: '', mot: '' }); charger(); }
    catch (e) { setErreur(e.message); } finally { setEnCours(false); }
  };
  const retirer = async a => { if (!(await demander(`Retirer l’accès de ${a.nom} ? Son lien cessera de fonctionner sur tous ses appareils.`))) return; api(`/${a.id}`, { method: 'DELETE' }).then(charger).catch(e => setErreur(e.message)); };
  const oublier = async a => { if (!(await demander(`Oublier les appareils de ${a.nom} ? Un nouveau code lui sera demandé à la prochaine ouverture.`))) return; api(`/${a.id}/appareils`, { method: 'DELETE' }).then(charger).catch(e => setErreur(e.message)); };
  const fr = d => (d ? new Date(String(d).replace(' ', 'T') + 'Z').toLocaleDateString('fr-BE') : '');
  const actifs = (l || []).filter(a => !a.revoque_le);
  return (
    <div className="carte">
      <EnteteCarte titre="Les accès personnels" sous="Un lien par personne, un code à chaque nouvel appareil, chaque geste signé de son nom">
        <PastilleEtat etat={actifs.length ? 'reussi' : 'neutre'}>{actifs.length} actif{actifs.length > 1 ? 's' : ''}</PastilleEtat></EnteteCarte>
      <div className="px-4 py-3 space-y-3 text-second">
        {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
        <div className="flex gap-2 items-end flex-nowrap">
          <label className="flex-1 min-w-0">Nom<input className="controle w-full" value={f.nom} onChange={e => setF(x => ({ ...x, nom: e.target.value }))} placeholder="Prénom NOM" /></label>
          <label className="flex-1 min-w-0">Adresse électronique<input className="controle w-full" type="email" value={f.email} onChange={e => setF(x => ({ ...x, email: e.target.value }))} placeholder="prenom.nom@…" /></label>
          <button type="button" className="bouton bouton-fort shrink-0" disabled={enCours || f.nom.trim().length < 2 || !/@/.test(f.email)} onClick={creer}>{enCours ? 'Envoi…' : 'Créer et envoyer'}</button>
        </div>
        <label className="block">Un mot dans le courriel (facultatif)<textarea className="controle w-full !h-16 py-1" data-reponses="non" value={f.mot} onChange={e => setF(x => ({ ...x, mot: e.target.value }))} /></label>
        {cree && <Encadre etat={cree.envoye ? 'reussi' : 'surveiller'} titre={cree.envoye ? `Lien envoyé à ${cree.nom}` : 'Le courriel n’est pas parti : envoyez ce lien vous-même'}>
          <div className="flex gap-2 items-center"><input readOnly className="controle flex-1 min-w-0" value={cree.url} onFocus={e => e.target.select()} aria-label="Lien personnel" />
            <button type="button" className="bouton" onClick={() => navigator.clipboard?.writeText(cree.url).catch(() => {})}>Copier</button></div>
          <p className="mt-1">Il ne s’affiche qu’une fois. Pas de code à donner : chaque nouvel appareil reçoit le sien à l’adresse de la personne.</p></Encadre>}
        {l && l.length > 0 && <Tableau className="!border-0 !rounded-none">
          <TableauEntete><Th>Personne</Th><Th>Créé</Th><Th>Dernière ouverture</Th><Th>Appareils</Th><Th></Th></TableauEntete>
          <tbody>{l.map(a => <Tr key={a.id} className={a.revoque_le ? 'opacity-50' : ''}>
            <Td><b>{a.nom}</b> <span className="text-slate-500">· {a.email}</span></Td>
            <Td>{fr(a.cree_le)} <span className="text-slate-500">· {a.cree_par}</span></Td>
            <Td>{a.revoque_le ? `retiré le ${fr(a.revoque_le)}` : a.dernier_acces ? fr(a.dernier_acces) : 'pas encore'}</Td>
            <Td>{a.revoque_le ? '—' : a.appareils}</Td>
            <Td>{!a.revoque_le && <div className="flex gap-2 justify-end">
              {a.appareils > 0 && <button type="button" className="bouton" onClick={() => oublier(a)}>Oublier les appareils</button>}
              <button type="button" className="bouton bouton-detruire" onClick={() => retirer(a)}>Retirer</button></div>}</Td>
          </Tr>)}</tbody></Tableau>}
        {l && !l.length && <p className="m-0 text-slate-500">Aucun accès personnel pour cette période.</p>}
        <p className="m-0 text-slate-500">Un accès personnel ouvre tout le module (horaire, locaux, examens) et permet de modifier ; la validation et le fichier pour Hyperplanning restent à la direction et au secrétariat. Le courriel part de Lucie (sur la dev, il est redirigé).</p>
      </div>
    </div>);
}

/* ─── 4.2 LES PLACES PERDUES ─── ce qu'une salle offre au-delà des présents attendus, semaine par semaine ; et ce qui manque quand elle est
   trop petite. Au Q1 (pertes à la date de chaque séance) et au milieu du Q2 (cinq mois de pertes). */
function VuePlacesPerdues({ h, loc, bes, effectifs, inscrits, donnees, reglage }) {
  const [quand, setQuand] = useState('q1');
  const eff = useMemo(() => (quand === 'q2' ? effectifsAvecPertes(inscrits, h, donnees, reglage, { mois: MOIS_Q2 }) : effectifs), [quand, inscrits, h, donnees, reglage, effectifs]);
  const P = useMemo(() => placesPerdues(h, loc.locaux, bes, eff, reglage.presents, besoinDe), [h, loc, bes, eff, reglage]);
  const [tous, setTous] = useState(false);
  const liste = P.liste.filter(x => tous || x.remplissage == null || x.remplissage < 0.5 || x.manquants);
  const n = v => Math.round(v).toLocaleString('fr-BE');
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="segments" role="group" aria-label="Quand">{[['q1', 'Le Q1 (pertes à la date)'], ['q2', `Le milieu du Q2 (${MOIS_Q2} mois)`]].map(([v, l]) =>
          <button key={v} type="button" aria-pressed={quand === v} onClick={() => setQuand(v)}>{l}</button>)}</div>
        <span className="text-second text-slate-500">Les places sont comptées une fois par semaine de cours de chaque séance.</span>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <TuileEtat etat={P.remplissage != null && P.remplissage < 0.5 ? 'surveiller' : 'reussi'} valeur={P.remplissage == null ? '—' : pc(P.remplissage, 0)} libelle="remplissage moyen" precision="places occupées / places offertes" />
        <TuileEtat etat="surveiller" valeur={n(P.vides)} libelle="places vides" precision="au-delà des présents attendus" />
        <TuileEtat etat={P.manquants ? 'corriger' : 'reussi'} valeur={n(P.manquants)} libelle="places manquantes" precision="des présents sans place" />
      </div>
      <div className="carte">
        <EnteteCarte titre={<>Par local <BulleAide titre="Comment lire">Du plus gaspillé au moins gaspillé. Par défaut, seuls les locaux remplis à moins de la moitié, ou trop petits, paraissent.</BulleAide></>}>
          <label className="text-second flex items-center gap-1.5"><input type="checkbox" checked={tous} onChange={e => setTous(e.target.checked)} /> Tous les locaux</label>
        </EnteteCarte>
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th>Local</Th><Th align="droite">Places</Th><Th align="droite">Séances × semaines</Th><Th align="droite">Remplissage</Th><Th align="droite">Vides en moyenne</Th><Th align="droite">Places vides</Th><Th align="droite">Manquantes</Th></TableauEntete>
          <tbody>
            {!liste.length && <TableauVide colonnes={7}>Rien à signaler.</TableauVide>}
            {liste.slice(0, 200).map(x => (
              <Tr key={x.nom}>
                <Td className="whitespace-nowrap">{x.nom}</Td><Td align="droite" className="tabular-nums">{x.places}</Td><Td align="droite" className="tabular-nums">{x.seances}</Td>
                <Td align="droite" className="tabular-nums">{x.remplissage == null ? '—' : pc(x.remplissage, 0)}</Td>
                <Td align="droite" className="tabular-nums">{n(x.videsMoy)}</Td><Td align="droite" className="tabular-nums">{n(x.vides)}</Td>
                <Td align="droite" className="tabular-nums">{x.manquants ? <b style={{ color: 'var(--c-refuse)' }}>{n(x.manquants)}</b> : '—'}</Td>
              </Tr>))}
          </tbody>
        </Tableau>
      </div>
    </div>);
}

/* ─── 4.3 LES PERTES D'EFFECTIFS ─── la courbe mesurée sur nos présences, puis ce que le réglage fait des inscrits, bloc par bloc. */
function VueBilanPertes({ h, donnees, inscrits, reglage, versReglage }) {
  const B = useMemo(() => bilanPertes(inscrits, h, donnees, reglage), [inscrits, h, donnees, reglage]);
  const ab = donnees?.abandons;
  const pts = ab?.points || [];
  const n = v => Math.round(v).toLocaleString('fr-BE');
  const W = 560, H = 140, max = Math.max(1, ...pts.map(p => p.k));
  return (
    <div className="space-y-4">
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <TuileEtat etat="neutre" valeur={ab?.perteParMois == null ? '—' : pc(ab.perteParMois)} libelle="perte mesurée par mois" precision="présences de l’IIP, remplissages d’office écartés" />
        <TuileEtat etat="disponible" valeur={n(B.total.inscrits - B.total.attendus)} libelle="inscrits perdus à la date des séances" precision={B.total.inscrits ? `${pc(1 - B.total.attendus / B.total.inscrits, 0)} des inscrits` : ''} />
        <TuileEtat etat="surveiller" valeur={n(B.total.inscrits - B.total.q2)} libelle="perdus au milieu du Q2" precision={B.total.inscrits ? `${pc(1 - B.total.q2 / B.total.inscrits, 0)} des inscrits` : ''} />
      </div>
      {pts.length >= 3 && <div className="carte">
        <EnteteCarte titre={<>Le taux de présence, semaine par semaine <BulleAide titre="Comment lire">Les présences encodées une à une à l’IIP. La pente de la droite, rapportée au départ, donne la perte par mois. Un repère : la HELB n’encode pas ses présences dans Lucie.</BulleAide></>} />
        <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full max-w-3xl px-4 py-3" role="img" aria-label="Taux de présence par semaine">
          {pts.map(p => { const x = 20 + (p.k / max) * (W - 40), y = 10 + (1 - p.taux) * H * 2; return (
            <g key={p.k}><circle cx={x} cy={Math.min(H + 10, y)} r="4" style={{ fill: 'var(--c-principal)' }} />
              <text x={x} y={H + 22} textAnchor="middle" fontSize="10" style={{ fill: 'rgb(var(--gris-500, 100 116 139))' }}>S{p.k + 1}</text></g>); })}
          {ab?.depart != null && ab?.perteParMois != null && (() => { const y0 = 10 + (1 - ab.depart) * H * 2, k1 = max, tf = ab.depart * Math.pow(1 - ab.perteParMois, (k1 * 7) / 30.4), y1 = 10 + (1 - tf) * H * 2;
            return <line x1="20" y1={Math.min(H + 10, y0)} x2={W - 20} y2={Math.min(H + 10, y1)} strokeDasharray="5 4" strokeWidth="1.5" style={{ stroke: 'var(--c-attente)' }} />; })()}
        </svg>
      </div>}
      <div className="carte">
        <EnteteCarte titre="Par bloc">{versReglage && <button type="button" className="bouton" onClick={versReglage}>Régler les pertes</button>}</EnteteCarte>
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th>Bloc</Th><Th align="droite">Perte / mois</Th><Th align="droite">Lignes</Th><Th align="droite">Inscrits</Th><Th align="droite">À la date des séances</Th><Th align="droite">Milieu du Q2</Th><Th align="droite">Présents au Q2</Th></TableauEntete>
          <tbody>
            {B.parBloc.map(b => (
              <Tr key={b.cle}><Td>{b.libelle}</Td><Td align="droite" className="tabular-nums">{pc(b.taux)}</Td><Td align="droite" className="tabular-nums">{b.lignes}</Td>
                <Td align="droite" className="tabular-nums">{n(b.inscrits)}</Td><Td align="droite" className="tabular-nums">{n(b.attendus)}</Td><Td align="droite" className="tabular-nums">{n(b.q2)}</Td>
                <Td align="droite" className="tabular-nums">{n(b.q2 * B.presents)}</Td></Tr>))}
          </tbody>
        </Tableau>
      </div>
    </div>);
}
