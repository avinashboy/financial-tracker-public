-- Keys for other services, such as OpenRouter. data is encrypted, and what opens it (ENCRYPTION_KEY) is never in this database.
CREATE TABLE secrets (name TEXT PRIMARY KEY, data TEXT NOT NULL, created INTEGER NOT NULL);
