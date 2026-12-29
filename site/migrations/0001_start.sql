-- Sign-in
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL,
  transports TEXT NOT NULL, synced INTEGER NOT NULL, created_at INTEGER NOT NULL, used_at INTEGER
);
CREATE TABLE sessions (
  hash TEXT PRIMARY KEY, key_id TEXT NOT NULL, created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL
);
CREATE TABLE challenges (hash TEXT PRIMARY KEY, challenge TEXT NOT NULL, purpose TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE used_codes (hash TEXT PRIMARY KEY, used_at INTEGER NOT NULL);

-- Cards and tags. Every change is copied to the Lists tab of each Google Sheet.
CREATE TABLE cards (name TEXT PRIMARY KEY COLLATE NOCASE, type TEXT NOT NULL, pos INTEGER NOT NULL);
CREATE TABLE tags (name TEXT PRIMARY KEY COLLATE NOCASE, pos INTEGER NOT NULL);
CREATE TABLE aliases (kind TEXT NOT NULL, old TEXT NOT NULL COLLATE NOCASE, name TEXT NOT NULL, PRIMARY KEY (kind, old));

-- Access for coding agents. Only a token's hash is kept.
CREATE TABLE tokens (
  id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, access TEXT NOT NULL CHECK (access IN ('read', 'write')),
  created_at INTEGER NOT NULL, used_at INTEGER, agent TEXT NOT NULL
);
CREATE TABLE agents (token_id TEXT NOT NULL, ua TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (token_id, ua));
-- Which agent used which tool and when, for 90 days. Never what it read or changed.
CREATE TABLE agent_log (at INTEGER NOT NULL, agent TEXT NOT NULL, token TEXT NOT NULL, tool TEXT NOT NULL, result TEXT NOT NULL);
CREATE INDEX agent_log_at ON agent_log (at);

-- Income, expenses, budgets, history and deleted entries are in the Google Sheet only. Do not add a table for them.
