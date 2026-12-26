import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Duplex } from 'node:stream';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import Stripe from 'stripe';
import { authenticator } from 'otplib';

// Isolate test DB and uploads in a temporary directory BEFORE importing app modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amp-test-'));
process.env.DB_PATH = path.join(tmpDir, 'amp-test.db');
process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
process.env.JWT_SECRET = 'amp-test-jwt-secret';
process.env.SEED_PASSWORD = 'Parkour2026!';
process.env.NODE_ENV = 'test';
process.env.STRIPE_SECRET_KEY = '';
process.env.STRIPE_WEBHOOK_SECRET = '';
process.env.BREVO_API_KEY = '';

const { initDb, closeDb, getDb } = await import('../src/db.js');
const { seedDatabase } = await import('../src/seed.js');
const { createApp } = await import('../src/app.js');

let httpServer;

/**
 * Create an in-memory bidirectional Duplex socket pair so real Node http.Server
 * and http.request communicate cleanly without binding TCP ports.
 */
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

  const a = makeStream(() => peerB);
  const b = makeStream(() => peerA);
  peerA = a;
  peerB = b;

  for (const s of [a, b]) {
    s.remoteAddress = '127.0.0.1';
    s.setTimeout = () => s;
    s.setNoDelay = () => s;
    s.destroySoon = () => s.end();
  }
  return [a, b];
}

/**
 * Cookie-aware HTTP client driving the real Express app over Node's HTTP parser.
 */
class TestClient {
  constructor() {
    this.cookie = '';
  }

  async request(method, urlPath, { body, headers = {}, formData } = {}) {
    const reqHeaders = { ...headers };
    if (this.cookie) {
      reqHeaders.Cookie = this.cookie;
    }

    let rawBody = null;
    if (formData) {
      const serialized = new Request('http://localhost/upload', {
        method: 'POST',
        body: formData,
      });
      reqHeaders['Content-Type'] = serialized.headers.get('content-type');
      rawBody = Buffer.from(await serialized.arrayBuffer());
      reqHeaders['Content-Length'] = String(rawBody.length);
    } else if (body !== undefined) {
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }
      const str = typeof body === 'string' ? body : JSON.stringify(body);
      rawBody = Buffer.from(str, 'utf8');
      reqHeaders['Content-Length'] = String(rawBody.length);
    }

    const [clientSock, serverSock] = createSocketPair();
    httpServer.emit('connection', serverSock);

    const response = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: 'localhost',
          path: urlPath,
          method,
          headers: reqHeaders,
          createConnection: () => clientSock,
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const buf = Buffer.concat(chunks);
            resolve({
              status: res.statusCode,
              headers: res.headers,
              bodyBuffer: buf,
            });
          });
        }
      );
      req.on('error', reject);
      if (rawBody) {
        req.write(rawBody);
      }
      req.end();
    });

    const setCookieHeader = response.headers['set-cookie'] || [];
    const setCookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
    for (const c of setCookies) {
      const pair = c.split(';')[0];
      if (pair.startsWith('amp_token=')) {
        this.cookie = pair === 'amp_token=' ? '' : pair;
      }
    }

    const contentType = String(response.headers['content-type'] || '');
    const text = response.bodyBuffer.toString('utf8');
    const data = contentType.includes('application/json') ? JSON.parse(text) : text;

    return {
      status: response.status,
      headers: response.headers,
      data,
      bodyBuffer: response.bodyBuffer,
    };
  }

  async login(email, password = 'Parkour2026!', totp_code) {
    return this.request('POST', '/api/auth/login', {
      body: { email, password, ...(totp_code ? { totp_code } : {}) },
    });
  }
}

function seedTestMemberFixture() {
  const db = getDb();
  const hash = bcrypt.hashSync('Parkour2026!', 10);
  const info = db
    .prepare(
      `INSERT INTO users (email, password_hash, first_name, last_name, phone, role)
       VALUES (?, ?, ?, ?, ?, 'membre')`
    )
    .run('membre@montpellier-parkour.com', hash, 'Lucas', 'Martin', '0699887766');
  const membreId = Number(info.lastInsertRowid);

  const minorInfo = db
    .prepare(
      `INSERT INTO minors (parent_user_id, first_name, last_name, birth_date)
       VALUES (?, ?, ?, ?)`
    )
    .run(membreId, 'Léo', 'Martin', '2014-05-10');
  const leoId = Number(minorInfo.lastInsertRowid);

  const g15Deb = db.prepare('SELECT id FROM course_groups WHERE slug = ?').get('15-debutant');
  const g1014Deb = db.prepare('SELECT id FROM course_groups WHERE slug = ?').get('10-14-debutant');
  const campaign = db
    .prepare('SELECT id FROM membership_campaigns WHERE season = ?')
    .get('2026-2027');

  db.prepare(
    `INSERT INTO memberships (
      user_id, minor_id, group_id, campaign_id, season, status,
      base_price_cents, final_price_cents, image_rights_accepted,
      is_adult_practitioner, birth_date, health_questionnaire_json, paid_at
    ) VALUES (?, NULL, ?, ?, '2026-2027', 'active', 16000, 16000, 1, 1, '1999-05-14', ?, datetime('now'))`
  ).run(membreId, g15Deb.id, campaign.id, JSON.stringify({ all_negative: true, answers: {} }));

  db.prepare(
    `INSERT INTO memberships (
      user_id, minor_id, group_id, campaign_id, season, status,
      base_price_cents, final_price_cents, image_rights_accepted,
      is_adult_practitioner, birth_date, health_questionnaire_json
    ) VALUES (?, ?, ?, ?, '2026-2027', 'pending_docs', 18000, 18000, 1, 0, '2014-05-10', ?)`
  ).run(membreId, leoId, g1014Deb.id, campaign.id, JSON.stringify({ all_negative: true, answers: {} }));
}

test.before(() => {
  initDb();
  seedDatabase();
  const app = createApp();
  httpServer = http.createServer(app);
});

test.after(() => {
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Health check, idempotent seed & public overview', async () => {
  const client = new TestClient();
  const health = await client.request('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.db, 'connected');
  assert.equal(health.data.stripeMode, 'demo');

  // Re-running seedDatabase must be idempotent
  const db = getDb();
  const usersBefore = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  seedDatabase();
  const usersAfter = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  assert.equal(usersAfter, usersBefore);

  const overview = await client.request('GET', '/api/public/overview');
  assert.equal(overview.status, 200);
  assert.equal(overview.data.course_groups.length, 4);
  const priceMap = Object.fromEntries(
    overview.data.course_groups.map((g) => [g.slug, g.annual_price_cents])
  );
  assert.equal(priceMap['10-14-debutant'], 18000);
  assert.equal(priceMap['10-14-avance'], 18000);
  assert.equal(priceMap['15-debutant'], 16000);
  assert.equal(priceMap['15-avance'], 18000);
  assert.ok(overview.data.upcoming_events.length >= 3);
  assert.ok(overview.data.featured_products.length >= 4);
  assert.equal(overview.data.team.length, 8);

  // Seed test-only member fixture (Lucas Martin + Léo Martin) after idempotent seedDatabase() check
  seedTestMemberFixture();
});

test('Auth registration prevents role escalation, sets HttpOnly cookie & logs email', async () => {
  const client = new TestClient();
  const badRegisterBirth = await client.request('POST', '/api/auth/register', {
    body: {
      email: 'bad.birth@example.com',
      password: 'Password123!',
      first_name: 'Camille',
      last_name: 'Dupont',
      birth_date: '23/11/1998',
    },
  });
  assert.equal(badRegisterBirth.status, 400);

  const reg = await client.request('POST', '/api/auth/register', {
    body: {
      email: 'nouveau.traceur@example.com',
      password: 'Password123!',
      first_name: 'Camille',
      last_name: 'Dupont',
      birth_date: '1997-04-12',
      gender: ' FEMME ',
      role: 'super_admin',
    },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.role, 'membre');
  assert.equal(reg.data.user.password_hash, undefined);
  assert.equal(reg.data.user.birth_date, '1997-04-12');
  assert.equal(reg.data.user.gender, 'femme');

  const me = await client.request('GET', '/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'nouveau.traceur@example.com');
  assert.equal(me.data.user.birth_date, '1997-04-12');
  assert.equal(me.data.user.gender, 'femme');

  const badProfileBirth = await client.request('PUT', '/api/auth/profile', {
    body: { birth_date: 'not-a-date' },
  });
  assert.equal(badProfileBirth.status, 400);

  const updatedProfile = await client.request('PUT', '/api/auth/profile', {
    body: {
      birth_date: '1996-08-20',
      gender: 'autre',
    },
  });
  assert.equal(updatedProfile.status, 200);
  assert.equal(updatedProfile.data.user.birth_date, '1996-08-20');
  assert.equal(updatedProfile.data.user.gender, 'autre');

  const clearedProfile = await client.request('PUT', '/api/auth/profile', {
    body: {
      birth_date: '',
      gender: 'invalide',
    },
  });
  assert.equal(clearedProfile.status, 200);
  assert.equal(clearedProfile.data.user.birth_date, null);
  assert.equal(clearedProfile.data.user.gender, null);

  const db = getDb();
  const emailLog = db
    .prepare('SELECT * FROM email_logs WHERE recipient = ?')
    .get('nouveau.traceur@example.com');
  assert.ok(emailLog);
  assert.equal(emailLog.status, 'dry_run');

  const logout = await client.request('POST', '/api/auth/logout');
  assert.equal(logout.status, 200);
  assert.equal((await client.request('GET', '/api/auth/me')).status, 401);
});

test('RBAC matrix enforces strict role separation across endpoints', async () => {
  const membre = new TestClient();
  await membre.login('membre@montpellier-parkour.com');

  const coach = new TestClient();
  await coach.login('coach@montpellier-parkour.com');

  const secretaire = new TestClient();
  await secretaire.login('secretaire@montpellier-parkour.com');

  const tresoriere = new TestClient();
  await tresoriere.login('tresoriere@montpellier-parkour.com');

  const admin = new TestClient();
  await admin.login('theo.caffin@gmail.com');

  // Membre blocked from admin & coach endpoints
  assert.equal((await membre.request('GET', '/api/admin/stats')).status, 403);
  assert.equal((await membre.request('GET', '/api/admin/dossiers')).status, 403);
  assert.equal(
    (
      await membre.request('POST', '/api/planning/sessions', {
        body: {
          group_id: 1,
          title: 'Hack',
          session_date: '2026-12-20',
          start_time: '10:00',
          end_time: '11:00',
          location_type: 'outdoor',
          meeting_point: 'Comédie',
        },
      })
    ).status,
    403
  );

  // Encadrant can read stats & create planning, but blocked from dossiers, promos, role changes
  assert.equal((await coach.request('GET', '/api/admin/stats')).status, 200);
  assert.equal((await coach.request('GET', '/api/admin/dossiers')).status, 403);
  assert.equal((await coach.request('GET', '/api/admin/promos')).status, 403);

  // Secretaire can read dossiers, sync Brevo & view logs, blocked from role changes, promos, RGPD purge
  assert.equal((await secretaire.request('GET', '/api/admin/dossiers')).status, 200);
  const brevoSync = await secretaire.request('POST', '/api/admin/brevo/sync');
  assert.equal(brevoSync.status, 200);
  assert.equal(brevoSync.data.mode, 'dry_run');
  assert.equal((await secretaire.request('GET', '/api/admin/email-logs')).status, 200);
  assert.equal((await secretaire.request('GET', '/api/admin/promos')).status, 403);
  assert.equal((await secretaire.request('POST', '/api/admin/rgpd/purge')).status, 403);

  // Tresoriere can manage promos, settings, export finance, blocked from dossiers & RGPD purge
  assert.equal((await tresoriere.request('GET', '/api/admin/promos')).status, 200);
  const csvExport = await tresoriere.request('GET', '/api/admin/finance/export');
  assert.equal(csvExport.status, 200);
  assert.ok(String(csvExport.headers['content-type']).includes('text/csv'));
  assert.equal((await tresoriere.request('GET', '/api/admin/dossiers')).status, 403);
  assert.equal((await tresoriere.request('POST', '/api/admin/rgpd/purge')).status, 403);

  // Super admin can promote & demote a user role
  const newUser = getDb()
    .prepare('SELECT id FROM users WHERE email = ?')
    .get('nouveau.traceur@example.com');
  const promote = await admin.request('PUT', `/api/admin/members/${newUser.id}/role`, {
    body: { role: 'encadrant' },
  });
  assert.equal(promote.status, 200);
  assert.equal(promote.data.member.role, 'encadrant');

  await admin.request('PUT', `/api/admin/members/${newUser.id}/role`, {
    body: { role: 'membre' },
  });
});

test('2FA TOTP setup, verification, and enforced login challenge', async () => {
  const admin = new TestClient();
  const loginRes = await admin.login('theo.caffin@gmail.com');
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.data.requires2FA, false);

  const setup = await admin.request('POST', '/api/auth/2fa/setup');
  assert.equal(setup.status, 200);
  assert.ok(setup.data.secret);
  assert.ok(setup.data.qrDataUrl.startsWith('data:image/png;base64,'));

  const validToken = authenticator.generate(setup.data.secret);
  const verify = await admin.request('POST', '/api/auth/2fa/verify', {
    body: { code: validToken },
  });
  assert.equal(verify.status, 200);
  assert.equal(verify.data.enabled, true);

  // New login without TOTP code must require 2FA without issuing session cookie
  const freshClient = new TestClient();
  const step1 = await freshClient.login('theo.caffin@gmail.com');
  assert.equal(step1.status, 200);
  assert.equal(step1.data.requires2FA, true);
  assert.ok(step1.data.tempToken);
  assert.equal((await freshClient.request('GET', '/api/auth/me')).status, 401);

  const badStep2 = await freshClient.request('POST', '/api/auth/2fa/verify', {
    body: { tempToken: step1.data.tempToken, code: '000000' },
  });
  assert.equal(badStep2.status, 401);

  // Reset totp_last_step so step2 in the same 30s window is not treated as a replay of setup verification
  getDb().prepare('UPDATE users SET totp_last_step = NULL WHERE email = ?').run('theo.caffin@gmail.com');

  const step2 = await freshClient.request('POST', '/api/auth/2fa/verify', {
    body: {
      tempToken: step1.data.tempToken,
      code: authenticator.generate(setup.data.secret),
    },
  });
  assert.equal(step2.status, 200);
  assert.equal(step2.data.verified, true);
  assert.equal((await freshClient.request('GET', '/api/auth/me')).status, 200);

  // Reset totp_last_step so disable in the same 30s window is not treated as a replay
  getDb().prepare('UPDATE users SET totp_last_step = NULL WHERE email = ?').run('theo.caffin@gmail.com');

  const disable = await freshClient.request('POST', '/api/auth/2fa/disable', {
    body: {
      password: 'Parkour2026!',
      code: authenticator.generate(setup.data.secret),
    },
  });
  assert.equal(disable.status, 200);
  assert.equal(disable.data.enabled, false);
});

test('Server-side Pass’Sport, Coup de Pouce, promo pricing & Stripe fee pass-through', async () => {
  const client = new TestClient();
  const tresoriere = new TestClient();
  await tresoriere.login('tresoriere@montpellier-parkour.com');

  const overview = await client.request('GET', '/api/public/overview');
  const group1014 = overview.data.course_groups.find((g) => g.slug === '10-14-debutant');

  // 180€ - 50€ (PASSSPORT50) = 130€
  const p1 = await client.request('POST', '/api/promos/validate', {
    body: { group_id: group1014.id, pass_sport_code: 'PASSSPORT50' },
  });
  assert.equal(p1.status, 200);
  assert.equal(p1.data.base_price_cents, 18000);
  assert.equal(p1.data.discount_cents, 5000);
  assert.equal(p1.data.final_price_cents, 13000);

  // 180€ - 50€ (PASSSPORT50) - 30€ (COUPDEPOUCE) = 100€
  const p2 = await client.request('POST', '/api/promos/validate', {
    body: {
      group_id: group1014.id,
      pass_sport_code: 'PASSSPORT50',
      promo_code: 'COUPDEPOUCE',
    },
  });
  assert.equal(p2.status, 200);
  assert.equal(p2.data.discount_cents, 8000);
  assert.equal(p2.data.final_price_cents, 10000);

  // 180€ - 10% (BIENVENUE10) = 162€
  const p3 = await client.request('POST', '/api/promos/validate', {
    body: { group_id: group1014.id, code: 'BIENVENUE10' },
  });
  assert.equal(p3.status, 200);
  assert.equal(p3.data.discount_cents, 1800);
  assert.equal(p3.data.final_price_cents, 16200);

  // Enable Stripe fee pass-through (1.5% + 25 cents)
  await tresoriere.request('PUT', '/api/admin/settings', {
    body: { stripe_pass_fees: true },
  });
  const pWithFee = await client.request('POST', '/api/promos/validate', {
    body: {
      group_id: group1014.id,
      pass_sport_code: 'PASSSPORT50',
      promo_code: 'COUPDEPOUCE',
    },
  });
  assert.equal(pWithFee.status, 200);
  assert.equal(pWithFee.data.net_price_cents, 10000);
  assert.equal(pWithFee.data.stripe_fee_cents, 175);
  assert.equal(pWithFee.data.final_price_cents, 10175);

  await tresoriere.request('PUT', '/api/admin/settings', {
    body: { stripe_pass_fees: false },
  });

  const invalid = await client.request('POST', '/api/promos/validate', {
    body: { group_id: group1014.id, code: 'FAKECODE999' },
  });
  assert.equal(invalid.status, 400);
});

test('Minors CRUD, membership application, document upload, Stripe webhook signature & RGPD purge', async () => {
  const parent = new TestClient();
  await parent.login('nouveau.traceur@example.com', 'Password123!');

  const minorRes = await parent.request('POST', '/api/minors', {
    body: { first_name: 'Nina', last_name: 'Dupont', birth_date: '2015-03-22' },
  });
  assert.equal(minorRes.status, 201);
  const minorId = minorRes.data.minor.id;

  const updateMinor = await parent.request('PUT', `/api/minors/${minorId}`, {
    body: { first_name: 'Nina-Léa' },
  });
  assert.equal(updateMinor.status, 200);
  assert.equal(updateMinor.data.minor.first_name, 'Nina-Léa');

  const overview = await parent.request('GET', '/api/public/overview');
  const group = overview.data.course_groups.find((g) => g.slug === '10-14-debutant');

  const applyRes = await parent.request('POST', '/api/memberships/apply', {
    body: {
      group_id: group.id,
      minor_id: minorId,
      pass_sport_code: 'PASSSPORT50',
      promo_code: 'BIENVENUE10',
    },
  });
  assert.equal(applyRes.status, 201);
  const membership = applyRes.data.membership;
  assert.equal(membership.discount_cents, 6300);
  assert.equal(membership.final_price_cents, 11700);
  assert.equal(membership.status, 'draft');

  // Upload medical certificate and reglement PDF
  const fdMedical = new FormData();
  fdMedical.append('membership_id', String(membership.id));
  fdMedical.append('doc_type', 'medical');
  fdMedical.append(
    'file',
    new Blob([Buffer.from('%PDF-1.4 dummy medical cert')], { type: 'application/pdf' }),
    'certificat-medical.pdf'
  );
  const upMed = await parent.request('POST', '/api/documents/upload', { formData: fdMedical });
  assert.equal(upMed.status, 201);
  const medDocId = upMed.data.document.id;

  const fdReg = new FormData();
  fdReg.append('membership_id', String(membership.id));
  fdReg.append('doc_type', 'reglement');
  fdReg.append(
    'file',
    new Blob([Buffer.from('%PDF-1.4 dummy reglement')], { type: 'application/pdf' }),
    'reglement-signe.pdf'
  );
  const upReg = await parent.request('POST', '/api/documents/upload', { formData: fdReg });
  assert.equal(upReg.status, 201);
  const regDocId = upReg.data.document.id;

  assert.equal((await parent.request('GET', `/api/documents/${medDocId}/file`)).status, 200);
  const otherMember = new TestClient();
  await otherMember.login('membre@montpellier-parkour.com');
  assert.equal((await otherMember.request('GET', `/api/documents/${medDocId}/file`)).status, 403);

  const secretaire = new TestClient();
  await secretaire.login('secretaire@montpellier-parkour.com');
  const reviewRes = await secretaire.request(
    'PUT',
    `/api/admin/dossiers/${membership.id}/review`,
    { body: { status: 'approved', review_note: 'Dossier complet validé' } }
  );
  assert.equal(reviewRes.status, 200);
  assert.equal(reviewRes.data.dossier.status, 'pending_payment');

  const checkoutRes = await parent.request('POST', `/api/memberships/${membership.id}/checkout`);
  assert.equal(checkoutRes.status, 200);
  assert.equal(checkoutRes.data.mode, 'demo');

  // Verify raw-body Stripe webhook signature check when secret is configured
  process.env.STRIPE_SECRET_KEY = 'sk_test_dummy_for_sig';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret_123';
  try {
    const payloadStr = JSON.stringify({
      id: 'evt_test_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: checkoutRes.data.sessionId,
          metadata: { type: 'membership', entity_id: String(membership.id) },
        },
      },
    });

    const badWebhook = await parent.request('POST', '/api/webhooks/stripe', {
      body: payloadStr,
      headers: { 'stripe-signature': 't=123,v1=bad' },
    });
    assert.equal(badWebhook.status, 400);

    const stripeHelper = new Stripe(process.env.STRIPE_SECRET_KEY);
    const validSig = stripeHelper.webhooks.generateTestHeaderString({
      payload: payloadStr,
      secret: process.env.STRIPE_WEBHOOK_SECRET,
    });

    const webhookRes = await parent.request('POST', '/api/webhooks/stripe', {
      body: payloadStr,
      headers: { 'stripe-signature': validSig },
    });
    assert.equal(webhookRes.status, 200);
    // Membership has PASSSPORT50 aid -> checkout creates a pre-auth hold ('authorized' + 'pending_docs' until aid verification)
    assert.equal(webhookRes.data.result.holdAuthorized, true);
    assert.equal(webhookRes.data.result.membership.capture_status, 'authorized');
    assert.equal(webhookRes.data.result.membership.status, 'pending_docs');
  } finally {
    // Reset Stripe env back to demo mode
    process.env.STRIPE_SECRET_KEY = '';
    process.env.STRIPE_WEBHOOK_SECRET = '';
  }

  // RGPD purge deletes medical/photo files & DB rows while preserving reglement
  const admin = new TestClient();
  await admin.login('theo.caffin@gmail.com');
  const purgeRes = await admin.request('POST', '/api/admin/rgpd/purge', {
    body: { season: '2026-2027' },
  });
  assert.equal(purgeRes.status, 200);
  assert.ok(purgeRes.data.purgedCount >= 1);
  assert.equal((await parent.request('GET', `/api/documents/${medDocId}/file`)).status, 404);
  assert.equal((await parent.request('GET', `/api/documents/${regDocId}/file`)).status, 200);
});

test('Atomic shop stock decrement prevents overselling and rolls back partial failures', async () => {
  const client = new TestClient();
  await client.login('membre@montpellier-parkour.com');

  const prodRes = await client.request('GET', '/api/shop/products');
  const sweat = prodRes.data.products.find((p) => p.slug === 'sweat-amp-capuche');
  const xlVariant = sweat.variants.find((v) => v.sku === 'AMP-SW-XL'); // stock = 6
  const bracelet = prodRes.data.products.find((p) => p.slug === 'bracelet-silicone-amp');
  const brVariant = bracelet.variants[0]; // stock = 50
  assert.equal(xlVariant.stock, 6);

  const order1 = await client.request('POST', '/api/shop/checkout', {
    body: {
      items: [{ variant_id: xlVariant.id, quantity: 4 }],
      promo_code: 'BIENVENUE10',
    },
  });
  assert.equal(order1.status, 201);
  assert.equal(order1.data.order.total_cents, 18000);
  assert.equal(order1.data.order.discount_cents, 1800);
  assert.equal(order1.data.order.final_cents, 16200);

  const myOrders = await client.request('GET', '/api/shop/orders/mine');
  assert.equal(myOrders.status, 200);
  assert.ok(myOrders.data.orders.some((o) => o.id === order1.data.order.id));

  const after1 = getDb()
    .prepare('SELECT stock FROM product_variants WHERE id = ?')
    .get(xlVariant.id);
  assert.equal(after1.stock, 2);

  // Attempt multi-item checkout where bracelet has stock (50) but XL sweat only has 2 (requesting 3)
  const orderFail = await client.request('POST', '/api/shop/checkout', {
    body: {
      items: [
        { variant_id: brVariant.id, quantity: 5 },
        { variant_id: xlVariant.id, quantity: 3 },
      ],
    },
  });
  assert.equal(orderFail.status, 409);

  const brStockAfterFail = getDb()
    .prepare('SELECT stock FROM product_variants WHERE id = ?')
    .get(brVariant.id);
  const xlStockAfterFail = getDb()
    .prepare('SELECT stock FROM product_variants WHERE id = ?')
    .get(xlVariant.id);
  assert.equal(brStockAfterFail.stock, 50);
  assert.equal(xlStockAfterFail.stock, 2);

  // Admin cancelling order1 restores stock back to 6
  const tresoriere = new TestClient();
  await tresoriere.login('tresoriere@montpellier-parkour.com');
  const cancelRes = await tresoriere.request(
    'PUT',
    `/api/admin/orders/${order1.data.order.id}/status`,
    { body: { status: 'cancelled' } }
  );
  assert.equal(cancelRes.status, 200);
  const xlStockAfterCancel = getDb()
    .prepare('SELECT stock FROM product_variants WHERE id = ?')
    .get(xlVariant.id);
  assert.equal(xlStockAfterCancel.stock, 6);
});

test('Event registration: capacity limit, member/non-member & family discount, QR ticket & checkin', async () => {
  const admin = new TestClient();
  await admin.login('theo.caffin@gmail.com');

  const evRes = await admin.request('POST', '/api/admin/events', {
    body: {
      title: 'Atelier Sauts Précision Test',
      event_type: 'stage',
      start_date: '2027-02-15',
      location: 'Palais Universitaire',
      capacity: 2,
      price_member_cents: 2000,
      price_non_member_cents: 3000,
      family_discount_percent: 25,
    },
  });
  assert.equal(evRes.status, 201);
  const eventId = evRes.data.event.id;

  const guest = new TestClient();
  const guestReg = await guest.request('POST', `/api/events/${eventId}/register`, {
    body: { participant_name: 'Invité Externe' },
  });
  assert.equal(guestReg.status, 201);
  assert.equal(guestReg.data.total_cents, 3000);

  const membre = new TestClient();
  await membre.login('membre@montpellier-parkour.com');
  const memberReg = await membre.request('POST', `/api/events/${eventId}/register`, {
    body: { participant_name: 'Lucas Martin' },
  });
  assert.equal(memberReg.status, 201);
  assert.equal(memberReg.data.total_cents, 2000);

  const overCap = await membre.request('POST', `/api/events/${eventId}/register`, {
    body: { participant_name: 'Léo Martin' },
  });
  assert.equal(overCap.status, 409);

  // Pending-payment tickets must NOT appear in /api/tickets/mine or mark the event as registered in the agenda
  const mineBeforeConfirm = await membre.request('GET', '/api/tickets/mine');
  assert.equal(mineBeforeConfirm.status, 200);
  assert.equal(mineBeforeConfirm.data.tickets.some((t) => t.event_id === eventId), false);

  const confirmRes = await membre.request('POST', '/api/payments/demo-confirm', {
    body: {
      type: 'event',
      session_id: memberReg.data.sessionId,
      entity_id: memberReg.data.registrations[0].id,
    },
  });
  assert.equal(confirmRes.status, 200);

  const mine = await membre.request('GET', '/api/tickets/mine');
  assert.equal(mine.status, 200);
  const ticket = mine.data.tickets.find((t) => t.event_id === eventId);
  assert.ok(ticket);
  assert.equal(ticket.status, 'confirmed');
  assert.ok(ticket.qr_data_url.startsWith('data:image/png;base64,'));

  const coach = new TestClient();
  await coach.login('coach@montpellier-parkour.com');
  const checkin = await coach.request('POST', `/api/events/${eventId}/checkin`, {
    body: { ticket_code: ticket.ticket_code },
  });
  assert.equal(checkin.status, 200);
  assert.equal(checkin.data.alreadyCheckedIn, false);
  assert.ok(checkin.data.registration.checked_in_at);

  // Manual toggle check-in (undo then re-mark present) by coach
  const uncheck = await coach.request(
    'PATCH',
    `/api/events/${eventId}/registrations/${ticket.id}/checkin`,
    { body: { checked_in: false } }
  );
  assert.equal(uncheck.status, 200);
  assert.equal(uncheck.data.registration.checked_in_at, null);

  const recheck = await coach.request(
    'PATCH',
    `/api/events/${eventId}/registrations/${ticket.id}/checkin`,
    { body: { checked_in: true } }
  );
  assert.equal(recheck.status, 200);
  assert.ok(recheck.data.registration.checked_in_at);

  // Family discount test on Stage Vacances
  const overview = await membre.request('GET', '/api/public/overview');
  const stage = overview.data.upcoming_events.find(
    (e) => e.slug === 'stage-vacances-decouverte-7-14'
  );
  const minorsRes = await membre.request('GET', '/api/minors');
  const leoId = minorsRes.data.minors[0].id;

  const famReg = await membre.request('POST', `/api/events/${stage.id}/register`, {
    body: {
      authorization_accepted: true,
      participants: [{ participant_name: 'Lucas Martin' }, { minor_id: leoId }],
    },
  });
  assert.equal(famReg.status, 201);
  assert.equal(famReg.data.registrations[0].amount_paid_cents, 4500);
  assert.equal(famReg.data.registrations[1].amount_paid_cents, 3825);
  assert.equal(famReg.data.total_cents, 8325);
});

test('Planning session CRUD and idempotent attendance upsert', async () => {
  const coach = new TestClient();
  await coach.login('coach@montpellier-parkour.com');

  const sessionsRes = await coach.request('GET', '/api/planning/sessions');
  assert.equal(sessionsRes.status, 200);
  const firstSession = sessionsRes.data.sessions[0];

  const updateRes = await coach.request('PUT', `/api/planning/sessions/${firstSession.id}`, {
    body: { meeting_point: 'Arrêt Tram L1 Corum — Sortie Nord' },
  });
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.data.session.meeting_point, 'Arrêt Tram L1 Corum — Sortie Nord');

  const membreRow = getDb()
    .prepare('SELECT id FROM users WHERE email = ?')
    .get('membre@montpellier-parkour.com');
  const minorRow = getDb()
    .prepare('SELECT id FROM minors WHERE parent_user_id = ? LIMIT 1')
    .get(membreRow.id);

  const att1 = await coach.request(
    'POST',
    `/api/planning/sessions/${firstSession.id}/attendance`,
    {
      body: {
        entries: [
          { user_id: membreRow.id, status: 'absent' },
          { minor_id: minorRow.id, status: 'present' },
        ],
      },
    }
  );
  assert.equal(att1.status, 200);
  assert.equal(att1.data.attendance.length, 2);

  const att2 = await coach.request(
    'POST',
    `/api/planning/sessions/${firstSession.id}/attendance`,
    {
      body: {
        entries: [{ user_id: membreRow.id, status: 'present' }],
      },
    }
  );
  assert.equal(att2.status, 200);
  assert.equal(att2.data.attendance.length, 2);
  const adultEntry = att2.data.attendance.find((a) => a.user_id === membreRow.id && !a.minor_id);
  assert.equal(adultEntry.status, 'present');

  const rosterRes = await coach.request(
    'GET',
    `/api/planning/sessions/${firstSession.id}/attendance`
  );
  assert.equal(rosterRes.status, 200);
  assert.equal(rosterRes.data.attendance.length, 2);
});

test('V3 demo accounts, membership fields on apply/get/admin dossiers, and SQLite column migration', async () => {
  // 1. Seeded super_admin & test member accounts work with expected roles, names, and sample membership
  const lucas = new TestClient();
  const lucasLogin = await lucas.login('membre@montpellier-parkour.com', 'Parkour2026!');
  assert.equal(lucasLogin.status, 200);
  assert.equal(lucasLogin.data.user.role, 'membre');
  assert.equal(lucasLogin.data.user.first_name, 'Lucas');
  assert.equal(lucasLogin.data.user.last_name, 'Martin');

  const lucasMemberships = await lucas.request('GET', '/api/memberships');
  assert.equal(lucasMemberships.status, 200);
  assert.equal(lucasMemberships.data.memberships.length, 2);
  const sampleMembership = lucasMemberships.data.memberships.find(
    (m) => m.group_slug === '15-debutant'
  );
  assert.ok(sampleMembership);
  assert.equal(sampleMembership.status, 'active');
  assert.equal(sampleMembership.image_rights_accepted, true);
  assert.equal(sampleMembership.is_adult_practitioner, true);
  assert.equal(sampleMembership.birth_date, '1999-05-14');
  assert.deepEqual(sampleMembership.health_questionnaire, { all_negative: true, answers: {} });

  const superAdmin = new TestClient();
  const superAdminLogin = await superAdmin.login('theo.caffin@gmail.com', 'Parkour2026!');
  assert.equal(superAdminLogin.status, 200);
  assert.equal(superAdminLogin.data.user.role, 'administrateur');
  assert.deepEqual(superAdminLogin.data.user.roles, ['administrateur', 'president', 'encadrant']);
  assert.equal(superAdminLogin.data.user.first_name, 'Théo');
  assert.equal(superAdminLogin.data.user.last_name, 'Caffin');

  // Legacy demo accounts must NOT exist in seed
  const legacyLogin = await new TestClient().login('membre.demo@montpellier-parkour.fr', 'MembreDemo2026!');
  assert.equal(legacyLogin.status, 401);

  // 2. Apply for membership with new V3 fields & verify GET /api/memberships + GET /api/admin/dossiers
  const overview = await lucas.request('GET', '/api/public/overview');
  const group15Avance = overview.data.course_groups.find((g) => g.slug === '15-avance');

  const adultUser = new TestClient();
  const regRes = await adultUser.request('POST', '/api/auth/register', {
    body: {
      email: 'adulte.v3@example.com',
      password: 'Password123!',
      first_name: 'Sam',
      last_name: 'Rivière',
    },
  });
  assert.equal(regRes.status, 201);

  const badBirthDate = await adultUser.request('POST', '/api/memberships/apply', {
    body: {
      group_id: group15Avance.id,
      birth_date: '23/11/1998',
    },
  });
  assert.equal(badBirthDate.status, 400);

  const badQuestionnaire = await adultUser.request('POST', '/api/memberships/apply', {
    body: {
      group_id: group15Avance.id,
      health_questionnaire_json: '{bad-json',
    },
  });
  assert.equal(badQuestionnaire.status, 400);

  const questionnairePayload = { q1: false, q2: false, attested: true };
  const applyRes = await adultUser.request('POST', '/api/memberships/apply', {
    body: {
      group_id: group15Avance.id,
      image_rights_accepted: false,
      is_adult_practitioner: true,
      birth_date: '1998-11-23',
      health_questionnaire_json: questionnairePayload,
    },
  });
  assert.equal(applyRes.status, 201);
  const created = applyRes.data.membership;
  assert.equal(created.image_rights_accepted, false);
  assert.equal(created.is_adult_practitioner, true);
  assert.equal(created.birth_date, '1998-11-23');
  assert.equal(created.health_questionnaire_json, JSON.stringify(questionnairePayload));
  assert.deepEqual(created.health_questionnaire, questionnairePayload);

  const adultMe = await adultUser.request('GET', '/api/auth/me');
  assert.equal(adultMe.status, 200);
  assert.equal(adultMe.data.user.birth_date, '1998-11-23');

  const myMemberships = await adultUser.request('GET', '/api/memberships');
  assert.equal(myMemberships.status, 200);
  assert.equal(myMemberships.data.memberships[0].image_rights_accepted, false);
  assert.equal(myMemberships.data.memberships[0].is_adult_practitioner, true);
  assert.equal(myMemberships.data.memberships[0].birth_date, '1998-11-23');
  assert.deepEqual(myMemberships.data.memberships[0].health_questionnaire, questionnairePayload);

  const dossiersRes = await superAdmin.request('GET', '/api/admin/dossiers?status=draft');
  assert.equal(dossiersRes.status, 200);
  const adminDossier = dossiersRes.data.dossiers.find((d) => d.id === created.id);
  assert.ok(adminDossier);
  assert.equal(adminDossier.image_rights_accepted, false);
  assert.equal(adminDossier.is_adult_practitioner, true);
  assert.equal(adminDossier.birth_date, '1998-11-23');
  assert.equal(adminDossier.health_questionnaire_json, JSON.stringify(questionnairePayload));
  assert.deepEqual(adminDossier.health_questionnaire, questionnairePayload);

  // 2b. Apply with stringified health_questionnaire_json and omitted booleans verifies defaults
  const minorUser = new TestClient();
  await minorUser.request('POST', '/api/auth/register', {
    body: {
      email: 'parent.v3@example.com',
      password: 'Password123!',
      first_name: 'Claire',
      last_name: 'Morel',
    },
  });
  const minorCreated = await minorUser.request('POST', '/api/minors', {
    body: { first_name: 'Tom', last_name: 'Morel', birth_date: '2014-06-10' },
  });
  const group1014 = overview.data.course_groups.find((g) => g.slug === '10-14-debutant');
  const applyStrRes = await minorUser.request('POST', '/api/memberships/apply', {
    body: {
      group_id: group1014.id,
      minor_id: minorCreated.data.minor.id,
      health_questionnaire_json: JSON.stringify(['non', 'non', 'non']),
    },
  });
  assert.equal(applyStrRes.status, 201);
  assert.equal(applyStrRes.data.membership.image_rights_accepted, true);
  assert.equal(applyStrRes.data.membership.is_adult_practitioner, false);
  assert.equal(applyStrRes.data.membership.birth_date, null);
  assert.equal(applyStrRes.data.membership.minor_birth_date, '2014-06-10');
  assert.equal(applyStrRes.data.membership.health_questionnaire_json, '["non","non","non"]');
  assert.deepEqual(applyStrRes.data.membership.health_questionnaire, ['non', 'non', 'non']);

  // 3. Legacy SQLite DB missing the 4 new columns upgrades safely via PRAGMA table_info(memberships)
  const legacyDbPath = path.join(tmpDir, 'legacy-upgrade.db');
  const legacyDb = new Database(legacyDbPath);
  legacyDb.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      phone TEXT,
      role TEXT NOT NULL DEFAULT 'membre' CHECK(role IN ('super_admin','secretaire','tresoriere','encadrant','membre')),
      totp_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      brevo_synced_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE minors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parent_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      birth_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE course_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      age_category TEXT NOT NULL,
      level TEXT NOT NULL,
      annual_price_cents INTEGER NOT NULL,
      schedule_json TEXT NOT NULL,
      description TEXT
    );
    CREATE TABLE memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      minor_id INTEGER REFERENCES minors(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL REFERENCES course_groups(id),
      season TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      base_price_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      stripe_fee_cents INTEGER NOT NULL DEFAULT 0,
      final_price_cents INTEGER NOT NULL,
      promo_code TEXT,
      pass_sport_code TEXT,
      stripe_session_id TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO users (email, password_hash, first_name, last_name, phone, role)
    VALUES ('membre.demo@montpellier-parkour.fr', 'stale', 'Old', 'Name', NULL, 'encadrant');
    INSERT INTO users (email, password_hash, first_name, last_name, phone, role)
    VALUES ('admin@montpellier-parkour.com', 'stale', 'Théo', 'Caffin', NULL, 'super_admin');
  `);
  legacyDb.close();

  const script = `
    import { initDb, closeDb, getDb } from './src/db.js';
    import { seedDatabase } from './src/seed.js';
    initDb();
    seedDatabase();
    const db = getDb();
    const cols = db.prepare('PRAGMA table_info(memberships)').all().map((c) => c.name);
    const legacyCamille = db.prepare('SELECT id FROM users WHERE email = ?').get('membre.demo@montpellier-parkour.fr');
    const migratedAdmin = db.prepare('SELECT email, role FROM users WHERE email = ?').get('theo.caffin@gmail.com');
    console.log(JSON.stringify({ cols, legacyCamille: legacyCamille || null, migratedAdmin }));
    closeDb();
  `;
  const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, DB_PATH: legacyDbPath, UPLOADS_DIR: path.join(tmpDir, 'legacy-uploads') },
    encoding: 'utf8',
  });
  const upgraded = JSON.parse(stdout.trim());
  for (const col of [
    'image_rights_accepted',
    'is_adult_practitioner',
    'birth_date',
    'health_questionnaire_json',
  ]) {
    assert.ok(upgraded.cols.includes(col), `Missing upgraded column ${col}`);
  }
  assert.equal(upgraded.legacyCamille, null);
  assert.equal(upgraded.migratedAdmin.email, 'theo.caffin@gmail.com');
  assert.equal(upgraded.migratedAdmin.role, 'administrateur');
});

test('Course groups CRUD (POST/DELETE + 409 guard), promo valid_from/DELETE & witness image_url', async () => {
  const membre = new TestClient();
  await membre.login('membre@montpellier-parkour.com');

  const coach = new TestClient();
  await coach.login('coach@montpellier-parkour.com');

  const secretaire = new TestClient();
  await secretaire.login('secretaire@montpellier-parkour.com');

  const tresoriere = new TestClient();
  await tresoriere.login('tresoriere@montpellier-parkour.com');

  const admin = new TestClient();
  await admin.login('theo.caffin@gmail.com');

  // 1. Course groups RBAC + validation + auto-slug + 409 when referenced + delete
  assert.equal(
    (
      await membre.request('POST', '/api/admin/course-groups', {
        body: { name: 'Forbidden', annual_price_cents: 10000 },
      })
    ).status,
    403
  );
  assert.equal(
    (
      await coach.request('POST', '/api/admin/course-groups', {
        body: { name: 'Forbidden Coach', annual_price_cents: 10000 },
      })
    ).status,
    403
  );

  // Invalid age_category / level / schedule_json rejected with 400
  assert.equal(
    (
      await secretaire.request('POST', '/api/admin/course-groups', {
        body: {
          name: 'Bad Age',
          age_category: '99+',
          level: 'tous',
          annual_price_cents: 15000,
        },
      })
    ).status,
    400
  );
  assert.equal(
    (
      await secretaire.request('POST', '/api/admin/course-groups', {
        body: {
          name: 'Bad Schedule',
          age_category: 'all',
          level: 'tous',
          annual_price_cents: 15000,
          schedule_json: '{bad-json',
        },
      })
    ).status,
    400
  );

  // Create custom course group with omitted slug (auto-slugified) and array schedule_json
  const createGroupRes = await secretaire.request('POST', '/api/admin/course-groups', {
    body: {
      name: 'Parkour Féminin +15 Ans',
      age_category: '15+',
      level: 'tous',
      annual_price_cents: 16500,
      description: 'Créneau dédié tous niveaux.',
      schedule_json: [
        { day: 'Vendredi', start: '19:00', end: '20:30', location_type: 'indoor', location: 'Gymnase' },
      ],
    },
  });
  assert.equal(createGroupRes.status, 201);
  const customGroup = createGroupRes.data.course_group;
  assert.equal(customGroup.slug, 'parkour-feminin-15-ans');
  assert.equal(customGroup.age_category, '15+');
  assert.equal(customGroup.level, 'tous');
  assert.equal(customGroup.annual_price_cents, 16500);
  assert.equal(JSON.parse(customGroup.schedule_json).length, 1);

  // Create a second custom group with string schedule_json and explicit slug
  const tempGroupRes = await tresoriere.request('POST', '/api/admin/course-groups', {
    body: {
      name: 'Atelier Mobilité',
      slug: 'atelier-mobilite-custom',
      age_category: 'all',
      level: 'debutant',
      annual_price_cents: 9000,
      schedule_json: JSON.stringify([{ day: 'Lundi', start: '18:00', end: '19:00' }]),
    },
  });
  assert.equal(tempGroupRes.status, 201);
  const tempGroupId = tempGroupRes.data.course_group.id;

  // Secretaire cannot DELETE course groups (only super_admin and tresoriere)
  assert.equal((await secretaire.request('DELETE', `/api/admin/course-groups/${tempGroupId}`)).status, 403);

  // Deleting a group referenced by memberships returns 409 Conflict with clear French error
  const allGroupsRes = await admin.request('GET', '/api/admin/course-groups');
  const referencedGroup = allGroupsRes.data.course_groups.find((g) => g.slug === '10-14-debutant');
  const conflictDel = await tresoriere.request('DELETE', `/api/admin/course-groups/${referencedGroup.id}`);
  assert.equal(conflictDel.status, 409);
  assert.ok(conflictDel.data.error.toLowerCase().includes('adhésion'));

  // Deleting unreferenced custom groups succeeds
  const delTemp = await tresoriere.request('DELETE', `/api/admin/course-groups/${tempGroupId}`);
  assert.equal(delTemp.status, 200);
  assert.equal(delTemp.data.ok, true);
  assert.equal((await admin.request('DELETE', `/api/admin/course-groups/${tempGroupId}`)).status, 404);
  assert.equal((await admin.request('DELETE', `/api/admin/course-groups/${customGroup.id}`)).status, 200);

  // 2. Promo codes valid_from + DELETE /api/admin/promos/:id
  const futureStart = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const futureEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const pastStart = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  // Invalid date range rejected
  const badRangePromo = await tresoriere.request('POST', '/api/admin/promos', {
    body: {
      code: 'BADRANGE',
      kind: 'promo',
      discount_type: 'fixed',
      discount_value: 1000,
      valid_from: futureEnd,
      expires_at: futureStart,
    },
  });
  assert.equal(badRangePromo.status, 400);

  const createPromoRes = await tresoriere.request('POST', '/api/admin/promos', {
    body: {
      code: 'CAZALIA2027',
      kind: 'promo',
      discount_type: 'fixed',
      discount_value: 2000,
      valid_from: futureStart,
      expires_at: futureEnd,
    },
  });
  assert.equal(createPromoRes.status, 201);
  const promoId = createPromoRes.data.promo.id;
  assert.equal(createPromoRes.data.promo.valid_from, futureStart);

  // Future valid_from must be rejected on /api/promos/validate
  const earlyValidate = await membre.request('POST', '/api/promos/validate', {
    body: { base_price_cents: 10000, code: 'CAZALIA2027' },
  });
  assert.equal(earlyValidate.status, 400);

  // Update valid_from to the past -> code becomes valid
  const activatePromoRes = await tresoriere.request('PUT', `/api/admin/promos/${promoId}`, {
    body: { valid_from: pastStart },
  });
  assert.equal(activatePromoRes.status, 200);
  assert.equal(activatePromoRes.data.promo.valid_from, pastStart);

  const activeValidate = await membre.request('POST', '/api/promos/validate', {
    body: { base_price_cents: 10000, code: 'CAZALIA2027' },
  });
  assert.equal(activeValidate.status, 200);
  assert.equal(activeValidate.data.discount_cents, 2000);
  assert.equal(activeValidate.data.final_price_cents, 8000);

  // Secretaire blocked from deleting promos; tresoriere can delete
  assert.equal((await secretaire.request('DELETE', `/api/admin/promos/${promoId}`)).status, 403);
  const delPromoRes = await tresoriere.request('DELETE', `/api/admin/promos/${promoId}`);
  assert.equal(delPromoRes.status, 200);
  assert.equal(delPromoRes.data.ok, true);

  const afterDelValidate = await membre.request('POST', '/api/promos/validate', {
    body: { base_price_cents: 10000, code: 'CAZALIA2027' },
  });
  assert.equal(afterDelValidate.status, 400);

  // 3. Witness photos (image_url) on seeded products, events & admin events CRUD
  const shopRes = await membre.request('GET', '/api/shop/products');
  assert.equal(shopRes.status, 200);
  assert.equal(shopRes.data.products.length, 4);
  for (const prod of shopRes.data.products) {
    assert.ok(prod.image_url?.startsWith('/assets/official/'), `Expected official image for ${prod.slug}`);
  }

  const eventsRes = await membre.request('GET', '/api/events');
  assert.equal(eventsRes.status, 200);
  const seededSlugs = [
    'stage-vacances-decouverte-7-14',
    'sortie-inter-clubs',
    'voyage-amp',
    'assemblee-generale-amp',
  ];
  for (const slug of seededSlugs) {
    const ev = eventsRes.data.events.find((e) => e.slug === slug);
    assert.ok(ev, `Missing seeded event ${slug}`);
    assert.ok(ev.image_url?.startsWith('/assets/official/'), `Expected official image for ${slug}`);
  }

  const createEvImg = await admin.request('POST', '/api/admin/events', {
    body: {
      title: 'Session Photo Témoin',
      event_type: 'stage',
      start_date: '2027-04-10',
      location: 'Antigone Montpellier',
      image_url: '/assets/official/activite-cours.jpg',
    },
  });
  assert.equal(createEvImg.status, 201);
  assert.equal(createEvImg.data.event.image_url, '/assets/official/activite-cours.jpg');

  const updEvImg = await admin.request('PUT', `/api/admin/events/${createEvImg.data.event.id}`, {
    body: { image_url: '/assets/official/groupe-amp.jpg' },
  });
  assert.equal(updEvImg.status, 200);
  assert.equal(updEvImg.data.event.image_url, '/assets/official/groupe-amp.jpg');

  const publicEvList = await membre.request('GET', '/api/events');
  const updatedEv = publicEvList.data.events.find((e) => e.id === createEvImg.data.event.id);
  assert.equal(updatedEv.image_url, '/assets/official/groupe-amp.jpg');

  // 4. Legacy DB migration adds promo_codes.valid_from and events.image_url and backfills NULL images
  const legacyV3DbPath = path.join(tmpDir, 'legacy-v3-upgrade.db');
  const legacyV3 = new Database(legacyV3DbPath);
  legacyV3.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      phone TEXT,
      role TEXT NOT NULL DEFAULT 'membre',
      totp_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      brevo_synced_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE course_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      age_category TEXT NOT NULL,
      level TEXT NOT NULL,
      annual_price_cents INTEGER NOT NULL,
      schedule_json TEXT NOT NULL,
      description TEXT
    );
    CREATE TABLE events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL,
      description TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT,
      location TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 30,
      price_member_cents INTEGER NOT NULL DEFAULT 0,
      price_non_member_cents INTEGER NOT NULL DEFAULT 0,
      family_discount_percent INTEGER NOT NULL DEFAULT 0,
      requires_authorization INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      price_cents INTEGER NOT NULL,
      image_url TEXT,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE promo_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      discount_type TEXT NOT NULL,
      discount_value INTEGER NOT NULL,
      max_uses INTEGER,
      current_uses INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT
    );
    INSERT INTO events (slug, title, event_type, start_date, location)
    VALUES ('voyage-amp', 'Voyage AMP', 'voyage', '2027-05-01', 'Lisses');
    INSERT INTO products (slug, name, category, price_cents, image_url)
    VALUES ('tshirt-amp-officiel', 'T-shirt', 'textile', 2200, NULL),
           ('sweat-amp-capuche', 'Sweat', 'textile', 4500, '/custom/keep-me.jpg');
  `);
  legacyV3.close();

  const upgradeScript = `
    import { initDb, closeDb, getDb } from './src/db.js';
    import { seedDatabase } from './src/seed.js';
    initDb();
    seedDatabase();
    const db = getDb();
    const promoCols = db.prepare('PRAGMA table_info(promo_codes)').all().map((c) => c.name);
    const eventCols = db.prepare('PRAGMA table_info(events)').all().map((c) => c.name);
    const voyage = db.prepare('SELECT image_url FROM events WHERE slug = ?').get('voyage-amp');
    const tshirt = db.prepare('SELECT image_url FROM products WHERE slug = ?').get('tshirt-amp-officiel');
    const sweat = db.prepare('SELECT image_url FROM products WHERE slug = ?').get('sweat-amp-capuche');
    console.log(JSON.stringify({ promoCols, eventCols, voyage, tshirt, sweat }));
    closeDb();
  `;
  const upgradeOut = execFileSync(process.execPath, ['--input-type=module', '-e', upgradeScript], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, DB_PATH: legacyV3DbPath, UPLOADS_DIR: path.join(tmpDir, 'legacy-v3-uploads') },
    encoding: 'utf8',
  });
  const migrated = JSON.parse(upgradeOut.trim());
  assert.ok(migrated.promoCols.includes('valid_from'));
  assert.ok(migrated.eventCols.includes('image_url'));
  assert.equal(migrated.voyage.image_url, '/assets/official/parkour-histoire.webp');
  assert.equal(migrated.tshirt.image_url, '/assets/official/activite-cours.webp');
  assert.equal(migrated.sweat.image_url, '/custom/keep-me.jpg');
});

test('Site content seed/get/update, media upload (AVIF/WEBP/PNG/JPG) & path traversal guard', async () => {
  const anon = new TestClient();
  const membre = new TestClient();
  await membre.login('membre@montpellier-parkour.com');
  const coach = new TestClient();
  await coach.login('coach@montpellier-parkour.com');
  const tresoriere = new TestClient();
  await tresoriere.login('tresoriere@montpellier-parkour.com');
  const secretaire = new TestClient();
  await secretaire.login('secretaire@montpellier-parkour.com');

  // 1. Seeded site_content defaults
  const initialRes = await anon.request('GET', '/api/public/site-content');
  assert.equal(initialRes.status, 200);
  const c = initialRes.data.content;
  assert.deepEqual(c.hero_slides, [
    '/assets/official/banniere/DSC6872-scaled.webp',
    '/assets/official/banniere/cropped-DSC0889-1-scaled-1.webp',
    '/assets/official/banniere/cropped-DSC0903-scaled-1.webp',
    '/assets/official/banniere/cropped-DSC7490-scaled-1.webp',
  ]);
  assert.ok(c.hero_title);
  assert.ok(c.hero_subtitle);
  assert.equal(c.cours_img, '/assets/official/activite-cours.webp');
  assert.equal(c.demo_img, '/assets/official/activite-demo.webp');
  assert.equal(c.initiation_img, '/assets/official/activite-initiation.webp');
  assert.equal(c.histoire_img, '/assets/official/parkour-histoire.webp');

  // 2. RBAC on PUT /api/admin/site-content
  assert.equal(
    (await membre.request('PUT', '/api/admin/site-content', { body: { hero_title: 'Hack' } })).status,
    403
  );
  assert.equal(
    (await coach.request('PUT', '/api/admin/site-content', { body: { hero_title: 'Hack' } })).status,
    403
  );
  assert.equal(
    (await tresoriere.request('PUT', '/api/admin/site-content', { body: { hero_title: 'Hack' } }))
      .status,
    403
  );

  // Bad payload rejected
  assert.equal(
    (
      await secretaire.request('PUT', '/api/admin/site-content', {
        body: { hero_slides: 'not-an-array' },
      })
    ).status,
    400
  );

  // 3. Media upload RBAC, format validation, AVIF serving, and traversal guard
  const fdPdf = new FormData();
  fdPdf.append('file', new Blob([Buffer.from('%PDF-1.4')], { type: 'application/pdf' }), 'bad.pdf');
  assert.equal((await secretaire.request('POST', '/api/admin/media/upload', { formData: fdPdf })).status, 400);

  const fdSvg = new FormData();
  fdSvg.append(
    'file',
    new Blob([Buffer.from('<svg></svg>')], { type: 'image/svg+xml' }),
    'xss.svg'
  );
  assert.equal((await secretaire.request('POST', '/api/admin/media/upload', { formData: fdSvg })).status, 400);

  const fdBlocked = new FormData();
  fdBlocked.append('file', new Blob([Buffer.from('PNGDATA')], { type: 'image/png' }), 'pic.png');
  assert.equal((await coach.request('POST', '/api/admin/media/upload', { formData: fdBlocked })).status, 403);

  const { default: sharp } = await import('sharp');
  const pngBytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 229, g: 57, b: 53 } },
  })
    .png()
    .toBuffer();
  const fdPng = new FormData();
  fdPng.append('file', new Blob([pngBytes], { type: 'image/png' }), 'hero-custom.png');
  const uploadRes = await tresoriere.request('POST', '/api/admin/media/upload', {
    formData: fdPng,
  });
  assert.equal(uploadRes.status, 201);
  assert.ok(uploadRes.data.url.startsWith('/api/public/media/'));
  assert.ok(uploadRes.data.url.endsWith('.webp'));

  const served = await anon.request('GET', uploadRes.data.url);
  assert.equal(served.status, 200);
  assert.ok(String(served.headers['content-type']).includes('image/webp'));
  assert.ok(served.bodyBuffer.subarray(0, 4).toString('ascii') === 'RIFF');

  // Path traversal attempts must be rejected
  assert.equal((await anon.request('GET', '/api/public/media/..%2F..%2Fpackage.json')).status, 400);
  assert.equal((await anon.request('GET', '/api/public/media/..%5Camp-test.db')).status, 400);
  assert.equal((await anon.request('GET', '/api/public/media/does-not-exist.jpg')).status, 404);

  // Media library list returns uploaded WebP asset
  const mediaListRes = await secretaire.request('GET', '/api/admin/media');
  assert.equal(mediaListRes.status, 200);
  assert.ok(mediaListRes.data.files.some((f) => f.url === uploadRes.data.url));

  // 4. Update site-content referencing uploaded URL and nested page sections
  const updRes = await secretaire.request('PUT', '/api/admin/site-content', {
    body: {
      hero_title: 'Montpellier Parkour — Saison 2026-2027',
      hero_slides: [uploadRes.data.url, '/assets/official/groupe-amp.webp'],
      cours_img: uploadRes.data.url,
      contact: {
        hero_title: 'Contact & FAQ AMP',
        faq_items: [{ q: 'Question test ?', a: 'Réponse test.' }],
      },
    },
  });
  assert.equal(updRes.status, 200);
  assert.equal(updRes.data.content.hero_title, 'Montpellier Parkour — Saison 2026-2027');
  assert.deepEqual(updRes.data.content.hero_slides, [
    uploadRes.data.url,
    '/assets/official/groupe-amp.webp',
  ]);
  assert.equal(updRes.data.content.contact.hero_title, 'Contact & FAQ AMP');
  assert.equal(updRes.data.content.contact.faq_items.length, 1);
  assert.equal(updRes.data.content.landing.hero_eyebrow, 'Association');
  assert.equal(updRes.data.content.cours_img, uploadRes.data.url);
  assert.equal(updRes.data.content.demo_img, '/assets/official/activite-demo.webp');

  const afterGet = await anon.request('GET', '/api/public/site-content');
  assert.equal(afterGet.status, 200);
  assert.equal(afterGet.data.content.hero_title, 'Montpellier Parkour — Saison 2026-2027');
  assert.equal(afterGet.data.content.cours_img, uploadRes.data.url);
});

test('Manual membership creation + payment link and full payment activation', async () => {
  const membre = new TestClient();
  await membre.login('membre@montpellier-parkour.com');
  const coach = new TestClient();
  await coach.login('coach@montpellier-parkour.com');
  const tresoriere = new TestClient();
  await tresoriere.login('tresoriere@montpellier-parkour.com');

  const overview = await membre.request('GET', '/api/public/overview');
  const group15Avance = overview.data.course_groups.find((g) => g.slug === '15-avance');

  // Register a clean user with minor
  const targetUserClient = new TestClient();
  const regRes = await targetUserClient.request('POST', '/api/auth/register', {
    body: {
      email: 'manual.member@example.com',
      password: 'Password123!',
      first_name: 'Jules',
      last_name: 'Verne',
    },
  });
  const targetUserId = regRes.data.user.id;
  const minorRes = await targetUserClient.request('POST', '/api/minors', {
    body: { first_name: 'Milo', last_name: 'Verne', birth_date: '2014-08-08' },
  });
  const targetMinorId = minorRes.data.minor.id;

  // RBAC: membre and coach cannot create manual membership
  assert.equal(
    (
      await membre.request('POST', '/api/admin/memberships/manual', {
        body: { user_id: targetUserId, group_id: group15Avance.id },
      })
    ).status,
    403
  );
  assert.equal(
    (
      await coach.request('POST', '/api/admin/memberships/manual', {
        body: { user_id: targetUserId, group_id: group15Avance.id },
      })
    ).status,
    403
  );

  // Mismatched minor belonging to another parent rejected
  const otherMinor = getDb()
    .prepare('SELECT id FROM minors WHERE parent_user_id != ? LIMIT 1')
    .get(targetUserId);
  assert.equal(
    (
      await tresoriere.request('POST', '/api/admin/memberships/manual', {
        body: {
          user_id: targetUserId,
          minor_id: otherMinor.id,
          group_id: group15Avance.id,
        },
      })
    ).status,
    400
  );

  // Create manual membership with Pass'Sport + promo code
  const manualRes = await tresoriere.request('POST', '/api/admin/memberships/manual', {
    body: {
      user_id: targetUserId,
      minor_id: targetMinorId,
      group_id: group15Avance.id,
      pass_sport_code: 'PASSSPORT50',
      promo_code: 'BIENVENUE10',
      is_adult_practitioner: false,
      image_rights_accepted: false,
    },
  });
  assert.equal(manualRes.status, 201);
  assert.ok(manualRes.data.sessionId);
  assert.ok(manualRes.data.checkoutUrl.includes(manualRes.data.sessionId));
  const created = manualRes.data.membership;
  assert.equal(created.status, 'pending_payment');
  assert.equal(created.user_id, targetUserId);
  assert.equal(created.minor_id, targetMinorId);
  assert.equal(created.base_price_cents, 18000);
  assert.equal(created.discount_cents, 6300);
  assert.equal(created.final_price_cents, 11700);
  assert.equal(created.image_rights_accepted, false);
  assert.equal(created.is_adult_practitioner, false);
  assert.equal(created.stripe_session_id, manualRes.data.sessionId);

  // User completes checkout via demo-confirm using the generated payment link session
  const confirmRes = await targetUserClient.request('POST', '/api/payments/demo-confirm', {
    body: {
      type: 'membership',
      session_id: manualRes.data.sessionId,
      entity_id: created.id,
    },
  });
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.data.result.membership.status, 'active');
  assert.ok(confirmRes.data.result.membership.paid_at);
});

test('Advanced promo rules: per-user limits across surfaces, group/event/user/age targeting', async () => {
  const tresoriere = new TestClient();
  await tresoriere.login('tresoriere@montpellier-parkour.com');
  const admin = new TestClient();
  await admin.login('theo.caffin@gmail.com');

  const userA = new TestClient();
  const regA = await userA.request('POST', '/api/auth/register', {
    body: {
      email: 'promo.usera@example.com',
      password: 'Password123!',
      first_name: 'Alice',
      last_name: 'Promo',
    },
  });
  const userAId = regA.data.user.id;

  const userB = new TestClient();
  const regB = await userB.request('POST', '/api/auth/register', {
    body: {
      email: 'promo.userb@example.com',
      password: 'Password123!',
      first_name: 'Bob',
      last_name: 'Promo',
    },
  });
  const userBId = regB.data.user.id;

  const overview = await userA.request('GET', '/api/public/overview');
  const g1014Deb = overview.data.course_groups.find((g) => g.slug === '10-14-debutant');
  const g15Deb = overview.data.course_groups.find((g) => g.slug === '15-debutant');
  const g15Av = overview.data.course_groups.find((g) => g.slug === '15-avance');

  // 1. Group + Age Category + User + Per-User Limit promo
  const createPromo = await tresoriere.request('POST', '/api/admin/promos', {
    body: {
      code: 'VIP15ONLY',
      kind: 'promo',
      discount_type: 'fixed',
      discount_value: 2500,
      max_uses_per_user: 1,
      applicable_group_ids_json: [g15Deb.id],
      applicable_user_ids_json: [userAId],
      applicable_age_category: '15+',
    },
  });
  assert.equal(createPromo.status, 201);
  assert.equal(createPromo.data.promo.max_uses_per_user, 1);
  assert.equal(createPromo.data.promo.applicable_age_category, '15+');
  assert.deepEqual(createPromo.data.promo.applicable_group_ids, [g15Deb.id]);
  assert.deepEqual(createPromo.data.promo.applicable_user_ids, [userAId]);

  // Wrong user (userB) blocked
  assert.equal(
    (
      await userB.request('POST', '/api/promos/validate', {
        body: { code: 'VIP15ONLY', group_id: g15Deb.id },
      })
    ).status,
    400
  );

  // Wrong group (g15Av, even though age_category is 15+) blocked
  assert.equal(
    (
      await userA.request('POST', '/api/promos/validate', {
        body: { code: 'VIP15ONLY', group_id: g15Av.id },
      })
    ).status,
    400
  );

  // Wrong age category (g1014Deb) blocked
  assert.equal(
    (
      await userA.request('POST', '/api/promos/validate', {
        body: { code: 'VIP15ONLY', group_id: g1014Deb.id },
      })
    ).status,
    400
  );

  // Matching user + group succeeds
  const okVal = await userA.request('POST', '/api/promos/validate', {
    body: { code: 'VIP15ONLY', group_id: g15Deb.id },
  });
  assert.equal(okVal.status, 200);
  assert.equal(okVal.data.discount_cents, 2500);

  // Use it on a manual membership and confirm payment -> status becomes active
  const manual1 = await tresoriere.request('POST', '/api/admin/memberships/manual', {
    body: { user_id: userAId, group_id: g15Deb.id, promo_code: 'VIP15ONLY' },
  });
  assert.equal(manual1.status, 201);
  await userA.request('POST', '/api/payments/demo-confirm', {
    body: {
      type: 'membership',
      session_id: manual1.data.sessionId,
      entity_id: manual1.data.membership.id,
    },
  });

  // Second usage by userA MUST be rejected by max_uses_per_user = 1
  const secondVal = await userA.request('POST', '/api/promos/validate', {
    body: { code: 'VIP15ONLY', group_id: g15Deb.id },
  });
  assert.equal(secondVal.status, 400);

  const secondManual = await tresoriere.request('POST', '/api/admin/memberships/manual', {
    body: { user_id: userAId, group_id: g15Deb.id, promo_code: 'VIP15ONLY' },
  });
  assert.equal(secondManual.status, 400);

  // 2. Age-category-only promo
  const agePromoRes = await tresoriere.request('POST', '/api/admin/promos', {
    body: {
      code: 'JEUNES1014',
      kind: 'promo',
      discount_type: 'percent',
      discount_value: 10,
      applicable_age_category: '10-14',
    },
  });
  assert.equal(agePromoRes.status, 201);
  assert.equal(
    (
      await userA.request('POST', '/api/promos/validate', {
        body: { code: 'JEUNES1014', group_id: g15Deb.id },
      })
    ).status,
    400
  );
  assert.equal(
    (
      await userA.request('POST', '/api/promos/validate', {
        body: { code: 'JEUNES1014', group_id: g1014Deb.id },
      })
    ).status,
    200
  );

  // 3. Event-targeted promo + cross-surface max_uses_per_user (events + shop)
  const ev1Res = await admin.request('POST', '/api/admin/events', {
    body: {
      title: 'Stage Ciblé Promo 1',
      event_type: 'stage',
      start_date: '2027-06-10',
      location: 'Antigone',
      price_member_cents: 2000,
      price_non_member_cents: 3000,
    },
  });
  const ev2Res = await admin.request('POST', '/api/admin/events', {
    body: {
      title: 'Stage Ciblé Promo 2',
      event_type: 'stage',
      start_date: '2027-06-12',
      location: 'Corum',
      price_member_cents: 2000,
      price_non_member_cents: 3000,
    },
  });
  const ev1Id = ev1Res.data.event.id;
  const ev2Id = ev2Res.data.event.id;

  const evPromo = await tresoriere.request('POST', '/api/admin/promos', {
    body: {
      code: 'STAGE5EUR',
      kind: 'promo',
      discount_type: 'fixed',
      discount_value: 500,
      max_uses_per_user: 1,
      applicable_event_ids_json: [ev1Id],
    },
  });
  assert.equal(evPromo.status, 201);

  // Cannot use event promo on membership or wrong event
  assert.equal(
    (
      await userA.request('POST', '/api/promos/validate', {
        body: { code: 'STAGE5EUR', group_id: g15Deb.id },
      })
    ).status,
    400
  );
  assert.equal(
    (
      await userA.request('POST', `/api/events/${ev2Id}/register`, {
        body: { participant_name: 'Alice Promo', promo_code: 'STAGE5EUR' },
      })
    ).status,
    400
  );

  // Works on targeted event ev1
  const regEv1 = await userA.request('POST', `/api/events/${ev1Id}/register`, {
    body: { participant_name: 'Alice Promo', promo_code: 'STAGE5EUR' },
  });
  assert.equal(regEv1.status, 201);
  assert.equal(regEv1.data.discount_cents, 500);
  assert.equal(regEv1.data.total_cents, 1500);
  assert.equal(regEv1.data.promo_code, 'STAGE5EUR');

  await userA.request('POST', '/api/payments/demo-confirm', {
    body: {
      type: 'event',
      session_id: regEv1.data.sessionId,
      entity_id: regEv1.data.registrations[0].id,
    },
  });

  // Update promo via PUT to add ev2Id, but userA still hit max_uses_per_user = 1!
  const updEvPromo = await tresoriere.request('PUT', `/api/admin/promos/${evPromo.data.promo.id}`, {
    body: { applicable_event_ids_json: [ev1Id, ev2Id] },
  });
  assert.equal(updEvPromo.status, 200);
  assert.deepEqual(updEvPromo.data.promo.applicable_event_ids, [ev1Id, ev2Id]);

  assert.equal(
    (
      await userA.request('POST', `/api/events/${ev2Id}/register`, {
        body: { participant_name: 'Alice Promo', promo_code: 'STAGE5EUR' },
      })
    ).status,
    400
  );

  // userB (who has NOT used it) CAN use STAGE5EUR on ev2
  const regEv2B = await userB.request('POST', `/api/events/${ev2Id}/register`, {
    body: { participant_name: 'Bob Promo', promo_code: 'STAGE5EUR' },
  });
  assert.equal(regEv2B.status, 201);
  assert.equal(regEv2B.data.discount_cents, 500);
  assert.equal(regEv2B.data.total_cents, 2500);

  // 4. Cross-surface per-user limit on shop orders
  const shopPromo = await tresoriere.request('POST', '/api/admin/promos', {
    body: {
      code: 'SHOPONCE',
      kind: 'promo',
      discount_type: 'fixed',
      discount_value: 200,
      max_uses_per_user: 1,
    },
  });
  assert.equal(shopPromo.status, 201);

  const productsRes = await userA.request('GET', '/api/shop/products');
  const bracelet = productsRes.data.products.find((p) => p.slug === 'bracelet-silicone-amp');
  const brVarId = bracelet.variants[0].id;

  const shopOrder1 = await userA.request('POST', '/api/shop/checkout', {
    body: { items: [{ variant_id: brVarId, quantity: 1 }], promo_code: 'SHOPONCE' },
  });
  assert.equal(shopOrder1.status, 201);
  await userA.request('POST', '/api/payments/demo-confirm', {
    body: {
      type: 'order',
      session_id: shopOrder1.data.sessionId,
      entity_id: shopOrder1.data.order.id,
    },
  });

  // Second shop order with SHOPONCE by userA rejected
  const shopOrder2 = await userA.request('POST', '/api/shop/checkout', {
    body: { items: [{ variant_id: brVarId, quantity: 1 }], promo_code: 'SHOPONCE' },
  });
  assert.equal(shopOrder2.status, 400);
});

test('Event group targeting, member feed (/api/planning/sessions?mine=1) & legacy DB migration', async () => {
  const anon = new TestClient();
  const admin = new TestClient();
  await admin.login('theo.caffin@gmail.com');

  const member = new TestClient();
  await member.login('membre@montpellier-parkour.com');
  // Lucas Martin has active membership in 15-debutant and pending_docs minor membership in 10-14-debutant
  const overview = await member.request('GET', '/api/public/overview');
  const g15Deb = overview.data.course_groups.find((g) => g.slug === '15-debutant');
  const g1014Deb = overview.data.course_groups.find((g) => g.slug === '10-14-debutant');
  const g15Av = overview.data.course_groups.find((g) => g.slug === '15-avance');

  // Unauthenticated ?mine=1 must return 401
  assert.equal((await anon.request('GET', '/api/planning/sessions?mine=1')).status, 401);

  // Create targeted events
  const evMatchedRes = await admin.request('POST', '/api/admin/events', {
    body: {
      title: 'Session Spéciale 15+ Débutant',
      event_type: 'evenement_special',
      start_date: '2027-07-01',
      location: 'Antigone',
      target_group_ids_json: [g15Deb.id],
    },
  });
  assert.equal(evMatchedRes.status, 201);
  assert.deepEqual(evMatchedRes.data.event.target_group_ids, [g15Deb.id]);

  const evOtherRes = await admin.request('POST', '/api/admin/events', {
    body: {
      title: 'Session Élite 15+ Avancé',
      event_type: 'evenement_special',
      start_date: '2027-07-02',
      location: 'Palais Universitaire',
      target_group_ids_json: [g15Av.id],
      price_member_cents: 0,
      price_non_member_cents: 0,
    },
  });
  assert.equal(evOtherRes.status, 201);

  const evOpenRes = await admin.request('POST', '/api/admin/events', {
    body: {
      title: 'Jam Ouverte à Tous',
      event_type: 'evenement_special',
      start_date: '2027-07-03',
      location: 'Esplanade',
    },
  });
  assert.equal(evOpenRes.status, 201);

  // Edit event targeting via PUT
  const evUpdRes = await admin.request('PUT', `/api/admin/events/${evOtherRes.data.event.id}`, {
    body: { target_group_ids_json: [g15Av.id] },
  });
  assert.equal(evUpdRes.status, 200);

  // Member feed (?mine=1): sessions filtered to Lucas's + minor's groups; invited_events excludes evOther
  const mineRes1 = await member.request('GET', '/api/planning/sessions?mine=1');
  assert.equal(mineRes1.status, 200);
  const allowedGroupIds = new Set([g15Deb.id, g1014Deb.id]);
  assert.ok(mineRes1.data.sessions.length > 0);
  for (const s of mineRes1.data.sessions) {
    assert.ok(allowedGroupIds.has(s.group_id), `Unexpected session group_id ${s.group_id}`);
  }
  const invitedIds1 = new Set(mineRes1.data.invited_events.map((e) => e.id));
  assert.ok(invitedIds1.has(evMatchedRes.data.event.id));
  assert.ok(invitedIds1.has(evOpenRes.data.event.id));
  assert.ok(!invitedIds1.has(evOtherRes.data.event.id));

  // Once member registers for evOther, it MUST appear in invited_events
  const regOther = await member.request('POST', `/api/events/${evOtherRes.data.event.id}/register`, {
    body: { participant_name: 'Lucas Martin' },
  });
  assert.equal(regOther.status, 201);

  const mineRes2 = await member.request('GET', '/api/planning/sessions?mine=1');
  assert.equal(mineRes2.status, 200);
  const invitedIds2 = new Set(mineRes2.data.invited_events.map((e) => e.id));
  assert.ok(invitedIds2.has(evOtherRes.data.event.id));

  // Legacy DB migration check for new promo_codes, events, orders, and event_registrations columns
  const legacyV4Path = path.join(tmpDir, 'legacy-v4-upgrade.db');
  const legacyV4 = new Database(legacyV4Path);
  legacyV4.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      phone TEXT,
      role TEXT NOT NULL DEFAULT 'membre',
      totp_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      brevo_synced_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL,
      description TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT,
      location TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 30,
      price_member_cents INTEGER NOT NULL DEFAULT 0,
      price_non_member_cents INTEGER NOT NULL DEFAULT 0,
      family_discount_percent INTEGER NOT NULL DEFAULT 0,
      requires_authorization INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      image_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE event_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      minor_id INTEGER,
      participant_name TEXT NOT NULL,
      ticket_code TEXT NOT NULL UNIQUE,
      qr_payload TEXT NOT NULL,
      amount_paid_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending_payment',
      checked_in_at TEXT,
      stripe_session_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      total_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      stripe_fee_cents INTEGER NOT NULL DEFAULT 0,
      final_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_payment',
      pickup_note TEXT,
      stripe_session_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE promo_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      discount_type TEXT NOT NULL,
      discount_value INTEGER NOT NULL,
      max_uses INTEGER,
      current_uses INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      valid_from TEXT,
      expires_at TEXT
    );
  `);
  legacyV4.close();

  const v4Script = `
    import { initDb, closeDb, getDb } from './src/db.js';
    import { seedDatabase } from './src/seed.js';
    initDb();
    seedDatabase();
    const db = getDb();
    const promoCols = db.prepare('PRAGMA table_info(promo_codes)').all().map((c) => c.name);
    const eventCols = db.prepare('PRAGMA table_info(events)').all().map((c) => c.name);
    const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
    const regCols = db.prepare('PRAGMA table_info(event_registrations)').all().map((c) => c.name);
    const siteContentRow = db.prepare("SELECT value FROM app_settings WHERE key = 'site_content'").get();
    console.log(JSON.stringify({ promoCols, eventCols, orderCols, regCols, hasSiteContent: Boolean(siteContentRow) }));
    closeDb();
  `;
  const v4Out = execFileSync(process.execPath, ['--input-type=module', '-e', v4Script], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, DB_PATH: legacyV4Path, UPLOADS_DIR: path.join(tmpDir, 'legacy-v4-uploads') },
    encoding: 'utf8',
  });
  const v4Migrated = JSON.parse(v4Out.trim());
  for (const col of [
    'max_uses_per_user',
    'applicable_group_ids_json',
    'applicable_event_ids_json',
    'applicable_user_ids_json',
    'applicable_age_category',
  ]) {
    assert.ok(v4Migrated.promoCols.includes(col), `Missing promo_codes column ${col}`);
  }
  assert.ok(v4Migrated.eventCols.includes('target_group_ids_json'));
  assert.ok(v4Migrated.orderCols.includes('promo_code'));
  assert.ok(v4Migrated.regCols.includes('promo_code'));
  assert.ok(v4Migrated.regCols.includes('discount_cents'));
  assert.equal(v4Migrated.hasSiteContent, true);
});

test('Age rules, minor emergency/gender fields, membership age guard & admin group override', async () => {
  const { computeAgeFromBirthDate, validateGroupAgeEligibility } = await import(
    '../src/lib/ageRules.js'
  );

  // Unit checks for ageRules
  const today = new Date();
  const makeBirthDate = (yearsAgo, monthOffset = 0) => {
    const d = new Date(today.getFullYear() - yearsAgo, today.getMonth() + monthOffset, today.getDate());
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  assert.equal(computeAgeFromBirthDate(makeBirthDate(12)), 12);
  assert.equal(computeAgeFromBirthDate('invalid-date'), null);
  assert.equal(validateGroupAgeEligibility(makeBirthDate(12), 'all').allowed, true);
  assert.equal(validateGroupAgeEligibility(makeBirthDate(12), '10-14').allowed, true);
  assert.equal(validateGroupAgeEligibility(makeBirthDate(15), '10-14').allowed, false);
  assert.equal(validateGroupAgeEligibility(makeBirthDate(14), '15+').allowed, false);
  assert.equal(validateGroupAgeEligibility(makeBirthDate(15), '15+').allowed, true);

  // Register a fresh parent/member account
  const member = new TestClient();
  const regRes = await member.request('POST', '/api/auth/register', {
    body: {
      email: 'parent.age.test@example.com',
      password: 'Password123!',
      first_name: 'Claire',
      last_name: 'Martin',
    },
  });
  assert.equal(regRes.status, 201);

  // Create minor with gender + emergency contact
  const createMinorRes = await member.request('POST', '/api/minors', {
    body: {
      first_name: 'Léo',
      last_name: 'Martin',
      birth_date: makeBirthDate(12),
      gender: '  HOMME ',
      parent_relationship: '  Mère  ',
      emergency_contact_name: '  Claire Martin  ',
      emergency_contact_phone: '  06 11 22 33 44  ',
      emergency_contact_relationship: '  Grand-mère  ',
    },
  });
  assert.equal(createMinorRes.status, 201);
  const minor = createMinorRes.data.minor;
  assert.equal(minor.gender, 'homme');
  assert.equal(minor.parent_relationship, 'Mère');
  assert.equal(minor.emergency_contact_name, 'Claire Martin');
  assert.equal(minor.emergency_contact_phone, '06 11 22 33 44');
  assert.equal(minor.emergency_contact_relationship, 'Grand-mère');

  // Update minor: invalid gender normalizes to null, emergency contact updated
  const updateMinorRes = await member.request('PUT', `/api/minors/${minor.id}`, {
    body: {
      gender: 'invalide',
      parent_relationship: '  Père ',
      emergency_contact_name: 'Marc Martin',
      emergency_contact_phone: '',
      emergency_contact_relationship: '   ',
    },
  });
  assert.equal(updateMinorRes.status, 200);
  assert.equal(updateMinorRes.data.minor.gender, null);
  assert.equal(updateMinorRes.data.minor.parent_relationship, 'Père');
  assert.equal(updateMinorRes.data.minor.emergency_contact_name, 'Marc Martin');
  assert.equal(updateMinorRes.data.minor.emergency_contact_phone, null);
  assert.equal(updateMinorRes.data.minor.emergency_contact_relationship, null);

  // Restore valid gender + emergency phone for membership fallback check
  const restoreMinorRes = await member.request('PUT', `/api/minors/${minor.id}`, {
    body: {
      gender: 'homme',
      emergency_contact_phone: '0699887766',
      emergency_contact_relationship: 'Oncle',
    },
  });
  assert.equal(restoreMinorRes.status, 200);

  const overview = await member.request('GET', '/api/public/overview');
  const group1014 = overview.data.course_groups.find((g) => g.age_category === '10-14');
  const group15Plus = overview.data.course_groups.find((g) => g.age_category === '15+');
  assert.ok(group1014 && group15Plus);

  // Blocked: 12-year-old minor applying to 15+ group
  const blockedMinorApply = await member.request('POST', '/api/memberships/apply', {
    body: {
      group_id: group15Plus.id,
      minor_id: minor.id,
    },
  });
  assert.equal(blockedMinorApply.status, 400);
  assert.equal(blockedMinorApply.data.code, 'AGE_GROUP_MISMATCH');
  assert.equal(blockedMinorApply.data.expected_age_category, '15+');
  assert.match(blockedMinorApply.data.error, /15\+/);

  // Accepted: 12-year-old minor applying to 10-14 group (inherits emergency contact from minor)
  const okMinorApply = await member.request('POST', '/api/memberships/apply', {
    body: {
      group_id: group1014.id,
      minor_id: minor.id,
    },
  });
  assert.equal(okMinorApply.status, 201);
  assert.equal(okMinorApply.data.membership.parent_relationship, 'Père');
  assert.equal(okMinorApply.data.membership.emergency_contact_name, 'Marc Martin');
  assert.equal(okMinorApply.data.membership.emergency_contact_phone, '0699887766');
  assert.equal(okMinorApply.data.membership.emergency_contact_relationship, 'Oncle');
  assert.equal(okMinorApply.data.membership.minor_gender, 'homme');
  assert.equal(okMinorApply.data.membership.minor_parent_relationship, 'Père');
  assert.equal(okMinorApply.data.membership.minor_emergency_contact_name, 'Marc Martin');
  assert.equal(okMinorApply.data.membership.minor_emergency_contact_phone, '0699887766');
  assert.equal(okMinorApply.data.membership.minor_emergency_contact_relationship, 'Oncle');

  // GET /api/memberships includes minor_gender and minor_emergency_contact_*
  const listRes = await member.request('GET', '/api/memberships');
  assert.equal(listRes.status, 200);
  const fetched = listRes.data.memberships.find((m) => m.id === okMinorApply.data.membership.id);
  assert.ok(fetched);
  assert.equal(fetched.parent_relationship, 'Père');
  assert.equal(fetched.emergency_contact_relationship, 'Oncle');
  assert.equal(fetched.minor_gender, 'homme');
  assert.equal(fetched.minor_parent_relationship, 'Père');
  assert.equal(fetched.minor_emergency_contact_name, 'Marc Martin');
  assert.equal(fetched.minor_emergency_contact_phone, '0699887766');
  assert.equal(fetched.minor_emergency_contact_relationship, 'Oncle');

  // Blocked: 25-year-old adult applying to 10-14 group
  const blockedAdultApply = await member.request('POST', '/api/memberships/apply', {
    body: {
      group_id: group1014.id,
      birth_date: makeBirthDate(25),
      emergency_contact_name: 'Jean Martin',
      emergency_contact_phone: '0600000000',
    },
  });
  assert.equal(blockedAdultApply.status, 400);
  assert.equal(blockedAdultApply.data.code, 'AGE_GROUP_MISMATCH');
  assert.equal(blockedAdultApply.data.expected_age_category, '10-14');

  // Member cannot call PUT /api/admin/dossiers/:id/group
  const forbiddenGroupChange = await member.request(
    'PUT',
    `/api/admin/dossiers/${okMinorApply.data.membership.id}/group`,
    { body: { group_id: group15Plus.id } }
  );
  assert.equal(forbiddenGroupChange.status, 403);

  // Create/login an admin account directly in DB to test admin group override
  const adminClient = new TestClient();
  await adminClient.request('POST', '/api/auth/register', {
    body: {
      email: 'admin.override.test@example.com',
      password: 'Password123!',
      first_name: 'Admin',
      last_name: 'Override',
    },
  });
  getDb()
    .prepare("UPDATE users SET role = 'secretaire' WHERE email = ?")
    .run('admin.override.test@example.com');

  // Admin can move 12-year-old minor's dossier into 15+ group without age restriction
  const overrideRes = await adminClient.request(
    'PUT',
    `/api/admin/dossiers/${okMinorApply.data.membership.id}/group`,
    { body: { group_id: group15Plus.id } }
  );
  assert.equal(overrideRes.status, 200);
  assert.equal(overrideRes.data.dossier.group_id, group15Plus.id);
  assert.equal(overrideRes.data.dossier.group_slug, group15Plus.slug);

  // 404 when group or dossier does not exist
  const missingGroup = await adminClient.request(
    'PUT',
    `/api/admin/dossiers/${okMinorApply.data.membership.id}/group`,
    { body: { group_id: 999999 } }
  );
  assert.equal(missingGroup.status, 404);

  const missingDossier = await adminClient.request('PUT', '/api/admin/dossiers/999999/group', {
    body: { group_id: group15Plus.id },
  });
  assert.equal(missingDossier.status, 404);
});

test('Real-time SSE stream broadcasts topic updates on API mutations', async () => {
  const { addRealtimeClient, resolveTopicsFromUrl } = await import('../src/lib/realtime.js');
  assert.deepEqual(resolveTopicsFromUrl('/api/spots'), ['spots']);
  assert.deepEqual(resolveTopicsFromUrl('/api/events/1/checkin'), ['events', 'event_registrations']);
  assert.deepEqual(resolveTopicsFromUrl('/api/auth/login'), []);

  const chunks = [];
  let closeCb = null;
  const mockReq = {
    user: null,
    on: (ev, cb) => {
      if (ev === 'close') closeCb = cb;
    },
  };
  const mockRes = {
    writeHead: () => {},
    write: (chunk) => {
      chunks.push(String(chunk));
      return true;
    },
  };

  addRealtimeClient(mockReq, mockRes);
  assert.ok(chunks.some((c) => c.includes('"topic":"connected"')));

  const admin = new TestClient();
  await admin.login('coach@montpellier-parkour.com');
  const spotRes = await admin.request('POST', '/api/spots', {
    body: {
      name: 'Spot Temps Réel SSE',
      category: 'spots',
      lat: 43.61,
      lng: 3.87,
      activities: 'Parkour',
      description: 'Test SSE',
    },
  });
  assert.equal(spotRes.status, 201);
  assert.ok(chunks.some((c) => c.includes('"topic":"spots"')));

  if (closeCb) closeCb();
});

test('Multi-role RBAC & encadrant emergency contact read access on members', async () => {
  const admin = new TestClient();
  await admin.login('theo.caffin@gmail.com', 'Parkour2026!');

  const coach = new TestClient();
  await coach.login('coach@montpellier-parkour.com');

  // Encadrant can read members list (including minors & emergency contacts) but cannot export finance or change roles
  const coachMembers = await coach.request('GET', '/api/admin/members');
  assert.equal(coachMembers.status, 200);
  assert.ok(Array.isArray(coachMembers.data.members));
  assert.equal((await coach.request('GET', '/api/admin/finance/export')).status, 403);

  // Assign multi-role ['president', 'encadrant'] to a fresh member
  const multi = new TestClient();
  await multi.request('POST', '/api/auth/register', {
    body: {
      email: 'multi.role.test@example.com',
      password: 'Password123!',
      first_name: 'Multi',
      last_name: 'Role',
    },
  });
  const targetUser = getDb()
    .prepare('SELECT id FROM users WHERE email = ?')
    .get('multi.role.test@example.com');

  const roleRes = await admin.request('PUT', `/api/admin/members/${targetUser.id}/role`, {
    body: { roles: ['president', 'encadrant'] },
  });
  assert.equal(roleRes.status, 200);
  assert.deepEqual(roleRes.data.member.roles, ['president', 'encadrant']);

  // Re-login after token_version bump and verify union of president + encadrant permissions
  await multi.login('multi.role.test@example.com', 'Password123!');
  assert.equal((await multi.request('GET', '/api/admin/dossiers')).status, 200);
  assert.equal((await multi.request('GET', '/api/admin/members')).status, 200);
  assert.equal((await multi.request('GET', '/api/admin/finance/export')).status, 200);
  // Still cannot change roles (administrateur-only)
  assert.equal(
    (await multi.request('PUT', `/api/admin/members/${targetUser.id}/role`, { body: { roles: ['membre'] } })).status,
    403
  );
});

test('Adhesion fixes: required docs without droit_image/conditional medical, hold capture promo usage, payment_intent.canceled, minor <18, RGPD health purge, season filter, manual duplicate & apply email', async () => {
  const db = getDb();
  const admin = new TestClient();
  await admin.login('theo.caffin@gmail.com', 'Parkour2026!');

  const member = new TestClient();
  await member.request('POST', '/api/auth/register', {
    body: {
      email: 'fixes.member@example.com',
      password: 'Password123!',
      first_name: 'Fixes',
      last_name: 'Tester',
    },
  });
  await member.login('fixes.member@example.com', 'Password123!');

  // 1. Minors < 18 validation
  const adultMinor = await member.request('POST', '/api/minors', {
    body: { first_name: 'Adulte', last_name: 'Test', birth_date: '1995-01-01' },
  });
  assert.equal(adultMinor.status, 400);

  const validMinor = await member.request('POST', '/api/minors', {
    body: { first_name: 'Jeune', last_name: 'Test', birth_date: '2014-05-10' },
  });
  assert.equal(validMinor.status, 201);
  const minorId = validMinor.data.minor.id;

  const updateAdult = await member.request('PUT', `/api/minors/${minorId}`, {
    body: { birth_date: '1990-01-01' },
  });
  assert.equal(updateAdult.status, 400);

  // 2. Promo with max_uses=1 + hold capture increments current_uses
  const promoRes = await admin.request('POST', '/api/admin/promos', {
    body: {
      code: 'HOLDONCE10',
      kind: 'promo',
      discount_type: 'fixed',
      discount_value: 1000,
      max_uses: 1,
    },
  });
  assert.equal(promoRes.status, 201);

  const g1014 = db.prepare("SELECT * FROM course_groups WHERE age_category = '10-14' LIMIT 1").get();

  // Apply with minor + negative health questionnaire + Pass'Sport (triggers hold) + HOLDONCE10
  const applyRes = await member.request('POST', '/api/memberships/apply', {
    body: {
      group_id: g1014.id,
      minor_id: minorId,
      season: '2027-2028',
      pass_sport_code: 'PASSSPORT50',
      promo_code: 'HOLDONCE10',
      is_adult_practitioner: false,
      health_questionnaire: { q1: 'non', q2: 'non' },
    },
  });
  assert.equal(applyRes.status, 201);
  const mId = applyRes.data.membership.id;

  // No confirmation email before payment
  const prePayEmail = db
    .prepare("SELECT * FROM email_logs WHERE recipient = ? AND template_code = 'membership_application' ORDER BY id DESC LIMIT 1")
    .get('fixes.member@example.com');
  assert.equal(prePayEmail, undefined);

  // Checkout -> authorized hold -> confirmation email logged
  const checkoutRes = await member.request('POST', `/api/memberships/${mId}/checkout`);
  assert.equal(checkoutRes.status, 200);
  await member.request('POST', '/api/payments/demo-confirm', {
    body: { type: 'membership', session_id: checkoutRes.data.sessionId, entity_id: mId },
  });

  const applyEmail = db
    .prepare("SELECT * FROM email_logs WHERE recipient = ? AND template_code = 'membership_application' ORDER BY id DESC LIMIT 1")
    .get('fixes.member@example.com');
  assert.ok(applyEmail);
  assert.equal(applyEmail.status, 'dry_run');

  // Upload reglement, rc, photo (NO droit_image, NO medical since minor + all 'non')
  const uploadDoc = async (docType, filename) => {
    const fd = new FormData();
    fd.append('membership_id', String(mId));
    fd.append('doc_type', docType);
    fd.append('file', new Blob([Buffer.from('%PDF-1.4 test')], { type: 'application/pdf' }), filename);
    const r = await member.request('POST', '/api/documents/upload', { formData: fd });
    assert.equal(r.status, 201);
    return r.data.document.id;
  };
  const regId = await uploadDoc('reglement', 'reg.pdf');
  const rcId = await uploadDoc('rc', 'rc.pdf');
  const photoId = await uploadDoc('photo', 'photo.pdf');

  // Check documents/:id/file works without mime_type and opens inline in a new tab
  const fileRes = await member.request('GET', `/api/documents/${regId}/file`);
  assert.equal(fileRes.status, 200);
  assert.match(fileRes.headers['content-disposition'] || '', /^inline;/);
  assert.equal(fileRes.headers['content-security-policy'], "default-src 'self'; object-src 'self'");

  // Count dossier_review emails before approving individual docs
  const countReviewEmails = () =>
    db
      .prepare("SELECT COUNT(*) AS cnt FROM email_logs WHERE recipient = ? AND template_code = 'dossier_review'")
      .get('fixes.member@example.com').cnt;

  const beforeEmails = countReviewEmails();

  // Approve reglement -> still pending_docs, should NOT spam email
  const rev1 = await admin.request('PUT', `/api/admin/dossiers/${mId}/review`, {
    body: { document_id: regId, status: 'approved' },
  });
  assert.equal(rev1.status, 200);
  assert.equal(rev1.data.dossier.status, 'pending_docs');
  assert.equal(countReviewEmails(), beforeEmails);

  // Member cannot replace a pending document before admin rejects it
  const blockedReplaceFd = new FormData();
  blockedReplaceFd.append('membership_id', String(mId));
  blockedReplaceFd.append('doc_type', 'rc');
  blockedReplaceFd.append('file', new Blob([Buffer.from('%PDF-1.4 blocked')], { type: 'application/pdf' }), 'rc2.pdf');
  const blockedReplaceRes = await member.request('POST', '/api/documents/upload', { formData: blockedReplaceFd });
  assert.equal(blockedReplaceRes.status, 403);

  // Reject rc -> sends email naming doc_type 'rc'
  const revReject = await admin.request('PUT', `/api/admin/dossiers/${mId}/review`, {
    body: { document_id: rcId, status: 'rejected', review_note: 'Illisible' },
  });
  assert.equal(revReject.status, 200);
  assert.equal(countReviewEmails(), beforeEmails + 1);
  const rejectEmail = db
    .prepare("SELECT * FROM email_logs WHERE recipient = ? AND template_code = 'dossier_review' ORDER BY id DESC LIMIT 1")
    .get('fixes.member@example.com');
  assert.ok(rejectEmail.subject.includes('rc'));

  // Member CAN replace a rejected document
  const allowedReplaceId = await uploadDoc('rc', 'rc-fixed.pdf');
  assert.equal(allowedReplaceId, rcId);

  // Approve rc and photo -> all required docs approved -> status becomes 'active' (NOT 'pending_payment' since hold is authorized!) and sends 1 validation email
  await admin.request('PUT', `/api/admin/dossiers/${mId}/review`, {
    body: { document_id: rcId, status: 'approved' },
  });
  const revFinal = await admin.request('PUT', `/api/admin/dossiers/${mId}/review`, {
    body: { document_id: photoId, status: 'approved' },
  });
  assert.equal(revFinal.status, 200);
  assert.equal(revFinal.data.dossier.status, 'active');
  assert.equal(countReviewEmails(), beforeEmails + 2);

  // Card PDF must NOT be available while hold is only authorized (not captured)
  const cardBeforeCapture = await member.request('GET', `/api/memberships/${mId}/card`);
  assert.equal(cardBeforeCapture.status, 409);

  // Capture hold -> increments HOLDONCE10 current_uses to 1 & sends deferred confirmation with PDF card
  const capRes = await admin.request('POST', `/api/admin/memberships/${mId}/capture`, {
    body: { action: 'capture_reduced' },
  });
  assert.equal(capRes.status, 200);
  const promoRow = db.prepare("SELECT current_uses FROM promo_codes WHERE code = 'HOLDONCE10'").get();
  assert.equal(promoRow.current_uses, 1);

  const cardEmail = db
    .prepare("SELECT * FROM email_logs WHERE recipient = ? AND template_code = 'membership_confirmed_with_card'")
    .get('fixes.member@example.com');
  assert.ok(cardEmail);

  const cardAfterCapture = await member.request('GET', `/api/memberships/${mId}/card`);
  assert.equal(cardAfterCapture.status, 200);
  assert.ok(String(cardAfterCapture.headers['content-type']).includes('application/pdf'));
  assert.equal(cardAfterCapture.bodyBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  // 3. GET /api/admin/dossiers?season=...
  const actualSeason = applyRes.data.membership.season;
  const seasonDossiers = await admin.request('GET', `/api/admin/dossiers?season=${encodeURIComponent(actualSeason)}`);
  assert.equal(seasonDossiers.status, 200);
  assert.ok(seasonDossiers.data.dossiers.some((d) => d.id === mId));
  assert.ok(seasonDossiers.data.dossiers.every((d) => d.season === actualSeason));
  const emptySeasonDossiers = await admin.request('GET', '/api/admin/dossiers?season=1999-2000');
  assert.equal(emptySeasonDossiers.status, 200);
  assert.equal(emptySeasonDossiers.data.dossiers.length, 0);

  // 4. POST /api/admin/memberships/manual duplicate check (409)
  const memberRow = db.prepare("SELECT id FROM users WHERE email = 'fixes.member@example.com'").get();
  const dupManual = await admin.request('POST', '/api/admin/memberships/manual', {
    body: { user_id: memberRow.id, group_id: g1014.id, minor_id: minorId, season: actualSeason },
  });
  assert.equal(dupManual.status, 409);

  // 5. RGPD purge clears health_questionnaire_json for purged memberships of that season
  const purgeSeason = await admin.request('POST', '/api/admin/rgpd/purge', {
    body: { season: actualSeason },
  });
  assert.equal(purgeSeason.status, 200);
  assert.ok(purgeSeason.data.purgedHealthCount >= 1);
  const mAfterPurge = db.prepare('SELECT health_questionnaire_json FROM memberships WHERE id = ?').get(mId);
  assert.equal(mAfterPurge.health_questionnaire_json, null);

  // 6. payment_intent.canceled webhook updates authorized hold to expired
  db.prepare("UPDATE memberships SET capture_status = 'authorized', stripe_payment_intent_id = 'pi_test_cancel_1' WHERE id = ?").run(mId);
  const cancelWebhook = await admin.request('POST', '/api/webhooks/stripe', {
    body: {
      id: 'evt_cancel_1',
      type: 'payment_intent.canceled',
      data: { object: { id: 'pi_test_cancel_1' } },
    },
  });
  assert.equal(cancelWebhook.status, 200);
  const mAfterCancel = db.prepare('SELECT capture_status FROM memberships WHERE id = ?').get(mId);
  assert.equal(mAfterCancel.capture_status, 'expired');

  // 7. Adult registration photo sets default user avatar_url automatically
  const g15 = db.prepare("SELECT id FROM course_groups WHERE age_category = '15+' LIMIT 1").get();
  const adultApply = await member.request('POST', '/api/memberships/apply', {
    body: {
      group_id: g15.id,
      is_adult_practitioner: true,
      birth_date: '1998-04-10',
      image_rights_accepted: true,
    },
  });
  assert.equal(adultApply.status, 201);
  const { default: sharp } = await import('sharp');
  const avatarPng = await sharp({
    create: { width: 40, height: 40, channels: 3, background: { r: 2, g: 132, b: 199 } },
  })
    .png()
    .toBuffer();
  const fdAvatar = new FormData();
  fdAvatar.append('membership_id', String(adultApply.data.membership.id));
  fdAvatar.append('doc_type', 'photo');
  fdAvatar.append('file', new Blob([avatarPng], { type: 'image/png' }), 'id-photo.png');
  const upAvatar = await member.request('POST', '/api/documents/upload', { formData: fdAvatar });
  assert.equal(upAvatar.status, 201);
  const userWithAvatar = db
    .prepare("SELECT avatar_url FROM users WHERE email = 'fixes.member@example.com'")
    .get();
  assert.ok(userWithAvatar.avatar_url && userWithAvatar.avatar_url.startsWith('/api/public/avatars/'));

  // 8. Admin member export (RBAC, preview count, filters, presets, UTF-8 BOM CSV)
  assert.equal((await member.request('GET', '/api/admin/members/export')).status, 403);
  const expPreview = await admin.request(
    'GET',
    `/api/admin/members/export?preview=1&season=${encodeURIComponent(actualSeason)}&group_id=${g1014.id}&status=active`
  );
  assert.equal(expPreview.status, 200);
  assert.ok(expPreview.data.count >= 1);

  const expCsv = await admin.request(
    'GET',
    `/api/admin/members/export?season=${encodeURIComponent(actualSeason)}&group_id=${g1014.id}&status=active&preset=fpk&sort=name`
  );
  assert.equal(expCsv.status, 200);
  assert.ok(String(expCsv.headers['content-type']).includes('text/csv'));
  assert.ok(expCsv.bodyBuffer.toString('utf8').startsWith('\uFEFF"Nom";"Prénom"'));
});

test('Regression: legacy users.gender CHECK migration, memberships.review_note, group delete, inactive shop & checkin PATCH', async () => {
  // 1. Verify legacy DB with CHECK(gender IN ('M','F','Autre')) is migrated cleanly in an isolated process
  const legacyTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amp-legacy-gender-'));
  const legacyDbPath = path.join(legacyTmpDir, 'legacy.db');
  const legacyDb = new Database(legacyDbPath);
  legacyDb.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      phone TEXT,
      birth_date TEXT,
      gender TEXT CHECK(gender IN ('M','F','Autre') OR gender IS NULL),
      role TEXT NOT NULL DEFAULT 'membre' CHECK(role IN ('administrateur','president','tresorier','secretaire','encadrant','membre')),
      roles_json TEXT NOT NULL DEFAULT '["membre"]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  legacyDb.close();

  try {
    const out = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { initDb, closeDb } from './src/db.js';
         const db = initDb(${JSON.stringify(legacyDbPath)});
         const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()?.sql || '';
         closeDb();
         if (sql.includes("CHECK(gender IN ('M','F','Autre')")) process.exit(1);
         console.log('MIGRATED_OK');`,
      ],
      {
        cwd: path.resolve(process.cwd()),
        env: { ...process.env, DB_PATH: legacyDbPath, UPLOADS_DIR: path.join(legacyTmpDir, 'uploads') },
        encoding: 'utf8',
      }
    );
    assert.match(out, /MIGRATED_OK/);
  } finally {
    fs.rmSync(legacyTmpDir, { recursive: true, force: true });
  }

  // 2. Full app tests for profile gender, memberships.review_note, group delete, shop?all=1 & checkin PATCH
  const db = getDb();

  const admin = new TestClient();
  const adminLogin = await admin.login('theo.caffin@gmail.com');
  assert.equal(adminLogin.status, 200);

  const member = new TestClient();
  const reg = await member.request('POST', '/api/auth/register', {
    body: {
      email: 'reg.audit@example.com',
      password: 'Password123!',
      first_name: 'Audit',
      last_name: 'User',
    },
  });
  assert.equal(reg.status, 201);
  const userId = reg.data.user.id;

  // Profile gender update
  const profRes = await member.request('PUT', '/api/auth/profile', {
    body: {
      first_name: 'Audit',
      last_name: 'User',
      gender: 'homme',
    },
  });
  assert.equal(profRes.status, 200);
  assert.equal(profRes.data.user.gender, 'homme');

  // Create group, assign to user, then delete group (should null assigned_group_id and succeed)
  const grpRes = await admin.request('POST', '/api/admin/course-groups', {
    body: {
      name: 'Groupe Temporaire Audit',
      age_category: '15+',
      level: 'tous',
      annual_price_cents: 15000,
      schedule_json: [{ day: 'Mercredi', start: '18:00', end: '19:30', location: 'Antigone' }],
    },
  });
  assert.equal(grpRes.status, 201);
  const tmpGroupId = grpRes.data.course_group.id;
  db.prepare('UPDATE users SET assigned_group_id = ? WHERE id = ?').run(tmpGroupId, userId);

  const delGrpRes = await admin.request('DELETE', `/api/admin/course-groups/${tmpGroupId}`);
  assert.equal(delGrpRes.status, 200);
  assert.equal(db.prepare('SELECT assigned_group_id FROM users WHERE id = ?').get(userId).assigned_group_id, null);

  // Memberships review_note on delete & bulk change_group: null
  const mainGrp = db.prepare("SELECT id FROM course_groups WHERE age_category = '15+' LIMIT 1").get();
  const apply1 = await member.request('POST', '/api/memberships/apply', {
    body: {
      group_id: mainGrp.id,
      is_adult_practitioner: true,
      birth_date: '1995-05-05',
      image_rights_accepted: true,
    },
  });
  assert.equal(apply1.status, 201);
  const mId1 = apply1.data.membership.id;

  const delMemRes = await admin.request('DELETE', `/api/admin/members/${userId}/memberships/${mId1}`);
  assert.equal(delMemRes.status, 200);
  assert.equal(db.prepare('SELECT status, review_note FROM memberships WHERE id = ?').get(mId1).status, 'rejected');

  const bulkRes = await admin.request('POST', '/api/admin/members/bulk', {
    body: {
      user_ids: [userId],
      action: 'change_group',
      group_id: null,
    },
  });
  assert.equal(bulkRes.status, 200);

  // Inactive shop product hidden publicly, visible with ?all=1 for staff
  const prod = db.prepare('SELECT id FROM products LIMIT 1').get();
  db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(prod.id);
  const pubProds = await member.request('GET', '/api/shop/products');
  assert.equal(pubProds.status, 200);
  assert.ok(!pubProds.data.products.some((p) => p.id === prod.id));

  const staffProds = await admin.request('GET', '/api/shop/products?all=1');
  assert.equal(staffProds.status, 200);
  assert.ok(staffProds.data.products.some((p) => p.id === prod.id));

  // Event registration & PATCH checkin
  const evRes = await admin.request('POST', '/api/admin/events', {
    body: {
      title: 'Stage Test Patch Checkin',
      event_type: 'stage',
      start_date: '2027-07-01',
      location: 'Antigone',
      price_member_cents: 0,
      price_non_member_cents: 0,
    },
  });
  assert.equal(evRes.status, 201);
  const evId = evRes.data.event.id;

  const regEv = await member.request('POST', `/api/events/${evId}/register`, {
    body: { participant_name: 'Audit User' },
  });
  assert.equal(regEv.status, 201);
  const regId = regEv.data.registrations[0].id;

  const patchIn = await admin.request('PATCH', `/api/events/${evId}/registrations/${regId}/checkin`, {
    body: { checked_in: true },
  });
  assert.equal(patchIn.status, 200);
  assert.ok(patchIn.data.registration.checked_in_at);
});
