// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA DÉLIVRANCE D'UNE MICROCERTIFICATION — étape 7 : les apprenants (de Lucie ou du partenaire) et leurs compétences
 * transversales ; étape 8 : la grille du jury (chaque acquis atteint ou non, tous pour réussir), puis la délivrance
 * (numéro, QR vérifiable sans nom), l'impression et l'envoi de l'attestation et de son Supplément Europass.
 */
import { useCallback, useEffect, useState } from 'react';
import { IconPlus, IconTrash, IconPrinter, IconSend, IconCertificate, IconSearch } from '@tabler/icons-react';
import { appelMicro, estPublic, pdfMicro } from '../lib/microAppel.js';
import { estAccesCode } from '../lib/api.js';
import { informer, demander } from '../lib/dialogue.jsx';
import PreviewModal, { PagesPdf } from './PreviewModal.jsx';
import { Fenetre, OutilFenetre, Encadre } from './ui.jsx';
import AttenteDocuments from './AttenteDocuments.jsx';

/** L'aperçu d'une pièce : dans Lucie, l'aperçu habituel (PDF serveur) ; sur la page publique du modèle, la pièce elle-même, imprimable. */
export function ApercuPiece({ html, titre, nomFichier, onClose }) {
  if (!estPublic()) return <PreviewModal html={html} titre={titre} nomFichier={nomFichier} envoiPossible={false} onClose={onClose} />;
  let cadre = null;
  return <Fenetre titre={titre} onFermer={onClose} large="grande" hauteurFixe
    outils={<OutilFenetre Icone={IconPrinter} titre="Imprimer" onClick={() => cadre?.contentWindow?.print()} />}>
    <iframe ref={el => { cadre = el; }} title={titre} srcDoc={html} className="w-full border-0 bg-white" style={{ height: '78vh' }} />
  </Fenetre>;
}

const appel = appelMicro;
/* LE DIPLÔME NUMÉRIQUE EUROPÉEN : un nuage aux douze étoiles du drapeau européen. */
function NuageEurope({ taille = 22 }) {
  const etoiles = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return [12 + 4.2 * Math.cos(a), 14.2 + 4.2 * Math.sin(a)]; });
  return <svg width={taille} height={taille * 0.8} viewBox="0 0 24 19.2" aria-hidden="true">
    <path d="M6.5 18.6h11.2a4.6 4.6 0 0 0 .5-9.2 6.2 6.2 0 0 0-11.9-.9A4.9 4.9 0 0 0 6.5 18.6z" fill="#003399" transform="translate(0 -0.4)" />
    {etoiles.map(([x, y], i) => <circle key={i} cx={x} cy={y - 2.4} r="0.62" fill="#FFCC00" />)}
  </svg>;
}
const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const nomDe = a => `${String(a.nom || '').toUpperCase()} ${a.prenom || ''}`.trim();

function useDelivrance(projetId) {
  const [etat, setEtat] = useState(null);
  const lire = useCallback(() => appel(`/api/dossiers-fwb/projets/${projetId}/apprenants`).then(setEtat).catch(e => informer(`❌ ${e.message}`)), [projetId]);
  useEffect(() => { lire(); }, [lire]);
  const faire = async (url, opts) => { try { const r = await appel(url, opts); setEtat(r); return r; } catch (e) { informer(`❌ ${e.message}`); return null; } };
  return { etat, faire, lire };
}

function Bloc({ titre, sous, actions, children }) {
  return <div className="f-bloc"><div className="f-tete"><div className="flex-1"><div className="tt">{titre}</div>{sous && <div className="ss">{sous}</div>}</div>{actions}</div>
    <div className="f-corps">{children}</div></div>;
}

/* ── ÉTAPE 7 : LES APPRENANTS ─────────────────────────────────────────── */
export function Apprenants({ projet, lecture }) {
  const { etat, faire } = useDelivrance(projet.id);
  const [q, setQ] = useState('');
  const [trouves, setTrouves] = useState([]);
  const [neuf, setNeuf] = useState({ nom: '', prenom: '', sexe: '', naissance: '', lieu_naissance: '', pays_naissance: '', email: '' });
  useEffect(() => {
    if (q.trim().length < 2) { setTrouves([]); return undefined; }
    const t = setTimeout(() => appel(`/api/etudiants?q=${encodeURIComponent(q.trim())}&limit=12`).then(r => setTrouves((Array.isArray(r) ? r : r.etudiants || r.lignes || []).slice(0, 12))).catch(() => setTrouves([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  if (!etat) return <p className="text-sm text-slate-400">Chargement…</p>;
  const base = `/api/dossiers-fwb/projets/${projet.id}/apprenants`;
  const ajouterLucie = id => faire(base, { method: 'POST', body: JSON.stringify({ etudiants: [id] }) });
  const ajouter = async () => { if (await faire(base, { method: 'POST', body: JSON.stringify(neuf) })) setNeuf({ nom: '', prenom: '', sexe: '', naissance: '', lieu_naissance: '', pays_naissance: '', email: '' }); };
  const basculer = (a, t) => faire(`/api/dossiers-fwb/apprenants/${a.id}`, { method: 'PUT', body: JSON.stringify({ transversales: a.transversales.includes(t) ? a.transversales.filter(x => x !== t) : [...a.transversales, t] }) });
  const essais = () => faire(`${base}/essai`, { method: 'POST' });
  const retirerEssais = async () => { if (await demander('Retirer les apprenants d’essai, leurs évaluations et leurs attestations d’essai ?')) faire(`${base}/essai`, { method: 'DELETE' }); };
  const retirer = async a => { if (await demander(`Retirer ${nomDe(a)} de la microcertification ?`)) faire(`/api/dossiers-fwb/apprenants/${a.id}`, { method: 'DELETE' }); };
  const champ = (k, lib, type = 'text') => <label className="f-champ"><span>{lib}</span><input type={type} value={neuf[k]} disabled={lecture} data-reponses="non" onChange={e => setNeuf(n => ({ ...n, [k]: e.target.value }))} /></label>;

  return <div className="space-y-4">
    {!lecture && <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
      {!estAccesCode() && <Bloc titre="Un étudiant de Lucie" sous="Son identité est reprise de sa fiche">
        <label className="f-champ"><span><IconSearch size={13} className="inline" /> Nom, prénom ou matricule</span><input value={q} onChange={e => setQ(e.target.value)} data-reponses="non" placeholder="au moins deux lettres" /></label>
        <div className="mt-2">{trouves.map(e => <div key={e.id} className="flex items-center gap-2 py-1.5 border-b border-slate-100 text-sm">
          <span className="flex-1">{String(e.nom || '').toUpperCase()} {e.prenom}</span>
          <button className="f-btn" style={{ padding: '4px 10px' }} onClick={() => ajouterLucie(e.id)}><IconPlus size={14} /> Ajouter</button></div>)}</div>
      </Bloc>}
      <Bloc titre="Une personne du partenaire" sous="Seulement ce que l’attestation imprime : nom, naissance, adresse pour l’envoi"
        actions={<button className="f-btn fort" disabled={!neuf.nom.trim()} onClick={ajouter}><IconPlus size={15} /> Ajouter</button>}>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
          {champ('nom', 'Nom')}{champ('prenom', 'Prénom')}
          <label className="f-champ"><span>Sexe</span><select value={neuf.sexe} onChange={e => setNeuf(n => ({ ...n, sexe: e.target.value }))}><option value="">—</option><option>F</option><option>M</option><option>X</option></select></label>
          {champ('naissance', 'Né·e le', 'date')}{champ('lieu_naissance', 'À')}{champ('pays_naissance', 'Pays')}
          <div className="col-span-2 lg:col-span-3">{champ('email', 'Adresse électronique (pour l’envoi)', 'email')}</div>
        </div>
      </Bloc>
    </div>}
    <Bloc titre={`Les apprenants (${etat.apprenants.length})`} sous="Les compétences transversales sont facultatives : elles s’ajoutent au Supplément Europass"
      actions={!lecture && <div className="flex gap-2">
        <button className="f-btn" title="Cinq personnes fictives, marquées ESSAI, à votre adresse : pour essayer l’évaluation, la délivrance et l’envoi. Leurs attestations sont des spécimens." onClick={essais}>Ajouter des apprenants d’essai</button>
        {etat.apprenants.some(a => a.essai) && <button className="f-btn" onClick={retirerEssais}>Retirer les essais</button>}</div>}>
      {!etat.apprenants.length ? <p className="text-sm text-slate-500">Aucun apprenant encore.</p> :
        <table className="f-table"><thead><tr><th>Apprenant</th><th>Né·e le</th><th>Adresse</th><th>Compétences transversales et rôles</th><th /></tr></thead>
          <tbody>{etat.apprenants.map(a => <tr key={a.id}>
            <td className="whitespace-nowrap"><b>{nomDe(a)}</b>{a.essai ? <span className="f-pastille o ml-2">essai</span> : null}{a.etudiant_id && <div className="text-xs text-slate-500">étudiant de Lucie</div>}</td>
            <td className="whitespace-nowrap">{fr(a.naissance)}{a.lieu_naissance ? ` · ${a.lieu_naissance}` : ''}</td>
            <td className="text-xs">{a.email || <span style={{ color: 'var(--f-ocre)' }}>pas d’adresse</span>}</td>
            <td><div className="flex flex-wrap gap-1">{etat.transversales.map(t => {
              const on = a.transversales.includes(t);
              return <button key={t} type="button" disabled={lecture} onClick={() => basculer(a, t)} className="text-xs px-2 py-0.5"
                style={on ? { background: 'var(--f-bleu)', color: '#fff', border: '1px solid var(--f-bleu)' } : { border: '1px solid #C9D6E3', color: '#5E6B7A', background: '#fff' }}>{t}</button>;
            })}</div></td>
            <td>{!lecture && (!a.attestation || a.essai) && <button className="text-slate-400 hover:text-[var(--c-refuse)]" aria-label="Retirer" onClick={() => retirer(a)}><IconTrash size={15} /></button>}</td>
          </tr>)}</tbody></table>}
    </Bloc>
  </div>;
}

/* ── ÉTAPE 8 : LE JURY ET LA DÉLIVRANCE ───────────────────────────────── */
export function Delivrance({ projet, acquis, lecture, modele = false }) {
  const { etat, faire } = useDelivrance(projet.id);
  const [apercu, setApercu] = useState(null);
  const [compose, setCompose] = useState(false);
  const [nuage, setNuage] = useState(null);
  if (!etat) return <p className="text-sm text-slate-400">Chargement…</p>;
  const noter = (a, i) => {
    const v = a.evaluation[i];
    const suivant = v === null ? true : v === true ? false : null;
    return faire(`/api/dossiers-fwb/apprenants/${a.id}/eval/${i}`, { method: 'PUT', body: JSON.stringify({ atteint: suivant }) });
  };
  const tousAtteints = async a => { for (let i = 0; i < acquis.length; i++) if (a.evaluation[i] !== true) await appel(`/api/dossiers-fwb/apprenants/${a.id}/eval/${i}`, { method: 'PUT', body: JSON.stringify({ atteint: true }) }).catch(() => {}); faire(`/api/dossiers-fwb/projets/${projet.id}/apprenants`); };
  const prets = etat.apprenants.filter(a => a.decision === 'reussi' && !a.attestation);
  const delivres = etat.apprenants.filter(a => a.attestation);
  const delivrer = async () => {
    if (!(await demander(`Délivrer ${prets.length} attestation${prets.length > 1 ? 's' : ''} ? Chacune reçoit son numéro et son QR ; la grille de ces apprenants se ferme.`))) return;
    const r = await faire(`/api/dossiers-fwb/projets/${projet.id}/delivrer`, { method: 'POST' });
    if (r) informer(`✓ ${r.delivrees} attestation${r.delivrees > 1 ? 's' : ''} délivrée${r.delivrees > 1 ? 's' : ''}.`);
  };
  const imprimer = async (qs = '') => {
    if (compose) return;
    setCompose(true);
    try { setApercu(await pdfMicro(`/api/dossiers-fwb/projets/${projet.id}/attestations${qs}`)); } catch (e) { informer(`❌ ${e.message}`); } finally { setCompose(false); }
  };
  const edc = async a => {
    try {
      const j = await appel(`/api/dossiers-fwb/projets/${projet.id}/edc/${a.id}`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type: 'application/ld+json' }));
      const l = document.createElement('a'); l.href = url; l.download = `EDC_${String(a.nom || '').toUpperCase()}_${a.prenom || ''}.jsonld`.replace(/\s+/g, '_'); document.body.appendChild(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) { informer(`❌ ${e.message}`); }
  };
  const envoyer = async () => {
    const n = delivres.filter(a => !a.attestation.envoyee_le && a.email).length;
    if (!n) return informer('Rien à envoyer : chaque attestation délivrée est déjà partie, ou l’apprenant n’a pas d’adresse.');
    if (!(await demander(`Envoyer ${n} attestation${n > 1 ? 's' : ''} par courriel, avec le Supplément Europass en PDF ?`))) return;
    const r = await faire(`/api/dossiers-fwb/projets/${projet.id}/envoyer`, { method: 'POST' });
    if (r) informer(`✓ ${r.envoyes} envoyée${r.envoyes > 1 ? 's' : ''}.${r.echecs.length ? ` Échecs : ${r.echecs.join(' ; ')}` : ''}${r.sans_adresse ? ` ${r.sans_adresse} sans adresse.` : ''}`);
  };
  const Case = ({ v, onClick }) => <button type="button" disabled={lecture || !onClick} onClick={onClick} className="w-8 h-7 text-sm font-bold"
    style={v === true ? { background: 'var(--f-vert)', color: '#fff' } : v === false ? { background: '#9D4A38', color: '#fff' } : { border: '1px solid #C9D6E3', color: '#C9D6E3', background: '#fff' }}>
    {v === true ? '✓' : v === false ? '✗' : '·'}</button>;

  return <div className="space-y-4">
    <Bloc titre="La grille du jury" sous="Un clic : atteint (✓), un autre : non atteint (✗), un troisième : effacer. La réussite exige que chaque acquis soit atteint.">
      {!acquis.length ? <p className="text-sm text-slate-500">Les acquis s’écrivent à l’étape 3 (volet C).</p>
        : !etat.apprenants.length ? <p className="text-sm text-slate-500">Les apprenants s’ajoutent à l’étape 7.</p>
        : <div className="overflow-x-auto"><table className="f-table">
          <thead><tr><th>Apprenant</th>{acquis.map((x, i) => <th key={i} title={x} style={{ textAlign: 'center' }}>A{i + 1}</th>)}<th>Décision</th><th /></tr></thead>
          <tbody>{etat.apprenants.map(a => <tr key={a.id}>
            <td className="whitespace-nowrap"><b>{nomDe(a)}</b>{a.essai ? <span className="f-pastille o ml-2">essai</span> : null}</td>
            {acquis.map((_, i) => <td key={i} style={{ textAlign: 'center' }}><Case v={a.evaluation[i]} onClick={a.attestation ? null : () => noter(a, i)} /></td>)}
            <td>{a.attestation ? <span className="f-pastille v">délivrée</span> : a.decision === 'reussi' ? <span className="f-pastille v">réussite</span>
              : a.decision === 'echec' ? <span className="f-pastille o">échec</span> : <span className="f-pastille g">à évaluer</span>}</td>
            <td>{!lecture && !a.attestation && <button className="f-btn" style={{ padding: '3px 9px' }} onClick={() => tousAtteints(a)}>Tous atteints</button>}</td>
          </tr>)}</tbody></table>
          <div className="text-xs text-slate-500 mt-2">{acquis.map((x, i) => <div key={i}><b>A{i + 1}</b> — {x}</div>)}</div></div>}
    </Bloc>

    <Bloc titre="Délivrer" sous="Chaque attestation reçoit un numéro et un QR : la vérification dit « authentique » sans montrer aucun nom"
      actions={!lecture && !modele && <button className="f-btn fort" disabled={!prets.length || etat.manques.length > 0} onClick={delivrer}><IconCertificate size={15} /> Délivrer ({prets.length})</button>}>
      {etat.manques.length > 0 && <div className="f-condition mb-3"><span><b>Avant de délivrer, il manque :</b> {etat.manques.join(' ; ')}.</span></div>}
      <div className="flex flex-wrap gap-2 mb-3">
        {!lecture && <button className="f-btn" onClick={() => imprimer('?specimen=1')}><IconPrinter size={15} /> Spécimen (sans valeur)</button>}
        <button className="f-btn" disabled={!delivres.length} onClick={() => imprimer()}><IconPrinter size={15} /> Imprimer les attestations ({delivres.length})</button>
        {!lecture && !modele && !estAccesCode() && <button className="f-btn" disabled={!delivres.length} onClick={envoyer}><IconSend size={15} /> Envoyer par courriel</button>}
      </div>
      {delivres.length > 0 && <table className="f-table"><thead><tr><th>Apprenant</th><th>Numéro</th><th>Référence (QR)</th><th>Délivrée le</th><th>Envoyée</th><th /></tr></thead>
        <tbody>{delivres.map(a => <tr key={a.id}><td><b>{nomDe(a)}</b>{a.essai ? <span className="f-pastille o ml-2">essai</span> : null}</td><td className="whitespace-nowrap">{a.attestation.numero}</td><td className="whitespace-nowrap text-xs">{a.attestation.reference}</td>
          <td>{fr(a.attestation.delivree_le)}</td><td className="text-xs">{a.attestation.envoyee_le ? `le ${fr(a.attestation.envoyee_le)} à ${a.attestation.envoyee_a}` : a.email ? 'pas encore' : 'pas d’adresse'}</td>
          <td><div className="flex items-center gap-3">
            <button type="button" className="inline-flex items-center justify-center w-6 h-6 text-[var(--f-nuit)] hover:opacity-70" title="Imprimer son attestation" aria-label="Imprimer son attestation" onClick={() => imprimer(`?apprenants=${a.id}`)}><IconPrinter size={22} stroke={1.6} /></button>
            <button type="button" className="inline-flex items-center justify-center w-6 h-6 hover:opacity-70" title="Son diplôme numérique européen (Europass)" aria-label="Diplôme numérique européen" onClick={() => setNuage(a)}><NuageEurope taille={25} /></button>
          </div></td></tr>)}</tbody></table>}
      {delivres.length > 0 && <p className="text-xs text-slate-500 mt-2"><span className="inline-flex align-middle mr-1"><NuageEurope /></span><b>Le diplôme numérique européen</b> : en plus du PDF, chaque apprenant peut recevoir son attestation en version numérique, dans son espace Europass (le « portefeuille » européen gratuit), d’où il la montre à un employeur ou sur LinkedIn ; n’importe qui peut en vérifier l’authenticité. Le nuage explique la démarche et prépare le fichier de l’apprenant pour l’outil de la Commission européenne — pas encore en service.</p>}
    </Bloc>
    <AttenteDocuments actif={compose} titre="Composition des attestations et des Suppléments Europass" />
    {nuage && <Fenetre titre={`Le diplôme numérique européen — ${nomDe(nuage)}`} large="moyenne" onFermer={() => setNuage(null)}
      pied={<><button className="bouton" onClick={() => setNuage(null)}>Fermer</button>
        <button className="bouton bouton-fort" onClick={() => edc(nuage)}>Télécharger le fichier pour l’outil européen</button></>}>
      <div className="space-y-3 text-sm leading-relaxed">
        <p><b>Ce que c’est.</b> En plus du PDF, l’apprenant peut recevoir son attestation en version numérique, dans son espace Europass gratuit (le « portefeuille » européen). Il la montre ensuite à un employeur ou sur LinkedIn, et n’importe qui en vérifie l’authenticité en un clic.</p>
        <p><b>Comment ça marche, en trois temps.</b></p>
        <ol className="list-decimal pl-5 space-y-1">
          <li>Lucie prépare le <b>fichier de l’apprenant</b> (le bouton ci-dessous). <b>Ce fichier ne s’ouvre pas</b> sur l’ordinateur : il n’est pas fait pour être lu par une personne, mais par l’outil européen.</li>
          <li>L’école le dépose dans l’outil gratuit de la Commission européenne, <i>European Digital Credentials Issuer</i>, avec son compte et son <b>sceau électronique</b>.</li>
          <li>L’outil y appose le sceau de l’Institut et l’envoie dans l’espace Europass de l’apprenant, qui reçoit un courriel.</li>
        </ol>
        <Encadre etat="surveiller"><b>Pas encore en service.</b> L’Institut n’a pas encore de compte dans l’outil européen ni de sceau électronique ; tant qu’ils n’existent pas, le fichier ne sert à rien. Le PDF et le QR, eux, fonctionnent dès aujourd’hui.</Encadre>
      </div>
    </Fenetre>}
    {apercu && <Fenetre titre={`Attestations et Suppléments Europass — ${projet.nom}`} large="grande" hauteurFixe onFermer={() => { URL.revokeObjectURL(apercu); setApercu(null); }}
      outils={<OutilFenetre Icone={IconPrinter} titre="Télécharger le PDF" href={apercu} download={`Microcertification — ${projet.nom}.pdf`} />}>
      <PagesPdf url={apercu} titre="Attestations et Suppléments Europass" /></Fenetre>}
  </div>;
}

/* ── ESCO : les compétences et les métiers de la classification européenne, cochés à la main ─────────────────── */
export function Esco({ projet, m, lecture, onM }) {
  const choisis = m.donnees?.esco || { competences: [], metiers: [] };
  const C = m.donnees?.volet_c || {};
  const [type, setType] = useState('skill');
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [cherche, setCherche] = useState(false);
  const cleListe = type === 'skill' ? 'competences' : 'metiers';
  const chercher = async (texte = q) => {
    if (texte.trim().length < 3) return;
    setCherche(true);
    try { setRes(await appel(`/api/dossiers-fwb/projets/${projet.id}/micro/esco?type=${type}&q=${encodeURIComponent(texte.trim())}`)); }
    catch (e) { informer(`❌ ${e.message}`); } finally { setCherche(false); }
  };
  const enregistrer = async (liste, cle) => { try { onM(await appel(`/api/dossiers-fwb/projets/${projet.id}/micro/esco`, { method: 'PUT', body: JSON.stringify({ [cle]: liste }) })); } catch (e) { informer(`❌ ${e.message}`); } };
  const ajouter = x => { const l = choisis[cleListe] || []; if (!l.some(y => y.uri === x.uri)) enregistrer([...l, x], cleListe); };
  const retirer = (x, cle) => enregistrer((choisis[cle] || []).filter(y => y.uri !== x.uri), cle);
  const Liste = ({ cle, titre }) => <div><div className="f-h">{titre}</div>
    {!(choisis[cle] || []).length ? <p className="text-sm text-slate-500">Aucune encore.</p>
      : <div className="flex flex-wrap gap-1.5">{choisis[cle].map(x => <span key={x.uri} className="inline-flex items-center gap-1 text-sm px-2 py-0.5" style={{ background: 'var(--f-pale)', border: '1px solid #C9D6E3' }}>
        <a href={x.uri} target="_blank" rel="noreferrer" style={{ color: 'var(--f-nuit)' }}>{x.titre}</a>
        {!lecture && <button type="button" aria-label="Retirer" className="text-slate-400 hover:text-[#9D4A38]" onClick={() => retirer(x, cle)}>×</button>}</span>)}</div>}</div>;
  return <Bloc titre="Compétences et métiers ESCO" sous="La classification européenne des aptitudes, compétences et professions : elle rend la microcertification lisible partout en Europe. Lucie cherche, vous cochez à la main.">
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-3"><Liste cle="competences" titre="Compétences ESCO" /><Liste cle="metiers" titre="Métiers ESCO" /></div>
    {!lecture && <div className="border-t pt-3" style={{ borderColor: '#E4EEF7' }}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="f-seg">{[['skill', 'Compétences'], ['occupation', 'Métiers']].map(([k, l]) => <button key={k} type="button" className={type === k ? 'on' : ''} onClick={() => { setType(k); setRes(null); }}>{l}</button>)}</div>
        <label className="f-champ flex-1 min-w-[16rem]"><span>Chercher dans ESCO</span>
          <input value={q} data-reponses="non" placeholder={type === 'skill' ? 'ex. soigner une plaie' : 'ex. infirmier'} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') chercher(); }} /></label>
        <button className="f-btn fort" disabled={cherche || q.trim().length < 3} onClick={() => chercher()}><IconSearch size={15} /> {cherche ? 'Recherche…' : 'Chercher'}</button>
      </div>
      {type === 'skill' && (C.acquis || []).filter(Boolean).length > 0 && <div className="text-xs text-slate-500 mt-2">Partir d’un acquis : {(C.acquis || []).filter(x => String(x).trim()).map((x, i) =>
        <button key={i} type="button" className="underline mr-2" title={x} onClick={() => { const t = String(x).split(/\s+/).slice(0, 8).join(' '); setQ(t); chercher(t); }}>A{i + 1}</button>)}</div>}
      {res && <div className="mt-3">{!res.length ? <p className="text-sm text-slate-500">ESCO ne propose rien pour cette recherche.</p>
        : res.map(x => { const deja = (choisis[cleListe] || []).some(y => y.uri === x.uri);
          return <div key={x.uri} className="flex items-start gap-2 py-1.5 border-b border-slate-100 text-sm">
            <div className="flex-1"><b>{x.titre}</b>{x.note && x.note !== x.titre && <div className="text-xs text-slate-500">{x.note}</div>}</div>
            <button className="f-btn" style={{ padding: '3px 10px' }} disabled={deja} onClick={() => ajouter(x)}>{deja ? 'retenue' : <><IconPlus size={14} /> Retenir</>}</button></div>; })}</div>}
    </div>}
  </Bloc>;
}
