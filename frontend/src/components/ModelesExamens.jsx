// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES PLANS ET LES AFFICHES D'EXAMEN, RÉGLÉS ICI (Charles, 16/12/2026 : « pour chaque examen, imprimer un plan sur base d'un modèle
 * au choix dans la configuration » ; tranché : le plan des bancs sans noms et l'affiche de porte). Configuration → Documents et envois.
 * Un modèle dit ce que la page porte ; on le choisit dans Éditions → Organisation → Les salles du campus → Les examens et les surveillants.
 * Les réglages s'enregistrent seuls (`useEnregistrementAuto`). Le damier reste celui du local, réglé dans le gestionnaire des examens.
 */
import { useEffect, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { useEnregistrementAuto, heureCourte } from '../lib/enregistrementAuto.js';
import { EnteteCarte, Encadre } from './ui.jsx';
import { demander } from '../lib/dialogue.jsx';

const BLOCS = [['epreuves', 'Les épreuves', 'cursus, intitulé, nombre d’étudiants'], ['surveillants', 'Les surveillants', 'le titulaire et les surveillants du local'],
  ['plan', 'Le plan des bancs', 'sans noms, selon le damier du local'], ['consignes', 'Les consignes', 'le texte ci-dessous, en encadré']];
const URL = '/api/simulateur-salles/campus/examens-modeles';

export default function ModelesExamens() {
  const [etat, setEtat] = useState(null);   // { modeles, defaut, depart }
  const [touche, setTouche] = useState(0);
  const [msg, setMsg] = useState(null);
  const [erreur, setErreur] = useState(null);
  useEffect(() => { fetch(URL, { headers: authHeaders() }).then(r => r.json()).then(j => { if (j.error) throw new Error(j.error); setEtat(j); }).catch(x => setErreur(x.message)); }, []);

  const enregistrer = async () => {
    if (!etat) return;
    try {
      const r = await fetch(URL, { method: 'PUT', keepalive: true, headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ modeles: etat.modeles, defaut: etat.defaut }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setErreur(null); setMsg(`Enregistré à ${heureCourte()}`);
    } catch (x) { setErreur(x.message); }
  };
  useEnregistrementAuto(touche, { pret: touche > 0 && !!etat, enregistrer });

  const changer = (i, champs) => { setEtat(e => ({ ...e, modeles: e.modeles.map((m, k) => (k === i ? { ...m, ...champs } : m)) })); setTouche(t => t + 1); };
  const ajouter = () => { setEtat(e => ({ ...e, modeles: [...e.modeles, { id: `m${Date.now().toString(36)}`, nom: 'Nouveau modèle', orientation: 'portrait', titre: 'grand', blocs: ['epreuves', 'surveillants', 'plan'], consignes: '' }] })); setTouche(t => t + 1); };
  const retirer = async i => { if (!(await demander(`Supprimer le modèle « ${etat.modeles[i].nom} » ?`))) return; setEtat(e => ({ ...e, modeles: e.modeles.filter((_, k) => k !== i) })); setTouche(t => t + 1); };
  const depart = async () => { if (!(await demander('Reprendre les trois modèles de départ ? Vos modèles seront remplacés.'))) return; setEtat(e => ({ ...e, modeles: e.depart.modeles, defaut: e.depart.defaut })); setTouche(t => t + 1); };

  if (erreur && !etat) return <Encadre etat="corriger">{erreur}</Encadre>;
  if (!etat) return <p className="text-second text-slate-400">Chargement…</p>;
  return (
    <div className="space-y-3">
      <p className="text-second text-slate-600 m-0">Chaque examen peut s’imprimer en une page par local : son plan des bancs ou son affiche de porte. Le modèle dit ce que la page porte ; on le choisit dans Éditions → Organisation → Les salles du campus → « Les examens et les surveillants ». Le damier (bancs occupés, bancs libres) reste celui du local, réglé dans le gestionnaire des examens.</p>
      <div className="flex items-center gap-2 flex-nowrap">
        <button type="button" className="bouton controle" onClick={ajouter}>Ajouter un modèle</button>
        <button type="button" className="bouton controle" onClick={depart}>Reprendre les modèles de départ</button>
        <span className="ml-auto text-second" style={{ color: erreur ? 'var(--c-refuse)' : 'rgb(var(--gris-500))' }}>{erreur || msg}</span>
      </div>
      {etat.modeles.map((m, i) => (
        <div key={m.id} className="carte">
          <EnteteCarte titre={m.nom || 'Sans nom'} sous={`${m.orientation === 'paysage' ? 'Paysage' : 'Portrait'}${m.id === etat.defaut ? ' · modèle par défaut' : ''}`}>
            {m.id !== etat.defaut && <button type="button" className="bouton controle" onClick={() => { setEtat(e => ({ ...e, defaut: m.id })); setTouche(t => t + 1); }}>Par défaut</button>}
            {etat.modeles.length > 1 && <button type="button" className="bouton controle bouton-detruire" onClick={() => retirer(i)}>Supprimer</button>}
          </EnteteCarte>
          <div className="px-4 py-3 grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-second">Nom<input className="controle w-full mt-1" value={m.nom} onChange={e => changer(i, { nom: e.target.value })} /></label>
              <div className="flex gap-4 flex-wrap">
                <label className="text-second">Orientation
                  <select className="controle block mt-1" value={m.orientation} onChange={e => changer(i, { orientation: e.target.value })}><option value="portrait">Portrait</option><option value="paysage">Paysage</option></select></label>
                <label className="text-second">Titre
                  <select className="controle block mt-1" value={m.titre} onChange={e => changer(i, { titre: e.target.value })}><option value="grand">Grand (lisible de loin)</option><option value="normal">Normal</option></select></label>
              </div>
              <div className="text-second font-semibold mt-1">Ce que la page porte</div>
              {BLOCS.map(([b, t, sous]) => (
                <label key={b} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="checkbox" className="mt-1" checked={(m.blocs || []).includes(b)} onChange={() => changer(i, { blocs: (m.blocs || []).includes(b) ? m.blocs.filter(x => x !== b) : [...(m.blocs || []), b] })} />
                  <span>{t}<span className="block text-mention text-slate-500">{sous}</span></span>
                </label>))}
              <p className="text-mention text-slate-500 m-0">Toujours en tête : le local, le jour et l’heure.</p>
            </div>
            <label className="block text-second">Consignes
              <textarea className="w-full mt-1 border border-slate-200 rounded-champ p-2 text-sm" rows={7} data-reponses="consignes-examen" value={m.consignes || ''} onChange={e => changer(i, { consignes: e.target.value })} disabled={!(m.blocs || []).includes('consignes')} />
              {!(m.blocs || []).includes('consignes') && <span className="text-mention text-slate-500">Cochez « Les consignes » pour qu’elles s’impriment.</span>}
            </label>
          </div>
        </div>))}
    </div>);
}
