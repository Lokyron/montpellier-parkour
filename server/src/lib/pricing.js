import { getDb, getSetting } from '../db.js';
import { AppError } from '../middleware/error.js';

/**
 * Validate a single promo / Pass'Sport / Coup de Pouce code against promo_codes.
 */
export function lookupValidPromo(rawCode, allowedKinds = null) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    throw new AppError(400, 'Code promotionnel vide.');
  }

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

  return promo;
}

/**
 * Compute server-side pricing with discounts and optional Stripe fee pass-through.
 */
export function calculatePricing({ basePriceCents, codes = [], allowedKinds = null }) {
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

  const promos = uniqueCodes.map((code) => lookupValidPromo(code, allowedKinds));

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
