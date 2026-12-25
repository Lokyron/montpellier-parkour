import { getSetting, setSetting } from '../db.js';
import { AppError } from '../middleware/error.js';

export const DEFAULT_SITE_CONTENT = {
  // Clés historiques conservées pour rétrocompatibilité
  hero_slides: [
    '/assets/official/banniere/DSC6872-scaled.webp',
    '/assets/official/banniere/cropped-DSC0889-1-scaled-1.webp',
    '/assets/official/banniere/cropped-DSC0903-scaled-1.webp',
    '/assets/official/banniere/cropped-DSC7490-scaled-1.webp',
  ],
  hero_title: 'Association Montpellier Parkour',
  hero_slogan: 'Construis ta confiance, maîtrise ton mouvement.',
  hero_subtitle:
    'Depuis 2009, l’Association Montpellier Parkour (100 % bénévole, affiliée FPK) transmet la discipline en extérieur dans les rues de Montpellier, dans un esprit d’entraide et de progression durable.',
  hero_stats: [
    { value: '2009', label: 'Création de l’association à Montpellier' },
    { value: '100 %', label: 'Équipe dirigeante et encadrants bénévoles' },
    { value: 'FPK', label: 'Affiliée Fédération de Parkour' },
    { value: 'Dès 160 €', label: 'Saison complète licence + assurance + t-shirt (selon groupe)' },
  ],
  cours_img: '/assets/official/activite-cours.webp',
  demo_img: '/assets/official/activite-demo.webp',
  initiation_img: '/assets/official/activite-initiation.webp',
  histoire_img: '/assets/official/parkour-histoire.webp',

  // Contenu structuré complet par section / page
  global: {
    brand_title: 'Montpellier Parkour',
    brand_subtitle: 'Association Loi 1901 • Affiliée FPK depuis 2009',
    header_logo: '/assets/official/drive/visuel-face.webp',
    footer_logo: '/assets/official/drive/visuel-face-blanc-trim.webp',
    footer_about:
      'Association loi 1901 fondée en 2009, 100 % bénévole et affiliée à la Fédération de Parkour (FPK). Cours hebdomadaires en extérieur et en gymnase à Montpellier.',
    footer_fpk_logo: '/assets/official/logo-fpk.webp',
    footer_teampulse_logo: '/assets/official/logo-teampulse.webp',
    instagram_url: 'https://www.instagram.com/montpellier_parkour/',
    youtube_url: 'https://www.youtube.com/@montpellierparkour',
    facebook_url: 'https://www.facebook.com/MontpellierParkour/',
    google_reviews_url: 'https://www.google.com/search?q=Montpellier+Parkour+avis',
  },

  landing: {
    slides: [
      { src: '/assets/official/banniere/DSC6872-scaled.webp', objectPosition: '54% 78%', shiftX: '0px' },
      { src: '/assets/official/banniere/cropped-DSC0889-1-scaled-1.webp', objectPosition: '47% 45%', shiftX: '11%' },
      { src: '/assets/official/banniere/cropped-DSC0903-scaled-1.webp', objectPosition: '48% 40%', shiftX: '11%' },
      { src: '/assets/official/banniere/cropped-DSC7490-scaled-1.webp', objectPosition: '49% 38%', shiftX: '0px' },
    ],
    hero_eyebrow: 'Association',
    hero_lead:
      'Depuis 2009, l’Association Montpellier Parkour (100 % bénévole, affiliée FPK) transmet la discipline en extérieur dans les rues de Montpellier, dans un esprit d’entraide et de progression durable.',
    cta_primary_label: 'Découvrir les cours & tarifs',
    cta_secondary_label: 'Démarrer mon inscription',
    kpis: [
      { value: '2009.', label: 'Création de l’asso' },
      { value: 'FPK/', label: 'Fédération de Parkour' },
      { value: '100%', label: 'Équipe Bénévole' },
    ],
    activities_eyebrow: 'Nos activités',
    activities_title: 'Une pratique adaptée à chaque envie',
    activities_subtitle:
      'En plein air sur l’architecture montpelliéraine, chaque séance privilégie la sécurité et le plaisir.',
    activities: [
      {
        badge: 'Hebdomadaire',
        badge_variant: 'accent',
        title: 'Cours réguliers à l’année',
        description:
          '4 groupes de niveaux (10–14 ans et +15 ans) encadrés deux fois par semaine sur les spots de Montpellier.',
        image: '/assets/official/activite-cours.webp',
      },
      {
        badge: 'Événements',
        badge_variant: 'warning',
        title: 'Démonstrations & Jams',
        description:
          'Rencontres associatives, sorties inter-clubs et événements locaux pour partager la culture du déplacement.',
        image: '/assets/official/activite-demo.webp',
      },
      {
        badge: 'Dès 7 ans',
        badge_variant: 'success',
        title: 'Stages & Initiations',
        description:
          'Stages pendant les vacances scolaires et interventions collectivités pour découvrir franchissements et réceptions.',
        image: '/assets/official/activite-initiation.webp',
      },
    ],
    goals_eyebrow: 'Accès rapide',
    goals_title: 'Choisissez votre parcours',
    goals_subtitle:
      'Cliquez directement sur « S’inscrire » pour ouvrir le dossier avec la formule pré-sélectionnée (création de compte requise).',
    goals_youth_badge: 'Jeunes • 2 groupes',
    goals_youth_title: '10–14 ans',
    goals_youth_desc:
      'Groupes Débutant (mercredi & samedi) et Avancé (jeudi gymnase & samedi). Motricité, équilibre et autonomie.',
    goals_adult_badge: 'Lycéens & Adultes',
    goals_adult_title: '+15 ans',
    goals_adult_desc:
      'Groupes Débutant (mardi & dimanche) et Avancé (jeudi 2h au Palais Universitaire & dimanche).',
    goals_stage_badge: 'Vacances scolaires',
    goals_stage_title: 'Stages & Découverte',
    goals_stage_desc:
      'Stages Découverte dès 7 ans et Perfectionnement pendant les vacances, avec billetterie QR Code dédiée.',
  },

  cours: {
    hero_eyebrow: 'Saison Sportive - Montpellier',
    hero_title: 'Cours & Tarifs',
    hero_lead:
      'Deux entraînements par semaine par groupe, encadrés par nos bénévoles diplômés FPK, principalement en extérieur (accessibles en tramway).',
    aid_eyebrow: 'Aides Financières & Réductions Immédiates',
    aid_title: 'Pass’Sport (-50 €) & Coup de Pouce Jeune (-50 €)',
    aid_description:
      'Les deux aides sont cumulables et déduites immédiatement lors de votre inscription en ligne. Si vous attendez encore votre justificatif, réservez votre place gratuitement pendant 7 jours avant paiement.',
    kit_items: [
      'Adhésion annuelle à l’Association Montpellier Parkour (AMP)',
      'Assurance pratique Parkour dédiée (FPK)',
      'Licence Fédération de Parkour (FPK)',
    ],
  },

  association: {
    hero_eyebrow: 'Association Loi 1901 - 100 % Bénévole',
    hero_title: 'L’Association AMP',
    hero_lead:
      'Créée en 2009 à Montpellier, l’AMP rassemble passionnés, encadrants diplômés FPK et nouveaux pratiquants autour d’une pratique libre, sécurisée et solidaire.',
    history_eyebrow: 'Histoire & Indépendance',
    history_title: '15 ans de terrain à Montpellier',
    history_text:
      'Depuis 2009, Montpellier Parkour refuse toute logique commerciale : nos dirigeants et coachs sont intégralement bénévoles. Les cotisations financent directement l’assurance, la licence fédérale FPK, le matériel pédagogique et les déplacements associatifs.',
    group_image: '/assets/official/groupe-amp.webp',
    team_eyebrow: 'Encadrement & Bureau',
    team_title: 'L’équipe bénévole',
    values: [
      {
        title: 'Entraide',
        description:
          'Chaque pratiquant progresse à son rythme, soutenu par le groupe et les encadrants sans compétition interne.',
      },
      {
        title: 'Dépassement',
        description:
          'Apprendre à apprivoiser ses appréhensions avec méthode, préparation physique et technique progressive.',
      },
      {
        title: 'Partage',
        description:
          'Transmettre la culture du Parkour montpelliérain entre générations lors des cours, jams et voyages.',
      },
      {
        title: 'Respect',
        description:
          'Respect de son corps, des autres usagers de l’espace public et du mobilier urbain montpelliérain.',
      },
    ],
  },

  parkour: {
    hero_eyebrow: 'Culture & Discipline',
    hero_title: 'C’est quoi le Parkour ?',
    hero_lead:
      'Né en France dans les années 1990, l’Art du Déplacement consiste à se déplacer efficacement, librement et en sécurité dans n’importe quel environnement, sans matériel.',
    history_eyebrow: '01 • Origines & Histoire',
    history_title: 'De Lisses aux rues du monde entier',
    history_p1:
      'Le Parkour trouve ses racines à la fin des années 1980 en région parisienne (Lisses, Évry, Sarcelles), sous l’impulsion de David Belle et du collectif des Yamakasi (Châu Belle Dinh, Williams Belle, Yann Hnautra, Laurent Piemontesi, Guylain N’Guba Boyeke, Charles Perrière, Malik Diouf).',
    history_p2:
      'Inspiré de la Méthode Naturelle de Georges Hébert (« Être fort pour être utile »), le Parkour prône la maîtrise de soi, l’adaptation aux obstacles urbains ou naturels et la solidarité. Popularisé mondialement dans les années 2000 via les documentaires et films cultes (Yamakasi, Banlieue 13), il s’est structuré en France autour d’associations locales passionnées.',
    history_gallery: [
      {
        src: '/assets/official/parkour-david-belle.webp',
        caption: 'David Belle - Pionnier du Parkour',
        alt: 'David Belle, pionnier du Parkour',
      },
      {
        src: '/assets/official/parkour-yamakasi.webp',
        caption: 'Les Yamakasi - L’Art du Déplacement',
        alt: 'Le collectif des Yamakasi',
      },
      {
        src: '/assets/official/parkour-banlieue13.webp',
        caption: 'Banlieue 13 - Rayonnement mondial',
        alt: 'Banlieue 13 et la diffusion mondiale du Parkour',
      },
    ],
    today_eyebrow: '02 • Le Parkour aujourd’hui',
    today_title: 'Une reconnaissance internationale croissante',
    today_intro:
      'Aujourd’hui pratiqué sur tous les continents, le Parkour rassemble à la fois une culture de rue non-compétitive fidèle à ses valeurs d’origine et de grands rendez-vous internationaux qui font rayonner la discipline auprès du grand public.',
    today_image: '/assets/official/parkour-aujourdhui.webp',
    today_highlights: [
      {
        title: 'Le FISE Montpellier',
        description:
          'Chaque printemps sur les rives du Lez, le Festival International des Sports Extrêmes accueille des épreuves majeures de Parkour Freestyle et Speed-Run devant des dizaines de milliers de spectateurs.',
      },
      {
        title: 'Les Jeux Olympiques (LA 2028)',
        description:
          'Après plusieurs années de discussions internationales, la discipline continue sa progression vers les grands rendez-vous multisports, tout en posant la question essentielle de son indépendance.',
      },
    ],
    fed_eyebrow: '03 • Gouvernance & Valeurs',
    fed_title: 'FPK vs FIG : deux visions du Parkour',
    fed_subtitle:
      'En France et à l’international, deux fédérations encadrent la discipline avec des approches différentes. Comprendre cette distinction est au cœur de l’engagement de Montpellier Parkour.',
    fpk_title: 'Fédération de Parkour (FPK)',
    fpk_subtitle: 'Fédération dédiée & indépendante',
    fpk_logo: '/assets/official/logo-fpk.webp',
    fpk_points: [
      'Créée par et pour les pratiquants de Parkour afin de préserver l’esprit originel de la discipline.',
      'Forme les encadrants associatifs avec des brevets spécialisés en milieu urbain et en sécurité.',
      'Défend une pratique libre, inclusive et non-exclusivement tournée vers la compétition.',
      'Reconnue par la communauté historique des traceurs en France.',
    ],
    fig_title: 'Fédération Internationale de Gymnastique (FIG)',
    fig_subtitle: 'Approche gymnique & compétitive',
    fig_logo: '/assets/official/logo-fig.webp',
    fig_points: [
      'Fédération historique de gymnastique ayant intégré le Parkour comme discipline annexe en 2017–2018.',
      'Orientation fortement axée sur la compétition standardisée (modules artificiels, format coupe du monde).',
      'Approche contestée par de nombreuses associations fondatrices attachées à l’autonomie du Parkour.',
    ],
    affiliation_title: 'Le choix de l’AMP : affiliée à la FPK',
    affiliation_text:
      'Depuis sa création, l’Association Montpellier Parkour est fièrement affiliée à la Fédération de Parkour (FPK). Ce choix garantit à nos adhérents une licence officielle dédiée au Parkour, une assurance adaptée à la pratique urbaine et des encadrants formés dans le respect des valeurs d’entraide et de liberté.',
    affiliation_visual: '/assets/official/drive/visuel-face.webp',
  },

  cartes: {
    hero_eyebrow: 'Terrain & Découverte',
    hero_title: 'Carte des Spots & Voyages',
    hero_lead:
      'Retrouvez les principaux lieux d’entraînement montpelliérains ainsi que les destinations de voyages et jams de l’association.',
    warning_text:
      'Attention aux propriétés privées et au voisinage : pratiquez toujours dans le respect des lieux, des habitants et des règles de sécurité. En cours encadré, le lieu de RDV exact est confirmé chaque semaine sur l’Espace Membre.',
  },

  stages: {
    hero_eyebrow: 'Vacances, Jams & Sorties',
    hero_title: 'Stages & Événements',
    hero_lead:
      'Inscrivez-vous en ligne aux stages vacances (dès 7 ans), événements spéciaux et sorties associatives. Billets QR Code générés automatiquement.',
  },

  boutique: {
    hero_eyebrow: 'Équipement officiel AMP',
    hero_title: 'Boutique',
    hero_lead:
      'Portez les couleurs de Montpellier Parkour. Commandez en ligne et récupérez vos articles directement auprès des encadrants aux entraînements.',
    pickup_notice:
      'Aucun frais de port : la remise s’effectue exclusivement en main propre lors des cours hebdomadaires.',
  },

  adhesion: {
    hero_eyebrow: 'Saison Sportive AMP',
    hero_title: 'Adhésion en ligne',
    hero_lead:
      'Créez votre compte, choisissez votre groupe, appliquez vos aides (Pass’Sport, Coup de Pouce) et déposez vos pièces justificatives.',
  },

  documents: {
    hero_eyebrow: 'Dossier administratif & Confidentialité',
    hero_title: 'Documents & RGPD',
    hero_lead:
      'Voici les 5 pièces demandées lors de l’adhésion, validées par le secrétariat depuis votre Espace Membre.',
    workflow_title: 'Workflow de validation',
    workflow_text:
      'Chaque pièce déposée passe par les statuts : En attente → Validé ou Refusé (avec motif explicite). En cas de refus, vous pouvez redéposer un nouveau fichier à tout moment depuis votre Espace Membre.',
    rgpd_title: 'Protection des données (RGPD)',
    rgpd_text:
      'Les pièces sensibles (certificat médical, photo d’identité, attestation RC) sont chiffrées en transit, stockées de manière cloisonnée (accès réservé au secrétariat) et font l’objet d’une purge automatique en fin de saison.',
    required_docs: [
      {
        code: 'REGLEMENT',
        title: 'Règlement intérieur signé',
        audience: 'Tous les adhérents',
        description:
          'Atteste de l’engagement à respecter les consignes de sécurité, les encadrants et le matériel urbain.',
      },
      {
        code: 'IMAGE',
        title: 'Autorisation de droit à l’image',
        audience: 'Tous (accord ou refus au choix)',
        description:
          'Formulaire simple pour autoriser ou refuser la publication de photos/vidéos sur les supports AMP.',
      },
      {
        code: 'RC',
        title: 'Attestation de Responsabilité Civile',
        audience: 'Tous les adhérents',
        description:
          'Fournie par votre assurance habitation ou scolaire/extra-scolaire, en cours de validité pour la saison.',
      },
      {
        code: 'SANTE',
        title: 'Certificat médical ou Questionnaire santé',
        audience: 'Certificat si majeur • Questionnaire si mineur',
        description:
          'Pour les mineurs, le questionnaire de santé (9 questions) suffit si toutes les réponses sont « Non ».',
      },
      {
        code: 'PHOTO',
        title: 'Photo d’identité',
        audience: 'Tous les adhérents',
        description:
          'Permet aux encadrants de reconnaître rapidement chaque pratiquant lors de l’appel et de la licence FPK.',
      },
    ],
  },

  contact: {
    hero_eyebrow: 'Aide & Équipe Bénévole AMP',
    hero_title: 'Contact & FAQ',
    hero_lead:
      'Retrouvez d’abord les réponses aux questions les plus fréquentes. Si besoin, écrivez directement à l’équipe bénévole.',
    meeting_title: 'Lieux de rendez-vous',
    meeting_text:
      'Les cours en extérieur ont pour point de RDV un arrêt de tramway montpelliérain (communiqué chaque semaine sur l’Espace Membre). Les séances en intérieur ont lieu au Palais Universitaire des sports (1243 Av. du Pic Saint-Loup).',
    trial_title: 'Séance d’essai',
    trial_text:
      'Venez découvrir la discipline sur un créneau débutant avant de vous engager sur la saison complète. Pensez simplement à prévenir l’équipe via le formulaire.',
    form_success_text:
      'Merci, un bénévole (Théo, Manon ou Floriane) vous répondra rapidement par e-mail.',
    faq_items: [
      {
        q: 'Comment faire une séance d’essai avant de m’inscrire ?',
        a: 'Les séances d’essai sont possibles sur les créneaux Débutants (Mercredi/Samedi pour les 10–14 ans, Mardi/Dimanche pour les +15 ans). Prévenez-nous via le formulaire ci-dessous afin que l’encadrant vous confirme l’arrêt de tram exact de rendez-vous.',
      },
      {
        q: 'Où ont lieu les entraînements en extérieur ?',
        a: 'Pour les cours en extérieur, le lieu de rendez-vous est un arrêt de tramway de Montpellier. L’arrêt exact est diffusé chaque semaine aux adhérents via l’Espace Membre et/ou l’application.',
      },
      {
        q: 'Quelle tenue et quel équipement faut-il prévoir ?',
        a: 'Une tenue de sport confortable (jogging ou short), une paire de baskets propres à semelle souple avec une bonne accroche, et une gourde d’eau. Le t-shirt officiel AMP est proposé en option lors de votre inscription.',
      },
      {
        q: 'Quels sont les tarifs et les aides acceptées (Pass’Sport, Coup de Pouce) ?',
        a: 'La cotisation annuelle est de 180 € (10–14 ans et +15 ans Avancé) ou 160 € (+15 ans Débutant), incluant licence FPK et assurance (t-shirt officiel AMP en option). Les aides Pass’Sport et Coup de Pouce Jeune sont applicables directement lors de votre inscription en ligne.',
      },
      {
        q: 'Faut-il un certificat médical obligatoire ?',
        a: 'Pour les pratiquants majeurs (18 ans et plus), un certificat médical mentionnant « apte à la pratique du parkour » est requis. Pour les mineurs, le questionnaire de santé (9 questions) suffit s’il comporte uniquement des réponses « Non ».',
      },
      {
        q: 'Comment récupérer une commande de la boutique ?',
        a: 'Il n’y a aucun frais de port : les articles commandés sur la boutique sont remis en main propre par les encadrants lors des entraînements hebdomadaires. Vous êtes prévenu dans votre Espace Membre dès que votre commande est prête.',
      },
    ],
  },
};

const TEXT_KEYS = [
  'hero_title',
  'hero_slogan',
  'hero_subtitle',
  'cours_img',
  'demo_img',
  'initiation_img',
  'histoire_img',
];

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function normalizeLegacyAssetUrl(val) {
  if (typeof val !== 'string') return val;
  return val.replace(/(\/assets\/official\/[^"'\s)]+)\.(jpg|jpeg|png|avif)$/i, (m, prefix) =>
    prefix.endsWith('favicon-face') ? m : `${prefix}.webp`
  );
}

function mergeWithDefaults(defaults, stored) {
  if (Array.isArray(defaults)) {
    if (Array.isArray(stored)) {
      return stored.map((item) =>
        isPlainObject(item)
          ? Object.fromEntries(Object.entries(item).map(([k, v]) => [k, normalizeLegacyAssetUrl(v)]))
          : normalizeLegacyAssetUrl(item)
      );
    }
    return defaults.map((item) => (isPlainObject(item) ? { ...item } : item));
  }
  if (isPlainObject(defaults)) {
    const out = {};
    const src = isPlainObject(stored) ? stored : {};
    for (const key of Object.keys(defaults)) {
      out[key] = mergeWithDefaults(defaults[key], src[key]);
    }
    for (const key of Object.keys(src)) {
      if (!(key in defaults)) {
        out[key] = src[key];
      }
    }
    return out;
  }
  return stored !== undefined ? normalizeLegacyAssetUrl(stored) : defaults;
}

function sanitizeValue(val, depth = 0) {
  if (depth > 6) {
    throw new AppError(400, 'Profondeur maximale de structure dépassée.');
  }
  if (val === null || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (typeof val === 'string') {
    return val.trim();
  }
  if (Array.isArray(val)) {
    if (val.length > 50) {
      throw new AppError(400, 'Trop d’éléments dans une liste (maximum 50).');
    }
    return val.map((item) => sanitizeValue(item, depth + 1));
  }
  if (isPlainObject(val)) {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (v === undefined) continue;
      out[k] = sanitizeValue(v, depth + 1);
    }
    return out;
  }
  throw new AppError(400, 'Type de donnée non pris en charge dans site_content.');
}

/**
 * Read and parse site_content from app_settings, falling back to DEFAULT_SITE_CONTENT.
 */
export function getSiteContent() {
  const raw = getSetting('site_content', null);
  if (!raw) {
    return mergeWithDefaults(DEFAULT_SITE_CONTENT, {});
  }

  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return mergeWithDefaults(DEFAULT_SITE_CONTENT, {});
    }
    const merged = mergeWithDefaults(DEFAULT_SITE_CONTENT, parsed);
    if (typeof merged.hero_title === 'string' && merged.hero_title.includes('Art du Déplacement')) {
      merged.hero_title = DEFAULT_SITE_CONTENT.hero_title;
    }
    if (!Array.isArray(merged.hero_stats) || merged.hero_stats.length === 0) {
      merged.hero_stats = DEFAULT_SITE_CONTENT.hero_stats.map((s) => ({ ...s }));
    }
    return merged;
  } catch {
    return mergeWithDefaults(DEFAULT_SITE_CONTENT, {});
  }
}

/**
 * Validate and persist updated site_content JSON in app_settings.
 */
export function updateSiteContent(rawBody) {
  let payload = rawBody;
  if (isPlainObject(rawBody) && rawBody.content !== undefined) {
    if (typeof rawBody.content === 'string') {
      try {
        payload = JSON.parse(rawBody.content);
      } catch {
        throw new AppError(400, 'site_content JSON invalide.');
      }
    } else {
      payload = rawBody.content;
    }
  }

  if (!isPlainObject(payload) || Object.keys(payload).length === 0) {
    throw new AppError(400, 'Le contenu du site doit être un objet JSON non vide.');
  }

  const sanitized = {};

  if (payload.hero_slides !== undefined) {
    if (!Array.isArray(payload.hero_slides)) {
      throw new AppError(400, 'hero_slides doit être un tableau d’URLs.');
    }
    const slides = [];
    for (const item of payload.hero_slides) {
      if (typeof item !== 'string') {
        throw new AppError(400, 'Chaque slide de hero_slides doit être une chaîne URL valide.');
      }
      const trimmed = item.trim();
      if (trimmed) {
        slides.push(trimmed);
      }
    }
    sanitized.hero_slides = slides;
  }

  if (payload.hero_stats !== undefined) {
    if (!Array.isArray(payload.hero_stats)) {
      throw new AppError(400, 'hero_stats doit être un tableau de statistiques.');
    }
    sanitized.hero_stats = payload.hero_stats
      .filter((item) => isPlainObject(item))
      .slice(0, 6)
      .map((item) => ({
        value: String(item.value ?? '').trim(),
        label: String(item.label ?? '').trim(),
      }))
      .filter((item) => item.value || item.label);
  }

  for (const [key, value] of Object.entries(payload)) {
    if (key === 'hero_slides' || key === 'hero_stats') continue;
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;

    if (TEXT_KEYS.includes(key)) {
      if (typeof value !== 'string') {
        throw new AppError(400, `Le champ "${key}" doit être une chaîne de caractères.`);
      }
      sanitized[key] = value.trim();
    } else if (typeof value === 'string') {
      sanitized[key] = value.trim();
    } else if (Array.isArray(value)) {
      if (value.every((v) => typeof v === 'string')) {
        sanitized[key] = value.map((v) => v.trim()).filter(Boolean);
      } else {
        sanitized[key] = sanitizeValue(value, 1);
      }
    } else if (isPlainObject(value)) {
      sanitized[key] = sanitizeValue(value, 1);
    } else if (value === null || typeof value === 'number' || typeof value === 'boolean') {
      sanitized[key] = value;
    } else {
      throw new AppError(400, `Valeur invalide pour le champ "${key}".`);
    }
  }

  const nextContent = mergeWithDefaults(getSiteContent(), sanitized);

  setSetting('site_content', JSON.stringify(nextContent));
  return nextContent;
}
