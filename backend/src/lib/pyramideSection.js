// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
// (CS) Lucie — Charles Sohet
// ───────────────────────────────────────────────────────────────────────────
// LA PYRAMIDE D'UNE SECTION (3.5.958, Charles, 3 décembre 2026 : « un graphique de population façon pyramide des âges, mais par UE et
// bloc — qu'on puisse voir le taux de déperdition » ; tranché : les trois formes — les blocs, les UE, les cohortes —, toutes les années
// — les trois passées, l'année en cours, l'année projetée —, dans Préparer l'année, Gestion → Une section, la présentation et le COPIL).
//
//   par année et par UE   : inscrits de la section, réussis, ajournés, refusés, absents, sans décision (la règle de la projection :
//                           une UE partagée ou hors cursus ne compte que les étudiants de la section) ;
//   par année et par bloc : les étudiants DISTINCTS qui ont au moins une UE du bloc — tout réussi, un échec (refus, absent), en attente
//                           (un ajourné, sans échec), pas encore délibéré ; le passage = ceux du bloc k l'an d'avant présents au bloc k+1 ;
//   l'année projetée      : l'estimé de chaque UE (`projeterEffectifs`) et ses réussites attendues (estimé × taux) ; le bloc, l'UE la
//                           plus suivie (une estimation des étudiants distincts) ;
//   les cohortes          : les primo-inscrits d'une année, suivis les années suivantes — encore inscrits, arrivés au BA2, au BA3,
//                           diplômés (réussite d'une épreuve intégrée de la section).
// Rien ne s'écrit.
// ───────────────────────────────────────────────────────────────────────────
import db from '../db/index.js';
import { placementsSection } from './placement.js';
import { deLaSection, projeterEffectifs } from './projectionEffectifs.js';

const decale = (annee, k) => { const a = Number(String(annee).slice(0, 4)) + k; return `${a}-${a + 1}`; };
const numBloc = b => { const m = /(\d+)/.exec(b || ''); return m ? Number(m[1]) : null; };
const ordreBloc = b => { const m = /(\d+)/.exec(b || ''); return (b || '').startsWith('BE') ? 10 + Number(m?.[1] || 0) : Number(m?.[1] || 99); };

function estEI(ue, annee) {
  try {
    const r = db.prepare('SELECT actif FROM ue_epreuve_integree WHERE ue_num = ? AND annee_scolaire = ?').get(ue, annee);
    if (r) return Number(r.actif) === 1;
  } catch { /* table absente */ }
  return Number(db.prepare('SELECT is_epreuve_integree FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1').get(ue, annee)?.is_epreuve_integree) === 1;
}

export function pyramideSection(section, cible) {
  const actuelle = decale(cible, -1);
  const passees = [decale(cible, -4), decale(cible, -3), decale(cible, -2)];
  const reelles = [...passees, actuelle];
  const placCible = placementsSection(section, cible);
  const insUE = db.prepare('SELECT etudiant_id, resultat FROM etudiant_inscription WHERE ue_num = ? AND annee_scolaire = ?');
  const nomUE = db.prepare('SELECT ue_nom FROM ue WHERE ue_num = ? AND annee_scolaire = ? LIMIT 1');

  const annees = [];
  const blocsDe = new Map();   // année → Map(bloc → Set(étudiants))
  for (const a of reelles) {
    let plac = placementsSection(section, a);
    if (!Object.keys(plac).length) plac = placCible;
    const ues = [], parEtud = new Map();   // bloc → Map(étudiant → [résultats])
    for (const [num, p] of Object.entries(plac)) {
      const ue = Number(num), bloc = p.bloc || '';
      const l = insUE.all(ue, a).filter(x => deLaSection(x.etudiant_id, section));
      if (!l.length) continue;
      const c = { reussi: 0, ajourne: 0, refuse: 0, absent: 0, sans: 0 };
      for (const x of l) c[x.resultat in c ? x.resultat : 'sans']++;
      ues.push({ ue_num: ue, nom: nomUE.get(ue, a)?.ue_nom || nomUE.get(ue, cible)?.ue_nom || '', bloc, inscrits: l.length, ...c });
      const m = parEtud.get(bloc) || parEtud.set(bloc, new Map()).get(bloc);
      for (const x of l) (m.get(x.etudiant_id) || m.set(x.etudiant_id, []).get(x.etudiant_id)).push(x.resultat || '');
    }
    const blocs = [...parEtud.entries()].filter(([b]) => b).sort((x, y) => ordreBloc(x[0]) - ordreBloc(y[0])).map(([bloc, m]) => {
      const c = { tout_reussi: 0, echec: 0, attente: 0, sans: 0 };
      for (const rs of m.values()) {
        if (rs.some(r => r === 'refuse' || r === 'absent')) c.echec++;
        else if (rs.some(r => r === 'ajourne')) c.attente++;
        else if (rs.every(r => r === 'reussi')) c.tout_reussi++;
        else c.sans++;
      }
      return { bloc, etudiants: m.size, ...c };
    });
    blocsDe.set(a, new Map(blocs.map(b => [b.bloc, new Set(parEtud.get(b.bloc).keys())])));
    annees.push({ annee: a, statut: a === actuelle ? 'en_cours' : 'passee', blocs,
      ues: ues.sort((x, y) => ordreBloc(x.bloc) - ordreBloc(y.bloc) || x.ue_num - y.ue_num) });
  }
  // Le passage : du bloc k l'an d'avant au bloc k+1 cette année.
  for (const A of annees) {
    const avant = blocsDe.get(decale(A.annee, -1));
    if (!avant) continue;
    for (const b of A.blocs) {
      const n = numBloc(b.bloc); if (!n || n < 2) continue;
      const prec = [...avant.keys()].find(k => numBloc(k) === n - 1 && k.slice(0, 2) === b.bloc.slice(0, 2));
      if (!prec) continue;
      const ici = blocsDe.get(A.annee).get(b.bloc), dep = avant.get(prec);
      b.passage = { depuis: prec, de: dep.size, arrives: [...dep].filter(id => ici.has(id)).length };
    }
  }

  // Les primo-inscrits et les diplômés de chaque année réelle (la population et les abandons s'en servent).
  const eis = new Set();
  for (const a of reelles) for (const num of Object.keys(placementsSection(section, a))) if (estEI(Number(num), a)) eis.add(`${a}|${num}`);
  const primoDe = new Map(), diplomesDe = new Map();
  for (const a of reelles) {
    const ids = db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_inscription WHERE annee_scolaire = ?').all(a).map(x => x.etudiant_id)
      .filter(id => deLaSection(id, section));
    const avant = new Set([
      ...db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_inscription WHERE annee_scolaire < ?').all(a).map(x => x.etudiant_id),
      ...(() => { try { return db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_valorisation WHERE annee_scolaire < ?').all(a).map(x => x.etudiant_id); } catch { return []; } })(),
    ]);
    primoDe.set(a, new Set(ids.filter(id => !avant.has(id))));
    const dip = new Set();
    for (const k of eis) { const [y, num] = k.split('|'); if (y !== a) continue;
      for (const x of insUE.all(Number(num), a)) if (x.resultat === 'reussi' && deLaSection(x.etudiant_id, section)) dip.add(x.etudiant_id); }
    diplomesDe.set(a, dip);
  }
  /* LA POPULATION DE LA SECTION (3.6.012, Charles, 4 décembre 2026 : « montrer TOUS les chiffres… c'est l'ensemble qui fait la cohorte ») :
     chaque bloc d'une année se partage entre les nouveaux (aucune inscription ni valorisation avant), ceux qui y étaient déjà l'an
     dernier (ils recommencent des UE du bloc) et ceux venus d'ailleurs, le plus souvent du bloc d'avant. */
  for (const A of annees) {
    const avant = blocsDe.get(decale(A.annee, -1)), primo = primoDe.get(A.annee) || new Set();
    A.diplomes = diplomesDe.get(A.annee)?.size ?? 0;
    for (const b of A.blocs) {
      const ici = blocsDe.get(A.annee).get(b.bloc), deja = avant?.get(b.bloc) || new Set();
      b.nouveaux = [...ici].filter(id => primo.has(id)).length;
      b.recommencent = [...ici].filter(id => !primo.has(id) && deja.has(id)).length;
      b.venus = ici.size - b.nouveaux - b.recommencent;
    }
  }
  /* LES ABANDONS (3.6.012, Charles : « nous comptons un taux d'abandon moyen calculé sur base des 3 années précédentes ») : un étudiant
     d'un bloc une année est parti quand il n'est inscrit à aucune UE de la section l'année suivante sans avoir été diplômé. Les trois
     années passées, chacune suivie de la suivante ; le constat, pas un calcul de la projection (celle-ci lit le doublement et la poursuite). */
  const parBlocAb = new Map(), parAnneeAb = [];
  for (const a of passees) {
    const ici = blocsDe.get(a), apres = blocsDe.get(decale(a, 1)); if (!ici || !apres) continue;
    const suivants = new Set([...apres.values()].flatMap(x => [...x])), dip = diplomesDe.get(a) || new Set();
    const ligne = { annee: a, blocs: [] };
    for (const [bloc, ids] of ici) {
      if (!bloc) continue;
      const partis = [...ids].filter(id => !suivants.has(id) && !dip.has(id)).length;
      ligne.blocs.push({ bloc, etudiants: ids.size, partis });
      const t = parBlocAb.get(bloc) || parBlocAb.set(bloc, { bloc, etudiants: 0, partis: 0 }).get(bloc);
      t.etudiants += ids.size; t.partis += partis;
    }
    parAnneeAb.push(ligne);
  }
  const abandons = { par_annee: parAnneeAb,
    par_bloc: [...parBlocAb.values()].sort((x, y) => ordreBloc(x.bloc) - ordreBloc(y.bloc)).map(b => ({ ...b, taux: b.etudiants ? b.partis / b.etudiants : null })) };

  // L'année projetée.
  const P = projeterEffectifs(section, cible);
  const uesP = P.ues.filter(u => u.estimation != null).map(u => ({
    ue_num: u.ue_num, nom: nomUE.get(u.ue_num, cible)?.ue_nom || '', bloc: u.bloc || '', inscrits: u.saisi ?? u.estimation,
    reussis_attendus: Math.round((u.saisi ?? u.estimation) * (u.taux ?? 1)), entrants: u.entrants, doubleurs: u.doubleurs }));
  const parBlocP = new Map(), uePlus = new Map();
  for (const u of uesP) { if (!u.bloc) continue; if (u.inscrits > (parBlocP.get(u.bloc) || 0)) { parBlocP.set(u.bloc, u.inscrits); uePlus.set(u.bloc, u); } }
  const blocEntree = P.bloc_entree;
  annees.push({ annee: cible, statut: 'projetee', ues: uesP,
    blocs: [...parBlocP.entries()].sort((x, y) => ordreBloc(x[0]) - ordreBloc(y[0])).map(([bloc, n]) => {
      /* LA MÊME MESURE QUE LES ANNÉES RÉELLES (3.5.965, Charles : « ça n'a aucun sens » — 37 % en 2025-2026, 72 % projeté) : un bloc
         compte les étudiants qui ont TOUT réussi ; la moyenne des taux par UE n'est pas cela. Le taux projeté est celui du bloc la
         dernière année complète (tout réussi ÷ étudiants), l'année en cours à défaut. */
      // La plus récente dont le bloc est délibéré (au plus un dixième sans décision), l'année en cours comprise.
      const delibere = Y => Y.blocs.some(b => b.bloc === bloc && b.etudiants && b.sans <= b.etudiants / 10);
      const ref = [...annees].reverse().find(delibere) || [...annees].reverse().find(Y => Y.blocs.some(b => b.bloc === bloc && b.etudiants));
      const rb = ref?.blocs.find(b => b.bloc === bloc);
      const taux = rb?.etudiants ? rb.tout_reussi / rb.etudiants : 0;
      // La population projetée : celle de l'UE la plus suivie du bloc — ses doubleurs recommencent, ses entrants sont nouveaux (premier
      // bloc) ou viennent du bloc d'avant.
      const u = uePlus.get(bloc), rc = Math.min(n, u?.doubleurs ?? 0), en = n - rc;
      return { bloc, etudiants: n, tout_reussi: Math.round(n * taux), echec: n - Math.round(n * taux), attente: 0, sans: 0, estime: true, taux_de: ref?.annee || null,
        recommencent: rc, nouveaux: bloc === blocEntree ? en : 0, venus: bloc === blocEntree ? 0 : en, ue_de_reference: u?.ue_num ?? null };
    }) });

  // Les cohortes : les primo-inscrits de chaque année réelle, suivis jusqu'à l'année en cours.
  const blocDeUE = new Map(reelles.map(a => { const pl = placementsSection(section, a); return [a, Object.keys(pl).length ? pl : placCible]; }));
  const cohortes = reelles.map(a => {
    const ids = db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_inscription WHERE annee_scolaire = ?').all(a).map(x => x.etudiant_id)
      .filter(id => deLaSection(id, section));
    const avant = new Set([
      ...db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_inscription WHERE annee_scolaire < ?').all(a).map(x => x.etudiant_id),
      ...(() => { try { return db.prepare('SELECT DISTINCT etudiant_id FROM etudiant_valorisation WHERE annee_scolaire < ?').all(a).map(x => x.etudiant_id); } catch { return []; } })(),
    ]);
    const primo = ids.filter(id => !avant.has(id));
    if (!primo.length) return { annee: a, primo: 0, suivi: [] };
    const atteint = new Map(primo.map(id => [id, 1])), diplome = new Set();
    const suivi = reelles.filter(y => y >= a).map(y => {
      const q = `SELECT etudiant_id, ue_num, resultat FROM etudiant_inscription WHERE annee_scolaire = ? AND etudiant_id IN (${primo.map(() => '?').join(',')})`;
      const l = db.prepare(q).all(y, ...primo);
      const pl = blocDeUE.get(y), presents = new Set();
      for (const x of l) {
        if (!pl[x.ue_num]) continue;
        presents.add(x.etudiant_id);
        const n = numBloc(pl[x.ue_num].bloc) || 1;
        if (n > atteint.get(x.etudiant_id)) atteint.set(x.etudiant_id, n);
        if (x.resultat === 'reussi' && eis.has(`${y}|${x.ue_num}`)) diplome.add(x.etudiant_id);
      }
      const au = k => [...atteint.values()].filter(v => v >= k).length;
      return { annee: y, inscrits: presents.size, ba2: au(2), ba3: au(3), diplomes: diplome.size };
    });
    return { annee: a, primo: primo.length, suivi };
  });

  return { section, cible, actuelle, annees, cohortes, abandons };
}
