import { Router } from 'express';
import { getDb } from '../db.js';
import { optionalAuth, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { calculateMembershipPricing, calculatePricing, parseIdArrayJson } from '../lib/pricing.js';

const router = Router();

router.post(
  '/validate',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { code, pass_sport_code, promo_code, group_id, event_id, context } = req.body || {};
    const db = getDb();

    let group = null;
    if (group_id !== undefined && group_id !== null && group_id !== '') {
      group = db
        .prepare('SELECT * FROM course_groups WHERE id = ?')
        .get(Number(group_id));
      if (!group) {
        throw new AppError(404, 'Groupe de cours introuvable.');
      }
    }

    let event = null;
    if (event_id !== undefined && event_id !== null && event_id !== '') {
      event = db
        .prepare('SELECT * FROM events WHERE id = ?')
        .get(Number(event_id));
      if (!event) {
        throw new AppError(404, 'Événement introuvable.');
      }
    }

    const isStaff = userHasAnyRole(req.user, 'administrateur', 'president', 'tresorier', 'secretaire');
    const resolvedUserId =
      isStaff && req.body?.user_id !== undefined && req.body?.user_id !== null && req.body?.user_id !== ''
        ? Number(req.body.user_id)
        : req.user?.id || null;

    let basePriceCents =
      req.body?.base_price_cents !== undefined && req.body?.base_price_cents !== null && req.body?.base_price_cents !== ''
        ? Number(req.body.base_price_cents)
        : null;

    if (basePriceCents === null || Number.isNaN(basePriceCents)) {
      if (group) {
        basePriceCents = group.annual_price_cents;
      } else if (event) {
        const isMember = resolvedUserId
          ? Boolean(
              db
                .prepare("SELECT id FROM memberships WHERE user_id = ? AND status = 'active' LIMIT 1")
                .get(resolvedUserId)
            )
          : false;
        basePriceCents = isMember ? event.price_member_cents : event.price_non_member_cents;
      } else {
        basePriceCents = 0;
      }
    }

    const codes = [code, pass_sport_code, promo_code].filter(
      (c) => c !== undefined && c !== null && String(c).trim() !== ''
    );
    if (codes.length === 0) {
      throw new AppError(400, 'Veuillez saisir un code promo ou Pass’Sport.');
    }

    const isEventContext = context === 'event' || (event && !group);
    const resolvedSurface =
      context === 'shop' ? 'shop' : isEventContext ? 'event' : 'membership';
    const productIds = parseIdArrayJson(req.body?.product_ids);
    const allowedKinds =
      context === 'shop' || isEventContext
        ? ['promo']
        : ['pass_sport', 'coup_de_pouce', 'promo'];

    const pricing =
      group && !event && context !== 'shop'
        ? calculateMembershipPricing({
            group,
            userId: resolvedUserId,
            codes,
            basePriceCents,
            allowedKinds,
          })
        : calculatePricing({
            basePriceCents,
            codes,
            allowedKinds,
            userId: resolvedUserId,
            groupId: group?.id || null,
            group,
            eventId: event?.id || null,
            surface: resolvedSurface,
            productIds,
          });

    res.json({
      valid: true,
      ...pricing,
    });
  })
);

export default router;
