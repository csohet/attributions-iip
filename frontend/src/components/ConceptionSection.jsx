// (CS) Lucie — Charles Sohet
import { useEffect, useMemo, useState } from 'react';
import { IconPlus, IconX, IconTrash, IconRefresh, IconCheck, IconBuilding, IconScissors, IconAlertTriangle, IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { EnteteCarte, Encadre, TuileEtat, Tableau, TableauEntete, Th, Td, Tr, TrGroupe } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';
import FicheConceptionUE from './FicheConceptionUE.jsx';
import { groupesPour } from '../lib/groupes.js';
import { versAttributions } from '../pages/GrilleOrganisation.jsx';

/* CONCEVOIR LA SECTION (3.5.789, Charles, 29 novembre 2026 : « cet outil est super ; il suffit de le mélanger avec le labo et le
   verre ; simplifions ; on ajoute la possibilité de couper les cours et placer l'autonomie » ; tranché : trois écrans en un —
   « Concevoir et chiffrer », le croisement et le verre —, couper sur la ligne du cours, les chiffres à droite et repliables).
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
const recu = c => c.activites.filter(a => a.vu_etudiant !== false && a.nature !== 'seconde_session').reduce((t, a) => t + (Number(a.periodes_groupe) || 0), 0);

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

export default function ConceptionSection({ annee: anneeImposee, section: sectionImposee, onSection, integre = false }) {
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
  const [nouveau, setNouveau] = useState('');
  const [chiffres, setChiffres] = useState(() => { try { return localStorage.getItem('lucie.conception.chiffres') !== 'non'; } catch { return true; } });
  const [fiche, setFiche] = useState(null);
  const [proj, setProj] = useState(null);

  useEffect(() => { appel('/api/ref/sections').then(l => { const t = Array.isArray(l) ? l : []; setSections(t); if (!section && t[0]) setSection(t[0].code); }).catch(() => {}); }, []); // eslint-disable-line
  const charger = () => {
    if (!section) return;
    setErreur(null);
    appel(`/api/grille/croisement-locaux?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`)
      .then(x => {
        setD({ ...x, ues: x.ues.map(u => ({ ...u, cours: u.cours.map(c => ({ ...c, activites: c.activites.map(a => ({ ...a, nature: natureDe(a, x.types_activite) })) })) })) });
        setTypes(x.types); setEff(x.effectifs || {});
      }).catch(e => setErreur(e.message));
    appel(`/api/grille/projection?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`)
      .then(x => setProj(new Map(x.ues.map(u => [u.ue_num, { ...u, annees: x.annees, actuelle: x.actuelle }])))).catch(() => setProj(null));
  };
  useEffect(() => { try { localStorage.setItem('lucie.simu.section', section); } catch { /* rien */ } setD(null); setBloc(''); charger(); }, [section, annee]); // eslint-disable-line
  useEffect(() => { try { localStorage.setItem('lucie.conception.chiffres', chiffres ? 'oui' : 'non'); } catch { /* rien */ } }, [chiffres]);

  const capDe = useMemo(() => new Map(types.filter(t => t.id).map(t => [t.id, Number(t.capacite) || 0])), [types]);
  const blocs = useMemo(() => [...new Set((d?.ues || []).map(u => u.bloc).filter(Boolean))].sort((a, b) => ordreBloc(a) - ordreBloc(b)), [d]);
  const nDe = u => Number(eff[`ue:${u.ue_num}`] ?? eff[u.bloc]) || 0;
  const ues = (d?.ues || []).filter(u => !bloc || u.bloc === bloc);
  const materiels = d?.materiels || [];

  const calcul = useMemo(() => {
    const res = { groupes: 0, periodes: 0, sans: 0, etp: 0, sousDossier: 0, sansLocal: 0, locaux: new Map() };
    for (const u of ues) {
      const n = nDe(u);
      for (const c of u.cours) {
        if (c.dp && recu(c) + 0.01 < c.dp) res.sousDossier++;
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
  }, [d, eff, capDe, bloc]); // eslint-disable-line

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
    try { await appel('/api/grille/simulateur/effectifs', { method: 'PUT', body: JSON.stringify({ annee, section, effectifs: { [cle]: v === '' ? null : Number(v) } }) }); }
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
  const nbCol = 7 + materiels.length + (chiffres ? 2 : 0);
  const typesPourUE = u => (d?.types_activite || []).filter(t => t.ue_num == null || t.ue_num === u.ue_num);
  const nomType = id => types.find(t => t.id === id)?.libelle || 'Sans local coché';

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-nowrap">
        {!integre && <h1 className="titre-ecran mb-0 flex-none">Concevoir la section</h1>}
        <select className="controle" value={section} onChange={e => setSection(e.target.value)}>
          {sections.map(s => <option key={s.code} value={s.code}>{s.libelle || s.code}</option>)}
        </select>
        <select className="controle" value={bloc} onChange={e => setBloc(e.target.value)}>
          <option value="">Tous les blocs</option>
          {blocs.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
        <span className="text-second text-slate-500 flex-none">{annee}</span>
        <button className="bouton ml-auto" onClick={charger}><IconRefresh size={14} /> Relire</button>
        <button className="bouton" onClick={reprendreEstimations} disabled={!d}
          title="Poser l’effectif de chaque UE d’après le taux de réussite des 3 dernières années, les prérequis et le doublement">Reprendre les estimations</button>
        <button className="bouton" onClick={() => versAttributions(section, annee)} disabled={!d}
          title="Créer les lignes d’attribution depuis ce découpage : une par activité et par groupe, « à désigner »"><IconPlus size={14} /> Attributions</button>
        <button className="bouton bouton-fort" onClick={adopter} disabled={!d}><IconCheck size={14} /> Adopter les groupes</button>
      </div>
      {!d ? <ChargementLucie texte="Lucie relit le dossier et la conception…" /> : <>

      <section className="carte">
        <EnteteCarte titre="Les locaux et le matériel de la section"
          sous="Chaque type de local avec les places dont la section dispose (un auditoire partagé : la part de la section), puis le matériel qu’une activité peut demander." />
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {types.map((t, i) => (
              <div key={t.id || `n${i}`} className="flex items-center gap-1.5 border rounded-champ px-2 py-1" style={{ borderColor: 'var(--c-filet)' }}>
                <IconBuilding size={14} className="text-slate-400" />
                <input className="controle !h-8 w-44" value={t.libelle} onChange={e => setTypes(ts => ts.map((x, j) => j === i ? { ...x, libelle: e.target.value } : x))}
                  onBlur={() => enregistrerTypes(types)} placeholder="Auditoire" />
                <input className="controle !h-8 w-20 text-right" type="number" min="0" value={t.capacite}
                  onChange={e => setTypes(ts => ts.map((x, j) => j === i ? { ...x, capacite: e.target.value } : x))} onBlur={() => enregistrerTypes(types)} />
                <span className="text-second text-slate-500">places</span>
                <button className="text-slate-400 hover:text-red-700" title="Retirer ce type" onClick={() => enregistrerTypes(types.filter((_, j) => j !== i))}><IconTrash size={14} /></button>
              </div>))}
            <button className="bouton" onClick={() => enregistrerTypes([...types, { libelle: 'Nouveau local', capacite: 20 }])}><IconPlus size={14} /> Un type de local</button>
          </div>
          {/* LA SECTION CHOISIT SES LOCAUX DANS LE REGISTRE DE L'ÉCOLE (3.5.816) : cocher ajoute le type (à la capacité du plus grand
              local), décocher le retire. Les places se saisissent dans Organisation → Locaux. */}
          {d.registre?.length > 0 && (
            <div className="space-y-1">
              <div className="text-second text-slate-500">Les locaux du registre de l’école (Organisation → Locaux) — cochez ceux de la section :</div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {d.registre.map(r => {
                  const pris = types.find(t => String(t.libelle || '').trim().toLowerCase() === String(r.type).trim().toLowerCase());
                  return (
                    <label key={r.type} className="inline-flex items-center gap-1.5 text-second cursor-pointer">
                      <input type="checkbox" checked={!!pris} onChange={() => enregistrerTypes(pris ? types.filter(t => t !== pris) : [...types, { libelle: r.type, capacite: Number(r.max) || 0 }])} />
                      {r.type} <span className="text-slate-400">({r.n}{r.max ? ` · ${r.min && r.min !== r.max ? `${r.min} à ${r.max}` : r.max} pl.` : ' · places à saisir'})</span>
                    </label>);
                })}
              </div>
            </div>)}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-second text-slate-500">Matériel :</span>
            {materiels.map(m => (
              <span key={m.id} className="pastille-etat inline-flex items-center gap-1" data-etat="neutre">
                {m.libelle}<button type="button" title="Retirer ce matériel" onClick={() => poserMateriels(materiels.filter(x => x.id !== m.id))}><IconX size={12} /></button>
              </span>))}
            <input className="controle !h-8 w-52" placeholder="Ajouter un matériel" value={nouveau} onChange={e => setNouveau(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && nouveau.trim()) poserMateriels([...materiels, { libelle: nouveau.trim() }]); }} />
            <button type="button" className="bouton bouton-compact" disabled={!nouveau.trim()} onClick={() => poserMateriels([...materiels, { libelle: nouveau.trim() }])}><IconPlus size={14} /> Ajouter</button>
          </div>
        </div>
      </section>

      <section className="carte">
        <EnteteCarte titre="Les étudiants, et ce que cela coûte" sous="Un nombre par bloc ; une UE peut avoir le sien. Groupes = étudiants ÷ le plus petit des plafonds (local, cours, activité), arrondi au-dessus." />
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap gap-4">
            {blocs.map(b => (
              <label key={b} className="flex items-center gap-2">
                <span className="font-semibold w-10">{b}</span>
                <input className="controle !h-8 w-16 text-right" type="number" min="0" value={eff[b] ?? ''} placeholder="0"
                  onChange={e => setEff(x => ({ ...x, [b]: e.target.value === '' ? undefined : Number(e.target.value) }))} onBlur={e => poserEffectif(b, e.target.value)} />
                <span className="text-second text-slate-500">étudiants</span>
              </label>))}
          </div>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
            <TuileEtat taille="grande" etat="neutre" valeur={nf(calcul.periodes)} libelle="périodes de professeur" precision={`sans dédoublement : ${nf(calcul.sans)}`} />
            <TuileEtat taille="grande" etat="neutre" valeur={calcul.etp.toFixed(2)} libelle="charge en ETP" aide="Périodes de cours théoriques ÷ 800 et de pratique professionnelle ÷ 1 000, comme dans Pilotage." />
            <TuileEtat taille="grande" etat="neutre" valeur={nf(calcul.groupes)} libelle="groupes, toutes activités" />
            <TuileEtat taille="grande" etat={calcul.sousDossier ? 'corriger' : 'reussi'} valeur={calcul.sousDossier} libelle="cours sous le dossier" aide="Un étudiant doit recevoir au moins les périodes du dossier pédagogique pour chaque cours (seconde session exceptée)." />
            <TuileEtat taille="grande" etat={calcul.sansLocal ? 'surveiller' : 'reussi'} valeur={calcul.sansLocal} libelle="activités sans local" />
          </div>
          {calcul.locaux.size > 0 && (
            <p className="text-second text-slate-600">Locaux occupés : {[...calcul.locaux.entries()].sort((a, b) => b[1].periodes - a[1].periodes)
              .map(([k, l]) => `${nomType(k)} — ${l.groupes} groupe(s), ${nf(l.periodes)} p.`).join(' · ')}</p>)}
        </div>
      </section>

      <section className="carte">
        <EnteteCarte titre="Unités, cours et activités" sous="Couper un cours (✂), placer l’autonomie, fixer les plafonds, cocher où chaque activité peut se donner.">
          <button className="bouton bouton-compact" onClick={() => setChiffres(x => !x)}>
            {chiffres ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />} Les chiffres</button>
        </EnteteCarte>
        <div className="overflow-auto max-h-[75vh]">
          <Tableau dense className="!border-0 !rounded-none">
            <TableauEntete className="sticky top-0 z-10">
              <Th className="min-w-[17rem]">Unité · cours · activité</Th>
              <Th className="min-w-[16rem]">Type · évaluation</Th>
              <Th className="min-w-[10.5rem]">Nature</Th>
              <Th align="droite" className="w-24" title="Périodes d’un groupe = ce que vit l’étudiant ; sur le cours : l’autonomie placée">Pér. / groupe · auto.</Th>
              <Th align="droite" className="w-20" title="Plafond du cours (ligne du cours) et de l’activité">Plafond</Th>
              <Th className="min-w-[15rem]" title="Le local où l’activité se donne : sa capacité fixe la taille des groupes">Local</Th>
              {materiels.map(m => <EnteteVertical key={`m${m.id}`} titre={m.libelle} compte={ues.reduce((s, u) => s + u.cours.reduce((x, c) => x + c.activites.filter(a => (a.materiels || []).includes(m.id)).length, 0), 0)} />)}
              {chiffres && <Th align="droite" className="w-16">Groupes</Th>}
              {chiffres && <Th align="droite" className="w-20">Pér. prof</Th>}
              <Th className="w-8" />
            </TableauEntete>
            <tbody>
              {ues.map(u => {
                const n = nDe(u);
                const auto = u.cours.reduce((t, c) => t + (Number(c.autonomie_placee) || 0), 0);
                return [
                  <TrGroupe key={`u${u.ue_num}`}><td colSpan={nbCol} className="px-3 py-1.5">
                    <div className="flex items-center gap-3 flex-wrap">
                      <b>UE {u.ue_num} {u.nom}</b>
                      <span className="text-slate-500">{u.bloc || 'sans bloc'}{u.quad ? ` · Q${String(u.quad).replace(/^Q/i, '')}` : ''}</span>
                      <span className="text-second text-slate-500">étudiants
                        <input className="controle !h-7 w-16 text-right ml-1" type="number" min="0" value={eff[`ue:${u.ue_num}`] ?? ''} placeholder={String(eff[u.bloc] ?? '')}
                          title="Vide : l’effectif du bloc" onChange={e => setEff(x => ({ ...x, [`ue:${u.ue_num}`]: e.target.value === '' ? undefined : Number(e.target.value) }))}
                          onBlur={e => poserEffectif(`ue:${u.ue_num}`, e.target.value)} /></span>
                      {(() => { const p = proj?.get(u.ue_num); if (!p) return null;
                        const pc = v => (v == null ? '—' : `${Math.round(v * 100)} %`);
                        const titre = [`Réussite ${p.annees[0]} → ${p.annees[2]} : ${pc(p.taux)} (`
                          + p.par_annee.map(a => `${a.annee.slice(2, 4)}-${a.annee.slice(7)} : ${a.reussis}/${a.decides}`).join(' · ') + ')',
                          `Doublement : ${pc(p.doublement)} des non-réussis se réinscrivent`, `Inscrits ${p.actuelle} : ${p.inscrits_actuels}`, ...p.detail].join('\n');
                        return <span className="pastille-etat cursor-help" data-etat={p.estimation == null ? 'neutre' : 'disponible'} title={titre}>
                          estimé {p.estimation ?? '?'} · réussite {pc(p.taux)}</span>; })()}
                      <span className="text-second" style={{ color: auto > u.autonomie_ue + 0.01 ? 'var(--c-refuse)' : auto + 0.01 < u.autonomie_ue ? 'var(--c-attente)' : undefined }}
                        title="Autonomie placée sur les cours / autonomie de l’UE (dossier)">autonomie {nf(auto)} / {nf(u.autonomie_ue)} p.</span>
                      <button className="bouton bouton-compact ml-auto" onClick={() => setFiche(u.ue_num)} title="La fiche de conception de l’UE : modules, évaluation, ce que reçoit l’étudiant">Fiche de l’UE</button>
                    </div>
                  </td></TrGroupe>,
                  ...u.cours.flatMap(c => {
                    const r = recu(c), ok = !c.dp || r + 0.01 >= c.dp;
                    return [
                      <Tr key={`c${u.ue_num}-${c.cours_code}`}>
                        <Td><div className="flex items-center gap-2 pl-2">
                          <b>{c.cours_code}</b><span className="truncate">{c.nom}</span>
                          <span className="pastille-etat flex-none" data-etat={ok ? 'reussi' : 'corriger'} title={`Dossier : ${c.dp} p. · l’étudiant reçoit ${nf(r)} p. (seconde session exceptée)`}>
                            {ok ? <IconCheck size={11} className="inline -mt-0.5" /> : <IconAlertTriangle size={11} className="inline -mt-0.5" />} {nf(r)} / {c.dp} p.</span>
                          <button className="bouton bouton-compact flex-none" title="Couper le cours : ajouter une activité" onClick={() => couper(u, c)}><IconScissors size={13} /> Couper</button>
                        </div></Td>
                        <Td colSpan={2}><select className="controle !h-7 w-full min-w-[15rem]" value={c.evaluation_mode} onChange={e => poserCours(u, c, { evaluation_mode: e.target.value })}>
                          {MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Td>
                        <Td align="droite"><input className="controle !h-7 w-16 text-right" type="number" min="0" step="0.5" key={`au${c.autonomie_placee}`} defaultValue={c.autonomie_placee || ''} placeholder="0"
                          title="Périodes d’autonomie placées sur ce cours" onBlur={e => { const v = Number(e.target.value) || 0; if (v !== (Number(c.autonomie_placee) || 0)) poserCours(u, c, { autonomie_placee: v }); }} /></Td>
                        <Td align="droite"><input className="controle !h-7 w-14 text-right" type="number" min="1" defaultValue={c.plafond || ''} placeholder="—"
                          title={`Plafond de groupe du cours ${c.cours_code}`} onBlur={e => poserPlafond(u, c, e.target.value)} /></Td>
                        <td colSpan={1 + materiels.length + (chiffres ? 2 : 0) + 1} />
                      </Tr>,
                      ...c.activites.map((a, i) => {
                        const g = groupesPour(n, capDe.get(a.type_local_id), a.max_groupe, c.plafond);
                        return (
                          <Tr key={`a${u.ue_num}-${c.cours_code}-${a.id || 'x'}-${i}`}>
                            <Td><span className="pl-8 text-slate-600">{a.libelle || 'Activité'}</span>
                              {!(a.locaux || []).length && <span className="ml-2 text-mention" style={{ color: 'var(--c-attente)' }}>aucun local</span>}</Td>
                            <Td><select className="controle !h-7 w-full min-w-[15rem]" title={a.libelle || ''} value={a.activite_id || ''} onChange={e => {
                                const t = typesPourUE(u).find(x => x.id === Number(e.target.value));
                                poserAct(u, c, i, { activite_id: t?.id || null, libelle: t?.libelle || '' }, { activite_id: t?.id || null }); }}>
                              {!a.activite_id && <option value="">—</option>}
                              {a.activite_id && !typesPourUE(u).some(t => t.id === a.activite_id) && <option value={a.activite_id}>{a.libelle}</option>}
                              {typesPourUE(u).map(t => <option key={t.id} value={t.id}>{t.libelle}</option>)}</select></Td>
                            <Td><select className="controle !h-7 w-full min-w-[10rem]" value={a.nature} onChange={e => poserAct(u, c, i, { nature: e.target.value })}>
                              {NATURES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Td>
                            <Td align="droite"><input className="controle !h-7 w-16 text-right" type="number" min="0" step="0.5" key={`pg${a.id}-${a.periodes_groupe}`} defaultValue={a.periodes_groupe || ''} placeholder="0"
                              onBlur={e => { const v = Number(e.target.value) || 0; if (v !== (Number(a.periodes_groupe) || 0)) poserAct(u, c, i, { periodes_groupe: v }); }} /></Td>
                            <Td align="droite"><input className="controle !h-7 w-14 text-right" type="number" min="1" defaultValue={a.max_groupe || ''} placeholder={c.plafond ? String(c.plafond) : '—'}
                              title={`Plafond de l’activité « ${a.libelle} »`} onBlur={e => poserMax(u, c, i, e.target.value)} /></Td>
                            {/* UN LOCAL, CHOISI DANS UNE LISTE (3.5.821, Charles : « pas une coche, un sélecteur — c'est lié au cours : on fait
                                des RX dans un labo de RX »). Les locaux de la section d'abord, puis ceux du registre de l'école. */}
                            <Td><select className="controle !h-7 w-full min-w-[14rem]" value={a.type_local_id || ''} onChange={e => poserLocal(u, c, i, e.target.value)}>
                              <option value="">— à choisir —</option>
                              {types.map(t => <option key={t.id} value={t.id}>{t.libelle}{t.capacite ? ` · ${t.capacite} pl.` : ''}</option>)}
                              {(d.registre || []).some(r => !types.some(t => String(t.libelle).toLowerCase() === String(r.type).toLowerCase())) && (
                                <optgroup label="Autres locaux de l’école">
                                  {(d.registre || []).filter(r => !types.some(t => String(t.libelle).toLowerCase() === String(r.type).toLowerCase()))
                                    .map(r => <option key={r.type} value={`reg:${r.type}`}>{r.type}{r.max ? ` · ${r.max} pl.` : ''}</option>)}
                                </optgroup>)}
                            </select></Td>
                            {materiels.map(m => (<Td key={`m${m.id}`} align="centre" className="!px-1">
                              <input type="checkbox" checked={(a.materiels || []).includes(m.id)} onChange={() => basculer(u, c, i, 'materiel_id', m.id)} title={`${a.libelle} — ${m.libelle}`} /></Td>))}
                            {chiffres && <Td align="droite"><span className={g > 1 ? 'font-semibold' : ''} style={g > 1 ? { color: 'var(--c-attente)' } : undefined}
                              title={a.groupes !== g ? `La structure en porte ${a.groupes} — « Adopter les groupes » pour l’aligner` : undefined}>{g}{a.groupes !== g ? '*' : ''}</span></Td>}
                            {chiffres && <Td align="droite">{nf((Number(a.periodes_groupe) || 0) * g)}</Td>}
                            <Td align="centre">{c.activites.length > 1 && a.id &&
                              <button className="text-slate-400 hover:text-red-700" title="Retirer cette activité" onClick={() => retirer(u, c, i)}><IconTrash size={14} /></button>}</Td>
                          </Tr>);
                      }),
                    ];
                  }),
                ];
              })}
            </tbody>
          </Tableau>
        </div>
      </section>
      </>}
      {fiche && <FicheConceptionUE section={section} ueNum={fiche} onFermer={() => { setFiche(null); charger(); }} />}
    </div>
  );
}
