/**
 * L'UTILISATION DES LOCAUX (3.5.942) : onglet « Les statistiques » des salles du campus (et du lien de la HELB). Une période — Q1,
 * session de janvier, Q2 projeté —, puis qui occupe les locaux, pour quoi faire, quelle section et quel bloc, et chaque local. Le
 * calcul : `lib/statsSalles.js`. La même chose s'imprime dans Éditions → Organisation → Les salles du campus.
 */
import { useMemo, useState } from 'react';
import { COUL, Tuile, Bloc, H2, Th, Td, bouton } from './AttributionSalles.jsx';
import { statsSalles, PERIODES, ETABLISSEMENTS } from '../lib/statsSalles.js';

const fmt = n => Number(n || 0).toLocaleString('fr-BE', { maximumFractionDigits: 1 });
const pct = x => (x == null ? '—' : `${Math.round(x * 100)} %`);
const TEINTE_ETAB = { iip: COUL.orange, helb: COUL.bleu, sans: COUL.gris, inconnu: '#B8C2D0' };

/** Une barre empilée IIP / HELB / sans cours / non identifié, en heures. */
function Repartition({ l }) {
  const t = l.iip + l.helb + l.sans + l.inconnu; if (!t) return null;
  return (
    <div style={{ display: 'flex', height: 8, width: 120, background: COUL.pale }} title={Object.entries(ETABLISSEMENTS).map(([k, n]) => `${n} : ${fmt(l[k])} h`).join('\n')}>
      {['iip', 'helb', 'sans', 'inconnu'].map(k => l[k] ? <span key={k} style={{ width: `${(l[k] / t) * 100}%`, background: TEINTE_ETAB[k] }} /> : null)}
    </div>);
}

export function TablesStats({ S }) {
  const tot = S.heures || 1;
  return (
    <>
      <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <div><H2>Par qui</H2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr><Th>Établissement</Th><Th droite>Heures</Th><Th droite>Part</Th><Th droite>Étudiants × heures</Th></tr></thead>
            <tbody>{S.parEtab.map(o => <tr key={o.cle}><Td><span style={{ display: 'inline-block', width: 10, height: 10, background: TEINTE_ETAB[o.cle], marginRight: 6 }} />{o.nom}</Td>
              <Td style={{ textAlign: 'right' }}>{fmt(o.heures)}</Td><Td style={{ textAlign: 'right' }}>{pct(o.heures / tot)}</Td><Td style={{ textAlign: 'right' }}>{fmt(o.etuHeures)}</Td></tr>)}</tbody>
          </table></div>
        <div><H2>Pour quoi</H2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr><Th>Nature</Th><Th droite>Heures</Th><Th droite>Part</Th><Th droite>Étudiants × heures</Th></tr></thead>
            <tbody>{S.parNature.map(o => <tr key={o.cle}><Td>{o.nom}</Td><Td style={{ textAlign: 'right' }}>{fmt(o.heures)}</Td>
              <Td style={{ textAlign: 'right' }}>{pct(o.heures / tot)}</Td><Td style={{ textAlign: 'right' }}>{fmt(o.etuHeures)}</Td></tr>)}</tbody>
          </table></div>
      </div>
      <div><H2>Par section et bloc</H2>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr><Th>Établissement</Th><Th>Section</Th><Th>Bloc</Th><Th droite>Heures</Th><Th droite>Étudiants × heures</Th><Th droite>Locaux utilisés</Th></tr></thead>
          <tbody>{S.parSection.map(o => <tr key={`${o.etab}|${o.section}|${o.bloc}`}><Td style={{ color: COUL.gris }}>{o.etab === 'iip' ? 'IIP' : 'HELB'}</Td><Td>{o.section}</Td><Td>{o.bloc || '—'}</Td>
            <Td style={{ textAlign: 'right' }}>{fmt(o.heures)}</Td><Td style={{ textAlign: 'right' }}>{fmt(o.etuHeures)}</Td><Td style={{ textAlign: 'right' }}>{o.locaux}</Td></tr>)}</tbody>
        </table></div>
      <div><H2>Par local</H2>
        <p style={{ margin: 0, fontSize: 12, color: COUL.gris }}>Occupation : part des heures ouvrables du local (en semaine) où il est réservé. Remplissage : étudiants ÷ places, en moyenne sur les réservations dont on connaît l’effectif.</p>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr><Th>Local</Th><Th droite>Places</Th><Th droite>Heures</Th><Th droite>Occupation</Th><Th droite>Remplissage</Th><Th>Qui</Th></tr></thead>
          <tbody>{S.parLocal.filter(l => l.heures || l.cours).map(l => <tr key={l.nom}>
            <Td>{l.nom}{!l.cours ? <span style={{ color: COUL.gris, fontSize: 11 }}> · spécialisé</span> : null}</Td>
            <Td style={{ textAlign: 'right' }}>{l.cap ?? '?'}</Td><Td style={{ textAlign: 'right' }}>{fmt(l.heures)}</Td>
            <Td style={{ textAlign: 'right', color: l.occupation != null && l.occupation < 0.3 ? COUL.rouge : undefined, fontWeight: 700 }}>{pct(l.occupation)}</Td>
            <Td style={{ textAlign: 'right' }}>{pct(l.remplissage)}</Td><Td><Repartition l={l} /></Td></tr>)}</tbody>
        </table></div>
    </>);
}

export default function StatsSalles({ donnees: D }) {
  const dispo = PERIODES.filter(([k]) => k === 'q1' || (k === 'janvier' ? !!D.examens : !!D.stages));
  const [periode, setPeriode] = useState('q1');
  const S = useMemo(() => statsSalles(D, periode), [D, periode]);
  const moyOcc = S ? S.parLocal.filter(l => l.cours && l.occupation != null) : [];
  const occ = moyOcc.length ? moyOcc.reduce((a, l) => a + l.occupation, 0) / moyOcc.length : null;
  return (
    <div className="campus campus-police" style={{ display: 'flex', flexDirection: 'column', gap: 16, color: COUL.encre }}>
      <Bloc angle={COUL.marine}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {dispo.map(([k, n]) => <button key={k} type="button" onClick={() => setPeriode(k)} style={bouton(periode === k, COUL.marine)}>{n}</button>)}
          {dispo.length < 3 ? <span style={{ fontSize: 12, color: COUL.gris }}>Déposez l’horaire de janvier ou le calendrier des stages pour les autres périodes.</span> : null}
        </div>
        {!S ? <p style={{ margin: 0 }}>Rien à compter pour cette période.</p> : (
          <>
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
              {/* 3.5.986 — La couleur dit un état : les heures réservées en fort, l'occupation en disponible ; le reste sans aplat. */}
              <Tuile etat="fort" chiffre={fmt(S.heures)} libelle={`heures réservées sur ${S.duree} ${S.unite}`} />
              <Tuile chiffre={fmt(S.etuHeures)} libelle="étudiants × heures" />
              <Tuile etat="disponible" chiffre={pct(occ)} libelle="occupation moyenne des salles de cours" />
              <Tuile chiffre={fmt(S.parLocal.filter(l => l.heures).length)} libelle="locaux utilisés" />
            </div>
            <TablesStats S={S} />
          </>)}
      </Bloc>
    </div>);
}
