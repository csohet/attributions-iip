// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * UNE MICROCERTIFICATION, PAS À PAS — le guide du kit de la FeLSI. Une étape à la fois : ce que dit le kit (qui, quoi,
 * condition de passage), puis ce qu'on fait dans Lucie — le volet A du cahier des charges, le moteur de recherche qui trouve
 * les UE capitalisables, le cadre commun dont les acquis viennent des points du dossier, la grille, la validation, jusqu'à
 * l'attestation. Chaque coche garde qui et quand.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { IconArrowRight, IconArrowLeft, IconFileText, IconTrash, IconInfoCircle, IconCertificate, IconPrinter } from '@tabler/icons-react';
import { appelMicro, estPublic, pdfMicro } from '../lib/microAppel.js';
import { informer, demander } from '../lib/dialogue.jsx';
import { Fenetre, OutilFenetre } from './ui.jsx';
import { MoteurProjet, Reseau } from './MoteurDossiers.jsx';
import { Apprenants, Delivrance, ApercuPiece, Esco } from './MicroDelivrance.jsx';
import { CircuitValidation } from './MicroCircuit.jsx';

const appel = appelMicro;
const date = d => (d ? new Date(d.replace(' ', 'T') + (d.length <= 19 ? 'Z' : '')).toLocaleDateString('fr-BE') : '');
const virgule = v => (v == null ? '—' : String(v).replace('.', ','));
const MODES = [['presentiel', 'Présentiel'], ['distanciel', 'Distanciel'], ['hybride', 'Hybride']];

function Champ({ libelle, valeur, onSauver, long, lecture, placeholder }) {
  const commun = { defaultValue: valeur || '', disabled: lecture, placeholder, 'data-reponses': 'non',
    onBlur: e => e.target.value !== (valeur || '') && onSauver(e.target.value) };
  return <label className="f-champ"><span>{libelle}</span>{long ? <textarea {...commun} /> : <input {...commun} />}</label>;
}
function Bloc({ titre, sous, children, actions, angle }) {
  return <div className={`f-bloc ${angle ? 'angle' : ''}`}>
    {titre && <div className="f-tete"><div className="flex-1"><div className="tt">{titre}</div>{sous && <div className="ss">{sous}</div>}</div>{actions}</div>}
    <div className="f-corps">{children}</div></div>;
}

export default function Microcertification({ projet, onProjet, lecture, onOuvrir, MotsCles, reglages }) {
  const [m, setM] = useState(null);
  const [vue, setVue] = useState(null);
  const [apercu, setApercu] = useState(null);
  const [pdfAtt, setPdfAtt] = useState(null);
  const base = `/api/dossiers-fwb/projets/${projet.id}`;
  const lire = useCallback(() => appel(`${base}/micro`).then(x => { setM(x); setVue(v => v ?? (x.courante || 1)); }).catch(e => informer(`❌ ${e.message}`)), [base]);
  useEffect(() => { lire(); }, [lire, projet.dossiers?.length]);
  const D = m?.donnees || {}, A = D.volet_a || {}, B = D.volet_b || {}, C = D.volet_c || {}, E = D.europe || {};
  const depart = useMemo(() => ({ description: [A.domaine_formation, A.competences].filter(Boolean).join('. '), mots_cles: '', t: projet.id }), [projet.id, A.domaine_formation, A.competences]);
  if (!m) return <p className="text-sm text-slate-400 p-4">Chargement…</p>;

  const L = lecture, ch = m.charge;
  const sauver = (bloc, champ, valeur) => appel(`${base}/micro`, { method: 'PUT', body: JSON.stringify({ [bloc]: { [champ]: valeur } }) }).then(setM).catch(e => informer(`❌ ${e.message}`));
  const cocher = (cle, fait) => appel(`${base}/micro/coche`, { method: 'POST', body: JSON.stringify({ cle, fait }) }).then(setM).catch(e => informer(`❌ ${e.message}`));
  const acquis = C.acquis?.length ? C.acquis : ['', '', ''];
  const sauverAcquis = liste => appel(`${base}/micro`, { method: 'PUT', body: JSON.stringify({ volet_c: { acquis: liste } }) }).then(setM).catch(e => informer(`❌ ${e.message}`));
  const reprendreAcquis = async () => {
    try {
      const ues = await appel(`${base}/micro/acquis`);
      const tous = ues.flatMap(u => u.acquis);
      if (!tous.length) return informer('Les dossiers retenus ne disent pas leurs acquis (Word pas encore lu, ou acquis absents). Écrivez-les à la main.');
      if ((C.acquis || []).some(a => a.trim()) && !(await demander(`Remplacer les acquis déjà écrits par les ${tous.length} acquis des dossiers retenus ?`))) return;
      sauverAcquis(tous);
    } catch (e) { informer(`❌ ${e.message}`); }
  };
  const retirerUE = async ref => {
    try { onProjet(await appel(`${base}/dossiers/${encodeURIComponent(ref)}`, { method: 'DELETE' })); } catch (e) { informer(`❌ ${e.message}`); }
  };
  const cahier = async () => { try { setApercu((await appel(`${base}/micro/cahier`)).html); } catch (e) { informer(`❌ ${e.message}`); } };

  const e = m.etapes.find(x => x.n === vue) || m.etapes[0];
  const iE = m.etapes.indexOf(e);
  /* LES ATTESTATIONS ET LE SUPPLÉMENT EUROPASS, EN PIÈCE : celles qui sont délivrées ; à défaut, un spécimen sans valeur. */
  const pieces = async () => {
    try { const n = (await appel(`${base}/apprenants`)).apprenants?.filter(a => a.attestation).length || 0;
      setPdfAtt(await pdfMicro(`${base}/attestations${n ? '' : '?specimen=1'}`)); } catch (x) { informer(`❌ ${x.message}`); }
  };
  const ues = (projet.dossiers || []).filter(d => d.type === 'ue');
  const manquants = m.europeens.filter(x => !x.ok);

  const coches = <div>
    {e.optionnelle && <label className="f-coche"><input type="checkbox" disabled={L} checked={e.sans_objet} onChange={ev => cocher('4.sans_objet', ev.target.checked)} />
      <span>Sans objet : les UE retenues existent déjà<small>Un dossier déjà approuvé évite cette étape : on passe de la convention à la validation interne.</small></span></label>}
    {!e.sans_objet && e.elements.map(([k, lib]) => {
      const c = m.coches[`${e.n}.${k}`];
      return <label key={k} className="f-coche"><input type="checkbox" disabled={L} checked={!!c} onChange={ev => cocher(`${e.n}.${k}`, ev.target.checked)} />
        <span>{lib}{c && <small>fait par {c.par || '—'} le {date(c.le)}</small>}</span></label>;
    })}
  </div>;

  const tableUE = <table className="f-table">
    <thead><tr><th>Code</th><th>Réseau</th><th>Unité retenue</th><th style={{ textAlign: 'right' }}>Périodes</th><th style={{ textAlign: 'right' }}>ECTS</th><th /></tr></thead>
    <tbody>
      <tr className="tot"><td colSpan={3}>Total ({ues.length} unité{ues.length > 1 ? 's' : ''})</td><td style={{ textAlign: 'right' }}>{projet.totaux?.periodes ?? 0}</td><td style={{ textAlign: 'right' }}>{projet.totaux?.ects ?? '—'}</td><td /></tr>
      {ues.map(u => <tr key={u.ref}>
        <td className="whitespace-nowrap"><button type="button" className="hover:underline" onClick={() => onOuvrir?.(u.ref)}>{u.code}</button></td>
        <td><Reseau r={u.reseau} /></td><td>{u.libelle}</td><td style={{ textAlign: 'right' }}>{u.per_eleves ?? '—'}</td><td style={{ textAlign: 'right' }}>{u.ects ?? '—'}</td>
        <td>{!L && <button type="button" className="text-slate-400 hover:text-[var(--c-refuse)]" aria-label="Retirer cette unité" onClick={() => retirerUE(u.ref)}><IconTrash size={15} /></button>}</td></tr>)}
      {!ues.length && <tr><td colSpan={6} className="text-slate-500">Aucune unité retenue : cherchez-les ci-dessus et « Retenir dans la microcertification ».</td></tr>}
    </tbody></table>;

  const action = {
    1: <Bloc titre="Volet A du cahier des charges — la demande du partenaire" sous="À remplir avec le partenaire ; le domaine et les compétences nourrissent ensuite la recherche des UE">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Champ libelle="Intitulé officiel du partenaire" valeur={A.partenaire} lecture={L} onSauver={v => sauver('volet_a', 'partenaire', v)} />
        <Champ libelle="Domaine de services" valeur={A.domaine_services} lecture={L} onSauver={v => sauver('volet_a', 'domaine_services', v)} />
        <Champ libelle="Domaine de la formation demandée" valeur={A.domaine_formation} lecture={L} placeholder="ex. soins de plaies chroniques" onSauver={v => sauver('volet_a', 'domaine_formation', v)} />
        <Champ libelle="Temps disponible pour la formation" valeur={A.temps} lecture={L} onSauver={v => sauver('volet_a', 'temps', v)} />
        <Champ libelle="Compétences à développer" long valeur={A.competences} lecture={L} placeholder="Ce que le personnel doit savoir faire à la fin" onSauver={v => sauver('volet_a', 'competences', v)} />
        <Champ libelle="Conditions particulières (horaire, lieu, mode…)" long valeur={A.conditions} lecture={L} onSauver={v => sauver('volet_a', 'conditions', v)} />
        <Champ libelle="Dates souhaitées" valeur={A.dates} lecture={L} onSauver={v => sauver('volet_a', 'dates', v)} />
      </div></Bloc>,
    2: <div className="space-y-4">
      <Bloc titre="Les UE retenues" sous="Leurs périodes nourrissent la charge de travail ; leurs acquis, le cadre commun">{tableUE}</Bloc>
      {!L && <Bloc titre="Chercher les UE capitalisables" sous="La description vient du volet A ; cochez les dossiers qui conviennent et retenez-les">
        <MoteurProjet onOuvrir={onOuvrir} depart={depart} MotsCles={MotsCles} cible={projet} onProjetGarde={p => onProjet(p)}
          plafond={Math.floor(270 / ((50 / 60) * (1 + (ch.coefficient || 1))))} />
      </Bloc>}
      <Bloc titre="Volet B — la réponse de l’établissement">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <Champ libelle="Finalités particulières de l’UE retenue" long valeur={B.finalites} lecture={L} onSauver={v => sauver('volet_b', 'finalites', v)} />
          <Champ libelle="Activités d’enseignement prévues" long valeur={B.activites} lecture={L} onSauver={v => sauver('volet_b', 'activites', v)} />
          <Champ libelle="Coût estimé de la formation" valeur={B.cout} lecture={L} onSauver={v => sauver('volet_b', 'cout', v)} />
        </div></Bloc>
    </div>,
    3: <div className="space-y-4">
      <Bloc titre="Volet C — le cadre pédagogique commun" sous="Co-construit avec le partenaire ; ses acquis seront repris tels quels dans l’attestation et le Supplément Europass"
        actions={!L && <button className="f-btn" onClick={reprendreAcquis}>Prendre les acquis des dossiers</button>}>
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 mb-4">
          <Champ libelle="Public visé" valeur={C.public} lecture={L} onSauver={v => sauver('volet_c', 'public', v)} />
          <Champ libelle="Niveau d’entrée recommandé" valeur={C.niveau_entree} lecture={L} onSauver={v => sauver('volet_c', 'niveau_entree', v)} />
          <Champ libelle="Prérequis formels" valeur={C.prerequis} lecture={L} onSauver={v => sauver('volet_c', 'prerequis', v)} />
          <Champ libelle="Nombre de places" valeur={C.places} lecture={L} onSauver={v => sauver('volet_c', 'places', v)} />
        </div>
        <div className="f-kicker mb-2">Acquis d’apprentissage attendus — au terme de la formation, les apprenants seront capables de :</div>
        <div className="space-y-2">{acquis.map((a, i) => (
          <div key={`${i}-${acquis.length}`} className="flex gap-2 items-start">
            <span className="text-xs font-bold text-slate-500 w-16 pt-2">Acquis {i + 1}</span>
            <label className="f-champ flex-1"><textarea data-reponses="non" disabled={L} defaultValue={a} placeholder="Être capable de [verbe observable]…" style={{ minHeight: 40 }}
              onBlur={ev => ev.target.value !== a && sauverAcquis(acquis.map((x, j) => (j === i ? ev.target.value : x)))} /></label>
            {!L && <button type="button" className="text-slate-400 hover:text-[var(--c-refuse)] pt-2" aria-label="Retirer cet acquis" onClick={() => sauverAcquis(acquis.filter((_, j) => j !== i))}>✕</button>}
          </div>))}
        </div>
        {!L && <button className="f-btn mt-2" onClick={() => sauverAcquis([...acquis, ''])}>+ un acquis</button>}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mt-4">
          <label className="f-champ"><span>Mode de participation</span><div className="f-seg">{MODES.map(([k, l]) => (
            <button key={k} type="button" disabled={L} className={C.mode === k ? 'on' : ''} onClick={() => sauver('volet_c', 'mode', k)}>{l}</button>))}</div></label>
          <Champ libelle="Type d’évaluation" valeur={C.type_evaluation} lecture={L} placeholder="Épreuve devant jury, examen écrit ou oral…" onSauver={v => sauver('volet_c', 'type_evaluation', v)} />
          <Champ libelle="Conditions de réussite" valeur={C.conditions_reussite} lecture={L} placeholder="Chaque acquis doit être atteint." onSauver={v => sauver('volet_c', 'conditions_reussite', v)} />
          <Champ libelle="Financement" valeur={C.financement} lecture={L} onSauver={v => sauver('volet_c', 'financement', v)} />
          <Champ libelle="Assurance qualité" valeur={C.assurance_qualite} lecture={L} placeholder="Inspection FWB · Conseil des études" onSauver={v => sauver('volet_c', 'assurance_qualite', v)} />
        </div>
      </Bloc>
      <Bloc titre="Le cahier des charges" sous="Volets A, B, C, charge de travail, rôles et signatures : l’annexe pédagogique de la convention"
        actions={<button className="f-btn fort" onClick={cahier}><IconFileText size={15} /> Ouvrir le cahier des charges</button>}>
        <p className="text-sm text-slate-600">Remettez-le au partenaire ; signé par les deux parties, il devient l’annexe pédagogique de la convention, puis il est soumis au groupe de travail interne (étape 5).</p>
      </Bloc>
    </div>,
    5: <div className="space-y-4">
      <Bloc titre="La grille d’évaluation critériée (annexe A)" sous="Chaque critère est observé et évalué indépendamment ; la réussite exige que chaque acquis soit atteint">
        <table className="f-table f-grille-aa"><thead><tr><th>Critère · acquis d’apprentissage</th><th style={{ textAlign: 'center' }}>Non atteint</th><th style={{ textAlign: 'center' }}>Atteint</th><th>Observations du jury</th></tr></thead>
          <tbody>{(C.acquis || []).filter(a => a.trim()).map((a, i) => <tr key={i}><td>Acquis {i + 1} : {a}</td><td className="c">☐</td><td className="c">☐</td><td /></tr>)}
            {!(C.acquis || []).some(a => a.trim()) && <tr><td colSpan={4} className="text-slate-500">Les acquis s’écrivent à l’étape 3 (volet C).</td></tr>}</tbody></table>
      </Bloc>
      <Bloc titre="Le jury"><Champ libelle="Jury d’évaluation" valeur={C.jury} lecture={L} placeholder="Président, membres, expert du partenaire" onSauver={v => sauver('volet_c', 'jury', v)} /></Bloc>
    </div>,
    7: <Apprenants projet={projet} lecture={L} />,
    8: <div className="space-y-4"><Bloc titre="Ce que portera l’attestation et le Supplément Europass" sous="Repris tels quels sur chaque attestation">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Champ libelle="Président ou présidente du jury" valeur={C.president} lecture={L} placeholder="Prénom NOM" onSauver={v => sauver('volet_c', 'president', v)} />
        <Champ libelle="Intitulé officiel de la microcertification" valeur={E.intitule || projet.nom} lecture={L} onSauver={v => sauver('europe', 'intitule', v)} />
        <Champ libelle="Traduction de l’intitulé (Supplément)" valeur={E.intitule_en} lecture={L} onSauver={v => sauver('europe', 'intitule_en', v)} />
        <Champ libelle="Numéro de la microcertification" valeur={E.code_mc} lecture={L} placeholder="MC/XXX-XXX-V1" onSauver={v => sauver('europe', 'code_mc', v)} />
        <Champ libelle="Langue d’enseignement" valeur={E.langue || 'Français'} lecture={L} onSauver={v => sauver('europe', 'langue', v)} />
        <Champ libelle="Niveau CEC" valeur={E.niveau_cec} lecture={L} placeholder="1 à 8, ou « non positionné »" onSauver={v => sauver('europe', 'niveau_cec', v)} />
        <Champ libelle="Niveau CFC" valeur={E.niveau_cfc} lecture={L} onSauver={v => sauver('europe', 'niveau_cfc', v)} />
        <Champ libelle="Professions accessibles" long valeur={E.professions} lecture={L} onSauver={v => sauver('europe', 'professions', v)} />
        <Champ libelle="Accès au niveau suivant (empilabilité)" long valeur={E.empilabilite} lecture={L} placeholder="Autonome · intégrée à un parcours · capitalisable en vue de…" onSauver={v => sauver('europe', 'empilabilite', v)} />
      </div></Bloc>
      <Esco projet={projet} m={m} lecture={L} onM={setM} />
      <div id="micro-delivrance"><Delivrance projet={projet} modele={!!m.modele} acquis={(C.acquis || []).map(a => String(a || '').trim()).filter(Boolean)} lecture={L} /></div></div>,
  }[e.n];

  return (
    <div className="space-y-4">
      <div>
        <div className="f-phases"><div>Phase 1 · Conception</div><div>Phase 2 · Validation</div><div>Phase 3 · Mise en œuvre et délivrance</div></div>
        <div className="f-frise">{m.etapes.map(x => (
          <button key={x.n} type="button" onClick={() => setVue(x.n)} title={x.titre}
            className={`f-etape ${x.optionnelle ? 'opt' : `p${x.phase}`} ${x.complete && x.n !== vue ? 'fait' : ''} ${x.n === vue ? 'ici' : ''}`}>
            <span className="n">{x.complete ? '✓' : x.n}</span><br />{x.titre}
            <small>{x.sans_objet ? 'sans objet' : `${x.faits} / ${x.elements.length}`}</small>
          </button>))}</div>
      </div>

      <div className="flex items-center gap-3 flex-nowrap">
        <div className="flex-1 min-w-0"><div className="f-kicker">Étape {e.n} sur 9 · phase {e.phase} — {m.phases[e.phase]}</div>
          <div className="text-xl font-extrabold" style={{ color: 'var(--f-nuit)' }}>{e.titre}</div></div>
        {e.complete ? <span className="f-pastille v">franchie</span> : <span className="f-pastille o">en cours</span>}
        <button className="f-btn" disabled={iE === 0} onClick={() => setVue(m.etapes[iE - 1].n)}><IconArrowLeft size={15} /> Précédente</button>
        <button className="f-btn fort" disabled={iE === 8} onClick={() => setVue(m.etapes[iE + 1].n)}>Étape suivante <IconArrowRight size={15} /></button>
      </div>

      <div className="grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_330px] gap-4 items-start">
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
            <div className="f-kit"><div className="f-kicker" style={{ color: 'var(--f-bleu)' }}>Ce que dit le kit</div>
              <div className="mt-1"><b>Qui ?</b> {e.qui}</div>
              <ul>{(e.quoi || []).map((q, i) => <li key={i}>{q}</li>)}</ul></div>
            <Bloc titre="Avant de passer à l’étape suivante" sous="Cochez chaque point quand il est fait. Lucie note qui l’a coché et quand : on sait plus tard qui a vérifié quoi.">{coches}
              <div className="f-condition mt-3"><IconInfoCircle size={16} className="flex-none mt-0.5" /><span><b>L’étape est terminée quand</b> {e.condition.charAt(0).toLowerCase() + e.condition.slice(1)}</span></div></Bloc>
          </div>
          {action}
        </div>

        <div className="space-y-4">
          <CircuitValidation base={base} m={m} setM={setM} lecture={L} reglages={reglages} />
          <Bloc titre="La charge de travail" sous="Annexe C du kit">
            <div className="grid grid-cols-2 gap-2 mb-3">
              <Champ libelle="Périodes" valeur={D.charge?.periodes ?? ''} lecture={L} placeholder={ch.periodes != null ? String(ch.periodes) : ''} onSauver={v => sauver('charge', 'periodes', v)} />
              <label className="f-champ"><span>Coefficient</span>
                <select disabled={L} value={String(ch.coefficient)} onChange={ev => sauver('charge', 'coefficient', ev.target.value)}>
                  <option value="0.5">0,5 — pratique</option><option value="1">1 — mixte</option><option value="1.5">1,5 — autonome</option></select></label>
            </div>
            <div className="f-seg mb-3">{[['sup', 'Supérieur'], ['sec', 'Secondaire']].map(([k, l]) => (
              <button key={k} type="button" disabled={L} className={(D.charge?.niveau || 'sup') === k ? 'on' : ''} onClick={() => sauver('charge', 'niveau', k)}>{l}</button>))}</div>
            {ch.total != null ? <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span>Heures de contact</span><b>{virgule(ch.contact)} h</b></div>
              <div className="flex justify-between"><span>Travail autonome</span><b>{virgule(ch.autonome)} h</b></div>
              <div className="flex justify-between border-t pt-1"><span>Charge totale</span><b>{virgule(ch.total)} h</b></div>
              {ch.superieur ? <div className="flex justify-between items-end pt-1"><span>ECTS</span><span className="f-chiffre">{virgule(ch.ects)}</span></div>
                : <div className="text-xs text-slate-500">Secondaire : volume horaire global, sans ECTS.</div>}
              {ch.superieur && (ch.dans_cible
                ? <span className={`f-pastille ${ch.frequent ? 'v' : ''}`}>{ch.frequent ? 'dans la cible : 2 à 4 crédits' : 'conforme : 9 crédits au plus'}</span>
                : <span className="f-pastille o">au-delà de 9 crédits : trop long</span>)}
            </div> : <p className="text-sm text-slate-500">Retenez des UE (étape 2) ou indiquez les périodes.</p>}
          </Bloc>
          <Bloc titre="Les onze éléments européens" sous={manquants.length ? `${11 - manquants.length} sur 11 renseignés` : 'Tous renseignés'}>
            <div className="text-sm space-y-1">{m.europeens.map(x => <div key={x.n} className="flex gap-2">
              <span style={{ color: x.ok ? 'var(--f-vert)' : 'var(--f-ocre)' }}>{x.ok ? '✓' : '•'}</span>
              <span className="flex-1">{x.n}. {x.nom}{x.note && <span className="text-slate-400"> — {x.note}</span>}</span></div>)}</div>
            {manquants.length > 0 && <p className="text-xs text-slate-500 mt-2">L’attestation ne se délivrera pas tant qu’un élément manque.</p>}
          </Bloc>
          <Bloc titre="Les pièces" sous="Au modèle du kit">
            <div className="flex flex-col gap-2 text-sm">
              <button className="f-btn" onClick={cahier}><IconFileText size={15} /> Cahier des charges</button>
              <button className="f-btn" onClick={pieces}><IconCertificate size={15} /> Attestations et Supplément Europass</button>
            </div>
          </Bloc>
        </div>
      </div>

      {pdfAtt && <Fenetre titre={`Attestations et Suppléments Europass — ${projet.nom}`} large="grande" hauteurFixe onFermer={() => { URL.revokeObjectURL(pdfAtt); setPdfAtt(null); }}
        outils={<OutilFenetre Icone={IconPrinter} titre="Télécharger le PDF" href={pdfAtt} download={`Microcertification — ${projet.nom}.pdf`} />}>
        <iframe title="Attestations" src={pdfAtt} className="w-full border-0 bg-white" style={{ height: '78vh' }} /></Fenetre>}
      {apercu && <ApercuPiece html={apercu} titre={`Cahier des charges — ${projet.nom}`} nomFichier={`Cahier des charges — ${projet.nom}.pdf`} onClose={() => setApercu(null)} />}
    </div>
  );
}
