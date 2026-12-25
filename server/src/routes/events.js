import { Router } from 'express';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { getDb } from '../db.js';
import { authenticate, optionalAuth, requireRole, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { calculatePricing, incrementPromoUsage, parseIdArrayJson } from '../lib/pricing.js';
import { createCheckoutSession } from '../lib/stripe.js';
import { escapeHtml, renderAmpEmailHtml, renderEmailNoticeBox, sendTransactionalEmail } from '../lib/brevo.js';

export const eventsRouter = Router();
export const ticketsRouter = Router();

/**
 * Format an event row with parsed target_group_ids and spots_remaining.
 */
export function formatEventRow(event) {
  if (!event) return null;
  return {
    ...event,
    target_group_ids: parseIdArrayJson(event.target_group_ids_json),
    ...(event.reserved_count !== undefined
      ? { spots_remaining: Math.max(0, event.capacity - event.reserved_count) }
      : {}),
  };
}

/**
 * Fetch active events visible/targeted for a specific user (empty target groups, matching group membership, or registered).
 */
export function getInvitedEventsForUser(db, userId, userGroupIds = null) {
  const groupIds =
    userGroupIds ||
    new Set(
      db
        .prepare(
          `SELECT DISTINCT m.group_id
           FROM memberships m
           LEFT JOIN minors mi ON mi.id = m.minor_id
           WHERE (m.user_id = ? OR mi.parent_user_id = ?)
             AND m.status IN ('active', 'pending_docs', 'pending_payment')`
        )
        .all(userId, userId)
        .map((r) => r.group_id)
    );

  const registeredEventIds = new Set(
    db
      .prepare(
        `SELECT DISTINCT r.event_id
         FROM event_registrations r
         LEFT JOIN minors mi ON mi.id = r.minor_id
         WHERE (r.user_id = ? OR mi.parent_user_id = ?)
           AND r.status = 'confirmed'`
      )
      .all(userId, userId)
      .map((r) => r.event_id)
  );

  const events = db
    .prepare(
      `SELECT e.*,
              (SELECT COUNT(*) FROM event_registrations r
               WHERE r.event_id = e.id AND r.status = 'confirmed') AS confirmed_count,
              (SELECT COUNT(*) FROM event_registrations r
               WHERE r.event_id = e.id AND r.status IN ('confirmed', 'pending_payment')) AS reserved_count
       FROM events e
       WHERE e.active = 1
         AND e.event_type != 'cours'
       ORDER BY e.start_date ASC, e.id ASC`
    )
    .all();

  return events
    .filter((ev) => {
      const targets = parseIdArrayJson(ev.target_group_ids_json);
      if (targets.length === 0) return true;
      if (targets.some((gid) => groupIds.has(gid))) return true;
      return registeredEventIds.has(ev.id);
    })
    .map((ev) => ({
      ...formatEventRow(ev),
      is_registered: registeredEventIds.has(ev.id),
    }));
}

eventsRouter.get('/', optionalAuth, (req, res, next) => {
  try {
    const db = getDb();
    const mine = req.query.mine === '1' || req.query.mine === 'true';

    if (mine) {
      if (!req.user) {
        throw new AppError(401, 'Authentification requise.');
      }
      return res.json({ events: getInvitedEventsForUser(db, req.user.id) });
    }

    const isStaff = userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    const showAll = isStaff && (req.query.all === '1' || req.query.all === 'true');

    const rows = db
      .prepare(
        `SELECT e.*,
                (SELECT COUNT(*) FROM event_registrations r
                 WHERE r.event_id = e.id AND r.status = 'confirmed') AS confirmed_count,
                (SELECT COUNT(*) FROM event_registrations r
                 WHERE r.event_id = e.id AND r.status IN ('confirmed', 'pending_payment')) AS reserved_count
         FROM events e
         ${showAll ? '' : 'WHERE e.active = 1 AND e.is_public = 1'}
         ORDER BY e.start_date ASC`
      )
      .all()
      .map(formatEventRow);

    return res.json({ events: rows });
  } catch (err) {
    return next(err);
  }
});

eventsRouter.get(
  '/:idOrSlug',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const param = req.params.idOrSlug;
    const db = getDb();
    const isNumeric = /^\d+$/.test(param);

    const event = db
      .prepare(
        `SELECT e.*,
                (SELECT COUNT(*) FROM event_registrations r
                 WHERE r.event_id = e.id AND r.status IN ('confirmed', 'pending_payment')) AS reserved_count
         FROM events e
         WHERE ${isNumeric ? 'e.id = ?' : 'e.slug = ?'}`
      )
      .get(isNumeric ? Number(param) : param);

    if (!event) {
      throw new AppError(404, 'Événement introuvable.');
    }

    res.json({
      event: formatEventRow(event),
    });
  })
);

eventsRouter.post(
  '/:id/register',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const eventId = Number(req.params.id);
    const db = getDb();
    const promoCode = req.body?.promo_code
      ? String(req.body.promo_code).trim().toUpperCase()
      : null;

    const participantsInput = Array.isArray(req.body?.participants)
      ? req.body.participants
      : [
          {
            minor_id: req.body?.minor_id,
            participant_name: req.body?.participant_name,
          },
        ];

    if (participantsInput.length === 0) {
      throw new AppError(400, 'Aucun participant fourni.');
    }

    if (req.body?.authorization_accepted === false) {
      throw new AppError(400, 'L’autorisation parentale est requise pour cet événement.');
    }

    let createdRegs = [];
    let subtotalBeforePromo = 0;
    let pricing = null;
    let eventRow = null;

    const tx = db.transaction(() => {
      eventRow = db
        .prepare('SELECT * FROM events WHERE id = ? AND active = 1')
        .get(eventId);
      if (!eventRow) {
        throw new AppError(404, 'Événement introuvable ou inactif.');
      }
      if (eventRow.registration_mode === 'none') {
        throw new AppError(400, 'Les inscriptions ne sont pas ouvertes pour cet événement.');
      }
      if (eventRow.event_type === 'sortie' || !eventRow.is_public) {
        if (!req.user) {
          throw new AppError(401, 'Connexion requise : cet événement est réservé aux membres de l’association.');
        }
        const isStaffUser = userHasAnyRole(req.user, 'administrateur', 'president', 'tresorier', 'secretaire', 'encadrant');
        const hasAnyMembership = Boolean(
          db
            .prepare(
              `SELECT m.id
               FROM memberships m
               LEFT JOIN minors mi ON mi.id = m.minor_id
               WHERE (m.user_id = ? OR mi.parent_user_id = ?)
                 AND m.status IN ('active', 'pending_docs', 'pending_payment')
               LIMIT 1`
            )
            .get(req.user.id, req.user.id)
        );
        if (!isStaffUser && !hasAnyMembership) {
          throw new AppError(403, 'Cet événement est réservé aux membres de l’association.');
        }
      }

      const reserved = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM event_registrations
           WHERE event_id = ? AND status IN ('confirmed', 'pending_payment')`
        )
        .get(eventId).cnt;

      if (reserved + participantsInput.length > eventRow.capacity) {
        throw new AppError(
          409,
          `Capacité insuffisante : ${Math.max(
            0,
            eventRow.capacity - reserved
          )} place(s) restante(s).`
        );
      }

      const existingUserRegsCount = req.user
        ? db
            .prepare(
              `SELECT COUNT(*) AS cnt FROM event_registrations
               WHERE event_id = ? AND user_id = ? AND status = 'confirmed'`
            )
            .get(eventId, req.user.id).cnt
        : 0;

      const userHasActiveMembership = req.user
        ? Boolean(
            db
              .prepare(
                "SELECT id FROM memberships WHERE user_id = ? AND status = 'active' LIMIT 1"
              )
              .get(req.user.id)
          )
        : false;

      const preparedRegs = [];

      for (let i = 0; i < participantsInput.length; i += 1) {
        const p = participantsInput[i] || {};
        const minorId =
          p.minor_id !== undefined && p.minor_id !== null && p.minor_id !== ''
            ? Number(p.minor_id)
            : null;

        let participantName = p.participant_name ? String(p.participant_name).trim() : '';
        let isMember = userHasActiveMembership;

        if (minorId !== null) {
          if (!req.user) {
            throw new AppError(401, 'Connexion requise pour inscrire un mineur rattaché.');
          }
          const minor = db.prepare('SELECT * FROM minors WHERE id = ?').get(minorId);
          if (!minor || minor.parent_user_id !== req.user.id) {
            throw new AppError(403, 'Profil mineur introuvable ou non autorisé.');
          }
          if (!participantName) {
            participantName = `${minor.first_name} ${minor.last_name}`;
          }
          const minorActive = db
            .prepare(
              "SELECT id FROM memberships WHERE minor_id = ? AND status = 'active' LIMIT 1"
            )
            .get(minorId);
          isMember = Boolean(minorActive) || userHasActiveMembership;
        } else if (!participantName && req.user) {
          participantName = `${req.user.first_name} ${req.user.last_name}`;
        }

        if (!participantName) {
          throw new AppError(400, 'Le nom du participant est obligatoire.');
        }

        const baseUnitPrice = isMember
          ? eventRow.price_member_cents
          : eventRow.price_non_member_cents;

        const isSecondOrMoreFamily = existingUserRegsCount + i >= 1;
        const discountPct =
          isSecondOrMoreFamily && eventRow.family_discount_percent > 0
            ? Math.min(100, eventRow.family_discount_percent)
            : 0;
        const unitPrice = Math.max(
          0,
          Math.round(baseUnitPrice * (1 - discountPct / 100))
        );

        const ticketCode = `AMP-E${eventRow.id}-${crypto
          .randomBytes(4)
          .toString('hex')
          .toUpperCase()}`;
        const qrPayload = JSON.stringify({
          ticket_code: ticketCode,
          event_id: eventRow.id,
          event_slug: eventRow.slug,
          participant: participantName,
        });

        subtotalBeforePromo += unitPrice;
        preparedRegs.push({
          minorId,
          participantName,
          ticketCode,
          qrPayload,
          unitPrice,
          discountCents: 0,
          amountPaidCents: unitPrice,
        });
      }

      pricing = calculatePricing({
        basePriceCents: subtotalBeforePromo,
        codes: promoCode ? [promoCode] : [],
        allowedKinds: ['promo'],
        userId: req.user ? req.user.id : null,
        eventId: eventRow.id,
        surface: 'event',
      });

      if (pricing.discount_cents > 0 && subtotalBeforePromo > 0) {
        let allocatedDiscount = 0;
        for (const item of preparedRegs) {
          item.discountCents = Math.floor(
            (item.unitPrice * pricing.discount_cents) / subtotalBeforePromo
          );
          allocatedDiscount += item.discountCents;
        }
        let remainder = pricing.discount_cents - allocatedDiscount;
        for (let i = preparedRegs.length - 1; i >= 0 && remainder > 0; i -= 1) {
          const room = preparedRegs[i].unitPrice - preparedRegs[i].discountCents;
          const extra = Math.min(room, remainder);
          preparedRegs[i].discountCents += extra;
          remainder -= extra;
        }
        for (const item of preparedRegs) {
          item.amountPaidCents = item.unitPrice - item.discountCents;
        }
      }

      const initialStatus = pricing.final_price_cents === 0 ? 'confirmed' : 'pending_payment';
      if (initialStatus === 'confirmed' && promoCode) {
        const ok = incrementPromoUsage(promoCode);
        if (!ok) {
          throw new AppError(400, `Le code promo "${promoCode}" n'est plus disponible.`);
        }
      }

      const insertReg = db.prepare(
        `INSERT INTO event_registrations
           (event_id, user_id, minor_id, participant_name, ticket_code, qr_payload, amount_paid_cents, discount_cents, promo_code, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const item of preparedRegs) {
        const info = insertReg.run(
          eventRow.id,
          req.user ? req.user.id : null,
          item.minorId,
          item.participantName,
          item.ticketCode,
          item.qrPayload,
          item.amountPaidCents,
          item.discountCents,
          promoCode,
          initialStatus
        );
        createdRegs.push(
          db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(info.lastInsertRowid)
        );
      }
    });

    tx();

    const totalAmountCents = pricing.net_price_cents;
    const stripeFeeCents = pricing.stripe_fee_cents;
    const finalChargeCents = pricing.final_price_cents;

    const regsWithQr = await Promise.all(
      createdRegs.map(async (r) => ({
        ...r,
        qr_data_url: await QRCode.toDataURL(r.qr_payload),
      }))
    );

    if (finalChargeCents === 0) {
      if (req.user?.email) {
        const codes = regsWithQr.map((r) => escapeHtml(r.ticket_code)).join(', ');
        await sendTransactionalEmail({
          to: req.user.email,
          subject: `Billet confirmé - ${eventRow.title}`,
          templateCode: 'event_ticket',
          html: renderAmpEmailHtml({
            eyebrow: 'Billetterie Stages & Événements',
            title: 'Votre inscription est confirmée',
            bodyHtml: `<p>Bonjour <strong>${escapeHtml(req.user.first_name || '')}</strong>,</p>
<p>Votre inscription gratuite à <strong>${escapeHtml(eventRow.title)}</strong> est confirmée.</p>
${renderEmailNoticeBox({
  tone: 'neutral',
  bodyHtml: `<strong>Code(s) billet :</strong> <span style="font-family:monospace;font-weight:700;color:#0284C7;">${codes}</span>`,
})}`,
            ctaLabel: 'Afficher mon billet QR',
            ctaUrl: '/espace-membre',
          }),
        });
      }
      return res.status(201).json({
        mode: 'free',
        base_total_cents: subtotalBeforePromo,
        discount_cents: pricing.discount_cents,
        promo_code: promoCode,
        total_cents: 0,
        stripe_fee_cents: 0,
        final_cents: 0,
        registrations: regsWithQr,
      });
    }

    const checkout = await createCheckoutSession({
      type: 'event',
      entityId: createdRegs[0].id,
      title: `Événement AMP - ${eventRow.title}`,
      description: `${createdRegs.length} billet(s) - ${eventRow.location}`,
      amountCents: finalChargeCents,
      customerEmail: req.user?.email || req.body?.participant_email || undefined,
      successPath: `/espace-membre?payment=success&event_id=${eventRow.id}`,
      cancelPath: `/evenements?payment=cancelled&event_id=${eventRow.id}`,
    });

    const updateSess = db.prepare(
      'UPDATE event_registrations SET stripe_session_id = ? WHERE id = ?'
    );
    for (const r of createdRegs) {
      updateSess.run(checkout.sessionId, r.id);
    }

    res.status(201).json({
      ...checkout,
      base_total_cents: subtotalBeforePromo,
      discount_cents: pricing.discount_cents,
      promo_code: promoCode,
      total_cents: totalAmountCents,
      stripe_fee_cents: stripeFeeCents,
      final_cents: finalChargeCents,
      registrations: regsWithQr.map((r) => ({ ...r, stripe_session_id: checkout.sessionId })),
    });
  })
);

const handleCheckin = asyncHandler(async (req, res) => {
  const ticketCode = String(req.body?.ticket_code || '').trim().toUpperCase();
  if (!ticketCode) {
    throw new AppError(400, 'Code de confirmation requis.');
  }

  const db = getDb();
  const reg = db
    .prepare(
      `SELECT r.*, e.title AS event_title, e.start_date, e.location
       FROM event_registrations r
       JOIN events e ON e.id = r.event_id
       WHERE UPPER(r.ticket_code) = ?`
    )
    .get(ticketCode);

  if (!reg) {
    throw new AppError(404, 'Confirmation d’inscription introuvable.');
  }
  if (req.params.id && Number(req.params.id) !== reg.event_id) {
    throw new AppError(400, 'Ce code ne correspond pas à cet événement.');
  }
  if (reg.status !== 'confirmed') {
    throw new AppError(409, `Inscription non confirmée (statut : ${reg.status}).`);
  }
  if (reg.checked_in_at) {
    return res.json({
      alreadyCheckedIn: true,
      registration: reg,
    });
  }

  db.prepare(
    "UPDATE event_registrations SET checked_in_at = datetime('now') WHERE id = ?"
  ).run(reg.id);

  const updated = db
    .prepare(
      `SELECT r.*, e.title AS event_title, e.start_date, e.location
       FROM event_registrations r
       JOIN events e ON e.id = r.event_id
       WHERE r.id = ?`
    )
    .get(reg.id);

  res.json({
    alreadyCheckedIn: false,
    registration: updated,
  });
});

eventsRouter.post(
  '/checkin',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  handleCheckin
);

eventsRouter.post(
  '/:id/checkin',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  handleCheckin
);

eventsRouter.patch(
  '/:id/registrations/:regId/checkin',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const eventId = Number(req.params.id);
    const regId = Number(req.params.regId);
    const checkedIn = req.body?.checked_in !== false;
    const db = getDb();

    const reg = db
      .prepare(
        `SELECT r.*, e.title AS event_title, e.start_date, e.location
         FROM event_registrations r
         JOIN events e ON e.id = r.event_id
         WHERE r.id = ? AND r.event_id = ?`
      )
      .get(regId, eventId);

    if (!reg) {
      throw new AppError(404, 'Inscription introuvable pour cet événement.');
    }
    if (checkedIn && reg.status !== 'confirmed') {
      throw new AppError(409, `Impossible de pointer une inscription non confirmée (statut : ${reg.status}).`);
    }

    if (checkedIn) {
      db.prepare(
        "UPDATE event_registrations SET checked_in_at = COALESCE(checked_in_at, datetime('now')) WHERE id = ?"
      ).run(regId);
    } else {
      db.prepare('UPDATE event_registrations SET checked_in_at = NULL WHERE id = ?').run(regId);
    }

    const updated = db
      .prepare(
        `SELECT r.id, r.event_id, r.user_id, r.participant_name, r.ticket_code, r.status,
                r.amount_paid_cents, r.discount_cents, r.promo_code, r.checked_in_at, r.created_at,
                u.email AS user_email
         FROM event_registrations r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.id = ?`
      )
      .get(regId);

    res.json({ registration: updated });
  })
);

ticketsRouter.get(
  '/mine',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT r.*,
                e.slug AS event_slug,
                e.title AS event_title,
                e.event_type,
                e.start_date,
                e.end_date,
                e.location
         FROM event_registrations r
         JOIN events e ON e.id = r.event_id
         WHERE r.user_id = ?
           AND r.status = 'confirmed'
         ORDER BY r.created_at DESC, r.id DESC`
      )
      .all(req.user.id);

    const tickets = await Promise.all(
      rows.map(async (row) => ({
        ...row,
        qr_data_url: await QRCode.toDataURL(row.qr_payload),
      }))
    );

    res.json({ tickets });
  })
);

eventsRouter.delete(
  '/:id/register',
  authenticate,
  asyncHandler(async (req, res) => {
    const eventId = Number(req.params.id);
    const db = getDb();
    const result = db
      .prepare(
        `UPDATE event_registrations
         SET status = 'cancelled'
         WHERE event_id = ?
           AND amount_paid_cents = 0
           AND status IN ('confirmed', 'pending_payment')
           AND (
             user_id = ?
             OR minor_id IN (SELECT id FROM minors WHERE parent_user_id = ?)
           )`
      )
      .run(eventId, req.user.id, req.user.id);

    if (result.changes === 0) {
      throw new AppError(404, 'Aucune inscription gratuite annulable trouvée.');
    }

    res.json({ cancelled: true, count: result.changes });
  })
);
