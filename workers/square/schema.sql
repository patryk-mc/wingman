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

-- The one plan of a matched pair. a_id sorts before b_id, so a pair has one row whoever
-- proposed it. reference is empty until the date is booked.
CREATE TABLE IF NOT EXISTS plans (
  a_id TEXT NOT NULL,
  b_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  approved_a INTEGER NOT NULL DEFAULT 0,
  approved_b INTEGER NOT NULL DEFAULT 0,
  reference TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (a_id, b_id)
);
CREATE INDEX IF NOT EXISTS plans_updated ON plans (updated_at);

-- Which of a pair is booking their approved plan right now, so only one of them opens the
-- venue's window. A claim runs out after ten minutes.
CREATE TABLE IF NOT EXISTS claims (
  a_id TEXT NOT NULL,
  b_id TEXT NOT NULL,
  by_id TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (a_id, b_id)
);

-- What two people with a mutual yes write to each other. a_id sorts before b_id, as in plans.
-- key is made by the sender's page, so that sending the same message again adds nothing.
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  a_id TEXT NOT NULL,
  b_id TEXT NOT NULL,
  from_id TEXT NOT NULL,
  key TEXT NOT NULL,
  body TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  UNIQUE (from_id, key)
);
CREATE INDEX IF NOT EXISTS messages_pair ON messages (a_id, b_id, id);
CREATE INDEX IF NOT EXISTS messages_sender ON messages (from_id, sent_at);

-- Who blocked whom. The two can never match again. Nobody is told that they were blocked.
CREATE TABLE IF NOT EXISTS blocks (
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
CREATE INDEX IF NOT EXISTS blocks_to ON blocks (to_id);

-- Publishes per hashed IP per day, for the rate limit.
CREATE TABLE IF NOT EXISTS publish_counts (
  ip_day_hash TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
