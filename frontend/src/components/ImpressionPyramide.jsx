// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
/**
 * LA PYRAMIDE À IMPRIMER (3.5.959, Charles : « je dois pouvoir imprimer ces données dans Éditions → Gestion »). Une section, les
 * lectures (blocs, UE, cohortes) et les années ; la pièce sort dans l'enveloppe commune (POST /api/impression/tableaux, sections
 * « svg »), par l'aperçu commun (imprimer, PDF). Le dessin est celui de l'écran (lib/pyramideSvg.js), en couleurs fixes : la pièce
 * quitte Lucie, ses variables CSS ne la suivent pas.
 */
import { useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconSend } from '@tabler/icons-react';
import { PlaceOutils, IconeBarre } from './CentreImpressionCentral.jsx';
import { authHeaders, getAnnee } from '../lib/api.js';
import { ouvrirApercu } from '../lib/apercu.js';
import { usePyramide, anneeSuivante } from './PyramideSection.jsx';
import { svgPyramideBlocs, svgPyramideUE, svgCohortes, maxBlocs, maxUE } from '../lib/pyramideSvg.js';

const K = { vert: '#3E7D5E', ocre: '#B45309', brique: '#9D4A38', gris: '#CBD2DC', encre: '#1B2B4B', doux: '#5B6B7C', filet: '#D8DCE4',
  ba1: '#E8890C', ba2: '#7FB3D5', ba3: '#1B2B4B', police: "Inter, 'Segoe UI', Arial, sans-serif" };
const nomAnnee = A => (A.statut === 'projetee' ? `${A.annee} (projetée)` : A.statut === 'en_cours' ? `${A.annee} (en cours)` : A.annee);

export default function ImpressionPyramide() {
  const [sections, setSections] = useState([]);
  const [section, setSection] = useState('');
  const cible = anneeSuivante(getAnnee());
  const { P, erreur } = usePyramide(section, cible);
  const [faces, setFaces] = useState({ blocs: true, ues: false, cohortes: true });
  const [annees, setAnnees] = useState(null);   // null = l'année en cours et la projetée
  const [enCours, setEnCours] = useState(false);
  const [err, setErr] = useState(null);
  const { place: placeOutils } = useContext(PlaceOutils) || {};
  useEffect(() => {
    fetch('/api/ref/sections', { headers: authHeaders() }).then(r => r.json())
      .then(l => { if (Array.isArray(l)) { setSections(l); if (l.length) setSection(s => s || (l.find(x => x.code === 'TIM') || l[0]).code); } }).catch(() => {});
  }, []);
  const retenues = P ? (annees || P.annees.filter(x => x.statut !== 'passee').map(x => x.annee)) : [];
  const bascule = a => { const cur = new Set(retenues); cur.has(a) ? cur.delete(a) : cur.add(a); setAnnees(P.annees.map(x => x.annee).filter(x => cur.has(x))); };
  const rien = !P || (!faces.cohortes && (!retenues.length || (!faces.blocs && !faces.ues)));

  const sortir = async () => {
    setErr(null); setEnCours(true);
    try {
      const nomS = sections.find(x => x.code === section)?.libelle || section;
      const sec = [];
      for (const A of P.annees.filter(x => retenues.includes(x.annee))) {
        if (faces.blocs) sec.push({ titre: `Les blocs — ${nomAnnee(A)}`, sous: A.statut === 'projetee' ? 'Estimation : l’effectif estimé du bloc, et la part qui a tout réussi dans ce bloc la dernière année délibérée.' : 'Étudiants distincts qui suivent au moins une UE du bloc.',
          svg: svgPyramideBlocs(A, K, { max: maxBlocs(P) }).svg });
        if (faces.ues) sec.push({ titre: `Les UE — ${nomAnnee(A)}`, svg: svgPyramideUE(A, K, { max: maxUE(P) }).svg });
      }
      if (faces.cohortes) sec.push({ titre: 'Les cohortes', sous: 'Les primo-inscrits de chaque année, suivis jusqu’à l’année en cours.', svg: svgCohortes(P.cohortes, K).svg });
      const r = await fetch('/api/impression/tableaux', { method: 'POST', headers: authHeaders(), body: JSON.stringify({
        titre: 'La pyramide de la section', sous: nomS,
        ligne: 'À droite de l’axe : réussi · à gauche : ajourné (ocre), refusé ou absent (brique), pas encore délibéré (gris)',
        nom: `Pyramide_${section}`, sections: sec }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      ouvrirApercu({ html: j.html, titre: `La pyramide — ${nomS}`, nomFichier: j.nom, envoiPossible: false });
    } catch (x) { setErr(x.message); } finally { setEnCours(false); }
  };

  const Case = ({ coche, onChange, titre, sous }) => (
    <label className="flex items-start gap-2 py-1 text-sm cursor-pointer">
      <input type="checkbox" className="mt-1 flex-none" checked={coche} onChange={onChange} />
      <span className="min-w-0">{titre}{sous && <span className="block text-mention text-slate-500">{sous}</span>}</span>
    </label>);

  return (
    <div className="rounded-carte p-3 space-y-3" style={{ background: 'color-mix(in srgb, var(--c-principal) 4%, transparent)' }}>
      <div className="flex flex-nowrap items-center gap-3">
        <label className="text-sm font-semibold flex-none" htmlFor="pyr-section">Section</label>
        <select id="pyr-section" className="controle" value={section} onChange={e => { setSection(e.target.value); setAnnees(null); }}>
          {sections.map(x => <option key={x.code} value={x.code}>{x.libelle || x.code}</option>)}
        </select>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <div className="intertitre mt-0">Quoi ?</div>
          <Case coche={faces.blocs} onChange={() => setFaces(f => ({ ...f, blocs: !f.blocs }))} titre="Les blocs" sous="la pyramide, et la déperdition d’un bloc au suivant" />
          <Case coche={faces.ues} onChange={() => setFaces(f => ({ ...f, ues: !f.ues }))} titre="Les UE" sous="une ligne par UE, rangées par bloc" />
          <Case coche={faces.cohortes} onChange={() => setFaces(f => ({ ...f, cohortes: !f.cohortes }))} titre="Les cohortes" sous="primo-inscrits → BA2, BA3, diplômés" />
        </div>
        <div>
          <div className="intertitre mt-0">Quelles années ?</div>
          {!P ? <p className="text-second text-slate-400 m-0">{erreur || 'Chargement…'}</p>
            : P.annees.map(A => <Case key={A.annee} coche={retenues.includes(A.annee)} onChange={() => bascule(A.annee)} titre={nomAnnee(A)} />)}
          <p className="text-mention text-slate-500 m-0">Pour les blocs et les UE ; une page par année et par lecture.</p>
        </div>
      </div>
      {/* LA SORTIE DANS LA BARRE BLEUE (3.5.962, Charles : « pourquoi ce n'est pas le petit avion dans la barre supérieure ? »). */}
      {placeOutils ? createPortal(<IconeBarre Icone={IconSend} titre={enCours ? 'Composition…' : 'Aperçu, imprimer, PDF'} onClick={sortir} disabled={rien || enCours} />, placeOutils)
        : <button type="button" className="bouton bouton-sortir" disabled={rien || enCours} onClick={sortir}>Aperçu, imprimer, PDF</button>}
      {enCours && <p className="text-second text-slate-500 m-0">Composition…</p>}
      {err && <p className="text-second text-rose-700 m-0">{err}</p>}
    </div>);
}
