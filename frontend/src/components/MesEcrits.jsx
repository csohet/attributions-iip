// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) MES ÉCRITS — Documentation → Mes écrits : le personnel administratif rédige ses courriers, notes et circulaires
   dans Lucie. La liste de mes écrits, « Nouvel écrit » (Courrier · Note · Circulaire ·
   Procédure), puis une fenêtre : les champs à gauche, le texte au centre, la feuille telle qu'elle sortira à droite (composée
   par le serveur, au modèle Campus). Les sorties sont au bandeau : aperçu, PDF, Word, envoyer, publier. Le correcteur est celui
   du navigateur, en français (main.jsx) ; la grammaire viendra de LanguageTool installé sur le serveur. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconEye, IconFileTypePdf, IconFileTypeDocx, IconSend, IconBooks, IconTrash, IconCopy, IconPlus,
  IconMail, IconNote, IconSpeakerphone, IconListNumbers } from '@tabler/icons-react';
import { authHeaders, getUser } from '../lib/api.js';
import { Fenetre, OutilFenetre, Tableau, Th, Td, Tr, PastilleEtat, PageHeader } from './ui.jsx';
import EditeurTexte from './EditeurTexte.jsx';
import EnvoiMailModal from './EnvoiMailModal.jsx';
import { ouvrirApercu } from '../lib/apercu.js';
import { useEnregistrementAuto, heureCourte } from '../lib/enregistrementAuto.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { nomDuCompte } from '../lib/nom.js';

export const ROLES_ECRITS = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur', 'coordination', 'conseiller_qualite'];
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
];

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
  const [filtre, setFiltre] = useState('tous');
  const [q, setQ] = useState('');
  const [choix, setChoix] = useState(false);
  const [ouvert, setOuvert] = useState(null);
  const [erreur, setErreur] = useState(null);
  const charger = useCallback(() => json('/api/ecrits').then(setListe).catch(e => setErreur(e.message)), []);
  useEffect(() => { charger(); }, [charger]);
  useEffect(() => { if (nouveau) setChoix(true); }, [nouveau]);

  const vus = useMemo(() => (liste || []).filter(e => (filtre === 'tous' || (filtre === 'brouillons' ? e.statut === 'brouillon' : e.statut !== 'brouillon'))
    && (!q.trim() || `${e.titre} ${e.destinataire} ${e.reference}`.toLowerCase().includes(q.trim().toLowerCase()))), [liste, filtre, q]);

  async function creer(modele, depuis = null) {
    try { const j = await json('/api/ecrits', { method: 'POST', body: JSON.stringify({ modele, depuis }) }); setChoix(false); await charger(); setOuvert(j.id); }
    catch (e) { informer(`⚠ ${e.message}`); }
  }

  return (
    <div className="space-y-3">
      <PageHeader titre="Mes écrits" sous="Courriers, notes, circulaires et procédures, rédigés dans Lucie au modèle de l’Institut" />
      <div className="flex flex-nowrap items-center gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher un écrit…" className="controle w-64" data-reponses="non" />
        <div className="segments">
          {[['tous', 'Tous'], ['brouillons', 'Brouillons'], ['sortis', 'Sortis']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFiltre(k)}
              className={`px-3 py-1.5 text-sm ${filtre === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>))}
        </div>
        <span className="flex-1" />
        <button type="button" className="bouton bouton-fort controle" onClick={() => setChoix(true)}><IconPlus size={15} /> Nouvel écrit</button>
      </div>
      {erreur && <div className="text-second" style={{ color: 'var(--c-refuse)' }}>{erreur}</div>}
      <div className="carte overflow-hidden">
        <Tableau className="!border-0 !rounded-none">
          <thead><tr className="tab-entete"><Th>Écrit</Th><Th>Modèle</Th><Th>Destinataire</Th><Th>Modifié</Th><Th>État</Th></tr></thead>
          <tbody>
            {liste === null && <tr><Td colSpan={5} ton="secondaire">Chargement…</Td></tr>}
            {liste && !vus.length && <tr><Td colSpan={5} ton="secondaire">{liste.length ? 'Aucun écrit ne correspond.' : 'Aucun écrit pour l’instant : « Nouvel écrit » pour commencer.'}</Td></tr>}
            {vus.map(e => (
              <Tr key={e.id} className="cursor-pointer" onClick={() => setOuvert(e.id)}>
                <Td><b className="text-iip-blue">{e.titre || <span className="text-slate-400">(sans objet)</span>}</b>
                  <div className="text-second text-slate-500">{e.reference}{!e.mien && e.auteur_nom ? ` · ${nomDuCompte(e.auteur_nom, '')}` : ''}</div></Td>
                <Td>{LIB[e.modele] || e.modele}</Td>
                <Td className="max-w-[20rem] truncate">{String(e.destinataire || '').split('\n')[0]}</Td>
                <Td>{date(e.modifie_le)}</Td>
                <Td>{e.statut === 'publie' ? <PastilleEtat etat="disponible">Publié dans la Documentation</PastilleEtat>
                  : e.statut === 'produit' ? <PastilleEtat etat="reussi">Sorti · {date(e.derniere_sortie)}</PastilleEtat>
                  : <PastilleEtat etat="indisponible">Brouillon</PastilleEtat>}</Td>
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
      {ouvert && <EditeurEcrit id={ouvert} onFermer={() => { setOuvert(null); charger(); }} onDupliquer={(m, id) => { setOuvert(null); creer(m, id); }} />}
    </div>
  );
}

const CHAMPS = {
  courrier: [['objet', 'Objet'], ['destinataire', 'Destinataire et adresse', 4], ['lieu', 'Lieu'], ['date', 'Date', 'date'], ['reference', 'Référence'],
    ['appel', 'Formule d’appel'], ['salutation', 'Formule de salutation', 3], ['signataire', 'Signataire'], ['qualite', 'Qualité']],
  note: [['objet', 'Objet'], ['destinataire', 'Destinataire', 2], ['de', 'De'], ['date', 'Date', 'date'], ['reference', 'Référence']],
  circulaire: [['objet', 'Titre'], ['numero', 'Numéro'], ['public', 'Public visé'], ['date', 'Date', 'date'], ['reference', 'Référence']],
  procedure: [['objet', 'Titre'], ['public', 'Pour qui'], ['date', 'Date', 'date'], ['reference', 'Référence']],
};

function EditeurEcrit({ id, onFermer, onDupliquer }) {
  const u = getUser();
  const [e, setE] = useState(null);
  const [champs, setChamps] = useState({});
  const [contenu, setContenu] = useState('');
  const [etat, setEtat] = useState('');
  const [trace, setTrace] = useState(0);
  const [feuille, setFeuille] = useState('');
  const [envoi, setEnvoi] = useState(null);
  const [erreur, setErreur] = useState(null);
  const sale = useRef(false);
  const editeur = useRef(null);

  const composer = useCallback(async (sortie = null) => {
    const d = await json(`/api/ecrits/${id}/document`, { method: 'POST', body: JSON.stringify({ sortie }) });
    if (!sortie) setFeuille(d.html);
    return d;
  }, [id]);
  useEffect(() => {
    json(`/api/ecrits/${id}`).then(x => { setE(x); setChamps(x.champs || {}); setContenu(x.contenu || ''); composer(); })
      .catch(err => setErreur(err.message));
  }, [id, composer]);

  const modifier = patch => { setChamps(c => ({ ...c, ...patch })); sale.current = true; setEtat('à enregistrer'); setTrace(t => t + 1); };
  const enregistrer = useCallback(async () => {
    if (!sale.current) return;
    sale.current = false; setEtat('enregistrement…');
    try {
      await json(`/api/ecrits/${id}`, { method: 'PUT', body: JSON.stringify({ titre: champs.objet || '', champs, contenu }) });
      setEtat(`✓ Enregistré à ${heureCourte()}`); setErreur(null);
      composer().catch(() => {});
    } catch (err) { sale.current = true; setEtat(''); setErreur(err.message); }
  }, [id, champs, contenu, composer]);
  useEnregistrementAuto(trace, { pret: !!e, enregistrer, delai: 1200 });

  async function avant() { if (sale.current) await enregistrer(); }
  async function pdf() {
    await avant();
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
  async function envoyer() {
    await avant();
    const d = await composer();
    setEnvoi({ html: d.html, nom: d.nom, titre: d.titre });
  }
  async function publier() {
    await avant();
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
  const liste = CHAMPS[e?.modele] || [];
  return (
    <Fenetre titre={champs.objet || (e ? LIB[e.modele] : 'Écrit')} sous={e ? `${LIB[e.modele]} · ${champs.reference || ''}` : ''} large="ecran" hauteurFixe pleinCorps
      onFermer={async () => { await avant(); onFermer(); }}
      outils={e && <>
        <OutilFenetre Icone={IconEye} titre="Aperçu" onClick={apercu} />
        <OutilFenetre Icone={IconFileTypePdf} titre="Télécharger le PDF" onClick={pdf} />
        <OutilFenetre Icone={IconFileTypeDocx} titre="Télécharger en Word" onClick={word} />
        <OutilFenetre Icone={IconSend} titre="Envoyer par courriel" onClick={envoyer} />
        {direction && NATURE_DOC[e.modele] && !e.corpus_cle && <OutilFenetre Icone={IconBooks} titre="Publier dans la Documentation" onClick={publier} />}
        <OutilFenetre Icone={IconCopy} titre="Dupliquer (nouvelle référence)" onClick={async () => { await avant(); onDupliquer(e.modele, id); }} />
        <OutilFenetre Icone={IconTrash} titre="Retirer de la liste" onClick={retirer} />
      </>}
      pied={<div className="flex items-center gap-3 w-full min-w-0">
        <span className="text-second text-slate-500 min-w-0 flex-1">Soulignés rouges : le correcteur du navigateur, en français. La grammaire (LanguageTool, installé sur le serveur de l’école) viendra ensuite.</span>
        {erreur && <span className="text-second" style={{ color: 'var(--c-refuse)' }}>{erreur}</span>}
        <span className="text-second flex-none" style={{ color: etat.startsWith('✓') ? 'var(--c-reussi)' : undefined }}>{etat}</span>
      </div>}>
      {!e ? <div className="p-4 text-slate-500">{erreur || 'Chargement…'}</div> : (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_minmax(0,34rem)]">
          <div className="border-r border-slate-200 p-3 space-y-2 overflow-auto">
            {liste.map(([k, l, t]) => (
              <label key={k} className="block">
                <span className="text-second text-slate-500">{l}</span>
                {t === 'date' ? <input type="date" className="controle w-full" value={champs[k] || ''} onChange={ev => modifier({ [k]: ev.target.value })} />
                  : typeof t === 'number' ? <textarea rows={t} className="controle w-full !h-auto py-1.5" value={champs[k] || ''} onChange={ev => modifier({ [k]: ev.target.value })} data-reponses={`ecrit.${k}`} />
                  : <input className="controle w-full" value={champs[k] || ''} onChange={ev => modifier({ [k]: ev.target.value })} />}
              </label>))}
            {e.modele === 'courrier' && direction && <>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!champs.signature} onChange={ev => modifier({ signature: ev.target.checked })} /> Signature de la direction</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!champs.cachet} onChange={ev => modifier({ cachet: ev.target.checked })} /> Cachet de l’établissement</label>
            </>}
            <div className="pt-2 border-t border-slate-200">
              <div className="intertitre">Éléments Campus</div>
              <p className="text-mention text-slate-500 m-0 mb-1.5">Glissez-les dans le texte, ou touchez-les pour les poser au curseur.</p>
              <div className="grid grid-cols-2 gap-1.5">
                {ELEMENTS.map(el => (
                  <button key={el.cle} type="button" draggable
                    onDragStart={ev => { ev.dataTransfer.setData('text/html', el.html); ev.dataTransfer.setData('text/plain', el.libelle); ev.dataTransfer.effectAllowed = 'copy'; }}
                    onClick={() => editeur.current?.chain().focus().insertContent(el.html).run()}
                    className="text-left rounded-champ border border-slate-200 bg-white px-2 py-1.5 hover:border-iip-blue cursor-grab active:cursor-grabbing"
                    title={`${el.libelle} — glisser dans le texte ou toucher pour l’insérer`}>
                    <div className="text-second font-semibold text-iip-blue">{el.libelle}</div>
                    <div className="text-mention text-slate-500">{el.quoi}</div>
                  </button>))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!champs.mention_ia} onChange={ev => modifier({ mention_ia: ev.target.checked })} /> Mention « préparé avec l’aide d’une IA »</label>
            {e.sorties?.length > 0 && (
              <div className="pt-2 border-t border-slate-200">
                <div className="intertitre">Ce qui est sorti</div>
                {e.sorties.slice(0, 8).map(s => (
                  <div key={s.id} className="text-second text-slate-600">{date(s.le)} · {({ pdf: 'PDF', docx: 'Word', envoi: 'envoyé', publie: 'publié', imprime: 'imprimé' })[s.sortie] || s.sortie}{s.par_nom ? ` · ${nomDuCompte(s.par_nom, '')}` : ''}</div>))}
              </div>)}
          </div>
          <div className="min-w-0 overflow-auto p-3">
            <EditeurTexte valeur={contenu} importer={false} onEditeur={ed => { editeur.current = ed; }} onChange={h => { setContenu(h); sale.current = true; setEtat('à enregistrer'); setTrace(t => t + 1); }} />
          </div>
          <div className="hidden xl:block border-l border-slate-200 bg-slate-100 overflow-hidden">
            <iframe title="La feuille" srcDoc={feuille} className="border-0 bg-white origin-top-left"
              style={{ width: '210mm', height: '400%', transform: 'scale(0.62)', marginLeft: '0.8rem', marginTop: '0.8rem' }} />
          </div>
        </div>
      )}
      {envoi && (
        <EnvoiMailModal typeDoc="ecrit" sujet={envoi.titre} contenu={`${LIB[e.modele]} — ${envoi.titre}`}
          pieces={[{ html: envoi.html, nom_fichier: envoi.nom, destinataire: { nom: String(champs.destinataire || '').split('\n')[0] || envoi.titre } }]}
          onEnvoye={() => { composer('envoi').catch(() => {}); }}
          onClose={() => setEnvoi(null)} />)}
    </Fenetre>
  );
}
