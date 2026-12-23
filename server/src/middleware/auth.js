import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';

export const ROLES = ['administrateur', 'president', 'tresorier', 'secretaire', 'encadrant', 'membre'];

const LEGACY_ROLE_MAP = {
  super_admin: 'administrateur',
  tresoriere: 'tresorier',
};

export function normalizeRoleName(role) {
  const raw = String(role || '').trim();
  const mapped = LEGACY_ROLE_MAP[raw] || raw;
  return ROLES.includes(mapped) ? mapped : null;
}

export function parseUserRoles(row) {
  if (!row) return ['membre'];
  const result = [];
  const pushRole = (r) => {
    const norm = normalizeRoleName(r);
    if (norm && !result.includes(norm)) {
      result.push(norm);
    }
  };

  if (Array.isArray(row.roles)) {
    for (const r of row.roles) pushRole(r);
  } else if (typeof row.roles_json === 'string' && row.roles_json.trim()) {
    try {
      const parsed = JSON.parse(row.roles_json);
      if (Array.isArray(parsed)) {
        for (const r of parsed) pushRole(r);
      }
    } catch {
      // Fallback to primary role
    }
  }

  pushRole(row.role);
  if (result.length === 0) result.push('membre');
  return result;
}

export function userHasAnyRole(user, ...allowedRoles) {
  if (!user) return false;
  const userRoles = Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : parseUserRoles(user);
  return userRoles.some((r) => allowedRoles.includes(r));
}

export const COOKIE_NAME = 'amp_token';

/**
 * Strip sensitive credential columns before sending user objects to clients.
 */
export function sanitizeUser(row) {
  if (!row) return null;
  const roles = parseUserRoles(row);
  const primaryRole = normalizeRoleName(row.role) || roles[0] || 'membre';
  return {
    id: row.id,
    email: row.email,
    first_name: row.first_name,
    last_name: row.last_name,
    phone: row.phone,
    birth_date: row.birth_date || null,
    gender: row.gender || null,
    role: primaryRole,
    roles,
    avatar_url: row.avatar_url || null,
    team_title: row.team_title || null,
    team_pole: row.team_pole || null,
    team_bio: row.team_bio || null,
    parkour_since: row.parkour_since || null,
    show_in_team: row.show_in_team === undefined ? true : Boolean(row.show_in_team),
    totp_enabled: Boolean(row.totp_enabled),
    email_verified: Boolean(row.email_verified),
    brevo_synced_at: row.brevo_synced_at,
    created_at: row.created_at,
  };
}

/**
 * Sign a session JWT for an authenticated user.
 */
export function signSessionToken(user) {
  const { jwtSecret } = getConfig();
  return jwt.sign(
    { sub: user.id, role: user.role, tv: user.token_version || 0, purpose: 'session' },
    jwtSecret,
    { algorithm: 'HS256', expiresIn: '7d' }
  );
}

/**
 * Sign a short-lived pending-2FA token during login.
 */
export function sign2FAToken(user) {
  const { jwtSecret } = getConfig();
  return jwt.sign(
    { sub: user.id, jti: crypto.randomUUID(), purpose: '2fa_pending' },
    jwtSecret,
    { algorithm: 'HS256', expiresIn: '5m' }
  );
}

/**
 * Set the HttpOnly authentication cookie on the response.
 */
export function setAuthCookie(res, token) {
  const { cookieSecure } = getConfig();
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

/**
 * Clear the HttpOnly authentication cookie.
 */
export function clearAuthCookie(res) {
  const { cookieSecure } = getConfig();
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure,
    path: '/',
  });
}

function extractToken(req) {
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

/**
 * Resolve req.user from cookie or Bearer token if valid, without rejecting anonymous requests.
 */
export function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    const { jwtSecret } = getConfig();
    const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    if (payload.purpose !== 'session') {
      req.user = null;
      return next();
    }
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user || (user.token_version || 0) !== (payload.tv ?? 0)) {
      req.user = null;
      return next();
    }
    req.user = sanitizeUser(user);
  } catch {
    req.user = null;
  }
  return next();
}

/**
 * Require a valid authenticated user session.
 */
export function authenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentification requise.' });
  }
  try {
    const { jwtSecret } = getConfig();
    const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    if (payload.purpose !== 'session') {
      return res.status(401).json({ error: 'Jeton de session invalide.' });
    }
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user || (user.token_version || 0) !== (payload.tv ?? 0)) {
      return res.status(401).json({ error: 'Session révoquée ou utilisateur introuvable.' });
    }
    req.user = sanitizeUser(user);
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expirée ou invalide.' });
  }
}

/**
 * Require that the authenticated user holds one of the allowed RBAC roles.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentification requise.' });
    }
    if (!userHasAnyRole(req.user, ...allowedRoles)) {
      return res.status(403).json({ error: 'Accès refusé : droits insuffisants.' });
    }
    return next();
  };
}
