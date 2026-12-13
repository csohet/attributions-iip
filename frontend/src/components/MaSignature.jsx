// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* MA SIGNATURE — dans « Mon compte », pour le directeur et la direction adjointe : la signature manuscrite qui se pose sur
   les courriers qu'ils écrivent ou valident. Deux façons : importer une image (PNG, JPG — un scan sur fond blanc convient),
   ou la tracer à la main (souris, doigt, stylet). La qualité (« Directeur adjoint »…) se règle ici aussi.
   Les autres comptes ne voient rien : le serveur répond { peut: false }. */
import { useEffect, useRef, useState } from 'react';
import { IconSignature, IconUpload, IconPencil, IconEraser, IconTrash } from '@tabler/icons-react';
import { GroupeFenetre } from './ui.jsx';
import { authHeaders } from '../lib/api.js';

const appel = async (methode, corps) => {
  const r = await fetch('/api/ecrits/ma-signature', { method: methode, headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};

/* Le tracé : un trait marine sur fond transparent, épaissi aux mouvements lents comme une plume. */
function Trace({ onFini, onAnnuler }) {
  const toile = useRef(null);
  const etat = useRef({ actif: false, x: 0, y: 0, t: 0, traits: 0 });
  const [vide, setVide] = useState(true);
  useEffect(() => {
    const c = toile.current, r = window.devicePixelRatio || 1;
    c.width = c.clientWidth * r; c.height = c.clientHeight * r;
    const g = c.getContext('2d'); g.scale(r, r); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1B3A8A';
  }, []);
  const pos = ev => { const b = toile.current.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
  const appui = ev => { ev.preventDefault(); toile.current.setPointerCapture(ev.pointerId); const [x, y] = pos(ev); etat.current = { ...etat.current, actif: true, x, y, t: performance.now() }; };
  const bouge = ev => {
    const s = etat.current; if (!s.actif) return;
    const [x, y] = pos(ev), t = performance.now();
    const v = Math.hypot(x - s.x, y - s.y) / Math.max(1, t - s.t);
    const g = toile.current.getContext('2d');
    g.lineWidth = Math.max(1.2, 3.2 - v * 1.6);
    g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(x, y); g.stroke();
    etat.current = { ...s, x, y, t }; setVide(false);
  };
  const lache = () => { etat.current.actif = false; };
  const effacer = () => { const c = toile.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); setVide(true); };
  /* On garde la boîte utile : le tracé recadré, sans le blanc autour. */
  const garder = () => {
    const c = toile.current, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0) return;
    const m = 8, w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m, out = document.createElement('canvas');
    out.width = w; out.height = h; out.getContext('2d').drawImage(c, x0 - m, y0 - m, w, h, 0, 0, w, h);
    onFini(out.toDataURL('image/png'));
  };
  return (
    <div className="space-y-2">
      <canvas ref={toile} onPointerDown={appui} onPointerMove={bouge} onPointerUp={lache} onPointerLeave={lache}
        className="w-full max-w-[520px] h-44 rounded-champ border border-dashed border-slate-400 bg-white cursor-crosshair" style={{ touchAction: 'none' }} />
      <p className="text-mention text-slate-500 m-0">Signez dans le cadre avec la souris, le doigt ou un stylet.</p>
      <div className="flex gap-2">
        <button type="button" className="bouton bouton-fort" disabled={vide} onClick={garder}>Utiliser ce tracé</button>
        <button type="button" className="bouton inline-flex items-center gap-1" onClick={effacer}><IconEraser size={14} /> Effacer</button>
        <button type="button" className="bouton" onClick={onAnnuler}>Annuler</button>
      </div>
    </div>
  );
}

export default function MaSignature() {
  const [s, setS] = useState(null);
  const [tracer, setTracer] = useState(false);
  const [qualite, setQualite] = useState('');
  const [msg, setMsg] = useState('');
  const lire = () => appel('GET').then(x => { setS(x); setQualite(x.qualite || ''); }).catch(() => setS({ peut: false }));
  useEffect(() => { lire(); }, []);
  if (!s?.peut) return null;

  const enregistrer = async (image, source) => {
    try { await appel('PUT', { image, source, qualite }); setTracer(false); setMsg('✓ Signature enregistrée.'); lire(); }
    catch (e) { setMsg(`⚠ ${e.message}`); }
  };
  const importer = async f => {
    if (!f) return;
    if (!/image\/(png|jpe?g)/.test(f.type)) { setMsg('⚠ Image PNG ou JPG attendue.'); return; }
    const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
    enregistrer(url, 'import');
  };
  return (
    <GroupeFenetre titre="Ma signature">
      <p className="text-second text-slate-600 leading-relaxed mb-3">
        Elle se pose sur les courriers que vous écrivez ou validez (« Valider à mon nom »), sous « {s.nom}, {qualite || s.qualite} ».
        Les autres courriers sont signés « Le service administratif ».
      </p>
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-[240px] h-[110px] rounded-champ border border-slate-200 bg-white grid place-items-center">
          {s.image ? <img src={s.image} alt="Ma signature" className="max-h-[96px] max-w-[220px]" style={{ mixBlendMode: 'multiply' }} />
            : <span className="text-second text-slate-400 px-3 text-center">{s.defaut_etablissement ? 'La signature de l’établissement est utilisée.' : 'Aucune signature : vos courriers validés partiront sans signature manuscrite.'}</span>}
        </div>
        <div className="space-y-2 flex-1 min-w-[220px]">
          <label className="block"><span className="text-second text-slate-500">Qualité sous le nom</span>
            <input className="controle w-full max-w-[260px]" value={qualite} placeholder={s.qualite} onChange={e => setQualite(e.target.value)}
              onBlur={() => { if (qualite !== (s.qualite || '') && s.image) enregistrer('', s.source); }} /></label>
          <div className="flex flex-wrap gap-2">
            <label className="bouton inline-flex items-center gap-1 cursor-pointer"><IconUpload size={14} /> Importer une image
              <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={e => { importer(e.target.files?.[0]); e.target.value = ''; }} /></label>
            <button type="button" className="bouton inline-flex items-center gap-1" onClick={() => setTracer(true)}><IconPencil size={14} /> Signer à la main</button>
            {s.image && <button type="button" className="bouton inline-flex items-center gap-1" onClick={async () => { await appel('DELETE'); setMsg('Signature retirée.'); lire(); }}><IconTrash size={14} /> Retirer</button>}
          </div>
          <p className="text-mention text-slate-500 m-0 inline-flex items-center gap-1"><IconSignature size={13} /> Un scan sur fond blanc convient : le blanc disparaît sur le courrier.</p>
          {msg && <p className="text-second m-0">{msg}</p>}
        </div>
      </div>
      {tracer && <div className="mt-3"><Trace onFini={url => enregistrer(url, 'manuscrit')} onAnnuler={() => setTracer(false)} /></div>}
    </GroupeFenetre>
  );
}
