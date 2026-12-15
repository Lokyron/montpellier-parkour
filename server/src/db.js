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
