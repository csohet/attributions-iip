/* (CS) CONCEVOIR ET CHIFFRER LA SECTION (3.5.782, Charles, 28 novembre 2026 : « un outil de paramétrage : on passe en revue toutes
   les UE du DP, on détermine le type de locaux pour les activités, combien de places a le local ; cela permet de savoir combien
   coûte une organisation, un groupe sans dédoublement ; puis un simulateur : 10, 30, 100 étudiants — la taille de mes groupes
   dépend de mes locaux » ; tranché : un nombre par bloc, la capacité du local abaissée au besoin, « Adopter » écrit le verre ;
   le coût en périodes, en ETP et en locaux occupés).
   Trois zones : 1 les locaux de la section (type, capacité) ; 2 les étudiants par bloc et le résultat ; 3 les UE du dossier,
   activité par activité (local, maximum, groupes simulés). Le calcul est celui du serveur (`groupesPour`, routes/grille.js). */
import { useEffect, useMemo, useState } from 'react';
import { IconPlus, IconTrash, IconRefresh, IconCheck, IconBuilding } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { EnteteCarte, Encadre, TuileEtat, Tableau, TableauEntete, Th, Td, Tr } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';
import FicheConceptionUE from './FicheConceptionUE.jsx';

export function groupesPour(n, capacite, max, plafond) {
  const cap = [Number(capacite) || 0, Number(max) || 0, Number(plafond) || 0].filter(x => x > 0);
  if (!cap.length || !(Number(n) > 0)) return 1;
  return Math.max(1, Math.ceil(Number(n) / Math.min(...cap)));
}
const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
const ordreBloc = b => { const m = /(\d+)/.exec(b || ''); return (b || '').startsWith('BE') ? 10 + Number(m?.[1] || 0) : Number(m?.[1] || 99); };
const nf = v => Number(v || 0).toLocaleString('fr-BE', { maximumFractionDigits: 2 });

export default function SimulateurSection() {
  const annee = getAnnee();
  const [sections, setSections] = useState([]);
  const [section, setSection] = useState(() => { try { return localStorage.getItem('lucie.simu.section') || ''; } catch { return ''; } });
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [types, setTypes] = useState([]);
  const [eff, setEff] = useState({});
  const [fiche, setFiche] = useState(null);

  useEffect(() => { appel('/api/ref/sections').then(l => { const t = Array.isArray(l) ? l : []; setSections(t); if (!section && t[0]) setSection(t[0].code); }).catch(() => {}); }, []); // eslint-disable-line
  const charger = () => {
    if (!section) return;
    setErreur(null);
    appel(`/api/grille/simulateur?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`)
      .then(x => { setD(x); setTypes(x.types); setEff(x.effectifs || {}); }).catch(e => setErreur(e.message));
  };
  useEffect(() => { try { localStorage.setItem('lucie.simu.section', section); } catch { /* rien */ } setD(null); charger(); }, [section]); // eslint-disable-line

  const capDe = useMemo(() => new Map(types.filter(t => t.id).map(t => [t.id, Number(t.capacite) || 0])), [types]);
  const blocs = useMemo(() => [...new Set((d?.ues || []).map(u => u.bloc).filter(Boolean))].sort((a, b) => ordreBloc(a) - ordreBloc(b)), [d]);
  const nDe = u => { const v = eff[`ue:${u.ue_num}`] ?? eff[u.bloc]; return Number(v) || 0; };

  const calcul = useMemo(() => {
    const res = { groupes: 0, periodes: 0, sans: 0, etp: 0, locaux: new Map(), parUE: new Map() };
    for (const u of d?.ues || []) {
      const n = nDe(u); let pu = 0;
      for (const c of u.cours) for (const a of c.activites) {
        const g = groupesPour(n, capDe.get(a.type_local_id), a.max_groupe, c.plafond);
        const p = a.periodes_groupe * g;
        res.groupes += g; res.periodes += p; res.sans += a.periodes_groupe; pu += p;
        res.etp += p / (c.ct_pp === 'PP' ? 1000 : 800);
        const k = a.type_local_id || 0;
        const l = res.locaux.get(k) || { groupes: 0, periodes: 0 }; l.groupes += g; l.periodes += p; res.locaux.set(k, l);
      }
      res.parUE.set(u.ue_num, pu);
    }
    return res;
  }, [d, eff, capDe]); // eslint-disable-line

  if (erreur) return <Encadre etat="corriger" titre={erreur} />;
  const nomType = id => types.find(t => t.id === id)?.libelle || 'Sans local fixé';

  async function enregistrerTypes(liste) {
    try { const r = await appel('/api/grille/simulateur/types', { method: 'PUT', body: JSON.stringify({ section, types: liste }) }); setTypes(r.types); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function poserActivite(u, c, a, champs) {
    try {
      const r = await appel('/api/grille/simulateur/activite', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: u.ue_num, cours_code: c.cours_code, id: a.id,
        ...(champs.type_local_id !== undefined ? { type_local_id: champs.type_local_id } : {}),
        max_groupe: champs.max_groupe !== undefined ? champs.max_groupe : a.max_groupe }) });
      setD(x => ({ ...x, ues: x.ues.map(uu => uu.ue_num !== u.ue_num ? uu : { ...uu, cours: uu.cours.map(cc => cc.cours_code !== c.cours_code ? cc
        : { ...cc, activites: cc.activites.map(aa => aa === a ? { ...aa, ...champs, id: r.id } : aa) }) }) }));
    } catch (e) { informer(`❌ ${e.message}`); }
  }
  async function poserPlafond(u, c, v) {
    const plafond = v === '' ? null : Number(v);
    if ((plafond || null) === (c.plafond || null)) return;
    try {
      await appel('/api/grille/simulateur/plafond', { method: 'PUT', body: JSON.stringify({ annee, section, cours_code: c.cours_code, plafond }) });
      setD(x => ({ ...x, ues: x.ues.map(uu => uu.ue_num !== u.ue_num ? uu : { ...uu, cours: uu.cours.map(cc => cc.cours_code !== c.cours_code ? cc : { ...cc, plafond }) }) }));
    } catch (e) { informer(`❌ ${e.message}`); }
  }
  async function poserEffectif(cle, v) {
    setEff(x => { const y = { ...x }; if (v === '' || v === null) delete y[cle]; else y[cle] = Number(v); return y; });
    try { await appel('/api/grille/simulateur/effectifs', { method: 'PUT', body: JSON.stringify({ annee, section, effectifs: { [cle]: v === '' ? null : Number(v) } }) }); }
    catch (e) { informer(`❌ ${e.message}`); }
  }
  async function adopter() {
    try {
      const sim = await appel('/api/grille/simulateur/adopter', { method: 'POST', body: JSON.stringify({ annee, section }) });
      if (!sim.changes.length) { informer('Le verre a déjà ces groupes : rien à changer.'); return; }
      const ok = await demander(`${sim.changes.length} activité(s) changent de nombre de groupes dans le verre de ${annee} :\n`
        + sim.changes.slice(0, 12).map(x => `UE ${x.ue_num} · ${x.cours_code} ${x.activite} : ${x.avant} → ${x.apres} groupe(s)`).join('\n')
        + (sim.changes.length > 12 ? `\n… et ${sim.changes.length - 12} autre(s)` : '')
        + '\n\nLes périodes de l’enseignant suivent (périodes d’un groupe × groupes).');
      if (!ok) return;
      const r = await appel('/api/grille/simulateur/adopter', { method: 'POST', body: JSON.stringify({ annee, section, ecrire: true }) });
      informer(`${r.ecrit} activité(s) mises à jour dans le verre.`); charger();
    } catch (e) { informer(`❌ ${e.message}`); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-nowrap">
        <h1 className="titre-ecran mb-0 flex-none">Concevoir et chiffrer la section</h1>
        <select className="controle" value={section} onChange={e => setSection(e.target.value)}>
          {sections.map(s => <option key={s.code} value={s.code}>{s.libelle || s.code}</option>)}
        </select>
        <span className="text-second text-slate-500">{annee}</span>
        <button className="bouton ml-auto" onClick={charger}><IconRefresh size={14} /> Relire</button>
        <button className="bouton bouton-fort" onClick={adopter} disabled={!d}><IconCheck size={14} /> Adopter dans le verre</button>
      </div>
      {!d ? <ChargementLucie texte="Lucie relit le dossier et le verre…" /> : <>

      {/* 1 · Les locaux */}
      <section className="carte">
        <EnteteCarte titre="1. Les locaux de la section" sous="Chaque type de local et le nombre de places dont la section dispose — pas forcément toute la salle (un auditoire de 320 partagé : 150 pour la section)." />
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
          {d.registre?.length > 0 && <p className="text-mention text-slate-500">Le registre des locaux de l’école : {d.registre.map(r => `${r.type} (${r.n}, ${r.min === r.max ? r.max : `${r.min} à ${r.max}`} places)`).join(' · ')}.
            {!types.length && <> <button className="underline" onClick={() => enregistrerTypes(d.registre.map(r => ({ libelle: r.type, capacite: r.max })))}>Reprendre ces types</button></>}</p>}
        </div>
      </section>

      {/* 2 · Les étudiants et le résultat */}
      <section className="carte">
        <EnteteCarte titre="2. Les étudiants, et ce que cela coûte" sous="Un nombre par bloc ; une UE peut avoir le sien (doubleurs, UE partagée). Chaque activité : étudiants ÷ capacité du local, arrondi au-dessus." />
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap gap-4">
            {blocs.map(b => (
              <label key={b} className="flex items-center gap-2">
                <span className="font-semibold w-10">{b}</span>
                <input type="range" min="0" max="200" step="1" value={Number(eff[b]) || 0} onChange={e => setEff(x => ({ ...x, [b]: Number(e.target.value) }))}
                  onMouseUp={e => poserEffectif(b, e.target.value)} onTouchEnd={e => poserEffectif(b, e.target.value)} onKeyUp={e => poserEffectif(b, e.target.value)} />
                <input className="controle !h-8 w-16 text-right" type="number" min="0" value={eff[b] ?? ''} placeholder="0"
                  onChange={e => setEff(x => ({ ...x, [b]: e.target.value === '' ? undefined : Number(e.target.value) }))} onBlur={e => poserEffectif(b, e.target.value)} />
                <span className="text-second text-slate-500">étudiants</span>
              </label>))}
          </div>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <TuileEtat taille="grande" etat="neutre" valeur={nf(calcul.periodes)} libelle="périodes de professeur" precision={`sans dédoublement : ${nf(calcul.sans)}`} />
            <TuileEtat taille="grande" etat="neutre" valeur={nf(calcul.groupes)} libelle="groupes, toutes activités" />
            <TuileEtat taille="grande" etat="neutre" valeur={calcul.etp.toFixed(2)} libelle="charge en ETP" aide="Périodes de cours théoriques ÷ 800 et de pratique professionnelle ÷ 1 000, comme dans Pilotage." />
            <TuileEtat taille="grande" etat="neutre" valeur={nf(calcul.periodes - calcul.sans)} libelle="périodes dues aux dédoublements" />
          </div>
          <Tableau>
            <TableauEntete><Th>Locaux occupés</Th><Th align="droite">Capacité</Th><Th align="droite">Groupes</Th><Th align="droite">Périodes</Th></TableauEntete>
            <tbody>{[...calcul.locaux.entries()].sort((a, b) => b[1].periodes - a[1].periodes).map(([k, l]) => (
              <Tr key={k}><Td>{k ? nomType(k) : <span className="text-slate-500">Sans local fixé (un seul groupe)</span>}</Td><Td align="droite">{k ? capDe.get(k) : '—'}</Td>
                <Td align="droite">{l.groupes}</Td><Td align="droite">{nf(l.periodes)}</Td></Tr>))}</tbody>
          </Tableau>
        </div>
      </section>

      {/* 3 · Les UE */}
      <section className="carte">
        <EnteteCarte titre="3. Les UE du dossier, activité par activité" sous="Le local de chaque activité, et au besoin un maximum plus bas que la salle. Les activités viennent du verre ; un cours non découpé compte comme une seule activité." />
        <div className="p-4">
          <Tableau>
            <TableauEntete><Th>UE · cours · activité</Th><Th largeur="14rem">Local</Th><Th align="droite" largeur="6rem">Max.</Th>
              <Th align="droite" largeur="6rem">Pér./groupe</Th><Th align="droite" largeur="5rem">Groupes</Th><Th align="droite" largeur="6rem">Pér. prof</Th></TableauEntete>
            <tbody>
              {blocs.concat((d.ues.some(u => !u.bloc) ? [''] : [])).map(b => [
                <tr key={`b${b}`} className="tab-repere"><td colSpan={6} className="px-3 py-1.5 font-semibold">{b || 'Sans bloc'} — {eff[b] ? `${eff[b]} étudiants` : 'effectif à poser'}</td></tr>,
                ...d.ues.filter(u => u.bloc === b).flatMap(u => {
                  const n = nDe(u);
                  return [
                    <Tr key={`u${u.ue_num}`}><Td><b>UE {u.ue_num}</b> {u.nom}
                      <button className="bouton bouton-compact ml-2" onClick={() => setFiche(u.ue_num)} title="Modules, évaluation, remédiation, autonomie, ce que reçoit l’étudiant">Concevoir</button></Td><Td ton="secondaire">{u.quad ? `Q${String(u.quad).replace(/^Q/i, '')}` : ''}</Td>
                      <Td align="droite" colSpan={2}><span className="text-second text-slate-500 mr-1">étudiants</span>
                        <input className="controle !h-7 w-16 text-right" type="number" min="0" value={eff[`ue:${u.ue_num}`] ?? ''} placeholder={String(eff[u.bloc] ?? '')}
                          title="Laisser vide : l'effectif du bloc" onChange={e => setEff(x => ({ ...x, [`ue:${u.ue_num}`]: e.target.value === '' ? undefined : Number(e.target.value) }))}
                          onBlur={e => poserEffectif(`ue:${u.ue_num}`, e.target.value)} /></Td>
                      <Td align="droite" ton="secondaire">{n || '—'}</Td><Td align="droite" ton="fort">{nf(calcul.parUE.get(u.ue_num))}</Td></Tr>,
                    ...u.cours.flatMap(c => c.activites.map((a, i) => {
                      const g = groupesPour(n, capDe.get(a.type_local_id), a.max_groupe, c.plafond);
                      return (
                        <Tr key={`${u.ue_num}-${c.cours_code}-${a.id || 'x'}-${i}`}>
                          <Td><span className="pl-4 text-slate-600">{i === 0 ? <b>{c.cours_code}</b> : <span className="invisible"><b>{c.cours_code}</b></span>} {a.libelle}</span>
                            {i === 0 && <span className="ml-2 text-second text-slate-500 whitespace-nowrap" title="Plafond de groupe du cours, pour l'année : vaut pour toutes ses activités">
                              plafond <input className="controle !h-7 w-14 text-right" type="number" min="1" defaultValue={c.plafond || ''} placeholder="—"
                                onBlur={e => poserPlafond(u, c, e.target.value)} /></span>}</Td>
                          <Td>{a.nb_locaux > 1 ? <span className="text-second text-slate-500" title="Plusieurs locaux cochés dans le croisement : le plus petit fixe la taille des groupes">
                              {a.nb_locaux} locaux · {types.find(t => t.id === a.type_local_id)?.libelle || '—'}</span> :
                            <select className="controle !h-8 w-full" value={a.type_local_id || ''} onChange={e => poserActivite(u, c, a, { type_local_id: e.target.value ? Number(e.target.value) : null, nb_locaux: e.target.value ? 1 : 0 })}>
                            <option value="">— sans local fixé —</option>
                            {types.filter(t => t.id).map(t => <option key={t.id} value={t.id}>{t.libelle} · {t.capacite}</option>)}
                          </select>}</Td>
                          <Td align="droite"><input className="controle !h-8 w-16 text-right" type="number" min="1" defaultValue={a.max_groupe || ''} placeholder="—"
                            onBlur={e => { const v = e.target.value ? Number(e.target.value) : null; if (v !== (a.max_groupe || null)) poserActivite(u, c, a, { max_groupe: v }); }} /></Td>
                          <Td align="droite">{nf(a.periodes_groupe)}</Td>
                          <Td align="droite"><span className={g > 1 ? 'font-semibold' : ''} style={g > 1 ? { color: 'var(--c-attente)' } : undefined}>{g}</span></Td>
                          <Td align="droite">{nf(a.periodes_groupe * g)}</Td>
                        </Tr>);
                    })),
                  ];
                }),
              ])}
            </tbody>
          </Tableau>
        </div>
      </section>
      </>}
      {fiche && <FicheConceptionUE section={section} ueNum={fiche} onFermer={() => { setFiche(null); charger(); }} />}
    </div>
  );
}
