// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * Configuration → Échanges → Dossiers pédagogiques (FWB) : la base des dossiers du supérieur relevée sur le site du
 * CPEONS, et en seconde source les dossiers déjà importés dans Lucie — nos codes face aux deux, la recherche (code, intitulé, texte du Word), la fiche d'un dossier et
 * « Importer dans Lucie », qui ouvre l'import des dossiers avec le Word déjà posé.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconLibrary, IconSearch, IconRefresh, IconDownload, IconExternalLink, IconFileImport, IconChevronLeft, IconChevronRight, IconFileDescription } from '@tabler/icons-react';
import { ouvrirOngletAttente } from '../lib/ongletAttente.js';
import { authHeaders, getAnnee, api } from '../lib/api.js';
import { passeRole } from '../lib/droits.js';
import { informer } from '../lib/dialogue.jsx';
import { EnteteCarte, Tableau, TableauEntete, Th, Td, Tr, PastilleEtat, Encadre, TuileEtat, Fenetre, OutilFenetre } from './ui.jsx';
import { DPImportModal } from '../pages/Referentiels.jsx';
import EditeurRubrique from './EditeurRubrique.jsx';
import './campus.css';
import { MoteurProjet, MesProjets, Reseau } from './MoteurDossiers.jsx';
import { rubriquesDuDossier, decouperProgramme } from '../lib/texteDossier.js';

const appel = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
const date = d => (d && d < '2100' ? d.slice(0, 10).split('-').reverse().join('/') : '—');
const nombre = n => (n == null ? '—' : Number(n).toLocaleString('fr-BE'));

async function telechargerWord(id) {
  const r = await fetch(`/api/dossiers-fwb/${id}/fichier`, { headers: authHeaders() });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
  const nom = decodeURIComponent((/filename\*=UTF-8''([^;]+)/.exec(r.headers.get('Content-Disposition') || '') || [])[1] || `dossier-${id}.docx`);
  return new File([await r.blob()], nom, { type: r.headers.get('Content-Type') || 'application/octet-stream' });
}

/** La fiche Campus d'un dossier (PDF du serveur), ouverte dans un onglet préparé d'avance (sinon Safari bloque la fenêtre). */
async function ficheCampus(id) {
  const onglet = ouvrirOngletAttente('La fiche du dossier se compose…');
  try {
    const r = await fetch(`/api/dossiers-fwb/${id}/fiche`, { headers: authHeaders() });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
    const url = URL.createObjectURL(await r.blob());
    if (onglet) onglet.location.href = url; else window.open(url, '_blank');
  } catch (e) { onglet?.close(); informer(`❌ ${e.message}`); }
}

function Mention({ d }) {
  if (d.disparu_le) return <PastilleEtat etat="corriger" title={`Plus sur le site depuis le ${date(d.disparu_le)}`}>retiré du site</PastilleEtat>;
  if (d.archive_source) return <PastilleEtat etat="indisponible" title="Mention de la source — elle ne dit pas que le dossier n'est plus organisé">archivé</PastilleEtat>;
  return null;
}


/* LE DOSSIER LU COMME DANS LUCIE. Un dossier d'unité passe par l'analyseur de l'import (ses rubriques « ## ») : il se lit
 * dans les mêmes blocs que l'étape 0 d'une unité — finalités, capacités préalables, acquis, degré de maîtrise, puis le
 * programme cours par cours. Un dossier que l'analyseur ne range pas (une section, un vieux modèle) se coupe aux titres
 * numérotés de premier niveau de son Word (« 1. Finalités de la section ») ; les sous-titres (« 1.1. ») y deviennent des
 * intertitres. */
function partiesDuTexte(texte) {
  const parties = []; let cur = null; const avant = [];
  for (const l of String(texte || '').split('\n')) {
    // Un titre commence par une lettre, et un titre de partie suit le précédent (1, 2, 3…) : « 16 p – 1 ECTS » n'en est pas un.
    const m = l.length < 160 && l.match(/^(\d+(?:\.\d+)*)\.?\s+(\p{L}.*)$/u);
    if (m && m[1].split('.').length === 1 && Number(m[1]) === parties.length + 1) {
      cur = { titre: `${m[1]}. ${m[2]}`, lignes: [] }; parties.push(cur); continue;
    }
    const ligne = m ? `### ${l}` : l;
    (cur ? cur.lignes : avant).push(ligne);
  }
  return { avant: avant.join('\n'), parties: parties.map(p => ({ titre: p.titre, texte: p.lignes.join('\n') })) };
}

/* LE WORD MIS EN PAGE, COUPÉ À SES PARTIES. Une partie s'ouvre sur l'intitulé réglementaire d'un dossier, en capitales
 * (« FINALITÉS DE L'UNITÉ », « CAPACITÉS PRÉALABLES REQUISES », « HORAIRE MINIMUM »…), ou sur le numéro qui suit la partie
 * précédente (« 2. … ») — qu'il soit un titre, un simple paragraphe ou un élément de liste numérotée de Word (dont la conversion
 * perd le numéro). Les sous-titres en liste numérotée deviennent des intertitres. Ce qui précède la première partie est
 * l'en-tête du ministère. */
const INTITULES_DP = /^(FINALIT|CAPACIT[ÉE]S?\s+PR[ÉE]ALABLE|ACQUIS\s+D|PROGRAMME\b|CHARG[ÉE]S?\s+DE\s+COURS|CONSTITUTION\s+DES\s+GROUPES|HORAIRE\s+MINIMUM|UNIT[ÉE]S\s+D.ENSEIGNEMENT\s+CONSTITUTIVES|MODALIT[ÉE]S\s+DE\s+CAPITALISATION|TITRE\s+D[ÉE]LIVR|STRUCTURE\s+DE\s+LA\s+SECTION|[ÉE]PREUVE\s+INT[ÉE]GR)/;
const texteDe = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const enCapitales = t => /\p{L}/u.test(t) && t === t.toUpperCase();

// Une liste numérotée qui ne porte que des titres (éléments courts, en capitales ou en gras) se déplie en titres.
function deplierListes(doc, racine, profondeur = 0) {
  for (const el of [...racine.children]) {
    if (!/^(OL|UL)$/.test(el.tagName)) continue;
    const items = [...el.children].filter(li => li.tagName === 'LI');
    const propre = li => texteDe([...li.childNodes].filter(n => !/^(OL|UL)$/.test(n.tagName || '')).reduce((d, n) => (d.append(n.cloneNode(true)), d), doc.createElement('div')));
    const titres = items.length && items.every(li => {
      const t = propre(li);
      return !t || (t.length < 120 && (enCapitales(t) || li.querySelector(':scope > strong, :scope > b, :scope > p > strong')));
    });
    if (!titres) continue;
    const frag = doc.createDocumentFragment();
    for (const li of items) {
      const t = propre(li);
      if (t) { const h = doc.createElement(profondeur ? 'h4' : 'h3'); h.textContent = t; frag.append(h); }
      const sous = doc.createElement('div');
      for (const n of [...li.childNodes]) if (/^(OL|UL)$/.test(n.tagName || '')) sous.append(n);
      deplierListes(doc, sous, profondeur + 1);
      frag.append(...sous.childNodes);
    }
    el.replaceWith(frag);
  }
}

function partiesDuHtml(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const racine = doc.body.firstChild;
  deplierListes(doc, racine);
  const entete = []; const parties = []; let cur = null;
  for (const el of [...racine.children]) {
    const t = texteDe(el);
    const num = /^(\d+)\.?\s+(\p{L}.*)$/u.exec(t);
    const sansNum = num ? num[2] : t;
    const court = /^(H[1-4]|P)$/.test(el.tagName) && t.length < 120;
    const titre = court && ((num && Number(num[1]) === parties.length + 1)
      || (enCapitales(sansNum) && INTITULES_DP.test(sansNum.normalize('NFC')) && !(cur && INTITULES_DP.exec(cur.nom)?.[0] === INTITULES_DP.exec(sansNum)?.[0])));
    if (titre) { cur = { nom: sansNum, titre: `${parties.length + 1}. ${sansNum}`, corps: [] }; parties.push(cur); continue; }
    (cur ? cur.corps : entete).push(el.outerHTML);
  }
  if (!parties.length) {
    // Aucune rubrique reconnue : la page de garde (ministère, intitulé, code, approbation) va quand même dans l'en-tête replié ;
    // elle se termine à la dernière de ses mentions types parmi les premières lignes.
    const els = [...racine.children];
    let fin = -1;
    els.slice(0, 30).forEach((el, i) => { if (/approbation|avis conforme|document de r[ée]f[ée]rence|^code\b|enseignement (sup[ée]rieur|secondaire)/i.test(texteDe(el))) fin = i; });
    const vus = new Set(els.slice(0, fin + 1).map(el => texteDe(el).toUpperCase()));
    while (fin + 1 < els.length && vus.has(texteDe(els[fin + 1]).toUpperCase())) fin++;
    return { entete: els.slice(0, fin + 1).map(el => el.outerHTML).join(''), parties: [{ titre: 'Le dossier', html: els.slice(fin + 1).map(el => el.outerHTML).join('') }] };
  }
  return { entete: entete.join(''), parties: parties.map(p => ({ titre: p.titre, html: p.corps.join('') })) };
}

/* L'état d'un de nos codes dans OpenUe : présent, une autre version y est la dernière, ou absent ; la fiche s'ouvre à part. */
function OpenUeCase({ o, code }) {
  if (!o) return <span className="text-slate-400">non vérifié</span>;
  const lien = o.lien ? (t => <a href={o.lien} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{t}</a>) : (t => t);
  if (o.existe && (!o.derniere || o.derniere === code)) return lien(<PastilleEtat etat="reussi">trouvé</PastilleEtat>);
  if (o.derniere) {
    const v = c => Number(/(\d+)$/.exec(c)?.[1] || 0);
    const plusRecente = v(o.derniere) > v(code);
    return lien(<span title={plusRecente ? 'OpenUe connaît une version plus récente que la nôtre' : 'OpenUe n’a qu’une version plus ancienne que la nôtre'}>
      <PastilleEtat etat={plusRecente ? 'surveiller' : 'indisponible'}>{plusRecente ? `plus récente : ${o.derniere}` : `${o.derniere} seulement`}</PastilleEtat></span>);
  }
  return <PastilleEtat etat="indisponible">absent</PastilleEtat>;
}

const ANGLES = ['--cp-orange', '--cp-vert', '--cp-bleu', '--cp-violet', '--cp-ciel', '--cp-rouge'];
function PartieHtml({ titre, html, rang = 0 }) {
  const vide = !String(html).replace(/<[^>]+>/g, '').trim();
  return (
    <section className="carte dossier-cpeons-partie" style={{ '--cp-angle': `var(${ANGLES[rang % ANGLES.length]})` }}>
      <h3 className="dossier-cpeons-titre">{titre}</h3>
      {vide ? <p className="campus-note">—</p> : <div className="texte-corpus dossier-cpeons-corps" dangerouslySetInnerHTML={{ __html: html }} />}
    </section>
  );
}

function DossierEnRubriques({ d }) {
  if (d.html) {
    const { entete, parties } = partiesDuHtml(d.html);
    return <div className="campus campus-police dossier-cpeons">
      {entete.replace(/<[^>]+>/g, '').trim() && <details className="dossier-cpeons-entete">
        <summary className="campus-etq cursor-pointer">En-tête du dossier — ministère, intitulé, approbation</summary>
        <div className="dossier-cpeons-garde">{[...new Set(entete.replace(/<\/(h\d|p|li|div|td)>/gi, '\n').replace(/<[^>]+>/g, '').split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean))].map((l, i) => <div key={i}>{l}</div>)}</div>
      </details>}
      {parties.map((p, i) => <PartieHtml key={i} rang={i} titre={p.titre} html={p.html} />)}
    </div>;
  }
  const det = String(d.analyse?.ue?.ue_det || '').trim();
  const noms = (d.analyse?.cours || []).map(c => c.nom).filter(Boolean);
  if (d.type === 'ue' && det) {
    const R = rubriquesDuDossier(det, noms);
    const P = decouperProgramme(R['Programme'] || '', noms);
    const bloc = (k, titre) => (R[k] ? <EditeurRubrique key={k} titre={titre} texte={R[k]} lecture /> : null);
    return <div>
      {bloc('Finalités', '1. Finalités de l’unité')}
      {bloc('Capacités préalables', '2. Capacités préalables requises')}
      {bloc("Acquis d'apprentissage", '3. Acquis d’apprentissage')}
      {bloc('Degré de maîtrise', 'Degré de maîtrise')}
      {(P.preambule || P.cours.some(c => c.texte)) && <div className="intertitre mt-3">4. Programme — par activité d’enseignement</div>}
      {P.preambule && <EditeurRubrique titre="Introduction commune à tous les cours" texte={P.preambule} lecture />}
      {P.cours.filter(c => c.texte).map(c => <EditeurRubrique key={c.nom} titre={c.nom} texte={c.texte} lecture />)}
      {bloc('Constitution des groupes', 'Constitution des groupes')}
      {bloc('Chargés de cours', 'Chargés de cours')}
    </div>;
  }
  const { avant, parties } = partiesDuTexte(d.texte);
  if (!parties.length) return <EditeurRubrique titre="Le dossier" texte={d.texte} lecture />;
  return <div>
    {avant.trim() && <EditeurRubrique titre="En-tête du dossier" texte={avant} lecture />}
    {parties.map((p, i) => <EditeurRubrique key={i} titre={p.titre} texte={p.texte} lecture />)}
  </div>;
}

/* LE DOSSIER IMPORTÉ DANS LUCIE, MIS EN PAGE COMME CEUX DE LA BASE : une partie numérotée par rubrique (habillage Campus),
   les « ### » en intertitres, les lignes « - » en listes, le reste en paragraphes. */
const echapper = t => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function texteEnHtml(texte) {
  const out = []; let liste = null;
  const fermer = () => { if (liste) { out.push(`<ul>${liste.join('')}</ul>`); liste = null; } };
  for (const brute of String(texte || '').split('\n')) {
    const l = brute.trim();
    if (!l) { fermer(); continue; }
    const h = /^#{3,4}\s+(.*)$/.exec(l);
    if (h) { fermer(); out.push(`<h4>${echapper(h[1])}</h4>`); continue; }
    const li = /^[-–—•*]\s+(.*)$/.exec(l);
    if (li) { (liste ||= []).push(`<li>${echapper(li[1])}</li>`); continue; }
    fermer(); out.push(`<p>${echapper(l)}</p>`);
  }
  fermer();
  return out.join('');
}
const ORDRE_RUBRIQUES = [['Finalités', 'Finalités de l’unité d’enseignement'], ['Capacités préalables', 'Capacités préalables requises'],
  ["Acquis d'apprentissage", 'Acquis d’apprentissage'], ['Degré de maîtrise', 'Degré de maîtrise'], ['Programme', 'Programme'],
  ['Constitution des groupes', 'Constitution des groupes ou regroupement'], ['Chargés de cours', 'Chargé(s) de cours']];
function DossierLucie({ texte }) {
  const R = rubriquesDuDossier(texte, []);
  const connues = ORDRE_RUBRIQUES.filter(([k]) => String(R[k] || '').trim());
  const autres = Object.keys(R).filter(k => !ORDRE_RUBRIQUES.some(([c]) => c === k) && String(R[k] || '').trim());
  const parties = [...connues.map(([k, t]) => ({ titre: t, texte: R[k] })), ...autres.map(k => ({ titre: k, texte: R[k] }))];
  if (!parties.length) parties.push({ titre: 'Le dossier', texte });
  return <div className="campus campus-police dossier-cpeons">
    {parties.map((p, i) => <PartieHtml key={i} rang={i} titre={`${i + 1}. ${p.titre}`} html={texteEnHtml(p.texte)} />)}
  </div>;
}

/* LES MOTS-CLÉS D'UN DOSSIER : des pastilles ; un clic cherche les dossiers qui portent le même mot-clé. */
export function MotsCles({ mots = [], max = 99, onCle, className = '' }) {
  if (!mots?.length) return null;
  return (
    <span className={`inline-flex flex-wrap gap-1 ${className}`}>
      {mots.slice(0, max).map(m => (
        <button key={m} type="button" title={`Les dossiers qui portent « ${m} »`} onClick={e => { e.stopPropagation(); onCle?.(m); }}
          className="text-mention px-1.5 py-px border border-slate-300 text-slate-600 hover:border-iip-blue hover:text-iip-blue">{m}</button>))}
      {mots.length > max && <span className="text-mention text-slate-400">+{mots.length - max}</span>}
    </span>);
}

/* ── LA FICHE D'UN DOSSIER ─────────────────────────────────────────────── */
export function FicheDossier({ id, onOuvrir, onFermer, onImporter, onCle }) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState('');
  // Un dossier de Lucie (seconde source) s'ouvre par « lucie:<ue>:<année> ».
  const deLucie = String(id).startsWith('lucie:');
  useEffect(() => {
    setD(null);
    const url = deLucie ? `/api/dossiers-fwb/lucie/${String(id).split(':').slice(1).join('/')}` : `/api/dossiers-fwb/${id}`;
    appel(url).then(setD).catch(e => setErreur(e.message));
  }, [id, deLucie]);
  const telecharger = async () => {
    try {
      const f = await telechargerWord(id);
      const url = URL.createObjectURL(f);
      const a = Object.assign(document.createElement('a'), { href: url, download: f.name });
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { informer(`❌ ${e.message}`); }
  };
  const cours = d?.analyse?.cours || [];
  const acquis = d?.analyse?.acquis || [];
  return (
    <Fenetre icone={IconLibrary} large="grande" onFermer={onFermer}
      titre={d ? `${d.code} — ${d.libelle || ''}` : 'Dossier pédagogique'}
      sous={d ? (deLucie ? `Dans Lucie — UE ${d.ue_num}, ${d.annee}${d.section ? ` · ${d.section}` : ''}`
        : `${d.type === 'section' ? 'Section' : 'Unité d’enseignement'} · niveau ${d.niveau || '—'}${d.reseau ? ` · ${d.reseau}` : ''}`) : null}
      outils={d && !deLucie && <>
        {d.fichier_nom && <OutilFenetre Icone={IconDownload} titre={`Télécharger ${d.fichier_nom}`} onClick={telecharger} />}
        {d.fichier_nom && d.type === 'ue' && passeRole('admin', 'editeur') &&
          <OutilFenetre Icone={IconFileImport} titre="Importer dans Lucie (import des dossiers pédagogiques)" onClick={() => onImporter(id)} />}
        <OutilFenetre Icone={IconFileDescription} titre="La fiche Campus (PDF) : le dossier avec notre analyse" onClick={() => ficheCampus(id)} />
        <OutilFenetre Icone={IconExternalLink} titre="Ouvrir la fiche d’origine" href={d.lien_site} />
      </>}>
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}
      {!d && !erreur && <div className="p-6 text-center text-slate-400">Lecture du dossier…</div>}
      {d && <div className="space-y-5">
        {deLucie ? <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <span><span className="text-slate-500">Périodes étudiant</span> {nombre(d.per_eleves)}</span>
          <span><span className="text-slate-500">ECTS</span> {nombre(d.ects)}</span>
          {!d.texte_lucie && <PastilleEtat etat="surveiller">pas de dossier importé</PastilleEtat>}
        </div> : <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <span><span className="text-slate-500">Approuvé le</span> {date(d.date_approbation)}</span>
          <span><span className="text-slate-500">Clôturé le</span> {date(d.date_cloture)}</span>
          <span><span className="text-slate-500">Périodes élèves</span> {nombre(d.per_eleves)}</span>
          <span><span className="text-slate-500">Périodes professeur</span> {nombre(d.per_prof)}</span>
          <Mention d={d} />
        </div>}
        {d.fond?.synthese && <div className="carte-plate border-l-4 pl-4 py-3 pr-3" style={{ borderLeftColor: 'var(--c-disponible)' }}>
          <div className="text-second text-slate-500 mb-1">En bref — ce que l’on sait faire au terme de ce dossier</div>
          <p className="text-sm leading-relaxed">{d.fond.synthese}</p></div>}
        {d.mots_cles?.length > 0 && <div className="flex items-baseline gap-2"><span className="text-second text-slate-500 flex-none w-28">Mots-clés</span>
          <MotsCles mots={d.mots_cles} onCle={onCle} /></div>}
        {d.fond?.metiers?.length > 0 && <div className="flex items-baseline gap-2"><span className="text-second text-slate-500 flex-none w-28">Métiers (ESCO)</span>
          <MotsCles mots={d.fond.metiers.map(x => x.libelle)} onCle={onCle} /></div>}
        {d.fond?.competences?.length > 0 && <div className="flex items-baseline gap-2"><span className="text-second text-slate-500 flex-none w-28">Compétences (ESCO)</span>
          <MotsCles mots={d.fond.competences.map(x => x.libelle)} onCle={onCle} /></div>}
        {d.fond?.proches?.length > 0 && <div className="flex items-baseline gap-2"><span className="text-second text-slate-500 flex-none w-28">Dossiers proches</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{d.fond.proches.map(x => (
            <button key={x.id} type="button" className="text-left hover:underline text-iip-blue" onClick={() => onOuvrir?.(x.id)}>{x.code} — {x.libelle}</button>))}</span></div>}
        {d.erreur && <Encadre etat="surveiller" titre="Le Word n’a pas pu être lu entièrement">{d.erreur}</Encadre>}
        {!d.detail_le && <Encadre etat="disponible">Le site d’origine n’a pas répondu : la fiche et le Word de ce dossier seront lus au prochain passage.</Encadre>}

        {d.chez_nous?.length > 0 && <div>
          <h3 className="intertitre">Chez nous</h3>
          <ul className="text-sm space-y-1">{d.chez_nous.map(c => (
            <li key={`${c.type}${c.code}${c.ue_num || ''}`}>
              {c.type === 'section' ? `Section ${c.section}` : `UE ${c.ue_num} — ${c.libelle || ''} (${c.section || '—'})`}
              {' · '}<span className={c.code === d.code_norm ? '' : 'text-[var(--c-attente)]'}>{c.code}{c.code === d.code_norm ? '' : ' : une autre version'}</span>
            </li>))}</ul>
        </div>}

        {d.versions?.length > 0 && <div>
          <h3 className="intertitre">{deLucie ? 'Dans la base des dossiers' : 'Autres versions'}</h3>
          <div className="flex flex-wrap gap-2">{d.versions.map(v => (
            <button key={v.id} className="bouton" onClick={() => onOuvrir(v.id)}>{v.code} · {date(v.date_approbation)}</button>))}</div>
        </div>}

        {d.liens?.length > 0 && <div>
          <h3 className="intertitre">{d.type === 'section' ? `Ses unités d’enseignement (${d.liens.length})` : 'Les sections qui la portent'}</h3>
          <Tableau dense><TableauEntete><Th>Code</Th><Th>Intitulé</Th></TableauEntete>
            <tbody>{d.liens.map(l => (
              <Tr key={l.code} className={l.id ? 'cursor-pointer' : ''} onClick={() => l.id && onOuvrir(l.id)}>
                <Td className="whitespace-nowrap">{l.code}</Td><Td>{l.libelle || <span className="text-slate-400">pas dans la base</span>}</Td>
              </Tr>))}</tbody>
          </Tableau>
        </div>}

        {cours.length > 0 && <div>
          <h3 className="intertitre">Les cours du dossier</h3>
          <Tableau dense><TableauEntete><Th>Cours</Th><Th>Classement</Th><Th>Code U</Th><Th align="droite">Périodes</Th></TableauEntete>
            <tbody>{cours.map((c, i) => (
              <Tr key={i}><Td>{c.nom}</Td><Td>{c.classement}</Td><Td>{c.codeU}</Td><Td align="droite">{nombre(c.periodes)}</Td></Tr>))}</tbody>
          </Tableau>
        </div>}

        {acquis.length > 0 && <div>
          <h3 className="intertitre">Les acquis d’apprentissage</h3>
          <ol className="list-decimal pl-5 text-sm space-y-1 whitespace-pre-line">{acquis.map((a, i) => <li key={i}>{a.description}</li>)}</ol>
        </div>}

        {d.texte_lucie && <div>
          <h3 className="intertitre">Le dossier pédagogique{deLucie ? '' : ' importé dans Lucie'}</h3>
          <DossierLucie texte={d.texte_lucie} />
        </div>}
        {!deLucie && d.texte && <div>
          <h3 className="intertitre">Le dossier pédagogique</h3>
          <DossierEnRubriques d={d} />
        </div>}
        {!deLucie && d.detail_le && !d.texte && <Encadre etat="surveiller">
          {d.fichier_nom ? 'Le Word de ce dossier n’a pas pu être lu : téléchargez-le depuis la barre de la fenêtre.' : 'La source ne publie pas de Word pour ce dossier.'}
        </Encadre>}
      </div>}
    </Fenetre>
  );
}

/* ── L'ÉCRAN ───────────────────────────────────────────────────────────── */
export default function DossiersFwb() {
  const [bilan, setBilan] = useState(null);
  const [liste, setListe] = useState({ total: 0, lignes: [] });
  const [filtre, setFiltre] = useState({ q: '', type: '', plein: false, nos: false, cle: '', page: 0 });
  const [ouvert, setOuvert] = useState(null);
  const [importer, setImporter] = useState(null);   // { fichiers, sections }
  const [erreur, setErreur] = useState('');
  const [face, setFace] = useState('catalogue');      // catalogue | projet | projets
  const [projet, setProjet] = useState(null);         // le projet ouvert dans « Mes projets »
  const [depart, setDepart] = useState(null);         // une recherche relancée depuis un projet
  const direction = passeRole('admin');
  const minuterie = useRef(null);

  const lireBilan = useCallback(() => appel('/api/dossiers-fwb/bilan').then(setBilan).catch(e => setErreur(e.message)), []);
  useEffect(() => { lireBilan(); }, [lireBilan]);
  // Pendant un relevé, le bilan se relit toutes les 10 s.
  useEffect(() => {
    clearInterval(minuterie.current);
    if (bilan?.en_cours) minuterie.current = setInterval(lireBilan, 10_000);
    return () => clearInterval(minuterie.current);
  }, [bilan?.en_cours, lireBilan]);

  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams({ q: filtre.q, type: filtre.type, page: filtre.page, plein: filtre.plein ? 1 : 0, nos: filtre.nos ? 1 : 0, cle: filtre.cle });
      appel(`/api/dossiers-fwb?${p}`).then(setListe).catch(e => setErreur(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [filtre]);

  const relever = async () => {
    try { await appel('/api/dossiers-fwb/relever', { method: 'POST' }); await lireBilan(); informer('Le relevé est lancé : la liste prend quelques minutes, puis toutes les fiches et leurs Word, une par seconde.'); }
    catch (e) { informer(`❌ ${e.message}`); }
  };
  const verifierOpenUe = async () => {
    try { await appel('/api/dossiers-fwb/openue/relever', { method: 'POST' }); await lireBilan(); informer('La vérification sur OpenUe est lancée : environ une seconde et demie par code. Relisez l’écran dans quelques minutes.'); }
    catch (e) { informer(`❌ ${e.message}`); }
  };
  const exporterNos = async () => {
    try {
      const r = await fetch('/api/dossiers-fwb/export-lucie', { headers: authHeaders() });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = Object.assign(document.createElement('a'), { href: url, download: `dossiers-pedagogiques-iip-${new Date().toISOString().slice(0, 10)}.json` });
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { informer(`❌ ${e.message}`); }
  };
  const lancerImport = async id => {
    try {
      const [f, sections] = await Promise.all([telechargerWord(id), api.sections()]);
      setOuvert(null); setImporter({ fichiers: [f], sections: Array.isArray(sections) ? sections : [] });
    } catch (e) { informer(`❌ ${e.message}`); }
  };
  const regler = (k, v) => setFiltre(f => ({ ...f, [k]: v, page: k === 'page' ? v : 0 }));
  // Un mot-clé cliqué, où qu'il soit : le catalogue, filtré sur les dossiers qui le portent.
  const chercherCle = m => { setOuvert(null); setFace('catalogue'); setFiltre(f => ({ ...f, cle: m, q: '', page: 0 })); };
  const pages = Math.max(1, Math.ceil(liste.total / 50));
  const der = bilan?.releves?.find(r => r.nature === 'liste');

  const fiche = <>
    {ouvert && <FicheDossier id={ouvert} onOuvrir={setOuvert} onFermer={() => setOuvert(null)} onImporter={lancerImport} onCle={chercherCle} />}
    {importer && <DPImportModal annee={getAnnee()} sections={importer.sections} fichiersInitiaux={importer.fichiers}
      onClose={() => setImporter(null)} onSaved={() => setImporter(null)} />}
  </>;
  const onglets = (
    <div className="flex gap-1 border-b border-slate-200">
      {[['catalogue', 'Le catalogue'], ['projet', 'Chercher pour un projet'], ['projets', 'Mes projets']].map(([k, l]) => (
        <button key={k} type="button" className={`onglet-page ${face === k ? 'onglet-page-actif' : ''}`} onClick={() => setFace(k)}>{l}</button>))}
    </div>);
  if (face !== 'catalogue') return (
    <div className="space-y-5">
      {onglets}
      <div className={face === 'projet' ? '' : 'hidden'}>
        <MoteurProjet onOuvrir={setOuvert} depart={depart} onProjetGarde={id => setProjet(id)} MotsCles={MotsCles} />
      </div>
      {face === 'projets' && <MesProjets onOuvrir={setOuvert} choisi={projet} onChoisir={setProjet}
        onRelancer={p => { setDepart({ description: p.description, mots_cles: p.mots_cles, t: Date.now() }); setFace('projet'); }} />}
      {fiche}
    </div>);

  return (
    <div className="space-y-5">
      {onglets}
      {erreur && <Encadre etat="corriger">{erreur}</Encadre>}

      <div className="carte">
        <EnteteCarte icone={IconLibrary} titre="Les dossiers pédagogiques du supérieur"
          sous={der ? `Relevés chaque semaine — liste relue le ${date(der.debut)}` : 'Pas encore relevés'}>
          {direction && <button className="bouton" onClick={exporterNos} title="Nos dossiers pédagogiques en un fichier, pour en écrire les mots-clés">
            <IconDownload size={15} /> Exporter nos dossiers</button>}
          {direction && <button className="bouton" onClick={relever} disabled={bilan?.en_cours}>
            <IconRefresh size={15} /> {bilan?.en_cours ? 'Relevé en cours…' : 'Relever maintenant'}
          </button>}
        </EnteteCarte>
        {bilan && <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <TuileEtat etat="fort" valeur={nombre(bilan.total)} libelle="dossiers au catalogue"
              precision={`${nombre(bilan.sections)} sections, ${nombre(bilan.ues)} unités`} />
            <TuileEtat etat="reussi" valeur={nombre(bilan.analyses)} libelle="Word lus"
              precision={`${nombre(bilan.avec_fichier)} fichiers relevés`} />
            <TuileEtat etat={bilan.a_relire ? 'disponible' : 'reussi'} valeur={nombre(bilan.a_relire)} libelle="fiches à relire"
              precision={bilan.en_cours ? 'une par seconde, avec son Word' : 'lues par « Relever maintenant », ou à l’ouverture'} />
            <TuileEtat etat={bilan.erreurs ? 'surveiller' : 'neutre'} valeur={nombre(bilan.erreurs)} libelle="Word illisibles"
              precision="à télécharger depuis leur fiche" />
          </div>
          {bilan.plus_recent && <Encadre etat="surveiller" titre={`Le dossier le plus récent du site date du ${date(bilan.plus_recent)}`}>
            La source ne publie plus de nouveau dossier depuis : un dossier approuvé après cette date n’est pas dans la base.
            « Archivé » est une mention de la source, pas une règle : des dossiers que nous organisons y sont marqués archivés.
          </Encadre>}
          {bilan.en_cours && <Encadre etat="disponible" titre="Le relevé tourne">
            Une fiche par seconde, avec son Word : compter trois à quatre heures pour tout le supérieur. On peut quitter l’écran ;
            s’il s’arrête (mise à jour de Lucie), « Relever maintenant » reprend où il en était.
          </Encadre>}
          {bilan.releves?.[0]?.statut === 'echec' && <Encadre etat="corriger" titre="Le dernier relevé s’est arrêté">{bilan.releves[0].message}</Encadre>}
        </div>}
      </div>

      {bilan?.nos?.length > 0 && <div className="carte">
        <EnteteCarte titre="Nos codes face au catalogue"
          sous={`${bilan.nos.filter(c => c.trouve).length} sur ${bilan.nos.length} dans la base tels quels, ${bilan.nos.filter(c => c.lucie?.a_dp).length} avec leur dossier importé dans Lucie, ${bilan.nos.filter(c => c.openue?.existe).length} dans OpenUe${bilan.openue_le ? ` (vérifié le ${date(bilan.openue_le.slice(0, 10))})` : ''}`}>
          {direction && <button className="bouton" onClick={verifierOpenUe} disabled={bilan.openue_en_cours}>
            <IconRefresh size={15} /> {bilan.openue_en_cours ? 'Vérification en cours…' : 'Vérifier sur OpenUe'}</button>}
        </EnteteCarte>
        <Tableau dense className="!border-0 !rounded-none">
          <TableauEntete><Th>Code</Th><Th>Chez nous</Th><Th>Dans la base</Th><Th>Approuvé le</Th><Th>Autres versions</Th><Th>Dans Lucie</Th><Th>OpenUe</Th></TableauEntete>
          <tbody>{[...bilan.nos].sort((a, b) => ((!!a.trouve || !!a.lucie?.a_dp) - (!!b.trouve || !!b.lucie?.a_dp)) || a.code.localeCompare(b.code)).map(c => (
            <Tr key={`${c.type}${c.code}${c.ue_num || ''}`} className={c.trouve ? 'cursor-pointer' : ''} onClick={() => c.trouve && setOuvert(c.trouve.id)}>
              <Td className="whitespace-nowrap">{c.code}</Td>
              <Td>{c.type === 'section' ? `Section ${c.section}` : `UE ${c.ue_num} — ${c.libelle || ''}`}</Td>
              <Td>{c.trouve
                ? <span className="flex items-center gap-2"><PastilleEtat etat="reussi">trouvé</PastilleEtat><Mention d={c.trouve} /></span>
                : <PastilleEtat etat={c.lucie?.a_dp ? 'indisponible' : 'corriger'}>absent</PastilleEtat>}</Td>
              <Td>{date(c.trouve?.date_approbation)}</Td>
              <Td>{c.autres_versions.length ? c.autres_versions.map(v => (
                <button key={v.id} className="underline decoration-dotted mr-2" onClick={e => { e.stopPropagation(); setOuvert(v.id); }}>{v.code}</button>)) : '—'}</Td>
              <Td>{c.lucie?.a_dp
                ? <button onClick={e => { e.stopPropagation(); setOuvert(c.lucie.id); }}><PastilleEtat etat="reussi">dossier importé</PastilleEtat></button>
                : <span className="text-slate-400">{c.type === 'section' ? 'code seul' : 'sans dossier'}</span>}</Td>
              <Td className="whitespace-nowrap"><OpenUeCase o={c.openue} code={c.code} /></Td>
            </Tr>))}</tbody>
        </Tableau>
      </div>}

      <div className="carte">
        <EnteteCarte icone={IconSearch} titre="Chercher un dossier" sous={`${nombre(liste.total)} dossier(s)`} />
        <div className="p-4 space-y-3">
          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto">
            <div className="relative flex-1 min-w-[14rem]">
              <IconSearch size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className="controle controle-icone w-full" placeholder="Code ou intitulé" value={filtre.q} onChange={e => regler('q', e.target.value)} />
            </div>
            <div className="segments flex-none">
              {[['', 'Tout'], ['section', 'Sections'], ['ue', 'Unités']].map(([v, l]) => (
                <button key={v} type="button" onClick={() => regler('type', v)}
                  className={`px-3 py-1 text-second ${filtre.type === v ? 'bg-iip-blue text-white font-semibold' : 'text-slate-600'}`}>{l}</button>))}
            </div>
            <label className="flex-none flex items-center gap-1.5 text-sm whitespace-nowrap"><input type="checkbox" checked={filtre.plein} onChange={e => regler('plein', e.target.checked)} /> dans le texte du Word</label>
            <label className="flex-none flex items-center gap-1.5 text-sm whitespace-nowrap"><input type="checkbox" checked={filtre.nos} onChange={e => regler('nos', e.target.checked)} /> nos dossiers</label>
          </div>
          {filtre.cle && <div className="flex items-center gap-2 text-second text-slate-600">
            <span>Mot-clé :</span>
            <span className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-0.5 rounded-full bg-white border border-slate-300 text-iip-texte">
              {filtre.cle}<button type="button" onClick={() => regler('cle', '')} title="Retirer le mot-clé" className="text-slate-400 hover:text-slate-700">×</button></span>
            <span>— {nombre(liste.total)} dossier{liste.total > 1 ? 's' : ''}</span>
          </div>}
          {liste.lucie?.length > 0 && (filtre.q || filtre.nos) && <div>
            <h3 className="intertitre">Dans Lucie ({liste.lucie.length})</h3>
            <Tableau dense>
              <TableauEntete><Th>Code</Th><Th>Intitulé</Th><Th>Section</Th><Th>Dernière année</Th><Th>Dossier</Th></TableauEntete>
              <tbody>{liste.lucie.slice(0, 30).map(l => (
                <Tr key={l.id} className={l.type === 'ue' ? 'cursor-pointer' : ''} onClick={() => l.type === 'ue' && setOuvert(l.id)}>
                  <Td className="whitespace-nowrap">{l.code}</Td>
                  <Td>{l.type === 'section' && <span className="text-slate-500">Section · </span>}{l.libelle}</Td>
                  <Td>{l.section || '—'}</Td>
                  <Td>{l.annee || '—'}</Td>
                  <Td>{l.a_dp ? <PastilleEtat etat="reussi">importé</PastilleEtat> : <span className="text-slate-400">—</span>}</Td>
                </Tr>))}</tbody>
            </Tableau>
            {liste.lucie.length > 30 && <p className="text-second text-slate-500 mt-1">… et {liste.lucie.length - 30} autres : précisez la recherche.</p>}
            <h3 className="intertitre mt-4">Dans la base des dossiers ({nombre(liste.total)})</h3>
          </div>}
          <Tableau dense>
            <TableauEntete><Th>Code</Th><Th>Réseau</Th><Th>Intitulé</Th><Th>Approuvé le</Th><Th align="droite">Pér. élèves</Th><Th align="droite">Pér. prof.</Th><Th>Word</Th><Th /></TableauEntete>
            <tbody>{liste.lignes.map(l => (
              <Tr key={l.id} className="cursor-pointer" onClick={() => setOuvert(l.id)}>
                <Td className="whitespace-nowrap">{l.code}</Td>
                <Td><Reseau r={l.reseau} /></Td>
                <Td>{l.type === 'section' && <span className="text-slate-500">Section · </span>}{l.libelle}
                  {l.synthese && <div className="text-second text-slate-500 line-clamp-2 max-w-3xl">{l.synthese}</div>}
                  <MotsCles mots={l.mots_cles} max={6} onCle={chercherCle} className="mt-0.5 flex" /></Td>
                <Td className="whitespace-nowrap">{date(l.date_approbation)}</Td>
                <Td align="droite">{nombre(l.per_eleves)}</Td>
                <Td align="droite">{nombre(l.per_prof)}</Td>
                <Td>{l.analyse ? <PastilleEtat etat="reussi">lu</PastilleEtat> : l.erreur ? <PastilleEtat etat="surveiller" title={l.erreur}>illisible</PastilleEtat> : <span className="text-slate-400">—</span>}</Td>
                <Td><Mention d={l} /></Td>
              </Tr>))}</tbody>
          </Tableau>
          {pages > 1 && <div className="flex items-center justify-end gap-2 text-sm">
            <button className="bouton" disabled={filtre.page === 0} onClick={() => regler('page', filtre.page - 1)} aria-label="Page précédente"><IconChevronLeft size={15} /></button>
            <span>{filtre.page + 1} / {pages}</span>
            <button className="bouton" disabled={filtre.page + 1 >= pages} onClick={() => regler('page', filtre.page + 1)} aria-label="Page suivante"><IconChevronRight size={15} /></button>
          </div>}
        </div>
      </div>

      {fiche}
    </div>
  );
}
