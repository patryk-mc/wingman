-- The square's tables. Safe to run more than once. Times are milliseconds since 1970.

-- Published profiles. fields is the cleaned JSON, never the raw input.
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  fields TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS profiles_created ON profiles (created_at);

-- One row per yes. Only a mutual pair is ever shown to anyone but the sender.
CREATE TABLE IF NOT EXISTS yeses (
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
CREATE INDEX IF NOT EXISTS yeses_to ON yeses (to_id);

-- The date preferences one person chose to share with one match.
CREATE TABLE IF NOT EXISTS prefs (
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  prefs TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
CREATE INDEX IF NOT EXISTS prefs_updated ON prefs (updated_at);

-- Publishes per hashed IP per day, for the rate limit.
CREATE TABLE IF NOT EXISTS publish_counts (
  ip_day_hash TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
