PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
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
  assigned_group_id INTEGER REFERENCES course_groups(id),
  is_group_admin INTEGER NOT NULL DEFAULT 0,
  avatar_url TEXT,
  team_title TEXT,
  team_pole TEXT,
  team_bio TEXT,
  parkour_since TEXT,
  show_in_team INTEGER NOT NULL DEFAULT 1,
  totp_secret TEXT,
  totp_pending_secret TEXT,
  totp_last_step INTEGER,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  token_version INTEGER NOT NULL DEFAULT 0,
  email_verified INTEGER NOT NULL DEFAULT 0,
  email_verification_token TEXT,
  email_verification_sent_at TEXT,
  password_reset_token TEXT,
  password_reset_expires_at TEXT,
  brevo_synced_at TEXT,
  sync_id TEXT,
  updated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS minors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  gender TEXT,
  parent_relationship TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  emergency_contact_relationship TEXT,
  sync_id TEXT,
  updated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS course_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  age_category TEXT NOT NULL,
  level TEXT NOT NULL,
  annual_price_cents INTEGER NOT NULL,
  schedule_json TEXT NOT NULL,
  description TEXT,
  sync_id TEXT,
  updated_at TEXT,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS membership_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  opens_at TEXT,
  closes_at TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('draft','open','closed')),
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  minor_id INTEGER REFERENCES minors(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES course_groups(id),
  campaign_id INTEGER REFERENCES membership_campaigns(id),
  season TEXT NOT NULL,
  gender TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending_docs','pending_payment','active','rejected')),
  base_price_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  stripe_fee_cents INTEGER NOT NULL DEFAULT 0,
  final_price_cents INTEGER NOT NULL,
  promo_code TEXT,
  pass_sport_code TEXT,
  image_rights_accepted INTEGER NOT NULL DEFAULT 1,
  is_adult_practitioner INTEGER NOT NULL DEFAULT 0,
  birth_date TEXT,
  parent_relationship TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  emergency_contact_relationship TEXT,
  health_questionnaire_json TEXT,
  review_note TEXT,
  stripe_session_id TEXT,
  paid_at TEXT,
  confirmation_card_sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  membership_id INTEGER NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK(doc_type IN ('reglement','droit_image','rc','medical','photo','pass_sport')),
  file_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  review_note TEXT,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS planning_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES course_groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  session_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location_type TEXT NOT NULL CHECK(location_type IN ('outdoor','indoor')),
  meeting_point TEXT NOT NULL,
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  sync_id TEXT,
  updated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES planning_sessions(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  minor_id INTEGER REFERENCES minors(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('present','absent','excused')),
  marked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  sync_id TEXT,
  updated_at TEXT,
  deleted_at TEXT,
  marked_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_adult
  ON attendance(session_id, user_id) WHERE minor_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_minor
  ON attendance(session_id, minor_id) WHERE minor_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS events (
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
  sync_id TEXT,
  updated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS event_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  minor_id INTEGER REFERENCES minors(id) ON DELETE SET NULL,
  participant_name TEXT NOT NULL,
  ticket_code TEXT NOT NULL UNIQUE,
  qr_payload TEXT NOT NULL,
  amount_paid_cents INTEGER NOT NULL DEFAULT 0,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  promo_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment','confirmed','cancelled')),
  checked_in_at TEXT,
  stripe_session_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('textile','accessoire')),
  description TEXT,
  price_cents INTEGER NOT NULL,
  image_url TEXT,
  gallery_json TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS product_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  sku TEXT NOT NULL UNIQUE,
  stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0)
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  total_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  stripe_fee_cents INTEGER NOT NULL DEFAULT 0,
  final_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment','paid','ready_pickup','picked_up','cancelled')),
  pickup_note TEXT,
  promo_code TEXT,
  stripe_session_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  variant_id INTEGER NOT NULL REFERENCES product_variants(id),
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  unit_price_cents INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS promo_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK(kind IN ('pass_sport','coup_de_pouce','promo')),
  discount_type TEXT NOT NULL CHECK(discount_type IN ('fixed','percent')),
  discount_value INTEGER NOT NULL,
  max_uses INTEGER,
  max_uses_per_user INTEGER,
  current_uses INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  valid_from TEXT,
  expires_at TEXT,
  applicable_group_ids_json TEXT,
  applicable_event_ids_json TEXT,
  applicable_product_ids_json TEXT,
  applicable_surfaces_json TEXT,
  applicable_user_ids_json TEXT,
  applicable_age_category TEXT
);

CREATE TABLE IF NOT EXISTS email_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  template_code TEXT,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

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

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('manual','event','session')),
  description TEXT,
  target_group_ids_json TEXT,
  event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
  session_id INTEGER REFERENCES planning_sessions(id) ON DELETE CASCADE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  sync_id TEXT,
  updated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_channels_event
  ON chat_channels(event_id) WHERE event_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_channels_session
  ON chat_channels(session_id) WHERE session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_message_id INTEGER REFERENCES chat_messages(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_channel
  ON chat_messages(channel_id, id);

CREATE INDEX IF NOT EXISTS idx_chat_messages_parent
  ON chat_messages(parent_message_id);

CREATE TABLE IF NOT EXISTS chat_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  stored_path TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL UNIQUE REFERENCES chat_messages(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  allow_multiple INTEGER NOT NULL DEFAULT 0,
  allow_custom_options INTEGER NOT NULL DEFAULT 0,
  closes_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_poll_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id INTEGER NOT NULL REFERENCES chat_polls(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS chat_poll_votes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id INTEGER NOT NULL REFERENCES chat_polls(id) ON DELETE CASCADE,
  option_id INTEGER NOT NULL REFERENCES chat_poll_options(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
  ,UNIQUE(poll_id, option_id, user_id)
);

CREATE TABLE IF NOT EXISTS chat_reads (
  channel_id INTEGER NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (channel_id, user_id)
);

CREATE TABLE IF NOT EXISTS app_sync_connections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  connector_id TEXT NOT NULL UNIQUE,
  webhook_url TEXT NOT NULL,
  webhook_secret TEXT NOT NULL,
  api_key_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS app_pairing_codes (
  code TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
