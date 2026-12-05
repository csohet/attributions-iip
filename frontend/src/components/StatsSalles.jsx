// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * L'UTILISATION DES LOCAUX (3.5.942) : onglet « Les statistiques » des salles du campus (et du lien de la HELB). Une période — Q1,
 * session de janvier, Q2 projeté —, puis qui occupe les locaux, pour quoi faire, quelle section et quel bloc, et chaque local. Le
 * calcul : `lib/statsSalles.js`. La même chose s'imprime dans Éditions → Organisation → Les salles du campus.
 */
import { useMemo, useState } from 'react';
import { COUL, Tuile, Bloc, H2, Th, Td, bouton } from './AttributionSalles.jsx';
import { statsSalles, PERIODES, ETABLISSEMENTS, PLAGES, niveauOccupation } from '../lib/statsSalles.js';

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

const COUL_NIVEAU = { bas: COUL.orange, moyen: COUL.bleu, haut: COUL.vert };
const JOURS5 = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];
/** Un carré qui se remplit du bas selon le taux, à la couleur du niveau (orange < 50 %, bleu 50-70 %, vert > 70 %). */
function Carre({ t }) {
  const c = COUL_NIVEAU[niveauOccupation(t)] || COUL.pale, h = Math.round((t || 0) * 100);
  return (
    <div style={{ position: 'relative', width: 56, height: 56, margin: '0 auto', border: `1px solid ${COUL.filet}`, background: '#fff' }} title={`${h} %`}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${Math.min(100, h)}%`, background: c }} />
      <span style={{ position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 12, fontWeight: 800,
        ...(h > 66 ? { bottom: `calc(${h}% - 18px)`, color: '#fff' } : { bottom: `calc(${h}% + 2px)`, color: COUL.encre }) }}>{h} %</span>
    </div>);
}
function LegendeNiveaux() {
  return (
    <div style={{ display: 'flex', gap: 14, fontSize: 12, color: COUL.gris, flexWrap: 'wrap' }}>
      {[['bas', 'moins de 50 %'], ['moyen', '50 à 70 %'], ['haut', 'plus de 70 %']].map(([k, l]) =>
        <span key={k}><span style={{ display: 'inline-block', width: 10, height: 10, background: COUL_NIVEAU[k], marginRight: 6 }} />{l}</span>)}
    </div>);
}
/** Les carrés jours × plages, puis le soir bâtiment par bâtiment (3.6.012). */
export function CarresPlages({ S }) {
  if (!S?.parPlage) return null;
  const grille = (lignes) => (
    <table style={{ borderCollapse: 'separate', borderSpacing: 6 }}>
      <thead><tr><th />{JOURS5.map(j => <th key={j} style={{ fontSize: 12, color: COUL.gris, fontWeight: 600 }}>{j}</th>)}</tr></thead>
      <tbody>{lignes.map(([nom, taux]) => <tr key={nom}><th style={{ fontSize: 12, color: COUL.gris, fontWeight: 600, textAlign: 'right', paddingRight: 8, whiteSpace: 'nowrap' }}>{nom}</th>
        {taux.map((t, j) => <td key={j}><Carre t={t} /></td>)}</tr>)}</tbody>
    </table>);
  return (
    <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))' }}>
      <div><H2>L’occupation des salles de cours, jour par jour</H2>
        <p style={{ margin: '0 0 6px', fontSize: 12, color: COUL.gris }}>La part des salles de cours réservées dans chaque plage, en moyenne sur les semaines. Le soir est celui des horaires décalés.</p>
        {grille(PLAGES.map((p, b) => [p, S.parPlage.map(l => l[b])]))}<LegendeNiveaux /></div>
      {S.soirBat?.length > 0 && <div><H2>Le soir, bâtiment par bâtiment</H2>
        <p style={{ margin: '0 0 6px', fontSize: 12, color: COUL.gris }}>17 h 45 – 21 h 30 : la part des salles de cours de chaque bâtiment réservées.</p>
        {grille(S.soirBat.map(b => [`${b.nom} (${b.salles} salles)`, b.taux]))}<LegendeNiveaux /></div>}
    </div>);
}

export function TablesStats({ S }) {
  const tot = S.heures || 1;
  return (
    <>
      <CarresPlages S={S} />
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
        <p style={{ margin: 0, fontSize: 12, color: COUL.gris }}>Occupation : part des heures ouvrables du local (en semaine) où il est réservé — orange sous 50 %, bleu de 50 à 70 %, vert au-delà. Remplissage : étudiants ÷ places, en moyenne sur les réservations dont on connaît l’effectif.</p>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr><Th>Local</Th><Th droite>Places</Th><Th droite>Heures</Th><Th droite>Occupation</Th><Th droite>Remplissage</Th><Th>Qui</Th></tr></thead>
          <tbody>{S.parLocal.filter(l => l.heures || l.cours).map(l => <tr key={l.nom}>
            <Td>{l.nom}{!l.cours ? <span style={{ color: COUL.gris, fontSize: 11 }}> · spécialisé</span> : null}</Td>
            <Td style={{ textAlign: 'right' }}>{l.cap ?? '?'}</Td><Td style={{ textAlign: 'right' }}>{fmt(l.heures)}</Td>
            <Td style={{ textAlign: 'right', color: COUL_NIVEAU[niveauOccupation(l.occupation)], fontWeight: 700 }}>{pct(l.occupation)}</Td>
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
