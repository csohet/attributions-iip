// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LE QUESTIONNAIRE DE FIN D'UE, CÔTÉ ÉTUDIANT (3.5.830, maquette validée) : quelques questions, des boutons de 1 à 5 assez
   grands pour le doigt, une réponse libre. Anonyme : le portail note que l'étudiant a répondu, Lucie ne reçoit que les réponses. */
import { useState } from 'react';
import FenetreEspace from '../components/FenetreEspace.jsx';

const jourFr = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

export default function Questionnaire({ q, appel, onFermer, onFini }) {
  const [rep, setRep] = useState({});
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const envoyer = async () => {
    setEnCours(true); setErreur(null);
    try { await appel('POST', '/questionnaires/repondre', { cle: q.cle, reponses: rep }); onFini(); }
    catch (e) { setErreur(e.message); setEnCours(false); }
  };
  const n = Object.keys(rep).length;
  return (
    <FenetreEspace titre={`${q.titre} — UE ${q.ue_num}`} onFermer={onFermer}
      sous={`${q.ue_nom} · anonyme · ouvert jusqu’au ${jourFr(q.ferme_le)}`}
      pied={<>
        <span className="flex-1 min-w-0 text-second text-slate-500">Vos réponses arrivent sans votre nom : l’école sait seulement que vous avez répondu.</span>
        <button className="bouton" onClick={onFermer}>Plus tard</button>
        <button className="bouton bouton-confirmer" disabled={!n || enCours} onClick={envoyer}>Envoyer</button>
      </>}>
      <div className="space-y-4">
        {erreur && <div className="bloc-etat px-3 py-2" data-etat="corriger">{erreur}</div>}
        <p className="text-second text-slate-500">1 = pas du tout d’accord · 5 = tout à fait d’accord. Une question sans réponse est permise.</p>
        {(q.questions || []).map(x => (
          <div key={x.id} className="space-y-1.5">
            <div>{x.texte}</div>
            {x.type === 'echelle' ? (
              <div className="flex gap-2" role="radiogroup" aria-label={x.texte}>
                {[1, 2, 3, 4, 5].map(v => (
                  <button key={v} type="button" role="radio" aria-checked={rep[x.id] === v}
                    onClick={() => setRep(r => ({ ...r, [x.id]: v }))}
                    className="flex-1 min-h-[44px] rounded-champ border text-base font-semibold"
                    style={rep[x.id] === v ? { background: 'var(--c-principal)', color: '#fff', borderColor: 'var(--c-principal)' } : { background: '#fff', borderColor: 'var(--c-filet)' }}>{v}</button>))}
              </div>
            ) : (
              <textarea className="controle w-full !h-auto min-h-[6rem] py-2" data-reponses="non" maxLength={2000} value={rep[x.id] || ''}
                onChange={e => setRep(r => { const n2 = { ...r }; if (e.target.value) n2[x.id] = e.target.value; else delete n2[x.id]; return n2; })} />
            )}
          </div>))}
      </div>
    </FenetreEspace>
  );
}
