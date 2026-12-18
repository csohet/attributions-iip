// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LA RÉPARTITION DES TFE D'UNE SECTION. Organisation → TFE → Répartition.
 * En haut, la charge de chaque professeur face à sa part juste (le repère orange) ; dessous, les règles d'équité de la
 * section, les professeurs du partage (charge = périodes attribuées dans la section, retouchable) et les étudiants avec
 * leurs trois vœux et le promoteur proposé. « Appliquer » pose les promoteurs proposés, simulation d'abord.
 * Serveur : routes/tfe.js (/api/tfe/repartition) ; calcul : lib/repartitionTfe.js. */
import { useEffect, useState } from 'react';
import { IconCheck, IconPlus } from '@tabler/icons-react';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat, BulleAide, ChiffreEtat, RangeeChiffres } from './ui.jsx';
import { authHeaders } from '../lib/api.js';
import { demander, informer } from '../lib/dialogue.jsx';

const appel = (url, o = {}) => fetch(url, { ...o, headers: { ...authHeaders(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; });
const nb = (x, d = 1) => Number(x || 0).toLocaleString('fr-BE', { maximumFractionDigits: d });
const nomEtud = e => `${String(e.nom || '').toUpperCase()} ${e.prenom || ''}`.trim();
/* Les segments de la barre : la couleur dit comment le TFE est arrivé chez le professeur. */
const SEGMENTS = [
  ['pose', 'promoteur déjà posé', 'color-mix(in srgb, var(--c-principal, #16406A) 35%, transparent)'],
  ['v1', '1er vœu', 'var(--c-principal, #16406A)'],
  ['v2', '2e vœu', 'var(--c-accent, #0A8FBF)'],
  ['v3', '3e vœu', 'color-mix(in srgb, var(--c-accent, #0A8FBF) 50%, #fff)'],
  ['sans', 'sans vœu', 'repeating-linear-gradient(135deg, var(--c-filet, #D8DCE4) 0 5px, transparent 5px 9px)'],
];

export default function RepartitionTfe({ annee, section, profsTous = [], q = '' }) {
  const [d, setD] = useState(null);
  const [ajout, setAjout] = useState('');
  const charger = () => appel(`/api/tfe/repartition?annee=${encodeURIComponent(annee)}&section=${encodeURIComponent(section || '')}`)
    .then(setD).catch(e => setD({ erreur: e.message }));
  useEffect(() => { if (annee) charger(); }, [annee, section]);
  if (!d) return <div className="text-sm text-slate-500">Chargement…</div>;
  if (d.erreur) return <div className="text-sm text-red-700">{d.erreur}</div>;
  if (!d.section) return <div className="carte p-6 text-center text-slate-500">Aucune section avec une épreuve intégrée en {annee}.</div>;
  if (!d.etudiants.length) return <div className="carte p-6 text-center text-slate-500">Aucun TFE ni inscrit à l’épreuve intégrée en {d.section} pour {annee}.</div>;

  const P = d.proposition, ecrit = d.peut_ecrire;
  const ecrire = (url, body, methode = 'PUT') => appel(url, { method: methode, body: JSON.stringify({ annee, section: d.section, ...body }) })
    .then(charger).catch(e => informer(`❌ ${e.message}`));
  const regle = champs => ecrire('/api/tfe/repartition/regles', { ...d.regles, ...champs });
  const prof = (p, champs) => ecrire('/api/tfe/repartition/profs', { professeur_id: p.id, inclus: p.inclus, charge: p.charge_retouchee ? p.charge : null, ...champs });
  const nomProf = id => d.profs.find(p => p.id === id)?.nom || '';
  const dansPartage = d.profs.filter(p => p.inclus);

  // Ce que chaque professeur reçoit, segment par segment.
  const seg = {}; for (const p of d.profs) seg[p.id] = { pose: 0, v1: 0, v2: 0, v3: 0, sans: 0 };
  for (const e of d.etudiants) {
    const pid = P.attribution[e.id]; if (!pid || !seg[pid]) continue;
    const co = e.promoteur_id && e.copromoteur_id && e.copromoteur_id !== e.promoteur_id;
    if (e.promoteur_id) { seg[pid].pose += co ? 0.5 : 1; if (co && seg[e.copromoteur_id]) seg[e.copromoteur_id].pose += 0.5; }
    else seg[pid][P.rang[e.id] ? `v${P.rang[e.id]}` : 'sans'] += 1;
  }
  const echelle = Math.max(1, ...d.profs.map(p => Math.max(P.compte[p.id] || 0, P.ideal[p.id] || 0))) * 1.08;
  const aPoser = d.etudiants.filter(e => !e.promoteur_id && P.attribution[e.id]).length;

  async function appliquer() {
    try {
      const sim = await appel('/api/tfe/repartition/appliquer', { method: 'POST', body: JSON.stringify({ annee, section: d.section }) });
      if (!sim.poses.length) { informer('Tous les étudiants ont déjà un promoteur.'); return; }
      const liste = sim.poses.slice(0, 12).map(p => `• ${p.etudiant} → ${p.promoteur}${p.cree_tfe ? ' (nouveau TFE « Sujet à préciser »)' : ''}`).join('\n');
      if (!(await demander(`Poser ${sim.poses.length} promoteur(s) en ${d.section} :\n\n${liste}${sim.poses.length > 12 ? `\n… et ${sim.poses.length - 12} autre(s)` : ''}`))) return;
      await appel('/api/tfe/repartition/appliquer', { method: 'POST', body: JSON.stringify({ annee, section: d.section, ecrire: true }) });
      informer(`✅ ${sim.poses.length} promoteur(s) posé(s).`); charger();
    } catch (e) { informer(`❌ ${e.message}`); }
  }

  const etudiants = d.etudiants.filter(e => !q || `${e.nom} ${e.prenom} ${e.titre || ''}`.toLowerCase().includes(q.toLowerCase()));
  const libreAjout = profsTous.filter(p => !d.profs.some(x => x.id === p.id));
  return (
    <div className="space-y-4">
      <RangeeChiffres>
        <ChiffreEtat valeur={d.etudiants.length} libelle={`TFE à encadrer, ${dansPartage.length} professeurs`} />
        <ChiffreEtat etat={P.ecart_max < 1 ? 'reussi' : 'surveiller'} valeur={nb(P.ecart_max)} libelle="écart maximal à la part juste" />
        <ChiffreEtat valeur={`${P.voeux_obtenus} / ${P.avec_voeux}`} libelle={`vœux obtenus, dont ${P.premiers} premiers`} />
        <ChiffreEtat etat={aPoser ? 'surveiller' : 'reussi'} valeur={aPoser} libelle="promoteurs à poser" />
      </RangeeChiffres>

      <div className="carte p-4">
        <EnteteCarte titre={`Charge de TFE par professeur — ${d.section}`}
          sous="La barre : les TFE reçus ; le repère orange : la part juste exacte.">
          {ecrit && <button type="button" className="bouton bouton-fort controle inline-flex items-center gap-1.5" disabled={!aPoser} onClick={appliquer}>
            <IconCheck size={15} /> Appliquer la répartition</button>}
        </EnteteCarte>
        {P.places_manquantes > 0 && <div className="bloc-etat px-3 py-2 text-sm mb-3" data-etat="corriger">Aucun professeur retenu dans le partage : cochez au moins un professeur ci-dessous.</div>}
        <div className="grid gap-2 mt-2">
          {d.profs.map(p => {
            const s = seg[p.id], hors = !p.inclus;
            return (
              <div key={p.id} className="grid items-center gap-3" style={{ gridTemplateColumns: 'minmax(120px,190px) minmax(0,1fr) minmax(120px,auto)', opacity: hors ? 0.5 : 1 }}>
                <div className="text-sm font-medium truncate" title={p.nom}>{p.nom}<div className="text-second text-slate-500 font-normal">{hors ? 'hors partage' : `${nb(p.charge)} p.`}</div></div>
                <div className="relative flex h-7" style={{ background: 'var(--c-fond, #F4F6F9)' }}>
                  {SEGMENTS.map(([k, l, c]) => s[k] ? <span key={k} title={`${nb(s[k])} — ${l}`} style={{ width: `${s[k] / echelle * 100}%`, background: c, borderRight: '2px solid #fff' }} /> : null)}
                  {!hors && <span className="absolute" aria-hidden style={{ left: `${(P.ideal[p.id] || 0) / echelle * 100}%`, top: -4, bottom: -4, width: 3, marginLeft: -1.5, background: 'var(--c-attente, #E39A3F)' }} />}
                </div>
                <div className="text-sm whitespace-nowrap tabular-nums"><b>{nb(P.compte[p.id])}</b> TFE · part {nb(P.ideal[p.id])}</div>
              </div>);
          })}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-second text-slate-500">
          {SEGMENTS.map(([k, l, c]) => <span key={k} className="inline-flex items-center gap-1.5"><span style={{ width: 12, height: 12, background: c, outline: '1px solid var(--c-filet, #D8DCE4)' }} />{l}</span>)}
        </div>
      </div>

      <div className="carte p-4">
        <EnteteCarte titre="Règles d’équité" sous={`Gardées pour ${d.section}, ${annee}.`} />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mt-2">
          <div className="segments">
            {[['charge', 'Proportionnel à la charge'], ['egal', 'Parts égales']].map(([k, l]) =>
              <button key={k} type="button" disabled={!ecrit} className={d.regles.mode === k ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => regle({ mode: k })}>{l}</button>)}
          </div>
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" disabled={!ecrit} checked={d.regles.compenser} onChange={e => regle({ compenser: e.target.checked })} />
            Compenser {d.annee_precedente || 'l’an dernier'}</label>
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" disabled={!ecrit} checked={d.regles.voeux} onChange={e => regle({ voeux: e.target.checked })} />
            Suivre les vœux des étudiants</label>
          <BulleAide titre="Le calcul">
            Part juste = TFE × charge du professeur ÷ charge totale (ou parts égales). Avec la compensation, on compte sur deux ans et on retire les TFE de l’an dernier.
            Un promoteur déjà posé est gardé et compte dans sa part (½ chacun en co-promotion). Les places restantes sont arrondies au plus fort reste,
            puis les étudiants y sont placés au moindre coût : 1er vœu 0, 2e 2, 3e 5, sans vœu 12. Mêmes données, même résultat.
          </BulleAide>
        </div>
      </div>

      <div className="carte p-4">
        <EnteteCarte titre="Professeurs du partage" sous="Ceux qui ont des périodes attribuées dans la section. La charge reprend ces périodes ; on peut la retoucher (temps partiel, décharge…)." >
          {ecrit && libreAjout.length > 0 && <div className="flex items-center gap-2">
            <select className="controle" value={ajout} onChange={e => setAjout(e.target.value)} aria-label="Professeur à ajouter">
              <option value="">Ajouter un professeur…</option>
              {libreAjout.map(p => <option key={p.id} value={p.id}>{`${String(p.nom).toUpperCase()} ${p.prenom || ''}`}</option>)}
            </select>
            <button type="button" className="bouton controle inline-flex items-center gap-1" disabled={!ajout}
              onClick={() => { ecrire('/api/tfe/repartition/profs', { professeur_id: Number(ajout), inclus: true, charge: 0 }); setAjout(''); }}><IconPlus size={15} /> Ajouter</button>
          </div>}
        </EnteteCarte>
        <Tableau dense>
          <TableauEntete><Th>Dans le partage</Th><Th>Professeur</Th><Th align="droite">Périodes attribuées</Th><Th align="droite">Charge retenue</Th><Th align="droite">TFE {d.annee_precedente || 'an dernier'}</Th><Th align="droite">Part juste</Th><Th align="droite">Reçoit</Th></TableauEntete>
          <tbody>{d.profs.map(p => (
            <Tr key={p.id}>
              <Td><input type="checkbox" aria-label={`${p.nom} dans le partage`} disabled={!ecrit} checked={p.inclus} onChange={e => prof(p, { inclus: e.target.checked })} /></Td>
              <Td>{p.nom}</Td>
              <Td align="droite" ton="secondaire">{nb(p.periodes)}</Td>
              <Td align="droite">{ecrit
                ? <input key={`${p.id}-${p.charge}`} className="controle w-24 text-right" inputMode="decimal" defaultValue={nb(p.charge, 2)} aria-label={`Charge de ${p.nom}`}
                    onBlur={e => { const v = e.target.value.trim(); if (v !== nb(p.charge, 2)) prof(p, { charge: v === '' ? null : v }); }} />
                : nb(p.charge)}
                {p.charge_retouchee && <button type="button" className="ml-1 text-second text-slate-500 underline" onClick={() => prof(p, { charge: null })} title="Revenir aux périodes attribuées">rétablir</button>}</Td>
              <Td align="droite" ton="secondaire">{nb(p.prev)}</Td>
              <Td align="droite">{p.inclus ? nb(P.ideal[p.id]) : '—'}</Td>
              <Td align="droite" ton="fort">{nb(P.compte[p.id])}</Td>
            </Tr>))}</tbody>
        </Tableau>
      </div>

      <div className="carte p-4">
        <EnteteCarte titre="Étudiants et promoteurs" sous="Tous les inscrits aux épreuves intégrées de la section, avec ou sans TFE encodé. Trois vœux de promoteur au plus. Un promoteur déjà posé (fiche de l’étudiant ou jury) est gardé tel quel." />
        <Tableau dense>
          <TableauEntete><Th>Étudiant</Th><Th>TFE</Th><Th>Vœu 1</Th><Th>Vœu 2</Th><Th>Vœu 3</Th><Th>Promoteur</Th></TableauEntete>
          <tbody>{etudiants.map(e => {
            const pid = P.attribution[e.id], rg = P.rang[e.id];
            return (
              <Tr key={e.id}>
                <Td className="whitespace-nowrap">{nomEtud(e)}</Td>
                <Td ton="secondaire">{e.titre || <i>pas encore de TFE</i>}{!e.inscrit_ei && <> <PastilleEtat etat="surveiller">pas inscrit à l’épreuve intégrée</PastilleEtat></>}</Td>
                {[0, 1, 2].map(i => <Td key={i}>
                  <select className="controle w-full min-w-[9rem]" disabled={!ecrit} value={e.voeux[i] || ''} aria-label={`Vœu ${i + 1} de ${nomEtud(e)}`}
                    onChange={ev => { const v = [...e.voeux]; v[i] = ev.target.value ? Number(ev.target.value) : null; ecrire('/api/tfe/repartition/voeux', { etudiant_id: e.id, voeux: v }); }}>
                    <option value="">—</option>
                    {d.profs.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
                  </select></Td>)}
                <Td className="whitespace-nowrap">
                  {pid ? nomProf(pid) : '—'}
                  {e.copromoteur_id && e.promoteur_id && e.copromoteur_id !== e.promoteur_id && <span className="text-slate-500"> + {nomProf(e.copromoteur_id)}</span>}{' '}
                  {e.promoteur_id ? <PastilleEtat etat="neutre">posé</PastilleEtat>
                    : pid ? <PastilleEtat etat={rg ? 'reussi' : 'surveiller'}>{rg ? `${rg === 1 ? '1er' : `${rg}e`} vœu` : 'proposé'}</PastilleEtat> : null}
                </Td>
              </Tr>);
          })}</tbody>
        </Tableau>
      </div>
    </div>
  );
}
