// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/**
 * LA CONFIGURATION D'UNE ÉPREUVE ET LA COMPOSITION DE LA SESSION (Charles, 17/12/2026 ; serveur : `lib/configExamens.js`).
 *
 * `epreuvesDe(config)` fond, pour chaque UE de l'IIP, ce que Lucie sait (cours, inscrits − dispensés, aménagements, titulaires), ce que le
 * fichier dit déjà (nature, durée, cours) et ce qu'on a posé à la main — la saisie l'emporte toujours. La HELB : ses lignes du fichier.
 *
 * `composer(config, D, regles)` place chaque épreuve : un jour ouvrable de la session, un créneau (8 h, 10 h 30, 13 h, 15 h 30 par défaut),
 * jamais un jour « impossible », jamais deux épreuves le même jour pour une même année, un jour libre entre deux épreuves d'une année quand
 * c'est possible, un titulaire jamais à deux épreuves à la fois, jamais plus d'étudiants en écrit à un créneau que de places au campus. Les
 * plus grandes d'abord ; un jour « souhaité » passe devant ; puis les épreuves d'une année s'écartent au mieux. Un oral se découpe en
 * passages d'une demi-journée au plus. Les étudiants à besoins spécifiques (ordinateur, local à part) ont un local à eux, avec leur tiers
 * temps. Rend des lignes au format du fichier : le simulateur et les locaux les lisent comme les autres.
 */
export const CRENEAUX = [8 * 60, 10 * 60 + 30, 13 * 60, 15 * 60 + 30];
const demi = h => (h < 12 * 60 + 30 ? 'm' : 'a');
const heureTxt = m => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
const jourISO = d => d.toISOString().slice(0, 10);

/** Les épreuves effectives (Lucie + fichier + saisie). */
export function epreuvesDe(config) {
  const iip = (config?.iip || []).map(u => {
    const p = u.pose || {}, f = u.fichier;
    const examinables = u.cours.filter(c => !c.stage);
    const cours = p.cours ?? (f ? (f.cours.length ? f.cours : examinables.map(c => c.code)) : []);
    const nature = p.nature ?? (f ? f.nature : 'aucune');
    const brut = Math.max(0, u.inscrits - u.dispenses);
    const ar = { ...u.ar, ...(p.ar || {}) };
    const titulaires = p.titulaires ?? [...new Set(u.cours.filter(c => cours.includes(c.code)).flatMap(c => c.titulaires))];
    return {
      cle: u.cle, ecole: 'IIP', ue: u.ue, nom: u.nom, section: u.section, bloc: u.bloc, cours, coursTous: u.cours,
      nature: cours.length ? nature : 'aucune', eff: p.eff ?? brut, effLucie: brut, inscrits: u.inscrits, dispenses: u.dispenses,
      duree: p.duree ?? f?.duree ?? 120, oral_min: p.oral_min ?? 20, ar, arLucie: u.ar, titulaires: titulaires.length ? titulaires : u.titulaires,
      titulairesLucie: u.titulaires, desiderata: p.desiderata || [], pose: !!u.pose, fichier: f, aDecider: !u.pose && !f,
      cohorte: `${u.section}|${u.bloc}`,
    };
  });
  const helb = (config?.helb || []).map(l => {
    const p = l.pose || {};
    return {
      cle: l.cle, ecole: 'HELB', ri: l.ri, nom: l.intitule, section: l.section, bloc: l.annee, gr: l.gr, nature: p.nature ?? l.nature,
      eff: p.eff ?? l.eff ?? 0, effLucie: l.eff, duree: p.duree ?? (l.h2 - l.h1), titulaires: p.titulaires ?? (l.titulaire ? [l.titulaire] : []),
      desiderata: p.desiderata || [], date: l.date, h1: l.h1, inclusif: l.inclusif, pose: !!l.pose, cohorte: `${String(l.section).toUpperCase()}|${String(l.annee).toUpperCase()}`,
    };
  });
  return { iip, helb };
}

/** Les jours ouvrables de la session. */
export function joursSession(du, au) {
  if (!du || !au) return [];
  const R = []; for (let d = new Date(`${du}T12:00:00Z`); jourISO(d) <= au; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6 !== 0) R.push(jourISO(d));
  return R;
}

/**
 * Composer. `regles` : { ecart: 1 (jours libres entre deux épreuves d'une année, si possible), creneaux, helbBouge: false }.
 * Rend { lignes, ues, helb: { ri: { date, h1, h2, eff } }, places: [{ e, date, h1 }], nonPlaces: [{ e, raison }], jours }.
 */
export function composer(config, D, regles = {}) {
  const { ecart = 1, creneaux = CRENEAUX, helbBouge = false } = regles;
  const { iip, helb } = epreuvesDe(config);
  const jours = joursSession(config.session.du, config.session.au);
  const places = D?.examens?.places || config.places || {};
  const capacite = Object.values(places).reduce((t, p) => t + (Number(p[1]) || 0), 0) || 1e9;
  const petits = Object.entries(places).map(([nom, p]) => ({ nom, p1: Number(p[1]) || 0 })).filter(x => x.p1 > 0).sort((a, b) => a.p1 - b.p1);
  const occupe = [];   // { date, h1, h2, cohorte, titulaires, eff, ecrit, inclusif }
  const chev = (a, b) => a.date === b.date && a.h1 < b.h2 && b.h1 < a.h2;
  const jourDe = d => jours.indexOf(d);
  const lignes = [], helbOut = {}, poses = [], nonPlaces = [];

  // La HELB qui ne bouge pas occupe d'abord ses créneaux.
  const helbFixes = helbBouge ? [] : helb.filter(e => e.nature !== 'aucune' && e.date);
  for (const e of helbFixes) occupe.push({ date: e.date, h1: e.h1, h2: e.h1 + e.duree, cohorte: e.cohorte, cours: coursDe(e), titulaires: e.titulaires, eff: e.eff, ecrit: e.nature === 'ecrit', inclusif: e.inclusif?.[0] || null });

  // Les unités à placer : une épreuve par UE (tous ses cours cochés ensemble) ; un oral en passages d'une demi-journée au plus.
  const unites = [];
  for (const e of iip.filter(x => x.nature !== 'aucune')) {
    if (e.nature === 'oral') {
      const total = Math.max(30, e.eff * e.oral_min), n = Math.max(1, Math.ceil(total / 210));
      for (let k = 0; k < n; k++) unites.push({ e, duree: Math.min(210, Math.ceil(total / n / 15) * 15), eff: Math.ceil(e.eff / n), passage: n > 1 ? `${k + 1}/${n}` : '' });
    } else unites.push({ e, duree: e.duree, eff: e.eff, passage: '' });
  }
  if (helbBouge) for (const e of helb.filter(x => x.nature !== 'aucune')) unites.push({ e, duree: e.duree, eff: e.eff, passage: '' });
  unites.sort((a, b) => (b.e.nature === 'ecrit') - (a.e.nature === 'ecrit') || b.eff - a.eff);

  for (const u of unites) {
    const e = u.e, imp = new Set(e.desiderata.filter(d => d.sens === 'impossible').map(d => `${d.date}|${d.moment}`));
    const souh = e.desiderata.filter(d => d.sens === 'souhaite');
    const tit = new Set(e.titulaires.map(t => t.toUpperCase()));
    const essayer = strict => {
      let mieux = null;
      for (const date of jours) {
        if (imp.has(`${date}|`)) continue;
        // Jamais deux épreuves le même jour pour une année ; les groupes d'un même cours (d'autres étudiants) peuvent partager le jour.
        const ici = occupe.filter(o => o.cohorte === e.cohorte && o.cours !== coursDe(e));
        if (ici.some(o => o.date === date)) continue;
        const dist = ici.length ? Math.min(...ici.map(o => Math.abs(jourDe(o.date) - jourDe(date)))) : 99;
        if (strict && dist <= ecart) continue;
        for (const h1 of creneaux) {
          if (imp.has(`${date}|${demi(h1)}`)) continue;
          const c = { date, h1, h2: h1 + u.duree };
          if (c.h2 > 21 * 60 + 30) continue;
          const meme = occupe.filter(o => chev(o, c));
          // Un titulaire n'est jamais à deux épreuves à la fois — sauf les groupes d'un même cours, qui passent ensemble dans d'autres locaux.
          if (meme.some(o => o.cours !== coursDe(e) && o.titulaires.some(t => tit.has(t.toUpperCase())))) continue;
          const assis = meme.filter(o => o.ecrit).reduce((t, o) => t + o.eff, 0);
          if (e.nature === 'ecrit' && assis + u.eff > capacite * 0.9) continue;
          const voeu = souh.length ? (souh.some(s => s.date === date && (!s.moment || s.moment === demi(h1))) ? -60 : 25) : 0;
          const cout = voeu - Math.min(dist, 6) * 4 + jourDe(date) * 0.6 + assis / 40 + (h1 >= 15 * 60 ? 3 : 0);
          if (!mieux || cout < mieux.cout) mieux = { ...c, cout };
        }
      }
      return mieux;
    };
    const p = essayer(true) || essayer(false);
    if (!p) { nonPlaces.push({ e, passage: u.passage, raison: raisonDe(e, jours, occupe) }); continue; }
    // Les étudiants à besoins spécifiques : un local à eux (le plus petit libre qui les tient), avec leur tiers temps.
    const nInc = e.ecole === 'IIP' && e.nature === 'ecrit' ? (e.ar.apart || 0) + (e.ar.ordi || 0) : 0;
    const finTiers = e.ecole === 'IIP' && e.ar.tiers > 0 ? p.h2 + Math.ceil(u.duree / 3) : null;
    let inclusif = null;
    if (nInc > 0) {
      const finInc = Math.max(p.h2, finTiers || 0);
      const pris = new Set(occupe.filter(o => o.inclusif && o.date === p.date && o.h1 < finInc && p.h1 < o.h2).map(o => o.inclusif));
      const pref = e.fichier?.inclusif && !pris.has(e.fichier.inclusif) ? e.fichier.inclusif : null;
      inclusif = pref || petits.find(x => x.p1 >= nInc && !pris.has(x.nom))?.nom || null;
    }
    occupe.push({ date: p.date, h1: p.h1, h2: Math.max(p.h2, finTiers || 0), cohorte: e.cohorte, cours: coursDe(e), titulaires: e.titulaires, eff: u.eff, ecrit: e.nature === 'ecrit', inclusif });
    poses.push({ e, date: p.date, h1: p.h1, h2: p.h2, passage: u.passage, inclusif, nInc });
    if (e.ecole === 'IIP') {
      const intitule = `${e.cours.length === 1 ? e.cours[0] : e.ue} ${e.nom}${e.cours.length > 1 ? ` (${e.cours.join(', ')})` : ''}`;
      lignes.push({ section: e.section, annee: e.bloc, date: p.date, h1: p.h1, h2: p.h2, intitule, titulaire: e.titulaires.join(', '), nature: e.nature,
        gr: u.passage ? `passage ${u.passage}` : '', eff: u.eff, ...(finTiers ? { tiers: heureTxt(finTiers) } : {}), ...(inclusif ? { inclusif: [inclusif, nInc] } : {}) });
    } else helbOut[e.ri] = { date: p.date, h1: p.h1, h2: p.h2, eff: e.eff };
  }
  for (const e of helb) if (e.pose && e.eff !== e.effLucie && !helbOut[e.ri]) helbOut[e.ri] = { date: e.date, h1: e.h1, h2: e.h1 + e.duree, eff: e.eff };
  return { lignes, ues: iip.filter(x => x.nature !== 'aucune' || x.pose).map(x => x.ue), helb: helbOut, poses, nonPlaces, jours, capacite };
}

/** Le cours d'une épreuve, sans son groupe : ses groupes sont d'autres étudiants de la même année. */
const coursDe = e => String(e.nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

function raisonDe(e, jours, occupe) {
  const imp = e.desiderata.filter(d => d.sens === 'impossible' && !d.moment).length;
  const pris = new Set(occupe.filter(o => o.cohorte === e.cohorte && o.cours !== coursDe(e)).map(o => o.date)).size;
  if (imp + pris >= jours.length) return `les jours libres manquent : ${pris} déjà pris par l’année, ${imp} impossible${imp > 1 ? 's' : ''}`;
  return 'aucun créneau où le titulaire est libre et les places suffisent';
}
