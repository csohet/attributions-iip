/* LES DONNÉES DE LUCIE DANS UN ÉCRIT.
   Un bloc est posé dans le texte sous la forme <div class="ec-lucie" data-lucie='{"type":…}'></div> : il ne garde que sa
   QUESTION, jamais sa réponse. À l'écran comme à chaque sortie (PDF, Word, envoi), la réponse se recalcule, avec les droits de la
   personne qui compose : un bloc ne montre jamais ce que son lecteur ne pourrait pas voir dans Lucie.
   Quatre sortes : une pièce d'Éditions (rapport du catalogue), une unité (sa DUE), une liste d'étudiants, des chiffres clés. */
import { parse } from 'node-html-parser';
import db from '../db/index.js';
import { signRelaisToken, getUserSections } from '../middleware/auth.js';
import { assainir } from './texteCorpus.js';
import { donneesPopulation } from './populationEcole.js';
import { sectionPropre } from '../routes/etudiants.js';

const port = () => process.env.PORT || 3001;
const echap = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const annee = b => (/^20\d{2}-20\d{2}$/.test(String(b?.annee || '')) ? b.annee : null);

/* Une route de Lucie, appelée au nom de la personne (ses droits, son année). */
async function appeler(user, chemin, { methode = 'GET', corps = null, an = null } = {}) {
  const h = { Authorization: `Bearer ${signRelaisToken(user)}` };
  if (an) h['X-Annee'] = an;
  if (corps) h['Content-Type'] = 'application/json';
  const r = await fetch(`http://127.0.0.1:${port()}${chemin}`, { method: methode, headers: h,
    body: corps ? JSON.stringify(corps) : undefined, signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `réponse ${r.status}`);
  return j;
}

/* D'une pièce composée, on ne garde que le CORPS : ni en-tête, ni cadre de titre, ni pied — l'écrit a les siens. */
const RETIRER = 'script, style, header, footer, .doc-tete, .doc-entete, .doc-ident, .doc-ligne, .doc-ligne-logo, .doc-refs, .doc-cadre, '
  + '.doc-titre-m, [class*="pied"], .marque-code, .authentique, .cp-entete';
function corpsDe(html) {
  const racine = parse(String(html || ''));
  const corps = racine.querySelector('body') || racine;
  for (const el of corps.querySelectorAll(RETIRER)) el.remove();
  return assainir(corps.innerHTML);
}

/* LES CHIFFRES CLÉS d'une section ou de l'école, dans le dessin « Chiffres clés » de Campus. */
function chiffres(user, b) {
  const an = annee(b);
  const d = donneesPopulation(an, { sections: getUserSections(user), section: b.section || null });
  const g = b.section ? d.sections.find(s => s.section === b.section) : d.ensemble;
  if (!g || !g.n) return `<p><em>Aucun inscrit${b.section ? ` en ${echap(b.section)}` : ''} en ${an}.</em></p>`;
  const pc = (x, n) => (n ? `${Math.round((100 * x) / n)} %` : '—');
  const cases = [[g.n, 'inscrits'], [g.primo, 'primo-inscrits'], [pc(g.F, g.n), 'de femmes'],
    [g.age_moyen != null ? `${Math.round(g.age_moyen)} ans` : '—', 'âge moyen']];
  return `<table class="ec-chiffres"><tbody><tr>${cases.map(([v, l]) => `<td><strong>${echap(v)}</strong><br>${l}</td>`).join('')}</tr></tbody></table>`
    + `<p><em>${b.section ? `Section ${echap(b.section)}` : 'L’école'}, année ${an}.</em></p>`;
}

/* UNE LISTE D'ÉTUDIANTS : les inscrits d'une unité ou d'une section, dans le périmètre de la personne. */
export const COLONNES_LISTE = { nom: 'Nom et prénom', matricule: 'Matricule', section: 'Section', email: 'Adresse d’école', ue: 'Unités' };
function liste(user, b) {
  const an = annee(b);
  const perim = getUserSections(user);
  const ue = Number(b.ue) || null;
  const lignes = db.prepare(`SELECT e.id, e.nom, e.prenom, e.id_ecampus matricule, e.email_ecole, GROUP_CONCAT(DISTINCT i.ue_num) ues
      FROM etudiant_inscription i JOIN etudiant e ON e.id = i.etudiant_id
     WHERE i.annee_scolaire = ? AND COALESCE(e.sortie_statut, '') <> 'archive' ${ue ? 'AND i.ue_num = ?' : ''}
     GROUP BY e.id ORDER BY e.nom COLLATE NOCASE, e.prenom COLLATE NOCASE`).all(...(ue ? [an, ue] : [an]));
  const vus = [];
  for (const l of lignes) {
    const s = sectionPropre(l.id) || '';
    if (b.section && s !== b.section) continue;
    if (perim && !perim.includes(s)) continue;
    vus.push({ ...l, section: s });
  }
  const cols = (Array.isArray(b.colonnes) && b.colonnes.length ? b.colonnes : ['nom', 'matricule']).filter(c => COLONNES_LISTE[c]);
  const val = (l, c) => ({ nom: `${String(l.nom || '').toUpperCase()} ${l.prenom || ''}`.trim(), matricule: l.matricule, section: l.section,
    email: l.email_ecole, ue: String(l.ues || '').split(',').sort((x, y) => x - y).join(', ') })[c];
  const titre = `${ue ? `Inscrits de l’UE ${ue}` : `Étudiants${b.section ? ` de la section ${echap(b.section)}` : ''}`} — ${an} (${vus.length})`;
  if (!vus.length) return `<p><em>${titre} : aucun.</em></p>`;
  return `<p><strong>${titre}</strong></p><table><thead><tr><th>#</th>${cols.map(c => `<th>${COLONNES_LISTE[c]}</th>`).join('')}</tr></thead><tbody>`
    + vus.map((l, k) => `<tr><td>${k + 1}</td>${cols.map(c => `<td>${echap(val(l, c))}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
}

/** Le HTML d'un bloc, recalculé maintenant. Une erreur se dit dans le texte, elle n'arrête pas l'écrit. */
export async function calculerBloc(user, b) {
  try {
    if (!annee(b)) throw new Error('année manquante');
    if (b.type === 'chiffres') return chiffres(user, b);
    if (b.type === 'liste') return liste(user, b);
    if (b.type === 'due') {
      const j = await appeler(user, `/api/due/${Number(b.ue)}/document`, { an: annee(b) });
      return corpsDe(j.html);
    }
    if (b.type === 'rapport') {
      if (!/^[a-z0-9_-]{1,60}$/i.test(String(b.id || ''))) throw new Error('pièce inconnue');
      const j = await appeler(user, `/api/rapports/${b.id}/document`, { methode: 'POST', corps: { ...(b.params || {}), annee: annee(b) }, an: annee(b) });
      return corpsDe(j.html);
    }
    throw new Error('sorte de bloc inconnue');
  } catch (e) {
    return `<p><em>[Données de Lucie indisponibles : ${echap(e.message)}]</em></p>`;
  }
}

/** Le texte d'un écrit, chaque bloc remplacé par ses données du moment. */
export async function remplirBlocs(html, user) {
  const s = String(html || '');
  if (!s.includes('data-lucie')) return s;
  const racine = parse(s);
  for (const el of racine.querySelectorAll('div[data-lucie]')) {
    let b = null;
    try { b = JSON.parse(el.getAttribute('data-lucie')); } catch { /* bloc abîmé */ }
    el.replaceWith(parse(`<div class="ec-lucie-rendu">${b ? await calculerBloc(user, b) : '<p><em>[Bloc illisible]</em></p>'}</div>`));
  }
  return racine.toString();
}
