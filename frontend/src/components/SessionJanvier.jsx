/**
 * LA SESSION DE JANVIER (3.5.935, Charles : « il gère les horaires de la période de janvier, qui ne sont PAS gérés dans Hyperplanning » ;
 * tranché : janvier entre dans la simulation, effectifs calculés, places en examen, Lucie propose les locaux et rend le même Excel).
 * Onglet de la simulation (Lucie et lien de la HELB). La règle : `lib/sessionJanvier.js`.
 */
import { useMemo, useState } from 'react';
import { proposerSessionJanvier, chiffresSession, affectationPourLeFichier, EFFECTIF_INCONNU } from '../lib/sessionJanvier.js';
import { TeteCampus, COUL, Tuile, Bloc, H2, Th, Td, BoutonFort, BoutonCadre, bouton } from './AttributionSalles.jsx';
import { authHeaders } from '../lib/api.js';
import { documentSessionJanvier } from '../lib/sessionJanvierPdf.js';
import './campus.css';

const fmt = n => Number(n || 0).toLocaleString('fr-BE');
const heure = m => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const JOUR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const dateC = iso => { const d = new Date(iso + 'T12:00:00Z'); return `${JOUR[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const TEINTE = { ecrit: COUL.marine, cours: COUL.bleu, oral: COUL.orange };
const NATURE = { ecrit: 'écrit', cours: 'cours, TP', oral: 'oral', aucune: 'sans local' };
const H0 = 8 * 60, H1 = 21 * 60;

export default function SessionJanvier({ donnees: D, simulationId = null }) {
  const P = useMemo(() => (D.examens ? proposerSessionJanvier(D) : null), [D]);
  const [jour, setJour] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [pdfEnCours, setPdfEnCours] = useState(false);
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

  const fichier = async () => {
    setErreur(null);
    try {
      const r = await fetch(`/api/simulateur-salles/${simulationId}/examens/fichier`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ affect: affectationPourLeFichier(P) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `Examens_janvier_locaux.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (x) { setErreur(x.message); }
  };

  // LE PDF À PRÉSENTER (3.5.937) : composé ici, rendu par le serveur (A4 paysage, couverture pleine page).
  const pdf = async () => {
    setErreur(null); setPdfEnCours(true);
    try {
      const { html, couverture } = documentSessionJanvier(D, P);
      const r = await fetch('/api/impression/pdf', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ html, couverture_html: couverture, nom: 'Session_de_janvier_locaux', pied: false, page_css: true, orientation: 'paysage' }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = 'Session_de_janvier_locaux.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (x) { setErreur(x.message); } finally { setPdfEnCours(false); }
  };

  return (
    <div className="campus campus-police" style={{ display: 'flex', flexDirection: 'column', gap: 22, color: COUL.encre, padding: '8px 0 32px' }}>
      <TeteCampus titre="La session de janvier"
        sous={`${fmt(L.length)} lignes de l’horaire du campus, du ${dateC(P.jours[0])} au ${dateC(P.jours[P.jours.length - 1])} — hors Hyperplanning. Effectifs calculés par Lucie, places en examen de la feuille des locaux.`}
        etapes={simulationId ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <BoutonFort onClick={pdf} disabled={pdfEnCours}>{pdfEnCours ? 'Composition du PDF…' : 'PDF à présenter'}</BoutonFort>
          <BoutonCadre onClick={fichier}>Télécharger l’horaire rempli</BoutonCadre></div> : null} />
      {erreur && <p style={{ color: COUL.rouge, margin: 0 }}>{erreur}</p>}

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <Tuile fond={COUL.marine} chiffre={fmt(tout.ecrits)} libelle={`écrits, ${fmt(tout.etudiants)} étudiants à asseoir`} />
        <Tuile fond={COUL.bleu} chiffre={fmt(tout.cours)} libelle="cours et TP" />
        <Tuile fond={COUL.orange} chiffre={fmt(tout.oraux)} libelle="oraux" />
        <Tuile fond={COUL.violet} chiffre={fmt(tout.partages)} libelle="écrits partagés entre plusieurs locaux" />
        <Tuile fond={tout.sansPlace ? COUL.rouge : COUL.vert} chiffre={fmt(tout.sansPlace)} libelle="activités sans assez de place" />
        <Tuile fond={COUL.ciel} chiffre={fmt(tout.hors)} libelle="cours ou oraux à loger hors de la liste" />
        <Tuile fond={COUL.gris} chiffre={fmt(tout.inconnus)} libelle={`écrits sans effectif connu (comptés ${EFFECTIF_INCONNU})`} />
      </section>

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
            <thead><tr><Th>Heure</Th><Th>Section</Th><Th>Épreuve, cours</Th><Th>Nature</Th><Th droite>Étudiants</Th><Th>Locaux proposés</Th></tr></thead>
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
                  </>}</Td>
                </tr>); })}
            </tbody>
          </table>
        </div>
      </Bloc>
    </div>);
}
