// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* COMMUNIQUER — « Qu'est-ce qui part de l'école, et vers qui ? »
   Un seul endroit pour ce qui part : messages au tableau de bord du personnel, messages à l'espace des étudiants, courriers,
   notes, circulaires et procédures (Mes écrits) ; ce qui est parti, avec qui l'a lu ; le carnet d'adresses ; les courriels et
   rappels automatiques. Chaque rubrique est l'écran qui existait déjà, rangé ici. */
import { Suspense, lazy, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IconPencil, IconInbox, IconFileText, IconAddressBook, IconMailCog, IconSpeakerphone, IconUsers, IconSchool } from '@tabler/icons-react';
import Axe from '../components/Axe.jsx';
import { ICONE_AXE } from '../lib/iconesAxes.js';
import { authHeaders, getUser } from '../lib/api.js';
import { PastilleEtat, ListeEtats, LigneEtat } from '../components/ui.jsx';
import MesEcrits, { ChoixDestinataire } from '../components/MesEcrits.jsx';

const Communication = lazy(() => import('./Communication.jsx'));
const MessagesEtudiants = lazy(() => import('../components/MessagesEtudiants.jsx'));
const ConfigCourriels = lazy(() => import('../components/ConfigCourriels.jsx'));

const PERSONNEL = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur', 'coordination'];
const ETUDIANTS = ['admin', 'directeur', 'directeur_adjoint', 'secretariat', 'editeur', 'coordination'];
const DIRECTION = ['admin', 'directeur', 'directeur_adjoint'];

const aller = cle => window.dispatchEvent(new CustomEvent('lucie-onglet', { detail: cle }));
const jour = s => (s ? new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z')).toLocaleDateString('fr-BE') : '');
const SORTE = { personnel: ['Au personnel', IconUsers], etudiants: ['Aux étudiants', IconSchool], ecrit: ['Écrit', IconFileText] };
const SORTIE = { pdf: 'PDF', docx: 'Word', envoi: 'envoyé', publie: 'publié', imprime: 'imprimé' };

function useParti() {
  const [l, setL] = useState(null);
  useEffect(() => {
    fetch('/api/ecrits/parti', { headers: authHeaders() }).then(r => (r.ok ? r.json() : [])).then(x => setL(Array.isArray(x) ? x : [])).catch(() => setL([]));
  }, []);
  return l;
}

function LignesParti({ liste, max }) {
  if (liste === null) return <p className="text-second text-slate-500">Chargement…</p>;
  if (!liste.length) return <p className="text-second text-slate-500">Rien n’est encore parti.</p>;
  return (
    <ListeEtats>
      {liste.slice(0, max || liste.length).map((x, k) => {
        const [lib, Icone] = SORTE[x.sorte] || ['', IconFileText];
        const lu = x.sorte !== 'ecrit' && x.n ? `${x.lus}/${x.n} lus` : null;
        return (
          <LigneEtat key={`${x.sorte}${x.id}${k}`} etat={x.sorte === 'ecrit' ? 'surveiller' : x.sorte === 'etudiants' ? 'faveur' : 'disponible'}
            titre={<span className="inline-flex items-center gap-1.5"><Icone size={14} className="text-slate-400" />{x.titre || '(sans objet)'}</span>}
            sous={[lib, x.reference, x.cible, x.auteur].filter(Boolean).join(' · ')}
            droite={<span className="text-second text-slate-500 whitespace-nowrap">
              {lu && <PastilleEtat etat={x.lus === x.n ? 'reussi' : 'disponible'}>{lu}</PastilleEtat>}
              {x.sorte === 'ecrit' && <PastilleEtat etat="neutre">{SORTIE[x.sortie] || x.sortie}</PastilleEtat>} {jour(x.le)}</span>}
            onClick={x.sorte === 'ecrit' ? () => aller('ecrits') : x.sorte === 'personnel' ? () => aller('personnel') : undefined} />);
      })}
    </ListeEtats>
  );
}

function Ecrire({ onEtudiants, onEcrit }) {
  const role = getUser()?.role;
  const parti = useParti();
  const Tuile = ({ titre, quoi, Icone, onClick }) => (
    <button type="button" onClick={onClick}
      className="text-left carte p-4 hover:border-iip-blue transition-colors" style={{ borderLeft: '4px solid var(--c-principal)' }}>
      <div className="flex items-center gap-2 text-iip-blue font-semibold"><Icone size={18} />{titre}</div>
      <div className="text-second text-slate-500 mt-1">{quoi}</div>
    </button>);
  return (
    <div className="space-y-5">
      <div>
        <h2 className="titre-ecran mb-1 flex items-center gap-2"><IconSpeakerphone size={20} /> Écrire — à qui ?</h2>
        <p className="text-second text-slate-500 m-0">Ce qui part de l’école passe par ici ; tout reste dans Lucie et se retrouve dans « Ce qui est parti ».</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {PERSONNEL.includes(role) && <Tuile titre="Au personnel" Icone={IconUsers} onClick={() => aller('personnel')}
          quoi="Un message au tableau de bord : tout le personnel, une section, les enseignants d’une UE… copie par courriel au choix, ✓ quand c’est lu." />}
        {ETUDIANTS.includes(role) && <Tuile titre="Aux étudiants" Icone={IconSchool} onClick={onEtudiants}
          quoi="Un message dans leur espace : une section, une UE, des étudiants choisis ; documents joints, accusé de réception." />}
        <Tuile titre="Un courrier, une note…" Icone={IconFileText} onClick={onEcrit}
          quoi="Courrier, note, circulaire ou procédure au modèle de l’Institut ; PDF, Word, envoi, publication." />
      </div>
      <div>
        <div className="flex items-center gap-2 mb-2"><div className="intertitre m-0">Ce qui est parti récemment</div><span className="flex-1" />
          <button type="button" className="bouton" onClick={() => aller('parti')}>Tout voir</button></div>
        <LignesParti liste={parti} max={8} />
      </div>
    </div>
  );
}

function Parti() {
  const parti = useParti();
  const [sorte, setSorte] = useState('');
  const vus = (parti || []).filter(x => !sorte || x.sorte === sorte);
  return (
    <div className="space-y-3">
      <div className="flex flex-nowrap items-center gap-2">
        <h2 className="titre-ecran m-0 flex items-center gap-2"><IconInbox size={20} /> Ce qui est parti</h2><span className="flex-1" />
        <div className="segments">{[['', 'Tout'], ['personnel', 'Au personnel'], ['etudiants', 'Aux étudiants'], ['ecrit', 'Écrits']].map(([v, l]) => (
          <button key={l} type="button" onClick={() => setSorte(v)} className={`px-3 py-1.5 text-sm ${sorte === v ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>))}</div>
      </div>
      <p className="text-second text-slate-500 m-0">Chacun voit ce qu’il a envoyé ; la direction voit tout. Le détail d’un message (qui l’a lu, qui a répondu) s’ouvre dans sa rubrique.</p>
      <LignesParti liste={parti === null ? null : vus} />
    </div>
  );
}

export default function Communiquer() {
  const [params] = useSearchParams();
  const role = getUser()?.role;
  const [etudiants, setEtudiants] = useState(false);
  const [nouvelEcrit, setNouvelEcrit] = useState(0);
  const attente = <div className="p-6 text-sm text-slate-400">Chargement…</div>;
  return (
    <>
      <Axe titre="Communication" icone={ICONE_AXE.communiquer} question="« Qu’est-ce qui part de l’école, et vers qui ? »"
        ongletInitial={params.get('onglet') || undefined}
        ordreRail={[['ecrire', 'parti', 'ecrits'], ['personnel', 'carnet'], ['courriels']]}
        onglets={[
          { key: 'ecrire', label: 'Écrire', icone: IconPencil,
            rendu: <Ecrire onEtudiants={() => setEtudiants(true)} onEcrit={() => { setNouvelEcrit(n => n + 1); aller('ecrits'); }} /> },
          { key: 'parti', label: 'Ce qui est parti', icone: IconInbox, rendu: <Parti /> },
          { key: 'ecrits', label: 'Mes écrits', icone: IconFileText, rendu: <MesEcrits nouveau={nouvelEcrit} /> },
          { key: 'personnel', label: 'Au personnel (et ménage)', icone: IconUsers, roles: PERSONNEL,
            rendu: <Suspense fallback={attente}><Communication /></Suspense> },
          { key: 'carnet', label: 'Carnet et publics', icone: IconAddressBook,
            rendu: <div className="space-y-3 max-w-3xl"><h2 className="titre-ecran m-0 flex items-center gap-2"><IconAddressBook size={20} /> Mon carnet d’adresses</h2>
              <p className="text-second text-slate-500 m-0">Vos contacts, ajoutés à la main ou importés d’Outlook ; ils se proposent dans « Pour qui » de Mes écrits.</p>
              <ChoixDestinataire gestion /></div> },
          { key: 'courriels', label: 'Courriels et rappels', icone: IconMailCog, roles: DIRECTION,
            rendu: <Suspense fallback={attente}><ConfigCourriels /></Suspense> },
        ]}
      />
      {etudiants && <Suspense fallback={null}><MessagesEtudiants onFermer={() => setEtudiants(false)} /></Suspense>}
    </>
  );
}
