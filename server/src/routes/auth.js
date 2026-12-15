import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { getDb } from '../db.js';
import { getConfig } from '../config.js';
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
import { sendTransactionalEmail } from '../lib/brevo.js';

const router = Router();

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const firstName = String(req.body?.first_name || '').trim();
    const lastName = String(req.body?.last_name || '').trim();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError(400, 'Adresse email invalide.');
    }
    if (password.length < 8) {
      throw new AppError(400, 'Le mot de passe doit contenir au moins 8 caractères.');
    }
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
        `INSERT INTO users (email, password_hash, first_name, last_name, phone, role)
         VALUES (?, ?, ?, ?, ?, 'membre')`
      )
      .run(email, passwordHash, firstName, lastName, phone);

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    const token = signSessionToken(userRow);
    setAuthCookie(res, token);

    await sendTransactionalEmail({
      to: userRow.email,
      subject: 'Bienvenue à Montpellier Parkour (AMP)',
      templateCode: 'welcome',
      html: `<p>Bonjour ${userRow.first_name},</p><p>Votre compte Montpellier Parkour est créé. Vous pouvez maintenant déposer un dossier d’adhésion, rattacher vos mineurs ou réserver vos billets événements.</p>`,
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

    const db = getDb();
    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      throw new AppError(401, 'Identifiants invalides.');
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
      const isValid = authenticator.verify({ token: totpCode, secret: userRow.totp_secret });
      if (!isValid) {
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

router.post('/logout', (_req, res) => {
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
    const secret = authenticator.generateSecret();
    db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(secret, req.user.id);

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

    if (tempToken) {
      try {
        const { jwtSecret } = getConfig();
        const payload = jwt.verify(tempToken, jwtSecret);
        if (payload.purpose !== '2fa_pending') {
          throw new Error('Invalid token purpose');
        }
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
    if (!userRow || !userRow.totp_secret) {
      throw new AppError(400, 'La configuration 2FA n’a pas été initialisée.');
    }

    const isValid = authenticator.verify({ token: code, secret: userRow.totp_secret });
    if (!isValid) {
      throw new AppError(401, 'Code TOTP incorrect.');
    }

    if (!isLoginFlow && !userRow.totp_enabled) {
      db.prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?').run(userRow.id);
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

    const passwordOk = password && bcrypt.compareSync(password, userRow.password_hash);
    const codeOk =
      code && userRow.totp_secret && authenticator.verify({ token: code, secret: userRow.totp_secret });

    if (!passwordOk && !codeOk) {
      throw new AppError(401, 'Mot de passe ou code 2FA requis pour désactiver la double authentification.');
    }

    db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?').run(req.user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

    res.json({ enabled: false, user: sanitizeUser(updated) });
  })
);

export default router;
