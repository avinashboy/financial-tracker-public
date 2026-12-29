-- For credit cards: the credit limit in rupees. 0 means not set.
ALTER TABLE cards ADD COLUMN max REAL NOT NULL DEFAULT 0;
