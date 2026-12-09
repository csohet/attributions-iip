// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA MICROCERTIFICATION — un projet de la base des dossiers dont la nature est « micro ».
 * Elle suit la démarche du kit de la FeLSI : neuf étapes en trois phases, chacune avec sa condition de passage ;
 * le cahier des charges en trois volets (A le partenaire, B l'établissement, C le cadre commun) ;
 * la charge de travail de l'annexe C (périodes → heures de contact → × (1 + coefficient) → ÷ 30 = ECTS) ;
 * et les onze éléments européens que porte l'attestation (Recommandation du Conseil de l'UE, 16 juin 2022).
 * Chaque coche garde qui et quand ; le journal est en ajout seul.
 */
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
  return { nature: p.nature, donnees: d, coches, etapes, courante, charge: ch, europeens: elementsEuropeens(p, d, ch), journal, phases: PHASES };
}

const CHAMPS = {
  volet_a: ['partenaire', 'domaine_services', 'domaine_formation', 'competences', 'temps', 'dates', 'conditions'],
  volet_b: ['finalites', 'activites', 'cout'],
  volet_c: ['public', 'niveau_entree', 'prerequis', 'places', 'mode', 'type_evaluation', 'criteres', 'jury', 'conditions_reussite', 'financement', 'assurance_qualite'],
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
  .sig { display: flex; gap: 6mm; font-size: 9pt; break-inside: avoid; }
  .sig > div { flex: 1; border: .4pt solid #C9D6E3; padding: 4mm; line-height: 1.7; }
  .sig .ligne { margin-top: 12mm; border-top: .4pt dotted #9FB3C8; color: #8A97A8; font-size: 8pt; }`;

// La liste des microcertifications, avec leur avancement (étape courante, étapes franchies).
export function listeMicro() {
  return db.prepare(`SELECT p.id, p.nom, p.donnees, p.cree_par, p.cree_le, p.maj_le,
      (SELECT COUNT(*) FROM fwb_projet_dossier x WHERE x.projet_id = p.id) dossiers FROM fwb_projet p WHERE p.nature = 'micro' ORDER BY p.maj_le DESC`).all()
    .map(p => {
      const m = lireMicro(p.id, null);
      const d = lireDonnees(p);
      return { id: p.id, nom: p.nom, partenaire: d.volet_a?.partenaire || '', dossiers: p.dossiers, cree_par: p.cree_par, maj_le: p.maj_le,
        courante: m.courante, franchies: m.etapes.filter(e => e.complete).map(e => e.n) };
    });
}
export const ETAPES_KIT = () => ETAPES.map(({ n, phase, titre, qui, quoi, condition, optionnelle }) => ({ n, phase, titre, qui, quoi, condition, optionnelle: !!optionnelle }));
