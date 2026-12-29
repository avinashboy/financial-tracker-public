-- A logo for one card, used instead of its bank's. It follows the card when the card is renamed.
CREATE TABLE card_logos (card TEXT PRIMARY KEY COLLATE NOCASE, svg TEXT NOT NULL, own INTEGER NOT NULL);
