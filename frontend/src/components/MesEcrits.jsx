// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) MES ÉCRITS — Documentation → Mes écrits : le personnel administratif rédige ses courriers, notes et circulaires
   dans Lucie. La liste de mes écrits, « Nouvel écrit » (Courrier · Note · Circulaire ·
   Procédure), puis une fenêtre : les champs à gauche, le texte au centre, la feuille telle qu'elle sortira à droite (composée
   par le serveur, au modèle Campus). Les sorties sont au bandeau : aperçu, PDF, Word, envoyer, publier. Le correcteur est celui
   du navigateur, en français (main.jsx) ; la grammaire viendra de LanguageTool installé sur le serveur. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { IconDatabase, IconLayoutGrid, IconChevronDown, IconX, IconAdjustmentsHorizontal, IconPencil, IconSignature, IconEye, IconFileTypePdf, IconFileTypeDocx, IconSend, IconBooks, IconTrash, IconCopy, IconPlus,
  IconMail, IconNote, IconSpeakerphone, IconListNumbers } from '@tabler/icons-react';
import { authHeaders, getUser, getAnnee } from '../lib/api.js';
import { Fenetre, OutilFenetre, Tableau, Th, Td, Tr, PastilleEtat, PageHeader } from './ui.jsx';
import EditeurTexte from './EditeurTexte.jsx';
import { Toolbar } from '../pages/Editeur.jsx';
import EnvoiMailModal from './EnvoiMailModal.jsx';
import { ouvrirApercu } from '../lib/apercu.js';
import { useEnregistrementAuto, heureCourte } from '../lib/enregistrementAuto.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { nomDuCompte } from '../lib/nom.js';
import { useIdentite } from '../lib/identite.js';
import { PaginationEcrit, paginer } from '../lib/paginationEcrit.js';

// Le personnel administratif seulement, pour l'instant : pas les coordinations.
export const ROLES_ECRITS = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur', 'conseiller_qualite'];
const PEUT_PUBLIER = ['admin', 'directeur', 'directeur_adjoint'];

const MODELES = [
  { cle: 'courrier', libelle: 'Courrier', icone: IconMail, quoi: 'Destinataire et adresse, lieu et date, objet, formule d’appel, texte, salutation, signature et cachet.' },
  { cle: 'note', libelle: 'Note', icone: IconNote, quoi: 'Destinataire · de · date · référence · objet en tête, puis le texte.' },
  { cle: 'circulaire', libelle: 'Circulaire', icone: IconSpeakerphone, quoi: 'Numéro, public visé, date ; le texte en sections. Peut se publier dans la Documentation.' },
  { cle: 'procedure', libelle: 'Procédure', icone: IconListNumbers, quoi: 'Objet, qui fait quoi, étapes, délais. Peut se publier dans la Documentation.' },
];
/* LES ÉLÉMENTS CAMPUS : on les glisse dans le texte, ou un clic les pose au curseur. Le HTML est celui que l'éditeur et le
   serveur connaissent (encadré = citation, classes de la liste fermée pour les chiffres et les étapes). */
const ELEMENTS = [
  { cle: 'encadre', libelle: 'Encadré', quoi: 'À retenir, attention',
    html: '<blockquote><p><strong>À retenir</strong></p><p>Le texte de l’encadré.</p></blockquote><p></p>' },
  { cle: 'chiffres', libelle: 'Chiffres clés', quoi: '2 à 4 chiffres en grand',
    html: '<table class="ec-chiffres"><tbody><tr><td><p>1 404 h</p><p>heures dues</p></td><td><p>39</p><p>semaines de travail</p></td><td><p>13</p><p>semaines de congé</p></td></tr></tbody></table><p></p>' },
  { cle: 'tableau', libelle: 'Tableau à bande', quoi: 'En-tête pâle, filet marine',
    html: '<table><tbody><tr><th><p>Colonne 1</p></th><th><p>Colonne 2</p></th><th><p>Colonne 3</p></th></tr><tr><td><p></p></td><td><p></p></td><td><p></p></td></tr><tr><td><p></p></td><td><p></p></td><td><p></p></td></tr></tbody></table><p></p>' },
  { cle: 'etapes', libelle: 'Étapes numérotées', quoi: 'Une procédure, qui fait quoi',
    html: '<ol class="ec-etapes"><li><p><strong>Première étape</strong> — ce qu’on fait, qui le fait.</p></li><li><p><strong>Deuxième étape</strong> — …</p></li><li><p><strong>Troisième étape</strong> — …</p></li></ol><p></p>' },
  { cle: 'saut', libelle: 'Saut de page', quoi: 'La suite commence sur une nouvelle page', html: '<hr class="ec-saut"><p></p>' },
];

const EXTENSIONS_FEUILLE = [PaginationEcrit];
const NATURE_DOC = { note: 'note', circulaire: 'circulaire', procedure: 'procedure' };
const LIB = Object.fromEntries(MODELES.map(m => [m.cle, m.libelle]));
const date = s => (s ? new Date(String(s).replace(' ', 'T') + 'Z').toLocaleDateString('fr-BE') : '');

async function json(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}

export default function MesEcrits({ nouveau = 0 }) {
  const [liste, setListe] = useState(null);
  const [filtre, setFiltre] = useState(() => (new URLSearchParams(window.location.search).get('filtre') === 'a_valider' ? 'a_valider' : 'tous'));
  const [q, setQ] = useState('');
  const [modeleVu, setModeleVu] = useState('');
  const [choix, setChoix] = useState(false);
  const [ouvert, setOuvert] = useState(null);
  const [erreur, setErreur] = useState(null);
  /* La recherche passe par le serveur : elle lit aussi le texte de chaque écrit. */
  const charger = useCallback(() => json(`/api/ecrits${q.trim().length >= 2 ? `?q=${encodeURIComponent(q.trim())}` : ''}`).then(setListe).catch(e => setErreur(e.message)), [q]);
  useEffect(() => { const t = setTimeout(charger, 250); return () => clearTimeout(t); }, [charger]);
  useEffect(() => { if (nouveau) setChoix(true); }, [nouveau]);

  const nbAValider = (liste || []).filter(e => e.a_valider).length;
  const vus = useMemo(() => (liste || []).filter(e => (filtre === 'tous' || (filtre === 'a_valider' ? e.a_valider : filtre === 'brouillons' ? e.statut === 'brouillon' : e.statut !== 'brouillon'))
    && (!modeleVu || e.modele === modeleVu)), [liste, filtre, modeleVu]);

  async function creer(modele, depuis = null) {
    try { const j = await json('/api/ecrits', { method: 'POST', body: JSON.stringify({ modele, depuis }) }); setChoix(false); await charger(); setOuvert({ id: j.id, regler: true }); }
    catch (e) { informer(`⚠ ${e.message}`); }
  }

  return (
    <div className="space-y-3">
      <PageHeader titre="Mes écrits" sous="Courriers, notes, circulaires et procédures, rédigés dans Lucie au modèle de l’Institut" />
      <div className="flex flex-nowrap items-center gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Référence, objet, destinataire, un mot du texte…" className="controle w-80" data-reponses="non" />
        <select className="controle" value={modeleVu} onChange={e => setModeleVu(e.target.value)}>
          <option value="">Tous les modèles</option>{MODELES.map(m => <option key={m.cle} value={m.cle}>{m.libelle}</option>)}
        </select>
        <div className="segments">
          {[['tous', 'Tous'], ['brouillons', 'Brouillons'], ['sortis', 'Sortis'], ['a_valider', `À valider par la direction${nbAValider ? ` (${nbAValider})` : ''}`]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFiltre(k)}
              className={`px-3 py-1.5 text-sm ${filtre === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>))}
        </div>
        <span className="flex-1" />
        <button type="button" className="bouton bouton-fort controle" onClick={() => setChoix(true)}><IconPlus size={15} /> Nouvel écrit</button>
      </div>
      {erreur && <div className="text-second" style={{ color: 'var(--c-refuse)' }}>{erreur}</div>}
      <div className="carte overflow-hidden">
        <Tableau className="!border-0 !rounded-none">
          <thead><tr className="tab-entete"><Th>Écrit</Th><Th>Modèle</Th><Th>Destinataire</Th><Th>Modifié</Th><Th>État</Th><Th className="w-10" aria-label="Retirer" /></tr></thead>
          <tbody>
            {liste === null && <tr><Td colSpan={6} ton="secondaire">Chargement…</Td></tr>}
            {liste && !vus.length && <tr><Td colSpan={6} ton="secondaire">{liste.length ? 'Aucun écrit ne correspond.' : 'Aucun écrit pour l’instant : « Nouvel écrit » pour commencer.'}</Td></tr>}
            {vus.map(e => (
              <Tr key={e.id} className="cursor-pointer" onClick={() => setOuvert({ id: e.id })}>
                <Td><b className="text-iip-blue">{e.titre || <span className="text-slate-400">(sans objet)</span>}</b>
                  <div className="text-second text-slate-500">{e.reference}{!e.mien && e.auteur_nom ? ` · ${nomDuCompte(e.auteur_nom, '')}` : ''}</div></Td>
                <Td>{LIB[e.modele] || e.modele}{e.type_courrier && <div className="text-second" style={{ color: e.emetteur === 'direction' ? '#16406A' : undefined }}>{e.type_courrier}{e.emetteur === 'direction' ? ' · direction' : ''}</div>}</Td>
                <Td className="max-w-[20rem] truncate">{String(e.destinataire || '').split('\n')[0]}</Td>
                <Td>{date(e.modifie_le)}</Td>
                <Td>{e.a_valider ? <PastilleEtat etat="surveiller">À valider par la direction</PastilleEtat>
                  : e.statut === 'publie' ? <PastilleEtat etat="disponible">Publié dans la Documentation</PastilleEtat>
                  : e.statut === 'produit' ? <PastilleEtat etat="reussi">Sorti · {date(e.derniere_sortie)}</PastilleEtat>
                  : <PastilleEtat etat="indisponible">Brouillon</PastilleEtat>}</Td>
                <Td align="droite"><button type="button" title="Retirer cet écrit de la liste" aria-label={`Retirer « ${e.titre || 'cet écrit'} »`}
                  className="inline-grid place-items-center w-8 h-8 text-slate-400 hover:text-[color:var(--c-refuse)]"
                  onClick={async ev => { ev.stopPropagation();
                    if (!(await demander({ titre: 'Retirer cet écrit', message: `« ${e.titre || 'cet écrit'} » quitte la liste. Ce qui en est déjà sorti (PDF, envoi, publication) reste gardé.`, confirmer: 'Retirer' }))) return;
                    try { await json(`/api/ecrits/${e.id}`, { method: 'DELETE' }); charger(); } catch (err) { setErreur(err.message); } }}><IconTrash size={16} /></button></Td>
              </Tr>))}
          </tbody>
        </Tableau>
      </div>
      <p className="text-second text-slate-500">Chacun voit ses écrits ; la direction voit tous ceux de l’école. Ce qui sort (PDF, Word, envoi, publication) se garde tel qu’il est parti.</p>

      {choix && (
        <Fenetre titre="Nouvel écrit" sous="Choisissez le modèle" large="grande" onFermer={() => setChoix(false)}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {MODELES.map(m => (
              <button key={m.cle} type="button" onClick={() => creer(m.cle)}
                className="bloc-etat text-left p-3 hover:shadow-pose transition-shadow" data-etat="disponible">
                <div className="flex items-center gap-2 font-semibold text-iip-blue"><m.icone size={18} className="text-slate-500" />{m.libelle}</div>
                <div className="text-second text-slate-600 mt-1">{m.quoi}</div>
              </button>))}
          </div>
          {(liste || []).length > 0 && (
            <p className="text-second text-slate-500 mt-3">Pour repartir d’un écrit existant : ouvrez-le, puis « Dupliquer » (icône du bandeau).</p>)}
        </Fenetre>
      )}
      {ouvert && <EditeurEcrit key={ouvert.id} id={ouvert.id} regler={ouvert.regler} onFermer={() => { setOuvert(null); charger(); }} onDupliquer={(m, id) => { setOuvert(null); creer(m, id); }} />}
    </div>
  );
}

const CHAMPS = {
  courrier: [['objet', 'Objet'], ['lieu', 'Lieu'], ['date', 'Date', 'date'], ['reference', 'Référence', 'lecture'],
    ['appel', 'Formule d’appel'], ['salutation', 'Formule de salutation', 3]],
  note: [['objet', 'Objet'], ['de', 'De'], ['date', 'Date', 'date'], ['reference', 'Référence', 'lecture']],
  circulaire: [['objet', 'Titre'], ['numero', 'Numéro', 'lecture'], ['date', 'Date', 'date'], ['reference', 'Référence', 'lecture']],
  procedure: [['objet', 'Titre'], ['date', 'Date', 'date'], ['reference', 'Référence', 'lecture']],
};
/* Le champ « pour qui » de chaque modèle : un destinataire (courrier, note), un public (circulaire, procédure). */
const POUR_QUI = { courrier: ['destinataire', 'Destinataire et adresse'], note: ['destinataire', 'Destinataire'], circulaire: ['public', 'Public visé'], procedure: ['public', 'Pour qui'] };
const dateLongue = iso => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) ? new Date(`${iso}T12:00:00`).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' }) : String(iso || ''));

/* LA FORMULE D'APPEL ET LA SALUTATION suivent la personne choisie : « Chère Madame Dupont, » et « … agréer, Madame, … ».
   Sans civilité connue, on revient à « Madame, Monsieur, ». La salutation garde le texte de l'auteur : seule l'adresse change. */
const ADRESSES = /(Madame, Monsieur|Monsieur, Madame|Madame|Monsieur|Mesdames, Messieurs)(?=,)/;
function formules(champs, civilite, nomFamille) {
  const qui = civilite || 'Madame, Monsieur';
  const appel = civilite ? `${civilite === 'Madame' ? 'Chère' : 'Cher'} ${civilite}${nomFamille ? ` ${nomFamille}` : ''},` : 'Madame, Monsieur,';
  const sal = champs.salutation || '';
  return { appel, civilite: civilite || '', dest_nom: nomFamille || '',
    salutation: ADRESSES.test(sal) ? sal.replace(ADRESSES, qui) : `Je vous prie d’agréer, ${qui}, l’expression de mes salutations distinguées.` };
}

/* ── POUR QUI : chercher dans Lucie, dans son carnet, ou choisir un public ─────────────────────────────────────── */
export function ChoixDestinataire({ modele = 'courrier', valeur = '', onChoisir = () => {}, gestion = false }) {
  const [onglet, setOnglet] = useState(gestion ? 'carnet' : POUR_QUI[modele][0] === 'public' ? 'publics' : 'chercher');
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  const [publics, setPublics] = useState([]);
  const [carnet, setCarnet] = useState([]);
  const [nouveau, setNouveau] = useState(null);
  const [imp, setImp] = useState(null);
  const lireCarnet = () => json('/api/ecrits/carnet').then(setCarnet).catch(() => {});
  useEffect(() => { json('/api/ecrits/publics').then(setPublics).catch(() => {}); lireCarnet(); }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return undefined; }
    const t = setTimeout(() => json(`/api/ecrits/destinataires?q=${encodeURIComponent(q.trim())}`).then(setRes).catch(() => setRes([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  const poser = d => { if (!gestion) onChoisir([d.nom, d.adresse].filter(Boolean).join('\n'), d); };
  async function importer(f) {
    if (!f) return;
    const csv = await f.text();
    try { const j = await json('/api/ecrits/carnet/outlook', { method: 'POST', body: JSON.stringify({ csv }) }); setImp({ ...j, csv }); }
    catch (e) { informer(`⚠ ${e.message}`); }
  }
  async function confirmerImport() {
    try { const j = await json('/api/ecrits/carnet/outlook', { method: 'POST', body: JSON.stringify({ csv: imp.csv, ecrire: true }) }); setImp(null); lireCarnet(); informer(`✓ ${j.nouveaux} contact(s) ajouté(s) au carnet commun.`); }
    catch (e) { informer(`⚠ ${e.message}`); }
  }
  /* UN CONTACT COMPLET OU RIEN : prénom, nom, institution et adresse électronique. Le carnet est commun à toute l'équipe. */
  const complet = n => n && n.prenom?.trim() && n.nom_famille?.trim() && n.organisation?.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(n.email?.trim() || '');
  async function ajouter() {
    try {
      await json(nouveau.id ? `/api/ecrits/carnet/${nouveau.id}` : '/api/ecrits/carnet', { method: nouveau.id ? 'PUT' : 'POST', body: JSON.stringify(nouveau) });
      const nom = `${nouveau.prenom.trim()} ${nouveau.nom_famille.trim()}`;
      if (!nouveau.id) poser({ nom: [nouveau.civilite ? `${nouveau.civilite} ${nom}` : nom, nouveau.organisation].filter(Boolean).join('\n'), adresse: nouveau.adresse, email: nouveau.email.trim(), civilite: nouveau.civilite, nom_famille: nouveau.nom_famille.trim() });
      setNouveau(null); lireCarnet();
    } catch (e) { informer(`⚠ ${e.message}`); }
  }
  const ligne = (d, droite = null, k = undefined) => (
    <div key={k} className="flex items-start gap-2 px-2 py-1.5 border-b border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => poser(d)}>
      <div className="min-w-0 flex-1"><div className="text-sm text-iip-blue font-medium whitespace-pre-line">{d.nom}</div>
        {d.adresse && <div className="text-second text-slate-500 whitespace-pre-line">{d.adresse}</div>}</div>
      {d.source && <span className="text-mention text-slate-400 flex-none">{d.source}</span>}{droite}
    </div>);
  return (
    <div className="space-y-2">
      <div className={`segments ${gestion ? '!hidden' : ''}`}>
        {[['chercher', 'Dans Lucie'], ['carnet', `Carnet commun (${carnet.length})`], ['publics', 'Un public']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setOnglet(k)} className={`px-3 py-1.5 text-sm ${onglet === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>))}
      </div>
      {onglet === 'chercher' && <>
        <input className="controle w-full" value={q} onChange={e => setQ(e.target.value)} placeholder="Un nom : membre du personnel, étudiant, lieu de stage, contact du carnet…" data-reponses="non" autoFocus />
        <div className="max-h-56 overflow-auto rounded-champ border border-slate-200">
          {res.map((d, k) => ligne(d, null, k))}
          {!res.length && <p className="text-second text-slate-500 m-0 p-2">{q.trim().length < 2 ? 'Tapez au moins deux lettres.' : 'Personne trouvé.'}</p>}
        </div></>}
      {onglet === 'carnet' && <>
        <div className="flex gap-2 flex-nowrap">
          <button type="button" className="bouton" onClick={() => setNouveau({ civilite: '', prenom: '', nom_famille: '', organisation: '', adresse: '', email: '' })}><IconPlus size={14} /> Ajouter un contact</button>
          <label className="bouton cursor-pointer">Importer d’Outlook (CSV)<input type="file" accept=".csv,text/csv" className="hidden" onChange={e => { importer(e.target.files?.[0]); e.target.value = ''; }} /></label>
        </div>
        <p className="text-mention text-slate-500 m-0">Outlook sur le web (ou le nouvel Outlook) : Contacts → Gérer les contacts → Exporter les contacts → CSV. Outlook classique sous Windows : Fichier → Ouvrir et exporter → Importer/Exporter → Exporter vers un fichier → Valeurs séparées par des virgules → Contacts. Outlook sur Mac n'exporte pas en CSV : passer par Outlook sur le web.</p>
        {imp && (
          <div className="rounded-champ border border-slate-200 p-2 text-second">
            <b>{imp.nouveaux}</b> contact(s) à ajouter{imp.doublons ? `, ${imp.doublons} déjà dans le carnet` : ''}{imp.incomplets ? `, ${imp.incomplets} écarté(s) car incomplet(s) (prénom, nom, institution ou adresse électronique manquants)` : ''}.
            {imp.apercu?.length > 0 && <span className="text-slate-500"> Par exemple : {imp.apercu.map(c => c.nom).join(', ')}.</span>}
            <div className="flex gap-2 mt-2"><button type="button" className="bouton bouton-fort" disabled={!imp.nouveaux} onClick={confirmerImport}>Ajouter au carnet</button>
              <button type="button" className="bouton" onClick={() => setImp(null)}>Annuler</button></div>
          </div>)}
        {nouveau && (
          <div className="rounded-champ border border-slate-200 p-2 space-y-1.5">
            <div className="segments">{[['', 'Sans civilité'], ['Madame', 'Madame'], ['Monsieur', 'Monsieur']].map(([v, l]) => (
              <button key={l} type="button" onClick={() => setNouveau(n => ({ ...n, civilite: v }))} className={`px-3 py-1 text-sm ${nouveau.civilite === v ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>))}</div>
            <div className="grid grid-cols-2 gap-1.5">
              <input className="controle w-full" placeholder="Prénom *" value={nouveau.prenom} onChange={e => setNouveau(n => ({ ...n, prenom: e.target.value }))} />
              <input className="controle w-full" placeholder="Nom *" value={nouveau.nom_famille} onChange={e => setNouveau(n => ({ ...n, nom_famille: e.target.value }))} />
            </div>
            <input className="controle w-full" placeholder="Institution, service *" value={nouveau.organisation} onChange={e => setNouveau(n => ({ ...n, organisation: e.target.value }))} />
            <input className="controle w-full" type="email" placeholder="Adresse électronique *" value={nouveau.email} onChange={e => setNouveau(n => ({ ...n, email: e.target.value }))} />
            <textarea rows={3} className="controle w-full !h-auto py-1.5" placeholder="Adresse postale (facultative : rue, code postal, commune)" value={nouveau.adresse || ''} onChange={e => setNouveau(n => ({ ...n, adresse: e.target.value }))} data-reponses="non" />
            <p className="text-mention text-slate-500 m-0">* Obligatoire. Le contact rejoint le carnet commun de l’équipe administrative et des coordinations.</p>
            <div className="flex gap-2"><button type="button" className="bouton bouton-fort" disabled={!complet(nouveau)} onClick={ajouter}>{nouveau.id ? 'Enregistrer' : gestion ? 'Ajouter au carnet' : 'Ajouter et choisir'}</button>
              <button type="button" className="bouton" onClick={() => setNouveau(null)}>Annuler</button></div>
          </div>)}
        <div className="max-h-56 overflow-auto rounded-champ border border-slate-200">
          {carnet.map(c => ligne({ nom: [c.civilite ? `${c.civilite} ${c.nom}` : c.nom, c.organisation].filter(Boolean).join('\n'), adresse: [c.email, c.adresse].filter(Boolean).join('\n'), email: c.email, civilite: c.civilite, nom_famille: c.nom_famille },
            (<span className="flex items-center gap-1.5 flex-none">
              {!c.complet && <span className="text-mention text-amber-700">à compléter</span>}
              <button type="button" className="text-slate-400 hover:text-iip-blue" title="Compléter ou corriger"
                onClick={ev => { ev.stopPropagation(); setNouveau({ id: c.id, civilite: c.civilite || '', prenom: c.prenom || '', nom_famille: c.nom_famille || '', organisation: c.organisation || '', adresse: c.adresse || '', email: c.email || '' }); }}><IconPencil size={14} /></button>
              {c.retirable && <button type="button" className="text-slate-400 hover:text-rose-700" title="Retirer du carnet"
                onClick={async ev => { ev.stopPropagation(); await json(`/api/ecrits/carnet/${c.id}`, { method: 'DELETE' }).catch(e => informer(`⚠ ${e.message}`)); lireCarnet(); }}><IconTrash size={14} /></button>}
            </span>), c.id))}
          {!carnet.length && <p className="text-second text-slate-500 m-0 p-2">Le carnet commun est vide : ajoutez un contact, ou importez ceux d’Outlook.</p>}
        </div></>}
      {onglet === 'publics' && (
        <div className="max-h-56 overflow-auto rounded-champ border border-slate-200">
          {publics.map(p => ligne({ nom: p, public: true }, <span className="text-mention text-slate-400 flex-none">ses personnes</span>, p))}
        </div>)}
      <p className="text-mention text-slate-500 m-0">Chaque choix s’ajoute à la liste des destinataires ; un public y ajoute toutes ses personnes.</p>
    </div>
  );
}

/* ── INSÉRER DEPUIS LUCIE : une pièce d'Éditions, une unité, une liste d'étudiants, des chiffres clés. Le bloc posé ne garde que
   la question ; ses données se recalculent à chaque sortie, avec les droits de celui qui compose. ───────────────────────────── */
const COLONNES_LISTE = [['nom', 'Nom et prénom'], ['matricule', 'Matricule'], ['section', 'Section'], ['email', 'Adresse d’école'], ['ue', 'Unités']];
function InsererLucie({ onInserer, onFermer }) {
  const annee = getAnnee();
  const [sorte, setSorte] = useState('rapport');
  const [catalogue, setCatalogue] = useState([]);
  const [ues, setUes] = useState([]);
  const [sections, setSections] = useState([]);
  const [rap, setRap] = useState('');
  const [qr, setQr] = useState('');
  const [section, setSection] = useState('');
  const [session, setSession] = useState(1);
  const [ue, setUe] = useState('');
  const [cols, setCols] = useState(['nom', 'matricule']);
  useEffect(() => {
    json('/api/rapports/catalogue').then(j => setCatalogue(j.rapports || [])).catch(() => {});
    json('/api/due').then(j => { setUes(j.ues || []); setSections(j.sections || []); }).catch(() => {});
  }, []);
  const def = catalogue.find(r => r.id === rap);
  const rapports = catalogue.filter(r => !qr.trim() || `${r.libelle} ${r.aide || ''}`.toLowerCase().includes(qr.trim().toLowerCase()));
  const parDomaine = rapports.reduce((m, r) => ((m[r.domaine || 'autres'] ||= []).push(r), m), {});
  const nomUE = n => { const u = ues.find(x => String(x.ue_num) === String(n)); return u ? `UE ${u.ue_num} — ${u.ue_nom}` : `UE ${n}`; };
  const bloc = sorte === 'rapport' ? (def && { type: 'rapport', id: def.id, libelle: def.libelle + (section ? ` · ${section}` : ''), annee,
      params: { ...(def.params?.includes('section') && section ? { section } : {}), ...(def.params?.includes('session') ? { session } : {}) } })
    : sorte === 'due' ? (ue && { type: 'due', ue: Number(ue), libelle: `DUE de l’${nomUE(ue)}`, annee })
    : sorte === 'liste' ? ((ue || section) && { type: 'liste', ue: ue ? Number(ue) : null, section: ue ? null : section, colonnes: cols, annee,
        libelle: ue ? `inscrits de l’${nomUE(ue)}` : `étudiants de ${section}` })
    : { type: 'chiffres', section: section || null, annee, libelle: `chiffres clés ${section || 'de l’école'}` };
  const Choix = ({ v, l }) => <button type="button" onClick={() => setSorte(v)} className={`px-3 py-1.5 text-sm ${sorte === v ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>;
  const selSection = tous => (
    <label className="block"><span className="text-second text-slate-500">Section</span>
      <select className="controle w-full" value={section} onChange={e => setSection(e.target.value)}>
        <option value="">{tous}</option>{sections.map(x => <option key={x} value={x}>{x}</option>)}
      </select></label>);
  const selUE = vide => (
    <label className="block"><span className="text-second text-slate-500">Unité</span>
      <select className="controle w-full" value={ue} onChange={e => setUe(e.target.value)}>
        <option value="">{vide}</option>{ues.map(u => <option key={u.ue_num} value={u.ue_num}>UE {u.ue_num} — {u.ue_nom}{u.section ? ` (${u.section})` : ''}</option>)}
      </select></label>);
  return (
    <Fenetre titre="Insérer des données de Lucie" sous={`Année ${annee} · recalculées à chaque sortie (PDF, Word, envoi)`} large="grande" onFermer={onFermer}
      pied={<div className="flex items-center gap-3 w-full">
        <span className="text-second text-slate-500 flex-1 min-w-0">{bloc ? `À insérer : ${bloc.libelle}` : 'Choisissez ce qu’il faut insérer.'}</span>
        <button type="button" className="bouton bouton-fort" disabled={!bloc} onClick={() => onInserer(bloc)}>Insérer dans le texte</button></div>}>
      <div className="space-y-3">
        <div className="segments"><Choix v="rapport" l="Une pièce d’Éditions" /><Choix v="due" l="Une unité (DUE)" /><Choix v="liste" l="Une liste d’étudiants" /><Choix v="chiffres" l="Chiffres clés" /></div>
        {sorte === 'rapport' && <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <input className="controle w-full mb-2" placeholder="Chercher une pièce…" value={qr} onChange={e => setQr(e.target.value)} data-reponses="non" />
            <div className="max-h-[50vh] overflow-auto rounded-champ border border-slate-200">
              {Object.entries(parDomaine).map(([d, l]) => <div key={d}>
                <div className="intertitre px-2 pt-2">{d}</div>
                {l.map(r => <div key={r.id} onClick={() => setRap(r.id)} className={`px-2 py-1.5 cursor-pointer text-sm border-b border-slate-100 ${rap === r.id ? 'bg-iip-blue text-white' : 'hover:bg-slate-50 text-iip-blue'}`}>{r.libelle}</div>)}
              </div>)}
              {!catalogue.length && <p className="text-second text-slate-500 p-2 m-0">Chargement du catalogue…</p>}
            </div>
          </div>
          <div className="space-y-2">
            {def ? <>
              <div className="text-sm font-semibold text-iip-blue">{def.libelle}</div>
              {def.aide && <p className="text-second text-slate-500 m-0">{def.aide}</p>}
              {def.params?.includes('section') && selSection('Toute l’école')}
              {def.params?.includes('session') && <div className="segments">{[1, 2].map(n => <button key={n} type="button" onClick={() => setSession(n)} className={`px-3 py-1 text-sm ${session === n ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>Session {n}</button>)}</div>}
              <p className="text-mention text-slate-400 m-0">Les tableaux de la pièce entrent dans le texte ; son en-tête et son pied restent ceux de l’écrit.</p>
            </> : <p className="text-second text-slate-500 m-0">Choisissez une pièce dans la liste.</p>}
          </div>
        </div>}
        {sorte === 'due' && selUE('Choisir une unité')}
        {sorte === 'liste' && <div className="space-y-2">
          {selUE('— ou toute une section —')}
          {!ue && selSection('Choisir une section')}
          <div className="flex flex-wrap gap-3">{COLONNES_LISTE.map(([k, l]) => (
            <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={cols.includes(k)}
              onChange={e => setCols(c => (e.target.checked ? [...c, k] : c.filter(x => x !== k)))} />{l}</label>))}</div>
        </div>}
        {sorte === 'chiffres' && <div className="space-y-2">{selSection('Toute l’école')}
          <p className="text-second text-slate-500 m-0">Inscrits, primo-inscrits, part de femmes et âge moyen, dans le dessin « Chiffres clés ».</p></div>}
      </div>
    </Fenetre>
  );
}

/* ── LA FENÊTRE « POUR QUI, DE QUI, QUOI » : avant d'écrire, et à tout moment par le bandeau ──────────────────── */
/* LE TYPE DE COURRIER : il dit qui l'envoie. Un courrier de direction ne sort qu'après validation. */
function ChoixTypeCourrier({ valeur, onChoisir }) {
  const [types, setTypes] = useState([]);
  useEffect(() => { json('/api/ecrits/types-courrier').then(setTypes).catch(() => {}); }, []);
  const groupe = (em, titre) => (
    <div>
      <div className="text-second font-semibold mb-1" style={{ color: em === 'direction' ? '#16406A' : '#5E6B7A' }}>{titre}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {types.filter(t => t.emetteur === em).map(t => (
          <button key={t.cle} type="button" onClick={() => onChoisir(t.cle)} aria-pressed={valeur === t.cle}
            className={`text-left rounded-champ border px-2.5 py-1.5 ${valeur === t.cle ? 'border-iip-blue bg-iip-blue/[0.06]' : 'border-slate-200 hover:border-slate-400'}`}>
            <div className="text-sm font-medium text-iip-texte">{t.libelle}</div><div className="text-mention text-slate-500">{t.aide}</div>
          </button>))}
      </div>
    </div>);
  return (
    <div className="space-y-2 rounded-champ border border-slate-200 p-3">
      <div className="intertitre">Type de courrier</div>
      {groupe('direction', 'Courrier de la direction — ne sort qu’après validation du directeur ou de la direction adjointe')}
      {groupe('service', 'Courrier du service administratif — gestion courante')}
    </div>);
}

/* LES DESTINATAIRES : une liste de personnes. Un public y verse toutes ses personnes ; une personne choisie s'y ajoute ; chacune
   se retire. L'envoi part à chacune. Le champ de texte reste ce que porte la feuille (le nom et l'adresse, ou le public). */
const clePersonne = p => (p.email || (p.type && p.id ? `${p.type}:${p.id}` : p.nom) || '').toLowerCase();
function fusionner(liste, ajouts) {
  const vus = new Set(liste.map(clePersonne)), out = [...liste];
  for (const p of ajouts) { const k = clePersonne(p); if (k && !vus.has(k)) { vus.add(k); out.push(p); } }
  return out;
}
function ListeDestinataires({ liste, onRetirer, onVider }) {
  if (!liste.length) return <p className="text-mention text-slate-500 m-0">Aucun destinataire dans la liste : choisissez une personne ou un public ci-dessous.</p>;
  const sans = liste.filter(p => !p.email).length;
  return (
    <div className="rounded-champ border border-slate-200">
      <div className="flex items-center gap-2 px-2 py-1 border-b border-slate-100 text-second">
        <span className="font-semibold text-iip-texte">{liste.length} destinataire{liste.length > 1 ? 's' : ''}</span>
        {sans > 0 && <span className="text-amber-700">· {sans} sans adresse</span>}
        <button type="button" className="ml-auto text-slate-500 hover:text-rose-700" onClick={onVider}>Tout retirer</button>
      </div>
      <div className="max-h-36 overflow-auto p-1.5 flex flex-wrap gap-1">
        {liste.map((p, i) => (
          <span key={clePersonne(p) || i} title={p.email || 'sans adresse électronique'}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-second ${p.email ? 'border-slate-200 bg-slate-50 text-slate-700' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>
            {p.nom || p.email}
            <button type="button" aria-label={`Retirer ${p.nom || p.email}`} className="text-slate-400 hover:text-rose-700" onClick={() => onRetirer(i)}><IconX size={12} /></button>
          </span>))}
      </div>
    </div>);
}

function ReglagesEcrit({ modele, champs, modifier, direction, onFermer, premiere }) {
  const [cle, lib] = POUR_QUI[modele];
  const liste = Array.isArray(champs.destinataires) ? champs.destinataires : [];
  async function choisir(v, d) {
    if (d?.public) {
      const r = await json(`/api/ecrits/publics/membres?public=${encodeURIComponent(d.nom)}`).catch(() => null);
      const membres = (r?.membres || []).map(m => ({ nom: m.nom, email: m.email || '', ...(m.type && m.id ? { type: m.type, id: m.id } : {}) }));
      if (!membres.length) { informer(`⚠ Personne n’a été trouvé pour « ${d.nom} ».`); return; }
      const texte = String(champs[cle] || '').trim();
      modifier({ destinataires: fusionner(liste, membres), ...(!texte ? { [cle]: d.nom } : !texte.split('\n').includes(d.nom) && liste.length ? { [cle]: `${texte}\n${d.nom}` } : {}) });
      return;
    }
    const p = { nom: String(d?.nom || v || '').split('\n')[0].trim(), email: d?.email || '', ...(d?.type && d?.id ? { type: d.type, id: d.id } : {}) };
    const premier = !liste.length;
    modifier({ destinataires: fusionner(liste, [p]),
      ...(premier ? { [cle]: v, dest_email: d?.email || '', dest_type: d?.type || '', dest_id: d?.id ? String(d.id) : '',
        ...(modele === 'courrier' && d ? formules(champs, d.civilite, d.nom_famille) : {}) } : {}) });
  }
  return (
    <Fenetre titre={premiere ? `Nouveau ${LIB[modele].toLowerCase()} — pour qui, de qui, quoi` : 'Pour qui, de qui, quoi'} large="grande" onFermer={onFermer}
      pied={<div className="flex justify-end w-full"><button type="button" className="bouton bouton-fort" onClick={onFermer}>{premiere ? 'Écrire' : 'Revenir à la feuille'}</button></div>}>
      {modele === 'courrier' && <div className="mb-4"><ChoixTypeCourrier valeur={champs.type_courrier || ''} onChoisir={v => modifier({ type_courrier: v })} /></div>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-2">
          <div className="intertitre">{lib}</div>
          <textarea rows={modele === 'courrier' ? 4 : 2} className="controle w-full !h-auto py-1.5" value={champs[cle] || ''} onChange={e => modifier({ [cle]: e.target.value })} data-reponses="non"
            placeholder={modele === 'courrier' ? 'Nom, puis l’adresse sur les lignes suivantes' : ''} />
          <ListeDestinataires liste={liste} onRetirer={i => modifier({ destinataires: liste.filter((_, k) => k !== i) })}
            onVider={() => modifier({ destinataires: [] })} />
          <ChoixDestinataire modele={modele} valeur={champs[cle]} onChoisir={choisir} />
        </div>
        <div className="space-y-2">
          <div className="intertitre">De qui, quoi</div>
          {modele === 'courrier' && (
            <div>
              <span className="text-second text-slate-500">S’adresser à</span>
              <div className="segments">{[['Madame', 'Madame'], ['Monsieur', 'Monsieur'], ['', 'Madame, Monsieur']].map(([v, l]) => (
                <button key={l} type="button" onClick={() => modifier(formules(champs, v, champs.dest_nom))}
                  className={`px-3 py-1 text-sm ${(champs.civilite || '') === v ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>))}</div>
            </div>)}
          {CHAMPS[modele].map(([k, l, t]) => (
            <label key={k} className="block">
              <span className="text-second text-slate-500">{l}</span>
              {t === 'lecture' ? <div className="controle w-full flex items-center bg-slate-50 text-slate-700">{champs[k] || '—'}<span className="ml-auto text-mention text-slate-400">donnée par Lucie</span></div>
                : t === 'date' ? <input type="date" className="controle w-full" value={champs[k] || ''} onChange={ev => modifier({ [k]: ev.target.value })} />
                : typeof t === 'number' ? <textarea rows={t} className="controle w-full !h-auto py-1.5" value={champs[k] || ''} onChange={ev => modifier({ [k]: ev.target.value })} data-reponses={`ecrit.${k}`} />
                : <input className="controle w-full" value={champs[k] || ''} onChange={ev => modifier({ [k]: ev.target.value })} />}
            </label>))}
          {modele === 'courrier' && <p className="text-mention text-slate-500 m-0">Signataire donné par Lucie : le directeur ou la direction adjointe s’il a écrit ou validé le courrier, sinon « Le service administratif ».</p>}
          {modele === 'courrier' && direction && <>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!champs.signature} onChange={ev => modifier({ signature: ev.target.checked })} /> Ma signature manuscrite</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!champs.cachet} onChange={ev => modifier({ cachet: ev.target.checked })} /> Cachet de l’établissement</label>
          </>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!champs.mention_ia} onChange={ev => modifier({ mention_ia: ev.target.checked })} /> Mention « préparé avec l’aide d’une IA »</label>
        </div>
      </div>
    </Fenetre>
  );
}

/* ── LA FEUILLE : on écrit sur la page telle qu'elle sortira ─────────────────────────────────────────────────── */
function EditeurEcrit({ id, regler = false, onFermer, onDupliquer }) {
  const u = getUser();
  const ident = useIdentite();
  const [e, setE] = useState(null);
  const [champs, setChamps] = useState({});
  const [contenu, setContenu] = useState('');
  const [etat, setEtat] = useState('');
  const [trace, setTrace] = useState(0);
  const [reglages, setReglages] = useState(regler);
  const [premiere, setPremiere] = useState(regler);   // à la création : « Écrire » ferme la fenêtre et ouvre la feuille
  const [envoi, setEnvoi] = useState(null);
  const [erreur, setErreur] = useState(null);
  const sale = useRef(false);
  const editeur = useRef(null);
  const [ed, setEd] = useState(null);
  const [inserer, setInserer] = useState(false);
  const [campus, setCampus] = useState(false);
  const [pages, setPages] = useState(1);
  const feuille = useRef(null);
  const etage = useRef(null);
  const repere = useRef(null);
  /* LE ZOOM : « Ajuster » (la feuille à la largeur, 5 mm de fond de chaque côté) ou un pourcentage ; gardé sur l'appareil.
     ¶ : les marqueurs de mise en page (fins de paragraphe, marges, contours des blocs) — jamais dans le PDF ni Word. */
  const [zoom, setZoom] = useState(() => { const z = localStorage.getItem('lucie.ecrits.zoom'); return z && z !== 'ajuster' ? Number(z) || 'ajuster' : 'ajuster'; });
  const [ajuste, setAjuste] = useState(1);
  const [marqueurs, setMarqueurs] = useState(() => localStorage.getItem('lucie.ecrits.marqueurs') === '1');
  const echelle = zoom === 'ajuster' ? ajuste : zoom / 100;
  const poserZoom = z => { setZoom(z); localStorage.setItem('lucie.ecrits.zoom', String(z)); };
  const pas = d => poserZoom(Math.min(200, Math.max(50, Math.round((echelle * 100 + d) / 10) * 10)));   // l'éditeur, pour la barre de mise en forme posée en haut de la fenêtre

  /* LA FEUILLE PORTE LE STYLE CAMPUS DU PDF : les règles viennent du serveur, qui compose le PDF avec elles. */
  useEffect(() => {
    if (document.getElementById('styles-feuille-ecrit')) return;
    json('/api/ecrits/styles').then(r => {
      if (!r?.css || document.getElementById('styles-feuille-ecrit')) return;
      const st = document.createElement('style'); st.id = 'styles-feuille-ecrit'; st.textContent = r.css; document.head.appendChild(st);
    }).catch(() => {});
  }, []);
  const composer = useCallback(sortie => json(`/api/ecrits/${id}/document`, { method: 'POST', body: JSON.stringify({ sortie: sortie || null }) }), [id]);
  useEffect(() => {
    json(`/api/ecrits/${id}`).then(x => { setE(x); setChamps(x.champs || {}); setContenu(x.contenu || ''); }).catch(err => setErreur(err.message));
  }, [id]);

  const modifier = patch => { setChamps(c => ({ ...c, ...patch })); sale.current = true; setEtat('à enregistrer'); setTrace(t => t + 1); };
  const enregistrer = useCallback(async () => {
    if (!sale.current) return;
    sale.current = false; setEtat('enregistrement…');
    try {
      const r = await json(`/api/ecrits/${id}`, { method: 'PUT', body: JSON.stringify({ titre: champs.objet || '', champs, contenu }) });
      if (r?.signature) setE(x => (x ? { ...x, signature: r.signature, lien_reponse: r.lien_reponse, blocage: r.blocage || null } : x));
      setEtat(`✓ Enregistré à ${heureCourte()}`); setErreur(null);
    } catch (err) { sale.current = true; setEtat(''); setErreur(err.message); }
  }, [id, champs, contenu]);
  useEnregistrementAuto(trace, { pret: !!e, enregistrer, delai: 1200 });
  /* LA COLONNE DU LOGO (« Ilya Prigogine ») : 19 % à 100 % de sa largeur, logo de 15 mm de haut — comme le PDF. */
  const [colonne, setColonne] = useState({ decalage: 5, largeur: 21.2 });
  useEffect(() => {
    if (!ident.logo) return;
    const im = new Image();
    im.onload = () => { const l = im.naturalHeight ? 15 * im.naturalWidth / im.naturalHeight : 26.2; setColonne({ decalage: Math.round(l * 1.9) / 10, largeur: Math.round(l * 8.1) / 10 }); };
    im.src = ident.logo;
  }, [ident.logo]);
  /* LE QR DE RÉPONSE (courrier) : la bonne adresse, la référence, qui a écrit et quand — calculés par Lucie. */
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (!e?.lien_reponse) { setQr(''); return; }
    QRCode.toDataURL(e.lien_reponse, { errorCorrectionLevel: 'L', margin: 1, width: 200, color: { dark: '#16406A' } }).then(setQr).catch(() => setQr(''));
  }, [e?.lien_reponse]);
  /* LA VALIDATION DU DIRECTEUR : son nom et sa signature passent sur l'écrit tel qu'il est maintenant. */
  async function valider(oui) {
    await avant();
    try {
      const r = await json(`/api/ecrits/${id}/${oui ? 'valider' : 'devalider'}`, { method: 'POST', body: '{}' });
      const x = await json(`/api/ecrits/${id}`);
      setE(x); setChamps(x.champs || {});
      informer(oui ? `✓ Validé : l’écrit porte votre nom et votre signature${x.signature?.a_une_image ? '' : ' (déposez votre signature manuscrite dans Mon compte)'}.` : 'Validation retirée : l’écrit est signé par le service administratif.');
      return r;
    } catch (err) { setErreur(err.message); return null; }
  }
  /* LES PAGES : la feuille se coupe comme le PDF (lib/paginationEcrit.js) ; « Ajuster » suit la largeur de l'écran. */
  useEffect(() => {
    const f = feuille.current; if (!f) return undefined;
    let attente = 0;
    const calculer = () => {
      cancelAnimationFrame(attente);
      attente = requestAnimationFrame(() => {
        setPages(paginer(f, repere.current, editeur.current));
        const et = etage.current;
        if (et) setAjuste(Math.max(0.5, (et.clientWidth - 2 * 5 * (96 / 25.4)) / (210 * (96 / 25.4))));
      });
    };
    const ro = new ResizeObserver(calculer);
    const observer = () => { ro.disconnect(); [...f.children].forEach(c => ro.observe(c)); f.querySelectorAll('.ProseMirror').forEach(c => ro.observe(c)); if (etage.current) ro.observe(etage.current); };
    observer(); calculer();
    const ed = editeur.current; ed?.on('update', calculer);
    return () => { ro.disconnect(); cancelAnimationFrame(attente); ed?.off('update', calculer); };
  }, [e, ed, echelle]);
  useEffect(() => {
    const touche = ev => {
      if (!(ev.metaKey || ev.ctrlKey)) return;
      if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); pas(10); }
      else if (ev.key === '-') { ev.preventDefault(); pas(-10); }
      else if (ev.key === '0') { ev.preventDefault(); poserZoom('ajuster'); }
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  });

  async function avant() { if (sale.current) await enregistrer(); }
  /* UN COURRIER DE DIRECTION NE SORT PAS SANS ELLE (le serveur refuse aussi) : on le dit avant d'essayer. */
  const bloque = async () => {
    try { await json(`/api/ecrits/${id}/document`, { method: 'POST', body: JSON.stringify({ controle: true }) }); return false; }
    catch (err) { setErreur(err.message); if (/type de courrier/.test(err.message)) setReglages(true); return true; }
  };
  async function pdf() {
    await avant();
    if (await bloque()) return;
    try {
      const d = await composer('pdf');
      const r = await fetch('/api/impression/pdf', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ html: d.html, nom: d.nom, pagination: 'auto' }) });
      if (!r.ok) throw new Error('Le PDF n’a pas pu être composé par le serveur.');
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `${d.nom}.pdf`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (err) { setErreur(err.message); }
  }
  async function word() {
    await avant();
    if (await bloque()) return;
    try {
      const r = await fetch(`/api/ecrits/${id}/word`, { headers: authHeaders() });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Le document Word n’a pas pu être composé.');
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `${(champs.objet || 'ecrit').replace(/[^\p{L}\p{N}]+/gu, '_')}.docx`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (err) { setErreur(err.message); }
  }
  async function apercu() {
    await avant();
    const d = await composer();
    ouvrirApercu({ html: d.html, titre: d.titre, nomFichier: d.nom, typeDoc: 'ecrit', envoiPossible: false });
  }
  /* LE DESTINATAIRE CHOISI DANS LUCIE PART AVEC SON ADRESSE ; pour un écrit plus ancien, on la retrouve par son nom. */
  async function adresseDuDestinataire() {
    const nom = String(champs.destinataire || '').split('\n')[0].trim();
    if (champs.dest_email) return { nom, email: champs.dest_email, ...(champs.dest_type && champs.dest_id ? { type: champs.dest_type, id: Number(champs.dest_id) } : {}) };
    if (nom.length < 2) return { nom: nom || champs.objet || 'Destinataire' };
    const sansCivilite = nom.replace(/^(madame|monsieur|mme|m\.)\s+/i, '');
    const l = await json(`/api/ecrits/destinataires?q=${encodeURIComponent(sansCivilite)}`).catch(() => []);
    const norm = t => String(t || '').split('\n')[0].replace(/^(madame|monsieur|mme|m\.)\s+/i, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const x = l.find(r => r.email && norm(r.nom) === norm(nom)) || (l.filter(r => r.email).length === 1 ? l.find(r => r.email) : null);
    return x ? { nom, email: x.email, ...(x.type && x.id ? { type: x.type, id: x.id } : {}) } : { nom };
  }
  async function envoyer() {
    await avant();
    if (await bloque()) return;
    const d = await composer();
    const dest = await adresseDuDestinataire();
    setEnvoi({ html: d.html, nom: d.nom, titre: d.titre, dest });
  }
  async function publier() {
    await avant();
    if (await bloque()) return;
    const nature = NATURE_DOC[e.modele];
    if (!(await demander(`Publier « ${champs.objet || 'cet écrit'} » dans la Documentation, comme texte de nature « ${LIB[e.modele]} » ? Une version publiée ne se modifie plus ; destinataires et prise de connaissance se règlent ensuite dans Textes et procédures.`))) return;
    try {
      const doc = await json('/api/documentation', { method: 'POST', body: JSON.stringify({ titre: champs.objet || LIB[e.modele], nature }) });
      await json(`/api/documentation/${encodeURIComponent(doc.cle)}/versions`, { method: 'POST', body: JSON.stringify({ format: 'html', contenu }) });
      await json(`/api/ecrits/${id}/publie`, { method: 'POST', body: JSON.stringify({ cle: doc.cle }) });
      setE(x => ({ ...x, statut: 'publie', corpus_cle: doc.cle }));
      informer('✓ Publié dans la Documentation (Textes et procédures).');
    } catch (err) { setErreur(err.message); }
  }
  async function retirer() {
    if (!(await demander('Retirer cet écrit de la liste ? Ce qui en est déjà sorti reste gardé.'))) return;
    try { await json(`/api/ecrits/${id}`, { method: 'DELETE' }); onFermer(); } catch (err) { setErreur(err.message); }
  }

  const direction = PEUT_PUBLIER.includes(u?.role);
  const m = e?.modele;
  const zone = 'cursor-pointer rounded-sm hover:outline hover:outline-1 hover:outline-dashed hover:outline-slate-400';
  const vide = t => <span className="text-slate-400 italic">{t}</span>;
  const fiche = l => (
    <table className="w-full text-[12px] mb-4 cursor-pointer" onClick={() => setReglages(true)}><tbody>
      {l.map(([k, v]) => <tr key={k} className="border-b border-slate-100"><td className="py-1 pr-3 w-28 text-[10px] uppercase tracking-wider align-top" style={{ color: '#5B7FA6' }}>{k}</td>
        <td className="py-1 whitespace-pre-line">{v || vide('à compléter')}</td></tr>)}
    </tbody></table>);
  return (
    <Fenetre titre={champs.objet || (e ? LIB[m] : 'Écrit')} sous={e ? `${LIB[m]} · ${champs.reference || ''}` : ''} large="ecran" hauteurFixe pleinCorps
      onFermer={async () => { await avant(); onFermer(); }}
      outils={e && <>
        <OutilFenetre Icone={IconAdjustmentsHorizontal} titre="Pour qui, de qui, quoi" onClick={() => setReglages(true)} />
        <OutilFenetre Icone={IconEye} titre="Aperçu" onClick={apercu} />
        <OutilFenetre Icone={IconFileTypePdf} titre="Télécharger le PDF" onClick={pdf} />
        <OutilFenetre Icone={IconFileTypeDocx} titre="Télécharger en Word" onClick={word} />
        <OutilFenetre Icone={IconSend} titre="Envoyer par courriel" onClick={envoyer} />
        {direction && NATURE_DOC[m] && !e.corpus_cle && <OutilFenetre Icone={IconBooks} titre="Publier dans la Documentation" onClick={publier} />}
        <OutilFenetre Icone={IconCopy} titre="Dupliquer (nouvelle référence)" onClick={async () => { await avant(); onDupliquer(m, id); }} />
        <OutilFenetre Icone={IconTrash} titre="Retirer de la liste" onClick={retirer} />
      </>}
      pied={<div className="flex items-center gap-3 w-full min-w-0">
        <span className="text-second text-slate-500 min-w-0 flex-1">On écrit sur la feuille ; un clic sur le destinataire, la date ou l’objet rouvre « Pour qui, de qui, quoi ». Fautes soulignées en rouge par le correcteur du navigateur.</span>
        {e?.blocage?.code === 'validation' && !e.peut_valider && (
          <span className="text-second flex-none font-semibold" style={{ color: 'var(--c-attente)' }}>Courrier de direction : à faire valider avant de sortir</span>)}
        {e?.signature && (m === 'courrier' || m === 'note') && (
          <span className="text-second flex-none inline-flex items-center gap-1.5" style={{ color: e.signature.direction ? 'var(--c-reussi)' : e.signature.perimee ? 'var(--c-attente)' : undefined }}>
            <IconSignature size={15} />
            {e.signature.ecrit_par_directeur ? `Signé : ${e.signature.signataire}, ${e.signature.qualite}`
              : e.signature.valide ? `Validé par ${e.signature.signataire}, ${e.signature.qualite}`
              : e.signature.perimee ? 'Validation tombée (texte modifié) : signé « Le service administratif »'
              : 'Signé : « Le service administratif »'}
            {e.signature.direction && !e.signature.a_une_image && <span className="text-mention" style={{ color: 'var(--c-attente)' }}>· sans signature manuscrite (à déposer dans Mon compte)</span>}
            {e.peut_valider && !e.signature.ecrit_par_directeur && (e.signature.valide
              ? <button type="button" className="bouton !h-7" onClick={() => valider(false)}>Retirer ma validation</button>
              : <button type="button" className="bouton bouton-fort !h-7" onClick={() => valider(true)}>Valider à mon nom</button>)}
          </span>)}
        {erreur && <span className="text-second" style={{ color: 'var(--c-refuse)' }}>{erreur}</span>}
        <span className="text-second flex-none" style={{ color: etat.startsWith('✓') ? 'var(--c-reussi)' : undefined }}>{etat}</span>
      </div>}>
      {!e ? <div className="p-4 text-slate-500">{erreur || 'Chargement…'}</div> : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* EN HAUT DE LA FENÊTRE : la mise en forme (styles, gras, listes… et, quand le curseur est dans un tableau ou un encadré,
              ce qui le modifie ou le supprime), puis les éléments Campus à glisser dans le texte ou à poser d'un toucher. */}
          <div className="flex flex-nowrap items-start border-b border-slate-200 bg-white">
            <div className="flex-1 min-w-0 barre-ecrit">{ed && <Toolbar editor={ed} sobre />}</div>
            <div className="flex flex-nowrap items-center gap-1.5 px-3 py-1 border-l border-slate-200 flex-none">
              <div className="segments flex-none mr-1">
                <button type="button" className="px-2 h-8 text-sm text-slate-600" title="Réduire (⌘−)" onClick={() => pas(-10)}>−</button>
                <span className="px-2 h-8 inline-flex items-center text-second text-slate-700 tabular-nums">{Math.round(echelle * 100)} %</span>
                <button type="button" className="px-2 h-8 text-sm text-slate-600" title="Agrandir (⌘+)" onClick={() => pas(10)}>+</button>
                <button type="button" className={`px-2 h-8 text-second ${zoom === 'ajuster' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`} title="La feuille à la largeur (⌘0)" onClick={() => poserZoom('ajuster')}>Ajuster</button>
                <button type="button" className={`px-2 h-8 text-sm ${marqueurs ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`} title="Marqueurs de mise en page : fins de paragraphe, marges, contours des blocs"
                  onClick={() => setMarqueurs(v => { localStorage.setItem('lucie.ecrits.marqueurs', v ? '0' : '1'); return !v; })}>¶</button>
              </div>
              <button type="button" onClick={() => setInserer(true)} className="flex-none bouton !h-8 inline-flex items-center gap-1 mr-1" title="Une pièce d’Éditions, une unité, une liste d’étudiants, des chiffres clés"><IconDatabase size={15} /> Données de Lucie</button>
              {/* LES ÉLÉMENTS CAMPUS DANS UN MENU : la barre tient sur une ligne même sur un écran ordinaire. Chaque élément se glisse
                  dans le texte ou se pose au curseur d'un clic. */}
              <div className="relative flex-none">
                <button type="button" data-menu-bouton onClick={() => setCampus(v => !v)} className="bouton !h-8 inline-flex items-center gap-1" title="Encadré, chiffres clés, tableau, étapes, saut de page">
                  <IconLayoutGrid size={15} /> Campus <IconChevronDown size={13} /></button>
                {campus && <div data-menu className="absolute right-0 top-full mt-1 z-30 w-72 bg-white rounded-champ border border-slate-200 shadow-flottant p-1.5">
                  {ELEMENTS.map(el => (
                    <button key={el.cle} type="button" draggable
                      onDragStart={ev => { ev.dataTransfer.setData('text/html', el.html); ev.dataTransfer.setData('text/plain', el.libelle); ev.dataTransfer.effectAllowed = 'copy'; }}
                      onDragEnd={() => setCampus(false)}
                      onClick={() => { const x = editeur.current; if (!x) return; if (el.cle === 'saut') x.commands.setPageBreak(); else x.chain().focus().insertContent(el.html).run(); setCampus(false); }}
                      className="w-full text-left px-2 py-1.5 rounded-champ hover:bg-slate-50 cursor-grab active:cursor-grabbing">
                      <div className="text-sm text-iip-blue font-semibold">{el.libelle}</div><div className="text-mention text-slate-500">{el.quoi}</div></button>))}
                  <div className="text-mention text-slate-400 px-2 pt-1">Glisser dans le texte, ou cliquer pour poser au curseur.</div>
                </div>}
              </div>
            </div>
          </div>
          <div ref={etage} className="flex-1 min-h-0 overflow-auto py-5" style={{ background: '#C3CCD8' }}>
            <div ref={feuille} className={`feuille-ecrit relative mx-auto bg-white ${marqueurs ? 'avec-marqueurs' : ''}`} style={{ zoom: echelle, width: '210mm', minHeight: `${pages * 297}mm`, padding: '16mm 18mm 30mm', color: '#1E2D3D',
              boxShadow: '0 1px 3px rgba(15,23,42,.25), 0 12px 32px rgba(15,23,42,.22)' }}>
              <div ref={repere} aria-hidden className="absolute left-0 top-0 w-0 pointer-events-none" style={{ height: '297mm' }} />
              {marqueurs && Array.from({ length: pages }, (_, k) => (
                <div key={`m${k}`} aria-hidden className="pointer-events-none absolute" style={{ left: '18mm', right: '18mm', top: `calc(${k * 297}mm + ${k ? 6 : 16}mm)`, height: `calc(297mm - ${k ? 6 : 16}mm - 20mm)`, border: '1px dashed #9AB0C8', zIndex: 7 }}>
                  {k === 0 && <span className="absolute -top-2 left-2 bg-white px-1 text-[8px] text-[#6E8AA8]">zone d’écriture · marges 18 mm</span>}</div>))}
              {/* LES PAGES SE VOIENT : le pied de chaque page et l'endroit où elle se coupe (repère ; la coupe exacte est celle du PDF). */}
              {Array.from({ length: pages }, (_, k) => (
                <div key={k} aria-hidden className="pointer-events-none absolute inset-x-0" style={{ top: `${(k + 1) * 297}mm`, height: 0, zIndex: 6 }}>
                  {/* LE PIED OFFICIEL, celui du PDF (logo, filet doré, établissement, trace), à sa place : 18 mm au-dessus du bord. */}
                  <div className="pied-ecran absolute" style={{ left: '18mm', right: '18mm', top: '-18mm' }}>
                    {e.pied_html ? <div dangerouslySetInnerHTML={{ __html: e.pied_html }} /> : <div className="pied-lucie"><div className="pied-filet"><span /><div className="pied-txt">{e.pied}</div><span /></div></div>}
                    <span className="pied-num">{k + 1} / {pages}</span>
                  </div>
                  {k < pages - 1 && <div className="absolute inset-x-[-12px] flex items-center justify-center" style={{ top: '-2.5mm', height: '5mm', background: 'rgba(195,204,216,.88)' }}>
                    <span className="text-[9px] uppercase tracking-widest text-slate-600">Saut de page · page {k + 2}</span></div>}
                </div>))}
              <div className="flex items-center justify-between mb-8">
                {/* « LA DIRECTION » SOUS LE LOGO : un courrier écrit ou validé par la direction (Lucie en décide). */}
                {m === 'courrier' && e.signature?.direction && ident.logo
                  ? <div className="inline-block flex-none"><img src={ident.logo} alt="" className="block" style={{ height: '15mm', width: 'auto' }} />
                    <div className="flex items-center gap-1.5 whitespace-nowrap" style={{ width: 0, minWidth: '81%', marginLeft: '19%', marginTop: '1.4mm', fontSize: '10.4px', fontWeight: 500, letterSpacing: '.02em', color: '#16406A' }}>
                      La Direction<span className="flex-1" style={{ minWidth: '2mm', borderTop: '0.8px solid #16406A' }} /></div></div>
                  : ident.logo ? <img src={ident.logo} alt="" style={{ height: '15mm' }} /> : <span />}
                <div className="text-right text-[9px] font-bold uppercase leading-relaxed" style={{ letterSpacing: '1.6px', color: '#5B6B82' }}>Communauté française de Belgique<br />Enseignement pour adultes</div>
              </div>
              {m === 'courrier' ? <>
                {/* LE QR DANS LA COLONNE DU LOGO (« Ilya Prigogine », du I au e), « Répondre » au filet fin. */}
                <div className="flex items-start mb-8">
                  {qr && <div className="flex-none leading-tight" style={{ marginLeft: `${colonne.decalage}mm`, width: `${colonne.largeur}mm`, fontSize: '10.4px', fontWeight: 500, letterSpacing: '.02em', color: '#16406A' }}>
                    <img src={qr} alt="QR de réponse" className="block" style={{ width: `${Math.min(colonne.largeur, 20)}mm`, height: `${Math.min(colonne.largeur, 20)}mm`, marginBottom: '1.2mm' }} />
                    <span className="flex items-center gap-1.5 whitespace-nowrap">Répondre<span className="flex-1" style={{ minWidth: '2mm', borderTop: '0.8px solid #16406A' }} /></span></div>}
                  <div className={`ml-auto w-[48%] text-[13px] whitespace-pre-line ${zone}`} onClick={() => setReglages(true)}>{champs.destinataire || vide('Destinataire — cliquez pour le choisir')}</div>
                </div>
                <div className={`text-right text-[13px] mb-4 ${zone}`} onClick={() => setReglages(true)}>{champs.lieu}{champs.lieu && champs.date ? ', le ' : ''}{dateLongue(champs.date)}</div>
                {champs.reference && <div className={`text-[13px] text-slate-500 ${zone}`} onClick={() => setReglages(true)}>Réf. : {champs.reference}</div>}
                <div className={`text-[13px] font-bold mb-4 ${zone}`} style={{ color: '#002855' }} onClick={() => setReglages(true)}>Objet : {champs.objet || vide('à compléter')}</div>
                <input className="w-full text-[13px] mb-1 bg-transparent outline-none border-0 p-0" value={champs.appel || ''} onChange={ev => modifier({ appel: ev.target.value })} placeholder="Madame, Monsieur," />
              </> : <>
                <div className={`relative mb-5 ${zone}`} style={{ background: '#EEF4FA', borderLeft: '2px solid #002855', padding: '18px 20px 16px' }} onClick={() => setReglages(true)}>
                  <span className="absolute left-[-2px] top-0 w-24" style={{ borderTop: '2px solid #002855' }} />
                  <div className="text-[9px] font-bold uppercase" style={{ letterSpacing: '.25em', color: '#0E7EC8' }}>{m === 'circulaire' && champs.numero ? `Circulaire n° ${champs.numero}` : LIB[m]}</div>
                  <div className="text-[26px] font-bold leading-tight my-1" style={{ color: '#002855' }}>{champs.objet || vide('Titre — à compléter')}</div>
                  <div className="text-[13px] text-slate-500">Institut Ilya Prigogine{champs.reference ? ` · réf. ${champs.reference}` : ''}{champs.date ? ` · ${dateLongue(champs.date)}` : ''}</div>
                </div>
                {m === 'note' ? fiche([['Destinataire', champs.destinataire], ['De', champs.de]]) : fiche([['Public', champs.public]])}
              </>}
              <div className="feuille-texte -mx-4"><EditeurTexte valeur={contenu} importer={false} barre={false} extensions={EXTENSIONS_FEUILLE} onEditeur={x => { editeur.current = x; setEd(x); }}
                onChange={h => { setContenu(h); sale.current = true; setEtat('à enregistrer'); setTrace(t => t + 1); }} /></div>
              {m === 'courrier' && <>
                <textarea rows={2} className="w-full text-[13px] mt-2 bg-transparent outline-none border-0 p-0 resize-none" value={champs.salutation || ''} onChange={ev => modifier({ salutation: ev.target.value })}
                  placeholder="Formule de salutation" data-reponses="ecrit.salutation" />
                <div className={`flex justify-end items-end gap-4 mt-6 ${zone}`} onClick={() => setReglages(true)}>
                  {champs.cachet && e.signature?.directeur && ident.cachet && <img src={ident.cachet} alt="" style={{ height: '26mm' }} />}
                  <div className="text-center text-[13px] min-w-[55mm]">
                    {champs.signature !== false && e.signature?.direction && e.signature?.image ? <img src={e.signature.image} alt="" className="mx-auto" style={{ height: '20mm', mixBlendMode: 'multiply' }} /> : <div style={{ height: '16mm' }} />}
                    <b>{e.signature?.signataire}</b>{e.signature?.qualite && <><br />{e.signature.qualite}</>}
                  </div>
                </div>
              </>}
              {champs.mention_ia && <div className="text-right text-[10px] text-slate-400 mt-8">Document préparé avec l’aide d’une intelligence artificielle (rédaction et mise en page), relu et validé par son auteur.</div>}
              {e.sorties?.length > 0 && (
                <div className="mt-10 pt-2 border-t border-slate-100 text-mention text-slate-400">Déjà sorti : {e.sorties.slice(0, 6).map(s => `${date(s.le)} ${({ pdf: 'PDF', docx: 'Word', envoi: 'envoyé', publie: 'publié', imprime: 'imprimé' })[s.sortie] || s.sortie}`).join(' · ')}</div>)}
            </div>
          </div>
        </div>
      )}
      {inserer && <InsererLucie onFermer={() => setInserer(false)} onInserer={b => { ed?.chain().focus().insertContent({ type: 'blocLucie', attrs: { bloc: JSON.stringify(b) } }).run(); setInserer(false); }} />}
      {reglages && e && <ReglagesEcrit modele={m} champs={champs} modifier={modifier} direction={!!e.peut_valider} premiere={premiere}
        onFermer={() => { setReglages(false); setPremiere(false); }} />}
      {envoi && (
        <EnvoiMailModal typeDoc="ecrit" sujet={envoi.titre} contenu={`${LIB[m]} — ${envoi.titre}`}
          pieces={Array.isArray(champs.destinataires) && champs.destinataires.length
            ? champs.destinataires.map(p => ({ html: envoi.html, nom_fichier: envoi.nom, destinataire: { nom: p.nom, email: p.email, ...(p.type && p.id ? { type: p.type, id: p.id } : {}) } }))
            : [{ html: envoi.html, nom_fichier: envoi.nom, destinataire: { ...envoi.dest, nom: envoi.dest?.nom || String(champs.public || '').split('\n')[0] || envoi.titre } }]}
          onEnvoye={() => { composer('envoi').catch(() => {}); }}
          onClose={() => setEnvoi(null)} />)}
    </Fenetre>
  );
}
