export const OFFICIAL_ASSETS = {
  logos: {
    amp: '/assets/official/logo-amp.png',
    fpk: '/assets/official/logo-fpk.png',
    teampulse: '/assets/official/logo-teampulse.png',
  },
  hero: '/assets/official/hero-parkour.jpg',
  history: '/assets/official/parkour-histoire.jpg',
  group: '/assets/official/groupe-amp.jpg',
  activities: {
    cours: '/assets/official/activite-cours.jpg',
    demo: '/assets/official/activite-demo.jpg',
    initiation: '/assets/official/activite-initiation.jpg',
  },
  cours1014: [
    '/assets/official/cours-10-14-1.jpg',
    '/assets/official/cours-10-14-2.jpg',
    '/assets/official/cours-10-14-3.jpg',
  ],
};

export const ACTIVITIES_SHOWCASE = [
  {
    id: 'cours',
    title: 'Cours hebdomadaires',
    subtitle: '10-14 ans & +15 ans',
    image: OFFICIAL_ASSETS.activities.cours,
    description:
      'Séances structurées deux fois par semaine en extérieur sur les spots de Montpellier et en gymnase au Palais Universitaire des sports.',
  },
  {
    id: 'initiation',
    title: 'Initiations & Stages',
    subtitle: 'Dès 7 ans',
    image: OFFICIAL_ASSETS.activities.initiation,
    description:
      'Stages vacances et initiations collectives pour découvrir les bases du déplacement urbain, les réceptions et la lecture d’obstacles.',
  },
  {
    id: 'demo',
    title: 'Démonstrations & Jams',
    subtitle: 'Événements AMP',
    image: OFFICIAL_ASSETS.activities.demo,
    description:
      'Journées spéciales, jams inter-associations et démonstrations publiques pour partager les valeurs de la discipline.',
  },
];

export const AMP_VALUES = [
  {
    id: 'entraide',
    title: 'Entraide',
    description:
      'Progresser ensemble sans compétition toxique : chaque pratiquant assure la sécurité, le conseil et le soutien du groupe.',
  },
  {
    id: 'depassement',
    title: 'Dépassement',
    description:
      'Apprivoiser l’appréhension par la technique, la répétition maîtrisée et la connaissance précise de ses limites.',
  },
  {
    id: 'partage',
    title: 'Partage',
    description:
      'Une association 100 % bénévole depuis 2009 où les anciens transmettent leur expérience aux nouvelles générations.',
  },
  {
    id: 'respect',
    title: 'Respect',
    description:
      'Respect de son corps, des autres usagers de l’espace public et du mobilier urbain montpelliérain.',
  },
];

export const COURSE_GROUPS = [
  {
    id: '10-14-debutant',
    ageCategory: '10-14 ans',
    level: 'Débutant',
    title: '10-14 ans - Débutant',
    priceEur: 180,
    image: '/assets/official/cours-10-14-1.jpg',
    summary: 'Bases du franchissement, réceptions sécurisées, motricité urbaine et lecture d’environnement.',
    sessions: [
      {
        day: 'Mercredi',
        time: '17h00 - 18h30',
        location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
        note: 'Lieu de RDV confirmé chaque semaine sur l’Espace Membre',
      },
      {
        day: 'Samedi',
        time: '09h30 - 11h00',
        location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
        note: 'Séance technique & jeux de déplacement',
      },
    ],
  },
  {
    id: '10-14-avance',
    ageCategory: '10-14 ans',
    level: 'Avancé',
    title: '10-14 ans - Avancé',
    priceEur: 180,
    image: '/assets/official/cours-10-14-2.jpg',
    summary: 'Enchaînements fluides, précision, passements engagés et travail en gymnase.',
    sessions: [
      {
        day: 'Jeudi',
        time: '20h00 - 21h00',
        location: 'Palais Universitaire des sports',
        address: '1243 Av. du Pic Saint-Loup, Montpellier',
        note: 'Séance en intérieur (agrès & modules)',
      },
      {
        day: 'Samedi',
        time: '11h00 - 12h30',
        location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
        note: 'Mise en application sur les spots de Montpellier',
      },
    ],
  },
  {
    id: '15-plus-debutant',
    ageCategory: '+15 ans',
    level: 'Débutant',
    title: '+15 ans - Débutant',
    priceEur: 160,
    image: '/assets/official/activite-cours.jpg',
    summary: 'Conditionnement physique fonctionnel, roulades, sauts de précision et franchissements fondamentaux.',
    sessions: [
      {
        day: 'Mardi',
        time: '18h30 - 20h00',
        location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
        note: 'Travail technique & renforcement',
      },
      {
        day: 'Dimanche',
        time: '15h00 - 17h00 (Hiver) / 18h00 - 20h00 (Été)',
        location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
        note: 'Session collective multi-niveaux',
      },
    ],
  },
  {
    id: '15-plus-avance',
    ageCategory: '+15 ans',
    level: 'Avancé',
    title: '+15 ans - Avancé',
    priceEur: 180,
    image: '/assets/official/activite-demo.jpg',
    summary: 'Perfectionnement technique, lignes longues, acrobatie appliquée et entraînement en gymnase.',
    sessions: [
      {
        day: 'Jeudi',
        time: '20h00 - 22h00',
        location: 'Palais Universitaire des sports',
        address: '1243 Av. du Pic Saint-Loup, Montpellier',
        note: 'Créneau gymnase 2h',
      },
      {
        day: 'Dimanche',
        time: '15h00 - 17h00 (Hiver) / 18h00 - 20h00 (Été)',
        location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
        note: 'Session collective & défis techniques',
      },
    ],
  },
];

export const INCLUDED_KIT = [
  'Adhésion annuelle à l’Association Montpellier Parkour (AMP)',
  'Assurance pratique Parkour dédiée (FPK)',
  'Licence Fédération de Parkour (FPK)',
];

export const TEAM_ROSTER = [
  {
    name: 'Théo',
    role: 'Président & Encadrant',
    pole: 'Bureau / Encadrement',
    image: '/assets/official/team-theo.jpg',
  },
  {
    name: 'Floriane',
    role: 'Trésorière',
    pole: 'Bureau',
    image: '/assets/official/team-floriane.jpg',
  },
  {
    name: 'Manon',
    role: 'Secrétaire',
    pole: 'Bureau',
    image: '/assets/official/team-manon.jpg',
  },
  {
    name: 'Mehdi',
    role: 'Responsable encadrants / Coach',
    pole: 'Encadrement',
    image: '/assets/official/team-mehdi.jpg',
  },
  {
    name: 'Maix',
    role: 'Encadrant',
    pole: 'Encadrement',
    image: '/assets/official/team-maix.jpg',
  },
  {
    name: 'Evane',
    role: 'Encadrante',
    pole: 'Encadrement',
    image: '/assets/official/team-evane.jpg',
  },
  {
    name: 'Louis',
    role: 'Encadrant',
    pole: 'Encadrement',
    image: '/assets/official/team-louis.jpg',
  },
  {
    name: 'Simon',
    role: 'Encadrant',
    pole: 'Encadrement',
    image: '/assets/official/team-simon.jpg',
  },
];

export const MONTPELLIER_SPOTS = [
  {
    name: 'Antigone & Place du Nombre d’Or',
    tram: 'Tram L1 / L4 - Place de l’Europe',
    focus: 'Murets, symétrie, sauts de précision, lignes fluides',
  },
  {
    name: 'Esplanade Charles-de-Gaulle & Corum',
    tram: 'Tram L1 / L2 / L4 - Corum',
    focus: 'Escaliers, rampes, franchissements techniques',
  },
  {
    name: 'Quartier Richter & Rives du Lez',
    tram: 'Tram L1 / L3 / L4 - Rives du Lez',
    focus: 'Modules béton, enchaînements et travail d’endurance',
  },
  {
    name: 'Palais Universitaire des sports',
    tram: 'Bus / Vélo - 1243 Av. du Pic Saint-Loup',
    focus: 'Gymnase intérieur (groupes Avancés le jeudi soir)',
  },
];

export const FALLBACK_EVENTS = [
  {
    id: 'demo-stage-vacances',
    title: 'Stage Vacances - Découverte & Perfectionnement (dès 7 ans)',
    category: 'stage',
    date: 'Prochaines vacances scolaires',
    location: 'Montpellier - Centre & Antigone',
    memberPriceEur: 25,
    nonMemberPriceEur: 35,
    capacity: 24,
    spotsLeft: 9,
    description: 'Journée complète encadrée par l’équipe AMP : apprentissage des bases, sécurité des réceptions et défis collectifs.',
  },
  {
    id: 'demo-jam-amp',
    title: 'Journée Spéciale AMP - Jam Urbaine',
    category: 'evenement',
    date: 'Samedi 14h00 - 18h00',
    location: 'Esplanade de l’Europe / Antigone',
    memberPriceEur: 0,
    nonMemberPriceEur: 10,
    capacity: 60,
    spotsLeft: 22,
    description: 'Rassemblement ouvert à tous pour pratiquer ensemble sur les spots emblématiques de Montpellier.',
  },
  {
    id: 'demo-voyage-amp',
    title: 'Voyage AMP - Déplacement Inter-Assos',
    category: 'voyage',
    date: 'Week-end Printemps',
    location: 'Lisses / Dame du Lac',
    memberPriceEur: 65,
    nonMemberPriceEur: 90,
    capacity: 18,
    spotsLeft: 5,
    description: 'Week-end associatif à la découverte des spots historiques du Parkour français.',
  },
];

export const FALLBACK_PRODUCTS = [
  {
    id: 'prod-tshirt-amp',
    name: 'T-Shirt Technique AMP',
    category: 'Textile',
    priceEur: 22,
    description: 'Coupe athlétique respirante, marquage poitrine et dos Montpellier Parkour. Retrait aux entraînements.',
    variants: [
      { id: 'ts-noir-s', label: 'Noir Obsidienne - S', stock: 8 },
      { id: 'ts-noir-m', label: 'Noir Obsidienne - M', stock: 12 },
      { id: 'ts-noir-l', label: 'Noir Obsidienne - L', stock: 6 },
      { id: 'ts-bleu-m', label: 'Bleu Électrique - M', stock: 4 },
    ],
  },
  {
    id: 'prod-sweat-amp',
    name: 'Sweat à Capuche AMP Heavyweight',
    category: 'Textile',
    priceEur: 45,
    description: 'Molleton épais 350g idéal pour les échauffements d’hiver en extérieur.',
    variants: [
      { id: 'sw-noir-s', label: 'Noir - S', stock: 5 },
      { id: 'sw-noir-m', label: 'Noir - M', stock: 7 },
      { id: 'sw-noir-l', label: 'Noir - L', stock: 3 },
    ],
  },
  {
    id: 'prod-gourde-amp',
    name: 'Gourde Inox AMP 750ml',
    category: 'Accessoire',
    priceEur: 16,
    description: 'Acier inoxydable double paroi, gravure laser AMP. Zéro plastique pour les séances en extérieur.',
    variants: [{ id: 'gd-noir', label: 'Noir Mat - 750ml', stock: 14 }],
  },
  {
    id: 'prod-bracelet-amp',
    name: 'Bracelet Silicone AMP',
    category: 'Accessoire',
    priceEur: 5,
    description: 'Bracelet officiel de l’association, noir mat avec lettrage bleu électrique.',
    variants: [{ id: 'br-std', label: 'Taille Unique', stock: 30 }],
  },
];

export const RELATIONSHIP_OPTIONS = [
  'Père',
  'Mère',
  'Tuteur / Tutrice légal(e)',
  'Grand-parent',
  'Frère / Sœur',
  'Oncle / Tante',
  'Autre proche',
];
