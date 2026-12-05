// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* (CS) LA DEV SANS PERSONNES RÉELLES (5 décembre 2026, Charles : « on met B en place » — aucune donnée réelle ne part plus
   vers l'assistant : la dev est une copie PSEUDONYMISÉE de la production, la lecture de la production ne rend que des chiffres).

   Usage (dans l'image du serveur, base ARRÊTÉE) :
     node scripts/pseudonymiser-dev.mjs /app/data/attributions.db [--garder adresse1,adresse2]

   Ce que le script fait, sur la base qu'on lui donne et sur elle seule :
   1. Il retire les déclencheurs (journal, annulation, gardes) le temps du travail : sinon chaque remplacement écrirait
      l'ANCIENNE valeur — le vrai nom — dans le journal des modifications. Il les repose à la fin, tels quels.
   2. Il apprend les noms réels : toute table qui a une colonne « prenom » donne ses prénoms et ses noms ; les colonnes
      nom_complet, *_nom, nom_personne, nom_libre donnent des noms. Chaque mot de nom reçoit un pseudonyme fixe, le même
      partout (un étudiant garde le même faux nom dans toutes les tables et dans tous les textes).
   3. Colonne par colonne : courriel (partie avant @ remplacée, domaine gardé — les règles « adresse d'école » tiennent),
      téléphone, registre national, IBAN, adresse (rue et numéro remplacés, code postal et commune gardés : cartes et
      kilomètres restent justes), date de naissance (année gardée : les âges restent justes), lieu de naissance, adresse IP,
      matricule (mêmes chiffres partout), photo et fichier en base (effacés).
   4. Tout texte de la base (journaux, copies d'envois, commentaires, motivations, réglages) : chaque mot qui est un nom réel
      ou un matricule est remplacé par son pseudonyme.
   5. VACUUM : les pages libérées gardaient les anciennes valeurs ; sans lui, elles resteraient lisibles dans le fichier.

   Les comptes nommés après --garder (adresses de connexion) gardent leur adresse et leur nom : c'est la personne qui teste.
   Rien n'est deviné en dehors de ces règles ; le compte rendu final dit ce qui a été touché, table par table. */
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';

const fichier = process.argv[2];
if (!fichier) { console.error('Usage : node scripts/pseudonymiser-dev.mjs <base.db> [--garder a,b]'); process.exit(2); }
const iG = process.argv.indexOf('--garder');
const GARDER = new Set((iG > 0 ? process.argv[iG + 1] || '' : '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean));

const db = new Database(fichier);
db.pragma('journal_mode = DELETE');
// Les fonctions que les déclencheurs et les vues de Lucie appellent (déclarées par db/index.js dans le serveur).
for (const f of ['lucie_auteur', 'lucie_auteur_id', 'lucie_geste']) db.function(f, () => null);
db.function('lucie_nom_compte', (n, e) => n || e || null);

const h = (s, sel = '') => createHash('sha256').update(sel + '|' + String(s)).digest();
const nombre = (s, sel) => h(s, sel).readUInt32BE(0);
const chiffres = (s, n, sel) => { const b = h(s, sel); let o = ''; for (let i = 0; o.length < n; i++) o += String(b[i % 32] % 10); return o; };
/* UN FAUX IBAN QUI PASSE LE CONTRÔLE (3.6.088, Charles : « pas de QR car version démo ? ») : 14 chiffres au hasard donnaient un
   IBAN au chiffre de contrôle faux ; Lucie refuse alors le QR de paiement (chargeEpc → ibanValide), et la dev ne le montrait jamais.
   Compte belge : 10 chiffres + leur reste modulo 97 (97 pour 0), puis la clé IBAN calculée. */
const fauxIban = v => {
  const base = chiffres(v, 10, 'iban'); const r = Number(BigInt(base) % 97n) || 97;
  const bban = base + String(r).padStart(2, '0');
  const cle = 98 - Number(BigInt(bban + '111400') % 97n);   // B=11, E=14, puis « 00 »
  return 'BE' + String(cle).padStart(2, '0') + bban;
};

// ── Les pseudonymes ─────────────────────────────────────────────────────────────────────────────────────────────────
const SYL = ['ba', 'de', 'li', 'mo', 'ru', 'sa', 'te', 'vi', 'no', 'ka', 'pe', 'lo', 'fu', 'ri', 'ga', 'zo', 'me', 'di', 'ta', 'ne', 'bo', 'su', 'ma', 'ke'];
const FIN = ['n', 'rt', 'l', 's', 'x', 'ck', 'nd', 'r'];
const PRENOMS = ['Alix', 'Amandine', 'Ambre', 'Anouk', 'Arthur', 'Aurore', 'Basile', 'Bastien', 'Bérénice', 'Camille', 'Capucine', 'Céleste',
  'Clément', 'Corentin', 'Dorian', 'Élise', 'Elouan', 'Emma', 'Ethan', 'Eva', 'Fanny', 'Félix', 'Flavie', 'Gaspard', 'Hugo', 'Inès', 'Iris',
  'Jade', 'Jules', 'Juliette', 'Kenza', 'Laure', 'Léa', 'Léon', 'Lina', 'Louis', 'Lucas', 'Maël', 'Manon', 'Margaux', 'Mathis', 'Maxime',
  'Mila', 'Naël', 'Nina', 'Noah', 'Noémie', 'Océane', 'Olivia', 'Oscar', 'Paul', 'Pauline', 'Quentin', 'Rayan', 'Romane', 'Rose', 'Sacha',
  'Salomé', 'Samuel', 'Sarah', 'Simon', 'Sofia', 'Théo', 'Thomas', 'Valentin', 'Victor', 'Yanis', 'Yasmine', 'Zoé', 'Adam', 'Alice', 'Anaïs'];
const faux = new Map(); // mot réel (minuscule) → pseudonyme (forme Capitalisée)
function nomFaux(mot) { const b = h(mot, 'nom'); return ['', '', '', ''].map((_, i) => SYL[b[i] % SYL.length]).join('') + FIN[b[4] % FIN.length]; }
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
// Mots qui ne sont jamais traités comme des noms : particules, et ce qui nomme l'école.
const JAMAIS = new Set(['de', 'la', 'le', 'les', 'du', 'des', 'van', 'der', 'den', 'von', 'el', 'al', 'ben', 'da', 'dos', 'das', 'di', 'mc', 'mac',
  'et', 'ter', 'ten', 'op', 'het', 'y', 'e', 'd', 'l', 'ilya', 'prigogine', 'institut', 'helb', 'lucie', 'erasme', 'campus', 'nom', 'prenom',
  'prénom', 'monsieur', 'madame', 'mme', 'mr', 'dr', 'sans', 'non', 'oui', 'null']);
const MOT = /[\p{L}\p{M}'’]+|[\p{N}]+/gu;

function apprendre(texte, sorte) {
  if (typeof texte !== 'string') return;
  for (const m of texte.matchAll(/[\p{L}\p{M}]+/gu)) {
    const k = m[0].toLowerCase();
    if (k.length < 3 || JAMAIS.has(k) || faux.has(k)) continue;
    faux.set(k, sorte === 'prenom' ? PRENOMS[nombre(k, 'prenom') % PRENOMS.length] : cap(nomFaux(k)));
  }
}
const matricules = new Map(); // matricule réel → faux (mêmes longueur et lettres)
const fauxMatricule = v => String(v).replace(/\d+/g, d => chiffres(v, d.length, 'matricule'));

function remplacerMots(texte) {
  if (typeof texte !== 'string' || texte.length === 0) return texte;
  // Un numéro national écrit à la belge (99.03.14-123.45) se coupe en morceaux : on le remplace d'un bloc.
  texte = texte.replace(/\b\d{2}\.\d{2}\.\d{2}-\d{3}\.\d{2}\b/g, m => { const f = chiffres(m.replace(/\D/g, ''), 11, 'rn'); return `${f.slice(0, 2)}.${f.slice(2, 4)}.${f.slice(4, 6)}-${f.slice(6, 9)}.${f.slice(9)}`; });
  return texte.replace(MOT, (mot, pos) => {
    const avant = texte[pos - 1] || '', apres = texte[pos + mot.length] || '';
    if (avant === '_' || apres === '_') return mot;                       // un identifiant (conge_pre_pension) : jamais
    if (/^\d+$/.test(mot)) {
      if (matricules.has(mot)) return matricules.get(mot);
      if (/^0\d{8,9}$/.test(mot)) return '04' + chiffres(mot, 8, 'tel');   // un ancien téléphone, resté dans un journal
      if (/^\d{11}$/.test(mot)) return chiffres(mot, 11, 'rn');          // un ancien numéro national
      return mot;
    }
    const k = mot.toLowerCase();
    const f = faux.get(k);
    if (!f) return mot;
    // Un nom s'écrit avec une capitale ; en minuscules, seulement dans une adresse (jean.dupont@…) — pas une clé de code.
    if (mot === mot.toLowerCase() && !/[.@]/.test(avant + apres)) return mot;
    if (mot === mot.toUpperCase()) return f.toUpperCase();
    if (mot === mot.toLowerCase()) return f.toLowerCase();
    return f;
  });
}

// ── Le schéma réel ──────────────────────────────────────────────────────────────────────────────────────────────────
const objets = db.prepare(`SELECT type, name, tbl_name, sql FROM sqlite_master`).all();
const virtuelles = objets.filter(o => o.type === 'table' && /^CREATE VIRTUAL/i.test(o.sql || '')).map(o => o.name);
const estOmbre = n => virtuelles.some(v => n.startsWith(v + '_'));
const tables = objets.filter(o => o.type === 'table' && !o.name.startsWith('sqlite_') && !virtuelles.includes(o.name) && !estOmbre(o.name))
  .map(o => ({ name: o.name, sansRowid: /WITHOUT\s+ROWID/i.test(o.sql || ''), cols: db.prepare(`PRAGMA table_info("${o.name}")`).all() }));
const q = n => `"${String(n).replace(/"/g, '""')}"`;

// Les comptes gardés : leur adresse, et les mots de leur nom, ne bougent pas.
const nomsGardes = new Set();
for (const t of tables) {
  const cMail = t.cols.find(c => /^(email|mail|adresse_mail)$/i.test(c.name));
  const cNom = t.cols.find(c => /^(nom_complet|nom)$/i.test(c.name));
  if (!cMail || !GARDER.size) continue;
  for (const r of db.prepare(`SELECT ${q(cMail.name)} e${cNom ? `, ${q(cNom.name)} n` : ''} FROM ${q(t.name)}`).all()) {
    if (GARDER.has(String(r.e || '').toLowerCase())) {
      for (const m of String(r.n || '').matchAll(/[\p{L}\p{M}]+/gu)) nomsGardes.add(m[0].toLowerCase());
      for (const m of String(r.e).split('@')[0].matchAll(/[\p{L}\p{M}]+/gu)) nomsGardes.add(m[0].toLowerCase());
    }
  }
}

// 1. Apprendre les noms et les matricules.
const COL_NOM_SEUL = /^(nom_complet|nom_personne|nom_libre|(acteur|par|auteur|decideur|president|contact|referent|depose_par|signe_par|contresigne_par|cree_par|maitre)_nom)$/i;
for (const t of tables) {
  const has = n => t.cols.some(c => c.name === n);
  if (has('prenom')) {
    for (const r of db.prepare(`SELECT prenom${has('nom') ? ', nom' : ''} FROM ${q(t.name)}`).all()) { apprendre(r.prenom, 'prenom'); apprendre(r.nom, 'nom'); }
  }
  for (const c of t.cols.filter(c => COL_NOM_SEUL.test(c.name)))
    for (const r of db.prepare(`SELECT ${q(c.name)} v FROM ${q(t.name)} WHERE ${q(c.name)} IS NOT NULL`).all()) apprendre(r.v, 'nom');
  for (const c of t.cols.filter(c => /matricule|id_ecampus/i.test(c.name)))
    for (const r of db.prepare(`SELECT DISTINCT ${q(c.name)} v FROM ${q(t.name)} WHERE ${q(c.name)} IS NOT NULL`).all()) {
      const v = String(r.v).trim(); if (/\d{4,}/.test(v) && !matricules.has(v)) { matricules.set(v, fauxMatricule(v)); for (const d of v.match(/\d{4,}/g) || []) matricules.set(d, fauxMatricule(d)); }
    }
}
// Téléphones, numéros nationaux et IBAN cités dans un texte (journal des modifications, notes) : mêmes faux qu'en colonne.
for (const t of tables) for (const c of t.cols) {
  const n = c.name.toLowerCase(); let sel = null;
  if (/^(gsm|tel|telephone|portable|phone|mobile)$|_(gsm|tel|telephone|portable)$/.test(n)) sel = 'tel';
  else if (/registre|^rn(_norm)?$|^niss$|num(ero)?_national|^nn$/.test(n)) sel = 'rn';
  if (!sel) continue;
  for (const r of db.prepare(`SELECT DISTINCT ${q(c.name)} v FROM ${q(t.name)} WHERE ${q(c.name)} IS NOT NULL`).all()) {
    const d = String(r.v).replace(/\D/g, ''); if (d.length < 8) continue;
    matricules.set(d, sel === 'tel' ? '04' + chiffres(r.v, 8, 'tel') : chiffres(d, d.length, 'rn'));
  }
}
for (const k of nomsGardes) faux.delete(k);
console.log(`Noms appris : ${faux.size} mots ; matricules : ${matricules.size}.`);

// 2. Règles par colonne. Rend une fonction valeur → valeur, ou null si la colonne n'a pas de règle propre.
const TABLES_IMAGES_PERMISES = /^(etablissement|lucie_config|reglage|parametre|section|corpus|template|modele)/i;
// Tables dont les fichiers et images en base portent des personnes ; ailleurs (exports des salles, logos), on garde.
const PERSONNELLES = /photo|piece|fichier|document|certificat|preuve|cv|envoi|copie|depot|recrutement|visite|sante|etudiant|professeur|amenagement|tfe|stage|message|communication|eval|convention|proc_|portail/i;
function regle(table, col, type) {
  const n = col.toLowerCase();
  if ((type === 'BLOB' || /^(photo|image|cv|fichier|contenu_fichier|blob)$/.test(n)) && PERSONNELLES.test(table))
    return v => (v == null || TABLES_IMAGES_PERMISES.test(table) ? v : null);
  if (/(^|_)(email|mail|courriel)($|_)|adresse_mail/.test(n) && !/_le$|_erreur$|^canal_/.test(n))
    return v => (typeof v === 'string' && v.includes('@') && !GARDER.has(v.toLowerCase()) ? v.replace(/^[^@]+/, l => 'p' + chiffres(l.toLowerCase(), 8, 'mail')) : v);
  if (/^(gsm|tel|telephone|portable|phone|mobile)$|_(gsm|tel|telephone|portable)$/.test(n))
    return v => (v == null || v === '' ? v : '04' + chiffres(v, 8, 'tel'));
  if (/registre|^rn(_norm)?$|^niss$|num(ero)?_national|^nn$/.test(n))
    return v => (v == null || v === '' ? v : chiffres(String(v).replace(/\D/g, ''), String(v).replace(/\D/g, '').length || 11, 'rn'));
  if (/(^|_)(iban|bic|compte_bancaire)($|_)/.test(n))
    return v => (v == null || v === '' ? v : /bic/.test(n) ? v : fauxIban(v));
  if (/^(ip|adresse_ip)$|_ip$/.test(n)) return v => (v == null ? v : '0.0.0.0');
  if (/date_naissance|naissance_le|^naissance$/.test(n))
    return v => (typeof v === 'string' && /^\d{4}/.test(v) ? `${v.slice(0, 4)}-${String(1 + nombre(v, 'mois') % 12).padStart(2, '0')}-${String(1 + nombre(v, 'jour') % 28).padStart(2, '0')}` : v);
  if (/lieu_naissance/.test(n))
    return v => (v == null || v === '' ? v : ['Bruxelles', 'Liège', 'Namur', 'Charleroi', 'Mons', 'Anvers', 'Gand', 'Kinshasa', 'Casablanca', 'Paris'][nombre(v, 'lieu') % 10]);
  if (/^(adresse|rue|domicile|adresse_domicile|adresse_privee|adresse_postale|rue_numero)$/.test(n) && /etudiant|professeur|personnel|profil|candidat|utilisateur|tuteur|payeur|contact/i.test(table))
    return v => {
      if (typeof v !== 'string' || !v.trim()) return v;
      const cp = v.match(/\b\d{4}\b.*$/);
      return `Rue de l’Essai ${1 + nombre(v, 'num') % 199}${cp ? ', ' + cp[0] : ''}`;
    };
  if (/matricule|id_ecampus/.test(n)) return v => (v == null ? v : matricules.get(String(v).trim()) ?? fauxMatricule(v));
  return null;
}

// 3. Le passage, table par table, dans une seule transaction.
const declencheurs = objets.filter(o => o.type === 'trigger' && o.sql);
const compte = [];
// Des tables se référencent par un texte (un nom, un code) : un remplacement fait table par table romprait la clé le temps
// d'atteindre l'autre. Les remplacements étant les mêmes partout, on suspend le contrôle et on compare à la fin.
const incoherences = () => { try { return db.prepare('PRAGMA foreign_key_check').all().length; } catch { return 0; } };
const avantFK = incoherences();
db.pragma('foreign_keys = OFF');
db.transaction(() => {
  for (const d of declencheurs) db.exec(`DROP TRIGGER IF EXISTS ${q(d.name)}`);
  for (const t of tables) {
    // Les colonnes de codes (clés, types, états) ne portent pas de personnes, et les toucher casserait l'application.
    const CODES = /^(code|cle|.*_code|code_.*|type|.*_type|statut|etat|source|origine|nature|role|geste|module|categorie|unite|format|mime|cle_.*|.*_cle|slug|niveau|session)$/i;
    // Une colonne qui référence une autre table (clé étrangère) suit EXACTEMENT le traitement de sa colonne parente :
    // sinon l'enfant et le parent divergent et le lien se rompt (1 556 liens rompus au premier essai sur la vraie base).
    const fk = {};
    try { for (const f of db.prepare(`PRAGMA foreign_key_list(${q(t.name)})`).all()) if (f.to) fk[f.from] = { table: f.table, col: f.to }; } catch {}
    const typeDe = (tb, col) => ((tables.find(x => x.name === tb)?.cols.find(x => x.name === col)?.type) || '').toUpperCase();
    const cible = c => fk[c] ? [fk[c].table, fk[c].col] : [t.name, c];
    const regles = Object.fromEntries(t.cols.map(c => { const [tb, col] = cible(c.name); return [c.name, regle(tb, col, typeDe(tb, col) || (c.type || '').toUpperCase())]; }).filter(([, f]) => f));
    const exempte = c => { const [, col] = cible(c); return CODES.test(c) || CODES.test(col); };
    const pk = t.sansRowid ? t.cols.filter(c => c.pk).sort((a, b) => a.pk - b.pk).map(c => c.name) : null;
    const cle = pk ? pk.map(q).join(', ') : 'rowid AS __rid';
    // Par paquets de 2 000 lignes (la plus grosse table de la production dépasse 100 Mo) ; une requête préparée par forme.
    const prepares = new Map();
    const majPour = noms => { const k = noms.join('\u0001'); if (!prepares.has(k)) prepares.set(k, db.prepare(`UPDATE ${q(t.name)} SET ${noms.map(c => `${q(c)} = ?`).join(', ')} WHERE ${pk ? pk.map(c => `${q(c)} = ?`).join(' AND ') : 'rowid = ?'}`)); return prepares.get(k); };
    let touchees = 0;
    const traiter = lignes => {
      for (const r of lignes) {
        const nouv = {};
        for (const c of t.cols) {
          const v = r[c.name];
          let w = regles[c.name] ? regles[c.name](v) : v;
          if (typeof w === 'string' && !exempte(c.name)) w = remplacerMots(w);
          // Une colonne qui ne peut pas être vide (NOT NULL) reçoit un contenu vide, pas NULL.
          if (w === null && v !== null && c.notnull) w = Buffer.isBuffer(v) ? Buffer.alloc(0) : '';
          if (w !== v) nouv[c.name] = w;
        }
        const noms = Object.keys(nouv);
        if (!noms.length) continue;
        const args = pk ? pk.map(c => r[c]) : [r.__rid];
        for (let essai = 0; essai < 6; essai++) {
          try { majPour(noms).run(...noms.map(c => nouv[c]), ...args); touchees++; break; }
          catch (e) {
            // Deux personnes réelles qui tombent sur le même pseudonyme dans une colonne unique : on distingue la seconde.
            // Une contrainte CHECK refuse un remplacement fait dans un texte : on garde le texte d'origine de cette colonne-là,
            // SAUF pour une colonne à règle propre (identité, coordonnées) — alors on arrête tout.
            if (/CHECK/.test(e.message) && essai < 5) {
              const c = noms.find(c => !regles[c]);
              if (c) { delete nouv[c]; noms.splice(noms.indexOf(c), 1); if (!noms.length) break; console.log(`  (${t.name}.${c} : texte gardé, contrainte CHECK)`); continue; }
            }
            if (!/UNIQUE/.test(e.message) || essai === 5) throw new Error(`${t.name} : ${e.message}`);
            const c = noms.find(c => typeof nouv[c] === 'string'); if (!c) throw e;
            nouv[c] = `${nouv[c]} ${essai + 2}`;
          }
        }
      }
    };
    try {
      if (pk) traiter(db.prepare(`SELECT ${cle}, * FROM ${q(t.name)}`).all());
      else {
        const paquet = db.prepare(`SELECT rowid AS __rid, * FROM ${q(t.name)} WHERE rowid > ? ORDER BY rowid LIMIT 2000`);
        for (let dernier = -Infinity; ;) { const l = paquet.all(dernier); if (!l.length) break; traiter(l); dernier = l[l.length - 1].__rid; }
      }
    } catch (e) { if (/no such|syntax/.test(e.message)) continue; throw e; }
    if (touchees) compte.push([t.name, touchees]);
  }
  for (const d of declencheurs) db.exec(d.sql);
})();

const apresFK = incoherences();
console.log(`Clés étrangères incohérentes : ${avantFK} avant, ${apresFK} après.`);
if (apresFK > avantFK) {
  const parTable = {};
  for (const x of db.prepare('PRAGMA foreign_key_check').all()) { const k = `${x.table} → ${x.parent}`; parTable[k] = (parTable[k] || 0) + 1; }
  for (const [k, n] of Object.entries(parTable)) console.error(`  ${k} : ${n}`);
  console.error('✗ La pseudonymisation a rompu des liens entre tables.'); process.exit(1);
}
console.log('Lignes pseudonymisées par table :');
for (const [t, n] of compte.sort((a, b) => b[1] - a[1])) console.log(`  ${t} : ${n}`);
db.exec('VACUUM');
const ok = db.prepare('PRAGMA integrity_check').get();
db.pragma('journal_mode = WAL');
db.close();
console.log(`Contrôle d'intégrité : ${Object.values(ok)[0]}.`);
if (Object.values(ok)[0] !== 'ok') process.exit(1);
console.log('✓ Base pseudonymisée.');
