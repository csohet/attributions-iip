// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * CHERCHER POUR UN PROJET DE CERTIFICATION, ET MES PROJETS. La direction décrit son projet et pose, si elle veut, des
 * mots-clés obligatoires et des filtres ; le serveur (lib/moteurDossiers.js) classe les dossiers, dit pourquoi, et propose
 * un parcours d'unités. Ce qu'on garde va dans un projet nommé — le panier —, qui s'annote, s'imprime et part en Excel.
 */
import { useCallback, useEffect, useState } from 'react';
import { IconSearch, IconRoute, IconBookmark, IconPrinter, IconFileSpreadsheet, IconTrash, IconFolder } from '@tabler/icons-react';
import * as XLSX from 'xlsx';
import { authHeaders, estAccesCode } from '../lib/api.js';
import { passeRole } from '../lib/droits.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, TrTotal, PastilleEtat, Encadre, Fenetre, ListeEtats, LigneEtat } from './ui.jsx';
import { BoutonFiltres, PastillesFiltres } from './PanneauFiltres.jsx';
import PreviewModal from './PreviewModal.jsx';

// LE RÉSEAU D'ORIGINE D'UN DOSSIER : CPEONS, FeLSI, WBE, SeGEC… ou Lucie (nos dossiers). Il se dit dans les listes, jamais dans un titre.
export function Reseau({ r }) {
  if (!r) return null;
  return <span className="inline-block px-1.5 py-px text-[10px] font-bold tracking-wide border border-slate-300 text-slate-600 bg-white whitespace-nowrap" title="Réseau d'origine du dossier">{r}</span>;
}

const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
const date = d => (d && d < '2100' ? d.slice(0, 10).split('-').reverse().join('/') : '—');
const nombre = n => (n == null ? '—' : Number(n).toLocaleString('fr-BE'));
const SEGMENT = b => `px-3 ${b ? 'bg-iip-blue text-white font-semibold' : ''}`;

/* ── GARDER DANS UN PROJET ─────────────────────────────────────────────── */
function FenetreGarder({ refs, projet, onFermer, onGarde }) {
  const [projets, setProjets] = useState([]);
  const [choix, setChoix] = useState('nouveau');
  const [nom, setNom] = useState('');
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { appel('/api/dossiers-fwb/projets').then(p => { setProjets(p); if (p.length) setChoix(String(p[0].id)); }).catch(() => {}); }, []);
  const garder = async () => {
    setEnvoi(true);
    try {
      const p = choix === 'nouveau'
        ? await appel('/api/dossiers-fwb/projets', { method: 'POST', body: JSON.stringify({ nom, description: projet.description, mots_cles: projet.mots_cles, refs }) })
        : await appel(`/api/dossiers-fwb/projets/${choix}/dossiers`, { method: 'POST', body: JSON.stringify({ refs }) });
      onGarde(p);
    } catch (e) { informer(`❌ ${e.message}`); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre icone={IconBookmark} titre={`Garder ${refs.length} dossier${refs.length > 1 ? 's' : ''} dans un projet`} large="petite" onFermer={onFermer}
      pied={<button className="bouton bouton-fort" disabled={envoi || (choix === 'nouveau' && !nom.trim())} onClick={garder}>Garder</button>}>
      <div className="space-y-3 text-sm">
        {projets.length > 0 && <label className="flex flex-col gap-1">Projet
          <select className="controle" value={choix} onChange={e => setChoix(e.target.value)}>
            {projets.map(p => <option key={p.id} value={p.id}>{p.nom} ({p.dossiers})</option>)}
            <option value="nouveau">+ Un nouveau projet…</option>
          </select></label>}
        {choix === 'nouveau' && <label className="flex flex-col gap-1">Nom du nouveau projet
          <input className="controle" autoFocus value={nom} onChange={e => setNom(e.target.value)} placeholder="ex. Certificat en design numérique" data-reponses="non" />
          <span className="text-second text-slate-500">La description et les mots-clés de la recherche y sont gardés.</span></label>}
      </div>
    </Fenetre>
  );
}

/* ── LE MOTEUR ─────────────────────────────────────────────────────────── */
export function MoteurProjet({ onOuvrir, depart, onProjetGarde, MotsCles, cible, plafond = null }) {
  const [q, setQ] = useState({ description: '', mots_cles: '', type: '', per_min: '', per_max: '', depuis: '', archives: true, non_lus: false });
  const [res, setRes] = useState(null);
  const [cherche, setCherche] = useState(false);
  const [coches, setCoches] = useState(new Set());
  const [garder, setGarder] = useState(null);
  const direction = passeRole('admin') || estAccesCode();
  const regler = (k, v) => setQ(x => ({ ...x, [k]: v }));
  useEffect(() => { if (depart) setQ(x => ({ ...x, description: depart.description || '', mots_cles: depart.mots_cles || '' })); }, [depart]);
  // Dans une microcertification, ce qu'on coche entre directement dans SON projet (cible) : pas de fenêtre pour choisir.
  const garderRefs = async refs => {
    if (!cible) return setGarder(refs);
    try { const p = await appel(`/api/dossiers-fwb/projets/${cible.id}/dossiers`, { method: 'POST', body: JSON.stringify({ refs }) });
      setCoches(new Set()); onProjetGarde?.(p); } catch (e) { informer(`❌ ${e.message}`); }
  };

  const chercher = async () => {
    if (!q.description.trim() && !q.mots_cles.trim()) return informer('Décrivez le projet ou posez au moins un mot-clé.');
    setCherche(true);
    try { setRes(await appel('/api/dossiers-fwb/moteur', { method: 'POST', body: JSON.stringify({ ...q, plafond }) })); setCoches(new Set()); }
    catch (e) { informer(`❌ ${e.message}`); } finally { setCherche(false); }
  };
  const basculer = ref => setCoches(s => { const n = new Set(s); n.has(ref) ? n.delete(ref) : n.add(ref); return n; });

  const filtres = [
    { k: 'pmin', libelle: 'Périodes au moins', actif: q.per_min !== '', etiquette: `au moins ${q.per_min} périodes`, off: () => regler('per_min', ''),
      champ: <input className="controle" type="number" min="0" value={q.per_min} onChange={e => regler('per_min', e.target.value)} /> },
    { k: 'pmax', libelle: 'Périodes au plus', actif: q.per_max !== '', etiquette: `au plus ${q.per_max} périodes`, off: () => regler('per_max', ''),
      champ: <input className="controle" type="number" min="0" value={q.per_max} onChange={e => regler('per_max', e.target.value)} /> },
    { k: 'depuis', libelle: 'Approuvé depuis', actif: !!q.depuis, etiquette: `approuvé depuis le ${date(q.depuis)}`, off: () => regler('depuis', ''),
      champ: <input className="controle" type="date" value={q.depuis} onChange={e => regler('depuis', e.target.value)} /> },
    { k: 'arch', libelle: '', actif: !q.archives, etiquette: 'sans les dossiers archivés', off: () => regler('archives', true),
      champ: <label className="flex items-center gap-2"><input type="checkbox" checked={!q.archives} onChange={e => regler('archives', !e.target.checked)} /> Écarter les dossiers « archivés » par leur source</label> },
    { k: 'nonlus', libelle: '', actif: q.non_lus, etiquette: 'avec les dossiers pas encore lus', off: () => regler('non_lus', false),
      champ: <label className="flex items-center gap-2"><input type="checkbox" checked={q.non_lus} onChange={e => regler('non_lus', e.target.checked)} /> Inclure les dossiers dont le Word n’est pas encore lu (intitulé seul)</label> },
  ];
  const toutEffacer = () => setQ(x => ({ ...x, per_min: '', per_max: '', depuis: '', archives: true, non_lus: false }));
  const P = res?.parcours;

  return (
    <div className="space-y-5">
      <div className="carte">
        <EnteteCarte icone={IconSearch} titre="Chercher des dossiers pour un projet de certification"
          sous="Décrivez le métier, le public et les compétences visées : Lucie classe les dossiers par ressemblance, mots de la même famille compris." />
        <div className="p-4 space-y-3">
          <textarea className="controle !h-auto !leading-normal w-full min-h-[6rem] py-2" data-reponses="non" value={q.description} onChange={e => regler('description', e.target.value)}
            placeholder="ex. Former des assistants capables de concevoir l’interface d’une application web, de mener des tests avec les utilisateurs et de rédiger la documentation…" />
          <div className="flex flex-nowrap items-center gap-2">
            <input className="controle flex-1 min-w-0" value={q.mots_cles} onChange={e => regler('mots_cles', e.target.value)} data-reponses="non"
              onKeyDown={e => e.key === 'Enter' && chercher()} placeholder="Mots-clés qui doivent figurer (facultatif) — ex. accessibilité prototype" />
            <div className="segments flex-none">
              {[['', 'Tout'], ['ue', 'Unités'], ['section', 'Sections']].map(([v, l]) => (
                <button key={v} type="button" className={SEGMENT(q.type === v)} onClick={() => regler('type', v)}>{l}</button>))}
            </div>
            <BoutonFiltres filtres={filtres} toutEffacer={toutEffacer} />
            <button className="bouton bouton-fort flex-none" disabled={cherche} onClick={chercher}><IconSearch size={15} /> {cherche ? 'Recherche…' : 'Chercher'}</button>
          </div>
          <PastillesFiltres filtres={filtres} toutEffacer={toutEffacer} />
        </div>
      </div>

      {res && <>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <b>{nombre(res.total)} dossier{res.total > 1 ? 's' : ''}</b><span className="text-slate-500">répondent. Les mots retenus :</span>
          {res.termes.map(t => (
            <PastilleEtat key={t.racine} etat={t.dossiers ? (t.exige ? 'fort' : 'disponible') : 'indisponible'}
              title={t.dossiers ? `${t.dossiers} dossier(s) le portent${t.exige ? ' — mot-clé obligatoire' : ''}` : 'aucun dossier de la base ne porte ce mot'}>{t.mot}</PastilleEtat>))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
          <div className="space-y-2">
            {coches.size > 0 && direction && <div className="flex items-center gap-3 text-sm">
              <span>{coches.size} coché{coches.size > 1 ? 's' : ''}</span>
              <button className="bouton" onClick={() => garderRefs([...coches])}><IconBookmark size={15} /> {cible ? 'Retenir dans la microcertification' : 'Garder dans un projet'}</button>
              <button className="text-iip-blue underline text-second" onClick={() => setCoches(new Set())}>Tout décocher</button>
            </div>}
            {!res.resultats.length && <Encadre etat="surveiller">Aucun dossier ne répond. Retirez un mot-clé obligatoire ou un filtre, ou décrivez le projet autrement.</Encadre>}
            <ListeEtats>{res.resultats.map(d => (
              <LigneEtat key={d.ref} etat={d.source === 'lucie' ? 'reussi' : 'neutre'}
                titre={<button type="button" className="truncate hover:underline text-left" onClick={() => onOuvrir(d.ref)}>{d.code} — {d.libelle}</button>}
                meta={<>
                  <Reseau r={d.reseau} />
                  {d.type === 'section' && <PastilleEtat etat="fort">section</PastilleEtat>}
                  {d.archive && <PastilleEtat etat="indisponible">archivé</PastilleEtat>}
                  {!d.lu && <PastilleEtat etat="indisponible">Word pas encore lu</PastilleEtat>}
                  {plafond && d.type === 'ue' && (d.per_eleves || 0) > plafond && <PastilleEtat etat="surveiller" title={`Au-delà de ${plafond} périodes, l'unité seule dépasse 9 ECTS`}>dépasse 9 ECTS à elle seule</PastilleEtat>}
                </>}
                sous={`${nombre(d.per_eleves)} périodes${d.ects != null ? ` · ${d.ects} ECTS` : ''} · approuvé le ${date(d.date_approbation)} · ${d.couverture} % des mots du projet, dans : ${d.champs.join(', ')}`}
                droite={<span className="flex items-center gap-3 flex-none">
                  <span className="w-20" title={`Pertinence ${d.pertinence} %`}>
                    <span className="block h-1.5 bg-slate-100"><span className="block h-1.5" style={{ width: `${d.pertinence}%`, background: 'var(--c-principal)' }} /></span>
                  </span>
                  {direction && <input type="checkbox" aria-label="Cocher pour le garder" checked={coches.has(d.ref)} onChange={() => basculer(d.ref)} />}
                </span>}>
                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                  <span className="text-mention text-slate-400 uppercase tracking-wide">porte</span>
                  {d.mots.map(m => <span key={m} className="text-mention px-1.5 py-0.5 text-white" style={{ background: 'var(--c-principal)' }}>{m}</span>)}
                </div>
                {d.synthese && <p className="text-second text-slate-600 mb-1.5">{d.synthese}</p>}
                {d.mots_cles?.length > 0 && MotsCles && <div className="flex items-baseline gap-1.5 mb-1.5">
                  <span className="text-mention text-slate-400 uppercase tracking-wide flex-none">mots-clés</span>
                  <MotsCles mots={d.mots_cles} max={8} onCle={m => regler('mots_cles', `${q.mots_cles} ${m}`.trim())} />
                </div>}
                {d.extraits.map((x, i) => (
                  <p key={i} className="text-second text-slate-600 leading-snug mb-1"><span className="text-slate-400 uppercase text-mention tracking-wide mr-2">{x.champ}</span>{x.texte}</p>))}
              </LigneEtat>))}
            </ListeEtats>
          </div>

          {P && <div className="carte xl:sticky xl:top-4">
            <EnteteCarte icone={IconRoute} titre="Un parcours proposé"
              sous={plafond ? `Les unités qui couvrent le plus de mots du projet sans dépasser 9 ECTS (${plafond} périodes au plus) — une base de travail, à corriger.`
                : 'Les unités qui, ensemble, couvrent le plus de mots du projet — une base de travail, à corriger.'} />
            <div className="p-4 space-y-3 text-sm">
              <div className="flex gap-6">
                <span><b className="text-[17px] tabular-nums">{P.unites.length}</b> unités</span>
                <span><b className="text-[17px] tabular-nums">{nombre(P.periodes)}</b> périodes</span>
                {P.ects != null && <span><b className="text-[17px] tabular-nums">{P.ects}</b> ECTS</span>}
              </div>
              <ol className="space-y-2">{P.unites.map((u, i) => (
                <li key={u.ref} className="border-t border-slate-100 pt-2">
                  <button type="button" className="text-left hover:underline" onClick={() => onOuvrir(u.ref)}><b>{i + 1}. {u.libelle}</b></button>
                  <div className="text-second text-slate-500">{u.code} · {nombre(u.per_eleves)} p.{u.ects != null ? ` · ${u.ects} ECTS` : ''}</div>
                  <div className="text-second text-slate-600">apporte : {u.apporte.join(', ')}</div>
                </li>))}</ol>
              {P.sections.length > 0 && <div>
                <div className="intertitre">Déjà réunies dans une section</div>
                {P.sections.map(s => (
                  <button key={s.code} type="button" className="block text-left text-second hover:underline" disabled={!s.id} onClick={() => s.id && onOuvrir(String(s.id))}>
                    {s.code} — {s.libelle || 'section'} ({s.unites} des unités)</button>))}
              </div>}
              {P.manquants.length > 0 && <Encadre etat="surveiller" titre="Ce que le parcours ne couvre pas encore">{P.manquants.join(', ')}</Encadre>}
              {direction && <button className="bouton w-full justify-center" onClick={() => garderRefs(P.unites.map(u => u.ref))}>
                <IconBookmark size={15} /> {cible ? 'Retenir ce parcours' : 'Garder ce parcours dans un projet'}</button>}
            </div>
          </div>}
        </div>
      </>}

      {garder && <FenetreGarder refs={garder} projet={q} onFermer={() => setGarder(null)}
        onGarde={p => { setGarder(null); setCoches(new Set()); informer(`✓ Gardé dans le projet « ${p.nom} » (${p.dossiers.length} dossiers).`); onProjetGarde?.(p.id); }} />}
    </div>
  );
}

/* ── MES PROJETS ───────────────────────────────────────────────────────── */
export function MesProjets({ onOuvrir, choisi, onChoisir, onRelancer }) {
  const [projets, setProjets] = useState(null);
  const [p, setP] = useState(null);
  const [apercu, setApercu] = useState(null);
  const direction = passeRole('admin') || estAccesCode();
  const lireListe = useCallback(() => appel('/api/dossiers-fwb/projets').then(l => setProjets(l.filter(x => x.nature !== 'micro'))).catch(e => informer(`❌ ${e.message}`)), []);
  useEffect(() => { lireListe(); }, [lireListe]);
  useEffect(() => {
    if (!choisi) { setP(null); return; }
    appel(`/api/dossiers-fwb/projets/${choisi}`).then(setP).catch(e => informer(`❌ ${e.message}`));
  }, [choisi]);
  const maj = async (url, opts) => { try { setP(await appel(url, opts)); lireListe(); } catch (e) { informer(`❌ ${e.message}`); } };
  const supprimer = async () => {
    if (!(await demander(`Supprimer le projet « ${p.nom} » ? Les dossiers restent dans la base ; seule la liste du projet disparaît.`))) return;
    try { await appel(`/api/dossiers-fwb/projets/${p.id}`, { method: 'DELETE' }); onChoisir(null); lireListe(); } catch (e) { informer(`❌ ${e.message}`); }
  };
  const imprimer = async () => { try { setApercu((await appel(`/api/dossiers-fwb/projets/${p.id}/document`)).html); } catch (e) { informer(`❌ ${e.message}`); } };
  const excel = () => {
    const lignes = p.dossiers.map((d, i) => ({ 'N°': i + 1, Code: d.code, Intitulé: d.libelle, Nature: d.type === 'section' ? 'section' : 'unité',
      Réseau: d.reseau || '', Périodes: d.per_eleves ?? '', ECTS: d.ects ?? '', 'Approuvé le': date(d.date_approbation), Note: d.note || '' }));
    const ws = XLSX.utils.json_to_sheet(lignes);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Projet');
    XLSX.writeFile(wb, `Projet de certification — ${p.nom}.xlsx`);
  };

  if (!projets) return <p className="text-sm text-slate-400">Chargement…</p>;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[300px_minmax(0,1fr)] gap-5 items-start">
      <div className="carte">
        <EnteteCarte icone={IconFolder} titre="Mes projets" sous={`${projets.length} projet${projets.length > 1 ? 's' : ''}`} />
        {!projets.length && <p className="p-4 text-sm text-slate-500">Aucun projet. Cherchez des dossiers, cochez-les et « Garder dans un projet ».</p>}
        <ListeEtats className="!border-0">{projets.map(x => (
          <LigneEtat key={x.id} etat={String(x.id) === String(choisi) ? 'disponible' : 'neutre'} titre={x.nom}
            sous={`${x.dossiers} dossier${x.dossiers > 1 ? 's' : ''} · modifié le ${date(x.maj_le)}`} onClick={() => onChoisir(x.id)} />))}
        </ListeEtats>
      </div>

      {p ? <div className="carte">
        <EnteteCarte icone={IconBookmark} titre={p.nom} sous={`Créé par ${p.cree_par || '—'} le ${date(p.cree_le)}`}>
          <button className="bouton" onClick={() => onRelancer(p)} title="Rouvrir la recherche avec la description de ce projet"><IconSearch size={15} /> Chercher encore</button>
          <button className="bouton" onClick={imprimer}><IconPrinter size={15} /> Imprimer</button>
          <button className="bouton" onClick={excel}><IconFileSpreadsheet size={15} /> Excel</button>
          {direction && <button className="bouton bouton-detruire" onClick={supprimer} aria-label="Supprimer le projet"><IconTrash size={15} /></button>}
        </EnteteCarte>
        <div className="p-4 space-y-3">
          <label className="flex flex-col gap-1 text-sm">Le projet
            <textarea className="controle !h-auto !leading-normal min-h-[4rem] py-2" data-reponses="non" defaultValue={p.description || ''} key={`d${p.id}`} disabled={!direction}
              onBlur={e => e.target.value !== (p.description || '') && maj(`/api/dossiers-fwb/projets/${p.id}`, { method: 'PUT', body: JSON.stringify({ description: e.target.value }) })} />
          </label>
          <Tableau dense>
            <TableauEntete><tr><Th>Code</Th><Th>Réseau</Th><Th>Intitulé</Th><Th align="droite">Périodes</Th><Th align="droite">ECTS</Th><Th>Note</Th><Th /></tr></TableauEntete>
            <tbody>
              <TrTotal><Td colSpan={3}>Total des unités ({p.totaux.unites})</Td><Td align="droite">{nombre(p.totaux.periodes)}</Td><Td align="droite">{nombre(p.totaux.ects)}</Td><Td /><Td /></TrTotal>
              {p.dossiers.map(d => (
                <Tr key={d.ref}>
                  <Td className="whitespace-nowrap"><button type="button" className="hover:underline" onClick={() => onOuvrir(d.ref)}>{d.code}</button></Td>
                  <Td><Reseau r={d.reseau} /></Td>
                  <Td>{d.libelle} {d.type === 'section' && <PastilleEtat etat="fort">section</PastilleEtat>}</Td>
                  <Td align="droite">{nombre(d.per_eleves)}</Td><Td align="droite">{nombre(d.ects)}</Td>
                  <Td className="min-w-[14rem]"><input className="controle w-full" key={`${p.id}${d.ref}`} defaultValue={d.note || ''} disabled={!direction} data-reponses="non"
                    placeholder="une remarque…" onBlur={e => e.target.value !== (d.note || '') && maj(`/api/dossiers-fwb/projets/${p.id}/dossiers/${encodeURIComponent(d.ref)}`, { method: 'PUT', body: JSON.stringify({ note: e.target.value }) })} /></Td>
                  <Td>{direction && <button type="button" className="text-slate-400 hover:text-[var(--c-refuse)]" aria-label="Retirer du projet"
                    onClick={() => maj(`/api/dossiers-fwb/projets/${p.id}/dossiers/${encodeURIComponent(d.ref)}`, { method: 'DELETE' })}><IconTrash size={15} /></button>}</Td>
                </Tr>))}
            </tbody>
          </Tableau>
          {!p.dossiers.length && <p className="text-sm text-slate-500">Le projet est vide : « Chercher encore » et cochez des dossiers.</p>}
        </div>
      </div> : <div className="text-sm text-slate-500 p-4">{projets.length ? 'Choisissez un projet à gauche.' : ''}</div>}

      {apercu && <PreviewModal html={apercu} titre={`Projet — ${p?.nom}`} nomFichier={`Projet de certification — ${p?.nom}.pdf`} envoiPossible={false} onClose={() => setApercu(null)} />}
    </div>
  );
}
