-- For credit cards: the day of the month the bill is made, and the day it has to be paid. 0 means not set.
ALTER TABLE cards ADD COLUMN bill INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cards ADD COLUMN due INTEGER NOT NULL DEFAULT 0;
