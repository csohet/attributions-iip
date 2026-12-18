// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES LOCAUX DU CAMPUS — un outil à part, comme les microcertifications : un axe dans la barre du haut (direction, secrétariat),
 * et une porte par lien et code pour l'ASBL et la HELB (`/salles/<jeton>`). Le module, son entrée et ses quatre espaces : `components/OutilLocaux.jsx`.
 * La période choisie se garde sur l'appareil.
 */
import { useEffect, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { BulleAide, Encadre } from '../components/ui.jsx';
import SallesCampus from '../components/SallesCampus.jsx';
import OutilLocaux from '../components/OutilLocaux.jsx';

const CLE = 'locaux.periode';

export default function LocauxCampus() {
  const [sim, setSim] = useState(() => { try { return Number(localStorage.getItem(CLE)) || null; } catch { return null; } });
  const [ouverte, setOuverte] = useState(null);   // { id, nom, donnees }
  const [etape, setEtape] = useState('accueil');   // l'outil s'ouvre sur « Où en est la période » ; sans période, sur la période
  const [erreur, setErreur] = useState(null);
  const [titreVue, setTitreVue] = useState(null);

  // Sans période gardée (ou retirée), la plus récente.
  useEffect(() => {
    fetch('/api/simulateur-salles', { headers: authHeaders() }).then(r => r.json()).then(l => {
      if (!Array.isArray(l) || !l.length) { setSim(null); setEtape('periode'); return; }   // sans horaire déposé, l'outil s'ouvre quand même sur les locaux
      if (!sim || !l.some(x => x.id === sim)) { setSim(l[0].id); setEtape('accueil'); }
    }).catch(() => {});
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sim) { setOuverte(null); return; }
    try { localStorage.setItem(CLE, String(sim)); } catch { /* sans stockage */ }
    setOuverte(null); setErreur(null);
    fetch(`/api/simulateur-salles/${sim}`, { headers: authHeaders() }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Période introuvable.'); setOuverte({ id: sim, ...j }); })
      .catch(e => setErreur(e.message));
  }, [sim]);

  return (
    /* LE RAIL EST CELUI DU MODULE (`OutilLocaux`) : la page lui laisse sa gouttière, comme un axe. */
    <div className="gouttiere-rail cadre-page p-4 space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="titre-ecran">Horaires et logistique</h1>
        {ouverte && <span className="text-second text-slate-500">{ouverte.nom}</span>}
        <BulleAide titre="Horaires et logistique">L’horaire des locaux de tout le campus (IIP, HELB, ASBL), à côté d’Hyperplanning qui reste la source. Le module s’ouvre sur « Où en est la période » : l’état de l’horaire, de la session d’examens et des locaux, ce qui reste à faire, les alertes. Puis quatre espaces : 1 Préparer (une fois par période), 2 L’horaire des cours, 3 Les examens, 4 Regarder (le campus maintenant, les statistiques).</BulleAide>
        {titreVue && <span className="intertitre !m-0">{titreVue}</span>}
      </div>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      <OutilLocaux key={sim || 'aucune'} simulationId={sim} donnees={ouverte?.donnees} onDonnees={d => setOuverte(o => (o ? { ...o, donnees: d } : o))}
        etape={etape} setEtape={setEtape} onTitreVue={setTitreVue}
        etapePeriode={<SallesCampus choisir={id => { setSim(id); setEtape('periode'); }} choisie={sim} />} />
    </div>
  );
}
