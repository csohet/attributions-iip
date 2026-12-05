// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) PRÉVENIR APRÈS UN CHANGEMENT ET LES HEURES DONNÉES (3.5.826, idées tirées du guide d'Hyperplanning, maquettes validées par
   Charles le 30 novembre 2026). `PrevenirSeances` : les séances choisies — qui sera prévenu, le message proposé (modifiable), puis
   l'envoi (espace de l'étudiant, courriel, fil de l'enseignant). `HeuresDonnees` : par enseignant et par cours, sur une période,
   ce qui était prévu, ce qui a été donné, ce qui a été annulé et pourquoi, face aux périodes attribuées. */
import { useEffect, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { informer } from '../lib/dialogue.jsx';
import { Fenetre, Tableau, TableauEntete, Th, Td, Tr, TrGroupe, TableauVide } from './ui.jsx';
import ChargementLucie from './ChargementLucie.jsx';

async function appel(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}
const nf = v => Number(v || 0).toLocaleString('fr-BE', { maximumFractionDigits: 1 });

export default function PrevenirSeances({ annee, ids, onFermer }) {
  const [sim, setSim] = useState(null);
  const [objet, setObjet] = useState('');
  const [texte, setTexte] = useState('');
  const [etudiants, setEtudiants] = useState(true);
  const [professeur, setProfesseur] = useState(true);
  const [courriel, setCourriel] = useState(true);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => {
    appel('/api/horaire/prevenir', { method: 'POST', body: JSON.stringify({ annee, ids, simulation: true }) })
      .then(j => { setSim(j); setObjet(j.objet); setTexte(j.texte); }).catch(e => setErreur(e.message));
  }, []); // eslint-disable-line
  const n = (etudiants ? sim?.etudiants || 0 : 0) + (professeur ? sim?.professeurs?.length || 0 : 0);
  const envoyer = async () => {
    setEnCours(true); setErreur(null);
    try {
      const r = await appel('/api/horaire/prevenir', { method: 'POST', body: JSON.stringify({ annee, ids, objet, texte, etudiants, professeur, courriel, simulation: false }) });
      await informer(`Prévenu : ${r.espace} étudiant(s) dans leur espace, ${r.courriel} par courriel, ${r.professeurs} enseignant(s).`
        + (r.sans_adresse?.length ? `\nSans adresse d’école : ${r.sans_adresse.join(', ')}.` : ''));
      onFermer();
    } catch (e) { setErreur(e.message); setEnCours(false); }
  };
  return (
    <Fenetre titre="Prévenir du changement" large="moyenne" onFermer={onFermer}
      sous={`${ids.length} séance(s)${sim?.deja ? ` · ${sim.deja} déjà annoncée(s) auparavant` : ''}`}
      pied={<>
        <span className="flex-1 min-w-0 text-second text-slate-500">Rien ne part sans ce clic ; la séance garde qui a prévenu et quand.</span>
        <button className="bouton" onClick={onFermer}>Ne prévenir personne</button>
        <button className="bouton bouton-fort" disabled={!sim || !n || !texte.trim() || enCours} onClick={envoyer}>Prévenir {n} personne(s)</button>
      </>}>
      {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2 mb-3">{erreur}</div>}
      {!sim ? (!erreur && <ChargementLucie texte="Lucie cherche qui est concerné…" />) : (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <label className="flex items-center gap-2"><input type="checkbox" checked={etudiants} onChange={e => setEtudiants(e.target.checked)} />
              Les {sim.etudiants} étudiant(s) inscrits aux UE concernées</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={professeur} onChange={e => setProfesseur(e.target.checked)} />
              {sim.professeurs.length ? `L’enseignant : ${sim.professeurs.join(', ')}` : 'Aucun enseignant nommé'}</label>
            <label className="flex items-center gap-2 text-slate-600"><input type="checkbox" checked={courriel} onChange={e => setCourriel(e.target.checked)} />
              Copie par courriel (ceux sans espace la reçoivent de toute façon)</label>
          </div>
          <label className="block"><span className="text-second text-slate-500">Objet</span>
            <input className="controle w-full" value={objet} onChange={e => setObjet(e.target.value)} /></label>
          <label className="block"><span className="text-second text-slate-500">Le message (proposé, modifiable)</span>
            <textarea className="controle w-full !h-auto min-h-[9rem] py-2" data-reponses="prevenir-horaire" value={texte} onChange={e => setTexte(e.target.value)} /></label>
        </div>)}
    </Fenetre>
  );
}

export function HeuresDonnees({ annee, du, au, professeur = '', section = '', onFermer }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [debut, setDebut] = useState(du);
  const [fin, setFin] = useState(au);
  useEffect(() => {
    setD(null);
    const q = new URLSearchParams({ annee, du: debut, au: fin, ...(professeur ? { professeur_id: professeur } : {}), ...(section ? { section } : {}) });
    appel(`/api/horaire/heures-donnees?${q}`).then(setD).catch(e => setErreur(e.message));
  }, [debut, fin]); // eslint-disable-line
  const motifs = d?.motifs || {};
  const dit = m => Object.entries(m || {}).map(([k, v]) => `${nf(v)} h ${k === 'sans_motif' ? 'sans motif' : (motifs[k] || k).toLowerCase()}`).join(' · ');
  return (
    <Fenetre titre="Heures données" large="grande" onFermer={onFermer}
      sous={`Par enseignant et par cours${professeur ? '' : section ? ` · ${section}` : ''} · lu de l’horaire, rien n’est écrit`}
      pied={<><span className="flex-1 min-w-0 text-second text-slate-500">Une séance « déplacée » ne retire rien : une autre la remplace. Les heures sont des heures d’horloge ; les périodes attribuées valent 50 minutes.</span>
        <button className="bouton" onClick={onFermer}>Fermer</button></>}>
      <div className="flex items-center gap-2 mb-3 text-sm">
        <span className="text-slate-500">Du</span><input type="date" className="controle" value={debut} onChange={e => e.target.value && setDebut(e.target.value)} />
        <span className="text-slate-500">au</span><input type="date" className="controle" value={fin} onChange={e => e.target.value && setFin(e.target.value)} />
      </div>
      {erreur && <div data-etat="corriger" className="bloc-etat px-3 py-2">{erreur}</div>}
      {!d ? (!erreur && <ChargementLucie texte="Lucie compte les heures…" />) : (
        <Tableau dense>
          <TableauEntete><Th>Enseignant · cours</Th><Th align="droite">Attribuées</Th><Th align="droite">Prévues</Th><Th align="droite">Données</Th>
            <Th align="droite">À venir</Th><Th align="droite">Annulées</Th><Th>Motifs</Th></TableauEntete>
          <tbody>
            {!d.professeurs.length && <TableauVide colonnes={7}>Aucune séance sur la période.</TableauVide>}
            {d.professeurs.flatMap(p => [
              <TrGroupe key={`p${p.professeur_id}`}><td colSpan={7} className="px-3 py-1.5 font-semibold">{p.nom}</td></TrGroupe>,
              ...p.cours.map(c => (
                <Tr key={`${p.professeur_id}-${c.cours_code}`}>
                  <Td><span className="pl-3"><b>{c.cours_code}</b> {c.cours_nom || ''}</span></Td>
                  <Td align="droite" className="tabular-nums">{c.heures_attribuees != null ? `${nf(c.heures_attribuees)} h` : '—'}</Td>
                  <Td align="droite" className="tabular-nums">{nf(c.prevues)} h</Td>
                  <Td align="droite" className="tabular-nums">{nf(c.donnees)} h</Td>
                  <Td align="droite" className="tabular-nums text-slate-500">{nf(c.a_venir)} h</Td>
                  <Td align="droite" className="tabular-nums" style={c.annulees ? { color: 'var(--c-attente)' } : undefined}>{c.annulees ? `${nf(c.annulees)} h` : ''}</Td>
                  <Td className="text-second text-slate-500">{dit(c.motifs)}{c.deplacees ? `${Object.keys(c.motifs || {}).length ? ' · ' : ''}${nf(c.deplacees)} h déplacées` : ''}</Td>
                </Tr>)),
            ])}
          </tbody>
        </Tableau>)}
    </Fenetre>
  );
}
