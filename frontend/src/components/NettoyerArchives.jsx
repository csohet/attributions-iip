// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES ARCHIVÉS SONT PARTIS (3.5.270, Charles : « s'ils n'ont pas de PAE, ils n'ont pas été là ; ils sont partis s'ils sont
   archivés »). Pour la direction : les archivés et sortis qui gardent des unités sans résultat dans l'année de travail ou les
   suivantes — d'avant l'archivage qui retire d'office. Simulation, puis retrait par la porte du PAE ; ce qui porte une note ou un
   report reste et se nomme. Serveur : /api/etudiants/statut/archives-inscrits|nettoyer-archives. */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authHeaders } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';
import { TuileEtat, Fenetre } from './ui.jsx';

export default function NettoyerArchives({ onFait }) {
  const naviguer = useNavigate();
  const [d, setD] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const lire = () => fetch('/api/etudiants/statut/archives-inscrits', { headers: authHeaders() })
    .then(r => (r.ok ? r.json() : null)).then(setD).catch(() => setD(null));
  useEffect(() => { lire(); }, []);
  if (!d?.etudiants) return null;
  const appel = simulation => fetch('/api/etudiants/statut/nettoyer-archives', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ simulation }) }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Refusé.'); return j; });
  /* PAS PARTI (3.5.713) : une réorientation enregistrée comme une sortie se répare ici, sans toucher à ses unités. */
  async function reintegrer(e) {
    if (!(await demander(`${String(e.nom || '').toUpperCase()} ${e.prenom || ''} n'est pas parti(e) ?\n\nLa marque « ${e.statut === 'archive' ? 'archivé' : 'sorti'} » est retirée ; ses unités restent à son programme.`))) return;
    const r = await fetch('/api/etudiants/statut', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [e.id], statut: null }) });
    if (!r.ok) { informer((await r.json().catch(() => ({}))).error || 'Refusé.'); return; }
    lire(); onFait?.();
  }
  async function retirer() {
    setEnCours(true);
    try {
      const s = await appel(true);
      const garde = s.conservees?.length ? `\n\n${s.conservees.length} unité(s) portant une note ou un report restent (${s.conservees.slice(0, 5).map(c => `${c.nom} UE ${c.ue_num}`).join(', ')}${s.conservees.length > 5 ? '…' : ''}).` : '';
      if (!(await demander({ titre: 'Retirer les unités des étudiants partis', message: `${s.ues} unité(s) sans résultat seront retirées du programme de ${s.etudiants} étudiant(s) archivé(s) ou sorti(s), en ${d.annee} et après. Leurs résultats et leur parcours restent.${garde}`, confirmer: 'Retirer' }))) return;
      const f = await appel(false);
      informer(`✓ ${f.ues} unité(s) retirée(s) du programme de ${f.etudiants} étudiant(s).`);
      lire(); onFait?.();
    } catch (e) { informer(e.message); } finally { setEnCours(false); }
  }
  /* 3.5.986 — UNE TUILE OCRE COMPACTE, CLIQUABLE (Charles, 4 décembre 2026 : « "à nettoyer" devient une tuile ocre ») : le
     bandeau rouge au-dessus de la liste devient un chiffre ; le détail et le geste s'ouvrent dans une fenêtre. */
  return (<>
    <TuileEtat etat="surveiller" taille="compacte" valeur={d.etudiants} className="self-start"
      libelle={`parti(s) gardent des unités en ${d.annee}`} title="Archivés ou sortis qui gardent des unités sans résultat : ouvrir"
      onClick={() => setOuvert(true)} />
    {ouvert && (
      <Fenetre titre="Étudiants partis qui gardent des unités" onFermer={() => setOuvert(false)} large="moyenne"
        pied={<>
          <button type="button" className="bouton" onClick={() => setOuvert(false)}>Fermer</button>
          <button type="button" className="bouton bouton-fort" disabled={enCours} onClick={retirer}>{enCours ? 'Calcul…' : 'Retirer leurs unités…'}</button>
        </>}>
        <p className="text-sm"><b>{d.etudiants} étudiant(s) archivé(s) ou sorti(s)</b> gardent {d.inscriptions} unité(s) sans résultat en {d.annee} :
          ils paraissent dans les groupes et les listes de l’année alors qu’ils sont partis.</p>
        {/* QUI (3.5.706, Charles : « je ne sais pas voir de suite quels étudiants ») : chacun, un clic ouvre sa fiche. */}
        {!!d.liste?.length && (
          <ul className="mt-3 space-y-1 text-sm">{d.liste.map(e => (
            <li key={e.id}><a href={`/etudiants?id=${e.id}`} className="underline font-medium" onClick={ev => { ev.preventDefault(); setOuvert(false); naviguer(`/etudiants?id=${e.id}`); }}>{String(e.nom || '').toUpperCase()} {e.prenom}</a>
              <span className="text-slate-500"> ({e.statut === 'archive' ? 'archivé' : 'sorti'} — UE {e.ues})</span>
              {' '}<button type="button" className="underline text-second" title="Il n'est pas parti (par exemple : changement de section) : retirer la marque, ses unités restent"
                onClick={() => reintegrer(e)}>pas parti : réintégrer</button></li>))}</ul>)}
      </Fenetre>)}
  </>);
}
