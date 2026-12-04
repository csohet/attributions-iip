// (CS) Lucie — Charles Sohet
import { dec } from '../lib/nombres.js';
import { useEffect, useState } from 'react';
import { IconArrowRight } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { BulleAide, ChiffreEtat, EnteteCarte, Encadre, MenuPoints, RangeeChiffres, TuileEtat, Tableau, TableauEntete, Th, Td, Tr, TrTotal } from './ui.jsx';
import Assistant from './Assistant.jsx';
import ChargementLucie from './ChargementLucie.jsx';
import ConceptionSection from './ConceptionSection.jsx';
import { FriseEtapes } from './graphiques.jsx';

/* L'ASSISTANT « PRÉPARER L'ANNÉE » (3.5.792, Charles, 29 novembre 2026 : « un vrai assistant en plusieurs étapes, comme pour le
   croisement des AA et la DUE : préparer l'année suivante en déterminant les sections ; puis le programme prévu — couper les UE,
   la taille des groupes ; enfin la simulation sur base 1. des chiffres de l'année passée, 2. des projections » ; tranché :
   sections, blocs et nouveaux ; deux colonnes côte à côte ; l'école puis section par section).
   1. L'année et ses sections · 2. Le programme (« Concevoir la section ») · 3. La simulation. */

const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
const nf = v => Number(v || 0).toLocaleString('fr-BE', { maximumFractionDigits: 1 });
const suivante = a => { const d = Number(String(a).slice(0, 4)) + 1; return `${d}-${d + 1}`; };
const ETAPES = [
  ['annee', '1. L’année et ses sections', 'Quelles sections ouvrent, quels blocs, combien de nouveaux.'],
  ['programme', '2. Le programme de chaque section', 'Une UE par volet : sa structure, ses activités (autonomie, locaux, taille des groupes) et son évaluation, lue de la DUE. Aucun chiffre ici.'],
  ['simulation', '3. La simulation : les chiffres', 'Les effectifs, les groupes et ce que coûte l’année : avec les chiffres de l’an passé, puis avec les projections.'],
];

export default function PreparerAnnee() {
  const [annees, setAnnees] = useState([]);
  const [annee, setAnnee] = useState(() => getAnnee());
  const [etape, setEtape] = useState(() => { try { return localStorage.getItem('lucie.preparer.etape') || 'annee'; } catch { return 'annee'; } });
  const [section, setSection] = useState(() => { try { return localStorage.getItem('lucie.simu.section') || ''; } catch { return ''; } });
  /* 3.5.986 — « Mise en route de la section » quitte le schéma et vit ici (Charles, 4 décembre 2026 : « une chose, une seule
     place »). Elle s'ouvre depuis « Plus », pour la section en cours. */
  const [miseEnRoute, setMiseEnRoute] = useState(false);

  useEffect(() => { appel('/api/annees').then(l => setAnnees((Array.isArray(l) ? l : []).map(a => a.code))).catch(() => {}); }, []);
  useEffect(() => { try { localStorage.setItem('lucie.preparer.etape', etape); } catch { /* rien */ } }, [etape]);
  const choixAnnees = [...new Set([...(annees.length ? [suivante(annees[0])] : []), ...annees])];
  const i = ETAPES.findIndex(e => e[0] === etape);
  /* 3.5.1000 — UN SEUL « PLUS » (Charles : « deux boutons Plus ») : la mise en route rejoint le menu de la barre de la section. */
  const plus = [{ label: section ? `Mise en route de la section ${section}` : 'Mise en route d’une section (choisissez-la d’abord)',
    onClick: () => setMiseEnRoute(true), disabled: !section || !annees.includes(annee) }];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-nowrap">
        <h1 className="titre-ecran mb-0 flex-none">Préparer l’année</h1>
        <select className="controle" value={annee} onChange={e => setAnnee(e.target.value)}>
          {choixAnnees.map(a => <option key={a} value={a}>{a}{annees.includes(a) ? '' : ' (à créer)'}</option>)}
        </select>
        {/* 3.5.986 — l'explication de l'étape passe dans le « ? » (Charles, 4 décembre 2026) */}
        <BulleAide titre={ETAPES[i]?.[1] || 'Préparer l’année'}>{ETAPES[i]?.[2]}</BulleAide>
      </div>
      {miseEnRoute && section && annees.includes(annee) && (
        <Assistant cle="section" params={{ section, annee }} onFerme={() => setMiseEnRoute(false)} />)}
      <div className="max-w-3xl">
        <FriseEtapes choisie={etape} onChoisir={setEtape}
          etapes={ETAPES.map(([k, l, aide], j) => ({ cle: k, libelle: l.replace(/^\d+\.\s*/, ''), detail: aide, etat: j < i ? 'fait' : j === i ? 'courant' : 'avenir' }))} />
      </div>

      {etape === 'annee' && <EtapeAnnee annee={annee} existe={annees.includes(annee)} onCree={() => appel('/api/annees').then(l => setAnnees(l.map(a => a.code)))}
        onSection={s => { setSection(s); setEtape('programme'); }} />}
      {etape === 'programme' && (annees.includes(annee)
        ? <ConceptionSection integre annee={annee} section={section} onSection={setSection} plus={plus} />
        : <Encadre etat="surveiller">L’année {annee} n’existe pas encore : créez-la à l’étape 1.</Encadre>)}
      {etape === 'simulation' && <>
        {/* LES CHIFFRES SONT À L'ÉTAPE 3, ET SEULEMENT LÀ (3.5.824, projet D) : effectifs par bloc et par UE, estimations, groupes. */}
        {annees.includes(annee) && <ConceptionSection integre partie="chiffres" annee={annee} section={section} onSection={setSection} plus={plus} />}
        <EtapeSimulation annee={annee} section={section} onSection={setSection} />
      </>}

      {i < ETAPES.length - 1 && (
        <div className="flex justify-end">
          <button className="bouton inline-flex items-center gap-1.5" onClick={() => setEtape(ETAPES[i + 1][0])}>Étape suivante <IconArrowRight size={14} /></button>
        </div>)}
    </div>
  );
}

/* ── Étape 1 ─────────────────────────────────────────────────────────────────────────────────────────────────────────── */
function EtapeAnnee({ annee, existe, onCree, onSection }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const charger = () => appel(`/api/grille/preparation?annee=${encodeURIComponent(annee)}`).then(setD).catch(e => setErr(e.message));
  useEffect(() => { setD(null); charger(); }, [annee, existe]); // eslint-disable-line

  async function creer() {
    try {
      const sim = await appel('/api/annees/reprendre-structure', { method: 'POST', body: JSON.stringify({ source: d.source, cible: annee }) });
      const n = sim.compte;
      if (!(await demander(`Créer ${annee} en reprenant la structure de ${d.source}, sans les attributions ?\n`
        + `${n.ue} unités, ${n.cours} cours, ${n.organisation_ue} organisations (dates + 52 semaines), ${n.grille_activite} activités de la structure.`))) return;
      await appel('/api/annees/reprendre-structure', { method: 'POST', body: JSON.stringify({ source: d.source, cible: annee, ecrire: true }) });
      await onCree(); charger();
    } catch (e) { informer(`❌ ${e.message}`); }
  }
  async function ouvrir(s, ouverte) {
    try { await appel(`/api/ref/sections/${encodeURIComponent(s.code)}/${ouverte ? 'demasquer' : 'masquer'}`, { method: 'POST', body: JSON.stringify({ annee_scolaire: annee }) }); charger(); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function bloc(s, b, organise) {
    try { await appel('/api/grille/preparation/bloc', { method: 'PUT', body: JSON.stringify({ annee, section: s.code, bloc: b.bloc, organise }) }); charger(); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function nouveaux(s, b, v) {
    if (String(v) === String(b.nouveaux ?? '')) return;
    try { await appel('/api/grille/simulateur/effectifs', { method: 'PUT', body: JSON.stringify({ annee, section: s.code, effectifs: { [b.bloc]: v === '' ? null : Number(v) } }) }); }
    catch (e) { informer(`❌ ${e.message}`); }
  }

  if (err) return <Encadre etat="corriger">{err}</Encadre>;
  if (!d) return <ChargementLucie />;
  return (
    <div className="space-y-4">
      {!existe && (
        <Encadre etat="surveiller" titre={`L’année ${annee} n’existe pas encore`}>
          <div className="flex items-center gap-3 flex-wrap">
            <span>Elle se crée en reprenant la structure de {d.source} : unités, cours, schéma, dates décalées d’un an et la structure de chaque UE — sans les attributions.</span>
            <button className="bouton bouton-fort" onClick={creer}>Créer {annee}</button>
          </div>
        </Encadre>)}
      {existe && (
        <section className="carte">
          <EnteteCarte titre={`Les sections de ${annee}`}>
            <BulleAide titre="Les sections de l’année" droite>{`Ouvrir ou non chaque section ; les blocs organisés ; le nombre de NOUVEAUX attendus par bloc (les doubleurs se calculent). Inscrits ${d.source} pour repère.`}</BulleAide>
          </EnteteCarte>
          <Tableau dense className="!border-0 !rounded-none">
            <TableauEntete><Th>Section</Th><Th>Ouverte</Th><Th>Bloc</Th><Th>Organisé</Th><Th align="droite">UE</Th>
              <Th align="droite">Inscrits {d.source}</Th><Th align="droite">Nouveaux attendus</Th><Th /></TableauEntete>
            <tbody>
              {d.sections.flatMap(s => {
                const lignes = s.ouverte && s.blocs.length ? s.blocs : [null];
                return lignes.map((b, j) => (
                  <Tr key={`${s.code}-${b?.bloc || 'x'}`}>
                    <Td>{j === 0 && <b>{s.libelle}</b>}</Td>
                    <Td>{j === 0 && <input type="checkbox" checked={s.ouverte} onChange={e => ouvrir(s, e.target.checked)} title="Section organisée cette année" />}</Td>
                    <Td>{b?.bloc || (s.ouverte ? <span className="text-slate-400">aucune UE au schéma</span> : <span className="text-slate-400">fermée</span>)}</Td>
                    <Td>{b && <input type="checkbox" checked={b.organise} onChange={e => bloc(s, b, e.target.checked)} />}</Td>
                    <Td align="droite">{b?.nb_ue ?? ''}</Td>
                    <Td align="droite" ton="secondaire">{b ? b.inscrits_passe : ''}</Td>
                    <Td align="droite">{b && b.organise && <input className="controle !h-7 w-20 text-right" type="number" min="0" defaultValue={b.nouveaux ?? ''}
                      placeholder="—" onBlur={e => nouveaux(s, b, e.target.value)} />}</Td>
                    <Td>{j === 0 && s.ouverte && s.nb_ue > 0 && <button className="bouton bouton-compact" onClick={() => onSection(s.code)}>Le programme <IconArrowRight size={13} /></button>}</Td>
                  </Tr>));
              })}
            </tbody>
          </Tableau>
        </section>)}
    </div>
  );
}

/* ── Étape 3 ─────────────────────────────────────────────────────────────────────────────────────────────────────────── */
function Colonnes({ v }) {
  return <><Td align="droite">{nf(v.n)}</Td><Td align="droite">{nf(v.groupes)}</Td><Td align="droite">{nf(v.periodes)}</Td><Td align="droite">{dec(v.etp, 2)}</Td></>;
}
function Ecart({ a, b }) {
  const e = b.periodes - a.periodes;
  return <Td align="droite"><span style={{ color: e > 0.5 ? 'var(--c-attente)' : e < -0.5 ? 'var(--c-reussi)' : undefined }}>{e > 0 ? '+' : ''}{nf(e)}</span></Td>;
}
function EtapeSimulation({ annee, section, onSection }) {
  const [vue, setVue] = useState('ecole');
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    setD(null); setErr(null);
    const q = vue === 'ecole' ? '' : `&section=${encodeURIComponent(section)}`;
    appel(`/api/grille/simulation-annee?annee=${encodeURIComponent(annee)}${q}`).then(setD).catch(e => setErr(e.message));
  }, [annee, vue, section]);
  const entetes = <>
    <Th align="droite">Étudiants</Th><Th align="droite">Groupes</Th><Th align="droite">Pér. prof</Th><Th align="droite">ETP</Th>
  </>;
  const total = d && vue === 'ecole' ? d.sections.reduce((t, s) => {
    for (const c of ['passe', 'projete']) for (const f of ['n', 'groupes', 'periodes', 'etp']) t[c][f] += s.total[c][f];
    return t; }, { passe: { n: 0, groupes: 0, periodes: 0, etp: 0 }, projete: { n: 0, groupes: 0, periodes: 0, etp: 0 } }) : d?.total;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-nowrap">
        <div className="segments">
          <button type="button" onClick={() => setVue('ecole')} className={vue === 'ecole' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>Toute l’école</button>
          <button type="button" onClick={() => setVue('section')} className={vue === 'section' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}>Une section</button>
        </div>
        {vue === 'section' && <span className="text-second text-slate-500">{section || 'choisissez une section à l’étape 1 ou 2'}</span>}
      </div>
      {err && <Encadre etat="corriger">{err}</Encadre>}
      {!d && !err && <ChargementLucie texte="Lucie calcule les deux scénarios…" />}
      {d && total && <>
        {/* 3.5.986 — deux tuiles clés (la projection, l'écart) ; le reste en chiffres de couleur (Charles, 4 décembre 2026) */}
        <div className="grid gap-3 grid-cols-2">
          <TuileEtat taille="grande" etat="disponible" valeur={nf(total.projete.periodes)} libelle={`périodes, projection ${annee}`} precision={`${dec(total.projete.etp, 2)} ETP`} />
          <TuileEtat taille="grande" etat={total.projete.periodes > total.passe.periodes ? 'surveiller' : 'reussi'} valeur={`${total.projete.periodes >= total.passe.periodes ? '+' : ''}${nf(total.projete.periodes - total.passe.periodes)}`} libelle="écart de périodes" />
        </div>
        <RangeeChiffres>
          <ChiffreEtat etat="neutre" valeur={nf(total.passe.periodes)} libelle={`périodes, chiffres ${d.source} (${dec(total.passe.etp, 2)} ETP)`} />
          <ChiffreEtat etat={total.projete.etp > total.passe.etp ? 'surveiller' : 'reussi'} valeur={dec((total.projete.etp - total.passe.etp), 2)} libelle="écart en ETP" aide="Périodes de cours théoriques ÷ 800 et de pratique professionnelle ÷ 1 000, comme dans Pilotage." />
        </RangeeChiffres>
        <section className="carte">
          <EnteteCarte titre={vue === 'ecole' ? 'Par section' : `Par UE — ${section}`}>
            <BulleAide titre="Les deux scénarios" droite>{`1. avec les inscrits réels de ${d.source} · 2. avec les effectifs projetés de ${annee} (saisis, sinon estimés, sinon l’effectif du bloc). Le programme est celui de ${annee}.`}</BulleAide>
          </EnteteCarte>
          <div className="overflow-auto">
            <Tableau dense className="!border-0 !rounded-none">
              <TableauEntete>
                <Th>{vue === 'ecole' ? 'Section' : 'UE'}</Th>
                <Th align="centre" colSpan={4}>1. Chiffres {d.source}</Th>
                <Th align="centre" colSpan={4}>2. Projection {annee}</Th>
                <Th align="droite">Écart pér.</Th>
              </TableauEntete>
              <TableauEntete><Th />{entetes}{entetes}<Th /></TableauEntete>
              <tbody>
                <TrTotal><Td><b>Total</b></Td><Colonnes v={total.passe} /><Colonnes v={total.projete} /><Ecart a={total.passe} b={total.projete} /></TrTotal>
                {vue === 'ecole'
                  ? d.sections.map(s => (
                    <Tr key={s.section} className="cursor-pointer" onClick={() => { onSection(s.section); setVue('section'); }}>
                      <Td><b>{s.section}</b> <span className="text-slate-400">· {s.nb_ue} UE</span></Td>
                      <Colonnes v={s.total.passe} /><Colonnes v={s.total.projete} /><Ecart a={s.total.passe} b={s.total.projete} /></Tr>))
                  : d.ues.map(u => (
                    <Tr key={u.ue_num}>
                      <Td><b>UE {u.ue_num}</b> {u.nom} <span className="text-slate-400">· {u.bloc}{u.source === 'estime' ? ' · estimé' : u.source === 'bloc' ? ' · effectif du bloc' : ''}</span></Td>
                      <Colonnes v={u.passe} /><Colonnes v={u.projete} /><Ecart a={u.passe} b={u.projete} /></Tr>))}
              </tbody>
            </Tableau>
          </div>
        </section>
      </>}
    </div>
  );
}
