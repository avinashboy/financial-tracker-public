-- 1 for a FIDO U2F security key, which signs in with a touch and has no PIN. Every other key must check a PIN, face or fingerprint.
ALTER TABLE passkeys ADD COLUMN touch INTEGER NOT NULL DEFAULT 0;
