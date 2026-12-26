import { Router } from 'express';
import { getDb } from '../db.js';
import { authenticate, optionalAuth, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { calculatePricing, incrementPromoUsage } from '../lib/pricing.js';
import { createCheckoutSession } from '../lib/stripe.js';
import { escapeHtml, renderAmpEmailHtml, renderEmailNoticeBox, sendTransactionalEmail } from '../lib/brevo.js';

const router = Router();

function parseProductGallery(p) {
  let list = [];
  if (p?.gallery_json) {
    try {
      const parsed = JSON.parse(p.gallery_json);
      if (Array.isArray(parsed)) {
        list = parsed.map((u) => String(u || '').trim()).filter(Boolean);
      }
    } catch {}
  }
  if (p?.image_url && !list.includes(p.image_url)) {
    list.unshift(p.image_url);
  }
  return list;
}

router.get('/products', optionalAuth, (req, res) => {
  const db = getDb();
  const isStaff = userHasAnyRole(req.user, 'administrateur', 'president', 'tresorier', 'secretaire');
  const showAll = isStaff && (req.query.all === '1' || req.query.all === 'true');
  const products = db
    .prepare(`SELECT * FROM products ${showAll ? '' : 'WHERE active = 1 '}ORDER BY id ASC`)
    .all();
  const variants = db.prepare('SELECT * FROM product_variants ORDER BY id ASC').all();

  const map = new Map();
  for (const v of variants) {
    if (!map.has(v.product_id)) map.set(v.product_id, []);
    map.get(v.product_id).push(v);
  }

  res.json({
    products: products.map((p) => ({
      ...p,
      gallery: parseProductGallery(p),
      variants: map.get(p.id) || [],
    })),
  });
});

router.get('/orders/mine', authenticate, (req, res) => {
  const db = getDb();
  const orders = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC')
    .all(req.user.id);

  if (!orders.length) {
    return res.json({ orders: [] });
  }

  const orderIds = orders.map((o) => o.id);
  const items = db
    .prepare(
      `SELECT oi.*, p.name AS product_name, p.slug AS product_slug, p.image_url,
              pv.label AS variant_label, pv.sku
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       JOIN product_variants pv ON pv.id = oi.variant_id
       WHERE oi.order_id IN (${orderIds.map(() => '?').join(',')})
       ORDER BY oi.id ASC`
    )
    .all(...orderIds);

  const itemsByOrder = new Map();
  for (const item of items) {
    if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
    itemsByOrder.get(item.order_id).push(item);
  }

  return res.json({
    orders: orders.map((o) => ({
      ...o,
      items: itemsByOrder.get(o.id) || [],
    })),
  });
});

router.post(
  '/checkout',
  authenticate,
  asyncHandler(async (req, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const promoCode = req.body?.promo_code
      ? String(req.body.promo_code).trim().toUpperCase()
      : null;
    const pickupNote = req.body?.pickup_note
      ? String(req.body.pickup_note).trim()
      : 'Retrait aux cours AMP';

    if (rawItems.length === 0) {
      throw new AppError(400, 'Votre panier est vide.');
    }

    // Merge duplicate variant_id entries
    const mergedMap = new Map();
    for (const raw of rawItems) {
      const variantId = Number(raw?.variant_id);
      const qty = Number(raw?.quantity);
      if (!Number.isInteger(variantId) || variantId <= 0 || !Number.isInteger(qty) || qty <= 0) {
        throw new AppError(400, 'Quantité ou variante de produit invalide.');
      }
      mergedMap.set(variantId, (mergedMap.get(variantId) || 0) + qty);
    }

    const db = getDb();
    let createdOrder = null;
    let resolvedItems = [];

    const tx = db.transaction(() => {
      let totalCents = 0;

      const selectVariant = db.prepare(
        `SELECT pv.*, p.name AS product_name, p.price_cents, p.active AS product_active
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.id = ?`
      );
      const decrementStock = db.prepare(
        `UPDATE product_variants
         SET stock = stock - ?
         WHERE id = ? AND stock >= ?`
      );

      for (const [variantId, qty] of mergedMap.entries()) {
        const variant = selectVariant.get(variantId);
        if (!variant || !variant.product_active) {
          throw new AppError(404, `Produit ou variante #${variantId} introuvable.`);
        }

        const updateRes = decrementStock.run(qty, variantId, qty);
        if (updateRes.changes === 0) {
          throw new AppError(
            409,
            `Stock insuffisant pour ${variant.product_name} (${variant.label}).`
          );
        }

        totalCents += variant.price_cents * qty;
        resolvedItems.push({
          product_id: variant.product_id,
          variant_id: variant.id,
          quantity: qty,
          unit_price_cents: variant.price_cents,
          product_name: variant.product_name,
          variant_label: variant.label,
        });
      }

      const pricing = calculatePricing({
        basePriceCents: totalCents,
        codes: promoCode ? [promoCode] : [],
        allowedKinds: ['promo'],
        userId: req.user.id,
        surface: 'shop',
        productIds: resolvedItems.map((i) => i.product_id),
      });

      if (promoCode) {
        const ok = incrementPromoUsage(promoCode);
        if (!ok) {
          throw new AppError(400, `Le code promo "${promoCode}" n'est plus disponible.`);
        }
      }

      const initialStatus = pricing.final_price_cents === 0 ? 'paid' : 'pending_payment';
      const orderInfo = db
        .prepare(
          `INSERT INTO orders
             (user_id, total_cents, discount_cents, stripe_fee_cents, final_cents, status, pickup_note, promo_code)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user.id,
          pricing.base_price_cents,
          pricing.discount_cents,
          pricing.stripe_fee_cents,
          pricing.final_price_cents,
          initialStatus,
          pickupNote,
          promoCode
        );

      const orderId = orderInfo.lastInsertRowid;
      const insertItem = db.prepare(
        `INSERT INTO order_items (order_id, product_id, variant_id, quantity, unit_price_cents)
         VALUES (?, ?, ?, ?, ?)`
      );
      for (const item of resolvedItems) {
        insertItem.run(orderId, item.product_id, item.variant_id, item.quantity, item.unit_price_cents);
      }

      createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    });

    tx();

    if (createdOrder.final_cents === 0) {
      await sendTransactionalEmail({
        to: req.user.email,
        subject: `Commande boutique #${createdOrder.id} confirmée - Montpellier Parkour`,
        templateCode: 'order_paid',
        html: renderAmpEmailHtml({
          eyebrow: 'Boutique officielle',
          title: 'Commande confirmée',
          bodyHtml: `<p>Bonjour <strong>${escapeHtml(req.user.first_name)}</strong>,</p>
<p>Votre commande boutique <strong>#${createdOrder.id}</strong> est validée.</p>
${renderEmailNoticeBox({
  tone: 'warning',
  title: 'Retrait aux entraînements',
  bodyHtml: 'Vos articles seront remis en main propre lors des cours hebdomadaires.',
})}`,
          ctaLabel: 'Voir mes commandes',
          ctaUrl: '/espace-membre',
        }),
      });
      return res.status(201).json({
        mode: 'free',
        order: { ...createdOrder, items: resolvedItems },
      });
    }

    const summaryText = resolvedItems
      .map((i) => `${i.quantity}× ${i.product_name} (${i.variant_label})`)
      .join(', ');

    let checkout;
    try {
      checkout = await createCheckoutSession({
        type: 'order',
        entityId: createdOrder.id,
        title: `Boutique AMP - Commande #${createdOrder.id}`,
        description: summaryText.slice(0, 250),
        amountCents: createdOrder.final_cents,
        customerEmail: req.user.email,
        successPath: `/espace-membre?payment=success&order_id=${createdOrder.id}`,
        cancelPath: `/boutique?payment=cancelled&order_id=${createdOrder.id}`,
      });
    } catch (err) {
      // Compensate stock & cancel order if payment provider session creation fails
      const rollbackTx = db.transaction(() => {
        const restoreStmt = db.prepare(
          'UPDATE product_variants SET stock = stock + ? WHERE id = ?'
        );
        for (const item of resolvedItems) {
          restoreStmt.run(item.quantity, item.variant_id);
        }
        db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(createdOrder.id);
      });
      rollbackTx();
      throw err;
    }

    db.prepare('UPDATE orders SET stripe_session_id = ? WHERE id = ?').run(
      checkout.sessionId,
      createdOrder.id
    );
    createdOrder.stripe_session_id = checkout.sessionId;

    res.status(201).json({
      ...checkout,
      order: { ...createdOrder, items: resolvedItems },
    });
  })
);

export default router;
