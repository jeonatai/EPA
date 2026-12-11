CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS editions (year INTEGER PRIMARY KEY, revision INTEGER NOT NULL, document TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS votes (user_id TEXT NOT NULL REFERENCES users(id), year INTEGER NOT NULL, category TEXT NOT NULL, game TEXT NOT NULL, PRIMARY KEY(user_id, year, category));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS votes_tally ON votes(year, category, game);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
