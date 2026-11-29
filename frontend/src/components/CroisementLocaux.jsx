// (CS) Lucie — Charles Sohet
import { useEffect, useMemo, useState } from 'react';
import { IconPlus, IconX, IconAlertTriangle } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { informer } from '../lib/dialogue.jsx';
import { EnteteCarte, Encadre, Tableau, TableauEntete, Th, Td, Tr, TrGroupe } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';

/* LE CROISEMENT ACTIVITÉS × LOCAUX ET MATÉRIEL (3.5.786, Charles, 29 novembre 2026 : « un outil comme pour AA × cours, de
   croisement locaux × cours » ; tranché : une case = l'activité PEUT se donner là, plusieurs cases possibles, et le matériel).
   Lignes : les unités du schéma de la section, leurs cours, leurs activités (le verre de l'année). Colonnes : les types de locaux
   de la section (réglés dans « Concevoir et chiffrer »), puis le matériel. Parmi les locaux cochés, celui qui a la plus petite
   capacité fixe la taille des groupes (case cerclée). */

const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
const ordreBloc = b => { const m = /(\d+)/.exec(b || ''); return (b || '').startsWith('BE') ? 10 + Number(m?.[1] || 0) : Number(m?.[1] || 99); };

function EnteteVertical({ titre, sous, compte }) {
  return (
    <Th align="centre" className="!px-1 align-bottom w-10">
      <div className="flex flex-col items-center gap-1 pb-1">
        <span className="whitespace-nowrap" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', maxHeight: '11rem' }} title={titre}>
          {titre}{sous ? <span className="text-slate-400"> · {sous}</span> : null}
        </span>
        <span className="text-mention text-slate-400 tabular-nums" title="Activités cochées">{compte}</span>
      </div>
    </Th>
  );
}

export default function CroisementLocaux() {
  const annee = getAnnee();
  const [sections, setSections] = useState([]);
  const [section, setSection] = useState(() => { try { return localStorage.getItem('lucie.simu.section') || ''; } catch { return ''; } });
  const [bloc, setBloc] = useState('');
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [nouveau, setNouveau] = useState('');

  useEffect(() => { appel('/api/ref/sections').then(l => { const t = Array.isArray(l) ? l : []; setSections(t); if (!section && t[0]) setSection(t[0].code); }).catch(() => {}); }, []); // eslint-disable-line
  const charger = () => {
    if (!section) return;
    setErreur(null);
    appel(`/api/grille/croisement-locaux?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`)
      .then(setD).catch(e => setErreur(e.message));
  };
  useEffect(() => { try { localStorage.setItem('lucie.simu.section', section); } catch { /* rien */ } setD(null); setBloc(''); charger(); }, [section]); // eslint-disable-line

  const blocs = useMemo(() => [...new Set((d?.ues || []).map(u => u.bloc).filter(Boolean))].sort((a, b) => ordreBloc(a) - ordreBloc(b)), [d]);
  const ues = (d?.ues || []).filter(u => !bloc || u.bloc === bloc);
  const toutes = ues.flatMap(u => u.cours.flatMap(c => c.activites));
  const compte = (cle, id) => toutes.filter(a => (a[cle] || []).includes(id)).length;
  const sansLocal = toutes.filter(a => !(a.locaux || []).length).length;

  async function basculer(u, c, i, champ, id) {
    const cle = champ === 'type_local_id' ? 'locaux' : 'materiels';
    const a = c.activites[i];
    const coche = !(a[cle] || []).includes(id);
    const maj = champs => setD(x => ({ ...x, ues: x.ues.map(uu => uu.ue_num !== u.ue_num ? uu : { ...uu, cours: uu.cours.map(cc => cc.cours_code !== c.cours_code ? cc
      : { ...cc, activites: cc.activites.map((aa, j) => j === i ? { ...aa, ...champs } : aa) }) }) }));
    maj({ [cle]: coche ? [...(a[cle] || []), id] : (a[cle] || []).filter(x => x !== id) });
    try {
      const r = await appel('/api/grille/croisement-locaux', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: u.ue_num,
        cours_code: c.cours_code, id: a.id, [champ]: id, coche }) });
      maj({ id: r.id, type_local_id: r.type_local_id });
    } catch (e) { informer(`❌ ${e.message}`); charger(); }
  }

  async function poserPlafond(u, c, v) {
    const plafond = v === '' ? null : Number(v);
    if ((plafond || null) === (c.plafond || null)) return;
    try {
      await appel('/api/grille/simulateur/plafond', { method: 'PUT', body: JSON.stringify({ annee, section, cours_code: c.cours_code, plafond }) });
      setD(x => ({ ...x, ues: x.ues.map(uu => uu.ue_num !== u.ue_num ? uu : { ...uu, cours: uu.cours.map(cc => cc.cours_code !== c.cours_code ? cc : { ...cc, plafond }) }) }));
    } catch (e) { informer(`❌ ${e.message}`); }
  }

  async function poserMax(u, c, i, v) {
    const a = c.activites[i];
    const max = v === '' ? null : Number(v);
    if ((max || null) === (a.max_groupe || null)) return;
    try {
      const r = await appel('/api/grille/simulateur/activite', { method: 'PUT', body: JSON.stringify({ annee, section, ue_num: u.ue_num,
        cours_code: c.cours_code, id: a.id, max_groupe: max }) });
      setD(x => ({ ...x, ues: x.ues.map(uu => uu.ue_num !== u.ue_num ? uu : { ...uu, cours: uu.cours.map(cc => cc.cours_code !== c.cours_code ? cc
        : { ...cc, activites: cc.activites.map((aa, j) => j === i ? { ...aa, max_groupe: max, id: r.id } : aa) }) }) }));
    } catch (e) { informer(`❌ ${e.message}`); }
  }

  async function poserMateriels(liste) {
    try {
      const r = await appel('/api/grille/simulateur/materiels', { method: 'PUT', body: JSON.stringify({ section, materiels: liste }) });
      setD(x => ({ ...x, materiels: r.materiels })); setNouveau('');
      if (liste.length < (d?.materiels || []).length) charger();
    } catch (e) { informer(`❌ ${e.message}`); }
  }

  const types = d?.types || [];
  const materiels = d?.materiels || [];
  const nbCol = 3 + types.length + materiels.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-nowrap items-center gap-2">
        <select className="controle" value={section} onChange={e => setSection(e.target.value)}>
          {sections.map(s => <option key={s.code} value={s.code}>{s.libelle || s.code}</option>)}
        </select>
        <select className="controle" value={bloc} onChange={e => setBloc(e.target.value)}>
          <option value="">Tous les blocs</option>
          {blocs.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
        <span className="text-second text-slate-500 min-w-0 truncate">{annee} · une case = l’activité peut se donner là ; le plafond du cours, celui de l’activité et le plus petit local coché limitent la taille des groupes.</span>
      </div>

      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {!d && !erreur && <ChargementLucie />}

      {d && (
        <section className="carte">
          <EnteteCarte titre="Le matériel de la section" sous="Ce qu’une activité peut demander : tables d’examen, mannequins, microscopes…" />
          <div className="p-3 flex flex-wrap items-center gap-2">
            {materiels.map(m => (
              <span key={m.id} className="pastille-etat inline-flex items-center gap-1" data-etat="neutre">
                {m.libelle}
                <button type="button" title="Retirer ce matériel" onClick={() => poserMateriels(materiels.filter(x => x.id !== m.id))}><IconX size={12} /></button>
              </span>
            ))}
            <input className="controle !h-8 w-52" placeholder="Ajouter un matériel" value={nouveau} onChange={e => setNouveau(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && nouveau.trim()) poserMateriels([...materiels, { libelle: nouveau.trim() }]); }} />
            <button type="button" className="bouton bouton-compact" disabled={!nouveau.trim()}
              onClick={() => poserMateriels([...materiels, { libelle: nouveau.trim() }])}><IconPlus size={14} /> Ajouter</button>
            {!types.length && <span className="text-second" style={{ color: 'var(--c-attente)' }}>
              Aucun type de local pour cette section : réglez-les d’abord dans « Concevoir et chiffrer la section ».</span>}
          </div>
        </section>
      )}

      {d && (
        <section className="carte">
          <EnteteCarte titre="Activités × locaux et matériel"
            sous={sansLocal ? `${sansLocal} activité(s) sans local coché` : 'Chaque activité a au moins un local'}>
            {sansLocal > 0 && <IconAlertTriangle size={16} style={{ color: 'var(--c-attente)' }} />}
          </EnteteCarte>
          <div className="overflow-auto max-h-[70vh]">
            <Tableau dense className="!border-0 !rounded-none">
              <TableauEntete className="sticky top-0 z-10">
                <Th className="min-w-[18rem]">Unité · cours · activité</Th>
                <Th align="centre" className="align-bottom w-20" title="Taille maximale d'un groupe pour ce cours, cette année : vaut pour toutes ses activités, avec la capacité du local">Plafond du cours</Th>
                <Th align="centre" className="align-bottom w-20" title="Taille maximale d'un groupe pour cette activité seulement (par ex. un TP de mammographie), sous le plafond du cours">Plafond de l’activité</Th>
                {types.map(t => <EnteteVertical key={`t${t.id}`} titre={t.libelle} sous={t.capacite ? `${t.capacite} pl.` : 'capacité ?'} compte={compte('locaux', t.id)} />)}
                {materiels.map(m => <EnteteVertical key={`m${m.id}`} titre={m.libelle} compte={compte('materiels', m.id)} />)}
              </TableauEntete>
              <tbody>
                {ues.map(u => [
                  <TrGroupe key={`u${u.ue_num}`}><td colSpan={nbCol} className="px-3 py-1.5 font-semibold">UE {u.ue_num} {u.nom}
                    <span className="font-normal text-slate-500"> · {u.bloc || 'sans bloc'}{u.quad ? ` · Q${String(u.quad).replace(/^Q/i, '')}` : ''}</span></td></TrGroupe>,
                  ...u.cours.flatMap(c => c.activites.map((a, i) => (
                    <Tr key={`${u.ue_num}-${c.cours_code}-${a.id || 'x'}-${i}`}>
                      <Td>
                        <span className="pl-3">{i === 0 ? <b>{c.cours_code}</b> : <span className="invisible"><b>{c.cours_code}</b></span>} {a.libelle}</span>
                        {!(a.locaux || []).length && <span className="ml-2 text-mention" style={{ color: 'var(--c-attente)' }}>aucun local</span>}
                      </Td>
                      <Td align="centre" className="!px-1">
                        {i === 0 && <input className="controle !h-7 w-16 text-right" type="number" min="1" defaultValue={c.plafond || ''} placeholder="—"
                          title={`Plafond de groupe du cours ${c.cours_code}`} onBlur={e => poserPlafond(u, c, e.target.value)} />}
                      </Td>
                      <Td align="centre" className="!px-1">
                        <input className="controle !h-7 w-16 text-right" type="number" min="1" defaultValue={a.max_groupe || ''}
                          placeholder={c.plafond ? String(c.plafond) : '—'} title={`Plafond de groupe de l’activité « ${a.libelle} »`}
                          onBlur={e => poserMax(u, c, i, e.target.value)} />
                      </Td>
                      {types.map(t => {
                        const on = (a.locaux || []).includes(t.id), fixe = on && a.type_local_id === t.id && (a.locaux || []).length > 1;
                        return (
                          <Td key={`t${t.id}`} align="centre" className="!px-1">
                            <input type="checkbox" checked={on} onChange={() => basculer(u, c, i, 'type_local_id', t.id)}
                              title={`${a.libelle} — ${t.libelle}${fixe ? ' (fixe la taille des groupes)' : ''}`}
                              style={fixe ? { outline: '2px solid var(--c-disponible)', outlineOffset: 1 } : undefined} />
                          </Td>);
                      })}
                      {materiels.map(m => (
                        <Td key={`m${m.id}`} align="centre" className="!px-1">
                          <input type="checkbox" checked={(a.materiels || []).includes(m.id)} onChange={() => basculer(u, c, i, 'materiel_id', m.id)}
                            title={`${a.libelle} — ${m.libelle}`} />
                        </Td>))}
                    </Tr>))),
                ])}
              </tbody>
            </Tableau>
          </div>
        </section>
      )}
    </div>
  );
}
