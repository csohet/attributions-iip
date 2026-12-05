// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA SESSION DE JANVIER (3.5.935, Charles : « il gère les horaires de la période de janvier, qui ne sont PAS gérés dans Hyperplanning » ;
 * tranché : janvier entre dans la simulation, effectifs calculés, places en examen, Lucie propose les locaux et rend le même Excel).
 * Onglet de la simulation (Lucie et lien de la HELB). La règle : `lib/sessionJanvier.js`.
 */
import { useMemo, useRef, useState } from 'react';
import { proposerSessionJanvier, chiffresSession, affectationPourLeFichier, EFFECTIF_INCONNU, cleActivite } from '../lib/sessionJanvier.js';
import { saisir } from '../lib/dialogue.jsx';
import { TeteCampus, COUL, Tuile, Bloc, H2, Th, Td, BoutonFort, BoutonCadre, bouton } from './AttributionSalles.jsx';
import { authHeaders } from '../lib/api.js';
import { OuvrirEditions, useEditionsEcran, ChiffreEtat, RangeeChiffres } from './ui.jsx';
import './campus.css';

const fmt = n => Number(n || 0).toLocaleString('fr-BE');
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const JOUR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const dateC = iso => { const d = new Date(iso + 'T12:00:00Z'); return `${JOUR[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const TEINTE = { ecrit: COUL.marine, cours: COUL.bleu, oral: COUL.orange };
const NATURE = { ecrit: 'écrit', cours: 'cours, TP', oral: 'oral', aucune: 'sans local' };
const H0 = 8 * 60, H1 = 21 * 60;

/* LA RETOUCHE D'UNE ACTIVITÉ (3.5.941) : un à cinq locaux de la feuille des places, avec le nombre d'étudiants dans chacun ;
   « occupé » dit ce qui est déjà posé à la même heure (on peut le prendre quand même : deux écrits à deux classes). */
function Retouche({ l, r, P, L, onFixer, onRendre, onFermer }) {
  const [lignes, setLignes] = useState(() => (r?.locaux?.length ? r.locaux.map(([a, b]) => [a, b ?? '']) : [['', l.eff ?? '']]));
  const pris = nom => L.some(x => x.ri !== l.ri && x.date === l.date && x.h1 < l.h2 && l.h1 < x.h2 && (P.parLigne.get(x.ri)?.locaux || []).some(([y]) => y === nom));
  const poser = (k, i, v) => setLignes(ls => ls.map((x, n) => (n === k ? (i ? [x[0], v] : [v, x[1]]) : x)));
  const total = lignes.reduce((t, [, n]) => t + (Number(n) || 0), 0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 0' }}>
      {lignes.map(([nom, n], k) => (
        <div key={k} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={nom} onChange={e => poser(k, 0, e.target.value)} aria-label="Local" style={{ padding: '5px 6px', border: `1px solid ${COUL.filet}`, fontSize: 13, minWidth: 190 }}>
            <option value="">Choisir un local…</option>
            {P.locaux.slice().reverse().map(x => <option key={x.nom} value={x.nom}>{x.nom} — {x.p1 ?? '?'} pl.{x.p2 ? ` (${x.p2} à deux)` : ''}{pris(x.nom) ? ' · occupé' : ''}</option>)}
          </select>
          <input type="number" min="0" value={n} onChange={e => poser(k, 1, e.target.value)} aria-label="Étudiants dans ce local" placeholder="étud." style={{ width: 70, padding: '5px 6px', border: `1px solid ${COUL.filet}`, fontSize: 13 }} />
          {lignes.length > 1 && <button type="button" onClick={() => setLignes(ls => ls.filter((_, x) => x !== k))} style={bouton(false, COUL.marine)}>retirer</button>}
        </div>))}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {lignes.length < 5 && <button type="button" onClick={() => setLignes(ls => [...ls, ['', '']])} style={bouton(false, COUL.marine)}>+ un local</button>}
        <button type="button" onClick={() => onFixer(lignes.filter(([a]) => a).map(([a, b]) => [a, b === '' ? null : Number(b)]))} disabled={!lignes.some(([a]) => a)} style={bouton(true, COUL.marine)}>Fixer ces locaux</button>
        {r?.retouche && <button type="button" onClick={onRendre} style={bouton(false, COUL.marine)}>Rendre à la proposition de Lucie</button>}
        <button type="button" onClick={onFermer} style={bouton(false, COUL.marine)}>Annuler</button>
        {l.eff != null && total > 0 && total !== l.eff && <span style={{ fontSize: 12, color: COUL.rouge }}>{total} étudiants placés sur {l.eff}</span>}
      </div>
    </div>);
}

/** Une date de la base (UTC, « AAAA-MM-JJ HH:MM:SS ») à l'heure de Bruxelles. */
const heureBxl = s => { if (!s) return ''; const d = new Date(String(s).replace(' ', 'T') + 'Z'); return isNaN(d) ? String(s) : d.toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };

export default function SessionJanvier({ donnees: D0, simulationId = null }) {
  // Les retouches et la validation vivent ici après le premier geste : l'écran suit sans recharger la simulation.
  const [suivi, setSuivi] = useState(null);
  const D = useMemo(() => (!D0.examens || !suivi ? D0 : { ...D0, examens: { ...D0.examens, retouches: suivi.retouches, statut: suivi.statut, valide_par: suivi.valide_par, valide_le: suivi.valide_le } }), [D0, suivi]);
  const P = useMemo(() => (D.examens ? proposerSessionJanvier(D) : null), [D]);
  const [ouverte, setOuverte] = useState(null);
  const [journal, setJournal] = useState(null);
  const [jour, setJour] = useState(null);
  const [erreur, setErreur] = useState(null);
  /* 3.5.986 — Sortir → Éditions : l'horaire de janvier rempli (Excel) se déclare à Éditions (Charles, 4 décembre 2026). */
  const enRailEd = useEditionsEcran(simulationId && D.examens ? [{ cle: 'salles-janvier-xlsx', label: 'L’horaire des examens de janvier, rempli (.xlsx)', description: 'Le classeur du campus, LOCAL et NBRE ETUDIANTS remplis', onClick: () => fichierRef.current?.() }] : []);
  const fichierRef = useRef(null);
  if (!D.examens) return (
    <div className="campus campus-police" style={{ padding: '8px 0 32px' }}>
      <TeteCampus titre="La session de janvier" sous="Aucun horaire des examens n’a été déposé sur cette simulation." />
    </div>);
  const L = D.examens.lignes;
  const j = jour && P.jours.includes(jour) ? jour : P.jours[0];
  const tout = chiffresSession(D, P), cj = chiffresSession(D, P, j);
  const duJour = L.filter(l => l.date === j).sort((a, b) => a.h1 - b.h1 || a.section.localeCompare(b.section));
  const occ = new Map(P.locaux.map(l => [l.nom, []]));
  for (const l of duJour) for (const [nom, n] of P.parLigne.get(l.ri)?.locaux || []) occ.get(nom)?.push({ l, n });

  const valide = D.examens.statut === 'valide';
  const peutRetoucher = !!simulationId && !valide;
  const api = async (url, corps) => {
    setErreur(null);
    const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/${url}`, { method: corps === undefined ? 'GET' : (url === 'retouche' ? 'PUT' : 'POST'), headers: { ...authHeaders(), 'Content-Type': 'application/json' }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    setSuivi(j); setJournal(j.journal); return j;
  };
  const fixer = async (l, locaux) => { try { await api('retouche', { cle: cleActivite(l), locaux }); setOuverte(null); } catch (x) { setErreur(x.message); } };
  const valider = async () => { try { await api('valider', {}); } catch (x) { setErreur(x.message); } };
  const rouvrir = async () => {
    const motif = await saisir({ message: 'Pourquoi rouvrir la session de janvier ? Le motif reste au journal.', indice: 'par exemple : une épreuve a changé de jour' });
    if (!motif) return;
    try { await api('rouvrir', { motif }); } catch (x) { setErreur(x.message); }
  };
  const voirJournal = async () => { if (journal) { setJournal(null); return; } try { await api('retouches'); } catch (x) { setErreur(x.message); } };
  const nbRetouches = Object.keys(D.examens.retouches || {}).length;

  const fichier = async () => {
    setErreur(null);
    try {
      const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/fichier`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ affect: affectationPourLeFichier(P) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `Examens_janvier_locaux.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (x) { setErreur(x.message); }
  };

  fichierRef.current = fichier;
  return (
    <div className="campus campus-police" style={{ display: 'flex', flexDirection: 'column', gap: 22, color: COUL.encre, padding: '8px 0 32px' }}>
      <TeteCampus titre="La session de janvier"
        sous={`${fmt(L.length)} lignes de l’horaire du campus, du ${dateC(P.jours[0])} au ${dateC(P.jours[P.jours.length - 1])} — hors Hyperplanning. Effectifs calculés par Lucie, places en examen de la feuille des locaux.`}
        etapes={simulationId ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {/* L'IMPRESSION SE FAIT DANS ÉDITIONS (3.5.942) : Organisation → Les salles du campus, au choix (visuel, listes, jours, statistiques). */}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: COUL.marine }}>
            <OuvrirEditions titre="Imprimer — Éditions → Organisation → Les salles du campus" ongletInitial="organisation" perimetre={{ salles: { simulation: simulationId } }} />
            Imprimer (Éditions)</span>
          {!enRailEd && <BoutonCadre onClick={fichier}>Télécharger l’horaire rempli</BoutonCadre>}</div> : null} />
      {erreur && <p style={{ color: COUL.rouge, margin: 0 }}>{erreur}</p>}
      <Bloc angle={valide ? COUL.vert : COUL.orange} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: '10px 18px' }}>
        <div style={{ flex: '1 1 420px', fontSize: 13 }}>
          {valide
            ? <><b style={{ color: COUL.vert }}>Validée</b> par {D.examens.valide_par} le {heureBxl(D.examens.valide_le)} — la répartition est gelée.</>
            : <><b style={{ color: COUL.marine }}>Proposition de Lucie</b>{nbRetouches ? <>, <b>{nbRetouches}</b> activité{nbRetouches > 1 ? 's' : ''} retouchée{nbRetouches > 1 ? 's' : ''} à la main</> : ''}. {simulationId ? '« changer » sur une activité fixe ses locaux ; Lucie replace les autres autour.' : ''}</>}
        </div>
        {simulationId && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {valide ? <BoutonCadre onClick={rouvrir}>Rouvrir (direction)</BoutonCadre> : <BoutonFort onClick={valider}>Valider la session de janvier</BoutonFort>}
          <BoutonCadre onClick={voirJournal}>{journal ? 'Fermer le journal' : 'Journal'}</BoutonCadre>
        </div>}
        {journal && <div style={{ flexBasis: '100%', maxHeight: 220, overflowY: 'auto', fontSize: 12, borderTop: `1px solid ${COUL.filet}`, paddingTop: 6 }}>
          {journal.length ? journal.map((x, k) => <div key={k} style={{ padding: '2px 0' }}><span style={{ color: COUL.gris }}>{heureBxl(x.le)} · {x.qui}</span> — {x.quoi}</div>) : <span style={{ color: COUL.gris }}>Aucun geste encore.</span>}
        </div>}
      </Bloc>

      {/* 3.5.986 — Trois tuiles qui disent un état (écrits, sans place, hors liste) ; le reste en chiffres (Charles : « la couleur
          reste, et elle dit un état »). */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <Tuile etat="fort" chiffre={fmt(tout.ecrits)} libelle={`écrits, ${fmt(tout.etudiants)} étudiants à asseoir`} />
        <Tuile etat={tout.sansPlace ? 'corriger' : 'reussi'} chiffre={fmt(tout.sansPlace)} libelle="activités sans assez de place" />
        <Tuile etat={tout.hors ? 'surveiller' : 'reussi'} chiffre={fmt(tout.hors)} libelle="cours ou oraux à loger hors de la liste" />
      </section>
      <RangeeChiffres>
        <ChiffreEtat etat="neutre" valeur={fmt(tout.cours)} libelle="cours et TP" />
        <ChiffreEtat etat="neutre" valeur={fmt(tout.oraux)} libelle="oraux" />
        <ChiffreEtat etat={tout.partages ? 'disponible' : 'neutre'} valeur={fmt(tout.partages)} libelle="écrits partagés entre plusieurs locaux" />
        <ChiffreEtat etat={tout.inconnus ? 'surveiller' : 'neutre'} valeur={fmt(tout.inconnus)} libelle={`écrits sans effectif connu (comptés ${EFFECTIF_INCONNU})`} />
      </RangeeChiffres>

      <Bloc angle={COUL.marine}>
        <H2>Jour par jour</H2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {P.jours.map(d => { const c = chiffresSession(D, P, d); return (
            <button key={d} type="button" onClick={() => setJour(d)} style={{ ...bouton(d === j, c.sansPlace ? COUL.rouge : COUL.marine), display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <span>{dateC(d)}</span><span style={{ fontWeight: 400, fontSize: 11 }}>{c.ecrits ? `${c.ecrits} écrit${c.ecrits > 1 ? 's' : ''}` : `${c.cours + c.oraux} autres`}{c.sansPlace ? ` · ${c.sansPlace} sans place` : ''}</span>
            </button>); })}
        </div>
        <p style={{ margin: 0, fontSize: 13, color: COUL.gris }}>{dateC(j)} : {cj.ecrits} écrits ({fmt(cj.etudiants)} étudiants), {cj.cours} cours ou TP, {cj.oraux} oraux{cj.deux ? ` ; ${cj.deux} écrits à deux classes par local` : ''}{cj.partages ? ` ; ${cj.partages} écrits partagés` : ''}{cj.sansPlace ? ` ; ${cj.sansPlace} sans assez de place` : ''}{cj.hors ? ` ; ${cj.hors} à loger hors de la liste` : ''}.</p>

        {/* La journée des locaux : une ligne par local, à l'échelle du temps. */}
        <div style={{ overflowX: 'auto' }}>
          <div style={{ minWidth: 760, display: 'grid', gridTemplateColumns: '9rem 1fr', rowGap: 3, fontSize: 11 }}>
            <div />
            <div style={{ position: 'relative', height: 16, color: COUL.gris }}>
              {Array.from({ length: (H1 - H0) / 60 + 1 }, (_, k) => <span key={k} style={{ position: 'absolute', left: `${(k * 60 / (H1 - H0)) * 100}%`, transform: 'translateX(-50%)' }}>{8 + k} h</span>)}
            </div>
            {P.locaux.slice().reverse().map(lc => (
              <div key={lc.nom} style={{ display: 'contents' }}>
                <div style={{ fontWeight: 700, color: COUL.marine, alignSelf: 'center' }}>{lc.nom} <span style={{ fontWeight: 400, color: COUL.gris }}>{lc.p1 ?? '?'} pl.</span></div>
                <div style={{ position: 'relative', height: 22, background: COUL.pale }}>
                  {occ.get(lc.nom).map(({ l, n }, k) => { const r = P.parLigne.get(l.ri); return (
                    <div key={k} title={`${heure(l.h1)}–${heure(l.h2)} · ${l.section} ${l.annee} · ${l.intitule}${n != null ? ` · ${n} étudiants` : ''}`}
                      style={{ position: 'absolute', top: 1, bottom: 1, left: `${((Math.max(H0, l.h1) - H0) / (H1 - H0)) * 100}%`, width: `${((Math.min(H1, l.h2) - Math.max(H0, l.h1)) / (H1 - H0)) * 100}%`,
                        background: TEINTE[l.nature], color: '#fff', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', padding: '2px 4px', boxSizing: 'border-box',
                        outline: r?.manque ? `2px solid ${COUL.rouge}` : '1px solid #fff', opacity: r?.deux ? 0.8 : 1 }}>
                      {l.section}{l.annee ? ` ${l.annee}` : ''}{l.gr && !/^tous$/i.test(l.gr) ? ` gr. ${l.gr}` : ''} {n != null ? `· ${n}` : ''}
                    </div>); })}
                </div>
              </div>))}
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 12, color: COUL.gris }}>
            <span style={{ color: COUL.marine, fontWeight: 700 }}>■</span> écrit · <span style={{ color: COUL.bleu, fontWeight: 700 }}>■</span> cours, TP · <span style={{ color: COUL.orange, fontWeight: 700 }}>■</span> oral · cadre rouge = pas assez de place. Survolez un bloc pour le détail.</p>
        </div>
      </Bloc>

      <Bloc angle={COUL.orange}>
        <H2>Les activités du {dateC(j)}</H2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr><Th>Heure</Th><Th>Section</Th><Th>Épreuve, cours</Th><Th>Nature</Th><Th droite>Étudiants</Th><Th>Locaux proposés</Th>{peutRetoucher ? <Th /> : null}</tr></thead>
            <tbody>
              {duJour.map(l => { const r = P.parLigne.get(l.ri); return (
                <tr key={l.ri}>
                  <Td style={{ whiteSpace: 'nowrap' }}>{heure(l.h1)}–{heure(l.h2)}</Td>
                  <Td style={{ whiteSpace: 'nowrap' }}>{l.section} {l.annee}{l.gr && !/^tous$/i.test(l.gr) ? <span style={{ color: COUL.gris }}> · gr. {l.gr}</span> : null}</Td>
                  <Td>{l.intitule}</Td>
                  <Td style={{ whiteSpace: 'nowrap' }}>{NATURE[l.nature]}</Td>
                  <Td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{l.eff != null ? fmt(l.eff) : <span style={{ color: COUL.gris }}>inconnu</span>}{l.eff != null && l.source ? <span style={{ color: COUL.gris, fontSize: 11 }}> {l.source === 'iip' ? 'IIP' : 'HELB'}</span> : null}</Td>
                  <Td>{!r ? <span style={{ color: COUL.gris }}>—</span> : <>
                    {r.locaux.map(([nom, n]) => `${nom}${n != null && r.locaux.length > 1 ? ` (${n})` : ''}`).join(', ') || (r.hors ? <span style={{ color: COUL.gris }}>à loger hors de la liste</span> : <b style={{ color: COUL.rouge }}>aucun local libre</b>)}
                    {r.deux ? <span style={{ color: COUL.gris }}> · à deux classes</span> : null}
                    {r.manque > 0 && r.locaux.length ? <b style={{ color: COUL.rouge }}> · {r.manque} sans place</b> : null}
                    {r.retouche ? <span style={{ color: COUL.marine, fontSize: 11, fontWeight: 700 }}> · fixé par {r.retouche.par}</span> : null}
                    {ouverte === l.ri && <Retouche l={l} r={r} P={P} L={L} onFixer={loc => fixer(l, loc)} onRendre={() => fixer(l, [])} onFermer={() => setOuverte(null)} />}
                  </>}</Td>
                  {peutRetoucher ? <Td>{r && ouverte !== l.ri ? <button type="button" onClick={() => setOuverte(l.ri)} style={bouton(false, COUL.marine)}>changer</button> : null}</Td> : null}
                </tr>); })}
            </tbody>
          </table>
        </div>
      </Bloc>
    </div>);
}
