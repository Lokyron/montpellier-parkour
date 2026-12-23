import { Router } from 'express';
import { getDb } from '../db.js';
import { authenticate, optionalAuth, requireRole, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { notifyAttendanceSync, notifyCourseSync } from '../lib/syncWebhook.js';
import { getInvitedEventsForUser } from './events.js';

const router = Router();

router.get(
  '/sessions',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { group_id, from, to, upcoming } = req.query;
    const mine = req.query.mine === '1' || req.query.mine === 'true';

    if (mine && !req.user) {
      throw new AppError(401, 'Authentification requise.');
    }

    const conditions = [];
    const params = [];

    let invitedEvents;
    let userGroupIds = null;
    if (mine) {
      userGroupIds = new Set(
        db
          .prepare(
            `SELECT DISTINCT m.group_id
             FROM memberships m
             LEFT JOIN minors mi ON mi.id = m.minor_id
             WHERE (m.user_id = ? OR mi.parent_user_id = ?)
               AND m.status = 'active'`
          )
          .all(req.user.id, req.user.id)
          .map((r) => r.group_id)
      );
      invitedEvents = getInvitedEventsForUser(db, req.user.id, userGroupIds);

      if (userGroupIds.size === 0) {
        return res.json({ sessions: [], invited_events: invitedEvents });
      }
      const groupList = [...userGroupIds];
      conditions.push(`ps.group_id IN (${groupList.map(() => '?').join(',')})`);
      params.push(...groupList);
    }

    if (group_id) {
      conditions.push('ps.group_id = ?');
      params.push(Number(group_id));
    }
    if (from) {
      conditions.push('ps.session_date >= ?');
      params.push(String(from));
    }
    if (to) {
      conditions.push('ps.session_date <= ?');
      params.push(String(to));
    }
    if (upcoming === '1' || upcoming === 'true') {
      conditions.push("ps.session_date >= date('now')");
    }

    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const sessions = db
      .prepare(
        `SELECT ps.*,
                cg.slug AS group_slug,
                cg.name AS group_name,
                cg.age_category,
                cg.level,
                u.first_name AS coach_first_name,
                u.last_name AS coach_last_name
         FROM planning_sessions ps
         JOIN course_groups cg ON cg.id = ps.group_id
         LEFT JOIN users u ON u.id = ps.created_by
         ${whereSql}
         ORDER BY ps.session_date ASC, ps.start_time ASC`
      )
      .all(...params);

    const isStaff = userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire', 'encadrant');

    if (sessions.length && req.user) {
      const sessionIds = sessions.map((s) => s.id);
      const placeholders = sessionIds.map(() => '?').join(',');

      const myAttendance = db
        .prepare(
          `SELECT a.session_id, a.user_id, a.minor_id, a.status, a.marked_at,
                  mi.first_name AS minor_first_name, mi.last_name AS minor_last_name
           FROM attendance a
           LEFT JOIN minors mi ON mi.id = a.minor_id
           WHERE a.session_id IN (${placeholders})
             AND (a.user_id = ? OR mi.parent_user_id = ?)`
        )
        .all(...sessionIds, req.user.id, req.user.id);

      const myMap = new Map();
      for (const row of myAttendance) {
        if (!myMap.has(row.session_id)) myMap.set(row.session_id, []);
        myMap.get(row.session_id).push(row);
      }

      let countsMap = new Map();
      if (isStaff) {
        const counts = db
          .prepare(
            `SELECT session_id,
                    SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_count,
                    SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
                    SUM(CASE WHEN status = 'excused' THEN 1 ELSE 0 END) AS excused_count
             FROM attendance
             WHERE session_id IN (${placeholders})
             GROUP BY session_id`
          )
          .all(...sessionIds);
        countsMap = new Map(counts.map((c) => [c.session_id, c]));
      }

      return res.json({
        sessions: sessions.map((s) => ({
          ...s,
          my_attendance: myMap.get(s.id) || [],
          ...(isStaff
            ? {
                attendance_summary: countsMap.get(s.id) || {
                  present_count: 0,
                  absent_count: 0,
                  excused_count: 0,
                },
              }
            : {}),
        })),
        ...(mine ? { invited_events: invitedEvents } : {}),
      });
    }

    return res.json({
      sessions,
      ...(mine ? { invited_events: invitedEvents } : {}),
    });
  })
);

router.post(
  '/sessions',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const groupId = Number(req.body?.group_id);
    const title = String(req.body?.title || '').trim();
    const sessionDate = String(req.body?.session_date || '').trim();
    const startTime = String(req.body?.start_time || '').trim();
    const endTime = String(req.body?.end_time || '').trim();
    const locationType = String(req.body?.location_type || '').trim();
    const meetingPoint = String(req.body?.meeting_point || '').trim();
    const notes = req.body?.notes ? String(req.body.notes).trim() : null;

    if (!groupId || !title || !sessionDate || !startTime || !endTime || !meetingPoint) {
      throw new AppError(400, 'Tous les champs obligatoires de la séance doivent être remplis.');
    }
    if (!['outdoor', 'indoor'].includes(locationType)) {
      throw new AppError(400, "location_type doit être 'outdoor' ou 'indoor'.");
    }

    const db = getDb();
    const group = db.prepare('SELECT id FROM course_groups WHERE id = ?').get(groupId);
    if (!group) {
      throw new AppError(404, 'Groupe de cours introuvable.');
    }

    const info = db
      .prepare(
        `INSERT INTO planning_sessions
           (group_id, title, session_date, start_time, end_time, location_type, meeting_point, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        groupId,
        title,
        sessionDate,
        startTime,
        endTime,
        locationType,
        meetingPoint,
        notes,
        req.user.id
      );

    const session = db
      .prepare(
        `SELECT ps.*, cg.name AS group_name, cg.slug AS group_slug
         FROM planning_sessions ps
         JOIN course_groups cg ON cg.id = ps.group_id
         WHERE ps.id = ?`
      )
      .get(info.lastInsertRowid);

    res.status(201).json({ session });
    notifyCourseSync(session.id, { db });
  })
);

router.put(
  '/sessions/:id',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const sessionId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM planning_sessions WHERE id = ?').get(sessionId);

    if (!existing) {
      throw new AppError(404, 'Séance introuvable.');
    }

    const groupId = req.body?.group_id !== undefined ? Number(req.body.group_id) : existing.group_id;
    const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
    const sessionDate =
      req.body?.session_date !== undefined
        ? String(req.body.session_date).trim()
        : existing.session_date;
    const startTime =
      req.body?.start_time !== undefined ? String(req.body.start_time).trim() : existing.start_time;
    const endTime =
      req.body?.end_time !== undefined ? String(req.body.end_time).trim() : existing.end_time;
    const locationType =
      req.body?.location_type !== undefined
        ? String(req.body.location_type).trim()
        : existing.location_type;
    const meetingPoint =
      req.body?.meeting_point !== undefined
        ? String(req.body.meeting_point).trim()
        : existing.meeting_point;
    const notes =
      req.body?.notes !== undefined
        ? req.body.notes === null
          ? null
          : String(req.body.notes).trim()
        : existing.notes;

    if (!['outdoor', 'indoor'].includes(locationType)) {
      throw new AppError(400, "location_type doit être 'outdoor' ou 'indoor'.");
    }

    db.prepare(
      `UPDATE planning_sessions
       SET group_id = ?, title = ?, session_date = ?, start_time = ?, end_time = ?,
           location_type = ?, meeting_point = ?, notes = ?
       WHERE id = ?`
    ).run(
      groupId,
      title,
      sessionDate,
      startTime,
      endTime,
      locationType,
      meetingPoint,
      notes,
      sessionId
    );

    const session = db
      .prepare(
        `SELECT ps.*, cg.name AS group_name, cg.slug AS group_slug
         FROM planning_sessions ps
         JOIN course_groups cg ON cg.id = ps.group_id
         WHERE ps.id = ?`
      )
      .get(sessionId);

    res.json({ session });
    notifyCourseSync(session.id, { db });
  })
);

router.delete(
  '/sessions/:id',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const sessionId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM planning_sessions WHERE id = ?').get(sessionId);
    const resDel = db.prepare('DELETE FROM planning_sessions WHERE id = ?').run(sessionId);
    if (resDel.changes === 0) {
      throw new AppError(404, 'Séance introuvable.');
    }
    notifyCourseSync(sessionId, { db, snapshot: existing });
    res.json({ ok: true });
  })
);

router.get(
  '/sessions/:id/attendance',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const sessionId = Number(req.params.id);
    const db = getDb();
    const session = db
      .prepare(
        `SELECT ps.*, cg.name AS group_name
         FROM planning_sessions ps
         JOIN course_groups cg ON cg.id = ps.group_id
         WHERE ps.id = ?`
      )
      .get(sessionId);

    if (!session) {
      throw new AppError(404, 'Séance introuvable.');
    }

    // Enrolled members (active or pending_payment) in the session's course group
    const roster = db
      .prepare(
        `SELECT m.id AS membership_id, m.user_id, m.minor_id, m.status AS membership_status,
                u.first_name AS user_first_name, u.last_name AS user_last_name, u.email AS user_email, u.phone AS user_phone,
                mi.first_name AS minor_first_name, mi.last_name AS minor_last_name
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         LEFT JOIN minors mi ON mi.id = m.minor_id
         WHERE m.group_id = ? AND m.status IN ('active', 'pending_payment', 'pending_docs')
         ORDER BY COALESCE(mi.last_name, u.last_name) ASC`
      )
      .all(session.group_id);

    const marked = db
      .prepare(
        `SELECT a.*, u.first_name AS user_first_name, u.last_name AS user_last_name,
                mi.first_name AS minor_first_name, mi.last_name AS minor_last_name
         FROM attendance a
         LEFT JOIN users u ON u.id = a.user_id
         LEFT JOIN minors mi ON mi.id = a.minor_id
         WHERE a.session_id = ?`
      )
      .all(sessionId);

    res.json({
      session,
      roster,
      attendance: marked,
    });
  })
);

router.post(
  '/sessions/:id/attendance',
  authenticate,
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const sessionId = Number(req.params.id);
    const db = getDb();
    const session = db.prepare('SELECT id FROM planning_sessions WHERE id = ?').get(sessionId);

    if (!session) {
      throw new AppError(404, 'Séance introuvable.');
    }

    const entries = Array.isArray(req.body?.entries)
      ? req.body.entries
      : req.body?.status
      ? [req.body]
      : [];

    if (!entries.length) {
      throw new AppError(400, 'Aucune entrée d’émargement fournie.');
    }

    const upsertAdult = db.prepare(
      `INSERT INTO attendance (session_id, user_id, minor_id, status, marked_by, marked_at)
       VALUES (?, ?, NULL, ?, ?, datetime('now'))
       ON CONFLICT(session_id, user_id) WHERE minor_id IS NULL
       DO UPDATE SET status = excluded.status, marked_by = excluded.marked_by, marked_at = datetime('now')`
    );

    const upsertMinor = db.prepare(
      `INSERT INTO attendance (session_id, user_id, minor_id, status, marked_by, marked_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(session_id, minor_id) WHERE minor_id IS NOT NULL
       DO UPDATE SET status = excluded.status, marked_by = excluded.marked_by, marked_at = datetime('now')`
    );

    const syncedAttendance = [];
    const tx = db.transaction((rows) => {
      for (const entry of rows) {
        const status = String(entry?.status || '').trim();
        if (!['present', 'absent', 'excused'].includes(status)) {
          throw new AppError(400, `Statut d'émargement invalide: ${status}`);
        }
        const minorId =
          entry.minor_id !== undefined && entry.minor_id !== null && entry.minor_id !== ''
            ? Number(entry.minor_id)
            : null;
        let userId = entry.user_id ? Number(entry.user_id) : null;

        if (minorId !== null) {
          const minor = db.prepare('SELECT parent_user_id FROM minors WHERE id = ?').get(minorId);
          if (!minor) {
            throw new AppError(404, `Mineur #${minorId} introuvable.`);
          }
          userId = userId || minor.parent_user_id;
          upsertMinor.run(sessionId, userId, minorId, status, req.user.id);
          syncedAttendance.push({ userId, minorId, status });
        } else if (userId !== null) {
          const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
          if (!user) {
            throw new AppError(404, `Utilisateur #${userId} introuvable.`);
          }
          upsertAdult.run(sessionId, userId, status, req.user.id);
          syncedAttendance.push({ userId, minorId: null, status });
        } else {
          throw new AppError(400, 'Chaque entrée doit spécifier user_id ou minor_id.');
        }
      }
    });

    tx(entries);

    for (const item of syncedAttendance) {
      notifyAttendanceSync(sessionId, item.userId, item.minorId, item.status, { db });
    }

    const updated = db
      .prepare('SELECT * FROM attendance WHERE session_id = ? ORDER BY id ASC')
      .all(sessionId);

    res.json({
      session_id: sessionId,
      attendance: updated,
    });
  })
);

export default router;
