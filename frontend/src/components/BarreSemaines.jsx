// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LA BARRE DES SEMAINES (3.5.825, Charles, 30 novembre 2026 : « comme dans Hyperplanning, une ligne du temps des semaines
   au-dessus de l'horaire ; 52 semaines, de la 1 à la 52, la 1 étant la semaine de la rentrée » ; maquette validée : « j'aime
   beaucoup »). Les semaines viennent du calendrier de l'année (`annee_calendrier` : 1 = la rentrée, cours · congé · examens) ;
   au-delà de sa dernière semaine, l'été, jusqu'à 52. On ALLUME des semaines : un clic = une seule ; glisser ou Maj + clic = une
   suite ; Ctrl/Cmd + clic = en ajouter ou en retirer une ; un clic sur un mois = tout le mois. `marquees` : les semaines où le
   cours choisi a lieu (filet vert dessous). */
import { useMemo, useRef } from 'react';

const iso = d => d.toISOString().slice(0, 10);
const plus = (dIso, n) => { const d = new Date(dIso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Les 52 semaines de l'année : { n, lundi, type: cours|conge|examens|ete, label }. */
export function semainesDeLAnnee(calendrier) {
  const cal = (calendrier || []).filter(s => s.date_debut).sort((a, b) => a.date_debut.localeCompare(b.date_debut));
  if (!cal.length) return [];
  const lundi0 = (() => { const d = new Date(cal[0].date_debut + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return iso(d); })();
  const parLundi = new Map(cal.map(s => { const d = new Date(s.date_debut + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return [iso(d), s]; }));
  const dernier = [...parLundi.keys()].pop();
  return Array.from({ length: 52 }, (_, i) => {
    const lundi = plus(lundi0, i * 7);
    const s = parLundi.get(lundi);
    const t = String(s?.type || '');
    const type = !s ? (lundi > dernier ? 'ete' : 'conge') : t === 'cours' ? 'cours' : /exam|^ev\d/.test(t) ? 'examens' : 'conge';   // « ev1 », « ev2 » : les semaines d'examens du calendrier (3.5.840)
    return { n: i + 1, lundi, type, label: s?.label || '' };
  });
}

export default function BarreSemaines({ semaines, allumees, onAllumer, marquees, nomMarquees, selection = null, nomSelection = '' }) {
  const ancre = useRef(null);
  const glisse = useRef(false);
  const index = useMemo(() => new Map(semaines.map((s, i) => [s.lundi, i])), [semaines]);
  const mois = useMemo(() => {
    const out = [];
    for (const s of semaines) {
      const m = Number(s.lundi.slice(5, 7)) - 1;
      if (!out.length || out[out.length - 1].m !== m) out.push({ m, n: 0, lundis: [] });
      out[out.length - 1].n++; out[out.length - 1].lundis.push(s.lundi);
    }
    return out;
  }, [semaines]);
  const suite = (a, b) => { const [i, j] = [index.get(a), index.get(b)].sort((x, y) => x - y); return semaines.slice(i, j + 1).map(s => s.lundi); };

  const appui = (ev, s) => {
    ev.preventDefault();
    if (ev.metaKey || ev.ctrlKey) {
      const n = new Set(allumees); n.has(s.lundi) && n.size > 1 ? n.delete(s.lundi) : n.add(s.lundi); onAllumer(n); ancre.current = s.lundi; return;
    }
    if (ev.shiftKey && ancre.current) { onAllumer(new Set(suite(ancre.current, s.lundi))); return; }
    ancre.current = s.lundi; glisse.current = true;
    onAllumer(new Set([s.lundi]));
    const fin = () => { glisse.current = false; window.removeEventListener('pointerup', fin); };
    window.addEventListener('pointerup', fin);
  };
  const survol = s => { if (glisse.current && ancre.current) onAllumer(new Set(suite(ancre.current, s.lundi))); };

  const rapide = quoi => {
    const cours = semaines.filter(s => s.type !== 'ete' && s.type !== 'conge');
    const fevrier = semaines.find(s => s.lundi.slice(5, 7) === '02')?.lundi;
    const l = quoi === 'q1' ? cours.filter(s => !fevrier || s.lundi < fevrier) : quoi === 'q2' ? cours.filter(s => fevrier && s.lundi >= fevrier) : cours;
    if (l.length) onAllumer(new Set(l.map(s => s.lundi)));
  };
  const aujourdhui = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();

  const COL = `7.5rem repeat(${semaines.length}, minmax(0, 1fr))`;
  return (
    <div className="carte px-3 py-2.5 space-y-1.5 select-none">
      <div className="flex items-center gap-2 flex-wrap">
        <b className="text-second">Les semaines</b>
        {selection ? <span className="pastille-etat" data-etat="disponible">{nomSelection} : {selection.size} semaine{selection.size > 1 ? 's' : ''}</span>
          : <span className="pastille-etat" data-etat="disponible">{allumees.size} allumée{allumees.size > 1 ? 's' : ''}</span>}
        <span className="text-mention text-slate-500">un clic : une semaine · glisser ou Maj + clic : une suite · Ctrl/Cmd + clic : ajouter ou retirer · un mois : tout le mois</span>
        <span className="ml-auto inline-flex gap-1.5">
          <button type="button" className="bouton bouton-compact" onClick={() => index.has(aujourdhui) && onAllumer(new Set([aujourdhui]))}>Cette semaine</button>
          <button type="button" className="bouton bouton-compact" onClick={() => rapide('q1')}>Q1</button>
          <button type="button" className="bouton bouton-compact" onClick={() => rapide('q2')}>Q2</button>
          <button type="button" className="bouton bouton-compact" onClick={() => rapide('annee')}>Toute l’année</button>
        </span>
      </div>
      <div className="overflow-x-auto">
        <div className="grid gap-[2px] min-w-[52rem]" style={{ gridTemplateColumns: COL }}>
          <span className="text-mention text-slate-500 self-center">Période active</span>
          {semaines.map(s => {
            // Un cours choisi (3.5.831) : ses semaines — pleines aux mêmes heures, cerclées quand les heures divergent.
            const sel = selection?.get(s.lundi);
            const on = selection ? sel === 'meme' : allumees.has(s.lundi);
            const ferme = s.type === 'ete' || s.type === 'conge';
            const lib = s.type === 'ete' ? 'É' : s.type === 'conge' ? 'C' : s.type === 'examens' ? 'E' : s.n;
            const style = on ? { background: 'var(--c-principal)', color: '#fff', fontWeight: 700 }
              : ferme ? { background: 'rgb(var(--gris-100, 238 240 243))', color: 'rgb(var(--gris-500, 138 151 168))' }
              : s.type === 'examens' ? { background: 'color-mix(in srgb, var(--c-attente) 10%, white)', color: 'var(--c-attente)', border: '1px solid color-mix(in srgb, var(--c-attente) 35%, white)' }
              : { background: '#fff', border: '1px solid var(--c-filet)' };
            if (sel === 'diff') Object.assign(style, { background: '#fff', color: 'var(--c-principal)', fontWeight: 700, border: '2px solid var(--c-principal)' });
            return (
              <button key={s.lundi} type="button" onPointerDown={ev => appui(ev, s)} onPointerEnter={() => survol(s)}
                title={`Semaine ${s.n} — lundi ${s.lundi.slice(8, 10)}/${s.lundi.slice(5, 7)}${s.label ? ` · ${s.label}` : s.type !== 'cours' ? ` · ${s.type === 'ete' ? 'été' : s.type === 'conge' ? 'congé' : 'examens'}` : ''}`}
                className="h-6 rounded-[3px] text-[10px] leading-none flex items-center justify-center tabular-nums"
                style={{ ...style, outline: s.lundi === aujourdhui ? '2px solid var(--c-or, #F9B619)' : 'none', outlineOffset: -1 }}>{lib}</button>);
          })}
          {marquees && <>
            <span className="text-mention self-center truncate" style={{ color: 'var(--c-reussi)' }} title={nomMarquees}>{nomMarquees}</span>
            {semaines.map(s => <span key={s.lundi} className="h-1.5 rounded-[2px]" style={{ background: marquees.has(s.lundi) ? 'var(--c-reussi)' : 'transparent' }} />)}
          </>}
          <span />
          {mois.map((m, i) => (
            <button key={i} type="button" className="text-mention text-slate-500 border-t pt-0.5 truncate hover:text-iip-blue" style={{ gridColumn: `span ${m.n}`, borderColor: 'var(--c-filet)' }}
              onClick={() => onAllumer(new Set(m.lundis))} title="Allumer tout le mois">{MOIS[m.m]}</button>))}
        </div>
      </div>
      <div className="flex gap-4 text-mention text-slate-500 flex-wrap">
        <span><b>C</b> congé</span><span style={{ color: 'var(--c-attente)' }}><b>E</b> examens</span><span><b>É</b> été</span>
        <span>cadre or : cette semaine</span>
        {selection && <span>bleu plein : le cours aux mêmes jour et heures · cerclé : à d’autres heures</span>}
      </div>
    </div>
  );
}
