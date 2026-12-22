import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { getConfig } from '../config.js';

const ATTENDANCE_STATUS_MAP = {
  present: 'PRESENT',
  absent: 'ABSENT',
  excused: 'RSVP_NO',
  rsvp_yes: 'RSVP_YES',
  rsvp_no: 'RSVP_NO',
  pending: 'PENDING',
};

function toIsoDateTime(dateStr, timeStr) {
  if (!dateStr) return null;
  const cleanDate = String(dateStr).trim().slice(0, 10);
  const rawTime = String(timeStr || '00:00').trim();
  const normalizedTime = rawTime.length === 5 ? `${rawTime}:00` : rawTime;
  const parsed = new Date(`${cleanDate}T${normalizedTime}`);
  if (Number.isNaN(parsed.getTime())) {
    return `${cleanDate}T${normalizedTime}`;
  }
  return parsed.toISOString();
}

/**
 * Compute HMAC-SHA256 signature for an outgoing sync webhook payload.
 */
export function signSyncWebhookPayload(secret, timestamp, rawBody) {
  const digest = crypto
    .createHmac('sha256', String(secret))
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  return `sha256=${digest}`;
}

/**
 * Asynchronously dispatch a webhook event to all active mobile app connections.
 * Never throws or blocks the caller's HTTP response.
 */
export function emitSyncWebhook(eventType, payload, dbOverride = null) {
  try {
    const db = dbOverride || getDb();
    const connections = db
      .prepare('SELECT id, connector_id, webhook_url, webhook_secret FROM app_sync_connections WHERE is_active = 1')
      .all();

    if (!connections.length) {
      return [];
    }

    const rawBody = JSON.stringify({ eventType, payload });
    const timestamp = Date.now().toString();
    const { nodeEnv } = getConfig();

    const deliveries = connections.map((conn) => {
      const signature = signSyncWebhookPayload(conn.webhook_secret, timestamp, rawBody);
      return globalThis
        .fetch(conn.webhook_url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Sync-Timestamp': timestamp,
            'X-Sync-Signature': signature,
          },
          body: rawBody,
          signal: AbortSignal.timeout(5000),
        })
        .catch((err) => {
          if (nodeEnv !== 'test') {
            console.warn(`[syncWebhook] Failed delivery to ${conn.connector_id}:`, err?.message || err);
          }
        });
    });

    return deliveries;
  } catch (err) {
    if (getConfig().nodeEnv !== 'test') {
      console.warn('[syncWebhook] Dispatch error:', err?.message || err);
    }
    return [];
  }
}

/**
 * Emit a `member.upsert` webhook if the user is an active member (or force=true for revocation/deletion).
 */
export function notifyMemberSync(userId, { db: dbOverride = null, force = false, snapshot = null } = {}) {
  const db = dbOverride || getDb();
  const user =
    snapshot ||
    db
      .prepare('SELECT id, sync_id, email, first_name, last_name FROM users WHERE id = ?')
      .get(Number(userId));

  if (!user) return [];

  if (!force) {
    const activeMembership = db
      .prepare("SELECT id FROM memberships WHERE user_id = ? AND status = 'active' LIMIT 1")
      .get(Number(user.id));
    if (!activeMembership) {
      return [];
    }
  }

  return emitSyncWebhook(
    'member.upsert',
    {
      externalId: user.sync_id || String(user.id),
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
    },
    db
  );
}

/**
 * Emit a `course.upsert` webhook for a planning session.
 */
export function notifyCourseSync(sessionId, { db: dbOverride = null, snapshot = null } = {}) {
  const db = dbOverride || getDb();
  const session =
    snapshot ||
    db
      .prepare(
        'SELECT id, sync_id, title, meeting_point, session_date, start_time, end_time FROM planning_sessions WHERE id = ?'
      )
      .get(Number(sessionId));

  if (!session) return [];

  return emitSyncWebhook(
    'course.upsert',
    {
      externalId: session.sync_id || String(session.id),
      title: session.title,
      location: session.meeting_point,
      startAt: toIsoDateTime(session.session_date, session.start_time),
      endAt: toIsoDateTime(session.session_date, session.end_time),
    },
    db
  );
}

/**
 * Emit an `attendance.upsert` webhook for an attendance record.
 */
export function notifyAttendanceSync(
  sessionId,
  userId,
  minorId,
  status,
  { db: dbOverride = null } = {}
) {
  const db = dbOverride || getDb();
  const session = db
    .prepare('SELECT id, sync_id FROM planning_sessions WHERE id = ?')
    .get(Number(sessionId));
  if (!session) return [];

  let memberExternalId = null;
  if (minorId !== null && minorId !== undefined) {
    const minor = db.prepare('SELECT id, sync_id FROM minors WHERE id = ?').get(Number(minorId));
    if (minor) {
      memberExternalId = minor.sync_id || String(minor.id);
    }
  } else if (userId !== null && userId !== undefined) {
    const user = db.prepare('SELECT id, sync_id FROM users WHERE id = ?').get(Number(userId));
    if (user) {
      memberExternalId = user.sync_id || String(user.id);
    }
  }

  if (!memberExternalId) return [];

  const mappedStatus = ATTENDANCE_STATUS_MAP[String(status || '').toLowerCase()] || 'PENDING';

  return emitSyncWebhook(
    'attendance.upsert',
    {
      courseExternalId: session.sync_id || String(session.id),
      memberExternalId,
      status: mappedStatus,
    },
    db
  );
}
