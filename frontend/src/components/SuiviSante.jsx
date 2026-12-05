// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { ouvrirOngletAttente } from '../lib/ongletAttente.js';
/* LE SUIVI DE SANTÉ DANS LA FICHE (3.5.283, Charles, 10 novembre 2026, d'après la note du secrétariat : « organisme CESI, date de
 * l'examen du formulaire de santé ; pas de visite médicale, pas de stage et pas de réussite »). Onglet « Santé » : l'état de la
 * visite (valable jusqu'au…, échue, aucune), encoder une visite (organisme CESI par défaut, date du formulaire, formulaire du CESI
 * déposé), joindre le formulaire plus tard, retirer une visite encodée par erreur (motif). La direction règle la durée de
 * validité. Les stages lisent cette visite (« Visite médicale (CESI) »). Serveur : /api/sante. */
import { useCallback, useEffect, useState } from 'react';
import { IconStethoscope, IconUpload, IconFileText, IconTrash, IconDeviceFloppy } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { saisir } from '../lib/dialogue.jsx';
import { EnteteCarte, Encadre, Tableau, TableauEntete, Th, Td, Tr, Fenetre, BulleAide } from './ui.jsx';

const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const aujourdHui = () => new Date().toISOString().slice(0, 10);

export default function SuiviSante({ etudId }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [message, setMessage] = useState(null);
  const [organisme, setOrganisme] = useState('CESI');
  const [date, setDate] = useState(aujourdHui());
  const [remarque, setRemarque] = useState('');
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [mois, setMois] = useState('');
  const charger = useCallback(() => {
    fetch(`/api/sante/etudiant/${etudId}`, { headers: authHeaders() })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; })
      .then(j => { setD(j); setOrganisme(j.organisme_defaut || 'CESI'); setMois(String(j.validite_mois || 12)); })
      .catch(e => setErreur(e.message));
  }, [etudId]);
  useEffect(() => { charger(); }, [charger]);

  const envoyerFichier = async (url, champs) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(champs)) if (v !== null && v !== undefined) fd.append(k, v);
    const h = authHeaders(); delete h['Content-Type'];
    const r = await fetch(url, { method: 'POST', headers: h, body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    return j;
  };
  async function enregistrer() {
    setErreur(null); setMessage(null); setEnvoi(true);
    try {
      await envoyerFichier(`/api/sante/etudiant/${etudId}`, { organisme, date_examen: date, remarque: remarque.trim() || null, fichier });
      setMessage('Visite enregistrée.'); setRemarque(''); setFichier(null); charger();
    } catch (e) { setErreur(e.message); } finally { setEnvoi(false); }
  }
  async function joindre(v, f) {
    setErreur(null);
    try { await envoyerFichier(`/api/sante/${v.id}/formulaire`, { fichier: f }); charger(); } catch (e) { setErreur(e.message); }
  }
  async function retirer(v) {
    const motif = await saisir({ titre: 'Retirer cette visite', message: `Visite du ${fr(v.date_examen)} : pourquoi la retirer ? Elle reste lisible, barrée.`, obligatoire: true });
    if (!motif || !String(motif).trim()) return;
    const r = await fetch(`/api/sante/${v.id}`, { method: 'DELETE', headers: authHeaders(), body: JSON.stringify({ motif }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErreur(j.error || `Erreur ${r.status}`); else charger();
  }
  async function reglerValidite() {
    setErreur(null);
    const r = await fetch('/api/sante/reglage', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ validite_mois: Number(mois) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErreur(j.error || `Erreur ${r.status}`); else { setMessage(`Une visite vaut désormais ${j.validite_mois} mois, pour tous les étudiants.`); charger(); }
  }
  const ouvrir = v => {
    const w = ouvrirOngletAttente();
    fetch(`/api/sante/${v.id}/formulaire`, { headers: authHeaders() })
      .then(r => (r.ok ? r.blob() : Promise.reject(new Error('Formulaire introuvable.'))))
      .then(b => { const u = URL.createObjectURL(b); if (w) w.location = u; else window.open(u, '_blank'); })
      .catch(e => { w?.close(); setErreur(e.message); });
  };

  if (erreur && !d) return <div className="p-5"><Encadre etat="corriger">{erreur}</Encadre></div>;
  if (!d) return <p className="p-5 text-sm text-slate-400">Chargement…</p>;
  const a = d.actuelle;
  return (
    <div className="p-5 space-y-4">
      {a.etat === 'valide' && <Encadre etat="reussi" titre="Visite médicale en ordre">
        Visite du {fr(a.date)}{a.visite?.organisme ? ` (${a.visite.organisme})` : ''} — valable jusqu’au {fr(a.jusqu_au)}.</Encadre>}
      {a.etat === 'echue' && <Encadre etat="corriger" titre="Visite médicale échue">
        La dernière visite date du {fr(a.date)} ; elle valait jusqu’au {fr(a.jusqu_au)}. Pas de visite médicale, pas de stage et pas de réussite en fin d’année : une nouvelle visite est à faire.</Encadre>}
      {a.etat === 'aucune' && <Encadre etat="surveiller" titre="Pas encore de visite médicale">
        Aucune visite encodée. Pas de visite médicale, pas de stage et pas de réussite en fin d’année : dès que le CESI envoie le formulaire de santé, encodez sa date ici.</Encadre>}
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {message && <Encadre etat="reussi">{message}</Encadre>}

      {d.peut_encoder && (
        <section className="carte overflow-hidden">
          <EnteteCarte icone={IconStethoscope} titre="Encoder une visite médicale"
            sous="La date est celle du formulaire de santé envoyé par le CESI (un formulaire par étudiant)." />
          <div className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
            <label className="text-sm"><span className="text-slate-600">Suivi médical / organisme</span>
              <input className="controle w-full mt-1" value={organisme} onChange={e => setOrganisme(e.target.value)} /></label>
            <label className="text-sm"><span className="text-slate-600">Date de l’examen</span>
              <input type="date" className="controle w-full mt-1" value={date} max={aujourdHui()} onChange={e => setDate(e.target.value)} /></label>
            <label className="text-sm"><span className="text-slate-600">Formulaire de santé (PDF ou photo)</span>
              <input type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full mt-1 text-sm" onChange={e => setFichier(e.target.files?.[0] || null)} /></label>
            <label className="text-sm"><span className="text-slate-600">Remarque (facultatif)</span>
              <input className="controle w-full mt-1" data-reponses="non" value={remarque} onChange={e => setRemarque(e.target.value)} /></label>
          </div>
          <div className="px-4 pb-4 flex justify-end">
            <button type="button" className="bouton bouton-fort inline-flex items-center gap-1.5" disabled={envoi || !date} onClick={enregistrer}>
              <IconDeviceFloppy size={15} /> Enregistrer la visite</button>
          </div>
        </section>)}

      <section className="carte overflow-hidden">
        <EnteteCarte titre="Visites encodées" sous={`Une visite vaut ${d.validite_mois} mois (réglé par la direction).`} />
        {d.visites.length ? (
          <Tableau className="!border-0 !rounded-none">
            <TableauEntete><Th>Date de l’examen</Th><Th>Organisme</Th><Th>Valable jusqu’au</Th><Th>Formulaire</Th><Th>Encodée par</Th><Th /></TableauEntete>
            <tbody>{d.visites.map(v => {
              const retiree = !!v.retire_le;
              const jusqu = (() => { const x = new Date(`${v.date_examen}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + d.validite_mois); return x.toISOString().slice(0, 10); })();
              return (
                <Tr key={v.id} className={retiree ? 'opacity-60' : ''}>
                  <Td className={retiree ? 'line-through' : ''}>{fr(v.date_examen)}</Td>
                  <Td>{v.organisme || '—'}{v.remarque ? <span className="block text-xs text-slate-500">{v.remarque}</span> : null}
                    {retiree ? <span className="block text-xs text-slate-500">Retirée le {fr(v.retire_le)} par {v.retire_par || '—'} : {v.retire_motif}</span> : null}</Td>
                  <Td>{retiree ? '—' : fr(jusqu)}</Td>
                  <Td>{v.a_formulaire
                    ? <button type="button" className="text-iip-blue underline inline-flex items-center gap-1" onClick={() => ouvrir(v)}><IconFileText size={14} /> Ouvrir</button>
                    : (!retiree && d.peut_encoder
                      ? <label className="text-iip-blue underline inline-flex items-center gap-1 cursor-pointer"><IconUpload size={14} /> Joindre
                          <input type="file" className="hidden" accept="application/pdf,image/jpeg,image/png" onChange={e => e.target.files?.[0] && joindre(v, e.target.files[0])} /></label>
                      : <span className="text-slate-400">—</span>)}</Td>
                  <Td className="text-xs text-slate-500">{v.cree_par || '—'} · {fr(v.cree_le)}</Td>
                  <Td align="droite">{!retiree && d.peut_encoder && (
                    <button type="button" className="text-slate-400 hover:text-slate-700" title="Retirer (encodée par erreur)" onClick={() => retirer(v)}><IconTrash size={15} /></button>)}</Td>
                </Tr>);
            })}</tbody>
          </Tableau>
        ) : <p className="p-4 text-sm text-slate-500">Aucune visite encodée.</p>}
      </section>

      {/* LES RENDEZ-VOUS DU CESI (3.5.949) : repris du planning déposé (Étudiants → rail → Planning du CESI). Un examen passé est
          devenu une visite ; un examen à venir attend le prochain export. */}
      {(d.rendez_vous || []).length > 0 && (
        <section className="carte overflow-hidden">
          <EnteteCarte titre="Rendez-vous au CESI" sous="Repris du planning du CESI. Un examen à venir deviendra une visite au prochain export, s’il a eu lieu." />
          <Tableau className="!border-0 !rounded-none">
            <TableauEntete><Th>Date</Th><Th>Heure</Th><Th>Examen</Th><Th>Lieu</Th><Th>État</Th></TableauEntete>
            <tbody>{d.rendez_vous.map(x => {
              const avenir = x.debut.slice(0, 10) > aujourdHui();
              return (
                <Tr key={x.id}>
                  <Td>{fr(x.debut)}</Td>
                  <Td>{x.debut.slice(11, 16)}{x.fin ? `–${x.fin.slice(11, 16)}` : ''}</Td>
                  <Td>{x.examen}{x.medecin || x.assistante ? <span className="block text-xs text-slate-500">{[x.medecin, x.assistante].filter(Boolean).join(' · ')}</span> : null}</Td>
                  <Td className="text-xs text-slate-500">{x.lieu || '—'}</Td>
                  <Td><span className="pastille-etat" data-etat={avenir ? 'disponible' : x.nature === 'vaccination' ? 'neutre' : 'reussi'}>
                    {avenir ? 'à venir' : x.nature === 'vaccination' ? 'vaccination' : 'passé'}</span></Td>
                </Tr>);
            })}</tbody>
          </Tableau>
        </section>)}

      {d.peut_regler && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">Une visite médicale vaut</span>
          <input type="number" min="1" max="120" className="controle w-20" value={mois} onChange={e => setMois(e.target.value)} />
          <span className="text-slate-600">mois, pour tous les étudiants.</span>
          <button type="button" className="bouton" disabled={String(mois) === String(d.validite_mois)} onClick={reglerValidite}>Enregistrer</button>
        </div>)}
    </div>);
}

/* LE PLANNING DU CESI (3.5.949, Charles, 3 décembre 2026 : « l'importer dans le suivi de santé ») : on dépose l'export Excel du CESI,
   Lucie dit ce qu'elle va écrire — rendez-vous, visites créées, vaccinations, personnes qu'elle ne retrouve pas parmi nos étudiants
   (HELB, personnel) —, puis écrit sur confirmation. Un nouvel export se dépose de même : rien ne se double. */
export function ImportPlanningCesi({ onFermer }) {
  const [fichier, setFichier] = useState(null);
  const [res, setRes] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [voirAbsents, setVoirAbsents] = useState(false);
  const envoyer = async (ecrire, f = fichier) => {
    setErreur(null); setEnvoi(true);
    try {
      const fd = new FormData(); fd.append('fichier', f); if (ecrire) fd.append('ecrire', '1');
      const h = authHeaders(); delete h['Content-Type'];
      const r = await fetch('/api/sante/cesi', { method: 'POST', headers: h, body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setRes(j);
    } catch (e) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre="Planning du CESI — visites médicales" icone={IconStethoscope} large="grande" onFermer={onFermer}
      pied={res?.simulation
        ? <button type="button" className="bouton bouton-fort" disabled={envoi || !res.lignes} onClick={() => envoyer(true)}>Importer {res.lignes} rendez-vous</button>
        : <button type="button" className="bouton" onClick={onFermer}>Fermer</button>}>
      <div className="space-y-3">
        {/* 3.5.986 — l'explication passe dans « ? » (Charles, 4 décembre 2026). */}
        <div className="flex items-center gap-2">
          <label className="bouton inline-flex items-center gap-1.5 cursor-pointer"><IconUpload size={15} /> {fichier ? fichier.name : 'Choisir le fichier'}
            <input type="file" className="hidden" accept=".xlsx" onChange={e => { const f = e.target.files?.[0]; if (f) { setFichier(f); setRes(null); envoyer(false, f); } }} /></label>
          <BulleAide titre="Le planning du CESI">Déposez l’export « Planning des examens médicaux » du CESI (Excel). Seuls nos étudiants y
            sont repris : un examen passé devient une visite de leur fiche (onglet Santé), un examen à venir y reste un rendez-vous, une
            vaccination y est notée.</BulleAide>
        </div>
        {envoi && <p className="text-sm text-slate-500 m-0">Lucie lit le planning…</p>}
        {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
        {res && (
          <>
            <Encadre etat={res.ecrit ? 'reussi' : 'disponible'}>
              {res.ecrit ? 'Importé. ' : 'Simulation — rien n’est encore écrit. '}
              {res.lignes} rendez-vous de {res.etudiants} étudiant(s) retrouvé(s) : {res.visites} visite(s) {res.ecrit ? 'créée(s)' : 'à créer'}
              {res.visites_deja ? ` (${res.visites_deja} examen(s) passé(s) déjà connus)` : ''}, {res.a_venir} rendez-vous à venir, {res.vaccinations} vaccination(s).
              {res.rendez_vous_connus ? ` ${res.rendez_vous_connus} rendez-vous étaient déjà importés (mis à jour).` : ''}
            </Encadre>
            {res.ambigus.length > 0 && <Encadre etat="surveiller">Deux dossiers portent le même nom — à rattacher à la main : {res.ambigus.map(x => x.nom).join(', ')}.</Encadre>}
            {res.absents.length > 0 && (
              <div className="text-sm text-slate-600">
                <button type="button" className="text-iip-blue underline" onClick={() => setVoirAbsents(x => !x)}>{res.absents.length} personne(s) non retrouvée(s) parmi nos étudiants</button>
                <span className="text-slate-500"> — étudiants de la HELB, personnel, ou nom écrit autrement : laissés de côté.</span>
                {voirAbsents && <p className="mt-2 text-xs text-slate-500 columns-2 md:columns-3">{res.absents.map(x => <span key={x.nom} className="block">{x.nom}</span>)}</p>}
              </div>)}
          </>)}
      </div>
    </Fenetre>);
}
