// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useMemo, useState } from 'react';
import { IconClipboardPlus, IconEye, IconSearch, IconX } from '@tabler/icons-react';
import { authHeaders, getAnnee } from '../lib/api.js';
import { Fenetre } from './ui.jsx';

/**
 * CONFIER UNE TÂCHE — SANS PASSER PAR UNE RÉUNION, ET À PLUSIEURS.
 *
 * Le modèle le permettait depuis le début : `reunion_id` est facultatif sur la
 * table `tache`, et `tache_personne` porte un ÉQUIPAGE, pas un responsable
 * unique. Mais le seul écran qui créait des tâches était celui d'une réunion,
 * si bien qu'une consigne donnée dans un couloir n'avait nulle part où aller —
 * et « je te l'avais demandé » ne se vérifie pas.
 *
 * UNE PERSONNE, PAS UN TEXTE LIBRE. « Voir avec le secrétariat » n'engage
 * personne, et trois mois plus tard la tâche est toujours là. On choisit donc
 * des personnes — qu'elles aient un compte Lucie ou non, le personnel
 * enseignant n'en a pas.
 *
 * LA SECTION D'UN ENSEIGNANT NE S'ÉCRIT NULLE PART : elle se déduit de ce
 * qu'il enseigne cette année, et il peut en porter deux. Le filtre travaille
 * donc sur une liste, et « aucune section » est un cas normal — le secrétariat
 * et la direction n'en ont pas.
 */
const RYTHMES = { semaine: 'Chaque semaine', quinzaine: 'Toutes les deux semaines', mois_jour: 'Chaque mois, à date',
  mois_rang: 'Chaque mois, un jour de la semaine', ouvrable: 'Chaque jour ouvrable' };
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export default function ConfierTache({ onClose, onCree, initial = {} }) {
  const annee = getAnnee();
  const [personnes, setPersonnes] = useState(null);
  const [recherche, setRecherche] = useState('');
  const [section, setSection] = useState('');
  const [choisies, setChoisies] = useState(() => new Set());
  // AU COURANT, SANS EN RÉPONDRE (21 septembre 2026). Une même personne ne
  // peut pas être les deux : cocher l'un retire l'autre.
  const [informes, setInformes] = useState(() => new Set());
  const [form, setForm] = useState({
    titre: initial.titre || '', detail: initial.detail || '', echeance: initial.echeance || '', priorite: initial.priorite ?? 1,
  });
  /* LA RÉPÉTITION (3.5.977, Charles : « des rappels automatiques à des moments réguliers — vérifier l'horaire ; le membre du
     personnel DOIT cocher que c'est fait »). Lucie fait naître une occurrence à la fois, quelques jours avant son échéance. */
  const aujourdhui = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' }).slice(0, 10);
  const [rep, setRep] = useState({ rythme: '', jour_semaine: 5, jour_mois: 1, rang: 1, debut: aujourdhui, fin: '' });
  const setRepK = (k, v) => setRep(x => ({ ...x, [k]: v }));
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  useEffect(() => {
    fetch(`/api/reunions/personnes?annee=${encodeURIComponent(annee)}`,
      { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : []))
      .then(l => setPersonnes(Array.isArray(l) ? l : []))
      .catch(() => setPersonnes([]));
    // eslint-disable-next-line
  }, []);

  const sections = useMemo(() => [...new Set(
    (personnes || []).flatMap(p => p.sections || []))].sort(), [personnes]);

  const visibles = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return (personnes || []).filter(p => {
      if (section && !(p.sections || []).includes(section)) return false;
      return !q || p.nom.toLowerCase().includes(q);
    });
  }, [personnes, recherche, section]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const basculer = cle => {
    setChoisies(s => {
      const n = new Set(s);
      if (n.has(cle)) n.delete(cle); else n.add(cle);
      return n;
    });
    setInformes(s => { const n = new Set(s); n.delete(cle); return n; });
  };
  const basculerInforme = cle => {
    setInformes(s => {
      const n = new Set(s);
      if (n.has(cle)) n.delete(cle); else n.add(cle);
      return n;
    });
    setChoisies(s => { const n = new Set(s); n.delete(cle); return n; });
  };

  async function confier() {
    if (!form.titre.trim() || !choisies.size) return;
    setEnCours(true); setErreur(null);
    try {
      const repete = !!rep.rythme;
      const reponse = await fetch(repete ? '/api/reunions/taches/series' : '/api/reunions/taches', {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({
          ...(repete ? { rythme: rep.rythme, jour_semaine: Number(rep.jour_semaine), jour_mois: Number(rep.jour_mois), rang: Number(rep.rang),
            debut: rep.debut || aujourdhui, fin: rep.fin || null } : {}),
          titre: form.titre.trim(),
          detail: form.detail.trim() || null,
          echeance: form.echeance || null,
          priorite: Number(form.priorite),
          // L'ÉQUIPAGE, DANS L'ORDRE DE SÉLECTION. Le premier nommé est celui
          // qui répond de la tâche — c'est la convention de la table, on la
          // suit plutôt que d'en inventer une seconde.
          responsables: [...choisies],
          informes: [...informes],
          // Pas de réunion : c'est tout l'objet de cet écran.
          reunion_id: null,
        }),
      });
      const j = await reponse.json();
      if (!reponse.ok) throw new Error(j.error || 'Erreur');
      onCree?.(j);
      onClose?.();
    } catch (e) { setErreur(e.message); }
    finally { setEnCours(false); }
  }

  const pret = form.titre.trim() && choisies.size;

  return (
    /* L'ACTION VIT DANS LE PIED, JAMAIS DANS LE CONTENU.
       La liste des personnes défile ; un bouton posé dessous descend avec
       elle, et il faut dérouler tout le personnel pour valider trois cases
       cochées en haut. */
    <Fenetre icone={IconClipboardPlus} large="grande" onFermer={onClose}
      titre="Confier une tâche"
      sous="Elle rejoint le suivi, sans passer par une réunion"
      pied={<>
        <button onClick={confier} disabled={!pret || enCours}
          className="bouton bouton-fort disabled:opacity-40">
          {rep.rythme ? 'Confier et répéter' : choisies.size > 1 ? `Confier à ${choisies.size} personnes` : 'Confier'}
        </button>
        {!pret && (
          <span className="text-second text-amber-800">
            {!form.titre.trim() ? "Écris ce qu'il y a à faire." : 'Coche au moins une personne.'}
          </span>
        )}
        <button onClick={onClose} className="bouton ml-auto">Annuler</button>
      </>}>
      <div className="flex-1 min-h-0 flex">

        {/* ── À QUI ─────────────────────────────────────────── */}
        <div className="w-[340px] border-r border-slate-200 flex flex-col min-h-0">
          <div className="flex-none p-3 space-y-2 border-b border-slate-100">
            <div className="text-sm font-semibold text-iip-blue">À qui</div>
            <div className="text-xs text-slate-500">
              Cochez qui fait la tâche ; « au courant » pour qui doit seulement savoir qu’elle est donnée.
            </div>
            <select value={section} onChange={e => setSection(e.target.value)}
              className="controle w-full text-sm">
              <option value="">Toutes les sections</option>
              {sections.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <div className="relative">
              <IconSearch size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={recherche} onChange={e => setRecherche(e.target.value)}
                placeholder="Un nom…" className="controle controle-icone w-full text-sm" />
            </div>
          </div>

          <div className="flex-1 overflow-auto min-h-0">
            {!personnes ? (
              <div className="p-4 text-sm text-slate-400">Chargement…</div>
            ) : !visibles.length ? (
              <div className="p-4 text-sm text-slate-400">
                Personne ne correspond à ce filtre.
              </div>
            ) : visibles.map(p => (
              <label key={p.cle}
                className={`flex items-center gap-2 px-3 py-1.5 cursor-pointer
                            border-b border-slate-50 ${
                              choisies.has(p.cle) ? 'bg-iip-blue/5' : ''}`}>
                <input type="checkbox" checked={choisies.has(p.cle)}
                  onChange={() => basculer(p.cle)}
                  className="w-4 h-4 accent-iip-blue" />
                <span className="flex-1 min-w-0">
                  <span className="text-sm font-medium block truncate">{p.nom}</span>
                  <span className="block text-xs text-slate-500 truncate">
                    {(p.sections || []).join(' · ')
                      || p.role || p.statut || 'sans section'}
                  </span>
                </span>
                <button type="button"
                  onClick={e => { e.preventDefault(); basculerInforme(p.cle); }}
                  title="Tenir au courant, sans le rendre responsable"
                  className={`flex-none inline-flex items-center gap-1 rounded-champ px-1.5 h-6 text-xs border
                    ${informes.has(p.cle) ? 'bg-slate-700 text-white border-slate-700'
                      : 'border-slate-200 text-slate-400 hover:text-slate-700'}`}>
                  <IconEye size={12} /> au courant
                </button>
              </label>
            ))}
          </div>

          <div className="flex-none px-3 py-2 border-t border-slate-100
                          text-second text-slate-600 flex items-center gap-2">
            <span className="flex-1">
              {choisies.size
                ? `${choisies.size} responsable(s) — la première répond de la tâche`
                : 'Aucun responsable'}
              {informes.size ? ` · ${informes.size} au courant` : ''}
            </span>
            {(choisies.size > 0 || informes.size > 0) && (
              <button onClick={() => { setChoisies(new Set()); setInformes(new Set()); }}
                className="text-slate-400 hover:text-iip-blue" title="Tout décocher">
                <IconX size={14} />
              </button>
            )}
          </div>
        </div>

        {/* ── QUOI ──────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 p-5 space-y-3 overflow-auto">
          <label className="block text-xs">
            <span className="intertitre block mb-1">
              Quoi
            </span>
            <input autoFocus value={form.titre} className="controle w-full"
              placeholder="Ce qu'il y a à faire"
              onChange={e => set('titre', e.target.value)} />
          </label>

          <div className="grid grid-cols-2 gap-3">
            {!rep.rythme && <label className="block text-xs">
              <span className="intertitre block mb-1">
                Pour quand <span className="font-normal normal-case">(facultatif)</span>
              </span>
              <input type="date" value={form.echeance} className="controle w-full"
                onChange={e => set('echeance', e.target.value)} />
            </label>}
            <label className="block text-xs">
              <span className="intertitre block mb-1">Répéter</span>
              <select value={rep.rythme} className="controle w-full" onChange={e => setRepK('rythme', e.target.value)}>
                <option value="">Une seule fois</option>
                {Object.entries(RYTHMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="block text-xs">
              <span className="intertitre block mb-1">
                Priorité
              </span>
              <select value={form.priorite} className="controle w-full"
                onChange={e => set('priorite', e.target.value)}>
                <option value={0}>Basse</option>
                <option value={1}>Normale</option>
                <option value={2}>Haute</option>
              </select>
            </label>
          </div>

          {rep.rythme && (
            <div className="grid grid-cols-2 gap-3">
              {['semaine', 'quinzaine', 'mois_rang'].includes(rep.rythme) && (
                <label className="block text-xs"><span className="intertitre block mb-1">Le</span>
                  <div className="flex gap-2">
                    {rep.rythme === 'mois_rang' && <select value={rep.rang} className="controle" onChange={e => setRepK('rang', e.target.value)}>
                      {[[1, 'premier'], [2, 'deuxième'], [3, 'troisième'], [4, 'quatrième'], [-1, 'dernier']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
                    <select value={rep.jour_semaine} className="controle flex-1" onChange={e => setRepK('jour_semaine', e.target.value)}>
                      {JOURS.map((l, i) => <option key={i} value={i + 1}>{l}</option>)}</select>
                  </div></label>)}
              {rep.rythme === 'mois_jour' && (
                <label className="block text-xs"><span className="intertitre block mb-1">Le jour du mois</span>
                  <input type="number" min="1" max="31" value={rep.jour_mois} className="controle w-full" onChange={e => setRepK('jour_mois', e.target.value)} /></label>)}
              <label className="block text-xs"><span className="intertitre block mb-1">À partir du</span>
                <input type="date" value={rep.debut} className="controle w-full" onChange={e => setRepK('debut', e.target.value)} /></label>
              <label className="block text-xs"><span className="intertitre block mb-1">Jusqu’au <span className="font-normal normal-case">(facultatif)</span></span>
                <input type="date" value={rep.fin} className="controle w-full" onChange={e => setRepK('fin', e.target.value)} /></label>
              <p className="col-span-2 text-second text-slate-500 m-0">
                Lucie fait naître chaque occurrence quelques jours avant sa date{rep.rythme === 'ouvrable' ? ' (le jour même pour chaque jour ouvrable)' : ''} ; jours fériés et fermetures de l’école sont sautés. La personne la coche quand c’est fait ; le jour même, elle reçoit un rappel ; le lendemain, si ce n’est pas coché, vous êtes prévenu.
              </p>
            </div>)}

          <label className="block text-xs">
            <span className="intertitre block mb-1">
              Précision <span className="font-normal normal-case">(facultatif)</span>
            </span>
            <textarea rows={6} value={form.detail}
              placeholder="Le contexte, ce qui est attendu, où trouver la matière"
              className="w-full border border-slate-300 rounded-champ px-2 py-1.5 text-sm"
              onChange={e => set('detail', e.target.value)} />
          </label>

          {erreur && <div className="text-second text-rose-700">{erreur}</div>}


        </div>
      </div>
    </Fenetre>
  );
}
