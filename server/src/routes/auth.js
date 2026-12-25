import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { getDb } from '../db.js';
import { getConfig } from '../config.js';
import { notifyMemberSync } from '../lib/syncWebhook.js';
import { convertUploadedImageToWebp, isAcceptedDisplayImage } from '../lib/images.js';
import {
  authenticate,
  optionalAuth,
  sanitizeUser,
  signSessionToken,
  sign2FAToken,
  setAuthCookie,
  clearAuthCookie,
} from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { escapeHtml, renderAmpEmailHtml, sendTransactionalEmail } from '../lib/brevo.js';
import { normalizeBirthDate } from './memberships.js';

function normalizeGender(raw) {
  const value = String(raw || '').trim().toLowerCase();
  return ['homme', 'femme', 'autre'].includes(value) ? value : null;
}

const router = Router();

export function issueEmailVerification(db, userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare(
    "UPDATE users SET email_verification_token = ?, email_verification_sent_at = datetime('now') WHERE id = ?"
  ).run(token, userId);
  const { publicUrl } = getConfig();
  return `${publicUrl}/verifier-email?token=${encodeURIComponent(token)}`;
}

export function issuePasswordReset(db, userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare(
    "UPDATE users SET password_reset_token = ?, password_reset_expires_at = datetime('now', '+24 hours') WHERE id = ?"
  ).run(token, userId);
  const { publicUrl } = getConfig();
  return `${publicUrl}/reinitialiser-mot-de-passe?token=${encodeURIComponent(token)}`;
}
const DUMMY_BCRYPT_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10);
const pending2FAAttempts = new Map();
const loginFailures = new Map();
const MAX_LOGIN_FAILURES_PER_EMAIL = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

function validatePasswordPolicy(password) {
  if (!password || !password.trim() || password.length < 8) {
    throw new AppError(400, 'Le mot de passe doit contenir au moins 8 caractères non vides.');
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new AppError(400, 'Le mot de passe ne doit pas dépasser 72 octets.');
  }
}

function verifyTotpWithReplayCheck(db, userRow, code, secretOverride = null) {
  const secret = secretOverride || userRow.totp_secret;
  if (!secret || !authenticator.verify({ token: code, secret })) {
    return false;
  }
  const currentStep = Math.floor(Date.now() / 30000);
  if (userRow.totp_last_step !== null && userRow.totp_last_step !== undefined && Number(userRow.totp_last_step) >= currentStep) {
    return false;
  }
  db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(currentStep, userRow.id);
  return true;
}

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = path.join(getConfig().uploadsDir, 'avatars');
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.tmp';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!isAcceptedDisplayImage(file)) {
      return cb(new AppError(400, 'Format image non autorisé (max 10 Mo).'));
    }
    return cb(null, true);
  },
});

function removeLocalAvatarFile(avatarUrl) {
  if (!avatarUrl || !avatarUrl.startsWith('/api/public/avatars/')) return;
  const filename = path.basename(avatarUrl);
  const avatarsRoot = path.resolve(getConfig().uploadsDir, 'avatars');
  const fullPath = path.resolve(avatarsRoot, filename);
  if (fullPath.startsWith(avatarsRoot + path.sep) && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const firstName = String(req.body?.first_name || '').trim();
    const lastName = String(req.body?.last_name || '').trim();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;
    const birthDate = normalizeBirthDate(req.body?.birth_date);
    const gender = normalizeGender(req.body?.gender);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError(400, 'Adresse email invalide.');
    }
    validatePasswordPolicy(password);
    if (!firstName || !lastName) {
      throw new AppError(400, 'Prénom et nom sont obligatoires.');
    }

    const db = getDb();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      throw new AppError(409, 'Un compte existe déjà avec cette adresse email.');
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const info = db
      .prepare(
        `INSERT INTO users (email, password_hash, first_name, last_name, phone, birth_date, gender, role)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'membre')`
      )
      .run(email, passwordHash, firstName, lastName, phone, birthDate, gender);

    const verifyUrl = issueEmailVerification(db, info.lastInsertRowid);
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    const token = signSessionToken(userRow);
    setAuthCookie(res, token);

    await sendTransactionalEmail({
      to: userRow.email,
      subject: 'Bienvenue à Montpellier Parkour (AMP)',
      templateCode: 'welcome',
      html: renderAmpEmailHtml({
        eyebrow: 'Compte créé',
        title: 'Bienvenue dans la communauté AMP',
        bodyHtml: `<p>Bonjour <strong>${escapeHtml(userRow.first_name)}</strong>,</p>
<p>Votre compte Montpellier Parkour est créé. Vous pouvez maintenant déposer un dossier d’adhésion, rattacher vos mineurs ou réserver vos billets événements.</p>
<p>Pour confirmer votre adresse e-mail, cliquez sur le bouton ci-dessous :</p>`,
        ctaLabel: 'Confirmer mon adresse e-mail',
        ctaUrl: verifyUrl,
        note: 'Ce lien est à usage unique.',
      }),
    });

    res.status(201).json({ user: sanitizeUser(userRow) });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const totpCode = req.body?.totp_code ? String(req.body.totp_code).trim() : '';

    if (!email || !password) {
      throw new AppError(400, 'Email et mot de passe requis.');
    }

    const isTestEnv = getConfig().nodeEnv === 'test';
    const lockEntry = !isTestEnv ? loginFailures.get(email) : null;
    if (lockEntry && lockEntry.lockedUntil > Date.now()) {
      throw new AppError(429, 'Trop de tentatives échouées sur ce compte. Réessayez dans 15 minutes.');
    }

    const db = getDb();
    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const passwordMatches = bcrypt.compareSync(password, userRow ? userRow.password_hash : DUMMY_BCRYPT_HASH);
    if (!userRow || !passwordMatches) {
      if (!isTestEnv) {
        const current = loginFailures.get(email);
        const count = current && current.lockedUntil <= Date.now() ? 1 : (current?.count || 0) + 1;
        loginFailures.set(email, {
          count,
          lockedUntil: count >= MAX_LOGIN_FAILURES_PER_EMAIL ? Date.now() + LOGIN_LOCK_MS : 0,
        });
      }
      throw new AppError(401, 'Identifiants invalides.');
    }
    if (!isTestEnv) {
      loginFailures.delete(email);
    }

    if (userRow.totp_enabled) {
      if (!userRow.totp_secret) {
        throw new AppError(500, 'Configuration 2FA corrompue.');
      }
      if (!totpCode) {
        const tempToken = sign2FAToken(userRow);
        return res.json({
          requires2FA: true,
          tempToken,
        });
      }
      if (!verifyTotpWithReplayCheck(db, userRow, totpCode)) {
        throw new AppError(401, 'Code d’authentification 2FA invalide.');
      }
    }

    const token = signSessionToken(userRow);
    setAuthCookie(res, token);
    return res.json({
      requires2FA: false,
      user: sanitizeUser(userRow),
    });
  })
);

router.post('/logout', optionalAuth, (req, res) => {
  if (req.user?.id) {
    getDb().prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(req.user.id);
  }
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/me', authenticate, (req, res) => {
  const db = getDb();
  const minorsCount = db
    .prepare('SELECT COUNT(*) as c FROM minors WHERE parent_user_id = ?')
    .get(req.user.id).c;
  const activeMembershipsCount = db
    .prepare("SELECT COUNT(*) as c FROM memberships WHERE user_id = ? AND status = 'active'")
    .get(req.user.id).c;

  res.json({
    user: req.user,
    minorsCount,
    activeMembershipsCount,
  });
});

router.post(
  '/2fa/setup',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!userRow) {
      throw new AppError(404, 'Utilisateur introuvable.');
    }

    if (userRow.totp_enabled) {
      const currentPassword = String(req.body?.current_password || req.body?.password || '');
      const currentCode = String(req.body?.current_code || req.body?.code || '').trim();
      if (!currentPassword || !bcrypt.compareSync(currentPassword, userRow.password_hash)) {
        throw new AppError(403, 'Mot de passe actuel requis pour reconfigurer la 2FA.');
      }
      if (!currentCode || !verifyTotpWithReplayCheck(db, userRow, currentCode)) {
        throw new AppError(403, 'Code 2FA actuel requis pour reconfigurer la 2FA.');
      }
    }

    const secret = authenticator.generateSecret();
    db.prepare('UPDATE users SET totp_pending_secret = ? WHERE id = ?').run(secret, req.user.id);

    const otpauthUrl = authenticator.keyuri(req.user.email, 'Montpellier Parkour', secret);
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

    res.json({
      secret,
      otpauthUrl,
      qrDataUrl,
    });
  })
);

router.post(
  '/2fa/verify',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const code = String(req.body?.code || req.body?.token || '').trim();
    const tempToken = req.body?.tempToken ? String(req.body.tempToken) : '';

    if (!code) {
      throw new AppError(400, 'Code TOTP requis.');
    }

    const db = getDb();
    let targetUserId = null;
    let isLoginFlow = false;
    let tokenJti = null;

    if (tempToken) {
      try {
        const { jwtSecret } = getConfig();
        const payload = jwt.verify(tempToken, jwtSecret, { algorithms: ['HS256'] });
        if (payload.purpose !== '2fa_pending' || !payload.jti) {
          throw new Error('Invalid token purpose');
        }
        const entry = pending2FAAttempts.get(payload.jti) || { count: 0, used: false };
        if (entry.used || entry.count >= 5) {
          throw new Error('Token exhausted');
        }
        tokenJti = payload.jti;
        targetUserId = payload.sub;
        isLoginFlow = true;
      } catch {
        throw new AppError(401, 'Jeton 2FA temporaire expiré ou invalide.');
      }
    } else if (req.user) {
      targetUserId = req.user.id;
    } else {
      throw new AppError(401, 'Authentification ou jeton 2FA requis.');
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId);
    const secretToVerify = isLoginFlow ? userRow?.totp_secret : (userRow?.totp_pending_secret || userRow?.totp_secret);
    if (!userRow || !secretToVerify) {
      throw new AppError(400, 'La configuration 2FA n’a pas été initialisée.');
    }

    const isValid = verifyTotpWithReplayCheck(db, userRow, code, secretToVerify);
    if (!isValid) {
      if (tokenJti) {
        const entry = pending2FAAttempts.get(tokenJti) || { count: 0, used: false };
        entry.count += 1;
        pending2FAAttempts.set(tokenJti, entry);
      }
      throw new AppError(401, 'Code TOTP incorrect.');
    }

    if (tokenJti) {
      pending2FAAttempts.set(tokenJti, { count: 0, used: true });
    }

    if (!isLoginFlow && userRow.totp_pending_secret) {
      db.prepare(
        'UPDATE users SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_enabled = 1, token_version = token_version + 1 WHERE id = ?'
      ).run(userRow.id);
    } else if (!isLoginFlow && !userRow.totp_enabled) {
      db.prepare('UPDATE users SET totp_enabled = 1, token_version = token_version + 1 WHERE id = ?').run(userRow.id);
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id);
    const sessionToken = signSessionToken(updated);
    setAuthCookie(res, sessionToken);

    res.json({
      verified: true,
      enabled: Boolean(updated.totp_enabled),
      user: sanitizeUser(updated),
    });
  })
);

router.post(
  '/2fa/disable',
  authenticate,
  asyncHandler(async (req, res) => {
    const password = String(req.body?.password || '');
    const code = String(req.body?.code || '').trim();
    const db = getDb();
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

    if (!userRow.totp_enabled) {
      return res.json({ enabled: false, user: sanitizeUser(userRow) });
    }

    const passwordOk = Boolean(password && bcrypt.compareSync(password, userRow.password_hash));
    const codeOk = Boolean(code && verifyTotpWithReplayCheck(db, userRow, code));

    if (!passwordOk || !codeOk) {
      throw new AppError(401, 'Mot de passe et code 2FA requis pour désactiver la double authentification.');
    }

    db.prepare(
      'UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_pending_secret = NULL, token_version = token_version + 1 WHERE id = ?'
    ).run(req.user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const sessionToken = signSessionToken(updated);
    setAuthCookie(res, sessionToken);

    res.json({ enabled: false, user: sanitizeUser(updated) });
  })
);

router.post(
  '/avatar',
  authenticate,
  avatarUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'Aucune photo transmise.');
    }

    await convertUploadedImageToWebp(req.file, { maxDimension: 512, quality: 82 });
    const db = getDb();
    const existing = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(req.user.id);
    const newAvatarUrl = `/api/public/avatars/${req.file.filename}`;

    db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(newAvatarUrl, req.user.id);
    removeLocalAvatarFile(existing?.avatar_url);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: sanitizeUser(updated), avatar_url: newAvatarUrl });
  })
);

router.delete(
  '/avatar',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const existing = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(req.user.id);
    db.prepare('UPDATE users SET avatar_url = NULL WHERE id = ?').run(req.user.id);
    removeLocalAvatarFile(existing?.avatar_url);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    notifyMemberSync(req.user.id, { db, snapshot: updated });
    res.json({ user: sanitizeUser(updated) });
  })
);

router.put(
  '/password',
  authenticate,
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body?.current_password || '');
    const newPassword = String(req.body?.new_password || '');

    if (!currentPassword || !newPassword) {
      throw new AppError(400, 'Mot de passe actuel et nouveau mot de passe requis.');
    }
    validatePasswordPolicy(newPassword);

    const db = getDb();
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!userRow || !bcrypt.compareSync(currentPassword, userRow.password_hash)) {
      throw new AppError(401, 'Le mot de passe actuel est incorrect.');
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(
      newHash,
      req.user.id
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    setAuthCookie(res, signSessionToken(updated));

    res.json({ ok: true });
  })
);

router.put(
  '/profile',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!userRow) {
      throw new AppError(404, 'Utilisateur introuvable.');
    }

    const firstName =
      req.body?.first_name !== undefined ? String(req.body.first_name).trim() : userRow.first_name;
    const lastName =
      req.body?.last_name !== undefined ? String(req.body.last_name).trim() : userRow.last_name;
    const phone =
      req.body?.phone !== undefined ? (req.body.phone ? String(req.body.phone).trim() : null) : userRow.phone;
    const birthDate =
      req.body?.birth_date !== undefined ? normalizeBirthDate(req.body.birth_date) : userRow.birth_date;
    const gender =
      req.body?.gender !== undefined ? normalizeGender(req.body.gender) : userRow.gender;

    if (!firstName || !lastName) {
      throw new AppError(400, 'Prénom et nom sont obligatoires.');
    }

    db.prepare('UPDATE users SET first_name = ?, last_name = ?, phone = ?, birth_date = ?, gender = ? WHERE id = ?').run(
      firstName,
      lastName,
      phone,
      birthDate,
      gender,
      req.user.id
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    notifyMemberSync(req.user.id, { db, snapshot: updated });
    res.json({ user: sanitizeUser(updated) });
  })
);

router.get(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const token = String(req.query?.token || '').trim();
    if (!token) {
      throw new AppError(400, 'Jeton de vérification manquant.');
    }

    const db = getDb();
    const user = db
      .prepare('SELECT id, email, first_name FROM users WHERE email_verification_token = ?')
      .get(token);

    if (!user) {
      throw new AppError(400, 'Lien de vérification invalide ou déjà utilisé.');
    }

    db.prepare(
      'UPDATE users SET email_verified = 1, email_verification_token = NULL WHERE id = ?'
    ).run(user.id);

    res.json({ verified: true, email: user.email });
  })
);

router.post(
  '/resend-verification',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!userRow) {
      throw new AppError(404, 'Utilisateur introuvable.');
    }
    if (userRow.email_verified) {
      return res.json({ alreadyVerified: true, email: userRow.email });
    }

    const verifyUrl = issueEmailVerification(db, userRow.id);
    const mailRes = await sendTransactionalEmail({
      to: userRow.email,
      subject: 'Confirmez votre adresse e-mail - Montpellier Parkour',
      templateCode: 'email_verification',
      html: renderAmpEmailHtml({
        eyebrow: 'Sécurité du compte',
        title: 'Confirmez votre adresse e-mail',
        bodyHtml: `<p>Bonjour <strong>${escapeHtml(userRow.first_name)}</strong>,</p>
<p>Pour finaliser la vérification de votre compte Montpellier Parkour, veuillez confirmer votre adresse e-mail en cliquant sur le bouton ci-dessous :</p>`,
        ctaLabel: 'Confirmer mon adresse e-mail',
        ctaUrl: verifyUrl,
        note: 'Ce lien est à usage unique. Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer cet e-mail.',
      }),
    });

    res.json({ sent: true, status: mailRes.status, email: userRow.email });
  })
);

router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.password || '');
    if (!token) {
      throw new AppError(400, 'Jeton de réinitialisation manquant.');
    }
    validatePasswordPolicy(newPassword);

    const db = getDb();
    const user = db
      .prepare(
        "SELECT id, email FROM users WHERE password_reset_token = ? AND password_reset_expires_at > datetime('now')"
      )
      .get(token);

    if (!user) {
      throw new AppError(400, 'Lien de réinitialisation invalide ou expiré.');
    }

    const passwordHash = bcrypt.hashSync(newPassword, 10);
    db.prepare(
      'UPDATE users SET password_hash = ?, token_version = token_version + 1, password_reset_token = NULL, password_reset_expires_at = NULL WHERE id = ?'
    ).run(passwordHash, user.id);

    res.json({ ok: true, email: user.email });
  })
);

export default router;
