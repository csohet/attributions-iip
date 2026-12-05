// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useState } from 'react';
import { IconPlus, IconTrash, IconBuilding, IconX } from '@tabler/icons-react';
import { getAnnee } from '../lib/api.js';
import { authHeaders } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { useDroits } from '../lib/droits.js';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, Encadre, BulleAide } from './ui.jsx';

/* LES LOCAUX (3.5.302, Charles : « tout ce qui est lié à l'organisation au même endroit, avec l'horaire » ; étude « Le temps de
   l'école »). La table `local` existait, lue par les sessions, les horaires et la configuration des cours, sans écran pour la
   tenir. Ajouter, corriger (au départ du champ), retirer — un local retiré disparaît des listes, il n'est pas effacé.
   Serveur : /api/locaux (direction et secrétariat écrivent ; la direction retire). */
const api = (url, o = {}) => fetch(`/api/locaux${url}`, { ...o, headers: { ...authHeaders(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; });

function Champ({ valeur, onPoser, type = 'text', largeur = 'w-full', lecture }) {
  const [v, setV] = useState(valeur ?? '');
  useEffect(() => setV(valeur ?? ''), [valeur]);
  return <input type={type} className={`controle !h-8 ${largeur}`} value={v} disabled={lecture} data-reponses="non"
    onChange={e => setV(e.target.value)} onBlur={() => { if (String(v) !== String(valeur ?? '')) onPoser(v); }} />;
}

export default function Locaux() {
  const { passe } = useDroits();
  const ecrit = passe('admin', 'editeur');
  const [l, setL] = useState(null);
  const [nouveau, setNouveau] = useState({ nom: '', type: '', places: '', equipements: '', externe: false, adresse: '' });
  const [erreur, setErreur] = useState(null);
  const charger = () => api('/').then(x => { setL(Array.isArray(x) ? x : []); setErreur(null); }).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, []);
  const poser = async (x, champ, v) => {
    try { await api(`/${x.id}`, { method: 'PATCH', body: JSON.stringify({ [champ]: champ === 'places' ? (v === '' ? null : Number(v)) : champ === 'externe' ? (v ? 1 : 0) : v }) }); charger(); }
    catch (e) { informer({ message: e.message }); }
  };
  const ajouter = async () => {
    try { await api('/', { method: 'POST', body: JSON.stringify({ ...nouveau, places: nouveau.places === '' ? null : Number(nouveau.places) }) });
      setNouveau({ nom: '', type: '', places: '', equipements: '', externe: false, adresse: '' }); charger(); }
    catch (e) { informer({ message: e.message }); }
  };
  const retirer = async x => {
    if (!(await demander(`Retirer le local « ${x.nom} » des listes ?\n\nIl n'est pas effacé : les séances et les épreuves qui le citent le gardent.`))) return;
    try { await api(`/${x.id}`, { method: 'DELETE' }); charger(); } catch (e) { informer({ message: e.message }); }
  };
  const [face, setFace] = useState('registre');
  return (
    <div className="space-y-4">
      {/* 3.5.986 — La phrase permanente passe dans « ? » (Charles, 4 décembre 2026). */}
      <div className="flex items-center gap-2">
        <h1 className="titre-ecran">Locaux</h1>
        <BulleAide titre="Locaux">Les salles de l’école, et les lieux externes (hôpital, salle louée…) avec leur adresse : on les choisit pour les séances de l’horaire, les épreuves et les visites des copies. Les places d’un labo se saisissent ici. Un champ se corrige en le quittant.</BulleAide>
      </div>
      <div className="flex gap-4 border-b border-slate-200">
        {[['registre', 'Les locaux de l’école'], ['section', 'Par section']].map(([k, lib]) => (
          <button key={k} type="button" className={`onglet-page ${face === k ? 'onglet-page-actif' : ''}`} onClick={() => setFace(k)}>{lib}</button>))}
      </div>
      {face === 'section' ? <LocauxDeSection /> : <>
      {erreur && <Encadre etat="corriger" titre="Lecture impossible">{erreur}</Encadre>}
      <section className="carte overflow-hidden">
        <EnteteCarte titre={`${l?.length ?? '…'} local(aux)`} sous={ecrit ? undefined : 'En lecture.'} />
        <Tableau dense className="!border-0 !rounded-none">
          <TableauEntete><Th>Nom</Th><Th>Type</Th><Th align="droite">Places</Th><Th>Équipements</Th><Th largeur="w-20" title="Lieu hors du campus">Externe</Th><Th>Adresse (externe)</Th><Th largeur="w-10" /></TableauEntete>
          <tbody>
            {(l || []).map(x => (
              <Tr key={x.id}>
                <Td><Champ valeur={x.nom} lecture={!ecrit} onPoser={v => poser(x, 'nom', v)} /></Td>
                <Td><Champ valeur={x.type} lecture={!ecrit} largeur="w-40" onPoser={v => poser(x, 'type', v)} /></Td>
                <Td align="droite"><Champ type="number" valeur={x.places} lecture={!ecrit} largeur="w-20" onPoser={v => poser(x, 'places', v)} /></Td>
                <Td><Champ valeur={x.equipements} lecture={!ecrit} onPoser={v => poser(x, 'equipements', v)} /></Td>
                <Td align="centre"><input type="checkbox" checked={!!x.externe} disabled={!ecrit} onChange={e => poser(x, 'externe', e.target.checked)} /></Td>
                <Td>{x.externe ? <Champ valeur={x.adresse} lecture={!ecrit} onPoser={v => poser(x, 'adresse', v)} /> : <span className="text-slate-400">—</span>}</Td>
                <Td>{passe('admin') && <button type="button" className="text-slate-400 hover:text-red-700" title="Retirer des listes" aria-label={`Retirer ${x.nom}`} onClick={() => retirer(x)}><IconTrash size={15} /></button>}</Td>
              </Tr>))}
            {ecrit && (
              <Tr>
                <Td><input className="controle !h-8 w-full" placeholder="Nouveau local…" value={nouveau.nom} data-reponses="non" onChange={e => setNouveau(n => ({ ...n, nom: e.target.value }))} /></Td>
                <Td><input className="controle !h-8 w-40" placeholder="ex. auditoire, labo" value={nouveau.type} data-reponses="non" onChange={e => setNouveau(n => ({ ...n, type: e.target.value }))} /></Td>
                <Td align="droite"><input type="number" className="controle !h-8 w-20" value={nouveau.places} onChange={e => setNouveau(n => ({ ...n, places: e.target.value }))} /></Td>
                <Td><input className="controle !h-8 w-full" placeholder="ex. projecteur, 20 PC" value={nouveau.equipements} data-reponses="non" onChange={e => setNouveau(n => ({ ...n, equipements: e.target.value }))} /></Td>
                <Td align="centre"><input type="checkbox" checked={nouveau.externe} onChange={e => setNouveau(n => ({ ...n, externe: e.target.checked }))} /></Td>
                <Td><input className="controle !h-8 w-full" placeholder={nouveau.externe ? 'Adresse du lieu' : '—'} disabled={!nouveau.externe} value={nouveau.adresse} data-reponses="non" onChange={e => setNouveau(n => ({ ...n, adresse: e.target.value }))} /></Td>
                <Td><button type="button" className="bouton bouton-fort !px-2" disabled={!nouveau.nom.trim()} onClick={ajouter} aria-label="Ajouter le local"><IconPlus size={15} /></button></Td>
              </Tr>)}
          </tbody>
        </Tableau>
      </section>
      </>}
    </div>
  );
}

/* PAR SECTION (4 décembre 2026, venu de « Concevoir et chiffrer la section ») : les types de local dont la section a besoin, leur
   capacité, les locaux du registre qu'elle utilise, et son matériel. Même données qu'avant (/api/grille/simulateur/types et
   /materiels) : la conception de la section les lit pour proposer un local à chaque activité. */
const appelG = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j;
};
function LocauxDeSection() {
  const annee = getAnnee();
  const [sections, setSections] = useState([]);
  const [section, setSection] = useState(() => { try { return localStorage.getItem('lucie.simu.section') || ''; } catch { return ''; } });
  const [d, setD] = useState(null);
  const [types, setTypes] = useState([]);
  const [nouveau, setNouveau] = useState('');
  useEffect(() => { appelG('/api/ref/sections').then(l => { const t = Array.isArray(l) ? l : []; setSections(t); if (!section && t[0]) setSection(t[0].code); }).catch(() => {}); }, []); // eslint-disable-line
  const charger = () => { if (!section) return; setD(null);
    appelG(`/api/grille/croisement-locaux?section=${encodeURIComponent(section)}&annee=${encodeURIComponent(annee)}`)
      .then(x => { setD(x); setTypes(x.types || []); }).catch(e => informer({ message: e.message })); };
  useEffect(() => { try { localStorage.setItem('lucie.simu.section', section); } catch { /* rien */ } charger(); }, [section]); // eslint-disable-line
  const materiels = d?.materiels || [];
  async function enregistrerTypes(liste) {
    try { const r = await appelG('/api/grille/simulateur/types', { method: 'PUT', body: JSON.stringify({ section, types: liste }) }); setTypes(r.types); }
    catch (e) { informer({ message: e.message }); }
  }
  async function poserMateriels(liste) {
    try { const r = await appelG('/api/grille/simulateur/materiels', { method: 'PUT', body: JSON.stringify({ section, materiels: liste }) }); setD(x => ({ ...x, materiels: r.materiels })); setNouveau(''); }
    catch (e) { informer({ message: e.message }); }
  }
  return (
    <section className="carte overflow-hidden">
      <EnteteCarte titre="Les locaux et le matériel de la section" sous={d ? `${types.length} type(s) de local · ${materiels.length} matériel(s)` : 'Chargement…'}>
        <select className="controle" value={section} onChange={e => setSection(e.target.value)} aria-label="Section">
          {sections.map(s0 => <option key={s0.code} value={s0.code}>{s0.code}</option>)}
        </select>
      </EnteteCarte>
      {d && <div className="p-4 space-y-4">
        <div>
          <div className="intertitre mb-2">Les types de local de la section</div>
          <div className="flex flex-wrap gap-2">
            {types.map((t, i) => (
              <div key={t.id || `n${i}`} className="flex items-center gap-1.5 border rounded-champ px-2 py-1" style={{ borderColor: 'var(--c-filet)' }}>
                <IconBuilding size={14} className="text-slate-400" />
                <input className="controle !h-8 w-44" value={t.libelle} data-reponses="non" onChange={e => setTypes(ts => ts.map((x, j) => j === i ? { ...x, libelle: e.target.value } : x))}
                  onBlur={() => enregistrerTypes(types)} />
                <input className="controle !h-8 w-20 text-right" type="number" min="0" value={t.capacite}
                  onChange={e => setTypes(ts => ts.map((x, j) => j === i ? { ...x, capacite: e.target.value } : x))} onBlur={() => enregistrerTypes(types)} />
                <span className="text-second text-slate-500">places</span>
                <button className="text-slate-400 hover:text-red-700" title="Retirer ce type" onClick={() => enregistrerTypes(types.filter((_, j) => j !== i))}><IconTrash size={14} /></button>
              </div>))}
            <button className="bouton" onClick={() => enregistrerTypes([...types, { libelle: 'Nouveau local', capacite: 20 }])}><IconPlus size={14} /> Un type de local</button>
          </div>
        </div>
        {d.registre?.length > 0 && (
          <div>
            <div className="intertitre mb-2">Les locaux de l’école qu’utilise la section</div>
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
        <div>
          <div className="intertitre mb-2">Le matériel</div>
          <div className="flex flex-wrap items-center gap-2">
            {materiels.map(m => (
              <span key={m.id} className="pastille-etat inline-flex items-center gap-1" data-etat="neutre">
                {m.libelle}<button type="button" title="Retirer ce matériel" onClick={() => poserMateriels(materiels.filter(x => x.id !== m.id))}><IconX size={12} /></button>
              </span>))}
            <input className="controle !h-8 w-52" placeholder="Ajouter un matériel" value={nouveau} data-reponses="non" onChange={e => setNouveau(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && nouveau.trim()) poserMateriels([...materiels, { libelle: nouveau.trim() }]); }} />
            <button type="button" className="bouton bouton-compact" disabled={!nouveau.trim()} onClick={() => poserMateriels([...materiels, { libelle: nouveau.trim() }])}><IconPlus size={14} /> Ajouter</button>
          </div>
        </div>
      </div>}
    </section>
  );
}
