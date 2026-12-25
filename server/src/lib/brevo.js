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

const NOTICE_BOX_STYLES = {
  info: { bg: '#EFF6FF', border: '#BFDBFE', accent: '#0284C7', title: '#0369A1', text: '#1E3A8A' },
  success: { bg: '#ECFDF5', border: '#A7F3D0', accent: '#059669', title: '#065F46', text: '#064E3B' },
  warning: { bg: '#FFFBEB', border: '#FDE68A', accent: '#D97706', title: '#92400E', text: '#78350F' },
  danger: { bg: '#FEF2F2', border: '#FECACA', accent: '#DC2626', title: '#991B1B', text: '#7F1D1D' },
  neutral: { bg: '#F4EFE6', border: '#E5E0D8', accent: '#141821', title: '#141821', text: '#334155' },
};

export function renderEmailNoticeBox({ tone = 'info', title = '', bodyHtml = '' }) {
  const s = NOTICE_BOX_STYLES[tone] || NOTICE_BOX_STYLES.info;
  return `<div style="background:${s.bg};border:1px solid ${s.border};border-left:4px solid ${s.accent};border-radius:10px;padding:14px 16px;margin:16px 0;">
${title ? `<div style="font-weight:700;color:${s.title};margin-bottom:4px;font-size:14px;">${title}</div>` : ''}
<div style="margin:0;font-size:13px;color:${s.text};line-height:1.55;">${bodyHtml}</div>
</div>`;
}

export function renderAmpEmailHtml({
  eyebrow = 'Association Montpellier Parkour',
  title = '',
  bodyHtml = '',
  ctaLabel = '',
  ctaUrl = '',
  note = '',
}) {
  const baseUrl = String(getConfig().appPublicUrl || 'https://montpellier-parkour.com').replace(/\/+$/, '');
  const logoUrl = `${baseUrl}/assets/official/drive/visuel-face-blanc-trim.webp`;
  const resolvedCtaUrl =
    ctaUrl && ctaUrl.startsWith('/') ? `${baseUrl}${ctaUrl}` : ctaUrl || baseUrl;

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8" /></head>
<body style="margin:0;padding:16px;background:#FAF8F5;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#141821;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #D6CFC3;border-radius:16px;overflow:hidden;">
    <div style="background:#141821;padding:20px 24px;border-bottom:4px solid #0284C7;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="52" valign="middle">
            <img src="${escapeHtml(logoUrl)}" alt="Logo AMP" width="40" height="40" style="display:block;object-fit:contain;" />
          </td>
          <td valign="middle">
            <div style="color:#38BDF8;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">Association Montpellier Parkour</div>
            <div style="color:#FFFFFF;font-size:15px;font-weight:800;margin-top:2px;">Loi 1901 - Affiliée FPK depuis 2009</div>
          </td>
        </tr>
      </table>
    </div>
    <div style="background:#FFFFFF;padding:26px 24px;font-size:14px;line-height:1.65;color:#1E293B;">
      ${eyebrow ? `<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#0284C7;margin-bottom:6px;">${escapeHtml(eyebrow)}</div>` : ''}
      ${title ? `<h2 style="margin:0 0 16px;font-size:20px;font-weight:800;color:#141821;line-height:1.25;">${escapeHtml(title)}</h2>` : ''}
      ${bodyHtml}
      ${
        ctaLabel
          ? `<div style="margin-top:22px;margin-bottom:${note ? '14px' : '4px'};"><a href="${escapeHtml(
              resolvedCtaUrl
            )}" style="display:inline-block;background:#0284C7;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:11px 22px;border-radius:10px;">${escapeHtml(
              ctaLabel
            )}</a></div>`
          : ''
      }
      ${note ? `<p style="margin:12px 0 0;font-size:12px;color:#64748B;">${escapeHtml(note)}</p>` : ''}
    </div>
    <div style="background:#F4EFE6;padding:16px 24px;border-top:1px solid #E5E0D8;font-size:12px;color:#525B6C;text-align:center;">
      <div style="font-weight:600;color:#141821;">Association Montpellier Parkour (AMP)</div>
      <div style="margin-top:4px;">100 % bénévole - Affiliée Fédération de Parkour (FPK) - <span style="font-family:monospace;">montpellier-parkour.com</span></div>
      <div style="margin-top:10px;padding-top:10px;border-top:1px solid #E5E0D8;font-size:11px;line-height:1.5;color:#64748B;">
        E-mail de service automatique envoyé suite à vos actions sur la plateforme AMP - ceci n’est pas une newsletter ni un message promotionnel.
      </div>
    </div>
  </div>
</body>
</html>`;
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
