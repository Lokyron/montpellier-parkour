import { getSetting, setSetting } from '../db.js';
import { AppError } from '../middleware/error.js';

export const DEFAULT_SITE_CONTENT = {
  hero_slides: [
    '/assets/official/hero-parkour.jpg',
    '/assets/official/groupe-amp.jpg',
    '/assets/official/activite-cours.jpg',
  ],
  hero_title: 'Association Montpellier Parkour',
  hero_slogan: 'Construis ta confiance, maîtrise ton mouvement.',
  hero_subtitle:
    'Depuis 2009, Montpellier Parkour forme pratiquants débutants et confirmés à travers une pédagogie 100 % bénévole, sécurisée et fidèle à l’esprit du Parkour. Cours hebdomadaires en extérieur et au Palais Universitaire des sports.',
  hero_stats: [
    { value: '2009', label: 'Création de l’association à Montpellier' },
    { value: '100 %', label: 'Équipe dirigeante et encadrants bénévoles' },
    { value: 'FPK', label: 'Affiliée Fédération de Parkour' },
    { value: 'Dès 160 €', label: 'Saison complète licence + assurance + t-shirt (selon groupe)' },
  ],
  cours_img: '/assets/official/activite-cours.jpg',
  demo_img: '/assets/official/activite-demo.jpg',
  initiation_img: '/assets/official/activite-initiation.jpg',
  histoire_img: '/assets/official/parkour-histoire.jpg',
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

/**
 * Read and parse site_content from app_settings, falling back to DEFAULT_SITE_CONTENT.
 */
export function getSiteContent() {
  const raw = getSetting('site_content', null);
  if (!raw) {
    return { ...DEFAULT_SITE_CONTENT, hero_slides: [...DEFAULT_SITE_CONTENT.hero_slides] };
  }

  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return { ...DEFAULT_SITE_CONTENT, hero_slides: [...DEFAULT_SITE_CONTENT.hero_slides] };
    }
    const normalizedTitle =
      typeof parsed.hero_title === 'string' && parsed.hero_title.includes('Art du Déplacement')
        ? DEFAULT_SITE_CONTENT.hero_title
        : parsed.hero_title;

    return {
      ...DEFAULT_SITE_CONTENT,
      ...parsed,
      ...(normalizedTitle !== undefined ? { hero_title: normalizedTitle } : {}),
      hero_slides: Array.isArray(parsed.hero_slides)
        ? parsed.hero_slides
        : [...DEFAULT_SITE_CONTENT.hero_slides],
      hero_stats: Array.isArray(parsed.hero_stats) && parsed.hero_stats.length > 0
        ? parsed.hero_stats
        : DEFAULT_SITE_CONTENT.hero_stats.map((s) => ({ ...s })),
    };
  } catch {
    return { ...DEFAULT_SITE_CONTENT, hero_slides: [...DEFAULT_SITE_CONTENT.hero_slides] };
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
    } else if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
      sanitized[key] = value.map((v) => v.trim()).filter(Boolean);
    } else if (value === null || typeof value === 'number' || typeof value === 'boolean') {
      sanitized[key] = value;
    } else {
      throw new AppError(400, `Valeur invalide pour le champ "${key}".`);
    }
  }

  const nextContent = {
    ...getSiteContent(),
    ...sanitized,
  };

  setSetting('site_content', JSON.stringify(nextContent));
  return nextContent;
}
