import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

let dbInstance = null;

const TABLE_COLUMN_MIGRATIONS = {
  users: [
    {
      name: 'roles_json',
      sql: `ALTER TABLE users ADD COLUMN roles_json TEXT NOT NULL DEFAULT '["membre"]'`,
    },
    {
      name: 'assigned_group_id',
      sql: 'ALTER TABLE users ADD COLUMN assigned_group_id INTEGER REFERENCES course_groups(id)',
    },
    {
      name: 'is_group_admin',
      sql: 'ALTER TABLE users ADD COLUMN is_group_admin INTEGER NOT NULL DEFAULT 0',
    },
    {
      name: 'avatar_url',
      sql: 'ALTER TABLE users ADD COLUMN avatar_url TEXT',
    },
    {
      name: 'team_title',
      sql: 'ALTER TABLE users ADD COLUMN team_title TEXT',
    },
    {
      name: 'team_pole',
      sql: 'ALTER TABLE users ADD COLUMN team_pole TEXT',
    },
    {
      name: 'team_bio',
      sql: 'ALTER TABLE users ADD COLUMN team_bio TEXT',
    },
    {
      name: 'parkour_since',
      sql: 'ALTER TABLE users ADD COLUMN parkour_since TEXT',
    },
    {
      name: 'show_in_team',
      sql: 'ALTER TABLE users ADD COLUMN show_in_team INTEGER NOT NULL DEFAULT 1',
    },
    {
      name: 'gender',
      sql: 'ALTER TABLE users ADD COLUMN gender TEXT',
    },
    {
      name: 'birth_date',
      sql: 'ALTER TABLE users ADD COLUMN birth_date TEXT',
    },
    {
      name: 'totp_pending_secret',
      sql: 'ALTER TABLE users ADD COLUMN totp_pending_secret TEXT',
    },
    {
      name: 'totp_last_step',
      sql: 'ALTER TABLE users ADD COLUMN totp_last_step INTEGER',
    },
    {
      name: 'token_version',
      sql: 'ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0',
    },
    {
      name: 'email_verified',
      sql: 'ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0',
    },
    {
      name: 'email_verification_token',
      sql: 'ALTER TABLE users ADD COLUMN email_verification_token TEXT',
    },
    {
      name: 'email_verification_sent_at',
      sql: 'ALTER TABLE users ADD COLUMN email_verification_sent_at TEXT',
    },
    {
      name: 'password_reset_token',
      sql: 'ALTER TABLE users ADD COLUMN password_reset_token TEXT',
    },
    {
      name: 'password_reset_expires_at',
      sql: 'ALTER TABLE users ADD COLUMN password_reset_expires_at TEXT',
    },
    { name: 'sync_id', sql: 'ALTER TABLE users ADD COLUMN sync_id TEXT' },
    { name: 'updated_at', sql: 'ALTER TABLE users ADD COLUMN updated_at TEXT' },
    { name: 'deleted_at', sql: 'ALTER TABLE users ADD COLUMN deleted_at TEXT' },
  ],
  minors: [
    {
      name: 'gender',
      sql: 'ALTER TABLE minors ADD COLUMN gender TEXT',
    },
    {
      name: 'parent_relationship',
      sql: 'ALTER TABLE minors ADD COLUMN parent_relationship TEXT',
    },
    {
      name: 'emergency_contact_name',
      sql: 'ALTER TABLE minors ADD COLUMN emergency_contact_name TEXT',
    },
    {
      name: 'emergency_contact_phone',
      sql: 'ALTER TABLE minors ADD COLUMN emergency_contact_phone TEXT',
    },
    {
      name: 'emergency_contact_relationship',
      sql: 'ALTER TABLE minors ADD COLUMN emergency_contact_relationship TEXT',
    },
    { name: 'sync_id', sql: 'ALTER TABLE minors ADD COLUMN sync_id TEXT' },
    { name: 'updated_at', sql: 'ALTER TABLE minors ADD COLUMN updated_at TEXT' },
    { name: 'deleted_at', sql: 'ALTER TABLE minors ADD COLUMN deleted_at TEXT' },
  ],
  course_groups: [
    { name: 'sync_id', sql: 'ALTER TABLE course_groups ADD COLUMN sync_id TEXT' },
    { name: 'updated_at', sql: 'ALTER TABLE course_groups ADD COLUMN updated_at TEXT' },
    { name: 'deleted_at', sql: 'ALTER TABLE course_groups ADD COLUMN deleted_at TEXT' },
  ],
  planning_sessions: [
    { name: 'sync_id', sql: 'ALTER TABLE planning_sessions ADD COLUMN sync_id TEXT' },
    { name: 'updated_at', sql: 'ALTER TABLE planning_sessions ADD COLUMN updated_at TEXT' },
    { name: 'deleted_at', sql: 'ALTER TABLE planning_sessions ADD COLUMN deleted_at TEXT' },
  ],
  attendance: [
    { name: 'sync_id', sql: 'ALTER TABLE attendance ADD COLUMN sync_id TEXT' },
    { name: 'updated_at', sql: 'ALTER TABLE attendance ADD COLUMN updated_at TEXT' },
    { name: 'deleted_at', sql: 'ALTER TABLE attendance ADD COLUMN deleted_at TEXT' },
  ],
  memberships: [
    {
      name: 'image_rights_accepted',
      sql: 'ALTER TABLE memberships ADD COLUMN image_rights_accepted INTEGER NOT NULL DEFAULT 1',
    },
    {
      name: 'is_adult_practitioner',
      sql: 'ALTER TABLE memberships ADD COLUMN is_adult_practitioner INTEGER NOT NULL DEFAULT 0',
    },
    {
      name: 'birth_date',
      sql: 'ALTER TABLE memberships ADD COLUMN birth_date TEXT',
    },
    {
      name: 'health_questionnaire_json',
      sql: 'ALTER TABLE memberships ADD COLUMN health_questionnaire_json TEXT',
    },
    {
      name: 'stripe_payment_intent_id',
      sql: 'ALTER TABLE memberships ADD COLUMN stripe_payment_intent_id TEXT',
    },
    {
      name: 'hold_amount_cents',
      sql: 'ALTER TABLE memberships ADD COLUMN hold_amount_cents INTEGER NOT NULL DEFAULT 0',
    },
    {
      name: 'hold_expires_at',
      sql: 'ALTER TABLE memberships ADD COLUMN hold_expires_at TEXT',
    },
    {
      name: 'capture_status',
      sql: "ALTER TABLE memberships ADD COLUMN capture_status TEXT NOT NULL DEFAULT 'none'",
    },
    {
      name: 'include_tshirt',
      sql: 'ALTER TABLE memberships ADD COLUMN include_tshirt INTEGER NOT NULL DEFAULT 0',
    },
    {
      name: 'tshirt_size',
      sql: 'ALTER TABLE memberships ADD COLUMN tshirt_size TEXT',
    },
    {
      name: 'confirmation_card_sent_at',
      sql: 'ALTER TABLE memberships ADD COLUMN confirmation_card_sent_at TEXT',
    },
    {
      name: 'selected_options_json',
      sql: 'ALTER TABLE memberships ADD COLUMN selected_options_json TEXT',
    },
    {
      name: 'campaign_id',
      sql: 'ALTER TABLE memberships ADD COLUMN campaign_id INTEGER REFERENCES membership_campaigns(id)',
    },
    {
      name: 'gender',
      sql: 'ALTER TABLE memberships ADD COLUMN gender TEXT',
    },
    {
      name: 'emergency_contact_name',
      sql: 'ALTER TABLE memberships ADD COLUMN emergency_contact_name TEXT',
    },
    {
      name: 'emergency_contact_phone',
      sql: 'ALTER TABLE memberships ADD COLUMN emergency_contact_phone TEXT',
    },
    {
      name: 'parent_relationship',
      sql: 'ALTER TABLE memberships ADD COLUMN parent_relationship TEXT',
    },
    {
      name: 'emergency_contact_relationship',
      sql: 'ALTER TABLE memberships ADD COLUMN emergency_contact_relationship TEXT',
    },
    {
      name: 'review_note',
      sql: 'ALTER TABLE memberships ADD COLUMN review_note TEXT',
    },
  ],
  promo_codes: [
    {
      name: 'valid_from',
      sql: 'ALTER TABLE promo_codes ADD COLUMN valid_from TEXT',
    },
    {
      name: 'max_uses_per_user',
      sql: 'ALTER TABLE promo_codes ADD COLUMN max_uses_per_user INTEGER',
    },
    {
      name: 'applicable_group_ids_json',
      sql: 'ALTER TABLE promo_codes ADD COLUMN applicable_group_ids_json TEXT',
    },
    {
      name: 'applicable_event_ids_json',
      sql: 'ALTER TABLE promo_codes ADD COLUMN applicable_event_ids_json TEXT',
    },
    {
      name: 'applicable_product_ids_json',
      sql: 'ALTER TABLE promo_codes ADD COLUMN applicable_product_ids_json TEXT',
    },
    {
      name: 'applicable_surfaces_json',
      sql: 'ALTER TABLE promo_codes ADD COLUMN applicable_surfaces_json TEXT',
    },
    {
      name: 'applicable_user_ids_json',
      sql: 'ALTER TABLE promo_codes ADD COLUMN applicable_user_ids_json TEXT',
    },
    {
      name: 'applicable_age_category',
      sql: 'ALTER TABLE promo_codes ADD COLUMN applicable_age_category TEXT',
    },
  ],
  events: [
    {
      name: 'series_id',
      sql: 'ALTER TABLE events ADD COLUMN series_id TEXT',
    },
    { name: 'sync_id', sql: 'ALTER TABLE events ADD COLUMN sync_id TEXT' },
    { name: 'updated_at', sql: 'ALTER TABLE events ADD COLUMN updated_at TEXT' },
    { name: 'deleted_at', sql: 'ALTER TABLE events ADD COLUMN deleted_at TEXT' },
    {
      name: 'image_url',
      sql: 'ALTER TABLE events ADD COLUMN image_url TEXT',
    },
    {
      name: 'target_group_ids_json',
      sql: 'ALTER TABLE events ADD COLUMN target_group_ids_json TEXT',
    },
    {
      name: 'start_time',
      sql: 'ALTER TABLE events ADD COLUMN start_time TEXT',
    },
    {
      name: 'end_time',
      sql: 'ALTER TABLE events ADD COLUMN end_time TEXT',
    },
    {
      name: 'location_type',
      sql: "ALTER TABLE events ADD COLUMN location_type TEXT NOT NULL DEFAULT 'outdoor'",
    },
    {
      name: 'is_public',
      sql: 'ALTER TABLE events ADD COLUMN is_public INTEGER NOT NULL DEFAULT 1',
    },
    {
      name: 'registration_mode',
      sql: "ALTER TABLE events ADD COLUMN registration_mode TEXT NOT NULL DEFAULT 'ticket'",
    },
    {
      name: 'enable_attendance',
      sql: 'ALTER TABLE events ADD COLUMN enable_attendance INTEGER NOT NULL DEFAULT 0',
    },
    {
      name: 'group_id',
      sql: 'ALTER TABLE events ADD COLUMN group_id INTEGER REFERENCES course_groups(id)',
    },
    {
      name: 'linked_session_id',
      sql: 'ALTER TABLE events ADD COLUMN linked_session_id INTEGER',
    },
  ],
  orders: [
    {
      name: 'promo_code',
      sql: 'ALTER TABLE orders ADD COLUMN promo_code TEXT',
    },
  ],
  products: [
    {
      name: 'gallery_json',
      sql: 'ALTER TABLE products ADD COLUMN gallery_json TEXT',
    },
  ],
  event_registrations: [
    {
      name: 'promo_code',
      sql: 'ALTER TABLE event_registrations ADD COLUMN promo_code TEXT',
    },
    {
      name: 'discount_cents',
      sql: 'ALTER TABLE event_registrations ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0',
    },
  ],
};

/**
 * Ensure new V3 columns exist when upgrading an existing SQLite database.
 */
function ensureSchemaMigrations(db) {
  for (const [tableName, migrations] of Object.entries(TABLE_COLUMN_MIGRATIONS)) {
    const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
    const existing = new Set(columns.map((col) => col.name));

    for (const migration of migrations) {
      if (!existing.has(migration.name)) {
        db.exec(migration.sql);
      }
    }
  }

  // Interactive Map Spots & Voyages table + initial seed from KMZ data
  db.exec(`
    CREATE TABLE IF NOT EXISTS trash_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      title TEXT NOT NULL,
      action_type TEXT NOT NULL DEFAULT 'delete',
      snapshot_json TEXT NOT NULL,
      deleted_by INTEGER,
      deleted_by_name TEXT,
      deleted_at TEXT NOT NULL DEFAULT (datetime('now')),
      restored_at TEXT,
      restored_by INTEGER
    );

    CREATE TABLE IF NOT EXISTS map_spots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL DEFAULT 'spots' CHECK(category IN ('spots','voyages')),
      name TEXT NOT NULL,
      description TEXT,
      activities TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('approved','pending','rejected')),
      submitted_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT,
      image_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT
    );
  `);

  const spotCols = new Set(db.prepare('PRAGMA table_info(map_spots)').all().map((c) => c.name));
  if (!spotCols.has('image_url')) {
    db.exec('ALTER TABLE map_spots ADD COLUMN image_url TEXT');
  }

  const spotsCountRow = db.prepare('SELECT COUNT(*) AS c FROM map_spots').get();
  if ((spotsCountRow?.c || 0) === 0) {
    try {
      const seedPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'data/mapPoints.json');
      if (fs.existsSync(seedPath)) {
        const rawSeed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
        const insertSpot = db.prepare(
          `INSERT INTO map_spots (category, name, description, activities, lat, lng, status)
           VALUES (?, ?, ?, ?, ?, ?, 'approved')`
        );
        db.transaction(() => {
          for (const cat of ['spots', 'voyages']) {
            for (const pt of rawSeed[cat] || []) {
              if (!Array.isArray(pt.coords) || pt.coords.length < 2) continue;
              insertSpot.run(
                cat,
                String(pt.name || 'Spot').trim(),
                pt.desc ? String(pt.desc).trim() : null,
                null,
                Number(pt.coords[0]),
                Number(pt.coords[1])
              );
            }
          }
        })();
      }
    } catch {
      // Ignore seed read error if file absent
    }
  }

  // Normalize legacy event_type values and tighten CHECK constraint on existing databases
  const eventsTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'events'")
    .get();
  if (
    eventsTable?.sql &&
    (!eventsTable.sql.includes("'cours'") || eventsTable.sql.includes("'interclub'"))
  ) {
    db.pragma('foreign_keys = OFF');
    db.pragma('legacy_alter_table = ON');
    try {
      db.transaction(() => {
        db.exec(`
          UPDATE events
          SET event_type = 'evenement_special'
          WHERE event_type IN ('interclub', 'voyage', 'ag', 'autre');

          CREATE TABLE events_migrated (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            event_type TEXT NOT NULL CHECK(event_type IN ('cours','sortie','stage','evenement_special')),
            description TEXT,
            start_date TEXT NOT NULL,
            end_date TEXT,
            start_time TEXT,
            end_time TEXT,
            location TEXT NOT NULL,
            location_type TEXT NOT NULL DEFAULT 'outdoor',
            is_public INTEGER NOT NULL DEFAULT 1,
            registration_mode TEXT NOT NULL DEFAULT 'ticket',
            enable_attendance INTEGER NOT NULL DEFAULT 0,
            group_id INTEGER REFERENCES course_groups(id),
            linked_session_id INTEGER,
            capacity INTEGER NOT NULL DEFAULT 30,
            price_member_cents INTEGER NOT NULL DEFAULT 0,
            price_non_member_cents INTEGER NOT NULL DEFAULT 0,
            family_discount_percent INTEGER NOT NULL DEFAULT 0,
            requires_authorization INTEGER NOT NULL DEFAULT 0,
            active INTEGER NOT NULL DEFAULT 1,
            image_url TEXT,
            target_group_ids_json TEXT,
            series_id TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO events_migrated (
            id, slug, title, event_type, description, start_date, end_date, start_time, end_time,
            location, location_type, is_public, registration_mode, enable_attendance, group_id,
            linked_session_id, capacity, price_member_cents, price_non_member_cents,
            family_discount_percent, requires_authorization, active, image_url,
            target_group_ids_json, series_id, created_at
          )
          SELECT
            id, slug, title, event_type, description, start_date, end_date, start_time, end_time,
            location, location_type, is_public, registration_mode, enable_attendance, group_id,
            linked_session_id, capacity, price_member_cents, price_non_member_cents,
            family_discount_percent, requires_authorization, active, image_url,
            target_group_ids_json, series_id, created_at
          FROM events;
          DROP TABLE events;
          ALTER TABLE events_migrated RENAME TO events;
        `);
      })();
    } finally {
      db.pragma('legacy_alter_table = OFF');
    db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent migration: copy planning_sessions not yet linked in events
  const missingSessions = db
    .prepare(
      `SELECT ps.*
       FROM planning_sessions ps
       WHERE NOT EXISTS (
         SELECT 1 FROM events e WHERE e.linked_session_id = ps.id
       )`
    )
    .all();

  if (missingSessions.length > 0) {
    const checkSlug = db.prepare('SELECT id FROM events WHERE slug = ?');
    const insertEvent = db.prepare(
      `INSERT INTO events (
         slug, title, event_type, description, start_date, end_date, start_time, end_time,
         location, location_type, is_public, registration_mode, enable_attendance,
         group_id, target_group_ids_json, linked_session_id, active
       ) VALUES (?, ?, 'cours', ?, ?, ?, ?, ?, ?, ?, 0, 'none', 1, ?, ?, ?, 1)`
    );

    db.transaction(() => {
      for (const ps of missingSessions) {
        let slug = `cours-session-${ps.id}`;
        if (checkSlug.get(slug)) {
          slug = `cours-session-${ps.id}-${Date.now()}`;
        }
        insertEvent.run(
          slug,
          ps.title,
          ps.notes || null,
          ps.session_date,
          ps.session_date,
          ps.start_time,
          ps.end_time,
          ps.meeting_point,
          ps.location_type || 'outdoor',
          ps.group_id,
          JSON.stringify([ps.group_id]),
          ps.id
        );
      }
    })();
  }

  const usersTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  if (
    usersTable?.sql &&
    (usersTable.sql.includes("'super_admin'") ||
      usersTable.sql.includes("'tresoriere'") ||
      usersTable.sql.includes("CHECK(gender IN ('M','F','Autre')"))
  ) {
    const existingCols = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
    const hasRolesJson = existingCols.has('roles_json');
    const rolesExpr = hasRolesJson
      ? `COALESCE(NULLIF(roles_json, ''), json_array(CASE role WHEN 'super_admin' THEN 'administrateur' WHEN 'tresoriere' THEN 'tresorier' ELSE role END))`
      : `json_array(CASE role WHEN 'super_admin' THEN 'administrateur' WHEN 'tresoriere' THEN 'tresorier' ELSE role END)`;

    db.pragma('foreign_keys = OFF');
    db.pragma('legacy_alter_table = ON');
    db.exec(`
      ALTER TABLE users RENAME TO users_old;
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        phone TEXT,
        birth_date TEXT,
        gender TEXT,
        role TEXT NOT NULL DEFAULT 'membre' CHECK(role IN ('administrateur','president','tresorier','secretaire','encadrant','membre')),
        roles_json TEXT NOT NULL DEFAULT '["membre"]',
        avatar_url TEXT,
        team_title TEXT,
        team_pole TEXT,
        team_bio TEXT,
        parkour_since TEXT,
        show_in_team INTEGER NOT NULL DEFAULT 1,
        assigned_group_id INTEGER REFERENCES course_groups(id) ON DELETE SET NULL,
        is_group_admin INTEGER NOT NULL DEFAULT 0,
        totp_secret TEXT,
        totp_enabled INTEGER NOT NULL DEFAULT 0,
        totp_pending_secret TEXT,
        totp_last_step INTEGER,
        email_verified INTEGER NOT NULL DEFAULT 0,
        email_verify_token_hash TEXT,
        email_verification_token TEXT,
        email_verification_sent_at TEXT,
        password_reset_token_hash TEXT,
        password_reset_token TEXT,
        password_reset_expires_at TEXT,
        token_version INTEGER NOT NULL DEFAULT 0,
        brevo_synced_at TEXT,
        sync_id TEXT,
        updated_at TEXT,
        deleted_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users (
        id, email, password_hash, first_name, last_name, phone,
        birth_date, gender, role, roles_json,
        avatar_url, team_title, team_pole, team_bio, parkour_since, show_in_team,
        assigned_group_id, is_group_admin,
        totp_secret, totp_enabled, totp_pending_secret, totp_last_step,
        email_verified, email_verify_token_hash, email_verification_token, email_verification_sent_at,
        password_reset_token_hash, password_reset_token, password_reset_expires_at, token_version, brevo_synced_at,
        sync_id, updated_at, deleted_at, created_at
      )
      SELECT
        id, email, password_hash, first_name, last_name, phone,
        ${existingCols.has('birth_date') ? 'birth_date' : 'NULL'},
        ${existingCols.has('gender') ? 'gender' : 'NULL'},
        CASE role WHEN 'super_admin' THEN 'administrateur' WHEN 'tresoriere' THEN 'tresorier' ELSE role END,
        replace(replace(${rolesExpr}, '"super_admin"', '"administrateur"'), '"tresoriere"', '"tresorier"'),
        ${existingCols.has('avatar_url') ? 'avatar_url' : 'NULL'},
        ${existingCols.has('team_title') ? 'team_title' : 'NULL'},
        ${existingCols.has('team_pole') ? 'team_pole' : 'NULL'},
        ${existingCols.has('team_bio') ? 'team_bio' : 'NULL'},
        ${existingCols.has('parkour_since') ? 'parkour_since' : 'NULL'},
        ${existingCols.has('show_in_team') ? 'show_in_team' : '1'},
        ${existingCols.has('assigned_group_id') ? 'assigned_group_id' : 'NULL'},
        ${existingCols.has('is_group_admin') ? 'is_group_admin' : '0'},
        ${existingCols.has('totp_secret') ? 'totp_secret' : 'NULL'},
        ${existingCols.has('totp_enabled') ? 'totp_enabled' : '0'},
        ${existingCols.has('totp_pending_secret') ? 'totp_pending_secret' : 'NULL'},
        ${existingCols.has('totp_last_step') ? 'totp_last_step' : 'NULL'},
        ${existingCols.has('email_verified') ? 'email_verified' : '0'},
        ${existingCols.has('email_verify_token_hash') ? 'email_verify_token_hash' : 'NULL'},
        ${existingCols.has('email_verification_token') ? 'email_verification_token' : 'NULL'},
        ${existingCols.has('email_verification_sent_at') ? 'email_verification_sent_at' : 'NULL'},
        ${existingCols.has('password_reset_token_hash') ? 'password_reset_token_hash' : 'NULL'},
        ${existingCols.has('password_reset_token') ? 'password_reset_token' : 'NULL'},
        ${existingCols.has('password_reset_expires_at') ? 'password_reset_expires_at' : 'NULL'},
        ${existingCols.has('token_version') ? 'token_version' : '0'},
        ${existingCols.has('brevo_synced_at') ? 'brevo_synced_at' : 'NULL'},
        ${existingCols.has('sync_id') ? 'sync_id' : 'NULL'},
        ${existingCols.has('updated_at') ? 'updated_at' : 'NULL'},
        ${existingCols.has('deleted_at') ? 'deleted_at' : 'NULL'},
        created_at
      FROM users_old;
      DROP TABLE users_old;
    `);
    db.pragma('legacy_alter_table = OFF');
    db.pragma('foreign_keys = ON');
  } else {
    db.exec(`
      UPDATE users
      SET roles_json = json_array(role)
      WHERE roles_json IS NULL OR roles_json = '' OR roles_json = '[]';
    `);
  }

  // Re-ensure users columns in case a previous migration rebuilt users without optional columns
  const postUserCols = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  for (const col of TABLE_COLUMN_MIGRATIONS.users) {
    if (!postUserCols.has(col.name)) {
      db.exec(col.sql);
    }
  }

  ensureSyncMetadata(db);
}

const SYNCED_TABLES = [
  'users',
  'minors',
  'course_groups',
  'planning_sessions',
  'attendance',
  'events',
  'event_registrations',
  'map_spots',
];

const SQLITE_UUID_V4_EXPR =
  "lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6)))";
const SQLITE_ISO_NOW_EXPR = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

function ensureSyncMetadata(db) {
  const nowIso = new Date().toISOString();
  for (const table of SYNCED_TABLES) {
    const cols = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    if (!cols.has('sync_id')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN sync_id TEXT`);
    }
    if (!cols.has('updated_at')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN updated_at TEXT`);
    }
    if (!cols.has('deleted_at')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN deleted_at TEXT`);
    }

    const missingSync = db.prepare(`SELECT id FROM ${table} WHERE sync_id IS NULL`).all();
    if (missingSync.length > 0) {
      const upd = db.prepare(`UPDATE ${table} SET sync_id = ? WHERE id = ?`);
      db.transaction(() => {
        for (const row of missingSync) {
          upd.run(crypto.randomUUID(), row.id);
        }
      })();
    }

    db.prepare(`UPDATE ${table} SET updated_at = ? WHERE updated_at IS NULL`).run(nowIso);
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_${table}_sync_id ON ${table}(sync_id)`);

    db.exec(`
      CREATE TRIGGER IF NOT EXISTS trg_${table}_sync_insert
      AFTER INSERT ON ${table}
      FOR EACH ROW
      WHEN NEW.sync_id IS NULL OR NEW.updated_at IS NULL
      BEGIN
        UPDATE ${table}
        SET sync_id = COALESCE(NEW.sync_id, ${SQLITE_UUID_V4_EXPR}),
            updated_at = COALESCE(NEW.updated_at, ${SQLITE_ISO_NOW_EXPR})
        WHERE id = NEW.id;
      END;

      CREATE TRIGGER IF NOT EXISTS trg_${table}_sync_update
      AFTER UPDATE ON ${table}
      FOR EACH ROW
      WHEN NEW.updated_at IS OLD.updated_at OR NEW.updated_at IS NULL
      BEGIN
        UPDATE ${table}
        SET updated_at = ${SQLITE_ISO_NOW_EXPR}
        WHERE id = NEW.id;
      END;
    `);
  }

  // Migrate legacy /assets/official/*.(jpg|jpeg|png|avif) URLs to .webp in existing DBs
  const legacyAssetTables = [
    { table: 'users', col: 'avatar_url' },
    { table: 'events', col: 'image_url' },
    { table: 'products', col: 'image_url' },
    { table: 'map_spots', col: 'image_url' },
  ];
  for (const { table, col } of legacyAssetTables) {
    const hasTable = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
      .get(table);
    if (!hasTable) continue;
    const rows = db
      .prepare(
        `SELECT id, ${col} AS val FROM ${table}
         WHERE ${col} LIKE '/assets/official/%'
           AND (${col} LIKE '%.jpg' OR ${col} LIKE '%.jpeg' OR ${col} LIKE '%.png' OR ${col} LIKE '%.avif')`
      )
      .all();
    const upd = db.prepare(`UPDATE ${table} SET ${col} = ? WHERE id = ?`);
    for (const r of rows) {
      const next = String(r.val).replace(/\.(jpg|jpeg|png|avif)$/i, '.webp');
      if (!r.val.includes('favicon-face')) {
        upd.run(next, r.id);
      }
    }
  }
}

/**
 * Initialize and return the singleton SQLite database connection.
 * Enables WAL mode (when file-backed), foreign keys, and loads schema.sql.
 */
export function initDb(dbPathOverride) {
  if (dbInstance) {
    return dbInstance;
  }

  const config = getConfig();
  const targetPath = dbPathOverride || config.dbPath;

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  fs.mkdirSync(config.uploadsDir, { recursive: true });

  const db = new Database(targetPath);
  if (targetPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);
  ensureSchemaMigrations(db);

  dbInstance = db;
  return db;
}

/**
 * Get the active database instance, initializing if needed.
 */
export function getDb() {
  if (!dbInstance) {
    return initDb();
  }
  return dbInstance;
}

/**
 * Close the active database connection (used in tests and graceful shutdown).
 */
export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

/**
 * Read a setting from app_settings with an optional fallback value.
 */
export function getSetting(key, fallback = null) {
  const db = getDb();
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

/**
 * Upsert a setting in app_settings.
 */
export function setSetting(key, value) {
  const db = getDb();
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}
