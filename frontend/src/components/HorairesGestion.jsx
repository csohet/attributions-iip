// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { EnteteCarte, ListeEtats, LigneEtat, Encadre, PastilleEtat, Fenetre } from './ui.jsx';
import { demander, informer } from '../lib/dialogue.jsx';
import GrilleDesiderata, { LegendeDesiderata, compteGrille } from './GrilleDesiderata.jsx';

/* MODULE 1 — LA GESTION (horaires du personnel, lib/horairesEquipe.js). L'équipe désignée à gauche ; la personne choisie au milieu :
   sa grille de desiderata (grille type et périodes) ; à droite ses charges — temps et formule (Préparer l'année), plages fixes,
   missions, congés imposés personnels. La direction voit et corrige tout ; chacun peint aussi la sienne dans Mon temps. */
const hm = m => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
const JC = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const dateBe = d => (d ? d.split('-').reverse().join('/') : '');
const hc = h => { const [a, b] = String(h || '').split(':'); return `${Number(a)} h${b && b !== '00' ? ` ${b}` : ''}`; };
export function resumeBase(jours) {
  const js = (jours || []).map((j, i) => (j && j.debut ? { i, t: `${hc(j.debut)} – ${hc(j.fin)}` } : null)).filter(Boolean);
  if (!js.length) return 'semaine de base à régler (Préparer l’année)';
  if (js.every(x => x.t === js[0].t)) return `${js.length > 1 ? `${JC[js[0].i]}–${JC[js[js.length - 1].i]}` : JC[js[0].i]} ${js[0].t}`;
  return js.map(x => `${JC[x.i]} ${x.t}`).join(' · ');
}

/** La grille et ses périodes d'une personne : utilisée par la direction (ici) et par chacun (Mon temps). */
export function DesiderataPersonne({ api, uid, nom, base = null, direction = false, onEnregistre = null }) {
  const [d, setD] = useState(null);
  const [onglet, setOnglet] = useState('type');      // 'type' ou l'id d'une période
  const [pinceau, setPinceau] = useState('1');
  const [periode, setPeriode] = useState(null);      // la fenêtre « une période »
  const [etat, setEtat] = useState('');
  const charger = () => api(`/desiderata/${uid}`).then(setD).catch(e => informer({ message: e.message }));
  useEffect(() => { setOnglet('type'); charger(); }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <p className="text-sm text-slate-500 p-4">Chargement…</p>;
  const courante = onglet === 'type' ? d.type : d.periodes.find(p => p.id === onglet) || d.type;
  const enregistrer = async grille => {
    setEtat('Enregistrement…');
    try {
      const corps = onglet === 'type' ? { grille } : { id: courante.id, grille, du: courante.du, au: courante.au };
      const r = await api(`/desiderata/${uid}`, { method: 'PUT', body: JSON.stringify(corps) });
      setD(x => ({ ...x, ...r })); setEtat('Enregistré'); onEnregistre?.();
    } catch (e) { setEtat(''); informer({ message: e.message }); }
  };
  const retirer = async () => {
    if (!(await demander(`Retirer la période « ${courante.libelle} » ?`))) return;
    try { const r = await api(`/desiderata/${uid}/${courante.id}`, { method: 'DELETE' }); setD(x => ({ ...x, ...r })); setOnglet('type'); } catch (e) { informer({ message: e.message }); }
  };
  const c = compteGrille(courante.grille);
  return (
    <div className="carte overflow-hidden">
      <EnteteCarte titre={`Desiderata${nom ? ` — ${nom}` : ''}`} sous="de demi-heure en demi-heure, lundi → dimanche">
        {!d.type.peinte && <PastilleEtat etat="surveiller">grille type à peindre</PastilleEtat>}
      </EnteteCarte>
      <div className="px-4 pt-3 flex flex-nowrap items-center gap-2 overflow-x-auto">
        <button type="button" className={`onglet-page ${onglet === 'type' ? 'onglet-page-actif' : ''}`} onClick={() => setOnglet('type')}>Grille type</button>
        {d.periodes.map(p => <button key={p.id} type="button" className={`onglet-page ${onglet === p.id ? 'onglet-page-actif' : ''}`} onClick={() => setOnglet(p.id)}>{p.libelle} · {dateBe(p.du).slice(0, 5)} → {dateBe(p.au).slice(0, 5)}</button>)}
        <button type="button" className="bouton inline-flex items-center gap-1 flex-none" onClick={() => setPeriode({ libelle: '', du: '', au: '' })}><IconPlus size={14} /> Une période</button>
        <span className="flex-1" />
        {onglet !== 'type' && <button type="button" className="bouton inline-flex items-center gap-1 flex-none" onClick={retirer}><IconTrash size={14} /> Retirer</button>}
      </div>
      <div className="px-4 py-2 flex flex-wrap items-center gap-3">
        <LegendeDesiderata pinceau={pinceau} onPinceau={setPinceau} />
        <span className="inline-flex items-center gap-1.5 text-second"><span className="inline-block w-3 h-3 rounded-sm" style={{ boxShadow: 'inset 0 0 0 2px var(--c-principal)' }} />horaire de base</span>
        <span className="flex-1" />
        <span className="text-second text-slate-500">{etat || 'Cliquer ou glisser pour peindre ; tout s’enregistre seul.'}</span>
      </div>
      <div className="px-4 pb-3"><GrilleDesiderata grille={courante.grille} base={base || d.base} pinceau={pinceau} onChange={enregistrer} /></div>
      <div className="px-4 py-2 border-t text-second text-slate-600 flex flex-wrap gap-4" style={{ borderColor: 'rgb(var(--gris-200))' }}>
        <span><b>{hm(c.vert)}</b> volontiers · <b>{hm(c.orange)}</b> si nécessaire par semaine</span>
        {onglet !== 'type' && <span>Cette période remplace la grille type du {dateBe(courante.du)} au {dateBe(courante.au)}.</span>}
        {direction && courante.maj_par && <span>Peinte par {courante.maj_par}</span>}
      </div>
      {periode && (
        <Fenetre titre="Une période de desiderata" onFermer={() => setPeriode(null)} large="petite"
          pied={<><button className="bouton" onClick={() => setPeriode(null)}>Annuler</button>
            <button className="bouton bouton-fort" disabled={!periode.du || !periode.au} onClick={async () => {
              try {
                const r = await api(`/desiderata/${uid}`, { method: 'PUT', body: JSON.stringify({ ...periode, grille: d.type.grille }) });
                setD(x => ({ ...x, ...r })); const n = r.periodes.find(p => p.du === periode.du && p.libelle === (periode.libelle || 'Période')); if (n) setOnglet(n.id); setPeriode(null);
              } catch (e) { informer({ message: e.message }); }
            }}>Créer</button></>}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">La période part de la grille type ; on la repeint ensuite (par exemple : examens de janvier, été).</p>
            <label className="block">Nom<input className="controle w-full border border-slate-300 rounded-champ mt-1" value={periode.libelle} onChange={e => setPeriode({ ...periode, libelle: e.target.value })} placeholder="Examens de janvier" /></label>
            <div className="flex gap-3">
              <label className="flex-1">Du<input type="date" className="controle w-full border border-slate-300 rounded-champ mt-1" value={periode.du} onChange={e => setPeriode({ ...periode, du: e.target.value })} /></label>
              <label className="flex-1">Au<input type="date" className="controle w-full border border-slate-300 rounded-champ mt-1" value={periode.au} onChange={e => setPeriode({ ...periode, au: e.target.value })} /></label>
            </div>
          </div>
        </Fenetre>
      )}
    </div>
  );
}

function Charges({ api, uid, lecture = false }) {
  const [d, setD] = useState(null);
  const [edite, setEdite] = useState(null);
  const charger = () => api(`/desiderata/${uid}`).then(x => setD({ charges: x.charges, missions: x.missions, types: x.types })).catch(e => informer({ message: e.message }));
  useEffect(() => { charger(); }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  const parType = t => d.charges.filter(c => c.type === t);
  const decrire = c => c.type === 'mission' ? c.libelle_mission
    : `${c.libelle ? `${c.libelle} · ` : ''}${c.jour != null ? JC[c.jour] : ''}${c.debut ? ` ${hc(c.debut)} – ${hc(c.fin)}` : c.type === 'conge' && c.jour != null ? ' (journée)' : ''}${c.du ? ` · du ${dateBe(c.du)} au ${dateBe(c.au)}` : c.type !== 'mission' ? ' · toute l’année' : ''}`;
  const retirer = async c => {
    if (!(await demander(`Retirer « ${decrire(c)} » ?`))) return;
    try { const r = await api(`/charges/${uid}/${c.id}`, { method: 'DELETE' }); setD(x => ({ ...x, charges: r })); } catch (e) { informer({ message: e.message }); }
  };
  const bloc = (t, aide) => (
    <div className="carte overflow-hidden">
      <EnteteCarte titre={{ plage: 'Plages fixes', mission: 'Missions', conge: 'Congés imposés personnels' }[t]}>
        {!lecture && <button type="button" className="bouton inline-flex items-center gap-1" onClick={() => setEdite({ type: t, jour: t === 'mission' ? '' : 0, debut: '', fin: '', du: '', au: '', libelle: '', mission: '' })}><IconPlus size={14} /> Ajouter</button>}
      </EnteteCarte>
      {parType(t).length ? (
        <ListeEtats className="!border-0 !rounded-none">
          {parType(t).map(c => <LigneEtat key={c.id} etat={t === 'conge' ? 'surveiller' : 'neutre'} titre={decrire(c)}
            droite={!lecture && <button type="button" className="text-slate-400 hover:text-slate-700" aria-label="Retirer" onClick={() => retirer(c)}><IconTrash size={15} /></button>} />)}
        </ListeEtats>
      ) : <p className="px-4 py-2 text-sm text-slate-500">Aucune · <span className="text-second">{aide}</span></p>}
    </div>
  );
  return (
    <div className="space-y-3">
      {bloc('plage', 'accueil du guichet, réunion d’équipe, formation récurrente…')}
      {bloc('mission', 'qui doit être là pendant le pic : l’ajustement le lit')}
      {bloc('conge', 'crédit-temps, parental, jour fixe d’un temps partiel')}
      {edite && (
        <Fenetre titre={`${d.types[edite.type]} — ajouter`} onFermer={() => setEdite(null)} large="petite"
          pied={<><button className="bouton" onClick={() => setEdite(null)}>Annuler</button>
            <button className="bouton bouton-fort" onClick={async () => {
              try { const r = await api(`/charges/${uid}`, { method: 'PUT', body: JSON.stringify(edite) }); setD(x => ({ ...x, charges: r })); setEdite(null); }
              catch (e) { informer({ message: e.message }); }
            }}>Enregistrer</button></>}>
          <div className="space-y-3 text-sm">
            {edite.type === 'mission' ? (
              <label className="block">Mission<select className="controle w-full border border-slate-300 rounded-champ mt-1" value={edite.mission} onChange={e => setEdite({ ...edite, mission: e.target.value })}>
                <option value="">— choisir —</option>{Object.entries(d.missions).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            ) : <>
              <label className="block">Intitulé<input className="controle w-full border border-slate-300 rounded-champ mt-1" value={edite.libelle} onChange={e => setEdite({ ...edite, libelle: e.target.value })} placeholder={edite.type === 'plage' ? 'Réunion d’équipe' : 'Crédit-temps'} /></label>
              <label className="block">Jour<select className="controle w-full border border-slate-300 rounded-champ mt-1" value={edite.jour ?? ''} onChange={e => setEdite({ ...edite, jour: e.target.value })}>
                {edite.type === 'conge' && <option value="">— toute la période —</option>}
                {['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'].map((j, i) => <option key={j} value={i}>{j}</option>)}</select></label>
              <div className="flex gap-3">
                <label className="flex-1">De<input type="time" className="controle w-full border border-slate-300 rounded-champ mt-1" value={edite.debut} onChange={e => setEdite({ ...edite, debut: e.target.value })} /></label>
                <label className="flex-1">À<input type="time" className="controle w-full border border-slate-300 rounded-champ mt-1" value={edite.fin} onChange={e => setEdite({ ...edite, fin: e.target.value })} /></label>
              </div>
              {edite.type === 'conge' && <p className="text-second text-slate-500">Sans heures : toute la journée.</p>}
              <div className="flex gap-3">
                <label className="flex-1">Du (facultatif)<input type="date" className="controle w-full border border-slate-300 rounded-champ mt-1" value={edite.du} onChange={e => setEdite({ ...edite, du: e.target.value })} /></label>
                <label className="flex-1">Au<input type="date" className="controle w-full border border-slate-300 rounded-champ mt-1" value={edite.au} onChange={e => setEdite({ ...edite, au: e.target.value })} /></label>
              </div>
            </>}
          </div>
        </Fenetre>
      )}
    </div>
  );
}
export { Charges as ChargesPersonne };

export default function HorairesGestion({ api }) {
  const [eq, setEq] = useState(null);
  const [uid, setUid] = useState(null);
  const charger = () => api('/equipe-gestion').then(x => { setEq(x); if (!uid && x.equipe[0]) setUid(x.equipe[0].id); }).catch(e => informer({ message: e.message }));
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!eq) return <p className="text-sm text-slate-500">Chargement…</p>;
  if (!eq.equipe.length) return <Encadre etat="neutre" titre="Personne n’est désigné">Désignez l’équipe dans « Préparer l’année ».</Encadre>;
  const p = eq.equipe.find(x => x.id === uid) || eq.equipe[0];
  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="carte overflow-hidden flex-1 min-w-[240px] max-w-[300px]">
        <EnteteCarte titre={`L’équipe désignée · ${eq.equipe.length}`} />
        <ListeEtats className="!border-0 !rounded-none">
          {eq.equipe.map(x => <LigneEtat key={x.id} etat={x.id === p.id ? 'fort' : 'neutre'} titre={x.nom} onClick={() => { setUid(x.id); charger(); }}
            sous={`${x.fraction === 1 ? 'temps plein' : `${Math.round(x.fraction * 100)} %`} · ${{ annualise: 'annualisé', '4j': '4 jours', '5j': '5 jours' }[x.formule] || x.formule}${x.periodes ? ` · ${x.periodes} période(s)` : ''}`}
            droite={<PastilleEtat etat={x.peinte ? 'reussi' : 'surveiller'}>{x.peinte ? 'peint' : 'à peindre'}</PastilleEtat>} />)}
        </ListeEtats>
        <p className="px-4 py-3 text-second text-slate-500 border-t" style={{ borderColor: 'rgb(var(--gris-200))' }}>Chacun peint ses desiderata dans <b>Mon temps</b>. La direction les voit tous et peut corriger.</p>
      </div>
      <div className="flex-[3] min-w-[420px]"><DesiderataPersonne key={p.id} api={api} uid={p.id} nom={p.nom} base={p.semaine_type} direction onEnregistre={charger} /></div>
      <div className="flex-1 min-w-[260px] max-w-[340px] space-y-3">
        <div className="carte overflow-hidden">
          <EnteteCarte titre="Temps et formule" sous="se règlent dans Préparer l’année" />
          <dl className="px-4 py-3 text-sm grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            <dt className="text-slate-500">Fraction</dt><dd>{p.fraction === 1 ? 'Temps plein' : `${Math.round(p.fraction * 100)} %`} · {Math.round(1404 * p.fraction)} h</dd>
            <dt className="text-slate-500">Formule</dt><dd>{p.formule === 'annualise' ? 'Annualisé' : p.formule === '4j' ? '4 jours de 9 h' : '5 jours'}</dd>
            <dt className="text-slate-500">Semaine de base</dt><dd>{resumeBase(p.semaine_type)}</dd>
          </dl>
        </div>
        <Charges key={p.id} api={api} uid={p.id} />
      </div>
    </div>
  );
}
