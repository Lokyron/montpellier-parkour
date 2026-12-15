import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '..');

export function getConfig() {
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
    nodeEnv: process.env.NODE_ENV || 'development',
    dbPath: resolvedDbPath,
    uploadsDir,
    jwtSecret: process.env.JWT_SECRET || 'amp-dev-jwt-secret-change-in-production',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    publicUrl: process.env.PUBLIC_URL || 'http://localhost:5173',
    stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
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
