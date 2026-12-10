// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useMemo, useState } from 'react';
import {
  IconSparkles, IconChevronRight, IconRoute, IconMapPin, IconArrowRight,
} from '@tabler/icons-react';
import { Fenetre } from './ui.jsx';
import { authHeaders, getUser } from '../lib/api.js';

/**
 * LES NOUVEAUTÉS, SUR LE BUREAU. Le guide vit dans Lucie.
 *
 * UNE MISE EN PAGE, PAS UN TEXTE. Le fichier reste la source : chaque entrée porte son `data-pour`
 * (public) et son `data-date` (AAAA-MM-JJ, le jour où elle arrive dans Lucie). L'écran les range PAR
 * DATE, la plus récente en haut ; ce qui est daté après la lecture précédente porte « Nouveau ».
 */
const EDITION = '2026-11';
// Le guide d'une édition s'enrichit : la révision rallume « Nouveau » sans changer de fichier.
const REVISION = `${EDITION}.4603`;
const cleVu = () => `lucie.nouveautes.vu.${getUser()?.id || 'x'}`;

const PUBLICS = [['tous', 'Tout'], ['ens', 'Enseignants'], ['sec', 'Secrétariat'], ['coo', 'Coordinations'], ['dir', 'Direction']];

/** Le fichier, lu en parties. */
function lireGuide(texte) {
  const d = new DOMParser().parseFromString(texte, 'text/html');
  const g = d.querySelector('.guide');
  if (!g) return null;
  const li = sel => [...g.querySelectorAll(sel)].map(x => ({ html: x.innerHTML, pour: x.dataset.pour || '' }));
  const parties = [];
  for (const el of g.querySelectorAll('main > *')) {
    if (el.tagName === 'H2') parties.push({ titre: el.textContent.trim(), intro: '', cartes: [] });
    else if (el.classList.contains('intro') && parties.length) parties.at(-1).intro = el.innerHTML;
    else if (el.tagName === 'ARTICLE' && parties.length) {
      const c = el.cloneNode(true);
      const titre = c.querySelector('h3')?.textContent.trim() || '';
      const ou = c.querySelector('.ou b')?.textContent.trim() || '';
      const etiquettes = [...c.querySelectorAll('.etiquette')].map(e => ({ texte: e.textContent.trim(), essai: e.classList.contains('dev') }));
      c.querySelectorAll('h3, .ou, .etiquettes').forEach(x => x.remove());
      parties.at(-1).cartes.push({ titre, ou, etiquettes, corps: c.innerHTML, pour: el.dataset.pour || '', date: el.dataset.date || '', theme: parties.at(-1).titre });
    }
  }
  return {
    titre: g.querySelector('header h1')?.textContent.trim() || 'Quoi de neuf',
    chapeau: g.querySelector('header > p')?.textContent.trim() || '',
    version: g.querySelector('.versions')?.textContent.trim() || '',
    bref: li('.jours li'), ensuite: li('.avenir li'),
    parties: parties.filter(p => p.cartes.length),
    filtrable: !!g.querySelector('nav.filtres'),
  };
}

const voit = (pour, pub) => pub === 'tous' || pour.split(/\s+/).includes(pub);

function Chemin({ ou }) {
  const etapes = ou.split('→').map(x => x.trim()).filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-second text-slate-600">
      <IconMapPin size={14} className="text-slate-400 flex-none" />
      {etapes.map((x, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          {i > 0 && <IconArrowRight size={12} className="text-slate-300" />}
          <span className="px-2 py-0.5 rounded-champ border border-slate-200 bg-white text-iip-texte">{x}</span>
        </span>))}
    </div>
  );
}

function Carte({ c, nouveau = false }) {
  const essai = c.etiquettes.some(e => e.essai);
  return (
    <article className="bloc-etat px-4 py-3.5 flex flex-col gap-2.5" data-etat={essai ? 'surveiller' : 'disponible'}>
      {/* Une étiquette longue passe sous le titre plutôt que de l'écraser. */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
        <h3 className="titre-carte flex-1 min-w-[55%]">{c.titre}</h3>
        {nouveau && <span className="pastille-etat flex-none" data-etat="disponible">Nouveau</span>}
        {c.etiquettes.map((e, i) => (
          <span key={i} className="pastille-etat flex-none" data-etat={e.essai ? 'surveiller' : 'disponible'}>{e.texte}</span>))}
      </div>
      {c.ou && <Chemin ou={c.ou} />}
      <div className="texte-corpus" dangerouslySetInnerHTML={{ __html: c.corps }} />
    </article>
  );
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
/** Le groupe d'une date : les jours récents nommés, puis les semaines, puis les mois. */
function groupeDe(iso, auj) {
  if (!iso) return { cle: '0', titre: 'Sans date' };
  const d = new Date(`${iso}T12:00:00`);
  const ecart = Math.round((auj - d) / 86400000);
  if (ecart <= 0) return { cle: iso, titre: "Aujourd'hui" };
  if (ecart === 1) return { cle: iso, titre: 'Hier' };
  if (ecart < 7) return { cle: iso, titre: `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}` };
  return { cle: iso.slice(0, 7), titre: `${MOIS[d.getMonth()]} ${d.getFullYear()}` };
}

/** LE GUIDE PAR DATE : la plus récente en haut ; ce qui est arrivé depuis la dernière lecture porte « Nouveau ». */
function Guide({ g, luLe }) {
  const [pub, setPub] = useState('tous');
  const cartes = useMemo(() => g.parties.flatMap(p => p.cartes).filter(c => voit(c.pour, pub))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '')), [g, pub]);
  const ensuite = g.ensuite.filter(x => voit(x.pour, pub));
  const [vue, setVue] = useState('date');
  const groupes = useMemo(() => {
    const auj = new Date(); auj.setHours(12, 0, 0, 0);
    const m = new Map();
    for (const c of cartes) {
      const gr = groupeDe(c.date, auj);
      if (!m.has(gr.cle)) m.set(gr.cle, { titre: gr.titre, cartes: [] });
      m.get(gr.cle).cartes.push(c);
    }
    return [...m.values()];
  }, [cartes]);
  const nouvelles = luLe ? cartes.filter(c => c.date && c.date > luLe).length : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-1 border-b border-slate-200">
          <button type="button" onClick={() => setVue('date')}
            className={`onglet-page inline-flex items-center gap-1.5 ${vue === 'date' ? 'onglet-page-actif' : ''}`}>
            <IconSparkles size={15} /> Les nouveautés
            {nouvelles > 0 && <span className="text-mention text-slate-400 tabular-nums">{nouvelles} nouvelle{nouvelles > 1 ? 's' : ''}</span>}
          </button>
          {!!ensuite.length && (
            <button type="button" onClick={() => setVue('ensuite')}
              className={`onglet-page inline-flex items-center gap-1.5 ${vue === 'ensuite' ? 'onglet-page-actif' : ''}`}>
              <IconRoute size={15} /> Ensuite
            </button>)}
        </div>
        {g.filtrable && (
          <div className="segments" title="Voir le guide comme le reçoit ce public">
            {PUBLICS.map(([k, l]) => (
              <button key={k} type="button" onClick={() => setPub(k)}
                className={`px-3 py-1.5 text-second ${pub === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>))}
          </div>)}
      </div>

      {vue === 'date' && groupes.map(gr => (
        <section key={gr.titre} className="space-y-2">
          <div className="intertitre first-letter:uppercase">{gr.titre}</div>
          <div className="lg:columns-2 gap-3">
            {gr.cartes.map((c, i) => (
              <div key={i} className="break-inside-avoid pb-3"><Carte c={c} nouveau={!!luLe && !!c.date && c.date > luLe} /></div>))}
          </div>
        </section>))}

      {vue === 'ensuite' && (
        <div className="space-y-2">
          <p className="text-second text-slate-500">Ce qui est en préparation — pas encore dans Lucie.</p>
          {ensuite.map((x, i) => (
            <div key={i} className="bloc-etat px-4 py-2.5 flex gap-3 items-center" data-etat="neutre">
              <IconRoute size={16} className="flex-none text-slate-400" />
              <span className="text-sm" dangerouslySetInnerHTML={{ __html: x.html }} />
            </div>))}
        </div>)}
    </div>
  );
}

/** A-t-on déjà ouvert cette révision du guide ? (lu par le rail de l'accueil pour allumer son icône) */
export function nouveautesVues() {
  try { return localStorage.getItem(cleVu()) === REVISION; } catch { return false; }
}

/** LA FENÊTRE SEULE : l'ouvrir vaut lecture de la révision. */
export function FenetreNouveautes({ onFermer }) {
  const [guide, setGuide] = useState(null);   // null : pas encore lu ; false : introuvable
  // La date de la lecture précédente : ce qui est daté après porte « Nouveau ».
  const [luLe] = useState(() => { try { return localStorage.getItem(`${cleVu()}.le`) || ''; } catch { return ''; } });
  useEffect(() => {
    try {
      localStorage.setItem(cleVu(), REVISION);
      localStorage.setItem(`${cleVu()}.le`, new Date().toISOString().slice(0, 10));
    } catch { /* navigateur privé */ }
    window.dispatchEvent(new Event('lucie-nouveautes-vues'));
    fetch(`/api/documentation/nouveautes/${EDITION}`, { headers: authHeaders() })
      .then(r => (r.ok ? r.text() : '')).catch(() => '')
      .then(t => setGuide(lireGuide(t) || false));
  }, []);
  return (
    <Fenetre icone={IconSparkles} titre="Quoi de neuf dans Lucie ?" sous="Les nouveautés, de la plus récente à la plus ancienne" large="grande"
      onFermer={onFermer}
      pied={<button className="bouton bouton-fort ml-auto" onClick={onFermer}>Fermer</button>}>
      {guide == null ? <div className="text-sm text-slate-400">Chargement…</div>
        : guide === false ? <div className="text-sm text-slate-500">Le guide n’a pas pu être chargé.</div>
          : <Guide g={guide} luLe={luLe} />}
    </Fenetre>
  );
}

/** La tuile : là où il n'y a pas de rail (l'espace enseignant). */
export default function TuileNouveautes() {
  const [vu, setVu] = useState(nouveautesVues);
  const [ouvert, setOuvert] = useState(false);
  return (<>
    <button type="button" onClick={() => { setOuvert(true); setVu(true); }} data-etat={vu ? 'neutre' : 'disponible'}
      className="bloc-etat w-full text-left px-4 py-3 flex items-center gap-3 hover:brightness-[.98]">
      <IconSparkles size={22} style={{ color: 'var(--c-iip_or, #F9B619)' }} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <b className="text-sm">Quoi de neuf dans Lucie ?</b>
          {!vu && <span className="pastille-etat" data-etat="disponible">Nouveau</span>}
        </span>
        <span className="block text-second text-slate-500">Où trouver les nouveautés, comment s’en servir.</span>
      </span>
      <IconChevronRight size={16} className="text-slate-400" />
    </button>
    {ouvert && <FenetreNouveautes onFermer={() => setOuvert(false)} />}
  </>);
}
