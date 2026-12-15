import { Router } from 'express';
import { getDb } from '../db.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { calculatePricing } from '../lib/pricing.js';

const router = Router();

router.post(
  '/validate',
  asyncHandler(async (req, res) => {
    const { code, pass_sport_code, promo_code, group_id, context } = req.body || {};
    let basePriceCents =
      req.body?.base_price_cents !== undefined ? Number(req.body.base_price_cents) : null;

    if ((basePriceCents === null || Number.isNaN(basePriceCents)) && group_id) {
      const db = getDb();
      const group = db
        .prepare('SELECT annual_price_cents FROM course_groups WHERE id = ?')
        .get(Number(group_id));
      if (!group) {
        throw new AppError(404, 'Groupe de cours introuvable.');
      }
      basePriceCents = group.annual_price_cents;
    }

    if (basePriceCents === null || Number.isNaN(basePriceCents)) {
      basePriceCents = 0;
    }

    const codes = [code, pass_sport_code, promo_code].filter(
      (c) => c !== undefined && c !== null && String(c).trim() !== ''
    );
    if (codes.length === 0) {
      throw new AppError(400, 'Veuillez saisir un code promo ou Pass’Sport.');
    }

    const allowedKinds =
      context === 'shop' ? ['promo'] : ['pass_sport', 'coup_de_pouce', 'promo'];

    const pricing = calculatePricing({
      basePriceCents,
      codes,
      allowedKinds,
    });

    res.json({
      valid: true,
      ...pricing,
    });
  })
);

export default router;
