import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { authenticate, requireRole, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { sendTransactionalEmail } from '../lib/brevo.js';
import {
  convertUploadedImageToWebp,
  DISPLAY_IMAGE_EXTENSIONS,
  isAcceptedDisplayImage,
} from '../lib/images.js';

const router = Router();

const STAFF_ROLES = new Set(['administrateur', 'president', 'secretaire', 'tresorier', 'encadrant']);
const MAX_FILES_PER_MESSAGE = 5;
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 Mo

const ALLOWED_CHAT_NON_IMAGE_EXTENSIONS = new Set([
  '.pdf',
  '.mp4',
  '.mov',
  '.webm',
  '.txt',
]);

const ALLOWED_CHAT_NON_IMAGE_MIMES = new Set([
  'application/pdf',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'text/plain',
]);

const INLINE_SAFE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(getConfig().uploadsDir, 'chat');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
    const safeExt =
      DISPLAY_IMAGE_EXTENSIONS.has(ext) || ALLOWED_CHAT_NON_IMAGE_EXTENSIONS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_MESSAGE,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if (
      isAcceptedDisplayImage(file) ||
      (ALLOWED_CHAT_NON_IMAGE_EXTENSIONS.has(ext) && ALLOWED_CHAT_NON_IMAGE_MIMES.has(mime))
    ) {
      return cb(null, true);
    }
    return cb(new AppError(400, 'Type de fichier non autorisé dans le chat (Images, PDF, MP4, MOV, WEBM, TXT).'));
  },
});

function cleanupFiles(files) {
  if (!Array.isArray(files)) return;
  for (const file of files) {
    if (file?.path && fs.existsSync(file.path)) {
      try {
        fs.unlinkSync(file.path);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

function parseGroupIds(jsonStr) {
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
  } catch {
    return [];
  }
}

function getUserGroupIds(db, userId) {
  const groupIds = new Set();
  const userRow = db.prepare('SELECT assigned_group_id FROM users WHERE id = ?').get(userId);
  if (userRow?.assigned_group_id) {
    groupIds.add(Number(userRow.assigned_group_id));
  }

  const membershipRows = db
    .prepare(
      `SELECT DISTINCT m.group_id
       FROM memberships m
       LEFT JOIN minors mi ON mi.id = m.minor_id
       WHERE (m.user_id = ? OR mi.parent_user_id = ?)
         AND m.status = 'active'`
    )
    .all(userId, userId);

  for (const row of membershipRows) {
    if (row.group_id) {
      groupIds.add(Number(row.group_id));
    }
  }

  return groupIds;
}

/**
 * Determine whether the authenticated user can access a chat channel.
 */
export function canAccessChannel(db, user, channel) {
  if (!user || !channel) return false;
  if (userHasAnyRole(user, ...STAFF_ROLES)) {
    return true;
  }

  if (channel.kind === 'manual') {
    const targetIds = parseGroupIds(channel.target_group_ids_json);
    if (targetIds.length === 0) {
      return true;
    }
    const userGroupIds = getUserGroupIds(db, user.id);
    return targetIds.some((gid) => userGroupIds.has(gid));
  }

  if (channel.kind === 'event') {
    if (!channel.event_id) return false;
    const reg = db
      .prepare(
        `SELECT 1
         FROM event_registrations r
         LEFT JOIN minors mi ON mi.id = r.minor_id
         WHERE r.event_id = ?
           AND (r.user_id = ? OR mi.parent_user_id = ?)
           AND r.status != 'cancelled'
         LIMIT 1`
      )
      .get(channel.event_id, user.id, user.id);
    return Boolean(reg);
  }

  if (channel.kind === 'session') {
    if (!channel.session_id) return false;
    const session = db
      .prepare('SELECT group_id FROM planning_sessions WHERE id = ?')
      .get(channel.session_id);
    if (!session) return false;
    const userGroupIds = getUserGroupIds(db, user.id);
    return userGroupIds.has(Number(session.group_id));
  }

  return false;
}

function getGroupNamesMap(db) {
  const rows = db.prepare('SELECT id, name FROM course_groups').all();
  const map = new Map();
  for (const row of rows) {
    map.set(Number(row.id), row.name);
  }
  return map;
}

function formatChannel(db, channel, userId, groupNamesMap = null) {
  const namesMap = groupNamesMap || getGroupNamesMap(db);
  const targetGroupIds = parseGroupIds(channel.target_group_ids_json);
  const groupNames = targetGroupIds.map((gid) => namesMap.get(gid)).filter(Boolean);

  const stats = db
    .prepare(
      `SELECT MAX(created_at) AS last_message_at,
              MAX(id) AS max_message_id
       FROM chat_messages
       WHERE channel_id = ?`
    )
    .get(channel.id);

  const readRow = db
    .prepare('SELECT last_read_message_id FROM chat_reads WHERE channel_id = ? AND user_id = ?')
    .get(channel.id, userId);

  const lastReadId = readRow ? Number(readRow.last_read_message_id) : 0;

  const unreadRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM chat_messages
       WHERE channel_id = ?
         AND id > ?
         AND user_id != ?`
    )
    .get(channel.id, lastReadId, userId);

  return {
    id: channel.id,
    name: channel.name,
    kind: channel.kind,
    description: channel.description || null,
    target_group_ids: targetGroupIds,
    group_names: groupNames,
    event_id: channel.event_id || null,
    session_id: channel.session_id || null,
    created_by: channel.created_by || null,
    created_at: channel.created_at,
    last_message_at: stats?.last_message_at || null,
    unread_count: Number(unreadRow?.cnt || 0),
  };
}

function hydratePoll(db, pollRow, currentUserId) {
  if (!pollRow) return null;

  const options = db
    .prepare(
      `SELECT o.id, o.poll_id, o.label, o.created_by_user_id,
              (SELECT COUNT(*) FROM chat_poll_votes v WHERE v.option_id = o.id) AS votes_count,
              EXISTS(
                SELECT 1 FROM chat_poll_votes v
                WHERE v.option_id = o.id AND v.user_id = ?
              ) AS user_voted
       FROM chat_poll_options o
       WHERE o.poll_id = ?
       ORDER BY o.id ASC`
    )
    .all(currentUserId, pollRow.id);

  const formattedOptions = options.map((opt) => ({
    id: opt.id,
    poll_id: opt.poll_id,
    label: opt.label,
    created_by_user_id: opt.created_by_user_id || null,
    votes_count: Number(opt.votes_count || 0),
    user_voted: Boolean(opt.user_voted),
  }));

  const totalVotes = formattedOptions.reduce((sum, opt) => sum + opt.votes_count, 0);
  const isClosed = pollRow.closes_at
    ? new Date(pollRow.closes_at).getTime() <= Date.now()
    : false;

  return {
    id: pollRow.id,
    message_id: pollRow.message_id,
    question: pollRow.question,
    allow_multiple: Boolean(pollRow.allow_multiple),
    allow_custom_options: Boolean(pollRow.allow_custom_options),
    closes_at: pollRow.closes_at || null,
    created_at: pollRow.created_at,
    is_closed: isClosed,
    total_votes: totalVotes,
    options: formattedOptions,
  };
}

function formatAttachment(att) {
  return {
    id: att.id,
    message_id: att.message_id,
    original_name: att.original_name,
    mime_type: att.mime_type,
    size_bytes: Number(att.size_bytes),
    created_at: att.created_at,
    url: `/api/chat/attachments/${att.id}/file`,
  };
}

function hydrateMessage(db, row, currentUserId) {
  const attachments = db
    .prepare('SELECT * FROM chat_attachments WHERE message_id = ? ORDER BY id ASC')
    .all(row.id)
    .map(formatAttachment);

  const pollRow = db.prepare('SELECT * FROM chat_polls WHERE message_id = ?').get(row.id);
  const poll = hydratePoll(db, pollRow, currentUserId);

  return {
    id: row.id,
    channel_id: row.channel_id,
    user_id: row.user_id,
    parent_message_id: row.parent_message_id || null,
    content: row.content,
    created_at: row.created_at,
    author_name: `${row.first_name || ''} ${row.last_name || ''}`.trim() || 'Membre',
    author_role: row.role || 'membre',
    attachments,
    poll,
  };
}

function parsePollInput(rawPoll) {
  if (!rawPoll) return null;
  let parsed = rawPoll;
  if (typeof rawPoll === 'string') {
    try {
      parsed = JSON.parse(rawPoll);
    } catch {
      throw new AppError(400, 'Format du sondage invalide.');
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new AppError(400, 'Format du sondage invalide.');
  }

  const question = String(parsed.question || '').trim();
  if (!question) {
    throw new AppError(400, 'La question du sondage est requise.');
  }

  const rawOptions = Array.isArray(parsed.options) ? parsed.options : [];
  const options = rawOptions.map((o) => String(o || '').trim()).filter(Boolean);
  const allowCustom = Boolean(parsed.allow_custom_options);

  if (options.length < (allowCustom ? 1 : 2)) {
    throw new AppError(
      400,
      allowCustom
        ? 'Le sondage doit contenir au moins 1 option.'
        : 'Le sondage doit contenir au moins 2 options.'
    );
  }

  const durationHours = parsed.duration_hours ? Number(parsed.duration_hours) : 0;
  let closesAt = null;
  if (Number.isFinite(durationHours) && durationHours > 0) {
    closesAt = new Date(Date.now() + durationHours * 3600 * 1000).toISOString();
  }

  return {
    question,
    options,
    allow_multiple: Boolean(parsed.allow_multiple) ? 1 : 0,
    allow_custom_options: allowCustom ? 1 : 0,
    closes_at: closesAt,
  };
}

function markChannelRead(db, channelId, userId, lastMessageId) {
  if (!lastMessageId) return;
  db.prepare(
    `INSERT INTO chat_reads (channel_id, user_id, last_read_message_id, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(channel_id, user_id) DO UPDATE SET
       last_read_message_id = MAX(chat_reads.last_read_message_id, excluded.last_read_message_id),
       updated_at = datetime('now')`
  ).run(channelId, userId, lastMessageId);
}

async function createChannelMessage(db, { channelId, user, body, files }) {
  const content = String(body?.content || '').trim();
  const parentMessageId = body?.parent_message_id ? Number(body.parent_message_id) : null;
  const pollInput = parsePollInput(body?.poll);
  const uploadedFiles = Array.isArray(files) ? files : [];

  if (!content && uploadedFiles.length === 0 && !pollInput) {
    throw new AppError(400, 'Le message doit contenir du texte, une pièce jointe ou un sondage.');
  }

  for (const file of uploadedFiles) {
    if (isAcceptedDisplayImage(file)) {
      await convertUploadedImageToWebp(file, { maxDimension: 1920, quality: 82 });
    }
  }

  if (parentMessageId) {
    const parentMsg = db
      .prepare('SELECT id, channel_id FROM chat_messages WHERE id = ?')
      .get(parentMessageId);
    if (!parentMsg || parentMsg.channel_id !== channelId) {
      throw new AppError(400, 'Message parent introuvable dans ce canal.');
    }
  }

  const tx = db.transaction(() => {
    const msgInfo = db
      .prepare(
        `INSERT INTO chat_messages (channel_id, user_id, parent_message_id, content)
         VALUES (?, ?, ?, ?)`
      )
      .run(channelId, user.id, parentMessageId, content);

    const messageId = Number(msgInfo.lastInsertRowid);

    const insertAtt = db.prepare(
      `INSERT INTO chat_attachments (message_id, original_name, mime_type, size_bytes, stored_path)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const file of uploadedFiles) {
      insertAtt.run(
        messageId,
        file.originalname || 'fichier',
        file.mimetype || 'application/octet-stream',
        file.size || 0,
        file.path
      );
    }

    if (pollInput) {
      const pollInfo = db
        .prepare(
          `INSERT INTO chat_polls (message_id, question, allow_multiple, allow_custom_options, closes_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          messageId,
          pollInput.question,
          pollInput.allow_multiple,
          pollInput.allow_custom_options,
          pollInput.closes_at
        );
      const pollId = Number(pollInfo.lastInsertRowid);
      const insertOpt = db.prepare(
        `INSERT INTO chat_poll_options (poll_id, label, created_by_user_id)
         VALUES (?, ?, ?)`
      );
      for (const label of pollInput.options) {
        insertOpt.run(pollId, label, user.id);
      }
    }

    markChannelRead(db, channelId, user.id, messageId);
    return messageId;
  });

  const messageId = tx();
  const row = db
    .prepare(
      `SELECT m.*, u.first_name, u.last_name, u.role
       FROM chat_messages m
       JOIN users u ON u.id = m.user_id
       WHERE m.id = ?`
    )
    .get(messageId);

  return {
    ...hydrateMessage(db, row, user.id),
    replies: [],
  };
}

function sendBestEffortNotifications(recipients, { subject, text, html, templateCode }) {
  if (!Array.isArray(recipients) || recipients.length === 0) return;
  const uniqueEmails = [...new Set(recipients.map((r) => r?.email).filter(Boolean))];
  if (uniqueEmails.length === 0) return;

  Promise.allSettled(
    uniqueEmails.map((email) =>
      sendTransactionalEmail({
        to: email,
        subject,
        text,
        html,
        templateCode,
      })
    )
  ).catch(() => {
    // Best-effort notification: never crash or block caller
  });
}

router.use(authenticate);

/**
 * GET /api/chat/channels
 * List accessible channels with unread count and last message timestamp.
 */
router.get(
  '/channels',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM chat_channels ORDER BY id DESC').all();
    const groupNamesMap = getGroupNamesMap(db);

    const channels = rows
      .filter((ch) => canAccessChannel(db, req.user, ch))
      .map((ch) => formatChannel(db, ch, req.user.id, groupNamesMap))
      .sort((a, b) => {
        const dateA = a.last_message_at || a.created_at || '';
        const dateB = b.last_message_at || b.created_at || '';
        if (dateB !== dateA) return dateB.localeCompare(dateA);
        return b.id - a.id;
      });

    res.json({ channels });
  })
);

/**
 * POST /api/chat/channels
 * Create a manual discussion channel.
 */
router.post(
  '/channels',
  requireRole('administrateur', 'president', 'secretaire', 'encadrant'),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      throw new AppError(400, 'Le nom du canal est requis.');
    }

    const description = req.body?.description ? String(req.body.description).trim() : null;
    const rawGroupIds = Array.isArray(req.body?.target_group_ids) ? req.body.target_group_ids : [];
    const targetGroupIds = [
      ...new Set(rawGroupIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)),
    ];

    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO chat_channels (name, kind, description, target_group_ids_json, created_by)
         VALUES (?, 'manual', ?, ?, ?)`
      )
      .run(
        name,
        description,
        targetGroupIds.length > 0 ? JSON.stringify(targetGroupIds) : null,
        req.user.id
      );

    const created = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ channel: formatChannel(db, created, req.user.id) });
  })
);

/**
 * PUT /api/chat/channels/:id
 * Update a channel's metadata or target groups.
 */
router.put(
  '/channels/:id',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const channelId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(channelId);
    if (!existing) {
      throw new AppError(404, 'Canal introuvable.');
    }

    const name =
      req.body?.name !== undefined ? String(req.body.name || '').trim() : existing.name;
    if (!name) {
      throw new AppError(400, 'Le nom du canal ne peut pas être vide.');
    }

    const description =
      req.body?.description !== undefined
        ? req.body.description
          ? String(req.body.description).trim()
          : null
        : existing.description;

    let targetGroupIdsJson = existing.target_group_ids_json;
    if (req.body?.target_group_ids !== undefined) {
      const rawGroupIds = Array.isArray(req.body.target_group_ids) ? req.body.target_group_ids : [];
      const targetGroupIds = [
        ...new Set(rawGroupIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)),
      ];
      targetGroupIdsJson = targetGroupIds.length > 0 ? JSON.stringify(targetGroupIds) : null;
    }

    db.prepare(
      `UPDATE chat_channels
       SET name = ?, description = ?, target_group_ids_json = ?
       WHERE id = ?`
    ).run(name, description, targetGroupIdsJson, channelId);

    const updated = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(channelId);
    res.json({ channel: formatChannel(db, updated, req.user.id) });
  })
);

/**
 * DELETE /api/chat/channels/:id
 * Delete a channel and its associated files.
 */
router.delete(
  '/channels/:id',
  requireRole('administrateur', 'president', 'secretaire'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const channelId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(channelId);
    if (!existing) {
      throw new AppError(404, 'Canal introuvable.');
    }

    const attachments = db
      .prepare(
        `SELECT a.stored_path
         FROM chat_attachments a
         JOIN chat_messages m ON m.id = a.message_id
         WHERE m.channel_id = ?`
      )
      .all(channelId);

    db.prepare('DELETE FROM chat_channels WHERE id = ?').run(channelId);

    for (const att of attachments) {
      if (att.stored_path && fs.existsSync(att.stored_path)) {
        try {
          fs.unlinkSync(att.stored_path);
        } catch {
          // Ignore disk cleanup errors
        }
      }
    }

    res.json({ ok: true });
  })
);

/**
 * GET /api/chat/channels/:id/messages
 * Return channel metadata and threaded messages with attachments and polls, and update read state.
 */
router.get(
  '/channels/:id/messages',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const channelId = Number(req.params.id);
    const channel = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(channelId);
    if (!channel) {
      throw new AppError(404, 'Canal introuvable.');
    }
    if (!canAccessChannel(db, req.user, channel)) {
      throw new AppError(403, 'Accès refusé à ce canal.');
    }

    const rows = db
      .prepare(
        `SELECT m.*, u.first_name, u.last_name, u.role
         FROM chat_messages m
         JOIN users u ON u.id = m.user_id
         WHERE m.channel_id = ?
         ORDER BY m.id ASC`
      )
      .all(channelId);

    const topLevel = [];
    const byId = new Map();

    for (const row of rows) {
      const hydrated = hydrateMessage(db, row, req.user.id);
      if (!row.parent_message_id) {
        hydrated.replies = [];
        topLevel.push(hydrated);
        byId.set(hydrated.id, hydrated);
      }
    }

    for (const row of rows) {
      if (row.parent_message_id) {
        const parent = byId.get(row.parent_message_id);
        if (parent) {
          parent.replies.push(hydrateMessage(db, row, req.user.id));
        }
      }
    }

    if (rows.length > 0) {
      const maxId = rows[rows.length - 1].id;
      markChannelRead(db, channelId, req.user.id, maxId);
    }

    res.json({
      channel: formatChannel(db, channel, req.user.id),
      messages: topLevel,
    });
  })
);

/**
 * POST /api/chat/channels/:id/messages
 * Post a message (JSON or multipart/form-data with up to 5 files, 25 Mo max each) and optional poll.
 */
router.post(
  '/channels/:id/messages',
  upload.array('files', MAX_FILES_PER_MESSAGE),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const channelId = Number(req.params.id);
    const channel = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(channelId);
    if (!channel) {
      cleanupFiles(req.files);
      throw new AppError(404, 'Canal introuvable.');
    }
    if (!canAccessChannel(db, req.user, channel)) {
      cleanupFiles(req.files);
      throw new AppError(403, 'Accès refusé à ce canal.');
    }

    try {
      const message = await createChannelMessage(db, {
        channelId,
        user: req.user,
        body: req.body,
        files: req.files,
      });
      res.status(201).json({ message });
    } catch (err) {
      cleanupFiles(req.files);
      throw err;
    }
  })
);

/**
 * POST /api/chat/events/:eventId/message
 * Lazily create event channel if needed, post message, and notify registered participants (best-effort).
 */
router.post(
  '/events/:eventId/message',
  upload.array('files', MAX_FILES_PER_MESSAGE),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const eventId = Number(req.params.eventId);
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    if (!event) {
      cleanupFiles(req.files);
      throw new AppError(404, 'Événement introuvable.');
    }

    if (!canAccessChannel(db, req.user, { kind: 'event', event_id: eventId })) {
      cleanupFiles(req.files);
      throw new AppError(403, 'Accès refusé au canal de cet événement.');
    }

    let channel = db.prepare('SELECT * FROM chat_channels WHERE event_id = ?').get(eventId);
    if (!channel) {
      const info = db
        .prepare(
          `INSERT INTO chat_channels (name, kind, description, event_id, created_by)
           VALUES (?, 'event', ?, ?, ?)`
        )
        .run(event.title, event.description || null, eventId, req.user.id);
      channel = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(info.lastInsertRowid);
    }

    let message;
    try {
      message = await createChannelMessage(db, {
        channelId: channel.id,
        user: req.user,
        body: req.body,
        files: req.files,
      });
    } catch (err) {
      cleanupFiles(req.files);
      throw err;
    }

    const recipients = db
      .prepare(
        `SELECT DISTINCT u.email
         FROM event_registrations r
         LEFT JOIN minors mi ON mi.id = r.minor_id
         JOIN users u ON u.id = COALESCE(r.user_id, mi.parent_user_id)
         WHERE r.event_id = ?
           AND r.status != 'cancelled'
           AND u.id != ?
           AND u.email IS NOT NULL`
      )
      .all(eventId, req.user.id);

    const preview = message.content ? message.content.slice(0, 240) : 'Nouveau message avec pièce jointe ou sondage.';
    sendBestEffortNotifications(recipients, {
      subject: `[Montpellier Parkour] Nouveau message — ${event.title}`,
      text: `${message.author_name} a publié dans le canal "${event.title}" :\n\n${preview}`,
      html: `<p><strong>${message.author_name}</strong> a publié dans le canal <em>${event.title}</em> :</p><p>${preview}</p>`,
      templateCode: 'chat_event_notification',
    });

    res.status(201).json({
      channel: formatChannel(db, channel, req.user.id),
      message,
    });
  })
);

/**
 * POST /api/chat/sessions/:sessionId/message
 * Lazily create session channel if needed, post message, and notify group members (best-effort).
 */
router.post(
  '/sessions/:sessionId/message',
  upload.array('files', MAX_FILES_PER_MESSAGE),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const sessionId = Number(req.params.sessionId);
    const session = db.prepare('SELECT * FROM planning_sessions WHERE id = ?').get(sessionId);
    if (!session) {
      cleanupFiles(req.files);
      throw new AppError(404, 'Séance introuvable.');
    }

    if (!canAccessChannel(db, req.user, { kind: 'session', session_id: sessionId })) {
      cleanupFiles(req.files);
      throw new AppError(403, 'Accès refusé au canal de cette séance.');
    }

    let channel = db.prepare('SELECT * FROM chat_channels WHERE session_id = ?').get(sessionId);
    if (!channel) {
      const info = db
        .prepare(
          `INSERT INTO chat_channels (name, kind, description, session_id, created_by)
           VALUES (?, 'session', ?, ?, ?)`
        )
        .run(session.title, session.notes || null, sessionId, req.user.id);
      channel = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(info.lastInsertRowid);
    }

    let message;
    try {
      message = await createChannelMessage(db, {
        channelId: channel.id,
        user: req.user,
        body: req.body,
        files: req.files,
      });
    } catch (err) {
      cleanupFiles(req.files);
      throw err;
    }

    const recipients = db
      .prepare(
        `SELECT DISTINCT u.email
         FROM users u
         WHERE u.id != ?
           AND u.email IS NOT NULL
           AND (
             u.assigned_group_id = ?
             OR EXISTS (
               SELECT 1
               FROM memberships m
               LEFT JOIN minors mi ON mi.id = m.minor_id
               WHERE (m.user_id = u.id OR mi.parent_user_id = u.id)
                 AND m.group_id = ?
                 AND m.status IN ('active', 'pending_docs', 'pending_payment')
             )
           )`
      )
      .all(req.user.id, session.group_id, session.group_id);

    const preview = message.content ? message.content.slice(0, 240) : 'Nouveau message avec pièce jointe ou sondage.';
    sendBestEffortNotifications(recipients, {
      subject: `[Montpellier Parkour] Nouveau message — ${session.title}`,
      text: `${message.author_name} a publié dans le canal "${session.title}" :\n\n${preview}`,
      html: `<p><strong>${message.author_name}</strong> a publié dans le canal <em>${session.title}</em> :</p><p>${preview}</p>`,
      templateCode: 'chat_session_notification',
    });

    res.status(201).json({
      channel: formatChannel(db, channel, req.user.id),
      message,
    });
  })
);

/**
 * POST /api/chat/polls/:pollId/vote
 * Toggle a vote on a poll option.
 */
router.post(
  '/polls/:pollId/vote',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const pollId = Number(req.params.pollId);
    const optionId = Number(req.body?.option_id);

    if (!optionId) {
      throw new AppError(400, 'option_id est requis.');
    }

    const pollContext = db
      .prepare(
        `SELECT p.*, m.channel_id
         FROM chat_polls p
         JOIN chat_messages m ON m.id = p.message_id
         WHERE p.id = ?`
      )
      .get(pollId);

    if (!pollContext) {
      throw new AppError(404, 'Sondage introuvable.');
    }

    const channel = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(pollContext.channel_id);
    if (!canAccessChannel(db, req.user, channel)) {
      throw new AppError(403, 'Accès refusé à ce sondage.');
    }

    if (pollContext.closes_at && new Date(pollContext.closes_at).getTime() <= Date.now()) {
      throw new AppError(400, 'Ce sondage est clôturé.');
    }

    const option = db
      .prepare('SELECT id FROM chat_poll_options WHERE id = ? AND poll_id = ?')
      .get(optionId, pollId);
    if (!option) {
      throw new AppError(404, 'Option de sondage introuvable.');
    }

    const tx = db.transaction(() => {
      const existingVote = db
        .prepare(
          'SELECT id FROM chat_poll_votes WHERE poll_id = ? AND option_id = ? AND user_id = ?'
        )
        .get(pollId, optionId, req.user.id);

      if (existingVote) {
        db.prepare('DELETE FROM chat_poll_votes WHERE id = ?').run(existingVote.id);
      } else {
        if (!pollContext.allow_multiple) {
          db.prepare('DELETE FROM chat_poll_votes WHERE poll_id = ? AND user_id = ?').run(
            pollId,
            req.user.id
          );
        }
        db.prepare(
          'INSERT INTO chat_poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)'
        ).run(pollId, optionId, req.user.id);
      }
    });

    tx();

    const updatedPoll = db.prepare('SELECT * FROM chat_polls WHERE id = ?').get(pollId);
    res.json({ poll: hydratePoll(db, updatedPoll, req.user.id) });
  })
);

/**
 * POST /api/chat/polls/:pollId/options
 * Add a custom option to an open poll if allow_custom_options is enabled.
 */
router.post(
  '/polls/:pollId/options',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const pollId = Number(req.params.pollId);
    const label = String(req.body?.label || '').trim();

    if (!label) {
      throw new AppError(400, 'Le libellé de l’option est requis.');
    }

    const pollContext = db
      .prepare(
        `SELECT p.*, m.channel_id
         FROM chat_polls p
         JOIN chat_messages m ON m.id = p.message_id
         WHERE p.id = ?`
      )
      .get(pollId);

    if (!pollContext) {
      throw new AppError(404, 'Sondage introuvable.');
    }

    const channel = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(pollContext.channel_id);
    if (!canAccessChannel(db, req.user, channel)) {
      throw new AppError(403, 'Accès refusé à ce sondage.');
    }

    if (!pollContext.allow_custom_options) {
      throw new AppError(403, 'L’ajout d’options personnalisées est désactivé pour ce sondage.');
    }

    if (pollContext.closes_at && new Date(pollContext.closes_at).getTime() <= Date.now()) {
      throw new AppError(400, 'Ce sondage est clôturé.');
    }

    const info = db
      .prepare(
        'INSERT INTO chat_poll_options (poll_id, label, created_by_user_id) VALUES (?, ?, ?)'
      )
      .run(pollId, label, req.user.id);

    const createdOption = db
      .prepare('SELECT * FROM chat_poll_options WHERE id = ?')
      .get(info.lastInsertRowid);

    const updatedPoll = db.prepare('SELECT * FROM chat_polls WHERE id = ?').get(pollId);
    res.status(201).json({
      option: {
        id: createdOption.id,
        poll_id: createdOption.poll_id,
        label: createdOption.label,
        created_by_user_id: createdOption.created_by_user_id,
        votes_count: 0,
        user_voted: false,
      },
      poll: hydratePoll(db, updatedPoll, req.user.id),
    });
  })
);

/**
 * GET /api/chat/attachments/:id/file
 * Serve an attachment file (supports HTTP Range requests via res.sendFile).
 */
router.get(
  '/attachments/:id/file',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const attachmentId = Number(req.params.id);
    const attachment = db
      .prepare(
        `SELECT a.*, m.channel_id
         FROM chat_attachments a
         JOIN chat_messages m ON m.id = a.message_id
         WHERE a.id = ?`
      )
      .get(attachmentId);

    if (!attachment) {
      throw new AppError(404, 'Pièce jointe introuvable.');
    }

    const channel = db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(attachment.channel_id);
    if (!canAccessChannel(db, req.user, channel)) {
      throw new AppError(403, 'Accès refusé à cette pièce jointe.');
    }

    const chatRoot = path.resolve(getConfig().uploadsDir, 'chat');
    const resolvedPath = path.resolve(chatRoot, path.basename(attachment.stored_path));
    if (!resolvedPath.startsWith(chatRoot + path.sep) || !fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
      throw new AppError(404, 'Fichier introuvable sur le serveur.');
    }

    const mime = String(attachment.mime_type || '').toLowerCase();
    const isInlineSafe = INLINE_SAFE_MIMES.has(mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (isInlineSafe) {
      res.type(mime);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${encodeURIComponent(attachment.original_name)}"`
      );
    } else {
      res.type('application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(attachment.original_name)}"`
      );
    }
    return res.sendFile(resolvedPath);
  })
);

export default router;
