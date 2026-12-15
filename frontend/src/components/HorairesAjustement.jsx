// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useState } from 'react';
import { TuileEtat, EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, Encadre, ListeEtats, LigneEtat, PastilleEtat } from './ui.jsx';
import { demander, informer } from '../lib/dialogue.jsx';

/* MODULE 3 — L'AJUSTEMENT (horaires du personnel, lib/horairesEquipe.js `ajuster`). Lucie propose : décaler une journée (même durée),
   déplacer une pause, venir un jour non travaillé contre la récupération d'un jour de la même semaine — jamais dans le rouge, l'orange
   seulement s'il le faut, plages fixes et congés personnels tenus, 11 h de repos. Rien ne s'écrit avant « Accepter » (direction ou
   direction adjointe) ; chaque personne est alors prévenue. Une semaine qui change de durée se compense ailleurs (retoucherSemaine). */
const court = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');
const jourLong = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const hm = m => { if (m == null) return ''; const s = m < 0 ? '−' : ''; m = Math.abs(Math.round(m)); return `${s}${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

export default function HorairesAjustement({ api, lundiInitial = null }) {
  const [portee, setPortee] = useState(lundiInitial ? 'semaine' : 'annee');
  const [lundi, setLundi] = useState(lundiInitial);
  const [p, setP] = useState(null);
  const [calcul, setCalcul] = useState(false);
  const [ouverte, setOuverte] = useState(null);
  const lundis = portee === 'semaine' && lundi ? [lundi] : null;
  const proposer = async () => {
    setCalcul(true); setP(null);
    try { setP(await api('/ajuster', { method: 'POST', body: JSON.stringify({ lundis, ecrire: false }) })); }
    catch (e) { informer({ message: e.message }); } finally { setCalcul(false); }
  };
  useEffect(() => { if (lundiInitial) proposer(); }, [lundiInitial]); // eslint-disable-line react-hooks/exhaustive-deps
  const accepter = async () => {
    const n = p.resume.changements;
    if (!(await demander(`Accepter la proposition : ${n} changement(s) d’horaire sur ${p.resume.a_ajuster} semaine(s) ? Chaque personne concernée sera prévenue.`))) return;
    setCalcul(true);
    try {
      const r = await api('/ajuster', { method: 'POST', body: JSON.stringify({ lundis: p.semaines.map(s => s.lundi), ecrire: true }) });
      informer({ message: `✓ ${r.semaines.reduce((t, s) => t + s.personnes.length, 0)} semaine(s) de personnes mises à jour ; l’équipe est prévenue.` });
      setP(null);
    } catch (e) { informer({ message: e.message }); } finally { setCalcul(false); }
  };
  const avecChangements = p ? p.semaines.filter(s => s.changes.length || s.trous_apres.length) : [];
  return (
    <div className="space-y-4">
      <div className="carte overflow-hidden">
        <EnteteCarte titre="Faire coller l’équipe aux besoins" sous="une proposition, rien n’est écrit avant « Accepter »">
          <div className="segments">
            <button type="button" className={portee === 'annee' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => setPortee('annee')}>Toute l’année à venir</button>
            <button type="button" className={portee === 'semaine' ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'} onClick={() => setPortee('semaine')}>Une semaine</button>
          </div>
          {portee === 'semaine' && <input type="date" className="controle border border-slate-300 rounded-champ" value={lundi || ''} onChange={e => setLundi(e.target.value)} aria-label="Une date de la semaine" />}
          <button type="button" className="bouton" disabled={calcul || (portee === 'semaine' && !lundi)} onClick={proposer}>{calcul ? 'Calcul…' : 'Proposer'}</button>
          {p && p.resume.changements > 0 && <button type="button" className="bouton bouton-fort" disabled={calcul} onClick={accepter}>Accepter et prévenir l’équipe</button>}
        </EnteteCarte>
        {!p && !calcul && <p className="px-4 py-3 text-sm text-slate-600">Lucie lit les besoins (module 2), les desiderata et les charges (module 1), puis propose pour chaque semaine à venir les changements qui comblent les trous : <b>jamais le rouge</b>, l’orange seulement s’il le faut, plages fixes et congés personnels tenus, 11 h de repos. Les mois approuvés ne bougent pas.</p>}
        {calcul && <p className="px-4 py-3 text-sm text-slate-500">Lucie calcule…</p>}
      </div>
      {p && <>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
          <TuileEtat etat={p.resume.restent ? 'surveiller' : 'reussi'} valeur={`${p.resume.a_ajuster - p.resume.restent} / ${p.resume.a_ajuster}`} libelle="semaines à trous couvertes" precision={`${p.resume.semaines_vues} semaine(s) regardée(s)`} />
          <TuileEtat etat={p.resume.restent ? 'corriger' : 'reussi'} valeur={p.resume.restent} libelle="semaine(s) avec un trou qui reste" precision="personne en vert ni en orange" />
          <TuileEtat etat="neutre" valeur={p.resume.changements} libelle="changement(s) proposé(s)" precision={`${p.resume.demi_heures_orange} demi-heure(s) prise(s) dans l’orange`} />
          <TuileEtat etat={p.resume.signales ? 'surveiller' : 'reussi'} valeur={p.resume.signales} libelle="point(s) signalé(s)" precision="règles du temps de travail" />
        </div>
        {!avecChangements.length && <Encadre etat="reussi" titre="Rien à ajuster">Toutes les semaines regardées sont couvertes.</Encadre>}
        <ListeEtats>
          {avecChangements.map(s => (
            <LigneEtat key={s.lundi} etat={s.trous_apres.length ? 'surveiller' : 'reussi'} titre={`Semaine du ${court(s.lundi)}`}
              sous={`${s.changes.length} changement(s) · ${s.trous_avant.length} trou(s) avant → ${s.trous_apres.length} après${s.signale.length ? ` · ${s.signale.length} point(s) signalé(s)` : ''}`}
              onClick={() => setOuverte(o => (o === s.lundi ? null : s.lundi))} ouverte={ouverte === s.lundi}>
              {ouverte === s.lundi && <div className="space-y-2">
                {s.changes.length > 0 && <Tableau dense>
                  <TableauEntete><Th>Qui</Th><Th>Jour</Th><Th>Avant</Th><Th>Proposé</Th><Th>Compensé</Th></TableauEntete>
                  <tbody>{[...s.changes].sort((a, b) => a.date.localeCompare(b.date) || a.nom.localeCompare(b.nom)).map((c, i) => <Tr key={i}>
                    <Td>{c.nom}</Td><Td>{jourLong(c.date)}</Td><Td>{c.avant || <span className="text-slate-400">ne travaillait pas</span>}</Td>
                    <Td>{c.apres}<span className="text-second text-slate-500">{c.pause}</span> {c.orange > 0 && <PastilleEtat etat="surveiller" title="demi-heures prises dans l’orange">{c.orange} × ½ h orange</PastilleEtat>}</Td>
                    <Td className="text-second">{c.recupere ? `en échange : ${c.recupere}` : 'même durée'}</Td></Tr>)}</tbody>
                </Tableau>}
                {s.personnes.some(x => x.compensees.length || x.au_solde) && <p className="text-second text-slate-600">{s.personnes.filter(x => x.compensees.length || x.au_solde).map(x => `${x.nom} : ${x.compensees.length ? `compensé sur ${x.compensees.map(court).join(', ')}` : ''}${x.au_solde ? ` · solde de l’année ${hm(x.au_solde)}` : ''}`).join(' — ')}</p>}
                {s.trous_apres.length > 0 && <Encadre etat="corriger" titre="Ce qui reste à couvrir">{s.trous_apres.map((t, i) => <div key={i}>{jourLong(t.date)} : {t.de} → {t.a} (il manque {t.manque})</div>)}</Encadre>}
                {s.signale.length > 0 && <Encadre etat="surveiller" titre="Signalé">{s.signale.map((x, i) => <div key={i}>{x}</div>)}</Encadre>}
              </div>}
            </LigneEtat>
          ))}
        </ListeEtats>
      </>}
    </div>
  );
}
