import nodemailer from 'nodemailer';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isBrevoConfigured() {
  const { brevoApiKey, smtpHost, smtpUser, smtpPass } = getConfig();
  return Boolean(brevoApiKey || (smtpHost && smtpUser && smtpPass));
}

function logEmail({ recipient, subject, templateCode, status, error = null }) {
  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO email_logs (recipient, subject, template_code, status, error)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(recipient, subject, templateCode || null, status, error);
  return info.lastInsertRowid;
}

function parseSender(rawFrom) {
  const str = String(rawFrom || '').trim();
  const match = str.match(/^(.*?)\s*<([^>]+)>$/);
  if (match) {
    const name = match[1].replace(/^["']|["']$/g, '').trim();
    const email = match[2].trim();
    return name ? { name, email } : { email };
  }
  return { email: str || 'noreply@montpellier-parkour.com' };
}

/**
 * Send a transactional email via Brevo HTTP API v3 (BREVO_API_KEY),
 * falling back to Nodemailer SMTP if configured, or recording a dry-run log.
 */
export async function sendTransactionalEmail({
  to,
  subject,
  html,
  text,
  templateCode = 'generic',
  attachments = [],
}) {
  const { brevoApiKey, smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom } = getConfig();

  if (!to) {
    return { status: 'skipped', reason: 'missing_recipient' };
  }

  const normalizedAttachments = Array.isArray(attachments)
    ? attachments.filter((a) => a && a.filename && a.content)
    : [];

  if (brevoApiKey) {
    try {
      const payload = {
        sender: parseSender(smtpFrom),
        to: [{ email: to }],
        subject,
        htmlContent: html || `<p>${escapeHtml(subject)}</p>`,
        textContent: text || subject,
      };
      if (normalizedAttachments.length > 0) {
        payload.attachment = normalizedAttachments.map((a) => ({
          name: a.filename,
          content: Buffer.isBuffer(a.content)
            ? a.content.toString('base64')
            : Buffer.from(a.content).toString('base64'),
        }));
      }

      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoApiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(`Brevo API ${response.status}: ${errText.slice(0, 200)}`);
      }

      const logId = logEmail({
        recipient: to,
        subject,
        templateCode,
        status: 'sent',
      });
      return { status: 'sent', logId };
    } catch (err) {
      const logId = logEmail({
        recipient: to,
        subject,
        templateCode,
        status: 'failed',
        error: err?.message || 'Brevo API error',
      });
      return { status: 'failed', logId, error: err?.message };
    }
  }

  if (!smtpHost || !smtpUser || !smtpPass) {
    const logId = logEmail({
      recipient: to,
      subject,
      templateCode,
      status: 'dry_run',
      error: null,
    });
    return { status: 'dry_run', logId };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: smtpFrom,
      to,
      subject,
      text: text || subject,
      html: html || `<p>${subject}</p>`,
      ...(normalizedAttachments.length > 0
        ? {
            attachments: normalizedAttachments.map((a) => ({
              filename: a.filename,
              content: a.content,
              contentType: a.contentType || 'application/pdf',
            })),
          }
        : {}),
    });

    const logId = logEmail({
      recipient: to,
      subject,
      templateCode,
      status: 'sent',
    });
    return { status: 'sent', logId };
  } catch (err) {
    const logId = logEmail({
      recipient: to,
      subject,
      templateCode,
      status: 'failed',
      error: err?.message || 'SMTP error',
    });
    return { status: 'failed', logId, error: err?.message };
  }
}

/**
 * Synchronize AMP user contacts with Brevo Contacts API (or execute a dry-run sync).
 */
export async function syncContactsToBrevo() {
  const db = getDb();
  const { brevoApiKey, brevoListId } = getConfig();

  const users = db
    .prepare(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.role,
              EXISTS(
                SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.status = 'active'
              ) AS has_active_membership
       FROM users u
       ORDER BY u.id ASC`
    )
    .all();

  if (!brevoApiKey) {
    const nowIso = new Date().toISOString();
    const updateStmt = db.prepare(`UPDATE users SET brevo_synced_at = datetime('now') WHERE id = ?`);
    const tx = db.transaction((rows) => {
      for (const user of rows) {
        updateStmt.run(user.id);
      }
    });
    tx(users);

    logEmail({
      recipient: `sync:${users.length}-contacts`,
      subject: `Synchronisation Brevo (dry-run, ${users.length} contacts)`,
      templateCode: 'brevo_sync',
      status: 'dry_run',
    });

    return {
      mode: 'dry_run',
      syncedCount: users.length,
      failedCount: 0,
      syncedAt: nowIso,
      message: 'Clé BREVO_API_KEY absente : synchronisation simulée enregistrée.',
    };
  }

  let syncedCount = 0;
  let failedCount = 0;
  const errors = [];

  for (const user of users) {
    try {
      const payload = {
        email: user.email,
        updateEnabled: true,
        attributes: {
          PRENOM: user.first_name,
          NOM: user.last_name,
          ROLE_AMP: user.role,
          ADHERENT_ACTIF: Boolean(user.has_active_membership),
          ...(user.phone ? { SMS: user.phone } : {}),
        },
        ...(brevoListId ? { listIds: [brevoListId] } : {}),
      };

      const resp = await fetch('https://api.brevo.com/v3/contacts', {
        method: 'POST',
        headers: {
          'api-key': brevoApiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!resp.ok) {
        const bodyText = await resp.text();
        failedCount += 1;
        errors.push({ email: user.email, status: resp.status, body: bodyText });
      } else {
        db.prepare(`UPDATE users SET brevo_synced_at = datetime('now') WHERE id = ?`).run(user.id);
        syncedCount += 1;
      }
    } catch (err) {
      failedCount += 1;
      errors.push({ email: user.email, error: err.message });
    }
  }

  logEmail({
    recipient: `sync:${syncedCount}-contacts`,
    subject: `Synchronisation Brevo API (${syncedCount} OK, ${failedCount} erreurs)`,
    templateCode: 'brevo_sync',
    status: failedCount > 0 && syncedCount === 0 ? 'failed' : 'sent',
    error: errors.length ? JSON.stringify(errors.slice(0, 5)) : null,
  });

  return {
    mode: 'live',
    syncedCount,
    failedCount,
    errors: errors.slice(0, 10),
    syncedAt: new Date().toISOString(),
  };
}
