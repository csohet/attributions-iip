// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/**
 * LES TÂCHES RÉPÉTÉES (3.5.977, Charles, 3 décembre 2026 : « des rappels automatiques à des moments réguliers — vérifier l'horaire ;
 * le membre du personnel DOIT cocher que c'est fait »). Suivi d'équipe → rail → Tâches répétées : chaque série, son rythme, qui en
 * répond, la prochaine date, ses dernières occurrences (cochée en vert, en retard en rouge), et « Arrêter ». Une série se crée dans
 * « Confier une tâche » (Répéter). Données : GET /api/reunions/taches/series.
 */
import { useEffect, useState } from 'react';
import { IconRepeat, IconPlayerStop } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { Fenetre, ListeEtats, LigneEtat, PastilleEtat } from './ui.jsx';
import { demander, informer } from '../lib/dialogue.jsx';

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const RANG = { 1: 'premier', 2: 'deuxième', 3: 'troisième', 4: 'quatrième', '-1': 'dernier' };
const date = iso => (iso ? iso.split('-').reverse().join('/') : '—');
function quand(s) {
  if (s.rythme === 'semaine') return `Chaque ${JOURS[s.jour_semaine - 1]}`;
  if (s.rythme === 'quinzaine') return `Un ${JOURS[s.jour_semaine - 1]} sur deux`;
  if (s.rythme === 'mois_jour') return `Le ${s.jour_mois} de chaque mois`;
  if (s.rythme === 'mois_rang') return `Le ${RANG[s.rang] || s.rang} ${JOURS[s.jour_semaine - 1]} du mois`;
  return 'Chaque jour ouvrable';
}

export default function TachesRepetees({ onFermer, onConfier }) {
  const [D, setD] = useState(null);
  const charger = () => fetch('/api/reunions/taches/series', { headers: authHeaders() }).then(r => r.json()).then(setD).catch(() => setD({ series: [] }));
  useEffect(() => { charger(); }, []);
  async function arreter(s) {
    if (!(await demander({ titre: `Arrêter « ${s.titre} » ?`, message: 'Plus aucune occurrence ne naîtra. Celles déjà données restent à cocher.', confirmer: 'Arrêter' }))) return;
    const r = await fetch(`/api/reunions/taches/series/${s.id}/arreter`, { method: 'POST', headers: authHeaders() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { await informer(j.error || `Erreur ${r.status}`); return; }
    charger();
  }
  const series = D?.series || [];
  return (
    <Fenetre icone={IconRepeat} large="grande" titre="Tâches répétées" sous="Ce qui revient à date fixe, et doit être coché à chaque fois" onFermer={onFermer}
      pied={<>{onConfier && <button type="button" className="bouton bouton-fort" onClick={onConfier}>Confier une tâche répétée</button>}
        <button type="button" className="bouton ml-auto" onClick={onFermer}>Fermer</button></>}>
      {!D ? <p className="text-second text-slate-500">Chargement…</p>
        : !series.length ? <p className="text-second text-slate-500">Aucune tâche répétée. « Confier une tâche » → Répéter.</p>
        : <ListeEtats>{series.map(s => (
          <LigneEtat key={s.id} etat={!s.actif ? 'indisponible' : s.en_retard ? 'corriger' : 'disponible'}
            titre={`${s.titre}${s.actif ? '' : ' — arrêtée'}`}
            sous={`${quand(s)} · ${s.noms.join(', ') || '—'}${s.actif && s.prochaine ? ` · prochaine le ${date(s.prochaine)}` : ''}${s.fin ? ` · jusqu’au ${date(s.fin)}` : ''}`}
            meta={s.occurrences.length > 0 ? [...s.occurrences].reverse().map(o => {
              const fait = o.statut === 'fait', retard = !fait && o.statut !== 'abandonnee' && o.echeance < new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' }).slice(0, 10);
              return <PastilleEtat key={o.id} etat={fait ? 'reussi' : retard ? 'corriger' : 'neutre'} title={fait ? `Cochée le ${date(o.fait_le)} par ${o.fait_par || '—'}` : retard ? 'Pas cochée' : 'À faire'}>{date(o.echeance).slice(0, 5)}</PastilleEtat>; }) : null}
            droite={s.actif ? <button type="button" className="bouton inline-flex items-center gap-1" onClick={() => arreter(s)}><IconPlayerStop size={14} /> Arrêter</button> : null} />))}
        </ListeEtats>}
    </Fenetre>);
}
