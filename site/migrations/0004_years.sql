-- Where each year's records are: the Google Sheet's ID and the Apps Script that reads and writes it. The records themselves are never kept here.
CREATE TABLE years (year INTEGER PRIMARY KEY, sheet TEXT NOT NULL, script TEXT NOT NULL);
