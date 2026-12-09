// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA MICROCERTIFICATION D'UN PROJET — la démarche du kit de la FeLSI : neuf étapes en trois phases, chacune avec ses
 * éléments à cocher (qui et quand) et sa condition de passage ; le cahier des charges en volets A, B, C, saisi dans
 * l'étape où il se remplit ; la charge de travail de l'annexe C ; les onze éléments européens de l'attestation.
 */
import { useCallback, useEffect, useState } from 'react';
import { IconCertificate, IconFileText, IconCalculator, IconListCheck, IconDownload } from '@tabler/icons-react';
import { authHeaders } from '../lib/api.js';
import { informer, demander } from '../lib/dialogue.jsx';
import { EnteteCarte, Encadre, PastilleEtat } from './ui.jsx';
import PreviewModal from './PreviewModal.jsx';

async function appel(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}
const date = d => (d ? new Date(d.replace(' ', 'T') + (d.length <= 19 ? 'Z' : '')).toLocaleDateString('fr-BE') : '');
const virgule = v => (v == null ? '—' : String(v).replace('.', ','));
const SEGMENT = b => `px-3 ${b ? 'bg-iip-blue text-white font-semibold' : ''}`;
const PHASE_FOND = { 1: '#3DA0DC', 2: '#1C7CC4', 3: '#0D2B4E' };

// Un champ qui s'enregistre en le quittant.
function Champ({ libelle, valeur, onSauver, long, lecture, placeholder }) {
  const commun = { className: `controle w-full ${long ? '!h-auto !leading-normal min-h-[3.5rem] py-2' : ''}`, defaultValue: valeur || '', disabled: lecture,
    placeholder, 'data-reponses': 'non', onBlur: e => e.target.value !== (valeur || '') && onSauver(e.target.value) };
  return <label className="flex flex-col gap-1 text-sm"><span className="text-second text-slate-600 font-semibold">{libelle}</span>
    {long ? <textarea {...commun} /> : <input {...commun} />}</label>;
}

export default function Microcertification({ projet, lecture }) {
  const [m, setM] = useState(null);
  const [vue, setVue] = useState(null);
  const [apercu, setApercu] = useState(null);
  const base = `/api/dossiers-fwb/projets/${projet.id}`;
  const lire = useCallback(() => appel(`${base}/micro`).then(x => { setM(x); setVue(v => v ?? (x.courante || 1)); }).catch(e => informer(`❌ ${e.message}`)), [base]);
  useEffect(() => { lire(); }, [lire, projet.dossiers?.length]);
  if (!m) return <p className="text-sm text-slate-400 p-4">Chargement…</p>;

  const sauver = (bloc, champ, valeur) => appel(`${base}/micro`, { method: 'PUT', body: JSON.stringify({ [bloc]: { [champ]: valeur } }) }).then(setM).catch(e => informer(`❌ ${e.message}`));
  const cocher = (cle, fait) => appel(`${base}/micro/coche`, { method: 'POST', body: JSON.stringify({ cle, fait }) }).then(setM).catch(e => informer(`❌ ${e.message}`));
  const D = m.donnees, A = D.volet_a || {}, B = D.volet_b || {}, C = D.volet_c || {}, E = D.europe || {}, ch = m.charge;
  const acquis = C.acquis?.length ? C.acquis : ['', '', ''];
  const sauverAcquis = liste => appel(`${base}/micro`, { method: 'PUT', body: JSON.stringify({ volet_c: { acquis: liste } }) }).then(setM).catch(e => informer(`❌ ${e.message}`));
  const reprendreAcquis = async () => {
    try {
      const ues = await appel(`${base}/micro/acquis`);
      const tous = ues.flatMap(u => u.acquis);
      if (!tous.length) return informer('Les dossiers retenus ne disent pas leurs acquis (Word pas encore lu, ou acquis absents).');
      if ((C.acquis || []).some(a => a.trim()) && !(await demander(`Remplacer les acquis déjà écrits par les ${tous.length} acquis des UE retenues ?`))) return;
      sauverAcquis(tous);
    } catch (e) { informer(`❌ ${e.message}`); }
  };
  const cahier = async () => { try { setApercu((await appel(`${base}/micro/cahier`)).html); } catch (e) { informer(`❌ ${e.message}`); } };
  const e = m.etapes.find(x => x.n === vue) || m.etapes[0];
  const manquants = m.europeens.filter(x => !x.ok);
  const L = lecture;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-9 gap-1">
        {m.etapes.map(x => (
          <button key={x.n} type="button" onClick={() => setVue(x.n)} title={x.titre}
            className={`text-left px-2 py-1.5 min-h-[3.4rem] text-[11px] font-bold leading-tight ${x.optionnelle ? 'border border-dashed' : 'text-white'} ${x.n === vue ? 'ring-2 ring-offset-1 ring-[#F9B619]' : ''}`}
            style={x.optionnelle ? { borderColor: PHASE_FOND[1], color: PHASE_FOND[1], opacity: x.complete ? .5 : 1 } : { background: PHASE_FOND[x.phase], opacity: x.complete ? .5 : 1 }}>
            {x.complete ? '✓ ' : ''}{x.n} · {x.titre}
            <span className="block font-semibold opacity-85 text-[10px]">{x.sans_objet ? 'sans objet' : `${x.faits}/${x.elements.length}`}</span>
          </button>))}
      </div>
      <div className="text-second text-slate-500">Phase {e.phase} — {m.phases[e.phase]}. On peut mener des étapes en parallèle ; la convention, la validation interne et l’avis de la cellule restent incontournables.</div>

      <div className="grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <div className="space-y-4">
          <div className="carte">
            <EnteteCarte icone={IconListCheck} titre={`Étape ${e.n} — ${e.titre}`} sous={`Qui ? ${e.qui}`}>
              {e.complete ? <PastilleEtat etat="reussi">franchie</PastilleEtat> : <PastilleEtat etat="surveiller">en cours</PastilleEtat>}
            </EnteteCarte>
            <div className="p-4 space-y-2">
              {e.optionnelle && <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={L} checked={e.sans_objet} onChange={ev => cocher('4.sans_objet', ev.target.checked)} />
                Sans objet : les UE retenues existent déjà</label>}
              {!e.sans_objet && e.elements.map(([k, lib]) => {
                const c = m.coches[`${e.n}.${k}`];
                return <label key={k} className="flex items-start gap-2 text-sm py-1 border-b border-slate-100">
                  <input type="checkbox" className="mt-0.5" disabled={L} checked={!!c} onChange={ev => cocher(`${e.n}.${k}`, ev.target.checked)} />
                  <span className="flex-1">{lib}{c && <span className="block text-second text-slate-500">par {c.par || '—'} le {date(c.le)}</span>}</span>
                </label>;
              })}
              <Encadre etat="disponible">Condition de passage — {e.condition}</Encadre>
            </div>
          </div>

          {e.n === 1 && <div className="carte"><EnteteCarte icone={IconFileText} titre="Volet A — La demande du partenaire" sous="À remplir par le partenaire, ou avec lui" />
            <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
              <Champ libelle="Intitulé officiel du partenaire" valeur={A.partenaire} lecture={L} onSauver={v => sauver('volet_a', 'partenaire', v)} />
              <Champ libelle="Domaine de services" valeur={A.domaine_services} lecture={L} onSauver={v => sauver('volet_a', 'domaine_services', v)} />
              <Champ libelle="Domaine de la formation demandée" valeur={A.domaine_formation} lecture={L} onSauver={v => sauver('volet_a', 'domaine_formation', v)} />
              <Champ libelle="Temps disponible pour la formation" valeur={A.temps} lecture={L} onSauver={v => sauver('volet_a', 'temps', v)} />
              <Champ libelle="Compétences à développer" long valeur={A.competences} lecture={L} onSauver={v => sauver('volet_a', 'competences', v)} />
              <Champ libelle="Dates souhaitées" valeur={A.dates} lecture={L} onSauver={v => sauver('volet_a', 'dates', v)} />
              <Champ libelle="Conditions particulières (horaire, lieu, mode…)" long valeur={A.conditions} lecture={L} onSauver={v => sauver('volet_a', 'conditions', v)} />
            </div></div>}

          {e.n === 2 && <div className="carte"><EnteteCarte icone={IconFileText} titre="Volet B — La réponse de l’établissement" sous="Les UE retenues sont celles du projet ; leurs périodes nourrissent la charge" />
            <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
              <Champ libelle="Finalités particulières de l’UE retenue" long valeur={B.finalites} lecture={L} onSauver={v => sauver('volet_b', 'finalites', v)} />
              <Champ libelle="Activités d’enseignement prévues" long valeur={B.activites} lecture={L} onSauver={v => sauver('volet_b', 'activites', v)} />
              <Champ libelle="Coût estimé de la formation" valeur={B.cout} lecture={L} onSauver={v => sauver('volet_b', 'cout', v)} />
            </div></div>}

          {e.n === 3 && <div className="carte"><EnteteCarte icone={IconFileText} titre="Volet C — Le cadre pédagogique commun" sous="Co-construit avec le partenaire ; ses acquis seront repris tels quels dans l’attestation et le Supplément Europass">
              {!L && <button className="bouton" onClick={reprendreAcquis}>Reprendre les acquis des UE</button>}
            </EnteteCarte>
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                <Champ libelle="Public visé" valeur={C.public} lecture={L} onSauver={v => sauver('volet_c', 'public', v)} />
                <Champ libelle="Niveau d’entrée recommandé" valeur={C.niveau_entree} lecture={L} onSauver={v => sauver('volet_c', 'niveau_entree', v)} />
                <Champ libelle="Prérequis formels" valeur={C.prerequis} lecture={L} onSauver={v => sauver('volet_c', 'prerequis', v)} />
                <Champ libelle="Nombre de places" valeur={C.places} lecture={L} onSauver={v => sauver('volet_c', 'places', v)} />
              </div>
              <div>
                <div className="intertitre">Acquis d’apprentissage attendus</div>
                <div className="space-y-2">{acquis.map((a, i) => (
                  <div key={`${i}-${acquis.length}`} className="flex gap-2 items-start">
                    <span className="text-second font-bold text-slate-500 w-16 pt-2">Acquis {i + 1}</span>
                    <textarea className="controle flex-1 !h-auto !leading-normal min-h-[2.4rem] py-2" data-reponses="non" disabled={L} defaultValue={a}
                      placeholder="Être capable de [verbe observable]…"
                      onBlur={ev => ev.target.value !== a && sauverAcquis(acquis.map((x, j) => (j === i ? ev.target.value : x)))} />
                    {!L && <button type="button" className="text-slate-400 hover:text-[var(--c-refuse)] pt-2" aria-label="Retirer cet acquis"
                      onClick={() => sauverAcquis(acquis.filter((_, j) => j !== i))}>✕</button>}
                  </div>))}
                </div>
                {!L && <button className="bouton mt-2" onClick={() => sauverAcquis([...acquis, ''])}>+ un acquis</button>}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-sm"><span className="text-second text-slate-600 font-semibold">Mode de participation</span>
                  <div className="segments">{[['presentiel', 'Présentiel'], ['distanciel', 'Distanciel'], ['hybride', 'Hybride']].map(([k, l]) => (
                    <button key={k} type="button" disabled={L} className={SEGMENT(C.mode === k)} onClick={() => sauver('volet_c', 'mode', k)}>{l}</button>))}</div></label>
                <Champ libelle="Type d’évaluation" valeur={C.type_evaluation} lecture={L} placeholder="Épreuve devant jury, examen écrit ou oral…" onSauver={v => sauver('volet_c', 'type_evaluation', v)} />
                <Champ libelle="Jury d’évaluation" valeur={C.jury} lecture={L} onSauver={v => sauver('volet_c', 'jury', v)} />
                <Champ libelle="Conditions de réussite" valeur={C.conditions_reussite} lecture={L} placeholder="Chaque acquis d’apprentissage doit être atteint." onSauver={v => sauver('volet_c', 'conditions_reussite', v)} />
                <Champ libelle="Financement" valeur={C.financement} lecture={L} onSauver={v => sauver('volet_c', 'financement', v)} />
                <Champ libelle="Assurance qualité" valeur={C.assurance_qualite} lecture={L} placeholder="Inspection FWB · Conseil des études" onSauver={v => sauver('volet_c', 'assurance_qualite', v)} />
              </div>
            </div></div>}

          {e.n === 8 && <div className="carte"><EnteteCarte icone={IconCertificate} titre="Ce que portera l’attestation et le Supplément Europass" sous="L’attestation par apprenant, le QR et l’envoi viennent avec la délivrance" />
            <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
              <Champ libelle="Intitulé officiel de la microcertification" valeur={E.intitule || projet.nom} lecture={L} onSauver={v => sauver('europe', 'intitule', v)} />
              <Champ libelle="Traduction de l’intitulé (Supplément)" valeur={E.intitule_en} lecture={L} onSauver={v => sauver('europe', 'intitule_en', v)} />
              <Champ libelle="Numéro de la microcertification" valeur={E.code_mc} lecture={L} placeholder="MC/XXX-XXX-V1" onSauver={v => sauver('europe', 'code_mc', v)} />
              <Champ libelle="Langue d’enseignement" valeur={E.langue || 'Français'} lecture={L} onSauver={v => sauver('europe', 'langue', v)} />
              <Champ libelle="Niveau CEC" valeur={E.niveau_cec} lecture={L} placeholder="1 à 8, ou « non positionné »" onSauver={v => sauver('europe', 'niveau_cec', v)} />
              <Champ libelle="Niveau CFC" valeur={E.niveau_cfc} lecture={L} onSauver={v => sauver('europe', 'niveau_cfc', v)} />
              <Champ libelle="Professions accessibles" long valeur={E.professions} lecture={L} onSauver={v => sauver('europe', 'professions', v)} />
              <Champ libelle="Accès au niveau suivant (empilabilité)" long valeur={E.empilabilite} lecture={L} placeholder="Autonome · intégrée à un parcours · capitalisable en vue de…" onSauver={v => sauver('europe', 'empilabilite', v)} />
            </div></div>}
        </div>

        <div className="space-y-4">
          <div className="carte"><EnteteCarte icone={IconFileText} titre="Le cahier des charges" sous="Annexe pédagogique de la convention" />
            <div className="p-4 space-y-2 text-sm">
              <p className="text-slate-600">Volets A, B et C, la charge de travail, les rôles et les signatures, au modèle du kit.</p>
              <button className="bouton bouton-sortir" onClick={cahier}><IconDownload size={15} /> Ouvrir le cahier des charges</button>
            </div></div>
          <div className="carte"><EnteteCarte icone={IconCalculator} titre="La charge de travail" sous="Annexe C du kit" />
            <div className="p-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <Champ libelle="Périodes" valeur={D.charge?.periodes ?? ''} lecture={L} placeholder={ch.periodes != null ? String(ch.periodes) : ''} onSauver={v => sauver('charge', 'periodes', v)} />
                <label className="flex flex-col gap-1"><span className="text-second text-slate-600 font-semibold">Coefficient</span>
                  <select className="controle" disabled={L} value={String(ch.coefficient)} onChange={ev => sauver('charge', 'coefficient', ev.target.value)}>
                    <option value="0.5">0,5 — pratique</option><option value="1">1 — mixte</option><option value="1.5">1,5 — travaux autonomes</option></select></label>
              </div>
              <div className="segments">{[['sup', 'Supérieur'], ['sec', 'Secondaire']].map(([k, l]) => (
                <button key={k} type="button" disabled={L} className={SEGMENT((D.charge?.niveau || 'sup') === k)} onClick={() => sauver('charge', 'niveau', k)}>{l}</button>))}</div>
              {ch.total != null ? <div className="space-y-1">
                <div className="flex justify-between"><span>Heures de contact</span><b>{virgule(ch.contact)} h</b></div>
                <div className="flex justify-between"><span>Travail autonome</span><b>{virgule(ch.autonome)} h</b></div>
                <div className="flex justify-between border-t pt-1"><span>Charge totale</span><b>{virgule(ch.total)} h</b></div>
                {ch.superieur ? <div className="flex justify-between text-base"><span>ECTS</span><b>{virgule(ch.ects)}</b></div>
                  : <div className="text-second text-slate-500">Secondaire : on indique le volume horaire global, sans ECTS.</div>}
                {ch.superieur && (ch.dans_cible
                  ? <PastilleEtat etat={ch.frequent ? 'reussi' : 'disponible'}>{ch.frequent ? 'dans la cible (2 à 4 crédits)' : 'au plus 9 crédits : conforme'}</PastilleEtat>
                  : <PastilleEtat etat="corriger">au-delà de 9 crédits : trop long pour une microcertification</PastilleEtat>)}
              </div> : <p className="text-slate-500">Ajoutez des UE au projet ou indiquez les périodes.</p>}
            </div></div>
          <div className="carte"><EnteteCarte icone={IconCertificate} titre="Les onze éléments européens" sous={manquants.length ? `${11 - manquants.length} sur 11 renseignés` : 'Tous renseignés'} />
            <div className="p-4 text-sm space-y-1">
              {m.europeens.map(x => <div key={x.n} className="flex gap-2"><span className={x.ok ? 'text-[var(--c-reussi)]' : 'text-[var(--c-attente)]'}>{x.ok ? '✓' : '•'}</span>
                <span className="flex-1">{x.n}. {x.nom}{x.note && <span className="text-slate-400"> — {x.note}</span>}</span></div>)}
              {manquants.length > 0 && <p className="text-second text-slate-500 pt-1">L’attestation ne se délivrera pas tant qu’un élément manque.</p>}
            </div></div>
        </div>
      </div>

      {apercu && <PreviewModal html={apercu} titre={`Cahier des charges — ${projet.nom}`} nomFichier={`Cahier des charges — ${projet.nom}.pdf`} envoiPossible={false} onClose={() => setApercu(null)} />}
    </div>
  );
}
