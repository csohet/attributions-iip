// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/* LA VISITE DES COPIES SUR CRÉNEAUX (3.5.861, Charles : « une plage horaire, un message ; les étudiants s'inscrivent »). Mes cours →
   un cours → « Visite des copies » (aussi dans l'espace enseignant, par le relais). Poser une plage (date, de, à, durée, places, lieu,
   message), voir les créneaux et qui s'y est inscrit, ouvrir les inscriptions et prévenir les étudiants en échec (puis, au besoin, tous),
   inscrire un étudiant à sa place. Serveur : routes/visitesCopies.js. */
import { useEffect, useState } from 'react';
import { IconCalendarPlus, IconCloudUpload, IconCloudCheck, IconTrash, IconX } from '@tabler/icons-react';
import { EnteteCarte, PastilleEtat } from './ui.jsx';
import { authHeaders } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';

const fr = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
async function appel(chemin, opts = {}) {
  const r = await fetch(`/api/visites-copies${chemin}`, { ...opts, headers: { ...authHeaders(), 'Content-Type': 'application/json' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}
const VIDE = { date: new Date().toLocaleDateString('sv-SE'), debut: '13:00', fin: '15:00', duree_min: 10, places: 1, lieu: '', message: '' };

export default function VisitesCopies({ coursCode, annee, session = 1 }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);       // la plage en édition
  const [erreur, setErreur] = useState(null);
  const charger = () => appel(`/cours/${encodeURIComponent(coursCode)}?annee=${encodeURIComponent(annee)}&session=${session}`).then(setD).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, [coursCode, annee, session]); // eslint-disable-line react-hooks/exhaustive-deps
  const faire = async (fn) => { setErreur(null); try { await fn(); await charger(); } catch (e) { setErreur(e.message); } };
  if (!d) return <p className="text-second text-slate-500">{erreur || 'Chargement…'}</p>;
  const nEchec = d.etudiants.filter(e => e.echec).length;
  const champ = (k, l, props = {}) => (
    <label className="text-second block">{l}
      <input className="controle w-full" value={f[k] ?? ''} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} {...props} /></label>);
  return (
    <div className="space-y-4">
      {erreur && <p className="text-second" style={{ color: 'var(--c-refuse)' }}>{erreur}</p>}
      <p className="text-second text-slate-500 m-0">{d.etudiants.length} étudiant(s) dans ce cours, dont {nEchec} en échec — prioritaires : ils sont prévenus en premier ; tous peuvent s’inscrire.</p>
      {!f && <button type="button" className="bouton bouton-fort inline-flex items-center gap-1.5" onClick={() => setF({ ...VIDE })}><IconCalendarPlus size={15} /> Poser une plage de visite</button>}
      {f && (
        <section className="carte overflow-hidden">
          <EnteteCarte titre={f.id ? 'Modifier la plage' : 'Une plage de visite'} sous="Lucie la découpe en créneaux ; chaque étudiant en réserve un." />
          <div className="p-3 grid grid-cols-2 md:grid-cols-4 gap-3">
            {champ('date', 'Date', { type: 'date' })}{champ('debut', 'De', { type: 'time' })}{champ('fin', 'À', { type: 'time' })}
            {champ('duree_min', 'Minutes par étudiant', { type: 'number', min: 5, max: 120 })}
            {champ('places', 'Étudiants par créneau', { type: 'number', min: 1, max: 20 })}
            <div className="md:col-span-3">{champ('lieu', 'Local ou lieu')}</div>
            <label className="text-second block col-span-2 md:col-span-4">Message aux étudiants
              <textarea className="controle w-full h-20" value={f.message || ''} onChange={e => setF(x => ({ ...x, message: e.target.value }))}
                placeholder="Ce qu’il faut apporter, où se présenter…" /></label>
            <div className="col-span-2 md:col-span-4 flex gap-2">
              <button type="button" className="bouton bouton-fort" onClick={() => faire(async () => {
                await appel(f.id ? `/plage/${f.id}` : `/cours/${encodeURIComponent(coursCode)}/plage`, { method: f.id ? 'PUT' : 'POST', body: JSON.stringify({ ...f, annee, session }) });
                setF(null);
              })}>Enregistrer</button>
              <button type="button" className="bouton" onClick={() => setF(null)}>Annuler</button>
            </div>
          </div>
        </section>)}
      {d.plages.map(p => {
        const inscrits = new Map(p.reservations.map(r => [r.etudiant_id, r]));
        const sans = d.etudiants.filter(e => !inscrits.has(e.id));
        return (
          <section key={p.id} className="carte overflow-hidden">
            <EnteteCarte titre={`${fr(p.date)} · ${p.debut}–${p.fin}${p.lieu ? ` · ${p.lieu}` : ''}`}
              sous={`${p.duree_min} min par étudiant · ${p.places} par créneau · ${p.reservations.length} inscrit(s)`}>
              {p.ouverte_le ? <PastilleEtat etat="reussi"><IconCloudCheck size={12} /> en ligne</PastilleEtat> : <PastilleEtat etat="surveiller">pas encore en ligne</PastilleEtat>}
              <button type="button" className="bouton" onClick={() => faire(async () => {
                const t = await appel(`/plage/${p.id}/ouvrir`, { method: 'POST', body: JSON.stringify({ qui: 'echec' }) });
                informer(`Inscriptions ouvertes. ${t.prevenus} étudiant(s) en échec prévenu(s) dans leur espace.`);
              })}><IconCloudUpload size={15} /> {p.ouverte_le ? 'Prévenir les étudiants en échec' : 'Mettre en ligne et prévenir les étudiants en échec'}</button>
              {p.ouverte_le && <button type="button" className="bouton" onClick={() => faire(async () => {
                if (!(await demander(`Prévenir aussi tous les étudiants du cours (${d.etudiants.length}) ?`))) return;
                const t = await appel(`/plage/${p.id}/ouvrir`, { method: 'POST', body: JSON.stringify({ qui: 'tous' }) });
                informer(`${t.prevenus} étudiant(s) prévenu(s).`);
              })}>Prévenir tout le cours</button>}
              <button type="button" className="bouton" onClick={() => setF({ ...p })}>Modifier</button>
              <button type="button" className="bouton !px-1.5" title="Retirer la plage" onClick={() => faire(() => appel(`/plage/${p.id}`, { method: 'DELETE' }))}><IconTrash size={15} /></button>
            </EnteteCarte>
            {p.message && <p className="px-3 pt-2 m-0 text-second text-slate-600 whitespace-pre-line">{p.message}</p>}
            <div className="p-3 grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(15rem, 1fr))' }}>
              {p.creneaux.map(c => {
                const ici = p.reservations.filter(r => r.heure === c.heure);
                return (
                  <div key={c.heure} className="border border-slate-200 rounded-champ px-2 py-1.5 text-second">
                    <div className="flex items-center gap-2"><b className="tabular-nums">{c.heure}</b>
                      <span className="text-slate-400">{c.pris}/{c.places}</span>
                      {c.pris < c.places && sans.length > 0 && (
                        <select className="ml-auto text-second border border-slate-200 rounded max-w-[9rem]" value="" onChange={e => e.target.value && faire(() =>
                          appel(`/plage/${p.id}/reservation`, { method: 'POST', body: JSON.stringify({ etudiant_id: Number(e.target.value), heure: c.heure }) }))}>
                          <option value="">+ inscrire…</option>
                          {sans.map(e => <option key={e.id} value={e.id}>{e.echec ? '● ' : ''}{e.nom}</option>)}
                        </select>)}
                    </div>
                    {ici.map(r => (
                      <div key={r.id} className="flex items-center gap-1 mt-0.5">
                        <span className="flex-1 truncate">{String(r.nom || '').toUpperCase()} {r.prenom}</span>
                        <button type="button" className="text-slate-400" title="Annuler la réservation" onClick={() => faire(() => appel(`/reservation/${r.id}`, { method: 'DELETE' }))}><IconX size={13} /></button>
                      </div>))}
                  </div>);
              })}
            </div>
          </section>);
      })}
      {!d.plages.length && !f && <p className="text-second text-slate-500 m-0">Aucune plage de visite pour ce cours.</p>}
    </div>
  );
}
