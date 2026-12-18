// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * ÉTAPE 2 D'HORAIRES ET LOGISTIQUE — LES DISPONIBILITÉS DE TOUT LE CAMPUS (Charles, 18/12/2026 : « vert, orange, rouge » ; « l'enseignant
 * dans son espace, mais prévoir un encodage par le gestionnaire » ; « tout Prigogine, HELB et IIP » ; « écrans courts, volets, tris »).
 * Deux faces : « Qui a répondu » (rangé en volets par état, école, section, nom) et « La semaine de… » (un pinceau, un clic par case).
 * Serveur : `lib/disposCampus.js` — l'agenda de l'enseignant de l'IIP (type « prof ») et celui d'une personne de la HELB ou de l'ASBL
 * (type « campus »), sur la base de l'école ; le vert ne s'écrit pas.
 */
import { useEffect, useMemo, useState } from 'react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { passeRole } from '../lib/droits.js';
import { Encadre, PastilleEtat, TuileEtat } from './ui.jsx';
import AgendaSemaine, { DISPO } from './AgendaSemaine.jsx';
import VoletsRanges from './VoletsRanges.jsx';

const B = '/api/simulateur-salles/campus/disponibilites';
const ETAT = p => (p.proposition ? 'Proposition à valider' : p.cases ? 'A peint sa semaine' : 'Rien encore (tout vert)');
const ETAT_COULEUR = p => (p.proposition ? 'surveiller' : p.cases ? 'reussi' : 'neutre');

export default function DisponibilitesCampus() {
  const [annee] = useState(getAnnee());
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [face, setFace] = useState('qui');
  const [choisi, setChoisi] = useState(null);
  const ecrire = passeRole(['admin', 'editeur', 'coordination']);
  const charger = async () => {
    try {
      const r = await fetch(`${B}?annee=${encodeURIComponent(annee)}`, { headers: authHeaders() });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); setD(j); setErreur(null);
    } catch (e) { setErreur(e.message); }
  };
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const P = d?.personnes || [];
  const n = f => P.filter(f).length;
  if (erreur) return <Encadre etat="corriger">{erreur}</Encadre>;
  if (!d) return <p className="text-second" style={{ color: 'var(--cp-gris)' }}>Chargement…</p>;
  const ouvrir = p => { setChoisi(p); setFace('semaine'); };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1 border-b overflow-x-auto" style={{ borderColor: 'var(--cp-filet, #DCE2EA)' }} role="tablist">
        <button type="button" role="tab" aria-selected={face === 'qui'} className={face === 'qui' ? 'onglet-page onglet-page-actif' : 'onglet-page'} onClick={() => setFace('qui')}>Qui a répondu</button>
        <button type="button" role="tab" aria-selected={face === 'semaine'} className={face === 'semaine' ? 'onglet-page onglet-page-actif' : 'onglet-page'} onClick={() => setFace('semaine')}>
          {choisi ? `La semaine de ${choisi.nom}` : 'Peindre une semaine'}</button>
        <span className="flex-1" /><span className="inline-flex gap-3 text-mention shrink-0" style={{ color: 'var(--cp-gris)' }}>{[[1, 'possible'], [2, 'à éviter'], [0, 'impossible']].map(([v, t]) =>
          <span key={v} className="inline-flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-pastille" style={{ background: DISPO[v].fond }} />{t}</span>)}</span>
      </div>
      {face === 'qui' && <>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <TuileEtat etat="neutre" valeur={P.length} libelle="personnes" precision={`${n(p => p.ecole === 'IIP')} IIP · ${n(p => p.ecole !== 'IIP')} HELB et ASBL`} />
          <TuileEtat etat="reussi" valeur={n(p => p.cases)} libelle="ont peint leur semaine" />
          <TuileEtat etat="surveiller" valeur={n(p => p.proposition)} libelle="propositions à valider" precision="depuis l’espace enseignant" />
          <TuileEtat etat="neutre" valeur={n(p => !p.cases && !p.proposition)} libelle="rien encore" precision="tout vert par défaut" />
        </div>
        <VoletsRanges elements={P} cle={p => `${p.type}|${p.cible}`} vide="Personne : ni attribution cette année, ni personne de la HELB connue."
          rangements={[['État', ETAT], ['École', p => p.ecole], ['Section', p => (p.sections.length ? p.sections : ['Sans section'])], ['Nom', p => p.nom[0] || '—']]}
          ligne={p => (
            <button type="button" className="w-full flex items-center gap-2 px-2 py-1.5 text-left text-second hover:bg-[color:var(--fond-bande,#F4F6F9)]" onClick={() => ouvrir(p)}>
              <PastilleEtat etat={ETAT_COULEUR(p)}>{p.proposition ? 'à valider' : p.cases ? `${p.cases} case${p.cases > 1 ? 's' : ''}` : 'tout vert'}</PastilleEtat>
              <b className="truncate">{p.nom}</b>
              <span className="flex-1 truncate text-mention" style={{ color: 'var(--cp-gris)' }}>{p.ecole}{p.sections.length ? ` · ${p.sections.join(', ')}` : ''}</span>
              <span className="text-mention" style={{ color: 'var(--c-principal)' }}>Peindre →</span>
            </button>)} />
        <p className="text-mention" style={{ color: 'var(--cp-gris)' }}>Une proposition faite dans l’espace enseignant se valide dans la fiche de l’enseignant (onglet des disponibilités).</p>
      </>}
      {face === 'semaine' && (choisi
        ? <SemaineDe p={choisi} ecrire={ecrire} onEnregistre={charger} />
        : <p className="text-second" style={{ color: 'var(--cp-gris)' }}>Choisissez une personne dans « Qui a répondu ».</p>)}
    </div>);
}

function SemaineDe({ p, ecrire, onEnregistre }) {
  const [a, setA] = useState(null);
  const [quadri, setQuadri] = useState('AN');
  const [pin, setPin] = useState(0);
  const [modif, setModif] = useState(null);
  const [etat, setEtat] = useState(null);
  useEffect(() => {
    setA(null); setModif(null);
    fetch(`${B}/agenda?type=${p.type}&cible=${encodeURIComponent(p.cible)}`, { headers: authHeaders() }).then(r => r.json()).then(setA).catch(e => setEtat(e.message));
  }, [p.type, p.cible]);
  useEffect(() => { setModif(null); }, [quadri]);
  const saisies = useMemo(() => new Map((a?.cases || []).filter(c => c.quadrimestre === quadri).map(c => [`${c.jour}|${c.debut}`, Number(c.valeur)])), [a, quadri]);
  const m = modif || saisies;
  const jours = useMemo(() => [...new Set((a?.base || []).map(c => c.jour))].sort(), [a]);
  const poser = (j, c) => setModif(x => { const n2 = new Map(x || saisies), k = `${j}|${c.debut}`; if (pin === 1) n2.delete(k); else n2.set(k, pin); return n2; });
  const enregistrer = async () => {
    setEtat('…');
    try {
      const cases = [...m].map(([k, valeur]) => { const [jour, debut] = k.split('|'); return { jour: Number(jour), debut, valeur }; });
      const r = await fetch(`${B}/agenda`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ type: p.type, cible: p.cible, quadrimestre: quadri, cases }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setA(j); setModif(null); setEtat('Enregistré.'); onEnregistre?.();
    } catch (e) { setEtat(e.message); }
  };
  if (!a) return <p className="text-second" style={{ color: 'var(--cp-gris)' }}>{etat || 'Chargement…'}</p>;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <b className="shrink-0">{p.nom}</b><span className="text-mention shrink-0" style={{ color: 'var(--cp-gris)' }}>{p.ecole}{p.sections.length ? ` · ${p.sections.join(', ')}` : ''}</span>
        <div className="segments shrink-0 ml-2">{[['AN', 'Toute l’année'], ['Q1', 'Q1'], ['Q2', 'Q2']].map(([k, t]) => <button key={k} type="button" aria-pressed={quadri === k}
          className={quadri === k ? 'bg-iip-blue text-white px-3' : 'px-3'} onClick={() => setQuadri(k)}>{t}</button>)}</div>
        <span className="flex-1" />
        {ecrire && <>
          <span className="text-mention shrink-0" style={{ color: 'var(--cp-gris)' }}>Pinceau</span>
          {[1, 2, 0].map(v => <button key={v} type="button" aria-pressed={pin === v} title={DISPO[v].nom} onClick={() => setPin(v)}
            className="shrink-0 rounded-champ px-3 h-8 text-white text-second font-semibold" style={{ background: DISPO[v].fond, outline: pin === v ? '3px solid var(--c-principal)' : 'none', outlineOffset: 1 }}>
            {v === 1 ? 'Possible' : v === 2 ? 'À éviter' : 'Impossible'}</button>)}
          <button type="button" className="bouton shrink-0" disabled={!m.size} onClick={() => setModif(new Map())}>Tout vert</button>
          <button type="button" className="bouton bouton-fort shrink-0" disabled={!modif} onClick={enregistrer}>Enregistrer</button>
        </>}
      </div>
      <div className="carte p-3 bg-white" style={{ maxWidth: 760 }}>
        <AgendaSemaine base={a.base} jours={jours} desactive={!ecrire} valeur={(j, c) => m.get(`${j}|${c.debut}`) ?? 1} onCase={poser} />
      </div>
      <p className="text-mention" style={{ color: 'var(--cp-gris)' }}>
        {quadri === 'AN' ? 'Toute l’année : vaut pour les deux quadrimestres, qui peuvent ajouter leurs propres cases.' : `Seulement le ${quadri}, en plus de « toute l’année ».`}
        {modif ? ' — modifié, à enregistrer.' : etat ? ` — ${etat}` : ''}
      </p>
    </div>);
}
