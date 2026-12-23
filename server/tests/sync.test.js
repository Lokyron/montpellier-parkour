import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Duplex } from 'node:stream';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amp-sync-test-'));
process.env.DB_PATH = path.join(tmpDir, 'amp-sync-test.db');
process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
process.env.JWT_SECRET = 'amp-test-jwt-secret';
process.env.SEED_PASSWORD = 'Parkour2026!';
process.env.NODE_ENV = 'test';
process.env.APP_PUBLIC_URL = 'https://club.montpellier-parkour.fr';
process.env.STRIPE_SECRET_KEY = '';
process.env.STRIPE_WEBHOOK_SECRET = '';
process.env.BREVO_API_KEY = '';

const { initDb, closeDb, getDb } = await import('../src/db.js');
const { seedDatabase } = await import('../src/seed.js');
const { createApp } = await import('../src/app.js');

let httpServer;

function createSocketPair() {
  let peerA;
  let peerB;
  const makeStream = (getPeer) =>
    new Duplex({
      read() {},
      write(chunk, _enc, cb) {
        getPeer().push(chunk);
        cb();
      },
      final(cb) {
        getPeer().push(null);
        cb();
      },
    });
  peerA = makeStream(() => peerB);
  peerB = makeStream(() => peerA);
  peerA.remoteAddress = '127.0.0.1';
  peerB.remoteAddress = '127.0.0.1';
  return [peerA, peerB];
}

function request(method, urlPath, { body, headers = {}, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const [clientSocket, serverSocket] = createSocketPair();
    httpServer.emit('connection', serverSocket);

    const payload = body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
    const reqHeaders = {
      host: 'localhost',
      ...headers,
    };
    if (cookie) {
      reqHeaders.cookie = cookie;
    }
    if (payload !== null && !reqHeaders['content-type']) {
      reqHeaders['content-type'] = 'application/json';
      reqHeaders['content-length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        method,
        path: urlPath,
        headers: reqHeaders,
        createConnection: () => clientSocket,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = null;
          }
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: json,
            raw,
          });
        });
      }
    );

    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function loginAs(email, password = process.env.SEED_PASSWORD) {
  const res = await request('POST', '/api/auth/login', {
    body: { email, password },
  });
  assert.equal(res.status, 200);
  const setCookie = res.headers['set-cookie']?.[0] || '';
  return setCookie.split(';')[0];
}

test.before(async () => {
  initDb();
  await seedDatabase({ forceDemo: true });
  const app = createApp();
  httpServer = http.createServer(app);
});

test.after(() => {
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Sync pairing, exchange, delta pull, and signed real-time webhooks', async () => {
  const adminCookie = await loginAs('theo.caffin@gmail.com');
  const memberCookie = await loginAs('louis@montpellier-parkour.com');

  // 1. RBAC on pairing-code
  const unauthRes = await request('POST', '/api/sync/pairing-code', { body: {} });
  assert.equal(unauthRes.status, 401);

  const memberRes = await request('POST', '/api/sync/pairing-code', {
    body: {},
    cookie: memberCookie,
  });
  assert.equal(memberRes.status, 403);

  // 2. Generate QR pairing payload as super_admin
  const pairRes = await request('POST', '/api/sync/pairing-code', {
    body: {},
    cookie: adminCookie,
  });
  assert.equal(pairRes.status, 200);
  assert.equal(pairRes.body.type, 'v2_platform_pairing');
  assert.equal(pairRes.body.platformUrl, 'https://club.montpellier-parkour.fr');
  assert.equal(pairRes.body.clubName, 'Montpellier Parkour');
  assert.match(pairRes.body.pairingCode, /^pair_[a-f0-9]{32}$/);

  // 3. Exchange pairing code for apiKey
  const webhookSecret = 'whsec_test_mobile_v2_secret';
  const webhookUrl = 'https://mobile-v2.example.com/webhooks/sync';
  const exchangeRes = await request('POST', '/api/sync/exchange-pairing', {
    body: {
      pairingCode: pairRes.body.pairingCode,
      connectorId: 'conn_mobile_v2_1',
      webhookUrl,
      webhookSecret,
    },
  });
  assert.equal(exchangeRes.status, 200);
  assert.equal(exchangeRes.body.clubName, 'Montpellier Parkour');
  assert.ok(exchangeRes.body.apiKey);
  const apiKey = exchangeRes.body.apiKey;

  // 4. Single-use enforcement
  const reuseRes = await request('POST', '/api/sync/exchange-pairing', {
    body: {
      pairingCode: pairRes.body.pairingCode,
      connectorId: 'conn_mobile_v2_1',
      webhookUrl,
      webhookSecret,
    },
  });
  assert.equal(reuseRes.status, 409);

  // 5. Expired pairing code enforcement
  const db = getDb();
  db.prepare("INSERT INTO app_pairing_codes (code, expires_at) VALUES ('pair_expired', ?)").run(
    new Date(Date.now() - 60_000).toISOString()
  );
  const expiredRes = await request('POST', '/api/sync/exchange-pairing', {
    body: {
      pairingCode: 'pair_expired',
      connectorId: 'conn_mobile_v2_2',
      webhookUrl,
      webhookSecret,
    },
  });
  assert.equal(expiredRes.status, 410);

  // 6. Delta pull authentication & payload
  const badPull = await request('GET', '/api/sync/changes', {
    headers: { Authorization: 'Bearer wrong_key' },
  });
  assert.equal(badPull.status, 401);

  const initialPull = await request('GET', '/api/sync/changes', {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  assert.equal(initialPull.status, 200);
  assert.ok(initialPull.body.cursor);
  assert.ok(Array.isArray(initialPull.body.users));
  assert.ok(initialPull.body.users.length > 0);
  assert.equal(initialPull.body.users[0].password_hash, undefined);
  assert.ok(initialPull.body.users[0].sync_id);
  assert.ok(Array.isArray(initialPull.body.course_groups));
  assert.ok(Array.isArray(initialPull.body.planning_sessions));
  assert.ok(Array.isArray(initialPull.body.events));
  assert.ok(Array.isArray(initialPull.body.event_registrations));
  assert.ok(Array.isArray(initialPull.body.map_spots));

  const cursorAfterInitial = new Date(Date.now() + 50).toISOString();
  await new Promise((r) => setTimeout(r, 75));

  // 7. Real-time webhook emission on session create, attendance upsert, and membership activation
  const capturedWebhooks = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    capturedWebhooks.push({ url, opts });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  try {
    const group = db.prepare('SELECT id FROM course_groups LIMIT 1').get();
    const createSessionRes = await request('POST', '/api/planning/sessions', {
      cookie: adminCookie,
      body: {
        group_id: group.id,
        title: 'Séance Sync Mobile',
        session_date: '2026-12-23',
        start_time: '18:30',
        end_time: '20:00',
        location_type: 'outdoor',
        meeting_point: 'Esplanade Charles de Gaulle',
      },
    });
    assert.equal(createSessionRes.status, 201);
    const createdSession = createSessionRes.body.session;

    // Verify course.upsert webhook signature & payload
    const courseHook = capturedWebhooks.find(
      (w) => JSON.parse(w.opts.body).eventType === 'course.upsert'
    );
    assert.ok(courseHook, 'Expected course.upsert webhook');
    assert.equal(courseHook.url, webhookUrl);
    const ts = courseHook.opts.headers['X-Sync-Timestamp'];
    const sig = courseHook.opts.headers['X-Sync-Signature'];
    const expectedSig =
      'sha256=' +
      crypto
        .createHmac('sha256', webhookSecret)
        .update(`${ts}.${courseHook.opts.body}`)
        .digest('hex');
    assert.equal(sig, expectedSig);
    const coursePayload = JSON.parse(courseHook.opts.body).payload;
    assert.equal(coursePayload.externalId, createdSession.sync_id);
    assert.equal(coursePayload.title, 'Séance Sync Mobile');
    assert.equal(coursePayload.location, 'Esplanade Charles de Gaulle');

    // Mark attendance -> attendance.upsert
    const memberUser = db
      .prepare("SELECT id, sync_id FROM users WHERE email = 'louis@montpellier-parkour.com'")
      .get();
    const attRes = await request('POST', `/api/planning/sessions/${createdSession.id}/attendance`, {
      cookie: adminCookie,
      body: {
        entries: [{ user_id: memberUser.id, status: 'present' }],
      },
    });
    assert.equal(attRes.status, 200);

    const attHook = capturedWebhooks.find(
      (w) => JSON.parse(w.opts.body).eventType === 'attendance.upsert'
    );
    assert.ok(attHook, 'Expected attendance.upsert webhook');
    const attPayload = JSON.parse(attHook.opts.body).payload;
    assert.equal(attPayload.courseExternalId, createdSession.sync_id);
    assert.equal(attPayload.memberExternalId, memberUser.sync_id);
    assert.equal(attPayload.status, 'PRESENT');

    // Assign active membership -> member.upsert
    const assignRes = await request('POST', `/api/admin/members/${memberUser.id}/assign-membership`, {
      cookie: adminCookie,
      body: { group_id: group.id },
    });
    assert.equal(assignRes.status, 200);

    const memberHook = capturedWebhooks.find(
      (w) => JSON.parse(w.opts.body).eventType === 'member.upsert'
    );
    assert.ok(memberHook, 'Expected member.upsert webhook');
    const memberPayload = JSON.parse(memberHook.opts.body).payload;
    assert.equal(memberPayload.externalId, memberUser.sync_id);
    assert.equal(memberPayload.email, 'louis@montpellier-parkour.com');

    // Delta pull with cursorAfterInitial only returns the newly created session & attendance
    const deltaPull = await request(
      'GET',
      `/api/sync/changes?since=${encodeURIComponent(cursorAfterInitial)}`,
      { headers: { Authorization: `Bearer ${apiKey}` } }
    );
    assert.equal(deltaPull.status, 200);
    assert.ok(
      deltaPull.body.planning_sessions.some((s) => s.id === createdSession.id),
      'Delta pull should include newly created session'
    );
    assert.ok(
      deltaPull.body.attendance.some((a) => a.session_id === createdSession.id),
      'Delta pull should include newly marked attendance'
    );

    // 8. List & revoke connection (inverse action)
    const listMemberRes = await request('GET', '/api/sync/connections', {
      cookie: memberCookie,
    });
    assert.equal(listMemberRes.status, 403);

    const listAdminRes = await request('GET', '/api/sync/connections', {
      cookie: adminCookie,
    });
    assert.equal(listAdminRes.status, 200);
    assert.equal(listAdminRes.body.connections.length, 1);
    const conn = listAdminRes.body.connections[0];
    assert.equal(conn.connector_id, 'conn_mobile_v2_1');
    assert.equal(conn.webhook_secret, undefined);
    assert.equal(conn.api_key_hash, undefined);

    const revokeRes = await request('DELETE', `/api/sync/connections/${conn.id}`, {
      cookie: adminCookie,
    });
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.body.ok, true);

    const listAfterRevoke = await request('GET', '/api/sync/connections', {
      cookie: adminCookie,
    });
    assert.equal(listAfterRevoke.status, 200);
    assert.equal(listAfterRevoke.body.connections.length, 0);

    const pullAfterRevoke = await request('GET', '/api/sync/changes', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    assert.equal(pullAfterRevoke.status, 401);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
