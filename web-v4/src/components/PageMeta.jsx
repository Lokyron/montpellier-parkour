import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_NAME = 'Association Montpellier Parkour';
const DEFAULT_IMAGE = '/assets/official/banniere/DSC6872-scaled.webp';

const ROUTE_META = {
  '/': {
    title: 'Association Montpellier Parkour (AMP) — Cours & Stages de Parkour',
    description:
      'Association Montpellier Parkour (AMP) : cours hebdomadaires dès 10 ans, stages vacances, carte des spots et adhésion en ligne. Club 100 % bénévole affilié FPK depuis 2009.',
  },
  '/cours-et-tarifs': {
    title: 'Cours & Tarifs | Association Montpellier Parkour',
    description:
      'Horaires, groupes 10–14 ans et +15 ans, tarifs annuels, aides Pass’Sport et Coup de Pouce Jeune, et simulateur d’inscription.',
  },
  '/association': {
    title: "L'Association & l'Équipe | Association Montpellier Parkour",
    description:
      'Découvrez l’histoire de Montpellier Parkour depuis 2009, nos valeurs (entraide, dépassement, partage, respect) et notre équipe bénévole.',
  },
  '/cest-quoi-le-parkour': {
    title: "C'est quoi le Parkour ? | Association Montpellier Parkour",
    description:
      'Origines de l’Art du Déplacement, vision fédérale FPK vs FIG et pratique responsable en milieu urbain à Montpellier.',
  },
  '/carte-des-spots-et-voyages': {
    title: 'Carte des Spots & Voyages | Association Montpellier Parkour',
    description:
      'Explorez la carte interactive des spots d’entraînement à Montpellier et des voyages associatifs AMP.',
  },
  '/stages-et-evenements': {
    title: 'Stages & Événements | Association Montpellier Parkour',
    description:
      'Calendrier des stages vacances dès 7 ans, jams, sorties et événements de l’Association Montpellier Parkour avec inscription en ligne.',
  },
  '/boutique': {
    title: 'Boutique Officielle | Association Montpellier Parkour',
    description:
      'T-shirts, sweats et accessoires officiels de l’Association Montpellier Parkour, remis en main propre lors des entraînements.',
  },
  '/adhesion': {
    title: 'Adhésion en ligne | Association Montpellier Parkour',
    description:
      'Inscrivez-vous en ligne à Montpellier Parkour : choix du groupe, aides Pass’Sport, questionnaire santé et dépôt des pièces justificatives.',
  },
  '/documents-et-rgpd': {
    title: 'Documents & RGPD | Association Montpellier Parkour',
    description:
      'Pièces justificatives obligatoires pour l’adhésion (règlement intérieur, droit à l’image, RC, santé) et politique de confidentialité RGPD.',
  },
  '/contact-et-faq': {
    title: 'Contact & FAQ | Association Montpellier Parkour',
    description:
      'Questions fréquentes sur les séances d’essai, lieux de rendez-vous tramway, équipement, tarifs et formulaire de contact AMP.',
  },
  '/connexion': {
    title: 'Connexion | Association Montpellier Parkour',
    description: 'Connectez-vous à votre Espace Membre Montpellier Parkour.',
    noindex: true,
  },
  '/inscription': {
    title: 'Créer un compte | Association Montpellier Parkour',
    description: 'Créez votre compte membre sur la plateforme Montpellier Parkour.',
    noindex: true,
  },
  '/verifier-email': {
    title: 'Vérification e-mail | Association Montpellier Parkour',
    description: 'Validation de votre adresse e-mail Montpellier Parkour.',
    noindex: true,
  },
  '/reinitialiser-mot-de-passe': {
    title: 'Réinitialiser le mot de passe | Association Montpellier Parkour',
    description: 'Réinitialisez votre mot de passe membre Montpellier Parkour.',
    noindex: true,
  },
  '/espace-membre': {
    title: 'Espace Membre | Association Montpellier Parkour',
    description: 'Gérez vos adhésions, billets, commandes et documents.',
    noindex: true,
  },
  '/admin': {
    title: 'Administration | Association Montpellier Parkour',
    description: 'Interface de gestion Montpellier Parkour.',
    noindex: true,
  },
};

const FAQ_STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Comment faire une séance d’essai avant de m’inscrire ?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Les séances d’essai sont possibles sur les créneaux Débutants (Mercredi/Samedi pour les 10–14 ans, Mardi/Dimanche pour les +15 ans). Prévenez-nous afin que l’encadrant vous confirme l’arrêt de tram exact de rendez-vous.',
      },
    },
    {
      '@type': 'Question',
      name: 'Où ont lieu les entraînements en extérieur ?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Pour les cours en extérieur, le lieu de rendez-vous est un arrêt de tramway de Montpellier. L’arrêt exact est diffusé chaque semaine aux adhérents via l’Espace Membre.',
      },
    },
    {
      '@type': 'Question',
      name: 'Quelle tenue et quel équipement faut-il prévoir ?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Une tenue de sport confortable (jogging ou short), une paire de baskets propres à semelle souple avec une bonne accroche, et une gourde d’eau.',
      },
    },
    {
      '@type': 'Question',
      name: 'Quels sont les tarifs et les aides acceptées (Pass’Sport, Coup de Pouce) ?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'La cotisation annuelle est de 180 € (10–14 ans et +15 ans Avancé) ou 160 € (+15 ans Débutant), incluant licence FPK et assurance. Les aides Pass’Sport et Coup de Pouce Jeune sont applicables lors de l’inscription en ligne.',
      },
    },
    {
      '@type': 'Question',
      name: 'Faut-il un certificat médical obligatoire ?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Pour les pratiquants majeurs (18 ans et plus), un certificat médical mentionnant « apte à la pratique du parkour » est requis. Pour les mineurs, le questionnaire de santé suffit s’il comporte uniquement des réponses « Non ».',
      },
    },
    {
      '@type': 'Question',
      name: 'Comment récupérer une commande de la boutique ?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Les articles commandés sur la boutique sont remis en main propre par les encadrants lors des entraînements hebdomadaires, sans frais de port.',
      },
    },
  ],
};

function upsertMeta(attrName, attrValue, content) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!data) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('script');
    el.id = id;
    el.type = 'application/ld+json';
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

export default function PageMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = ROUTE_META[pathname] || ROUTE_META['/'];
    const origin = window.location.origin;
    const canonicalUrl = `${origin}${pathname}`;
    const imageUrl = `${origin}${DEFAULT_IMAGE}`;

    document.title = meta.title;
    upsertMeta('name', 'description', meta.description);
    upsertMeta('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow');
    upsertLink('canonical', canonicalUrl);

    upsertMeta('property', 'og:type', 'website');
    upsertMeta('property', 'og:locale', 'fr_FR');
    upsertMeta('property', 'og:site_name', SITE_NAME);
    upsertMeta('property', 'og:title', meta.title);
    upsertMeta('property', 'og:description', meta.description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', imageUrl);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', meta.title);
    upsertMeta('name', 'twitter:description', meta.description);
    upsertMeta('name', 'twitter:image', imageUrl);

    upsertJsonLd('amp-org-jsonld', {
      '@context': 'https://schema.org',
      '@type': 'SportsOrganization',
      name: SITE_NAME,
      alternateName: 'AMP',
      sport: 'Parkour',
      foundingDate: '2009',
      url: origin,
      logo: `${origin}/assets/official/drive/favicon-face.png`,
      address: {
        '@type': 'PostalAddress',
        streetAddress: '1243 Avenue du Pic Saint-Loup',
        addressLocality: 'Montpellier',
        postalCode: '34090',
        addressCountry: 'FR',
      },
      sameAs: [
        'https://www.instagram.com/montpellier_parkour/',
        'https://www.youtube.com/@montpellierparkour',
        'https://www.facebook.com/MontpellierParkour/',
      ],
    });

    upsertJsonLd('amp-faq-jsonld', pathname === '/contact-et-faq' ? FAQ_STRUCTURED_DATA : null);
  }, [pathname]);

  return null;
}
