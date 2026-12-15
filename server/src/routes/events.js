import { Router } from 'express';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { getDb, getSetting } from '../db.js';
import { authenticate, optionalAuth, requireRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { createCheckoutSession } from '../lib/stripe.js';
import { sendTransactionalEmail } from '../lib/brevo.js';

export const eventsRouter = Router();
export const ticketsRouter = Router();

eventsRouter.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const isStaff = req.user && ['super_admin', 'secretaire'].includes(req.user.role);
  const showAll = isStaff && (req.query.all === '1' || req.query.all === 'true');

  const rows = db
    .prepare(
      `SELECT e.*,
              (SELECT COUNT(*) FROM event_registrations r
               WHERE r.event_id = e.id AND r.status = 'confirmed') AS confirmed_count,
              (SELECT COUNT(*) FROM event_registrations r
               WHERE r.event_id = e.id AND r.status IN ('confirmed', 'pending_payment')) AS reserved_count
       FROM events e
       ${showAll ? '' : 'WHERE e.active = 1'}
       ORDER BY e.start_date ASC`
    )
    .all()
    .map((e) => ({
      ...e,
      spots_remaining: Math.max(0, e.capacity - e.reserved_count),
    }));

  res.json({ events: rows });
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
      event: {
        ...event,
        spots_remaining: Math.max(0, event.capacity - event.reserved_count),
      },
    });
  })
);

eventsRouter.post(
  '/:id/register',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const eventId = Number(req.params.id);
    const db = getDb();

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
    let totalAmountCents = 0;
    let eventRow = null;

    const tx = db.transaction(() => {
      eventRow = db
        .prepare('SELECT * FROM events WHERE id = ? AND active = 1')
        .get(eventId);
      if (!eventRow) {
        throw new AppError(404, 'Événement introuvable ou inactif.');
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
               WHERE event_id = ? AND user_id = ? AND status IN ('confirmed', 'pending_payment')`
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

      const insertReg = db.prepare(
        `INSERT INTO event_registrations
           (event_id, user_id, minor_id, participant_name, ticket_code, qr_payload, amount_paid_cents, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );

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

        totalAmountCents += unitPrice;

        const info = insertReg.run(
          eventRow.id,
          req.user ? req.user.id : null,
          minorId,
          participantName,
          ticketCode,
          qrPayload,
          unitPrice,
          'pending_payment'
        );

        createdRegs.push(
          db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(info.lastInsertRowid)
        );
      }

      if (totalAmountCents === 0) {
        const confirmStmt = db.prepare(
          "UPDATE event_registrations SET status = 'confirmed' WHERE id = ?"
        );
        for (const r of createdRegs) {
          confirmStmt.run(r.id);
        }
        createdRegs = createdRegs.map((r) => ({ ...r, status: 'confirmed' }));
      }
    });

    tx();

    const stripePassFees = getSetting('stripe_pass_fees', '0') === '1';
    const stripeFeeCents =
      stripePassFees && totalAmountCents > 0
        ? Math.round(totalAmountCents * 0.015) + 25
        : 0;
    const finalChargeCents = totalAmountCents + stripeFeeCents;

    const regsWithQr = await Promise.all(
      createdRegs.map(async (r) => ({
        ...r,
        qr_data_url: await QRCode.toDataURL(r.qr_payload),
      }))
    );

    if (finalChargeCents === 0) {
      if (req.user?.email) {
        await sendTransactionalEmail({
          to: req.user.email,
          subject: `Billet confirmé - ${eventRow.title}`,
          templateCode: 'event_ticket',
          html: `<p>Votre inscription gratuite à <strong>${eventRow.title}</strong> est confirmée. Code billet : ${regsWithQr
            .map((r) => r.ticket_code)
            .join(', ')}.</p>`,
        });
      }
      return res.status(201).json({
        mode: 'free',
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
    throw new AppError(400, 'Code billet requis.');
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
    throw new AppError(404, 'Billet QR introuvable.');
  }
  if (req.params.id && Number(req.params.id) !== reg.event_id) {
    throw new AppError(400, 'Ce billet ne correspond pas à cet événement.');
  }
  if (reg.status !== 'confirmed') {
    throw new AppError(409, `Billet non valide (statut : ${reg.status}).`);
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
  requireRole('super_admin', 'secretaire', 'encadrant'),
  handleCheckin
);

eventsRouter.post(
  '/:id/checkin',
  authenticate,
  requireRole('super_admin', 'secretaire', 'encadrant'),
  handleCheckin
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
