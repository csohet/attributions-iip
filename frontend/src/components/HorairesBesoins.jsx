// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useState } from 'react';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, Encadre, BulleAide } from './ui.jsx';
import { informer } from '../lib/dialogue.jsx';

/* MODULE 2 — LES BESOINS (horaires du personnel, lib/horairesEquipe.js). L'année en 52 barres (le plus fort de chaque semaine), les
   règles de couverture que la direction règle ligne par ligne, et une semaine : par demi-heure, combien sont demandés, combien sont
   là, et les trous. Tout se lit de l'agenda, de l'horaire des cours, des sessions et des délibérations : rien n'est retapé. */
const court = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');
const jourLong = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const plusJours = (s, n) => new Date(new Date(`${s}T00:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10);
const lundiDe = s => plusJours(s, -((new Date(`${s}T00:00:00Z`).getUTCDay() + 6) % 7));
const TEINTE_SEM = { fermee: 'rgb(var(--gris-200))', ordinaire: 'color-mix(in srgb, var(--c-principal) 30%, white)', inscriptions: 'var(--c-disponible)', examens: 'var(--c-attente)' };
const NOM_SEM = { fermee: 'école fermée', ordinaire: 'ordinaire', inscriptions: 'inscriptions, rentrée', examens: 'examens, délibérations' };
const CASES = 29;
const heure = k => { const m = 420 + k * 30; return m % 60 ? '' : `${m / 60} h`; };

export function SemaineCouverture({ s, compact = false }) {
  const JOURS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
  const h = compact ? 11 : 14;
  return (
    <div className="overflow-x-auto">
      <div className="grid" style={{ gridTemplateColumns: `40px repeat(7, minmax(${compact ? 34 : 52}px, 1fr))`, minWidth: 420 }}>
        <div />
        {s.jours.map((j, d) => <div key={d} className="text-second font-semibold text-center pb-1">{JOURS[d]} {j.date.slice(8)}</div>)}
        {Array.from({ length: CASES }, (_, k) => [
          <div key={`h${k}`} className="text-mention text-slate-400 text-right pr-1.5 tabular-nums" style={{ height: h, lineHeight: `${h}px` }}>{heure(k)}</div>,
          ...s.jours.map((j, d) => {
            const n = j.n[k], c = j.couverture[k], manque = c < n;
            const fond = j.ferme ? 'rgb(var(--gris-100))' : manque ? 'var(--c-refuse)' : n ? `color-mix(in srgb, var(--c-disponible) ${Math.min(100, 30 + n * 30)}%, white)` : c ? 'rgb(var(--gris-50))' : 'white';
            return <div key={`${d}-${k}`} className="border-r border-b border-white text-center tabular-nums"
              title={`${j.date} ${String(Math.floor((420 + k * 30) / 60)).padStart(2, '0')}:${k % 2 ? '30' : '00'} — demandé ${n}, présents ${c}${j.motif[k] ? ` · ${j.motif[k]}` : ''}`}
              style={{ height: h, background: fond, fontSize: 9, lineHeight: `${h - 1}px`, color: manque || n > 1 ? '#fff' : 'rgb(var(--gris-600))' }}>{n || c ? `${c}/${n}` : ''}</div>;
          }),
        ])}
      </div>
    </div>
  );
}

export default function HorairesBesoins({ api, onAjuster }) {
  const [an, setAn] = useState(null);
  const [regles, setRegles] = useState(null);
  const [lundi, setLundi] = useState(lundiDe(new Date().toISOString().slice(0, 10)));
  const [s, setS] = useState(null);
  const [enreg, setEnreg] = useState(false);
  const charger = () => api('/couverture/annee').then(x => { setAn(x); setRegles(x.regles.map(r => ({ ...r }))); }).catch(e => informer({ message: e.message }));
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api(`/couverture/semaine?lundi=${lundi}`).then(setS).catch(e => informer({ message: e.message })); }, [lundi]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!an) return <p className="text-sm text-slate-500">Chargement…</p>;
  const max = Math.max(1, ...an.semaines.map(x => x.max));
  const modifiees = regles && JSON.stringify(regles.map(r => [r.de, r.a, r.n, r.actif])) !== JSON.stringify(an.regles.map(r => [r.de, r.a, r.n, r.actif]));
  const enregistrer = async () => {
    setEnreg(true);
    try { await api('/couverture/regles', { method: 'PUT', body: JSON.stringify({ regles }) }); await charger(); setS(await api(`/couverture/semaine?lundi=${lundi}`)); }
    catch (e) { informer({ message: e.message }); } finally { setEnreg(false); }
  };
  const trous = s ? s.jours.flatMap(j => j.trous.map(t => ({ date: j.date, ...t }))) : [];
  return (
    <div className="space-y-4">
      <div className="carte overflow-hidden">
        <EnteteCarte titre="L’année, semaine par semaine" sous="hauteur = personnes demandées au plus fort de la semaine · un clic ouvre la semaine" />
        <div className="px-4 py-3 overflow-x-auto">
          <div className="grid items-end gap-0.5" style={{ gridTemplateColumns: 'repeat(52, minmax(12px, 1fr))', height: 90, minWidth: 720 }}>
            {an.semaines.map(x => <button key={x.lundi} type="button" onClick={() => setLundi(x.lundi)} aria-label={`Semaine du ${court(x.lundi)}`}
              title={`Semaine du ${court(x.lundi)} — ${NOM_SEM[x.nature]}${x.evenements.length ? ` : ${x.evenements.join(', ')}` : ''} · ${x.max} demandé(s)`}
              style={{ height: x.nature === 'fermee' ? 8 : 14 + (x.max / max) * 70, background: TEINTE_SEM[x.nature], borderRadius: '3px 3px 0 0',
                outline: x.lundi === lundi ? '2px solid var(--c-principal)' : 'none', outlineOffset: 1 }} />)}
          </div>
          <div className="flex flex-wrap gap-4 text-second text-slate-600 mt-2">
            {Object.entries(NOM_SEM).map(([k, l]) => <span key={k} className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm" style={{ background: TEINTE_SEM[k] }} />{l}</span>)}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="carte overflow-hidden flex-1 min-w-[420px]">
          <EnteteCarte titre="Les règles de couverture" sous="Lucie propose, la direction règle chaque ligne">
            <BulleAide titre="Les règles de couverture" droite>Quand deux règles se croisent, la plus exigeante l’emporte. Une mission (module 1) fait préférer, à ce moment-là, les personnes qui la portent. Un jour où l’école est fermée (agenda, férié) ne demande personne. « Samedi d’examen » suit les heures des épreuves quand elles sont encodées (une demi-heure avant, trois heures et demie après le début).</BulleAide>
            {modifiees && <button type="button" className="bouton bouton-fort" disabled={enreg} onClick={enregistrer}>{enreg ? 'Enregistrement…' : 'Enregistrer'}</button>}
          </EnteteCarte>
          <Tableau className="!border-0 !rounded-none">
            <TableauEntete><Th>Moment</Th><Th>De</Th><Th>À</Th><Th align="droite">Présents</Th></TableauEntete>
            <tbody>
              {regles.map((r, i) => {
                const maj = v => setRegles(x => x.map((y, j) => (j === i ? { ...y, ...v } : y)));
                return (
                  <Tr key={r.cle} className={r.actif ? '' : 'opacity-60'}>
                    <Td><label className="inline-flex items-start gap-2"><input type="checkbox" className="mt-1" checked={r.actif} onChange={e => maj({ actif: e.target.checked })} />
                      <span>{r.libelle}<span className="block text-mention text-slate-400">{r.quand} · {r.source}</span></span></label></Td>
                    <Td><input type="time" step="1800" className="controle border border-slate-300 rounded-champ w-[6.5rem]" value={r.de} onChange={e => maj({ de: e.target.value })} /></Td>
                    <Td><input type="time" step="1800" className="controle border border-slate-300 rounded-champ w-[6.5rem]" value={r.a} onChange={e => maj({ a: e.target.value })} /></Td>
                    <Td align="droite"><input type="number" min="0" max="6" className="controle border border-slate-300 rounded-champ w-16 text-right" value={r.n} onChange={e => maj({ n: e.target.value })} /></Td>
                  </Tr>);
              })}
            </tbody>
          </Tableau>
        </div>
        <div className="carte overflow-hidden flex-1 min-w-[420px]">
          <EnteteCarte titre={s ? `Semaine du ${court(s.lundi)}` : 'Une semaine'} sous="présents / demandés, par demi-heure">
            <button type="button" className="bouton" aria-label="Semaine précédente" onClick={() => setLundi(plusJours(lundi, -7))}><IconChevronLeft size={15} /></button>
            <button type="button" className="bouton" aria-label="Semaine suivante" onClick={() => setLundi(plusJours(lundi, 7))}><IconChevronRight size={15} /></button>
          </EnteteCarte>
          {s && <div className="px-4 py-3"><SemaineCouverture s={s} /></div>}
          {s && <div className="px-4 py-2 border-t text-second text-slate-700 space-y-1" style={{ borderColor: 'rgb(var(--gris-200))' }}>
            {s.jours.filter(j => j.evenements.length).map(j => <div key={j.date}><b>{jourLong(j.date)}</b> — {j.evenements.join(' · ')}</div>)}
            {trous.length
              ? <Encadre etat="corriger" titre={`${trous.length} trou(s) cette semaine`}>
                  {trous.slice(0, 6).map((t, i) => <div key={i}>{jourLong(t.date)} : {t.de} → {t.a} (il manque {t.manque})</div>)}
                  {onAjuster && <button type="button" className="bouton bouton-fort mt-2" onClick={() => onAjuster(s.lundi)}>Ajuster cette semaine</button>}
                </Encadre>
              : <Encadre etat="reussi" titre="Semaine couverte" />}
          </div>}
        </div>
      </div>
    </div>
  );
}
