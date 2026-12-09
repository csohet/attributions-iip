// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA MICROCERTIFICATION — un projet de la base des dossiers dont la nature est « micro ».
 * Elle suit la démarche du kit de la FeLSI : neuf étapes en trois phases, chacune avec sa condition de passage ;
 * le cahier des charges en trois volets (A le partenaire, B l'établissement, C le cadre commun) ;
 * la charge de travail de l'annexe C (périodes → heures de contact → × (1 + coefficient) → ÷ 30 = ECTS) ;
 * et les onze éléments européens que porte l'attestation (Recommandation du Conseil de l'UE, 16 juin 2022).
 * Chaque coche garde qui et quand ; le journal est en ajout seul.
 */
import crypto from 'crypto';
import db from '../db/index.js';

export const ETAPES = [
  { n: 1, phase: 1, titre: 'Transmettre un besoin', qui: 'Le partenaire et/ou la direction',
    condition: 'Le besoin est en lien avec la mission de l’établissement et un public réaliste est identifié.',
    quoi: ['Identifier un besoin de formation non couvert.', 'Vérifier l’adéquation avec la mission de l’établissement.', 'Estimer le public potentiel.'],
    elements: [['besoin', 'Besoin de formation non couvert identifié'], ['mission', 'Adéquation avec la mission de l’établissement vérifiée'], ['public', 'Public potentiel estimé']] },
  { n: 2, phase: 1, titre: 'Analyse de faisabilité', qui: 'La direction et la coordination de la section',
    condition: 'La ou les UE capitalisables existent ou peuvent être créées ; le financement est couvert.',
    quoi: ['Vérifier l’existence — ou la création possible — d’une ou plusieurs UE capitalisables : c’est le moteur de recherche.', 'Analyser les ressources humaines disponibles.', 'Explorer le financement : FIFO, fonds sectoriel, frais d’inscription, conventions…'],
    elements: [['ue', 'UE capitalisables existantes (ou à créer) retenues'], ['rh', 'Ressources humaines disponibles'], ['financement', 'Financement couvert (FIFO, fonds sectoriel, inscriptions, convention…)']] },
  { n: 3, phase: 1, titre: 'Convention de partenariat', qui: 'La direction et le représentant du partenaire',
    condition: 'La convention est signée avant tout engagement financier ou pédagogique.',
    quoi: ['Remettre au partenaire un plan de formation : un ou plusieurs dossiers pédagogiques aux compétences homogènes, un calendrier, le type de certification.', 'Négocier et signer la convention (neuf articles, annexe B du kit).', 'Définir les rôles : l’établissement certifie, le partenaire co-organise et met à disposition son personnel, et le cas échéant son expertise.'],
    elements: [['plan', 'Plan de formation remis au partenaire'], ['convention', 'Convention de partenariat signée'], ['roles', 'Rôles définis : l’établissement certifie, le partenaire co-organise']] },
  { n: 4, phase: 1, titre: 'Rédaction du dossier pédagogique', qui: 'Coordination, enseignant référent, expert du partenaire', optionnelle: true,
    condition: 'Seulement si aucun dossier pédagogique n’existe.',
    quoi: ['Rédiger les UE et leurs acquis, formulés « être capable de [verbe observable] ».', 'Élaborer la grille d’évaluation critériée (annexe A).', 'Calculer la charge de travail et, dans le supérieur, l’équivalence ECTS (annexe C).'],
    elements: [['ue_aa', 'UE et acquis rédigés (« être capable de [verbe observable] »)'], ['grille_dp', 'Grille d’évaluation critériée élaborée'], ['charge_dp', 'Charge de travail et ECTS calculés']] },
  { n: 5, phase: 2, titre: 'Validation interne', qui: 'La direction et le groupe de travail interne',
    condition: 'La validation par le groupe de travail interne est obligatoire.',
    quoi: ['Valider la grille d’évaluation.', 'Désigner le jury et les chargés de cours.', 'Approuver la convention de partenariat.'],
    elements: [['grille', 'Grille d’évaluation validée'], ['jury', 'Jury et chargés de cours désignés'], ['approbation', 'Convention approuvée']] },
  { n: 6, phase: 2, titre: 'Cellule de pilotage', qui: 'La direction et la cellule (réseaux, administration, Inspection)',
    condition: 'L’avis favorable de la cellule de pilotage.',
    quoi: ['Transmettre le projet à la cellule de pilotage, que le dossier existe ou soit nouveau.', 'Régulation de l’offre : la cellule vérifie la cohérence avec l’offre existante et les besoins du territoire.', 'Avis rendu dans un délai bref, de l’ordre de 30 jours.'],
    elements: [['transmis', 'Projet transmis à la cellule de pilotage'], ['avis', 'Avis favorable reçu']] },
  { n: 7, phase: 3, titre: 'Mise en œuvre de la formation', qui: 'Le secrétariat',
    condition: 'Les apprenants sont inscrits et la formation suivie.',
    quoi: ['Inscrire les apprenants dans Lucie.', 'Organiser et suivre les séances ; tenir les présences.', 'Organiser le jury d’évaluation final selon la grille critériée.'],
    elements: [['inscriptions', 'Apprenants inscrits'], ['seances', 'Séances organisées et présences tenues'], ['jury_final', 'Jury d’évaluation final organisé']] },
  { n: 8, phase: 3, titre: 'Délivrance de l’attestation', qui: 'La direction et le secrétariat',
    condition: 'L’évaluation porte sur tous les acquis ; l’attestation est signée et le Supplément Europass généré.',
    quoi: ['Évaluation de fin de formation (test, travail écrit ou oral devant jury) sur TOUS les acquis.', 'Signature de l’attestation par le directeur ou la directrice.', 'Génération du Supplément Europass.', 'Archivage dans le dossier de l’apprenant ; résultats communiqués au partenaire.'],
    elements: [['evaluation', 'Évaluation de fin de formation sur tous les acquis'], ['attestations', 'Attestations signées par la direction'], ['europass', 'Suppléments Europass générés'], ['archive', 'Archivé ; résultats communiqués au partenaire']] },
  { n: 9, phase: 3, titre: 'Évaluation de la formation', qui: 'Le partenaire, les apprenants',
    condition: 'La formation est évaluée par les apprenants et par le partenaire.',
    quoi: ['Évaluation des enseignements par les apprenants.', 'Formulaire au partenaire : la formation a-t-elle répondu au besoin ? Les compétences sont-elles solides ?', 'L’ensemble nourrit l’amélioration continue.'],
    elements: [['eval_apprenants', 'Évaluation des enseignements par les apprenants'], ['eval_partenaire', 'Formulaire du partenaire']] },
];
export const PHASES = { 1: 'Conception', 2: 'Validation', 3: 'Mise en œuvre et délivrance' };
const CLES = new Set(ETAPES.flatMap(e => e.elements.map(([k]) => `${e.n}.${k}`)));
const MODES = ['presentiel', 'distanciel', 'hybride'];

export function migrerMicro() {
  const cols = db.prepare(`PRAGMA table_info(fwb_projet)`).all().map(c => c.name);
  if (!cols.includes('nature')) db.exec(`ALTER TABLE fwb_projet ADD COLUMN nature TEXT NOT NULL DEFAULT 'titre'`);
  if (!cols.includes('donnees')) db.exec(`ALTER TABLE fwb_projet ADD COLUMN donnees TEXT`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS micro_coche (
      projet_id INTEGER NOT NULL REFERENCES fwb_projet(id) ON DELETE CASCADE,
      cle       TEXT NOT NULL,              -- « étape.élément », ou « 4.sans_objet »
      par       TEXT,
      le        TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (projet_id, cle)
    );
    CREATE TABLE IF NOT EXISTS micro_journal (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      projet_id INTEGER NOT NULL,
      geste     TEXT NOT NULL,
      detail    TEXT,
      par       TEXT,
      le        TEXT DEFAULT (datetime('now'))
    );
    CREATE TRIGGER IF NOT EXISTS micro_journal_fige_u BEFORE UPDATE ON micro_journal BEGIN SELECT RAISE(ABORT, 'Le journal de la microcertification ne se modifie pas.'); END;
    CREATE TRIGGER IF NOT EXISTS micro_journal_fige_d BEFORE DELETE ON micro_journal BEGIN SELECT RAISE(ABORT, 'Le journal de la microcertification ne s''efface pas.'); END;
  `);
}

const lireDonnees = p => { try { return p?.donnees ? JSON.parse(p.donnees) : {}; } catch { return {}; } };
const nombre = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const arrondi = (v, d = 2) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

// L'annexe C du kit : périodes × 50/60 = heures de contact ; × coefficient = travail autonome ; total ÷ 30 = ECTS (supérieur).
export function charge(d, periodesProjet) {
  const c = d.charge || {};
  const periodes = nombre(c.periodes) ?? periodesProjet ?? null;
  const coef = [0.5, 1, 1.5].includes(Number(c.coefficient)) ? Number(c.coefficient) : 1;
  const sup = (c.niveau || 'sup') !== 'sec';
  if (periodes == null) return { periodes: null, coefficient: coef, superieur: sup };
  const contact = periodes * 50 / 60, autonome = contact * coef, total = contact + autonome;
  const ects = sup ? total / 30 : null;
  return { periodes, coefficient: coef, superieur: sup, contact: arrondi(contact, 1), autonome: arrondi(autonome, 1), total: arrondi(total, 1),
    ects: arrondi(ects), dans_cible: ects == null ? null : ects <= 9, frequent: ects == null ? null : ects >= 2 && ects <= 4 };
}

// Les onze éléments européens, tels que le projet peut déjà les dire (la date et le bénéficiaire viennent à la délivrance).
export function elementsEuropeens(p, d, ch) {
  const C = d.volet_c || {}, E = d.europe || {};
  const ok = v => !!String(v ?? '').trim();
  return [
    { n: 1, nom: 'Intitulé de la microcertification', ok: ok(E.intitule) || ok(p.nom) },
    { n: 2, nom: 'Organisme certificateur', ok: true, note: 'l’établissement' },
    { n: 3, nom: 'Pays de l’organisme certificateur', ok: true, note: 'Belgique — Fédération Wallonie-Bruxelles' },
    { n: 4, nom: 'Date de délivrance', ok: true, note: 'posée à la délivrance' },
    { n: 5, nom: 'Nom du bénéficiaire', ok: true, note: 'chaque apprenant' },
    { n: 6, nom: 'Résultats d’apprentissage validés', ok: (C.acquis || []).some(ok) },
    { n: 7, nom: 'Niveau du cadre de certifications (CEC · CFC)', ok: ok(E.niveau_cec) || ok(E.niveau_cfc) },
    { n: 8, nom: 'Volume d’apprentissage (heures ou ECTS)', ok: ch.total != null },
    { n: 9, nom: 'Type d’évaluation', ok: ok(C.type_evaluation) },
    { n: 10, nom: 'Forme de participation', ok: MODES.includes(C.mode) },
    { n: 11, nom: 'Type d’assurance qualité', ok: ok(C.assurance_qualite) },
  ];
}

export function lireMicro(id, projet) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id);
  if (!p) return null;
  const d = lireDonnees(p);
  const coches = Object.fromEntries(db.prepare(`SELECT cle, par, le FROM micro_coche WHERE projet_id = ?`).all(id).map(c => [c.cle, { par: c.par, le: c.le }]));
  const ch = charge(d, projet?.totaux?.periodes || null);
  const etapes = ETAPES.map(e => {
    const sansObjet = !!coches[`${e.n}.sans_objet`];
    const faits = e.elements.filter(([k]) => coches[`${e.n}.${k}`]).length;
    return { ...e, sans_objet: sansObjet, faits, complete: sansObjet || faits === e.elements.length };
  });
  const courante = etapes.find(e => !e.complete)?.n || null;
  const journal = db.prepare(`SELECT geste, detail, par, le FROM micro_journal WHERE projet_id = ? ORDER BY id DESC LIMIT 40`).all(id);
  return { nature: p.nature, modele: !!p.modele, donnees: d, coches, etapes, courante, charge: ch, europeens: elementsEuropeens(p, d, ch), journal, phases: PHASES };
}

const CHAMPS = {
  volet_a: ['partenaire', 'domaine_services', 'domaine_formation', 'competences', 'temps', 'dates', 'conditions'],
  volet_b: ['finalites', 'activites', 'cout'],
  volet_c: ['public', 'niveau_entree', 'prerequis', 'places', 'mode', 'type_evaluation', 'criteres', 'jury', 'president', 'conditions_reussite', 'financement', 'assurance_qualite'],
  charge: ['periodes', 'coefficient', 'niveau'],
  europe: ['intitule', 'intitule_en', 'code_mc', 'niveau_cec', 'niveau_cfc', 'langue', 'professions', 'empilabilite', 'accords', 'informations'],
};

export function enregistrerMicro(id, entree, par) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id);
  if (!p) return false;
  const d = lireDonnees(p);
  for (const [bloc, champs] of Object.entries(CHAMPS)) {
    if (!entree?.[bloc] || typeof entree[bloc] !== 'object') continue;
    d[bloc] = d[bloc] || {};
    for (const c of champs) if (c in entree[bloc]) d[bloc][c] = String(entree[bloc][c] ?? '').slice(0, 4000);
  }
  if (Array.isArray(entree?.volet_c?.acquis)) { d.volet_c = d.volet_c || {}; d.volet_c.acquis = entree.volet_c.acquis.slice(0, 40).map(a => String(a ?? '').slice(0, 1000)); }
  if (d.volet_c?.mode && !MODES.includes(d.volet_c.mode)) d.volet_c.mode = '';
  db.prepare(`UPDATE fwb_projet SET donnees = ?, maj_le = datetime('now') WHERE id = ?`).run(JSON.stringify(d), id);
  const blocs = Object.keys(entree || {}).filter(k => CHAMPS[k]).join(', ');
  if (blocs) db.prepare(`INSERT INTO micro_journal (projet_id, geste, detail, par) VALUES (?, 'saisie', ?, ?)`).run(id, blocs, par);
  return true;
}

export function cocher(id, cle, fait, par) {
  if (!db.prepare(`SELECT 1 FROM fwb_projet WHERE id = ?`).get(id)) return false;
  if (!CLES.has(cle) && cle !== '4.sans_objet') throw Object.assign(new Error('Élément inconnu.'), { status: 400 });
  if (fait) db.prepare(`INSERT INTO micro_coche (projet_id, cle, par) VALUES (?, ?, ?) ON CONFLICT(projet_id, cle) DO NOTHING`).run(id, cle, par);
  else db.prepare(`DELETE FROM micro_coche WHERE projet_id = ? AND cle = ?`).run(id, cle);
  db.prepare(`INSERT INTO micro_journal (projet_id, geste, detail, par) VALUES (?, ?, ?, ?)`).run(id, fait ? 'coche' : 'decoche', cle, par);
  db.prepare(`UPDATE fwb_projet SET maj_le = datetime('now') WHERE id = ?`).run(id);
  return true;
}

export function changerNature(id, nature, par) {
  if (!['titre', 'micro'].includes(nature)) throw Object.assign(new Error('Nature inconnue.'), { status: 400 });
  const r = db.prepare(`UPDATE fwb_projet SET nature = ?, maj_le = datetime('now') WHERE id = ?`).run(nature, id).changes > 0;
  if (r) db.prepare(`INSERT INTO micro_journal (projet_id, geste, detail, par) VALUES (?, 'nature', ?, ?)`).run(id, nature, par);
  return r;
}

// Les acquis des UE retenues, tels que leur dossier les écrit : base des dossiers (analyse du Word) ou Lucie (table des acquis).
function lignesAcquis(texte) {
  const m = /##\s*Acquis d['’]apprentissage\s*\n([\s\S]*?)(\n##\s|$)/i.exec(texte || '');
  return m ? m[1].split('\n').map(l => l.replace(/^[\s–\-•·]+/, '').trim()).filter(l => l.length > 12) : [];
}
export function acquisDesUE(projet) {
  const out = [];
  for (const l of (projet?.dossiers || []).filter(x => x.type === 'ue')) {
    let liste = [];
    const m = /^lucie:(\d+):/.exec(l.ref);
    if (m) {
      try { liste = db.prepare(`SELECT description FROM aa WHERE ue_num = ? ORDER BY aa_num`).all(Number(m[1])).map(a => a.description).filter(Boolean); } catch { /* table absente */ }
      if (!liste.length) { try { liste = lignesAcquis(db.prepare(`SELECT ue_dp FROM ue WHERE ue_num = ? AND TRIM(COALESCE(ue_dp,'')) <> '' ORDER BY annee_scolaire DESC LIMIT 1`).get(Number(m[1]))?.ue_dp); } catch { /* */ } }
    } else {
      const f = db.prepare(`SELECT analyse_json, texte FROM fwb_dossier WHERE id = ?`).get(Number(l.ref));
      try { liste = (JSON.parse(f?.analyse_json || 'null')?.acquis || []).map(a => a.description || a.texte || '').filter(Boolean); } catch { /* analyse illisible */ }
      if (!liste.length) liste = lignesAcquis(f?.texte);
    }
    out.push({ code: l.code, libelle: l.libelle, acquis: liste.map(a => a.replace(/\s+/g, ' ').trim()) });
  }
  return out;
}

/* ── LA PIÈCE : LE CAHIER DES CHARGES (chapitre 3 du kit) ──────────────── */
export async function documentCahier(id, projet) {
  const m = lireMicro(id, projet);
  if (!m) return null;
  const { envelopperDocument } = await import('./document.js');
  const { LOGO_FELSI } = await import('../services/assets/logoFelsi.js');
  const { identiteEtablissement } = await import('../routes/config.js');
  let etab = {}; try { etab = identiteEtablissement() || {}; } catch { /* fiche de l'établissement absente */ }
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
  const v = x => (String(x ?? '').trim() ? esc(x) : '<span class="vide">&nbsp;</span>');
  const champs = lignes => `<table class="kv">${lignes.map(([l, x]) => `<tr><th>${l}</th><td>${v(x)}</td></tr>`).join('')}</table>`;
  const { volet_a: A = {}, volet_b: B = {}, volet_c: C = {}, europe: E = {} } = m.donnees;
  const ch = m.charge;
  const ues = (projet?.dossiers || []).filter(d => d.type === 'ue');
  const MODE = { presentiel: 'Présentiel', distanciel: 'Distanciel', hybride: 'Hybride' };
  const acquis = (C.acquis || []).filter(a => String(a).trim());
  const corps = `
  <div class="kit-tete"><div class="kt-txt"><div class="k">Microcertification · cahier des charges</div><div class="t">${esc(E.intitule || projet.nom)}</div>
    <div class="s">Annexe pédagogique de la convention de partenariat${A.partenaire ? ` · ${esc(A.partenaire)}` : ''}</div></div>
    <div class="kt-logo"><img src="${LOGO_FELSI}" alt="FeLSI"><span>Réseau FeLSI<br>Microcertifications</span></div></div>
  <p class="intro">Ce document est remis à l’organisme partenaire en préambule de la convention. Il définit le cadre attendu pour la microcertification projetée. Une fois complété et validé, il constitue l’annexe pédagogique de la convention de partenariat.</p>
  <h2>Volet A — La demande du partenaire</h2>
  ${champs([['Intitulé officiel du partenaire', A.partenaire], ['Domaine de services', A.domaine_services], ['Domaine de la formation demandée', A.domaine_formation],
    ['Compétences à développer', A.competences], ['Temps disponible pour la formation', A.temps], ['Dates souhaitées', A.dates], ['Conditions particulières (horaire, lieu, mode…)', A.conditions]])}
  <h2>Volet B — La réponse de l’établissement</h2>
  <h3>Identification de l’établissement</h3>
  ${champs([['Nom de l’établissement certificateur', etab.nom], ['Matricule', etab.matricule], ['Adresse', etab.adresse]])}
  <h3>Sélection ou création de la ou des UE</h3>
  <table class="lst"><thead><tr><th>Code UE</th><th>Intitulé</th><th class="r">Périodes</th></tr></thead><tbody>
    ${ues.length ? ues.map(u => `<tr><td class="nw">${esc(u.code)}</td><td>${esc(u.libelle)}</td><td class="r">${u.per_eleves ?? '—'}</td></tr>`).join('') : '<tr><td colspan="3" class="vide">aucune UE retenue</td></tr>'}
  </tbody></table>
  ${champs([['Finalités particulières de l’UE retenue', B.finalites], ['Activités d’enseignement prévues', B.activites],
    ['Charge en heures (périodes × 50/60)', ch.contact != null ? `${ch.periodes} périodes = ${String(ch.contact).replace('.', ',')} h` : ''], ['Coût estimé de la formation', B.cout]])}
  <h2>Volet C — Le cadre pédagogique commun</h2>
  <h3>Public cible et prérequis</h3>
  ${champs([['Public visé', C.public], ['Niveau d’entrée recommandé', C.niveau_entree], ['Prérequis formels', C.prerequis], ['Nombre de places', C.places]])}
  <h3>Acquis d’apprentissage attendus</h3>
  <p>Au terme de la formation, les apprenants seront capables de :</p>
  ${acquis.length ? `<table class="kv">${acquis.map((a, i) => `<tr><th>Acquis ${i + 1}</th><td>${esc(a)}</td></tr>`).join('')}</table>` : champs([['Acquis 1', ''], ['Acquis 2', ''], ['Acquis 3', '']])}
  <h3>Contenu et organisation</h3>
  <table class="lst"><thead><tr><th>Charge de travail</th><th class="r">Heures (60 min)</th><th class="r">Périodes (50 min)</th></tr></thead><tbody>
    <tr><td>Heures face classe</td><td class="r">${ch.contact ?? ''}</td><td class="r">${ch.periodes ?? ''}</td></tr>
    <tr><td>Travail à domicile, étude comprise (coefficient ${String(ch.coefficient).replace('.', ',')})</td><td class="r">${ch.autonome ?? ''}</td><td class="r"></td></tr>
    <tr class="t"><td>Charge totale estimée</td><td class="r">${ch.total ?? ''}</td><td class="r"></td></tr>
    <tr><td>${ch.superieur ? 'Conversion estimée en ECTS (charge totale ÷ 30 h)' : 'Volume horaire global (secondaire : pas d’ECTS)'}</td><td class="r" colspan="2">${ch.superieur ? `${ch.ects != null ? String(ch.ects).replace('.', ',') : ''} ECTS` : `${ch.total ?? ''} h`}</td></tr>
  </tbody></table>
  ${champs([['Mode de participation', ['presentiel', 'distanciel', 'hybride'].map(k => `${C.mode === k ? '☒' : '☐'} ${MODE[k]}`).join('   ')]])}
  <h3>Évaluation</h3>
  ${champs([['Type d’évaluation', C.type_evaluation], ['Critères / référentiel', C.criteres || 'Grille construite en liant les contenus du programme et les acquis d’apprentissage (annexe A du kit).'],
    ['Jury d’évaluation', C.jury], ['Conditions de réussite', C.conditions_reussite || 'Chaque acquis d’apprentissage doit être atteint.']])}
  <h3>Responsabilités respectives</h3>
  ${champs([['Rôle de l’établissement', 'Organisme certificateur · garant pédagogique · signe l’attestation'],
    ['Rôle du partenaire', 'Prestataire de formation · mise à disposition des ressources · co-organisation logistique'], ['Financement', C.financement], ['Assurance qualité', C.assurance_qualite]])}
  <h3>Signatures des parties</h3>
  <div class="sig"><div><b>Pour l’établissement</b><br>Fait à ………………… le …………………<br>Nom et qualité : ${esc(etab.directeur || 'le directeur / la directrice')}<div class="ligne">Signature et cachet</div></div>
    <div><b>Pour le partenaire</b><br>Fait à ………………… le …………………<br>Nom et qualité : ……………………………<div class="ligne">Signature et cachet</div></div></div>`;
  const styles = STYLES_KIT;
  return envelopperDocument({ html: corps, titre: `Cahier des charges — ${E.intitule || projet.nom}`, styles, entete: false });
}

/* LE DESSIN DES PIÈCES DE MICROCERTIFICATION : le modèle Campus (bloc de titre pâle à angle, intertitres à angle, coins droits)
   aux couleurs et au logo du kit Microcertifications de la FeLSI. */
export const STYLES_KIT = `
  body { font-family: Inter, 'Helvetica Neue', Arial, sans-serif; color: #12233D; }
  .kit-tete { position: relative; display: flex; align-items: center; gap: 6mm; background: #EEF5FB; border-left: 1.2pt solid #0D2B4E; padding: 5mm 6mm 4.5mm 7mm; margin-bottom: 5mm; }
  .kit-tete::before { content: ""; position: absolute; left: -1.2pt; top: 0; width: 30mm; border-top: 1.2pt solid #0D2B4E; }
  .kit-tete .kt-txt { flex: 1; }
  .kit-tete .k { font-size: 7.5pt; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #1C7CC4; }
  .kit-tete .t { font-size: 17pt; font-weight: 800; color: #0D2B4E; margin: 1mm 0; line-height: 1.15; }
  .kit-tete .s { font-size: 9pt; color: #5E6B7A; }
  .kit-tete .kt-logo { display: flex; align-items: center; gap: 2.5mm; font-size: 7pt; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #1C7CC4; line-height: 1.35; }
  .kit-tete .kt-logo img { height: 15mm; }
  .intro { font-size: 9pt; background: #F4F8FC; border-left: 2.5pt solid #3DA0DC; padding: 3mm 4mm; }
  h2 { position: relative; font-size: 12.5pt; color: #0D2B4E; margin: 8mm 0 3mm; padding: 2.2mm 0 1.6mm 3.2mm; border-bottom: .6pt solid #D9E3EC; break-after: avoid; }
  h2::before { content: ""; position: absolute; left: 0; top: 0; width: 22mm; height: 6mm; border-top: 1.4pt solid #3DA0DC; border-left: 1.4pt solid #3DA0DC; }
  h3 { font-size: 10pt; color: #0D2B4E; margin: 4.5mm 0 2mm; padding-left: 2.5mm; border-left: 2pt solid #3DA0DC; break-after: avoid; }
  table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-bottom: 2mm; }
  table.kv th { text-transform: none; letter-spacing: 0; font-size: 9pt; width: 38%; text-align: left; vertical-align: top; background: #EEF5FB; color: #0D2B4E; font-weight: 700; padding: 2.2mm 3mm; border-bottom: .8mm solid #fff; }
  table.kv td { padding: 2.2mm 3mm; border-bottom: .4pt dotted #9FB3C8; }
  table.lst th { background: #EEF5FB; color: #5B7FA6; text-align: left; padding: 2mm 3mm; font-size: 7.2pt; letter-spacing: .08em; text-transform: uppercase; border-bottom: 1.4pt solid #0D2B4E; }
  table.lst td { padding: 2mm 3mm; border-bottom: .4pt solid #E4EFF8; }
  table.lst tr.t td { font-weight: 700; background: #F4F8FC; border-top: 1.2pt solid #0D2B4E; }
  .r { text-align: right; } .nw { white-space: nowrap; } .vide { color: #9FB3C8; }
  table.kv tr, table.lst tr, .kit-tete, .intro { break-inside: avoid; page-break-inside: avoid; }
  table.kv th, table.kv td { font-size: 9pt; line-height: 1.35; }
  h2 + table, h3 + table, h3 + p { break-before: avoid; }
  .sig { display: flex; gap: 6mm; font-size: 9pt; break-inside: avoid; }
  .sig > div { flex: 1; border: .4pt solid #C9D6E3; padding: 4mm; line-height: 1.7; }
  .sig .ligne { margin-top: 12mm; border-top: .4pt dotted #9FB3C8; color: #8A97A8; font-size: 8pt; }`;

// La liste des microcertifications, avec leur avancement (étape courante, étapes franchies).
export function listeMicro() {
  return db.prepare(`SELECT p.id, p.nom, p.donnees, p.modele, p.cree_par, p.cree_le, p.maj_le,
      (SELECT COUNT(*) FROM fwb_projet_dossier x WHERE x.projet_id = p.id) dossiers FROM fwb_projet p WHERE p.nature = 'micro' ORDER BY p.modele DESC, p.maj_le DESC`).all()
    .map(p => {
      const m = lireMicro(p.id, null);
      const d = lireDonnees(p);
      return { id: p.id, nom: p.nom, modele: !!p.modele, partenaire: d.volet_a?.partenaire || '', dossiers: p.dossiers, cree_par: p.cree_par, maj_le: p.maj_le,
        courante: m.courante, franchies: m.etapes.filter(e => e.complete).map(e => e.n) };
    });
}
export const ETAPES_KIT = () => ETAPES.map(({ n, phase, titre, qui, quoi, condition, optionnelle }) => ({ n, phase, titre, qui, quoi, condition, optionnelle: !!optionnelle }));

/* ── LA DÉLIVRANCE : APPRENANTS, GRILLE DU JURY, ATTESTATION, SUPPLÉMENT, QR, ENVOI ─────────────────────────────
   Un apprenant est une personne de la formation (étudiant de Lucie ou personnel du partenaire). Le jury coche chaque
   acquis atteint ou non ; la réussite exige que TOUS le soient. Délivrer donne un numéro et une référence : le QR mène à
   la vérification, qui ne montre AUCUN nom (le registre ne garde ni nom ni naissance : la preuve survit à l'effacement). */
export function migrerDelivrance() {
  if (!db.prepare(`PRAGMA table_info(fwb_projet)`).all().some(c => c.name === 'modele')) db.exec(`ALTER TABLE fwb_projet ADD COLUMN modele INTEGER NOT NULL DEFAULT 0`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS micro_apprenant (
      id INTEGER PRIMARY KEY AUTOINCREMENT, projet_id INTEGER NOT NULL REFERENCES fwb_projet(id) ON DELETE CASCADE,
      etudiant_id INTEGER, nom TEXT NOT NULL, prenom TEXT, sexe TEXT, naissance TEXT, lieu_naissance TEXT, pays_naissance TEXT,
      email TEXT, identifiant TEXT, transversales TEXT, cree_le TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS micro_eval (
      apprenant_id INTEGER NOT NULL REFERENCES micro_apprenant(id) ON DELETE CASCADE, rang INTEGER NOT NULL, atteint INTEGER NOT NULL,
      par TEXT, le TEXT DEFAULT (datetime('now')), PRIMARY KEY (apprenant_id, rang)
    );
    CREATE TABLE IF NOT EXISTS micro_attestation (
      id INTEGER PRIMARY KEY AUTOINCREMENT, projet_id INTEGER NOT NULL, apprenant_id INTEGER NOT NULL UNIQUE,
      numero TEXT NOT NULL, reference TEXT NOT NULL UNIQUE, delivree_le TEXT NOT NULL, delivree_par TEXT,
      envoyee_le TEXT, envoyee_a TEXT
    );
  `);
  // Une attestation délivrée ne s'efface pas — sauf un spécimen (modèle, apprenant d'essai), qui n'a jamais eu de valeur.
  db.exec(`DROP TRIGGER IF EXISTS micro_attestation_fige_d;
    CREATE TRIGGER micro_attestation_fige_d BEFORE DELETE ON micro_attestation WHEN OLD.reference NOT LIKE 'SPECIMEN%'
    BEGIN SELECT RAISE(ABORT, 'Une attestation délivrée ne s''efface pas.'); END;`);
  if (!db.prepare(`PRAGMA table_info(micro_apprenant)`).all().some(c => c.name === 'essai')) db.exec(`ALTER TABLE micro_apprenant ADD COLUMN essai INTEGER NOT NULL DEFAULT 0`);
}

export const TRANSVERSALES = ['Délégué·e des apprenants', 'Référent·e', 'Tuteur·rice', 'Travail en équipe', 'Communication', 'Autonomie', 'Esprit critique', 'Organisation'];
const acquisDe = d => (d.volet_c?.acquis || []).map(a => String(a || '').trim()).filter(Boolean);

export function listeApprenants(id) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id);
  if (!p) return null;
  const aa = acquisDe(lireDonnees(p));
  const evals = db.prepare(`SELECT e.* FROM micro_eval e JOIN micro_apprenant a ON a.id = e.apprenant_id WHERE a.projet_id = ?`).all(id);
  const atts = Object.fromEntries(db.prepare(`SELECT * FROM micro_attestation WHERE projet_id = ?`).all(id).map(a => [a.apprenant_id, a]));
  return db.prepare(`SELECT * FROM micro_apprenant WHERE projet_id = ? ORDER BY nom COLLATE NOCASE, prenom`).all(id).map(a => {
    const ev = Object.fromEntries(evals.filter(e => e.apprenant_id === a.id).map(e => [e.rang, !!e.atteint]));
    const notes = aa.map((_, i) => (i in ev ? ev[i] : null));
    const complet = aa.length > 0 && notes.every(v => v !== null);
    let trans = []; try { trans = JSON.parse(a.transversales || '[]'); } catch { /* */ }
    return { ...a, transversales: trans, evaluation: notes, decision: !complet ? null : notes.every(Boolean) ? 'reussi' : 'echec', attestation: atts[a.id] || null };
  });
}

const PERSO = ['nom', 'prenom', 'sexe', 'naissance', 'lieu_naissance', 'pays_naissance', 'email', 'identifiant'];
export function ajouterApprenant(id, x) {
  if (!db.prepare(`SELECT 1 FROM fwb_projet WHERE id = ?`).get(id)) return null;
  if (!String(x?.nom || '').trim()) throw Object.assign(new Error('Le nom est obligatoire.'), { status: 400 });
  const v = PERSO.map(k => (String(x[k] ?? '').trim().slice(0, 300) || null));
  return db.prepare(`INSERT INTO micro_apprenant (projet_id, ${PERSO.join(', ')}) VALUES (?, ${PERSO.map(() => '?').join(', ')})`).run(id, ...v).lastInsertRowid;
}
export function apprenantsDeLucie(id, etudiantIds) {
  const s = db.prepare(`SELECT id, nom, prenom, sexe, date_naissance, lieu_naissance, nationalite, email_ecole, email_perso FROM etudiant WHERE id = ?`);
  const deja = new Set(db.prepare(`SELECT etudiant_id FROM micro_apprenant WHERE projet_id = ? AND etudiant_id IS NOT NULL`).all(id).map(r => r.etudiant_id));
  const ins = db.prepare(`INSERT INTO micro_apprenant (projet_id, etudiant_id, nom, prenom, sexe, naissance, lieu_naissance, email, identifiant) VALUES (?,?,?,?,?,?,?,?,?)`);
  let n = 0;
  db.transaction(() => { for (const eid of etudiantIds) {
    const e = s.get(Number(eid)); if (!e || deja.has(e.id)) continue;
    ins.run(id, e.id, e.nom, e.prenom, e.sexe, e.date_naissance, e.lieu_naissance, e.email_ecole || e.email_perso, `LUCIE-${e.id}`); n++;
  } })();
  return n;
}
function apprenant(aid) { return db.prepare(`SELECT * FROM micro_apprenant WHERE id = ?`).get(aid); }
export function modifierApprenant(aid, x) {
  const a = apprenant(aid); if (!a) return false;
  if (db.prepare(`SELECT 1 FROM micro_attestation WHERE apprenant_id = ?`).get(aid) && PERSO.some(k => k in (x || {})))
    throw Object.assign(new Error('L’attestation est délivrée : l’identité ne se modifie plus.'), { status: 409 });
  const sets = [], vals = [];
  for (const k of PERSO) if (k in (x || {})) { sets.push(`${k} = ?`); vals.push(String(x[k] ?? '').trim().slice(0, 300) || null); }
  if (Array.isArray(x?.transversales)) { sets.push('transversales = ?'); vals.push(JSON.stringify(x.transversales.slice(0, 20).map(t => String(t).slice(0, 80)))); }
  if (sets.length) db.prepare(`UPDATE micro_apprenant SET ${sets.join(', ')} WHERE id = ?`).run(...vals, aid);
  return a.projet_id;
}
export function retirerApprenant(aid) {
  const a = apprenant(aid); if (!a) return null;
  if (a.essai) {
    db.prepare(`DELETE FROM micro_attestation WHERE apprenant_id = ?`).run(aid);
    db.prepare(`DELETE FROM micro_eval WHERE apprenant_id = ?`).run(aid);
    db.prepare(`DELETE FROM micro_apprenant WHERE id = ?`).run(aid);
    return a.projet_id;
  }
  if (db.prepare(`SELECT 1 FROM micro_attestation WHERE apprenant_id = ?`).get(aid)) throw Object.assign(new Error('Une attestation a été délivrée : l’apprenant ne se retire plus.'), { status: 409 });
  db.prepare(`DELETE FROM micro_apprenant WHERE id = ?`).run(aid);
  return a.projet_id;
}
export function evaluer(aid, rang, atteint, par) {
  const a = apprenant(aid); if (!a) return null;
  if (db.prepare(`SELECT 1 FROM micro_attestation WHERE apprenant_id = ?`).get(aid)) throw Object.assign(new Error('L’attestation est délivrée : la grille est close.'), { status: 409 });
  if (atteint === null) db.prepare(`DELETE FROM micro_eval WHERE apprenant_id = ? AND rang = ?`).run(aid, rang);
  else db.prepare(`INSERT INTO micro_eval (apprenant_id, rang, atteint, par) VALUES (?,?,?,?) ON CONFLICT(apprenant_id, rang) DO UPDATE SET atteint = excluded.atteint, par = excluded.par, le = datetime('now')`)
    .run(aid, rang, atteint ? 1 : 0, par);
  return a.projet_id;
}

// Les périodes des UE retenues (dossiers de la base ou de Lucie), sans passer par l'index du moteur.
function periodesDuProjet(id) {
  let t = 0;
  for (const { ref } of db.prepare(`SELECT ref FROM fwb_projet_dossier WHERE projet_id = ?`).all(id)) {
    const m = /^lucie:(\d+):(.+)$/.exec(ref);
    const r = m ? db.prepare(`SELECT ue_per_etudiants p FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1`).get(Number(m[1]), m[2])
      : db.prepare(`SELECT per_eleves p FROM fwb_dossier WHERE id = ? AND type = 'ue'`).get(Number(ref));
    t += Number(r?.p) || 0;
  }
  return t || null;
}
// Ce qui manque encore pour délivrer : les éléments européens et ce que la pièce imprime.
export function manquesDelivrance(id, projet = null) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id);
  const m = lireMicro(id, projet || { totaux: { periodes: periodesDuProjet(id) } }), d = lireDonnees(p);
  const manques = m.europeens.filter(e => !e.ok).map(e => e.nom);
  if (!acquisDe(d).length) manques.push('les acquis d’apprentissage (volet C)');
  if (!String(d.volet_c?.president || '').trim()) manques.push('le président ou la présidente du jury (étape 8)');
  return manques;
}

const aujourdhui = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
export async function delivrer(id, par, projet) {
  refuserModele(id);
  const manques = manquesDelivrance(id, projet);
  if (manques.length) throw Object.assign(new Error(`Il manque, avant de délivrer : ${manques.join(' ; ')}.`), { status: 409 });
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id), d = lireDonnees(p);
  const { enregistrerPiece } = await import('./authentique.js');
  const base = String(d.europe?.code_mc || '').trim() || `MC/${(projet?.dossiers || []).filter(x => x.type === 'ue').map(x => String(x.code || '').replace(/\s+/g, '').slice(0, 6)).join('-') || id}-V1`;
  const prets = listeApprenants(id).filter(a => a.decision === 'reussi' && !a.attestation);
  let rang = db.prepare(`SELECT COUNT(*) n FROM micro_attestation WHERE projet_id = ? AND reference NOT LIKE 'SPECIMEN%'`).get(id).n;
  const crypto = await import('crypto');
  const ins = db.prepare(`INSERT INTO micro_attestation (projet_id, apprenant_id, numero, reference, delivree_le, delivree_par) VALUES (?,?,?,?,?,?)`);
  const jour = aujourdhui();
  for (const a of prets) {
    rang += 1;
    // Un apprenant d'essai reçoit un SPÉCIMEN : numéro et référence d'essai, rien au registre des pièces authentiques.
    if (a.essai) { ins.run(id, a.id, `${base}/ESSAI-${a.id}`, `SPECIMEN-ESSAI-${crypto.randomBytes(4).toString('hex').toUpperCase()}`, jour, par); rang -= 1; continue; }
    const reference = `MC-${jour.slice(0, 4)}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    ins.run(id, a.id, `${base}/${String(rang).padStart(4, '0')}`, reference, jour, par);
    enregistrerPiece({ reference, nature: 'Attestation de microcertification', objet: d.europe?.intitule || p.nom, personne: null, date: jour });
  }
  db.prepare(`INSERT INTO micro_journal (projet_id, geste, detail, par) VALUES (?, 'delivrance', ?, ?)`).run(id, `${prets.length} attestation(s)`, par);
  return prets.length;
}

/* ── LES DEUX PIÈCES PAR APPRENANT : L'ATTESTATION (modèle de Charles) ET LE SUPPLÉMENT EUROPASS ────────────── */
export async function documentDelivrance(id, projet, { apprenants = null, supplement = true, specimen = false } = {}) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id);
  if (!p) return null;
  const d = lireDonnees(p), A = d.volet_a || {}, C = d.volet_c || {}, E = d.europe || {};
  const { envelopperDocument } = await import('./document.js');
  const { identiteEtablissement } = await import('../routes/config.js');
  const { logoCourant, signatureCourante, cachetCourant } = await import('./identite.js');
  const { qrSvg, urlVerification } = await import('./authentique.js');
  const { anneeDeTravail } = await import('../helpers/annee.js');
  let etab = {}; try { etab = identiteEtablissement() || {}; } catch { /* */ }
  let annee = ''; try { annee = anneeDeTravail(); } catch { /* */ }
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fr = x => (x ? String(x).slice(0, 10).split('-').reverse().join('/') : '……');
  const ues = (projet?.dossiers || []).filter(x => x.type === 'ue');
  const codes = ues.map(u => u.code || (/^lucie:(\d+)/.exec(u.ref || '')?.[1] ? `UE ${/^lucie:(\d+)/.exec(u.ref)[1]}` : '')).filter(Boolean).join(', ') || '……';
  const aa = acquisDe(d), ch = charge(d, projet?.totaux?.periodes || null);
  const MODE = { presentiel: 'présentiel', distanciel: 'à distance', hybride: 'hybride' }[C.mode] || '……';
  const intitule = E.intitule || p.nom;
  const ville = etab.ville || 'Anderlecht';
  const liste = (apprenants || listeApprenants(id).filter(a => a.attestation || specimen));
  const pages = liste.map(a => {
    const att = a.attestation || { numero: `${E.code_mc || 'MC/…'}/0000`, reference: 'SPÉCIMEN', delivree_le: aujourdhui() };
    const ne = a.sexe === 'F' ? 'née' : a.sexe === 'M' ? 'né' : 'né·e';
    const spec = /^SP[ÉE]CIMEN/.test(att.reference);
    const qr = spec ? '' : qrSvg(urlVerification(att.reference));
    const attestation = `<section class="mc-att">
      <div class="mc-bandeau"><img class="mc-logo" src="${logoCourant()}" alt=""><div class="mc-cf">Communauté française de Belgique<br><b>${esc(etab.nom || 'Établissement d’enseignement pour adultes')}</b></div></div>
      <div class="mc-titre"><div class="k">Enseignement ${ch.superieur ? 'supérieur' : 'secondaire'} pour adultes</div><h1>Attestation de microcertification</h1></div>
      <p class="mc-vu">Vu le décret du 16 avril 1991 organisant l’Enseignement pour Adultes ;<br>Vu la Recommandation du Conseil de l’Union européenne du 16 juin 2022 relative à une approche européenne des microcertifications (2022/C 243/02) ;</p>
      <p>Nous, Président·e et Membres du jury chargé de l’évaluation, déclarons que</p>
      <p class="mc-nom">${esc(String(a.nom || '').toUpperCase())} ${esc(a.prenom || '')}${a.sexe ? ` (${esc(a.sexe)})` : ''}</p>
      <p>${ne} à ${esc(a.lieu_naissance || '……')}${a.pays_naissance ? ` (${esc(a.pays_naissance)})` : ''}, le ${fr(a.naissance)},</p>
      <p>a suivi les activités d’apprentissage du ou des dossiers pédagogiques ${esc(codes)}, domaine « ${esc(A.domaine_formation || '……')} », organisées par ${esc(etab.nom || '……')}, a satisfait à l’évaluation de l’ensemble des acquis d’apprentissage et obtient, en l’année ${esc(annee)}, la microcertification <b>${esc(att.numero)}</b> :</p>
      <p class="mc-intitule">${esc(intitule)}</p>
      <p>Épreuve réussie.</p>
      <p class="mc-foi">En foi de quoi, nous lui avons délivré la présente attestation. Les acquis d’apprentissage, le niveau, la charge de travail, la forme de participation, le type d’évaluation et l’assurance qualité sont détaillés dans le Supplément Europass qui l’accompagne. Cette attestation n’atteste d’aucun grade académique.</p>
      <p class="mc-fait">Fait à ${esc(ville)}, le ${fr(att.delivree_le)}.</p>
      <div class="mc-sig">
        <div><b>Le / La Président·e du jury,</b><div class="mc-sig-l"></div>${esc(C.president || '')}</div>
        <div><b>Le Directeur / La Directrice,</b><div class="mc-sig-l"><img src="${signatureCourante()}" alt="" class="mc-signature"></div>${esc(etab.directeur || '')}</div>
        <div><b>Cachet de l’établissement</b><div class="mc-sig-l"><img src="${cachetCourant()}" alt="" class="mc-cachet"></div></div>
        <div><b>Le / La titulaire,</b><div class="mc-sig-l"></div>${esc(a.prenom || '')} ${esc(String(a.nom || '').toUpperCase())}</div>
      </div>
      <div class="mc-auth">${qr ? `<div class="mc-qr">${qr}</div>` : ''}<div><b>Identifiant ${esc(att.numero)}</b><br>${spec ? 'SPÉCIMEN — pièce sans valeur : à la délivrance réelle, un QR mène ici à la vérification, sans aucun nom.' : `Pièce vérifiable · réf. ${esc(att.reference)}<br><span>${esc(urlVerification(att.reference))}</span>`}</div></div>
    </section>`;
    const trans = (a.transversales || []).length ? `<p><b>Compétences transversales attestées :</b> ${a.transversales.map(esc).join(' · ')}.</p>` : '';
    const sup = !supplement ? '' : `<section class="mc-sup">
      <div class="mc-sup-tete"><div>BELGIQUE · FÉDÉRATION WALLONIE-BRUXELLES · ENSEIGNEMENT POUR ADULTES</div>
        <h2>Supplément descriptif de la microcertification (*)</h2><div class="s">Microcertification ${esc(att.numero)} — accompagne l’attestation réf. ${esc(att.reference)}</div></div>
      <h3>1. Intitulé de la microcertification</h3><p>${esc(intitule)}</p>
      <h3>2. Traduction de l’intitulé</h3><p>${esc(E.intitule_en || '—')} <i>(cette traduction n’a pas de valeur légale)</i></p>
      <h3>3. Profil des aptitudes et compétences</h3><p>À l’issue de la microcertification, le ou la titulaire est capable de :</p>
      <ul>${aa.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${trans}
      ${(d.esco?.competences || []).length ? `<p><b>Correspondance avec la classification européenne ESCO :</b> ${d.esco.competences.map(x => esc(x.titre)).join(' · ')}.</p>` : ''}
      <h3>4. Éventail des professions accessibles</h3><p>${esc(E.professions || '—')}</p>
      ${(d.esco?.metiers || []).length ? `<p><b>Métiers ESCO :</b> ${d.esco.metiers.map(x => esc(x.titre)).join(' · ')}.</p>` : ''}
      <h3>5. Base officielle de la microcertification</h3>
      <table class="kv">
        <tr><th>Organisme délivrant</th><td>${esc(etab.nom || '')}, établissement d’enseignement pour adultes subventionné par la Fédération Wallonie-Bruxelles</td></tr>
        <tr><th>Autorité chargée de la reconnaissance</th><td>Fédération Wallonie-Bruxelles — Direction de l’Enseignement pour adultes</td></tr>
        <tr><th>Niveau</th><td>${esc([E.niveau_cec && `CEC ${E.niveau_cec}`, E.niveau_cfc && `CFC ${E.niveau_cfc}`].filter(Boolean).join(' · ') || 'non positionné')}</td></tr>
        <tr><th>Conditions d’octroi</th><td>${esc(C.conditions_reussite || 'Réussite de l’épreuve finale portant sur tous les acquis d’apprentissage.')}</td></tr>
        <tr><th>Accès au niveau suivant</th><td>${esc(E.empilabilite || '—')}</td></tr>
        <tr><th>Accords internationaux</th><td>${esc(E.accords || 'néant')}</td></tr>
        <tr><th>Base légale</th><td>Décret du 16 avril 1991 organisant l’Enseignement pour Adultes ; Recommandation du Conseil de l’UE du 16 juin 2022 (2022/C 243/02) ; dossiers pédagogiques ${esc(codes)}</td></tr>
      </table>
      <h3>6. Modes d’obtention</h3>
      <table class="lst"><thead><tr><th>Enseignement et formation</th><th class="r">Durée</th></tr></thead><tbody>
        <tr><td>Enseignement et formation dispensés dans l’établissement</td><td class="r">${ch.contact != null ? `${String(ch.contact).replace('.', ',')} h · ${ch.periodes} périodes` : '—'}</td></tr>
        <tr><td>Travail personnel, étude comprise</td><td class="r">${ch.autonome != null ? `${String(ch.autonome).replace('.', ',')} h` : '—'}</td></tr>
        <tr class="t"><td>Durée totale</td><td class="r">${ch.total != null ? `${String(ch.total).replace('.', ',')} h` : '—'}</td></tr>
      </tbody></table>
      <table class="kv">
        <tr><th>Crédits ECTS</th><td>${ch.superieur && ch.ects != null ? String(ch.ects).replace('.', ',') : 'non applicable (enseignement secondaire)'}</td></tr>
        <tr><th>Forme de participation</th><td>${esc(MODE)}</td></tr>
        <tr><th>Type d’évaluation</th><td>${esc(C.type_evaluation || '—')}</td></tr>
        <tr><th>Assurance qualité</th><td>${esc(C.assurance_qualite || '—')}</td></tr>
        <tr><th>Conditions d’admission</th><td>${esc(C.prerequis || '—')}</td></tr>
      </table>
      <h3>7. Informations complémentaires</h3>
      <p>${A.partenaire ? `Formation organisée en partenariat avec ${esc(A.partenaire)}. ` : ''}Langue d’enseignement : ${esc(E.langue || 'français')}. Dossiers pédagogiques de référence : ${esc(codes)} — disponibles sur demande auprès de l’établissement.${E.informations ? ` ${esc(E.informations)}` : ''}</p>
      <p class="mc-fait">Fait à ${esc(ville)}, le ${fr(att.delivree_le)}. — ${esc(etab.directeur || '')}, directeur / directrice</p>
      <p class="mc-note">(*) Ce document fournit des informations complémentaires sur le certificat ; il n’a en lui-même aucune valeur légale. Le format de la description est basé sur la Résolution du Conseil 93/C 49/01 du 3 décembre 1992 relative à la transparence des qualifications et sur la Décision (UE) 2018/646 relative à Europass. Plus d’informations : europass.europa.eu</p>
    </section>`;
    return attestation + sup;
  });
  const html = pages.join('<div class="saut"></div>') || '<p>Aucune attestation délivrée.</p>';
  const doc = envelopperDocument({ html, titre: `Microcertification — ${intitule}`, styles: STYLES_KIT + STYLES_DELIVRANCE, entete: false });
  const essai = liste.length > 0 && liste.every(a => a.essai);
  if (essai && !p.modele) { const { poserSpecimen } = await import('./filigraneDocument.js'); return poserSpecimen(await doc, 'SPÉCIMEN — ESSAI'); }
  if (!p.modele && !specimen) return doc;
  const { poserSpecimen } = await import('./filigraneDocument.js');
  return poserSpecimen(await doc, p.modele ? 'SPÉCIMEN — MODÈLE' : 'SPÉCIMEN');
}

export const STYLES_DELIVRANCE = `
  .mc-att { border: .5mm solid #0D2B4E; outline: .3mm solid #0D2B4E; outline-offset: 1.2mm; padding: 8mm 10mm 7mm; font-size: 10pt; line-height: 1.45; break-inside: avoid; }
  .mc-bandeau { display: flex; align-items: center; justify-content: space-between; border-bottom: 1.2pt solid #0D2B4E; padding-bottom: 3mm; margin-bottom: 4mm; }
  .mc-logo { height: 15mm; } .mc-cf { text-align: right; font-size: 8.5pt; color: #5E6B7A; } .mc-cf b { color: #0D2B4E; font-size: 9.5pt; }
  .mc-titre { text-align: center; margin-bottom: 4mm; } .mc-titre .k { font-size: 7.5pt; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; color: #1C7CC4; }
  .mc-titre h1 { font-size: 17pt; color: #0D2B4E; margin: 1mm 0 0; text-transform: uppercase; letter-spacing: .04em; }
  .mc-vu { font-size: 8.5pt; color: #3A4A5E; }
  .mc-nom { font-size: 14pt; font-weight: 800; color: #0D2B4E; text-align: center; margin: 2mm 0; }
  .mc-intitule { font-size: 15pt; font-weight: 800; color: #0D2B4E; text-align: center; text-transform: uppercase; margin: 3mm 0; padding: 3mm; background: #EEF5FB; border-left: 1.2pt solid #0D2B4E; }
  .mc-foi { font-size: 9pt; } .mc-fait { margin-top: 3mm; }
  .mc-sig { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; font-size: 8.5pt; margin-top: 4mm; }
  .mc-sig-l { height: 17mm; display: flex; align-items: center; } .mc-signature { max-height: 15mm; max-width: 100%; } .mc-cachet { max-height: 17mm; }
  .mc-auth { display: flex; gap: 4mm; align-items: center; border-top: .4pt solid #C9D6E3; margin-top: 4mm; padding-top: 3mm; font-size: 8pt; color: #3A4A5E; }
  .mc-auth span { color: #8A97A8; word-break: break-all; } .mc-qr svg { width: 19mm; height: 19mm; display: block; }
  .mc-sup { font-size: 9pt; break-before: page; }
  .mc-sup-tete { background: #0D2B4E; color: #fff; padding: 5mm 6mm; margin-bottom: 4mm; } .mc-sup-tete > div:first-child { font-size: 7pt; letter-spacing: .14em; color: #9CC9EC; font-weight: 800; }
  .mc-sup-tete h2 { font-size: 13pt; margin: 1.5mm 0 1mm; color: #fff; border: 0; padding: 0; } .mc-sup-tete h2::before { display: none; } .mc-sup-tete .s { font-size: 8.5pt; color: #C9DAEA; }
  .mc-sup h3 { margin-top: 4mm; } .mc-sup ul { margin: 1mm 0 2mm; padding-left: 5mm; } .mc-sup li { margin: .8mm 0; }
  .mc-note { font-size: 7.5pt; color: #5E6B7A; margin-top: 4mm; }`;

export async function envoyerAttestations(id, projet, par) {
  refuserModele(id);
  const { envoyerEmail } = await import('../services/mailer.js');
  const { rendrePdf } = await import('../services/pdf.js');
  let etab = {}; try { etab = (await import('../routes/config.js')).identiteEtablissement() || {}; } catch { /* */ }
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id), d = lireDonnees(p);
  const intitule = d.europe?.intitule || p.nom;
  const aEnvoyer = listeApprenants(id).filter(a => a.attestation && !a.attestation.envoyee_le && a.email);
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const fait = [], echecs = [];
  for (const a of aEnvoyer) {
    try {
      const html = await documentDelivrance(id, projet, { apprenants: [a] });
      const pdf = await rendrePdf(html);
      const corps = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #D9E3EC">
        <div style="background:#0D2B4E;color:#fff;padding:16px 22px"><div style="font-size:11px;letter-spacing:.14em;color:#9CC9EC;font-weight:bold">ENSEIGNEMENT POUR ADULTES</div>
          <div style="font-size:18px;font-weight:bold;margin-top:4px">${esc(etab.nom || '')}</div></div>
        <div style="padding:20px 22px;color:#12233D;font-size:14px;line-height:1.5">
          <p>Bonjour ${esc(a.prenom || '')},</p>
          <p>Félicitations : vous obtenez la microcertification <b>${esc(intitule)}</b>.</p>
          <p>Vous trouverez en pièce jointe votre attestation et son Supplément Europass. Son authenticité se vérifie par le QR imprimé sur l’attestation (référence ${esc(a.attestation.reference)}) ; la vérification ne montre aucune donnée personnelle.</p>
          <p style="color:#5E6B7A;font-size:12px">Conservez ce document : il est la preuve de vos acquis d’apprentissage, lisible partout en Europe.</p></div></div>`;
      await envoyerEmail({ to: a.email, subject: `${a.essai ? '[ESSAI] ' : ''}Votre microcertification — ${intitule}`, html: corps,
        attachments: [{ filename: `Microcertification_${String(a.nom).toUpperCase()}_${a.prenom || ''}.pdf`.replace(/\s+/g, '_'), content: pdf }] });
      db.prepare(`UPDATE micro_attestation SET envoyee_le = datetime('now'), envoyee_a = ? WHERE apprenant_id = ?`).run(a.email, a.id);
      fait.push(a.id);
    } catch (e) { echecs.push(`${a.nom} ${a.prenom || ''} : ${e.message}`); }
  }
  db.prepare(`INSERT INTO micro_journal (projet_id, geste, detail, par) VALUES (?, 'envoi', ?, ?)`).run(id, `${fait.length} envoyée(s)`, par);
  return { envoyes: fait.length, echecs, sans_adresse: listeApprenants(id).filter(a => a.attestation && !a.email).length };
}

/* ── LE MODÈLE : « SOINS DE PLAIES », DE BOUT EN BOUT ──────────────────────────────────────────────────────────
   Une microcertification exemplaire, composée à partir de l'UE de soins de plaies de Lucie (UE 331, 48 périodes) et
   parcourue jusqu'au bout : les neuf étapes franchies, les volets écrits, des apprenants FICTIFS évalués et leurs
   attestations — toutes SPÉCIMEN : rien n'entre au registre des pièces authentiques, rien ne part par courriel. La direction
   le corrige comme une autre microcertification ; tant qu'elle n'y a pas touché, il se recompose au démarrage quand sa version
   change, sinon jamais. La FeLSI le lit par son lien, en lecture. */
const VERSION_MODELE = '5';
export const estModele = id => !!db.prepare(`SELECT modele FROM fwb_projet WHERE id = ?`).get(id)?.modele;
let enComposition = false;
export function refuserModele(id) {
  if (estModele(id) && !enComposition) throw Object.assign(new Error('Le modèle ne délivre ni n’envoie de vraies attestations : ses attestations restent des spécimens.'), { status: 409 });
}

const APPRENANTS_MODELE = [
  { nom: 'Exemple', prenom: 'Camille', sexe: 'F', naissance: '1988-03-14', lieu_naissance: 'Liège', pays_naissance: 'Belgique', trans: ['Délégué·e des apprenants', 'Communication'] },
  { nom: 'Modèle', prenom: 'Sam', sexe: 'M', naissance: '1979-11-02', lieu_naissance: 'Namur', pays_naissance: 'Belgique', trans: ['Tuteur·rice', 'Travail en équipe'] },
  { nom: 'Fictif', prenom: 'Inès', sexe: 'F', naissance: '1992-06-21', lieu_naissance: 'Charleroi', pays_naissance: 'Belgique', trans: ['Référent·e', 'Esprit critique'] },
  { nom: 'Spécimen', prenom: 'Noah', sexe: 'M', naissance: '1985-09-30', lieu_naissance: 'Mons', pays_naissance: 'Belgique', trans: ['Autonomie'], echec: 1 },
];

export async function poserModele() {
  const fait = db.prepare(`SELECT valeur FROM lucie_config WHERE cle = 'micro_modele_version'`).get()?.valeur;
  const existant = db.prepare(`SELECT id FROM fwb_projet WHERE modele = 1`).get();
  if (existant && fait === VERSION_MODELE) return existant.id;
  // Retouché par la direction (un geste qui n'est pas celui de Lucie) : il n'est plus jamais recomposé d'office.
  if (existant && db.prepare(`SELECT 1 FROM micro_journal WHERE projet_id = ? AND par <> 'Lucie (modèle)' LIMIT 1`).get(existant.id)) {
    db.prepare(`INSERT INTO lucie_config (cle, valeur) VALUES ('micro_modele_version', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur`).run(VERSION_MODELE);
    return existant.id;
  }
  // L'UE de Lucie, sinon (base sans elle) le meilleur dossier de soins de plaies de la base, son texte lu.
  let ref = null, nomUE = 'Soins de plaies', annee = '';
  try {
    const u = db.prepare(`SELECT ue_num, annee_scolaire, ue_nom FROM ue WHERE TRIM(COALESCE(ue_dp, '')) <> ''
        AND (ue_num = 331 OR ue_nom LIKE '%plaie%') ORDER BY (ue_num = 331) DESC, annee_scolaire DESC LIMIT 1`).get();
    if (u) { ref = `lucie:${u.ue_num}:${u.annee_scolaire}`; nomUE = u.ue_nom || nomUE; annee = u.annee_scolaire; }
  } catch { /* */ }
  if (!ref) {
    const f = db.prepare(`SELECT id, libelle FROM fwb_dossier WHERE type = 'ue' AND libelle LIKE '%plaie%' AND per_eleves <= 162
        ORDER BY (texte IS NOT NULL) DESC, date_approbation DESC LIMIT 1`).get();
    if (f) { ref = String(f.id); nomUE = f.libelle; }
  }
  if (!ref) return null;
  const { creerProjet, garderDossiers, lireProjet } = await import('./moteurDossiers.js');
  const par = 'Lucie (modèle)';
  let id;
  if (existant) {
    // Le modèle se recompose : ses attestations (spécimens) partent avec lui — le déclencheur protège les vraies.
    db.exec(`DROP TRIGGER IF EXISTS micro_attestation_fige_d`);
    db.prepare(`DELETE FROM micro_attestation WHERE projet_id = ?`).run(existant.id);
    migrerDelivrance();
    db.prepare(`DELETE FROM micro_eval WHERE apprenant_id IN (SELECT id FROM micro_apprenant WHERE projet_id = ?)`).run(existant.id);
    for (const t of ['micro_apprenant', 'micro_coche', 'fwb_projet_dossier']) db.prepare(`DELETE FROM ${t} WHERE projet_id = ?`).run(existant.id);
    // Recomposé EN PLACE : même identifiant, si bien que le lien partagé avec la FeLSI reste valable.
    db.prepare(`UPDATE fwb_projet SET donnees = NULL, maj_le = datetime('now') WHERE id = ?`).run(existant.id);
    id = existant.id;
  } else {
    id = creerProjet({ nom: 'Soins de plaies', nature: 'micro',
      description: 'Le modèle : une microcertification parcourue de bout en bout, à partir de l’UE de soins de plaies de Lucie.' }, par);
  }
  db.prepare(`UPDATE fwb_projet SET modele = 1 WHERE id = ?`).run(id);
  enComposition = true;
  try {
  garderDossiers(id, [ref], par);
  const projet = lireProjet(id);
  let acquis = acquisDesUE(projet).flatMap(u => u.acquis);
  const mu = /^lucie:(\d+):/.exec(ref);
  if (!acquis.length && mu) acquis = acquisDesUE({ dossiers: [{ type: 'ue', ref, code: '', libelle: nomUE }] }).flatMap(u => u.acquis);
  const per = periodesDuProjet(id) || 48;
  // LE DOSSIER PÉDAGOGIQUE FAIT FOI : finalités, capacités préalables, degré de maîtrise et cours viennent de lui.
  let dp = {}, coursUE = [];
  if (mu) {
    try {
      const { rubriquesDuDossier } = await import('./texteDossier.js');
      coursUE = db.prepare(`SELECT cours_nom, cours_per FROM cours WHERE ue_num = ? AND annee_scolaire = ? ORDER BY cours_code`).all(Number(mu[1]), annee);
      const texte = db.prepare(`SELECT ue_dp FROM ue WHERE ue_num = ? AND annee_scolaire = ?`).get(Number(mu[1]), annee)?.ue_dp || '';
      dp = rubriquesDuDossier(texte, coursUE.map(c => c.cours_nom));
    } catch { /* dossier illisible : les textes d'exemple restent */ }
  }
  const nettoyer = t => String(t || '').split('\n').map(l => l.replace(/^#+\s*/, '').trim()).filter(Boolean).join('\n');
  const rub = debut => { const k = Object.keys(dp).find(x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').startsWith(debut)); return k ? dp[k] : ''; };
  const finalitesDP = nettoyer(rub('finalit')), prealablesDP = nettoyer(rub('capacites prealables')), degreDP = nettoyer(rub('degre de maitrise'));
  const activitesDP = coursUE.length ? coursUE.map(c => `${c.cours_nom}${c.cours_per ? ` (${c.cours_per} périodes)` : ''}`).join(' ; ') : '';
  enregistrerMicro(id, {
    volet_a: {
      partenaire: 'Un réseau hospitalier partenaire (exemple)',
      domaine_services: 'Soins de santé — soins infirmiers',
      domaine_formation: 'Soins de plaies',
      competences: acquis.length ? acquis.join('\n') : 'Évaluer une plaie aiguë ou chronique ; choisir et poser le pansement adapté selon le stade de cicatrisation ; prévenir et dépister l’infection ; tracer les soins dans le dossier du patient ; éduquer le patient et son entourage.',
      temps: `${per} périodes, réparties sur huit semaines, en soirée, compatibles avec le travail en service.`,
      dates: 'De février à avril, avec une épreuve en mai.',
      conditions: 'Cours et laboratoires dans les locaux de l’établissement ; mises en situation dans un service du partenaire.',
    },
    volet_b: {
      finalites: finalitesDP || `Celles du dossier pédagogique de l’UE « ${nomUE} ».`,
      activites: activitesDP || 'Les activités d’enseignement du dossier pédagogique.',
      cout: 'Droit d’inscription de l’enseignement pour adultes ; matériel de laboratoire mis à disposition par le partenaire.',
    },
    volet_c: {
      acquis,
      public: 'Infirmiers et infirmières en fonction, titulaires du titre requis pour exercer.',
      niveau_entree: 'Bachelier infirmier responsable de soins généraux ou brevet d’infirmier hospitalier.',
      prerequis: prealablesDP || 'Les capacités préalables du dossier pédagogique.',
      places: '16',
      mode: 'hybride',
      type_evaluation: 'Épreuve pratique devant jury : prise en charge d’une plaie sur cas simulé, avec justification orale des choix.',
      criteres: degreDP || 'Le degré de maîtrise du dossier pédagogique.',
      jury: 'Le chargé ou la chargée de cours, un membre de la direction et un infirmier ou une infirmière référent·e plaies du partenaire.',
      president: 'Charles SOHET',
      conditions_reussite: 'Chaque acquis d’apprentissage doit être atteint : il n’y a pas de compensation entre acquis.',
      financement: 'Organisée dans la dotation de l’établissement ; aucun frais supplémentaire pour l’apprenant hors droit d’inscription.',
      assurance_qualite: 'Inspection de la Fédération Wallonie-Bruxelles ; Conseil des études ; évaluation de la formation par les apprenants et le partenaire ; démarche qualité AEQES de l’établissement.',
    },
    charge: { periodes: String(per), coefficient: '1', niveau: 'sup' },
    europe: {
      intitule: 'Soins de plaies', intitule_en: 'Wound care', code_mc: 'MC/331-IIP-V1', niveau_cec: '6', niveau_cfc: '6',
      langue: 'Français',
      professions: 'Infirmier ou infirmière référent·e en soins de plaies ; infirmier ou infirmière de soins à domicile ; infirmier ou infirmière en service hospitalier.',
      empilabilite: `Capitalisable : l’UE « ${nomUE} » s’intègre aux cursus de l’établissement et se valorise vers une spécialisation.`,
      accords: 'Néant.',
      informations: 'Microcertification conçue selon le kit opérationnel du réseau FeLSI et la Recommandation du Conseil de l’UE du 16 juin 2022.',
    },
  }, par);
  // Les correspondances ESCO du modèle, choisies à la main parmi les réponses de l'API ESCO (décembre 2026).
  { const pd = lireDonnees(db.prepare(`SELECT donnees FROM fwb_projet WHERE id = ?`).get(id));
    pd.esco = {
      competences: [
        { uri: 'http://data.europa.eu/esco/skill/1c6736c2-77de-419c-9b84-8932e15abc21', titre: 'soigner une plaie', titre_en: 'carry out wound care' },
        { uri: 'http://data.europa.eu/esco/skill/fa845322-85c4-42cb-b230-c1d43d308f02', titre: 'poser des pansements', titre_en: '' },
        { uri: 'http://data.europa.eu/esco/skill/6d13053b-ee35-492c-8976-8178420df398', titre: 'contrôle des infections', titre_en: '' },
        { uri: 'http://data.europa.eu/esco/skill/cde53fc6-f5e9-4439-8b91-a53da0c01d34', titre: 'donner des consignes de soins', titre_en: '' },
      ],
      metiers: [
        { uri: 'http://data.europa.eu/esco/occupation/8d3e8aaa-791b-4c75-a465-f3f827028f50', titre: 'infirmier de soins généraux/infirmière de soins généraux', titre_en: '' },
        { uri: 'http://data.europa.eu/esco/occupation/18e14e61-495b-44cc-a7c6-df4c625934ba', titre: 'infirmier spécialiste/infirmière spécialiste', titre_en: '' },
      ],
    };
    db.prepare(`UPDATE fwb_projet SET donnees = ? WHERE id = ?`).run(JSON.stringify(pd), id); }
  for (const e of ETAPES) for (const [k] of e.elements) cocher(id, `${e.n}.${k}`, true, par);
  cocher(id, '4.sans_objet', true, par);
  // Des apprenants fictifs, évalués : trois réussites délivrées en spécimen, un échec (un acquis non atteint).
  const jour = aujourdhui();
  let rang = 0;
  for (const a of APPRENANTS_MODELE) {
    const aid = ajouterApprenant(id, { ...a, email: '', identifiant: 'MODÈLE' });
    modifierApprenant(aid, { transversales: a.trans });
    acquis.forEach((_, i) => evaluer(aid, i, !(a.echec != null && i === a.echec % Math.max(acquis.length, 1)), par));
    if (a.echec == null) {
      rang += 1;
      db.prepare(`INSERT INTO micro_attestation (projet_id, apprenant_id, numero, reference, delivree_le, delivree_par) VALUES (?,?,?,?,?,?)`)
        .run(id, aid, `MC/331-IIP-V1/${String(rang).padStart(4, '0')}`, `SPECIMEN-${id}-${rang}`, jour, par);
    }
  }
  } finally { enComposition = false; }
  db.prepare(`INSERT INTO lucie_config (cle, valeur) VALUES ('micro_modele_version', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur`).run(VERSION_MODELE);
  return id;
}

/* ── LE LIEN SECRET DU MODÈLE (pour le Président de la FeLSI, sans compte Lucie) ────────────────────────────────
   Même mécanique que le lien des salles du campus : la base ne garde que l'empreinte du jeton et celle du code
   (scrypt salé) ; 8 codes faux en 15 minutes par lien et par adresse ferment la porte un quart d'heure. Un nouveau lien
   révoque l'ancien. Le lien n'ouvre QUE le modèle, en lecture. */
const empreinteJeton = j => crypto.createHash('sha256').update(String(j)).digest('hex');
const normCodeLien = c => String(c || '').toLowerCase().replace(/[\s./\-_]/g, '');
const empreinteCodeLien = (code, sel = crypto.randomBytes(16).toString('hex')) => `${sel}:${crypto.scryptSync(normCodeLien(code), sel, 32).toString('hex')}`;
const codeJusteLien = (code, stocke) => {
  const [sel, h] = String(stocke || '').split(':'); if (!sel || !h) return false;
  const x = crypto.scryptSync(normCodeLien(code), sel, 32), y = Buffer.from(h, 'hex');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
export function migrerLienMicro() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS micro_lien (id INTEGER PRIMARY KEY AUTOINCREMENT, projet_id INTEGER NOT NULL, empreinte TEXT NOT NULL UNIQUE,
      code_empreinte TEXT NOT NULL, cree_par TEXT, cree_le TEXT DEFAULT (datetime('now')), revoque_le TEXT, acces INTEGER NOT NULL DEFAULT 0, dernier_acces TEXT);
    CREATE TABLE IF NOT EXISTS micro_lien_essai (lien_id INTEGER NOT NULL, ip TEXT, le TEXT DEFAULT (datetime('now')));`);
}
export function nouveauLienMicro(projetId, code, par) {
  if (!estModele(projetId)) throw Object.assign(new Error('Seul le modèle se partage par un lien.'), { status: 409 });
  if (normCodeLien(code).length < 6) throw Object.assign(new Error('Le code d’accès compte au moins six caractères.'), { status: 400 });
  const jeton = crypto.randomBytes(24).toString('base64url');
  db.transaction(() => {
    db.prepare(`UPDATE micro_lien SET revoque_le = datetime('now') WHERE projet_id = ? AND revoque_le IS NULL`).run(projetId);
    db.prepare(`INSERT INTO micro_lien (projet_id, empreinte, code_empreinte, cree_par) VALUES (?,?,?,?)`).run(projetId, empreinteJeton(jeton), empreinteCodeLien(code), par);
  })();
  return jeton;
}
export function revoquerLienMicro(projetId) {
  return db.prepare(`UPDATE micro_lien SET revoque_le = datetime('now') WHERE projet_id = ? AND revoque_le IS NULL`).run(projetId).changes;
}
export function lienActifMicro(projetId) {
  return db.prepare(`SELECT cree_le, cree_par, acces, dernier_acces FROM micro_lien WHERE projet_id = ? AND revoque_le IS NULL`).get(projetId) || null;
}
/** `{ id }` du projet ouvert par le lien, ou `{ refus: 'inconnu' | 'code' | 'code_faux' | 'trop' }`. */
export function projetDuLien(jeton, { code = '', ip = '' } = {}) {
  if (!jeton || String(jeton).length < 20) return { refus: 'inconnu' };
  const l = db.prepare(`SELECT * FROM micro_lien WHERE empreinte = ? AND revoque_le IS NULL`).get(empreinteJeton(jeton));
  if (!l || !estModele(l.projet_id)) return { refus: 'inconnu' };
  const rates = db.prepare(`SELECT COUNT(*) n FROM micro_lien_essai WHERE lien_id = ? AND ip = ? AND le > datetime('now', '-15 minutes')`).get(l.id, ip).n;
  if (rates >= 8) return { refus: 'trop' };
  if (!normCodeLien(code)) return { refus: 'code' };
  if (!codeJusteLien(code, l.code_empreinte)) { db.prepare(`INSERT INTO micro_lien_essai (lien_id, ip) VALUES (?,?)`).run(l.id, ip); return { refus: 'code_faux' }; }
  db.prepare(`UPDATE micro_lien SET acces = acces + 1, dernier_acces = datetime('now') WHERE id = ?`).run(l.id);
  return { id: l.projet_id };
}

/* ── ESCO : LA CORRESPONDANCE AVEC LA CLASSIFICATION EUROPÉENNE (compétences et métiers) ─────────────────────────
   Lucie interroge l'API publique d'ESCO (Commission européenne) avec un texte pédagogique — jamais une donnée personnelle —
   et propose ; la direction coche à la main ce qui correspond. Aucune IA : une recherche lexicale, gardée 30 jours. Les choix
   vont au Supplément Europass (rubriques 3 et 4) et à l'EDC. */
export function migrerEsco() {
  db.exec(`CREATE TABLE IF NOT EXISTS esco_cache (requete TEXT PRIMARY KEY, reponse TEXT NOT NULL, le TEXT DEFAULT (datetime('now')))`);
}
export async function chercherEsco(texte, type = 'skill') {
  const q = String(texte || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (q.length < 3) return [];
  const t = type === 'occupation' ? 'occupation' : 'skill';
  const cle = `${t}|${q.toLowerCase()}`;
  const c = db.prepare(`SELECT reponse FROM esco_cache WHERE requete = ? AND le > datetime('now', '-30 days')`).get(cle);
  if (c) return JSON.parse(c.reponse);
  const url = `https://ec.europa.eu/esco/api/search?text=${encodeURIComponent(q)}&language=fr&type=${t}&limit=10&full=false`;
  const ctl = new AbortController(); const minuterie = setTimeout(() => ctl.abort(), 15000);
  let j;
  try { const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error(`ESCO répond ${r.status}`); j = await r.json(); }
  catch (e) { throw Object.assign(new Error(`ESCO ne répond pas (${e.name === 'AbortError' ? 'délai dépassé' : e.message}).`), { status: 502 }); }
  finally { clearTimeout(minuterie); }
  const res = (j?._embedded?.results || []).map(x => ({ uri: x.uri, titre: x.title || x.preferredLabel?.fr || '', titre_en: x.preferredLabel?.en || '', note: x.searchHit || '' }))
    .filter(x => /^http:\/\/data\.europa\.eu\/esco\//.test(x.uri));
  db.prepare(`INSERT INTO esco_cache (requete, reponse) VALUES (?, ?) ON CONFLICT(requete) DO UPDATE SET reponse = excluded.reponse, le = datetime('now')`).run(cle, JSON.stringify(res));
  return res;
}
const nettoyerEsco = liste => (Array.isArray(liste) ? liste : []).filter(x => /^http:\/\/data\.europa\.eu\/esco\/(skill|occupation)\//.test(x?.uri || ''))
  .slice(0, 30).map(x => ({ uri: String(x.uri).slice(0, 200), titre: String(x.titre || '').slice(0, 300), titre_en: String(x.titre_en || '').slice(0, 300) }));
export function enregistrerEsco(id, { competences, metiers } = {}, par) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id); if (!p) return false;
  const d = lireDonnees(p);
  d.esco = { competences: competences ? nettoyerEsco(competences) : (d.esco?.competences || []), metiers: metiers ? nettoyerEsco(metiers) : (d.esco?.metiers || []) };
  db.prepare(`UPDATE fwb_projet SET donnees = ?, maj_le = datetime('now') WHERE id = ?`).run(JSON.stringify(d), id);
  db.prepare(`INSERT INTO micro_journal (projet_id, geste, detail, par) VALUES (?, 'esco', ?, ?)`).run(id, `${d.esco.competences.length} compétence(s), ${d.esco.metiers.length} métier(s)`, par);
  return true;
}

/* ── L'EDC : LE DIPLÔME NUMÉRIQUE EUROPÉEN (European Digital Credentials, modèle européen d'apprentissage ELM 3) ──
   Lucie compose le fichier JSON-LD de chaque attestation délivrée ; le cachet électronique qualifié (eSeal) se pose dans
   l'outil gratuit de la Commission (European Digital Credentials Issuer), qui l'envoie au portefeuille Europass de
   l'apprenant. Le fichier ne porte que ce que porte l'attestation. */
export async function edcDeLAttestation(id, apprenantId, projet) {
  const p = db.prepare(`SELECT * FROM fwb_projet WHERE id = ?`).get(id);
  const a = listeApprenants(id).find(x => x.id === Number(apprenantId));
  if (!p || !a?.attestation) throw Object.assign(new Error('Aucune attestation délivrée pour cet apprenant.'), { status: 404 });
  const d = lireDonnees(p), C = d.volet_c || {}, E = d.europe || {}, A = d.volet_a || {};
  let etab = {}; try { etab = (await import('../routes/config.js')).identiteEtablissement() || {}; } catch { /* */ }
  const ch = charge(d, projet?.totaux?.periodes || periodesDuProjet(id));
  const fr = t => ({ fr: String(t || '') });
  const urn = (k, v) => `urn:epass:${k}:${crypto.createHash('sha256').update(`${p.id}|${k}|${v}`).digest('hex').slice(0, 32)}`;
  const org = { id: urn('org', etab.nom || 'etablissement'), type: 'Organisation', legalName: fr(etab.nom),
    registration: { id: urn('reg', etab.matricule || ''), type: 'LegalIdentifier', notation: String(etab.matricule || ''), spatial: { id: 'http://publications.europa.eu/resource/authority/country/BEL', type: 'Concept' } },
    location: [{ id: urn('loc', etab.adresse || ''), type: 'Location', address: [{ id: urn('adr', etab.adresse || ''), type: 'Address', fullAddress: { id: urn('nadr', etab.adresse || ''), type: 'Note', noteLiteral: fr(etab.adresse) }, countryCode: { id: 'http://publications.europa.eu/resource/authority/country/BEL', type: 'Concept' } }] }] };
  const qualification = {
    id: urn('qual', E.code_mc || p.nom), type: 'Qualification', title: { fr: E.intitule || p.nom, ...(E.intitule_en ? { en: E.intitule_en } : {}) },
    isPartialQualification: true,
    learningOutcome: (C.acquis || []).filter(x => String(x).trim()).map((x, i) => ({ id: urn('lo', i), type: 'LearningOutcome', title: fr(x) })),
    ...(d.esco?.competences?.length ? { relatedESCOSkill: d.esco.competences.map(s => ({ id: s.uri, type: 'Concept', prefLabel: { fr: s.titre, ...(s.titre_en ? { en: s.titre_en } : {}) } })) } : {}),
    ...(ch.superieur && ch.ects ? { creditPoint: [{ id: urn('ects', ch.ects), type: 'CreditPoint', framework: { id: 'http://data.europa.eu/snb/education-credit/6fcec5c5af', type: 'Concept' }, point: String(ch.ects) }] } : {}),
    ...(ch.total ? { volumeOfLearning: `PT${Math.round(ch.total)}H` } : {}),
    ...(E.niveau_cec ? { eqfLevel: { id: `http://data.europa.eu/snb/eqf/${String(E.niveau_cec).replace(/\D/g, '')}`, type: 'Concept' } } : {}),
    ...(C.mode ? { mode: [{ id: `http://data.europa.eu/snb/learning-setting/${C.mode === 'distanciel' ? 'online' : C.mode === 'hybride' ? 'blended' : 'face-to-face'}`, type: 'Concept' }] } : {}),
    ...(E.langue ? { language: [{ id: 'http://publications.europa.eu/resource/authority/language/FRA', type: 'Concept' }] } : {}),
    ...(C.prerequis ? { entryRequirement: { id: urn('ent', 1), type: 'Note', noteLiteral: fr(C.prerequis) } } : {}),
    ...(d.esco?.metiers?.length ? { relatedOccupation: d.esco.metiers.map(m => ({ id: m.uri, type: 'Concept', prefLabel: { fr: m.titre } })) } : {}),
  };
  return {
    '@context': ['https://www.w3.org/2018/credentials/v1', 'http://data.europa.eu/snb/model/context/edc-ap'],
    id: `urn:credential:${crypto.createHash('sha256').update(a.attestation.reference).digest('hex').slice(0, 32)}`,
    type: ['VerifiableCredential', 'EuropeanDigitalCredential'],
    credentialSchema: [{ id: 'http://data.europa.eu/snb/model/ap/edc-generic-full', type: 'ShaclValidator2017' }],
    issuer: org,
    issuanceDate: `${a.attestation.delivree_le}T00:00:00Z`, validFrom: `${a.attestation.delivree_le}T00:00:00Z`,
    credentialSubject: {
      id: urn('person', a.id), type: 'Person', givenName: fr(a.prenom), familyName: fr(a.nom), fullName: fr(`${a.prenom || ''} ${a.nom || ''}`.trim()),
      ...(a.naissance ? { dateOfBirth: `${String(a.naissance).slice(0, 10)}T00:00:00Z` } : {}),
      hasClaim: [{
        id: urn('ach', a.attestation.numero), type: 'LearningAchievement', title: { fr: E.intitule || p.nom },
        identifier: [{ id: urn('ident', a.attestation.numero), type: 'Identifier', notation: a.attestation.numero, schemeName: 'Numéro de microcertification' }],
        awardedBy: { id: urn('aw', a.attestation.numero), type: 'AwardingProcess', awardingBody: [org], awardingDate: `${a.attestation.delivree_le}T00:00:00Z` },
        wasDerivedFrom: [{ id: urn('ass', a.id), type: 'LearningAssessment', title: fr(C.type_evaluation || 'Épreuve finale'), grade: { id: urn('gr', a.id), type: 'Note', noteLiteral: fr('Réussite : tous les acquis d’apprentissage atteints') } }],
        ...(a.transversales?.length ? { additionalNote: [{ id: urn('tr', a.id), type: 'Note', noteLiteral: fr(`Compétences transversales attestées : ${a.transversales.join(' · ')}.`) }] } : {}),
        specifiedBy: qualification,
      }],
    },
    evidence: [{ id: urn('ev', a.attestation.reference), type: 'Evidence', evidenceTarget: { id: urn('evt', 1), type: 'Note', noteLiteral: fr(`Attestation réf. ${a.attestation.reference}${A.partenaire ? ` — formation organisée en partenariat avec ${A.partenaire}` : ''}.`) } }],
  };
}

/* LES APPRENANTS D'ESSAI : cinq personnes fictives, marquées ESSAI, pour essayer la délivrance de bout en bout. Leur adresse est
   celle de la personne connectée (le courriel lui revient) ; leurs attestations sont des spécimens, hors registre ; ils se retirent
   d'un geste, attestations comprises. */
const ESSAIS = [
  ['ESSAI', 'Léa', 'F', '1990-02-11', 'Bruxelles', ['Délégué·e des apprenants']],
  ['ESSAI', 'Yanis', 'M', '1984-07-23', 'Liège', ['Tuteur·rice', 'Travail en équipe']],
  ['ESSAI', 'Chloé', 'F', '1995-10-05', 'Namur', ['Communication']],
  ['ESSAI', 'Mehdi', 'M', '1979-12-30', 'Charleroi', []],
  ['ESSAI', 'Sarah', 'F', '1988-05-17', 'Mons', ['Référent·e']],
];
export function ajouterEssais(id, email, par) {
  if (!db.prepare(`SELECT 1 FROM fwb_projet WHERE id = ?`).get(id)) return null;
  const ins = db.prepare(`INSERT INTO micro_apprenant (projet_id, nom, prenom, sexe, naissance, lieu_naissance, pays_naissance, email, identifiant, transversales, essai)
    VALUES (?,?,?,?,?,?, 'Belgique', ?, 'ESSAI', ?, 1)`);
  db.transaction(() => { for (const [nom, prenom, sexe, naissance, lieu, trans] of ESSAIS) ins.run(id, nom, prenom, sexe, naissance, lieu, email || null, JSON.stringify(trans)); })();
  db.prepare(`INSERT INTO micro_journal (projet_id, geste, detail, par) VALUES (?, 'essai', '5 apprenants d’essai', ?)`).run(id, par);
  return ESSAIS.length;
}
export function retirerEssais(id, par) {
  const ids = db.prepare(`SELECT id FROM micro_apprenant WHERE projet_id = ? AND essai = 1`).all(id).map(r => r.id);
  for (const aid of ids) retirerApprenant(aid);
  if (ids.length) db.prepare(`INSERT INTO micro_journal (projet_id, geste, detail, par) VALUES (?, 'essai', ?, ?)`).run(id, `${ids.length} apprenant(s) d’essai retiré(s)`, par);
  return ids.length;
}
