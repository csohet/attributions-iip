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

export default function FicheBienEtre({ nom, fraction = 1, semaines, soirs = null, sous = null, recup = null, detailSeul = false }) {
  const [ouvert, setOuvert] = useState(detailSeul);
  const a = analyser(semaines, fraction);
  const att = 'var(--c-attente)', ok = 'var(--c-reussi)', violet = 'var(--c-faveur, #6B46C1)';
  const dateFr = x => String(x).split('-').reverse().join('/');
  const phrases = [];
  if (a.lourde && a.lourde.moy > a.ref + 90) phrases.push([att, `${a.lourde.n} semaines à ${h1(a.lourde.moy)} en moyenne, de ${mois(a.lourde.debut)} à ${mois(a.lourde.fin)}`]);
  if (recup?.manque >= 60) phrases.push([att, `${hm(recup.manque)} sous l’horaire classique (à replacer)`]);
  if (a.longue && a.longue.n > 10) phrases.push([att, `${a.longue.n} semaines d’affilée sans congé (${court(a.longue.debut)} → ${court(a.longue.fin)})`]);
  if (a.chargees > 4) phrases.push([att, `${a.chargees} semaines chargées, plus de 2 h au-dessus de ${h1(a.ref)}`]);
  const alerte = phrases.length > 0;
  const fond = x => {
    if (x.statut !== 'travail') return 'color-mix(in srgb, var(--c-reussi) 22%, white)';
    if (x.recup) return violet;
    const v = x.apres || 0;
    return v > a.ref + 120 ? 'var(--c-attente)' : v < a.ref - 120 ? 'var(--c-disponible)' : 'color-mix(in srgb, var(--c-principal, #16406A) 45%, white)';
  };
  const Gros = ({ v, l, c }) => (
    <div><div className="text-[24px] leading-tight font-semibold tabular-nums" style={{ color: c }}>{v}</div><div className="text-second text-slate-500">{l}</div></div>);
  return (
    <div className={detailSeul ? 'border-y border-slate-100 bg-white' : 'carte overflow-hidden'}>
      <div className="px-5 pt-4 pb-3">
        <div className="flex items-center gap-2 mb-3">
          <span className="w-2.5 h-2.5 rounded-full flex-none" style={{ background: alerte ? att : ok }} />
          <span className="font-semibold text-slate-800">{nom}</span>{sous && <span className="text-slate-500 text-second">· {sous}</span>}
        </div>
        {!detailSeul && <div className="flex flex-wrap gap-x-10 gap-y-3">
          <Gros v={hm(recup?.du ?? a.ref * semaines.filter(x => x.statut === 'travail').length)} l="horaire classique prévu" />
          {recup && <Gros v={`${recup.a_recuperer > 0 ? '+ ' : ''}${hm(recup.a_recuperer)}`} l="à récupérer" c={recup.a_recuperer > 0 ? violet : undefined} />}
          {recup && <Gros v={`${String(recup.jours).replace('.', ',')} jour${recup.jours > 1 ? 's' : ''}`} l={`à prendre avant le ${dateFr(recup.avant)} (semaine 1 suivante)`} />}
          <Gros v={`${a.longue?.n || 0} sem.`} l="plus longue période sans congé" c={(a.longue?.n || 0) > 10 ? att : undefined} />
          {soirs != null && <Gros v={soirs} l="soirées jusqu’à 21 h 30" />}
        </div>}
        {phrases.length > 0 && (
          <ul className="m-0 mt-3 pl-4 list-disc text-second space-y-0.5">{phrases.map(([c, t], k) => <li key={k} style={{ color: c }}>{t}</li>)}</ul>)}
        {!detailSeul && <div className="mt-4">
          <div className="flex gap-[3px] items-stretch">
            {semaines.map(x => (
              <span key={x.lundi} className="flex-1 h-6 rounded-[3px]" style={{ background: fond(x), outline: x.avant != null && x.avant !== x.apres ? '1.5px solid rgb(var(--gris-700))' : 'none', outlineOffset: -1 }}
                title={`Semaine du ${court(x.lundi)} : ${x.statut !== 'travail' ? 'congé' : hm(x.apres)}${x.avant != null && x.avant !== x.apres ? ` (avant ${hm(x.avant)})` : ''}${x.recup ? ' · récupération' : ''}`} />))}
            {recup?.a_recuperer > 0 && (
              <span className="ml-1 px-2 h-6 rounded-[3px] text-white text-mention flex items-center whitespace-nowrap" style={{ background: violet }}
                title="La récupération se prend avant la semaine 1 de l’année suivante">{String(recup.jours).replace('.', ',')} j à prendre</span>)}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-mention text-slate-500">
            {[['color-mix(in srgb, var(--c-principal, #16406A) 45%, white)', 'horaire classique'], ['color-mix(in srgb, var(--c-reussi) 22%, white)', 'congés de l’école'],
              ['var(--c-attente)', 'semaine chargée'], ['var(--c-disponible)', 'allégée'], [violet, 'récupération']].map(([c, l]) => (
              <span key={l}><i className="inline-block w-2.5 h-2.5 rounded-sm mr-1 align-[-1px]" style={{ background: c }} />{l}</span>))}
            <button type="button" onClick={() => setOuvert(o => !o)} className="ml-auto text-iip-blue hover:underline">{ouvert ? 'Masquer le détail' : 'Le détail, semaine par semaine ›'}</button>
          </div>
        </div>}
      </div>
      {ouvert && (
        <div className="px-5 pb-5 pt-1 space-y-4 border-t border-slate-100">
          {recup && (
            <div>
              <div className="intertitre mt-3">D’où viennent les heures à récupérer</div>
              <table className="w-full text-second">
                <thead><tr className="tab-entete"><th className="text-left px-2 py-1">Source</th><th className="text-right px-2 py-1">Heures réelles</th><th className="text-right px-2 py-1">Comptées</th><th className="text-right px-2 py-1">À récupérer</th></tr></thead>
                <tbody>
                  <tr className="ligne-maison"><td className="px-2 py-1">Heures en plus de l’horaire classique ({hm(recup.du)})</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.total)}</td><td className="px-2 py-1 text-right">× 1</td><td className="px-2 py-1 text-right tabular-nums" style={{ color: violet }}>{hm(recup.depassement)}</td></tr>
                  <tr className="ligne-maison"><td className="px-2 py-1">Après 20 h ({recup.soirs} soirée{recup.soirs > 1 ? 's' : ''})</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.soir)}</td><td className="px-2 py-1 text-right">+ 20 %</td><td className="px-2 py-1 text-right tabular-nums" style={{ color: violet }}>{hm(recup.bonus_soir)}</td></tr>
                  <tr className="ligne-maison"><td className="px-2 py-1">Samedis ({recup.samedis})</td><td className="px-2 py-1 text-right tabular-nums">{hm(recup.samedi)}</td><td className="px-2 py-1 text-right">+ 20 %</td><td className="px-2 py-1 text-right tabular-nums" style={{ color: violet }}>{hm(recup.bonus_samedi)}</td></tr>
                  <tr className="ligne-maison font-semibold"><td className="px-2 py-1">Total</td><td></td><td></td><td className="px-2 py-1 text-right tabular-nums" style={{ color: violet }}>{hm(recup.a_recuperer)}</td></tr>
                </tbody>
              </table>
              <p className="text-mention text-slate-500 mt-1">Les heures du soir et du samedi font partie de l’horaire ; seul leur supplément de 20 % va au compteur, sauf ce qui dépasse l’horaire classique, qui y va en entier. Une récupération prise avant la semaine 1 compense l’année qui se termine.</p>
            </div>)}
          <div className="intertitre">Semaine par semaine</div>
          {a.periodes.map((p, k) => (
            <div key={k}>
              <div className="text-mention text-slate-500 mb-1">Période {k + 1} : {court(p.debut)} → {court(p.fin)} · {p.n} semaine(s) · {h1(p.moy)} en moyenne</div>
              <div className="flex flex-wrap gap-1.5">
                {semaines.filter(x => x.statut === 'travail' && x.lundi >= p.debut && x.lundi <= p.fin).map(x => {
                  const v = x.apres || 0; const chg = x.avant != null && x.avant !== x.apres;
                  const f = x.recup ? 'color-mix(in srgb, var(--c-faveur, #6B46C1) 18%, white)' : v > a.ref + 120 ? 'color-mix(in srgb, var(--c-attente) 22%, white)' : v < a.ref - 120 ? 'color-mix(in srgb, var(--c-disponible) 18%, white)' : 'rgb(var(--gris-50))';
                  return (
                    <div key={x.lundi} className="rounded-md px-2 py-1 text-mention text-center" style={{ background: f, minWidth: '4.6rem', outline: chg ? '1.5px solid rgb(var(--gris-700))' : 'none' }}>
                      <div className="text-slate-500">{court(x.lundi)}</div>
                      <div className="font-semibold text-slate-800 tabular-nums">{hm(v)}</div>
                      {chg && <div className="text-slate-500 tabular-nums">avant {hm(x.avant)}</div>}
                      {x.recup && <div style={{ color: violet }}>récup.</div>}
                    </div>);
                })}
              </div>
            </div>))}
        </div>)}
    </div>
  );
}
