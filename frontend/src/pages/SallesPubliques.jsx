/**
 * LA PAGE PUBLIQUE DU SIMULATEUR DES SALLES (3.5.877) : `/salles/<jeton>`, pour les collègues de la HELB, sans compte Lucie.
 * Le jeton fait foi ; la page ne lit que `GET /api/simulateur-salles/public/:jeton` (lecture seule). Rien ne s'écrit.
 *
 * UN DESSIN À ELLE, CELUI DU CAMPUS (Charles, 1er décembre 2026 : « hors IIP pour le moment mais ASBL, faire un design propre »).
 * Ni l'IIP ni la HELB : les arcs des deux logos réunis — orange, bleu clair et marine de l'Institut ; vert, bleu, rouge et violet
 * de la HELB — et « Ilya Prigogine » dans l'orange commun. Les couleurs de Lucie sont redéfinies pour cette page seulement
 * (variables posées sur l'enveloppe), si bien que le simulateur, partagé avec Lucie, prend ces teintes sans rien savoir.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SimulateurSalles from '../components/SimulateurSalles.jsx';

const C = { marine: '#23406B', orange: '#EEA83B', ciel: '#4AA8DE', vert: '#6AA843', bleu: '#3C93CE', rouge: '#D2334A', violet: '#8E3A8F' };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(' ');
// Les couleurs de Lucie, pour cette page : le marine commun aux deux logos, l'orange pour ce qui attend, le rouge de la HELB pour
// ce qui déborde, le vert de la HELB pour ce qui va bien.
const THEME = {
  '--c-principal': C.marine, '--c-principal-rgb': hex(C.marine), '--e-principal-700': hex('#1A3152'), '--e-principal-400': hex('#5E7BA3'), '--e-principal-50': hex('#EEF2F8'),
  '--c-attente': C.orange, '--c-refuse': C.rouge, '--c-reussi': C.vert, '--c-disponible': C.bleu, '--c-titre': C.marine,
  '--page-fond': '#F6F8FB', background: '#F6F8FB',
};

/** Les arcs : quatre couleurs de l'Institut et de la HELB de chaque côté, comme les deux logos posés face à face. */
function Arcs({ className = '' }) {
  const arcs = [C.orange, C.ciel, C.marine, C.vert, C.bleu, C.rouge, C.violet];
  return (
    <svg viewBox="0 0 220 120" className={className} aria-hidden="true">
      {arcs.map((c, i) => {
        const r = 108 - i * 9;
        return <path key={c} d={`M ${110 - r} 118 A ${r} ${r} 0 0 1 ${110 + r * 0.62} ${118 - r * 0.78}`} fill="none" stroke={c} strokeWidth="4.2" strokeLinecap="round" />;
      })}
    </svg>
  );
}

function Tete({ nom }) {
  return (
    <header className="relative overflow-hidden bg-white border-b" style={{ borderColor: '#E3E8F0' }}>
      <Arcs className="absolute -right-6 -bottom-2 w-56 opacity-90 hidden sm:block" />
      <div className="relative max-w-6xl mx-auto px-4 py-5 flex items-center gap-4">
        <Arcs className="w-14 shrink-0 sm:hidden" />
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] font-semibold uppercase tracking-[.14em]" style={{ color: C.marine }}>Campus Erasme</div>
          <div className="text-[26px] font-extrabold" style={{ color: C.orange }}>Ilya Prigogine</div>
          <div className="text-[13px] text-slate-500 mt-0.5">Institut Ilya Prigogine · HELB Ilya Prigogine{nom ? ` — ${nom}` : ''}</div>
        </div>
      </div>
      <div className="flex h-1" aria-hidden="true">{Object.values(C).map(c => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
    </header>
  );
}

export default function SallesPubliques() {
  const { jeton } = useParams();
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  useEffect(() => {
    document.title = 'Les salles du campus Erasme';
    fetch(`/api/simulateur-salles/public/${encodeURIComponent(jeton || '')}`)
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Ce lien ne s’ouvre pas.'); setD(j); })
      .catch(e => setErreur(e.message));
  }, [jeton]);
  return (
    <div className="min-h-screen" style={THEME}>
      <Tete nom={d?.nom} />
      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {erreur && <div className="carte px-4 py-4 text-sm">{erreur}</div>}
        {!erreur && !d && <div className="text-second text-slate-500">Chargement…</div>}
        {d && (<>
          <div className="space-y-1">
            <h1 className="text-[22px] font-bold" style={{ color: C.marine }}>Les salles du campus : qui occupe quoi, et comment mieux répartir</h1>
            <p className="text-sm text-slate-600 max-w-3xl">Choisissez un créneau : chaque salle de cours montre le cours qui l’occupe et son remplissage. Cliquez un cours, puis une
              autre salle, pour l’y déplacer ou échanger les deux ; ou laissez proposer une meilleure répartition. C’est une simulation : rien n’est modifié dans Hyperplanning.</p>
          </div>
          <SimulateurSalles donnees={d.donnees} />
        </>)}
      </main>
      <footer className="max-w-6xl mx-auto px-4 pb-8 pt-2 text-mention text-slate-400">
        Un outil commun de l’Institut Ilya Prigogine et de la HELB Ilya Prigogine, calculé par Lucie. Lien personnel : ne le transférez pas.
      </footer>
    </div>
  );
}
