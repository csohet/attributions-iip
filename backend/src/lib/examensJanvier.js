// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA SESSION DE JANVIER DANS LE SIMULATEUR DES SALLES.
 *
 * Le classeur du campus : une ligne par épreuve ou activité (SECTION, ANNEE, DATE, DEBUT EXAMEN « 08H », FIN EXAMEN « 09H20 », 1/3 TEMPS
 * SUPPL, EXAMEN / COURS / FORMATION, TITULAIRE(S), TYPE E · O · OP · COURS · TP…, GR, NOMBRE ETUDIANTS TOT, LOCAL 1 / NBRE ETUDIANTS
 * … LOCAL 5) ; une seconde feuille, les places de chaque local EN EXAMEN (« 1 classe », « 2 classes »). Il ne porte aucun effectif :
 * Lucie les calcule — la HELB par le code de son UE (« IRSG0110-A-a » → IRSG0110, fichier des inscrits par UE), l'IIP par le numéro
 * d'UE (« 288.3 … » → UE 288, inscrits de Lucie, dispensés retirés). Une épreuve passée par groupes (GR « J », « 5&6 ») partage
 * l'effectif de l'UE entre les groupes que le fichier nomme pour elle.
 */
import ExcelJS from 'exceljs';
import JSZip from 'jszip';

/**
 * ALLÉGER AVANT DE LIRE : l'horaire du campus porte, sur chaque ligne, des milliers de cases vides mises en forme jusqu'à la colonne XEX
 * (88 Mo de XML, plus de 3 Go une fois chargé par ExcelJS — de quoi faire tomber le serveur). Les cases vides (`<c …/>` sans valeur) sont
 * retirées et les « spans » des lignes ramenés à ce qui reste : rien de ce qui est écrit ne change.
 */
export async function allegerClasseur(buf) {
  const zip = await JSZip.loadAsync(buf);
  let touche = false;
  for (const nom of Object.keys(zip.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))) {
    const f = zip.file(nom);
    const xml = await f.async('string');
    const net = xml
      .replace(/<c r="[A-Z]+\d+"(?: [a-z]+="[^"]*")*\/>/g, '')                       // cases vides
      .replace(/<c r="[A-Z]{3}\d+"[^>]*>.*?<\/c>/g, '')                                // ce qui traîne au-delà de la colonne ZZ
      .replace(/<col min="(\d+)" max="(\d+)"[^>]*\/>/g, (m, a) => (+a > 702 ? '' : m))
      .replace(/ spans="\d+:\d+"/g, '').replace(/<dimension ref="[^"]*"\/>/, '')
      .replace(/<autoFilter [^>]*\/>/, '').replace(/<sortState[\s\S]*?<\/sortState>/, '');
    zip.file(nom, net); touche = true;
  }
  // La plage du filtre automatique (« _FilterDatabase » A1:XEX947) : ExcelJS la déplie case par case, quinze millions de cases.
  const wbx = zip.file('xl/workbook.xml');
  if (wbx) {
    const x = await wbx.async('string');
    const net = x.replace(/<definedName name="_xlnm\._FilterDatabase"[^>]*>[^<]*<\/definedName>/g, '').replace(/<definedNames><\/definedNames>/, '');
    if (net !== x) { zip.file('xl/workbook.xml', net); touche = true; }
  }
  return touche ? zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }) : buf;
}

const texte = v => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') { if (v.richText) return v.richText.map(t => t.text).join(''); if ('result' in v) return texte(v.result); if (v.text) return String(v.text); }
  return String(v);
};
const n0 = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** « 08H », « 9H20 », « 13h30 », « 14:00 » → minutes depuis minuit. */
export const minutes = t => { const m = /(\d{1,2})\s*[hH:.]\s*(\d{0,2})/.exec(String(t || '')); return m ? +m[1] * 60 + (+m[2] || 0) : null; };
const jourIso = v => {
  if (v instanceof Date) return new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10);   // date Excel à minuit local
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v || '')); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};

/** Ce qui demande une salle d'examen (écrit), un local (oral, cours, TP…) ou rien (en ligne). */
export function natureDe(type) {
  const t = n0(type);
  if (!t || /en ligne|ecampus|rdv|journee|travail|visite|delibe/.test(t)) return 'aucune';
  if (/^e\b|^e \/|^ex(amen)? ecrit|^aa$/.test(t)) return 'ecrit';
  if (/^o\b|oral|^op\b/.test(t)) return 'oral';
  return 'cours';   // cours, TP, pratique, formation, réunion, séminaire, simlabs, PR
}

export async function lireHoraireExamens(buf) {
  buf = await allegerClasseur(buf);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  let ws = null, ent = {}, ligne = 0;
  for (const f of wb.worksheets) {
    for (let r = 1; r <= Math.min(10, f.rowCount) && !ws; r++) {
      const e = {};
      f.getRow(r).eachCell((c, i) => {
        const t = n0(texte(c.value));
        if (t === 'section') e.section = i; else if (t === 'annee') e.annee = i; else if (t === 'date') e.date = i;
        else if (/^debut/.test(t)) e.h1 = i; else if (/^fin/.test(t)) e.h2 = i; else if (/temps suppl/.test(t)) e.tiers = i;
        else if (/^examen \/ cours/.test(t)) e.intitule = i; else if (/^titulaire/.test(t)) e.titulaire = i;
        else if (t === 'type') e.type = i; else if (t === 'gr') e.gr = i; else if (/^nombre etudiants tot/.test(t)) e.tot = i;
        else if (/^local \d/.test(t)) (e.locaux ??= []).push(i);
        else if (/^local inclusif/.test(t)) e.inclusif = i;
        else if (/^surveillan/.test(t)) (e.surv ??= []).push(i);
      });
      if (e.date && e.h1 && e.intitule && e.type) { ws = f; ent = e; ligne = r; }
    }
    if (ws) break;
  }
  if (!ws) throw new Error('colonnes « DATE », « DEBUT EXAMEN », « EXAMEN / COURS / FORMATION » et « TYPE » introuvables');
  const lignes = [];
  ws.eachRow((r, i) => {
    if (i <= ligne) return;
    const v = k => (ent[k] ? texte(r.getCell(ent[k]).value).trim() : '');
    const date = jourIso(r.getCell(ent.date).value); if (!date) return;
    const h1 = minutes(v('h1')); if (h1 == null) return;
    let h2 = minutes(v('h2')); if (h2 == null || h2 <= h1) h2 = h1 + 120;
    // LES LOCAUX DÉJÀ POSÉS PAR LA GESTION DES LOCAUX (Charles, 14/12 : « ses locaux font foi ») : LOCAL n et le nombre d'étudiants qui suit.
    const posees = [];
    for (const k of ent.locaux || []) {
      const nom = texte(r.getCell(k).value).replace(/\s+/g, ' ').trim(); if (!nom) continue;
      const n = Number(texte(r.getCell(k + 1).value).trim()); posees.push([nom, Number.isFinite(n) && n > 0 ? n : null]);
    }
    lignes.push({ ri: i, section: v('section').replace(/\s+/g, ' '), annee: v('annee'), date, h1, h2, tiers: v('tiers'), intitule: v('intitule').replace(/\s+/g, ' '),
      titulaire: v('titulaire'), type: v('type'), nature: natureDe(v('type')), gr: v('gr'), ...(posees.length ? { posees } : {}),
      // LE LOCAL INCLUSIF (tiers-temps) : son nom et ses étudiants ; il compte comme un local de l'épreuve pour la surveillance.
      ...(() => { if (!ent.inclusif) return {}; const nom = texte(r.getCell(ent.inclusif).value).replace(/\s+/g, ' ').trim(); if (!nom || nom === '-') return {};
        const n = Number(texte(r.getCell(ent.inclusif + 1).value).trim()); return { inclusif: [nom, Number.isFinite(n) && n > 0 ? n : null] }; })(),
      // LES SURVEILLANTS (Charles, 14/12 : « je n'ai pas les surveillants… c'est toute la partie gestion dont on a besoin ») : SURVEILLANCE 1 à 6.
      ...(() => { const sv = [...new Set((ent.surv || []).flatMap(k => texte(r.getCell(k).value).split(/\s*[\n;\/+]\s*/)).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && x !== '-'))];
        // Un NOMBRE dans ces colonnes (« 2 », « 1 surveillant supplémentaire ») n'est pas une personne : c'est un nombre de surveillants demandés.
        const besoin = sv.map(x => /^(\d+)(\s+surveillants?\b.*)?$/i.exec(x)).filter(Boolean).reduce((t, m) => t + Number(m[1]), 0);
        const noms = sv.filter(x => !/^\d+(\s+surveillants?\b.*)?$/i.test(x));
        return { ...(noms.length ? { surveillants: noms } : {}), ...(besoin ? { surv_besoin: besoin } : {}) }; })() });
  });
  // LES PLACES EN EXAMEN : la feuille qui porte « 1 classe » / « 2 classes » (le local peut nommer plusieurs salles, une par ligne).
  const places = {};
  for (const f of wb.worksheets) {
    if (f === ws) continue;
    f.eachRow(r => {
      const vals = []; r.eachCell((c, i) => { vals[i] = texte(c.value).trim(); });
      const k = vals.findIndex(x => /^\d\s*classes?$/i.test(x || ''));
      if (k < 0) return;
      const nb = +vals[k][0]; const pl = Number(vals[k + 1]);
      if (!Number.isFinite(pl)) return;
      for (const nom of String(vals[k - 1] || '').split(/\n+/).map(x => x.trim()).filter(Boolean)) (places[nom] ??= {})[nb] = pl;
    });
  }
  return { feuille: ws.name, lignes, places, colonnes: ent };
}

/** Le code d'UE de la HELB (« IRSG0110 ») ou le numéro d'UE de l'IIP (« 288 ») que porte l'intitulé. */
export function cleExamen(intitule) {
  const h = /\b([A-Z]{4}\d{4})(?=\b|-)/.exec(intitule); if (h) return { helb: h[1] };
  const i = /^\s*(?:UE\s*)?(\d{2,3})(?:\.(\d+))?\b/i.exec(intitule); if (i) return { ue: +i[1], cours: i[2] ? `${i[1]}.${i[2]}` : null };
  return null;
}

/** Section du fichier des examens → préfixe du code de formation de la HELB. */
export const SECTION_HELB = { BIRSG: 'MBIRSG', BSF: 'MBSFEM', KINE: 'MBKINE', ERGO: 'MBERGO', PODO: 'MBPODO', HBD: 'MBHBDE', ORTHO: 'MBORTH',
  SIAMU: 'MSSIAM', PEDIA: 'MSPEDI', ONCO: 'MSONCO', ARTHE: 'MSARTH', MSI: 'MMSCIN', SCOM: 'MSSCOM', AS: 'HBASH', CREA: 'CBCINE', CDS: 'HBECOS' };
const VIDES = new Set('de du des la le les et en a au aux d l un une pour par sur dans avec 1 2 3 i ii iii'.split(' '));
const mots = t => n0(t).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(m => m.length > 1 && !VIDES.has(m));
/** Le bloc de l'année du fichier (« 2 », « Q3-Q4 » → 2) et le bloc d'un code de la HELB (« KINE0204 » → 2). */
const blocAnnee = a => { const q = /q(\d)/i.exec(a); if (q) return Math.ceil(+q[1] / 2); const n = /^(\d)$/.exec(String(a).trim()); return n ? +n[1] : null; };
const blocCode = c => { const m = /^[A-Z]{4}(\d{2})/.exec(c); return m ? +m[1] : null; };
/** La ligne du fichier de la HELB dont le titre ou un cours ressemble le plus à l'intitulé, dans la section et le bloc de l'épreuve. */
function parLeNom(l, H) {
  const pre = SECTION_HELB[String(l.section).split(/[\s/]/)[0].toUpperCase()]; if (!pre) return null;
  const b = blocAnnee(l.annee);
  const cible = mots(l.intitule.replace(/\([^)]*\)/g, ' ')); if (!cible.length) return null;
  let meilleur = null, score = 0;
  for (const h of H) {
    if (!h.sf.startsWith(pre)) continue;
    if (b != null && blocCode(h.code) != null && blocCode(h.code) !== b && !(b === 4 && pre === 'MBKINE')) continue;
    for (const part of h.lib.split('[BR]')) {
      const nom = part.replace(/^\s*-\s*/, '').split(',')[0];
      const m = new Set(mots(nom)); if (!m.size) continue;
      const com = cible.filter(x => m.has(x)).length;
      const sc = com / Math.max(cible.length, Math.min(m.size, cible.length + 2));
      if (sc > score) { score = sc; meilleur = h; }
    }
  }
  return score >= 0.5 ? meilleur : null;
}

/**
 * Les effectifs : `H` (fichier de la HELB, lignes { code, n }), `E` (inscrits de l'IIP, `effectifsIIP`). Rend pour chaque ligne
 * `eff` (null si inconnu), `source` ('helb' | 'iip' | null) et `groupes` (nombre de groupes qui se partagent l'UE pour cette épreuve).
 */
export function effectifsExamens(lignes, H, E) {
  const helb = new Map();
  for (const h of H || []) { const c = /^([A-Z]{4}\d{4})/.exec(h.code)?.[1]; if (c) helb.set(c, Math.max(helb.get(c) || 0, h.n)); }
  // Les groupes qu'une même épreuve nomme (même intitulé sans le groupe) : l'UE se partage entre eux.
  const grs = new Map();
  for (const l of lignes) {
    const g = n0(l.gr); if (!g || g === 'tous') continue;
    const k = n0(l.intitule); (grs.get(k) || grs.set(k, new Set()).get(k)).add(g);
  }
  return lignes.map(l => {
    const c = cleExamen(l.intitule);
    let n = null, source = null;
    if (c?.helb && helb.has(c.helb)) { n = helb.get(c.helb); source = 'helb'; }
    else if (!c && H?.length) { const h = parLeNom(l, H); if (h) { n = h.n; source = 'helb-nom'; } }
    else if (c?.ue && E?.ue?.[c.ue]) {
      const disp = new Set([...(E.dispUE?.[c.ue] || []), ...(c.cours ? E.dispC?.[c.cours] || [] : [])]);
      n = Math.max(0, E.ue[c.ue] - disp.size); source = 'iip';
    }
    const g = n0(l.gr);
    const parts = !g || g === 'tous' ? 1 : (grs.get(n0(l.intitule))?.size || 1);
    const demi = /1\/2\s*gr/.test(g) ? 2 : 1;
    return { ...l, eff: n == null ? null : Math.round(n / parts / demi), source, groupes: parts };
  });
}

/**
 * Écrit les locaux proposés : `affect` = { ri: { tot, locaux: [[local, n]] } }. Le classeur se RECOPIE dans un neuf, feuille par feuille,
 * jusqu'à la dernière colonne qui porte un titre : celui du campus a une cellule égarée en colonne 16 378, et le réécrire tel quel
 * épuise la mémoire du serveur.
 */
export async function classeurRempli(buf, affect) {
  buf = await allegerClasseur(buf);
  const src = new ExcelJS.Workbook();
  await src.xlsx.load(buf);
  const { feuille, colonnes } = await lireHoraireExamens(buf);
  const out = new ExcelJS.Workbook();
  for (const ws of src.worksheets) {
    let nb = 1;
    for (let r = 1; r <= Math.min(10, ws.rowCount); r++) ws.getRow(r).eachCell((c, i) => { if (i < 200 && texte(c.value).trim()) nb = Math.max(nb, i); });
    const ns = out.addWorksheet(ws.name);
    for (let k = 1; k <= nb; k++) { const w = ws.getColumn(k).width; if (w) ns.getColumn(k).width = w; }
    ws.eachRow({ includeEmpty: false }, (r, i) => {
      const nr = ns.getRow(i); if (r.height) nr.height = r.height;
      for (let k = 1; k <= nb; k++) {
        const c = r.getCell(k); if (c.isMerged && c.master !== c) continue;
        const d = nr.getCell(k); d.value = c.value; if (c.style) d.style = JSON.parse(JSON.stringify(c.style));
      }
    });
    for (const m of Object.keys(ws._merges || {})) { const g = ws._merges[m]; if (g.right <= nb) { try { ns.mergeCells(g.top, g.left, g.bottom, g.right); } catch { /* recouvrement : ignoré */ } } }
    if (ws.name !== feuille) continue;
    const locaux = (colonnes.locaux || []).slice(0, 5);
    for (const [ri, a] of Object.entries(affect || {})) {
      const r = ns.getRow(Number(ri));
      if (colonnes.tot && a.tot != null) r.getCell(colonnes.tot).value = a.tot;
      (a.locaux || []).slice(0, locaux.length).forEach(([nom, n], k) => {
        r.getCell(locaux[k]).value = nom;
        if (n != null) r.getCell(locaux[k] + 1).value = n;
      });
    }
  }
  return out.xlsx.writeBuffer();
}
