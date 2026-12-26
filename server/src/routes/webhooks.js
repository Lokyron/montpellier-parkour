import { Router } from 'express';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { authenticate, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import {
  fulfillCheckoutSession,
  getCheckoutSessionStatus,
  isStripeConfigured,
  parseWebhookEvent,
} from '../lib/stripe.js';

export const webhooksRouter = Router();
export const paymentsRouter = Router();

paymentsRouter.get('/config', (_req, res) => {
  const { stripePublishableKey } = getConfig();
  res.json({
    publishableKey: stripePublishableKey || '',
    configured: isStripeConfigured(),
  });
});

webhooksRouter.post(
  '/stripe',
  asyncHandler(async (req, res) => {
    const signature = req.headers['stripe-signature'];
    const event = parseWebhookEvent(req.body, signature);

    if (event.type === 'checkout.session.completed') {
      const session = event.data?.object || {};
      const type = session.metadata?.type;
      const entityId = session.metadata?.entity_id;
      const sessionId = session.id;

      if (!type || (!entityId && !sessionId)) {
        throw new AppError(400, 'Métadonnées Stripe session manquantes.');
      }

      const result = await fulfillCheckoutSession({
        type,
        entityId,
        sessionId,
        paymentIntentId: session.payment_intent || null,
      });

      return res.json({ received: true, result });
    }

    if (event.type === 'checkout.session.expired') {
      const session = event.data?.object || {};
      const type = session.metadata?.type;
      const sessionId = session.id;
      const db = getDb();

      if (type === 'order' && sessionId) {
        const order = db
          .prepare("SELECT id, status FROM orders WHERE stripe_session_id = ?")
          .get(sessionId);
        if (order && order.status === 'pending_payment') {
          const items = db
            .prepare('SELECT variant_id, quantity FROM order_items WHERE order_id = ?')
            .all(order.id);
          const restoreTx = db.transaction(() => {
            const restoreStmt = db.prepare(
              'UPDATE product_variants SET stock = stock + ? WHERE id = ?'
            );
            for (const item of items) {
              restoreStmt.run(item.quantity, item.variant_id);
            }
            db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(order.id);
          });
          restoreTx();
        }
      } else if (type === 'event' && sessionId) {
        db.prepare(
          "UPDATE event_registrations SET status = 'cancelled' WHERE stripe_session_id = ? AND status = 'pending_payment'"
        ).run(sessionId);
      } else if (type === 'membership' && sessionId) {
        db.prepare(
          "UPDATE memberships SET stripe_session_id = NULL, capture_status = 'none' WHERE stripe_session_id = ? AND status IN ('draft', 'pending_payment')"
        ).run(sessionId);
      }

      return res.json({ received: true, expired: type || 'unknown' });
    }

    if (event.type === 'payment_intent.payment_failed') {
      const pi = event.data?.object || {};
      const db = getDb();
      if (pi.id) {
        db.prepare(
          "UPDATE memberships SET capture_status = 'failed' WHERE stripe_payment_intent_id = ? AND capture_status IN ('pending_auth', 'authorized')"
        ).run(pi.id);
      }
      return res.json({ received: true, failed: pi.id || null });
    }

    if (event.type === 'payment_intent.canceled') {
      const pi = event.data?.object || {};
      const db = getDb();
      if (pi.id) {
        db.prepare(
          "UPDATE memberships SET capture_status = 'expired' WHERE stripe_payment_intent_id = ? AND capture_status = 'authorized'"
        ).run(pi.id);
      }
      return res.json({ received: true, canceled: pi.id || null });
    }

    if (event.type === 'charge.refunded') {
      const charge = event.data?.object || {};
      const db = getDb();
      if (charge.payment_intent) {
        db.prepare(
          "UPDATE memberships SET capture_status = 'refunded' WHERE stripe_payment_intent_id = ?"
        ).run(charge.payment_intent);
      }
      return res.json({ received: true, refunded: charge.payment_intent || null });
    }

    return res.json({ received: true, ignored: event.type });
  })
);

paymentsRouter.get(
  '/session-status',
  authenticate,
  asyncHandler(async (req, res) => {
    const sessionId = String(req.query?.session_id || '').trim();
    if (!sessionId) {
      throw new AppError(400, 'session_id requis.');
    }
    const status = await getCheckoutSessionStatus(sessionId);
    res.json(status);
  })
);

paymentsRouter.post(
  '/demo-confirm',
  authenticate,
  asyncHandler(async (req, res) => {
    if (isStripeConfigured()) {
      throw new AppError(
        403,
        'La confirmation simulée est désactivée lorsque Stripe est configuré.'
      );
    }

    const { session_id, type, entity_id } = req.body || {};
    if (!type || (!session_id && !entity_id)) {
      throw new AppError(400, 'session_id/entity_id et type sont requis.');
    }

    const db = getDb();
    const isStaff = userHasAnyRole(req.user, 'administrateur', 'president', 'tresorier', 'secretaire');

    if (type === 'membership') {
      const row = entity_id
        ? db.prepare('SELECT user_id, stripe_session_id FROM memberships WHERE id = ?').get(Number(entity_id))
        : db.prepare('SELECT user_id, stripe_session_id FROM memberships WHERE stripe_session_id = ?').get(session_id);
      if (!row) throw new AppError(404, 'Adhésion introuvable.');
      if (!isStaff && (!row.user_id || row.user_id !== req.user.id)) throw new AppError(403, 'Accès refusé.');
      if (entity_id && session_id && row.stripe_session_id && row.stripe_session_id !== session_id) {
        throw new AppError(403, 'Incohérence de session de paiement.');
      }
    } else if (type === 'order') {
      const row = entity_id
        ? db.prepare('SELECT user_id, stripe_session_id FROM orders WHERE id = ?').get(Number(entity_id))
        : db.prepare('SELECT user_id, stripe_session_id FROM orders WHERE stripe_session_id = ?').get(session_id);
      if (!row) throw new AppError(404, 'Commande introuvable.');
      if (!isStaff && (!row.user_id || row.user_id !== req.user.id)) throw new AppError(403, 'Accès refusé.');
      if (entity_id && session_id && row.stripe_session_id && row.stripe_session_id !== session_id) {
        throw new AppError(403, 'Incohérence de session de paiement.');
      }
    } else if (type === 'event') {
      const row = entity_id
        ? db
            .prepare('SELECT user_id, stripe_session_id FROM event_registrations WHERE id = ?')
            .get(Number(entity_id))
        : db
            .prepare('SELECT user_id, stripe_session_id FROM event_registrations WHERE stripe_session_id = ?')
            .get(session_id);
      if (!row) throw new AppError(404, 'Inscription introuvable.');
      if (!isStaff && (!row.user_id || row.user_id !== req.user.id)) {
        throw new AppError(403, 'Accès refusé.');
      }
      if (entity_id && session_id && row.stripe_session_id && row.stripe_session_id !== session_id) {
        throw new AppError(403, 'Incohérence de session de paiement.');
      }
    }

    const result = await fulfillCheckoutSession({
      type,
      entityId: entity_id,
      sessionId: session_id,
    });

    res.json({ ok: true, mode: 'demo', result });
  })
);
