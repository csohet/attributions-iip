// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES SALLES DU CAMPUS — Organisation → Le temps de l'école. On dépose l'export Hyperplanning des locaux (et, si on l'a,
 * les inscrits par UE de la HELB), Lucie compose une simulation ; on l'ouvre ici, et on crée un LIEN SECRET pour les collègues de
 * la HELB, qui n'ont pas de compte (`/salles/<jeton>`, sans connexion, en lecture seule ; « Nouveau lien » coupe l'ancien).
 * Direction et secrétariat. Serveur : `routes/simulateurSalles.js`.
 */
import { useEffect, useRef, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { EnteteCarte, Encadre, BulleAide, MenuPoints, useImportsEcran } from './ui.jsx';
import { demander, saisir } from '../lib/dialogue.jsx';
import SimulateurSalles from './SimulateurSalles.jsx';
import AttributionSalles, { ImpactQ1 } from './AttributionSalles.jsx';
import SessionJanvier from './SessionJanvier.jsx';
import StatsSalles from './StatsSalles.jsx';
import HoraireCampus from './HoraireCampus.jsx';

const api = (url, o = {}) => fetch(`/api/simulateur-salles${url}`, { ...o, headers: { ...authHeaders(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; });
const enBase64 = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(new Error('Fichier illisible.')); r.readAsDataURL(f); });
const fr = s => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString('fr-BE') : '');

function Resume({ r }) {
  if (!r) return null;
  return (
    <span className="text-second text-slate-500">
      {r.semaines} semaines, {r.salles} salles de cours, {r.heures?.toLocaleString('fr-BE')} h ; effectif connu pour {(r.heuresIIP + r.heuresHelb).toLocaleString('fr-BE')} h
      (IIP {r.heuresIIP?.toLocaleString('fr-BE')} h{r.helb ? `, HELB ${r.heuresHelb?.toLocaleString('fr-BE')} h` : ', sans le fichier de la HELB'}) ; {r.dispenses} dispenses de cours retirées à l’IIP.
    </span>);
}

/** `choisir` : dans l'outil « Locaux du campus » (étape 1, les périodes), la liste seule ; ouvrir une période la choisit. */
export default function SallesCampus({ choisir = null, choisie = null }) {
  const [liste, setListe] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [avis, setAvis] = useState(null);
  const [nom, setNom] = useState('');
  const [fExport, setFExport] = useState(null), [fHelb, setFHelb] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [ouverte, setOuverte] = useState(null);       // { id, nom, donnees }
  const [vue, setVue] = useState('horaire');          // l'horaire du campus d'abord ; puis simuler, attribuer…
  const [lien, setLien] = useState(null);             // { id, url } : ne s'affiche qu'à sa création

  const charger = () => api('').then(l => { setListe(l); return l; }).catch(e => setErreur(e.message));
  // ON NE DÉPOSE QU'UNE FOIS : la dernière simulation s'ouvre d'office ; Lucie la recompose seule quand il le faut.
  useEffect(() => { charger().then(l => { if (l?.length && !choisir) ouvrir(l[0].id); }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const importer = async e => {
    e.preventDefault(); setErreur(null); setAvis(null); setEnvoi(true);
    try {
      const corps = { nom, export: await enBase64(fExport), helb: fHelb ? await enBase64(fHelb) : null };
      const r = await api('/import', { method: 'POST', body: JSON.stringify(corps) });
      setNom(''); setFExport(null); setFHelb(null); e.target.reset();
      if (r.avertissement) setAvis(r.avertissement);
      await charger(); ouvrir(r.id);
    } catch (x) { setErreur(x.message); } finally { setEnvoi(false); }
  };
  const deposerHelb = async (s, f) => {
    if (!f) return; setErreur(null); setAvis(null); setEnvoi(true);
    try {
      await api(`/${s.id}/helb`, { method: 'PUT', body: JSON.stringify({ helb: await enBase64(f) }) });
      await charger(); if (ouverte?.id === s.id) ouvrir(s.id);
    } catch (x) { setErreur(x.message); } finally { setEnvoi(false); }
  };
  // LE CALENDRIER DES STAGES : déposé une fois sur la simulation ; il agit sur la projection du Q2.
  const deposerStages = async (s, f) => {
    if (!f) return; setErreur(null); setAvis(null); setEnvoi(true);
    try {
      const r = await api(`/${s.id}/stages`, { method: 'PUT', body: JSON.stringify({ stages: await enBase64(f) }) });
      setAvis(`Calendrier des stages lu : ${r.jours} jours de stage, ${r.classes} classes.${r.sansFormation?.length ? ` Sans formation dans l’export, donc sans effet : ${r.sansFormation.join(', ')}.` : ''}`);
      await charger(); if (ouverte?.id === s.id) ouvrir(s.id);
    } catch (x) { setErreur(x.message); } finally { setEnvoi(false); }
  };
  // LA SESSION DE JANVIER : l'horaire des examens du campus, hors Hyperplanning.
  const deposerExamens = async (s, f) => {
    if (!f) return; setErreur(null); setAvis(null); setEnvoi(true);
    try {
      const r = await api(`/${s.id}/examens`, { method: 'PUT', body: JSON.stringify({ examens: await enBase64(f) }) });
      setAvis(`Horaire des examens lu : ${r.lignes} lignes, effectif connu pour ${r.connus}.${r.helb ? '' : ' Sans le fichier de la HELB, ses épreuves n’ont pas d’effectif.'} Onglet « La session de janvier ».`);
      await charger(); ouvrir(s.id);
    } catch (x) { setErreur(x.message); } finally { setEnvoi(false); }
  };
  const ouvrir = id => (choisir ? Promise.resolve(choisir(id)) : api(`/${id}`).then(d => setOuverte({ id, ...d })).catch(e => setErreur(e.message)));
  // Deux liens : en lecture (la HELB, code facultatif) ; en écriture (l'ASBL, qui modifie l'horaire du campus : code obligatoire).
  const creerLien = async (s, droit = 'lecture') => {
    const ecr = droit === 'ecriture', actif = ecr ? s.lien_ecriture : s.lien;
    if (actif && !(await demander(`Créer un nouveau lien ${ecr ? 'de l’ASBL' : 'de la HELB'} pour « ${s.nom} » ? L’ancien cessera de fonctionner pour tous ceux qui l’ont reçu.`))) return;
    const code = await saisir({ message: ecr
      ? 'Ce lien permet de MODIFIER l’horaire du campus. Code d’accès à demander en plus du lien (au moins 4 caractères, obligatoire).'
      : 'Code d’accès à demander en plus du lien (au moins 4 caractères ; vide = pas de code). Par exemple une date que vos collègues connaissent.', indice: 'par exemple 01/09/1995' });
    if (code === null || (ecr && !code.trim())) return;
    api(`/${s.id}/lien`, { method: 'POST', body: JSON.stringify({ code, droit }) }).then(r => { setLien({ id: s.id, url: r.url, code: r.code ? code : '', droit }); charger(); }).catch(e => setErreur(e.message));
  };
  const couperLien = async (s, droit = 'lecture') => {
    if (!(await demander(`Couper le lien ${droit === 'ecriture' ? 'de l’ASBL' : 'de la HELB'} de « ${s.nom} » ? Personne ne pourra plus l’ouvrir.`))) return;
    api(`/${s.id}/lien?droit=${droit}`, { method: 'DELETE' }).then(() => { setLien(null); charger(); }).catch(e => setErreur(e.message));
  };
  const retirer = async s => {
    if (!(await demander(`Retirer la simulation « ${s.nom} » ? Son lien cessera aussi de fonctionner.`))) return;
    api(`/${s.id}`, { method: 'DELETE' }).then(() => { if (ouverte?.id === s.id) setOuverte(null); charger(); }).catch(e => setErreur(e.message));
  };
  const copier = async url => { try { await navigator.clipboard.writeText(url); } catch { /* le lien reste affiché, à sélectionner */ } };

  /* ENTRER → IMPORTER. Une nouvelle simulation
     et les trois fichiers de la simulation ouverte (HELB, stages, examens de janvier) se déclarent à « Importer » ; les champs
     cachés restent ici. Hors axe, les boutons restent sur la ligne. */
  const [formOuvert, setFormOuvert] = useState(false);
  const refHelb = useRef(null), refStages = useRef(null), refExamens = useRef(null);
  const idOuvert = choisir ? choisie : ouverte?.id;
  const sOuverte = idOuvert ? (liste || []).find(x => x.id === idOuvert) : null;
  const enRailImp = useImportsEcran([
    { cle: 'salles-nouvelle', titre: 'Nouvelle simulation des salles', quoi: 'Lucie compose la simulation (et la recompose chaque jour).', attend: 'Export Hyperplanning des locaux (.xlsx) et, facultatif, inscrits par UE de la HELB', onClick: () => setFormOuvert(true) },
    sOuverte?.garde && { cle: 'salles-helb', titre: `Inscrits de la HELB — ${sOuverte.nom}`, quoi: sOuverte.resume?.helb ? 'Remplace le fichier de la HELB.' : 'Donne leur effectif aux cours de la HELB.', attend: 'Inscrits par UE de la HELB (.xlsx)', onClick: () => refHelb.current?.click() },
    sOuverte && { cle: 'salles-stages', titre: `Calendrier des stages — ${sOuverte.nom}`, quoi: 'Les classes en stage quittent leurs salles au Q2.', attend: 'Calendrier des stages (.xlsx)', onClick: () => refStages.current?.click() },
    sOuverte && { cle: 'salles-examens', titre: `Horaire des examens de janvier — ${sOuverte.nom}`, quoi: 'Ouvre l’onglet « La session de janvier ».', attend: 'Horaire des examens du campus (.xlsx)', onClick: () => refExamens.current?.click() },
  ]);

  return (
    <div className="space-y-4">
      {!choisir && <div className="flex items-center gap-2">
        <h1 className="titre-ecran">Les salles du campus</h1>
        <BulleAide titre="Les salles du campus">À partir de l’export Hyperplanning des locaux, Lucie montre, créneau par créneau, quel cours occupe chaque salle et comment elle est remplie, et propose une meilleure répartition. Les collègues de la HELB l’ouvrent par un lien secret, sans compte. Rien n’est écrit dans Hyperplanning.{'\n\n'}Les fichiers se déposent par « Importer » ; les tableaux et PDF sortent d’Éditions. Les effectifs de l’IIP viennent de Lucie (année active), dispensés retirés ; sans le fichier de la HELB, ses cours n’ont pas d’effectif. Lucie garde les fichiers : on ne les dépose qu’une fois.</BulleAide>
      </div>}
      {sOuverte && <span className="hidden">
        <input ref={refHelb} type="file" accept=".xlsx" disabled={envoi} onChange={e => { deposerHelb(sOuverte, e.target.files?.[0]); e.target.value = ''; }} />
        <input ref={refStages} type="file" accept=".xlsx" disabled={envoi} onChange={e => { deposerStages(sOuverte, e.target.files?.[0]); e.target.value = ''; }} />
        <input ref={refExamens} type="file" accept=".xlsx" disabled={envoi} onChange={e => { deposerExamens(sOuverte, e.target.files?.[0]); e.target.value = ''; }} />
      </span>}
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {avis && <Encadre etat="surveiller">{avis}</Encadre>}

      {(!enRailImp || formOuvert || (liste != null && !liste.length)) && <details className="carte" open={formOuvert || (liste != null && !liste.length)}>
        <summary className="px-4 py-3 cursor-pointer text-sm font-semibold" style={{ color: 'var(--c-principal)' }}>
          {liste?.length ? 'Déposer un nouvel export (un autre quadrimestre, un export plus récent)' : 'Nouvelle simulation'}</summary>
      <form onSubmit={importer}>
        <div className="px-4 py-3 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <label className="text-sm flex flex-col gap-1"><span className="text-slate-500">Nom</span>
            <input id="salles-nom" className="controle" value={nom} onChange={e => setNom(e.target.value)} placeholder="Erasme, Q1 2026-2027" required maxLength={80} /></label>
          <label className="text-sm flex flex-col gap-1"><span className="text-slate-500">Export Hyperplanning des locaux (.xlsx)</span>
            <input id="salles-export" type="file" accept=".xlsx" required onChange={e => setFExport(e.target.files?.[0] || null)} /></label>
          <label className="text-sm flex flex-col gap-1"><span className="text-slate-500">Inscrits par UE de la HELB (.xlsx, facultatif)</span>
            <input id="salles-helb" type="file" accept=".xlsx" onChange={e => setFHelb(e.target.files?.[0] || null)} /></label>
        </div>
        <div className="px-4 pb-3 flex flex-wrap items-center gap-3">
          <button type="submit" className="bouton bouton-fort" disabled={envoi || !fExport || !nom.trim()}>{envoi ? 'Lucie compose la simulation…' : 'Composer la simulation'}</button>
        </div>
      </form>
      </details>}

      <div className="carte" id="les-periodes">
        {choisir && <p className="px-4 pt-3 text-second text-slate-600">Pour donner accès à quelqu’un : bouton « Plus » de la période → « Créer un lien pour la HELB » (il lit) ou « Créer le lien de l’ASBL » (il modifie). Le lien ne s’affiche qu’une fois : copiez-le aussitôt.</p>}
        <EnteteCarte titre={choisir ? 'Les périodes' : 'Les simulations'} sous={choisir ? 'Une période = un export Hyperplanning déposé (Q1, Q2…). La session de janvier se dépose sur la période du Q1.' : null} />
        {!liste ? <p className="px-4 py-3 text-sm text-slate-500">Chargement…</p>
          : !liste.length ? <p className="px-4 py-3 text-sm text-slate-500">Aucune simulation encore. Déposez l’export Hyperplanning pour en composer une.</p>
          : liste.map(s => (
            <div key={s.id} className="ligne-maison px-4 py-3 space-y-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <b className="text-sm">{s.nom}</b>
                <span className="text-second text-slate-500">déposée le {fr(s.cree_le)} par {s.cree_par}{s.garde ? ` · recomposée chaque jour avec les effectifs à jour${s.compose_le ? ` (dernière fois le ${fr(s.compose_le)})` : ''}` : ' · composée avant que Lucie garde les fichiers : à redéposer une fois'}</span>
              </div>
              <Resume r={s.resume} />
              <div className="flex flex-wrap items-center gap-2">
                {/* « Ouvrir » est l'action forte ; le lien, les fichiers (hors axe) et « Retirer » vont dans « Plus ». */}
                {choisir && choisie === s.id ? <span className="pastille-etat" data-etat="reussi">Période en cours</span>
                  : <button type="button" className="bouton bouton-fort" onClick={() => ouvrir(s.id)}>{choisir ? 'Travailler sur cette période' : 'Ouvrir'}</button>}
                <MenuPoints libelle="Plus" items={[
                  { label: s.lien ? 'Nouveau lien pour la HELB' : 'Créer un lien pour la HELB', onClick: () => creerLien(s) },
                  { label: 'Couper le lien de la HELB', cache: !s.lien, onClick: () => couperLien(s) },
                  { label: s.lien_ecriture ? 'Nouveau lien de l’ASBL (modifier l’horaire)' : 'Créer le lien de l’ASBL (modifier l’horaire)', onClick: () => creerLien(s, 'ecriture') },
                  { label: 'Couper le lien de l’ASBL', cache: !s.lien_ecriture, onClick: () => couperLien(s, 'ecriture') },
                  ...(!enRailImp ? [
                    { label: s.resume?.helb ? 'Remplacer le fichier de la HELB' : 'Déposer le fichier de la HELB', cache: !s.garde, disabled: envoi, onClick: () => ouvrir(s.id).then(() => setTimeout(() => refHelb.current?.click(), 50)) },
                    { label: s.stages_jours ? 'Remplacer le calendrier des stages' : 'Déposer le calendrier des stages', disabled: envoi, onClick: () => ouvrir(s.id).then(() => setTimeout(() => refStages.current?.click(), 50)) },
                    { label: s.examens_lignes ? 'Remplacer l’horaire des examens' : 'Déposer l’horaire des examens (janvier)', disabled: envoi, onClick: () => ouvrir(s.id).then(() => setTimeout(() => refExamens.current?.click(), 50)) },
                  ] : []),
                  { label: 'Retirer la simulation', destructif: true, onClick: () => retirer(s) },
                ]} />
                {s.stages_jours ? <span className="text-second text-slate-500">Stages : {s.stages_jours} jours déposés</span> : null}
                {s.lien_ecriture && <span className="text-second text-slate-500">Lien de l’ASBL (modifie l’horaire) actif depuis le {fr(s.lien_ecriture.cree_le)} · ouvert {s.lien_ecriture.acces} fois</span>}
                {s.lien && <span className="text-second text-slate-500">Lien de la HELB actif{s.lien.code ? ', protégé par un code,' : ''} depuis le {fr(s.lien.cree_le)} · ouvert {s.lien.acces} fois{s.lien.dernier_acces ? `, la dernière le ${fr(s.lien.dernier_acces)}` : ''}</span>}
              </div>
              {lien?.id === s.id && (
                <Encadre etat="disponible" titre="Le lien à envoyer">
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <input readOnly className="controle flex-1 min-w-0" value={lien.url} onFocus={e => e.target.select()} aria-label="Lien secret" />
                    <button type="button" className="bouton" onClick={() => copier(lien.url)}>Copier</button>
                    {typeof navigator !== 'undefined' && navigator.share && <button type="button" className="bouton" onClick={() => navigator.share({ title: 'Horaires et logistique — campus Erasme', url: lien.url }).catch(() => {})}>Partager</button>}
                  </div>
                  {lien.code && <p className="mt-1">Code d’accès : <b>{lien.code}</b> — à donner à part, par exemple de vive voix ou dans un autre message.</p>}
                  <p className="mt-1">Il ne s’affiche qu’une fois. {lien.droit === 'ecriture' ? 'Avec ce lien et son code, on MODIFIE l’horaire du campus ; chaque changement porte le nom donné à l’entrée.' : 'Quiconque a ce lien voit la simulation (cours, salles, effectifs ; aucune donnée personnelle).'} « Nouveau lien » ou « Couper le lien » l’arrête.</p>
                </Encadre>)}
            </div>))}
      </div>

      {ouverte && !choisir && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <h2 className="titre-carte">{ouverte.nom}</h2>
            <div className="flex gap-4" role="tablist" aria-label="Simuler ou attribuer">
              {[['horaire', 'L’horaire du campus'], ['simuler', 'Le simulateur'], ['impact', 'Ce que cela aurait changé'], ['attribuer', 'Attribuer les locaux'], ...(ouverte.donnees?.examens ? [['janvier', 'La session de janvier']] : []), ['stats', 'Les statistiques']].map(([v, l]) => (
                <button key={v} type="button" role="tab" aria-selected={vue === v} onClick={() => setVue(v)} className={vue === v ? 'onglet-page onglet-page-actif' : 'onglet-page'}>{l}</button>))}
            </div>
          </div>
          {vue === 'horaire' ? <HoraireCampus key={ouverte.id} simulationId={ouverte.id} donnees={ouverte.donnees} onDonnees={d => setOuverte(o => (o?.id === ouverte.id ? { ...o, donnees: d } : o))} />
            : vue === 'stats' ? <StatsSalles key={ouverte.id} donnees={ouverte.donnees} />
            : vue === 'janvier' && ouverte.donnees?.examens ? <SessionJanvier key={ouverte.id} donnees={ouverte.donnees} simulationId={ouverte.id} />
            : vue === 'simuler' ? <SimulateurSalles key={ouverte.id} donnees={ouverte.donnees} /> : vue === 'impact' ? <ImpactQ1 key={ouverte.id} donnees={ouverte.donnees} /> : <AttributionSalles key={ouverte.id} simulation={ouverte} />}
        </div>)}
    </div>
  );
}
