CREATE TABLE IF NOT EXISTS cards (
  code TEXT PRIMARY KEY,
  picks TEXT NOT NULL,
  owner_key TEXT NOT NULL,
  owner TEXT NOT NULL,
  from_code TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS guesses (
  code TEXT NOT NULL,
  player TEXT NOT NULL,
  guess TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (code, player)
);
CREATE TABLE IF NOT EXISTS pick_counts (
  slot INTEGER NOT NULL,
  option INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (slot, option)
);
CREATE TABLE IF NOT EXISTS events (
  at INTEGER NOT NULL,
  name TEXT NOT NULL,
  player TEXT NOT NULL,
  code TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_name ON events(name);
CREATE TABLE IF NOT EXISTS rate (
  key TEXT NOT NULL,
  hour INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (key, hour)
);
