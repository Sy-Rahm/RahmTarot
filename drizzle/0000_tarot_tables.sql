CREATE TABLE IF NOT EXISTS tarot_tables (
  id TEXT PRIMARY KEY NOT NULL,
  editor TEXT NOT NULL,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL,
  last_action TEXT NOT NULL
);
