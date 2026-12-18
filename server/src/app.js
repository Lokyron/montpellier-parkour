import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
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

/**
 * Create and configure the Express application instance.
 */
export function createApp() {
  const app = express();
  const config = getConfig();

  const allowedOrigins = config.corsOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );

  // Mount Stripe webhook BEFORE express.json() so raw request body is preserved for signature check
  app.use(
    '/api/webhooks',
    express.raw({ type: 'application/json' }),
    webhooksRouter
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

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
