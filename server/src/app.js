import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from './config.js';
import { getDb } from './db.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { isStripeConfigured } from './lib/stripe.js';
import { isBrevoConfigured } from './lib/brevo.js';

import authRouter from './routes/auth.js';
import publicRouter from './routes/public.js';
import minorsRouter from './routes/minors.js';
import membershipsRouter from './routes/memberships.js';
import documentsRouter from './routes/documents.js';
import planningRouter from './routes/planning.js';
import { eventsRouter, ticketsRouter } from './routes/events.js';
import shopRouter from './routes/shop.js';
import promosRouter from './routes/promos.js';
import { webhooksRouter, paymentsRouter } from './routes/webhooks.js';
import adminRouter from './routes/admin.js';
import chatRouter from './routes/chat.js';
import spotsRouter from './routes/spots.js';
import syncRouter from './routes/sync.js';
import realtimeRouter from './routes/realtime.js';
import { realtimeBroadcastMiddleware } from './lib/realtime.js';

/**
 * Create and configure the Express application instance.
 */
export function createApp() {
  const app = express();
  const config = getConfig();

  const allowedOrigins = config.corsOrigin
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== '*');

  if (config.nodeEnv === 'production' && config.corsOrigin.split(',').some((s) => s.trim() === '*')) {
    throw new Error('FATAL: Wildcard CORS_ORIGIN (*) is forbidden with credentials in production.');
  }

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://js.stripe.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org', 'https://*.basemaps.cartocdn.com', 'https://server.arcgisonline.com', 'https://data.geopf.fr', 'https://unpkg.com'],
          mediaSrc: ["'self'", 'blob:'],
          connectSrc: ["'self'", 'https://api.stripe.com', 'https://checkout.stripe.com'],
          frameSrc: ["'self'", 'https://js.stripe.com', 'https://checkout.stripe.com'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'", 'https://checkout.stripe.com'],
        },
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );

  const isTestEnv = config.nodeEnv === 'test';
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 8,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTestEnv,
    message: { error: 'Trop de tentatives de connexion échouées. Réessayez dans 15 minutes.' },
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTestEnv,
    message: { error: 'Trop de tentatives. Veuillez réessayer dans 15 minutes.' },
  });
  const promoLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTestEnv,
    message: { error: 'Trop de vérifications de code promo. Patientez 15 minutes.' },
  });
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTestEnv,
    message: { error: 'Trop de requêtes. Veuillez patienter.' },
  });

  app.use('/api', realtimeBroadcastMiddleware);
  app.use('/api/realtime', realtimeRouter);

  // Mount Stripe webhook BEFORE express.json() so raw request body is preserved for signature check
  app.use(
    '/api/webhooks',
    express.raw({ type: 'application/json', limit: '1mb' }),
    webhooksRouter
  );

  app.use(express.json({ limit: '512kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api', apiLimiter);
  app.use('/api/auth/login', loginLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth/2fa/setup', authLimiter);
  app.use('/api/auth/2fa/verify', authLimiter);
  app.use('/api/auth/2fa/disable', authLimiter);
  app.use('/api/auth/password', authLimiter);
  app.use('/api/promos/validate', promoLimiter);

  app.get('/api/health', (_req, res) => {
    const db = getDb();
    const row = db.prepare('SELECT 1 AS ok').get();
    res.json({
      status: row?.ok === 1 ? 'ok' : 'degraded',
      service: 'amp-server',
      db: 'connected',
      stripeMode: isStripeConfigured() ? 'live' : 'demo',
      brevoMode: isBrevoConfigured() ? 'live' : 'dry_run',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/minors', minorsRouter);
  app.use('/api/memberships', membershipsRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/planning', planningRouter);
  app.use('/api/events', eventsRouter);
  app.use('/api/tickets', ticketsRouter);
  app.use('/api/shop', shopRouter);
  app.use('/api/promos', promosRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/spots', spotsRouter);
  app.use('/api/sync', syncRouter);

  // Explicit 404 JSON for unmatched API routes
  app.use('/api', notFoundHandler);

  // Static serving of ../web/dist for unified Docker / production deployment
  const webDistDir = process.env.WEB_DIST_DIR
    ? path.resolve(config.serverRoot, process.env.WEB_DIST_DIR)
    : path.resolve(config.serverRoot, '../web/dist');
  const indexHtmlPath = path.join(webDistDir, 'index.html');

  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(webDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      return res.sendFile(indexHtmlPath);
    });
  }

  app.use(errorHandler);

  return app;
}
