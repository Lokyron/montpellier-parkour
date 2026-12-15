import { Router } from 'express';
import { getDb, getSetting } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { calculatePricing } from '../lib/pricing.js';
import { createCheckoutSession, fulfillCheckoutSession } from '../lib/stripe.js';

const router = Router();

router.use(authenticate);

function parseJsonSafe(raw, fallback = null) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function parseBooleanFlag(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') {
    return defaultValue ? 1 : 0;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value ? 1 : 0;
  const str = String(value).trim().toLowerCase();
  if (['false', '0', 'no', 'non'].includes(str)) return 0;
  if (['true', '1', 'yes', 'oui'].includes(str)) return 1;
  return Boolean(value) ? 1 : 0;
}

function normalizeBirthDate(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new AppError(400, 'Date de naissance invalide (format attendu AAAA-MM-JJ).');
  }
  return value;
}

function normalizeHealthQuestionnaireJson(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return JSON.stringify(parsed);
    } catch {
      throw new AppError(400, 'Le questionnaire de santé (JSON) est invalide.');
    }
  }
  if (typeof raw === 'object') {
    return JSON.stringify(raw);
  }
  throw new AppError(400, 'Le questionnaire de santé doit être un objet ou une chaîne JSON valide.');
}

/**
 * Format a membership database row for clean JSON API output.
 */
export function formatMembershipRow(row) {
  if (!row) return null;
  return {
    ...row,
    image_rights_accepted: Boolean(row.image_rights_accepted),
    is_adult_practitioner: Boolean(row.is_adult_practitioner),
    birth_date: row.birth_date || null,
    health_questionnaire_json: row.health_questionnaire_json || null,
    health_questionnaire: parseJsonSafe(row.health_questionnaire_json, null),
    ...(row.schedule_json !== undefined
      ? { schedule: parseJsonSafe(row.schedule_json, []) }
      : {}),
  };
}

function attachDocuments(db, memberships) {
  if (!memberships.length) return [];
  const ids = memberships.map((m) => m.id);
  const docs = db
    .prepare(
      `SELECT id, membership_id, user_id, doc_type, original_name, status, review_note, reviewed_by, reviewed_at, created_at
       FROM documents
       WHERE membership_id IN (${ids.map(() => '?').join(',')})
       ORDER BY id ASC`
    )
    .all(...ids);

  const byMembership = new Map();
  for (const d of docs) {
    if (!byMembership.has(d.membership_id)) {
      byMembership.set(d.membership_id, []);
    }
    byMembership.get(d.membership_id).push({
      ...d,
      file_url: `/api/documents/${d.id}/file`,
    });
  }

  return memberships.map((m) => ({
    ...formatMembershipRow(m),
    documents: byMembership.get(m.id) || [],
  }));
}

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT m.*,
              cg.slug AS group_slug,
              cg.name AS group_name,
              cg.age_category,
              cg.level,
              cg.schedule_json,
              mi.first_name AS minor_first_name,
              mi.last_name AS minor_last_name,
              mi.birth_date AS minor_birth_date
       FROM memberships m
       JOIN course_groups cg ON cg.id = m.group_id
       LEFT JOIN minors mi ON mi.id = m.minor_id
       WHERE m.user_id = ?
       ORDER BY m.created_at DESC, m.id DESC`
    )
    .all(req.user.id);

  res.json({ memberships: attachDocuments(db, rows) });
});

router.post(
  '/apply',
  asyncHandler(async (req, res) => {
    const groupId = Number(req.body?.group_id);
    const minorId =
      req.body?.minor_id !== undefined && req.body?.minor_id !== null && req.body?.minor_id !== ''
        ? Number(req.body.minor_id)
        : null;
    const promoCode = req.body?.promo_code ? String(req.body.promo_code).trim().toUpperCase() : null;
    const passSportCode = req.body?.pass_sport_code
      ? String(req.body.pass_sport_code).trim().toUpperCase()
      : null;
    const season = String(req.body?.season || getSetting('current_season', '2026-2027')).trim();
    const imageRightsRaw =
      req.body?.image_rights_accepted !== undefined
        ? req.body.image_rights_accepted
        : req.body?.droit_image_consent;
    const imageRightsAccepted = parseBooleanFlag(imageRightsRaw, true);
    const isAdultPractitioner = parseBooleanFlag(req.body?.is_adult_practitioner, false);
    const birthDate = normalizeBirthDate(req.body?.birth_date);
    const healthRaw =
      req.body?.health_questionnaire_json !== undefined
        ? req.body.health_questionnaire_json
        : req.body?.health_questionnaire !== undefined
        ? req.body.health_questionnaire
        : req.body?.health_questionnaire_answers;
    const healthQuestionnaireJson = normalizeHealthQuestionnaireJson(healthRaw);

    if (!groupId) {
      throw new AppError(400, 'Le groupe de cours est obligatoire.');
    }

    const db = getDb();
    const group = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(groupId);
    if (!group) {
      throw new AppError(404, 'Groupe de cours introuvable.');
    }

    if (minorId !== null) {
      const minor = db.prepare('SELECT * FROM minors WHERE id = ?').get(minorId);
      if (!minor) {
        throw new AppError(404, 'Profil mineur introuvable.');
      }
      if (minor.parent_user_id !== req.user.id) {
        throw new AppError(403, 'Ce profil mineur ne vous appartient pas.');
      }
    }

    const duplicate = minorId === null
      ? db
          .prepare(
            `SELECT id FROM memberships
             WHERE user_id = ? AND minor_id IS NULL AND season = ? AND status != 'rejected'`
          )
          .get(req.user.id, season)
      : db
          .prepare(
            `SELECT id FROM memberships
             WHERE user_id = ? AND minor_id = ? AND season = ? AND status != 'rejected'`
          )
          .get(req.user.id, minorId, season);

    if (duplicate) {
      throw new AppError(409, 'Une adhésion existe déjà pour cette personne sur cette saison.');
    }

    const pricing = calculatePricing({
      basePriceCents: group.annual_price_cents,
      codes: [passSportCode, promoCode].filter(Boolean),
      allowedKinds: ['pass_sport', 'coup_de_pouce', 'promo'],
    });

    const info = db
      .prepare(
        `INSERT INTO memberships (
           user_id, minor_id, group_id, season, status,
           base_price_cents, discount_cents, stripe_fee_cents, final_price_cents,
           promo_code, pass_sport_code,
           image_rights_accepted, is_adult_practitioner, birth_date, health_questionnaire_json
         ) VALUES (?, ?, ?, ?, 'pending_docs', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        minorId,
        group.id,
        season,
        pricing.base_price_cents,
        pricing.discount_cents,
        pricing.stripe_fee_cents,
        pricing.final_price_cents,
        promoCode,
        passSportCode,
        imageRightsAccepted,
        isAdultPractitioner,
        birthDate,
        healthQuestionnaireJson
      );

    const row = db
      .prepare(
        `SELECT m.*,
                cg.slug AS group_slug,
                cg.name AS group_name,
                cg.age_category,
                cg.level,
                cg.schedule_json,
                mi.first_name AS minor_first_name,
                mi.last_name AS minor_last_name,
                mi.birth_date AS minor_birth_date
         FROM memberships m
         JOIN course_groups cg ON cg.id = m.group_id
         LEFT JOIN minors mi ON mi.id = m.minor_id
         WHERE m.id = ?`
      )
      .get(info.lastInsertRowid);

    res.status(201).json({
      membership: attachDocuments(db, [row])[0],
      pricing,
    });
  })
);

router.post(
  '/:id/checkout',
  asyncHandler(async (req, res) => {
    const membershipId = Number(req.params.id);
    const db = getDb();

    const membership = db
      .prepare(
        `SELECT m.*, cg.name AS group_name
         FROM memberships m
         JOIN course_groups cg ON cg.id = m.group_id
         WHERE m.id = ?`
      )
      .get(membershipId);

    if (!membership) {
      throw new AppError(404, 'Adhésion introuvable.');
    }
    if (membership.user_id !== req.user.id && !['super_admin', 'secretaire'].includes(req.user.role)) {
      throw new AppError(403, 'Accès refusé à cette adhésion.');
    }
    if (membership.status === 'active') {
      throw new AppError(409, 'Cette adhésion est déjà active.');
    }
    if (membership.status === 'rejected') {
      throw new AppError(400, 'Cette adhésion a été refusée.');
    }

    if (membership.final_price_cents === 0) {
      const fulfilled = await fulfillCheckoutSession({
        type: 'membership',
        entityId: membership.id,
        sessionId: 'free_0',
      });
      return res.json({
        mode: 'free',
        activated: true,
        membership: formatMembershipRow(fulfilled.membership),
      });
    }

    const checkout = await createCheckoutSession({
      type: 'membership',
      entityId: membership.id,
      title: `Adhésion AMP ${membership.season} - ${membership.group_name}`,
      description: 'Cotisation annuelle, assurance, licence FPK et t-shirt AMP inclus.',
      amountCents: membership.final_price_cents,
      customerEmail: req.user.email,
      successPath: `/espace-membre?payment=success&membership_id=${membership.id}`,
      cancelPath: `/espace-membre?payment=cancelled&membership_id=${membership.id}`,
    });

    db.prepare('UPDATE memberships SET stripe_session_id = ? WHERE id = ?').run(
      checkout.sessionId,
      membership.id
    );

    const updated = db.prepare('SELECT * FROM memberships WHERE id = ?').get(membership.id);

    res.json({
      ...checkout,
      membership: formatMembershipRow(updated),
    });
  })
);

export default router;
