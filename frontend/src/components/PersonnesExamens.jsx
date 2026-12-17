// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LES PERSONNES DE LA SESSION (Locaux du campus → 5. Examens → 5.4). Charles, 16/12/2026 : « je dois faire les rapprochements entre noms
 * et prénoms proches… car ils sont en HE » ; tranché : Lucie propose les groupes, on confirme et on choisit le nom gardé ; la charge d'une
 * personne de la HELB se saisit à la main. Calcul des groupes : `personnesDeLaSession` (lib/horaireSurMesure.js) ; registres : serveur
 * (`salles_examens_alias`, `salles_examens_personne`), pour tout le campus.
 */
import { useEffect, useMemo, useState } from 'react';
import { titulairesDe, nomsSurveillants } from '../lib/sessionJanvier.js';
import { personnesDeLaSession, lireAnnuaire, proposerDepuisAnnuaire, reunirAnnuaires, sectionsDe } from '../lib/horaireSurMesure.js';
import { saisir } from '../lib/dialogue.jsx';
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
  const [libre, setLibre] = useState({});      // signature → nom complet écrit à la main
  // L'annuaire déposé : il reste dans le navigateur, rien n'en est gardé ; seuls les noms confirmés s'écrivent.
  const [annuaire, setAnnuaire] = useState(null);   // { entrees, fichiers }
  const [ecoleDefaut, setEcoleDefaut] = useState('HELB');
  const [retenus, setRetenus] = useState({});       // complet → Set des variantes décochées
  const [choixAmbigu, setChoixAmbigu] = useState({}); // nom → complet choisi
  const [ecritAmbigu, setEcritAmbigu] = useState({}); // nom → nom complet tapé à la main
  const [compte, setCompte] = useState(null);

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
  const P = useMemo(() => {
    // Les fiches de Lucie (enseignants de l'IIP) servent d'annuaire d'office ; un annuaire déposé s'y ajoute.
    const fiches = (lucie || []).filter(e => e.prenom && e.nom).map(e => ({ nom: String(e.nom).toUpperCase(), prenom: e.prenom,
      complet: `${String(e.nom).toUpperCase()} ${e.prenom}`, ecole: 'IIP', sections: new Set(), statut: '', source: 'fiches de Lucie' }));
    const entrees = reunirAnnuaires(fiches, annuaire?.entrees || []);
    if (!entrees.length) return null;
    // Les sections des examens où chaque nom paraît : elles départagent deux homonymes de l'annuaire.
    const secs = new Map();
    for (const l of ex.lignes) for (const n of nomsDe(l)) { const k = String(n).replace(/\s+/g, ' ').trim(); (secs.get(k) || secs.set(k, new Set()).get(k)); for (const x of sectionsDe(l.section)) secs.get(k).add(x); }
    const r = proposerDepuisAnnuaire(R.personnes, entrees, secs);
    r.lus = entrees.length; r.fiches = fiches.length;
    // Un nom rapproché « à une lettre près » part décoché : c'est peut-être quelqu'un d'autre.
    for (const p of r.propositions) p.approxParDefaut = new Set(p.variantes.filter(v => v.approx).map(v => v.nom));
    return r;
  }, [annuaire, R, ex, lucie]);
  if (!ex) return <Encadre etat="neutre">Aucun horaire des examens n’a été déposé sur cette période.</Encadre>;
  if (!simulationId) return <Encadre etat="neutre">Les personnes de la session se règlent dans Lucie.</Encadre>;

  const fiches = new Map((ex.personnes || []).map(p => [p.nom.toUpperCase(), p]));
  const variantesDe = nom => Object.entries(ex.alias || {}).filter(([, n]) => n.toUpperCase() === nom.toUpperCase()).map(([v]) => v);
  const ficheLucie = nom => (lucie ? rapprocherEnseignant(nom, lucie) : null);

  const faire = async f => { setOccupe(true); try { await f(); await recharger(); } catch (e) { setErreur(e.message); } finally { setOccupe(false); } };
  const reunir = g => faire(async () => {
    const ecrit = (libre[g.signature] || '').replace(/\s+/g, ' ').trim();
    const nom = ecrit || garde[g.signature] || g.noms[0].nom;
    const variantes = g.noms.map(x => x.nom).filter(n => n !== nom && !exclus[g.signature]?.has(n));
    await api('campus/examens-personnes/reunir', 'PUT', { variantes, nom });
  });
  const ecarter = g => {
    const s = new Set(ecartes); s.add(g.signature); setEcartes(s);
    try { localStorage.setItem(CLE_ECARTES, JSON.stringify([...s])); } catch { /* */ }
  };
  const nomComplet = async p => {
    const v = await saisir({ message: `Le nom complet de « ${p.nom} » (NOM Prénom). Partout dans le simulateur, il remplacera ce nom.`, valeur: p.nom, obligatoire: true });
    const n = (v || '').replace(/\s+/g, ' ').trim();
    if (!n || n === p.nom) return;
    faire(() => api('campus/examens-personnes/reunir', 'PUT', { variantes: [p.nom], nom: n }));
  };

  // ── L'annuaire ──
  const lireFichiers = async liste => {
    setErreur(null);
    const lignes = [], noms = [];
    try {
      for (const f of liste) {
        noms.push(f.name);
        if (/\.(xlsx|xls|ods)$/i.test(f.name)) {
          const XLSX = await import('xlsx');
          const w = XLSX.read(await f.arrayBuffer(), { type: 'array' });
          for (const n of w.SheetNames) lignes.push(...lireAnnuaire(XLSX.utils.sheet_to_json(w.Sheets[n], { header: 1, defval: '' }), f.name));
        } else {
          const b = await f.arrayBuffer();
          let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('windows-1252').decode(b); }
          lignes.push(...lireAnnuaire(t.split(/\r?\n/).map(l => l.split(/\t|;/)), f.name));
        }
      }
    } catch (e) { setErreur(`Fichier illisible : ${e.message}`); return; }
    setAnnuaire(a0 => ({ entrees: reunirAnnuaires(a0?.entrees || [], lignes), fichiers: [...(a0?.fichiers || []), ...noms] }));
    setRetenus({}); setChoixAmbigu({}); setCompte(null);
  };
  const ecrireAnnuaire = (props, choisis) => faire(async () => {
    let n = 0;
    const lots = [...props.map(p => ({ complet: p.complet, ecole: p.ecole, variantes: p.variantes.filter(v => !(retenus[p.complet] || (p.approxParDefaut)).has(v.nom)).map(v => v.nom) })),
      ...choisis];
    for (const l of lots) {
      if (!l.variantes.length) continue;
      await api('campus/examens-personnes/reunir', 'PUT', { variantes: l.variantes, nom: l.complet, ecole: l.ecole || ecoleDefaut || null });
      n++;
    }
    setCompte(n);
  });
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
        <EnteteCarte titre="Les noms complets, depuis un annuaire" sous="Les fiches des enseignants de Lucie servent d’office ; déposez en plus une liste de contacts (texte exporté de la messagerie) ou le classeur des coordonnées de la HELB. Lucie propose, pour chaque nom abrégé des examens (« A.Dupont »), le nom et le prénom complets. L’annuaire ne quitte pas votre navigateur ; seuls les noms que vous confirmez s’écrivent.">
          <div className="flex items-center gap-2 flex-nowrap">
            <label className="text-second text-slate-500 whitespace-nowrap">École si l’adresse ne le dit pas
              <select className="controle ml-2" value={ecoleDefaut} onChange={e => setEcoleDefaut(e.target.value)} aria-label="École par défaut">
                <option value="HELB">HELB</option><option value="IIP">IIP</option><option value="ASBL">ASBL</option><option value="">—</option>
              </select></label>
            <label className="bouton cursor-pointer whitespace-nowrap">Déposer un annuaire
              <input type="file" multiple accept=".txt,.csv,.xlsx,.xls,.ods" className="hidden" onChange={e => { lireFichiers([...e.target.files]); e.target.value = ''; }} /></label>
            {annuaire && <button type="button" className="bouton" onClick={() => { setAnnuaire(null); setCompte(null); }}>Oublier l’annuaire</button>}
          </div>
        </EnteteCarte>
        {P && (
          <div className="p-4 space-y-3">
            <p className="text-sm">{P.lus} personnes connues : {P.fiches} fiches de Lucie{annuaire ? `, et ${annuaire.fichiers.length} fichier${annuaire.fichiers.length > 1 ? 's' : ''} déposé${annuaire.fichiers.length > 1 ? 's' : ''}` : ''}. {P.propositions.length} nom{P.propositions.length > 1 ? 's' : ''} complet{P.propositions.length > 1 ? 's' : ''} à écrire, {P.ambigus.length} nom{P.ambigus.length > 1 ? 's' : ''} à choisir.</p>
            {compte != null && <Encadre etat="reussi">{compte} nom{compte > 1 ? 's' : ''} complet{compte > 1 ? 's' : ''} écrit{compte > 1 ? 's' : ''}.</Encadre>}
            {!!P.propositions.length && (
              <Tableau className="!border-0 !rounded-none" dense>
                <TableauEntete><Th>Nom complet</Th><Th>École</Th><Th>Écrit dans les examens</Th></TableauEntete>
                <tbody>
                  {P.propositions.map(p => {
                    const off = retenus[p.complet] || p.approxParDefaut;
                    return (
                      <Tr key={p.complet}>
                        <Td><span className="font-semibold">{p.complet}</span>{p.deja && <div className="text-second text-slate-500">déjà écrit ainsi dans les examens</div>}</Td>
                        <Td>{p.ecole || <span className="text-slate-500">{ecoleDefaut || '—'}</span>}</Td>
                        <Td>{p.variantes.map(v => (
                          <label key={v.nom} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={!off.has(v.nom)} aria-label={`Écrire ${p.complet} pour ${v.nom}`}
                              onChange={e => setRetenus(s => { const n = new Set(s[p.complet] || p.approxParDefaut); e.target.checked ? n.delete(v.nom) : n.add(v.nom); return { ...s, [p.complet]: n }; })} />
                            <span>{v.nom}</span><span className="text-second text-slate-500">{v.n} fois{v.approx ? ' · à une lettre près' : ''}</span>
                          </label>))}</Td>
                      </Tr>);
                  })}
                </tbody>
              </Tableau>)}
            {!!P.ambigus.length && (
              <div className="space-y-1">
                <div className="intertitre">Plusieurs personnes possibles</div>
                <p className="text-second text-slate-500">À côté de chaque nom, les sections des examens où il paraît ; dans la liste, les sections de chaque candidat (classeur, ou liste de contacts d’où il vient). Quand un seul candidat enseigne dans la section, il est proposé : vérifiez avant d’écrire. Si la bonne personne n’est pas dans la liste, tapez son nom complet dans la case (NOM Prénom).</p>
                {P.ambigus.map(a => {
                  const v = a.nom in choixAmbigu ? choixAmbigu[a.nom] : (a.suggere || '');
                  return (
                    <div key={a.nom} className="flex items-center gap-3 text-sm flex-nowrap">
                      <span className="font-semibold w-48 shrink-0 truncate" title={a.nom}>{a.nom}</span>
                      <span className="text-second text-slate-500 w-14 shrink-0">{a.n} fois</span>
                      <span className="text-second w-40 shrink-0 truncate" title={a.sections.join(', ')}>{a.sections.length ? `examens : ${a.sections.join(', ')}` : 'section inconnue'}</span>
                      <select className="controle min-w-0" value={v} onChange={e => setChoixAmbigu(s => ({ ...s, [a.nom]: e.target.value }))} aria-label={`Qui est ${a.nom}`}>
                        <option value="">— ne pas choisir —</option>
                        {a.candidats.map(c => <option key={c.complet} value={c.complet}>{`${c.complet}${c.sections?.size ? ` — ${[...c.sections].join(', ')}` : ''}${c.statut ? ` · ${c.statut}` : ''}${c.ecole ? ` · ${c.ecole}` : ''}`}</option>)}
                      </select>
                      <span className="text-second text-slate-500 shrink-0">ou</span>
                      <input className="controle w-56 shrink-0" value={ecritAmbigu[a.nom] || ''} onChange={e => setEcritAmbigu(s => ({ ...s, [a.nom]: e.target.value }))}
                        placeholder="NOM Prénom" aria-label={`Nom complet de ${a.nom}`} />
                      {a.suggere && v === a.suggere && !ecritAmbigu[a.nom] && <span className="text-second text-slate-500 whitespace-nowrap">proposé d’après la section</span>}
                    </div>);
                })}
              </div>)}
            <div className="flex justify-end">
              <button type="button" className="bouton bouton-fort" disabled={occupe} onClick={() => {
                const choixDe = a => (a.nom in choixAmbigu ? choixAmbigu[a.nom] : (a.suggere || ''));
                const tapes = P.ambigus.filter(a => (ecritAmbigu[a.nom] || '').trim()).map(a => ({ complet: ecritAmbigu[a.nom].replace(/\s+/g, ' ').trim(), ecole: null, variantes: [a.nom] }));
                const choisis = [...tapes, ...P.ambigus.filter(a => !(ecritAmbigu[a.nom] || '').trim() && choixDe(a)).map(a => {
                  const c = a.candidats.find(x => x.complet === choixDe(a));
                  return { complet: c.complet, ecole: c.ecole, variantes: [a.nom] };
                })];
                ecrireAnnuaire(P.propositions, choisis);
              }}>Écrire les noms complets cochés</button>
            </div>
          </div>)}
      </section>

      <section className="carte">
        <EnteteCarte titre="1 · Les noms proches" sous="Une même personne écrite de plusieurs façons. Choisissez le nom gardé (le rond), ou écrivez son nom complet (NOM Prénom), décochez qui n’en est pas, puis « Réunir » : partout dans le simulateur, elle ne fera plus qu’une." />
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
                <input className="controle w-56" value={libre[g.signature] || ''} onChange={e => setLibre(s => ({ ...s, [g.signature]: e.target.value }))}
                  placeholder="ou écrire le nom complet" aria-label="Nom complet à garder" />
                <div className="flex gap-2">
                  <button type="button" className="bouton bouton-fort" disabled={occupe} onClick={() => reunir(g)}>Réunir</button>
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
                <Td><span className="font-semibold">{p.nom}</span> <button type="button" className="text-second underline text-slate-500" onClick={() => nomComplet(p)}>nom complet</button>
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
