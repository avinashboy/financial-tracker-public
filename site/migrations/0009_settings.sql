-- Choices that hold on every device. idle is the minutes without activity before the website signs you out.
CREATE TABLE settings (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT INTO settings (name, value) VALUES ('idle', 30);
