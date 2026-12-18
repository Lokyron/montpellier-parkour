import { Router } from 'express';
import { getDb } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import {
  fulfillCheckoutSession,
  isStripeConfigured,
  parseWebhookEvent,
} from '../lib/stripe.js';

export const webhooksRouter = Router();
export const paymentsRouter = Router();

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

    return res.json({ received: true, ignored: event.type });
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
    const isStaff = ['super_admin', 'secretaire', 'tresoriere'].includes(req.user.role);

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
