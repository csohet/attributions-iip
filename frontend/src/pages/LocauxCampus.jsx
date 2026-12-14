// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES LOCAUX DU CAMPUS — un outil à part, comme les microcertifications : un axe dans la barre du haut (direction, secrétariat),
 * et une porte par lien et code pour l'ASBL et la HELB (`/salles/<jeton>`). Le module, son rail et ses quatre parties : `components/OutilLocaux.jsx`.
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
<<<<<<< Updated upstream
  const [etape, setEtape] = useState('libre');   // l'outil s'ouvre sur ce qui est libre ; sans période, sur la période
=======
  const [etape, setEtape] = useState('locaux');
  const [mode, setMode] = useState('consulter');   // Consulter d'abord ; Préparer l'horaire = les étapes
>>>>>>> Stashed changes
  const [erreur, setErreur] = useState(null);

  // Sans période gardée (ou retirée), la plus récente.
  useEffect(() => {
    fetch('/api/simulateur-salles', { headers: authHeaders() }).then(r => r.json()).then(l => {
      if (!Array.isArray(l) || !l.length) { setSim(null); setEtape('periode'); return; }   // sans horaire déposé, l'outil s'ouvre quand même sur les locaux
      if (!sim || !l.some(x => x.id === sim)) { setSim(l[0].id); setEtape('libre'); }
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
        <h1 className="titre-ecran">Locaux du campus</h1>
        {ouverte && <span className="text-second text-slate-500">{ouverte.nom}</span>}
<<<<<<< Updated upstream
        <BulleAide titre="Locaux du campus">L’horaire des locaux de tout le campus (IIP, HELB, ASBL), à côté d’Hyperplanning qui reste la source. Quatre parties dans le rail : la Configuration (la période, les sections, les salles, les pertes, les accès), l’Horaire (besoins, contrôler, placer, retoucher, valider), les Locaux et les Statistiques.</BulleAide>
      </div>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      <OutilLocaux key={sim || 'aucune'} simulationId={sim} donnees={ouverte?.donnees} onDonnees={d => setOuverte(o => (o ? { ...o, donnees: d } : o))}
        etape={etape} setEtape={setEtape}
        etapePeriode={<SallesCampus choisir={id => { setSim(id); setEtape('periode'); }} choisie={sim} />} />
=======
        <button type="button" className="bouton controle ml-auto" onClick={() => { setMode('preparer'); setEtape('periode'); setTimeout(() => document.getElementById('les-periodes')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }}
          title="Le lien secret à envoyer : lecture (HELB, un ami) ou écriture (ASBL), dans le menu « Plus » de la période">Donner un accès</button>
        <BulleAide titre="Locaux du campus">L’horaire des locaux de tout le campus (IIP, HELB, ASBL), à côté d’Hyperplanning qui reste la source. « Consulter » montre ce qui est libre, l’horaire d’une classe, l’agenda d’une salle et les bâtiments. « Préparer l’horaire » suit les étapes : la période (l’export déposé), les locaux, les cours et leurs besoins, le contrôle, la proposition, les retouches, la validation et le fichier des changements pour Hyperplanning.{'\n\n'}L’ASBL travaille par son lien (Étape 1 → « Plus » → « Créer le lien de l’ASBL ») ; la HELB lit et commente par le sien.</BulleAide>
      </div>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      <OutilLocaux key={sim || 'aucune'} simulationId={sim} donnees={ouverte?.donnees} onDonnees={d => setOuverte(o => (o ? { ...o, donnees: d } : o))}
        etape={etape} setEtape={setEtape} mode={mode} setMode={setMode}
        etapePeriode={<SallesCampus choisir={id => { setSim(id); setEtape('locaux'); }} choisie={sim} />} />
>>>>>>> Stashed changes
    </div>
  );
}
