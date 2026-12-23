const clients = new Set();

/**
 * Broadcast a real-time event payload to all connected SSE clients.
 */
export function emitRealtimeEvent(topic, payload = {}) {
  if (!topic || clients.size === 0) return;
  const message = `data: ${JSON.stringify({ topic, ...payload, ts: Date.now() })}\n\n`;
  for (const client of clients) {
    try {
      client.res.write(message);
    } catch {
      clients.delete(client);
    }
  }
}

/**
 * Register a new SSE client response stream with keepalive ping.
 */
export function addRealtimeClient(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  res.write(`data: ${JSON.stringify({ topic: 'connected', ts: Date.now() })}\n\n`);

  const client = {
    res,
    userId: req.user?.id || null,
    role: req.user?.role || null,
  };
  clients.add(client);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      clients.delete(client);
    }
  }, 25000);
  if (typeof heartbeat.unref === 'function') {
    heartbeat.unref();
  }

  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(client);
  });
}

export function getRealtimeClientCount() {
  return clients.size;
}

/**
 * Resolve one or more real-time topics from a mutated API URL.
 */
export function resolveTopicsFromUrl(urlPath) {
  const path = String(urlPath || '').split('?')[0];
  if (!path.startsWith('/api')) return [];
  if (path.startsWith('/api/auth/login') || path.startsWith('/api/auth/logout') || path.startsWith('/api/auth/refresh')) {
    return [];
  }

  const topics = new Set();

  if (path.includes('/spots')) topics.add('spots');
  if (path.includes('/events') || path.includes('/tickets')) {
    topics.add('events');
    if (path.includes('/checkin') || path.includes('/register') || path.includes('/registrations')) {
      topics.add('event_registrations');
    }
  }
  if (path.includes('/planning')) topics.add('planning');
  if (path.includes('/minors')) topics.add('minors');
  if (path.includes('/memberships')) topics.add('memberships');
  if (path.includes('/members')) {
    topics.add('members');
    topics.add('memberships');
  }
  if (path.includes('/shop') || path.includes('/orders')) {
    topics.add('shop');
    topics.add('orders');
  }
  if (path.includes('/promos')) topics.add('promos');
  if (path.includes('/chat')) topics.add('chat');
  if (path.includes('/content') || path.includes('/groups')) topics.add('content');
  if (path.startsWith('/api/webhooks') || path.startsWith('/api/payments')) {
    topics.add('events');
    topics.add('event_registrations');
    topics.add('memberships');
    topics.add('orders');
  }

  return Array.from(topics);
}

/**
 * Express middleware that broadcasts SSE updates after successful mutations.
 */
export function realtimeBroadcastMiddleware(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }

  res.on('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 400) return;
    const topics = resolveTopicsFromUrl(req.originalUrl || req.url);
    for (const topic of topics) {
      emitRealtimeEvent(topic, { method: req.method, path: String(req.originalUrl || req.url).split('?')[0] });
    }
  });

  return next();
}
