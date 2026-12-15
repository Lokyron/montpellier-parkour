import Database from 'better-sqlite3';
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
      name: 'assigned_group_id',
      sql: 'ALTER TABLE users ADD COLUMN assigned_group_id INTEGER REFERENCES course_groups(id)',
    },
    {
      name: 'is_group_admin',
      sql: 'ALTER TABLE users ADD COLUMN is_group_admin INTEGER NOT NULL DEFAULT 0',
    },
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

  // Widen events.event_type CHECK constraint on existing databases if needed
  const eventsTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'events'")
    .get();
  if (eventsTable?.sql && !eventsTable.sql.includes("'cours'")) {
    db.pragma('foreign_keys = OFF');
    try {
      db.transaction(() => {
        db.exec(`
          CREATE TABLE events_migrated (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            event_type TEXT NOT NULL CHECK(event_type IN ('cours','sortie','stage','evenement_special','interclub','voyage','ag','autre')),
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
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO events_migrated (
            id, slug, title, event_type, description, start_date, end_date, start_time, end_time,
            location, location_type, is_public, registration_mode, enable_attendance, group_id,
            linked_session_id, capacity, price_member_cents, price_non_member_cents,
            family_discount_percent, requires_authorization, active, image_url,
            target_group_ids_json, created_at
          )
          SELECT
            id, slug, title, event_type, description, start_date, end_date, start_time, end_time,
            location, location_type, is_public, registration_mode, enable_attendance, group_id,
            linked_session_id, capacity, price_member_cents, price_non_member_cents,
            family_discount_percent, requires_authorization, active, image_url,
            target_group_ids_json, created_at
          FROM events;
          DROP TABLE events;
          ALTER TABLE events_migrated RENAME TO events;
        `);
      })();
    } finally {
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
