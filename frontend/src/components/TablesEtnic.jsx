// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * Configuration → ETNIC. Deux faces : les TRADUCTIONS (une valeur de Lucie → un code de l'ETNIC) et les NUMÉROS
 * (l'identifiant que l'ETNIC donne à nos unités, organisations, cours, étudiants, enseignants). Rien ne part
 * encore vers l'ETNIC : ces tables préparent la passerelle. La direction écrit, les autres lisent.
 */
import { useEffect, useMemo, useState } from 'react';
import { IconPlugConnected, IconLanguage, IconHash, IconSearch, IconCheck } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { passeRole } from '../lib/droits.js';
import { informer } from '../lib/dialogue.jsx';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat } from './ui.jsx';

const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
const envoyer = (url, methode, corps) => appel(url, { method: methode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

function EtatTraduction({ l }) {
  if (!l.code) return <PastilleEtat etat="corriger">à traduire</PastilleEtat>;
  if (l.origine === 'propose') return <PastilleEtat etat="surveiller" title="Proposé par Lucie d’après les manuels de l’ETNIC">proposé</PastilleEtat>;
  return <PastilleEtat etat="reussi" title={l.maj_par ? `Confirmé par ${l.maj_par}${l.maj_le ? ` le ${l.maj_le.slice(0, 10).split('-').reverse().join('/')}` : ''}` : undefined}>confirmé</PastilleEtat>;
}

function Famille({ f, ecrit, recharger }) {
  const [enCours, setEnCours] = useState(null);
  const regler = async (valeur, code) => {
    setEnCours(valeur);
    try { await envoyer(`/api/etnic/traductions/${f.cle}`, 'PUT', { valeur, code }); await recharger(); }
    catch (e) { informer(`❌ ${e.message}`); }
    finally { setEnCours(null); }
  };
  const confirmer = async () => {
    try { await envoyer(`/api/etnic/traductions/${f.cle}/confirmer`, 'POST', {}); await recharger(); }
    catch (e) { informer(`❌ ${e.message}`); }
  };
  const idListe = `etnic-${f.cle}`;
  return (
    <section className="carte overflow-hidden">
      <EnteteCarte titre={f.titre} sous={`${f.service} · champ ${f.champ}`}>
        {ecrit && f.proposes > 0 && (
          <button type="button" className="bouton" onClick={confirmer}><IconCheck size={15} /> Confirmer les {f.proposes} propositions</button>)}
      </EnteteCarte>
      {f.aide && <p className="px-4 pt-3 text-second text-slate-600">{f.aide}</p>}
      {f.lignes.length === 0 ? <p className="px-4 py-3 text-second text-slate-500">Rien à traduire dans Lucie pour l’instant.</p> : (
        <Tableau dense className="!border-0 !rounded-none">
          <TableauEntete><Th>Dans Lucie</Th><Th>Code de l’ETNIC</Th><Th largeur="w-28">État</Th></TableauEntete>
          <tbody>
            {f.lignes.map(l => (
              <Tr key={l.valeur}>
                <Td><div className="text-iip-texte">{l.libelle}</div><div className="text-mention text-slate-400">{l.valeur}</div></Td>
                <Td>
                  {f.libre ? (
                    <>
                      <input className="controle w-56" list={idListe} defaultValue={l.code || ''} disabled={!ecrit || enCours === l.valeur}
                        placeholder="code" onBlur={e => { const v = e.target.value.trim().toUpperCase(); if (v !== (l.code || '')) regler(l.valeur, v); }}
                        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                      {l.libelle_code && <div className="text-mention text-slate-500 mt-0.5">{l.libelle_code}</div>}
                    </>
                  ) : (
                    <select className="controle w-full max-w-md" value={l.code || ''} disabled={!ecrit || enCours === l.valeur}
                      onChange={e => regler(l.valeur, e.target.value)}>
                      <option value="">— à traduire —</option>
                      {f.codes.map(c => <option key={c.code} value={c.code}>{c.code} — {c.libelle}</option>)}
                    </select>
                  )}
                </Td>
                <Td><EtatTraduction l={l} /></Td>
              </Tr>))}
          </tbody>
        </Tableau>)}
      {f.libre && <datalist id={idListe}>{f.codes.map(c => <option key={c.code} value={c.code}>{c.libelle}</option>)}</datalist>}
    </section>);
}

function Traductions({ ecrit }) {
  const [familles, setFamilles] = useState(null);
  const [erreur, setErreur] = useState(null);
  const recharger = () => appel('/api/etnic/traductions').then(setFamilles).catch(e => setErreur(e.message));
  useEffect(() => { recharger(); }, []);
  if (erreur) return <p className="text-sm text-red-700">{erreur}</p>;
  if (!familles) return <p className="text-sm text-slate-400">Chargement…</p>;
  return <div className="space-y-4">{familles.map(f => <Famille key={f.cle} f={f} ecrit={ecrit} recharger={recharger} />)}</div>;
}

function Numero({ l, ecrit, enregistrer }) {
  const [v, setV] = useState(l.valeur || '');
  useEffect(() => { setV(l.valeur || ''); }, [l.valeur]);
  return (
    <input className="controle w-44" value={v} disabled={!ecrit} placeholder="—"
      onChange={e => setV(e.target.value)}
      onBlur={() => { if (v.trim() !== (l.valeur || '')) enregistrer(l.cle, v.trim()); }}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />);
}

function Numeros({ ecrit }) {
  const [objets, setObjets] = useState([]);
  const [objet, setObjet] = useState('etablissement');
  const [sections, setSections] = useState([]);
  const [section, setSection] = useState('');
  const [q, setQ] = useState('');
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  useEffect(() => {
    appel('/api/etnic/objets').then(setObjets).catch(() => {});
    appel('/api/ref/sections').then(l => setSections(Array.isArray(l) ? l : [])).catch(() => {});
  }, []);
  const charger = () => {
    const p = new URLSearchParams({ annee: getAnnee(), ...(section ? { section } : {}), ...(q ? { q } : {}) });
    return appel(`/api/etnic/numeros/${objet}?${p}`).then(x => { setD(x); setErreur(null); }).catch(e => setErreur(e.message));
  };
  useEffect(() => { const t = setTimeout(charger, q ? 300 : 0); return () => clearTimeout(t); }, [objet, section, q]); // eslint-disable-line
  const enregistrer = async (cle, valeur) => {
    try { await envoyer(`/api/etnic/numeros/${objet}`, 'PUT', { cle, valeur, annee: getAnnee() }); await charger(); }
    catch (e) { informer(`❌ ${e.message}`); }
  };
  const avecSection = ['ue', 'organisation', 'cours', 'etudiant'].includes(objet);
  const avecRecherche = objet !== 'etablissement';
  return (
    <div className="space-y-3">
      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto">
        <div className="segments shrink-0">
          {objets.map(o => (
            <button key={o.cle} type="button" onClick={() => { setObjet(o.cle); setD(null); }}
              className={`px-3 py-1 text-second ${objet === o.cle ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{o.titre}</button>))}
        </div>
        {avecSection && (
          <select className="controle shrink-0" value={section} onChange={e => setSection(e.target.value)}>
            <option value="">Toutes les sections</option>
            {sections.map(s => <option key={s.code} value={s.code}>{s.libelle || s.code}</option>)}
          </select>)}
        {avecRecherche && (
          <div className="relative shrink-0">
            <IconSearch size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="controle controle-icone w-56" value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher" />
          </div>)}
      </div>
      {erreur && <p className="text-sm text-red-700">{erreur}</p>}
      {d && (
        <section className="carte overflow-hidden">
          <EnteteCarte titre={d.titre} sous={`${d.champ}${d.annuel ? ' · par année' : ''} — ${d.remplis} sur ${d.total} renseignés`} />
          {objet === 'enseignant' && <p className="px-4 pt-3 text-second text-slate-600">Le matricule s’écrit sur la fiche du personnel : le modifier ici le modifie là.</p>}
          {objet === 'etablissement' && <p className="px-4 pt-3 text-second text-slate-600">Le FASE de l’établissement est connu (292) ; celui de l’implantation est à demander à l’ETNIC.</p>}
          <Tableau dense className="!border-0 !rounded-none">
            <TableauEntete><Th>Dans Lucie</Th><Th>Précision</Th><Th largeur="w-48">Numéro de l’ETNIC</Th></TableauEntete>
            <tbody>
              {d.lignes.map(l => (
                <Tr key={l.cle}>
                  <Td className="text-iip-texte">{l.libelle}</Td>
                  <Td ton="secondaire">{l.detail}{l.propose && <span className="ml-2"><PastilleEtat etat="surveiller">proposé</PastilleEtat></span>}</Td>
                  <Td><Numero l={l} ecrit={ecrit} enregistrer={enregistrer} /></Td>
                </Tr>))}
              {d.lignes.length === 0 && <Tr><Td colSpan={3} ton="secondaire">Rien à montrer.</Td></Tr>}
            </tbody>
          </Tableau>
          {d.tronque && <p className="px-4 py-2 text-second text-slate-500">Les 400 premiers seulement : précisez la recherche.</p>}
        </section>)}
    </div>);
}

export default function TablesEtnic() {
  const ecrit = passeRole(['admin']);
  const [face, setFace] = useState('traductions');
  const [bilan, setBilan] = useState(null);
  useEffect(() => { appel(`/api/etnic/bilan?annee=${getAnnee()}`).then(setBilan).catch(() => {}); }, [face]);
  const chiffres = useMemo(() => {
    if (!bilan) return null;
    const n = bilan.numeros.filter(x => x.total > 0);
    return { t: bilan.traductions, num: n.reduce((s, x) => s + x.remplis, 0), tot: n.reduce((s, x) => s + x.total, 0) };
  }, [bilan]);
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600 flex items-start gap-2">
        <IconPlugConnected size={16} className="mt-0.5 shrink-0" />
        <span>Ce que Lucie devra dire à l’ETNIC (eProm, SEPS) : nos valeurs traduites dans leurs codes, et leurs numéros à côté
          des nôtres. <b>Rien ne part encore</b> ; ces tables préparent la passerelle.
          {!ecrit && ' Lecture seule : la direction les règle.'}</span>
      </p>
      {chiffres && (
        <div className="flex flex-wrap gap-x-8 gap-y-1 text-sm">
          <span><b className="tabular-nums">{chiffres.t.a_traduire}</b> valeurs à traduire</span>
          <span><b className="tabular-nums">{chiffres.t.proposes}</b> propositions de Lucie à confirmer</span>
          <span><b className="tabular-nums">{chiffres.num}</b> numéros sur <b className="tabular-nums">{chiffres.tot}</b> renseignés</span>
        </div>)}
      <div className="flex gap-5 border-b border-slate-200">
        {[['traductions', 'Traductions de codes', IconLanguage], ['numeros', 'Numéros de l’ETNIC', IconHash]].map(([k, l, Ic]) => (
          <button key={k} type="button" onClick={() => setFace(k)} className={`onglet-page flex items-center gap-1.5 ${face === k ? 'onglet-page-actif' : ''}`}>
            <Ic size={15} /> {l}</button>))}
      </div>
      {face === 'traductions' ? <Traductions ecrit={ecrit} /> : <Numeros ecrit={ecrit} />}
    </div>);
}
