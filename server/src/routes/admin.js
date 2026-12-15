import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from '../config.js';
import { getDb, getSetting, setSetting } from '../db.js';
import { authenticate, requireRole, ROLES, sanitizeUser } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { sendTransactionalEmail, syncContactsToBrevo } from '../lib/brevo.js';
import { formatMembershipRow } from './memberships.js';

const router = Router();

router.use(authenticate);

const ALLOWED_AGE_CATEGORIES = ['10-14', '15+', 'all'];
const ALLOWED_COURSE_LEVELS = ['debutant', 'avance', 'tous'];

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/**
 * Validate and normalize an optional course schedule JSON array or string.
 */
function normalizeScheduleJson(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return '[]';
  }
  if (Array.isArray(raw)) {
    return JSON.stringify(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '[]';
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new AppError(400, 'schedule_json invalide (JSON attendu).');
    }
    if (!Array.isArray(parsed)) {
      throw new AppError(400, 'schedule_json doit être un tableau JSON.');
    }
    return JSON.stringify(parsed);
  }
  throw new AppError(400, 'schedule_json doit être un tableau ou une chaîne JSON valide.');
}

/**
 * Parse an optional date/timestamp string for promo validity bounds.
 */
function parseOptionalPromoDate(raw, fieldLabel) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  const value = String(raw).trim();
  if (Number.isNaN(new Date(value).getTime())) {
    throw new AppError(400, `Date ${fieldLabel} invalide.`);
  }
  return value;
}

function validatePromoDateRange(validFrom, expiresAt) {
  if (validFrom && expiresAt && new Date(validFrom).getTime() > new Date(expiresAt).getTime()) {
    throw new AppError(
      400,
      'La date de début (valid_from) doit être antérieure à la date d’expiration (expires_at).'
    );
  }
}

router.get(
  '/stats',
  requireRole('super_admin', 'secretaire', 'tresoriere', 'encadrant'),
  (_req, res) => {
    const db = getDb();

    const totalUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    const activeMemberships = db
      .prepare("SELECT COUNT(*) AS c FROM memberships WHERE status = 'active'")
      .get().c;
    const pendingDossiers = db
      .prepare(
        "SELECT COUNT(*) AS c FROM memberships WHERE status IN ('draft', 'pending_docs', 'pending_payment')"
      )
      .get().c;

    const membershipsRevenue = db
      .prepare(
        "SELECT COALESCE(SUM(final_price_cents), 0) AS s FROM memberships WHERE status = 'active'"
      )
      .get().s;
    const ordersRevenue = db
      .prepare(
        "SELECT COALESCE(SUM(final_cents), 0) AS s FROM orders WHERE status IN ('paid', 'ready_pickup', 'picked_up')"
      )
      .get().s;
    const eventsRevenue = db
      .prepare(
        "SELECT COALESCE(SUM(amount_paid_cents), 0) AS s FROM event_registrations WHERE status = 'confirmed'"
      )
      .get().s;

    const upcomingSessionsCount = db
      .prepare("SELECT COUNT(*) AS c FROM planning_sessions WHERE session_date >= date('now')")
      .get().c;
    const activeEventsCount = db
      .prepare('SELECT COUNT(*) AS c FROM events WHERE active = 1')
      .get().c;
    const lowStockVariantsCount = db
      .prepare('SELECT COUNT(*) AS c FROM product_variants WHERE stock <= 5')
      .get().c;

    const byGroup = db
      .prepare(
        `SELECT cg.id, cg.slug, cg.name,
                COUNT(CASE WHEN m.status = 'active' THEN 1 END) AS active_count,
                COUNT(CASE WHEN m.status IN ('pending_docs', 'pending_payment') THEN 1 END) AS pending_count
         FROM course_groups cg
         LEFT JOIN memberships m ON m.group_id = cg.id
         GROUP BY cg.id
         ORDER BY cg.id ASC`
      )
      .all();

    res.json({
      total_users: totalUsers,
      active_memberships: activeMemberships,
      pending_dossiers: pendingDossiers,
      revenue: {
        memberships_cents: membershipsRevenue,
        orders_cents: ordersRevenue,
        events_cents: eventsRevenue,
        total_cents: membershipsRevenue + ordersRevenue + eventsRevenue,
      },
      upcoming_sessions_count: upcomingSessionsCount,
      active_events_count: activeEventsCount,
      low_stock_variants_count: lowStockVariantsCount,
      memberships_by_group: byGroup,
      settings: {
        stripe_pass_fees: getSetting('stripe_pass_fees', '0') === '1',
        current_season: getSetting('current_season', '2026-2027'),
      },
    });
  }
);

router.get(
  '/members',
  requireRole('super_admin', 'secretaire', 'tresoriere'),
  (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.role,
                u.totp_enabled, u.brevo_synced_at, u.created_at,
                (SELECT COUNT(*) FROM minors mi WHERE mi.parent_user_id = u.id) AS minors_count,
                (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id AND m.status = 'active') AS active_memberships_count,
                (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id) AS total_memberships_count
         FROM users u
         ORDER BY u.created_at DESC, u.id DESC`
      )
      .all()
      .map((u) => ({
        ...u,
        totp_enabled: Boolean(u.totp_enabled),
      }));

    res.json({ members: rows });
  }
);

router.put(
  '/members/:id/role',
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    const newRole = String(req.body?.role || '').trim();

    if (!ROLES.includes(newRole)) {
      throw new AppError(400, `Rôle invalide. Valeurs autorisées : ${ROLES.join(', ')}.`);
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!user) {
      throw new AppError(404, 'Utilisateur introuvable.');
    }

    if (user.role === 'super_admin' && newRole !== 'super_admin') {
      const superAdmins = db
        .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'super_admin'")
        .get().c;
      if (superAdmins <= 1) {
        throw new AppError(409, 'Impossible de rétrograder le dernier Super Admin.');
      }
    }

    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(newRole, targetId);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);

    res.json({ member: sanitizeUser(updated) });
  })
);

router.get(
  '/dossiers',
  requireRole('super_admin', 'secretaire'),
  (req, res) => {
    const db = getDb();
    const statusFilter = req.query?.status ? String(req.query.status).trim() : null;

    const rows = db
      .prepare(
        `SELECT m.*,
                u.email AS user_email, u.first_name AS user_first_name, u.last_name AS user_last_name, u.phone AS user_phone,
                mi.first_name AS minor_first_name, mi.last_name AS minor_last_name, mi.birth_date AS minor_birth_date,
                cg.name AS group_name, cg.slug AS group_slug
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN course_groups cg ON cg.id = m.group_id
         LEFT JOIN minors mi ON mi.id = m.minor_id
         ${statusFilter ? 'WHERE m.status = ?' : ''}
         ORDER BY m.created_at DESC, m.id DESC`
      )
      .all(...(statusFilter ? [statusFilter] : []));

    if (!rows.length) {
      return res.json({ dossiers: [] });
    }

    const ids = rows.map((r) => r.id);
    const docs = db
      .prepare(
        `SELECT id, membership_id, user_id, doc_type, original_name, status, review_note, reviewed_by, reviewed_at, created_at
         FROM documents
         WHERE membership_id IN (${ids.map(() => '?').join(',')})
         ORDER BY id ASC`
      )
      .all(...ids);

    const docsMap = new Map();
    for (const d of docs) {
      if (!docsMap.has(d.membership_id)) docsMap.set(d.membership_id, []);
      docsMap.get(d.membership_id).push({
        ...d,
        file_url: `/api/documents/${d.id}/file`,
      });
    }

    return res.json({
      dossiers: rows.map((r) => ({
        ...formatMembershipRow(r),
        documents: docsMap.get(r.id) || [],
      })),
    });
  }
);

router.put(
  '/dossiers/:id/review',
  requireRole('super_admin', 'secretaire'),
  asyncHandler(async (req, res) => {
    const membershipId = Number(req.params.id);
    const documentId = req.body?.document_id ? Number(req.body.document_id) : null;
    const status = String(req.body?.status || '').trim();
    const reviewNote = req.body?.review_note ? String(req.body.review_note).trim() : null;

    const db = getDb();
    const membership = db
      .prepare(
        `SELECT m.*, u.email, u.first_name, cg.name AS group_name
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN course_groups cg ON cg.id = m.group_id
         WHERE m.id = ?`
      )
      .get(membershipId);

    if (!membership) {
      throw new AppError(404, 'Dossier d’adhésion introuvable.');
    }

    if (documentId) {
      if (!['approved', 'rejected', 'pending'].includes(status)) {
        throw new AppError(400, "Statut de pièce invalide ('approved' ou 'rejected').");
      }
      const doc = db
        .prepare('SELECT * FROM documents WHERE id = ? AND membership_id = ?')
        .get(documentId, membershipId);
      if (!doc) {
        throw new AppError(404, 'Pièce justificative introuvable pour ce dossier.');
      }

      db.prepare(
        `UPDATE documents
         SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(status, reviewNote, req.user.id, documentId);

      // Automatically evaluate dossier completeness
      const allDocs = db
        .prepare('SELECT doc_type, status FROM documents WHERE membership_id = ?')
        .all(membershipId);
      const requiredTypes = ['reglement', 'droit_image', 'rc', 'medical', 'photo'];
      const approvedTypes = new Set(
        allDocs.filter((d) => d.status === 'approved').map((d) => d.doc_type)
      );
      const hasAllRequired = requiredTypes.every((t) => approvedTypes.has(t));

      if (status === 'rejected' && membership.status === 'pending_payment') {
        db.prepare("UPDATE memberships SET status = 'pending_docs' WHERE id = ?").run(membershipId);
      } else if (hasAllRequired && membership.status === 'pending_docs') {
        const nextStatus =
          membership.paid_at || membership.final_price_cents === 0 ? 'active' : 'pending_payment';
        db.prepare('UPDATE memberships SET status = ? WHERE id = ?').run(nextStatus, membershipId);
      }
    } else {
      let nextStatus = status;
      if (status === 'approved') {
        nextStatus =
          membership.paid_at || membership.final_price_cents === 0 ? 'active' : 'pending_payment';
        db.prepare(
          `UPDATE documents
           SET status = 'approved', reviewed_by = ?, reviewed_at = datetime('now')
           WHERE membership_id = ? AND status = 'pending'`
        ).run(req.user.id, membershipId);
      } else if (!['pending_docs', 'pending_payment', 'active', 'rejected'].includes(status)) {
        throw new AppError(400, 'Statut de validation de dossier invalide.');
      }

      db.prepare(
        `UPDATE memberships
         SET status = ?,
             paid_at = CASE WHEN ? = 'active' AND paid_at IS NULL THEN datetime('now') ELSE paid_at END
         WHERE id = ?`
      ).run(nextStatus, nextStatus, membershipId);
    }

    const updatedMembership = db
      .prepare('SELECT * FROM memberships WHERE id = ?')
      .get(membershipId);
    const updatedDocs = db
      .prepare(
        `SELECT id, membership_id, user_id, doc_type, original_name, status, review_note, reviewed_by, reviewed_at, created_at
         FROM documents WHERE membership_id = ? ORDER BY id ASC`
      )
      .all(membershipId);

    await sendTransactionalEmail({
      to: membership.email,
      subject: `Mise à jour de votre dossier AMP - ${membership.group_name}`,
      templateCode: 'dossier_review',
      html: `<p>Bonjour ${membership.first_name},</p><p>Votre dossier pour <strong>${
        membership.group_name
      }</strong> a été mis à jour (statut : <strong>${updatedMembership.status}</strong>)${
        reviewNote ? ` - Note : ${reviewNote}` : ''
      }.</p>`,
    });

    res.json({
      dossier: {
        ...formatMembershipRow(updatedMembership),
        documents: updatedDocs.map((d) => ({ ...d, file_url: `/api/documents/${d.id}/file` })),
      },
    });
  })
);

router.post(
  '/events',
  requireRole('super_admin', 'secretaire'),
  asyncHandler(async (req, res) => {
    const title = String(req.body?.title || '').trim();
    const eventType = String(req.body?.event_type || 'stage').trim();
    const startDate = String(req.body?.start_date || '').trim();
    const endDate = req.body?.end_date ? String(req.body.end_date).trim() : startDate;
    const location = String(req.body?.location || '').trim();
    const description = req.body?.description ? String(req.body.description).trim() : null;
    const capacity = Number(req.body?.capacity ?? 30);
    const priceMemberCents = Number(req.body?.price_member_cents ?? 0);
    const priceNonMemberCents = Number(req.body?.price_non_member_cents ?? 0);
    const familyDiscountPercent = Number(req.body?.family_discount_percent ?? 0);
    const requiresAuthorization = req.body?.requires_authorization ? 1 : 0;
    const imageUrl =
      req.body?.image_url !== undefined && req.body?.image_url !== null
        ? String(req.body.image_url).trim() || null
        : null;

    if (!title || !startDate || !location) {
      throw new AppError(400, 'Titre, date de début et lieu sont obligatoires.');
    }
    if (!['stage', 'interclub', 'voyage', 'ag', 'autre'].includes(eventType)) {
      throw new AppError(400, 'Type d’événement invalide.');
    }

    const baseSlug = slugify(req.body?.slug || title);
    const db = getDb();
    let slug = baseSlug || `event-${Date.now()}`;
    if (db.prepare('SELECT id FROM events WHERE slug = ?').get(slug)) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const info = db
      .prepare(
        `INSERT INTO events
           (slug, title, event_type, description, image_url, start_date, end_date, location, capacity,
            price_member_cents, price_non_member_cents, family_discount_percent, requires_authorization, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        slug,
        title,
        eventType,
        description,
        imageUrl,
        startDate,
        endDate,
        location,
        Math.max(1, capacity),
        Math.max(0, priceMemberCents),
        Math.max(0, priceNonMemberCents),
        Math.min(100, Math.max(0, familyDiscountPercent)),
        requiresAuthorization
      );

    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ event });
  })
);

router.put(
  '/events/:id',
  requireRole('super_admin', 'secretaire'),
  asyncHandler(async (req, res) => {
    const eventId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    if (!existing) {
      throw new AppError(404, 'Événement introuvable.');
    }

    const fields = {
      title: req.body?.title !== undefined ? String(req.body.title).trim() : existing.title,
      event_type:
        req.body?.event_type !== undefined
          ? String(req.body.event_type).trim()
          : existing.event_type,
      description:
        req.body?.description !== undefined ? req.body.description : existing.description,
      image_url:
        req.body?.image_url !== undefined
          ? req.body.image_url !== null
            ? String(req.body.image_url).trim() || null
            : null
          : existing.image_url,
      start_date:
        req.body?.start_date !== undefined
          ? String(req.body.start_date).trim()
          : existing.start_date,
      end_date:
        req.body?.end_date !== undefined ? req.body.end_date : existing.end_date,
      location:
        req.body?.location !== undefined ? String(req.body.location).trim() : existing.location,
      capacity:
        req.body?.capacity !== undefined ? Number(req.body.capacity) : existing.capacity,
      price_member_cents:
        req.body?.price_member_cents !== undefined
          ? Number(req.body.price_member_cents)
          : existing.price_member_cents,
      price_non_member_cents:
        req.body?.price_non_member_cents !== undefined
          ? Number(req.body.price_non_member_cents)
          : existing.price_non_member_cents,
      family_discount_percent:
        req.body?.family_discount_percent !== undefined
          ? Number(req.body.family_discount_percent)
          : existing.family_discount_percent,
      requires_authorization:
        req.body?.requires_authorization !== undefined
          ? req.body.requires_authorization
            ? 1
            : 0
          : existing.requires_authorization,
      active:
        req.body?.active !== undefined ? (req.body.active ? 1 : 0) : existing.active,
    };

    db.prepare(
      `UPDATE events
       SET title = ?, event_type = ?, description = ?, image_url = ?, start_date = ?, end_date = ?,
           location = ?, capacity = ?, price_member_cents = ?, price_non_member_cents = ?,
           family_discount_percent = ?, requires_authorization = ?, active = ?
       WHERE id = ?`
    ).run(
      fields.title,
      fields.event_type,
      fields.description,
      fields.image_url,
      fields.start_date,
      fields.end_date,
      fields.location,
      fields.capacity,
      fields.price_member_cents,
      fields.price_non_member_cents,
      fields.family_discount_percent,
      fields.requires_authorization,
      fields.active,
      eventId
    );

    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    res.json({ event });
  })
);

router.post(
  '/products',
  requireRole('super_admin', 'secretaire', 'tresoriere'),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const category = String(req.body?.category || 'textile').trim();
    const description = req.body?.description ? String(req.body.description).trim() : null;
    const priceCents = Number(req.body?.price_cents);
    const imageUrl = req.body?.image_url ? String(req.body.image_url).trim() : null;
    const variantsInput = Array.isArray(req.body?.variants) ? req.body.variants : [];

    if (!name || !Number.isFinite(priceCents) || priceCents < 0) {
      throw new AppError(400, 'Nom et prix du produit valides sont requis.');
    }
    if (!['textile', 'accessoire'].includes(category)) {
      throw new AppError(400, "Catégorie invalide ('textile' ou 'accessoire').");
    }
    if (variantsInput.length === 0) {
      throw new AppError(400, 'Au moins une variante avec stock est requise.');
    }

    const db = getDb();
    let slug = slugify(req.body?.slug || name) || `produit-${Date.now()}`;
    if (db.prepare('SELECT id FROM products WHERE slug = ?').get(slug)) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    let createdProduct = null;
    const tx = db.transaction(() => {
      const prodInfo = db
        .prepare(
          `INSERT INTO products (slug, name, category, description, price_cents, image_url, active)
           VALUES (?, ?, ?, ?, ?, ?, 1)`
        )
        .run(slug, name, category, description, Math.round(priceCents), imageUrl);

      const productId = prodInfo.lastInsertRowid;
      const insertVar = db.prepare(
        `INSERT INTO product_variants (product_id, label, sku, stock)
         VALUES (?, ?, ?, ?)`
      );

      for (const v of variantsInput) {
        const label = String(v?.label || '').trim();
        const sku = String(
          v?.sku || `AMP-${productId}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
        ).trim();
        const stock = Math.max(0, Math.round(Number(v?.stock ?? 0)));
        if (!label) {
          throw new AppError(400, 'Chaque variante doit avoir un libellé.');
        }
        insertVar.run(productId, label, sku, stock);
      }

      const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      const vars = db
        .prepare('SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC')
        .all(productId);
      createdProduct = { ...prod, variants: vars };
    });

    tx();
    res.status(201).json({ product: createdProduct });
  })
);

router.put(
  '/products/:id',
  requireRole('super_admin', 'secretaire', 'tresoriere'),
  asyncHandler(async (req, res) => {
    const productId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    if (!existing) {
      throw new AppError(404, 'Produit introuvable.');
    }

    const tx = db.transaction(() => {
      const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
      const description =
        req.body?.description !== undefined ? req.body.description : existing.description;
      const priceCents =
        req.body?.price_cents !== undefined
          ? Math.max(0, Math.round(Number(req.body.price_cents)))
          : existing.price_cents;
      const imageUrl =
        req.body?.image_url !== undefined
          ? req.body.image_url !== null
            ? String(req.body.image_url).trim() || null
            : null
          : existing.image_url;
      const active =
        req.body?.active !== undefined ? (req.body.active ? 1 : 0) : existing.active;

      db.prepare(
        'UPDATE products SET name = ?, description = ?, price_cents = ?, image_url = ?, active = ? WHERE id = ?'
      ).run(name, description, priceCents, imageUrl, active, productId);

      if (Array.isArray(req.body?.variants)) {
        for (const v of req.body.variants) {
          if (v.id) {
            const stock = Math.max(0, Math.round(Number(v.stock ?? 0)));
            db.prepare(
              'UPDATE product_variants SET stock = ?, label = COALESCE(?, label) WHERE id = ? AND product_id = ?'
            ).run(stock, v.label || null, Number(v.id), productId);
          }
        }
      }
    });

    tx();

    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    const variants = db
      .prepare('SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC')
      .all(productId);
    res.json({ product: { ...updated, variants } });
  })
);

router.get(
  '/orders',
  requireRole('super_admin', 'secretaire', 'tresoriere'),
  (_req, res) => {
    const db = getDb();
    const orders = db
      .prepare(
        `SELECT o.*, u.email AS user_email, u.first_name AS user_first_name, u.last_name AS user_last_name
         FROM orders o
         JOIN users u ON u.id = o.user_id
         ORDER BY o.created_at DESC, o.id DESC`
      )
      .all();

    if (!orders.length) {
      return res.json({ orders: [] });
    }

    const ids = orders.map((o) => o.id);
    const items = db
      .prepare(
        `SELECT oi.*, p.name AS product_name, pv.label AS variant_label, pv.sku
         FROM order_items oi
         JOIN products p ON p.id = oi.product_id
         JOIN product_variants pv ON pv.id = oi.variant_id
         WHERE oi.order_id IN (${ids.map(() => '?').join(',')})`
      )
      .all(...ids);

    const map = new Map();
    for (const item of items) {
      if (!map.has(item.order_id)) map.set(item.order_id, []);
      map.get(item.order_id).push(item);
    }

    return res.json({
      orders: orders.map((o) => ({ ...o, items: map.get(o.id) || [] })),
    });
  }
);

router.put(
  '/orders/:id/status',
  requireRole('super_admin', 'secretaire', 'tresoriere'),
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    const nextStatus = String(req.body?.status || '').trim();
    if (!['pending_payment', 'paid', 'ready_pickup', 'picked_up', 'cancelled'].includes(nextStatus)) {
      throw new AppError(400, 'Statut de commande invalide.');
    }

    const db = getDb();
    let order = null;

    const tx = db.transaction(() => {
      order = db
        .prepare(
          `SELECT o.*, u.email, u.first_name
           FROM orders o
           JOIN users u ON u.id = o.user_id
           WHERE o.id = ?`
        )
        .get(orderId);
      if (!order) {
        throw new AppError(404, 'Commande introuvable.');
      }

      if (nextStatus === 'cancelled' && order.status !== 'cancelled') {
        const items = db
          .prepare('SELECT variant_id, quantity FROM order_items WHERE order_id = ?')
          .all(orderId);
        const restoreStmt = db.prepare(
          'UPDATE product_variants SET stock = stock + ? WHERE id = ?'
        );
        for (const item of items) {
          restoreStmt.run(item.quantity, item.variant_id);
        }
      }

      db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(nextStatus, orderId);
    });

    tx();

    if (nextStatus === 'ready_pickup' && order?.email) {
      await sendTransactionalEmail({
        to: order.email,
        subject: `Commande #${orderId} prête pour retrait - Montpellier Parkour`,
        templateCode: 'order_ready',
        html: `<p>Bonjour ${order.first_name},</p><p>Votre commande #${orderId} est prête ! Vous pouvez la retirer au prochain cours (${order.pickup_note || 'voir encadrant'}).</p>`,
      });
    }

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    res.json({ order: updated });
  })
);

router.get(
  '/promos',
  requireRole('super_admin', 'tresoriere'),
  (_req, res) => {
    const db = getDb();
    const promos = db.prepare('SELECT * FROM promo_codes ORDER BY id DESC').all();
    res.json({ promos });
  }
);

router.post(
  '/promos',
  requireRole('super_admin', 'tresoriere'),
  asyncHandler(async (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const kind = String(req.body?.kind || 'promo').trim();
    const discountType = String(req.body?.discount_type || 'fixed').trim();
    const discountValue = Math.round(Number(req.body?.discount_value));
    const maxUses =
      req.body?.max_uses !== undefined && req.body?.max_uses !== null && req.body?.max_uses !== ''
        ? Number(req.body.max_uses)
        : null;
    const validFrom = parseOptionalPromoDate(req.body?.valid_from, 'valid_from');
    const expiresAt = parseOptionalPromoDate(req.body?.expires_at, 'expires_at');
    const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : 1;

    if (!code) {
      throw new AppError(400, 'Code promotionnel obligatoire.');
    }
    if (!['pass_sport', 'coup_de_pouce', 'promo'].includes(kind)) {
      throw new AppError(400, 'Type de code invalide.');
    }
    if (!['fixed', 'percent'].includes(discountType)) {
      throw new AppError(400, "discount_type doit être 'fixed' ou 'percent'.");
    }
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      throw new AppError(400, 'Valeur de réduction invalide.');
    }
    if (discountType === 'percent' && discountValue > 100) {
      throw new AppError(400, 'Une réduction en pourcentage ne peut dépasser 100 %.');
    }
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) {
      throw new AppError(400, 'Le nombre maximal d’utilisations (max_uses) doit être un entier positif.');
    }
    validatePromoDateRange(validFrom, expiresAt);

    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO promo_codes (code, kind, discount_type, discount_value, max_uses, active, valid_from, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(code, kind, discountType, discountValue, maxUses, active, validFrom, expiresAt);

    const promo = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ promo });
  })
);

router.put(
  '/promos/:id',
  requireRole('super_admin', 'tresoriere'),
  asyncHandler(async (req, res) => {
    const promoId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(promoId);
    if (!existing) {
      throw new AppError(404, 'Code promo introuvable.');
    }

    const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : existing.active;
    const maxUses =
      req.body?.max_uses !== undefined
        ? req.body.max_uses === null || req.body.max_uses === ''
          ? null
          : Number(req.body.max_uses)
        : existing.max_uses;
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) {
      throw new AppError(400, 'Le nombre maximal d’utilisations (max_uses) doit être un entier positif.');
    }

    const validFrom =
      req.body?.valid_from !== undefined
        ? parseOptionalPromoDate(req.body.valid_from, 'valid_from')
        : existing.valid_from;
    const expiresAt =
      req.body?.expires_at !== undefined
        ? parseOptionalPromoDate(req.body.expires_at, 'expires_at')
        : existing.expires_at;
    validatePromoDateRange(validFrom, expiresAt);

    db.prepare(
      'UPDATE promo_codes SET active = ?, max_uses = ?, valid_from = ?, expires_at = ? WHERE id = ?'
    ).run(active, maxUses, validFrom, expiresAt, promoId);
    const promo = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(promoId);
    res.json({ promo });
  })
);

router.delete(
  '/promos/:id',
  requireRole('super_admin', 'tresoriere'),
  asyncHandler(async (req, res) => {
    const promoId = Number(req.params.id);
    if (!Number.isInteger(promoId) || promoId <= 0) {
      throw new AppError(400, 'Identifiant de code promo invalide.');
    }
    const db = getDb();
    const resDel = db.prepare('DELETE FROM promo_codes WHERE id = ?').run(promoId);
    if (resDel.changes === 0) {
      throw new AppError(404, 'Code promo introuvable.');
    }
    res.json({ ok: true });
  })
);

router.get(
  '/settings',
  requireRole('super_admin', 'tresoriere'),
  (_req, res) => {
    res.json({
      settings: {
        stripe_pass_fees: getSetting('stripe_pass_fees', '0') === '1',
        current_season: getSetting('current_season', '2026-2027'),
      },
    });
  }
);

router.put(
  '/settings',
  requireRole('super_admin', 'tresoriere'),
  (req, res) => {
    if (req.body?.stripe_pass_fees !== undefined) {
      const enabled =
        req.body.stripe_pass_fees === true ||
        req.body.stripe_pass_fees === '1' ||
        req.body.stripe_pass_fees === 1;
      setSetting('stripe_pass_fees', enabled ? '1' : '0');
    }
    if (req.body?.current_season) {
      setSetting('current_season', String(req.body.current_season).trim());
    }

    res.json({
      settings: {
        stripe_pass_fees: getSetting('stripe_pass_fees', '0') === '1',
        current_season: getSetting('current_season', '2026-2027'),
      },
    });
  }
);

router.get(
  '/course-groups',
  requireRole('super_admin', 'secretaire', 'tresoriere'),
  (_req, res) => {
    const db = getDb();
    const groups = db
      .prepare('SELECT id, slug, name, age_category, level, annual_price_cents, schedule_json, description FROM course_groups ORDER BY id ASC')
      .all();
    res.json({ course_groups: groups });
  }
);

router.post(
  '/course-groups',
  requireRole('super_admin', 'tresoriere', 'secretaire'),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      throw new AppError(400, 'Le nom du groupe de cours est obligatoire.');
    }

    const ageCategory =
      req.body?.age_category !== undefined && req.body?.age_category !== null
        ? String(req.body.age_category).trim()
        : 'all';
    if (!ALLOWED_AGE_CATEGORIES.includes(ageCategory)) {
      throw new AppError(
        400,
        `Catégorie d'âge invalide. Valeurs autorisées : ${ALLOWED_AGE_CATEGORIES.join(', ')}.`
      );
    }

    const level =
      req.body?.level !== undefined && req.body?.level !== null
        ? String(req.body.level).trim()
        : 'tous';
    if (!ALLOWED_COURSE_LEVELS.includes(level)) {
      throw new AppError(
        400,
        `Niveau invalide. Valeurs autorisées : ${ALLOWED_COURSE_LEVELS.join(', ')}.`
      );
    }

    const rawPrice = req.body?.annual_price_cents;
    const parsedPrice =
      rawPrice === undefined || rawPrice === null || rawPrice === '' ? NaN : Number(rawPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      throw new AppError(400, 'Un tarif annuel valide (annual_price_cents >= 0) est requis.');
    }
    const annualPriceCents = Math.round(parsedPrice);

    const description =
      req.body?.description !== undefined && req.body?.description !== null
        ? String(req.body.description).trim() || null
        : null;
    const scheduleJson = normalizeScheduleJson(req.body?.schedule_json);

    const rawSlug =
      req.body?.slug !== undefined && req.body?.slug !== null
        ? String(req.body.slug).trim()
        : '';
    const baseSlug = slugify(rawSlug || name);
    const db = getDb();
    let slug = baseSlug || `groupe-${Date.now()}`;
    if (db.prepare('SELECT id FROM course_groups WHERE slug = ?').get(slug)) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const info = db
      .prepare(
        `INSERT INTO course_groups (slug, name, age_category, level, annual_price_cents, schedule_json, description)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(slug, name, ageCategory, level, annualPriceCents, scheduleJson, description);

    const created = db
      .prepare(
        'SELECT id, slug, name, age_category, level, annual_price_cents, schedule_json, description FROM course_groups WHERE id = ?'
      )
      .get(info.lastInsertRowid);
    res.status(201).json({ course_group: created });
  })
);

router.put(
  '/course-groups/:id',
  requireRole('super_admin', 'tresoriere', 'secretaire'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'Groupe introuvable.');
    }

    const priceCents =
      req.body?.annual_price_cents !== undefined
        ? Math.max(0, Math.round(Number(req.body.annual_price_cents)))
        : existing.annual_price_cents;
    if (!Number.isFinite(priceCents)) {
      throw new AppError(400, 'Tarif annuel invalide.');
    }

    const description =
      req.body?.description !== undefined ? String(req.body.description) : existing.description;
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const ageCategory =
      req.body?.age_category !== undefined
        ? String(req.body.age_category).trim()
        : existing.age_category;
    if (req.body?.age_category !== undefined && !ALLOWED_AGE_CATEGORIES.includes(ageCategory)) {
      throw new AppError(
        400,
        `Catégorie d'âge invalide. Valeurs autorisées : ${ALLOWED_AGE_CATEGORIES.join(', ')}.`
      );
    }

    const level = req.body?.level !== undefined ? String(req.body.level).trim() : existing.level;
    if (req.body?.level !== undefined && !ALLOWED_COURSE_LEVELS.includes(level)) {
      throw new AppError(
        400,
        `Niveau invalide. Valeurs autorisées : ${ALLOWED_COURSE_LEVELS.join(', ')}.`
      );
    }

    const scheduleJson =
      req.body?.schedule_json !== undefined
        ? normalizeScheduleJson(req.body.schedule_json)
        : existing.schedule_json;

    db.prepare(
      'UPDATE course_groups SET name = ?, age_category = ?, level = ?, annual_price_cents = ?, schedule_json = ?, description = ? WHERE id = ?'
    ).run(name || existing.name, ageCategory, level, priceCents, scheduleJson, description, id);

    const updated = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(id);
    res.json({ course_group: updated });
  })
);

router.delete(
  '/course-groups/:id',
  requireRole('super_admin', 'tresoriere'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Identifiant de groupe invalide.');
    }

    const db = getDb();
    const tx = db.transaction(() => {
      const existing = db.prepare('SELECT id FROM course_groups WHERE id = ?').get(id);
      if (!existing) {
        throw new AppError(404, 'Groupe de cours introuvable.');
      }

      const membershipsCount = db
        .prepare('SELECT COUNT(*) AS c FROM memberships WHERE group_id = ?')
        .get(id).c;
      if (membershipsCount > 0) {
        throw new AppError(
          409,
          `Impossible de supprimer ce groupe de cours : ${membershipsCount} adhésion(s) y sont rattachée(s).`
        );
      }

      db.prepare('DELETE FROM course_groups WHERE id = ?').run(id);
    });

    tx();
    res.json({ ok: true });
  })
);

router.get(
  '/finance/export',
  requireRole('super_admin', 'tresoriere'),
  (_req, res) => {
    const db = getDb();

    const memberships = db
      .prepare(
        `SELECT m.id, m.paid_at AS date, u.email, u.first_name || ' ' || u.last_name AS payeur,
                cg.name AS libelle, m.base_price_cents, m.discount_cents, m.stripe_fee_cents, m.final_price_cents,
                m.promo_code, m.pass_sport_code, m.status
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN course_groups cg ON cg.id = m.group_id
         WHERE m.status = 'active'`
      )
      .all();

    const orders = db
      .prepare(
        `SELECT o.id, o.created_at AS date, u.email, u.first_name || ' ' || u.last_name AS payeur,
                'Commande boutique #' || o.id AS libelle, o.total_cents AS base_price_cents,
                o.discount_cents, o.stripe_fee_cents, o.final_cents AS final_price_cents,
                o.status
         FROM orders o
         JOIN users u ON u.id = o.user_id
         WHERE o.status IN ('paid', 'ready_pickup', 'picked_up')`
      )
      .all();

    const events = db
      .prepare(
        `SELECT r.id, r.created_at AS date, COALESCE(u.email, 'invite') AS email,
                r.participant_name AS payeur, e.title AS libelle,
                r.amount_paid_cents AS base_price_cents, 0 AS discount_cents, 0 AS stripe_fee_cents,
                r.amount_paid_cents AS final_price_cents, r.status
         FROM event_registrations r
         JOIN events e ON e.id = r.event_id
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.status = 'confirmed'`
      )
      .all();

    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const header = [
      'Type',
      'ID',
      'Date',
      'Email',
      'Payeur',
      'Libellé',
      'Montant Brut (EUR)',
      'Remise (EUR)',
      'Frais Stripe (EUR)',
      'Net Payé (EUR)',
      'Codes',
      'Statut',
    ].join(';');

    const lines = [header];
    for (const m of memberships) {
      lines.push(
        [
          'Adhésion',
          m.id,
          m.date,
          m.email,
          m.payeur,
          m.libelle,
          (m.base_price_cents / 100).toFixed(2),
          (m.discount_cents / 100).toFixed(2),
          (m.stripe_fee_cents / 100).toFixed(2),
          (m.final_price_cents / 100).toFixed(2),
          [m.pass_sport_code, m.promo_code].filter(Boolean).join('+'),
          m.status,
        ]
          .map(escapeCsv)
          .join(';')
      );
    }
    for (const o of orders) {
      lines.push(
        [
          'Boutique',
          o.id,
          o.date,
          o.email,
          o.payeur,
          o.libelle,
          (o.base_price_cents / 100).toFixed(2),
          (o.discount_cents / 100).toFixed(2),
          (o.stripe_fee_cents / 100).toFixed(2),
          (o.final_price_cents / 100).toFixed(2),
          '',
          o.status,
        ]
          .map(escapeCsv)
          .join(';')
      );
    }
    for (const ev of events) {
      lines.push(
        [
          'Événement',
          ev.id,
          ev.date,
          ev.email,
          ev.payeur,
          ev.libelle,
          (ev.base_price_cents / 100).toFixed(2),
          '0.00',
          '0.00',
          (ev.final_price_cents / 100).toFixed(2),
          '',
          ev.status,
        ]
          .map(escapeCsv)
          .join(';')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="amp-export-comptable.csv"');
    res.send('\uFEFF' + lines.join('\n'));
  }
);

router.post(
  '/brevo/sync',
  requireRole('super_admin', 'secretaire'),
  asyncHandler(async (_req, res) => {
    const result = await syncContactsToBrevo();
    res.json(result);
  })
);

router.get(
  '/email-logs',
  requireRole('super_admin', 'secretaire'),
  (_req, res) => {
    const db = getDb();
    const logs = db
      .prepare('SELECT * FROM email_logs ORDER BY created_at DESC, id DESC LIMIT 100')
      .all();
    res.json({ logs });
  }
);

router.post(
  '/rgpd/purge',
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const docTypesInput = Array.isArray(req.body?.doc_types) && req.body.doc_types.length
      ? req.body.doc_types
      : ['medical', 'photo'];
    const allowedSensitive = ['medical', 'photo', 'rc', 'droit_image', 'reglement', 'pass_sport'];
    const docTypes = docTypesInput.filter((t) => allowedSensitive.includes(t));

    if (!docTypes.length) {
      throw new AppError(400, 'Aucun type de document valide fourni pour la purge RGPD.');
    }

    const season = req.body?.season ? String(req.body.season).trim() : null;
    const db = getDb();
    const { uploadsDir } = getConfig();
    const uploadsRoot = path.resolve(uploadsDir);

    const placeholders = docTypes.map(() => '?').join(',');
    const targetDocs = season
      ? db
          .prepare(
            `SELECT d.id, d.file_path
             FROM documents d
             JOIN memberships m ON m.id = d.membership_id
             WHERE d.doc_type IN (${placeholders}) AND m.season = ?`
          )
          .all(...docTypes, season)
      : db
          .prepare(`SELECT id, file_path FROM documents WHERE doc_type IN (${placeholders})`)
          .all(...docTypes);

    let deletedFilesCount = 0;
    for (const d of targetDocs) {
      const fullPath = path.resolve(uploadsRoot, path.basename(d.file_path));
      if (fullPath.startsWith(uploadsRoot + path.sep) && fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
          deletedFilesCount += 1;
        } catch {
          // Continue even if file already gone
        }
      }
    }

    let purgedCount = 0;
    if (targetDocs.length > 0) {
      const delRes = db
        .prepare(
          `DELETE FROM documents WHERE id IN (${targetDocs.map(() => '?').join(',')})`
        )
        .run(...targetDocs.map((d) => d.id));
      purgedCount = delRes.changes;
    }

    res.json({
      purgedCount,
      deletedFilesCount,
      docTypes,
      season: season || 'all',
    });
  })
);

export default router;
