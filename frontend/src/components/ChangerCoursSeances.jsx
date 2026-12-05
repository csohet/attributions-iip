// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * MODIFIER PLUSIEURS SÉANCES D'UN COUP (3.5.822, Charles, 30 novembre 2026 : « sélectionner un cours ou toutes les occurrences
 * de ce cours et le changer — passer de 64.1 à 64.23, ou changer le local, ou le prof… tous les paramètres d'un ou de plusieurs
 * cours d'un coup »). Né le 24 novembre pour le seul cours (« Perez donne psychologie générale et non pédagogie générale »).
 * 1. Trouver les séances : un professeur, une période, le cours que l'horaire lui donne.
 * 2. Cocher : une séance, plusieurs, toutes.
 * 3. Ce qui change : le cours, le professeur, le local, les heures — ce qu'on laisse vide ne bouge pas.
 * Rien n'est écrit avant de confirmer ; une séance modifiée ici n'est plus écrasée par un réimport.
 */
import { useEffect, useMemo, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { demander } from '../lib/dialogue.jsx';
import { Fenetre, Tableau, TableauEntete, Th, Td, Tr, TableauVide } from './ui.jsx';

async function appel(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: authHeaders() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}
const fr = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const jour = d => (d ? JOURS[new Date(`${d}T12:00:00`).getDay()] : '');
const heureOk = v => /^\d{2}:\d{2}$/.test(v || '');

export default function ChangerCoursSeances({ annee, onFermer, onFini }) {
  const debutAnnee = `${String(annee).slice(0, 4)}-08-15`;
  const finAnnee = `${Number(String(annee).slice(0, 4)) + 1}-08-14`;
  const [profs, setProfs] = useState([]);
  const [tousProfs, setTousProfs] = useState([]);
  const [locaux, setLocaux] = useState([]);
  const [cours, setCours] = useState([]);
  const [actuels, setActuels] = useState([]);
  const [prof, setProf] = useState('');
  const [du, setDu] = useState(debutAnnee);
  const [au, setAu] = useState(finAnnee);
  const [de, setDe] = useState('');
  const [liste, setListe] = useState(null);
  const [coches, setCoches] = useState(new Set());
  // Ce qui change.
  const [filtre, setFiltre] = useState('');
  const [vers, setVers] = useState('');
  const [nouveauProf, setNouveauProf] = useState('');
  const [local, setLocal] = useState('');
  const [hDebut, setHDebut] = useState('');
  const [hFin, setHFin] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  useEffect(() => {
    const q = new URLSearchParams({ annee });
    if (prof) { q.set('professeur_id', prof); q.set('du', du); q.set('au', au); }
    appel(`/api/horaire/changer-cours/choix?${q}`).then(j => {
      setProfs(j.profs || []); setCours(j.cours || []); setActuels(j.actuels || []);
      setTousProfs(j.tous_profs || []); setLocaux(j.locaux || []);
      if (de && !(j.actuels || []).some(c => c.cours_code === de)) setDe('');
    }).catch(e => setErreur(e.message));
  }, [annee, prof, du, au]);   // eslint-disable-line

  // Changer le filtre rend la liste caduque.
  useEffect(() => { setListe(null); setCoches(new Set()); setErreur(null); }, [prof, du, au, de]);

  const afficher = async () => {
    setEnCours(true); setErreur(null);
    try {
      const j = await appel('/api/horaire/changer-cours', { method: 'POST', body: JSON.stringify({ annee, professeur_id: Number(prof), du, au, cours_code_de: de, liste_seule: true, simulation: true }) });
      setListe(j.seances || []); setCoches(new Set((j.seances || []).map(s => s.id)));
    } catch (e) { setErreur(e.message); }
    setEnCours(false);
  };

  const coursFiltres = useMemo(() => {
    const t = filtre.trim().toLowerCase();
    const l = cours.filter(c => c.cours_code !== de);
    return t ? l.filter(c => `${c.cours_code} ${c.cours_nom || ''} ${c.section || ''}`.toLowerCase().includes(t)) : l;
  }, [cours, filtre, de]);
  const nomDe = code => cours.find(c => c.cours_code === code)?.cours_nom || actuels.find(c => c.cours_code === code)?.cours_nom || '';
  const nomProf = id => { const p = tousProfs.find(x => String(x.id) === String(id)); return p ? `${String(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim() : ''; };

  const changer = {
    ...(vers ? { cours_code: vers } : {}), ...(nouveauProf ? { professeur_id: Number(nouveauProf) } : {}),
    ...(local ? { local_texte: local } : {}), ...(heureOk(hDebut) ? { heure_debut: hDebut } : {}), ...(heureOk(hFin) ? { heure_fin: hFin } : {}),
  };
  const nbChangements = Object.keys(changer).length;
  const heuresMal = (hDebut && !heureOk(hDebut)) || (hFin && !heureOk(hFin));

  const appliquer = async () => {
    const ids = [...coches];
    if (!ids.length || !nbChangements) return;
    setEnCours(true); setErreur(null);
    try {
      await appel('/api/horaire/modifier-seances', { method: 'POST', body: JSON.stringify({ annee, ids, changer, simulation: true }) });
      const lignes = [
        vers && `cours : ${de} → ${vers} ${nomDe(vers)}`,
        nouveauProf && `professeur : ${nomProf(nouveauProf)}`,
        local && `local : ${local}`,
        (heureOk(hDebut) || heureOk(hFin)) && `heures : ${heureOk(hDebut) ? hDebut : 'inchangée'} → ${heureOk(hFin) ? hFin : 'inchangée'}`,
      ].filter(Boolean);
      const pres = liste.filter(s => coches.has(s.id)).reduce((t, s) => t + (s.presences || 0), 0);
      const ok = await demander({ titre: 'Modifier les séances', confirmer: `Modifier ${ids.length} séance(s)`, annuler: 'Annuler',
        message: `${ids.length} séance(s) :\n${lignes.map(l => `• ${l}`).join('\n')}`
          + (pres ? `\n\nLes ${pres} présence(s) déjà encodée(s) suivent leur séance.` : '')
          + '\n\nUn nouvel import d’Hyperplanning ne remettra pas l’ancien horaire sur ces séances.' });
      if (!ok) { setEnCours(false); return; }
      await appel('/api/horaire/modifier-seances', { method: 'POST', body: JSON.stringify({ annee, ids, changer, simulation: false }) });
      onFini?.();
    } catch (e) { setErreur(e.message); setEnCours(false); }
  };

  const pret = prof && de && du && au && au >= du;
  const tout = liste && liste.length && coches.size === liste.length;
  return (
    <Fenetre titre="Modifier plusieurs séances" large="grande" onFermer={onFermer}
      sous="Une séance, plusieurs ou toutes celles d’un cours : le cours, le professeur, le local, les heures — en un geste"
      pied={<>
        <span className="flex-1 min-w-0 text-second text-slate-500">
          {!liste ? (pret ? 'Affichez les séances, puis cochez celles à modifier.' : 'Choisissez le professeur, la période et le cours actuel.')
            : !coches.size ? 'Cochez au moins une séance.' : !nbChangements ? 'Choisissez ce qui change.' : heuresMal ? 'Heures au format hh:mm.' : `${coches.size} séance(s), ${nbChangements} changement(s).`}
        </span>
        <button className="bouton" onClick={onFermer}>Annuler</button>
        {!liste
          ? <button className="bouton bouton-fort" disabled={!pret || enCours} onClick={afficher}>Afficher les séances</button>
          : <button className="bouton bouton-fort" disabled={!coches.size || !nbChangements || heuresMal || enCours} onClick={appliquer}>Modifier {coches.size} séance(s)</button>}
      </>}>
      <div className="space-y-4 text-sm">
        <div className="space-y-2">
          <div className="intertitre">1. Les séances</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block"><span className="text-second text-slate-500">Professeur</span>
              <select className="controle w-full" value={prof} onChange={e => setProf(e.target.value)}>
                <option value="">— choisir —</option>
                {profs.map(p => <option key={p.id} value={String(p.id)}>{p.nom.toUpperCase()} {p.prenom || ''}</option>)}
              </select></label>
            <label className="block"><span className="text-second text-slate-500">Du</span>
              <input type="date" className="controle w-full" value={du} onChange={e => setDu(e.target.value)} /></label>
            <label className="block"><span className="text-second text-slate-500">Au</span>
              <input type="date" className="controle w-full" value={au} onChange={e => setAu(e.target.value)} /></label>
          </div>
          <label className="block"><span className="text-second text-slate-500">Cours actuel (dans l’horaire de ce professeur, sur la période)</span>
            <select className="controle w-full" value={de} disabled={!prof} onChange={e => setDe(e.target.value)}>
              <option value="">{prof ? (actuels.length ? '— choisir —' : 'aucune séance sur la période') : 'choisissez d’abord le professeur'}</option>
              {actuels.map(c => <option key={c.cours_code} value={c.cours_code}>
                {c.cours_code} {c.cours_nom || ''} — {c.seances} séance(s), du {fr(c.premiere)} au {fr(c.derniere)}</option>)}
            </select></label>
        </div>

        {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2">{erreur}</div>}

        {liste && (<>
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <div className="intertitre">2. Celles à modifier</div>
              <button type="button" className="text-second text-iip-blue underline" onClick={() => setCoches(tout ? new Set() : new Set(liste.map(s => s.id)))}>{tout ? 'tout décocher' : 'tout cocher'}</button>
              <span className="text-second text-slate-500">{coches.size} / {liste.length}</span>
            </div>
            <div className="max-h-64 overflow-auto">
              <Tableau dense>
                <TableauEntete><Th className="w-8" /><Th>Date</Th><Th>Heures</Th><Th>Local</Th><Th>Classe</Th><Th>Professeur</Th><Th align="droite">Présences</Th></TableauEntete>
                <tbody>
                  {!liste.length && <TableauVide colonnes={7}>Aucune séance ne correspond.</TableauVide>}
                  {liste.map(s => (
                    <Tr key={s.id}>
                      <Td><input type="checkbox" checked={coches.has(s.id)} onChange={() => setCoches(x => { const n = new Set(x); n.has(s.id) ? n.delete(s.id) : n.add(s.id); return n; })} /></Td>
                      <Td>{jour(s.date)} {fr(s.date)}{s.annule ? <span className="text-second text-slate-500"> · annulée</span> : null}</Td>
                      <Td>{String(s.heure_debut || '').slice(0, 5)}–{String(s.heure_fin || '').slice(0, 5)}</Td>
                      <Td>{s.local || <span className="text-slate-400">—</span>}</Td>
                      <Td>{s.classe || ''}</Td>
                      <Td>{s.professeur}</Td>
                      <Td align="droite">{s.presences || ''}</Td>
                    </Tr>))}
                </tbody>
              </Tableau>
            </div>
          </div>

          <div className="space-y-2">
            <div className="intertitre">3. Ce qui change <span className="font-normal text-slate-500">— ce qu’on laisse vide ne bouge pas</span></div>
            <div className="grid grid-cols-1 md:grid-cols-[12rem_minmax(0,1fr)] gap-3 items-end">
              <label className="block"><span className="text-second text-slate-500">Chercher un cours</span>
                <input className="controle w-full" placeholder="code, intitulé, section" value={filtre} onChange={e => setFiltre(e.target.value)} /></label>
              <label className="block"><span className="text-second text-slate-500">Nouveau cours ({coursFiltres.length})</span>
                <select className="controle w-full" value={vers} onChange={e => setVers(e.target.value)}>
                  <option value="">— inchangé —</option>
                  {coursFiltres.map(c => <option key={c.cours_code} value={c.cours_code}>{c.cours_code} {c.cours_nom || ''}{c.section ? ` · ${c.section}` : ''}</option>)}
                </select></label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <label className="block md:col-span-2"><span className="text-second text-slate-500">Nouveau professeur</span>
                <select className="controle w-full" value={nouveauProf} onChange={e => setNouveauProf(e.target.value)}>
                  <option value="">— inchangé —</option>
                  {tousProfs.map(p => <option key={p.id} value={String(p.id)}>{String(p.nom || '').toUpperCase()} {p.prenom || ''}</option>)}
                </select></label>
              <label className="block md:col-span-2"><span className="text-second text-slate-500">Nouveau local</span>
                <select className="controle w-full" value={local} onChange={e => setLocal(e.target.value)}>
                  <option value="">— inchangé —</option>
                  {locaux.map(l => <option key={l.nom} value={l.nom}>{l.nom}{l.type ? ` · ${l.type}` : ''}{l.places ? ` · ${l.places} pl.` : ''}{l.externe ? ' · externe' : ''}</option>)}
                </select></label>
              <label className="block"><span className="text-second text-slate-500">Début (hh:mm)</span>
                <input className="controle w-full" placeholder="— inchangé —" value={hDebut} onChange={e => setHDebut(e.target.value.trim())} /></label>
              <label className="block"><span className="text-second text-slate-500">Fin (hh:mm)</span>
                <input className="controle w-full" placeholder="— inchangé —" value={hFin} onChange={e => setHFin(e.target.value.trim())} /></label>
            </div>
          </div>
        </>)}
      </div>
    </Fenetre>
  );
}
