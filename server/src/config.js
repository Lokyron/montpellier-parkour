import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '..');

const WEAK_JWT_SECRETS = new Set([
  'amp-dev-jwt-secret-change-in-production',
  'amp-preview-secret-change-in-prod',
]);

export function getConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const rawJwtSecret = process.env.JWT_SECRET || '';
  if (nodeEnv === 'production' && (rawJwtSecret.length < 32 || WEAK_JWT_SECRETS.has(rawJwtSecret))) {
    throw new Error('FATAL: JWT_SECRET must be set to a strong secret (>= 32 chars) in production.');
  }
  const jwtSecret = rawJwtSecret || 'amp-dev-jwt-secret-change-in-production';

  const dbPath = process.env.DB_PATH || path.join(SERVER_ROOT, 'data', 'amp.db');
  const resolvedDbPath = dbPath === ':memory:' ? ':memory:' : path.resolve(SERVER_ROOT, dbPath);
  const uploadsDir = process.env.UPLOADS_DIR
    ? path.resolve(SERVER_ROOT, process.env.UPLOADS_DIR)
    : path.join(
        resolvedDbPath === ':memory:' ? path.join(SERVER_ROOT, 'data') : path.dirname(resolvedDbPath),
        'uploads'
      );

  return {
    port: Number(process.env.PORT || 3001),
    nodeEnv,
    dbPath: resolvedDbPath,
    uploadsDir,
    jwtSecret,
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    publicUrl: process.env.PUBLIC_URL || 'http://localhost:5173',
    appPublicUrl: process.env.APP_PUBLIC_URL || process.env.PUBLIC_URL || 'http://localhost:5173',
    stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
    stripePublishableKey:
      process.env.STRIPE_PUBLISHABLE_KEY || process.env.VITE_STRIPE_PUBLISHABLE_KEY || '',
    brevoApiKey: process.env.BREVO_API_KEY || '',
    brevoListId: process.env.BREVO_LIST_ID ? Number(process.env.BREVO_LIST_ID) : null,
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || 587),
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    smtpFrom: process.env.SMTP_FROM || 'Montpellier Parkour <noreply@montpellier-parkour.com>',
    serverRoot: SERVER_ROOT,
  };
}
