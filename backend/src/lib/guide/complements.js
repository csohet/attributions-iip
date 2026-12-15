// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* Les fonctions en service que le guide ne décrivait pas encore : l'espace de l'étudiant (recours, justificatifs,
   invitations, photo…), la liste et la fiche des étudiants, l'organisation de l'année, Gestion, le travail d'équipe,
   les pièces d'examen, la documentation et la configuration. Même forme que les autres compléments. */
export const chapitres = [];

export const ajouts = {
  espace: [
    {
      titre: "Le recours en ligne",
      pour: 'sec coo dir',
      ou: "Espace de l'étudiant → Mon parcours → Mes résultats → sous l'UE refusée, [[Faire un recours]] (ou Mes démarches → Recours). Côté école : Étudiants → Procédures → Registre.",
      texte: "Un étudiant refusé peut introduire son recours depuis son espace, guidé en cinq étapes : la décision visée, le cadre légal (RDE art. 87 à 91), les irrégularités qu'il invoque, ses preuves (documents ou photos), puis l'envoi. Le dossier s'ouvre aussitôt dans Procédures, au nom de l'étudiant, et la direction en est prévenue, la coordination de la section en copie.",
      savoir: [
        "Seul un refus ouvre le recours, jamais un ajournement.",
        "Le délai (quatre jours) court depuis la mise en ligne des résultats ; la date de l'envoi en ligne fait foi pour le délai, le recommandé reste exigé pour la validité : l'écran le lui dit, avec une copie à imprimer.",
        "Délai passé, une mention grise remplace le bouton : « adressez-vous à la direction ».",
        "Fonction « Le recours en ligne », née éteinte (Configuration → Accès → Mise en service).",
      ],
    },
    {
      titre: "Les justificatifs d'absence",
      pour: 'sec coo dir',
      ou: "Étudiants → Accompagner → Suivi des présences → Justificatifs d'absence.",
      texte: "L'étudiant justifie une absence depuis son espace (Mes démarches → Absences) : le type de justificatif (certificat médical, grève, attestation de l'employeur…), les dates, et le fichier (PDF ou photo). Le secrétariat le reçoit aussi au guichet. Seul un certificat médical déposé dans le délai est accepté d'office : les présences « absent » de la période deviennent « justifié ». Tout autre justificatif attend une décision ; un certificat médical hors délai, celle de la direction.",
      savoir: [
        "Le délai est de trois jours ouvrables après le début de l'absence.",
        "La présence prend le motif du justificatif.",
        "Les professeurs des séances et le secrétariat sont prévenus.",
        "Une absence n'est pas une visite du CESI : celle-ci se dépose dans « Ma santé ».",
        "Fonction « Justifier une absence », née éteinte.",
      ],
    },
    {
      titre: "Inviter les étudiants à leur espace",
      pour: 'sec dir',
      ou: "Configuration → Accès → Mise en service → « Inviter les étudiants à leur espace » ; un seul étudiant : Fiche → Accompagnement → Suivi → [[Inviter]].",
      texte: "Un courriel à l'adresse d'institut : l'adresse de l'espace et la marche à suivre, précédés d'un mot d'accueil (proposé, modifiable, signé à votre nom). On invite une section (section posée ou déduite), une UE, les étudiants d'un professeur (éventuellement dans une UE), ou un étudiant cherché par son nom. Simulation d'abord : qui recevra, qui n'a pas d'adresse d'institut. « Programmer l'invitation » la fait partir à l'heure choisie (par défaut lundi, 00:01) : on prépare l'ouverture section par section.",
      savoir: [
        "Seul est invité qui a une adresse d'institut, n'est ni archivé ni sorti, et a au moins une fonction ouverte.",
        "Les envois programmés partent par tranches, sous la limite du serveur de courriel (150 par heure).",
        "« Qui s'est connecté à son espace », juste dessous : par section, par UE ou tous les invités, la date de l'invitation, la première et la dernière connexion ; « Relancer les jamais connectés » réinvite d'un geste.",
        "La fiche (Accompagnement → Suivi) dit « invité le … · connecté depuis … ».",
      ],
    },
  ],

  etudiants: [
    {
      titre: "La photo d'identité",
      pour: 'sec coo dir',
      ou: "Étudiants → Inscriptions & PAE → Photos d'identité à valider ; Fiche → Identité → bloc Photo.",
      texte: "L'étudiant dépose sa photo dans son espace (Mes démarches → Photo) ; le secrétariat l'accepte ou la refuse (un mot). Le secrétariat peut aussi la déposer, ou la reprendre de la carte eID lue. Elle sert à la fiche, au trombinoscope (Ma liste d'un cours) et à la carte d'étudiant (PDF au format carte).",
      savoir: [
        "Demandée avec rappel, jamais bloquante.",
        "[[Retirer la photo]] demande un motif ; rien ne s'efface, l'espace le dit à l'étudiant.",
        "Fonction « Ma photo d'identité », née éteinte.",
      ],
    },
    {
      titre: "Inscrit, non admis",
      pour: 'sec coo dir',
      ou: "Étudiants → Inscriptions & PAE → Refus en 2e session → « Garder inscrits, non admis ».",
      texte: "Un étudiant refusé en seconde session (souvent en séjour limité aux études) peut rester inscrit aux UE qui dépendent de la refusée, sans y être admis. Il sort alors des groupes, des examens, des feuilles de notes et de délibération, des présences et des stages ; ses frais ne changent pas. Un encadré le dit en tête de sa fiche ; la grille des PAE montre ces UE en case grise hachurée ⊘.",
      savoir: [
        "Un motif est obligatoire.",
        "« Tous les SLE » traite la liste en un geste, après l'avoir nommée.",
        "Un refus corrigé en réussite fait tomber la marque.",
      ],
    },
    {
      titre: "Une section, ou deux",
      pour: 'sec coo dir',
      ou: "Fiche → Parcours → menu « Section » (+ Cursus · Changer de section…) ; Fiche → Identité → Section.",
      texte: "Un étudiant a une section principale et, au besoin, des sections en plus : il paraît dans leurs listes, examens, présences et PAE. « + Cursus » ajoute une section sans toucher à l'actuelle ; « Changer de section… » la remplace — une réorientation n'est pas une sortie.",
      savoir: [
        "Une section déduite de ses unités, pas encore posée, se dit en orange et se pose d'un clic ; Contrôler les dossiers pose en une fois la section déduite de tous les dossiers qui n'en ont pas (simulation d'abord).",
        "Le bandeau des archivés ou sortis qui gardent des unités les nomme ; « pas parti : réintégrer » corrige une sortie posée à tort.",
      ],
    },
    {
      titre: "Pièce d'identité et compte bancaire",
      pour: 'sec dir',
      ou: "Fiche → Identité.",
      texte: "Type de pièce (carte belge, carte pour étranger, carte française, autre pays de l'UE, passeport, autre), numéro, délivrance, fin de validité — lus aussi par l'eID, avec le numéro de registre national. Le compte bancaire de l'étudiant sert aux remboursements.",
      savoir: [
        "Filtre « Pièce d'identité expirée » dans la liste (direction, secrétariat).",
      ],
    },
    {
      titre: "Le planning du CESI",
      pour: 'sec dir',
      ou: "Étudiants → Accompagner → Planning du CESI.",
      texte: "On dépose l'export Excel du CESI (simulation d'abord) : un examen passé devient une visite de la fiche (Santé), un examen à venir un rendez-vous, une vaccination est notée. La HELB et le personnel sont écartés et nommés.",
    },
  ],

  frais: [
    {
      titre: "Rappeler les impayés",
      pour: 'sec dir',
      ou: "Étudiants → Frais → Rappel des impayés ; un seul étudiant : Fiche → Finances.",
      texte: "Un courriel à l'adresse d'institut : le montant, la communication structurée, le QR de paiement et, s'il y en a un, le plan d'étalement. Le texte est proposé, modifiable ; chaque envoi entre au registre des envois.",
      savoir: [
        "Tant qu'il reste à payer, l'espace de l'étudiant ferme « Mes documents » (plus d'attestation) et lui montre la somme due et le QR ; ses résultats restent visibles.",
        "La synthèse des finances de l'année (en ordre, en dette, à rembourser, étalements en retard, par section) et le relevé des impayés : Éditions → Étudiants → Listes et rapports.",
      ],
    },
  ],

  moi: [
    {
      titre: "Les notifications sur le téléphone",
      pour: 'ens sec coo dir',
      ou: "Mon compte (le bouclier de la barre du haut) → « Notifications sur ce téléphone » → [[Activer les notifications|fort]] ; dans les espaces : Mon compte.",
      texte: "La cloche, les messages de l'école et, pour l'étudiant, ses messages et ses documents déposés arrivent sur l'iPhone ou l'Android, sans application. À activer sur chaque appareil.",
      savoir: [
        "En production seulement ; sur iPhone, Lucie doit être installée sur l'écran d'accueil.",
      ],
    },
    {
      titre: "Les évaluations",
      pour: 'ens sec coo dir',
      ou: "Personnel → Évaluations ; dans l'espace enseignant : Moi et l'école → Mon évaluation.",
      texte: "La direction ouvre une évaluation sur un référentiel (les missions, les comportements, les compétences techniques), désigne l'évaluateur et fixe la date de remise. Chacun remplit sa grille de son côté, à l'aveugle : la grille de l'autre ne s'ouvre qu'une fois les deux soumises. Lucie met les deux côte à côte (concordant, proche, divergent, à clarifier), sans moyenne. Le compte rendu se valide par l'évaluateur, puis par l'évalué, qui peut y ajouter ses observations ; il reçoit alors sa référence et son PDF.",
      savoir: [
        "Les contenus sont chiffrés ; ouvrir une évaluation demande un code (application d'authentification, ou six chiffres par courriel), valable 15 minutes ; « Voir comme » est refusé.",
        "Seuls l'évalué, l'évaluateur, l'administrateur et le directeur y ont accès.",
        "Un référentiel s'aperçoit tel que la personne le remplira, sans rien enregistrer.",
        "La date de remise se déplace jusqu'à la validation.",
      ],
    },
  ],

  organisation: [
    {
      titre: "Les places par service, les périodes de stage, le parcours et la charge des superviseures",
      pour: 'coo sec dir',
      ou: "Organisation → Stages → 1. Les lieux (fiche d'un service ; « Les périodes de stage et la règle de parcours ») ; → 2. Affecter (choix de la période, carte « Places, parcours et charge »).",
      texte: "Un service est une ligne du répertoire : son secteur (hôpital, maison de repos, revalidation), les années d'études qu'il accueille, ses places PAR PÉRIODE, les numéros de stage où il accueille (Bordet : au stage 3 seulement) et la superviseure qui le suit. L'import du répertoire lit aussi ces colonnes (service, années, places, superviseure). Les périodes : pour chaque année d'études, Stage 1, 2, 3 avec les dates de chaque classe (l'organisation de l'UE : GR1, B/C). La règle de parcours, par année d'études : « au moins » (un hôpital, une maison de repos) ou « stage par stage » (stage 1 et 2 en maison de repos, stage 3 en hôpital ou revalidation). À l'affectation, on choisit la période : chacun reçoit les dates de sa classe, le service donne sa superviseure, et Lucie signale ce qui ne va pas — places dépassées, année non accueillie, stage non admis, parcours, superviseure qui aurait trop d'étudiants en même temps.",
      savoir: [
        "Lucie signale, elle ne bloque pas : « Affecter » écrit quand même.",
        "Les places se comptent par dates : les deux classes se partagent les places quand leurs stages se chevauchent.",
        "La charge : les périodes attribuées sur les cours de stage de la section ; 60 périodes = 4 étudiants par an (15 par étudiant) ; au plus 2 en même temps par tranche de 60 périodes ; les périodes utilisées = semaines de stage × 15 / 11.",
        "Les stages proposés suivent les périodes : un par période de la classe de l'étudiant.",
      ],
    },
    {
      titre: "Les grilles de l'enseignement clinique AeSI",
      pour: 'ens coo sec dir',
      ou: "Organisation → Stages → 6. Évaluation et heures → Fiches d'évaluation → UE de stage AeSI → [[Dispositif AeSI]] ; le superviseur remplit dans Mes stages.",
      texte: "Quatre fiches en un geste : l'équipe soignante (50), le superviseur (30), le rapport de stage (20) — leur poids dans la cote du STAGE — et l'ECOS, dont le poids est sa part de la cote de l'UE (25 %). Les fiches naissent avec les grilles de l'UE 337.1 — AA1 à AA6 pour l'équipe et le superviseur, AA7 pour le rapport —, leurs critères, leurs indicateurs et leurs ★ ; la coordination les retouche (une grille se colle aussi depuis Word : « 1. … » ouvre un critère, chaque ligne suivante est un indicateur). Chaque indicateur reçoit un statut (NO, NA, EA, RA, AA), jamais une note. Un critère est acquis si au moins la moitié de ses indicateurs observés sont en RA ou AA (un ★ compte double) ; un ★ non acquis le met en NA. Une compétence est acquise si tous ses critères le sont. Le superviseur pose un pourcentage par compétence dans la fourchette de son statut (EA 50 à 64, RA 65 à 79, AA 80 à 100) ; l'équipe, sur papier, coche une appréciation globale — Fragile, Conforme, Solide — que le superviseur encode avec ses statuts ; le rapport reçoit un pourcentage par indicateur (VA 50 à 79, A 80 à 100) ; l'ECOS, des stations notées.",
      savoir: [
        "Une compétence non acquise ne s'enregistre pas sans un commentaire sur l'indicateur qui a manqué (« hygiène des mains non réalisée aux moments requis, ★ 3.1 »).",
        "La cote du stage pondère ses trois grilles ; sous 50 %, elle vaut 0 : échec d'office du stage.",
        "La cote de l'UE (la moyenne des stages de l'année à 75 %, l'ECOS à 25 %) va d'office dans le carnet du cours, sur ses acquis : « Enseignement clinique — cote (stages et ECOS) ». Les grilles elles-mêmes y restent des repères.",
        "Une fois des grilles remplies, on reformule compétences, indicateurs et stations, sans en ajouter ni en retirer.",
      ],
    },
    {
      titre: "Préparer l'année",
      pour: 'sec coo dir',
      ou: "Organisation → Le programme → Préparer l'année.",
      texte: "Un assistant en trois étapes, pour l'année qui vient. 1. L'année et ses sections : l'année se crée en reprenant la structure (unités, cours, rattachements) sans les attributions ; quelles sections ouvrent, quels blocs, combien de nouveaux en BA1. 2. Le programme de chaque section : une UE par volet — sa structure (le verre : cours, activités, autonomie), ses activités (local, taille des groupes) et son évaluation, lue de la DUE. 3. La simulation : les effectifs projetés par UE (réussite de la dernière année complète, doubleurs, entrants, taux de poursuite), les groupes, et ce que coûte l'année ; « Adopter » écrit la proposition.",
      savoir: [
        "« Reprendre les attributions… » de l'année d'avant ou de l'année préparée, simulation d'abord.",
        "La pyramide de la section (blocs, UE, cohortes ; passé, en cours, projeté) se lit ici, dans Gestion, et s'imprime dans Éditions → Gestion.",
        "Le contrôle « au moins le dossier pour chaque étudiant » juge les cours (un groupe par activité, cours + autonomie, face au dossier).",
      ],
    },
    {
      titre: "Contrôler l'horaire",
      pour: 'sec coo dir',
      ou: "Organisation → Le temps de l'école → 5. L'horaire des cours → Contrôler.",
      texte: "Les séances à vérifier, en quatre familles, chacune avec son geste : relier une séance à son attribution (⇄), dire « même personne », rattacher à un cours ; et le contrôle « au moins le dossier pédagogique pour chaque étudiant ».",
      savoir: [
        "La coordination agit sur ses sections.",
      ],
    },
    {
      titre: "Mettre l'horaire à jour depuis Hyperplanning",
      pour: 'sec dir',
      ou: "Organisation → Le temps de l'école → 5. L'horaire des cours → Composer la semaine → « Plus » → Mettre à jour depuis Hyperplanning….",
      texte: "Ajoute, déplace, annule et pose les locaux d'après le nouvel export ; simulation d'abord.",
      savoir: [
        "Une séance posée ou retouchée dans Lucie n'est jamais écrasée.",
      ],
    },
    {
      titre: "Modifier plusieurs séances",
      pour: 'sec coo dir',
      ou: "Organisation → Le temps de l'école → 5. L'horaire des cours → Composer la semaine → « Plus » → Modifier plusieurs séances….",
      texte: "On trouve les séances d'un cours (professeur, période), on coche, et l'on change le cours, le professeur, l'heure ou le local en un geste.",
    },
    {
      titre: "Les plages d'examen",
      pour: 'sec coo dir',
      ou: "Organisation → Le temps de l'école → 7. Sessions : épreuves et délibérations → l'unité → menu « … » de la ligne du cours → Plusieurs passages… → [[Calculer des plages]].",
      texte: "Pour un oral ou une mise en situation qui se passe étudiant par étudiant : les jours et heures, la durée d'un passage, le battement, les pauses (midi, toutes les N), les jurys en parallèle ou l'écrit par vagues, l'ordre (A-Z, par groupe, au hasard). Lucie calcule ; on échange ou on bloque ; « Fixer » pose l'heure de chacun (listes à émarger, espace de l'étudiant).",
      savoir: [
        "L'étudiant peut classer ses préférences (jusqu'à trois moments, avant une date limite) dans son espace, Mes démarches → Mes examens ; Lucie sert les premiers choix, tire au sort un moment trop demandé, puis les 2e et 3e choix.",
        "Par groupes (mises en situation), les étudiants se choisissent des partenaires : des choix réciproques font un même groupe.",
      ],
    },
    {
      titre: "Les salles du campus",
      pour: 'sec dir',
      ou: "Organisation → Le temps de l'école → 11. Les salles du campus.",
      texte: "On dépose une fois l'export Hyperplanning des locaux du campus et, si on l'a, les inscrits par UE de la HELB, le calendrier des stages, le fichier des examens de janvier. Lucie montre qui occupe chaque salle, créneau par créneau. Cinq onglets : Le simulateur (déplacer, échanger, optimiser — aucun étudiant sans place, le moins de chaises vides), Ce que cela aurait changé, Attribuer les locaux (proposer, retoucher, valider, puis le fichier pour Hyperplanning), La session de janvier (locaux proposés pour les examens, retouches, validation), Les statistiques (qui utilise quoi).",
      savoir: [
        "Un lien secret, protégé par un code, ouvre la simulation à la HELB, sans compte, en lecture et commentaires ; il ne contient aucune donnée personnelle.",
        "L'impression au choix (couverture, journée des locaux, listes, jours) : Éditions → Organisation.",
        "Les TP donnés à l'hôpital ne sont pas dans l'export du campus.",
      ],
    },
    {
      titre: "Les locaux : externes, et par section",
      pour: 'sec coo dir',
      ou: "Organisation → Le temps de l'école → 10. Locaux.",
      texte: "Un local peut être externe, avec son adresse. La face « Par section » dit les types de locaux de chaque section.",
    },
    {
      titre: "Les invitations Teams",
      pour: 'sec dir',
      ou: "Organisation → Le temps de l'école → 1. Agenda de l'école → une semaine de la rangée Sessions.",
      texte: "Une délibération ou une épreuve datée envoie une invitation Teams aux professeurs concernés.",
      savoir: [
        "Fonction éteinte tant que la permission Microsoft n'est pas posée (Configuration → Accès → Mise en service).",
      ],
    },
  ],

  gestion: [
    {
      titre: "Composer",
      pour: 'coo dir',
      ou: "Gestion → Composer.",
      texte: "Trois questions — sur quoi, quel thème, pour qui — et Lucie propose les blocs qui conviennent (sans données nominatives pour un public qui ne doit pas en voir). On décoche, puis : lire à l'écran, imprimer le dossier, ou présenter (direction). Les années des résultats se choisissent. « Mes dossiers » garde une composition : la rouvrir, la mettre à jour, en faire une nouvelle ; supprimer ne retire que la composition, jamais les données.",
    },
    {
      titre: "Une section, en quatre étapes",
      pour: 'coo dir',
      ou: "Gestion → Une section.",
      texte: "1 Population et enseignants · 2 Attributions et coordination · 3 Frais et coûts (en UCE : ce que la section rapporte et coûte) · 4 Réussite et pédagogie (évolution, décisions par bloc, réussite unité par unité, boîtes à moustaches des cotes). Chaque partie se compare à l'IIP ou à l'ASBL par son propre interrupteur.",
      savoir: [
        "L'argent : direction seulement.",
      ],
    },
    {
      titre: "Le dossier du comité de pilotage",
      pour: 'dir',
      ou: "Gestion → « Dossier COPIL… » (ou Éditions → Gestion → Les dossiers).",
      texte: "Une section, les parties de son plan, un texte par partie (proposé, modifiable), une année par partie ; « Choisir les blocs » retire le détail ; « Enregistrer ce modèle » le garde pour la section. Sortie en A4 portrait, couverture à part, certaines parties en paysage.",
    },
    {
      titre: "Financements de l'ASBL",
      pour: 'dir',
      ou: "Gestion → L'école → tableaux détaillés → Financements de l'ASBL.",
      texte: "Département par département et section par section : étudiants, financement (dont le financement lissé du décret, UCE × pondération), salaires et ETP, ratios ; la MUCE par année (estimée et marquée « * » entre deux années connues).",
    },
    {
      titre: "Mes frais",
      pour: 'dir',
      ou: "Gestion → Budget et frais → Mes frais.",
      texte: "Les notes de frais de la personne connectée, sur le formulaire officiel de l'ASBL ; les pièces cochées s'envoient à la comptabilité.",
    },
    {
      titre: "Le questionnaire de fin d'UE",
      pour: 'coo dir',
      ou: "Gestion → Qualité → Questionnaires de fin d'UE.",
      texte: "À la fermeture de chaque UE, un questionnaire s'ouvre 21 jours dans l'espace de l'étudiant (Aujourd'hui). Il est anonyme : Lucie ne reçoit que les réponses. Gestion montre le taux de réponse, les moyennes, le détail par question et les textes libres ; le modèle des questions se règle.",
      savoir: [
        "Rien ne s'affiche sous cinq réponses.",
        "Fonction née éteinte.",
      ],
    },
  ],

  equipe: [
    {
      titre: "Les tâches répétées",
      pour: 'sec coo dir',
      ou: "Suivi d'équipe → Confier une tâche → Répéter ; la liste : Suivi d'équipe → Tâches répétées.",
      texte: "Chaque semaine, quinzaine, mois ou jour ouvrable, une occurrence à la fois ; les fermetures de l'école sont sautées ; rappel le jour même, copie le lendemain à qui l'a confiée si elle n'est pas faite.",
    },
  ],

  accueil: [
    {
      titre: "À valider par la direction",
      pour: 'dir',
      ou: "Tableau de bord → volet « À valider par la direction ».",
      texte: "Les valorisations décidées à valider (ouvre Instruire en série, déjà filtré), les aménagements à décider, les DUE soumises : « DUE à valider » ouvre une fenêtre où l'on fixe les pondérations et valide en série.",
    },
  ],

  deliberation: [
    {
      titre: "La délibération qui approche",
      pour: 'sec coo dir',
      texte: "Au fil d'activité : à J-10 et la veille, les professeurs de chaque cours et la coordination de la section sont prévenus.",
    },
  ],

  editions: [
    {
      titre: "Les pièces d'examen",
      pour: 'sec coo dir',
      ou: "Éditions → Étudiants → Examens (et le calendrier des sessions → « Imprimer le calendrier »).",
      texte: "Par épreuve : la liste à émarger (croix AR et mesures en fin de liste ; qui a besoin de quoi dans les consignes), la feuille de brouillon de l'épreuve (une page, 32 lignes, QR au pied ; une liasse par épreuve, numérotée), l'affiche aux valves. Le calendrier des examens, en tableau (A4 paysage, une ligne par cours : S1, délibération, visite, S2…) ou en graphiques (O-18 : la frise par UE, puis une page par jour, les locaux de 8 h à 21 h).",
      savoir: [
        "Une date posée par une coordination est « à vérifier » : le secrétariat est prévenu et la coche « Vérifiées ».",
        "Le secrétariat reçoit un rappel une semaine avant et la veille de chaque jour d'examens.",
      ],
    },
  ],

  mescours: [
    {
      titre: "La visite des copies, sur réservation",
      pour: 'ens coo dir',
      ou: "Espace enseignant → Mes cours → Mes notes → le cours → Visite des copies. Dans Lucie (coordination ou direction qui enseigne cette année) : Mes cours → le cours → Visite des copies ; aussi depuis la clôture de la délibération.",
      texte: "On pose une plage (date, heures, durée d'un créneau, places, lieu, un mot), puis [[Mettre en ligne et prévenir les étudiants en échec|IconCloudUpload]] : ils reçoivent un message dans leur espace et réservent, changent ou annulent leur créneau (Mes démarches → Visite des copies). On peut ensuite prévenir tout le cours, ou inscrire un étudiant soi-même.",
      savoir: [
        "La première plage pose la visite du calendrier des sessions.",
        "La visite paraît dans l'agenda du professeur (Ma semaine, Mes dates).",
        "Le secrétariat imprime les réservations à émarger : Éditions → Organisation → Listes et rapports → « Visites des copies — réservations ».",
      ],
    },
    {
      titre: "Les motivations après la délibération",
      pour: 'ens coo dir',
      ou: "Espace enseignant → Mes cours → Mes notes → le cours → Motivations.",
      texte: "Les étudiants ajournés ou refusés dont la séance est close, les acquis en échec que ce cours évalue, et le motif retenu au dossier. Là où il manque, vous l'écrivez ; le secrétariat et la direction adjointe en sont prévenus. Un motif déjà écrit ne se remplace pas ici.",
    },
  ],

  documentation: [
    {
      titre: "Les corrections préparées",
      pour: 'dir',
      ou: "Documentation → Actions → Corrections préparées.",
      texte: "Des corrections rédigées d'avance pour des textes publiés : chacune se lit avant / après, s'aperçoit en PDF, puis « Publier » écrit la version suivante des textes cochés, sans demander au personnel de relire. Le « PDF Campus » de la fenêtre d'un texte l'imprime au dessin Campus.",
    },
  ],

  config: [
    {
      titre: "La conservation des données",
      ou: "Configuration → Accès → Conservation des données.",
      texte: "Une durée par catégorie de données ; Lucie dit combien de lignes la dépassent aujourd'hui. Rien ne s'efface : la purge s'allumera quand le délégué à la protection des données aura validé les durées.",
    },
  ],
};

export const remplacements = {};
