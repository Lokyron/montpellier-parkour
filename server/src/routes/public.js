import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from '../config.js';
import { getDb, getSetting } from '../db.js';
import { AppError } from '../middleware/error.js';
import { getSiteContent } from '../lib/siteContent.js';

const router = Router();

const MEDIA_MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

const ROLE_DEFAULT_TITLE = {
  administrateur: 'Administrateur',
  president: 'Président',
  tresorier: 'Trésorier',
  secretaire: 'Secrétaire',
  encadrant: 'Encadrant',
};

const ROLE_POLE = {
  administrateur: 'Bureau / Encadrement',
  president: 'Bureau',
  tresorier: 'Bureau',
  secretaire: 'Bureau',
  encadrant: 'Encadrement',
};

function getDynamicTeam(db) {
  const rows = db
    .prepare(
      `SELECT id, first_name, last_name, role, avatar_url, team_title, team_pole, team_bio, parkour_since
       FROM users
       WHERE (
         role IN ('administrateur', 'president', 'tresorier', 'secretaire', 'encadrant')
         OR (team_pole IS NOT NULL AND TRIM(team_pole) != '')
       )
         AND COALESCE(show_in_team, 1) = 1
       ORDER BY
         CASE role
           WHEN 'administrateur' THEN 1
           WHEN 'president' THEN 2
           WHEN 'tresorier' THEN 3
           WHEN 'secretaire' THEN 4
           WHEN 'encadrant' THEN 5
           ELSE 6
         END ASC,
         id ASC`
    )
    .all();

  return rows.map((u) => ({
    id: u.id,
    name: u.first_name,
    first_name: u.first_name,
    last_name: u.last_name,
    role: u.role,
    display_role: (u.team_title && u.team_title.trim()) || ROLE_DEFAULT_TITLE[u.role] || 'Bénévole',
    pole: (u.team_pole && u.team_pole.trim()) || ROLE_POLE[u.role] || 'Encadrement',
    avatar_url: u.avatar_url || null,
    team_bio: u.team_bio || null,
    parkour_since: u.parkour_since || null,
  }));
}

router.get('/overview', (_req, res) => {
  const db = getDb();

  const courseGroups = db
    .prepare('SELECT * FROM course_groups ORDER BY id ASC')
    .all()
    .map((g) => ({
      ...g,
      schedule: JSON.parse(g.schedule_json),
    }));

  const upcomingEvents = db
    .prepare(
      `SELECT e.*,
              (SELECT COUNT(*) FROM event_registrations r
               WHERE r.event_id = e.id AND r.status IN ('confirmed', 'pending_payment')) AS reserved_count
       FROM events e
       WHERE e.active = 1 AND e.is_public = 1
       ORDER BY e.start_date ASC
       LIMIT 6`
    )
    .all()
    .map((e) => ({
      ...e,
      spots_remaining: Math.max(0, e.capacity - e.reserved_count),
    }));

  const products = db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY id ASC').all();
  const variants = db.prepare('SELECT * FROM product_variants ORDER BY id ASC').all();
  const variantsByProduct = new Map();
  for (const v of variants) {
    if (!variantsByProduct.has(v.product_id)) {
      variantsByProduct.set(v.product_id, []);
    }
    variantsByProduct.get(v.product_id).push(v);
  }

  const featuredProducts = products.map((p) => ({
    ...p,
    variants: variantsByProduct.get(p.id) || [],
  }));

  const activeCampaign =
    db.prepare('SELECT * FROM membership_campaigns WHERE is_active = 1 ORDER BY id DESC LIMIT 1').get() ||
    db.prepare('SELECT * FROM membership_campaigns ORDER BY id DESC LIMIT 1').get() ||
    null;

  let campaignOpenNow = true;
  if (activeCampaign) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const afterOpen = !activeCampaign.opens_at || todayIso >= activeCampaign.opens_at;
    const beforeClose = !activeCampaign.closes_at || todayIso <= activeCampaign.closes_at;
    campaignOpenNow = activeCampaign.status === 'open' && afterOpen && beforeClose;
  }

  res.json({
    association: {
      name: 'Association Montpellier Parkour',
      shortName: 'AMP',
      founded: 2009,
      affiliation: 'Fédération de Parkour (FPK)',
      status: 'Association loi 1901 - 100 % bénévole',
      values: ['Entraide', 'Dépassement', 'Partage', 'Respect'],
      gymAddress: 'Palais Universitaire des sports, 1243 Av. du Pic Saint-Loup, Montpellier',
    },
    team: getDynamicTeam(db),
    course_groups: courseGroups,
    upcoming_events: upcomingEvents,
    featured_products: featuredProducts,
    active_campaign: activeCampaign
      ? {
          ...activeCampaign,
          is_active: Boolean(activeCampaign.is_active),
          is_open_now: campaignOpenNow,
        }
      : null,
    settings: {
      current_season: activeCampaign?.season || getSetting('current_season', '2026-2027'),
      stripe_pass_fees: getSetting('stripe_pass_fees', '0') === '1',
      tshirt_option_price_cents: Number(getSetting('tshirt_option_price_cents', '2000')),
      calculator_config: (() => {
        let options = [
          { id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: Number(getSetting('tshirt_option_price_cents', '2000')), has_sizes: true, active: true },
        ];
        const raw = getSetting('calculator_options_json', '');
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) options = parsed;
          } catch {}
        }
        return {
          aid_reference_season: getSetting('aid_reference_season', '2026-2027'),
          pass_sport_amount_cents: Number(getSetting('pass_sport_amount_cents', '5000')),
          coup_de_pouce_amount_cents: Number(getSetting('coup_de_pouce_amount_cents', '5000')),
          options,
        };
      })(),
    },
  });
});

router.get('/team', (_req, res) => {
  const db = getDb();
  res.json({ team: getDynamicTeam(db) });
});

router.get('/site-content', (_req, res) => {
  res.json({ content: getSiteContent() });
});

router.get('/media/:filename', (req, res, next) => {
  try {
    const rawFilename = String(req.params.filename || '');
    if (
      !rawFilename ||
      rawFilename !== path.basename(rawFilename) ||
      rawFilename.includes('..') ||
      rawFilename.includes('/') ||
      rawFilename.includes('\\') ||
      !/^[a-zA-Z0-9._-]+$/.test(rawFilename)
    ) {
      throw new AppError(400, 'Nom de fichier média invalide.');
    }

    const mediaRoot = path.resolve(getConfig().uploadsDir, 'site');
    const resolvedPath = path.resolve(mediaRoot, rawFilename);
    if (
      !resolvedPath.startsWith(mediaRoot + path.sep) ||
      !fs.existsSync(resolvedPath) ||
      !fs.statSync(resolvedPath).isFile()
    ) {
      throw new AppError(404, 'Média introuvable.');
    }

    const ext = path.extname(rawFilename).toLowerCase();
    if (MEDIA_MIME_TYPES[ext]) {
      res.type(MEDIA_MIME_TYPES[ext]);
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(resolvedPath);
  } catch (err) {
    return next(err);
  }
});

router.get('/avatars/:filename', (req, res, next) => {
  try {
    const rawFilename = String(req.params.filename || '');
    if (
      !rawFilename ||
      rawFilename !== path.basename(rawFilename) ||
      rawFilename.includes('..') ||
      rawFilename.includes('/') ||
      rawFilename.includes('\\') ||
      !/^[a-zA-Z0-9._-]+$/.test(rawFilename)
    ) {
      throw new AppError(400, 'Nom de fichier avatar invalide.');
    }

    const avatarsRoot = path.resolve(getConfig().uploadsDir, 'avatars');
    const resolvedPath = path.resolve(avatarsRoot, rawFilename);
    if (
      !resolvedPath.startsWith(avatarsRoot + path.sep) ||
      !fs.existsSync(resolvedPath) ||
      !fs.statSync(resolvedPath).isFile()
    ) {
      throw new AppError(404, 'Avatar introuvable.');
    }

    const ext = path.extname(rawFilename).toLowerCase();
    if (MEDIA_MIME_TYPES[ext]) {
      res.type(MEDIA_MIME_TYPES[ext]);
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.sendFile(resolvedPath);
  } catch (err) {
    return next(err);
  }
});

export default router;
