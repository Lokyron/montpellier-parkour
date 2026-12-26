/**
 * Domain error with an explicit HTTP status code.
 */
export class AppError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Wrap async Express route handlers so rejected promises forward to errorHandler.
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Handle unmatched /api/* routes.
 */
export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route introuvable: ${req.method} ${req.originalUrl}` });
}

/**
 * Centralized Express error handler.
 */
export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Fichier trop volumineux (maximum 10 Mo).' });
  }

  if (err?.name === 'MulterError') {
    return res.status(400).json({ error: `Erreur lors de l'envoi du fichier : ${err.message}` });
  }

  if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({ error: 'Un enregistrement identique existe déjà.' });
  }

  if (err?.code === 'SQLITE_CONSTRAINT_CHECK' || err?.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return res.status(400).json({ error: 'Données invalides ou référence inexistante.' });
  }

  if (typeof err?.type === 'string' && err.type.startsWith('Stripe')) {
    console.error('[AMP Stripe Error]', err.type, err.message);
    const status = err.type === 'StripeInvalidRequestError' || err.type === 'StripeCardError' ? 400 : 502;
    return res.status(status).json({
      error: err.message || 'Erreur lors de la communication avec le prestataire de paiement.',
    });
  }

  console.error('[AMP Error]', err);
  return res.status(500).json({ error: 'Erreur interne du serveur.' });
}
