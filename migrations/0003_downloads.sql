CREATE TABLE IF NOT EXISTS take_downloads (
 user_subject TEXT NOT NULL, month TEXT NOT NULL, uses INTEGER NOT NULL,
 PRIMARY KEY(user_subject, month)
);
