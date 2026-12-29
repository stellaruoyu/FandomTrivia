CREATE TABLE IF NOT EXISTS rooms (
  code TEXT PRIMARY KEY,
  token_a TEXT NOT NULL,
  token_b TEXT,
  questions TEXT NOT NULL,
  round INTEGER NOT NULL DEFAULT 0,
  phase TEXT NOT NULL DEFAULT 'waiting',  -- waiting | answering | reveal | done
  phase_at INTEGER NOT NULL,
  ans_a INTEGER,
  ans_b INTEGER,
  next_a INTEGER NOT NULL DEFAULT 0,
  next_b INTEGER NOT NULL DEFAULT 0,
  results TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rooms_created ON rooms(created_at);
CREATE TABLE IF NOT EXISTS answer_counts (
  question TEXT NOT NULL,
  answer INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (question, answer)
);
CREATE TABLE IF NOT EXISTS events (
  at INTEGER NOT NULL,
  name TEXT NOT NULL,
  player TEXT NOT NULL,
  room TEXT NOT NULL,
  is_return INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rate (
  key TEXT NOT NULL,
  hour INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (key, hour)
);
