CREATE TABLE IF NOT EXISTS recording_downloads (
  subject TEXT NOT NULL,
  month TEXT NOT NULL,
  used INTEGER NOT NULL,
  PRIMARY KEY (subject, month)
);
