// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LIRE UNE DUE WORD (modèle « Description des unités d'enseignement » IIP/HELB) POUR COMPLÉTER CELLE DE LUCIE.
   Ne fait que PROPOSER, champ par champ, dans la forme du contenu de la DUE ; l'écran choisit ce qu'il reprend et enregistre
   par la porte habituelle. Les cases s'y écrivent en texte (☒ / ☐). Les acquis restent ceux du référentiel. */
import JSZip from 'jszip';

const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").toLowerCase();
const COCHE = /☒|☑|✔|✓|■/;
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const METHODES = [
  ['ex_cathedra', 'ex cathedra'], ['exercices', "realisation d'exercices"], ['etude_cas', 'etude de cas'],
  ['problemes', 'apprentissage par problemes'], ['classe_inversee', 'classe inversee'], ['groupe', 'collaboration en groupe'],
  ['pairs', 'apprentissage par les pairs'], ['situation', 'mise en situation'], ['pratique', 'pratique'], ['debats', 'debats'],
  ['jeux_roles', 'jeux de roles'], ['simulation', 'simulation'], ['hybridation', 'hybridation'],
];

/** Le corps du document : paragraphes dans l'ordre (texte, tableau le plus intérieur qui les porte) et TOUS les tableaux, à
    toute profondeur — le modèle range tout en tableaux imbriqués. Une cellule ne garde que ses propres paragraphes. */
export function lireCorps(xml) {
  const paras = [], tables = [];
  const tok = /<w:tbl>|<\/w:tbl>|<w:tr[ >]|<w:tc>|<\/w:tc>|<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g;
  const pile = []; let m;
  while ((m = tok.exec(xml))) {
    const t = m[0], top = pile[pile.length - 1];
    if (t === '<w:tbl>') { const tb = { id: tables.length, lignes: [], cell: null }; tables.push(tb); pile.push(tb); }
    else if (t === '</w:tbl>') pile.pop();
    else if (t.startsWith('<w:tr')) { if (top) top.lignes.push([]); }
    else if (t === '<w:tc>') { if (top) { top.cell = []; top.lignes.at(-1).push(top.cell); } }
    else if (t === '</w:tc>') { /* rien */ }
    else if (t.startsWith('<w:p') && !t.startsWith('<w:pPr')) {
      const texte = unesc((t.match(/<w:t[^>]*>[^<]*<\/w:t>|<w:tab\/>/g) || [])
        .map(x => (x === '<w:tab/>' ? ' ' : x.replace(/<[^>]+>/g, ''))).join('')).replace(/\s+/g, ' ').trim();
      paras.push({ texte, table: top ? top.id : null, liste: /<w:numPr>/.test(t) });
      if (top?.cell && texte) top.cell.push(texte);
    }
  }
  return { paras, tables: tables.map(tb => ({ id: tb.id, lignes: tb.lignes.map(l => l.map(c => c.join('\n'))) })) };
}

const TITRES = [
  ['acquis', /^acquis d.apprentissage/], ['programme', /^programme\b/], ['methodes', /^methodes d.apprentissage/],
  ['supports', /^supports de cours/], ['evaluation', /^modalites d.evaluation/], ['maitrise', /^degre de maitrise/],
  ['fin', /^\* ?definitions|^\*\*un support/],
];

/** Une suite de lignes en HTML : une ligne qui finit par « : » ouvre une liste, les suivantes en sont les points. */
function enHtml(lignes) {
  let html = '', liste = false;
  const fermer = () => { if (liste) { html += '</ul>'; liste = false; } };
  for (const l of lignes) {
    const t = l.texte;
    if (!t) continue;
    if (/[:]$/.test(t) && !l.liste) { fermer(); html += `<p>${esc(t)}</p><ul>`; liste = true; continue; }
    if (liste || l.liste) { if (!liste) { html += '<ul>'; liste = true; } html += `<li>${esc(t)}</li>`; continue; }
    html += `<p>${esc(t)}</p>`;
  }
  fermer();
  return html.replace(/<ul><\/ul>/g, '');
}

/** Le cours de l'UE que désigne un intitulé du Word : le seul s'il n'y en a qu'un, sinon le plus de mots en commun. */
function coursDe(intitule, cours) {
  if (cours.length === 1) return cours[0].cours_code;
  const mots = s => new Set(sansAccent(s).split(/[^a-z0-9]+/).filter(w => w.length > 3));
  const a = mots(intitule);
  let mieux = null, score = 0;
  for (const c of cours) {
    if (sansAccent(intitule).includes(sansAccent(c.cours_code))) return c.cours_code;
    const b = mots(c.cours_nom); let n = 0; for (const w of a) if (b.has(w)) n++;
    const s = n / Math.max(1, b.size);
    if (s > score) { score = s; mieux = c.cours_code; }
  }
  return score >= 0.5 ? mieux : null;
}

/**
 * Lit le Word et rend { champs: [{ cle, libelle, resume }], valeurs, nonRattaches, ignores }.
 * `cours` : les cours de l'UE dans Lucie ; `enseignants` : ses titulaires (id, nom, prenom).
 */
export async function lireDUEWord(buffer, { cours = [], enseignants = [] } = {}) {
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error("Ce fichier n'est pas un document Word (.docx).");
  const { paras, tables } = lireCorps(xml);
  const lignes = paras.filter(p => p.texte);
  const valeurs = {}, champs = [], nonRattaches = [], ignores = [];

  // Les parties, par leurs titres.
  const parties = {}; let courante = 'entete';
  for (const p of lignes) {
    const n = sansAccent(p.texte).trim();
    const t = TITRES.find(([, re]) => re.test(n));
    if (t) { courante = t[0]; parties[courante] = parties[courante] || []; continue; }
    (parties[courante] = parties[courante] || []).push(p);
  }
  const entete = parties.entete || [];
  const apres = (re) => {
    const i = entete.findIndex(p => re.test(sansAccent(p.texte)));
    if (i < 0) return '';
    const reste = entete[i].texte.split(/:\s*/).slice(1).join(': ').trim();
    return reste || (entete[i + 1]?.texte || '').trim();
  };

  // Identification.
  const resp = apres(/^responsable/);
  if (resp) {
    const n = sansAccent(resp);
    const e = enseignants.find(x => n.includes(sansAccent(x.nom)) && n.includes(sansAccent(x.prenom).split(' ')[0]));
    valeurs.responsable = e ? e.id : resp;
    champs.push({ cle: 'responsable', libelle: "Responsable de l'unité", resume: e ? `${String(e.nom).toUpperCase()} ${e.prenom}` : resp });
  }
  const texteEntete = entete.map(p => p.texte).join('\n');
  const bloc = /bloc d.etudes[\s\S]{0,80}?☒\s*(\d)/i.exec(sansAccent(texteEntete).replace(/☒/g, '☒'))
    || /☒\s*(\d)\b/.exec(entete.find(p => /^☐|^☒/.test(p.texte) && /\b[123]\b/.test(p.texte) && !/niveau/i.test(p.texte))?.texte || '');
  if (bloc) { valeurs.bloc = bloc[1]; champs.push({ cle: 'bloc', libelle: "Bloc d'études", resume: `Bloc ${bloc[1]}` }); }
  const cec = /☒\s*Niveau\s*(\d)/i.exec(texteEntete);
  if (cec) { valeurs.niveau_cec = `Niveau ${cec[1]}`; champs.push({ cle: 'niveau_cec', libelle: 'Niveau du cadre européen', resume: valeurs.niveau_cec }); }
  for (const [cle, re, lib] of [['langue_ens', /^langue d.enseignement/, "Langue d'enseignement"], ['langue_eval', /^langue d.evaluation/, "Langue d'évaluation"]]) {
    const v = apres(re);
    if (v) { valeurs[cle] = v; champs.push({ cle, libelle: lib, resume: v }); }
  }

  // Programme : dans le bloc du cours s'il n'y en a qu'un, sinon en introduction.
  const prog = enHtml(parties.programme || []);
  if (prog) {
    const cle = cours.length === 1 ? cours[0].cours_code : '_intro';
    valeurs.programme_blocs = { [cle]: prog };
    champs.push({ cle: 'programme_blocs', libelle: 'Programme', resume: `${(parties.programme || []).length} ligne(s)${cle === '_intro' ? ' — en introduction du programme' : ''}` });
  }

  // Méthodes cochées.
  const meth = {}; let autre = '';
  for (const p of parties.methodes || []) {
    if (!COCHE.test(p.texte)) continue;
    const lib = sansAccent(p.texte.replace(/[☒☐☑✔✓■]/g, '')).trim();
    if (/^autre/.test(lib)) { autre = p.texte.replace(/^[^:]*:\s*/, '').trim(); continue; }
    const k = METHODES.find(([, l]) => lib.startsWith(l) || lib === l);
    if (k) meth[k[0]] = true;
  }
  if (Object.keys(meth).length || autre) {
    valeurs.methodes = meth; if (autre) valeurs.methode_autre = autre;
    champs.push({ cle: 'methodes', libelle: "Méthodes d'apprentissage", resume: `${Object.keys(meth).length} cochée(s)${autre ? ` + « ${autre} »` : ''}` });
  }

  // Les tableaux : supports et modalités d'évaluation.
  const supports = {}, evaluation = {};
  const grilles = new Set();
  for (const { id, lignes: tb } of tables) {
    const tete = sansAccent(tb.flat().join(' | '));
    // Supports : une colonne « Obligatoire ».
    const iTete = tb.findIndex(l => l.some(c => /^obligatoire/.test(sansAccent(c).trim())));
    if (iTete >= 0 && /support/.test(tete)) {
      const iOb = tb[iTete].findIndex(c => /^obligatoire/.test(sansAccent(c).trim()));
      const iTy = tb[iTete].findIndex(c => /type de support/.test(sansAccent(c)));
      for (const l of tb.slice(iTete + 1)) {
        if (l.length < 2 || l.some(c => /^type de support/.test(sansAccent(c)))) continue;
        const nom = l.find(c => c && !/^(x|☒|☐)$/i.test(c.trim()) && c.length > 3);
        if (!nom) continue;
        const code = coursDe(nom, cours);
        if (!code) { nonRattaches.push(`Support : ${nom}`); continue; }
        const ob = l.some((c, i) => (i === iOb || iOb < 0) && /^(x|☒)$/i.test(c.trim()));
        const type = iTy >= 0 ? (l[iTy] || '').trim() : '';
        supports[code] = { ...(supports[code] || {}), obligatoire: ob || !!supports[code]?.obligatoire, ...(type && !/^(x|☒|☐)$/i.test(type) ? { type } : {}) };
      }
      continue;
    }
    // Évaluation : un en-tête qui nomme écrit, oral, pratique…
    const en = tb.find(l => l.filter(c => /examen|travail|evaluation continue|ecrit|oral/.test(sansAccent(c))).length >= 3);
    if (!en) continue;
    grilles.add(id);
    const cols = en.map(c => { const n = sansAccent(c);
      return /continue/.test(n) ? 'continue' : /ecrit/.test(n) ? 'ecrit' : /oral/.test(n) ? 'oral' : /pratique/.test(n) ? 'pratique' : /travail/.test(n) ? 'travail' : null; });
    const ordre = cols.filter(Boolean);
    let sess = null;
    for (const l of tb) {
      if (l === en) continue;
      for (const c of l) { const n = sansAccent(c);
        if (/1\s*(ere|er)\s*session|premiere session/.test(n)) sess = 's1';
        else if (/2\s*(eme|e|de)\s*session|seconde session|deuxieme session/.test(n)) sess = 's2';
        else if (/session/.test(n)) sess = 'autre'; }
      const cases = l.filter(c => /^[☒☐]$/.test(c.trim()));
      if (!cases.length || !sess) continue;
      if (sess === 'autre') { ignores.push('une session hors première et seconde (ex. VAE) : non reprise'); continue; }
      const nom = l.find(c => c.trim().length > 3 && !/session/i.test(sansAccent(c))) || '';
      const code = coursDe(nom, cours);
      if (!code) { nonRattaches.push(`Évaluation : ${nom}`); continue; }
      const e = {};
      cases.forEach((c, i) => { if (ordre[i] && /☒/.test(c)) e[ordre[i]] = true; });
      (evaluation[code] ||= {})[sess] = e;
    }
  }
  if (Object.keys(supports).length) {
    valeurs.supports = supports;
    champs.push({ cle: 'supports', libelle: 'Supports de cours', resume: Object.entries(supports).map(([k, v]) => `${k} : ${v.obligatoire ? 'obligatoire' : 'facultatif'}${v.type ? `, ${v.type}` : ''}`).join(' · ') });
  }
  if (Object.keys(evaluation).length) {
    valeurs.evaluation = evaluation;
    const mots = e => Object.keys(e || {}).join(', ') || 'rien';
    champs.push({ cle: 'evaluation', libelle: "Modalités d'évaluation (cases)", resume: Object.entries(evaluation)
      .map(([k, v]) => `${k} — 1re : ${mots(v.s1)} ; 2e : ${mots(v.s2)}`).join(' · ') });
  }

  // Le texte des modalités : hors tableaux, sans les phrases du modèle.
  const modele = /^type d.evaluation|^si toutes les conditions sanitaires|^si demande de dispense/;
  const entetes = /^(examen (ecrit|oral|pratique)|travail|\+ ?evaluation continue|[☒☐]|[^.]{0,30}session[^.]{0,30})\s*$/;
  const txt = []; let vae = false;
  for (const p of parties.evaluation || []) {
    const n = sansAccent(p.texte);
    if (/^si demande de dispense/.test(n)) { vae = true; continue; }
    if (grilles.has(p.table) || modele.test(n) || entetes.test(n)) continue;
    txt.push(vae && !/note generale/.test(n) ? { ...p, liste: false, texte: `En cas de demande de dispense (VAE) : ${p.texte}` } : { ...p, liste: false });
  }
  if (txt.length) {
    valeurs.note_ue = enHtml(txt);
    champs.push({ cle: 'note_ue', libelle: "Modalités d'évaluation (texte)", resume: `${txt.length} paragraphe(s)` });
  }

  const maitrise = enHtml(parties.maitrise || []);
  if (maitrise) { valeurs.degre_maitrise = maitrise; champs.push({ cle: 'degre_maitrise', libelle: 'Degré de maîtrise', resume: `${(parties.maitrise || []).length} ligne(s)` }); }

  if ((parties.acquis || []).length) ignores.push("les acquis d'apprentissage : Lucie garde ceux du dossier pédagogique");
  return { champs, valeurs, nonRattaches, ignores: [...new Set(ignores)] };
}
