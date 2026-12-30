-- Times are ISO 8601 UTC text with milliseconds, so they sort as text.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,                -- immutable X user id
  fixture INTEGER NOT NULL,           -- 1 for invented accounts, never mixed with real ones
  username TEXT NOT NULL,             -- last known, in X's own casing
  username_key TEXT,                  -- lower case; NULL once the name is no longer theirs
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  status TEXT NOT NULL,
  followers INTEGER,                  -- latest count, for search order and polling
  tracking_started_at TEXT NOT NULL,
  last_observed_at TEXT,
  last_requested_at TEXT NOT NULL,    -- last time someone asked for the chart
  next_poll_at TEXT NOT NULL,
  withdrawn_since TEXT,               -- first time X said it is suspended, protected or gone
  backfill TEXT NOT NULL DEFAULT 'pending' CHECK (backfill IN ('pending', 'done', 'unavailable'))
) WITHOUT ROWID;

CREATE UNIQUE INDEX accounts_username ON accounts (fixture, username_key);
CREATE INDEX accounts_due ON accounts (fixture, next_poll_at);
CREATE INDEX accounts_requested ON accounts (fixture, last_requested_at);

CREATE TABLE usernames (
  account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  username_key TEXT NOT NULL,
  username TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (account_id, username_key)
) WITHOUT ROWID;

CREATE INDEX usernames_key ON usernames (username_key, last_seen_at);

CREATE TABLE observations (
  account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  at TEXT NOT NULL,                   -- when the count was true
  source TEXT NOT NULL,
  followers INTEGER NOT NULL CHECK (followers >= 0),
  kind TEXT NOT NULL CHECK (kind IN ('observed', 'estimated')),
  source_url TEXT,
  recorded_at TEXT NOT NULL,          -- when we stored it
  PRIMARY KEY (account_id, at, source)
) WITHOUT ROWID;

-- One live read per account at a time, and a memory of recent failures.
CREATE TABLE live_reads (
  key TEXT PRIMARY KEY,
  lease_until TEXT NOT NULL,
  error TEXT,
  error_until TEXT
) WITHOUT ROWID;

-- Daily limits: spending, and new accounts per client.
CREATE TABLE counters (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  granted INTEGER NOT NULL DEFAULT 0, -- result of the latest request
  PRIMARY KEY (day, name)
) WITHOUT ROWID;

-- Accounts removed on request. Only the id is kept, so that they stay removed.
CREATE TABLE removed_accounts (
  id TEXT PRIMARY KEY,
  removed_at TEXT NOT NULL
) WITHOUT ROWID;
