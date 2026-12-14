// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'HORAIRE DES LOCAUX DU CAMPUS — trois faces d'un même horaire, posé sur l'export Hyperplanning d'une simulation :
 *  1. La grille du campus : les salles en lignes, la semaine en colonnes (jour × plage) ; glisser une séance vers une autre case.
 *  2. L'agenda : une salle ou une formation à l'échelle des heures ; glisser au quart d'heure, d'un jour à l'autre.
 *  3. Les changements : le registre (avant / après, semaines, vérification, qui), la validation et le fichier pour Hyperplanning.
 * Chaque geste ouvre la fenêtre de la séance : salle, jour, heures, et POUR QUELLES SEMAINES. Un conflit se nomme, il ne s'empêche pas.
 *
 * Dans Lucie (`simulationId`) : direction et secrétariat. Par le lien (`jeton`, `code`) : lecture pour la HELB, écriture pour l'ASBL
 * — le nom donné une fois signe chaque geste. Serveur : `routes/simulateurSalles.js`, `lib/horaireCampus.js`.
 */
import { codeLocal } from '../lib/plansCampus';
import { sectionDeFormation } from '../lib/entitesSalles.js';
import { sectionBlocDe } from '../lib/statsSalles.js';
import { teinteCours, styleTuileCours, couleurCursus, cursusDe } from '../lib/teinteCours.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useResteFenetre } from './PlansVolumes.jsx';
import { IconChevronLeft, IconChevronRight, IconPlus, IconFileSpreadsheet, IconLock, IconLockOpen, IconCalendarEvent } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { demander, saisir } from '../lib/dialogue.jsx';
import { EnteteCarte, Encadre, PastilleEtat, TuileEtat, Tableau, TableauEntete, Th, Td, Tr, TableauVide, Fenetre } from './ui.jsx';

export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const COURTS = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
// Les plages de la grille : celles du simulateur (la dernière, le soir, jusqu'à 21 h 30).
const PLAGES = [[480, 600], [615, 735], [795, 915], [930, 1050], [1065, 1290]];
const NOMS_PLAGES = ['8 h', '10 h 15', '13 h 15', '15 h 30', '17 h 45'];
const H0 = 480, H1 = 1290, PX = 0.8;   // l'agenda : 8 h → 21 h 30, 0,8 px par minute
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const enMin = t => { const m = /^(\d{1,2})[:hH](\d{2})?$/.exec(String(t || '').trim()); return m ? +m[1] * 60 + +(m[2] || 0) : null; };
const recouvre = (a, b) => a.j === b.j && a.h1 < b.h2 && b.h1 < a.h2;
const frDate = s => (s ? new Date(s.replace(' ', 'T') + (s.length > 10 ? 'Z' : '')).toLocaleDateString('fr-BE') : '');
const court = l => (l.dip || l.mat || '').split(',')[0].trim();
const periode = ws => { const s = [...new Set(ws)].sort((a, b) => a - b), o = []; for (let i = 0; i < s.length; i++) { let k = i; while (k + 1 < s.length && s[k + 1] === s[k] + 1) k++; o.push(k > i ? `${s[i]}-${s[k]}` : `${s[i]}`); i = k; } return o.join(', '); };

/** Les conflits d'une semaine : deux séances dans la même salle au même moment ; une même formation à deux endroits (à vérifier : des groupes). */
function conflitsDe(lignes, w) {
  const sem = lignes.filter(l => l.ws.includes(w)), salle = [], formation = [];
  for (let i = 0; i < sem.length; i++) for (let k = i + 1; k < sem.length; k++) {
    const a = sem[i], b = sem[k];
    if (!recouvre(a, b)) continue;
    const s = a.sal.find(x => b.sal.includes(x));
    if (s) salle.push({ a, b, s });
    else if (a.dip && a.dip === b.dip && !a.p && !b.p && a.ri !== b.ri && a.mat !== b.mat) formation.push({ a, b });
  }
  return { salle, formation };
}

export default function HoraireCampus({ simulationId, jeton, code, donnees, onDonnees, face: faceFixe = null, onFace = null, horaire = null, onHoraire = null, salle = null, sansChoix = false }) {
  const publicLien = !simulationId;
  // Dans l'outil « Locaux du campus », l'horaire est chargé par l'outil (`horaire`) et chaque geste le lui rend (`onHoraire`).
  const [h, setH] = useState(horaire);
  useEffect(() => { if (horaire) setH(horaire); }, [horaire]);
  useEffect(() => { if (h && h !== horaire) onHoraire?.(h); }, [h]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [erreur, setErreur] = useState(null);
  const [faceChoisie, setFace] = useState('grille');
  const face = faceFixe || faceChoisie;
  const semaines = donnees?.semaines || [];
  const [w, setW] = useState(() => semaines[0]?.w ?? 1);
  const [edition, setEdition] = useState(null);   // { ligne, init } ou { ponctuelle: true, init }
  const [occupe, setOccupe] = useState(false);
  const [auteur, setAuteur] = useState(() => { try { return sessionStorage.getItem('salles.auteur') || ''; } catch { return ''; } });

  const base = publicLien ? `/api/simulateur-salles/public/${encodeURIComponent(jeton || '')}` : `/api/simulateur-salles/${simulationId}`;
  const entetes = (corps) => ({
    ...(publicLien ? { ...(code ? { 'X-Code-Acces': code } : {}), ...(auteur ? { 'X-Auteur': encodeURIComponent(auteur) } : {}) } : authHeaders()),
    ...(corps ? { 'Content-Type': 'application/json' } : {}),
  });
  const appel = (url, o = {}) => fetch(`${base}${url}`, { ...o, headers: entetes(o.body) })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; });
  const charger = () => appel('/horaire').then(setH).catch(e => setErreur(e.message));
  useEffect(() => { if (!horaire) charger(); }, [simulationId, jeton]);   // eslint-disable-line react-hooks/exhaustive-deps

  const ecriture = !!h?.ecriture && h?.etat?.etat !== 'valide';
  const geste = async (url, o) => {
    if (publicLien && !auteur.trim()) {
      const n = await saisir({ message: 'Votre nom : il signe chaque changement que vous posez.', indice: 'Prénom Nom' });
      if (!n?.trim()) return false;
      setAuteur(n.trim()); try { sessionStorage.setItem('salles.auteur', n.trim()); } catch { /* sans stockage */ }
      o = { ...o, headers: { 'X-Auteur': encodeURIComponent(n.trim()) } };
    }
    setOccupe(true); setErreur(null);
    try {
      const r = await fetch(`${base}${url}`, { ...o, headers: { ...entetes(o.body), ...(o.headers || {}) } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setH(x => ({ ...j.horaire, ecriture: x?.ecriture ?? j.horaire.ecriture }));
      if (j.donnees) onDonnees?.(j.donnees);
      return true;
    } catch (e) { setErreur(e.message); return false; } finally { setOccupe(false); }
  };
  const poser = corps => geste('/horaire/changement', { method: 'POST', body: JSON.stringify(corps) });
  const retirer = async c => { if (await demander(`Retirer ce changement ? La séance reprend ce qu’elle était avant.`)) geste(`/horaire/changement/${c.id}`, { method: 'DELETE' }); };
  const valider = async () => { if (await demander(`Valider l’horaire ? Les ${actifs.length} changements sont alors gelés ; le fichier pour Hyperplanning les reprend. Pour modifier encore, il faudra le rouvrir avec un motif.`)) geste('/horaire/valider', { method: 'POST' }); };
  const rouvrir = async () => { const m = await saisir({ message: 'Pourquoi rouvrir l’horaire validé ?', indice: 'par exemple : un cours oublié' }); if (m?.trim()) geste('/horaire/rouvrir', { method: 'POST', body: JSON.stringify({ motif: m }) }); };
  const fichier = async () => {
    try {
      const r = await fetch(`${base}/horaire.xlsx`, { headers: entetes() });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Le fichier n’est pas sorti.');
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'Horaire_campus_changements.xlsx'; a.click();
    } catch (e) { setErreur(e.message); }
  };

  // L'effectif d'une séance : celui que la simulation lui donne (ligne d'export), puis les places de la salle.
  const effectifs = useMemo(() => {
    const m = new Map();
    Object.values(donnees?.slots || {}).forEach(l => l.forEach(x => { if (x[5] != null && x[3] != null && !m.has(x[5])) m.set(x[5], x[3]); }));
    return m;
  }, [donnees]);
  const places = useMemo(() => Object.fromEntries((h?.salles || []).map(s => [s.nom, s.places])), [h]);
  const actifs = (h?.changements || []).filter(c => !c.retire_le);
  const conflits = useMemo(() => (h ? conflitsDe(h.lignes, w) : { salle: [], formation: [] }), [h, w]);
  const enConflit = useMemo(() => new Set(conflits.salle.flatMap(c => [c.a.k, c.b.k])), [conflits]);
  const trop = l => { const e = effectifs.get(l.ri), p = places[l.sal[0]]; return e != null && p != null && e * 0.8 > p ? Math.round(e * 0.8 - p) : 0; };

  if (erreur && !h) return <Encadre etat="corriger">{erreur}</Encadre>;
  if (!h) return <p className="text-sm text-slate-500">Chargement de l’horaire…</p>;

  const iw = semaines.findIndex(s => s.w === w);
  const sem = semaines[iw];
  const ouvrir = (ligne, init = {}) => setEdition({ ligne, init });
  const etiquetteSemaine = s => (s ? `S${s.w}${s.lundi ? ` — semaine du ${frDate(s.lundi)}` : ''}` : '');

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 flex-nowrap overflow-x-auto pb-1">
        {!faceFixe && <div className="flex gap-4 flex-none" role="tablist" aria-label="Grille, agenda ou changements">
          {[['grille', 'La grille du campus'], ['agenda', 'L’agenda'], ['changements', `Les changements (${actifs.length})`]].map(([v, l]) => (
            <button key={v} type="button" role="tab" aria-selected={face === v} onClick={() => setFace(v)} className={face === v ? 'onglet-page onglet-page-actif' : 'onglet-page'}>{l}</button>))}
        </div>}
        {!sansChoix && (faceFixe === 'grille' || faceFixe === 'agenda') ? <div className="segments flex-none" role="group" aria-label="Grille ou agenda">
          {[['grille', 'La grille du campus'], ['agenda', 'L’agenda d’une salle']].map(([v, l]) => <button key={v} type="button" aria-pressed={face === v} onClick={() => onFace?.(v)}>{l}</button>)}
        </div> : null}
        {face !== 'changements' && <div className="flex items-center gap-1 flex-none">
          <button type="button" className="bouton controle" aria-label="Semaine précédente" disabled={iw <= 0} onClick={() => setW(semaines[iw - 1].w)}><IconChevronLeft size={16} /></button>
          <select className="controle" aria-label="Semaine" value={w} onChange={e => setW(Number(e.target.value))}>
            {semaines.map(s => <option key={s.w} value={s.w}>{etiquetteSemaine(s)}</option>)}
          </select>
          <button type="button" className="bouton controle" aria-label="Semaine suivante" disabled={iw < 0 || iw >= semaines.length - 1} onClick={() => setW(semaines[iw + 1].w)}><IconChevronRight size={16} /></button>
        </div>}
        <div className="flex-1" />
        {!sansChoix && <>{h.etat?.etat === 'valide'
          ? <PastilleEtat etat="reussi" title={`par ${h.etat.valide_par}`}>Validé le {frDate(h.etat.valide_le)}</PastilleEtat>
          : <PastilleEtat etat="neutre">Brouillon</PastilleEtat>}
        {ecriture && <button type="button" className="bouton controle flex-none" disabled={occupe} onClick={() => setEdition({ ponctuelle: true, init: { j: 0, debut: '09:00', fin: '11:00', ws: [w] } })}><IconPlus size={15} /> Réservation ponctuelle</button>}
        {h.ecriture && <button type="button" className="bouton bouton-sortir controle flex-none" onClick={fichier} disabled={!actifs.length}><IconFileSpreadsheet size={15} /> Fichier pour Hyperplanning</button>}</>}
      </div>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {publicLien && h.ecriture && !sansChoix && <p className="text-second text-slate-500">Vous pouvez modifier cet horaire{auteur ? ` (vos changements sont signés « ${auteur} »)` : ''}. Rien n’est écrit dans Hyperplanning : le fichier des changements s’y reporte.</p>}

      {face === 'grille' && <Grille h={h} w={w} enConflit={enConflit} trop={trop} ecriture={ecriture} ouvrir={ouvrir}
        reserver={(sal, j, b) => setEdition({ ponctuelle: true, init: { sal, j, debut: hm(PLAGES[b][0]), fin: hm(PLAGES[b][1]), ws: [w] } })} />}
      {/* Consulter (sansChoix) : on lit, une séance ne s'ouvre pas — on la retouche dans « Préparer l'horaire → Retoucher ». */}
      {face === 'section' && <HoraireSection h={h} w={w} lundi={sem?.lundi} enConflit={enConflit} ouvrir={sansChoix ? null : ouvrir} />}
      {face === 'agenda' && <Agenda salle={salle} h={h} w={w} enConflit={enConflit} trop={trop} ecriture={ecriture && !sansChoix} ouvrir={sansChoix ? () => {} : ouvrir} conflits={conflits} seulLire={sansChoix} />}
      {face === 'changements' && <Changements h={h} actifs={actifs} ecriture={ecriture} retirer={retirer} valider={valider} rouvrir={rouvrir} occupe={occupe} />}

      {face !== 'changements' && !sansChoix && (conflits.salle.length > 0 || conflits.formation.length > 0) && (
        <div className="carte">
          <EnteteCarte titre={`À régler en ${etiquetteSemaine(sem)}`} sous="Deux séances dans la même salle au même moment ; une même formation à deux endroits (des groupes, peut-être)." />
          <div className="divide-y divide-slate-100">
            {conflits.salle.map((c, i) => (
              <button key={`s${i}`} type="button" className="w-full text-left px-4 py-2 text-sm hover:bg-slate-50 flex gap-2 items-baseline" onClick={() => ouvrir(c.b)}>
                <PastilleEtat etat="corriger">Salle</PastilleEtat>
                <span><b>{JOURS[c.a.j]} {hm(Math.max(c.a.h1, c.b.h1))}</b> — {c.s} : {court(c.a)} ({c.a.mat}) et {court(c.b)} ({c.b.mat})</span>
              </button>))}
            {conflits.formation.slice(0, 30).map((c, i) => (
              <button key={`f${i}`} type="button" className="w-full text-left px-4 py-2 text-sm hover:bg-slate-50 flex gap-2 items-baseline" onClick={() => ouvrir(c.b)}>
                <PastilleEtat etat="surveiller">À vérifier</PastilleEtat>
                <span><b>{JOURS[c.a.j]} {hm(Math.max(c.a.h1, c.b.h1))}</b> — {court(c.a)} en {c.a.sal[0]} ({c.a.mat}) et en {c.b.sal[0]} ({c.b.mat})</span>
              </button>))}
          </div>
        </div>)}

      {edition && <FenetreSeance edition={edition} h={h} w={w} semaines={semaines} effectifs={effectifs} places={places} ecriture={ecriture} occupe={occupe}
        onFermer={() => setEdition(null)} poser={async c => { if (await poser(c)) setEdition(null); }} />}
    </div>
  );
}

/* ─── 1. La grille du campus ─── */
function Grille({ h, w, enConflit, trop, ecriture, ouvrir, reserver }) {
  const [bat, setBat] = useState('');
  const [q, setQ] = useState('');
  const [glisse, setGlisse] = useState(null);
  const semaine = useMemo(() => h.lignes.filter(l => l.ws.includes(w)), [h, w]);
  const batiments = useMemo(() => [...new Set(h.salles.map(s => s.nom.charAt(0)))].sort(), [h]);
  const cherche = q.trim().toLowerCase();
  const trouve = l => !cherche || `${l.mat} ${l.dip}`.toLowerCase().includes(cherche);
  const jours = semaine.some(l => l.j === 5) ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4];
  const salles = h.salles.filter(s => (!bat || s.nom.startsWith(bat)) && (!cherche || semaine.some(l => l.sal.includes(s.nom) && trouve(l))));
  const dans = (s, j, b) => semaine.filter(l => l.j === j && l.sal.includes(s) && Math.min(l.h2, PLAGES[b][1]) - Math.max(l.h1, PLAGES[b][0]) >= 30);
  const deposer = (s, j, b) => {
    if (!glisse) return;
    const d = glisse.h2 - glisse.h1, debut = PLAGES[b][0];
    ouvrir(glisse, { sal: s, j, debut: hm(debut), fin: hm(debut + d), depuis: w });
    setGlisse(null);
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto">
        <select className="controle" aria-label="Bâtiment" value={bat} onChange={e => setBat(e.target.value)}>
          <option value="">Tous les bâtiments</option>{batiments.map(b => <option key={b} value={b}>Bâtiment {b}</option>)}
        </select>
        <input className="controle w-72" placeholder="Chercher un cours, une formation…" value={q} onChange={e => setQ(e.target.value)} aria-label="Chercher" />
        <span className="flex-1" />
        <span className="text-mention text-slate-500 flex gap-3 flex-none">
          <span><span className="inline-block w-2.5 h-2.5 rounded-full align-middle" style={{ background: 'var(--c-disponible)' }} /> modifié</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full align-middle" style={{ background: 'var(--c-refuse)' }} /> conflit</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full align-middle" style={{ background: 'var(--c-attente)' }} /> étudiants sans place</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full align-middle border border-dashed border-slate-500" /> réservation</span>
        </span>
      </div>
      <div className="carte overflow-x-auto">
        <table className="text-mention border-collapse" style={{ minWidth: 170 + jours.length * 190 }}>
          <thead>
            <tr className="tab-entete">
              <th className="cellule px-3 text-left sticky left-0 z-10" style={{ background: 'var(--c-fond_entete, #EEF2F7)', width: 170 }}>Salle (places)</th>
              {jours.map(j => <th key={j} className="cellule px-2 text-left border-l border-slate-200">{JOURS[j]}
                <div className="grid grid-cols-5 font-normal text-slate-500">{NOMS_PLAGES.map(n => <span key={n}>{n}</span>)}</div></th>)}
            </tr>
          </thead>
          <tbody>
            {!salles.length && <tr><td colSpan={1 + jours.length} className="px-4 py-6 text-center text-sm text-slate-400">Aucune salle ne correspond.</td></tr>}
            {salles.map(s => (
              <tr key={s.nom} className="border-t border-slate-100">
                <th scope="row" className="px-3 py-1.5 text-left font-semibold text-second sticky left-0 bg-white z-10 whitespace-nowrap">{s.nom}
                  <div className="font-normal text-slate-500">{s.places != null ? `${s.places} places` : 'places ?'}</div></th>
                {jours.map(j => (
                  <td key={j} className="border-l border-slate-200 p-1">
                    <div className="grid grid-cols-5 gap-0.5">
                      {PLAGES.map((_, b) => {
                        const l = dans(s.nom, j, b), x = l[0];
                        const conf = l.length > 1 || (x && enConflit.has(x.k));
                        const bord = !x ? null : conf ? 'var(--c-refuse)' : trop(x) ? 'var(--c-attente)' : x.chg ? 'var(--c-disponible)' : null;
                        return (
                          <button key={b} type="button" draggable={!!x && ecriture && x.ri != null}
                            onDragStart={() => setGlisse(x)} onDragEnd={() => setGlisse(null)}
                            onDragOver={e => { if (glisse) e.preventDefault(); }} onDrop={() => deposer(s.nom, j, b)}
                            onClick={() => (x ? ouvrir(x) : ecriture && reserver(s.nom, j, b))}
                            title={x ? l.map(y => `${y.mat} — ${y.dip} · ${hm(y.h1)}-${hm(y.h2)}`).join('\n') : ecriture ? `Libre — réserver ${s.nom}, ${JOURS[j]} ${NOMS_PLAGES[b]}` : 'Libre'}
                            className={`h-9 rounded text-left px-1 leading-tight overflow-hidden ${x && !trouve(x) ? 'opacity-30' : ''}`}
                            style={{
                              fontSize: 10,
                              background: !x ? 'rgb(var(--gris-50, 248 250 252))' : x.p ? '#fff' : 'rgb(var(--c-principal-rgb) / .09)',
                              border: x?.p ? '1px dashed rgb(100 116 139)' : bord ? `2px solid ${bord}` : '1px solid transparent',
                              outline: glisse && !x ? '1px dashed var(--c-disponible)' : undefined,
                            }}>
                            {x ? <>{court(x)}{l.length > 1 && <b> +{l.length - 1}</b>}</> : ''}
                          </button>);
                      })}
                    </div>
                  </td>))}
              </tr>))}
          </tbody>
        </table>
      </div>
      <p className="text-mention text-slate-500">Un clic sur une séance l’ouvre ; glisser une séance sur une autre case propose de la déplacer (salle, jour, plage){ecriture ? ' ; un clic sur une case libre la réserve' : ''}.</p>
    </div>
  );
}


/* ─── L'horaire d'une section : la semaine entière, comme l'Horaire de la semaine de Lucie ───
   (Charles, 14/12 : « un vrai horaire par section, comme dans Lucie ; agenda complet mode semaine »).
   Les jours en colonnes, chaque jour partagé entre les blocs de la section ; une tuile par séance, à la teinte de son cours,
   avec le cours, l'heure, la salle et le groupe. Un clic ouvre la séance (déplacer, changer de salle, pour quelles semaines). */
function HoraireSection({ h, w, lundi = null, enConflit, ouvrir }) {
  const dateDuJour = j => { if (!lundi) return ''; const d = new Date(`${String(lundi).slice(0, 10)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + j); return ` ${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
  const formations = useMemo(() => [...new Set(h.lignes.map(l => l.dip).filter(Boolean))], [h]);
  const secDe = useMemo(() => { const m = new Map(); formations.forEach(f => m.set(f, sectionDeFormation(f))); return m; }, [formations]);
  const sections = useMemo(() => { const m = new Map(); for (const x of secDe.values()) if (x && !m.has(x.code)) m.set(x.code, x);
    return [...m.values()].sort((a, b) => (a.entite === 'iip' ? 0 : 1) - (b.entite === 'iip' ? 0 : 1) || a.nom.localeCompare(b.nom, 'fr')); }, [secDe]);
  const [sec, setSec] = useState(() => { try { return localStorage.getItem('lucie.campus.section') || ''; } catch { return ''; } });
  const code = sections.some(x => x.code === sec) ? sec : sections[0]?.code || '';
  useEffect(() => { try { localStorage.setItem('lucie.campus.section', code); } catch { /* */ } }, [code]);
  const blocDe = d => sectionBlocDe(d).bloc || 'Autres';
  const toutes = h.lignes.filter(l => secDe.get(l.dip)?.code === code);
  const blocs = [...new Set(toutes.map(l => blocDe(l.dip)))].sort((a, b) => (a === 'Autres') - (b === 'Autres') || a.localeCompare(b, 'fr', { numeric: true }));
  const [filtre, setFiltre] = useState(() => { try { return localStorage.getItem('lucie.campus.bloc') || ''; } catch { return ''; } });
  useEffect(() => { try { localStorage.setItem('lucie.campus.bloc', filtre); } catch { /* */ } }, [filtre]);
  const vus = filtre === 'tous' ? blocs : blocs.includes(filtre) ? [filtre] : blocs.slice(0, 1);
  const semaine = toutes.filter(l => l.ws.includes(w) && vus.includes(blocDe(l.dip)));
  const jours = semaine.some(l => l.j === 5) ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4];
  const debut = Math.min(H0, ...semaine.map(l => l.h1)), fin = Math.max(1080, ...semaine.map(l => l.h2));
  // La semaine tient dans la fenêtre (Charles : « on doit rester sur une page »).
  const refGrille = useRef(null);
  const reste = useResteFenetre(refGrille, 60, 300);
  const PXS = Math.max(0.42, Math.min(1.1, (reste - 50) / Math.max(60, fin - debut)));
  const H = (fin - debut) * PXS;
  // Des séances qui se chevauchent dans une colonne (des groupes) se rangent côte à côte.
  const couloirs = liste => { const l = [...liste].sort((a, b) => a.h1 - b.h1 || a.h2 - b.h2), f = [];
    const r = l.map(x => { let c = f.findIndex(t => t <= x.h1); if (c < 0) { c = f.length; f.push(0); } f[c] = x.h2; return { x, c }; });
    return r.map(o => ({ ...o, n: Math.max(...r.filter(y => y.x.h1 < o.x.h2 && o.x.h1 < y.x.h2).map(y => y.c)) + 1 })); };
  const groupe = d => { const reste = String(d || '').replace(/^.*?bloc\s*\d+/i, '').replace(/^[\s·,-]+/, '').trim(); return reste; };
  const heures = Math.round(semaine.reduce((t, l) => t + (l.h2 - l.h1), 0) / 60);
  const largeurBloc = vus.length > 2 ? 120 : 160;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 flex-nowrap overflow-x-auto">
        <span className="text-second font-semibold flex-none">Classe</span>
        <select className="controle flex-none min-w-64" aria-label="Classe" value={`${code}|${filtre}`} onChange={e => { const [c, b] = e.target.value.split('|'); setSec(c); setFiltre(b); }}>
          {sections.map(x => { const bl = [...new Set(h.lignes.filter(l => secDe.get(l.dip)?.code === x.code).map(l => blocDe(l.dip)))].sort((a, b) => (a === 'Autres') - (b === 'Autres') || a.localeCompare(b, 'fr', { numeric: true }));
            return <optgroup key={x.code} label={`${x.nom} — ${x.entite === 'iip' ? 'IIP' : x.entite === 'helb' ? 'HELB' : x.entite.toUpperCase()}`}>
              {bl.map(b => <option key={b} value={`${x.code}|${b}`}>{x.nom} {b === 'Autres' ? '(sans bloc)' : b}</option>)}
              {bl.length > 1 && <option value={`${x.code}|tous`}>{x.nom} — tous les blocs côte à côte</option>}
            </optgroup>; })}
        </select>
        <span className="flex-1" />
        <span className="text-second text-slate-500 flex-none">{semaine.length} séances · {heures} h cette semaine</span>
      </div>
      {!sections.length ? <div className="carte p-6 text-center text-slate-500">L’horaire ne nomme aucune section.</div> : (
      <div ref={refGrille} className="carte overflow-x-auto">
        <div className="grid" style={{ gridTemplateColumns: `48px repeat(${jours.length}, minmax(${vus.length * largeurBloc}px, 1fr))`, minWidth: 48 + jours.length * vus.length * largeurBloc }}>
          <div className="tab-entete border-b border-slate-200" />
          {jours.map(j => (
            <div key={j} className="tab-entete border-b border-l border-slate-200">
              <div className="px-2 pt-2 pb-1 text-second font-semibold text-center">{JOURS[j].toLowerCase()}{dateDuJour(j)}</div>
              {vus.length > 1 && <div className="grid text-mention text-slate-500" style={{ gridTemplateColumns: `repeat(${vus.length}, 1fr)` }}>
                {vus.map(b => <div key={b} className="px-2 pb-1 border-t border-slate-200 truncate">{b}</div>)}</div>}
            </div>))}
          <div className="relative" style={{ height: H }}>
            {Array.from({ length: Math.ceil((fin - debut) / 60) + 1 }, (_, i) => Math.ceil(debut / 60) + i).filter(hh => hh * 60 <= fin).map(hh => (
              <div key={hh} className="absolute right-1.5 text-mention text-slate-500" style={{ top: (hh * 60 - debut) * PXS - 6 }}>{hh} h</div>))}
          </div>
          {jours.map(j => (
            <div key={j} className="relative border-l border-slate-200 grid" style={{ height: H, gridTemplateColumns: `repeat(${vus.length}, 1fr)`,
              backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${60 * PXS - 1}px, rgb(226 232 240) ${60 * PXS - 1}px ${60 * PXS}px)`, backgroundPositionY: `${(60 - (debut % 60)) % 60 * PXS}px` }}>
              {vus.map((b, ib) => (
                <div key={b} className={`relative ${ib ? 'border-l border-dashed border-slate-200' : ''}`}>
                  {couloirs(semaine.filter(l => l.j === j && blocDe(l.dip) === b)).map(({ x, c, n }) => {
                    const g = groupe(x.dip), haut = (Math.min(x.h2, fin) - Math.max(x.h1, debut)) * PXS - 2;
                    return (
                      <button key={x.k} type="button" onClick={ouvrir ? () => ouvrir(x) : undefined} disabled={!ouvrir} title={`${x.mat}\n${x.dip}\n${hm(x.h1)}-${hm(x.h2)} · ${x.sal.join(', ') || 'sans salle'}`}
                        className="absolute flex flex-col justify-start items-stretch text-left rounded-md px-1.5 py-1 overflow-hidden text-mention leading-tight"
                        style={{ ...styleTuileCours(x.mat), top: (Math.max(x.h1, debut) - debut) * PXS + 1, height: Math.max(20, haut),
                          left: `calc(${(c / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`,
                          ...(enConflit.has(x.k) ? { outline: '2px solid var(--c-refuse)' } : {}), ...(x.chg ? { borderLeftColor: 'var(--c-disponible)' } : {}) }}>
                        <div className="flex items-start gap-1">
                          <span className="font-semibold min-w-0 flex-1" style={{ display: '-webkit-box', WebkitLineClamp: haut > 90 ? 2 : 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{x.mat}</span>
                          {g && <span className="flex-none px-1 border bg-white font-semibold" style={{ borderColor: teinteCours(x.mat), lineHeight: '1.25' }}>{g.length > 10 ? g.slice(0, 10) + '…' : g}</span>}
                        </div>
                        {haut > 40 && <div className="truncate text-slate-700">{x.sal.length ? x.sal.join(', ') : 'salle à préciser'}</div>}
                        {haut > 56 && <div className="truncate text-slate-500">{hm(x.h1).replace(':', 'h')}–{hm(x.h2).replace(':', 'h')}</div>}
                      </button>);
                  })}
                </div>))}
            </div>))}
        </div>
      </div>)}
      <p className="text-mention text-slate-500">{ouvrir ? 'Une couleur par cours (la même dans tout Lucie). Un clic sur une séance l’ouvre : la déplacer, changer de salle, pour quelles semaines. Un contour rouge : deux séances dans la même salle au même moment.' : 'Une couleur par cours (la même dans tout Lucie). Pour déplacer une séance ou changer de salle : Horaire → Retoucher.'}</p>
    </div>
  );
}

/* ─── 2. L'agenda d'une salle ou d'une formation ─── */
function Agenda({ salle = null, h, w, enConflit, trop, ecriture, ouvrir, seulLire = false }) {
  const [lecture, setLecture] = useState('salle');
  const formations = useMemo(() => [...new Set(h.lignes.map(l => l.dip).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [h]);
  // L'horaire d'une SECTION (Charles, 14/12) : toutes ses formations ensemble (TIM bloc 1, 2, 3…), une couleur par formation.
  const secDe = useMemo(() => { const m = new Map(); formations.forEach(f => m.set(f, sectionDeFormation(f))); return m; }, [formations]);
  const sections = useMemo(() => { const m = new Map(); for (const s of secDe.values()) if (s && !m.has(s.code)) m.set(s.code, s);
    return [...m.values()].sort((a, b) => (a.entite === 'iip' ? 0 : 1) - (b.entite === 'iip' ? 0 : 1) || a.nom.localeCompare(b.nom, 'fr')); }, [secDe]);
  // Ouvert depuis le plan d'un local : sa salle d'abord (même code, quelle que soit l'écriture du nom).
  const [choix, setChoix] = useState(() => ({ salle: (salle && h.salles.find(s => codeLocal(s.nom) && codeLocal(s.nom) === codeLocal(salle))?.nom) || h.salles[0]?.nom || '', formation: formations[0] || '', section: '' }));
  const [glisse, setGlisse] = useState(null);   // { ligne, decalage (minutes) }
  const val = lecture === 'section' ? (choix.section || sections[0]?.code || '') : choix[lecture];
  const dansSection = l => secDe.get(l.dip)?.code === val;
  const semaine = h.lignes.filter(l => l.ws.includes(w) && (lecture === 'salle' ? l.sal.includes(val) : lecture === 'section' ? dansSection(l) : l.dip === val));
  const formsSection = lecture === 'section' ? [...new Set(semaine.map(l => l.dip))].sort((a, b) => a.localeCompare(b, 'fr')) : [];
  const couleurForm = d => `var(--c-serie_${(formsSection.indexOf(d) % 8) + 1}, var(--c-principal))`;
  const jours = semaine.some(l => l.j === 5) ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4];
  // Des séances qui se chevauchent dans une colonne se rangent côte à côte.
  const couloirs = j => {
    const l = semaine.filter(x => x.j === j).sort((a, b) => a.h1 - b.h1), fin = [];
    return l.map(x => { let c = fin.findIndex(f => f <= x.h1); if (c < 0) { c = fin.length; fin.push(0); } fin[c] = x.h2; return { x, c }; })
      .map((o, _i, t) => ({ ...o, n: Math.max(...t.filter(y => y.x.h1 < o.x.h2 && o.x.h1 < y.x.h2).map(y => y.c)) + 1 }));
  };
  const occupees = semaine.reduce((t, l) => t + (l.h2 - l.h1), 0);
  const deposer = (e, j) => {
    if (!glisse) return;
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const d = glisse.ligne.h2 - glisse.ligne.h1;
    let debut = Math.round((H0 + y / PX - glisse.decalage) / 15) * 15;
    debut = Math.max(H0, Math.min(H1 - d, debut));
    ouvrir(glisse.ligne, { j, debut: hm(debut), fin: hm(debut + d), depuis: w });
    setGlisse(null);
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 flex-nowrap overflow-x-auto">
        <div className="segments flex-none" role="group" aria-label="Lecture">
          {[['salle', 'Une salle'], ['section', 'Une section'], ['formation', 'Une formation']].map(([v, l]) => (
            <button key={v} type="button" aria-pressed={lecture === v} onClick={() => setLecture(v)}>{l}</button>))}
        </div>
        <select className="controle" aria-label={lecture === 'salle' ? 'Salle' : lecture === 'section' ? 'Section' : 'Formation'} value={val} onChange={e => setChoix(c => ({ ...c, [lecture]: e.target.value }))}>
          {(lecture === 'salle' ? h.salles.map(s => [s.nom, `${s.nom}${s.places != null ? ` — ${s.places} places` : ''}`])
            : lecture === 'section' ? sections.map(s => [s.code, `${s.nom} (${s.entite === 'iip' ? 'IIP' : s.entite === 'helb' ? 'HELB' : s.entite.toUpperCase()})`])
            : formations.map(f => [f, f])).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <span className="flex-1" />
        <span className="text-second text-slate-500 flex-none">{lecture === 'salle' ? `Occupée ${Math.round(occupees / 60)} h cette semaine` : `${semaine.length} séances cette semaine`}</span>
      </div>
      {lecture !== 'section' && (() => { const cs = [...new Set(semaine.map(x => cursusDe(x.dip || x.mat)).filter(Boolean))];
        return cs.length > 0 && <div className="flex flex-wrap gap-x-4 gap-y-1 text-mention text-slate-600">
          {cs.map(c => <span key={c} className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3" style={{ background: couleurCursus(c) }} />{c}</span>)}</div>; })()}
      {lecture === 'section' && formsSection.length > 0 && <div className="flex flex-wrap gap-x-4 gap-y-1 text-mention text-slate-600">
        {formsSection.map(d => <span key={d} className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3" style={{ background: couleurForm(d) }} />{d}</span>)}
      </div>}
      <div className="carte overflow-x-auto">
        <div className="grid" style={{ gridTemplateColumns: `52px repeat(${jours.length}, minmax(130px, 1fr))`, minWidth: 52 + jours.length * 130 }}>
          <div className="tab-entete border-b border-slate-200" />
          {jours.map(j => <div key={j} className="tab-entete border-b border-l border-slate-200 px-2 py-2 text-second font-semibold">{JOURS[j]}</div>)}
          <div className="relative" style={{ height: (H1 - H0) * PX }}>
            {Array.from({ length: 14 }, (_, i) => 8 + i).map(hh => (
              <div key={hh} className="absolute right-1.5 text-mention text-slate-500" style={{ top: (hh * 60 - H0) * PX - 6 }}>{hh} h</div>))}
          </div>
          {jours.map(j => (
            <div key={j} className="relative border-l border-slate-200" style={{ height: (H1 - H0) * PX, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${60 * PX - 1}px, rgb(226 232 240) ${60 * PX - 1}px ${60 * PX}px)` }}
              onDragOver={e => { if (glisse) e.preventDefault(); }} onDrop={e => deposer(e, j)}>
              {couloirs(j).map(({ x, c, n }) => {
                // Le LISERÉ et le fond pâle disent le cursus ; le CONTOUR dit l'alerte (conflit, trop petite, changée).
                const cc = lecture === 'section' ? couleurForm(x.dip) : couleurCursus(x.dip || x.mat);
                const bord = enConflit.has(x.k) ? 'var(--c-refuse)' : trop(x) ? 'var(--c-attente)' : x.chg ? 'var(--c-disponible)' : `color-mix(in srgb, ${cc} 45%, #fff)`;
                const liseré = cc;
                return (
                  <button key={x.k} type="button" draggable={ecriture && x.ri != null}
                    onDragStart={e => { const r = e.currentTarget.getBoundingClientRect(); setGlisse({ ligne: x, decalage: (e.clientY - r.top) / PX }); }}
                    onDragEnd={() => setGlisse(null)} onClick={() => ouvrir(x)}
                    title={`${x.mat} — ${x.dip}\n${hm(x.h1)}-${hm(x.h2)} · ${x.sal.join(', ')}`}
                    className="absolute text-left rounded-md px-1.5 py-1 overflow-hidden text-mention leading-tight"
                    style={{ background: `color-mix(in srgb, ${cc} 12%, #fff)`, top: (Math.max(x.h1, H0) - H0) * PX + 1, height: Math.max(18, (Math.min(x.h2, H1) - Math.max(x.h1, H0)) * PX - 2),
                      left: `calc(${(c / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`,
                      border: x.p ? '1px dashed rgb(100 116 139)' : `1px solid ${bord}`, borderLeftWidth: x.p ? 1 : 4, borderLeftColor: x.p ? undefined : liseré }}>
                    <div className="font-semibold truncate">{lecture === 'salle' ? court(x) : lecture === 'section' ? `${sectionBlocDe(x.dip).bloc || x.dip} · ${x.sal[0] || ''}` : x.sal[0]}</div>
                    <div className="text-slate-500 truncate">{hm(x.h1)}-{hm(x.h2)} · {x.mat}</div>
                  </button>);
              })}
            </div>))}
        </div>
      </div>
      <p className="text-mention text-slate-500">{seulLire ? 'Pour déplacer une séance ou changer de salle : Horaire → Retoucher.' : 'Glisser une séance la déplace au quart d’heure, d’un jour à l’autre ; la fenêtre qui s’ouvre demande pour quelles semaines.'}</p>
    </div>
  );
}

/* ─── 3. Le registre des changements ─── */
function Changements({ h, actifs, ecriture, retirer, valider, rouvrir, occupe }) {
  const [voirRetires, setVoirRetires] = useState(false);
  // Vérification d'un changement : ses séances, sur toutes leurs semaines, contre le reste de l'horaire.
  const verif = useMemo(() => {
    const m = new Map();
    for (const c of actifs) {
      const miennes = h.lignes.filter(l => l.chg === c.id);
      const n = miennes.reduce((t, a) => t + h.lignes.filter(b => b.k !== a.k && recouvre(a, b) && a.sal.some(s => b.sal.includes(s))).filter(b => a.ws.some(x => b.ws.includes(x))).length, 0);
      m.set(c.id, n);
    }
    return m;
  }, [h, actifs]);
  const conflits = [...verif.values()].filter(n => n > 0).length;
  const quoi = c => c.nature === 'ponctuelle' ? 'Réservation' : c.nature === 'supprimer' ? 'Séance retirée'
    : [c.apres?.sal && 'Salle', (c.apres?.jour || c.apres?.h1 != null || c.apres?.h2 != null) && 'Horaire'].filter(Boolean).join(' et ');
  const lieu = (x = {}) => (x.sal ? `${x.sal} · ` : '') + (x.jour ? `${x.jour.slice(0, 3)}. ` : '') + (x.h1 != null ? `${hm(x.h1)}-${hm(x.h2)}` : '');
  const liste = voirRetires ? h.changements : actifs;
  const valide = h.etat?.etat === 'valide';
  return (
    <div className="space-y-3">
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <TuileEtat etat="fort" valeur={actifs.length} libelle="changements posés" precision={`dont ${actifs.filter(c => c.nature === 'ponctuelle').length} réservations ponctuelles`} />
        <TuileEtat etat={conflits ? 'corriger' : 'reussi'} valeur={conflits} libelle="changements en conflit" precision={conflits ? 'à régler avant de valider' : 'aucune salle prise deux fois'} />
        <TuileEtat etat={valide ? 'reussi' : 'neutre'} valeur={valide ? 'Validé' : 'Brouillon'} libelle={valide ? `le ${frDate(h.etat.valide_le)}` : 'en cours'} precision={valide ? `par ${h.etat.valide_par}` : 'valider gèle le lot'} />
      </div>
      <div className="carte">
        <EnteteCarte titre="Le registre des changements" sous="Chaque ligne est un geste daté et signé. Le fichier pour Hyperplanning reprend les changements actifs.">
          <label className="text-second flex items-center gap-1.5"><input type="checkbox" checked={voirRetires} onChange={e => setVoirRetires(e.target.checked)} /> Voir aussi les retirés</label>
          {h.ecriture && !valide && <button type="button" className="bouton bouton-fort" disabled={occupe || !actifs.length} onClick={valider}><IconLock size={15} /> Valider l’horaire</button>}
          {h.ecriture && valide && <button type="button" className="bouton" disabled={occupe} onClick={rouvrir}><IconLockOpen size={15} /> Rouvrir</button>}
        </EnteteCarte>
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th>Quoi</Th><Th>Cours · formation</Th><Th>Avant</Th><Th>Après</Th><Th>Semaines</Th><Th>Vérification</Th><Th>Posé par</Th><Th /></TableauEntete>
          <tbody>
            {!liste.length && <TableauVide colonnes={8}>Aucun changement encore. Ouvrez une séance dans la grille ou l’agenda.</TableauVide>}
            {liste.map(c => {
              const a = c.avant || {}, b = { ...a, ...(c.apres || {}) }, n = verif.get(c.id);
              return (
                <Tr key={c.id} className={c.retire_le ? 'opacity-50' : ''}>
                  <Td className="whitespace-nowrap font-semibold">{quoi(c)}</Td>
                  <Td>{b.mat}{b.dip ? <span className="text-slate-500"> · {b.dip}</span> : null}{c.motif ? <div className="text-slate-500">{c.motif}</div> : null}</Td>
                  <Td className="text-slate-500 whitespace-nowrap">{c.nature === 'ponctuelle' ? '—' : <s>{lieu(a)}</s>}</Td>
                  <Td className="whitespace-nowrap">{c.nature === 'supprimer' ? '—' : lieu(b)}</Td>
                  <Td className="whitespace-nowrap">{c.semaines?.length ? `S${periode(c.semaines)}` : 'toutes'}</Td>
                  <Td>{c.retire_le ? <PastilleEtat etat="indisponible">Retiré le {frDate(c.retire_le)}</PastilleEtat>
                    : c.nature === 'supprimer' ? <PastilleEtat etat="neutre">—</PastilleEtat>
                    : n ? <PastilleEtat etat="corriger">{n} conflit{n > 1 ? 's' : ''}</PastilleEtat> : <PastilleEtat etat="reussi">En ordre</PastilleEtat>}</Td>
                  <Td className="text-slate-500 whitespace-nowrap">{c.par}<div>{frDate(c.le)}</div></Td>
                  <Td>{ecriture && !c.retire_le && <button type="button" className="text-second underline" style={{ color: 'var(--c-refuse)' }} onClick={() => retirer(c)}>Retirer</button>}</Td>
                </Tr>);
            })}
          </tbody>
        </Tableau>
      </div>
      {h.journal?.length > 0 && <details className="carte">
        <summary className="px-4 py-3 cursor-pointer text-sm font-semibold">Le journal ({h.journal.length} derniers gestes)</summary>
        <div className="divide-y divide-slate-100 text-second">
          {h.journal.map((j, i) => <div key={i} className="px-4 py-1.5"><span className="text-slate-500">{frDate(j.le)} · {j.par}</span> — {j.geste.replace('_', ' ')}{j.detail ? ` : ${j.detail}` : ''}</div>)}
        </div>
      </details>}
    </div>
  );
}

/* ─── La fenêtre d'une séance : salle, jour, heures, et pour quelles semaines ─── */
function FenetreSeance({ edition, h, w, semaines, effectifs, places, ecriture, occupe, onFermer, poser }) {
  const { ligne, init = {}, ponctuelle } = edition;
  const [f, setF] = useState(() => ({
    salle: init.sal || ligne?.sal[0] || '', j: init.j ?? ligne?.j ?? 0,
    debut: init.debut || (ligne ? hm(ligne.h1) : '09:00'), fin: init.fin || (ligne ? hm(ligne.h2) : '11:00'),
    portee: ponctuelle ? 'choix' : 'apartir', choix: init.ws || [w], intitule: '', formation: '', motif: '',
  }));
  const maj = (k, v) => setF(x => ({ ...x, [k]: v }));
  const depuis = init.depuis ?? w;
  // Les semaines visées. « Toutes » = celles de ce morceau (jamais celles qu'un autre changement a déjà déplacées).
  const W = ponctuelle ? f.choix
    : f.portee === 'toutes' ? ligne.ws
    : f.portee === 'apartir' ? ligne.ws.filter(x => x >= depuis)
    : f.portee === 'seule' ? (ligne.ws.includes(depuis) ? [depuis] : [])
    : f.choix.filter(x => ligne.ws.includes(x));
  const h1 = enMin(f.debut), h2 = enMin(f.fin);
  const cand = { j: Number(f.j), h1, h2, sal: [f.salle], ws: W };
  const conflits = h1 != null && h2 != null && h2 > h1
    ? h.lignes.filter(b => b.k !== ligne?.k && !(ligne && ligne.ri != null && b.ri === ligne.ri) && recouvre(cand, b) && b.sal.includes(f.salle) && b.ws.some(x => W.includes(x)))
    : [];
  const eff = ligne ? effectifs.get(ligne.ri) : null, pl = places[f.salle];
  const change = !ligne || f.salle !== ligne.sal[0] || Number(f.j) !== ligne.j || h1 !== ligne.h1 || h2 !== ligne.h2;
  const manque = h1 == null || h2 == null ? 'Écrivez les heures comme 10:15.' : h2 <= h1 ? 'La fin vient avant le début.'
    : !W.length ? 'Choisissez au moins une semaine.' : ponctuelle && !f.intitule.trim() ? 'Dites ce qui occupe la salle.'
    : !ponctuelle && !change ? 'Rien ne change encore.' : null;
  const corps = nature => ({ nature, ri: ligne?.ri, semaines: W, salle: f.salle, jour: Number(f.j), debut: f.debut, fin: f.fin, intitule: f.intitule, formation: f.formation, motif: f.motif });
  const toutesSem = ponctuelle ? semaines.map(s => s.w) : ligne.ws;
  return (
    <Fenetre icone={IconCalendarEvent} titre={ponctuelle ? 'Réservation ponctuelle' : `${ligne.mat}`} sous={ponctuelle ? 'Une salle réservée sans cours : réunion, examen, événement, travaux' : `${ligne.dip || 'sans formation'}${eff != null ? ` · ${eff} inscrits, ${Math.round(eff * 0.8)} attendus (80 %)` : ''}${ligne.p ? ' · réservation ponctuelle' : ''}`}
      large="moyenne" onFermer={onFermer}
      pied={ecriture && <div className="flex items-center gap-2 w-full">
        {!ponctuelle && ligne.ri != null && <button type="button" className="bouton bouton-detruire" disabled={occupe || !W.length}
          onClick={async () => { if (await demander(`Retirer cette séance pour ${W.length} semaine${W.length > 1 ? 's' : ''} (S${periode(W)}) ?`)) poser(corps('supprimer')); }}>Retirer la séance</button>}
        <span className="flex-1 min-w-0 text-second text-slate-500 truncate">{manque}</span>
        <button type="button" className="bouton" onClick={onFermer}>Annuler</button>
        <button type="button" className="bouton bouton-fort" disabled={occupe || !!manque} onClick={() => poser(corps(ponctuelle ? 'ponctuelle' : 'modifier'))}>
          {occupe ? 'Lucie recompose…' : ponctuelle ? 'Réserver' : 'Enregistrer le changement'}</button>
      </div>}>
      <fieldset disabled={!ecriture || (ligne && ligne.ri == null)} className="space-y-3 text-sm">
        {ligne?.p ? <p className="text-slate-500">Une réservation ponctuelle se retire dans « Les changements ».</p> : null}
        {ponctuelle && <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1"><span className="text-slate-500">Ce qui occupe la salle</span><input className="controle" value={f.intitule} onChange={e => maj('intitule', e.target.value)} placeholder="Conseil des études" maxLength={120} /></label>
          <label className="flex flex-col gap-1"><span className="text-slate-500">Formation (facultatif)</span><input className="controle" value={f.formation} onChange={e => maj('formation', e.target.value)} maxLength={80} /></label>
        </div>}
        <label className="flex flex-col gap-1"><span className="text-slate-500">Salle</span>
          <select className="controle" value={f.salle} onChange={e => maj('salle', e.target.value)}>
            {!f.salle && <option value="">— choisir —</option>}
            {h.salles.map(s => <option key={s.nom} value={s.nom}>{s.nom}{s.places != null ? ` — ${s.places} places` : ''}</option>)}
          </select></label>
        <div className="grid grid-cols-3 gap-3">
          <label className="flex flex-col gap-1"><span className="text-slate-500">Jour</span>
            <select className="controle" value={f.j} onChange={e => maj('j', Number(e.target.value))}>{JOURS.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>
          <label className="flex flex-col gap-1"><span className="text-slate-500">De</span><input className="controle" inputMode="numeric" value={f.debut} onChange={e => maj('debut', e.target.value)} placeholder="10:15" /></label>
          <label className="flex flex-col gap-1"><span className="text-slate-500">À</span><input className="controle" inputMode="numeric" value={f.fin} onChange={e => maj('fin', e.target.value)} placeholder="12:15" /></label>
        </div>
        <fieldset className="border border-slate-200 rounded-champ px-3 py-2 space-y-1">
          <legend className="px-1 text-second text-slate-500">Pour quelles semaines ?</legend>
          {!ponctuelle && [['toutes', `Toutes ses semaines (S${periode(ligne.ws)})`], ['apartir', `À partir de la semaine ${depuis}`], ['seule', `La semaine ${depuis} seulement`], ['choix', 'Au choix']].map(([v, l]) => (
            <label key={v} className="flex items-center gap-2"><input type="radio" name="portee" checked={f.portee === v} onChange={() => maj('portee', v)} /> {l}</label>))}
          {(ponctuelle || f.portee === 'choix') && <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
            {toutesSem.map(x => <label key={x} className="flex items-center gap-1 text-second"><input type="checkbox" checked={f.choix.includes(x)}
              onChange={e => maj('choix', e.target.checked ? [...f.choix, x] : f.choix.filter(y => y !== x))} /> S{x}</label>)}
          </div>}
        </fieldset>
        <label className="flex flex-col gap-1"><span className="text-slate-500">Motif (facultatif)</span><input className="controle" value={f.motif} onChange={e => maj('motif', e.target.value)} maxLength={500} placeholder="par exemple : groupe trop grand pour la classe" /></label>
      </fieldset>
      <div className="space-y-2 mt-3">
        {conflits.length > 0 && <Encadre etat="corriger" titre="Conflit">
          {f.salle} est déjà prise : {[...new Map(conflits.map(c => [c.k, c])).values()].slice(0, 6).map(c => `${court(c)} (${c.mat}, ${hm(c.h1)}-${hm(c.h2)}, S${periode(c.ws.filter(x => W.includes(x)))})`).join(' ; ')}. Le changement s’enregistre quand même : à régler ensuite.
        </Encadre>}
        {eff != null && pl != null && <Encadre etat={eff * 0.8 > pl ? 'surveiller' : 'reussi'}>
          {pl} places pour {Math.round(eff * 0.8)} attendus{eff * 0.8 > pl ? ` : ${Math.round(eff * 0.8 - pl)} sans place.` : '.'}
        </Encadre>}
        {!conflits.length && h1 != null && h2 > h1 && W.length > 0 && <p className="text-second text-slate-500">Salle libre sur les {W.length} semaine{W.length > 1 ? 's' : ''} choisie{W.length > 1 ? 's' : ''}.</p>}
      </div>
    </Fenetre>
  );
}
