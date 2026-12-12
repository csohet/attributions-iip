/* (CS) LA FICHE DE BIEN-ÊTRE (Charles, 12 décembre 2026 : « F — la fiche par personne, avec la possibilité de cliquer pour avoir par
   semaine »). Quelques phrases en clair : la période la plus chargée entre deux congés, l'année face à la référence, la plus longue
   période sans congé, les récupérations et les soirées ; un clic ouvre le détail semaine par semaine. `semaines` :
   [{ lundi, statut, apres (minutes), avant?, recup? }]. */
import { useState } from 'react';

const hm = m => { m = Math.round(m || 0); const s = m < 0 ? '−' : ''; m = Math.abs(m); return `${s}${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };
const h1 = m => `${(m / 60).toFixed(1).replace('.', ',')} h`;
const court = l => { const [, mo, j] = String(l).split('-'); return `${Number(j)}/${Number(mo)}`; };
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const mois = l => MOIS[Number(String(l).split('-')[1]) - 1];

export function analyser(semaines, fraction = 1) {
  const ref = Math.round(36 * 60 * (Number(fraction) || 1));
  const periodes = []; let cur = null;
  for (const x of semaines) {
    if (x.statut === 'travail') { if (!cur) { cur = { debut: x.lundi, fin: x.lundi, n: 0, total: 0, chargees: 0 }; periodes.push(cur); }
      cur.fin = x.lundi; cur.n += 1; cur.total += x.apres || 0; if ((x.apres || 0) > ref + 120) cur.chargees += 1; }
    else cur = null;
  }
  periodes.forEach(p => { p.moy = p.n ? p.total / p.n : 0; });
  const travail = semaines.filter(x => x.statut === 'travail');
  const ecart = travail.reduce((t, x) => t + (x.apres || 0) - ref, 0);
  const lourde = periodes.filter(p => p.n >= 3).sort((a, b) => b.moy - a.moy)[0];
  const longue = [...periodes].sort((a, b) => b.n - a.n)[0];
  return { ref, periodes, ecart, lourde, longue, conges: semaines.length - travail.length,
    chargees: travail.filter(x => (x.apres || 0) > ref + 120).length, recups: semaines.filter(x => x.recup).length,
    changees: semaines.filter(x => x.avant != null && x.avant !== x.apres).length };
}

export default function FicheBienEtre({ nom, fraction = 1, semaines, soirs = null, sous = null, recup = null }) {
  const [ouvert, setOuvert] = useState(false);
  const a = analyser(semaines, fraction);
  const att = 'var(--c-attente)', ok = 'var(--c-reussi)';
  const phrases = [];
  if (a.lourde) {
    const charge = a.lourde.moy > a.ref + 90;
    phrases.push([charge ? att : ok, charge
      ? `${a.lourde.n} semaines à ${h1(a.lourde.moy)} en moyenne, de ${mois(a.lourde.debut)} à ${mois(a.lourde.fin)}`
      : `Charge régulière, au plus ${h1(a.lourde.moy)} en moyenne sur une période`]);
  }
  const violet = 'var(--c-faveur, #6B46C1)';
  const dateFr = x => String(x).split('-').reverse().join('/');
  if (recup) {
    if (recup.a_recuperer > 0) phrases.push([violet, `${hm(recup.a_recuperer)} à récupérer (${String(recup.jours).replace('.', ',')} jour(s)), à prendre avant le ${dateFr(recup.avant)}`]);
    else phrases.push([ok, 'Horaire classique tenu : rien à récupérer']);
    if (recup.manque >= 60) phrases.push([att, `${hm(recup.manque)} sous l’horaire classique (à replacer)`]);
  } else if (Math.abs(a.ecart) >= 60) phrases.push([att, a.ecart > 0 ? `${hm(a.ecart)} de plus que la référence sur l’année` : `${hm(-a.ecart)} sous la référence sur l’année (à replacer)`]);
  else phrases.push([ok, 'L’année tombe juste sur la référence']);
  if (a.longue) phrases.push([a.longue.n > 10 ? att : null, `Plus longue période sans congé : ${a.longue.n} semaines (${court(a.longue.debut)} → ${court(a.longue.fin)})`]);
  if (a.chargees) phrases.push([a.chargees > 4 ? att : null, `${a.chargees} semaine(s) chargée(s), plus de 2 h au-dessus de ${h1(a.ref)}`]);
  if (a.recups || soirs) phrases.push([null, [a.recups ? `${a.recups} récupération(s)` : null, soirs ? `${soirs} soirée(s) jusqu’à 21 h 30` : null, a.changees ? `${a.changees} semaine(s) changée(s) par le plan` : null].filter(Boolean).join(' · ')]);
  const alerte = phrases.some(([c]) => c === att);
  return (
    <div className="border-b border-slate-100 last:border-0">
      <button type="button" onClick={() => setOuvert(o => !o)} className="w-full text-left px-4 py-3 flex gap-4 items-start hover:bg-slate-50">
        <span className="mt-1.5 w-2 h-2 rounded-full flex-none" style={{ background: alerte ? att : ok }} />
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-slate-800">{nom}{sous && <span className="font-normal text-slate-500"> · {sous}</span>}</span>
          <ul className="m-0 mt-1 pl-4 list-disc text-second space-y-0.5">
            {phrases.map(([c, t], k) => <li key={k} style={{ color: c || undefined }}>{t}</li>)}
          </ul>
        </span>
        <span className="text-mention text-slate-500 whitespace-nowrap mt-1">{ouvert ? 'Masquer' : 'Semaine par semaine ›'}</span>
      </button>
      {ouvert && (
        <div className="px-4 pb-4 pl-10 space-y-3">
          {recup && recup.a_recuperer > 0 && (
            <table className="text-second">
              <thead><tr className="tab-entete"><th className="text-left px-2 py-1">D’où viennent les heures à récupérer</th><th className="text-right px-2 py-1">Heures</th><th className="text-right px-2 py-1">À récupérer</th></tr></thead>
              <tbody>
                <tr className="ligne-maison"><td className="px-2 py-1">Au-delà de l’horaire classique ({hm(recup.du)})</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.total)}</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.depassement)}</td></tr>
                <tr className="ligne-maison"><td className="px-2 py-1">Après 20 h ({recup.soirs} soirée(s)) : + 20 %</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.soir)}</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.bonus_soir)}</td></tr>
                <tr className="ligne-maison"><td className="px-2 py-1">Samedis ({recup.samedis}) : + 20 %</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.samedi)}</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.bonus_samedi)}</td></tr>
                <tr className="ligne-maison font-semibold"><td className="px-2 py-1">Total, à prendre avant le {dateFr(recup.avant)}</td><td></td><td className="px-2 py-1 text-right tabular-nums" style={{ color: violet }}>{hm(recup.a_recuperer)}</td></tr>
              </tbody>
            </table>)}
          {a.periodes.map((p, k) => (
            <div key={k}>
              <div className="text-mention text-slate-500 mb-1">Période {k + 1} : {court(p.debut)} → {court(p.fin)} · {p.n} semaine(s) · {h1(p.moy)} en moyenne</div>
              <div className="flex flex-wrap gap-1.5">
                {semaines.filter(x => x.statut === 'travail' && x.lundi >= p.debut && x.lundi <= p.fin).map(x => {
                  const v = x.apres || 0; const chg = x.avant != null && x.avant !== x.apres;
                  const fond = x.recup ? 'color-mix(in srgb, var(--c-faveur, #6B46C1) 18%, white)' : v > a.ref + 120 ? 'color-mix(in srgb, var(--c-attente) 22%, white)' : v < a.ref - 120 ? 'color-mix(in srgb, var(--c-disponible) 18%, white)' : 'rgb(var(--gris-50))';
                  return (
                    <div key={x.lundi} className="rounded-md px-2 py-1 text-mention text-center" style={{ background: fond, minWidth: '4.6rem', outline: chg ? '1.5px solid rgb(var(--gris-700))' : 'none' }}
                      title={chg ? `Avant le plan : ${hm(x.avant)}` : undefined}>
                      <div className="text-slate-500">{court(x.lundi)}</div>
                      <div className="font-semibold text-slate-800 tabular-nums">{hm(v)}</div>
                      {chg && <div className="text-slate-500 tabular-nums">avant {hm(x.avant)}</div>}
                      {x.recup && <div style={{ color: 'var(--c-faveur, #6B46C1)' }}>récup.</div>}
                    </div>);
                })}
              </div>
            </div>))}
          <div className="text-mention text-slate-500">{a.conges} semaine(s) de congé dans l’année. Orange : chargée · bleu : allégée · violet : récupération · cadre : changée par le plan.</div>
        </div>)}
    </div>
  );
}
