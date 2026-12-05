// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LA CONSERVATION DES DONNÉES — L'APERÇU (3.6.073, Charles, 5 décembre 2026 : « que Lucie soit en ordre à partir de
   maintenant » ; tranché : « préparer la purge, l'allumer après le DPO »). Chaque catégorie a sa durée (réglée par la direction,
   vide = non fixée) et Lucie COMPTE ce qui la dépasse. RIEN NE S'EFFACE : la purge s'allumera, catégorie par catégorie, une fois
   les durées validées par le DPO. Une catégorie nouvelle s'ajoute à CATEGORIES avec sa requête de comptage. */
import db from '../db/index.js';

const CLE = 'conservation_durees';

/* unite : 'mois' | 'ans'. compte(limite) reçoit la date limite (AAAA-MM-JJ) et rend le nombre concerné ; annee(limite) l'année
   scolaire limite quand la catégorie se date par année. */
export const CATEGORIES = [
  { cle: 'certificats_fichiers', titre: 'Certificats médicaux : le fichier déposé', unite: 'mois', proposee: null,
    effet: 'Le fichier (PDF ou photo) serait supprimé ; la ligne du registre (étudiant, période, décision) resterait.',
    compte: l => db.prepare(`SELECT COUNT(*) n FROM certificat_medical WHERE nom_fichier IS NOT NULL AND COALESCE(au, du, date(cree_le)) < ?`).get(l).n },
  { cle: 'visites_fichiers', titre: 'Visite médicale (CESI) : le formulaire déposé', unite: 'ans', proposee: null,
    effet: 'Le formulaire serait supprimé ; la date de l’examen resterait.',
    compte: l => db.prepare(`SELECT COUNT(*) n FROM etudiant_visite_medicale WHERE nom_fichier IS NOT NULL AND COALESCE(date_examen, date(cree_le)) < ?`).get(l).n },
  { cle: 'photos_inactives', titre: 'Photos d’identité refusées ou remplacées', unite: 'mois', proposee: 3,
    effet: 'La photo serait supprimée ; la photo acceptée en vigueur n’est pas concernée.',
    compte: l => db.prepare(`SELECT COUNT(*) n FROM etudiant_photo WHERE statut IN ('refusee', 'remplacee') AND date(COALESCE(decide_le, depose_le)) < ?`).get(l).n },
  { cle: 'connexions_espace', titre: 'Journal des connexions à l’espace de l’étudiant', unite: 'mois', proposee: 12,
    effet: 'Les lignes de connexion (date, adresse IP) seraient supprimées.',
    compte: l => db.prepare(`SELECT COUNT(*) n FROM portail_connexion WHERE date(le) < ?`).get(l).n },
  { cle: 'candidatures', titre: 'Recrutement : candidatures', unite: 'ans', proposee: null,
    effet: 'La candidature et ses documents (CV…) seraient supprimés.',
    compte: l => db.prepare(`SELECT COUNT(*) n FROM recrutement_candidature WHERE date(COALESCE(modifie_le, cree_le)) < ?`).get(l).n },
  { cle: 'amenagements', titre: 'Aménagements raisonnables : dossiers', unite: 'ans', proposee: null,
    effet: 'Le dossier (demande, pièces, avis, décision) serait supprimé.', parAnnee: true,
    compte: (l, a) => db.prepare(`SELECT COUNT(*) n FROM amenagement_dossier WHERE annee_scolaire < ?`).get(a).n },
  { cle: 'presences', titre: 'Présences séance par séance', unite: 'ans', proposee: null,
    effet: 'Le détail des présences serait supprimé.',
    compte: l => db.prepare(`SELECT COUNT(*) n FROM presence p JOIN horaire_seance s ON s.id = p.seance_id WHERE s.date < ?`).get(l).n },
  { cle: 'dossiers_etudiants', titre: 'Dossiers d’étudiants sans inscription récente', unite: 'ans', proposee: null,
    effet: 'Le dossier administratif serait archivé ou réduit ; diplômes, attestations et procès-verbaux restent (conservation longue).', parAnnee: true,
    compte: (l, a) => db.prepare(`SELECT COUNT(*) n FROM (SELECT etudiant_id, MAX(annee_scolaire) m FROM etudiant_inscription GROUP BY etudiant_id) WHERE m < ?`).get(a).n },
];

function lire() {
  try { return JSON.parse(db.prepare('SELECT valeur FROM lucie_config WHERE cle = ?').get(CLE)?.valeur || '{}'); } catch { return {}; }
}
export function reglerDurees(durees, qui) {
  const actuel = lire();
  for (const c of CATEGORIES) {
    if (!(c.cle in (durees || {}))) continue;
    const v = durees[c.cle];
    if (v === null || v === '') delete actuel[c.cle];
    else { const n = Math.round(Number(v)); if (!(n >= 1 && n <= 100)) throw Object.assign(new Error(`Durée invalide pour « ${c.titre} ».`), { status: 400 }); actuel[c.cle] = n; }
  }
  actuel._par = qui || null; actuel._le = new Date().toISOString();
  db.prepare(`INSERT INTO lucie_config (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur`).run(CLE, JSON.stringify(actuel));
}

const limiteDe = (n, unite) => {
  const d = new Date();
  if (unite === 'mois') d.setMonth(d.getMonth() - n); else d.setFullYear(d.getFullYear() - n);
  return d.toISOString().slice(0, 10);
};
// L'année scolaire limite : n ans avant l'année scolaire en cours (« 2026-2027 » − 2 → « 2024-2025 »).
const anneeLimite = n => {
  const d = new Date(); const debut = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
  return `${debut - n}-${debut - n + 1}`;
};

export function apercu() {
  const durees = lire();
  return {
    regle_le: durees._le || null, regle_par: durees._par || null,
    categories: CATEGORIES.map(c => {
      const n = durees[c.cle] ?? null;
      let concernes = null, erreur = null;
      if (n) {
        try { concernes = c.compte(limiteDe(n, c.unite), anneeLimite(n)); } catch (e) { erreur = e.message; }
      }
      return { cle: c.cle, titre: c.titre, unite: c.unite, effet: c.effet, proposee: c.proposee, duree: n,
        limite: n ? (c.parAnnee ? `avant ${anneeLimite(n)}` : `avant le ${limiteDe(n, c.unite).split('-').reverse().join('/')}`) : null,
        concernes, erreur };
    }),
  };
}
