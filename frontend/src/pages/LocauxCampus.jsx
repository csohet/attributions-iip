// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES LOCAUX DU CAMPUS — un outil à part, comme les microcertifications : un axe dans la barre du haut (direction, secrétariat),
 * et une porte par lien et code pour l'ASBL et la HELB (`/salles/<jeton>`). Les étapes : `components/OutilLocaux.jsx`.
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
  const [etape, setEtape] = useState('locaux');
  const [erreur, setErreur] = useState(null);

  // Sans période gardée (ou retirée), la plus récente.
  useEffect(() => {
    fetch('/api/simulateur-salles', { headers: authHeaders() }).then(r => r.json()).then(l => {
      if (!Array.isArray(l) || !l.length) { setSim(null); return; }   // sans horaire déposé, l'outil s'ouvre quand même sur les locaux
      if (!sim || !l.some(x => x.id === sim)) { setSim(l[0].id); setEtape('locaux'); }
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
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="titre-ecran">Locaux du campus</h1>
        {ouverte && <span className="text-second text-slate-500">{ouverte.nom}</span>}
        <button type="button" className="bouton controle ml-auto" onClick={() => { setEtape('periode'); setTimeout(() => document.getElementById('les-periodes')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }}
          title="Le lien secret à envoyer : lecture (HELB, un ami) ou écriture (ASBL), dans le menu « Plus » de la période">Donner un accès</button>
        <BulleAide titre="Locaux du campus">L’horaire des locaux de tout le campus (IIP, HELB, ASBL), à côté d’Hyperplanning qui reste la source. On suit les étapes : la période (l’export déposé), les locaux, les cours et leurs besoins, le contrôle, la proposition, les retouches, la validation et le fichier des changements pour Hyperplanning.{'\n\n'}L’ASBL travaille par son lien (Étape 1 → « Plus » → « Créer le lien de l’ASBL ») ; la HELB lit et commente par le sien.</BulleAide>
      </div>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      <OutilLocaux key={sim || 'aucune'} simulationId={sim} donnees={ouverte?.donnees} onDonnees={d => setOuverte(o => (o ? { ...o, donnees: d } : o))}
        etape={etape} setEtape={setEtape}
        etapePeriode={<SallesCampus choisir={id => { setSim(id); setEtape('locaux'); }} choisie={sim} />} />
    </div>
  );
}
