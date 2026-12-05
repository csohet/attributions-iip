// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import { useEffect, useRef, useState } from 'react';
import { IconAlertTriangle, IconCopy, IconSend } from '@tabler/icons-react';
import SchemaCapitalisation from '../components/SchemaCapitalisation.jsx';
import { BulleAide, MenuPoints, useEditionsEcran } from '../components/ui.jsx';
import { authHeaders } from '../lib/api.js';
import { demander, informer, saisir } from '../lib/dialogue.jsx';
import { svgImprimable } from '../lib/svgImprimable.js';
import { ouvrirApercu } from '../lib/apercu.js';

/**
 * Structure d'une section — schéma de capitalisation éditable.
 *
 * Les prérequis (ue_prerequis) sont la structure stable de la section. L'année
 * d'études dans laquelle chaque UE est placée relève de l'organisation et se
 * modifie ici, par section et par année scolaire.
 */
export default function StructureSection({ annee, sectionInitiale = '' }) {
  const [sections, setSections] = useState([]);
  // Ouvert depuis le laboratoire temporel, il montre la section qu'on y regarde.
  const [section, setSection] = useState(sectionInitiale);
  const [data, setData] = useState(null);
  const [message, setMessage] = useState(null);
  /* 3.5.986 — « Mise en route de la section » quitte le schéma : elle vit dans Préparer l'année (Charles, 4 décembre 2026 :
     « une chose, une seule place »). L'ajout d'une UE à une cohorte s'ouvre depuis « Plus ». */
  const [ajoutUE, setAjoutUE] = useState(false);
  /* LES COHORTES (3.1.280) : une section peut faire vivre plusieurs cohortes ; chacune a
     son schéma de l'année. La 1 est celle de toujours. */
  const [cohorte, setCohorte] = useState(1);
  const [uesSection, setUesSection] = useState([]);
  useEffect(() => { setCohorte(1); }, [section]);
  useEffect(() => {
    if (!section || !annee || cohorte < 2) return;
    // Les UE que la cohorte 1 porte : ce qu'on peut ajouter à une autre cohorte.
    fetch(`/api/capitalisation/structure?section=${encodeURIComponent(section)}&annee=${annee}`, { headers: authHeaders() })
      .then(r => r.json()).then(j => setUesSection(j.nodes || [])).catch(() => {});
  }, [section, annee, cohorte]);

  useEffect(() => {
    fetch('/api/ref/sections', { headers: authHeaders() })
      .then(r => r.json())
      .then(l => {
        if (!Array.isArray(l)) return;
        setSections(l);
        if (l.length && !section) setSection(l[0].code);
      })
      .catch(() => {});
    // eslint-disable-next-line
  }, []);

  const zoneSchema = useRef(null);
  async function imprimerSchema() {
    // Le plus grand dessin de la zone : le schéma lui-même, pas une icône.
    const svgs = [...(zoneSchema.current?.querySelectorAll('svg') || [])]
      .sort((a, b) => b.querySelectorAll('path, rect').length - a.querySelectorAll('path, rect').length);
    const svg = svgImprimable(svgs[0]);
    if (!svg) { await informer('Ouvrez d’abord le schéma de la section.'); return; }
    const rep = await fetch('/api/capitalisation/document', { method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ section, annee, svg }) });
    const j = await rep.json().catch(() => ({}));
    if (!rep.ok) { await informer(j.error || 'La pièce n’a pas pu être composée.'); return; }
    ouvrirApercu({ html: j.html, titre: `Schéma de capitalisation — ${section}`, nomFichier: j.nom,
      envoiPossible: false, astuceImpression: null, pdf: { orientation: 'paysage', marge_basse: 14 } });
  }

  async function charger() {
    if (!section || !annee) return;
    setData(null);
    const rep = await fetch(
      `/api/capitalisation/structure?section=${encodeURIComponent(section)}&annee=${annee}&cohorte=${cohorte}`,
      { headers: authHeaders() });
    setData(rep.ok ? await rep.json() : { nodes: [], edges: [], colonnes: [] });
  }
  useEffect(() => { charger(); /* eslint-disable-next-line */ }, [section, annee, cohorte]);

  async function changerNiveau(ueNum, niveau) {
    const rep = await fetch('/api/capitalisation/niveau', {
      method: 'PUT', headers: authHeaders(),
      body: JSON.stringify({ section, annee, ue_num: ueNum, niveau, cohorte }),
    });
    const j = await rep.json();
    if (!rep.ok) { setMessage({ type: 'err', texte: j.error || 'Erreur' }); return; }
    setMessage({ type: 'ok', texte: j.retiree ? `UE ${ueNum} retirée de la cohorte ${cohorte} cette année` : `UE ${ueNum} placée en ${j.niveau || 'niveau du référentiel'}` });
    await charger();
  }

  async function changerQuadri(ueNum, quadri) {
    const rep = await fetch('/api/capitalisation/niveau', {
      method: 'PUT', headers: authHeaders(),
      body: JSON.stringify({ section, annee, ue_num: ueNum, quadri, cohorte }),
    });
    const j = await rep.json();
    if (!rep.ok) { setMessage({ type: 'err', texte: j.error || 'Erreur' }); return; }
    setMessage({ type: 'ok', texte: `UE ${ueNum} prévue en ${j.quadri || 'quadrimestre du référentiel'} dans ${section}` });
    await charger();
  }

  async function nouvelleCohorte() {
    if (!(await demander({ titre: 'Nouvelle cohorte', message: `Une cohorte de plus pour ${section} : son propre schéma, année par année (rentrée décalée, transition, demi-promotion…). Elle naît copie du schéma de la cohorte 1 pour ${annee} : on retire ou on décale ensuite.`, confirmer: 'Créer' }))) return;
    const r0 = await fetch('/api/capitalisation/cohortes', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ section, annee, annee_entree: annee }) });
    const j = await r0.json();
    if (!r0.ok) { setMessage({ type: 'err', texte: j.error || 'Erreur' }); return; }
    setCohorte(j.numero);
  }
  async function renommerCohorte(c) {
    const v = await saisir({ titre: `Nommer la cohorte ${c.numero}`, message: 'Ex. : « Rentrée de septembre », « Transition BA2 », « Rentrée de janvier ».', valeur: c.nom });
    if (v == null) return;
    await fetch(`/api/capitalisation/cohortes/${c.numero}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ section, nom: v, rentree: c.rentree, annee_entree: c.annee_entree }) });
    await charger();
  }
  async function supprimerCohorte(c) {
    if (!(await demander({ titre: `Supprimer ${c.nom}`, message: 'Son schéma, toutes années confondues, disparaît. Les étudiants et les organisations ne sont pas touchés.', confirmer: 'Supprimer' }))) return;
    await fetch(`/api/capitalisation/cohortes/${c.numero}?section=${encodeURIComponent(section)}`, { method: 'DELETE', headers: authHeaders() });
    setCohorte(1);
  }
  async function ajouterUE(num) {
    if (!num) return;
    const r0 = await fetch('/api/capitalisation/cohorte-ue', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ section, annee, cohorte, ue_num: Number(num) }) });
    const j = await r0.json();
    if (!r0.ok) { setMessage({ type: 'err', texte: j.error || 'Erreur' }); return; }
    setAjoutUE(false);
    setMessage({ type: 'ok', texte: `UE ${num} ajoutée à la cohorte ${cohorte} en ${j.niveau} — glissez-la vers son bloc, choisissez son quadrimestre.` });
    await charger();
  }

  async function reprendreAnDernier() {
    const [a1, a2] = annee.split('-').map(Number);
    const source = `${a1 - 1}-${a2 - 1}`;
    if (!(await demander(`Reprendre les années d'études définies en ${source} pour la section ${section} ?`))) return;
    const rep = await fetch('/api/capitalisation/reprendre', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ section, annee, annee_source: source }),
    });
    const j = await rep.json();
    if (!rep.ok) { setMessage({ type: 'err', texte: j.error || 'Erreur' }); return; }
    setMessage({ type: 'ok', texte: `${j.reprises} affectation(s) reprise(s) de ${source}` });
    await charger();
  }

  /* 3.5.986 — Imprimer le schéma → Éditions (Charles, 4 décembre 2026 : « sortir, c'est Éditions »). Hors axe, le bouton reste. */
  const enRail = useEditionsEcran([{ cle: 'schema-capitalisation', label: 'Le schéma de capitalisation',
    description: section ? `${section} · ${annee} · PDF paysage` : 'PDF paysage', onClick: () => imprimerSchema() }]);
  const cohorteCourante = (data?.cohortes || []).find(c => c.numero === cohorte) || { numero: cohorte, nom: `Cohorte ${cohorte}` };

  return (
    <div className="p-5 space-y-4 max-w-none">
      <div className="flex items-center gap-2">
        <h2 className="titre-ecran mb-0">Schéma de capitalisation</h2>
        {/* 3.5.986 — sous-titre et note de bas de page → « ? » (Charles, 4 décembre 2026) */}
        <BulleAide titre="Le schéma de capitalisation">
          Structure de la section : les prérequis et l'année d'études de chaque UE, pour {annee}.
          Les liens de prérequis relèvent du référentiel : ils se modifient dans Configuration → Prérequis UE, et valent pour
          toutes les années. Ici ne se règle que l'année d'études de chaque UE, propre à la section et à l'année scolaire : la
          changer met à jour ce schéma, la grille de parcours et la proposition de PAE des étudiants. La mise en route d'une
          section se fait dans Organisation → Préparer l'année.
        </BulleAide>
      </div>

      {/* 3.5.986 — un message neutre, liseré d'état, plus d'aplat vert ou rouge (Charles, 4 décembre 2026) */}
      {message && (
        <div className="bloc-etat px-4 py-2.5 text-sm flex items-center justify-between" data-etat={message.type === 'ok' ? 'neutre' : 'corriger'}>
          <span>{message.texte}</span>
          <button onClick={() => setMessage(null)} className="ml-3 opacity-60">✕</button>
        </div>
      )}

      {/* 3.5.986 — une barre, une ligne : section · cohorte | Reprendre l'an dernier · Plus (Charles, 4 décembre 2026) */}
      <div className="flex gap-3 flex-nowrap items-center">
        <select value={section} onChange={e => setSection(e.target.value)} className="controle min-w-0">
          {sections.map(s => <option key={s.code} value={s.code}>{s.libelle || s.code}</option>)}
        </select>
        {/* Les cohortes de la section : chacune son schéma de l'année. */}
        <div className="segments" role="group" aria-label="Cohorte">
          {(data?.cohortes || [{ numero: 1, nom: 'Cohorte 1' }]).map(c => (
            <button key={c.numero} type="button" aria-pressed={cohorte === c.numero} onClick={() => setCohorte(c.numero)}
              onDoubleClick={() => renommerCohorte(c)} title="Double-clic pour la nommer"
              className={cohorte === c.numero ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}>{c.nom}</button>))}
        </div>
        <span className="flex-1" />
        {/* Reprendre l'an dernier ne vaut que pour la cohorte 1 : une autre cohorte avance d'un
            bloc d'une année sur l'autre, ce que la reprise ne sait pas encore faire. */}
        {cohorte === 1 && <button onClick={reprendreAnDernier} className="bouton bouton-fort controle inline-flex items-center gap-1.5 whitespace-nowrap">
          <IconCopy size={15} /> Reprendre l'an dernier
        </button>}
        {/* LA PIÈCE IMPRIMÉE (3.1.35) : le dessin de l'écran, flèches en couloirs comprises, habillé de l'enveloppe commune
            en A4 paysage. Dans l'axe, elle vit dans Éditions. */}
        {!enRail && <button onClick={imprimerSchema} disabled={!data?.nodes?.length}
          className="bouton bouton-sortir controle inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap">
          <IconSend size={15} /> Imprimer le schéma
        </button>}
        <MenuPoints libelle="Plus" items={[
          { label: '+ Nouvelle cohorte', onClick: nouvelleCohorte },
          { label: `Nommer ${cohorteCourante.nom}`, onClick: () => renommerCohorte(cohorteCourante) },
          { label: 'Ajouter une UE à cette cohorte…', onClick: () => setAjoutUE(true), cache: cohorte < 2 },
          { label: 'Supprimer la cohorte', destructif: true, onClick: () => supprimerCohorte(cohorteCourante), cache: cohorte < 2 },
        ]} />
      </div>

      {cohorte > 1 && ajoutUE && (
        <div className="flex items-center gap-2">
          <select value="" onChange={e => ajouterUE(e.target.value)} className="controle">
            <option value="">Choisir l'UE à ajouter à {cohorteCourante.nom}…</option>
            {uesSection.filter(u => !(data?.nodes || []).some(n => n.ue_num === u.ue_num)).map(u => <option key={u.ue_num} value={u.ue_num}>UE {u.ue_num} — {String(u.ue_nom || '').slice(0, 60)}</option>)}
          </select>
          <button type="button" className="bouton controle" onClick={() => setAjoutUE(false)}>Annuler</button>
        </div>
      )}

      {data?.alertes?.length > 0 && (
        <div className="bloc-etat etat-surveiller px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 mb-1.5">
            <IconAlertTriangle size={15} /> Incohérences de progression
          </div>
          <ul className="space-y-1">
            {data.alertes.map((a, i) => (
              <li key={i} className="text-second text-amber-800">{a.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div ref={zoneSchema}>
      <SchemaCapitalisation
        data={data}
        mode="structure"
        onNiveau={changerNiveau}
        onQuadri={changerQuadri}
        libelleRetour={cohorte > 1 ? 'Retirer de la cohorte' : undefined}
        titre={`Structure — ${section}${cohorte > 1 ? ` · ${cohorteCourante.nom}` : ''}`}
      />
      </div>
    </div>
  );
}
