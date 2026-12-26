import crypto from 'node:crypto';
import Stripe from 'stripe';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { AppError } from '../middleware/error.js';
import { incrementPromoUsage } from './pricing.js';
import { escapeHtml, renderAmpEmailHtml, renderEmailNoticeBox, sendTransactionalEmail } from './brevo.js';
import { notifyMemberSync } from './syncWebhook.js';
import { areRequiredDocumentsApproved, sendDeferredConfirmationWithCardIfReady } from './membershipCard.js';

export function isStripeConfigured() {
  const { stripeSecretKey } = getConfig();
  return Boolean(stripeSecretKey && stripeSecretKey.trim().length > 0);
}

function getStripeClient() {
  const { stripeSecretKey } = getConfig();
  if (!stripeSecretKey) return null;
  return new Stripe(stripeSecretKey);
}

/**
 * Create a Stripe Checkout Session or a local simulated demo session when STRIPE_SECRET_KEY is unset.
 */
export async function createCheckoutSession({
  type,
  entityId,
  title,
  description = '',
  amountCents,
  customerEmail,
  metadata = {},
  captureMethod = 'automatic',
  uiMode = 'embedded',
  successPath = '/espace-membre?payment=success',
  cancelPath = '/espace-membre?payment=cancelled',
}) {
  const { publicUrl } = getConfig();
  const stripe = getStripeClient();
  const finalAmount = Math.max(0, Math.round(Number(amountCents) || 0));

  if (!stripe) {
    const sessionId = `cs_demo_${crypto.randomUUID()}`;
    return {
      mode: 'demo',
      simulated: true,
      uiMode,
      sessionId,
      clientSecret: null,
      checkoutUrl: `${publicUrl}/checkout/demo?session_id=${encodeURIComponent(
        sessionId
      )}&type=${encodeURIComponent(type)}&entity_id=${encodeURIComponent(String(entityId))}`,
    };
  }

  if (finalAmount > 0 && finalAmount < 50) {
    throw new AppError(400, 'Le montant minimum pour un paiement par carte est de 0,50 €.');
  }

  const returnUrl = `${publicUrl}${successPath}${
    successPath.includes('?') ? '&' : '?'
  }session_id={CHECKOUT_SESSION_ID}`;

  const isEmbedded = uiMode === 'embedded';

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    ui_mode: isEmbedded ? 'embedded' : 'hosted',
    payment_method_types: ['card'],
    customer_email: customerEmail || undefined,
    ...(captureMethod === 'manual'
      ? {
          payment_intent_data: {
            capture_method: 'manual',
            metadata: {
              type,
              entity_id: String(entityId),
              ...metadata,
            },
          },
        }
      : {}),
    line_items: [
      {
        price_data: {
          currency: 'eur',
          unit_amount: finalAmount,
          product_data: {
            name: title,
            ...(description ? { description } : {}),
          },
        },
        quantity: 1,
      },
    ],
    metadata: {
      type,
      entity_id: String(entityId),
      ...metadata,
    },
    ...(isEmbedded
      ? {
          return_url: returnUrl,
          redirect_on_completion: 'if_required',
        }
      : {
          success_url: returnUrl,
          cancel_url: `${publicUrl}${cancelPath}`,
        }),
  });

  return {
    mode: 'stripe',
    simulated: false,
    uiMode: isEmbedded ? 'embedded' : 'hosted',
    sessionId: session.id,
    clientSecret: session.client_secret || null,
    checkoutUrl: session.url || null,
  };
}

/**
 * Retrieve a Stripe Checkout Session status and idempotently fulfill it if complete.
 */
export async function getCheckoutSessionStatus(sessionId) {
  const stripe = getStripeClient();
  if (!stripe) {
    return { mode: 'demo', status: 'open', paymentStatus: 'unpaid', fulfilled: null };
  }

  const session = await stripe.checkout.sessions.retrieve(sessionId);
  let fulfilled = null;

  if (session.status === 'complete' && session.metadata?.type) {
    fulfilled = await fulfillCheckoutSession({
      type: session.metadata.type,
      entityId: session.metadata.entity_id,
      sessionId: session.id,
      paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : null,
    });
  }

  return {
    mode: 'stripe',
    status: session.status,
    paymentStatus: session.payment_status,
    fulfilled,
  };
}

/**
 * Construct and verify a Stripe webhook event using raw body signature verification,
 * or accept JSON payloads in local demo mode when STRIPE_WEBHOOK_SECRET is unset.
 */
export function parseWebhookEvent(rawBody, signatureHeader) {
  const { stripeWebhookSecret, nodeEnv } = getConfig();
  const stripe = getStripeClient();

  if (stripe && stripeWebhookSecret) {
    if (!signatureHeader) {
      throw new AppError(400, 'En-tête stripe-signature manquant.');
    }
    try {
      return stripe.webhooks.constructEvent(rawBody, signatureHeader, stripeWebhookSecret);
    } catch (err) {
      throw new AppError(400, `Signature Stripe invalide: ${err.message}`);
    }
  }

  if (nodeEnv === 'production' && (!stripe || !stripeWebhookSecret)) {
    throw new AppError(500, 'Webhook Stripe non configuré en production.');
  }

  try {
    const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
    const parsed = JSON.parse(text);
    if (!parsed || !parsed.type) {
      throw new Error('Payload webhook invalide');
    }
    return parsed;
  } catch (err) {
    throw new AppError(400, `Payload webhook invalide: ${err.message}`);
  }
}

/**
 * Capture (or cancel) a manual-capture Stripe PaymentIntent hold for a membership.
 */
export async function captureMembershipHold({ paymentIntentId, amountToCaptureCents }) {
  const stripe = getStripeClient();
  const safeAmount = Math.max(0, Math.round(Number(amountToCaptureCents) || 0));

  if (!stripe || !paymentIntentId || String(paymentIntentId).startsWith('pi_demo_')) {
    return {
      mode: 'demo',
      simulated: true,
      capturedCents: safeAmount,
    };
  }

  if (safeAmount <= 0) {
    const cancelled = await stripe.paymentIntents.cancel(paymentIntentId);
    return {
      mode: 'stripe',
      simulated: false,
      capturedCents: 0,
      status: cancelled.status,
    };
  }

  const captured = await stripe.paymentIntents.capture(paymentIntentId, {
    amount_to_capture: safeAmount,
  });
  return {
    mode: 'stripe',
    simulated: false,
    capturedCents: captured.amount_received ?? safeAmount,
    status: captured.status,
  };
}

export function incrementMembershipPromoUsage(membership) {
  if (!membership) return;
  const usedCodes = new Set(
    [membership.pass_sport_code, membership.promo_code]
      .map((c) => String(c || '').trim().toUpperCase())
      .filter(Boolean)
  );
  for (const code of usedCodes) {
    incrementPromoUsage(code);
  }
}

function buildMembershipApplicationEmail(db, membership, { hasHold = false } = {}) {
  const user = db
    .prepare('SELECT email, first_name FROM users WHERE id = ?')
    .get(membership.user_id);
  const group = db
    .prepare('SELECT name FROM course_groups WHERE id = ?')
    .get(membership.group_id);
  if (!user?.email) return null;

  const groupName = group?.name || 'Cours AMP';
  const season = membership.season || '';
  const holdEur = ((Number(membership.base_price_cents || 0) + Number(membership.stripe_fee_cents || 0)) / 100)
    .toFixed(2)
    .replace('.', ',');
  const netEur = (Number(membership.final_price_cents || 0) / 100).toFixed(2).replace('.', ',');

  return {
    to: user.email,
    subject: `Dossier pris en compte - ${groupName} (Saison ${season})`,
    templateCode: 'membership_application',
    html: renderAmpEmailHtml({
      eyebrow: `Saison ${season}`,
      title: 'Votre dossier est pris en compte et en cours de révision',
      bodyHtml: `<p>Bonjour <strong>${escapeHtml(user.first_name || '')}</strong>,</p>
<p>Nous vous confirmons que votre dossier d’adhésion pour le groupe <strong>${escapeHtml(
        groupName
      )}</strong> (saison ${escapeHtml(
        season
      )}) a bien été pris en compte et transmis à l’équipe de l’association pour révision.</p>
${
  hasHold
    ? renderEmailNoticeBox({
        tone: 'info',
        title: `Empreinte bancaire temporaire : ${holdEur} €`,
        bodyHtml: `Une <strong>empreinte bancaire de ${holdEur} €</strong> est effectuée (sans débit immédiat) le temps que l’équipe de l’association vérifie vos pièces justificatives et vos aides éventuelles.<br/>Cette empreinte sera ensuite révisée et validée en fonction de vos justificatifs pour un prélèvement final de <strong>${netEur} €</strong>. Dès validation complète, vous recevrez votre confirmation d’inscription accompagnée de votre <strong>carte d’adhérent en PDF</strong>.`,
      })
    : `<p>Votre règlement de <strong>${netEur} €</strong> a bien été enregistré. Dès que vos pièces justificatives seront validées par l’équipe bénévole, vous recevrez votre confirmation d’inscription définitive accompagnée de votre <strong>carte d’adhérent nominative en PDF</strong>.</p>`
}`,
      ctaLabel: 'Suivre mon dossier',
      ctaUrl: '/espace-membre',
    }),
  };
}

/**
 * Idempotently fulfill a completed payment (membership, shop order, or event ticket).
 */
export async function fulfillCheckoutSession({ type, entityId, sessionId, paymentIntentId = null }) {
  const db = getDb();
  let emailJob = null;
  let result = null;

  const tx = db.transaction(() => {
    if (type === 'membership') {
      const membership = entityId
        ? db.prepare('SELECT * FROM memberships WHERE id = ?').get(Number(entityId))
        : db.prepare('SELECT * FROM memberships WHERE stripe_session_id = ?').get(sessionId);

      if (!membership) {
        throw new AppError(404, 'Adhésion introuvable pour ce paiement.');
      }
      if (membership.status === 'active' || membership.capture_status === 'authorized') {
        result = { alreadyProcessed: true, type, membership };
        return;
      }

      if (membership.capture_status === 'pending_auth') {
        const piId = paymentIntentId || `pi_demo_${membership.id}_${Date.now().toString(36)}`;
        db.prepare(
          `UPDATE memberships
           SET capture_status = 'authorized',
               hold_expires_at = datetime('now', '+7 days'),
               stripe_payment_intent_id = COALESCE(stripe_payment_intent_id, ?),
               stripe_session_id = COALESCE(stripe_session_id, ?),
               status = CASE WHEN status = 'pending_payment' OR status = 'draft' THEN 'pending_docs' ELSE status END
           WHERE id = ?`
        ).run(piId, sessionId || null, membership.id);

        const updated = db.prepare('SELECT * FROM memberships WHERE id = ?').get(membership.id);
        if (membership.status === 'draft') {
          emailJob = buildMembershipApplicationEmail(db, updated, { hasHold: true });
        }
        result = { alreadyProcessed: false, type, membership: updated, holdAuthorized: true };
        return;
      }

      const docsApproved =
        membership.status === 'pending_payment'
          ? true
          : areRequiredDocumentsApproved(db, membership);
      const nextStatus = docsApproved ? 'active' : 'pending_docs';

      db.prepare(
        `UPDATE memberships
         SET status = ?,
             paid_at = COALESCE(paid_at, datetime('now')),
             stripe_session_id = COALESCE(stripe_session_id, ?)
         WHERE id = ?`
      ).run(nextStatus, sessionId || null, membership.id);

      if (nextStatus === 'active') {
        incrementMembershipPromoUsage(membership);
      }

      const updated = db.prepare('SELECT * FROM memberships WHERE id = ?').get(membership.id);
      if (nextStatus === 'pending_docs' && membership.status === 'draft') {
        emailJob = buildMembershipApplicationEmail(db, updated, { hasHold: false });
      }
      result = {
        alreadyProcessed: false,
        type,
        membership: updated,
        sendCardConfirmation: nextStatus === 'active',
      };
      return;
    }

    if (type === 'order') {
      const order = entityId
        ? db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(entityId))
        : db.prepare('SELECT * FROM orders WHERE stripe_session_id = ?').get(sessionId);

      if (!order) {
        throw new AppError(404, 'Commande introuvable pour ce paiement.');
      }
      if (order.status !== 'pending_payment') {
        result = { alreadyProcessed: true, type, order };
        return;
      }

      db.prepare(
        `UPDATE orders
         SET status = 'paid',
             stripe_session_id = COALESCE(stripe_session_id, ?)
         WHERE id = ?`
      ).run(sessionId || null, order.id);

      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
      const user = db.prepare('SELECT email, first_name FROM users WHERE id = ?').get(order.user_id);

      if (user?.email) {
        emailJob = {
          to: user.email,
          subject: `Commande boutique #${order.id} confirmée - Montpellier Parkour`,
          templateCode: 'order_paid',
          html: renderAmpEmailHtml({
            eyebrow: 'Boutique officielle',
            title: 'Commande confirmée',
            bodyHtml: `<p>Bonjour <strong>${escapeHtml(user.first_name)}</strong>,</p>
<p>Votre commande boutique <strong>#${order.id}</strong> d’un montant de <strong>${(
              updated.final_cents / 100
            )
              .toFixed(2)
              .replace('.', ',')} €</strong> est confirmée.</p>
${renderEmailNoticeBox({
  tone: 'warning',
  title: 'Retrait aux entraînements',
  bodyHtml:
    'Vos articles seront remis en main propre par les encadrants lors des cours hebdomadaires.',
})}`,
            ctaLabel: 'Voir mes commandes',
            ctaUrl: '/espace-membre',
          }),
        };
      }

      result = { alreadyProcessed: false, type, order: updated };
      return;
    }

    if (type === 'event') {
      const regs = sessionId
        ? db
            .prepare('SELECT * FROM event_registrations WHERE stripe_session_id = ?')
            .all(sessionId)
        : db.prepare('SELECT * FROM event_registrations WHERE id = ?').all(Number(entityId));

      if (!regs.length) {
        throw new AppError(404, 'Inscription événement introuvable pour ce paiement.');
      }

      const pending = regs.filter((r) => r.status === 'pending_payment');
      if (pending.length === 0) {
        result = { alreadyProcessed: true, type, registrations: regs };
        return;
      }

      const updateStmt = db.prepare(
        `UPDATE event_registrations
         SET status = 'confirmed',
             stripe_session_id = COALESCE(stripe_session_id, ?)
         WHERE id = ?`
      );
      for (const r of pending) {
        updateStmt.run(sessionId || null, r.id);
      }

      const usedEventCodes = new Set(
        pending
          .map((r) => String(r.promo_code || '').trim().toUpperCase())
          .filter(Boolean)
      );
      for (const code of usedEventCodes) {
        incrementPromoUsage(code);
      }

      const updated = db
        .prepare('SELECT * FROM event_registrations WHERE id IN (' + regs.map(() => '?').join(',') + ')')
        .all(...regs.map((r) => r.id));

      const firstReg = updated[0];
      const event = db.prepare('SELECT title, start_date, location FROM events WHERE id = ?').get(firstReg.event_id);
      const user = firstReg.user_id
        ? db.prepare('SELECT email, first_name FROM users WHERE id = ?').get(firstReg.user_id)
        : null;

      if (user?.email) {
        const codes = updated
          .map(
            (r) =>
              `${escapeHtml(r.participant_name)}: <strong style="font-family:monospace;color:#0284C7;">${escapeHtml(
                r.ticket_code
              )}</strong>`
          )
          .join('<br/>');
        emailJob = {
          to: user.email,
          subject: `Billet confirmé - ${event?.title || 'Événement AMP'}`,
          templateCode: 'event_ticket',
          html: renderAmpEmailHtml({
            eyebrow: 'Billetterie Stages & Événements',
            title: 'Votre inscription est confirmée',
            bodyHtml: `<p>Bonjour <strong>${escapeHtml(user.first_name)}</strong>,</p>
<p>Votre participation à l’événement <strong>${escapeHtml(event?.title || '')}</strong> est confirmée :</p>
${renderEmailNoticeBox({
  tone: 'neutral',
  bodyHtml: `<div><strong>Date :</strong> ${escapeHtml(event?.start_date || '')}</div>
<div style="margin-top:4px;"><strong>Lieu :</strong> ${escapeHtml(event?.location || '')}</div>
<div style="margin-top:6px;">${codes}</div>`,
})}`,
            ctaLabel: 'Afficher mon billet QR',
            ctaUrl: '/espace-membre',
            note: 'Présentez votre QR code depuis votre Espace Membre à votre arrivée.',
          }),
        };
      }

      result = { alreadyProcessed: false, type, registrations: updated };
      return;
    }

    throw new AppError(400, `Type de session de paiement inconnu: ${type}`);
  });

  tx();

  if (result && !result.alreadyProcessed && result.type === 'membership' && result.membership?.status === 'active') {
    notifyMemberSync(result.membership.user_id, { db, force: true });
    if (result.sendCardConfirmation) {
      await sendDeferredConfirmationWithCardIfReady(db, result.membership.id);
    }
  }

  if (emailJob) {
    await sendTransactionalEmail(emailJob);
  }

  return result;
}
