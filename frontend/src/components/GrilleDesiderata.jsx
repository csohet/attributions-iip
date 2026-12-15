// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useRef, useState } from 'react';

/* LA GRILLE DES DESIDERATA (horaires du personnel, module 1 — lib/horairesEquipe.js). Lundi → dimanche, de demi-heure en
   demi-heure de 7 h à 21 h 30 ; chaque case vaut 1 « volontiers » (vert), 2 « si nécessaire » (orange), 0 « impossible » (rouge) —
   les couleurs et le sens du dessin peint du planning de l'école (AgendaSemaine). On choisit un pinceau puis on clique ou on glisse. `base` (7 journées) se dessine en cadre : l'horaire de base de la personne. `besoins`
   (facultatif, 7 × 29 nombres) s'écrit en petit dans chaque case : ce que l'école demande. */
export const CASES = 29;
export const DEBUT = 7 * 60;
const JOURS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
export const TEINTE = { 1: 'var(--c-reussi)', 2: 'var(--c-attente)', 0: 'var(--c-refuse)' };
export const NOM = { 1: 'Volontiers', 2: 'Si nécessaire', 0: 'Impossible' };
const min = h => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const heure = k => { const m = DEBUT + k * 30; return m % 60 ? '' : `${m / 60} h`; };

export function LegendeDesiderata({ pinceau = null, onPinceau = null }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-second">
      {onPinceau && <span className="font-semibold text-iip-texte">Pinceau :</span>}
      {['1', '2', '0'].map(v => {
        const contenu = <><span className="inline-block w-3 h-3 rounded-sm" style={{ background: TEINTE[v] }} />{NOM[v]}</>;
        return onPinceau
          ? <button key={v} type="button" onClick={() => onPinceau(v)} className={`controle inline-flex items-center gap-1.5 border rounded-champ px-2 ${pinceau === v ? 'border-2' : 'border-slate-300'}`}
            style={pinceau === v ? { borderColor: TEINTE[v] } : null} aria-pressed={pinceau === v}>{contenu}</button>
          : <span key={v} className="inline-flex items-center gap-1.5">{contenu}</span>;
      })}
    </div>
  );
}

export default function GrilleDesiderata({ grille, onChange = null, base = null, besoins = null, pinceau = '1', compact = false }) {
  const [g, setG] = useState(grille);
  useEffect(() => { setG(grille); }, [grille]);
  const peint = useRef(null);       // la valeur que pose le glisser en cours
  const dernier = useRef(null);     // la dernière case peinte du geste
  const lecture = !onChange;
  const courant = useRef(grille);
  const poser = (i, v) => { const x = courant.current; if (x[i] === v) return; courant.current = x.slice(0, i) + v + x.slice(i + 1); setG(courant.current); };
  useEffect(() => { courant.current = grille; }, [grille]);
  const fin = () => {
    if (peint.current == null) return;
    peint.current = null;
    if (courant.current !== grille) onChange?.(courant.current);
  };
  useEffect(() => { window.addEventListener('pointerup', fin); return () => window.removeEventListener('pointerup', fin); });
  const dansBase = (d, k) => {
    const j = base?.[d]; if (!j || min(j.debut) == null) return false;
    const m = DEBUT + k * 30;
    return m >= min(j.debut) && m + 30 <= min(j.fin) + 5 && !(min(j.pause_debut) != null && m >= min(j.pause_debut) && m < min(j.pause_fin));
  };
  const h = compact ? 11 : 15;
  return (
    <div className="overflow-x-auto select-none" style={{ touchAction: lecture ? 'auto' : 'none' }}
      onPointerMove={lecture ? undefined : e => {
        if (peint.current == null) return;
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const i = el?.dataset?.i; if (i == null) return;
        // Un geste rapide saute des cases : on peint toute la ligne droite depuis la dernière case peinte.
        const a = dernier.current ?? Number(i), b = Number(i);
        const [d0, k0, d1, k1] = [Math.floor(a / CASES), a % CASES, Math.floor(b / CASES), b % CASES];
        const pas = Math.max(Math.abs(d1 - d0), Math.abs(k1 - k0), 1);
        for (let t = 0; t <= pas; t++) poser(Math.round(d0 + (d1 - d0) * t / pas) * CASES + Math.round(k0 + (k1 - k0) * t / pas), peint.current);
        dernier.current = b;
      }}>
      <div className="grid" style={{ gridTemplateColumns: `40px repeat(7, minmax(${compact ? 30 : 48}px, 1fr))`, minWidth: compact ? 260 : 400 }}>
        <div />
        {JOURS.map(j => <div key={j} className="text-second font-semibold text-center pb-1">{j}</div>)}
        {Array.from({ length: CASES }, (_, k) => [
          <div key={`h${k}`} className="text-mention text-slate-400 text-right pr-1.5 tabular-nums" style={{ height: h, lineHeight: `${h}px` }}>{heure(k)}</div>,
          ...JOURS.map((_, d) => {
            const i = d * CASES + k, v = g[i];
            const n = besoins ? besoins[d]?.[k] : null;
            return (
              <div key={`${d}-${k}`} data-i={i} title={`${JOURS[d]} ${String(Math.floor((DEBUT + k * 30) / 60)).padStart(2, '0')}:${k % 2 ? '30' : '00'} — ${NOM[v]}${n ? ` · ${n} demandé(s)` : ''}`}
                onPointerDown={lecture ? undefined : e => { e.preventDefault(); e.currentTarget.releasePointerCapture?.(e.pointerId); peint.current = pinceau; dernier.current = i; poser(i, pinceau); }}
                className="border-r border-b border-white text-center"
                style={{ height: h, background: TEINTE[v], opacity: v === '2' ? 0.75 : 1, boxShadow: dansBase(d, k) ? 'inset 0 0 0 2px var(--c-principal)' : 'none',
                  cursor: lecture ? 'default' : 'crosshair', fontSize: 9, lineHeight: `${h - 1}px`, color: '#fff' }}>{n ? n : ''}</div>
            );
          }),
        ])}
      </div>
    </div>
  );
}

/** Le compte d'une grille : heures vertes et orange par semaine. */
export function compteGrille(g) {
  let v = 0, o = 0;
  for (const c of String(g || '')) { if (c === '1') v += 30; if (c === '2') o += 30; }
  return { vert: v, orange: o };
}
