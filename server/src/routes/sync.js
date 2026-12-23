import crypto from 'node:crypto';
import { Router } from 'express';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';

const router = Router();
const CLUB_NAME = 'Montpellier Parkour';
const PAIRING_TTL_MS = 5 * 60 * 1000;

function hashApiKey(apiKey) {
  return crypto.createHash('sha256').update(String(apiKey)).digest('hex');
}

function authenticateSyncApiKey(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'Clé API de synchronisation manquante.'));
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'Clé API de synchronisation invalide.'));
  }

  const db = getDb();
  const connection = db
    .prepare('SELECT id, connector_id FROM app_sync_connections WHERE api_key_hash = ? AND is_active = 1')
    .get(hashApiKey(token));

  if (!connection) {
    return next(new AppError(401, 'Clé API de synchronisation invalide ou révoquée.'));
  }

  req.syncConnection = connection;
  return next();
}

/**
 * Generate a 5-minute single-use pairing code for the mobile app V2 QR code.
 */
router.post(
  '/pairing-code',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const pairingCode = `pair_${crypto.randomBytes(16).toString('hex')}`;
    const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();

    db.prepare(
      'INSERT INTO app_pairing_codes (code, expires_at, created_by) VALUES (?, ?, ?)'
    ).run(pairingCode, expiresAt, req.user.id);

    const { appPublicUrl } = getConfig();
    const platformUrl = String(appPublicUrl || '').replace(/\/+$/, '');

    res.json({
      type: 'v2_platform_pairing',
      platformUrl,
      pairingCode,
      clubName: CLUB_NAME,
    });
  })
);

/**
 * List mobile sync connections (without exposing secrets or API key hashes).
 */
router.get(
  '/connections',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const connections = db
      .prepare(
        `SELECT id, connector_id, webhook_url, is_active, created_at
         FROM app_sync_connections
         WHERE is_active = 1
         ORDER BY id DESC`
      )
      .all();
    res.json({ connections });
  })
);

/**
 * Revoke (deactivate) an active mobile sync connection.
 */
router.delete(
  '/connections/:id',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Identifiant de connexion invalide.');
    }
    const db = getDb();
    const result = db
      .prepare('UPDATE app_sync_connections SET is_active = 0 WHERE id = ? AND is_active = 1')
      .run(id);

    if (result.changes === 0) {
      throw new AppError(404, 'Connexion mobile introuvable ou déjà révoquée.');
    }

    res.json({ ok: true, revoked_id: id });
  })
);

/**
 * Server-to-server pairing exchange called by the mobile app backend.
 */
router.post(
  '/exchange-pairing',
  asyncHandler(async (req, res) => {
    const pairingCode = String(req.body?.pairingCode || '').trim();
    const connectorId = String(req.body?.connectorId || '').trim();
    const webhookUrl = String(req.body?.webhookUrl || '').trim();
    const webhookSecret = String(req.body?.webhookSecret || '').trim();

    if (!pairingCode || !connectorId || !webhookUrl || !webhookSecret) {
      throw new AppError(
        400,
        'pairingCode, connectorId, webhookUrl et webhookSecret sont obligatoires.'
      );
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(webhookUrl);
    } catch {
      throw new AppError(400, 'webhookUrl invalide.');
    }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new AppError(400, 'webhookUrl doit utiliser http ou https.');
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    const apiKey = `mpk_sync_${crypto.randomBytes(32).toString('hex')}`;
    const apiKeyHash = hashApiKey(apiKey);

    const exchangeTx = db.transaction(() => {
      const codeRow = db
        .prepare('SELECT code, expires_at, used_at FROM app_pairing_codes WHERE code = ?')
        .get(pairingCode);

      if (!codeRow) {
        throw new AppError(404, 'Code d’appairage invalide.');
      }
      if (codeRow.used_at) {
        throw new AppError(409, 'Ce code d’appairage a déjà été utilisé.');
      }
      if (new Date(codeRow.expires_at).getTime() <= Date.now()) {
        throw new AppError(410, 'Ce code d’appairage a expiré.');
      }

      const markUsed = db
        .prepare('UPDATE app_pairing_codes SET used_at = ? WHERE code = ? AND used_at IS NULL')
        .run(nowIso, pairingCode);

      if (markUsed.changes !== 1) {
        throw new AppError(409, 'Ce code d’appairage a déjà été utilisé.');
      }

      db.prepare(
        `INSERT INTO app_sync_connections (connector_id, webhook_url, webhook_secret, api_key_hash, is_active)
         VALUES (?, ?, ?, ?, 1)
         ON CONFLICT(connector_id) DO UPDATE SET
           webhook_url = excluded.webhook_url,
           webhook_secret = excluded.webhook_secret,
           api_key_hash = excluded.api_key_hash,
           is_active = 1`
      ).run(connectorId, webhookUrl, webhookSecret, apiKeyHash);
    });

    exchangeTx();

    res.json({
      apiKey,
      clubName: CLUB_NAME,
    });
  })
);

/**
 * Delta pull endpoint for initial sync or catch-up from a given ISO timestamp.
 */
router.get(
  '/changes',
  authenticateSyncApiKey,
  asyncHandler(async (req, res) => {
    const rawSince = req.query?.since ? String(req.query.since).trim() : '1970-01-01T00:00:00.000Z';
    const sinceDate = new Date(rawSince);
    if (Number.isNaN(sinceDate.getTime())) {
      throw new AppError(400, 'Paramètre since invalide (ISO-8601 attendu).');
    }
    const sinceIso = sinceDate.toISOString();
    const cursor = new Date().toISOString();
    const db = getDb();

    const users = db
      .prepare(
        `SELECT id, sync_id, email, first_name, last_name, phone, birth_date, gender,
                role, assigned_group_id, created_at, updated_at, deleted_at
         FROM users
         WHERE COALESCE(updated_at, created_at) >= ?
         ORDER BY id ASC`
      )
      .all(sinceIso);

    const memberships = db
      .prepare(
        `SELECT m.id, m.user_id, m.minor_id, m.group_id, m.season, m.status, m.paid_at, m.created_at,
                u.sync_id AS user_sync_id, u.email AS user_email, u.first_name AS user_first_name, u.last_name AS user_last_name
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         WHERE COALESCE(m.paid_at, m.created_at) >= ?
            OR COALESCE(u.updated_at, u.created_at) >= ?
         ORDER BY m.id ASC`
      )
      .all(sinceIso, sinceIso);

    const minors = db
      .prepare(
        `SELECT id, sync_id, parent_user_id, first_name, last_name, birth_date, gender,
                parent_relationship, created_at, updated_at, deleted_at
         FROM minors
         WHERE COALESCE(updated_at, created_at) >= ?
         ORDER BY id ASC`
      )
      .all(sinceIso);

    const courseGroups = db
      .prepare(
        `SELECT id, sync_id, slug, name, age_category, level, annual_price_cents,
                schedule_json, description, updated_at, deleted_at
         FROM course_groups
         WHERE COALESCE(updated_at, '') >= ?
         ORDER BY id ASC`
      )
      .all(sinceIso);

    const planningSessions = db
      .prepare(
        `SELECT id, sync_id, group_id, title, session_date, start_time, end_time,
                location_type, meeting_point, notes, created_at, updated_at, deleted_at
         FROM planning_sessions
         WHERE COALESCE(updated_at, created_at) >= ?
         ORDER BY id ASC`
      )
      .all(sinceIso);

    const attendance = db
      .prepare(
        `SELECT id, sync_id, session_id, user_id, minor_id, status, marked_by, marked_at,
                updated_at, deleted_at
         FROM attendance
         WHERE COALESCE(updated_at, marked_at) >= ?
         ORDER BY id ASC`
      )
      .all(sinceIso);

    const events = db
      .prepare(
        `SELECT id, sync_id, slug, title, event_type, start_date, end_date, location,
                capacity, registration_mode, target_group_ids_json, active,
                created_at, updated_at, deleted_at
         FROM events
         WHERE COALESCE(updated_at, created_at) >= ?
         ORDER BY id ASC`
      )
      .all(sinceIso);

    const eventRegistrations = db
      .prepare(
        `SELECT id, sync_id, event_id, user_id, minor_id, participant_name,
                ticket_code, qr_payload, status, checked_in_at,
                created_at, updated_at, deleted_at
         FROM event_registrations
         WHERE COALESCE(updated_at, created_at) >= ?
         ORDER BY id ASC`
      )
      .all(sinceIso);

    const mapSpots = db
      .prepare(
        `SELECT id, sync_id, name, category, activities, description, lat, lng,
                status, image_url, submitted_by_user_id, created_at, updated_at, deleted_at
         FROM map_spots
         WHERE COALESCE(updated_at, created_at) >= ?
         ORDER BY id ASC`
      )
      .all(sinceIso);

    res.json({
      cursor,
      users,
      memberships,
      minors,
      course_groups: courseGroups,
      planning_sessions: planningSessions,
      attendance,
      events,
      event_registrations: eventRegistrations,
      map_spots: mapSpots,
    });
  })
);

export default router;
