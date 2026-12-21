import { getDb, getSetting } from '../db.js';
import { AppError } from '../middleware/error.js';

/**
 * Safely parse a JSON array of positive integer IDs.
 */
export function parseIdArrayJson(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return [];
  }
  let parsed = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const seen = new Set();
  const ids = [];
  for (const item of parsed) {
    const num = Number(item);
    if (Number.isInteger(num) && num > 0 && !seen.has(num)) {
      seen.add(num);
      ids.push(num);
    }
  }
  return ids;
}

/**
 * Validate and normalize an optional ID list field into a JSON array string or null.
 * Returns undefined when raw is undefined so PUT handlers can preserve existing values.
 */
export function normalizeOptionalIdArrayJson(raw, fieldLabel = 'identifiants') {
  if (raw === undefined) {
    return undefined;
  }
  if (raw === null || raw === '') {
    return null;
  }

  let parsed = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new AppError(400, `${fieldLabel} : JSON invalide.`);
    }
  }

  if (!Array.isArray(parsed)) {
    throw new AppError(400, `${fieldLabel} doit être un tableau d'identifiants.`);
  }

  const seen = new Set();
  const ids = [];
  for (const item of parsed) {
    const num = Number(item);
    if (!Number.isInteger(num) || num <= 0) {
      throw new AppError(400, `${fieldLabel} : chaque identifiant doit être un entier positif.`);
    }
    if (!seen.has(num)) {
      seen.add(num);
      ids.push(num);
    }
  }

  return JSON.stringify(ids);
}

export function parseStringArrayJson(raw) {
  if (raw === null || raw === undefined || raw === '') return [];
  let parsed = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return [...new Set(parsed.map((s) => String(s || '').trim()).filter(Boolean))];
}

export function normalizeOptionalStringArrayJson(raw, allowedValues, fieldLabel = 'valeurs') {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  let parsed = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new AppError(400, `${fieldLabel} : JSON invalide.`);
    }
  }
  if (!Array.isArray(parsed)) {
    throw new AppError(400, `${fieldLabel} doit être un tableau.`);
  }
  const allowed = new Set(allowedValues);
  const items = [];
  for (const v of parsed) {
    const s = String(v || '').trim();
    if (!allowed.has(s)) {
      throw new AppError(400, `${fieldLabel} : valeur non autorisée "${s}".`);
    }
    if (!items.includes(s)) items.push(s);
  }
  return items.length ? JSON.stringify(items) : null;
}

/**
 * Count confirmed/paid usages of a promo code by a specific user across memberships, orders, and event registrations.
 */
export function countUserPromoUsages(userId, rawCode) {
  const uid = Number(userId);
  const code = String(rawCode || '').trim().toUpperCase();
  if (!Number.isInteger(uid) || uid <= 0 || !code) {
    return 0;
  }

  const db = getDb();
  const membershipCount = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM memberships
       WHERE user_id = ?
         AND status = 'active'
         AND (UPPER(COALESCE(promo_code, '')) = ? OR UPPER(COALESCE(pass_sport_code, '')) = ?)`
    )
    .get(uid, code, code).c;

  const orderCount = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM orders
       WHERE user_id = ?
         AND UPPER(COALESCE(promo_code, '')) = ?
         AND status IN ('paid', 'ready_pickup', 'picked_up')`
    )
    .get(uid, code).c;

  const eventCount = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM event_registrations
       WHERE user_id = ?
         AND UPPER(COALESCE(promo_code, '')) = ?
         AND status = 'confirmed'`
    )
    .get(uid, code).c;

  return membershipCount + orderCount + eventCount;
}

/**
 * Validate a single promo / Pass'Sport / Coup de Pouce code against promo_codes and targeting rules.
 */
export function lookupValidPromo(rawCode, optionsOrAllowedKinds = null) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    throw new AppError(400, 'Code promotionnel vide.');
  }

  const opts = Array.isArray(optionsOrAllowedKinds)
    ? { allowedKinds: optionsOrAllowedKinds }
    : optionsOrAllowedKinds && typeof optionsOrAllowedKinds === 'object'
    ? optionsOrAllowedKinds
    : {};

  const allowedKinds = opts.allowedKinds ?? null;
  const userId = opts.userId !== undefined && opts.userId !== null ? Number(opts.userId) : null;
  const group = opts.group || null;
  const groupId =
    group?.id ??
    (opts.groupId !== undefined && opts.groupId !== null ? Number(opts.groupId) : null);
  const eventId =
    opts.eventId !== undefined && opts.eventId !== null ? Number(opts.eventId) : null;
  const surface = opts.surface ? String(opts.surface).trim() : null;
  const productIds = Array.isArray(opts.productIds)
    ? opts.productIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
    : [];

  const db = getDb();
  const promo = db.prepare('SELECT * FROM promo_codes WHERE UPPER(code) = ?').get(code);

  if (!promo) {
    throw new AppError(400, `Code "${code}" introuvable.`);
  }
  if (!promo.active) {
    throw new AppError(400, `Le code "${code}" n'est plus actif.`);
  }
  if (promo.valid_from) {
    const validFrom = new Date(promo.valid_from);
    if (!Number.isNaN(validFrom.getTime()) && validFrom.getTime() > Date.now()) {
      throw new AppError(400, `Le code "${code}" n'est pas encore valide.`);
    }
  }
  if (promo.expires_at) {
    const expiry = new Date(promo.expires_at);
    if (!Number.isNaN(expiry.getTime()) && expiry.getTime() <= Date.now()) {
      throw new AppError(400, `Le code "${code}" est expiré.`);
    }
  }
  if (promo.max_uses !== null && promo.current_uses >= promo.max_uses) {
    throw new AppError(400, `Le code "${code}" a atteint son nombre maximal d'utilisations.`);
  }
  if (Array.isArray(allowedKinds) && !allowedKinds.includes(promo.kind)) {
    throw new AppError(400, `Le code "${code}" n'est pas applicable à ce type d'opération.`);
  }

  const applicableSurfaces = parseStringArrayJson(promo.applicable_surfaces_json);
  if (applicableSurfaces.length > 0 && surface && !applicableSurfaces.includes(surface)) {
    const surfaceLabels = { membership: 'adhésions', event: 'stages et événements', shop: 'boutique' };
    throw new AppError(
      400,
      `Le code "${code}" n'est pas applicable sur la surface ${surfaceLabels[surface] || surface}.`
    );
  }

  const applicableUserIds = parseIdArrayJson(promo.applicable_user_ids_json);
  if (applicableUserIds.length > 0) {
    if (!userId || !applicableUserIds.includes(userId)) {
      throw new AppError(400, `Le code "${code}" n'est pas autorisé pour ce compte utilisateur.`);
    }
  }

  const applicableGroupIds = parseIdArrayJson(promo.applicable_group_ids_json);
  if (applicableGroupIds.length > 0) {
    if (!groupId || !applicableGroupIds.includes(groupId)) {
      throw new AppError(400, `Le code "${code}" n'est pas applicable à ce groupe de cours.`);
    }
  }

  const applicableEventIds = parseIdArrayJson(promo.applicable_event_ids_json);
  if (applicableEventIds.length > 0) {
    if (!eventId || !applicableEventIds.includes(eventId)) {
      throw new AppError(400, `Le code "${code}" n'est pas applicable à cet événement.`);
    }
  }

  const applicableProductIds = parseIdArrayJson(promo.applicable_product_ids_json);
  if (applicableProductIds.length > 0) {
    const hasMatchingProduct = productIds.some((pid) => applicableProductIds.includes(pid));
    if (!hasMatchingProduct) {
      throw new AppError(400, `Le code "${code}" n'est pas applicable aux articles de votre panier.`);
    }
  }

  const targetAgeCategory = promo.applicable_age_category
    ? String(promo.applicable_age_category).trim()
    : '';
  if (targetAgeCategory) {
    const resolvedGroup =
      group ||
      (groupId
        ? db.prepare('SELECT id, age_category FROM course_groups WHERE id = ?').get(groupId)
        : null);
    if (!resolvedGroup || resolvedGroup.age_category !== targetAgeCategory) {
      throw new AppError(
        400,
        `Le code "${code}" est réservé à la catégorie d'âge "${targetAgeCategory}".`
      );
    }
  }

  if (promo.max_uses_per_user !== null && promo.max_uses_per_user !== undefined) {
    if (!userId) {
      throw new AppError(
        400,
        `Connexion requise pour vérifier la limite d'utilisation du code "${code}".`
      );
    }
    const usedByUser = countUserPromoUsages(userId, code);
    if (usedByUser >= Number(promo.max_uses_per_user)) {
      throw new AppError(
        400,
        `Vous avez déjà atteint le nombre maximal d'utilisations (${promo.max_uses_per_user}) pour le code "${code}".`
      );
    }
  }

  return promo;
}

/**
 * Compute server-side pricing with discounts and optional Stripe fee pass-through.
 */
export function calculatePricing({
  basePriceCents,
  codes = [],
  allowedKinds = null,
  userId = null,
  groupId = null,
  eventId = null,
  group = null,
  surface = null,
  productIds = [],
} = {}) {
  const normalizedBase = Math.max(0, Math.round(Number(basePriceCents) || 0));
  const uniqueCodes = [];
  const seen = new Set();

  for (const raw of codes) {
    const cleaned = String(raw || '').trim().toUpperCase();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      uniqueCodes.push(cleaned);
    }
  }

  const promos = uniqueCodes.map((code) =>
    lookupValidPromo(code, { allowedKinds, userId, groupId, eventId, group, surface, productIds })
  );

  // Apply fixed discounts first, then percentage discounts on the remaining amount
  let fixedDiscount = 0;
  const fixedPromos = promos.filter((p) => p.discount_type === 'fixed');
  const percentPromos = promos.filter((p) => p.discount_type === 'percent');

  const applied = [];

  for (const promo of fixedPromos) {
    const appliedCents = Math.min(normalizedBase - fixedDiscount, Math.max(0, promo.discount_value));
    fixedDiscount += appliedCents;
    applied.push({
      code: promo.code,
      kind: promo.kind,
      discount_type: promo.discount_type,
      discount_value: promo.discount_value,
      applied_cents: appliedCents,
    });
  }

  let runningRemaining = Math.max(0, normalizedBase - fixedDiscount);
  let percentDiscount = 0;

  for (const promo of percentPromos) {
    const pct = Math.min(100, Math.max(0, promo.discount_value));
    const appliedCents = Math.round((runningRemaining * pct) / 100);
    runningRemaining = Math.max(0, runningRemaining - appliedCents);
    percentDiscount += appliedCents;
    applied.push({
      code: promo.code,
      kind: promo.kind,
      discount_type: promo.discount_type,
      discount_value: promo.discount_value,
      applied_cents: appliedCents,
    });
  }

  const totalDiscount = Math.min(normalizedBase, fixedDiscount + percentDiscount);
  const netPriceCents = Math.max(0, normalizedBase - totalDiscount);

  const stripePassFees = getSetting('stripe_pass_fees', '0') === '1';
  const stripeFeeCents =
    stripePassFees && netPriceCents > 0 ? Math.round(netPriceCents * 0.015) + 25 : 0;
  const finalPriceCents = netPriceCents + stripeFeeCents;

  return {
    base_price_cents: normalizedBase,
    discount_cents: totalDiscount,
    net_price_cents: netPriceCents,
    stripe_fee_cents: stripeFeeCents,
    final_price_cents: finalPriceCents,
    stripe_pass_fees: stripePassFees,
    applied_promos: applied,
  };
}

/**
 * Compute server-side pricing for a membership application or manual admin creation.
 */
export function calculateMembershipPricing({
  group = null,
  groupId = null,
  group_id = null,
  userId = null,
  user_id = null,
  passSportCode = null,
  pass_sport_code = null,
  promoCode = null,
  promo_code = null,
  codes = null,
  basePriceCents = null,
  allowedKinds = ['pass_sport', 'coup_de_pouce', 'promo'],
} = {}) {
  const resolvedUserId = userId ?? user_id ?? null;
  const targetGroupId = group?.id ?? groupId ?? group_id ?? null;

  let resolvedGroup = group;
  if (!resolvedGroup && targetGroupId !== null && targetGroupId !== '') {
    const db = getDb();
    resolvedGroup = db
      .prepare('SELECT * FROM course_groups WHERE id = ?')
      .get(Number(targetGroupId));
    if (!resolvedGroup) {
      throw new AppError(404, 'Groupe de cours introuvable.');
    }
  }

  const resolvedBase =
    basePriceCents !== null && basePriceCents !== undefined && !Number.isNaN(Number(basePriceCents))
      ? Number(basePriceCents)
      : resolvedGroup
      ? resolvedGroup.annual_price_cents
      : 0;

  const resolvedCodes = Array.isArray(codes)
    ? codes
    : [passSportCode ?? pass_sport_code, promoCode ?? promo_code].filter(Boolean);

  return calculatePricing({
    basePriceCents: resolvedBase,
    codes: resolvedCodes,
    allowedKinds,
    userId: resolvedUserId !== null && resolvedUserId !== undefined ? Number(resolvedUserId) : null,
    groupId: resolvedGroup?.id ?? (targetGroupId ? Number(targetGroupId) : null),
    group: resolvedGroup,
    surface: 'membership',
  });
}

/**
 * Atomically increment usage counter for a promo code.
 */
export function incrementPromoUsage(code) {
  const cleaned = String(code || '').trim().toUpperCase();
  if (!cleaned) return false;
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE promo_codes
       SET current_uses = current_uses + 1
       WHERE UPPER(code) = ?
         AND active = 1
         AND (max_uses IS NULL OR current_uses < max_uses)`
    )
    .run(cleaned);
  return res.changes > 0;
}
