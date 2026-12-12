// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * Configuration → ETNIC. Les TRADUCTIONS (une valeur de Lucie → un code de l'ETNIC), les NUMÉROS (l'identifiant que
 * l'ETNIC donne à nos unités, organisations, cours, étudiants, enseignants), la comparaison à l'export d'eProm et les
 * documents 2 et 3 lus par les services web de l'ETNIC. Rien ne part vers l'ETNIC. La direction écrit, les autres lisent.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { IconPlugConnected, IconLanguage, IconHash, IconSearch, IconCheck, IconFileSpreadsheet, IconFileDescription, IconRefresh } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { passeRole } from '../lib/droits.js';
import { informer } from '../lib/dialogue.jsx';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat, Encadre } from './ui.jsx';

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

const jour = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const periode = (a, b) => `${jour(a)} → ${jour(b)}`;

/* Une carte d'écarts : un titre, une phrase, un tableau ; rien quand la liste est vide. */
function Ecarts({ titre, sous, lignes, colonnes, rendre }) {
  if (!lignes?.length) return null;
  return (
    <section className="carte overflow-hidden">
      <EnteteCarte titre={`${titre} (${lignes.length})`} sous={sous} />
      <Tableau dense className="!border-0 !rounded-none">
        <TableauEntete>{colonnes.map(c => <Th key={c}>{c}</Th>)}</TableauEntete>
        <tbody>{lignes.map((l, i) => <Tr key={l.cle || l.num || i}>{rendre(l)}</Tr>)}</tbody>
      </Tableau>
    </section>);
}

/* L'export « formations organisables » d'eProm : déposé, comparé à Lucie ; les numéros et les codes FWB vides
   se posent d'un geste, le reste se lit. */
function DepuisEprom({ ecrit, onEcrit }) {
  const entree = useRef(null);
  const [dernier, setDernier] = useState(null);
  const [fichier, setFichier] = useState(null);
  const [lignes, setLignes] = useState(null);
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const lireDernier = () => appel('/api/etnic/eprom').then(x => setDernier(x.dernier)).catch(() => {});
  useEffect(() => { lireDernier(); }, []);

  const comparer = async (ls, nom, ecrire = false) => {
    setEnCours(true); setErreur(null);
    try {
      const x = await envoyer('/api/etnic/eprom', 'POST', { lignes: ls, annee: getAnnee(), fichier: nom, ecrire });
      setR(x);
      if (ecrire) {
        informer(`✓ ${x.ecrit.ue} numéros d’UE, ${x.ecrit.organisation} numéros d’organisation et ${x.ecrit.codes} codes FWB posés.`);
        lireDernier(); onEcrit?.();
      }
    } catch (e) { setErreur(e.message); }
    finally { setEnCours(false); }
  };
  const choisir = async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErreur(null); setR(null);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const ls = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      setFichier(f.name); setLignes(ls);
      await comparer(ls, f.name);
    } catch (err) { setErreur(`Le fichier ne se lit pas : ${err.message}`); }
  };
  const aPoser = r ? r.a_poser.ue + r.a_poser.organisation + r.a_poser.codes.length : 0;
  const e = r?.ecarts;
  return (
    <div className="space-y-4">
      <section className="carte overflow-hidden">
        <EnteteCarte icone={IconFileSpreadsheet} titre="L’export d’eProm"
          sous="Dans eProm : la liste des formations et organisations, bouton Excel. Le fichier « FormationsOrganisables… .XLS » se dépose ici.">
          {ecrit && (
            <button type="button" className="bouton" disabled={enCours} onClick={() => entree.current?.click()}>
              <IconFileSpreadsheet size={15} /> {fichier ? 'Un autre fichier' : 'Déposer l’export'}</button>)}
        </EnteteCarte>
        <input ref={entree} type="file" accept=".xls,.xlsx" className="hidden" onChange={choisir} />
        <div className="px-4 py-3 text-second text-slate-600 space-y-1">
          <p>Le numéro administratif d’eProm est notre numéro d’UE, et son numéro d’organisation est le nôtre : Lucie les pose comme
            numéros de l’ETNIC et complète les codes FWB que le référentiel de l’année n’a pas. Tout autre écart se lit ici ; rien d’autre ne change.</p>
          {dernier && <p className="text-slate-500">Dernier export pris en compte : {jour(dernier.le)}{dernier.par ? `, par ${dernier.par}` : ''}
            {dernier.fichier ? ` (${dernier.fichier})` : ''} — {dernier.formations} formations, {dernier.organisations} organisations, année {dernier.annee}.</p>}
          {!ecrit && <p>Lecture seule : la direction dépose l’export.</p>}
        </div>
      </section>

      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {enCours && <p className="text-sm text-slate-400">Comparaison…</p>}

      {r && (<>
        <section className="carte overflow-hidden">
          <EnteteCarte titre={`${fichier || 'Export'} — comparé à Lucie, ${r.annee}`}
            sous={`${r.formations} formations organisables dans eProm, dont ${r.formations - r.organisables_sans_organisation} avec une organisation ; ${r.organisations_eprom} organisations.`}>
            {ecrit && aPoser > 0 && (
              <button type="button" className="bouton-fort" disabled={enCours} onClick={() => comparer(lignes, fichier, true)}>
                <IconCheck size={15} /> Poser {r.a_poser.ue + r.a_poser.organisation} numéros et {r.a_poser.codes.length} codes FWB</button>)}
          </EnteteCarte>
          <div className="px-4 py-3 flex flex-wrap gap-x-8 gap-y-1 text-sm">
            <span><b className="tabular-nums">{r.a_poser.ue}</b> numéros d’UE à poser</span>
            <span><b className="tabular-nums">{r.a_poser.organisation}</b> numéros d’organisation à poser</span>
            <span><b className="tabular-nums">{r.a_poser.codes.length}</b> codes FWB à compléter</span>
            {aPoser === 0 && <span className="text-slate-500">Tout est déjà posé.</span>}
          </div>
          {r.a_poser.codes.length > 0 && (
            <p className="px-4 pb-3 text-second text-slate-600">Codes FWB repris d’eProm : {r.a_poser.codes.map(c => `UE ${c.num} → ${c.code}`).join(' · ')}.</p>)}
          {r.hors_annee.length > 0 && (
            <div className="px-4 pb-3"><Encadre etat="surveiller">{r.hors_annee.length} organisations commencent hors de l’année {r.annee} : l’export est-il celui de cette année ? Choisir l’année dans la barre du haut.</Encadre></div>)}
          {r.illisibles.length > 0 && (
            <div className="px-4 pb-3"><Encadre etat="surveiller">Lignes non lues : {r.illisibles.join(' · ')}</Encadre></div>)}
        </section>

        <Ecarts titre="Des intitulés qui diffèrent" sous="Le même numéro ne semble pas désigner la même unité dans Lucie et dans eProm : ni numéro ni code n’est posé sur ces unités, et leurs organisations ne sont pas comparées. À corriger d’abord, dans Lucie ou dans eProm."
          lignes={e.intitules} colonnes={['UE', 'Dans Lucie', 'Dans eProm']}
          rendre={l => (<><Td className="text-iip-texte tabular-nums">UE {l.num}</Td>
            <Td>{l.lucie}<div className="text-mention text-slate-400">{[l.code_lucie, l.autre ? `l’intitulé d’eProm correspond à l’UE ${l.autre} de Lucie` : null].filter(Boolean).join(' · ')}</div></Td>
            <Td>{l.eprom}<div className="text-mention text-slate-400">{[l.code_eprom, ...l.organisations.map(o => `org ${o.n} : ${periode(o.debut, o.fin)}`)].filter(Boolean).join(' · ')}</div></Td></>)} />
        <Ecarts titre="Des dates qui diffèrent" sous="Ouverture et fermeture de l’organisation dans eProm et dans Lucie (Organisation → Dates des UE)."
          lignes={e.dates} colonnes={['UE · organisation', 'Section', 'eProm', 'Lucie']}
          rendre={l => (<><Td className="text-iip-texte">UE {l.ue} · org {l.n} — {l.nom}</Td><Td ton="secondaire">{l.section}</Td>
            <Td className="tabular-nums">{periode(...l.eprom)}</Td><Td className="tabular-nums">{periode(...l.lucie)}</Td></>)} />
        <Ecarts titre="Organisations de Lucie absentes d’eProm" sous="L’unité est dans eProm, mais pas cette organisation : à encoder dans eProm, ou à retirer de Lucie."
          lignes={e.orgs_absentes_eprom} colonnes={['UE · organisation', 'Section', 'Dans Lucie']}
          rendre={l => (<><Td className="text-iip-texte">UE {l.ue} · org {l.n} — {l.nom}</Td><Td ton="secondaire">{l.section}</Td>
            <Td className="tabular-nums">{periode(l.debut, l.fin)}</Td></>)} />
        <Ecarts titre="Organisations d’eProm absentes de Lucie" sous="L’unité est dans Lucie, pas cette organisation."
          lignes={e.orgs_absentes_lucie} colonnes={['UE · organisation', 'Dans eProm']}
          rendre={l => (<><Td className="text-iip-texte">UE {l.ue} · org {l.n} — {l.nom}</Td><Td className="tabular-nums">{periode(l.debut, l.fin)}</Td></>)} />
        <Ecarts titre="Unités organisées dans eProm, absentes de Lucie" sous={`Pour ${r.annee}. Une unité renumérotée se règle dans Référentiels → fiche de l’UE → Forcer le numéro.`}
          lignes={e.ue_absentes_lucie} colonnes={['UE', 'Code FWB', 'Organisations dans eProm']}
          rendre={l => (<><Td className="text-iip-texte">UE {l.num} — {l.nom}</Td><Td ton="secondaire">{l.code}</Td>
            <Td className="tabular-nums">{l.organisations.map(o => `org ${o.n} : ${periode(o.debut, o.fin)}`).join(' · ')}</Td></>)} />
        <Ecarts titre="Unités de Lucie absentes d’eProm" sous={`Au référentiel de Lucie pour ${r.annee}, mais pas parmi les formations organisables d’eProm.`}
          lignes={e.ue_absentes_eprom} colonnes={['UE', 'Sections']}
          rendre={l => (<><Td className="text-iip-texte">UE {l.num} — {l.nom}</Td><Td ton="secondaire">{l.sections}</Td></>)} />
        <Ecarts titre="Codes FWB qui diffèrent" sous="Lucie ne remplace pas un code qu’elle a déjà : à vérifier dans le dossier pédagogique."
          lignes={e.codes} colonnes={['UE', 'Lucie', 'eProm']}
          rendre={l => (<><Td className="text-iip-texte">UE {l.num} — {l.nom}</Td><Td className="tabular-nums">{l.lucie}</Td><Td className="tabular-nums">{l.eprom}</Td></>)} />

        <Ecarts titre="Où en sont les documents dans eProm" sous="Statut de chaque organisation et de ses documents 2, 1D et 3, tel que l’export le donne."
          lignes={r.organisations} colonnes={['UE · organisation', 'Organisation', 'Doc 2', 'Doc 1D', 'Doc 3']}
          rendre={l => (<><Td className="text-iip-texte">UE {l.ue} · org {l.n} — {l.nom}</Td>
            <Td>{l.statut?.organisation ? <PastilleEtat etat={l.statut.organisation === 'approuvée' ? 'reussi' : l.statut.organisation === 'refusée' ? 'corriger' : 'surveiller'}>{l.statut.organisation}</PastilleEtat> : '—'}</Td>
            {['doc2', 'doc1d', 'doc3'].map(k => <Td key={k} ton={l.statut?.[k] === 'non encodé' ? 'secondaire' : undefined}>{l.statut?.[k] || '—'}</Td>)}</>)} />
      </>)}
    </div>);
}

/* Les documents 2 et 3 d'eProm, lus par les services web de l'ETNIC et comparés à Lucie, organisation par
   organisation. Lecture seule : rien ne s'écrit, ni dans Lucie ni dans eProm. */
const MOTS_ECART = {
  prevu: 'prévu différent', reel: 'réel différent', intitule: 'intitulé différent', absent_eprom: 'pas dans eProm',
  absent_lucie: 'pas dans Lucie', periodes: 'périodes différentes', statut: 'statut différent', matricule_lucie: 'matricule absent de Lucie',
};
const chiffre = v => (v == null ? '—' : Number(v).toLocaleString('fr-BE'));

function EtatDoc({ r }) {
  if (!r) return <span className="text-slate-400">non lu</span>;
  if (r.enCours) return <span className="text-slate-400">lecture…</span>;
  if (r.erreur) return <PastilleEtat etat="corriger" title={r.erreur}>erreur</PastilleEtat>;
  if (!r.trouve) return <PastilleEtat etat="surveiller" title={(r.messages || []).map(m => m.texte).join(' · ')}>introuvable</PastilleEtat>;
  if (!r.nb_ecarts) return <PastilleEtat etat="reussi">concorde</PastilleEtat>;
  return <PastilleEtat etat="surveiller">{r.nb_ecarts} écart{r.nb_ecarts > 1 ? 's' : ''}</PastilleEtat>;
}

function DetailDoc({ r }) {
  if (!r?.trouve) return (r?.messages || []).length
    ? <Encadre etat="surveiller">{r.messages.map((m, i) => <div key={i}>{m.code ? `${m.code} — ` : ''}{m.texte}</div>)}</Encadre> : null;
  return (
    <section className="carte overflow-hidden">
      <EnteteCarte icone={IconFileDescription} titre={`UE ${r.ue} · organisation ${r.org}`}
        sous={`${r.approuve ? 'Document 2 approuvé par l’administration' : 'Document 2 pas encore approuvé'}${r.maj_le ? ` · modifié dans eProm le ${jour(r.maj_le)}` : ''}`} />
      <Tableau dense className="!border-0 !rounded-none">
        <TableauEntete><Th>N°</Th><Th>Dans eProm</Th><Th>Dans Lucie</Th><Th className="text-right">Prévu eProm / Lucie</Th>
          <Th className="text-right">Réel eProm / Lucie</Th><Th>État</Th></TableauEntete>
        <tbody>{r.activites.map((a, i) => (
          <FragmentActivite key={i} a={a} />))}</tbody>
      </Tableau>
    </section>);
}

function FragmentActivite({ a }) {
  return (<>
    <Tr>
      <Td className="tabular-nums">{a.num ?? '—'}{a.categorie ? <div className="text-mention text-slate-400">{a.categorie}</div> : null}</Td>
      <Td>{a.nom_eprom || '—'}</Td><Td>{a.nom_lucie || '—'}</Td>
      <Td className="text-right tabular-nums">{chiffre(a.prevu_eprom)} / {chiffre(a.prevu_lucie)}</Td>
      <Td className="text-right tabular-nums">{chiffre(a.reel_eprom)} / {chiffre(a.reel_lucie)}</Td>
      <Td>{a.ecarts.length ? a.ecarts.map(k => <PastilleEtat key={k} etat="surveiller" className="mr-1">{MOTS_ECART[k] || k}</PastilleEtat>)
        : <PastilleEtat etat="reussi">concorde</PastilleEtat>}</Td>
    </Tr>
    {a.enseignants.map((e, j) => (
      <Tr key={`e${j}`}>
        <Td />
        <Td colSpan={2} className="pl-6 text-second">{e.nom}{e.matricule ? <span className="text-slate-400"> · {e.matricule}</span> : null}</Td>
        <Td className="text-right text-second">statut {e.eprom?.statut || '—'} / {e.lucie?.statut || '—'}{e.eprom?.dispo ? ` · dispo ${e.eprom.dispo}` : ''}</Td>
        <Td className="text-right tabular-nums text-second">{chiffre(e.eprom?.periodes)} / {chiffre(e.lucie?.periodes)}</Td>
        <Td>{e.ecarts.map(k => <PastilleEtat key={k} etat={k === 'matricule_lucie' ? 'neutre' : 'surveiller'} className="mr-1">{MOTS_ECART[k] || k}</PastilleEtat>)}</Td>
      </Tr>))}
  </>);
}

function Documents23() {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [res, setRes] = useState({});
  const [ouvert, setOuvert] = useState(null);
  const [section, setSection] = useState('');
  const [q, setQ] = useState('');
  const [tout, setTout] = useState(false);
  const arret = useRef(false);
  useEffect(() => { appel(`/api/etnic/documents?annee=${getAnnee()}`).then(setD).catch(e => setErreur(e.message)); }, []);
  const cle = o => `${o.ue}#${o.org}`;
  const lire = async o => {
    setRes(x => ({ ...x, [cle(o)]: { enCours: true } }));
    try {
      const r = await appel(`/api/etnic/documents/${o.ue}/${o.org}?annee=${getAnnee()}`);
      setRes(x => ({ ...x, [cle(o)]: r }));
    } catch (e) { setRes(x => ({ ...x, [cle(o)]: { erreur: e.message } })); }
  };
  const sections = useMemo(() => [...new Set((d?.organisations || []).map(o => o.section).filter(Boolean))].sort(), [d]);
  const liste = useMemo(() => (d?.organisations || []).filter(o => (!section || o.section === section)
    && (!q || `${o.ue} ${o.nom || ''}`.toLowerCase().includes(q.toLowerCase()))), [d, section, q]);
  const toutLire = async () => {
    setTout(true); arret.current = false;
    for (const o of liste) { if (arret.current) break; await lire(o); }
    setTout(false);
  };
  if (erreur) return <Encadre etat="corriger">{erreur}</Encadre>;
  if (!d) return <p className="text-sm text-slate-400">Chargement…</p>;
  const a = d.acces;
  const lus = liste.map(o => res[cle(o)]).filter(r => r && !r.enCours);
  return (
    <div className="space-y-4">
      <section className="carte overflow-hidden">
        <EnteteCarte icone={IconPlugConnected} titre="Les services web de l’ETNIC"
          sous={a.configure ? `Accès réglé — environnement ${a.environnement === 'prod' ? 'de production' : 'de test (TQ)'}, établissement FASE ${a.fase}.`
            : 'L’accès n’est pas encore réglé sur le serveur.'} />
        <div className="px-4 py-3 text-second text-slate-600 space-y-2">
          <p>Lucie lit dans eProm le document 2 (activités, périodes prévues et réelles, approbation) et le document 3 (enseignants,
            statut, disponibilité, périodes) d’une organisation, et les compare aux attributions. Elle n’écrit rien dans eProm.</p>
          {!a.configure && (
            <ol className="list-decimal pl-5 space-y-1">
              <li>Demander au support de l’ETNIC un compte « Artefact » pour le serveur de Lucie (login et mot de passe), avec les
                profils techniques des services <b>EpromFormationDocument2</b> et <b>EpromFormationDocument3</b>, d’abord en test (TQ) puis en production.</li>
              <li>Jérôme pose le login et le mot de passe sur le serveur (ETNIC_WS_LOGIN, ETNIC_WS_MOTDEPASSE) ; ils ne passent jamais par l’écran.</li>
              <li>Cette page lit alors les documents.</li>
            </ol>)}
        </div>
      </section>

      <section className="carte overflow-hidden">
        <EnteteCarte icone={IconFileDescription} titre={`Organisations de ${getAnnee()} (${liste.length})`}
          sous={lus.length ? `${lus.length} lues · ${lus.filter(r => r.trouve && !r.nb_ecarts).length} concordent · ${lus.filter(r => r.nb_ecarts).length} avec des écarts · ${lus.filter(r => r.trouve === false || r.erreur).length} introuvables ou en erreur` : 'Rien n’a encore été lu.'}>
          {a.configure && (tout
            ? <button type="button" className="bouton" onClick={() => { arret.current = true; }}>Arrêter</button>
            : <button type="button" className="bouton" disabled={!liste.length} onClick={toutLire}><IconRefresh size={15} /> Tout lire</button>)}
        </EnteteCarte>
        <div className="px-4 py-2 flex flex-nowrap gap-2 items-center border-b border-slate-100">
          <div className="relative w-64">
            <IconSearch size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="controle controle-icone w-full" placeholder="UE, intitulé" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <select className="controle" value={section} onChange={e => setSection(e.target.value)}>
            <option value="">Toutes les sections</option>{sections.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <Tableau dense className="!border-0 !rounded-none">
          <TableauEntete><Th>UE</Th><Th>Organisation</Th><Th>Section</Th><Th>Dates dans Lucie</Th><Th>eProm</Th><Th /></TableauEntete>
          <tbody>{liste.map(o => {
            const r = res[cle(o)];
            return (
              <Tr key={cle(o)}>
                <Td><button type="button" className="text-left hover:underline" onClick={() => setOuvert(ouvert === cle(o) ? null : cle(o))}>
                  <b className="tabular-nums">{o.ue}</b> {o.nom}</button></Td>
                <Td className="tabular-nums">{o.org}</Td><Td>{o.section}</Td><Td>{periode(o.date_debut, o.date_fin)}</Td>
                <Td><EtatDoc r={r} /></Td>
                <Td className="text-right">{a.configure && !tout && (
                  <button type="button" className="bouton" onClick={async () => { await lire(o); setOuvert(cle(o)); }}>Lire</button>)}</Td>
              </Tr>);
          })}</tbody>
        </Tableau>
      </section>
      {ouvert && res[ouvert] && !res[ouvert].enCours && <DetailDoc r={res[ouvert]} />}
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
        {[['traductions', 'Traductions de codes', IconLanguage], ['numeros', 'Numéros de l’ETNIC', IconHash], ['eprom', 'Comparer à eProm', IconFileSpreadsheet], ['documents', 'Documents 2 et 3', IconFileDescription]].map(([k, l, Ic]) => (
          <button key={k} type="button" onClick={() => setFace(k)} className={`onglet-page flex items-center gap-1.5 ${face === k ? 'onglet-page-actif' : ''}`}>
            <Ic size={15} /> {l}</button>))}
      </div>
      {face === 'traductions' && <Traductions ecrit={ecrit} />}
      {face === 'numeros' && <Numeros ecrit={ecrit} />}
      {face === 'documents' && <Documents23 />}
      {face === 'eprom' && <DepuisEprom ecrit={ecrit} onEcrit={() => appel(`/api/etnic/bilan?annee=${getAnnee()}`).then(setBilan).catch(() => {})} />}
    </div>);
}
