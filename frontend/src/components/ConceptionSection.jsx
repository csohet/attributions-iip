// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
import { couleurBloc } from '../lib/blocs.js';
import { dec } from '../lib/nombres.js';
import { useEffect, useMemo, useState } from 'react';
import { IconPlus, IconX, IconTrash, IconRefresh, IconCheck, IconBuilding, IconScissors, IconAlertTriangle, IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { choisir, demander, informer } from '../lib/dialogue.jsx';
import { Fenetre, EnteteCarte, Encadre, TuileEtat, Tableau, TableauEntete, Th, Td, Tr, TrGroupe, BulleAide, ChiffreEtat, MenuPoints, RangeeChiffres } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';
import PyramideSection from './PyramideSection.jsx';
import FicheConceptionUE, { imprimerConception, BadgeAutonomie, autonomieDe, regleAutonomie, recuDossier, bilanUE } from './FicheConceptionUE.jsx';
import { groupesPour } from '../lib/groupes.js';
import { versAttributions } from '../pages/GrilleOrganisation.jsx';
import { passeRole } from '../lib/droits.js';
import ControleVerreAttributions from './ControleVerreAttributions.jsx';

/* CONCEVOIR LA SECTION.
   Une grille pour toute la section, l'année de travail : unité → cours → activités. Sur le cours : ce que le dossier porte, ce que
   reçoit l'étudiant, l'autonomie, le plafond, le mode d'évaluation, « Couper ». Sur l'activité : type, nature, périodes d'un
   groupe, plafond, les locaux où elle peut se donner et son matériel. À droite : les groupes simulés et les périodes du professeur.
   Tout s'écrit au fil de la saisie, ligne par ligne (routes /api/grille/conception/*) : rien ne réécrit un cours entier. */

const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
const ordreBloc = b => { const m = /(\d+)/.exec(b || ''); return (b || '').startsWith('BE') ? 10 + Number(m?.[1] || 0) : Number(m?.[1] || 99); };
const nf = v => Number(v || 0).toLocaleString('fr-BE', { maximumFractionDigits: 2 });
const NATURES = [['enseignement', 'Enseignement'], ['remediation', 'Remédiation'], ['evaluation', 'Évaluation'], ['seconde_session', 'Seconde session']];
const MODES = [['examen', 'Examen en fin d’UE'], ['controles', 'Contrôles et examen'], ['continue', 'Évaluation continue']];
const natureDe = (a, types) => a.nature || (types.find(t => t.id === a.activite_id)?.role === 'evaluation' ? 'evaluation'
  : /^rem[ée]diation/i.test(a.libelle || '') ? 'remediation' : 'enseignement');
// Ce que reçoit l'étudiant : le dossier, autonomie du cours comprise — la règle de FicheConceptionUE.
const recu = c => recuDossier(c);

function EnteteVertical({ titre, sous, compte }) {
  return (
    <Th align="centre" className="!px-1 align-bottom w-9">
      <div className="flex flex-col items-center gap-1 pb-1">
        <span className="whitespace-nowrap" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }} title={titre}>
          {titre}{sous ? <span className="text-slate-400"> · {sous}</span> : null}
        </span>
        <span className="text-mention text-slate-400 tabular-nums" title="Activités cochées">{compte}</span>
      </div>
    </Th>
  );
}

export default function ConceptionSection({ annee: anneeImposee, section: sectionImposee, onSection, integre = false, partie = 'programme', plus = [] }) {
  const annee = anneeImposee || getAnnee();
  const [sections, setSections] = useState([]);
  const [sectionLocale, setSectionLocale] = useState(() => { try { return localStorage.getItem('lucie.simu.section') || ''; } catch { return ''; } });
  const section = sectionImposee ?? sectionLocale;
  const setSection = v => { setSectionLocale(v); onSection?.(v); };
  const [bloc, setBloc] = useState('');
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [types, setTypes] = useState([]);
  const [eff, setEff] = useState({});
  const [revPyr, setRevPyr] = useState(0);   // la pyramide se relit quand un effectif change
  const [nouveau, setNouveau] = useState('');
  const [chiffres, setChiffres] = useState(() => { try { return localStorage.getItem('lucie.conception.chiffres') !== 'non'; } catch { return true; } });
  const [ouvertes, setOuvertes] = useState(new Set());
  const [locauxOuverts, setLocauxOuverts] = useState(false);
  const [proj, setProj] = useState(null);
  const [projMeta, setProjMeta] = useState(null);

  useEffect(() => { appel('/api/ref/sections').then(l => { const t = Array.isArray(l) ? l : []; setSections(t); if (!section && t[0]) setSection(t[0].code); }).catch(() => {}); }, []); // eslint-disable-line
  /* ROUVRIR LES DUE VALIDÉES DE LA SECTION : la direction, après confirmation. */
  const [controle, setControle] = useState(false);
  const [aImprimer, setAImprimer] = useState(null);   // les UE cochées pour l'impression des fiches
  const rouvrirDUE = async liste => {
    if (!(await demander(`Rouvrir les ${liste.length} DUE validée${liste.length > 1 ? 's' : ''} de ${section} ? Elles repassent en préparation : leurs titulaires pourront les modifier, et il faudra les valider à nouveau.`))) return;
    try {
      const r = await fetch('/api/due/rouvrir-lot', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ues: liste }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Refusé.');
      await informer(`✓ ${j.rouvertes} DUE rouverte${j.rouvertes > 1 ? 's' : ''}.`); charger();
    } catch (x) { informer(`❌ ${x.message}`); }
  };
  const charger = () => {
    if (!section) return;
    setErreur(null);
    appel(`/api/grille/croisement-locaux?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`)
      .then(x => {
        setD({ ...x, ues: x.ues.map(u => ({ ...u, cours: u.cours.map(c => ({ ...c, activites: c.activites.map(a => ({ ...a, nature: natureDe(a, x.types_activite) })) })) })) });
        setTypes(x.types); setEff(x.effectifs || {});
      }).catch(e => setErreur(e.message));
    appel(`/api/grille/projection?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`)
      .then(x => { setProj(new Map(x.ues.map(u => [u.ue_num, { ...u, annees: x.annees, actuelle: x.actuelle }]))); setProjMeta(x); }).catch(() => { setProj(null); setProjMeta(null); });
  };
  const rechargerProjection = () => appel(`/api/grille/projection?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`)
    .then(x => { setProj(new Map(x.ues.map(u => [u.ue_num, { ...u, annees: x.annees, actuelle: x.actuelle }]))); setProjMeta(x); }).catch(() => {});
  useEffect(() => { try { localStorage.setItem('lucie.simu.section', section); } catch { /* rien */ } setD(null); setBloc(''); charger(); }, [section, annee]); // eslint-disable-line
  useEffect(() => { try { localStorage.setItem('lucie.conception.chiffres', chiffres ? 'oui' : 'non'); } catch { /* rien */ } }, [chiffres]);

  const capDe = useMemo(() => new Map(types.filter(t => t.id).map(t => [t.id, Number(t.capacite) || 0])), [types]);
  const blocs = useMemo(() => [...new Set((d?.ues || []).map(u => u.bloc).filter(Boolean))].sort((a, b) => ordreBloc(a) - ordreBloc(b)), [d]);
  // Sans effectif saisi pour l'UE ni pour son bloc, l'estimation de l'UE fait le calcul (« remplir BA2 et BA3
  // d'office ») : groupes, périodes et ETP ne tombent plus à zéro.
  /* 3.5.957 : la case
     du bloc d'entrée donne les NOUVEAUX, qui entrent dans l'estimé ; une UE retient son estimé (nouveaux ou passages + doubleurs), sauf un
     nombre tapé sur sa ligne. Le nombre du bloc n'écrase plus l'estimé de chaque UE (il effaçait les doubleurs). */
  const nDe = u => Number(eff[`ue:${u.ue_num}`] ?? proj?.get(u.ue_num)?.estimation ?? (u.bloc === projMeta?.bloc_entree ? eff[u.bloc] : null)) || 0;
  const ues = (d?.ues || []).filter(u => !bloc || u.bloc === bloc);
  const materiels = d?.materiels || [];

  const calcul = useMemo(() => {
    const res = { groupes: 0, periodes: 0, sans: 0, etp: 0, sousDossier: 0, sansLocal: 0, locaux: new Map() };
    for (const u of ues) {
      const n = nDe(u);
      // L'UE entière fait foi : on compte les UE dont un étudiant ne reçoit pas le total du dossier.
      if (!bilanUE(u.cours, u.autonomie_ue).ok) res.sousDossier++;
      for (const c of u.cours) {
        for (const a of c.activites) {
          const g = groupesPour(n, capDe.get(a.type_local_id), a.max_groupe, c.plafond);
          const p = (Number(a.periodes_groupe) || 0) * g;
          res.groupes += g; res.periodes += p; res.sans += Number(a.periodes_groupe) || 0;
          res.etp += p / (c.ct_pp === 'PP' ? 1000 : 800);
          if (!(a.locaux || []).length) res.sansLocal++;
          const k = a.type_local_id || 0; const l = res.locaux.get(k) || { groupes: 0, periodes: 0 }; l.groupes += g; l.periodes += p; res.locaux.set(k, l);
        }
      }
    }
    return res;
  }, [d, eff, capDe, bloc, proj]); // eslint-disable-line

  /* ── Écritures ───────────────────────────────────────────────────────────────────────────────────────────────────── */
  const majCours = (u, c, f) => setD(x => ({ ...x, ues: x.ues.map(uu => uu.ue_num !== u.ue_num ? uu : { ...uu, cours: uu.cours.map(cc => cc.cours_code !== c.cours_code ? cc : f(cc)) }) }));
  const majAct = (u, c, i, champs) => majCours(u, c, cc => ({ ...cc, activites: cc.activites.map((aa, j) => j === i ? { ...aa, ...champs } : aa) }));
  const echec = e => { informer(`❌ ${e.message}`); charger(); };

  // Le « cours entier » d'un cours jamais découpé n'a pas encore de ligne : on la crée avant de la modifier.
  async function idDe(u, c, i) {
    const a = c.activites[i];
    if (a.id) return a.id;
    const r = await appel('/api/grille/simulateur/activite', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: u.ue_num, cours_code: c.cours_code, max_groupe: a.max_groupe || null }) });
    majAct(u, c, i, { id: r.id }); return r.id;
  }
  async function poserAct(u, c, i, champs, corps) {
    majAct(u, c, i, champs);
    try { const id = await idDe(u, c, i); await appel(`/api/grille/conception/activite/${id}`, { method: 'PATCH', body: JSON.stringify(corps || champs) }); }
    catch (e) { echec(e); }
  }
  async function couper(u, c) {
    const t = (d.types_activite || []).find(x => x.role !== 'evaluation' && (x.ue_num == null || x.ue_num === u.ue_num));
    try { await appel('/api/grille/conception/activite', { method: 'POST', body: JSON.stringify({ annee, section, ue_num: u.ue_num, cours_code: c.cours_code, activite_id: t?.id, nature: 'enseignement', periodes_groupe: 0 }) }); charger(); }
    catch (e) { echec(e); }
  }
  async function retirer(u, c, i) {
    const a = c.activites[i];
    if (!a.id) return;
    if (!(await demander(`Retirer « ${a.libelle} » du cours ${c.cours_code} ?`))) return;
    try { await appel(`/api/grille/conception/activite/${a.id}`, { method: 'DELETE' }); charger(); } catch (e) { echec(e); }
  }
  async function poserCours(u, c, champs) {
    majCours(u, c, cc => ({ ...cc, ...champs }));
    try { await appel('/api/grille/conception/cours', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: u.ue_num, cours_code: c.cours_code, ...champs }) }); }
    catch (e) { echec(e); }
  }
  async function poserPlafond(u, c, v) {
    const plafond = v === '' ? null : Number(v);
    if ((plafond || null) === (c.plafond || null)) return;
    majCours(u, c, cc => ({ ...cc, plafond }));
    try { await appel('/api/grille/simulateur/plafond', { method: 'PUT', body: JSON.stringify({ annee, section, cours_code: c.cours_code, plafond }) }); }
    catch (e) { echec(e); }
  }
  async function poserMax(u, c, i, v) {
    const a = c.activites[i], max = v === '' ? null : Number(v);
    if ((max || null) === (a.max_groupe || null)) return;
    majAct(u, c, i, { max_groupe: max });
    try { const r = await appel('/api/grille/simulateur/activite', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: u.ue_num, cours_code: c.cours_code, id: a.id, max_groupe: max }) }); majAct(u, c, i, { id: r.id }); }
    catch (e) { echec(e); }
  }
  async function basculer(u, c, i, champ, id) {
    const cle = champ === 'type_local_id' ? 'locaux' : 'materiels';
    const a = c.activites[i];
    const coche = !(a[cle] || []).includes(id);
    majAct(u, c, i, { [cle]: coche ? [...(a[cle] || []), id] : (a[cle] || []).filter(x => x !== id) });
    try {
      const r = await appel('/api/grille/croisement-locaux', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: u.ue_num, cours_code: c.cours_code, id: a.id, [champ]: id, coche }) });
      majAct(u, c, i, { id: r.id, type_local_id: r.type_local_id });
    } catch (e) { echec(e); }
  }
  async function poserLocal(u, c, i, v) {
    try {
      let id = v ? Number(v) : null;
      if (String(v).startsWith('reg:')) {
        const r0 = d.registre.find(r => r.type === v.slice(4));
        const r = await appel('/api/grille/simulateur/types', { method: 'PUT', body: JSON.stringify({ section, types: [...types, { libelle: r0.type, capacite: Number(r0.max) || 0 }] }) });
        setTypes(r.types); setD(x => ({ ...x, types: r.types }));
        id = r.types.find(t => t.libelle === r0.type)?.id || null;
      }
      const a = c.activites[i];
      const r = await appel('/api/grille/simulateur/activite', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: u.ue_num, cours_code: c.cours_code, id: a.id, type_local_id: id, max_groupe: a.max_groupe || null }) });
      majAct(u, c, i, { id: r.id, type_local_id: id, locaux: id ? [id] : [] });
    } catch (e) { echec(e); }
  }
  async function enregistrerTypes(liste) {
    try { const r = await appel('/api/grille/simulateur/types', { method: 'PUT', body: JSON.stringify({ section, types: liste }) }); setTypes(r.types); setD(x => ({ ...x, types: r.types })); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function poserMateriels(liste) {
    try { const r = await appel('/api/grille/simulateur/materiels', { method: 'PUT', body: JSON.stringify({ section, materiels: liste }) }); setD(x => ({ ...x, materiels: r.materiels })); setNouveau(''); if (liste.length < materiels.length) charger(); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function poserEffectif(cle, v) {
    setEff(x => { const y = { ...x }; if (v === '' || v === null) delete y[cle]; else y[cle] = Number(v); return y; });
    try { await appel('/api/grille/simulateur/effectifs', { method: 'PUT', body: JSON.stringify({ annee, section, effectifs: { [cle]: v === '' ? null : Number(v) } }) }); rechargerProjection(); setRevPyr(x => x + 1); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function reprendreEstimations() {
    try {
      const sim = await appel('/api/grille/projection/reprendre', { method: 'POST', body: JSON.stringify({ annee, section }) });
      let ecraser = false;
      if (!sim.changes.length && !sim.gardes) { informer('Les effectifs par UE suivent déjà les estimations (ou rien n’est estimable : posez l’effectif des blocs).'); return; }
      if (sim.gardes) ecraser = await demander(`${sim.gardes} UE ont un effectif saisi à la main qui diffère de l’estimation. Les remplacer aussi ?`);
      const s2 = ecraser ? await appel('/api/grille/projection/reprendre', { method: 'POST', body: JSON.stringify({ annee, section, ecraser: true }) }) : sim;
      if (!s2.changes.length) { informer('Rien à reprendre.'); return; }
      const ok = await demander(`${s2.changes.length} effectif(s) par UE à poser en ${annee} :\n`
        + s2.changes.slice(0, 15).map(c => `UE ${c.ue_num} : ${c.avant ?? '—'} → ${c.apres}`).join('\n') + (s2.changes.length > 15 ? `\n… et ${s2.changes.length - 15} autre(s)` : ''));
      if (!ok) return;
      await appel('/api/grille/projection/reprendre', { method: 'POST', body: JSON.stringify({ annee, section, ecraser, ecrire: true }) });
      charger();
    } catch (e) { informer(`❌ ${e.message}`); }
  }
  /* REPRENDRE LES ATTRIBUTIONS : la porte du
     laboratoire (`POST /api/grille/depuis-attributions`), pour toutes les UE de la section ; source = l'année préparée, ou l'année
     d'avant quand on prépare la suivante. Simulation d'abord ; les cours déjà découpés ne se remplacent que sur demande. */
  async function reprendreAttributions() {
    try {
      const a0 = Number(String(annee).slice(0, 4)), avant = `${a0 - 1}-${a0}`;
      const depuis = await choisir({ titre: 'Reprendre les attributions', message: 'Quelles attributions relire pour découper les cours (activités, groupes, périodes) ?',
        choix: [{ valeur: annee, libelle: `Celles de ${annee}`, aide: 'Les attributions de l’année préparée.' },
          { valeur: avant, libelle: `Celles de ${avant}`, aide: 'L’année d’avant : pour préparer la suivante sur ce qui se fait aujourd’hui.' }] });
      if (!depuis) return;
      const corps = { annee_scolaire: annee, depuis, section, ue_nums: (d?.ues || []).map(u => u.ue_num) };
      const sim = await appel('/api/grille/depuis-attributions', { method: 'POST', body: JSON.stringify({ ...corps, simulation: true }) });
      if (!sim.a_ecrire.length && !sim.deja.length) { informer(`Aucune attribution à reprendre en ${depuis}.`); return; }
      let remplacer = false;
      if (sim.deja.length) {
        const v = await choisir({ titre: 'Reprendre les attributions', message: `${sim.a_ecrire.length} cours vide(s) à remplir. ${sim.deja.length} cours sont déjà découpés (${sim.deja.slice(0, 12).map(c => c.cours_code).join(', ')}${sim.deja.length > 12 ? '…' : ''}).`,
          choix: [{ valeur: 'vides', libelle: 'Remplir seulement les cours vides', aide: 'Les cours déjà découpés restent tels quels.' },
            { valeur: 'tout', libelle: 'Remplacer aussi les cours déjà découpés', aide: 'Leur découpage est remplacé par celui des attributions.' }] });
        if (!v) return;
        remplacer = v === 'tout';
        if (!remplacer && !sim.a_ecrire.length) return;
      } else if (!(await demander({ titre: 'Reprendre les attributions', message: `${sim.a_ecrire.length} cours à remplir d’après les attributions de ${depuis}.`, confirmer: 'Reprendre' }))) return;
      const r = await appel('/api/grille/depuis-attributions', { method: 'POST', body: JSON.stringify({ ...corps, remplacer, simulation: false }) });
      const pris = remplacer ? [...sim.a_ecrire, ...sim.deja] : sim.a_ecrire;
      const auto = pris.reduce((t, c) => t + c.activites.filter(a => a.autonomie).reduce((u, a) => u + (Number(a.par_etudiant) || 0), 0), 0);
      const avecLocal = pris.filter(c => c.local).length;
      informer([`${r.ecrit} cours repris des attributions de ${depuis}.`,
        auto ? `Autonomie reprise : ${Math.round(auto * 10) / 10} p.` : 'Aucune autonomie dans ces attributions.',
        avecLocal ? `Local repris de l’horaire pour ${avecLocal} cours.` : 'Aucun local dans l’horaire de ces cours : à choisir (ou importer les locaux dans l’horaire, puis reprendre).',
        sim.sans_attribution.length ? `Sans attribution : UE ${sim.sans_attribution.join(', ')}.` : '',
        ...(r.avertissements || [])].filter(Boolean).join('\n'));
      charger();
    } catch (e) { informer(`❌ ${e.message}`); }
  }
  async function adopter() {
    try {
      const sim = await appel('/api/grille/simulateur/adopter', { method: 'POST', body: JSON.stringify({ annee, section }) });
      if (!sim.changes.length) { informer('La structure a déjà ces groupes : rien à changer.'); return; }
      const ok = await demander(`${sim.changes.length} activité(s) changent de nombre de groupes en ${annee} :\n`
        + sim.changes.slice(0, 12).map(x => `UE ${x.ue_num} · ${x.cours_code} ${x.activite} : ${x.avant} → ${x.apres} groupe(s)`).join('\n')
        + (sim.changes.length > 12 ? `\n… et ${sim.changes.length - 12} autre(s)` : '') + '\n\nLes périodes du professeur suivent (périodes d’un groupe × groupes).');
      if (!ok) return;
      const r = await appel('/api/grille/simulateur/adopter', { method: 'POST', body: JSON.stringify({ annee, section, ecrire: true }) });
      informer(`${r.ecrit} activité(s) mises à jour.`); charger();
    } catch (e) { informer(`❌ ${e.message}`); }
  }

  if (erreur) return <Encadre etat="corriger" titre={erreur} />;
  const nomType = id => types.find(t => t.id === id)?.libelle || 'Sans local';
  const etatUE = u => {
    const bil = bilanUE(u.cours, u.autonomie_ue);
    const sansLocal = u.cours.reduce((t, c) => t + c.activites.filter(a => !a.type_local_id).length, 0);
    const auto = u.cours.reduce((t, c) => t + autonomieDe(c), 0);
    const regle = regleAutonomie(u.cours, u.autonomie_ue || 0);
    const manque = regle.prof > 0 ? regle.sous : auto + 0.01 < (u.autonomie_ue || 0);
    const points = [!bil.ok && `cours ${bil.courts.join(', ')} sous le dossier`, sansLocal && `${sansLocal} local(aux) à choisir`,
      manque && (regle.prof > 0 ? `${nf(regle.min - regle.prof)} p. d’autonomie à placer` : `${nf((u.autonomie_ue || 0) - auto)} p. d’autonomie à placer`)].filter(Boolean);
    return { points, auto, regle };
  };
  const DUE = { validee: ['reussi', 'DUE validée'], soumise: ['disponible', 'DUE soumise'], redaction: ['surveiller', 'DUE en rédaction'], absente: ['corriger', 'DUE à faire'] };
  const barre = (
    <div className="flex items-center gap-2 flex-nowrap">
      {!integre && <h1 className="titre-ecran mb-0 flex-none">Concevoir la section</h1>}
      <select className="controle" value={section} onChange={e => setSection(e.target.value)}>
        {sections.map(s => <option key={s.code} value={s.code}>{s.libelle || s.code}</option>)}
      </select>
      <select className="controle" value={bloc} onChange={e => setBloc(e.target.value)}>
        <option value="">Tous les blocs</option>
        {blocs.map(b => <option key={b} value={b}>{b}</option>)}
      </select>
      {!integre && <span className="text-second text-slate-500 flex-none">{annee}</span>}
      {/* LES ATTRIBUTIONS ONT UNE SEULE PLACE : « + Attributions »
          et « Reprendre les attributions » deviennent un lien vers Organisation → Attributions (créer les lignes depuis le découpage
          reste dans « Structure détaillée de l'année » → Plus ; relire les attributions dans le découpage, au laboratoire). */}
      <a href="/organisation?onglet=attributions" className="ml-auto text-second text-iip-blue hover:underline whitespace-nowrap flex-none"
        title="Les attributions se créent et se reprennent dans Organisation → Attributions">Les attributions →</a>
      {partie === 'chiffres' && (
        <button className="bouton bouton-fort whitespace-nowrap" onClick={adopter} disabled={!d}><IconCheck size={14} /> Adopter les groupes</button>)}
      <MenuPoints libelle="Plus" items={[
        { label: 'Relire', onClick: charger },
        { label: 'Reprendre les estimations', onClick: reprendreEstimations, disabled: !d, cache: partie !== 'chiffres' },
        ...plus,
      ]} />
    </div>);

  if (partie === 'chiffres') return (
    <div className="space-y-4">
      {barre}
      {/* LA PYRAMIDE : la population de la section, bloc par bloc, UE par UE, cohorte par cohorte — l'année projetée comprise. */}
      {section && <PyramideSection section={section} annee={annee} rev={revPyr} />}
      {!d ? <ChargementLucie texte="Lucie relit le programme…" /> : (
      <section className="carte">
        <EnteteCarte titre="Les étudiants, et ce que cela coûte">
          {/* le sous-titre explicatif passe dans le « ? » */}
          <BulleAide titre="Le calcul" droite>Les nouveaux en premier bloc ; chaque UE retient son estimé (nouveaux ou passages du bloc d’avant + doubleurs), ou le nombre tapé sur sa ligne. Groupes = étudiants ÷ le plus petit des plafonds (local, cours, activité), arrondi au-dessus. « Plus » → « Reprendre les estimations » pose l’effectif de chaque UE d’après le taux de réussite de la dernière année complète, les prérequis, le doublement et la poursuite (la part des réussis qui continuent l’année suivante).</BulleAide>
        </EnteteCarte>
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap gap-4">
            {blocs.filter(b => !projMeta?.bloc_entree || b === projMeta.bloc_entree).map(b => (
              <label key={b} className="flex items-center gap-2">
                <span className="font-semibold">Nouveaux en {b}</span>
                <input className="controle !h-8 w-16 text-right" type="number" min="0" value={eff[b] ?? ''} placeholder={b === projMeta?.bloc_entree && projMeta?.nouveaux?.propose != null ? String(projMeta.nouveaux.propose) : '0'}
                  onChange={e => setEff(x => ({ ...x, [b]: e.target.value === '' ? undefined : Number(e.target.value) }))} onBlur={e => poserEffectif(b, e.target.value)} />
                <span className="text-second text-slate-500">étudiants</span>
                {b === projMeta?.bloc_entree && projMeta?.nouveaux?.propose != null && (
                  <span className="text-second text-slate-500"
                    title={projMeta.nouveaux.par_annee.filter(x => x.n).map(x => `${x.annee} : ${x.n}${x.ecartee ? ' (écartée)' : ''}`).join('\n')}>
                    · Lucie propose {projMeta.nouveaux.propose} (moyenne des primo-inscrits){eff[b] != null && eff[b] !== projMeta.nouveaux.propose ? ' — votre nombre l’emporte' : ''}
                  </span>)}
              </label>))}
          </div>
          {/* 3.5.1002 — UNE SEULE RANGÉE, UN SEUL DESSIN : deux tuiles encadrées à côté de deux
              chiffres soulignés, c'étaient deux façons de dire la même chose. Quatre chiffres, même forme ; l'état seul colore. */}
          <RangeeChiffres className="chiffres-grands">
            <ChiffreEtat etat="fort" valeur={dec(calcul.etp, 2)} libelle="charge en ETP" aide="Périodes de cours théoriques ÷ 800 et de pratique professionnelle ÷ 1 000, comme dans Pilotage." />
            <ChiffreEtat etat="neutre" valeur={nf(calcul.periodes)} libelle={calcul.sans !== calcul.periodes ? `périodes de professeur (${nf(calcul.sans)} sans dédoublement)` : 'périodes de professeur'} />
            <ChiffreEtat etat="neutre" valeur={nf(calcul.groupes)} libelle="groupes, toutes activités" />
            <ChiffreEtat etat={calcul.sousDossier ? 'corriger' : 'reussi'} valeur={calcul.sousDossier} libelle="UE sous le dossier (étudiant)" />
          </RangeeChiffres>
          {[...calcul.locaux.keys()].some(k => k && nomType(k) !== 'Sans local') && (
            <p className="text-second text-slate-600 m-0">Locaux occupés : {[...calcul.locaux.entries()].filter(([k]) => k && nomType(k) !== 'Sans local').sort((a, b) => b[1].periodes - a[1].periodes)
              .map(([k, l]) => `${nomType(k)} — ${l.groupes} groupe(s), ${nf(l.periodes)} p.`).join(' · ')}</p>)}
          {/* LES ÉTAPES PAR UE.
              Chaque colonne est une étape du calcul (lib/projectionEffectifs.js) ; le détail de l'estimation s'ouvre au survol. */}
          <div className="overflow-auto">
            <Tableau dense className="!border-0 !rounded-none">
              {/* LA PROJECTION EN TROIS FAMILLES, AUX COULEURS DES BLOCS : ce qui s'est passé (année en cours) · la projection · le coût ; la réussite en
                  barre ; l'estimé en barre de volume à la couleur du bloc (inscrits de l'année en gris derrière) ; le numéro d'UE en
                  pastille de son bloc (lib/blocs.js). */}
              <thead>
                <tr className="tab-entete">
                  <th className="cellule px-3" />
                  {/* 3.5.957 : moyenne et réussite viennent des trois années PASSÉES ; seuls les inscrits sont de l'année en cours. */}
                  <th colSpan={2} className="cellule px-3 text-center font-semibold border-b border-slate-300 whitespace-nowrap">le passé</th>
                  <th className="cellule px-3 text-center font-semibold border-b border-slate-300 whitespace-nowrap">{projMeta?.actuelle || 'cette année'} · en cours</th>
                  <th colSpan={5} className="cellule px-3 text-center font-semibold border-b border-slate-300 whitespace-nowrap" style={{ borderLeft: '2px solid var(--blanc)' }}>{annee} · la projection</th>
                  <th colSpan={2} className="cellule px-3 text-center font-semibold border-b border-slate-300 whitespace-nowrap" style={{ borderLeft: '2px solid var(--blanc)' }}>le coût</th>
                </tr>
                <tr className="tab-entete">
                  <Th>UE</Th>
                  <Th align="droite" title="Note moyenne d'unité des décidés, trois dernières années">Moy.</Th>
                  <Th title="Réussis ÷ décidés : l'année en cours si elle est entièrement délibérée (*), sinon la dernière année complète (au survol, la moyenne des trois ans)">Réussite</Th>
                  <Th align="droite" title={`Inscrits ${projMeta?.actuelle || ''} (année en cours) ; « aj. » = ajournés d'une UE déjà délibérée`}>Inscr.</Th>
                  <Th align="droite" title="Échecs projetés : inscrits de l'année × taux d'échec de la dernière année complète ; les échecs réels pour une UE déjà entièrement délibérée" style={{ borderLeft: '2px solid var(--blanc)' }}>Échecs</Th>
                  <Th align="droite" title="Échecs × part de ceux qui se réinscrivent (mesurée sur trois ans)">Doubl.</Th>
                  <Th align="droite" title="Réussites de l'UE prérequise (l'année inférieure), ou les nouveaux du bloc">Entr.</Th>
                  <Th title={`Estimé ${annee} : entrants + doubleurs (le calcul au survol) ; en gris, les inscrits de ${projMeta?.actuelle || 'cette année'}`}>Estimé</Th>
                  <Th align="droite" title="Effectif retenu : l'estimé, sauf un nombre tapé ici">Retenu</Th>
                  <Th align="droite" title="Groupes de toutes les activités de l'UE, à l'effectif retenu" style={{ borderLeft: '2px solid var(--blanc)' }}>Gr.</Th>
                  <Th align="droite" title="Périodes de professeur, groupes compris">Pér.</Th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const pc = v => (v == null ? '—' : `${Math.round(v * 100)} %`);
                  const chiffresUE = u => {
                    const n = nDe(u);
                    const cours = u.cours.map(c => {
                      let g = 0, per = 0, etp = 0;
                      for (const a of c.activites) { const x = groupesPour(n, capDe.get(a.type_local_id), a.max_groupe, c.plafond); const q = (Number(a.periodes_groupe) || 0) * x; g += x; per += q; etp += q / (c.ct_pp === 'PP' ? 1000 : 800); }
                      return { c, g, per, etp };
                    });
                    return { n, cours, g: cours.reduce((t, x) => t + x.g, 0), per: cours.reduce((t, x) => t + x.per, 0), etp: cours.reduce((t, x) => t + x.etp, 0) };
                  };
                  const lignes = ues.map(u => ({ u, p: proj?.get(u.ue_num), k: chiffresUE(u) }));
                  const somme = (l, f) => l.reduce((t, x) => t + (Number(f(x)) || 0), 0);
                  const vmax = Math.max(1, ...lignes.map(x => Math.max(Number(x.p?.estimation) || 0, Number(x.p?.inscrits_actuels) || 0)));
                  const sep = { borderLeft: '2px solid var(--c-filet, #E5E7EB)' };
                  const Volume = ({ est, ins, coul, detail }) => (
                    <div className="flex items-center gap-2 min-w-[150px]" title={detail}>
                      <div className="relative h-3 flex-1 rounded-full overflow-hidden" style={{ background: 'rgb(var(--gris-100, 241 245 249))' }}>
                        {ins > 0 && <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(ins / vmax) * 100}%`, background: 'rgb(var(--gris-300, 203 213 225))' }} />}
                        {est > 0 && <div className="absolute left-0 rounded-full" style={{ top: 2, bottom: 2, width: `${(est / vmax) * 100}%`, background: coul }} />}
                      </div>
                      <b className="tabular-nums w-9 text-right">{est ?? '?'}</b>
                    </div>);
                  const Reussite = ({ p }) => p?.taux == null ? <span className="text-slate-400">—</span> : (
                    <div className="flex items-center gap-2 min-w-[96px]">
                      <div className="relative h-1.5 w-12 rounded-full overflow-hidden" style={{ background: 'rgb(var(--gris-200, 226 232 240))' }}>
                        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${p.taux * 100}%`, background: p.taux >= 0.75 ? 'var(--c-reussi)' : p.taux >= 0.5 ? 'var(--c-attente)' : 'var(--c-refuse)' }} />
                      </div>
                      <span className="tabular-nums" title={p.source_taux === 'annee' ? `${projMeta?.actuelle} : ${p.cette_annee.reussis} réussis sur ${p.cette_annee.decides} (sur trois ans : ${pc(p.taux_3ans)})` : `dernière année complète${p.taux_3ans != null ? ` (moyenne sur trois ans : ${pc(p.taux_3ans)})` : ''}`}>
                        {pc(p.taux)}{p.source_taux === 'annee' ? '*' : ''}</span>
                    </div>);
                  const totalLigne = (l, titre, cle, coul) => (
                    <tr key={cle} className="tab-repere">
                      <Td><span className="inline-flex items-center gap-2 whitespace-nowrap">
                        {coul && <span className="inline-block w-1.5 h-5 rounded-full" style={{ background: coul }} />}
                        <b>{titre}</b> <span className="text-mention text-slate-500">{l.length} UE · {dec(somme(l, x => x.k.etp), 2)} ETP</span></span></Td>
                      <Td /><Td />
                      <Td align="droite"><b>{somme(l, x => x.p?.inscrits_actuels)}</b></Td>
                      <Td align="droite" style={sep}><b>{somme(l, x => x.p?.echecs_projetes)}</b></Td>
                      <Td align="droite"><b>{somme(l, x => x.p?.doubleurs)}</b></Td>
                      <Td align="droite"><b>{somme(l, x => x.p?.entrants)}</b></Td>
                      <Td><b className="tabular-nums">{somme(l, x => x.p?.estimation)}</b></Td>
                      <Td align="droite"><b>{somme(l, x => x.k.n)}</b></Td>
                      <Td align="droite" style={sep}><b>{somme(l, x => x.k.g)}</b></Td>
                      <Td align="droite"><b>{nf(somme(l, x => x.k.per))}</b></Td>
                    </tr>);
                  const parBloc = [...new Set(lignes.map(x => x.u.bloc || '—'))].sort((x, y) => ordreBloc(x) - ordreBloc(y));
                  return [
                    parBloc.length > 1 ? totalLigne(lignes, `Total ${annee}`, 'tout', null) : null,
                    ...parBloc.flatMap(bl => {
                      const l = lignes.filter(x => (x.u.bloc || '—') === bl), coul = couleurBloc(bl) || 'var(--c-principal)';
                      return [totalLigne(l, bl, `b-${bl}`, coul), ...l.flatMap(({ u, p, k }) => {
                        const ca = p?.cette_annee, ouv = ouvertes.has(`proj:${u.ue_num}`);
                        const basculer = () => setOuvertes(x => { const n = new Set(x); n.has(`proj:${u.ue_num}`) ? n.delete(`proj:${u.ue_num}`) : n.add(`proj:${u.ue_num}`); return n; });
                        return [
                          <Tr key={u.ue_num}>
                            <Td><button type="button" className="flex items-center gap-1.5 whitespace-nowrap text-left max-w-[19rem]" onClick={basculer} title={`${u.ue_num} ${u.nom} — ses cours`}>
                              {ouv ? <IconChevronDown size={14} className="flex-none text-slate-400" /> : <IconChevronRight size={14} className="flex-none text-slate-400" />}
                              <span className="flex-none inline-grid place-items-center min-w-[2.4rem] h-6 px-1.5 rounded-full text-white text-xs font-bold tabular-nums" style={{ background: coul }}>{u.ue_num}</span>
                              <span className="text-slate-700 truncate">{u.nom}</span></button></Td>
                            <Td align="droite">{p?.moyenne == null ? '—' : dec(p.moyenne, 1)}</Td>
                            <Td><Reussite p={p} /></Td>
                            <Td align="droite">{p?.inscrits_actuels ?? '—'}{ca?.ajournes ? <span className="text-mention text-slate-500" title="ajournés qui attendent la seconde session"> · {ca.ajournes} aj.</span> : null}</Td>
                            <Td align="droite" style={sep}>{p?.echecs_projetes ?? '—'}</Td>
                            <Td align="droite">{p?.doubleurs ?? '—'}</Td>
                            <Td align="droite">{p?.entrants ?? '—'}</Td>
                            <Td><Volume est={p?.estimation} ins={p?.inscrits_actuels} coul={coul} detail={(p?.detail || []).join('\n')} /></Td>
                            <Td align="droite"><input className="controle !h-7 w-16 text-right" type="number" min="0" value={eff[`ue:${u.ue_num}`] ?? ''} placeholder={String(p?.estimation ?? '')}
                              title="Vide : l’effectif du bloc, sinon l’estimé" onChange={e => setEff(x => ({ ...x, [`ue:${u.ue_num}`]: e.target.value === '' ? undefined : Number(e.target.value) }))}
                              onBlur={e => poserEffectif(`ue:${u.ue_num}`, e.target.value)} /></Td>
                            <Td align="droite" style={sep}>{k.n ? k.g : '—'}</Td>
                            <Td align="droite">{k.n ? nf(k.per) : '—'}</Td>
                          </Tr>,
                          ...(ouv ? k.cours.map(({ c, g, per }) => (
                            <Tr key={`${u.ue_num}-${c.cours_code}`}>
                              <Td><span className="pl-12 block max-w-[19rem] truncate text-second text-slate-600 whitespace-nowrap" title={`${c.cours_code} ${c.cours_nom || ''}`}>{c.cours_code} {c.cours_nom || ''}</span></Td>
                              <Td /><Td /><Td /><Td style={sep} /><Td /><Td /><Td />
                              <Td align="droite" ton="secondaire">{k.n || '—'}</Td>
                              <Td align="droite" ton="secondaire" style={sep}>{k.n ? g : '—'}</Td>
                              <Td align="droite" ton="secondaire">{k.n ? nf(per) : '—'}</Td>
                            </Tr>)) : []),
                        ];
                      })];
                    }),
                  ];
                })()}
              </tbody>
            </Tableau>
            <p className="text-mention text-slate-500 mt-2 mb-0">* l’année {projMeta?.actuelle} est entièrement délibérée pour cette UE : son résultat réel remplace la moyenne des trois ans, et ses échecs réels donnent les doubleurs.
              Estimé = entrants + doubleurs ; les entrants venus du bloc d’avant sont réduits du taux de poursuite mesuré (le calcul s’affiche au survol). « Reprendre les estimations » pose l’estimé comme effectif retenu.</p>
          </div>
        </div>
      </section>)}
    </div>);

  return (
    <div className="space-y-4">
      {barre}
      {!d ? <ChargementLucie texte="Lucie relit le dossier et la conception…" /> : <>

      {/* LE PROGRAMME, EN VOLETS. */}
      {/* LES LOCAUX DE LA SECTION SE RÈGLENT DANS LOCAUX : Organisation → Locaux, face « Par section ». Ici, on ne fait que choisir un type de local par activité. */}
      <p className="text-second text-slate-500 m-0">Les types de local et le matériel de {section || 'la section'} — et le local de chaque activité — se règlent dans <a href="/organisation?onglet=locaux" className="text-iip-blue hover:underline">Organisation → Locaux → <b>Par section</b></a>.</p>

      {aImprimer && (
        <Fenetre titre="Imprimer des fiches de conception" sous={`${section} · ${annee}`} large="petite" onFermer={() => setAImprimer(null)}
          pied={<>
            <button className="bouton mr-auto" onClick={() => setAImprimer(aImprimer.size === ues.length ? new Set() : new Set(ues.map(u => u.ue_num)))}>{aImprimer.size === ues.length ? 'Aucune' : 'Toutes'}</button>
            <button className="bouton bouton-fort" disabled={!aImprimer.size}
              onClick={() => { imprimerConception(section, ues.filter(u => aImprimer.has(u.ue_num)).map(u => u.ue_num), annee); setAImprimer(null); }}>
              Imprimer ({aImprimer.size})</button>
          </>}>
          <div className="space-y-1">
            {ues.map(u => (
              <label key={u.ue_num} className="flex items-center gap-2 text-sm py-0.5">
                <input type="checkbox" checked={aImprimer.has(u.ue_num)}
                  onChange={() => setAImprimer(sel => { const n = new Set(sel); n.has(u.ue_num) ? n.delete(u.ue_num) : n.add(u.ue_num); return n; })} />
                <b>UE {u.ue_num}</b> <span className="text-slate-500 truncate">{u.ue_nom || u.nom || ''}</span>
              </label>))}
          </div>
        </Fenetre>)}
      {controle && <ControleVerreAttributions section={section} annee={annee} onFermer={() => setControle(false)} onRepris={charger} />}
      <section className="carte">
        <EnteteCarte titre="Les unités" sous={`${ues.length} UE · ${ues.filter(u => !etatUE(u).points.length && u.due !== 'absente').length} prêtes`}>
          <BulleAide titre="Les unités" droite>Un clic ouvre l’UE : sa structure, ses activités, son évaluation.</BulleAide>
          <button className="bouton-sortir bouton bouton-compact" title="Les fiches de conception de toutes les UE de la section, une page par UE"
            onClick={() => setAImprimer(new Set())}>Imprimer des fiches</button>
          {passeRole(['admin', 'editeur', 'coordination']) && (
            <button className="bouton bouton-compact" title="Ce que porte le verre de chaque UE face aux attributions de l’année ; reprendre ce qui ne colle pas"
              onClick={() => setControle(true)}>Comparer aux attributions</button>)}
          {passeRole(['admin']) && ues.some(u => u.due === 'validee') && (
            <button className="bouton bouton-compact" title="Les DUE validées de la section repassent en préparation : leurs titulaires peuvent les modifier"
              onClick={() => rouvrirDUE(ues.filter(u => u.due === 'validee').map(u => u.ue_num))}>Rouvrir les DUE ({ues.filter(u => u.due === 'validee').length})</button>)}
          <button className="bouton bouton-compact" onClick={() => setOuvertes(o => o.size ? new Set() : new Set(ues.map(u => u.ue_num)))}>{ouvertes.size ? 'Tout refermer' : 'Tout ouvrir'}</button>
        </EnteteCarte>
        <div className="divide-y" style={{ borderColor: 'var(--c-filet)' }}>
          {ues.map(u => {
            const { points, auto, regle } = etatUE(u), ouverte = ouvertes.has(u.ue_num);
            // UNE UE OUVERTE, LES AUTRES SOUS UN VOILE BLANC (comme les attributions) : on voit ce qu'on fait.
            const nbOuvertes = ues.filter(x => ouvertes.has(x.ue_num)).length;
            const voilee = !ouverte && nbOuvertes > 0 && nbOuvertes < ues.length;
            const [eDue, mDue] = DUE[u.due || 'absente'];
            const pret = !points.length && u.due !== 'absente';
            return (
              <div key={u.ue_num} className={voilee ? 'voile-autres' : undefined} style={ouverte ? { borderLeft: '4px solid var(--c-principal)' } : undefined}>
                <button type="button" className="w-full text-left px-4 py-2 flex items-center gap-3 text-sm hover:bg-slate-50"
                  onClick={() => setOuvertes(o => { const n = new Set(o); n.has(u.ue_num) ? n.delete(u.ue_num) : n.add(u.ue_num); return n; })}>
                  {ouverte ? <IconChevronDown size={14} className="flex-none text-slate-500" /> : <IconChevronRight size={14} className="flex-none text-slate-400" />}
                  {/* Le nom de l'UE garde toujours sa place : sur un écran étroit, ce sont les pastilles qui passent à la ligne. */}
                  <span className="min-w-[11rem] flex-1 truncate" title={`UE ${u.ue_num} — ${u.nom || ''}`}><span className="font-semibold">UE {u.ue_num}</span> {u.nom}</span>
                  <span className="text-second text-slate-500 flex-none">{u.bloc}{u.quad ? ` · Q${String(u.quad).replace(/^Q/i, '')}` : ''} · {u.cours.length} cours</span>
                  <span className="min-w-0 flex flex-wrap justify-end gap-1.5">
                  <span className="flex-none"><BadgeAutonomie placee={auto} porte={u.autonomie_ue || 0} regle={regle} /></span>
                  <span className="pastille-etat flex-none" data-etat={eDue}>{mDue}</span>
                  {pret ? <span className="pastille-etat flex-none" data-etat="reussi">prête</span>
                    : points.filter(p => !/autonomie/.test(p)).map(p => <span key={p} className="pastille-etat flex-none" data-etat="surveiller">{p}</span>)}
                  </span>
                </button>
                {ouverte && (
                  <div className="px-4 pb-3 pl-11 space-y-2">
                    <FicheConceptionUE integre annee={annee} section={section} ueNum={u.ue_num} vueInitiale="verre" onChange={charger} />
                  </div>)}
              </div>);
          })}
        </div>
      </section>
      </>}
      
    </div>
  );
}
