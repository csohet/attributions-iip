// Lucie © 2025-2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* LES BROUILLONS PRÉPARÉS D'UN TEXTE DE LA DOCUMENTATION (3.6.071, Charles, 5 décembre 2026 : le « Guide de démarrage pour les
   enseignants » importé d'un PDF est illisible — colonnes mêlées, pied de page répété, pictogrammes en carrés ; tranché : « le
   réécrire par parties dans Lucie »). Un brouillon ne publie RIEN : « Réécrire par parties » l'ouvre dans l'éditeur à la place du
   découpage automatique, la direction relit, corrige et publie la version suivante. Un brouillon publié tel quel n'est plus proposé. */

const p = (...l) => l.map(x => `<p>${x}</p>`).join('');
const ul = (...l) => `<ul>${l.map(x => `<li>${x}</li>`).join('')}</ul>`;

export const BROUILLONS = {
  'lucie-guide-de-demarrage-pour-les-enseignants-2026-2027': {
    resume: 'Réécrit par parties pour l’espace enseignant (décembre 2026).',
    parties: [
      { titre: 'Le mot de la direction', resume: 'Lucie, une assistante pour chacun de nous.', points: [
        { titre: '', contenu: p(
          'Chères et chers collègues,',
          'Lucie est née d’une conviction simple : le temps que nous passons à recopier, à vérifier, à chercher un document ou à dissiper un malentendu est du temps que nous ne passons pas avec nos étudiants.',
          'Elle a été pensée pour nous simplifier la vie : communiquer plus facilement et plus directement, encoder une seule fois ce qui l’était deux ou trois fois, alléger les démarches administratives, et éviter les erreurs et les malentendus qui naissent de tout cela.',
          'Lucie n’est pas là pour surveiller, ni pour contrôler. C’est une assistante : elle se souvient à notre place, elle rappelle, elle propose — et c’est toujours vous qui décidez.',
          'Son seul but est de remettre notre métier au cœur de nos journées : former des étudiants, et de futurs professionnels qui prendront soin des autres.',
          'Lucie est jeune. Elle a encore ses maladresses, et elle grandira avec vous : chaque remarque, chaque idée envoyée par « Proposer une idée » la rend un peu meilleure. Je compte sur votre patience et votre bienveillance — pour elle, et pour celles et ceux qui la font vivre.',
          'Merci de faire ce chemin avec nous.',
          '<strong>Charles Sohet</strong>, directeur de l’Institut Ilya Prigogine') },
      ] },

      { titre: 'Entrer dans votre espace', resume: 'Votre espace enseignant a son adresse, votre mot de passe et vos appareils.', points: [
        { titre: 'L’adresse de votre espace', ou: 'enseignants.lucie-iip.be',
          contenu: p('Les enseignants travaillent dans leur <strong>espace enseignant</strong>, à l’adresse <strong>enseignants.lucie-iip.be</strong>. Il fonctionne sur ordinateur, tablette et téléphone ; on peut l’ajouter à l’écran d’accueil du téléphone comme une application.'),
          savoir: ['L’adresse de Lucie (www.lucie-iip.be) est celle de l’administration : un compte enseignant y est renvoyé vers son espace.'] },
        { titre: 'La première visite', ou: 'enseignants.lucie-iip.be → Recevoir mon lien',
          contenu: p('Tapez votre adresse de l’institut et demandez votre lien. Il arrive dans votre boîte de l’institut et vous mène à choisir votre mot de passe.'),
          savoir: ['Le lien ne part qu’à votre adresse de l’institut (prenom.nom@institut-prigogine.be).', 'Personne d’autre que vous ne connaît votre mot de passe : ni la direction, ni le secrétariat.'] },
        { titre: 'Vos appareils reconnus', ou: 'Moi et l’école → Mon compte',
          contenu: p('Sur un appareil nouveau, un code à six chiffres vous est envoyé en plus du mot de passe ; vous pouvez alors « reconnaître cet appareil ». Trois appareils au plus ; au-delà, vous choisissez lequel remplacer.'),
          savoir: ['Sur un ordinateur partagé, ne faites pas reconnaître l’appareil.'] },
      ] },

      { titre: 'Se repérer', resume: 'Un menu à gauche, et « Aujourd’hui » comme point de départ.', points: [
        { titre: 'Aujourd’hui', ou: 'Aujourd’hui',
          contenu: p('Votre point de départ : la frise de vos séances du jour, puis ce qui vous attend — textes à confirmer, notes à encoder, présences à compléter, messages.'),
          savoir: ['Touchez une séance de la frise : son cours s’ouvre.', 'En haut : « Contacter » (secrétariat, coordination, urgence) et « Proposer une idée ».'] },
        { titre: 'Le menu', contenu: ul(
          '<strong>Éditions</strong> : les pièces d’un de vos cours (listes, émargement, résultats…), en PDF ou en Excel.',
          '<strong>Mes cours</strong> : mes étudiants, mes unités, mes présences, mes notes, mes examens.',
          '<strong>À rendre</strong> : les avis demandés (valorisation des acquis, aménagements raisonnables), les mesures d’aménagement à appliquer, vos prestations d’expert.',
          '<strong>Mes suivis</strong> : les stages que vous supervisez, et bientôt vos TFE.',
          '<strong>Mon agenda</strong> : vos examens, vos délibérations, votre semaine et l’année de l’école.',
          '<strong>Moi et l’école</strong> : ma fiche, mon évaluation, les textes de l’école, mon compte, l’aide.') },
        { titre: 'La visite guidée et l’aide', ou: 'Moi et l’école → Aide',
          contenu: p('Une visite guidée s’ouvre à votre première entrée : elle ouvre chaque écran et vous montre ce qu’il contient. L’aide de l’espace porte le mode d’emploi illustré, chapitre par chapitre.'),
          savoir: ['« Revoir la visite guidée » la relance à tout moment.'] },
      ] },

      { titre: 'Ce qui est attendu de vous', resume: 'Dans l’ordre où vous le rencontrerez au fil de l’année.', points: [
        { titre: 'Confirmer les textes de l’école', ou: 'Moi et l’école → L’école',
          contenu: p('Certains textes s’imposent à vous (règlement des études, circulaire examens). Ouvrez-les, puis « Je confirme avoir pris connaissance ». Un document que l’école vous adresse (votre contrat…) s’ouvre et s’accuse de même.') },
        { titre: 'Prendre les présences', ou: 'Mes cours → Mes présences, ou la séance dans Aujourd’hui',
          contenu: p('Une case par étudiant et par séance : <strong>P</strong> présent, <strong>P*</strong> en retard (il compte présent), <strong>A</strong> absent, <strong>J</strong> absence justifiée avec son motif. Vous pouvez aussi projeter le <strong>QR de présence</strong> de la séance : les étudiants le scannent avec leur téléphone.'),
          savoir: ['Une séance passée sans présences reste à compléter : elle vous est rappelée dans « Aujourd’hui ».'] },
        { titre: 'Encoder les notes', ou: 'Mes cours → Mes notes',
          contenu: p('Une ligne par étudiant, une colonne par acquis d’apprentissage. Votre carnet de cotes garde vos évaluations (tests, travaux) et se reprend dans la feuille de notes.'),
          savoir: ['Une note sous 10 s’enregistre avec son justificatif : c’est lui qui motive la décision du Conseil des études.',
            'Après la délibération de première session, la feuille s’ouvre sur la seconde : seuls les ajournés de votre cours, sur leurs acquis à représenter.'] },
        { titre: 'Rendre vos avis', ou: 'À rendre → Les avis à rendre',
          contenu: p('Quand un étudiant demande une valorisation des acquis ou un aménagement raisonnable, l’école vous demande votre avis. Il est écrit et motivé : c’est lui qui fonde la décision.'),
          savoir: ['Pour un aménagement, vous ne voyez que les mesures accordées : le dossier de l’étudiant reste confidentiel.'] },
        { titre: 'Vos unités : dossier pédagogique et DUE', ou: 'Mes cours → Mes unités',
          contenu: p('Chaque unité que vous donnez, étape par étape : lire le dossier pédagogique, croiser les acquis et le programme, pondérer, rédiger la DUE. Titulaire d’un cours de l’unité, vous écrivez ; la direction valide.') },
      ] },

      { titre: 'Une question, une idée ?', points: [
        { titre: '', contenu: p('« Proposer une idée », en haut de votre espace, arrive à la direction : elle y répond, et la réponse revient vers vous. Pour une question pratique, « Contacter » vous met en relation avec le secrétariat ou votre coordination.'),
          savoir: ['Lucie évolue au fil des semaines : les écrans peuvent changer ; ce qui est attendu de vous, et l’endroit où le trouver, reste le même.'] },
      ] },
    ],
  },
};

export function brouillonDe(cle) { return BROUILLONS[cle] || null; }
