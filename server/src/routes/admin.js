import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { getConfig } from '../config.js';
import { getDb, getSetting, setSetting } from '../db.js';
import { authenticate, normalizeRoleName, parseUserRoles, requireRole, ROLES, sanitizeUser, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import {
  escapeHtml,
  renderAmpEmailHtml,
  renderEmailNoticeBox,
  sendTransactionalEmail,
  syncContactsToBrevo,
} from '../lib/brevo.js';
import { issueEmailVerification, issuePasswordReset } from './auth.js';
import { buildUserSnapshot, moveToTrash, restoreFromTrash } from '../lib/trash.js';
import {
  captureMembershipHold,
  createCheckoutSession,
  fulfillCheckoutSession,
  incrementMembershipPromoUsage,
} from '../lib/stripe.js';
import { notifyCourseSync, notifyMemberSync } from '../lib/syncWebhook.js';
import {
  calculateMembershipPricing,
  normalizeOptionalIdArrayJson,
  normalizeOptionalStringArrayJson,
  parseIdArrayJson,
  parseStringArrayJson,
} from '../lib/pricing.js';
import { updateSiteContent } from '../lib/siteContent.js';
import {
  formatMembershipRow,
  normalizeBirthDate,
  normalizeHealthQuestionnaireJson,
  parseBooleanFlag,
} from './memberships.js';
import { formatEventRow } from './events.js';
import { generateRecurringDates } from '../lib/schoolHolidays.js';
import { convertUploadedImageToWebp, isAcceptedDisplayImage } from '../lib/images.js';
import { isMembershipCardEligible, sendDeferredConfirmationWithCardIfReady } from '../lib/membershipCard.js';

const router = Router();

router.use(authenticate);

const ALLOWED_AGE_CATEGORIES = ['10-14', '15+', 'all'];
const ALLOWED_COURSE_LEVELS = ['debutant', 'avance', 'tous'];

const mediaStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(getConfig().uploadsDir, 'site');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.tmp';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const mediaUpload = multer({
  storage: mediaStorage,
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!isAcceptedDisplayImage(file)) {
      return cb(
        new AppError(
          400,
          'Format d’image non autorisé. Formats acceptés : JPG, PNG, WEBP, AVIF, GIF, HEIC, TIFF, BMP.'
        )
      );
    }
    return cb(null, true);
  },
});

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

function parseOptionalPositiveInt(raw, fieldLabel) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1) {
    throw new AppError(400, `${fieldLabel} doit être un entier positif.`);
  }
  return num;
}

function parseOptionalAgeCategory(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const val = String(raw).trim();
  if (!val) return null;
  if (!ALLOWED_AGE_CATEGORIES.includes(val)) {
    throw new AppError(
      400,
      `applicable_age_category invalide. Valeurs autorisées : ${ALLOWED_AGE_CATEGORIES.join(', ')}.`
    );
  }
  return val;
}

function formatPromoRow(promo) {
  if (!promo) return null;
  return {
    ...promo,
    applicable_group_ids: parseIdArrayJson(promo.applicable_group_ids_json),
    applicable_event_ids: parseIdArrayJson(promo.applicable_event_ids_json),
    applicable_product_ids: parseIdArrayJson(promo.applicable_product_ids_json),
    applicable_surfaces: parseStringArrayJson(promo.applicable_surfaces_json),
    applicable_user_ids: parseIdArrayJson(promo.applicable_user_ids_json),
  };
}

router.get(
  '/stats',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier', 'encadrant'),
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
  '/events/:id/registrations',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier', 'encadrant'),
  (req, res) => {
    const eventId = Number(req.params.id);
    const db = getDb();
    const ev = db.prepare('SELECT id, title FROM events WHERE id = ?').get(eventId);
    if (!ev) {
      throw new AppError(404, 'Événement introuvable.');
    }
    const registrations = db
      .prepare(
        `SELECT r.id, r.event_id, r.user_id, r.participant_name, r.ticket_code, r.status,
                r.amount_paid_cents, r.discount_cents, r.promo_code, r.checked_in_at, r.created_at,
                u.email AS user_email
         FROM event_registrations r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.event_id = ?
         ORDER BY r.created_at DESC, r.id DESC`
      )
      .all(eventId);
    res.json({ registrations });
  }
);

router.get(
  '/members',
  requireRole('administrateur', 'president', 'tresorier', 'secretaire', 'encadrant'),
  (_req, res) => {
    const db = getDb();
    const calcAge = (birthStr) => {
      if (!birthStr) return null;
      const d = new Date(birthStr);
      if (Number.isNaN(d.getTime())) return null;
      const now = new Date();
      let age = now.getFullYear() - d.getFullYear();
      const m = now.getMonth() - d.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
      return age;
    };

    const allMinors = db
      .prepare(
        `SELECT id, parent_user_id, first_name, last_name, birth_date, gender,
                parent_relationship, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship
         FROM minors ORDER BY id ASC`
      )
      .all();
    const allMemberships = db
      .prepare(
        `SELECT m.id, m.user_id, m.minor_id, m.group_id, m.season, m.status, m.final_price_cents, m.birth_date,
                m.emergency_contact_name, m.emergency_contact_phone, m.created_at,
                cg.name AS group_name, cg.age_category AS group_age_category
         FROM memberships m
         LEFT JOIN course_groups cg ON cg.id = m.group_id
         ORDER BY m.created_at DESC, m.id DESC`
      )
      .all();

    const minorsByUser = new Map();
    for (const mi of allMinors) {
      if (!minorsByUser.has(mi.parent_user_id)) minorsByUser.set(mi.parent_user_id, []);
      minorsByUser.get(mi.parent_user_id).push({ ...mi, age: calcAge(mi.birth_date) });
    }

    const membershipsByUser = new Map();
    for (const ms of allMemberships) {
      if (!membershipsByUser.has(ms.user_id)) membershipsByUser.set(ms.user_id, []);
      membershipsByUser.get(ms.user_id).push(ms);
    }

    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.role, u.roles_json,
                u.birth_date, u.gender,
                u.assigned_group_id, u.is_group_admin,
                u.avatar_url, u.team_title, u.team_pole, u.team_bio, u.parkour_since, u.show_in_team,
                ag.name AS assigned_group_name,
                u.totp_enabled, u.email_verified, u.brevo_synced_at, u.created_at,
                (SELECT COUNT(*) FROM minors mi WHERE mi.parent_user_id = u.id) AS minors_count,
                (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id AND m.status = 'active') AS active_memberships_count,
                (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id) AS total_memberships_count
         FROM users u
         LEFT JOIN course_groups ag ON ag.id = u.assigned_group_id
         ORDER BY u.created_at DESC, u.id DESC`
      )
      .all()
      .map((u) => {
        const userMemberships = membershipsByUser.get(u.id) || [];
        const userMinors = minorsByUser.get(u.id) || [];
        const activeOrLatestMs =
          userMemberships.find((m) => m.status === 'active') || userMemberships[0] || null;
        const birthDate =
          u.birth_date ||
          userMemberships.find((m) => m.birth_date)?.birth_date ||
          userMinors.find((mi) => mi.birth_date)?.birth_date ||
          null;
        const roles = parseUserRoles(u);
        return {
          ...u,
          role: normalizeRoleName(u.role) || roles[0] || 'membre',
          roles,
          totp_enabled: Boolean(u.totp_enabled),
          email_verified: Boolean(u.email_verified),
          is_group_admin: Boolean(u.is_group_admin),
          show_in_team: u.show_in_team === undefined ? true : Boolean(u.show_in_team),
          primary_group_id: u.assigned_group_id || activeOrLatestMs?.group_id || null,
          primary_group_name: u.assigned_group_name || activeOrLatestMs?.group_name || null,
          birth_date: birthDate,
          age: calcAge(birthDate),
          minors: userMinors,
          memberships: userMemberships,
        };
      });

    res.json({ members: rows });
  }
);

router.put(
  '/members/:id/profile',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!user) {
      throw new AppError(404, 'Utilisateur introuvable.');
    }
    if (parseUserRoles(user).includes('administrateur') && !userHasAnyRole(req.user, 'administrateur')) {
      throw new AppError(403, 'Seul un Administrateur peut modifier le profil d’un Administrateur.');
    }

    const firstName = req.body?.first_name !== undefined ? String(req.body.first_name).trim() : user.first_name;
    const lastName = req.body?.last_name !== undefined ? String(req.body.last_name).trim() : user.last_name;
    const phone = req.body?.phone !== undefined ? (req.body.phone ? String(req.body.phone).trim() : null) : user.phone;

    let assignedGroupId = user.assigned_group_id ?? null;
    if (req.body?.assigned_group_id !== undefined) {
      assignedGroupId = req.body.assigned_group_id ? Number(req.body.assigned_group_id) : null;
      if (assignedGroupId !== null) {
        const grp = db.prepare('SELECT id FROM course_groups WHERE id = ?').get(assignedGroupId);
        if (!grp) throw new AppError(400, 'Groupe introuvable.');
      }
    }

    const isGroupAdmin =
      req.body?.is_group_admin !== undefined
        ? req.body.is_group_admin
          ? 1
          : 0
        : user.is_group_admin ?? 0;

    const teamTitle =
      req.body?.team_title !== undefined
        ? req.body.team_title
          ? String(req.body.team_title).trim()
          : null
        : user.team_title ?? null;

    const teamPole =
      req.body?.team_pole !== undefined
        ? req.body.team_pole
          ? String(req.body.team_pole).trim()
          : null
        : user.team_pole ?? null;

    const teamBio =
      req.body?.team_bio !== undefined
        ? req.body.team_bio
          ? String(req.body.team_bio).trim()
          : null
        : user.team_bio ?? null;

    const parkourSince =
      req.body?.parkour_since !== undefined
        ? req.body.parkour_since
          ? String(req.body.parkour_since).trim()
          : null
        : user.parkour_since ?? null;

    const showInTeam =
      req.body?.show_in_team !== undefined
        ? req.body.show_in_team
          ? 1
          : 0
        : user.show_in_team ?? 1;

    if (!firstName || !lastName) {
      throw new AppError(400, 'Prénom et nom sont obligatoires.');
    }

    db.prepare(
      `UPDATE users
       SET first_name = ?, last_name = ?, phone = ?, assigned_group_id = ?, is_group_admin = ?,
           team_title = ?, team_pole = ?, team_bio = ?, parkour_since = ?, show_in_team = ?
       WHERE id = ?`
    ).run(
      firstName,
      lastName,
      phone,
      assignedGroupId,
      assignedGroupId ? isGroupAdmin : 0,
      teamTitle,
      teamPole,
      teamBio,
      parkourSince,
      showInTeam,
      targetId
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    notifyMemberSync(targetId, { db, snapshot: updated });
    res.json({ member: sanitizeUser(updated) });
  })
);

router.put(
  '/members/:id/role',
  requireRole('administrateur'),
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    const rawRoles = Array.isArray(req.body?.roles)
      ? req.body.roles
      : req.body?.role !== undefined
      ? [req.body.role]
      : [];
    const normalizedRoles = [];
    for (const r of rawRoles) {
      const norm = normalizeRoleName(r);
      if (!norm) {
        throw new AppError(400, `Rôle invalide (${r}). Valeurs autorisées : ${ROLES.join(', ')}.`);
      }
      if (!normalizedRoles.includes(norm)) {
        normalizedRoles.push(norm);
      }
    }
    if (normalizedRoles.length === 0) {
      throw new AppError(400, `Au moins un rôle valide est requis (${ROLES.join(', ')}).`);
    }
    const nonMemberRoles = normalizedRoles.filter((r) => r !== 'membre');
    const finalRoles = nonMemberRoles.length > 0 ? nonMemberRoles : ['membre'];
    const primaryRole = finalRoles[0];

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!user) {
      throw new AppError(404, 'Utilisateur introuvable.');
    }

    const wasAdmin = parseUserRoles(user).includes('administrateur');
    const willBeAdmin = finalRoles.includes('administrateur');
    if (wasAdmin && !willBeAdmin) {
      const adminCount = db
        .prepare("SELECT role, roles_json FROM users")
        .all()
        .filter((u) => parseUserRoles(u).includes('administrateur')).length;
      if (adminCount <= 1) {
        throw new AppError(409, 'Impossible de rétrograder le dernier Administrateur.');
      }
    }

    db.prepare('UPDATE users SET role = ?, roles_json = ?, token_version = token_version + 1 WHERE id = ?').run(
      primaryRole,
      JSON.stringify(finalRoles),
      targetId
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);

    res.json({ member: sanitizeUser(updated) });
  })
);

router.delete(
  '/members/:id',
  requireRole('administrateur'),
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    if (targetId === req.user.id) {
      throw new AppError(400, 'Vous ne pouvez pas supprimer votre propre compte.');
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!user) {
      throw new AppError(404, 'Utilisateur introuvable.');
    }

    if (parseUserRoles(user).includes('administrateur')) {
      const adminCount = db
        .prepare("SELECT role, roles_json FROM users")
        .all()
        .filter((u) => parseUserRoles(u).includes('administrateur')).length;
      if (adminCount <= 1) {
        throw new AppError(409, 'Impossible de supprimer le dernier Administrateur.');
      }
    }

    moveToTrash(db, {
      entityType: 'user',
      entityId: targetId,
      title: `${user.first_name} ${user.last_name} (${user.email})`,
      actionType: 'delete',
      snapshot: buildUserSnapshot(db, user),
      user: req.user,
    });

    const hadActiveMembership = Boolean(
      db.prepare("SELECT id FROM memberships WHERE user_id = ? AND status = 'active' LIMIT 1").get(targetId)
    );
    db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    if (hadActiveMembership) {
      notifyMemberSync(targetId, { db, force: true, snapshot: user });
    }
    res.json({ ok: true, deleted_id: targetId });
  })
);

router.post(
  '/members/:id/send-email',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    const type = String(req.body?.type || '').trim();
    if (!['welcome', 'verify_email', 'dossier_reminder'].includes(type)) {
      throw new AppError(400, 'Type de mail invalide (welcome, verify_email, dossier_reminder).');
    }

    const db = getDb();
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!target) {
      throw new AppError(404, 'Adhérent introuvable.');
    }

    const { publicUrl } = getConfig();
    let subject = '';
    let html = '';
    let templateCode = type;

    if (type === 'welcome') {
      const verifyLink = !target.email_verified ? issueEmailVerification(db, target.id) : null;
      subject = 'Bienvenue à Montpellier Parkour (AMP)';
      html = `<p>Bonjour ${escapeHtml(target.first_name)},</p><p>Votre compte Montpellier Parkour est prêt. Accédez à votre <a href="${publicUrl}/espace-membre">Espace Membre</a> pour suivre votre adhésion, vos séances et vos billets événements.</p>${
        verifyLink
          ? `<p>Pensez à confirmer votre adresse e-mail : <a href="${verifyLink}">Confirmer mon adresse e-mail</a></p>`
          : ''
      }`;
    } else if (type === 'verify_email') {
      const verifyLink = issueEmailVerification(db, target.id);
      subject = 'Confirmez votre adresse e-mail - Montpellier Parkour (AMP)';
      templateCode = 'email_verification';
      html = `<p>Bonjour ${escapeHtml(target.first_name)},</p><p>L’équipe Montpellier Parkour vous invite à confirmer votre adresse e-mail en cliquant sur le lien ci-dessous :</p><p><a href="${verifyLink}">Confirmer mon adresse e-mail</a></p>`;
    } else {
      subject = 'Finalisez votre dossier d’adhésion - Montpellier Parkour (AMP)';
      html = `<p>Bonjour ${escapeHtml(target.first_name)},</p><p>Votre dossier d’adhésion Montpellier Parkour est en attente de finalisation (pièces justificatives ou règlement).</p><p>Rendez-vous dans votre <a href="${publicUrl}/espace-membre?tab=membership">Espace Membre</a> pour le compléter.</p>`;
    }

    const mailRes = await sendTransactionalEmail({
      to: target.email,
      subject,
      templateCode,
      html,
    });

    res.json({
      sent: mailRes.status === 'sent' || mailRes.status === 'dry_run',
      status: mailRes.status,
      type,
      email: target.email,
    });
  })
);

router.post(
  '/members/:id/assign-membership',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    const groupId = Number(req.body?.group_id);
    const minorId =
      req.body?.minor_id !== undefined && req.body?.minor_id !== null && req.body?.minor_id !== ''
        ? Number(req.body.minor_id)
        : null;

    if (!Number.isInteger(groupId) || groupId <= 0) {
      throw new AppError(400, 'Veuillez sélectionner un groupe de cours valide.');
    }

    const db = getDb();
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!target) {
      throw new AppError(404, 'Adhérent introuvable.');
    }
    const group = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(groupId);
    if (!group) {
      throw new AppError(404, 'Groupe de cours introuvable.');
    }
    if (minorId !== null) {
      const minor = db
        .prepare('SELECT id FROM minors WHERE id = ? AND parent_user_id = ?')
        .get(minorId, targetId);
      if (!minor) {
        throw new AppError(404, 'Mineur rattaché introuvable pour ce compte.');
      }
    }

    const season = String(req.body?.season || getSetting('current_season', '2026-2027')).trim();
    let membershipId = null;
    const tx = db.transaction(() => {
      const existingActive = minorId !== null
        ? db
            .prepare(
              "SELECT id FROM memberships WHERE user_id = ? AND minor_id = ? AND season = ? AND status = 'active' LIMIT 1"
            )
            .get(targetId, minorId, season)
        : db
            .prepare(
              "SELECT id FROM memberships WHERE user_id = ? AND minor_id IS NULL AND season = ? AND status = 'active' LIMIT 1"
            )
            .get(targetId, season);

      if (existingActive) {
        db.prepare('UPDATE memberships SET group_id = ? WHERE id = ?').run(groupId, existingActive.id);
        membershipId = existingActive.id;
      } else {
        const info = db
          .prepare(
            `INSERT INTO memberships (
               user_id, minor_id, group_id, season, status,
               base_price_cents, discount_cents, stripe_fee_cents, final_price_cents,
               paid_at, is_adult_practitioner, birth_date
             ) VALUES (?, ?, ?, ?, 'active', ?, ?, 0, 0, datetime('now'), ?, ?)`
          )
          .run(
            targetId,
            minorId,
            groupId,
            season,
            group.annual_price_cents,
            group.annual_price_cents,
            minorId ? 0 : 1,
            target.birth_date || null
          );
        membershipId = Number(info.lastInsertRowid);
      }

      if (minorId === null) {
        db.prepare('UPDATE users SET assigned_group_id = ? WHERE id = ?').run(groupId, targetId);
      }
    });

    tx();

    const row = db
      .prepare(
        `SELECT m.*, cg.name AS group_name, cg.slug AS group_slug
         FROM memberships m
         JOIN course_groups cg ON cg.id = m.group_id
         WHERE m.id = ?`
      )
      .get(membershipId);

    res.json({ ok: true, membership: formatMembershipRow(row) });
    notifyMemberSync(targetId, { db, force: true });
  })
);

router.delete(
  '/members/:id/memberships/:membershipId',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    const membershipId = Number(req.params.membershipId);
    const db = getDb();

    const ms = db
      .prepare(
        `SELECT m.*, u.first_name, u.last_name, u.assigned_group_id, cg.name AS group_name
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         LEFT JOIN course_groups cg ON cg.id = m.group_id
         WHERE m.id = ? AND m.user_id = ?`
      )
      .get(membershipId, targetId);

    if (!ms) {
      throw new AppError(404, 'Adhésion introuvable pour ce membre.');
    }

    const tx = db.transaction(() => {
      if (ms.status !== 'rejected') {
        moveToTrash(db, {
          entityType: 'dossier_reject',
          entityId: membershipId,
          title: `Adhésion retirée : ${ms.first_name} ${ms.last_name} (${ms.group_name || ms.season})`,
          actionType: 'cancel',
          snapshot: {
            previous_status: ms.status,
            previous_review_note: ms.review_note || null,
          },
          user: req.user,
        });
      }

      db.prepare(
        "UPDATE memberships SET status = 'rejected', review_note = 'Adhésion retirée par un administrateur' WHERE id = ?"
      ).run(membershipId);

      if (!ms.minor_id && Number(ms.assigned_group_id) === Number(ms.group_id)) {
        db.prepare('UPDATE users SET assigned_group_id = NULL WHERE id = ?').run(targetId);
      }
    });

    tx();
    notifyMemberSync(targetId, { db, force: true });
    res.json({ ok: true, revoked_id: membershipId });
  })
);

router.post(
  '/members/bulk',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const rawIds = Array.isArray(req.body?.user_ids) ? req.body.user_ids : [];
    const userIds = [...new Set(rawIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
    const action = String(req.body?.action || '').trim();

    if (userIds.length === 0) {
      throw new AppError(400, 'Sélectionnez au moins un membre.');
    }
    if (!['change_group', 'change_role', 'send_email', 'reset_password', 'delete'].includes(action)) {
      throw new AppError(400, 'Action groupée invalide.');
    }

    const db = getDb();
    const { publicUrl } = getConfig();
    const placeholders = userIds.map(() => '?').join(',');
    const targets = db
      .prepare(`SELECT * FROM users WHERE id IN (${placeholders})`)
      .all(...userIds);

    if (targets.length === 0) {
      throw new AppError(404, 'Aucun membre trouvé pour cette sélection.');
    }

    let affectedCount = 0;
    let skippedCount = 0;

    if (action === 'change_group') {
      const rawGroup = req.body?.group_id;
      const groupId =
        rawGroup === null || rawGroup === undefined || rawGroup === '' ? null : Number(rawGroup);
      let group = null;
      if (groupId !== null) {
        group = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(groupId);
        if (!group) throw new AppError(404, 'Groupe de cours introuvable.');
      }
      const season = getSetting('current_season', '2026-2027');
      const stmt = db.prepare('UPDATE users SET assigned_group_id = ? WHERE id = ?');
      const findActiveStmt = db.prepare(
        "SELECT id FROM memberships WHERE user_id = ? AND minor_id IS NULL AND season = ? AND status = 'active' LIMIT 1"
      );
      const updateMsStmt = db.prepare('UPDATE memberships SET group_id = ? WHERE id = ?');
      const insertMsStmt = db.prepare(
        `INSERT INTO memberships (
           user_id, minor_id, group_id, season, status,
           base_price_cents, discount_cents, stripe_fee_cents, final_price_cents,
           paid_at, is_adult_practitioner, birth_date
         ) VALUES (?, NULL, ?, ?, 'active', ?, ?, 0, 0, datetime('now'), 1, ?)`
      );

      for (const t of targets) {
        if (parseUserRoles(t).includes('administrateur') && !userHasAnyRole(req.user, 'administrateur')) {
          skippedCount += 1;
          continue;
        }
        stmt.run(groupId, t.id);
        if (group) {
          const activeMs = findActiveStmt.get(t.id, season);
          if (activeMs) {
            updateMsStmt.run(groupId, activeMs.id);
          } else {
            insertMsStmt.run(
              t.id,
              groupId,
              season,
              group.annual_price_cents,
              group.annual_price_cents,
              t.birth_date || null
            );
          }
        } else {
          const activeMs = findActiveStmt.get(t.id, season);
          if (activeMs) {
            moveToTrash(db, {
              entityType: 'dossier_reject',
              entityId: activeMs.id,
              title: `Adhésion retirée (lot) : ${t.first_name} ${t.last_name}`,
              actionType: 'cancel',
              snapshot: { previous_status: 'active', previous_review_note: null },
              user: req.user,
            });
            db.prepare(
              "UPDATE memberships SET status = 'rejected', review_note = 'Retrait groupé par un administrateur' WHERE id = ?"
            ).run(activeMs.id);
          }
        }
        affectedCount += 1;
      }
      return res.json({ ok: true, action, affectedCount, skippedCount });
    }

    if (action === 'change_role') {
      if (!userHasAnyRole(req.user, 'administrateur')) {
        throw new AppError(403, 'Seul un Administrateur peut modifier les rôles.');
      }
      const nextRole = normalizeRoleName(req.body?.role);
      if (!nextRole) {
        throw new AppError(400, 'Rôle invalide.');
      }
      let adminsCount = db
        .prepare('SELECT role, roles_json FROM users')
        .all()
        .filter((u) => parseUserRoles(u).includes('administrateur')).length;
      const stmt = db.prepare(
        'UPDATE users SET role = ?, roles_json = ?, token_version = token_version + 1 WHERE id = ?'
      );
      for (const t of targets) {
        if (t.id === req.user.id) {
          skippedCount += 1;
          continue;
        }
        if (parseUserRoles(t).includes('administrateur') && nextRole !== 'administrateur') {
          if (adminsCount <= 1) {
            skippedCount += 1;
            continue;
          }
          adminsCount -= 1;
        }
        stmt.run(nextRole, JSON.stringify([nextRole]), t.id);
        affectedCount += 1;
      }
      return res.json({ ok: true, action, affectedCount, skippedCount });
    }

    if (action === 'delete') {
      if (!userHasAnyRole(req.user, 'administrateur')) {
        throw new AppError(403, 'Seul un Administrateur peut supprimer des comptes.');
      }
      let adminsCount = db
        .prepare('SELECT role, roles_json FROM users')
        .all()
        .filter((u) => parseUserRoles(u).includes('administrateur')).length;
      const delStmt = db.prepare('DELETE FROM users WHERE id = ?');
      for (const t of targets) {
        if (t.id === req.user.id) {
          skippedCount += 1;
          continue;
        }
        if (parseUserRoles(t).includes('administrateur')) {
          if (adminsCount <= 1) {
            skippedCount += 1;
            continue;
          }
          adminsCount -= 1;
        }
        moveToTrash(db, {
          entityType: 'user',
          entityId: t.id,
          title: `${t.first_name} ${t.last_name} (${t.email})`,
          actionType: 'delete',
          snapshot: buildUserSnapshot(db, t),
          user: req.user,
        });
        delStmt.run(t.id);
        affectedCount += 1;
      }
      return res.json({ ok: true, action, affectedCount, skippedCount });
    }

    if (action === 'reset_password') {
      for (const t of targets) {
        if (parseUserRoles(t).includes('administrateur') && !userHasAnyRole(req.user, 'administrateur')) {
          skippedCount += 1;
          continue;
        }
        const resetUrl = issuePasswordReset(db, t.id);
        await sendTransactionalEmail({
          to: t.email,
          subject: 'Réinitialisation de votre mot de passe - Montpellier Parkour',
          templateCode: 'password_reset',
          html: renderAmpEmailHtml({
            eyebrow: 'Accès au compte',
            title: 'Définir un nouveau mot de passe',
            bodyHtml: `<p>Bonjour <strong>${escapeHtml(t.first_name)}</strong>,</p>
<p>Une demande de réinitialisation de mot de passe a été effectuée pour votre compte AMP.</p>
<p>Cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe sécurisé :</p>`,
            ctaLabel: 'Réinitialiser mon mot de passe',
            ctaUrl: resetUrl,
            note: 'Ce lien expire dans 24 heures. Si vous n’avez pas demandé ce changement, ignorez simplement cet e-mail.',
          }),
        });
        affectedCount += 1;
      }
      return res.json({ ok: true, action, affectedCount, skippedCount });
    }

    // action === 'send_email'
    const emailType = String(req.body?.email_type || 'welcome').trim();
    if (!['welcome', 'verify_email', 'dossier_reminder'].includes(emailType)) {
      throw new AppError(400, 'Type de mail invalide.');
    }
    for (const t of targets) {
      let subject = '';
      let html = '';
      let templateCode = emailType;
      if (emailType === 'welcome') {
        const verifyLink = !t.email_verified ? issueEmailVerification(db, t.id) : null;
        subject = 'Bienvenue à Montpellier Parkour (AMP)';
        html = `<p>Bonjour ${escapeHtml(t.first_name)},</p><p>Votre compte Montpellier Parkour est prêt. Accédez à votre <a href="${publicUrl}/espace-membre">Espace Membre</a>.</p>${
          verifyLink ? `<p>Confirmez votre adresse e-mail : <a href="${verifyLink}">Confirmer mon adresse e-mail</a></p>` : ''
        }`;
      } else if (emailType === 'verify_email') {
        const verifyLink = issueEmailVerification(db, t.id);
        subject = 'Confirmez votre adresse e-mail - Montpellier Parkour (AMP)';
        templateCode = 'email_verification';
        html = `<p>Bonjour ${escapeHtml(t.first_name)},</p><p>Merci de confirmer votre adresse e-mail : <a href="${verifyLink}">Confirmer mon adresse e-mail</a></p>`;
      } else {
        subject = 'Finalisez votre dossier d’adhésion - Montpellier Parkour (AMP)';
        html = `<p>Bonjour ${escapeHtml(t.first_name)},</p><p>Votre dossier d’adhésion est en attente de finalisation dans votre <a href="${publicUrl}/espace-membre?tab=membership">Espace Membre</a>.</p>`;
      }
      await sendTransactionalEmail({ to: t.email, subject, templateCode, html });
      affectedCount += 1;
    }

    res.json({ ok: true, action, affectedCount, skippedCount });
  })
);

function getCampaignStats(db, campaign) {
  const rows = db
    .prepare(
      `SELECT m.*, cg.name AS group_name,
              COALESCE(m.gender, mi.gender, u.gender) AS resolved_gender
       FROM memberships m
       LEFT JOIN course_groups cg ON cg.id = m.group_id
       LEFT JOIN minors mi ON mi.id = m.minor_id
       LEFT JOIN users u ON u.id = m.user_id
       WHERE m.campaign_id = ? OR (m.campaign_id IS NULL AND m.season = ?)`
    )
    .all(campaign.id, campaign.season);

  let activeCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  let collectedCents = 0;
  let aidCents = 0;
  const genderCounts = { homme: 0, femme: 0, autre: 0, non_renseigne: 0 };
  const byGroupMap = new Map();

  for (const r of rows) {
    if (r.status === 'active') {
      activeCount += 1;
      collectedCents += Number(r.final_price_cents || 0);
      aidCents += Number(r.discount_cents || 0);
    } else if (r.status === 'rejected') {
      rejectedCount += 1;
    } else {
      pendingCount += 1;
    }

    const g = r.resolved_gender;
    if (g === 'homme') genderCounts.homme += 1;
    else if (g === 'femme') genderCounts.femme += 1;
    else if (g === 'autre') genderCounts.autre += 1;
    else genderCounts.non_renseigne += 1;

    const gName = r.group_name || 'Autre';
    if (!byGroupMap.has(gName)) byGroupMap.set(gName, { group_name: gName, total: 0, active: 0 });
    const entry = byGroupMap.get(gName);
    entry.total += 1;
    if (r.status === 'active') entry.active += 1;
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const afterOpen = !campaign.opens_at || todayIso >= campaign.opens_at;
  const beforeClose = !campaign.closes_at || todayIso <= campaign.closes_at;

  return {
    ...campaign,
    is_active: Boolean(campaign.is_active),
    is_open_now: campaign.status === 'open' && afterOpen && beforeClose,
    stats: {
      total_count: rows.length,
      active_count: activeCount,
      pending_count: pendingCount,
      rejected_count: rejectedCount,
      collected_cents: collectedCents,
      aid_cents: aidCents,
      gender_counts: genderCounts,
      by_group: Array.from(byGroupMap.values()),
    },
  };
}

router.get(
  '/campaigns',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  (_req, res) => {
    const db = getDb();
    const campaigns = db
      .prepare('SELECT * FROM membership_campaigns ORDER BY is_active DESC, season DESC, id DESC')
      .all();
    res.json({ campaigns: campaigns.map((c) => getCampaignStats(db, c)) });
  }
);

router.post(
  '/campaigns',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const season = String(req.body?.season || '').trim();
    const label = String(req.body?.label || (season ? `Saison ${season}` : '')).trim();
    const opensAt = req.body?.opens_at ? String(req.body.opens_at).trim() : null;
    const closesAt = req.body?.closes_at ? String(req.body.closes_at).trim() : null;
    const status = ['draft', 'open', 'closed'].includes(req.body?.status) ? req.body.status : 'draft';
    const isActive = Boolean(req.body?.is_active);

    if (!season) {
      throw new AppError(400, 'La saison scolaire est obligatoire (ex: 2027-2028).');
    }

    const db = getDb();
    if (db.prepare('SELECT id FROM membership_campaigns WHERE season = ?').get(season)) {
      throw new AppError(409, `Une campagne existe déjà pour la saison ${season}.`);
    }

    const tx = db.transaction(() => {
      if (isActive) {
        db.prepare('UPDATE membership_campaigns SET is_active = 0').run();
        db.prepare(
          "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('current_season', ?)"
        ).run(season);
      }
      const info = db
        .prepare(
          `INSERT INTO membership_campaigns (season, label, opens_at, closes_at, status, is_active)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(season, label, opensAt, closesAt, status, isActive ? 1 : 0);
      return info.lastInsertRowid;
    });

    const newId = tx();
    const created = db.prepare('SELECT * FROM membership_campaigns WHERE id = ?').get(newId);
    res.status(201).json({ campaign: getCampaignStats(db, created) });
  })
);

router.put(
  '/campaigns/:id',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM membership_campaigns WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'Campagne introuvable.');
    }

    const label = req.body?.label !== undefined ? String(req.body.label).trim() : existing.label;
    const opensAt =
      req.body?.opens_at !== undefined
        ? req.body.opens_at
          ? String(req.body.opens_at).trim()
          : null
        : existing.opens_at;
    const closesAt =
      req.body?.closes_at !== undefined
        ? req.body.closes_at
          ? String(req.body.closes_at).trim()
          : null
        : existing.closes_at;
    const status =
      req.body?.status !== undefined && ['draft', 'open', 'closed'].includes(req.body.status)
        ? req.body.status
        : existing.status;
    const isActive =
      req.body?.is_active !== undefined ? Boolean(req.body.is_active) : Boolean(existing.is_active);

    db.transaction(() => {
      if (isActive) {
        db.prepare('UPDATE membership_campaigns SET is_active = 0').run();
        db.prepare(
          "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('current_season', ?)"
        ).run(existing.season);
      }
      db.prepare(
        `UPDATE membership_campaigns
         SET label = ?, opens_at = ?, closes_at = ?, status = ?, is_active = ?
         WHERE id = ?`
      ).run(label, opensAt, closesAt, status, isActive ? 1 : 0, id);
    })();

    const updated = db.prepare('SELECT * FROM membership_campaigns WHERE id = ?').get(id);
    res.json({ campaign: getCampaignStats(db, updated) });
  })
);

router.delete(
  '/campaigns/:id',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM membership_campaigns WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'Campagne introuvable.');
    }
    if (existing.is_active) {
      throw new AppError(400, 'Impossible de supprimer la campagne active.');
    }
    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM memberships WHERE season = ?')
      .get(existing.season);
    if (Number(countRow?.cnt || 0) > 0) {
      throw new AppError(409, 'Impossible de supprimer une campagne contenant déjà des adhésions.');
    }
    moveToTrash(db, {
      entityType: 'campaign',
      entityId: id,
      title: `Campagne ${existing.season}`,
      actionType: 'delete',
      snapshot: { campaign: existing },
      user: req.user,
    });
    db.prepare('DELETE FROM membership_campaigns WHERE id = ?').run(id);
    res.json({ deleted: true, id });
  })
);

router.get(
  '/dossiers',
  requireRole('administrateur', 'president', 'secretaire'),
  (req, res) => {
    const db = getDb();
    const statusFilter = req.query?.status ? String(req.query.status).trim() : null;
    const seasonFilter = req.query?.season ? String(req.query.season).trim() : null;
    const conditions = [];
    const params = [];
    if (statusFilter) {
      conditions.push('m.status = ?');
      params.push(statusFilter);
    }
    if (seasonFilter) {
      conditions.push('m.season = ?');
      params.push(seasonFilter);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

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
         ${whereClause}
         ORDER BY m.created_at DESC, m.id DESC`
      )
      .all(...params);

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
  requireRole('administrateur', 'president', 'secretaire'),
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

    let reviewedDoc = null;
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
      reviewedDoc = doc;

      db.prepare(
        `UPDATE documents
         SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(status, reviewNote, req.user.id, documentId);

      // Automatically evaluate dossier completeness
      const allDocs = db
        .prepare('SELECT doc_type, status FROM documents WHERE membership_id = ?')
        .all(membershipId);
      const requiredTypes = ['reglement', 'rc', 'photo'];
      let healthRequiresMedical = false;
      if (membership.health_questionnaire_json) {
        try {
          const parsedHealth = JSON.parse(membership.health_questionnaire_json);
          const values = Array.isArray(parsedHealth)
            ? parsedHealth
            : parsedHealth && typeof parsedHealth === 'object'
            ? Object.values(parsedHealth)
            : [];
          healthRequiresMedical = values.some(
            (v) => v === true || String(v || '').trim().toLowerCase() === 'oui'
          );
        } catch {
          healthRequiresMedical = false;
        }
      }
      if (
        membership.is_adult_practitioner ||
        membership.medical_cert_required ||
        healthRequiresMedical
      ) {
        requiredTypes.push('medical');
      }

      const approvedTypes = new Set(
        allDocs.filter((d) => d.status === 'approved').map((d) => d.doc_type)
      );
      const hasAllRequired = requiredTypes.every((t) => approvedTypes.has(t));

      if (status === 'rejected' && membership.status === 'pending_payment') {
        db.prepare("UPDATE memberships SET status = 'pending_docs' WHERE id = ?").run(membershipId);
      } else if (hasAllRequired && membership.status === 'pending_docs') {
        const isPaidOrAuthorized =
          Boolean(membership.paid_at) ||
          membership.final_price_cents === 0 ||
          membership.capture_status === 'authorized';
        const nextStatus = isPaidOrAuthorized ? 'active' : 'pending_payment';
        db.prepare('UPDATE memberships SET status = ? WHERE id = ?').run(nextStatus, membershipId);
      }
    } else {
      let nextStatus = status;
      if (status === 'approved') {
        const isPaidOrAuthorized =
          Boolean(membership.paid_at) ||
          membership.final_price_cents === 0 ||
          membership.capture_status === 'authorized';
        nextStatus = isPaidOrAuthorized ? 'active' : 'pending_payment';
        db.prepare(
          `UPDATE documents
           SET status = 'approved', reviewed_by = ?, reviewed_at = datetime('now')
           WHERE membership_id = ? AND status = 'pending'`
        ).run(req.user.id, membershipId);
      } else if (!['pending_docs', 'pending_payment', 'active', 'rejected'].includes(status)) {
        throw new AppError(400, 'Statut de validation de dossier invalide.');
      }

      if (nextStatus === 'rejected' && membership.status !== 'rejected') {
        moveToTrash(db, {
          entityType: 'dossier_reject',
          entityId: membershipId,
          title: `Dossier refusé : ${membership.first_name} (${membership.group_name})`,
          actionType: 'reject',
          snapshot: {
            previous_status: membership.status,
            previous_review_note: membership.review_note || null,
          },
          user: req.user,
        });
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
    if (updatedMembership?.status === 'active') {
      notifyMemberSync(updatedMembership.user_id, { db, force: true });
    }
    const updatedDocs = db
      .prepare(
        `SELECT id, membership_id, user_id, doc_type, original_name, status, review_note, reviewed_by, reviewed_at, created_at
         FROM documents WHERE membership_id = ? ORDER BY id ASC`
      )
      .all(membershipId);

    if (reviewedDoc) {
      if (status === 'rejected') {
        await sendTransactionalEmail({
          to: membership.email,
          subject: `Pièce à corriger sur votre dossier AMP - ${reviewedDoc.doc_type}`,
          templateCode: 'dossier_review',
          html: renderAmpEmailHtml({
            eyebrow: 'Suivi des pièces',
            title: 'Une pièce justificative nécessite votre attention',
            bodyHtml: `<p>Bonjour <strong>${escapeHtml(membership.first_name)}</strong>,</p>
<p>Lors de la révision de votre dossier <strong>${escapeHtml(membership.group_name)}</strong>, une pièce n’a pas pu être validée :</p>
${renderEmailNoticeBox({
  tone: 'danger',
  title: `${escapeHtml(reviewedDoc.doc_type)} (${escapeHtml(reviewedDoc.original_name)})`,
  bodyHtml: reviewNote ? `Motif : ${escapeHtml(reviewNote)}` : 'Merci de déposer un nouveau justificatif depuis votre Espace Membre.',
})}`,
            ctaLabel: 'Redéposer ma pièce',
            ctaUrl: '/espace-membre',
          }),
        });
      } else if (isMembershipCardEligible(updatedMembership)) {
        await sendDeferredConfirmationWithCardIfReady(db, membershipId);
      } else if (
        status === 'approved' &&
        updatedMembership.status !== membership.status &&
        ['pending_payment', 'active'].includes(updatedMembership.status)
      ) {
        await sendTransactionalEmail({
          to: membership.email,
          subject: `Dossier validé - ${membership.group_name}`,
          templateCode: 'dossier_review',
          html: renderAmpEmailHtml({
            eyebrow: 'Suivi des pièces',
            title: 'Toutes vos pièces ont été validées',
            bodyHtml: `<p>Bonjour <strong>${escapeHtml(membership.first_name)}</strong>,</p>
<p>Toutes les pièces justificatives de votre dossier pour <strong>${escapeHtml(
              membership.group_name
            )}</strong> ont été validées${reviewNote ? ` (${escapeHtml(reviewNote)})` : ''}.</p>`,
            ctaLabel: 'Accéder à mon Espace Membre',
            ctaUrl: '/espace-membre',
          }),
        });
      }
    } else if (isMembershipCardEligible(updatedMembership)) {
      await sendDeferredConfirmationWithCardIfReady(db, membershipId);
    } else if (
      updatedMembership.status === 'rejected' ||
      updatedMembership.status === 'active' ||
      updatedMembership.status === 'pending_payment' ||
      updatedMembership.status !== membership.status
    ) {
      await sendTransactionalEmail({
        to: membership.email,
        subject: `Mise à jour de votre dossier AMP - ${membership.group_name}`,
        templateCode: 'dossier_review',
        html: renderAmpEmailHtml({
          eyebrow: 'Suivi du dossier',
          title: 'Mise à jour de votre dossier d’adhésion',
          bodyHtml: `<p>Bonjour <strong>${escapeHtml(membership.first_name)}</strong>,</p>
<p>Votre dossier pour <strong>${escapeHtml(
            membership.group_name
          )}</strong> a été mis à jour (statut : <strong>${escapeHtml(
            updatedMembership.status
          )}</strong>)${reviewNote ? ` - Note : ${escapeHtml(reviewNote)}` : ''}.</p>`,
          ctaLabel: 'Voir mon dossier',
          ctaUrl: '/espace-membre',
        }),
      });
    }

    res.json({
      dossier: {
        ...formatMembershipRow(updatedMembership),
        documents: updatedDocs.map((d) => ({ ...d, file_url: `/api/documents/${d.id}/file` })),
      },
    });
  })
);

router.put(
  '/dossiers/:id/group',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const membershipId = Number(req.params.id);
    const groupId = Number(req.body?.group_id);

    if (!groupId || !Number.isInteger(groupId) || groupId < 1) {
      throw new AppError(400, 'Le groupe de cours (group_id) est obligatoire.');
    }

    const db = getDb();
    const existing = db.prepare('SELECT id FROM memberships WHERE id = ?').get(membershipId);
    if (!existing) {
      throw new AppError(404, 'Dossier d’adhésion introuvable.');
    }

    const group = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(groupId);
    if (!group) {
      throw new AppError(404, 'Groupe de cours introuvable.');
    }

    db.prepare('UPDATE memberships SET group_id = ? WHERE id = ?').run(groupId, membershipId);

    const updatedMembership = db
      .prepare(
        `SELECT m.*,
                u.email AS user_email, u.first_name AS user_first_name, u.last_name AS user_last_name, u.phone AS user_phone,
                mi.first_name AS minor_first_name, mi.last_name AS minor_last_name, mi.birth_date AS minor_birth_date,
                mi.gender AS minor_gender, mi.emergency_contact_name AS minor_emergency_contact_name, mi.emergency_contact_phone AS minor_emergency_contact_phone,
                cg.name AS group_name, cg.slug AS group_slug, cg.age_category
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN course_groups cg ON cg.id = m.group_id
         LEFT JOIN minors mi ON mi.id = m.minor_id
         WHERE m.id = ?`
      )
      .get(membershipId);

    const docs = db
      .prepare(
        `SELECT id, membership_id, user_id, doc_type, original_name, status, review_note, reviewed_by, reviewed_at, created_at
         FROM documents
         WHERE membership_id = ?
         ORDER BY id ASC`
      )
      .all(membershipId);

    res.json({
      dossier: {
        ...formatMembershipRow(updatedMembership),
        documents: docs.map((d) => ({ ...d, file_url: `/api/documents/${d.id}/file` })),
      },
    });
  })
);

router.post(
  '/memberships/:id/capture',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const membershipId = Number(req.params.id);
    const action = String(req.body?.action || 'capture_reduced').trim();
    if (!['capture_reduced', 'capture_full', 'cancel'].includes(action)) {
      throw new AppError(400, 'Action de capture invalide.');
    }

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
      throw new AppError(404, 'Adhésion introuvable.');
    }
    if (membership.capture_status !== 'authorized') {
      throw new AppError(400, 'Aucune empreinte bancaire active en attente de capture sur ce dossier.');
    }

    const amountToCapture =
      action === 'cancel'
        ? 0
        : action === 'capture_full'
        ? Number(membership.hold_amount_cents || membership.base_price_cents || 0)
        : Number(membership.final_price_cents || 0);

    const captureRes = await captureMembershipHold({
      paymentIntentId: membership.stripe_payment_intent_id,
      amountToCaptureCents: amountToCapture,
    });

    if (action === 'cancel') {
      db.prepare(
        `UPDATE memberships
         SET capture_status = 'cancelled', status = 'rejected'
         WHERE id = ?`
      ).run(membershipId);
    } else if (action === 'capture_full') {
      db.prepare(
        `UPDATE memberships
         SET capture_status = 'captured',
             discount_cents = 0,
             final_price_cents = ?,
             status = 'active',
             paid_at = COALESCE(paid_at, datetime('now'))
         WHERE id = ?`
      ).run(amountToCapture, membershipId);
    } else {
      db.prepare(
        `UPDATE memberships
         SET capture_status = 'captured',
             status = 'active',
             paid_at = COALESCE(paid_at, datetime('now'))
         WHERE id = ?`
      ).run(membershipId);
      incrementMembershipPromoUsage(membership);
    }

    const updated = db.prepare('SELECT * FROM memberships WHERE id = ?').get(membershipId);
    if (updated?.status === 'active') {
      notifyMemberSync(updated.user_id, { db, force: true });
    }

    if (action !== 'cancel') {
      await sendDeferredConfirmationWithCardIfReady(db, membershipId);
    }

    res.json({
      ok: true,
      capture: captureRes,
      membership: formatMembershipRow(updated),
    });
  })
);

router.post(
  '/events',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const title = String(req.body?.title || '').trim();
    const eventType = String(req.body?.event_type || 'stage').trim();
    const isOnlyCoach = !userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (isOnlyCoach && eventType !== 'cours') {
      throw new AppError(403, 'Un encadrant ne peut créer que des créneaux de cours.');
    }
    if (isOnlyCoach && parseBooleanFlag(req.body?.notify_email)) {
      throw new AppError(403, 'Seuls le bureau et les administrateurs peuvent envoyer un email groupé.');
    }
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
    const targetGroupIdsRaw =
      req.body?.target_group_ids_json !== undefined
        ? req.body.target_group_ids_json
        : req.body?.target_group_ids;
    const targetGroupIdsJson =
      normalizeOptionalIdArrayJson(targetGroupIdsRaw, 'target_group_ids_json') ?? null;

    if (!title || !startDate || !location) {
      throw new AppError(400, 'Titre, date de début et lieu sont obligatoires.');
    }
    if (!CALENDAR_EVENT_TYPES.includes(eventType)) {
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
           (slug, title, event_type, description, image_url, target_group_ids_json, start_date, end_date, location, capacity,
            price_member_cents, price_non_member_cents, family_discount_percent, requires_authorization, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        slug,
        title,
        eventType,
        description,
        imageUrl,
        targetGroupIdsJson,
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
    res.status(201).json({ event: formatEventRow(event) });
  })
);

router.put(
  '/events/:id',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const eventId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    if (!existing) {
      throw new AppError(404, 'Événement introuvable.');
    }
    const isOnlyCoach = !userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (isOnlyCoach && existing.event_type !== 'cours') {
      throw new AppError(403, 'Un encadrant ne peut modifier que des créneaux de cours.');
    }

    const targetGroupIdsRaw =
      req.body?.target_group_ids_json !== undefined
        ? req.body.target_group_ids_json
        : req.body?.target_group_ids;
    const normalizedTargets = normalizeOptionalIdArrayJson(
      targetGroupIdsRaw,
      'target_group_ids_json'
    );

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
      target_group_ids_json:
        normalizedTargets !== undefined ? normalizedTargets : existing.target_group_ids_json,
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
       SET title = ?, event_type = ?, description = ?, image_url = ?, target_group_ids_json = ?, start_date = ?, end_date = ?,
           location = ?, capacity = ?, price_member_cents = ?, price_non_member_cents = ?,
           family_discount_percent = ?, requires_authorization = ?, active = ?
       WHERE id = ?`
    ).run(
      fields.title,
      fields.event_type,
      fields.description,
      fields.image_url,
      fields.target_group_ids_json,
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
    res.json({ event: formatEventRow(event) });
  })
);

const CALENDAR_EVENT_TYPES = ['cours', 'sortie', 'stage', 'evenement_special'];
const COACH_ALLOWED_EVENT_TYPES = ['cours', 'sortie', 'stage'];

function resolveSessionGroupId(db, explicitGroupId, targetGroupIds) {
  if (explicitGroupId !== null && explicitGroupId !== undefined && Number(explicitGroupId) > 0) {
    return Number(explicitGroupId);
  }
  if (Array.isArray(targetGroupIds) && targetGroupIds.length > 0) {
    return Number(targetGroupIds[0]);
  }
  const fallback = db.prepare('SELECT id FROM course_groups ORDER BY id ASC LIMIT 1').get();
  return fallback ? fallback.id : null;
}

router.get(
  '/calendar',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier', 'encadrant'),
  (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT e.*,
                cg.name AS group_name,
                cg.slug AS group_slug,
                COALESCE((
                  SELECT COUNT(*) FROM event_registrations r
                  WHERE r.event_id = e.id AND r.status != 'cancelled'
                ), 0) AS registrations_count,
                COALESCE((
                  SELECT SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
                  FROM attendance a
                  WHERE a.session_id = e.linked_session_id
                ), 0) AS present_count,
                COALESCE((
                  SELECT SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END)
                  FROM attendance a
                  WHERE a.session_id = e.linked_session_id
                ), 0) AS absent_count,
                COALESCE((
                  SELECT SUM(CASE WHEN a.status = 'excused' THEN 1 ELSE 0 END)
                  FROM attendance a
                  WHERE a.session_id = e.linked_session_id
                ), 0) AS excused_count
         FROM events e
         LEFT JOIN course_groups cg ON cg.id = e.group_id
         ORDER BY e.start_date ASC, COALESCE(e.start_time, '') ASC, e.id ASC`
      )
      .all();

    const today = new Date().toISOString().slice(0, 10);
    let upcomingCount = 0;
    let presentTotal = 0;
    let absentTotal = 0;
    let excusedTotal = 0;

    const items = rows.map((row) => {
      if (row.start_date >= today) {
        upcomingCount += 1;
      }
      const presentCount = Number(row.present_count || 0);
      const absentCount = Number(row.absent_count || 0);
      const excusedCount = Number(row.excused_count || 0);
      presentTotal += presentCount;
      absentTotal += absentCount;
      excusedTotal += excusedCount;

      return {
        ...formatEventRow(row),
        present_count: presentCount,
        absent_count: absentCount,
        excused_count: excusedCount,
        registrations_count: Number(row.registrations_count || 0),
      };
    });

    const attendanceTotal = presentTotal + absentTotal + excusedTotal;
    const attendanceRate =
      attendanceTotal > 0 ? Math.round((presentTotal / attendanceTotal) * 100) : 0;
    const absenceRate =
      attendanceTotal > 0 ? Math.round((absentTotal / attendanceTotal) * 100) : 0;

    res.json({
      items,
      stats: {
        total_items: items.length,
        upcoming_count: upcomingCount,
        attendance_total: attendanceTotal,
        present_total: presentTotal,
        absent_total: absentTotal,
        attendance_rate: attendanceRate,
        absence_rate: absenceRate,
      },
    });
  }
);

router.post(
  '/calendar',
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const title = String(req.body?.title || '').trim();
    const eventType = String(req.body?.event_type || 'stage').trim();
    const isOnlyCoach = !userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (isOnlyCoach && !COACH_ALLOWED_EVENT_TYPES.includes(eventType)) {
      throw new AppError(403, 'Un encadrant ne peut créer que des cours, sorties ou stages.');
    }
    if (isOnlyCoach && parseBooleanFlag(req.body?.notify_email)) {
      throw new AppError(403, 'Seuls le bureau et les administrateurs peuvent envoyer un email groupé.');
    }
    const description = req.body?.description ? String(req.body.description).trim() : null;
    const startDate = String(req.body?.start_date || '').trim();
    const endDate = req.body?.end_date ? String(req.body.end_date).trim() : startDate;
    const startTime = req.body?.start_time ? String(req.body.start_time).trim() : null;
    const endTime = req.body?.end_time ? String(req.body.end_time).trim() : null;
    const location = String(req.body?.location || '').trim();
    const locationType = String(req.body?.location_type || 'outdoor').trim();
    // Règles strictes par type :
    // - cours : toujours privé (non public), appel obligatoire (1), sans inscription ('none')
    // - sortie : réservée aux membres (is_public = option info uniquement, pas de tarif non-adhérent)
    // - stage : public par défaut, billetterie ou RSVP
    // - evenement_special : entièrement paramétrable
    const isPublic =
      eventType === 'cours'
        ? 0
        : req.body?.is_public !== undefined
          ? parseBooleanFlag(req.body.is_public)
            ? 1
            : 0
          : eventType === 'sortie'
            ? 0
            : 1;
    const registrationMode =
      eventType === 'cours'
        ? 'none'
        : req.body?.registration_mode
          ? String(req.body.registration_mode).trim()
          : eventType === 'sortie'
            ? 'rsvp'
            : 'ticket';
    const enableAttendance =
      eventType === 'cours'
        ? 1
        : req.body?.enable_attendance !== undefined
          ? parseBooleanFlag(req.body.enable_attendance)
            ? 1
            : 0
          : eventType === 'sortie'
            ? 1
            : 0;
    const capacity = Number(req.body?.capacity ?? 30);
    const priceMemberCents = registrationMode === 'ticket' ? Number(req.body?.price_member_cents ?? 0) : 0;
    const priceNonMemberCents =
      registrationMode === 'ticket' && eventType !== 'sortie'
        ? Number(req.body?.price_non_member_cents ?? 0)
        : 0;
    const familyDiscountPercent =
      registrationMode === 'ticket' ? Number(req.body?.family_discount_percent ?? 0) : 0;
    const requiresAuthorization = req.body?.requires_authorization ? 1 : 0;
    const imageUrl =
      req.body?.image_url !== undefined && req.body?.image_url !== null
        ? String(req.body.image_url).trim() || null
        : null;
    const notifyEmail = parseBooleanFlag(req.body?.notify_email);

    const targetGroupIdsRaw =
      req.body?.target_group_ids_json !== undefined
        ? req.body.target_group_ids_json
        : req.body?.target_group_ids;
    const targetGroupIdsJson =
      normalizeOptionalIdArrayJson(targetGroupIdsRaw, 'target_group_ids') ?? null;
    const targetGroupIds = parseIdArrayJson(targetGroupIdsJson);
    const explicitGroupId = req.body?.group_id ? Number(req.body.group_id) : null;

    if (!title || !startDate || !location) {
      throw new AppError(400, 'Titre, date de début et lieu sont obligatoires.');
    }
    if (!CALENDAR_EVENT_TYPES.includes(eventType)) {
      throw new AppError(400, 'Type d’événement invalide.');
    }
    if (!['outdoor', 'indoor'].includes(locationType)) {
      throw new AppError(400, 'Type de lieu invalide (outdoor ou indoor).');
    }

    const db = getDb();
    const baseSlug = slugify(req.body?.slug || title) || `event-${Date.now()}`;
    const isRecurring = eventType === 'cours' && parseBooleanFlag(req.body?.is_recurring);
    const frequency = req.body?.recurrence_frequency === 'biweekly' ? 'biweekly' : 'weekly';
    const recurrenceUntil = req.body?.recurrence_until ? String(req.body.recurrence_until).trim().slice(0, 10) : '';
    const requestedCount = Math.min(52, Math.max(1, Number(req.body?.recurrence_count || 10)));
    const skipHolidays = isRecurring && parseBooleanFlag(req.body?.skip_holidays);
    const holidayZone = ['A', 'B', 'C'].includes(req.body?.holiday_zone) ? req.body.holiday_zone : 'C';

    const addDaysIso = (isoStr, daysToAdd) => {
      const [y, m, d] = isoStr.split('-').map(Number);
      const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
      dt.setUTCDate(dt.getUTCDate() + daysToAdd);
      return dt.toISOString().slice(0, 10);
    };
    const diffDays = (() => {
      if (!endDate || endDate === startDate) return 0;
      const a = new Date(`${startDate}T00:00:00Z`).getTime();
      const b = new Date(`${endDate}T00:00:00Z`).getTime();
      return Number.isFinite(a) && Number.isFinite(b) && b > a ? Math.round((b - a) / 86400000) : 0;
    })();

    const recurringPlan = isRecurring
      ? generateRecurringDates({
          startDate,
          frequency,
          recurrenceUntil,
          recurrenceCount: requestedCount,
          skipHolidays,
          holidayZone,
        })
      : { dates: [startDate], skipped: [] };
    const occurrenceDates = recurringPlan.dates;
    const skippedHolidaysCount = recurringPlan.skipped.length;

    const sessionGroupId = resolveSessionGroupId(db, explicitGroupId, targetGroupIds);
    const storedGroupId = explicitGroupId || (eventType === 'cours' ? sessionGroupId : null);
    const seriesId =
      isRecurring && occurrenceDates.length > 1
        ? `ser_${crypto.randomBytes(6).toString('hex')}`
        : null;

    const createdEventIds = [];
    const createdSessionIds = [];
    const tx = db.transaction(() => {
      for (let i = 0; i < occurrenceDates.length; i += 1) {
        const occStart = occurrenceDates[i];
        const occEnd = diffDays > 0 ? addDaysIso(occStart, diffDays) : occStart;
        let occSlug = i === 0 ? baseSlug : `${baseSlug}-${occStart}`;
        if (db.prepare('SELECT id FROM events WHERE slug = ?').get(occSlug)) {
          occSlug = `${occSlug}-${crypto.randomBytes(2).toString('hex')}`;
        }

        let linkedSessionId = null;
        if (enableAttendance && sessionGroupId) {
          const sessionInfo = db
            .prepare(
              `INSERT INTO planning_sessions
                 (group_id, title, session_date, start_time, end_time, location_type, meeting_point, notes, created_by)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              sessionGroupId,
              title,
              occStart,
              startTime || '18:00',
              endTime || '20:00',
              locationType,
              location,
              description,
              req.user.id
            );
          linkedSessionId = Number(sessionInfo.lastInsertRowid);
          createdSessionIds.push(linkedSessionId);
        }

        const info = db
          .prepare(
            `INSERT INTO events
               (slug, title, event_type, description, image_url, target_group_ids_json,
                start_date, end_date, start_time, end_time, location, location_type,
                is_public, registration_mode, enable_attendance, group_id, linked_session_id,
                capacity, price_member_cents, price_non_member_cents, family_discount_percent,
                requires_authorization, series_id, active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
          )
          .run(
            occSlug,
            title,
            eventType,
            description,
            imageUrl,
            targetGroupIdsJson,
            occStart,
            occEnd,
            startTime,
            endTime,
            location,
            locationType,
            isPublic,
            registrationMode,
            enableAttendance,
            storedGroupId,
            linkedSessionId,
            Math.max(1, capacity),
            Math.max(0, priceMemberCents),
            Math.max(0, priceNonMemberCents),
            Math.min(100, Math.max(0, familyDiscountPercent)),
            requiresAuthorization,
            seriesId
          );
        createdEventIds.push(Number(info.lastInsertRowid));
      }
    });

    tx();

    for (const sid of createdSessionIds) {
      notifyCourseSync(sid, { db });
    }

    const createdEventId = createdEventIds[0];

    if (notifyEmail) {
      const recipients = targetGroupIds.length
        ? db
            .prepare(
              `SELECT DISTINCT u.email, u.first_name
               FROM memberships m
               JOIN users u ON u.id = m.user_id
               WHERE m.status = 'active'
                 AND u.email IS NOT NULL
                 AND u.email != ''
                 AND m.group_id IN (${targetGroupIds.map(() => '?').join(',')})`
            )
            .all(...targetGroupIds)
        : db
            .prepare(
              `SELECT DISTINCT u.email, u.first_name
               FROM memberships m
               JOIN users u ON u.id = m.user_id
               WHERE m.status = 'active'
                 AND u.email IS NOT NULL
                 AND u.email != ''`
            )
            .all();

      const timeLabel = startTime ? ` (${startTime}${endTime ? ` - ${endTime}` : ''})` : '';
      void (async () => {
        for (const recipient of recipients) {
          try {
            await sendTransactionalEmail({
              to: recipient.email,
              subject: `Invitation AMP : ${title}`,
              templateCode: 'calendar_invitation',
              html: `<p>Bonjour ${recipient.first_name || ''},</p>
<p>Un nouvel événement vient d'être ajouté à votre calendrier AMP : <strong>${title}</strong>.</p>
<p>Date : <strong>${startDate}${timeLabel}</strong><br/>Lieu : <strong>${location}</strong></p>
${description ? `<p>${description}</p>` : ''}`,
            });
          } catch {
            // Best-effort non-blocking email delivery
          }
        }
      })();
    }

    const item = db.prepare('SELECT * FROM events WHERE id = ?').get(createdEventId);
    res.status(201).json({
      item: formatEventRow(item),
      createdCount: createdEventIds.length,
      skippedHolidaysCount,
    });
  })
);

router.put(
  '/calendar/:id',
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const eventId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    if (!existing) {
      throw new AppError(404, 'Événement introuvable.');
    }
    const isOnlyCoach = !userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (isOnlyCoach && !COACH_ALLOWED_EVENT_TYPES.includes(existing.event_type)) {
      throw new AppError(403, 'Un encadrant ne peut modifier que des cours, sorties ou stages.');
    }

    const targetGroupIdsRaw =
      req.body?.target_group_ids_json !== undefined
        ? req.body.target_group_ids_json
        : req.body?.target_group_ids;
    const normalizedTargets = normalizeOptionalIdArrayJson(
      targetGroupIdsRaw,
      'target_group_ids'
    );

    const nextEventType =
      req.body?.event_type !== undefined
        ? String(req.body.event_type).trim()
        : existing.event_type;
    if (!CALENDAR_EVENT_TYPES.includes(nextEventType)) {
      throw new AppError(400, 'Type d’événement invalide.');
    }
    if (isOnlyCoach && !COACH_ALLOWED_EVENT_TYPES.includes(nextEventType)) {
      throw new AppError(403, 'Un encadrant ne peut pas changer le type vers un événement spécial.');
    }

    const nextLocationType =
      req.body?.location_type !== undefined
        ? String(req.body.location_type).trim()
        : existing.location_type || 'outdoor';
    if (!['outdoor', 'indoor'].includes(nextLocationType)) {
      throw new AppError(400, 'Type de lieu invalide (outdoor ou indoor).');
    }

    const nextTargetGroupIdsJson =
      normalizedTargets !== undefined ? normalizedTargets : existing.target_group_ids_json;
    const nextTargetGroupIds = parseIdArrayJson(nextTargetGroupIdsJson);
    const nextGroupId =
      req.body?.group_id !== undefined
        ? req.body.group_id
          ? Number(req.body.group_id)
          : null
        : existing.group_id;

    const nextEnableAttendance =
      nextEventType === 'cours'
        ? 1
        : req.body?.enable_attendance !== undefined
          ? parseBooleanFlag(req.body.enable_attendance)
            ? 1
            : 0
          : existing.enable_attendance;

    const nextIsPublic =
      nextEventType === 'cours'
        ? 0
        : req.body?.is_public !== undefined
          ? parseBooleanFlag(req.body.is_public)
            ? 1
            : 0
          : existing.is_public;

    const nextRegistrationMode =
      nextEventType === 'cours'
        ? 'none'
        : req.body?.registration_mode !== undefined
          ? String(req.body.registration_mode).trim()
          : existing.registration_mode;

    const fields = {
      title: req.body?.title !== undefined ? String(req.body.title).trim() : existing.title,
      event_type: nextEventType,
      description:
        req.body?.description !== undefined
          ? req.body.description
            ? String(req.body.description).trim()
            : null
          : existing.description,
      image_url:
        req.body?.image_url !== undefined
          ? req.body.image_url !== null
            ? String(req.body.image_url).trim() || null
            : null
          : existing.image_url,
      target_group_ids_json: nextTargetGroupIdsJson,
      start_date:
        req.body?.start_date !== undefined
          ? String(req.body.start_date).trim()
          : existing.start_date,
      end_date:
        req.body?.end_date !== undefined
          ? req.body.end_date
            ? String(req.body.end_date).trim()
            : null
          : existing.end_date,
      start_time:
        req.body?.start_time !== undefined
          ? req.body.start_time
            ? String(req.body.start_time).trim()
            : null
          : existing.start_time,
      end_time:
        req.body?.end_time !== undefined
          ? req.body.end_time
            ? String(req.body.end_time).trim()
            : null
          : existing.end_time,
      location:
        req.body?.location !== undefined ? String(req.body.location).trim() : existing.location,
      location_type: nextLocationType,
      is_public: nextIsPublic,
      registration_mode: nextRegistrationMode,
      enable_attendance: nextEnableAttendance,
      group_id: nextGroupId,
      capacity:
        req.body?.capacity !== undefined ? Math.max(1, Number(req.body.capacity)) : existing.capacity,
      price_member_cents:
        req.body?.price_member_cents !== undefined
          ? Math.max(0, Number(req.body.price_member_cents))
          : existing.price_member_cents,
      price_non_member_cents:
        req.body?.price_non_member_cents !== undefined
          ? Math.max(0, Number(req.body.price_non_member_cents))
          : existing.price_non_member_cents,
      family_discount_percent:
        req.body?.family_discount_percent !== undefined
          ? Math.min(100, Math.max(0, Number(req.body.family_discount_percent)))
          : existing.family_discount_percent,
      requires_authorization:
        req.body?.requires_authorization !== undefined
          ? req.body.requires_authorization
            ? 1
            : 0
          : existing.requires_authorization,
      active:
        req.body?.active !== undefined ? (parseBooleanFlag(req.body.active) ? 1 : 0) : existing.active,
    };

    const editScope = ['single', 'following', 'all'].includes(req.body?.edit_scope)
      ? req.body.edit_scope
      : 'single';
    const targetOccurrences =
      existing.series_id && editScope !== 'single'
        ? editScope === 'following'
          ? db
              .prepare('SELECT * FROM events WHERE series_id = ? AND start_date >= ? ORDER BY start_date ASC')
              .all(existing.series_id, existing.start_date)
          : db
              .prepare('SELECT * FROM events WHERE series_id = ? ORDER BY start_date ASC')
              .all(existing.series_id)
        : [existing];

    const updatedSessionIds = [];
    const tx = db.transaction(() => {
      const sessionGroupId = resolveSessionGroupId(db, fields.group_id, nextTargetGroupIds);

      for (const occ of targetOccurrences) {
        const isCurrent = occ.id === eventId;
        const occStartDate = isCurrent ? fields.start_date : occ.start_date;
        const occEndDate = isCurrent ? fields.end_date : occ.end_date;
        let linkedSessionId = occ.linked_session_id;

        if (linkedSessionId) {
          const existingSession = db
            .prepare('SELECT * FROM planning_sessions WHERE id = ?')
            .get(linkedSessionId);
          if (existingSession) {
            db.prepare(
              `UPDATE planning_sessions
               SET group_id = ?, title = ?, session_date = ?, start_time = ?, end_time = ?,
                   location_type = ?, meeting_point = ?, notes = ?
               WHERE id = ?`
            ).run(
              sessionGroupId || existingSession.group_id,
              fields.title,
              occStartDate,
              fields.start_time || existingSession.start_time || '18:00',
              fields.end_time || existingSession.end_time || '20:00',
              fields.location_type,
              fields.location,
              fields.description,
              linkedSessionId
            );
          }
        } else if ((fields.enable_attendance || fields.event_type === 'cours') && sessionGroupId) {
          const sessionInfo = db
            .prepare(
              `INSERT INTO planning_sessions
                 (group_id, title, session_date, start_time, end_time, location_type, meeting_point, notes, created_by)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              sessionGroupId,
              fields.title,
              occStartDate,
              fields.start_time || '18:00',
              fields.end_time || '20:00',
              fields.location_type,
              fields.location,
              fields.description,
              req.user.id
            );
          linkedSessionId = Number(sessionInfo.lastInsertRowid);
        }
        if (linkedSessionId) {
          updatedSessionIds.push(linkedSessionId);
        }

        db.prepare(
          `UPDATE events
           SET title = ?, event_type = ?, description = ?, image_url = ?, target_group_ids_json = ?,
               start_date = ?, end_date = ?, start_time = ?, end_time = ?, location = ?, location_type = ?,
               is_public = ?, registration_mode = ?, enable_attendance = ?, group_id = ?, linked_session_id = ?,
               capacity = ?, price_member_cents = ?, price_non_member_cents = ?,
               family_discount_percent = ?, requires_authorization = ?, active = ?
           WHERE id = ?`
        ).run(
          fields.title,
          fields.event_type,
          fields.description,
          fields.image_url,
          fields.target_group_ids_json,
          occStartDate,
          occEndDate,
          fields.start_time,
          fields.end_time,
          fields.location,
          fields.location_type,
          fields.is_public,
          fields.registration_mode,
          fields.enable_attendance,
          fields.group_id,
          linkedSessionId,
          fields.capacity,
          fields.price_member_cents,
          fields.price_non_member_cents,
          fields.family_discount_percent,
          fields.requires_authorization,
          fields.active,
          occ.id
        );
      }
    });

    tx();

    for (const sid of updatedSessionIds) {
      notifyCourseSync(sid, { db });
    }

    const item = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    res.json({ item: formatEventRow(item), updatedCount: targetOccurrences.length });
  })
);

router.delete(
  '/calendar/:id',
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const eventId = Number(req.params.id);
    const scope = ['single', 'following', 'all'].includes(req.query?.scope)
      ? req.query.scope
      : 'single';
    const db = getDb();
    const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    if (!existing) {
      throw new AppError(404, 'Événement introuvable.');
    }
    const isOnlyCoach = !userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (isOnlyCoach && !COACH_ALLOWED_EVENT_TYPES.includes(existing.event_type)) {
      throw new AppError(403, 'Un encadrant ne peut supprimer que des cours, sorties ou stages.');
    }

    const targets =
      existing.series_id && scope !== 'single'
        ? scope === 'following'
          ? db
              .prepare('SELECT * FROM events WHERE series_id = ? AND start_date >= ?')
              .all(existing.series_id, existing.start_date)
          : db.prepare('SELECT * FROM events WHERE series_id = ?').all(existing.series_id)
        : [existing];

    const deletedSessions = [];
    const tx = db.transaction(() => {
      for (const occ of targets) {
        const linkedSession = occ.linked_session_id
          ? db.prepare('SELECT * FROM planning_sessions WHERE id = ?').get(occ.linked_session_id)
          : null;
        moveToTrash(db, {
          entityType: 'event',
          entityId: occ.id,
          title: `${occ.title} (${occ.start_date})`,
          actionType: 'delete',
          snapshot: { event: occ, session: linkedSession },
          user: req.user,
        });
        db.prepare('DELETE FROM events WHERE id = ?').run(occ.id);
        if (occ.linked_session_id) {
          db.prepare('DELETE FROM planning_sessions WHERE id = ?').run(occ.linked_session_id);
          if (linkedSession) deletedSessions.push(linkedSession);
        }
      }
    });
    tx();

    for (const sess of deletedSessions) {
      notifyCourseSync(sess.id, { db, snapshot: sess });
    }

    res.json({ deleted: true, id: eventId, deletedCount: targets.length });
  })
);

router.post(
  '/products',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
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
    const galleryInput = Array.isArray(req.body?.gallery)
      ? req.body.gallery.map((u) => String(u || '').trim()).filter(Boolean)
      : [];
    const resolvedImageUrl = imageUrl || galleryInput[0] || null;
    if (resolvedImageUrl && !galleryInput.includes(resolvedImageUrl)) {
      galleryInput.unshift(resolvedImageUrl);
    }
    const galleryJson = galleryInput.length > 0 ? JSON.stringify(galleryInput) : null;

    const tx = db.transaction(() => {
      const prodInfo = db
        .prepare(
          `INSERT INTO products (slug, name, category, description, price_cents, image_url, gallery_json, active)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(slug, name, category, description, Math.round(priceCents), resolvedImageUrl, galleryJson);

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
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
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
      let galleryJson = existing.gallery_json ?? null;
      let effectiveImageUrl = imageUrl;
      if (Array.isArray(req.body?.gallery)) {
        const cleanGallery = req.body.gallery.map((u) => String(u || '').trim()).filter(Boolean);
        if (!effectiveImageUrl && cleanGallery.length > 0) {
          effectiveImageUrl = cleanGallery[0];
        } else if (effectiveImageUrl && !cleanGallery.includes(effectiveImageUrl) && req.body?.image_url !== null) {
          cleanGallery.unshift(effectiveImageUrl);
        }
        galleryJson = cleanGallery.length > 0 ? JSON.stringify(cleanGallery) : null;
      }
      const active =
        req.body?.active !== undefined ? (req.body.active ? 1 : 0) : existing.active;

      db.prepare(
        'UPDATE products SET name = ?, description = ?, price_cents = ?, image_url = ?, gallery_json = ?, active = ? WHERE id = ?'
      ).run(name, description, priceCents, effectiveImageUrl, galleryJson, active, productId);

      if (Array.isArray(req.body?.variants)) {
        const keepIds = req.body.variants
          .map((v) => (v.id ? Number(v.id) : null))
          .filter((id) => Number.isInteger(id) && id > 0);
        const existingVariants = db
          .prepare('SELECT id FROM product_variants WHERE product_id = ?')
          .all(productId);
        for (const ev of existingVariants) {
          if (!keepIds.includes(ev.id)) {
            const usedInOrder = db
              .prepare('SELECT COUNT(*) AS c FROM order_items WHERE variant_id = ?')
              .get(ev.id).c;
            if (usedInOrder > 0) {
              db.prepare('UPDATE product_variants SET stock = 0 WHERE id = ?').run(ev.id);
            } else {
              db.prepare('DELETE FROM product_variants WHERE id = ? AND product_id = ?').run(
                ev.id,
                productId
              );
            }
          }
        }
        for (const v of req.body.variants) {
          if (v.id) {
            const stock = Math.max(0, Math.round(Number(v.stock ?? 0)));
            db.prepare(
              'UPDATE product_variants SET stock = ?, label = COALESCE(?, label) WHERE id = ? AND product_id = ?'
            ).run(stock, v.label || null, Number(v.id), productId);
          } else if (v.label && String(v.label).trim()) {
            const stock = Math.max(0, Math.round(Number(v.stock ?? 0)));
            const sku = `${existing.slug}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
            db.prepare(
              'INSERT INTO product_variants (product_id, label, sku, stock) VALUES (?, ?, ?, ?)'
            ).run(productId, String(v.label).trim(), sku, stock);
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

router.delete(
  '/products/:id',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const productId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    if (!existing) {
      throw new AppError(404, 'Produit introuvable.');
    }

    const orderCount = db
      .prepare('SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?')
      .get(productId).c;

    if (orderCount > 0) {
      moveToTrash(db, {
        entityType: 'product',
        entityId: productId,
        title: `Produit archivé : ${existing.name}`,
        actionType: 'archive',
        snapshot: { archived: true, product: existing },
        user: req.user,
      });
      db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(productId);
      return res.json({ ok: true, archived: true });
    }

    const variants = db.prepare('SELECT * FROM product_variants WHERE product_id = ?').all(productId);
    moveToTrash(db, {
      entityType: 'product',
      entityId: productId,
      title: `Produit : ${existing.name}`,
      actionType: 'delete',
      snapshot: { archived: false, product: existing, variants },
      user: req.user,
    });

    const tx = db.transaction(() => {
      db.prepare('DELETE FROM product_variants WHERE product_id = ?').run(productId);
      db.prepare('DELETE FROM products WHERE id = ?').run(productId);
    });
    tx();

    return res.json({ ok: true, archived: false });
  })
);

router.get(
  '/orders',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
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
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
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
        moveToTrash(db, {
          entityType: 'order_cancel',
          entityId: orderId,
          title: `Commande #${orderId} annulée (${order.first_name})`,
          actionType: 'cancel',
          snapshot: { previous_status: order.status },
          user: req.user,
        });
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
        subject: `Commande AMP #${orderId} prête pour retrait aux cours`,
        templateCode: 'order_ready',
        html: renderAmpEmailHtml({
          eyebrow: 'Boutique officielle',
          title: 'Votre commande est prête',
          bodyHtml: `<p>Bonjour <strong>${escapeHtml(order.first_name)}</strong>,</p>
<p>Votre commande <strong>#${orderId}</strong> est prête !</p>
${renderEmailNoticeBox({
  tone: 'warning',
  title: 'Remise en main propre',
  bodyHtml: `Présentez votre nom aux encadrants lors de votre prochain entraînement hebdomadaire pour récupérer vos articles${
    order.pickup_note ? ` (${escapeHtml(order.pickup_note)})` : ''
  }.`,
})}`,
          ctaLabel: 'Voir mes commandes',
          ctaUrl: '/espace-membre',
        }),
      });
    }

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    res.json({ order: updated });
  })
);

router.get(
  '/promos',
  requireRole('administrateur', 'president', 'tresorier'),
  (_req, res) => {
    const db = getDb();
    const promos = db.prepare('SELECT * FROM promo_codes ORDER BY id DESC').all().map(formatPromoRow);
    res.json({ promos });
  }
);

router.post(
  '/promos',
  requireRole('administrateur', 'president', 'tresorier'),
  asyncHandler(async (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const kind = String(req.body?.kind || 'promo').trim();
    const discountType = String(req.body?.discount_type || 'fixed').trim();
    const discountValue = Math.round(Number(req.body?.discount_value));
    const maxUses = parseOptionalPositiveInt(req.body?.max_uses, 'max_uses') ?? null;
    const maxUsesPerUser =
      parseOptionalPositiveInt(req.body?.max_uses_per_user, 'max_uses_per_user') ?? null;
    const validFrom = parseOptionalPromoDate(req.body?.valid_from, 'valid_from');
    const expiresAt = parseOptionalPromoDate(req.body?.expires_at, 'expires_at');
    const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : 1;

    const applicableGroupIdsJson =
      normalizeOptionalIdArrayJson(
        req.body?.applicable_group_ids_json !== undefined
          ? req.body.applicable_group_ids_json
          : req.body?.applicable_group_ids,
        'applicable_group_ids_json'
      ) ?? null;
    const applicableEventIdsJson =
      normalizeOptionalIdArrayJson(
        req.body?.applicable_event_ids_json !== undefined
          ? req.body.applicable_event_ids_json
          : req.body?.applicable_event_ids,
        'applicable_event_ids_json'
      ) ?? null;
    const applicableProductIdsJson =
      normalizeOptionalIdArrayJson(
        req.body?.applicable_product_ids_json !== undefined
          ? req.body.applicable_product_ids_json
          : req.body?.applicable_product_ids,
        'applicable_product_ids_json'
      ) ?? null;
    const applicableSurfacesJson =
      normalizeOptionalStringArrayJson(
        req.body?.applicable_surfaces_json !== undefined
          ? req.body.applicable_surfaces_json
          : req.body?.applicable_surfaces,
        ['membership', 'event', 'shop'],
        'applicable_surfaces_json'
      ) ?? null;
    const applicableUserIdsJson =
      normalizeOptionalIdArrayJson(
        req.body?.applicable_user_ids_json !== undefined
          ? req.body.applicable_user_ids_json
          : req.body?.applicable_user_ids,
        'applicable_user_ids_json'
      ) ?? null;
    const applicableAgeCategory = parseOptionalAgeCategory(req.body?.applicable_age_category) ?? null;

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
    validatePromoDateRange(validFrom, expiresAt);

    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO promo_codes (
           code, kind, discount_type, discount_value, max_uses, max_uses_per_user,
           active, valid_from, expires_at,
           applicable_group_ids_json, applicable_event_ids_json, applicable_product_ids_json,
           applicable_surfaces_json, applicable_user_ids_json, applicable_age_category
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        kind,
        discountType,
        discountValue,
        maxUses,
        maxUsesPerUser,
        active,
        validFrom,
        expiresAt,
        applicableGroupIdsJson,
        applicableEventIdsJson,
        applicableProductIdsJson,
        applicableSurfacesJson,
        applicableUserIdsJson,
        applicableAgeCategory
      );

    const promo = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ promo: formatPromoRow(promo) });
  })
);

router.put(
  '/promos/:id',
  requireRole('administrateur', 'president', 'tresorier'),
  asyncHandler(async (req, res) => {
    const promoId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(promoId);
    if (!existing) {
      throw new AppError(404, 'Code promo introuvable.');
    }

    const kind = req.body?.kind !== undefined ? String(req.body.kind).trim() : existing.kind;
    if (!['pass_sport', 'coup_de_pouce', 'promo'].includes(kind)) {
      throw new AppError(400, 'Type de code invalide.');
    }

    const discountType =
      req.body?.discount_type !== undefined
        ? String(req.body.discount_type).trim()
        : existing.discount_type;
    if (!['fixed', 'percent'].includes(discountType)) {
      throw new AppError(400, "discount_type doit être 'fixed' ou 'percent'.");
    }

    const discountValue =
      req.body?.discount_value !== undefined
        ? Math.round(Number(req.body.discount_value))
        : existing.discount_value;
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      throw new AppError(400, 'Valeur de réduction invalide.');
    }
    if (discountType === 'percent' && discountValue > 100) {
      throw new AppError(400, 'Une réduction en pourcentage ne peut dépasser 100 %.');
    }

    const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : existing.active;
    const parsedMaxUses = parseOptionalPositiveInt(req.body?.max_uses, 'max_uses');
    const maxUses = parsedMaxUses !== undefined ? parsedMaxUses : existing.max_uses;

    const parsedMaxUsesPerUser = parseOptionalPositiveInt(
      req.body?.max_uses_per_user,
      'max_uses_per_user'
    );
    const maxUsesPerUser =
      parsedMaxUsesPerUser !== undefined ? parsedMaxUsesPerUser : existing.max_uses_per_user;

    const validFrom =
      req.body?.valid_from !== undefined
        ? parseOptionalPromoDate(req.body.valid_from, 'valid_from')
        : existing.valid_from;
    const expiresAt =
      req.body?.expires_at !== undefined
        ? parseOptionalPromoDate(req.body.expires_at, 'expires_at')
        : existing.expires_at;
    validatePromoDateRange(validFrom, expiresAt);

    const nextGroupIds = normalizeOptionalIdArrayJson(
      req.body?.applicable_group_ids_json !== undefined
        ? req.body.applicable_group_ids_json
        : req.body?.applicable_group_ids,
      'applicable_group_ids_json'
    );
    const nextEventIds = normalizeOptionalIdArrayJson(
      req.body?.applicable_event_ids_json !== undefined
        ? req.body.applicable_event_ids_json
        : req.body?.applicable_event_ids,
      'applicable_event_ids_json'
    );
    const nextProductIds = normalizeOptionalIdArrayJson(
      req.body?.applicable_product_ids_json !== undefined
        ? req.body.applicable_product_ids_json
        : req.body?.applicable_product_ids,
      'applicable_product_ids_json'
    );
    const nextSurfaces = normalizeOptionalStringArrayJson(
      req.body?.applicable_surfaces_json !== undefined
        ? req.body.applicable_surfaces_json
        : req.body?.applicable_surfaces,
      ['membership', 'event', 'shop'],
      'applicable_surfaces_json'
    );
    const nextUserIds = normalizeOptionalIdArrayJson(
      req.body?.applicable_user_ids_json !== undefined
        ? req.body.applicable_user_ids_json
        : req.body?.applicable_user_ids,
      'applicable_user_ids_json'
    );
    const nextAgeCategory = parseOptionalAgeCategory(req.body?.applicable_age_category);

    db.prepare(
      `UPDATE promo_codes
       SET kind = ?, discount_type = ?, discount_value = ?,
           active = ?, max_uses = ?, max_uses_per_user = ?,
           valid_from = ?, expires_at = ?,
           applicable_group_ids_json = ?, applicable_event_ids_json = ?,
           applicable_product_ids_json = ?, applicable_surfaces_json = ?,
           applicable_user_ids_json = ?, applicable_age_category = ?
       WHERE id = ?`
    ).run(
      kind,
      discountType,
      discountValue,
      active,
      maxUses,
      maxUsesPerUser,
      validFrom,
      expiresAt,
      nextGroupIds !== undefined ? nextGroupIds : existing.applicable_group_ids_json,
      nextEventIds !== undefined ? nextEventIds : existing.applicable_event_ids_json,
      nextProductIds !== undefined ? nextProductIds : existing.applicable_product_ids_json,
      nextSurfaces !== undefined ? nextSurfaces : existing.applicable_surfaces_json,
      nextUserIds !== undefined ? nextUserIds : existing.applicable_user_ids_json,
      nextAgeCategory !== undefined ? nextAgeCategory : existing.applicable_age_category,
      promoId
    );
    const promo = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(promoId);
    res.json({ promo: formatPromoRow(promo) });
  })
);

router.delete(
  '/promos/:id',
  requireRole('administrateur', 'president', 'tresorier'),
  asyncHandler(async (req, res) => {
    const promoId = Number(req.params.id);
    if (!Number.isInteger(promoId) || promoId <= 0) {
      throw new AppError(400, 'Identifiant de code promo invalide.');
    }
    const db = getDb();
    const existing = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(promoId);
    if (!existing) {
      throw new AppError(404, 'Code promo introuvable.');
    }
    moveToTrash(db, {
      entityType: 'promo',
      entityId: promoId,
      title: `Code promo : ${existing.code}`,
      actionType: 'delete',
      snapshot: { promo: existing },
      user: req.user,
    });
    db.prepare('DELETE FROM promo_codes WHERE id = ?').run(promoId);
    res.json({ ok: true });
  })
);

router.get(
  '/settings',
  requireRole('administrateur', 'president', 'tresorier'),
  (_req, res) => {
    res.json({
      settings: {
        stripe_pass_fees: getSetting('stripe_pass_fees', '0') === '1',
        current_season: getSetting('current_season', '2026-2027'),
        tshirt_option_price_cents: Number(getSetting('tshirt_option_price_cents', '2000')),
        aid_reference_season: getSetting('aid_reference_season', '2026-2027'),
        pass_sport_amount_cents: Number(getSetting('pass_sport_amount_cents', '5000')),
        coup_de_pouce_amount_cents: Number(getSetting('coup_de_pouce_amount_cents', '5000')),
        calculator_options: (() => {
          const raw = getSetting('calculator_options_json', '');
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) return parsed;
            } catch {}
          }
          return [
            { id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: Number(getSetting('tshirt_option_price_cents', '2000')), has_sizes: true, active: true },
          ];
        })(),
      },
    });
  }
);

router.put(
  '/settings',
  requireRole('administrateur', 'president', 'tresorier'),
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
    if (req.body?.tshirt_option_price_cents !== undefined) {
      const cents = Math.max(0, Math.round(Number(req.body.tshirt_option_price_cents) || 0));
      setSetting('tshirt_option_price_cents', String(cents));
    }
    if (req.body?.aid_reference_season) {
      setSetting('aid_reference_season', String(req.body.aid_reference_season).trim());
    }
    if (req.body?.pass_sport_amount_cents !== undefined) {
      setSetting('pass_sport_amount_cents', String(Math.max(0, Math.round(Number(req.body.pass_sport_amount_cents) || 0))));
    }
    if (req.body?.coup_de_pouce_amount_cents !== undefined) {
      setSetting('coup_de_pouce_amount_cents', String(Math.max(0, Math.round(Number(req.body.coup_de_pouce_amount_cents) || 0))));
    }
    if (Array.isArray(req.body?.calculator_options)) {
      const cleanOpts = req.body.calculator_options
        .map((o, idx) => ({
          id: String(o.id || `opt-${Date.now()}-${idx}`).trim(),
          label: String(o.label || 'Option').trim(),
          price_cents: Math.max(0, Math.round(Number(o.price_cents) || 0)),
          has_sizes: Boolean(o.has_sizes),
          active: o.active !== false,
        }))
        .filter((o) => o.label.length > 0);
      setSetting('calculator_options_json', JSON.stringify(cleanOpts));
      const tshirtOpt = cleanOpts.find((o) => o.id === 'tshirt-amp');
      if (tshirtOpt) {
        setSetting('tshirt_option_price_cents', String(tshirtOpt.price_cents));
      }
    }

    res.json({
      settings: {
        stripe_pass_fees: getSetting('stripe_pass_fees', '0') === '1',
        current_season: getSetting('current_season', '2026-2027'),
        tshirt_option_price_cents: Number(getSetting('tshirt_option_price_cents', '2000')),
        aid_reference_season: getSetting('aid_reference_season', '2026-2027'),
        pass_sport_amount_cents: Number(getSetting('pass_sport_amount_cents', '5000')),
        coup_de_pouce_amount_cents: Number(getSetting('coup_de_pouce_amount_cents', '5000')),
        calculator_options: (() => {
          const raw = getSetting('calculator_options_json', '');
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) return parsed;
            } catch {}
          }
          return [
            { id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: Number(getSetting('tshirt_option_price_cents', '2000')), has_sizes: true, active: true },
          ];
        })(),
      },
    });
  }
);

router.get(
  '/course-groups',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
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
  requireRole('administrateur', 'president', 'tresorier', 'secretaire'),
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
  requireRole('administrateur', 'president', 'tresorier', 'secretaire'),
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
  requireRole('administrateur', 'president', 'tresorier'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Identifiant de groupe invalide.');
    }

    const db = getDb();
    const tx = db.transaction(() => {
      const existing = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(id);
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

      const sessionsCount = db
        .prepare('SELECT COUNT(*) AS c FROM planning_sessions WHERE group_id = ?')
        .get(id).c;
      if (sessionsCount > 0) {
        throw new AppError(
          409,
          `Impossible de supprimer ce groupe de cours : ${sessionsCount} séance(s) de planning y sont rattachée(s).`
        );
      }

      const eventsCount = db
        .prepare('SELECT COUNT(*) AS c FROM events WHERE group_id = ?')
        .get(id).c;
      if (eventsCount > 0) {
        throw new AppError(
          409,
          `Impossible de supprimer ce groupe de cours : ${eventsCount} événement(s) y sont rattaché(s).`
        );
      }

      db.prepare('UPDATE users SET assigned_group_id = NULL WHERE assigned_group_id = ?').run(id);

      moveToTrash(db, {
        entityType: 'course_group',
        entityId: id,
        title: `Groupe : ${existing.name}`,
        actionType: 'delete',
        snapshot: { group: existing },
        user: req.user,
      });

      db.prepare('DELETE FROM course_groups WHERE id = ?').run(id);
    });

    tx();
    res.json({ ok: true });
  })
);

function escapeCsvCell(val) {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

router.get(
  '/members/export',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  (req, res) => {
    const db = getDb();
    const season = String(req.query.season || '').trim();
    const groupId = req.query.group_id ? Number(req.query.group_id) : null;
    const status = String(req.query.status || 'active').trim();
    const category = String(req.query.category || 'all').trim();
    const imageRights = String(req.query.image_rights || 'all').trim();
    const sort = String(req.query.sort || 'name').trim();
    const preset = String(req.query.preset || 'full').trim();
    const preview = String(req.query.preview || '') === '1';

    const where = ['1=1'];
    const params = [];

    if (season && season !== 'all') {
      where.push('m.season = ?');
      params.push(season);
    }
    if (groupId && Number.isInteger(groupId) && groupId > 0) {
      where.push('m.group_id = ?');
      params.push(groupId);
    }
    if (status && status !== 'all') {
      where.push('m.status = ?');
      params.push(status);
    }
    if (category === 'minor') {
      where.push('(m.minor_id IS NOT NULL OR m.is_adult_practitioner = 0)');
    } else if (category === 'adult') {
      where.push('(m.minor_id IS NULL AND m.is_adult_practitioner = 1)');
    }
    if (imageRights === 'accepted') {
      where.push('m.image_rights_accepted = 1');
    } else if (imageRights === 'refused') {
      where.push('m.image_rights_accepted = 0');
    }

    const lastNameExpr = "UPPER(COALESCE(mi.last_name, u.last_name, ''))";
    const firstNameExpr = "COALESCE(mi.first_name, u.first_name, '')";
    const dobExpr = "COALESCE(mi.birth_date, m.birth_date, u.birth_date, '')";

    let orderBy = `${lastNameExpr} ASC, ${firstNameExpr} ASC`;
    if (sort === 'group') {
      orderBy = `cg.name ASC, ${lastNameExpr} ASC, ${firstNameExpr} ASC`;
    } else if (sort === 'dob') {
      orderBy = `${dobExpr} ASC, ${lastNameExpr} ASC`;
    } else if (sort === 'created') {
      orderBy = `m.created_at DESC, m.id DESC`;
    }

    const rows = db
      .prepare(
        `SELECT m.*,
                u.email AS user_email, u.phone AS user_phone,
                u.first_name AS user_first_name, u.last_name AS user_last_name, u.birth_date AS user_birth_date, u.gender AS user_gender,
                mi.first_name AS minor_first_name, mi.last_name AS minor_last_name, mi.birth_date AS minor_birth_date, mi.gender AS minor_gender,
                mi.emergency_contact_name AS minor_emergency_name, mi.emergency_contact_phone AS minor_emergency_phone, mi.emergency_contact_relationship AS minor_emergency_rel,
                cg.name AS group_name
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN course_groups cg ON cg.id = m.group_id
         LEFT JOIN minors mi ON mi.id = m.minor_id
         WHERE ${where.join(' AND ')}
         ORDER BY ${orderBy}`
      )
      .all(...params);

    if (preview) {
      return res.json({ count: rows.length });
    }

    const mapped = rows.map((r) => {
      const isMinor = Boolean(r.minor_id || !r.is_adult_practitioner);
      const lastName = (r.minor_id ? r.minor_last_name : r.user_last_name) || '';
      const firstName = (r.minor_id ? r.minor_first_name : r.user_first_name) || '';
      const birthDate = (r.minor_id ? r.minor_birth_date : r.birth_date || r.user_birth_date) || '';
      const gender = (r.minor_id ? r.minor_gender : r.gender || r.user_gender) || '';
      const emergencyName = r.emergency_contact_name || r.minor_emergency_name || '';
      const emergencyPhone = r.emergency_contact_phone || r.minor_emergency_phone || '';
      const emergencyRel = r.emergency_contact_relationship || r.minor_emergency_rel || '';
      let hasHealthAlert = 'Non';
      if (r.health_questionnaire_json) {
        try {
          const parsed = JSON.parse(r.health_questionnaire_json);
          if (Array.isArray(parsed) && parsed.some((a) => String(a).toLowerCase() === 'oui' || a === true)) {
            hasHealthAlert = 'Oui';
          }
        } catch {
          // ignore
        }
      }
      const aids = [r.pass_sport_code, r.promo_code].filter(Boolean).join(' + ');
      const tshirt = r.include_tshirt ? `Oui${r.tshirt_size ? ` (${r.tshirt_size})` : ''}` : 'Non';

      return {
        id: r.id,
        lastName: lastName.toUpperCase(),
        firstName,
        birthDate,
        gender,
        category: isMinor ? 'Mineur' : 'Majeur',
        season: r.season || '',
        groupName: r.group_name || '',
        status: r.status || '',
        email: r.user_email || '',
        phone: r.user_phone || '',
        emergencyName,
        emergencyPhone,
        emergencyRel,
        imageRights: r.image_rights_accepted ? 'Oui' : 'Non',
        hasHealthAlert,
        aids,
        tshirt,
        paidEur: (Number(r.final_price_cents || 0) / 100).toFixed(2),
      };
    });

    let headers;
    let rowMapper;
    if (preset === 'fpk') {
      headers = ['Nom', 'Prénom', 'Date de naissance', 'Genre', 'E-mail', 'Téléphone', 'Groupe', 'Saison'];
      rowMapper = (m) => [m.lastName, m.firstName, m.birthDate, m.gender, m.email, m.phone, m.groupName, m.season];
    } else if (preset === 'coaching') {
      headers = [
        'Nom',
        'Prénom',
        'Groupe',
        'Catégorie',
        'Téléphone',
        'Contact urgence',
        'Tél urgence',
        'Lien urgence',
        'Alerte santé',
        'Droit image',
      ];
      rowMapper = (m) => [
        m.lastName,
        m.firstName,
        m.groupName,
        m.category,
        m.phone,
        m.emergencyName,
        m.emergencyPhone,
        m.emergencyRel,
        m.hasHealthAlert,
        m.imageRights,
      ];
    } else {
      headers = [
        'ID Adhésion',
        'Nom',
        'Prénom',
        'Date de naissance',
        'Genre',
        'Catégorie',
        'Saison',
        'Groupe',
        'Statut',
        'E-mail',
        'Téléphone',
        'Contact urgence',
        'Tél urgence',
        'Droit image',
        'Alerte santé',
        'Aides / Promo',
        'T-shirt',
        'Montant payé (€)',
      ];
      rowMapper = (m) => [
        m.id,
        m.lastName,
        m.firstName,
        m.birthDate,
        m.gender,
        m.category,
        m.season,
        m.groupName,
        m.status,
        m.email,
        m.phone,
        m.emergencyName,
        m.emergencyPhone,
        m.imageRights,
        m.hasHealthAlert,
        m.aids,
        m.tshirt,
        m.paidEur,
      ];
    }

    const lines = [headers.map(escapeCsvCell).join(';')];
    for (const item of mapped) {
      lines.push(rowMapper(item).map(escapeCsvCell).join(';'));
    }

    const safeSeasonSlug = (season && season !== 'all' ? season : 'toutes-saisons').replace(/[^a-zA-Z0-9_-]/g, '');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="amp-adherents-${safeSeasonSlug}-${preset}.csv"`
    );
    res.send('\uFEFF' + lines.join('\n'));
  }
);

router.get(
  '/finance/export',
  requireRole('administrateur', 'president', 'tresorier'),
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
                (r.amount_paid_cents + COALESCE(r.discount_cents, 0)) AS base_price_cents,
                COALESCE(r.discount_cents, 0) AS discount_cents,
                0 AS stripe_fee_cents,
                r.amount_paid_cents AS final_price_cents, r.status
         FROM event_registrations r
         JOIN events e ON e.id = r.event_id
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.status = 'confirmed'`
      )
      .all();

    const escapeCsv = (val) => {
      const str = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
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
          (ev.discount_cents / 100).toFixed(2),
          (ev.stripe_fee_cents / 100).toFixed(2),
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
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (_req, res) => {
    const result = await syncContactsToBrevo();
    res.json(result);
  })
);

router.get(
  '/email-logs',
  requireRole('administrateur', 'president', 'secretaire'),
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
  requireRole('administrateur'),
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
            `SELECT d.id, d.file_path, d.membership_id
             FROM documents d
             JOIN memberships m ON m.id = d.membership_id
             WHERE d.doc_type IN (${placeholders}) AND m.season = ?`
          )
          .all(...docTypes, season)
      : db
          .prepare(`SELECT id, file_path, membership_id FROM documents WHERE doc_type IN (${placeholders})`)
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
    let purgedHealthCount = 0;
    if (targetDocs.length > 0) {
      const delRes = db
        .prepare(
          `DELETE FROM documents WHERE id IN (${targetDocs.map(() => '?').join(',')})`
        )
        .run(...targetDocs.map((d) => d.id));
      purgedCount = delRes.changes;

      const purgedMembershipIds = [...new Set(targetDocs.map((d) => d.membership_id).filter(Boolean))];
      if (purgedMembershipIds.length > 0) {
        const healthRes = db
          .prepare(
            `UPDATE memberships SET health_questionnaire_json = NULL WHERE id IN (${purgedMembershipIds
              .map(() => '?')
              .join(',')}) AND health_questionnaire_json IS NOT NULL`
          )
          .run(...purgedMembershipIds);
        purgedHealthCount = healthRes.changes;
      }
    }

    res.json({
      purgedCount,
      deletedFilesCount,
      purgedHealthCount,
      docTypes,
      season: season || 'all',
    });
  })
);

router.put(
  '/site-content',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const content = updateSiteContent(req.body);
    res.json({ content });
  })
);

router.get(
  '/media',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (_req, res) => {
    const dir = path.join(getConfig().uploadsDir, 'site');
    if (!fs.existsSync(dir)) {
      return res.json({ files: [] });
    }
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && /\.(webp|png|jpe?g|avif)$/i.test(e.name))
      .map((e) => {
        const full = path.join(dir, e.name);
        const stat = fs.statSync(full);
        return {
          filename: e.name,
          url: `/api/public/media/${encodeURIComponent(e.name)}`,
          size: stat.size,
          updated_at: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
    res.json({ files: entries });
  })
);

router.post(
  '/media/upload',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  mediaUpload.any(),
  asyncHandler(async (req, res) => {
    const file = req.file || (Array.isArray(req.files) ? req.files[0] : null);
    if (!file) {
      throw new AppError(400, 'Aucun fichier image transmis.');
    }
    await convertUploadedImageToWebp(file, { maxDimension: 1920, quality: 82 });
    const filename = path.basename(file.path);
    res.status(201).json({
      url: `/api/public/media/${filename}`,
      filename,
    });
  })
);

router.post(
  '/memberships/manual',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  asyncHandler(async (req, res) => {
    const userId = Number(req.body?.user_id);
    const groupId = Number(req.body?.group_id);
    const minorId =
      req.body?.minor_id !== undefined && req.body?.minor_id !== null && req.body?.minor_id !== ''
        ? Number(req.body.minor_id)
        : null;

    if (!Number.isInteger(userId) || userId <= 0) {
      throw new AppError(400, 'user_id valide est obligatoire.');
    }
    if (!Number.isInteger(groupId) || groupId <= 0) {
      throw new AppError(400, 'group_id valide est obligatoire.');
    }
    if (minorId !== null && (!Number.isInteger(minorId) || minorId <= 0)) {
      throw new AppError(400, 'minor_id invalide.');
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) {
      throw new AppError(404, 'Utilisateur introuvable.');
    }

    const group = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(groupId);
    if (!group) {
      throw new AppError(404, 'Groupe de cours introuvable.');
    }

    if (minorId !== null) {
      const minor = db.prepare('SELECT * FROM minors WHERE id = ?').get(minorId);
      if (!minor) {
        throw new AppError(404, 'Profil mineur introuvable.');
      }
      if (minor.parent_user_id !== user.id) {
        throw new AppError(400, 'Ce profil mineur n’est pas rattaché à cet utilisateur.');
      }
    }

    const promoCode = req.body?.promo_code ? String(req.body.promo_code).trim().toUpperCase() : null;
    const passSportCode = req.body?.pass_sport_code
      ? String(req.body.pass_sport_code).trim().toUpperCase()
      : null;
    const season = String(req.body?.season || getSetting('current_season', '2026-2027')).trim();
    const imageRightsAccepted = parseBooleanFlag(req.body?.image_rights_accepted, true);
    const isAdultPractitioner = parseBooleanFlag(req.body?.is_adult_practitioner, false);
    const birthDate = normalizeBirthDate(req.body?.birth_date);
    const healthRaw =
      req.body?.health_questionnaire_json !== undefined
        ? req.body.health_questionnaire_json
        : req.body?.health_questionnaire;
    const healthQuestionnaireJson = normalizeHealthQuestionnaireJson(healthRaw);

    const pricing = calculateMembershipPricing({
      group,
      userId: user.id,
      passSportCode,
      promoCode,
    });

    const duplicate = minorId === null
      ? db
          .prepare(
            `SELECT id FROM memberships
             WHERE user_id = ? AND minor_id IS NULL AND season = ? AND status != 'rejected'`
          )
          .get(user.id, season)
      : db
          .prepare(
            `SELECT id FROM memberships
             WHERE user_id = ? AND minor_id = ? AND season = ? AND status != 'rejected'`
          )
          .get(user.id, minorId, season);

    if (duplicate) {
      throw new AppError(409, 'Une adhésion existe déjà pour cette personne sur cette saison.');
    }

    const info = db
      .prepare(
        `INSERT INTO memberships (
           user_id, minor_id, group_id, season, status,
           base_price_cents, discount_cents, stripe_fee_cents, final_price_cents,
           promo_code, pass_sport_code,
           image_rights_accepted, is_adult_practitioner, birth_date, health_questionnaire_json
         ) VALUES (?, ?, ?, ?, 'pending_payment', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        user.id,
        minorId,
        group.id,
        season,
        pricing.base_price_cents,
        pricing.discount_cents,
        pricing.stripe_fee_cents,
        pricing.final_price_cents,
        promoCode,
        passSportCode,
        imageRightsAccepted,
        isAdultPractitioner,
        birthDate,
        healthQuestionnaireJson
      );

    const membershipId = info.lastInsertRowid;

    if (pricing.final_price_cents === 0) {
      await fulfillCheckoutSession({
        type: 'membership',
        entityId: membershipId,
        sessionId: 'free_0',
      });
      const row = db
        .prepare(
          `SELECT m.*,
                  u.email AS user_email, u.first_name AS user_first_name, u.last_name AS user_last_name,
                  cg.slug AS group_slug, cg.name AS group_name, cg.age_category, cg.level, cg.schedule_json,
                  mi.first_name AS minor_first_name, mi.last_name AS minor_last_name, mi.birth_date AS minor_birth_date
           FROM memberships m
           JOIN users u ON u.id = m.user_id
           JOIN course_groups cg ON cg.id = m.group_id
           LEFT JOIN minors mi ON mi.id = m.minor_id
           WHERE m.id = ?`
        )
        .get(membershipId);

      return res.status(201).json({
        membership: formatMembershipRow(row),
        mode: 'free',
        activated: true,
        pricing,
      });
    }

    let checkout;
    try {
      checkout = await createCheckoutSession({
        type: 'membership',
        entityId: membershipId,
        title: `Adhésion AMP ${season} - ${group.name}`,
        description: 'Cotisation annuelle, assurance et licence FPK.',
        amountCents: pricing.final_price_cents,
        uiMode: 'hosted',
        customerEmail: user.email,
        successPath: `/espace-membre?payment=success&membership_id=${membershipId}`,
        cancelPath: `/espace-membre?payment=cancelled&membership_id=${membershipId}`,
      });
    } catch (err) {
      db.prepare('DELETE FROM memberships WHERE id = ?').run(membershipId);
      throw err;
    }

    db.prepare('UPDATE memberships SET stripe_session_id = ? WHERE id = ?').run(
      checkout.sessionId,
      membershipId
    );

    const row = db
      .prepare(
        `SELECT m.*,
                u.email AS user_email, u.first_name AS user_first_name, u.last_name AS user_last_name,
                cg.slug AS group_slug, cg.name AS group_name, cg.age_category, cg.level, cg.schedule_json,
                mi.first_name AS minor_first_name, mi.last_name AS minor_last_name, mi.birth_date AS minor_birth_date
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN course_groups cg ON cg.id = m.group_id
         LEFT JOIN minors mi ON mi.id = m.minor_id
         WHERE m.id = ?`
      )
      .get(membershipId);

    res.status(201).json({
      membership: formatMembershipRow(row),
      checkoutUrl: checkout.checkoutUrl,
      sessionId: checkout.sessionId,
      mode: checkout.mode,
      simulated: checkout.simulated,
      pricing,
    });
  })
);

router.get(
  '/trash',
  requireRole('administrateur', 'president', 'secretaire', 'tresorier'),
  (req, res) => {
    const db = getDb();
    const includeRestored = req.query?.include_restored === '1';
    const items = db
      .prepare(
        `SELECT id, entity_type, entity_id, title, action_type, deleted_by, deleted_by_name, deleted_at, restored_at, restored_by
         FROM trash_items
         ${includeRestored ? '' : 'WHERE restored_at IS NULL'}
         ORDER BY deleted_at DESC, id DESC
         LIMIT 200`
      )
      .all();
    res.json({ items });
  }
);

router.post(
  '/trash/:id/restore',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const restored = restoreFromTrash(db, req.params.id, req.user);
    res.json({ restored: true, item: restored });
  })
);

router.delete(
  '/trash/:id',
  requireRole('administrateur'),
  (req, res) => {
    const db = getDb();
    const info = db.prepare('DELETE FROM trash_items WHERE id = ?').run(Number(req.params.id));
    if (info.changes === 0) {
      throw new AppError(404, 'Élément introuvable dans la corbeille.');
    }
    res.json({ deleted: true });
  }
);

router.delete(
  '/trash',
  requireRole('administrateur'),
  (_req, res) => {
    const db = getDb();
    const info = db.prepare('DELETE FROM trash_items WHERE restored_at IS NULL').run();
    res.json({ emptied: true, count: info.changes });
  }
);

export default router;
