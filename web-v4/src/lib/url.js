/**
 * Sanitize a URL before rendering it into href, src, or window.location.
 * Allows only relative paths (/... without //) and http(s) URLs,
 * plus safe raster data:image/* URIs when explicitly enabled.
 */
export function sanitizeUrl(raw, { allowDataImage = false } = {}) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Validate external/same-origin payment checkout URLs before redirecting.
 */
export function isSafeCheckoutUrl(raw) {
  const safe = sanitizeUrl(raw);
  if (!safe) return false;
  try {
    const parsed = new URL(safe, window.location.origin);
    return parsed.origin === window.location.origin || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
