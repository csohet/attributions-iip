// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES PERSONNES DE LA SESSION (Locaux du campus → 5. Examens → 5.4). Charles, 16/12/2026 : « je dois faire les rapprochements entre noms
 * et prénoms proches… car ils sont en HE » ; tranché : Lucie propose les groupes, on confirme et on choisit le nom gardé ; la charge d'une
 * personne de la HELB se saisit à la main. Calcul des groupes : `personnesDeLaSession` (lib/horaireSurMesure.js) ; registres : serveur
 * (`salles_examens_alias`, `salles_examens_personne`), pour tout le campus.
 */
import { useEffect, useMemo, useState } from 'react';
import { titulairesDe, nomsSurveillants } from '../lib/sessionJanvier.js';
import { personnesDeLaSession } from '../lib/horaireSurMesure.js';
import { rapprocherEnseignant } from '../lib/sessionJanvierPdf.js';
import { authHeaders } from '../lib/api.js';
import { TuileEtat, EnteteCarte, Encadre, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat } from './ui.jsx';

const CLE_ECARTES = 'lucie.examens.nomsEcartes';
const nomsDe = l => [...titulairesDe(l), ...nomsSurveillants(l)];

export default function PersonnesExamens({ donnees: D0, simulationId, onDonnees = null }) {
  const [D, setD] = useState(D0);
  useEffect(() => { setD(D0); }, [D0]);
  const [lucie, setLucie] = useState(null);   // les enseignants de l'IIP (fiches de Lucie)
  const [erreur, setErreur] = useState(null);
  const [garde, setGarde] = useState({});     // signature → nom gardé
  const [exclus, setExclus] = useState({});   // signature → Set des noms décochés
  const [ecartes, setEcartes] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem(CLE_ECARTES) || '[]')); } catch { return new Set(); } });
  const [filtre, setFiltre] = useState('');
  const [quoi, setQuoi] = useState('tous');
  const [occupe, setOccupe] = useState(false);

  const api = async (url, methode = 'GET', corps) => {
    setErreur(null);
    const r = await fetch(`/api/simulateur-salles/${url}`, { method: methode, headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    return j;
  };
  const recharger = async () => {
    const r = await fetch(`/api/simulateur-salles/${simulationId}`, { headers: authHeaders() });
    const j = await r.json(); if (r.ok) { setD(j.donnees); onDonnees?.(j.donnees); }
  };
  useEffect(() => {
    if (!simulationId) return;
    api(`${simulationId}/examens/charges`).then(c => setLucie(c.enseignants.filter(e => !e.saisie))).catch(e => setErreur(e.message));
  }, [simulationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const ex = D?.examens;
  const R = useMemo(() => (ex ? personnesDeLaSession(D, nomsDe, ecartes) : { personnes: [], aConfirmer: [] }), [D, ex, ecartes]);
  if (!ex) return <Encadre etat="neutre">Aucun horaire des examens n’a été déposé sur cette période.</Encadre>;
  if (!simulationId) return <Encadre etat="neutre">Les personnes de la session se règlent dans Lucie.</Encadre>;

  const fiches = new Map((ex.personnes || []).map(p => [p.nom.toUpperCase(), p]));
  const variantesDe = nom => Object.entries(ex.alias || {}).filter(([, n]) => n.toUpperCase() === nom.toUpperCase()).map(([v]) => v);
  const ficheLucie = nom => (lucie ? rapprocherEnseignant(nom, lucie) : null);

  const faire = async f => { setOccupe(true); try { await f(); await recharger(); } catch (e) { setErreur(e.message); } finally { setOccupe(false); } };
  const reunir = g => faire(async () => {
    const nom = garde[g.signature] || g.noms[0].nom;
    const variantes = g.noms.map(x => x.nom).filter(n => n !== nom && !exclus[g.signature]?.has(n));
    await api('campus/examens-personnes/reunir', 'PUT', { variantes, nom });
  });
  const ecarter = g => {
    const s = new Set(ecartes); s.add(g.signature); setEcartes(s);
    try { localStorage.setItem(CLE_ECARTES, JSON.stringify([...s])); } catch { /* */ }
  };
  const separer = v => faire(() => api('campus/examens-personnes/separer', 'PUT', { variante: v }));
  const poser = (nom, champ, valeur) => faire(async () => {
    const p = fiches.get(nom.toUpperCase()) || {};
    await api('campus/examens-personnes/personne', 'PUT', { nom, ecole: p.ecole ?? null, etp: p.etp ?? null, [champ]: valeur });
  });

  const lignes = R.personnes.map(p => {
    const f = ficheLucie(p.nom), s = fiches.get(p.nom.toUpperCase());
    const ecole = f ? 'IIP' : s?.ecole || null;
    return { ...p, fiche: f, saisie: s, ecole, etp: f ? f.etp : s?.etp ?? null };
  }).filter(p => (!filtre || p.nom.toLowerCase().includes(filtre.toLowerCase()))
    && (quoi === 'tous' || (quoi === 'sans' && p.etp == null) || (quoi === 'helb' && p.ecole === 'HELB')));
  const sansCharge = R.personnes.filter(p => !ficheLucie(p.nom) && fiches.get(p.nom.toUpperCase())?.etp == null).length;

  return (
    <div className="campus space-y-4">
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <TuileEtat etat="neutre" valeur={R.personnes.length} libelle="personnes nommées dans la session" precision="titulaires, surveillants du fichier et posés" />
        <TuileEtat etat={R.aConfirmer.length ? 'attente' : 'reussi'} valeur={R.aConfirmer.length} libelle="groupes de noms proches à confirmer" />
        <TuileEtat etat="disponible" valeur={lucie ? R.personnes.filter(p => ficheLucie(p.nom)).length : '…'} libelle="retrouvées dans les fiches de Lucie" precision="charge de l’IIP connue" />
        <TuileEtat etat={sansCharge ? 'surveiller' : 'reussi'} valeur={sansCharge} libelle="sans charge connue" precision="la HELB : saisir l’ETP" />
      </div>

      <section className="carte">
        <EnteteCarte titre="1 · Les noms proches" sous="Une même personne écrite de plusieurs façons. Choisissez le nom gardé (le rond), décochez qui n’en est pas, puis « Réunir » : partout dans le simulateur, elle ne fera plus qu’une." />
        <div className="p-4 space-y-2">
          {!R.aConfirmer.length && <p className="text-sm text-slate-500">Aucun groupe à confirmer.</p>}
          {R.aConfirmer.map(g => {
            const choisi = garde[g.signature] || g.noms[0].nom;
            const ex2 = exclus[g.signature] || new Set();
            return (
              <div key={g.signature} className="flex items-start gap-4 border-b border-slate-200 pb-2 flex-wrap">
                <div className="flex-1 min-w-[18rem] space-y-1">
                  {g.noms.map(x => (
                    <label key={x.nom} className="flex items-center gap-2 text-sm">
                      <input type="radio" name={g.signature} checked={choisi === x.nom} onChange={() => setGarde(s => ({ ...s, [g.signature]: x.nom }))} aria-label={`Garder ${x.nom}`} />
                      <input type="checkbox" checked={!ex2.has(x.nom)} disabled={choisi === x.nom}
                        onChange={e => setExclus(s => { const n = new Set(s[g.signature] || []); e.target.checked ? n.delete(x.nom) : n.add(x.nom); return { ...s, [g.signature]: n }; })} aria-label={`Réunir ${x.nom}`} />
                      <span className={choisi === x.nom ? 'font-semibold' : ''}>{x.nom}</span>
                      <span className="text-second text-slate-500">{x.n} fois</span>
                    </label>))}
                </div>
                <div className="flex gap-2">
                  <button type="button" className="bouton-fort" disabled={occupe} onClick={() => reunir(g)}>Réunir</button>
                  <button type="button" className="bouton" onClick={() => ecarter(g)}>Ce ne sont pas les mêmes</button>
                </div>
              </div>);
          })}
        </div>
      </section>

      <section className="carte">
        <EnteteCarte titre="2 · Toutes les personnes" sous="L’école et la charge de chacun. Une personne retrouvée dans les fiches de Lucie a sa charge de l’IIP ; pour la HELB, saisissez l’ETP : il entre dans le dû (4 h par dixième).">
          <div className="flex items-center gap-2 flex-nowrap">
            <input className="controle w-56" value={filtre} onChange={e => setFiltre(e.target.value)} placeholder="Chercher un nom" aria-label="Chercher un nom" />
            <div className="segments">{[['tous', 'Tous'], ['sans', 'Sans charge'], ['helb', 'HELB']].map(([v, t]) => <button key={v} type="button" aria-pressed={quoi === v} onClick={() => setQuoi(v)}>{t}</button>)}</div>
          </div>
        </EnteteCarte>
        <Tableau className="!border-0 !rounded-none" dense>
          <TableauEntete><Th>Personne</Th><Th align="droite">Nommée</Th><Th>Fiche de Lucie</Th><Th>École</Th><Th align="droite">Charge (ETP)</Th></TableauEntete>
          <tbody>
            {lignes.slice(0, 400).map(p => (
              <Tr key={p.nom}>
                <Td><span className="font-semibold">{p.nom}</span>
                  {variantesDe(p.nom).map(v => <div key={v} className="text-second text-slate-500">aussi écrit « {v} » · <button type="button" className="underline" onClick={() => separer(v)}>séparer</button></div>)}</Td>
                <Td align="droite" className="tabular-nums">{p.n}</Td>
                <Td>{p.fiche ? <PastilleEtat etat="reussi">{`${String(p.fiche.nom).toUpperCase()} ${p.fiche.prenom || ''}`.trim()}</PastilleEtat> : <span className="text-second text-slate-500">—</span>}</Td>
                <Td>{p.fiche ? 'IIP' : (
                  <select className="controle" value={p.saisie?.ecole || ''} onChange={e => poser(p.nom, 'ecole', e.target.value || null)} aria-label={`École de ${p.nom}`}>
                    <option value="">—</option><option value="HELB">HELB</option><option value="IIP">IIP</option><option value="ASBL">ASBL</option>
                  </select>)}</Td>
                <Td align="droite">{p.fiche ? <span className="tabular-nums">{String(p.fiche.etp).replace('.', ',')}</span> : (
                  <input key={`${p.nom}-${p.saisie?.etp ?? ''}`} className="controle w-20 text-right" defaultValue={p.saisie?.etp != null ? String(p.saisie.etp).replace('.', ',') : ''} placeholder="—"
                    onBlur={e => { const v = e.target.value.trim(); if (v !== (p.saisie?.etp != null ? String(p.saisie.etp).replace('.', ',') : '')) poser(p.nom, 'etp', v); }} aria-label={`Charge de ${p.nom}`} />)}</Td>
              </Tr>))}
          </tbody>
        </Tableau>
        {lignes.length > 400 && <p className="p-3 text-second text-slate-500">Les 400 premières personnes ; cherchez un nom pour les autres.</p>}
      </section>
    </div>
  );
}
