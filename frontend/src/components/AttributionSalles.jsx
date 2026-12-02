/**
 * L'ATTRIBUTION DES LOCAUX DU CAMPUS (3.5.928, Charles, 2 décembre 2026 ; maquette validée : « je VEUX que le design SOIT exactement
 * celui que tu proposes »). Trois écrans, ceux de la maquette :
 *   1. Proposer et retoucher — Lucie calcule (moteur du simulateur), on accepte, garde ou choisit une autre salle, cours par cours ;
 *   2. Valider et exporter — la validation (direction ou secrétariat, en son nom), puis le fichier pour Hyperplanning ;
 *   3. Ce que voit la HELB — `PropositionHelb`, sur la page du lien (`pages/SallesPubliques.jsx`) : lecture et commentaires.
 * Serveur : `backend/src/lib/attributionSalles.js`, routes `/api/simulateur-salles/:id/attribution…`.
 */
import { useEffect, useMemo, useState } from 'react';
import { authHeaders } from '../lib/api.js';
import { saisir, informer } from '../lib/dialogue.jsx';
import { calculerProposition, JOURS, JOURS_COURTS, BLOCS, libelleSalle } from '../lib/attributionSalles.js';
import { estSalleDeCours } from './SimulateurSalles.jsx';
import './campus.css';

const COUL = { marine: '#23406B', orange: '#EEA83B', ciel: '#4AA8DE', vert: '#6AA843', bleu: '#3C93CE', rouge: '#D2334A', violet: '#8E3A8F', encre: '#1E2A3B', gris: '#667385', filet: '#DDE3EC', pale: '#F2F5F9' };
const api = (url, o = {}) => fetch(`/api/simulateur-salles${url}`, { ...o, headers: { ...authHeaders(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`); return j; });
const fmt = n => Number(n || 0).toLocaleString('fr-BE');
const quand = s => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString('fr-BE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const fondCase = n => (!n ? COUL.pale : n < 4 ? '#D3E8F6' : n < 7 ? '#9ACDEE' : COUL.marine);

/* ─── Les pièces communes aux trois écrans ─── */
export function TeteCampus({ titre, sous, etapes }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '16px 32px', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.18em', textTransform: 'uppercase', color: COUL.orange }}>Campus Erasme · attribution des locaux</span>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 800, color: COUL.marine }}>{titre}</h1>
        <span style={{ fontSize: 14, color: COUL.gris }}>{sous}</span>
      </div>
      {etapes}
    </header>);
}
function Etapes({ face, setFace, valide }) {
  const e = (k, l, ok = true) => {
    const actif = face === k;
    return <button key={k} type="button" onClick={() => ok && setFace(k)} disabled={!ok}
      style={{ padding: '8px 14px', background: actif ? COUL.marine : '#fff', color: actif ? '#fff' : ok ? COUL.marine : COUL.gris, fontWeight: 700, fontSize: 13, border: `1px solid ${actif ? COUL.marine : COUL.filet}`, cursor: ok ? 'pointer' : 'default' }}>{l}</button>;
  };
  return <nav aria-label="Étapes" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{e('proposer', '1 · Proposer et retoucher')}{e('valider', '2 · Valider')}{e('valider', '3 · Exporter', valide)}</nav>;
}
function Tuile({ fond, chiffre, libelle }) {
  return <div style={{ background: fond, color: '#fff', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 2 }}><b style={{ fontSize: 28, lineHeight: 1.15 }}>{chiffre}</b><span style={{ fontSize: 13 }}>{libelle}</span></div>;
}
const Bloc = ({ angle, style, children }) => <section className="campus-angle" style={{ '--cp-angle': angle, padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12, ...style }}>{children}</section>;
const H2 = ({ children }) => <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: COUL.marine }}>{children}</h2>;
const Th = ({ children, droite }) => <th style={{ padding: '8px 6px', borderBottom: `1px solid ${COUL.marine}`, textAlign: droite ? 'right' : 'left', color: COUL.marine, fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase', fontWeight: 800, background: 'transparent' }}>{children}</th>;
const Td = ({ children, style }) => <td style={{ padding: '10px 6px', borderBottom: `1px solid ${COUL.filet}`, verticalAlign: 'top', ...style }}>{children}</td>;
const bouton = (actif, coul) => ({ padding: '6px 10px', fontSize: 12, fontWeight: 700, border: `1px solid ${actif ? coul : COUL.filet}`, background: actif ? coul : '#fff', color: actif ? '#fff' : COUL.marine, cursor: 'pointer' });
const BoutonFort = ({ children, ...p }) => <button type="button" {...p} style={{ padding: '11px 18px', background: COUL.marine, color: '#fff', border: 0, fontWeight: 700, fontSize: 14, cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.5 : 1, ...p.style }}>{children}</button>;
const BoutonCadre = ({ children, ...p }) => <button type="button" {...p} style={{ padding: '8px 14px', background: '#fff', color: COUL.marine, border: `1px solid ${COUL.marine}`, fontWeight: 700, fontSize: 13, cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.45 : 1, ...p.style }}>{children}</button>;

/* ─── L'outil, dans Lucie (direction et secrétariat) ─── */
export default function AttributionSalles({ simulation }) {
  const D = simulation.donnees, id = simulation.id;
  const [face, setFace] = useState('proposer');
  const [etat, setEtat] = useState(null);           // { attribution, commentaires, journal }
  const [erreur, setErreur] = useState(null);
  const [calcul, setCalcul] = useState(false);
  const [regle, setRegle] = useState('creneau');
  const [presents, setPresents] = useState(80);
  const [sel, setSel] = useState(null);
  const [choix, setChoix] = useState(null);          // la ligne dont on choisit une autre salle

  const charger = () => api(`/${id}/attribution`).then(e => {
    setEtat(e);
    if (e.attribution) { setRegle(e.attribution.regle); setPresents(e.attribution.presents); }
  }).catch(x => setErreur(x.message));
  useEffect(() => { charger(); }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const a = etat?.attribution, L = a?.lignes || [], valide = a?.statut === 'valide';
  const C = etat?.commentaires || [];
  const ouverts = C.filter(c => !c.reponse);

  const recalculer = async () => {
    setErreur(null); setCalcul(true);
    await new Promise(r => setTimeout(r, 30));   // laisse l'écran dire « Lucie calcule… »
    try {
      const { lignes, mesure } = calculerProposition(D, { regle, presents });
      setEtat(await api(`/${id}/attribution`, { method: 'POST', body: JSON.stringify({ regle, presents, lignes, mesure }) }));
    } catch (x) { setErreur(x.message); } finally { setCalcul(false); }
  };
  const decider = async decisions => {
    setErreur(null);
    try { setEtat(await api(`/${id}/attribution/decisions`, { method: 'PUT', body: JSON.stringify({ decisions }) })); } catch (x) { setErreur(x.message); }
  };

  // La grille : nombre de cours déplacés par créneau.
  const parCreneau = useMemo(() => { const m = {}; L.forEach(l => { const k = `${l.j}-${l.b}`; m[k] = (m[k] || 0) + 1; }); return m; }, [L]);
  const jours = [0, 1, 2, 3, 4].concat(L.some(l => l.j === 5) ? [5] : []);
  const blocs = [0, 1, 2, 3].concat(L.some(l => l.b === 4) ? [4] : []);
  const choisi = sel || (L.length ? Object.entries(parCreneau).sort((x, y) => y[1] - x[1])[0][0] : '3-1');
  const [sj, sb] = choisi.split('-').map(Number);
  const lignesSel = L.filter(l => l.j === sj && l.b === sb);
  const comms = cle => C.filter(c => c.cle === cle);

  const sallesCours = useMemo(() => D.salles.filter(x => estSalleDeCours(x) && x[1] != null).sort((x, y) => x[1] - y[1]), [D]);

  if (!etat && !erreur) return <div className="campus campus-police" style={{ padding: 24, color: COUL.gris }}>Chargement…</div>;

  return (
    <div className="campus campus-police" style={{ boxSizing: 'border-box', padding: '8px 0 32px', color: COUL.encre, display: 'flex', flexDirection: 'column', gap: 22 }}>
      {face === 'proposer' && (<>
        <TeteCampus titre={simulation.nom || 'Les salles du campus'}
          sous={a ? `Proposition calculée le ${quand(a.calcule_le)}${a.calcule_par ? ` par ${a.calcule_par}` : ''} · ${valide ? `validée le ${quand(a.valide_le)}` : 'brouillon, rien n’est encore validé'}` : 'Aucune proposition encore : choisissez la règle, puis « Calculer la proposition ».'}
          etapes={<Etapes face={face} setFace={setFace} valide={valide} />} />

        {erreur && <p role="alert" style={{ margin: 0, padding: '10px 14px', background: '#FBE7EA', color: COUL.encre, fontSize: 14 }}>{erreur}</p>}

        <Bloc angle={COUL.marine} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: '14px 28px', alignItems: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: COUL.gris }}>Source
            <span style={{ fontSize: 14, color: COUL.encre, padding: '8px 10px', border: `1px solid ${COUL.filet}`, background: '#fff', minWidth: 260 }}>{simulation.nom}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: COUL.gris }}>Règle</span>
            <div role="group" aria-label="Règle de répartition" style={{ display: 'flex', border: `1px solid ${COUL.marine}` }}>
              {[['creneau', 'Créneau par créneau'], ['fixe', 'Même salle tout le quadrimestre']].map(([v, l]) => (
                <button key={v} type="button" disabled={valide} onClick={() => setRegle(v)}
                  style={{ padding: '9px 14px', border: 0, fontSize: 13, fontWeight: 700, background: regle === v ? COUL.marine : '#fff', color: regle === v ? '#fff' : COUL.marine, cursor: valide ? 'default' : 'pointer' }}>{l}</button>))}
            </div>
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: COUL.gris }}>Présents comptés
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, fontWeight: 800, color: COUL.marine }}>
              <input type="range" min="50" max="100" value={presents} disabled={valide} onChange={e => setPresents(+e.target.value)} aria-label="Part des inscrits présents" style={{ accentColor: COUL.marine, width: 160 }} /> {presents} %</span>
          </label>
          <BoutonFort onClick={recalculer} disabled={calcul || valide} style={{ marginLeft: 'auto' }}>{calcul ? 'Lucie calcule…' : a ? 'Recalculer la proposition' : 'Calculer la proposition'}</BoutonFort>
          {valide && <span style={{ fontSize: 13, color: COUL.gris, flexBasis: '100%' }}>La répartition est validée : rouvrez-la à l’étape 2 pour la recalculer ou changer une décision.</span>}
        </Bloc>

        {a && (<>
          <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <Tuile fond={COUL.rouge} chiffre={a.mesure ? `${fmt(a.mesure.avant)} → ${fmt(a.mesure.apres)}` : '—'} libelle="places manquantes aux heures de tension" />
            <Tuile fond={COUL.bleu} chiffre={fmt(a.bilan.total)} libelle="cours dont la salle change" />
            <Tuile fond={COUL.vert} chiffre={fmt(a.bilan.acceptes)} libelle="changements acceptés" />
            <Tuile fond={COUL.violet} chiffre={fmt(ouverts.length)} libelle="commentaires de la HELB à lire" />
          </section>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
            <Bloc angle={COUL.orange} style={{ flex: '1 1 380px' }}>
              <H2>Où la proposition change quelque chose</H2>
              <p style={{ margin: 0, fontSize: 13, color: COUL.gris }}>Nombre de cours déplacés par créneau, sur tout le quadrimestre. Choisissez un créneau.</p>
              <div style={{ display: 'grid', gridTemplateColumns: `64px repeat(${jours.length}, minmax(0, 1fr))`, gap: 4, fontSize: 13 }}>
                <span />
                {jours.map(j => <b key={j} style={{ textAlign: 'center', color: COUL.gris }}>{JOURS_COURTS[j]}</b>)}
                {blocs.map(b => [
                  <b key={`h${b}`} style={{ alignSelf: 'center', color: COUL.encre }}>{BLOCS[b]}</b>,
                  ...jours.map(j => {
                    const k = `${j}-${b}`, n = parCreneau[k] || 0, est = choisi === k;
                    return <button key={k} type="button" onClick={() => { setSel(k); setChoix(null); }} aria-label={`${JOURS[j]} ${BLOCS[b]} : ${n} cours déplacés`}
                      style={{ height: 38, border: est ? `2px solid ${COUL.orange}` : `1px solid ${COUL.filet}`, background: fondCase(n), color: n >= 7 ? '#fff' : COUL.encre, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{n || ''}</button>;
                  })])}
              </div>
              <div style={{ display: 'flex', gap: 14, fontSize: 12, color: COUL.gris, flexWrap: 'wrap' }}>
                <span><i style={{ display: 'inline-block', width: 11, height: 11, background: COUL.pale, border: `1px solid ${COUL.filet}`, verticalAlign: -1, marginRight: 5 }} />rien ne change</span>
                <span><i style={{ display: 'inline-block', width: 11, height: 11, background: '#9ACDEE', verticalAlign: -1, marginRight: 5 }} />quelques cours</span>
                <span><i style={{ display: 'inline-block', width: 11, height: 11, background: COUL.marine, verticalAlign: -1, marginRight: 5 }} />beaucoup</span>
              </div>
            </Bloc>

            <Bloc angle={COUL.bleu} style={{ flex: '999 1 640px', minWidth: 0 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <H2>{JOURS[sj]} {BLOCS[sb]} — {a.regle === 'fixe' ? 'tout le quadrimestre' : 'semaine type du quadrimestre'}</H2>
                {!valide && lignesSel.length > 0 && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <BoutonCadre onClick={() => decider(Object.fromEntries(lignesSel.map(l => [l.cle, 'ok'])))}>Tout accepter</BoutonCadre>
                    <button type="button" onClick={() => decider(Object.fromEntries(lignesSel.map(l => [l.cle, 'non'])))}
                      style={{ padding: '8px 14px', background: '#fff', color: COUL.gris, border: `1px solid ${COUL.filet}`, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>Tout garder comme avant</button>
                  </div>)}
              </div>
              {lignesSel.length === 0 ? <p style={{ margin: 0, fontSize: 14, color: COUL.gris }}>Rien ne change à ce créneau : chaque cours garde sa salle.</p> : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="hors-maison" data-numeros="non" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 760 }}>
                    <thead><tr><Th>Cours</Th><Th>Formation</Th><Th droite>Étud.</Th><Th>Aujourd’hui</Th><Th>Proposé</Th><Th>Pourquoi</Th><Th>Décision</Th></tr></thead>
                    <tbody>
                      {lignesSel.map(l => {
                        const d = l.decision || 'attente', cm = comms(l.cle);
                        const apres = d === 'autre' ? l.autre : l.apres;
                        const besoin = Math.round((l.eff || 0) * presents / 100);
                        return (
                          <tr key={l.cle}>
                            <Td style={{ fontWeight: 700 }}>{l.cours}{cm.length > 0 && <span title={cm.map(c => c.texte).join(' · ')} style={{ marginLeft: 6, padding: '1px 6px', background: COUL.violet, color: '#fff', fontSize: 11, fontWeight: 700 }}>{cm.length} HELB</span>}</Td>
                            <Td style={{ color: COUL.gris }}>{l.form}</Td>
                            <Td style={{ textAlign: 'right', fontWeight: 700 }}>{l.eff}</Td>
                            <Td>{libelleSalle(D, l.avant)}</Td>
                            <Td style={{ fontWeight: 700, color: COUL.marine }}>
                              {choix === l.cle ? (
                                <select autoFocus defaultValue={apres} aria-label="Choisir une autre salle" onBlur={() => setChoix(null)}
                                  onChange={e => { const v = e.target.value; setChoix(null); decider({ [l.cle]: v === l.avant ? 'non' : v === l.apres ? 'ok' : { autre: v } }); }}
                                  style={{ font: 'inherit', fontSize: 13, padding: '4px 6px', border: `1px solid ${COUL.marine}` }}>
                                  {sallesCours.map(x => <option key={x[0]} value={x[0]}>{x[0]} ({x[1]} places){x[1] < besoin ? ' — trop petite' : ''}</option>)}
                                </select>
                              ) : (
                                <button type="button" disabled={valide} onClick={() => setChoix(l.cle)} title="Choisir une autre salle"
                                  style={{ padding: 0, border: 0, background: 'none', font: 'inherit', fontWeight: 700, color: COUL.marine, textDecoration: valide ? 'none' : 'underline dotted', cursor: valide ? 'default' : 'pointer', textAlign: 'left' }}>
                                  {libelleSalle(D, apres)}{d === 'autre' && <span style={{ fontWeight: 600, color: COUL.gris }}> · votre choix</span>}</button>)}
                            </Td>
                            <Td style={{ color: COUL.gris }}>{d === 'autre' ? 'salle choisie à la main' : l.pourquoi}</Td>
                            <Td>
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button type="button" disabled={valide} onClick={() => decider({ [l.cle]: 'ok' })} style={bouton(d === 'ok' || d === 'autre', COUL.vert)}>Accepter</button>
                                <button type="button" disabled={valide} onClick={() => decider({ [l.cle]: 'non' })} style={bouton(d === 'non', COUL.gris)}>Garder</button>
                              </div>
                            </Td>
                          </tr>);
                      })}
                    </tbody>
                  </table>
                </div>)}
              <p style={{ margin: 0, fontSize: 12, color: COUL.gris }}>Un clic sur une salle « Proposé » permet d’en choisir une autre. Les cours sans effectif connu, les labos, les salles sans capacité et les réservations sans cours précis ne bougent pas.</p>
            </Bloc>
          </div>
        </>)}
      </>)}

      {face === 'valider' && <Valider id={id} D={D} etat={etat} setEtat={setEtat} setFace={setFace} />}
    </div>
  );
}

/* ─── Écran 2 : valider et exporter ─── */
function Valider({ id, D, etat, setEtat, setFace }) {
  const a = etat?.attribution, valide = a?.statut === 'valide';
  const C = etat?.commentaires || [], ouverts = C.filter(c => !c.reponse);
  const [mot, setMot] = useState('');
  const [hp, setHp] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [reponses, setReponses] = useState({});
  useEffect(() => { if (a) api(`/${id}/attribution/hyperplanning`).then(setHp).catch(x => setErreur(x.message)); }, [id, a?.lignes, a?.statut]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!a) return (<>
    <TeteCampus titre="Valider, puis exporter vers Hyperplanning" sous="Aucune proposition encore." etapes={<Etapes face="valider" setFace={setFace} valide={false} />} />
    <p style={{ margin: 0, fontSize: 14, color: COUL.gris }}>Calculez d’abord la proposition à l’étape 1.</p></>);

  const b = a.bilan;
  const lignesIip = a.lignes.filter(l => (l.decision === 'ok' || l.decision === 'autre') && /\(IIP\)|^TIM|Psychomot|Optom|Orthopt|ATNUP/i.test(l.form)).length;
  const valider = async () => { setErreur(null); try { setEtat(await api(`/${id}/attribution/valider`, { method: 'POST', body: JSON.stringify({ mot }) })); } catch (x) { setErreur(x.message); } };
  const rouvrir = async () => {
    const motif = await saisir({ message: 'Pourquoi rouvrir la répartition validée ? Le motif reste au journal.', indice: 'par exemple : la HELB demande de garder le Nile le jeudi' });
    if (!motif) return;
    setErreur(null); try { setEtat(await api(`/${id}/attribution/rouvrir`, { method: 'POST', body: JSON.stringify({ motif }) })); } catch (x) { setErreur(x.message); }
  };
  const repondre = async c => {
    const t = (reponses[c.id] || '').trim(); if (!t) return;
    try { setEtat(await api(`/${id}/attribution/commentaires/${c.id}/repondre`, { method: 'POST', body: JSON.stringify({ texte: t }) })); setReponses(r => ({ ...r, [c.id]: '' })); } catch (x) { setErreur(x.message); }
  };
  const telecharger = async () => {
    try {
      const r = await fetch(`/api/simulateur-salles/${id}/attribution/hyperplanning.xlsx`, { headers: authHeaders() });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const lienA = document.createElement('a'); lienA.href = url; lienA.download = 'Salles_a_changer_Hyperplanning.xlsx'; lienA.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (x) { informer(x.message); }
  };

  return (<>
    <TeteCampus titre="Valider, puis exporter vers Hyperplanning" sous={valide ? `validée le ${quand(a.valide_le)} par ${a.valide_par}` : 'en attente de validation'}
      etapes={<Etapes face="valider" setFace={setFace} valide={valide} />} />
    {erreur && <p role="alert" style={{ margin: 0, padding: '10px 14px', background: '#FBE7EA', fontSize: 14 }}>{erreur}</p>}

    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
      <Bloc angle={COUL.vert} style={{ flex: '1 1 420px', gap: 14 }}>
        <H2>Ce qui sera validé</H2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {[[fmt(b.acceptes), 'changements acceptés'], [fmt(b.gardes + b.attente), `gardent leur salle${b.attente ? ` (dont ${b.attente} sans décision)` : ''}`],
            [`${lignesIip} IIP · ${b.acceptes - lignesIip} HELB`, 'cours concernés'], [fmt(ouverts.length), 'commentaires HELB encore ouverts']].map(([c, l]) => (
            <div key={l} style={{ background: COUL.pale, padding: '12px 14px', display: 'flex', flexDirection: 'column' }}><b style={{ fontSize: 24, color: COUL.marine }}>{c}</b><span style={{ fontSize: 13, color: COUL.gris }}>{l}</span></div>))}
        </div>
        {ouverts.length > 0 && (
          <div style={{ background: '#FDF3E1', padding: '12px 14px', fontSize: 13 }}>
            <b style={{ color: COUL.marine }}>Avant de valider :</b> {ouverts.length} commentaire{ouverts.length > 1 ? 's' : ''} de la HELB attend{ouverts.length > 1 ? 'ent' : ''} une réponse ({[...new Set(ouverts.map(c => c.cours))].join(', ')}). Valider reste possible ; ils restent visibles dans le journal.
          </div>)}
        {!valide && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: COUL.gris }}>Mot pour le journal (facultatif)
            <textarea rows={3} data-reponses="non" value={mot} onChange={e => setMot(e.target.value)} style={{ font: 'inherit', fontSize: 14, color: COUL.encre, padding: '8px 10px', border: `1px solid ${COUL.filet}`, resize: 'vertical' }} />
          </label>)}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {valide
            ? <BoutonCadre onClick={rouvrir} style={{ padding: '11px 18px', fontSize: 14 }}>Rouvrir (motif demandé)</BoutonCadre>
            : <BoutonFort onClick={valider} disabled={!b.acceptes}>Valider la répartition</BoutonFort>}
          <span style={{ fontSize: 13, color: COUL.gris }}>{valide ? 'Rouvrir laisse une trace au journal.' : b.acceptes ? 'Valide : la direction ou le secrétariat, en son nom.' : 'Acceptez au moins un changement à l’étape 1.'}</span>
        </div>
      </Bloc>

      <Bloc angle={COUL.bleu} style={{ flex: '999 1 640px', minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <H2>Le fichier pour Hyperplanning</H2>
          <BoutonCadre onClick={telecharger} disabled={!valide}>Télécharger (.xlsx)</BoutonCadre>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: COUL.gris }}>Mêmes colonnes que l’export d’Hyperplanning, une ligne par cours et par nouvelle salle, avec les seules semaines qui changent ; la colonne « Ancienne salle » sert au contrôle. Hyperplanning reste l’outil de l’horaire.{!valide && ' Le fichier se télécharge une fois la répartition validée.'}</p>
        {hp?.avertissements?.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: COUL.encre, background: '#FDF3E1', padding: '10px 14px 10px 28px' }}>{hp.avertissements.map(t => <li key={t}>{t}</li>)}</ul>}
        <div style={{ overflowX: 'auto' }}>
          <table className="hors-maison" data-numeros="non" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 820 }}>
            <thead><tr>{['PERIODE', 'JOUR', 'HDEBUT', 'HFIN', 'LIBELLE_MAT', 'NOM_DIP', 'Ancienne salle', 'NOM_SAL'].map(h => <Th key={h}>{h}</Th>)}</tr></thead>
            <tbody>
              {!hp ? <tr><Td style={{ color: COUL.gris }}>Chargement…</Td></tr>
                : !hp.lignes.length ? <tr><td colSpan={8} style={{ padding: '10px 6px', color: COUL.gris }}>Aucun changement accepté pour l’instant.</td></tr>
                : hp.lignes.map((l, i) => (
                  <tr key={i}>
                    <Td style={{ color: COUL.gris, padding: '7px 6px' }}>{l.PERIODE}</Td><Td style={{ padding: '7px 6px' }}>{l.JOUR}</Td><Td style={{ padding: '7px 6px' }}>{l.HDEBUT}</Td><Td style={{ padding: '7px 6px' }}>{l.HFIN}</Td>
                    <Td style={{ fontWeight: 700, padding: '7px 6px' }}>{l.LIBELLE_MAT}</Td><Td style={{ color: COUL.gris, padding: '7px 6px' }}>{l.NOM_DIP}</Td>
                    <Td style={{ color: COUL.gris, textDecoration: 'line-through', padding: '7px 6px' }}>{l.ANCIENNE}</Td><Td style={{ fontWeight: 800, color: COUL.marine, padding: '7px 6px' }}>{l.NOM_SAL}</Td>
                  </tr>))}
            </tbody>
          </table>
        </div>
      </Bloc>
    </div>

    {C.length > 0 && (
      <Bloc angle={COUL.violet}>
        <H2>Les commentaires de la HELB</H2>
        {C.map(c => (
          <div key={c.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 0', borderBottom: `1px solid ${COUL.filet}` }}>
            <span style={{ fontSize: 13 }}><b>{c.cours}</b> <span style={{ color: COUL.gris }}>— {c.auteur || 'HELB'}, le {quand(c.cree_le)}</span></span>
            <span style={{ fontSize: 14 }}>{c.texte}</span>
            {c.reponse ? <span style={{ fontSize: 13, color: COUL.vert, fontWeight: 700 }}>Réponse de {c.repondu_par} : <span style={{ color: COUL.encre, fontWeight: 400 }}>{c.reponse}</span></span> : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input value={reponses[c.id] || ''} onChange={e => setReponses(r => ({ ...r, [c.id]: e.target.value }))} placeholder="Votre réponse" aria-label={`Répondre au commentaire sur ${c.cours}`}
                  style={{ flex: '1 1 320px', font: 'inherit', fontSize: 14, padding: '8px 10px', border: `1px solid ${COUL.filet}` }} />
                <BoutonCadre onClick={() => repondre(c)} disabled={!(reponses[c.id] || '').trim()}>Répondre</BoutonCadre>
              </div>)}
          </div>))}
      </Bloc>)}

    <Bloc angle={COUL.violet}>
      <H2>Journal</H2>
      <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
        {(etat?.journal || []).map((j, i) => <li key={i}>{quand(j.le)} — {j.quoi}{j.qui ? `, par ${j.qui}` : ''}.</li>)}
      </ol>
    </Bloc>
  </>);
}

/* ─── Écran 3 : ce que voit la HELB, sur la page du lien ─── */
export function PropositionHelb({ attribution: A, donnees: D, envoyer }) {
  const [formation, setFormation] = useState('');
  const [ouvert, setOuvert] = useState(null);
  const [texte, setTexte] = useState('');
  const [auteur, setAuteur] = useState(() => { try { return localStorage.getItem('salles.auteur') || ''; } catch { return ''; } });
  const [erreur, setErreur] = useState(null);
  const formations = [...new Set(A.lignes.map(l => l.form))].sort();
  const lignes = A.lignes.filter(l => !formation || l.form === formation);
  const comms = cle => A.commentaires.filter(c => c.cle === cle);
  const mesComms = A.commentaires.length;
  const valide = A.statut === 'valide';
  const poster = async l => {
    setErreur(null);
    try { try { localStorage.setItem('salles.auteur', auteur); } catch { /* sans stockage */ }
      await envoyer({ cle: l.cle, texte, auteur }); setOuvert(null); setTexte(''); } catch (x) { setErreur(x.message); }
  };
  return (
    <div className="campus campus-police" style={{ display: 'flex', flexDirection: 'column', gap: 22, color: COUL.encre }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h2 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: COUL.marine }}>Proposition de salles</h2>
        <span style={{ fontSize: 14, color: COUL.gris }}>Ouvert par le lien et le code d’accès · lecture et commentaires, rien ne s’écrit dans Hyperplanning</span>
      </div>
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <Tuile fond={COUL.marine} chiffre={fmt(A.lignes.length)} libelle="cours dont la salle change" />
        <Tuile fond={COUL.vert} chiffre={fmt(mesComms)} libelle="commentaires déposés" />
        <Tuile fond={COUL.bleu} chiffre={valide ? 'Validée' : 'En attente'} libelle={valide ? `par l’IIP le ${quand(A.valide_le)}` : 'validation par l’IIP'} />
      </section>
      {erreur && <p role="alert" style={{ margin: 0, padding: '10px 14px', background: '#FBE7EA', fontSize: 14 }}>{erreur}</p>}
      <Bloc angle={COUL.vert}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 20px', alignItems: 'center' }}>
          <H2>Les cours dont la salle change</H2>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: COUL.gris }}>Formation
            <select value={formation} onChange={e => setFormation(e.target.value)} style={{ font: 'inherit', fontSize: 13, color: COUL.encre, padding: '6px 8px', border: `1px solid ${COUL.filet}`, background: '#fff' }}>
              <option value="">Toutes</option>{formations.map(f => <option key={f}>{f}</option>)}
            </select>
          </label>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {!lignes.length && <p style={{ margin: 0, fontSize: 14, color: COUL.gris }}>Aucun cours ne change de salle.</p>}
          {lignes.map(l => {
            const cm = comms(l.cle);
            return (
              <div key={l.cle} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 0', borderBottom: `1px solid ${COUL.filet}` }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px', alignItems: 'baseline' }}>
                  <b style={{ fontSize: 15, flex: '1 1 260px' }}>{l.cours}</b>
                  <span style={{ fontSize: 13, color: COUL.gris }}>{l.form}</span>
                  <span style={{ fontSize: 13 }}>{JOURS[l.j]?.toLowerCase()} {BLOCS[l.b]}</span>
                  <span style={{ fontSize: 13 }}><s style={{ color: COUL.gris }}>{libelleSalle(D, l.avant)}</s> → <b style={{ color: COUL.marine }}>{libelleSalle(D, l.apres)}</b></span>
                  <button type="button" onClick={() => { setOuvert(ouvert === l.cle ? null : l.cle); setTexte(''); }}
                    style={{ padding: '6px 12px', fontSize: 12, fontWeight: 700, background: '#fff', color: COUL.marine, border: `1px solid ${COUL.marine}`, cursor: 'pointer' }}>{cm.length ? `Commenté (${cm.length})` : 'Commenter'}</button>
                </div>
                <span style={{ fontSize: 13, color: COUL.gris }}>{l.decision === 'autre' ? 'Salle choisie par l’IIP.' : l.pourquoi.charAt(0).toUpperCase() + l.pourquoi.slice(1) + '.'}</span>
                {cm.map((c, i) => (
                  <div key={i} style={{ fontSize: 13, background: COUL.pale, padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span><b>{c.auteur || 'HELB'}</b> <span style={{ color: COUL.gris }}>le {quand(c.cree_le)}</span> — {c.texte}</span>
                    {c.reponse && <span style={{ color: COUL.vert, fontWeight: 700 }}>Réponse de l’IIP : <span style={{ color: COUL.encre, fontWeight: 400 }}>{c.reponse}</span></span>}
                  </div>))}
                {ouvert === l.cle && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, background: COUL.pale, padding: '10px 12px' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: COUL.gris }}>Votre nom
                      <input value={auteur} onChange={e => setAuteur(e.target.value)} autoComplete="name" style={{ font: 'inherit', fontSize: 14, padding: '7px 10px', border: `1px solid ${COUL.filet}`, maxWidth: 320 }} /></label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: COUL.gris }}>Votre commentaire
                      <textarea rows={2} value={texte} onChange={e => setTexte(e.target.value)} style={{ font: 'inherit', fontSize: 14, color: COUL.encre, padding: '8px 10px', border: `1px solid ${COUL.filet}`, resize: 'vertical' }} /></label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" disabled={!texte.trim()} onClick={() => poster(l)} style={{ padding: '8px 14px', fontSize: 13, fontWeight: 700, background: COUL.marine, color: '#fff', border: 0, cursor: 'pointer', opacity: texte.trim() ? 1 : 0.5 }}>Envoyer à l’IIP</button>
                      <button type="button" onClick={() => setOuvert(null)} style={{ padding: '8px 14px', fontSize: 13, fontWeight: 600, background: '#fff', color: COUL.gris, border: `1px solid ${COUL.filet}`, cursor: 'pointer' }}>Annuler</button>
                    </div>
                  </div>)}
              </div>);
          })}
        </div>
      </Bloc>
      <p style={{ margin: 0, fontSize: 12, color: COUL.gris }}>Aucune donnée personnelle : des cours, des salles et des effectifs. Le plan des bâtiments et le simulateur restent accessibles par le même lien.</p>
    </div>
  );
}
